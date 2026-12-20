import { useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useInstitutionStore, useAuthStore, useLanguageStore } from '@/store';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Loader2, ShieldCheck, BarChart3, Globe, Users, CheckCircle2, Lock, Building2, AlertCircle, KeyRound, Download, Info
} from 'lucide-react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';

export default function Checkout() {
  const {
    isLoading,
    hasPaid,
    organizationAccount,
    orgPlans,
    orgAddons,
    paymentProviders,
    fetchOrgPlans,
    fetchOrgMe,
    startOrgCheckout,
    verifyOrgSession
  } = useInstitutionStore();
  const { user } = useAuthStore();
  const { t, language } = useLanguageStore();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const isFrench = language === 'fr' || t?.common?.isFrench;

  const [selectedTier, setSelectedTier] = useState('basic');
  const [maxCodes, setMaxCodes] = useState(2);
  const [maxUsers, setMaxUsers] = useState(2);
  const [campaignsEnabled, setCampaignsEnabled] = useState(true);
  const [canExport, setCanExport] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [webhookPending, setWebhookPending] = useState(false);

  useEffect(() => {
    fetchOrgPlans();
    if (user && (user.role === 'personne_morale' || user.role === 'partenaire' || user.role === 'admin')) {
      fetchOrgMe();
    }
  }, [fetchOrgPlans, fetchOrgMe, user]);

  useEffect(() => {
    const sessionId = searchParams.get('session_id');
    const cancelledParam = searchParams.get('cancelled');
    if (sessionId) {
      verifyOrgSession(sessionId).then((res) => {
        if (res.success && res.confirmed) {
          toast.success(isFrench ? 'Accès organisation confirmé par webhook !' : 'Organization access confirmed!');
          setTimeout(() => navigate('/statistics'), 1200);
        } else if (res.pending_webhook) {
          setWebhookPending(true);
          toast.info(isFrench ? 'Paiement reçu : en attente de confirmation webhook serveur.' : 'Payment recorded: awaiting webhook confirmation.');
        } else if (res.error) {
          toast.error(res.error);
        }
        setSearchParams({}, { replace: true });
      });
    } else if (cancelledParam) {
      toast.info(isFrench ? 'Paiement annulé.' : 'Payment cancelled.');
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, verifyOrgSession, navigate, isFrench]);

  const selectableTiers = useMemo(() => {
    const fallback = [
      {
        id: 'basic',
        name_fr: 'Basic Organisation',
        base_price_usd: 49,
        included_codes: 2,
        included_users: 2,
        campaigns_included: true,
        can_export: false,
        description_fr: 'Inscriptions et profils complétés par période et campagnes de codes partenaires.'
      },
      {
        id: 'standard',
        name_fr: 'Standard Organisation',
        base_price_usd: 149,
        included_codes: 5,
        included_users: 5,
        campaigns_included: true,
        can_export: false,
        description_fr: 'Tendances par discipline, pays, région, ville, genre et activité.'
      },
      {
        id: 'premium',
        name_fr: 'Premium Organisation',
        base_price_usd: 349,
        included_codes: 15,
        included_users: 15,
        campaigns_included: true,
        can_export: true,
        description_fr: 'Tableaux de bord complets, comparaisons multi-pays et exports agrégés anonymisés.'
      }
    ];
    const source = (orgPlans && orgPlans.length > 0 ? orgPlans : fallback).filter((tier) => tier.id !== 'partenaire');
    return source.filter((tier) => tier.id !== 'custom' || organizationAccount?.tier === 'custom');
  }, [orgPlans, organizationAccount?.tier]);

  const activeTierDef = selectableTiers.find((item) => item.id === selectedTier) || selectableTiers[0];

  const handleSelectTier = (tier) => {
    setSelectedTier(tier.id);
    setMaxCodes(tier.included_codes || 2);
    setMaxUsers(tier.included_users || 2);
    setCampaignsEnabled(Boolean(tier.campaigns_included));
    setCanExport(Boolean(tier.can_export));
  };

  const quote = useMemo(() => {
    if (!activeTierDef) return { monthly_usd: 0, breakdown: { base_usd: 0, extra_codes_usd: 0, extra_users_usd: 0, campaigns_usd: 0, export_usd: 0 } };
    if (activeTierDef.id === 'custom' && typeof organizationAccount?.custom_price_usd === 'number') {
      return {
        monthly_usd: organizationAccount.custom_price_usd,
        breakdown: { base_usd: organizationAccount.custom_price_usd, extra_codes_usd: 0, extra_users_usd: 0, campaigns_usd: 0, export_usd: 0 }
      };
    }
    const addons = orgAddons || { extra_code_usd: 15, extra_user_usd: 20, campaigns_addon_usd: 25, export_addon_usd: 60 };
    const baseUsd = activeTierDef.base_price_usd ?? 49;
    const extraCodesUsd = Math.max(0, maxCodes - (activeTierDef.included_codes || 1)) * addons.extra_code_usd;
    const extraUsersUsd = Math.max(0, maxUsers - (activeTierDef.included_users || 1)) * addons.extra_user_usd;
    const campaignsUsd = campaignsEnabled && !activeTierDef.campaigns_included ? addons.campaigns_addon_usd : 0;
    const exportUsd = canExport && !activeTierDef.can_export ? addons.export_addon_usd : 0;
    return {
      monthly_usd: Math.round((baseUsd + extraCodesUsd + extraUsersUsd + campaignsUsd + exportUsd) * 100) / 100,
      breakdown: {
        base_usd: baseUsd,
        extra_codes_usd: extraCodesUsd,
        extra_users_usd: extraUsersUsd,
        campaigns_usd: campaignsUsd,
        export_usd: exportUsd
      }
    };
  }, [activeTierDef, orgAddons, maxCodes, maxUsers, campaignsEnabled, canExport, organizationAccount?.custom_price_usd]);

  if (user && (user.role === 'personne_physique' || user.role === 'artist')) {
    return <Navigate to="/subscription" replace />;
  }

  if (!user) {
    return (
      <div className="min-h-screen pt-24 flex items-center justify-center px-4">
        <Card className="max-w-md w-full text-center p-8">
          <Lock className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h2 className="text-xl font-bold mb-2">{t.checkout.loginRequired}</h2>
          <p className="text-muted-foreground mb-4">{t.checkout.signInInstitution}</p>
          <Button onClick={() => navigate('/login')} className="rounded-full w-full">
            {t.nav.signIn}
          </Button>
        </Card>
      </div>
    );
  }

  const isEligibleForCheckout =
    user.role === 'admin' ||
    user.role === 'partenaire' ||
    user.role === 'personne_morale' ||
    user.account_type === 'partner';

  if (!isEligibleForCheckout) {
    return (
      <div className="min-h-screen pt-24 flex items-center justify-center px-4">
        <Card className="max-w-md w-full text-center p-8">
          <Building2 className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h2 className="text-xl font-bold mb-2">{t.checkout.institutionsOnly}</h2>
          <p className="text-muted-foreground mb-4">{t.checkout.accessReserved}</p>
          <Button variant="outline" onClick={() => navigate('/discover')} className="rounded-full w-full">
            {t.nav.discover}
          </Button>
        </Card>
      </div>
    );
  }

  const stripeConfigured = Boolean(paymentProviders?.stripe?.configured);
  const cameroonConfigured = Boolean(paymentProviders?.cameroon_local?.configured);
  const canPayOnline = stripeConfigured || cameroonConfigured;
  const isOrgAlreadyActive = Boolean(organizationAccount?.is_access_active || hasPaid);

  const handleCheckout = async () => {
    if (!canPayOnline) {
      toast.error('Aucun prestataire de paiement configuré côté serveur.');
      return;
    }
    if (!consentAccepted) {
      toast.error('Veuillez confirmer votre consentement avant de poursuivre.');
      return;
    }
    const res = await startOrgCheckout(
      {
        tier: selectedTier,
        max_codes: maxCodes,
        max_users: maxUsers,
        campaigns_enabled: campaignsEnabled,
        can_export: canExport
      },
      consentAccepted
    );
    if (res.success && res.checkout_url) {
      window.location.href = res.checkout_url;
      return;
    }
    toast.error(res.error || 'Paiement indisponible.');
  };

  return (
    <div className="min-h-screen pt-24 pb-16 px-4 flex items-center justify-center">
      <div className="max-w-4xl w-full space-y-6">
        {/* Header */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="text-center">
          <Badge variant="outline" className="mb-4 text-xs px-3 py-1">
            <Building2 className="w-3 h-3 mr-1" />
            {isFrench ? 'Système dédié Organisations & Partenaires' : 'Dedicated Organizations & Partners System'}
          </Badge>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight mb-3">
            {isFrench ? 'Licences Statistiques & Codes Partenaires' : 'Organization Statistics & Partner Codes'}
          </h1>
          <p className="text-muted-foreground max-w-2xl mx-auto text-sm">
            {isFrench
              ? 'Système entièrement distinct des abonnements individuels artistes. Données strictement agrégées et anonymisées par défaut.'
              : 'Completely separate from individual artist subscriptions. Strictly aggregated and anonymized statistics by default.'}
          </p>
        </motion.div>

        {webhookPending && (
          <div className="rounded-2xl border border-[#b66624]/40 bg-[#f7ad3e]/10 p-4 flex items-start gap-3">
            <Info className="w-5 h-5 text-[#b66624] dark:text-[#f7ad3e] shrink-0 mt-0.5" />
            <p className="text-xs md:text-sm">
              Paiement transmis côté Stripe. L’activation de la licence s’effectue uniquement à réception du webhook serveur signé.
            </p>
          </div>
        )}

        {isOrgAlreadyActive && (
          <Card className="border-[#b66624]/40 bg-[#f7ad3e]/10">
            <CardContent className="p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-8 h-8 text-[#98261c] dark:text-[#f7ad3e] shrink-0" />
                <div>
                  <p className="font-semibold">
                    Accès actif — Niveau {organizationAccount?.tier_name_fr || organizationAccount?.tier}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {organizationAccount?.max_codes} code(s) max • {organizationAccount?.max_users} utilisateur(s) autorisé(s)
                    {organizationAccount?.can_export ? ' • Exports anonymisés activés' : ''}
                  </p>
                </div>
              </div>
              <Button onClick={() => navigate('/statistics')} className="rounded-full shrink-0">
                Accéder aux statistiques
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Tier Selection */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {selectableTiers.map((tier) => {
            const isSelected = selectedTier === tier.id;
            return (
              <Card
                key={tier.id}
                onClick={() => handleSelectTier(tier)}
                className={`cursor-pointer transition-all ${
                  isSelected ? 'border-primary ring-2 ring-primary/20 shadow-md' : 'border-border/60 hover:border-primary/40'
                }`}
              >
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-lg">{tier.name_fr}</CardTitle>
                    {isSelected && <Badge>Sélectionné</Badge>}
                  </div>
                  <CardDescription className="text-xs">{tier.description_fr}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  <div className="text-2xl font-bold text-primary">
                    {tier.base_price_usd !== null ? `$${tier.base_price_usd}` : 'Sur mesure'}
                    <span className="text-xs font-normal text-muted-foreground"> USD / mois</span>
                  </div>
                  <p className="text-muted-foreground">• Jusqu’à {tier.included_codes} codes partenaires inclus</p>
                  <p className="text-muted-foreground">• Jusqu’à {tier.included_users} utilisateurs inclus</p>
                  <p className="text-muted-foreground">• {tier.can_export ? 'Exports CSV/JSON anonymisés inclus' : 'Exports en option (+60 $)'}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Configurator & Price Breakdown */}
        <Card className="border-primary/20">
          <CardHeader>
            <CardTitle className="text-xl flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-primary" />
              Configuration de votre licence mensuelle
            </CardTitle>
            <CardDescription>
              Ajustez le nombre de codes partenaires, d’utilisateurs autorisés et les options statistiques.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="org-max-codes" className="flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5" />
                  Nombre de codes partenaires
                </Label>
                <Input
                  id="org-max-codes"
                  type="number"
                  min={activeTierDef?.included_codes || 1}
                  max={200}
                  value={maxCodes}
                  onChange={(e) => setMaxCodes(Math.max(activeTierDef?.included_codes || 1, Number(e.target.value) || 1))}
                />
                <p className="text-[11px] text-muted-foreground">
                  +{orgAddons?.extra_code_usd || 15} $ USD/mois par code supplémentaire
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="org-max-users" className="flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  Utilisateurs autorisés
                </Label>
                <Input
                  id="org-max-users"
                  type="number"
                  min={activeTierDef?.included_users || 1}
                  max={200}
                  value={maxUsers}
                  onChange={(e) => setMaxUsers(Math.max(activeTierDef?.included_users || 1, Number(e.target.value) || 1))}
                />
                <p className="text-[11px] text-muted-foreground">
                  +{orgAddons?.extra_user_usd || 20} $ USD/mois par utilisateur supplémentaire
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center gap-2.5 p-3 rounded-xl border border-border/60 bg-secondary/20 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={campaignsEnabled}
                  disabled={Boolean(activeTierDef?.campaigns_included)}
                  onChange={(e) => setCampaignsEnabled(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                <span>Suivi des campagnes & inscriptions par code</span>
              </label>
              <label className="flex items-center gap-2.5 p-3 rounded-xl border border-border/60 bg-secondary/20 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={canExport}
                  disabled={Boolean(activeTierDef?.can_export)}
                  onChange={(e) => setCanExport(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                <span className="flex items-center gap-1">
                  <Download className="w-3.5 h-3.5" />
                  Exports agrégés anonymisés (+60 $/mois si non inclus)
                </span>
              </label>
            </div>

            {/* Summary before confirmation */}
            <div className="bg-secondary/30 rounded-xl p-5 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Formule choisie :</span>
                <span className="font-semibold">{activeTierDef?.name_fr}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Période de facturation :</span>
                <span>Mensuelle (USD)</span>
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Base formule :</span>
                <span>${quote.breakdown.base_usd} USD</span>
              </div>
              {quote.breakdown.extra_codes_usd > 0 && (
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Codes supplémentaires :</span>
                  <span>+${quote.breakdown.extra_codes_usd} USD</span>
                </div>
              )}
              {quote.breakdown.extra_users_usd > 0 && (
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Utilisateurs supplémentaires :</span>
                  <span>+${quote.breakdown.extra_users_usd} USD</span>
                </div>
              )}
              {quote.breakdown.export_usd > 0 && (
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Option Export anonymisé :</span>
                  <span>+${quote.breakdown.export_usd} USD</span>
                </div>
              )}
              <div className="flex justify-between items-center border-t border-border/40 pt-3">
                <span className="font-semibold">Total mensuel :</span>
                <span className="text-2xl font-bold text-primary">${quote.monthly_usd} USD / mois</span>
              </div>
            </div>

            {/* Cameroon Payment Provider & Missing Merchant Configuration Notice */}
            <div className="rounded-xl border border-[#b66624]/35 bg-[#f7ad3e]/10 p-4 space-y-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-[#8f1b15] dark:text-[#f7ad3e]">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  {canPayOnline
                    ? 'Information encaissement & reversement Cameroun (Stripe USD)'
                    : 'Paiement en ligne désactivé — configuration prestataire requise'}
                </span>
              </div>
              <p className="text-foreground/85 leading-relaxed">
                {paymentProviders?.stripe?.note_fr ||
                  'Stripe encaisse en USD/EUR par carte internationale et ne permet pas le reversement direct au Cameroun (FCFA / Mobile Money). Aucun taux FCFA fixe n’est garanti.'}
              </p>
              {!canPayOnline && (
                <div className="pt-1 space-y-1">
                  <p className="font-semibold text-foreground">Éléments exacts requis pour activer l’encaissement :</p>
                  <ul className="list-disc pl-5 space-y-0.5 text-muted-foreground">
                    <li>Pour cartes internationales (USD) : `STRIPE_SECRET_KEY` et `STRIPE_WEBHOOK_SECRET` configurés côté serveur + endpoint webhook HTTPS.</li>
                    {(paymentProviders?.cameroon_local?.required_elements || []).map((reqItem) => (
                      <li key={reqItem}>{reqItem}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <label className="flex items-start gap-3 rounded-xl border border-border/60 bg-secondary/20 p-3.5 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-primary shrink-0"
              />
              <span>
                J’accepte le tarif mensuel de <strong>${quote.monthly_usd} USD / mois</strong>, l’accès limité aux statistiques agrégées anonymisées et l’activation après confirmation webhook serveur.
              </span>
            </label>

            <Button
              onClick={handleCheckout}
              disabled={!canPayOnline || isLoading}
              className="w-full rounded-full h-12 text-base font-semibold"
              size="lg"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                  Redirection sécurisée...
                </>
              ) : !canPayOnline ? (
                <>
                  <Lock className="w-5 h-5 mr-2" />
                  Paiement désactivé (compte marchand & clés serveur requis)
                </>
              ) : (
                <>
                  <ShieldCheck className="w-5 h-5 mr-2" />
                  Payer ${quote.monthly_usd} USD / mois via Stripe
                </>
              )}
            </Button>

            <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Globe className="w-3.5 h-3.5" />
              <span>Aucune donnée personnelle individuelle n’est partagée dans les exports statistiques.</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
