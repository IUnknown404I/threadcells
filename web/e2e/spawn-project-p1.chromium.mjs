import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer as createViteServer } from 'vite'
import { chromium } from 'playwright'

const screenshotDir = process.env.CAO_SCREENSHOT_DIR || mkdtempSync(path.join(os.tmpdir(), 'threadcells-spawn-project-'))
mkdirSync(screenshotDir, { recursive: true })

const webRoot = fileURLToPath(new URL('..', import.meta.url))
const projects = [
  { projectId: 'project-a', name: 'Project A', path: '/workspace/project-a', description: null, isDefault: true },
  { projectId: 'project-b', name: 'Project B', path: '/workspace/project-b', description: null, isDefault: false },
]
const profile = { name: 'developer', description: 'Implements features, fixes bugs and runs tests.', source: 'built-in' }
const createRequests = []

const vite = await createViteServer({
  root: webRoot,
  configFile: false,
  plugins: [(await import('@vitejs/plugin-react')).default()],
  define: { __THREADCELLS_REVISION__: JSON.stringify('synthetic-evidence'), __THREADCELLS_VERSION__: JSON.stringify(process.env.npm_package_version || 'test') },
  appType: 'spa',
  server: { middlewareMode: true, hmr: false },
})

function json(response, value, status = 200) {
  response.writeHead(status, { 'content-type': 'application/json' })
  response.end(JSON.stringify(value))
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost')
  if (url.pathname === '/ui/overview') return json(response, { sessions: 0, agents: 0, active: 0, waiting: 0, owner_gate: 0, cancelled: 0, completed: 0 })
  if (url.pathname === '/ui/sessions') return json(response, { items: [], total: 0, limit: 10, offset: 0, next_offset: null })
  if (url.pathname === '/ui/agents') return json(response, { items: [], total: 0, limit: 40, offset: 0, next_offset: null, facets: { activities: [], workflow_states: [], profiles: ['developer'] } })
  if (url.pathname === '/settings/branding') return json(response, { title: 'ThreadCells', logoUrl: '/threadcells-symbol.png', customLogo: false })
  if (request.method === 'GET' && url.pathname === '/operator/session') return json(response, { configured: false, configuration_state: 'missing', authenticated: false, expires_in_seconds: 0, session_ttl_seconds: 900, verifier_reference: '' })
  if (request.method === 'GET' && url.pathname === '/sessions') return json(response, [])
  if (request.method === 'GET' && url.pathname === '/agents/providers') return json(response, [{ name: 'codex', binary: 'codex', installed: true }])
  if (request.method === 'GET' && url.pathname === '/agents/profiles') return json(response, [profile])
  if (request.method === 'GET' && url.pathname === '/projects') return json(response, projects)
  if (request.method === 'GET' && url.pathname === '/settings/agent-dirs') return json(response, { agent_dirs: {}, extra_dirs: [] })
  if (request.method === 'GET' && url.pathname === '/settings/orchestration-capacity') return json(response, { resource_state: 'GREEN', reasons: [], resident_supervisors: { active: 0, limit: 5, available: 5, certain: true }, provider_executions: { active: 0, limit: 3, available: 3, certain: true }, work_contexts: { active: 0, limit: 2, available: 2, certain: true }, heavy_executions: { active: 0, limit: 1, available: 1, certain: true }, memory: { available_mib: 1, swap_total_mib: 0, swap_free_mib: 0 }, root_disk: { used_percent: 1, free_gib: 1 }, memory_pressure: { some_avg10: 0, full_avg10: 0 }, cpu_load: { one_minute: 0, cpu_count: 1 }, housekeeping: null })
  if (request.method === 'POST' && url.pathname === '/sessions') {
    createRequests.push(url)
    return json(response, { id: `terminal-${createRequests.length}`, name: 'terminal', provider: 'codex', session_name: 'cao-test', agent_profile: 'developer', status: 'idle', last_active: null }, 201)
  }
  vite.middlewares(request, response)
})

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const address = server.address()
assert(address && typeof address !== 'string')
const origin = `http://127.0.0.1:${address.port}`

async function openSpawn(page) {
  await page.goto(origin)
  await page.getByRole('link', { name: 'Agents' }).click()
  await page.getByRole('button', { name: 'Create Session & Spawn Agent' }).click()
  await page.getByText('Repository:', { exact: true }).waitFor()
  await page.getByText('ThreadCells will start this agent in a separate Git worktree', { exact: true }).waitFor()
  await page.getByText('/workspace/project-a').waitFor()
  await page.getByText(profile.description.replace(/\.$/, ''), { exact: true }).waitFor()
  const modal = page.locator('div.fixed.inset-0.z-50').last()
  assert.doesNotMatch(await modal.textContent() || '', /[\u0400-\u052f]/, 'Spawn modal must not contain Cyrillic UI copy')
  assert.equal(await modal.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, 'Spawn modal must not overflow horizontally')
  assert.equal(await page.getByText('Working Directory', { exact: true }).count(), 0)
}

let browser
try {
  browser = await chromium.launch({ headless: true })

  const wide = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await openSpawn(wide)
  await wide.screenshot({ path: path.join(screenshotDir, 'spawn-project-p1-1440.png'), fullPage: true })

  const retry = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await retry.route('**/projects', route => route.fulfill({ status: 503, json: { detail: 'Projects unavailable' } }))
  await retry.goto(origin)
  await retry.getByRole('button', { name: 'Create Session & Spawn Agent' }).click()
  await retry.getByText('Could not load projects', { exact: false }).waitFor()
  await retry.getByText('Developer', { exact: true }).click()
  const launch = retry.getByRole('button', { name: 'Create Session', exact: true })
  assert.equal(await launch.isDisabled(), true, 'a failed project list cannot fall back to the server directory')
  await retry.unroute('**/projects')
  await retry.getByRole('button', { name: 'Retry', exact: true }).click()
  await retry.getByRole('button', { name: 'Default · Project A' }).waitFor()
  assert.equal(await launch.isEnabled(), true, 'retry keeps the chosen profile and resolves the default project')
  assert.equal(createRequests.length, 0)
  await retry.close()

  const medium = await browser.newPage({ viewport: { width: 834, height: 1112 } })
  await openSpawn(medium)
  await medium.getByRole('button', { name: 'Default · Project A' }).click()
  await medium.getByText('Project B', { exact: true }).click()
  await medium.getByText('/workspace/project-b').waitFor()
  await medium.screenshot({ path: path.join(screenshotDir, 'spawn-project-p1-834.png'), fullPage: true })
  await medium.getByText('Developer', { exact: true }).click()
  await medium.getByRole('button', { name: 'Create Session' }).last().click()
  await medium.getByText('Session created').waitFor()
  assert.equal(createRequests.at(-1)?.searchParams.get('projectId'), 'project-b')
  assert.match(createRequests.at(-1)?.searchParams.get('workContextRequestId') || '', /^[0-9a-f-]{36}$/)
  assert.equal(createRequests.at(-1)?.searchParams.has('working_directory'), false)

  projects.length = 0
  const narrow = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await narrow.goto(origin)
  await narrow.getByRole('link', { name: 'Agents' }).click()
  await narrow.getByRole('button', { name: 'Create Session & Spawn Agent' }).click()
  await narrow.getByText('No projects are configured. This launch will use the default working directory.').waitFor()
  await narrow.getByText(profile.description.replace(/\.$/, ''), { exact: true }).waitFor()
  assert.doesNotMatch(await narrow.locator('div.fixed.inset-0.z-50').last().textContent() || '', /[\u0400-\u052f]/, 'Narrow Spawn modal must not contain Cyrillic UI copy')
  assert.equal(await narrow.locator('div.fixed.inset-0.z-50').last().evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, 'Narrow Spawn modal must not overflow horizontally')
  assert.equal(await narrow.getByText('Working Directory', { exact: true }).count(), 0)
  await narrow.screenshot({ path: path.join(screenshotDir, 'spawn-project-p1-390.png'), fullPage: true })
  await narrow.getByText('Developer', { exact: true }).click()
  await narrow.getByRole('button', { name: 'Create Session' }).last().click()
  await narrow.getByText('Session created').waitFor()
  assert.equal(createRequests.at(-1)?.searchParams.has('projectId'), false)
  assert.equal(createRequests.at(-1)?.searchParams.has('workContextRequestId'), false)
  assert.equal(createRequests.at(-1)?.searchParams.has('working_directory'), false)
  await narrow.getByRole('link', { name: 'Settings' }).click()
  await narrow.getByText('Available agent profiles and their descriptions').click()
  const profilesDialog = narrow.getByRole('dialog', { name: 'Profiles' })
  await profilesDialog.waitFor()
  assert.equal(await profilesDialog.getByText(profile.description.replace(/\.$/, ''), { exact: true }).count(), 1)
  assert.doesNotMatch(await profilesDialog.textContent() || '', /[\u0400-\u052f]/, 'Profiles modal must not contain Cyrillic UI copy')
  await narrow.screenshot({ path: path.join(screenshotDir, 'profile-settings-p1-390.png'), fullPage: true })
} finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
  await vite.close()
}
