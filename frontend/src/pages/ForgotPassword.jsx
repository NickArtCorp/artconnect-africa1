import { useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { toast } from 'sonner';
import { useLanguageStore } from '@/store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2 } from 'lucide-react';

export default function ForgotPassword() {
  const { t } = useLanguageStore();
  const isFrench = t.common?.isFrench;
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      await axios.post('/api/auth/forgot-password', { email: email.trim() });
      setSent(true);
    } catch (err) {
      const message = err.response?.status === 429
        ? (isFrench ? 'Trop de tentatives. Réessayez dans quelques minutes.' : 'Too many attempts. Try again in a few minutes.')
        : (isFrench ? 'Impossible d’envoyer la demande. Réessayez.' : 'Could not send the request. Please try again.');
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-28">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold tracking-tight mb-2">
            {isFrench ? 'Mot de passe oublié' : 'Forgot password'}
          </h1>
          <p className="text-muted-foreground">
            {isFrench
              ? 'Indiquez l’adresse email de votre compte. Nous vous enverrons un lien pour choisir un nouveau mot de passe.'
              : 'Enter your account email. We will send you a link to choose a new password.'}
          </p>
        </div>

        {sent ? (
          <div className="bg-card p-8 rounded-2xl border border-border/50 space-y-4">
            <p>
              {isFrench
                ? 'Si un compte existe pour cette adresse, un email de réinitialisation vient d’être envoyé. Pensez à vérifier vos spams. Le lien est valable une heure.'
                : 'If an account exists for this address, a reset email has just been sent. Check your spam folder. The link is valid for one hour.'}
            </p>
            <Link to="/login" className="text-primary hover:underline text-sm">
              {isFrench ? 'Retour à la connexion' : 'Back to sign in'}
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5 bg-card p-8 rounded-2xl border border-border/50">
            <div className="space-y-2">
              <Label htmlFor="email">{t.auth.email || 'Email'} *</Label>
              <Input id="email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <Button type="submit" className="w-full rounded-full" disabled={isLoading}>
              {isLoading
                ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />{isFrench ? 'Envoi…' : 'Sending…'}</>
                : (isFrench ? 'Envoyer le lien' : 'Send link')}
            </Button>
            <div className="text-center">
              <Link to="/login" className="text-sm text-primary hover:underline">
                {isFrench ? 'Retour à la connexion' : 'Back to sign in'}
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
