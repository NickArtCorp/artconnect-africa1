import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { toast } from 'sonner';
import { useAuthStore, useLanguageStore } from '@/store';
import { StorageQuotaPanel } from '@/components/StorageQuotaPanel';
import { formatBytes, translateProfileTag, translateUserRole } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, Loader2, Sliders, Save, HardDrive, Users, Shield } from 'lucide-react';

const API = '/api';
const MB = 1024 * 1024;
const GB = 1024 * 1024 * 1024;

const PLAN_IDS = ['trial', 'basic', 'standard', 'premium', 'custom'];
const STATUS_IDS = ['trialing', 'active', 'read_only_grace', 'past_due', 'payment_failed', 'expired', 'cancelled'];

const PAYMENT_STATUS_OPTIONS = [
  { id: 'none', label: 'none' },
  { id: 'trial', label: 'trial' },
  { id: 'paid', label: 'paid' },
  { id: 'pending', label: 'pending' },
  { id: 'past_due', label: 'past_due' },
  { id: 'failed', label: 'failed' },
  { id: 'cancelled', label: 'cancelled' }
];

function toDateInputValue(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

export default function AdminSubscriptions() {
  const { user, token } = useAuthStore();
  const { t, language } = useLanguageStore();
  const navigate = useNavigate();
  const isFrenchBytes = Boolean(t.common?.isFrench);
  const PLAN_OPTIONS = PLAN_IDS.map((id) => ({ id, label: t.admin?.subPlans?.[id] || id }));
  const STATUS_OPTIONS = STATUS_IDS.map((id) => ({ id, label: t.admin?.subStatuses?.[id] || id }));

  const [subscribers, setSubscribers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [planFilter, setPlanFilter] = useState('all');
  const [includeDummy, setIncludeDummy] = useState(false);

  const [selectedUser, setSelectedUser] = useState(null);
  const [selectedStorageDetail, setSelectedStorageDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [saving, setSaving] = useState(false);

  const [formState, setFormState] = useState({
    plan: 'trial',
    status: 'trialing',
    payment_status: 'trial',
    custom_price_usd: '',
    custom_quota_value: '',
    custom_quota_unit: 'MB',
    trial_ends_at: '',
    grace_ends_at: '',
    next_renewal_at: ''
  });

  const fetchSubscribers = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (planFilter !== 'all') params.set('plan', planFilter);
      if (includeDummy) params.set('include_dummy', 'true');

      const res = await axios.get(`${API}/admin/subscriptions?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setSubscribers(res.data?.users || []);
    } catch {
      toast.error(t.admin.fetchSubFailed);
    } finally {
      setLoading(false);
    }
  }, [token, search, statusFilter, planFilter, includeDummy, t.admin.fetchSubFailed]);

  const [policyForm, setPolicyForm] = useState({
    max_image_upload_mb: 10,
    max_video_upload_mb: 20,
    max_document_upload_mb: 20,
    grace_period_days: 30,
    post_grace_retention_policy: 'preserve_indefinitely',
    post_grace_retention_days: 365,
    provider_max_file_mb: 100
  });
  const [savingPolicy, setSavingPolicy] = useState(false);

  const fetchStoragePolicy = useCallback(async () => {
    if (!token) return;
    try {
      const res = await axios.get(`${API}/admin/storage-settings`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const p = res.data?.storage_policy;
      if (p) {
        setPolicyForm({
          max_image_upload_mb: p.max_image_upload_mb ?? Math.round((p.max_image_upload_bytes || 10 * MB) / MB),
          max_video_upload_mb: p.max_video_upload_mb ?? Math.round((p.max_video_upload_bytes || 20 * MB) / MB),
          max_document_upload_mb: p.max_document_upload_mb ?? Math.round((p.max_document_upload_bytes || 20 * MB) / MB),
          grace_period_days: p.grace_period_days ?? 30,
          post_grace_retention_policy: p.post_grace_retention_policy || 'preserve_indefinitely',
          post_grace_retention_days: p.post_grace_retention_days ?? 365,
          provider_max_file_mb: Math.round((p.provider_max_file_bytes || 100 * MB) / MB)
        });
      }
    } catch {
      // ignore if settings unavailable
    }
  }, [token]);

  const handleSavePolicy = async () => {
    setSavingPolicy(true);
    try {
      const res = await axios.put(
        `${API}/admin/storage-settings`,
        {
          max_image_upload_mb: Number(policyForm.max_image_upload_mb),
          max_video_upload_mb: Number(policyForm.max_video_upload_mb),
          max_document_upload_mb: Number(policyForm.max_document_upload_mb),
          grace_period_days: Number(policyForm.grace_period_days),
          post_grace_retention_policy: policyForm.post_grace_retention_policy,
          post_grace_retention_days: Number(policyForm.post_grace_retention_days)
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const p = res.data?.storage_policy;
      if (p) {
        setPolicyForm((prev) => ({
          ...prev,
          max_image_upload_mb: p.max_image_upload_mb,
          max_video_upload_mb: p.max_video_upload_mb,
          max_document_upload_mb: p.max_document_upload_mb,
          grace_period_days: p.grace_period_days,
          post_grace_retention_policy: p.post_grace_retention_policy,
          post_grace_retention_days: p.post_grace_retention_days
        }));
      }
      toast.success(t.admin.policySaved);
    } catch (error) {
      toast.error(error.response?.data?.detail || t.admin.policySaveFailed);
    } finally {
      setSavingPolicy(false);
    }
  };

  useEffect(() => {
    if (!token) {
      navigate('/login');
      return;
    }
    if (user && user.role !== 'admin') {
      navigate('/');
      return;
    }
    if (user?.role === 'admin') {
      fetchSubscribers();
      fetchStoragePolicy();
    }
  }, [token, user, navigate, fetchSubscribers, fetchStoragePolicy]);

  const handleSelectUser = async (subUser) => {
    setSelectedUser(subUser);
    const s = subUser.subscription || {};
    const qBytes = s.custom_quota_bytes;
    let qVal = '';
    let qUnit = 'MB';
    if (typeof qBytes === 'number' && qBytes > 0) {
      if (qBytes >= GB && qBytes % GB === 0) {
        qVal = String(qBytes / GB);
        qUnit = 'GB';
      } else {
        qVal = String(Math.round((qBytes / MB) * 100) / 100);
        qUnit = 'MB';
      }
    }

    setFormState({
      plan: s.plan || 'trial',
      status: s.status || 'trialing',
      payment_status: s.payment_status || 'trial',
      custom_price_usd: s.custom_price_usd !== null && s.custom_price_usd !== undefined ? String(s.custom_price_usd) : '',
      custom_quota_value: qVal,
      custom_quota_unit: qUnit,
      trial_ends_at: toDateInputValue(s.trial_ends_at),
      grace_ends_at: toDateInputValue(s.grace_ends_at),
      next_renewal_at: toDateInputValue(s.next_renewal_at)
    });

    setLoadingDetail(true);
    try {
      const res = await axios.get(`${API}/admin/subscriptions/${encodeURIComponent(subUser.id)}/storage`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setSelectedStorageDetail(res.data?.storage || null);
    } catch {
      setSelectedStorageDetail(subUser.storage_usage || null);
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleSave = async () => {
    if (!selectedUser) return;
    setSaving(true);
    try {
      const payload = {
        plan: formState.plan,
        status: formState.status,
        payment_status: formState.payment_status,
        trial_ends_at: formState.trial_ends_at ? `${formState.trial_ends_at}T23:59:59.000Z` : null,
        grace_ends_at: formState.grace_ends_at ? `${formState.grace_ends_at}T23:59:59.000Z` : null,
        next_renewal_at: formState.next_renewal_at ? `${formState.next_renewal_at}T23:59:59.000Z` : null
      };

      if (formState.custom_price_usd !== '') {
        payload.custom_price_usd = Number(formState.custom_price_usd);
      } else {
        payload.custom_price_usd = null;
      }

      if (formState.custom_quota_value !== '') {
        const mult = formState.custom_quota_unit === 'GB' ? GB : MB;
        payload.custom_quota_bytes = Math.round(Number(formState.custom_quota_value) * mult);
      } else {
        payload.custom_quota_bytes = null;
      }

      const res = await axios.put(
        `${API}/admin/subscriptions/${encodeURIComponent(selectedUser.id)}`,
        payload,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      toast.success(t.admin.subUpdated);
      const updated = {
        ...selectedUser,
        subscription: res.data?.subscription,
        storage_usage: res.data?.storage
      };
      setSelectedUser(updated);
      setSubscribers((prev) =>
        prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
      );
      const storageRes = await axios.get(`${API}/admin/subscriptions/${encodeURIComponent(selectedUser.id)}/storage`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setSelectedStorageDetail(storageRes.data?.storage || null);
    } catch (error) {
      toast.error(error.response?.data?.detail || t.admin.subUpdateFailed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen pt-24 pb-16 px-4 md:px-8">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <span className="text-xs uppercase tracking-[0.3em] text-primary font-semibold">
              {t.admin.title}
            </span>
            <h1 className="text-3xl font-bold tracking-tight mt-1">
              {t.admin.subPageTitle}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              {t.admin.subPageSubtitle}
            </p>
          </div>
          <Badge variant="outline" className="w-fit gap-1.5 py-1.5 px-3">
            <Users className="w-3.5 h-3.5 text-primary" />
            {subscribers.length} {t.admin.accountsDisplayed}
          </Badge>
        </div>

        {/* Global Storage Limits & Trial Lifecycle Settings */}
        <Card className="border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <Shield className="w-4 h-4 text-primary" />
              {t.admin.uploadLimitsTitle}
            </CardTitle>
            <CardDescription>
              {(t.admin.uploadLimitsDesc || '{mb}').replace('{mb}', String(policyForm.provider_max_file_mb))}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">{t.admin.maxPhotoMb}</Label>
                <Input
                  type="number"
                  min="1"
                  max={policyForm.provider_max_file_mb}
                  value={policyForm.max_image_upload_mb}
                  onChange={(e) => setPolicyForm((s) => ({ ...s, max_image_upload_mb: e.target.value }))}
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">{t.admin.maxVideoMb}</Label>
                <Input
                  type="number"
                  min="1"
                  max={policyForm.provider_max_file_mb}
                  value={policyForm.max_video_upload_mb}
                  onChange={(e) => setPolicyForm((s) => ({ ...s, max_video_upload_mb: e.target.value }))}
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">{t.admin.maxDocMb}</Label>
                <Input
                  type="number"
                  min="1"
                  max={policyForm.provider_max_file_mb}
                  value={policyForm.max_document_upload_mb}
                  onChange={(e) => setPolicyForm((s) => ({ ...s, max_document_upload_mb: e.target.value }))}
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">{t.admin.gracePeriodDays}</Label>
                <Input
                  type="number"
                  min="1"
                  max="180"
                  value={policyForm.grace_period_days}
                  onChange={(e) => setPolicyForm((s) => ({ ...s, grace_period_days: e.target.value }))}
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">{t.admin.postGracePolicy}</Label>
                <Select
                  value={policyForm.post_grace_retention_policy}
                  onValueChange={(v) => setPolicyForm((s) => ({ ...s, post_grace_retention_policy: v }))}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="preserve_indefinitely">
                      {t.admin.preserveIndefinitely}
                    </SelectItem>
                    <SelectItem value="retention_window">
                      {t.admin.retentionWindow}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">{t.admin.retentionDays}</Label>
                <Input
                  type="number"
                  min="30"
                  max="3650"
                  disabled={policyForm.post_grace_retention_policy === 'preserve_indefinitely'}
                  value={policyForm.post_grace_retention_days}
                  onChange={(e) => setPolicyForm((s) => ({ ...s, post_grace_retention_days: e.target.value }))}
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button size="sm" onClick={handleSavePolicy} disabled={savingPolicy} className="rounded-full gap-1.5 px-5">
                {savingPolicy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                {t.admin.saveGlobalPolicy}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Filters */}
        <Card className="border-border/50">
          <CardContent className="pt-5 flex flex-col md:flex-row gap-3 items-stretch md:items-center">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.admin.searchSubPlaceholder}
                className="pl-9"
              />
            </div>

            <Select value={planFilter} onValueChange={setPlanFilter}>
              <SelectTrigger className="w-full md:w-48">
                <SelectValue placeholder={t.admin.planPlaceholder} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t.admin.allPlans}</SelectItem>
                {PLAN_OPTIONS.map((opt) => (
                  <SelectItem key={opt.id} value={opt.id}>{opt.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full md:w-52">
                <SelectValue placeholder={t.admin.statusPlaceholder} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t.admin.allStatuses}</SelectItem>
                {STATUS_OPTIONS.map((opt) => (
                  <SelectItem key={opt.id} value={opt.id}>{opt.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <label className="flex items-center gap-2 text-xs text-muted-foreground whitespace-nowrap cursor-pointer px-2">
              <input
                type="checkbox"
                checked={includeDummy}
                onChange={(e) => setIncludeDummy(e.target.checked)}
              />
              <span>{t.admin.includeSeedProfiles}</span>
            </label>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Subscriber List */}
          <div className="lg:col-span-5 space-y-3">
            {loading ? (
              <div className="flex justify-center py-16">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
              </div>
            ) : subscribers.length === 0 ? (
              <Card className="p-8 text-center text-sm text-muted-foreground">
                {t.admin.noMatchingSub}
              </Card>
            ) : (
              <div className="space-y-2.5 max-h-[680px] overflow-y-auto pr-1">
                {subscribers.map((item) => {
                  const sub = item.subscription || {};
                  const st = item.storage_usage || {};
                  const isSelected = selectedUser?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectUser(item)}
                      className={`w-full text-left p-4 rounded-2xl border transition-all ${
                        isSelected
                          ? 'bg-primary/5 border-primary shadow-sm'
                          : 'bg-card border-border/50 hover:border-primary/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-sm truncate">
                            {item.first_name} {item.last_name}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">{item.email}</p>
                        </div>
                        <Badge variant="outline" className="text-[10px] shrink-0">
                          {t.admin?.subStatuses?.[sub.status || 'trialing'] || sub.status || 'trialing'}
                        </Badge>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 mt-3 text-xs">
                        <span className="font-medium text-primary">
                          {t.admin?.subPlans?.[sub.plan] || sub.plan}
                          {sub.price_usd > 0 ? ` ($${sub.price_usd}/m)` : ''}
                        </span>
                        <span className="text-muted-foreground flex items-center gap-1">
                          <HardDrive className="w-3 h-3" />
                          {formatBytes(st.used_bytes || 0, isFrenchBytes)} / {formatBytes(sub.quota_bytes || 0, isFrenchBytes)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Detail & Editor */}
          <div className="lg:col-span-7 space-y-6">
            {!selectedUser ? (
              <Card className="p-12 text-center border-dashed">
                <Sliders className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
                <p className="text-sm text-muted-foreground">
                  {t.admin.selectSubHint}
                </p>
              </Card>
            ) : (
              <>
                <Card className="border-border/50">
                  <CardHeader>
                    <CardTitle className="flex items-center justify-between gap-2">
                      <span>{selectedUser.first_name} {selectedUser.last_name}</span>
                      <Badge variant="secondary">
                        {selectedUser.profile_tag
                          ? translateProfileTag(selectedUser.profile_tag, language)
                          : translateUserRole(selectedUser.role, language)}
                      </Badge>
                    </CardTitle>
                    <CardDescription>
                      {selectedUser.email} • {selectedUser.country || '—'}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label>{t.admin.planLabel}</Label>
                        <Select value={formState.plan} onValueChange={(v) => setFormState((s) => ({ ...s, plan: v }))}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {PLAN_OPTIONS.map((p) => (
                              <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label>{t.admin.accountStatusLabel}</Label>
                        <Select value={formState.status} onValueChange={(v) => setFormState((s) => ({ ...s, status: v }))}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {STATUS_OPTIONS.map((st) => (
                              <SelectItem key={st.id} value={st.id}>{st.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label>{t.admin.customMonthlyPrice}</Label>
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={formState.custom_price_usd}
                          onChange={(e) => setFormState((s) => ({ ...s, custom_price_usd: e.target.value }))}
                          placeholder="Ex: 25"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label>{t.admin.customQuotaLabel}</Label>
                        <div className="flex gap-2">
                          <Input
                            type="number"
                            min="0"
                            step="1"
                            value={formState.custom_quota_value}
                            onChange={(e) => setFormState((s) => ({ ...s, custom_quota_value: e.target.value }))}
                            placeholder="Ex: 10"
                          />
                          <Select
                            value={formState.custom_quota_unit}
                            onValueChange={(v) => setFormState((s) => ({ ...s, custom_quota_unit: v }))}
                          >
                            <SelectTrigger className="w-24"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="MB">{t.admin.mbUnit}</SelectItem>
                              <SelectItem value="GB">{t.admin.gbUnit}</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label>{t.admin.paymentStatusLabel}</Label>
                        <Select
                          value={formState.payment_status}
                          onValueChange={(v) => setFormState((s) => ({ ...s, payment_status: v }))}
                        >
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {PAYMENT_STATUS_OPTIONS.map((ps) => (
                              <SelectItem key={ps.id} value={ps.id}>{ps.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label>{t.admin.trialEndDate}</Label>
                        <Input
                          type="date"
                          value={formState.trial_ends_at}
                          onChange={(e) => setFormState((s) => ({ ...s, trial_ends_at: e.target.value }))}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label>{t.admin.graceEndDate}</Label>
                        <Input
                          type="date"
                          value={formState.grace_ends_at}
                          onChange={(e) => setFormState((s) => ({ ...s, grace_ends_at: e.target.value }))}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label>{t.admin.nextRenewalDate}</Label>
                        <Input
                          type="date"
                          value={formState.next_renewal_at}
                          onChange={(e) => setFormState((s) => ({ ...s, next_renewal_at: e.target.value }))}
                        />
                      </div>
                    </div>

                    <div className="flex justify-end pt-2">
                      <Button onClick={handleSave} disabled={saving} className="rounded-full gap-2 px-6">
                        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                        {t.admin.saveConfigBtn}
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                {loadingDetail ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="w-6 h-6 animate-spin text-primary" />
                  </div>
                ) : (
                  <StorageQuotaPanel storage={selectedStorageDetail} showFileLibrary />
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
