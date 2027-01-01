import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'

type Choice = { icon?: ReactNode; value: string; label: string; disabled?: boolean }

interface ChoiceFieldProps {
  label: string
  value: string
  options: Choice[]
  onChange: (value: string) => void
  disabled?: boolean
  className?: string
}

// A select-only combobox. Keep focus on the trigger so dialogs, virtual
// keyboards and the listbox agree about which control owns the next key.
export function ChoiceField({ label, value, options, onChange, disabled, className = '' }: ChoiceFieldProps) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<number | null>(null)
  const [position, setPosition] = useState<CSSProperties>()
  const search = useRef({ text: '', time: 0 })
  const selected = options.findIndex(option => option.value === value)
  const enabled = options.flatMap((opt, i) => opt.disabled ? [] : [i])
  const open = active !== null && !disabled && enabled.length > 0
  const current = active !== null && enabled.includes(active) ? active : enabled[0]
  const close = () => { setActive(null); search.current.text = '' }
  const choose = (index: number) => {
    if (!enabled.includes(index)) return
    close()
    button.current?.focus({ preventScroll: true })
    onChange(options[index].value)
  }

  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const box = button.current?.getBoundingClientRect()
      if (!box) return
      const margin = 8
      const viewport = window.visualViewport
      const height = viewport?.height ?? window.innerHeight
      const width = Math.min(Math.max(box.width, 160), (viewport?.width ?? window.innerWidth) - margin * 2)
      const roomBelow = height - box.bottom - 2 * margin
      const above = roomBelow < Math.min(200, options.length * 44) && box.top > roomBelow
      setPosition({
        width,
        left: Math.max(margin, Math.min(box.left, (viewport?.width ?? window.innerWidth) - width - margin)),
        top: above ? box.top - 4 : box.bottom + 4,
        transform: above ? 'translateY(-100%)' : undefined,
        maxHeight: Math.max(48, Math.min(300, above ? box.top - 2 * margin : roomBelow)),
      })
    }
    const reposition = (event: Event) => { if (event.target !== list.current) place() }
    const outside = (e: Event) => {
      if (!(e.target instanceof Node) || button.current?.contains(e.target) || list.current?.contains(e.target)) return
      close()
    }
    place()
    window.addEventListener('resize', place)
    window.visualViewport?.addEventListener('resize', place)
    document.addEventListener('scroll', reposition, true)
    document.addEventListener('pointerdown', outside, true)
    return () => {
      window.removeEventListener('resize', place)
      window.visualViewport?.removeEventListener('resize', place)
      document.removeEventListener('scroll', reposition, true)
      document.removeEventListener('pointerdown', outside, true)
    }
  }, [open, options.length])

  useEffect(() => {
    if (!open || !list.current) return
    const row = list.current.children[current] as HTMLElement | undefined
    if (!row) return
    if (row.offsetTop < list.current.scrollTop) list.current.scrollTop = row.offsetTop
    else if (row.offsetTop + row.offsetHeight > list.current.clientHeight + list.current.scrollTop) {
      list.current.scrollTop = row.offsetTop + row.offsetHeight - list.current.clientHeight
    }
  }, [open, current])
  useEffect(() => { if (disabled || !options.length) close() }, [disabled, options.length])

  return <>
    <button ref={button} role="combobox" aria-label={label} aria-expanded={open}
      aria-controls={open ? id : undefined} aria-activedescendant={open ? `${id}-${current}` : undefined}
      type="button" className={`choice-trigger ${className}`} value={value} disabled={disabled || !enabled.length}
      onBlur={close}
      onClick={() => open ? close() : setActive(enabled.includes(selected) ? selected : enabled[0])}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing || event.metaKey || event.ctrlKey) return
        const key = event.key
        if (key === 'Tab') { close(); return }
        if (key === 'Escape') {
          if (!open) return
          event.preventDefault()
          event.stopPropagation()
          close()
          return
        }
        if (key === 'Enter' || key === ' ') {
          event.preventDefault()
          if (open) choose(current)
          else setActive(enabled.includes(selected) ? selected : enabled[0])
          return
        }
        if (key === 'Home' || key === 'End') {
          event.preventDefault()
          setActive(key === 'Home' ? enabled[0] : enabled[enabled.length - 1])
          return
        }
        if (key === 'ArrowDown' || key === 'ArrowUp') {
          event.preventDefault()
          if (!open) setActive(enabled.includes(selected) ? selected : enabled[0])
          else setActive(enabled[(enabled.indexOf(current) + (key === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length])
          return
        }
        if (key.length === 1 && !event.altKey) {
          event.preventDefault()
          const now = Date.now()
          const text = (now - search.current.time < 750 ? search.current.text : '') + key.toLocaleLowerCase()
          search.current = { text, time: now }
          const found = enabled.find(i => options[i].label.toLocaleLowerCase().startsWith(text))
          if (found !== undefined) setActive(found)
        }
      }}>
      <span className="inline-flex min-w-0 items-center gap-2 truncate">{options[selected]?.icon}{options[selected]?.label || label}</span>
      <ChevronDown size={15} className="shrink-0 text-gray-400" aria-hidden="true"/>
    </button>
    {open && createPortal(<div id={id} role="listbox" aria-label={label} ref={list}
      style={position} className="choice-list"
      onMouseDown={event => event.preventDefault()}
      onClick={event => { event.stopPropagation(); event.preventDefault() }}>
      {options.map((option, i) => <div role="option" id={`${id}-${i}`} key={option.value}
        aria-disabled={option.disabled} aria-selected={i === selected} data-active={i === current}
        onClick={() => choose(i)}>
        <span className="inline-flex items-center gap-2">{option.icon}{option.label}</span>
        {i === selected && <Check size={16} className="shrink-0 text-emerald-300" aria-hidden="true"/>}
      </div>)}
    </div>, button.current?.closest('[role="dialog"]') ?? document.body)}
  </>
}
