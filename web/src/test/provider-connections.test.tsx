import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { api, CaoApiError, type ProviderConnection, type ProviderConnections } from '../api'
import { AgentPanel } from '../components/AgentPanel'
import { ControlPlaneSettings } from '../components/ControlPlaneSettings'
import { APP_LOCALE_STORAGE_KEY, I18nProvider } from '../i18n'
import { useStore } from '../store'
import { installUiReadModelSpies } from './ui-read-model-mocks'

const ready = { installed: true, available: true, availability: 'INSTALLED_AND_READY' as const }
const missing = { installed: false, available: false, availability: 'NOT_INSTALLED' as const }
const base = { runtime: ready, can_install: false, can_login: false, instructions: {}, models: [] }
const codex: ProviderConnection = { ...base, adapter_id: 'codex', display_name: 'Codex' }
const claude: ProviderConnection = { ...base, adapter_id: 'claude_code', display_name: 'Claude Code', permissions: 'ask' }
const deepseek: ProviderConnection = {
  ...base, adapter_id: 'deepseek_api', display_name: 'DeepSeek API', permissions: 'workspace',
  api_key_configured: true, key_source: 'local', default_model: 'model-a', models: [{ id: 'model-a' }, { id: 'model-b' }],
  instructions: { login_url: 'https://platform.deepseek.com/api_keys' },
}
const harness: ProviderConnection = { ...deepseek, adapter_id: 'deepseek_harness', display_name: 'DeepSeek Harness' }
const catalog = (...providers: ProviderConnection[]): ProviderConnections => ({
  platform: 'windows', desktop_confirmation: false, providers,
})
const operator = {
  configured: true, authenticated: true, expires_in_seconds: 180,
  session_ttl_seconds: 300, verifier_reference: 'OPERATOR',
}
const settings = () => render(<I18nProvider><ControlPlaneSettings section="providers" navigate={vi.fn()} /></I18nProvider>)
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const choose = (name: string, option: string) => {
  fireEvent.click(screen.getByRole('combobox', { name }))
  fireEvent.click(screen.getByRole('option', { name: option }))
}

beforeEach(() => {
  vi.spyOn(api, 'getOperatorSession').mockResolvedValue(operator)
  vi.spyOn(api, 'getProviderConnections').mockResolvedValue(catalog(codex, claude, harness, deepseek))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.removeItem(APP_LOCALE_STORAGE_KEY)
})

describe('Provider connections', () => {
  it('pins connected providers, filters aliases and keeps details in sync', async () => {
    const gemini = { ...base, adapter_id: 'gemini_cli' as const, display_name: 'Gemini CLI', runtime: missing }
    const installed = { ...claude, runtime: { ...ready, availability: 'UNKNOWN' as const } }
    vi.mocked(api.getProviderConnections).mockResolvedValue(catalog(gemini, installed, codex))
    settings()
    const search = await screen.findByRole('textbox', { name: 'Search providers' })
    const list = screen.getByRole('group', { name: 'Provider' })
    expect(within(list).getAllByRole('button')[0]).toHaveAccessibleName('Codex Ready')
    fireEvent.change(search, { target: { value: ' GOOGLE  Gemini ' } })
    expect(screen.getByRole('heading', { name: 'Gemini CLI' })).toBeVisible()
    expect(within(list).getAllByRole('button')).toHaveLength(1)
    fireEvent.change(search, { target: { value: 'чАтГпТ' } })
    expect(screen.getByRole('heading', { name: 'Codex' })).toBeVisible()
    fireEvent.change(search, { target: { value: 'zzzz' } })
    expect(screen.queryByRole('article')).toBeNull()
    fireEvent.click(button('Clear search'))
    expect(within(list).getAllByRole('button')).toHaveLength(3)
  })

  it('runs installation, interactive login and verification only when requested', async () => {
    vi.mocked(api.getOperatorSession).mockResolvedValue({ ...operator, authenticated: false, configured: false })
    vi.mocked(api.getProviderConnections).mockResolvedValue({
      ...catalog({ ...codex, runtime: missing, can_install: true, instructions: { install_url: 'https://developers.openai.com/codex/' } }),
      desktop_confirmation: true,
    })
    const installed = { ...codex, runtime: { ...ready, available: false, availability: 'INSTALLED_NOT_AUTHENTICATED' as const }, can_login: true }
    const action = vi.spyOn(api, 'runProviderAction').mockResolvedValueOnce(installed).mockResolvedValueOnce(installed).mockResolvedValueOnce(codex)
    settings()
    expect(await screen.findByText(/Windows dialog/)).toBeVisible()
    expect(screen.getByRole('link', { name: 'Installation guide' })).toHaveAttribute('href', 'https://developers.openai.com/codex/')
    expect(action).not.toHaveBeenCalled()
    fireEvent.click(button('Install from official source'))
    await screen.findByText('Installation finished')
    fireEvent.click(button('Open sign-in window'))
    await screen.findByText(/Finish signing in/)
    fireEvent.click(button('Check connection'))
    await screen.findByText('Connection status updated')
    expect(action.mock.calls).toEqual([['codex', 'install'], ['codex', 'login'], ['codex', 'check']])
    expect(button(/Codex Ready/)).toHaveAttribute('aria-pressed', 'true')
  })

  it('allows reading host instructions while locked and rejects untrusted links', async () => {
    vi.mocked(api.getOperatorSession).mockResolvedValue({ ...operator, authenticated: false })
    vi.mocked(api.getProviderConnections).mockResolvedValue({
      ...catalog({ ...claude, runtime: missing, instructions: {
        install_command: 'example install', install_url: 'https://code.claude.com.untrusted.invalid/install',
      } }, deepseek), platform: 'linux',
    })
    settings()
    fireEvent.click(await screen.findByRole('button', { name: /Claude Code/ }))
    expect(await screen.findByText('example install')).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Installation guide' })).toBeNull()
    expect(button('Check connection')).toBeDisabled()
    fireEvent.click(button(/DeepSeek API/))
    expect(button('Replace key')).toBeDisabled()
    expect(button('Remove key')).toBeDisabled()
    expect(screen.queryByLabelText('DeepSeek API key')).toBeNull()
  })

  it('makes host login instructions accessible without configuring an operator', async () => {
    vi.mocked(api.getOperatorSession).mockResolvedValue({ ...operator, configured: false, authenticated: false })
    vi.mocked(api.getProviderConnections).mockResolvedValue(catalog({
      ...codex, runtime: { ...ready, availability: 'UNKNOWN' }, instructions: { login_command: 'codex login' },
    }))
    settings()
    expect(await screen.findByText('codex login')).toBeVisible()
    expect(button('Copy')).toBeEnabled()
    expect(screen.getByText(/Set up operator access/)).toBeVisible()
    expect(button('Check connection')).toBeDisabled()
    expect(screen.queryByText('Unlock operator access below')).toBeNull()
    expect(screen.queryByText('Open sign-in window')).toBeNull()
  })

  it('never puts an existing key into the form or reflects rejected input in errors or storage', async () => {
    const fake = 'synthetic-input-only'
    const save = vi.spyOn(api, 'saveProviderKey').mockRejectedValue(new CaoApiError(fake, fake, 422, 'DEEPSEEK_KEY_INVALID'))
    settings()
    fireEvent.click(await screen.findByRole('button', { name: /DeepSeek API/ }))
    fireEvent.click(button('Replace key'))
    const field = screen.getByLabelText('DeepSeek API key') as HTMLInputElement
    expect(field.type).toBe('password')
    expect(field.value).toBe('')
    fireEvent.change(field, { target: { value: fake } })
    fireEvent.click(button('Save key'))
    expect(field.value).toBe('')
    expect(await screen.findByRole('alert')).toHaveTextContent('DeepSeek rejected the key')
    expect(save).toHaveBeenCalledWith('deepseek_api', fake)
    expect(document.body.innerHTML).not.toContain(fake)
    expect(JSON.stringify([localStorage, sessionStorage])).not.toContain(fake)
  })

  it('refreshes both connections after a key change, shows only measured limits and confirms removal', async () => {
    const absent = { ...deepseek, api_key_configured: false, key_source: 'none' as const }
    vi.mocked(api.getProviderConnections)
      .mockResolvedValueOnce(catalog(absent, { ...absent, adapter_id: 'deepseek_harness' }))
      .mockResolvedValueOnce(catalog(deepseek, harness))
      .mockResolvedValueOnce(catalog(deepseek, harness))
      .mockResolvedValue(catalog(absent))
    const check = vi.spyOn(api, 'runProviderAction').mockResolvedValue({ ...deepseek, limits: { balance: '42.10', currency: 'USD' } })
    vi.spyOn(api, 'saveProviderKey').mockResolvedValue({ ...deepseek, limits: { balance: '43.00', currency: 'USD' } })
    const remove = vi.spyOn(api, 'deleteProviderKey').mockResolvedValue(absent)
    settings()
    const field = await screen.findByLabelText('DeepSeek API key')
    expect(button('Check connection')).toBeDisabled()
    expect(screen.queryByText(/Balance at/)).toBeNull()
    fireEvent.change(field, { target: { value: 'synthetic-input' } })
    fireEvent.click(button('Save key'))
    expect(await screen.findByText('Key saved on this host')).toBeVisible()
    expect(button(/DeepSeek Harness Ready/)).toBeVisible()
    expect(check).not.toHaveBeenCalled()
    expect(await screen.findByText('43.00 USD')).toBeVisible()
    fireEvent.click(button('Check key and balance'))
    expect(await screen.findByText('42.10 USD')).toBeVisible()
    fireEvent.click(button('Remove key'))
    expect(remove).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove key' }))
    await screen.findByLabelText('DeepSeek API key')
    expect(remove).toHaveBeenCalledWith('deepseek_api')
    expect(screen.queryByText('42.10 USD')).toBeNull()
    expect(api.getProviderConnections).toHaveBeenCalledTimes(4)
  })

  it('drops the old balance when the next explicit check fails', async () => {
    const old = { ...deepseek, limits: { currency: 'USD', balance: '9.51' } }
    vi.mocked(api.getProviderConnections).mockResolvedValueOnce(catalog(old)).mockResolvedValue(catalog({
      ...deepseek, runtime: { ...ready, availability: 'UNKNOWN' },
    }))
    vi.spyOn(api, 'runProviderAction').mockRejectedValue(new CaoApiError('test', 'test', 503, 'DEEPSEEK_CHECK_FAILED'))
    settings()
    await screen.findByText('9.51 USD')
    fireEvent.click(button('Check key and balance'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t reach DeepSeek')
    expect(screen.queryByText('9.51 USD')).toBeNull()
    expect(button(/DeepSeek API Not checked/)).toBeVisible()
  })

  it('explains a host-managed key in Russian without showing write controls', async () => {
    localStorage.setItem(APP_LOCALE_STORAGE_KEY, 'ru')
    vi.mocked(api.getProviderConnections).mockResolvedValue(catalog({ ...deepseek, key_source: 'environment' }))
    settings()
    expect(await screen.findByText(/Ключ задан в окружении сервера/)).toBeVisible()
    expect(screen.queryByText('Заменить ключ')).toBeNull()
    expect(screen.queryByText('Удалить ключ')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Подключение провайдеров' })).toBeVisible()
  })
})

describe('Per-agent model selection', () => {
  beforeEach(() => {
    useStore.setState({ sessions: [], activeSession: null, activeSessionDetail: null, terminalStatuses: {}, snackbar: null, connected: true })
    installUiReadModelSpies()
    vi.spyOn(api, 'listSessions').mockResolvedValue([])
    vi.spyOn(api, 'listProjects').mockResolvedValue([])
    vi.spyOn(api, 'listProfiles').mockResolvedValue([
      { name: 'supervisor', source: 'built-in', description: 'Coordinate' },
      { name: 'developer', source: 'built-in', description: 'Edit' },
      { name: 'reviewer', source: 'built-in', description: 'Review' },
      { name: 'locked', source: 'custom', description: '', provider: 'claude_code', model: 'locked-model' },
    ])
    vi.spyOn(api, 'listProviders').mockResolvedValue([{ name: 'codex', binary: 'codex', installed: true }])
  })

  it('validates a manual ID and sends only the selected roles for a mixed team', async () => {
    const create = vi.spyOn(api, 'createSession').mockResolvedValue({} as never)
    render(<AgentPanel navigationIntent="create-session" />)
    expect(await screen.findByRole('button', { name: 'Supervisor' })).toHaveAttribute('aria-pressed', 'true')
    choose('Model', 'Enter model ID')
    const input = screen.getByLabelText('Model ID')
    fireEvent.change(input, { target: { value: 'bad model' } })
    expect(button('Create Session')).toBeDisabled()
    fireEvent.change(input, { target: { value: 'org/code:v3' } })
    fireEvent.click(button(/Providers for delegated tasks/))
    choose('Developer · provider', 'Claude Code')
    choose('Reviewer · provider', 'DeepSeek API')
    choose('Reviewer · model', 'model-b')
    fireEvent.click(button('Create Session'))
    await waitFor(() => expect(create).toHaveBeenCalledWith(
      'codex', 'supervisor', undefined, undefined, undefined, undefined,
      { provider_override: true, model: 'org/code:v3', team: {
        developer: { provider: 'claude_code' }, reviewer: { provider: 'deepseek_api', model: 'model-b' },
      } },
    ))
  })

  it('uses catalog CLI choices for the supervisor and both delegated roles', async () => {
    vi.mocked(api.getProviderConnections).mockResolvedValue(catalog(
      codex,
      { ...base, adapter_id: 'gemini_cli', display_name: 'Gemini CLI' },
      { ...base, adapter_id: 'opencode_cli', display_name: 'OpenCode' },
      { ...base, adapter_id: 'copilot_cli', display_name: 'GitHub Copilot CLI' },
    ))
    const create = vi.spyOn(api, 'createSession').mockResolvedValue({} as never)
    render(<AgentPanel navigationIntent="create-session" />)
    await screen.findByRole('button', { name: 'Supervisor' })
    choose('Provider', 'Gemini CLI')
    fireEvent.click(button(/Providers for delegated tasks/))
    choose('Developer · provider', 'OpenCode')
    choose('Reviewer · provider', 'GitHub Copilot CLI')
    fireEvent.click(button('Create Session'))
    await waitFor(() => expect(create).toHaveBeenCalledWith(
      'gemini_cli', 'supervisor', undefined, undefined, undefined, undefined,
      { provider_override: true, team: {
        developer: { provider: 'opencode_cli' }, reviewer: { provider: 'copilot_cli' },
      } },
    ))
  })

  it('does not override pinned profiles or retain a previous model', async () => {
    const create = vi.spyOn(api, 'createSession').mockResolvedValue({} as never)
    render(<AgentPanel navigationIntent="create-session" />)
    fireEvent.click(await screen.findByText('Developer'))
    choose('Provider', 'DeepSeek Harness')
    choose('Model', 'model-b')
    fireEvent.click(button('Select a profile...'))
    fireEvent.click(await screen.findByRole('button', { name: /^locked\b/ }))
    expect(await screen.findByText(/locked-model/)).toBeVisible()
    expect(screen.queryByRole('combobox', { name: 'Model' })).toBeNull()
    fireEvent.click(button('Create Session'))
    await waitFor(() => expect(create).toHaveBeenCalledWith('claude_code', 'locked', undefined, undefined, undefined, undefined, undefined))
  })

  it('adds an agent with its own provider and never sends team settings', async () => {
    useStore.setState({ sessions: [{ id: 'cao-existing', name: 'cao-existing', status: 'active', created_at: '100' }] })
    vi.spyOn(api, 'getSessionWorkingDirectory').mockResolvedValue({ working_directory: '/test' })
    const add = vi.spyOn(api, 'addTerminalToSession').mockResolvedValue({} as never)
    render(<AgentPanel />)
    fireEvent.click(await screen.findByRole('button', { name: 'Expand existing' }))
    fireEvent.click(await screen.findByText('Add Agent'))
    fireEvent.click(await screen.findByRole('button', { name: 'Developer' }))
    fireEvent.click(await screen.findByRole('button', { name: /^Reviewer Reviews/ }))
    choose('Provider', 'DeepSeek API')
    expect(screen.queryByText('Providers for delegated tasks')).toBeNull()
    fireEvent.click(button('Add'))
    await waitFor(() => expect(add).toHaveBeenCalledWith('cao-existing', 'deepseek_api', 'reviewer', '/test', undefined, { provider_override: true }))
  })
})

it('transports overrides in JSON, with only the content type in request headers', async () => {
  const fetch = vi.fn().mockImplementation(async () => Response.json({}))
  vi.stubGlobal('fetch', fetch)
  const settings = { provider_override: true as const, model: 'example/model' }
  await api.createSession('codex', 'developer', undefined, undefined, undefined, undefined, settings)
  await api.addTerminalToSession('example', 'codex', 'reviewer', undefined, undefined, settings)
  await api.saveProviderKey('deepseek_api', 'synthetic-test-key')
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    '/sessions?provider=codex&agent_profile=developer',
    '/sessions/example/terminals?provider=codex&agent_profile=reviewer',
    '/api/v1/provider-connections/deepseek_api/key',
  ])
  expect(fetch.mock.calls.map(([, opts]) => JSON.parse(opts.body))).toEqual([settings, settings, { api_key: 'synthetic-test-key' }])
  expect(fetch.mock.calls[2][1].method).toBe('PUT')
  expect(fetch.mock.calls.slice(0, 2).map(([, options]) => options.headers)).toEqual([
    { 'Content-Type': 'application/json' }, { 'Content-Type': 'application/json' },
  ])
})
