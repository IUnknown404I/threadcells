import { publicMetadata } from '@/lib/metadata'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { DocsShell } from '@/components/DocsShell'
import { getDoc, getDocs } from '@/lib/docs'
import { isLocale, localeCopy, translatedLocales } from '@/lib/locales'

export const dynamicParams = false

export function generateStaticParams() {
  return translatedLocales.flatMap(locale => getDocs('en').map(document => ({ locale, slug: document.slug })))
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params
  if (!isLocale(locale) || locale === 'en') return {}
  const document = getDoc(slug, locale)
  if (!document) return {}
  const title = `${document.title} — ThreadCells ${localeCopy[locale].docs}`
  return publicMetadata(locale, `/docs/${slug}`, { title, description: document.description })
}

export default async function LocalizedDocPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params
  if (!isLocale(locale) || locale === 'en') notFound()
  const document = getDoc(slug, locale)
  if (!document) notFound()
  return <DocsShell document={document} documents={getDocs(locale)} />
}
