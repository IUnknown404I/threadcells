import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import http from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer as createViteServer } from 'vite'
import { chromium } from 'playwright'

const webRoot = fileURLToPath(new URL('..', import.meta.url))
const evidenceDir = process.env.THREADCELLS_SETTINGS_EVIDENCE_DIR || path.join(tmpdir(), 'threadcells-settings-final-evidence')
const profileIds = ['supervisor', 'developer', 'reviewer', 'architect', 'frontend', 'investigator']
const registryProfiles = profileIds.map((profileId, index) => ({
  profile_id: profileId,
  display_name: profileId,
  description: profileId,
  enabled: true,
  built_in: true,
  source: 'built-in',
  revision_id: `profile-revision-${index + 1}`,
  revision_number: 1,
  fingerprint: `fingerprint-${index + 1}`,
  document: {
    provider_config_id: 'builtin-codex',
    model: null, reasoning_level: null,
    execution_mode: profileId === 'supervisor' ? 'orchestrator' : ['investigator', 'architect', 'reviewer'].includes(profileId) ? 'reviewer' : 'executor',
  },
}))
const spawnProfiles = registryProfiles.map(profile => ({
  name: profile.profile_id,
  description: profile.description,
  source: profile.source,
  enabled: true,
  built_in: true,
  revision_id: profile.revision_id,
  execution_mode: profile.document.execution_mode,
}))
const capacity = {
  resource_state: 'YELLOW', reasons: [],
  resident_supervisors: { active: 1, limit: 5, available: 4, certain: true },
  provider_executions: { active: 0, limit: 3, available: 3, certain: true },
  work_contexts: { active: 0, limit: 2, available: 2, certain: true },
  heavy_executions: { active: 0, limit: 1, available: 1, waiting: 0 },
  memory: { available_mib: 2048, swap_total_mib: 0, swap_free_mib: 0 },
  root_disk: { used_percent: 64, free_gib: 42 },
  memory_pressure: { some_avg10: 0, full_avg10: 0 },
  cpu_load: { one_minute: 0.5, cpu_count: 8 }, housekeeping: { ok: true },
}
const housekeeping = {
  schema_version: 1,
  policy: {
    logs: { enabled: true, compress_after_minutes: 1440, retain_minutes: 10080 },
    attachments: { enabled: true, retain_minutes: 10080 }, ephemeral: { enabled: true },
    browser_cache: { enabled: true, retain_minutes: 10080 }, package_cache: { enabled: true },
    releases: { enabled: true, retain_count: 2, retain_minutes: 10080 }, backups: { enabled: false },
  },
  schedule: { frequent: '6h', weekly: 'Sun 04:00 UTC', pressure: 'on_red' },
}
const longHousekeepingIdentifier = `worktree:${'long-resource-identifier-'.repeat(8)}terminal`
const longHousekeepingReason = `RESOURCE_${'OWNERSHIP_BOUNDARY_'.repeat(8)}UNPROVEN`
const report = {
  ok: true, freed_bytes: 1536, logs_compressed: 2, logs_deleted: 1,
  attachments_deleted: 0, ephemeral_resources_removed: 1, browser_revisions_removed: 0,
  cache_pruned: 1, skipped_open: 1, skipped_unknown: 0,
  protected_resources: [{ canonical_identity: longHousekeepingIdentifier, category: 'worktrees', bytes: 256, reason: longHousekeepingReason }],
  execution_skips: [{ candidate: longHousekeepingIdentifier, reason_code: longHousekeepingReason }],
  execution_failures: [{ candidate: longHousekeepingIdentifier, reason_code: longHousekeepingReason }],
  warnings: [`metadata_unknown:${longHousekeepingIdentifier}`],
}
const housekeepingPlan = {
  schema_version: 1, plan_id: 'a'.repeat(64), generated_at: 100, mode: 'frequent', root: '/fixture',
  reclaimable_bytes: 1024, warnings: ['retirement_cleanup_claim_unknown:diagnostic-only'],
  candidates: [
    { canonical_identity: 'logs:actionable', category: 'logs', action: 'compress', estimated_reclaim_bytes: 1024, retention_reason: 'older_than_policy', protection_reason: null },
    { canonical_identity: 'backup:protected', category: 'backups', action: 'preserve', estimated_reclaim_bytes: 0, retention_reason: 'protected_inventory', protection_reason: 'BACKUP_PROTECTED' },
  ],
}
const telegram = {
  schema_version: 1, enabled: false, chat_id: null, message_thread_id: null,
  token_configured: false, token_state: 'missing', configuration_state: 'not_configured',
  last_result: null, last_result_at: null, updated_at: null,
}

await mkdir(evidenceDir, { recursive: true })
const vite = await createViteServer({
  root: webRoot, configFile: false, plugins: [(await import('@vitejs/plugin-react')).default()],
  define: { __THREADCELLS_REVISION__: JSON.stringify('settings-evidence-revision'), __THREADCELLS_VERSION__: JSON.stringify('0.1.0-alpha.2') },
  appType: 'spa', server: { middlewareMode: true, hmr: false },
})
const json = (response, value) => {
  response.writeHead(200, { 'content-type': 'application/json' })
  response.end(JSON.stringify(value))
}
const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost')
  if (request.method === 'GET' && url.pathname === '/ui/overview') return json(response, { sessions: 2, agents: 4, active: 1, waiting: 0, owner_gate: 0, cancelled: 0, completed: 3 })
  if (request.method === 'GET' && url.pathname === '/sessions') return json(response, [])
  if (request.method === 'GET' && url.pathname === '/settings/branding') return json(response, { title: 'ThreadCells', subtitle: 'Multi-agent control plane', logoUrl: '/threadcells-symbol.png', customLogo: false })
  if (request.method === 'GET' && url.pathname === '/settings/agent-dirs') return json(response, { agent_dirs: {}, extra_dirs: [] })
  if (request.method === 'GET' && url.pathname === '/settings/orchestration-capacity') return json(response, capacity)
  if (request.method === 'GET' && url.pathname === '/agents/profiles') return json(response, spawnProfiles)
  if (request.method === 'GET' && url.pathname === '/agents/providers') return json(response, [{ name: 'codex', binary: 'codex', installed: true }])
  if (request.method === 'GET' && url.pathname === '/projects') return json(response, [])
  if (request.method === 'GET' && url.pathname === '/api/v1/profiles') return json(response, registryProfiles)
  if (request.method === 'GET' && url.pathname === '/api/v1/providers') return json(response, { api_version: '1.0', entry_point_group: 'threadcells.provider_adapters.v1', adapters: [], configurations: [], load_failures: [] })
  if (request.method === 'GET' && url.pathname === '/api/v1/housekeeping') return json(response, housekeeping)
  if (request.method === 'GET' && url.pathname === '/api/v1/housekeeping/plan') return json(response, housekeepingPlan)
  if (request.method === 'GET' && url.pathname === '/api/v1/housekeeping/report') return json(response, report)
  if (request.method === 'GET' && url.pathname === '/api/v1/housekeeping/history') return json(response, { items: [], next_before_id: null })
  if (request.method === 'GET' && url.pathname === '/api/v1/telegram') return json(response, telegram)
  vite.middlewares(request, response)
})

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const address = server.address()
assert(address && typeof address !== 'string')
const origin = `http://127.0.0.1:${address.port}`
const viewports = [{ width: 1440, height: 900 }, { width: 834, height: 1112 }, { width: 390, height: 844 }, { width: 320, height: 568 }]
const evidence = []
let browser
try {
  browser = await chromium.launch({ headless: true })
  for (const viewport of viewports) {
    const context = await browser.newContext({ viewport, hasTouch: true, isMobile: viewport.width <= 390 })
    const welcome = await browser.newPage({ viewport, hasTouch: true, isMobile: viewport.width <= 390 })
    const language = viewport.width <= 390 ? 'ru' : 'en'
    await welcome.addInitScript(lang => localStorage.setItem('threadcells.app.locale', lang), language)
    await welcome.route('**/ui/overview', route => route.fulfill({ json: { sessions: 0, agents: 0, active: 0, waiting: 0, owner_gate: 0, cancelled: 0, completed: 0 } }))
    await welcome.route('**/ui/sessions?*', route => route.fulfill({ json: { items: [], total: 0, limit: 10, offset: 0, next_offset: null } }))
    await welcome.goto(origin)
    const guide = welcome.locator('.first-steps')
    await guide.waitFor()
    await welcome.evaluate(() => document.fonts.ready)
    assert(await welcome.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await welcome.screenshot({ path: path.join(evidenceDir, `welcome-${viewport.width}.png`), fullPage: true })
    const [download] = await Promise.all([welcome.waitForEvent('download'), guide.locator('a[download]').click()])
    assert.equal(download.suggestedFilename(), `threadcells-start-${language}.pdf`)
    assert.equal(await download.failure(), null)
    for (const step of ['providers', 'profiles', 'projects']) {
      // A tap anywhere in the drawing or heading should reach the right section.
      await guide.locator(`[data-step="${step}"] h3`).tap({ force: true })
      await welcome.locator(`a[href="/settings/${step}"][aria-current=page]`).waitFor()
      await welcome.goBack()
    }
    await guide.locator('[data-step="session"] button').press('Enter')
    await welcome.getByRole('dialog').first().waitFor()
    await welcome.close()

    for (const surface of [
      { path: '/settings/general', heading: 'Orchestration Capacity', name: 'capacity' },
      { path: '/settings/projects', heading: 'Projects', name: 'projects' },
      { path: '/settings/profiles', heading: 'Profile Registry', name: 'profiles' },
      { path: '/settings/providers', heading: 'Provider Adapters', name: 'providers' },
      { path: '/settings/housekeeping', heading: 'Housekeeping', name: 'housekeeping' },
      { path: '/settings/telegram', heading: 'Telegram notifications', name: 'telegram' },
      { path: '/settings/about', heading: 'ThreadCells', name: 'about' },
    ]) {
      const page = await context.newPage()
      await page.goto(`${origin}${surface.path}`)
      await page.getByRole('heading', { name: surface.heading, exact: surface.name !== 'projects' }).last().waitFor()
      await page.getByRole('link', { name: 'Telegram', exact: true }).waitFor()
      const sections = page.getByRole('navigation', { name: 'Settings sections' })
      assert.equal(await sections.locator('a > svg[aria-hidden="true"]').count(), 7)
      assert.equal(await sections.locator('a[aria-current="page"]').count(), 1)
      if (surface.name === 'capacity') {
        await page.getByRole('heading', { name: 'Time zone', exact: true }).waitFor()
        assert.equal(await page.getByRole('combobox', { name: 'Time zone mode' }).getAttribute('value'), 'auto')
        await page.getByRole('combobox', { name: 'Time zone mode' }).click()
        await page.getByRole('option', { name: 'Manual IANA zone' }).click()
        await page.getByLabel('IANA time zone').fill('Asia/Tokyo')
        await page.getByRole('button', { name: 'Apply time zone' }).click()
        await page.getByRole('status').filter({ hasText: 'Saved in this browser' }).waitFor()
        assert.equal(await page.evaluate(() => localStorage.getItem('threadcells.app.timeZone')), 'Asia/Tokyo')
        assert.match(await page.getByText(/Asia\/Tokyo/).textContent(), /9:00\sPM/i)
        await page.reload()
        await page.getByRole('heading', { name: 'Time zone', exact: true }).waitFor()
        assert.equal(await page.getByRole('combobox', { name: 'Time zone mode' }).getAttribute('value'), 'manual')
        assert.equal(await page.getByLabel('IANA time zone').inputValue(), 'Asia/Tokyo')
      }
      if (['capacity','projects'].includes(surface.name)) {
        if (viewport.width === 320) {
          for (const label of surface.name === 'projects' ? ['Register New Project'] : ['Profiles', 'Configure']) {
            const trigger = page.getByRole('button', { name: label, exact: true })
            await trigger.focus()
            await page.keyboard.press('Enter')
            const dialog = page.getByRole('dialog')
            await dialog.waitFor()
            assert(await dialog.evaluate(node => node.contains(document.activeElement)), `${label} receives focus`)
            if (label === 'Configure') {
              assert.equal(await dialog.getByLabel('Operator secret').count(), 0)
            }
            await page.setViewportSize({ width: 568, height: 320 })
            assert(await dialog.evaluate(node => {
              const rect = node.getBoundingClientRect()
              return rect.top >= 0 && rect.bottom <= innerHeight && node.scrollWidth === node.clientWidth
            }), `${label} fits landscape`)
            await page.keyboard.press('Escape')
            await dialog.waitFor({ state: 'hidden' })
            assert(await trigger.evaluate(node => node === document.activeElement), `${label} restores focus`)
            await page.setViewportSize(viewport)
          }
        }
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth) - viewport.width
      assert(overflow <= 0, `${surface.name} horizontal overflow at ${viewport.width}px: ${overflow}`)
      assert.equal(await page.getByRole('link', { name: 'Telegram', exact: true }).count(), 1)
      const lowContrastText = await page.locator('main').evaluate(main => Array.from(main.querySelectorAll('.text-gray-500, .text-gray-600'))
        .filter(node => {
          const element = /** @type {HTMLElement} */ (node)
          const style = getComputedStyle(element)
          const rect = element.getBoundingClientRect()
          return Boolean(element.textContent?.trim()) && style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0
        })
        .map(node => node.textContent?.trim().slice(0, 80)))
      assert.deepEqual(lowContrastText, [], `${surface.name} has low-contrast operational text at ${viewport.width}px`)
      await page.screenshot({ path: `${evidenceDir}/${surface.name}-${viewport.width}.png`, fullPage: true })
      evidence.push({ surface: surface.name, width: viewport.width, overflow, lowContrastText })
      await page.close()
    }
    const page = await context.newPage()
    await page.goto(`${origin}/settings/profiles`)
    await page.getByText('6 of 6', { exact: true }).waitFor()
    assert.equal(await page.locator('input[type=password]').count(), 0)
    await page.getByLabel('Search profiles').fill('investigator')
    await page.getByText('1 of 6', { exact: true }).waitFor()
    await page.getByRole('heading', { name: 'Bug investigator' }).waitFor()
    assert.equal(await page.getByText(/without editing files/).count(), 1)
    const advanced = page.getByRole('button', { name: /Advanced import and validation/ })
    await advanced.focus()
    await page.keyboard.press('Enter')
    assert.equal(await page.getByLabel('Profile JSON').count(), 1, `keyboard expansion at ${viewport.width}px`)
    assert.equal(await page.getByLabel('Operator secret').count(), 0)

    await page.goto(`${origin}/settings/housekeeping`)
    await page.getByText('Cleanup policy', { exact: true }).waitFor()
    const longReportIdentifier = page.getByText(longHousekeepingIdentifier, { exact: false }).first()
    await longReportIdentifier.waitFor()
    if (viewport.width === 390) {
      const wrapping = await longReportIdentifier.evaluate(element => {
        const style = getComputedStyle(element)
        const lineHeight = Number.parseFloat(style.lineHeight)
        return { height: element.getBoundingClientRect().height, lineHeight, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth }
      })
      assert(wrapping.height > wrapping.lineHeight * 1.5, `long Housekeeping identifier did not wrap at ${viewport.width}px`)
      assert(wrapping.scrollWidth <= wrapping.clientWidth, `long Housekeeping identifier is clipped at ${viewport.width}px`)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, 'Housekeeping report expands the 390px page')
    }
    assert.equal(await page.getByText('retain_minutes', { exact: true }).count(), 0)
    assert.equal(await page.getByText('Protected · inventory only', { exact: true }).count(), 1)
    assert.equal(await page.getByText('1.5 KiB', { exact: true }).count(), 1)
    await page.getByRole('button', { name: 'Build dry-run plan' }).click()
    await page.getByText(/could not safely confirm an exclusive claim/).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Execute inspected plan safely' }).isDisabled(), false)
    assert.equal(await page.getByText('Unlock operator changes to execute this inspected plan', { exact: true }).count(), 0)
    assert.equal(await page.getByText(/could not safely confirm an exclusive claim/).count(), 1)
    assert.equal(await page.getByText(/retirement cleanup claim unknown/).count(), 0)
    assert((await page.getByText(/Diagnostic ID:/).filter({ hasText: 'diagnostic-only' }).textContent())?.includes('diagnostic-only'))
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, `Housekeeping plan overflow at ${viewport.width}px`)
    await page.screenshot({ path: `${evidenceDir}/housekeeping-plan-${viewport.width}.png`, fullPage: true })
    if (viewport.width < 1000) await page.getByRole('link', { name: 'About' }).tap()
    else await page.getByRole('link', { name: 'About' }).click()
    await page.getByText('settings-evidence-revision', { exact: true }).waitFor()
    assert.equal(await page.getByText('Licensed under Apache-2.0', { exact: true }).count(), 1)

    await page.getByRole('link', { name: 'Agents' }).click()
    await page.getByRole('button', { name: 'Create Session & Spawn Agent' }).click()
    await page.getByRole('heading', { name: 'Create Session & Spawn Agent' }).waitFor()
    await page.getByText('Plans the work and delegates tasks to a developer or reviewer', { exact: true }).waitFor()
    assert.equal(await page.locator('[data-profile] svg[aria-hidden="true"]').count(), profileIds.length)
    assert.equal(await page.locator('input[type=password]').count(), 0)
    await context.close()
  }
  console.log(JSON.stringify({ evidenceDir, profileCount: profileIds.length, viewports, evidence, assertions: ['current Capacity and Telegram navigation', 'browser-local time zone Auto/manual preference and reload', 'registry and Spawn inventory', 'password-free profile list', 'Profiles keyboard access', 'Housekeeping human labels and structured report', 'Housekeeping disabled reason and safe retirement warning', 'About identity', 'touch navigation', 'WCAG-AA operational helper colors', 'no horizontal overflow'] }))
} finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
  await vite.close()
}
