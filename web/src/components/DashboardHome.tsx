import { AgentRow } from './AgentRow'
import { roleLabel } from '../profileCaption'
import { WorkspaceMetrics } from './WorkspaceMetrics'
import { ProjectMark, RecordedTime, SessionWorkspace, WriterHistory } from './WorkspaceInfo'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { AgentProfileInfo, AgentSummary, SessionSummary, TerminalMeta, UiOverview, api } from '../api'
import { ChevronDown, ChevronRight, ListTodo, History, Plus, Search, Trash2, LoaderCircle, Zap, X } from 'lucide-react'
import { ConfirmModal } from './ConfirmModal'
import { InboxPanel, inboxTarget, type InboxTarget } from './InboxPanel'
import { sessionStatusTranslationKey } from './StatusBadge'
import { SessionStatusSummary } from './SessionStatusSummary'
import { OutputViewer } from './OutputViewer'
import { HomeAgentFilter } from '../agentFilters'
import { sessionDisplayName } from '../sessionDisplayName'
import { useAgentSummaryFeed, useNearViewport, useDebouncedSearch, useSessionSummaryFeed, useUiOverview } from '../uiReadModels'
import { FirstSteps } from './FirstSteps'
import { AgentViewControls } from './AgentViewControls'
import { useI18n } from '../i18n'
import { InteractionHistoryDrawer } from './InteractionHistoryDrawer'
import { useSessionDeletion } from './useSessionDeletion'
import { SessionDeletionDialog } from './SessionDeletionDialog'

const TerminalView = lazy(() => import('./TerminalView').then(module => ({ default: module.TerminalView })))

export type HomeNavigation = string | { tab: 'settings'; section: 'providers' | 'profiles' | 'projects' } | { tab: 'agents'; filter?: HomeAgentFilter; intent?: 'create-session' }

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
  profiles,
  session,
  view,
  onInbox,
  onOutput,
  onTerminal,
  onExit,
  onClose,
  onHistory,
  exitingTerminal,
  closingTerminal,
  refreshKey,
}: {
  profiles: AgentProfileInfo[]
  session: SessionSummary
  view: 'list' | 'grid'
  onInbox: (agent: AgentSummary) => void
  onOutput: (id: string) => void
  onTerminal: (agent: AgentSummary) => void
  onExit: (agent: AgentSummary) => void
  onClose: (agent: AgentSummary) => void
  onHistory: (agent: AgentSummary) => void
  exitingTerminal: string | null
  closingTerminal: string | null
  refreshKey: number
}) {
  const { t } = useI18n()
  const feed = useAgentSummaryFeed({ sessionId: session.id, refreshKey })
  const sentinelRef = useNearViewport(feed.loadMore, feed.nextOffset !== null && !feed.loading)
  return <div id={`home-session-detail-${session.id}`} className="space-y-2 border-t border-gray-700/30 px-3 pb-4 pt-3 sm:px-4">
    <SessionWorkspace session={session}/>
    {feed.error && <p role="alert" className="text-xs text-red-300">{t('home.agentLoadFailed')}</p>}
    {feed.loading && feed.items.length === 0 ? <p className="text-xs text-gray-400">{t('home.loadingAgentDetails')}</p> : <div data-testid="session-agent-container" className={view === 'grid' ? 'space-y-2 md:grid md:grid-cols-2 md:gap-2 md:space-y-0' : 'space-y-2'}>{feed.items.map(agent => (
      <AgentRow profiles={profiles} key={agent.id} home agent={agent} parent={session}
        exiting={exitingTerminal === agent.id} deleting={closingTerminal === agent.id}
        onHistory={() => onHistory(agent)} onInbox={() => onInbox(agent)} onOutput={() => onOutput(agent.id)}
        onTerminal={() => onTerminal(agent)} onExit={() => onExit(agent)} onDelete={() => onClose(agent)} />
    ))}</div>}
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
  const query = useDebouncedSearch(sessionSearch)
  const sessionFeed = useSessionSummaryFeed(query)
  const sessionSentinelRef = useNearViewport(sessionFeed.loadMore, sessionFeed.nextOffset !== null && !sessionFeed.loading)
  const [expandedSession, setExpandedSession] = useState<string | null>(null)
  const [profiles,setProfiles] = useState<AgentProfileInfo[]>([])
  const showAgents = Boolean(expandedSession)
  useEffect(() => {
    if (!showAgents) return
    let active = true
    api.listProfiles().then(list => { if (active) setProfiles(list) }).catch(() => {})
    return () => { active = false }
  }, [showAgents])
  const [agentViews, setAgentViews] = useState<Record<string, 'list' | 'grid'>>({})
  const [liveTerminal, setLiveTerminal] = useState<AgentSummary | null>(null)
  const [pendingClose, setPendingClose] = useState<TerminalMeta | null>(null)
  const [closingTerminal, setClosingTerminal] = useState<string | null>(null)
  const [inboxTerminal, setInboxTerminal] = useState<InboxTarget | null>(null)
  const [interactionTarget, setInteractionTarget] = useState<{ sessionId: string; sessionName: string; terminalId?: string; initialMode?: 'history' } | null>(null)
  const [outputTerminalId, setOutputTerminalId] = useState<string | null>(null)
  const [pendingExit, setPendingExit] = useState<TerminalMeta | null>(null)
  const [exitingTerminal, setExitingTerminal] = useState<string | null>(null)
  const [agentRefreshKey, setAgentRefreshKey] = useState(0)

  // One expanded session owns one bounded agent feed. Historical browsing can
  // never multiply into a polling stream per card.
  const toggleSession = (name: string) => setExpandedSession(previous => previous === name ? null : name)
  const openTerminal = (agent: AgentSummary) => setLiveTerminal(agent)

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

  const emptyWorkspace = !sessionSearch && !query && !sessionFeed.items.length && !sessionFeed.error && !overviewError
  if (emptyWorkspace && (!overview || (overview.sessions === 0 && sessionFeed.loading))) {
    return <div role="status" className="flex min-h-64 items-center justify-center gap-3 text-sm text-gray-300">
      <LoaderCircle size={22} aria-hidden="true" className="animate-spin text-emerald-300"/>
      {t('home.loadingSessions')}
    </div>
  }
  if (emptyWorkspace && overview?.sessions === 0) return <FirstSteps onNavigate={onNavigate}/>

  return <WriterHistory.Provider value={agent => setInteractionTarget({
    sessionId: agent.session_id, sessionName: agent.session_name, terminalId: agent.id, initialMode: 'history',
  })}>
  <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">{t('home.workspace')}</h2>
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => onNavigate('flows')} className="hidden min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-gray-300 hover:bg-gray-800 hover:text-white sm:flex"><Zap size={16}/>{t('home.manageFlows')}</button>
        <button onClick={() => onNavigate({ tab: 'agents', intent: 'create-session' })} aria-label={t('home.createSession')} className="flex min-h-11 items-center gap-2 rounded-xl bg-emerald-400 px-4 text-sm font-bold text-gray-950 hover:bg-emerald-300"><Plus size={18}/>{t('home.newSession')}</button>
      </div>
    </div>
    {(overviewError || sessionFeed.error) && <p role="alert" className="rounded-xl border border-red-800/50 bg-red-950/20 p-3 text-sm text-red-300">{t('home.refreshFailed')}</p>}
    <WorkspaceMetrics overview={overview} onNavigate={onNavigate}/>
    <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h3 className="text-xl font-bold tracking-tight text-white">{t('home.sessions')}</h3>
        <p className="mt-1 hidden text-sm text-gray-400 sm:block">{t('home.sessionsHelp')}</p>
      </div>
      <div className="relative w-full sm:w-72 sm:shrink-0">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
        <input value={sessionSearch} onChange={event => setSessionSearch(event.target.value)}
          aria-label={t('home.filterSessions')} placeholder={t('home.filterSessions')}
          className="min-h-11 w-full rounded-xl border border-gray-700 bg-gray-900 pl-10 pr-12 text-sm text-gray-100 placeholder:text-gray-500 focus:border-emerald-400"/>
        {sessionSearch && <button onClick={() => setSessionSearch('')} aria-label={t('home.clearSearch')} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-gray-400 hover:text-white"><X size={16}/></button>}
      </div>
    </div>
    {(sessionFeed.loading || !overview && !overviewError) && sessionFeed.items.length === 0 ? <div className="rounded-xl border border-gray-700/50 bg-gray-800/60 p-8 text-center text-sm text-gray-400">{t('home.loadingSessions')}</div> : sessionFeed.items.length === 0 ? <div className="rounded-2xl border border-gray-700/60 bg-gray-900 p-8 text-center">
      {sessionFeed.error ? <button onClick={sessionFeed.reload} className="min-h-11 text-emerald-300">{t('common.retry')}</button>
        : sessionSearch.trim() ? <><p>{t('home.noSessions')}</p><button onClick={() => setSessionSearch('')} className="min-h-11 text-emerald-300">{t('home.clearSearch')}</button></>
          : <><p className="font-semibold text-white">{t('home.firstSession')}</p><p className="mx-auto my-2 max-w-lg text-sm text-gray-400">{t('home.firstSteps')}</p><a className="inline-flex min-h-11 items-center text-sm font-semibold text-emerald-300 hover:underline" href="/docs/first-agent">{t('home.firstGuide')}</a></>}
    </div> : <div className="space-y-3">{sessionFeed.items.map(session => {
      const expanded = expandedSession === session.id
      const displayName = sessionDisplayName(session.name)
      return <div key={session.id} data-testid={`home-session-${session.id}`} data-expanded={expanded} className={`workspace-session overflow-hidden rounded-2xl border transition-colors ${expanded ? 'border-emerald-700/50 bg-emerald-900/30' : 'border-gray-700/50 bg-gray-800/60'}`}>
        <div className="session-toggle-area" onClick={event => {
          if ((event.target as Element).closest('button, a, input, [role="group"]') || window.getSelection()?.toString()) return
          toggleSession(session.id)
        }}>
          <div data-testid={`session-header-${session.id}`} className="session-heading">
            <button type="button" data-testid={`session-title-row-${session.id}`}
              aria-expanded={expanded} aria-controls={expanded ? `home-session-detail-${session.id}` : undefined}
              aria-label={t(expanded ? 'home.collapse' : 'home.expand', { name: displayName })}
              onClick={() => toggleSession(session.id)} className="session-name">
              <ProjectMark session={session}/>
              <span className="min-w-0 truncate text-left" data-tip={displayName}>{displayName}</span>
            </button>
            <div data-testid={`session-metadata-${session.id}`} className="session-meta">
              {session.project_name && <span data-tip={`${t('home.projectPrefix')} ${session.project_name}`} className="project-name truncate">{t('home.projectPrefix')} {session.project_name}</span>}
              <span className="shrink-0">{tp('agents', session.agent_count)}</span>
              {Boolean(session.current_queue_count) && <button type="button" data-testid={`session-queue-count-${session.id}`}
                onClick={() => setInteractionTarget({ sessionId: session.id, sessionName: session.name })}
                className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-1.5 text-xs font-medium text-sky-300 hover:bg-sky-400/10">
                <ListTodo size={14} aria-hidden="true"/>{t('interactions.queueCount', { count: session.current_queue_count || 0 })}
              </button>}
              <RecordedTime session record={session}/>
            </div>
            <div data-testid={`session-actions-${session.id}`} className="session-buttons">
              <button type="button" onClick={() => setInteractionTarget({ sessionId: session.id, sessionName: session.name, initialMode: 'history' })}
                data-tip={t('interactions.action')} aria-label={t('interactions.action')}>
                <History size={16}/><span>{t('interactions.history')}</span>
              </button>
              <button type="button" onClick={() => { if (checkingSession !== session.id) void openDeleteSession(session) }}
                aria-disabled={checkingSession === session.id} aria-busy={checkingSession === session.id}
                data-tip={t('home.deleteSession')} aria-label={t('home.deleteNamed', { name: displayName })}>
                {checkingSession === session.id ? <LoaderCircle size={16} className="animate-spin"/> : <Trash2 size={16}/>}
              </button>
              <button type="button" onClick={() => toggleSession(session.id)} aria-expanded={expanded}
                aria-controls={expanded ? `home-session-detail-${session.id}` : undefined}
                aria-label={t(expanded ? 'home.collapseChevron' : 'home.expandChevron', { name: displayName })}>
                {expanded ? <ChevronDown size={18}/> : <ChevronRight size={18}/>}
              </button>
            </div>
          </div>
          <div className="session-summary" aria-label={t('home.sessionStatus')}>
            <SessionStatusSummary session={session} trailing={<AgentViewControls value={agentViews[session.id] || 'list'}
              onChange={view => setAgentViews(previous => ({ ...previous, [session.id]: view }))}/>} />
          </div>
        </div>
        {expanded && (
          <ExpandedSessionAgents profiles={profiles}
            session={session}
            view={agentViews[session.id] || 'list'}
            onInbox={agent => setInboxTerminal(inboxTarget(agent))}
            onOutput={setOutputTerminalId}
            onTerminal={openTerminal}
            onExit={agent => setPendingExit(toTerminalMeta(agent))}
            onClose={agent => setPendingClose(toTerminalMeta(agent))}
            onHistory={agent => setInteractionTarget({ sessionId: session.id, sessionName: session.name, terminalId: agent.id, initialMode: 'history' })}
            exitingTerminal={exitingTerminal}
            closingTerminal={closingTerminal}
            refreshKey={agentRefreshKey}
          />
        )}
      </div>
    })}{sessionFeed.nextOffset !== null && <div ref={sessionSentinelRef} className="flex justify-center py-3"><button type="button" onClick={sessionFeed.loadMore} disabled={sessionFeed.loading} className="min-h-11 rounded-lg border border-gray-700 px-5 text-xs text-gray-300 hover:border-emerald-700 disabled:opacity-40">{sessionFeed.loading ? t('common.loading') : t('home.loadMoreSessions', { loaded: sessionFeed.items.length, total: sessionFeed.total })}</button></div>}{sessionFeed.limitReached && <p className="py-3 text-center text-xs text-gray-400">{t('home.sessionLimit')}</p>}</div>}
    {inboxTerminal && <InboxPanel {...inboxTerminal} onClose={() => setInboxTerminal(null)}/>}
    {interactionTarget && <InteractionHistoryDrawer {...interactionTarget} onClose={() => setInteractionTarget(null)}/>}
    {liveTerminal && <Suspense fallback={null}><TerminalView terminalId={liveTerminal.id} provider={liveTerminal.provider} agentProfile={liveTerminal.agent_profile} inbox={inboxTarget(liveTerminal)} onClose={() => setLiveTerminal(null)} /></Suspense>}
    {outputTerminalId && <OutputViewer terminalId={outputTerminalId} onClose={() => setOutputTerminalId(null)}/>}
    <ConfirmModal open={!!pendingClose} title={t('home.deleteTerminalTitle')} message={t('home.deleteTerminalMessage')} details={pendingClose ? [{ label: t('home.terminalDetail'), value: `${pendingClose.agent_profile ? roleLabel(pendingClose.agent_profile, t, profiles) : t('common.default')} (${pendingClose.id})` }, { label: t('home.sessionDetail'), value: sessionDisplayName(pendingClose.tmux_session) }] : []} confirmLabel={t('home.deleteTerminalConfirm')} variant="danger" loading={!!closingTerminal} onConfirm={handleDeleteTerminal} onCancel={() => setPendingClose(null)}/>
    <ConfirmModal open={!!pendingExit} title={t('home.gracefulExit')} message={t('home.exitMessage')} details={pendingExit ? [{ label: t('home.terminalDetail'), value: `${pendingExit.agent_profile ? roleLabel(pendingExit.agent_profile, t, profiles) : t('common.default')} (${pendingExit.id})` }, { label: t('common.provider'), value: pendingExit.provider }] : []} confirmLabel={t('home.sendExit')} variant="warning" loading={!!exitingTerminal} onConfirm={handleExitTerminal} onCancel={() => setPendingExit(null)}/>
    <SessionDeletionDialog open={!!pendingDeleteSession} sessionId={pendingDeleteSession?.id} sessionName={pendingDeleteSession ? sessionDisplayName(pendingDeleteSession.name) : ''} statusLabel={pendingDeleteSession ? t(sessionStatusTranslationKey(pendingDeleteSession.status)) : ''} preflight={deletePreflight} loading={deletingSession} onConfirm={handleDeleteSession} onCancel={closeDeletion}/>
  </div>
  </WriterHistory.Provider>
}
