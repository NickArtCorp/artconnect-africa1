import { Link, useNavigate } from 'react-router-dom';
import { useAuthStore, useLanguageStore } from '@/store';
import { getUserGamification } from '@/lib/gamification';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Trophy, Lock, CheckCircle2, Circle, Sparkles, ArrowRight, ShieldAlert, Unlock } from 'lucide-react';

export function GamificationRoadmapCard({ onFocusAction }) {
  const { user } = useAuthStore();
  const { language, t } = useLanguageStore();
  const navigate = useNavigate();
  const isFrench = language === 'fr' || t.common?.isFrench;

  const gamification = getUserGamification(user);
  if (!gamification) return null;

  const {
    xp,
    max_xp,
    level,
    level_name_fr,
    level_name_en,
    completion_percent,
    required_completed_count,
    required_total_count,
    is_unlocked,
    next_action,
    actions
  } = gamification;

  const requiredPending = actions.filter((a) => a.required_to_unlock && !a.completed);
  const xpProgressPercent = Math.min(100, Math.round((xp / Math.max(max_xp, 1)) * 100));

  const handleActionClick = (action) => {
    if (onFocusAction && action.action_url.startsWith('/dashboard')) {
      onFocusAction(action.id, action.action_url);
      return;
    }
    navigate(action.action_url);
  };

  return (
    <div
      className={`rounded-2xl border p-6 transition-all ${
        is_unlocked
          ? 'bg-card border-border/60'
          : 'bg-gradient-to-br from-amber-500/10 via-card to-primary/5 border-amber-500/40 shadow-sm'
      }`}
      data-testid="gamification-roadmap"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
        <div className="flex items-start gap-3">
          <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
            is_unlocked ? 'bg-primary/15 text-primary' : 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
          }`}>
            <Trophy className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-bold text-lg">
                {isFrench ? 'Progression & Prochaines actions' : 'Progress & Next Actions'}
              </h3>
              <Badge variant="outline" className="text-xs font-semibold border-primary/40 text-primary">
                {isFrench ? `Niveau ${level} · ${level_name_fr}` : `Level ${level} · ${level_name_en}`}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {is_unlocked
                ? (isFrench
                    ? 'Toutes les rubriques de la plateforme sont débloquées ! Continuez à gagner des XP.'
                    : 'All platform sections are unlocked! Keep completing missions to earn XP.')
                : (isFrench
                    ? `Complétez ${required_total_count - required_completed_count} mission(s) obligatoire(s) pour débloquer le Fil Communauté, les Projets, la Messagerie et les Statistiques.`
                    : `Complete ${required_total_count - required_completed_count} required mission(s) to unlock Community Feed, Projects, Messages, and Statistics.`)}
            </p>
          </div>
        </div>

        <div className="text-left sm:text-right shrink-0">
          <div className="text-xl font-extrabold text-primary">{xp} / {max_xp} XP</div>
          <div className="text-xs text-muted-foreground">
            {completion_percent}% {isFrench ? 'complété' : 'completed'}
          </div>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="w-full h-2.5 bg-secondary rounded-full overflow-hidden mb-5">
        <div
          className={`h-full transition-all duration-500 rounded-full ${
            is_unlocked ? 'bg-primary' : 'bg-amber-500'
          }`}
          style={{ width: `${xpProgressPercent}%` }}
        />
      </div>

      {/* Locked Sections Alert */}
      {!is_unlocked && (
        <div className="mb-5 p-3.5 rounded-xl bg-destructive/10 border border-destructive/25 flex items-start gap-3">
          <Lock className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <p className="font-semibold text-destructive">
              {isFrench
                ? `Accès restreint (${required_completed_count}/${required_total_count} missions obligatoires validées)`
                : `Restricted access (${required_completed_count}/${required_total_count} required missions done)`}
            </p>
            <p className="text-foreground/80">
              {isFrench
                ? 'Tant que ces étapes ne sont pas finalisées, les rubriques Fil Communauté, Projets & Événements, Messagerie et Statistiques restent verrouillées.'
                : 'Until these required steps are completed, Community Feed, Projects & Events, Messages, and Statistics remain locked.'}
            </p>
          </div>
        </div>
      )}

      {/* Next Recommended Action Highlight */}
      {next_action && (
        <div className="mb-5 p-4 rounded-xl bg-primary/10 border border-primary/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Sparkles className="w-5 h-5 text-primary shrink-0 mt-0.5" />
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
                {isFrench ? 'Prochaine action recommandée' : 'Next recommended action'} · +{next_action.xp} XP
              </span>
              <p className="font-semibold text-sm mt-0.5">
                {isFrench ? next_action.title_fr : next_action.title_en}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {isFrench ? next_action.description_fr : next_action.description_en}
              </p>
            </div>
          </div>
          <Button
            size="sm"
            onClick={() => handleActionClick(next_action)}
            className="rounded-full shrink-0 gap-1.5"
          >
            {isFrench ? next_action.cta_fr : next_action.cta_en}
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      {/* Full Action Checklist */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {actions.map((action) => {
          const isBlockedBonus = !is_unlocked && !action.required_to_unlock && !action.completed;
          return (
            <div
              key={action.id}
              className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 transition-colors ${
                action.completed
                  ? 'bg-secondary/20 border-border/40 opacity-80'
                  : action.required_to_unlock
                    ? 'bg-card border-amber-500/40'
                    : 'bg-card border-border/60'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {action.completed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                ) : isBlockedBonus ? (
                  <Lock className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className={`text-xs font-semibold ${action.completed ? 'line-through text-muted-foreground' : ''}`}>
                      {isFrench ? action.title_fr : action.title_en}
                    </p>
                    {action.required_to_unlock && !action.completed && (
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0 bg-amber-500/15 text-amber-700 dark:text-amber-300 border-0">
                        {isFrench ? 'Obligatoire' : 'Required'}
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">
                    {isFrench ? action.description_fr : action.description_en}
                  </p>
                  <span className="inline-block text-[10px] font-bold text-primary mt-1">
                    +{action.xp} XP
                  </span>
                </div>
              </div>

              {!action.completed && !isBlockedBonus && (
                <Button
                  type="button"
                  size="sm"
                  variant={action.required_to_unlock ? 'default' : 'outline'}
                  onClick={() => handleActionClick(action)}
                  className="rounded-full text-xs h-7 px-3 shrink-0"
                >
                  {isFrench ? 'Faire' : 'Go'}
                </Button>
              )}
            </div>
          );
        })}
      </div>

      {is_unlocked && requiredPending.length === 0 && (
        <div className="mt-4 pt-3 border-t border-border/40 flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
          <Unlock className="w-3.5 h-3.5" />
          <span>
            {isFrench
              ? 'Accès complet activé : toutes les rubriques sont débloquées.'
              : 'Full access enabled: all sections are unlocked.'}
          </span>
        </div>
      )}
    </div>
  );
}

export function GamificationLockedScreen({ sectionName }) {
  const { user } = useAuthStore();
  const { language, t } = useLanguageStore();
  const isFrench = language === 'fr' || t.common?.isFrench;
  const gamification = getUserGamification(user);

  if (!gamification) return null;

  const pendingRequired = gamification.actions.filter((a) => a.required_to_unlock && !a.completed);
  const progress = Math.round(
    (gamification.required_completed_count / Math.max(gamification.required_total_count, 1)) * 100
  );

  return (
    <div className="min-h-screen pt-28 pb-16 px-4 flex items-center justify-center">
      <div className="max-w-xl w-full bg-card border border-amber-500/40 rounded-2xl p-8 shadow-lg space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400">
            <Lock className="w-8 h-8" />
          </div>
          <Badge variant="outline" className="border-amber-500/40 text-amber-700 dark:text-amber-300">
            {isFrench ? 'Rubrique verrouillée' : 'Locked Section'}
          </Badge>
          <h1 className="text-2xl font-bold tracking-tight">
            {isFrench
              ? `Débloquez l’accès à : ${sectionName}`
              : `Unlock access to: ${sectionName}`}
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {isFrench
              ? 'Pour garantir la qualité du réseau ArtConnect Africa, vous devez accomplir les actions obligatoires de votre espace individuel avant d’accéder à cette rubrique.'
              : 'To ensure network quality on ArtConnect Africa, please complete the required steps in your personal space before accessing this section.'}
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex justify-between text-xs font-semibold">
            <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
              <ShieldAlert className="w-4 h-4" />
              {isFrench
                ? `${gamification.required_completed_count} / ${gamification.required_total_count} missions obligatoires complétées`
                : `${gamification.required_completed_count} / ${gamification.required_total_count} required missions completed`}
            </span>
            <span className="text-primary">{gamification.xp} XP</span>
          </div>
          <div className="w-full h-2.5 bg-secondary rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-500 rounded-full transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <div className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {isFrench ? 'Actions restantes à réaliser :' : 'Remaining required actions:'}
          </p>
          {pendingRequired.map((action) => (
            <div
              key={action.id}
              className="p-4 rounded-xl border border-border/60 bg-secondary/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <p className="font-semibold text-sm">
                  {isFrench ? action.title_fr : action.title_en}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {isFrench ? action.description_fr : action.description_en}
                </p>
                <span className="inline-block text-[11px] font-bold text-primary mt-1">
                  +{action.xp} XP
                </span>
              </div>
              <Link to={action.action_url} className="shrink-0">
                <Button size="sm" className="rounded-full gap-1.5 w-full sm:w-auto">
                  {isFrench ? action.cta_fr : action.cta_en}
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </Link>
            </div>
          ))}
        </div>

        <div className="pt-2 flex flex-col sm:flex-row gap-3 justify-center">
          <Link to="/dashboard" className="w-full sm:w-auto">
            <Button variant="outline" className="rounded-full w-full">
              {isFrench ? 'Retour à mon espace individuel' : 'Go to my Dashboard'}
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
