import { X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  title: string;
  body?: string;
  tone?: 'info' | 'warning' | 'danger';
}

export function ToastBanner({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div className="toast-stack no-print" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.tone ?? 'info'}`}>
          <div>
            <strong>{toast.title}</strong>
            {toast.body && (
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 2 }}>
                {toast.body}
              </div>
            )}
          </div>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: '3px 6px' }}
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
