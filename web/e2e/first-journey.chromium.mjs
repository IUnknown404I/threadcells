// Run after npm run build. Exercise the same compiled console as the Python wheel.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, sep } from 'node:path'
import { chromium } from 'playwright'
import { demoApi } from '../../launch-media/demo-data.mjs'

const root = fileURLToPath(new URL('../../src/cli_agent_orchestrator/web_ui/', import.meta.url))
const origin = 'http://127.0.0.1:47771'
const downloads = JSON.parse(await readFile(new URL('../../downloads.json', import.meta.url)))
const browser = await chromium.launch({ headless: true, channel: process.env.THREADCELLS_BROWSER_CHANNEL || undefined })

try {
  for (const [width, height, locale] of [[1440, 960, 'en'], [320, 640, 'ru'], [390, 844, 'en'], [568, 320, 'ru']]) {
    const api = demoApi()
    const sends = []
    const errors = []
    const touch = width < 700
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, serviceWorkers: 'block' })
    await context.addInitScript(code => localStorage.setItem('threadcells.app.locale', code), locale)
    await context.route('**/*', async route => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin !== origin) return route.abort()
      if (['fetch', 'xhr'].includes(request.resourceType()) && url.pathname !== '/docs-bundle.json') {
        if (url.pathname === '/terminals/analyst/inbox/messages' && request.method() === 'GET') {
          return route.fulfill({ json: [] })
        }
        const body = request.postData() ? request.postDataJSON() : null
        if (url.pathname.endsWith('/inbox/messages') && body) sends.push(body)
        try { return await route.fulfill({ json: api(url, body) }) }
        catch { return route.fulfill({ status: 404, json: {} }) }
      }
      const file = resolve(root, '.' + (request.resourceType() === 'document' ? '/index.html' : url.pathname))
      if (!file.startsWith(resolve(root) + sep)) return route.abort()
      return route.fulfill({ path: file })
    })
    const page = await context.newPage()
    page.setDefaultTimeout(5000)
    page.on('pageerror', error => errors.push(error.message))
    const press = locator => touch ? locator.tap() : locator.click()
    const layout = async () => {
      assert.equal(await page.locator('select, [title], input[type=time], input[type=date]').count(), 0)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    }
    await page.goto(origin)
    const card = page.getByTestId('home-session-session-1')
    const title = card.locator('.session-name')
    const opened = async expected => assert.equal(await title.getAttribute('aria-expanded'), String(expected))
    await press(title.locator('span'))
    await opened(true)
    await press(card.locator('.project-name').first())
    await opened(false)
    await press(card.getByTestId('session-status-badges-session-1'))
    await opened(true)
    await press(card.locator('.session-meta time'))
    await opened(false)
    await title.focus()
    await page.keyboard.press('Enter')
    await opened(true)
    await page.keyboard.press('Space')
    await opened(false)
    await press(card.locator('.session-buttons button').last())
    await opened(true)
    await press(card.locator('[data-agent=developer] .agent-identity'))
    await card.locator('[data-agent=developer] time').first().waitFor()
    await press(card.locator('.writer-link').first())
    assert.equal(await page.evaluate(() => document.activeElement.dataset.agent), 'developer')
    await layout()

    await press(card.locator('.session-buttons button').first())
    await opened(true)
    assert.equal(await page.getByRole('tab').last().getAttribute('aria-selected'), 'true')
    const filter = page.getByRole('combobox')
    await press(filter)
    await page.getByRole('listbox').waitFor()
    await page.keyboard.press('End')
    await page.keyboard.press('Escape')
    assert.equal(await page.getByRole('dialog').count(), 1)
    assert.equal(await page.getByRole('listbox').count(), 0)
    await press(filter)
    await press(page.getByRole('option').first())
    const record = page.getByTestId('interaction-task-1')
    await press(record.getByRole('button', { name: /Show details|Показать подробности/ }))
    const forward = record.getByRole('button', { name: /Forward result|Переслать результат/ })
    // Centering a result must scroll the feed alone, keeping the close button visible.
    await forward.evaluate(el => el.scrollIntoView({ block: 'center' }))
    assert.equal(await page.getByRole('dialog').evaluate(el => el.scrollTop), 0)
    await press(forward)
    await press(page.getByRole('button', { name: /Forward to supervisor|Переслать агенту supervisor/ }))
    const draft = page.locator('.inbox-composer textarea')
    await draft.waitFor()
    assert.ok((await draft.inputValue()).startsWith('Tab reaches'))
    assert.equal(sends.length, 0)
    await layout()
    await draft.fill('Review the checkout report')
    await press(page.locator('.inbox-composer').getByRole('button', { name: /^(Send|Отправить)$/ }))
    await page.waitForFunction(() => document.querySelector('.inbox-composer textarea')?.value === '')
    assert.deepEqual(sends, [{ sender_id: 'ui', message: 'Review the checkout report', expected_session_id: 'session-1' }])
    // Reopen the inbox directly. Ordinary messages require the same session
    // check, and inactive recipients must stay readable with no write controls.
    const inbox = agent => page.getByTestId(`agent-detail-card-${agent}`).getByRole('button', {
      name: /Message via Inbox|Написать через Почту/,
    })
    await page.reload()
    await press(title)
    await press(inbox('supervisor'))
    await draft.fill('Direct message')
    await press(page.locator('.inbox-composer').getByRole('button', { name: /^(Send|Отправить)$/ }))
    await page.waitForFunction(() => document.querySelector('.inbox-composer textarea')?.value === '')
    assert.deepEqual(sends[1], { sender_id: 'ui', message: 'Direct message', expected_session_id: 'session-1' })
    await page.keyboard.press('Escape')
    await press(page.getByTestId('session-title-row-session-2'))
    await inbox('analyst').waitFor()
    const archived = page.getByTestId('agent-detail-card-analyst')
    const terminal = archived.locator('button[data-command=terminal]')
    assert.ok(await terminal.isDisabled())
    if (width < 400) assert.ok(await terminal.isHidden())
    await press(inbox('analyst'))
    await page.getByText(/This agent is inactive|Агент не запущен/).waitFor()
    assert.equal(await draft.count(), 0)
    await page.getByText(/No messages in this conversation|В этой переписке нет сообщений/).waitFor()
    assert.equal(sends.length, 2)
    await layout()
    // Open the bundled guide just as a new user would. A bold Markdown
    // label must still be an active download link in the offline renderer.
    for (const slug of ['getting-started', 'installation']) {
      await page.goto(origin + '/docs/' + slug)
      for (const url of [downloads.windows.url, downloads.windows.sha256_url]) {
        await page.locator('a[href="' + url + '"]').first().waitFor()
      }
      await layout()
    }
    const shot = page.locator('img[src="/media/screenshots/windows-installer.png"]')
    await shot.scrollIntoViewIfNeeded()
    assert.equal(await shot.evaluate(async image => { await image.decode(); return image.naturalWidth }), 585)
    await page.goto(origin + '/docs/providers')
    const providers = page.locator('img[src="/media/screenshots/provider-connections.png"]')
    await providers.scrollIntoViewIfNeeded()
    await providers.evaluate(image => image.decode())
    await layout()
    assert.deepEqual(errors, [])
    console.log(`${width}x${height} ${locale} passed`)
    await context.close()
  }
} finally {
  await browser.close()
}
