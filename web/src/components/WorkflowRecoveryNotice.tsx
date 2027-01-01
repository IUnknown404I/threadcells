import { Clock3 } from 'lucide-react'
import type { AgentSummary } from '../api'
import { useI18n } from '../i18n'
import { statusTranslationKey } from './StatusBadge'

export function WorkflowRecoveryNotice({ agent }: { agent: AgentSummary }) {
  const { t } = useI18n()
  const queued = agent.queued_task_count || 0
  const reconnectRecovery = agent.workflow_recovery_pending === true
  if (agent.workflow_status !== 'open' || (queued < 1 && !reconnectRecovery)) return null

  const agentStatus = t(statusTranslationKey(
    agent.lifecycle === 'exited' || agent.lifecycle === 'recovery_fenced'
      ? agent.lifecycle
      : agent.execution_state || agent.activity,
  ))
  const recoveryKey = reconnectRecovery ? 'agents.queueRecovery.reconnect' : 'agents.queueRecovery.automatic'

  return <div data-testid={`workflow-queue-recovery-${agent.id}`} role="status" className="border-l-2 border-blue-500/60 bg-blue-950/20 px-3 py-2 text-xs text-blue-100">
    <div className="flex items-start gap-2">
      <Clock3 size={14} className="mt-0.5 shrink-0 text-blue-300"/>
      <div>
        <p className="font-medium">{reconnectRecovery
          ? t('agents.queueRecovery.reconnectSummary', {
            agent: agentStatus,
            workflow: t('status.workflow.open'),
          })
          : t('agents.queueRecovery.summary', {
            agent: agentStatus,
            workflow: t('status.workflow.open'),
            count: queued,
          })}</p>
        <p className="mt-1 text-blue-200/80">{t(recoveryKey)}</p>
      </div>
    </div>
  </div>
}
