import { useState, useEffect } from 'react';
import { Loader2, Printer, RefreshCw, CheckCircle, XCircle, AlertCircle, Clock, CheckCheck, FileText, Utensils, Wine, BarChart2, CheckSquare } from 'lucide-react';
import LoadingSpinner from './ui/LoadingSpinner';

interface PrinterInfo {
  id: string;
  name: string;
  path: string;
  type: string;
  active: boolean;
  connected: boolean;
  error?: string;
}

interface PrintJob {
  id: string;
  type: 'invoice' | 'shift-report' | 'orders-report' | 'order-ticket' | 'kitchen-ticket' | 'bar-ticket';
  data: any;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  error?: string;
  createdAt: number;
  completedAt?: number;
  retryCount?: number;
}

const PRINTER_TYPE_LABEL: Record<string, string> = { invoice: 'Invoice', kitchen: 'Kitchen', bar: 'Bar', custom: 'Custom' };
const PRINTER_TYPE_BG: Record<string, string> = {
  invoice: 'rgba(15,118,110,0.12)', kitchen: 'rgba(21,128,61,0.12)',
  bar: 'rgba(6,182,212,0.12)', custom: 'rgba(217,119,6,0.12)',
};
const PRINTER_TYPE_COLOR: Record<string, string> = {
  invoice: 'var(--primary)', kitchen: 'var(--success)',
  bar: 'var(--secondary)', custom: 'var(--warning)',
};

const JOB_LABEL: Record<string, string> = {
  invoice: 'Faturë',
  'shift-report': 'Raport turni',
  'orders-report': 'Raport porosish',
  'order-ticket': 'Tiketë porosie',
  'kitchen-ticket': 'Tiketë kuzhine',
  'bar-ticket': 'Tiketë bar',
};

const JOB_COLOR: Record<string, string> = {
  invoice: 'var(--primary)',
  'order-ticket': 'var(--success)',
  'kitchen-ticket': 'var(--success)',
  'bar-ticket': 'var(--secondary)',
  'shift-report': 'var(--warning)',
  'orders-report': 'var(--warning)',
};

function jobIcon(type: string) {
  const cls = 'w-4 h-4';
  if (type === 'invoice') return <FileText className={cls} />;
  if (type === 'kitchen-ticket') return <Utensils className={cls} />;
  if (type === 'bar-ticket') return <Wine className={cls} />;
  if (type === 'shift-report' || type === 'orders-report') return <BarChart2 className={cls} />;
  return <Printer className={cls} />;
}

/** Returns the two lines to show for a job: where it goes + what's in it */
function jobLines(job: PrintJob): { line1: string; line2: string } {
  const d = job.data || {};

  // Line 1: table + time (the "where/when")
  const line1Parts: string[] = [];
  if (d.tableName && d.tableName !== 'N/A') line1Parts.push(d.tableName);
  if (d.time) line1Parts.push(`ora ${d.time}`);
  if (d.waiterName) line1Parts.push(d.waiterName);
  const line1 = line1Parts.join('  ·  ') || '—';

  // Line 2: items + total (the "what")
  const line2Parts: string[] = [];
  const items: any[] = d.items || [];
  if (items.length === 1) {
    line2Parts.push(`${items[0].quantity}× ${items[0].name}`);
  } else if (items.length > 1) {
    line2Parts.push(`${items[0].quantity}× ${items[0].name}`);
    line2Parts.push(`+${items.length - 1} të tjera`);
  }
  if (d.total != null && d.total > 0) line2Parts.push(`€${Number(d.total).toFixed(2)}`);

  return { line1, line2: line2Parts.join('  ·  ') };
}

function relativeTime(ts: number): string {
  const diff = Math.floor((Date.now() - ts) / 1000);
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}min`;
  return `${Math.floor(diff / 3600)}h`;
}

export default function Status() {
  const [printers, setPrinters] = useState<PrinterInfo[]>([]);
  const [pendingJobs, setPendingJobs] = useState<PrintJob[]>([]);
  const [recentJobs, setRecentJobs] = useState<PrintJob[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, 'ok' | 'fail'>>({});
  const [now, setNow] = useState(Date.now());
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [markMessage, setMarkMessage] = useState<string | null>(null);
  const [jobAction, setJobAction] = useState<Record<string, 'printing' | 'marking'>>({});

  useEffect(() => {
    loadAll();
    const dataInterval = setInterval(loadAll, 5000);
    const clockInterval = setInterval(() => setNow(Date.now()), 15000);
    return () => { clearInterval(dataInterval); clearInterval(clockInterval); };
  }, []);

  const loadAll = async () => {
    try {
      setIsRefreshing(true);
      const [all, pending, completed] = await Promise.all([
        window.electronAPI.printer.getAllPrinters(),
        window.electronAPI.queue.getPending(),
        window.electronAPI.queue.getCompleted(),
      ]);
      setPrinters(all || []);
      setPendingJobs(pending || []);
      setRecentJobs((completed || []).slice(0, 8));
    } catch (error) {
      console.error('Error loading status:', error);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  const handleTest = async (printer: PrinterInfo) => {
    try {
      setTestingId(printer.id);
      setTestResults((prev) => ({ ...prev, [printer.id]: undefined as any }));
      await window.electronAPI.printer.test(printer.path);
      setTestResults((prev) => ({ ...prev, [printer.id]: 'ok' }));
      setTimeout(() => setTestResults((prev) => { const n = { ...prev }; delete n[printer.id]; return n; }), 4000);
      await loadAll();
    } catch {
      setTestResults((prev) => ({ ...prev, [printer.id]: 'fail' }));
      setTimeout(() => setTestResults((prev) => { const n = { ...prev }; delete n[printer.id]; return n; }), 4000);
    } finally {
      setTestingId(null);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    setJobAction((prev) => ({ ...prev, [jobId]: 'printing' }));
    try {
      await window.electronAPI.queue.retryJob(jobId);
      await loadAll();
    } catch { /* silent */ } finally {
      setJobAction((prev) => { const n = { ...prev }; delete n[jobId]; return n; });
    }
  };

  const handleMarkJobCompleted = async (jobId: string) => {
    setJobAction((prev) => ({ ...prev, [jobId]: 'marking' }));
    try {
      await window.electronAPI.queue.markJobCompleted(jobId);
      await loadAll();
    } catch { /* silent */ } finally {
      setJobAction((prev) => { const n = { ...prev }; delete n[jobId]; return n; });
    }
  };

  const handleMarkAllPrinted = async () => {
    try {
      setIsMarkingAll(true);
      setMarkMessage(null);
      const count = await window.electronAPI.queue.markAllPendingAsCompleted();
      setMarkMessage(count > 0 ? `${count} porosi u shënuan si të printuara.` : 'Nuk ka porosi në pritje.');
      setTimeout(() => setMarkMessage(null), 4000);
      await loadAll();
    } catch {
      setMarkMessage('Dështoi shënimi i porosive.');
      setTimeout(() => setMarkMessage(null), 4000);
    } finally {
      setIsMarkingAll(false);
    }
  };

  const connectedCount = printers.filter((p) => p.connected).length;
  const failedJobs = pendingJobs.filter(j => j.status === 'failed');
  const activePending = pendingJobs.filter(j => j.status === 'pending' || j.status === 'processing');

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <LoadingSpinner size="lg" text="Duke ngarkuar..." />
      </div>
    );
  }

  return (
    <div className="animate-fadeIn" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem', alignItems: 'start' }}>

      {/* ── Left: Printers ── */}
      <div className="app-card">
        <div className="app-card-header" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div className="p-2 bg-primary/10 rounded-lg">
              <Printer className="w-4 h-4 text-primary" />
            </div>
            <div>
              <p className="text-sm font-semibold text-text">Printerat</p>
              <p className="text-xs text-text-muted" style={{ marginTop: '2px' }}>
                {printers.length > 0
                  ? `${connectedCount} nga ${printers.length} të lidhur`
                  : 'Nuk ka printerë'}
              </p>
            </div>
          </div>
          <button
            onClick={loadAll}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 text-xs text-text-muted hover:text-text rounded-lg transition-all disabled:opacity-50"
            style={{ padding: '0.375rem 0.75rem' }}
          >
            {isRefreshing
              ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
              : <RefreshCw className="w-3.5 h-3.5" />}
            Refresh
          </button>
        </div>

        {printers.length > 0 && printers.map((printer, i) => {
          const result = testResults[printer.id];
          return (
            <div
              key={printer.id}
              className="app-card-row"
              style={{ borderTop: i === 0 ? 'none' : '1px solid var(--border)', gap: '0.75rem' }}
            >
              <div style={{
                width: 8, height: 8, borderRadius: '50%', flexShrink: 0, marginTop: '1px',
                backgroundColor: printer.connected ? 'var(--success)' : 'var(--error)',
              }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '3px', flexWrap: 'wrap' }}>
                  <span className="text-sm font-medium text-text">{printer.name}</span>
                  <span style={{
                    fontSize: '10px', fontWeight: 600, padding: '1px 5px', borderRadius: '4px',
                    background: PRINTER_TYPE_BG[printer.type] ?? 'var(--border)',
                    color: PRINTER_TYPE_COLOR[printer.type] ?? 'var(--text-muted)',
                  }}>
                    {PRINTER_TYPE_LABEL[printer.type] ?? printer.type}
                  </span>
                  {!printer.active && (
                    <span style={{ fontSize: '10px', color: 'var(--text-muted)', background: 'var(--border)', padding: '1px 5px', borderRadius: '4px' }}>
                      Inaktiv
                    </span>
                  )}
                </div>
                <p className="text-xs text-text-muted font-mono"
                  style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {printer.path || '—'}
                </p>
                {printer.error && !printer.connected && (
                  <p className="text-error" style={{ fontSize: '11px', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '3px' }}>
                    <AlertCircle className="w-3 h-3" style={{ flexShrink: 0 }} />
                    {printer.error}
                  </p>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                {result === 'ok' && <CheckCircle className="w-4 h-4 text-success" />}
                {result === 'fail' && <XCircle className="w-4 h-4 text-error" />}
                <button
                  onClick={() => handleTest(printer)}
                  disabled={testingId === printer.id || !printer.active}
                  className="btn btn-xs btn-outline gap-1"
                >
                  {testingId === printer.id
                    ? <Loader2 className="w-3 h-3 animate-spin" />
                    : <Printer className="w-3 h-3" />}
                  Test
                </button>
              </div>
            </div>
          );
        })}

        {printers.length === 0 && (
          <div style={{ padding: '2.5rem 1.25rem', textAlign: 'center' }}>
            <div style={{ display: 'inline-flex', padding: '0.75rem', background: 'var(--border)', borderRadius: '50%', marginBottom: '0.625rem' }}>
              <Printer className="w-5 h-5 text-text-muted" />
            </div>
            <p className="text-sm font-medium text-text" style={{ marginBottom: '3px' }}>Nuk ka printerë</p>
            <p className="text-xs text-text-muted">Konfiguro te <strong>Printerat</strong></p>
          </div>
        )}
      </div>

      {/* ── Right: Queue ── */}
      <div className="app-card">
        <div className="app-card-header" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div className="p-2 bg-primary/10 rounded-lg">
              <Clock className="w-4 h-4 text-primary" />
            </div>
            <div>
              <p className="text-sm font-semibold text-text">Radhë printimi</p>
              <p className="text-xs text-text-muted" style={{ marginTop: '2px' }}>
                {activePending.length > 0
                  ? `${activePending.length} në pritje`
                  : failedJobs.length > 0
                  ? `${failedJobs.length} dështuan`
                  : 'Asnjë në pritje'}
              </p>
            </div>
          </div>
          {(activePending.length > 0 || failedJobs.length > 0) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{
                fontSize: '11px', fontWeight: 700, padding: '3px 10px', borderRadius: '20px',
                background: failedJobs.length > 0 ? 'rgba(220,38,38,0.1)' : 'rgba(217,119,6,0.1)',
                color: failedJobs.length > 0 ? 'var(--error)' : 'var(--warning)',
              }}>
                {activePending.length + failedJobs.length}
              </span>
              <button
                onClick={handleMarkAllPrinted}
                disabled={isMarkingAll}
                title="Shëno të gjitha si të printuara"
                style={{
                  display: 'flex', alignItems: 'center', gap: '5px',
                  fontSize: '11px', fontWeight: 600,
                  padding: '4px 10px', borderRadius: '8px', border: 'none', cursor: 'pointer',
                  background: 'rgba(21,128,61,0.1)', color: 'var(--success)',
                  transition: 'opacity 0.15s',
                  opacity: isMarkingAll ? 0.5 : 1,
                }}
              >
                {isMarkingAll
                  ? <Loader2 className="w-3 h-3 animate-spin" />
                  : <CheckSquare className="w-3 h-3" />}
                Shëno të gjitha
              </button>
            </div>
          )}
        </div>

        {/* Mark-all feedback */}
        {markMessage && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: '0.5rem',
            padding: '8px 1.25rem', borderTop: '1px solid var(--border)',
            fontSize: '12px', color: 'var(--success)',
            background: 'rgba(21,128,61,0.06)',
          }}>
            <CheckSquare className="w-3.5 h-3.5" style={{ flexShrink: 0 }} />
            {markMessage}
          </div>
        )}

        {/* Active / failed jobs */}
        {[...activePending, ...failedJobs].length > 0 && (
          <div>
            <div style={{ padding: '5px 16px', background: 'var(--background)', fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', borderBottom: '1px solid var(--border)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Aktive
            </div>
            {[...activePending, ...failedJobs].map((job, i) => {
              const { line1, line2 } = jobLines(job);
              const statusColor = job.status === 'failed' ? 'var(--error)' : job.status === 'processing' ? 'var(--primary)' : 'var(--warning)';
              return (
                <div
                  key={job.id}
                  style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', padding: '0.75rem 1rem', borderTop: i === 0 ? 'none' : '1px solid var(--border)' }}
                >
                  {/* Type icon in colored pill */}
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0,
                    padding: '4px 8px', borderRadius: '8px',
                    background: `color-mix(in srgb, ${JOB_COLOR[job.type] ?? 'var(--primary)'} 12%, transparent)`,
                    color: JOB_COLOR[job.type] ?? 'var(--primary)',
                    marginTop: '1px',
                  }}>
                    {jobIcon(job.type)}
                    <span style={{ fontSize: '11px', fontWeight: 700, whiteSpace: 'nowrap' }}>{JOB_LABEL[job.type] ?? job.type}</span>
                  </div>

                  {/* Info */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p className="text-sm font-semibold text-text" style={{ marginBottom: '2px' }}>{line1}</p>
                    {line2 && <p className="text-xs text-text-muted">{line2}</p>}
                    {job.status === 'failed' && job.error && (
                      <p className="text-error" style={{ fontSize: '11px', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '3px' }}>
                        <AlertCircle className="w-3 h-3" style={{ flexShrink: 0 }} />{job.error}
                      </p>
                    )}
                  </div>

                  {/* Status + actions */}
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '5px', flexShrink: 0 }}>
                    {job.status === 'failed' ? (
                      <>
                        {/* Per-job action buttons for failed jobs */}
                        <button
                          onClick={() => handleRetryJob(job.id)}
                          disabled={!!jobAction[job.id]}
                          title="Printo tani"
                          style={{
                            display: 'flex', alignItems: 'center', gap: '5px',
                            fontSize: '11px', fontWeight: 600,
                            padding: '4px 10px', borderRadius: '7px', border: 'none', cursor: 'pointer',
                            background: 'rgba(15,118,110,0.1)', color: 'var(--primary)',
                            opacity: jobAction[job.id] ? 0.5 : 1,
                            transition: 'opacity 0.15s',
                          }}
                        >
                          {jobAction[job.id] === 'printing'
                            ? <Loader2 className="w-3 h-3 animate-spin" />
                            : <Printer className="w-3 h-3" />}
                          Printo
                        </button>
                        <button
                          onClick={() => handleMarkJobCompleted(job.id)}
                          disabled={!!jobAction[job.id]}
                          title="Shëno si të printuar pa e printuar"
                          style={{
                            display: 'flex', alignItems: 'center', gap: '5px',
                            fontSize: '11px', fontWeight: 600,
                            padding: '4px 10px', borderRadius: '7px', border: 'none', cursor: 'pointer',
                            background: 'rgba(71,85,105,0.08)', color: 'var(--text-muted)',
                            opacity: jobAction[job.id] ? 0.5 : 1,
                            transition: 'opacity 0.15s',
                          }}
                        >
                          {jobAction[job.id] === 'marking'
                            ? <Loader2 className="w-3 h-3 animate-spin" />
                            : <CheckSquare className="w-3 h-3" />}
                          Largo
                        </button>
                      </>
                    ) : (
                      <>
                        <span style={{
                          fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '4px',
                          background: `color-mix(in srgb, ${statusColor} 12%, transparent)`,
                          color: statusColor,
                        }}>
                          {job.status === 'processing' ? 'Duke printuar' : 'Në pritje'}
                        </span>
                        <span className="text-text-muted" style={{ fontSize: '10px' }}>{relativeTime(job.createdAt)}</span>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Recent completed */}
        {recentJobs.length > 0 && (
          <div>
            <div style={{ padding: '5px 16px', background: 'var(--background)', fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Të printuara
            </div>
            {recentJobs.map((job, i) => {
              const { line1, line2 } = jobLines(job);
              return (
                <div
                  key={job.id}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.5rem 1rem', borderTop: i === 0 ? 'none' : '1px solid var(--border)', opacity: 0.7 }}
                >
                  <CheckCheck className="w-3.5 h-3.5 text-success" style={{ flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span className="text-xs font-medium text-text">{JOB_LABEL[job.type] ?? job.type}</span>
                      <span className="text-text-muted" style={{ fontSize: '11px' }}>·</span>
                      <span className="text-xs text-text-muted">{line1}</span>
                    </div>
                    {line2 && <p className="text-text-muted" style={{ fontSize: '11px', marginTop: '1px' }}>{line2}</p>}
                  </div>
                  <span className="text-text-muted" style={{ fontSize: '10px', flexShrink: 0 }}>
                    {job.completedAt ? relativeTime(job.completedAt) : ''}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Empty */}
        {[...activePending, ...failedJobs].length === 0 && recentJobs.length === 0 && (
          <div style={{ padding: '2.5rem 1.25rem', textAlign: 'center' }}>
            <div style={{ display: 'inline-flex', padding: '0.75rem', background: 'var(--border)', borderRadius: '50%', marginBottom: '0.625rem' }}>
              <CheckCheck className="w-5 h-5 text-text-muted" />
            </div>
            <p className="text-sm font-medium text-text" style={{ marginBottom: '3px' }}>Radhë bosh</p>
            <p className="text-xs text-text-muted">Nuk ka porosi për tu printuar</p>
          </div>
        )}
      </div>
    </div>
  );
}
