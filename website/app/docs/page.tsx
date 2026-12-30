import { publicMetadata } from '@/lib/metadata'
import type { Metadata } from 'next'
import { DocsIndex } from '@/components/DocsIndex'
import { localeCopy } from '@/lib/locales'

const copy = localeCopy.en

export const metadata: Metadata = publicMetadata('en', '/docs', {
  title: `ThreadCells ${copy.docs}`,
  description: copy.docsUi.indexDescription,
})

export default function DocsIndexPage() { return <DocsIndex locale="en" /> }
