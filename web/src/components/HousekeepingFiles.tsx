import { useMemo, useState } from 'react'
import { Check, Copy, Search, ShieldCheck } from 'lucide-react'
import type { HousekeepingCandidate } from '../api'
import { useI18n, type TranslationKey } from '../i18n'
import { ChoiceField } from './ChoiceField'
import { bytes, categoryLabel } from './HousekeepingStorage'

const reasons = new Map<string, TranslationKey>([
  ['WITHIN_RETENTION', 'storageReason.recent'], ['WORKTREE_RETENTION', 'storageReason.recent'],
  ['WINDOWS_FILE_BUSY_OR_UNSAFE', 'storageReason.busy'], ['WEBVIEW2_MANAGED_CACHE', 'storageReason.webview'],
  ['BACKUP_PROTECTED', 'storageReason.backup'], ['ACTIVE_RELEASE', 'storageReason.release'],
  ['clean_inactive_head_durable', 'storageReason.clean'], ['WORKTREE_DIRTY', 'storageReason.dirty'],
  ['WORKTREE_HEAD_NOT_DURABLE', 'storageReason.unmerged'], ['PROVIDER_EXECUTION_ACTIVE', 'storageReason.active'],
  ['ACTIVE_TERMINAL_WORKTREE', 'storageReason.active'], ['ACTIVE_MANAGED_WORKTREE_SOURCE', 'storageReason.active'],
  ['ACTIVE_OR_RECOVERY_WORKFLOW', 'storageReason.active'], ['WRITER_LEASE_WORKTREE', 'storageReason.active'],
  ['DURABLE_WORK_CONTEXT', 'storageReason.important'], ['PROJECT_SOURCE_AUTHORITY', 'storageReason.important'],
])

function reasonLabel(code: string, t: (key: TranslationKey) => string) {
  const key = reasons.get(code)
  if (key) return t(key)
  if (/^older_than_(?:\d+_minutes|policy)$/.test(code)) return t('storageReason.old')
  if (/_(UNKNOWN|INVALID|UNCONFIRMED|UNPROVEN)$/.test(code)) return t('storageReason.unknown')
  return code
}

type Action = HousekeepingCandidate['action']
const actionLabel: Record<Action, TranslationKey> = {
  delete: 'storage.delete', preserve: 'storage.preserve', retire: 'storage.retire',
  prune: 'storage.prune', terminate: 'storage.terminate', compress: 'storage.compress',
}

export function validActions(candidates: HousekeepingCandidate[]) {
  return candidates.every(item => Object.prototype.hasOwnProperty.call(actionLabel, item.action) &&
    (item.action === 'preserve' || !item.protection_reason))
}

export function actionDetails(items: HousekeepingCandidate[], t: (key: TranslationKey) => string) {
  const counts = new Map<TranslationKey, number>()
  for (const item of items) {
    const key = item.action === 'retire' && item.category === 'worktrees' ? 'storage.removeTree' : actionLabel[item.action]
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  return [...counts].map(([key, count]) => ({ label: t(key), value: String(count) }))
}

const pageSize = 8
function ResourceRow({ item }: { item: HousekeepingCandidate }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState<'ok' | 'error' | null>(null)
  const path = item.path || item.canonical_identity
  const reason = item.protection_reason || item.retention_reason
  const preserve = item.action === 'preserve'
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(path)
      setCopied('ok')
    } catch {
      setCopied('error')
    }
  }
  return <li className="grid min-w-0 items-start gap-x-3 gap-y-1 py-3 md:grid-cols-[10rem_minmax(0,1fr)_auto]">
    <div className="flex flex-wrap items-center gap-1.5 text-xs md:block">
      <span className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium ${preserve ? 'bg-emerald-500/10 text-emerald-200' : 'bg-amber-500/10 text-amber-200'}`}>
        {preserve && <ShieldCheck size={13} aria-hidden="true" />}{t(item.action === 'retire' && item.category === 'worktrees' ? 'storage.removeTree' : actionLabel[item.action])}
      </span>
      <span className="text-gray-300 md:mt-1 md:block">{categoryLabel(item.category, t)}</span>
    </div>
    <div className="min-w-0">
      <div className="flex min-w-0 items-center gap-1">
        <code dir="ltr" className="min-w-0 select-all whitespace-pre-wrap break-all text-xs leading-5 text-gray-100">{path}</code>
        <button type="button" aria-label={t('storage.copy') + ' · ' + path}
          title={t('storage.copy')} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-300 hover:bg-gray-700" onClick={() => void copy()}>
          {copied === 'ok' ? <Check size={16} aria-hidden="true" className="text-emerald-300" /> : <Copy size={15} aria-hidden="true" />}
        </button>
      </div>
      {copied && <p className="mb-1 text-xs text-gray-300" role="status">{t(copied === 'ok' ? 'common.copied' : 'interactions.copyFailed')}</p>}
      <p className="text-xs leading-5 text-gray-400" title={reason}>{reasonLabel(reason, t)}</p>
    </div>
    <div className="flex flex-wrap items-center gap-x-2 text-xs tabular-nums text-gray-200 md:block md:text-right">
      {item.bytes !== undefined && (preserve || item.bytes !== item.estimated_reclaim_bytes) && <p className="font-medium">{bytes(item.bytes)}</p>}
      {!preserve && <p className="text-emerald-300 md:mt-1">{t('storage.savings', { amount: bytes(item.estimated_reclaim_bytes) })}</p>}
    </div>
  </li>
}

export function HousekeepingFiles({ items }: { items: HousekeepingCandidate[] }) {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [action, setAction] = useState('')
  const [offset, setOffset] = useState(0)
  const search = query.trim().toLowerCase()
  const filtered = Boolean(search || category || action)
  const { categories, actions, rows } = useMemo(() => {
    const categories = new Set<string>()
    const actions = new Set<Action>()
    const rows = items.filter(item => {
      categories.add(item.category)
      actions.add(item.action)
      return (!category || item.category === category) &&
        (!action || item.action === action) &&
        (!search || (item.path || item.canonical_identity).toLowerCase().includes(search))
    })
    return { categories: [...categories], actions: [...actions], rows }
  }, [items, search, category, action])
  if (!items.length) return null
  return <div className="min-w-0 space-y-2 border-t border-gray-700 pt-4">
    <h3 className="text-sm font-medium text-gray-100">{t('storage.fileList')}</h3>
    <div className="grid gap-2 md:grid-cols-[1.25fr_1fr_1fr]">
      <label className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-gray-700 bg-gray-950 px-3 focus-within:border-emerald-400">
        <Search size={16} aria-hidden="true" className="shrink-0 text-gray-400" />
        <input type="search" autoComplete="off" spellCheck={false} className="min-w-0 flex-1 bg-transparent text-sm text-gray-100 outline-none placeholder:text-gray-400"
          placeholder={t('storage.find')} aria-label={t('storage.find')} value={query} onChange={e => { setQuery(e.target.value); setOffset(0) }} />
      </label>
      <ChoiceField className="w-full" label={t('common.class')} value={category} onChange={key => { setCategory(key); setOffset(0) }}
        options={[{ value: '', label: t('storage.allClasses') }, ...categories.map(value => ({ value, label: categoryLabel(value, t) }))]} />
      <ChoiceField className="w-full" label={t('storage.action')} value={action} onChange={key => { setAction(key); setOffset(0) }}
        options={[{ value: '', label: t('storage.all') }, ...actions.map(value => ({ value, label: t(actionLabel[value]) }))]} />
    </div>
    {filtered && <div className="flex flex-wrap items-center gap-x-2 text-xs text-amber-200">
      <p className="min-w-0 flex-1 basis-48">{t('storage.filterNote')}</p>
      <button type="button" className="min-h-11 text-emerald-300 hover:underline" onClick={() => { setAction(''); setCategory(''); setQuery(''); setOffset(0) }}>{t('storage.clear')}</button>
    </div>}
    <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs text-gray-300">
      <p aria-live="polite">{rows.length ? t('storage.range', { start: offset + 1, end: Math.min(offset + pageSize, rows.length), total: rows.length }) : t('storage.noResults')}</p>
      {rows.length > pageSize && <div className="flex gap-2">
        <button type="button" className="min-h-11 px-2 text-emerald-300 disabled:text-gray-500" disabled={offset === 0} onClick={() => setOffset(offset - pageSize)}>{t('storage.prev')}</button>
        <button type="button" className="min-h-11 px-2 text-emerald-300 disabled:text-gray-500" disabled={offset + pageSize >= rows.length} onClick={() => setOffset(offset + pageSize)}>{t('storage.next')}</button>
      </div>}
    </div>
    <ul className="divide-y divide-gray-700/70">
      {rows.slice(offset, offset + pageSize).map(item => <ResourceRow key={item.canonical_identity} item={item} />)}
    </ul>
  </div>
}
