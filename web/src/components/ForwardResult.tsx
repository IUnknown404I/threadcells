import { useRef, useState } from 'react'
import { ArrowRight, X } from 'lucide-react'
import { useI18n } from '../i18n'
import { useAgentSummaryFeed, useDebouncedSearch } from '../uiReadModels'
import { useDialogFocus } from './useDialogFocus'
import { InboxPanel } from './InboxPanel'

export type ForwardDraft = { body: string; author: string | null }

export function ForwardResult({ sessionId, draft, onClose }: {
  sessionId: string
  draft: ForwardDraft
  onClose: () => void
}) {
  const { t } = useI18n()
  const root = useRef<HTMLDivElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const [recipient, setRecipient] = useState<string>()
  const [search, setSearch] = useState('')
  const query = useDebouncedSearch(search)
  const feed = useAgentSummaryFeed({ sessionId, query, lifecycle: 'running' })
  const candidates = feed.items.filter(agent => agent.session_id === sessionId && agent.lifecycle === 'running'
    && agent.id !== draft.author && agent.workspace_state !== 'retired' && agent.workspace_state !== 'retiring')
  useDialogFocus(root, close, true, onClose)
  return <div className="fixed inset-0 z-[80] grid place-items-center p-3">
    <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose}/>
    <div ref={root} role="dialog" aria-modal="true" aria-label={t('forward.choose')}
      className="relative flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col rounded-2xl border border-gray-700 bg-gray-900 p-4 shadow-xl">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{t('forward.choose')}</h2>
        <button type="button" ref={close} className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-gray-800"
          onClick={onClose} aria-label={t('common.close')}><X size={18}/></button>
      </div>
      <div className="min-h-0 space-y-3 overflow-auto overscroll-contain p-1">
        <p className="text-sm leading-relaxed text-gray-400">{t('forward.help')}</p>
        <input className="min-h-11 w-full rounded-xl border border-gray-700 bg-gray-950 px-3 text-sm"
          aria-label={t('forward.search')} placeholder={t('forward.search')} value={search} onChange={event => setSearch(event.target.value)}/>
        {search.trim() !== query ? <p role="status" className="text-sm text-gray-400">{t('common.loading')}</p>
          : feed.error ? <div role="alert" className="text-sm text-amber-200">{t('forward.failed')}
          <button className="ml-3 min-h-11 underline" onClick={feed.reload}>{t('common.retry')}</button>
        </div> : <>
          {feed.loading && <p role="status" className="text-sm text-gray-400">{t('common.loading')}</p>}
          {!feed.loading && !candidates.length && feed.nextOffset === null &&
            <p role="status" className="text-sm text-gray-300">{t(search ? 'agents.noFilterMatches' : 'forward.empty')}</p>}
          {candidates.map(agent => <button key={agent.id} type="button" onClick={() => setRecipient(agent.id)}
            className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-gray-700 bg-gray-800 px-4 py-2 text-left hover:border-emerald-400"
            aria-label={t('forward.label', { name: agent.id })}>
            <span className="min-w-0 break-all"><strong className="block text-sm text-white">{agent.id}</strong>
              <span className="text-xs text-gray-400">{[agent.agent_profile, agent.provider, agent.workspace?.name].filter(Boolean).join(' · ')}</span>
            </span><ArrowRight size={16} className="shrink-0 text-emerald-300"/>
          </button>)}
          {feed.limitReached && <p className="text-xs text-gray-400">{t('agents.sessionLimit')}</p>}
          {feed.nextOffset !== null && <button disabled={feed.loading} className="min-h-11 text-sm text-emerald-300" onClick={feed.loadMore}>{t('forward.more')}</button>}
        </>}
      </div>
    </div>
    {recipient && <InboxPanel terminalId={recipient} expectedSessionId={sessionId} initialDraft={draft.body} onClose={onClose}/>}
  </div>
}
