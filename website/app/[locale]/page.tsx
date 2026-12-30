import { publicMetadata } from '@/lib/metadata'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { LandingPage } from '@/app/page'
import { isLocale, translatedLocales } from '@/lib/locales'

export const dynamicParams = false

export function generateStaticParams() { return translatedLocales.map(locale => ({ locale })) }

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale: value } = await params
  if (!isLocale(value) || value === 'en') return {}
  return publicMetadata(value)
}

export default async function LocalizedLanding({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  if (!isLocale(locale) || locale === 'en') notFound()
  return <LandingPage locale={locale} />
}
