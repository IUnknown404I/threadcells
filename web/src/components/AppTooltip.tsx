import { useEffect, useRef } from 'react'

// One tooltip for the entire console. Button names stay in the accessible
// markup and never depend on a delay or on the availability of a pointer.
export function AppTooltip() {
  const tip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = tip.current
    if (!element) return
    let timer: number
    let leaveTimer: number
    const observer = new MutationObserver(() => {
      if (!current?.isConnected || current.dataset.tip !== element.textContent) hide()
    })
    let current: HTMLElement | null = null
    const hide = () => {
      clearTimeout(timer)
      clearTimeout(leaveTimer)
      observer.disconnect()
      element.hidden = true
      current = null
    }
    const reveal = (event: Event) => {
      clearTimeout(leaveTimer)
      if (event.target === element) return
      if (event instanceof PointerEvent && event.pointerType === 'touch') return
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tip]') : null
      if (!target?.dataset.tip) {
        if (current) leaveTimer = window.setTimeout(hide, 160)
        return
      }
      if (target === current) return
      if (event.type === 'focusin' && !target.matches(':focus-visible')) return
      hide()
      current = target
      timer = window.setTimeout(() => {
        if (!target.isConnected || !target.dataset.tip) return
        const rect = target.getBoundingClientRect()
        element.textContent = target.dataset.tip
        element.hidden = false
        observer.observe(document.body, { childList: true, subtree: true })
        observer.observe(target, { attributes: true, attributeFilter: ['data-tip'] })
        const left = rect.left + (rect.width - element.offsetWidth) / 2
        const below = rect.bottom + 7
        const top = below + element.offsetHeight + 8 <= window.innerHeight ? below : rect.top - element.offsetHeight - 7
        element.style.left = `${Math.max(8, Math.min(left, window.innerWidth - element.offsetWidth - 8))}px`
        element.style.top = `${Math.max(8, top)}px`
      }, event.type === 'focusin' ? 180 : 500)
    }
    const leave = (event: PointerEvent | FocusEvent) => {
      if (event.relatedTarget instanceof Node && current?.contains(event.relatedTarget)) return
      if (event.relatedTarget === element) return
      if (event.type === 'focusout' || element.hidden) hide()
      else leaveTimer = window.setTimeout(hide, 160)
    }
    const hideEvents = ['pointerdown', 'keydown', 'scroll'] as const
    for (const event of hideEvents) document.addEventListener(event, hide, true)
    document.addEventListener('pointerover', reveal)
    document.addEventListener('pointerout', leave)
    document.addEventListener('focusin', reveal)
    document.addEventListener('focusout', leave)
    window.addEventListener('resize', hide)
    return () => {
      hide()
      for (const event of hideEvents) document.removeEventListener(event, hide, true)
      document.removeEventListener('pointerover', reveal)
      document.removeEventListener('pointerout', leave)
      document.removeEventListener('focusin', reveal)
      document.removeEventListener('focusout', leave)
      window.removeEventListener('resize', hide)
    }
  }, [])
  return <div ref={tip} role="tooltip" hidden className="app-tooltip"/>
}
