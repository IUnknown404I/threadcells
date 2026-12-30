import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { api, type AgentSummary, type SessionSummary, type WorkspaceSummary } from '../api'
import { inboxTarget } from '../components/InboxPanel'
import { ChoiceField } from '../components/ChoiceField'
import { SessionWorkspace, RecordedTime } from '../components/WorkspaceInfo'
import { profileCaption } from '../profileCaption'

afterEach(() => vi.restoreAllMocks())

const workspace: WorkspaceSummary = {
  id: 'checkout', name: 'Storefront', agent_count: 6, active_agent_count: 2,
  writer_status: 'held',
  writer: { session_id: 'elsewhere', id: 'agent-9', name: 'developer', lifecycle: 'running' },
}
const session = (space: WorkspaceSummary) => ({ id: 'here', workspace: space, workspace_count: 1 } as SessionSummary)

describe('Workspace identity and first-run controls', () => {
  it('looks up an off-page writer by both identifiers and restores focus on close', async () => {
    const list = vi.spyOn(api, 'listAgentSummaries').mockResolvedValue({
      items: [{ id: 'agent-9', session_id: 'elsewhere', session_name: 'Another session', agent_profile: 'reviewer', workspace }],
      limit: 40, total: 1, offset: 0, next_offset: null,
    } as never)
    render(<SessionWorkspace session={session(workspace)} />)
    expect(screen.getByText('Active agents 2 of 6')).toBeInTheDocument()
    const link = screen.getByRole('button', { name: 'Show writer agent-9' })
    link.focus()
    fireEvent.click(link)
    const dialog = await screen.findByRole('dialog', { name: 'Writer' })
    expect(await within(dialog).findByText(/Another session/)).toBeInTheDocument()
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'elsewhere', terminalId: 'agent-9' }), expect.anything())
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(link).toHaveFocus()
  })

  it('distinguishes a stale or unknown lease from a free writer slot', async () => {
    vi.spyOn(api, 'listAgentSummaries').mockResolvedValue({
      items: [{ id: 'agent-9', session_id: 'elsewhere', workspace: { ...workspace, writer: null } }],
      limit: 40, total: 1, offset: 0, next_offset: null,
    } as never)
    const view = render(<SessionWorkspace session={session(workspace)}/>)
    fireEvent.click(screen.getByRole('button'))
    expect(await screen.findByText('The writer has changed or is no longer available')).toBeInTheDocument()
    view.rerender(<SessionWorkspace session={session({ ...workspace, writer_status: 'unknown', writer: null })}/>)
    expect(screen.getByText('Writer unverified')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
    view.rerender(<SessionWorkspace session={session({ ...workspace, writer_status: 'free', writer: null })}/>)
    expect(screen.getByText('No current writer')).toBeInTheDocument()
  })

  it('never presents a legacy activity time as the creation date', () => {
    const last_active = '2026-12-01T03:00:00Z'
    const view = render(<RecordedTime record={{ created_at: null, last_active }} session/>)
    expect(screen.getByText(/Last active/).querySelector('time')).toHaveAttribute('datetime', last_active)
    view.rerender(<RecordedTime record={{ last_active: null }} session/>)
    expect(view.container).toBeEmptyDOMElement()
  })

  it('skips disabled options and only commits a selection on confirmation', () => {
    const set = vi.fn()
    render(<ChoiceField label="Scope" onChange={set} value="a" options={[
      { label: 'All', value: 'a' }, { label: 'Blocked', value: 'b', disabled: true }, { label: 'Current', value: 'c' },
    ]}/>)
    const input = screen.getByRole('combobox')
    const key = (key: string) => fireEvent.keyDown(input, { key })
    key('ArrowDown'); key('ArrowDown')
    expect(input).toHaveAttribute('aria-activedescendant', screen.getByText('Current').parentElement!.id)
    key('Escape')
    expect(set).not.toHaveBeenCalled()
    key('c'); key('Enter')
    expect(set).toHaveBeenCalledWith('c')
    expect(input).toHaveFocus()
  })

  it('locks ordinary Inbox drafts to the opened session and keeps stopped agents readable', () => {
    const agent = { id: 'agent', session_id: 'initial', lifecycle: 'running' } as AgentSummary
    const draft = inboxTarget(agent)
    agent.session_id = 'other'
    expect(draft).toMatchObject({ terminalId: 'agent', expectedSessionId: 'initial', readOnly: false })
    expect(inboxTarget({ ...agent, session_id: 'legacy:old' }).expectedSessionId).toBeUndefined()
    for (const lifecycle of ['exited', 'recovery_fenced', 'exit_pending', 'recovery_required'] as const) {
      expect(inboxTarget({ ...agent, lifecycle })).toMatchObject({ readOnly: true, inactive: true })
    }
  })

  it('preserves punctuation in custom profiles and complete paragraphs', () => {
    expect(profileCaption({ source: 'custom', description: 'User text.' })).toBe('User text.')
    expect(profileCaption({ source: 'built-in', description: 'Read. Then review.' })).toBe('Read. Then review.')
    expect(profileCaption({ built_in: true, description: 'Read this.' })).toBe('Read this')
  })
})
