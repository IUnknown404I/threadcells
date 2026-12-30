import { ChoiceField } from './ChoiceField'
import { useCallback, useState, useEffect, useLayoutEffect, useRef } from 'react'
import { api, type AgentSummary, CaoApiError, DelegationResult, InboxMessage, isScopeUnavailable } from '../api'
import { useStore } from '../store'
import { ArrowDown, Copy, X, Send, Mail, Loader2, Maximize2, Minimize2 } from 'lucide-react'
import { ConfirmModal } from './ConfirmModal'
import { useDialogFocus } from './useDialogFocus'
import { ModalLoadingBody } from './ModalLoadingBody'
import { useI18n, type AppLocale, type TranslationKey } from '../i18n'

export type InboxTarget = {
  terminalId: string
  expectedSessionId?: string
  readOnly?: boolean
  inactive?: boolean
}

// Keep the session that was selected when opening the draft. A refresh must
// never redirect an existing message to a terminal in another session.
export function inboxTarget(agent: AgentSummary): InboxTarget {
  const retired = agent.workspace_state === 'retired' || agent.workspace_state === 'retiring'
  const inactive = Boolean(agent.lifecycle && agent.lifecycle !== 'running')
  return {
    terminalId: agent.id,
    expectedSessionId: agent.session_id?.startsWith('legacy:') ? undefined : agent.session_id,
    readOnly: retired || inactive,
    inactive: inactive && !retired,
  }
}

interface InboxPanelProps extends InboxTarget {
  onClose: () => void
  initialDraft?: string
}

type StatusFilter = 'all' | 'pending' | 'delivered' | 'failed' | 'superseded'

const STATUS_FILTERS: { key: StatusFilter; labelKey: TranslationKey }[] = [
  { key: 'all', labelKey: 'inbox.all' },
  { key: 'pending', labelKey: 'inbox.pending' },
  { key: 'delivered', labelKey: 'inbox.delivered' },
  { key: 'failed', labelKey: 'inbox.failed' },
  { key: 'superseded', labelKey: 'inbox.superseded' },
]

const OWNER_MESSAGE_PREVIEW_LENGTH = 1028

export function OwnerMessageBody({ message }: { message: string }) {
  const { t } = useI18n()
  const [expanded, setExpanded] = useState(false)
  const characters = Array.from(message)
  if (characters.length <= OWNER_MESSAGE_PREVIEW_LENGTH) return <p className="text-sm text-gray-200 whitespace-pre-wrap break-words">{message}</p>
  return <div className="text-sm text-gray-200 whitespace-pre-wrap break-words">{expanded ? message : characters.slice(0, OWNER_MESSAGE_PREVIEW_LENGTH).join('')}<button type="button" onClick={() => setExpanded(value => !value)} className="ml-1 text-sky-300 hover:text-sky-100">{expanded ? t('inbox.showLess') : t('inbox.showMore')}</button></div>
}

function formatRelativeTime(dateStr: string | null, locale: AppLocale): string {
  if (!dateStr) return ''
  const now = Date.now()
  const then = new Date(dateStr).getTime()
  const diffSec = Math.floor((now - then) / 1000)
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'narrow' })
  if (diffSec < 0) return formatter.format(0, 'second')
  if (diffSec < 60) return formatter.format(-diffSec, 'second')
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return formatter.format(-diffMin, 'minute')
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return formatter.format(-diffHr, 'hour')
  const diffDay = Math.floor(diffHr / 24)
  return formatter.format(-diffDay, 'day')
}

function MessageStatusBadge({ status }: { status: InboxMessage['status'] }) {
  const { t } = useI18n()
  const config = {
    delivered: { bg: 'bg-emerald-400/10', text: 'text-emerald-400', labelKey: 'inbox.delivered' as TranslationKey },
    pending: { bg: 'bg-amber-400/10', text: 'text-amber-400', labelKey: 'inbox.pending' as TranslationKey },
    failed: { bg: 'bg-red-400/10', text: 'text-red-400', labelKey: 'inbox.failed' as TranslationKey },
    superseded: { bg: 'bg-violet-400/10', text: 'text-violet-300', labelKey: 'inbox.superseded' as TranslationKey },
  }
  const c = config[status] || config.pending
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${c.bg} ${c.text}`}>
      {t(c.labelKey)}
    </span>
  )
}

export function resultLifecycleLabel(status: string, delivery?: string): string {
  if (status === 'awaiting' && delivery?.includes('awaiting_result')) return 'Waiting for result'
  if (status === 'awaiting') return 'Waiting for result'
  if (status === 'complete' && delivery?.includes('failed')) return 'Delivery failed'
  if (status === 'complete' && delivery?.includes('acknowledged')) return 'Incorporated / Acknowledged'
  if (status === 'complete' && delivery?.includes('delivered')) return 'Delivered'
  if (status === 'complete' && delivery?.includes('queued')) return 'Result ready'
  if (status === 'incomplete') return 'Incomplete'
  if (status === 'cancelled') return 'Cancelled'
  return status === 'complete' ? 'Complete' : 'Waiting for result'
}

export function resultLifecycleKey(status: string, delivery?: string): TranslationKey {
  if (status === 'awaiting') return 'inbox.waitingResult'
  if (status === 'complete' && delivery?.includes('failed')) return 'inbox.deliveryFailed'
  if (status === 'complete' && delivery?.includes('acknowledged')) return 'inbox.acknowledged'
  if (status === 'complete' && delivery?.includes('delivered')) return 'inbox.delivered'
  if (status === 'complete' && delivery?.includes('queued')) return 'inbox.resultReady'
  if (status === 'incomplete') return 'inbox.incomplete'
  if (status === 'cancelled') return 'inbox.cancelled'
  return status === 'complete' ? 'inbox.complete' : 'inbox.waitingResult'
}

export function reviewAuthorityKey(result: DelegationResult): TranslationKey | null {
  if (!result.review) return null
  if (result.review.authority_state === 'current') return 'inbox.reviewCurrent'
  if (result.review.authority_state === 'historical') return 'inbox.reviewHistorical'
  if (result.review.authority_state === 'stale_revision') return 'inbox.reviewStaleRevision'
  return 'inbox.reviewUnbound'
}

export function InboxPanel(props: InboxPanelProps) {
  // Drafts and outstanding responses belong only to this recipient.
  return <Conversation key={JSON.stringify([props.terminalId, props.expectedSessionId])} {...props}/>
}

function Conversation({ terminalId, onClose, readOnly = false, inactive, initialDraft = '', expectedSessionId }: InboxPanelProps) {
  const { locale, t } = useI18n()
  const showSnackbar = useStore(state => state.showSnackbar)
  const [messages, setMessages] = useState<InboxMessage[]>([])
  const [resultHistory, setResultHistory] = useState<DelegationResult[]>([])
  const [messagesFailed, setMessagesFailed] = useState(false)
  const [resultsFailed, setResultsFailed] = useState(false)
  const [hasNewMessages, setHasNewMessages] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const sendingRef = useRef(false)
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<StatusFilter>('all')
  const [draft, setDraft] = useState(initialDraft)
  const [forwarding, setForwarding] = useState(Boolean(initialDraft))
  const [unavailable, setUnavailable] = useState(false)
  const [sending, setSending] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [expandedResults, setExpandedResults] = useState<Record<string, boolean>>({})
  // The list includes the current delivery and review state. Use individual
  // reads only for older results outside its window.
  const [olderResults, setOlderResults] = useState<Record<string, DelegationResult>>({})
  const resultCache: Record<string, DelegationResult> = {
    ...olderResults,
    ...Object.fromEntries(resultHistory.map(result => [result.id, result])),
  }
  const [resultLoading, setResultLoading] = useState<Record<string, boolean>>({})
  const [resultErrors, setResultErrors] = useState<Record<string, boolean>>({})
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const messagesRef = useRef<HTMLDivElement>(null)
  const scrollPositionRef = useRef<number | null>(null)
  const pinnedToBottomRef = useRef(true)
  const scrollToLatestRef = useRef(false)
  const fetchInFlightRef = useRef<number | null>(null)
  const fetchGenerationRef = useRef(0)
  const fetchControllerRef = useRef<AbortController | null>(null)
  const initialScrollRef = useRef(true)
  const messageIdsRef = useRef('')

  const [discarding, setDiscarding] = useState(false)
  const dismiss = () => {
    if (sendingRef.current) return
    if (draft.trim()) setDiscarding(true)
    else onClose()
  }
  const [touch] = useState(() => window.matchMedia?.('(pointer: coarse)')?.matches)
  useDialogFocus(dialogRef, readOnly || touch ? closeRef : inputRef, true, () => {
    if (fullscreen) toggleFullscreen()
    else dismiss()
  })

  const fetchMessages = useCallback(async (supersede = false) => {
    if (fetchInFlightRef.current !== null && !supersede) return
    if (supersede) fetchControllerRef.current?.abort()
    const generation = ++fetchGenerationRef.current
    const controller = new AbortController()
    fetchControllerRef.current = controller
    fetchInFlightRef.current = generation
    try {
      const status = filter === 'all' ? undefined : filter
      const [messagesResponse, resultsResponse] = await Promise.allSettled([
        api.getInboxMessages(terminalId, 50, status, controller.signal),
        api.listDelegationResults({ terminalId }, controller.signal),
      ])
      if (generation !== fetchGenerationRef.current || controller.signal.aborted) return
      if ([messagesResponse, resultsResponse].some(response =>
        response.status === 'rejected' && isScopeUnavailable(response.reason))) {
        setMessages([])
        setResultHistory([])
        setOlderResults({})
        setExpandedResults({})
        setHasNewMessages(false)
        setMessagesFailed(true)
        return
      }
      setResultsFailed(resultsResponse.status === 'rejected')
      if (resultsResponse.status === 'fulfilled') setResultHistory(resultsResponse.value)
      setMessagesFailed(messagesResponse.status === 'rejected')
      if (messagesResponse.status === 'fulfilled') {
        const data = messagesResponse.value
        const ids = data.map(message => message.id).join(',')
        const newMessages = ids !== messageIdsRef.current
        messageIdsRef.current = ids
        setMessages(previous => JSON.stringify(previous) === JSON.stringify(data) ? previous : data)
        if (newMessages && pinnedToBottomRef.current) scrollToLatestRef.current = true
        else if (newMessages && data.length) setHasNewMessages(true)
      }
    } finally {
      if (generation === fetchGenerationRef.current) {
        fetchInFlightRef.current = null
        fetchControllerRef.current = null
        setLoading(false)
      }
    }
  }, [filter, terminalId])

  const toggleFullscreen = () => {
    scrollPositionRef.current = messagesRef.current?.scrollTop ?? null
    setFullscreen(value => !value)
  }

  useEffect(() => {
    fetchGenerationRef.current += 1
    fetchControllerRef.current?.abort()
    fetchControllerRef.current = null
    fetchInFlightRef.current = null
    setLoading(true)
    setMessagesFailed(false)
    setResultsFailed(false)
    setHasNewMessages(false)
    setMessages([])
    setResultHistory([])
    setOlderResults({})
    setExpandedResults({})
    messageIdsRef.current = ''
    initialScrollRef.current = true
    pinnedToBottomRef.current = true
    scrollToLatestRef.current = false
    void fetchMessages(true)
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') void fetchMessages()
    }, 5000)
    return () => {
      fetchGenerationRef.current += 1
      fetchControllerRef.current?.abort()
      fetchControllerRef.current = null
      fetchInFlightRef.current = null
      clearInterval(interval)
    }
  }, [fetchMessages])

  useLayoutEffect(() => {
    if (!initialScrollRef.current || loading || !messagesRef.current) return
    initialScrollRef.current = false
    messagesRef.current.scrollTop = messagesRef.current.scrollHeight
  }, [loading])

  useLayoutEffect(() => {
    if (!scrollToLatestRef.current || !messagesRef.current) return
    messagesRef.current.scrollTop = messagesRef.current.scrollHeight
    scrollToLatestRef.current = false
  }, [messages])

  useLayoutEffect(() => {
    if (scrollPositionRef.current !== null && messagesRef.current) {
      messagesRef.current.scrollTop = scrollPositionRef.current
      scrollPositionRef.current = null
    }
  }, [fullscreen])

  const handleSend = async () => {
    if (readOnly || unavailable || sendingRef.current || !draft.trim()) return
    sendingRef.current = true
    setSending(true)
    try {
      const sent = expectedSessionId
        ? await api.sendInboxMessage(terminalId, 'ui', draft.trim(), expectedSessionId)
        : await api.sendInboxMessage(terminalId, 'ui', draft.trim())
      if (!sent.success) throw new Error(t('inbox.sendFailed'))
      if (!dialogRef.current) return
      setForwarding(false)
      setDraft(current => current === draft ? '' : current)
      showSnackbar({ type: 'success', message: t('inbox.sent') })
      pinnedToBottomRef.current = true
      setHasNewMessages(false)
      if (filter !== 'all') setFilter('all')
      else void fetchMessages(true)
    } catch (error) {
      if (error instanceof CaoApiError && error.reasonCode === 'INBOX_RECIPIENT_CHANGED') {
        setUnavailable(true)
        return
      }
      showSnackbar({ type: 'error', message: error instanceof Error ? error.message : t('inbox.sendFailed') })
    } finally {
      setSending(false)
      sendingRef.current = false
    }
  }

  const copyResult = async (id: string) => {
    try {
      const result = await api.getDelegationResult(id)
      await navigator.clipboard.writeText(JSON.stringify(result, null, 2))
      showSnackbar({ type: 'success', message: t('common.copied') })
    } catch {
      showSnackbar({ type: 'error', message: t('interactions.copyFailed') })
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!e.nativeEvent.isComposing && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      handleSend()
    }
  }

  const isReceiver = (msg: InboxMessage) => msg.receiver_id === terminalId
  const toggleResult = async (id: string) => {
    if (expandedResults[id]) { setExpandedResults(current => ({ ...current, [id]: false })); return }
    setExpandedResults(current => ({ ...current, [id]: true }))
    if (resultHistory.some(result => result.id === id) || resultLoading[id]) return
    setOlderResults(current => {
      const next = { ...current }
      delete next[id]
      return next
    })
    setResultErrors(current => ({ ...current, [id]: false }))
    setResultLoading(current => ({ ...current, [id]: true }))
    try {
      const result = await api.getDelegationResult(id)
      setOlderResults(current => ({ ...current, [id]: result }))
    }
    catch { setResultErrors(current => ({ ...current, [id]: true })) }
    finally { setResultLoading(current => ({ ...current, [id]: false })) }
  }

  return (
    <div className={`fixed inset-0 z-[60] flex items-center justify-center ${fullscreen ? 'p-0' : 'p-3 sm:p-4'}`}>
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={dismiss} />

      {/* Modal */}
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={t('inbox.dialog')} className={`inbox-panel bg-gray-900 border border-gray-700/50 shadow-2xl w-full min-h-0 overflow-hidden flex flex-col ${fullscreen ? 'fixed inset-0 h-[100dvh] w-screen max-w-none rounded-none border-0' : 'relative h-[calc(100dvh-1.5rem)] sm:h-[80dvh] max-w-[800px] rounded-xl sm:rounded-2xl'}`}>
        {/* Header */}
        <div className="inbox-heading flex items-center justify-between gap-3 px-4 sm:px-5 py-3 sm:py-4 border-b border-gray-700/50 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-900/50 flex items-center justify-center">
              <Mail size={16} className="text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white">{t('inbox.title')}</h2>
              <p className="truncate text-xs text-gray-400" data-tip={terminalId}>{terminalId}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button onClick={toggleFullscreen} className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-gray-800 hover:text-white" data-tip={fullscreen ? t('common.exitFullscreen') : t('common.fullscreen')} aria-label={fullscreen ? t('common.exitFullscreen') : t('common.fullscreen')} aria-pressed={fullscreen}>
              {fullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
            </button>
            <button
              ref={closeRef} disabled={sending} onClick={dismiss} aria-label={t('common.close')}
              className="min-w-11 min-h-11 inline-flex items-center justify-center text-gray-500 hover:text-white transition-colors rounded-lg hover:bg-gray-800"
              data-tip={t('common.close')}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="inbox-filters px-4 sm:px-5 py-2 border-b border-gray-700/30 shrink-0">
          <ChoiceField label={t('inbox.statusFilter')} className="w-full sm:hidden" value={filter}
            disabled={sending} onChange={value => setFilter(value as StatusFilter)}
            options={STATUS_FILTERS.map(f => ({ value: f.key, label: t(f.labelKey) }))} />
          <div className="hidden flex-wrap gap-2 sm:flex">
            {STATUS_FILTERS.map(f => (
              <button
                key={f.key} disabled={sending} aria-pressed={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={`shrink-0 min-h-10 px-3 py-1.5 text-xs font-medium rounded-full whitespace-nowrap transition-colors ${
                  filter === f.key
                    ? 'bg-emerald-600 text-white'
                    : 'bg-gray-800 text-gray-400 hover:text-white hover:bg-gray-700'
                }`}
              >
                {t(f.labelKey)}
              </button>
            ))}
          </div>
        </div>

        {(messagesFailed || resultsFailed) && <div role="alert" className="flex items-center gap-3 bg-amber-950/30 px-4 text-xs text-amber-200">
          <span>{t(messagesFailed ? 'inbox.refreshFailed' : 'inbox.resultsFailed')}</span>
          <button className="ml-auto min-h-11 font-semibold" onClick={() => void fetchMessages(true)}>{t('common.retry')}</button>
        </div>}
        {resultHistory.length > 0 && (
          <div className="inbox-results px-5 py-2 border-b border-gray-700/30 shrink-0">
            <p className="text-[10px] uppercase tracking-wide text-gray-500 mb-1">{t('inbox.resultHistory')}</p>
            <div className="flex min-w-0 gap-2 overflow-x-auto">
              {resultHistory.slice(0, 6).map(result => (
                <button
                  key={result.id}
                  onClick={() => void copyResult(result.id)}
                  className="inline-flex min-h-11 max-w-full shrink-0 items-center gap-2 rounded-lg border border-sky-800/60 bg-sky-950/20 px-2 py-1 text-left text-xs text-sky-300 hover:text-sky-100"
                  aria-label={`${t('inbox.copyResult')} · ${t(resultLifecycleKey(result.status, result.delivery_status))} · ${result.id.slice(0, 8)}`}
                  data-tip={t('inbox.copyResult')}
                >
                  <span className="inline-flex shrink-0 items-center gap-1 border-r border-sky-800/70 pr-2 font-semibold"><Copy size={14}/>{t('inbox.resultFormat')}</span>
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {t(resultLifecycleKey(result.status, result.delivery_status))} · {result.id.slice(0, 8)}
                    {reviewAuthorityKey(result) && <> · {t(reviewAuthorityKey(result)!)}{result.review?.revision ? ` ${result.review.revision.slice(0, 8)}` : ''}</>}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Messages */}
        <div ref={messagesRef} data-testid="inbox-message-list" role="region" tabIndex={0} aria-label={t('inbox.title')} onScroll={() => { const node = messagesRef.current; if (node) pinnedToBottomRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 24; if (pinnedToBottomRef.current) setHasNewMessages(false) }} className={`flex-1 overflow-y-auto px-4 sm:px-5 py-4 min-h-0 overscroll-contain ${loading && messages.length === 0 ? 'flex' : 'space-y-3'}`}>
          {loading && messages.length === 0 ? (
            <ModalLoadingBody label={t('inbox.loading')} />
          ) : messagesFailed && !messages.length ? null : messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-gray-500">
              <Mail size={32} className="mb-3 opacity-40" />
              <p className="text-sm">{t(readOnly ? 'inbox.noneSaved' : 'inbox.empty')}</p>
              {!readOnly && <p className="text-xs text-gray-600 mt-1">{t('inbox.emptyHelp')}</p>}
            </div>
          ) : (
            messages.map(msg => {
              const incoming = msg.sender_id !== 'ui' && isReceiver(msg)
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${incoming ? 'items-start' : 'items-end'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-3.5 py-2.5 ${
                      incoming
                        ? 'bg-gray-800 border border-gray-700/40'
                        : 'bg-emerald-900/30 border border-emerald-700/30'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="max-w-full break-all font-mono text-xs text-gray-400">
                        {msg.sender_id === 'ui' ? t('inbox.you') : incoming ? msg.sender_id : msg.receiver_id}
                      </span>
                      <MessageStatusBadge status={msg.status} />
                      {msg.result_id && <span className="text-[10px] text-sky-400">{t('inbox.result')}</span>}
                      {msg.callback_reconciled_at && <span className="text-[10px] text-violet-300">{t('inbox.callbackReconciled')}</span>}
                    </div>
                    {msg.result_id ? (
                      <button
                        onClick={() => void toggleResult(msg.result_id!)}
                        className="inline-flex min-h-11 items-center rounded-lg text-left text-sm font-semibold text-sky-300 underline underline-offset-4 hover:text-sky-200"
                        aria-expanded={Boolean(expandedResults[msg.result_id])}
                      >
                        {expandedResults[msg.result_id] ? t('inbox.hideText') : t('inbox.openResult', { id: msg.result_id.slice(0, 8) })}
                      </button>
                    ) : <OwnerMessageBody message={msg.message} />}
                    {msg.result_id && expandedResults[msg.result_id] && (
                      <div className="mt-3 border-t border-sky-800/40 pt-3 text-sm text-gray-200">
                        {!resultCache[msg.result_id] && resultLoading[msg.result_id] && <p className="text-xs text-gray-400">{t('inbox.loadingResult')}</p>}
                        {!resultCache[msg.result_id] && resultErrors[msg.result_id] && <p className="text-xs text-red-300">{t('inbox.resultLoadFailed')}</p>}
                        {resultCache[msg.result_id] && <>
                          <p className="mb-2 text-[10px] font-mono text-sky-300">{resultCache[msg.result_id].id} · {t(resultLifecycleKey(resultCache[msg.result_id].status, resultCache[msg.result_id].delivery_status))}</p>
                          {reviewAuthorityKey(resultCache[msg.result_id]) && <p className="mb-2 text-[10px] text-violet-300">{t(reviewAuthorityKey(resultCache[msg.result_id])!)}{resultCache[msg.result_id].review?.revision ? ` · ${resultCache[msg.result_id].review!.revision!.slice(0, 12)}` : ''}{resultCache[msg.result_id].attempt_id ? ` · ${t('inbox.reviewAttempt')} ${resultCache[msg.result_id].attempt_id!.slice(0, 8)}` : ''}</p>}
                          {resultCache[msg.result_id].document?.summary && <p className="mb-2 font-medium">{resultCache[msg.result_id].document?.summary}</p>}
                          <div className="whitespace-pre-wrap break-words text-gray-300">{resultCache[msg.result_id].document?.body_markdown || t('inbox.noResultBody')}</div>
                        </>}
                      </div>
                    )}
                    {msg.created_at && (
                      <p className="text-xs text-gray-400 mt-1">{formatRelativeTime(msg.created_at, locale)}</p>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>

        {hasNewMessages && <button className="inline-flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-emerald-300" onClick={() => {
          if (messagesRef.current) messagesRef.current.scrollTop = messagesRef.current.scrollHeight
          setHasNewMessages(false)
          pinnedToBottomRef.current = true
        }}><ArrowDown size={15}/>{t('inbox.newMessages')}</button>}
        {/* Send Form */}
        <div className="inbox-composer max-h-[55dvh] overflow-y-auto px-4 sm:px-5 py-2 sm:py-4 border-t border-gray-700/50 shrink-0">
          {readOnly ? (
            <p className="rounded-lg border border-gray-700 bg-gray-800/60 p-3 text-xs text-gray-300">
              {t(inactive ? 'inbox.inactive' : 'agents.workspaceRetiredHelp')}
            </p>
          ) : (
          <div className="flex flex-col gap-2">
            <p className="text-xs text-gray-400">{t('inbox.to')} <strong className="break-all text-gray-100">{terminalId}</strong></p>
            {unavailable ? <div role="alert" className="text-sm text-amber-200">{t('forward.missing')}</div>
              : forwarding && <div className="text-xs leading-relaxed text-emerald-200">{t('forward.hint')}</div>}
            <textarea
              ref={inputRef}
              aria-label={t('inbox.draft')}
              value={draft}
              onChange={e => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t('inbox.placeholder')}
              className="min-h-12 max-h-[25dvh] w-full resize-none sm:min-h-20 bg-gray-800 border border-gray-700 text-gray-200 text-sm rounded-lg px-3 py-2.5 focus:border-emerald-500 focus:outline-none placeholder-gray-600"
            />
            <div className="flex items-center justify-end gap-3 sm:justify-between">
              <span className="hidden text-xs text-gray-400 sm:inline">{t('inbox.keyboardHint')}</span>
              <button
                onClick={handleSend}
                disabled={unavailable || !draft.trim() || sending}
                className="min-h-11 justify-center flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-medium px-4 py-2.5 rounded-lg transition-colors"
              >
                {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                {t('inbox.send')}
              </button>
            </div>
          </div>
          )}
        </div>
      </div>
      <ConfirmModal open={discarding} title={t('inbox.discardTitle')} message={t('inbox.discardHelp')}
        confirmLabel={t('inbox.discard')} cancelLabel={t('inbox.keepWriting')}
        onCancel={() => setDiscarding(false)} onConfirm={onClose} />
    </div>
  )
}
