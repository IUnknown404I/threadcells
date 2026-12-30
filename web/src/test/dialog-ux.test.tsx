import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, type Session, type SessionDeletionPreflight } from '../api'
import { useStore } from '../store'
import { useSessionDeletion } from '../components/useSessionDeletion'
import { ConfirmModal } from '../components/ConfirmModal'
import { CustomSelect } from '../components/CustomSelect'

afterEach(() => { vi.restoreAllMocks() })

describe('Dialog keyboard and dismissal', () => {
  it('keeps focus in the top dialog, restores the opener and preserves the page scroll lock', () => {
    const cancel = vi.fn()
    const childCancel = vi.fn()
    const page = render(<button>Open</button>)
    const opener = screen.getByRole('button')
    opener.focus()
    const previous = document.body.style.overflow
    const parent = render(<ConfirmModal open title="Outer" message="Confirm" onCancel={cancel} onConfirm={vi.fn()}/>)
    const back = screen.getByRole('button', { name: 'Cancel' })
    expect(back).toHaveFocus()
    const child = render(<ConfirmModal open title="Inner" message="Confirm" onCancel={childCancel} onConfirm={vi.fn()}/>)
    opener.focus()
    expect(within(screen.getByRole('dialog', { name: 'Inner' })).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    fireEvent.keyDown(window, { key: 'Escape', isComposing: true })
    expect(childCancel).not.toHaveBeenCalled()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(childCancel).toHaveBeenCalledTimes(1)
    expect(cancel).not.toHaveBeenCalled()
    child.unmount()
    expect(back).toHaveFocus()
    expect(document.body.style.overflow).toBe('hidden')
    parent.unmount()
    expect(document.body.style.overflow).toBe(previous)
    expect(opener).toHaveFocus()
    page.unmount()
  })

  it('blocks escape, backdrop and button dismissal during a write', () => {
    const cancel = vi.fn()
    const confirm = vi.fn()
    render(<ConfirmModal open loading title="Saving" message="Please wait" onCancel={cancel} onConfirm={confirm}/>)
    const dialog = screen.getByRole('dialog')
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(dialog.previousElementSibling!)
    for (const button of within(dialog).getAllByRole('button')) fireEvent.click(button)
    expect(cancel).not.toHaveBeenCalled()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('skips disabled options and dismisses the selection before its dialog', () => {
    const cancel = vi.fn()
    render(<ConfirmModal open title="Launch" message="Choose" onCancel={cancel} onConfirm={vi.fn()}>
      <CustomSelect value="a" options={[
        { value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta', disabled: true }, { value: 'c', label: 'Gamma' },
      ]} onChange={vi.fn()}/>
    </ConfirmModal>)
    const trigger = screen.getByRole('button', { name: 'Alpha' })
    fireEvent.click(trigger)
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect(screen.getByRole('button', { name: 'Gamma' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(trigger).toHaveFocus()
    expect(cancel).not.toHaveBeenCalled()
  })
})

describe('Session deletion plans', () => {
  const session = (id: string) => ({ id } as Session)
  const plan = (id: string) => ({ eligible: true, plan_token: id } as SessionDeletionPreflight)

  it('ignores a superseded preflight even if it completes last', async () => {
    let finish!: (value: SessionDeletionPreflight) => void
    vi.spyOn(api, 'getSessionDeletionPreflight')
      .mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
      .mockResolvedValueOnce(plan('second'))
    const { result } = renderHook(() => useSessionDeletion(vi.fn()))
    await act(async () => {
      const first = result.current.openDeleteSession(session('first'))
      await result.current.openDeleteSession(session('second'))
      finish(plan('first'))
      await first
    })
    expect(result.current.pendingDeleteSession?.id).toBe('second')
    expect(result.current.deletePreflight?.plan_token).toBe('second')
  })

  it('refreshes an already deleted session without offering another deletion', async () => {
    vi.spyOn(api, 'getSessionDeletionPreflight').mockResolvedValueOnce({ ...plan('one'), already_deleted: true })
    vi.spyOn(useStore.getState(), 'showSnackbar').mockImplementation(() => {})
    const refresh = vi.fn()
    const { result } = renderHook(() => useSessionDeletion(refresh))
    await act(() => result.current.openDeleteSession(session('one')))
    expect(refresh).toHaveBeenCalledWith('one')
    expect(result.current.deletePreflight).toBeNull()
  })

  it('discards a rejected plan when the refresh fails and prevents duplicate requests', async () => {
    vi.spyOn(api, 'getSessionDeletionPreflight')
      .mockResolvedValueOnce(plan('expired'))
      .mockRejectedValueOnce(new Error('Could not refresh'))
    const remove = vi.spyOn(useStore.getState(), 'deleteSession').mockResolvedValue(false)
    const notify = vi.spyOn(useStore.getState(), 'showSnackbar').mockImplementation(() => {})
    const { result } = renderHook(() => useSessionDeletion(vi.fn()))
    await act(() => result.current.openDeleteSession(session('one')))
    await act(async () => {
      await Promise.all([result.current.handleDeleteSession(), result.current.handleDeleteSession()])
    })
    expect(remove).toHaveBeenCalledTimes(1)
    expect(result.current.deletePreflight).toBeNull()
    expect(notify).toHaveBeenCalledWith({ type: 'error', message: 'Could not refresh' })
  })
})
