import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, ArrowRight, ChevronDown, ChevronUp, CircleCheck, Copy, History as HistoryIcon, Search, ListTodo, Loader2, RefreshCw, X } from 'lucide-react'
import { api, type DelegationResult, type InteractionItem, type InteractionMode } from '../api'
import { useI18n, type TranslationKey } from '../i18n'
import { useDebouncedSearch } from '../uiReadModels'
import { useInteractionFeed } from './useInteractionFeed'
import { useDialogFocus } from './useDialogFocus'
import { sessionDisplayName } from '../sessionDisplayName'
import { formatAbsoluteTimestamp, useTimeZone } from '../timeZone'

type InteractionHistoryDrawerProps = {
  sessionId: string
  sessionName: string
  terminalId?: string
  initialMode?: InteractionMode
  onClose: () => void
}

const TYPE_KEYS: Record<InteractionItem['interaction_type'], TranslationKey> = {
  workflow_turn: 'interactions.type.workflowTurn',
  workflow: 'interactions.type.workflow',
  effect: 'interactions.type.effect',
  delegation: 'interactions.type.delegation',
  inbox: 'interactions.type.inbox',
  recovery: 'interactions.type.recovery',
  runtime_authority: 'interactions.type.runtimeAuthority',
}

const SOURCE_KEYS: Record<string, TranslationKey> = {
  operator: 'interactions.source.operator',
  inbox: 'interactions.source.inbox',
  agent: 'interactions.source.agent',
  child_result: 'interactions.source.childResult',
  recovery: 'interactions.source.recovery',
  system: 'interactions.source.system',
}

const WAIT_KEYS: Record<string, TranslationKey> = {
  current_provider_turn: 'interactions.wait.providerTurn',
  provider_capacity: 'interactions.wait.providerCapacity',
  reconnect: 'interactions.wait.reconnect',
  recovery: 'interactions.wait.reconnect',
  child_result: 'interactions.wait.childResult',
  owner_gate: 'interactions.wait.ownerGate',
  delivery: 'interactions.wait.delivery',
  acknowledgement: 'interactions.wait.acknowledgement',
  writer_recovery_authority: 'interactions.wait.writerRecovery',
  resource_health: 'interactions.wait.resourceHealth',
  admission: 'interactions.wait.admission',
  claimed_effect: 'interactions.wait.claimedEffect',
  indeterminate_effect: 'interactions.wait.indeterminateEffect',
  workflow_continuation: 'interactions.wait.workflowContinuation',
}

const DISPOSITION_KEYS: Record<string, TranslationKey> = {
  processed: 'interactions.disposition.processed',
  completed: 'interactions.disposition.completed',
  delivered: 'interactions.disposition.delivered',
  acknowledged: 'interactions.disposition.acknowledged',
  failed: 'interactions.disposition.failed',
  cancelled: 'interactions.disposition.cancelled',
  superseded: 'interactions.disposition.superseded',
  rejected: 'interactions.disposition.rejected',
  wait_slice_expired: 'interactions.disposition.waitSliceExpired',
  wait_retryable: 'interactions.disposition.waitRetryable',
  operator_retired_unknown_outcome: 'interactions.disposition.operatorRetiredUnknown',
}

const STATE_KEYS: Record<string, TranslationKey> = {
  awaiting: 'inbox.waitingResult',
  queued: 'interactions.state.queued',
  claimed: 'interactions.state.claimed',
  sent: 'interactions.state.sent',
  executing: 'interactions.state.executing',
  owner_gate: 'interactions.state.ownerGate',
  open: 'interactions.state.open',
  pending: 'interactions.state.pending',
  delivered: 'interactions.state.delivered',
  failed: 'interactions.state.failed',
  admitted: 'interactions.state.admitted',
  dispatching: 'interactions.state.dispatching',
  fenced: 'interactions.state.fenced',
  assignment_created: 'interactions.state.assignmentCreated',
  prompt_delivery_scheduled: 'interactions.state.promptDeliveryScheduled',
  prompt_delivery_acknowledged: 'interactions.state.promptDeliveryAcknowledged',
  provider_admitted: 'interactions.state.providerAdmitted',
  provider_running: 'interactions.state.providerRunning',
  waiting_for_result: 'interactions.state.waitingForResult',
  recovery_scheduled: 'interactions.state.recoveryScheduled',
  fence_pending: 'interactions.state.fencePending',
  fence_claimed: 'interactions.state.fenceClaimed',
  recovery_required: 'interactions.state.recoveryRequired',
  awaiting_result: 'interactions.state.awaitingResult',
  handoff_awaiting_result: 'interactions.state.awaitingResult',
  handoff_recovery_awaiting_result: 'interactions.state.recoveryRequired',
  result_queued: 'interactions.state.resultQueued',
  handoff_result_queued: 'interactions.state.resultQueued',
  result_delivered: 'interactions.state.resultDelivered',
  handoff_result_delivered: 'interactions.state.resultDelivered',
  result_failed: 'interactions.state.deliveryFailed',
  handoff_result_failed: 'interactions.state.deliveryFailed',
  handoff_direct_result_claimed: 'interactions.state.resultClaimed',
  complete: 'interactions.state.complete',
  incomplete: 'interactions.state.incomplete',
  cancelled: 'interactions.state.cancelled',
  superseded: 'interactions.state.superseded',
  terminal: 'interactions.state.terminal',
  result_acknowledged: 'interactions.state.resultAcknowledged',
  handoff_result_acknowledged: 'interactions.state.resultAcknowledged',
  result_superseded: 'interactions.state.superseded',
  operator_retired_indeterminate: 'interactions.state.operatorRetiredIndeterminate',
}

const TASK_KEYS: Record<string, TranslationKey> = {
  external_input: 'interactions.task.externalInput',
  inbox_message: 'interactions.task.inboxMessage',
  message: 'interactions.task.message',
  delegation_result_notice: 'interactions.task.resultNotice',
  assigned_result: 'interactions.task.assignedResult',
  handoff_result: 'interactions.task.handoffResult',
  handoff_recovery: 'interactions.task.handoffRecovery',
  handoff_recovery_continuation: 'interactions.task.handoffRecovery',
  execution_resume: 'interactions.task.executionResume',
  open_final: 'interactions.task.workflowContinuation',
  workflow: 'interactions.task.workflow',
  assign: 'interactions.task.assign',
  handoff: 'interactions.task.handoff',
  await_handoff: 'interactions.task.awaitHandoff',
  recovery_takeover: 'interactions.task.recoveryTakeover',
  runtime_recovery: 'interactions.task.runtimeRecovery',
  provider_execution: 'interactions.task.providerExecution',
  writer_authority: 'interactions.task.writerAuthority',
}

function translatedValue(value: string | null, keys: Record<string, TranslationKey>, t: (key: TranslationKey) => string) {
  if (!value) return null
  return keys[value] ? t(keys[value]) : value.replace(/_/g, ' ')
}

function itemTone(item: InteractionItem) {
  const state = item.final_disposition || item.queue.state || ''
  if (state.includes('failed') || state === 'cancelled') return 'border-red-800/60 bg-red-950/10'
  if (state === 'owner_gate' || state === 'operator_retired_unknown_outcome' || item.queue.wait_reason === 'owner_gate') return 'border-amber-700/60 bg-amber-950/10'
  if (state === 'processed' || state === 'acknowledged' || state === 'completed') return 'border-emerald-800/50 bg-emerald-950/10'
  if (state === 'superseded') return 'border-violet-800/50 bg-violet-950/10'
  return 'border-gray-700/60 bg-gray-900/70'
}

function statusTone(item: InteractionItem) {
  const state = item.final_disposition || item.queue.state || ''
  if (state.includes('failed') || state === 'cancelled') return 'bg-red-400/10 text-red-300'
  if (state === 'owner_gate' || state === 'operator_retired_unknown_outcome') return 'bg-amber-400/10 text-amber-300'
  if (state === 'processed' || state === 'acknowledged' || state === 'completed') return 'bg-emerald-400/10 text-emerald-300'
  if (state === 'superseded') return 'bg-violet-400/10 text-violet-300'
  return 'bg-sky-400/10 text-sky-300'
}

function InteractionCard({
  item,
  expanded,
  result,
  resultLoading,
  resultError,
  onToggle,
}: {
  item: InteractionItem
  expanded: boolean
  result?: DelegationResult
  resultLoading: boolean
  resultError: boolean
  onToggle: () => void
}) {
  const { locale, t } = useI18n()
  const { timeZone } = useTimeZone()
  const [copyState, setCopyState] = useState<'ready' | 'copied' | 'failed'>('ready')
  const complete = item.result.available && item.result.status === 'complete'
  const state = item.current
    ? translatedValue(item.queue.state, STATE_KEYS, t)
    : translatedValue(item.final_disposition, DISPOSITION_KEYS, t)
      || translatedValue(item.queue.state, STATE_KEYS, t)
  const source = translatedValue(item.source.kind, SOURCE_KEYS, t)
  const wait = translatedValue(item.queue.wait_reason, WAIT_KEYS, t)
  const attempt = item.attempt || {
    state: null,
    reason_code: null,
    delivery_attempt_count: 0,
    recovery_attempt_count: 0,
    next_retry_at: null,
    deadline_at: null,
    prompt_delivery_acknowledged: false,
    provider_admitted: false,
  }
  const hasDetails = Boolean(
    item.input_preview || item.workflow.id || item.result.id || item.delivery.status || attempt.state || item.diagnostics.durable_id,
  )
  const resultState = translatedValue(item.result.status, STATE_KEYS, t) || item.result.status
  const deliveryState = translatedValue(item.delivery.status, STATE_KEYS, t) || item.delivery.status

  return <article data-testid={`interaction-${item.id}`} className={`rounded-2xl border p-4 [overflow-wrap:anywhere] sm:p-5 ${itemTone(item)}`}>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-gray-100">{t(TYPE_KEYS[item.interaction_type])}</span>
          <span className="max-w-full text-xs text-gray-400">{item.task_type === 'external_input' && item.source.kind === 'agent' ? t('interactions.type.delegation') : translatedValue(item.task_type, TASK_KEYS, t)}</span>
        </div>
        <p className="mt-1 text-[11px] text-gray-500">{formatAbsoluteTimestamp(item.created_at, locale, timeZone)}</p>
      </div>
      {state && <span className={`max-w-full rounded-full px-2.5 py-1 text-xs font-medium ${statusTone(item)}`}>{state}</span>}
    </div>

    {item.input_preview && <p className={`mt-3 whitespace-pre-wrap text-sm leading-relaxed text-gray-100 ${expanded ? '' : 'line-clamp-2'}`}>{item.input_preview}</p>}
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-gray-300">
        <span className="sr-only">{t('common.source')}</span>
        <span>{source}{item.source.terminal_id && item.source.terminal_id !== 'ui' ? ` · ${item.source.terminal_id}` : ''}</span>
        {item.source.target_terminal_id && <>
          <ArrowRight size={14} aria-hidden="true" className="text-emerald-400"/>
          <span className="sr-only">{t('interactions.to')}</span>
          <span>{item.source.target_terminal_id}</span>
        </>}
      </div>
      {wait && <div className="min-w-0"><span className="text-gray-500">{t('interactions.waitingFor')}</span><p className="mt-0.5 text-amber-200">{wait}</p></div>}
      {item.queue.admission_pending && <div><span className="text-gray-500">{t('interactions.admission')}</span><p className="mt-0.5 text-sky-200">{t('interactions.pending')}</p></div>}
      {item.delivery.pending && <div><span className="text-gray-500">{t('interactions.delivery')}</span><p className="mt-0.5 text-sky-200">{deliveryState || t('interactions.pending')}</p></div>}
    </div>
    {item.result.id ? <p className={`mt-3 flex items-start gap-1.5 text-sm ${complete ? 'text-emerald-200' : 'text-gray-300'}`}>{complete && <CircleCheck size={15} className="mt-0.5 shrink-0"/>}<span><span className="text-gray-500">{t('interactions.canonicalResult')} · </span>{item.result.summary || resultState || t('common.unknown')}</span></p> : !item.current && <p className="mt-3 text-xs text-gray-500">{t('interactions.noCanonicalResult')}</p>}

    {hasDetails && <button type="button" onClick={onToggle} aria-expanded={expanded} className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg text-xs text-gray-400 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400">
      {expanded ? <ChevronUp size={14}/> : <ChevronDown size={14}/>}{t(expanded ? 'interactions.hideDetails' : 'interactions.showDetails')}
    </button>}

    {expanded && <div className="mt-3 space-y-3 border-t border-gray-700/50 pt-3 text-xs">
      {(item.workflow.id || item.workflow.status) && <div>
        <p className="mb-1 text-[10px] uppercase tracking-wide text-gray-500">{t('interactions.workflow')}</p>
        <div className="flex flex-wrap items-center gap-1.5 text-gray-300">
          <span>{translatedValue(item.workflow.status, STATE_KEYS, t) || item.workflow.status || t('common.unknown')}</span>
          {item.workflow.turn_state && <><ArrowRight size={12} className="text-gray-600"/><span>{translatedValue(item.workflow.turn_state, STATE_KEYS, t)}</span></>}
          {item.workflow.effect_state && <><ArrowRight size={12} className="text-gray-600"/><span>{item.workflow.effect_kind} · {item.workflow.effect_state}</span></>}
          {item.workflow.effect_outcome && <><ArrowRight size={12} className="text-gray-600"/><span>{translatedValue(item.workflow.effect_outcome, DISPOSITION_KEYS, t) || item.workflow.effect_outcome}</span></>}
        </div>
        {item.workflow.effect_reason_code && <p className="mt-1 text-gray-400">{item.workflow.effect_reason_code}</p>}
        {item.workflow.reason && <p className="mt-1 text-amber-200">{item.workflow.reason}</p>}
        {item.workflow.provider_outcome_code && <p className="mt-1 text-gray-400">{t('interactions.providerOutcome')} · {item.workflow.provider_outcome_code}</p>}
      </div>}
      {attempt.state && <div>
        <p className="mb-1 text-[10px] uppercase tracking-wide text-gray-500">{t('interactions.attemptLifecycle')}</p>
        <p className="text-gray-300">{translatedValue(attempt.state, STATE_KEYS, t)}</p>
        {attempt.recovery_attempt_count > 0 && <p className="mt-1 text-amber-200">{t('interactions.recoveryAttempt', { count: attempt.recovery_attempt_count })}</p>}
        {attempt.next_retry_at && <p className="mt-1 text-gray-400">{t('interactions.nextRetry')} · {formatAbsoluteTimestamp(attempt.next_retry_at, locale, timeZone)}</p>}
        {attempt.deadline_at && <p className="mt-1 text-gray-400">{t('interactions.deadline')} · {formatAbsoluteTimestamp(attempt.deadline_at, locale, timeZone)}</p>}
        {attempt.reason_code && <p className="mt-1 break-words font-mono text-amber-200">{attempt.reason_code}</p>}
      </div>}
      <div>
        <p className="mb-1 text-[10px] uppercase tracking-wide text-gray-500">{t('interactions.canonicalResult')}</p>
        {item.result.id ? <>
          <p className="flex items-center gap-1.5 text-gray-200">{complete && <CircleCheck size={13} className="text-emerald-400"/>}{resultState || t('common.unknown')}{item.delivery.acknowledged ? ` · ${t('interactions.disposition.acknowledged')}` : deliveryState ? ` · ${deliveryState}` : ''}</p>
          {resultLoading && <p className="mt-2 inline-flex items-center gap-1.5 text-gray-400"><Loader2 size={13} className="animate-spin"/>{t('interactions.loadingResult')}</p>}
          {resultError && <p role="alert" className="mt-2 text-red-300">{t('interactions.resultLoadFailed')}</p>}
          {result && <div className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-gray-950/70 p-4 text-sm leading-relaxed text-gray-200">{result.document?.body_markdown || t('interactions.noResultBody')}</div>}
          {result?.document?.body_markdown && <button type="button" className="flex min-h-11 items-center gap-2 font-semibold text-emerald-300" onClick={async () => {
            try {
              await navigator.clipboard.writeText(result.document!.body_markdown!)
              setCopyState('copied')
            } catch { setCopyState('failed') }
          }}><Copy size={14}/>{t(copyState === 'copied' ? 'common.copied' : 'interactions.copyBody')}</button>}
          {copyState === 'failed' && <p role="alert" className="text-amber-200">{t('interactions.copyFailed')}</p>}
        </> : <p className="text-gray-500">{t('interactions.noCanonicalResult')}</p>}
      </div>
      <details className="text-[10px] text-gray-500"><summary className="cursor-pointer select-none">{t('interactions.diagnostics')}</summary><p className="mt-1 break-all font-mono">{item.diagnostics.interaction_id}{item.diagnostics.durable_id ? ` · ${item.diagnostics.durable_id}` : ''}{item.workflow.id ? ` · workflow ${item.workflow.id}` : ''}{item.workflow.turn_id ? ` · turn ${item.workflow.turn_id}` : ''}</p></details>
    </div>}
  </article>
}

export function InteractionHistoryDrawer({ sessionId, sessionName, terminalId, initialMode = 'current', onClose }: InteractionHistoryDrawerProps) {
  const { t } = useI18n()
  const [mode, setMode] = useState<InteractionMode>(initialMode)
  const [historyOpened, setHistoryOpened] = useState(initialMode === 'history')
  const [search, setSearch] = useState('')
  const [interactionType, setInteractionType] = useState<InteractionItem['interaction_type']>()
  const query = useDebouncedSearch(search)
  const queue = useInteractionFeed({ sessionId, terminalId, mode: 'current', enabled: true })
  const history = useInteractionFeed({ sessionId, terminalId, mode: 'history', enabled: historyOpened && !queue.unavailable, query, interactionType })
  const feed = mode === 'current' || queue.unavailable ? queue : history
  const currentTotal = queue.page?.total ?? queue.page?.items.length ?? 0
  const items = feed.page?.items ?? []
  const cursor = feed.page?.next_cursor
  const filtering = mode === 'history' && Boolean(query || interactionType)
  const searching = mode === 'history' && search.trim() !== query
  const panelRef = useRef<HTMLDivElement>(null)
  const currentTab = useRef<HTMLButtonElement>(null)
  const historyTab = useRef<HTMLButtonElement>(null)
  const selectMode = (next: InteractionMode) => {
    if (next === 'history') setHistoryOpened(true)
    setMode(next)
  }
  useEffect(() => {
    if (panelRef.current) panelRef.current.scrollTop = 0
  }, [mode, query, interactionType])
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [resultCache, setResultCache] = useState<Record<string, DelegationResult>>({})
  const [resultLoading, setResultLoading] = useState<Record<string, boolean>>({})
  const [resultErrors, setResultErrors] = useState<Record<string, boolean>>({})
  const drawerRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const resultGeneration = useRef(0)
  useEffect(() => {
    // The two tabs share a scope. A deleted session or expired access invalidates both.
    if (!queue.unavailable && !history.unavailable) return
    if (history.unavailable) queue.invalidate()
    resultGeneration.current++
    setExpanded({})
    setResultCache({})
    setResultErrors({})
    setResultLoading({})
  }, [queue.unavailable, history.unavailable, queue.invalidate])
  useDialogFocus(drawerRef, closeRef, true, onClose)

  useEffect(() => {
    const unavailable = new Set(items.filter(item => !item.result.available).map(item => item.result.id))
    if (!unavailable.size) return
    setResultCache(previous => {
      if (!Object.keys(previous).some(id => unavailable.has(id))) return previous
      return Object.fromEntries(Object.entries(previous).filter(([id]) => !unavailable.has(id)))
    })
  }, [feed.page])

  const toggleItem = async (item: InteractionItem) => {
    const next = !expanded[item.id]
    setExpanded(current => ({ ...current, [item.id]: next }))
    const resultId = item.result.id
    if (!next || !resultId || !item.result.available || resultCache[resultId] || resultLoading[resultId]) return
    const generation = resultGeneration.current
    setResultErrors(current => ({ ...current, [resultId]: false }))
    setResultLoading(current => ({ ...current, [resultId]: true }))
    try {
      const result = await api.getDelegationResult(resultId)
      if (generation === resultGeneration.current) setResultCache(current => ({ ...current, [resultId]: result }))
    } catch {
      if (generation === resultGeneration.current) setResultErrors(current => ({ ...current, [resultId]: true }))
    } finally {
      if (generation === resultGeneration.current) setResultLoading(current => ({ ...current, [resultId]: false }))
    }
  }

  return <div className="fixed inset-0 z-[70]">
    <button type="button" tabIndex={-1} aria-label={t('common.close')} onClick={onClose} className="absolute inset-0 h-full w-full cursor-default bg-black/60 backdrop-blur-sm"/>
    <div ref={drawerRef} role="dialog" aria-modal="true" aria-labelledby="interaction-drawer-title" className="absolute inset-0 flex min-h-0 flex-col overflow-hidden bg-gray-950 shadow-2xl sm:left-auto sm:w-[min(42rem,100vw)] sm:border-l sm:border-gray-700/60">
      <header className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-700/50 px-4 py-4 sm:px-5">
        <div className="min-w-0">
          <h2 id="interaction-drawer-title" className="flex items-center gap-2 text-lg font-bold text-white"><HistoryIcon size={17} className="text-emerald-400"/>{t('interactions.title')}</h2>
          <p className="mt-1 truncate text-xs text-gray-400">{sessionDisplayName(sessionName)}{terminalId ? ` · ${terminalId}` : ''}</p>
        </div>
        <button ref={closeRef} type="button" onClick={onClose} className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400" aria-label={t('common.close')}><X size={18}/></button>
      </header>

      <div className="flex shrink-0 gap-1 border-b border-gray-700/40 px-3 sm:px-5">
        <div role="tablist" aria-label={t('interactions.modes')} className="flex min-w-0 gap-2"
          onKeyDown={event => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
            event.preventDefault()
            const next = event.key === 'Home' ? 'current' : event.key === 'End' ? 'history' : mode === 'current' ? 'history' : 'current'
            selectMode(next)
            const target = next === 'current' ? currentTab : historyTab
            target.current?.focus()
          }}>
          {(['current', 'history'] as const).map(key => (
            <button key={key} ref={key === 'current' ? currentTab : historyTab} type="button" role="tab"
              aria-selected={mode === key} tabIndex={mode === key ? 0 : -1} id={`interaction-${key}-tab`}
              aria-controls="interaction-panel" onClick={() => selectMode(key)}
              className={`inline-flex min-h-12 items-center gap-1.5 border-b-2 px-1 text-sm font-semibold sm:px-3 ${mode === key ? 'border-emerald-400 text-emerald-300' : 'border-transparent text-gray-400 hover:text-white'}`}>
              {key === 'current' ? <><ListTodo size={16}/>{t('interactions.currentQueue')}{currentTotal > 0 ? ` · ${currentTotal}` : ''}</> : <><HistoryIcon size={16}/>{t('interactions.history')}</>}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => void feed.load()} disabled={feed.loading || searching}
          className="ml-auto inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-800 hover:text-white disabled:opacity-50" aria-label={t('common.refresh')}><RefreshCw size={16}/></button>
      </div>
      <div ref={panelRef} id="interaction-panel" role="tabpanel" aria-labelledby={`interaction-${mode}-tab`} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-5 sm:px-5">
        {mode === 'history' && <div className="history-search sticky top-0 z-10 flex flex-col gap-2 bg-gray-950 py-3 sm:flex-row">
          <label className="relative min-w-0 flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
            <input type="search" aria-label={t('interactions.search')} maxLength={200} autoComplete="off"
              onKeyDown={event => {
                if (event.key === 'Escape' && search && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  setSearch('')
                }
              }}
              value={search} onChange={event => setSearch(event.target.value)}
              placeholder={t('interactions.searchHint')} className="h-11 w-full rounded-xl border border-gray-700 bg-gray-900 pl-10 pr-3 text-sm"/>
          </label>
          <select aria-label={t('interactions.filter')} className="h-11 rounded-xl border border-gray-700 bg-gray-900 px-3 text-sm sm:max-w-[42%]"
            value={interactionType || ''} onChange={event => setInteractionType(event.target.value as typeof interactionType || undefined)}>
            <option value="">{t('interactions.all')}</option>
            {Object.entries(TYPE_KEYS).filter(([key]) => key !== 'runtime_authority').map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
          </select>
        </div>}
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="mt-2 text-sm text-gray-400">{t(mode === 'current' ? 'interactions.currentHelp' : 'interactions.historyHelp')}</p>
          {filtering && <button type="button" onClick={() => { setSearch(''); setInteractionType(undefined) }}
            className="min-h-11 shrink-0 text-xs font-semibold text-emerald-300">{t('interactions.reset')}</button>}
        </div>
        {feed.error && <div role="alert" className="mb-3 flex items-center gap-2 rounded-xl border border-red-800/50 p-3 text-sm text-red-300">
          <AlertTriangle size={16}/>{t('interactions.loadFailed')}
          <button className="ml-auto min-h-11 font-semibold" onClick={() => void feed.load()}>{t('common.retry')}</button>
        </div>}
        {searching || (feed.loading && !items.length)
          ? <div role="status" className="flex min-h-40 items-center justify-center gap-2 text-sm text-gray-400"><Loader2 size={18} className="animate-spin"/>{t('common.loading')}</div>
          : items.length === 0 ? !feed.error && <div role="status" className="flex min-h-40 flex-col items-center justify-center text-sm text-gray-300">
            {filtering ? <Search size={24} className="mb-3"/> : <CircleCheck size={28} className="mb-3 text-emerald-400"/>}
            {t(filtering ? 'interactions.matchesEmpty' : mode === 'current' ? 'interactions.currentEmpty' : 'interactions.historyEmpty')}
          </div> : <div className="space-y-3">
            {items.map(item => <InteractionCard key={item.id} item={item} expanded={Boolean(expanded[item.id])}
              result={item.result.available && item.result.id ? resultCache[item.result.id] : undefined}
              resultLoading={Boolean(item.result.id && resultLoading[item.result.id])}
              resultError={Boolean(item.result.id && resultErrors[item.result.id])}
              onToggle={() => void toggleItem(item)}/>)}
          </div>}
        {cursor && !searching && <div className="flex justify-center pt-4">
          <button type="button" disabled={feed.loading} onClick={() => void feed.load(cursor)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-700 px-4 text-sm text-gray-300 hover:border-emerald-400 disabled:opacity-50">
            {feed.loading && <Loader2 size={14} className="animate-spin"/>}{t(mode === 'current' ? 'interactions.loadMoreCurrent' : 'interactions.loadMore')}
          </button>
        </div>}
      </div>
    </div>
  </div>
}
