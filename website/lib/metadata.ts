import type { Metadata } from 'next'
import { localeAlternates, localeCopy, localizedPath, type Locale } from '@/lib/locales'
import { absoluteAssetUrl, canonicalUrl, site } from '@/lib/site'

type PageCopy = { title: string; description: string }

// Next replaces nested metadata on child routes. Every translation and article
// needs its own canonical URL and title alongside the shared preview image.
export function publicMetadata(locale: Locale, route = '/', page: PageCopy = localeCopy[locale]): Metadata {
  const { title, description } = page
  const url = canonicalUrl(localizedPath(locale, route)) ?? undefined
  const languages = Object.fromEntries(
    Object.entries(localeAlternates(route)).map(([language, path]) => [language, canonicalUrl(path) || path]),
  )
  const preview = absoluteAssetUrl('/media/threadcells-social.png')
  const images = preview ? [{ url: preview, width: 1200, height: 630, alt: localeCopy[locale].title }] : []
  return {
    title,
    description,
    alternates: { canonical: url, languages },
    openGraph: { type: 'website', siteName: site.name, title, description, url, images },
    twitter: { card: 'summary_large_image', title, description, images },
  }
}
