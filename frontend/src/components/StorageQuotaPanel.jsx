import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguageStore, useSubscriptionStore } from '@/store';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatBytes } from '@/lib/utils';
import {
  HardDrive, Image, Briefcase, Video, FileText, Download,
  Lock, Globe, Trash2, AlertTriangle, CheckCircle2, Sparkles, ArrowRight
} from 'lucide-react';
import { toast } from 'sonner';

const STATUS_BADGES = {
  trialing: { labelFr: 'Essai gratuit (90j)', labelEn: 'Free Trial (90d)', cls: 'bg-[#f7ad3e]/20 text-[#8f1b15] dark:text-[#f7ad3e] border-[#b66624]/40' },
  active: { labelFr: 'Actif', labelEn: 'Active', cls: 'bg-[#b66624]/15 text-[#98261c] dark:text-[#f7ad3e] border-[#b66624]/40' },
  read_only_grace: { labelFr: 'Période de grâce (lecture seule)', labelEn: 'Read-only Grace', cls: 'bg-[#f7ad3e]/15 text-[#b66624] dark:text-[#f7ad3e] border-[#b66624]/35' },
  past_due: { labelFr: 'Paiement en retard', labelEn: 'Past Due', cls: 'bg-[#98261c]/15 text-[#98261c] dark:text-[#f7ad3e] border-[#98261c]/35' },
  payment_failed: { labelFr: 'Échec de paiement', labelEn: 'Payment Failed', cls: 'bg-[#8f1b15]/15 text-[#8f1b15] dark:text-[#f7ad3e] border-[#8f1b15]/40' },
  expired: { labelFr: 'Expiré (lecture seule)', labelEn: 'Expired (Read-only)', cls: 'bg-[#8f1b15]/15 text-[#8f1b15] dark:text-[#f7ad3e] border-[#8f1b15]/40' },
  cancelled: { labelFr: 'Résilié', labelEn: 'Cancelled', cls: 'bg-muted text-muted-foreground border-border' }
};

export function PreUploadCheckBanner({ file, fileType = 'image', storage, policy }) {
  const { language, t } = useLanguageStore();
  if (!file) return null;

  const isFrench = language === 'fr' || t?.common?.isFrench;
  const limits = storage?.limits || policy || {};
  const maxBytesByType = {
    image: limits.max_image_upload_bytes || 10 * 1024 * 1024,
    video: limits.max_video_upload_bytes || 20 * 1024 * 1024,
    document: limits.max_document_upload_bytes || 20 * 1024 * 1024
  };
  const perFileLimit = maxBytesByType[fileType] || 10 * 1024 * 1024;
  const exceedsPerFileLimit = file.size > perFileLimit;
  const hasQuota = typeof storage?.quota_bytes === 'number' && storage.quota_bytes > 0;
  const remainingBytes = hasQuota ? (storage.remaining_bytes ?? Math.max(0, storage.quota_bytes - (storage.used_bytes || 0))) : null;
  const quotaFull = hasQuota && (storage.warnings?.at_100 || remainingBytes <= 0);
  const exceedsRemaining = hasQuota && file.size > remainingBytes;

  let tone = 'bg-secondary/50 border-border/60 text-foreground';
  let title = isFrench ? 'Vérification avant téléversement' : 'Pre-upload check';
  let reason = '';

  if (exceedsPerFileLimit) {
    tone = 'bg-destructive/10 border-destructive/40 text-destructive';
    title = isFrench ? 'Fichier au-dessus de la limite autorisée' : 'File exceeds configured limit';
    if (fileType === 'video') {
      reason = isFrench
        ? `Cette vidéo (${formatBytes(file.size, true)}) dépasse la limite de ${formatBytes(perFileLimit, true)} par vidéo. Compressez-la (ex. MP4 H.264 plus léger) ou utilisez un lien YouTube/Vimeo.`
        : `This video (${formatBytes(file.size, false)}) exceeds the ${formatBytes(perFileLimit, false)} per-video limit. Compress it or use a YouTube/Vimeo link.`;
    } else if (fileType === 'image') {
      reason = isFrench
        ? `Cette photo (${formatBytes(file.size, true)}) dépasse la limite de ${formatBytes(perFileLimit, true)} avant compression. Réduisez légèrement ses dimensions avant l’envoi.`
        : `This photo (${formatBytes(file.size, false)}) exceeds the ${formatBytes(perFileLimit, false)} pre-compression limit.`;
    } else {
      reason = isFrench
        ? `Ce document (${formatBytes(file.size, true)}) dépasse la limite de ${formatBytes(perFileLimit, true)}.`
        : `This document (${formatBytes(file.size, false)}) exceeds the ${formatBytes(perFileLimit, false)} limit.`;
    }
  } else if (quotaFull) {
    tone = 'bg-destructive/10 border-destructive/40 text-destructive';
    title = isFrench ? 'Quota de stockage plein (100 %)' : 'Storage quota full (100%)';
    reason = isFrench
      ? 'Votre espace disponible est épuisé (0 o restant). Supprimez des fichiers inutilisés ou passez à un forfait supérieur pour téléverser.'
      : 'No remaining space left. Delete existing files or upgrade your plan to upload.';
  } else if (exceedsRemaining) {
    tone = 'bg-[#f7ad3e]/15 border-[#b66624]/40 text-[#8f1b15] dark:text-[#f7ad3e]';
    title = isFrench ? 'Le fichier brut dépasse votre quota restant' : 'Raw file exceeds remaining quota';
    reason =
      fileType === 'image'
        ? (isFrench
            ? `Fichier brut : ${formatBytes(file.size, true)} pour ${formatBytes(remainingBytes, true)} restants. La compression WebP automatique tentera de le réduire, mais l’envoi sera refusé s’il dépasse encore votre quota final. Vous pouvez aussi libérer de l’espace ou changer de plan.`
            : `Raw file: ${formatBytes(file.size, false)}, remaining: ${formatBytes(remainingBytes, false)}. Automatic WebP compression will reduce size; upload fails if final size still exceeds quota.`)
        : (isFrench
            ? `Ce fichier (${formatBytes(file.size, true)}) dépasse votre espace restant (${formatBytes(remainingBytes, true)}). Supprimez d’anciens fichiers ou changez de forfait.`
            : `This file (${formatBytes(file.size, false)}) exceeds your remaining space (${formatBytes(remainingBytes, false)}). Delete files or upgrade.`);
  } else if (fileType === 'image') {
    reason = isFrench
      ? 'La photo sera optimisée automatiquement en WebP (avec perte, EXIF retirées) lors de l’envoi pour économiser votre quota.'
      : 'Photo will be automatically optimized to WebP (lossy, EXIF stripped) on upload to save quota.';
  }

  return (
    <div className={`rounded-xl border p-3 text-xs space-y-2 ${tone}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
        <span>{title}</span>
        <span>
          {isFrench ? 'Fichier' : 'File'}: {formatBytes(file.size, isFrench)} •{' '}
          {isFrench ? 'Limite' : 'Limit'}: {formatBytes(perFileLimit, isFrench)}
          {hasQuota && (
            <> • {isFrench ? 'Restant' : 'Remaining'}: {formatBytes(remainingBytes, isFrench)}</>
          )}
        </span>
      </div>
      {reason && <p className="leading-relaxed opacity-90">{reason}</p>}
      {(exceedsPerFileLimit || quotaFull || exceedsRemaining) && (
        <div className="flex flex-wrap gap-2 pt-0.5">
          <Link to="/subscription" className="underline font-semibold">
            {isFrench ? 'Gérer mes fichiers / Changer de forfait →' : 'Manage files / Upgrade plan →'}
          </Link>
        </div>
      )}
    </div>
  );
}

export function SubscriptionStatusBanner({ subscription, showManageLink = true }) {
  const { t, language } = useLanguageStore();
  if (!subscription) return null;

  const isFrench = language === 'fr' || t?.common?.isFrench;
  const statusMeta = STATUS_BADGES[subscription.status] || STATUS_BADGES.trialing;
  const isReadOnly = Boolean(subscription.is_read_only);
  const isPastDue = subscription.status === 'past_due' || subscription.status === 'payment_failed';
  const formatDate = (iso) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString(isFrench ? 'fr-FR' : 'en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      });
    } catch {
      return iso;
    }
  };

  return (
    <div
      className={`rounded-2xl border p-5 transition-colors ${
        isReadOnly || isPastDue
          ? 'bg-[#f7ad3e]/10 border-[#b66624]/40'
          : 'bg-card border-border/50'
      }`}
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className={statusMeta.cls}>
              {isReadOnly ? (
                <AlertTriangle className="w-3.5 h-3.5 mr-1.5" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
              )}
              {isFrench ? statusMeta.labelFr : statusMeta.labelEn}
            </Badge>
            <span className="text-sm font-semibold">
              {isFrench ? subscription.plan_name_fr : subscription.plan_name_en}
              {subscription.price_usd > 0 ? ` • $${subscription.price_usd}${t.subscription?.perMonth || '/mois'}` : ''}
            </span>
            {subscription.unlimited_photo_count && (
              <Badge variant="secondary" className="text-[10px]">
                {isFrench ? 'Photos illimitées dans 5 Go' : 'Unlimited photos within 5 GB'}
              </Badge>
            )}
          </div>

          <p className="text-xs text-muted-foreground">
            {subscription.status === 'trialing' && (
              <>
                {t.subscription?.trialEnds || 'Fin de l’essai'}: <strong>{formatDate(subscription.trial_ends_at)}</strong> ({subscription.trial_days_remaining} {t.subscription?.daysLeft || 'jours restants'})
              </>
            )}
            {subscription.status === 'read_only_grace' && (
              <>
                {t.subscription?.graceEnds || 'Fin de la période de grâce'}: <strong>{formatDate(subscription.grace_ends_at)}</strong> ({subscription.grace_days_remaining} {t.subscription?.daysLeft || 'jours restants'})
              </>
            )}
            {subscription.status === 'active' && subscription.next_renewal_at && (
              <>
                {t.subscription?.nextRenewal || 'Prochain renouvellement'}: <strong>{formatDate(subscription.next_renewal_at)}</strong>
              </>
            )}
            {subscription.status === 'expired' && (
              <span className="block text-destructive font-medium">
                {subscription.post_grace_retention_policy === 'preserve_indefinitely'
                  ? (isFrench
                      ? 'Période de grâce terminée : compte en lecture seule, vos œuvres et fichiers restent conservés sans suppression automatique.'
                      : 'Grace period ended: read-only mode, your works and files remain preserved with no automatic deletion.')
                  : (isFrench
                      ? `Période de grâce terminée : vos données sont conservées (${subscription.post_grace_retention_days || 365} jours de rétention) sans suppression automatique sans votre action.`
                      : `Grace period ended: data retained under ${subscription.post_grace_retention_days || 365}-day retention policy.`)}
              </span>
            )}
            {(isReadOnly || isPastDue) && subscription.status !== 'expired' && (
              <span className="block mt-1 text-[#b66624] dark:text-[#f7ad3e] font-medium">
                {isPastDue
                  ? (t.subscription?.pastDueNotice || 'Paiement en attente ou échoué.')
                  : (t.subscription?.readOnlyNotice || 'Mode lecture seule : vos fichiers restent accessibles et téléchargeables.')}
              </span>
            )}
          </p>
        </div>

        {showManageLink && (
          <Link to="/subscription" className="shrink-0">
            <Button size="sm" variant={isReadOnly || isPastDue ? 'default' : 'outline'} className="rounded-full gap-2">
              {isReadOnly || isPastDue
                ? (isFrench ? 'Choisir un abonnement' : 'Choose a Plan')
                : (isFrench ? 'Gérer mon abonnement' : 'Manage Plan')}
              <ArrowRight className="w-4 h-4" />
            </Button>
          </Link>
        )}
      </div>
    </div>
  );
}

export function StorageQuotaPanel({ storage, showFileLibrary = true }) {
  const { t, language } = useLanguageStore();
  const { toggleFilePrivacy, deleteStoredFile, downloadStoredFile } = useSubscriptionStore();
  const [busyFileId, setBusyFileId] = useState(null);

  if (!storage) return null;

  const isFrench = language === 'fr' || t?.common?.isFrench;
  const usedBytes = storage.used_bytes || 0;
  const quotaBytes = storage.quota_bytes;
  const remainingBytes = storage.remaining_bytes ?? (quotaBytes ? Math.max(0, quotaBytes - usedBytes) : 0);
  const percentage = Math.min(100, storage.percentage || 0);
  const categories = storage.categories || {};
  const files = storage.files || [];
  const warningLevel = storage.warning_level || (percentage >= 100 ? 'full_100' : percentage >= 95 ? 'critical_95' : percentage >= 80 ? 'warning_80' : 'none');

  const barColor =
    percentage >= 95 ? 'bg-destructive' : percentage >= 80 ? 'bg-[#b66624]' : 'bg-primary';

  const scrollToLibrary = () => {
    const el = document.getElementById('preserved-files-library');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleTogglePrivacy = async (file) => {
    setBusyFileId(file.id);
    const res = await toggleFilePrivacy(file.id, !file.is_private);
    setBusyFileId(null);
    if (res.success) {
      toast.success(!file.is_private
        ? (isFrench ? 'Fichier passé en privé.' : 'File set to private.')
        : (isFrench ? 'Fichier rendu public.' : 'File set to public.'));
    } else {
      toast.error(res.error);
    }
  };

  const handleDeleteFile = async (file) => {
    setBusyFileId(file.id);
    const res = await deleteStoredFile(file.id);
    setBusyFileId(null);
    if (res.success) {
      toast.success(isFrench ? 'Fichier supprimé définitivement.' : 'File deleted.');
    } else {
      toast.error(res.error);
    }
  };

  const handleDownload = async (file) => {
    setBusyFileId(file.id);
    const res = await downloadStoredFile(file.id, file.original_name);
    setBusyFileId(null);
    if (!res.success && res.error) {
      toast.error(res.error);
    }
  };

  const categoryCards = [
    {
      key: 'community',
      label: isFrench ? 'Photos de la communauté' : (t.storage?.community || 'Community Photos'),
      icon: Image,
      data: categories.community || { bytes: 0, count: 0 }
    },
    {
      key: 'portfolio',
      label: t.storage?.portfolio || 'Portfolio',
      icon: Briefcase,
      data: categories.portfolio || { bytes: 0, count: 0 }
    },
    {
      key: 'videos',
      label: t.storage?.videos || 'Vidéos',
      icon: Video,
      data: categories.videos || { bytes: 0, count: 0 }
    },
    {
      key: 'documents',
      label: t.storage?.documents || 'Documents',
      icon: FileText,
      data: categories.documents || { bytes: 0, count: 0 }
    }
  ];

  const limits = storage.limits || {};

  return (
    <div className="bg-card rounded-2xl border border-border/50 p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-lg leading-tight">{t.storage?.title || 'Stockage unifié & Fichiers'}</h3>
            <p className="text-xs text-muted-foreground">
              {formatBytes(usedBytes, isFrench)}{' '}
              {quotaBytes ? `${t.storage?.usedOf || 'utilisés sur'} ${formatBytes(quotaBytes, isFrench)}` : ''}
              {quotaBytes ? ` (${percentage}%)` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {storage.deduplicated_saved_bytes > 0 && (
            <Badge variant="outline" className="bg-[#f7ad3e]/15 text-[#8f1b15] dark:text-[#f7ad3e] border-[#b66624]/40 w-fit">
              <Sparkles className="w-3.5 h-3.5 mr-1.5" />
              {formatBytes(storage.deduplicated_saved_bytes, isFrench)} {t.storage?.dedupSaved || 'économisés par déduplication'}
            </Badge>
          )}
          {limits.max_image_upload_bytes && (
            <Badge variant="secondary" className="text-[11px]">
              {isFrench
                ? `Limites/fichier : Photo ${formatBytes(limits.max_image_upload_bytes, true)} • Vidéo ${formatBytes(limits.max_video_upload_bytes || 20 * 1024 * 1024, true)}`
                : `Limits/file: Photo ${formatBytes(limits.max_image_upload_bytes, false)} • Video ${formatBytes(limits.max_video_upload_bytes || 20 * 1024 * 1024, false)}`}
            </Badge>
          )}
        </div>
      </div>

      {/* 80% / 95% / 100% Quota Threshold Warnings */}
      {warningLevel === 'warning_80' && (
        <div className="rounded-xl border border-[#b66624]/40 bg-[#f7ad3e]/10 p-3.5 text-xs text-[#8f1b15] dark:text-[#f7ad3e] flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">
              {isFrench
                ? `Votre espace de stockage commence à se remplir (${percentage}% utilisés).`
                : `Your storage is starting to fill up (${percentage}% used).`}
            </p>
            <p className="opacity-90 mt-0.5">
              {isFrench
                ? `Il vous reste ${formatBytes(remainingBytes, true)} disponibles. Les photos sont automatiquement compressées en WebP à l’envoi.`
                : `${formatBytes(remainingBytes, false)} remaining. Photos are automatically compressed to WebP on upload.`}
            </p>
          </div>
        </div>
      )}

      {warningLevel === 'critical_95' && (
        <div className="rounded-xl border border-[#98261c]/50 bg-[#98261c]/10 p-4 text-xs text-[#8f1b15] dark:text-[#f7ad3e] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                {isFrench
                  ? `Stockage presque plein (${percentage}%) — Il ne reste que ${formatBytes(remainingBytes, true)} !`
                  : `Storage almost full (${percentage}%) — Only ${formatBytes(remainingBytes, false)} remaining!`}
              </p>
              <p className="opacity-90 mt-0.5">
                {isFrench
                  ? 'Libérez de l’espace ou passez à un forfait supérieur pour éviter le blocage à 100 %.'
                  : 'Free up space or upgrade your plan before reaching 100%.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {showFileLibrary && (
              <Button size="sm" variant="outline" onClick={scrollToLibrary} className="h-8 text-xs rounded-full">
                {isFrench ? 'Supprimer des fichiers' : 'Delete files'}
              </Button>
            )}
            <Link to="/subscription">
              <Button size="sm" className="h-8 text-xs rounded-full">
                {isFrench ? 'Changer de plan' : 'Upgrade plan'}
              </Button>
            </Link>
          </div>
        </div>
      )}

      {warningLevel === 'full_100' && (
        <div className="rounded-xl border border-destructive/50 bg-destructive/10 p-4 text-xs text-destructive flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                {isFrench
                  ? 'Quota atteint à 100 % — Nouveaux téléversements bloqués.'
                  : 'Quota reached 100% — New uploads blocked.'}
              </p>
              <p className="opacity-90 mt-0.5">
                {isFrench
                  ? 'Vous pouvez toujours consulter, télécharger et supprimer vos fichiers existants pour libérer de l’espace.'
                  : 'You can still view, download, and delete existing files to free space.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {showFileLibrary && (
              <Button size="sm" variant="outline" onClick={scrollToLibrary} className="h-8 text-xs rounded-full border-destructive/40 text-destructive">
                {isFrench ? 'Supprimer des fichiers' : 'Delete files'}
              </Button>
            )}
            <Link to="/subscription">
              <Button size="sm" variant="destructive" className="h-8 text-xs rounded-full">
                {isFrench ? 'Changer de plan' : 'Upgrade plan'}
              </Button>
            </Link>
          </div>
        </div>
      )}

      {quotaBytes ? (
        <div className="space-y-1.5">
          <div className="h-2.5 w-full rounded-full bg-secondary overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${barColor}`}
              style={{ width: `${percentage}%` }}
            />
          </div>
          <div className="flex justify-between text-[11px] text-muted-foreground">
            <span>{isFrench ? 'Espace utilisé réel (dédupliqué)' : 'Actual deduplicated usage'}: {formatBytes(usedBytes, isFrench)}</span>
            <span>{isFrench ? 'Disponible' : 'Remaining'}: {formatBytes(remainingBytes, isFrench)}</span>
          </div>
        </div>
      ) : null}

      {/* Breakdown by category */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {categoryCards.map(({ key, label, icon: Icon, data }) => (
          <div key={key} className="rounded-xl bg-secondary/40 border border-border/40 p-3.5">
            <div className="flex items-center gap-2 text-muted-foreground mb-1.5">
              <Icon className="w-4 h-4 text-primary" />
              <span className="text-xs font-medium">{label}</span>
            </div>
            <p className="font-bold text-base">{formatBytes(data.bytes || 0, isFrench)}</p>
            <p className="text-[11px] text-muted-foreground">
              {data.count || 0} {isFrench ? 'fichier(s)' : 'file(s)'}
            </p>
          </div>
        ))}
      </div>

      {/* Preserved files library & recovery */}
      {showFileLibrary && (
        <div id="preserved-files-library" className="space-y-3 pt-2 border-t border-border/40">
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-sm">{t.storage?.myFiles || 'Bibliothèque des fichiers conservés'} ({files.length})</h4>
            <span className="text-[11px] text-muted-foreground">
              {isFrench ? 'Téléchargement, consultation et suppression toujours disponibles' : 'Download, browse & delete always enabled'}
            </span>
          </div>

          {files.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              {t.storage?.noFiles || 'Aucun fichier stocké pour le moment'}
            </p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {files.map((file) => {
                const isBusy = busyFileId === file.id;
                const canDelete = (file.references_count || 0) === 0;
                return (
                  <div
                    key={file.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-secondary/30 border border-border/40"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-sm truncate max-w-[260px]" title={file.original_name}>
                          {file.original_name}
                        </span>
                        <Badge variant="secondary" className="text-[10px]">
                          {formatBytes(file.size_bytes, isFrench)}
                        </Badge>
                        {file.compression?.applied && (
                          <Badge variant="outline" className="text-[10px] border-[#b66624]/40 text-[#b66624] dark:text-[#f7ad3e]">
                            WebP -{file.compression.savings_percent}%
                          </Badge>
                        )}
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${file.is_private ? 'border-[#8f1b15]/40 text-[#8f1b15] dark:text-[#f7ad3e]' : 'border-[#b66624]/40 text-[#98261c] dark:text-[#f7ad3e]'}`}
                        >
                          {file.is_private ? (
                            <><Lock className="w-2.5 h-2.5 mr-1" /> {t.storage?.privateBadge || 'Privé'}</>
                          ) : (
                            <><Globe className="w-2.5 h-2.5 mr-1" /> {t.storage?.publicBadge || 'Public'}</>
                          )}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {t.storage?.referencedIn || 'Utilisé dans'}:{' '}
                        {file.references?.length > 0
                          ? file.references.map((r) => r.label).join(', ')
                          : (isFrench ? 'Aucune référence active (supprimable)' : 'No active reference (deletable)')}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() => handleDownload(file)}
                        className="h-8 px-2.5 text-xs rounded-lg gap-1"
                        title={t.storage?.download || 'Télécharger'}
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{t.storage?.download || 'Télécharger'}</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={isBusy}
                        onClick={() => handleTogglePrivacy(file)}
                        className="h-8 px-2.5 text-xs rounded-lg gap-1"
                        title={file.is_private ? (t.storage?.makePublic || 'Rendre public') : (t.storage?.makePrivate || 'Passer en privé')}
                      >
                        {file.is_private ? <Globe className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                        <span className="hidden md:inline">{file.is_private ? (t.storage?.makePublic || 'Public') : (t.storage?.makePrivate || 'Privé')}</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={isBusy || !canDelete}
                        onClick={() => handleDeleteFile(file)}
                        className="h-8 px-2 text-destructive hover:text-destructive hover:bg-destructive/10 rounded-lg"
                        title={canDelete
                          ? (t.common?.delete || 'Supprimer')
                          : (t.storage?.inUseCannotDelete || 'Toujours utilisé ailleurs')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
