'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, ZoomIn } from '@/components/Icons'
import { localeCopy, type Locale } from '@/lib/locales'

type ZoomableImageProps = {
  src: string
  preview?: string
  alt: string
  width: number
  height: number
  eager?: boolean
  className?: string
  locale: Locale
}

export function ZoomableImage({ src, preview, alt, width, height, eager = false, className = '', locale }: ZoomableImageProps) {
  const copy = localeCopy[locale].screenshot
  const [open, setOpen] = useState(false)
  const [actualSize, setActualSize] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (!open || !dialog.current) return
    const modal = dialog.current
    const opener = trigger.current
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    modal.showModal()
    return () => {
      modal.close()
      document.body.style.overflow = previousOverflow
      opener?.focus({ preventScroll: true })
    }
  }, [open])

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`screenshot-trigger ${className}`}
        onClick={() => { setActualSize(false); setOpen(true) }}
        aria-label={`${copy.expand} ${alt}`}
        aria-haspopup="dialog"
      >
        <img
          src={src}
          srcSet={preview ? `${preview} 768w, ${src} ${width}w` : undefined}
          sizes={preview ? `(max-width: 560px) calc(100vw - 36px), ${width}px` : undefined}
          alt={alt} loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : undefined} width={width} height={height}
        />
        <span className="screenshot-expand"><ZoomIn size={16} /> {copy.expandButton}</span>
      </button>
      {open && createPortal(
        <dialog
          ref={dialog}
          className="screenshot-lightbox"
          aria-label={`${copy.expanded} ${alt}`}
          onCancel={() => setOpen(false)}
          onClick={event => { if (event.target === event.currentTarget) setOpen(false) }}
        >
          <div className="lightbox-toolbar">
            <button type="button" aria-pressed={actualSize} onClick={() => setActualSize(value => !value)}>
              <ZoomIn size={18} /> 100%
            </button>
            <button type="button" onClick={() => setOpen(false)} aria-label={copy.close}>
              <X size={20} /> {copy.closeButton}
            </button>
          </div>
          <div className="lightbox-view" data-actual-size={actualSize} role="region" aria-label={alt} tabIndex={0}>
            <img src={src} alt={alt} width={width} height={height} />
          </div>
        </dialog>,
        document.body,
      )}
    </>
  )
}
