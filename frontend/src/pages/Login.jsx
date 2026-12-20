import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuthStore, useLanguageStore, useInstitutionStore } from '@/store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { Label } from '@/components/ui/label';
import { Loader2 } from 'lucide-react';
import { motion } from 'framer-motion';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [partnerCode, setPartnerCode] = useState('');
  const [isPartnerMode, setIsPartnerMode] = useState(false);

  const { login, partnerLogin, isLoading, error, clearError } = useAuthStore();
  const { hydrateFromBackend } = useInstitutionStore();
  const { t } = useLanguageStore();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    clearError?.();

    try {
      let result;
      if (isPartnerMode) {
        result = await partnerLogin(partnerCode);
      } else {
        result = await login(email, password);
      }
      
      if (!result?.success) return;

      const user = result.user;

      if (user?.role === 'admin') {
        navigate('/admin/approvals');
      } else if (user?.role === 'partenaire' || user?.role === 'personne_morale' || user?.account_type === 'partner') {
        await hydrateFromBackend();
        const hasPaidNow = useInstitutionStore.getState().hasPaid;
        navigate(user?.role === 'partenaire' ? (hasPaidNow ? '/statistics' : '/checkout') : '/dashboard');
      } else {
        navigate('/dashboard');
      }
    } catch (err) {
      console.error('Login error:', err);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-28">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="w-full max-w-md"
      >
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold tracking-tight mb-2">
            {isPartnerMode ? t.auth.partnerCodeLogin : t.auth.welcome}
          </h1>
          <p className="text-muted-foreground">
            {isPartnerMode ? t.auth.enterPartnerCode : t.auth.signInTo}
          </p>
        </div>

        {/* Toggle between normal and partner login */}
        <div className="flex gap-2 mb-6 bg-secondary/50 p-1 rounded-full">
          <button
            type="button"
            onClick={() => {
              setIsPartnerMode(false);
              clearError?.();
            }}
            className={`flex-1 py-2 px-4 rounded-full text-sm font-medium transition-all ${
              !isPartnerMode
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {t.auth.userLogin}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPartnerMode(true);
              clearError?.();
            }}
            className={`flex-1 py-2 px-4 rounded-full text-sm font-medium transition-all ${
              isPartnerMode
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {t.auth.partnerCodeLogin}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6 bg-card p-8 rounded-2xl border border-border/50" data-testid="login-form">
          {error && (
            <div className="p-4 rounded-lg bg-destructive/10 text-destructive text-sm" data-testid="login-error">
              {error}
            </div>
          )}

          {!isPartnerMode ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="email">{t.auth.email}</Label>
                <Input
                  id="email" type="email" value={email}
                  onChange={(e) => setEmail(e.target.value.toLowerCase())}
                  placeholder="artist@example.com" required data-testid="login-email"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">{t.auth.password}</Label>
                <PasswordInput
                  id="password" value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••" required data-testid="login-password"
                />

                <div className="text-right">
                  <Link to="/forgot-password" className="text-sm text-primary hover:underline">{t.common?.isFrench ? "Mot de passe oublié ?" : "Forgot password?"}</Link>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="partner-code">{t.auth.partnerCode}</Label>
              <Input
                id="partner-code"
                type="text"
                value={partnerCode}
                onChange={(e) => setPartnerCode(e.target.value.toUpperCase())}
                placeholder={t.auth.partnerCodePlaceholder}
                required
                disabled={isLoading}
                className="font-mono text-center text-lg"
              />
              <p className="text-xs text-muted-foreground">
                {t.auth.partnerCodeHelp}
              </p>
            </div>
          )}

          <Button type="submit" className="w-full rounded-full" disabled={isLoading} data-testid="login-submit">
            {isLoading ? (
              <><Loader2 className="w-4 h-4 mr-2 animate-spin" />{t.auth.signingIn}</>
            ) : isPartnerMode ? t.auth.accessPlatform : t.auth.login}
          </Button>
        </form>

        {!isPartnerMode && (
          <p className="text-center mt-6 text-sm text-muted-foreground">
            {t.auth.noAccount}{' '}
            <Link to="/register" className="text-primary hover:underline" data-testid="register-link">
              {t.auth.createOne}
            </Link>
          </p>
        )}

      </motion.div>
    </div>
  );
}
