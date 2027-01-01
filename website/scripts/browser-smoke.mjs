import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { startStaticServer } from './static-server.mjs'

const basePath = process.env.BASE_PATH ?? process.env.NEXT_PUBLIC_BASE_PATH ?? ''
const evidenceDir = process.env.WEBSITE_EVIDENCE_DIR || path.join(tmpdir(), 'threadcells-website-evidence')
const verificationFile = 'googlee9d638a5abf39da9.html'
const verificationBody = `google-site-verification: ${verificationFile}`
const verificationToken = 'AWUVlfzo2OLGNrlvn0Ji59Lsn5bqA0Moh6lrtiS6zkc'
await mkdir(evidenceDir, { recursive: true })
const server = await startStaticServer({ basePath })
let browser

async function assertPage(page, route, viewportName) {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const response = await page.goto(`${server.origin}${route}`)
  assert(response?.ok(), `${viewportName} ${route} returned ${response?.status()}`)
  await page.waitForFunction(() => !!document.documentElement.dataset.threadcellsDocumentLanguage)
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1, `${viewportName} ${route} has one h1`)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, `${viewportName} ${route} has no horizontal overflow`)
  assert.deepEqual(errors, [], `${viewportName} ${route} page errors`)
}

try {
  browser = await chromium.launch({ headless: true })
  const verificationUrl = `${server.origin}/${verificationFile}`
  const verificationResponse = await fetch(verificationUrl, { redirect: 'manual' })
  assert.equal(verificationResponse.status, 200, 'Google verification file returns 200')
  assert.equal(verificationResponse.redirected, false, 'Google verification file does not redirect')
  assert.equal(verificationResponse.url, verificationUrl, 'Google verification file keeps the exact URL')
  assert.equal(await verificationResponse.text(), verificationBody, 'Google verification file has the exact issued body')

  const discoveryContext = await browser.newContext({ viewport: { width: 1440, height: 960 } })
  const discoveryPage = await discoveryContext.newPage()
  const landingResponse = await discoveryPage.goto(server.origin, { waitUntil: 'networkidle' })
  assert.equal(landingResponse?.status(), 200, 'landing page returns 200')
  assert.equal(await discoveryPage.locator(`meta[name="google-site-verification"][content="${verificationToken}"]`).count(), 1, 'landing head has the exact Google verification meta tag')
  assert.equal(await discoveryPage.locator('meta[name="robots"][content*="noindex" i]').count(), 0, 'landing page is not marked noindex')
  assert.equal(await discoveryPage.locator('link[rel="canonical"]').count(), 1, 'landing page has one canonical URL')
  const canonical = await discoveryPage.locator('link[rel="canonical"]').getAttribute('href')
  assert.equal(new URL(canonical).href, 'https://iunknown404i.github.io/threadcells/', 'landing canonical is the public Pages URL')
  const sitemapResponse = await fetch(`${server.origin}/sitemap.xml`)
  const release = await (await fetch(`${server.origin}/downloads.json`)).json()
  const index = await (await fetch(`${server.origin}/llms.txt`)).text()
  for (const target of [
    ...['docs/installation/', 'docs/providers/', 'docs/profiles/', 'downloads.json', 'threadcells-start-ru.pdf', 'threadcells-start-en.pdf'].map(path => new URL(path, canonical).href),
    release.release_url, release.windows.url, release.linux.url, release.windows.sha256_url, release.linux.sha256_url,
  ]) assert(index.includes(`(${target})`), `llms.txt includes ${target}`)
  for (const language of ['en', 'ru']) {
    const pdf = await fetch(`${server.origin}/threadcells-start-${language}.pdf`)
    assert.equal(pdf.status, 200)
    assert.equal(pdf.headers.get('content-type'), 'application/pdf')
    assert.equal(Buffer.from(await pdf.arrayBuffer()).toString('ascii', 0, 5), '%PDF-')
  }
  assert.equal(sitemapResponse.status, 200, 'sitemap returns 200')
  const sitemap = await sitemapResponse.text()
  const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1])
  assert(sitemapUrls.length > 1, 'sitemap contains public routes')
  for (const value of sitemapUrls) {
    const url = new URL(value)
    assert.equal(url.origin, 'https://iunknown404i.github.io', `sitemap URL uses public origin: ${value}`)
    assert(url.pathname.startsWith('/threadcells'), `sitemap URL uses Pages base path: ${value}`)
  }
  await discoveryContext.close()

  const results = []
  for (const viewport of [
    { name: 'narrow', width: 320, height: 680 },
    { name: 'mobile', width: 390, height: 844 },
    { name: 'tablet', width: 834, height: 1112 },
    { name: 'desktop', width: 1440, height: 960 },
    { name: 'wide', width: 1728, height: 1117 },
  ]) {
    const context = await browser.newContext({ viewport, colorScheme: 'dark', hasTouch: viewport.width <= 834, isMobile: viewport.width <= 834 })
    const page = await context.newPage()
    await assertPage(page, '', viewport.name)
    const language = page.locator('.language-menu summary')
    await language.press('ArrowDown')
    assert.equal(await page.locator('.language-menu a:focus').getAttribute('hreflang'), 'en')
    await page.keyboard.press('End')
    assert.equal(await page.locator('.language-menu a:focus').getAttribute('hreflang'), 'ja')
    await page.keyboard.press('Escape')
    assert(await language.evaluate(node => node === document.activeElement))
    await language.evaluate(node => node.blur())

    const mesh = page.locator('.hero [data-mesh]')
    const animation = mesh.getByRole('button')
    await animation.waitFor()
    assert.equal(await mesh.locator('[data-node]').count(), 5)
    assert.equal(await page.locator('.hero .product-shot').count(), 0)
    assert.equal(await animation.getAttribute('aria-label'), 'Pause animation')
    const snapshot = () => mesh.locator('canvas').evaluate(canvas => canvas.toDataURL())
    if (viewport.width === 390) await animation.tap()
    else await animation.press('Space')
    await mesh.getByRole('button', { name: 'Play animation' }).waitFor()
    const frozen = await snapshot()
    await page.waitForTimeout(100)
    assert(frozen === await snapshot(), 'pause freezes the entire canvas')
    await animation.press('Enter')
    await mesh.getByRole('button', { name: 'Pause animation' }).waitFor()
    await page.waitForTimeout(150)
    assert(frozen !== await snapshot(), 'resume advances the animation')
    // Check the initial source before resizing for the navigation tests.
    // A browser may retain the higher-resolution image after a resize.
    const productImage = page.locator('.experience img[alt^="ThreadCells Home showing"]')
    const previewName = viewport.width <= 560 ? '/threadcells-home-small.webp' : '/media/screenshots/threadcells-home.webp'
    await productImage.scrollIntoViewIfNeeded()
    await productImage.evaluate(image => image.decode())
    assert(await productImage.evaluate((image, suffix) => image.naturalWidth > 0 && image.currentSrc.endsWith(suffix), previewName), `${viewport.name} loads the expected preview`)
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    assert.equal(await page.locator('.hero .button-primary').getAttribute('href'), '#get-started')
    assert.equal(await page.getByRole('link', { name: 'Watch demo' }).getAttribute('href'), '#demo')
    assert.equal(await page.locator('.product-shot').count(), 8)
    assert.equal(await page.locator('.product-shot figcaption').filter({ hasText: 'Sample data' }).count(), 2)
    assert.match(await page.locator('.experience .split-heading p').innerText(), /sample data/)
    assert.equal(await page.locator('#how-it-works a').getAttribute('href'), `${basePath}/docs/first-agent`)
    const platforms = page.locator('.platform-picker input')
    assert(await platforms.first().isChecked())
    await platforms.first().focus()
    await page.keyboard.press('ArrowRight')
    assert(await page.locator('.linux-download').isVisible())
    assert.equal(await page.locator('.host-check a').getAttribute('href'), `${basePath}/docs/getting-started`)
    const startupCommands = await page.locator('#get-started pre code').textContent()
    assert.match(startupCommands, /scripts\/quickstart\.py --check &&\npython3 scripts\/quickstart\.py$/)
    assert(await page.locator('#get-started pre').evaluate(pre => pre.scrollWidth <= pre.clientWidth), 'startup commands fit without horizontal scrolling')
    await page.keyboard.press('ArrowLeft')
    assert(await page.locator('.windows-download').isVisible())
    const demo = page.locator('#demo video')
    const demoState = await demo.evaluate(video => ({
      autoplay: video.autoplay,
      muted: video.muted,
      loop: video.loop,
      playsInline: video.playsInline,
      sources: Array.from(video.querySelectorAll('source')).map(source => source.getAttribute('src')),
    }))
    assert.deepEqual(
      { autoplay: demoState.autoplay, muted: demoState.muted, loop: demoState.loop, playsInline: demoState.playsInline },
      { autoplay: false, muted: true, loop: true, playsInline: true },
      `${viewport.name} demo stays user-initiated, muted, looped, and playsinline`,
    )
    assert.equal(demoState.sources.length, 2, `${viewport.name} demo has WebM and MP4 sources`)
    if (viewport.width === 390) {
      const playFrame = async () => demo.evaluate(async video => {
        await video.play()
        video.pause()
        return [video.videoWidth, video.videoHeight]
      })
      await page.getByRole('link', { name: 'Watch demo' }).tap()
      await page.waitForURL(/#demo$/)
      assert.deepEqual(await playFrame(), [1440, 960])
      await page.getByRole('button', { name: 'Phone', exact: true }).tap()
      assert.equal(await demo.evaluate(video => video.paused && !video.autoplay), true)
      assert.deepEqual(await playFrame(), [390, 844])
      await page.getByRole('button', { name: 'Desktop', exact: true }).tap()
      assert.equal(await demo.evaluate(video => video.paused), true)
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    }
    assert.equal(await page.getByRole('link', { name: 'ThreadCells · GitHub' }).getAttribute('href'), 'https://github.com/IUnknown404I/threadcells', `${viewport.name} uses the official repository`)
    const footer = page.locator('footer')
    assert.equal(await footer.getByRole('link', { name: 'ThreadCells home' }).getAttribute('href'), `${basePath}/#top`, `${viewport.name} footer brand uses the Pages-aware landing root`)
    assert.equal(await footer.getByRole('link', { name: 'Docs' }).getAttribute('href'), `${basePath}/docs`, `${viewport.name} footer Docs uses the Pages-aware public route`)
    assert.equal(await footer.getByRole('link', { name: /GitHub/ }).getAttribute('href'), 'https://github.com/IUnknown404I/threadcells', `${viewport.name} footer uses the official repository`)

    if (viewport.width > 560) {
      assert.equal(await page.locator('.desktop-brand .brand-name').textContent(), 'ThreadCells', `${viewport.name} uses the current public brand`)
      assert.equal(await page.locator('.desktop-brand').isVisible(), true, `${viewport.name} brand is visible`)
    } else {
      assert.equal(await page.locator('.mobile-brand').isVisible(), true, 'mobile keeps compact canonical branding')
      assert.equal(await page.locator('.header-github-link').isVisible(), true, 'mobile keeps GitHub in the header')
    }

    if (viewport.width <= 1100) {
      const toggle = page.getByRole('button', { name: 'Primary navigation' })
      await toggle.tap()
      const menu = page.getByRole('navigation', { name: 'Primary navigation' })
      assert.equal(await menu.getByRole('link').count(), viewport.width <= 834 ? 5 : 4)
      await toggle.press('ArrowDown')
      await page.waitForFunction(() => document.activeElement === document.querySelector('#primary-links > a'))
      await page.keyboard.press('End')
      await page.waitForFunction(() => document.activeElement === Array.from(document.querySelectorAll('#primary-links > a')).filter(a => a.offsetWidth).at(-1))
      if (viewport.width <= 834) {
        assert.equal(await menu.getByRole('link', { name: 'Docs' }).getAttribute('href'), `${basePath}/docs`)
      }
      await page.keyboard.press('Escape')
      assert.equal(await menu.isVisible(), false)
      assert.equal(await toggle.evaluate(node => node === document.activeElement), true)
      await toggle.tap()
      if (viewport.width === 320) {
        await page.setViewportSize({ width: 568, height: 320 })
        assert(await menu.evaluate(node => node.scrollHeight <= node.clientHeight), 'all labels fit on a landscape phone')
      }
      await page.setViewportSize({ width: 1440, height: 960 })
      await page.waitForFunction(() => document.querySelector('.primary-menu button')?.getAttribute('aria-expanded') === 'false')
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      assert.equal(await menu.isVisible(), false, 'closing mobile navigation survives a wide layout')
      await toggle.tap()
      await menu.getByRole('link', { name: 'Get started' }).tap()
      await page.waitForURL(/#get-started$/)
      assert.equal(await menu.isVisible(), false)
      await page.waitForFunction(() => Math.abs(document.querySelector('#get-started').getBoundingClientRect().top - 80) <= 1)
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    }

    await page.screenshot({ path: path.join(evidenceDir, `landing-${viewport.name}.png`), animations: 'disabled' })

    const screenshotTrigger = page.getByRole('button', { name: /Click to expand: ThreadCells Home showing/ })
    await screenshotTrigger.scrollIntoViewIfNeeded()
    await screenshotTrigger.click()
    const dialog = page.getByRole('dialog', { name: /Expanded screenshot: ThreadCells Home showing/ })
    await dialog.waitFor({ state: 'visible' })
    await dialog.locator('img').evaluate(image => image.decode())
    assert.equal(await dialog.locator('img').evaluate(image => image.naturalWidth), 1440, 'lightbox retains the native capture')
    assert.equal(await page.evaluate(() => document.body.style.overflow), 'hidden', `${viewport.name} lightbox locks background scrolling`)
    if (viewport.width < 1440) {
      await dialog.getByRole('button', { name: '100%' }).click()
      assert.equal(await dialog.locator('img').evaluate(image => image.clientWidth), 1440)
      assert.equal(await dialog.getByRole('region').evaluate(area => area.scrollWidth > area.clientWidth), true, 'full resolution image can be panned')
      await dialog.getByRole('button', { name: '100%' }).click()
      assert.equal(await dialog.getByRole('region').evaluate(area => area.scrollWidth <= area.clientWidth), true, 'fit restores the full picture')
    }
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await page.waitForFunction(element => document.activeElement === element, await screenshotTrigger.elementHandle())
    assert.equal(await screenshotTrigger.evaluate(element => document.activeElement === element), true, `${viewport.name} lightbox restores focus`)

    if (viewport.width <= 390) {
      await page.locator('#control-plane .screenshot-trigger').tap()
      const history = page.getByRole('dialog')
      await history.locator('img').evaluate(image => image.decode())
      await history.getByRole('button', { name: '100%' }).tap()
      const view = history.getByRole('region')
      const start = await view.evaluate(element => element.scrollLeft)
      assert(start >= 740 && start <= 800, 'zoom opens the history drawer instead of the obscured background')
      await page.keyboard.press('ArrowRight')
      assert(await view.evaluate(element => element.scrollLeft) > start, 'arrow keys pan the screenshot')
      await history.getByRole('button', { name: 'Fit to window' }).tap()
      assert(await view.evaluate(element => element.scrollWidth <= element.clientWidth))
      const fitted = await history.locator('img').boundingBox()
      await history.locator('img').tap({ position: { x: fitted.width * .75, y: fitted.height * .5 } })
      assert(await view.evaluate(element => Math.abs((element.scrollLeft + element.clientWidth / 2) / element.scrollWidth - .75) < .02), 'zoom follows a tap on the image')
      await page.keyboard.press('Escape')
      await history.waitFor({ state: 'hidden' })
    }

    for (const route of ['/docs', '/docs/overview', '/docs/remote-access', '/docs/troubleshooting', '/docs/getting-started']) {
      await assertPage(page, route, viewport.name)
      if (route === '/docs') {
        assert.deepEqual(await page.locator('.docs-start-path a').evaluateAll(items => items.map(item => item.getAttribute('href'))),
          [`${basePath}/docs/getting-started`, `${basePath}/docs/first-agent`])
      }
      const imageName = route === '/docs' ? 'index' : route.split('/').pop()
      await page.screenshot({ path: path.join(evidenceDir, `docs-${imageName}-${viewport.name}.png`), animations: 'disabled' })
    }
    if (viewport.width <= 834) await page.getByText('Browse docs', { exact: true }).tap()
    const search = page.getByRole('searchbox')
    await search.fill('no-such-article')
    await page.getByRole('status').filter({ hasText: 'No matching articles.' }).waitFor()
    await search.fill('access remote')
    assert.equal(await page.locator('.docs-navigation:visible a[href$="/docs/remote-access"]').count(), 1)
    if (viewport.width <= 834) await page.getByText('Browse docs', { exact: true }).tap()
    if (viewport.width <= 1100) {
      await page.locator('.docs-mobile-outline summary').tap()
      await page.locator('.docs-mobile-outline a').first().tap()
      await page.waitForFunction(() => document.querySelector(':target')?.getBoundingClientRect().top >= 62)
    }
    const block = page.locator('.docs-code-block').first()
    assert.equal(await block.locator('code').textContent(), startupCommands, 'landing and quick setup run the same commands')
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async value => { window.copiedText = value } },
    }))
    await block.getByRole('button', { name: 'Copy', exact: true }).click()
    await block.getByText('Copied', { exact: true }).waitFor()
    assert.equal(await page.evaluate(() => window.copiedText), await block.locator('code').textContent())
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
    await block.getByRole('button').click()
    await block.getByText('Copy manually').waitFor()
    assert.equal(await page.evaluate(() => window.getSelection()?.toString()), await block.locator('code').textContent())
    await page.locator('.docs-pagination a').last().click()
    await page.waitForURL(/\/docs\/first-agent\/?$/)
    await page.getByRole('heading', { level: 1, name: 'Your first project and agent' }).waitFor()
    assert((await page.locator('.docs-article').innerText()).includes('Forward result'))
    if (viewport.width <= 834) await page.getByText('Browse docs', { exact: true }).tap()
    await search.fill('forward result')
    const section = page.locator('.docs-navigation:visible a[href$="#forward-a-saved-text-result"]')
    assert.equal(await section.count(), 1, 'a heading search links directly to forwarding instructions')
    await search.press('ArrowDown')
    assert(await section.evaluate(link => link === document.activeElement))
    await search.fill('workflows-and-results')
    await search.press('Escape')
    assert.equal(await search.inputValue(), '')
    await search.fill('workflows-and-results')
    await search.press('Enter')
    await page.waitForURL(/\/docs\/workflows-and-results\/?$/)
    results.push(viewport)
    await context.close()
  }

  const reduced = await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce' })
  const reducedPage = await reduced.newPage()
  await reducedPage.goto(server.origin, { waitUntil: 'networkidle' })
  assert.equal(await reducedPage.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length), 0, 'reduced motion keeps the page still')
  await reducedPage.locator('[data-mesh]').getByRole('button', { name: 'Play animation' }).waitFor()
  const reducedCanvas = reducedPage.locator('[data-mesh] canvas')
  const still = await reducedCanvas.evaluate(canvas => canvas.toDataURL())
  await reducedPage.waitForTimeout(120)
  assert(still === await reducedCanvas.evaluate(canvas => canvas.toDataURL()), 'reduced motion also stops canvas drawing')
  assert.equal(await reducedPage.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'auto', 'reduced motion disables smooth scroll')
  assert.equal(await reducedPage.locator('video').evaluate(video => video.autoplay), false, 'reduced motion never starts the product tour automatically')
  await reduced.close()

  // Emulate the Pages origin without DNS, TLS or a live request to Pages.
  const analyticsOrigin = `https://iunknown404i.github.io${basePath}`
  const expectedPageLocation = new URL(analyticsOrigin).href
  const consentContext = await browser.newContext({ viewport: { width: 1440, height: 960 } })
  await consentContext.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== new URL(analyticsOrigin).origin) return route.abort()
    const response = await consentContext.request.get(new URL(server.origin).origin + url.pathname)
    await route.fulfill({ response })
  })
  const consentPage = await consentContext.newPage()
  let analyticsRequests = 0
  await consentPage.route('https://www.googletagmanager.com/gtag/js?id=G-WWBZSZ4N7T', async route => {
    analyticsRequests += 1
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
  })
  await consentPage.goto(analyticsOrigin, { waitUntil: 'networkidle' })
  assert.equal(analyticsRequests, 1, 'the Google tag loads once for a new production visitor')
  assert.equal(await consentPage.locator('script[data-threadcells-analytics]').count(), 1, 'one GA tag exists before consent')
  assert.equal(await consentPage.evaluate(() => document.cookie.includes('_ga')), false, 'fresh denied consent creates no analytics cookie')
  const initialAnalyticsCommands = await consentPage.evaluate(() => window.dataLayer?.slice(0, 3).map(event => Array.from(event ?? [])) ?? [])
  assert.deepEqual(initialAnalyticsCommands[0], ['consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' }], 'default denied consent is the first analytics command')
  assert.equal(initialAnalyticsCommands[1]?.[0], 'js', 'the tag clock starts after default consent')
  assert.deepEqual(initialAnalyticsCommands[2], ['config', 'G-WWBZSZ4N7T', { page_location: expectedPageLocation }], 'the single GA config uses a sanitized page location')
  const banner = consentPage.locator('.consent-banner')
  const checkChoices = async container => {
    const [decline, allow] = await container.locator('.consent-button').evaluateAll(buttons =>
      buttons.map(button => [button.offsetWidth, button.offsetHeight]))
    assert.deepEqual(decline, allow, 'both analytics choices have equal target sizes')
    assert.ok(decline[0] >= 44 && decline[1] >= 44, 'choices fit a touch target')
  }
  await banner.waitFor()
  await checkChoices(banner)
  await consentPage.screenshot({ path: path.join(evidenceDir, 'consent-desktop.png'), animations: 'disabled' })
  const details = banner.locator('.consent-link')
  await details.click()
  await consentPage.locator('.privacy-dialog[open]').waitFor()
  await consentPage.keyboard.press('Escape')
  await consentPage.locator('.privacy-dialog[open]').waitFor({ state: 'hidden' })
  assert.ok(await details.evaluate(button => button === document.activeElement), 'closing the notice restores focus')
  assert.equal(await consentPage.evaluate(() => localStorage.getItem('threadcells.analytics-consent.v1')), null, 'reading details does not select an option')
  await consentPage.getByRole('button', { name: 'Decline' }).click()
  assert.equal(await consentPage.evaluate(() => document.cookie.includes('_ga')), false, 'declining creates no analytics cookie')
  assert.equal(await consentPage.evaluate(() => window.dataLayer?.filter(event => Array.from(event ?? [])[0] === 'config').length), 1, 'declining does not duplicate the logical page view')
  await consentPage.reload({ waitUntil: 'networkidle' })
  assert.equal(analyticsRequests, 2, 'declined consent still loads one cookieless tag on reload')
  await consentPage.getByRole('button', { name: 'Analytics settings' }).click()
  const privacyDialog = consentPage.getByRole('dialog', { name: 'Your analytics choice' })
  await privacyDialog.waitFor({ state: 'visible' })
  await checkChoices(privacyDialog)
  assert.equal(await privacyDialog.locator('[aria-current="true"]').innerText(), 'Decline')
  await privacyDialog.getByRole('button', { name: 'Allow' }).click()
  assert.equal(await consentPage.evaluate(() => window.dataLayer?.filter(event => Array.from(event ?? [])[0] === 'config' && Array.from(event ?? [])[1] === 'G-WWBZSZ4N7T').length), 1, 'allowing does not duplicate the current page view')
  assert.equal(await consentPage.evaluate(() => window.dataLayer?.some(event => {
    const values = Array.from(event ?? [])
    return values[0] === 'consent' && values[1] === 'update' && values[2]?.analytics_storage === 'granted'
  })), true, 'allowing grants analytics storage while advertising remains denied')
  await consentPage.getByRole('button', { name: 'Analytics settings' }).click()
  assert.equal(await privacyDialog.locator('[aria-current="true"]').innerText(), 'Allow')
  await privacyDialog.getByRole('button', { name: 'Allow' }).click()
  assert.equal(await consentPage.locator('script[data-threadcells-analytics="G-WWBZSZ4N7T"]').count(), 1, 'settings cannot duplicate the GA4 page view tag')
  assert.equal(await consentPage.evaluate(() => window.dataLayer?.filter(event => Array.from(event ?? [])[0] === 'config' && Array.from(event ?? [])[1] === 'G-WWBZSZ4N7T').length), 1, 'the local guard permits one GA4 config/page_view per page')
  assert.equal(await consentPage.evaluate(() => localStorage.getItem('threadcells.analytics-consent.v1')), 'accepted', 'accepted analytics choice persists')
  await consentPage.reload({ waitUntil: 'networkidle' })
  assert.equal(analyticsRequests, 3, 'persisted allow loads GA4 once on the next page view')
  assert.deepEqual(await consentPage.evaluate(() => Array.from(window.dataLayer?.[0] ?? [])), ['consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' }], 'saved allow applies before config')
  assert.equal(await consentPage.evaluate(() => window.dataLayer?.filter(event => Array.from(event ?? [])[0] === 'config' && Array.from(event ?? [])[1] === 'G-WWBZSZ4N7T').length), 1, 'each page lifecycle emits exactly one GA4 config/page_view')
  await consentPage.getByRole('button', { name: 'Analytics settings' }).click()
  await privacyDialog.waitFor({ state: 'visible' })
  await consentPage.evaluate(() => {
    document.cookie = '_ga=GA1.1.synthetic; Path=/'
    document.cookie = '_ga_WWBZSZ4N7T=GS1.1.synthetic; Path=/'
    document.cookie = '_gid=GA1.2.synthetic; Path=/'
  })
  assert.match(await consentPage.evaluate(() => document.cookie), /_ga=/, 'accepted operation can own analytics cookies before withdrawal')
  await privacyDialog.getByRole('button', { name: 'Decline' }).click()
  assert.equal(await consentPage.evaluate(() => /(?:^|;\s*)_(?:ga|gid|gat|gac_)/.test(document.cookie)), false, 'withdrawing consent removes existing analytics cookies')
  await consentPage.reload({ waitUntil: 'networkidle' })
  assert.equal(analyticsRequests, 4, 'persisted decline keeps the cookieless tag on the next page view')
  await consentPage.setViewportSize({ width: 320, height: 568 })
  await consentPage.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Disabled', 'SecurityError') } })
  })
  await consentPage.goto(`${analyticsOrigin}/ru`, { waitUntil: 'networkidle' })
  await banner.waitFor()
  await checkChoices(banner)
  assert.equal(await banner.evaluate(node => node.scrollWidth <= node.clientWidth), true, 'narrow consent fits the screen')
  assert.equal(await consentPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
  await consentPage.screenshot({ path: path.join(evidenceDir, 'consent-mobile.png'), animations: 'disabled' })
  await consentPage.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }))
  await consentPage.waitForFunction(() => {
    const panel = document.querySelector('.consent-banner').getBoundingClientRect()
    return [...document.querySelectorAll('.site-footer a')].every(link => link.getBoundingClientRect().bottom <= panel.top)
  })
  await banner.locator('.consent-button-secondary').click()
  await banner.waitFor({ state: 'hidden' })
  await consentPage.locator('.privacy-settings').click()
  await consentPage.locator('.privacy-dialog[open]').waitFor()
  await consentPage.keyboard.press('Escape')
  assert.equal(await banner.isVisible(), false, 'blocked storage does not prevent declining for the current page')
  // Scrolling to the footer can start lazy image requests. Drain each
  // handler before closing the context that owns its response bodies.
  await consentContext.unrouteAll({ behavior: 'wait' })
  await consentContext.close()

  const localhostContext = await browser.newContext({ viewport: { width: 1440, height: 960 } })
  const localhostPage = await localhostContext.newPage()
  let localhostAnalyticsRequests = 0
  await localhostPage.route('https://www.googletagmanager.com/**', async route => {
    localhostAnalyticsRequests += 1
    await route.abort()
  })
  await localhostPage.goto(server.origin, { waitUntil: 'networkidle' })
  assert.equal(await localhostPage.locator('.consent-banner,.privacy-settings').count(), 0, 'no consent overlay on hosts without analytics')
  await localhostPage.evaluate(() => localStorage.setItem('threadcells.analytics-consent.v1', 'accepted'))
  await localhostPage.reload({ waitUntil: 'networkidle' })
  assert.equal(localhostAnalyticsRequests, 0, 'localhost guard prevents Google Analytics requests after allow')
  assert.equal(await localhostPage.locator('script[data-threadcells-analytics]').count(), 0, 'localhost guard prevents GA script injection')
  await localhostContext.close()
  console.log(JSON.stringify({ basePath, evidenceDir, results, lightbox: true, docs: true, reducedMotion: true, discovery: true, analyticsConsent: true, localhostGuard: true }))
} finally {
  await browser?.close()
  await server.close()
}
