import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { api, type HousekeepingStorage, type OrchestrationCapacity } from '../api'
import { useI18n, type TranslationKey } from '../i18n'
import { resourceStateTranslationKey } from './StatusBadge'

export function bytes(value: unknown) {
  const amount = Number(value || 0)
  const size = Math.abs(amount)
  if (size < 1024) return `${amount} B`
  if (size < 1024 ** 2) return `${(amount / 1024).toFixed(1)} KiB`
  if (size < 1024 ** 3) return `${(amount / 1024 ** 2).toFixed(1)} MiB`
  if (size < 1024 ** 4) return `${(amount / 1024 ** 3).toFixed(2)} GiB`
  return `${(amount / 1024 ** 4).toFixed(2)} TiB`
}

const categories = new Map<string, TranslationKey>([
  ['worktrees', 'storage.worktrees'], ['database', 'storage.database'], ['output', 'storage.output'],
  ['cache', 'storage.cache'], ['other', 'storage.other'], ['build_artifact', 'storage.artifacts'],
  ['session_workspaces', 'storage.workspaces'], ['reproducible_cache', 'storage.reproducible'],
  ['logs', 'housekeeping.class.logs'], ['backups', 'housekeeping.class.backups'],
  ['attachments', 'housekeeping.class.attachments'], ['ephemeral', 'housekeeping.class.ephemeral'],
  ['package_cache', 'housekeeping.class.package'], ['browser_cache', 'housekeeping.class.browser'],
  ['releases', 'housekeeping.class.releases'],
])

export function categoryLabel(category: string, t: (key: TranslationKey) => string) {
  const key = categories.get(category)
  return key ? t(key) : category
}

const colors: Record<string, string> = {
  worktrees: 'bg-emerald-400', database: 'bg-sky-400', logs: 'bg-amber-400',
  output: 'bg-violet-400', cache: 'bg-rose-400', other: 'bg-slate-400',
}

export function StorageOverview({ disk, revision }: {
  disk?: OrchestrationCapacity['root_disk']
  revision: number
}) {
  const { t, locale } = useI18n()
  const [inventory, setInventory] = useState<HousekeepingStorage | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    api.getHousekeepingStorage(controller.signal).then(data => {
      if (controller.signal.aborted) return
      setInventory(data?.total_bytes > 0 && Array.isArray(data.categories) ? data : null)
    }).catch(() => {
      if (!controller.signal.aborted) setInventory(null)
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [refresh, revision])

  const percent = inventory
    ? Math.min(100, Math.max(0, Math.round(inventory.used_bytes / inventory.total_bytes * 1000) / 10))
    : disk?.used_percent
  const free = inventory ? bytes(inventory.free_bytes) : disk ? bytes(disk.free_gib * 1024 ** 3) : null
  const health = disk?.state || (percent == null ? undefined : percent >= 92 ? 'CRITICAL' : percent >= 85 ? 'RED' : percent >= 70 ? 'YELLOW' : 'GREEN')
  const tone = health === 'CRITICAL' || health === 'RED' ? 'text-rose-300' : health === 'YELLOW' ? 'text-amber-300' : 'text-emerald-300'
  const rows = [...(inventory?.categories || [])].sort((a, b) => b.bytes - a.bytes)
  const total = rows.reduce((sum, row) => sum + row.bytes, 0)
  return <section aria-label={t('storage.title')} aria-busy={loading} className="grid min-w-0 gap-5 rounded-2xl border border-gray-700/70 bg-gradient-to-br from-gray-800/90 to-gray-900 p-4 sm:p-5 lg:grid-cols-[minmax(16rem,0.9fr)_minmax(0,1.6fr)]">
    <div className="flex flex-wrap items-center gap-4 lg:border-r lg:border-gray-700/80 lg:pr-4">
      {percent != null && <div className="relative grid h-24 w-24 shrink-0 place-items-center sm:h-28 sm:w-28">
        <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0 -rotate-90">
          <circle cx="50" cy="50" r="44" fill="none" strokeWidth="7" stroke="currentColor" className="text-gray-700" />
          <circle cx="50" cy="50" r="44" fill="none" strokeWidth="7" stroke="currentColor" pathLength="100"
            strokeDasharray={`${percent} 100`} strokeLinecap={percent > 0 ? 'round' : 'butt'} className={tone} />
        </svg>
        <span className="text-lg font-semibold tabular-nums text-white sm:text-xl">{percent.toLocaleString(locale)}%</span>
      </div>}
      <div className="min-w-0 flex-1 basis-28">
        <h2 className="text-sm text-gray-300">{t('storage.disk')}</h2>
        <p className="mt-1 text-lg font-semibold leading-snug text-gray-50">{free !== null ? t('storage.free', { value: free }) : t('output.unavailable')}</p>
        {inventory && <p className="mt-1 text-xs text-gray-400">{t('storage.used', { used: bytes(inventory.used_bytes), total: bytes(inventory.total_bytes) })}</p>}
        {health && <p className={`mt-2 text-xs font-medium ${tone}`}>{t(resourceStateTranslationKey(health))}</p>}
      </div>
    </div>
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className="text-sm font-medium text-gray-100">{t('storage.files')}</h2>
        <div className="flex items-center gap-2">
          {inventory && <span className="text-base font-semibold tabular-nums text-white">{bytes(total)}</span>}
          <button type="button" disabled={loading} onClick={() => setRefresh(n => n + 1)} title={t('storage.retry')} aria-label={t('storage.retry')}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-gray-300 hover:bg-gray-700 hover:text-white disabled:opacity-60">
            <RefreshCw size={16} aria-hidden="true" className={loading ? 'motion-safe:animate-spin' : ''} />
          </button>
        </div>
      </div>
      {!inventory ? <p className="text-sm text-gray-400">{t(loading ? 'storage.pending' : 'storage.failed')}</p> : <>
        <div aria-hidden="true" className="mt-1 flex h-3 w-full overflow-hidden rounded-full bg-gray-700">
          {total > 0 && rows.map(row => <span key={row.category} className={colors[row.category] || colors.other} style={{ width: `${100 * row.bytes / total}%` }} />)}
        </div>
        <dl className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-x-6 gap-y-3">
          {rows.map(row => <div key={row.category} className="flex min-w-0 items-baseline justify-between gap-2 text-xs">
            <dt className="flex min-w-0 items-baseline gap-2 text-gray-300">
              <span className={`h-2 w-2 shrink-0 rounded-full ${colors[row.category] || colors.other}`} />
              <span>{categoryLabel(row.category, t)} <span className="text-gray-400" title={t('storage.items', { count: row.count })}>({row.count.toLocaleString(locale)})</span></span>
            </dt>
            <dd className="shrink-0 font-medium tabular-nums text-gray-100">{bytes(row.bytes)}</dd>
          </div>)}
        </dl>
        {inventory.partial && <p className="mt-3 text-xs leading-5 text-amber-200">{t('storage.partial')}</p>}
      </>}
    </div>
  </section>
}
