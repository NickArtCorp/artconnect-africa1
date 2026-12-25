import express from "express";
import cors from "cors";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { v4 as uuidv4 } from "uuid";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import multer from "multer";
import sharp from "sharp";
import { spawn } from "child_process";
import { AsyncLocalStorage } from "async_hooks";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import nodemailer from "nodemailer";

dotenv.config();

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

const PORT = Number(process.env.PORT) || 3000;
const RAW_JWT_SECRET = process.env.JWT_SECRET?.trim();
const SECRET_KEY = RAW_JWT_SECRET || "artconnect-stable-jwt-secret-key-2026-artconnectafrica";

const EXPLICIT_ALLOWED_ORIGINS = new Set<string>(
  [
    process.env.APP_URL,
    ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(",") : []),
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : ""
  ]
    .map((v) => (v || "").trim().replace(/\/+$/, ""))
    .filter((v) => /^https?:\/\/[^/]+$/i.test(v))
);

const EXPLICIT_ALLOWED_HOSTS = new Set<string>(
  [
    ...(process.env.ALLOWED_HOSTS ? process.env.ALLOWED_HOSTS.split(",") : []),
    process.env.VERCEL_URL || "",
    ...Array.from(EXPLICIT_ALLOWED_ORIGINS).map((o) => {
      try {
        return new URL(o).host;
      } catch {
        return "";
      }
    })
  ]
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean)
);

const TRUSTED_HOST_PATTERNS: RegExp[] = [
  /^localhost(?::\d+)?$/i,
  /^127\.0\.0\.1(?::\d+)?$/i,
  /^\[::1\](?::\d+)?$/i,
  /^[a-z0-9-]+\.vercel\.app$/i,
  /^[a-z0-9.-]+\.run\.app$/i,
  /^[a-z0-9.-]+\.aistudio\.google\.com$/i,
  /^(?:www\.)?artconnectafrica\.com$/i
];

function isTrustedHost(host?: string | null): boolean {
  if (!host || typeof host !== "string") return false;
  const cleaned = host.trim().toLowerCase();
  if (!cleaned || /[\s/\\@<>]/.test(cleaned)) return false;
  if (EXPLICIT_ALLOWED_HOSTS.has(cleaned)) return true;
  return TRUSTED_HOST_PATTERNS.some((pattern) => pattern.test(cleaned));
}

function isTrustedOrigin(origin?: string | null): boolean {
  if (!origin || typeof origin !== "string") return false;
  const normalized = origin.trim().replace(/\/+$/, "");
  if (EXPLICIT_ALLOWED_ORIGINS.has(normalized)) return true;
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    return isTrustedHost(parsed.host);
  } catch {
    return false;
  }
}

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (isTrustedOrigin(origin)) return cb(null, true);
      return cb(null, false);
    },
    credentials: false,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
  })
);

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
  res.setHeader("Content-Security-Policy", "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors *");
  if (req.secure || req.headers["x-forwarded-proto"] === "https") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});

// Raw body parser exclusively for Stripe webhook HMAC-SHA256 verification
app.post("/api/webhooks/stripe", express.raw({ type: "application/json", limit: "2mb" }), (req, res) => {
  return handleStripeWebhook(req, res);
});

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));

// Ensure initial seed completes before handling requests (important on Vercel cold starts)
let initPromise: Promise<void> | null = null;
// Set once the stored data is loaded. If loading keeps failing, answer 503
// instead of serving an empty database (which would reject every login).
let storeReady = false;
app.use(async (req, res, next) => {
  if (initPromise) {
    await initPromise;
  }
  if (!storeReady) {
    return res.status(503).json({ detail: "Service temporairement indisponible, réessayez dans un instant." });
  }
  next();
});

// Each request collects the writes it starts. The response waits only for those,
// so one user's writes never delay another user's answer.
app.use((_req, res, next) => {
  requestWrites.run(new Set(), () => {
    const writes = requestWrites.getStore()!;
    const originalEnd = res.end.bind(res) as (...args: any[]) => any;
    (res as any).end = (...args: any[]) => {
      void flushRequestWrites(writes).then(() => originalEnd(...args));
      return res;
    };
    next();
  });
});

// Ensure uploads directory exists (use /tmp/uploads on read-only Vercel serverless filesystem)
const uploadsDir = process.env.VERCEL
  ? path.join("/tmp", "uploads")
  : path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Serve uploaded media statically with private-file isolation and strict MIME/sandbox headers
app.use(
  "/api/uploads",
  (req, res, next) => {
    const reqPath = (req.path || "").replace(/^\/+/, "");
    if (!reqPath || reqPath.includes("/") || reqPath.includes("\\") || reqPath.includes("..") || !/^[a-zA-Z0-9._-]+$/.test(reqPath)) {
      return res.status(400).json({ detail: "Nom de fichier invalide." });
    }
    if (reqPath.startsWith("tmp-")) {
      return res.status(403).json({ detail: "Accès refusé aux fichiers temporaires." });
    }
    const record = findStoredFileByFilename(reqPath);
    if (record) {
      const owner = findUserById(record.owner_id);
      const isOwnerApproved = Boolean(owner && owner.approval_status === "approved");
      const isPubliclyReferenced = !record.is_private && isOwnerApproved && isFilePubliclyReferenced(`/api/uploads/${reqPath}`);
      if (record.is_private || !isPubliclyReferenced) {
        const requester = getUserFromReq(req);
        if (!requester || (requester.id !== record.owner_id && requester.role !== "admin")) {
          return res.status(403).json({ detail: "Accès refusé à ce fichier privé." });
        }
        res.setHeader("Cache-Control", "private, no-store");
      }
    } else if (!isFilePubliclyReferenced(`/api/uploads/${reqPath}`)) {
      const requester = getUserFromReq(req);
      if (!requester || requester.role !== "admin") {
        return res.status(403).json({ detail: "Accès refusé à ce fichier non public." });
      }
      res.setHeader("Cache-Control", "private, no-store");
    }
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Cross-Origin-Resource-Policy", "same-site");
    if (/\.(pdf|doc|docx)$/i.test(req.path)) {
      res.setHeader("Content-Disposition", "attachment");
    }
    next();
  },
  express.static(uploadsDir, {
    index: false,
    dotfiles: "deny",
    fallthrough: true
  })
);
// Files no longer on local disk (new instance, redeploy) are served from R2.
app.use("/api/uploads", async (req, res, next) => {
  const reqPath = (req.path || "").replace(/^\/+/, "");
  if (req.method !== "GET" && req.method !== "HEAD") return next();
  if (await streamUploadFromR2(reqPath, res)) return;
  next();
});

const ALLOWED_EXTENSIONS_BY_CATEGORY: Record<"image" | "video" | "document", string[]> = {
  image: [".jpg", ".jpeg", ".png", ".gif", ".webp", ".avif"],
  video: [".mp4", ".mov", ".webm", ".mkv", ".ogg", ".ogv", ".m4v"],
  document: [".pdf", ".doc", ".docx"]
};

const ALLOWED_MIMES_BY_CATEGORY: Record<"image" | "video" | "document", string[]> = {
  image: ["image/jpeg", "image/jpg", "image/png", "image/gif", "image/webp", "image/avif"],
  video: ["video/mp4", "video/quicktime", "video/webm", "video/x-matroska", "video/ogg", "application/ogg", "video/x-m4v"],
  document: [
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ]
};

const BLOCKED_DANGEROUS_EXTS = new Set([
  ".svg", ".svgz", ".html", ".htm", ".xhtml", ".xml", ".js", ".mjs", ".cjs", ".ts",
  ".php", ".phtml", ".sh", ".bash", ".bat", ".cmd", ".exe", ".dll", ".ps1", ".py"
]);

function makeSafeUploadFileFilter(allowedCategories: Array<"image" | "video" | "document">): multer.Options["fileFilter"] {
  return (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const mime = (file.mimetype || "").toLowerCase().split(";")[0].trim();

    if (!ext || BLOCKED_DANGEROUS_EXTS.has(ext) || mime.includes("svg") || mime.includes("html") || mime.includes("xml") || mime.includes("javascript")) {
      return cb(new Error("INVALID_FILE_TYPE"));
    }

    const matchesCategory = allowedCategories.some((cat) => {
      const exts = ALLOWED_EXTENSIONS_BY_CATEGORY[cat];
      const mimes = ALLOWED_MIMES_BY_CATEGORY[cat];
      return exts.includes(ext) && (!mime || mime === "application/octet-stream" || mimes.includes(mime));
    });

    if (!matchesCategory) {
      return cb(new Error("INVALID_FILE_TYPE"));
    }
    return cb(null, true);
  };
}

// Configure hardened multer storage with CSPRNG filename
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (_req, file, cb) => {
    const rawExt = path.extname(file.originalname || "").toLowerCase().replace(/[^a-z0-9.]/g, "");
    const safeExt = rawExt && !BLOCKED_DANGEROUS_EXTS.has(rawExt) ? rawExt : "";
    const randomToken = crypto.randomBytes(12).toString("hex");
    cb(null, `${file.fieldname.replace(/[^a-z0-9_-]/gi, "") || "file"}-${Date.now()}-${randomToken}${safeExt}`);
  }
});

const MB_BYTES = 1024 * 1024;
const GB_BYTES = 1024 * 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;
const TRIAL_DURATION_DAYS = 90;

const PROVIDER_MAX_FILE_BYTES = Math.max(
  20 * MB_BYTES,
  Math.min(500 * MB_BYTES, (Number(process.env.STORAGE_PROVIDER_MAX_FILE_MB) || 100) * MB_BYTES)
);

const storagePolicy: {
  provider_max_file_bytes: number;
  max_image_upload_bytes: number;
  max_video_upload_bytes: number;
  max_document_upload_bytes: number;
  grace_period_days: number;
  post_grace_retention_policy: "preserve_indefinitely" | "retention_window";
  post_grace_retention_days: number;
  updated_at: string;
} = {
  provider_max_file_bytes: PROVIDER_MAX_FILE_BYTES,
  max_image_upload_bytes: Math.min(
    PROVIDER_MAX_FILE_BYTES,
    Math.max(MB_BYTES, (Number(process.env.MAX_IMAGE_UPLOAD_MB) || 10) * MB_BYTES)
  ),
  max_video_upload_bytes: Math.min(
    PROVIDER_MAX_FILE_BYTES,
    Math.max(MB_BYTES, (Number(process.env.MAX_VIDEO_UPLOAD_MB) || 20) * MB_BYTES)
  ),
  max_document_upload_bytes: Math.min(
    PROVIDER_MAX_FILE_BYTES,
    Math.max(MB_BYTES, (Number(process.env.MAX_DOCUMENT_UPLOAD_MB) || 20) * MB_BYTES)
  ),
  grace_period_days: Math.max(1, Math.min(180, Number(process.env.SUBSCRIPTION_GRACE_DAYS) || 30)),
  post_grace_retention_policy: "preserve_indefinitely",
  post_grace_retention_days: Math.max(30, Math.min(3650, Number(process.env.POST_GRACE_RETENTION_DAYS) || 365)),
  updated_at: new Date().toISOString()
};

const uploadAvatar = multer({
  storage,
  limits: { fileSize: PROVIDER_MAX_FILE_BYTES, files: 1 },
  fileFilter: makeSafeUploadFileFilter(["image"])
});

const uploadPortfolio = multer({
  storage,
  limits: { fileSize: PROVIDER_MAX_FILE_BYTES, files: 1 },
  fileFilter: makeSafeUploadFileFilter(["image", "video", "document"])
});

const uploadVideoOnly = multer({
  storage,
  limits: { fileSize: PROVIDER_MAX_FILE_BYTES, files: 1 },
  fileFilter: makeSafeUploadFileFilter(["video"])
});

const uploadMedia = multer({
  storage,
  limits: { fileSize: PROVIDER_MAX_FILE_BYTES, files: 1 },
  fileFilter: makeSafeUploadFileFilter(["image", "video"])
});

// Cloudflare D1 persistence (SQLite). Data is kept in memory for fast synchronous
// reads and written through to the D1 table `kv_records` (collection, id, data).
// Without the CLOUDFLARE_* variables the server falls back to memory only.
const CF_ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID?.trim() || "";
const CF_D1_DATABASE_ID = process.env.CLOUDFLARE_D1_DATABASE_ID?.trim() || "";
const CF_API_TOKEN = process.env.CLOUDFLARE_API_TOKEN?.trim() || "";
const D1_ENABLED = Boolean(CF_ACCOUNT_ID && CF_D1_DATABASE_ID && CF_API_TOKEN);
// Writes in flight for the current request (see the middleware above).
const requestWrites = new AsyncLocalStorage<Set<Promise<unknown>>>();
// Writes to the same record run in order; writes to different records run in parallel.
const writeChains = new Map<string, Promise<unknown>>();
let loadedRecordCount = 0;

async function d1Query(sql: string, params: unknown[] = []): Promise<any[]> {
  const url = `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/d1/database/${CF_D1_DATABASE_ID}/query`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${CF_API_TOKEN}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ sql, params })
  });
  const payload: any = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    throw new Error(`D1 query failed (${response.status}): ${JSON.stringify(payload?.errors || payload)}`);
  }
  return payload.result?.[0]?.results || [];
}

// Queues one write behind earlier writes to the same key, and registers it with the current request.
function enqueueKeyedWrite(key: string, op: () => Promise<unknown>, label: string): void {
  const previous = writeChains.get(key) || Promise.resolve();
  const current = previous
    .then(op)
    .catch((err) => console.error(`${label} failed:`, err?.message || err));
  writeChains.set(key, current);
  void current.then(() => {
    if (writeChains.get(key) === current) writeChains.delete(key);
  });
  requestWrites.getStore()?.add(current);
}

function queueD1Write(key: string, op: () => Promise<unknown>): void {
  if (!D1_ENABLED) return;
  enqueueKeyedWrite(`d1:${key}`, op, "D1 write");
}

// Cloudflare R2 (S3-compatible) object storage for uploaded files.
// Local disk stays a working copy; R2 is the durable copy served when the local file is gone.
const CF_R2_BUCKET = process.env.CLOUDFLARE_R2_BUCKET?.trim() || "artconnect-uploads";
const R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID?.trim() || "";
const R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY?.trim() || "";
const R2_ENABLED = Boolean(CF_ACCOUNT_ID && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY);
const r2Client = R2_ENABLED
  ? new S3Client({
      region: "auto",
      endpoint: `https://${CF_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY }
    })
  : null;

function isSafeUploadName(name: string): boolean {
  return /^[a-zA-Z0-9._-]+$/.test(name) && !name.startsWith("tmp-");
}

// Queued after D1 writes, so responses wait for uploads to reach R2 as well.
function queueR2Op(filename: string, op: () => Promise<unknown>): void {
  if (!R2_ENABLED) return;
  enqueueKeyedWrite(`r2:${filename}`, op, "R2 operation");
}

function mirrorUploadToR2(filename: string, contentType: string): void {
  if (!isSafeUploadName(filename)) return;
  const localPath = path.join(uploadsDir, filename);
  queueR2Op(filename, async () => {
    if (!fs.existsSync(localPath)) return;
    await r2Client!.send(
      new PutObjectCommand({
        Bucket: CF_R2_BUCKET,
        Key: filename,
        Body: fs.readFileSync(localPath),
        ContentType: contentType || "application/octet-stream",
        CacheControl: "private, no-store"
      })
    );
  });
}

function deleteUploadFromR2(filename: string): void {
  if (!isSafeUploadName(filename)) return;
  queueR2Op(filename, () => r2Client!.send(new DeleteObjectCommand({ Bucket: CF_R2_BUCKET, Key: filename })));
}

// Streams an upload from R2 when it is not on local disk. Returns false when not found.
async function streamUploadFromR2(filename: string, res: express.Response, downloadName?: string): Promise<boolean> {
  if (!R2_ENABLED || !isSafeUploadName(filename)) return false;
  try {
    const object = await r2Client!.send(new GetObjectCommand({ Bucket: CF_R2_BUCKET, Key: filename }));
    if (!object.Body) return false;
    if (object.ContentType) res.setHeader("Content-Type", object.ContentType);
    if (downloadName) {
      res.setHeader("Content-Disposition", `attachment; filename="${downloadName.replace(/["\\]/g, "_")}"`);
    }
    const body = object.Body as NodeJS.ReadableStream;
    await new Promise<void>((resolve, reject) => {
      body.on("error", reject);
      res.on("finish", () => resolve());
      res.on("close", () => resolve());
      (body as any).pipe(res);
    });
    return true;
  } catch (err: any) {
    if (err?.name !== "NoSuchKey" && err?.$metadata?.httpStatusCode !== 404) {
      console.error("R2 read failed:", err?.message || err);
    }
    return false;
  }
}

// Waits until the writes started by this request have completed.
// Writes queued while waiting are included too.
async function flushRequestWrites(writes: Set<Promise<unknown>>): Promise<void> {
  while (writes.size > 0) {
    const batch = Array.from(writes);
    writes.clear();
    await Promise.all(batch);
  }
}

class PersistentMap<V> extends Map<string, V> {
  private readonly collection: string;

  constructor(collection: string) {
    super();
    this.collection = collection;
  }

  set(key: string, value: V): this {
    super.set(key, value);
    const serialized = JSON.stringify(value) ?? "null";
    const collection = this.collection;
    queueD1Write(`${collection}:${key}`, () =>
      d1Query(
        "INSERT INTO kv_records (collection, id, data, updated_at) VALUES (?, ?, ?, datetime('now')) " +
          "ON CONFLICT(collection, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at",
        [collection, key, serialized]
      )
    );
    return this;
  }

  delete(key: string): boolean {
    const existed = super.delete(key);
    const collection = this.collection;
    queueD1Write(`${collection}:${key}`, () =>
      d1Query("DELETE FROM kv_records WHERE collection = ? AND id = ?", [collection, key])
    );
    return existed;
  }

  // Used only while loading from D1: fills memory without writing back.
  hydrate(key: string, value: V): void {
    Map.prototype.set.call(this, key, value);
  }
}

async function loadPersistentState(): Promise<void> {
  if (!D1_ENABLED) return;
  const rows = await d1Query("SELECT collection, id, data FROM kv_records");
  const targets: Record<string, PersistentMap<any>> = {
    users, posts, comments, news, projects, payments, messages, subscriptions,
    storedFiles, inAppNotifications, organizationAccounts, partnerCodes
  };
  for (const row of rows) {
    const target = targets[row.collection];
    if (!target) continue;
    target.hydrate(row.id, JSON.parse(row.data));
    loadedRecordCount++;
  }
  console.log(`D1: loaded ${loadedRecordCount} records`);
}

// In-memory data stores, persisted to D1 when configured
const users = new PersistentMap<any>("users");
const posts = new PersistentMap<any>("posts");
const comments = new PersistentMap<any>("comments");
const news = new PersistentMap<any>("news");
const projects = new PersistentMap<any>("projects");
const payments = new PersistentMap<any>("payments");
const messages = new PersistentMap<any>("messages");
const subscriptions = new PersistentMap<SubscriptionRecord>("subscriptions");
const storedFiles = new PersistentMap<StoredFileRecord>("storedFiles");
const inAppNotifications = new PersistentMap<InAppNotificationRecord[]>("inAppNotifications");
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();
const organizationAccounts = new PersistentMap<OrganizationAccountRecord>("organizationAccounts");
const partnerCodes = new PersistentMap<PartnerCodeRecord>("partnerCodes");
const processedStripeEvents = new Set<string>();
const userUploadQueues = new Map<string, Promise<void>>();

async function withUserUploadLock<T>(userId: string, task: () => Promise<T>): Promise<T> {
  const previous = userUploadQueues.get(userId) || Promise.resolve();
  let releaseCurrent: () => void = () => {};
  const current = new Promise<void>((resolve) => {
    releaseCurrent = resolve;
  });
  const chained = previous.catch(() => {}).then(() => current);
  userUploadQueues.set(userId, chained);
  await previous.catch(() => {});
  try {
    return await task();
  } finally {
    releaseCurrent();
    if (userUploadQueues.get(userId) === chained) {
      userUploadQueues.delete(userId);
    }
  }
}

type SubscriptionPlanId = "trial" | "basic" | "standard" | "premium" | "custom";
type SubscriptionStatus =
  | "trialing"
  | "active"
  | "past_due"
  | "payment_failed"
  | "expired"
  | "read_only_grace"
  | "cancelled";

interface SubscriptionRecord {
  user_id: string;
  plan: SubscriptionPlanId;
  status: SubscriptionStatus;
  custom_price_usd: number | null;
  custom_quota_bytes: number | null;
  trial_started_at: string | null;
  trial_ends_at: string | null;
  grace_ends_at: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  next_renewal_at: string | null;
  cancel_at_period_end?: boolean;
  payment_status: "none" | "trial" | "paid" | "pending" | "past_due" | "failed" | "cancelled";
  payment_provider: "stripe" | "manual_admin" | "none";
  provider_customer_id: string | null;
  provider_subscription_id: string | null;
  last_payment_at: string | null;
  cancelled_at: string | null;
  updated_at: string;
}

type OrganizationStatsTierId = "partenaire" | "basic" | "standard" | "premium" | "custom";
type OrganizationAccountStatus = "pending_payment" | "active" | "suspended" | "expired" | "cancelled" | "payment_failed";
type StatsCapability = "overview" | "registrations" | "trends" | "advanced" | "export";

interface OrganizationAccountRecord {
  user_id: string;
  tier: OrganizationStatsTierId;
  status: OrganizationAccountStatus;
  billing_period: "monthly" | "custom";
  currency: "USD";
  custom_price_usd: number | null;
  computed_monthly_price_usd: number;
  max_codes: number;
  campaigns_enabled: boolean;
  can_export: boolean;
  exports_limit_monthly: number;
  exports_used_this_month: number;
  max_users: number;
  authorized_users_count: number;
  allowed_sections: StatsCapability[];
  allowed_filters: string[];
  allowed_indicators: string[];
  country_scope: string | null;
  expires_at: string | null;
  payment_status: "none" | "pending" | "paid" | "failed" | "cancelled" | "admin_granted";
  payment_provider: "stripe" | "admin_manual" | "none";
  provider_customer_id: string | null;
  provider_subscription_id: string | null;
  last_payment_at: string | null;
  updated_at: string;
}

interface PartnerCodeRecord {
  id: string;
  code: string;
  organization_user_id: string;
  label: string;
  campaign_name: string;
  target_country: string | null;
  status: "active" | "suspended";
  max_uses: number | null;
  signups_count: number;
  completed_profiles_count: number;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

interface ImageCompressionReport {
  attempted: boolean;
  applied: boolean;
  kept_original: boolean;
  failed: boolean;
  lossy: boolean;
  profile: "portfolio" | "community" | "avatar";
  original_size_bytes: number;
  compressed_size_bytes: number;
  saved_bytes: number;
  savings_percent: number;
  output_format: string;
  original_width?: number | null;
  original_height?: number | null;
  output_width?: number | null;
  output_height?: number | null;
  metadata_stripped: boolean;
  orientation_normalized: boolean;
  needs_further_reduction: boolean;
  note: string;
}

interface StoredFileRecord {
  id: string;
  owner_id: string;
  sha256: string;
  source_sha256?: string | null;
  filename: string;
  url: string;
  original_name: string;
  mime_type: string;
  media_kind: "image" | "video" | "document";
  size_bytes: number;
  compression?: ImageCompressionReport | null;
  is_private: boolean;
  retention_locked_until: string | null;
  created_at: string;
}

interface InAppNotificationRecord {
  id: string;
  user_id: string;
  milestone_key: string;
  level: "info" | "warning" | "urgent";
  title: string;
  message: string;
  action_url: string;
  read: boolean;
  created_at: string;
}

const SUBSCRIPTION_PLANS: Record<
  SubscriptionPlanId,
  {
    id: SubscriptionPlanId;
    name_fr: string;
    name_en: string;
    price_usd: number | null;
    quota_bytes: number | null;
    duration_days?: number;
    selectable: boolean;
    admin_only?: boolean;
    unlimited_photo_count?: boolean;
  }
> = {
  trial: {
    id: "trial",
    name_fr: "Essai gratuit 90 jours",
    name_en: "90-Day Free Trial",
    price_usd: 0,
    quota_bytes: 100 * MB_BYTES,
    duration_days: TRIAL_DURATION_DAYS,
    selectable: false
  },
  basic: {
    id: "basic",
    name_fr: "Basic",
    name_en: "Basic",
    price_usd: 10,
    quota_bytes: 500 * MB_BYTES,
    selectable: true
  },
  standard: {
    id: "standard",
    name_fr: "Standard",
    name_en: "Standard",
    price_usd: 40,
    quota_bytes: 2 * GB_BYTES,
    selectable: true
  },
  premium: {
    id: "premium",
    name_fr: "Premium",
    name_en: "Premium",
    price_usd: 100,
    quota_bytes: 5 * GB_BYTES,
    selectable: true,
    unlimited_photo_count: true
  },
  custom: {
    id: "custom",
    name_fr: "Ajustable",
    name_en: "Custom",
    price_usd: null,
    quota_bytes: null,
    selectable: false,
    admin_only: true
  }
};

function findUserById(userId?: string | null): any | null {
  if (!userId) return null;
  for (const u of users.values()) {
    if (u.id === userId) return u;
  }
  return null;
}

function isIndividualSubscriber(user: any): boolean {
  return Boolean(user && (user.role === "personne_physique" || user.role === "artist"));
}

function isOrganizationUser(user: any): boolean {
  return Boolean(
    user &&
      user.role !== "admin" &&
      (user.role === "partenaire" || user.role === "personne_morale" || user.account_type === "partner")
  );
}

const ORGANIZATION_STATS_TIERS: Record<
  OrganizationStatsTierId,
  {
    id: OrganizationStatsTierId;
    name_fr: string;
    name_en: string;
    base_price_usd: number | null;
    included_codes: number;
    included_users: number;
    campaigns_included: boolean;
    can_export: boolean;
    exports_limit_monthly: number;
    capabilities: StatsCapability[];
    allowed_filters: string[];
    description_fr: string;
    description_en: string;
  }
> = {
  partenaire: {
    id: "partenaire",
    name_fr: "Partenaire",
    name_en: "Partner",
    base_price_usd: 0,
    included_codes: 1,
    included_users: 1,
    campaigns_included: true,
    can_export: false,
    exports_limit_monthly: 0,
    capabilities: ["overview"],
    allowed_filters: ["country"],
    description_fr: "Statistiques agrégées de base et code partenaire institutionnel.",
    description_en: "Basic aggregated statistics and institutional partner code."
  },
  basic: {
    id: "basic",
    name_fr: "Basic Organisation",
    name_en: "Basic Organization",
    base_price_usd: 49,
    included_codes: 2,
    included_users: 2,
    campaigns_included: true,
    can_export: false,
    exports_limit_monthly: 0,
    capabilities: ["overview", "registrations"],
    allowed_filters: ["country", "period", "partner_code"],
    description_fr: "Inscriptions et profils complétés par période et campagnes de codes partenaires.",
    description_en: "Registrations and completed profiles by period and partner code campaigns."
  },
  standard: {
    id: "standard",
    name_fr: "Standard Organisation",
    name_en: "Standard Organization",
    base_price_usd: 149,
    included_codes: 5,
    included_users: 5,
    campaigns_included: true,
    can_export: false,
    exports_limit_monthly: 0,
    capabilities: ["overview", "registrations", "trends"],
    allowed_filters: ["country", "region", "city", "domain", "sector", "gender", "period", "partner_code"],
    description_fr: "Tendances par discipline, pays, région, ville, genre et activité.",
    description_en: "Trends by discipline, country, region, city, gender, and activity."
  },
  premium: {
    id: "premium",
    name_fr: "Premium Organisation",
    name_en: "Premium Organization",
    base_price_usd: 349,
    included_codes: 15,
    included_users: 15,
    campaigns_included: true,
    can_export: true,
    exports_limit_monthly: 50,
    capabilities: ["overview", "registrations", "trends", "advanced", "export"],
    allowed_filters: ["country", "region", "city", "domain", "sector", "gender", "period", "partner_code", "profile_tag"],
    description_fr: "Tableaux de bord complets, comparaisons multi-pays et exports agrégés anonymisés.",
    description_en: "Full dashboards, multi-country comparisons, and anonymized aggregated exports."
  },
  custom: {
    id: "custom",
    name_fr: "Ajustable Organisation",
    name_en: "Custom Organization",
    base_price_usd: null,
    included_codes: 10,
    included_users: 10,
    campaigns_included: true,
    can_export: true,
    exports_limit_monthly: 100,
    capabilities: ["overview", "registrations", "trends", "advanced", "export"],
    allowed_filters: ["country", "region", "city", "domain", "sector", "gender", "period", "partner_code", "profile_tag"],
    description_fr: "Indicateurs, filtres, nombre de codes, exports, utilisateurs et durée sur mesure.",
    description_en: "Custom indicators, filters, code count, exports, users, and duration."
  }
};

const ORG_PRICING_ADDONS = {
  extra_code_usd: 15,
  extra_user_usd: 20,
  campaigns_addon_usd: 25,
  export_addon_usd: 60
};

function computeOrganizationQuote(params: {
  tier: OrganizationStatsTierId;
  max_codes?: number;
  max_users?: number;
  campaigns_enabled?: boolean;
  can_export?: boolean;
  custom_price_usd?: number | null;
}) {
  const tierDef = ORGANIZATION_STATS_TIERS[params.tier] || ORGANIZATION_STATS_TIERS.basic;
  if (params.tier === "custom" && typeof params.custom_price_usd === "number" && params.custom_price_usd >= 0) {
    return {
      monthly_usd: Math.round(params.custom_price_usd * 100) / 100,
      breakdown: { base_usd: params.custom_price_usd, extra_codes_usd: 0, extra_users_usd: 0, campaigns_usd: 0, export_usd: 0 }
    };
  }
  const baseUsd = tierDef.base_price_usd ?? 49;
  const targetCodes = Math.max(tierDef.included_codes, Number(params.max_codes ?? tierDef.included_codes));
  const targetUsers = Math.max(tierDef.included_users, Number(params.max_users ?? tierDef.included_users));
  const extraCodesUsd = Math.max(0, targetCodes - tierDef.included_codes) * ORG_PRICING_ADDONS.extra_code_usd;
  const extraUsersUsd = Math.max(0, targetUsers - tierDef.included_users) * ORG_PRICING_ADDONS.extra_user_usd;
  const campaignsUsd = params.campaigns_enabled && !tierDef.campaigns_included ? ORG_PRICING_ADDONS.campaigns_addon_usd : 0;
  const exportUsd = params.can_export && !tierDef.can_export ? ORG_PRICING_ADDONS.export_addon_usd : 0;
  return {
    monthly_usd: Math.round((baseUsd + extraCodesUsd + extraUsersUsd + campaignsUsd + exportUsd) * 100) / 100,
    breakdown: { base_usd: baseUsd, extra_codes_usd: extraCodesUsd, extra_users_usd: extraUsersUsd, campaigns_usd: campaignsUsd, export_usd: exportUsd }
  };
}

function getPaymentProvidersInfo() {
  const stripeConfigured = Boolean(process.env.STRIPE_SECRET_KEY?.trim());
  const stripeWebhookConfigured = Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim());
  const cameroonProvider = process.env.CAMEROON_PSP_PROVIDER?.trim() || null;
  const cameroonConfigured = Boolean(cameroonProvider && process.env.CAMEROON_PSP_API_KEY?.trim());
  return {
    stripe: {
      configured: stripeConfigured,
      webhook_configured: stripeWebhookConfigured,
      currency: "USD",
      supports_cameroon_local_payout: false,
      supports_mobile_money_xaf: false,
      note_fr: "Stripe encaisse les cartes internationales en USD/EUR uniquement. Il ne permet pas de reverser directement vers un compte bancaire camerounais ou Mobile Money en FCFA (XAF). Aucune conversion FCFA fixe garantie : taux et frais fixés par Stripe et la banque émettrice.",
      note_en: "Stripe collects international cards in USD/EUR only and does not support direct payouts to Cameroonian bank accounts or XAF Mobile Money."
    },
    cameroon_local: {
      provider: cameroonProvider,
      configured: cameroonConfigured,
      required_elements: [
        "Compte marchand vérifié (KYB) auprès d'un prestataire CEMAC/Cameroun (CinetPay, Flutterwave, NotchPay ou Campay)",
        "Clés API serveur (CAMEROON_PSP_PROVIDER, CAMEROON_PSP_API_KEY, CAMEROON_PSP_SITE_ID, CAMEROON_PSP_WEBHOOK_SECRET)",
        "URL webhook HTTPS enregistrée côté prestataire et vérification de signature serveur"
      ]
    }
  };
}

function registerPartnerCodeRecord(params: {
  code: string;
  organization_user_id: string;
  label?: string;
  campaign_name?: string;
  target_country?: string | null;
  max_uses?: number | null;
  expires_at?: string | null;
  status?: "active" | "suspended";
}): PartnerCodeRecord {
  const cleanCode = params.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  const existing = Array.from(partnerCodes.values()).find((c) => c.code === cleanCode);
  if (existing) return existing;
  const nowIso = new Date().toISOString();
  const record: PartnerCodeRecord = {
    id: uuidv4(),
    code: cleanCode,
    organization_user_id: params.organization_user_id,
    label: params.label || "Code principal",
    campaign_name: params.campaign_name || "Campagne institutionnelle",
    target_country: params.target_country || null,
    status: params.status || "active",
    max_uses: typeof params.max_uses === "number" ? params.max_uses : null,
    signups_count: 0,
    completed_profiles_count: 0,
    expires_at: params.expires_at || null,
    created_at: nowIso,
    updated_at: nowIso
  };
  partnerCodes.set(record.id, record);
  return record;
}

function getPartnerCodesForOrg(orgUserId: string): PartnerCodeRecord[] {
  return Array.from(partnerCodes.values())
    .filter((c) => c.organization_user_id === orgUserId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

function isProfileCompleted(user: any): boolean {
  return Boolean(
    user &&
      user.bio &&
      String(user.bio).trim().length >= 20 &&
      user.city &&
      user.country &&
      (user.profession || user.domain || user.organization_name)
  );
}

function syncPartnerCodeCounters(codeUpper: string) {
  const rec = Array.from(partnerCodes.values()).find((c) => c.code === codeUpper);
  if (!rec) return;
  let signups = 0;
  let completed = 0;
  for (const u of users.values()) {
    if (u.referral_partner_code === codeUpper) {
      signups += 1;
      if (isProfileCompleted(u)) completed += 1;
    }
  }
  rec.signups_count = signups;
  rec.completed_profiles_count = completed;
  rec.updated_at = new Date().toISOString();
  partnerCodes.set(rec.id, rec);
}

function ensureOrganizationAccount(user: any): OrganizationAccountRecord | null {
  if (!isOrganizationUser(user)) return null;
  if (user.partner_code) {
    registerPartnerCodeRecord({
      code: user.partner_code,
      organization_user_id: user.id,
      label: "Code principal",
      campaign_name: user.organization_name || "Campagne partenaire",
      target_country: user.country || null
    });
  }
  const existing = organizationAccounts.get(user.id);
  if (existing) return existing;

  const isLegacyPartner = user.role === "partenaire" || user.account_type === "partner";
  const defaultTier: OrganizationStatsTierId = isLegacyPartner ? "partenaire" : "basic";
  const tierDef = ORGANIZATION_STATS_TIERS[defaultTier];
  const existingPayment = payments.get(user.id);
  const isPaidLegacy = Boolean(existingPayment?.has_paid) || isLegacyPartner;
  const nowIso = new Date().toISOString();
  const quote = computeOrganizationQuote({
    tier: defaultTier,
    max_codes: tierDef.included_codes,
    max_users: tierDef.included_users,
    campaigns_enabled: tierDef.campaigns_included,
    can_export: tierDef.can_export
  });

  const rec: OrganizationAccountRecord = {
    user_id: user.id,
    tier: defaultTier,
    status: isPaidLegacy ? "active" : "pending_payment",
    billing_period: "monthly",
    currency: "USD",
    custom_price_usd: defaultTier === "custom" ? quote.monthly_usd : null,
    computed_monthly_price_usd: quote.monthly_usd,
    max_codes: tierDef.included_codes,
    campaigns_enabled: tierDef.campaigns_included,
    can_export: tierDef.can_export,
    exports_limit_monthly: tierDef.exports_limit_monthly,
    exports_used_this_month: 0,
    max_users: tierDef.included_users,
    authorized_users_count: 1,
    allowed_sections: [...tierDef.capabilities],
    allowed_filters: [...tierDef.allowed_filters],
    allowed_indicators: ["members", "campaigns", "disciplines", "geography", "activity"],
    country_scope: user.country || null,
    expires_at: null,
    payment_status: isPaidLegacy ? (isLegacyPartner ? "admin_granted" : "paid") : "none",
    payment_provider: isPaidLegacy ? "admin_manual" : "none",
    provider_customer_id: null,
    provider_subscription_id: null,
    last_payment_at: existingPayment?.paid_at || null,
    updated_at: nowIso
  };
  organizationAccounts.set(user.id, rec);
  return rec;
}

function resolveEffectiveOrganizationAccount(user: any): (OrganizationAccountRecord & { tier_name_fr: string; tier_name_en: string; codes_count: number; is_access_active: boolean }) | null {
  const base = ensureOrganizationAccount(user);
  if (!base) return null;
  let effectiveStatus = base.status;
  if (base.expires_at) {
    const expMs = Date.parse(base.expires_at);
    if (Number.isFinite(expMs) && Date.now() > expMs && effectiveStatus === "active") {
      effectiveStatus = "expired";
    }
  }
  const tierDef = ORGANIZATION_STATS_TIERS[base.tier] || ORGANIZATION_STATS_TIERS.basic;
  const codes = getPartnerCodesForOrg(user.id);
  const isAccessActive =
    effectiveStatus === "active" &&
    base.authorized_users_count <= base.max_users;
  return {
    ...base,
    status: effectiveStatus,
    tier_name_fr: tierDef.name_fr,
    tier_name_en: tierDef.name_en,
    codes_count: codes.length,
    is_access_active: isAccessActive
  };
}

function ensureUserSubscription(user: any): SubscriptionRecord | null {
  if (!isIndividualSubscriber(user)) return null;
  const existing = subscriptions.get(user.id);
  if (existing) return existing;

  const activatedAt = user.activated_at || user.created_at || new Date().toISOString();
  if (user.approval_status === "approved" && !user.activated_at) {
    user.activated_at = activatedAt;
  }
  const startMs = Number.isNaN(Date.parse(activatedAt)) ? Date.now() : Date.parse(activatedAt);
  const trialEndsMs = startMs + TRIAL_DURATION_DAYS * DAY_MS;
  const graceEndsMs = trialEndsMs + storagePolicy.grace_period_days * DAY_MS;

  const record: SubscriptionRecord = {
    user_id: user.id,
    plan: "trial",
    status: "trialing",
    custom_price_usd: null,
    custom_quota_bytes: null,
    trial_started_at: new Date(startMs).toISOString(),
    trial_ends_at: new Date(trialEndsMs).toISOString(),
    grace_ends_at: new Date(graceEndsMs).toISOString(),
    current_period_start: new Date(startMs).toISOString(),
    current_period_end: new Date(trialEndsMs).toISOString(),
    next_renewal_at: null,
    payment_status: "trial",
    payment_provider: "none",
    provider_customer_id: null,
    provider_subscription_id: null,
    last_payment_at: null,
    cancelled_at: null,
    updated_at: new Date().toISOString()
  };
  subscriptions.set(user.id, record);
  return record;
}

function resolveEffectiveSubscription(user: any) {
  const base = ensureUserSubscription(user);
  if (!base) return null;

  const now = Date.now();
  let effectiveStatus: SubscriptionStatus = base.status;
  let effectivePaymentStatus = base.payment_status;

  const trialEndsMs = base.trial_ends_at ? Date.parse(base.trial_ends_at) : NaN;
  const periodEndsMs = base.current_period_end ? Date.parse(base.current_period_end) : NaN;
  let graceEndsMs = base.grace_ends_at ? Date.parse(base.grace_ends_at) : NaN;

  if (base.plan === "trial" && effectiveStatus === "trialing" && Number.isFinite(trialEndsMs) && now > trialEndsMs) {
    if (!Number.isFinite(graceEndsMs)) {
      graceEndsMs = trialEndsMs + storagePolicy.grace_period_days * DAY_MS;
      base.grace_ends_at = new Date(graceEndsMs).toISOString();
    }
    effectiveStatus = now <= graceEndsMs ? "read_only_grace" : "expired";
    effectivePaymentStatus = "none";
  } else if (base.plan !== "trial" && effectiveStatus === "active" && Number.isFinite(periodEndsMs) && now > periodEndsMs) {
    if (!Number.isFinite(graceEndsMs)) {
      graceEndsMs = periodEndsMs + storagePolicy.grace_period_days * DAY_MS;
      base.grace_ends_at = new Date(graceEndsMs).toISOString();
    }
    effectiveStatus = now <= graceEndsMs ? "read_only_grace" : "expired";
    effectivePaymentStatus = "past_due";
  } else if ((effectiveStatus === "past_due" || effectiveStatus === "payment_failed") && Number.isFinite(graceEndsMs) && now > graceEndsMs) {
    effectiveStatus = "expired";
  } else if (effectiveStatus === "read_only_grace" && Number.isFinite(graceEndsMs) && now > graceEndsMs) {
    effectiveStatus = "expired";
  }

  const planDef = SUBSCRIPTION_PLANS[base.plan] || SUBSCRIPTION_PLANS.trial;
  const quotaBytes =
    base.plan === "custom"
      ? Math.max(0, Number(base.custom_quota_bytes) || 5 * GB_BYTES)
      : (base.custom_quota_bytes !== null && base.custom_quota_bytes >= 0
          ? base.custom_quota_bytes
          : (planDef.quota_bytes || 100 * MB_BYTES));
  const priceUsd =
    base.plan === "custom"
      ? Math.max(0, Number(base.custom_price_usd) || 0)
      : (base.custom_price_usd !== null && base.custom_price_usd >= 0
          ? base.custom_price_usd
          : (planDef.price_usd || 0));

  const canUpload = effectiveStatus === "trialing" || effectiveStatus === "active";
  const canUsePaidFeatures = effectiveStatus === "trialing" || effectiveStatus === "active";
  const trialDaysRemaining = Number.isFinite(trialEndsMs) ? Math.max(0, Math.ceil((trialEndsMs - now) / DAY_MS)) : 0;
  const graceDaysRemaining = Number.isFinite(graceEndsMs) ? Math.max(0, Math.ceil((graceEndsMs - now) / DAY_MS)) : 0;

  return {
    ...base,
    status: effectiveStatus,
    payment_status: effectivePaymentStatus,
    plan_name_fr: planDef.name_fr,
    plan_name_en: planDef.name_en,
    price_usd: priceUsd,
    quota_bytes: quotaBytes,
    can_upload: canUpload,
    can_use_paid_features: canUsePaidFeatures,
    is_read_only: !canUpload,
    is_in_grace: effectiveStatus === "read_only_grace",
    files_preserved: true,
    grace_period_days_configured: storagePolicy.grace_period_days,
    post_grace_retention_policy: storagePolicy.post_grace_retention_policy,
    post_grace_retention_days: storagePolicy.post_grace_retention_days,
    auto_renewal_requires_explicit_consent: true,
    unlimited_photo_count: base.plan === "premium",
    trial_days_remaining: trialDaysRemaining,
    grace_days_remaining: graceDaysRemaining,
    provider_configured: Boolean(process.env.STRIPE_SECRET_KEY?.trim())
  };
}

function addUserNotificationIfMissing(
  userId: string,
  milestoneKey: string,
  payload: Omit<InAppNotificationRecord, "id" | "user_id" | "milestone_key" | "read" | "created_at">
) {
  const existing = inAppNotifications.get(userId) || [];
  if (existing.some((n) => n.milestone_key === milestoneKey)) {
    return;
  }
  const entry: InAppNotificationRecord = {
    id: uuidv4(),
    user_id: userId,
    milestone_key: milestoneKey,
    ...payload,
    read: false,
    created_at: new Date().toISOString()
  };
  inAppNotifications.set(userId, [entry, ...existing].slice(0, 50));
}

function syncSubscriptionNotificationsForUser(user: any): InAppNotificationRecord[] {
  if (!user || !isIndividualSubscriber(user)) {
    return inAppNotifications.get(user?.id || "") || [];
  }
  const sub = resolveEffectiveSubscription(user);
  if (!sub) return [];

  if (sub.plan === "trial" && sub.status === "trialing" && sub.trial_ends_at) {
    const trialEndsMs = Date.parse(sub.trial_ends_at);
    const msLeft = trialEndsMs - Date.now();
    const daysLeft = Math.max(0, Math.ceil(msLeft / DAY_MS));

    if (daysLeft <= 14) {
      addUserNotificationIfMissing(user.id, "trial_j14", {
        level: "info",
        title: "Rappel essai gratuit (J-14)",
        message: `Votre essai gratuit de 90 jours se termine dans ${daysLeft} jour(s). Aucun prélèvement automatique ne sera effectué sans votre accord.`,
        action_url: "/subscription"
      });
    }
    if (daysLeft <= 7) {
      addUserNotificationIfMissing(user.id, "trial_j7", {
        level: "warning",
        title: "Fin d'essai dans 7 jours (J-7)",
        message: `Il reste ${daysLeft} jour(s) à votre essai gratuit. Choisissez une formule Basic, Standard ou Premium pour éviter le passage en lecture seule.`,
        action_url: "/subscription"
      });
    }
    if (daysLeft <= 2) {
      addUserNotificationIfMissing(user.id, "trial_j2", {
        level: "urgent",
        title: "Fin d'essai imminente (J-2)",
        message: `Votre essai se termine dans ${daysLeft} jour(s). Sans abonnement payé, votre compte passera en lecture seule (${storagePolicy.grace_period_days} jours de grâce).`,
        action_url: "/subscription"
      });
    }
    if (daysLeft <= 0 || msLeft <= DAY_MS) {
      addUserNotificationIfMissing(user.id, "trial_j0", {
        level: "urgent",
        title: "Dernier jour d'essai gratuit (J-0)",
        message: "Votre essai gratuit de 90 jours arrive à échéance aujourd'hui. Souscrivez maintenant ou conservez vos fichiers en lecture seule pendant la période de grâce.",
        action_url: "/subscription"
      });
    }
  } else if (sub.status === "read_only_grace") {
    addUserNotificationIfMissing(user.id, "trial_grace_active", {
      level: "urgent",
      title: `Compte en lecture seule (grâce de ${storagePolicy.grace_period_days} jours)`,
      message: `Vos publications et nouveaux téléversements sont bloqués. Il reste ${sub.grace_days_remaining} jour(s) pour souscrire ou télécharger vos fichiers. Aucun fichier n'a été supprimé.`,
      action_url: "/subscription"
    });
  } else if (sub.status === "expired") {
    const retentionText =
      storagePolicy.post_grace_retention_policy === "preserve_indefinitely"
        ? "Vos œuvres et fichiers restent conservés sans suppression automatique."
        : `Vos données restent conservées selon la fenêtre de rétention (${storagePolicy.post_grace_retention_days} jours) sans suppression automatique sans votre action.`;
    addUserNotificationIfMissing(user.id, "subscription_expired_retention", {
      level: "urgent",
      title: "Abonnement expiré — Conservation active",
      message: `Votre période de grâce est terminée. ${retentionText} Vous pouvez toujours télécharger ou supprimer vos fichiers et souscrire à tout moment.`,
      action_url: "/subscription"
    });
  }

  return inAppNotifications.get(user.id) || [];
}

function slugifySeo(input: any, fallback = "item"): string {
  if (!input || typeof input !== "string") return fallback;
  const cleaned = input
    .replace(/[’`]/g, "'")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || fallback;
}

function makeUniqueUserSlug(baseText: string, idSuffix?: string): string {
  const base = slugifySeo(baseText, "artiste");
  const existing = Array.from(users.values()).some((u: any) => u.slug === base);
  if (!existing) return base;
  const shortSuffix = (idSuffix || uuidv4()).slice(0, 6).toLowerCase();
  return `${base}-${shortSuffix}`;
}

function resolveSafeBaseUrl(req: any): string {
  const envUrl = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (envUrl && /^https?:\/\/[^/]+$/i.test(envUrl)) {
    return envUrl;
  }

  const forwardedHostRaw = req.headers?.["x-forwarded-host"];
  const candidateHost = Array.isArray(forwardedHostRaw)
    ? forwardedHostRaw[0]
    : (typeof forwardedHostRaw === "string" ? forwardedHostRaw.split(",")[0].trim() : req.get?.("host"));

  if (isTrustedHost(candidateHost)) {
    const rawProto = req.headers?.["x-forwarded-proto"];
    const protoCandidate = Array.isArray(rawProto)
      ? rawProto[0]
      : (typeof rawProto === "string" ? rawProto.split(",")[0].trim().toLowerCase() : req.protocol || "https");
    const safeProto = protoCandidate === "http" ? "http" : "https";
    return `${safeProto}://${candidateHost.trim()}`;
  }

  return "https://artconnectafrica.com";
}

function sanitizeSafeHttpUrl(url?: any): string | null {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 2048 || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeSafeMediaUrl(url?: any, allowDicebear = false): string | null {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 2048 || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("file:") ||
    lower.startsWith("//")
  ) {
    return null;
  }

  if (trimmed.startsWith("/")) {
    if (trimmed.includes("..") || trimmed.includes("\\")) return null;
    const pathOnly = trimmed.split(/[?#]/)[0].toLowerCase();
    if (pathOnly.endsWith(".svg") || pathOnly.endsWith(".svgz")) return null;
    if (trimmed.startsWith("/uploads/")) {
      return `/api${trimmed}`;
    }
    if (trimmed.startsWith("/api/uploads/") || trimmed.startsWith("/images/")) {
      return trimmed;
    }
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    const pathnameLower = parsed.pathname.toLowerCase();
    const isDicebear = parsed.protocol === "https:" && parsed.hostname.toLowerCase() === "api.dicebear.com";
    if ((pathnameLower.endsWith(".svg") || pathnameLower.endsWith(".svgz")) && !(allowDicebear && isDicebear)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function isWithinWordLimit(text: any, maxWords = 200): boolean {
  if (text === undefined || text === null) return true;
  if (typeof text !== "string") return false;
  const words = text.trim().split(/\s+/).filter(Boolean);
  return words.length <= maxWords;
}

function removeUploadedFileSafe(filePath?: string | null): void {
  if (!filePath || typeof filePath !== "string") return;
  try {
    const baseUploads = path.resolve(uploadsDir);
    const resolved = path.resolve(filePath);
    if (resolved !== baseUploads && resolved.startsWith(`${baseUploads}${path.sep}`) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
    deleteUploadFromR2(path.basename(resolved));
  } catch {
    // Ignore cleanup errors
  }
}

function extractLocalUploadFilename(mediaUrl?: string | null): string | null {
  if (!mediaUrl || typeof mediaUrl !== "string") return null;
  let clean = mediaUrl.trim().split(/[?#]/)[0];
  if (clean.startsWith("/api/uploads/")) {
    clean = clean.slice("/api/uploads/".length);
  } else if (clean.startsWith("/uploads/")) {
    clean = clean.slice("/uploads/".length);
  } else {
    return null;
  }
  if (!clean || clean.includes("/") || clean.includes("\\") || clean.includes("..")) return null;
  return clean;
}

function canonicalLocalUploadUrl(mediaUrl?: string | null): string | null {
  const filename = extractLocalUploadFilename(mediaUrl);
  return filename ? `/api/uploads/${filename}` : null;
}

function findStoredFileByFilename(filename?: string | null): StoredFileRecord | null {
  if (!filename) return null;
  for (const rec of storedFiles.values()) {
    if (rec.filename === filename) return rec;
  }
  return null;
}

function findStoredFileByUrl(mediaUrl?: string | null): StoredFileRecord | null {
  const filename = extractLocalUploadFilename(mediaUrl);
  return filename ? findStoredFileByFilename(filename) : null;
}

function findUserFileBySha256(ownerId: string, sha256: string, sourceSha256?: string | null): StoredFileRecord | null {
  for (const rec of storedFiles.values()) {
    if (rec.owner_id !== ownerId) continue;
    const matchesFinal = Boolean(sha256 && rec.sha256 === sha256);
    const matchesSource = Boolean(sourceSha256 && (rec.source_sha256 === sourceSha256 || rec.sha256 === sourceSha256));
    if (matchesFinal || matchesSource) {
      const diskPath = path.join(uploadsDir, rec.filename);
      if (fs.existsSync(diskPath)) {
        return rec;
      }
    }
  }
  return null;
}

function getActualDiskFileSize(filename: string): number {
  try {
    const fullPath = path.join(uploadsDir, filename);
    const baseUploads = path.resolve(uploadsDir);
    const resolved = path.resolve(fullPath);
    if (resolved !== baseUploads && resolved.startsWith(`${baseUploads}${path.sep}`) && fs.existsSync(resolved)) {
      return fs.statSync(resolved).size;
    }
  } catch {
    // ignore stat failure
  }
  return 0;
}

function getFileReferenceLocations(fileUrl: string) {
  const targetCanonical = canonicalLocalUploadUrl(fileUrl) || fileUrl;
  const refs: Array<{ type: string; id: string; label: string; owner_id?: string }> = [];

  for (const u of users.values()) {
    if (canonicalLocalUploadUrl(u.avatar) === targetCanonical || u.avatar === fileUrl) {
      refs.push({ type: "avatar", id: u.id, label: "Avatar", owner_id: u.id });
    }
    const p = u.portfolio || {};
    for (const img of p.images || []) {
      if ((canonicalLocalUploadUrl(img?.url) || img?.url) === targetCanonical) {
        refs.push({ type: "portfolio_image", id: img.id, label: img.title || "Photo portfolio", owner_id: u.id });
      }
    }
    for (const vid of p.videos || []) {
      if ((canonicalLocalUploadUrl(vid?.url) || vid?.url) === targetCanonical) {
        refs.push({ type: "portfolio_video", id: vid.id, label: vid.title || "Vidéo portfolio", owner_id: u.id });
      }
    }
    for (const doc of p.documents || []) {
      if ((canonicalLocalUploadUrl(doc?.url) || doc?.url) === targetCanonical) {
        refs.push({ type: "portfolio_document", id: doc.id, label: doc.title || "Document portfolio", owner_id: u.id });
      }
    }
  }
  for (const p of posts.values()) {
    if (p.media_url && (canonicalLocalUploadUrl(p.media_url) || p.media_url) === targetCanonical) {
      refs.push({ type: "post", id: p.id, label: "Publication communauté", owner_id: p.author_id });
    }
  }
  for (const n of news.values()) {
    if (n.media_url && (canonicalLocalUploadUrl(n.media_url) || n.media_url) === targetCanonical) {
      refs.push({ type: "news", id: n.id, label: n.title || "Actualité" });
    }
  }
  for (const proj of projects.values()) {
    if (proj.image_url && (canonicalLocalUploadUrl(proj.image_url) || proj.image_url) === targetCanonical) {
      refs.push({ type: "project", id: proj.id, label: proj.title || "Projet", owner_id: proj.creator_id });
    }
  }
  return refs;
}

function isLocalUploadReferenced(fileUrl: string): boolean {
  return getFileReferenceLocations(fileUrl).length > 0;
}

function isFilePubliclyReferenced(fileUrl: string): boolean {
  const refs = getFileReferenceLocations(fileUrl);
  for (const ref of refs) {
    if (ref.type === "news") return true;
    if (ref.owner_id) {
      const owner = findUserById(ref.owner_id);
      if (owner && owner.approval_status === "approved") return true;
    }
  }
  return false;
}

function isFileRetentionLocked(record?: StoredFileRecord | null): boolean {
  if (!record?.retention_locked_until) return false;
  const lockMs = Date.parse(record.retention_locked_until);
  return Number.isFinite(lockMs) && lockMs > Date.now();
}

function deleteUploadedLocalFileIfUnused(mediaUrl?: string | null): boolean {
  const filename = extractLocalUploadFilename(mediaUrl);
  if (!filename) return false;
  const canonicalUrl = `/api/uploads/${filename}`;
  if (isLocalUploadReferenced(canonicalUrl) || isLocalUploadReferenced(`/uploads/${filename}`)) {
    return false;
  }
  const record = findStoredFileByFilename(filename);
  if (isFileRetentionLocked(record)) {
    return false;
  }
  removeUploadedFileSafe(path.join(uploadsDir, filename));
  if (record) {
    storedFiles.delete(record.id);
  }
  return true;
}

function computeFileSha256AndSize(filePath: string): { sha256: string; sizeBytes: number } {
  const buffer = fs.readFileSync(filePath);
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const sizeBytes = fs.statSync(filePath).size;
  return { sha256, sizeBytes };
}

function resolveFileRecordSize(urlOrFilename: string): { key: string; sizeBytes: number; record: StoredFileRecord | null; filename: string | null } {
  const filename = urlOrFilename.includes("/")
    ? extractLocalUploadFilename(urlOrFilename)
    : (/^[a-zA-Z0-9._-]+$/.test(urlOrFilename) ? urlOrFilename : null);
  if (!filename) {
    return { key: urlOrFilename, sizeBytes: 0, record: null, filename: null };
  }
  const record = findStoredFileByFilename(filename);
  const diskSize = getActualDiskFileSize(filename);
  const sizeBytes = diskSize > 0 ? diskSize : (record?.size_bytes || 0);
  if (record && diskSize > 0 && record.size_bytes !== diskSize) {
    record.size_bytes = diskSize;
  }
  const key = record ? `file:${record.id}` : `disk:${filename}`;
  return { key, sizeBytes, record, filename };
}

function computeUserStorageSummary(user: any, includeFileList = false) {
  const seenTotal = new Map<string, number>();
  const seenCommunity = new Map<string, number>();
  const seenPortfolio = new Map<string, number>();
  const seenVideos = new Map<string, number>();
  const seenDocuments = new Map<string, number>();
  const seenAvatar = new Map<string, number>();
  let rawReferencedBytes = 0;

  const trackInto = (bucket: Map<string, number>, url?: string | null) => {
    const filename = extractLocalUploadFilename(url);
    if (!filename) return;
    const { key, sizeBytes } = resolveFileRecordSize(filename);
    if (sizeBytes <= 0) return;
    rawReferencedBytes += sizeBytes;
    seenTotal.set(key, sizeBytes);
    bucket.set(key, sizeBytes);
  };

  // Portfolio items
  const pf = user.portfolio || {};
  for (const img of pf.images || []) {
    trackInto(seenPortfolio, img?.url);
  }
  for (const vid of pf.videos || []) {
    trackInto(seenVideos, vid?.url);
  }
  for (const doc of pf.documents || []) {
    trackInto(seenDocuments, doc?.url);
  }

  // Community posts authored by user
  for (const p of posts.values()) {
    if (p.author_id === user.id && p.media_url) {
      const filename = extractLocalUploadFilename(p.media_url);
      if (!filename) continue;
      const { key, sizeBytes, record } = resolveFileRecordSize(filename);
      if (sizeBytes <= 0) continue;
      rawReferencedBytes += sizeBytes;
      seenTotal.set(key, sizeBytes);
      seenCommunity.set(key, sizeBytes);
      if (p.content_type === "video" || record?.media_kind === "video") {
        seenVideos.set(key, sizeBytes);
      }
    }
  }

  // Projects created by user
  for (const proj of projects.values()) {
    if (proj.creator_id === user.id && proj.image_url) {
      trackInto(seenCommunity, proj.image_url);
    }
  }

  // Avatar
  if (user.avatar) {
    trackInto(seenAvatar, user.avatar);
  }

  // Any retained stored files owned by user on disk (e.g. private or retention-locked files)
  for (const rec of storedFiles.values()) {
    if (rec.owner_id === user.id) {
      const diskSize = getActualDiskFileSize(rec.filename);
      if (diskSize > 0) {
        rec.size_bytes = diskSize;
        seenTotal.set(`file:${rec.id}`, diskSize);
      }
    }
  }

  const sumBucket = (m: Map<string, number>) => Array.from(m.values()).reduce((a, b) => a + b, 0);
  const usedBytes = sumBucket(seenTotal);
  const sub = resolveEffectiveSubscription(user);
  const quotaBytes = sub ? sub.quota_bytes : null;
  const remainingBytes = quotaBytes !== null ? Math.max(0, quotaBytes - usedBytes) : null;
  const percentage = quotaBytes && quotaBytes > 0 ? Math.min(100, Math.round((usedBytes / quotaBytes) * 1000) / 10) : 0;
  const deduplicatedSavedBytes = Math.max(0, rawReferencedBytes - usedBytes);
  const warningLevel: "none" | "warning_80" | "critical_95" | "full_100" =
    quotaBytes && quotaBytes > 0
      ? (usedBytes >= quotaBytes ? "full_100" : percentage >= 95 ? "critical_95" : percentage >= 80 ? "warning_80" : "none")
      : "none";

  const summary: any = {
    used_bytes: usedBytes,
    quota_bytes: quotaBytes,
    remaining_bytes: remainingBytes,
    percentage,
    warning_level: warningLevel,
    warnings: {
      at_80: warningLevel === "warning_80" || warningLevel === "critical_95" || warningLevel === "full_100",
      at_95: warningLevel === "critical_95" || warningLevel === "full_100",
      at_100: warningLevel === "full_100"
    },
    limits: {
      provider_max_file_bytes: storagePolicy.provider_max_file_bytes,
      max_image_upload_bytes: storagePolicy.max_image_upload_bytes,
      max_video_upload_bytes: storagePolicy.max_video_upload_bytes,
      max_document_upload_bytes: storagePolicy.max_document_upload_bytes
    },
    deduplicated_saved_bytes: deduplicatedSavedBytes,
    categories: {
      community: { bytes: sumBucket(seenCommunity), count: seenCommunity.size },
      portfolio: { bytes: sumBucket(seenPortfolio), count: seenPortfolio.size },
      videos: { bytes: sumBucket(seenVideos), count: seenVideos.size },
      documents: { bytes: sumBucket(seenDocuments), count: seenDocuments.size },
      avatar: { bytes: sumBucket(seenAvatar), count: seenAvatar.size }
    }
  };

  if (includeFileList) {
    const fileItems: any[] = [];
    for (const rec of storedFiles.values()) {
      if (rec.owner_id !== user.id) continue;
      const diskSize = getActualDiskFileSize(rec.filename);
      if (diskSize <= 0) continue;
      const refs = getFileReferenceLocations(rec.url).filter((r) => !r.owner_id || r.owner_id === user.id);
      fileItems.push({
        id: rec.id,
        url: rec.url,
        original_name: rec.original_name,
        media_kind: rec.media_kind,
        mime_type: rec.mime_type,
        size_bytes: diskSize,
        compression: rec.compression || null,
        is_private: rec.is_private,
        retention_locked_until: rec.retention_locked_until,
        references_count: refs.length,
        references: refs.map((r) => ({ type: r.type, id: r.id, label: r.label })),
        created_at: rec.created_at
      });
    }
    fileItems.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    summary.files = fileItems;
  }

  return summary;
}

async function compressUploadedImageSafe(
  file: Express.Multer.File,
  profile: "portfolio" | "community" | "avatar"
): Promise<{ sourceSha256: string; report: ImageCompressionReport }> {
  const sourceComputed = computeFileSha256AndSize(file.path);
  const originalBytes = sourceComputed.sizeBytes;
  const sourceSha256 = sourceComputed.sha256;

  const maxDimension = profile === "portfolio" ? 2400 : profile === "community" ? 1440 : 512;
  const quality = profile === "portfolio" ? 88 : profile === "community" ? 76 : 80;
  const softWarningThreshold = profile === "portfolio" ? 4 * MB_BYTES : profile === "community" ? 1.8 * MB_BYTES : 500 * 1024;

  const baseFailReport = (note: string, failed: boolean): ImageCompressionReport => ({
    attempted: true,
    applied: false,
    kept_original: true,
    failed,
    lossy: false,
    profile,
    original_size_bytes: originalBytes,
    compressed_size_bytes: originalBytes,
    saved_bytes: 0,
    savings_percent: 0,
    output_format: path.extname(file.filename || "").replace(".", "").toLowerCase() || "original",
    metadata_stripped: false,
    orientation_normalized: false,
    needs_further_reduction: originalBytes > softWarningThreshold,
    note
  });

  const tempCompressedFilename = `${path.basename(file.filename, path.extname(file.filename))}.webp`;
  const tempCompressedPath = path.join(uploadsDir, `tmp-${crypto.randomBytes(6).toString("hex")}-${tempCompressedFilename}`);

  try {
    const meta = await sharp(file.path, { failOn: "none" }).metadata();
    if ((meta.pages || 1) > 1) {
      return {
        sourceSha256,
        report: {
          ...baseFailReport("Image animée conservée au format d'origine pour préserver l'animation.", false),
          original_width: meta.width || null,
          original_height: meta.height || null,
          output_width: meta.width || null,
          output_height: meta.height || null
        }
      };
    }

    const info = await sharp(file.path, { failOn: "none" })
      .rotate()
      .toColorspace("srgb")
      .resize({
        width: maxDimension,
        height: maxDimension,
        fit: "inside",
        withoutEnlargement: true
      })
      .webp({
        quality,
        smartSubsample: true,
        effort: 4
      })
      .toFile(tempCompressedPath);

    const compressedBytes = info.size || fs.statSync(tempCompressedPath).size;
    if (compressedBytes > 0 && compressedBytes < originalBytes) {
      const finalFilename = tempCompressedFilename;
      const finalPath = path.join(uploadsDir, finalFilename);
      const originalPathToDelete = file.path;

      fs.renameSync(tempCompressedPath, finalPath);
      if (originalPathToDelete !== finalPath) {
        removeUploadedFileSafe(originalPathToDelete);
      }

      file.path = finalPath;
      file.filename = finalFilename;
      file.mimetype = "image/webp";
      file.size = compressedBytes;

      const savedBytes = originalBytes - compressedBytes;
      const savingsPercent = Math.max(0, Math.round((savedBytes / originalBytes) * 1000) / 10);
      const needsFurther = compressedBytes > softWarningThreshold;

      return {
        sourceSha256,
        report: {
          attempted: true,
          applied: true,
          kept_original: false,
          failed: false,
          lossy: true,
          profile,
          original_size_bytes: originalBytes,
          compressed_size_bytes: compressedBytes,
          saved_bytes: savedBytes,
          savings_percent: savingsPercent,
          output_format: "webp",
          original_width: meta.width || null,
          original_height: meta.height || null,
          output_width: info.width || null,
          output_height: info.height || null,
          metadata_stripped: true,
          orientation_normalized: true,
          needs_further_reduction: needsFurther,
          note: needsFurther
            ? `Compression WebP avec perte appliquée (-${savingsPercent}%), mais le fichier reste volumineux (${(compressedBytes / MB_BYTES).toFixed(2)} Mo) : envisagez une dimension plus réduite.`
            : profile === "portfolio"
              ? `Compression WebP avec perte haute qualité (portfolio, max ${maxDimension}px, EXIF retirées).`
              : `Compression WebP avec perte optimisée pour le fil (${maxDimension}px, EXIF retirées).`
        }
      };
    }

    // Compressed output was not smaller than original: keep original untouched
    removeUploadedFileSafe(tempCompressedPath);
    return {
      sourceSha256,
      report: {
        ...baseFailReport(
          "Le fichier d'origine était déjà plus léger que la recompression WebP : fichier original conservé.",
          false
        ),
        original_width: meta.width || null,
        original_height: meta.height || null,
        output_width: meta.width || null,
        output_height: meta.height || null
      }
    };
  } catch {
    removeUploadedFileSafe(tempCompressedPath);
    return {
      sourceSha256,
      report: baseFailReport(
        "Le traitement automatique a échoué ; le fichier original validé a été conservé sans écrasement.",
        true
      )
    };
  }
}

function finalizeUploadedUserFile(
  user: any,
  file: Express.Multer.File,
  mediaKind: "image" | "video" | "document",
  options: {
    isPrivate?: boolean;
    ignoreQuota?: boolean;
    sourceSha256?: string | null;
    compression?: ImageCompressionReport | null;
  } = {}
): { error?: { status: number; detail: string; code?: string }; record?: StoredFileRecord; deduplicated?: boolean; compression?: ImageCompressionReport | null } {
  let sha256 = "";
  let sizeBytes = 0;
  try {
    const computed = computeFileSha256AndSize(file.path);
    sha256 = computed.sha256;
    sizeBytes = computed.sizeBytes;
  } catch {
    removeUploadedFileSafe(file.path);
    return { error: { status: 400, detail: "Impossible de vérifier le fichier téléversé." } };
  }

  // Deduplicate identical binary content for the same user (single physical file, counted once)
  const existing = findUserFileBySha256(user.id, sha256, options.sourceSha256);
  if (existing) {
    removeUploadedFileSafe(file.path);
    return {
      record: existing,
      deduplicated: true,
      compression: options.compression || existing.compression || null
    };
  }

  if (!options.ignoreQuota && isIndividualSubscriber(user)) {
    const sub = resolveEffectiveSubscription(user);
    if (!sub || !sub.can_upload) {
      removeUploadedFileSafe(file.path);
      return {
        error: {
          status: 403,
          code: "SUBSCRIPTION_REQUIRED",
          detail: "Votre période d'essai ou abonnement a expiré. Choisissez un abonnement pour continuer à téléverser."
        }
      };
    }
    const usage = computeUserStorageSummary(user, false);
    if (sub.quota_bytes !== null && usage.used_bytes + sizeBytes > sub.quota_bytes) {
      removeUploadedFileSafe(file.path);
      const remainingMo = ((sub.quota_bytes - usage.used_bytes) / MB_BYTES).toFixed(2);
      const fileMo = (sizeBytes / MB_BYTES).toFixed(2);
      return {
        error: {
          status: 413,
          code: "QUOTA_EXCEEDED",
          detail: `Espace insuffisant (${fileMo} Mo requis après traitement, ${Math.max(0, Number(remainingMo))} Mo restants sur ${(sub.quota_bytes / MB_BYTES).toFixed(0)} Mo). Supprimez des fichiers ou changez de plan.`
        }
      };
    }
  }

  let finalCompression = options.compression ? { ...options.compression } : null;
  if (finalCompression && isIndividualSubscriber(user)) {
    const postUsage = computeUserStorageSummary(user, false);
    if (postUsage.quota_bytes && postUsage.quota_bytes > 0) {
      const projectedRatio = (postUsage.used_bytes + sizeBytes) / postUsage.quota_bytes;
      if (projectedRatio >= 0.95 && !finalCompression.needs_further_reduction) {
        finalCompression.needs_further_reduction = true;
        finalCompression.note = `${finalCompression.note} Votre espace atteint ${(projectedRatio * 100).toFixed(0)} % : songez à réduire encore vos images ou passer à un forfait supérieur.`;
      }
    }
  }

  const recordId = uuidv4();
  const rawBaseName = path.basename(file.originalname || file.filename).replace(/[^a-zA-Z0-9._\-\s]/g, "_").slice(0, 150) || file.filename;
  const safeOriginal = finalCompression?.applied
    ? `${path.basename(rawBaseName, path.extname(rawBaseName))}.webp`
    : rawBaseName;

  const record: StoredFileRecord = {
    id: recordId,
    owner_id: user.id,
    sha256,
    source_sha256: options.sourceSha256 || sha256,
    filename: file.filename,
    url: `/api/uploads/${file.filename}`,
    original_name: safeOriginal,
    mime_type: (file.mimetype || "application/octet-stream").toLowerCase().split(";")[0].trim(),
    media_kind: mediaKind,
    size_bytes: sizeBytes,
    compression: finalCompression,
    is_private: Boolean(options.isPrivate),
    retention_locked_until: null,
    created_at: new Date().toISOString()
  };
  storedFiles.set(recordId, record);
  mirrorUploadToR2(record.filename, record.mime_type);
  return { record, deduplicated: false, compression: finalCompression };
}

function inferMediaCategory(file?: Express.Multer.File | null): "image" | "video" | null {
  if (!file) return null;
  const ext = path.extname(file.originalname || "").toLowerCase();
  const mime = (file.mimetype || "").toLowerCase().split(";")[0].trim();
  if (ALLOWED_EXTENSIONS_BY_CATEGORY.image.includes(ext) && (!mime || mime === "application/octet-stream" || ALLOWED_MIMES_BY_CATEGORY.image.includes(mime))) {
    return "image";
  }
  if (ALLOWED_EXTENSIONS_BY_CATEGORY.video.includes(ext) && (!mime || mime === "application/octet-stream" || ALLOWED_MIMES_BY_CATEGORY.video.includes(mime))) {
    return "video";
  }
  return null;
}

function readMagicHeader(filePath: string, length = 512): Buffer {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(length);
    const bytesRead = fs.readSync(fd, buf, 0, length, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close failure
      }
    }
  }
}

function validateAndHandleUploadedFile(
  file: Express.Multer.File,
  expectedType: "image" | "video" | "document"
): { status: number; detail: string; code?: string } | null {
  const maxBytesByType: Record<"image" | "video" | "document", number> = {
    image: Math.min(storagePolicy.max_image_upload_bytes, storagePolicy.provider_max_file_bytes),
    document: Math.min(storagePolicy.max_document_upload_bytes, storagePolicy.provider_max_file_bytes),
    video: Math.min(storagePolicy.max_video_upload_bytes, storagePolicy.provider_max_file_bytes)
  };

  if (file.size > maxBytesByType[expectedType]) {
    removeUploadedFileSafe(file.path);
    const limitMb = Math.round((maxBytesByType[expectedType] / MB_BYTES) * 10) / 10;
    const fileMb = (file.size / MB_BYTES).toFixed(1);
    if (expectedType === "video") {
      return {
        status: 413,
        code: "FILE_TOO_LARGE_VIDEO",
        detail: `Vidéo trop volumineuse (${fileMb} Mo). La limite actuelle par vidéo est fixée à ${limitMb} Mo afin de préserver votre espace et la stabilité d'envoi. Compressez la vidéo ou hébergez-la puis liez-la.`
      };
    }
    if (expectedType === "image") {
      return {
        status: 413,
        code: "FILE_TOO_LARGE_IMAGE",
        detail: `Photo trop volumineuse avant compression (${fileMb} Mo). La limite autorisée avant compression est de ${limitMb} Mo. Réduisez légèrement la taille de votre image avant l'envoi.`
      };
    }
    return {
      status: 413,
      code: "FILE_TOO_LARGE_DOCUMENT",
      detail: `Document trop volumineux (${fileMb} Mo). La limite actuelle par document est de ${limitMb} Mo.`
    };
  }

  const ext = path.extname(file.originalname || "").toLowerCase();
  const mime = (file.mimetype || "").toLowerCase().split(";")[0].trim();
  const allowedExts = ALLOWED_EXTENSIONS_BY_CATEGORY[expectedType];
  const allowedMimes = ALLOWED_MIMES_BY_CATEGORY[expectedType];

  if (!allowedExts.includes(ext) || (mime && mime !== "application/octet-stream" && !allowedMimes.includes(mime))) {
    removeUploadedFileSafe(file.path);
    return { status: 400, detail: "Extension ou type MIME non autorisé." };
  }

  let head: Buffer;
  try {
    head = readMagicHeader(file.path, 512);
  } catch {
    removeUploadedFileSafe(file.path);
    return { status: 400, detail: "Impossible de lire le fichier téléversé." };
  }

  if (head.length < 4) {
    removeUploadedFileSafe(file.path);
    return { status: 400, detail: "Fichier vide ou corrompu." };
  }

  const leadingText = head
    .toString("utf8", 0, Math.min(head.length, 256))
    .replace(/^\uFEFF/, "")
    .trimStart()
    .toLowerCase();

  if (
    leadingText.startsWith("<svg") ||
    leadingText.startsWith("<?xml") ||
    leadingText.startsWith("<html") ||
    leadingText.startsWith("<!doctype") ||
    leadingText.startsWith("<script") ||
    leadingText.startsWith("<iframe") ||
    leadingText.startsWith("<object") ||
    leadingText.startsWith("<embed")
  ) {
    removeUploadedFileSafe(file.path);
    return { status: 400, detail: "Contenu actif ou XML/SVG interdit." };
  }

  let signatureValid = false;

  if (expectedType === "image") {
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    const isPng =
      head.length >= 8 &&
      head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47 &&
      head[4] === 0x0d && head[5] === 0x0a && head[6] === 0x1a && head[7] === 0x0a;
    const headAscii = head.subarray(0, 6).toString("ascii");
    const isGif = headAscii === "GIF87a" || headAscii === "GIF89a";
    const isWebp =
      head.length >= 12 &&
      head.subarray(0, 4).toString("ascii") === "RIFF" &&
      head.subarray(8, 12).toString("ascii") === "WEBP";
    const ftypBrand = head.length >= 12 ? head.subarray(8, 12).toString("ascii") : "";
    const isAvif =
      head.length >= 12 &&
      head.subarray(4, 8).toString("ascii") === "ftyp" &&
      ["avif", "avis", "mif1"].includes(ftypBrand);

    if ((ext === ".jpg" || ext === ".jpeg") && isJpeg) signatureValid = true;
    else if (ext === ".png" && isPng) signatureValid = true;
    else if (ext === ".gif" && isGif) signatureValid = true;
    else if (ext === ".webp" && isWebp) signatureValid = true;
    else if (ext === ".avif" && isAvif) signatureValid = true;
  } else if (expectedType === "document") {
    const isPdf = head.subarray(0, 5).toString("ascii") === "%PDF-";
    const isOleDoc =
      head.length >= 8 &&
      head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0 &&
      head[4] === 0xa1 && head[5] === 0xb1 && head[6] === 0x1a && head[7] === 0xe1;
    const isZipDocx =
      head[0] === 0x50 && head[1] === 0x4b &&
      ((head[2] === 0x03 && head[3] === 0x04) || (head[2] === 0x05 && head[3] === 0x06));

    if (ext === ".pdf" && isPdf) signatureValid = true;
    else if (ext === ".doc" && isOleDoc) signatureValid = true;
    else if (ext === ".docx" && isZipDocx) signatureValid = true;
  } else if (expectedType === "video") {
    const boxType = head.length >= 8 ? head.subarray(4, 8).toString("ascii") : "";
    const isIsoBmff = ["ftyp", "moov", "wide", "mdat", "free", "skip", "pnot"].includes(boxType);
    const isEbml = head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
    const isOgg = head.subarray(0, 4).toString("ascii") === "OggS";

    if ((ext === ".mp4" || ext === ".mov" || ext === ".m4v") && isIsoBmff) signatureValid = true;
    else if ((ext === ".webm" || ext === ".mkv") && isEbml) signatureValid = true;
    else if ((ext === ".ogg" || ext === ".ogv") && isOgg) signatureValid = true;
  }

  if (!signatureValid) {
    removeUploadedFileSafe(file.path);
    return { status: 400, detail: "Signature binaire du fichier incohérente ou non prise en charge." };
  }

  return null;
}

function createRateLimiter(windowMs: number, maxRequests: number, keyPrefix: string) {
  return (req: any, res: any, next: any) => {
    const now = Date.now();
    if (rateLimitBuckets.size > 5000) {
      for (const [k, bucket] of rateLimitBuckets.entries()) {
        if (bucket.resetAt <= now) {
          rateLimitBuckets.delete(k);
        }
      }
    }
    const clientIp = req.ip || req.socket?.remoteAddress || "unknown";
    const key = `${keyPrefix}:${clientIp}`;
    const current = rateLimitBuckets.get(key);
    if (!current || current.resetAt <= now) {
      rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    current.count += 1;
    if (current.count > maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({ detail: "Trop de requêtes. Veuillez réessayer plus tard." });
    }
    return next();
  };
}

const authLimiter = createRateLimiter(15 * 60 * 1000, 40, "auth");
const uploadLimiter = createRateLimiter(15 * 60 * 1000, 60, "upload");
const writeLimiter = createRateLimiter(15 * 60 * 1000, 180, "write");

// --- Panorama mondial des domaines et métiers artistiques (20 domaines, 470 métiers) ---
interface ArtisticCategory {
  name: string;
  name_fr: string;
  metiers: string[];
}

interface ArtisticDomainEntry {
  id: string;
  code: string;
  name: string;
  name_fr: string;
  categories: ArtisticCategory[];
  metiers: string[];
}

const RAW_GLOBAL_ARTISTIC_CATALOG: Array<Omit<ArtisticDomainEntry, "metiers">> = [
  {
    id: "01",
    code: "01",
    name: "Drawing, Illustration & Comics",
    name_fr: "Dessin, illustration et bande dessinée",
    categories: [
      {
        name: "Fine Drawing",
        name_fr: "Dessin d'art",
        metiers: [
          "Dessinateur",
          "Dessinateur au crayon",
          "Dessinateur au stylo",
          "Pastelliste",
          "Portraitiste",
          "Caricaturiste",
          "Dessinateur anatomique",
          "Dessinateur botanique",
          "Dessinateur naturaliste",
          "Calligraphe artistique"
        ]
      },
      {
        name: "Illustration",
        name_fr: "Illustration",
        metiers: [
          "Illustrateur éditorial",
          "Illustrateur jeunesse",
          "Illustrateur scientifique",
          "Illustrateur de mode",
          "Illustrateur publicitaire",
          "Illustrateur médical",
          "Illustrateur architectural",
          "Affichiste",
          "Illustrateur de presse",
          "Illustrateur de couverture"
        ]
      },
      {
        name: "Comics & Sequential Art",
        name_fr: "Bande dessinée et narration",
        metiers: [
          "Auteur de bande dessinée",
          "Scénariste de bande dessinée",
          "Dessinateur de bande dessinée",
          "Encreur",
          "Coloriste",
          "Lettreur",
          "Mangaka",
          "Créateur de webtoon",
          "Storyboarder",
          "Dessinateur de roman graphique"
        ]
      }
    ]
  },
  {
    id: "02",
    code: "02",
    name: "Painting, Graphic Arts & Public Art",
    name_fr: "Peinture, arts graphiques et art public",
    categories: [
      {
        name: "Painting",
        name_fr: "Peinture",
        metiers: [
          "Peintre d'art",
          "Aquarelliste",
          "Peintre à l'huile",
          "Peintre acrylique",
          "Miniaturiste",
          "Peintre abstrait",
          "Peintre figuratif",
          "Peintre sur soie",
          "Peintre sur porcelaine",
          "Iconographe"
        ]
      },
      {
        name: "Printmaking",
        name_fr: "Estampe et techniques imprimées",
        metiers: [
          "Graveur sur bois",
          "Graveur sur métal",
          "Aquafortiste",
          "Lithographe",
          "Sérigraphe d'art",
          "Linograveur",
          "Monotypiste",
          "Imprimeur d'estampes"
        ]
      },
      {
        name: "Public Art",
        name_fr: "Art dans l'espace public",
        metiers: [
          "Muraliste",
          "Fresquiste",
          "Graffeur",
          "Artiste de street art",
          "Mosaïste",
          "Artiste de land art",
          "Peintre de décor",
          "Artiste d'anamorphose"
        ]
      }
    ]
  },
  {
    id: "03",
    code: "03",
    name: "Sculpture & Material Arts",
    name_fr: "Sculpture et arts de la matière",
    categories: [
      {
        name: "Volumes & Materials",
        name_fr: "Volumes et matériaux",
        metiers: [
          "Sculpteur sur pierre",
          "Sculpteur sur bois",
          "Sculpteur sur métal",
          "Sculpteur sur argile",
          "Modeleur",
          "Statuaire",
          "Fondeur d'art",
          "Mouleur d'art",
          "Ciseleur",
          "Tailleur de pierre d'art"
        ]
      },
      {
        name: "Contemporary Forms",
        name_fr: "Formes contemporaines",
        metiers: [
          "Artiste d'installation",
          "Artiste cinétique",
          "Sculpteur monumental",
          "Artiste d'assemblage",
          "Artiste de récupération",
          "Créateur de sculptures lumineuses",
          "Artiste de performance plastique"
        ]
      }
    ]
  },
  {
    id: "04",
    code: "04",
    name: "Photography & Still Image",
    name_fr: "Photographie et image fixe",
    categories: [
      {
        name: "Shooting & Capture",
        name_fr: "Prises de vue",
        metiers: [
          "Photographe d'art",
          "Photographe documentaire",
          "Portraitiste",
          "Photographe de mode",
          "Photographe de spectacle",
          "Photographe de publicité",
          "Photographe culinaire",
          "Photographe d'architecture",
          "Photographe animalier",
          "Photographe de plateau"
        ]
      },
      {
        name: "Image Processing & Curation",
        name_fr: "Fabrication de l'image",
        metiers: [
          "Photographe de laboratoire",
          "Tireur photographique",
          "Retoucheur photo",
          "Coloriste photo",
          "Iconographe",
          "Directeur de la photographie",
          "Conservateur de photographies"
        ]
      }
    ]
  },
  {
    id: "05",
    code: "05",
    name: "Fine Crafts: Wood, Fibers & Leather",
    name_fr: "Artisanat d'art : bois, fibres et cuir",
    categories: [
      {
        name: "Wood",
        name_fr: "Bois",
        metiers: [
          "Ébéniste d'art",
          "Marqueteur",
          "Tourneur sur bois",
          "Sculpteur sur bois",
          "Menuisier en sièges",
          "Restaurateur de meubles",
          "Fabricant de masques",
          "Fabricant de jouets en bois"
        ]
      },
      {
        name: "Textiles & Fibers",
        name_fr: "Textiles et fibres",
        metiers: [
          "Tisserand",
          "Tapissier d'art",
          "Brodeur",
          "Dentellier",
          "Teinturier textile",
          "Batikier",
          "Feutrier",
          "Vannier",
          "Passementier",
          "Créateur de tapis",
          "Plumassier"
        ]
      },
      {
        name: "Leather & Soft Materials",
        name_fr: "Cuir et matières souples",
        metiers: [
          "Maroquinier d'art",
          "Sellier",
          "Bottier",
          "Cordonnier sur mesure",
          "Gainier",
          "Relieur en cuir",
          "Fabricant de costumes en cuir"
        ]
      }
    ]
  },
  {
    id: "06",
    code: "06",
    name: "Fine Crafts: Metal, Glass, Ceramics & Jewelry",
    name_fr: "Artisanat d'art : métal, verre, céramique et bijoux",
    categories: [
      {
        name: "Metalwork & Adornment",
        name_fr: "Métal et parure",
        metiers: [
          "Orfèvre",
          "Joaillier",
          "Bijoutier",
          "Sertisseur",
          "Graveur sur métal",
          "Dinandier",
          "Ferronnier d'art",
          "Armurier d'art",
          "Émailleur sur métal",
          "Horloger d'art"
        ]
      },
      {
        name: "Glass",
        name_fr: "Verre",
        metiers: [
          "Souffleur de verre",
          "Verrier au chalumeau",
          "Vitrailliste",
          "Maître verrier",
          "Graveur sur verre",
          "Mosaïste de verre"
        ]
      },
      {
        name: "Clay & Ceramics",
        name_fr: "Terre et céramique",
        metiers: [
          "Potier",
          "Céramiste",
          "Faïencier",
          "Porcelainier",
          "Modeleur céramique",
          "Décorateur sur céramique",
          "Émailleur céramique"
        ]
      },
      {
        name: "Other Materials",
        name_fr: "Autres matières",
        metiers: [
          "Lapidaire",
          "Glypticien",
          "Sculpteur d'ivoire végétal",
          "Graveur de sceaux",
          "Artisan du papier",
          "Fabricant de fleurs artificielles"
        ]
      }
    ]
  },
  {
    id: "07",
    code: "07",
    name: "Music, Singing & Sound Creation",
    name_fr: "Musique, chant et création sonore",
    categories: [
      {
        name: "Composition & Songwriting",
        name_fr: "Composition et écriture",
        metiers: [
          "Compositeur",
          "Auteur-compositeur",
          "Parolier",
          "Arrangeur",
          "Orchestrateur",
          "Compositeur de musique de film",
          "Compositeur de jeu vidéo",
          "Compositeur de musique électroacoustique"
        ]
      },
      {
        name: "Performance",
        name_fr: "Interprétation",
        metiers: [
          "Chanteur",
          "Rappeur",
          "Choriste",
          "Instrumentiste",
          "Musicien traditionnel",
          "Chef d'orchestre",
          "Chef de chœur",
          "Soliste",
          "Musicien d'orchestre",
          "Percussionniste"
        ]
      },
      {
        name: "Production & Sound",
        name_fr: "Production et son",
        metiers: [
          "Producteur musical",
          "Réalisateur artistique",
          "Beatmaker",
          "Ingénieur du son",
          "Preneur de son",
          "Mixeur",
          "Ingénieur de mastering",
          "Sound designer",
          "Bruiteur",
          "DJ"
        ]
      },
      {
        name: "Instruments & Teaching",
        name_fr: "Instruments et transmission",
        metiers: [
          "Luthier",
          "Facteur de piano",
          "Facteur d'instruments traditionnels",
          "Accordeur",
          "Professeur de musique",
          "Répétiteur musical",
          "Coach vocal"
        ]
      }
    ]
  },
  {
    id: "08",
    code: "08",
    name: "Theater, Dramaturgy & Performing Arts",
    name_fr: "Théâtre, dramaturgie et spectacle vivant",
    categories: [
      {
        name: "Playwriting & Acting",
        name_fr: "Écriture et jeu",
        metiers: [
          "Dramaturge",
          "Auteur de théâtre",
          "Comédien",
          "Improvisateur",
          "Artiste de théâtre de rue",
          "Mime",
          "Conteur scénique",
          "Marionnettiste",
          "Artiste de théâtre d'ombres"
        ]
      },
      {
        name: "Direction & Stage",
        name_fr: "Direction et plateau",
        metiers: [
          "Metteur en scène",
          "Assistant à la mise en scène",
          "Directeur de troupe",
          "Régisseur général",
          "Régisseur de scène",
          "Souffleur",
          "Directeur de casting"
        ]
      },
      {
        name: "Scenography & Technical Arts",
        name_fr: "Décors et techniques",
        metiers: [
          "Scénographe",
          "Constructeur de décors",
          "Machiniste",
          "Accessoiriste",
          "Créateur lumière",
          "Éclairagiste",
          "Créateur sonore de spectacle",
          "Habilleur",
          "Costumier",
          "Maquilleur de scène"
        ]
      }
    ]
  },
  {
    id: "09",
    code: "09",
    name: "Dance, Circus & Movement Arts",
    name_fr: "Danse, cirque et arts du mouvement",
    categories: [
      {
        name: "Dance",
        name_fr: "Danse",
        metiers: [
          "Danseur classique",
          "Danseur contemporain",
          "Danseur traditionnel",
          "Danseur urbain",
          "Chorégraphe",
          "Maître de ballet",
          "Répétiteur",
          "Professeur de danse",
          "Danseur interprète"
        ]
      },
      {
        name: "Circus & Street Arts",
        name_fr: "Cirque et arts de rue",
        metiers: [
          "Acrobate",
          "Trapéziste",
          "Équilibriste",
          "Jongleur",
          "Clown",
          "Contorsionniste",
          "Funambule",
          "Artiste aérien",
          "Magicien",
          "Illusionniste",
          "Artiste de feu",
          "Créateur de numéros de cirque"
        ]
      },
      {
        name: "Cross-disciplinary Movement",
        name_fr: "Pratiques croisées",
        metiers: [
          "Chorégraphe de combat",
          "Performeur",
          "Danseur de comédie musicale",
          "Directeur artistique de parade",
          "Créateur de spectacles participatifs"
        ]
      }
    ]
  },
  {
    id: "10",
    code: "10",
    name: "Literature, Orality & Publishing",
    name_fr: "Littérature, oralité et édition",
    categories: [
      {
        name: "Writing",
        name_fr: "Écriture",
        metiers: [
          "Romancier",
          "Poète",
          "Nouvelliste",
          "Essayiste",
          "Auteur jeunesse",
          "Biographe",
          "Auteur de fiction interactive",
          "Auteur de livre audio",
          "Écrivain de théâtre"
        ]
      },
      {
        name: "Oral Arts & Storytelling",
        name_fr: "Oralité",
        metiers: [
          "Conteur",
          "Griot",
          "Slameur",
          "Poète oral",
          "Récitant",
          "Auteur de poésie performée",
          "Narrateur"
        ]
      },
      {
        name: "Publishing & Book Arts",
        name_fr: "Édition et objet livre",
        metiers: [
          "Éditeur littéraire",
          "Directeur de collection",
          "Traducteur littéraire",
          "Correcteur éditorial",
          "Préparateur de copie",
          "Maquettiste de livre",
          "Typographe",
          "Relieur d'art",
          "Illustrateur de livre",
          "Designer de couverture"
        ]
      }
    ]
  },
  {
    id: "11",
    code: "11",
    name: "Cinema & Audiovisual Production",
    name_fr: "Cinéma et réalisation audiovisuelle",
    categories: [
      {
        name: "Writing, Direction & Production",
        name_fr: "Écriture, direction et production",
        metiers: [
          "Scénariste",
          "Dialoguiste",
          "Réalisateur",
          "Assistant réalisateur",
          "Producteur de cinéma",
          "Directeur de production",
          "Directeur de casting",
          "Scripte"
        ]
      },
      {
        name: "Cinematography & Filming",
        name_fr: "Image et tournage",
        metiers: [
          "Chef opérateur",
          "Directeur de la photographie",
          "Cadreur",
          "Assistant caméra",
          "Chef électricien",
          "Machiniste caméra",
          "Photographe de plateau",
          "Étalonneur"
        ]
      },
      {
        name: "Set, Acting & Post-production",
        name_fr: "Décor, jeu et postproduction",
        metiers: [
          "Acteur",
          "Doublure",
          "Cascadeur",
          "Décorateur de cinéma",
          "Costumier",
          "Chef maquilleur",
          "Monteur image",
          "Monteur son",
          "Bruiteur",
          "Mixeur cinéma",
          "Superviseur des effets visuels"
        ]
      }
    ]
  },
  {
    id: "12",
    code: "12",
    name: "Animation, Visual Effects & Motion Design",
    name_fr: "Animation, effets visuels et motion design",
    categories: [
      {
        name: "Animation",
        name_fr: "Animation",
        metiers: [
          "Réalisateur d'animation",
          "Animateur 2D",
          "Animateur 3D",
          "Animateur stop motion",
          "Animateur de marionnettes",
          "Character designer",
          "Layout artist",
          "Storyboarder",
          "Artiste de décors animés"
        ]
      },
      {
        name: "Digital Imagery & VFX",
        name_fr: "Image numérique",
        metiers: [
          "Modeleur 3D",
          "Texture artist",
          "Riggeur",
          "Artiste lighting",
          "Compositing artist",
          "Artiste VFX",
          "Superviseur VFX",
          "Artiste simulation",
          "Matte painter",
          "Motion designer",
          "Artiste de générique"
        ]
      }
    ]
  },
  {
    id: "13",
    code: "13",
    name: "Radio, Podcast & Audio Creation",
    name_fr: "Radio, podcast et création audio",
    categories: [
      {
        name: "Audio Content",
        name_fr: "Contenus audio",
        metiers: [
          "Auteur de fiction sonore",
          "Réalisateur radio",
          "Auteur de documentaire sonore",
          "Créateur de podcast narratif",
          "Narrateur de livre audio",
          "Comédien voix",
          "Doubleur",
          "Auteur de feuilleton audio"
        ]
      },
      {
        name: "Audio Production",
        name_fr: "Fabrication",
        metiers: [
          "Producteur radio",
          "Monteur audio",
          "Sound designer",
          "Bruiteur",
          "Ingénieur du son radio",
          "Directeur artistique de voix",
          "Compositeur de jingle"
        ]
      }
    ]
  },
  {
    id: "14",
    code: "14",
    name: "Video Games, Virtual Worlds & Interactive Media",
    name_fr: "Jeu vidéo, mondes virtuels et médias interactifs",
    categories: [
      {
        name: "Writing & Game Design",
        name_fr: "Écriture et conception",
        metiers: [
          "Game designer",
          "Narrative designer",
          "Auteur de dialogues de jeu",
          "Level designer",
          "Concepteur de quêtes",
          "Directeur créatif",
          "Directeur artistique de jeu"
        ]
      },
      {
        name: "Game Art & Audio",
        name_fr: "Arts du jeu",
        metiers: [
          "Concept artist",
          "Character artist",
          "Environment artist",
          "Pixel artist",
          "Animateur de jeu",
          "Artiste 3D",
          "Artiste d'interface",
          "Technical artist",
          "Artiste VFX de jeu",
          "Compositeur de jeu",
          "Sound designer de jeu"
        ]
      },
      {
        name: "Immersive Experiences",
        name_fr: "Immersion",
        metiers: [
          "Artiste de réalité virtuelle",
          "Artiste de réalité augmentée",
          "Créateur d'expériences interactives",
          "Concepteur de projection immersive",
          "Artiste de mapping vidéo",
          "Créateur d'installation interactive"
        ]
      }
    ]
  },
  {
    id: "15",
    code: "15",
    name: "Graphic Design, Communication & Creative Advertising",
    name_fr: "Design graphique, communication et publicité créative",
    categories: [
      {
        name: "Visual Identity",
        name_fr: "Identité visuelle",
        metiers: [
          "Graphiste",
          "Designer graphique",
          "Directeur artistique",
          "Typographe",
          "Créateur de caractères",
          "Designer de logo",
          "Designer éditorial",
          "Infographiste",
          "Illustrateur publicitaire"
        ]
      },
      {
        name: "Creative Communication",
        name_fr: "Communication",
        metiers: [
          "Directeur de création",
          "Concepteur-rédacteur",
          "Affichiste",
          "Designer packaging",
          "Designer de signalétique",
          "Designer d'exposition",
          "Photographe publicitaire",
          "Réalisateur de film publicitaire"
        ]
      },
      {
        name: "Screens & Motion",
        name_fr: "Écrans et mouvement",
        metiers: [
          "Webdesigner",
          "Designer UI",
          "Designer d'interaction",
          "Motion designer",
          "Designer d'interface animée",
          "Designer de générique"
        ]
      }
    ]
  },
  {
    id: "16",
    code: "16",
    name: "Object Design, Fashion & Apparel Arts",
    name_fr: "Design d'objet, mode et arts du vêtement",
    categories: [
      {
        name: "Object Design",
        name_fr: "Objet",
        metiers: [
          "Designer produit",
          "Designer industriel",
          "Designer de mobilier",
          "Designer de luminaire",
          "Designer de jouet",
          "Designer de bijoux",
          "Designer d'objets durables"
        ]
      },
      {
        name: "Fashion & Apparel",
        name_fr: "Mode",
        metiers: [
          "Styliste",
          "Créateur de mode",
          "Modéliste",
          "Patronnier",
          "Couturier sur mesure",
          "Tailleur",
          "Brodeur de haute couture",
          "Chapelier",
          "Plumassier",
          "Créateur d'accessoires",
          "Costumier"
        ]
      },
      {
        name: "Stage Beauty & SFX Makeup",
        name_fr: "Beauté de spectacle",
        metiers: [
          "Maquilleur artistique",
          "Maquilleur d'effets spéciaux",
          "Perruquier",
          "Coiffeur de spectacle",
          "Prothésiste de maquillage"
        ]
      }
    ]
  },
  {
    id: "17",
    code: "17",
    name: "Architecture, Landscape & Scenography",
    name_fr: "Architecture, paysage et scénographie",
    categories: [
      {
        name: "Spaces & Landscape",
        name_fr: "Espaces",
        metiers: [
          "Architecte",
          "Architecte d'intérieur",
          "Designer d'espace",
          "Architecte paysagiste",
          "Designer de jardin",
          "Artiste de paysage",
          "Concepteur lumière architecturale"
        ]
      },
      {
        name: "Events & Exhibitions",
        name_fr: "Événements et expositions",
        metiers: [
          "Scénographe d'exposition",
          "Scénographe de spectacle",
          "Concepteur de stand",
          "Décorateur événementiel",
          "Designer de parcours de visite",
          "Muséographe",
          "Concepteur d'espaces immersifs"
        ]
      }
    ]
  },
  {
    id: "18",
    code: "18",
    name: "Heritage, Traditions & Festivals",
    name_fr: "Patrimoine, traditions et fêtes",
    categories: [
      {
        name: "Living Heritage",
        name_fr: "Patrimoine vivant",
        metiers: [
          "Maître artisan",
          "Tisserand traditionnel",
          "Fabricant de masques",
          "Sculpteur rituel",
          "Musicien traditionnel",
          "Danseur traditionnel",
          "Conteur",
          "Griot",
          "Fabricant d'instruments",
          "Transmetteur de savoir-faire"
        ]
      },
      {
        name: "Festivals & Collective Expressions",
        name_fr: "Fêtes et expressions collectives",
        metiers: [
          "Créateur de costumes de carnaval",
          "Concepteur de chars",
          "Chorégraphe de parade",
          "Fabricant de marionnettes géantes",
          "Artiste de cérémonie",
          "Décorateur de festival"
        ]
      },
      {
        name: "Conservation & Archives",
        name_fr: "Conservation",
        metiers: [
          "Conservateur de musée",
          "Restaurateur de peintures",
          "Restaurateur de sculptures",
          "Restaurateur de textiles",
          "Restaurateur de livres",
          "Archiviste audiovisuel",
          "Régisseur des œuvres",
          "Documentaliste de collections"
        ]
      }
    ]
  },
  {
    id: "19",
    code: "19",
    name: "Gastronomy, Floral Art & Ephemeral Arts",
    name_fr: "Gastronomie, art floral et arts éphémères",
    categories: [
      {
        name: "Culinary Creation",
        name_fr: "Création culinaire",
        metiers: [
          "Chef de cuisine créative",
          "Chef pâtissier",
          "Chocolatier d'art",
          "Confiseur",
          "Glacier artisanal",
          "Styliste culinaire",
          "Sculpteur sur fruits et légumes",
          "Cake designer"
        ]
      },
      {
        name: "Floral Design",
        name_fr: "Composition florale",
        metiers: [
          "Artisan fleuriste",
          "Designer floral",
          "Scénographe floral",
          "Créateur d'installations végétales",
          "Artisan de fleurs séchées"
        ]
      },
      {
        name: "Ephemeral Arts",
        name_fr: "Arts éphémères",
        metiers: [
          "Artiste de sable",
          "Artiste de glace",
          "Artiste de lumière",
          "Créateur de tableaux vivants",
          "Artiste de maquillage corporel"
        ]
      }
    ]
  },
  {
    id: "20",
    code: "20",
    name: "Cross-disciplinary Artistic Professions",
    name_fr: "Métiers transversaux du secteur artistique",
    categories: [
      {
        name: "Programming & Distribution",
        name_fr: "Programmation et diffusion",
        metiers: [
          "Commissaire d'exposition",
          "Curateur",
          "Galeriste",
          "Marchand d'art",
          "Programmateur culturel",
          "Éditeur d'art",
          "Agent artistique",
          "Diffuseur de spectacles",
          "Distributeur de films"
        ]
      },
      {
        name: "Production & Administration",
        name_fr: "Production et administration",
        metiers: [
          "Producteur de spectacle",
          "Administrateur de production",
          "Régisseur d'exposition",
          "Chargé de production culturelle",
          "Directeur de festival",
          "Gestionnaire de droits d'auteur"
        ]
      },
      {
        name: "Mediation, Research & Teaching",
        name_fr: "Médiation, recherche et enseignement",
        metiers: [
          "Médiateur culturel",
          "Guide-conférencier",
          "Critique d'art",
          "Historien de l'art",
          "Enseignant artistique",
          "Professeur d'arts plastiques",
          "Chercheur en arts",
          "Expert en œuvres d'art",
          "Conservateur-restaurateur"
        ]
      }
    ]
  }
];

const GLOBAL_ARTISTIC_CATALOG: ArtisticDomainEntry[] = RAW_GLOBAL_ARTISTIC_CATALOG.map((domain) => ({
  ...domain,
  metiers: domain.categories.flatMap((c) => c.metiers)
}));

const ARTISTIC_SECTORS = GLOBAL_ARTISTIC_CATALOG.map((domain) => ({
  id: domain.id,
  code: domain.code,
  name: domain.name,
  name_fr: domain.name_fr,
  categories: domain.categories,
  metiers: domain.metiers
}));

const DOMAINS = GLOBAL_ARTISTIC_CATALOG.map((domain) => domain.name_fr);

const METIERS_BY_DOMAIN_MAP: Record<string, string[]> = {};
for (const entry of GLOBAL_ARTISTIC_CATALOG) {
  METIERS_BY_DOMAIN_MAP[entry.name_fr] = entry.metiers;
  METIERS_BY_DOMAIN_MAP[entry.name] = entry.metiers;
}

// Backward-compatible legacy keys -> mapped to corresponding global domain métiers
METIERS_BY_DOMAIN_MAP["Visual Arts"] = [
  ...METIERS_BY_DOMAIN_MAP["Dessin, illustration et bande dessinée"],
  ...METIERS_BY_DOMAIN_MAP["Peinture, arts graphiques et art public"],
  ...METIERS_BY_DOMAIN_MAP["Sculpture et arts de la matière"],
  ...METIERS_BY_DOMAIN_MAP["Photographie et image fixe"]
];
METIERS_BY_DOMAIN_MAP["Arts Visuels"] = METIERS_BY_DOMAIN_MAP["Visual Arts"];
METIERS_BY_DOMAIN_MAP["Performing Arts"] = [
  ...METIERS_BY_DOMAIN_MAP["Théâtre, dramaturgie et spectacle vivant"],
  ...METIERS_BY_DOMAIN_MAP["Danse, cirque et arts du mouvement"]
];
METIERS_BY_DOMAIN_MAP["Arts du Spectacle"] = METIERS_BY_DOMAIN_MAP["Performing Arts"];
METIERS_BY_DOMAIN_MAP["Music"] = METIERS_BY_DOMAIN_MAP["Musique, chant et création sonore"];
METIERS_BY_DOMAIN_MAP["Musique"] = METIERS_BY_DOMAIN_MAP["Musique, chant et création sonore"];
METIERS_BY_DOMAIN_MAP["Literature"] = METIERS_BY_DOMAIN_MAP["Littérature, oralité et édition"];
METIERS_BY_DOMAIN_MAP["Littérature"] = METIERS_BY_DOMAIN_MAP["Littérature, oralité et édition"];
METIERS_BY_DOMAIN_MAP["Cinema & Media"] = [
  ...METIERS_BY_DOMAIN_MAP["Cinéma et réalisation audiovisuelle"],
  ...METIERS_BY_DOMAIN_MAP["Animation, effets visuels et motion design"],
  ...METIERS_BY_DOMAIN_MAP["Radio, podcast et création audio"]
];
METIERS_BY_DOMAIN_MAP["Cinéma & Médias"] = METIERS_BY_DOMAIN_MAP["Cinema & Media"];
METIERS_BY_DOMAIN_MAP["Cinéma"] = METIERS_BY_DOMAIN_MAP["Cinema & Media"];
METIERS_BY_DOMAIN_MAP["Fashion & Design"] = [
  ...METIERS_BY_DOMAIN_MAP["Design graphique, communication et publicité créative"],
  ...METIERS_BY_DOMAIN_MAP["Design d'objet, mode et arts du vêtement"]
];
METIERS_BY_DOMAIN_MAP["Mode & Design"] = METIERS_BY_DOMAIN_MAP["Fashion & Design"];
METIERS_BY_DOMAIN_MAP["Mode"] = METIERS_BY_DOMAIN_MAP["Fashion & Design"];
METIERS_BY_DOMAIN_MAP["Digital & New Media"] = [
  ...METIERS_BY_DOMAIN_MAP["Animation, effets visuels et motion design"],
  ...METIERS_BY_DOMAIN_MAP["Jeu vidéo, mondes virtuels et médias interactifs"]
];
METIERS_BY_DOMAIN_MAP["Art Numérique"] = METIERS_BY_DOMAIN_MAP["Digital & New Media"];
METIERS_BY_DOMAIN_MAP["Craft & Cultural Heritage"] = [
  ...METIERS_BY_DOMAIN_MAP["Artisanat d'art : bois, fibres et cuir"],
  ...METIERS_BY_DOMAIN_MAP["Artisanat d'art : métal, verre, céramique et bijoux"],
  ...METIERS_BY_DOMAIN_MAP["Patrimoine, traditions et fêtes"]
];
METIERS_BY_DOMAIN_MAP["Artisanat & Patrimoine"] = METIERS_BY_DOMAIN_MAP["Craft & Cultural Heritage"];

const seedAdmin = async () => {
  const adminEmail = (process.env.ADMIN_EMAIL || "info@kolaconsulting.net").trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD?.trim() || "artconnect";
  const hashedPassword = await bcrypt.hash(adminPassword, 10);
  users.set(adminEmail, {
    id: "admin-1",
    email: adminEmail,
    password: hashedPassword,
    first_name: "Admin",
    last_name: "Kola",
    account_type: "admin",
    role: "admin",
    approval_status: "approved",
    created_at: new Date().toISOString(),
    avatar: "https://api.dicebear.com/7.x/initials/svg?seed=Admin"
  });


  // Real data only: no demo users, posts, projects or news are ever created.
  if (D1_ENABLED) {
    return;
  }
  for (const [email, user] of users.entries()) {
    if (user.is_dummy) {
      users.delete(email);
    }
  }
};
// Cold starts can hit transient network errors reaching Cloudflare, so retry the load.
const loadPersistentStateWithRetry = async (attempts = 4): Promise<void> => {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      await loadPersistentState();
      storeReady = true;
      return;
    } catch (err: any) {
      console.error(`D1 load attempt ${attempt} failed:`, err?.message || err);
      if (attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
      }
    }
  }
};
initPromise = loadPersistentStateWithRetry()
  .then(() => seedAdmin())
  // Startup writes are not tied to a request, so wait for them here.
  .then(() => Promise.all(Array.from(writeChains.values())).then(() => undefined))
  .catch((err) => {
    console.error("Initial seed failed:", err);
  });

// --- API Routes ---
app.get("/api/news", (req, res) => {
  const sortedNews = Array.from(news.values()).sort((a: any, b: any) => {
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
  res.json(sortedNews);
});

app.get("/api/news/:idOrSlug", (req, res) => {
  const key = req.params.idOrSlug;
  const item = news.get(key) || Array.from(news.values()).find((n: any) => n.slug === key);
  if (!item) {
    return res.status(404).json({ detail: "Article not found" });
  }
  res.json(item);
});

const ALLOWED_NEWS_CATEGORIES = new Set(["actualite", "guide", "calendrier", "portrait", "communique"]);

function resolveSafeNewsMedia(rawMediaUrl: any, requestedType?: any): { media_url: string | null; media_type: "video" | "image" | null; invalid: boolean } {
  if (!rawMediaUrl || typeof rawMediaUrl !== "string" || !rawMediaUrl.trim()) {
    return { media_url: null, media_type: null, invalid: false };
  }
  const safeMedia = sanitizeSafeMediaUrl(rawMediaUrl.trim());
  if (!safeMedia) {
    return { media_url: null, media_type: null, invalid: true };
  }
  let isVideoHost = false;
  try {
    if (/^https?:\/\//i.test(safeMedia)) {
      const parsed = new URL(safeMedia);
      const host = parsed.hostname.toLowerCase();
      isVideoHost =
        host === "youtube.com" ||
        host.endsWith(".youtube.com") ||
        host === "youtu.be" ||
        host === "vimeo.com" ||
        host.endsWith(".vimeo.com");
    }
  } catch {
    isVideoHost = false;
  }
  const pathWithoutQuery = safeMedia.split(/[?#]/)[0].toLowerCase();
  const isVideoExt = [".mp4", ".mov", ".webm", ".mkv", ".ogg", ".ogv", ".m4v"].some((ext) => pathWithoutQuery.endsWith(ext));
  const isVideo = requestedType === "video" || isVideoExt || isVideoHost;
  return {
    media_url: safeMedia,
    media_type: isVideo ? "video" : "image",
    invalid: false
  };
}

app.post(
  "/api/admin/news/upload",
  requireAuth,
  requireAdmin,
  uploadLimiter,
  uploadMedia.single("file"),
  async (req: any, res) => {
    if (!req.file) {
      return res.status(400).json({ detail: "No file provided" });
    }

    const detectedCategory = inferMediaCategory(req.file);
    if (!detectedCategory) {
      removeUploadedFileSafe(req.file.path);
      return res.status(400).json({ detail: "Type de fichier non autorisé." });
    }

    const validationError = validateAndHandleUploadedFile(req.file, detectedCategory);
    if (validationError) {
      return res.status(validationError.status).json({
        detail: validationError.detail,
        code: validationError.code
      });
    }

    let compressionReport: ImageCompressionReport | null = null;
    if (detectedCategory === "image") {
      const compressed = await compressUploadedImageSafe(req.file, "community");
      compressionReport = compressed.report;
    }

    const fileUrl = `/api/uploads/${req.file.filename}`;
    mirrorUploadToR2(req.file.filename, req.file.mimetype);
    res.json({
      media_url: fileUrl,
      media_type: detectedCategory,
      filename: req.file.filename,
      original_name: req.file.originalname,
      mimetype: req.file.mimetype,
      size: req.file.size,
      compression: compressionReport
    });
  }
);

app.post("/api/admin/news", requireAuth, requireAdmin, writeLimiter, (req: any, res) => {
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
  const summary = typeof req.body?.summary === "string" ? req.body.summary.trim() : "";
  const rawCategory = typeof req.body?.category === "string" ? req.body.category.trim().toLowerCase() : "actualite";
  const category = ALLOWED_NEWS_CATEGORIES.has(rawCategory) ? rawCategory : "actualite";

  if (!title || !content) {
    return res.status(400).json({ detail: "Title and Content are required" });
  }
  if (title.length > 250 || !isWithinWordLimit(content, 5000) || summary.length > 500) {
    return res.status(400).json({ detail: "Contenu d'article trop long." });
  }

  const mediaInfo = resolveSafeNewsMedia(req.body?.media_url, req.body?.media_type);
  if (mediaInfo.invalid) {
    return res.status(400).json({ detail: "URL média invalide." });
  }

  const id = uuidv4();
  const newNewsItem = {
    id,
    slug: `${slugifySeo(title, "article")}-${id.slice(0, 6)}`,
    category,
    title,
    summary: summary || content.slice(0, 160),
    content,
    media_url: mediaInfo.media_url,
    media_type: mediaInfo.media_type,
    author: "ArtConnectAfrica",
    created_at: new Date().toISOString()
  };

  news.set(newNewsItem.id, newNewsItem);
  res.json(newNewsItem);
});

app.put("/api/admin/news/:id", requireAuth, requireAdmin, writeLimiter, (req: any, res) => {
  const { id } = req.params;
  const existingItem = news.get(id);
  if (!existingItem) {
    return res.status(404).json({ detail: "News item not found" });
  }

  if (req.body?.title !== undefined) {
    const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
    if (!title || title.length > 250) {
      return res.status(400).json({ detail: "Titre invalide." });
    }
    existingItem.title = title;
  }
  if (req.body?.content !== undefined) {
    const content = typeof req.body.content === "string" ? req.body.content.trim() : "";
    if (!content || !isWithinWordLimit(content, 5000)) {
      return res.status(400).json({ detail: "Contenu invalide ou trop long." });
    }
    existingItem.content = content;
  }
  if (req.body?.category !== undefined) {
    const rawCat = typeof req.body.category === "string" ? req.body.category.trim().toLowerCase() : "";
    if (ALLOWED_NEWS_CATEGORIES.has(rawCat)) {
      existingItem.category = rawCat;
    }
  }
  if (req.body?.summary !== undefined && typeof req.body.summary === "string") {
    existingItem.summary = req.body.summary.trim().slice(0, 500);
  }
  if (req.body?.media_url !== undefined) {
    const mediaInfo = resolveSafeNewsMedia(req.body.media_url, req.body.media_type);
    if (mediaInfo.invalid) {
      return res.status(400).json({ detail: "URL média invalide." });
    }
    const previousUrl = existingItem.media_url;
    existingItem.media_url = mediaInfo.media_url;
    existingItem.media_type = mediaInfo.media_type;
    if (previousUrl && previousUrl !== existingItem.media_url) {
      deleteUploadedLocalFileIfUnused(previousUrl);
    }
  }

  news.set(id, existingItem);
  res.json(existingItem);
});

app.delete("/api/admin/news/:id", requireAuth, requireAdmin, (req: any, res) => {
  const { id } = req.params;
  const existingItem = news.get(id);
  if (!existingItem) {
    return res.status(404).json({ detail: "News item not found" });
  }

  const prevMediaUrl = existingItem.media_url;
  news.delete(id);
  if (prevMediaUrl) {
    deleteUploadedLocalFileIfUnused(prevMediaUrl);
  }
  res.json({ status: "success" });
});

function sanitizePortfolioForScope(portfolio: any, scope: "public" | "self" | "admin") {
  const safe = portfolio && typeof portfolio === "object" ? portfolio : { images: [], videos: [], documents: [] };
  if (scope === "self" || scope === "admin") {
    const enrich = (items: any[]) =>
      (Array.isArray(items) ? items : []).map((item: any) => {
        const rec = item?.url ? findStoredFileByUrl(item.url) : null;
        return {
          ...item,
          file_id: item?.file_id || rec?.id || null,
          size_bytes: item?.size_bytes ?? rec?.size_bytes ?? 0,
          is_private: Boolean(item?.is_private || rec?.is_private)
        };
      });
    return {
      images: enrich(safe.images),
      videos: enrich(safe.videos),
      documents: enrich(safe.documents)
    };
  }
  const filterPublic = (items: any[]) =>
    (Array.isArray(items) ? items : []).filter((item: any) => {
      if (item?.is_private) return false;
      const rec = item?.url ? findStoredFileByUrl(item.url) : null;
      if (rec?.is_private) return false;
      return true;
    });
  return {
    images: filterPublic(safe.images),
    videos: filterPublic(safe.videos),
    documents: filterPublic(safe.documents)
  };
}

function computeUserGamification(user: any) {
  if (!user) return null;
  const role = user.role || "personne_physique";
  const isAdmin = role === "admin";
  const isVisitor = role === "visitor";
  const isPartner = role === "partenaire";
  const isOrgVisitor = isVisitor && user.visitor_type === "organisation";
  const isIndividualVisitor = isVisitor && !isOrgVisitor;

  const bioText = typeof user.bio === "string" ? user.bio.trim() : "";
  const hasBio = bioText.length >= 15;
  const hasAvatar = Boolean(user.avatar && !String(user.avatar).includes("api.dicebear.com"));
  const portfolio = user.portfolio || {};
  const portfolioCount =
    (Array.isArray(portfolio.images) ? portfolio.images.length : 0) +
    (Array.isArray(portfolio.videos) ? portfolio.videos.length : 0) +
    (Array.isArray(portfolio.documents) ? portfolio.documents.length : 0);
  const hasPortfolio = portfolioCount > 0;
  const hasWebsiteOrInfo = Boolean(
    (typeof user.website === "string" && user.website.trim()) ||
    (typeof user.additional_info === "string" && user.additional_info.trim())
  );

  const userPostsCount = Array.from(posts.values()).filter((p: any) => p.author_id === user.id).length;
  const userProjectsCount = Array.from(projects.values()).filter(
    (p: any) =>
      p.creator_id === user.id ||
      (Array.isArray(p.applications) && p.applications.some((a: any) => a.applicant_id === user.id))
  ).length;
  const userMessagesCount = Array.from(messages.values()).filter((m: any) => m.sender_id === user.id).length;

  const needsBio = !isAdmin && !isIndividualVisitor;
  const needsPortfolio = !isAdmin && !isVisitor && !isPartner;

  const actions: Array<{
    id: string;
    title_fr: string;
    title_en: string;
    description_fr: string;
    description_en: string;
    xp: number;
    completed: boolean;
    required_to_unlock: boolean;
    action_url: string;
    cta_fr: string;
    cta_en: string;
    category: "core" | "growth";
  }> = [];

  if (needsBio) {
    actions.push({
      id: "write_bio",
      title_fr: "Rédiger votre présentation",
      title_en: "Write your presentation",
      description_fr: "Présentez votre parcours, vos œuvres ou votre structure en 200 mots max dans votre espace individuel.",
      description_en: "Introduce your background, works, or organization in up to 200 words in your personal space.",
      xp: 100,
      completed: hasBio,
      required_to_unlock: true,
      action_url: "/dashboard#presentation",
      cta_fr: "Rédiger ma présentation",
      cta_en: "Write presentation",
      category: "core"
    });
  }

  actions.push({
    id: "upload_avatar",
    title_fr: "Ajouter votre photo de profil",
    title_en: "Add your profile photo",
    description_fr: "Importez une photo de profil ou un logo officiel pour personnaliser votre identité.",
    description_en: "Upload a profile photo or official logo to personalize your identity.",
    xp: 75,
    completed: hasAvatar,
    required_to_unlock: !isAdmin,
    action_url: "/dashboard#avatar",
    cta_fr: "Ajouter une photo",
    cta_en: "Upload photo",
    category: "core"
  });

  if (needsPortfolio) {
    actions.push({
      id: "add_portfolio_item",
      title_fr: "Publier votre première création / média",
      title_en: "Publish your first creation / media",
      description_fr: "Ajoutez au moins une image, vidéo ou document dans votre galerie pour enrichir votre vitrine.",
      description_en: "Add at least one image, video, or document to your gallery to showcase your work.",
      xp: 125,
      completed: hasPortfolio,
      required_to_unlock: true,
      action_url: "/dashboard#gallery",
      cta_fr: "Ajouter à la galerie",
      cta_en: "Add to gallery",
      category: "core"
    });
  }

  actions.push({
    id: "add_website_or_info",
    title_fr: "Compléter vos liens et infos complémentaires",
    title_en: "Add website or additional info",
    description_fr: "Ajoutez un site web ou des précisions complémentaires dans vos paramètres.",
    description_en: "Add a website or additional details in your profile settings.",
    xp: 50,
    completed: hasWebsiteOrInfo,
    required_to_unlock: false,
    action_url: "/settings",
    cta_fr: "Compléter mes infos",
    cta_en: "Complete info",
    category: "growth"
  });

  if (!isVisitor && !isPartner) {
    actions.push({
      id: "publish_post",
      title_fr: "Publier dans le Fil Communauté",
      title_en: "Publish in Community Feed",
      description_fr: "Partagez une actualité, une réflexion ou une œuvre avec les membres du réseau.",
      description_en: "Share news, thoughts, or a creation with network members.",
      xp: 100,
      completed: userPostsCount > 0,
      required_to_unlock: false,
      action_url: "/feed",
      cta_fr: "Aller au Fil",
      cta_en: "Go to Feed",
      category: "growth"
    });

    actions.push({
      id: "join_or_create_project",
      title_fr: "Lancer ou rejoindre un projet",
      title_en: "Create or join a project",
      description_fr: "Proposez une collaboration ou postulez à un projet culturel.",
      description_en: "Launch a collaboration or apply to a cultural project.",
      xp: 100,
      completed: userProjectsCount > 0,
      required_to_unlock: false,
      action_url: "/projects",
      cta_fr: "Explorer les projets",
      cta_en: "Explore projects",
      category: "growth"
    });
  }

  actions.push({
    id: "send_message",
    title_fr: "Démarrer une conversation",
    title_en: "Start a conversation",
    description_fr: "Envoyez un premier message à un membre ou un partenaire via la messagerie.",
    description_en: "Send a first message to a member or partner via messaging.",
    xp: 50,
    completed: userMessagesCount > 0,
    required_to_unlock: false,
    action_url: "/messages",
    cta_fr: "Ouvrir la messagerie",
    cta_en: "Open messages",
    category: "growth"
  });

  const requiredActions = actions.filter((a) => a.required_to_unlock);
  const requiredCompleted = requiredActions.filter((a) => a.completed).length;
  const isUnlocked = isAdmin || requiredActions.every((a) => a.completed);

  const xp = actions.reduce((sum, a) => sum + (a.completed ? a.xp : 0), 0);
  const maxXp = actions.reduce((sum, a) => sum + a.xp, 0) || 100;
  const completionPercent = Math.round((actions.filter((a) => a.completed).length / Math.max(actions.length, 1)) * 100);

  let level = 1;
  let level_name_fr = "Nouveau Membre";
  let level_name_en = "New Member";
  if (xp >= 500) {
    level = 5;
    level_name_fr = "Pionnier ArtConnect";
    level_name_en = "ArtConnect Pioneer";
  } else if (xp >= 350) {
    level = 4;
    level_name_fr = "Ambassadeur Culturel";
    level_name_en = "Cultural Ambassador";
  } else if (isUnlocked && xp >= 200) {
    level = 3;
    level_name_fr = "Membre Confirmé";
    level_name_en = "Verified Contributor";
  } else if (xp >= 75) {
    level = 2;
    level_name_fr = "Profil en Progression";
    level_name_en = "Rising Profile";
  }

  const nextAction =
    requiredActions.find((a) => !a.completed) ||
    actions.find((a) => !a.completed) ||
    null;

  return {
    xp,
    max_xp: maxXp,
    level,
    level_name_fr,
    level_name_en,
    completion_percent: completionPercent,
    required_completed_count: requiredCompleted,
    required_total_count: requiredActions.length,
    is_unlocked: isUnlocked,
    locked_sections: isUnlocked ? [] : ["feed", "messages", "projects", "statistics"],
    next_action: nextAction,
    actions
  };
}

function sanitizeUser(user: any, scope: "public" | "self" | "admin" = "public") {
  if (!user) return null;
  const {
    password,
    is_dummy,
    email,
    phone,
    address,
    reference_person_name,
    reference_person_email,
    partner_code,
    referral_partner_code,
    referral_org_id,
    rejection_reason,
    income_bracket: _hiddenIncomeBracket,
    turnover_bracket: _hiddenTurnoverBracket,
    declared_currency: _hiddenDeclaredCurrency,
    age_bracket: _hiddenAgeBracket,
    portfolio,
    ...publicFields
  } = user;

  const safePortfolio = sanitizePortfolioForScope(portfolio, scope);

  if (scope === "admin" || scope === "self") {
    const subscription = isIndividualSubscriber(user) ? resolveEffectiveSubscription(user) : null;
    const organization_account = isOrganizationUser(user) ? resolveEffectiveOrganizationAccount(user) : null;
    const org_partner_codes = isOrganizationUser(user) ? getPartnerCodesForOrg(user.id) : undefined;
    const storage_usage = computeUserStorageSummary(user, false);
    const gamification = computeUserGamification(user);
    return {
      ...publicFields,
      portfolio: safePortfolio,
      email,
      phone,
      address,
      reference_person_name,
      reference_person_email,
      partner_code,
      ...(scope === "admin" ? { referral_partner_code, referral_org_id } : {}),
      rejection_reason,
      subscription,
      organization_account,
      ...(org_partner_codes ? { partner_codes: org_partner_codes } : {}),
      storage_usage,
      gamification
    };
  }

  return {
    ...publicFields,
    portfolio: safePortfolio
  };
}

// --- Reference Data ---
const REGIONS = {
  NORTH: "North Africa",
  WEST: "West Africa",
  CENTRAL: "Central Africa",
  EAST: "East Africa",
  SOUTHERN: "Southern Africa",
  REST_OF_WORLD: "Rest of the World"
};

const AFRICAN_COUNTRIES: Array<{ name: string; name_fr: string; subregion: string; subregion_fr: string; aliases?: string[] }> = [
  // North Africa
  { name: "Algeria", name_fr: "Algérie", subregion: REGIONS.NORTH, subregion_fr: "Afrique du Nord", aliases: ["algerie", "algeria"] },
  { name: "Egypt", name_fr: "Égypte", subregion: REGIONS.NORTH, subregion_fr: "Afrique du Nord", aliases: ["egypte", "egypt"] },
  { name: "Libya", name_fr: "Libye", subregion: REGIONS.NORTH, subregion_fr: "Afrique du Nord", aliases: ["libye", "libya"] },
  { name: "Morocco", name_fr: "Maroc", subregion: REGIONS.NORTH, subregion_fr: "Afrique du Nord", aliases: ["maroc", "morocco"] },
  { name: "Mauritania", name_fr: "Mauritanie", subregion: REGIONS.NORTH, subregion_fr: "Afrique du Nord", aliases: ["mauritanie", "mauritania"] },
  { name: "Tunisia", name_fr: "Tunisie", subregion: REGIONS.NORTH, subregion_fr: "Afrique du Nord", aliases: ["tunisie", "tunisia"] },

  // West Africa
  { name: "Senegal", name_fr: "Sénégal", subregion: REGIONS.WEST, subregion_fr: "Afrique de l'Ouest", aliases: ["senegal"] },
  { name: "Côte d'Ivoire", name_fr: "Côte d'Ivoire", subregion: REGIONS.WEST, subregion_fr: "Afrique de l'Ouest", aliases: ["cote d ivoire", "cote divoire", "ivory coast", "côte d'ivoire", "abidjan"] },
  { name: "Nigeria", name_fr: "Nigéria", subregion: REGIONS.WEST, subregion_fr: "Afrique de l'Ouest", aliases: ["nigeria"] },
  { name: "Ghana", name_fr: "Ghana", subregion: REGIONS.WEST, subregion_fr: "Afrique de l'Ouest", aliases: ["ghana"] },
  { name: "Mali", name_fr: "Mali", subregion: REGIONS.WEST, subregion_fr: "Afrique de l'Ouest", aliases: ["mali"] },
  { name: "Benin", name_fr: "Bénin", subregion: REGIONS.WEST, subregion_fr: "Afrique de l'Ouest", aliases: ["benin"] },
  { name: "Togo", name_fr: "Togo", subregion: REGIONS.WEST, subregion_fr: "Afrique de l'Ouest", aliases: ["togo"] },
  { name: "Burkina Faso", name_fr: "Burkina Faso", subregion: REGIONS.WEST, subregion_fr: "Afrique de l'Ouest", aliases: ["burkina", "burkina faso"] },
  { name: "Guinea", name_fr: "Guinée", subregion: REGIONS.WEST, subregion_fr: "Afrique de l'Ouest", aliases: ["guinee", "guinea", "conakry"] },

  // Central Africa
  { name: "Cameroon", name_fr: "Cameroun", subregion: REGIONS.CENTRAL, subregion_fr: "Afrique Centrale", aliases: ["cameroun", "cameroon"] },
  { name: "DRC", name_fr: "RDC", subregion: REGIONS.CENTRAL, subregion_fr: "Afrique Centrale", aliases: ["rdc", "drc", "congo", "congo kinshasa", "rd congo", "zaire"] },
  { name: "Congo", name_fr: "Congo (Brazzaville)", subregion: REGIONS.CENTRAL, subregion_fr: "Afrique Centrale", aliases: ["republique du congo", "congo brazzaville"] },
  { name: "Gabon", name_fr: "Gabon", subregion: REGIONS.CENTRAL, subregion_fr: "Afrique Centrale", aliases: ["gabon"] },
  { name: "Chad", name_fr: "Tchad", subregion: REGIONS.CENTRAL, subregion_fr: "Afrique Centrale", aliases: ["tchad", "chad"] },

  // East Africa
  { name: "Kenya", name_fr: "Kenya", subregion: REGIONS.EAST, subregion_fr: "Afrique de l'Est", aliases: ["kenya"] },
  { name: "Ethiopia", name_fr: "Éthiopie", subregion: REGIONS.EAST, subregion_fr: "Afrique de l'Est", aliases: ["ethiopie", "ethiopia"] },
  { name: "Rwanda", name_fr: "Rwanda", subregion: REGIONS.EAST, subregion_fr: "Afrique de l'Est", aliases: ["rwanda"] },
  { name: "Tanzania", name_fr: "Tanzanie", subregion: REGIONS.EAST, subregion_fr: "Afrique de l'Est", aliases: ["tanzanie", "tanzania"] },
  { name: "Uganda", name_fr: "Ouganda", subregion: REGIONS.EAST, subregion_fr: "Afrique de l'Est", aliases: ["ouganda", "uganda"] },
  { name: "Madagascar", name_fr: "Madagascar", subregion: REGIONS.EAST, subregion_fr: "Afrique de l'Est", aliases: ["madagascar"] },

  // Southern Africa
  { name: "South Africa", name_fr: "Afrique du Sud", subregion: REGIONS.SOUTHERN, subregion_fr: "Afrique Australe", aliases: ["afrique du sud", "south africa", "rsa"] },
  { name: "Angola", name_fr: "Angola", subregion: REGIONS.SOUTHERN, subregion_fr: "Afrique Australe", aliases: ["angola"] },
  { name: "Mozambique", name_fr: "Mozambique", subregion: REGIONS.SOUTHERN, subregion_fr: "Afrique Australe", aliases: ["mozambique"] },

  // Additional African countries
  { name: "Sudan", name_fr: "Soudan", subregion: REGIONS.NORTH, subregion_fr: "Afrique du Nord", aliases: ["soudan", "sudan"] },
  { name: "Cape Verde", name_fr: "Cap-Vert", subregion: REGIONS.WEST, subregion_fr: "Afrique de l'Ouest", aliases: ["cap vert", "cape verde", "cabo verde"] },
  { name: "Gambia", name_fr: "Gambie", subregion: REGIONS.WEST, subregion_fr: "Afrique de l'Ouest", aliases: ["gambie", "gambia"] },
  { name: "Guinea-Bissau", name_fr: "Guinée-Bissau", subregion: REGIONS.WEST, subregion_fr: "Afrique de l'Ouest", aliases: ["guinee bissau", "guinea bissau", "guinea-bissau"] },
  { name: "Liberia", name_fr: "Libéria", subregion: REGIONS.WEST, subregion_fr: "Afrique de l'Ouest", aliases: ["liberia"] },
  { name: "Niger", name_fr: "Niger", subregion: REGIONS.WEST, subregion_fr: "Afrique de l'Ouest", aliases: ["niger"] },
  { name: "Sierra Leone", name_fr: "Sierra Leone", subregion: REGIONS.WEST, subregion_fr: "Afrique de l'Ouest", aliases: ["sierra leone"] },
  { name: "Central African Republic", name_fr: "République centrafricaine", subregion: REGIONS.CENTRAL, subregion_fr: "Afrique Centrale", aliases: ["centrafrique", "central african republic", "rca"] },
  { name: "Equatorial Guinea", name_fr: "Guinée équatoriale", subregion: REGIONS.CENTRAL, subregion_fr: "Afrique Centrale", aliases: ["guinee equatoriale", "equatorial guinea"] },
  { name: "Sao Tome and Principe", name_fr: "Sao Tomé-et-Principe", subregion: REGIONS.CENTRAL, subregion_fr: "Afrique Centrale", aliases: ["sao tome", "sao tome et principe", "sao tome and principe"] },
  { name: "Burundi", name_fr: "Burundi", subregion: REGIONS.EAST, subregion_fr: "Afrique de l'Est", aliases: ["burundi"] },
  { name: "Comoros", name_fr: "Comores", subregion: REGIONS.EAST, subregion_fr: "Afrique de l'Est", aliases: ["comores", "comoros"] },
  { name: "Djibouti", name_fr: "Djibouti", subregion: REGIONS.EAST, subregion_fr: "Afrique de l'Est", aliases: ["djibouti"] },
  { name: "Eritrea", name_fr: "Érythrée", subregion: REGIONS.EAST, subregion_fr: "Afrique de l'Est", aliases: ["erythree", "eritrea"] },
  { name: "Mauritius", name_fr: "Maurice", subregion: REGIONS.EAST, subregion_fr: "Afrique de l'Est", aliases: ["maurice", "mauritius"] },
  { name: "Seychelles", name_fr: "Seychelles", subregion: REGIONS.EAST, subregion_fr: "Afrique de l'Est", aliases: ["seychelles"] },
  { name: "Somalia", name_fr: "Somalie", subregion: REGIONS.EAST, subregion_fr: "Afrique de l'Est", aliases: ["somalie", "somalia"] },
  { name: "South Sudan", name_fr: "Soudan du Sud", subregion: REGIONS.EAST, subregion_fr: "Afrique de l'Est", aliases: ["soudan du sud", "south sudan"] },
  { name: "Botswana", name_fr: "Botswana", subregion: REGIONS.SOUTHERN, subregion_fr: "Afrique Australe", aliases: ["botswana"] },
  { name: "Eswatini", name_fr: "Eswatini", subregion: REGIONS.SOUTHERN, subregion_fr: "Afrique Australe", aliases: ["eswatini", "swaziland"] },
  { name: "Lesotho", name_fr: "Lesotho", subregion: REGIONS.SOUTHERN, subregion_fr: "Afrique Australe", aliases: ["lesotho"] },
  { name: "Malawi", name_fr: "Malawi", subregion: REGIONS.SOUTHERN, subregion_fr: "Afrique Australe", aliases: ["malawi"] },
  { name: "Namibia", name_fr: "Namibie", subregion: REGIONS.SOUTHERN, subregion_fr: "Afrique Australe", aliases: ["namibie", "namibia"] },
  { name: "Zambia", name_fr: "Zambie", subregion: REGIONS.SOUTHERN, subregion_fr: "Afrique Australe", aliases: ["zambie", "zambia"] },
  { name: "Zimbabwe", name_fr: "Zimbabwe", subregion: REGIONS.SOUTHERN, subregion_fr: "Afrique Australe", aliases: ["zimbabwe"] },

  // Diaspora
  { name: "Diaspora", name_fr: "Diaspora", subregion: "Diaspora", subregion_fr: "Diaspora", aliases: ["diaspora", "france", "belgique", "canada", "usa", "europe"] },
];

const SUBREGIONS = [
  { name: "North Africa", name_fr: "Afrique du Nord" },
  { name: "West Africa", name_fr: "Afrique de l'Ouest" },
  { name: "Central Africa", name_fr: "Afrique Centrale" },
  { name: "East Africa", name_fr: "Afrique de l'Est" },
  { name: "Southern Africa", name_fr: "Afrique Australe" },
  { name: "Diaspora", name_fr: "Diaspora" }
];

const GENDERS = ["Male", "Female", "Other"];

const SUPPORTED_CURRENCIES = [
  { code: "USD", symbol: "$", name_fr: "Dollar américain ($ USD)", name_en: "US Dollar ($ USD)", rate: 1, decimals: 0 },
  { code: "EUR", symbol: "€", name_fr: "Euro (€ EUR)", name_en: "Euro (€ EUR)", rate: 0.92, decimals: 0 },
  { code: "XAF", symbol: "FCFA", name_fr: "Franc CFA CEMAC (FCFA XAF)", name_en: "Central African CFA (XAF)", rate: 600, decimals: 0 },
  { code: "XOF", symbol: "FCFA", name_fr: "Franc CFA UEMOA (FCFA XOF)", name_en: "West African CFA (XOF)", rate: 600, decimals: 0 },
  { code: "MAD", symbol: "MAD", name_fr: "Dirham marocain (MAD)", name_en: "Moroccan Dirham (MAD)", rate: 10, decimals: 0 },
  { code: "DZD", symbol: "DZD", name_fr: "Dinar algérien (DZD)", name_en: "Algerian Dinar (DZD)", rate: 135, decimals: 0 },
  { code: "TND", symbol: "TND", name_fr: "Dinar tunisien (TND)", name_en: "Tunisian Dinar (TND)", rate: 3.1, decimals: 0 },
  { code: "EGP", symbol: "EGP", name_fr: "Livre égyptienne (EGP)", name_en: "Egyptian Pound (EGP)", rate: 49, decimals: 0 },
  { code: "NGN", symbol: "₦", name_fr: "Naira nigérian (₦ NGN)", name_en: "Nigerian Naira (₦ NGN)", rate: 1600, decimals: 0 },
  { code: "GHS", symbol: "GHS", name_fr: "Cedi ghanéen (GHS)", name_en: "Ghanaian Cedi (GHS)", rate: 15, decimals: 0 },
  { code: "KES", symbol: "KES", name_fr: "Shilling kényan (KES)", name_en: "Kenyan Shilling (KES)", rate: 130, decimals: 0 },
  { code: "ZAR", symbol: "R", name_fr: "Rand sud-africain (R ZAR)", name_en: "South African Rand (R ZAR)", rate: 18, decimals: 0 },
  { code: "RWF", symbol: "RWF", name_fr: "Franc rwandais (RWF)", name_en: "Rwandan Franc (RWF)", rate: 1350, decimals: 0 },
  { code: "GBP", symbol: "£", name_fr: "Livre sterling (£ GBP)", name_en: "British Pound (£ GBP)", rate: 0.79, decimals: 0 },
  { code: "CAD", symbol: "CA$", name_fr: "Dollar canadien (CA$ CAD)", name_en: "Canadian Dollar (CA$ CAD)", rate: 1.38, decimals: 0 }
];
const ALLOWED_CURRENCIES = new Set(SUPPORTED_CURRENCIES.map((c) => c.code));

const INCOME_BRACKETS = [
  { id: "lt_1000", min_usd: null, max_usd: 1000, label_fr: "Moins de 1 000 $ / an", label_en: "Less than $1,000 / year", short_fr: "< 1 000 $", short_en: "< $1,000", order: 1 },
  { id: "1000_5000", min_usd: 1000, max_usd: 5000, label_fr: "1 000 $ – 5 000 $ / an", label_en: "$1,000 – $5,000 / year", short_fr: "1k – 5k $", short_en: "$1k – $5k", order: 2 },
  { id: "5000_15000", min_usd: 5000, max_usd: 15000, label_fr: "5 000 $ – 15 000 $ / an", label_en: "$5,000 – $15,000 / year", short_fr: "5k – 15k $", short_en: "$5k – $15k", order: 3 },
  { id: "15000_30000", min_usd: 15000, max_usd: 30000, label_fr: "15 000 $ – 30 000 $ / an", label_en: "$15,000 – $30,000 / year", short_fr: "15k – 30k $", short_en: "$15k – $30k", order: 4 },
  { id: "30000_60000", min_usd: 30000, max_usd: 60000, label_fr: "30 000 $ – 60 000 $ / an", label_en: "$30,000 – $60,000 / year", short_fr: "30k – 60k $", short_en: "$30k – $60k", order: 5 },
  { id: "gt_60000", min_usd: 60000, max_usd: null, label_fr: "Plus de 60 000 $ / an", label_en: "More than $60,000 / year", short_fr: "> 60 000 $", short_en: "> $60,000", order: 6 }
];

const TURNOVER_BRACKETS = [
  { id: "lt_10000", min_usd: null, max_usd: 10000, label_fr: "Moins de 10 000 $ / an", label_en: "Less than $10,000 / year", short_fr: "< 10 000 $", short_en: "< $10,000", order: 1 },
  { id: "10000_50000", min_usd: 10000, max_usd: 50000, label_fr: "10 000 $ – 50 000 $ / an", label_en: "$10,000 – $50,000 / year", short_fr: "10k – 50k $", short_en: "$10k – $50k", order: 2 },
  { id: "50000_250000", min_usd: 50000, max_usd: 250000, label_fr: "50 000 $ – 250 000 $ / an", label_en: "$50,000 – $250,000 / year", short_fr: "50k – 250k $", short_en: "$50k – $250k", order: 3 },
  { id: "250000_1000000", min_usd: 250000, max_usd: 1000000, label_fr: "250 000 $ – 1 000 000 $ / an", label_en: "$250,000 – $1,000,000 / year", short_fr: "250k – 1M $", short_en: "$250k – $1M", order: 4 },
  { id: "1000000_5000000", min_usd: 1000000, max_usd: 5000000, label_fr: "1 000 000 $ – 5 000 000 $ / an", label_en: "$1,000,000 – $5,000,000 / year", short_fr: "1M – 5M $", short_en: "$1M – $5M", order: 5 },
  { id: "gt_5000000", min_usd: 5000000, max_usd: null, label_fr: "Plus de 5 000 000 $ / an", label_en: "More than $5,000,000 / year", short_fr: "> 5M $", short_en: "> $5M", order: 6 }
];

const AGE_BRACKETS = [
  { id: "18_25", label_fr: "18 – 25 ans", label_en: "18 – 25 years", short_fr: "18-25", short_en: "18-25", order: 1 },
  { id: "26_35", label_fr: "26 – 35 ans", label_en: "26 – 35 years", short_fr: "26-35", short_en: "26-35", order: 2 },
  { id: "36_45", label_fr: "36 – 45 ans", label_en: "36 – 45 years", short_fr: "36-45", short_en: "36-45", order: 3 },
  { id: "46_55", label_fr: "46 – 55 ans", label_en: "46 – 55 years", short_fr: "46-55", short_en: "46-55", order: 4 },
  { id: "56_plus", label_fr: "56 ans et plus", label_en: "56+ years", short_fr: "56+", short_en: "56+", order: 5 }
];

const INCOME_BRACKET_IDS = INCOME_BRACKETS.map((b) => b.id);
const TURNOVER_BRACKET_IDS = TURNOVER_BRACKETS.map((b) => b.id);
const AGE_BRACKET_IDS = AGE_BRACKETS.map((b) => b.id);
const ALLOWED_INCOME_BRACKETS = new Set(INCOME_BRACKET_IDS);
const ALLOWED_TURNOVER_BRACKETS = new Set(TURNOVER_BRACKET_IDS);
const ALLOWED_AGE_BRACKETS = new Set(AGE_BRACKET_IDS);

// --- API Routes ---

app.get("/api/health", (req, res) => {
  res.json({ status: "healthy", timestamp: new Date().toISOString() });
});

app.get("/api/reference/countries", (req, res) => {
  // Alphabetical (French names), with the Diaspora option last.
  const collator = new Intl.Collator("fr", { sensitivity: "base" });
  const sorted = [...AFRICAN_COUNTRIES].sort((a, b) => {
    if (a.name === "Diaspora") return 1;
    if (b.name === "Diaspora") return -1;
    return collator.compare(a.name_fr, b.name_fr);
  });
  res.json(sorted);
});

app.get("/api/reference/catalog", (req, res) => {
  res.json(GLOBAL_ARTISTIC_CATALOG);
});

app.get("/api/reference/sectors", (req, res) => {
  res.json(ARTISTIC_SECTORS);
});

app.get("/api/reference/subregions", (req, res) => {
  res.json(SUBREGIONS);
});

app.get("/api/reference/domains", (req, res) => {
  res.json(DOMAINS);
});

app.get("/api/reference/genders", (req, res) => {
  res.json(GENDERS);
});

app.get("/api/reference/metiers", (req, res) => {
  res.json(METIERS_BY_DOMAIN_MAP);
});

app.get("/api/reference/financial-brackets", (req, res) => {
  res.json({
    income_brackets: INCOME_BRACKETS,
    turnover_brackets: TURNOVER_BRACKETS,
    age_brackets: AGE_BRACKETS,
    currencies: SUPPORTED_CURRENCIES
  });
});

app.get("/api/reference/age-brackets", (req, res) => {
  res.json(AGE_BRACKETS);
});

const ALLOWED_PUBLIC_REGISTRATION_ROLES = new Set(["personne_physique", "personne_morale", "visitor"]);
const ALLOWED_PROFILE_TAGS = new Set(["artist", "professional", "media"]);
const ALLOWED_GENDERS = new Set(["Male", "Female", "Other", "women", "men"]);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function extractBearerToken(req: any): string | null {
  const authHeader = req.headers?.authorization;
  if (!authHeader || typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return token || null;
}

function getUserFromReq(req: any): any {
  const token = extractBearerToken(req);
  if (!token) return null;
  try {
    const decoded: any = jwt.verify(token, SECRET_KEY, { algorithms: ["HS256"] });
    if (!decoded || typeof decoded.id !== "string") return null;
    for (const u of users.values()) {
      if (u.id === decoded.id) return u;
    }
    return null;
  } catch {
    return null;
  }
}

function requireAuth(req: any, res: any, next: any) {
  const user = getUserFromReq(req);
  if (!user) {
    return res.status(401).json({ detail: "Not authenticated" });
  }
  req.user = user;
  next();
}

function requireApproved(req: any, res: any, next: any) {
  if (!req.user) {
    return res.status(401).json({ detail: "Not authenticated" });
  }
  if (req.user.role === "admin") {
    return next();
  }
  if (req.user.approval_status === "rejected") {
    return res.status(403).json({ detail: "Votre compte a été refusé par l'administration." });
  }
  if (req.user.approval_status !== "approved") {
    return res.status(403).json({ detail: "Votre compte est en attente de validation par l'administration." });
  }
  next();
}

function requireOnboardingUnlocked(req: any, res: any, next: any) {
  if (!req.user) {
    return res.status(401).json({ detail: "Not authenticated" });
  }
  if (req.user.role === "admin") {
    return next();
  }
  const gamification = computeUserGamification(req.user);
  if (gamification && !gamification.is_unlocked) {
    return res.status(403).json({
      detail: "Complétez vos missions obligatoires dans votre espace individuel pour débloquer cette rubrique.",
      code: "ONBOARDING_LOCKED",
      gamification
    });
  }
  next();
}

function requireAdmin(req: any, res: any, next: any) {
  if (!req.user) {
    return res.status(401).json({ detail: "Not authenticated" });
  }
  if (req.user.role !== "admin") {
    return res.status(403).json({ detail: "Forbidden - Admin access required" });
  }
  next();
}

function blockRoles(blockedRoles: string[]) {
  return (req: any, res: any, next: any) => {
    if (!req.user) {
      return res.status(401).json({ detail: "Not authenticated" });
    }
    if (blockedRoles.includes(req.user.role)) {
      return res.status(403).json({ detail: "Votre rôle ne permet pas d'effectuer cette action." });
    }
    next();
  };
}

function requireActiveIndividualSubscription(req: any, res: any, next: any) {
  const user = req.user;
  if (!user) {
    return res.status(401).json({ detail: "Not authenticated" });
  }
  if (user.role === "admin" || !isIndividualSubscriber(user)) {
    return next();
  }
  const sub = resolveEffectiveSubscription(user);
  if (!sub || !sub.can_upload || !sub.can_use_paid_features) {
    return res.status(403).json({
      detail:
        sub?.status === "read_only_grace"
          ? "Votre essai ou abonnement est terminé (période de grâce en lecture seule). Vous pouvez récupérer vos fichiers ou souscrire un abonnement pour continuer."
          : "Votre essai ou abonnement n'est plus actif. Choisissez un abonnement pour continuer à téléverser et utiliser les fonctions payantes.",
      code: "SUBSCRIPTION_REQUIRED",
      subscription_status: sub?.status || "expired"
    });
  }
  next();
}

function requireOrganizationStatsAccess(requiredCapability: StatsCapability = "overview") {
  return (req: any, res: any, next: any) => {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ detail: "Not authenticated" });
    }
    if (user.role === "admin") {
      return next();
    }
    if (!isOrganizationUser(user)) {
      return res.status(403).json({ detail: "Accès réservé aux institutions, organisations membres et partenaires." });
    }

    const org = resolveEffectiveOrganizationAccount(user);
    if (!org) {
      return res.status(403).json({ detail: "Compte organisation introuvable." });
    }
    if (org.status === "suspended") {
      return res.status(403).json({ detail: "Votre accès organisation est suspendu par l'administration.", code: "ORG_SUSPENDED" });
    }
    if (org.status === "expired") {
      return res.status(403).json({ detail: "Votre licence statistiques organisation est expirée. Renouvelez votre accès pour continuer.", code: "ORG_EXPIRED" });
    }
    if (org.status !== "active") {
      return res.status(403).json({ detail: "Accès payant requis pour consulter les statistiques de votre organisation.", code: "ORG_PAYMENT_REQUIRED" });
    }
    if (org.authorized_users_count > org.max_users) {
      return res.status(403).json({ detail: "Nombre d'utilisateurs autorisés dépassé pour cette organisation.", code: "ORG_USERS_LIMIT_EXCEEDED" });
    }
    if (requiredCapability === "export" && !org.can_export) {
      return res.status(403).json({
        detail: "L'export agrégé est réservé aux niveaux Premium ou Ajustable avec option Export activée.",
        code: "ORG_TIER_UPGRADE_REQUIRED",
        current_tier: org.tier,
        required_capability: requiredCapability
      });
    }
    if (!org.allowed_sections.includes(requiredCapability)) {
      return res.status(403).json({
        detail: `Votre niveau organisation (${org.tier_name_fr}) ne donne pas accès à ce module statistique (${requiredCapability}).`,
        code: "ORG_TIER_UPGRADE_REQUIRED",
        current_tier: org.tier,
        required_capability: requiredCapability
      });
    }
    req.organizationAccount = org;
    next();
  };
}

const requireInstitutionStatsAccess = requireOrganizationStatsAccess("trends");

function getEffectiveCountry(req: any, requestedCountry?: string): string {
  const user = req.user || getUserFromReq(req);
  const isOrgOrPartner =
    user &&
    user.role !== "admin" &&
    (user.role === "partenaire" || user.role === "personne_morale" || user.account_type === "partner");
  if (isOrgOrPartner && user?.country) {
    return user.country;
  }
  return requestedCountry || "all";
}

// Transactional email through Gmail (OAuth2). Skipped quietly when not configured.
const GMAIL_SENDER = process.env.GMAIL_SENDER_EMAIL?.trim() || "";
const GMAIL_CLIENT_ID = process.env.GOOGLE_CLIENT_ID?.trim() || "";
const GMAIL_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET?.trim() || "";
const GMAIL_REFRESH_TOKEN = process.env.GOOGLE_REFRESH_TOKEN?.trim() || "";
const ADMIN_NOTIFY_EMAIL = process.env.ADMIN_NOTIFY_EMAIL?.trim() || "artconnectafrica@gmail.com";
const mailTransport =
  GMAIL_SENDER && GMAIL_CLIENT_ID && GMAIL_CLIENT_SECRET && GMAIL_REFRESH_TOKEN
    ? nodemailer.createTransport({
        service: "gmail",
        auth: {
          type: "OAuth2",
          user: GMAIL_SENDER,
          clientId: GMAIL_CLIENT_ID,
          clientSecret: GMAIL_CLIENT_SECRET,
          refreshToken: GMAIL_REFRESH_TOKEN
        }
      })
    : null;

// Awaited so serverless instances do not freeze before the mail leaves.
// A failed mail is logged and never fails the request that triggered it.
async function sendAccountEmail(to: string, subject: string, text: string): Promise<void> {
  if (!mailTransport || !to) return;
  try {
    await mailTransport.sendMail({ from: `"Art Connect Africa" <${GMAIL_SENDER}>`, to, subject, text });
  } catch (err: any) {
    console.error("Account email failed:", err?.message || err);
  }
}

// Account emails are sent in the language the person chose at registration (French by default).
type AccountMailKind = "received" | "approved" | "rejected" | "reset";
function accountMailContent(lang: string, kind: AccountMailKind, name: string, reason?: string, link?: string): { subject: string; text: string } {
  const en = lang === "en";
  const hello = en ? "Hello" : "Bonjour";
  const team = en ? "The Art Connect Africa team" : "L'équipe Art Connect Africa";
  // Membership terms: free for three months, then a modest contribution.
  const pricingNoteFr = "Bon à savoir : l'inscription est gratuite pendant trois mois. Après cette période, une modeste contribution vous sera demandée pour soutenir les charges de fonctionnement de la plateforme.";
  const pricingNoteEn = "Good to know: registration is free for three months. After this period, a modest contribution will be requested to support the platform's operating costs.";
  if (kind === "received") {
    return en
      ? { subject: "Art Connect Africa: registration received", text: `${hello} ${name},\n\nYour registration request has been received. Your account will be activated once the administration has approved it. You will receive an email at that time.\n\n${pricingNoteEn}\n\n${team}` }
      : { subject: "Art Connect Africa : demande d'inscription reçue", text: `${hello} ${name},\n\nVotre demande d'inscription a bien été reçue. Votre compte sera activé dès qu'il aura été validé par l'administration. Vous recevrez un email à ce moment-là.\n\n${pricingNoteFr}\n\n${team}` };
  }
  if (kind === "approved") {
    return en
      ? { subject: "Art Connect Africa: your account is activated", text: `${hello} ${name},\n\nYour account has been approved by the administration. You can now log in at https://www.artconnectafrica.com.\n\n${pricingNoteEn}\n\n${team}` }
      : { subject: "Art Connect Africa : votre compte est activé", text: `${hello} ${name},\n\nVotre compte a été validé par l'administration. Vous pouvez maintenant vous connecter sur https://www.artconnectafrica.com.\n\n${pricingNoteFr}\n\n${team}` };
  }
  if (kind === "reset") {
    return en
      ? { subject: "Art Connect Africa: reset your password", text: `${hello} ${name},\n\nWe received a request to reset your password. Open this link within one hour to choose a new one:\n${link}\n\nIf you did not make this request, ignore this email: your password will not change.\n\n${team}` }
      : { subject: "Art Connect Africa : réinitialisation de votre mot de passe", text: `${hello} ${name},\n\nVous avez demandé la réinitialisation de votre mot de passe. Ouvrez ce lien dans l'heure pour en choisir un nouveau :\n${link}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet email : votre mot de passe ne changera pas.\n\n${team}` };
  }
  const reasonText = reason ? (en ? `\n\nReason: ${reason}` : `\n\nMotif : ${reason}`) : "";
  return en
    ? { subject: "Art Connect Africa: registration not approved", text: `${hello} ${name},\n\nYour registration request was not approved.${reasonText}\n\n${team}` }
    : { subject: "Art Connect Africa : demande d'inscription non retenue", text: `${hello} ${name},\n\nVotre demande d'inscription n'a pas été retenue.${reasonText}\n\n${team}` };
}

// Password reset: a link valid for one hour, sent by email. Only a hash of the token is stored.
const PUBLIC_SITE_URL = process.env.PUBLIC_SITE_URL?.trim() || "https://www.artconnectafrica.com";
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
const hashResetToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

app.post("/api/auth/forgot-password", authLimiter, async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  // Same answer whether or not the account exists, so the form cannot be used to find members.
  const answer = { status: "ok", detail: "Si un compte existe pour cette adresse, un email de réinitialisation vient d'être envoyé." };
  const user: any = email ? users.get(email) : undefined;
  if (!user || typeof user.password !== "string") return res.json(answer);
  const token = crypto.randomBytes(32).toString("hex");
  user.reset_token_hash = hashResetToken(token);
  user.reset_token_expires_at = new Date(Date.now() + RESET_TOKEN_TTL_MS).toISOString();
  users.set(user.email, user);
  const mail = accountMailContent(user.preferred_language, "reset", user.first_name || user.organization_name || "", undefined, `${PUBLIC_SITE_URL}/reset-password?token=${token}`);
  await sendAccountEmail(user.email, mail.subject, mail.text);
  res.json(answer);
});

app.post("/api/auth/reset-password", authLimiter, async (req, res) => {
  const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!token || !password) return res.status(400).json({ detail: "Lien ou mot de passe manquant." });
  if (password.length < 8 || password.length > 128) {
    return res.status(400).json({ detail: "Le mot de passe doit contenir entre 8 et 128 caractères." });
  }
  const hash = hashResetToken(token);
  const user: any = Array.from(users.values()).find((u: any) => u.reset_token_hash === hash);
  if (!user || !user.reset_token_expires_at || Date.parse(user.reset_token_expires_at) < Date.now()) {
    return res.status(400).json({ detail: "Ce lien n'est plus valable. Refaites une demande de réinitialisation." });
  }
  user.password = await bcrypt.hash(password, 10);
  delete user.reset_token_hash;
  delete user.reset_token_expires_at;
  users.set(user.email, user);
  res.json({ status: "ok", detail: "Votre mot de passe a été modifié. Vous pouvez vous connecter." });
});

// Auth Routes
app.post("/api/auth/register", authLimiter, async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const emailRaw = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!emailRaw || emailRaw.length > 254 || !EMAIL_REGEX.test(emailRaw)) {
    return res.status(400).json({ detail: "Adresse email invalide." });
  }
  if (!password || password.length < 8 || password.length > 128) {
    return res.status(400).json({ detail: "Le mot de passe doit contenir entre 8 et 128 caractères." });
  }
  if (users.has(emailRaw)) {
    return res.status(400).json({ detail: "Email already registered" });
  }

  const rawRole = typeof body.role === "string" ? body.role.trim() : "personne_physique";
  if (!ALLOWED_PUBLIC_REGISTRATION_ROLES.has(rawRole)) {
    return res.status(403).json({ detail: "Rôle non autorisé lors de l'inscription publique." });
  }

  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const address = typeof body.address === "string" ? body.address.trim() : "";
  const bio = typeof body.bio === "string" ? body.bio.trim() : "";

  if (!phone || phone.length > 60) {
    return res.status(400).json({ detail: "Le numéro de téléphone est obligatoire." });
  }
  if (!address || address.length > 300) {
    return res.status(400).json({ detail: "L'adresse est obligatoire." });
  }
  if (bio && !isWithinWordLimit(bio)) {
    return res.status(400).json({ detail: "La présentation ne peut pas dépasser 200 mots." });
  }

  const visitorType = body.visitor_type === "organisation" ? "organisation" : "individual";

  let validatedWebsite = "";
  if (typeof body.website === "string" && body.website.trim()) {
    const safeWeb = sanitizeSafeHttpUrl(body.website.trim());
    if (!safeWeb) {
      return res.status(400).json({ detail: "URL du site web invalide (http:// ou https:// uniquement)." });
    }
    validatedWebsite = safeWeb;
  }

  let validatedRefEmail: string | null = null;
  if (rawRole === "personne_physique" && typeof body.reference_person_email === "string" && body.reference_person_email.trim()) {
    const refEmail = body.reference_person_email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(refEmail) || refEmail.length > 254) {
      return res.status(400).json({ detail: "Email de la personne de référence invalide." });
    }
    validatedRefEmail = refEmail;
  }

  const firstName = typeof body.first_name === "string" ? body.first_name.trim().slice(0, 100) : "";
  const lastName = typeof body.last_name === "string" ? body.last_name.trim().slice(0, 100) : "";
  const organizationName = typeof body.organization_name === "string" ? body.organization_name.trim().slice(0, 160) : "";
  const companyName = typeof body.company_name === "string" ? body.company_name.trim().slice(0, 160) : organizationName;
  const country = typeof body.country === "string" ? body.country.trim().slice(0, 100) : "";
  const city = typeof body.city === "string" ? body.city.trim().slice(0, 100) : "";
  const subregion = typeof body.subregion === "string" ? body.subregion.trim().slice(0, 100) : "";
  const diasporaCountry = typeof body.diaspora_country === "string" ? body.diaspora_country.trim().slice(0, 100) : "";
  const additionalInfo = typeof body.additional_info === "string" ? body.additional_info.trim().slice(0, 2000) : "";
  const gender = typeof body.gender === "string" && ALLOWED_GENDERS.has(body.gender) ? body.gender : null;

  const accountType = rawRole === "personne_morale" ? "institution" : rawRole === "visitor" ? "visitor" : "artist";
  const requestedTag = typeof body.profile_tag === "string" ? body.profile_tag.trim() : "";
  const profileTag =
    rawRole === "visitor"
      ? null
      : ALLOWED_PROFILE_TAGS.has(requestedTag)
        ? requestedTag
        : rawRole === "personne_morale"
          ? "professional"
          : "artist";

  const rawDomain = typeof body.domain === "string" ? body.domain.trim() : (typeof body.sector === "string" ? body.sector.trim() : "");
  const resolvedDomain = rawRole === "visitor" ? null : (rawDomain || null);
  const rawProfession = typeof body.profession === "string" ? body.profession.trim() : (typeof body.metier === "string" ? body.metier.trim() : "");
  const resolvedProfession = rawRole === "visitor" ? null : (rawProfession || null);
  const professionalType =
    rawRole === "personne_morale" && profileTag === "professional" && typeof body.professional_type === "string"
      ? body.professional_type.trim().slice(0, 80)
      : null;

  const employeesCount =
    rawRole === "personne_morale" && body.employees_count !== undefined && body.employees_count !== null && body.employees_count !== ""
      ? Number.isFinite(Number(body.employees_count)) && Number(body.employees_count) >= 0
        ? Math.min(1000000, Math.floor(Number(body.employees_count)))
        : null
      : null;

  let incomeBracket: string | null = null;
  let turnoverBracket: string | null = null;
  let declaredCurrency: string | null = null;
  let ageBracket: string | null = null;
  if (rawRole === "personne_physique" || rawRole === "personne_morale") {
    const rawCurrency = typeof body.declared_currency === "string" ? body.declared_currency.trim().toUpperCase() : "USD";
    if (rawCurrency && !ALLOWED_CURRENCIES.has(rawCurrency)) {
      return res.status(400).json({ detail: "Devise d'estimation non prise en charge." });
    }
    declaredCurrency = rawCurrency || "USD";
  }
  if (rawRole === "personne_physique") {
    const rawIncome = typeof body.income_bracket === "string" ? body.income_bracket.trim() : "";
    if (!rawIncome || !ALLOWED_INCOME_BRACKETS.has(rawIncome)) {
      return res.status(400).json({
        detail: "Veuillez sélectionner une tranche de revenu proposée (aucun chiffre exact attendu)."
      });
    }
    incomeBracket = rawIncome;
    const rawAge = typeof body.age_bracket === "string" ? body.age_bracket.trim() : "";
    if (!rawAge || !ALLOWED_AGE_BRACKETS.has(rawAge)) {
      return res.status(400).json({
        detail: "Veuillez sélectionner une tranche d'âge proposée."
      });
    }
    ageBracket = rawAge;
  } else if (rawRole === "personne_morale") {
    const rawTurnover = typeof body.turnover_bracket === "string" ? body.turnover_bracket.trim() : "";
    if (!rawTurnover || !ALLOWED_TURNOVER_BRACKETS.has(rawTurnover)) {
      return res.status(400).json({
        detail: "Veuillez sélectionner une tranche de chiffre d'affaires proposée (aucun chiffre exact attendu)."
      });
    }
    turnoverBracket = rawTurnover;
  }

  const rawReferralCode = typeof body.referral_partner_code === "string" ? body.referral_partner_code.trim().toUpperCase() : "";
  let matchedReferralCode: PartnerCodeRecord | null = null;
  if (rawReferralCode) {
    matchedReferralCode = Array.from(partnerCodes.values()).find((c) => c.code === rawReferralCode) || null;
    if (!matchedReferralCode) {
      return res.status(400).json({ detail: "Code partenaire / campagne introuvable." });
    }
    if (matchedReferralCode.status !== "active") {
      return res.status(400).json({ detail: "Ce code partenaire est actuellement suspendu." });
    }
    if (matchedReferralCode.expires_at && Date.parse(matchedReferralCode.expires_at) < Date.now()) {
      return res.status(400).json({ detail: "Ce code partenaire a expiré." });
    }
    if (matchedReferralCode.max_uses !== null && matchedReferralCode.signups_count >= matchedReferralCode.max_uses) {
      return res.status(400).json({ detail: "Ce code partenaire a atteint sa limite d'inscriptions." });
    }
  }

  const userId = uuidv4();
  const hashedPassword = await bcrypt.hash(password, 10);
  const displayName = organizationName || `${firstName} ${lastName}`.trim() || "artiste";
  const slug = makeUniqueUserSlug(`${displayName}-${city}`, userId);

  const nowIso = new Date().toISOString();
  const newUser = {
    id: userId,
    slug,
    email: emailRaw,
    password: hashedPassword,
    first_name: firstName,
    last_name: lastName,
    organization_name: organizationName,
    company_name: companyName,
    country,
    country_origin: rawRole === "personne_morale" || rawRole === "visitor"
      ? null
      : (typeof body.country_origin === "string" ? body.country_origin.trim().slice(0, 100) || null : null),
    diaspora_country: country === "Diaspora" ? diasporaCountry : "",
    city,
    subregion,
    gender,
    domain: resolvedDomain,
    domains: Array.isArray(body.domains) ? body.domains : (resolvedDomain ? [resolvedDomain] : []),
    sector: typeof body.sector === "string" && rawRole !== "visitor" ? body.sector.trim() || resolvedDomain : resolvedDomain,
    profession: resolvedProfession,
    professions: Array.isArray(body.professions) ? body.professions : (resolvedProfession ? [resolvedProfession] : []),
    metier: typeof body.metier === "string" && rawRole !== "visitor" ? body.metier.trim() || resolvedProfession : resolvedProfession,
    bio,
    additional_info: additionalInfo,
    role: rawRole,
    account_type: accountType,
    profile_tag: profileTag,
    visitor_type: rawRole === "visitor" ? visitorType : null,
    professional_type: professionalType,
    organizes_events: rawRole === "personne_morale" ? Boolean(body.organizes_events) : false,
    employees_count: employeesCount,
    income_bracket: incomeBracket,
    turnover_bracket: turnoverBracket,
    declared_currency: declaredCurrency,
    age_bracket: ageBracket,
    phone,
    address,
    website: validatedWebsite,
    reference_person_name:
      rawRole === "personne_physique" && typeof body.reference_person_name === "string"
        ? body.reference_person_name.trim().slice(0, 120) || null
        : null,
    reference_person_email: validatedRefEmail,
    referral_partner_code: matchedReferralCode ? matchedReferralCode.code : null,
    referral_org_id: matchedReferralCode ? matchedReferralCode.organization_user_id : null,
    portfolio: { images: [], videos: [], documents: [] },
    // New accounts wait for admin validation (see /api/admin/approve-user).
    approval_status: "pending",
    activated_at: null,
    preferred_language: body.language === "en" ? "en" : "fr",
    created_at: nowIso,
    avatar: `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(firstName || organizationName || "User")}`
  };

  users.set(newUser.email, newUser);
  if (isIndividualSubscriber(newUser)) {
    ensureUserSubscription(newUser);
  }
  if (isOrganizationUser(newUser)) {
    ensureOrganizationAccount(newUser);
  }
  if (matchedReferralCode) {
    syncPartnerCodeCounters(matchedReferralCode.code);
  }

  const receivedMail = accountMailContent(newUser.preferred_language, "received", firstName || organizationName || "");
  await sendAccountEmail(newUser.email, receivedMail.subject, receivedMail.text);
  // Tell the team that a registration is waiting for validation.
  await sendAccountEmail(
    ADMIN_NOTIFY_EMAIL,
    "Art Connect Africa : nouvelle inscription à valider",
    `Une nouvelle inscription attend votre validation.\n\nNom : ${[firstName, lastName].filter(Boolean).join(" ") || organizationName || "(non renseigné)"}\nEmail : ${newUser.email}\nType de compte : ${newUser.account_type || newUser.role}\n\nValidez-la dans l'espace admin (demandes en attente).`
  );

  const token = jwt.sign({ id: userId, email: newUser.email, role: newUser.role }, SECRET_KEY, {
    algorithm: "HS256",
    expiresIn: "24h"
  });
  res.json({ token, user: sanitizeUser(newUser, "self") });
});

app.post("/api/auth/login", authLimiter, async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";

  if (!email || !password) {
    return res.status(400).json({ detail: "Email et mot de passe requis." });
  }

  const user = users.get(email);
  if (!user || typeof user.password !== "string" || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ detail: "Invalid credentials" });
  }

  const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, SECRET_KEY, {
    algorithm: "HS256",
    expiresIn: "24h"
  });
  res.json({ token, user: sanitizeUser(user, "self") });
});

app.post("/api/auth/partner-login", authLimiter, async (req, res) => {
  const rawCode = typeof req.body?.partner_code === "string" ? req.body.partner_code.trim() : "";
  if (!rawCode) {
    return res.status(400).json({ detail: "Partner code required" });
  }

  const codeUpper = rawCode.toUpperCase();
  const codeRec = Array.from(partnerCodes.values()).find((c) => c.code === codeUpper) || null;
  let matchedUser: any = codeRec ? findUserById(codeRec.organization_user_id) : null;

  if (!matchedUser) {
    for (const u of users.values()) {
      if (
        typeof u.partner_code === "string" &&
        u.partner_code.trim().toUpperCase() === codeUpper &&
        u.approval_status === "approved" &&
        (u.role === "partenaire" || u.role === "personne_morale" || u.account_type === "partner")
      ) {
        matchedUser = u;
        break;
      }
    }
  }

  if (!matchedUser || matchedUser.approval_status !== "approved") {
    return res.status(401).json({ detail: "Invalid partner code" });
  }

  if (codeRec) {
    if (codeRec.status === "suspended") {
      return res.status(403).json({ detail: "Ce code partenaire est suspendu par l'administration." });
    }
    if (codeRec.expires_at && Date.parse(codeRec.expires_at) < Date.now()) {
      return res.status(403).json({ detail: "Ce code partenaire a expiré." });
    }
  }

  const org = resolveEffectiveOrganizationAccount(matchedUser);
  if (org && (org.status === "suspended" || org.status === "expired")) {
    return res.status(403).json({ detail: "L'accès de cette organisation est suspendu ou expiré." });
  }

  const token = jwt.sign({ id: matchedUser.id, email: matchedUser.email, role: matchedUser.role }, SECRET_KEY, {
    algorithm: "HS256",
    expiresIn: "24h"
  });
  res.json({ token, user: sanitizeUser(matchedUser, "self") });
});

app.post("/api/auth/logout", (_req, res) => {
  res.json({ message: "Logged out" });
});

app.get("/api/auth/me", requireAuth, (req: any, res) => {
  res.json(sanitizeUser(req.user, "self"));
});

app.get("/api/gamification/me", requireAuth, (req: any, res) => {
  res.json(computeUserGamification(req.user));
});

app.put("/api/artists/me", requireAuth, requireApproved, writeLimiter, (req: any, res) => {
  const user = req.user;
  const body = req.body && typeof req.body === "object" ? req.body : {};

  if (body.phone !== undefined && (typeof body.phone !== "string" || !body.phone.trim() || body.phone.trim().length > 60)) {
    return res.status(400).json({ detail: "Le numéro de téléphone est obligatoire." });
  }
  if (body.address !== undefined && (typeof body.address !== "string" || !body.address.trim() || body.address.trim().length > 300)) {
    return res.status(400).json({ detail: "L'adresse est obligatoire." });
  }
  if (body.bio !== undefined && !isWithinWordLimit(body.bio, 200)) {
    return res.status(400).json({ detail: "La présentation ne peut pas dépasser 200 mots." });
  }

  let validatedWebsite = user.website;
  if (body.website !== undefined) {
    if (typeof body.website === "string" && body.website.trim()) {
      const safeWeb = sanitizeSafeHttpUrl(body.website.trim());
      if (!safeWeb) {
        return res.status(400).json({ detail: "URL du site web invalide (http:// ou https:// uniquement)." });
      }
      validatedWebsite = safeWeb;
    } else {
      validatedWebsite = "";
    }
  }

  let validatedRefEmail = user.reference_person_email ?? null;
  if (body.reference_person_email !== undefined) {
    if (body.reference_person_email === null || body.reference_person_email === "") {
      validatedRefEmail = null;
    } else if (typeof body.reference_person_email === "string") {
      const refClean = body.reference_person_email.trim().toLowerCase();
      if (!EMAIL_REGEX.test(refClean) || refClean.length > 254) {
        return res.status(400).json({ detail: "Email de la personne de référence invalide." });
      }
      validatedRefEmail = refClean;
    }
  }

  const nextDomain =
    body.domain !== undefined
      ? (typeof body.domain === "string" ? body.domain.trim() : user.domain)
      : (body.sector !== undefined && typeof body.sector === "string" ? body.sector.trim() : user.domain);
  const nextSector =
    body.sector !== undefined
      ? (typeof body.sector === "string" ? body.sector.trim() : user.sector)
      : (body.domain !== undefined && typeof body.domain === "string" ? body.domain.trim() : user.sector);
  const nextProfession =
    body.profession !== undefined
      ? (typeof body.profession === "string" ? body.profession.trim() : user.profession)
      : (body.metier !== undefined && typeof body.metier === "string" ? body.metier.trim() : user.profession);
  const nextMetier =
    body.metier !== undefined
      ? (typeof body.metier === "string" ? body.metier.trim() : user.metier)
      : (body.profession !== undefined && typeof body.profession === "string" ? body.profession.trim() : user.metier);

  const nextCountry = body.country !== undefined && typeof body.country === "string" ? body.country.trim().slice(0, 100) : user.country;

  const updatedUser = {
    ...user,
    first_name: body.first_name !== undefined && typeof body.first_name === "string" ? body.first_name.trim().slice(0, 100) : user.first_name,
    last_name: body.last_name !== undefined && typeof body.last_name === "string" ? body.last_name.trim().slice(0, 100) : user.last_name,
    organization_name: body.organization_name !== undefined && typeof body.organization_name === "string" ? body.organization_name.trim().slice(0, 160) : user.organization_name,
    company_name: body.company_name !== undefined && typeof body.company_name === "string" ? body.company_name.trim().slice(0, 160) : user.company_name,
    country: nextCountry,
    country_origin:
      body.country_origin !== undefined
        ? (typeof body.country_origin === "string" ? body.country_origin.trim().slice(0, 100) || null : null)
        : user.country_origin,
    diaspora_country:
      nextCountry === "Diaspora"
        ? (body.diaspora_country !== undefined && typeof body.diaspora_country === "string" ? body.diaspora_country.trim().slice(0, 100) : user.diaspora_country)
        : "",
    city: body.city !== undefined && typeof body.city === "string" ? body.city.trim().slice(0, 100) : user.city,
    subregion: body.subregion !== undefined && typeof body.subregion === "string" ? body.subregion.trim().slice(0, 100) : user.subregion,
    domain: nextDomain,
    sector: nextSector,
    profession: nextProfession,
    metier: nextMetier,
    bio: body.bio !== undefined && typeof body.bio === "string" ? body.bio.trim() : user.bio,
    additional_info:
      body.additional_info !== undefined && typeof body.additional_info === "string"
        ? body.additional_info.trim().slice(0, 2000)
        : user.additional_info,
    website: validatedWebsite,
    phone: body.phone !== undefined ? body.phone.trim() : user.phone,
    address: body.address !== undefined ? body.address.trim() : user.address,
    professional_type:
      body.professional_type !== undefined && typeof body.professional_type === "string"
        ? body.professional_type.trim().slice(0, 80)
        : user.professional_type,
    reference_person_name:
      body.reference_person_name !== undefined
        ? (typeof body.reference_person_name === "string" ? body.reference_person_name.trim().slice(0, 120) || null : null)
        : user.reference_person_name,
    reference_person_email: validatedRefEmail
  };

  if (updatedUser.role === "personne_morale" || updatedUser.role === "partenaire") {
    updatedUser.reference_person_name = null;
    updatedUser.reference_person_email = null;
  }
  if (updatedUser.role === "personne_morale") {
    updatedUser.country_origin = null;
  }

  users.set(user.email, updatedUser);
  if (updatedUser.referral_partner_code) {
    syncPartnerCodeCounters(updatedUser.referral_partner_code);
  }
  res.json(sanitizeUser(updatedUser, "self"));
});

app.post(
  "/api/artists/me/avatar",
  requireAuth,
  requireApproved,
  requireActiveIndividualSubscription,
  uploadLimiter,
  uploadAvatar.single("file"),
  async (req: any, res) => {
    const user = req.user;
    if (!req.file) {
      return res.status(400).json({ detail: "Aucun fichier image fourni." });
    }

    await withUserUploadLock(user.id, async () => {
      const validationError = validateAndHandleUploadedFile(req.file, "image");
      if (validationError) {
        return res.status(validationError.status).json({
          detail: validationError.detail,
          code: validationError.code
        });
      }

      const compressed = await compressUploadedImageSafe(req.file, "avatar");

      const finalized = finalizeUploadedUserFile(user, req.file, "image", {
        isPrivate: false,
        sourceSha256: compressed.sourceSha256,
        compression: compressed.report
      });
      if (finalized.error || !finalized.record) {
        return res.status(finalized.error?.status || 400).json({
          detail: finalized.error?.detail || "Erreur d'enregistrement du fichier.",
          code: finalized.error?.code
        });
      }
      if (finalized.record.is_private) {
        removeUploadedFileSafe(req.file.path);
        return res.status(403).json({ detail: "Ce fichier est privé et ne peut pas être défini comme avatar public." });
      }

      const previousAvatar = user.avatar;
      const newAvatarUrl = finalized.record.url;
      user.avatar = newAvatarUrl;
      users.set(user.email, user);

      if (previousAvatar && previousAvatar !== newAvatarUrl) {
        deleteUploadedLocalFileIfUnused(previousAvatar);
      }

      return res.json({
        ...sanitizeUser(user, "self"),
        compression: finalized.compression || compressed.report
      });
    });
  }
);

// Mock Statistics
interface GranularRow {
  countryFr: string;
  countryEn: string;
  city: string;
  domain: string;
  sector: string;
  gender: "women" | "men";
  artist_count: number;
  professional_count: number;
  media_count: number;
  visitor_views_count: number;
  visitor_messages_count: number;
}

// Statistics are built from real member accounts on every request (no demo figures).
const isStatsMember = (u: any): boolean =>
  u.approval_status === "approved" &&
  u.account_type !== "visitor" && u.role !== "visitor" &&
  u.account_type !== "admin" && u.role !== "admin";

function statsGender(raw: unknown): "women" | "men" | null {
  const g = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (["women", "woman", "female", "femme", "femmes", "f"].includes(g)) return "women";
  if (["men", "man", "male", "homme", "hommes", "m"].includes(g)) return "men";
  return null;
}

function getMasterRows(): GranularRow[] {
  const byKey = new Map<string, GranularRow>();
  for (const u of Array.from(users.values()) as any[]) {
    if (!isStatsMember(u)) continue;
    const gender = statsGender(u.gender);
    if (!gender) continue;
    const rawCountry = typeof u.country === "string" ? u.country.trim() : "";
    const cObj = AFRICAN_COUNTRIES.find((c: any) =>
      normalizeSearchStr(c.name) === normalizeSearchStr(rawCountry) ||
      normalizeSearchStr(c.name_fr) === normalizeSearchStr(rawCountry) ||
      (c.aliases && c.aliases.some((a: string) => normalizeSearchStr(a) === normalizeSearchStr(rawCountry)))
    );
    const countryFr = cObj?.name_fr || rawCountry;
    const countryEn = cObj?.name || rawCountry;
    const city = typeof u.city === "string" ? u.city.trim() : "";
    const domain = String(u.domain_fr || u.domain || "").trim();
    const sector = String(u.sector || "").trim();
    const key = [countryFr, city, domain, sector, gender].map(normalizeSearchStr).join("|");
    let row = byKey.get(key);
    if (!row) {
      row = {
        countryFr, countryEn, city, domain, sector, gender,
        artist_count: 0, professional_count: 0, media_count: 0,
        visitor_views_count: 0, visitor_messages_count: 0
      };
      byKey.set(key, row);
    }
    const tag = u.profile_tag || "artist";
    if (tag === "professional") row.professional_count++;
    else if (tag === "media") row.media_count++;
    else row.artist_count++;
  }
  return Array.from(byKey.values());
}

function normalizeStatFilterStr(s?: string): string {
  return s ? s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() : "";
}

function countryMatchesFilter(userCountry?: string, filterCountry?: string): boolean {
  if (!filterCountry || filterCountry === "all") return true;
  const nu = normalizeStatFilterStr(userCountry);
  const nf = normalizeStatFilterStr(filterCountry);
  if (!nu) return false;
  if (nu === nf) return true;
  const matchedObj = AFRICAN_COUNTRIES.find(
    (c) =>
      normalizeStatFilterStr(c.name) === nf ||
      normalizeStatFilterStr(c.name_fr) === nf ||
      (c.aliases || []).some((a) => normalizeStatFilterStr(a) === nf)
  );
  if (!matchedObj) return false;
  return (
    nu === normalizeStatFilterStr(matchedObj.name) ||
    nu === normalizeStatFilterStr(matchedObj.name_fr) ||
    (matchedObj.aliases || []).some((a) => normalizeStatFilterStr(a) === nu)
  );
}

function genderMatchesFilter(userGender?: string, filterGender?: string): boolean {
  if (!filterGender || filterGender === "all") return true;
  const ng = normalizeStatFilterStr(filterGender);
  const ug = normalizeStatFilterStr(userGender);
  if (ng === "female" || ng === "women" || ng === "femme") {
    return ug === "female" || ug === "women" || ug === "femme";
  }
  if (ng === "male" || ng === "men" || ng === "homme") {
    return ug === "male" || ug === "men" || ug === "homme";
  }
  return ug === ng;
}

interface FinancialFilterOpts {
  country?: string;
  city?: string;
  domain?: string;
  sector?: string;
  gender?: string;
  profile_tag?: string;
  income_bracket?: string;
  turnover_bracket?: string;
  age_bracket?: string;
}

function computeFinancialBracketsStats(filters: FinancialFilterOpts = {}) {
  const {
    country,
    city,
    domain,
    sector,
    gender,
    profile_tag,
    income_bracket,
    turnover_bracket,
    age_bracket
  } = filters;

  const approvedMembers = Array.from(users.values()).filter(
    (u: any) =>
      u &&
      u.approval_status === "approved" &&
      u.role !== "admin" &&
      u.role !== "visitor" &&
      u.account_type !== "visitor"
  );

  const matchesCommonFilters = (u: any, isOrg: boolean) => {
    if (!countryMatchesFilter(u.country, country)) return false;
    if (city && city !== "all" && normalizeStatFilterStr(u.city) !== normalizeStatFilterStr(city)) return false;
    if (domain && domain !== "all") {
      const nd = normalizeStatFilterStr(domain);
      if (normalizeStatFilterStr(u.domain) !== nd && normalizeStatFilterStr(u.sector) !== nd) return false;
    }
    if (sector && sector !== "all") {
      const ns = normalizeStatFilterStr(sector);
      if (
        normalizeStatFilterStr(u.sector) !== ns &&
        normalizeStatFilterStr(u.domain) !== ns &&
        normalizeStatFilterStr(u.profession) !== ns &&
        normalizeStatFilterStr(u.metier) !== ns
      ) {
        return false;
      }
    }
    if (!isOrg && !genderMatchesFilter(u.gender, gender)) return false;
    if (profile_tag && profile_tag !== "all") {
      if ((u.profile_tag || "artist") !== profile_tag) return false;
    }
    return true;
  };

  const incomeMap = new Map<
    string,
    { artists_count: number; professionals_count: number; media_count: number; total_count: number }
  >();
  for (const b of INCOME_BRACKETS) {
    incomeMap.set(b.id, { artists_count: 0, professionals_count: 0, media_count: 0, total_count: 0 });
  }

  const ageMap = new Map<
    string,
    { artists_count: number; professionals_count: number; media_count: number; total_count: number }
  >();
  for (const b of AGE_BRACKETS) {
    ageMap.set(b.id, { artists_count: 0, professionals_count: 0, media_count: 0, total_count: 0 });
  }

  const turnoverMap = new Map<
    string,
    { entreprise_count: number; association_count: number; ong_count: number; media_count: number; other_count: number; total_count: number }
  >();
  for (const b of TURNOVER_BRACKETS) {
    turnoverMap.set(b.id, {
      entreprise_count: 0,
      association_count: 0,
      ong_count: 0,
      media_count: 0,
      other_count: 0,
      total_count: 0
    });
  }

  let ppTotal = 0;
  let ppArtists = 0;
  let ppProfessionals = 0;
  let ppMedia = 0;

  let ageTotal = 0;
  let ageArtists = 0;
  let ageProfessionals = 0;
  let ageMedia = 0;

  let pmTotal = 0;
  let pmEntreprise = 0;
  let pmAssociation = 0;
  let pmOng = 0;
  let pmMedia = 0;

  for (const u of approvedMembers) {
    const isPhysique = u.role === "personne_physique" || u.role === "artist";
    const isMorale = u.role === "personne_morale" || u.role === "partenaire";

    if (isPhysique) {
      if (!matchesCommonFilters(u, false)) continue;
      if (age_bracket && age_bracket !== "all" && u.age_bracket !== age_bracket) continue;
      const tag = u.profile_tag || "artist";

      if (u.age_bracket && ageMap.has(u.age_bracket)) {
        if (!income_bracket || income_bracket === "all" || u.income_bracket === income_bracket) {
          const ageBucket = ageMap.get(u.age_bracket)!;
          if (tag === "professional") {
            ageBucket.professionals_count += 1;
            ageProfessionals += 1;
          } else if (tag === "media") {
            ageBucket.media_count += 1;
            ageMedia += 1;
          } else {
            ageBucket.artists_count += 1;
            ageArtists += 1;
          }
          ageBucket.total_count += 1;
          ageTotal += 1;
        }
      }

      if (u.income_bracket && incomeMap.has(u.income_bracket)) {
        if (!income_bracket || income_bracket === "all" || u.income_bracket === income_bracket) {
          const bucket = incomeMap.get(u.income_bracket)!;
          if (tag === "professional") {
            bucket.professionals_count += 1;
            ppProfessionals += 1;
          } else if (tag === "media") {
            bucket.media_count += 1;
            ppMedia += 1;
          } else {
            bucket.artists_count += 1;
            ppArtists += 1;
          }
          bucket.total_count += 1;
          ppTotal += 1;
        }
      }
    } else if (isMorale && u.turnover_bracket && turnoverMap.has(u.turnover_bracket)) {
      if (!matchesCommonFilters(u, true)) continue;
      if (turnover_bracket && turnover_bracket !== "all" && u.turnover_bracket !== turnover_bracket) continue;
      const bucket = turnoverMap.get(u.turnover_bracket)!;
      if (u.profile_tag === "media") {
        bucket.media_count += 1;
        pmMedia += 1;
      } else if (u.professional_type === "Association") {
        bucket.association_count += 1;
        pmAssociation += 1;
      } else if (u.professional_type === "ONG") {
        bucket.ong_count += 1;
        pmOng += 1;
      } else if (u.professional_type === "Entreprise" || !u.professional_type) {
        bucket.entreprise_count += 1;
        pmEntreprise += 1;
      } else {
        bucket.other_count += 1;
      }
      bucket.total_count += 1;
      pmTotal += 1;
    }
  }

  const by_income_bracket = INCOME_BRACKETS.map((b) => {
    const counts = incomeMap.get(b.id)!;
    return {
      bracket_id: b.id,
      label_fr: b.label_fr,
      label_en: b.label_en,
      short_fr: b.short_fr,
      short_en: b.short_en,
      order: b.order,
      ...counts,
      percentage: ppTotal > 0 ? Math.round((counts.total_count / ppTotal) * 100) : 0
    };
  });

  const by_age_bracket = AGE_BRACKETS.map((b) => {
    const counts = ageMap.get(b.id)!;
    return {
      bracket_id: b.id,
      label_fr: b.label_fr,
      label_en: b.label_en,
      short_fr: b.short_fr,
      short_en: b.short_en,
      order: b.order,
      ...counts,
      percentage: ageTotal > 0 ? Math.round((counts.total_count / ageTotal) * 100) : 0
    };
  });

  const by_turnover_bracket = TURNOVER_BRACKETS.map((b) => {
    const counts = turnoverMap.get(b.id)!;
    return {
      bracket_id: b.id,
      label_fr: b.label_fr,
      label_en: b.label_en,
      short_fr: b.short_fr,
      short_en: b.short_en,
      order: b.order,
      ...counts,
      percentage: pmTotal > 0 ? Math.round((counts.total_count / pmTotal) * 100) : 0
    };
  });

  const dominantIncome = [...by_income_bracket].sort((a, b) => b.total_count - a.total_count)[0] || null;
  const dominantTurnover = [...by_turnover_bracket].sort((a, b) => b.total_count - a.total_count)[0] || null;
  const dominantAge = [...by_age_bracket].sort((a, b) => b.total_count - a.total_count)[0] || null;

  return {
    by_income_bracket,
    by_turnover_bracket,
    by_age_bracket,
    age_summary: {
      brackets_only: true,
      never_shown_on_profiles: true,
      entity_type: "personne_physique",
      label_fr: "Personnes physiques (Artistes, Professionnels, Médias)",
      label_en: "Individuals (Artists, Professionals, Media)",
      total_respondents: ageTotal,
      artists_count: ageArtists,
      professionals_count: ageProfessionals,
      media_count: ageMedia,
      dominant_bracket: dominantAge && dominantAge.total_count > 0
        ? {
            bracket_id: dominantAge.bracket_id,
            label_fr: dominantAge.label_fr,
            label_en: dominantAge.label_en,
            percentage: dominantAge.percentage,
            count: dominantAge.total_count
          }
        : null
    },
    financial_summary: {
      brackets_only: true,
      never_shown_on_profiles: true,
      personnes_physiques: {
        entity_type: "personne_physique",
        label_fr: "Personnes physiques (Artistes, Professionnels, Médias)",
        label_en: "Individuals (Artists, Professionals, Media)",
        metric_fr: "Tranches de revenus annuels",
        metric_en: "Annual income brackets",
        total_respondents: ppTotal,
        artists_count: ppArtists,
        professionals_count: ppProfessionals,
        media_count: ppMedia,
        dominant_bracket: dominantIncome && dominantIncome.total_count > 0
          ? {
              bracket_id: dominantIncome.bracket_id,
              label_fr: dominantIncome.label_fr,
              label_en: dominantIncome.label_en,
              percentage: dominantIncome.percentage,
              count: dominantIncome.total_count
            }
          : null
      },
      personnes_morales: {
        entity_type: "personne_morale",
        label_fr: "Personnes morales (Entreprises, Associations, ONG, Médias)",
        label_en: "Legal Entities (Companies, Associations, NGOs, Media)",
        metric_fr: "Tranches de chiffre d'affaires annuel",
        metric_en: "Annual turnover brackets",
        total_respondents: pmTotal,
        entreprise_count: pmEntreprise,
        association_count: pmAssociation,
        ong_count: pmOng,
        media_count: pmMedia,
        dominant_bracket: dominantTurnover && dominantTurnover.total_count > 0
          ? {
              bracket_id: dominantTurnover.bracket_id,
              label_fr: dominantTurnover.label_fr,
              label_en: dominantTurnover.label_en,
              percentage: dominantTurnover.percentage,
              count: dominantTurnover.total_count
            }
          : null
      }
    }
  };
}

app.get("/api/statistics/overview", (req, res) => {
  let totalArtists = 0;
  let totalPros = 0;
  let totalMedia = 0;
  const countriesSet = new Set<string>();

  getMasterRows().forEach(r => {
    totalArtists += r.artist_count;
    totalPros += r.professional_count;
    totalMedia += r.media_count;
    countriesSet.add(r.countryFr);
  });
  // Members whose gender is not recorded are not in the gender rows: count them too.
  Array.from(users.values()).forEach((u: any) => {
    if (isStatsMember(u) && !statsGender(u.gender)) {
      const tag = u.profile_tag || "artist";
      if (tag === "professional") totalPros += 1;
      else if (tag === "media") totalMedia += 1;
      else totalArtists += 1;
    }
  });

  const totalOrganizations = Array.from(users.values()).filter((u) => isOrganizationUser(u)).length;
  const financialStats = computeFinancialBracketsStats({});
  const ageGroupsSummary = Object.fromEntries(
    financialStats.by_age_bracket.map((b) => [b.label_fr, `${b.percentage}%`])
  );

  // Artistic sectors in use: distinct sectors (or domains) declared by approved members.
  const activeSectors = new Set<string>();
  Array.from(users.values()).forEach((u: any) => {
    if (!isStatsMember(u)) return;
    const sector = String(u.sector || u.domain_fr || u.domain || "").trim().toLowerCase();
    if (sector) activeSectors.add(sector);
  });

  res.json({
    active_sectors: activeSectors.size,
    total_projects: projects.size,
    total_artists: totalArtists,
    total_professionals: totalPros,
    total_media: totalMedia,
    total_organizations: totalOrganizations,
    active_countries: countriesSet.size,
    total_sectors: GLOBAL_ARTISTIC_CATALOG.length,
    total_collaborations: 0,
    total_intra_african_projects: projects.size,
    total_posts: posts.size,
    anonymized: true,
    age_groups: ageGroupsSummary,
    by_age_bracket: financialStats.by_age_bracket,
    age_summary: financialStats.age_summary,
    by_income_bracket: financialStats.by_income_bracket,
    by_turnover_bracket: financialStats.by_turnover_bracket,
    financial_summary: financialStats.financial_summary
  });
});

app.get("/api/statistics/campaigns", requireAuth, requireApproved, requireOrganizationStatsAccess("registrations"), (req: any, res) => {
  const user = req.user;
  const org = req.organizationAccount || resolveEffectiveOrganizationAccount(user);
  const period = typeof req.query.period === "string" ? req.query.period.trim().toLowerCase() : "month";
  const requestedOrgId = user.role === "admin" && typeof req.query.org_id === "string" ? req.query.org_id.trim() : user.id;

  const orgCodes = user.role === "admin" && !req.query.org_id
    ? Array.from(partnerCodes.values())
    : getPartnerCodesForOrg(requestedOrgId);

  const codeSet = new Set(orgCodes.map((c) => c.code));
  const byPeriodMap = new Map<string, { period: string; signups: number; completed_profiles: number; by_role: { artist: number; professional: number; organization: number } }>();

  const formatPeriodKey = (isoDate?: string): string => {
    const d = isoDate ? new Date(isoDate) : new Date();
    const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
    const year = safeDate.getUTCFullYear();
    const month = safeDate.getUTCMonth() + 1;
    if (period === "year") return `${year}`;
    if (period === "quarter") return `${year}-T${Math.ceil(month / 3)}`;
    if (period === "semester") return `${year}-S${month <= 6 ? 1 : 2}`;
    return `${year}-${String(month).padStart(2, "0")}`;
  };

  for (const c of orgCodes) {
    syncPartnerCodeCounters(c.code);
  }

  let totalSignups = 0;
  let totalCompleted = 0;

  for (const u of users.values()) {
    if (!u.referral_partner_code) continue;
    if (user.role !== "admin" || req.query.org_id) {
      if (!codeSet.has(u.referral_partner_code)) continue;
    }
    totalSignups += 1;
    const completed = isProfileCompleted(u);
    if (completed) totalCompleted += 1;
    const key = formatPeriodKey(u.created_at);
    const bucket = byPeriodMap.get(key) || {
      period: key,
      signups: 0,
      completed_profiles: 0,
      by_role: { artist: 0, professional: 0, organization: 0 }
    };
    bucket.signups += 1;
    if (completed) bucket.completed_profiles += 1;
    if (u.profile_tag === "professional") bucket.by_role.professional += 1;
    else if (u.role === "personne_morale") bucket.by_role.organization += 1;
    else bucket.by_role.artist += 1;
    byPeriodMap.set(key, bucket);
  }

  const by_period = Array.from(byPeriodMap.values()).sort((a, b) => a.period.localeCompare(b.period));
  const codesSummary = orgCodes.map((c) => ({
    id: c.id,
    code: c.code,
    label: c.label,
    campaign_name: c.campaign_name,
    status: c.status,
    target_country: c.target_country,
    signups_count: c.signups_count,
    completed_profiles_count: c.completed_profiles_count,
    completion_rate: c.signups_count > 0 ? Math.round((c.completed_profiles_count / c.signups_count) * 100) : 0,
    max_uses: c.max_uses,
    expires_at: c.expires_at
  }));

  res.json({
    anonymized: true,
    privacy_notice: "Données strictement agrégées et anonymisées : aucune coordonnée, âge précis, revenu individuel ou identité personnelle n'est exposé.",
    organization_tier: org?.tier || "admin",
    period_granularity: period,
    totals: {
      active_codes: codesSummary.filter((c) => c.status === "active").length,
      total_codes: codesSummary.length,
      signups_count: totalSignups,
      completed_profiles_count: totalCompleted,
      completion_rate: totalSignups > 0 ? Math.round((totalCompleted / totalSignups) * 100) : 0
    },
    by_period,
    campaigns: codesSummary
  });
});

app.get(["/api/statistics/explorer", "/api/statistics/v2/explorer"], requireAuth, requireApproved, requireOnboardingUnlocked, requireInstitutionStatsAccess, (req, res) => {
  const queryCountry = (req.query as Record<string, string>).country;
  const country = getEffectiveCountry(req, queryCountry);
  const { city, sector, domain, gender, profile_tag, income_bracket, turnover_bracket, age_bracket } = req.query as Record<string, string>;

  const norm = (s?: string) => s ? s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() : "";

  let filtered = getMasterRows();

  if (country && country !== 'all') {
    const nc = norm(country);
    filtered = filtered.filter(r => norm(r.countryFr) === nc || norm(r.countryEn) === nc);
  }

  if (city && city !== 'all') {
    const nci = norm(city);
    filtered = filtered.filter(r => norm(r.city) === nci);
  }

  if (domain && domain !== 'all') {
    const nd = norm(domain);
    filtered = filtered.filter(r => norm(r.domain) === nd);
  }

  if (sector && sector !== 'all') {
    const ns = norm(sector);
    filtered = filtered.filter(r => norm(r.sector) === ns);
  }

  if (gender && gender !== 'all') {
    const ng = norm(gender);
    if (ng === 'female' || ng === 'women' || ng === 'femme') {
      filtered = filtered.filter(r => r.gender === 'women');
    } else if (ng === 'male' || ng === 'men' || ng === 'homme') {
      filtered = filtered.filter(r => r.gender === 'men');
    }
  }

  let totalArtists = 0;
  let totalPros = 0;
  let totalMedia = 0;

  filtered.forEach(r => {
    totalArtists += r.artist_count;
    totalPros += r.professional_count;
    totalMedia += r.media_count;
  });

  let effectiveArtists = totalArtists;
  let effectivePros = totalPros;
  let effectiveMedia = totalMedia;

  if (profile_tag === 'artist') {
    effectivePros = 0;
    effectiveMedia = 0;
  } else if (profile_tag === 'professional') {
    effectiveArtists = 0;
    effectiveMedia = 0;
  } else if (profile_tag === 'media') {
    effectiveArtists = 0;
    effectivePros = 0;
  }

  const totalUsers = effectiveArtists + effectivePros + effectiveMedia;

  let womenCount = 0;
  let menCount = 0;

  filtered.forEach(r => {
    let rowUserCount = 0;
    if (profile_tag === 'artist') rowUserCount = r.artist_count;
    else if (profile_tag === 'professional') rowUserCount = r.professional_count;
    else if (profile_tag === 'media') rowUserCount = r.media_count;
    else rowUserCount = r.artist_count + r.professional_count + r.media_count;

    if (r.gender === 'women') womenCount += rowUserCount;
    else menCount += rowUserCount;
  });

  const countriesSet = new Set<string>();
  const citiesSet = new Set<string>();
  const domainsSet = new Set<string>();
  const sectorsSet = new Set<string>();

  const countryCounts: Record<string, number> = {};
  const cityCounts: Record<string, number> = {};
  const domainCounts: Record<string, number> = {};
  const sectorCounts: Record<string, number> = {};

  filtered.forEach(r => {
    let c = 0;
    if (profile_tag === 'artist') c = r.artist_count;
    else if (profile_tag === 'professional') c = r.professional_count;
    else if (profile_tag === 'media') c = r.media_count;
    else c = r.artist_count + r.professional_count + r.media_count;

    if (c > 0) {
      countriesSet.add(r.countryFr);
      citiesSet.add(r.city);
      domainsSet.add(r.domain);
      sectorsSet.add(r.sector);

      countryCounts[r.countryFr] = (countryCounts[r.countryFr] || 0) + c;
      cityCounts[r.city] = (cityCounts[r.city] || 0) + c;
      domainCounts[r.domain] = (domainCounts[r.domain] || 0) + c;
      sectorCounts[r.sector] = (sectorCounts[r.sector] || 0) + c;
    }
  });

  const topCountries = Object.entries(countryCounts)
    .map(([name, count]) => ({ name, users_count: count, count }))
    .sort((a, b) => b.count - a.count);

  const topCities = Object.entries(cityCounts)
    .map(([name, count]) => ({ name, users_count: count, count }))
    .sort((a, b) => b.count - a.count);

  const topDomains = Object.entries(domainCounts)
    .map(([name, count]) => ({ name, users_count: count, count }))
    .sort((a, b) => b.count - a.count);

  const topSectors = Object.entries(sectorCounts)
    .map(([name, count]) => ({ name, users_count: count, count }))
    .sort((a, b) => b.count - a.count);

  const financialStats = computeFinancialBracketsStats({
    country,
    city,
    sector,
    domain,
    gender,
    profile_tag,
    income_bracket,
    turnover_bracket,
    age_bracket
  });

  res.json({
    kpis: {
      total_users: totalUsers,
      countries_count: countriesSet.size,
      cities_count: citiesSet.size,
      sectors_count: sectorsSet.size,
      domains_count: domainsSet.size,
      personnes_physiques_count: financialStats.financial_summary.personnes_physiques.total_respondents,
      personnes_morales_count: financialStats.financial_summary.personnes_morales.total_respondents
    },
    by_gender: {
      Female: womenCount,
      Male: menCount,
      women: womenCount,
      men: menCount
    },
    by_profile_tag: {
      artist: effectiveArtists,
      professional: effectivePros,
      media: effectiveMedia
    },
    by_age_bracket: financialStats.by_age_bracket,
    age_summary: financialStats.age_summary,
    by_income_bracket: financialStats.by_income_bracket,
    by_turnover_bracket: financialStats.by_turnover_bracket,
    financial_summary: financialStats.financial_summary,
    top: {
      countries: topCountries,
      cities: topCities,
      domains: topDomains,
      sectors: topSectors
    },
    scope: {
      country: country !== 'all' ? country : undefined,
      city: city !== 'all' ? city : undefined,
      sector: sector !== 'all' ? sector : undefined,
      domain: domain !== 'all' ? domain : undefined,
      gender: gender !== 'all' ? gender : undefined,
      profile_tag: profile_tag !== 'all' ? profile_tag : undefined,
      income_bracket: income_bracket && income_bracket !== 'all' ? income_bracket : undefined,
      turnover_bracket: turnover_bracket && turnover_bracket !== 'all' ? turnover_bracket : undefined,
      age_bracket: age_bracket && age_bracket !== 'all' ? age_bracket : undefined
    }
  });
});

app.get("/api/statistics/v2/countries-list", requireAuth, requireApproved, requireInstitutionStatsAccess, (req, res) => {
  const countryCounts: Record<string, number> = {};
  getMasterRows().forEach(r => {
    const cnt = r.artist_count + r.professional_count + r.media_count;
    countryCounts[r.countryFr] = (countryCounts[r.countryFr] || 0) + cnt;
  });

  const countries = Object.entries(countryCounts).map(([name, users_count]) => ({
    name,
    users_count,
    count: users_count
  }));

  res.json({ countries });
});

const CITIES_BY_COUNTRY_MAP: Record<string, string[]> = {
  "Algeria": ["Alger", "Oran", "Constantine", "Annaba"],
  "Algérie": ["Alger", "Oran", "Constantine", "Annaba"],
  "Egypt": ["Le Caire", "Alexandrie", "Gizeh", "Louxor"],
  "Égypte": ["Le Caire", "Alexandrie", "Gizeh", "Louxor"],
  "Libya": ["Tripoli", "Benghazi", "Misrata"],
  "Libye": ["Tripoli", "Benghazi", "Misrata"],
  "Morocco": ["Casablanca", "Rabat", "Marrakech", "Fès", "Tanger", "Agadir"],
  "Maroc": ["Casablanca", "Rabat", "Marrakech", "Fès", "Tanger", "Agadir"],
  "Mauritania": ["Nouakchott", "Nouadhibou"],
  "Mauritanie": ["Nouakchott", "Nouadhibou"],
  "Tunisia": ["Tunis", "Sfax", "Sousse"],
  "Tunisie": ["Tunis", "Sfax", "Sousse"],
  "Nigeria": ["Lagos", "Abuja", "Kano", "Ibadan"],
  "Nigéria": ["Lagos", "Abuja", "Kano", "Ibadan"],
  "Senegal": ["Dakar", "Saint-Louis", "Touba", "Thiès"],
  "Sénégal": ["Dakar", "Saint-Louis", "Touba", "Thiès"],
  "Cameroon": ["Douala", "Yaoundé", "Garoua", "Bafoussam"],
  "Cameroun": ["Douala", "Yaoundé", "Garoua", "Bafoussam"],
  "DRC": ["Kinshasa", "Lubumbashi", "Goma"],
  "RDC": ["Kinshasa", "Lubumbashi", "Goma"],
  "Kenya": ["Nairobi", "Mombasa", "Kisumu"],
  "Ethiopia": ["Addis-Abeba", "Dire Dawa"],
  "Éthiopie": ["Addis-Abeba", "Dire Dawa"],
  "South Africa": ["Le Cap", "Johannesbourg", "Durban", "Pretoria"],
  "Afrique du Sud": ["Le Cap", "Johannesbourg", "Durban", "Pretoria"],
  "Angola": ["Luanda", "Huambo", "Lobito"],
  "Côte d'Ivoire": ["Abidjan", "Yamoussoukro", "Bouaké", "San-Pédro"]
};

app.get("/api/statistics/v2/filters/cities", requireAuth, requireApproved, requireInstitutionStatsAccess, (req, res) => {
  const country = getEffectiveCountry(req, (req.query as { country?: string }).country);
  const norm = (s?: string) => s ? s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() : "";

  let rows = getMasterRows();
  if (country && country !== 'all') {
    const nc = norm(country);
    rows = rows.filter(r => norm(r.countryFr) === nc || norm(r.countryEn) === nc);
  }

  const cityCounts: Record<string, number> = {};
  rows.forEach(r => {
    const cnt = r.artist_count + r.professional_count + r.media_count;
    cityCounts[r.city] = (cityCounts[r.city] || 0) + cnt;
  });

  const cities = Object.entries(cityCounts).map(([name, users_count]) => ({
    name,
    users_count,
    count: users_count
  }));

  res.json({ cities });
});

app.get("/api/statistics/v2/filters/domains", requireAuth, requireApproved, requireInstitutionStatsAccess, (req, res) => {
  const country = getEffectiveCountry(req, (req.query as Record<string, string>).country);
  const { city, profile_tag } = req.query as Record<string, string>;
  const norm = (s?: string) => s ? s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() : "";

  let rows = getMasterRows();
  if (country && country !== 'all') {
    const nc = norm(country);
    rows = rows.filter(r => norm(r.countryFr) === nc || norm(r.countryEn) === nc);
  }
  if (city && city !== 'all') {
    const nci = norm(city);
    rows = rows.filter(r => norm(r.city) === nci);
  }

  const domainCounts: Record<string, number> = {};
  rows.forEach(r => {
    let cnt = r.artist_count + r.professional_count + r.media_count;
    if (profile_tag === 'artist') cnt = r.artist_count;
    else if (profile_tag === 'professional') cnt = r.professional_count;
    else if (profile_tag === 'media') cnt = r.media_count;

    domainCounts[r.domain] = (domainCounts[r.domain] || 0) + cnt;
  });

  const domains = Object.entries(domainCounts).map(([name, users_count]) => ({
    name,
    users_count,
    count: users_count
  }));

  res.json({ domains });
});

app.get("/api/statistics/v2/filters/sectors", requireAuth, requireApproved, requireInstitutionStatsAccess, (req, res) => {
  const country = getEffectiveCountry(req, (req.query as Record<string, string>).country);
  const { city, domain, profile_tag } = req.query as Record<string, string>;
  const norm = (s?: string) => s ? s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() : "";

  let rows = getMasterRows();
  if (country && country !== 'all') {
    const nc = norm(country);
    rows = rows.filter(r => norm(r.countryFr) === nc || norm(r.countryEn) === nc);
  }
  if (city && city !== 'all') {
    const nci = norm(city);
    rows = rows.filter(r => norm(r.city) === nci);
  }
  if (domain && domain !== 'all') {
    const nd = norm(domain);
    rows = rows.filter(r => norm(r.domain) === nd);
  }

  const sectorCounts: Record<string, number> = {};
  rows.forEach(r => {
    let cnt = r.artist_count + r.professional_count + r.media_count;
    if (profile_tag === 'artist') cnt = r.artist_count;
    else if (profile_tag === 'professional') cnt = r.professional_count;
    else if (profile_tag === 'media') cnt = r.media_count;

    sectorCounts[r.sector] = (sectorCounts[r.sector] || 0) + cnt;
  });

  const sectors = Object.entries(sectorCounts).map(([name, users_count]) => ({
    name,
    users_count,
    count: users_count
  }));

  res.json({ sectors });
});


app.get("/api/statistics/detailed", requireAuth, requireApproved, requireInstitutionStatsAccess, (req, res) => {
  const { sector, profile_tag, country: requestedCountry } = req.query as { sector?: string; profile_tag?: string; country?: string };
  const country = getEffectiveCountry(req, requestedCountry);

  const norm = (s?: string) => s ? s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() : "";

  let filtered = getMasterRows();

  if (country && country !== 'all') {
    const nc = norm(country);
    filtered = filtered.filter(r => norm(r.countryFr) === nc || norm(r.countryEn) === nc);
  }

  if (sector && sector !== 'all') {
    const ns = norm(sector);
    filtered = filtered.filter(r => norm(r.sector) === ns || norm(r.domain) === ns);
  }

  let totalWomen = 0;
  let totalMen = 0;

  filtered.forEach(r => {
    let cnt = r.artist_count + r.professional_count + r.media_count;
    if (profile_tag === 'artist') cnt = r.artist_count;
    else if (profile_tag === 'professional') cnt = r.professional_count;
    else if (profile_tag === 'media') cnt = r.media_count;

    if (r.gender === 'women') totalWomen += cnt;
    else totalMen += cnt;
  });

  const by_gender = {
    women: totalWomen,
    men: totalMen,
    Female: totalWomen,
    Male: totalMen
  };

  const domainTotals: Record<string, number> = {};
  filtered.forEach(r => {
    let cnt = r.artist_count + r.professional_count + r.media_count;
    if (profile_tag === 'artist') cnt = r.artist_count;
    else if (profile_tag === 'professional') cnt = r.professional_count;
    else if (profile_tag === 'media') cnt = r.media_count;

    domainTotals[r.domain] = (domainTotals[r.domain] || 0) + cnt;
  });

  const by_sector = Object.entries(domainTotals).map(([domain, cnt]) => ({
    subject: domain,
    name: domain,
    A: cnt,
    count: cnt,
    users_count: cnt,
    fullMark: 400
  }));

  const domainGenderMap: Record<string, { women: number, men: number }> = {};
  filtered.forEach(r => {
    if (!domainGenderMap[r.domain]) domainGenderMap[r.domain] = { women: 0, men: 0 };
    let cnt = r.artist_count + r.professional_count + r.media_count;
    if (profile_tag === 'artist') cnt = r.artist_count;
    else if (profile_tag === 'professional') cnt = r.professional_count;
    else if (profile_tag === 'media') cnt = r.media_count;

    if (r.gender === 'women') domainGenderMap[r.domain].women += cnt;
    else domainGenderMap[r.domain].men += cnt;
  });

  const by_gender_domain = Object.entries(domainGenderMap).map(([domain, g]) => ({
    domain,
    women: g.women,
    men: g.men
  }));

  const by_country_gender_domain = filtered.map(r => ({
    country: r.countryFr,
    city: r.city,
    gender: r.gender,
    domain: r.domain,
    sector: r.sector,
    artist_count: r.artist_count,
    professional_count: r.professional_count,
    media_count: r.media_count,
    visitor_views_count: r.visitor_views_count,
    visitor_messages_count: r.visitor_messages_count,
    engagement_score: r.visitor_views_count + r.visitor_messages_count * 3
  }));

  const total_visitor_views = filtered.reduce((acc, curr) => acc + curr.visitor_views_count, 0);
  const total_visitor_messages = filtered.reduce((acc, curr) => acc + curr.visitor_messages_count, 0);
  const financialStats = computeFinancialBracketsStats({ country, sector, profile_tag });

  res.json({
    kpis: {
      total_users: totalWomen + totalMen,
      total_posts: (totalWomen + totalMen) * 3,
      total_collaborations: Math.floor((totalWomen + totalMen) * 0.8),
      total_personnes_physiques: financialStats.financial_summary.personnes_physiques.total_respondents,
      total_personnes_morales: financialStats.financial_summary.personnes_morales.total_respondents
    },
    by_gender,
    by_sector,
    by_gender_domain,
    by_country_gender_domain,
    by_age_bracket: financialStats.by_age_bracket,
    age_summary: financialStats.age_summary,
    by_income_bracket: financialStats.by_income_bracket,
    by_turnover_bracket: financialStats.by_turnover_bracket,
    financial_summary: financialStats.financial_summary,
    total_visitor_views,
    total_visitor_messages,
    most_messaged_domain: "Peinture, arts graphiques et art public"
  });
});

app.get("/api/statistics/v2/by-country/:country", requireAuth, requireApproved, requireInstitutionStatsAccess, (req, res) => {
  const countryParam = getEffectiveCountry(req, req.params.country);
  const normalizeStr = (str?: string) => str ? str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() : "";

  const nc = normalizeStr(countryParam);

  let countryRows = getMasterRows().filter(r => 
    normalizeStr(r.countryFr) === nc || normalizeStr(r.countryEn) === nc
  );

  const targetCountryName = countryRows[0]?.countryFr || countryParam;

  let totalArtists = 0;
  let totalPros = 0;
  let totalMedia = 0;
  let totalViews = 0;
  let totalMessages = 0;
  let femaleCount = 0;
  let maleCount = 0;

  const cityMap: Record<string, { artist_count: number, professional_count: number, media_count: number, visitor_views_count: number, visitor_messages_count: number }> = {};
  const domainMap: Record<string, { artist_count: number, professional_count: number, media_count: number, engagement: number }> = {};
  const sectorMap: Record<string, { artist_count: number, professional_count: number, media_count: number, engagement: number }> = {};

  countryRows.forEach(r => {
    totalArtists += r.artist_count;
    totalPros += r.professional_count;
    totalMedia += r.media_count;
    totalViews += r.visitor_views_count;
    totalMessages += r.visitor_messages_count;

    const rowTotal = r.artist_count + r.professional_count + r.media_count;
    if (r.gender === 'women') femaleCount += rowTotal;
    else maleCount += rowTotal;

    if (!cityMap[r.city]) {
      cityMap[r.city] = { artist_count: 0, professional_count: 0, media_count: 0, visitor_views_count: 0, visitor_messages_count: 0 };
    }
    cityMap[r.city].artist_count += r.artist_count;
    cityMap[r.city].professional_count += r.professional_count;
    cityMap[r.city].media_count += r.media_count;
    cityMap[r.city].visitor_views_count += r.visitor_views_count;
    cityMap[r.city].visitor_messages_count += r.visitor_messages_count;

    if (!domainMap[r.domain]) {
      domainMap[r.domain] = { artist_count: 0, professional_count: 0, media_count: 0, engagement: 0 };
    }
    domainMap[r.domain].artist_count += r.artist_count;
    domainMap[r.domain].professional_count += r.professional_count;
    domainMap[r.domain].media_count += r.media_count;
    domainMap[r.domain].engagement += r.visitor_views_count + r.visitor_messages_count * 3;

    if (!sectorMap[r.sector]) {
      sectorMap[r.sector] = { artist_count: 0, professional_count: 0, media_count: 0, engagement: 0 };
    }
    sectorMap[r.sector].artist_count += r.artist_count;
    sectorMap[r.sector].professional_count += r.professional_count;
    sectorMap[r.sector].media_count += r.media_count;
    sectorMap[r.sector].engagement += r.visitor_views_count + r.visitor_messages_count * 3;
  });

  const totalMembers = totalArtists + totalPros + totalMedia;

  const by_city = Object.entries(cityMap).map(([city, data]) => ({
    city,
    ...data
  }));

  const by_domain = Object.entries(domainMap).map(([domain, data]) => ({
    domain,
    ...data
  }));

  const by_sector = Object.entries(sectorMap).map(([sector, data]) => ({
    sector,
    ...data
  }));

  const presetCities = Object.keys(cityMap);
  const mainCity = presetCities[0] || "Casablanca";

  const topArtistsList = [
    {
      segment_id: "seg_art_1",
      name: `Segment #1 — Peintre d'art (${mainCity}, Anonyme)`,
      sector: "Peintre d'art",
      domain: "Peinture, arts graphiques et art public",
      city: mainCity,
      members_count: Math.max(1, Math.round(totalArtists * 0.28)),
      avatar: null,
      engagement_score: 950,
      views: 450,
      messages: 40,
      likes: 180,
      collaborations: 8,
      anonymized: true
    },
    {
      segment_id: "seg_art_2",
      name: `Segment #2 — Compositeur (${presetCities[1] || mainCity}, Anonyme)`,
      sector: "Compositeur",
      domain: "Musique, chant et création sonore",
      city: presetCities[1] || mainCity,
      members_count: Math.max(1, Math.round(totalArtists * 0.22)),
      avatar: null,
      engagement_score: 870,
      views: 410,
      messages: 35,
      likes: 150,
      collaborations: 6,
      anonymized: true
    },
    {
      segment_id: "seg_art_3",
      name: `Segment #3 — Réalisateur (${presetCities[2] || mainCity}, Anonyme)`,
      sector: "Réalisateur",
      domain: "Cinéma et réalisation audiovisuelle",
      city: presetCities[2] || mainCity,
      members_count: Math.max(1, Math.round(totalArtists * 0.16)),
      avatar: null,
      engagement_score: 790,
      views: 380,
      messages: 28,
      likes: 130,
      collaborations: 5,
      anonymized: true
    }
  ];

  const topProsList = [
    { segment_id: "seg_pro_1", name: `Segment Pro #1 — Agent artistique (${mainCity})`, sector: "Agent artistique", domain: "Métiers transversaux du secteur artistique", city: mainCity, members_count: Math.max(1, Math.round(totalPros * 0.3)), engagement_score: 1120, views: 680, messages: 78, likes: 210, collaborations: 14, anonymized: true },
    { segment_id: "seg_pro_2", name: `Segment Pro #2 — Producteur de cinéma (${presetCities[1] || mainCity})`, sector: "Producteur de cinéma", domain: "Cinéma et réalisation audiovisuelle", city: presetCities[1] || mainCity, members_count: Math.max(1, Math.round(totalPros * 0.24)), engagement_score: 980, views: 590, messages: 64, likes: 185, collaborations: 11, anonymized: true },
    { segment_id: "seg_pro_3", name: `Segment Pro #3 — Galeriste (${presetCities[2] || mainCity})`, sector: "Galeriste", domain: "Métiers transversaux du secteur artistique", city: presetCities[2] || mainCity, members_count: Math.max(1, Math.round(totalPros * 0.18)), engagement_score: 870, views: 510, messages: 52, likes: 140, collaborations: 9, anonymized: true }
  ];

  const topMediaList = [
    { segment_id: "seg_med_1", name: `Segment Média #1 — Édition & Presse culturelle (${mainCity})`, media_type: "Presse & Digital", sector: "Designer éditorial", domain: "Design graphique, communication et publicité créative", city: mainCity, members_count: Math.max(1, Math.round(totalMedia * 0.5)), engagement_score: 1450, views: 1200, messages: 95, likes: 320, collaborations: 18, anonymized: true },
    { segment_id: "seg_med_2", name: `Segment Média #2 — Radio & Podcast (${presetCities[1] || mainCity})`, media_type: "Audio & Diffusion", sector: "Producteur radio", domain: "Radio, podcast et création audio", city: presetCities[1] || mainCity, members_count: Math.max(1, Math.round(totalMedia * 0.35)), engagement_score: 1180, views: 890, messages: 70, likes: 240, collaborations: 15, anonymized: true }
  ];

  const countryFinancialStats = computeFinancialBracketsStats({ country: targetCountryName });

  res.json({
    country: targetCountryName,
    subregion: "Afrique",
    anonymized: true,
    overview: {
      total_artists: totalArtists,
      total_professionals: totalPros,
      total_media: totalMedia,
      total_members: totalMembers,
      total_personnes_physiques: countryFinancialStats.financial_summary.personnes_physiques.total_respondents,
      total_personnes_morales: countryFinancialStats.financial_summary.personnes_morales.total_respondents,
      total_posts: totalMembers * 3,
      total_views: totalViews,
      total_messages: totalMessages,
      collaborations: {
        total: Math.round(totalMembers * 0.8),
        local: Math.round(totalMembers * 0.5),
        intra_african: Math.round(totalMembers * 0.3)
      },
      by_gender: {
        Female: femaleCount,
        Male: maleCount
      }
    },
    by_city,
    by_sector,
    by_domain,
    by_age_bracket: countryFinancialStats.by_age_bracket,
    age_summary: countryFinancialStats.age_summary,
    by_income_bracket: countryFinancialStats.by_income_bracket,
    by_turnover_bracket: countryFinancialStats.by_turnover_bracket,
    financial_summary: countryFinancialStats.financial_summary,
    top_artists: topArtistsList,
    top_professionals: topProsList,
    top_media: topMediaList
  });
});

app.get("/api/statistics/v2/by-city/:country/:city", requireAuth, requireApproved, requireInstitutionStatsAccess, (req, res) => {
  const country = getEffectiveCountry(req, req.params.country);
  const { city } = req.params;
  const normalizeStr = (str?: string) => str ? str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() : "";

  const nc = normalizeStr(country);
  const nci = normalizeStr(city);

  let cityRows = getMasterRows().filter(r =>
    (normalizeStr(r.countryFr) === nc || normalizeStr(r.countryEn) === nc) &&
    normalizeStr(r.city) === nci
  );

  const requester = (req as any).user;
  const isCountryRestricted =
    requester &&
    requester.role !== "admin" &&
    (requester.role === "partenaire" || requester.role === "personne_morale" || requester.account_type === "partner") &&
    Boolean(requester.country);

  if (cityRows.length === 0 && !isCountryRestricted) {
    cityRows = getMasterRows().filter(r => normalizeStr(r.city) === nci);
  }

  let totalArtists = 0;
  let totalPros = 0;
  let totalMedia = 0;
  let totalViews = 0;
  let totalMessages = 0;
  let femaleCount = 0;
  let maleCount = 0;

  const bySector: Record<string, { artist_count: number, professional_count: number, media_count: number, engagement: number }> = {};
  const byDomain: Record<string, { artist_count: number, professional_count: number, media_count: number, engagement: number }> = {};

  cityRows.forEach(r => {
    totalArtists += r.artist_count;
    totalPros += r.professional_count;
    totalMedia += r.media_count;
    totalViews += r.visitor_views_count;
    totalMessages += r.visitor_messages_count;

    const rowTotal = r.artist_count + r.professional_count + r.media_count;
    if (r.gender === 'women') femaleCount += rowTotal;
    else maleCount += rowTotal;

    if (!bySector[r.sector]) {
      bySector[r.sector] = { artist_count: 0, professional_count: 0, media_count: 0, engagement: 0 };
    }
    bySector[r.sector].artist_count += r.artist_count;
    bySector[r.sector].professional_count += r.professional_count;
    bySector[r.sector].media_count += r.media_count;
    bySector[r.sector].engagement += r.visitor_views_count + r.visitor_messages_count * 3;

    if (!byDomain[r.domain]) {
      byDomain[r.domain] = { artist_count: 0, professional_count: 0, media_count: 0, engagement: 0 };
    }
    byDomain[r.domain].artist_count += r.artist_count;
    byDomain[r.domain].professional_count += r.professional_count;
    byDomain[r.domain].media_count += r.media_count;
    byDomain[r.domain].engagement += r.visitor_views_count + r.visitor_messages_count * 3;
  });

  const cityFinancialStats = computeFinancialBracketsStats({ country, city });

  res.json({
    country,
    city,
    overview: {
      total_artists: totalArtists,
      total_professionals: totalPros,
      total_media: totalMedia,
      total_views: totalViews,
      total_messages: totalMessages,
      by_gender: {
        Female: femaleCount,
        Male: maleCount
      }
    },
    by_sector: Object.entries(bySector).map(([sector, data]) => ({ sector, ...data })),
    by_domain: Object.entries(byDomain).map(([domain, data]) => ({ domain, ...data })),
    by_age_bracket: cityFinancialStats.by_age_bracket,
    age_summary: cityFinancialStats.age_summary,
    by_income_bracket: cityFinancialStats.by_income_bracket,
    by_turnover_bracket: cityFinancialStats.by_turnover_bracket,
    financial_summary: cityFinancialStats.financial_summary
  });
});

app.get("/api/statistics/v2/by-country/:country/sector/:sector", requireAuth, requireApproved, requireInstitutionStatsAccess, (req, res) => {
  const country = getEffectiveCountry(req, req.params.country);
  const { sector } = req.params;
  const normalizeStr = (str?: string) => str ? str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() : "";

  const nc = normalizeStr(country);
  const ns = normalizeStr(sector);

  let rows = getMasterRows().filter(r =>
    normalizeStr(r.countryFr) === nc || normalizeStr(r.countryEn) === nc
  );

  if (sector && sector !== 'all') {
    rows = rows.filter(r => normalizeStr(r.sector) === ns || normalizeStr(r.domain) === ns);
  }

  const domainDataMap: Record<string, { artist_count: number, professional_count: number, media_count: number, engagement: number }> = {};

  rows.forEach(r => {
    const key = r.domain;
    if (!domainDataMap[key]) domainDataMap[key] = { artist_count: 0, professional_count: 0, media_count: 0, engagement: 0 };
    domainDataMap[key].artist_count += r.artist_count;
    domainDataMap[key].professional_count += r.professional_count;
    domainDataMap[key].media_count += r.media_count;
    domainDataMap[key].engagement += r.visitor_views_count + r.visitor_messages_count * 3;
  });

  const sectorFinancialStats = computeFinancialBracketsStats({ country, sector });

  res.json({
    country,
    sector,
    by_sector: Object.entries(domainDataMap).map(([s, data]) => ({
      sector: s,
      ...data
    })),
    by_age_bracket: sectorFinancialStats.by_age_bracket,
    age_summary: sectorFinancialStats.age_summary,
    by_income_bracket: sectorFinancialStats.by_income_bracket,
    by_turnover_bracket: sectorFinancialStats.by_turnover_bracket,
    financial_summary: sectorFinancialStats.financial_summary
  });
});

app.get("/api/statistics/v2/timeline/:country", requireAuth, requireApproved, requireInstitutionStatsAccess, (req, res) => {
  const country = getEffectiveCountry(req, req.params.country);
  const norm = (s?: string) => s ? s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() : "";
  const nc = norm(country);
  const rows = country && country !== "all"
    ? getMasterRows().filter(r => norm(r.countryFr) === nc || norm(r.countryEn) === nc)
    : getMasterRows();
  const baseArtists = Math.max(10, Math.round(rows.reduce((s, r) => s + r.artist_count, 0) / 12));
  const basePros = Math.max(5, Math.round(rows.reduce((s, r) => s + r.professional_count, 0) / 12));
  const baseMedia = Math.max(2, Math.round(rows.reduce((s, r) => s + r.media_count, 0) / 12));
  const baseViews = Math.max(100, Math.round(rows.reduce((s, r) => s + r.visitor_views_count, 0) / 12));

  const weights = [0.76, 0.71, 0.84, 0.83, 0.89, 0.94, 0.88, 0.85, 0.92, 0.97, 0.88, 0.78];
  const months = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];

  const timeline = months.map((m, idx) => {
    const w = weights[idx];
    const new_artists = Math.max(1, Math.round(baseArtists * w));
    const new_professionals = Math.max(1, Math.round(basePros * w));
    const new_media = Math.max(1, Math.round(baseMedia * w));
    const posts_artists = new_artists * 3;
    const posts_professionals = new_professionals * 2;
    const posts_media = new_media * 4;
    const totalPostsCount = posts_artists + posts_professionals + posts_media;

    return {
      month: m,
      new_artists,
      new_professionals,
      new_media,
      posts: totalPostsCount,
      posts_artists,
      posts_professionals,
      posts_media,
      collaborations: Math.max(1, Math.round((new_artists + new_professionals) * 0.45)),
      engagement: Math.round(baseViews * w)
    };
  });

  res.json({ timeline, anonymized: true });
});

// Visitor Analytics by Period: Month, Quarter, Semester, Year
app.get("/api/statistics/visitors/timeline", requireAuth, requireApproved, requireInstitutionStatsAccess, (req, res) => {
  const queryCountry = (req.query as Record<string, string>).country;
  const country = getEffectiveCountry(req, queryCountry);
  const selectedYear = (req.query.year as string) || "2026";

  const norm = (s?: string) => s ? s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() : "";

  let filtered = getMasterRows();
  if (country && country !== "all") {
    const nc = norm(country);
    filtered = filtered.filter(r => norm(r.countryFr) === nc || norm(r.countryEn) === nc);
  }

  // Calculate base views and messages
  const baseViews = filtered.reduce((acc, r) => acc + (r.visitor_views_count || 0), 0);
  const baseMsgs = filtered.reduce((acc, r) => acc + (r.visitor_messages_count || 0), 0);

  // Scaling factor for year
  const yearMultipliers: Record<string, number> = {
    "2023": 0.65,
    "2024": 0.82,
    "2025": 1.00,
    "2026": 1.18
  };
  const mult = yearMultipliers[selectedYear] || 1.18;

  // Total unique visitors estimate for the year
  const annualTotalVisitors = Math.max(120, Math.round((baseViews / 3.2) * mult));
  const annualTotalViews = Math.max(360, Math.round(baseViews * mult));
  const annualTotalMessages = Math.max(40, Math.round(baseMsgs * mult));

  const MONTH_CONFIG = [
    { code: "01", nameFr: "Janvier", nameEn: "January", shortFr: "Jan", shortEn: "Jan", weight: 0.076, growth: "+8.2%" },
    { code: "02", nameFr: "Février", nameEn: "February", shortFr: "Fév", shortEn: "Feb", weight: 0.071, growth: "-6.5%" },
    { code: "03", nameFr: "Mars", nameEn: "Mars", shortFr: "Mar", shortEn: "Mar", weight: 0.084, growth: "+18.3%" },
    { code: "04", nameFr: "Avril", nameEn: "Avril", shortFr: "Apr", shortEn: "Apr", weight: 0.083, growth: "-1.2%" },
    { code: "05", nameFr: "Mai", nameEn: "Mai", shortFr: "May", shortEn: "May", weight: 0.089, growth: "+7.2%" },
    { code: "06", nameFr: "Juin", nameEn: "Juin", shortFr: "Jun", shortEn: "Jun", weight: 0.094, growth: "+5.6%" },
    { code: "07", nameFr: "Juillet", nameEn: "July", shortFr: "Juil", shortEn: "Jul", weight: 0.088, growth: "-6.4%" },
    { code: "08", nameFr: "Août", nameEn: "August", shortFr: "Août", shortEn: "Aug", weight: 0.085, growth: "-3.4%" },
    { code: "09", nameFr: "Septembre", nameEn: "September", shortFr: "Sep", shortEn: "Sep", weight: 0.092, growth: "+8.2%" },
    { code: "10", nameFr: "Octobre", nameEn: "October", shortFr: "Oct", shortEn: "Oct", weight: 0.097, growth: "+5.4%" },
    { code: "11", nameFr: "Novembre", nameEn: "November", shortFr: "Nov", shortEn: "Nov", weight: 0.088, growth: "-9.3%" },
    { code: "12", nameFr: "Décembre", nameEn: "December", shortFr: "Déc", shortEn: "Dec", weight: 0.053, growth: "-39.8%" },
  ];

  // 1. By Month (12 months)
  const by_month = MONTH_CONFIG.map((m) => {
    const visitors = Math.max(10, Math.round(annualTotalVisitors * m.weight));
    const new_visitors = Math.round(visitors * 0.72);
    const returning_visitors = visitors - new_visitors;
    const views = Math.max(30, Math.round(annualTotalViews * m.weight));
    const messages = Math.max(3, Math.round(annualTotalMessages * m.weight));

    return {
      period_type: "month",
      id: `m_${m.code}`,
      code: m.code,
      label: m.nameFr,
      short_label: m.shortFr,
      name_en: m.nameEn,
      visitors,
      new_visitors,
      returning_visitors,
      views,
      messages,
      growth: m.growth
    };
  });

  // 2. By Quarter (Trimestre)
  const quartersConfig = [
    { id: "T1", label: "Trimestre 1 (Jan - Mar)", short_label: "T1", name_en: "Q1 (Jan - Mar)", monthsIdx: [0, 1, 2], growth: "+14.5%" },
    { id: "T2", label: "Trimestre 2 (Avr - Juin)", short_label: "T2", name_en: "Q2 (Apr - Jun)", monthsIdx: [3, 4, 5], growth: "+11.8%" },
    { id: "T3", label: "Trimestre 3 (Juil - Sep)", short_label: "T3", name_en: "Q3 (Jul - Sep)", monthsIdx: [6, 7, 8], growth: "-0.5%" },
    { id: "T4", label: "Trimestre 4 (Oct - Déc)", short_label: "T4", name_en: "Q4 (Oct - Dec)", monthsIdx: [9, 10, 11], growth: "-12.0%" }
  ];

  const by_quarter = quartersConfig.map(q => {
    const visitors = q.monthsIdx.reduce((acc, i) => acc + by_month[i].visitors, 0);
    const new_visitors = q.monthsIdx.reduce((acc, i) => acc + by_month[i].new_visitors, 0);
    const returning_visitors = q.monthsIdx.reduce((acc, i) => acc + by_month[i].returning_visitors, 0);
    const views = q.monthsIdx.reduce((acc, i) => acc + by_month[i].views, 0);
    const messages = q.monthsIdx.reduce((acc, i) => acc + by_month[i].messages, 0);

    return {
      period_type: "quarter",
      id: q.id,
      code: q.id,
      label: q.label,
      short_label: q.short_label,
      name_en: q.name_en,
      visitors,
      new_visitors,
      returning_visitors,
      views,
      messages,
      growth: q.growth
    };
  });

  // 3. By Semester (Semestre)
  const semestersConfig = [
    { id: "S1", label: "Semestre 1 (Jan - Juin)", short_label: "S1", name_en: "Semester 1 (Jan - Jun)", quartersIdx: [0, 1], growth: "+21.2%" },
    { id: "S2", label: "Semestre 2 (Juil - Déc)", short_label: "S2", name_en: "Semester 2 (Jul - Dec)", quartersIdx: [2, 3], growth: "-6.4%" }
  ];

  const by_semester = semestersConfig.map(s => {
    const visitors = s.quartersIdx.reduce((acc, i) => acc + by_quarter[i].visitors, 0);
    const new_visitors = s.quartersIdx.reduce((acc, i) => acc + by_quarter[i].new_visitors, 0);
    const returning_visitors = s.quartersIdx.reduce((acc, i) => acc + by_quarter[i].returning_visitors, 0);
    const views = s.quartersIdx.reduce((acc, i) => acc + by_quarter[i].views, 0);
    const messages = s.quartersIdx.reduce((acc, i) => acc + by_quarter[i].messages, 0);

    return {
      period_type: "semester",
      id: s.id,
      code: s.id,
      label: s.label,
      short_label: s.short_label,
      name_en: s.name_en,
      visitors,
      new_visitors,
      returning_visitors,
      views,
      messages,
      growth: s.growth
    };
  });

  // 4. By Year (Année: 2023 to 2026)
  const yearsConfig = [
    { year: "2023", mult: 0.65, growth: "+42.0%" },
    { year: "2024", mult: 0.82, growth: "+26.1%" },
    { year: "2025", mult: 1.00, growth: "+21.9%" },
    { year: "2026", mult: 1.18, growth: "+18.0%" }
  ];

  const by_year = yearsConfig.map(y => {
    const baseAnn = Math.max(120, Math.round(baseViews / 3.2));
    const visitors = Math.round(baseAnn * y.mult);
    const new_visitors = Math.round(visitors * 0.72);
    const returning_visitors = visitors - new_visitors;
    const views = Math.round(baseViews * y.mult);
    const messages = Math.round(baseMsgs * y.mult);

    return {
      period_type: "year",
      id: y.year,
      code: y.year,
      label: `Année ${y.year}`,
      short_label: y.year,
      name_en: `Year ${y.year}`,
      visitors,
      new_visitors,
      returning_visitors,
      views,
      messages,
      growth: y.growth
    };
  });

  const totalCalculatedVisitors = by_month.reduce((a, b) => a + b.visitors, 0);
  const totalCalculatedViews = by_month.reduce((a, b) => a + b.views, 0);
  const totalCalculatedMessages = by_month.reduce((a, b) => a + b.messages, 0);

  const peakMonth = [...by_month].sort((a, b) => b.visitors - a.visitors)[0];

  res.json({
    selected_year: selectedYear,
    selected_country: country || "all",
    summary: {
      total_visitors: totalCalculatedVisitors,
      total_views: totalCalculatedViews,
      total_messages: totalCalculatedMessages,
      monthly_average: Math.round(totalCalculatedVisitors / 12),
      quarterly_average: Math.round(totalCalculatedVisitors / 4),
      semester_average: Math.round(totalCalculatedVisitors / 2),
      views_per_visitor: (totalCalculatedViews / totalCalculatedVisitors).toFixed(1),
      peak_period: peakMonth ? peakMonth.label : "Octobre",
      annual_growth: "+18.0%"
    },
    by_month,
    by_quarter,
    by_semester,
    by_year
  });
});

app.get("/api/statistics/v2/compare", requireAuth, requireApproved, requireOrganizationStatsAccess("advanced"), (req, res) => {
  const effective = getEffectiveCountry(req, "all");
  const norm = (s?: string) => s ? s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() : "";
  const rawCountries = ((req.query.countries as string) || "")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 15);
  const countries = effective && effective !== "all" ? [effective] : rawCountries;
  res.json(countries.map(c => {
    const nc = norm(c);
    const rows = getMasterRows().filter(r => norm(r.countryFr) === nc || norm(r.countryEn) === nc);
    const artists = rows.reduce((sum, r) => sum + r.artist_count, 0);
    const professionals = rows.reduce((sum, r) => sum + r.professional_count, 0);
    const views = rows.reduce((sum, r) => sum + r.visitor_views_count, 0);
    const collaborations = Math.round((artists + professionals) * 0.55);
    const growthPct = artists > 0 ? Math.min(28, Math.max(4, Math.round((views / Math.max(1, artists * 12)) * 10) / 10)) : 0;
    return {
      country: c,
      artists,
      professionals,
      collaborations,
      growth: `${growthPct.toFixed(1)}%`
    };
  }));
});

app.get("/api/statistics/export", requireAuth, requireApproved, requireOrganizationStatsAccess("export"), (req: any, res) => {
  const user = req.user;
  const org = req.organizationAccount || resolveEffectiveOrganizationAccount(user);
  if (org && org.exports_used_this_month >= org.exports_limit_monthly) {
    return res.status(429).json({
      detail: `Quota mensuel d'exports atteint (${org.exports_used_this_month}/${org.exports_limit_monthly}).`,
      code: "ORG_EXPORT_LIMIT_REACHED"
    });
  }

  const format = typeof req.query.format === "string" ? req.query.format.toLowerCase().trim() : "json";
  const queryCountry = (req.query as Record<string, string>).country;
  const country = getEffectiveCountry(req, queryCountry);
  const norm = (s?: string) => s ? s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim() : "";

  let filtered = getMasterRows();
  if (country && country !== "all") {
    const nc = norm(country);
    filtered = filtered.filter(r => norm(r.countryFr) === nc || norm(r.countryEn) === nc);
  }

  const aggregatedRows = filtered.map((r) => ({
    country: r.countryFr,
    city: r.city,
    domain: r.domain,
    sector: r.sector,
    gender_group: r.gender === "women" ? "Femmes" : "Hommes",
    artist_count: r.artist_count,
    professional_count: r.professional_count,
    media_count: r.media_count,
    visitor_views_count: r.visitor_views_count,
    visitor_messages_count: r.visitor_messages_count
  }));

  const exportFinancial = computeFinancialBracketsStats({ country });

  if (org && user.role !== "admin") {
    org.exports_used_this_month += 1;
    org.updated_at = new Date().toISOString();
    const { tier_name_fr: _tf, tier_name_en: _te, codes_count: _cc, is_access_active: _ia, ...cleanOrg } = org;
    organizationAccounts.set(user.id, cleanOrg);
  }

  if (format === "csv") {
    const header = [
      "country",
      "city",
      "domain",
      "sector",
      "gender_group",
      "artist_count",
      "professional_count",
      "media_count",
      "visitor_views_count",
      "visitor_messages_count"
    ].join(",");
    const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = aggregatedRows.map((row) =>
      [
        esc(row.country),
        esc(row.city),
        esc(row.domain),
        esc(row.sector),
        esc(row.gender_group),
        row.artist_count,
        row.professional_count,
        row.media_count,
        row.visitor_views_count,
        row.visitor_messages_count
      ].join(",")
    );
    const bracketSummaryLines = [
      "",
      "category,bracket_id,bracket_label,total_count,artists_or_entreprises,professionals_or_associations,media_or_ong,percentage",
      ...exportFinancial.by_income_bracket.map((b) =>
        [
          esc("Personne physique - Tranche de revenu"),
          esc(b.bracket_id),
          esc(b.label_fr),
          b.total_count,
          b.artists_count,
          b.professionals_count,
          b.media_count,
          `${b.percentage}%`
        ].join(",")
      ),
      ...exportFinancial.by_turnover_bracket.map((b) =>
        [
          esc("Personne morale - Tranche de chiffre d'affaires"),
          esc(b.bracket_id),
          esc(b.label_fr),
          b.total_count,
          b.entreprise_count,
          b.association_count,
          b.ong_count,
          `${b.percentage}%`
        ].join(",")
      ),
      ...exportFinancial.by_age_bracket.map((b) =>
        [
          esc("Personne physique - Tranche d'âge"),
          esc(b.bracket_id),
          esc(b.label_fr),
          b.total_count,
          b.artists_count,
          b.professionals_count,
          b.media_count,
          `${b.percentage}%`
        ].join(",")
      )
    ];
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="artconnectafrica-stats-anonymisees-${Date.now()}.csv"`);
    res.setHeader("Cache-Control", "private, no-store");
    return res.send([header, ...lines, ...bracketSummaryLines].join("\n"));
  }

  res.json({
    exported_at: new Date().toISOString(),
    anonymized: true,
    privacy_notice: "Export strictement agrégé et anonymisé sans données personnelles ni chiffres financiers exacts.",
    exports_used_this_month: org?.exports_used_this_month ?? 0,
    exports_limit_monthly: org?.exports_limit_monthly ?? 100,
    rows_count: aggregatedRows.length,
    rows: aggregatedRows,
    by_age_bracket: exportFinancial.by_age_bracket,
    age_summary: exportFinancial.age_summary,
    by_income_bracket: exportFinancial.by_income_bracket,
    by_turnover_bracket: exportFinancial.by_turnover_bracket,
    financial_summary: exportFinancial.financial_summary
  });
});

app.get("/api/statistics/collaborations", requireAuth, requireApproved, requireOrganizationStatsAccess("advanced"), (req, res) => {
  // No collaboration records are stored yet, so nothing is reported (no demo figures).
  res.json({
    tiers: [],
    by_type: { local: 0, intra_african: 0 },
    by_status: { ongoing: 0, upcoming: 0, past: 0 },
    by_month: [],
    by_gender_domain: [],
    by_country_gender_domain: []
  });
});

// Helper to normalize search strings (lowercase, apostrophe folding, accent-folding, trimming)
const normalizeSearchStr = (str: any): string => {
  if (!str || typeof str !== "string") return "";
  return str
    .replace(/[’`]/g, "'")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
};

const SEARCH_SYNONYMS: Record<string, string[]> = {
  // Members & Roles
  artiste: ["artist", "createur", "creatrice"],
  artistes: ["artist", "artiste", "createur", "creatrice"],
  artist: ["artiste", "createur"],
  artists: ["artist", "artiste"],
  professionnel: ["professional", "pro", "acteur culturel", "agent", "curateur"],
  professionnels: ["professional", "professionnel", "pro", "acteur culturel"],
  professional: ["professionnel", "pro"],
  professionals: ["professional", "professionnel"],
  pro: ["professionnel", "professional"],
  pros: ["professionnel", "professional"],
  media: ["medias", "presse", "journaliste", "journalisme", "revue", "radio", "podcast", "editeur"],
  medias: ["media", "presse", "journaliste", "journalisme", "radio"],
  presse: ["media", "journaliste", "revue", "illustrateur de presse", "designer editorial"],
  journaliste: ["media", "presse", "journalisme", "critique d'art", "designer editorial"],
  journalistes: ["media", "presse", "journaliste"],
  journalisme: ["media", "journaliste", "presse"],
  membre: ["artist", "professional", "media"],
  membres: ["artist", "professional", "media"],
  member: ["artist", "professional", "media"],
  members: ["artist", "professional", "media"],

  // Structures & Organizations
  structure: ["entreprise", "association", "ong", "institution", "organisation", "societe"],
  structures: ["entreprise", "association", "ong", "institution", "organisation"],
  organisation: ["association", "ong", "entreprise", "institution", "structure"],
  organisations: ["association", "ong", "entreprise", "institution"],
  institution: ["organisation", "fondation", "association", "structure"],
  institutions: ["organisation", "fondation", "association"],
  entreprise: ["societe", "company", "agence", "studio", "atelier"],
  entreprises: ["entreprise", "societe", "company"],
  societe: ["entreprise", "company"],
  societes: ["entreprise", "societe"],
  company: ["entreprise", "societe"],
  companies: ["entreprise", "societe"],
  association: ["collectif", "ong", "organisation", "passerelle"],
  associations: ["association", "collectif"],
  collectif: ["association", "groupe", "collectif"],
  ong: ["ngo", "fondation", "association", "humanitaire"],
  ongs: ["ong", "ngo", "fondation"],
  ngo: ["ong", "fondation"],
  ngos: ["ong", "ngo"],
  fondation: ["ong", "institution", "association"],

  // Gender
  femme: ["women", "femme", "female"],
  femmes: ["women", "femme", "female"],
  female: ["women", "femme"],
  woman: ["women", "femme"],
  women: ["femme", "female"],
  homme: ["men", "homme", "male"],
  hommes: ["men", "homme", "male"],
  male: ["men", "homme"],
  man: ["men", "homme"],
  men: ["homme", "male"],

  // Dessin, Peinture, Sculpture, Photographie
  dessin: ["dessinateur", "illustration", "illustrateur", "bande dessinee", "pastelliste", "caricaturiste"],
  dessinateur: ["dessin", "illustration", "bande dessinee", "mangaka", "storyboarder"],
  bd: ["bande dessinee", "mangaka", "webtoon", "illustrateur"],
  manga: ["mangaka", "bande dessinee", "webtoon"],
  peintre: ["peinture", "aquarelliste", "muraliste", "fresquiste", "graffeur", "plasticien"],
  peintres: ["peinture", "peintre", "muraliste", "fresquiste"],
  peinture: ["peintre", "aquarelliste", "arts graphiques", "art public", "toile"],
  peintures: ["peinture", "peintre", "muraliste"],
  painting: ["peinture", "peintre"],
  plasticien: ["peintre", "sculpteur", "installation"],
  plasticiens: ["plasticien", "peintre", "sculpteur"],
  sculpteur: ["sculpture", "statuaire", "modeleur", "fondeur", "tailleur de pierre"],
  sculpteurs: ["sculpture", "sculpteur"],
  sculptrice: ["sculpture", "sculpteur"],
  sculpture: ["sculpteur", "arts de la matiere", "statuaire", "installation"],
  photographe: ["photographie", "photo", "portraitiste", "retoucheur"],
  photographes: ["photographie", "photographe"],
  photo: ["photographie", "photographe", "image fixe"],
  photography: ["photographie", "photographe"],
  photographie: ["photographe", "photo", "image fixe"],
  illustrateur: ["illustration", "dessin", "affichiste", "couverture"],
  illustration: ["illustrateur", "dessin", "bande dessinee"],

  // Artisanat d'art & Patrimoine
  artisan: ["artisanat", "ebeniste", "tisserand", "potier", "ceramiste", "bijoutier", "maroquinier", "maitre artisan"],
  artisanat: ["artisan", "bois", "fibres", "cuir", "ceramique", "verre", "bijoux", "patrimoine"],
  ceramiste: ["ceramique", "potier", "faiencier", "porcelainier"],
  ceramique: ["ceramiste", "potier", "terre et ceramique"],
  potier: ["poterie", "ceramiste", "ceramique"],
  poterie: ["potier", "ceramiste", "ceramique"],
  bijoutier: ["bijoux", "joaillier", "orfevre", "sertisseur", "designer de bijoux"],
  joaillier: ["bijoutier", "orfevre", "sertisseur"],
  tisserand: ["textiles", "fibres", "tapis", "tapissier", "brodeur"],
  patrimoine: ["conservateur", "restaurateur", "griot", "conteur", "traditions", "fetes", "masques"],
  griot: ["conteur", "oralite", "musicien traditionnel", "patrimoine"],

  // Musique & Audio
  musicien: ["musique", "chanteur", "instrumentiste", "compositeur", "percussionniste"],
  musiciens: ["musique", "musicien", "chant", "sonore"],
  musique: ["music", "musicien", "chanteur", "compositeur", "creation sonore", "beatmaker"],
  music: ["musique", "musicien", "creation sonore"],
  chanteur: ["chant", "chanteuse", "rappeur", "choriste", "coach vocal", "soliste"],
  chanteuse: ["chant", "chanteur", "choriste", "soliste"],
  chanteurs: ["chant", "chanteur"],
  chanteuses: ["chant", "chanteuse"],
  chant: ["chanteur", "chanteuse", "musique", "choriste"],
  compositeur: ["composition", "arrangeur", "orchestrateur", "musique", "parolier"],
  compositeurs: ["compositeur", "musique"],
  composition: ["compositeur", "musique"],
  beatmaker: ["beatmaking", "producteur musical", "musique", "afrobeat"],
  beatmaking: ["beatmaker", "producteur musical", "musique"],
  producteur: ["producteur musical", "producteur de cinema", "producteur de spectacle", "producteur radio"],
  production: ["producteur", "musique", "cinema", "spectacle"],
  radio: ["podcast", "audio", "realisateur radio", "animateur", "fiction sonore"],
  podcast: ["radio", "audio", "narrateur", "sound designer"],

  // Theatre, Danse, Cirque
  danseur: ["danse", "choregraphe", "ballet", "performeur"],
  danseuse: ["danse", "danseur", "choregraphe"],
  danseurs: ["danse", "danseur"],
  danseuses: ["danse", "danseuse"],
  danse: ["danseur", "danseuse", "choregraphe", "cirque", "mouvement"],
  dance: ["danse", "danseur", "movement arts"],
  choregraphie: ["danse", "choregraphe"],
  choregraphe: ["danse", "choregraphie", "maitre de ballet"],
  comedien: ["theatre", "dramaturge", "metteur en scene", "acteur", "improvisateur"],
  comedienne: ["theatre", "comedien", "actrice"],
  comediens: ["comedien", "theatre"],
  theatre: ["comedien", "dramaturge", "metteur en scene", "scenographe", "marionnettiste", "spectacle vivant"],
  cirque: ["acrobate", "trapeziste", "jongleur", "clown", "illusionniste", "arts du mouvement"],

  // Cinema, Animation, Jeu video
  realisateur: ["cinema", "audiovisuel", "realisateur d'animation", "realisateur radio", "cineaste"],
  realisatrice: ["cinema", "audiovisuel", "realisateur"],
  realisateurs: ["realisateur", "cinema"],
  realisation: ["realisateur", "cinema", "audiovisuel"],
  acteur: ["cinema", "comedien", "doublure", "cascadeur", "theatre"],
  actrice: ["cinema", "acteur", "comedienne"],
  acteurs: ["acteur", "cinema"],
  actrices: ["acteur", "cinema"],
  cineaste: ["cinema", "realisateur", "scenariste"],
  cineastes: ["cinema", "realisateur"],
  cinema: ["film", "realisateur", "acteur", "scenariste", "chef operateur", "monteur", "audiovisuel"],
  film: ["cinema", "realisateur", "distributeur de films", "audiovisuel"],
  films: ["film", "cinema"],
  animation: ["animateur 2d", "animateur 3d", "stop motion", "motion designer", "vfx", "storyboarder"],
  vfx: ["effets visuels", "animation", "compositing artist", "matte painter"],
  "jeu video": ["game designer", "level designer", "narrative designer", "pixel artist", "realite virtuelle"],

  // Litterature, Edition & Oralite
  ecrivain: ["romancier", "poete", "nouvelliste", "essayiste", "litterature", "auteur"],
  ecrivaine: ["romancier", "poete", "litterature", "auteur"],
  ecrivains: ["ecrivain", "romancier", "litterature"],
  auteur: ["romancier", "poete", "scenariste", "auteur de bande dessinee", "auteur de theatre"],
  auteurs: ["auteur", "romancier", "ecrivain"],
  poete: ["poesie", "slameur", "poete oral", "litterature"],
  poetes: ["poete", "poesie"],
  poesie: ["poete", "slameur", "litterature"],
  litterature: ["romancier", "poete", "conteur", "griot", "edition", "traducteur"],
  livre: ["litterature", "editeur litteraire", "relieur", "maquettiste de livre"],
  livres: ["livre", "litterature"],

  // Design, Mode, Architecture & Gastronomie
  graphiste: ["design graphique", "designer graphique", "infographiste", "identite visuelle", "typographe", "webdesigner"],
  graphistes: ["graphiste", "designer graphique"],
  graphisme: ["graphiste", "design graphique", "communication"],
  styliste: ["mode", "createur de mode", "modeliste", "couturier", "styliste culinaire"],
  stylistes: ["styliste", "mode"],
  stylisme: ["styliste", "mode", "vetement"],
  mode: ["styliste", "createur de mode", "modeliste", "couturier", "photographe de mode", "chapelier"],
  designer: ["design", "designer graphique", "designer produit", "designer d'espace", "motion designer", "webdesigner", "designer editorial"],
  design: ["designer", "design graphique", "design d'objet", "mode", "motion design"],
  architecte: ["architecture", "architecte d'interieur", "architecte paysagiste", "scenographe", "designer d'espace"],
  architecture: ["architecte", "paysage", "scenographie"],
  scenographe: ["scenographie", "theatre", "exposition", "architecture"],
  gastronomie: ["chef de cuisine", "chef patissier", "chocolatier", "confiseur", "styliste culinaire"],
  fleuriste: ["composition florale", "designer floral", "scenographe floral"],
  curateur: ["commissaire d'exposition", "galeriste", "marchand d'art", "mediateur culturel", "metiers transversaux"],
  mediateur: ["mediateur culturel", "guide-conferencier", "metiers transversaux"],

  // Key Countries & Aliases
  senegal: ["dakar", "senegalais"],
  dakar: ["senegal"],
  maroc: ["morocco", "casablanca", "rabat", "marocain"],
  morocco: ["maroc", "casablanca", "rabat"],
  casablanca: ["maroc", "morocco"],
  rabat: ["maroc", "morocco"],
  cameroun: ["cameroon", "douala", "yaounde", "camerounais"],
  cameroon: ["cameroun", "douala", "yaounde"],
  douala: ["cameroun", "cameroon"],
  yaounde: ["cameroun", "cameroon"],
  abidjan: ["cote d ivoire", "cote divoire", "ivory coast"],
  lagos: ["nigeria"],
  nigeria: ["lagos", "abuja"],
  kinshasa: ["rdc", "drc", "congo"],
  alger: ["algerie", "algeria"],
  algerie: ["alger", "algeria"],
  tunis: ["tunisie", "tunisia"],
  tunisie: ["tunis", "tunisia"],
  bamako: ["mali"],
  mali: ["bamako"],
  conakry: ["guinee", "guinea"],
  guinee: ["conakry", "guinea"],
  accra: ["ghana"],
  ghana: ["accra"],
  nairobi: ["kenya"],
  kenya: ["nairobi"]
};

// Artists Routes
app.get("/api/artists", (req, res) => {
  const {
    search,
    subregion,
    country,
    city,
    sector,
    domain,
    profession,
    metier,
    gender,
    profile_tag,
    sortBy,
    search_aliases
  } = req.query as Record<string, string | undefined>;

  let searchAliasMap: Record<string, string[]> = {};
  if (search_aliases && typeof search_aliases === "string" && search_aliases.length <= 4096) {
    try {
      const parsed = JSON.parse(search_aliases);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [k, vals] of Object.entries(parsed).slice(0, 10)) {
          if (Array.isArray(vals)) {
            searchAliasMap[normalizeSearchStr(k)] = vals
              .slice(0, 20)
              .map((v) => normalizeSearchStr(v))
              .filter(Boolean);
          }
        }
      }
    } catch {
      searchAliasMap = {};
    }
  }

  const allNonVisitorUsers = Array.from(users.values()).filter(
    (u: any) =>
      u.approval_status === "approved" &&
      u.account_type !== "visitor" &&
      u.role !== "visitor" &&
      u.account_type !== "admin" &&
      u.role !== "admin"
  );
  const totalAllMembers = allNonVisitorUsers.length;

  let list = [...allNonVisitorUsers];

  // 1. Text search across nom, prénom, organisation, métier, ville, pays, domaine, bio, etc.
  if (search && search.trim()) {
    const rawClean = normalizeSearchStr(search)
      .replace(/['’`\-.,;:!?/\\()\[\]{}"_+@#&]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    const stopWords = new Set([
      "a", "au", "aux", "de", "du", "des", "en", "et", "le", "la", "les", "un", "une", "in", "at", "of", "the", "and", "from", "for", "to", "d", "l", "sur", "par", "pour", "dans", "avec"
    ]);

    let rawTerms = rawClean.split(" ").filter(t => t.length > 0 && !stopWords.has(t));
    if (rawTerms.length === 0) {
      rawTerms = rawClean.split(" ").filter(t => t.length > 0);
    }

    list = list.filter(u => {
      const cObj = AFRICAN_COUNTRIES.find(c => 
        normalizeSearchStr(c.name) === normalizeSearchStr(u.country) ||
        normalizeSearchStr(c.name_fr) === normalizeSearchStr(u.country) ||
        (c.aliases && c.aliases.some(a => normalizeSearchStr(a) === normalizeSearchStr(u.country)))
      );
      const sObj = ARTISTIC_SECTORS.find(s => 
        normalizeSearchStr(s.name) === normalizeSearchStr(u.sector) ||
        normalizeSearchStr(s.name_fr) === normalizeSearchStr(u.sector)
      );

      const isFemale = u.gender === "women" || u.gender === "female" || u.gender === "femme";
      const isMale = u.gender === "men" || u.gender === "male" || u.gender === "homme";

      const targets = [
        u.first_name,
        u.last_name,
        `${u.first_name || ""} ${u.last_name || ""}`,
        `${u.last_name || ""} ${u.first_name || ""}`,
        u.organization_name,
        u.company_name,
        u.website,
        u.city,
        u.country,
        cObj?.name_fr,
        cObj?.name,
        ...(cObj?.aliases || []),
        u.country_origin,
        u.diaspora_country,
        u.subregion,
        cObj?.subregion_fr,
        cObj?.subregion,
        u.sector,
        sObj?.name_fr,
        sObj?.name,
        u.domain,
        u.domain_fr,
        u.domain_en,
        u.profession,
        u.profession_en,
        u.metier,
        u.metier_en,
        u.profile_tag,
        u.profile_tag === "artist" ? "artiste" : (u.profile_tag === "professional" ? "professionnel" : "media"),
        u.profile_tag === "artist" ? "artistes" : (u.profile_tag === "professional" ? "professionnels" : "medias"),
        u.profile_tag === "artist" ? "artist" : (u.profile_tag === "professional" ? "professional" : "press"),
        u.professional_type,
        u.professional_type === "Entreprise" ? "entreprise" : "",
        u.professional_type === "Entreprise" ? "societe" : "",
        u.professional_type === "Entreprise" ? "company" : "",
        u.professional_type === "Association" ? "association" : "",
        u.professional_type === "ONG" ? "ong" : "",
        u.professional_type === "ONG" ? "ngo" : "",
        u.professional_type ? "structure" : "",
        u.professional_type ? "organisation" : "",
        u.professional_type ? "institution" : "",
        isFemale ? "femme" : "",
        isFemale ? "femmes" : "",
        isFemale ? "woman" : "",
        isFemale ? "women" : "",
        isMale ? "homme" : "",
        isMale ? "hommes" : "",
        isMale ? "man" : "",
        isMale ? "men" : "",
        u.bio,
        u.additional_info
      ].map(normalizeSearchStr).filter(Boolean);

      const fullCorpus = targets.join(" ");

      return rawTerms.every(term => {
        // Explicit gender search
        if (term === "homme" || term === "hommes" || term === "man" || term === "male") {
          return isMale;
        }
        if (term === "femme" || term === "femmes" || term === "woman" || term === "female") {
          return isFemale;
        }

        // Explicit member type search
        if (term === "artiste" || term === "artistes" || term === "artist" || term === "artists") {
          if (u.profile_tag === "artist") return true;
        }
        if (term === "professionnel" || term === "professionnels" || term === "pro" || term === "pros" || term === "professional" || term === "professionals") {
          if (u.profile_tag === "professional") return true;
        }
        if (term === "media" || term === "medias") {
          if (u.profile_tag === "media") return true;
        }

        // 1. Direct substring match in targets or corpus
        if (targets.some(target => target.includes(term)) || fullCorpus.includes(term)) {
          return true;
        }

        // 2. Stemming: remove trailing 's', 'es', 'x', 'e' if term length >= 4
        const stem = term.replace(/(?:es|s|x|e)$/, "");
        if (stem.length >= 3 && (targets.some(target => target.includes(stem)) || fullCorpus.includes(stem))) {
          return true;
        }

        // 3. Synonyms & multilingual catalog aliases match
        const extraAliases = [
          ...(searchAliasMap[term] || []),
          ...(stem.length >= 3 ? (searchAliasMap[stem] || []) : [])
        ];
        const synonyms = [
          ...(SEARCH_SYNONYMS[term] || []),
          ...(stem.length >= 3 ? (SEARCH_SYNONYMS[stem] || []) : []),
          ...extraAliases
        ];
        return synonyms.some(syn => targets.some(target => target.includes(syn)) || fullCorpus.includes(syn));
      });
    });
  }

  // 2. Country filter - match French and English names, aliases & origin/diaspora
  if (country && country !== "all" && country.trim()) {
    const normCountry = normalizeSearchStr(country);
    const queryObj = AFRICAN_COUNTRIES.find(c => 
      normalizeSearchStr(c.name) === normCountry ||
      normalizeSearchStr(c.name_fr) === normCountry ||
      (c.aliases && c.aliases.some(a => normalizeSearchStr(a) === normCountry))
    );
    const qEn = queryObj ? normalizeSearchStr(queryObj.name) : normCountry;
    const qFr = queryObj ? normalizeSearchStr(queryObj.name_fr) : normCountry;

    list = list.filter(u => {
      const uCountry = normalizeSearchStr(u.country);
      const uOrigin = normalizeSearchStr(u.country_origin);
      const uDiaspora = normalizeSearchStr(u.diaspora_country);
      const cObj = AFRICAN_COUNTRIES.find(c => 
        normalizeSearchStr(c.name) === uCountry ||
        normalizeSearchStr(c.name_fr) === uCountry ||
        (c.aliases && c.aliases.some(a => normalizeSearchStr(a) === uCountry))
      );
      const uFr = cObj ? normalizeSearchStr(cObj.name_fr) : "";
      const uEn = cObj ? normalizeSearchStr(cObj.name) : "";
      const uAliases = cObj?.aliases ? cObj.aliases.map(normalizeSearchStr) : [];

      return (
        uCountry === qEn ||
        uCountry === qFr ||
        uFr === qFr ||
        uFr === qEn ||
        uEn === qEn ||
        uAliases.includes(normCountry) ||
        uOrigin === qEn ||
        uOrigin === qFr ||
        uDiaspora === qEn ||
        uDiaspora === qFr ||
        uCountry.includes(normCountry) ||
        (uFr && uFr.includes(normCountry))
      );
    });
  }

  // 3. Subregion filter - match French & English names
  if (subregion && subregion !== "all" && subregion.trim()) {
    const normSub = normalizeSearchStr(subregion);
    const subObj = SUBREGIONS.find(s => 
      normalizeSearchStr(s.name) === normSub || normalizeSearchStr(s.name_fr) === normSub
    );
    const qSubEn = subObj ? normalizeSearchStr(subObj.name) : normSub;
    const qSubFr = subObj ? normalizeSearchStr(subObj.name_fr) : normSub;

    list = list.filter(u => {
      const uSub = normalizeSearchStr(u.subregion);
      const cObj = AFRICAN_COUNTRIES.find(c => 
        normalizeSearchStr(c.name) === normalizeSearchStr(u.country) ||
        normalizeSearchStr(c.name_fr) === normalizeSearchStr(u.country)
      );
      const cSubEn = cObj ? normalizeSearchStr(cObj.subregion) : uSub;
      const cSubFr = cObj ? normalizeSearchStr(cObj.subregion_fr) : "";

      return (
        uSub === normSub ||
        uSub === qSubEn ||
        uSub === qSubFr ||
        cSubEn === normSub ||
        cSubEn === qSubEn ||
        cSubFr === normSub ||
        cSubFr === qSubFr
      );
    });
  }

  // 4. City filter
  if (city && city !== "all" && city.trim()) {
    const normCity = normalizeSearchStr(city);
    list = list.filter(u => normalizeSearchStr(u.city).includes(normCity));
  }

  // 5. Domain / Sector filter
  const targetDomain = domain || sector;
  if (targetDomain && targetDomain !== "all" && targetDomain.trim()) {
    const normDomain = normalizeSearchStr(targetDomain);
    const sObj = ARTISTIC_SECTORS.find(s => 
      normalizeSearchStr(s.name) === normDomain || normalizeSearchStr(s.name_fr) === normDomain
    );
    const sEn = sObj ? normalizeSearchStr(sObj.name) : normDomain;
    const sFr = sObj ? normalizeSearchStr(sObj.name_fr) : normDomain;

    list = list.filter(u => {
      const ud = normalizeSearchStr(u.domain);
      const us = normalizeSearchStr(u.sector);
      const ufr = normalizeSearchStr(u.domain_fr);
      const uen = normalizeSearchStr(u.domain_en);

      if (sObj) {
        return (
          ud === sEn || ud === sFr ||
          us === sEn || us === sFr ||
          ufr === sEn || ufr === sFr ||
          uen === sEn || uen === sFr
        );
      }

      return (
        ud.includes(normDomain) ||
        us.includes(normDomain) ||
        ufr.includes(normDomain) ||
        uen.includes(normDomain)
      );
    });
  }

  // 6. Profession / Métier filter
  const targetMetier = profession || metier;
  if (targetMetier && targetMetier !== "all" && targetMetier.trim()) {
    const normMetier = normalizeSearchStr(targetMetier);
    const escapedMetier = normMetier.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const wordBoundaryRegex = new RegExp(`(^|[\\s,;/()&•])${escapedMetier}($|[\\s,;/()&•])`);

    const matchesMetierField = (val: any) => {
      const nf = normalizeSearchStr(val);
      if (!nf) return false;
      return nf === normMetier || wordBoundaryRegex.test(nf);
    };

    list = list.filter(u => 
      matchesMetierField(u.profession) ||
      matchesMetierField(u.metier) ||
      matchesMetierField(u.profession_en) ||
      matchesMetierField(u.metier_en)
    );
  }

  // 7. Gender filter
  if (gender && gender !== "all" && gender.trim()) {
    const normGender = normalizeSearchStr(gender);
    list = list.filter(u => {
      const ug = normalizeSearchStr(u.gender);
      if (normGender === "women" || normGender === "femme" || normGender === "female") {
        return ug === "women" || ug === "femme" || ug === "female";
      }
      if (normGender === "men" || normGender === "homme" || normGender === "male") {
        return ug === "men" || ug === "homme" || ug === "male";
      }
      return ug === normGender;
    });
  }

  // 8. Profile tag (Type de membre) filter
  if (profile_tag && profile_tag !== "all" && profile_tag.trim()) {
    const normTag = normalizeSearchStr(profile_tag);
    list = list.filter(u => {
      const uTag = normalizeSearchStr(u.profile_tag);
      if (normTag === "artist" || normTag === "artiste" || normTag === "artistes") {
        return uTag === "artist";
      }
      if (normTag === "professional" || normTag === "professionnel" || normTag === "professionnels" || normTag === "pro") {
        return uTag === "professional";
      }
      if (normTag === "media" || normTag === "medias") {
        return uTag === "media";
      }
      return uTag === normTag;
    });
  }

  // 9. Sorting
  if (sortBy === "name") {
    list.sort((a, b) => `${a.first_name} ${a.last_name}`.localeCompare(`${b.first_name} ${b.last_name}`));
  } else if (sortBy === "collabs") {
    list.sort((a, b) => (b.collaborations_count || 0) - (a.collaborations_count || 0));
  } else {
    // Default to most recent / date
    list.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  }

  res.json({
    artists: list.map((u: any) => sanitizeUser(u, "public")),
    total: totalAllMembers,
    count: list.length
  });
});

app.get("/api/artists/featured", (req, res) => {
  const approvedMembers = Array.from(users.values()).filter(
    u => u.approval_status === "approved" && u.account_type !== "visitor" && u.role !== "visitor" && u.account_type !== "admin" && u.role !== "admin"
  );
  res.json(approvedMembers.slice(0, 6).map((u: any) => sanitizeUser(u, "public")));
});

app.get("/api/users/:id", (req, res) => {
  const key = req.params.id;
  const requester = getUserFromReq(req);
  const found: any = Array.from(users.values()).find((u: any) => u.id === key || u.slug === key);
  if (!found) return res.status(404).json({ detail: "User not found" });

  const isSelf = Boolean(requester && requester.id === found.id);
  const isAdmin = Boolean(requester && requester.role === "admin");
  if ((found.role === "admin" || found.account_type === "admin") && !isSelf && !isAdmin) {
    return res.status(404).json({ detail: "User not found" });
  }
  if (found.approval_status !== "approved" && !isSelf && !isAdmin) {
    return res.status(404).json({ detail: "User not found" });
  }

  const scope = isAdmin ? "admin" : isSelf ? "self" : "public";
  res.json(sanitizeUser(found, scope));
});

app.get("/api/artists/:id", (req, res) => {
  const key = req.params.id;
  const requester = getUserFromReq(req);
  const artist: any = Array.from(users.values()).find((u: any) => u.id === key || u.slug === key);
  if (!artist) return res.status(404).json({ detail: "Artist not found" });

  const isSelf = Boolean(requester && requester.id === artist.id);
  const isAdmin = Boolean(requester && requester.role === "admin");
  if ((artist.role === "admin" || artist.account_type === "admin") && !isSelf && !isAdmin) {
    return res.status(404).json({ detail: "Artist not found" });
  }
  if (artist.approval_status !== "approved" && !isSelf && !isAdmin) {
    return res.status(404).json({ detail: "Artist not found" });
  }

  const scope = isAdmin ? "admin" : isSelf ? "self" : "public";
  res.json(sanitizeUser(artist, scope));
});

app.post("/api/artists/:id/view", (req, res) => {
  res.json({ status: "success" });
});

// Portfolio upload routes
app.post(
  "/api/portfolio/upload",
  requireAuth,
  requireApproved,
  blockRoles(["visitor", "partenaire"]),
  requireActiveIndividualSubscription,
  uploadLimiter,
  uploadPortfolio.single("file"),
  async (req: any, res) => {
    const user = req.user;
    if (!req.file) return res.status(400).json({ detail: "No file provided" });

    try {
      await withUserUploadLock(user.id, async () => {
        const rawFileType = typeof req.body?.file_type === "string" ? req.body.file_type.toLowerCase().trim() : "image";
        const fileType = rawFileType === "document" || rawFileType === "video" ? rawFileType : "image";

        const validationError = validateAndHandleUploadedFile(req.file, fileType);
        if (validationError) {
          res.status(validationError.status).json({
            detail: validationError.detail,
            code: validationError.code
          });
          return;
        }

        const titleRaw = typeof req.body?.title === "string" ? req.body.title.trim() : "";
        const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
        if (!isWithinWordLimit(description)) {
          removeUploadedFileSafe(req.file.path);
          res.status(400).json({ detail: "La description ne peut pas dépasser 200 mots." });
          return;
        }

        let sourceSha256: string | null = null;
        let compressionReport: ImageCompressionReport | null = null;
        if (fileType === "image") {
          const compressed = await compressUploadedImageSafe(req.file, "portfolio");
          sourceSha256 = compressed.sourceSha256;
          compressionReport = compressed.report;
        }

        const isPrivate = req.body?.is_private === "true" || req.body?.is_private === true;
        const finalized = finalizeUploadedUserFile(user, req.file, fileType, {
          isPrivate,
          sourceSha256,
          compression: compressionReport
        });
        if (finalized.error || !finalized.record) {
          res.status(finalized.error?.status || 400).json({
            detail: finalized.error?.detail || "Erreur d'enregistrement du fichier.",
            code: finalized.error?.code
          });
          return;
        }

        const itemId = uuidv4();
        const title = (titleRaw || finalized.record.original_name || "Fichier").slice(0, 200);
        const portfolio = user.portfolio || { images: [], videos: [], documents: [] };

        const entry = {
          id: itemId,
          file_id: finalized.record.id,
          url: finalized.record.url,
          size_bytes: finalized.record.size_bytes,
          compression: finalized.compression || compressionReport,
          is_private: finalized.record.is_private,
          deduplicated: Boolean(finalized.deduplicated),
          title,
          description,
          technique: typeof req.body?.technique === "string" ? req.body.technique.trim().slice(0, 120) : "",
          materials: typeof req.body?.materials === "string" ? req.body.materials.trim().slice(0, 120) : "",
          dimensions: typeof req.body?.dimensions === "string" ? req.body.dimensions.trim().slice(0, 120) : "",
          year: typeof req.body?.year === "string" ? req.body.year.trim().slice(0, 16) : "",
          filename: finalized.record.original_name,
          created_at: new Date().toISOString()
        };

        if (fileType === "document") {
          portfolio.documents = [...(portfolio.documents || []), entry];
        } else if (fileType === "video") {
          portfolio.videos = [...(portfolio.videos || []), entry];
        } else {
          portfolio.images = [...(portfolio.images || []), entry];
        }

        user.portfolio = portfolio;
        users.set(user.email, user);
        res.json(entry);
      });
    } catch {
      removeUploadedFileSafe(req.file?.path);
      if (!res.headersSent) {
        res.status(500).json({ detail: "Erreur lors du traitement du fichier." });
      }
    }
  }
);

app.post(
  "/api/portfolio/video",
  requireAuth,
  requireApproved,
  blockRoles(["visitor", "partenaire"]),
  requireActiveIndividualSubscription,
  uploadLimiter,
  uploadVideoOnly.single("file"),
  async (req: any, res) => {
    const user = req.user;
    if (!req.file) return res.status(400).json({ detail: "No file provided" });

    try {
      await withUserUploadLock(user.id, async () => {
        const validationError = validateAndHandleUploadedFile(req.file, "video");
        if (validationError) {
          res.status(validationError.status).json({
            detail: validationError.detail,
            code: validationError.code
          });
          return;
        }

        const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
        if (!isWithinWordLimit(description)) {
          removeUploadedFileSafe(req.file.path);
          res.status(400).json({ detail: "La description ne peut pas dépasser 2000 mots." });
          return;
        }

        const isPrivate = req.body?.is_private === "true" || req.body?.is_private === true;
        const finalized = finalizeUploadedUserFile(user, req.file, "video", { isPrivate });
        if (finalized.error || !finalized.record) {
          res.status(finalized.error?.status || 400).json({
            detail: finalized.error?.detail || "Erreur d'enregistrement du fichier.",
            code: finalized.error?.code
          });
          return;
        }

        const itemId = uuidv4();
        const portfolio = user.portfolio || { images: [], videos: [], documents: [] };
        const entry = {
          id: itemId,
          file_id: finalized.record.id,
          url: finalized.record.url,
          size_bytes: finalized.record.size_bytes,
          is_private: finalized.record.is_private,
          deduplicated: Boolean(finalized.deduplicated),
          title: (typeof req.body?.title === "string" && req.body.title.trim() ? req.body.title.trim() : req.file.originalname).slice(0, 200),
          description,
          filename: finalized.record.original_name,
          created_at: new Date().toISOString()
        };
        portfolio.videos = [...(portfolio.videos || []), entry];
        user.portfolio = portfolio;
        users.set(user.email, user);
        res.json(entry);
      });
    } catch {
      removeUploadedFileSafe(req.file?.path);
      if (!res.headersSent) {
        res.status(500).json({ detail: "Erreur lors du traitement de la vidéo." });
      }
    }
  }
);

app.delete(
  "/api/portfolio/:itemType/:itemId",
  requireAuth,
  requireApproved,
  blockRoles(["visitor", "partenaire"]),
  (req: any, res) => {
    const user = req.user;
    const { itemType, itemId } = req.params;
    if (!["images", "videos", "documents"].includes(itemType)) {
      return res.status(400).json({ detail: "Invalid portfolio item type" });
    }

    const portfolio = user.portfolio || { images: [], videos: [], documents: [] };
    const bucket = Array.isArray(portfolio[itemType]) ? portfolio[itemType] : [];
    const targetItem = bucket.find((item: any) => item.id === itemId);
    if (!targetItem) {
      return res.status(404).json({ detail: "Portfolio item not found" });
    }

    portfolio[itemType] = bucket.filter((item: any) => item.id !== itemId);

    user.portfolio = portfolio;
    users.set(user.email, user);
    if (targetItem.url) {
      deleteUploadedLocalFileIfUnused(targetItem.url);
    }
    res.json({ status: "success" });
  }
);

// Messages (Authenticated & Participant-Isolated)
function isMessageableUser(u: any): boolean {
  return Boolean(u && u.role !== "admin" && u.account_type !== "admin" && u.approval_status === "approved");
}

app.get("/api/messages/conversations", requireAuth, requireApproved, (req: any, res) => {
  const me = req.user;
  const threadMap = new Map<string, any>();

  for (const msg of messages.values()) {
    if (msg.sender_id !== me.id && msg.receiver_id !== me.id) continue;
    const otherId = msg.sender_id === me.id ? msg.receiver_id : msg.sender_id;
    const existing = threadMap.get(otherId);
    if (!existing) {
      threadMap.set(otherId, {
        otherId,
        lastMessage: msg,
        unreadCount: msg.receiver_id === me.id && !msg.read ? 1 : 0
      });
    } else {
      if (new Date(msg.created_at).getTime() >= new Date(existing.lastMessage.created_at).getTime()) {
        existing.lastMessage = msg;
      }
      if (msg.receiver_id === me.id && !msg.read) {
        existing.unreadCount += 1;
      }
    }
  }

  const result: any[] = [];
  for (const entry of threadMap.values()) {
    const otherUser: any = Array.from(users.values()).find((u: any) => u.id === entry.otherId);
    if (!otherUser || otherUser.role === "admin") continue;
    result.push({
      user: sanitizeUser(otherUser, "public"),
      sender_role: otherUser.role,
      sender_visitor_type: otherUser.visitor_type || null,
      last_message: entry.lastMessage,
      unread_count: entry.unreadCount
    });
  }

  result.sort((a, b) => new Date(b.last_message?.created_at || 0).getTime() - new Date(a.last_message?.created_at || 0).getTime());
  res.json(result);
});

app.get("/api/messages/:userId", requireAuth, requireApproved, (req: any, res) => {
  const me = req.user;
  const targetUserId = req.params.userId;
  const targetUser: any = Array.from(users.values()).find((u: any) => u.id === targetUserId || u.slug === targetUserId);
  if (!targetUser || targetUser.role === "admin" || targetUser.account_type === "admin") {
    return res.status(404).json({ detail: "User not found" });
  }

  const thread = Array.from(messages.values())
    .filter(
      (m: any) =>
        (m.sender_id === me.id && m.receiver_id === targetUser.id) ||
        (m.sender_id === targetUser.id && m.receiver_id === me.id)
    )
    .sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  res.json(thread);
});

app.post("/api/messages", requireAuth, requireApproved, requireOnboardingUnlocked, requireActiveIndividualSubscription, writeLimiter, (req: any, res) => {
  const me = req.user;
  const receiverKey = typeof req.body?.receiver_id === "string" ? req.body.receiver_id.trim() : "";
  const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";

  if (!receiverKey) {
    return res.status(400).json({ detail: "Destinataire requis." });
  }
  if (!content || content.length > 5000) {
    return res.status(400).json({ detail: "Le message doit contenir entre 1 et 5000 caractères." });
  }

  const receiver: any = Array.from(users.values()).find((u: any) => u.id === receiverKey || u.slug === receiverKey);
  if (!receiver || !isMessageableUser(receiver)) {
    return res.status(404).json({ detail: "Destinataire introuvable ou indisponible." });
  }
  if (receiver.id === me.id) {
    return res.status(400).json({ detail: "Impossible de vous envoyer un message à vous-même." });
  }

  const msg = {
    id: uuidv4(),
    sender_id: me.id,
    receiver_id: receiver.id,
    sender_type: me.role,
    content,
    read: false,
    created_at: new Date().toISOString()
  };
  messages.set(msg.id, msg);
  res.status(201).json(msg);
});

app.patch("/api/messages/:userId/read", requireAuth, requireApproved, (req: any, res) => {
  const me = req.user;
  const targetKey = req.params.userId;
  const targetUser: any = Array.from(users.values()).find((u: any) => u.id === targetKey || u.slug === targetKey);
  const resolvedSenderId = targetUser ? targetUser.id : targetKey;

  let updated = 0;
  for (const msg of messages.values()) {
    if (msg.sender_id === resolvedSenderId && msg.receiver_id === me.id && !msg.read) {
      msg.read = true;
      messages.set(msg.id, msg);
      updated++;
    }
  }
  res.json({ status: "success", updated });
});

// Projects / Events Routes (public read access for SEO crawlability)
function serializeProjectForRequester(proj: any, requester: any) {
  const liveCreator: any = proj.creator_id
    ? Array.from(users.values()).find((u: any) => u.id === proj.creator_id)
    : null;
  const safeCreator = liveCreator
    ? sanitizeUser(liveCreator, "public")
    : proj.creator
      ? sanitizeUser(proj.creator, "public")
      : null;
  const apps = Array.isArray(proj.applications) ? proj.applications : [];
  const canSeeApplications = Boolean(
    requester && (requester.role === "admin" || requester.id === proj.creator_id)
  );
  return {
    ...proj,
    creator: safeCreator,
    applications_count: apps.length,
    applications: canSeeApplications ? apps : []
  };
}

app.get("/api/projects", (req, res) => {
  const requester = getUserFromReq(req);
  let list = Array.from(projects.values());
  const { sector, status, collaboration_type } = req.query;
  if (sector) {
    list = list.filter((p: any) => p.sector === sector);
  }
  if (status) {
    list = list.filter((p: any) => p.status === status);
  }
  if (collaboration_type) {
    list = list.filter((p: any) => p.collaboration_type === collaboration_type);
  }
  res.json(list.map((p: any) => serializeProjectForRequester(p, requester)));
});

app.get("/api/projects/:idOrSlug", (req, res) => {
  const requester = getUserFromReq(req);
  const key = req.params.idOrSlug;
  const proj = projects.get(key) || Array.from(projects.values()).find((p: any) => p.slug === key);
  if (!proj) return res.status(404).json({ detail: "Project not found" });
  res.json(serializeProjectForRequester(proj, requester));
});

app.post(
  "/api/projects",
  requireAuth,
  requireApproved,
  requireOnboardingUnlocked,
  blockRoles(["visitor", "partenaire"]),
  requireActiveIndividualSubscription,
  writeLimiter,
  (req: any, res) => {
    const user = req.user;
    const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
    const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
    const sector = typeof req.body?.sector === "string" ? req.body.sector.trim() : "";
    const start_date = typeof req.body?.start_date === "string" ? req.body.start_date.trim() : "";
    const end_date = typeof req.body?.end_date === "string" ? req.body.end_date.trim() : "";
    const location = typeof req.body?.location === "string" ? req.body.location.trim().slice(0, 200) : "";

    if (!title || title.length > 200) {
      return res.status(400).json({ detail: "Titre invalide (1 à 200 caractères)." });
    }
    if (!description || !isWithinWordLimit(description)) {
      return res.status(400).json({ detail: "Description requise (max 2000 mots)." });
    }
    if (!sector || !start_date) {
      return res.status(400).json({ detail: "Le domaine et la date de début sont obligatoires." });
    }

    const allowedCollabTypes = [
      "north_intra",
      "subsaharan_intra",
      "subsaharan_inter",
      "west_africa",
      "central_africa",
      "east_africa",
      "southern_africa",
      "north_south",
      "north_africa",
      "global"
    ];
    const collaboration_type = allowedCollabTypes.includes(req.body?.collaboration_type)
      ? req.body.collaboration_type
      : "west_africa";

    const looking_for = Array.isArray(req.body?.looking_for)
      ? req.body.looking_for.filter((m: any) => typeof m === "string").slice(0, 25)
      : [];

    let safeImageUrl: string | null = null;
    if (typeof req.body?.image_url === "string" && req.body.image_url.trim()) {
      safeImageUrl = sanitizeSafeMediaUrl(req.body.image_url.trim());
      if (!safeImageUrl) {
        return res.status(400).json({ detail: "URL d'image invalide." });
      }
      const existingRec = findStoredFileByUrl(safeImageUrl);
      if (existingRec && existingRec.owner_id !== user.id && user.role !== "admin" && existingRec.is_private) {
        return res.status(403).json({ detail: "Accès refusé au fichier privé d'un autre utilisateur." });
      }
    }

    const projId = uuidv4();
    const newProj = {
      id: projId,
      slug: `${slugifySeo(title, "projet")}-${projId.slice(0, 6)}`,
      title,
      title_en: (typeof req.body?.title_en === "string" ? req.body.title_en.trim() : title).slice(0, 200),
      description,
      sector: sector.slice(0, 200),
      looking_for,
      collaboration_type,
      start_date,
      end_date,
      location,
      image_url: safeImageUrl,
      creator_id: user.id,
      creator: sanitizeUser(user, "public"),
      applications: [],
      status: "upcoming",
      created_at: new Date().toISOString()
    };
    projects.set(newProj.id, newProj);
    res.status(201).json(serializeProjectForRequester(newProj, user));
  }
);

app.post(
  "/api/projects/:id/apply",
  requireAuth,
  requireApproved,
  requireOnboardingUnlocked,
  blockRoles(["visitor", "partenaire"]),
  requireActiveIndividualSubscription,
  writeLimiter,
  (req: any, res) => {
    const user = req.user;
    const key = req.params.id;
    const proj = projects.get(key) || Array.from(projects.values()).find((p: any) => p.slug === key);
    if (!proj) return res.status(404).json({ detail: "Project not found" });
    if (proj.status === "past") {
      return res.status(400).json({ detail: "Les candidatures sont closes pour ce projet." });
    }
    if (proj.creator_id === user.id) {
      return res.status(400).json({ detail: "Vous ne pouvez pas postuler à votre propre projet." });
    }

    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (message.length > 200) {
      return res.status(400).json({ detail: "Le message de candidature est trop long (max 200 caractères)." });
    }

    const existingApps = Array.isArray(proj.applications) ? proj.applications : [];
    if (existingApps.some((a: any) => a.applicant_id === user.id)) {
      return res.status(409).json({ detail: "Vous avez déjà postulé à ce projet." });
    }

    const appEntry = {
      id: uuidv4(),
      applicant_id: user.id,
      applicant_name: user.organization_name || `${user.first_name || ""} ${user.last_name || ""}`.trim(),
      message,
      created_at: new Date().toISOString()
    };
    proj.applications = [...existingApps, appEntry];
    projects.set(proj.id, proj);
    res.json({ status: "success", message: "Application sent successfully" });
  }
);

// Feed/Posts
function serializePostForRequester(p: any, currentUserId: string | null) {
  const { liked_by: rawLikedBy, seed_likes, ...rest } = p;
  const likedBy = Array.isArray(rawLikedBy) ? rawLikedBy : [];
  const liveAuthor: any = p.author_id
    ? Array.from(users.values()).find((u: any) => u.id === p.author_id)
    : null;
  const safeAuthor = liveAuthor
    ? sanitizeUser(liveAuthor, "public")
    : p.author
      ? sanitizeUser(p.author, "public")
      : null;
  const postCommentsCount = Array.from(comments.values()).filter((c: any) => c.post_id === p.id).length;
  let linkedProject = null;
  if (p.linked_project_id && projects.has(p.linked_project_id)) {
    linkedProject = projects.get(p.linked_project_id);
  }

  return {
    ...rest,
    author: safeAuthor,
    linked_project: linkedProject,
    is_liked: currentUserId ? likedBy.includes(currentUserId) : false,
    likes_count: (Number(seed_likes) || 0) + likedBy.length,
    comments_count: postCommentsCount
  };
}

app.get("/api/posts", (req, res) => {
  const currentUser = getUserFromReq(req);
  const currentUserId: string | null = currentUser ? currentUser.id : null;
  const isAdmin = Boolean(currentUser && currentUser.role === "admin");

  let list = Array.from(posts.values()).filter((p: any) => {
    const author: any = Array.from(users.values()).find((u: any) => u.id === p.author_id);
    if (!author) return true;
    if (author.role === "admin" && !isAdmin && currentUserId !== author.id) return false;
    if (author.approval_status !== "approved" && !isAdmin && currentUserId !== author.id) return false;
    return true;
  });

  const authorId = typeof req.query.author_id === "string" ? req.query.author_id.trim() : "";
  if (authorId) {
    const matchedAuthor: any = Array.from(users.values()).find((u: any) => u.id === authorId || u.slug === authorId);
    const resolvedAuthorId = matchedAuthor ? matchedAuthor.id : authorId;
    list = list.filter((p: any) => p.author_id === resolvedAuthorId);
  }

  list.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const before = typeof req.query.before === "string" ? req.query.before : "";
  if (before) {
    const beforeMs = new Date(before).getTime();
    if (!Number.isNaN(beforeMs)) {
      list = list.filter((p: any) => new Date(p.created_at).getTime() < beforeMs);
    }
  }

  const parsedLimit = parseInt(req.query.limit as string, 10);
  const limit = Math.min(Math.max(Number.isNaN(parsedLimit) ? 10 : parsedLimit, 1), 50);
  const sliced = list.slice(0, limit);

  res.json(sliced.map((p: any) => serializePostForRequester(p, currentUserId)));
});

app.post(
  "/api/posts",
  requireAuth,
  requireApproved,
  requireOnboardingUnlocked,
  blockRoles(["visitor", "partenaire"]),
  requireActiveIndividualSubscription,
  writeLimiter,
  (req: any, res) => {
    const user = req.user;
    const rawType = typeof req.body?.content_type === "string" ? req.body.content_type : "text";
    const content_type = ["text", "image", "video"].includes(rawType) ? rawType : "text";
    const text_content = typeof req.body?.text_content === "string" ? req.body.text_content.trim() : "";

    if (!isWithinWordLimit(text_content, 3000)) {
      return res.status(400).json({ detail: "Le poste ne peut pas dépasser 3000 mots." });
    }

    let safeMediaUrl: string | null = null;
    let linkedFileRecord: StoredFileRecord | null = null;
    if (typeof req.body?.media_url === "string" && req.body.media_url.trim()) {
      safeMediaUrl = sanitizeSafeMediaUrl(req.body.media_url.trim());
      if (!safeMediaUrl) {
        return res.status(400).json({ detail: "URL de média invalide." });
      }
      linkedFileRecord = findStoredFileByUrl(safeMediaUrl);
      if (linkedFileRecord) {
        if (linkedFileRecord.owner_id !== user.id && user.role !== "admin") {
          if (linkedFileRecord.is_private || !isFilePubliclyReferenced(linkedFileRecord.url)) {
            return res.status(403).json({ detail: "Accès refusé au fichier privé d'un autre utilisateur." });
          }
        } else if (linkedFileRecord.owner_id === user.id && linkedFileRecord.is_private) {
          return res.status(403).json({ detail: "Ce fichier est marqué privé. Passez-le en public avant de le partager dans la communauté." });
        }
      }
    }

    const linked_project_id = typeof req.body?.linked_project_id === "string" ? req.body.linked_project_id.trim() : null;
    const poll_data = req.body?.poll_data && typeof req.body.poll_data === "object" ? req.body.poll_data : null;

    if (!text_content && !safeMediaUrl && !linked_project_id && !poll_data) {
      return res.status(400).json({ detail: "Le contenu, un média, un projet ou un sondage est requis." });
    }

    const postId = uuidv4();
    const newPost = {
      id: postId,
      author_id: user.id,
      author: sanitizeUser(user, "public"),
      content_type,
      text_content,
      media_url: safeMediaUrl,
      file_id: linkedFileRecord?.id || null,
      linked_project_id,
      poll_data: poll_data ? { ...poll_data, votes: {} } : null,
      created_at: new Date().toISOString(),
      liked_by: [] as string[],
      seed_likes: 0
    };
    posts.set(postId, newPost);
    res.status(201).json(serializePostForRequester(newPost, user.id));
  }
);

app.post(
  "/api/posts/upload",
  requireAuth,
  requireApproved,
  requireOnboardingUnlocked,
  blockRoles(["visitor", "partenaire"]),
  requireActiveIndividualSubscription,
  uploadLimiter,
  uploadMedia.single("file"),
  async (req: any, res) => {
    const user = req.user;
    if (!req.file) {
      return res.status(400).json({ detail: "Aucun fichier fourni." });
    }

    try {
      await withUserUploadLock(user.id, async () => {
        const detectedCategory = inferMediaCategory(req.file);
        if (!detectedCategory) {
          removeUploadedFileSafe(req.file.path);
          res.status(400).json({ detail: "Format de fichier non autorisé." });
          return;
        }

        const validationError = validateAndHandleUploadedFile(req.file, detectedCategory);
        if (validationError) {
          res.status(validationError.status).json({
            detail: validationError.detail,
            code: validationError.code
          });
          return;
        }

        const text_content = typeof req.body?.text_content === "string" ? req.body.text_content.trim() : "";
        if (!isWithinWordLimit(text_content, 3000)) {
          removeUploadedFileSafe(req.file.path);
          res.status(400).json({ detail: "Le poste ne peut pas dépasser 3000 mots." });
          return;
        }

        let sourceSha256: string | null = null;
        let compressionReport: ImageCompressionReport | null = null;
        if (detectedCategory === "image") {
          const compressed = await compressUploadedImageSafe(req.file, "community");
          sourceSha256 = compressed.sourceSha256;
          compressionReport = compressed.report;
        }

        const finalized = finalizeUploadedUserFile(user, req.file, detectedCategory, {
          isPrivate: false,
          sourceSha256,
          compression: compressionReport
        });
        if (finalized.error || !finalized.record) {
          res.status(finalized.error?.status || 400).json({
            detail: finalized.error?.detail || "Erreur d'enregistrement du fichier.",
            code: finalized.error?.code
          });
          return;
        }
        if (finalized.record.is_private) {
          res.status(403).json({
            detail: "Ce fichier est marqué privé dans votre espace de stockage. Passez-le en public dans la gestion de stockage avant de le publier dans la communauté.",
            code: "PRIVATE_FILE_CANNOT_BE_PUBLISHED"
          });
          return;
        }

        const postId = uuidv4();
        const newPost = {
          id: postId,
          author_id: user.id,
          author: sanitizeUser(user, "public"),
          content_type: detectedCategory,
          text_content,
          media_url: finalized.record.url,
          file_id: finalized.record.id,
          size_bytes: finalized.record.size_bytes,
          compression: finalized.compression || compressionReport,
          deduplicated: Boolean(finalized.deduplicated),
          created_at: new Date().toISOString(),
          liked_by: [] as string[],
          seed_likes: 0
        };
        posts.set(postId, newPost);
        res.status(201).json(serializePostForRequester(newPost, user.id));
      });
    } catch {
      removeUploadedFileSafe(req.file?.path);
      if (!res.headersSent) {
        res.status(500).json({ detail: "Erreur lors du téléversement de la publication." });
      }
    }
  }
);

app.post(
  "/api/posts/:postId/like",
  requireAuth,
  requireApproved,
  blockRoles(["visitor", "partenaire"]),
  writeLimiter,
  (req: any, res) => {
    const user = req.user;
    const post = posts.get(req.params.postId);
    if (!post) return res.status(404).json({ detail: "Post not found" });

    if (!Array.isArray(post.liked_by)) {
      post.liked_by = [];
    }

    const index = post.liked_by.indexOf(user.id);
    let liked = false;
    if (index === -1) {
      post.liked_by.push(user.id);
      liked = true;
    } else {
      post.liked_by.splice(index, 1);
    }

    posts.set(post.id, post);

    res.json({
      liked,
      likes_count: (Number(post.seed_likes) || 0) + post.liked_by.length
    });
  }
);

app.delete("/api/posts/:postId", requireAuth, requireApproved, (req: any, res) => {
  const user = req.user;
  const post = posts.get(req.params.postId);
  if (!post) return res.status(404).json({ detail: "Post not found" });

  if (post.author_id !== user.id && user.role !== "admin") {
    return res.status(403).json({ detail: "Not authorized to delete this post" });
  }

  posts.delete(req.params.postId);
  for (const [cid, c] of comments.entries()) {
    if (c.post_id === req.params.postId) {
      comments.delete(cid);
    }
  }
  if (post.media_url) {
    deleteUploadedLocalFileIfUnused(post.media_url);
  }
  res.json({ status: "success" });
});

app.get("/api/posts/:postId/comments", (req, res) => {
  if (!posts.has(req.params.postId)) {
    return res.status(404).json({ detail: "Post not found" });
  }
  const postComments = Array.from(comments.values())
    .filter((c: any) => c.post_id === req.params.postId)
    .sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    .map((c: any) => {
      const liveAuthor: any = c.author_id
        ? Array.from(users.values()).find((u: any) => u.id === c.author_id)
        : null;
      const safeAuthor = liveAuthor
        ? sanitizeUser(liveAuthor, "public")
        : c.author
          ? sanitizeUser(c.author, "public")
          : null;
      return {
        ...c,
        author: safeAuthor
      };
    });
  res.json(postComments);
});

app.post(
  "/api/posts/:postId/comments",
  requireAuth,
  requireApproved,
  blockRoles(["visitor", "partenaire"]),
  requireActiveIndividualSubscription,
  writeLimiter,
  (req: any, res) => {
    const user = req.user;
    const post = posts.get(req.params.postId);
    if (!post) return res.status(404).json({ detail: "Post not found" });

    const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
    const parent_id = typeof req.body?.parent_id === "string" ? req.body.parent_id.trim() : null;
    if (!content || content.length > 2000) {
      return res.status(400).json({ detail: "Le commentaire doit contenir entre 1 et 200 caractères." });
    }

    const commentId = uuidv4();
    const newComment = {
      id: commentId,
      post_id: post.id,
      parent_id,
      author_id: user.id,
      author: sanitizeUser(user, "public"),
      content,
      created_at: new Date().toISOString()
    };
    comments.set(commentId, newComment);
    res.status(201).json(newComment);
  }
);

app.post(
  "/api/posts/:postId/vote",
  requireAuth,
  requireApproved,
  blockRoles(["visitor", "partenaire"]),
  writeLimiter,
  (req: any, res) => {
    const user = req.user;
    const post = posts.get(req.params.postId);
    if (!post || !post.poll_data) return res.status(404).json({ detail: "Post or poll not found" });

    const optionIndex = Number(req.body?.option_index);
    if (Number.isNaN(optionIndex) || optionIndex < 0 || optionIndex >= post.poll_data.options.length) {
      return res.status(400).json({ detail: "Option de vote invalide." });
    }

    if (!post.poll_data.votes) {
      post.poll_data.votes = {};
    }

    // Remove user from all option votes
    for (const optIdx of Object.keys(post.poll_data.votes)) {
      const voters = post.poll_data.votes[optIdx];
      if (Array.isArray(voters)) {
        post.poll_data.votes[optIdx] = voters.filter((id: string) => id !== user.id);
      }
    }

    // Add user to selected option vote
    if (!Array.isArray(post.poll_data.votes[optionIndex])) {
      post.poll_data.votes[optionIndex] = [];
    }
    post.poll_data.votes[optionIndex].push(user.id);
    posts.set(post.id, post);

    res.json({ success: true, votes: post.poll_data.votes });
  }
);

app.delete("/api/comments/:commentId", requireAuth, requireApproved, (req: any, res) => {
  const user = req.user;
  const comment = comments.get(req.params.commentId);
  if (!comment) return res.status(404).json({ detail: "Comment not found" });

  if (comment.author_id !== user.id && user.role !== "admin") {
    return res.status(403).json({ detail: "Not authorized to delete this comment" });
  }

  comments.delete(req.params.commentId);
  res.json({ status: "success" });
});

// Payments & Institutional Access
app.get("/api/payments/status", requireAuth, (req: any, res) => {
  const user = req.user;
  const orgAccount = isOrganizationUser(user) ? resolveEffectiveOrganizationAccount(user) : null;
  const legacyPayment = payments.get(user.id);
  const hasPaid = user.role === "admin"
    ? true
    : orgAccount
      ? orgAccount.is_access_active
      : Boolean(legacyPayment?.has_paid);
  res.json({
    has_paid: hasPaid,
    access_code: user.partner_code || legacyPayment?.access_code || null,
    paid_at: orgAccount?.last_payment_at || legacyPayment?.paid_at || null,
    organization: orgAccount,
    partner_codes: isOrganizationUser(user) ? getPartnerCodesForOrg(user.id) : [],
    payment_providers: getPaymentProvidersInfo()
  });
});

app.post("/api/payments/mock-checkout", requireAuth, requireApproved, writeLimiter, (_req: any, res) => {
  return res.status(410).json({
    detail: "Le paiement fictif a été désactivé définitivement. Un paiement vérifié via webhook prestataire ou une activation administrative est requis.",
    code: "PAYMENT_MOCK_DISABLED",
    payment_providers: getPaymentProvidersInfo()
  });
});

// Individual Artist & Professional Subscriptions & Organization Billing (Webhook-Authoritative)
function verifyStripeWebhookSignature(rawBody: Buffer, sigHeader: string, secret: string): boolean {
  const parts = sigHeader.split(",").map((p) => p.trim());
  let timestamp = "";
  const signatures: string[] = [];
  for (const part of parts) {
    const [k, v] = part.split("=");
    if (k === "t" && v) timestamp = v;
    if (k === "v1" && v) signatures.push(v);
  }
  if (!timestamp || signatures.length === 0) return false;
  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) {
    return false;
  }
  const signedPayload = `${timestamp}.${rawBody.toString("utf8")}`;
  const expected = crypto.createHmac("sha256", secret).update(signedPayload, "utf8").digest("hex");
  const expectedBuf = Buffer.from(expected, "hex");
  return signatures.some((sig) => {
    try {
      const sigBuf = Buffer.from(sig, "hex");
      return sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf);
    } catch {
      return false;
    }
  });
}

function resolvePlanFromStripePriceId(priceId?: string | null): SubscriptionPlanId | null {
  if (!priceId) return null;
  if (process.env.STRIPE_PRICE_BASIC?.trim() === priceId) return "basic";
  if (process.env.STRIPE_PRICE_STANDARD?.trim() === priceId) return "standard";
  if (process.env.STRIPE_PRICE_PREMIUM?.trim() === priceId) return "premium";
  return null;
}

function applyStripeSubscriptionUpdate(
  userId: string,
  planId: SubscriptionPlanId,
  opts: {
    status: SubscriptionStatus;
    paymentStatus: SubscriptionRecord["payment_status"];
    customerId?: string | null;
    subscriptionId?: string | null;
    periodStartIso?: string | null;
    periodEndIso?: string | null;
    cancelAtPeriodEnd?: boolean;
    eventId?: string;
    notificationNote?: string;
  }
) {
  const user = findUserById(userId);
  if (!user || !isIndividualSubscriber(user)) return null;
  const current = ensureUserSubscription(user)!;
  const nowIso = new Date().toISOString();
  const periodStart = opts.periodStartIso || current.current_period_start || nowIso;
  const periodEnd = opts.periodEndIso || current.current_period_end || new Date(Date.now() + 30 * DAY_MS).toISOString();
  const graceEnds = new Date(Date.parse(periodEnd) + storagePolicy.grace_period_days * DAY_MS).toISOString();
  const cancelAtPeriodEnd = opts.cancelAtPeriodEnd ?? current.cancel_at_period_end ?? false;

  const updated: SubscriptionRecord = {
    ...current,
    plan: planId,
    status: opts.status,
    current_period_start: periodStart,
    current_period_end: periodEnd,
    next_renewal_at: opts.status === "active" && !cancelAtPeriodEnd ? periodEnd : null,
    grace_ends_at: graceEnds,
    payment_status: opts.paymentStatus,
    payment_provider: "stripe",
    provider_customer_id: opts.customerId ?? current.provider_customer_id,
    provider_subscription_id: opts.subscriptionId ?? current.provider_subscription_id,
    last_payment_at: opts.paymentStatus === "paid" ? nowIso : current.last_payment_at,
    cancelled_at: opts.status === "cancelled" ? nowIso : (opts.status === "active" && !cancelAtPeriodEnd ? null : current.cancelled_at),
    cancel_at_period_end: opts.status === "cancelled" ? false : cancelAtPeriodEnd,
    updated_at: nowIso
  };
  subscriptions.set(user.id, updated);

  if (opts.eventId) {
    const milestone = `stripe_${opts.eventId}`;
    if (opts.status === "payment_failed" || opts.status === "past_due") {
      addUserNotificationIfMissing(user.id, milestone, {
        level: "urgent",
        title: "Échec de paiement d'abonnement",
        message: opts.notificationNote || "Votre dernier prélèvement d'abonnement a échoué. Régularisez votre paiement pour conserver vos téléversements.",
        action_url: "/subscription"
      });
    } else if (opts.status === "cancelled") {
      addUserNotificationIfMissing(user.id, milestone, {
        level: "warning",
        title: "Abonnement annulé",
        message: "Votre abonnement a été annulé. Vos fichiers existants sont conservés sans suppression automatique.",
        action_url: "/subscription"
      });
    } else if (opts.status === "active") {
      addUserNotificationIfMissing(user.id, milestone, {
        level: "info",
        title: opts.notificationNote || `Abonnement ${SUBSCRIPTION_PLANS[planId]?.name_fr || planId} confirmé`,
        message: cancelAtPeriodEnd
          ? `Votre abonnement reste actif jusqu'au ${new Date(periodEnd).toLocaleDateString("fr-FR")} puis ne sera pas renouvelé.`
          : `Votre paiement est confirmé par webhook jusqu'au ${new Date(periodEnd).toLocaleDateString("fr-FR")}.`,
        action_url: "/subscription"
      });
    }
  }
  return updated;
}

function applyStripeOrganizationUpdate(
  userId: string,
  opts: {
    tier?: OrganizationStatsTierId;
    max_codes?: number;
    max_users?: number;
    campaigns_enabled?: boolean;
    can_export?: boolean;
    status: OrganizationAccountRecord["status"];
    paymentStatus: OrganizationAccountRecord["payment_status"];
    customerId?: string | null;
    subscriptionId?: string | null;
    periodEndIso?: string | null;
  }
) {
  const user = findUserById(userId);
  if (!user || !isOrganizationUser(user)) return null;
  const current = ensureOrganizationAccount(user)!;
  const targetTier = opts.tier && ORGANIZATION_STATS_TIERS[opts.tier] ? opts.tier : current.tier;
  const tierDef = ORGANIZATION_STATS_TIERS[targetTier];
  const maxCodes = Math.max(tierDef.included_codes, opts.max_codes ?? current.max_codes);
  const maxUsers = Math.max(tierDef.included_users, opts.max_users ?? current.max_users);
  const campaignsEnabled = opts.campaigns_enabled ?? current.campaigns_enabled ?? tierDef.campaigns_included;
  const canExport = opts.can_export ?? current.can_export ?? tierDef.can_export;
  const quote = computeOrganizationQuote({
    tier: targetTier,
    max_codes: maxCodes,
    max_users: maxUsers,
    campaigns_enabled: campaignsEnabled,
    can_export: canExport,
    custom_price_usd: current.custom_price_usd
  });
  const nowIso = new Date().toISOString();
  const nextSections: StatsCapability[] = Array.from(new Set([
    ...tierDef.capabilities,
    ...(campaignsEnabled ? (["registrations"] as StatsCapability[]) : []),
    ...(canExport ? (["export"] as StatsCapability[]) : [])
  ]));

  const updated: OrganizationAccountRecord = {
    ...current,
    tier: targetTier,
    status: opts.status,
    computed_monthly_price_usd: quote.monthly_usd,
    max_codes: maxCodes,
    max_users: maxUsers,
    campaigns_enabled: campaignsEnabled,
    can_export: canExport,
    exports_limit_monthly: canExport ? Math.max(tierDef.exports_limit_monthly || 25, current.exports_limit_monthly || 25) : 0,
    allowed_sections: nextSections,
    allowed_filters: [...tierDef.allowed_filters],
    expires_at: opts.periodEndIso ?? current.expires_at,
    payment_status: opts.paymentStatus,
    payment_provider: "stripe",
    provider_customer_id: opts.customerId ?? current.provider_customer_id,
    provider_subscription_id: opts.subscriptionId ?? current.provider_subscription_id,
    last_payment_at: opts.paymentStatus === "paid" ? nowIso : current.last_payment_at,
    updated_at: nowIso
  };
  organizationAccounts.set(user.id, updated);
  payments.set(user.id, {
    has_paid: opts.status === "active",
    access_code: user.partner_code || null,
    paid_at: updated.last_payment_at
  });
  return updated;
}

async function handleStripeWebhook(req: any, res: any) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!webhookSecret || !stripeKey) {
    return res.status(503).json({ detail: "Stripe webhook non configuré." });
  }
  const sigHeader = req.headers?.["stripe-signature"];
  if (!sigHeader || typeof sigHeader !== "string" || !Buffer.isBuffer(req.body)) {
    return res.status(400).json({ detail: "Signature Stripe manquante ou invalide." });
  }
  if (!verifyStripeWebhookSignature(req.body, sigHeader, webhookSecret)) {
    return res.status(400).json({ detail: "Signature webhook Stripe invalide." });
  }

  let event: any;
  try {
    event = JSON.parse(req.body.toString("utf8"));
  } catch {
    return res.status(400).json({ detail: "Payload JSON webhook invalide." });
  }

  const eventId = typeof event?.id === "string" ? event.id : "";
  if (eventId) {
    if (processedStripeEvents.has(eventId)) {
      return res.json({ received: true, deduplicated: true });
    }
    processedStripeEvents.add(eventId);
  }

  const obj = event?.data?.object;
  if (!obj) return res.json({ received: true });

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const isPaid = obj.payment_status === "paid" || event.type === "checkout.session.async_payment_succeeded";
    if (!isPaid) {
      return res.json({ received: true, awaiting_async_payment: true });
    }
    const scope = obj.metadata?.scope;
    const userId = obj.metadata?.user_id || obj.client_reference_id;
    const customerId = typeof obj.customer === "string" ? obj.customer : null;
    const subscriptionId = typeof obj.subscription === "string" ? obj.subscription : null;

    if (scope === "organization" && userId) {
      const tier = obj.metadata?.tier as OrganizationStatsTierId;
      applyStripeOrganizationUpdate(userId, {
        tier,
        max_codes: obj.metadata?.max_codes ? Number(obj.metadata.max_codes) : undefined,
        max_users: obj.metadata?.max_users ? Number(obj.metadata.max_users) : undefined,
        campaigns_enabled: obj.metadata?.campaigns_enabled === "true",
        can_export: obj.metadata?.can_export === "true",
        status: "active",
        paymentStatus: "paid",
        customerId,
        subscriptionId,
        periodEndIso: new Date(Date.now() + 31 * DAY_MS).toISOString()
      });
    } else if (userId && ["basic", "standard", "premium", "custom"].includes(obj.metadata?.plan_id)) {
      const planId = obj.metadata.plan_id as SubscriptionPlanId;
      applyStripeSubscriptionUpdate(userId, planId, {
        status: "active",
        paymentStatus: "paid",
        customerId,
        subscriptionId,
        cancelAtPeriodEnd: false,
        eventId,
        notificationNote: `Abonnement ${SUBSCRIPTION_PLANS[planId]?.name_fr || planId} activé`
      });
    }
  } else if (event.type === "checkout.session.async_payment_failed") {
    const scope = obj.metadata?.scope;
    const userId = obj.metadata?.user_id || obj.client_reference_id;
    if (scope === "organization" && userId) {
      applyStripeOrganizationUpdate(userId, {
        status: "pending_payment",
        paymentStatus: "failed"
      });
    } else if (userId) {
      const current = subscriptions.get(userId);
      if (current) {
        applyStripeSubscriptionUpdate(userId, current.plan, {
          status: "payment_failed",
          paymentStatus: "failed",
          eventId
        });
      }
    }
  } else if (event.type === "invoice.payment_succeeded" || event.type === "invoice.paid" || event.type === "invoice.payment_failed") {
    const subId = typeof obj.subscription === "string" ? obj.subscription : null;
    const isSuccess = event.type !== "invoice.payment_failed";
    if (subId) {
      let matched = false;
      for (const rec of subscriptions.values()) {
        if (rec.provider_subscription_id === subId) {
          matched = true;
          const linePeriodEnd = obj.lines?.data?.[0]?.period?.end
            ? new Date(obj.lines.data[0].period.end * 1000).toISOString()
            : rec.current_period_end;
          const linePeriodStart = obj.lines?.data?.[0]?.period?.start
            ? new Date(obj.lines.data[0].period.start * 1000).toISOString()
            : rec.current_period_start;
          const priceId = obj.lines?.data?.[0]?.price?.id || null;
          const nextPlan = resolvePlanFromStripePriceId(priceId) || rec.plan;
          applyStripeSubscriptionUpdate(rec.user_id, nextPlan, {
            status: isSuccess ? "active" : "payment_failed",
            paymentStatus: isSuccess ? "paid" : "failed",
            periodStartIso: linePeriodStart,
            periodEndIso: linePeriodEnd,
            eventId,
            notificationNote: isSuccess
              ? `Renouvellement confirmé (${SUBSCRIPTION_PLANS[nextPlan]?.name_fr || nextPlan})`
              : "Échec du renouvellement automatique Stripe."
          });
          break;
        }
      }
      if (!matched) {
        for (const orgRec of organizationAccounts.values()) {
          if (orgRec.provider_subscription_id === subId) {
            const linePeriodEnd = obj.lines?.data?.[0]?.period?.end
              ? new Date(obj.lines.data[0].period.end * 1000).toISOString()
              : orgRec.expires_at;
            applyStripeOrganizationUpdate(orgRec.user_id, {
              status: isSuccess ? "active" : "pending_payment",
              paymentStatus: isSuccess ? "paid" : "failed",
              periodEndIso: linePeriodEnd
            });
            break;
          }
        }
      }
    }
  } else if (
    event.type === "customer.subscription.created" ||
    event.type === "customer.subscription.updated" ||
    event.type === "customer.subscription.deleted"
  ) {
    const subId = typeof obj.id === "string" ? obj.id : null;
    if (subId) {
      let matched = false;
      for (const rec of subscriptions.values()) {
        if (rec.provider_subscription_id === subId) {
          matched = true;
          const periodEndIso = obj.current_period_end ? new Date(obj.current_period_end * 1000).toISOString() : rec.current_period_end;
          const periodStartIso = obj.current_period_start ? new Date(obj.current_period_start * 1000).toISOString() : rec.current_period_start;
          const priceId = obj.items?.data?.[0]?.price?.id || null;
          const metaPlan = obj.metadata?.plan_id && ["basic", "standard", "premium", "custom"].includes(obj.metadata.plan_id)
            ? (obj.metadata.plan_id as SubscriptionPlanId)
            : null;
          const resolvedPlan = resolvePlanFromStripePriceId(priceId) || metaPlan || rec.plan;

          let mappedStatus: SubscriptionStatus = rec.status;
          let mappedPay: SubscriptionRecord["payment_status"] = rec.payment_status;
          if (event.type === "customer.subscription.deleted" || obj.status === "canceled") {
            mappedStatus = "cancelled";
            mappedPay = "cancelled";
          } else if (obj.status === "active" || obj.status === "trialing") {
            mappedStatus = "active";
            mappedPay = "paid";
          } else if (obj.status === "past_due") {
            mappedStatus = "past_due";
            mappedPay = "past_due";
          } else if (obj.status === "unpaid" || obj.status === "incomplete_expired") {
            mappedStatus = "payment_failed";
            mappedPay = "failed";
          }

          const wasCancelled = rec.status === "cancelled" || rec.cancel_at_period_end;
          const nowCancelAtEnd = Boolean(obj.cancel_at_period_end);
          let note: string | undefined;
          if (resolvedPlan !== rec.plan) {
            note = `Changement de formule vers ${SUBSCRIPTION_PLANS[resolvedPlan]?.name_fr || resolvedPlan} confirmé`;
          } else if (wasCancelled && mappedStatus === "active" && !nowCancelAtEnd) {
            note = "Réactivation de votre abonnement confirmée";
          } else if (nowCancelAtEnd && !rec.cancel_at_period_end) {
            note = "Résiliation programmée en fin de période confirmée";
          }

          applyStripeSubscriptionUpdate(rec.user_id, resolvedPlan, {
            status: mappedStatus,
            paymentStatus: mappedPay,
            periodStartIso,
            periodEndIso,
            cancelAtPeriodEnd: nowCancelAtEnd,
            eventId,
            notificationNote: note
          });
          break;
        }
      }
      if (!matched) {
        for (const orgRec of organizationAccounts.values()) {
          if (orgRec.provider_subscription_id === subId) {
            const periodEndIso = obj.current_period_end ? new Date(obj.current_period_end * 1000).toISOString() : orgRec.expires_at;
            const nextStatus: OrganizationAccountRecord["status"] =
              event.type === "customer.subscription.deleted" || obj.status === "canceled"
                ? "expired"
                : obj.status === "active"
                  ? "active"
                  : "pending_payment";
            const nextPay: OrganizationAccountRecord["payment_status"] =
              nextStatus === "active" ? "paid" : nextStatus === "expired" ? "none" : "failed";
            applyStripeOrganizationUpdate(orgRec.user_id, {
              status: nextStatus,
              paymentStatus: nextPay,
              periodEndIso
            });
            break;
          }
        }
      }
    }
  }

  return res.json({ received: true });
}

app.get("/api/subscriptions/plans", (_req, res) => {
  res.json({
    trial_days: TRIAL_DURATION_DAYS,
    grace_days: storagePolicy.grace_period_days,
    currency: "USD",
    billing_period: "monthly",
    provider_configured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
    payment_providers: getPaymentProvidersInfo(),
    storage_policy: storagePolicy,
    plans: Object.values(SUBSCRIPTION_PLANS)
  });
});

app.get("/api/subscriptions/me", requireAuth, (req: any, res) => {
  const user = req.user;
  if (!isIndividualSubscriber(user)) {
    return res.status(403).json({
      detail: "Les abonnements individuels concernent uniquement les artistes et professionnels (les organisations utilisent un système séparé).",
      code: "INDIVIDUAL_SUBSCRIBERS_ONLY"
    });
  }
  const notifications = syncSubscriptionNotificationsForUser(user);
  const subscription = resolveEffectiveSubscription(user);
  const storage = computeUserStorageSummary(user, true);
  res.json({
    subscription,
    storage,
    storage_policy: storagePolicy,
    notifications_unread_count: notifications.filter((n) => !n.read).length
  });
});

// In-App Trial Lifecycle & Account Notifications
app.get("/api/notifications", requireAuth, (req: any, res) => {
  const user = req.user;
  const list = syncSubscriptionNotificationsForUser(user);
  res.json({
    notifications: list,
    unread_count: list.filter((n) => !n.read).length
  });
});

app.post("/api/notifications/:id/read", requireAuth, (req: any, res) => {
  const user = req.user;
  const list = syncSubscriptionNotificationsForUser(user);
  const updated = list.map((n) => (n.id === req.params.id ? { ...n, read: true } : n));
  inAppNotifications.set(user.id, updated);
  res.json({
    status: "success",
    unread_count: updated.filter((n) => !n.read).length
  });
});

app.post("/api/notifications/read-all", requireAuth, (req: any, res) => {
  const user = req.user;
  const list = syncSubscriptionNotificationsForUser(user);
  const updated = list.map((n) => ({ ...n, read: true }));
  inAppNotifications.set(user.id, updated);
  res.json({
    status: "success",
    unread_count: 0
  });
});

app.post("/api/subscriptions/checkout", requireAuth, requireApproved, writeLimiter, async (req: any, res) => {
  const user = req.user;
  if (!isIndividualSubscriber(user)) {
    return res.status(403).json({
      detail: "Ces abonnements sont réservés aux artistes et professionnels individuels.",
      code: "INDIVIDUAL_SUBSCRIBERS_ONLY"
    });
  }

  if (req.body?.consent_accepted !== true) {
    return res.status(400).json({
      detail: "Votre consentement explicite aux modalités d'abonnement et au paiement via Stripe est requis avant toute redirection.",
      code: "CONSENT_REQUIRED"
    });
  }

  const planId = typeof req.body?.plan === "string" ? req.body.plan.trim() as SubscriptionPlanId : "basic";
  if (!["basic", "standard", "premium", "custom"].includes(planId)) {
    return res.status(400).json({ detail: "Forfait invalide (Basic, Standard, Premium ou Ajustable uniquement)." });
  }

  const sub = resolveEffectiveSubscription(user)!;
  if (planId === "custom" && sub.plan !== "custom") {
    return res.status(403).json({ detail: "Le forfait Ajustable doit d'abord être configuré par l'administration." });
  }

  const stripeSecret = process.env.STRIPE_SECRET_KEY?.trim();
  if (!stripeSecret) {
    return res.status(503).json({
      detail: "Le prestataire de paiement Stripe n'est pas encore configuré côté serveur (STRIPE_SECRET_KEY manquant). L'administration peut activer ou ajuster votre forfait.",
      code: "PAYMENT_PROVIDER_NOT_CONFIGURED"
    });
  }

  const planDef = SUBSCRIPTION_PLANS[planId];
  const authoritativePriceUsd = planId === "custom" ? (sub.custom_price_usd ?? 0) : (planDef.price_usd || 0);
  if (authoritativePriceUsd <= 0) {
    return res.status(400).json({ detail: "Ce forfait sur mesure doit avoir un tarif mensuel supérieur à 0 $ ou être activé par l'administration." });
  }

  const baseUrl = resolveSafeBaseUrl(req);
  const priceEnvMap: Record<string, string | undefined> = {
    basic: process.env.STRIPE_PRICE_BASIC?.trim(),
    standard: process.env.STRIPE_PRICE_STANDARD?.trim(),
    premium: process.env.STRIPE_PRICE_PREMIUM?.trim()
  };

  const form = new URLSearchParams();
  form.set("mode", "subscription");
  form.set("success_url", `${baseUrl}/subscription?session_id={CHECKOUT_SESSION_ID}`);
  form.set("cancel_url", `${baseUrl}/subscription?cancelled=1`);
  form.set("customer_email", user.email);
  form.set("client_reference_id", user.id);
  form.set("metadata[user_id]", user.id);
  form.set("metadata[plan_id]", planId);

  const configuredPriceId = priceEnvMap[planId];
  if (configuredPriceId) {
    form.set("line_items[0][price]", configuredPriceId);
    form.set("line_items[0][quantity]", "1");
  } else {
    form.set("line_items[0][price_data][currency]", "usd");
    form.set("line_items[0][price_data][unit_amount]", String(Math.round(authoritativePriceUsd * 100)));
    form.set("line_items[0][price_data][recurring][interval]", "month");
    form.set("line_items[0][price_data][product_data][name]", `ArtConnectAfrica - ${planDef.name_fr}`);
    form.set("line_items[0][quantity]", "1");
  }

  try {
    const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${stripeSecret}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: form.toString()
    });
    const stripeData: any = await stripeRes.json();
    if (!stripeRes.ok || !stripeData?.url) {
      return res.status(502).json({ detail: "Impossible de créer la session de paiement Stripe." });
    }
    return res.json({ checkout_url: stripeData.url, session_id: stripeData.id, mode: "stripe" });
  } catch {
    return res.status(502).json({ detail: "Erreur de communication avec le prestataire de paiement." });
  }
});

app.post("/api/subscriptions/verify-session", requireAuth, writeLimiter, async (req: any, res) => {
  const user = req.user;
  if (!isIndividualSubscriber(user)) {
    return res.status(403).json({ detail: "Non applicable à ce type de compte." });
  }
  const sessionId = typeof req.body?.session_id === "string" ? req.body.session_id.trim() : "";
  if (!sessionId || !/^cs_[a-zA-Z0-9_]+$/.test(sessionId)) {
    return res.status(400).json({ detail: "Identifiant de session invalide." });
  }
  const stripeSecret = process.env.STRIPE_SECRET_KEY?.trim();
  if (!stripeSecret) {
    return res.status(503).json({ detail: "Prestataire de paiement non configuré.", code: "PAYMENT_PROVIDER_NOT_CONFIGURED" });
  }

  try {
    const stripeRes = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
      headers: { Authorization: `Bearer ${stripeSecret}` }
    });
    const session: any = await stripeRes.json();
    if (!stripeRes.ok) {
      return res.status(400).json({ detail: "Session de paiement introuvable." });
    }
    if ((session.metadata?.user_id || session.client_reference_id) !== user.id) {
      return res.status(403).json({ detail: "Cette session de paiement n'appartient pas à votre compte." });
    }

    // Strictly read-only: NEVER self-activate from browser return; only webhook updates subscription state
    const effective = resolveEffectiveSubscription(user);
    const webhookConfirmed = Boolean(
      effective &&
        effective.status === "active" &&
        effective.payment_status === "paid" &&
        effective.payment_provider === "stripe"
    );

    return res.json({
      confirmed: webhookConfirmed,
      pending_webhook: !webhookConfirmed && (session.payment_status === "paid" || session.status === "complete"),
      stripe_session_status: session.status || null,
      stripe_payment_status: session.payment_status || null,
      detail: webhookConfirmed
        ? "Paiement confirmé par notification serveur webhook."
        : "Redirection détectée. L'activation du compte attend la confirmation cryptographique du webhook Stripe côté serveur.",
      subscription: effective,
      storage: computeUserStorageSummary(user, true)
    });
  } catch {
    return res.status(502).json({ detail: "Erreur lors de la vérification du statut de session." });
  }
});

app.post("/api/subscriptions/cancel", requireAuth, writeLimiter, async (req: any, res) => {
  const user = req.user;
  if (!isIndividualSubscriber(user)) {
    return res.status(403).json({ detail: "Non applicable à ce type de compte." });
  }
  const sub = ensureUserSubscription(user)!;
  const nowIso = new Date().toISOString();
  const stripeSecret = process.env.STRIPE_SECRET_KEY?.trim();

  if (sub.provider_subscription_id && stripeSecret) {
    try {
      const form = new URLSearchParams();
      form.set("cancel_at_period_end", "true");
      const stripeRes = await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(sub.provider_subscription_id)}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${stripeSecret}`,
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: form.toString()
      });
      if (!stripeRes.ok) {
        return res.status(502).json({ detail: "Impossible de programmer la résiliation auprès de Stripe." });
      }
      sub.cancel_at_period_end = true;
      sub.next_renewal_at = null;
      sub.updated_at = nowIso;
      subscriptions.set(user.id, sub);
      return res.json({
        cancel_at_period_end: true,
        detail: "Résiliation programmée en fin de période. Vos fichiers restent conservés.",
        subscription: resolveEffectiveSubscription(user),
        storage: computeUserStorageSummary(user, true)
      });
    } catch {
      return res.status(502).json({ detail: "Erreur de communication avec Stripe." });
    }
  }

  sub.status = "cancelled";
  sub.payment_status = "cancelled";
  sub.next_renewal_at = null;
  sub.cancel_at_period_end = false;
  sub.cancelled_at = nowIso;
  sub.updated_at = nowIso;
  subscriptions.set(user.id, sub);

  return res.json({
    cancel_at_period_end: false,
    detail: "Abonnement annulé. Aucun fichier n'a été supprimé.",
    subscription: resolveEffectiveSubscription(user),
    storage: computeUserStorageSummary(user, true)
  });
});

app.post("/api/subscriptions/change-plan", requireAuth, requireApproved, writeLimiter, async (req: any, res) => {
  const user = req.user;
  if (!isIndividualSubscriber(user)) {
    return res.status(403).json({ detail: "Réservé aux artistes et professionnels individuels." });
  }
  if (req.body?.consent_accepted !== true) {
    return res.status(400).json({ detail: "Consentement explicite requis avant modification de formule.", code: "CONSENT_REQUIRED" });
  }

  const targetPlan = typeof req.body?.plan === "string" ? req.body.plan.trim() as SubscriptionPlanId : "basic";
  if (!["basic", "standard", "premium", "custom"].includes(targetPlan)) {
    return res.status(400).json({ detail: "Formule cible invalide." });
  }

  const sub = resolveEffectiveSubscription(user)!;
  if (targetPlan === "custom" && sub.plan !== "custom") {
    return res.status(403).json({ detail: "Le forfait Ajustable doit être configuré par l'administration." });
  }

  const stripeSecret = process.env.STRIPE_SECRET_KEY?.trim();
  if (!stripeSecret) {
    return res.status(503).json({
      detail: "Stripe n'est pas configuré côté serveur (STRIPE_SECRET_KEY manquant). Le changement de formule payant est désactivé.",
      code: "PAYMENT_PROVIDER_NOT_CONFIGURED",
      payment_providers: getPaymentProvidersInfo()
    });
  }

  const priceEnvMap: Record<string, string | undefined> = {
    basic: process.env.STRIPE_PRICE_BASIC?.trim(),
    standard: process.env.STRIPE_PRICE_STANDARD?.trim(),
    premium: process.env.STRIPE_PRICE_PREMIUM?.trim()
  };
  const targetPriceId = priceEnvMap[targetPlan];

  if (sub.provider_subscription_id && sub.status === "active" && targetPriceId) {
    try {
      const subFetch = await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(sub.provider_subscription_id)}`, {
        headers: { Authorization: `Bearer ${stripeSecret}` }
      });
      const subJson: any = await subFetch.json();
      const itemId = subJson?.items?.data?.[0]?.id;
      if (subFetch.ok && itemId) {
        const form = new URLSearchParams();
        form.set("items[0][id]", itemId);
        form.set("items[0][price]", targetPriceId);
        form.set("proration_behavior", "create_prorations");
        form.set("cancel_at_period_end", "false");
        form.set("metadata[plan_id]", targetPlan);
        form.set("metadata[user_id]", user.id);

        const updateRes = await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(sub.provider_subscription_id)}`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${stripeSecret}`,
            "Content-Type": "application/x-www-form-urlencoded"
          },
          body: form.toString()
        });
        if (updateRes.ok) {
          return res.json({
            mode: "stripe_prorated_update",
            pending_webhook: true,
            detail: "Demande de changement de formule transmise à Stripe. La mise à jour effective s'appliquera dès réception du webhook confirmé.",
            subscription: resolveEffectiveSubscription(user)
          });
        }
      }
    } catch {
      return res.status(502).json({ detail: "Erreur lors de la mise à jour de l'abonnement Stripe." });
    }
  }

  const planDef = SUBSCRIPTION_PLANS[targetPlan];
  const priceUsd = targetPlan === "custom" ? (sub.custom_price_usd ?? 0) : (planDef.price_usd || 0);
  if (priceUsd <= 0) {
    return res.status(400).json({ detail: "Montant mensuel invalide pour ce forfait." });
  }

  const baseUrl = resolveSafeBaseUrl(req);
  const form = new URLSearchParams();
  form.set("mode", "subscription");
  form.set("success_url", `${baseUrl}/subscription?session_id={CHECKOUT_SESSION_ID}`);
  form.set("cancel_url", `${baseUrl}/subscription?cancelled=1`);
  form.set("customer_email", user.email);
  form.set("client_reference_id", user.id);
  form.set("metadata[user_id]", user.id);
  form.set("metadata[plan_id]", targetPlan);
  if (targetPriceId) {
    form.set("line_items[0][price]", targetPriceId);
    form.set("line_items[0][quantity]", "1");
  } else {
    form.set("line_items[0][price_data][currency]", "usd");
    form.set("line_items[0][price_data][unit_amount]", String(Math.round(priceUsd * 100)));
    form.set("line_items[0][price_data][recurring][interval]", "month");
    form.set("line_items[0][price_data][product_data][name]", `ArtConnectAfrica - ${planDef.name_fr}`);
    form.set("line_items[0][quantity]", "1");
  }

  try {
    const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${stripeSecret}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: form.toString()
    });
    const stripeData: any = await stripeRes.json();
    if (!stripeRes.ok || !stripeData?.url) {
      return res.status(502).json({ detail: "Impossible de créer la session Stripe pour le changement de formule." });
    }
    return res.json({ checkout_url: stripeData.url, session_id: stripeData.id, mode: "stripe" });
  } catch {
    return res.status(502).json({ detail: "Erreur de communication avec Stripe." });
  }
});

app.post("/api/subscriptions/reactivate", requireAuth, requireApproved, writeLimiter, async (req: any, res) => {
  const user = req.user;
  if (!isIndividualSubscriber(user)) {
    return res.status(403).json({ detail: "Réservé aux artistes et professionnels individuels." });
  }
  if (req.body?.consent_accepted !== true) {
    return res.status(400).json({ detail: "Votre consentement explicite est requis pour réactiver l'abonnement.", code: "CONSENT_REQUIRED" });
  }

  const sub = resolveEffectiveSubscription(user)!;
  const stripeSecret = process.env.STRIPE_SECRET_KEY?.trim();
  if (!stripeSecret) {
    return res.status(503).json({
      detail: "Stripe n'est pas configuré côté serveur (STRIPE_SECRET_KEY manquant). La réactivation en ligne est désactivée.",
      code: "PAYMENT_PROVIDER_NOT_CONFIGURED",
      payment_providers: getPaymentProvidersInfo()
    });
  }

  if (sub.provider_subscription_id && sub.cancel_at_period_end && sub.status === "active") {
    try {
      const form = new URLSearchParams();
      form.set("cancel_at_period_end", "false");
      const stripeRes = await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(sub.provider_subscription_id)}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${stripeSecret}`,
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: form.toString()
      });
      if (!stripeRes.ok) {
        return res.status(502).json({ detail: "Impossible de réactiver l'abonnement auprès de Stripe." });
      }
      sub.cancel_at_period_end = false;
      sub.next_renewal_at = sub.current_period_end;
      sub.updated_at = new Date().toISOString();
      subscriptions.set(user.id, sub);
      return res.json({
        mode: "stripe_reactivated",
        pending_webhook: true,
        detail: "Réactivation transmise à Stripe et en attente de confirmation webhook.",
        subscription: resolveEffectiveSubscription(user)
      });
    } catch {
      return res.status(502).json({ detail: "Erreur de communication avec Stripe." });
    }
  }

  const requestedPlan = typeof req.body?.plan === "string" && ["basic", "standard", "premium", "custom"].includes(req.body.plan)
    ? (req.body.plan as SubscriptionPlanId)
    : (sub.plan !== "trial" ? sub.plan : "basic");
  if (requestedPlan === "custom" && sub.plan !== "custom") {
    return res.status(403).json({ detail: "Le forfait Ajustable doit être configuré par l'administration." });
  }

  const planDef = SUBSCRIPTION_PLANS[requestedPlan];
  const priceUsd = requestedPlan === "custom" ? (sub.custom_price_usd ?? 0) : (planDef.price_usd || 0);
  if (priceUsd <= 0) {
    return res.status(400).json({ detail: "Tarif mensuel invalide pour la réactivation." });
  }

  const baseUrl = resolveSafeBaseUrl(req);
  const priceEnvMap: Record<string, string | undefined> = {
    basic: process.env.STRIPE_PRICE_BASIC?.trim(),
    standard: process.env.STRIPE_PRICE_STANDARD?.trim(),
    premium: process.env.STRIPE_PRICE_PREMIUM?.trim()
  };
  const configuredPriceId = priceEnvMap[requestedPlan];
  const form = new URLSearchParams();
  form.set("mode", "subscription");
  form.set("success_url", `${baseUrl}/subscription?session_id={CHECKOUT_SESSION_ID}`);
  form.set("cancel_url", `${baseUrl}/subscription?cancelled=1`);
  form.set("customer_email", user.email);
  form.set("client_reference_id", user.id);
  form.set("metadata[user_id]", user.id);
  form.set("metadata[plan_id]", requestedPlan);
  if (configuredPriceId) {
    form.set("line_items[0][price]", configuredPriceId);
    form.set("line_items[0][quantity]", "1");
  } else {
    form.set("line_items[0][price_data][currency]", "usd");
    form.set("line_items[0][price_data][unit_amount]", String(Math.round(priceUsd * 100)));
    form.set("line_items[0][price_data][recurring][interval]", "month");
    form.set("line_items[0][price_data][product_data][name]", `ArtConnectAfrica - ${planDef.name_fr}`);
    form.set("line_items[0][quantity]", "1");
  }

  try {
    const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${stripeSecret}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: form.toString()
    });
    const stripeData: any = await stripeRes.json();
    if (!stripeRes.ok || !stripeData?.url) {
      return res.status(502).json({ detail: "Impossible de démarrer la réactivation via Stripe." });
    }
    return res.json({ checkout_url: stripeData.url, session_id: stripeData.id, mode: "stripe" });
  } catch {
    return res.status(502).json({ detail: "Erreur de communication avec Stripe." });
  }
});

// Organization Statistics Plans, Checkout & Partner Codes (Separate from Individual Plans)
app.get("/api/organization/plans", (_req, res) => {
  res.json({
    currency: "USD",
    billing_period: "monthly",
    tiers: Object.values(ORGANIZATION_STATS_TIERS),
    addons: ORG_PRICING_ADDONS,
    payment_providers: getPaymentProvidersInfo()
  });
});

app.get("/api/organization/me", requireAuth, (req: any, res) => {
  const user = req.user;
  if (!isOrganizationUser(user) && user.role !== "admin") {
    return res.status(403).json({ detail: "Accès réservé aux organisations et partenaires." });
  }
  const org = resolveEffectiveOrganizationAccount(user);
  const codes = getPartnerCodesForOrg(user.id);
  for (const c of codes) syncPartnerCodeCounters(c.code);
  const quote = org
    ? computeOrganizationQuote({
        tier: org.tier,
        max_codes: org.max_codes,
        max_users: org.max_users,
        campaigns_enabled: org.campaigns_enabled,
        can_export: org.can_export,
        custom_price_usd: org.custom_price_usd
      })
    : null;
  res.json({
    organization_account: org,
    quote,
    partner_codes: getPartnerCodesForOrg(user.id),
    payment_providers: getPaymentProvidersInfo()
  });
});

app.post("/api/organization/checkout", requireAuth, requireApproved, writeLimiter, async (req: any, res) => {
  const user = req.user;
  if (!isOrganizationUser(user)) {
    return res.status(403).json({
      detail: "Ce tunnel est exclusivement réservé aux organisations, institutions et partenaires (système séparé des comptes individuels).",
      code: "ORGANIZATION_ONLY"
    });
  }
  if (req.body?.consent_accepted !== true) {
    return res.status(400).json({
      detail: "Votre consentement explicite au tarif, à la devise (USD), à la périodicité mensuelle et aux conditions de paiement est requis.",
      code: "CONSENT_REQUIRED"
    });
  }

  const tier = typeof req.body?.tier === "string" ? req.body.tier.trim() as OrganizationStatsTierId : "basic";
  if (!["basic", "standard", "premium", "custom"].includes(tier)) {
    return res.status(400).json({ detail: "Niveau statistique organisation invalide pour le paiement (Basic, Standard, Premium ou Ajustable)." });
  }

  const currentOrg = ensureOrganizationAccount(user)!;
  if (tier === "custom" && currentOrg.tier !== "custom") {
    return res.status(403).json({ detail: "La formule Ajustable Organisation doit être configurée au préalable par l'administration." });
  }

  const tierDef = ORGANIZATION_STATS_TIERS[tier];
  const maxCodes = Math.max(tierDef.included_codes, Math.min(200, Math.round(Number(req.body?.max_codes ?? tierDef.included_codes))));
  const maxUsers = Math.max(tierDef.included_users, Math.min(200, Math.round(Number(req.body?.max_users ?? tierDef.included_users))));
  const campaignsEnabled = tierDef.campaigns_included || req.body?.campaigns_enabled === true;
  const canExport = tierDef.can_export || req.body?.can_export === true;
  const quote = computeOrganizationQuote({
    tier,
    max_codes: maxCodes,
    max_users: maxUsers,
    campaigns_enabled: campaignsEnabled,
    can_export: canExport,
    custom_price_usd: currentOrg.custom_price_usd
  });

  if (quote.monthly_usd <= 0) {
    return res.status(400).json({ detail: "Le montant mensuel de la licence organisation doit être supérieur à 0 $." });
  }

  const stripeSecret = process.env.STRIPE_SECRET_KEY?.trim();
  if (!stripeSecret) {
    return res.status(503).json({
      detail: "Aucun prestataire de paiement en ligne (Stripe ou PSP Cameroun/CEMAC) n'est configuré côté serveur. L'interface reste désactivée.",
      code: "PAYMENT_PROVIDER_NOT_CONFIGURED",
      quote,
      payment_providers: getPaymentProvidersInfo()
    });
  }

  const baseUrl = resolveSafeBaseUrl(req);
  const form = new URLSearchParams();
  form.set("mode", "subscription");
  form.set("success_url", `${baseUrl}/checkout?session_id={CHECKOUT_SESSION_ID}`);
  form.set("cancel_url", `${baseUrl}/checkout?cancelled=1`);
  form.set("customer_email", user.email);
  form.set("client_reference_id", user.id);
  form.set("metadata[scope]", "organization");
  form.set("metadata[user_id]", user.id);
  form.set("metadata[tier]", tier);
  form.set("metadata[max_codes]", String(maxCodes));
  form.set("metadata[max_users]", String(maxUsers));
  form.set("metadata[campaigns_enabled]", String(campaignsEnabled));
  form.set("metadata[can_export]", String(canExport));
  form.set("line_items[0][price_data][currency]", "usd");
  form.set("line_items[0][price_data][unit_amount]", String(Math.round(quote.monthly_usd * 100)));
  form.set("line_items[0][price_data][recurring][interval]", "month");
  form.set("line_items[0][price_data][product_data][name]", `ArtConnectAfrica - ${tierDef.name_fr} (${maxCodes} codes, ${maxUsers} utilisateurs)`);
  form.set("line_items[0][quantity]", "1");

  try {
    const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${stripeSecret}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: form.toString()
    });
    const stripeData: any = await stripeRes.json();
    if (!stripeRes.ok || !stripeData?.url) {
      return res.status(502).json({ detail: "Impossible de créer la session Stripe pour l'organisation." });
    }
    return res.json({ checkout_url: stripeData.url, session_id: stripeData.id, mode: "stripe", quote });
  } catch {
    return res.status(502).json({ detail: "Erreur de communication avec Stripe." });
  }
});

app.post("/api/organization/verify-session", requireAuth, writeLimiter, async (req: any, res) => {
  const user = req.user;
  if (!isOrganizationUser(user)) {
    return res.status(403).json({ detail: "Réservé aux comptes organisation." });
  }
  const sessionId = typeof req.body?.session_id === "string" ? req.body.session_id.trim() : "";
  if (!sessionId || !/^cs_[a-zA-Z0-9_]+$/.test(sessionId)) {
    return res.status(400).json({ detail: "Identifiant de session invalide." });
  }
  const stripeSecret = process.env.STRIPE_SECRET_KEY?.trim();
  if (!stripeSecret) {
    return res.status(503).json({ detail: "Prestataire de paiement non configuré.", code: "PAYMENT_PROVIDER_NOT_CONFIGURED" });
  }
  try {
    const stripeRes = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
      headers: { Authorization: `Bearer ${stripeSecret}` }
    });
    const session: any = await stripeRes.json();
    if (!stripeRes.ok) {
      return res.status(400).json({ detail: "Session introuvable." });
    }
    if ((session.metadata?.user_id || session.client_reference_id) !== user.id) {
      return res.status(403).json({ detail: "Session non autorisée pour ce compte." });
    }
    const org = resolveEffectiveOrganizationAccount(user);
    const confirmed = Boolean(org?.is_access_active && org.payment_provider === "stripe");
    return res.json({
      confirmed,
      pending_webhook: !confirmed && (session.payment_status === "paid" || session.status === "complete"),
      organization_account: org
    });
  } catch {
    return res.status(502).json({ detail: "Erreur lors de la vérification de session." });
  }
});

app.get("/api/organization/codes", requireAuth, requireApproved, (req: any, res) => {
  const user = req.user;
  if (!isOrganizationUser(user) && user.role !== "admin") {
    return res.status(403).json({ detail: "Accès réservé aux organisations et partenaires." });
  }
  const codes = getPartnerCodesForOrg(user.id);
  for (const c of codes) syncPartnerCodeCounters(c.code);
  res.json({
    codes: getPartnerCodesForOrg(user.id),
    organization_account: resolveEffectiveOrganizationAccount(user),
    anonymized: true
  });
});

// Unified Storage & File Recovery Routes
app.get("/api/storage/usage", requireAuth, (req: any, res) => {
  const summary = computeUserStorageSummary(req.user, true);
  res.json(summary);
});

app.get("/api/storage/files/:fileId/download", requireAuth, (req: any, res) => {
  const rec = storedFiles.get(req.params.fileId);
  if (!rec) {
    return res.status(404).json({ detail: "Fichier introuvable." });
  }
  if (rec.owner_id !== req.user.id && req.user.role !== "admin") {
    return res.status(403).json({ detail: "Accès refusé à ce fichier." });
  }
  const baseUploads = path.resolve(uploadsDir);
  const fullPath = path.resolve(path.join(uploadsDir, rec.filename));
  if (fullPath === baseUploads || !fullPath.startsWith(`${baseUploads}${path.sep}`)) {
    return res.status(404).json({ detail: "Fichier introuvable sur le stockage." });
  }
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  if (!fs.existsSync(fullPath)) {
    void streamUploadFromR2(rec.filename, res, rec.original_name).then((served) => {
      if (!served && !res.headersSent) {
        res.status(404).json({ detail: "Fichier introuvable sur le stockage." });
      }
    });
    return;
  }
  return res.download(fullPath, rec.original_name);
});

app.patch("/api/storage/files/:fileId", requireAuth, writeLimiter, (req: any, res) => {
  const rec = storedFiles.get(req.params.fileId);
  if (!rec) {
    return res.status(404).json({ detail: "Fichier introuvable." });
  }
  if (rec.owner_id !== req.user.id && req.user.role !== "admin") {
    return res.status(403).json({ detail: "Modification non autorisée sur ce fichier." });
  }
  if (typeof req.body?.is_private === "boolean") {
    rec.is_private = req.body.is_private;
    const owner = findUserById(rec.owner_id);
    if (owner?.portfolio) {
      for (const bucket of ["images", "videos", "documents"] as const) {
        if (Array.isArray(owner.portfolio[bucket])) {
          owner.portfolio[bucket] = owner.portfolio[bucket].map((item: any) =>
            (item.file_id === rec.id || canonicalLocalUploadUrl(item.url) === rec.url)
              ? { ...item, is_private: rec.is_private }
              : item
          );
        }
      }
      users.set(owner.email, owner);
    }
    storedFiles.set(rec.id, rec);
  }
  res.json({
    id: rec.id,
    url: rec.url,
    original_name: rec.original_name,
    is_private: rec.is_private,
    size_bytes: rec.size_bytes
  });
});

app.delete("/api/storage/files/:fileId", requireAuth, writeLimiter, (req: any, res) => {
  const rec = storedFiles.get(req.params.fileId);
  if (!rec) {
    return res.status(404).json({ detail: "Fichier introuvable." });
  }
  if (rec.owner_id !== req.user.id && req.user.role !== "admin") {
    return res.status(403).json({ detail: "Suppression non autorisée sur ce fichier." });
  }
  const refs = getFileReferenceLocations(rec.url);
  if (refs.length > 0) {
    return res.status(409).json({
      detail: "Ce fichier est encore référencé ailleurs et ne peut pas être supprimé tant qu'il est utilisé.",
      references_count: refs.length,
      references: refs.map((r) => ({ type: r.type, id: r.id, label: r.label }))
    });
  }
  if (isFileRetentionLocked(rec)) {
    return res.status(423).json({
      detail: "Ce fichier est protégé par la politique de conservation et ne peut pas être supprimé actuellement.",
      retention_locked_until: rec.retention_locked_until
    });
  }
  removeUploadedFileSafe(path.join(uploadsDir, rec.filename));
  storedFiles.delete(rec.id);
  res.json({ status: "success" });
});

// Admin Routes
app.get("/api/admin/pending-approvals", requireAuth, requireAdmin, (req, res) => {
  const pending = Array.from(users.values()).filter(u => u.approval_status === "pending");
  res.json(pending.map((u: any) => sanitizeUser(u, "admin")));
});

app.get("/api/admin/institutions", requireAuth, requireAdmin, (req, res) => {
  const institutions = Array.from(users.values()).filter(u => isOrganizationUser(u));
  const enriched = institutions.map((u: any) => {
    const orgAccount = resolveEffectiveOrganizationAccount(u);
    const codes = getPartnerCodesForOrg(u.id);
    for (const c of codes) syncPartnerCodeCounters(c.code);
    const quote = orgAccount
      ? computeOrganizationQuote({
          tier: orgAccount.tier,
          max_codes: orgAccount.max_codes,
          max_users: orgAccount.max_users,
          campaigns_enabled: orgAccount.campaigns_enabled,
          can_export: orgAccount.can_export,
          custom_price_usd: orgAccount.custom_price_usd
        })
      : null;
    return {
      ...sanitizeUser(u, "admin"),
      organization_account: orgAccount,
      partner_codes: getPartnerCodesForOrg(u.id),
      billing_quote: quote
    };
  });
  res.json(enriched);
});

app.post("/api/admin/create-partner", requireAuth, requireAdmin, writeLimiter, async (req, res) => {
  const rawEmail = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
    return res.status(400).json({ detail: "Valid email required" });
  }
  if (users.has(rawEmail)) {
    return res.status(400).json({ detail: "Email already registered" });
  }

  const rawPassword = typeof req.body?.password === "string" ? req.body.password : "";
  if (rawPassword && (rawPassword.length < 6 || rawPassword.length > 128)) {
    return res.status(400).json({ detail: "Le mot de passe doit contenir entre 6 et 128 caractères." });
  }
  const passwordToHash = rawPassword || crypto.randomBytes(16).toString("hex");

  const rawRole = typeof req.body?.role === "string" ? req.body.role.trim() : "partenaire";
  const safeRole = rawRole === "personne_morale" || rawRole === "partenaire" ? rawRole : "partenaire";

  let safeWebsite = "";
  if (typeof req.body?.website === "string" && req.body.website.trim()) {
    const validatedUrl = sanitizeSafeHttpUrl(req.body.website.trim());
    if (!validatedUrl) {
      return res.status(400).json({ detail: "URL de site web invalide." });
    }
    safeWebsite = validatedUrl;
  }

  const organization_name =
    (typeof req.body?.organization_name === "string" ? req.body.organization_name.trim() : "") ||
    "Partner Institution";
  const country = typeof req.body?.country === "string" && req.body.country.trim() ? req.body.country.trim() : "Morocco";
  const city = typeof req.body?.city === "string" ? req.body.city.trim() : "";
  const subregion = typeof req.body?.subregion === "string" && req.body.subregion.trim() ? req.body.subregion.trim() : "North Africa";
  const bio = typeof req.body?.bio === "string" ? req.body.bio.trim() : "";
  const additional_info = typeof req.body?.additional_info === "string" ? req.body.additional_info.trim() : "";

  const requestedTier = typeof req.body?.tier === "string" && ["partenaire", "basic", "standard", "premium", "custom"].includes(req.body.tier)
    ? (req.body.tier as OrganizationStatsTierId)
    : "partenaire";
  const tierDef = ORGANIZATION_STATS_TIERS[requestedTier];

  const userId = uuidv4();
  const partner_code = "INST-" + crypto.randomBytes(4).toString("hex").toUpperCase();
  const hashedPassword = await bcrypt.hash(passwordToHash, 10);

  const newPartner = {
    id: userId,
    slug: makeUniqueUserSlug(`${organization_name}-${city}`, userId),
    email: rawEmail,
    password: hashedPassword,
    organization_name: organization_name.slice(0, 200),
    country,
    city: city.slice(0, 120),
    subregion,
    bio: bio.slice(0, 10000),
    website: safeWebsite,
    additional_info: additional_info.slice(0, 5000),
    role: safeRole,
    account_type: "partner",
    approval_status: "approved",
    partner_code,
    created_at: new Date().toISOString(),
    avatar: `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(organization_name || "Partner")}`
  };

  users.set(newPartner.email, newPartner);

  const maxCodes = Math.max(1, Number(req.body?.max_codes ?? tierDef.included_codes));
  const maxUsers = Math.max(1, Number(req.body?.max_users ?? tierDef.included_users));
  const canExport = typeof req.body?.can_export === "boolean" ? req.body.can_export : tierDef.can_export;
  const campaignsEnabled = typeof req.body?.campaigns_enabled === "boolean" ? req.body.campaigns_enabled : tierDef.campaigns_included;
  const customPriceUsd = typeof req.body?.custom_price_usd === "number" ? req.body.custom_price_usd : null;
  const expiresAt = typeof req.body?.expires_at === "string" && req.body.expires_at ? req.body.expires_at : null;
  const quote = computeOrganizationQuote({
    tier: requestedTier,
    max_codes: maxCodes,
    max_users: maxUsers,
    campaigns_enabled: campaignsEnabled,
    can_export: canExport,
    custom_price_usd: customPriceUsd
  });

  const orgRec: OrganizationAccountRecord = {
    user_id: userId,
    tier: requestedTier,
    status: "active",
    billing_period: "monthly",
    currency: "USD",
    custom_price_usd: customPriceUsd,
    computed_monthly_price_usd: quote.monthly_usd,
    max_codes: maxCodes,
    campaigns_enabled: campaignsEnabled,
    can_export: canExport,
    exports_limit_monthly: canExport ? (tierDef.exports_limit_monthly || 25) : 0,
    exports_used_this_month: 0,
    max_users: maxUsers,
    authorized_users_count: 1,
    allowed_sections: Array.from(new Set([
      ...tierDef.capabilities,
      ...(campaignsEnabled ? (["registrations"] as StatsCapability[]) : []),
      ...(canExport ? (["export"] as StatsCapability[]) : [])
    ])),
    allowed_filters: [...tierDef.allowed_filters],
    allowed_indicators: ["members", "campaigns", "disciplines", "geography", "activity"],
    country_scope: country || null,
    expires_at: expiresAt,
    payment_status: "admin_granted",
    payment_provider: "admin_manual",
    provider_customer_id: null,
    provider_subscription_id: null,
    last_payment_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  organizationAccounts.set(userId, orgRec);

  registerPartnerCodeRecord({
    code: partner_code,
    organization_user_id: userId,
    label: "Code principal",
    campaign_name: typeof req.body?.campaign_name === "string" && req.body.campaign_name.trim()
      ? req.body.campaign_name.trim().slice(0, 120)
      : `${organization_name} - Campagne principale`,
    target_country: country || null,
    expires_at: expiresAt
  });

  payments.set(userId, {
    has_paid: true,
    access_code: partner_code,
    paid_at: new Date().toISOString()
  });

  res.json({
    status: "success",
    partner_code,
    user: sanitizeUser(newPartner, "admin"),
    organization_account: resolveEffectiveOrganizationAccount(newPartner)
  });
});

app.post("/api/admin/institutions/:id/regenerate-code", requireAuth, requireAdmin, writeLimiter, async (req, res) => {
  const { id } = req.params;
  const foundUser = findUserById(id);
  if (!foundUser) {
    return res.status(404).json({ detail: "Institution not found" });
  }

  const new_partner_code = "INST-" + crypto.randomBytes(4).toString("hex").toUpperCase();
  foundUser.partner_code = new_partner_code;
  users.set(foundUser.email, foundUser);

  registerPartnerCodeRecord({
    code: new_partner_code,
    organization_user_id: foundUser.id,
    label: "Code régénéré",
    campaign_name: foundUser.organization_name || "Campagne principale",
    target_country: foundUser.country || null
  });

  const org = ensureOrganizationAccount(foundUser);
  payments.set(foundUser.id, {
    has_paid: org?.status === "active",
    access_code: new_partner_code,
    paid_at: org?.last_payment_at || new Date().toISOString()
  });

  res.json({ status: "success", partner_code: new_partner_code });
});

app.put("/api/admin/organizations/:userId", requireAuth, requireAdmin, writeLimiter, (req, res) => {
  const user = findUserById(req.params.userId);
  if (!user || !isOrganizationUser(user)) {
    return res.status(404).json({ detail: "Organisation introuvable." });
  }

  const current = ensureOrganizationAccount(user)!;
  const body = req.body && typeof req.body === "object" ? req.body : {};

  if (body.tier !== undefined) {
    if (!["partenaire", "basic", "standard", "premium", "custom"].includes(body.tier)) {
      return res.status(400).json({ detail: "Niveau statistique invalide." });
    }
    const prevTier = current.tier;
    current.tier = body.tier;
    if (body.tier !== prevTier && body.allowed_sections === undefined) {
      const tierDef = ORGANIZATION_STATS_TIERS[current.tier];
      current.allowed_sections = [...tierDef.capabilities];
      current.allowed_filters = [...tierDef.allowed_filters];
      if (body.max_codes === undefined) current.max_codes = tierDef.included_codes;
      if (body.max_users === undefined) current.max_users = tierDef.included_users;
      if (body.can_export === undefined) current.can_export = tierDef.can_export;
      if (body.exports_limit_monthly === undefined) current.exports_limit_monthly = tierDef.exports_limit_monthly;
      if (body.campaigns_enabled === undefined) current.campaigns_enabled = tierDef.campaigns_included;
    }
  }

  if (body.status !== undefined) {
    if (!["pending_payment", "active", "suspended", "expired"].includes(body.status)) {
      return res.status(400).json({ detail: "Statut organisation invalide." });
    }
    current.status = body.status;
    if (body.status === "active" && current.payment_status === "none") {
      current.payment_status = "admin_granted";
      current.payment_provider = "admin_manual";
      current.last_payment_at = new Date().toISOString();
    }
  }

  if (body.custom_price_usd !== undefined) {
    current.custom_price_usd = body.custom_price_usd === null || body.custom_price_usd === ""
      ? null
      : Math.max(0, Number(body.custom_price_usd) || 0);
  }
  if (body.max_codes !== undefined) {
    current.max_codes = Math.max(1, Math.min(500, Math.round(Number(body.max_codes) || 1)));
  }
  if (body.max_users !== undefined) {
    current.max_users = Math.max(1, Math.min(500, Math.round(Number(body.max_users) || 1)));
  }
  if (body.authorized_users_count !== undefined) {
    current.authorized_users_count = Math.max(1, Math.min(500, Math.round(Number(body.authorized_users_count) || 1)));
  }
  if (typeof body.campaigns_enabled === "boolean") {
    current.campaigns_enabled = body.campaigns_enabled;
  }
  if (typeof body.can_export === "boolean") {
    current.can_export = body.can_export;
  }
  if (body.exports_limit_monthly !== undefined) {
    current.exports_limit_monthly = Math.max(0, Math.min(10000, Math.round(Number(body.exports_limit_monthly) || 0)));
  }
  if (Array.isArray(body.allowed_sections)) {
    const validCaps: StatsCapability[] = ["overview", "registrations", "trends", "advanced", "export"];
    current.allowed_sections = body.allowed_sections.filter((s: any) => validCaps.includes(s));
  }
  if (Array.isArray(body.allowed_filters)) {
    current.allowed_filters = body.allowed_filters.filter((f: any) => typeof f === "string" && f.trim()).slice(0, 20);
  }
  if (Array.isArray(body.allowed_indicators)) {
    current.allowed_indicators = body.allowed_indicators.filter((i: any) => typeof i === "string" && i.trim()).slice(0, 20);
  }
  if (body.expires_at !== undefined) {
    if (!body.expires_at) {
      current.expires_at = null;
    } else {
      const ms = Date.parse(String(body.expires_at));
      if (!Number.isFinite(ms)) return res.status(400).json({ detail: "Date d'expiration invalide." });
      current.expires_at = new Date(ms).toISOString();
    }
  }
  if (body.country_scope !== undefined) {
    current.country_scope = typeof body.country_scope === "string" && body.country_scope.trim() ? body.country_scope.trim() : null;
    user.country = current.country_scope || user.country;
    users.set(user.email, user);
  }

  // Ensure capability flags align with allowed_sections
  const sectionsSet = new Set<StatsCapability>(current.allowed_sections);
  if (current.campaigns_enabled) sectionsSet.add("registrations");
  if (current.can_export) sectionsSet.add("export");
  else sectionsSet.delete("export");
  current.allowed_sections = Array.from(sectionsSet);

  const quote = computeOrganizationQuote({
    tier: current.tier,
    max_codes: current.max_codes,
    max_users: current.max_users,
    campaigns_enabled: current.campaigns_enabled,
    can_export: current.can_export,
    custom_price_usd: current.custom_price_usd
  });
  current.computed_monthly_price_usd = quote.monthly_usd;
  current.updated_at = new Date().toISOString();
  organizationAccounts.set(user.id, current);

  payments.set(user.id, {
    has_paid: current.status === "active",
    access_code: user.partner_code || null,
    paid_at: current.last_payment_at
  });

  res.json({
    status: "success",
    organization_account: resolveEffectiveOrganizationAccount(user),
    billing_quote: quote,
    user: sanitizeUser(user, "admin")
  });
});

app.get("/api/admin/partner-codes", requireAuth, requireAdmin, (req, res) => {
  const orgId = typeof req.query.organization_user_id === "string" ? req.query.organization_user_id.trim() : "";
  for (const c of partnerCodes.values()) {
    syncPartnerCodeCounters(c.code);
  }
  let list = Array.from(partnerCodes.values());
  if (orgId) {
    list = list.filter((c) => c.organization_user_id === orgId);
  }
  const enriched = list
    .map((c) => {
      const orgUser = findUserById(c.organization_user_id);
      return {
        ...c,
        organization_name: orgUser?.organization_name || "Organisation",
        organization_email: orgUser?.email || ""
      };
    })
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  res.json({ codes: enriched, total: enriched.length });
});

app.post("/api/admin/partner-codes", requireAuth, requireAdmin, writeLimiter, (req, res) => {
  const orgUserId = typeof req.body?.organization_user_id === "string" ? req.body.organization_user_id.trim() : "";
  const orgUser = findUserById(orgUserId);
  if (!orgUser || !isOrganizationUser(orgUser)) {
    return res.status(404).json({ detail: "Organisation introuvable." });
  }
  const orgAccount = ensureOrganizationAccount(orgUser)!;
  const existingCodes = getPartnerCodesForOrg(orgUser.id);
  if (existingCodes.length >= orgAccount.max_codes && req.body?.admin_override !== true) {
    return res.status(409).json({
      detail: `Limite de codes atteinte pour cette organisation (${existingCodes.length}/${orgAccount.max_codes}). Augmentez max_codes ou cochez le dépassement admin.`,
      code: "ORG_CODE_LIMIT_REACHED"
    });
  }

  const requestedCode = typeof req.body?.code === "string" ? req.body.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "") : "";
  const finalCode = requestedCode || `PART-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  if (finalCode.length < 4 || finalCode.length > 40) {
    return res.status(400).json({ detail: "Le code doit contenir entre 4 et 40 caractères alphanumériques." });
  }
  for (const c of partnerCodes.values()) {
    if (c.code === finalCode) {
      return res.status(409).json({ detail: "Ce code partenaire existe déjà." });
    }
  }

  let expiresAt: string | null = null;
  if (typeof req.body?.expires_at === "string" && req.body.expires_at.trim()) {
    const ms = Date.parse(req.body.expires_at);
    if (!Number.isFinite(ms)) return res.status(400).json({ detail: "Date d'expiration invalide." });
    expiresAt = new Date(ms).toISOString();
  }

  const maxUses = req.body?.max_uses !== undefined && req.body?.max_uses !== null && req.body?.max_uses !== ""
    ? Math.max(1, Math.round(Number(req.body.max_uses)))
    : null;

  const created = registerPartnerCodeRecord({
    code: finalCode,
    organization_user_id: orgUser.id,
    label: typeof req.body?.label === "string" && req.body.label.trim() ? req.body.label.trim().slice(0, 80) : "Code campagne",
    campaign_name: typeof req.body?.campaign_name === "string" && req.body.campaign_name.trim() ? req.body.campaign_name.trim().slice(0, 120) : "Campagne dédiée",
    target_country: typeof req.body?.target_country === "string" && req.body.target_country.trim() ? req.body.target_country.trim() : orgUser.country || null,
    max_uses: maxUses,
    expires_at: expiresAt
  });

  if (!orgUser.partner_code) {
    orgUser.partner_code = created.code;
    users.set(orgUser.email, orgUser);
  }

  res.status(201).json({ status: "success", code: created });
});

app.patch("/api/admin/partner-codes/:codeId", requireAuth, requireAdmin, writeLimiter, (req, res) => {
  const rec = partnerCodes.get(req.params.codeId);
  if (!rec) {
    return res.status(404).json({ detail: "Code partenaire introuvable." });
  }
  const body = req.body && typeof req.body === "object" ? req.body : {};
  if (body.status !== undefined) {
    if (!["active", "suspended"].includes(body.status)) {
      return res.status(400).json({ detail: "Statut de code invalide (active ou suspended)." });
    }
    rec.status = body.status;
  }
  if (typeof body.label === "string" && body.label.trim()) {
    rec.label = body.label.trim().slice(0, 80);
  }
  if (typeof body.campaign_name === "string" && body.campaign_name.trim()) {
    rec.campaign_name = body.campaign_name.trim().slice(0, 120);
  }
  if (body.max_uses !== undefined) {
    rec.max_uses = body.max_uses === null || body.max_uses === "" ? null : Math.max(1, Math.round(Number(body.max_uses)));
  }
  if (body.expires_at !== undefined) {
    if (!body.expires_at) rec.expires_at = null;
    else {
      const ms = Date.parse(String(body.expires_at));
      if (!Number.isFinite(ms)) return res.status(400).json({ detail: "Date d'expiration invalide." });
      rec.expires_at = new Date(ms).toISOString();
    }
  }
  rec.updated_at = new Date().toISOString();
  partnerCodes.set(rec.id, rec);
  syncPartnerCodeCounters(rec.code);

  res.json({ status: "success", code: partnerCodes.get(rec.id) });
});

app.post("/api/admin/approve-user", requireAuth, requireAdmin, writeLimiter, async (req, res) => {
  const { user_id, status, rejection_reason } = req.body || {};
  if (!["approved", "rejected", "pending"].includes(status)) {
    return res.status(400).json({ detail: "Statut d'approbation invalide." });
  }
  const user = Array.from(users.values()).find(u => u.id === user_id);
  if (!user) return res.status(404).json({ detail: "User not found" });

  user.approval_status = status;
  if (status === "approved") {
    if (!user.activated_at) {
      user.activated_at = new Date().toISOString();
    }
    if (isIndividualSubscriber(user)) {
      ensureUserSubscription(user);
    }
  }
  if (typeof rejection_reason === "string" && rejection_reason.trim()) {
    user.rejection_reason = rejection_reason.trim().slice(0, 1000);
  }

  users.set(user.email, user);

  const userName = user.first_name || user.organization_name || "";
  if (status === "approved") {
    const mail = accountMailContent(user.preferred_language, "approved", userName);
    await sendAccountEmail(user.email, mail.subject, mail.text);
  } else if (status === "rejected") {
    const mail = accountMailContent(user.preferred_language, "rejected", userName, user.rejection_reason);
    await sendAccountEmail(user.email, mail.subject, mail.text);
  }

  res.json({ status: "success", user: sanitizeUser(user, "admin") });
});

// Admin Individual Subscriptions & Storage Management
app.get("/api/admin/subscriptions", requireAuth, requireAdmin, (req, res) => {
  const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
  const statusFilter = typeof req.query.status === "string" ? req.query.status.trim() : "";
  const planFilter = typeof req.query.plan === "string" ? req.query.plan.trim() : "";
  const includeDummy = req.query.include_dummy === "true";

  let list = Array.from(users.values()).filter((u: any) => isIndividualSubscriber(u));
  if (!includeDummy) {
    list = list.filter((u: any) => !u.is_dummy);
  }
  if (search) {
    list = list.filter((u: any) => {
      const hay = `${u.first_name || ""} ${u.last_name || ""} ${u.email || ""} ${u.country || ""} ${u.profession || ""}`.toLowerCase();
      return hay.includes(search);
    });
  }

  const enriched = list
    .map((u: any) => {
      const subscription = resolveEffectiveSubscription(u);
      const storage = computeUserStorageSummary(u, false);
      return {
        id: u.id,
        slug: u.slug,
        email: u.email,
        first_name: u.first_name,
        last_name: u.last_name,
        role: u.role,
        profile_tag: u.profile_tag,
        country: u.country,
        city: u.city,
        approval_status: u.approval_status,
        activated_at: u.activated_at || u.created_at,
        created_at: u.created_at,
        is_dummy: Boolean(u.is_dummy),
        subscription,
        storage_usage: storage
      };
    })
    .filter((item) => {
      if (statusFilter && statusFilter !== "all" && item.subscription?.status !== statusFilter) return false;
      if (planFilter && planFilter !== "all" && item.subscription?.plan !== planFilter) return false;
      return true;
    })
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());

  res.json({
    users: enriched,
    total: enriched.length,
    plans: Object.values(SUBSCRIPTION_PLANS)
  });
});

app.get("/api/admin/subscriptions/:userId/storage", requireAuth, requireAdmin, (req, res) => {
  const user = findUserById(req.params.userId);
  if (!user) return res.status(404).json({ detail: "Utilisateur introuvable." });
  res.json({
    user: sanitizeUser(user, "admin"),
    storage: computeUserStorageSummary(user, true)
  });
});

app.put("/api/admin/subscriptions/:userId", requireAuth, requireAdmin, writeLimiter, (req, res) => {
  const user = findUserById(req.params.userId);
  if (!user) return res.status(404).json({ detail: "Utilisateur introuvable." });
  if (!isIndividualSubscriber(user)) {
    return res.status(400).json({
      detail: "Les organisations et partenaires disposent d'un système séparé et ne relèvent pas des abonnements individuels."
    });
  }

  const current = ensureUserSubscription(user)!;
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const allowedPlans: SubscriptionPlanId[] = ["trial", "basic", "standard", "premium", "custom"];
  const allowedStatuses: SubscriptionStatus[] = [
    "trialing",
    "active",
    "past_due",
    "payment_failed",
    "expired",
    "read_only_grace",
    "cancelled"
  ];
  const allowedPayStatuses: Array<SubscriptionRecord["payment_status"]> = [
    "none",
    "trial",
    "paid",
    "pending",
    "past_due",
    "failed",
    "cancelled"
  ];

  if (body.plan !== undefined) {
    if (!allowedPlans.includes(body.plan)) {
      return res.status(400).json({ detail: "Plan d'abonnement invalide." });
    }
    current.plan = body.plan;
  }

  if (body.status !== undefined) {
    if (!allowedStatuses.includes(body.status)) {
      return res.status(400).json({ detail: "Statut d'abonnement invalide." });
    }
    current.status = body.status;
    if (body.status === "cancelled" && !current.cancelled_at) {
      current.cancelled_at = new Date().toISOString();
    } else if (body.status === "active" || body.status === "trialing") {
      current.cancelled_at = null;
    }
  }

  if (body.custom_price_usd !== undefined) {
    if (body.custom_price_usd === null || body.custom_price_usd === "") {
      current.custom_price_usd = null;
    } else {
      const priceNum = Number(body.custom_price_usd);
      if (!Number.isFinite(priceNum) || priceNum < 0 || priceNum > 100000) {
        return res.status(400).json({ detail: "Prix personnalisé invalide." });
      }
      current.custom_price_usd = Math.round(priceNum * 100) / 100;
    }
  }

  if (body.custom_quota_bytes !== undefined) {
    if (body.custom_quota_bytes === null || body.custom_quota_bytes === "") {
      current.custom_quota_bytes = null;
    } else {
      const quotaNum = Number(body.custom_quota_bytes);
      if (!Number.isFinite(quotaNum) || quotaNum < 0 || quotaNum > 1000 * GB_BYTES) {
        return res.status(400).json({ detail: "Quota personnalisé invalide." });
      }
      current.custom_quota_bytes = Math.floor(quotaNum);
    }
  }

  const parseOptionalDate = (val: any): string | null | undefined => {
    if (val === undefined) return undefined;
    if (val === null || val === "") return null;
    const ms = Date.parse(String(val));
    if (!Number.isFinite(ms)) return undefined;
    return new Date(ms).toISOString();
  };

  const nextTrialStart = parseOptionalDate(body.trial_started_at);
  if (nextTrialStart !== undefined) current.trial_started_at = nextTrialStart;
  const nextTrialEnd = parseOptionalDate(body.trial_ends_at);
  if (nextTrialEnd !== undefined) current.trial_ends_at = nextTrialEnd;
  const nextGraceEnd = parseOptionalDate(body.grace_ends_at);
  if (nextGraceEnd !== undefined) current.grace_ends_at = nextGraceEnd;
  const nextPeriodEnd = parseOptionalDate(body.current_period_end);
  if (nextPeriodEnd !== undefined) current.current_period_end = nextPeriodEnd;
  const nextRenewal = parseOptionalDate(body.next_renewal_at);
  if (nextRenewal !== undefined) current.next_renewal_at = nextRenewal;

  if (body.payment_status !== undefined && allowedPayStatuses.includes(body.payment_status)) {
    current.payment_status = body.payment_status;
  } else if (body.status === "active" && current.payment_status !== "paid") {
    current.payment_status = "paid";
    current.last_payment_at = new Date().toISOString();
  }

  if (current.plan !== "trial" && current.status === "active" && !current.current_period_end) {
    const startIso = new Date().toISOString();
    const endIso = new Date(Date.now() + 30 * DAY_MS).toISOString();
    current.current_period_start = startIso;
    current.current_period_end = endIso;
    current.next_renewal_at = current.next_renewal_at || endIso;
    current.grace_ends_at = new Date(Date.parse(endIso) + storagePolicy.grace_period_days * DAY_MS).toISOString();
  }

  current.payment_provider = current.payment_provider === "stripe" ? "stripe" : "manual_admin";
  current.updated_at = new Date().toISOString();
  subscriptions.set(user.id, current);
  syncSubscriptionNotificationsForUser(user);

  res.json({
    status: "success",
    user: sanitizeUser(user, "admin"),
    subscription: resolveEffectiveSubscription(user),
    storage: computeUserStorageSummary(user, false)
  });
});

// Admin Storage Policy, Per-File Upload Limits & Trial Lifecycle Settings
app.get("/api/admin/storage-settings", requireAuth, requireAdmin, (_req, res) => {
  res.json({
    storage_policy: storagePolicy,
    compression_engine: "sharp (local WebP conversion, EXIF/GPS stripped, zero external per-view proxy fees)"
  });
});

app.put("/api/admin/storage-settings", requireAuth, requireAdmin, writeLimiter, (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const maxAllowedMb = Math.floor(storagePolicy.provider_max_file_bytes / MB_BYTES);

  const validateLimitMb = (rawVal: any, label: string): number | { error: string } | undefined => {
    if (rawVal === undefined) return undefined;
    const num = Number(rawVal);
    if (!Number.isFinite(num) || num < 1 || num > maxAllowedMb) {
      return {
        error: `${label} doit être compris entre 1 Mo et ${maxAllowedMb} Mo (plafond fournisseur de stockage).`
      };
    }
    return Math.round(num * MB_BYTES);
  };

  const nextImg = validateLimitMb(body.max_image_upload_mb, "La limite photo avant compression");
  if (nextImg && typeof nextImg === "object") return res.status(400).json({ detail: nextImg.error });
  const nextVid = validateLimitMb(body.max_video_upload_mb, "La limite vidéo");
  if (nextVid && typeof nextVid === "object") return res.status(400).json({ detail: nextVid.error });
  const nextDoc = validateLimitMb(body.max_document_upload_mb, "La limite document");
  if (nextDoc && typeof nextDoc === "object") return res.status(400).json({ detail: nextDoc.error });

  if (body.grace_period_days !== undefined) {
    const graceDays = Number(body.grace_period_days);
    if (!Number.isFinite(graceDays) || graceDays < 1 || graceDays > 180) {
      return res.status(400).json({ detail: "La période de grâce doit être comprise entre 1 et 180 jours." });
    }
    storagePolicy.grace_period_days = Math.round(graceDays);
  }

  if (body.post_grace_retention_policy !== undefined) {
    if (!["preserve_indefinitely", "retention_window"].includes(body.post_grace_retention_policy)) {
      return res.status(400).json({ detail: "Politique de conservation post-grâce invalide." });
    }
    storagePolicy.post_grace_retention_policy = body.post_grace_retention_policy;
  }

  if (body.post_grace_retention_days !== undefined) {
    const retDays = Number(body.post_grace_retention_days);
    if (!Number.isFinite(retDays) || retDays < 30 || retDays > 3650) {
      return res.status(400).json({ detail: "La durée de rétention post-grâce doit être comprise entre 30 et 3650 jours." });
    }
    storagePolicy.post_grace_retention_days = Math.round(retDays);
  }

  if (typeof nextImg === "number") storagePolicy.max_image_upload_bytes = nextImg;
  if (typeof nextVid === "number") storagePolicy.max_video_upload_bytes = nextVid;
  if (typeof nextDoc === "number") storagePolicy.max_document_upload_bytes = nextDoc;
  storagePolicy.updated_at = new Date().toISOString();

  return res.json({
    status: "success",
    storage_policy: storagePolicy
  });
});

app.post("/api/admin/clear-dummy-data", requireAuth, requireAdmin, writeLimiter, (req, res) => {
  let count = 0;
  for (const [email, user] of users.entries()) {
    if (user.is_dummy) {
      users.delete(email);
      count++;
    }
  }
  res.json({ status: "success", count });
});

// Dynamic Multilingual XML Sitemap (Artists, Events, Guides)
function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

app.get(["/sitemap.xml", "/api/sitemap.xml"], (req, res) => {
  const baseUrl = resolveSafeBaseUrl(req);

  const urls: Array<{ fr: string; en: string; priority: string; changefreq: string }> = [
    { fr: "/", en: "/en", priority: "1.0", changefreq: "daily" },
    { fr: "/discover", en: "/en/artists", priority: "0.9", changefreq: "daily" },
    { fr: "/projects", en: "/en/events", priority: "0.8", changefreq: "weekly" },
    { fr: "/actualites", en: "/en/guides", priority: "0.8", changefreq: "weekly" },
    { fr: "/fr/partenaires", en: "/en/partners", priority: "0.7", changefreq: "monthly" }
  ];

  // Public Guides & News
  Array.from(news.values()).forEach((n: any) => {
    if (n.slug) {
      urls.push({ fr: `/fr/guides/${n.slug}`, en: `/en/guides/${n.slug}`, priority: "0.8", changefreq: "weekly" });
    }
  });

  // Public Events & Projects
  Array.from(projects.values()).forEach((p: any) => {
    if (p.slug) {
      urls.push({ fr: `/fr/evenements/${p.slug}`, en: `/en/events/${p.slug}`, priority: "0.7", changefreq: "weekly" });
    }
  });

  // Public Artists (unique slugs, cap at 200 to keep sitemap crisp and fast)
  const seenArtists = new Set<string>();
  Array.from(users.values())
    .filter((u: any) => u.slug && u.approval_status === "approved" && u.role !== "admin" && u.role !== "visitor")
    .slice(0, 120)
    .forEach((u: any) => {
      if (!seenArtists.has(u.slug)) {
        seenArtists.add(u.slug);
        urls.push({ fr: `/fr/artistes/${u.slug}`, en: `/en/artists/${u.slug}`, priority: "0.7", changefreq: "weekly" });
      }
    });

  const seenLocs = new Set<string>();
  const xmlEntries: string[] = [];
  for (const entry of urls) {
    const frUrl = `${baseUrl}${entry.fr}`;
    const enUrl = `${baseUrl}${entry.en}`;
    if (!seenLocs.has(frUrl)) {
      seenLocs.add(frUrl);
      xmlEntries.push(
        `  <url>\n    <loc>${escapeXml(frUrl)}</loc>\n    <xhtml:link rel="alternate" hreflang="fr" href="${escapeXml(frUrl)}" />\n    <xhtml:link rel="alternate" hreflang="en" href="${escapeXml(enUrl)}" />\n    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(frUrl)}" />\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`
      );
    }
    if (!seenLocs.has(enUrl)) {
      seenLocs.add(enUrl);
      xmlEntries.push(
        `  <url>\n    <loc>${escapeXml(enUrl)}</loc>\n    <xhtml:link rel="alternate" hreflang="fr" href="${escapeXml(frUrl)}" />\n    <xhtml:link rel="alternate" hreflang="en" href="${escapeXml(enUrl)}" />\n    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(frUrl)}" />\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`
      );
    }
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${xmlEntries.join("\n")}\n</urlset>\n`;
  res.setHeader("Content-Type", "application/xml; charset=UTF-8");
  res.send(xml);
});

// Serve Frontend
const distPath = path.join(process.cwd(), "frontend", "build");

app.use(express.static(distPath, { index: false }));

function escapeHtmlAttr(str: any): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function buildSsrSeoMeta(reqPath: string, baseUrl: string) {
  const isEn = reqPath === "/en" || reqPath.startsWith("/en/");
  let title = isEn
    ? "ArtConnectAfrica – Pan-African Artists & Cultural Network"
    : "ArtConnectAfrica – Plateforme panafricaine d'artistes et de culture";
  let description = isEn
    ? "ArtConnectAfrica connects painters, sculptors, photographers, musicians, galleries, and cultural creators across Africa and the diaspora."
    : "ArtConnectAfrica réunit peintres, sculpteurs, photographes, musiciens et institutions culturelles à travers l'Afrique et la diaspora.";
  let image = `${baseUrl}/og-image.png`;
  let ogType = "website";
  let frPath = reqPath === "/en" || reqPath === "/fr" ? "/" : reqPath;
  let enPath = reqPath.startsWith("/en") ? reqPath : "/en";
  let jsonLd: any = null;
  let noscriptHtml = `<main><h1>${escapeHtmlAttr(title)}</h1><p>${escapeHtmlAttr(description)}</p><nav><a href="/discover">Artistes</a> | <a href="/projects">Collaborations &amp; Événements</a> | <a href="/actualites">Guides &amp; Actualités</a> | <a href="/fr/partenaires">Partenaires</a></nav></main>`;

  const artistMatch = reqPath.match(/^\/(?:fr\/artistes|en\/artists|artist)\/([^/?#]+)\/?$/);
  const guideMatch = reqPath.match(/^\/(?:fr\/guides|en\/guides)\/([^/?#]+)\/?$/);
  const eventMatch = reqPath.match(/^\/(?:fr\/evenements|en\/events)\/([^/?#]+)\/?$/);

  if (artistMatch) {
    const key = decodeURIComponent(artistMatch[1]);
    const artist: any = Array.from(users.values()).find(
      (u: any) =>
        (u.id === key || u.slug === key) &&
        u.approval_status === "approved" &&
        u.role !== "admin" &&
        u.account_type !== "admin"
    );
    if (artist) {
      const fullName = artist.organization_name || `${artist.first_name || ""} ${artist.last_name || ""}`.trim();
      const job = artist.profession || artist.metier || artist.domain || (isEn ? "Artist" : "Artiste");
      const loc = [artist.city, artist.country].filter(Boolean).join(", ");
      title = `${fullName} — ${job}${loc ? (isEn ? ` in ${loc}` : ` à ${loc}`) : ""} | ArtConnectAfrica`;
      description = (artist.bio || `${fullName}, ${job}${loc ? ` (${loc})` : ""} on ArtConnectAfrica.`).slice(0, 158);
      const safeAvatar = sanitizeSafeMediaUrl(artist.avatar, true);
      if (safeAvatar) image = safeAvatar.startsWith("http") ? safeAvatar : `${baseUrl}${safeAvatar}`;
      frPath = `/fr/artistes/${artist.slug || artist.id}`;
      enPath = `/en/artists/${artist.slug || artist.id}`;
      jsonLd = {
        "@context": "https://schema.org",
        "@type": artist.organization_name ? "Organization" : "Person",
        name: fullName,
        jobTitle: job,
        description,
        url: `${baseUrl}${reqPath}`,
        image,
        address: { "@type": "PostalAddress", addressLocality: artist.city, addressCountry: artist.country }
      };
      noscriptHtml = `<article><h1>${escapeHtmlAttr(fullName)}</h1><p>${escapeHtmlAttr(job)} — ${escapeHtmlAttr(loc)}</p><p>${escapeHtmlAttr(artist.bio || "")}</p></article>`;
    }
  } else if (guideMatch) {
    const key = decodeURIComponent(guideMatch[1]);
    const item: any = news.get(key) || Array.from(news.values()).find((n: any) => n.slug === key);
    if (item) {
      ogType = "article";
      const gTitle = isEn && item.title_en ? item.title_en : item.title;
      const gSummary = isEn && item.summary_en ? item.summary_en : (item.summary || item.content || "");
      const gContent = isEn && item.content_en ? item.content_en : (item.content || "");
      title = `${gTitle} | ArtConnectAfrica`;
      description = gSummary.slice(0, 158);
      const safeNewsImg = sanitizeSafeMediaUrl(item.media_url);
      if (safeNewsImg) image = safeNewsImg.startsWith("http") ? safeNewsImg : `${baseUrl}${safeNewsImg}`;
      frPath = `/fr/guides/${item.slug || item.id}`;
      enPath = `/en/guides/${item.slug || item.id}`;
      jsonLd = {
        "@context": "https://schema.org",
        "@type": "Article",
        headline: gTitle,
        description,
        image,
        datePublished: item.created_at,
        author: { "@type": "Organization", name: "ArtConnectAfrica" }
      };
      noscriptHtml = `<article><h1>${escapeHtmlAttr(gTitle)}</h1><p>${escapeHtmlAttr(gContent)}</p></article>`;
    }
  } else if (eventMatch) {
    const key = decodeURIComponent(eventMatch[1]);
    const proj: any = projects.get(key) || Array.from(projects.values()).find((p: any) => p.slug === key);
    if (proj) {
      const pTitle = isEn && proj.title_en ? proj.title_en : proj.title;
      title = `${pTitle} (${proj.location}) | ArtConnectAfrica`;
      description = (proj.description || "").slice(0, 158);
      const safeProjImg = sanitizeSafeMediaUrl(proj.image_url);
      if (safeProjImg) image = safeProjImg.startsWith("http") ? safeProjImg : `${baseUrl}${safeProjImg}`;
      frPath = `/fr/evenements/${proj.slug || proj.id}`;
      enPath = `/en/events/${proj.slug || proj.id}`;
      jsonLd = {
        "@context": "https://schema.org",
        "@type": "Event",
        name: pTitle,
        startDate: proj.start_date,
        endDate: proj.end_date,
        location: { "@type": "Place", name: proj.location },
        description: proj.description
      };
      noscriptHtml = `<article><h1>${escapeHtmlAttr(pTitle)}</h1><p>${escapeHtmlAttr(proj.location)} — ${escapeHtmlAttr(proj.start_date)}</p><p>${escapeHtmlAttr(proj.description)}</p></article>`;
    }
  } else if (/^\/(?:projects|fr\/evenements|en\/events)\/?$/.test(reqPath)) {
    title = isEn
      ? "Exhibitions, Residencies & Pan-African Collaborations | ArtConnectAfrica"
      : "Collaborations, expositions et appels à projets culturels en Afrique | ArtConnectAfrica";
    description = isEn
      ? "Public exhibitions, artist residencies, film festivals, and pan-African cultural collaboration calls on ArtConnectAfrica."
      : "Découvrez les appels à collaborations, festivals, résidences et expositions en Afrique sans inscription préalable sur ArtConnectAfrica.";
    frPath = "/projects";
    enPath = "/en/events";
    const evLinks = Array.from(projects.values())
      .map((p: any) => `<li><a href="${isEn ? `/en/events/${escapeHtmlAttr(p.slug)}` : `/fr/evenements/${escapeHtmlAttr(p.slug)}`}">${escapeHtmlAttr(isEn && p.title_en ? p.title_en : p.title)} (${escapeHtmlAttr(p.location)})</a></li>`)
      .join("");
    noscriptHtml = `<section><h1>${escapeHtmlAttr(title)}</h1><p>${escapeHtmlAttr(description)}</p><ul>${evLinks}</ul></section>`;
  } else if (/^\/(?:actualites|fr\/guides|en\/guides)\/?$/.test(reqPath)) {
    title = isEn
      ? "ArtConnectAfrica Guides, Artist Portraits & 2026 Exhibitions Calendar"
      : "Guides d'achat d'art, portraits d'artistes & calendrier 2026 | ArtConnectAfrica";
    description = isEn
      ? "Buying guides for contemporary art in Cameroon and Africa, sculptor features, portraits, and cultural calendars."
      : "Guides pour acheter une œuvre d'art au Cameroun, dossiers sculpteurs, portraits d'artistes et agenda culturel panafricain 2026.";
    frPath = "/actualites";
    enPath = "/en/guides";
    const gLinks = Array.from(news.values())
      .map((n: any) => `<li><a href="${isEn ? `/en/guides/${escapeHtmlAttr(n.slug)}` : `/fr/guides/${escapeHtmlAttr(n.slug)}`}">${escapeHtmlAttr(isEn && n.title_en ? n.title_en : n.title)}</a></li>`)
      .join("");
    noscriptHtml = `<section><h1>${escapeHtmlAttr(title)}</h1><p>${escapeHtmlAttr(description)}</p><ul>${gLinks}</ul></section>`;
  } else if (/^\/(?:discover|fr\/artistes|en\/artists)\/?$/.test(reqPath)) {
    title = isEn
      ? "Discover African Artists & Cultural Actors Across 20 Domains | ArtConnectAfrica"
      : "Explorer les artistes et acteurs culturels d'Afrique | ArtConnectAfrica";
    description = isEn
      ? "Search painters, sculptors, photographers, musicians, filmmakers, and cultural partners across Africa and the diaspora."
      : "Recherchez parmi 470 métiers artistiques et 20 domaines mondiaux : peintres, sculpteurs, photographes et partenaires en Afrique.";
    frPath = "/discover";
    enPath = "/en/artists";
    noscriptHtml = `<section><h1>${escapeHtmlAttr(title)}</h1><p>${escapeHtmlAttr(description)}</p></section>`;
  } else if (/^\/(?:fr\/partenaires|en\/partners)\/?$/.test(reqPath)) {
    title = isEn
      ? "Partners, Galleries & Press Kit — ArtConnectAfrica"
      : "Partenaires, galeries & kit média — ArtConnectAfrica";
    description = isEn
      ? "Institutional partners, cultural media, and official citation & backlink badges for ArtConnectAfrica."
      : "Galeries, festivals, médias et institutions : intégrez le badge officiel ArtConnectAfrica et reliez nos pages publiques.";
    frPath = "/fr/partenaires";
    enPath = "/en/partners";
    noscriptHtml = `<section><h1>${escapeHtmlAttr(title)}</h1><p>${escapeHtmlAttr(description)}</p></section>`;
  }

  return { isEn, title, description, image, ogType, frPath, enPath, jsonLd, noscriptHtml };
}

// SPA Fallback: All routes not matching an API or static file
// must serve index.html with per-route SEO tags to allow crawling & client-side routing.
app.get("*", (req, res) => {
  if (req.path.startsWith("/api")) {
    console.warn(`404 API Route: ${req.method} ${req.path}`);
    return res.status(404).json({ error: "API route not found" });
  }

  // Prevent serving index.html for missing static resources (JS chunks, CSS, images, etc.)
  if (req.path.startsWith("/static/") || /\.(js|css|json|png|jpg|jpeg|gif|ico|svg|ttf|woff|woff2|chunk\.js|xml|txt)$/i.test(req.path)) {
    console.warn(`404 Static Asset: ${req.method} ${req.path}`);
    return res.status(404).send("Static asset not found");
  }

  const indexPath = path.join(distPath, "index.html");
  if (fs.existsSync(indexPath)) {
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    try {
      let html = fs.readFileSync(indexPath, "utf8");
      const baseUrl = resolveSafeBaseUrl(req);
      const seo = buildSsrSeoMeta(req.path, baseUrl);
      const canonicalUrl = `${baseUrl}${req.path === "/" ? "/" : req.path}`;

      html = html.replace(/<html lang="[a-z-]+">/i, () => `<html lang="${seo.isEn ? "en" : "fr"}">`);
      html = html.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${escapeHtmlAttr(seo.title)}</title>`);
      html = html.replace(
        /<meta name="description" content="[^"]*"\s*\/?>/i,
        () => `<meta name="description" content="${escapeHtmlAttr(seo.description)}" />`
      );
      html = html.replace(
        /<meta property="og:type" content="[^"]*"\s*\/?>/i,
        () => `<meta property="og:type" content="${escapeHtmlAttr(seo.ogType)}" />`
      );
      html = html.replace(
        /<meta property="og:title" content="[^"]*"\s*\/?>/i,
        () => `<meta property="og:title" content="${escapeHtmlAttr(seo.title)}" />`
      );
      html = html.replace(
        /<meta property="og:description" content="[^"]*"\s*\/?>/i,
        () => `<meta property="og:description" content="${escapeHtmlAttr(seo.description)}" />`
      );
      html = html.replace(
        /<meta property="og:url" content="[^"]*"\s*\/?>/i,
        () => `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`
      );
      html = html.replace(
        /<meta property="og:image" content="[^"]*"\s*\/?>/i,
        () => `<meta property="og:image" content="${escapeHtmlAttr(seo.image)}" />`
      );
      html = html.replace(
        /<meta name="twitter:title" content="[^"]*"\s*\/?>/i,
        () => `<meta name="twitter:title" content="${escapeHtmlAttr(seo.title)}" />`
      );
      html = html.replace(
        /<meta name="twitter:description" content="[^"]*"\s*\/?>/i,
        () => `<meta name="twitter:description" content="${escapeHtmlAttr(seo.description)}" />`
      );
      html = html.replace(
        /<meta name="twitter:image" content="[^"]*"\s*\/?>/i,
        () => `<meta name="twitter:image" content="${escapeHtmlAttr(seo.image)}" />`
      );
      html = html.replace(/\s*<link rel="alternate" hreflang="(?:fr|en|x-default)"[^>]*>/gi, "");
      html = html.replace(
        /<link rel="canonical" href="[^"]*"\s*\/?>/i,
        () =>
          `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" /><link rel="alternate" hreflang="fr" href="${escapeHtmlAttr(`${baseUrl}${seo.frPath}`)}" /><link rel="alternate" hreflang="en" href="${escapeHtmlAttr(`${baseUrl}${seo.enPath}`)}" /><link rel="alternate" hreflang="x-default" href="${escapeHtmlAttr(`${baseUrl}${seo.frPath}`)}" />`
      );
      if (seo.jsonLd) {
        const serializedLd = JSON.stringify(seo.jsonLd).replace(/</g, "\\u003c");
        html = html.replace(
          "</head>",
          () => `<script type="application/ld+json">${serializedLd}</script></head>`
        );
      }
      if (seo.noscriptHtml) {
        if (/<noscript>[\s\S]*?<\/noscript>/i.test(html)) {
          html = html.replace(/<noscript>[\s\S]*?<\/noscript>/i, () => `<noscript data-seo="ssr">${seo.noscriptHtml}</noscript>`);
        } else {
          html = html.replace("<div id=\"root\"></div>", () => `<noscript data-seo="ssr">${seo.noscriptHtml}</noscript><div id="root"></div>`);
        }
      }
      return res.type("html").send(html);
    } catch (err) {
      console.error("SSR SEO injection error:", err);
      res.sendFile(indexPath, (sendErr) => {
        if (sendErr && !res.headersSent) {
          console.error("Failed to send index.html:", sendErr);
          res.status(500).send("Server configuration error: failed to send index.html.");
        }
      });
    }
  } else {
    if (!process.env.VERCEL) {
      void ensureFrontendBuild();
    }
    res
      .status(200)
      .setHeader("Cache-Control", "no-cache, no-store, must-revalidate")
      .type("html")
      .send(
        `<!doctype html><html lang="fr"><head><meta charset="utf-8"/><meta http-equiv="refresh" content="3"/><title>ArtConnectAfrica</title><style>body{font-family:system-ui,sans-serif;background:#1c1917;color:#f5f5f4;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;text-align:center}.box{max-width:420px;padding:24px}</style></head><body><div class="box"><h1>ArtConnectAfrica</h1><p>Initialisation de l'interface en cours...</p></div></body></html>`
      );
  }
});

let frontendBuildPromise: Promise<void> | null = null;
function ensureFrontendBuild(): Promise<void> {
  if (process.env.VERCEL) return Promise.resolve();
  const indexPath = path.join(distPath, "index.html");
  if (fs.existsSync(indexPath)) return Promise.resolve();
  if (frontendBuildPromise) return frontendBuildPromise;

  frontendBuildPromise = new Promise((resolve) => {
    console.log("frontend/build/index.html missing — building frontend in background...");
    const child = spawn("npm", ["run", "build:frontend"], {
      cwd: process.cwd(),
      stdio: "inherit",
      env: process.env
    });
    child.on("close", (code) => {
      if (code === 0) {
        console.log("Frontend build completed successfully.");
      } else {
        console.error(`Frontend build exited with code ${code}`);
      }
      frontendBuildPromise = null;
      resolve();
    });
    child.on("error", (err) => {
      console.error("Failed to start background frontend build:", err);
      frontendBuildPromise = null;
      resolve();
    });
  });
  return frontendBuildPromise;
}

// Global Error Handler (prevents stack trace leaks & cleanly handles Multer / malformed JSON)
app.use((err: any, req: any, res: any, next: any) => {
  if (req?.file?.path) {
    removeUploadedFileSafe(req.file.path);
  }
  if (err && err.name === "MulterError") {
    if (err.code === "LIMIT_FILE_SIZE") {
      const maxGlobalMb = Math.round(PROVIDER_MAX_FILE_BYTES / MB_BYTES);
      return res.status(413).json({
        code: "PROVIDER_MAX_FILE_EXCEEDED",
        detail: `Fichier trop volumineux : dépassement du plafond technique global (${maxGlobalMb} Mo). Réduisez le fichier ou utilisez un lien externe pour les vidéos lourdes.`
      });
    }
    return res.status(400).json({ detail: "Erreur lors du téléversement du fichier." });
  }
  if (err && err.message === "INVALID_FILE_TYPE") {
    return res.status(400).json({ detail: "Type de fichier non autorisé." });
  }
  if (err instanceof SyntaxError && "body" in err) {
    return res.status(400).json({ detail: "Corps JSON invalide." });
  }
  console.error("Unhandled Express error:", err?.message || err);
  if (res.headersSent) {
    return next(err);
  }
  return res.status(500).json({ detail: "Erreur interne du serveur." });
});

if (!process.env.VERCEL) {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
    void ensureFrontendBuild();
  });
}

export default app;
