import { lazy, Suspense, useRef, useState } from 'react'
import { useStore } from '../store'
import { AgentSummary, SessionSummary, TerminalMeta, UiOverview, api } from '../api'
import { Bot, ChevronDown, ChevronRight, FileText, History, LogOut, Mail, Monitor, Plus, Search, Terminal as TermIcon, Trash2, LoaderCircle, Users, Zap, Activity, CircleCheck, CirclePause, CircleAlert, CircleSlash, Layers, X } from 'lucide-react'
import { ConfirmModal } from './ConfirmModal'
import { InboxPanel } from './InboxPanel'
import { StatusBadge, lifecycleBadgeStatus, sessionStatusTranslationKey } from './StatusBadge'
import { SessionStatusSummary } from './SessionStatusSummary'
import { OutputViewer } from './OutputViewer'
import { HomeAgentFilter } from '../agentFilters'
import { sessionDisplayName } from '../sessionDisplayName'
import { useAgentSummaryFeed, useNearViewport, useDebouncedSearch, useSessionSummaryFeed, useUiOverview } from '../uiReadModels'
import { AgentViewControls } from './AgentViewControls'
import { useI18n } from '../i18n'
import { ProviderOutcomeNotice } from './ProviderOutcomeNotice'
import { RecoveryTakeoverAction } from './RecoveryTakeoverAction'
import { OwnerDecision } from './OwnerDecision'
import { WorkflowRecoveryNotice } from './WorkflowRecoveryNotice'
import { useRecoveryTakeoverCapabilities } from '../recoveryCapabilities'
import { InteractionHistoryDrawer } from './InteractionHistoryDrawer'
import { useSessionDeletion } from './useSessionDeletion'
import { SessionDeletionDialog } from './SessionDeletionDialog'

const TerminalView = lazy(() => import('./TerminalView').then(module => ({ default: module.TerminalView })))

export type HomeNavigation = string | { tab: 'agents'; filter?: HomeAgentFilter; intent?: 'create-session' }

function terminalBadge(agent: AgentSummary): string {
  return lifecycleBadgeStatus(agent.workflow_state, agent.activity, agent.lifecycle, agent.execution_state)
}

function toTerminalMeta(agent: AgentSummary): TerminalMeta {
  return {
    id: agent.id,
    tmux_session: agent.session_name,
    tmux_window: agent.name,
    provider: agent.provider,
    agent_profile: agent.agent_profile,
    last_active: agent.last_active,
    lifecycle: agent.lifecycle,
    project_id: agent.projectId,
    project_name: agent.project_name,
    project_path: agent.project_path,
  }
}

function ExpandedSessionAgents({
  session,
  view,
  onInbox,
  onOutput,
  onTerminal,
  onExit,
  onClose,
  onHistory,
  onRecoveryCompleted,
  exitingTerminal,
  closingTerminal,
  refreshKey,
}: {
  session: SessionSummary
  view: 'list' | 'grid'
  onInbox: (agent: AgentSummary) => void
  onOutput: (id: string) => void
  onTerminal: (agent: AgentSummary) => void
  onExit: (agent: AgentSummary) => void
  onClose: (agent: AgentSummary) => void
  onHistory: (agent: AgentSummary) => void
  onRecoveryCompleted: () => void
  exitingTerminal: string | null
  closingTerminal: string | null
  refreshKey: number
}) {
  const { t } = useI18n()
  const feed = useAgentSummaryFeed({ sessionId: session.id, refreshKey })
  const recoveryCapabilities = useRecoveryTakeoverCapabilities(feed.items, refreshKey)
  const sentinelRef = useNearViewport(feed.loadMore, feed.nextOffset !== null && !feed.loading)
  return <div id={`home-session-detail-${session.id}`} className="space-y-2 border-t border-gray-700/30 px-3 pb-4 pt-3 sm:px-4">
    {feed.error && <p role="alert" className="text-xs text-red-300">{t('home.agentLoadFailed')}</p>}
    {feed.loading && feed.items.length === 0 ? <p className="text-xs text-gray-400">{t('home.loadingAgentDetails')}</p> : <div data-testid="session-agent-container" className={view === 'grid' ? 'space-y-2 md:grid md:grid-cols-2 md:gap-2 md:space-y-0' : 'space-y-2'}>{feed.items.map(agent => {
      const badge = terminalBadge(agent)
      const workspaceUnavailable = agent.workspace_state === 'retired' || agent.workspace_state === 'retiring'
      return <div key={agent.id} data-testid={`agent-detail-card-${agent.id}`} className="flex flex-col space-y-2 rounded-lg border border-gray-700/30 bg-gray-900/50 p-3">
        <div className="flex flex-wrap justify-between gap-3 sm:items-center">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"><TermIcon size={14} className="shrink-0 text-gray-400"/><span className="min-w-0 max-w-full truncate text-sm font-medium text-gray-200" title={agent.agent_profile || 'default'}>{agent.agent_profile || 'default'}</span>{agent.id !== agent.agent_profile && <span className="min-w-0 max-w-full truncate font-mono text-xs text-gray-400" title={agent.id}>{agent.id}</span>}<StatusBadge status={badge}/><span className="max-w-full truncate text-xs text-gray-400" title={agent.provider}>{agent.provider}</span>{agent.project_name && <span className="max-w-full truncate text-xs text-gray-400">{agent.project_name}</span>}</div>
          <div className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-1.5 sm:w-auto border-t border-gray-700/30 pt-2 sm:border-0 sm:pt-0">
            <button type="button" onClick={() => onHistory(agent)} className="inline-flex px-3 min-h-11 min-w-11 items-center justify-center rounded-lg bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-emerald-300" title={t('interactions.action')} aria-label={t('interactions.action')}><History size={16}/><span className="ml-1.5 text-xs font-semibold">{t('interactions.history')}</span></button>
            <button onClick={() => onInbox(agent)} className="inline-flex gap-1.5 px-3 text-xs font-semibold min-h-11 min-w-11 items-center justify-center rounded-lg bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-white" title={t('home.inbox')}><Mail size={14}/>{t('home.messageInbox')}</button>
            <button onClick={() => onOutput(agent.id)} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-white" title={t('home.output')}><FileText size={14}/></button>
            <button onClick={() => onTerminal(agent)} disabled={workspaceUnavailable} title={workspaceUnavailable ? t('agents.openComposerUnavailable') : undefined} className="flex min-h-11 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"><Monitor size={12}/>{t('home.terminal')}</button>
            {!workspaceUnavailable && <RecoveryTakeoverAction agent={agent} capability={recoveryCapabilities[agent.id]} onCompleted={onRecoveryCompleted} className="flex min-h-11 items-center gap-1.5 rounded-lg bg-indigo-700 px-3 text-xs font-medium text-white hover:bg-indigo-600"/>}
            <button onClick={() => onExit(agent)} disabled={exitingTerminal === agent.id || agent.lifecycle === 'exited' || agent.lifecycle === 'recovery_fenced'} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-amber-900/30 text-amber-300 hover:bg-amber-900/50 disabled:cursor-not-allowed disabled:bg-gray-800 disabled:text-gray-500 disabled:opacity-60" title={t('home.gracefulExit')}><LogOut size={14}/></button>
            <button onClick={() => onClose(agent)} disabled={closingTerminal === agent.id || agent.lifecycle !== 'exited'} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-gray-800 text-red-300 hover:bg-red-900/50 disabled:cursor-not-allowed disabled:bg-gray-800 disabled:text-gray-500 disabled:opacity-60" title={agent.lifecycle === 'exited' ? t('home.deleteExited') : t('home.exitBeforeDelete')}><Trash2 size={14}/></button>
          </div>
        </div>
        <ProviderOutcomeNotice code={agent.provider_outcome_code} />
        {!workspaceUnavailable && <WorkflowRecoveryNotice agent={agent} capability={recoveryCapabilities[agent.id]} />}
        {workspaceUnavailable && <p className="rounded-lg border border-gray-700 bg-gray-800/60 p-2 text-xs text-gray-300" title={t('agents.workspaceRetiredHelp')}>{t('agents.workspaceRetired')}</p>}
        {!workspaceUnavailable && <OwnerDecision agent={agent} onContinue={() => onTerminal(agent)}/>}
      </div>
    })}</div>}
    {feed.nextOffset !== null && <div ref={sentinelRef} className="flex justify-center py-2"><button type="button" onClick={feed.loadMore} disabled={feed.loading} className="min-h-10 rounded-lg border border-gray-700 px-4 text-xs text-gray-300 hover:border-emerald-700 disabled:opacity-40">{feed.loading ? t('common.loading') : t('home.loadMoreAgents', { loaded: feed.items.length, total: feed.total })}</button></div>}
    {feed.limitReached && <p className="py-2 text-center text-xs text-gray-400">{t('home.agentLimit')}</p>}
  </div>
}

export function DashboardHome({ onNavigate, overviewState }: { onNavigate: (destination: HomeNavigation) => void; overviewState?: { overview: UiOverview | null; error: string | null } }) {
  const { t, tp } = useI18n()
  const { showSnackbar } = useStore()
  const localOverviewState = useUiOverview(!overviewState)
  const { overview, error: overviewError } = overviewState || localOverviewState
  const [sessionSearch, setSessionSearch] = useState('')
  const sessionFeed = useSessionSummaryFeed(useDebouncedSearch(sessionSearch))
  const sessionSentinelRef = useNearViewport(sessionFeed.loadMore, sessionFeed.nextOffset !== null && !sessionFeed.loading)
  const [expandedSession, setExpandedSession] = useState<string | null>(null)
  const [agentViews, setAgentViews] = useState<Record<string, 'list' | 'grid'>>({})
  const [liveTerminal, setLiveTerminal] = useState<{ id: string; provider?: string; agentProfile?: string | null } | null>(null)
  const [pendingClose, setPendingClose] = useState<TerminalMeta | null>(null)
  const [closingTerminal, setClosingTerminal] = useState<string | null>(null)
  const [inboxTerminal, setInboxTerminal] = useState<{ id: string; readOnly: boolean } | null>(null)
  const [interactionTarget, setInteractionTarget] = useState<{ sessionId: string; sessionName: string; terminalId?: string } | null>(null)
  const [outputTerminalId, setOutputTerminalId] = useState<string | null>(null)
  const [pendingExit, setPendingExit] = useState<TerminalMeta | null>(null)
  const [exitingTerminal, setExitingTerminal] = useState<string | null>(null)
  const [agentRefreshKey, setAgentRefreshKey] = useState(0)

  // One expanded session owns one bounded agent feed. Historical browsing can
  // never multiply into a polling stream per card.
  const toggleSession = (name: string) => setExpandedSession(previous => previous === name ? null : name)
  const openTerminal = (agent: AgentSummary) => setLiveTerminal({ id: agent.id, provider: agent.provider, agentProfile: agent.agent_profile })

  const handleDeleteTerminal = async () => {
    if (!pendingClose) return
    setClosingTerminal(pendingClose.id)
    try {
      await api.deleteTerminal(pendingClose.id)
      if (liveTerminal?.id === pendingClose.id) setLiveTerminal(null)
      setAgentRefreshKey(value => value + 1)
      sessionFeed.reload()
      showSnackbar({ type: 'success', message: t('home.terminalDeleted', { id: pendingClose.id }) })
    } catch (reason: any) {
      showSnackbar({ type: 'error', message: reason.message || t('home.closeTerminalFailed') })
    } finally {
      setClosingTerminal(null)
      setPendingClose(null)
    }
  }

  const handleExitTerminal = async () => {
    if (!pendingExit) return
    setExitingTerminal(pendingExit.id)
    try {
      const result = await api.exitTerminal(pendingExit.id)
      showSnackbar({ type: result.success ? 'success' : 'error', message: result.message })
      if (result.success) {
        setPendingExit(null)
        setAgentRefreshKey(value => value + 1)
        sessionFeed.reload()
      }
    } catch (reason: any) {
      showSnackbar({ type: 'error', message: reason.message || t('home.exitFailed') })
    } finally {
      setExitingTerminal(null)
    }
  }

  const {
    pendingDeleteSession, deletePreflight, checkingSession, deletingSession,
    handleDeleteSession, openDeleteSession, closeDeletion,
  } = useSessionDeletion(() => sessionFeed.reload())

  const handleRecoveryCompleted = () => {
    setAgentRefreshKey(value => value + 1)
    sessionFeed.reload()
  }

  const metrics = [
    { key: 'sessions', label: t('home.sessions'), name: t('home.viewSessions'), icon: Layers },
    { key: 'agents', label: t('home.totalAgents'), name: t('home.viewTotalAgents'), icon: Bot, filter: 'all' },
    { key: 'active', label: t('home.activeAgents'), name: t('home.viewActiveAgents'), icon: Activity, filter: 'active' },
    { key: 'owner_gate', label: t('home.needsAttention'), icon: CircleAlert, filter: 'owner_gate' },
    { key: 'waiting', label: t('home.readyWaiting'), icon: CirclePause, filter: 'waiting' },
    { key: 'completed', label: t('status.workflow.completed'), icon: CircleCheck, filter: 'completed' },
    { key: 'cancelled', label: t('status.workflow.cancelled'), icon: CircleSlash, filter: 'cancelled' },
  ] as const

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">{t('home.workspace')}</h2>
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => onNavigate('flows')} className="hidden min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-gray-300 hover:bg-gray-800 hover:text-white sm:flex"><Zap size={16}/>{t('home.manageFlows')}</button>
        <button onClick={() => onNavigate({ tab: 'agents', intent: 'create-session' })} aria-label={t('home.createSession')} className="flex min-h-11 items-center gap-2 rounded-xl bg-emerald-400 px-4 text-sm font-bold text-gray-950 hover:bg-emerald-300"><Plus size={18}/>{t('home.newSession')}</button>
      </div>
    </div>
    {(overviewError || sessionFeed.error) && <p role="alert" className="rounded-xl border border-red-800/50 bg-red-950/20 p-3 text-sm text-red-300">{t('home.refreshFailed')}</p>}
    <div className="workspace-metrics">
      {metrics.map(metric => {
        const Icon = metric.icon
        const highlight = metric.key === 'owner_gate' && Boolean(overview?.owner_gate)
        return <button type="button" key={metric.key} aria-describedby={`metric-${metric.key}`}
          aria-label={'name' in metric ? metric.name : t('home.viewAgents', { label: metric.label })}
          onClick={() => onNavigate('filter' in metric ? { tab: 'agents', filter: metric.filter } : 'agents')}
          className={highlight ? 'attention' : ''}>
          <span className="flex items-center gap-2"><Icon size={16} aria-hidden="true"/><strong id={`metric-${metric.key}`}>{overview ? overview[metric.key] : '—'}</strong></span>
          <span>{metric.label}</span>
        </button>
      })}
    </div>
    <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h3 className="text-xl font-bold tracking-tight text-white">{t('home.sessions')}</h3>
        <p className="mt-1 text-sm text-gray-400">{t('home.sessionsHelp')}</p>
      </div>
      <div className="relative w-full sm:w-72 sm:shrink-0">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
        <input value={sessionSearch} onChange={event => setSessionSearch(event.target.value)}
          aria-label={t('home.filterSessions')} placeholder={t('home.filterSessions')}
          className="min-h-11 w-full rounded-xl border border-gray-700 bg-gray-900 pl-10 pr-12 text-sm text-gray-100 placeholder:text-gray-500 focus:border-emerald-400"/>
        {sessionSearch && <button onClick={() => setSessionSearch('')} aria-label={t('home.clearSearch')} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-gray-400 hover:text-white"><X size={16}/></button>}
      </div>
    </div>
    {sessionFeed.loading && sessionFeed.items.length === 0 ? <div className="rounded-xl border border-gray-700/50 bg-gray-800/60 p-8 text-center text-sm text-gray-400">{t('home.loadingSessions')}</div> : sessionFeed.items.length === 0 ? <div className="rounded-2xl border border-gray-700/60 bg-gray-900 p-8 text-center">
      <Bot size={32} className="mx-auto mb-3 text-emerald-400"/>
      {sessionFeed.error ? <button onClick={sessionFeed.reload} className="min-h-11 text-emerald-300">{t('common.retry')}</button>
        : sessionSearch.trim() ? <><p>{t('home.noSessions')}</p><button onClick={() => setSessionSearch('')} className="min-h-11 text-emerald-300">{t('home.clearSearch')}</button></>
          : <><p className="font-semibold text-white">{t('home.firstSession')}</p><p className="mx-auto my-2 max-w-lg text-sm text-gray-400">{t('home.firstSteps')}</p><a className="inline-flex min-h-11 items-center text-sm font-semibold text-emerald-300 hover:underline" href="/docs/first-agent">{t('home.firstGuide')}</a></>}
    </div> : <div className="space-y-3">{sessionFeed.items.map(session => {
      const expanded = expandedSession === session.id
      const displayName = sessionDisplayName(session.name)
      return <div key={session.id} data-testid={`home-session-${session.id}`} data-expanded={expanded} className={`workspace-session overflow-hidden rounded-2xl border transition-colors ${expanded ? 'border-emerald-700/50 bg-emerald-900/30' : 'border-gray-700/50 bg-gray-800/60'}`}>
        <div data-testid={`session-header-${session.id}`} className="session-heading grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-x-3 sm:px-4"><div data-testid={`session-title-row-${session.id}`} role="button" tabIndex={0} aria-expanded={expanded} aria-controls={`home-session-detail-${session.id}`} aria-label={t(expanded ? 'home.collapse' : 'home.expand', { name: displayName })} onClick={() => toggleSession(session.id)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleSession(session.id) } }} className="session-name col-span-2 flex min-h-11 min-w-0 w-full cursor-pointer items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 sm:col-span-1 sm:gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-400/10 text-emerald-300"><Users size={17}/></span><span className="min-w-0 flex-1 truncate font-mono text-sm text-gray-200" title={displayName}>{displayName}</span></div><div data-testid={`session-metadata-${session.id}`} className="session-meta flex min-w-0 flex-wrap items-center gap-2"><span className="shrink-0 text-xs text-gray-400" >{tp('agents', session.agent_count)}</span>{Boolean(session.current_queue_count) && <span data-testid={`session-queue-count-${session.id}`} className="shrink-0 text-[11px] font-medium text-sky-300">{t('interactions.queueCount', { count: session.current_queue_count || 0 })}</span>}{session.project_name && <span title={`${t('home.projectPrefix')} ${session.project_name}`} className="min-w-0 max-w-[14rem] truncate rounded-md bg-gray-700/40 px-2 py-1 text-xs text-gray-300" >{t('home.projectPrefix')} {session.project_name}</span>}</div><div data-testid={`session-actions-${session.id}`} className="session-buttons col-span-2 flex min-w-0 flex-wrap items-center justify-end gap-1 sm:col-span-1 sm:shrink-0 sm:flex-nowrap"><button type="button" onClick={event => { event.stopPropagation(); setInteractionTarget({ sessionId: session.id, sessionName: session.name }) }} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-800 hover:text-emerald-300" title={t('interactions.action')} aria-label={t('interactions.action')}><History size={16}/><span className="ml-1.5 text-xs font-semibold">{t('interactions.history')}</span></button><button type="button" onClick={event => { event.stopPropagation(); if (checkingSession !== session.id) void openDeleteSession(session) }} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-800 hover:text-red-400" aria-disabled={checkingSession === session.id} aria-busy={checkingSession === session.id} title={t('home.deleteSession')} aria-label={t('home.deleteNamed', { name: displayName })}>{checkingSession === session.id ? <LoaderCircle size={14} className="animate-spin"/> : <Trash2 size={14}/>}</button><button type="button" onClick={() => toggleSession(session.id)} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-800 hover:text-gray-300" aria-expanded={expanded} aria-controls={`home-session-detail-${session.id}`} aria-label={t(expanded ? 'home.collapseChevron' : 'home.expandChevron', { name: displayName })}>{expanded ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}</button></div></div>
        <div className="flex min-w-0 items-start gap-2 border-t border-gray-700/30 px-3 py-2 sm:items-center sm:px-4" aria-label={t('home.sessionStatus')}><SessionStatusSummary session={session} trailing={<AgentViewControls value={agentViews[session.id] || 'list'} onChange={view => setAgentViews(previous => ({ ...previous, [session.id]: view }))}/>} /></div>
        {expanded && (
          <ExpandedSessionAgents
            session={session}
            view={agentViews[session.id] || 'list'}
            onInbox={agent => setInboxTerminal({ id: agent.id, readOnly: agent.workspace_state === 'retired' || agent.workspace_state === 'retiring' })}
            onOutput={setOutputTerminalId}
            onTerminal={openTerminal}
            onExit={agent => setPendingExit(toTerminalMeta(agent))}
            onClose={agent => setPendingClose(toTerminalMeta(agent))}
            onHistory={agent => setInteractionTarget({ sessionId: session.id, sessionName: session.name, terminalId: agent.id })}
            onRecoveryCompleted={handleRecoveryCompleted}
            exitingTerminal={exitingTerminal}
            closingTerminal={closingTerminal}
            refreshKey={agentRefreshKey}
          />
        )}
      </div>
    })}{sessionFeed.nextOffset !== null && <div ref={sessionSentinelRef} className="flex justify-center py-3"><button type="button" onClick={sessionFeed.loadMore} disabled={sessionFeed.loading} className="min-h-11 rounded-lg border border-gray-700 px-5 text-xs text-gray-300 hover:border-emerald-700 disabled:opacity-40">{sessionFeed.loading ? t('common.loading') : t('home.loadMoreSessions', { loaded: sessionFeed.items.length, total: sessionFeed.total })}</button></div>}{sessionFeed.limitReached && <p className="py-3 text-center text-xs text-gray-400">{t('home.sessionLimit')}</p>}</div>}
    {inboxTerminal && <InboxPanel terminalId={inboxTerminal.id} readOnly={inboxTerminal.readOnly} onClose={() => setInboxTerminal(null)}/>}
    {interactionTarget && <InteractionHistoryDrawer {...interactionTarget} onClose={() => setInteractionTarget(null)}/>}
    {liveTerminal && <Suspense fallback={null}><TerminalView terminalId={liveTerminal.id} provider={liveTerminal.provider} agentProfile={liveTerminal.agentProfile} onClose={() => setLiveTerminal(null)} /></Suspense>}
    {outputTerminalId && <OutputViewer terminalId={outputTerminalId} onClose={() => setOutputTerminalId(null)}/>}
    <ConfirmModal open={!!pendingClose} title={t('home.deleteTerminalTitle')} message={t('home.deleteTerminalMessage')} details={pendingClose ? [{ label: t('home.terminalDetail'), value: `${pendingClose.agent_profile || 'default'} (${pendingClose.id})` }, { label: t('home.sessionDetail'), value: sessionDisplayName(pendingClose.tmux_session) }] : []} confirmLabel={t('home.deleteTerminalConfirm')} variant="danger" loading={!!closingTerminal} onConfirm={handleDeleteTerminal} onCancel={() => setPendingClose(null)}/>
    <ConfirmModal open={!!pendingExit} title={t('home.gracefulExit')} message={t('home.exitMessage')} details={pendingExit ? [{ label: t('home.terminalDetail'), value: `${pendingExit.agent_profile || 'default'} (${pendingExit.id})` }, { label: t('common.provider'), value: pendingExit.provider }] : []} confirmLabel={t('home.sendExit')} variant="warning" loading={!!exitingTerminal} onConfirm={handleExitTerminal} onCancel={() => setPendingExit(null)}/>
    <SessionDeletionDialog open={!!pendingDeleteSession} sessionId={pendingDeleteSession?.id} sessionName={pendingDeleteSession ? sessionDisplayName(pendingDeleteSession.name) : ''} statusLabel={pendingDeleteSession ? t(sessionStatusTranslationKey(pendingDeleteSession.status)) : ''} preflight={deletePreflight} loading={deletingSession} onConfirm={handleDeleteSession} onCancel={closeDeletion}/>
  </div>
}
