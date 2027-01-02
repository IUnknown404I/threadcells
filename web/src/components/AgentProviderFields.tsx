import { useState } from 'react'
import { ArrowUpRight, ChevronDown, LockKeyhole, RefreshCw } from 'lucide-react'
import type { AgentProfileInfo, ReasoningLevel, ConnectionId, ProviderConnection, ProviderInfo, SessionLaunchOptions, TeamRole } from '../api'
import { builtinRole } from '../profileCaption'
import { useI18n } from '../i18n'
import { canLaunch, connectedAdapter, connectionStatus, usesDeepSeekKey, type useProviderConnections } from '../providerConnections'
import { providerIsAvailable, providerSelectOption } from '../providerAvailability'
import { ProviderLogo } from './ProviderLogo'
import { ChoiceField } from './ChoiceField'
import { CustomSelect } from './CustomSelect'

const roles: TeamRole[] = ['developer', 'reviewer']
const manualId = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,95}$/
export type Model = { id: string; manual?: boolean; effort?: ReasoningLevel }
type Team = Partial<Record<TeamRole, { provider: ConnectionId; model: Model }>>
type Connections = ReturnType<typeof useProviderConnections>

function modelId(connection: ProviderConnection, model: Model) {
  return model.manual ? model.id : model.id || connection.default_model || connection.configured_model || ''
}

function levels(connection: ProviderConnection, model: Model): ReasoningLevel[] {
  const id = modelId(connection, model)
  const advertised = connection.models.find(item => item.id === id)?.reasoning_levels
  if (advertised) return advertised
  if (connection.adapter_id === 'antigravity' && !connection.models.length && model.effort) return [model.effort]
  if (connection.adapter_id === 'codex' && model.effort && ['minimal','low','medium','high'].includes(model.effort)) {
    return [model.effort]
  }
  if (connection.adapter_id === 'claude_code') {
    const name = id.toLowerCase().replace(/^claude-/, '')
    if (/^(opus-(4-[789]|[5-9])|sonnet-[5-9]|haiku-5-5|fable)(-|$)/.test(name)) return ['low', 'medium', 'high', 'xhigh', 'max']
    if (['', 'opus', 'sonnet'].includes(name) || /^(opus|sonnet)-4-6(-|$)/.test(name)) return ['low', 'medium', 'high', 'max']
  }
  if (usesDeepSeekKey(connection.adapter_id)) return ['low', 'high', 'max']
  return []
}

function missingDefault(connection: ProviderConnection, model: Model) {
  const id = modelId(connection, model)
  return connection.catalog_source === 'cli' && !model.manual && !model.id && Boolean(id) &&
    !connection.models.some(item => item.id === id)
}

function invalidPreset(connection: ProviderConnection, model: Model) {
  const preset = connection.configured_effort
  const allowed = levels(connection, model)
  return Boolean(!model.effort && preset && allowed.length && !allowed.includes(preset))
}

function launchModel(model: Model, entry?: ProviderConnection) {
  const id = model.id || entry?.default_model
  return { ...(id && { model: id }), ...(model.effort && { reasoning_level: model.effort }) }
}

export function validModel(connection: ProviderConnection, model: Model) {
  if (missingDefault(connection, model) || invalidPreset(connection, model)) return false
  if (model.effort && !levels(connection, model).includes(model.effort)) return false
  if (connection.adapter_id === "model_api") return !model.manual && connection.models.some(m=>m.id===model.id)
  if (model.manual) return !usesDeepSeekKey(connection.adapter_id) && manualId.test(model.id)
  return !model.id || connection.models.some(entry => entry.id === model.id)
}

export function ModelField({ connection, value, onChange, label, role }: {
  connection: ProviderConnection; value: Model; onChange: (next: Model) => void; label: string; role?: string
}) {
  const { t } = useI18n()
  const efforts = levels(connection, value)
  const reported = connection.models.find(item => item.id === modelId(connection, value))?.reasoning_levels
  const configured = connection.configured_model
  const fallback = configured ? t('launch.configured', { value: configured }) : t('registry.providerDefault')
  const preset = connection.configured_effort
  const effortLabel = preset ? t(`launch.${preset}`) : undefined
  const effectiveEffort = value.effort || preset
  const mismatch = invalidPreset(connection, value)
  const missing = missingDefault(connection, value)
  const [resetEffort, setResetEffort] = useState(false)
  const effortDefault = connection.adapter_id === 'deepseek_api' ? t('launch.thinkingOff')
    : effortLabel ? t('launch.configured', { value: effortLabel }) : t('registry.providerDefault')
  const options = [
    { value: '', label: connection.adapter_id === 'model_api' ? t('models.choose') : connection.default_model ? t('launch.defaultModel', { model: connection.default_model }) : fallback },
    ...connection.models.filter(model => model.id !== connection.default_model || model.id === value.id).map(model => ({ value: model.id, label: model.label || model.id })),
  ]
  if (connection.adapter_id !== "model_api" && !usesDeepSeekKey(connection.adapter_id)) options.push({ value: ':manual', label: t('launch.manualModel') })
  const invalid = !validModel(connection, value)
  const update = (next: Model) => {
    const keep = value.effort && levels(connection, next).includes(value.effort)
    setResetEffort(Boolean(value.effort && !keep))
    onChange(keep ? { ...next, effort: value.effort } : next)
  }
  return <><div className="min-w-0 space-y-1">
    <p className="text-xs text-gray-400">{t('common.model')}</p>
    <ChoiceField label={label} value={value.manual ? ':manual' : value.id} className="w-full [&>span]:whitespace-normal" options={options}
      onChange={id => update(id === ':manual' ? { id: '', manual: true } : { id })} />
    {value.manual && <input type="text" value={value.id} autoComplete="off" autoCorrect="off" spellCheck={false}
      aria-label={t('launch.modelId', { label })} aria-invalid={invalid} autoCapitalize="none"
      onChange={event => update({ id: event.target.value, manual: true })}
      className="min-h-11 w-full rounded-lg border border-gray-600 bg-gray-950 px-3 text-base text-gray-100"
      placeholder={t('launch.modelPlaceholder')} />}
    {invalid && !mismatch && !missing && !value.effort && <p className="text-xs leading-5 text-amber-200">{t(value.manual ? 'launch.invalidModel' : 'launch.modelChanged')}</p>}
  </div>
  {missing && <p role="alert" className="text-xs leading-5 text-amber-200 sm:col-span-2">{t('launch.missingDefault')}</p>}
  {connection.adapter_id === 'codex' && !missing && <p className="text-xs leading-5 text-gray-400 sm:col-span-2">
    {t(!reported?.length ? 'launch.unknownEffort' : connection.catalog_source === 'cli' ? 'launch.cliLevels' : 'launch.cacheLevels')}
  </p>}
  {(efforts.length > 0 || value.effort) && <div className="min-w-0 space-y-1 sm:col-span-2">
    <p className="text-xs text-gray-400">{t('common.reasoning')}</p>
    <ChoiceField className="w-full" label={role ? t('launch.reasoningFor', { role }) : t('common.reasoning')}
      value={value.effort || ''} options={[{ value: '', label: mismatch ? t('launch.chooseEffort') : effortDefault, disabled: mismatch },
        ...efforts.map(level => ({ value: level, label: t(`launch.${level}`) }))]}
      onChange={effort => { setResetEffort(false); onChange({ ...value, effort: efforts.find(item => item === effort) }) }}/>
    {(mismatch || (value.effort && !efforts.includes(value.effort))) && <p role="alert" className="text-xs leading-5 text-amber-200">{t('launch.incompatibleEffort')}</p>}
    {resetEffort && !mismatch && <p role="status" className="text-xs leading-5 text-amber-200">{t('launch.resetEffort')}</p>}
    {!mismatch && <p className="text-xs leading-5 text-gray-400">
      {t(effectiveEffort ? `launch.${effectiveEffort}Help` : 'launch.reasoningHelp')}
    </p>}
  </div>}
  {!role && !value.manual && connection.adapter_id !== 'model_api' && !connection.models.length &&
    <p className="text-xs leading-5 text-gray-400 sm:col-span-2">{t(connection.adapter_id === 'antigravity' ? 'launch.agyCheck' : 'launch.noList')}</p>}
  </>
}

function RouteFields({ role, provider, setProvider, model, onModel, entries }: {
  role?: TeamRole; provider: string; setProvider: (id: string) => void
  model: Model; onModel: (next: Model) => void; entries: ProviderConnection[]
}) {
  const { t } = useI18n()
  const roleLabel = role && t(role === 'developer' ? 'launch.developer' : 'launch.reviewer')
  const entry = entries.find(item => item.adapter_id === provider)
  const options = entries.map(item => ({
    value: item.adapter_id,
    icon: <ProviderLogo id={item.adapter_id} small/>,
    label: canLaunch(item) ? item.display_name : item.display_name + ' · ' + t(connectionStatus(item)),
    disabled: !canLaunch(item),
  }))
  const choices = role ? [{ value: '', label: t('launch.inherit') }, ...options] : options
  return <div className="grid min-w-0 gap-2 sm:grid-cols-2 sm:gap-3">
    <div className={`min-w-0 space-y-1 ${!entry && role ? 'sm:col-span-2' : ''}`}>
      <p className="text-xs text-gray-400">{roleLabel || t('common.provider')}</p>
      <ChoiceField className="w-full [&>span]:whitespace-normal" value={provider} options={choices} onChange={setProvider}
        label={roleLabel ? t('launch.providerFor', { role: roleLabel }) : t('common.provider')} />
    </div>
    {entry && <ModelField connection={entry} value={model} onChange={onModel} role={roleLabel}
      label={roleLabel ? t('launch.modelFor', { role: roleLabel }) : t('common.model')} />}
  </div>
}

function MixedTeam({ entries, team, setTeam }: { entries: ProviderConnection[]; team: Team; setTeam: (team: Team) => void }) {
  const { t } = useI18n()
  const [expanded, setExpanded] = useState(false)
  const overrides = roles.flatMap(role => {
    const member = team[role]
    if (!member) return []
    const connection = entries.find(entry => entry.adapter_id === member.provider)
    return [[t(role === 'developer' ? 'launch.developer' : 'launch.reviewer'), connection?.display_name || member.provider, connection?.models.find(m=>m.id===member.model.id)?.label || member.model.id, member.model.effort && t(`launch.${member.model.effort}`)].filter(Boolean).join(' · ')]
  })
  return <div className="rounded-xl border border-gray-700 bg-gray-900/40">
    <button type="button" aria-expanded={expanded} className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left"
      onClick={() => setExpanded(!expanded)}>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-gray-100">{t('launch.team')}</span>
        {overrides.length ? overrides.map(text => <span key={text} className="block text-xs leading-5 text-emerald-300">{text}</span>)
          : <span className="mt-1 block text-xs leading-5 text-gray-400">{t('launch.teamHint')}</span>}
      </span>
      <ChevronDown className={expanded ? 'rotate-180' : ''} size={16} aria-hidden="true" />
    </button>
    {expanded && <div className="space-y-3 border-t border-gray-700/80 p-3">
      {roles.map(role => {
        const member = team[role]
        return <RouteFields key={role} role={role} entries={entries} provider={member?.provider || ''}
          setProvider={provider => setTeam({ ...team, [role]: connectedAdapter(provider) ? { provider, model: { id: '' } } : undefined })}
          model={member?.model || { id: '' }}
          onModel={model => member && setTeam({ ...team, [role]: { ...member, model } })} />
      })}
      <p className="text-xs leading-5 text-gray-400">{t('launch.teamDetails')}</p>
    </div>}
  </div>
}

export function useAgentLaunch(profile: AgentProfileInfo | undefined, providers: ProviderInfo[], connections: Connections, newSession: boolean, scheduled = false) {
  const { t } = useI18n()
  const [explain, setExplain] = useState(false)
  const [chosen, setChosen] = useState<string>()
  const [model, setModel] = useState<Model>({ id: '' })
  const [team, setTeam] = useState<Team>({})
  const reset = (keepProvider = false) => {
    setExplain(false)
    if (!keepProvider) setChosen(undefined)
    setModel({ id: '' })
    setTeam({})
  }
  const setProvider = (id: string) => { setChosen(id); setModel({ id: '' }) }
  const entries = connections.data?.providers
  const fixed = profile && !builtinRole(profile)
  const config = profile?.provider_config_id
  const pinned = fixed && (profile.provider || (config?.startsWith('builtin-') && config.slice(8)))
  const preferred = entries?.find(item => item.adapter_id === 'codex' && connectionStatus(item) === 'connections.ready') || entries?.find(canLaunch)
  const legacy = providers.find(item => item.name === 'codex' && providerIsAvailable(item)) || providers.find(providerIsAvailable)
  const provider = pinned || chosen || preferred?.adapter_id || entries?.[0]?.adapter_id || legacy?.name || 'codex'
  const selected = entries?.find(item => item.adapter_id === provider)
  const allowTeam = newSession && Boolean(profile && builtinRole(profile) === 'supervisor')
  let selection: SessionLaunchOptions | undefined
  let blocked = !fixed && connections.state === 'loading'
  let fields
  if (fixed && (pinned || config)) {
    const pinnedModel = selected?.models.find(item => item.id === profile.model)
    const direct = pinned === 'model_api'
    const pinnedChoice = { id: profile.model || '', effort: profile.reasoning_level || undefined }
    const route = selected && { ...selected, default_model: null }
    const incompatible = route && (missingDefault(route, pinnedChoice) || invalidPreset(route, pinnedChoice) ||
      (pinnedChoice.effort && !levels(route, pinnedChoice).includes(pinnedChoice.effort)))
    const missing = (direct && !pinnedModel) || Boolean(incompatible)
    const loading = direct && connections.state === 'loading'
    blocked = missing || (direct && connections.state !== 'ready') || Boolean(selected && !canLaunch(selected))
    const modelName = direct ? (pinnedModel?.label || t(loading ? 'common.loading' : 'builder.modelMissing'))
      : pinnedModel?.label || profile.model || t('registry.providerDefault')
    const name = selected?.display_name || pinned || config
    fields = <div className="flex items-start gap-2 rounded-lg bg-gray-900/60 p-3 text-sm text-gray-300 [overflow-wrap:anywhere]">
      <LockKeyhole className="mt-0.5 shrink-0 text-gray-400" size={15} aria-hidden="true" />
      <div><p>{[name, modelName, profile.reasoning_level && t(`launch.${profile.reasoning_level}`)].filter(Boolean).join(' · ')}</p>
        <p className="mt-1 text-xs text-gray-400">{t('launch.pinned')}</p>
        {incompatible && <p role="alert" className="text-xs text-amber-200">{t('launch.incompatibleProfile')}</p>}
        {blocked && !loading && <a className="inline-flex min-h-11 items-center text-xs text-amber-200 underline" href={missing ? "/settings/profiles" : "/settings/providers"}
          target="_blank" rel="noopener noreferrer">{t(missing ? 'builder.edit' : 'launch.connect')}</a>}
      </div>
    </div>
  } else if (!entries && connections.state === 'loading') {
    fields = <p role="status" className="text-sm text-gray-400">{t('common.loading')}</p>
  } else if (entries && !profile) {
    fields = null
  } else if (entries && !fixed) {
    const available = selected && canLaunch(selected)
    const invalidTeam = allowTeam && roles.some(role => {
      const member = team[role]
      if (!member) return false
      const entry = entries.find(item => item.adapter_id === member.provider)
      return !entry || !canLaunch(entry) || !validModel(entry, member.model)
    })
    blocked = !available || !validModel(selected, model) || invalidTeam || connections.state !== 'ready'
    if (profile && !blocked) {
      selection = { provider_override: true, ...launchModel(model, selected) }
      if (allowTeam) {
        for (const role of roles) {
          const member = team[role]
          if (member) {
            selection.team ??= {}
            selection.team[role] = { provider: member.provider, ...launchModel(member.model, entries.find(item => item.adapter_id === member.provider)) }
          }
        }
      }
    }
    fields = <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
      <RouteFields entries={entries} provider={provider} setProvider={setProvider} model={model} onModel={setModel} />
      <button type="button" aria-expanded={explain} onClick={() => setExplain(!explain)}
        className="inline-flex min-h-10 items-center gap-1.5 text-left text-xs font-semibold text-gray-300 hover:text-emerald-300">
        <ChevronDown className={explain ? 'rotate-180' : ''} size={15} aria-hidden="true"/>{t(scheduled ? 'flows.explain' : 'launch.explain')}
      </button>
      {explain && <div className="space-y-1 text-xs leading-5 text-gray-300">
        <p>{t(scheduled ? 'flows.recurring' : 'launch.once')}</p>
        <p>{t(provider === 'codex' ? 'launch.cached' : 'launch.providerList')}</p>
      </div>}
      {!available && <p role="status" className="text-sm text-amber-200">{t('launch.noConnection')}</p>}
      {allowTeam && <MixedTeam entries={entries} team={team} setTeam={setTeam} />}
      {invalidTeam && <p role="alert" className="text-sm text-amber-200">{t('launch.teamInvalid')}</p>}
      <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs">
        <a className="inline-flex min-h-11 items-center gap-1.5 text-emerald-300 underline underline-offset-4"
          href="/settings/providers" target="_blank" rel="noopener noreferrer">{t('launch.connect')}<ArrowUpRight size={14} aria-hidden="true" /></a>
        <button type="button" className="inline-flex min-h-11 items-center gap-1.5 text-gray-300 hover:text-white"
          disabled={connections.state === 'loading'} onClick={() => void connections.reload()}>
          <RefreshCw size={13} aria-hidden="true" />{t(connections.state === 'loading' ? 'common.loading' : 'launch.reload')}
        </button>
      </div>
      {connections.state === 'error' && <p role="alert" className="text-sm text-amber-200">{t('connections.refreshFailed')}</p>}
    </div>
  } else {
    if (profile && !fixed) {
      blocked = !connectedAdapter(provider) || !providers.some(item => item.name === provider && providerIsAvailable(item)) || provider === 'model_api'
      if (!blocked) selection = { provider_override: true }
    }
    fields = <div className="min-w-0">
      {connections.state === 'error' && <button type="button" className="min-h-11 text-sm text-amber-200" onClick={() => void connections.reload()}>
        {t('connections.refreshFailed')} {t('launch.reload')}
      </button>}
      <p className="mb-1 text-xs text-gray-400">{t('common.provider')}</p>
      <CustomSelect value={provider} onChange={setProvider} placeholder={t('common.selectProvider')}
        options={providers.map(item => providerSelectOption(item, t))} />
    </div>
  }

  return { provider, selection, fields, blocked, reset }
}
