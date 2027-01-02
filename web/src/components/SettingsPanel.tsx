import { launchProfiles, profileCaption, profileLabel } from '../profileCaption'
import { ChoiceField } from './ChoiceField'
import { type ReactNode, useState, useEffect, useRef } from 'react'
import { DiskEditor, defaultDisk, validDisk } from "./DiskEditor"
import { api, type DiskPolicy, AgentDirsSettings, OrchestrationCapacity, AgentProfileInfo, Project, RuntimeBranding } from '../api'
import { useStore } from '../store'
import { Activity, Clock3, FolderOpen, Save, Plus, X, RefreshCw, CheckCircle, Maximize2, Minimize2, Upload, RotateCcw, Pencil, Star, Trash2 } from 'lucide-react'
import { useDialogFocus } from './useDialogFocus'
import { ConfirmModal } from './ConfirmModal'
import { useI18n, type TranslationKey } from '../i18n'
import { resourceStateTranslationKey } from './StatusBadge'
import { AUTO_TIME_ZONE, formatAbsoluteTimestamp, isValidTimeZone, useTimeZone } from '../timeZone'

type SettingsDialogProps = {
  title: string
  closeLabel?: string
  onClose: () => void
  busy?: boolean
  children: ReactNode
  actions?: ReactNode
  allowFullscreen?: boolean
}

export function SettingsDialog({ title, onClose, closeLabel, busy, children, actions, allowFullscreen }: SettingsDialogProps) {
  const { t } = useI18n()
  const dialog = useRef<HTMLDivElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const [fullscreen, setFullscreen] = useState(false)
  useDialogFocus(dialog, close, true, busy ? undefined : onClose)
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-3"
      onClick={event => { if (!busy && event.target === event.currentTarget) onClose() }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-label={title}
        className={`flex min-w-0 flex-col overflow-hidden bg-gray-900 shadow-2xl ${fullscreen
          ? 'fixed inset-0 h-dvh'
          : 'max-h-[calc(100dvh-1.5rem)] w-full max-w-xl rounded-2xl border border-gray-700'}`}>
        <div className="flex shrink-0 items-center gap-1 border-b border-gray-700/60 px-3 py-1 sm:px-5 sm:py-2">
          <h2 className="mr-auto min-w-0 font-semibold leading-5 text-white">{title}</h2>
          {allowFullscreen && <button type="button" aria-label={t(fullscreen ? 'common.exitFullscreen' : 'common.fullscreen')}
            onClick={() => setFullscreen(value => !value)} className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-gray-300 hover:bg-gray-800">
            {fullscreen ? <Minimize2 size={19}/> : <Maximize2 size={19}/>}
          </button>}
          <button type="button" ref={close} aria-label={closeLabel || t('common.close')} disabled={busy} onClick={onClose}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-gray-300 hover:bg-gray-800 disabled:opacity-50"><X size={19} /></button>
        </div>
        <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain p-3 [overflow-wrap:anywhere] sm:p-5">
          {children}
        </div>
        {actions && <div className="flex shrink-0 items-center justify-end gap-2 border-t border-gray-700/60 p-2 sm:px-5">
          <button type="button" disabled={busy} className="min-h-11 rounded-lg px-3 text-sm text-gray-300 hover:bg-gray-800" onClick={onClose}>{t('common.cancel')}</button>
          {actions}
        </div>}
      </div>
    </div>
  )
}

const fieldClass = 'mt-1 min-h-11 w-full min-w-0 rounded-lg border border-gray-600 bg-gray-950 px-3 text-base text-gray-100 focus:border-emerald-400'
const actionClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-1 text-sm font-medium text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-gray-700 disabled:text-gray-300'

type ProjectPickerWindow = Window & {
  threadCellsProjectPicker?: boolean
  chrome?: { webview?: EventTarget & { postMessage: (message: string) => void } }
}

function ProjectPathField({ value, onChange, onPicked, disabled = false, creating = false }: {
  value: string
  onChange: (path: string) => void
  onPicked?: () => void
  disabled?: boolean
  creating?: boolean
}) {
  const { t } = useI18n()
  const host = window as ProjectPickerWindow
  const picker = host.threadCellsProjectPicker && host.chrome?.webview
  const [waiting, setWaiting] = useState(false)
  const [failed, setFailed] = useState(false)
  const browseButton = useRef<HTMLButtonElement>(null)
  const cleanup = useRef<(() => void) | null>(null)
  useEffect(() => () => cleanup.current?.(), [])

  function browse() {
    if (!picker || cleanup.current) return
    const request = 'project-folder:' + crypto.randomUUID()
    const receive = (event: Event) => {
      const reply = (event as MessageEvent).data
      if (reply?.projectFolderRequest !== request) return
      cleanup.current?.()
      setWaiting(false)
      requestAnimationFrame(() => browseButton.current?.focus())
      if (reply.failed) setFailed(true)
      else if (typeof reply.path === 'string' && reply.path) {
        onChange(reply.path)
        onPicked?.()
      }
    }
    cleanup.current = () => {
      picker.removeEventListener('message', receive)
      cleanup.current = null
    }
    setWaiting(true)
    setFailed(false)
    picker.addEventListener('message', receive)
    try { picker.postMessage(request) }
    catch { cleanup.current(); setWaiting(false); setFailed(true) }
  }

  const id = creating ? 'register-project-path' : 'edit-project-path'
  return <div>
    <label htmlFor={id}>{t('common.path')}</label>
    <div className="flex items-end gap-2">
      <input id={id} aria-label={t(creating ? 'settings.projects.newPath' : 'settings.projects.pathAria')}
        value={value} required disabled={disabled} onChange={e => {
          cleanup.current?.()
          setWaiting(false)
          setFailed(false)
          onChange(e.target.value)
        }}
        spellCheck={false} autoCapitalize="none" placeholder={t('settings.projects.pathPlaceholder')}
        className={fieldClass + ' flex-1'} />
      {picker && <button ref={browseButton} type="button" disabled={disabled || waiting} onClick={browse}
        aria-label={t('settings.projects.browse')} title={t('settings.projects.browse')}
        className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-emerald-700 bg-emerald-950/40 px-3 text-sm font-medium text-emerald-300 hover:bg-emerald-900/60 focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:opacity-60">
        <FolderOpen size={18} aria-hidden="true" /><span className="hidden sm:inline">{t('settings.projects.browse')}</span>
      </button>}
    </div>
    {failed && <p role="alert" className="mt-1 text-sm text-amber-300">{t('settings.projects.browseFailed')}</p>}
  </div>
}

const minimumCapacity = (key: string) => key === 'max_resident_supervisors' ? 2 : 1
const withinLimit = (key: string, value: string) => /^\d+$/.test(value) && Number(value) >= minimumCapacity(key) && Number(value) <= 50

const CAPACITY_FIELD_KEYS: Record<string, TranslationKey> = {
  max_resident_supervisors: 'settings.capacity.maxResident',
  max_provider_executions: 'settings.capacity.maxProvider',
  max_work_contexts: 'settings.capacity.maxContexts',
  max_heavy_execution_slots: 'settings.capacity.maxHeavy',
}

export function TimeZoneSettingsCard() {
  const { locale, t } = useI18n()
  const { preference, timeZone, browserZone, setPreference } = useTimeZone()
  const [mode, setMode] = useState<'auto' | 'manual'>(preference === AUTO_TIME_ZONE ? 'auto' : 'manual')
  const [draft, setDraft] = useState(preference === AUTO_TIME_ZONE ? browserZone : preference)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    setMode(preference === AUTO_TIME_ZONE ? 'auto' : 'manual')
    setDraft(preference === AUTO_TIME_ZONE ? browserZone : preference)
  }, [browserZone, preference])

  const manualZone = draft.trim()
  const manualValid = isValidTimeZone(manualZone)
  const previewZone = mode === 'auto' ? browserZone : manualValid ? manualZone : timeZone
  const save = () => {
    if (mode === 'manual' && !manualValid) return
    setSaved(setPreference(mode === 'auto' ? AUTO_TIME_ZONE : manualZone))
  }

  return <section className="pt-1" aria-labelledby="time-zone-heading">
    <div className="flex items-start gap-3">
      <Clock3 size={17} className="mt-0.5 shrink-0 text-emerald-400" aria-hidden="true" />
      <div className="min-w-0">
        <h2 id="time-zone-heading" className="text-base font-semibold text-gray-100">{t('settings.timeZone.title')}</h2>
        <p className="mt-1 text-xs leading-5 text-gray-400">{t('settings.timeZone.help')}</p>
      </div>
    </div>
    <div className="mt-4 grid min-w-0 gap-3 md:grid-cols-2">
      <label className="min-w-0 text-xs text-gray-400">{t('settings.timeZone.mode')}
        <ChoiceField label={t('settings.timeZone.mode')} value={mode} className="mt-1 w-full"
          onChange={value => { setMode(value as 'auto' | 'manual'); setSaved(false) }}
          options={[{ value: 'auto', label: t('settings.timeZone.auto') }, { value: 'manual', label: t('settings.timeZone.manual') }]} />
      </label>
      <label className="min-w-0 text-xs text-gray-400">{t('settings.timeZone.zone')}
        <input aria-label={t('settings.timeZone.zone')} aria-invalid={mode === 'manual' && !manualValid} aria-describedby={mode === 'manual' && !manualValid ? 'time-zone-validation' : undefined} disabled={mode === 'auto'} value={draft} onChange={event => { setDraft(event.target.value); setSaved(false) }} placeholder={t('settings.timeZone.placeholder')} autoComplete="off" spellCheck={false} className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-gray-700 bg-gray-950 px-3 font-mono text-sm text-gray-200 focus:border-emerald-500 focus:outline-none disabled:cursor-not-allowed disabled:bg-gray-900 disabled:text-gray-500" />
      </label>
    </div>
    <p className="mt-2 text-xs text-gray-400">{t('settings.timeZone.browser', { zone: browserZone })}</p>
    {mode === 'manual' && !manualValid && <p id="time-zone-validation" role="alert" className="mt-2 text-xs text-red-300">{t('settings.timeZone.invalid')}</p>}
    <div className="mt-3 leading-5 text-xs text-gray-300">
      <span className="text-gray-400">{t('settings.timeZone.preview')} · </span>
      {t('settings.timeZone.previewValue', { time: formatAbsoluteTimestamp('2026-01-15T12:00:00Z', locale, previewZone), zone: previewZone })}
    </div>
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <button type="button" onClick={save} disabled={mode === 'manual' && !manualValid} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-gray-700 disabled:text-gray-400"><Save size={15} aria-hidden="true" />{t('settings.timeZone.apply')}</button>
      {saved && <span role="status" className="text-xs text-emerald-300">{t('settings.timeZone.applied')}</span>}
    </div>
  </section>
}

export function SettingsPanel() {
  const { t } = useI18n()
  const [loadFailed, setLoadFailed] = useState(false)
  const [settings, setSettings] = useState<AgentDirsSettings | null>(null)
  const [dirs, setDirs] = useState<string[]>([])
  const [newDir, setNewDir] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [profileCount, setProfileCount] = useState<number | null>(null)
  const [profiles, setProfiles] = useState<AgentProfileInfo[]>([])
  const [profilesOpen, setProfilesOpen] = useState(false)
  const [profilesFailed, setProfilesFailed] = useState(false)
  const [profileFilter, setProfileFilter] = useState('')
  const filteredProfiles = profiles.filter(profile =>
    [profile.name, profileLabel(profile, t), profileCaption(profile, t)].join(' ').toLowerCase().includes(profileFilter.trim().toLowerCase()))
  const [capacityError, setCapacityError] = useState('')
  const capacityRequest = useRef(0)
  const applyCapacity = useRef<HTMLButtonElement>(null)
  const [capacity, setCapacity] = useState<OrchestrationCapacity | null>(null)
  const [capacityOpen, setCapacityOpen] = useState(false)
  const [capacityDraft, setCapacityDraft] = useState({ max_resident_supervisors: '', max_provider_executions: '', max_work_contexts: '', max_heavy_execution_slots: '' })
  const [disk, setDisk] = useState<DiskPolicy>(defaultDisk)
  const validCapacity = Object.entries(capacityDraft).every(([key, value]) => withinLimit(key, value))
  const [capacityBusy, setCapacityBusy] = useState(false)
  const [branding, setBranding] = useState<RuntimeBranding | null>(null)
  const [brandingTitle, setBrandingTitle] = useState('ThreadCells')
  const [brandingSubtitle, setBrandingSubtitle] = useState('Multi-agent control plane')
  const [brandingFailed, setBrandingFailed] = useState(false)
  const [brandingBusy, setBrandingBusy] = useState(false)
  const { showSnackbar } = useStore()

  const load = async () => {
    setLoadFailed(false)
    try {
      const s = await api.getAgentDirs()
      setSettings(s)
      setDirs(s.extra_dirs)
    } catch {
      setLoadFailed(true)
    }
  }

  const refreshProfiles = async () => {
    try {
      const profiles = launchProfiles(await api.listProfiles())
      setProfileCount(profiles.length)
      setProfiles(profiles)
      setProfilesFailed(false)
    } catch {
      setProfiles([])
      setProfileCount(null)
      setProfilesFailed(true)
    }
  }

  const refreshCapacity = async () => {
    const id = ++capacityRequest.current
    try {
      const snapshot = await api.getOrchestrationCapacity()
      if (id === capacityRequest.current) setCapacity(snapshot)
    } catch {
      if (id === capacityRequest.current) setCapacity(null)
    }
  }

  const openCapacity = () => {
    if (!capacity) return
    setCapacityError('')
    setDisk(capacity.disk_policy ?? defaultDisk)
    setCapacityDraft({
      max_resident_supervisors: String(capacity.resident_supervisors.limit),
      max_provider_executions: String(capacity.provider_executions.limit),
      max_work_contexts: String(capacity.work_contexts.limit),
      max_heavy_execution_slots: String(capacity.heavy_executions.limit),
    })
    setCapacityOpen(true)
  }

  const saveCapacity = async () => {
    if (!capacity || !validCapacity || !validDisk(disk) || capacityBusy) return
    setCapacityBusy(true)
    setCapacityError('')
    try {
      const updated = await api.updateOrchestrationCapacity({
        disk_policy: disk,
        max_resident_supervisors: Number(capacityDraft.max_resident_supervisors),
        max_provider_executions: Number(capacityDraft.max_provider_executions),
        max_work_contexts: Number(capacityDraft.max_work_contexts),
        max_heavy_execution_slots: Number(capacityDraft.max_heavy_execution_slots),
      })
      capacityRequest.current++
      setCapacity(updated)
      setCapacityOpen(false)
      showSnackbar({ type: 'success', message: t('settings.capacity.updated') })
    } catch {
      setCapacityError(t('settings.capacity.updateFailed'))
    } finally { setCapacityBusy(false) }
  }

  const refreshBranding = async () => {
    setBrandingFailed(false)
    try {
      const value = await api.getBranding()
      setBranding(value)
      setBrandingTitle(value.title)
      setBrandingSubtitle(value.subtitle)
    } catch {
      setBranding(null)
      setBrandingFailed(true)
    }
  }

  const loadSettings = () => {
    load()
    refreshProfiles()
    refreshCapacity()
    refreshBranding()
  }

  useEffect(() => {
    loadSettings()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshCapacity()
    }, 10000)
    return () => window.clearInterval(timer)
  }, [])

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    try {
      const result = await api.setAgentDirs({ extra_dirs: dirs })
      setSettings(result)
      setDirs(result.extra_dirs)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
      showSnackbar({ type: 'success', message: t('settings.saved') })
      refreshProfiles()
    } catch (e: any) {
      showSnackbar({ type: 'error', message: e.message || t('settings.saveFailed') })
    } finally {
      setSaving(false)
    }
  }

  const addDir = () => {
    const trimmed = newDir.trim()
    if (!saving && trimmed && !dirs.includes(trimmed)) {
      setSaved(false)
      setDirs([...dirs, trimmed])
      setNewDir('')
    }
  }

  const removeDir = (idx: number) => {
    setSaved(false)
    setDirs(dirs.filter((_, i) => i !== idx))
  }


  const saveBranding = async () => {
    setBrandingBusy(true)
    try { setBranding(await api.updateBranding({ title: brandingTitle, subtitle: brandingSubtitle })); showSnackbar({ type: 'success', message: t('settings.branding.updated') }) }
    catch (error: any) { showSnackbar({ type: 'error', message: error.message || t('settings.branding.updateFailed') }) }
    finally { setBrandingBusy(false) }
  }
  const uploadLogo = async (file?: File) => {
    if (!file) return
    setBrandingBusy(true)
    try { setBranding(await api.uploadBrandingLogo(file)); showSnackbar({ type: 'success', message: t('settings.branding.logoUpdated') }) }
    catch (error: any) { showSnackbar({ type: 'error', message: error.message || t('settings.branding.uploadFailed') }) }
    finally { setBrandingBusy(false) }
  }
  const resetLogo = async () => {
    setBrandingBusy(true)
    try { setBranding(await api.resetBrandingLogo()); showSnackbar({ type: 'success', message: t('settings.branding.logoReset') }) }
    catch (error: any) { showSnackbar({ type: 'error', message: error.message || t('settings.branding.resetFailed') }) }
    finally { setBrandingBusy(false) }
  }

  return (
    <div className="min-w-0 space-y-6 [overflow-wrap:anywhere]">
      <h1 className="sr-only">{t('settings.section.general')}</h1>
      <TimeZoneSettingsCard />
      {/* Effective policy and live operational utilization are read-only. */}
      <div className="border-t border-gray-800 pt-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <Activity size={16} className="text-emerald-400" />
            <h2 className="text-base font-semibold text-gray-100">
              {t('settings.capacity.title')}
            </h2>
          </div>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{capacity && (
            <span
              aria-label={t('settings.capacity.health', { state: t(resourceStateTranslationKey(capacity.resource_state)) })}
              className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                capacity.resource_state === 'GREEN'
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : capacity.resource_state === 'YELLOW'
                    ? 'bg-amber-500/15 text-amber-300'
                    : 'bg-red-500/15 text-red-300'
              }`}
            >
              {t(resourceStateTranslationKey(capacity.resource_state))}
            </span>
          )}<button type="button" disabled={!capacity} onClick={openCapacity} className="disabled:opacity-50 min-h-11 rounded-lg border border-gray-700 px-3 text-xs text-gray-300 hover:border-emerald-600 hover:text-emerald-300">{t('settings.capacity.configure')}</button></div>
        </div>
        <p className="text-xs text-gray-400 mb-4">
          {t('settings.capacity.help')}
        </p>
        {capacity ? (
          <div className="space-y-3">
            {capacity.reasons.length > 0 && (
              <section
                aria-label={t('settings.capacity.reasonAria', { state: t(resourceStateTranslationKey(capacity.resource_state)) })}
                className={`rounded-lg border px-3 py-3 ${capacity.resource_state === 'RED' ? 'border-red-700/50 bg-red-950/20' : 'border-amber-700/50 bg-amber-950/20'}`}
              >
                <h3 className={`text-xs font-semibold ${capacity.resource_state === 'RED' ? 'text-red-200' : 'text-amber-200'}`}>{t('settings.capacity.drivers')}</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-gray-300">
                  {capacity.reasons.map(reason => <li key={reason} data-tip={reason}>{capacityReasonLabel(reason, t)}</li>)}
                </ul>
              </section>
            )}
            <div className="grid grid-cols-2 gap-x-4 gap-y-5 xl:grid-cols-4 [overflow-wrap:anywhere]">
              <dl className="contents" aria-label={t('settings.capacity.details')}>
                <CapacityItem label={t('settings.capacity.resident')} value={`${capacity.resident_supervisors.active} / ${capacity.resident_supervisors.limit}`} detail={capacity.resident_supervisors.certain ? t('settings.capacity.residentDetail', { count: capacity.resident_supervisors.available, draining: capacity.resident_supervisors.draining ? t('settings.capacity.draining') : '' }) : t('settings.capacity.inventoryUnavailable')} />
                <CapacityItem label={t('settings.capacity.providers')} value={`${capacity.provider_executions.active} / ${capacity.provider_executions.limit}`} detail={capacity.provider_executions.certain ? t('settings.capacity.providerDetail', { count: capacity.provider_executions.available, draining: capacity.provider_executions.draining ? t('settings.capacity.draining') : '' }) : t('settings.capacity.inventoryUnavailable')} />
                <CapacityItem label={t('settings.capacity.contexts')} value={`${capacity.work_contexts.active} / ${capacity.work_contexts.limit}`} detail={capacity.work_contexts.certain ? t('settings.capacity.contextDetail', { count: capacity.work_contexts.available, draining: capacity.work_contexts.draining ? t('settings.capacity.draining') : '' }) : t('settings.capacity.inventoryUnavailable')} />
                <CapacityItem label={t('settings.capacity.heavy')} value={`${capacity.heavy_executions.active} / ${capacity.heavy_executions.limit}`} detail={`${t('settings.capacity.available', { count: capacity.heavy_executions.available })}${capacity.heavy_executions.draining ? t('settings.capacity.draining') : ''}`} />
                <CapacityItem label={t('settings.capacity.memory')} value={`${capacity.memory.available_mib} MiB`} detail={capacity.memory_pressure.supported === false ? undefined : t('settings.capacity.pressure', { value: capacity.memory_pressure.some_avg10 })} />
                <CapacityItem label={t('settings.capacity.disk')} value={t('settings.capacity.used', { percent: capacity.root_disk.used_percent })} detail={t('settings.capacity.free', { state: capacity.root_disk.state ? `${t(resourceStateTranslationKey(capacity.root_disk.state))} · ` : '', gib: capacity.root_disk.free_gib })} />
                {capacity.heavy_executions.waiting !== null && (
                  <CapacityItem label={t('settings.capacity.waiting')} value={String(capacity.heavy_executions.waiting)} detail={t('settings.capacity.kernelQueue')} />
                )}
              </dl>
              <div className="contents">
                <CapacityItem standalone label={t('settings.capacity.cpu')} value={`${capacity.cpu_load.one_minute.toFixed(2)} / ${capacity.cpu_load.cpu_count} CPUs`} detail={t('settings.capacity.loadAverage')} />
                <ProfileCard count={profileCount} onClick={() => { setProfileFilter(''); setProfilesOpen(true) }} />
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-sm text-gray-400">{t('settings.capacity.unavailable')}</p>
            <button type="button" className="min-h-11 text-sm text-emerald-300 underline" onClick={refreshCapacity}>{t('settings.capacity.retry')}</button>
            <ProfileCard count={profileCount} onClick={() => { setProfileFilter(''); setProfilesOpen(true) }} />
          </div>
        )}
      </div>

      <div className="border-t border-gray-800 pt-6">
        <div className="flex items-center justify-between gap-3 mb-2"><h2 className="text-base font-semibold text-gray-100">{t('settings.branding.title')}</h2>{branding && <img src={branding.logoUrl} alt={t('settings.branding.logoPreview')} className="h-9 w-9 rounded-lg object-cover" />}</div>
        <p className="text-xs text-gray-400 mb-4">{t('settings.branding.help')}</p>
        {brandingFailed && <p role="alert" className="text-sm text-amber-200">{t('settings.branding.unavailable')} <button type="button" onClick={refreshBranding} className="min-h-11 text-emerald-300 underline">{t('settings.branding.retry')}</button></p>}
        {branding && <fieldset disabled={brandingBusy} className="min-w-0">
        <div className="grid gap-3 text-sm text-gray-300 sm:grid-cols-2"><label>{t('settings.branding.runtimeTitle')}<input aria-label={t('settings.branding.runtimeTitle')} value={brandingTitle} onChange={e => setBrandingTitle(e.target.value)} className={fieldClass} /></label><label>{t('settings.branding.runtimeSubtitle')}<input aria-label={t('settings.branding.runtimeSubtitle')} value={brandingSubtitle} onChange={e => setBrandingSubtitle(e.target.value)} className={fieldClass} /></label></div>
        <div className="mt-3 flex flex-wrap items-center gap-2"><button type="button" onClick={saveBranding} disabled={brandingBusy || !brandingTitle.trim()} className="min-h-11 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white disabled:opacity-40"><Save size={15} aria-hidden="true" /> {t('settings.branding.save')}</button><label className="focus-within:ring-2 focus-within:ring-emerald-300 min-h-11 cursor-pointer rounded-lg bg-gray-700 px-4 inline-flex items-center gap-2 text-sm text-gray-100"><Upload size={15} aria-hidden="true" /><span>{t('settings.branding.upload')}</span><input aria-label={t('settings.branding.uploadAria')} type="file" accept="image/png,image/webp" className="sr-only" onChange={event => { void uploadLogo(event.target.files?.[0]); event.target.value = '' }} /></label><button type="button" onClick={resetLogo} disabled={!branding?.customLogo || brandingBusy} className="min-h-11 inline-flex items-center gap-2 rounded-lg px-3 text-sm text-gray-300 hover:bg-gray-700 disabled:opacity-40"><RotateCcw size={15} aria-hidden="true" /> {t('settings.branding.reset')}</button></div>
        </fieldset>}
      </div>

      {/* An unavailable profile directory should not block the other sections. */}
      {!settings ? loadFailed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-800/60 px-4 py-2 text-sm text-amber-200">
          {t('settings.loadFailed')}
          <button type="button" onClick={load} className="ml-auto min-h-11 px-2 font-semibold underline">{t('common.retry')}</button>
        </div>
      ) : <div role="status" className="text-gray-400 text-sm py-8 text-center">{t('settings.loading')}</div> : <>
      <div className="border-t border-gray-800 pt-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 mb-4">
          <h2 className="text-base font-semibold text-gray-100">
            {t('settings.profiles.directories')}
          </h2>
          {profileCount !== null && (
            <span className="text-xs text-gray-400">{t('settings.profiles.discovered', { count: profileCount })}</span>
          )}
        </div>
        <p className="text-xs text-gray-400 mb-2">
          {t('settings.profiles.directoriesHelp')}
        </p>

        {Object.entries(settings.agent_dirs).length > 0 && (
          <div className="mb-4 space-y-2" aria-label={t('settings.profiles.managed')}>
            <p className="text-xs font-medium text-gray-300">{t('settings.profiles.managedTitle')}</p>
            {Object.entries(settings.agent_dirs).map(([provider, dir]) => (
              <div key={provider} className="flex min-w-0 items-center gap-2 border-b border-gray-800 py-2.5 flex-wrap">
                <FolderOpen size={14} className="shrink-0 text-gray-400" />
                <span className="min-w-0 flex-auto basis-2/3 break-all font-mono text-xs text-gray-300" data-tip={dir}>{dir}</span>
                <span className="shrink-0 text-xs text-gray-400">{provider} · {t('settings.profiles.readOnly')}</span>
              </div>
            ))}
          </div>
        )}

        {dirs.length > 0 && (
          <div className="space-y-2 mb-4" aria-label={t('settings.profiles.additional')}>
            <p className="text-xs font-medium text-gray-300">{t('settings.profiles.additionalTitle')}</p>
            {dirs.map((dir, i) => (
              <div key={dir} className="flex items-center gap-2 bg-gray-900/50 border border-gray-700/30 rounded-lg px-3 py-2.5 min-w-0">
                <FolderOpen size={14} className="text-emerald-500 shrink-0" />
                <span className="text-sm text-gray-300 font-mono flex-1 break-all" data-tip={dir}>{dir}</span>
                <button
                  disabled={saving}
                  onClick={() => removeDir(i)}
                  className="min-w-11 min-h-11 -my-2 inline-flex items-center justify-center text-gray-400 hover:text-red-400 transition-colors shrink-0 rounded-lg hover:bg-gray-800"
                  data-tip={t('settings.profiles.removeDirectory', { path: dir })}
                  aria-label={t('settings.profiles.removeDirectory', { path: dir })}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}

        {dirs.length === 0 && (
          <div className="py-2 mb-4">
            <p className="text-gray-400 text-sm">{t('settings.profiles.none')}</p>
            <p className="text-gray-400 text-xs mt-1">{t('settings.profiles.noneHelp')}</p>
          </div>
        )}

        <label htmlFor="extra-profile-directory" className="mb-1 block text-sm text-gray-300">{t('settings.profiles.pathLabel')}</label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            id="extra-profile-directory"
            disabled={saving}
            value={newDir}
            onChange={e => setNewDir(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && addDir()}
            placeholder={t('settings.profiles.pathPlaceholder')}
            className="min-h-11 min-w-0 flex-1 bg-gray-900 border border-gray-700 text-gray-200 text-sm rounded-lg px-3 py-2.5 font-mono focus:border-emerald-500 focus:outline-none"
          />
          <button
            onClick={addDir}
            disabled={saving || !newDir.trim() || dirs.includes(newDir.trim())}
            className="min-h-11 justify-center flex items-center gap-1.5 bg-gray-700 hover:bg-gray-600 disabled:opacity-40 text-white text-sm px-4 py-2.5 rounded-lg transition-colors"
          >
            <Plus size={14} /> {t('common.add')}
          </button>
        </div>
        {newDir.trim() && dirs.includes(newDir.trim()) && <p role="status" className="mt-1 text-sm text-amber-200">{t('settings.profiles.duplicate')}</p>}
        {profilesFailed && <p role="alert" className="mt-2 text-sm text-amber-200">{t('settings.profiles.unavailable')}</p>}
        <p className="mt-2 text-xs text-gray-400">{t('settings.profiles.removalHelp')}</p>
      </div>

      {/* Actions */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <button
          onClick={handleSave}
          disabled={saving}
          className="min-h-11 justify-center flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-medium px-5 py-2.5 rounded-lg transition-colors"
        >
          {saved ? <CheckCircle size={16} /> : <Save size={16} />}
          {saving ? t('settings.saving') : saved ? t('settings.savedLabel') : t('settings.save')}
        </button>
        <button
          onClick={() => { refreshProfiles(); showSnackbar({ type: 'info', message: t('settings.profiles.refreshing') }) }}
          className="min-h-11 justify-center flex items-center gap-2 bg-gray-700 hover:bg-gray-600 text-white text-sm px-4 py-2.5 rounded-lg transition-colors"
        >
          <RefreshCw size={14} /> {t('settings.profiles.refresh')}
        </button>
      </div>
      </>}
      {capacityOpen && <SettingsDialog title={t('settings.capacity.configureTitle')} closeLabel={t('settings.capacity.close')}
        busy={capacityBusy} onClose={() => setCapacityOpen(false)}
        actions={<button type="button" ref={applyCapacity} className={actionClass} onClick={saveCapacity}
          disabled={!capacity || capacityBusy || !validCapacity || !validDisk(disk)}>
          {capacityBusy ? t('common.saving') : t('settings.capacity.apply')}
        </button>}>
        <p className="text-sm text-gray-300">{t('settings.capacity.configureHelp')}</p>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          {Object.entries(capacityDraft).map(([key, value]) =>
            <label key={key} className="flex min-w-0 flex-col justify-between gap-1 text-sm text-gray-300"><span>{t(CAPACITY_FIELD_KEYS[key])}</span>
              <input type="number" inputMode="numeric" min={minimumCapacity(key)} max={50} step={1} required disabled={capacityBusy}
                aria-invalid={!withinLimit(key, value)} aria-describedby={!validCapacity ? 'capacity-limit-help' : undefined}
                value={value} onChange={event => setCapacityDraft(current => ({ ...current, [key]: event.target.value }))}
                className={fieldClass} />
            </label>)}
        </div>
        <DiskEditor policy={disk} change={setDisk} disabled={capacityBusy} />
        {!validCapacity && <p role="alert" className="text-sm text-amber-200" id="capacity-limit-help">{t('settings.capacity.invalid')}</p>}
        {!capacity && <p role="alert" className="text-sm text-amber-200">{t('settings.capacity.unavailable')}</p>}
        {capacityError && <p role="alert" className="text-sm text-red-300">{capacityError}</p>}
      </SettingsDialog>}
      {profilesOpen && <SettingsDialog title={t('settings.profiles.title')} allowFullscreen onClose={() => setProfilesOpen(false)}>
        <label className="block text-sm text-gray-300">{t('registry.search')}
          <input type="search" className={fieldClass} value={profileFilter} onChange={event => setProfileFilter(event.target.value)} />
        </label>
        {profilesFailed ? <p role="alert" className="text-sm text-amber-200">{t('settings.profiles.unavailable')}</p>
          : !profiles.length ? <p role="status" className="text-sm text-gray-300">{t('settings.profiles.empty')}</p>
          : !filteredProfiles.length ? <p role="status" className="text-sm text-gray-300">{t('registry.noMatches')}</p>
          : <p role="status" className="text-xs text-gray-400">{t('registry.count', { visible: filteredProfiles.length, total: profiles.length })}</p>}
        {filteredProfiles.map(profile => <div key={`${profile.source}-${profile.name}`} className="rounded-xl border border-gray-700/60 bg-gray-800 p-3">
          <p className="text-sm font-semibold text-emerald-200">{profileLabel(profile, t)}</p>
          <p className="mt-1 text-sm leading-5 text-gray-300">{profileCaption(profile, t) || t('common.noDescription')}</p>
        </div>)}
      </SettingsDialog>}
    </div>
  )
}

const CAPACITY_REASON_LABELS: Record<string, TranslationKey> = {
  ROOT_DISK_PRESSURE: 'settings.capacity.reason.diskPressure',
  DISK_CRITICAL: 'settings.capacity.reason.diskCritical',
  root_free_below_green: 'settings.capacity.reason.diskGreen',
  memory_below_red: 'settings.capacity.reason.memoryRed',
  memory_below_green: 'settings.capacity.reason.memoryGreen',
  critical_memory_pressure: 'settings.capacity.reason.memoryCritical',
  sustained_memory_pressure: 'settings.capacity.reason.memoryYellow',
}

function capacityReasonLabel(reason: string, t: (key: TranslationKey) => string) {
  return CAPACITY_REASON_LABELS[reason] ? t(CAPACITY_REASON_LABELS[reason]) : reason
}

function CapacityItem({ label, value, detail, standalone }: { label: string; value: string; detail?: string; standalone?: boolean }) {
  const Element = standalone ? 'dl' : 'div'
  return (
    <Element className="min-w-0 py-1">
      <dt className="text-xs text-gray-400">{label}</dt>
      <dd className="text-base font-semibold tabular-nums text-gray-100 mt-1">{value}</dd>
      {detail && <dd className="text-xs text-gray-400 mt-0.5">{detail}</dd>}
    </Element>
  )
}

function ProfileCard({ count, onClick }: { count: number | null; onClick: () => void }) {
  const { t } = useI18n()
  return (
    <button type="button" aria-label={t('settings.profiles.title')} onClick={onClick} className="rounded-lg border border-gray-700/30 bg-gray-900/50 p-1 text-left transition-colors hover:border-emerald-700/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400">
      <div className="h-full px-2 py-1">
        <div className="text-xs text-gray-400">{t('settings.profiles.title')}</div>
        <div className="mt-1 text-sm font-medium text-gray-200">{count ?? '…'}</div>
        <p className="mt-0.5 text-xs text-gray-400">{t('settings.profiles.description')}</p>
        <p className="mt-2 text-[11px] text-gray-400">{t('settings.profiles.click')}</p>
      </div>
    </button>
  )
}


export function ProjectsSettings() {
  const { t } = useI18n()
  const { showSnackbar } = useStore()
  const [query, setQuery] = useState('')
  const [projects, setProjects] = useState<Project[]>([])
  const [projectState, setProjectState] = useState<'loading' | 'ready' | 'error'>('loading')
  const projectRequest = useRef(0)
  const [createProjectOpen, setCreateProjectOpen] = useState(false)
  const [projectName, setProjectName] = useState('')
  const [projectPath, setProjectPath] = useState('')
  const [projectDescription, setProjectDescription] = useState('')
  const [createProjectDirectory, setCreateProjectDirectory] = useState(false)
  const [pendingProject, setPendingProject] = useState<{ name: string; path: string; description: string; createDirectory: boolean } | null>(null)
  const [pendingProjectDelete, setPendingProjectDelete] = useState<Project | null>(null)
  const [projectBusy, setProjectBusy] = useState(false)
  const [editingProject, setEditingProject] = useState<Project | null>(null)
  const refreshProjects = async () => {
    const request = ++projectRequest.current
    setProjectState('loading')
    try {
      const next = await api.listProjects()
      if (request !== projectRequest.current) return
      setProjects(next)
      setProjectState('ready')
    } catch {
      if (request === projectRequest.current) setProjectState('error')
    }
  }
  const requestProjectCreate = () => {
    const name = projectName.trim(); const path = projectPath.trim()
    if (!name || !path || projectBusy) return
    setPendingProject({ name, path, description: projectDescription.trim(), createDirectory: createProjectDirectory })
    setCreateProjectOpen(false)
  }

  const confirmProjectCreate = async () => {
    if (!pendingProject) return
    setProjectBusy(true)
    try {
      // Only the database can tell which registration is first under concurrent requests.
      await api.createProject({ ...pendingProject, isDefault: false })
      setProjectName(''); setProjectPath(''); setProjectDescription(''); setCreateProjectDirectory(false); setPendingProject(null)
      await refreshProjects()
      showSnackbar({ type: 'success', message: t('settings.projects.registeredNotice') })
    } catch (error: any) { showSnackbar({ type: 'error', message: error.message || t('settings.projects.registerFailed') }) }
    finally { setProjectBusy(false) }
  }

  const makeDefault = async (project: Project) => {
    try { await api.setDefaultProject(project.projectId); await refreshProjects(); showSnackbar({ type: 'success', message: t('settings.projects.defaultNotice', { name: project.name }) }) }
    catch (error: any) { showSnackbar({ type: 'error', message: error.message || t('settings.projects.defaultFailed') }) }
  }

  const confirmProjectDelete = async () => {
    if (!pendingProjectDelete) return
    setProjectBusy(true)
    try { await api.deleteProject(pendingProjectDelete.projectId); await refreshProjects(); setPendingProjectDelete(null); showSnackbar({ type: 'success', message: t('settings.projects.removedNotice') }) }
    catch (error: any) { showSnackbar({ type: 'error', message: error.message || t('settings.projects.removeFailed') }) }
    finally { setProjectBusy(false) }
  }

  const saveProjectEdit = async () => {
    if (!editingProject?.name.trim() || !editingProject.path.trim() || projectBusy) return
    setProjectBusy(true)
    try {
      await api.updateProject(editingProject.projectId, { name: editingProject.name.trim(), path: editingProject.path.trim(), description: editingProject.description || null })
      setEditingProject(null); await refreshProjects(); showSnackbar({ type: 'success', message: t('settings.projects.updated') })
    } catch (error: any) { showSnackbar({ type: 'error', message: error.message || t('settings.projects.updateFailed') }) }
    finally { setProjectBusy(false) }
  }

  useEffect(() => { void refreshProjects(); return () => { projectRequest.current++ } }, [])
  const visible = projects.filter(p => [p.name,p.path,p.description].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name))
  return <section className="min-w-0 space-y-5 [overflow-wrap:anywhere]" aria-labelledby="project-heading">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0 flex-1 basis-72">
        <h1 id="project-heading" className="text-xl font-semibold">{t('settings.projects.title')} <span className="ml-2 text-sm font-normal text-gray-400">{projectState === 'ready' && projects.length}</span></h1>
        <p className="mt-1 text-sm leading-6 text-gray-300">{t('settings.projects.help')}</p>
      </div>
        <button type="button" disabled={projectState !== 'ready' || projectBusy} onClick={() => setCreateProjectOpen(true)} className="min-h-11 disabled:opacity-50 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500"><Plus size={14} /> {t('settings.projects.registerNew')}</button>

    </div>
    {projects.length > 1 && <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t('projects.search')} aria-label={t('projects.search')} className={fieldClass}/>}
        {projectState === 'error' ? (
          <div role="alert" className="mb-4 flex items-center gap-3 text-sm text-amber-200">
            {t('settings.projects.loadFailed')}
            <button onClick={refreshProjects} className="ml-auto min-h-11 px-2 font-semibold underline">{t('common.retry')}</button>
          </div>
        ) : projectState === 'loading' ? (
          <p role="status" className="mb-4 text-sm text-gray-400">{t('agents.loadingProjects')}</p>

        ) : !visible.length ? <div className="flex flex-col items-center gap-3 py-12 text-center text-sm text-gray-300">
          <FolderOpen className="text-emerald-300" size={36} aria-hidden="true" />
          <p>{t(projects.length ? 'projects.noMatches' : 'settings.projects.none')}</p>
          {projects.length > 0 && <button className="min-h-11 text-emerald-300" onClick={() => setQuery('')}>{t('projects.reset')}</button>}
        </div> : <div className="divide-y divide-gray-800 border-y border-gray-800">
        {visible.map(project => <article key={project.projectId} className="flex min-w-0 flex-wrap items-center gap-3 py-4">
          <FolderOpen size={22} className={project.isDefault ? 'text-emerald-300' : 'text-sky-300'} aria-hidden="true"/>
          <div className="min-w-0 flex-1 basis-48">
            <h2 className="flex flex-wrap items-center gap-2 font-semibold">{project.name}
              {project.isDefault && <span className="rounded-full bg-emerald-400/10 px-2 py-1 text-xs font-medium text-emerald-300">{t('settings.projects.default')}</span>}
            </h2>
            <p className="mt-1 break-all font-mono text-xs leading-5 text-gray-300">{project.path}</p>
            {project.description && <p className="mt-1 whitespace-pre-wrap text-sm text-gray-400">{project.description}</p>}
          </div>
          <div className="ml-auto flex gap-1">
<button type="button" aria-label={t('settings.projects.editNamed', { name: project.name })} data-tip={t('settings.projects.edit')} onClick={() => setEditingProject({ ...project })} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-gray-300 transition-colors hover:bg-gray-700 hover:text-white"><Pencil size={16} aria-hidden="true" /></button>
            <button type="button" aria-label={t('settings.projects.setDefaultNamed', { name: project.name })} data-tip={project.isDefault ? t('settings.projects.defaultProject') : t('settings.projects.setDefault')} onClick={() => makeDefault(project)} disabled={project.isDefault} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-amber-300 transition-colors hover:bg-gray-700 disabled:cursor-default disabled:opacity-35"><Star size={16} aria-hidden="true" fill={project.isDefault ? 'currentColor' : 'none'} /></button>
            <button type="button" aria-label={t('settings.projects.removeNamed', { name: project.name })} data-tip={t('settings.projects.remove')} onClick={() => setPendingProjectDelete(project)} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-red-300 transition-colors hover:bg-red-950/30 hover:text-red-200"><Trash2 size={16} aria-hidden="true" /></button>
          </div>
        </article>)}</div>}
      <ConfirmModal open={!!pendingProject} title={t('settings.projects.registerTitle')} message={t(pendingProject?.createDirectory ? 'settings.projects.createDirectoryMessage' : 'settings.projects.existingDirectoryMessage')} details={pendingProject ? [{ label: t('common.name'), value: pendingProject.name }, { label: t('common.path'), value: pendingProject.path }] : []} confirmLabel={t('settings.projects.registerTitle')} variant="warning" loading={projectBusy} onConfirm={confirmProjectCreate} onCancel={() => { setPendingProject(null); setCreateProjectOpen(true) }} />
      <ConfirmModal open={!!pendingProjectDelete} title={t('settings.projects.remove')} message={t('settings.projects.removeMessage')} details={pendingProjectDelete ? [{ label: t('common.project'), value: pendingProjectDelete.name }, { label: t('common.path'), value: pendingProjectDelete.path }] : []} confirmLabel={t('settings.projects.remove')} variant="danger" loading={projectBusy} onConfirm={confirmProjectDelete} onCancel={() => setPendingProjectDelete(null)} />
      {createProjectOpen && <SettingsDialog title={t('settings.projects.registerNew')} closeLabel={t('settings.projects.closeRegister')}
        onClose={() => setCreateProjectOpen(false)}
        actions={<button type="submit" form="register-project-form" disabled={!projectName.trim() || !projectPath.trim()} className={actionClass}>
          <Plus size={16} aria-hidden="true" />{t('settings.projects.registerTitle')}
        </button>}>
        <p className="text-sm leading-5 text-gray-300">{t('settings.projects.registerDescription')}</p>
        <form noValidate id="register-project-form" className="space-y-3 text-sm text-gray-300" onSubmit={event => { event.preventDefault(); requestProjectCreate() }}>
          <label className="block">{t('common.name')}
            <input aria-label={t('settings.projects.newName')} value={projectName} required onChange={e => setProjectName(e.target.value)}
              placeholder={t('settings.projects.namePlaceholder')} className={fieldClass} />
          </label>
          <ProjectPathField creating value={projectPath} onChange={setProjectPath}
            onPicked={() => setCreateProjectDirectory(false)} />
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" checked={createProjectDirectory} onChange={e => setCreateProjectDirectory(e.target.checked)} className="shrink-0 cursor-pointer" />
            {t('settings.projects.createDirectory')}
          </label>
          <label className="block">{t('common.description')} <span className="text-gray-400">({t('common.optional')})</span>
            <textarea aria-label={t('settings.projects.newDescription')} aria-describedby="project-guidance"
              value={projectDescription} onChange={e => setProjectDescription(e.target.value)} className={fieldClass + ' min-h-20 py-2'} />
          </label>
          <p id="project-guidance" className="text-xs leading-5 text-gray-400">{t('settings.projects.guidanceHelp')}</p>
        </form>
      </SettingsDialog>}
      <ConfirmModal open={!!editingProject} title={t('settings.projects.edit')} message={t('settings.projects.editMessage')} confirmLabel={t('settings.projects.save')} variant="warning" loading={projectBusy} confirmDisabled={!editingProject?.name.trim() || !editingProject.path.trim()} onConfirm={saveProjectEdit} onCancel={() => setEditingProject(null)}>
        <label className="block text-xs text-gray-400">{t('common.name')}<input aria-label={t('settings.projects.nameAria')} value={editingProject?.name || ''} onChange={e => setEditingProject(current => current ? { ...current, name: e.target.value } : current)} disabled={projectBusy} className={fieldClass + ' py-2'} /></label>
        <ProjectPathField value={editingProject?.path || ''} disabled={projectBusy}
          onChange={path => setEditingProject(current => current ? { ...current, path } : current)} />
        <label className="block text-xs text-gray-400">{t('common.description')}<textarea aria-label={t('settings.projects.descriptionAria')} value={editingProject?.description || ''} onChange={e => setEditingProject(current => current ? { ...current, description: e.target.value || null } : current)} disabled={projectBusy} className={fieldClass + ' py-2'} /></label>
        {editingProject && (!editingProject.name.trim() || !editingProject.path.trim()) && <p role="alert" className="text-sm text-amber-200">{t('settings.projects.required')}</p>}
        <p className="text-xs text-gray-400">{t('settings.projects.guidanceHelp')}</p>
      </ConfirmModal>

  </section>
}
