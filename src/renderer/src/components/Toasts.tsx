import { useEffect } from 'react'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import type { ToastItem } from '../hooks/useToasts'

interface ToastViewportProps {
  toasts: ToastItem[]
  onDismiss: (id: number) => void
}

export function ToastViewport({ toasts, onDismiss }: ToastViewportProps) {
  return (
    <div className="toast-viewport" aria-live="polite">
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  )
}

function ToastCard({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const timer = window.setTimeout(
      () => onDismiss(toast.id),
      toast.kind === 'error' ? 7500 : toast.action ? 6000 : 4500
    )
    return () => window.clearTimeout(timer)
  }, [toast.id, toast.kind, toast.action, onDismiss])

  const Icon = toast.kind === 'success' ? CheckCircle2 : toast.kind === 'error' ? AlertCircle : Info

  return (
    <div className={`toast ${toast.kind}`} role="status">
      <div className="toast-icon">
        <Icon size={17} strokeWidth={2} />
      </div>
      <div className="toast-content">
        <div className="toast-title">{toast.title}</div>
        {toast.message && <div className="toast-message">{toast.message}</div>}
        {toast.action && (
          <button
            type="button"
            className="toast-action"
            onClick={() => {
              onDismiss(toast.id)
              try {
                void Promise.resolve(toast.action?.onClick()).catch(() => undefined)
              } catch {
                // ignore action errors
              }
            }}
          >
            {toast.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        className="toast-close"
        aria-label="关闭提示"
        onClick={() => onDismiss(toast.id)}
      >
        <X size={14} strokeWidth={2} />
      </button>
    </div>
  )
}
