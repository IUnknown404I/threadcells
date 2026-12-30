import { useEffect, useId, useRef, useState } from 'react'

export interface SearchPickerItem { value: string; label: string; detail?: string }

export function SearchPicker({ items, value, onChange, placeholder, searchPlaceholder, emptyLabel, disabled }: {
  items: SearchPickerItem[]; value: string; onChange: (value: string) => void
  placeholder: string; searchPlaceholder: string; emptyLabel: string; disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const trigger = useRef<HTMLButtonElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const listId = useId()
  const search = query.trim().toLowerCase()
  const matches = items.filter(item => `${item.label} ${item.detail || ''}`.toLowerCase().includes(search))
  const selected = items.find(item => item.value === value)

  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  const close = () => {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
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
        onClick={() => { setQuery(''); setOpen(!open) }}
        className="min-h-11 w-full break-words rounded-lg border border-gray-700 bg-gray-900 px-3 text-left text-sm text-gray-200 disabled:opacity-50"
      >
        {selected?.label || placeholder}
      </button>
      {open && (
        <div id={listId} className="absolute z-50 mt-1 w-full overflow-hidden rounded-lg border border-gray-700 bg-gray-900 shadow-xl">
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
          <div className="max-h-56 overflow-auto overscroll-contain">
            {matches.length ? matches.map(item => (
              <button key={item.value} type="button" data-choice aria-pressed={value === item.value}
                onClick={() => select(item.value)}
                className="block min-h-11 w-full break-words px-3 py-2 text-left hover:bg-gray-800 focus:bg-gray-800"
              >
                <span className="block text-sm text-gray-200">{item.label}</span>
                {item.detail && <span className="block text-xs text-gray-400">{item.detail}</span>}
              </button>
            )) : <p role="status" className="px-3 py-3 text-sm text-gray-400">{emptyLabel}</p>}
          </div>
        </div>
      )}
    </div>
  )
}
