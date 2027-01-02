import { roleLabel } from '../profileCaption'
import { ChangeEvent, DragEvent as ReactDragEvent, KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import { ChevronDown, Lightbulb, Paperclip, Send, Terminal as TermIcon, Trash2, X, Mail, FileText } from 'lucide-react'
import { api } from '../api'
import { useStore } from '../store'
import {
  sendTerminalAttachmentPath,
  terminalClipboardFiles,
  supportedTerminalTextFile,
  supportedTerminalImage,
  terminalFileValidationError,
  terminalImageValidationError,
} from './terminal-image-attachments'
import { InboxPanel, type InboxTarget } from './InboxPanel'
import { ConfirmModal } from './ConfirmModal'
import { useDialogFocus } from './useDialogFocus'
import { OutputViewer } from './OutputViewer'
import { translate, useI18n, type TranslationKey } from '../i18n'

interface TerminalViewProps {
  terminalId: string
  provider?: string
  model?: string | null
  agentProfile?: string | null
  inbox?: InboxTarget
  focusComposer?: boolean
  onClose: () => void
}

interface ComposerAttachment {
  id: string
  name: string
  path: string
}

function attachmentErrorCopy(error: string, t: (key: TranslationKey, params?: Record<string, string | number>) => string): string {
  if (error === 'Drop one PNG, JPEG, or WebP image (up to 10 MiB)') return t('terminal.validation.oneImage')
  if (error === 'Only PNG, JPEG, and WebP images can be attached') return t('terminal.validation.imageTypes')
  if (error === 'Image must be 10 MiB or smaller') return t('terminal.validation.imageSize')
  if (error === 'Drop one supported file (ZIP up to 25 MiB)') return t('terminal.validation.oneFile')
  if (error === 'Supported file types: PNG, JPEG, WebP, MD, TXT, JSON, YAML, CSV, LOG, and ZIP') return t('terminal.validation.fileTypes')
  const size = /^File must be ([0-9.]+) MiB or smaller$/.exec(error)
  return size ? t('terminal.validation.fileSize', { size: size[1] }) : error
}

function newWorkflowRequestId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, token => {
    const random = Math.floor(Math.random() * 16)
    return (token === 'x' ? random : (random & 0x3) | 0x8).toString(16)
  })
}

export function TerminalView({ terminalId, provider, model, agentProfile, inbox, focusComposer = true, onClose }: TerminalViewProps) {
  const { locale, t } = useI18n()
  const localeRef = useRef(locale)
  localeRef.current = locale
  const containerRef = useRef<HTMLDivElement>(null)
  const terminalRef = useRef<Terminal | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const composerRef = useRef<HTMLTextAreaElement>(null)
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const [isComposerDraggingFile, setIsComposerDraggingFile] = useState(false)
  const [discard, setDiscard] = useState(false)
  const [connection, setConnection] = useState<'connecting' | 'connected' | 'disconnected'>('connecting')
  const [reconnect, setReconnect] = useState(0)
  const [rawUploads, setRawUploads] = useState(0)
  const [rawTerminalOpen, setRawTerminalOpen] = useState(false)
  const [inboxOpen, setInboxOpen] = useState(false)
  const [outputOpen, setOutputOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([])
  const [uploading, setUploading] = useState(false)
  const [sending, setSending] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const childOpen = useRef(false)
  childOpen.current = inboxOpen || outputOpen || discard
  const activeUploadCountRef = useRef(0)
  const composerRequestRef = useRef<{ message: string; requestId: string } | null>(null)
  const showSnackbar = useStore(state => state.showSnackbar)

  const busy = sending || uploading || rawUploads > 0
  const requestClose = () => {
    if (busy) return
    if (draft.trim() || attachments.length) setDiscard(true)
    else onClose()
  }

  // Opening the monitor must not summon a touch keyboard or send keystrokes
  // to the PTY. The dedicated task action still starts in the composer.
  useDialogFocus(dialogRef, focusComposer ? composerRef : dialogRef)
  const wasSending = useRef(false)
  useEffect(() => {
    if (wasSending.current && !sending && !childOpen.current) composerRef.current?.focus()
    wasSending.current = sending
  }, [sending])
  const wasRaw = useRef(false)
  useEffect(() => {
    if (wasRaw.current && !rawTerminalOpen) composerRef.current?.focus()
    wasRaw.current = rawTerminalOpen
  }, [rawTerminalOpen])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    let disposed = false
    setConnection('connecting')
    setRawUploads(0)

    const term = new Terminal({
      cursorBlink: true,
      fontSize: 14,
      fontFamily: 'JetBrains Mono, Menlo, Monaco, Consolas, monospace',
      scrollback: 10000,
      theme: {
        background: '#0d1117',
        foreground: '#c9d1d9',
        cursor: '#58a6ff',
        selectionBackground: '#264f78',
        black: '#0d1117',
        red: '#ff7b72',
        green: '#3fb950',
        yellow: '#d29922',
        blue: '#58a6ff',
        magenta: '#bc8cff',
        cyan: '#39d353',
        white: '#c9d1d9',
      },
    })
    terminalRef.current = term

    const fitAddon = new FitAddon()
    term.loadAddon(fitAddon)
    term.open(el)

    // Connect WebSocket
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = new WebSocket(`${protocol}//${location.host}/terminals/${terminalId}/ws`)
    ws.binaryType = 'arraybuffer'

    ws.onopen = () => {
      setConnection('connected')
      // Fit once the connection is live so we send correct dimensions
      fitAddon.fit()
      ws.send(JSON.stringify({ type: 'resize', rows: term.rows, cols: term.cols }))
    }

    ws.onmessage = (e) => {
      if (e.data instanceof ArrayBuffer) {
        term.write(new Uint8Array(e.data))
      }
    }

    ws.onclose = () => {
      setConnection('disconnected')
    }

    // Copy selection to clipboard on mouse-up
    term.onSelectionChange(() => {
      const selection = term.getSelection()
      if (selection) {
        navigator.clipboard?.writeText(selection).catch(() => {})
      }
    })

    // This is the single terminal-to-WebSocket input boundary. Native paste is
    // handled synchronously below, but some xterm/browser combinations first
    // emit the raw Ctrl+V control byte. Only that exact byte is discarded here;
    // every other printable and control input remains owned by xterm as usual.
    term.onData((data) => {
      if (data === '\x16' || childOpen.current) return
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'input', data }))
      }
    })

    const uploadAttachment = async (file: File) => {
      setRawUploads(count => count + 1)
      try {
        const attachment = supportedTerminalImage([file])
          ? await api.uploadTerminalImage(terminalId, file)
          : await api.uploadTerminalFile(terminalId, file)
        if (!/^(?:\/|[a-zA-Z]:[\\/])/.test(attachment.path)) throw new Error('Terminal attachment path must be absolute')
        if (disposed) return
        if (ws.readyState !== WebSocket.OPEN) throw new Error('Terminal connection closed')
        // Deliberately no newline/Enter: the terminal editor remains in control of submission.
        sendTerminalAttachmentPath(ws, attachment.path)
        showSnackbar({ type: 'success', message: translate(localeRef.current, 'terminal.fileAttached') })
      } catch {
        // Failed uploads leave normal keyboard/text input untouched.
        if (!disposed) showSnackbar({ type: 'error', message: translate(localeRef.current, 'terminal.attachFailed') })
      } finally {
        if (!disposed) setRawUploads(count => count - 1)
      }
    }

    const suppressNativePaste = (event: Event) => {
      event.preventDefault()
      event.stopImmediatePropagation()
      event.stopPropagation()
    }

    term.attachCustomKeyEventHandler((e) => {
      // xterm otherwise prevents this keydown before Chromium can dispatch its
      // trusted paste event. The capture-phase paste handler below is the only
      // clipboard payload owner for keyboard and context-menu paste alike.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') return false
      if (e.ctrlKey && e.shiftKey && e.key === 'C') {
        const selection = term.getSelection()
        if (selection) navigator.clipboard?.writeText(selection).catch(() => {})
        return false
      }
      return true
    })

    const terminalOwnsPaste = (event: ClipboardEvent) => {
      const activeElement = document.activeElement
      return term.textarea === activeElement
        || (activeElement instanceof Node && el.contains(activeElement))
        || (event.target instanceof Node && el.contains(event.target))
    }

    const hasPlainText = (clipboardData: DataTransfer) =>
      Array.from(clipboardData.items).some(item => item.kind === 'string' && item.type === 'text/plain')
      || Array.from(clipboardData.types).includes('text/plain')

    const onTerminalPasteCapture = (event: ClipboardEvent) => {
      if (childOpen.current || !terminalOwnsPaste(event)) return

      // `clipboardData` is synchronously available during the trusted native
      // paste event. Do not make navigator.clipboard the primary path: it is
      // asynchronous and can lose the original browser gesture.
      const clipboardData = event.clipboardData
      if (!clipboardData) return

      const files = terminalClipboardFiles(clipboardData)
      if (files.length > 0) {
        suppressNativePaste(event)
        // Capture before xterm's hidden textarea listener so image data never
        // becomes terminal input.
        const error = terminalImageValidationError(files)
        if (error) {
          showSnackbar({ type: 'error', message: attachmentErrorCopy(error, (key, params) => translate(localeRef.current, key, params)) })
          return
        }
        const image = supportedTerminalImage(files)
        if (!image) return
        void uploadAttachment(image)
        return
      }

      if (!hasPlainText(clipboardData)) return
      suppressNativePaste(event)
      // Windows clipboard text uses CRLF. Send one LF per line break so that
      // the Linux terminal never receives an extra carriage return for it.
      const text = clipboardData.getData('text/plain').replace(/\r\n/g, '\n')
      // xterm 6's public `paste` API normalizes LF to CR. Keep the LF and
      // apply the same DECSET 2004 wrapper
      // that xterm uses when bracketed paste is enabled. `input` is xterm's
      // supported application-input API, so onData remains the sole WebSocket
      // boundary rather than treating the payload as direct PTY keystrokes.
      const data = term.modes.bracketedPasteMode && term.options.ignoreBracketedPasteMode !== true
        ? `\x1b[200~${text}\x1b[201~`
        : text
      term.input(data)
    }

    const hasDraggedFiles = (event: DragEvent) => {
      const transfer = event.dataTransfer
      return Boolean(transfer && (transfer.files.length > 0 || Array.from(transfer.types).includes('Files')))
    }

    const isOverTerminal = (event: DragEvent) => {
      if (childOpen.current) return false
      const rect = el.getBoundingClientRect()
      // Layout-less test environments have no usable client rectangle; their
      // event target still provides the same ownership boundary.
      if (rect.width === 0 || rect.height === 0) {
        return event.target instanceof Node && el.contains(event.target)
      }
      return event.clientX >= rect.left && event.clientX <= rect.right
        && event.clientY >= rect.top && event.clientY <= rect.bottom
    }

    const onGlobalFileDragOver = (event: DragEvent) => {
      if (!hasDraggedFiles(event)) return
      // Prevent Explorer/Chromium from opening a dropped file anywhere.
      event.preventDefault()
      setIsDraggingFile(isOverTerminal(event))
    }

    const onGlobalFileDrop = (event: DragEvent) => {
      if (!hasDraggedFiles(event)) return
      // Suppress a browser navigation outside the terminal too, but upload
      // only when the physical pointer position is inside this terminal.
      event.preventDefault()
      const insideTerminal = isOverTerminal(event)
      setIsDraggingFile(false)
      if (!insideTerminal) return
      const files = event.dataTransfer?.files ?? []
      const error = terminalFileValidationError(files)
      if (error) {
        showSnackbar({ type: 'error', message: attachmentErrorCopy(error, (key, params) => translate(localeRef.current, key, params)) })
        return
      }
      const file = supportedTerminalImage(files) ?? supportedTerminalTextFile(files)
      if (!file) return
      void uploadAttachment(file)
    }

    // Native capture-phase paste owns both keyboard and context-menu pastes for
    // the active xterm textarea before xterm's own listener can consume them.
    document.addEventListener('paste', onTerminalPasteCapture, true)
    window.addEventListener('dragover', onGlobalFileDragOver, true)
    window.addEventListener('drop', onGlobalFileDrop, true)

    // Handle resize, debounce to avoid flooding
    let resizeTimer: ReturnType<typeof setTimeout>
    const resizeObserver = new ResizeObserver(() => {
      clearTimeout(resizeTimer)
      resizeTimer = setTimeout(() => {
        fitAddon.fit()
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'resize', rows: term.rows, cols: term.cols }))
        }
      }, 50)
    })
    resizeObserver.observe(el)

    // Initial fit after layout settles
    const initialFit = requestAnimationFrame(() => {
      fitAddon.fit()
    })

    return () => {
      cancelAnimationFrame(initialFit)
      clearTimeout(resizeTimer)
      resizeObserver.disconnect()
      document.removeEventListener('paste', onTerminalPasteCapture, true)
      window.removeEventListener('dragover', onGlobalFileDragOver, true)
      window.removeEventListener('drop', onGlobalFileDrop, true)
      disposed = true
      ws.onopen = null
      ws.onmessage = null
      ws.onclose = null
      ws.close()
      term.dispose()
      terminalRef.current = null
    }
  }, [showSnackbar, terminalId, reconnect])

  const selectedAttachment = (files: FileList | File[]) =>
    supportedTerminalImage(files) ?? supportedTerminalTextFile(files)

  const addComposerAttachment = async (file: File) => {
    if (sending) return
    const error = terminalFileValidationError([file])
    if (error) {
      showSnackbar({ type: 'error', message: attachmentErrorCopy(error, t) })
      return
    }
    activeUploadCountRef.current += 1
    setUploading(true)
    try {
      const attachment = supportedTerminalImage([file])
        ? await api.uploadTerminalImage(terminalId, file)
        : await api.uploadTerminalFile(terminalId, file)
      if (!/^(?:\/|[a-zA-Z]:[\\/])/.test(attachment.path)) throw new Error('Terminal attachment path must be absolute')
      setAttachments(current => [...current, {
        id: attachment.path,
        name: file.name,
        path: attachment.path,
      }])
    } catch {
      showSnackbar({ type: 'error', message: t('terminal.attachFailed') })
    } finally {
      activeUploadCountRef.current = Math.max(0, activeUploadCountRef.current - 1)
      setUploading(activeUploadCountRef.current > 0)
    }
  }

  const addComposerFiles = (files: FileList | File[]) => {
    if (sending) return
    const error = terminalFileValidationError(files)
    if (error) {
      showSnackbar({ type: 'error', message: attachmentErrorCopy(error, t) })
      return
    }
    const file = selectedAttachment(files)
    if (file) void addComposerAttachment(file)
  }

  const onComposerPaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (sending) {
      event.preventDefault()
      return
    }
    const files = terminalClipboardFiles(event.clipboardData)
    if (files.length === 0) return
    event.preventDefault()
    addComposerFiles(files)
  }

  const onComposerDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsComposerDraggingFile(false)
    if (sending) return
    addComposerFiles(event.dataTransfer.files)
  }

  const submitWorkflowInput = async () => {
    if (sending || activeUploadCountRef.current > 0 || !draft.trim()) return
    const message = attachments.length === 0
      ? draft
      : `${draft}\n\nAttached terminal paths:\n${attachments.map(attachment => `- ${attachment.path}`).join('\n')}`
    setSending(true)
    try {
      const priorRequest = composerRequestRef.current
      const requestId = priorRequest?.message === message
        ? priorRequest.requestId
        : newWorkflowRequestId()
      composerRequestRef.current = { message, requestId }
      const result = await api.sendWorkflowInput(terminalId, message, requestId)
      if (!result.success || !result.accepted) throw new Error(t('terminal.inputRejected'))
      setDraft('')
      setAttachments([])
      composerRequestRef.current = null
      showSnackbar({
        type: result.queued || result.duplicate ? 'info' : 'success',
        message: result.queued
          ? t('terminal.inputQueued', { turn: result.turn_id })
          : result.duplicate
            ? t('terminal.inputDuplicate', { turn: result.turn_id })
            : t('terminal.inputAdmitted', { turn: result.turn_id }),
      })
    } catch (error: any) {
      if (
        error?.reasonCode === 'WORKFLOW_INPUT_IDEMPOTENCY_CONFLICT'
        || error?.reasonCode === 'WORKFLOW_INPUT_NO_LONGER_EXECUTABLE'
      ) {
        composerRequestRef.current = null
      }
      showSnackbar({ type: 'error', message: error.message || t('terminal.inputFailed') })
    } finally {
      setSending(false)
    }
  }

  const onComposerKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing || event.repeat) return
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault()
      void submitWorkflowInput()
    }
  }

  const openRawTerminal = () => {
    setRawTerminalOpen(true)
    requestAnimationFrame(() => terminalRef.current?.focus())
  }

  const onBrowseAttachment = (event: ChangeEvent<HTMLInputElement>) => {
    if (!sending && event.target.files) addComposerFiles(event.target.files)
    event.target.value = ''
  }

  return (
    <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('terminal.label', { id: terminalId })}
      className="fixed inset-0 z-50 flex h-[100dvh] min-w-0 flex-col overflow-hidden bg-[#0d1117]"
      onKeyDown={event => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing || event.defaultPrevented || childOpen.current) return
        // Escape belongs to the active xterm client, including interactive CLI menus.
        if (containerRef.current?.contains(event.target as Node)) return
        event.preventDefault()
        requestClose()
      }}>
      <div className="flex min-w-0 shrink-0 items-center gap-2 border-b border-gray-700/50 bg-gray-900 px-3 py-1 sm:gap-3 sm:px-4 sm:py-2">
        <TermIcon size={18} className="shrink-0 text-emerald-300" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <span data-tip={terminalId} className="select-all truncate font-mono text-sm font-semibold text-gray-100">{terminalId}</span>
            <span role="status" data-tip={t(`terminal.${connection}`)} className="inline-flex shrink-0 items-center gap-1.5 text-xs text-gray-300">
              <span className={`size-2 rounded-full ${connection === 'connected' ? 'bg-emerald-400' : 'bg-amber-300'}`} />
              <span className="sr-only sm:not-sr-only">{t(`terminal.${connection}`)}</span>
            </span>
          </div>
          {(provider || agentProfile) && <div className="flex min-w-0 items-center gap-2 text-xs text-gray-300">
            {provider && <span className="max-w-[40%] truncate" data-tip={provider}>{provider}</span>}
            {model && <span className="truncate" data-tip={model}>{model}</span>}
            {agentProfile && <span data-tip={agentProfile} className="truncate text-emerald-300">{roleLabel(agentProfile, t)}</span>}
          </div>}
        </div>
        <button type="button" onClick={requestClose} disabled={busy}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-gray-300 hover:bg-gray-800 hover:text-white disabled:opacity-40"
          aria-label={t('terminal.close')} data-tip={t('terminal.close')}>
          <X size={20} />
        </button>
      </div>
      {connection === 'disconnected' && <div className="flex shrink-0 items-center justify-between gap-2 bg-amber-950/60 px-3 text-sm text-amber-100">
        <span role="alert">{t('terminal.disconnected')}</span>
        <button type="button" className="min-h-11 font-semibold underline" onClick={() => setReconnect(value => value + 1)}>{t('terminal.reconnect')}</button>
      </div>}
      {/* Terminal output remains live; PTY input is deliberately secondary. */}
      <div style={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden' }}>
        <div
          ref={containerRef}
          role="application"
          aria-label={t('terminal.label', { id: terminalId })}
          data-cao-ui-bundle="CAO.UI.ATTACHMENTS.C5"
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        />
        {isDraggingFile && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-3 flex items-center justify-center rounded-lg border-2 border-dashed border-emerald-400 bg-emerald-950/80 text-sm font-medium text-emerald-200"
          >
            {t('terminal.dropAttach')}
          </div>
        )}
      </div>
      {!rawTerminalOpen ? (
        <div
          className="max-h-[62dvh] shrink-0 overflow-y-auto overscroll-contain border-t border-gray-700 bg-gray-900 px-3 py-2 sm:px-4 sm:py-3"
          data-cao-ui-bundle="CAO.UI.WORKFLOW.INPUT.P1"
          data-testid="workflow-composer-surface"
          onDragOver={event => {
            if (Array.from(event.dataTransfer.types).includes('Files')) {
              event.preventDefault()
              if (sending) return
              setIsComposerDraggingFile(true)
            }
          }}
          onDragLeave={() => {
            if (!sending) setIsComposerDraggingFile(false)
          }}
          onDrop={onComposerDrop}
        >
          <div className="mb-1 flex items-center justify-between gap-2">
            <label htmlFor={`workflow-composer-${terminalId}`} className="text-sm font-medium text-gray-100">
              {t('terminal.composer')}
            </label>
            <div className="flex items-center gap-1">
              <button type="button" aria-label={t('terminal.openInbox')} onClick={() => setInboxOpen(true)} className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2 text-xs text-gray-400 hover:bg-gray-800 hover:text-white" data-tip={t('terminal.openInbox')}>
                <Mail size={14} /><span className="hidden sm:inline">{t('home.inbox')}</span>
              </button>
              <button type="button" aria-label={t('terminal.openOutput')} onClick={() => setOutputOpen(true)} className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2 text-xs text-gray-400 hover:bg-gray-800 hover:text-white" data-tip={t('terminal.openOutput')}>
                <FileText size={14} /><span className="hidden sm:inline">{t('home.output')}</span>
              </button>
              <button
                type="button"
                aria-label={t('terminal.raw')}
                onClick={openRawTerminal}
                className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2 text-xs text-gray-400 hover:bg-gray-800 hover:text-white"
              >
                <span className="hidden sm:inline">{t('terminal.raw')}</span><ChevronDown size={14} />
              </button>
            </div>
          </div>
          <textarea
            ref={composerRef}
            id={`workflow-composer-${terminalId}`}
            aria-label={t('terminal.composer')}
            value={draft}
            onChange={event => {
              if (!sending) setDraft(event.target.value)
            }}
            onKeyDown={onComposerKeyDown}
            onPaste={onComposerPaste}
            disabled={sending}
            placeholder={t('terminal.composerPlaceholder')}
            className="block min-h-[clamp(5rem,14dvh,9rem)] w-full resize-none rounded-xl border border-gray-700 bg-gray-950 px-3 py-2 text-base leading-relaxed text-gray-100 outline-none placeholder:text-gray-400 focus:border-emerald-400 sm:text-sm"
          />
          {isComposerDraggingFile && (
            <div className="mt-2 rounded border border-dashed border-emerald-400 bg-emerald-950/60 px-3 py-2 text-sm text-emerald-200">
              {t('terminal.dropComposer')}
            </div>
          )}
          {attachments.length > 0 && (
            <ul aria-label={t('terminal.attachments')} className="mt-2 max-h-36 space-y-1 overflow-y-auto">
              {attachments.map(attachment => (
                <li key={attachment.id} className="flex items-center justify-between gap-3 rounded bg-gray-800 px-2 py-1 text-xs text-gray-300">
                  <span className="truncate" data-tip={attachment.path}>{attachment.name}</span>
                  <button
                    type="button"
                    aria-label={t('terminal.removeAttachment', { name: attachment.name })}
                    onClick={() => {
                      if (!sending) setAttachments(current => current.filter(item => item.id !== attachment.id))
                    }}
                    disabled={sending}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-gray-300 hover:text-red-300"
                  >
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 sm:gap-4">
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                accept="image/png,image/jpeg,image/webp,.md,.txt,.json,.yaml,.yml,.csv,.log,.zip"
                onChange={onBrowseAttachment}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={sending}
                aria-label={uploading ? t('terminal.attaching') : t('terminal.attachFile')}
                className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg text-sm text-gray-300 hover:text-white disabled:opacity-50"
              >
                <Paperclip size={16} />
                <span className="hidden sm:inline">{uploading ? t('terminal.attaching') : t('terminal.attachFile')}</span>
              </button>
              {!draft && !attachments.length && !sending && !uploading && (
                <button type="button" aria-label={t('start.insert')}
                  onClick={() => {
                    setDraft(t('start.prompt'))
                    composerRef.current?.focus()
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg text-xs font-semibold text-emerald-300 hover:text-emerald-100 sm:text-sm">
                  <Lightbulb size={15} aria-hidden="true" className="hidden min-[380px]:block"/>
                  <span className="sm:hidden">{t('start.short')}</span>
                  <span className="hidden sm:inline">{t('start.insert')}</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-3">
              <span className="hidden text-xs text-gray-400 lg:inline">{t('terminal.keyboardHint')}</span>
              <button
                type="button"
                onClick={() => void submitWorkflowInput()}
                disabled={sending || uploading || !draft.trim()}
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-400 px-3 py-2 text-sm font-semibold text-gray-950 hover:bg-emerald-300 disabled:opacity-50 sm:px-4"
              >
                <Send size={14} /> {sending ? t('common.sending') : t('terminal.sendTask')}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-gray-700 bg-gray-900 px-3 py-1 sm:px-4">
          <span className="text-xs text-gray-300">{t('terminal.rawHint')}</span>
          <button type="button" onClick={() => setRawTerminalOpen(false)} className="min-h-11 text-sm font-semibold text-emerald-300 hover:text-emerald-200">
            {t('terminal.returnComposer')}
          </button>
        </div>
      )}
      <ConfirmModal open={discard} title={t('terminal.discardTitle')} message={t('terminal.discardHint')}
        confirmLabel={t('terminal.discard')} cancelLabel={t('terminal.keepEditing')}
        onConfirm={onClose} onCancel={() => setDiscard(false)} />
      {inboxOpen && <InboxPanel {...(inbox || { terminalId })} onClose={() => setInboxOpen(false)} />}
      {outputOpen && <OutputViewer terminalId={terminalId} onClose={() => setOutputOpen(false)} />}
    </div>
  )
}
