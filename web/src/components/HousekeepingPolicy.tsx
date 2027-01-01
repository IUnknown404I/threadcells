import { Toggle } from './SettingsToggle'
import { useId, useState } from 'react'
import type { HousekeepingSettings } from '../api'
import { useI18n, type TranslationKey } from '../i18n'
import { ChoiceField } from './ChoiceField'

type PolicySpec = { key: string; labelKey: TranslationKey; descriptionKey: TranslationKey; fields: Array<{ key: string; labelKey: TranslationKey; unit: 'hours' | 'days' | 'count' }> }
const POLICY_SPECS: PolicySpec[] = [
  { key: 'logs', labelKey: 'housekeeping.class.logs', descriptionKey: 'housekeeping.class.logsHelp', fields: [{ key: 'compress_after_minutes', labelKey: 'housekeeping.field.compressLogs', unit: 'hours' }, { key: 'retain_minutes', labelKey: 'housekeeping.field.retainLogs', unit: 'days' }] },
  { key: 'attachments', labelKey: 'housekeeping.class.attachments', descriptionKey: 'housekeeping.class.attachmentsHelp', fields: [{ key: 'retain_minutes', labelKey: 'housekeeping.field.retainAttachments', unit: 'days' }] },
  { key: 'ephemeral', labelKey: 'housekeeping.class.ephemeral', descriptionKey: 'housekeeping.class.ephemeralHelp', fields: [] },
  { key: 'browser_cache', labelKey: 'housekeeping.class.browser', descriptionKey: 'housekeeping.class.browserHelp', fields: [{ key: 'retain_minutes', labelKey: 'housekeeping.field.retainBrowser', unit: 'days' }] },
  { key: 'package_cache', labelKey: 'housekeeping.class.package', descriptionKey: 'housekeeping.class.packageHelp', fields: [] },
  { key: 'releases', labelKey: 'housekeeping.class.releases', descriptionKey: 'housekeeping.class.releasesHelp', fields: [{ key: 'retain_count', labelKey: 'housekeeping.field.keepReleases', unit: 'count' }, { key: 'retain_minutes', labelKey: 'housekeeping.field.retainReleases', unit: 'days' }] },
  { key: 'backups', labelKey: 'housekeeping.class.backups', descriptionKey: 'housekeeping.class.backupsHelp', fields: [] },
]

const WINDOWS_SPECS: PolicySpec[] = [
  { key: 'logs', labelKey: 'housekeeping.class.logs', descriptionKey: 'storage.logHelp', fields: [{ key: 'retain_minutes', labelKey: 'storage.retention', unit: 'days' }] },
  { key: 'ephemeral', labelKey: 'housekeeping.class.ephemeral', descriptionKey: 'storage.tempHelp', fields: [{ key: 'retain_minutes', labelKey: 'storage.retention', unit: 'hours' }] },
  { key: 'worktrees', labelKey: 'storage.worktrees', descriptionKey: 'storage.worktreeRule', fields: [{ key: 'retain_minutes', labelKey: 'storage.retention', unit: 'days' }] },
]

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
type Weekday = (typeof WEEKDAYS)[number]
const weekdayKey = (day: Weekday) => `housekeeping.weekday.${day}` as TranslationKey

const numberClass = 'min-h-11 min-w-0 flex-1 rounded-lg border border-gray-700 bg-gray-950 px-3 text-sm text-gray-100 invalid:border-amber-500'
const scales = { days: 1440, hours: 60, minutes: 1, count: 1 }

function RetentionInput({ spec, field, value, minimum, onChange }: {
  spec: PolicySpec; field: PolicySpec['fields'][number]; value: number; minimum: number
  onChange: (next: number) => void
}) {
  const { t } = useI18n()
  const id = useId()
  const [unit, setUnit] = useState<keyof typeof scales>(() => value % scales[field.unit] === 0 ? field.unit : value % 60 === 0 ? 'hours' : 'minutes')
  const scale = scales[unit]
  const min = Math.ceil(minimum / scale)
  const max = Math.floor(525600 / scale)
  const name = `${t(spec.labelKey)} ${t(field.labelKey)}`
  return <div>
    <label htmlFor={id} className="block text-xs text-gray-300">{t(field.labelKey)}</label>
    <div className="mt-1 flex min-w-0 items-center gap-1.5">
      <input id={id} type="number" inputMode="numeric" required min={min} max={max} step={1} value={value ? value / scale : ''}
        aria-label={name} aria-describedby={id + '-bounds'} className={numberClass} onChange={e => onChange(Number(e.target.value) * scale)} />
      {unit !== 'count' && <ChoiceField label={name + ' · ' + t('storage.period')} value={unit}
        onChange={choice => {
          const next = choice as keyof typeof scales
          setUnit(next)
          onChange(value / scale * scales[next])
        }}
        options={(['days', 'hours', 'minutes'] as const).map(value => ({ value, label: t(`housekeeping.unit.${value}`) }))} />}
    </div>
    <p id={id + '-bounds'} className={value / scale < min || value / scale > max || !Number.isInteger(value / scale) ? 'mt-1 text-xs text-amber-200' : 'sr-only'}>{t('storage.between', { min, max })}</p>
  </div>
}

export type PolicyState = 'idle' | 'saving' | 'saved' | 'error' | 'cancelled'

export function HousekeepingPolicy({ settings, onEdit, onSave, onReset, state, disabled, canSave }: {
  settings: HousekeepingSettings; onEdit: (settings: HousekeepingSettings) => void
  onSave: () => void; onReset?: () => void; state: PolicyState; disabled: boolean; canSave: boolean
}) {
  const { t } = useI18n()
  const [invalidField, setInvalidField] = useState<string | null>(null)
  const windows = settings.platform === 'windows'
  const specs = windows ? WINDOWS_SPECS : POLICY_SPECS
  const frequent = /^(.*)([mhd])$/.exec(settings.schedule.frequent) || ['', '6', 'h']
  const weekly = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (\d\d:\d\d) UTC$/.exec(settings.schedule.weekly || '') || ['', 'Sun', '04:00']
  const min = frequent[2] === 'm' ? 15 : 1
  const max = frequent[2] === 'm' ? 9999 : frequent[2] === 'h' ? 8760 : 365
  const schedule = (changes: Partial<HousekeepingSettings['schedule']>) => {
    setInvalidField(null)
    onEdit({ ...settings, schedule: { ...settings.schedule, ...changes } })
  }
  const setWeekly = (day: string, time: string) => schedule({ weekly: `${day} ${time} UTC` })
  const clockOptions = (count: number) => Array.from({ length: count }, (_, index) => {
    const value = String(index).padStart(2, '0')
    return { value, label: value }
  })
  const update = (category: string, key: string, value: boolean | number) => {
    setInvalidField(null)
    onEdit({ ...settings, policy: { ...settings.policy, [category]: { ...settings.policy[category], [key]: value } } })
  }
  return <form noValidate onSubmit={event => {
    event.preventDefault()
    const invalid = event.currentTarget.querySelector<HTMLInputElement>('input:invalid')
    if (invalid) {
      setInvalidField(invalid.getAttribute('aria-label') || '')
      invalid.focus()
      return
    }
    onSave()
  }}>
    <fieldset className="min-w-0 space-y-4" disabled={disabled || !canSave}>
      <section aria-labelledby="cleanup-policy-heading">
        <h2 id="cleanup-policy-heading" className="text-base font-semibold text-gray-100">{t('housekeeping.policy')}</h2>
        <p className="mt-1 text-sm text-gray-400">{t('housekeeping.policyHelp')}</p>
        <div className="mt-3 grid gap-x-8 sm:grid-cols-2 xl:grid-cols-3">
          {specs.map(spec => {
            const policy = settings.policy[spec.key]
            const protectedClass = spec.key === 'backups'
            if (!policy) return null
            return <fieldset key={spec.key} className="flex min-w-0 flex-col border-t border-gray-800 pb-5 pt-2">
              <legend className="sr-only">{t(spec.labelKey)}</legend>
              <div className="flex min-h-11 items-center justify-between gap-3">
                <h3 className="text-sm font-medium text-gray-100">{t(spec.labelKey)}</h3>
                {!protectedClass && <Toggle label={t('housekeeping.enableClass', { name: t(spec.labelKey) })} value={Boolean(policy.enabled)} onChange={value => update(spec.key, 'enabled', value)} />}
              </div>
              <p className="mb-3 text-xs leading-5 text-gray-400">{t(spec.descriptionKey)}</p>
              {protectedClass && <span className="inline-flex self-start rounded-full bg-emerald-500/10 px-2 py-1 text-xs text-emerald-300">{t('housekeeping.protectedInventory')}</span>}
              <div className="mt-auto space-y-2">
                {spec.fields.map(field => <RetentionInput key={field.key} spec={spec} field={field}
                  minimum={windows ? (spec.key === 'worktrees' ? 1440 : 60) : 1}
                  value={Number(policy[field.key])} onChange={value => update(spec.key, field.key, value)} />)}
              </div>
            </fieldset>
          })}
        </div>
        {windows && <p className="mt-2 text-xs leading-5 text-gray-400">{t('storage.windowsCache')}</p>}
      </section>
      <section className="border-t border-gray-800 pt-5" aria-labelledby="schedule-heading">
        <h2 id="schedule-heading" className="text-base font-semibold text-gray-100">{t('housekeeping.schedule')}</h2>
        <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-4">
          {windows && <div>
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-medium text-gray-200">{t('storage.auto')}</h3>
              <Toggle label={t('storage.activate')} value={settings.schedule.enabled === 'on'} onChange={checked => schedule({ enabled: checked ? 'on' : 'off' })} />
            </div>
            <p className="text-xs leading-5 text-gray-400">{t('storage.windowsSchedule')}</p>
          </div>}
          <fieldset className="min-w-0">
            <legend className="text-sm font-medium text-gray-200">{t(windows ? 'storage.frequency' : 'housekeeping.frequentMaintenance')}</legend>
            <p className="mt-1 text-xs leading-5 text-gray-400">{t('storage.between', { min, max })}</p>
            <div className="mt-3 flex gap-1.5">
              <input aria-label={t('housekeeping.frequentValue')} type="number" inputMode="numeric" min={min} max={max} required step={1}
                value={frequent[1]} onChange={event => schedule({ frequent: (event.target.value ? Number(event.target.value).toString() : '') + frequent[2] })} className={numberClass} />
              <ChoiceField label={t('housekeeping.frequentUnit')} value={frequent[2]} onChange={unit => schedule({ frequent: frequent[1] + unit })}
                options={[{ value: 'm', label: t('housekeeping.unit.minutes') }, { value: 'h', label: t('housekeeping.unit.hours') }, { value: 'd', label: t('housekeeping.unit.days') }]} />
            </div>
          </fieldset>
          {!windows && <>
            <fieldset className="min-w-0">
            <legend className="text-sm font-medium text-gray-200">{t('housekeeping.weeklyMaintenance')}</legend>
            <p className="mt-1 text-xs text-gray-400">{t('housekeeping.weeklyHelp')}</p>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <ChoiceField label={t('housekeeping.weeklyDay')} value={weekly[1]} className="grow"
              onChange={day => setWeekly(day, weekly[2])} options={WEEKDAYS.map(day => ({ value: day, label: t(weekdayKey(day)) }))} />
            <div role="group" aria-label={t('housekeeping.weeklyTime')} className="flex items-center gap-1">
              <ChoiceField label={t('housekeeping.hour')} value={weekly[2].slice(0, 2)} options={clockOptions(24)}
                onChange={hour => setWeekly(weekly[1], hour + weekly[2].slice(2))} />
              <span aria-hidden="true">:</span>
              <ChoiceField label={t('housekeeping.minute')} value={weekly[2].slice(3)} options={clockOptions(60)}
                onChange={minute => setWeekly(weekly[1], weekly[2].slice(0, 3) + minute)} />
            </div>
            </div>
            </fieldset>
            <div>
            <h3 className="text-sm font-medium text-gray-200">{t('housekeeping.diskPressure')}</h3>
            <p className="mt-1 text-xs leading-5 text-gray-400">{t('housekeeping.diskPressureHelp')}</p>
            <span className="mt-3 inline-flex rounded-full bg-red-500/10 px-2 py-1 text-xs text-red-300">{t('housekeeping.onRed')}</span>
            </div>
          </>}
        </div>
        {windows && settings.schedule.enabled === 'on' && <p className="mt-4 text-xs leading-5 text-amber-200">{t('storage.autoWarn')}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="submit" disabled={!canSave} className="min-h-11 rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-gray-950 hover:bg-emerald-300 disabled:opacity-40">
            {t(state === 'saving' ? 'common.saving' : 'housekeeping.savePolicy')}
          </button>
          {onReset && <span className="text-xs text-amber-200">{t('storage.changed')}</span>}
        </div>
        {state === 'saved' && <p role="status" className="mt-2 text-sm text-emerald-200">{t('settings.policySaved')}</p>}
        {invalidField !== null && <p role="alert" className="mt-2 text-sm text-amber-200">{[t('form.invalid'), invalidField].filter(Boolean).join(' · ')}</p>}
        {(state === 'error' || state === 'cancelled') && <p role="alert" className="mt-2 text-sm text-red-300">{t(state === 'cancelled' ? 'storage.cancelled' : 'housekeeping.saveFailed')}</p>}
      </section>
    </fieldset>
    {onReset && <button type="button" disabled={disabled} onClick={onReset} className="mt-2 min-h-11 rounded-lg border border-gray-700 px-4 py-2 text-sm text-gray-200 hover:bg-gray-700 disabled:opacity-40">
      {t('storage.reset')}
    </button>}
  </form>
}
