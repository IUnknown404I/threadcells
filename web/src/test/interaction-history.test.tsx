import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, CaoApiError, type DelegationResult, type InteractionItem, type InteractionPage, type SessionSummary } from '../api'
import { DashboardHome } from '../components/DashboardHome'
import { InteractionHistoryDrawer } from '../components/InteractionHistoryDrawer'
import { APP_LOCALE_STORAGE_KEY, I18nProvider } from '../i18n'
import { APP_TIME_ZONE_STORAGE_KEY, TimeZoneProvider } from '../timeZone'
import { useStore } from '../store'

vi.mock('../components/TerminalView', () => ({ TerminalView: () => null }))

function interaction(overrides: Partial<InteractionItem> = {}): InteractionItem {
  return {
    id: 'workflow-turn:0001',
    interaction_type: 'workflow_turn',
    task_type: 'external_input',
    source: { kind: 'operator', terminal_id: 'ui', target_terminal_id: 'agent-1' },
    input_preview: 'Inspect the durable lifecycle',
    created_at: '2026-09-07T08:00:00Z',
    updated_at: '2026-09-07T08:01:00Z',
    current: true,
    queue: { state: 'queued', wait_reason: 'provider_capacity', admission_pending: true },
    workflow: {
      id: 1,
      turn_id: 10,
      status: 'open',
      reason: null,
      turn_state: 'queued',
      turn_kind: 'external_input',
      provider_outcome_code: null,
      provider_outcome_detail: null,
      effect_kind: null,
      effect_state: null,
      effect_outcome: null,
      effect_reason_code: null,
      turn_count: 1,
      superseded_turn_count: 0,
    },
    result: { id: null, status: null, summary: null, available: false },
    delivery: { status: null, pending: false, acknowledged: false },
    final_disposition: null,
    diagnostics: { interaction_id: 'workflow-turn:0001', durable_id: '10', assignment_id: null },
    ...overrides,
  }
}

function page(items: InteractionItem[], nextCursor: string | null = null): InteractionPage {
  return {
    items,
    total: items.length,
    limit: 20,
    next_cursor: nextCursor,
    snapshot_at: '2026-09-07T09:00:00Z',
  }
}

function session(id: string, queue: number): SessionSummary {
  return {
    id,
    name: id,
    status: 'active',
    created_at: '2026-09-07T08:00:00Z',
    agent_count: 1,
    active_agent_count: 1,
    workflow_counts: { active: 1 },
    activity_counts: { ready: 1 },
    project_name: null,
    last_active: '2026-09-07T08:00:00Z',
    first_agent: { id: `${id}-agent`, activity: 'ready', execution_state: 'ready', lifecycle: 'running', workflow_state: 'active', workflow_reason: null },
    last_agent: { id: `${id}-agent`, activity: 'ready', execution_state: 'ready', lifecycle: 'running', workflow_state: 'active', workflow_reason: null },
    current_queue_count: queue,
  }
}

describe('InteractionHistoryDrawer', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
  })

  afterEach(() => vi.useRealTimers())

  const handoffHeader = '[CAO Handoff] Submit the final result with submit_handoff_result_v1(logical_turn_id=<current logical-turn>, document=<V1 object>). After acceptance, finish the provider turn.\n\n'
  const delegatedBy = { kind: 'agent', terminal_id: 'agent-1', target_terminal_id: 'agent-2' }

  it('shows the actual task first and preserves the complete returned handoff input in details', async () => {
    const task = 'Review this change\n\nNO_TG_NOTIFY\n\nKeep this sample intact'
    const raw = handoffHeader + task + '\n\nNO_TG_NOTIFY'
    vi.spyOn(api, 'listInteractions').mockResolvedValue(page([interaction({
      interaction_type: 'delegation', task_type: 'handoff', source: delegatedBy, input_preview: raw,
      queue: { state: 'completed', wait_reason: 'delivery', admission_pending: false },
    })]))
    render(<InteractionHistoryDrawer sessionId="one" sessionName="one" onClose={() => {}} />)

    const row = await screen.findByRole('article')
    expect(row.textContent).toContain(task)
    expect(row).not.toHaveTextContent('submit_handoff_result_v1')
    expect(row).toHaveTextContent('Completed')
    expect(row).toHaveTextContent('the result to reach the requesting agent')
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }))
    const summary = screen.getByText('Original input with agent instructions')
    fireEvent.click(summary)
    expect(summary.closest('details')?.querySelector('pre')?.textContent).toBe(raw)
    fireEvent.click(screen.getByRole('button', { name: 'Hide details' }))
    expect(row).not.toHaveTextContent('submit_handoff_result_v1')
  })

  it('handles the capped workflow copy and recognizes only exact assignment trailers', async () => {
    const task = 'Review the task'
    const suffix = '\n\nComplete this assignment with complete_workflow(logical_turn_id=<current logical turn>, reason=<substantive result>). ThreadCells delivers it to the parent.\n\nNO_TG_NOTIFY'
    const capped = (handoffHeader + task + 'x'.repeat(1200)).slice(0, 1200)
    vi.spyOn(api, 'listInteractions').mockResolvedValue(page([
      interaction({ id: 'long', source: delegatedBy, input_preview: capped }),
      interaction({ id: 'assign', interaction_type: 'delegation', task_type: 'assign', source: delegatedBy, input_preview: task + '\n\n[Assigned by terminal agent-1]' + suffix }),
      interaction({ id: 'plain', source: delegatedBy, input_preview: task + suffix }),
      interaction({ id: 'other', source: delegatedBy, input_preview: task + '\n\n[Assigned by terminal another]' + suffix }),
    ]))
    render(<InteractionHistoryDrawer sessionId="one" sessionName="one" onClose={() => {}} />)

    const long = await screen.findByTestId('interaction-long')
    expect(long).not.toHaveTextContent('submit_handoff_result_v1')
    expect(long.textContent).toContain(capped.slice(handoffHeader.length))
    expect(screen.getByTestId('interaction-assign')).not.toHaveTextContent('Assigned by')
    expect(screen.getByTestId('interaction-other')).toHaveTextContent('Assigned by terminal another')
    expect(screen.getAllByText(task)).toHaveLength(2)
    expect(screen.queryByText(/complete_workflow/)).toBeNull()
    fireEvent.click(within(long).getByRole('button', { name: 'Show details' }))
    expect(within(long).getByText('Original preview with agent instructions')).toBeInTheDocument()
  })

  it('keeps lookalikes, operator messages and user directives untouched', async () => {
    const original = handoffHeader + 'Example\n\nNO_TG_NOTIFY'
    const lookalike = original.replace('final result', 'draft')
    vi.spyOn(api, 'listInteractions').mockResolvedValue(page([
      interaction({ id: 'operator', input_preview: original }),
      interaction({ id: 'lookalike', interaction_type: 'delegation', task_type: 'handoff', source: delegatedBy, input_preview: lookalike }),
      interaction({ id: 'message', interaction_type: 'inbox', task_type: 'message', source: delegatedBy, input_preview: original }),
    ]))
    render(<InteractionHistoryDrawer sessionId="one" sessionName="one" onClose={() => {}} />)
    expect((await screen.findByTestId('interaction-operator')).textContent).toContain(original)
    expect(screen.getByTestId('interaction-lookalike').textContent).toContain(lookalike)
    expect(screen.getByTestId('interaction-message').textContent).toContain(original)
  })

  it('recognizes the Codex envelope only for the supervisor named by the API', async () => {
    const instructions = '[CAO Handoff] Supervisor terminal ID: agent-1. This is a blocking handoff \u2014 the orchestrator will automatically capture your response when you finish. Complete the task and output your results directly. Submit the structured result with submit_handoff_result_v1(logical_turn_id=<current logical-turn>, document=<V1 object>) immediately before finishing; a successful call is the authoritative V1 artifact. Then emit exactly two logical lines for compatibility: line 1 must be CAO_RESULT_V1; line 2 must be one compact single-line JSON object matching V1, with no Markdown fence, bullet, prefix, suffix, extra text, or extra blank line. The injected trailing NO_TG_NOTIFY directive is input-only policy context; do not echo it in your final response. Do NOT use send_message to notify the supervisor unless explicitly needed \u2014 just do the work and present your deliverables.'
    const raw = instructions + '\n\nPrepare a release\n\nNO_TG_NOTIFY'
    vi.spyOn(api, 'listInteractions').mockResolvedValue(page([
      interaction({ id: 'matching', source: delegatedBy, input_preview: raw }),
      interaction({ id: 'mismatch', source: { ...delegatedBy, terminal_id: 'agent-3' }, input_preview: raw }),
    ]))
    render(<InteractionHistoryDrawer sessionId="one" sessionName="one" onClose={() => {}} />)
    expect(await screen.findByText('Prepare a release')).toBeInTheDocument()
    expect(screen.getByTestId('interaction-matching')).not.toHaveTextContent('CAO_RESULT_V1')
    expect(screen.getByTestId('interaction-mismatch').textContent).toContain(raw)
  })

  it('formats dates in the chosen zone and keeps legacy server time explicitly unshifted', async () => {
    localStorage.setItem(APP_TIME_ZONE_STORAGE_KEY, 'Asia/Tokyo')
    localStorage.setItem(APP_LOCALE_STORAGE_KEY, 'ru')
    try {
      const local = '2026-12-30T15:37:57.797345'
      const absolute = local + '+00:00'
      vi.spyOn(api, 'listInteractions').mockResolvedValue(page([
        interaction({ id: 'old', created_at: local }),
        interaction({
          id: 'runtime', created_at: absolute, interaction_type: 'runtime_authority', task_type: 'retire',
          source: { kind: 'system', terminal_id: 'agent-1', target_terminal_id: 'agent-1' },
          queue: { state: 'retire', wait_reason: 'writer_recovery_authority', admission_pending: true },
          input_preview: null,
        }),
      ]))
      render(<TimeZoneProvider><I18nProvider><InteractionHistoryDrawer sessionId="one" sessionName="one" onClose={() => {}} /></I18nProvider></TimeZoneProvider>)
      const runtime = await screen.findByTestId('interaction-runtime')
      expect(runtime).toHaveTextContent('Остановка агента')
      expect(runtime).not.toHaveTextContent('retire')
      expect(runtime).not.toHaveTextContent('Допуск')
      expect(runtime.textContent?.match(/agent-1/g)).toHaveLength(1)
      expect(runtime).toHaveTextContent('00:37')
      expect(screen.getByTestId('interaction-old')).toHaveTextContent('15:37 (время сервера)')
      expect(screen.queryByText(/2026-12-30T/)).toBeNull()
    } finally {
      localStorage.removeItem(APP_TIME_ZONE_STORAGE_KEY)
      localStorage.removeItem(APP_LOCALE_STORAGE_KEY)
      document.documentElement.lang = 'en'
    }
  })

  it('loads Current Queue immediately and History only after the operator opens it', async () => {
    const list = vi.spyOn(api, 'listInteractions').mockImplementation(async params => (
      params.mode === 'history'
        ? page([
          interaction({ id: 'inbox:0002', interaction_type: 'inbox', current: false, final_disposition: 'delivered', queue: { state: 'delivered', wait_reason: null, admission_pending: false } }),
          interaction({ id: 'workflow-turn:0003', current: false, final_disposition: 'processed', queue: { state: 'sent', wait_reason: null, admission_pending: false } }),
        ])
        : page([interaction()])
    ))

    render(<I18nProvider><InteractionHistoryDrawer sessionId="session-1" sessionName="cao-session-1" onClose={() => {}} /></I18nProvider>)

    expect(await screen.findByText('provider capacity')).toBeInTheDocument()
    expect(list).toHaveBeenCalledTimes(1)
    expect(list.mock.calls[0][0]).toMatchObject({ mode: 'current', sessionId: 'session-1' })

    fireEvent.click(screen.getByRole('tab', { name: 'History' }))
    expect(await screen.findByText('Inbox message')).toBeInTheDocument()
    expect(screen.getByText('Processed')).toBeInTheDocument()
    expect(list).toHaveBeenCalledTimes(2)
    expect(list.mock.calls[1][0]).toMatchObject({ mode: 'history', sessionId: 'session-1' })
  })

  it('links to the pending result, opens it on request and refreshes history on return', async () => {
    const pending = interaction({
      id: 'delegation:1', interaction_type: 'delegation', task_type: 'handoff',
      queue: { state: 'completed', wait_reason: 'acknowledgement', admission_pending: false },
      result: { id: 'result-1', status: 'complete', summary: 'Review', available: true },
      delivery: { status: 'handoff_result_delivered', pending: true, acknowledged: false },
    })
    let archived = false
    vi.spyOn(api, 'listInteractions').mockImplementation(async params => params.mode === 'history'
      ? page([interaction({ current: false, input_preview: archived ? 'Review confirmed' : 'Review requested' })])
      : page(archived ? [] : [interaction(), pending]))
    const get = vi.spyOn(api, 'getDelegationResult').mockResolvedValue({
      id: 'result-1', document: { body_markdown: 'Reviewed README' },
    } as Awaited<ReturnType<typeof api.getDelegationResult>>)
    render(<InteractionHistoryDrawer initialMode="history" sessionId="one" sessionName="one" onClose={() => {}} />)
    await screen.findByText('Review requested')
    expect(screen.queryByText('No separate result was saved for this step')).not.toBeInTheDocument()
    expect(get).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: /Open the result awaiting confirmation/ }))
    await screen.findByText('Reviewed README')
    expect(screen.getByRole('button', { name: 'Hide details' })).toHaveFocus()
    expect(screen.getByText('Awaiting confirmation')).toBeInTheDocument()
    expect(get).toHaveBeenCalledTimes(1)
    archived = true
    fireEvent.click(screen.getByRole('tab', { name: 'History' }))
    await screen.findByText('Review confirmed')
  })

  it('discards late search responses and resets filters without reusing their cursors', async () => {
    let resolve!: (value: InteractionPage) => void
    const late = new Promise<InteractionPage>(done => { resolve = done })
    const list = vi.spyOn(api, 'listInteractions').mockImplementation(async params => {
      if (params.mode === 'current') return page([])
      if (params.query === 'old') return late
      return page([interaction({ input_preview: params.query || 'All history' })], 'next')
    })
    render(<InteractionHistoryDrawer sessionId="one" sessionName="one" initialMode="history" onClose={() => {}} />)
    await screen.findByText('All history')
    const input = screen.getByRole('searchbox')
    fireEvent.change(input, { target: { value: 'old' } })
    await waitFor(() => expect(list.mock.calls[list.mock.calls.length - 1]?.[0].query).toBe('old'))
    fireEvent.change(input, { target: { value: 'new' } })
    await screen.findByText('new')
    await act(async () => resolve(page([interaction({ input_preview: 'obsolete' })])))
    expect(screen.queryByText('obsolete')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('combobox'))
    fireEvent.click(screen.getByRole('option', { name: 'Delegated task' }))
    await waitFor(() => expect(list.mock.calls[list.mock.calls.length - 1]?.[0]).toMatchObject({ query: 'new', interactionType: 'delegation', cursor: undefined }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(await screen.findByText('All history')).toBeInTheDocument()
    expect(input).toHaveValue('')
  })

  it('does not mark an awaiting assignment as complete or request an unavailable document', async () => {
    const get = vi.spyOn(api, 'getDelegationResult')
    vi.spyOn(api, 'listInteractions').mockResolvedValue(page([interaction({
      result: { id: 'pending', status: 'awaiting', summary: null, available: false },
    })]))
    render(<InteractionHistoryDrawer sessionId="one" sessionName="one" onClose={() => {}} />)
    await screen.findByText(/Waiting for result/)
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }))
    expect(get).not.toHaveBeenCalled()
    expect(screen.queryByText('Complete')).not.toBeInTheDocument()
  })

  it('retries a failed result in place without collapsing the task', async () => {
    const item = interaction({ result: { id: 'retry', available: true, status: 'complete', summary: null } })
    vi.spyOn(api, 'listInteractions').mockResolvedValue(page([item]))
    const fetch = vi.spyOn(api, 'getDelegationResult').mockRejectedValueOnce(new Error())
      .mockResolvedValue({ id: 'retry', document: { body_markdown: 'Recovered body' } } as DelegationResult)
    render(<I18nProvider><InteractionHistoryDrawer sessionId="one" sessionName="one" onClose={() => {}} /></I18nProvider>)
    fireEvent.click(await screen.findByRole('button', { name: 'Show details' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('Recovered body')).toBeVisible()
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('button', { name: 'Hide details' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('paginates Current Queue without duplicating durable interactions', async () => {
    const first = interaction({ id: 'workflow-turn:0001' })
    const second = interaction({ id: 'workflow-turn:0002' })
    vi.spyOn(api, 'listInteractions').mockImplementation(async params => (
      params.cursor
        ? { ...page([first, second]), total: 2 }
        : { ...page([first], 'current-cursor'), total: 2 }
    ))

    render(<I18nProvider><InteractionHistoryDrawer sessionId="session-1" sessionName="cao-session-1" onClose={() => {}} /></I18nProvider>)

    fireEvent.click(await screen.findByRole('button', { name: 'Load more current work' }))
    await waitFor(() => expect(screen.getAllByTestId(/^interaction-workflow-turn:/)).toHaveLength(2))
  })

  it('loads a result that becomes available while the task is expanded and retries only on demand', async () => {
    vi.useFakeTimers()
    let ready = false
    const get = vi.spyOn(api, 'getDelegationResult').mockRejectedValueOnce(new Error('Temporary error'))
      .mockResolvedValue({ id: 'result', document: { body_markdown: 'Final review' } } as Awaited<ReturnType<typeof api.getDelegationResult>>)
    vi.spyOn(api, 'listInteractions').mockImplementation(async () => page([interaction({
      id: 'assignment:1', interaction_type: 'delegation',
      result: { id: 'result', status: ready ? 'complete' : 'awaiting', summary: null, available: ready },
    })]))
    render(<InteractionHistoryDrawer sessionId="one" sessionName="one" onClose={() => {}} />)
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }))
    expect(get).not.toHaveBeenCalled()
    ready = true
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load the saved result')
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(get).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Hide details' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }))
    await act(async () => {})
    expect(screen.getByText('Final review')).toBeInTheDocument()
    expect(get).toHaveBeenCalledTimes(2)
  })

  it('drops stale queue shortcuts after paging and keeps the history position', async () => {
    const pending = interaction({
      id: 'assignment:1', interaction_type: 'delegation', task_type: 'handoff',
      queue: { state: 'completed', wait_reason: 'acknowledgement', admission_pending: false },
      result: { id: 'result-1', status: 'complete', summary: 'Pending review', available: true },
    })
    let done = false
    vi.spyOn(api, 'listInteractions').mockImplementation(async params => {
      if (params.mode === 'history') return params.cursor
        ? page([interaction({ id: 'event:1', current: false, input_preview: 'Earlier message' })])
        : page([interaction({ id: 'event:2', current: false, input_preview: 'Saved note' })], 'history-cursor')
      if (done) return page([])
      return params.cursor ? page([pending]) : page([interaction()], 'cursor')
    })
    render(<InteractionHistoryDrawer initialMode="history" sessionId="one" sessionName="one" onClose={() => {}} />)
    await screen.findByText('Saved note')
    fireEvent.click(screen.getByRole('button', { name: 'Load more history' }))
    await screen.findByText('Earlier message')
    screen.getByRole('tabpanel').scrollTop = 124
    fireEvent.click(screen.getByRole('tab', { name: /Current Queue/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Load more current work' }))
    await screen.findByText('Pending review')
    done = true
    fireEvent.click(screen.getByRole('tab', { name: 'History' }))
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Current Queue' })).toBeVisible())
    expect(screen.queryByRole('button', { name: /Open the result awaiting confirmation/ })).toBeNull()
    expect(screen.getByText('Saved note')).toBeVisible()
    expect(screen.getByText('Earlier message')).toBeVisible()
    expect(screen.getByRole('tabpanel').scrollTop).toBe(124)
  })

  it('preserves expansion and scroll across live Current Queue refresh', async () => {
    vi.useFakeTimers()
    let calls = 0
    vi.spyOn(api, 'listInteractions').mockImplementation(async () => {
      calls += 1
      return page([interaction({ queue: { state: calls > 1 ? 'claimed' : 'queued', wait_reason: 'provider_capacity', admission_pending: true } })])
    })

    render(<I18nProvider><InteractionHistoryDrawer sessionId="session-1" sessionName="cao-session-1" onClose={() => {}} /></I18nProvider>)
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }))
    expect(screen.getByText('Inspect the durable lifecycle')).toBeInTheDocument()
    const panel = screen.getByRole('tabpanel')
    panel.scrollTop = 96

    await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })

    expect(calls).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('Inspect the durable lifecycle')).toBeInTheDocument()
    expect(panel.scrollTop).toBe(96)
  })

  it('invalidates the queue too if a history request loses access', async () => {
    vi.spyOn(api, 'listInteractions').mockImplementation(async params => {
      if (params.mode === 'history') throw new CaoApiError('Forbidden', 'Permission denied', 403)
      return page([interaction()])
    })
    render(<InteractionHistoryDrawer sessionId="session-1" sessionName="session-1" onClose={() => {}} />)
    expect(await screen.findByRole('article')).toBeVisible()
    fireEvent.click(screen.getByRole('tab', { name: 'History' }))
    expect(await screen.findByRole('alert')).toBeVisible()
    fireEvent.click(screen.getByRole('tab', { name: /Current Queue/ }))
    expect(screen.queryByRole('article')).toBeNull()
    expect(screen.getByRole('alert')).toBeVisible()
  })

  it('drops visible history if live refresh reports the session is gone', async () => {
    vi.useFakeTimers()
    let deleted = false
    vi.spyOn(api, 'listInteractions').mockImplementation(async params => {
      if (deleted) throw new CaoApiError('Gone', 'Session deleted', 410)
      return page(params.mode === 'history' ? [interaction({ current: false })] : [])
    })
    render(<InteractionHistoryDrawer initialMode="history" sessionId="session-1" sessionName="session-1" onClose={() => {}} />)
    await act(async () => {})
    expect(screen.getByRole('article')).toBeVisible()
    deleted = true
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })
    expect(screen.queryByRole('article')).toBeNull()
    expect(screen.getByRole('alert')).toBeVisible()
    deleted = false
    fireEvent.click(screen.getByText('Retry'))
    await act(async () => {})
    expect(screen.getByRole('article')).toBeVisible()
  })

  it('loads canonical result content only when its grouped interaction expands', async () => {
    const item = interaction({
      id: 'assignment:0003',
      interaction_type: 'delegation',
      current: false,
      queue: { state: 'result_acknowledged', wait_reason: null, admission_pending: false },
      result: { id: 'result-3', status: 'complete', summary: 'Reviewed revision', available: true },
      delivery: { status: 'result_acknowledged', pending: false, acknowledged: true },
      final_disposition: 'acknowledged',
    })
    vi.spyOn(api, 'listInteractions').mockImplementation(async params => page(params.mode === 'history' ? [item] : []))
    const readResult = vi.spyOn(api, 'getDelegationResult').mockResolvedValue({
      id: 'result-3', delegation_kind: 'assign', status: 'complete', delivery_status: 'result_acknowledged', authorship: 'child_submission', document: { summary: 'Reviewed revision', body_markdown: 'Canonical body' }, created_at: item.created_at, finalized_at: item.updated_at,
    })

    render(<I18nProvider><InteractionHistoryDrawer sessionId="session-1" sessionName="cao-session-1" initialMode="history" onClose={() => {}} /></I18nProvider>)
    expect(await screen.findByText('Reviewed revision')).toBeInTheDocument()
    expect(readResult).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }))
    expect(await screen.findByText('Canonical body')).toBeInTheDocument()
    expect(readResult).toHaveBeenCalledOnce()
  })

  describe('forwarding a completed result to an agent inbox', () => {
    const body = '## Review\nKeep only the changes to README.md'
    const author = 'a0000001'
    const recipient = 'b0000002'
    const sessionId = 'lifetime-1'
    const drawer = (id: string, terminalId?: string) => (
      <I18nProvider><InteractionHistoryDrawer sessionId={id} sessionName="cao-demo"
        terminalId={terminalId} initialMode="history" onClose={() => {}} /></I18nProvider>
    )

    function prepare({ conflict = false, text = body, scope = sessionId } = {}) {
      const item = interaction({
        id: 'assignment:0003', interaction_type: 'delegation', task_type: 'assign', current: false,
        source: { kind: 'agent', terminal_id: recipient, target_terminal_id: author },
        result: { id: 'result-3', status: 'complete', summary: 'Review summary', available: true },
      })
      const interactions = vi.spyOn(api, 'listInteractions').mockImplementation(async params =>
        page(params.mode === 'history' && params.sessionId === scope ? [item] : []))
      vi.spyOn(api, 'getDelegationResult').mockResolvedValue({
        id: 'result-3', delegation_kind: 'assign', status: 'complete', authorship: 'child_submission',
        document: { body_markdown: text, summary: 'Review summary', changed_files: ['private.txt'] },
        created_at: item.created_at, finalized_at: item.updated_at,
      })
      vi.spyOn(api, 'getInboxMessages').mockResolvedValue([])
      vi.spyOn(api, 'listDelegationResults').mockResolvedValue([])

      // Keep both API wrappers intact to check the recipient query and the wire payload.
      const searches: URLSearchParams[] = []
      const posts: { url: string; body: unknown }[] = []
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, options) => {
        const url = String(input)
        if (options?.method === 'POST') {
          posts.push({ url, body: JSON.parse(String(options.body)) })
          return conflict
            ? Response.json({ detail: { reason_code: 'INBOX_RECIPIENT_CHANGED' } }, { status: 409 })
            : Response.json({ success: true })
        }
        if (!url.startsWith('/ui/agents?')) throw new Error('Unexpected recipient lookup')
        const params = new URL(url, 'http://localhost').searchParams
        searches.push(params)
        const agent = { session_id: sessionId, session_name: 'cao-demo', lifecycle: 'running' }
        const items = [
          { ...agent, id: author },
          { ...agent, id: recipient },
          { ...agent, id: 'c0000003', lifecycle: 'exited' },
          { ...agent, id: 'd0000004', session_id: 'other-lifetime' },
          { ...agent, id: 'e0000005', workspace_state: 'retiring' },
          { ...agent, id: 'f0000006', workspace_state: 'retired' },
        ].filter(row => row.id.includes(params.get('query') || ''))
        return Response.json({ items, total: items.length, limit: 40, offset: 0, next_offset: null })
      })
      const view = render(drawer(scope))
      return { ...view, posts, searches, interactions }
    }

    async function chooseRecipient() {
      fireEvent.click(await screen.findByRole('button', { name: 'Show details' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Forward result' }))
      const picker = within(screen.getByRole('dialog', { name: 'Choose a recipient' }))
      const target = await picker.findByRole('button', { name: 'Forward to b0000002' })
      expect(picker.getAllByRole('button', { name: /^Forward to / })).toEqual([target])
      return picker
    }

    async function openDraft() {
      const picker = await chooseRecipient()
      fireEvent.click(picker.getByRole('button', { name: 'Forward to b0000002' }))
      return within(screen.getByRole('dialog', { name: 'Agent inbox' }))
    }

    it('excludes the author and unavailable agents, then sends only the edited draft after confirmation', async () => {
      const { posts, searches } = prepare()
      const picker = await chooseRecipient()
      expect(searches[0].get('session_id')).toBe(sessionId)
      expect(searches[0].get('lifecycle')).toBe('running')
      const search = picker.getByRole('textbox', { name: 'Find a recipient' })
      fireEvent.change(search, { target: { value: author } })
      expect(picker.queryByRole('button', { name: /^Forward to / })).toBeNull()
      await waitFor(() => expect(searches.some(query => query.get('query') === author)).toBe(true))
      fireEvent.change(search, { target: { value: recipient } })
      fireEvent.click(await picker.findByRole('button', { name: 'Forward to b0000002' }))
      expect(searches.some(query => query.get('query') === recipient)).toBe(true)
      const draft = screen.getByRole('textbox', { name: 'Inbox draft' })
      expect(draft).toHaveValue(body)
      const edited = 'Review this line only\nИзменённый текст'
      fireEvent.change(draft, { target: { value: edited } })
      expect(posts).toHaveLength(0)
      fireEvent.click(screen.getByRole('button', { name: 'Send' }))
      await waitFor(() => expect(draft).toHaveValue(''))
      expect(posts).toEqual([{
        url: '/terminals/b0000002/inbox/messages',
        body: { sender_id: 'ui', message: edited, expected_session_id: sessionId },
      }])
    })

    it('keeps an editable draft after a 409 and prevents retries to the stale recipient', async () => {
      const { posts } = prepare({ conflict: true })
      const inbox = await openDraft()
      const draft = inbox.getByRole('textbox', { name: 'Inbox draft' })
      const send = inbox.getByRole('button', { name: 'Send' })
      fireEvent.change(draft, { target: { value: 'Keep my edited version' } })
      expect(posts).toHaveLength(0)
      fireEvent.click(send)
      expect(await inbox.findByRole('alert')).toHaveTextContent('This agent is no longer available for messages')
      expect(send).toBeDisabled()
      expect(draft).toHaveValue('Keep my edited version')
      fireEvent.change(draft, { target: { value: 'Revised after the refusal' } })
      fireEvent.keyDown(draft, { key: 'Enter', ctrlKey: true })
      expect(posts).toHaveLength(1)
      fireEvent.click(inbox.getByRole('button', { name: 'Close' }))
      fireEvent.click(screen.getByRole('button', { name: 'Keep writing' }))
      expect(draft).toHaveValue('Revised after the refusal')
    })

    it('returns focus to the original result after discarding the nested draft', async () => {
      const { posts } = prepare()
      const inbox = await openDraft()
      const trigger = screen.getByRole('button', { name: 'Forward result' })
      fireEvent.keyDown(inbox.getByRole('textbox', { name: 'Inbox draft' }), { key: 'Escape' })
      fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }))
      expect(screen.getAllByRole('dialog')).toHaveLength(1)
      expect(trigger).toHaveFocus()
      expect(posts).toHaveLength(0)
    })

    it('removes the draft when refresh reports the session is gone', async () => {
      const { posts, interactions } = prepare()
      const inbox = await openDraft()
      expect(inbox.getByRole('textbox', { name: 'Inbox draft' })).toHaveValue(body)
      interactions.mockRejectedValue(new CaoApiError('Gone', 'Session deleted', 410))
      fireEvent(document, new Event('visibilitychange'))
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Agent inbox' })).toBeNull())
      expect(screen.queryByRole('dialog', { name: 'Choose a recipient' })).toBeNull()
      expect(screen.queryByText(/Keep only the changes/)).toBeNull()
      expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' })).toHaveFocus()
      expect(posts).toHaveLength(0)
    })

    it.each([['lifetime-2', undefined], [sessionId, 'c0000003']])(
      'drops the previous selection on a scope change to %s / %s', async (id, terminalId) => {
        const { posts, rerender } = prepare()
        await openDraft()
        rerender(drawer(id, terminalId))
        await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Agent inbox' })).toBeNull())
        expect(screen.queryByRole('dialog', { name: 'Choose a recipient' })).toBeNull()
        expect(posts).toHaveLength(0)
      },
    )

    it.each([{ scope: 'legacy:cao-demo', text: body }, { scope: sessionId, text: '   ' }])(
      'does not offer forwarding when identity or text is missing in $scope', async options => {
        const { searches, posts } = prepare(options)
        fireEvent.click(await screen.findByRole('button', { name: 'Show details' }))
        await act(async () => {})
        expect(screen.queryByRole('button', { name: 'Forward result' })).toBeNull()
        expect(searches).toHaveLength(0)
        expect(posts).toHaveLength(0)
      },
    )
  })

  it('shows the durable outcome of a reconciled privileged operation', async () => {
    const base = interaction()
    const item = interaction({
      id: 'effect:0004',
      interaction_type: 'effect',
      task_type: 'complete_workflow',
      current: false,
      queue: { state: 'indeterminate', wait_reason: null, admission_pending: false },
      workflow: {
        ...base.workflow,
        status: 'terminal',
        effect_kind: 'complete_workflow',
        effect_state: 'indeterminate',
        effect_outcome: 'completed',
        effect_reason_code: 'EFFECT_COMPLETED_BY_REPLAY',
      },
      final_disposition: 'completed',
    })
    vi.spyOn(api, 'listInteractions').mockImplementation(async params => page(params.mode === 'history' ? [item] : []))

    render(<I18nProvider><InteractionHistoryDrawer sessionId="session-1" sessionName="cao-session-1" initialMode="history" onClose={() => {}} /></I18nProvider>)
    fireEvent.click(await screen.findByRole('button', { name: 'Show details' }))
    expect(screen.getByText('EFFECT_COMPLETED_BY_REPLAY')).toBeInTheDocument()
    expect(screen.getAllByText('Completed').length).toBeGreaterThan(0)
  })

  it('highlights a failed delivery even if the agent finished its attempt', async () => {
    const item = interaction({
      interaction_type: 'delegation', task_type: 'handoff',
      queue: { state: 'completed', wait_reason: 'delivery', admission_pending: false },
      delivery: { status: 'handoff_result_failed', pending: true, acknowledged: false },
    })
    vi.spyOn(api, 'listInteractions').mockResolvedValue(page([item]))
    render(<I18nProvider><InteractionHistoryDrawer sessionId="one" sessionName="one" onClose={() => {}} /></I18nProvider>)
    expect(await screen.findByText('Delivery failed')).toBeVisible()
    expect(screen.queryByText('Completed')).toBeNull()
  })

  it('distinguishes an unknown provider outcome from the prior queue status', async () => {
    const item = interaction({
      current: false, interaction_type: 'effect', task_type: 'handoff',
      queue: { state: 'claimed', wait_reason: null, admission_pending: false },
      final_disposition: 'provider_runtime_exited_indeterminate',
    })
    vi.spyOn(api, 'listInteractions').mockImplementation(async args => page(args.mode === 'history' ? [item] : []))
    render(<I18nProvider><InteractionHistoryDrawer sessionId="one" sessionName="one" onClose={() => {}} /></I18nProvider>)
    fireEvent.click(await screen.findByRole('button', { name: 'View history' }))
    expect(await screen.findByText('Outcome unknown')).toBeVisible()
    expect(screen.getByRole('tab', { name: 'History' })).toHaveFocus()
  })

  it('renders operator-retired effects as unknown outcomes without a fabricated result', async () => {
    const retired = interaction({
      id: 'effect:00000000000000000042',
      interaction_type: 'effect',
      task_type: 'handoff',
      current: false,
      queue: {
        state: 'operator_retired_indeterminate',
        wait_reason: null,
        admission_pending: false,
      },
      workflow: {
        id: 7,
        turn_id: 11,
        status: 'cancelled',
        reason: 'operator retirement fixture',
        turn_state: 'cancelled',
        turn_kind: 'external_input',
        provider_outcome_code: null,
        provider_outcome_detail: null,
        effect_kind: 'handoff',
        effect_state: 'operator_retired_indeterminate',
        effect_outcome: null,
        effect_reason_code: null,
        turn_count: 0,
        superseded_turn_count: 0,
      },
      result: { id: null, status: null, summary: null, available: false },
      final_disposition: 'operator_retired_unknown_outcome',
    })
    vi.spyOn(api, 'listInteractions').mockImplementation(async params => (
      page(params.mode === 'history' ? [retired] : [])
    ))

    render(<I18nProvider><InteractionHistoryDrawer sessionId="session-1" sessionName="cao-session-1" initialMode="history" onClose={() => {}} /></I18nProvider>)

    expect(await screen.findByText('Outcome unknown · retired by operator')).toBeInTheDocument()
    expect(screen.getByText('No separate result was saved for this step')).toBeInTheDocument()
  })

  it('renders a bounded handoff timeout as a known History disposition', async () => {
    const timeout = interaction({
      id: 'workflow-turn:00000000000000000011',
      interaction_type: 'effect',
      task_type: 'await_handoff',
      current: false,
      queue: { state: 'sent', wait_reason: null, admission_pending: false },
      workflow: {
        id: 7,
        turn_id: 11,
        status: 'open',
        reason: null,
        turn_state: 'sent',
        turn_kind: 'assigned_result',
        provider_outcome_code: null,
        provider_outcome_detail: null,
        effect_kind: 'await_handoff',
        effect_state: 'wait_timeout',
        effect_outcome: null,
        effect_reason_code: null,
        turn_count: 0,
        superseded_turn_count: 0,
      },
      result: { id: null, status: null, summary: null, available: false },
      final_disposition: 'wait_slice_expired',
    })
    vi.spyOn(api, 'listInteractions').mockImplementation(async params => (
      page(params.mode === 'history' ? [timeout] : [])
    ))

    render(<I18nProvider><InteractionHistoryDrawer sessionId="session-1" sessionName="cao-session-1" initialMode="history" onClose={() => {}} /></I18nProvider>)

    expect(await screen.findByText('Wait slice expired')).toBeInTheDocument()
    expect(screen.getByText('Wait for handoff')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }))
    expect(screen.getByText('await_handoff · wait_timeout')).toBeInTheDocument()
    expect(screen.getAllByText('No separate result was saved for this step')).toHaveLength(1)
  })

  it('is a responsive modal drawer with trapped initial focus and Escape close', async () => {
    vi.spyOn(api, 'listInteractions').mockResolvedValue(page([]))
    const onClose = vi.fn()
    const { container } = render(<I18nProvider><InteractionHistoryDrawer sessionId="session-1" sessionName="cao-session-1" onClose={onClose} /></I18nProvider>)
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveClass('inset-0', 'sm:left-auto')
    await waitFor(() => {
      const closeButtons = screen.getAllByRole('button', { name: 'Close' })
      expect(closeButtons[closeButtons.length - 1]).toHaveFocus()
    })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
    expect(container.querySelector('[role="dialog"]')).toBeInTheDocument()
  })
})

describe('session queue indicator', () => {
  it('shows the canonical positive count and omits zero-count noise', async () => {
    vi.restoreAllMocks()
    useStore.setState({ sessions: [], activeSession: null, activeSessionDetail: null, terminalStatuses: {}, connected: true, snackbar: null })
    vi.spyOn(api, 'getUiOverview').mockResolvedValue({ sessions: 2, agents: 2, active: 2, waiting: 2, owner_gate: 0, cancelled: 0, completed: 0 })
    vi.spyOn(api, 'listSessionSummaries').mockResolvedValue({ items: [session('queued-session', 3), session('empty-session', 0)], total: 2, limit: 10, offset: 0, next_offset: null })

    render(<I18nProvider><DashboardHome onNavigate={() => {}} /></I18nProvider>)

    expect(await screen.findByTestId('session-queue-count-queued-session')).toHaveTextContent('Queued: 3')
    expect(screen.queryByTestId('session-queue-count-empty-session')).not.toBeInTheDocument()
    vi.spyOn(api, 'listInteractions').mockResolvedValue(page([]))
    const history = screen.getAllByRole('button', { name: 'Open work and interaction history' })
    expect(history).toHaveLength(2)
    fireEvent.click(history[0])
    expect(await screen.findByRole('tab', { name: 'History', selected: true })).toBeVisible()
  })
})
