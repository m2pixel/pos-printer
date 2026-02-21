import { useState } from 'react';
import { Lock, Mail, AlertCircle } from 'lucide-react';
import LoadingSpinner from './ui/LoadingSpinner';
import logoIcon from '../assets/logo.png';

interface LoginProps {
  onLoginSuccess: () => void;
}

export default function Login({ onLoginSuccess }: LoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      const result = await window.electronAPI.api.login(email, password);
      if (result.success) {
        onLoginSuccess();
      } else {
        setError(result.error || 'Login dështoi');
      }
    } catch (err: any) {
      setError(err.message || 'Login dështoi');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6" style={{ background: 'var(--background)' }}>
      <div className="w-full max-w-sm animate-fadeIn">
        <div className="app-card" style={{ padding: '2rem' }}>

          {/* Logo */}
          <div className="text-center" style={{ marginBottom: '2rem' }}>
            <img src={logoIcon} alt="InLinePOS" style={{ width: '8rem', height: 'auto', marginBottom: '1rem', display: 'inline-block' }} />
            <h1 className="text-text" style={{ fontSize: '1.375rem', fontWeight: 700, marginBottom: '4px' }}>
              InLinePOS Printer
            </h1>
            <p className="text-text-muted" style={{ fontSize: '0.8125rem' }}>
              Hyr me llogarinë e restaurant POS
            </p>
          </div>

          {/* Error */}
          {error && (
            <div className="animate-slideDown" style={{
              marginBottom: '1.25rem', padding: '0.75rem 1rem',
              background: 'rgba(220,38,38,0.08)', border: '1px solid rgba(220,38,38,0.2)',
              borderRadius: '10px', display: 'flex', alignItems: 'flex-start', gap: '0.625rem',
            }}>
              <AlertCircle className="w-4 h-4 text-error" style={{ flexShrink: 0, marginTop: '1px' }} />
              <p className="text-error" style={{ fontSize: '0.8125rem', fontWeight: 500 }}>{error}</p>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>

            {/* Email */}
            <div>
              <label htmlFor="email" className="text-text" style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '6px' }}>
                Email
              </label>
              <div style={{ position: 'relative' }}>
                <div style={{ position: 'absolute', inset: '0 auto 0 0', width: '2.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                  <Mail className="w-4 h-4 text-text-muted" />
                </div>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="input w-full"
                  style={{ paddingLeft: '2.5rem' }}
                  placeholder="emri@email.com"
                  disabled={isLoading}
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label htmlFor="password" className="text-text" style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '6px' }}>
                Fjalëkalimi
              </label>
              <div style={{ position: 'relative' }}>
                <div style={{ position: 'absolute', inset: '0 auto 0 0', width: '2.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                  <Lock className="w-4 h-4 text-text-muted" />
                </div>
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="input w-full"
                  style={{ paddingLeft: '2.5rem' }}
                  placeholder="••••••••"
                  disabled={isLoading}
                />
              </div>
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={isLoading || !email || !password}
              className="btn btn-primary w-full"
              style={{ marginTop: '0.5rem', height: '2.625rem' }}
            >
              {isLoading ? (
                <>
                  <LoadingSpinner size="sm" />
                  <span>Duke u lidhur...</span>
                </>
              ) : (
                <span>Hyr</span>
              )}
            </button>
          </form>

        </div>
      </div>
    </div>
  );
}
