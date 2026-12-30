import { createElement, useEffect, useRef, type ReactElement } from 'react'

import {
  renderLanguageSelector,
  type LanguageSelectorElementFactory,
  type LanguageSelectorProps,
} from './LanguageSelectorCore'

export type { LanguageOption } from './LanguageSelectorCore'

export function LanguageSelector<Locale extends string>(props: LanguageSelectorProps<Locale>) {
  const root = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const menu = root.current
    if (!menu) return
    const summary = menu.querySelector('summary')
    const close = () => { menu.open = false }
    const dismissOutside = (event: Event) => {
      if (menu.open && event.target instanceof Node && !menu.contains(event.target)) close()
    }
    const navigate = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && menu.open) {
        event.preventDefault()
        close()
        summary?.focus()
        return
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
      if (!menu.open && (event.key === 'Home' || event.key === 'End')) return
      event.preventDefault()
      menu.open = true
      const items = Array.from(menu.querySelectorAll<HTMLAnchorElement>('[role="menuitem"]'))
      const index = items.findIndex(item => item === document.activeElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : event.key === 'ArrowDown' ? (index + 1) % items.length
          : index <= 0 ? items.length - 1 : index - 1
      items[next]?.focus()
    }
    document.addEventListener('pointerdown', dismissOutside, true)
    document.addEventListener('focusin', dismissOutside)
    window.addEventListener('popstate', close)
    menu.addEventListener('keydown', navigate)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true)
      document.removeEventListener('focusin', dismissOutside)
      window.removeEventListener('popstate', close)
      menu.removeEventListener('keydown', navigate)
    }
  }, [])
  const element: LanguageSelectorElementFactory<ReactElement> = (type, attrs, ...children) =>
    createElement(type, type === 'details' ? { ...attrs, ref: root } : attrs, ...children)
  return renderLanguageSelector(element, props)
}
