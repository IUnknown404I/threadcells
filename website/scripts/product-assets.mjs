import assert from 'node:assert/strict'
import { copyFile, readFile } from 'node:fs/promises'
import path from 'node:path'

const root = path.resolve(process.env.THREADCELLS_PRODUCT_ROOT || '..')
const manifest = path.join(root, 'downloads.json')
const releases = JSON.parse(await readFile(manifest, 'utf8'))
const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const github = 'https://github.com/IUnknown404I/threadcells/releases'
assert.equal(releases.version, version)
assert.equal(releases.tag, 'v' + version)
assert.equal(releases.release_url, github + '/tag/' + releases.tag)
for (const entry of [releases.windows, releases.linux]) {
  assert.match(entry.filename, /^[A-Za-z0-9][A-Za-z0-9_.-]+$/)
  assert.equal(entry.url, [github, 'download', releases.tag, entry.filename].join('/'))
  assert.equal(entry.sha256_url, entry.url + '.sha256')
}
await copyFile(manifest, 'public/downloads.json')
for (const language of ['en', 'ru']) {
  const name = 'threadcells-start-' + language + '.pdf'
  const source = path.join(root, 'web', 'public', name)
  assert.equal((await readFile(source)).toString('ascii', 0, 5), '%PDF-', name + ' must be a PDF')
  await copyFile(source, path.join('public', name))
}
for (const name of ['windows-installer.png', 'provider-connections.png']) {
  await copyFile(path.join(root, 'docs', 'assets', name), path.join('public', 'media', name))
}
