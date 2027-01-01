import { ProfileEditor, profileRoute, type ProfileAction } from './ProfileEditor'
import { FolderOpen, Plus } from 'lucide-react'
import { ProjectsSettings } from './SettingsPanel'
import { builtinRole, profileCaption, profileLabel } from '../profileCaption'
import { RoleIcon } from './ProfilePicker'
import { ChoiceField } from './ChoiceField'
import { Activity, Eye, Pencil, BrushCleaning, Check, CodeXml, GitBranch, ScanSearch } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Boxes, CheckCircle2, Clock3, Copy, Database, Download, HardDrive, HeartHandshake, Info, Loader2, Plug, Search, Send, ShieldCheck, SlidersHorizontal, Sparkles, Trash2, Users, Wrench, type LucideIcon } from 'lucide-react'
import { api, CaoApiError, FullCleanupOperation, FullCleanupPlan, HousekeepingHistoryPage, HousekeepingPlan, HousekeepingSettings, OrchestrationCapacity, ProviderSettings, RegistryRecord } from '../api'
import { BUILD_IDENTITY } from '../buildIdentity'
import { UpdatePanel, useUpdates } from './Updates'
import { buildSafeDiagnosticReport, copyDiagnosticReport, downloadDiagnosticReport } from '../diagnosticReport'
import { useStore } from '../store'
import { providerRuntimeLabel } from '../providerAvailability'
import { useProviderConnections } from '../providerConnections'
import { ProviderSetup } from './ProviderSetup'
import { ConfirmModal } from './ConfirmModal'
import { bytes, categoryLabel, StorageOverview } from './HousekeepingStorage'
import { actionDetails, HousekeepingFiles, validActions } from './HousekeepingFiles'
import { HousekeepingPolicy, type PolicyState } from './HousekeepingPolicy'
import { SettingsDialog, SettingsPanel } from './SettingsPanel'
import { TelegramSettings } from './TelegramSettings'
import { useI18n, type TranslationKey } from '../i18n'
import { resourceStateTranslationKey } from './StatusBadge'
import { formatAbsoluteTimestamp, useTimeZone } from '../timeZone'

export type SettingsSection = 'projects' | 'general' | 'profiles' | 'providers' | 'housekeeping' | 'telegram' | 'about'

const SECTIONS: Array<{ key: SettingsSection; labelKey: TranslationKey; path: string; icon: LucideIcon }> = [
  { key: 'general', labelKey: 'settings.section.general', path: '/settings', icon: SlidersHorizontal },
  { key: 'projects', labelKey: 'settings.section.projects', path: '/settings/projects', icon: FolderOpen },
  { key: 'profiles', labelKey: 'settings.section.profiles', path: '/settings/profiles', icon: Users },
  { key: 'providers', labelKey: 'settings.section.providers', path: '/settings/providers', icon: Plug },
  { key: 'housekeeping', labelKey: 'settings.section.housekeeping', path: '/settings/housekeeping', icon: Wrench },
  { key: 'telegram', labelKey: 'settings.section.telegram', path: '/settings/telegram', icon: Send },
  { key: 'about', labelKey: 'settings.section.about', path: '/settings/about', icon: Info },
]

function Artifact({ value, label }: { value: unknown; label?: string }) {
  const { t } = useI18n()
  if (!value) return null
  return <details className="rounded-xl border border-gray-700/60 bg-gray-900/50 p-3">
<summary className="min-h-11 cursor-pointer text-xs font-medium text-gray-400">{label || t('settings.technicalDetails')}</summary>
<pre tabIndex={0} className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-all text-xs text-gray-300">{JSON.stringify(value, null, 2)}</pre>
</details>
}

function parseConfiguration(value: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(value)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new SyntaxError()
  return parsed as Record<string, unknown>
}

function LoadFailure({ retry }: { retry: () => void }) {
  const { t } = useI18n()
  return <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-700/40 bg-amber-950/20 px-3 py-2 text-sm text-amber-200">
    {t('settings.requestFailed')}
    <button type="button" className="min-h-11 px-2 text-sm font-semibold underline" onClick={retry}>{t('common.retry')}</button>
  </div>
}

function RegistryResult({ value, onClose }: { value: unknown; onClose: () => void }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState<TranslationKey | null>(null)
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied('common.copied')
    } catch { setCopied('output.copyFailed') }
  }
  return <SettingsDialog title={t('settings.result')} onClose={onClose} allowFullscreen>
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-gray-600 px-3 text-sm text-gray-200" onClick={copy}>
        <Copy size={16} aria-hidden="true" />{t('common.copy')}
      </button>
      {copied && <span role="status" className="text-xs text-gray-300">{t(copied)}</span>}
    </div>
    <pre className="whitespace-pre-wrap rounded-xl bg-gray-950 p-3 text-sm text-gray-200">{text}</pre>
  </SettingsDialog>
}

function useRegistry<T>(loadData: () => Promise<T>, initial: T, failure: TranslationKey) {
  const { t } = useI18n()
  const [data, setData] = useState(initial)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [result, setResult] = useState<unknown>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef(0)
  const load = async () => {
    const id = ++request.current
    setState('loading')
    try {
      const next = await loadData()
      if (request.current !== id) return
      setData(next)
      setState('ready')
    } catch {
      if (request.current === id) setState('error')
    }
  }
  useEffect(() => { void load(); return () => { request.current++ } }, [])

  const act = async (operation: () => Promise<unknown>, mutates = false, reload = mutates) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const value = await operation()
      if (value !== undefined) setResult(value)
      if (reload) await load()
    } catch (reason) {
      setError(reason instanceof SyntaxError ? t('settings.invalidJson') : t(failure))
    } finally { setBusy(false) }
  }

  const notice = state === 'error' ? <LoadFailure retry={load} />
    : state === 'loading' ? <p role="status" className="text-sm text-gray-400">{t('settings.loading')}</p> : null
  const feedback = error ? <SettingsDialog title={t('settings.result')} onClose={() => setError('')}>
    <p role="alert" className="text-sm text-red-300">{error}</p>
  </SettingsDialog> : result !== null ? <RegistryResult value={result} onClose={() => setResult(null)} /> : null
  return { data, state, busy, act, notice, feedback, load }
}

function ProfilesSettings() {
  const { t } = useI18n()
  const { data: profiles, state, busy, act, notice, feedback, load } = useRegistry<RegistryRecord[]>(() => api.listRegistryProfiles(true), [], 'registry.operationFailed')
  const [action, setAction] = useState<ProfileAction>()
  const { showSnackbar } = useStore()
  const connections = useProviderConnections(true)
  const entries = connections.data?.providers
  const starter = profiles.find(p => builtinRole(p) === 'reviewer') || profiles.find(p => builtinRole(p))
  const editor = useRef<HTMLTextAreaElement>(null)
  const [document, setDocument] = useState('')
  const [duplicate, setDuplicate] = useState(false)
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState<'all' | 'built-in' | 'custom'>('all')
  const [advanced, setAdvanced] = useState(false)
  const visible = useMemo(() => profiles.filter(profile => {
    const matchesKind = kind === 'all' || (kind === 'built-in' ? profile.built_in : !profile.built_in)
    const route = profileRoute(profile, entries)
    const haystack = [route.provider, route.model, profile.profile_id, profile.display_name, profileLabel(profile, t), profileCaption(profile, t),
      profile.description, profile.document.model].join(' ').toLowerCase()
    return matchesKind && haystack.includes(search.trim().toLowerCase())
  }).sort((a,b) => Number(a.built_in)-Number(b.built_in)), [profiles, search, kind, t, entries])
  const importJson = () => act(async () => {
    const doc = parseConfiguration(document)
    const previous = profiles.find(item => item.profile_id === doc.profile_id)
    const expected = previous && !(previous.built_in && duplicate) ? previous.revision_id : 'new'
    return api.importProfile(doc,duplicate,expected)
  }, true)
  const editJson = (profile: RegistryRecord) => act(async () => {
    const exported = await api.exportProfile(profile.profile_id!)
    setDocument(JSON.stringify(exported.document, null, 2))
    setDuplicate(profile.built_in)
    setAdvanced(true)
    window.requestAnimationFrame(() => editor.current?.focus())
  })
  const profileAction = 'inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs text-emerald-300 hover:bg-emerald-400/10 focus-visible:ring-2 focus-visible:ring-emerald-400'
  return <section className="min-w-0 space-y-4 [overflow-wrap:anywhere]" aria-labelledby="profiles-settings-heading">
    <div className="flex flex-wrap items-center justify-between gap-3">
<div className="min-w-0 flex-1 basis-64">
<h1 id="profiles-settings-heading" className="text-xl font-semibold text-white">{t('registry.title')}</h1>
<p className="mt-1 text-sm leading-5 text-gray-300">{t('registry.help')}</p>
</div>
      <button type="button" disabled={!starter || busy || state !== 'ready'} onClick={() => starter && setAction({mode:'new',profile:starter})}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-50">
        <Plus size={17} aria-hidden/>{t('builder.add')}
      </button>
    </div>
    {state === 'ready' && !starter && <p role="alert" className="text-sm text-amber-200">{t('builder.noRole')}</p>}
    {notice}
    <fieldset disabled={busy} aria-busy={busy} className="min-w-0 space-y-4">
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <label className="relative min-w-0 flex-1">
<span className="sr-only">{t('registry.search')}</span>
<Search size={15} aria-hidden="true" className="absolute left-3 top-3.5 text-gray-400"/>
<input aria-label={t('registry.search')} value={search} onChange={event => setSearch(event.target.value)} placeholder={t('registry.searchPlaceholder')} className="min-h-11 w-full rounded-lg border border-gray-700 bg-gray-950 pl-9 pr-3 text-sm text-gray-100 focus:border-emerald-500 focus:outline-none"/>
</label>
      <ChoiceField label={t('registry.type')} value={kind} onChange={value => setKind(value as typeof kind)}
        options={[{ value: 'all', label: t('registry.all') }, { value: 'built-in', label: t('registry.builtIn') }, { value: 'custom', label: t('registry.custom') }]} />
      <span className="px-2 text-xs text-gray-400">{t('registry.count', { visible: visible.length, total: profiles.length })}</span>
    </div>
    {visible.some(builtinRole) && <p className="flex items-center gap-2 text-xs text-gray-400">
      <Info size={15} className="shrink-0 text-emerald-300" aria-hidden="true" />{t(visible.some(item=>!item.built_in) ? 'builder.roleHint' : 'registry.modelAtLaunch')}
    </p>}
    <div className="divide-y divide-gray-800 border-y border-gray-800">{visible.map(profile => {
      const route = profileRoute(profile,entries)
      return <article key={profile.profile_id}
      className="grid min-w-0 items-center gap-x-6 gap-y-2 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto]">
      <div>
        <h2 className="flex min-w-0 items-center gap-2 text-base font-semibold text-gray-100">
          <RoleIcon profile={profile} className="shrink-0 text-emerald-300" />{profileLabel(profile, t)}
        </h2>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-gray-400">
          <span>{t(profile.built_in ? 'builder.shipped' : 'builder.mine')}</span>
          {!profile.built_in && <span>· {t('builder.version',{number:profile.revision_number})}</span>}
          {!profile.built_in && !profile.enabled && <span className="text-amber-300">{t('flows.disabled')}</span>}
        </div>
      </div>
      <div>
      <p className="text-sm leading-5 text-gray-300">{profileCaption(profile, t)}</p>
      {!builtinRole(profile) && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-300">
        <Plug aria-hidden size={14} className="text-emerald-300"/>
        {route.provider} · {route.model ?? t('builder.modelMissing')}{route.model === '' && t('registry.providerDefault')}
      </div>}
      </div>
      <div className="flex flex-wrap items-center gap-x-1 lg:max-w-xs lg:justify-end">
        <button type="button" className={profileAction} onClick={() => setAction({profile, mode:'view'})}>
          <Eye size={15} aria-hidden="true" />{t('registry.preview')}
        </button>
        <button type="button" className={profileAction} onClick={() => setAction({profile, mode:profile.built_in ? 'copy' : 'edit'})}>
          {profile.built_in ? <Copy size={15} aria-hidden="true" /> : <Pencil size={15} aria-hidden="true" />}
          {t(profile.built_in ? 'builder.copy' : 'builder.editShort')}
        </button>
        {!profile.built_in && <button type="button" className={profileAction + ' min-w-11 justify-center'}
          aria-label={t('builder.copyAction')} data-tip={t('builder.copyAction')} onClick={()=>setAction({profile,mode:'copy'})}>
          <Copy size={15} aria-hidden/>
        </button>}
        {!profile.built_in && <button disabled={busy} className="min-h-11 rounded-lg border border-gray-600 px-3 text-xs disabled:opacity-40" onClick={() => void act(async () => { await api.setProfileEnabled(profile.profile_id!, !profile.enabled) }, true)}>{t(profile.enabled ? 'registry.disable' : 'common.enable')}</button>}</div>
</article>})}</div>
    {state === 'ready' && !visible.length && <p role="status" className="rounded-xl border border-dashed border-gray-700 p-6 text-center text-sm text-gray-300">
      {t(profiles.length ? 'registry.noMatches' : 'settings.profiles.empty')}
    </p>}
    <section className="rounded-xl border border-gray-700/60 bg-gray-800/60">
<button type="button" aria-expanded={advanced} onClick={() => setAdvanced(value => !value)} className="flex min-h-12 w-full items-center justify-between px-4 text-left">
<span>
<span className="block text-sm font-semibold text-gray-200">{t('registry.advanced')}</span>
<span className="mt-0.5 block text-xs text-gray-400">{t('registry.advancedHelp')}</span>
</span>
<span className="text-gray-400">{advanced ? '−' : '+'}</span>
</button>{advanced && <div className="space-y-3 border-t border-gray-700/50 p-4">
<textarea ref={editor} aria-label={t('registry.profileJson')} value={document} onChange={event => setDocument(event.target.value)} rows={10} className="w-full rounded-lg border border-gray-700 bg-gray-950 p-3 font-mono text-xs text-gray-200" placeholder={t('registry.jsonPlaceholder')}/>
<label className="flex min-h-11 items-center gap-3 text-xs text-gray-400">
<input type="checkbox" checked={duplicate} onChange={event => setDuplicate(event.target.checked)} className="h-4 w-4 accent-emerald-500"/>{t('registry.duplicateBuiltIn')}</label>
<div className="flex flex-wrap gap-2">
<button className="min-h-11 rounded-lg bg-gray-700 px-4 text-sm" onClick={() => void act(() => api.validateProfile(parseConfiguration(document)))}>{t('registry.validate')}</button>
<button disabled={busy} className="min-h-11 rounded-lg bg-emerald-600 px-4 text-sm text-white disabled:opacity-40" onClick={() => void importJson()}>{t('registry.importRevision')}</button>
<button className="min-h-11 rounded-lg px-4 text-sm text-emerald-300" onClick={() => void act(() => api.getProfileAiPrompt())}>
<span className="inline-flex items-center gap-2">
<Sparkles size={14}/>{t('registry.aiPrompt')}</span>
</button>
</div>
</div>}</section>
    </fieldset>
    {action && <ProfileEditor {...action} profiles={profiles} connections={entries} failed={connections.state === 'error'}
      onTechnical={operation=>{setAction(undefined);void act(()=>operation(action.profile.profile_id!))}}
      onClose={()=>setAction(undefined)} onJson={()=>{setAction(undefined); void editJson(action.profile)}}
      onSaved={enabled => {
        setAction(undefined)
        setSearch(''); setKind('custom')
        showSnackbar({type:'success',message:t(enabled?'builder.saved':'builder.disabled')})
        void load()
      }}/>}
    {feedback}
  </section>
}

function ProvidersSettings() {
  const { t } = useI18n()
  const connections = useProviderConnections()
  const [showRegistry, setShowRegistry] = useState(false)
  const connected = Boolean(connections.data?.providers.length)
  const modern = connected || connections.state === 'loading'
  return <section className="min-w-0 space-y-4 [overflow-wrap:anywhere]" aria-labelledby="providers-settings-heading">
    <div>
      <h1 id="providers-settings-heading" className="text-xl font-semibold text-white">{t(modern ? 'connections.title' : 'providers.title')}</h1>
      <p className="mt-1 text-sm text-gray-400">{t(modern ? 'connections.help' : 'providers.help')}</p>
    </div>
    {connected ? <>
      <ProviderSetup connections={connections} />
      <button type="button" aria-expanded={showRegistry} onClick={() => setShowRegistry(value => !value)}
        className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border border-gray-700/60 px-4 py-3 text-left text-sm font-medium text-gray-300 hover:bg-gray-800">
        {t('connections.other')}<span aria-hidden="true">{showRegistry ? '−' : '+'}</span>
      </button>
    </> : connections.state === 'loading'
      ? <p role="status" className="text-sm text-gray-400">{t('settings.loading')}</p>
      : <p role="status" className="text-sm text-amber-200">
        {t('connections.refreshFailed')} <button type="button" className="min-h-11 underline" onClick={() => void connections.reload()}>{t('common.retry')}</button>
      </p>}
    {(connected ? showRegistry : connections.state === 'error') &&
      <ProviderRegistry />}
  </section>
}

function ProviderRegistry() {
  const { t } = useI18n()
  const { data: settings, busy, state, act, notice, feedback } = useRegistry<ProviderSettings | null>(() => api.getProviderSettings(), null, 'providers.operationFailed')
  const [document, setDocument] = useState('')
  const [advanced, setAdvanced] = useState(false)
  return (
    <div className="min-w-0 space-y-4">
      {notice}
      {state === 'ready' && !settings?.configurations.length && <p role="status" className="rounded-xl border border-dashed border-gray-700 p-5 text-sm text-gray-300">{t('settings.emptyProviders')}</p>}
      <fieldset disabled={busy} aria-busy={busy} className="min-w-0 space-y-4">
      <div className="grid gap-3 lg:grid-cols-2">
        {settings?.configurations.map(config => {
          const adapter = settings.adapters.find(item => item.adapter_id === config.document.adapter_id)
          const runtime = config.runtime || adapter?.runtime
          const availability = runtime?.availability
          const runtimeColor = availability === 'INSTALLED_AND_READY'
            ? 'bg-emerald-500/10 text-emerald-300'
            : availability === 'INSTALLED_BUT_UNHEALTHY'
              ? 'bg-red-500/10 text-red-300'
              : availability === 'NOT_INSTALLED'
                ? 'bg-gray-900 text-gray-400'
                : 'bg-amber-500/10 text-amber-300'
          return (
            <article key={config.config_id} className="rounded-xl border border-gray-700/60 bg-gray-800/60 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="font-mono text-sm text-emerald-300">{config.config_id}</h2>
                <div className="flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-cyan-500/10 px-2 py-1 text-[11px] text-cyan-300">
                    {t(adapter?.source === 'built-in' ? 'providers.builtInAdapter' : 'providers.installedAdapter')}
                  </span>
                  {runtime && <span className={`rounded-full px-2 py-1 text-[11px] ${runtimeColor}`}>{providerRuntimeLabel(runtime, t)}</span>}
                </div>
              </div>
              <p className="mt-2 text-xs leading-5 text-gray-400">{String(adapter?.description || config.display_name)}</p>
              <p className="mt-2 text-xs text-gray-400">{t('providers.adapter')} {String(config.document.adapter_id)} · API {String(adapter?.plugin_api_version || settings.api_version)} · r{config.revision_number}</p>
              <div className="mt-3 flex gap-2">
                <button className="min-h-11 rounded-lg bg-gray-700 px-3 text-xs" onClick={() => void act(() => api.preflightProvider(config.config_id!), false, true)}>{t('providers.refreshPreflight')}</button>
                <button className="min-h-11 rounded-lg bg-gray-700 px-3 text-xs" onClick={() => void act(() => api.exportProvider(config.config_id!))}>{t('registry.redactedExport')}</button>
              </div>
            </article>
          )
        })}
      </div>
      {settings?.load_failures.length ? <Artifact value={settings.load_failures} label={t('providers.loadDiagnostics')} /> : null}
      <section className="rounded-xl border border-gray-700/60 bg-gray-800/60">
        <button type="button" aria-expanded={advanced} onClick={() => setAdvanced(value => !value)} className="flex min-h-12 w-full items-center justify-between px-4 text-left">
          <span>
<span className="block text-sm font-semibold text-gray-200">{t('providers.advanced')}</span>
<span className="text-xs text-gray-400">{t('providers.advancedHelp')}</span>
</span>
<span>{advanced ? '−' : '+'}</span>
        </button>
        {advanced && <div className="space-y-3 border-t border-gray-700/50 p-4">
<textarea aria-label={t('providers.configurationJson')} value={document} onChange={event => setDocument(event.target.value)} rows={8} className="w-full rounded-lg border border-gray-700 bg-gray-950 p-3 font-mono text-xs"/>
<div className="flex flex-wrap gap-2">
<button disabled={busy} className="min-h-11 rounded-lg bg-emerald-600 px-4 text-sm disabled:opacity-40" onClick={() => void act(() => api.importProvider(parseConfiguration(document)), true)}>{t('registry.importRevision')}</button>
<button className="min-h-11 rounded-lg px-4 text-sm text-emerald-300" onClick={() => void act(() => api.getProviderAiPrompt())}>{t('registry.aiPrompt')}</button>
</div>
</div>}
      </section>
      </fieldset>
      {feedback}
    </div>
  )
}

function housekeepingWarning(warning: string, t: (key: TranslationKey) => string): { message: string; diagnosticId?: string } {
  const [reason, ...detail] = warning.split(':')
  const diagnosticId = detail.join(':') || undefined
  const retirementCopy: Record<string, TranslationKey> = {
    retirement_cleanup_claim_unknown: 'housekeeping.warning.claimUnknown',
    retirement_cleanup_identity_unproven: 'housekeeping.warning.identityUnproven',
    retirement_cleanup_intent_invalid: 'housekeeping.warning.intentInvalid',
    retirement_cleanup_inventory_uncertain: 'housekeeping.warning.inventoryUncertain',
    retirement_cleanup_pending_inventory_uncertain: 'housekeeping.warning.pendingInventoryUncertain',
    retirement_cleanup_unconfirmed: 'housekeeping.warning.unconfirmed',
    retirement_cleanup_finalization_raced: 'housekeeping.warning.finalizationRaced',
  }
  return {
    message: retirementCopy[reason] ? t(retirementCopy[reason]) : reason,
    diagnosticId,
  }
}

function HousekeepingWarnings({ warnings, className = '' }: { warnings: string[]; className?: string }) {
  const { t } = useI18n()
  if (!warnings.length) return null
  return <ul tabIndex={className.includes('overflow-auto') ? 0 : undefined} className={`list-disc space-y-1 pl-5 text-xs text-amber-200 ${className}`}>{warnings.map(warning => { const display = housekeepingWarning(warning, t); return <li key={warning}>
<span>{display.message}</span>{display.diagnosticId && <span className="ml-1 text-amber-300/80">{t('housekeeping.diagnosticId')} <code className="break-all">{display.diagnosticId}</code>
</span>}</li> })}</ul>
}

function reportWithOperationTiming(operation: FullCleanupOperation, fallback?: Record<string, any> | null) {
  const report = operation.report || fallback
  if (!report) return null
  const startedAt = operation.started_at || report.started_at || null
  const completedAt = operation.completed_at || report.completed_at || null
  let duration = report.duration_seconds
  if (operation.started_at && operation.completed_at) {
    duration = Math.max(0, (Date.parse(operation.completed_at) - Date.parse(operation.started_at)) / 1000)
  } else if (duration === undefined && startedAt && completedAt) {
    duration = Math.max(0, (Date.parse(completedAt) - Date.parse(startedAt)) / 1000)
  }
  return { ...report, started_at: startedAt, completed_at: completedAt, duration_seconds: duration }
}

function HousekeepingReport({ report }: { report: Record<string, any> | null }) {
  const { t, tp, locale } = useI18n()
  const { timeZone } = useTimeZone()
  if (!report || report.status === 'never_run') return <div className="grid grid-cols-[auto_1fr] gap-x-3 py-3 text-left">
<Clock3 size={18} aria-hidden="true" className="row-span-2 text-gray-400"/>
<p className="text-sm text-gray-300">{t('housekeeping.noReport')}</p>
<p className="mt-1 text-xs text-gray-400">{t('housekeeping.noReportHelp')}</p>
</div>
  const protectedResources = Array.isArray(report.protected_resources) ? report.protected_resources : []
  const executionSkips = Array.isArray(report.execution_skips) ? report.execution_skips : []
  const executionFailures = Array.isArray(report.execution_failures) ? report.execution_failures : []
  const warnings = Array.isArray(report.warnings) ? report.warnings : []
  const started = report.started_at ? formatAbsoluteTimestamp(report.started_at, locale, timeZone) : t('housekeeping.notAvailable')
  const completed = report.completed_at ? formatAbsoluteTimestamp(report.completed_at, locale, timeZone) : t('housekeeping.notAvailable')
  const duration = report.duration_seconds === undefined || report.duration_seconds === null ? t('housekeeping.notAvailable') : t('housekeeping.seconds', { count: Number(report.duration_seconds).toFixed(1) })
  const classes = Object.entries(report.reclaimed_bytes_by_class || {})
  const resultKey: TranslationKey = report.final_status === 'failed' || report.ok === false
    ? 'housekeeping.failedResult'
    : report.final_status === 'completed_with_issues' || report.completed_with_issues === true
      ? 'housekeeping.completedWarnings'
      : 'status.workflow.completed'
  const resultingDisk = report.post_disk_state
  const diskResult = resultingDisk?.state
    ? t(resourceStateTranslationKey(String(resultingDisk.state)))
    : t('housekeeping.notAvailable')
  const diskDetail = resultingDisk?.used_percent === undefined
    ? undefined
    : t('housekeeping.diskSnapshot', { percent: resultingDisk.used_percent, free: bytes(resultingDisk.free_bytes) })
  const fullCounts = Number(report.cache_pruned || 0) + Number(report.reproducible_caches_removed || 0) + Number(report.browser_revisions_removed || 0) + Number(report.ephemeral_resources_removed || 0) + Number(report.build_artifacts_removed || 0)
  return <div className="min-w-0 space-y-3">
    {report.history_truncated && <p className="text-xs leading-5 text-amber-200">{t('storage.truncated')}</p>}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Summary label={t('housekeeping.result')} value={t(resultKey)} />
      <Summary label={t('housekeeping.started')} value={started} />
      <Summary label={t('housekeeping.completedAt')} value={completed} />
      <Summary label={t('housekeeping.duration')} value={duration} />
      <Summary label={t('housekeeping.reclaimedTotal')} value={bytes(report.freed_bytes)} detail={report.observed_disk_free_delta === undefined ? undefined : t('housekeeping.observedDelta', { size: bytes(report.observed_disk_free_delta) })} />
      <Summary label={t('housekeeping.resultingHealth')} value={diskResult} detail={diskDetail} />
    </div>
    {report.full_cleanup && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Summary label={t('housekeeping.plannedReclaim')} value={bytes(report.reclaimable_bytes)} detail={tp('resources', Number(report.planned_candidates || 0))} />
      <Summary label={t('housekeeping.diskBeforeAfter')} value={`${bytes(report.disk_before)} / ${bytes(report.disk_after)}`} />
      <Summary label={t('housekeeping.releasesRemoved')} value={String(Number(report.releases_removed || 0))} detail={t('housekeeping.rollback', { state: t(report.rollback_available === false ? 'housekeeping.rollback.none' : report.rollback_available === true ? 'housekeeping.rollback.available' : 'housekeeping.rollback.unproven') })} />
      <Summary label={t('housekeeping.activeRelease')} value={report.active_release || t('housekeeping.authorityUnproven')} />
      <Summary label={t('housekeeping.worktreesRetired')} value={String(Number(report.worktrees_retired || 0))} />
      <Summary label={t('housekeeping.cachesRemoved')} value={String(fullCounts)} />
      <Summary label={t('housekeeping.logsRemoved')} value={String(Number(report.logs_deleted || 0))} />
      <Summary label={t('housekeeping.protectedSkipped')} value={String(protectedResources.length + executionSkips.length)} />
    </div>}
    <div className="rounded-xl border border-gray-700/60 bg-gray-800/60 p-4">
      <h3 className="text-sm font-semibold text-gray-200">{t('housekeeping.reclaimedByClass')}</h3>
      {classes.length ? <dl className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-2">
        {classes.map(([label, value]) => <div key={label} className="rounded-lg bg-gray-900/50 p-2">
          <dt className="text-xs text-gray-400" title={label}>{categoryLabel(label, t)}</dt>
          <dd className="mt-1 text-sm text-gray-200">{bytes(Number(value || 0))}</dd>
        </div>)}
      </dl> : <p className="mt-3 text-xs text-gray-400">{t('housekeeping.noClassReclaim')}</p>}
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <section className="min-w-0 rounded-xl border border-gray-700/60 bg-gray-800/60 p-4">
        <h3 className="text-sm font-semibold text-gray-200">{t('housekeeping.protectedResources')}</h3>
        <p className="mt-1 text-xs text-gray-400">{tp('housekeeping.protectedResourcesCount', protectedResources.length)}</p>
        {protectedResources.length ? <ul tabIndex={0} className="mt-2 max-h-40 min-w-0 list-disc space-y-1 overflow-auto pl-5 text-xs text-gray-300">{protectedResources.map((item: any, index: number) => <li key={`protected-${index}`} className="break-all">{item.canonical_identity ? `${item.canonical_identity}: ` : ''}{item.reason || t('housekeeping.protected')}{item.category ? ` · ${String(item.category)}` : ''}{item.bytes === undefined ? '' : ` · ${bytes(Number(item.bytes || 0))}`}</li>)}</ul> : <p className="mt-2 text-xs text-gray-400">{t('housekeeping.noneRecorded')}</p>}
      </section>
      <section className="min-w-0 rounded-xl border border-gray-700/60 bg-gray-800/60 p-4">
        <h3 className="text-sm font-semibold text-gray-200">{t('housekeeping.executionSkips')}</h3>
        <p className="mt-1 text-xs text-gray-400">{t('housekeeping.executionSkipCount', { count: executionSkips.length })}</p>
        {executionSkips.length ? <ul tabIndex={0} className="mt-2 max-h-40 min-w-0 list-disc space-y-1 overflow-auto pl-5 text-xs text-cyan-200">{executionSkips.map((item: any, index: number) => <li key={`skip-${index}`} className="break-all">{item.candidate ? `${item.candidate}: ` : ''}{item.reason_code || 'EXECUTION_SKIPPED'}</li>)}</ul> : <p className="mt-2 text-xs text-gray-400">{t('housekeeping.noneRecorded')}</p>}
      </section>
      <section className="min-w-0 rounded-xl border border-amber-800/50 bg-amber-950/10 p-4">
        <h3 className="text-sm font-semibold text-amber-100">{t('housekeeping.diagnosticWarnings')}</h3>
        <p className="mt-1 text-xs text-amber-200/70">{t('housekeeping.warningCount', { count: warnings.length })}</p>
        {warnings.length ? <HousekeepingWarnings warnings={warnings} className="mt-2 max-h-40 overflow-auto" /> : <p className="mt-2 text-xs text-gray-400">{t('housekeeping.noneRecorded')}</p>}
      </section>
      <section className="min-w-0 rounded-xl border border-red-900/50 bg-red-950/10 p-4">
        <h3 className="text-sm font-semibold text-red-100">{t('housekeeping.executionFailures')}</h3>
        <p className="mt-1 text-xs text-red-200/70">{t('housekeeping.failureCount', { count: executionFailures.length })}</p>
        {executionFailures.length ? <ul tabIndex={0} className="mt-2 max-h-40 min-w-0 list-disc space-y-1 overflow-auto pl-5 text-xs text-red-300">{executionFailures.map((item: any, index: number) => <li key={`failure-${index}`} className="break-all">{item.candidate ? `${item.candidate}: ` : ''}{item.reason_code || 'EXECUTION_FAILURE'}</li>)}</ul> : <p className="mt-2 text-xs text-gray-400">{t('housekeeping.noFailures')}</p>}
      </section>
    </div>
    <Artifact value={report} label={t('housekeeping.rawReport')}/>
  </div>
}

function Summary({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return <dl className="min-w-0 rounded-xl border border-gray-700/60 bg-gray-800/60 p-4 [overflow-wrap:anywhere]">
    <dt className="text-xs text-gray-400">{label}</dt>
    <dd className="mt-1 text-base font-medium text-gray-100">{value}</dd>
    {detail && <dd className="mt-1 text-xs text-gray-400">{detail}</dd>}
  </dl>
}

function planningError(reason: unknown, fallback: string) {
  return reason instanceof CaoApiError ? `${reason.title}. ${reason.description}` : fallback
}

function HousekeepingSettingsPage() {
  const { t, tp, locale } = useI18n()
  const [settings, setSettings] = useState<HousekeepingSettings | null>(null)
  const [capacity, setCapacity] = useState<OrchestrationCapacity | null>(null)
  const { timeZone } = useTimeZone()
  const [historyState, setHistoryState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [policyState, setPolicyState] = useState<PolicyState>('idle')
  const [confirm, setConfirm] = useState(false)
  const [applied, setApplied] = useState(false)
  const windows = settings?.platform === 'windows'
  const fullSupported = Boolean(settings && settings.supported !== false && (settings.supports_full_cleanup ?? !windows))
  const desktop = windows && settings?.desktop_confirmation === true
  const [savedSettings, setSavedSettings] = useState<HousekeepingSettings | null>(null)
  const [policyRevision, setPolicyRevision] = useState(0)
  const dirty = settings !== savedSettings
  const historyRequest = useRef(0)
  const loadRequest = useRef(0)
  const [mode, setMode] = useState<'frequent' | 'weekly' | 'pressure'>('frequent')
  const [plan, setPlan] = useState<HousekeepingPlan | null>(null)
  const [report, setReport] = useState<Record<string, any> | null>(null)
  const [history, setHistory] = useState<HousekeepingHistoryPage>({ items: [], next_before_id: null })
  const [running, setRunning] = useState(false)
  const [executionBlock, setExecutionBlock] = useState<'changed' | 'busy' | null>(null)
  const [fullPlan, setFullPlan] = useState<FullCleanupPlan | null>(null)
  const [fullReport, setFullReport] = useState<Record<string, any> | null>(null)
  const [fullOperation, setFullOperation] = useState<FullCleanupOperation | null>(null)
  const [fullRunning, setFullRunning] = useState(false)
  const [fullConfirm, setFullConfirm] = useState(false)
  const [fullError, setFullError] = useState('')
  const [retireDirtyWorktrees, setRetireDirtyWorktrees] = useState(false)
  const [error, setError] = useState('')
  const [planning, setPlanning] = useState<'normal' | 'full' | null>(null)
  const planningRef = useRef<'normal' | 'full' | null>(null)
  const planningAbortRef = useRef<AbortController | null>(null)
  const mountedRef = useRef(true)
  const loadHistory = async (before?: number | null) => {
    const id = ++historyRequest.current
    setHistoryState('loading')
    try {
      const next = before ? await api.getHousekeepingHistory(10, before) : await api.getHousekeepingHistory()
      if (id !== historyRequest.current) return
      setHistory(current => before ? { items: [...current.items, ...next.items], next_before_id: next.next_before_id } : next)
      setHistoryState('ready')
    } catch {
      if (id === historyRequest.current) setHistoryState('error')
    }
  }
  const load = async () => {
    const id = ++loadRequest.current
    setError('')
    void loadHistory()
    try {
      const [value, latest, resources] = await Promise.all([
        api.getHousekeepingSettings(),
        api.getHousekeepingReport().catch(() => null),
        api.getOrchestrationCapacity().catch(() => null),
      ])
      if (id !== loadRequest.current) return
      setSettings(value)
      setSavedSettings(value)
      if (latest) setReport(latest)
      setCapacity(resources)
    } catch {
      if (id === loadRequest.current) setError(t('settings.requestFailed'))
    }
  }
  useEffect(() => { void load() }, [])
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      planningAbortRef.current?.abort()
      planningAbortRef.current = null
      planningRef.current = null
    }
  }, [])
  useEffect(() => {
    if (!fullSupported) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | null = null
    const observe = async () => {
      try {
        const operation = await api.getLatestFullCleanupOperation()
        if (stopped) return
        setFullOperation(operation.status === 'never_run' ? null : operation)
        const active = operation.state === 'admitted' || operation.state === 'running'
        setFullRunning(active)
        if (operation.report) {
          const timedReport = reportWithOperationTiming(operation)
          setFullReport(timedReport)
          setReport(timedReport)
        }
        if (active) timer = setTimeout(() => void observe(), 1500)
      } catch {
        // The ordinary Housekeeping report remains available if operation
        // observation is temporarily unavailable.
      }
    }
    void observe()
    return () => {
      stopped = true
      if (timer) clearTimeout(timer)
    }
  }, [fullSupported, fullOperation?.operation_id])
  const save = async () => {
    if (!settings || policyState === 'saving' || planning || running || fullRunning) return
    setPolicyState('saving')
    try {
      const changed = await api.updateHousekeepingSettings(settings)
      setSettings(changed)
      setSavedSettings(changed)
      setPlan(null)
      setFullPlan(null)
      setPolicyState('saved')
    } catch (reason) {
      setPolicyState(reason instanceof CaoApiError && reason.reasonCode === 'HOUSEKEEPING_CANCELLED' ? 'cancelled' : 'error')
    }
  }
  const startPlanning = (kind: 'normal' | 'full') => {
    if (planningRef.current || dirty || running || fullRunning || policyState === 'saving') return null
    const controller = new AbortController()
    planningRef.current = kind
    planningAbortRef.current = controller
    setPlanning(kind)
    setApplied(false)
    return controller
  }
  const finishPlanning = (controller: AbortController) => {
    if (planningAbortRef.current !== controller) return
    planningAbortRef.current = null
    planningRef.current = null
    if (mountedRef.current) setPlanning(null)
  }
  const buildPlan = async () => {
    const controller = startPlanning('normal')
    if (!controller) return
    setError('')
    setPlan(null)
    setExecutionBlock(null)
    try {
      const nextPlan = await api.getHousekeepingPlan(mode, controller.signal)
      if (!controller.signal.aborted && mountedRef.current) setPlan(nextPlan)
    } catch (reason) {
      if (!controller.signal.aborted && mountedRef.current) {
        setPlan(null)
        setError(planningError(reason, t('housekeeping.planFailed')))
      }
    } finally {
      finishPlanning(controller)
    }
  }
  const run = async () => {
    if (!plan || !confirm || executeDisabledReason) return
    setRunning(true)
    setError('')
    try {
      setReport(await api.runHousekeeping(plan.mode, false, plan.plan_id))
      setApplied(true)
      setFullPlan(null)
      setPlan(null)
      setExecutionBlock(null)
      await load()
    } catch (reason: any) {
      if (reason instanceof CaoApiError && reason.reasonCode === 'HOUSEKEEPING_PLAN_CHANGED') {
        setPlan(null)
        setExecutionBlock('changed')
        setError(t('housekeeping.planChanged'))
      } else if (reason instanceof CaoApiError && reason.reasonCode === 'HOUSEKEEPING_BUSY') {
        setExecutionBlock('busy')
        setError('')
      } else if (reason instanceof CaoApiError && reason.reasonCode === 'HOUSEKEEPING_CANCELLED') {
        setError(t('storage.cancelled'))
      } else {
        setError(reason.message || t('housekeeping.failed'))
      }
    } finally {
      setConfirm(false)
      setRunning(false)
    }
  }
  const buildFullPlan = async () => {
    const controller = startPlanning('full')
    if (!controller) return
    setFullError('')
    setFullReport(null)
    setFullPlan(null)
    try {
      const nextPlan = await api.getFullCleanupPlan(
        controller.signal,
        retireDirtyWorktrees,
      )
      if (!controller.signal.aborted && mountedRef.current) setFullPlan(nextPlan)
    } catch (reason) {
      if (!controller.signal.aborted && mountedRef.current) {
        setFullPlan(null)
        setFullError(planningError(reason, t('housekeeping.fullPlanFailed')))
      }
    } finally {
      finishPlanning(controller)
    }
  }
  const runFull = async () => {
    if (!fullPlan || !fullConfirm || fullDisabledReason) return
    setFullRunning(true)
    setFullError('')
    try {
      const result = await api.runFullCleanup(fullPlan.operation_id, fullPlan.plan_id, retireDirtyWorktrees)
      setPlan(null)
      const operation = await api.getFullCleanupOperation(fullPlan.operation_id)
      setFullOperation(operation)
      const report = reportWithOperationTiming(operation, result)
      setFullReport(report)
      setReport(report)
      setFullPlan(null)
      await load()
    } catch (reason: any) {
      if (reason instanceof CaoApiError && reason.reasonCode === 'HOUSEKEEPING_PLAN_CHANGED') {
        setFullPlan(null)
        setFullError(t('housekeeping.fullPlanChanged'))
      } else if (reason instanceof CaoApiError && ['FULL_CLEANUP_NOT_IDLE', 'FULL_CLEANUP_IDLE_INVENTORY_UNKNOWN'].includes(String(reason.reasonCode))) {
        setFullPlan(null)
        setFullError(reason.message)
      } else {
        setFullError(reason.message || t('housekeeping.fullFailed'))
      }
    } finally { setFullRunning(false); setFullConfirm(false) }
  }
  if (!settings) return error ? <LoadFailure retry={load} /> : <p role="status" className="text-gray-400">{t('housekeeping.loading')}</p>
  if (settings.supported === false) {
    return <section className="rounded-xl border border-gray-700/60 bg-gray-800/50 p-5">
      <h2 className="font-semibold text-gray-100">{t('housekeeping.title')}</h2>
      <p className="mt-2 text-sm text-gray-300">{t('housekeeping.windows')}</p>
    </section>
  }
  const busy = Boolean(planning) || running || fullRunning || policyState === 'saving'
  const planCandidates = Array.isArray(plan?.candidates) ? plan.candidates : []
  const planWarnings = Array.isArray(plan?.warnings) ? plan.warnings : []
  const actionable = planCandidates.filter(candidate => candidate.action !== 'preserve')
  const protectedCount = planCandidates.length - actionable.length
  const classSummaries = plan?.class_summaries || {}
  const reclaimByClass = Object.fromEntries(Object.entries(classSummaries).filter(([, value]) => value.reclaimable_bytes > 0).map(([category, value]) => [category, value.reclaimable_bytes]))
  const protectedByClass = Object.fromEntries(Object.entries(classSummaries).filter(([, value]) => value.preserved_bytes > 0).map(([category, value]) => [category, value.preserved_bytes]))
  const invalidPlanReason = plan && (
    plan.schema_version !== 1
    || !/^[0-9a-f]{64}$/.test(plan.plan_id)
    || plan.mode !== mode
    || !Array.isArray(plan.candidates)
    || !validActions(planCandidates)
  ) ? t('housekeeping.disabled.invalid') : null
  const executeDisabledReason = (() => {
    if (dirty) return t('storage.savedOnly')
    if (planning || policyState === 'saving') return t('housekeeping.disabled.waitInventory')
    if (running || fullRunning) return t('housekeeping.disabled.executing')
    if (executionBlock === 'changed') return t('housekeeping.disabled.stale')
    if (executionBlock === 'busy') return t('housekeeping.lockBusy')
    if (!plan) return t('housekeeping.disabled.noPlan')
    if (invalidPlanReason) return invalidPlanReason
    if (!actionable.length) return t('housekeeping.disabled.noCandidates')
    return null
  })()
  const fullCandidates = Array.isArray(fullPlan?.candidates) ? fullPlan.candidates : []
  const fullActionable = fullCandidates.filter(candidate => candidate.action !== 'preserve')
  const fullProtected = fullCandidates.length - fullActionable.length
  const fullClasses = fullPlan?.class_summaries || {}
  const fullDisabledReason = (() => {
    if (dirty) return t('storage.savedOnly')
    if (planning || policyState === 'saving') return t('housekeeping.full.disabled.waitInventory')
    if (fullRunning || running) return t('housekeeping.full.disabled.executing')
    if (!fullPlan) return t('housekeeping.full.disabled.noPlan')
    if (fullPlan.mode !== 'full' || fullPlan.schema_version !== 1 || !/^[0-9a-f]{64}$/.test(fullPlan.plan_id) ||
        !fullPlan.operation_id || !validActions(fullCandidates)) return t('housekeeping.disabled.invalid')
    if (!fullPlan.idle_gate.eligible) return t('housekeeping.full.disabled.notIdle')
    if (!fullActionable.length) return t('housekeeping.full.disabled.noCandidates')
    return null
  })()
  const fullCleanupDanger = <>
    <section className="overflow-hidden rounded-xl border border-red-800/70 bg-red-950/20" aria-labelledby="full-cleanup-heading">
      <div className="border-b border-red-900/60 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="rounded-lg bg-red-900/50 p-2 text-red-300">
<Trash2 size={18} aria-hidden="true" />
</span>
          <div className="min-w-0">
            <h2 id="full-cleanup-heading" className="text-base font-semibold text-red-100">{t('housekeeping.full.title')}</h2>
            <p className="mt-1 text-xs leading-5 text-red-200/80">{t('housekeeping.full.help')}</p>
          </div>
        </div>
        <p className="mt-3 rounded-lg border border-red-800/60 bg-red-950/40 p-3 text-sm font-medium text-red-100">{!fullPlan || fullPlan.release_state.active_only_expected ? t('housekeeping.full.activeOnly') : t('housekeeping.full.ambiguous', { count: fullPlan.release_state.protected_non_active_releases })}</p>
      </div>
      <div className="space-y-4 p-4 sm:p-5">
        <label className="flex min-h-11 items-start gap-3 rounded-lg border border-red-900/60 bg-red-950/30 p-3 text-xs leading-5 text-red-100">
          <input
            type="checkbox"
            checked={retireDirtyWorktrees}
            disabled={busy}
            onChange={event => {
              setRetireDirtyWorktrees(event.target.checked)
              setFullPlan(null)
              setFullReport(null)
            }}
            className="mt-0.5 h-4 w-4 shrink-0 accent-red-500"
          />
          <span><span className="block font-medium">{t('housekeeping.full.retireDirty')}</span><span className="mt-0.5 block text-red-200/70">{t('housekeeping.full.retireDirtyHelp')}</span></span>
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <button aria-busy={planning === 'full'} disabled={busy || dirty} className="min-h-11 rounded-lg bg-gray-700 px-4 text-sm disabled:opacity-50" onClick={() => void buildFullPlan()}>{planning === 'full' ? <span className="inline-flex items-center gap-2">
<Loader2 size={15} className="animate-spin" aria-hidden="true"/>{t('housekeeping.full.building')}</span> : t('housekeeping.full.build')}</button>
          <button aria-describedby={fullDisabledReason ? 'full-cleanup-disabled-reason' : undefined} disabled={Boolean(fullDisabledReason)} className="min-h-11 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white disabled:opacity-40" onClick={() => setFullConfirm(true)}>{fullRunning ? t('housekeeping.full.running') : t('housekeeping.full.delete')}</button>
        </div>
        {planning === 'full' && <p role="status" className="text-xs leading-5 text-gray-300">{t('housekeeping.full.scanning')}</p>}
        {fullDisabledReason && <p id="full-cleanup-disabled-reason" className="text-xs leading-5 text-amber-200">{fullDisabledReason}</p>}
        {fullError && <p role="alert" className="rounded-lg border border-red-700/50 bg-red-950/40 p-3 text-sm text-red-200">{fullError}</p>}
        {fullOperation && <div role="status" className="rounded-lg border border-gray-700 bg-gray-950/50 p-3 text-xs text-gray-300">
          <p>{t('housekeeping.full.operationId')} <span className="font-mono">{fullOperation.operation_id}</span></p>
          <p>{t('housekeeping.full.operationState')} <span className="font-medium">{fullOperation.state}</span></p>
          {fullOperation.progress?.processed_candidates !== undefined && <p>{t('housekeeping.full.operationProgress', { count: fullOperation.progress.processed_candidates })}</p>}
          {fullOperation.reason_code && <p className="text-amber-200">{fullOperation.reason_code}</p>}
        </div>}
        {fullPlan && <div className="space-y-4 rounded-xl border border-red-900/60 bg-gray-950/40 p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Summary label={t('housekeeping.full.estimated')} value={bytes(fullPlan.reclaimable_bytes)} />
            <Summary label={t('common.resources')} value={String(fullActionable.length)} />
            <Summary label={t('housekeeping.full.releasesDelete')} value={String(fullPlan.release_state.releases_to_delete)} detail={t('housekeeping.full.rollbackCount', { count: fullPlan.release_state.rollback_releases_to_delete })} />
            <Summary label={t('housekeeping.full.idleGate')} value={t(fullPlan.idle_gate.eligible ? 'status.ready' : 'housekeeping.full.blocked')} detail={t('housekeeping.full.agentCounts', { ready: fullPlan.idle_gate.ready_agents, exited: fullPlan.idle_gate.exited_agents })} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Object.entries(fullClasses).map(([category, summary]) => <Summary key={category}
              label={categoryLabel(category, t)} value={bytes(summary.reclaimable_bytes)} detail={tp('resources', summary.actionable_count)} />)}
            <Summary label={t('housekeeping.protected')} value={String(fullProtected)} detail={t('housekeeping.full.requiredProtected')} />
          </div>
          {!fullPlan.idle_gate.eligible && <ul className="list-disc space-y-1 pl-5 text-xs text-amber-200">{fullPlan.idle_gate.blockers.map((item, index) => <li key={`${item.terminal_id}-${item.reason_code}-${index}`}>{item.terminal_id ? `${t('housekeeping.full.agentBlocker', { id: item.terminal_id })} ` : ''}{item.reason_code}</li>)}</ul>}
          <HousekeepingWarnings warnings={fullPlan.warnings || []} />
          {validActions(fullCandidates) && <HousekeepingFiles key={fullPlan.plan_id} items={fullCandidates} />}
        </div>}
        {fullReport && <HousekeepingReport report={fullReport} />}
      </div>
    </section>
    <ConfirmModal open={fullConfirm} title={t('housekeeping.full.confirmTitle')} message={t(fullPlan?.release_state.active_only_expected ? 'housekeeping.full.confirmActive' : 'housekeeping.full.confirmAmbiguous')} details={fullPlan ? [{ label: t('housekeeping.full.estimated'), value: bytes(fullPlan.reclaimable_bytes) }, { label: t('common.resources'), value: String(fullActionable.length) }, { label: t('housekeeping.full.activePreserved'), value: fullPlan.release_state.active_release || t('housekeeping.authorityUnproven') }] : []} confirmLabel={t('housekeeping.full.run')} variant="danger" loading={fullRunning} confirmDisabled={Boolean(fullDisabledReason)} onConfirm={() => void runFull()} onCancel={() => setFullConfirm(false)}>
      <p className="text-xs leading-5 text-gray-300">{t('housekeeping.full.preserved')}</p>
      {retireDirtyWorktrees && <p className="text-xs leading-5 text-red-100">{t('housekeeping.full.retireDirtyHelp')}</p>}
      <p className="text-xs leading-5 text-red-200">{t('housekeeping.full.permanent')}</p>
    </ConfirmModal>
  </>
  const modes: Record<string, TranslationKey> = {
    frequent: 'housekeeping.mode.frequent', pressure: 'housekeeping.mode.pressure', weekly: 'housekeeping.mode.weekly', full: 'storage.historyFull',
  }
  const outcomes: Record<string, TranslationKey> = {
    completed: 'status.workflow.completed', failed: 'housekeeping.failedResult', skipped: 'storage.skipped',
    completed_with_issues: 'housekeeping.completedWarnings', success: 'status.workflow.completed',
  }
  return <section className="min-w-0 space-y-5 [overflow-wrap:anywhere]" aria-labelledby="housekeeping-settings-heading">
    <div>
      <h1 id="housekeeping-settings-heading" className="text-xl font-semibold text-white">{t('housekeeping.title')}</h1>
      <p className="mt-1 text-sm text-gray-400">{t('storage.description')}</p>
    </div>
    <StorageOverview disk={capacity?.root_disk} revision={loadRequest.current} />
    <section className="min-w-0 space-y-3 py-2" aria-labelledby="manual-operation-heading">
      <div>
        <h2 id="manual-operation-heading" className="text-base font-semibold text-gray-100">{t('storage.operations')}</h2>
        <p className="mt-1 text-sm text-gray-300">{t('storage.previewHelp')}</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
        {!windows && <div className="text-xs text-gray-400">{t('housekeeping.cleanupClass')}
          <ChoiceField label={t('housekeeping.cleanupClass')} disabled={busy} value={mode}
            onChange={value => { setMode(value as typeof mode); setPlan(null); setExecutionBlock(null); setApplied(false); setError('') }}
            className="mt-1 w-full sm:w-auto" options={[
              { value: 'frequent', label: t('housekeeping.mode.frequent') },
              { value: 'weekly', label: t('housekeeping.mode.weekly') },
              { value: 'pressure', label: t('housekeeping.mode.pressure') },
            ]} />
        </div>}
        <button type="button" aria-busy={planning === 'normal'} disabled={busy || dirty} onClick={() => void buildPlan()}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-gray-950 hover:bg-emerald-300 disabled:opacity-50">
          {planning === 'normal' ? <Loader2 size={16} className="motion-safe:animate-spin" aria-hidden="true" /> : <Search size={16} aria-hidden="true" />}
          {t(planning === 'normal' ? 'housekeeping.buildingPlan' : windows ? 'storage.inspect' : 'housekeeping.buildDryRun')}
        </button>
        <button type="button" aria-describedby={executeDisabledReason ? 'housekeeping-execute-reason' : undefined}
          disabled={Boolean(executeDisabledReason)} onClick={() => setConfirm(true)}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-amber-500/60 bg-amber-500/10 px-4 py-2 text-sm font-medium text-amber-100 hover:bg-amber-500/20 disabled:border-gray-700 disabled:bg-transparent disabled:text-gray-400">
          <BrushCleaning size={16} className="shrink-0" aria-hidden="true" />
          {t(running ? 'housekeeping.running' : windows ? 'storage.run' : 'housekeeping.execute')}
        </button>
      </div>
      {planning === 'normal' && <p role="status" className="text-xs leading-5 text-gray-300">{t('housekeeping.scanning')}</p>}
      {executeDisabledReason && <p id="housekeeping-execute-reason" className={plan || dirty || executionBlock ? 'text-xs leading-5 text-amber-200' : 'sr-only'}>{executeDisabledReason}</p>}
      {desktop && <p className="text-xs leading-5 text-gray-400">{t('storage.desktop')}</p>}
      {error && <p role="alert" className="rounded-lg border border-red-700/50 bg-red-950/30 p-3 text-sm text-red-300">{error}</p>}
      {applied && <p role="status" className="text-sm text-emerald-300">{t('storage.updated')}</p>}
      {plan && !invalidPlanReason && <div className="min-w-0 space-y-4 pt-1">
        <div className="grid gap-2 sm:grid-cols-3">
          <Summary label={t('housekeeping.reclaimable')} value={bytes(plan.reclaimable_bytes)} />
          <Summary label={t('storage.actionable')} value={String(actionable.length)} />
          <Summary label={t('housekeeping.protectedSkipped')} value={String(protectedCount)} />
        </div>
        {([[reclaimByClass, 'housekeeping.safeByClass'], [protectedByClass, 'housekeeping.protectedByClass']] as const).map(([classes, key]) => Object.keys(classes).length > 0 &&
          <div key={key} className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-gray-400">{t(key)}</span>
            {Object.entries(classes).map(([category, amount]) => <span key={category} className="rounded-md bg-gray-900 px-2.5 py-1 text-gray-200">{categoryLabel(category, t)}: {bytes(amount)}</span>)}
          </div>)}
        <HousekeepingWarnings warnings={planWarnings} />
        <HousekeepingFiles key={plan.plan_id} items={planCandidates} />
        <p className="flex items-start gap-2 text-xs leading-5 text-gray-300">
          <ShieldCheck className="mt-0.5 shrink-0 text-emerald-300" size={16} aria-hidden="true" />{t('storage.protection')}
        </p>
      </div>}
    </section>
    <ConfirmModal open={confirm} title={t('storage.confirm')} message={t('storage.confirmBody')} confirmLabel={t('storage.run')}
      details={plan && !invalidPlanReason ? [{ label: t('housekeeping.reclaimable'), value: bytes(plan.reclaimable_bytes) }, ...actionDetails(planCandidates, t)] : []}
      variant="danger" confirmDisabled={Boolean(executeDisabledReason)} loading={running} onConfirm={() => void run()} onCancel={() => setConfirm(false)}>
      <p className="text-xs leading-5 text-gray-300">{t('storage.onlyApp')}</p>
      {desktop && <p className="text-xs leading-5 text-amber-200">{t('storage.desktop')}</p>}
    </ConfirmModal>
    <HousekeepingPolicy key={policyRevision} settings={settings} state={policyState} disabled={busy} canSave
      onReset={dirty ? () => {
        setSettings(savedSettings)
        setPolicyState('idle')
        setPolicyRevision(previous => previous + 1)
      } : undefined}
      onEdit={value => {
        setSettings(value)
        setPolicyState('idle')
        setPlan(null)
        setFullPlan(null)
        setExecutionBlock(null)
        setError('')
        setApplied(false)
      }}
      onSave={() => void save()} />
    <section aria-labelledby="latest-report-heading">
    <h2 id="latest-report-heading" className="mb-3 text-base font-semibold text-gray-100">{t('housekeeping.latestReport')}</h2>
    <HousekeepingReport report={report}/>
    </section>
    <section aria-labelledby="housekeeping-history-heading">
    <h2 id="housekeeping-history-heading" className="mb-3 text-base font-semibold text-gray-100">{t('housekeeping.history')}</h2>
    <div className="space-y-2">{history.items.map(item => <details key={item.id} className="rounded-xl border border-gray-700/60 bg-gray-800/60 p-3">
      <summary className="min-h-11 cursor-pointer text-sm leading-6 text-gray-200">
        {formatAbsoluteTimestamp(item.completed_at, locale, timeZone)} · {modes[item.mode] ? t(modes[item.mode]) : item.mode} · {outcomes[item.outcome] ? t(outcomes[item.outcome]) : item.outcome} · {t('housekeeping.seconds', { count: item.duration_seconds.toFixed(1) })} · {bytes(item.freed_bytes)}
      </summary>
    <div className="mt-3"><HousekeepingReport report={item.report}/></div>
    </details>)}{historyState === 'ready' && history.items.length === 0 && <p className="text-sm text-gray-400">{t('housekeeping.historyEmpty')}</p>}</div>
    {historyState === 'error' && <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-amber-200">
      {t('settings.requestFailed')}
      <button type="button" className="min-h-11 text-emerald-300 underline" onClick={() => void loadHistory(history.next_before_id)}>{t('common.retry')}</button>
    </div>}
    {historyState === 'ready' && history.next_before_id && <button type="button" className="mt-3 min-h-11 rounded-lg border border-gray-600 px-4 text-sm text-gray-200" onClick={() => void loadHistory(history.next_before_id)}>{t('housekeeping.loadOlder')}</button>}
    </section>
    {fullSupported && fullCleanupDanger}
  </section>
}

function WorkflowIllustration() {
  const tracks = [
    { y: 29, x: 203, Icon: ScanSearch, color: '#6edcff' },
    { y: 85, x: 250, Icon: CodeXml, color: '#60edc0' },
    { y: 141, x: 298, Icon: ShieldCheck, color: '#ada5ff' },
  ]
  return <svg viewBox="0 0 500 170" aria-hidden="true" className="my-6 w-full max-w-lg">
    <defs>
      <pattern id="workflow-dots" width="14" height="14" patternUnits="userSpaceOnUse">
        <circle cx="5" cy="1" r="1" fill="#42697a" opacity=".43"/>
      </pattern>
      <radialGradient id="workflow-light"><stop stopColor="#2dd4bf" stopOpacity=".11"/><stop offset="1" stopColor="#2dd4bf" stopOpacity="0"/></radialGradient>
    </defs>
    <rect width="500" height="170" fill="url(#workflow-dots)"/>
    <ellipse cx="250" cy="85" rx="245" ry="85" fill="url(#workflow-light)"/>
    {tracks.map(({ y, x, Icon, color }) => <g key={y}>
      <path d={`M48 85 H78 C128 85 112 ${y} 169 ${y} H331 C388 ${y} 372 85 422 85 H452`} fill="none" stroke={color} strokeWidth="1.6" opacity=".62"/>
      <circle cx={x - 40} cy={y} r="7" fill={color} opacity=".13"/>
      <circle cx={x - 40} cy={y} r="3" fill={color}/>
      <circle cx={x} cy={y} r="21" fill="#0f202b" stroke={color} strokeOpacity=".6"/>
      <Icon x={x-10} y={y-10} size={20} color={color}/>
    </g>)}
    <circle cx="33" cy="85" r="22" fill="#173746"/>
    <GitBranch x="22" y="74" size={22} color="#85dafa"/>
    <circle cx="467" cy="85" r="29" fill="#5ee6b6" opacity=".1"/>
    <circle cx="467" cy="85" r="21" fill="#5ee6b6"/>
    <Check x="455" y="73" size={24} color="#082e29" strokeWidth={3}/>
  </svg>
}

function AboutSettings() {
  const { t } = useI18n()
  const version = useUpdates().result?.current ?? BUILD_IDENTITY.version
  const connected = useStore(state => state.connected)
  const [diagnosticStatus, setDiagnosticStatus] = useState<'about.diagnosticCopied' | 'about.diagnosticDownloaded'>()
  const diagnostic = buildSafeDiagnosticReport({ version, revision: BUILD_IDENTITY.revision, uiState: connected ? 'connected' : 'disconnected' })
  const principles = [
    [t('about.operationalTruth'), t('about.operationalTruthCopy'), <ShieldCheck size={18}/>],
    [t('about.nativeAgents'), t('about.nativeAgentsCopy'), <Boxes size={18}/>],
    [t('about.parallelism'), t('about.parallelismCopy'), <HardDrive size={18}/>],
    [t('about.durableResults'), t('about.durableResultsCopy'), <Database size={18}/>],
    [t('about.ownerAuthority'), t('about.ownerAuthorityCopy'), <HeartHandshake size={18}/>],
    [t('about.selfHosted'), t('about.selfHostedCopy'), <CheckCircle2 size={18}/>],
  ] as const
  const download = () => {
    downloadDiagnosticReport(diagnostic)
    setDiagnosticStatus('about.diagnosticDownloaded')
  }
  const copy = async () => {
    if (await copyDiagnosticReport(diagnostic).catch(() => false)) setDiagnosticStatus('about.diagnosticCopied')
    else download()
  }
  const linkStyle = 'inline-flex min-h-11 items-center gap-2 text-sm font-medium text-emerald-300 hover:text-emerald-100 hover:underline underline-offset-4'
  return <article aria-labelledby="about-heading">
    <header className="overflow-hidden rounded-2xl border border-emerald-800/40 bg-gradient-to-br from-emerald-950/40 via-gray-900 to-gray-900 px-4 pt-5 sm:px-7 sm:pt-7">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3">
        <img src="/threadcells-symbol.png" alt={t('about.symbol')} className="size-14 rounded-2xl object-cover shadow-lg sm:row-span-3 sm:size-20"/>
        <div className="flex flex-wrap items-center gap-2">
          <h1 id="about-heading" className="text-2xl font-semibold text-white">ThreadCells</h1>
          <span className="rounded-full bg-amber-500/10 px-2 py-1 text-xs text-amber-200">{t('about.preview')}</span>
        </div>
        <p className="col-span-2 text-sm leading-6 text-gray-300 sm:col-span-1">{t('about.description')}</p>
        <dl className="col-span-2 flex min-w-0 flex-wrap gap-x-6 gap-y-2 text-xs text-gray-400 sm:col-span-1">
          <div className="flex gap-1.5">
            <dt>{t('common.version')}</dt>
            <dd className="font-mono text-gray-300">{version}</dd>
          </div>
          <div className="flex min-w-0 gap-1.5">
            <dt>{t('about.build')}</dt>
            <dd className="max-w-[15ch] select-all truncate font-mono text-gray-300 lg:max-w-none" title={BUILD_IDENTITY.revision}>{BUILD_IDENTITY.revision}</dd>
          </div>
        </dl>
      </div>
      <UpdatePanel/>
    </header>

    <section aria-labelledby="diagnostic-heading" className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-b border-gray-700/60 px-1 py-6 sm:px-3">
      <div className="flex min-w-0 flex-1 basis-96 items-start gap-3">
        <Activity size={22} className="mt-0.5 shrink-0 text-sky-300" aria-hidden="true"/>
        <div>
          <h2 id="diagnostic-heading" className="font-semibold text-gray-100">{t('about.diagnosticTitle')}</h2>
          <p className="mt-1 max-w-xl text-sm leading-6 text-gray-400">{t('about.diagnosticCopy')}</p>
          {diagnosticStatus && <p role="status" className="mt-1 text-sm text-emerald-300">{t(diagnosticStatus)}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <button type="button" onClick={() => void copy()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-emerald-400/10 px-4 text-sm font-semibold text-emerald-200 hover:bg-emerald-400/20">
          <Copy size={16} aria-hidden="true"/>{t('about.copyDiagnostic')}
        </button>
        <button type="button" onClick={download} className={linkStyle}><Download size={16} aria-hidden="true"/>{t('about.downloadDiagnostic')}</button>
      </div>
    </section>

    <div className="grid gap-9 px-1 py-9 sm:px-3 lg:grid-cols-[0.85fr_1fr] lg:gap-20 lg:py-12">
      <section className="min-w-0">
        <h2 className="text-2xl font-semibold tracking-tight text-white">{t('about.what')}</h2>
        <p className="mt-3 max-w-prose text-base leading-7 text-gray-300">{t('about.whatCopy')}</p>
        <WorkflowIllustration/>
        <h2 className="text-xl font-semibold tracking-tight text-gray-100">{t('about.why')}</h2>
        <p className="mt-2 max-w-prose text-sm leading-6 text-gray-300">{t('about.whyCopy')}</p>
      </section>
      <section aria-labelledby="principles-heading">
        <h2 id="principles-heading" className="text-xl font-semibold tracking-tight text-white">{t('about.principles')}</h2>
        <ul className="mt-6 space-y-5">
          {principles.map(([title, copy, icon]) => <li key={title} className="flex items-start gap-4">
            <span className="mt-0.5 shrink-0 text-emerald-300" aria-hidden="true">{icon}</span>
            <div>
              <h3 className="text-sm font-semibold text-gray-100">{title}</h3>
              <p className="mt-1 text-sm leading-5 text-gray-400">{copy}</p>
            </div>
          </li>)}
        </ul>
      </section>
    </div>

    <footer className="border-t border-gray-700/60 px-1 pt-6 sm:px-3">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <div>
          <h2 className="text-sm text-gray-400">{t('about.maintainedBy')}</h2>
          <p className="mt-1 font-medium text-gray-100">Subaev Ruslan</p>
          <p className="mt-1 text-sm text-gray-400">{t('about.community')}</p>
        </div>
        <div>
          <h2 className="text-sm text-gray-400">{t('about.openSource')}</h2>
          <p className="mt-1 font-medium text-gray-100">{t('about.license')}</p>
        </div>
        <div className="flex flex-wrap gap-x-6">
          <a href="/docs" className={linkStyle}><BookOpen size={16} aria-hidden="true"/>{t('about.documentation')}</a>
          <a href="/docs/provenance" className={linkStyle}><Info size={16} aria-hidden="true"/>{t('about.provenance')}</a>
        </div>
      </div>
      <p className="mt-5 max-w-5xl text-xs leading-5 text-gray-400">{t('about.attribution')}</p>
    </footer>
  </article>
}

export function ControlPlaneSettings({ section, navigate }: { section: SettingsSection; navigate: (section: SettingsSection) => void }) {
  const { t } = useI18n()
  return <div className="min-w-0 space-y-5 [overflow-wrap:anywhere]">
    <nav aria-label={t('settings.sections')} className="grid grid-cols-2 gap-1 rounded-xl border border-gray-700/50 bg-gray-800/60 p-1.5 sm:grid-cols-4 sm:gap-2 sm:p-2 xl:grid-cols-7">
      {SECTIONS.map(({ key, path, labelKey, icon: Icon }) => (
        <a key={key} href={path} aria-current={section === key ? 'page' : undefined}
          onClick={event => {
            if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            event.preventDefault()
            navigate(key)
          }}
          className={`flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-lg px-1 text-xs font-medium transition-colors last:col-span-2 sm:gap-2 sm:text-sm xl:last:col-span-1 ${section === key ? 'bg-emerald-600 text-white' : 'text-gray-300 hover:bg-gray-700 hover:text-white'}`}>
          <Icon size={16} aria-hidden="true" className="shrink-0" />
          {t(labelKey)}
        </a>
      ))}
    </nav>
    {section === 'projects' ? <ProjectsSettings/> : section === 'profiles' ? <ProfilesSettings/> : section === 'providers' ? <ProvidersSettings/> : section === 'housekeeping' ? <HousekeepingSettingsPage/> : section === 'telegram' ? <TelegramSettings/> : section === 'about' ? <AboutSettings/> : <SettingsPanel/>}
  </div>
}
