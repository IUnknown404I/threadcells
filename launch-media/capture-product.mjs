import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { demoApi } from './demo-data.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const web = createRequire(new URL('../web/package.json', import.meta.url))
const { chromium } = web('playwright')
const sharp = createRequire(new URL('../website/package.json', import.meta.url))('sharp')
const { createServer } = await import(pathToFileURL(web.resolve('vite')).href)
const output = path.join(root, 'launch-media/output')
const work = await mkdtemp(path.join(tmpdir(), 'threadcells-tour-'))
const mode = process.argv[2] ?? 'all'
assert(['all', 'screens', 'videos', 'phone', 'check'].includes(mode))
process.chdir(path.join(root, 'web'))
const vite = await createServer({
  root: path.join(root, 'web'), configFile: false, appType: 'spa',
  plugins: [web('@vitejs/plugin-react').default()],
  define: { __THREADCELLS_VERSION__: JSON.stringify(web('./package.json').version), __THREADCELLS_REVISION__: JSON.stringify('demo') },
  server: { host: '127.0.0.1', port: 0, hmr: false, fs: { strict: true } },
})
await vite.listen()
const origin = `http://127.0.0.1:${vite.httpServer.address().port}`
const browser = await chromium.launch()
const errors = []
const viewport = { width: 1440, height: 960 }
const phone = { width: 390, height: 844 }
const folders = [path.join(output, 'screenshots'), ...['website', 'web'].map(app => path.join(root, app, 'public/media/screenshots'))]
const demo = path.join(output, 'demo')
const publicDemo = path.join(root, 'website/public/media/demo')
for (const folder of [...folders, demo, publicDemo]) await mkdir(folder, { recursive: true })

async function openPage(size, record = false) {
  const context = await browser.newContext({
    viewport: size, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block',
    recordVideo: record ? { dir: work, size } : undefined,
  })
  const api = demoApi()
  await context.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== origin) return route.abort()
    if (!['fetch', 'xhr'].includes(request.resourceType())) return route.continue()
    if (url.pathname === '/docs-bundle.json') return route.continue()
    try {
      const data = request.postData() ? request.postDataJSON() : null
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(api(url, data)) })
    } catch (error) {
      errors.push(String(error))
      return route.fulfill({ status: 404, json: {} })
    }
  })
  const page = await context.newPage()
  page.setDefaultTimeout(7000)
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(origin)
  await page.getByTestId('session-header-session-1').waitFor()
  await page.evaluate(() => document.fonts.ready)
  return page
}

async function verify(page) {
  await page.evaluate(() => document.fonts.ready)
  assert(await page.locator('.app-header img').evaluate(node => node.width > 0 && node.width <= 64), 'UI styles did not load')
  assert(await page.getByTestId('primary-navigation-rail').locator('a').first().evaluate(node => node.offsetHeight >= 44))
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  assert.equal(overflow, 0, `Horizontal overflow: ${page.url()} ${page.viewportSize().width}`)
  assert.equal(await page.getByRole('alert').count(), 0, `Unexpected alert on ${page.url()}: ${await page.getByRole('alert').allTextContents()}`)
  assert.deepEqual(errors, [])
}

async function shot(page, surface) {
  await page.waitForTimeout(350)
  await verify(page)
  if (mode === 'check') return
  const name = `threadcells-${surface}`
  const screenshot = await page.screenshot({ animations: 'disabled' })
  await sharp(screenshot).png({ compressionLevel: 9 }).toFile(path.join(folders[0], name + '.png'))
  await sharp(screenshot).webp({ quality: 90, effort: 5 }).toFile(path.join(folders[1], name + '.webp'))
  await copyFile(path.join(folders[1], name + '.webp'), path.join(folders[2], name + '.webp'))
  console.log('Captured', name)
}

const title = page => page.getByTestId('session-title-row-session-1')
const openHistory = page => page.getByTestId('session-header-session-1').getByRole('button', { name: 'Open work and interaction history' })
const historyTab = page => page.getByRole('tab', { name: 'History' })

async function screens() {
  const page = await openPage(viewport)
  await shot(page, 'home')
  await title(page).click()
  await page.getByTestId('agent-detail-card-supervisor').waitFor()
  await shot(page, 'session-workflow')
  await openHistory(page).click()
  await historyTab(page).click()
  await page.getByRole('searchbox').fill('keyboard')
  await page.getByText('Clear filters').waitFor()
  await page.getByRole('button', { name: 'Show details' }).click()
  await page.getByText('Copy result text').waitFor()
  await shot(page, 'history')
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Agents', exact: true }).click()
  await page.getByRole('button', { name: 'Expand Checkout accessibility', exact: true }).click()
  await page.getByTestId('agent-detail-card-supervisor').waitFor()
  await shot(page, 'agents')
  for (const [surface, route, text] of [
    ['statistics', '/?tab=statistics', 'By terminal'],
    ['housekeeping', '/settings/housekeeping', 'Housekeeping'],
    ['telegram', '/settings/telegram', 'Telegram notifications'],
    ['capacity', '/settings', 'Orchestration Capacity'],
  ]) {
    await page.goto(origin + route)
    await page.getByText(text, { exact: true }).first().waitFor()
    await shot(page, surface)
  }
  await page.setViewportSize({ width: 1440, height: 860 })
  await page.goto(origin + '/settings/providers')
  await page.locator('#provider-panel').waitFor()
  await page.getByText('Claude Code', { exact: true }).first().waitFor()
  await verify(page)
  if (mode !== 'check') {
    const screenshot = await page.screenshot({ animations: 'disabled' })
    await sharp(screenshot).png({ compressionLevel: 9 }).toFile(path.join(root, 'docs/assets/provider-connections.png'))
    console.log('Captured provider-connections')
  }
  await page.context().close()
}

async function tour(mobile) {
  const page = await openPage(mobile ? phone : viewport, true)
  // Trim the Playwright startup and initial loading frames from all formats.
  const start = await page.evaluate(() => ((performance.now() + 350) / 1000).toFixed(3))
  // A visible pointer follows real Playwright mouse events. No product text or controls are altered.
  await page.evaluate(() => {
    const dot = document.createElement('div')
    dot.style.cssText = 'pointer-events:none;position:fixed;z-index:1000;left:-24px;top:-24px;width:17px;height:17px;border:2px solid #fff;border-radius:50%;background:#2bd6ad;box-shadow:0 0 0 6px #37d6ad40,0 2px 8px #0008;transform:translate(-50%,-50%)'
    document.body.append(dot)
    document.addEventListener('mousemove', e => { dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px' })
    document.addEventListener('mousedown', () => dot.animate([{ scale: 1 }, { scale: 1.65 }, { scale: 1 }], { duration: 350 }))
  })
  const pause = ms => page.waitForTimeout(ms)
  async function click(target) {
    await target.scrollIntoViewIfNeeded()
    const rect = await target.boundingBox()
    await page.mouse.move(rect.x + Math.min(85, rect.width / 2), rect.y + rect.height / 2, { steps: 24 })
    await pause(300)
    await page.mouse.down()
    await page.mouse.up()
    await pause(1050)
  }
  await pause(1500)
  await click(title(page))
  const supervisor = page.getByTestId('agent-detail-card-supervisor')
  await supervisor.waitFor()
  if (mobile) {
    await supervisor.evaluate(node => node.scrollIntoView({ behavior: 'smooth', block: 'center' }))
    await pause(1000)
    await click(supervisor.getByRole('button', { name: 'Message via Inbox' }))
    const draft = page.getByRole('textbox', { name: 'Inbox draft' })
    await draft.pressSequentially('Please check the payment form on mobile.', { delay: 65 })
    await pause(600)
    await click(page.getByRole('button', { name: 'Send', exact: true }))
    await page.getByText('Please check the payment form on mobile.').waitFor()
    await pause(3000)
  } else {
    await pause(700)
    await click(page.getByTestId('session-queue-count-session-1'))
    await page.getByText('Check the error summary on small screens.').waitFor()
    await click(historyTab(page))
    const search = page.getByRole('searchbox')
    await click(search)
    await search.pressSequentially('keyboard', { delay: 90 })
    await page.getByText('Clear filters').waitFor()
    await pause(850)
    await click(page.getByRole('button', { name: 'Show details' }))
    await page.getByText('Copy result text').waitFor()
    await pause(1900)
    await click(page.getByRole('button', { name: 'Forward result', exact: true }))
    await pause(900)
    await click(page.getByRole('button', { name: 'Forward to supervisor' }))
    const draft = page.getByRole('textbox', { name: 'Inbox draft' })
    await draft.waitFor()
    assert.match(await draft.inputValue(), /Tab reaches every field/)
    await pause(1100)
    await draft.press('Control+Home')
    await draft.pressSequentially('Please review this check.', { delay: 55 })
    await draft.press('Enter')
    await pause(700)
    await click(page.locator('.inbox-composer').getByRole('button', { name: 'Send', exact: true }))
    await page.getByText(/Please review this check/).first().waitFor()
    await pause(2100)
  }
  await verify(page)
  const video = page.video()
  await page.context().close()
  const name = mobile ? 'threadcells-inbox' : 'threadcells-demo'
  const input = await video.path()
  const ffmpeg = (...args) => execFileSync(process.env.FFMPEG || 'ffmpeg', ['-loglevel', 'error', '-y', ...args], { stdio: 'inherit' })
  const base = path.join(demo, name)
  const clip = ['-ss', start, '-i', input]
  const common = [...clip, '-an', '-pix_fmt', 'yuv420p', '-threads', '4']
  ffmpeg(...common, '-c:v', 'libx264', '-crf', '19', '-preset', 'medium', '-movflags', '+faststart', base + '.mp4')
  await copyFile(base + '.mp4', path.join(publicDemo, name + '.mp4'))
  ffmpeg(...common, '-c:v', 'libvpx-vp9', '-speed', '4', '-row-mt', '1', '-crf', '23', '-b:v', '0', base + '.webm')
  await copyFile(base + '.webm', path.join(publicDemo, name + '.webm'))
  // The longer desktop demo includes editing and sending a result. Avoid
  // temporal dithering noise and keep the README animation under 3 MB.
  const size = mobile ? '320:-1' : '760:-1'
  const source = mobile ? clip : ['-i', base + '.mp4']
  const palette = mobile ? 'dither=bayer:bayer_scale=4' : 'dither=none:diff_mode=rectangle'
  const gif = path.join(demo, mobile ? 'threadcells-inbox.gif' : 'threadcells-history.gif')
  ffmpeg('-threads', '1', ...source, '-filter_complex_threads', '1', '-filter_complex', `fps=${mobile ? 7 : 5},scale=${size}:flags=lanczos,split[a][b];[a]palettegen=max_colors=${mobile ? 128 : 112}[p];[b][p]paletteuse=${palette}`, '-loop', '0', gif)
  console.log('Recorded', name)
}

try {
  if (mode === 'phone') await tour(true)
  if (mode === 'all' || mode === 'screens' || mode === 'check') await screens()
  if (mode === 'all' || mode === 'videos') {
    await tour(false)
    await tour(true)
  }
} finally {
  await browser.close()
  await vite.close()
  await rm(work, { recursive: true, force: true })
}
