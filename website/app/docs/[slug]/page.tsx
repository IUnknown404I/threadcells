import { publicMetadata } from '@/lib/metadata'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { DocsShell } from '@/components/DocsShell'
import { getDoc, getDocs } from '@/lib/docs'

export const dynamicParams = false

export function generateStaticParams() {
  return getDocs().map(document => ({ slug: document.slug }))
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const document = getDoc(slug)
  if (!document) return {}
  const title = `${document.title} — ThreadCells Docs`
  return publicMetadata('en', `/docs/${slug}`, { title, description: document.description })
}

export default async function DocPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const document = getDoc(slug)
  if (!document) notFound()
  return <DocsShell document={document} documents={getDocs()} />
}
