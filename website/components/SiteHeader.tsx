'use client'

import { useEffect, useRef, useState } from 'react'
import { Book, Github, Menu, X } from '@/components/Icons'
import { usePathname } from 'next/navigation'
import { Mark } from '@/components/Mark'
import { assetPath, basePath, site } from '@/lib/site'
import { docsPath, landingPath, localeCopy, locales, localizedPath, type Locale } from '@/lib/locales'
import { LanguageSelector } from './LanguageSelector'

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

  useEffect(() => {
    const language = actions.current?.querySelector('details')
    const moveLanguageFocus = (event: KeyboardEvent) => {
      if (!language || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
      if (!language.open && (event.key === 'Home' || event.key === 'End')) return
      event.preventDefault()
      language.open = true
      const items = Array.from(language.querySelectorAll<HTMLAnchorElement>('[role="menuitem"]'))
      const current = items.findIndex(item => item === document.activeElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : event.key === 'ArrowDown' ? (current + 1) % items.length
          : current <= 0 ? items.length - 1 : current - 1
      items[next]?.focus()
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
        <div ref={menu} className="primary-menu">
          <button ref={button} type="button" aria-label={copy.primaryNav} aria-controls="primary-links" aria-expanded={open} onClick={() => setOpen(value => !value)}>
            {open ? <X size={21} /> : <Menu size={21} />}
          </button>
          <nav id="primary-links" aria-label={copy.primaryNav}>
            {['#control-plane', '#how-it-works', '#open-source', '#get-started'].map((hash, index) => (
              <a key={hash} href={assetPath(landingPath(locale, hash))} onClick={() => setOpen(false)}>{copy.nav[index]}</a>
            ))}
          </nav>
        </div>
        <div className="header-actions" ref={actions}>
          <LanguageSelector locale={locale} label={copy.language} hrefFor={localeHref} options={locales.map(code => ({ code, short: localeCopy[code].short, name: localeCopy[code].name, htmlLang: localeCopy[code].htmlLang }))} />
          <a className="header-icon-link header-docs-link" href={assetPath(docsPath(locale))} aria-label={copy.docs}><Book /> <span>{copy.docs}</span></a>
          <a className="header-icon-link header-github-link" href={site.githubUrl} target="_blank" rel="noopener noreferrer" aria-label={`ThreadCells — ${copy.github}`}><Github /> <span>{copy.github}</span></a>
        </div>
      </div>
    </header>
  )
}
