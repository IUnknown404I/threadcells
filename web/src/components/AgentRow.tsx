import { useId, useState } from 'react'
import { Bot, ChevronRight, Copy, FileText, FolderOpen, History, LogOut, Mail, Monitor, PenLine, Send, Trash2 } from 'lucide-react'
import type { AgentProfileInfo, AgentSummary, SessionSummary } from '../api'
import { useI18n } from '../i18n'
import { builtinRole, roleLabel } from '../profileCaption'
import { useStore } from '../store'
import { OwnerDecision } from './OwnerDecision'
import { RoleIcon } from './ProfilePicker'
import { ProviderOutcomeNotice } from './ProviderOutcomeNotice'
import { StatusBadge, lifecycleBadgeStatus } from './StatusBadge'
import { AgentContext } from './WorkspaceInfo'
import { WorkflowRecoveryNotice } from './WorkflowRecoveryNotice'

interface RowProps {
  profiles?: AgentProfileInfo[]
  agent: AgentSummary
  parent?: SessionSummary
  home?: boolean
  exiting: boolean
  deleting: boolean
  onHistory: () => void
  onInbox: () => void
  onOutput: () => void
  onTerminal: () => void
  onCompose?: () => void
  onExit: () => void
  onDelete: () => void
}

function WorkspacePath({ agent }: { agent: AgentSummary }) {
  const { t } = useI18n()
  const { showSnackbar } = useStore()
  const path = agent.launch_worktree
  if (!path) return null
  const copyPath = async () => {
    try {
      await navigator.clipboard.writeText(path)
      showSnackbar({ type: 'success', message: t('common.copied') })
    } catch {
      showSnackbar({ type: 'error', message: t('interactions.copyFailed') })
    }
  }
  return <div className="min-w-0 text-xs text-gray-400">
    <div className="flex items-center gap-1.5">
      <FolderOpen size={14} aria-hidden="true" className="shrink-0" />
      {t(agent.workspace_classification === 'managed_isolated' ? 'agents.isolatedWorkspace' : 'agents.legacyWorkspace')}
    </div>
    <div className="mt-1 flex min-w-0 items-center gap-1">
      <code className="min-w-0 select-all break-all py-1 leading-5 text-gray-200">{path}</code>
      <button type="button" aria-label={t('space.copyPath')} data-tip={t('space.copyPath')}
        className="inline-grid size-7 shrink-0 place-items-center rounded-md text-emerald-300 hover:bg-emerald-400/10 [@media(pointer:coarse)]:size-9"
        onClick={copyPath}><Copy size={14} aria-hidden="true"/></button>
    </div>
  </div>
}

export function AgentRow({ profiles, agent, parent, home, exiting, deleting, onHistory, onInbox, onOutput,
  onTerminal, onCompose, onExit, onDelete }: RowProps) {
  const { t } = useI18n()
  const [expanded, setExpanded] = useState(false)
  const detailId = useId()
  const retired = agent.workspace_state === 'retired' || agent.workspace_state === 'retiring'
  const closed = agent.lifecycle === 'exited' || agent.lifecycle === 'recovery_fenced'
  const blocked = retired ? t('agents.openComposerUnavailable') : closed ? t('agents.terminalEnded') : undefined
  const badge = lifecycleBadgeStatus(agent.workflow_state, agent.activity, agent.lifecycle, agent.execution_state)
  const profile = { name: agent.agent_profile === 'code_supervisor' ? 'supervisor' : agent.agent_profile || '', built_in: true }
  const role = builtinRole(profile)
  const name = agent.agent_profile ? roleLabel(agent.agent_profile, t, profiles) : t('common.default')
  const writer = !retired && agent.workspace?.writer_status === 'held' && agent.workspace.writer?.id === agent.id
  const deleteHint = agent.lifecycle === 'exited' ? t('home.deleteExited') : t('home.exitBeforeDelete')
  const exitLabel = home ? t('home.gracefulExit') : t(exiting ? 'agents.exiting' : 'agents.gracefulExitTitle')
  const terminalLabel = home ? t('home.terminal') : blocked ?? t('agents.openLiveTerminal')
  const secondary = [
    { icon: History, action: onHistory, label: t('interactions.history'), hint: t('interactions.action') },
    { icon: Mail, action: onInbox, label: t('agents.inbox'), hint: t(home ? 'home.messageInbox' : 'agents.viewInbox') },
    { icon: FileText, action: onOutput, label: t('agents.output'), hint: t(home ? 'home.output' : 'agents.viewOutput') },
  ]

  return <div data-agent={agent.id} data-session={agent.session_id} tabIndex={-1}
    data-testid={`agent-detail-card-${agent.id}`} className="agent-detail-card min-w-0 px-3 py-2">
    <div className="agent-row-body">
      <button type="button" aria-controls={detailId} aria-describedby={`${detailId}-provider ${detailId}-status`} aria-expanded={expanded}
        aria-label={t('agents.details', { name, id: agent.id })} onClick={() => setExpanded(value => !value)}
        className="agent-identity flex min-h-11 min-w-0 items-center gap-2 rounded-lg text-left hover:bg-white/[.035]">
        <ChevronRight size={15} aria-hidden="true" className={`shrink-0 text-gray-400 motion-safe:transition-transform ${expanded ? 'rotate-90' : ''}`} />
        <span className="agent-role-icon" data-role={role}>
          {role ? <RoleIcon profile={profile} /> : <Bot size={17} aria-hidden="true" />}
        </span>
        <span className="agent-name min-w-0">
          <span className="block truncate text-sm font-semibold text-gray-100" data-tip={agent.agent_profile || name}>{name}</span>
          <span className="flex min-w-0 items-center gap-2 text-xs text-gray-400">
            {agent.id !== agent.agent_profile && <span className="max-w-[60%] truncate font-mono" data-tip={agent.id}>{agent.id}</span>}
            <span id={detailId + '-provider'} className="truncate" data-tip={agent.provider}>{agent.provider}</span>
          </span>
        </span>
        <span id={detailId + '-status'} className="agent-row-status flex min-w-0 flex-wrap items-center gap-1.5">
          <StatusBadge status={badge} compact />
          {writer && <span className="writer-current text-xs"><PenLine size={13}/>{t('space.current')}</span>}
        </span>
      </button>
      {onCompose && (!closed || retired) && <button type="button" disabled={Boolean(blocked)}
        aria-label={blocked ?? t('agents.openComposer')} data-tip={blocked ?? t('agents.openComposer')} onClick={onCompose}
        className="agent-compose inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-400/10 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/20 disabled:opacity-50">
        <Send size={15} aria-hidden="true"/><span>{t('agents.task')}</span>
      </button>}
      <div role="group" data-phase={agent.lifecycle === 'exited' ? 'exited' : closed ? 'fenced' : 'live'} aria-label={t('agents.actions')} data-testid={`agent-actions-${agent.id}`}
        className="agent-action-strip ml-auto grid h-11 max-w-full shrink-0 self-end">
        {secondary.map(({ icon: Icon, action, label, hint }) =>
          <button key={label} type="button" aria-label={hint} data-tip={hint} onClick={action}
            className="agent-action-secondary text-gray-300 hover:bg-gray-700/60 hover:text-white">
            <Icon size={15} aria-hidden="true"/><span className="agent-action-label">{label}</span>
          </button>)}
        <button type="button" data-command="terminal" aria-label={terminalLabel} data-tip={blocked ?? terminalLabel} disabled={Boolean(blocked)}
          onClick={onTerminal} className="bg-emerald-600 text-white hover:bg-emerald-500"><Monitor size={16}/></button>
        <button type="button" data-command="exit" aria-label={exitLabel} data-tip={exitLabel} disabled={exiting || closed}
          onClick={onExit} className="bg-amber-400/10 text-amber-300 hover:bg-amber-900/50"><LogOut size={16}/></button>
        <button type="button" data-command="delete" aria-label={home ? deleteHint : t(deleting ? 'agents.deleting' : 'agents.deleteTerminal')}
          data-tip={deleteHint} disabled={deleting || agent.lifecycle !== 'exited'}
          onClick={onDelete} className="text-red-300 hover:bg-red-900/50"><Trash2 size={16}/></button>
      </div>
    </div>
    {retired && <p className="py-1 text-xs text-amber-200" data-tip={t('agents.workspaceRetiredHelp')}>
      {t(home ? 'agents.workspaceRetired' : 'agents.workspaceRemovedPath')}
    </p>}
    <ProviderOutcomeNotice code={agent.provider_outcome_code} />
    {!retired && <OwnerDecision agent={agent} onContinue={onCompose ?? onTerminal}/>}
    {!retired && <WorkflowRecoveryNotice agent={agent} />}
    <div id={detailId} hidden={!expanded}>{expanded && <div className="space-y-3 border-t border-gray-700/50 py-3 text-xs text-gray-400 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        <code className="select-all text-gray-200">{agent.id}</code>
        {agent.agent_profile && <span>{agent.agent_profile}</span>}
        <span>{agent.provider} {agent.model}</span>
        {agent.reasoning_level && <span>{t('common.reasoning')} · {agent.reasoning_level}</span>}
        {agent.project_name && agent.project_name !== parent?.project_name && <span>{agent.project_name}</span>}
      </div>
      {closed && !retired && <p>{t('agents.terminalEnded')}</p>}
      <AgentContext agent={agent} parent={parent}/>
      {!retired && <WorkspacePath agent={agent}/>}
      {agent.writable_work_context_id && <dl className="flex flex-wrap gap-x-6 gap-y-2">
        <div><dt>{t('agents.writerAuthority')}</dt><dd className="select-all font-mono text-gray-300">{agent.writable_work_context_id}</dd></div>
        {agent.writer_authority_generation && <div><dt>{t('space.writerId')}</dt><dd className="select-all font-mono text-gray-300">{agent.writer_authority_generation}</dd></div>}
      </dl>}
    </div>}</div>
  </div>
}
