// Fictional project data only. The browser never connects to a ThreadCells instance.
const projects = [
  ['Checkout accessibility', 'Storefront', ['supervisor', 'developer', 'reviewer'], ['active', 'active', 'waiting']],
  ['Export invoices', 'Billing', ['planner', 'analyst'], ['owner_gate', 'completed']],
  ['Keyboard shortcuts', 'Editor', ['designer', 'tester'], ['completed', 'completed']],
  ['Product search', 'Storefront', ['engineer'], ['active']],
  ['Release notes', 'Editor', ['writer'], ['completed']],
]
const timestamp = minutes => new Date(Date.UTC(2026, 9, 8, 10, minutes)).toISOString()
const agents = []
const sessions = projects.map(([name, project, names, states], index) => {
  const id = `session-${index + 1}`
  const team = names.map((role, i) => {
    const workflow = states[i]
    const activity = workflow === 'active' ? 'processing' : workflow === 'completed' ? 'exited' : 'ready'
    return {
      id: role, name: role, session_id: id, session_name: name, provider: 'codex',
      agent_profile: role, lifecycle: activity === 'exited' ? 'exited' : 'running', activity,
      execution_state: activity, workflow_state: workflow, workflow_status: workflow === 'completed' ? 'terminal' : 'open',
      workflow_reason: workflow === 'owner_gate' ? 'Choose the invoice date format before updating the export.' : null,
      created_at: timestamp(20 - index + i), last_active: timestamp(45 - index), project_name: project, creation_order: i + 1,
      context_role: i ? 'worker' : 'supervisor',
    }
  })
  const writer = index === 0 ? team[1] : null
  const workspace = {
    id, name: name.toLowerCase().replaceAll(' ', '-'), agent_count: team.length,
    active_agent_count: team.filter(member => member.lifecycle === 'running').length,
    writer_status: writer ? 'held' : 'free',
    writer: writer && { id: writer.id, name: writer.name, session_id: id, lifecycle: writer.lifecycle },
  }
  for (const agent of team) agent.workspace = workspace
  agents.push(...team)
  const counts = key => team.reduce((acc, member) => ({ ...acc, [member[key]]: (acc[member[key]] || 0) + 1 }), {})
  return {
    id, name, project_name: project, workspace, workspace_count: 1, created_at: timestamp(20 - index), last_active: timestamp(45 - index),
    agent_count: team.length, active_agent_count: team.filter(member => member.lifecycle === 'running').length,
    status: states.every(state => state === 'completed') ? 'history' : 'active',
    current_queue_count: [2, 1, 0, 1, 0][index],
    workflow_counts: counts('workflow_state'), activity_counts: counts('activity'),
    first_agent: team[0], last_agent: team.at(-1),
  }
})

const summary = 'Keyboard navigation passed on both checkout steps.'
const body = 'Tab reaches every field in order. Shift+Tab returns to the previous field. After a failed payment, focus moves to the error summary.'
function event(id, type, input, from, to, state, minute, result = false) {
  const current = ['executing', 'queued'].includes(state)
  return {
    id, interaction_type: type, task_type: type === 'delegation' ? 'assign' : type === 'inbox' ? 'message' : 'external_input',
    source: { kind: from === 'ui' ? 'operator' : 'agent', terminal_id: from, target_terminal_id: to },
    input_preview: input, current, created_at: timestamp(minute), updated_at: timestamp(minute + 1),
    queue: { state, wait_reason: state === 'queued' ? 'child_result' : null, admission_pending: false },
    workflow: { id: 1, status: 'open', turn_state: null, turn_count: 1 },
    result: result ? { id: 'review', status: 'complete', summary, available: true } : { id: null, available: false },
    delivery: { pending: false, acknowledged: result, status: result ? 'result_acknowledged' : null },
    final_disposition: current ? null : state, diagnostics: { interaction_id: id, durable_id: id },
  }
}
const queue = [
  event('turn-3', 'workflow_turn', 'Check the error summary on small screens.', 'ui', 'developer', 'executing', 43),
  event('task-2', 'delegation', 'Compare the focus order before and after the fix.', 'supervisor', 'reviewer', 'queued', 41),
]
const history = [
  event('message-1', 'inbox', 'I added the payment error case to the checklist.', 'developer', 'supervisor', 'delivered', 39),
  event('task-1', 'delegation', 'Test checkout with a keyboard and report any focus traps.', 'supervisor', 'reviewer', 'acknowledged', 33, true),
  event('turn-1', 'workflow_turn', 'Review the new checkout form before release.', 'ui', 'supervisor', 'processed', 23),
]
const builtins = ['supervisor', 'developer', 'reviewer', 'investigator', 'architect', 'frontend']
const profiles = [...new Set([...builtins, ...agents.map(agent => agent.agent_profile)])].map(name => ({
  name, enabled: true, built_in: builtins.includes(name),
  source: builtins.includes(name) ? 'built-in' : 'custom', description: name,
}))
const providers = [
  ['codex', 'Codex', 'ready'], ['claude_code', 'Claude Code', 'ready'],
  ['deepseek_harness', 'DeepSeek Harness', 'missing'], ['deepseek_api', 'DeepSeek API', 'key'],
  ['antigravity', 'Antigravity CLI', 'missing'], ['gemini_cli', 'Gemini CLI', 'ready'], ['copilot_cli', 'GitHub Copilot CLI', 'login'],
  ['opencode_cli', 'OpenCode', 'missing'], ['kiro_cli', 'Kiro CLI', 'missing'],
  ['kimi_cli', 'Kimi CLI', 'missing'], ['q_cli', 'Amazon Q Developer', 'missing'],
  ['model_api', 'Model API', 'key'],
].map(([adapter_id, display_name, state]) => ({
  adapter_id, display_name, runtime: {
    installed: state !== 'missing', available: state === 'ready',
    availability: state === 'ready' ? 'INSTALLED_AND_READY' : state === 'missing' ? 'NOT_INSTALLED' : 'INSTALLED_NOT_AUTHENTICATED',
  },
  instructions: {}, models: [], can_install: false, can_login: state === 'login',
  api_key_configured: false, permissions: adapter_id === 'claude_code' ? 'ask' : null,
}))
const result = { id: 'review', status: 'complete', delegation_kind: 'assign', delivery_status: 'result_acknowledged', authorship: 'child_submission', document: { summary, body_markdown: body }, created_at: timestamp(33), finalized_at: timestamp(36) }
const aggregate = (id, runs, total) => ({
  id, label: id, provider_run_count: runs, input_tokens: total * .8, cached_input_tokens: total * .2,
  cache_write_input_tokens: null, output_tokens: total * .2, reasoning_output_tokens: total * .05, total_tokens: total,
})
const counts = [4200, 3800, 3200, 2800, 2600, 2200, 1800, 1400, 1000]
const usage = agents.map((agent, i) => aggregate(agent.id, 1, counts[i]))
const group = (key, names) => names.map(name => {
  const members = usage.filter((_, i) => agents[i][key] === name)
  return aggregate(name, members.length, members.reduce((total, row) => total + row.total_tokens, 0))
})
const statistics = {
  global: aggregate('All', 9, 23000), terminals: usage, profiles: usage, providers: [aggregate('codex', 9, 23000)],
  sessions: group('session_name', sessions.map(session => session.name)),
  projects: group('project_name', ['Storefront', 'Billing', 'Editor']),
}

const capacity = {
  resource_state: 'GREEN', reasons: [],
  resident_supervisors: { active: 1, limit: 5, available: 4, certain: true },
  provider_executions: { active: 3, limit: 3, available: 0, certain: true },
  work_contexts: { active: 0, limit: 2, available: 2, certain: true },
  heavy_executions: { active: 0, limit: 1, available: 1, waiting: 0 },
  memory: { available_mib: 2048, swap_total_mib: 0, swap_free_mib: 0 },
  root_disk: { used_percent: 64, free_gib: 42 },
  memory_pressure: { some_avg10: 0, full_avg10: 0 },
  cpu_load: { one_minute: 0.5, cpu_count: 8 }, housekeeping: { ok: true },
}
const housekeeping = {
  schema_version: 1,
  policy: {
    logs: { enabled: true, compress_after_minutes: 1440, retain_minutes: 10080 },
    attachments: { enabled: true, retain_minutes: 10080 }, ephemeral: { enabled: true },
    browser_cache: { enabled: true, retain_minutes: 10080 }, package_cache: { enabled: true },
    releases: { enabled: true, retain_count: 2, retain_minutes: 10080 }, backups: { enabled: false },
  },
  schedule: { frequent: '6h', weekly: 'Sun 04:00 UTC', pressure: 'on_red' },
}
const telegram = {
  schema_version: 1, enabled: false, chat_id: null, message_thread_id: null,
  token_configured: false, token_state: 'missing', configuration_state: 'not_configured',
  last_result: null, last_result_at: null, updated_at: null,
}

const resources = {
  '/ui/overview': { sessions: 5, agents: 9, active: 5, waiting: 2, owner_gate: 1, cancelled: 0, completed: 4 },
  '/settings/branding': { title: 'ThreadCells', subtitle: 'Demo workspace', logoUrl: '/threadcells-symbol.png', customLogo: false },
  '/settings/orchestration-capacity': capacity,
  '/settings/agent-dirs': { agent_dirs: {}, extra_dirs: [] },
  '/sessions': sessions, '/projects': ['Storefront', 'Billing', 'Editor'].map((name, i) =>
    ({ name, projectId: name.toLowerCase(), path: '/example/' + name.toLowerCase(), isDefault: i === 0 })), '/flows': [], '/agents/profiles': profiles,
  '/agents/providers': [{ name: 'codex', binary: 'codex', installed: true }],
  '/api/v1/profiles': profiles.map(p => ({ ...p, profile_id: p.name, display_name: p.name, document: { provider_config_id: 'codex' } })),
  '/api/v1/updates': { status: 'current' },
  '/api/v1/provider-connections': { providers, platform: 'linux', desktop_confirmation: false },
  '/api/v1/providers': { api_version: '1.0', adapters: [], configurations: [], load_failures: [] },
  '/api/v1/housekeeping/storage': {
    total_bytes: 256 * 1024 ** 3, used_bytes: 96 * 1024 ** 3, free_bytes: 160 * 1024 ** 3, partial: false,
    categories: [{ category: 'worktrees', bytes: 865 * 1024 ** 2, count: 4 },
      { category: 'database', bytes: 42 * 1024 ** 2, count: 1 }, { category: 'logs', bytes: 17 * 1024 ** 2, count: 12 }],
  },
  '/api/v1/housekeeping': housekeeping, '/api/v1/telegram': telegram,
  '/api/v1/housekeeping/history': { items: [], next_before_id: null },
  '/api/v1/housekeeping/full-cleanup/operations/latest': null,
  '/api/v1/housekeeping/report': { ok: true, freed_bytes: 0, logs_compressed: 0, logs_deleted: 0, warnings: [] },
  '/api/v1/housekeeping/plan': { candidates: [], warnings: [], reclaimable_bytes: 0 },
  '/usage/statistics': statistics, '/delegation-results/review': result, '/delegation-results': [result],
}

export function demoApi() {
  const messages = [
    { id: '1', sender_id: 'ui', receiver_id: 'supervisor', status: 'delivered', message: history[2].input_preview },
    { id: '2', sender_id: 'developer', receiver_id: 'supervisor', status: 'delivered', message: history[0].input_preview },
  ]
  return (url, data) => {
    const path = url.pathname
    if (Object.hasOwn(resources, path)) return resources[path]
    if (path === '/terminals/supervisor/inbox/messages') {
      if (!data) return messages
      messages.push({ ...data, id: '3', receiver_id: 'supervisor', status: 'pending' })
      return { success: true }
    }
    if (path === '/ui/interactions' || path === '/ui/interactions/search') {
      const list = data || url.searchParams.get('mode') === 'history' ? history : queue
      const items = list.filter(item =>
        (!data?.interaction_type || item.interaction_type === data.interaction_type) &&
        (!data?.query || [item.input_preview, item.result.summary].join(' ').toLowerCase().includes(data.query.toLowerCase())))
      return { items, total: items.length, limit: 20, next_cursor: null, snapshot_at: timestamp(45) }
    }
    if (path === '/ui/sessions' || path === '/ui/agents') {
      const session = url.searchParams.get('session_id')
      const items = path === '/ui/sessions' ? sessions : agents.filter(agent =>
        (!session || agent.session_id === session) && (!url.searchParams.get('terminal_id') || agent.id === url.searchParams.get('terminal_id')))
      return { items, total: items.length, limit: 20, offset: 0, next_offset: null,
        facets: { activities: ['ready', 'processing', 'exited'], workflow_states: ['active', 'waiting', 'completed', 'owner_gate'], profiles: profiles.map(p => p.name) } }
    }
    throw new Error(`Missing demo route: ${path}`)
  }
}
