import { execFileSync } from 'node:child_process'
import { copyFileSync } from 'node:fs'

for (const name of ['windows-installer.png', 'provider-connections.png']) {
  copyFileSync('../docs/assets/' + name, 'public/media/screenshots/' + name)
}

execFileSync(process.platform === 'win32' ? 'python' : 'python3', [
  '../scripts/build_docs_bundle.py', '--output', 'public/docs-bundle.json',
], { stdio: 'inherit' })
