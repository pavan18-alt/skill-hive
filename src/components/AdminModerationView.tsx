import { useEffect, useState } from 'react';
import { CheckCircle2, ShieldAlert, Trash2, UserX } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import type { ModerationReport } from '@/types';

export function AdminModerationView() {
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved' | 'dismissed'>('all');

  const loadReports = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = statusFilter === 'all' ? '' : `?status=${statusFilter}`;
      const res = await apiRequest<{ reports: ModerationReport[] }>(`/api/admin/reports${qs}`);
      setReports(res.reports);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load moderation queue.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const handleAction = async (
    reportId: string,
    payload: {
      status: 'resolved' | 'dismissed';
      resolutionNote: string;
      suspendUser?: boolean;
      deleteContent?: boolean;
    },
  ) => {
    try {
      await apiRequest(`/api/admin/reports/${reportId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await loadReports();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update report.');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-10 lg:px-10">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-coral">
            Trust & Safety
          </p>
          <h1 className="font-display text-3xl font-bold tracking-[-0.04em] sm:text-4xl">
            Community moderation queue
          </h1>
        </div>

        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as 'all' | 'open' | 'resolved' | 'dismissed')
          }
          className="rounded-full border border-line bg-white px-4 py-2 text-xs font-bold outline-none"
        >
          <option value="all">All reports</option>
          <option value="open">Open</option>
          <option value="resolved">Resolved</option>
          <option value="dismissed">Dismissed</option>
        </select>
      </div>

      {error && (
        <div className="mt-6 rounded-2xl border border-coral/30 bg-coral/10 px-4 py-3 text-xs font-bold text-coral">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-8 space-y-3">
          {[1, 2].map((n) => (
            <div key={n} className="h-32 animate-pulse rounded-[24px] bg-white" />
          ))}
        </div>
      ) : reports.length === 0 ? (
        <div className="mt-8 rounded-[26px] border border-line bg-white p-10 text-center text-sm text-muted">
          No moderation reports in this filter.
        </div>
      ) : (
        <div className="mt-8 space-y-4">
          {reports.map((rep) => (
            <article
              key={rep.id}
              className="rounded-[24px] border border-line bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2.5 py-1 text-[11px] font-bold uppercase text-ink">
                      <ShieldAlert size={12} className="text-coral" /> {rep.targetType}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${
                        rep.status === 'open'
                          ? 'bg-coral/15 text-coral'
                          : rep.status === 'resolved'
                            ? 'bg-lime text-ink'
                            : 'bg-cream text-muted'
                      }`}
                    >
                      {rep.status}
                    </span>
                    <span className="text-xs text-muted">
                      Target ID: <code>{rep.targetId}</code>
                    </span>
                  </div>
                  <h3 className="mt-2 font-display text-lg font-bold">{rep.reason}</h3>
                  {rep.details && <p className="mt-1 text-xs text-muted">{rep.details}</p>}
                  <p className="mt-2 text-[11px] text-muted">Reported by {rep.reporterName}</p>
                </div>

                {rep.status === 'open' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleAction(rep.id, {
                          status: 'dismissed',
                          resolutionNote: 'Reviewed and dismissed as benign.',
                        })
                      }
                      className="rounded-full border border-line bg-white px-3.5 py-1.5 text-xs font-bold text-muted hover:text-ink"
                    >
                      Dismiss
                    </button>
                    {rep.targetType === 'user' ? (
                      <button
                        type="button"
                        onClick={() =>
                          handleAction(rep.id, {
                            status: 'resolved',
                            resolutionNote: 'User suspended by moderation.',
                            suspendUser: true,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-coral px-3.5 py-1.5 text-xs font-bold text-white"
                      >
                        <UserX size={13} /> Suspend user
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          handleAction(rep.id, {
                            status: 'resolved',
                            resolutionNote: 'Flagged content removed.',
                            deleteContent: true,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-coral px-3.5 py-1.5 text-xs font-bold text-white"
                      >
                        <Trash2 size={13} /> Remove content
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        handleAction(rep.id, {
                          status: 'resolved',
                          resolutionNote: 'Resolved with warning.',
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-full bg-ink px-3.5 py-1.5 text-xs font-bold text-cream"
                    >
                      <CheckCircle2 size={13} /> Mark resolved
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
