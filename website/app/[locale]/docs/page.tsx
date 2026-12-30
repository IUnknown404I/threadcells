import { publicMetadata } from '@/lib/metadata'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { DocsIndex } from '@/components/DocsIndex'
import { isLocale, localeCopy, translatedLocales } from '@/lib/locales'

export const dynamicParams = false

export function generateStaticParams() {
  return translatedLocales.map(locale => ({ locale }))
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params
  if (!isLocale(locale) || locale === 'en') return {}
  const copy = localeCopy[locale]
  return publicMetadata(locale, '/docs', {
    title: `ThreadCells — ${copy.docs}`,
    description: copy.docsUi.indexDescription,
  })
}

export default async function LocalizedDocsIndex({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  if (!isLocale(locale) || locale === 'en') notFound()
  return <DocsIndex locale={locale} />
}
