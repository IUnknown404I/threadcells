import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PrimaryNavigation } from '../components/PrimaryNavigation'

describe('PrimaryNavigation', () => {
  it('keeps route links, exposes the active route, and does not use tab semantics', () => {
    const navigate = vi.fn()
    render(<PrimaryNavigation tab="home" navigate={navigate} />)

    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.getAllByRole('link').map(link => link.textContent)).toEqual([
      'Home', 'Agents', 'Flows', 'Statistics', 'Docs', 'Settings',
    ])
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Docs' })).toHaveAttribute('href', '/docs')

    fireEvent.click(screen.getByRole('link', { name: 'Docs' }))
    expect(navigate).toHaveBeenCalledWith('docs')
  })

  it('allows opening routes separately and exposes keyboard hints', () => {
    const navigate = vi.fn()
    render(<PrimaryNavigation tab="settings" navigate={navigate} />)
    const settings = screen.getByRole('link', { name: 'Settings' })
    expect(settings).toHaveAttribute('href', '/settings')
    expect(settings).toHaveAttribute('data-tip', 'Alt+6')
    expect(settings).toHaveAttribute('aria-current', 'page')
    fireEvent.click(settings, { ctrlKey: true })
    expect(navigate).not.toHaveBeenCalled()
  })
})
