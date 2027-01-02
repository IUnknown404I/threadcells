import { useRef } from 'react'
import { HardDrive, RotateCcw } from 'lucide-react'
import type { DiskPolicy } from '../api'
import { useI18n } from '../i18n'

export const defaultDisk: DiskPolicy = { mode: 'used_percent', warning: 70, danger: 85, critical: 92 }
const freeSpace: DiskPolicy = { mode: 'free_gib', warning: 30, danger: 15, critical: 5 }
export const validDisk = ({mode, warning, danger, critical}: DiskPolicy) =>
  [warning, danger, critical].every(n => Number.isInteger(n) && n > 0) &&
  (mode === 'used_percent' ? warning < danger && danger < critical && critical <= 100
    : warning > danger && danger > critical && warning <= 1048576)

export function DiskEditor({policy, change, disabled}: {policy: DiskPolicy; change: (policy: DiskPolicy) => void; disabled: boolean}) {
  const {t} = useI18n()
  const drafts = useRef({ used_percent: defaultDisk, free_gib: freeSpace })
  const percent = policy.mode === 'used_percent'
  const valid = validDisk(policy)
  const colors = {warning:'bg-amber-300', danger:'bg-orange-400', critical:'bg-red-400'}
  return <fieldset disabled={disabled} className="min-w-0 space-y-3 border-t border-gray-700/70 pt-3">
    <div className="flex flex-wrap items-center justify-between gap-x-3">
      <h3 className="inline-flex items-center gap-2 font-semibold"><HardDrive size={18} className="text-emerald-300"/>{t('disk.thresholds')}</h3>
      <button type="button" className="flex min-h-10 items-center gap-1.5 text-xs text-emerald-300" onClick={() => change(defaultDisk)}><RotateCcw size={14}/>{t('disk.defaults')}</button>
    </div>
    <div className="grid grid-cols-2 rounded-xl bg-gray-950 p-1">
      {[defaultDisk,freeSpace].map(d => <button key={d.mode} type="button" aria-pressed={policy.mode === d.mode}
        onClick={() => { if (d.mode !== policy.mode) { drafts.current[policy.mode] = policy; change(drafts.current[d.mode]) } }}
        className="min-h-11 rounded-lg px-1 text-sm text-gray-300 hover:text-white aria-pressed:bg-emerald-700 aria-pressed:text-white">{t(d.mode === 'used_percent' ? 'disk.used' : 'disk.free')}</button>)}
    </div>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {(['warning','danger','critical'] as const).map(k => <label key={k} className="flex min-w-0 flex-col justify-between gap-2 text-sm text-gray-200">
        <span className="flex items-center gap-1.5"><span className={'h-2 w-2 shrink-0 rounded-full '+colors[k]}/>{t(`disk.${k}`)}</span>
        <span className="flex min-h-11 items-center gap-1 rounded-lg border border-gray-600 bg-gray-950 px-3 focus-within:border-emerald-400">
          <input type="text" inputMode="numeric" maxLength={7} aria-invalid={!valid} aria-describedby="disk-hint"
            value={policy[k] || ''} onChange={e => { if (/^\d*$/.test(e.target.value)) change({...policy,[k]:Number(e.target.value)}) }}
            className="min-h-10 w-full min-w-0 bg-transparent text-base font-semibold tabular-nums outline-none" />
          <span aria-hidden="true" className="shrink-0 whitespace-nowrap text-xs text-gray-400">{percent ? '%' : t('disk.unit')}</span>
        </span>
      </label>)}
    </div>
    <p id="disk-hint" role={valid ? undefined : 'alert'} className={'text-xs leading-5 '+(valid ? 'text-gray-300' : 'text-amber-200')}>
      {t(percent ? valid ? 'disk.percentHint' : 'disk.invalidPercent' : valid ? 'disk.freeHint' : 'disk.invalidFree')}
    </p>
  </fieldset>
}
