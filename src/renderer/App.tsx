import { useState, useEffect } from 'react';
import { Printer, Settings, Wifi, WifiOff, LogOut, Building2, Activity, Download } from 'lucide-react';
import Status from './components/Status';
import PrintersPanel from './components/Printers';
import SettingsPanel from './components/Settings';
import Login from './components/Login';
import LoadingSpinner from './components/ui/LoadingSpinner';
import logoIcon from './assets/logo.png';

type Tab = 'status' | 'printers' | 'settings';

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'status',   label: 'Status',    icon: <Activity className="w-4 h-4" /> },
  { id: 'printers', label: 'Printerat', icon: <Printer className="w-4 h-4" /> },
  { id: 'settings', label: 'Settings',  icon: <Settings className="w-4 h-4" /> },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('status');
  const [isLoading, setIsLoading] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [organizationName, setOrganizationName] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<{ version: string } | null>(null);
  const [updateDownloaded, setUpdateDownloaded] = useState(false);

  useEffect(() => {
    checkLoginStatus();
    // Listen for auto-update events
    window.electronAPI.update.onAvailable((info) => setUpdateInfo(info));
    window.electronAPI.update.onDownloaded((info) => {
      setUpdateInfo(info);
      setUpdateDownloaded(true);
    });
  }, []);

  useEffect(() => {
    if (!isLoggedIn) return;
    checkConnection();
    const interval = setInterval(checkConnection, 8000);
    return () => clearInterval(interval);
  }, [isLoggedIn]);

  const checkLoginStatus = async () => {
    try {
      const loggedIn = await window.electronAPI.auth.isLoggedIn();
      if (!loggedIn) {
        setIsLoggedIn(false);
        return;
      }

      // Token exists in config — verify it's still valid with the server.
      // If 401/403 (expired token): auto-logout and show login screen.
      // If server unreachable: stay logged in (offline scenario).
      const { valid, reason } = await window.electronAPI.auth.validate();
      if (!valid && reason === 'unauthorized') {
        await window.electronAPI.api.logout();
        setIsLoggedIn(false);
        return;
      }

      setIsLoggedIn(true);
      loadOrganizationName();
    } catch (error) {
      console.error('Error checking login status:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const loadOrganizationName = async () => {
    try {
      const result = await window.electronAPI.api.getOrganization();
      if (result.success && result.organization?.name) {
        setOrganizationName(result.organization.name);
      }
    } catch {/* silent */}
  };

  const checkConnection = async () => {
    try {
      const status = await window.electronAPI.api.getStatus();
      setIsConnected(status.connected);
    } catch {
      setIsConnected(false);
    }
  };

  const handleLoginSuccess = () => {
    setIsLoggedIn(true);
    loadOrganizationName();
    checkConnection();
  };

  const handleLogout = async () => {
    await window.electronAPI.api.logout();
    setIsLoggedIn(false);
    setOrganizationName('');
  };

  if (isLoading) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--background)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <LoadingSpinner size="lg" text="Duke ngarkuar..." />
      </div>
    );
  }

  if (!isLoggedIn) {
    return <Login onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--background)', display: 'flex', flexDirection: 'column' }}>

      {/* ── Header ── */}
      <header style={{
        background: 'var(--surface)',
        borderBottom: '1px solid var(--border)',
        padding: '0 1.25rem',
        height: '56px',
        display: 'flex',
        alignItems: 'center',
        gap: '1rem',
        position: 'sticky',
        top: 0,
        zIndex: 10,
        boxShadow: '0 1px 0 var(--border)',
      }}>

        {/* Brand */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: 0 }}>
          <img
            src={logoIcon}
            alt="InLinePOS"
            style={{ width: '28px', height: '28px', objectFit: 'contain', flexShrink: 0 }}
          />
          <div style={{ minWidth: 0 }}>
            <p style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--text)', lineHeight: 1.2 }}>
              InLinePOS Printer
            </p>
            {organizationName && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '1px' }}>
                <Building2 style={{ width: '11px', height: '11px', color: 'var(--text-muted)', flexShrink: 0 }} />
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {organizationName}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Tabs — segmented control */}
        <nav style={{
          display: 'flex',
          alignItems: 'center',
          gap: '2px',
          background: 'var(--background)',
          padding: '3px',
          borderRadius: '10px',
          border: '1px solid var(--border)',
        }}>
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '5px 16px',
                  borderRadius: '7px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '13px',
                  fontWeight: isActive ? 600 : 400,
                  lineHeight: 1.4,
                  transition: 'all 0.15s ease',
                  background: isActive ? 'var(--surface)' : 'transparent',
                  color: isActive ? 'var(--text)' : 'var(--text-muted)',
                  boxShadow: isActive
                    ? '0 1px 4px rgba(0,0,0,0.10), 0 0 0 1px rgba(0,0,0,0.06)'
                    : 'none',
                  whiteSpace: 'nowrap',
                }}
              >
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Right: connection status + logout */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>

          {/* Connection pill */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '5px',
            padding: '4px 10px',
            borderRadius: '20px',
            fontSize: '12px',
            fontWeight: 600,
            background: isConnected ? 'rgba(21,128,61,0.1)' : 'rgba(220,38,38,0.08)',
            color: isConnected ? 'var(--success)' : 'var(--error)',
            border: `1px solid ${isConnected ? 'rgba(21,128,61,0.2)' : 'rgba(220,38,38,0.2)'}`,
          }}>
            <span style={{
              width: '6px', height: '6px', borderRadius: '50%', flexShrink: 0,
              background: isConnected ? 'var(--success)' : 'var(--error)',
            }} />
            {isConnected ? 'Lidhur' : 'Offline'}
          </div>

          {/* Separator */}
          <div style={{ width: '1px', height: '20px', background: 'var(--border)' }} />

          {/* Logout */}
          <button
            onClick={handleLogout}
            title="Dil"
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              width: '32px', height: '32px',
              borderRadius: '8px', border: 'none', cursor: 'pointer',
              background: 'transparent', color: 'var(--text-muted)',
              transition: 'background 0.15s, color 0.15s',
            }}
            onMouseEnter={e => {
              e.currentTarget.style.background = 'rgba(220,38,38,0.08)';
              e.currentTarget.style.color = 'var(--error)';
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = 'transparent';
              e.currentTarget.style.color = 'var(--text-muted)';
            }}
          >
            <LogOut style={{ width: '15px', height: '15px' }} />
          </button>
        </div>
      </header>

      {/* ── Content ── */}
      <main style={{ flex: 1, overflowY: 'auto', padding: '1.5rem' }}>
        {activeTab === 'status'   && <Status />}
        {activeTab === 'printers' && <PrintersPanel />}
        {activeTab === 'settings' && <SettingsPanel />}
      </main>

      {/* ── Update banner ── */}
      {updateInfo && (
        <div style={{
          position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 100,
          background: updateDownloaded ? 'var(--success)' : 'var(--primary)',
          color: '#fff',
          padding: '10px 20px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
          fontSize: '13px', fontWeight: 500,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Download style={{ width: '15px', height: '15px', flexShrink: 0 }} />
            {updateDownloaded
              ? `Update ${updateInfo.version} është gati — rinis për të instaluar.`
              : `Duke shkarkuar update ${updateInfo.version}...`}
          </div>
          {updateDownloaded && (
            <button
              onClick={() => window.electronAPI.update.install()}
              style={{
                background: 'rgba(255,255,255,0.2)', border: '1px solid rgba(255,255,255,0.4)',
                color: '#fff', borderRadius: '6px', padding: '4px 14px',
                fontSize: '12px', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap',
              }}
            >
              Rinis & Instalo
            </button>
          )}
        </div>
      )}

    </div>
  );
}
