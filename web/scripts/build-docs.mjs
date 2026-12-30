import { execFileSync } from 'node:child_process'

execFileSync(process.platform === 'win32' ? 'python' : 'python3', [
  '../scripts/build_docs_bundle.py', '--output', 'public/docs-bundle.json',
], { stdio: 'inherit' })
