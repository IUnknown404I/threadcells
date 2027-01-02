import { useEffect, useRef, useState } from 'react'
import type { HomeNavigation } from './DashboardHome'
import { Plus, Bot, Layers, Folder, Plug, Users, ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { api, UsageAggregate, UsageStatistics as UsageStatisticsData } from '../api'
import { sessionDisplayName } from '../sessionDisplayName'
import { StatisticsHeader, StatisticsLoading } from './StatisticsLoading'
import { useI18n, type TranslationKey } from '../i18n'

type AggregateKind = 'global' | 'terminal' | 'session' | 'project' | 'provider' | 'profile'

const groupIcons = { terminal: Bot, session: Layers, project: Folder, provider: Plug, profile: Users }

function TokenValue({ value, accent = false, strong = false }: { value: number | null | undefined; accent?: boolean; strong?: boolean }) {
  const { locale, t } = useI18n()
  if (value == null) return <span className="text-[11px] text-gray-500">{t('common.notReported')}</span>
  return <span className={accent ? `font-semibold text-cyan-300 ${strong ? 'text-base' : ''}` : ''}>{value.toLocaleString(locale)}</span>
}

function primaryLabel(row: UsageAggregate, kind: AggregateKind, t: (key: TranslationKey, params?: Record<string, string | number>) => string) {
  if (kind === 'project') return row.label || t('statistics.unknownProject')
  if (kind === 'session') {
    const label = sessionDisplayName(row.label || row.id || t('statistics.unknownSession'))
    return row.legacy ? t('statistics.legacySession', { name: label }) : label
  }
  return row.label || row.id || t('statistics.unknownKind', { kind })
}

const metrics = [
  ['total_tokens', 'common.total'],
  ['provider_run_count', 'statistics.reports'],
  ['input_tokens', 'statistics.input'],
  ['cached_input_tokens', 'statistics.cachedInput'],
  ['output_tokens', 'statistics.output'],
  ['reasoning_output_tokens', 'statistics.reasoning'],
] as const

type Metric = (typeof metrics)[number][0]

function AggregateTable({ title, rows, kind }: { title: string; rows: UsageAggregate[]; kind: AggregateKind }) {
  const { t } = useI18n()
  const [sort, setSort] = useState<{ metric: Metric; ascending: boolean } | null>(null)
  const global = kind === 'global'
  const labels = rows.map(row => primaryLabel(row, kind, t))
  const repeated = new Set(labels.filter((label, index) => labels.indexOf(label) !== index))
  const peak = Math.max(0, ...rows.map(row => row.total_tokens ?? 0))
  const ordered = sort ? [...rows].sort((a, b) => {
    const left = a[sort.metric]
    const right = b[sort.metric]
    if (left == null || right == null) return Number(left == null) - Number(right == null)
    return sort.ascending ? left - right : right - left
  }) : rows
  const Icon = kind === 'global' ? null : groupIcons[kind]
  return (
    <section className={global ? 'min-w-0 rounded-2xl border border-gray-700/60 bg-gray-900 p-4 sm:p-5' : 'min-w-0 pt-4'}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="flex items-center gap-2 font-bold text-white">{Icon && <Icon size={18} aria-hidden="true" className="text-emerald-300" />}{title}</h3>
        {!global && <p className="text-xs text-gray-400">{t('statistics.topTen')}</p>}
      </div>
      {kind === 'session' && <p className="mt-1 text-xs text-gray-400">{t('statistics.legacyHelp')}</p>}
      {!rows.length ? <p className="pt-3 text-sm text-gray-400">{t('statistics.noReports')}</p> :
      <div className="overflow-x-auto scroll-pl-[132px] sm:scroll-pl-[210px]" tabIndex={global ? undefined : 0} role="region" aria-label={title}>
        <table aria-label={title} className={`w-full table-fixed text-left text-sm tabular-nums ${global ? 'usage-summary mt-3' : 'min-w-[840px]'}`}>
          <thead className="text-xs text-gray-400">
            <tr>
              {!global && <th scope="col" className="sticky left-0 z-10 w-[132px] bg-gray-900 font-medium sm:w-1/4">{t(`statistics.${kind}`)}</th>}
              {metrics.map(([metric, label]) => {
                const active = sort?.metric === metric
                const Icon = active ? (sort.ascending ? ArrowUp : ArrowDown) : ArrowUpDown
                return <th key={metric} scope="col" className="pr-1 font-medium" aria-sort={active ? sort.ascending ? 'ascending' : 'descending' : undefined}>
                  {global ? t(label) : <button type="button" className="flex min-h-11 items-center gap-1 text-left hover:text-emerald-300"
                    onClick={() => setSort({ metric, ascending: active && !sort.ascending })}>
                    {t(label)}<Icon size={13} aria-hidden="true" className={active ? 'shrink-0 text-emerald-300' : 'shrink-0 text-gray-500'}/>
                  </button>}
                </th>
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-700/50 text-gray-300">
            {ordered.map((row, index) => (
              <tr key={row.id ?? index} className="hover:bg-gray-800/40">
                {!global && <th scope="row" className="sticky left-0 z-10 break-words bg-gray-900 py-3 pr-4 font-semibold text-gray-100 sm:pr-5">
                  {primaryLabel(row, kind, t)}
                  {(kind === 'project' || repeated.has(primaryLabel(row, kind, t))) && row.id &&
                    <div className="mt-0.5 font-mono text-xs font-normal text-gray-400 [overflow-wrap:anywhere]">{row.id}</div>}
                  {row.total_tokens != null && peak > 0 && (
                    <div aria-hidden="true" className="mt-2 h-1 overflow-hidden rounded-full bg-gray-700/70">
                      <div className="h-full rounded-full bg-emerald-400" style={{ width: `${row.total_tokens / peak * 100}%` }}/>
                    </div>
                  )}
                </th>}
                {metrics.map(([metric, label]) => <td key={metric} className="break-words py-2 pr-2">
                  {global && <span aria-hidden="true" className="mb-1 block text-xs text-gray-400 md:hidden">{t(label)}</span>}
                  <TokenValue value={row[metric]} accent={metric === 'total_tokens'} strong={global}/>
                </td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
    </section>
  )
}

type StatisticsProps = { onNavigate: (destination: HomeNavigation) => void }

function EmptyStatistics({ onNavigate }: StatisticsProps) {
  const { t } = useI18n()
  return (
    <section className="flex min-h-[62dvh] flex-col items-center justify-center py-8 text-center sm:pb-16">
      <svg aria-hidden="true" viewBox="0 0 520 210" className="w-full max-w-[32rem] overflow-visible">
        <defs>
          <radialGradient id="usage-halo">
            <stop stopColor="#24d6b1" stopOpacity=".16"/>
            <stop offset="1" stopColor="#24d6b1" stopOpacity="0"/>
          </radialGradient>
          <linearGradient id="usage-bar" x2="0" y2="1">
            <stop stopColor="#5deaca" stopOpacity=".65"/>
            <stop offset="1" stopColor="#10a7bd" stopOpacity=".04"/>
          </linearGradient>
          <pattern id="usage-dots" width="15" height="15" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="1" fill="#65ded3" opacity=".32"/>
          </pattern>
        </defs>
        <ellipse cx="260" cy="107" rx="308" ry="162" fill="url(#usage-halo)"/>
        <ellipse cx="260" cy="108" rx="248" ry="100" fill="url(#usage-dots)"/>
        <g fill="none" stroke="#57ddce" opacity=".24">
          <ellipse cx="260" cy="110" rx="119" ry="84" strokeDasharray="2 6"/>
          <path d="M98 165H422"/>
        </g>
        {[42, 78, 58, 106, 136].map((height, i) => (
          <g key={height} transform={'translate(' + (177 + i * 36) + ' ' + (165 - height) + ')'}>
            <rect width="22" height={height} rx="6" fill="url(#usage-bar)" opacity={0.38 + i * 0.15}/>
            <path d="M0 8Q0 0 7 0H15Q22 0 22 8" fill="none" stroke="#78f8d7" opacity={0.35 + i * 0.15}/>
          </g>
        ))}
        <path d="M77 143C154 143 179 58 252 88S335 117 401 50" stroke="#5eead4" strokeWidth="2.5" fill="none" strokeLinecap="round"/>
        <circle cx="401" cy="50" r="12" fill="#5eead4" opacity=".16" className="motion-safe:animate-pulse"/>
        <circle cx="401" cy="50" r="5" fill="#adffee"/>
        <circle cx="220" cy="81" r="4" stroke="#5eead4" strokeWidth="2" fill="#102324"/>
        <path fill="#8cecdc" d="M138 46q1 10 10 11-9 1-10 11-1-10-10-11 9-1 10-11m243 78q1 7 7 8-6 1-7 8-1-7-7-8 6-1 7-8"/>
      </svg>
      <div role="status" className="max-w-md">
        <h3 className="text-balance text-xl font-semibold tracking-tight text-gray-100 sm:text-2xl">{t('statistics.noReports')}</h3>
        <p className="mt-3 text-sm leading-relaxed text-balance text-gray-300">{t('statistics.emptyHelp')}</p>
      </div>
      <div className="mt-6 flex w-full flex-col items-stretch justify-center gap-2 sm:w-auto sm:flex-row sm:gap-3">
        <button onClick={() => onNavigate({ tab: 'agents', intent: 'create-session' })}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-400 px-5 text-sm font-bold text-gray-950 hover:bg-emerald-300">
          <Plus size={17} aria-hidden="true"/>{t('home.newSession')}
        </button>
        <button onClick={() => onNavigate({ tab: 'settings', section: 'providers' })}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-emerald-300 hover:bg-emerald-400/10">
          <Plug size={16} aria-hidden="true"/>{t('statistics.connections')}
        </button>
      </div>
    </section>
  )
}

export function UsageStatistics({ onNavigate }: StatisticsProps) {
  const { t } = useI18n()
  const [data, setData] = useState<UsageStatisticsData | null>(null)
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(true)
  const request = useRef<AbortController | null>(null)
  const load = async () => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError(false)
    try {
      const snapshot = await api.getUsageStatistics(controller.signal)
      if (!controller.signal.aborted) setData(snapshot)
    } catch {
      if (!controller.signal.aborted) setError(true)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  useEffect(() => {
    void load()
    return () => request.current?.abort()
  }, [])

  const empty = data && !data.global.provider_run_count && !data.sessions.length && !data.terminals.length &&
    !data.projects.length && !data.providers.length && !data.profiles.length
  return (
    <div className="space-y-4" aria-busy={busy}>
      <StatisticsHeader busy={busy} onRefresh={data || !busy ? load : undefined} />
      {!data && busy && <StatisticsLoading />}
      {data && !empty && <div className="text-sm leading-relaxed text-gray-400">
        <p className="text-gray-200">{t('statistics.disclaimer')}</p>
        <p>{t('statistics.description')}</p>
      </div>}
      {error && <p role="alert" className="rounded-xl border border-red-900/60 p-3 text-sm text-red-300">{t(data ? 'statistics.refreshFailed' : 'statistics.unavailable')}</p>}
      {empty && <EmptyStatistics onNavigate={onNavigate} />}
      {data && !empty && <>
        <AggregateTable title={t('statistics.global')} rows={[data.global]} kind="global" />
        <p className="text-xs text-gray-400 min-[930px]:hidden">{t('statistics.scrollHint')}</p>
        <AggregateTable title={t('statistics.bySession')} rows={data.sessions} kind="session" />
        <AggregateTable title={t('statistics.byTerminal')} rows={data.terminals} kind="terminal" />
        <AggregateTable title={t('statistics.byProject')} rows={data.projects} kind="project" />
        <AggregateTable title={t('statistics.byProvider')} rows={data.providers} kind="provider" />
        <AggregateTable title={t('statistics.byProfile')} rows={data.profiles} kind="profile" />
      </>}
    </div>
  )
}
