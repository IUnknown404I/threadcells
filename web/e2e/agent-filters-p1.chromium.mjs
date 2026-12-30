import assert from 'node:assert/strict'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { createServer as createViteServer } from 'vite'
import { chromium } from 'playwright'

const webRoot = fileURLToPath(new URL('..', import.meta.url))
const sessions = [
  { id: 'filter-session-a', name: 'filter-session-a', status: 'active', created_at: '1' },
  { id: 'filter-session-b', name: 'filter-session-b', status: 'active', created_at: '2' },
]
const terminals = {
  'filter-session-a': [
    { id: 'filter-agent-a', tmux_session: 'filter-session-a', tmux_window: '0', provider: 'codex', agent_profile: 'developer', last_active: null },
    { id: 'filter-agent-b', tmux_session: 'filter-session-a', tmux_window: '1', provider: 'codex', agent_profile: 'reviewer', last_active: null },
  ],
  'filter-session-b': [
    { id: 'filter-agent-c', tmux_session: 'filter-session-b', tmux_window: '0', provider: 'claude_code', agent_profile: 'reviewer', last_active: null },
  ],
}
const statuses = {
  'filter-agent-a': { status: 'idle', activity: 'ready', workflow_state: 'active' },
  'filter-agent-b': { status: 'processing', activity: 'processing', workflow_state: 'active' },
  'filter-agent-c': { status: 'idle', activity: 'ready', workflow_state: 'waiting' },
}
const agents = Object.values(terminals).flat().map(terminal => ({
  ...terminal, ...statuses[terminal.id], name: terminal.tmux_window,
  execution_state: statuses[terminal.id].activity, lifecycle: 'running',
  session_id: terminal.tmux_session, session_name: terminal.tmux_session,
}))
const facets = { activities: ['ready', 'processing'], workflow_states: ['active', 'waiting'], profiles: ['developer', 'reviewer'] }
const summaries = sessions.map(session => {
  const items = agents.filter(agent => agent.session_id === session.id)
  return {
    ...session, agent_count: items.length, active_agent_count: items.length,
    first_agent: items[0], last_agent: items.at(-1), activity_counts: items.length === 2 ? { ready: 1, processing: 1 } : { ready: 1 },
    workflow_counts: items.length === 2 ? { active: 2 } : { waiting: 1 },
  }
})
const branding = { title: 'ThreadCells', subtitle: 'Multi-agent control plane', logoUrl: '/threadcells-symbol.png', customLogo: false }
const vite = await createViteServer({ root: webRoot, configFile: false, plugins: [(await import('@vitejs/plugin-react')).default()], appType: 'spa', server: { middlewareMode: true, hmr: false } })
const json = (response, value) => { response.writeHead(200, { 'content-type': 'application/json' }); response.end(JSON.stringify(value)) }
const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost')
  if (url.pathname === '/ui/overview') return json(response, { sessions: 2, agents: 3, active: 3, waiting: 2, owner_gate: 0, cancelled: 0, completed: 0 })
  if (url.pathname === '/ui/sessions') return json(response, { items: summaries, total: 2, limit: 10, offset: 0, next_offset: null })
  if (url.pathname === '/ui/agents') {
    const matches = (key, value) => !url.searchParams.has(key) || url.searchParams.get(key).split(',').includes(value)
    const items = agents.filter(agent =>
      matches('activity', agent.activity) && matches('workflow_state', agent.workflow_state)
      && matches('profile', agent.agent_profile) && matches('session_id', agent.session_id))
    return json(response, { items, facets, total: items.length, limit: 40, offset: 0, next_offset: null })
  }
  if (request.method === 'GET' && url.pathname === '/sessions') return json(response, sessions)
  const session = sessions.find(value => url.pathname === `/sessions/${value.name}`)
  if (request.method === 'GET' && session) return json(response, { session, terminals: terminals[session.name] })
  if (request.method === 'GET' && url.pathname.startsWith('/terminals/')) {
    const id = url.pathname.split('/')[2]
    return json(response, { id, name: id, provider: id === 'filter-agent-c' ? 'claude_code' : 'codex', session_name: '', agent_profile: null, lifecycle: 'running', last_active: null, ...statuses[id] })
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
  const option = name => page.getByRole('button', { name, exact: true })
  const expectAgents = async (ids, sessionCount) => {
    await page.getByText(`Loaded ${ids.length} agents in ${sessionCount} sessions`, { exact: true }).waitFor()
    const cards = page.getByTestId(/^agent-detail-card-/)
    assert.deepEqual(await cards.evaluateAll(rows => rows.map(row => row.dataset.testid)), ids.map(id => `agent-detail-card-filter-agent-${id}`))
  }
  await page.goto(origin)
  await page.getByRole('link', { name: 'Agents' }).click()
  assert.equal(await page.getByRole('tab', { name: 'Sessions' }).getAttribute('aria-selected'), 'true', 'Sessions must remain the default view')
  await page.getByRole('tab', { name: 'Statuses' }).click()
  await option('Ready').click()
  await expectAgents(['a', 'c'], 2)
  await option('Processing').click()
  await expectAgents(['a', 'b', 'c'], 2)
  await option('Processing').click()
  await option('In progress / Active').click()
  await expectAgents(['a'], 1)

  await page.getByRole('tab', { name: 'Profiles' }).click()
  await expectAgents(['a', 'b', 'c'], 2)
  await option('developer').click()
  await expectAgents(['a'], 1)
  await option('reviewer').click()
  await expectAgents(['a', 'b', 'c'], 2)
  await page.getByRole('tab', { name: 'Statuses' }).click()
  assert.equal(await option('Ready').getAttribute('aria-pressed'), 'true', 'Statuses filters must persist per view')
  await expectAgents(['a'], 1)
  await page.getByRole('tab', { name: 'Profiles' }).click()
  assert.equal(await page.getByRole('button', { name: 'developer', exact: true }).getAttribute('aria-pressed'), 'true', 'Profiles filters must persist per view')
  await expectAgents(['a', 'b', 'c'], 2)
  const firstCard = page.getByTestId('agent-detail-card-filter-agent-a')
  assert(await firstCard.getByRole('button', { name: 'Delete Terminal' }).isDisabled())
  await firstCard.getByRole('button', { name: 'Finish terminal' }).click()
  await page.getByRole('heading', { name: 'Finish', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Cancel' }).click()

  const widths = []
  for (const width of [1440, 834, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await page.getByRole('tab', { name: 'Statuses' }).click()
    const clear = page.getByRole('button', { name: 'Clear filters' }).first()
    if (await clear.count()) await clear.click()
    await expectAgents(['a', 'b', 'c'], 2)
    await option('Processing').click()
    await expectAgents(['b'], 1)
    await option('Waiting / Recoverable').click()
    await page.getByText('No agents match the selected filters.').waitFor()
    widths.push({ width, overflow: await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) })
    await page.getByRole('button', { name: 'Clear filters' }).first().click()
  }
  assert(widths.every(item => item.overflow === 0), `viewport overflow: ${JSON.stringify(widths)}`)
  console.log(JSON.stringify({ widths, assertions: ['Sessions default', 'status OR/AND projection', 'profile multi-select', 'clear/empty', 'mode state retention', 'close action', 'matching-only cards'] }))
} finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
  await vite.close()
}
