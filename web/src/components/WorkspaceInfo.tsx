import { createPortal } from 'react-dom'
import { createContext, useContext, useRef, useState } from 'react'
import { ArrowUpRight, FolderOpen, PenLine, X } from 'lucide-react'
import { type AgentSummary, type SessionSummary, type WorkspaceSummary } from '../api'
import { useI18n } from '../i18n'
import { useTimeZone, formatAbsoluteTimestamp } from '../timeZone'
import { useAgentSummaryFeed } from '../uiReadModels'
import { useDialogFocus } from './useDialogFocus'
import { sessionDisplayName } from '../sessionDisplayName'

type Writer = NonNullable<WorkspaceSummary['writer']>

// Keep the drawer at page level. A refreshed lease can remove this entire
// row while someone is editing an Inbox draft in the writer's history.
export const WriterHistory = createContext<((agent: AgentSummary) => void) | null>(null)

// Bind a stable visual identity to the project, including across sessions.
// No part of this decorative mark is used to infer permissions or status.
export function ProjectMark({ session }: { session: SessionSummary }) {
  const seed = session.project_id || session.project_name || session.id
  let hash = 17
  for (const char of seed) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0
  const colors = ['#5cdebc', '#aba2ff', '#78bfff', '#f1ac70', '#ee98bf', '#b5d87e']
  const color = colors[hash % colors.length]
  return <svg className="project-mark" aria-hidden="true" viewBox="0 0 36 36" width="36" height="36" fill={color}>
    {[0, 1, 2, 3].map(i => {
      const shape = (hash >>> (i * 5 + 1)) & 3
      return <g key={i} transform={`rotate(${90 * i} 18 18)`} opacity={i === 0 ? 1 : .5 + .16 * ((hash >>> (i * 4)) % 4)}>
        {shape === 0 ? <circle cx="9" cy="9" r="7.5"/> :
          shape === 1 ? <rect x="1.5" y="1.5" width="15" height="15" rx="4"/> :
          shape === 2 ? <path d="M1 16.5A15.5 15.5 0 0 1 16.5 1v15.5Z"/> :
          <path d="M1 1h5a10.5 10.5 0 0 1 10.5 10.5v5h-5A10.5 10.5 0 0 1 1 6Z"/>}
      </g>
    })}
  </svg>
}

export function RecordedTime({ record, session = false }: {
  record: { created_at?: string | null; last_active: string | null }
  session?: boolean
}) {
  const { locale, t } = useI18n()
  const { timeZone } = useTimeZone()
  const value = record.created_at || record.last_active
  if (!value || !Number.isFinite(Date.parse(value))) return null
  const label = !record.created_at ? 'space.last' : session ? 'space.created' : 'space.started'
  return <span className="recorded-time">
    {t(label)} <time dateTime={value} data-tip={timeZone}>{formatAbsoluteTimestamp(value, locale, timeZone)}</time>
  </span>
}

function WriterDetails({ writer, close }: { writer: Writer; close: () => void }) {
  const { t } = useI18n()
  const dialog = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const openHistory = useContext(WriterHistory)
  const feed = useAgentSummaryFeed({ terminalId: writer.id, sessionId: writer.session_id })
  const agent = feed.items.find(item => item.id === writer.id && item.session_id === writer.session_id &&
    item.workspace?.writer_status === 'held' && item.workspace.writer?.id === writer.id)
  useDialogFocus(dialog, closeButton, true, close)
  return <div className="fixed inset-0 z-[55] grid place-items-center bg-black/60 p-3" onClick={event => {
    if (event.target === event.currentTarget) close()
  }}>
    <div ref={dialog} role="dialog" aria-modal="true" aria-label={t('space.held')}
      className="max-h-[92dvh] w-full max-w-md space-y-3 overflow-auto rounded-2xl border border-gray-700 bg-gray-900 p-5 [overflow-wrap:anywhere]">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-bold">{t('space.held')}</h2>
        <button ref={closeButton} type="button" className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-gray-800" aria-label={t('common.close')} onClick={close}><X size={18}/></button>
      </div>
      {feed.error ? <p role="alert">{t('space.offline')} <button onClick={feed.reload} className="min-h-11 text-emerald-300">{t('common.retry')}</button></p>
        : !agent ? <p role="status">{t(feed.loading ? 'common.loading' : 'space.missing')}</p>
        : <>
          <p className="text-lg font-semibold">{agent.agent_profile || agent.name} <code className="text-sm text-gray-400">{agent.id}</code></p>
          <p>{[agent.project_name, sessionDisplayName(agent.session_name), agent.workspace?.name].filter(Boolean).join(' · ')}</p>
          <RecordedTime record={agent}/>
          {openHistory && <button className="flex min-h-11 items-center gap-2 rounded-xl bg-emerald-300 px-4 font-semibold text-gray-950" onClick={() => { close(); openHistory(agent) }}>
            {t('interactions.history')} <ArrowUpRight size={16}/>
          </button>}
        </>}
    </div>
  </div>
}

function WriterLink({ writer }: { writer: Writer }) {
  const { t } = useI18n()
  const [inspecting, setInspecting] = useState(false)
  const jump = () => {
    const target = Array.from(document.querySelectorAll<HTMLElement>('[data-agent]')).find(el =>
      el.dataset.agent === writer.id && el.dataset.session === writer.session_id)
    if (!target) { setInspecting(true); return }
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: 'center', behavior: 'instant' })
  }
  return <>
    <button type="button" className="writer-link" onClick={jump}
      aria-label={t('space.open', { name: writer.id })}>
      <PenLine size={14} aria-hidden="true"/>
      <span>{t('space.held')} <strong>{writer.id}</strong></span>
      <ArrowUpRight size={15} aria-hidden="true"/>
    </button>
    {inspecting && createPortal(<WriterDetails writer={writer} close={() => setInspecting(false)}/>, document.body)}
  </>
}

function WorkspaceLine({ workspace, multiple = false, agentId }: {
  workspace: WorkspaceSummary; multiple?: boolean; agentId?: string
}) {
  const { t } = useI18n()
  const writer = workspace.writer_status === 'held' && workspace.writer
  return <div className="workspace-line">
    <span className="folder-name"><FolderOpen size={16} aria-hidden="true"/>
      <span>{t(multiple ? 'space.primary' : 'space.folder')} <strong>{workspace.name}</strong></span>
    </span>
    <span>{t('space.count', { active: workspace.active_agent_count, total: workspace.agent_count })}</span>
    {writer ? writer.id === agentId ? <span className="writer-current"><PenLine size={13}/>{t('space.current')}</span>
      : <WriterLink writer={writer}/>
      : <span className={workspace.writer_status === 'free' ? 'writer-free' : ''}>{t(workspace.writer_status === 'free' ? 'space.free' : 'space.unknown')}</span>}
  </div>
}

export function SessionWorkspace({ session }: { session: SessionSummary }) {
  const { t } = useI18n()
  if (session.workspace_state === 'retired' || session.workspace_state === 'retiring') return null
  const multiple = (session.workspace_count ?? 0) > 1
  if (!session.workspace && !multiple) return null
  return <div className="session-workspace">
    {session.workspace && <WorkspaceLine workspace={session.workspace} multiple={multiple}/>}
    {multiple && <p className="text-xs text-gray-400">{t('space.folders')} {session.workspace_count} · {t('space.other')}</p>}
  </div>
}

export function AgentContext({ agent, parent }: { agent: AgentSummary; parent?: SessionSummary }) {
  const { t } = useI18n()
  const workspace = agent.workspace
  const shared = workspace && parent?.workspace && (workspace.id
    ? parent.workspace.id === workspace.id : parent.workspace_count === 1)
  const writer = workspace?.writer_status === 'held' && workspace.writer?.id === agent.id
  const retired = agent.workspace_state === 'retiring' || agent.workspace_state === 'retired'
  return <div className="agent-context">
    <RecordedTime record={agent}/>
    {agent.created_at && agent.last_active && agent.last_active !== agent.created_at &&
      <RecordedTime record={{ last_active: agent.last_active }}/>}
    {!retired && workspace && (!shared ? <WorkspaceLine workspace={workspace} agentId={agent.id}/>
      : writer && <span className="writer-current"><PenLine size={13}/>{t('space.current')}</span>)}
  </div>
}
