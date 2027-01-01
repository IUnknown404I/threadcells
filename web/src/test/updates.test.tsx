import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../api'
import { UpdateProvider, UpdateBanner, UpdatePanel } from '../components/Updates'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.removeItem('threadcells.dismissedRelease')
})

it('shares the release check and dismisses only the announced release', async () => {
  const check = vi.spyOn(api, 'checkUpdates')
    .mockResolvedValueOnce({ status: 'available', tag: 'v2.0.0' })
    .mockResolvedValue({ status: 'available', tag: 'v2.1.0' })
  render(<UpdateProvider><UpdateBanner/><UpdatePanel/></UpdateProvider>)
  const hide = await screen.findByRole('button', { name: 'Hide until the next release' })
  expect(check).toHaveBeenCalledTimes(1)
  fireEvent.click(hide)
  expect(screen.getByRole('link', { name: 'Download on GitHub' })).toHaveAttribute('href', 'https://github.com/IUnknown404I/threadcells/releases/tag/v2.0.0')
  fireEvent.click(screen.getByRole('button', { name: 'Check now' }))
  await waitFor(() => expect(screen.getAllByText('ThreadCells v2.1.0 is available')).toHaveLength(2))
  expect(check).toHaveBeenLastCalledWith(true)
})

it('does not report a network failure as up to date', async () => {
  vi.spyOn(api, 'checkUpdates').mockRejectedValueOnce(new Error()).mockResolvedValue({ status: 'current' })
  render(<UpdateProvider><UpdateBanner/><UpdatePanel/></UpdateProvider>)
  expect(await screen.findByText('Could not check for updates')).toBeInTheDocument()
  expect(screen.queryByText('Download on GitHub')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Check now' }))
  expect(await screen.findByText('ThreadCells is up to date')).toBeInTheDocument()
})
