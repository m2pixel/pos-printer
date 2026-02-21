import { useState, useEffect } from 'react';
import { Save, CheckCircle, Timer, Monitor, RefreshCw, Loader2 } from 'lucide-react';
import LoadingSpinner from './ui/LoadingSpinner';
import ErrorDisplay from './ui/ErrorDisplay';

interface AppConfig {
  autoStart: boolean;
  minimizeToTray: boolean;
  syncInterval: number;
}

function CardIcon({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      width: '32px', height: '32px', borderRadius: '8px', flexShrink: 0,
      background: 'rgba(15,118,110,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: 'var(--primary)',
    }}>
      {children}
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
      <div>
        <p style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--text)' }}>{label}</p>
        {description && <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>{description}</p>}
      </div>
      <button
        type="button"
        onClick={() => onChange(!checked)}
        style={{
          position: 'relative', display: 'inline-flex', height: '24px', width: '44px',
          flexShrink: 0, borderRadius: '12px', border: 'none', cursor: 'pointer',
          backgroundColor: checked ? 'var(--primary)' : 'var(--border)',
          transition: 'background-color 0.2s',
        }}
      >
        <span style={{
          position: 'absolute', top: '2px',
          left: checked ? '22px' : '2px',
          width: '20px', height: '20px', borderRadius: '50%',
          backgroundColor: '#fff',
          boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
          transition: 'left 0.2s',
        }} />
      </button>
    </div>
  );
}

export default function SettingsPanel() {
  const [config, setConfig] = useState<AppConfig>({ autoStart: false, minimizeToTray: false, syncInterval: 30 });
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [connectionTestResult, setConnectionTestResult] = useState<'ok' | 'fail' | null>(null);

  useEffect(() => {
    window.electronAPI.config.get().then((data: any) => {
      setConfig({
        autoStart: data.autoStart ?? false,
        minimizeToTray: data.minimizeToTray ?? false,
        syncInterval: data.syncInterval ?? 30,
      });
    }).catch((err: any) => {
      setError(err.message || 'Dështoi ngarkimi.');
    }).finally(() => setIsLoading(false));
  }, []);

  const handleSave = async () => {
    try {
      setIsSaving(true);
      setError(null);
      setSaveSuccess(false);
      await Promise.all([
        window.electronAPI.config.set('autoStart', config.autoStart),
        window.electronAPI.config.set('minimizeToTray', config.minimizeToTray),
        window.electronAPI.config.set('syncInterval', config.syncInterval),
      ]);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      setError(err.message || 'Dështoi ruajtja.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestConnection = async () => {
    try {
      setIsTestingConnection(true);
      setConnectionTestResult(null);
      const ok = await window.electronAPI.api.testConnection();
      setConnectionTestResult(ok ? 'ok' : 'fail');
      setTimeout(() => setConnectionTestResult(null), 4000);
    } catch {
      setConnectionTestResult('fail');
      setTimeout(() => setConnectionTestResult(null), 4000);
    } finally {
      setIsTestingConnection(false);
    }
  };

  if (isLoading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '16rem' }}>
        <LoadingSpinner size="lg" text="Duke ngarkuar..." />
      </div>
    );
  }

  return (
    <div className="animate-fadeIn" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {error && <ErrorDisplay message={error} dismissible onDismiss={() => setError(null)} />}

      {saveSuccess && (
        <div style={{
          background: 'rgba(21,128,61,0.1)', border: '1px solid rgba(21,128,61,0.25)',
          borderRadius: '10px', padding: '0.875rem 1.25rem',
          display: 'flex', alignItems: 'center', gap: '0.75rem',
        }}>
          <CheckCircle style={{ width: '16px', height: '16px', color: 'var(--success)', flexShrink: 0 }} />
          <p style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--text)' }}>Settings u ruajtën!</p>
        </div>
      )}

      {/* 2-column grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem', alignItems: 'start' }}>

        {/* Aplikacioni */}
        <div className="app-card">
          <div className="app-card-header">
            <CardIcon><Monitor style={{ width: '16px', height: '16px' }} /></CardIcon>
            <div>
              <h2 style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text)' }}>Aplikacioni</h2>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>Startimet dhe dritarja</p>
            </div>
          </div>
          <div className="app-card-row">
            <Toggle
              checked={config.autoStart}
              onChange={(v) => setConfig({ ...config, autoStart: v })}
              label="Auto-start me Windows"
              description="Hapet kur ndizet kompjuteri"
            />
          </div>
          <div className="app-card-row">
            <Toggle
              checked={config.minimizeToTray}
              onChange={(v) => setConfig({ ...config, minimizeToTray: v })}
              label="Minimizo në tray"
              description="Vazhdon të punojë në sfond"
            />
          </div>
        </div>

        {/* Sinkronizimi */}
        <div className="app-card">
          <div className="app-card-header">
            <CardIcon><Timer style={{ width: '16px', height: '16px' }} /></CardIcon>
            <div>
              <h2 style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text)' }}>Sinkronizimi</h2>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>Kontrolli i porosive</p>
            </div>
          </div>

          <div className="app-card-row">
            <div>
              <p style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--text)' }}>Intervali</p>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>Frekuenca e kontrollit</p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input
                type="number"
                value={config.syncInterval}
                onChange={(e) => setConfig({ ...config, syncInterval: parseInt(e.target.value) || 30 })}
                className="input"
                style={{ width: '72px', textAlign: 'center', fontSize: '0.875rem' }}
                min="10"
                max="300"
              />
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>sek</span>
            </div>
          </div>

          <div className="app-card-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.5rem' }}>
            <button
              onClick={handleTestConnection}
              disabled={isTestingConnection}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                width: '100%', padding: '7px 14px', borderRadius: '8px',
                fontSize: '0.8125rem', fontWeight: 500, border: '1px solid var(--border)',
                background: 'transparent', color: 'var(--text)',
                cursor: isTestingConnection ? 'not-allowed' : 'pointer',
                opacity: isTestingConnection ? 0.6 : 1, transition: 'opacity 0.15s, background 0.15s',
              }}
              onMouseEnter={e => { if (!isTestingConnection) e.currentTarget.style.background = 'var(--background)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
            >
              {isTestingConnection
                ? <Loader2 style={{ width: '14px', height: '14px', animation: 'app-spin 0.65s linear infinite' }} />
                : <RefreshCw style={{ width: '14px', height: '14px' }} />}
              Testo lidhjen
            </button>
            {connectionTestResult === 'ok' && (
              <span style={{ fontSize: '0.75rem', color: 'var(--success)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <CheckCircle style={{ width: '13px', height: '13px' }} /> Lidhja aktive
              </span>
            )}
            {connectionTestResult === 'fail' && (
              <span style={{ fontSize: '0.75rem', color: 'var(--error)' }}>Lidhja dështoi</span>
            )}
          </div>
        </div>
      </div>

      {/* Save */}
      <button
        onClick={handleSave}
        disabled={isSaving}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
          width: '100%', padding: '10px 20px', borderRadius: '8px',
          fontSize: '0.875rem', fontWeight: 600, border: 'none', cursor: isSaving ? 'not-allowed' : 'pointer',
          background: 'var(--primary)', color: '#fff',
          opacity: isSaving ? 0.7 : 1, transition: 'opacity 0.15s',
        }}
      >
        {isSaving
          ? <Loader2 style={{ width: '16px', height: '16px', animation: 'app-spin 0.65s linear infinite' }} />
          : <Save style={{ width: '16px', height: '16px' }} />}
        {isSaving ? 'Duke ruajtur...' : 'Ruaj Settings'}
      </button>
    </div>
  );
}
