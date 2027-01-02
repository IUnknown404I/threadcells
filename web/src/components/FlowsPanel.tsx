import { launchProfiles, roleLabel } from '../profileCaption'
import { useCallback, useState, useEffect, useRef } from 'react'
import { api, CaoApiError, Flow, AgentProfileInfo, Project, ProviderInfo } from '../api'
import { useStore } from '../store'
import { ConfirmModal } from './ConfirmModal'
import { Clock, Play, Trash2, Plus, ChevronDown, Loader2, Search, X } from 'lucide-react'
import { CustomSelect } from './CustomSelect'
import { ProfilePicker } from './ProfilePicker'
import { ProjectPicker } from './ProjectPicker'
import { useDialogFocus } from './useDialogFocus'
import { useAgentLaunch } from './AgentProviderFields'
import { useProviderConnections } from '../providerConnections'
import { useI18n, type TranslationKey } from '../i18n'
import { formatAbsoluteTimestamp, useTimeZone } from '../timeZone'

const SCHEDULE_PRESETS = [
  { labelKey: 'flows.every5' as TranslationKey, cron: '*/5 * * * *' },
  { labelKey: 'flows.every15' as TranslationKey, cron: '*/15 * * * *' },
  { labelKey: 'flows.hourly' as TranslationKey, cron: '0 * * * *' },
  { labelKey: 'flows.every6Hours' as TranslationKey, cron: '0 */6 * * *' },
  { labelKey: 'flows.daily9' as TranslationKey, cron: '0 9 * * *' },
  { labelKey: 'flows.weekdays9' as TranslationKey, cron: '0 9 * * mon-fri' },
  { labelKey: 'flows.weekly' as TranslationKey, cron: '0 9 * * mon' },
  { labelKey: 'flows.monthly' as TranslationKey, cron: '0 0 1 * *' },
]

const CUSTOM_CRON_VALUE = '__custom__'

function cronToLabel(cron: string, t: (key: TranslationKey) => string): string {
  const preset = SCHEDULE_PRESETS.find(p => p.cron === cron)
  return preset ? t(preset.labelKey) : cron
}

export function FlowsPanel() {
  const { locale, t } = useI18n()
  const { timeZone } = useTimeZone()
  const { showSnackbar } = useStore()

  // Flow list state
  const [flows, setFlows] = useState<Flow[]>([])
  const [loading, setLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [enabledFilter, setEnabledFilter] = useState<boolean | null>(null)
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [pending, setPending] = useState<Record<string, 'run' | 'toggle'>>({})
  const [loadError, setLoadError] = useState('')

  // Delete confirmation state
  const [pendingDelete, setPendingDelete] = useState<Flow | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Create modal state
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [askDiscard, setAskDiscard] = useState(false)
  const [createError, setCreateError] = useState('')
  const [optionsState, setOptionsState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [name, setName] = useState('')
  const [schedule, setSchedule] = useState('')
  const [scheduleMode, setScheduleMode] = useState<'preset' | 'custom'>('preset')
  const [agentProfile, setAgentProfile] = useState('')
  const [promptTemplate, setPromptTemplate] = useState('')
  const [creating, setCreating] = useState(false)
  const [projectId, setProjectId] = useState('')

  // Profiles & providers for dropdowns
  const [profiles, setProfiles] = useState<AgentProfileInfo[]>([])
  const [providers, setProviders] = useState<ProviderInfo[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const flowGenerationRef = useRef(0)
  const flowInFlightRef = useRef<number | null>(null)
  const flowControllerRef = useRef<AbortController | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)

  const fetchFlows = useCallback(async (supersede = false) => {
    if (flowInFlightRef.current !== null && !supersede) return
    if (supersede) flowControllerRef.current?.abort()
    const generation = ++flowGenerationRef.current
    const controller = new AbortController()
    flowControllerRef.current = controller
    flowInFlightRef.current = generation
    try {
      const data = await api.listFlows(controller.signal)
      if (generation !== flowGenerationRef.current) return
      setFlows(data)
      setLoadError('')
      setHasLoaded(true)
    } catch (reason) {
      if (generation === flowGenerationRef.current && (reason as { name?: string })?.name !== 'AbortError') {
        setLoadError(reason instanceof Error ? reason.message : 'FLOW_REFRESH_FAILED')
      }
    } finally {
      if (generation === flowGenerationRef.current) {
        flowInFlightRef.current = null
        flowControllerRef.current = null
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    void fetchFlows(true)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void fetchFlows()
    }, 5_000)
    const refresh = () => {
      if (document.visibilityState === 'visible') void fetchFlows()
    }
    document.addEventListener('visibilitychange', refresh)
    return () => {
      flowGenerationRef.current += 1
      flowControllerRef.current?.abort()
      flowControllerRef.current = null
      flowInFlightRef.current = null
      document.removeEventListener('visibilitychange', refresh)
      window.clearInterval(timer)
    }
  }, [fetchFlows])

  useEffect(() => {
    let disposed = false
    setOptionsState('loading')
    void Promise.all([api.listProfiles(), api.listProviders(), api.listProjects()])
      .then(([availableProfiles, availableProviders, availableProjects]) => {
        if (disposed) return
        setProfiles(launchProfiles(availableProfiles))
        setProviders(availableProviders)
        setProjects(availableProjects)
        setProjectId(current => current || availableProjects.find(project => project.isDefault)?.projectId || '')
        setOptionsState('ready')
      }).catch(() => { if (!disposed) setOptionsState('error') })
    return () => { disposed = true }
  }, [loadAttempt])

  const closeCreate = () => {
    if (creating) return
    if (name || schedule || agentProfile || promptTemplate) setAskDiscard(true)
    else setShowCreateModal(false)
  }
  useDialogFocus(dialogRef, nameRef, showCreateModal, creating ? undefined : closeCreate)

  const cleanName = name.trim()
  const nameError = !cleanName ? '' : flows.some(item => item.name === cleanName)
    ? t('flows.duplicateName')
    : cleanName === '.' || cleanName.includes('..') || /[\/\\\p{C}]/u.test(cleanName) || new TextEncoder().encode(cleanName).length > 247
      ? t('flows.invalidName') : ''
  const invalidSchedule = Boolean(schedule.trim()) && schedule.trim().split(/\s+/).length !== 5
  const connections = useProviderConnections(showCreateModal)
  const selectedProfile = profiles.find(profile => profile.name === agentProfile)
  const launch = useAgentLaunch(selectedProfile, providers, connections, true, true)
  const selectedProject = projects.find(item => item.projectId === projectId)
  const readyProvider = connections.state === 'ready' && !launch.blocked && Boolean(selectedProfile)
  const canCreate = optionsState === 'ready' && readyProvider && Boolean(
    cleanName && !nameError && schedule.trim() && !invalidSchedule && agentProfile.trim() && promptTemplate.trim()
  )
  const query = search.trim().toLocaleLowerCase()
  // Legacy rows can contain a fallback provider that the profile never used.
  const flowProvider = (flow: Flow) => {
    const profile = profiles.find(item => item.name === flow.agent_profile)
    return (!flow.selection && profile?.provider) || flow.provider
  }
  const visibleFlows = flows.filter(flow => {
    if (enabledFilter !== null && flow.enabled !== enabledFilter) return false
    return !query || [flow.name, flow.project_name, flow.selection?.model, flow.agent_profile, roleLabel(flow.agent_profile, t, profiles), flowProvider(flow)]
      .some(value => value?.toLocaleLowerCase().includes(query))
  })
  const filtering = Boolean(query) || enabledFilter !== null
  const clearFilters = () => { setSearch(''); setEnabledFilter(null) }
  const activeCount = flows.filter(item => item.enabled).length

  const resetForm = () => {
    setCreateError('')
    setName('')
    setSchedule('')
    setScheduleMode('preset')
    setAgentProfile('')
    launch.reset()
    setPromptTemplate('')
    setProjectId(projects.find(project => project.isDefault)?.projectId || '')
  }

  const handleCreate = async () => {
    if (!canCreate || creating) return
    setCreateError('')
    setCreating(true)
    try {
      await api.createFlow({
        name: name.trim(),
        schedule: schedule.trim(),
        agent_profile: agentProfile.trim(),
        provider: launch.provider,
        ...(launch.selection && { selection: launch.selection }),
        prompt_template: promptTemplate,
        ...(projectId ? { projectId } : {}),
      })
      showSnackbar({ type: 'success', message: t('flows.created', { name: name.trim() }) })
      resetForm()
      clearFilters()
      setShowCreateModal(false)
      await fetchFlows(true)
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : t('flows.createFailed'))
    } finally {
      setCreating(false)
    }
  }

  const runAction = async (flow: Flow, action: 'run' | 'toggle') => {
    const { name } = flow
    if (Object.prototype.hasOwnProperty.call(pending, name)) return
    setPending(current => ({ ...current, [name]: action }))
    try {
      if (action === 'run') {
        const result = await api.runFlow(name)
        showSnackbar({ type: 'success', message: t(result.executed ? 'flows.launched' : 'flows.completedNoLaunch', { name }) })
      } else {
        if (flow.enabled) await api.disableFlow(name)
        else await api.enableFlow(name)
        showSnackbar({ type: 'success', message: t(flow.enabled ? 'flows.disabledNotice' : 'flows.enabledNotice', { name }) })
      }
      await fetchFlows(true)
    } catch (error) {
      const fallback = action === 'run' ? t('flows.runFailed') : t('flows.toggleFailed')
      const reason = error instanceof CaoApiError ? error.reasonCode : undefined
      const message = reason === 'FLOW_PROJECT_NOT_READY' ? t('flows.gitReady')
        : reason === 'FLOW_PROJECT_UNAVAILABLE' ? t('flows.projectChanged')
        : error instanceof Error ? error.message : fallback
      showSnackbar({ type: 'error', message })
    } finally {
      setPending(current => {
        const next = { ...current }
        delete next[name]
        return next
      })
    }
  }

  const handleDelete = async () => {
    if (!pendingDelete || deleting) return
    setDeleting(true)
    try {
      await api.deleteFlow(pendingDelete.name)
      if (expanded === pendingDelete.name) setExpanded(null)
      showSnackbar({ type: 'success', message: t('flows.removed', { name: pendingDelete.name }) })
      await fetchFlows(true)
    } catch (e: any) {
      showSnackbar({ type: 'error', message: e.message || t('flows.deleteFailed') })
    } finally {
      setDeleting(false)
      setPendingDelete(null)
    }
  }

  if (loading) {
    return <div role="status" className="text-gray-400 text-sm py-8 text-center">{t('flows.loading')}</div>
  }

  if (!hasLoaded && loadError) {
    return <div role="alert" className="rounded-xl border border-amber-700/50 bg-amber-950/20 p-6 text-center text-sm text-amber-100"><p>{t('flows.unavailable')}</p><button type="button" onClick={() => { setLoading(true); void fetchFlows(true) }} className="mt-4 min-h-11 rounded-lg border border-amber-600 px-4 font-medium hover:bg-amber-900/30">{t('common.retry')}</button></div>
  }

  const scheduleSelectOptions = [
    ...SCHEDULE_PRESETS.map(p => ({
      value: p.cron,
      label: t(p.labelKey),
      sublabel: p.cron,
    })),
    { value: CUSTOM_CRON_VALUE, label: t('flows.customCron'), sublabel: t('flows.customCronHelp') },
  ]

  return (
    <div className="space-y-6">
      {loadError && <p role="alert" className="rounded-lg border border-amber-700/50 bg-amber-950/20 p-3 text-sm text-amber-200">{t('flows.refreshWarning')}</p>}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-balance text-xl font-bold tracking-tight text-gray-50 sm:text-2xl">{t('flows.automated', { count: flows.length })}</h2>
          <p className="mt-1 text-sm text-gray-400">{t('flows.serverTime')}</p>
        </div>
        <button type="button" onClick={() => { resetForm(); setShowCreateModal(true) }}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2 text-sm font-semibold text-gray-950 hover:bg-emerald-300">
          <Plus size={17} />{t('flows.create')}
        </button>
      </div>
      {(flows.length > 0 || filtering) && <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2 text-sm">
          {[true, false].map(enabled => <button key={String(enabled)} type="button"
            aria-pressed={enabledFilter === enabled}
            onClick={() => setEnabledFilter(value => value === enabled ? null : enabled)}
            className={`min-h-11 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${enabledFilter === enabled
              ? 'bg-emerald-400/15 text-emerald-200 ring-1 ring-inset ring-emerald-400/60'
              : 'bg-gray-800 text-gray-300 hover:bg-gray-700'}`}>
            {t(enabled ? 'flows.activeCount' : 'flows.pauseCount', { count: enabled ? activeCount : flows.length - activeCount })}
          </button>)}
        </div>
        <div className="relative w-full sm:w-80">
          <Search size={16} className="absolute left-3 top-3.5 text-gray-400" aria-hidden="true" />
          <input type="search" aria-label={t('flows.search')} placeholder={t('flows.searchShort')} value={search}
            onChange={event => setSearch(event.target.value)} autoComplete="off"
            className="h-11 w-full rounded-xl border border-gray-700 bg-gray-900 pl-10 pr-2 text-base text-gray-100 placeholder:text-gray-400 sm:text-sm" />
        </div>
      </div>}
      {visibleFlows.length === 0 ? (
        <div className="border-t border-gray-800 px-4 py-12 text-center">
          <Clock size={30} className="mx-auto mb-3 text-emerald-300" />
          <p role="status" className="text-base font-semibold text-gray-200">{t(filtering ? 'flows.noMatches' : 'flows.empty')}</p>
          {filtering
            ? <button type="button" onClick={clearFilters} className="min-h-11 text-sm text-emerald-300">{t('flows.clearSearch')}</button>
            : <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-gray-400">{t('flows.createDescription')}</p>}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleFlows.map(f => {
            const isExpanded = expanded === f.name
            const detailsId = `flow-details-${encodeURIComponent(f.name)}`
            const provider = flowProvider(f)
            const linked = projects.find(project => project.projectId === f.projectId)
            const unavailable = f.projectId && optionsState === 'ready' && (!linked || (f.project_path && linked.path !== f.project_path))
            const busy = Object.prototype.hasOwnProperty.call(pending, f.name)
            return (
            <article key={f.name} className="min-w-0 rounded-2xl border border-gray-700/60 bg-gray-900/70 [overflow-wrap:anywhere]">
              <div className="flex flex-col gap-2 p-3 sm:p-4 md:flex-row md:items-center md:justify-between md:gap-4">
                <button type="button" aria-expanded={isExpanded} aria-controls={isExpanded ? detailsId : undefined}
                  onClick={() => setExpanded(isExpanded ? null : f.name)}
                  className="flex min-h-11 min-w-0 flex-1 items-start gap-3 rounded-lg py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400">
                  <ChevronDown size={18} aria-hidden="true" className={`mt-1 shrink-0 text-gray-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`}/>
                  <span className="min-w-0 space-y-2">
                    <span className="flex flex-wrap items-center gap-2">
                      <strong className="text-base text-gray-100">{f.name}</strong>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${f.enabled ? 'bg-emerald-400/10 text-emerald-300' : 'bg-gray-800 text-gray-300'}`}>
                        {f.enabled ? t('flows.enabled') : t('flows.disabled')}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-300">
                      <span className="inline-flex min-w-0 items-center gap-1.5" data-tip={f.schedule}>
                        <Clock size={14} className="shrink-0 text-gray-400"/>{cronToLabel(f.schedule, t)}
                      </span>
                      {f.project_name && <span>{linked?.name || f.project_name}</span>}
                      <span className="text-gray-400">{roleLabel(f.agent_profile, t, profiles)}</span>
                      {provider && <span className="text-gray-400">{provider}</span>}
                    </span>
                    {f.selection && (f.selection.model || f.selection.reasoning_level) && <span className="block text-xs text-emerald-300">
                      {[f.selection.model, f.selection.reasoning_level && t(`launch.${f.selection.reasoning_level}`)].filter(Boolean).join(' · ')}
                    </span>}
                    {unavailable && <span className="block text-xs text-amber-300">{t('flows.projectChanged')}</span>}
                    {!unavailable && f.enabled && f.next_run && <span className="block text-xs text-gray-400">
                      {t('flows.nextRun')} {formatAbsoluteTimestamp(f.next_run, locale, timeZone)}
                    </span>}
                  </span>
                </button>
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 md:justify-end">
                  <button type="button" onClick={() => void runAction(f, 'toggle')} disabled={busy}
                    role="switch" aria-checked={f.enabled} aria-label={`${t(f.enabled ? 'flows.disable' : 'flows.enable')} · ${f.name}`}
                    data-tip={t(f.enabled ? 'flows.disable' : 'flows.enable')}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:bg-gray-800 disabled:opacity-50">
                    <span className={`flex h-6 w-11 items-center rounded-full p-1 ${f.enabled ? 'justify-end bg-emerald-400' : 'bg-gray-600'}`}>
                      {pending[f.name] === 'toggle' ? <Loader2 size={16} className="animate-spin text-gray-900"/> : <span className="size-4 rounded-full bg-gray-50 shadow"/>}
                    </span>
                  </button>
                  <button type="button" onClick={() => void runAction(f, 'run')} disabled={busy || Boolean(unavailable)} data-tip={t('flows.runNow')}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-400/10 px-3 text-sm font-semibold text-emerald-300 hover:bg-emerald-400/20 disabled:opacity-50 md:flex-none">
                    {pending[f.name] === 'run' ? <Loader2 size={15} className="animate-spin"/> : <Play size={15}/>}
                    {t(pending[f.name] === 'run' ? 'flows.running' : 'flows.run')}
                  </button>
                  <button type="button" onClick={() => setPendingDelete(f)} disabled={busy} data-tip={t('flows.delete')}
                    aria-label={`${t('flows.delete')} · ${f.name}`}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-gray-400 hover:bg-red-400/10 hover:text-red-300 disabled:opacity-50">
                    <Trash2 size={17}/>
                  </button>
                </div>
              </div>
                {/* Expanded details */}
                {isExpanded && (
                  <div id={detailsId} className="px-3 pb-3 text-xs text-gray-300 space-y-3 border-t border-gray-700/30 pt-3">
                    <div className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
                      <div>{t('flows.schedule')} <span className="text-gray-300 font-mono">{f.schedule}</span></div>
                      <div>{t('common.provider')}: <span className="text-gray-300">{provider || t('common.default')}</span></div>
                      <div>{t('common.profile')}: <span className="text-gray-300">{roleLabel(f.agent_profile, t, profiles)}</span></div>
                      {f.project_name && <div>{t('common.project')}: <span className="text-gray-300">{f.project_name}</span></div>}
                      {f.project_path && <div className="break-all sm:col-span-2">{t('flows.projectPath')} <span className="text-gray-300 font-mono">{f.project_path}</span></div>}
                      <div>{t('flows.lastRun')} <span className="text-gray-300">{f.last_run ? formatAbsoluteTimestamp(f.last_run, locale, timeZone) : t('flows.never')}</span></div>
                      <div>{t('flows.nextRun')} <span className="text-gray-300">{f.next_run ? formatAbsoluteTimestamp(f.next_run, locale, timeZone) : t('flows.notApplicable')}</span></div>
                      {f.file_path && (
                        <div className="break-all sm:col-span-2">{t('flows.file')} <span className="text-gray-300 font-mono">{f.file_path}</span></div>
                      )}
                    </div>
                    {f.prompt_template && (
                      <div>
                        <div className="text-[11px] text-gray-400 uppercase tracking-wider mb-1.5">{t('flows.prompt')}</div>
                        <div className="bg-gray-950/60 border border-gray-700/30 rounded-lg p-3 text-sm text-gray-300 font-mono whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto" tabIndex={0}>
                          {f.prompt_template}
                        </div>
                      </div>
                    )}
                  </div>
                )}
            </article>
            )
          })}
        </div>
      )}

      {/* Create Flow Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={closeCreate} />
          <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="create-flow-title" className="relative flex max-h-[calc(100dvh-1rem)] w-full min-w-0 max-w-2xl flex-col rounded-2xl border border-gray-700 bg-gray-900 shadow-2xl [overflow-wrap:anywhere]">
            {/* Modal header */}
            <div className="flex items-start justify-between gap-2 border-b border-gray-700/50 px-4 py-3 sm:p-5">
              <div>
                <h3 id="create-flow-title" className="text-base font-semibold text-gray-200">{t('flows.create')}</h3>
                <p className="text-xs text-gray-400 mt-1">
                  {t('flows.createDescription')}
                </p>
              </div>
              <button
                onClick={closeCreate}
                aria-label={t('flows.closeCreate')}
                disabled={creating} className="grid min-h-11 min-w-11 place-items-center rounded-lg text-gray-300 hover:bg-gray-700"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal body */}
            <div className="min-h-0 overflow-y-auto overscroll-contain">
              <fieldset disabled={creating} className="min-w-0 space-y-4 p-4 disabled:opacity-70 sm:p-5">
                <div>
                  <label htmlFor="flow-name" className="mb-1 block text-sm text-gray-300">{t('common.name')}</label>
                  <input
                    ref={nameRef} id="flow-name" type="text" autoComplete="off"
                    aria-invalid={Boolean(nameError)} aria-describedby={nameError ? "flow-name-error" : undefined}
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder={t('flows.namePlaceholder')}
                    className="w-full bg-gray-900 border border-gray-700 text-gray-100 text-base sm:text-sm rounded-lg px-3 py-2.5 focus:border-emerald-500 focus:outline-none"
                  />
                  {nameError && <p role="alert" id="flow-name-error" className="mt-1 text-sm text-amber-300">{nameError}</p>}
                </div>

                <div>
                  <label className="mb-1 block text-sm text-gray-300">{t('flows.schedule').replace(/:$/, '')}</label>
                  <CustomSelect
                    value={scheduleMode === 'custom' ? CUSTOM_CRON_VALUE : schedule}
                    onChange={val => {
                      if (val === CUSTOM_CRON_VALUE) {
                        setScheduleMode('custom')
                        setSchedule('')
                      } else {
                        setScheduleMode('preset')
                        setSchedule(val)
                      }
                    }}
                    placeholder={t('flows.pickSchedule')}
                    options={scheduleSelectOptions}
                  />
                  {scheduleMode === 'custom' && (
                    <input
                      type="text"
                      aria-label={t('flows.customCron')} aria-invalid={invalidSchedule} aria-describedby="flow-cron-help"
                      value={schedule}
                      onChange={e => setSchedule(e.target.value)}
                      placeholder="*/30 * * * *"
                      className="w-full mt-2 bg-gray-900 border border-gray-700 text-gray-100 text-base sm:text-sm rounded-lg px-3 py-2.5 font-mono focus:border-emerald-500 focus:outline-none"
                      autoFocus
                    />
                  )}
                  <p id="flow-cron-help" className="mt-2 text-xs leading-relaxed text-gray-400">
                    {t('flows.serverTime')} {scheduleMode === 'custom' ? t('flows.cronHelp') : schedule}
                  </p>
                  {invalidSchedule && <p role="alert" className="mt-1 text-sm text-amber-300">{t('flows.invalidCron')}</p>}
                </div>

                {optionsState === 'loading' && <p role="status" className="text-sm text-gray-300">{t('common.loading')}</p>}
                {optionsState === 'error' && <div role="alert" className="rounded-xl bg-amber-950/50 px-3 py-2 text-sm text-amber-200">
                  {t('flows.optionsFailed')}
                  <button type="button" className="min-h-11 px-2 font-semibold underline" onClick={() => setLoadAttempt(value => value + 1)}>{t('common.retry')}</button>
                </div>}
                <div className="space-y-3 border-y border-gray-700/70 py-4">
                  <div>
                    <label className="mb-1 block text-sm text-gray-300">{t('flows.agentProfile')}</label>
                    <ProfilePicker profiles={profiles} value={agentProfile} onChange={next => {
                      if (next !== agentProfile) launch.reset()
                      setAgentProfile(next)
                    }} disabled={profiles.length === 0} />
                  </div>
                  {!selectedProfile && <p className="text-xs leading-5 text-gray-400">{t('flows.chooseRole')}</p>}
                  {selectedProfile && connections.state !== 'error' && launch.fields}
                  {connections.state === 'error' && <p role="alert" className="text-sm text-amber-300">
                    {t('connections.refreshFailed')} <button type="button" className="min-h-11 underline" onClick={() => void connections.reload()}>{t('common.retry')}</button>
                  </p>}
                </div>

                {optionsState === 'ready' && profiles.length === 0 && <p role="alert" className="text-sm text-amber-300">{t('flows.noProfiles')}</p>}
                <div>
                  <label className="mb-1 block text-sm text-gray-300">{t('common.project')} <span className="text-gray-400">({t('common.optional')})</span></label>
                  <ProjectPicker projects={projects} value={projectId} onChange={setProjectId} />
                  {selectedProject && <p className="mt-1 break-all font-mono text-xs leading-5 text-gray-400">{selectedProject.path}</p>}
                  {selectedProject && <p className="mt-1 text-xs text-gray-400">{t('flows.gitReady')}</p>}
                  {optionsState === 'ready' && !selectedProject && <p aria-live="polite" className="mt-1 text-xs text-amber-400">{t('flows.noProjects')}</p>}
                </div>

                <div>
                  <label htmlFor="flow-prompt" className="mb-1 block text-sm text-gray-300">{t('flows.prompt')}</label>
                  <textarea id="flow-prompt"
                    value={promptTemplate}
                    onChange={e => setPromptTemplate(e.target.value)}
                    placeholder={t('flows.promptPlaceholder')}
                    rows={5}
                    className="w-full bg-gray-900 border border-gray-700 text-gray-100 text-base sm:text-sm rounded-lg px-3 py-2.5 font-mono focus:border-emerald-500 focus:outline-none resize-none min-h-28"
                  />
                </div>
                {createError && <p role="alert" className="text-sm text-red-300">{createError}</p>}
              </fieldset>
            </div>

            {/* Modal footer */}
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-gray-700/50 p-3 sm:p-5">
              <button
                onClick={closeCreate}
                disabled={creating} className="min-h-11 rounded-lg px-3 py-2 text-sm text-gray-300 hover:bg-gray-800"
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={handleCreate}
                disabled={!canCreate || creating}
                className="flex min-h-11 items-center gap-2 rounded-xl bg-emerald-400 px-4 py-2 text-sm font-semibold text-gray-950 hover:bg-emerald-300 disabled:opacity-40"
              >
                {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                {creating ? t('flows.creating') : t('flows.create')}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal open={askDiscard} title={t('flows.draftTitle')} message={t('flows.draftHelp')}
        confirmLabel={t('terminal.discard')} cancelLabel={t('terminal.keepEditing')}
        onCancel={() => setAskDiscard(false)}
        onConfirm={() => { setAskDiscard(false); setShowCreateModal(false); resetForm() }} />

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        open={!!pendingDelete}
        title={t('flows.deleteTitle')}
        message={t('flows.deleteMessage')}
        details={pendingDelete ? [
          { label: t('common.name'), value: pendingDelete.name },
          { label: t('flows.schedule').replace(/:$/, ''), value: pendingDelete.schedule },
          { label: t('common.profile'), value: roleLabel(pendingDelete.agent_profile, t, profiles) },
          { label: t('common.provider'), value: flowProvider(pendingDelete) || t('common.default') },
        ] : []}
        confirmLabel={t('flows.deleteTitle')}
        variant="danger"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}
