'use client'

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { ArrowRight, Book, Github, Menu, X } from '@/components/Icons'
import { usePathname } from 'next/navigation'
import { Mark } from '@/components/Mark'
import { assetPath, basePath, site } from '@/lib/site'
import { docsPath, landingPath, localeCopy, locales, localizedPath, type Locale } from '@/lib/locales'
import { LanguageSelector } from './LanguageSelector'

const navigationKeys = ['ArrowDown', 'ArrowUp', 'Home', 'End']

function focusLink(container: HTMLElement | null, key: string, origin: EventTarget | null) {
  const items = Array.from(container?.querySelectorAll('a') ?? []).filter(item => item.offsetWidth)
  if (!items.length) return
  const current = items.findIndex(item => item === origin)
  const next = key === 'Home' ? 0 : key === 'End' ? items.length - 1
    : key === 'ArrowDown' ? (current + 1) % items.length
      : current <= 0 ? items.length - 1 : current - 1
  items[next].focus()
}

export function SiteHeader({ locale = 'en', routePath = '/' }: { locale?: Locale; routePath?: string }) {
  const copy = localeCopy[locale]
  const pathname = usePathname() || routePath
  const withoutBase = basePath && pathname.startsWith(basePath) ? pathname.slice(basePath.length) || '/' : pathname
  const currentPrefix = locale === 'en' ? '' : `/${locale}`
  const semanticPath = currentPrefix && (withoutBase === currentPrefix || withoutBase.startsWith(`${currentPrefix}/`))
    ? withoutBase.slice(currentPrefix.length) || '/'
    : withoutBase
  const localeHref = (next: Locale) => assetPath(localizedPath(next, semanticPath))
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const actions = useRef<HTMLDivElement>(null)

  const moveMenuFocus = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || !button.current?.offsetWidth) return
    const key = event.key
    if (!navigationKeys.includes(key)) return
    if (!open && (key === 'Home' || key === 'End')) return
    event.preventDefault()
    const from = event.target
    if (open) focusLink(menu.current, key, from)
    else {
      setOpen(true)
      requestAnimationFrame(() => focusLink(menu.current, key, from))
    }
  }

  useEffect(() => {
    const narrow = window.matchMedia('(max-width: 1100px)')
    const reset = () => setOpen(false)
    narrow.addEventListener('change', reset)
    return () => narrow.removeEventListener('change', reset)
  }, [])

  useEffect(() => {
    const language = actions.current?.querySelector('details')
    const moveLanguageFocus = (event: KeyboardEvent) => {
      if (!language || !navigationKeys.includes(event.key) || event.altKey || event.metaKey || event.ctrlKey) return
      if (!language.open && (event.key === 'Home' || event.key === 'End')) return
      event.preventDefault()
      language.open = true
      focusLink(language, event.key, event.target)
    }
    const dismiss = (event: Event) => {
      if (!(event.target instanceof Node)) return
      if (open && !menu.current?.contains(event.target)) setOpen(false)
      if (language?.open && !language.contains(event.target)) language.open = false
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (language?.open) {
        language.open = false
        language.querySelector('summary')?.focus()
      } else if (open) {
        setOpen(false)
        button.current?.focus()
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', escape)
    language?.addEventListener('keydown', moveLanguageFocus)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', escape)
      language?.removeEventListener('keydown', moveLanguageFocus)
    }
  }, [open])
  return (
    <header className="site-header">
      <a className="skip-link" href="#top">{copy.skip}</a>
      <div className="header-inner">
        <a href={assetPath(landingPath(locale, '#top'))} className="brand-link" aria-label={copy.homeLabel}>
          <span className="desktop-brand"><Mark locale={locale} /></span>
          <span className="mobile-brand"><Mark compact locale={locale} /></span>
        </a>
        <div ref={menu} className="primary-menu" onKeyDown={moveMenuFocus}>
          <button ref={button} type="button" aria-label={copy.primaryNav} aria-controls="primary-links" aria-expanded={open} onClick={() => setOpen(value => !value)}>
            {open ? <X size={21} /> : <Menu size={21} />}
          </button>
          <nav id="primary-links" aria-label={copy.primaryNav}>
            {['#control-plane', '#how-it-works', '#open-source', '#get-started'].map((hash, index) => (
              <a key={hash} href={assetPath(landingPath(locale, hash))} onClick={() => setOpen(false)}>{copy.nav[index]}</a>
            ))}
            <a className="menu-docs" href={assetPath(docsPath(locale))} onClick={() => setOpen(false)}>{copy.docs} <ArrowRight size={17} /></a>
          </nav>
        </div>
        <div className="header-actions" ref={actions}>
          <LanguageSelector locale={locale} label={copy.language} hrefFor={localeHref} options={locales.map(code => ({ code, short: localeCopy[code].short, name: localeCopy[code].name, htmlLang: localeCopy[code].htmlLang }))} />
          <a className="header-icon-link header-docs-link" href={assetPath(docsPath(locale))} aria-label={copy.docs}><Book /> <span>{copy.docs}</span></a>
          <a className="header-icon-link header-github-link" href={site.githubUrl} target="_blank" rel="noopener noreferrer" aria-label={`ThreadCells · ${copy.github}`}><Github /> <span>{copy.github}</span></a>
        </div>
      </div>
    </header>
  )
}
