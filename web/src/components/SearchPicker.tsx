import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'

export interface SearchPickerItem { value: string; label: string; detail?: string; icon?: React.ReactNode }

export function SearchPicker({ items, value, onChange, placeholder, searchPlaceholder, emptyLabel, disabled }: {
  items: SearchPickerItem[]; value: string; onChange: (value: string) => void
  placeholder: string; searchPlaceholder: string; emptyLabel: string; disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const focusSearch = useRef(true)

  const trigger = useRef<HTMLButtonElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const listId = useId()
  const search = query.trim().toLowerCase()
  const matches = items.filter(item => `${item.value} ${item.label} ${item.detail || ''}`.toLowerCase().includes(search))
  const selected = items.find(item => item.value === value)

  useLayoutEffect(() => {
    if (!open) return
    // Touch users can pick from the list without first dismissing a keyboard.
    // Reveal the options as well as the search box inside scrolling forms.
    if (focusSearch.current) inputRef.current?.focus({ preventScroll: true })
    const reveal = () => popup.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    reveal()
    window.visualViewport?.addEventListener('resize', reveal)
    return () => window.visualViewport?.removeEventListener('resize', reveal)
  }, [open])

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  const close = () => {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
    trigger.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }
  const select = (next: string) => {
    onChange(next)
    close()
  }

  return (
    <div ref={root} className="relative min-w-0"
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing || !open) return
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          close()
        }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          const choices = [...event.currentTarget.querySelectorAll<HTMLElement>('input, [data-choice]')]
          const index = choices.indexOf(event.target as HTMLElement)
          const step = event.key === 'ArrowDown' ? 1 : -1
          choices[(index + step + choices.length) % choices.length]?.focus()
        }
      }}
    >
      <button type="button" ref={trigger} disabled={disabled} aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={event => {
          focusSearch.current = !event.detail || !window.matchMedia?.('(pointer: coarse)')?.matches
          setQuery('')
          setOpen(!open)
        }}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-gray-700 bg-gray-900 px-3 text-left text-sm text-gray-200 hover:border-emerald-400 aria-expanded:border-emerald-400 disabled:opacity-50"
      >
        <span className="flex min-w-0 items-center gap-2 [overflow-wrap:anywhere]">{selected?.icon}{selected?.label || placeholder}</span>
        <ChevronDown size={15} className={`shrink-0 text-gray-400 ${open ? 'rotate-180' : ''}`} aria-hidden="true"/>
      </button>
      {open && (
        <div ref={popup} id={listId} className="absolute z-50 mt-1 w-full scroll-my-1 overflow-hidden rounded-lg border border-gray-700 bg-gray-900 shadow-xl">
          <input ref={inputRef} value={query} onChange={event => setQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && matches[0]) {
                event.preventDefault()
                select(matches[0].value)
              }
            }}
            aria-label={searchPlaceholder} placeholder={searchPlaceholder}
            className="min-h-11 w-full border-b border-gray-700 bg-gray-950 px-3 py-2 text-sm text-gray-200 outline-none"
          />
          <div className="max-h-[min(14rem,35dvh)] overflow-auto overscroll-contain">
            {matches.length ? matches.map(item => (
              <button key={item.value} type="button" data-choice aria-pressed={value === item.value}
                aria-label={[item.label, item.detail].filter(Boolean).join(' ')}
                onClick={() => select(item.value)}
                className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left hover:bg-gray-800 focus:bg-gray-800 aria-pressed:bg-emerald-900/30"
              >
                {item.icon}
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <span className="block text-sm text-gray-200">{item.label}</span>
                  {item.detail && <span className="block text-xs text-gray-400">{item.detail}</span>}
                </span>
                {value === item.value && <Check size={16} aria-hidden="true" className="shrink-0 text-emerald-300"/>}
              </button>
            )) : <p role="status" className="px-3 py-3 text-sm text-gray-400">{emptyLabel}</p>}
          </div>
        </div>
      )}
    </div>
  )
}
