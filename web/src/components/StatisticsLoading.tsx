import { BarChart3, RefreshCw } from 'lucide-react'
import { useI18n } from '../i18n'

export function StatisticsHeader({ busy, onRefresh }: { busy: boolean; onRefresh?: () => void }) {
  const { t } = useI18n()
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">{t('statistics.title')}</h2>
      <button onClick={onRefresh} disabled={busy} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-700 px-4 text-sm font-semibold hover:bg-gray-800 disabled:opacity-50">
        <RefreshCw size={15} aria-hidden="true" className={busy && onRefresh ? 'motion-safe:animate-spin' : ''}/>{t('common.refresh')}
      </button>
    </div>
  )
}

export function StatisticsLoading() {
  const { t } = useI18n()
  return (
    <div role="status" className="flex min-h-[50dvh] flex-col items-center justify-center gap-4 text-sm text-gray-300">
      <div aria-hidden="true" className="relative grid size-14 place-items-center rounded-full bg-emerald-400/5 text-emerald-300">
        <span className="absolute inset-0 rounded-full border-2 border-emerald-400/15 border-t-emerald-300 motion-safe:animate-spin" />
        <BarChart3 size={24} />
      </div>
      {t('statistics.loading')}
    </div>
  )
}
