import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { toast } from 'sonner';
import { useLanguageStore } from '@/store';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/password-input';
import { Loader2 } from 'lucide-react';

export default function ResetPassword() {
  const { t } = useLanguageStore();
  const isFrench = t.common?.isFrench;
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (password.length < 8) {
      toast.error(isFrench ? 'Le mot de passe doit contenir au moins 8 caractères.' : 'Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      toast.error(isFrench ? 'Les mots de passe ne correspondent pas.' : 'Passwords do not match.');
      return;
    }
    setIsLoading(true);
    try {
      const { data } = await axios.post('/api/auth/reset-password', { token, password });
      toast.success(data?.detail || (isFrench ? 'Mot de passe modifié.' : 'Password changed.'));
      navigate('/login');
    } catch (err) {
      const detail = err.response?.data?.detail;
      toast.error(detail || (isFrench ? 'Impossible de modifier le mot de passe.' : 'Could not change the password.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-28">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold tracking-tight mb-2">
            {isFrench ? 'Nouveau mot de passe' : 'New password'}
          </h1>
        </div>

        {!token ? (
          <div className="bg-card p-8 rounded-2xl border border-border/50 space-y-4">
            <p>{isFrench ? 'Ce lien est incomplet. Refaites une demande de réinitialisation.' : 'This link is incomplete. Request a new reset link.'}</p>
            <Link to="/forgot-password" className="text-primary hover:underline text-sm">
              {isFrench ? 'Demander un nouveau lien' : 'Request a new link'}
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5 bg-card p-8 rounded-2xl border border-border/50">
            <div className="space-y-2">
              <Label>{t.auth.password} *</Label>
              <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
            </div>
            <div className="space-y-2">
              <Label>{isFrench ? 'Confirmer le mot de passe' : 'Confirm password'} *</Label>
              <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} />
            </div>
            <Button type="submit" className="w-full rounded-full" disabled={isLoading}>
              {isLoading
                ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />{isFrench ? 'Enregistrement…' : 'Saving…'}</>
                : (isFrench ? 'Enregistrer le mot de passe' : 'Save password')}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
