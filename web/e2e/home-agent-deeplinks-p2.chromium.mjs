import assert from 'node:assert/strict'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { createServer as createViteServer } from 'vite'
import { chromium } from 'playwright'

const webRoot = fileURLToPath(new URL('..', import.meta.url))
const evidenceDir = process.env.THREADCELLS_VISUAL_EVIDENCE_DIR
const sessions = [{ id: 'filter-session', name: 'filter-session', status: 'active', created_at: '1' }]
const terminals = {
  'filter-session': [
    { id: 'agent-active', tmux_session: 'filter-session', tmux_window: '0', provider: 'codex', agent_profile: 'developer', last_active: null },
    { id: 'agent-owner', tmux_session: 'filter-session', tmux_window: '1', provider: 'codex', agent_profile: 'developer', last_active: null },
    { id: 'agent-waiting', tmux_session: 'filter-session', tmux_window: '2', provider: 'codex', agent_profile: 'reviewer', last_active: null },
    { id: 'agent-cancelled', tmux_session: 'filter-session', tmux_window: '3', provider: 'codex', agent_profile: 'reviewer', last_active: null },
    { id: 'agent-completed', tmux_session: 'filter-session', tmux_window: '4', provider: 'codex', agent_profile: 'reviewer', last_active: null },
    { id: 'agent-processing', tmux_session: 'filter-session', tmux_window: '5', provider: 'codex', agent_profile: 'developer', last_active: null },
  ],
}
const statuses = {
  'agent-active': { activity: 'ready', lifecycle: 'running', workflow_state: 'active' },
  'agent-owner': { activity: 'ready', lifecycle: 'running', workflow_state: 'owner_gate' },
  'agent-waiting': { activity: 'queued', lifecycle: 'running', workflow_state: 'waiting' },
  'agent-cancelled': { activity: 'exited', lifecycle: 'exited', workflow_state: 'cancelled' },
  'agent-completed': { activity: 'ready', lifecycle: 'running', workflow_state: 'completed' },
  'agent-processing': { activity: 'processing', lifecycle: 'running', workflow_state: 'active' },
}
const agents = terminals['filter-session'].map(terminal => ({
  ...terminal, ...statuses[terminal.id], name: terminal.tmux_window,
  session_id: sessions[0].id, session_name: sessions[0].name, execution_state: statuses[terminal.id].activity,
}))
const summary = {
  ...sessions[0], agent_count: 6, active_agent_count: 5,
  first_agent: agents[0], last_agent: agents.at(-1),
  activity_counts: { ready: 3, queued: 1, exited: 1, processing: 1 },
  workflow_counts: { active: 2, owner_gate: 1, waiting: 1, cancelled: 1, completed: 1 },
}
const facets = {
  activities: Object.keys(summary.activity_counts),
  workflow_states: Object.keys(summary.workflow_counts), profiles: ['developer', 'reviewer'],
}
const branding = { title: 'ThreadCells', subtitle: 'Multi-agent control plane', logoUrl: '/threadcells-symbol.png', customLogo: false }
const vite = await createViteServer({ root: webRoot, configFile: false, plugins: [(await import('@vitejs/plugin-react')).default()], define: { __THREADCELLS_REVISION__: JSON.stringify('synthetic-evidence'), __THREADCELLS_VERSION__: JSON.stringify(process.env.npm_package_version || 'test') }, appType: 'spa', server: { middlewareMode: true, hmr: false } })
const json = (response, value) => { response.writeHead(200, { 'content-type': 'application/json' }); response.end(JSON.stringify(value)) }
const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost')
  if (url.pathname === '/ui/overview') return json(response, { sessions: 1, agents: 6, active: 5, waiting: 4, owner_gate: 1, cancelled: 1, completed: 1 })
  if (url.pathname === '/ui/sessions') return json(response, { items: [summary], total: 1, limit: 10, offset: 0, next_offset: null })
  if (url.pathname === '/ui/agents') {
    const filter = url.searchParams.get('home_filter')
    const items = agents.filter(agent => {
      if (!filter || filter === 'all') return true
      if (filter === 'active') return !['exited', 'recovery_fenced'].includes(agent.lifecycle)
      if (filter === 'waiting') return ['ready', 'queued'].includes(agent.activity)
      return agent.workflow_state === filter
    })
    return json(response, { items, facets, total: items.length, limit: 40, offset: 0, next_offset: null })
  }
  if (request.method === 'GET' && url.pathname === '/sessions') return json(response, sessions)
  if (request.method === 'GET' && url.pathname === '/sessions/filter-session') return json(response, { session: sessions[0], terminals: terminals['filter-session'] })
  if (request.method === 'GET' && url.pathname.startsWith('/terminals/')) {
    const id = url.pathname.split('/')[2]
    return json(response, { id, name: id, provider: 'codex', session_name: 'filter-session', agent_profile: null, last_active: null, ...statuses[id] })
  }
  if (request.method === 'GET' && url.pathname === '/agents/providers') return json(response, [{ name: 'codex', binary: 'codex', installed: true }])
  if (request.method === 'GET' && url.pathname === '/agents/profiles') return json(response, [{ name: 'developer', description: 'Builds', source: 'built-in' }, { name: 'reviewer', description: 'Reviews', source: 'local' }])
  if (request.method === 'GET' && url.pathname === '/projects') return json(response, [])
  if (request.method === 'GET' && url.pathname === '/settings/branding') return json(response, branding)
  vite.middlewares(request, response)
})

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const address = server.address()
assert(address && typeof address !== 'string')
const origin = `http://127.0.0.1:${address.port}`
let browser
try {
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const shortcut = name => page.getByRole('group', { name: 'Home shortcut' }).getByRole('button', { name, exact: true })
  await page.goto(origin)
  await page.getByRole('button', { name: 'View active agents' }).waitFor()

  await page.getByRole('button', { name: 'Create Session & Spawn Agent' }).click()
  await page.getByRole('heading', { name: 'Create Session & Spawn Agent' }).waitFor()
  assert.equal(await page.getByRole('link', { name: 'Agents' }).getAttribute('aria-current'), 'page', 'Home create action must route to Agents')
  await page.getByRole('button', { name: 'Cancel' }).click()
  assert.equal(await page.getByRole('heading', { name: 'Create Session & Spawn Agent' }).count(), 0, 'closing the modal must consume the navigation intent')
  await page.goBack()
  await page.getByRole('button', { name: 'View active agents' }).waitFor()
  await page.goForward()
  await page.getByRole('tab', { name: 'Sessions', selected: true }).waitFor()
  assert.equal(await page.getByRole('heading', { name: 'Create Session & Spawn Agent' }).count(), 0, 'history navigation must not reopen the modal')
  await page.reload()
  await page.getByRole('tab', { name: 'Sessions', selected: true }).waitFor()
  assert.equal(await page.getByRole('heading', { name: 'Create Session & Spawn Agent' }).count(), 0, 'refresh must not reopen the modal')

  const cases = [
    ['View sessions', null, null, 1],
    ['View total agents', 'All agents', 'all', 6],
    ['View active agents', 'Active agents', 'active', 5],
    ['View Ready / waiting agents', 'Ready / waiting', 'waiting', 4],
    ['View Needs attention agents', 'Needs attention', 'owner_gate', 1],
    ['View Cancelled agents', 'Cancelled', 'cancelled', 1],
    ['View Completed agents', 'Completed', 'completed', 1],
  ]
  for (const [card, selected, filter, count] of cases) {
    await page.getByRole('link', { name: 'Home' }).click()
    const metric = page.getByRole('button', { name: card, exact: true })
    await metric.getByText(String(count), { exact: true }).waitFor()
    await metric.click()
    const view = selected ? 'Statuses' : 'Sessions'
    await page.getByRole('tab', { name: view, selected: true }).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('agentFilter'), filter)
    if (selected) {
      assert.equal(await shortcut(selected).getAttribute('aria-pressed'), 'true', `${card} must expose its selected status filter`)
      await page.getByRole('heading', { name: `Matching agents (${count} of ${count} agents)` }).waitFor()
      assert.equal(await page.getByTestId(/^agent-detail-card-/).count(), count)
    } else {
      await page.getByTestId('agent-session-filter-session').waitFor()
    }
  }

  await page.reload()
  assert.equal(await shortcut('Completed').getAttribute('aria-pressed'), 'true', 'reload must preserve the selected Home filter')
  await page.getByTestId('agent-detail-card-agent-completed').waitFor()
  await shortcut('Cancelled').click()
  await page.getByTestId('agent-detail-card-agent-cancelled').waitFor()
  assert.equal(await shortcut('Cancelled').getAttribute('aria-pressed'), 'true')
  // The first Back may return to the exact URL that originally mounted the panel.
  await page.goBack()
  await page.getByTestId('agent-detail-card-agent-completed').waitFor({ timeout: 5000 })
  assert.equal(await shortcut('Completed').getAttribute('aria-pressed'), 'true')
  await page.goForward()
  await page.getByTestId('agent-detail-card-agent-cancelled').waitFor()
  await shortcut('Completed').click()
  await page.getByTestId('agent-detail-card-agent-completed').waitFor()
  await page.goBack()
  await page.getByTestId('agent-detail-card-agent-cancelled').waitFor()
  assert.equal(await shortcut('Cancelled').getAttribute('aria-pressed'), 'true', 'back must restore the prior filter')
  await page.goForward()
  await page.getByTestId('agent-detail-card-agent-completed').waitFor()
  assert.equal(await shortcut('Completed').getAttribute('aria-pressed'), 'true', 'forward must restore the next filter')

  const widths = []
  for (const [width, height] of [[1440, 834], [834, 900], [390, 834], [320, 660]]) {
    await page.setViewportSize({ width, height })
    widths.push({ width, height, overflow: await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) })
    if (evidenceDir) await page.screenshot({ path: `${evidenceDir}/home-agent-deeplinks-${width}x${height}.png`, fullPage: true })
  }
  assert(widths.every(item => item.overflow === 0), `viewport overflow: ${JSON.stringify(widths)}`)
  await page.getByRole('link', { name: 'Home' }).click()
  await page.getByRole('button', { name: 'View sessions' }).click()
  await page.getByRole('tab', { name: 'Sessions', selected: true }).waitFor()
  await page.getByTestId('agent-session-filter-session').waitFor()
  assert.equal(new URL(page.url()).searchParams.has('agentFilter'), false, 'Sessions must not inherit an old status shortcut')
  console.log(JSON.stringify({ widths, assertions: ['Home-to-Agents count equality', 'visible selected filter', 'URL reload/back-forward', 'responsive overflow'] }))
} finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
  await vite.close()
}
