'use client'

import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { X, ZoomIn, ZoomOut } from '@/components/Icons'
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
  const viewport = useRef<HTMLDivElement>(null)
  const point = useRef<{ x: number; y: number } | null>(null)

  const zoom = (event?: MouseEvent<HTMLButtonElement>) => {
    point.current = null
    if (!actualSize && event?.detail) {
      const image = event.currentTarget.getBoundingClientRect()
      point.current = {
        x: (event.clientX - image.left) / image.width,
        y: (event.clientY - image.top) / image.height,
      }
    }
    setActualSize(value => !value)
  }

  useLayoutEffect(() => {
    const view = viewport.current
    if (!view || !actualSize) return
    const target = point.current
    if (target) {
      view.scrollLeft = target.x * view.scrollWidth - view.clientWidth / 2
      view.scrollTop = target.y * view.scrollHeight - view.clientHeight / 2
    } else if (src.endsWith('/threadcells-history.webp')) {
      // The history drawer occupies the right side of the captured window.
      // Keep the start of each line visible even on a narrow phone.
      view.scrollLeft = view.scrollWidth * 0.53
      view.scrollTop = Math.min(view.scrollHeight / 4, (view.scrollHeight - view.clientHeight) / 2)
    }
  }, [actualSize, src])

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
          onKeyDown={event => {
            if (!actualSize || event.altKey || event.ctrlKey || event.metaKey) return
            const view = viewport.current
            if (!view) return
            const x = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
            const y = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
            if (!x && !y) return
            event.preventDefault()
            view.scrollBy(x * view.clientWidth / 3, y * view.clientHeight / 3)
          }}
          onClick={event => { if (event.target === event.currentTarget) setOpen(false) }}
        >
          <div className="lightbox-toolbar">
            <button type="button" aria-pressed={actualSize} onClick={() => zoom()} title={actualSize ? copy.fit : copy.expandButton}>
              {actualSize ? <ZoomOut /> : <ZoomIn />} 100%
            </button>
            <button type="button" onClick={() => setOpen(false)} aria-label={copy.close}>
              <X size={20} /> {copy.closeButton}
            </button>
          </div>
          <div ref={viewport} className="lightbox-view" data-actual-size={actualSize} role="region" aria-label={alt}>
            <button type="button" className="lightbox-image" onClick={zoom} aria-label={actualSize ? copy.fit : copy.expandButton}>
              <img src={src} alt={alt} width={width} height={height} />
            </button>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  )
}
