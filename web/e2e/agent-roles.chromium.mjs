import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { createServer as createViteServer } from 'vite'
import { chromium } from 'playwright'

const webRoot = fileURLToPath(new URL('..', import.meta.url))
const session = { id: 'stable-existing-lifetime', name: 'cao-existing', status: 'active', created_at: '1' }
const existingAgent = { id: 'existing-agent', tmux_session: session.name, tmux_window: '0', provider: 'codex', agent_profile: 'supervisor', last_active: null }
const profiles = ['supervisor', 'developer', 'reviewer', 'architect', 'frontend', 'investigator'].map(name => ({
  name, description: name, source: 'built-in', built_in: true,
  execution_mode: name === 'supervisor' ? 'orchestrator' : ['architect', 'investigator', 'reviewer'].includes(name) ? 'reviewer' : 'executor',
}))
const providers = [['codex', 'Codex'], ['claude_code', 'Claude Code']].map(([adapter_id, display_name]) => ({
  adapter_id, display_name, runtime: { installed: true, available: true, availability: 'INSTALLED_AND_READY' },
  models: [], instructions: {}, can_login: false, can_install: false,
}))
const projects = [{ projectId: 'default-project', name: 'Sample Project', path: '/workspace/default-project', description: null, isDefault: true }]
const expectedWorkingDirectory = '/workspace/existing-session'
const requests = []
const unexpected = []
const evidence = process.env.THREADCELLS_ROLES_EVIDENCE_DIR
if (evidence) await mkdir(evidence, { recursive: true })
const sessionSummary = {
  ...session,
  agent_count: 1,
  active_agent_count: 1,
  workflow_counts: { active: 1 },
  activity_counts: { idle: 1 },
  project_name: null,
  last_active: '1',
  first_agent: { id: existingAgent.id, activity: 'idle', execution_state: 'ready', lifecycle: 'running', workflow_state: 'active', workflow_reason: null },
  last_agent: { id: existingAgent.id, activity: 'idle', execution_state: 'ready', lifecycle: 'running', workflow_state: 'active', workflow_reason: null },
}
const agentSummary = {
  id: existingAgent.id,
  name: existingAgent.tmux_window,
  provider: existingAgent.provider,
  session_id: session.id,
  session_name: session.name,
  agent_profile: existingAgent.agent_profile,
  activity: 'idle',
  execution_state: 'ready',
  lifecycle: 'running',
  workflow_state: 'active', workflow_status: 'open', queued_task_count: 1, context_role: 'supervisor',
  last_active: null,
}

const vite = await createViteServer({
  root: webRoot,
  configFile: false,
  plugins: [(await import('@vitejs/plugin-react')).default()],
  define: { __THREADCELLS_REVISION__: JSON.stringify('synthetic-evidence'), __THREADCELLS_VERSION__: JSON.stringify(process.env.npm_package_version || 'test') },
  appType: 'spa',
  server: { middlewareMode: true, hmr: false },
})
const json = (response, value, status = 200, headers = {}) => {
  response.writeHead(status, { 'content-type': 'application/json', ...headers })
  response.end(JSON.stringify(value))
}
const requestJson = async request => {
  let body = ''
  for await (const chunk of request) body += chunk
  return body ? JSON.parse(body) : null
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost')
  if (url.pathname === '/settings/branding') return json(response, { title: 'ThreadCells', logoUrl: '/threadcells-symbol.png', customLogo: false })
  if (request.method === 'GET' && url.pathname === '/ui/sessions') return json(response, { items: [sessionSummary], total: 1, limit: 10, offset: 0, next_offset: null })
  if (request.method === 'GET' && url.pathname === '/ui/agents') return json(response, { items: [agentSummary], total: 1, limit: 40, offset: 0, next_offset: null, facets: { activities: ['idle'], workflow_states: ['active'], profiles: ['supervisor'] } })
  if (request.method === 'GET' && url.pathname === '/sessions') return json(response, [session])
  if (request.method === 'GET' && url.pathname === `/sessions/${session.id}`) return json(response, { session, terminals: [existingAgent] })
  if (request.method === 'GET' && url.pathname === `/sessions/${session.id}/working-directory`) return json(response, { working_directory: expectedWorkingDirectory })
  if (request.method === 'GET' && url.pathname === `/terminals/${existingAgent.id}`) return json(response, { ...existingAgent, status: 'idle', lifecycle: 'running', workflow_state: 'active' })
  if (request.method === 'GET' && url.pathname === `/terminals/${existingAgent.id}/working-directory`) return json(response, { working_directory: expectedWorkingDirectory })
  if (request.method === 'GET' && url.pathname === '/agents/providers') return json(response, [{ name: 'codex', binary: 'codex', installed: true }])
  if (request.method === 'GET' && url.pathname === '/agents/profiles') return json(response, profiles)
  if (request.method === 'GET' && url.pathname === '/projects') return json(response, projects)
  if (request.method === 'GET' && url.pathname === '/ui/overview') return json(response, { sessions: 1, agents: 1, active: 1, waiting: 0, owner_gate: 0, cancelled: 0, completed: 0 })
  if (request.method === 'GET' && url.pathname === '/api/v1/provider-connections') return json(response, { platform: 'windows', providers })
  if (request.method === 'POST' && ['/sessions', `/sessions/${session.id}/terminals`].includes(url.pathname)) {
    requests.push({ path: url.pathname, params: Object.fromEntries(url.searchParams), body: await requestJson(request) })
    return json(response, { id: 'agent', session_id: null, name: 'agent', provider: 'codex', session_name: session.name, agent_profile: url.searchParams.get('agent_profile'), status: 'idle', last_active: null }, 201)
  }
  if (request.method !== 'GET' || url.pathname.startsWith('/operator/')) {
    unexpected.push(request.method + ' ' + url.pathname)
    return json(response, {}, 400)
  }
  vite.middlewares(request, response)
})

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const address = server.address()
assert(address && typeof address !== 'string')
const origin = `http://127.0.0.1:${address.port}`
let browser
try {
  browser = await chromium.launch({ headless: true })
  for (const [width, height, locale] of [[1440, 960, 'en'], [834, 1112, 'ru'], [390, 844, 'en'], [320, 568, 'ru']]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: width < 500 })
    const ru = locale === 'ru'
    const errors = []
    const screenshot = async name => {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, name)
      assert.equal(await page.locator('input[type=password]').count(), 0)
      if (evidence) await page.screenshot({ path: join(evidence, name + '-' + width + '.png') })
    }
    const button = name => page.getByRole('button', { name, exact: true })
    page.setDefaultTimeout(6000)
    page.on('pageerror', e => errors.push(e.message))
    await page.addInitScript(language => localStorage.setItem('threadcells.app.locale', language), locale)
    await page.goto(origin)
    await page.getByRole('link', { name: ru ? 'Агенты' : 'Agents' }).click()
    await button(ru ? 'Развернуть existing' : 'Expand existing').click()
    await page.getByTestId('workflow-queue-recovery-existing-agent').waitFor()
    await button(ru ? 'Добавить агента' : 'Add Agent').click()
    await page.getByTestId('add-agent-resolved-working-directory').filter({ hasText: expectedWorkingDirectory }).waitFor()
    await button(ru ? 'Разработчик' : 'Developer').click()
    assert.equal(await page.locator('[data-choice]').count(), 5)
    await page.locator('[data-choice]').filter({ hasText: ru ? 'Диагност' : 'Bug investigator' }).click()
    const add = button(ru ? 'Добавить' : 'Add')
    await add.scrollIntoViewIfNeeded()
    await screenshot('add')
    await add.click()
    await add.waitFor({ state: 'hidden' })
    assert.deepEqual(requests.at(-1), {
      path: '/sessions/' + session.id + '/terminals',
      params: { provider: 'codex', agent_profile: 'investigator', working_directory: expectedWorkingDirectory },
      body: { provider_override: true },
    })
    await button(ru ? 'Создать сессию и запустить агента' : 'Create Session & Spawn Agent').click()
    const dialog = page.getByRole('dialog')
    const team = dialog.getByRole('button', { name: ru ? /Провайдеры для делегирования/ : /Providers for delegated tasks/ })
    await team.waitFor()
    assert.equal(await dialog.locator('[data-profile]').count(), 6)
    assert.equal(await dialog.locator('[data-profile=supervisor]').getAttribute('aria-pressed'), 'true')
    await screenshot('create')
    const designer = dialog.getByRole('button', { name: ru ? 'UX/UI-дизайнер' : 'UX/UI designer', exact: true })
    assert.equal(await designer.getAttribute('data-profile'), 'frontend')
    await designer.click()
    assert.equal(await designer.getAttribute('aria-pressed'), 'true')
    await screenshot('designer')
    await dialog.locator('[data-profile=architect]').click()
    assert.equal(await team.count(), 0)
    await dialog.locator('[data-profile=supervisor]').click()
    await team.click()
    await dialog.getByRole('combobox', { name: ru ? 'Разработчик · провайдер' : 'Developer · provider' }).click()
    await page.getByRole('option', { name: 'Claude Code' }).click()
    await screenshot('team')
    await button(ru ? 'Создать сессию' : 'Create Session').click()
    await dialog.waitFor({ state: 'hidden' })
    const created = requests.at(-1)
    assert.equal(created.path, '/sessions')
    assert.equal(created.params.agent_profile, 'supervisor')
    assert.equal(created.params.projectId, 'default-project')
    assert.equal(created.params.provider, 'codex')
    assert.deepEqual(created.body, { provider_override: true, team: { developer: { provider: 'claude_code' } } })
    assert.deepEqual(unexpected, [])
    assert.deepEqual(errors, [])
    await page.close()
  }
  assert.equal(requests.length, 8)
  console.log('Verified all six roles, mixed teams and agent launches at 320, 390, 834 and 1440px')
} finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
  await vite.close()
}
