import { ForwardResult, type ForwardDraft } from './ForwardResult'
import { ChoiceField } from './ChoiceField'
import { ProviderOutcomeNotice } from './ProviderOutcomeNotice'
import { type Ref, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Forward, AlertTriangle, ArrowRight, ChevronDown, ChevronUp, CircleCheck, Copy, History as HistoryIcon, Search, ListTodo, Loader2, RefreshCw, X } from 'lucide-react'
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
  runtime_authority: 'interactions.type.agentActivity',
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
  delivery: 'interactions.wait.messageDelivery',
  acknowledgement: 'interactions.wait.acknowledgement',
  writer_recovery_authority: 'interactions.wait.workspaceAccess',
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
  ...DISPOSITION_KEYS,
  retire: 'interactions.state.stopping',
  transport: 'interactions.state.sendingInput',
  reconnect: 'interactions.state.reconnecting',
  recovery_takeover: 'interactions.state.recovering',
  review_worktree_prepare: 'interactions.state.preparingReview',
  provider_execution_reconciliation: 'interactions.state.checkingExecution',
  writer_authority: 'interactions.state.writerHeld',
  indeterminate: 'interactions.state.outcomeUnknown',
  wait_timeout: 'interactions.disposition.waitSliceExpired',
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
  complete_workflow: 'interactions.task.finishWork',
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
  return value && Object.prototype.hasOwnProperty.call(keys, value) ? t(keys[value]) : null
}

// Exact protocol strings from mcp_server/server.py. Never parse arbitrary user input.
const HANDOFF_HEADER = '[CAO Handoff] Submit the final result with '
  + 'submit_handoff_result_v1(logical_turn_id=<current logical-turn>, '
  + 'document=<V1 object>). After acceptance, finish the provider turn.\n\n'
const SUPERVISOR_HEADER = '[CAO Handoff] Supervisor terminal ID: '
const CODEX_INSTRUCTIONS = '. This is a blocking handoff \u2014 the orchestrator will automatically '
  + 'capture your response when you finish. Complete the task and output '
  + 'your results directly. Submit the structured result with '
  + 'submit_handoff_result_v1(logical_turn_id=<current logical-turn>, '
  + 'document=<V1 object>) immediately before finishing; a successful call '
  + 'is the authoritative V1 artifact. Then emit exactly two logical lines '
  + 'for compatibility: line 1 must be CAO_RESULT_V1; line 2 must be one '
  + 'compact single-line JSON object matching V1, with no Markdown fence, '
  + 'bullet, prefix, suffix, extra text, or extra blank line. '
  + 'The injected trailing NO_TG_NOTIFY directive is input-only policy context; '
  + 'do not echo it in your final response. '
  + 'Do NOT use send_message to notify the supervisor '
  + 'unless explicitly needed \u2014 just do the work and present your deliverables.\n\n'
const NOTIFY_SUFFIX = '\n\nNO_TG_NOTIFY'
const ASSIGN_SUFFIX = '\n\nComplete this assignment with complete_workflow(logical_turn_id=<current '
  + 'logical turn>, reason=<substantive result>). ThreadCells delivers it to the parent.'
  + NOTIFY_SUFFIX

function taskPreview(item: InteractionItem) {
  const raw = item.input_preview
  const assignedTurn = item.interaction_type === 'workflow_turn' && item.task_type === 'external_input'
  if (!raw || item.source.kind !== 'agent' || (!assignedTurn && item.interaction_type !== 'delegation')) return raw
  const sender = item.source.terminal_id || 'unknown'
  if (assignedTurn || item.task_type === 'handoff') {
    const header = raw.startsWith(SUPERVISOR_HEADER)
      ? SUPERVISOR_HEADER + sender + CODEX_INSTRUCTIONS
      : HANDOFF_HEADER
    if (raw.startsWith(header)) {
      // The API caps previews at 1,200 characters. A long task may have no trailer.
      const body = raw.slice(header.length, raw.endsWith(NOTIFY_SUFFIX) ? -NOTIFY_SUFFIX.length : undefined)
      return body.trim() ? body : raw
    }
  }
  if ((assignedTurn || item.task_type === 'assign') && raw.endsWith(ASSIGN_SUFFIX)) {
    const assignedBy = '\n\n[Assigned by terminal ' + sender + ']'
    const message = raw.slice(0, -ASSIGN_SUFFIX.length)
    const body = message.endsWith(assignedBy) ? message.slice(0, -assignedBy.length) : message
    return body.trim() ? body : raw
  }
  return raw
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

function awaitingConfirmation(item: InteractionItem) {
  return item.current && item.queue.wait_reason === 'acknowledgement'
    && item.result.available && item.result.id && !item.delivery.acknowledged
}

function InteractionCard({
  toggleRef,
  item,
  expanded,
  result,
  resultLoading,
  resultError,
  onForward,
  onToggle,
}: {
  toggleRef?: Ref<HTMLButtonElement>
  item: InteractionItem
  expanded: boolean
  result?: DelegationResult
  resultLoading: boolean
  resultError: boolean
  onForward?: (draft: ForwardDraft, trigger: HTMLButtonElement) => void
  onToggle: () => void
}) {
  const { locale, t } = useI18n()
  const { timeZone } = useTimeZone()
  function timestamp(value: string | null) {
    // Older APIs return server wall time without an offset. Format its calendar
    // fields without shifting the time or claiming it uses the preferred zone.
    if (value && /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:\.\d+)?$/.test(value)) {
      const stamp = value.replace(' ', 'T') + 'Z'
      if (Number.isNaN(Date.parse(stamp))) return t('common.unknown')
      return t('interactions.serverTime', { value: formatAbsoluteTimestamp(stamp, locale, 'UTC') })
    }
    return formatAbsoluteTimestamp(value, locale, timeZone)
  }
  const [copyState, setCopyState] = useState<'ready' | 'copied' | 'failed'>('ready')
  const complete = item.result.available && item.result.status === 'complete'
  const preview = taskPreview(item)
  const originalCapped = expanded && item.input_preview && Array.from(item.input_preview).length >= 1200
  const title = t(TYPE_KEYS[item.interaction_type])
  const task = item.task_type === 'external_input' && item.source.kind === 'agent'
    ? t('interactions.type.delegation')
    : translatedValue(item.task_type, TASK_KEYS, t)
  const state = awaitingConfirmation(item) ? t('interactions.waitingForAck')
    : translatedValue(item.current ? item.queue.state : item.final_disposition || item.queue.state, STATE_KEYS, t)
    || t('common.unknown')
  const source = translatedValue(item.source.kind, SOURCE_KEYS, t) || t('common.unknown')
  const runtime = item.interaction_type === 'runtime_authority'
  const deliveringResult = item.queue.wait_reason === 'delivery'
    && (item.interaction_type === 'delegation' || item.source.kind === 'child_result')
  const wait = deliveringResult
    ? t('interactions.wait.resultDelivery')
    : translatedValue(item.queue.wait_reason, WAIT_KEYS, t)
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
  const resultState = translatedValue(item.result.status, STATE_KEYS, t)
  const deliveryState = translatedValue(item.delivery.status, STATE_KEYS, t)

  return <article data-testid={`interaction-${item.id}`} className={`rounded-2xl border p-4 [overflow-wrap:anywhere] sm:p-5 ${itemTone(item)}`}>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-gray-100">{title}</span>
          {task && task !== title && item.task_type !== item.queue.state && <span className="max-w-full text-xs text-gray-400">{task}</span>}
        </div>
        <p className="mt-1 text-xs text-gray-400">{timestamp(item.created_at)}</p>
      </div>
      {state && <span className={`max-w-full rounded-full px-2.5 py-1 text-xs font-medium ${statusTone(item)}`}>{state}</span>}
    </div>

    {preview && <p className={`mt-3 whitespace-pre-wrap text-sm leading-relaxed text-gray-100 ${expanded ? '' : 'line-clamp-2'}`}>{preview}</p>}
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-gray-300">
        <span className="sr-only">{t('common.source')}</span>
        <span>{source}{item.source.terminal_id && item.source.terminal_id !== 'ui' ? ` · ${item.source.terminal_id}` : ''}</span>
        {item.source.target_terminal_id && item.source.target_terminal_id !== item.source.terminal_id && <>
          <ArrowRight size={14} aria-hidden="true" className="text-emerald-400"/>
          <span className="sr-only">{t('interactions.to')}</span>
          <span>{item.source.target_terminal_id}</span>
        </>}
      </div>
      {wait && !awaitingConfirmation(item) && (!runtime || !item.queue.admission_pending) && <div className="min-w-0"><span className="text-gray-400">{t('interactions.waitingFor')}</span><p className="mt-0.5 text-amber-200">{wait}</p></div>}
      {item.queue.admission_pending && !runtime && <div><span className="text-gray-400">{t('interactions.admission')}</span><p className="mt-0.5 text-sky-200">{t('interactions.pending')}</p></div>}
      {item.delivery.pending && item.delivery.status !== item.queue.state && <div><span className="text-gray-400">{t('interactions.delivery')}</span><p className="mt-0.5 text-sky-200">{deliveryState || t('interactions.pending')}</p></div>}
    </div>
    {item.result.id ? <p className={`mt-3 flex items-start gap-1.5 text-sm ${complete ? 'text-emerald-200' : 'text-gray-300'}`}>{complete && <CircleCheck size={15} className="mt-0.5 shrink-0"/>}<span><span className="text-gray-500">{t('interactions.canonicalResult')} · </span>{item.result.summary || resultState || t('common.unknown')}</span></p> : !item.current && !expanded && ['effect', 'delegation'].includes(item.interaction_type) && <p className="mt-3 text-xs text-gray-500">{t('interactions.noCanonicalResult')}</p>}

    {hasDetails && <button ref={toggleRef} type="button" onClick={onToggle} aria-expanded={expanded} className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg text-xs text-gray-400 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400">
      {expanded ? <ChevronUp size={14}/> : <ChevronDown size={14}/>}{t(expanded ? 'interactions.hideDetails' : 'interactions.showDetails')}
    </button>}

    {expanded && <div className="mt-3 space-y-3 border-t border-gray-700/50 pt-3 text-xs">
      <div>
        <p className="mb-1 text-[10px] uppercase tracking-wide text-gray-500">{t('interactions.canonicalResult')}</p>
        {item.result.id ? <>
          <p className="flex items-center gap-1.5 text-gray-200">{complete && <CircleCheck size={13} className="text-emerald-400"/>}{resultState || t('common.unknown')}{item.delivery.acknowledged ? ` · ${t('interactions.disposition.acknowledged')}` : deliveryState ? ` · ${deliveryState}` : ''}</p>
          {resultLoading && <p className="mt-2 inline-flex items-center gap-1.5 text-gray-400"><Loader2 size={13} className="animate-spin"/>{t('interactions.loadingResult')}</p>}
          {resultError && <p role="alert" className="mt-2 text-red-300">{t('interactions.resultLoadFailed')}</p>}
          {result && <div className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-gray-950/70 p-4 text-sm leading-relaxed text-gray-200">{result.document?.body_markdown || t('interactions.noResultBody')}</div>}
          <div className="flex flex-wrap gap-x-5">
          {result?.document?.body_markdown && <button type="button" className="flex min-h-11 items-center gap-2 font-semibold text-emerald-300" onClick={async () => {
            try {
              await navigator.clipboard.writeText(result.document!.body_markdown!)
              setCopyState('copied')
            } catch { setCopyState('failed') }
          }}><Copy size={14}/>{t(copyState === 'copied' ? 'common.copied' : 'interactions.copyBody')}</button>}
          {onForward && complete && result?.document?.body_markdown?.trim() && <button type="button"
            className="inline-flex min-h-11 items-center gap-2 font-semibold text-emerald-300"
            onClick={event => onForward({
              body: result.document!.body_markdown!,
              author: item.interaction_type === 'delegation' ? item.source.target_terminal_id : null,
            }, event.currentTarget)}>
            <Forward size={16}/>{t('forward.open')}
          </button>}
          </div>
          {copyState === 'failed' && <p role="alert" className="text-amber-200">{t('interactions.copyFailed')}</p>}
        </> : <p className="text-gray-500">{t('interactions.noCanonicalResult')}</p>}
      </div>
      {preview !== item.input_preview && <details>
        <summary className="cursor-pointer select-none py-3 text-gray-300">{t(originalCapped ? 'interactions.originalPreview' : 'interactions.originalInput')}</summary>
        <pre className="whitespace-pre-wrap rounded-xl bg-gray-950/70 p-3 leading-relaxed text-gray-300">{item.input_preview}</pre>
      </details>}
      {runtime && item.queue.admission_pending && wait && <p className="text-amber-200">{t('interactions.waitingFor')} · {wait}</p>}
      {(item.workflow.id || item.workflow.status) && <div>
        <p className="mb-1 text-[10px] uppercase tracking-wide text-gray-500">{t('interactions.workflow')}</p>
        <div className="flex flex-wrap items-center gap-1.5 text-gray-300">
          <span>{translatedValue(item.workflow.status, STATE_KEYS, t) || t('common.unknown')}</span>
          {item.workflow.turn_state && <><ArrowRight size={12} className="text-gray-600"/><span>{translatedValue(item.workflow.turn_state, STATE_KEYS, t) || t('common.unknown')}</span></>}
          {item.workflow.effect_state && <><ArrowRight size={12} className="text-gray-600"/><span>{translatedValue(item.workflow.effect_state, STATE_KEYS, t) || t('common.unknown')}</span></>}
          {item.workflow.effect_outcome && <><ArrowRight size={12} className="text-gray-600"/><span>{translatedValue(item.workflow.effect_outcome, DISPOSITION_KEYS, t) || t('common.unknown')}</span></>}
        </div>
        {item.workflow.reason && item.workflow.reason !== attempt.reason_code && <p className={complete && item.delivery.acknowledged ? 'mt-1 text-gray-400' : 'mt-1 text-amber-200'}>{item.workflow.reason}</p>}
      </div>}
      {attempt.state && <div>
        <p className="mb-1 text-[10px] uppercase tracking-wide text-gray-500">{t('interactions.attemptLifecycle')}</p>
        <p className="text-gray-300">{translatedValue(attempt.state, STATE_KEYS, t) || t('common.unknown')}</p>
        {attempt.recovery_attempt_count > 0 && <p className="mt-1 text-amber-200">{t('interactions.recoveryAttempt', { count: attempt.recovery_attempt_count })}</p>}
        {attempt.next_retry_at && <p className="mt-1 text-gray-400">{t('interactions.nextRetry')} · {timestamp(attempt.next_retry_at)}</p>}
        {attempt.deadline_at && <p className="mt-1 text-gray-400">{t('interactions.deadline')} · {timestamp(attempt.deadline_at)}</p>}
      </div>}
      <details className="space-y-1 break-all font-mono text-gray-400">
        <summary className="cursor-pointer select-none py-3 font-sans">{t('interactions.diagnosticDetails')}</summary>
        <p>{[item.diagnostics.interaction_id, item.diagnostics.durable_id].filter(Boolean).join(' · ')}</p>
        {item.workflow.id && <p>{t('interactions.workflow')} · {item.workflow.id}</p>}
        {item.workflow.turn_id && <p>{t('interactions.type.workflowTurn')} · {item.workflow.turn_id}</p>}
        <p>{[item.task_type, item.queue.state, item.queue.wait_reason, item.final_disposition, item.delivery.status, item.result.status].filter(Boolean).join(' · ')}</p>
        {item.workflow.effect_state && <p>{item.workflow.effect_kind} · {item.workflow.effect_state}</p>}
        {item.workflow.effect_reason_code && <p>{item.workflow.effect_reason_code}</p>}
        {item.workflow.provider_outcome_code === 'PROVIDER_MODEL_UNAVAILABLE'
          ? <ProviderOutcomeNotice code={item.workflow.provider_outcome_code} />
          : item.workflow.provider_outcome_code && <p>{t('interactions.providerOutcome')} · {item.workflow.provider_outcome_code}</p>}
        {attempt.reason_code && <p>{attempt.reason_code}</p>}
      </details>
    </div>}
  </article>
}

export function InteractionHistoryDrawer(props: InteractionHistoryDrawerProps) {
  return <HistoryContent key={JSON.stringify([props.sessionId, props.terminalId])} {...props}/>
}

function HistoryContent({ sessionId, sessionName, terminalId, initialMode = 'current', onClose }: InteractionHistoryDrawerProps) {
  const { t } = useI18n()
  const [mode, setMode] = useState<InteractionMode>(initialMode)
  const [historyOpened, setHistoryOpened] = useState(initialMode === 'history')
  const [search, setSearch] = useState('')
  const [forward, setForward] = useState<ForwardDraft | null>(null)
  const forwardTrigger = useRef<HTMLButtonElement | null>(null)
  const openForward = (draft: ForwardDraft, trigger: HTMLButtonElement) => {
    forwardTrigger.current = trigger
    setForward(draft)
  }
  const [interactionType, setInteractionType] = useState<InteractionItem['interaction_type']>()
  const query = useDebouncedSearch(search)
  const queue = useInteractionFeed({ sessionId, terminalId, mode: 'current', enabled: true })
  const history = useInteractionFeed({ sessionId, terminalId, mode: 'history', enabled: historyOpened && !queue.unavailable, query, interactionType })
  const feed = mode === 'current' || queue.unavailable ? queue : history
  const queuedResult = !queue.loading && !queue.error && !history.unavailable
    ? queue.page?.items.find(item => awaitingConfirmation(item)
      && !history.page?.items.some(past => past.id === item.id && past.delivery.acknowledged))
    : undefined
  const queuedToggle = useRef<HTMLButtonElement>(null)
  const jumpToResult = useRef(false)
  const currentTotal = queue.page?.total ?? queue.page?.items.length ?? 0
  const items = feed.page?.items ?? []
  const cursor = feed.page?.next_cursor
  const filtering = mode === 'history' && Boolean(query || interactionType)
  const searching = mode === 'history' && search.trim() !== query
  const panelRef = useRef<HTMLDivElement>(null)
  const currentTab = useRef<HTMLButtonElement>(null)
  const historyTab = useRef<HTMLButtonElement>(null)
  const scroll = useRef({ current: 0, history: 0 })
  const selectMode = (next: InteractionMode) => {
    if (next === mode) return
    scroll.current[mode] = panelRef.current?.scrollTop ?? 0
    if (next === 'history') {
      // Paging pauses live updates. Refresh the queue before offering a shortcut.
      if (queue.extended && !queue.unavailable) void queue.load()
      if (historyOpened && !history.extended && !queue.unavailable) void history.load()
      setHistoryOpened(true)
    }
    setMode(next)
  }
  useEffect(() => {
    scroll.current.history = 0
  }, [query, interactionType])
  useEffect(() => {
    if (panelRef.current) panelRef.current.scrollTop = scroll.current[mode]
    if (mode === 'current' && jumpToResult.current) {
      jumpToResult.current = false
      const target = queuedToggle.current ?? currentTab.current
      target?.focus()
      target?.scrollIntoView?.({ block: 'center' })
    }
  }, [mode, query, interactionType])
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [resultCache, setResultCache] = useState<Record<string, DelegationResult>>({})
  const [resultLoading, setResultLoading] = useState<Record<string, boolean>>({})
  const [resultErrors, setResultErrors] = useState<Record<string, boolean>>({})
  const drawerRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const resultGeneration = useRef(0)
  const fetching = useRef(new Set<string>())
  useEffect(() => {
    // The two tabs share a scope. A deleted session or expired access invalidates both.
    if (!queue.unavailable && !history.unavailable) return
    if (history.unavailable) queue.invalidate()
    resultGeneration.current++
    fetching.current.clear()
    setExpanded({})
    setForward(null)
    setResultCache({})
    setResultErrors({})
    setResultLoading({})
  }, [queue.unavailable, history.unavailable, queue.invalidate])
  useDialogFocus(drawerRef, closeRef, true, onClose)
  useLayoutEffect(() => {
    // Discarding the draft closes the picker, Inbox and confirmation together.
    // The top dialog's opener disappears with the other two dialogs.
    const trigger = forwardTrigger.current
    if (forward || !trigger) return
    forwardTrigger.current = null
    const target = trigger.isConnected ? trigger : closeRef.current
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: 'nearest' })
  }, [forward])

  useEffect(() => {
    const unavailable = new Set(items.filter(item => !item.result.available).map(item => item.result.id))
    if (!unavailable.size) return
    setResultCache(previous => {
      if (!Object.keys(previous).some(id => unavailable.has(id))) return previous
      return Object.fromEntries(Object.entries(previous).filter(([id]) => !unavailable.has(id)))
    })
  }, [feed.page])

  // Availability can change while an item stays open. Only fetch visible,
  // expanded results, once per document, and retry failures on explicit reopen.
  useEffect(() => {
    const generation = resultGeneration.current
    for (const item of feed.page?.items ?? []) {
      const id = item.result.id
      if (!expanded[item.id] || !id || !item.result.available || resultCache[id]
        || resultErrors[id] || fetching.current.has(id)) continue
      fetching.current.add(id)
      setResultLoading(current => ({ ...current, [id]: true }))
      void api.getDelegationResult(id).then(result => {
        if (generation === resultGeneration.current) setResultCache(current => ({ ...current, [id]: result }))
      }).catch(() => {
        if (generation === resultGeneration.current) setResultErrors(current => ({ ...current, [id]: true }))
      }).finally(() => {
        if (generation !== resultGeneration.current) return
        fetching.current.delete(id)
        setResultLoading(current => ({ ...current, [id]: false }))
      })
    }
  }, [feed.page, expanded, resultCache, resultErrors])

  const toggleItem = (item: InteractionItem) => {
    const id = item.result.id
    if (!expanded[item.id] && id && resultErrors[id]) {
      setResultErrors(current => ({ ...current, [id]: false }))
    }
    setExpanded(current => ({ ...current, [item.id]: !current[item.id] }))
  }

  return <div className="fixed inset-0 z-[70]">
    <button type="button" tabIndex={-1} aria-label={t('common.close')} onClick={onClose} className="absolute inset-0 h-full w-full cursor-default bg-black/60 backdrop-blur-sm"/>
    <div ref={drawerRef} role="dialog" aria-modal="true" aria-labelledby="interaction-drawer-title" className="absolute inset-0 flex min-h-0 flex-col overflow-clip bg-gray-950 shadow-2xl sm:left-auto sm:w-[min(42rem,100vw)] sm:border-l sm:border-gray-700/60">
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
          <ChoiceField label={t('interactions.filter')} className="sm:max-w-[42%]"
            value={interactionType || ''} onChange={value => setInteractionType(value as typeof interactionType || undefined)}
            options={[{ value: '', label: t('interactions.all') }, ...Object.entries(TYPE_KEYS)
              .filter(([key]) => key !== 'runtime_authority').map(([value, key]) => ({ value, label: t(key) }))]} />
        </div>}
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="mt-2 text-sm text-gray-400">{t(mode === 'current' ? 'interactions.currentHelp' : 'interactions.historyHelp')}</p>
          {filtering && <button type="button" onClick={() => { setSearch(''); setInteractionType(undefined) }}
            className="min-h-11 shrink-0 text-xs font-semibold text-emerald-300">{t('interactions.reset')}</button>}
        </div>
        {mode === 'history' && !filtering && !searching && queuedResult && <button type="button"
          className="mb-3 flex min-h-11 w-full items-center justify-between gap-3 rounded-xl bg-emerald-500/10 px-4 py-2 text-left text-sm font-semibold text-emerald-300 hover:bg-emerald-500/20"
          onClick={() => {
            jumpToResult.current = true
            if (!expanded[queuedResult.id]) toggleItem(queuedResult)
            selectMode('current')
          }}>
          {t('interactions.openPendingResult')}<ArrowRight size={16} aria-hidden="true" className="shrink-0"/>
        </button>}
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
            {items.map(item => <InteractionCard key={item.id} item={item}
              toggleRef={mode === 'current' && item.id === queuedResult?.id ? queuedToggle : undefined}
              expanded={Boolean(expanded[item.id])}
              result={item.result.available && item.result.id ? resultCache[item.result.id] : undefined}
              resultLoading={Boolean(item.result.id && resultLoading[item.result.id])}
              resultError={Boolean(item.result.id && resultErrors[item.result.id])}
              onForward={!sessionId.startsWith('legacy:') ? openForward : undefined}
              onToggle={() => toggleItem(item)}/>)}
          </div>}
        {cursor && !searching && <div className="flex justify-center pt-4">
          <button type="button" disabled={feed.loading} onClick={() => void feed.load(cursor)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-700 px-4 text-sm text-gray-300 hover:border-emerald-400 disabled:opacity-50">
            {feed.loading && <Loader2 size={14} className="animate-spin"/>}{t(mode === 'current' ? 'interactions.loadMoreCurrent' : 'interactions.loadMore')}
          </button>
        </div>}
      </div>
    </div>
    {forward && !queue.unavailable && !history.unavailable && <ForwardResult sessionId={sessionId} draft={forward} onClose={() => setForward(null)}/>}
  </div>
}
