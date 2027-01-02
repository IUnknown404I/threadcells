import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { api } from '../api'
import { UsageStatistics } from '../components/UsageStatistics'

describe('UsageStatistics', () => {
  afterEach(() => vi.restoreAllMocks())

  it('keeps a stale report distinct from a failed initial load and an empty successful refresh', async () => {
    const empty = {
      label: 'Usage',
      global: {
        provider_run_count: 0, input_tokens: null, cached_input_tokens: null, cache_write_input_tokens: null,
        output_tokens: null, reasoning_output_tokens: null, total_tokens: null,
      },
      sessions: [], profiles: [], terminals: [], projects: [], providers: [],
    }
    const reports = { ...empty.global, label: 'Duplicate session', provider_run_count: 1 }
    vi.spyOn(api, 'getUsageStatistics')
      .mockRejectedValueOnce(new Error('first'))
      .mockResolvedValueOnce({ ...empty, global: { ...empty.global, provider_run_count: 2 }, sessions: [
        { ...reports, id: 'session-1' }, { ...reports, id: 'session-2' },
      ] })
      .mockRejectedValueOnce(new Error('refresh'))
      .mockResolvedValueOnce(empty)
    const navigate = vi.fn()
    render(<UsageStatistics onNavigate={navigate} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Usage statistics are unavailable')
    const reload = screen.getByRole('button', { name: 'Refresh' })
    fireEvent.click(reload)
    expect(await screen.findByText('session-1')).toBeVisible()
    expect(screen.getByText('session-2')).toBeVisible()
    fireEvent.click(reload)
    expect(await screen.findByRole('alert')).toHaveTextContent('The last available report is still shown')
    expect(screen.getByText('session-1')).toBeVisible()
    fireEvent.click(reload)
    expect(await screen.findByText('No usage reports yet')).toBeVisible()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Create Session' }))
    expect(navigate).toHaveBeenCalledWith({ tab: 'agents', intent: 'create-session' })
    fireEvent.click(screen.getByRole('button', { name: 'Provider settings' }))
    expect(navigate).toHaveBeenCalledWith({ tab: 'settings', section: 'providers' })
  })

  it('labels truthful provider telemetry and shows bounded, readable aggregation surfaces', async () => {
    const aggregate = (total_tokens: number | null, input_tokens: number | null = null, cached_input_tokens: number | null = null, output_tokens: number | null = null) => ({
      provider_run_count: 1,
      input_tokens,
      cached_input_tokens,
      cache_write_input_tokens: 99,
      output_tokens,
      reasoning_output_tokens: output_tokens === null ? null : 2,
      total_tokens,
    })
    vi.spyOn(api, 'getUsageStatistics').mockResolvedValue({
      label: 'Usage reported by providers may differ from your bill',
      global: aggregate(null),
      terminals: [{ id: 'terminal-1', ...aggregate(15, 10, 2, 5) }],
      sessions: [
        { id: 'session-1', label: 'Current session', ...aggregate(15, 10, 2, 5) },
        { id: 'legacy-session-record:1', label: 'cao-reused', legacy: true, ...aggregate(10, 8, null, 2) },
      ],
      projects: [
        { id: 'project-1', label: 'Readable project', ...aggregate(15, 10, 2, 5) },
        { id: 'project-removed', label: 'Unknown project', ...aggregate(null) },
      ],
      providers: [{ id: 'codex', label: 'codex', ...aggregate(15, 10, 2, 5) }],
      profiles: [{ id: 'developer', label: 'developer', ...aggregate(15, 10, 2, 5) }],
    })

    const navigate = vi.fn()
    render(<UsageStatistics onNavigate={navigate} />)

    await screen.findByText('By terminal')
    expect(screen.getByText(/Usage reported by providers/)).toBeInTheDocument()
    expect(screen.getByText('By terminal')).toBeInTheDocument()
    expect(screen.getByText('By session')).toBeInTheDocument()
    expect(screen.getByText('Legacy session: reused')).toBeInTheDocument()
    expect(screen.getByText(/Legacy records remain separate/)).toBeInTheDocument()
    expect(screen.getByText('By project')).toBeInTheDocument()
    expect(screen.getByText('By provider')).toBeInTheDocument()
    expect(screen.getByText('By profile')).toBeInTheDocument()
    expect(screen.getAllByText('Up to 10 entries ranked by reported tokens')).toHaveLength(5)
    expect(screen.getByText('Readable project')).toBeInTheDocument()
    expect(screen.getByText('Unknown project')).toBeInTheDocument()
    expect(screen.getByText('project-1')).toHaveClass('font-mono')
    expect(screen.getAllByText('Not reported')).not.toHaveLength(0)
    expect(screen.getAllByText('Not reported')[0]).toHaveClass('text-gray-500', 'text-[11px]')
    expect(screen.getAllByText('Reasoning')).not.toHaveLength(0)
    expect(screen.queryByText('Cache write')).not.toBeInTheDocument()
    expect(screen.getAllByText('15').every(total => total.classList.contains('text-cyan-300'))).toBe(true)
    const table = within(screen.getByRole('table', { name: 'By session' }))
    const sort = table.getByRole('button', { name: 'Total' })
    fireEvent.click(sort)
    expect(table.getAllByRole('rowheader')[0]).toHaveTextContent('Current session')
    fireEvent.click(sort)
    expect(table.getAllByRole('rowheader')[0]).toHaveTextContent('Legacy session: reused')
    expect(sort.closest('th')).toHaveAttribute('aria-sort', 'ascending')
    expect(screen.queryByText('Scope')).not.toBeInTheDocument()
    expect(screen.queryByText('Unattributed')).not.toBeInTheDocument()
  })
})
