'use client'

import { Fragment, useEffect, useRef, useState } from 'react'
import { Check, Copy } from '@/components/Icons'
import { localeCopy, type Locale } from '@/lib/locales'

export function CodeBlock({ code, language, locale }: { code: string; language?: string; locale: Locale }) {
  const [state, setState] = useState<'copy' | 'copied' | 'manual'>('copy')
  const content = useRef<HTMLElement>(null)
  const labels = localeCopy[locale].docsUi

  useEffect(() => {
    if (state === 'copy') return
    const timeout = window.setTimeout(() => setState('copy'), state === 'copied' ? 1800 : 5000)
    return () => window.clearTimeout(timeout)
  }, [state])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setState('copied')
    } catch {
      // Clipboard permissions and secure-context requirements vary by browser.
      if (content.current) {
        const range = document.createRange()
        range.selectNodeContents(content.current)
        const selection = window.getSelection()
        selection?.removeAllRanges()
        selection?.addRange(range)
      }
      setState('manual')
    }
  }

  return (
    <div className="docs-code-block">
      <div className="docs-code-toolbar">
        <span>{language || 'text'}</span>
        <button type="button" onClick={() => void copy()}>
          {state === 'copied' ? <Check size={16} /> : <Copy size={16} />}
          <span aria-live="polite">{labels[state]}</span>
        </button>
      </div>
      <pre tabIndex={0}>
        <code ref={content} data-language={language}>{language === 'bash'
          ? code.split(/\/(?!\/)/).map((part, index) => (
            <Fragment key={index}>{index > 0 && <>/<wbr /></>}{part}</Fragment>
          ))
          : code}</code>
      </pre>
    </div>
  )
}
