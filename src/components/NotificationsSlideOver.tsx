import { Bell, CheckCheck, X } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useModalBehavior } from '@/lib/useModalBehavior';
import type { NotificationItem } from '@/types';

interface NotificationsSlideOverProps {
  open: boolean;
  notifications: NotificationItem[];
  onClose: () => void;
  onRefresh: () => void;
  onNavigateTab: (tab: string) => void;
}

export function NotificationsSlideOver({
  open,
  notifications,
  onClose,
  onRefresh,
  onNavigateTab,
}: NotificationsSlideOverProps) {
  useModalBehavior(open, onClose);

  if (!open) return null;

  const handleMarkRead = async (id: string, linkTab: string) => {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
    onRefresh();
    onNavigateTab(linkTab);
    onClose();
  };

  const handleMarkAll = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    onRefresh();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Notifications"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-line bg-cream p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-line pb-4">
          <div className="flex items-center gap-2">
            <Bell size={18} className="text-coral" />
            <h2 className="font-display text-xl font-bold">Notifications</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleMarkAll}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3.5 py-2 text-xs font-bold text-ink hover:bg-lime/40"
            >
              <CheckCheck size={13} /> Mark all read
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="grid h-10 w-10 place-items-center rounded-full border border-line bg-white text-muted hover:text-ink"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="mt-4 flex-1 space-y-3 overflow-y-auto pr-1">
          {notifications.length === 0 ? (
            <div className="rounded-2xl border border-line bg-white p-8 text-center text-sm text-muted">
              You are all caught up. Activity from matches, communities, and projects will appear here.
            </div>
          ) : (
            notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => handleMarkRead(n.id, n.linkTab)}
                className={`w-full rounded-2xl border p-4 text-left transition-all hover:-translate-y-0.5 ${
                  n.isRead
                    ? 'border-line bg-white/70 text-muted'
                    : 'border-ink/15 bg-white shadow-sm'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-bold text-ink">{n.title}</p>
                  {!n.isRead && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-coral" />}
                </div>
                <p className="mt-1 text-xs leading-5 text-muted">{n.body}</p>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
