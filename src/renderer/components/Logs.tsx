import { useState, useEffect } from 'react';
import { Trash2, RefreshCw, FileText, CheckCheck, AlertCircle } from 'lucide-react';
import LoadingSpinner from './ui/LoadingSpinner';

interface PrintJob {
  id: string;
  type: string;
  status: string;
  createdAt: number;
  completedAt?: number;
  error?: string;
}

const JOB_LABEL: Record<string, string> = {
  invoice: 'Faturë',
  'shift-report': 'Raport turni',
  'orders-report': 'Raport porosish',
  'order-ticket': 'Tiketë porosie',
  'kitchen-ticket': 'Tiketë kuzhine',
  'bar-ticket': 'Tiketë bar',
};

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { bg: string; color: string; label: string }> = {
    completed: { bg: 'rgba(21,128,61,0.1)',  color: 'var(--success)', label: 'U printua' },
    failed:    { bg: 'rgba(220,38,38,0.1)',  color: 'var(--error)',   label: 'Dështoi' },
    pending:   { bg: 'rgba(217,119,6,0.1)',  color: 'var(--warning)', label: 'Në pritje' },
    processing:{ bg: 'rgba(217,119,6,0.1)',  color: 'var(--warning)', label: 'Duke printuar' },
  };
  const s = map[status] ?? { bg: 'rgba(71,85,105,0.1)', color: 'var(--text-muted)', label: status };
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: '4px',
      fontSize: '11px', fontWeight: 700,
      padding: '3px 8px', borderRadius: '6px',
      background: s.bg, color: s.color,
    }}>
      {status === 'completed' && <CheckCheck style={{ width: 11, height: 11 }} />}
      {status === 'failed' && <AlertCircle style={{ width: 11, height: 11 }} />}
      {s.label}
    </span>
  );
}

function fmt(ts: number) {
  return new Date(ts).toLocaleString('sq-AL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export default function Logs() {
  const [jobs, setJobs] = useState<PrintJob[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    load();
    const interval = setInterval(load, 5000);
    return () => clearInterval(interval);
  }, []);

  const load = async () => {
    try {
      const data = await window.electronAPI.queue.getCompleted();
      setJobs(data || []);
    } catch {
      // silent
    } finally {
      setIsLoading(false);
    }
  };

  const handleClear = async () => {
    if (confirm('A jeni të sigurt që dëshironi të fshini të gjitha log-et?')) {
      try {
        await window.electronAPI.queue.clear();
        await load();
      } catch { /* silent */ }
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <LoadingSpinner size="lg" text="Duke ngarkuar logs..." />
      </div>
    );
  }

  return (
    <div className="animate-fadeIn app-card">
      {/* Header */}
      <div className="app-card-header" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div className="p-2 bg-primary/10 rounded-lg">
            <FileText className="w-4 h-4 text-primary" />
          </div>
          <div>
            <p className="text-sm font-semibold text-text">Logs</p>
            <p className="text-xs text-text-muted" style={{ marginTop: '2px' }}>
              {jobs.length > 0 ? `${jobs.length} print job${jobs.length !== 1 ? 's' : ''}` : 'Historia e printimit'}
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            onClick={load}
            title="Refresh"
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              width: '2rem', height: '2rem', borderRadius: '8px',
              border: '1px solid var(--border)', background: 'transparent',
              color: 'var(--text-muted)', cursor: 'pointer',
              transition: 'background-color 0.15s',
            }}
            onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'var(--background)')}
            onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          {jobs.length > 0 && (
            <button
              onClick={handleClear}
              title="Fshi të gjitha"
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                width: '2rem', height: '2rem', borderRadius: '8px',
                border: '1px solid rgba(220,38,38,0.25)', background: 'rgba(220,38,38,0.05)',
                color: 'var(--error)', cursor: 'pointer',
                transition: 'background-color 0.15s',
              }}
              onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'rgba(220,38,38,0.1)')}
              onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'rgba(220,38,38,0.05)')}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Empty state */}
      {jobs.length === 0 && (
        <div style={{ padding: '3rem 1.25rem', textAlign: 'center' }}>
          <div style={{ display: 'inline-flex', padding: '0.875rem', background: 'var(--border)', borderRadius: '50%', marginBottom: '0.75rem' }}>
            <FileText className="w-5 h-5 text-text-muted" />
          </div>
          <p className="text-sm font-medium text-text" style={{ marginBottom: '4px' }}>Nuk ka logs</p>
          <p className="text-xs text-text-muted">Historia e print jobs do të shfaqet këtu</p>
        </div>
      )}

      {/* Table */}
      {jobs.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)', background: 'var(--background)' }}>
                {['Lloji', 'Statusi', 'Krijuar', 'Printuar'].map((h) => (
                  <th key={h} style={{
                    padding: '0.5rem 1rem', textAlign: 'left',
                    fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)',
                    textTransform: 'uppercase', letterSpacing: '0.06em',
                  }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {jobs.map((job, i) => (
                <tr
                  key={job.id}
                  style={{
                    borderBottom: i < jobs.length - 1 ? '1px solid var(--border)' : 'none',
                    transition: 'background-color 0.1s',
                  }}
                  onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'var(--background)')}
                  onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                >
                  <td style={{ padding: '0.625rem 1rem' }}>
                    <span className="text-sm font-medium text-text">
                      {JOB_LABEL[job.type] ?? job.type}
                    </span>
                  </td>
                  <td style={{ padding: '0.625rem 1rem' }}>
                    <StatusBadge status={job.status} />
                    {job.status === 'failed' && job.error && (
                      <p style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '3px' }}>{job.error}</p>
                    )}
                  </td>
                  <td style={{ padding: '0.625rem 1rem' }}>
                    <span className="text-xs text-text-muted">{fmt(job.createdAt)}</span>
                  </td>
                  <td style={{ padding: '0.625rem 1rem' }}>
                    <span className="text-xs text-text-muted">
                      {job.completedAt ? fmt(job.completedAt) : '—'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
