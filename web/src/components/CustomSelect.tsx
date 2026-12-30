import { useState, useRef, useEffect } from 'react'
import { ChevronDown, Check } from 'lucide-react'
import { useI18n } from '../i18n'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
  group?: string
  sublabel?: string
}

interface CustomSelectProps {
  value: string
  onChange: (value: string) => void
  options: SelectOption[]
  placeholder?: string
  className?: string
}

export function CustomSelect({ value, onChange, options, placeholder, className = '' }: CustomSelectProps) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const selected = options.find(o => o.value === value)

  // Group options
  const groups: { label: string | null; items: SelectOption[] }[] = []
  const seen = new Set<string>()
  for (const opt of options) {
    const g = opt.group || null
    const key = g || '__ungrouped__'
    if (!seen.has(key)) {
      seen.add(key)
      groups.push({ label: g, items: options.filter(o => (o.group || null) === g) })
    }
  }

  return (
    <div ref={ref} className={`relative ${className}`}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return
        const down = event.key === 'ArrowDown'
        if (down || event.key === 'ArrowUp' || (open && ['Home', 'End'].includes(event.key))) {
          event.preventDefault()
          const root = event.currentTarget
          const key = event.key
          const move = () => {
            const choices = [...root.querySelectorAll<HTMLButtonElement>('button[data-choice]:enabled')]
            if (!choices.length) return
            const current = choices.indexOf(document.activeElement as HTMLButtonElement)
            const next = key === 'Home' ? 0 : key === 'End' ? choices.length - 1
              : current < 0 ? (down ? 0 : choices.length - 1)
                : (current + (down ? 1 : -1) + choices.length) % choices.length
            choices[next].focus()
          }
          if (open) move()
          else {
            setOpen(true)
            requestAnimationFrame(() => { if (root.contains(document.activeElement)) move() })
          }
        }
        if (open && event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          setOpen(false)
          ref.current?.querySelector('button')?.focus()
        }
      }}
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="w-full min-h-11 [overflow-wrap:anywhere] flex items-center justify-between gap-2 bg-gray-900 border border-gray-700 text-sm rounded-lg px-3 py-2.5 focus:border-emerald-500 focus:outline-none transition-colors hover:border-gray-600"
      >
        <span className={selected ? 'text-gray-200' : 'text-gray-500'}>
          {selected ? selected.label : placeholder || t('common.select')}
        </span>
        <ChevronDown size={14} className={`text-gray-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full max-w-[calc(100vw-1.5rem)] bg-gray-900 border border-gray-700 rounded-lg shadow-xl shadow-black/30 max-h-64 overflow-y-auto">
          {groups.map((group, gi) => (
            <div key={gi}>
              {group.label && (
                <div className="px-3 py-1.5 text-[10px] uppercase tracking-wider text-gray-500 font-semibold bg-gray-800/50 sticky top-0">
                  {group.label}
                </div>
              )}
              {group.items.map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  data-choice aria-pressed={value === opt.value}
                  disabled={opt.disabled}
                  onClick={() => {
                    if (!opt.disabled) {
                      ref.current?.querySelector('button')?.focus()
                      onChange(opt.value)
                      setOpen(false)
                    }
                  }}
                  className={`w-full min-h-11 text-left px-3 py-2 flex items-center justify-between gap-2 transition-colors ${
                    opt.disabled
                      ? 'text-gray-600 cursor-not-allowed'
                      : value === opt.value
                        ? 'bg-emerald-900/30 text-emerald-300'
                        : 'text-gray-300 hover:bg-gray-800'
                  }`}
                >
                  <div className="min-w-0">
                    <span className="text-sm block [overflow-wrap:anywhere]">{opt.label}</span>
                    {opt.sublabel && (
                      <span className="text-[11px] text-gray-400 block [overflow-wrap:anywhere]">{opt.sublabel}</span>
                    )}
                  </div>
                  {value === opt.value && <Check size={14} className="text-emerald-400 shrink-0 ml-2" />}
                </button>
              ))}
            </div>
          ))}
          {options.length === 0 && (
            <div className="px-3 py-4 text-sm text-gray-500 text-center">{t('common.noOptions')}</div>
          )}
        </div>
      )}
    </div>
  )
}
