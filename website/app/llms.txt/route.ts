import release from '../../../downloads.json'
import { canonicalUrl, site } from '@/lib/site'

export const dynamic = 'force-static'

export function GET() {
  const lines = [
    '# ThreadCells',
    '',
    '> ' + site.description,
    '',
    '## Guides',
    '',
    `- [Installation](${canonicalUrl('/docs/installation/')})`,
    `- [Providers and per-role models](${canonicalUrl('/docs/providers/')})`,
    `- [First agent](${canonicalUrl('/docs/first-agent/')})`,
    '',
    '## Downloads',
    '',
    `- [Release ${release.tag}](${release.release_url})`,
    `- [Machine-readable downloads](${canonicalUrl('/downloads.json')})`,
    `- [Windows 11 x64 preview installer](${release.windows.url}): Unsigned installer for the current user`,
    `- [Windows SHA-256](${release.windows.sha256_url})`,
    `- [Linux archive](${release.linux.url}): Ubuntu or Debian PC or server`,
    `- [Linux SHA-256](${release.linux.sha256_url})`,
    '',
  ]
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
