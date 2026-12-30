import type { ReactNode } from 'react'
import { SessionBoundaryAgent, SessionSummary } from '../api'
import { lifecycleBadgeStatus, StatusBadge } from './StatusBadge'
import { useI18n } from '../i18n'

const ACTIVITY_ORDER = ['processing', 'queued', 'ready', 'recovery_fenced', 'exited']
const WORKFLOW_ORDER = [
  'active', 'waiting', 'result_ready', 'owner_gate', 'completed',
  'cancelled', 'failed', 'incomplete', 'untracked',
]

function orderedEntries(counts: Record<string, number>, order: string[]) {
  return Object.entries(counts)
    .filter(([, count]) => count > 0)
    .sort(([left], [right]) => {
      const leftIndex = order.indexOf(left)
      const rightIndex = order.indexOf(right)
      if (leftIndex !== rightIndex) {
        if (leftIndex < 0) return 1
        if (rightIndex < 0) return -1
        return leftIndex - rightIndex
      }
      return left.localeCompare(right)
    })
}

function workflowCounts(counts: Record<string, number>) {
  const grouped = { ...counts }
  if (grouped.recoverable) {
    grouped.waiting = (grouped.waiting || 0) + grouped.recoverable
    delete grouped.recoverable
  }
  return orderedEntries(grouped, WORKFLOW_ORDER)
}

function Count({ value }: { value: number }) {
  return value > 1
    ? <span className="text-xs tabular-nums text-gray-300">×{value}</span>
    : null
}

export function sessionActivityBadgeStatus(activity: string): string {
  return activity === 'recovery_fenced' ? 'session_recovery_fenced' : activity
}

function BoundaryStatus({
  kind,
  agent,
  sessionId,
}: {
  kind: 'first' | 'last'
  agent: SessionBoundaryAgent | null
  sessionId: string
}) {
  const { t } = useI18n()
  return (
    <div
      data-testid={`session-status-${kind}-${sessionId}`}
      className="session-boundary inline-flex min-w-0 flex-wrap items-center gap-1.5"
    >
      <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">{t(kind === 'first' ? 'common.first' : 'common.last')}</span>
      {agent ? (
        <span data-terminal-id={agent.id} className="inline-flex min-w-0">
          <StatusBadge status={lifecycleBadgeStatus(
            agent.workflow_state,
            agent.activity,
            agent.lifecycle,
            agent.execution_state,
          )} />
        </span>
      ) : <span className="text-xs text-gray-400">…</span>}
    </div>
  )
}

export function SessionStatusSummary({ session, trailing }: { session: SessionSummary; trailing?: ReactNode }) {
  const { t } = useI18n()
  const activities = orderedEntries(session.activity_counts, ACTIVITY_ORDER)
  const workflows = workflowCounts(session.workflow_counts)
  // Small teams are already visible in full under the totals.
  const showEnds = session.agent_count > 20 || Boolean(session.activity_counts.recovery_fenced)
  return (
    <div
      data-testid={`session-status-groups-${session.id}`}
      className="flex min-w-0 flex-1 flex-col gap-1.5"
    >
      <div data-ends={showEnds} data-single={session.agent_count < 2} className="session-boundaries flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
        <BoundaryStatus kind="first" agent={session.first_agent} sessionId={session.id} />
        <BoundaryStatus kind="last" agent={session.last_agent} sessionId={session.id} />
        {(session.workspace_state === 'retired' || session.workspace_state === 'retiring') && (
          <span
            data-testid={`session-workspace-${session.id}`}
            className="rounded-full border border-gray-600 bg-gray-800 px-2 py-1 text-xs text-gray-300"
            data-tip={t('agents.workspaceRetiredHelp')}
          >
            {t(session.workspace_state === 'retired' ? 'agents.workspaceRetired' : 'agents.workspaceRetiring')}
          </span>
        )}
      </div>
      <div
        data-testid={`session-status-total-${session.id}`}
        className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5"
      >
        <span className="sr-only">{t('common.total')}</span>
        <div data-testid={`session-status-badges-${session.id}`} className="session-badges flex min-w-0 flex-wrap items-center gap-1.5">
          {activities.map(([state, count]) => (
            <span key={`activity-${state}`} data-testid={`session-status-agent-${session.id}-${state}`} className="inline-flex items-center gap-1">
              <StatusBadge status={sessionActivityBadgeStatus(state)} /><Count value={count} />
            </span>
          ))}
          {workflows.length > 0 && <span className="workflow-label">{t('common.workflowPrefix')}</span>}
          {workflows.map(([state, count]) => (
            <span key={`workflow-${state}`} data-testid={`session-status-workflow-${session.id}-${state}`} className="inline-flex items-center gap-1 rounded-full border border-gray-700/50 px-1 py-0.5">
              <StatusBadge status={`WORKFLOW_${state.toUpperCase()}`} /><Count value={count} />
            </span>
          ))}
          {!activities.length && !workflows.length && <span className="text-xs text-gray-400">{t('agents.noneYet')}</span>}
        </div>
        {trailing && <div data-testid={`session-status-actions-${session.id}`} className="ml-auto inline-flex shrink-0 items-center">{trailing}</div>}
      </div>
    </div>
  )
}
