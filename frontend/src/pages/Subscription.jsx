import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuthStore, useLanguageStore, useNotificationStore, useSubscriptionStore } from '@/store';
import { StorageQuotaPanel, SubscriptionStatusBanner } from '@/components/StorageQuotaPanel';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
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
import { formatBytes } from '@/lib/utils';
import {
  CheckCircle2, Loader2, Shield, Sparkles, Sliders, Building2, AlertCircle, XCircle, Bell, Check, RefreshCw, Info, ArrowRight, CreditCard, Lock
} from 'lucide-react';
import { toast } from 'sonner';

export default function Subscription() {
  const { user, fetchUser } = useAuthStore();
  const { t, language } = useLanguageStore();
  const {
    plans,
    providerConfigured,
    paymentProviders,
    graceDays,
    storagePolicy,
    subscription,
    storage,
    isLoading,
    isCheckoutLoading,
    fetchPlans,
    fetchMySubscription,
    startCheckout,
    changePlan,
    reactivateSubscription,
    verifySession,
    cancelSubscription
  } = useSubscriptionStore();
  const { notifications, fetchNotifications, markAsRead } = useNotificationStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedPlanLoading, setSelectedPlanLoading] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] = useState(null);
  const [webhookPendingNotice, setWebhookPendingNotice] = useState(false);
  const navigate = useNavigate();

  const isFrench = language === 'fr' || t?.common?.isFrench;

  useEffect(() => {
    fetchPlans();
    if (user) {
      fetchMySubscription();
      fetchNotifications();
    }
  }, [fetchPlans, fetchMySubscription, fetchNotifications, user]);

  useEffect(() => {
    const sessionId = searchParams.get('session_id');
    const cancelledParam = searchParams.get('cancelled');
    if (sessionId) {
      verifySession(sessionId).then((res) => {
        if (res.success) {
          if (res.confirmed) {
            setWebhookPendingNotice(false);
            toast.success(t.subscription?.activatedSuccess || 'Abonnement confirmé par webhook et activé avec succès !');
          } else if (res.pending_webhook) {
            setWebhookPendingNotice(true);
            toast.info(res.detail || 'Paiement enregistré : en attente de confirmation webhook serveur.');
          }
        } else if (res.error) {
          toast.error(res.error);
        }
        setSearchParams({}, { replace: true });
      });
    } else if (cancelledParam) {
      toast.info(isFrench ? 'Paiement annulé par l’utilisateur.' : 'Payment cancelled.');
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, verifySession, t.subscription?.activatedSuccess, isFrench]);

  if (!user) {
    return (
      <div className="min-h-screen pt-28 flex items-center justify-center px-4 bg-background">
        <Card className="max-w-md w-full text-center p-8 shadow-xl border-border/60">
          <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4 text-primary">
            <Lock className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold mb-2">{t.checkout?.loginRequired || 'Connexion requise'}</h2>
          <p className="text-sm text-muted-foreground mb-6">
            {isFrench
              ? 'Veuillez vous connecter à votre compte artiste ou professionnel pour accéder à la gestion de votre abonnement et de votre espace de stockage.'
              : 'Sign in with your artist or professional account to manage your subscription and storage.'}
          </p>
          <Button onClick={() => navigate('/login')} className="rounded-full w-full py-6 font-semibold shadow-lg shadow-primary/20">
            {t.nav.signIn}
          </Button>
        </Card>
      </div>
    );
  }

  const isIndividual = user.role === 'personne_physique' || user.role === 'artist';
  if (!isIndividual) {
    return (
      <div className="min-h-screen pt-28 flex items-center justify-center px-4 bg-background">
        <Card className="max-w-lg w-full text-center p-8 space-y-5 shadow-xl border-border/60">
          <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto text-primary">
            <Building2 className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-2xl font-bold">
              {isFrench ? 'Espace Organisations & Partenaires' : 'Organizations & Partners'}
            </h2>
            <p className="text-sm text-muted-foreground mt-2">
              {isFrench
                ? 'Les abonnements mensuels individuels (Basic, Standard, Premium) concernent exclusivement les artistes et professionnels. Les organisations disposent d’un système institutionnel séparé.'
                : 'Individual monthly plans apply only to artists and professionals. Organizations use their separate institutional access system.'}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            {(user.role === 'personne_morale' || user.role === 'partenaire') && (
              <Link to="/checkout">
                <Button className="rounded-full px-6">{t.nav.institutionAccess}</Button>
              </Link>
            )}
            {user.role === 'admin' && (
              <Link to="/admin/subscriptions">
                <Button className="rounded-full px-6">{t.admin?.subscriptions || 'Abonnements & Quotas'}</Button>
              </Link>
            )}
            <Link to="/dashboard">
              <Button variant="outline" className="rounded-full px-6">{t.nav.dashboard}</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  const activeSub = subscription || user.subscription;
  const activeStorage = storage || user.storage_usage;
  const selectablePlans = (plans || []).filter((p) => p.id !== 'trial');
  const configuredGraceDays = activeSub?.grace_period_days_configured || storagePolicy?.grace_period_days || graceDays || 30;
  const retentionPolicy = activeSub?.post_grace_retention_policy || storagePolicy?.post_grace_retention_policy || 'preserve_indefinitely';
  const retentionDays = activeSub?.post_grace_retention_days || storagePolicy?.post_grace_retention_days || 365;
  const unreadLifecycleNotifications = (notifications || []).filter((n) => !n.read);

  const openConfirmationForPlan = (plan, actionType) => {
    if (!providerConfigured) {
      toast.error(
        isFrench
          ? 'Aucun prestataire de paiement configuré côté serveur. Contactez l’administration.'
          : 'No payment provider configured on server.'
      );
      return;
    }
    if (!consentAccepted) {
      toast.error(
        isFrench
          ? 'Veuillez cocher la case de consentement explicite ci-dessous avant de procéder au paiement.'
          : 'Please check the explicit consent box before proceeding.'
      );
      return;
    }
    const priceUsd = plan.id === 'custom' ? (activeSub?.custom_price_usd ?? 0) : (plan.price_usd || 0);
    setPendingConfirmation({
      planId: plan.id,
      planName: isFrench ? plan.name_fr : plan.name_en,
      priceUsd,
      quotaLabel: plan.id === 'custom' && activeSub?.quota_bytes
        ? formatBytes(activeSub.quota_bytes, isFrench)
        : formatBytes(plan.quota_bytes || 0, isFrench),
      actionType
    });
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirmation) return;
    const { planId, actionType } = pendingConfirmation;
    setPendingConfirmation(null);
    setSelectedPlanLoading(planId);

    let res;
    if (actionType === 'change') {
      res = await changePlan(planId, consentAccepted);
    } else if (actionType === 'reactivate') {
      res = await reactivateSubscription(planId, consentAccepted);
    } else {
      res = await startCheckout(planId, consentAccepted);
    }

    setSelectedPlanLoading(null);
    if (res.success && res.checkout_url) {
      window.location.href = res.checkout_url;
      return;
    }
    if (res.success && res.pending_webhook) {
      setWebhookPendingNotice(true);
      toast.info(res.detail || 'Mise à jour transmise, en attente de confirmation webhook.');
      fetchMySubscription();
      return;
    }
    toast.error(res.error || 'Paiement indisponible.');
  };

  const handleCancel = async () => {
    setCancelling(true);
    const res = await cancelSubscription();
    setCancelling(false);
    if (res.success) {
      toast.success(res.detail || t.subscription?.cancelledSuccess || 'Résiliation enregistrée. Vos fichiers restent conservés.');
      fetchUser();
    } else {
      toast.error(res.error || 'Erreur lors de la résiliation.');
    }
  };

  const isReactivatable = Boolean(
    activeSub &&
    (activeSub.cancel_at_period_end ||
      ['cancelled', 'expired', 'read_only_grace', 'past_due', 'payment_failed'].includes(activeSub.status))
  );

  return (
    <div className="min-h-screen pt-24 pb-20 px-4 md:px-8 bg-gradient-to-b from-background via-background/95 to-secondary/20">
      <div className="max-w-6xl mx-auto space-y-8">
        
        {/* Enterprise Header Section */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-border/50 pb-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isFrench ? 'Espace Facturation & Quotas ArtConnect' : 'Billing & Quota Management'}</span>
            </div>
            <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight">
              {t.subscription?.title || 'Abonnement & Stockage Professionnel'}
            </h1>
            <p className="text-muted-foreground text-sm md:text-base max-w-2xl leading-relaxed">
              {t.subscription?.subtitle || 'Gérez votre formule mensuelle, suivez votre espace de stockage dédupliqué et consultez l’état de vos services en toute transparence.'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link to="/dashboard">
              <Button variant="outline" className="rounded-full shadow-sm gap-2">
                {t.nav.dashboard}
                <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
          </div>
        </div>

        {/* Webhook Confirmation Notice */}
        {webhookPendingNotice && (
          <div className="rounded-2xl border border-[#b66624]/40 bg-[#f7ad3e]/10 p-5 flex items-start gap-4 shadow-sm animate-in fade-in">
            <Info className="w-6 h-6 text-[#b66624] dark:text-[#f7ad3e] shrink-0 mt-0.5" />
            <div className="text-xs md:text-sm space-y-1">
              <p className="font-bold text-foreground">
                {isFrench ? 'Confirmation serveur webhook en attente' : 'Waiting for server webhook confirmation'}
              </p>
              <p className="text-muted-foreground leading-relaxed">
                {isFrench
                  ? 'Le statut de votre abonnement est mis à jour de manière sécurisée uniquement après réception de la notification webhook signée de Stripe (jamais par simple redirection navigateur).'
                  : 'Subscription status is updated exclusively after verified Stripe server webhook delivery.'}
              </p>
            </div>
          </div>
        )}

        {/* Trial & Retention Policy Banner */}
        <div className="rounded-2xl bg-primary/5 border border-primary/20 p-5 flex items-start gap-4 shadow-sm">
          <Shield className="w-6 h-6 text-primary shrink-0 mt-0.5" />
          <div className="text-xs md:text-sm text-foreground/90 space-y-1.5 leading-relaxed">
            <p className="font-bold text-primary">
              {t.subscription?.free90Days || 'Essai gratuit 90 jours'} (100 Mo) •{' '}
              {isFrench
                ? `Période de grâce lecture seule configurable (${configuredGraceDays} jours)`
                : `Configurable ${configuredGraceDays}-day read-only grace`}
            </p>
            <p className="text-muted-foreground">
              {isFrench
                ? `À l’issue des 90 jours sans abonnement payé, aucune formule gratuite active ni aucun prélèvement automatique ne s’applique. Vos nouvelles publications sont bloquées et votre compte passe en lecture seule pendant ${configuredGraceDays} jours pour vous permettre de souscrire ou récupérer vos fichiers. Politique après grâce : ${
                    retentionPolicy === 'preserve_indefinitely'
                      ? 'conservation indéfinie sans suppression automatique.'
                      : `fenêtre de rétention de ${retentionDays} jours sans suppression automatique sans votre action directe.`
                  }`
                : `After 90 days without a paid plan, uploads are blocked and your account enters a ${configuredGraceDays}-day read-only grace period to subscribe or download your files.`}
            </p>
          </div>
        </div>

        {/* Cameroon & Currency Transparency Notice */}
        <div className="rounded-2xl border border-border/60 bg-secondary/30 p-5 flex items-start gap-4 shadow-sm">
          <CreditCard className="w-6 h-6 text-primary shrink-0 mt-0.5" />
          <div className="text-xs md:text-sm space-y-1.5 leading-relaxed">
            <p className="font-bold text-foreground">
              {isFrench ? 'Transparence tarifaire • Facturation USD & Cameroun (XAF / FCFA)' : 'Monthly USD Billing & Cameroon Transparency Notice'}
            </p>
            <p className="text-muted-foreground">
              {paymentProviders?.stripe?.note_fr ||
                'Les abonnements sont libellés et facturés en dollars américains (USD / mois) via Stripe pour les cartes internationales. Aucun taux de change fixe en FCFA n’est garanti par la plateforme (les frais de conversion et bancaires dépendent de votre banque émettrice et de Stripe). Stripe ne réalise pas de reversements directs vers un compte bancaire camerounais ou un portefeuille Mobile Money.'}
            </p>
          </div>
        </div>

        {/* In-App Lifecycle Reminders */}
        {unreadLifecycleNotifications.length > 0 && (
          <div className="rounded-2xl border border-[#b66624]/40 bg-[#f7ad3e]/10 p-5 space-y-3 shadow-sm">
            <div className="flex items-center gap-2 text-sm font-bold text-[#8f1b15] dark:text-[#f7ad3e]">
              <Bell className="w-4 h-4" />
              <span>
                {isFrench ? 'Rappels importants concernant votre abonnement et votre essai' : 'Trial & Subscription Lifecycle Notifications'}
              </span>
            </div>
            <div className="space-y-2">
              {unreadLifecycleNotifications.slice(0, 4).map((notif) => (
                <div
                  key={notif.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-background/80 border border-[#b66624]/25 px-4 py-2.5 text-xs shadow-xs"
                >
                  <div className="space-y-0.5">
                    <p className="font-semibold text-foreground">{notif.title}</p>
                    <p className="text-muted-foreground">{notif.message}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => markAsRead(notif.id)}
                    className="h-7 px-3 text-xs shrink-0 gap-1.5 rounded-full"
                  >
                    <Check className="w-3.5 h-3.5 text-[#98261c] dark:text-[#f7ad3e]" />
                    {isFrench ? 'Marquer lu' : 'Mark read'}
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Current Active Subscription Status Banner */}
        <SubscriptionStatusBanner subscription={activeSub} showManageLink={false} />

        {/* Provider warning if Stripe not configured */}
        {!providerConfigured && (
          <div className="rounded-2xl bg-[#f7ad3e]/10 border border-[#b66624]/35 p-5 flex items-start gap-4 shadow-sm">
            <AlertCircle className="w-6 h-6 text-[#b66624] dark:text-[#f7ad3e] shrink-0 mt-0.5" />
            <div className="text-xs md:text-sm text-[#8f1b15] dark:text-[#f7ad3e] space-y-1">
              <p className="font-bold">
                {isFrench ? 'Paiement en ligne temporairement désactivé (configuration prestataire requise)' : 'Online checkout disabled'}
              </p>
              <p className="opacity-90">{t.subscription?.providerMissingNotice || 'Veuillez configurer les clés Stripe pour activer les paiements par carte bancaire.'}</p>
            </div>
          </div>
        )}

        {/* Pricing Tiers Section */}
        <div className="space-y-6 pt-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight">
                {t.subscription?.choosePlan || 'Formules d’abonnement individuelles'}
              </h2>
              <p className="text-xs md:text-sm text-muted-foreground mt-1">
                {isFrench ? 'Facturation mensuelle en USD ($) • Modifiable ou résiliable à tout moment depuis cet espace.' : 'Monthly billing in USD ($) • Cancel anytime.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {activeSub?.status === 'active' && !activeSub?.cancel_at_period_end && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCancel}
                  disabled={cancelling}
                  className="text-destructive border-destructive/30 hover:bg-destructive/10 rounded-full gap-2 px-4"
                >
                  {cancelling ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                  {t.subscription?.cancelBtn || 'Résilier l’abonnement'}
                </Button>
              )}
              {activeSub?.cancel_at_period_end && (
                <Badge variant="outline" className="border-[#b66624]/50 text-[#b66624] dark:text-[#f7ad3e] px-3 py-1 text-xs">
                  {isFrench ? 'Résiliation programmée en fin de période' : 'Cancels at period end'}
                </Badge>
              )}
            </div>
          </div>

          {/* Explicit User Consent Checkbox */}
          <label className="flex items-start gap-3 rounded-2xl border border-border/60 bg-card/60 p-5 cursor-pointer text-xs md:text-sm shadow-xs hover:border-primary/40 transition-colors">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-1 h-4 w-4 accent-primary shrink-0 rounded"
            />
            <span className="text-foreground/90 leading-relaxed font-medium">
              {isFrench
                ? 'Je certifie avoir pris connaissance des tarifs en USD, de la facturation mensuelle récurrente et des conditions applicables (absence de taux de change fixe en FCFA garanti). Aucun paiement ni prélèvement automatique n’est initié sans ma confirmation explicite.'
                : 'I acknowledge the USD monthly pricing and terms. No automatic charge occurs without explicit confirmation.'}
            </span>
          </label>

          {/* Pricing Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {selectablePlans.map((plan) => {
              const isCurrentPlan = activeSub?.plan === plan.id && activeSub?.status === 'active' && !activeSub?.cancel_at_period_end;
              const isCustomPlan = plan.id === 'custom';
              const isAssignedCustom = activeSub?.plan === 'custom';
              const displayPrice = isCustomPlan
                ? (isAssignedCustom && activeSub?.custom_price_usd !== null ? `$${activeSub.custom_price_usd}` : (isFrench ? 'Sur mesure' : 'Custom'))
                : `$${plan.price_usd}`;
              const displayQuota = isCustomPlan
                ? (isAssignedCustom && activeSub?.quota_bytes ? formatBytes(activeSub.quota_bytes, isFrench) : (isFrench ? 'Défini par admin' : 'Admin defined'))
                : formatBytes(plan.quota_bytes, isFrench);

              const actionType = activeSub?.status === 'active' && !activeSub?.cancel_at_period_end && activeSub?.plan !== plan.id
                ? 'change'
                : isReactivatable
                  ? 'reactivate'
                  : 'checkout';

              const buttonLabel = isCurrentPlan
                ? (t.subscription?.currentPlanBtn || 'Formule actuelle')
                : actionType === 'change'
                  ? (isFrench ? 'Changer pour cette formule' : 'Switch to plan')
                  : actionType === 'reactivate'
                    ? (isFrench ? 'Réactiver avec cette formule' : 'Reactivate plan')
                    : (t.subscription?.subscribeBtn || 'Souscrire maintenant');

              return (
                <Card
                  key={plan.id}
                  className={`flex flex-col justify-between rounded-2xl transition-all shadow-md ${
                    plan.id === 'standard'
                      ? 'border-primary/80 ring-2 ring-primary/20 shadow-primary/10 bg-gradient-to-b from-card via-card to-primary/[0.02]'
                      : 'border-border/60 bg-card'
                  }`}
                >
                  <CardHeader className="space-y-3 pb-4">
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                        {isCustomPlan ? <Sliders className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />}
                      </div>
                      {plan.id === 'standard' && (
                        <Badge className="bg-primary text-primary-foreground text-[10px] font-semibold px-2.5 py-0.5 rounded-full shadow-xs">
                          {isFrench ? 'Recommandé' : 'Popular'}
                        </Badge>
                      )}
                    </div>
                    <div>
                      <CardTitle className="text-xl font-bold">
                        {isFrench ? plan.name_fr : plan.name_en}
                      </CardTitle>
                      <CardDescription className="text-xs mt-1 leading-normal">
                        {isFrench ? plan.description_fr : plan.description_en}
                      </CardDescription>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-6 flex-1 flex flex-col justify-between pt-0">
                    <div className="space-y-5">
                      <div className="flex items-baseline gap-1.5 pb-3 border-b border-border/50">
                        <span className="text-3xl md:text-4xl font-extrabold tracking-tight">{displayPrice}</span>
                        {(!isCustomPlan || (isAssignedCustom && activeSub?.custom_price_usd > 0)) && (
                          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                            USD / {isFrench ? 'mois' : 'mo'}
                          </span>
                        )}
                      </div>

                      <div className="space-y-2.5 text-xs text-muted-foreground">
                        <div className="flex items-center gap-2.5 text-foreground font-semibold">
                          <CheckCircle2 className="w-4 h-4 text-[#98261c] dark:text-[#f7ad3e] shrink-0" />
                          <span>{isFrench ? 'Stockage total :' : 'Total storage:'} {displayQuota}</span>
                        </div>
                        {plan.id === 'premium' && (
                          <div className="flex items-center gap-2.5 text-foreground font-semibold">
                            <CheckCircle2 className="w-4 h-4 text-[#98261c] dark:text-[#f7ad3e] shrink-0" />
                            <span>
                              {isFrench
                                ? 'Photos illimitées (dans 5 Go partagés)'
                                : 'Unlimited photos within 5 GB'}
                            </span>
                          </div>
                        )}
                        <div className="flex items-center gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-[#98261c] dark:text-[#f7ad3e] shrink-0" />
                          <span>{isFrench ? 'Communauté, Portfolio, Vidéos & Docs' : 'Community, Portfolio, Videos & Docs'}</span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-[#98261c] dark:text-[#f7ad3e] shrink-0" />
                          <span>{isFrench ? 'Compression WebP & déduplication SHA-256' : 'WebP compression & deduplication'}</span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-[#98261c] dark:text-[#f7ad3e] shrink-0" />
                          <span>{isFrench ? 'Sécurité stricte & isolation des fichiers' : 'Strict security & private file isolation'}</span>
                        </div>
                      </div>
                    </div>

                    {isCustomPlan && !isAssignedCustom ? (
                      <Button variant="outline" disabled className="w-full rounded-full py-5 text-xs font-semibold">
                        {t.subscription?.customContact || 'Attribué par l’administration'}
                      </Button>
                    ) : (
                      <Button
                        onClick={() => openConfirmationForPlan(plan, actionType)}
                        disabled={!providerConfigured || isCurrentPlan || isCheckoutLoading || selectedPlanLoading === plan.id}
                        variant={isCurrentPlan ? 'secondary' : 'default'}
                        className={`w-full rounded-full py-6 font-bold shadow-md transition-all gap-2 ${
                          isCurrentPlan ? 'bg-secondary text-secondary-foreground' : 'shadow-primary/20 hover:shadow-primary/30'
                        }`}
                      >
                        {selectedPlanLoading === plan.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : actionType === 'reactivate' ? (
                          <RefreshCw className="w-4 h-4" />
                        ) : null}
                        {!providerConfigured && !isCurrentPlan
                          ? (isFrench ? 'Paiement indisponible' : 'Checkout disabled')
                          : buttonLabel}
                      </Button>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>

        {/* Unified Storage Breakdown & File Management Panel */}
        {isLoading && !activeStorage ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : (
          <StorageQuotaPanel storage={activeStorage} showFileLibrary />
        )}
      </div>

      {/* Pre-Confirmation Summary Modal (High-Trust Payment Confirmation) */}
      <AlertDialog open={Boolean(pendingConfirmation)} onOpenChange={(open) => { if (!open) setPendingConfirmation(null); }}>
        <AlertDialogContent className="max-w-lg rounded-2xl">
          <AlertDialogHeader className="space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center text-primary mx-auto">
              <CreditCard className="w-6 h-6" />
            </div>
            <AlertDialogTitle className="text-center text-xl">
              {isFrench ? 'Récapitulatif avant confirmation de paiement' : 'Secure Checkout Summary'}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-4 text-sm pt-2">
                <div className="rounded-2xl bg-secondary/50 border border-border/60 p-4 space-y-2.5 text-foreground">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground">{isFrench ? 'Formule sélectionnée :' : 'Plan:'}</span>
                    <span className="font-bold text-sm">{pendingConfirmation?.planName}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground">{isFrench ? 'Montant mensuel :' : 'Monthly price:'}</span>
                    <span className="font-extrabold text-lg text-primary">${pendingConfirmation?.priceUsd} USD</span>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground">{isFrench ? 'Devise de facturation :' : 'Currency:'}</span>
                    <span className="font-medium">USD (Dollar américain)</span>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground">{isFrench ? 'Période :' : 'Period:'}</span>
                    <span className="font-medium">{isFrench ? 'Mensuelle (sans engagement)' : 'Monthly'}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs pt-2 border-t border-border/40">
                    <span className="text-muted-foreground">{isFrench ? 'Quota de stockage :' : 'Storage quota:'}</span>
                    <span className="font-semibold">{pendingConfirmation?.quotaLabel}</span>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed text-center">
                  {isFrench
                    ? 'L’activation de votre abonnement est confirmée en temps réel par notification webhook serveur sécurisée. Aucun taux FCFA fixe n’est garanti.'
                    : 'Subscription activation is confirmed via secure server webhook notification.'}
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="sm:justify-center gap-2 pt-2">
            <AlertDialogCancel className="rounded-full px-6">{isFrench ? 'Annuler' : 'Cancel'}</AlertDialogCancel>
            <AlertDialogAction onClick={executeConfirmedAction} className="rounded-full px-8 font-bold shadow-lg shadow-primary/20">
              {isFrench ? 'Procéder au paiement sécurisé' : 'Proceed to secure checkout'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
