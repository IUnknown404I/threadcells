import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { startStaticServer } from './static-server.mjs'

const basePath = process.env.BASE_PATH ?? process.env.NEXT_PUBLIC_BASE_PATH ?? ''
const evidenceDir = process.env.WEBSITE_LOCALE_EVIDENCE_DIR || path.join(tmpdir(), 'threadcells-locale-evidence')
const locales = [
  { locale: 'en', prefix: '', lang: 'en' },
  { locale: 'ru', prefix: '/ru', lang: 'ru' },
  { locale: 'zh-CN', prefix: '/zh-CN', lang: 'zh-CN' },
  { locale: 'es', prefix: '/es', lang: 'es' },
  { locale: 'pt-BR', prefix: '/pt-BR', lang: 'pt-BR' },
  { locale: 'de', prefix: '/de', lang: 'de' },
  { locale: 'ja', prefix: '/ja', lang: 'ja' },
]
const viewportDefinitions = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'tablet', width: 834, height: 1112 },
  { name: 'desktop', width: 1440, height: 960 },
]
const selectedViewport = process.env.WEBSITE_LOCALE_VIEWPORT
const guideSlugs = ['getting-started', 'first-agent', 'installation', 'providers', 'housekeeping']

if (!selectedViewport) {
  for (const viewport of viewportDefinitions) {
    const child = spawnSync(process.execPath, [process.argv[1]], {
      env: { ...process.env, WEBSITE_LOCALE_VIEWPORT: viewport.name },
      stdio: 'inherit',
    })
    if (child.status !== 0) process.exit(child.status ?? 1)
  }
  console.log(JSON.stringify({ locales: locales.length, viewports: viewportDefinitions.length, routes: locales.length * viewportDefinitions.length * (1 + guideSlugs.length), evidenceDir, basePath }))
  process.exit(0)
}

const viewports = viewportDefinitions.filter(viewport => viewport.name === selectedViewport)
assert.equal(viewports.length, 1, `unknown viewport: ${selectedViewport}`)

await mkdir(evidenceDir, { recursive: true })
const server = await startStaticServer({ basePath })
const downloads = await (await fetch(server.origin + '/downloads.json')).json()
let browser

async function assertLocalizedPage(page, route, lang, label) {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const response = await page.goto(`${server.origin}${route}`)
  assert(response?.ok(), `${label} returned ${response?.status()}`)
  await page.waitForFunction(expected => document.documentElement.dataset.threadcellsDocumentLanguage === expected, lang)
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await page.locator('html').getAttribute('lang'), lang, `${label} html lang`)
  assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1, `${label} has one h1`)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, `${label} has no horizontal overflow`)
  assert.equal(await page.locator('link[rel="canonical"]').count(), 1, `${label} has one canonical`)
  assert.equal(await page.locator('link[rel="alternate"][hreflang]').count(), locales.length, `${label} has every hreflang`)
  assert.equal(await page.locator('.language-menu [role="menuitem"]').count(), locales.length, `${label} has every locale selector entry`)
  assert.deepEqual(errors, [], `${label} has no page errors`)
}

async function assertCaptureSize(capture, label) {
  assert.equal(await capture.count(), 1, label)
  await capture.scrollIntoViewIfNeeded()
  const { declared, actual } = await capture.evaluate(async image => {
    await image.decode()
    return {
      declared: ['width', 'height'].map(key => Number(image.getAttribute(key))),
      actual: [image.naturalWidth, image.naturalHeight],
    }
  })
  assert.deepEqual(declared, actual, label)
}

try {
  let routes = 0
  for (const viewport of viewports) {
    for (const { locale, prefix, lang } of locales) {
      browser = await chromium.launch({ headless: true, args: ['--disable-gpu'] })
      const context = await browser.newContext({ viewport, colorScheme: 'dark' })
      const page = await context.newPage()
      try {
        await assertLocalizedPage(page, prefix, lang, `${locale} landing ${viewport.name}`)
        const mesh = page.locator('.hero [data-mesh]')
        await mesh.getByRole('button').waitFor()
        const labelsFit = await mesh.evaluate(figure => {
          const bounds = figure.getBoundingClientRect()
          const boxes = [...figure.querySelectorAll('[data-node] > span, button')].map(item => item.getBoundingClientRect())
          return boxes.every((a, i) => a.left >= bounds.left && a.right <= bounds.right &&
            a.top >= bounds.top && a.bottom <= bounds.bottom &&
            boxes.every((b, j) => i === j || a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom))
        })
        assert(labelsFit, `${locale} ${viewport.name} keeps agent labels and controls separate`)
        assert.equal(await page.locator('main').getAttribute('lang'), lang, `${locale} landing main language`)
        assert.equal(await page.locator('.language-menu [aria-current="page"]').getAttribute('hreflang'), lang, `${locale} landing selector state`)
        const docs = `${basePath}${prefix}/docs`
        assert.equal(await page.locator('.hero .button-primary').getAttribute('href'), '#get-started')
        assert.equal(await page.locator('#how-it-works a').getAttribute('href'), `${docs}/first-agent`)
        const app = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent())
        assert.deepEqual(app.operatingSystem, ['Linux', 'Windows 11 x64'])
        assert.equal(app.softwareVersion, downloads.version)
        assert.equal(app.releaseNotes, downloads.release_url)
        assert.deepEqual(app.downloadUrl, [downloads.windows.url, downloads.linux.url])
        assert.equal(await page.locator('.team-section a').getAttribute('href'), docs + '/profiles')
        assert.match(await page.locator('.team-section').innerText(), /UX\/UI/)
        assert.match(await page.locator('.preview-grid').innerText(), /Ollama/)
        const guides = page.locator('.start-guides a[download]')
        assert.equal(await guides.count(), 2)
        assert.equal(await guides.first().getAttribute('hreflang'), locale === 'ru' ? 'ru' : 'en')
        for (const language of ['en', 'ru']) {
          assert.equal(await page.locator(`.start-guides a[hreflang="${language}"]`).getAttribute('href'),
            `${basePath}/threadcells-start-${language}.pdf`)
        }
        assert.match(await page.locator('.hero-lede').innerText(), /Windows x64/)
        const windowsGuide = page.locator('#get-started a').filter({ hasText: 'Windows x64' })
        assert.equal(await windowsGuide.getAttribute('href'), `${docs}/installation`)
        for (const platform of ['windows', 'linux']) {
          await page.locator(`.platform-picker input[value="${platform}"]`).check()
          const panel = page.locator(`.${platform}-download`)
          assert(await panel.isVisible())
          if (platform === 'windows') {
            await assertCaptureSize(panel.locator('img[src$="/windows-installer.png"]'), `${locale} installer preview`)
          }
          assert.equal(await panel.locator('.button').getAttribute('href'), downloads[platform].url)
          assert.equal(await panel.locator('.download-actions a').last().getAttribute('href'), downloads[platform].sha256_url)
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
        }
        assert.match(await page.locator('.linux-download h3').first().innerText(), /Linux/)
        assert.equal(await page.locator('#get-started .host-check a').getAttribute('href'), `${docs}/getting-started`)
        const startupCommands = await page.locator('#get-started pre code').textContent()
        assert.match(startupCommands, /python3 scripts\/quickstart\.py$/)
        const headings = await page.locator('main h1, main h2, main h3, .workflow-steps li').allTextContents()
        for (const heading of headings) assert.doesNotMatch(heading.trim(), /(?:[.。]$|—|^0\d\s)/, `${locale}: ${heading}`)
        const footerLogo = page.locator('.footer-brand img')
        assert((await footerLogo.getAttribute('src'))?.endsWith('/threadcells-logo-horizontal-true-black.webp'), `${locale} footer uses true-black asset`)
        await page.locator('.platform-picker input[value="windows"]').check()
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
        await page.screenshot({ path: path.join(evidenceDir, `${locale}-landing-${viewport.name}.png`), animations: 'disabled' })
        await footerLogo.scrollIntoViewIfNeeded()
        await footerLogo.evaluate(image => image.decode())
        assert.equal(await footerLogo.evaluate(image => image.complete && image.naturalWidth > 0), true, `${locale} footer logo loads`)
        routes += 1

        for (const slug of guideSlugs) {
          const route = `${prefix}/docs/${slug}`
          await assertLocalizedPage(page, route, lang, `${locale} ${slug} ${viewport.name}`)
          if (slug === 'installation' || slug === 'providers') {
            const name = slug === 'installation' ? 'windows-installer.png' : 'provider-connections.png'
            const capture = page.locator(`.docs-article img[src="${basePath}/media/${name}"]`)
            await assertCaptureSize(capture, `${locale} ${slug} includes ${name}`)
          }
          if (slug === 'getting-started') {
            assert.equal(await page.locator('.docs-article pre code').first().textContent(), startupCommands)
            assert.equal(await page.locator('.docs-pagination a').last().getAttribute('href'), `${docs}/first-agent`)
          }
          if (slug === 'installation') {
            const article = await page.locator('.docs-article').innerText()
            assert.match(article, /Windows 11 x64/)
            assert.match(article, /Git [^\n]{2,6} Windows/)
            assert.match(article, /PowerShell/)
          }
          if (slug === 'first-agent') {
            const article = await page.locator('.docs-article').innerText()
            const commands = await page.locator('.docs-article code[data-language="powershell"]').allTextContents()
            assert.equal(commands.length, 2)
            assert.match(commands[0], /git init -q \$project/)
            assert.match(commands[1], /Read-Host "Workspace path"/)
            assert(article.includes(locale === 'ru' ? 'Скопировать путь к рабочей папке' : 'Copy workspace path'))
            assert(article.includes(locale === 'ru' ? 'Переслать результат' : 'Forward result'))
            assert(article.includes('Assign') && article.includes('Handoff'))
          }
          assert.equal(await page.locator('.language-menu a').count(), locales.length, `${locale} ${slug} same-slug selector`)
          for (const target of locales) {
            const expected = `${basePath}${target.prefix}/docs/${slug}` || '/docs/' + slug
            const href = await page.locator(`.language-menu a[hreflang="${target.lang}"]`).getAttribute('href')
            assert.equal(href?.replace(/\/$/, ''), expected.replace(/\/$/, ''), `${locale} ${slug} preserves slug for ${target.locale}`)
          }
          await page.screenshot({ path: path.join(evidenceDir, `${locale}-${slug}-${viewport.name}.png`), animations: 'disabled' })
          routes += 1
        }
      } finally {
        if (browser.isConnected()) {
          await context.close()
          await browser.close()
        }
        browser = undefined
      }
    }
  }
  console.log(JSON.stringify({ locales: locales.length, viewports: viewports.length, routes, evidenceDir, basePath }))
} finally {
  await browser?.close()
  await server.close()
}
