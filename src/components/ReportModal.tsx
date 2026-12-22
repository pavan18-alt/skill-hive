import { FormEvent, useState } from 'react';
import { Flag, X } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useModalBehavior } from '@/lib/useModalBehavior';

interface ReportModalProps {
  target: {
    targetType: 'user' | 'message' | 'resource' | 'project' | 'community';
    targetId: string;
    label: string;
  } | null;
  onClose: () => void;
  onSubmitted: () => void;
}

export function ReportModal({ target, onClose, onSubmitted }: ReportModalProps) {
  const [reason, setReason] = useState('Spam or unsolicited promotion');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useModalBehavior(Boolean(target), onClose);

  if (!target) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await apiRequest('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType: target.targetType,
          targetId: target.targetId,
          reason,
          details,
        }),
      });
      setDetails('');
      onSubmitted();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Report ${target.label}`}
    >
      <div className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-[26px] border border-line bg-cream p-6 shadow-card">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full border border-line bg-white text-muted hover:text-ink"
          aria-label="Close report modal"
        >
          <X size={15} />
        </button>

        <div className="flex items-center gap-2 text-coral">
          <Flag size={16} />
          <span className="text-xs font-bold uppercase tracking-[0.14em]">Safety Report</span>
        </div>
        <h3 className="mt-2 font-display text-xl font-bold">Report {target.label}</h3>

        {error && (
          <p className="mt-3 rounded-xl bg-coral/10 px-3 py-2 text-xs font-semibold text-coral">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-muted">
              Reason
            </label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
            >
              <option>Spam or unsolicited promotion</option>
              <option>Harassment or disrespectful conduct</option>
              <option>Malicious link or unsafe file</option>
              <option>Misleading skills or impersonation</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-muted">
              Additional context
            </label>
            <textarea
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Share details to help moderators review quickly…"
              className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-line bg-white px-4 py-2 text-xs font-bold text-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-full bg-coral px-5 py-2 text-xs font-bold text-white"
            >
              {submitting ? 'Sending…' : 'Submit report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
