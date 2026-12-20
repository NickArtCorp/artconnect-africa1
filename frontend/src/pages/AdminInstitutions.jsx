import { useState, useEffect, useCallback } from 'react';
import { useLanguageStore, useAuthStore } from '@/store';
import { countryLabel, subregionLabel } from '@/lib/geoLabels';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Loader2,
  RefreshCw,
  Copy,
  Check,
  Users,
  Search,
  Plus,
  Settings2,
  PauseCircle,
  PlayCircle,
  Ticket,
  Building2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import axios from 'axios';

const apiUrlEnv = process.env.REACT_APP_API_URL;
const isLocalhostEnv = apiUrlEnv && (apiUrlEnv.includes('localhost') || apiUrlEnv.includes('127.0.0.1'));
const isBrowserOnLocalhost = typeof window !== 'undefined' && window.location && window.location.hostname === 'localhost';
const useApiUrl = apiUrlEnv && apiUrlEnv !== 'undefined' && (!isLocalhostEnv || isBrowserOnLocalhost);
const API_URL = useApiUrl ? apiUrlEnv : '';

const TIER_IDS = ['partenaire', 'basic', 'standard', 'premium', 'custom'];
const ORG_STATUS_IDS = ['pending_payment', 'active', 'suspended', 'expired'];
const CAPABILITY_IDS = ['overview', 'registrations', 'trends', 'advanced', 'export'];

const TIER_BADGE_MAP = {
  partenaire: 'bg-[#1d1d1b]/10 text-[#1d1d1b] dark:bg-white/10 dark:text-[#f5f2ec] border-[#1d1d1b]/20',
  basic: 'bg-[#b66624]/15 text-[#b66624] dark:text-[#f7ad3e] border-[#b66624]/30',
  standard: 'bg-[#98261c]/15 text-[#98261c] dark:text-[#f7ad3e] border-[#98261c]/30',
  premium: 'bg-[#f7ad3e]/20 text-[#8f1b15] dark:text-[#f7ad3e] border-[#f7ad3e]/50',
  custom: 'bg-[#8f1b15]/15 text-[#8f1b15] dark:text-[#f7ad3e] border-[#8f1b15]/35',
};

const ORG_STATUS_BADGE_MAP = {
  active: 'bg-[#f7ad3e]/20 text-[#1d1d1b] dark:text-[#f7ad3e] border-[#b66624]/35',
  pending_payment: 'bg-[#b66624]/15 text-[#b66624] dark:text-[#f7ad3e] border-[#b66624]/35',
  suspended: 'bg-[#8f1b15]/15 text-[#8f1b15] dark:text-[#f7ad3e] border-[#8f1b15]/35',
  expired: 'bg-muted text-muted-foreground border-border',
};

export default function AdminInstitutions() {
  const { t, language } = useLanguageStore();
  const { user, token } = useAuthStore();
  const navigate = useNavigate();

  const ORG_TIERS = TIER_IDS.map((id) => ({ id, label: t.admin?.tiers?.[id] || id }));
  const ORG_STATUSES = ORG_STATUS_IDS.map((id) => ({ id, label: t.admin?.orgStatuses?.[id] || id }));
  const CAPABILITY_OPTIONS = CAPABILITY_IDS.map((id) => ({ id, label: t.admin?.capabilities?.[id] || id }));

  const [activeTab, setActiveTab] = useState('organizations');
  const [institutions, setInstitutions] = useState([]);
  const [partnerCodes, setPartnerCodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [codeSearchTerm, setCodeSearchTerm] = useState('');

  const [regeneratingId, setRegeneratingId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [confirmRegenerateId, setConfirmRegenerateId] = useState(null);

  // Edit organization modal state
  const [editingOrg, setEditingOrg] = useState(null);
  const [savingOrg, setSavingOrg] = useState(false);
  const [orgForm, setOrgForm] = useState({
    tier: 'partenaire',
    status: 'active',
    custom_price_usd: '',
    max_codes: 1,
    max_users: 1,
    authorized_users_count: 1,
    campaigns_enabled: false,
    can_export: false,
    exports_limit_monthly: 0,
    expires_at: '',
    country_scope: '',
    allowed_sections: ['overview'],
  });

  // Create partner code modal state
  const [createCodeOpen, setCreateCodeOpen] = useState(false);
  const [creatingCode, setCreatingCode] = useState(false);
  const [togglingCodeId, setTogglingCodeId] = useState(null);
  const [codeForm, setCodeForm] = useState({
    organization_user_id: '',
    code: '',
    label: '',
    campaign_name: '',
    target_country: '',
    max_uses: '',
    expires_at: '',
    admin_override: false,
  });

  const fetchAllData = useCallback(async () => {
    if (!token) return;
    try {
      const [instRes, codesRes] = await Promise.all([
        axios.get(`${API_URL}/api/admin/institutions`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        axios.get(`${API_URL}/api/admin/partner-codes`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      setInstitutions(Array.isArray(instRes.data) ? instRes.data : []);
      setPartnerCodes(Array.isArray(codesRes.data?.codes) ? codesRes.data.codes : []);
    } catch (error) {
      toast.error(t.admin?.fetchInstitutionsFailed || 'Impossible de charger les organisations.');
    } finally {
      setLoading(false);
    }
  }, [token, t.admin?.fetchInstitutionsFailed]);

  useEffect(() => {
    if (!token) {
      navigate('/login');
      return;
    }
    if (!user) return;
    if (user.role !== 'admin') {
      navigate('/');
      return;
    }
    fetchAllData();
  }, [token, user, navigate, fetchAllData]);

  const executeRegenerate = async (id) => {
    if (!id) return;
    setConfirmRegenerateId(null);
    setRegeneratingId(id);
    try {
      await axios.post(
        `${API_URL}/api/admin/institutions/${encodeURIComponent(id)}/regenerate-code`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );
      toast.success(t.admin?.codeRegenerated || 'Code partenaire régénéré.');
      await fetchAllData();
    } catch (error) {
      toast.error(t.admin?.regenerationFailed || 'Erreur lors de la régénération.');
    } finally {
      setRegeneratingId(null);
    }
  };

  const copyToClipboard = (id, code) => {
    if (!code) return;
    navigator.clipboard.writeText(code);
    setCopiedId(id);
    toast.success(t.admin?.codeCopied || 'Code copié.');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const openEditOrgModal = (inst) => {
    const org = inst.organization_account || {};
    setEditingOrg(inst);
    setOrgForm({
      tier: org.tier || 'partenaire',
      status: org.status || 'pending_payment',
      custom_price_usd: org.custom_price_usd !== null && org.custom_price_usd !== undefined ? String(org.custom_price_usd) : '',
      max_codes: org.max_codes ?? 1,
      max_users: org.max_users ?? 1,
      authorized_users_count: org.authorized_users_count ?? 1,
      campaigns_enabled: Boolean(org.campaigns_enabled),
      can_export: Boolean(org.can_export),
      exports_limit_monthly: org.exports_limit_monthly ?? 0,
      expires_at: org.expires_at ? String(org.expires_at).slice(0, 10) : '',
      country_scope: org.country_scope ?? inst.country ?? '',
      allowed_sections: Array.isArray(org.allowed_sections) && org.allowed_sections.length > 0
        ? org.allowed_sections
        : ['overview'],
    });
  };

  const toggleOrgCapability = (capId, checked) => {
    setOrgForm((prev) => {
      const nextSet = new Set(prev.allowed_sections || []);
      if (checked) nextSet.add(capId);
      else nextSet.delete(capId);
      const nextSections = Array.from(nextSet);
      return {
        ...prev,
        allowed_sections: nextSections,
        campaigns_enabled: capId === 'registrations' ? Boolean(checked) : prev.campaigns_enabled,
        can_export: capId === 'export' ? Boolean(checked) : prev.can_export,
      };
    });
  };

  const handleSaveOrg = async (e) => {
    e.preventDefault();
    if (!editingOrg) return;
    setSavingOrg(true);
    try {
      const payload = {
        tier: orgForm.tier,
        status: orgForm.status,
        custom_price_usd: orgForm.custom_price_usd === '' ? null : Number(orgForm.custom_price_usd),
        max_codes: Number(orgForm.max_codes) || 1,
        max_users: Number(orgForm.max_users) || 1,
        authorized_users_count: Number(orgForm.authorized_users_count) || 1,
        campaigns_enabled: Boolean(orgForm.campaigns_enabled),
        can_export: Boolean(orgForm.can_export),
        exports_limit_monthly: Number(orgForm.exports_limit_monthly) || 0,
        expires_at: orgForm.expires_at ? `${orgForm.expires_at}T23:59:59.000Z` : null,
        country_scope: orgForm.country_scope.trim() || null,
        allowed_sections: orgForm.allowed_sections,
      };
      await axios.put(
        `${API_URL}/api/admin/organizations/${encodeURIComponent(editingOrg.id)}`,
        payload,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      toast.success(t.admin.orgSaved);
      setEditingOrg(null);
      await fetchAllData();
    } catch (error) {
      toast.error(error.response?.data?.detail || t.admin.orgSaveFailed);
    } finally {
      setSavingOrg(false);
    }
  };

  const openCreateCodeModal = (defaultOrgId = '') => {
    const selectedId = defaultOrgId || institutions[0]?.id || '';
    const selectedInst = institutions.find((i) => i.id === selectedId);
    setCodeForm({
      organization_user_id: selectedId,
      code: '',
      label: '',
      campaign_name: '',
      target_country: selectedInst?.country || '',
      max_uses: '',
      expires_at: '',
      admin_override: false,
    });
    setCreateCodeOpen(true);
  };

  const handleCreatePartnerCode = async (e) => {
    e.preventDefault();
    if (!codeForm.organization_user_id) {
      toast.error(t.admin.selectOrgFirst);
      return;
    }
    setCreatingCode(true);
    try {
      const payload = {
        organization_user_id: codeForm.organization_user_id,
        code: codeForm.code.trim() || undefined,
        label: codeForm.label.trim() || undefined,
        campaign_name: codeForm.campaign_name.trim() || undefined,
        target_country: codeForm.target_country.trim() || undefined,
        max_uses: codeForm.max_uses !== '' ? Number(codeForm.max_uses) : null,
        expires_at: codeForm.expires_at ? `${codeForm.expires_at}T23:59:59.000Z` : null,
        admin_override: Boolean(codeForm.admin_override),
      };
      await axios.post(`${API_URL}/api/admin/partner-codes`, payload, {
        headers: { Authorization: `Bearer ${token}` },
      });
      toast.success(t.admin.codeCreated);
      setCreateCodeOpen(false);
      await fetchAllData();
    } catch (error) {
      toast.error(error.response?.data?.detail || t.admin.codeCreateFailed);
    } finally {
      setCreatingCode(false);
    }
  };

  const handleToggleCodeStatus = async (codeRec) => {
    const nextStatus = codeRec.status === 'active' ? 'suspended' : 'active';
    setTogglingCodeId(codeRec.id);
    try {
      await axios.patch(
        `${API_URL}/api/admin/partner-codes/${encodeURIComponent(codeRec.id)}`,
        { status: nextStatus },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      toast.success(nextStatus === 'active' ? t.admin.codeReactivated : t.admin.codeSuspended);
      await fetchAllData();
    } catch (error) {
      toast.error(error.response?.data?.detail || t.admin.codeUpdateFailed);
    } finally {
      setTogglingCodeId(null);
    }
  };

  const filteredInstitutions = institutions.filter(
    (inst) =>
      inst.organization_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      inst.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      inst.country?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filteredCodes = partnerCodes.filter(
    (c) =>
      c.code?.toLowerCase().includes(codeSearchTerm.toLowerCase()) ||
      c.organization_name?.toLowerCase().includes(codeSearchTerm.toLowerCase()) ||
      c.campaign_name?.toLowerCase().includes(codeSearchTerm.toLowerCase()) ||
      c.label?.toLowerCase().includes(codeSearchTerm.toLowerCase())
  );

  return (
    <div className="container mx-auto px-4 py-8 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent inline-block">
            {t.admin?.institutions || 'Organisations & Partenaires'}
          </h1>
          <p className="text-muted-foreground mt-1">
            {t.admin?.manageAccess || 'Gérer les niveaux statistiques, droits d’export, utilisateurs et codes partenaires.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={() => openCreateCodeModal()}
            disabled={institutions.length === 0}
            className="rounded-full gap-2"
          >
            <Ticket className="w-4 h-4" />
            {t.admin.newCampaignCode}
          </Button>
          <Button
            onClick={() => navigate('/admin/create-partner')}
            className="rounded-full gap-2 shadow-lg shadow-primary/20"
          >
            <Plus className="w-4 h-4" />
            {t.admin.createPartner}
          </Button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="grid w-full max-w-lg grid-cols-2">
          <TabsTrigger value="organizations" className="gap-2">
            <Building2 className="w-4 h-4" />
            {t.admin.organizationsTab} ({institutions.length})
          </TabsTrigger>
          <TabsTrigger value="codes" className="gap-2">
            <Ticket className="w-4 h-4" />
            {t.admin.partnerCodesTab} ({partnerCodes.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="organizations" className="space-y-5">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              className="pl-10 rounded-full"
              placeholder={t.admin.searchPlaceholder}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          {loading ? (
            <div className="flex justify-center py-20">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : filteredInstitutions.length === 0 ? (
            <Card className="border-dashed py-20 text-center">
              <p className="text-muted-foreground">{t.admin.noInstitutions}</p>
            </Card>
          ) : (
            <div className="grid gap-4">
              {filteredInstitutions.map((inst) => {
                const org = inst.organization_account || {};
                const quote = inst.billing_quote || {};
                const codes = Array.isArray(inst.partner_codes) ? inst.partner_codes : [];
                const tier = org.tier || 'partenaire';
                const orgStatus = org.status || 'pending_payment';

                return (
                  <Card key={inst.id} className="overflow-hidden hover:border-primary/30 transition-colors">
                    <div className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                      <div className="flex items-start gap-4 min-w-0">
                        <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                          <Users className="w-6 h-6 text-primary" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-bold text-lg truncate">{inst.organization_name}</h3>
                            <Badge variant="outline" className={TIER_BADGE_MAP[tier] || ''}>
                              {t.admin.levelLabel} {t.admin?.tiers?.[tier] || tier}
                            </Badge>
                            <Badge variant="outline" className={ORG_STATUS_BADGE_MAP[orgStatus] || ''}>
                              {t.admin?.orgStatuses?.[orgStatus] || orgStatus}
                            </Badge>
                          </div>
                          <p className="text-sm text-muted-foreground">{inst.email}</p>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-muted-foreground">
                            <span>{countryLabel(inst.country, language)} • {subregionLabel(inst.subregion, language)}</span>
                            <span>
                              {t.admin.calculatedRate} <strong className="text-foreground">{quote.monthly_usd ?? org.computed_monthly_price_usd ?? 0} ${t.admin.perMonth}</strong>
                            </span>
                            <span>
                              {t.admin.codesLabel} <strong className="text-foreground">{codes.length}/{org.max_codes ?? 1}</strong>
                            </span>
                            <span>
                              {t.admin.usersLabel} <strong className="text-foreground">{org.authorized_users_count ?? 1}/{org.max_users ?? 1}</strong>
                            </span>
                            <span>
                              {t.admin.exportsMonth} <strong className="text-foreground">{org.can_export ? `${org.exports_used_this_month ?? 0}/${org.exports_limit_monthly ?? 0}` : t.admin.disabled}</strong>
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <div className="flex items-center gap-1.5 bg-secondary/30 p-1.5 rounded-lg border border-border/50">
                          <code className="text-sm font-mono px-2.5 py-0.5 font-bold text-primary">
                            {inst.partner_code || '---'}
                          </code>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            disabled={!inst.partner_code}
                            onClick={() => copyToClipboard(inst.id, inst.partner_code)}
                          >
                            {copiedId === inst.id ? <Check className="w-4 h-4 text-[#98261c] dark:text-[#f7ad3e]" /> : <Copy className="w-4 h-4" />}
                          </Button>
                        </div>

                        <Button
                          variant="outline"
                          size="sm"
                          className="rounded-full gap-1.5"
                          onClick={() => openEditOrgModal(inst)}
                        >
                          <Settings2 className="w-4 h-4" />
                          {t.admin.configureRights}
                        </Button>

                        <Button
                          variant="outline"
                          size="sm"
                          className="rounded-full gap-1.5"
                          onClick={() => openCreateCodeModal(inst.id)}
                        >
                          <Plus className="w-4 h-4" />
                          {t.admin.codeBtn}
                        </Button>

                        <Button
                          variant="ghost"
                          size="sm"
                          className="rounded-full"
                          disabled={regeneratingId === inst.id}
                          onClick={() => setConfirmRegenerateId(inst.id)}
                        >
                          {regeneratingId === inst.id ? (
                            <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-4 h-4 mr-1.5" />
                          )}
                          {t.admin.regenerateCode}
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="codes" className="space-y-5">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                className="pl-10 rounded-full"
                placeholder={t.admin.filterCodePlaceholder}
                value={codeSearchTerm}
                onChange={(e) => setCodeSearchTerm(e.target.value)}
              />
            </div>
            <Button onClick={() => openCreateCodeModal()} disabled={institutions.length === 0} className="rounded-full gap-2">
              <Plus className="w-4 h-4" />
              {t.admin.addCode}
            </Button>
          </div>

          {loading ? (
            <div className="flex justify-center py-20">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : filteredCodes.length === 0 ? (
            <Card className="border-dashed py-16 text-center">
              <p className="text-muted-foreground">{t.admin.noPartnerCodes}</p>
            </Card>
          ) : (
            <div className="grid gap-3">
              {filteredCodes.map((codeRec) => {
                const isActive = codeRec.status === 'active';
                return (
                  <Card key={codeRec.id} className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="text-sm font-mono font-bold px-2.5 py-0.5 rounded bg-primary/10 text-primary">
                          {codeRec.code}
                        </code>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          onClick={() => copyToClipboard(codeRec.id, codeRec.code)}
                        >
                          {copiedId === codeRec.id ? <Check className="w-3.5 h-3.5 text-[#98261c] dark:text-[#f7ad3e]" /> : <Copy className="w-3.5 h-3.5" />}
                        </Button>
                        <Badge
                          variant="outline"
                          className={
                            isActive
                              ? 'bg-[#f7ad3e]/20 text-[#1d1d1b] dark:text-[#f7ad3e] border-[#b66624]/35'
                              : 'bg-[#8f1b15]/15 text-[#8f1b15] dark:text-[#f7ad3e] border-[#8f1b15]/35'
                          }
                        >
                          {isActive ? t.admin.active : t.admin.suspended}
                        </Badge>
                        {codeRec.target_country && (
                          <Badge variant="secondary">{codeRec.target_country}</Badge>
                        )}
                      </div>
                      <p className="font-medium text-sm">
                        {codeRec.organization_name} — <span className="text-muted-foreground">{codeRec.campaign_name || codeRec.label}</span>
                      </p>
                      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                        <span>{t.admin.trackedSignups} <strong className="text-foreground">{codeRec.signups_count ?? 0}</strong></span>
                        <span>{t.admin.completedProfiles} <strong className="text-foreground">{codeRec.completed_profiles_count ?? 0}</strong></span>
                        <span>
                          {t.admin.usageCap}{' '}
                          <strong className="text-foreground">{codeRec.max_uses ?? t.admin.unlimited}</strong>
                        </span>
                        {codeRec.expires_at && (
                          <span>
                            {t.admin.expiresOn}{' '}
                            <strong className="text-foreground">
                              {new Date(codeRec.expires_at).toLocaleDateString(language || undefined)}
                            </strong>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        variant={isActive ? 'outline' : 'default'}
                        size="sm"
                        className="rounded-full gap-1.5"
                        disabled={togglingCodeId === codeRec.id}
                        onClick={() => handleToggleCodeStatus(codeRec)}
                      >
                        {togglingCodeId === codeRec.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : isActive ? (
                          <PauseCircle className="w-4 h-4" />
                        ) : (
                          <PlayCircle className="w-4 h-4" />
                        )}
                        {isActive ? t.admin.suspend : t.admin.reactivate}
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Dialog configuration organisation */}
      <Dialog open={Boolean(editingOrg)} onOpenChange={(open) => { if (!open) setEditingOrg(null); }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t.admin.configureOrgTitle} {editingOrg?.organization_name}</DialogTitle>
            <DialogDescription>
              {t.admin.configureOrgDesc}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveOrg} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="org-tier">{t.admin.statLevel}</Label>
                <select
                  id="org-tier"
                  className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                  value={orgForm.tier}
                  onChange={(e) => setOrgForm({ ...orgForm, tier: e.target.value })}
                >
                  {ORG_TIERS.map((tierOpt) => (
                    <option key={tierOpt.id} value={tierOpt.id}>{tierOpt.label}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="org-status">{t.admin.accessStatus}</Label>
                <select
                  id="org-status"
                  className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                  value={orgForm.status}
                  onChange={(e) => setOrgForm({ ...orgForm, status: e.target.value })}
                >
                  {ORG_STATUSES.map((st) => (
                    <option key={st.id} value={st.id}>{st.label}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="org-custom-price">{t.admin.customPriceOptional}</Label>
                <Input
                  id="org-custom-price"
                  type="number"
                  min="0"
                  placeholder={t.admin.standardPricePlaceholder}
                  value={orgForm.custom_price_usd}
                  onChange={(e) => setOrgForm({ ...orgForm, custom_price_usd: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="org-country-scope">{t.admin.countryScopeLabel}</Label>
                <Input
                  id="org-country-scope"
                  placeholder="Ex: Cameroon, Morocco..."
                  value={orgForm.country_scope}
                  onChange={(e) => setOrgForm({ ...orgForm, country_scope: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="org-max-codes">{t.admin.maxPartnerCodes}</Label>
                <Input
                  id="org-max-codes"
                  type="number"
                  min="1"
                  max="500"
                  value={orgForm.max_codes}
                  onChange={(e) => setOrgForm({ ...orgForm, max_codes: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="org-max-users">{t.admin.authorizedUsersLabel}</Label>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    id="org-max-users"
                    type="number"
                    min="1"
                    max="500"
                    value={orgForm.max_users}
                    onChange={(e) => setOrgForm({ ...orgForm, max_users: e.target.value })}
                  />
                  <Input
                    type="number"
                    min="1"
                    max="500"
                    value={orgForm.authorized_users_count}
                    onChange={(e) => setOrgForm({ ...orgForm, authorized_users_count: e.target.value })}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="org-exports-limit">{t.admin.monthlyExportsQuota}</Label>
                <Input
                  id="org-exports-limit"
                  type="number"
                  min="0"
                  max="10000"
                  value={orgForm.exports_limit_monthly}
                  onChange={(e) => setOrgForm({ ...orgForm, exports_limit_monthly: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="org-expires-at">{t.admin.contractEndDate}</Label>
                <Input
                  id="org-expires-at"
                  type="date"
                  value={orgForm.expires_at}
                  onChange={(e) => setOrgForm({ ...orgForm, expires_at: e.target.value })}
                />
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-border/50">
              <Label>{t.admin.allowedStatModules}</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {CAPABILITY_OPTIONS.map((cap) => {
                  const checked = (orgForm.allowed_sections || []).includes(cap.id);
                  return (
                    <label key={cap.id} className="flex items-center gap-2.5 text-sm cursor-pointer">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(val) => toggleOrgCapability(cap.id, Boolean(val))}
                      />
                      <span>{cap.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-6 pt-1">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <Checkbox
                  checked={orgForm.campaigns_enabled}
                  onCheckedChange={(val) => setOrgForm({ ...orgForm, campaigns_enabled: Boolean(val) })}
                />
                <span>{t.admin.campaignsEnabledLabel}</span>
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <Checkbox
                  checked={orgForm.can_export}
                  onCheckedChange={(val) => toggleOrgCapability('export', Boolean(val))}
                />
                <span>{t.admin.exportsAllowedLabel}</span>
              </label>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingOrg(null)}>
                {t.common?.cancel || t.auth?.cancel}
              </Button>
              <Button type="submit" disabled={savingOrg}>
                {savingOrg && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {t.admin?.save || t.common?.save}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog création code partenaire */}
      <Dialog open={createCodeOpen} onOpenChange={setCreateCodeOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t.admin.createCodeTitle}</DialogTitle>
            <DialogDescription>
              {t.admin.createCodeDesc}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreatePartnerCode} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="code-org">{t.admin.organizationLabel}</Label>
              <select
                id="code-org"
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                value={codeForm.organization_user_id}
                onChange={(e) => setCodeForm({ ...codeForm, organization_user_id: e.target.value })}
              >
                {institutions.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.organization_name} ({inst.email})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="code-value">{t.admin.customCodeOptional}</Label>
                <Input
                  id="code-value"
                  placeholder="Ex: CAMEROON-FEST-2026"
                  value={codeForm.code}
                  onChange={(e) => setCodeForm({ ...codeForm, code: e.target.value.toUpperCase() })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="code-country">{t.admin.targetCountryOptional}</Label>
                <Input
                  id="code-country"
                  placeholder="Ex: Cameroon"
                  value={codeForm.target_country}
                  onChange={(e) => setCodeForm({ ...codeForm, target_country: e.target.value })}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="code-campaign">{t.admin.campaignNameLabel}</Label>
              <Input
                id="code-campaign"
                placeholder="Ex: Bourse Jeunes Talents Douala"
                value={codeForm.campaign_name}
                onChange={(e) => setCodeForm({ ...codeForm, campaign_name: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="code-max-uses">{t.admin.usageCapOptional}</Label>
                <Input
                  id="code-max-uses"
                  type="number"
                  min="1"
                  placeholder={t.admin.unlimited}
                  value={codeForm.max_uses}
                  onChange={(e) => setCodeForm({ ...codeForm, max_uses: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="code-expires">{t.admin.expiryDateOptional}</Label>
                <Input
                  id="code-expires"
                  type="date"
                  value={codeForm.expires_at}
                  onChange={(e) => setCodeForm({ ...codeForm, expires_at: e.target.value })}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
              <Checkbox
                checked={codeForm.admin_override}
                onCheckedChange={(val) => setCodeForm({ ...codeForm, admin_override: Boolean(val) })}
              />
              <span>{t.admin.adminOverrideQuota}</span>
            </label>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateCodeOpen(false)}>
                {t.common?.cancel || t.auth?.cancel}
              </Button>
              <Button type="submit" disabled={creatingCode}>
                {creatingCode && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {t.admin.createCodeBtn}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(confirmRegenerateId)} onOpenChange={(open) => { if (!open) setConfirmRegenerateId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.admin?.regenerateCode || 'Régénérer le code'}</AlertDialogTitle>
            <AlertDialogDescription>
              {t.admin?.confirmRegenerate || 'Voulez-vous vraiment régénérer ce code partenaire ?'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common?.cancel || 'Annuler'}</AlertDialogCancel>
            <AlertDialogAction onClick={() => executeRegenerate(confirmRegenerateId)}>
              {t.common?.confirm || 'Confirmer'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
