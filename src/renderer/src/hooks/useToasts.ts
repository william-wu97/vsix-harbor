import { useCallback, useRef, useState } from 'react'

export type ToastKind = 'success' | 'error' | 'info'

export interface ToastInput {
  kind: ToastKind
  title: string
  message?: string
  action?: {
    label: string
    onClick: () => void | Promise<void>
  }
}

export interface ToastItem extends ToastInput {
  id: number
}

export function useToasts() {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const sequence = useRef(0)

  const push = useCallback((toast: ToastInput) => {
    const id = ++sequence.current
    setToasts((previous) => [...previous.slice(-3), { ...toast, id }])
  }, [])

  const dismiss = useCallback((id: number) => {
    setToasts((previous) => previous.filter((toast) => toast.id !== id))
  }, [])

  return { toasts, push, dismiss }
}
