import { useLayoutEffect, useRef, type RefObject } from 'react'

const dialogs: HTMLElement[] = []
let previousOverflow = ''

export function useDialogFocus(
  dialog: RefObject<HTMLElement>,
  initial: RefObject<HTMLElement>,
  active = true,
  onEscape?: () => void,
) {
  const escape = useRef(onEscape)
  useLayoutEffect(() => { escape.current = onEscape }, [onEscape])

  useLayoutEffect(() => {
    const root = dialog.current
    if (!active || !root) return
    const previous = document.activeElement
    if (!dialogs.length) {
      previousOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    }
    dialogs.push(root)
    const topmost = () => dialogs[dialogs.length - 1] === root
    const focusInitial = () => {
      const target = initial.current
      if (target && !target.matches(':disabled')) target.focus({ preventScroll: true })
      if (!root.contains(document.activeElement)) {
        if (!root.hasAttribute('tabindex')) root.tabIndex = -1
        root.focus({ preventScroll: true })
      }
    }
    focusInitial()
    const keepInside = (event: FocusEvent) => {
      if (topmost() && event.target instanceof Node && !root.contains(event.target)) focusInitial()
    }
    const trap = (event: KeyboardEvent) => {
      if (!topmost() || event.defaultPrevented || event.isComposing) return
      if (event.key === 'Escape' && escape.current) {
        event.preventDefault()
        escape.current()
        return
      }
      if (event.key !== 'Tab') return
      const focusable = [...root.querySelectorAll<HTMLElement>(
        'button, a[href], input, textarea, select, summary, [tabindex], [contenteditable="true"]',
      )].filter(element => element.tabIndex >= 0 && !element.matches(':disabled')
        && !element.closest('[hidden], [inert]') && element.getClientRects().length)
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (!first || !root.contains(document.activeElement) || document.activeElement === root ||
          document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault()
        if (!first) focusInitial()
        else (event.shiftKey ? last : first).focus()
      }
    }
    window.addEventListener('keydown', trap)
    document.addEventListener('focusin', keepInside)
    return () => {
      window.removeEventListener('keydown', trap)
      document.removeEventListener('focusin', keepInside)
      const restore = topmost()
      dialogs.splice(dialogs.indexOf(root), 1)
      if (!dialogs.length) document.body.style.overflow = previousOverflow
      if (restore && previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [dialog, initial, active])
}
