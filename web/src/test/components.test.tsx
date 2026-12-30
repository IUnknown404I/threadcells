import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { StatusBadge, lifecycleBadgeStatus } from '../components/StatusBadge'
import { SessionStatusSummary } from '../components/SessionStatusSummary'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { ConfirmModal } from '../components/ConfirmModal'
import { resultLifecycleLabel, reviewAuthorityKey, OwnerMessageBody } from '../components/InboxPanel'
import { InboxPanel } from '../components/InboxPanel'
import { OutputViewer } from '../components/OutputViewer'
import { WorkflowRecoveryNotice } from '../components/WorkflowRecoveryNotice'
import { api, CaoApiError } from '../api'
import { APP_LOCALE_STORAGE_KEY, I18nProvider } from '../i18n'

describe('WorkflowRecoveryNotice', () => {
  it('explains automatic durable queue recovery without offering a resend', () => {
    render(<WorkflowRecoveryNotice
      agent={{
        id: 'queued-owner',
        activity: 'processing',
        execution_state: 'processing',
        lifecycle: 'running',
        workflow_state: 'result_ready',
        workflow_status: 'open',
        queued_task_count: 2,
      } as never}
      capability={{
        terminal_id: 'queued-owner',
        eligible: false,
        reason_code: 'RECOVERY_HEALTHY_RUNTIME_ACTIVE',
      }}
    />)

    expect(screen.getByRole('status')).toHaveTextContent(
      'Agent: Processing · Workflow: Open · Queued tasks: 2',
    )
    expect(screen.getByText(/resuming this durable work automatically/i)).toBeInTheDocument()
    expect(screen.getByText(/manual takeover is unavailable/i)).toBeInTheDocument()
  })

  it('stays hidden without an open durable Composer queue', () => {
    const { container } = render(<WorkflowRecoveryNotice
      agent={{
        id: 'ready-owner',
        activity: 'ready',
        execution_state: 'ready',
        lifecycle: 'running',
        workflow_state: 'active',
        workflow_status: 'open',
        queued_task_count: 0,
      } as never}
    />)
    expect(container).toBeEmptyDOMElement()
  })

  it('explains reconnect continuation without overclaiming runtime readiness', () => {
    render(<WorkflowRecoveryNotice
      agent={{
        id: 'reconnect-owner',
        activity: 'idle',
        execution_state: 'ready',
        lifecycle: 'running',
        workflow_state: 'active',
        workflow_status: 'open',
        queued_task_count: 0,
        workflow_recovery_pending: true,
      } as never}
    />)

    expect(screen.getByRole('status')).toHaveTextContent(
      'Interrupted workflow recovery is pending',
    )
    expect(screen.getByRole('status')).toHaveTextContent(/restoring the provider/i)
    expect(screen.getByRole('status')).not.toHaveTextContent(/provider is ready/i)
    expect(screen.getByRole('status')).toHaveTextContent(/No resend is needed/i)
  })

  it('asks for owner-authorized recovery when takeover is available', () => {
    render(<WorkflowRecoveryNotice
      agent={{
        id: 'owner-recovery',
        activity: 'ready',
        execution_state: 'ready',
        lifecycle: 'running',
        workflow_state: 'active',
        workflow_status: 'open',
        queued_task_count: 1,
      } as never}
      capability={{
        terminal_id: 'owner-recovery',
        eligible: true,
        reason_code: null,
      }}
    />)

    expect(screen.getByRole('status')).toHaveTextContent(/cannot advance automatically/i)
    expect(screen.getByRole('status')).toHaveTextContent(/owner-authorized recovery action/i)
    expect(screen.queryByText(/resuming this durable work automatically/i)).not.toBeInTheDocument()
  })
})

describe('StatusBadge', () => {
  it('renders idle status', () => {
    render(<StatusBadge status="idle" />)
    expect(screen.getByText('Idle')).toBeInTheDocument()
  })

  it('renders processing status', () => {
    render(<StatusBadge status="processing" />)
    expect(screen.getByText('Processing')).toBeInTheDocument()
  })

  it('does not project provider completion as durable workflow completion', () => {
    render(<StatusBadge status="completed" />)
    expect(screen.getByText('Provider Ready')).toBeInTheDocument()
  })

  it('renders error status', () => {
    render(<StatusBadge status="error" />)
    expect(screen.getByText('Error')).toBeInTheDocument()
  })

  it('renders waiting_user_answer status', () => {
    render(<StatusBadge status="waiting_user_answer" />)
    expect(screen.getByText('Awaiting Input')).toBeInTheDocument()
  })

  it('renders null status as unknown', () => {
    render(<StatusBadge status={null} />)
    expect(screen.getByText('Unknown')).toBeInTheDocument()
  })

  it.each([
    ['owner_gate', 'Needs owner decision'],
    ['waiting', 'Waiting / Recoverable'],
    ['recoverable', 'Waiting / Recoverable'],
    ['result_ready', 'Result ready'],
    ['completed', 'Completed'],
    ['incomplete', 'Incomplete'],
    ['failed', 'Failed'],
    ['cancelled', 'Cancelled'],
  ])('uses durable workflow state %s over provider ready', (workflowState, label) => {
    render(<StatusBadge status="completed" workflowState={workflowState} />)
    expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('keeps provider state as a secondary diagnostic when workflow state is primary', () => {
    render(<StatusBadge status="WORKFLOW_OWNER_GATE::Ready" />)
    expect(screen.getByText('Needs owner decision')).toBeInTheDocument()
    expect(screen.getByText('Ready')).toBeInTheDocument()
  })

  it('distinguishes durable provider-slot queueing from active processing', () => {
    render(
      <StatusBadge
        status={lifecycleBadgeStatus(
          'open',
          'completed',
          'running',
          'queued_provider_execution',
        )}
      />
    )
    expect(screen.getByText('Queued · Waiting for provider slot')).toBeInTheDocument()
    expect(screen.getByText('Open')).toBeInTheDocument()
  })

  it.each([
    ['waiting_child_retirement', 'Queued · Waiting for child retirement'],
    ['waiting_resource_recovery', 'Queued · Waiting for resource recovery'],
    ['waiting_runtime_recovery', 'Queued · Waiting for runtime recovery'],
    ['waiting_workflow_continuation', 'Queued · Waiting for workflow continuation'],
  ])('renders the exact durable wait mapping %s', (executionState, label) => {
    render(
      <StatusBadge
        status={lifecycleBadgeStatus('open', 'completed', 'running', executionState)}
      />
    )
    expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('keeps owner-gate badges categorical and leaves the durable reason to detail surfaces', () => {
    const reason = `Owner approval is required. ${'This intentionally long durable explanation belongs outside every status badge. '.repeat(12)}`
    const { container } = render(
      <div>
        <StatusBadge status="WORKFLOW_OWNER_GATE::Ready" />
        <p>{reason}</p>
      </div>
    )
    const badge = container.querySelector('[data-status-badge]')
    expect(badge).toHaveTextContent('ReadyWorkflow ·Needs owner decision')
    expect(badge).not.toHaveTextContent(reason)
    expect(badge).not.toHaveAttribute('title')
    expect(badge).not.toHaveAttribute('aria-label')
    expect(screen.getByText((_, element) => element?.tagName === 'P' && element.textContent === reason)).toBeInTheDocument()
  })

  it('uses physical execution state for Processing while keeping workflow Active secondary', () => {
    render(
      <StatusBadge
        status={lifecycleBadgeStatus('open', 'completed', 'running', 'processing')}
      />
    )
    expect(screen.getByText('Processing')).toBeInTheDocument()
    expect(screen.queryByText('Ready')).not.toBeInTheDocument()
  })

  it('keeps provider Ready primary while a workflow result is independently ready', () => {
    render(
      <StatusBadge
        status={lifecycleBadgeStatus('result_ready', 'processing', 'running', 'ready')}
      />
    )
    expect(screen.getByText('Ready')).toBeInTheDocument()
    expect(screen.getByText('Result ready')).toBeInTheDocument()
    expect(screen.queryByText('Processing')).not.toBeInTheDocument()
  })

  it.each([
    ['exited', 'Exited'],
    ['recovery_fenced', 'Replaced during recovery'],
  ])('keeps known terminal lifecycle %s when no workflow was tracked', (lifecycle, label) => {
    render(
      <StatusBadge
        status={lifecycleBadgeStatus(null, null, lifecycle)}
      />
    )
    expect(screen.getByText(label)).toBeInTheDocument()
    expect(screen.queryByText('Unknown')).not.toBeInTheDocument()
  })

  it('renders the canonical underscored recovery lifecycle without degrading to Unknown', () => {
    render(<StatusBadge status="recovery_fenced" />)
    expect(screen.getByText('Replaced during recovery')).toBeInTheDocument()
    expect(screen.queryByText('Unknown')).not.toBeInTheDocument()
  })

  it('renders the natural Russian terminal recovery wording', () => {
    localStorage.setItem(APP_LOCALE_STORAGE_KEY, 'ru')
    const view = render(<I18nProvider><StatusBadge status="recovery_fenced" /></I18nProvider>)
    expect(screen.getByText('Заменён при восстановлении')).toBeInTheDocument()
    view.unmount()
    localStorage.removeItem(APP_LOCALE_STORAGE_KEY)
  })

  it.each([
    [{ status: 'completed', lifecycle: 'running', workflow_state: 'open' }, 'Ready', 'Open'],
    [{ status: 'processing', lifecycle: 'running', workflow_state: 'open' }, 'Processing', 'Open'],
    [{ status: 'completed', lifecycle: 'running', workflow_state: 'owner_gate' }, 'Ready', 'Needs owner decision'],
    [{ status: 'processing', lifecycle: 'running', workflow_state: 'owner_gate' }, 'Processing', 'Needs owner decision'],
    [{ status: 'completed', lifecycle: 'exited', workflow_state: 'completed' }, 'Exited', 'Completed'],
  ])('projects actual provider and workflow states independently', (terminal, primary, workflow) => {
    render(<StatusBadge status={lifecycleBadgeStatus(terminal.workflow_state, terminal.status, terminal.lifecycle)} />)
    expect(screen.getByText(primary)).toBeInTheDocument()
    expect(screen.getByText(workflow)).toBeInTheDocument()
  })

  it.each([
    [{ status: 'completed', lifecycle: 'running', workflow_state: 'waiting' }, 'Waiting / Recoverable'],
    [{ status: 'completed', lifecycle: 'running', workflow_state: 'recoverable' }, 'Waiting / Recoverable'],
    [{ status: 'completed', lifecycle: 'running', workflow_state: 'result_ready' }, 'Result ready'],
    [{ status: 'completed', lifecycle: 'running', workflow_state: 'owner_gate' }, 'Needs owner decision'],
    [{ status: 'completed', lifecycle: 'running', workflow_state: 'completed' }, 'Completed'],
    [{ status: 'completed', lifecycle: 'running', workflow_state: 'incomplete' }, 'Incomplete'],
    [{ status: 'completed', lifecycle: 'running', workflow_state: 'failed' }, 'Failed'],
    [{ status: 'completed', lifecycle: 'running', workflow_state: 'cancelled' }, 'Cancelled'],
  ])('renders canonical API workflow state over Provider Ready', (terminal, label) => {
    render(
      <StatusBadge
        status={lifecycleBadgeStatus(terminal.workflow_state, terminal.status, terminal.lifecycle)}
      />
    )
    expect(screen.getByText(label)).toBeInTheDocument()
    expect(screen.getByText('Ready')).toBeInTheDocument()
  })
})

describe('SessionStatusSummary recovery lifecycle', () => {
  const recoveryAgent = {
    id: 'recovery-agent',
    activity: 'recovery_fenced',
    execution_state: 'recovery_fenced',
    lifecycle: 'recovery_fenced',
    workflow_state: null,
    workflow_reason: null,
  }

  const summary = (activityCounts: Record<string, number>, workflowCounts: Record<string, number> = { untracked: 1 }) => ({
    id: 'recovery-session',
    name: 'cao-recovery-session',
    status: 'history',
    created_at: null,
    agent_count: Object.values(activityCounts).reduce((total, count) => total + count, 0),
    active_agent_count: 0,
    activity_counts: activityCounts,
    workflow_counts: workflowCounts,
    project_name: null,
    last_active: null,
    first_agent: recoveryAgent,
    last_agent: recoveryAgent,
  })

  it('keeps a recovery-only session aggregate known while leaving its workflow untracked', () => {
    render(<SessionStatusSummary session={summary({ recovery_fenced: 1 }) as never} />)
    const total = screen.getByTestId('session-status-total-recovery-session')
    expect(within(total).getByText('Replaced during recovery')).toBeInTheDocument()
    expect(within(total).getByText('Untracked')).toBeInTheDocument()
    expect(within(total).queryByText('Unknown')).not.toBeInTheDocument()
  })

  it('uses the grammatically distinct Russian terminal and session labels', () => {
    localStorage.setItem(APP_LOCALE_STORAGE_KEY, 'ru')
    const view = render(
      <I18nProvider><SessionStatusSummary session={summary({ recovery_fenced: 1 }) as never} /></I18nProvider>,
    )
    expect(within(screen.getByTestId('session-status-first-recovery-session')).getByText('Заменён при восстановлении')).toBeInTheDocument()
    expect(within(screen.getByTestId('session-status-total-recovery-session')).getByText('Заменена при восстановлении')).toBeInTheDocument()
    view.unmount()
    localStorage.removeItem(APP_LOCALE_STORAGE_KEY)
  })

  it('orders mixed known historical states deterministically and preserves exited-only state', () => {
    const mixed = summary({ exited: 1, recovery_fenced: 1 }, { untracked: 2 })
    const view = render(<SessionStatusSummary session={mixed as never} />)
    const badges = screen.getByTestId('session-status-badges-recovery-session')
    const activityLabels = Array.from(
      badges.querySelectorAll<HTMLElement>('[data-testid^="session-status-agent-"]'),
    ).map(node => node.textContent)
    expect(activityLabels).toEqual(['Replaced during recovery', 'Exited'])
    expect(within(badges).getByText('Untracked')).toBeInTheDocument()
    view.unmount()

    render(<SessionStatusSummary session={summary({ exited: 1 }) as never} />)
    expect(within(screen.getByTestId('session-status-total-recovery-session')).getByText('Exited')).toBeInTheDocument()
  })

  it('reserves Unknown for an unrecognized aggregate state', () => {
    render(<SessionStatusSummary session={summary({ inventory_uncertain: 1 }) as never} />)
    expect(within(screen.getByTestId('session-status-total-recovery-session')).getByText('Unknown')).toBeInTheDocument()
  })
})

describe('result lifecycle labels', () => {
  it('humanizes durable result and delivery state', () => {
    expect(resultLifecycleLabel('awaiting', 'handoff_awaiting_result')).toBe('Waiting for result')
    expect(resultLifecycleLabel('complete', 'result_delivered')).toBe('Delivered')
    expect(resultLifecycleLabel('complete', 'result_acknowledged')).toBe('Incorporated / Acknowledged')
    expect(resultLifecycleLabel('complete', 'result_queued')).toBe('Result ready')
    expect(resultLifecycleLabel('complete', 'handoff_result_failed')).toBe('Delivery failed')
    expect(resultLifecycleLabel('incomplete', 'handoff_result_failed')).toBe('Incomplete')
    expect(resultLifecycleLabel('cancelled', 'handoff_result_failed')).toBe('Cancelled')
  })

  it('distinguishes current, historical, and unbound review authority', () => {
    const result = (authority_state: 'current' | 'historical' | 'stale_revision' | 'legacy_unscoped') => ({
      review: { authority_state },
    })
    expect(reviewAuthorityKey(result('current') as never)).toBe('inbox.reviewCurrent')
    expect(reviewAuthorityKey(result('historical') as never)).toBe('inbox.reviewHistorical')
    expect(reviewAuthorityKey(result('stale_revision') as never)).toBe('inbox.reviewStaleRevision')
    expect(reviewAuthorityKey(result('legacy_unscoped') as never)).toBe('inbox.reviewUnbound')
    expect(reviewAuthorityKey({} as never)).toBeNull()
  })
})

describe('OwnerMessageBody', () => {
  it('keeps short and multiline Unicode messages complete', () => {
    render(<OwnerMessageBody message={'Привет\n\nмир 🌍'} />)
    expect(screen.getAllByText((_, element) => element?.textContent === 'Привет\n\nмир 🌍').some(element => element.tagName === 'P')).toBe(true)
    expect(screen.queryByText('Show more…')).not.toBeInTheDocument()
  })

  it('expands long messages independently and restores their previews', () => {
    const first = `Первый ${'я'.repeat(1030)}`
    const second = `Второй ${'ю'.repeat(1030)}`
    render(<><OwnerMessageBody message={first} /><OwnerMessageBody message={second} /></>)
    expect(screen.getAllByText('Show more…')).toHaveLength(2)
    fireEvent.click(screen.getAllByText('Show more…')[0])
    expect(screen.getByText(first)).toBeInTheDocument()
    expect(screen.getByText('Show less')).toBeInTheDocument()
    expect(screen.getAllByText('Show more…')).toHaveLength(1)
    fireEvent.click(screen.getByText('Show less'))
    expect(screen.getAllByText('Show more…')).toHaveLength(2)
  })
})

describe('ErrorBoundary', () => {
  // Suppress console.error for intentional error throws
  const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

  afterAll(() => consoleSpy.mockRestore())

  function ThrowingComponent(): JSX.Element {
    throw new Error('Test error')
  }

  it('catches errors and shows fallback', () => {
    render(
      <ErrorBoundary>
        <ThrowingComponent />
      </ErrorBoundary>
    )
    expect(screen.getByText(/something went wrong/i)).toBeInTheDocument()
  })

  it('renders children when no error', () => {
    render(
      <ErrorBoundary>
        <div>Hello</div>
      </ErrorBoundary>
    )
    expect(screen.getByText('Hello')).toBeInTheDocument()
  })
})

describe('ConfirmModal', () => {
  it('renders when open', () => {
    render(
      <ConfirmModal
        open={true}
        title="Delete Item"
        message="Are you sure?"
        details={[]}
        confirmLabel="Delete"
        variant="danger"
        loading={false}
        onConfirm={() => {}}
        onCancel={() => {}}
      />
    )
    expect(screen.getByText('Delete Item')).toBeInTheDocument()
    expect(screen.getByText('Are you sure?')).toBeInTheDocument()
    expect(screen.getByText('Delete')).toBeInTheDocument()
    expect(screen.getByText('Cancel')).toBeInTheDocument()
  })

  it('does not render when closed', () => {
    render(
      <ConfirmModal
        open={false}
        title="Delete Item"
        message="Are you sure?"
        details={[]}
        confirmLabel="Delete"
        variant="danger"
        loading={false}
        onConfirm={() => {}}
        onCancel={() => {}}
      />
    )
    expect(screen.queryByText('Delete Item')).not.toBeInTheDocument()
  })

  it('shows details when provided', () => {
    render(
      <ConfirmModal
        open={true}
        title="Confirm"
        message="Check details"
        details={[{ label: 'Name', value: 'test-flow' }, { label: 'Schedule', value: '0 9 * * *' }]}
        confirmLabel="OK"
        variant="danger"
        loading={false}
        onConfirm={() => {}}
        onCancel={() => {}}
      />
    )
    expect(screen.getByText('Name')).toBeInTheDocument()
    expect(screen.getByText('test-flow')).toBeInTheDocument()
    expect(screen.getByText('Schedule')).toBeInTheDocument()
  })

  it('shows loading state', () => {
    render(
      <ConfirmModal
        open={true}
        title="Deleting"
        message="Please wait"
        details={[]}
        confirmLabel="Delete"
        variant="danger"
        loading={true}
        onConfirm={() => {}}
        onCancel={() => {}}
      />
    )
    const button = screen.getByText('Working…').closest('button')
    expect(button).toBeDisabled()
  })
})

describe('OutputViewer fullscreen', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(api, 'getTerminalOutput').mockResolvedValue({
      output: `${'long output\n'.repeat(80)}https://example.invalid/${'a'.repeat(320)}\n/very/long/${'path-segment/'.repeat(60)}`,
    } as never)
  })

  it('uses the shared body-centered modal loading state', () => {
    vi.mocked(api.getTerminalOutput).mockReturnValue(new Promise(() => {}))
    render(<OutputViewer terminalId="terminal-loading" onClose={() => {}} />)

    const loader = screen.getByRole('status')
    expect(loader).toHaveTextContent('Loading terminal output')
    expect(loader).toHaveClass('w-full', 'flex-1', 'self-stretch', 'items-center', 'justify-center', 'min-h-48')
    expect(loader.closest('[role="dialog"]')).toHaveAccessibleName('Terminal output')
  })

  it('shows a retry, reports clipboard failures and omits missing byte ranges', async () => {
    vi.mocked(api.getTerminalOutput)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ output: 'available again', mode: 'full' })
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    })
    try {
      render(<OutputViewer terminalId="test" onClose={() => {}} />)
      fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
      await screen.findByText('available again')
      fireEvent.click(screen.getByRole('button', { name: 'Full Output' }))
      await screen.findByText('available again')
      expect(screen.queryByTestId('terminal-output-range')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Copy loaded text' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('copy it manually')
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original)
      else Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('expands without refetching and Escape exits fullscreen before closing', async () => {
    const onClose = vi.fn()
    render(<OutputViewer terminalId="terminal-with-a-long-id" onClose={onClose} />)

    await waitFor(() => expect(api.getTerminalOutput).toHaveBeenCalledWith(
      'terminal-with-a-long-id',
      'last',
      undefined,
      expect.any(AbortSignal),
    ))
    fireEvent.click(screen.getByRole('button', { name: 'Fullscreen' }))
    expect(screen.getByRole('button', { name: 'Exit fullscreen' })).toBeInTheDocument()
    expect(api.getTerminalOutput).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByRole('button', { name: 'Fullscreen' })).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('wraps long output without horizontal scrolling while toggling fullscreen', async () => {
    render(<OutputViewer terminalId="terminal-1" onClose={() => {}} />)
    await screen.findByText(/long output/)

    const output = screen.getByTestId('terminal-output-surface')
    expect(output).toHaveClass(
      'w-full',
      'max-w-full',
      'min-w-0',
      'whitespace-pre-wrap',
      'overflow-x-hidden',
      'overflow-y-auto',
      '[overflow-wrap:anywhere]',
      '[word-break:break-word]',
    )
    expect(output).not.toHaveClass('whitespace-pre', 'overflow-auto', 'max-w-none')

    fireEvent.click(screen.getByRole('button', { name: 'Fullscreen' }))
    expect(screen.getByText(/long output/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Exit fullscreen' }))
    expect(screen.getByText(/long output/)).toBeInTheDocument()
  })

  it('shows a truthful cleaned-output state for retained history', async () => {
    vi.mocked(api.getTerminalOutput).mockResolvedValueOnce({
      output: '',
      mode: 'last',
      availability: 'unavailable',
      reason_code: 'DURABLE_OUTPUT_UNAVAILABLE',
    })

    render(<OutputViewer terminalId="terminal-cleaned" onClose={() => {}} />)

    expect(await screen.findByText('Output unavailable')).toBeInTheDocument()
    expect(screen.getByText(/durable log may have been cleaned by Housekeeping/)).toBeInTheDocument()
    expect(screen.queryByText('No output available')).not.toBeInTheDocument()
  })

  it('loads older chunks through cursors in exact display order', async () => {
    vi.mocked(api.getTerminalOutput)
      .mockResolvedValueOnce({ output: 'latest response', mode: 'last' })
      .mockResolvedValueOnce({
        output: 'newest\n',
        mode: 'full',
        cursor: 'cursor-1',
        has_older: true,
        range_start: 100,
        range_end: 200,
        snapshot_size: 200,
      })
      .mockResolvedValueOnce({
        output: 'older\n',
        mode: 'full',
        cursor: null,
        has_older: false,
        range_start: 0,
        range_end: 100,
        snapshot_size: 200,
      })
    render(<OutputViewer terminalId="terminal-1" onClose={() => {}} />)
    await screen.findByText('latest response')

    fireEvent.click(screen.getByRole('button', { name: 'Full Output' }))
    await screen.findByText('newest')
    fireEvent.click(screen.getByRole('button', { name: 'Load older output' }))

    await waitFor(() => expect(screen.getByTestId('terminal-output-surface')).toHaveTextContent('older newest'))
    expect(api.getTerminalOutput).toHaveBeenLastCalledWith(
      'terminal-1',
      'full',
      'cursor-1',
      expect.any(AbortSignal),
    )
    expect(screen.getByTestId('terminal-output-range')).toHaveTextContent('Loaded 0 B–200 B of 200 B')
  })

  it('keeps a bounded chunk window while browsing arbitrarily older output', async () => {
    let fullPage = 0
    vi.mocked(api.getTerminalOutput).mockImplementation(async (_id, mode, cursor) => {
      if (mode === 'last') return { output: 'latest response', mode: 'last' }
      const page = cursor ? fullPage + 1 : 0
      fullPage = page
      return {
        output: `page-${page}\n`,
        mode: 'full',
        cursor: page < 9 ? `cursor-${page + 1}` : null,
        has_older: page < 9,
        range_start: 900 - page * 100,
        range_end: 1000 - page * 100,
        snapshot_size: 1000,
      }
    })
    render(<OutputViewer terminalId="terminal-1" onClose={() => {}} />)
    await screen.findByText('latest response')
    fireEvent.click(screen.getByRole('button', { name: 'Full Output' }))
    await screen.findByText('page-0')

    const surface = screen.getByTestId('terminal-output-surface')
    Object.defineProperty(surface, 'scrollHeight', { configurable: true, value: 1600 })
    Object.defineProperty(surface, 'clientHeight', { configurable: true, value: 200 })
    for (let page = 1; page <= 8; page += 1) {
      surface.scrollTop = 560
      fireEvent.scroll(surface)
      fireEvent.click(screen.getByRole('button', { name: 'Load older output' }))
      await screen.findByText(`page-${page}`, { exact: false })
      // Page nine displaces the latest chunk. The old anchor can no longer
      // be inferred from the unchanged total height.
      expect(surface.scrollTop).toBe(page === 8 ? 0 : 560)
    }

    expect(screen.getByTestId('terminal-output-surface')).not.toHaveTextContent('page-0')
    expect(screen.getByRole('button', { name: 'Return to latest' })).toBeInTheDocument()
  })

  it('refreshes full output from the newest snapshot', async () => {
    vi.mocked(api.getTerminalOutput)
      .mockResolvedValueOnce({ output: 'latest response', mode: 'last' })
      .mockResolvedValueOnce({ output: 'snapshot one', mode: 'full', cursor: null, has_older: false })
      .mockResolvedValueOnce({ output: 'snapshot two', mode: 'full', cursor: null, has_older: false })
    render(<OutputViewer terminalId="terminal-1" onClose={() => {}} />)
    await screen.findByText('latest response')
    fireEvent.click(screen.getByRole('button', { name: 'Full Output' }))
    await screen.findByText('snapshot one')

    fireEvent.click(screen.getByRole('button', { name: 'Refresh output' }))

    await screen.findByText('snapshot two')
    expect(api.getTerminalOutput).toHaveBeenLastCalledWith(
      'terminal-1',
      'full',
      undefined,
      expect.any(AbortSignal),
    )
  })

  it('opens and explicitly refreshes at the newest rendered content', async () => {
    const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight')
    const client = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => 900 })
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 200 })
    vi.mocked(api.getTerminalOutput)
      .mockResolvedValueOnce({ output: 'latest one', mode: 'last' })
      .mockResolvedValueOnce({ output: 'latest two', mode: 'last' })
    try {
      render(<OutputViewer terminalId="terminal-bottom" onClose={() => {}} />)
      const initial = await screen.findByTestId('terminal-output-surface')
      await waitFor(() => expect(initial.scrollTop).toBe(900))

      initial.scrollTop = 120
      fireEvent.click(screen.getByRole('button', { name: 'Refresh output' }))
      await screen.findByText('latest two')
      const refreshed = screen.getByTestId('terminal-output-surface')
      await waitFor(() => expect(refreshed.scrollTop).toBe(900))
    } finally {
      if (height) Object.defineProperty(HTMLElement.prototype, 'scrollHeight', height)
      else delete (HTMLElement.prototype as any).scrollHeight
      if (client) Object.defineProperty(HTMLElement.prototype, 'clientHeight', client)
      else delete (HTMLElement.prototype as any).clientHeight
    }
  })

  it('keeps Last and Full isolated when delayed responses settle out of order', async () => {
    const pending: Array<{
      mode: 'last' | 'full'
      resolve: (value: any) => void
    }> = []
    vi.mocked(api.getTerminalOutput).mockImplementation((_id, mode) => new Promise(resolve => {
      if (mode !== 'last' && mode !== 'full') throw new Error('mode is required')
      pending.push({ mode, resolve })
    }))
    render(<OutputViewer terminalId="terminal-race" onClose={() => {}} />)
    await waitFor(() => expect(pending).toHaveLength(1))

    pending[0].resolve({ output: 'initial last', mode: 'last' })
    await screen.findByText('initial last')
    fireEvent.click(screen.getByRole('button', { name: 'Full Output' }))
    await waitFor(() => expect(pending).toHaveLength(2))
    fireEvent.click(screen.getByRole('button', { name: /Last Response/i }))
    await waitFor(() => expect(pending).toHaveLength(3))

    pending[1].resolve({ output: 'stale gigantic full buffer', mode: 'full' })
    pending[2].resolve({ output: 'current last response', mode: 'last' })

    expect(await screen.findByText('current last response')).toBeInTheDocument()
    expect(screen.queryByText('stale gigantic full buffer')).not.toBeInTheDocument()
    expect(screen.getByTestId('terminal-output-surface')).toHaveAttribute('data-output-mode', 'last')
  })

  it('scrolls explicit loads to newest but preserves an upward inspection position', async () => {
    let resolveOlder: ((value: any) => void) | undefined
    vi.mocked(api.getTerminalOutput)
      .mockResolvedValueOnce({ output: 'latest response', mode: 'last' })
      .mockResolvedValueOnce({
        output: 'newest page', mode: 'full', cursor: 'older', has_older: true,
        range_start: 100, range_end: 200, snapshot_size: 200,
      })
      .mockImplementationOnce(() => new Promise(resolve => { resolveOlder = resolve }))
    render(<OutputViewer terminalId="terminal-scroll" onClose={() => {}} />)
    const initial = await screen.findByTestId('terminal-output-surface')
    Object.defineProperty(initial, 'scrollHeight', { configurable: true, get: () => 600 })
    Object.defineProperty(initial, 'clientHeight', { configurable: true, get: () => 200 })

    fireEvent.click(screen.getByRole('button', { name: 'Full Output' }))
    const surface = await screen.findByTestId('terminal-output-surface')
    let height = 1000
    Object.defineProperty(surface, 'scrollHeight', { configurable: true, get: () => height })
    Object.defineProperty(surface, 'clientHeight', { configurable: true, get: () => 200 })
    surface.scrollTop = 300
    fireEvent.scroll(surface)
    fireEvent.click(screen.getByRole('button', { name: 'Load older output' }))
    await waitFor(() => expect(resolveOlder).toBeDefined())
    height = 1400
    resolveOlder?.({
      output: 'older page\n', mode: 'full', cursor: null, has_older: false,
      range_start: 0, range_end: 100, snapshot_size: 200,
    })

    await waitFor(() => expect(surface).toHaveTextContent('older page newest page'))
    expect(surface.scrollTop).toBe(700)
  })

  it('aborts an in-flight output request before closing', async () => {
    const onClose = vi.fn()
    let requestSignal: AbortSignal | undefined
    vi.mocked(api.getTerminalOutput).mockImplementation((_id, _mode, _cursor, signal) => {
      requestSignal = signal
      return new Promise(() => {})
    })
    render(<OutputViewer terminalId="terminal-1" onClose={onClose} />)
    await waitFor(() => expect(requestSignal).toBeDefined())

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(requestSignal?.aborted).toBe(true)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('InboxPanel composer and fullscreen', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(api, 'getInboxMessages').mockResolvedValue([])
    vi.spyOn(api, 'listDelegationResults').mockResolvedValue([])
  })

  it('uses the same body-centered loading state without moving its header or composer', () => {
    vi.mocked(api.getInboxMessages).mockReturnValue(new Promise(() => {}))
    vi.mocked(api.listDelegationResults).mockReturnValue(new Promise(() => {}))
    render(<InboxPanel terminalId="terminal-loading" onClose={() => {}} />)

    const loader = screen.getByRole('status')
    expect(loader).toHaveTextContent('Loading inbox messages')
    expect(loader).toHaveClass('w-full', 'flex-1', 'self-stretch', 'items-center', 'justify-center', 'min-h-48')
    expect(screen.getByText('Agent Inbox')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Inbox draft' })).toBeInTheDocument()
  })

  it('keeps a multiline draft while entering fullscreen and exits fullscreen before closing', async () => {
    const onClose = vi.fn()
    render(<InboxPanel terminalId="terminal-1" onClose={onClose} />)

    const draft = await screen.findByRole('textbox', { name: 'Inbox draft' })
    fireEvent.change(draft, { target: { value: 'first line\nsecond line' } })
    fireEvent.click(screen.getByRole('button', { name: 'Fullscreen' }))
    expect(screen.getByRole('button', { name: 'Exit fullscreen' })).toBeInTheDocument()
    expect(draft).toHaveValue('first line\nsecond line')

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByRole('button', { name: 'Fullscreen' })).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Keep writing' })).toHaveFocus()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(draft).toHaveValue('first line\nsecond line')
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('keeps an open result in sync and does not mislabel a delivered notice as superseded', async () => {
    const result = {
      id: 'review', status: 'complete', delivery_status: 'result_delivered',
      document: { body_markdown: 'Checked the sample' },
    }
    vi.mocked(api.getInboxMessages).mockResolvedValue([{
      id: '1', sender_id: 'worker', receiver_id: 'owner', status: 'delivered',
      result_id: result.id, message: '', superseded_at: '2026-01-12T09:00:00Z',
    }] as never)
    vi.mocked(api.listDelegationResults).mockResolvedValue([result] as never)
    vi.useFakeTimers()
    try {
      await act(async () => { render(<InboxPanel terminalId="owner" onClose={() => {}} />) })
      const copy = screen.getByRole('button', { name: 'Copy result as JSON · Delivered · review' })
      expect(within(copy).getByText('JSON')).toBeVisible()
      const messages = within(screen.getByTestId('inbox-message-list'))
      expect(messages.getByText('Delivered')).toBeInTheDocument()
      expect(messages.queryByText('Superseded')).toBeNull()
      fireEvent.click(messages.getByRole('button', { name: 'View result review' }))
      expect(messages.getByText('Checked the sample')).toBeInTheDocument()
      vi.mocked(api.listDelegationResults).mockResolvedValue([{ ...result, delivery_status: 'result_acknowledged' }] as never)
      await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
      expect(messages.getByText(/Incorporated \/ Acknowledged/)).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('sends the intact multiline draft only through the Inbox JSON API', async () => {
    const send = vi.spyOn(api, 'sendInboxMessage').mockResolvedValue({ success: true })
    render(<InboxPanel terminalId="terminal-1" onClose={() => {}} />)

    const draft = await screen.findByRole('textbox', { name: 'Inbox draft' })
    fireEvent.change(draft, { target: { value: 'first line\nsecond line — ✓' } })
    fireEvent.keyDown(draft, { key: 'Enter', ctrlKey: true })

    await waitFor(() => expect(send).toHaveBeenCalledWith('terminal-1', 'ui', 'first line\nsecond line — ✓'))
  })

  it('preserves edits during a pending send and clears the draft when changing recipients', async () => {
    let complete!: (value: { success: boolean }) => void
    const send = vi.spyOn(api, 'sendInboxMessage').mockReturnValue(new Promise(resolve => { complete = resolve }))
    const view = render(<InboxPanel terminalId="first" onClose={() => {}} />)
    const draft = await screen.findByRole('textbox', { name: 'Inbox draft' })
    fireEvent.change(draft, { target: { value: 'First task' } })
    fireEvent.keyDown(draft, { key: 'Enter', ctrlKey: true })
    fireEvent.keyDown(draft, { key: 'Enter', ctrlKey: true })
    expect(send).toHaveBeenCalledTimes(1)
    fireEvent.change(draft, { target: { value: 'Second task' } })
    complete({ success: true })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled())
    expect(draft).toHaveValue('Second task')
    view.rerender(<InboxPanel terminalId="second" onClose={() => {}} />)
    expect(screen.getByRole('textbox', { name: 'Inbox draft' })).toHaveValue('')
  })

  it('clears cached messages when the recipient becomes unavailable', async () => {
    vi.useFakeTimers()
    try {
      vi.mocked(api.getInboxMessages).mockResolvedValueOnce([{
        id: '42', sender_id: 'ui', receiver_id: 'peer', status: 'pending', message: 'Review the import', created_at: null,
      }]).mockRejectedValueOnce(new CaoApiError('Gone', 'Terminal deleted', 410))
      render(<InboxPanel terminalId="peer" onClose={() => {}} />)
      await act(async () => {})
      expect(screen.getByText('Review the import')).toBeVisible()
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })
      expect(screen.queryByText('Review the import')).toBeNull()
      expect(screen.getByRole('alert')).toBeVisible()
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps messages readable when loading linked results fails', async () => {
    vi.mocked(api.listDelegationResults).mockRejectedValue(new Error('offline'))
    vi.mocked(api.getInboxMessages).mockResolvedValue([{
      id: '42', sender_id: 'ui', receiver_id: 'peer', status: 'pending', message: 'Review the import', created_at: null,
    }])
    render(<InboxPanel terminalId="peer" onClose={() => {}} />)
    await screen.findByText('Review the import')
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load task results')
    expect(screen.getByText('You')).toBeInTheDocument()
  })

  it('distinguishes a reconciled valid result from a superseded callback transport', async () => {
    vi.mocked(api.getInboxMessages).mockResolvedValueOnce([
      {
        id: '41',
        sender_id: 'reviewer-a',
        receiver_id: 'terminal-1',
        message: 'durable result remains valid',
        status: 'delivered',
        result_id: 'result-valid',
        kind: 'delegation_result_notice',
        callback_reconciled_at: '2026-09-03T12:00:00Z',
        callback_reconciled_from_turn_id: 3252,
        created_at: '2026-09-03T11:59:00Z',
      },
      {
        id: '42',
        sender_id: 'reviewer-old',
        receiver_id: 'terminal-1',
        message: 'historical transport only',
        status: 'superseded',
        result_id: 'result-historical',
        kind: 'delegation_result_notice',
        created_at: '2026-09-03T11:58:00Z',
      },
    ])

    render(<InboxPanel terminalId="terminal-1" onClose={() => {}} />)

    expect(await screen.findByText('Stale callback reconciled')).toBeInTheDocument()
    expect(screen.getAllByText('Superseded').length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByText('Delivery failed')).not.toBeInTheDocument()
  })
})
