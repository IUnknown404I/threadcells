import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { WorkspaceMetrics } from '../components/WorkspaceMetrics'

const overview = { agents: 8, active: 6, waiting: 4, completed: 5, cancelled: 1, sessions: 3, owner_gate: 2 }

describe('Workspace summary', () => {
  it('puts pending decisions first and keeps all seven navigation targets separate', () => {
    const onNavigate = vi.fn()
    render(<WorkspaceMetrics overview={overview} onNavigate={onNavigate}/>)
    const buttons = within(screen.getByRole('region', { name: 'Workspace overview' })).getAllByRole('button')
    expect(buttons).toHaveLength(7)
    expect(buttons[0]).toHaveAttribute('data-priority', 'true')
    for (const button of buttons) fireEvent.click(button)
    expect(onNavigate.mock.calls.map(([target]) => target)).toEqual([
      { tab: 'agents', filter: 'owner_gate' }, { tab: 'agents', filter: 'active' },
      { tab: 'agents', filter: 'waiting' }, { tab: 'agents', filter: 'completed' },
      { tab: 'agents', filter: 'cancelled' }, { tab: 'agents', filter: 'all' }, 'agents',
    ])
  })

  it('measures active agents against the total even when statuses overlap', () => {
    const { rerender } = render(<WorkspaceMetrics overview={overview} onNavigate={vi.fn()}/>)
    const active = screen.getByRole('button', { name: 'View active agents' })
    expect(active).toHaveAccessibleDescription('Active agents · 6 of 8')
    expect(active.querySelector('[stroke-dasharray]')).toHaveAttribute('stroke-dasharray', '75 100')
    active.focus()
    rerender(<WorkspaceMetrics overview={{ ...overview, active: 0, agents: 0, owner_gate: 0 }} onNavigate={vi.fn()}/>)
    expect(active).toHaveFocus()
    expect(active).toHaveAccessibleDescription('0')
    expect(active.querySelector('[stroke-dasharray]')).toBeNull()
    expect(screen.getByRole('button', { name: /Needs attention/ })).toHaveAttribute('data-priority', 'false')
  })

  it('distinguishes a pending snapshot from zero and keeps large totals readable', () => {
    const { rerender } = render(<WorkspaceMetrics overview={null} onNavigate={vi.fn()}/>)
    expect(screen.getByRole('button', { name: 'View total agents' })).toHaveAccessibleDescription('…')
    rerender(<WorkspaceMetrics overview={{ ...overview, agents: 145200 }} onNavigate={vi.fn()}/>)
    expect(screen.getByRole('button', { name: 'View total agents' })).toHaveAccessibleDescription('145,200')
    expect(screen.getByRole('region')).toHaveAttribute('data-wide-count', 'true')
  })
})
