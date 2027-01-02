import { ModelConnections } from './ModelConnections'
import { brands, ProviderLogo } from './ProviderLogo'
import { type FormEvent, useRef, useState } from 'react'
import { Cloud, Cpu, ArrowUpRight, Check, Copy, Download, LoaderCircle, LogIn, RefreshCw, Search, ShieldCheck, Trash2, X } from 'lucide-react'
import { api, CaoApiError, type ConnectionId, type ProviderConnection } from '../api'
import { useI18n, type TranslationKey } from '../i18n'
import { connectionStatus, usesDeepSeekKey, type useProviderConnections } from '../providerConnections'
import { ConfirmModal } from './ConfirmModal'

const links = new Set([
  'code.claude.com', 'developers.openai.com', 'github.com', 'platform.deepseek.com',
  'docs.github.com', 'geminicli.com', 'antigravity.google', 'opencode.ai', 'kiro.dev', 'moonshotai.github.io', 'docs.aws.amazon.com',
  'www.deepseek.com', 'api-docs.deepseek.com', 'nodejs.org',
])
const help: Record<ConnectionId, TranslationKey> = {
  model_api: 'models.about',
  gemini_cli: 'connections.gemini',
  copilot_cli: 'connections.copilot',
  antigravity: 'connections.antigravity',
  opencode_cli: 'connections.opencode',
  kiro_cli: 'connections.kiro',
  kimi_cli: 'connections.kimi',
  q_cli: 'connections.amazon',
  codex: 'connections.codex',
  claude_code: 'connections.claude',
  deepseek_api: 'connections.api',
  deepseek_harness: 'connections.harness',
}
const errors: Record<string, TranslationKey> = {
  PROVIDER_INSTALL_FAILED: 'connections.installFailed',
  PROVIDER_ACTION_UNAVAILABLE: 'connections.unavailable',
  PROVIDER_ACTION_BUSY: 'connections.actionBusy',
  PROVIDER_ACTION_DECLINED: 'connections.declined',
  PROVIDER_LOGIN_FAILED: 'connections.loginFailed',
  DEEPSEEK_KEY_INVALID: 'connections.keyInvalid',
  DEEPSEEK_KEY_MANAGED: 'connections.managed',
  DEEPSEEK_CHECK_FAILED: 'connections.checkFailed',
  PROVIDER_STORAGE_FAILED: 'connections.storageFailed',
}
type Action = 'check' | 'login' | 'install' | 'save' | 'remove'
type RunAction = (...args: ['save', string] | [Exclude<Action, 'save'>]) => Promise<boolean>
const success: Record<Action, TranslationKey> = {
  check: 'connections.checked', login: 'connections.loginOpened', install: 'connections.installed',
  save: 'connections.saved', remove: 'connections.removed',
}
const working: Record<Action, TranslationKey> = {
  check: 'common.checking', login: 'connections.opening', install: 'connections.installing',
  save: 'common.saving', remove: 'common.working',
}

const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-gray-700 disabled:text-gray-300'
const secondary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-gray-600 px-3 py-2 text-sm text-gray-200 hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-60'
const subtleLink = 'inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-emerald-300 underline underline-offset-4 hover:text-emerald-200'

function OfficialLink({ url, labelKey }: { url?: string | null; labelKey: TranslationKey }) {
  const { t } = useI18n()
  if (!url) return null
  try {
    const link = new URL(url)
    if (link.protocol !== 'https:' || link.username || link.password || link.port || !links.has(link.hostname)) return null
    return <a className={subtleLink} target="_blank" rel="noopener noreferrer" href={link.href}>
      {t(labelKey)}<ArrowUpRight size={16} aria-hidden="true" />
    </a>
  } catch { return null }
}

function Command({ value }: { value: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState<boolean>()
  const copyLabel = t(copied === false ? 'output.copyFailed' : copied ? 'common.copied' : 'common.copy')
  return <div className="flex min-w-0 flex-wrap items-center gap-x-3 rounded-lg bg-gray-950 px-3 py-1">
    <code className="min-w-0 flex-1 basis-32 select-all whitespace-pre-wrap py-2 text-sm text-gray-100">{value}</code>
    <button type="button" aria-label={copyLabel} className="flex min-h-11 items-center gap-2 text-xs font-medium text-emerald-300" onClick={async () => {
      try { await navigator.clipboard.writeText(value); setCopied(true) }
      catch { setCopied(false) }
    }}>
      {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
      <span role="status">{copyLabel}</span>
    </button>
  </div>
}

function DeepSeekKey({ item, busy, run }: {
  item: ProviderConnection; busy: boolean
  run: RunAction
}) {
  const { t } = useI18n()
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const saved = item.api_key_configured
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!field.current || busy) return
    const value = field.current.value.trim()
    field.current.value = ''
    if (!value) return
    if (await run('save', value)) setEditing(false)
    else requestAnimationFrame(() => field.current?.focus())
  }

  return <div className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <h3 className="text-sm font-semibold text-gray-100">{t('connections.apiKey')}</h3>
      <OfficialLink url={item.instructions.login_url} labelKey="connections.keyPage" />
    </div>
    <p className="text-sm leading-5 text-gray-300">{t('connections.sharedKey')}</p>
    {(!saved || editing) && item.key_source !== 'environment' &&
      <p className="text-xs leading-5 text-gray-400">{t('connections.verifyOnSave')}</p>}
    {item.key_source === 'environment' ? <p className="text-sm text-sky-200">{t('connections.managed')}</p>
      : saved && !editing ? <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="mr-auto text-sm text-gray-200">{t('connections.stored')}</span>
        <button type="button" className={secondary} disabled={busy} onClick={() => {
          setEditing(true)
          requestAnimationFrame(() => field.current?.focus())
        }}>{t('connections.replace')}</button>
        <button type="button" disabled={busy} className="flex min-h-11 items-center gap-1.5 text-sm text-rose-300 disabled:opacity-60"
          onClick={() => setRemoving(true)}><Trash2 size={15} aria-hidden="true" />{t('connections.remove')}</button>
      </div> : <form onSubmit={submit} autoComplete="off" className="flex flex-wrap items-center gap-2">
        <input ref={field} aria-label={t('connections.apiKey')} placeholder={t('connections.keyHint')}
          type="password" autoComplete="new-password" autoCapitalize="none" spellCheck={false}
          className="min-h-11 min-w-0 flex-1 basis-40 rounded-lg border border-gray-600 bg-gray-950 px-3 text-base text-gray-100"
          required pattern=".*\S.*" disabled={busy} />
        <button className={primary} type="submit" disabled={busy}>{t('connections.save')}</button>
        {editing && <button type="button" className={secondary} onClick={() => setEditing(false)} disabled={busy}>{t('common.cancel')}</button>}
      </form>}
    <ConfirmModal open={removing} title={t('connections.removeTitle')} message={t('connections.removeBody')}
      onCancel={() => setRemoving(false)} confirmLabel={t('connections.remove')} loading={busy}
      onConfirm={() => { void run('remove').finally(() => setRemoving(false)) }} />
  </div>
}

function Status({ item }: { item: ProviderConnection }) {
  const { t } = useI18n()
  const status = connectionStatus(item)
  const color = status === 'connections.ready' ? 'text-emerald-300'
    : status === 'connections.unhealthy' ? 'text-rose-300'
      : status === 'connections.missing' ? 'text-gray-400' : 'text-amber-200'
  return <span className={`inline-flex items-center gap-2 text-xs font-medium ${color}`}>
    <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
    {t(status)}
  </span>
}

export function ProviderSetup({ connections }: {
  connections: ReturnType<typeof useProviderConnections>
}) {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [preset, setPreset] = useState('openai')
  const [id, setId] = useState<ConnectionId>()
  const [pending, setPending] = useState<Action>()
  const [note, setNote] = useState<{ error: boolean; message: TranslationKey }>()
  const running = useRef(false)
  const detail = useRef<HTMLElement>(null)
  const { data, state, reload, replace } = connections
  if (!data?.providers.length) return null
  const terms = query.toLowerCase().trim().split(/\s+/)
  const matches = data.providers.filter(p => {
    const names = [p.adapter_id === "model_api" ? p.models.map(m=>m.label).join(" ") : "", p.display_name, p.adapter_id, brands[p.adapter_id][2]].join(' ').toLowerCase()
    return terms.every(term => names.includes(term))
  })
  const item = matches.find(p => p.adapter_id === id) || matches[0] || data.providers[0]
  const { adapter_id: adapter, runtime, instructions } = item
  const desktop = data.desktop_confirmation
  const busy = Boolean(pending)
  const apiOnly = adapter === 'deepseek_api'
  const direct = ({codex:'openai',claude_code:'anthropic',gemini_cli:'gemini',kimi_cli:'moonshot',opencode_cli:'openrouter'} as Partial<Record<ConnectionId,string>>)[adapter]
  const models = data.providers.find(entry => entry.adapter_id === "model_api")
  const needsKey = usesDeepSeekKey(adapter)
  const linuxOnly = runtime.reason_code === 'KIMI_MCP_LINUX_ONLY'
  const needsInstall = !linuxOnly && !apiOnly && !runtime.installed
  const signIn = !linuxOnly && !needsKey && runtime.installed && (!runtime.available || runtime.availability === 'UNKNOWN' || adapter === 'opencode_cli')
  const selectProvider = (entry: ProviderConnection) => {
    setId(entry.adapter_id)
    setNote(undefined)
    requestAnimationFrame(() => {
      const pane = detail.current
      if (pane && pane.getBoundingClientRect().top > window.innerHeight * 0.55) {
        pane.focus({ preventScroll: true })
        pane.scrollIntoView?.({ block: 'start' })
      }
    })
  }
  const permission = item.permissions === 'ask' ? 'connections.ask'
    : item.permissions === 'workspace' ? apiOnly ? 'connections.workspace' : 'connections.workspaceRole'
      : undefined

  const run: RunAction = async (...[action, key]) => {
    if (running.current) return false
    setId(adapter)
    running.current = true
    setPending(action)
    setNote(undefined)
    try {
      const result = action === 'remove' ? await api.deleteProviderKey(adapter)
        : action === 'save' ? await api.saveProviderKey(adapter, key)
          : await api.runProviderAction(adapter, action)
      replace(result)
      if (needsKey && action !== 'install') await reload(result)
      setNote({ error: false, message: success[action] })
      return true
    } catch (reason) {
      const code = reason instanceof CaoApiError ? reason.reasonCode : undefined
      setNote({ error: true, message: code && Object.prototype.hasOwnProperty.call(errors, code) ? errors[code] : 'providers.operationFailed' })
      if (needsKey && action === 'check' && code !== 'PROVIDER_ACTION_DECLINED') await reload()
      return false
    } finally {
      running.current = false
      setPending(undefined)
    }
  }

  return <>
    <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(26rem,0.85fr)_minmax(0,1fr)] lg:gap-5">
      <div className="min-w-0 space-y-3">
        <div className="flex min-h-11 items-center gap-2 rounded-xl border border-gray-700 bg-gray-900 px-3 focus-within:border-emerald-400">
          <Search size={17} className="shrink-0 text-gray-400" aria-hidden="true" />
          <input type="text" disabled={busy} value={query} aria-label={t('connections.search')} placeholder={t('connections.search')}
            className="min-w-0 flex-1 bg-transparent text-base text-white outline-none placeholder:text-gray-400 sm:text-sm"
            onChange={event => { setQuery(event.target.value); setNote(undefined) }}
            onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); setQuery(''); setNote(undefined) } }} />
          {query && <button type="button" disabled={busy} aria-label={t('connections.clear')} className="grid size-10 place-items-center text-gray-300"
            onClick={() => { setQuery(''); setNote(undefined) }}><X size={16} aria-hidden="true"/></button>}
        </div>
        {models && <div className="grid grid-cols-2 gap-2">
          {([['openai','models.cloud', Cloud],['ollama','models.local',Cpu]] as const).map(([value,label,Icon]) =>
            <button key={value} type="button" disabled={busy} aria-controls="provider-panel"
              className="flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl bg-emerald-950/70 px-2 text-sm font-semibold text-emerald-200 hover:bg-emerald-900"
              onClick={()=>{ setPreset(value); setQuery(''); selectProvider(models) }}>
              <Icon size={17} className="shrink-0" aria-hidden/>{t(label)}
            </button>)}
        </div>}
        {!matches.length && <p role="status" className="p-3 text-sm text-gray-300">{t('connections.noMatches')}</p>}
        <div role="group" aria-label={t('common.provider')} className="grid max-h-[42dvh] min-w-0 grid-cols-2 gap-2 overflow-y-auto overscroll-contain p-0.5 sm:grid-cols-3 lg:max-h-none lg:grid-cols-2">
          {matches.map(entry => {
            const selected = entry.adapter_id === adapter
            const accent = brands[entry.adapter_id][1]
            return <button type="button" key={entry.adapter_id} aria-pressed={selected}
              aria-label={[entry.display_name, t(connectionStatus(entry))].join(' ')}
              aria-controls="provider-panel" disabled={busy} onClick={() => selectProvider(entry)}
              style={{ borderColor: selected ? accent : undefined, backgroundImage: 'linear-gradient(115deg, ' + accent + (selected ? '29' : '0c') + ', transparent)' }}
              className="flex min-w-0 flex-col items-start gap-2 rounded-2xl border border-gray-700/70 bg-gray-900 p-3 text-left transition-colors hover:bg-gray-800 focus-visible:outline-offset-[-3px] lg:flex-row lg:items-center lg:gap-3">
              <ProviderLogo id={entry.adapter_id}/>
              <span className="flex min-w-0 flex-col gap-1">
                <span className="text-sm font-semibold leading-5 text-gray-100">{entry.display_name}</span>
                <Status item={entry} />
              </span>
            </button>
          })}
        </div>
      </div>
      {matches.length > 0 && <article id="provider-panel" ref={detail} tabIndex={-1} aria-labelledby="provider-detail" className="min-w-0 scroll-mt-3 space-y-4 rounded-2xl border border-gray-700/70 bg-gray-900 p-4 sm:p-6 lg:sticky lg:top-24"
        style={{ backgroundImage: 'radial-gradient(ellipse at top left, ' + brands[adapter][1] + '1f, transparent 70%)' }}>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <ProviderLogo id={adapter}/>
            <h2 id="provider-detail" className="text-xl font-semibold text-white">{item.display_name}</h2>
            {runtime.version && <span className="text-xs text-gray-400">{runtime.version}</span>}
          </div>
          <p className="text-sm leading-6 text-gray-300">{t(help[adapter])}</p>
        </div>
        {adapter === 'model_api' ? <ModelConnections key={preset} item={item} vendor={preset} setVendor={setPreset} reload={reload}/> : <>
        {!needsKey && adapter !== 'opencode_cli' && <p className="text-sm text-gray-300">{t('models.account')}</p>}
        {direct && data.providers.some(p => p.adapter_id === 'model_api') && <button type="button" className={subtleLink} onClick={()=>{setPreset(direct);setQuery('');setId('model_api');setNote(undefined)}}>{t('models.direct')}</button>}
        {adapter === 'opencode_cli' && <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {Object.entries({ OpenRouter: 'openrouter', Ollama: 'ollama', Mistral: 'mistral-color', Groq: 'groq', 'xAI · Grok': 'grok' }).map(([name, icon]) =>
              <span key={icon} className="inline-flex items-center gap-2 rounded-full border border-gray-700 bg-gray-950/50 py-1 pl-1 pr-3 text-xs text-gray-200">
                <img className="size-6 rounded-full bg-white p-1" src={'/providers/' + icon + '.svg'} alt=""/>{name}
              </span>)}
          </div>
          <OfficialLink url="https://opencode.ai/docs/providers/" labelKey="connections.routes" />
          {runtime.installed && <Command value="opencode models"/>}
        </div>}
        {desktop && <p className="text-xs leading-5 text-gray-400">{t('connections.confirmDesktop')}</p>}
        {needsInstall && <div className="space-y-2">
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {item.can_install && <button type="button" disabled={busy} className={primary} onClick={() => void run('install')}>
              <Download size={16} aria-hidden="true" />{t('connections.install')}
            </button>}
            <OfficialLink url={instructions.install_url} labelKey="connections.installGuide" />
          </div>
          {!item.can_install && (adapter === 'deepseek_harness' || adapter === 'codex') &&
            <p className="text-xs leading-5 text-gray-400">{t('connections.npm')}</p>}
          {!item.can_install && instructions.install_command && <>
            <p className="text-xs leading-5 text-gray-400">{t('connections.onHost')}</p>
            <Command key={instructions.install_command} value={instructions.install_command} />
          </>}
        </div>}
        {needsKey && <DeepSeekKey key={adapter} item={item} busy={busy} run={run} />}
        {runtime.availability === 'UNKNOWN' && runtime.installed && !needsKey && !linuxOnly &&
          <p className="text-sm text-amber-200">{t('connections.checkCli')}</p>}
        {signIn && <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {item.can_login && <button type="button" className={primary} disabled={busy} onClick={() => void run('login')}>
              <LogIn size={16} aria-hidden="true" />{t('connections.login')}
            </button>}
            <OfficialLink url={instructions.login_url} labelKey="connections.loginGuide" />
          </div>
          {instructions.login_command && !item.can_login && <>
            <p className="text-xs leading-5 text-gray-400">{t('connections.onHost')}</p>
            <Command key={instructions.login_command} value={instructions.login_command} />
          </>}
        </div>}
        <div className="space-y-2 border-t border-gray-700/70 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" className={secondary} disabled={linuxOnly || busy || (needsKey && !item.api_key_configured)} onClick={() => void run('check')}>
              <RefreshCw size={15} aria-hidden="true" />{t(needsKey && item.api_key_configured ? 'connections.checkBalance' : 'connections.check')}
            </button>
            <Status item={item} />
          </div>
          {pending && <p role="status" className="flex items-center gap-2 text-sm text-sky-200">
            <LoaderCircle size={15} aria-hidden="true" className="animate-spin" />{t(working[pending])}
          </p>}
          {note && <p role={note.error ? 'alert' : 'status'} className={note.error ? 'text-sm text-red-300' : 'text-sm text-emerald-300'}>{t(note.message)}</p>}
          {state === 'error' && <p role="alert" className="text-sm text-amber-200">{t('connections.refreshFailed')} <button className="min-h-11 underline" onClick={() => void reload()}>{t('common.retry')}</button></p>}
        </div>
        {item.limits && <p className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-gray-300">
          {t('connections.balance')}<strong className="text-lg font-semibold tabular-nums text-gray-100">{item.limits.balance} {item.limits.currency}</strong>
        </p>}
        {permission && <div className="flex items-start gap-2 text-sm leading-5 text-gray-300">
          <ShieldCheck size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-gray-400" />
          <p>{t(permission)}</p>
        </div>}
        </>}
      </article>}
    </div>
  </>
}
