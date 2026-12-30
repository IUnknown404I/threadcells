'use client'

import { useMemo, useRef, useState } from 'react'
import type { navigationItems } from '@/lib/docs'
import { assetPath } from '@/lib/site'
import { docsPath, localeCopy, type Locale } from '@/lib/locales'

type DocsNavigationItem = ReturnType<typeof navigationItems>[number]
type SearchHit = Pick<DocsNavigationItem, 'slug' | 'title'> & { section?: DocsNavigationItem['headings'][number] }

const normalize = (text: string) => text.toLowerCase().normalize('NFKD').replace(/\p{Mark}/gu, '')

export function DocsNavigation({ documents, locale, activeSlug, idPrefix }: { documents: DocsNavigationItem[]; locale: Locale; activeSlug?: string; idPrefix: string }) {
  const [query, setQuery] = useState('')
  const navigation = useRef<HTMLElement>(null)
  const copy = localeCopy[locale].docsUi
  const normalized = normalize(query.trim())
  const groups = useMemo(() => {
    const terms = normalized.split(/\s+/)
    const matches = (text: string) => {
      const value = normalize(text)
      return terms.every(term => value.includes(term))
    }
    const result = new Map<string, SearchHit[]>()
    for (const { title, group, slug, description, headings } of documents) {
      const section = normalized && !matches(`${title} ${slug}`)
        ? headings.find(({ text }) => matches(text)) : undefined
      if (normalized && !section && !matches(`${title} ${group} ${slug} ${description}`)) continue
      result.set(group, [...(result.get(group) || []), { title, slug, section }])
    }
    return [...result.entries()]
  }, [documents, normalized])

  return (
    <div className="docs-navigation">
      <label htmlFor={`${idPrefix}-docs-search`}>{copy.search}</label>
      <input
        id={`${idPrefix}-docs-search`}
        type="search" value={query} onChange={event => setQuery(event.target.value)}
        placeholder={copy.searchPlaceholder} autoComplete="off"
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || event.altKey || event.metaKey || event.ctrlKey) return
          const first = navigation.current?.querySelector('a')
          if (event.key === 'ArrowDown' && first) {
            event.preventDefault()
            first.focus()
          } else if (event.key === 'Enter' && normalized && first) {
            event.preventDefault()
            first.click()
          } else if (event.key === 'Escape') {
            event.preventDefault()
            if (query) setQuery('')
            else {
              const container = event.currentTarget.closest('details')
              if (container) {
                container.open = false
                container.querySelector('summary')?.focus()
              }
            }
          }
        }}
      />
      <nav ref={navigation} aria-label={copy.navLabel}>
        {groups.map(([group, docs]) => (
          <section key={group}>
            <h2>{group}</h2>
            <ul>{docs.map(({ slug, title, section }) => (
              <li key={slug}>
                <a href={assetPath(docsPath(locale, slug)) + (section ? `#${section.anchor}` : '')}
                  aria-current={slug === activeSlug ? 'page' : undefined}>
                  {title}{section && <span>{section.text}</span>}
                </a>
              </li>
            ))}</ul>
          </section>
        ))}
        {groups.length === 0 && <p className="docs-search-empty" role="status">{copy.noMatches}</p>}
      </nav>
    </div>
  )
}
