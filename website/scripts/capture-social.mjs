import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { startStaticServer } from './static-server.mjs'

const output = 'public/media/threadcells-social.png'
const destination = `website/${output}`

async function savePreview(image) {
  const manifestPath = '../brand/ASSET_MANIFEST.json'
  const sumsPath = '../brand/SHA256SUMS'
  const manifest = await readFile(manifestPath, 'utf8')
  const sums = await readFile(sumsPath, 'utf8')
  const entry = JSON.parse(manifest).assets.find(asset => asset.destination === destination)
  assert.match(entry?.sha256, /^[a-f0-9]{64}$/, 'Missing share image digest in the brand manifest')

  const digest = createHash('sha256').update(image).digest('hex')
  // Keep the pack inventory and its original checksums untouched. Only the
  // screenshot in the deployed asset list comes from this capture.
  const update = (source, needle) => {
    const lines = source.split('\n')
    const matches = lines.filter(line => line.includes(needle) && line.includes(entry.sha256))
    assert.equal(matches.length, 1, `Expected a single matching checksum for ${destination}`)
    return source.replace(matches[0], matches[0].replace(entry.sha256, digest))
  }
  const updatedManifest = update(manifest, JSON.stringify(destination))
  const updatedSums = update(sums, `  ../${destination}`)
  await writeFile(output, image)
  await writeFile(manifestPath, updatedManifest)
  await writeFile(sumsPath, updatedSums)
  return digest
}

const server = await startStaticServer({ basePath: process.env.BASE_PATH ?? process.env.NEXT_PUBLIC_BASE_PATH ?? '' })
let browser
try {
  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, reducedMotion: 'reduce', colorScheme: 'dark' })
  const page = await context.newPage()
  await page.goto(server.origin, { waitUntil: 'networkidle' })
  await page.locator('.hero img').evaluate(image => image.decode())
  await page.evaluate(() => document.fonts.ready)
  const image = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 1200, height: 630 }, animations: 'disabled' })
  await context.close()
  console.log(JSON.stringify({ output, width: 1200, height: 630, sha256: await savePreview(image) }))
} finally {
  await browser?.close()
  await server.close()
}
