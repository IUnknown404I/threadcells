import { ReactNode, useId, useRef } from 'react'
import { AlertTriangle, Loader2, X } from 'lucide-react'
import { useDialogFocus } from './useDialogFocus'
import { useI18n } from '../i18n'

interface ConfirmModalProps {
  open: boolean
  title: string
  message: string
  details?: { label: string; value: string }[]
  confirmLabel?: string
  cancelLabel?: string
  variant?: 'danger' | 'warning'
  loading?: boolean
  confirmDisabled?: boolean
  showConfirm?: boolean
  onConfirm: () => void
  onCancel: () => void
  children?: ReactNode
}

export function ConfirmModal({
  open,
  title,
  message,
  details,
  confirmLabel,
  cancelLabel,
  variant = 'danger',
  loading = false,
  confirmDisabled = false,
  showConfirm = true,
  onConfirm,
  onCancel,
  children,
}: ConfirmModalProps) {
  const { t } = useI18n()
  const cancelRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)

  const description = useId()
  const dismiss = loading ? undefined : onCancel
  useDialogFocus(dialogRef, cancelRef, open, dismiss)

  if (!open) return null

  const colors = variant === 'danger'
    ? { icon: 'text-red-400 bg-red-900/40', btn: 'bg-red-600 hover:bg-red-500 focus:ring-red-500' }
    : { icon: 'text-yellow-400 bg-yellow-900/40', btn: 'bg-yellow-600 hover:bg-yellow-500 focus:ring-yellow-500' }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={dismiss} />

      {/* Modal */}
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={title} aria-busy={loading} aria-describedby={description} className="relative flex flex-col [overflow-wrap:anywhere] bg-gray-900 border border-gray-700/50 rounded-xl sm:rounded-2xl shadow-2xl w-full max-w-md max-h-[calc(100dvh-1.5rem)] overflow-hidden animate-in fade-in zoom-in-95">
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          {/* Header */}
          <div className="flex items-start gap-3 sm:gap-4 p-4 sm:p-6 pb-4">
            <div className={`shrink-0 w-10 h-10 rounded-xl flex items-center justify-center ${colors.icon}`}>
              <AlertTriangle size={20} />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-base font-semibold text-white">{title}</h2>
              <p id={description} className="text-sm text-gray-400 mt-1">{message}</p>
            </div>
            <button aria-label={t('common.close')} disabled={loading} onClick={dismiss} className="shrink-0 min-w-11 min-h-11 inline-flex items-center justify-center text-gray-500 hover:text-white rounded-lg transition-colors hover:bg-gray-800">
              <X size={16} />
            </button>
          </div>

          {/* Details */}
          {details && details.length > 0 && (
            <div className="mx-6 mb-4 bg-gray-800/60 border border-gray-700/40 rounded-lg p-3 space-y-1.5">
              {details.map(d => (
              <div key={d.label} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs">
                  <span className="text-gray-500">{d.label}</span>
                  <span className="text-gray-300 font-mono break-all">{d.value}</span>
                </div>
              ))}
            </div>
          )}
          {children && <div className="mx-6 mb-4 space-y-2">{children}</div>}

        </div>
        {/* Actions */}
        <div className="flex shrink-0 flex-col-reverse min-[440px]:flex-row min-[440px]:flex-wrap items-stretch sm:items-center justify-end gap-3 px-4 sm:px-6 py-4 bg-gray-800/30 border-t border-gray-700/30">
          <button
            ref={cancelRef}
            onClick={onCancel}
            disabled={loading}
            className="min-h-11 px-4 py-2 text-sm font-medium text-gray-300 bg-gray-800 hover:bg-gray-700 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-gray-500"
          >
            {cancelLabel || t('common.cancel')}
          </button>
          {showConfirm && <button
            onClick={onConfirm}
            disabled={loading || confirmDisabled}
            className={`min-h-11 justify-center px-4 py-2 text-sm font-medium text-white rounded-lg transition-all focus:outline-none focus:ring-2 disabled:opacity-60 flex items-center gap-2 ${colors.btn}`}
          >
            {loading && <Loader2 size={14} className="animate-spin" />}
            {loading ? t('common.working') : confirmLabel || t('common.confirm')}
          </button>}
        </div>
      </div>
    </div>
  )
}
