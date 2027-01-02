import { memo, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { Check, ChevronLeft, ChevronRight, Copy, Search, Menu, X, ZoomIn } from 'lucide-react'
import { GuideDownload } from './FirstSteps'
import { appLocales, useI18n, type AppLocale, type TranslationKey } from '../i18n'

type Heading = { level: string; text: string; anchor: string }
type Doc = { slug: string; group: string; order: number; title: string; markdown: string; headings: Heading[] }
type Bundle = {
  schema?: 1 | 2
  product: string
  version: string
  commit: string
  locales?: Partial<Record<AppLocale, Doc[]>>
  /** Schema 1 compatibility for installed bundles during a rolling upgrade. */
  documents?: Doc[]
}

const safeHref = (value: string) => /^(https?:\/\/|mailto:|#|\/docs(?:\/|$))/.test(value) ? value : '#'
const safeImageSrc = (value: string) => /^\/media\/screenshots\/(?:[a-z0-9-]+\.webp|(?:windows-installer|provider-connections)\.png)$/.test(value) ? value : ''
const anchor = (value: string) => value.normalize('NFKD').toLowerCase().replace(/[^\p{Letter}\p{Number}_]+/gu, '-').replace(/(^-|-$)/g, '')

const GROUP_KEYS: Record<string, TranslationKey> = {
  'Getting started': 'docs.group.gettingStarted',
  'Using ThreadCells': 'docs.group.using',
  Configuration: 'docs.group.configuration',
  Operations: 'docs.group.operations',
  Safety: 'docs.group.safety',
  About: 'docs.group.about',
}

function Inline({ value }: { value: string }) {
  const nodes = value.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]*\))/g)
  return <>{nodes.map((node, i) => {
    const link = /^\[([^\]]+)\]\(([^)]*)\)$/.exec(node)
    if (link) return <a key={i} className="text-emerald-300 underline underline-offset-2" href={safeHref(link[2])} target={link[2].startsWith('http') ? '_blank' : undefined} rel={link[2].startsWith('http') ? 'noreferrer' : undefined}>{link[1]}</a>
    if (node.startsWith('`')) return <code key={i} className="break-words rounded bg-gray-800 px-1.5 py-0.5 text-emerald-200">{node.slice(1, -1)}</code>
    if (node.startsWith('**')) return <strong key={i} className="font-semibold text-gray-100"><Inline value={node.slice(2, -2)} /></strong>
    return node
  })}</>
}

function CodeBlock({ text, language }: { text: string; language: string }) {
  const { t } = useI18n()
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle')
  const code = useRef<HTMLElement>(null)
  useEffect(() => {
    if (status !== 'copied') return
    const timer = window.setTimeout(() => setStatus('idle'), 2500)
    return () => window.clearTimeout(timer)
  }, [status])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setStatus('copied')
    } catch {
      // Clipboard access can be unavailable over a local HTTP connection.
      // Select just the snippet so a manual copy cannot include the toolbar.
      if (code.current) {
        const range = document.createRange()
        range.selectNodeContents(code.current)
        const selection = window.getSelection()
        selection?.removeAllRanges()
        selection?.addRange(range)
      }
      setStatus('failed')
    }
  }
  return <div className="my-4 overflow-hidden rounded-xl border border-gray-700 bg-[#101622]">
    <div className="flex items-center justify-between gap-2 border-b border-gray-700/70 bg-gray-800/50 pl-4">
      <span className="font-mono text-xs text-gray-400">{language}</span>
      <button type="button" className="inline-flex min-h-11 items-center gap-2 px-3 text-xs font-semibold text-emerald-300 hover:bg-gray-700" onClick={copy}>
        {status === 'copied' ? <Check size={15}/> : <Copy size={15}/>}
        <span aria-live="polite">{t(status === 'copied' ? 'common.copied' : 'docs.copyCode')}</span>
      </button>
    </div>
    {status === 'failed' && <p role="alert" className="px-4 pt-3 text-xs text-amber-200">{t('interactions.copyFailed')}</p>}
    <pre tabIndex={0} className="overflow-x-auto p-4 text-sm leading-relaxed">
      <code ref={code} data-language={language} className={language === 'bash' ? 'whitespace-pre-wrap [overflow-wrap:anywhere]' : undefined}>{text}</code>
    </pre>
  </div>
}

const Markdown = memo(function Markdown({ markdown }: { markdown: string }) {
  const { t } = useI18n()
  // React escapes text. Stripping angle brackets here corrupts CLI placeholders and comparisons.
  const lines = markdown.split(/\r?\n/)
  const out: React.ReactNode[] = []
  let i = 0
  while (i < lines.length) {
    const start = i
    const line = lines[i]
    if (line.startsWith('```')) {
      const code: string[] = []
      i++
      while (i < lines.length && !lines[i].startsWith('```')) code.push(lines[i++])
      i++
      out.push(<CodeBlock key={start} text={code.join('\n')} language={line.slice(3)}/>)
      continue
    }
    const image = /^!\[([^\]]+)\]\(([^)]+)\)$/.exec(line)
    if (image) {
      const src = safeImageSrc(image[2])
      if (src) out.push(<a key={start} href={src} target="_blank" rel="noreferrer"
        className="group relative my-5 block w-fit max-w-full cursor-zoom-in rounded-xl" aria-label={t('docs.fullSize', { image: image[1] })}>
        <img src={src} alt={image[1]} loading="lazy" className="h-auto max-w-full rounded-xl border border-gray-700/70"/>
        <span className="absolute bottom-2 right-2 rounded-lg bg-gray-950/90 p-2 text-white group-hover:text-emerald-300"><ZoomIn aria-hidden="true" size={16}/></span>
      </a>)
      i++
      continue
    }
    const heading = /^(#{1,4})\s+(.+)$/.exec(line)
    if (heading) {
      const level = heading[1].length
      const id = anchor(heading[2])
      const Tag = (`h${level}` as keyof JSX.IntrinsicElements)
      const size = ['text-2xl', 'text-xl', 'text-lg', 'text-base'][level - 1]
      out.push(<Tag key={start} id={id} className={size + ' mt-7 mb-3 scroll-mt-28 font-semibold text-white'}>
        <a href={'#' + id} className="hover:text-emerald-300">{heading[2]}</a>
      </Tag>)
      i++
      continue
    }
    const ordered = /^\d+\.\s+/.test(line)
    const marker = ordered ? /^\d+\.\s+/ : /^[-*]\s+/
    if (marker.test(line)) {
      const items: string[] = []
      while (i < lines.length && marker.test(lines[i])) {
        let item = lines[i++].replace(marker, '')
        while (i < lines.length && /^\s{2,}\S/.test(lines[i])) item += ' ' + lines[i++].trim()
        items.push(item)
      }
      const List = ordered ? 'ol' : 'ul'
      out.push(<List key={start} className={'my-3 space-y-1 pl-6 ' + (ordered ? 'list-decimal' : 'list-disc')}>
        {items.map((item, index) => <li key={index}><Inline value={item}/></li>)}
      </List>)
      continue
    }
    if (line.startsWith('|') && i + 1 < lines.length && /^\|?\s*:?-+/.test(lines[i + 1])) {
      const rows: string[][] = []
      const cells = (value: string) => value.replace(/^\||\|$/g, '').split('|').map(cell => cell.trim())
      const headers = cells(line)
      i += 2
      while (i < lines.length && lines[i].startsWith('|')) rows.push(cells(lines[i++]))
      out.push(<div key={start} tabIndex={0} className="my-5 max-w-full overflow-x-auto rounded-lg border border-gray-700">
        <table className="min-w-full border-collapse text-left text-sm">
          <thead className="bg-gray-800/80 text-gray-100">
            <tr>{headers.map((cell, column) =>
              <th key={column} scope="col" className="whitespace-nowrap border-b border-gray-700 px-3 py-2 font-semibold">
                <Inline value={cell}/>
              </th>)}</tr>
          </thead>
          <tbody>{rows.map((row, rowIndex) =>
            <tr key={rowIndex} className="border-b border-gray-800 last:border-0">
              {row.map((cell, column) =>
                <td key={column} className="px-3 py-2 align-top text-gray-300"><Inline value={cell}/></td>)}
            </tr>)}</tbody>
        </table>
      </div>)
      continue
    }
    if (line.startsWith('>')) {
      out.push(<blockquote key={start} className="my-4 border-l-4 border-emerald-500 bg-emerald-950/20 px-4 py-3 text-gray-300">
        <Inline value={line.replace(/^>\s?/, '')}/>
      </blockquote>)
    } else if (line.trim()) {
      out.push(<p key={start} className="my-3 leading-7 text-gray-300"><Inline value={line}/></p>)
    }
    i++
  }
  return <article className="min-w-0 max-w-none break-words [overflow-wrap:anywhere]">{out}</article>
})

function documentsFor(bundle: Bundle, locale: AppLocale) {
  return bundle.locales?.[locale] ?? bundle.locales?.en ?? bundle.documents
}

function validBundle(value: Bundle): boolean {
  if (!value || typeof value.version !== 'string' || typeof value.commit !== 'string') return false
  return appLocales.every(locale => {
    const entries = documentsFor(value, locale)
    return Array.isArray(entries) && entries.length > 0 && entries.every(doc =>
      doc && typeof doc.slug === 'string' && typeof doc.title === 'string' &&
      typeof doc.group === 'string' && typeof doc.markdown === 'string' &&
      Array.isArray(doc.headings) && doc.headings.every((heading: Heading) =>
        heading && typeof heading.text === 'string' && typeof heading.anchor === 'string'))
  })
}

function scrollToAnchor(hash: string) {
  if (!hash) return
  try {
    const id = decodeURIComponent(hash.slice(1))
    document.getElementById(id)?.scrollIntoView?.()
  } catch {
    // Browsers can navigate to a malformed percent-encoded fragment.
  }
}

const readLocation = () => ({ pathname: location.pathname, hash: location.hash })

export function DocsPanel() {
  const { locale, t } = useI18n()
  const [bundle, setBundle] = useState<Bundle | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [menu, setMenu] = useState(false)
  const [{ pathname, hash }, setRoute] = useState(readLocation)
  const search = useRef<HTMLInputElement>(null)
  const browse = useRef<HTMLButtonElement>(null)
  const article = useRef<HTMLElement>(null)
  const slug = pathname.split('/').filter(Boolean)[1] || 'overview'

  useEffect(() => {
    const controller = new AbortController()
    const load = async () => {
      try {
        const response = await fetch('/docs-bundle.json', { signal: controller.signal })
        if (!response.ok) throw new Error()
        const value = await response.json()
        if (!validBundle(value)) throw new Error()
        if (!controller.signal.aborted) setBundle(value)
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      }
    }
    void load()
    return () => controller.abort()
  }, [attempt])

  useEffect(() => {
    const refresh = () => {
      setRoute(readLocation())
      setMenu(false)
    }
    window.addEventListener('popstate', refresh)
    window.addEventListener('hashchange', refresh)
    return () => {
      window.removeEventListener('popstate', refresh)
      window.removeEventListener('hashchange', refresh)
    }
  }, [])
  useEffect(() => {
    if (bundle) scrollToAnchor(hash)
  }, [bundle, hash, slug, locale])
  useEffect(() => {
    if (menu) search.current?.focus({ preventScroll: true })
  }, [menu])
  useEffect(() => { setQuery('') }, [locale])

  const ordered = useMemo(() => {
    const docs = bundle && documentsFor(bundle, locale)
    return docs ? [...docs].sort((a, b) => a.order - b.order) : []
  }, [bundle, locale])
  const term = query.trim().toLowerCase()
  const filtered = useMemo(() => {
    if (!term) return ordered
    const titles: Doc[] = []
    const contents: Doc[] = []
    for (const doc of ordered) {
      if (doc.title.toLowerCase().includes(term)) titles.push(doc)
      else if (doc.markdown.toLowerCase().includes(term)) contents.push(doc)
    }
    return [...titles, ...contents]
  }, [ordered, term])
  const groups = [...new Set(filtered.map(doc => doc.group))]
  const position = ordered.findIndex(doc => doc.slug === slug)
  const current = ordered[position]
  const previous = ordered[position - 1]
  const next = current && ordered[position + 1]

  if (failed) return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-700/60 px-4 py-3 text-sm text-amber-200">
    {t('docs.loadFailed')}
    <button type="button" className="min-h-11 px-3 font-semibold underline" onClick={() => {
      setFailed(false)
      setAttempt(value => value + 1)
    }}>{t('common.retry')}</button>
  </div>
  if (!bundle) return <div role="status" className="py-16 text-center text-gray-400">{t('docs.loading')}</div>

  const groupLabel = (group: string) => GROUP_KEYS[group] ? t(GROUP_KEYS[group]) : group
  const close = () => {
    setMenu(false)
    browse.current?.focus()
  }
  const clear = () => {
    setQuery('')
    search.current?.focus()
  }
  const select = (path: string) => {
    const target = new URL(path, location.origin)
    if (target.href !== location.href) history.pushState({}, '', target)
    setRoute(readLocation())
    setMenu(false)
    article.current?.focus({ preventScroll: true })
    if (!target.hash) window.scrollTo({ top: 0 })
    else if (target.hash === hash && target.pathname === pathname) scrollToAnchor(hash)
  }
  const followLink = (event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.defaultPrevented) return
    const href = (event.target as Element).closest('a')?.getAttribute('href')
    if (!href?.startsWith('/docs/')) return
    event.preventDefault()
    select(href)
  }
  return <div className="min-w-0">
    <div className="mb-3 flex items-center justify-between lg:hidden">
      <button type="button" ref={browse} aria-expanded={menu} aria-controls="docs-navigation"
        onClick={() => setMenu(!menu)} className="flex min-h-11 items-center gap-2 rounded-xl border border-gray-700 px-3 text-sm text-emerald-300">
        <Menu size={16}/>{t('docs.browse')}
      </button>
      {menu && <button type="button" onClick={close} className="grid size-11 place-items-center" aria-label={t('docs.closeNavigation')}><X size={18}/></button>}
    </div>
    <div className="lg:flex lg:items-start lg:gap-6">
      <aside id="docs-navigation" aria-label={t('docs.browse')} className={(menu ? 'block ' : 'hidden ') + 'mb-4 min-w-0 shrink-0 rounded-xl border border-gray-700/70 bg-gray-900 p-3 lg:sticky lg:top-24 lg:block lg:w-60 lg:border-0 lg:bg-transparent lg:p-0'}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            if (query) clear()
            else if (menu) close()
          }
        }}>
        <div className="relative mb-3">
          <Search size={16} className="pointer-events-none absolute left-3 top-3.5 text-gray-400"/>
          <input ref={search} aria-label={t('docs.searchLabel')} aria-controls="docs-results" autoComplete="off"
            className="min-h-11 w-full rounded-xl border border-gray-700 bg-gray-900 pl-9 pr-11 text-base outline-none focus:border-emerald-500 sm:text-sm"
            value={query} onChange={event => setQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && term && filtered[0]) select('/docs/' + filtered[0].slug)
            }} placeholder={t('docs.searchPlaceholder')} />
          {query && <button type="button" onClick={clear} className="absolute right-0 top-0 grid size-11 place-items-center text-gray-400 hover:text-white" aria-label={t('home.clearSearch')}><X size={16}/></button>}
        </div>
        <div id="docs-results" className="max-h-[48dvh] overflow-y-auto lg:max-h-[calc(100dvh-11rem)]">
          {!filtered.length && <p role="status" className="p-2 text-sm text-gray-400">{t('docs.noMatches')}</p>}
          {groups.map(group => <section key={group} className="mb-4">
            <h2 className="mb-1 px-2 text-xs font-semibold uppercase tracking-wider text-gray-400">{groupLabel(group)}</h2>
            {filtered.filter(doc => doc.group === group).map(doc => <button
              type="button" key={doc.slug} onClick={() => select('/docs/' + doc.slug)}
              aria-current={doc.slug === slug ? 'page' : undefined}
              className={'block min-h-11 w-full rounded-lg px-2 py-2 text-left text-sm lg:min-h-9 ' +
                (doc.slug === slug ? 'bg-emerald-400/10 font-semibold text-emerald-300' : 'text-gray-300 hover:bg-gray-800')}>
              {doc.title}
            </button>)}
          </section>)}
        </div>
      </aside>
      <section ref={article} tabIndex={-1} className="min-w-0 flex-1 py-3 focus-visible:outline-none lg:px-4" onClick={followLink}>
        {current ? <>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">{groupLabel(current.group)}</p>
          {current.slug === 'first-agent' && <GuideDownload/>}
          <Markdown key={locale + slug} markdown={current.markdown}/>
          <nav aria-label={t('docs.pages')} className="mt-10 grid gap-3 border-t border-gray-800 pt-5 sm:grid-cols-2">
            {previous && <button className="flex min-w-0 items-center gap-2 rounded-xl border border-gray-700 p-3 text-left text-sm text-gray-300 hover:border-emerald-600 hover:text-white"
              aria-label={t('docs.previous') + ' ' + previous.title} onClick={() => select('/docs/' + previous.slug)}>
              <ChevronLeft size={16} className="shrink-0"/><span><span className="block text-xs text-gray-400">{t('docs.previous')}</span>{previous.title}</span>
            </button>}
            {next && <button className="flex min-w-0 items-center justify-end gap-2 rounded-xl border border-gray-700 p-3 text-right text-sm text-gray-300 hover:border-emerald-600 hover:text-white sm:col-start-2"
              aria-label={t('docs.next') + ' ' + next.title} onClick={() => select('/docs/' + next.slug)}>
              <span><span className="block text-xs text-gray-400">{t('docs.next')}</span>{next.title}</span><ChevronRight size={16} className="shrink-0"/>
            </button>}
          </nav>
          <footer className="mt-5 text-xs text-gray-400">ThreadCells {bundle.version} · {t('docs.build')} {bundle.commit.slice(0, 12)}</footer>
        </> : <div>
          <h1 className="text-2xl font-semibold">{t('docs.notFound')}</h1>
          <p className="mt-2 text-gray-400">{t('docs.notPublished')}</p>
          <button className="mt-4 min-h-11 text-emerald-300 underline" onClick={() => select('/docs/overview')}>{t('docs.openStart')}</button>
        </div>}
      </section>
      {current && current.headings.length > 0 && <aside aria-label={t('docs.onPage')} className="sticky top-24 hidden max-h-[calc(100dvh-8rem)] w-44 shrink-0 overflow-y-auto xl:block">
        <p className="mb-2 text-xs uppercase text-gray-400">{t('docs.onPage')}</p>
        {current.headings.map((heading, index) => <a className="block py-1.5 text-xs text-gray-400 hover:text-emerald-300"
          style={{ paddingLeft: Math.max(0, (Number(heading.level) - 2) * 8) }} href={'#' + heading.anchor} key={index}>{heading.text}</a>)}
      </aside>}
    </div>
  </div>
}
