import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DocsPanel } from '../components/DocsPanel'
import { I18nProvider, useI18n } from '../i18n'

const bundle = { product: 'ThreadCells', version: '0.1.0a1', commit: 'abcdef0123456789', documents: [
  { slug: 'getting-started', group: 'Getting started', order: 1, title: 'Quick setup', markdown: '# Quick setup\n\nUse `threadcells`.\n\n```bash\nthreadcells --help\n```', headings: [] },
  { slug: 'security-model', group: 'Safety', order: 2, title: 'Security model', markdown: '# Security model\n\n**No raw HTML.**\n\n| State | Meaning |\n| --- | --- |\n| Safe | Escaped |\n\n1. Inspect\n2. Verify\n\n<script>alert(1)</script>', headings: [] },
] }
bundle.documents[0].markdown += '\n\n![Live ThreadCells Home](/media/screenshots/threadcells-home.webp)\n\n**[Windows installer](https://example.org/setup.exe)**\n\n![Choose a folder](/media/screenshots/windows-installer.png)\n\n![Untrusted](/media/screenshots/other.png)'

describe('DocsPanel', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('recovers from HTTP and malformed bundle failures instead of leaving the loading state visible', async () => {
    history.replaceState({}, '', '/docs/getting-started')
    const load = vi.fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ locales: { en: [{}] } }) })
      .mockResolvedValueOnce({ ok: true, json: async () => bundle })
    vi.stubGlobal('fetch', load)
    render(<DocsPanel />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('heading', { name: 'Quick setup' })).toBeVisible()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(load).toHaveBeenCalledTimes(3)
  })

  it('copies angle brackets unchanged and reports blocked clipboard access', async () => {
    history.replaceState({}, '', '/docs/getting-started')
    const text = 'threadcells run <profile>\ncat < input > output'
    const markdown = '# Quick setup\n\n```bash\n' + text + '\n```'
    const value = { ...bundle, documents: [{ ...bundle.documents[0], markdown }] }
    const writeText = vi.fn().mockRejectedValueOnce(new Error('blocked')).mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => value }))
    render(<DocsPanel />)
    const button = await screen.findByRole('button', { name: 'Copy code' })
    expect(document.querySelector('pre code')?.textContent).toBe(text)
    fireEvent.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not copy')
    expect(window.getSelection()?.toString()).toBe(text)
    fireEvent.click(button)
    expect(await screen.findByText('Copied!')).toBeVisible()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(writeText).toHaveBeenLastCalledWith(text)
  })

  it('follows a packaged guide link without leaving the reader or fetching a second copy', async () => {
    history.replaceState({}, '', '/docs/getting-started')
    vi.stubGlobal('scrollTo', vi.fn())
    const value = {
      ...bundle,
      documents: [
        { ...bundle.documents[0], markdown: '# Quick setup\n\n[Start a session](/docs/first-agent)' },
        { slug: 'first-agent', group: 'Getting started', order: 2, title: 'First agent', markdown: '# First agent', headings: [] },
      ],
    }
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => value })
    vi.stubGlobal('fetch', fetch)
    render(<DocsPanel />)
    const link = await screen.findByRole('link', { name: 'Start a session' })
    expect(link).not.toHaveAttribute('target')
    fireEvent.click(link)
    expect(location.pathname).toBe('/docs/first-agent')
    expect(await screen.findByRole('heading', { name: 'First agent' })).toBeVisible()
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('keeps wrapped list text in the same item and lets keyboard users scroll tables', async () => {
    history.replaceState({}, '', '/docs/resource-model')
    const markdown = '# Resources\n- **CRITICAL:** includes the\n  `DISK_CRITICAL` reason.\n| Status | Detail |\n| --- | --- |\n| RED | Full |\n## More'
    const value = { ...bundle, documents: [{ ...bundle.documents[0], slug: 'resource-model', markdown }] }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => value }))
    render(<DocsPanel />)
    expect(await screen.findByRole('listitem')).toHaveTextContent('CRITICAL: includes the DISK_CRITICAL reason.')
    expect(screen.getByRole('table').parentElement).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('heading', { name: 'More' })).toBeVisible()
  })

  it('uses a single keyboard-searchable navigation, reports no matches and follows browser history', async () => {
    history.replaceState({}, '', '/docs/getting-started')
    vi.stubGlobal('scrollTo', vi.fn())
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => bundle }))
    render(<DocsPanel />)
    const menu = await screen.findByRole('button', { name: 'Browse docs' })
    fireEvent.click(menu)
    const search = screen.getByLabelText('Search documentation')
    expect(search).toHaveFocus()
    fireEvent.change(search, { target: { value: 'unmatched' } })
    expect(screen.getByRole('status')).toHaveTextContent('No guides match')
    fireEvent.keyDown(search, { key: 'Escape' })
    expect(search).toHaveValue('')
    fireEvent.change(search, { target: { value: '  SECURITY  ' } })
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(menu).toHaveAttribute('aria-expanded', 'false')
    expect(location.pathname).toBe('/docs/security-model')
    expect(screen.getByRole('heading', { name: 'Security model' })).toBeVisible()
    fireEvent.click(menu)
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(search).toHaveFocus()
    fireEvent.keyDown(search, { key: 'Escape' })
    expect(menu).toHaveFocus()
    history.back()
    await screen.findByRole('heading', { name: 'Quick setup' })
    history.forward()
    await screen.findByRole('heading', { name: 'Security model' })
  })

  it('renders only a packaged document, searches it, and deep-links without raw HTML', async () => {
    history.replaceState({}, '', '/docs/getting-started')
    vi.stubGlobal('scrollTo', vi.fn())
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => bundle }))
    render(<DocsPanel />)
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Quick setup' })).toBeInTheDocument())
    expect(screen.getByText('threadcells --help')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Live ThreadCells Home' })).toHaveAttribute('src', '/media/screenshots/threadcells-home.webp')
    const installer = screen.getByRole('link', { name: 'Windows installer' })
    expect(installer).toHaveAttribute('href', 'https://example.org/setup.exe')
    expect(installer.closest('strong')).not.toBeNull()
    expect(screen.getByRole('img', { name: 'Choose a folder' })).toHaveAttribute('src', '/media/screenshots/windows-installer.png')
    expect(screen.queryByRole('img', { name: 'Untrusted' })).toBeNull()
    const zoom = screen.getByRole('link', { name: 'Open “Live ThreadCells Home” at full size in a new tab' })
    expect(zoom).toHaveAttribute('href', '/media/screenshots/threadcells-home.webp')
    expect(zoom).toHaveAttribute('target', '_blank')
    expect(document.querySelector('script')).toBeNull()
    fireEvent.change(screen.getByLabelText('Search documentation'), { target: { value: 'security' } })
    expect(screen.getByRole('button', { name: 'Security model' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Security model' }))
    expect(location.pathname).toBe('/docs/security-model')
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByRole('list')).toBeInTheDocument()
    expect(screen.getByText('No raw HTML.').tagName).toBe('STRONG')
    expect(screen.getByRole('button', { name: /previous quick setup/i })).toBeInTheDocument()
  })

  it('renders en and ru from the same packaged slug and preserves its URL and anchor on locale switch', async () => {
    const localizedBundle = {
      schema: 2,
      product: 'ThreadCells',
      version: '1.1.0b0',
      commit: 'abcdef0123456789',
      locales: {
        en: [{ slug: 'getting-started', group: 'Getting started', order: 1, title: 'Quick setup', markdown: '# Quick setup\n\nEnglish body.', headings: [] }],
        ru: [{ slug: 'getting-started', group: 'Getting started', order: 1, title: 'Быстрый старт', markdown: '# Быстрый старт\n\nРусский текст.', headings: [] }],
      },
    }
    function Switcher() {
      const { setLocale } = useI18n()
      return <button type="button" onClick={() => setLocale('ru')}>Русский</button>
    }
    localStorage.clear()
    history.replaceState({}, '', '/docs/getting-started#install')
    vi.stubGlobal('scrollTo', vi.fn())
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => localizedBundle }))
    render(<I18nProvider><Switcher/><DocsPanel /></I18nProvider>)
    await screen.findByRole('heading', { name: 'Quick setup' })

    fireEvent.click(screen.getByRole('button', { name: 'Русский' }))
    expect(await screen.findByRole('heading', { name: 'Быстрый старт' })).toBeInTheDocument()
    expect(screen.getByText('Русский текст.')).toBeInTheDocument()
    expect(location.pathname).toBe('/docs/getting-started')
    expect(location.hash).toBe('#install')
  })
})
