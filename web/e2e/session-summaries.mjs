// Serve the same summary endpoints used by Home without opening a live installation.
export function sessionSummaries(sessions, terminals) {
  const agents = sessions.flatMap(session => terminals[session.name].map((terminal, index) => ({
    ...terminal,
    session_id: session.id, session_name: session.name, name: terminal.tmux_window,
    activity: 'ready', execution_state: 'ready', lifecycle: 'running', workflow_state: 'active',
    projectId: terminal.project_id, creation_order: index + 1,
  })))
  const summaries = sessions.map(session => {
    const members = agents.filter(agent => agent.session_id === session.id)
    const project = members[0]
    const sameProject = project?.projectId && members.every(agent =>
      agent.projectId === project.projectId && agent.project_name && agent.project_path)
    return {
      ...session, agent_count: members.length, active_agent_count: members.length,
      last_active: session.created_at, project_name: sameProject ? project.project_name : null,
      activity_counts: { ready: members.length }, workflow_counts: { active: members.length },
      first_agent: members[0], last_agent: members.at(-1),
    }
  })
  return url => {
    if (url.pathname === '/ui/overview') return {
      sessions: sessions.length, agents: agents.length, active: agents.length,
      waiting: 0, owner_gate: 0, cancelled: 0, completed: 0,
    }
    if (url.pathname === '/operator/session') return { configured: true, authenticated: false }
    const session = url.searchParams.get('session_id')
    if (!['/ui/sessions', '/ui/agents'].includes(url.pathname)) return null
    const items = url.pathname === '/ui/sessions' ? summaries : agents.filter(agent => !session || agent.session_id === session)
    return { items, total: items.length, limit: Number(url.searchParams.get('limit')), offset: 0, next_offset: null }
  }
}
