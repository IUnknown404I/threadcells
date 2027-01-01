import type { ReactNode } from 'react'

export function Toggle({ label, value, onChange, children }: { children?: ReactNode; label: string; value: boolean; onChange: (enabled: boolean) => void }) {
  return <label className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-between gap-4">
    {children}
    <input aria-label={label} type="checkbox" checked={value} onChange={e => onChange(e.target.checked)} className="peer sr-only" />
    <span className="relative h-6 w-11 shrink-0 rounded-full bg-gray-600 peer-checked:bg-emerald-600 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-400 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white motion-safe:after:transition-transform peer-checked:after:translate-x-5" />
  </label>
}
