import { profileCaption } from '../profileCaption'
import { AgentContext, ProjectMark, RecordedTime, SessionWorkspace, WriterHistory } from './WorkspaceInfo'
import { lazy, Suspense, useState, useEffect, useRef } from 'react'
import { useStore } from '../store'
import { AgentSummary, AgentProfileInfo, OwnerLaunchGrant, Project, ProviderInfo, SessionSummary, TerminalMeta, api } from '../api'
import { Bot, Copy, Send, Play, Trash2, ChevronRight, Terminal as TermIcon, Monitor, Package, FolderOpen, Search, Mail, Plus, LogOut, FileText, X, LoaderCircle, ShieldAlert, History } from 'lucide-react'
import { useDialogFocus } from './useDialogFocus'
import { ConfirmModal } from './ConfirmModal'
import { InboxPanel, inboxTarget, type InboxTarget } from './InboxPanel'
import { allowsProviderChoice, useAgentLaunch } from './AgentProviderFields'
import { StatusBadge, lifecycleBadgeStatus, sessionStatusTranslationKey, statusTranslationKey } from './StatusBadge'
import { OutputViewer } from './OutputViewer'
import { ProfilePicker } from './ProfilePicker'
import { ProjectPicker } from './ProjectPicker'
import { AgentViewMode, AgentFilterState, type HomeAgentFilter, applyAgentFilterState, parseAgentFilterState } from '../agentFilters'
import { sessionDisplayName } from '../sessionDisplayName'
import { useProviderConnections } from '../providerConnections'
import { useAgentSummaryFeed, useNearViewport, useDebouncedSearch, useSessionSummaryFeed } from '../uiReadModels'
import { AgentViewControls, type AgentViewLayout } from './AgentViewControls'
import { useI18n, type TranslationKey } from '../i18n'
import { ProviderOutcomeNotice } from './ProviderOutcomeNotice'
import { RecoveryTakeoverAction } from './RecoveryTakeoverAction'
import { OwnerDecision } from './OwnerDecision'
import { WorkflowRecoveryNotice } from './WorkflowRecoveryNotice'
import { useRecoveryTakeoverCapabilities } from '../recoveryCapabilities'
import { InteractionHistoryDrawer } from './InteractionHistoryDrawer'
import { useSessionDeletion } from './useSessionDeletion'
import { SessionDeletionDialog } from './SessionDeletionDialog'

const TerminalView = lazy(() => import('./TerminalView').then(module => ({ default: module.TerminalView })))

const FALLBACK_PROVIDERS = ['kiro_cli', 'claude_code', 'q_cli', 'codex', 'gemini_cli', 'kimi_cli', 'copilot_cli']

const UNAVAILABLE_PROVIDER_FALLBACK = FALLBACK_PROVIDERS.map(name => ({
  name,
  binary: null,
  installed: false,
  available: false,
  availability: 'UNKNOWN' as const,
}))

const SOURCE_LABELS: Record<string, TranslationKey> = {
  'built-in': 'profiles.source.builtIn',
  'local': 'profiles.source.local',
}

const HOME_FILTER_KEYS: Record<HomeAgentFilter, TranslationKey> = {
  all: 'agents.home.all',
  active: 'agents.home.active',
  waiting: 'agents.home.waiting',
  owner_gate: 'agents.home.attention',
  cancelled: 'agents.home.cancelled',
  completed: 'agents.home.completed',
}

function XHighAuthorizationBlock({ confirmed, operatorSecret, onConfirmedChange, onOperatorSecretChange }: {
  confirmed: boolean
  operatorSecret: string
  onConfirmedChange: (confirmed: boolean) => void
  onOperatorSecretChange: (secret: string) => void
}) {
  const { t } = useI18n()
  return <div role="alert" className="rounded-lg border border-amber-500/50 bg-amber-950/30 p-3 text-sm text-amber-100">
    <div className="flex items-start gap-2"><ShieldAlert size={18} className="mt-0.5 shrink-0 text-amber-300"/><div><p className="font-semibold">{t('agents.xhighTitle')}</p><p className="mt-1 text-xs text-amber-200/80">{t('agents.xhighHelp')}</p></div></div>
    <label className="mt-3 flex min-h-11 items-center gap-2 text-xs"><input aria-label={t('agents.xhighConfirmAria')} type="checkbox" checked={confirmed} onChange={event => onConfirmedChange(event.target.checked)}/>{t('agents.xhighConfirm')}</label>
    <label className="mt-2 block text-xs text-amber-200/80">{t('agents.operatorSecret')}<input aria-label={t('agents.operatorSecret')} type="password" autoComplete="current-password" value={operatorSecret} onChange={event => onOperatorSecretChange(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-amber-700/60 bg-gray-950 px-3 text-sm text-gray-100 focus:border-amber-400 focus:outline-none"/></label>
  </div>
}

function authorizeOwnerLaunch({ selectedProfile, provider, workingDirectory, requestedSessionName, projectId, confirmed, operatorSecret, authorizationError }: {
  selectedProfile: AgentProfileInfo | undefined
  provider: string
  workingDirectory?: string
  requestedSessionName?: string
  projectId?: string
  confirmed: boolean
  operatorSecret: string
  authorizationError: string
}): Promise<OwnerLaunchGrant> | undefined {
  if (!selectedProfile?.owner_authorization_required) return undefined
  if (!confirmed || !operatorSecret) throw new Error(authorizationError)
  return api.createOperatorSession(operatorSecret).then(() => api.createXHighGrant({
    agent_profile: selectedProfile.name,
    provider,
    working_directory: workingDirectory,
    requested_session_name: requestedSessionName,
    project_id: projectId,
    launch_mode: 'existing_session',
    confirmed: true,
  }))
}

function toggleFilter(values: string[], value: string): string[] {
  return values.includes(value) ? values.filter(item => item !== value) : [...values, value]
}

function terminalBadgeStatus(status: AgentSummary | null): string | null {
  return status ? lifecycleBadgeStatus(status.workflow_state, status.activity, status.lifecycle, status.execution_state) : null
}

function toTerminalMeta(agent: AgentSummary): TerminalMeta {
  return { id: agent.id, tmux_session: agent.session_name, tmux_window: agent.name, provider: agent.provider, agent_profile: agent.agent_profile, last_active: agent.last_active, lifecycle: agent.lifecycle, project_id: agent.projectId, project_name: agent.project_name, project_path: agent.project_path }
}

export function AgentPanel({
  navigationSearch = window.location.search,
  navigationIntent = null,
  onNavigationSearchChange,
  onNavigationIntentConsumed,
}: {
  navigationSearch?: string
  onNavigationSearchChange?: (search: string) => void
  navigationIntent?: 'create-session' | null
  onNavigationIntentConsumed?: () => void
}) {
  const { createSession, showSnackbar } = useStore()
  const { t } = useI18n()
  const [activeSession, setActiveSession] = useState<string | null>(null)
  const [profile, setProfile] = useState('')
  const [creating, setCreating] = useState(false)
  const creatingRef = useRef(false)
  const workContextRequestRef = useRef<{ key: string; id: string } | null>(null)
  const [liveTerminal, setLiveTerminal] = useState<AgentSummary | null>(null)
  const [focusComposer, setFocusComposer] = useState(true)
  const [pendingLaunch, setPendingLaunch] = useState<string | null>(null)
  const sessionAgents = useRef<HTMLDivElement>(null)
  const [profiles, setProfiles] = useState<AgentProfileInfo[]>([])
  const [loadingProfiles, setLoadingProfiles] = useState(true)
  const [providers, setProviders] = useState<ProviderInfo[]>([])
  const [projects, setProjects] = useState<Project[]>([])

  useEffect(() => {
    api.listProviders()
      .then(setProviders)
      .catch(() => {})
  }, [])
  const [pendingClose, setPendingClose] = useState<TerminalMeta | null>(null)
  const [closingTerminal, setClosingTerminal] = useState<string | null>(null)
  const [sessionSearch, setSessionSearch] = useState('')
  const [sessionAgentViews, setSessionAgentViews] = useState<Record<string, AgentViewLayout>>({})
  const initialFilters = parseAgentFilterState(navigationSearch)
  const [agentViewMode, setAgentViewMode] = useState<AgentViewMode>(initialFilters.view)
  const [providerStatusFilters, setProviderStatusFilters] = useState<string[]>(initialFilters.providerStatuses)
  const [workflowStatusFilters, setWorkflowStatusFilters] = useState<string[]>(initialFilters.workflowStates)
  const [profileFilters, setProfileFilters] = useState<string[]>(initialFilters.profiles)
  const [homeFilter, setHomeFilter] = useState(initialFilters.homeFilter)
  const [inboxTerminal, setInboxTerminal] = useState<InboxTarget | null>(null)
  const [interactionTarget, setInteractionTarget] = useState<{ sessionId: string; sessionName: string; terminalId?: string; initialMode?: 'history' } | null>(null)
  const [projectChoice, setProjectChoice] = useState<string | null>(null)
  const projectId = projectChoice ?? projects.find(project => project.isDefault)?.projectId ?? ''
  const [projectState, setProjectState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [projectAttempt, setProjectAttempt] = useState(0)
  const [sessionRootWorkDir, setSessionRootWorkDir] = useState<string | null>(null)
  const [showAddAgent, setShowAddAgent] = useState(false)
  const [addProfile, setAddProfile] = useState('')
  const [addProjectId, setAddProjectId] = useState('')
  const [addOwnerConfirmed, setAddOwnerConfirmed] = useState(false)
  const [addOperatorSecret, setAddOperatorSecret] = useState('')
  const [addError, setAddError] = useState<string | null>(null)
  const addingRef = useRef(false)
  const [addingAgent, setAddingAgent] = useState(false)
  const [pendingExit, setPendingExit] = useState<TerminalMeta | null>(null)
  const [exitingTerminal, setExitingTerminal] = useState<string | null>(null)
  const [outputTerminalId, setOutputTerminalId] = useState<string | null>(null)
  const [showSpawnModal, setShowSpawnModal] = useState(false)
  const connections = useProviderConnections(showSpawnModal || showAddAgent)
  const launchProviders = providers.length ? providers : UNAVAILABLE_PROVIDER_FALLBACK
  const selectedSpawnProfile = profiles.find(item => item.name === profile.trim())
  const selectedAddProfile = profiles.find(item => item.name === addProfile.trim())
  const spawn = useAgentLaunch(selectedSpawnProfile, launchProviders, connections, true)
  const add = useAgentLaunch(selectedAddProfile, launchProviders, connections, false)
  const provider = spawn.provider
  const addProvider = add.provider
  const chooseProfile = (name: string) => {
    if (name !== profile) spawn.reset(true)
    setProfile(name)
    setSpawnError(null)
  }
  const profileBox = useRef<HTMLDivElement>(null)
  const spawnDialog = useRef<HTMLDivElement>(null)
  const spawnClose = useRef<HTMLButtonElement>(null)
  const [sessionName, setSessionName] = useState('')
  const [spawnError, setSpawnError] = useState<string | null>(null)
  const [ownerConfirmed, setOwnerConfirmed] = useState(false)
  const [operatorSecret, setOperatorSecret] = useState('')
  const dismissSpawn = () => {
    if (creatingRef.current) return
    setShowSpawnModal(false)
    setOwnerConfirmed(false)
    setOperatorSecret('')
    setSpawnError(null)
  }
  useDialogFocus(spawnDialog, spawnClose, showSpawnModal, dismissSpawn)
  useEffect(() => {
    setOwnerConfirmed(false)
    setOperatorSecret('')
  }, [profile, provider, projectId])
  const [recoveryRefreshKey, setRecoveryRefreshKey] = useState(0)
  const consumedNavigationIntent = useRef<'create-session' | null>(null)
  const sessionFeed = useSessionSummaryFeed(useDebouncedSearch(sessionSearch), agentViewMode === 'sessions')
  const activeSessionRecord = sessionFeed.items.find(session => session.id === activeSession) || null
  const activeSessionIdentifier = activeSessionRecord?.id || null
  const activeSessionFeed = useAgentSummaryFeed(
    { sessionId: activeSession || undefined },
    agentViewMode === 'sessions' && activeSession !== null,
  )
  const filteredAgentFeed = useAgentSummaryFeed(
    agentViewMode === 'profiles'
      ? { profiles: profileFilters }
      : { activities: providerStatusFilters, workflowStates: workflowStatusFilters, homeFilter },
    agentViewMode !== 'sessions',
  )
  const recoveryAgents = agentViewMode === 'sessions' ? activeSessionFeed.items : filteredAgentFeed.items
  const recoveryCapabilities = useRecoveryTakeoverCapabilities(recoveryAgents, recoveryRefreshKey)
  const sessionSentinelRef = useNearViewport(sessionFeed.loadMore, sessionFeed.nextOffset !== null && !sessionFeed.loading)
  const activeAgentSentinelRef = useNearViewport(activeSessionFeed.loadMore, activeSessionFeed.nextOffset !== null && !activeSessionFeed.loading)
  const filteredAgentSentinelRef = useNearViewport(filteredAgentFeed.loadMore, filteredAgentFeed.nextOffset !== null && !filteredAgentFeed.loading)

  useEffect(() => {
    if (!pendingLaunch) return
    const cancel = () => setPendingLaunch(null)
    if (pendingLaunch !== activeSession || agentViewMode !== 'sessions' || sessionFeed.error || activeSessionFeed.error) {
      cancel()
      return
    }
    const first = sessionAgents.current?.querySelector<HTMLElement>('[data-agent]')
    if (first?.dataset.session === pendingLaunch) {
      cancel()
      first.focus({ preventScroll: true })
      first.scrollIntoView?.({ block: 'center', inline: 'nearest' })
      return
    }
    // A delayed response must not take focus back from the next action.
    document.addEventListener('pointerdown', cancel, true)
    document.addEventListener('keydown', cancel, true)
    return () => {
      document.removeEventListener('pointerdown', cancel, true)
      document.removeEventListener('keydown', cancel, true)
    }
  }, [pendingLaunch, activeSession, activeSessionRecord, activeSessionFeed.items, activeSessionFeed.error, agentViewMode, sessionFeed.error])

  useEffect(() => {
    const filters = parseAgentFilterState(navigationSearch)
    setAgentViewMode(filters.view)
    setProviderStatusFilters(filters.providerStatuses)
    setWorkflowStatusFilters(filters.workflowStates)
    setProfileFilters(filters.profiles)
    setHomeFilter(filters.homeFilter)
  }, [navigationSearch])

  const updateUrlFilters = (next: Partial<AgentFilterState>) => {
    const filters: AgentFilterState = {
      view: agentViewMode,
      providerStatuses: providerStatusFilters,
      workflowStates: workflowStatusFilters,
      profiles: profileFilters,
      homeFilter,
      ...next,
    }
    const url = new URL(window.location.href)
    url.search = applyAgentFilterState(url.searchParams, filters).toString()
    window.history.pushState({}, '', url)
    onNavigationSearchChange?.(url.search)
  }

  const setView = (view: AgentViewMode) => {
    if (view === agentViewMode) return
    setAgentViewMode(view)
    updateUrlFilters({ view })
  }

  const handleDeleteTerminal = async () => {
    if (!pendingClose) return
    const id = pendingClose.id
    setClosingTerminal(id)
    try {
      await api.deleteTerminal(id)
      if (liveTerminal?.id === id) setLiveTerminal(null)
      activeSessionFeed.reload()
      filteredAgentFeed.reload()
      sessionFeed.reload()
      showSnackbar({ type: 'success', message: t('agents.deleted', { id }) })
    } catch (error: any) {
      showSnackbar({ type: 'error', message: error.message || t('agents.closeFailed', { id }) })
    }
    setClosingTerminal(null)
    setPendingClose(null)
  }

  const {
    pendingDeleteSession, deletePreflight, checkingSession, deletingSession,
    handleDeleteSession, openDeleteSession, closeDeletion,
  } = useSessionDeletion(id => {
    setActiveSession(current => current === id ? null : current)
    sessionFeed.reload()
    filteredAgentFeed.reload()
  })

  const handleExitTerminal = async () => {
    if (!pendingExit) return
    const id = pendingExit.id
    setExitingTerminal(id)
    try {
      const result = await api.exitTerminal(id)
      if (!result.success) {
        showSnackbar({ type: 'error', message: result.message })
        return
      }
      activeSessionFeed.reload()
      filteredAgentFeed.reload()
      sessionFeed.reload()
      showSnackbar({ type: 'success', message: result.message })
      setPendingExit(null)
    } catch (error: any) {
      showSnackbar({ type: 'error', message: error.message || t('agents.exitFailed', { id }) })
    } finally {
      setExitingTerminal(null)
    }
  }

  useEffect(() => {
    api.listProfiles()
      .then(p => { setProfiles(p); setLoadingProfiles(false) })
      .catch(() => setLoadingProfiles(false))
  }, [])

  useEffect(() => {
    let active = true
    setProjectState('loading')
    api.listProjects().then(items => {
      if (!active) return
      setProjects(items)
      setProjectState('ready')
    }).catch(() => {
      if (active) setProjectState('error')
    })
    return () => { active = false }
  }, [projectAttempt])

  const projectNotice = projectState === 'error' ? (
    <div role="alert" className="mt-1 text-xs text-amber-300">
      {t('agents.projectsFailed')}
      <button type="button" onClick={() => setProjectAttempt(value => value + 1)} className="ml-2 min-h-10 underline">{t('common.retry')}</button>
    </div>
  ) : projectState === 'loading' ? (
    <p role="status" className="mt-1 text-xs text-gray-400">{t('agents.loadingProjects')}</p>
  ) : null

  const handleCreate = async () => {
    if (spawnDisabled || creatingRef.current) return
    creatingRef.current = true
    setSpawnError(null)
    setCreating(true)
    try {
      const selectedSessionName = sessionName.trim().replace(/\./g, '_') || undefined
      const workContextRequestKey = projectId
        ? JSON.stringify([projectId, provider, profile.trim(), selectedSessionName || '', spawn.selection])
        : null
      if (
        workContextRequestKey
        && workContextRequestRef.current?.key !== workContextRequestKey
      ) {
        workContextRequestRef.current = {
          key: workContextRequestKey,
          id: crypto.randomUUID(),
        }
      }
      const workContextRequestId = workContextRequestKey
        ? workContextRequestRef.current?.id
        : undefined
      const selectedProfile = profiles.find(item => item.name === profile.trim())
      let ownerGrant
      if (selectedProfile?.owner_authorization_required) {
        if (!ownerConfirmed || !operatorSecret) {
          throw new Error(t('agents.xhighError'))
        }
        await api.createOperatorSession(operatorSecret)
        ownerGrant = await api.createXHighGrant({
          agent_profile: profile.trim(),
          provider,
          requested_session_name: selectedSessionName,
          project_id: projectId || undefined,
          launch_mode: 'new_session',
          confirmed: true,
        })
      }
      let createdId
      if (ownerGrant) {
        createdId = await createSession(provider, profile.trim(), selectedSessionName, undefined, projectId, ownerGrant, workContextRequestId)
      } else if (spawn.selection) {
        createdId = await createSession(provider, profile.trim(), selectedSessionName, undefined, projectId || undefined, undefined, workContextRequestId, spawn.selection)
      } else if (projectId) {
        createdId = await createSession(provider, profile.trim(), selectedSessionName, undefined, projectId, undefined, workContextRequestId)
      } else {
        createdId = await createSession(provider, profile.trim(), selectedSessionName, undefined)
      }
      if (createdId) {
        setPendingLaunch(createdId)
        setShowAddAgent(false)
        resetAddAuthorization()
        setSessionSearch('')
        setView('sessions')
        setActiveSession(createdId)
      }
      setShowSpawnModal(false)
      workContextRequestRef.current = null
      setProfile('')
      setSessionName('')
      setOwnerConfirmed(false)
      setOperatorSecret('')
      sessionFeed.reload()
    } catch (e: any) {
      setSpawnError(e.message || t('agents.createFailed'))
    } finally {
      creatingRef.current = false
      setCreating(false)
    }
  }

  const openSpawnModal = () => {
    spawn.reset()
    setProjectChoice(null)
    setSpawnError(null)
    setShowSpawnModal(true)
    setOwnerConfirmed(false)
    setOperatorSecret('')
  }

  useEffect(() => {
    if (navigationIntent !== 'create-session') {
      consumedNavigationIntent.current = null
      return
    }
    if (consumedNavigationIntent.current === navigationIntent) return
    consumedNavigationIntent.current = navigationIntent
    openSpawnModal()
    onNavigationIntentConsumed?.()
  }, [navigationIntent, onNavigationIntentConsumed])

  const selectedSpawnProject = projects.find(project => project.projectId === projectId)
  const privilegedSpawn = selectedSpawnProfile?.owner_authorization_required === true
  const spawnDisabled = spawn.blocked || projectState !== 'ready' || !profile.trim() || creating || (privilegedSpawn && (!ownerConfirmed || !operatorSecret))

  const openTerminal = (terminal: AgentSummary, composer = true) => {
    setFocusComposer(composer)
    setLiveTerminal(terminal)
  }

  const currentSessionWorkingDirectory = sessionRootWorkDir || ''
  const selectedAddProject = projects.find(item => item.projectId === addProjectId)
  const resolvedAddWorkingDirectory = selectedAddProject?.path || currentSessionWorkingDirectory
  const privilegedAdd = selectedAddProfile?.owner_authorization_required === true

  const resetAddAuthorization = () => {
    setAddOwnerConfirmed(false)
    setAddOperatorSecret('')
    setAddError(null)
  }

  const openAddAgent = () => {
    add.reset()
    setAddProfile('')
    // Add Agent inherits server-side session/cwd context unless the user
    // deliberately picks a project.  A global default is not an explicit
    // override for an existing session.
    setAddProjectId('')
    resetAddAuthorization()
    setShowAddAgent(true)
  }

  useEffect(() => {
    if (!showAddAgent || !activeSessionIdentifier) {
      setSessionRootWorkDir(null)
      return
    }
    let disposed = false
    setSessionRootWorkDir(null)
    api.getSessionWorkingDirectory(activeSessionIdentifier)
      .then(result => { if (!disposed) setSessionRootWorkDir(result.working_directory) })
      .catch(() => { if (!disposed) setSessionRootWorkDir(null) })
    return () => { disposed = true }
  }, [showAddAgent, activeSessionIdentifier])

  const handleAddAgent = async () => {
    if (addingRef.current || add.blocked || projectState !== 'ready' || !addProfile.trim() || !activeSessionIdentifier || activeSessionRecord?.status !== 'active') return
    addingRef.current = true
    setAddingAgent(true)
    setAddError(null)
    try {
      const authorization = authorizeOwnerLaunch({
        selectedProfile: selectedAddProfile,
        provider: addProvider,
        workingDirectory: resolvedAddWorkingDirectory || undefined,
        requestedSessionName: activeSessionIdentifier,
        projectId: addProjectId || undefined,
        confirmed: addOwnerConfirmed,
        operatorSecret: addOperatorSecret,
        authorizationError: t('agents.xhighError'),
      })
      const ownerGrant = authorization ? await authorization : undefined
      if (ownerGrant) {
        await api.addTerminalToSession(activeSessionIdentifier, addProvider, addProfile.trim(), resolvedAddWorkingDirectory || undefined, addProjectId || undefined, ownerGrant)
      } else if (add.selection) {
        await api.addTerminalToSession(activeSessionIdentifier, addProvider, addProfile.trim(), resolvedAddWorkingDirectory || undefined, addProjectId || undefined, undefined, add.selection)
      } else if (addProjectId) {
        await api.addTerminalToSession(activeSessionIdentifier, addProvider, addProfile.trim(), resolvedAddWorkingDirectory || undefined, addProjectId)
      } else {
        await api.addTerminalToSession(activeSessionIdentifier, addProvider, addProfile.trim(), resolvedAddWorkingDirectory || undefined)
      }
      showSnackbar({ type: 'success', message: t('agents.added') })
      setShowAddAgent(false)
      setAddProfile('')
      resetAddAuthorization()
      activeSessionFeed.reload()
      filteredAgentFeed.reload()
      sessionFeed.reload()
    } catch (e: any) {
      const message = e.message || t('agents.addFailed')
      setAddError(message)
      showSnackbar({ type: 'error', message })
    } finally {
      addingRef.current = false
      setAddingAgent(false)
    }
  }

  const quickProfiles = connections.data ? profiles.filter(allowsProviderChoice) : profiles.slice(0, 12)
  const providerStatusChoices = filteredAgentFeed.latestPage?.facets.activities || []
  const workflowStatusChoices = filteredAgentFeed.latestPage?.facets.workflow_states || []
  const canonicalProfileNames = filteredAgentFeed.latestPage?.facets.profiles || profiles.map(item => item.name)
  const matchingAgents = filteredAgentFeed.items
  const matchingSessionIds = Array.from(new Set(matchingAgents.map(item => item.session_id)))
  const hasActiveFilters = agentViewMode === 'statuses'
    ? providerStatusFilters.length > 0 || workflowStatusFilters.length > 0 || homeFilter !== null
    : profileFilters.length > 0
  const clearCurrentFilters = () => {
    if (agentViewMode === 'statuses') {
      setProviderStatusFilters([])
      setWorkflowStatusFilters([])
      setHomeFilter(null)
      updateUrlFilters({ providerStatuses: [], workflowStates: [], homeFilter: null })
    }
    if (agentViewMode === 'profiles') {
      setProfileFilters([])
      updateUrlFilters({ profiles: [] })
    }
  }

  const renderAgentCard = (terminal: AgentSummary, sessionName?: string, grid = false) => {
    const workspaceUnavailable = terminal.workspace_state === 'retired' || terminal.workspace_state === 'retiring'
    const terminalClosed = terminal.lifecycle === 'exited' || terminal.lifecycle === 'recovery_fenced'
    const terminalBlocked = workspaceUnavailable ? t('agents.openComposerUnavailable') : terminalClosed ? t('agents.terminalEnded') : undefined
    const recoveryCapability = recoveryCapabilities[terminal.id]
    return (
    <div key={terminal.id} data-agent={terminal.id} data-session={terminal.session_id} tabIndex={-1} data-testid={`agent-detail-card-${terminal.id}`} className="agent-detail-card bg-gray-900/50 border border-gray-700/30 rounded-lg p-3 space-y-2">
      <div className={`flex flex-col justify-between gap-3 ${grid ? '' : 'xl:flex-row xl:items-center'}`}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          <TermIcon size={14} className="text-gray-400" />
          <span className="text-sm font-mono text-gray-300 truncate min-w-0 max-w-full" data-tip={terminal.id}>{terminal.id}</span>
          <StatusBadge status={terminalBadgeStatus(terminal)} />
          <span className="text-xs text-gray-500 truncate max-w-full" data-tip={terminal.provider}>{terminal.provider}</span>
          {terminal.model && <span className="max-w-full truncate text-xs text-gray-400" data-tip={terminal.model}>{terminal.model}</span>}
          {terminal.agent_profile && <span className="text-xs text-emerald-400 truncate max-w-full" data-tip={terminal.agent_profile}>{terminal.agent_profile}</span>}
          {sessionName && <span className="text-xs text-gray-600 truncate max-w-full" data-tip={sessionDisplayName(sessionName)}>{t('agents.sessionLabel', { name: sessionDisplayName(sessionName) })}</span>}
        </div>
        <div role="group" aria-label={t('agents.actions')} data-testid={`agent-actions-${terminal.id}`} className="agent-action-strip ml-auto grid h-11 max-w-full shrink-0 self-end">
          <button type="button" aria-label={t('interactions.action')} onClick={() => setInteractionTarget({ sessionId: terminal.session_id, sessionName: terminal.session_name, terminalId: terminal.id })} className="agent-action-secondary flex h-11 min-w-0 items-center justify-center gap-2 rounded-lg bg-gray-700 px-0 text-xs font-medium text-white transition-colors hover:bg-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300" data-tip={t('interactions.action')}><History size={14} className="shrink-0"/><span className="agent-action-label">{t('interactions.history')}</span></button>
          <button type="button" aria-label={t('agents.viewInbox')} onClick={() => setInboxTerminal(inboxTarget(terminal))} className="agent-action-secondary flex h-11 min-w-0 items-center justify-center gap-2 rounded-lg bg-gray-700 px-0 text-xs font-medium text-white transition-colors hover:bg-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300" data-tip={t('agents.viewInbox')}><Mail size={14} className="shrink-0"/><span className="agent-action-label">{t('agents.inbox')}</span></button>
          <button type="button" aria-label={t('agents.viewOutput')} onClick={() => setOutputTerminalId(terminal.id)} className="agent-action-secondary flex h-11 min-w-0 items-center justify-center gap-2 rounded-lg bg-gray-700 px-0 text-xs font-medium text-white transition-colors hover:bg-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300" data-tip={t('agents.viewOutput')}><FileText size={14} className="shrink-0"/><span className="agent-action-label">{t('agents.output')}</span></button>
          <button type="button" aria-label={terminalBlocked ?? t('agents.openLiveTerminal')} onClick={() => openTerminal(terminal, false)} disabled={Boolean(terminalBlocked)} className="flex h-11 min-w-0 items-center justify-center rounded-lg bg-emerald-600 text-white transition-colors hover:bg-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:cursor-not-allowed disabled:bg-gray-800 disabled:text-gray-500 disabled:opacity-60" data-tip={terminalBlocked ?? t('agents.openLiveTerminal')}><Monitor size={14}/></button>
          <button type="button" aria-label={exitingTerminal === terminal.id ? t('agents.exiting') : t('agents.gracefulExitTitle')} onClick={() => setPendingExit(toTerminalMeta(terminal))} disabled={exitingTerminal === terminal.id || terminal.lifecycle === 'exited' || terminal.lifecycle === 'recovery_fenced'} className="flex h-11 min-w-0 items-center justify-center rounded-lg bg-gray-800 text-amber-300 transition-colors hover:bg-amber-900/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 disabled:cursor-not-allowed disabled:bg-gray-800 disabled:text-gray-500 disabled:opacity-60" data-tip={t('agents.gracefulExitTitle')}><LogOut size={14}/></button>
          <button type="button" aria-label={closingTerminal === terminal.id ? t('agents.deleting') : t('agents.deleteTerminal')} onClick={() => setPendingClose(toTerminalMeta(terminal))} disabled={closingTerminal === terminal.id || terminal.lifecycle !== 'exited'} className="flex h-11 min-w-0 items-center justify-center rounded-lg bg-gray-800 text-red-300 transition-colors hover:bg-red-900/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:cursor-not-allowed disabled:bg-gray-800 disabled:text-gray-500 disabled:opacity-60" data-tip={terminal.lifecycle === 'exited' ? t('home.deleteExited') : t('home.exitBeforeDelete')}><Trash2 size={14}/></button>
        </div>
      </div>
      <AgentContext agent={terminal} parent={sessionName ? undefined : activeSessionRecord ?? undefined}/>
      <ProviderOutcomeNotice code={terminal.provider_outcome_code} />
      {!workspaceUnavailable && <OwnerDecision agent={terminal} onContinue={() => openTerminal(terminal)}/>}
      {!workspaceUnavailable && <div className="flex min-w-0 items-start justify-end gap-1">
        <div className="min-w-0 flex-1"><WorkflowRecoveryNotice agent={terminal} capability={recoveryCapability} /></div>
        {recoveryCapability?.eligible === true && <div data-testid={`agent-recovery-action-${terminal.id}`} className="shrink-0">
          <RecoveryTakeoverAction agent={terminal} capability={recoveryCapability} onCompleted={() => { setRecoveryRefreshKey(value => value + 1); activeSessionFeed.reload(); filteredAgentFeed.reload(); sessionFeed.reload() }} iconOnly className="flex h-11 w-11 items-center justify-center rounded-lg bg-indigo-700 text-white transition-colors hover:bg-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"/>
        </div>}
      </div>}
      {terminal.launch_worktree && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-gray-400"
          data-tip={workspaceUnavailable ? t('agents.workspaceRetiredHelp') : terminal.launch_worktree}>
          <FolderOpen size={14} className="shrink-0" />
          <span>{workspaceUnavailable ? t('agents.workspaceRemovedPath') : t(terminal.workspace_classification === 'managed_isolated' ? 'agents.isolatedWorkspace' : 'agents.legacyWorkspace')}</span>
          {!workspaceUnavailable && <>
            <code className="min-w-0 select-all break-all text-gray-300">{terminal.launch_worktree}</code>
            <button type="button" aria-label={t('space.copyPath')} data-tip={t('space.copyPath')}
              className="inline-grid size-11 shrink-0 place-items-center rounded-lg text-emerald-300 hover:bg-gray-700"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(terminal.launch_worktree!)
                  showSnackbar({ type: 'success', message: t('common.copied') })
                } catch {
                  showSnackbar({ type: 'error', message: t('interactions.copyFailed') })
                }
              }}><Copy size={15}/></button>
          </>}
        </div>
      )}
      {terminal.writable_work_context_id && <details className="text-xs text-gray-400">
        <summary className="min-h-11 cursor-pointer">{t('space.ids')}</summary>
        <p className="pb-2">{t('agents.writerAuthority')} <code className="select-all break-all">{terminal.writable_work_context_id}</code></p>
        {terminal.writer_authority_generation && <p className="pb-2">{t('space.writerId')} <code className="select-all break-all">{terminal.writer_authority_generation}</code></p>}
      </details>}
      {terminalClosed && !workspaceUnavailable
        ? <p className="text-sm text-gray-400">{t('agents.terminalEnded')}</p>
        : <button disabled={Boolean(terminalBlocked)} aria-label={terminalBlocked} data-tip={terminalBlocked} onClick={() => openTerminal(terminal)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 text-sm font-semibold text-gray-950 transition-colors hover:bg-emerald-300 disabled:cursor-not-allowed disabled:bg-gray-700 disabled:text-gray-300"><Send size={16}/>{workspaceUnavailable ? t('agents.workspaceRetired') : t('agents.openComposer')}</button>}
    </div>
    )
  }

  const renderSessionDetail = (session: SessionSummary) => (
    <div
      id={`session-detail-${session.id}`}
      data-testid={`agent-session-detail-${session.id}`}
      className="border-t border-gray-700/50 px-3 pb-3 pt-2 sm:px-5 sm:pb-5"
    >
      <div className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 [&_.session-workspace]:mb-0 [&_.session-workspace]:px-0">
        <h3 className="sr-only">
          {t('agents.terminalsIn', { name: sessionDisplayName(session.name) })}
        </h3>
        <SessionWorkspace session={session}/>
        <button
          onClick={showAddAgent ? () => { setShowAddAgent(false); resetAddAuthorization() } : openAddAgent}
          aria-expanded={showAddAgent}
          disabled={addingAgent || session.status !== 'active' || session.workspace_state === 'retired' || session.workspace_state === 'retiring'}
          className="ml-auto min-h-11 flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-200 hover:text-emerald-400 bg-gray-900/50 hover:bg-gray-900 border border-gray-700/50 hover:border-emerald-700/50 rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:text-gray-400"
          data-tip={session.workspace_state === 'retired' || session.workspace_state === 'retiring' ? t('agents.openComposerUnavailable') : session.status === 'active' ? t('agents.addAgentTitle') : t('agents.addAgentUnavailable')}
        >
          <Plus size={14} />
          {t('agents.addAgent')}
        </button>
      </div>

      {/* Add Agent Inline Form */}
      {showAddAgent && session.status === 'active' && session.workspace_state !== 'retired' && session.workspace_state !== 'retiring' && (
        <fieldset disabled={addingAgent} className="min-w-0 mb-4 p-3 sm:p-4 bg-gray-900/70 border border-gray-700/50 rounded-lg space-y-3">
          <p className="text-xs text-gray-500">
            {t('agents.addAgentHelp')}
          </p>
          <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
            <div className="min-w-0">
              <label className="block text-xs text-gray-500 mb-1">{t('agents.agentProfile')}</label>
              {profiles.length > 0 ? (
                <ProfilePicker
                  value={addProfile}
                  onChange={value => { if (value !== addProfile) add.reset(true); setAddProfile(value); resetAddAuthorization() }}
                  profiles={profiles}
                />
              ) : (
                <input
                  type="text"
                  aria-label={t('agents.agentProfile')}
                  value={addProfile}
                  onChange={e => { add.reset(true); setAddProfile(e.target.value); resetAddAuthorization() }}
                  placeholder={t('agents.profileExample')}
                  className="w-full bg-gray-900 border border-gray-700 text-gray-200 text-sm rounded-lg px-3 py-2.5 focus:border-emerald-500 focus:outline-none"
                />
              )}
            </div>
            {add.fields}
          </div>
          {privilegedAdd && (
            <XHighAuthorizationBlock confirmed={addOwnerConfirmed} operatorSecret={addOperatorSecret} onConfirmedChange={setAddOwnerConfirmed} onOperatorSecretChange={setAddOperatorSecret}/>
          )}
          <div>
            <label className="block text-xs text-gray-500 mb-1">{t('common.project')} <span className="text-gray-600">({t('common.optional')})</span></label>
            <ProjectPicker projects={projects} value={addProjectId} onChange={value => { setAddProjectId(value); resetAddAuthorization() }} disabled={projectState !== 'ready'} />
            {projectNotice || (projects.length === 0 && <p aria-live="polite" className="mt-1 text-xs text-amber-400">{t('agents.noProjectsLegacy')}</p>)}
            <p data-testid="add-agent-resolved-working-directory" className="mt-1 min-w-0 break-all font-mono text-xs text-gray-500">{resolvedAddWorkingDirectory || t('agents.serverDefault')}</p>
          </div>
          <button type="button" onClick={handleAddAgent}
            disabled={add.blocked || projectState !== 'ready' || !addProfile.trim() || addingAgent || (privilegedAdd && (!addOwnerConfirmed || !addOperatorSecret))}
            className="ml-auto flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40">
            <Plus size={14} aria-hidden="true" />
            {addingAgent ? t('agents.adding') : t('common.add')}
          </button>
          {addError && <div role="alert" className="whitespace-pre-line rounded-lg border border-red-700/50 bg-red-950/40 px-3 py-2 text-sm text-red-300">{addError}</div>}
        </fieldset>
      )}

      {activeSessionFeed.error && <p role="alert" className="text-xs text-red-300">{t('agents.refreshSessionFailed')}</p>}
      {activeSessionFeed.loading && activeSessionFeed.items.length === 0 ? <p className="text-sm text-gray-500">{t('agents.loading')}</p> : <div ref={sessionAgents} data-testid={`agent-session-agent-container-${session.id}`} className={sessionAgentViews[session.id] === 'grid' ? 'space-y-2 md:grid md:grid-cols-2 md:gap-2 md:space-y-0' : 'space-y-2'}>{activeSessionFeed.items.filter(terminal => terminal.session_id === session.id).map(terminal => renderAgentCard(terminal, undefined, sessionAgentViews[session.id] === 'grid'))}</div>}
      {activeSessionFeed.nextOffset !== null && <div ref={activeAgentSentinelRef} className="flex justify-center pt-3"><button type="button" onClick={activeSessionFeed.loadMore} disabled={activeSessionFeed.loading} className="min-h-10 rounded-lg border border-gray-700 px-4 text-xs text-gray-300 hover:border-emerald-700 disabled:opacity-40">{activeSessionFeed.loading ? t('common.loading') : t('agents.loadMore', { loaded: activeSessionFeed.items.length, total: activeSessionFeed.total })}</button></div>}
      {activeSessionFeed.limitReached && <p className="pt-3 text-center text-xs text-gray-500">{t('agents.sessionLimit')}</p>}
    </div>
  )

  return (
    <WriterHistory.Provider value={agent => setInteractionTarget({
      sessionId: agent.session_id, sessionName: agent.session_name, terminalId: agent.id, initialMode: 'history',
    })}>
    <div className="space-y-6">
      <div className="bg-gray-800/60 border border-gray-700/50 rounded-xl p-2" role="tablist" aria-label={t('agents.views')}>
        <div className="grid grid-cols-3 gap-1">
          {(['sessions', 'statuses', 'profiles'] as AgentViewMode[]).map(mode => (
            <button
              key={mode}
              role="tab"
              id={`agent-tab-${mode}`} aria-controls="agent-view-panel"
              tabIndex={agentViewMode === mode ? 0 : -1}
              onKeyDown={event => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
                event.preventDefault()
                const tabs = Array.from(event.currentTarget.parentElement!.querySelectorAll('button'))
                const index = tabs.indexOf(event.currentTarget)
                const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
                  : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
                tabs[next].focus()
                tabs[next].click()
              }}
              aria-selected={agentViewMode === mode}
              onClick={() => setView(mode)}
              className={`min-h-11 rounded-lg px-1 text-sm font-semibold transition-colors ${agentViewMode === mode ? 'bg-emerald-600 text-white' : 'text-gray-400 hover:bg-gray-700/60 hover:text-gray-200'}`}
            >
              {t(`agents.view.${mode}` as TranslationKey)}
            </button>
          ))}
        </div>
      </div>

      <div id="agent-view-panel" role="tabpanel" aria-labelledby={`agent-tab-${agentViewMode}`}>
      {/* Sessions List */}
      {agentViewMode === 'sessions' && <div className="bg-gray-800/60 border border-gray-700/50 rounded-xl p-3 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-1">
          <h2 className="text-xl font-bold text-white tracking-tight">
            {t('agents.sessionsTitle', { count: sessionFeed.total })}
          </h2>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
            {(sessionFeed.total > 3 || sessionSearch) && (
              <div className="relative w-full sm:w-auto">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500" />
                <input
                  type="text"
                  value={sessionSearch}
                  onChange={e => setSessionSearch(e.target.value)}
                  aria-label={t('agents.filterSessions')}
                  placeholder={t('agents.filterSessions')}
                  className="bg-gray-900 border border-gray-700 text-gray-200 text-xs rounded-lg pl-8 pr-3 py-2.5 w-full sm:w-48 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            )}
            <button
              onClick={openSpawnModal}
              className="min-h-11 justify-center flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
            >
              <Plus size={14} />
              {t('agents.createSession')}
            </button>
          </div>
        </div>
        {!activeSessionRecord && <p className="text-xs text-gray-500 mb-4">
          {t('agents.sessionsHelp')}
        </p>}
        {sessionFeed.error && <p role="alert" className="mb-3 text-xs text-red-300">{t('agents.refreshSessionsFailed')}</p>}
        {sessionFeed.loading && sessionFeed.items.length === 0 ? (
          <p className="text-gray-500 text-sm">{t('agents.loadingSessions')}</p>
        ) : sessionFeed.items.length === 0 ? (
          <p className="text-gray-500 text-sm">{t('agents.noSessions')}</p>
        ) : (
          <div className="space-y-2">
            {sessionFeed.items.map(s => {
              const expanded = activeSession === s.id
              const hasDetail = expanded
              const toggleSession = () => {
                setActiveSession(expanded ? null : s.id)
                setShowAddAgent(false)
                resetAddAuthorization()
              }
              const displayName = sessionDisplayName(s.name)
              return (
                <div
                  key={s.id}
                  data-testid={`agent-session-${s.id}`}
                  className={`rounded-lg transition-colors ${
                    expanded ? 'bg-emerald-900/30 border border-emerald-700/50' : 'bg-gray-900/50 border border-gray-700/30 hover:bg-gray-800/80'
                  }`}
                >
                  <div className="agent-session-heading flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 cursor-pointer" onClick={toggleSession}>
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={expanded}
                      aria-controls={hasDetail ? `session-detail-${s.id}` : undefined}
                      aria-label={t(expanded ? 'agents.collapse' : 'agents.expand', { name: displayName })}
                      onKeyDown={event => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          toggleSession()
                        }
                      }}
                      className="flex min-h-11 min-w-0 w-full cursor-pointer flex-wrap items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 sm:gap-3"
                    >
                      <ProjectMark session={s}/>
                      <span className="min-w-0 flex-1 basis-[calc(100%-3rem)] truncate text-base font-bold text-gray-100 sm:basis-[40%]" data-tip={displayName}>{displayName}</span>
                      {s.project_name && <span className="project-name max-w-full truncate text-xs" data-tip={s.project_name}>{s.project_name}</span>}
                      <RecordedTime record={s} session/>
                      <span data-testid={`agent-session-count-${s.id}`} className="shrink-0 text-xs text-gray-500">
                        {t('agents.count', { count: s.agent_count })}
                      </span>
                      {Boolean(s.current_queue_count) && <span data-testid={`agent-session-queue-count-${s.id}`} className="max-w-full break-words text-[11px] font-medium text-sky-300">{t('interactions.queueCount', { count: s.current_queue_count || 0 })}</span>}
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${s.status === 'active' ? 'bg-emerald-900/50 text-emerald-400' : 'bg-gray-700 text-gray-400'}`}>
                        {t(sessionStatusTranslationKey(s.status))}
                      </span>
                      {(s.workspace_state === 'retired' || s.workspace_state === 'retiring') && (
                        <span
                          className="shrink-0 rounded-full border border-gray-600 bg-gray-800 px-2 py-0.5 text-xs text-gray-300"
                          data-tip={t('agents.workspaceRetiredHelp')}
                        >
                          {t(s.workspace_state === 'retired' ? 'agents.workspaceRetired' : 'agents.workspaceRetiring')}
                        </span>
                      )}
                    </div>
                    <div data-testid={`agent-session-actions-${s.id}`} className="flex max-w-full flex-wrap items-center justify-end gap-1 self-end sm:self-auto sm:shrink-0" onClick={event => event.stopPropagation()}>
                      <AgentViewControls value={sessionAgentViews[s.id] || 'list'} onChange={value => setSessionAgentViews(current => ({ ...current, [s.id]: value }))} />
                      <button type="button" onClick={() => setInteractionTarget({ sessionId: s.id, sessionName: s.name })} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-800 hover:text-emerald-300" data-tip={t('interactions.action')} aria-label={t('interactions.action')}><History size={14}/><span className="ml-1.5 text-xs font-semibold">{t('interactions.history')}</span></button>
                      <button
                        onClick={event => { event.stopPropagation(); if (checkingSession !== s.id) void openDeleteSession(s) }}
                        className="min-w-11 min-h-11 inline-flex items-center justify-center text-gray-500 hover:text-red-400 transition-colors rounded-lg hover:bg-gray-800"
                        aria-disabled={checkingSession === s.id} aria-busy={checkingSession === s.id} aria-label={t('agents.deleteSession')} data-tip={t('agents.deleteSession')}
                      >
                        {checkingSession === s.id ? <LoaderCircle size={14} className="animate-spin"/> : <Trash2 size={14} />}
                      </button>
                      <button type="button" onClick={toggleSession} aria-expanded={expanded}
                        aria-controls={hasDetail ? `session-detail-${s.id}` : undefined}
                        aria-label={t(expanded ? 'agents.hideAgents' : 'agents.showAgents', { name: displayName })}
                        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-800 hover:text-white">
                        <ChevronRight aria-hidden="true" size={16} className={`transition-transform ${expanded ? 'rotate-90' : ''}`} />
                      </button>
                    </div>
                  </div>
                  {hasDetail && renderSessionDetail(s)}
                </div>
              )
            })}
            {sessionFeed.nextOffset !== null && <div ref={sessionSentinelRef} className="flex justify-center pt-3"><button type="button" onClick={sessionFeed.loadMore} disabled={sessionFeed.loading} className="min-h-11 rounded-lg border border-gray-700 px-5 text-xs text-gray-300 hover:border-emerald-700 disabled:opacity-40">{sessionFeed.loading ? t('common.loading') : t('agents.loadMoreSessions', { loaded: sessionFeed.items.length, total: sessionFeed.total })}</button></div>}
            {sessionFeed.limitReached && <p className="pt-3 text-center text-xs text-gray-500">{t('agents.matchedSessionLimit')}</p>}
          </div>
        )}
      </div>}

      {agentViewMode !== 'sessions' && (
        <div className="space-y-4">
          <div className="bg-gray-800/60 border border-gray-700/50 rounded-xl p-3 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-white tracking-tight">{t(agentViewMode === 'statuses' ? 'agents.statusFilters' : 'agents.profileFilters')}</h2>
                <p className="text-xs text-gray-500 mt-1">{t(agentViewMode === 'statuses' ? 'agents.statusFiltersHelp' : 'agents.profileFiltersHelp')}</p>
              </div>
              {hasActiveFilters && <button onClick={clearCurrentFilters} className="min-h-11 px-3 py-2 text-xs font-medium text-gray-300 border border-gray-700 rounded-lg hover:border-emerald-700 hover:text-emerald-400">{t('agents.clearFilters')}</button>}
            </div>
            {agentViewMode === 'statuses' ? (
              <div className="grid gap-4 md:grid-cols-3">
                <fieldset className="min-w-0">
                  <legend className="text-xs font-medium text-gray-400 mb-2">{t('agents.homeShortcut')}</legend>
                  <div className="flex flex-wrap gap-2" aria-label={t('agents.homeFilters')}>
                    {(Object.keys(HOME_FILTER_KEYS) as HomeAgentFilter[]).map(value => <button key={value} aria-pressed={homeFilter === value} onClick={() => { const next = homeFilter === value ? null : value; setHomeFilter(next); updateUrlFilters({ homeFilter: next }) }} className={`min-h-9 rounded-lg border px-3 text-xs ${homeFilter === value ? 'border-emerald-600 bg-emerald-900/30 text-emerald-300' : 'border-gray-700 bg-gray-900/50 text-gray-400 hover:text-gray-200'}`}>{t(HOME_FILTER_KEYS[value])}</button>)}
                  </div>
                </fieldset>
                <fieldset className="min-w-0">
                  <legend className="text-xs font-medium text-gray-400 mb-2">{t('agents.controlActivity')}</legend>
                  <div className="flex flex-wrap gap-2" aria-label={t('agents.activityFilters')}>
                    {providerStatusChoices.map(value => <button key={value} aria-pressed={providerStatusFilters.includes(value)} onClick={() => { const next = toggleFilter(providerStatusFilters, value); setProviderStatusFilters(next); updateUrlFilters({ providerStatuses: next }) }} className={`min-h-9 rounded-lg border px-3 text-xs ${providerStatusFilters.includes(value) ? 'border-emerald-600 bg-emerald-900/30 text-emerald-300' : 'border-gray-700 bg-gray-900/50 text-gray-400 hover:text-gray-200'}`}>{t(statusTranslationKey(value))}</button>)}
                    {!filteredAgentFeed.loading && providerStatusChoices.length === 0 && <span className="text-xs text-gray-500">{t('agents.noActivity')}</span>}
                  </div>
                </fieldset>
                <fieldset className="min-w-0">
                  <legend className="text-xs font-medium text-gray-400 mb-2">{t('agents.workflowState')}</legend>
                  <div className="flex flex-wrap gap-2" aria-label={t('agents.workflowFilters')}>
                    {workflowStatusChoices.map(value => <button key={value} aria-pressed={workflowStatusFilters.includes(value)} onClick={() => { const next = toggleFilter(workflowStatusFilters, value); setWorkflowStatusFilters(next); updateUrlFilters({ workflowStates: next }) }} className={`min-h-9 rounded-lg border px-3 text-xs ${workflowStatusFilters.includes(value) ? 'border-emerald-600 bg-emerald-900/30 text-emerald-300' : 'border-gray-700 bg-gray-900/50 text-gray-400 hover:text-gray-200'}`}>{t(statusTranslationKey(`WORKFLOW_${value}`))}</button>)}
                    {!filteredAgentFeed.loading && workflowStatusChoices.length === 0 && <span className="text-xs text-gray-500">{t('agents.noWorkflowStates')}</span>}
                  </div>
                </fieldset>
              </div>
            ) : (
              <fieldset>
                <legend className="text-xs font-medium text-gray-400 mb-2">{t('agents.profiles')}</legend>
                <div className="flex flex-wrap gap-2" aria-label={t('agents.profileFilterLabel')}>
                  {canonicalProfileNames.map(name => <button key={name} aria-pressed={profileFilters.includes(name)} onClick={() => { const next = toggleFilter(profileFilters, name); setProfileFilters(next); updateUrlFilters({ profiles: next }) }} className={`min-h-9 rounded-lg border px-3 text-xs ${profileFilters.includes(name) ? 'border-emerald-600 bg-emerald-900/30 text-emerald-300' : 'border-gray-700 bg-gray-900/50 text-gray-400 hover:text-gray-200'}`}>{name}</button>)}
                  {!loadingProfiles && canonicalProfileNames.length === 0 && <span className="text-xs text-gray-500">{t('agents.noProfiles')}</span>}
                </div>
              </fieldset>
            )}
          </div>

          <div className="bg-gray-800/60 border border-gray-700/50 rounded-xl p-3 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
              <h2 className="text-xl font-bold text-white tracking-tight">{t('agents.matching', { loaded: matchingAgents.length, total: filteredAgentFeed.total })}</h2>
              <p className="text-xs text-gray-500">{t('agents.loaded', { agents: matchingAgents.length, sessions: matchingSessionIds.length })}</p>
            </div>
            {filteredAgentFeed.error && <p role="alert" className="mb-3 text-xs text-red-300">{t('agents.refreshFailed')}</p>}
            {filteredAgentFeed.loading && matchingAgents.length === 0 ? <p className="text-sm text-gray-500">{t('agents.loading')}</p> : matchingAgents.length === 0 ? (
              <div className="py-6 text-center"><p className="text-sm text-gray-400">{t(hasActiveFilters ? 'agents.noFilterMatches' : 'agents.noneAvailable')}</p>{hasActiveFilters && <button onClick={clearCurrentFilters} className="mt-3 min-h-11 px-3 text-xs font-medium text-emerald-400 hover:text-emerald-300">{t('agents.clearFilters')}</button>}</div>
            ) : (
              <div className="space-y-4">
                {matchingSessionIds.map(sessionId => {
                  const sessionName = matchingAgents.find(item => item.session_id === sessionId)?.session_name || sessionId
                  return (
                  <section key={sessionId} className="space-y-2" aria-label={t('agents.matchingIn', { name: sessionDisplayName(sessionName) })}>
                    <h4 className="text-xs font-mono text-gray-500 truncate" data-tip={sessionDisplayName(sessionName)}>{sessionDisplayName(sessionName)}</h4>
                    {matchingAgents.filter(item => item.session_id === sessionId).map(item => renderAgentCard(item, sessionName))}
                  </section>
                  )
                })}
                {filteredAgentFeed.nextOffset !== null && <div ref={filteredAgentSentinelRef} className="flex justify-center pt-3"><button type="button" onClick={filteredAgentFeed.loadMore} disabled={filteredAgentFeed.loading} className="min-h-11 rounded-lg border border-gray-700 px-5 text-xs text-gray-300 hover:border-emerald-700 disabled:opacity-40">{filteredAgentFeed.loading ? t('common.loading') : t('agents.loadMore', { loaded: matchingAgents.length, total: filteredAgentFeed.total })}</button></div>}
                {filteredAgentFeed.limitReached && <p className="pt-3 text-center text-xs text-gray-500">{t('agents.matchingLimit')}</p>}
              </div>
            )}
          </div>
        </div>
      )}

      </div>

      {/* Inbox Panel */}
      {inboxTerminal && (
        <InboxPanel {...inboxTerminal} onClose={() => setInboxTerminal(null)} />
      )}

      {interactionTarget && <InteractionHistoryDrawer {...interactionTarget} onClose={() => setInteractionTarget(null)} />}

      {/* Live Terminal */}
      {liveTerminal && <Suspense fallback={null}>
        <TerminalView
          terminalId={liveTerminal.id}
          focusComposer={focusComposer}
          provider={liveTerminal.provider}
          model={liveTerminal.model}
          agentProfile={liveTerminal.agent_profile} inbox={inboxTarget(liveTerminal)}
          onClose={() => setLiveTerminal(null)}
        />
      </Suspense>}

      {/* Output Viewer Modal */}
      {outputTerminalId && (
        <OutputViewer
          terminalId={outputTerminalId}
          onClose={() => setOutputTerminalId(null)}
        />
      )}

      {/* Close Confirmation Modal */}
      <ConfirmModal
        open={!!pendingClose}
        title={t('agents.deleteTerminalTitle')}
        message={t('agents.deleteTerminalMessage')}
        details={pendingClose ? [
          { label: t('agents.terminalId'), value: pendingClose.id },
          { label: t('common.provider'), value: pendingClose.provider },
          { label: t('common.profile'), value: pendingClose.agent_profile || t('common.none') },
          { label: t('statistics.session'), value: sessionDisplayName(pendingClose.tmux_session) },
        ] : []}
        confirmLabel={t('agents.deleteTerminal')}
        variant="danger"
        loading={!!closingTerminal}
        onConfirm={handleDeleteTerminal}
        onCancel={() => setPendingClose(null)}
      />

      <SessionDeletionDialog
        open={!!pendingDeleteSession}
        sessionId={pendingDeleteSession?.id} sessionName={pendingDeleteSession ? sessionDisplayName(pendingDeleteSession.name) : ''}
        statusLabel={pendingDeleteSession ? t(sessionStatusTranslationKey(pendingDeleteSession.status)) : ''}
        preflight={deletePreflight}
        loading={deletingSession}
        onConfirm={handleDeleteSession}
        onCancel={closeDeletion}
      />

      {/* Finish confirmation modal */}
      <ConfirmModal
        open={!!pendingExit}
        title={t('agents.gracefulExit')}
        message={t('agents.gracefulExitMessage')}
        details={pendingExit ? [
          { label: t('agents.terminalId'), value: pendingExit.id },
          { label: t('common.provider'), value: pendingExit.provider },
          { label: t('common.profile'), value: pendingExit.agent_profile || t('common.none') },
          { label: t('statistics.session'), value: sessionDisplayName(pendingExit.tmux_session) },
        ] : []}
        confirmLabel={t('agents.sendExit')}
        variant="warning"
        loading={!!exitingTerminal}
        onConfirm={handleExitTerminal}
        onCancel={() => setPendingExit(null)}
      />

      {/* Create Session Modal */}
      {showSpawnModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={dismissSpawn} />
          <div
            ref={spawnDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="spawn-title"
            aria-busy={creating}
            className="relative mx-2 flex max-h-[calc(100dvh-1rem)] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-gray-700 bg-gray-800 shadow-2xl sm:mx-4 sm:max-h-[92dvh]"
          >
            <div className="min-h-0 overflow-y-auto overscroll-contain">
            {/* Modal header */}
            <div className="flex items-center justify-between gap-2 p-3 sm:p-5 border-b border-gray-700/50">
              <div>
                <h2 id="spawn-title" className="text-base font-semibold text-gray-200">{t('agents.createSession')}</h2>
                <p className="text-xs text-gray-500 mt-1">
                  {t(connections.data ? 'launch.chooseProfile' : 'agents.createDescription')}
                </p>
              </div>
              <button
                onClick={dismissSpawn}
                disabled={creating}
                ref={spawnClose}
                aria-label={t('agents.closeCreate')}
                className="inline-flex min-h-11 min-w-11 items-center justify-center text-gray-400 hover:text-gray-300 transition-colors rounded-lg hover:bg-gray-700/50"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal body */}
            <fieldset disabled={creating} className="min-w-0 space-y-4 p-3 sm:p-5">

              <div ref={profileBox}>
                <label className="block text-xs text-gray-500 mb-1">{t('agents.agentProfile')}</label>
                {loadingProfiles ? (
                  <div className="bg-gray-900 border border-gray-700 text-gray-500 text-sm rounded-lg px-3 py-2.5">{t('agents.loadingProfiles')}</div>
                ) : profiles.length > 0 ? (
                  <ProfilePicker
                    value={profile}
                    onChange={chooseProfile}
                    profiles={profiles}
                  />
                ) : (
                  <input
                    type="text"
                    aria-label={t('agents.agentProfile')}
                    value={profile}
                    onChange={e => chooseProfile(e.target.value)}
                    placeholder={t('agents.profileExample')}
                    className="w-full bg-gray-900 border border-gray-700 text-gray-200 text-sm rounded-lg px-3 py-2.5 focus:border-emerald-500 focus:outline-none"
                  />
                )}
              </div>

              {connections.data && !profile && quickProfiles.length > 0 && (
                <div role="group" aria-label={t('launch.quick')} className="grid gap-1.5 sm:grid-cols-3">
                  {quickProfiles.map(entry => (
                    <button type="button" key={entry.name}
                      className="flex min-h-11 min-w-0 flex-wrap items-center justify-between gap-x-2 rounded-lg border border-gray-600 bg-gray-900/40 px-2.5 py-2 text-left text-sm font-medium text-emerald-300 hover:border-emerald-500 sm:flex-col sm:items-start sm:gap-1"
                      onClick={() => {
                        chooseProfile(entry.name)
                        profileBox.current?.querySelector('button')?.focus()
                      }}>
                      {t(entry.name === 'code_supervisor' ? 'launch.supervisor' : entry.name === 'developer' ? 'launch.developer' : 'launch.reviewer')}
                      <code className="text-xs text-gray-400">{entry.name}</code>
                    </button>
                  ))}
                </div>
              )}
              {spawn.fields}

              {privilegedSpawn && (
                <div role="alert" className="rounded-lg border border-amber-500/50 bg-amber-950/30 p-3 text-sm text-amber-100">
                  <div className="flex items-start gap-2">
                    <ShieldAlert size={18} className="mt-0.5 shrink-0 text-amber-300" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">{t('agents.xhighTitle')}</p>
                      <p className="mt-1 text-xs text-amber-200/80">{t('agents.xhighHelp')}</p>
                    </div>
                  </div>
                  <label className="mt-3 flex min-h-11 items-center gap-2 text-xs">
                    <input aria-label={t('agents.xhighConfirmAria')} type="checkbox" checked={ownerConfirmed} onChange={event => setOwnerConfirmed(event.target.checked)} />
                    {t('agents.xhighConfirm')}
                  </label>
                  <label className="mt-2 block text-xs text-amber-200/80">{t('agents.operatorSecret')}
                    <input aria-label={t('agents.operatorSecret')} type="password" autoComplete="current-password" value={operatorSecret} onChange={event => setOperatorSecret(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-amber-700/60 bg-gray-950 px-3 text-sm text-gray-100 focus:border-amber-400 focus:outline-none" />
                  </label>
                </div>
              )}

              <div>
                <label className="block text-xs text-gray-500 mb-1">{t('agents.sessionName')} <span className="text-gray-600">({t('common.optional')})</span></label>
                <input
                  type="text"
                  aria-label={t('agents.sessionName')}
                  value={sessionName}
                  onChange={e => setSessionName(e.target.value.replace(/\./g, '_'))}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && !spawnDisabled) void handleCreate() }}
                  placeholder={t('agents.sessionNameExample')}
                  className="w-full bg-gray-900 border border-gray-700 text-gray-200 text-sm font-mono rounded-lg px-3 py-2.5 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs text-gray-500 mb-1">{t('common.project')} <span className="text-gray-600">({t('common.optional')})</span></label>
                <ProjectPicker projects={projects} value={projectId} onChange={setProjectChoice} disabled={projectState !== 'ready'} />
                {projectNotice || (selectedSpawnProject ? (
                  <div aria-live="polite" className="mt-1 space-y-1 text-xs text-gray-500"><p className="min-w-0 break-all"><span>{t('agents.projectSourceAuthority')}: </span><span className="font-mono" data-tip={selectedSpawnProject.path}>{selectedSpawnProject.path}</span></p><p className="text-emerald-400/80">{t('agents.managedWorkspaceHelp')}</p></div>
                ) : projects.length === 0 ? (
                  <p aria-live="polite" className="mt-1 text-xs text-amber-400">{t('agents.noProjectsDefault')}</p>
                ) : null)}
              </div>

              {/* Quick-pick profiles */}
              {!connections.data && connections.state !== 'loading' && quickProfiles.length > 0 && (
                <div>
                  <label className="block text-xs text-gray-500 mb-2">{t('agents.quickPick')}</label>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {quickProfiles.map(p => (
                      <button
                        key={`${p.source}-${p.name}`}
                        onClick={() => chooseProfile(p.name)}
                        aria-pressed={profile === p.name}
                        className={`text-left [overflow-wrap:anywhere] px-2.5 py-2 rounded-lg border text-xs transition-all ${
                          profile === p.name
                            ? 'bg-emerald-900/30 border-emerald-700/50 text-emerald-300'
                            : 'bg-gray-900/50 border-gray-700/30 hover:bg-gray-800/80 text-gray-300'
                        }`}
                      >
                        <span className="font-medium">{p.name}</span>
                        <span className="mt-1 block text-xs text-gray-400">{profileCaption(p) || t('common.noDescription')}</span>
                        <span className="mt-1 block text-[11px] text-gray-500">{SOURCE_LABELS[p.source] ? t(SOURCE_LABELS[p.source]) : p.source}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </fieldset>
            </div>

            {spawnError && (
              <div role="alert" className="mx-3 max-h-[24dvh] overflow-y-auto whitespace-pre-line [overflow-wrap:anywhere] rounded-lg border border-red-700/50 bg-red-950/40 px-3 py-2 text-sm text-red-300">
                {spawnError}
              </div>
            )}

            {/* Modal footer */}
            <div className="flex shrink-0 items-center justify-end gap-2 px-3 py-2 sm:p-4 border-t border-gray-700/50">
              <button
                onClick={dismissSpawn}
                disabled={creating}
                className="min-h-11 px-2 py-2 text-sm text-gray-400 hover:text-gray-200 transition-colors"
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={handleCreate}
                disabled={spawnDisabled}
                aria-busy={creating}
                className="flex min-h-11 items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-medium px-3 py-2.5 rounded-lg transition-colors"
              >
                {creating ? <LoaderCircle size={14} className="animate-spin" /> : <Play size={14} />}
                {creating ? t('agents.creating') : t('agents.create')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </WriterHistory.Provider>
  )
}
