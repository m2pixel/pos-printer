import { useState, useEffect } from 'react';
import { Save, Search, Usb, Wifi, CheckCircle, Printer, Loader2 } from 'lucide-react';
import LoadingSpinner from './ui/LoadingSpinner';
import ErrorDisplay from './ui/ErrorDisplay';

interface OrgPrinter {
  id: string;
  name: string;
  path: string;
  type: 'invoice' | 'kitchen' | 'bar' | 'custom';
  active: boolean;
}

const TYPE_LABEL: Record<string, string> = { invoice: 'Invoice', kitchen: 'Kitchen', bar: 'Bar', custom: 'Custom' };
const TYPE_BG: Record<string, string> = {
  invoice: 'rgba(15,118,110,0.12)',
  kitchen: 'rgba(21,128,61,0.12)',
  bar: 'rgba(6,182,212,0.12)',
  custom: 'rgba(217,119,6,0.12)',
};
const TYPE_COLOR: Record<string, string> = {
  invoice: 'var(--primary)',
  kitchen: 'var(--success)',
  bar: 'var(--secondary)',
  custom: 'var(--warning)',
};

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

export default function PrintersPanel() {
  const [printers, setPrinters] = useState<OrgPrinter[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [manualPath, setManualPath] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [isScanning, setIsScanning] = useState(false);
  const [scanResults, setScanResults] = useState<{ type: 'usb' | 'network'; path: string; name: string }[]>([]);
  const [scanDone, setScanDone] = useState(false);
  const [scanSelectMsg, setScanSelectMsg] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => { load(); }, []);

  const load = async () => {
    try {
      setIsLoading(true);
      const [orgResult, config] = await Promise.all([
        window.electronAPI.api.getOrganization(),
        window.electronAPI.config.get(),
      ]);
      if (orgResult.success && orgResult.organization?.settings?.printers) {
        const active = orgResult.organization.settings.printers.filter((p: OrgPrinter) => p.active);
        active.sort((a: OrgPrinter, b: OrgPrinter) => {
          const order: Record<string, number> = { invoice: 0, kitchen: 1, bar: 2, custom: 3 };
          const diff = (order[a.type] ?? 9) - (order[b.type] ?? 9);
          return diff !== 0 ? diff : a.name.localeCompare(b.name);
        });
        setPrinters(active);
      }
      setSelectedIds(config.printerIds || []);
      setManualPath(config.printerPath || '');
    } catch {
      setError('Dështoi ngarkimi i printer-ave.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    try {
      setIsSaving(true);
      setError(null);
      setSaveSuccess(false);
      await Promise.all([
        window.electronAPI.config.set('printerIds', selectedIds),
        window.electronAPI.config.set('printerPath', manualPath),
      ]);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      setError(err.message || 'Dështoi ruajtja.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleScan = async () => {
    try {
      setIsScanning(true);
      setScanResults([]);
      setScanDone(false);
      setError(null);
      const found = await window.electronAPI.printer.scan();
      setScanResults(found);
      setScanDone(true);
    } catch (err: any) {
      setError(err.message || 'Dështoi skanimi.');
    } finally {
      setIsScanning(false);
    }
  };

  const toggle = (id: string, checked: boolean) =>
    setSelectedIds((prev) => checked ? [...prev, id] : prev.filter((x) => x !== id));

  const handleSelectScanResult = (path: string) => {
    // Try to match with an org printer by path
    const match = printers.find((p) => p.path === path);
    if (match) {
      // Select it in the org printer list if not already
      if (!selectedIds.includes(match.id)) {
        setSelectedIds((prev) => [...prev, match.id]);
        setScanSelectMsg({ text: `"${match.name}" u zgjodh automatikisht.`, ok: true });
      } else {
        setScanSelectMsg({ text: `"${match.name}" është zgjedhur tashmë.`, ok: true });
      }
    } else {
      // No org match — use as manual path
      setManualPath(path);
      setScanSelectMsg({ text: 'Path u kopjua. Ruaj për ta aplikuar.', ok: true });
    }
    setTimeout(() => setScanSelectMsg(null), 3500);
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
          <p style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--text)' }}>Printerat u ruajtën!</p>
        </div>
      )}

      {/* 2-column layout */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem', alignItems: 'start' }}>

        {/* Left: Printer selection */}
        <div className="app-card">
          <div className="app-card-header" style={{ justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <CardIcon><Printer style={{ width: '16px', height: '16px' }} /></CardIcon>
              <div>
                <h2 style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text)' }}>Zgjidh printerat</h2>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>Printerat e organizatës</p>
              </div>
            </div>
            {selectedIds.length > 0 && (
              <span style={{
                fontSize: '12px', fontWeight: 600, color: 'var(--primary)',
                background: 'rgba(15,118,110,0.1)', padding: '3px 10px', borderRadius: '20px',
              }}>
                {selectedIds.length} zgjedhur
              </span>
            )}
          </div>

          <div className="app-card-body">
            {printers.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
                {printers.map((printer) => {
                  const isSelected = selectedIds.includes(printer.id);
                  return (
                    <label
                      key={printer.id}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '0.75rem',
                        padding: '0.75rem 1rem', borderRadius: '10px', cursor: 'pointer',
                        border: isSelected ? '1px solid rgba(15,118,110,0.4)' : '1px solid var(--border)',
                        background: isSelected ? 'rgba(15,118,110,0.05)' : 'var(--background)',
                        transition: 'all 0.15s',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={(e) => toggle(printer.id, e.target.checked)}
                        style={{ width: '16px', height: '16px', flexShrink: 0, cursor: 'pointer', accentColor: 'var(--primary)' }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '3px' }}>
                          <span style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--text)' }}>{printer.name}</span>
                          <span style={{
                            fontSize: '10px', fontWeight: 600, padding: '1px 6px', borderRadius: '4px',
                            background: TYPE_BG[printer.type] ?? 'var(--border)',
                            color: TYPE_COLOR[printer.type] ?? 'var(--text-muted)',
                          }}>
                            {TYPE_LABEL[printer.type] ?? printer.type}
                          </span>
                        </div>
                        <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {printer.path}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  Nuk ka printerë të konfiguruar. Jep path manualisht:
                </p>
                <input
                  type="text"
                  value={manualPath}
                  onChange={(e) => setManualPath(e.target.value)}
                  className="input w-full"
                  style={{ fontFamily: 'monospace', fontSize: '0.875rem' }}
                  placeholder="network://192.168.1.100:9100"
                />
              </div>
            )}
          </div>
        </div>

        {/* Right: Scan */}
        <div className="app-card">
          <div className="app-card-header">
            <CardIcon><Search style={{ width: '16px', height: '16px' }} /></CardIcon>
            <div>
              <h2 style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text)' }}>Kërko printer</h2>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>LAN ose USB</p>
            </div>
          </div>

          <div className="app-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
            {/* Scan button */}
            <button
              onClick={handleScan}
              disabled={isScanning}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                width: '100%', padding: '8px 14px', borderRadius: '8px', cursor: isScanning ? 'not-allowed' : 'pointer',
                fontSize: '0.8125rem', fontWeight: 500, border: '1px solid var(--border)',
                background: 'transparent', color: 'var(--text)',
                opacity: isScanning ? 0.6 : 1, transition: 'opacity 0.15s, background 0.15s',
              }}
              onMouseEnter={e => { if (!isScanning) e.currentTarget.style.background = 'var(--background)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
            >
              {isScanning
                ? <Loader2 style={{ width: '14px', height: '14px', animation: 'app-spin 0.65s linear infinite' }} />
                : <Search style={{ width: '14px', height: '14px' }} />}
              {isScanning ? 'Duke skanuar...' : 'Fillo skanimin'}
            </button>

            {scanDone && scanResults.length === 0 && (
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'center', padding: '0.75rem 0' }}>
                Nuk u gjet asnjë printer.
              </p>
            )}

            {scanSelectMsg && (
              <div style={{
                padding: '7px 12px', borderRadius: '8px', fontSize: '12px', fontWeight: 500,
                background: scanSelectMsg.ok ? 'rgba(21,128,61,0.1)' : 'rgba(220,38,38,0.1)',
                color: scanSelectMsg.ok ? 'var(--success)' : 'var(--error)',
                border: `1px solid ${scanSelectMsg.ok ? 'rgba(21,128,61,0.2)' : 'rgba(220,38,38,0.2)'}`,
              }}>
                {scanSelectMsg.text}
              </div>
            )}

            {scanResults.length > 0 && (
              <div style={{ border: '1px solid var(--border)', borderRadius: '8px', overflow: 'hidden' }}>
                <div style={{
                  padding: '6px 12px', background: 'var(--background)',
                  fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)',
                  borderBottom: '1px solid var(--border)', textTransform: 'uppercase', letterSpacing: '0.05em',
                }}>
                  {scanResults.length} gjet{scanResults.length > 1 ? 'ën' : ''}
                </div>
                {scanResults.map((result, i) => {
                  const orgMatch = printers.find((p) => p.path === result.path);
                  const isAlreadySelected = orgMatch && selectedIds.includes(orgMatch.id);
                  return (
                    <button
                      key={i}
                      onClick={() => handleSelectScanResult(result.path)}
                      style={{
                        width: '100%', display: 'flex', alignItems: 'center', gap: '0.75rem',
                        padding: '0.75rem 0.875rem', textAlign: 'left', cursor: 'pointer',
                        borderBottom: i < scanResults.length - 1 ? '1px solid var(--border)' : 'none',
                        background: isAlreadySelected ? 'rgba(15,118,110,0.05)' : 'transparent',
                        border: 'none', transition: 'background 0.15s',
                      }}
                      onMouseEnter={e => { if (!isAlreadySelected) e.currentTarget.style.background = 'rgba(15,118,110,0.05)'; }}
                      onMouseLeave={e => { if (!isAlreadySelected) e.currentTarget.style.background = 'transparent'; }}
                    >
                      {result.type === 'usb'
                        ? <Usb style={{ width: '14px', height: '14px', color: 'var(--primary)', flexShrink: 0 }} />
                        : <Wifi style={{ width: '14px', height: '14px', color: 'var(--success)', flexShrink: 0 }} />}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text)' }}>
                          {orgMatch ? orgMatch.name : result.name}
                        </p>
                        <p style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: '2px' }}>{result.path}</p>
                      </div>
                      {isAlreadySelected
                        ? <CheckCircle style={{ width: '14px', height: '14px', color: 'var(--success)', flexShrink: 0 }} />
                        : <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--primary)', flexShrink: 0 }}>Zgjidh →</span>
                      }
                    </button>
                  );
                })}
              </div>
            )}

            {/* Manual path fallback — shown when a scan result has no org match */}
            {manualPath && printers.length > 0 && !printers.find((p) => p.path === manualPath) && (
              <div>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '6px' }}>
                  Path manual (printer i panjohur nga organizata):
                </p>
                <input
                  type="text"
                  value={manualPath}
                  onChange={(e) => setManualPath(e.target.value)}
                  className="input w-full"
                  style={{ fontFamily: 'monospace', fontSize: '0.8125rem' }}
                />
              </div>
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
        {isSaving ? 'Duke ruajtur...' : 'Ruaj'}
      </button>
    </div>
  );
}
