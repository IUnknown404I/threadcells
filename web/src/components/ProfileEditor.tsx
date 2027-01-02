import { useRef, useState } from 'react'
import { ChevronDown, CodeXml, Download, Eye, FileText, LockKeyhole, Save, ShieldCheck } from 'lucide-react'
import { api, CaoApiError, type ProviderConnection, type RegistryRecord } from '../api'
import { useI18n, type TranslationKey } from '../i18n'
import { builtinRole, profileCaption, profileLabel } from '../profileCaption'
import { canLaunch, usesDeepSeekKey } from '../providerConnections'
import { ModelField, validModel, type Model } from './AgentProviderFields'
import { ChoiceField } from './ChoiceField'
import { RoleIcon } from './ProfilePicker'
import { ProviderLogo } from './ProviderLogo'
import { SettingsDialog } from './SettingsPanel'

type RecordItem = RegistryRecord
type Mode = 'new' | 'edit' | 'copy' | 'view'
export type ProfileAction = { mode: Mode; profile: RecordItem }
type Props = ProfileAction & {
  profiles: RecordItem[]
  connections?: ProviderConnection[]
  failed: boolean
  onClose: () => void
  onSaved: (enabled: boolean) => void
  onJson: () => void
  onTechnical: (operation: (id: string) => Promise<unknown>) => void
}

const field = 'mt-1.5 min-h-11 w-full min-w-0 rounded-lg border border-gray-600 bg-gray-950 px-3 py-2 text-base leading-6 text-gray-100 placeholder:text-gray-400 focus:border-emerald-400 focus:outline-none sm:text-sm'
const label = 'block min-w-0 text-sm font-medium text-gray-200'
const helper = 'text-xs leading-5 text-gray-300'
const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-50'
// These adapters take the resolved instructions directly. Other CLIs require an external named agent.
const direct = new Set(['codex','claude_code','deepseek_api','deepseek_harness','antigravity','gemini_cli','kimi_cli','model_api'])

function accessKey(profile: RecordItem): TranslationKey {
  const doc = profile.document
  if (doc.execution_mode === 'orchestrator') return 'builder.coordinate'
  if (doc.authority?.sandbox_mode === 'read-only') return 'builder.readShort'
  if (doc.authority?.sandbox_mode === 'workspace-write') return 'builder.write'
  return 'builder.advancedRole'
}

export function profileRoute(profile: RecordItem, entries: ProviderConnection[] | undefined) {
  const config = String(profile.document.provider_config_id || '')
  const entry = entries?.find(item => 'builtin-' + item.adapter_id === config)
  const model = profile.document.model
  return {
    provider: entry?.display_name || (config === 'builtin-codex' ? 'Codex' : config),
    model: entry?.models.find(option => option.id === model)?.label || (config === 'builtin-model_api' ? null : model || ''),
  }
}

function originalRole(profile: RecordItem, profiles: RecordItem[]) {
  if (builtinRole(profile)) return profile
  const doc = profile.document
  return profiles.find(p => builtinRole(p) && p.document.role === doc.role &&
    p.document.execution_mode === doc.execution_mode && p.document.instructions &&
    (doc.instructions === p.document.instructions || doc.instructions?.startsWith(p.document.instructions + '\n\n')))
}

function safeId() {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return 'profile-' + Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('')
}

export function ProfileEditor({mode, profile, profiles, connections, failed, onClose, onSaved, onJson, onTechnical}: Props) {
  const { t } = useI18n()
  const editing = mode === 'edit'
  const creating = mode === 'new'
  const source = originalRole(profile, profiles)
  const [base, setBase] = useState(profile)
  const role = creating ? base : source
  const templates = profiles.filter(item => builtinRole(item))
  const [id] = useState(() => editing ? profile.profile_id! : safeId())
  const [name, setName] = useState(() => creating ? '' : editing ? profile.display_name : t('builder.copyName',{ name: profileLabel(profile,t) }).slice(0,120))
  const [description, setDescription] = useState(() => creating || profile.built_in ? '' : profile.description || '')
  const fallback = profileCaption(base,t) || profileLabel(base,t)
  const [instructions, setInstructions] = useState(() => {
    const text = String(profile.document.instructions || '')
    return source ? text.slice((source.document.instructions || '').length).replace(/^\n\n/, '') : text
  })
  const config = profile.document.provider_config_id || 'builtin-codex'
  const [provider, setProvider] = useState<string>(config)
  const [model, setModel] = useState<Model>({ id: profile.document.model || '', effort: profile.document.reasoning_level || undefined })
  const [dirty, setDirty] = useState(false)
  const [discard, setDiscard] = useState(false)
  const discardRef = useRef<HTMLButtonElement>(null)
  const [details, setDetails] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<TranslationKey>()
  const errorRef = useRef<HTMLParagraphElement>(null)
  const options = (connections || []).filter(entry => direct.has(entry.adapter_id) && entry.runtime.reason_code !== 'KIMI_MCP_LINUX_ONLY')
  const entry = options.find(c => 'builtin-' + c.adapter_id === provider)
  const current = profileRoute(profile,connections)
  const providers = options.map(c => ({value:'builtin-' + c.adapter_id, label:c.display_name, icon:<ProviderLogo id={c.adapter_id} small/>}))
  if (!providers.some(item => item.value === config)) providers.push({value:config, label:current.provider, icon:<LockKeyhole size={16}/>})
  const initialManual = entry && !usesDeepSeekKey(entry.adapter_id) && entry.adapter_id !== 'model_api' &&
    model.id && !entry.models.some(m => m.id === model.id)
  const selected = initialManual ? {...model, manual:true} : model
  const route = entry?.adapter_id === 'codex' ? { ...entry, default_model: null } : entry
  const invalidModel = route ? !validModel(route, selected) : provider === 'builtin-model_api'
  const change = () => { setDirty(true); setError(undefined); setDiscard(false) }
  const close = () => {
    if (busy) return
    if (!dirty) return onClose()
    setDiscard(true)
    requestAnimationFrame(()=>discardRef.current?.focus())
  }
  const fail = (message: TranslationKey) => {
    setError(message)
    requestAnimationFrame(() => errorRef.current?.focus())
  }
  const submit = async () => {
    if (busy || discard || invalidModel) return
    if (!name.trim()) return fail('builder.required')
    if (profiles.some(p => p.profile_id !== id && profileLabel(p, t).trim().toLowerCase() === name.trim().toLowerCase())) return fail('builder.duplicate')
    const rules = role?.document.instructions
    const prompt = rules ? rules + (instructions.trim() ? '\n\n' + instructions : '') : instructions
    if (!prompt.trim()) return fail('builder.empty')
    if (prompt.length > 250000) return fail('builder.tooLong')
    const enabled = editing ? profile.enabled : true
    const doc = {
      ...base.document, profile_id:id, display_name:name.trim(), description:description.trim() || fallback,
      enabled, instructions:prompt, provider_config_id:provider, model:model.id || (entry && usesDeepSeekKey(entry.adapter_id) ? entry.default_model : null) || null,
      reasoning_level: model.effort || null,
    }
    setBusy(true)
    try {
      const result = await api.validateProfile(doc)
      if (!result.valid) return fail('builder.error')
      await api.importProfile(doc, false, editing ? profile.revision_id : 'new')
      onSaved(enabled)
    } catch (reason) {
      fail(reason instanceof CaoApiError && reason.status === 409 ? 'builder.conflict' : 'builder.error')
    } finally { setBusy(false) }
  }
  if (mode === 'view') return <SettingsDialog title={profileLabel(profile,t)} onClose={onClose} allowFullscreen>
    <p className="text-sm leading-6 text-gray-200">{profileCaption(profile,t)}</p>
    <p className="flex items-center gap-2 text-sm text-emerald-300"><ShieldCheck size={16}/>{t(accessKey(profile))}</p>
    <p className={helper}>{profile.built_in ? t('registry.modelAtLaunch') : [current.provider,current.model,profile.document.reasoning_level].filter(Boolean).join(' · ')}</p>
    <h3 className="flex items-center gap-2 border-t border-gray-700 pt-4 text-sm font-semibold"><FileText size={16}/>{t('builder.instructions')}</h3>
    <p className="whitespace-pre-wrap text-sm leading-6 text-gray-300">{profile.document.instructions}</p>
    <div className="flex flex-wrap gap-x-4 border-t border-gray-700 pt-2 text-sm text-emerald-300">
      <button type="button" disabled={!profile.enabled} className="inline-flex min-h-11 items-center gap-2 disabled:opacity-50" onClick={()=>onTechnical(api.previewProfile)}><Eye size={16}/>{t('builder.details')}</button>
      <button type="button" className="inline-flex min-h-11 items-center gap-2" onClick={()=>onTechnical(api.exportProfile)}><Download size={16}/>{t('registry.redactedExport')}</button>
      <button type="button" className="inline-flex min-h-11 items-center gap-2" onClick={onJson}><CodeXml size={16}/>{t('builder.json')}</button>
    </div>
  </SettingsDialog>
  return <SettingsDialog title={t(editing ? 'builder.edit' : mode === 'copy' ? 'builder.copyAction' : 'builder.add')}
    busy={busy} onClose={close} allowFullscreen actions={
      <button type="submit" form="profile-form" className={primary} disabled={busy || invalidModel || discard}>
        <Save size={16} aria-hidden/>{t('common.save')}
      </button>
    }>
    <form id="profile-form" className="space-y-4" onSubmit={event => {event.preventDefault(); void submit()}}>
      <fieldset className="min-w-0 space-y-4" disabled={busy || discard}>
        <label className={label}>{t('builder.name')}
          <input className={field} aria-required="true" maxLength={120} value={name} placeholder={t('builder.nameHint')}
            onChange={e => {change();setName(e.target.value)}}/>
        </label>
        {creating && <div>
          <p className={label}>{t('builder.base')}</p>
          <div role="group" aria-label={t('builder.base')} className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {templates.map(p => <button key={p.profile_id} type="button" aria-pressed={base.profile_id === p.profile_id}
              onClick={() => {change();setBase(p)}}
              className="inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-gray-700 px-1 py-1 text-xs text-gray-200 hover:border-emerald-500 aria-pressed:border-emerald-400 aria-pressed:bg-emerald-400/10 aria-pressed:text-emerald-200 sm:text-sm">
              <RoleIcon profile={p}/><span>{builtinRole(p)==='frontend' ? t('builder.frontend') : profileLabel(p,t)}</span>
            </button>)}
          </div>
        </div>}
        <div className="space-y-1.5 border-l-2 border-emerald-500 pl-3">
          {role && <p className={helper}>{!creating && <strong>{profileLabel(role,t)} · </strong>}{profileCaption(role,t)}</p>}
          <p className="flex items-center gap-2 text-xs font-medium text-emerald-300"><ShieldCheck size={15} className="shrink-0"/>{t(accessKey(base))}</p>
          {base.document.execution_mode === 'orchestrator' && <p className={helper}>{t('builder.team')}</p>}
          {role && <button type="button" aria-expanded={details} className="flex min-h-9 items-center gap-1 text-xs text-gray-200" onClick={()=>setDetails(!details)}>
            <ChevronDown size={14} className={details ? 'rotate-180' : ''}/>{t('builder.rules')}
          </button>}
          {role && details && <p className="whitespace-pre-wrap text-xs leading-5 text-gray-300">{role.document.instructions}</p>}
        </div>
        <label className={label}>{t('builder.guidance')}
          <textarea rows={4} value={instructions} onChange={e=>{change();setInstructions(e.target.value)}} className={field}
            placeholder={t(builtinRole(role || base) === 'reviewer' ? 'builder.example' : 'builder.placeholder')}/>
        </label>
        <p className={helper}>{t(role ? 'builder.help' : 'builder.explain')}</p>
        <div className="space-y-2 border-t border-gray-700 pt-3">
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <div className="min-w-0 space-y-1">
              <p className="text-xs text-gray-400">{t('common.provider')}</p>
              <ChoiceField label={t('common.provider')} className="w-full" value={provider} options={providers}
                onChange={value=>{ if (provider !== value) {change();setProvider(value);setModel({id:''})} }}/>
            </div>
            {route && (route.adapter_id !== 'model_api' || route.models.length > 0) &&
              <ModelField connection={route} value={selected} label={t('common.model')} onChange={value=>{change();setModel(value)}}/>}
          </div>
          <p className={helper}>{t('builder.pinned')}</p>
          {!entry && !failed && connections && <p className={helper}>{t('builder.notice')}</p>}
          {failed ? <p className={helper}>{t('builder.unavailable')}</p> : entry && !canLaunch(entry) &&
            <p role="status" className="text-xs leading-5 text-amber-200">{t(entry.adapter_id === 'model_api' ? 'builder.addConnection' : 'builder.offline')}</p>}
        </div>
        <label className={label}>{t('builder.description')} <span className="font-normal text-gray-400">({t('common.optional')})</span>
          <textarea rows={2} className={field} maxLength={500} placeholder={fallback} value={description} onChange={e=>{change();setDescription(e.target.value)}}/>
        </label>
        {editing && <p className={helper}>{t('builder.newRuns')}</p>}
      </fieldset>
      {error && <p tabIndex={-1} ref={errorRef} className="text-sm text-amber-200" role="alert">{t(error)}</p>}
    </form>
    {discard && <div role="alert" className="sticky bottom-0 space-y-2 rounded-xl border border-amber-600 bg-gray-900 p-3 text-sm">
      <strong>{t('builder.discard')}</strong>
      <p className={helper}>{t('builder.discardHint')}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" ref={discardRef} className={primary} onClick={()=>setDiscard(false)}>{t('builder.stay')}</button>
        <button type="button" className="min-h-11 px-2 text-rose-200" onClick={onClose}>{t('builder.leave')}</button>
      </div>
    </div>}
  </SettingsDialog>
}
