'use client'

import { useMemo, useState } from 'react'
import { assetPath } from '@/lib/site'
import { docsPath, localeCopy, type Locale } from '@/lib/locales'

export type DocsNavigationItem = { slug: string; title: string; group: string; description: string }

export function DocsNavigation({ documents, locale, activeSlug, idPrefix }: { documents: DocsNavigationItem[]; locale: Locale; activeSlug?: string; idPrefix: string }) {
  const [query, setQuery] = useState('')
  const copy = localeCopy[locale].docsUi
  const normalized = query.trim().toLowerCase()
  const groups = useMemo(() => {
    const terms = normalized.split(/\s+/)
    const filtered = normalized ? documents.filter(({ title, group, slug, description }) => {
      const haystack = `${title} ${group} ${slug} ${description}`.toLowerCase()
      return terms.every(term => haystack.includes(term))
    }) : documents
    const result = new Map<string, DocsNavigationItem[]>()
    for (const document of filtered) result.set(document.group, [...(result.get(document.group) || []), document])
    return [...result.entries()]
  }, [documents, normalized])

  return (
    <div className="docs-navigation">
      <label htmlFor={`${idPrefix}-docs-search`}>{copy.search}</label>
      <input id={`${idPrefix}-docs-search`} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={copy.searchPlaceholder} autoComplete="off" />
      <nav aria-label={copy.navLabel}>
        {groups.map(([group, docs]) => (
          <section key={group}>
            <h2>{group}</h2>
            <ul>{docs.map(document => <li key={document.slug}><a href={assetPath(docsPath(locale, document.slug))} aria-current={document.slug === activeSlug ? 'page' : undefined}>{document.title}</a></li>)}</ul>
          </section>
        ))}
        {groups.length === 0 && <p className="docs-search-empty" role="status">{copy.noMatches}</p>}
      </nav>
    </div>
  )
}
