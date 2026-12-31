import { useState } from 'react'
import { ArrowUpRight, ChevronDown, LockKeyhole, RefreshCw } from 'lucide-react'
import type { AgentProfileInfo, ConnectionId, ProviderConnection, ProviderInfo, SessionLaunchOptions, TeamRole } from '../api'
import { useI18n } from '../i18n'
import { canLaunch, connectedAdapter, connectionStatus, usesDeepSeekKey, type useProviderConnections } from '../providerConnections'
import { providerIsAvailable, providerSelectOption } from '../providerAvailability'
import { ChoiceField } from './ChoiceField'
import { CustomSelect } from './CustomSelect'

const roles: TeamRole[] = ['developer', 'reviewer']
const manualId = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,95}$/
type Model = { id: string; manual?: boolean }
type Team = Partial<Record<TeamRole, { provider: ConnectionId; model: Model }>>
type Connections = ReturnType<typeof useProviderConnections>

export function allowsProviderChoice(profile: AgentProfileInfo) {
  return (profile.built_in ?? profile.source === 'built-in') && !profile.owner_authorization_required
    && ['code_supervisor', 'developer', 'reviewer'].includes(profile.name)
}

function validModel(connection: ProviderConnection, model: Model) {
  if (model.manual) return !usesDeepSeekKey(connection.adapter_id) && manualId.test(model.id)
  return !model.id || connection.models.some(entry => entry.id === model.id)
}

function ModelField({ connection, value, onChange, label }: {
  connection: ProviderConnection; value: Model; onChange: (next: Model) => void; label: string
}) {
  const { t } = useI18n()
  const options = [
    { value: '', label: connection.default_model ? t('launch.defaultModel', { model: connection.default_model }) : t('registry.providerDefault') },
    ...connection.models.filter(model => model.id !== connection.default_model).map(model => ({ value: model.id, label: model.label || model.id })),
  ]
  if (!usesDeepSeekKey(connection.adapter_id)) options.push({ value: ':manual', label: t('launch.manualModel') })
  const invalid = !validModel(connection, value)
  return <div className="min-w-0 space-y-1">
    <p className="text-xs text-gray-400">{t('common.model')}</p>
    <ChoiceField label={label} value={value.manual ? ':manual' : value.id} className="w-full [&>span]:whitespace-normal" options={options}
      onChange={id => onChange(id === ':manual' ? { id: '', manual: true } : { id })} />
    {value.manual && <input type="text" value={value.id} autoComplete="off" autoCorrect="off" spellCheck={false}
      aria-label={t('launch.modelId', { label })} aria-invalid={invalid} autoCapitalize="none"
      onChange={event => onChange({ id: event.target.value, manual: true })}
      className="min-h-11 w-full rounded-lg border border-gray-600 bg-gray-950 px-3 text-base text-gray-100"
      placeholder={t('launch.modelPlaceholder')} />}
    {invalid && <p className="text-xs leading-5 text-amber-200">{t(value.manual ? 'launch.invalidModel' : 'launch.modelChanged')}</p>}
  </div>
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
    {entry && <ModelField connection={entry} value={model} onChange={onModel}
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
    return [[t(role === 'developer' ? 'launch.developer' : 'launch.reviewer'), connection?.display_name || member.provider, member.model.id].filter(Boolean).join(' · ')]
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

export function useAgentLaunch(profile: AgentProfileInfo | undefined, providers: ProviderInfo[], connections: Connections, newSession: boolean) {
  const { t } = useI18n()
  const [chosen, setChosen] = useState<string>()
  const [model, setModel] = useState<Model>({ id: '' })
  const [team, setTeam] = useState<Team>({})
  const reset = (keepProvider = false) => {
    if (!keepProvider) setChosen(undefined)
    setModel({ id: '' })
    setTeam({})
  }
  const setProvider = (id: string) => { setChosen(id); setModel({ id: '' }) }
  const entries = connections.data?.providers
  const fixed = profile && !allowsProviderChoice(profile)
  const config = profile?.provider_config_id
  const pinned = fixed && (profile.provider || (config?.startsWith('builtin-') && config.slice(8)))
  const preferred = entries?.find(item => item.adapter_id === 'codex' && canLaunch(item)) || entries?.find(canLaunch)
  const legacy = providers.find(item => item.name === 'codex' && providerIsAvailable(item)) || providers.find(providerIsAvailable)
  const provider = pinned || chosen || preferred?.adapter_id || entries?.[0]?.adapter_id || legacy?.name || 'codex'
  const selected = entries?.find(item => item.adapter_id === provider)
  const allowTeam = newSession && profile?.name === 'code_supervisor'
  let selection: SessionLaunchOptions | undefined
  let blocked = !fixed && connections.state === 'loading'
  let fields
  if (fixed && (pinned || config)) {
    blocked = Boolean(selected && !canLaunch(selected))
    const name = selected?.display_name || pinned || config
    fields = <div className="flex items-start gap-2 rounded-lg bg-gray-900/60 p-3 text-sm text-gray-300 [overflow-wrap:anywhere]">
      <LockKeyhole className="mt-0.5 shrink-0 text-gray-400" size={15} aria-hidden="true" />
      <div><p>{[name, profile.model || t('registry.providerDefault')].filter(Boolean).join(' · ')}</p>
        <p className="mt-1 text-xs text-gray-400">{t('launch.pinned')}</p>
        {blocked && <a className="inline-flex min-h-11 items-center text-xs text-amber-200 underline" href="/settings/providers"
          target="_blank" rel="noopener noreferrer">{t('launch.connect')}</a>}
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
      selection = { provider_override: true, ...(model.id && { model: model.id }) }
      if (allowTeam) {
        for (const role of roles) {
          const member = team[role]
          if (member) {
            selection.team ??= {}
            selection.team[role] = { provider: member.provider, ...(member.model.id && { model: member.model.id }) }
          }
        }
      }
    }
    fields = <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
      <RouteFields entries={entries} provider={provider} setProvider={setProvider} model={model} onModel={setModel} />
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
    fields = <div className="min-w-0">
      <p className="mb-1 text-xs text-gray-400">{t('common.provider')}</p>
      <CustomSelect value={provider} onChange={setProvider} placeholder={t('common.selectProvider')}
        options={providers.map(item => providerSelectOption(item, t))} />
    </div>
  }

  return { provider, selection, fields, blocked, reset }
}
