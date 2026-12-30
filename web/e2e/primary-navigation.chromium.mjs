import assert from 'node:assert/strict'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { createServer as createViteServer } from 'vite'
import { chromium } from 'playwright'

const webRoot = fileURLToPath(new URL('..', import.meta.url))
const branding = { title: 'ThreadCells', subtitle: 'Multi-agent control plane', logoUrl: '/threadcells-symbol.png', customLogo: false }
const sections = [
  ['Home', '/'], ['Agents', '/?tab=agents'], ['Flows', '/?tab=flows'],
  ['Statistics', '/?tab=statistics'], ['Docs', '/docs'], ['Settings', '/settings'],
]
const viewportWidths = [1440, 1080, 834, 640, 550, 390, 320]

const vite = await createViteServer({ root: webRoot, configFile: false, plugins: [(await import('@vitejs/plugin-react')).default()], define: { __THREADCELLS_REVISION__: JSON.stringify('navigation-evidence'), __THREADCELLS_VERSION__: JSON.stringify('0.1.0-alpha.2') }, appType: 'spa', server: { middlewareMode: true, hmr: false } })
const json = (response, value) => { response.writeHead(200, { 'content-type': 'application/json' }); response.end(JSON.stringify(value)) }
const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost')
  if (request.method === 'GET' && url.pathname === '/sessions') return json(response, [])
  if (request.method === 'GET' && url.pathname === '/settings/branding') return json(response, branding)
  vite.middlewares(request, response)
})

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const address = server.address()
assert(address && typeof address !== 'string')
const origin = `http://127.0.0.1:${address.port}`
let browser
try {
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()
  const evidence = []
  for (const width of viewportWidths) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto(origin)
    const navigation = page.getByRole('navigation', { name: 'Application sections' })
    const rail = page.getByTestId('primary-navigation-rail')
    await navigation.getByRole('link', { name: 'Home' }).waitFor()
    assert.equal(await page.locator('[role="tab"], [role="tablist"]').count(), 0, 'primary navigation must not use tab ARIA')
    assert.equal(await navigation.getByRole('link').count(), sections.length)
    assert.deepEqual((await navigation.getByRole('link').allTextContents()).map(label => label.trim()), sections.map(([name]) => name), 'navigation link order')
    for (const [name, href] of sections) assert.equal(await navigation.getByRole('link', { name }).getAttribute('href'), href, `${name} route target`)

    await page.evaluate(() => document.fonts.ready)
    for (const locale of ['en', 'ru']) {
      await page.evaluate(code => localStorage.setItem('threadcells.app.locale', code), locale)
      await page.reload()
      await rail.locator('a').first().waitFor()
      await page.evaluate(() => document.fonts.ready)
      const fit = await rail.evaluate(node => [...node.querySelectorAll('a')].every(link => {
        const rect = link.getBoundingClientRect()
        return rect.x >= 0 && rect.right <= innerWidth && rect.height >= 44 &&
          rect.width >= 44 && link.scrollWidth <= link.clientWidth + 1
      }))
      assert(fit, `Every route must be visible and touchable at ${width}px in ${locale}`)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
      await rail.locator('a').last().click()
      assert.equal(await rail.locator('a[aria-current="page"]').getAttribute('href'), '/settings')
      await page.keyboard.press('Alt+1')
      await rail.locator('a[aria-current="page"][href="/"]').waitFor()
      evidence.push({ width, locale })
    }
    await page.evaluate(() => localStorage.removeItem('threadcells.app.locale'))
  }
  console.log(JSON.stringify({ evidence }))
} finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
  await vite.close()
}
