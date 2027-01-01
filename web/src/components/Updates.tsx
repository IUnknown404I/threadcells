import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, CheckCircle2, CloudOff, Download, RefreshCw, X } from 'lucide-react'
import { api, type ReleaseStatus } from '../api'
import { useI18n } from '../i18n'

const releases = 'https://github.com/IUnknown404I/threadcells/releases'
const dismissedKey = 'threadcells.dismissedRelease'
type UpdateState = { result?: ReleaseStatus & { retryAt?: number }; busy: boolean; refresh: () => void }
const Context = createContext<UpdateState>({ busy: true, refresh: () => {} })
export const useUpdates = () => useContext(Context)

export function UpdateProvider({ children }: { children: ReactNode }) {
  const [result, setResult] = useState<UpdateState['result']>()
  const [busy, setBusy] = useState(true)
  const pending = useRef(false)
  const check = useCallback(async (manual = false) => {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    try {
      const data = await api.checkUpdates(manual)
      if (!data || !['available', 'current', 'unavailable'].includes(data.status)) throw new Error()
      setResult({ ...data, retryAt: Date.now() + (data.retry_after ?? 0) * 1000 })
    } catch {
      setResult({ status: 'unavailable' })
    } finally {
      setBusy(false)
      pending.current = false
    }
  }, [])
  useEffect(() => { void check() }, [check])
  const interval = (result?.next_check ?? 900) * 1000
  useEffect(() => {
    if (busy) return
    const timer = window.setTimeout(() => void check(), interval)
    return () => window.clearTimeout(timer)
  }, [check, interval, busy, result])
  return <Context.Provider value={{ result, busy, refresh: () => void check(true) }}>{children}</Context.Provider>
}

function DownloadLink({ tag }: { tag?: string }) {
  const { t } = useI18n()
  return <a href={tag ? releases + '/tag/' + encodeURIComponent(tag) : releases} target="_blank" rel="noopener noreferrer"
    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full bg-emerald-300 px-4 py-2 text-sm font-semibold text-gray-950 hover:bg-emerald-200 focus-visible:ring-2 focus-visible:ring-white">
    {t('updates.download')} <ArrowUpRight size={16} aria-hidden="true"/>
  </a>
}

export function UpdateBanner() {
  const { result } = useUpdates()
  const { t } = useI18n()
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(dismissedKey) } catch { return null }
  })
  if (result?.status !== 'available' || !result.tag || hidden === result.tag) return null
  const tag = result.tag
  return <aside role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-400/25 bg-gradient-to-r from-emerald-950 via-gray-900 to-gray-900 p-3 sm:pl-5">
    <Download size={21} className="shrink-0 text-emerald-300" aria-hidden="true"/>
    <div className="min-w-0 flex-1 text-sm font-semibold text-emerald-50 [overflow-wrap:anywhere]">{t('updates.available', { version: tag })}</div>
    <div className="order-last w-full [&>a]:w-full sm:order-none sm:w-auto"><DownloadLink tag={tag}/></div>
    <button type="button" aria-label={t('updates.dismiss')} className="grid size-10 place-items-center rounded-full text-gray-300 hover:bg-white/10"
      onClick={() => { setHidden(tag); try { localStorage.setItem(dismissedKey, tag) } catch { /* Private browsing */ } }}>
      <X size={18} aria-hidden="true"/>
    </button>
  </aside>
}

export function UpdatePanel() {
  const { t, locale } = useI18n()
  const { result, busy, refresh } = useUpdates()
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    setRetry(0)
    const until = result?.retryAt
    if (!until || until <= Date.now()) return
    setRetry(Math.ceil((until - Date.now()) / 1000))
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((until - Date.now()) / 1000))
      setRetry(seconds)
      if (!seconds) window.clearInterval(timer)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [result])
  const available = result?.status === 'available'
  const failed = result?.status === 'unavailable'
  const Icon = busy ? RefreshCw : failed ? CloudOff : available ? Download : CheckCircle2
  const checked = Date.parse(result?.checked_at ?? '')
  const title = busy ? t('updates.checking') : failed ? t('updates.unavailable')
    : available ? t('updates.available', { version: result?.tag ?? '' }) : t('updates.current')
  return <section aria-label={t('updates.title')} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 mt-5 border-t border-gray-600/50 py-4">
    <div className="flex min-w-0 items-center gap-3" role="status">
      <span className={`grid size-9 shrink-0 place-items-center rounded-full ${failed ? 'bg-amber-400/10 text-amber-300' : 'bg-emerald-400/10 text-emerald-300'}`}>
        <Icon size={22} className={busy ? 'motion-safe:animate-spin' : ''} aria-hidden="true"/>
      </span>
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <h2 className="font-semibold text-gray-100">{title}</h2>
        <p className="mt-1 text-xs text-gray-400">{Number.isFinite(checked) && !failed
          ? t('updates.checked', { time: new Date(checked).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) })
          : t('updates.source')}</p>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      {available ? <DownloadLink tag={result?.tag}/> : <a href={releases} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1 px-2 text-sm text-emerald-300 hover:underline">{t('updates.releases')}<ArrowUpRight size={15} aria-hidden="true"/></a>}
      <button type="button" disabled={busy || retry > 0} onClick={refresh} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-gray-600 px-4 text-sm text-gray-100 hover:bg-gray-800 disabled:opacity-60">
        <RefreshCw size={15} aria-hidden="true"/>{retry ? t('updates.retry', { seconds: retry }) : t('updates.check')}
      </button>
    </div>
  </section>
}
