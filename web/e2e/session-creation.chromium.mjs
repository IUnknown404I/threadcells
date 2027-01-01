import assert from 'node:assert/strict'
import { once } from 'node:events'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { createServer as createViteServer } from 'vite'
import { chromium } from 'playwright'
import { WebSocketServer } from 'ws'

const webRoot = fileURLToPath(new URL('..', import.meta.url))
const sessionId = 'cao-slow-codex'
const terminalId = 'codex-terminal'
const sessions = []
const projects = []
const project = { projectId: 'bf15611b-126a-4ebc-8cca-f5997ab0ca38', name: 'Scratch project', path: '/example/source', isDefault: true }
const worktree = 'C:/Example/ThreadCells/State/worktrees/4871587f9760c819/reviewer-e3c4363e'.replaceAll('/', '\\')
const agent = {
  id: terminalId, name: '0', session_id: sessionId, session_name: sessionId,
  provider: 'codex', agent_profile: 'developer', lifecycle: 'running',
  activity: 'ready', execution_state: 'ready', workflow_state: null, last_active: null,
}
let createRequestCount = 0
let requestAborted = false
let releaseCreate
let deliveredMessage = null
const wsServer = new WebSocketServer({ noServer: true })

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
  if (url.pathname === '/ui/overview') return json(response, {
    sessions: sessions.length, agents: sessions.length, active: sessions.length,
    waiting: sessions.length, owner_gate: 0, cancelled: 0, completed: 0,
  })
  if (url.pathname === '/ui/sessions') return json(response, {
    items: sessions, total: sessions.length, limit: 10, offset: 0, next_offset: null,
  })
  if (url.pathname === '/ui/agents') {
    const items = sessions.length && url.searchParams.get('session_id') === sessionId ? [agent] : []
    return json(response, {
      items, total: items.length, limit: 40, offset: 0, next_offset: null,
      facets: { activities: ['ready'], workflow_states: [], profiles: ['developer'] },
    })
  }
  if (url.pathname === '/projects') return json(response, projects)
  if (url.pathname === '/settings/branding') return json(response, {
    title: 'ThreadCells', logoUrl: '/threadcells-symbol.png', customLogo: false,
  })
  if (request.method === 'GET' && url.pathname === '/sessions') return json(response, sessions)
  if (request.method === 'GET' && url.pathname === `/sessions/${sessionId}`) {
    return json(response, {
      session: { id: sessionId, name: sessionId, status: 'active', created_at: '1' },
      terminals: [{ id: terminalId, tmux_session: sessionId, tmux_window: '0', provider: 'codex', agent_profile: 'developer', last_active: null }],
    })
  }
  if (request.method === 'GET' && url.pathname === '/agents/providers') return json(response, [{ name: 'codex', binary: 'codex', installed: true }])
  if (request.method === 'GET' && url.pathname === '/agents/profiles') return json(response, [{ name: 'developer', description: 'Implements and fixes code.', source: 'built-in' }])
  if (request.method === 'GET' && url.pathname === `/terminals/${terminalId}`) return json(response, { id: terminalId, status: 'idle' })
  if (request.method === 'GET' && url.pathname === `/terminals/${terminalId}/working-directory`) return json(response, { working_directory: null })
  if (request.method === 'POST' && url.pathname === '/sessions') {
    createRequestCount += 1
    server.emit('session-requested', url.searchParams)
    request.on('aborted', () => { requestAborted = true })
    response.on('close', () => { if (!response.writableEnded) requestAborted = true })
    releaseCreate = () => {
      if (url.searchParams.get('projectId') === project.projectId) {
        Object.assign(agent, {
          projectId: project.projectId, project_name: project.name, project_path: project.path,
          launch_worktree: worktree, workspace_classification: 'managed_isolated',
        })
      }
      sessions.push({
        id: sessionId, name: sessionId, status: 'active', created_at: '2026-01-01T00:00:00Z',
        agent_count: 1, active_agent_count: 1, activity_counts: { ready: 1 }, workflow_counts: {},
        first_agent: agent, last_agent: agent, last_active: null, project_name: agent.project_name || null,
      })
      json(response, { id: terminalId, name: terminalId, provider: 'codex', session_id: projects.length ? sessionId : null, session_name: sessionId, agent_profile: 'developer', status: 'idle', last_active: null }, 201)
    }
    return
  }
  if (request.method === 'POST' && url.pathname === `/terminals/${terminalId}/workflow-input`) {
    const chunks = []
    request.on('data', chunk => chunks.push(chunk))
    request.on('end', () => {
      deliveredMessage = JSON.parse(Buffer.concat(chunks).toString()).message
      json(response, { success: true, accepted: true, duplicate: false, turn_id: 74, queued: false, status: 'provider_admitted', reason_code: null })
    })
    return
  }
  vite.middlewares(request, response)
})

server.on('upgrade', (request, socket, head) => {
  if (request.url !== `/terminals/${terminalId}/ws`) return socket.destroy()
  wsServer.handleUpgrade(request, socket, head, socket => wsServer.emit('connection', socket, request))
})

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const address = server.address()
assert(address && typeof address !== 'string')
const origin = `http://127.0.0.1:${address.port}`

async function checkCreation(browser, withProject) {
  sessions.length = 0
  createRequestCount = 0
  requestAborted = false
  deliveredMessage = null
  if (withProject) projects.push(project)
  const page = await browser.newPage(withProject ? { viewport: { width: 390, height: 844 } } : {})
  await page.clock.install()
  await page.goto(origin)
  const create = page.getByRole('button', { name: 'Create Session & Spawn Agent' })
  if (withProject) {
    // Home opens the form while Agents is mounting. Delay the project list
    // until then so the default cannot be lost when the request resolves.
    let releaseProjects
    const projectsReady = new Promise(resolve => { releaseProjects = resolve })
    await page.route('**/projects', async route => { await projectsReady; await route.continue() })
    const requested = page.waitForRequest(`${origin}/projects`)
    await create.click()
    await requested
    await page.getByText('Loading projects…', { exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Select a project to work in…' }).isDisabled(), true)
    releaseProjects()
    await page.getByRole('button', { name: 'Default · Scratch project', exact: true }).waitFor({ timeout: 5000 })
    await page.getByText(project.path, { exact: true }).waitFor()
  } else {
    await page.getByRole('link', { name: 'Agents' }).click()
    await create.click()
  }
  await page.getByRole('button', { name: 'Developer', exact: true }).click()
  const pending = once(server, 'session-requested', { signal: AbortSignal.timeout(30_000) })
  await page.getByRole('button', { name: 'Create Session', exact: true }).click()
  await page.getByRole('button', { name: 'Creating...' }).waitFor({ state: 'visible' })
  const [selection] = await pending
  assert.equal(selection.get('agent_profile'), 'developer')
  assert.equal(selection.get('provider'), 'codex')
  assert.equal(selection.get('projectId'), withProject ? project.projectId : null)
  assert.equal(selection.has('working_directory'), false, 'server resolves the registered project')
  if (withProject) assert.match(selection.get('workContextRequestId'), /^[0-9a-f-]{36}$/)
  else assert.equal(selection.has('workContextRequestId'), false)

  assert.equal(createRequestCount, 1)
  await page.clock.fastForward(91_000)
  assert.equal(requestAborted, false, 'a delayed session create must not be client-aborted')
  assert.equal(createRequestCount, 1, 'pending state must prevent duplicate creates')
  assert.equal(await page.getByRole('heading', { name: 'Create Session & Spawn Agent' }).count(), 1, 'create-session modal remains visible once while pending')

  releaseCreate()
  const session = page.getByTestId(`agent-session-${sessionId}`)
  // An older server may omit the durable ID. Never guess it from the name.
  if (!withProject) await session.getByRole('button', { name: 'Expand slow-codex', exact: true }).click()
  await session.getByRole('button', { name: 'Collapse slow-codex', exact: true }).waitFor()
  const card = session.getByTestId(`agent-detail-card-${terminalId}`)
  if (withProject) {
    const details = card.getByRole('button', { name: /^Agent details/ })
    assert.equal(await details.getAttribute('aria-expanded'), 'false')
    await details.click()
    await card.getByText('Isolated managed workspace', { exact: false }).waitFor()
    const path = card.getByText(worktree, { exact: true })
    const copy = card.getByRole('button', { name: 'Copy workspace path' })
    await path.waitFor()
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async text => { window.copiedPath = text } },
    }))
    for (const width of [320, 620, 1440, 390]) {
      await page.setViewportSize({ width, height: 844 })
      const [text, button, bounds] = await Promise.all([path.boundingBox(), copy.boundingBox(), card.boundingBox()])
      assert.ok(button.x >= text.x + text.width - 1 && button.x + button.width <= bounds.x + bounds.width)
      assert.ok(Math.abs(text.y + text.height / 2 - button.y - button.height / 2) < 1, 'copy stays beside the path')
      assert.ok(button.width <= 36 && button.height <= 36)
    }
    await copy.click()
    assert.equal(await page.evaluate(() => window.copiedPath), worktree)
  }
  await card.getByRole('button', { name: 'Open Workflow Composer' }).click()
  await page.getByRole('textbox', { name: 'Workflow Composer' }).fill('first Codex task')
  const delivery = page.waitForResponse(`${origin}/terminals/${terminalId}/workflow-input`)
  await page.getByRole('button', { name: 'Send task' }).click()
  assert.equal((await delivery).status(), 200)
  assert.equal(deliveredMessage, 'first Codex task')
  await page.close()
}

let browser
try {
  browser = await chromium.launch({ headless: true })
  await checkCreation(browser, false)
  await checkCreation(browser, true)
} finally {
  await browser?.close()
  wsServer.close()
  await new Promise(resolve => server.close(resolve))
  await vite.close()
}
