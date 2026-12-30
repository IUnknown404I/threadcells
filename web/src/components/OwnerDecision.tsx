import { MessageSquareWarning } from 'lucide-react'
import type { AgentSummary } from '../api'
import { useI18n } from '../i18n'

export function OwnerDecision({ agent, onContinue }: { agent: AgentSummary; onContinue: () => void }) {
  const { t } = useI18n()
  if (agent.workflow_state !== 'owner_gate') return null
  const exited = agent.lifecycle === 'exited' || agent.lifecycle === 'recovery_fenced'
  return (
    <div data-testid={`owner-decision-${agent.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
      <div className="flex min-w-0 flex-1 basis-64 items-start gap-2 text-sm text-amber-100">
        <MessageSquareWarning size={17} className="mt-0.5 shrink-0 text-amber-400"/>
        <span className="[overflow-wrap:anywhere]">
          <strong>{t('home.ownerDecision')}</strong> {agent.workflow_reason}{' '}
          {t(exited ? 'home.agentExited' : agent.execution_state === 'processing' ? 'home.agentProcessing' : 'home.agentReady')}
        </span>
      </div>
      {!exited && <button type="button" onClick={onContinue} className="min-h-11 rounded-lg border border-amber-500/50 px-3 text-sm font-semibold text-amber-200 hover:bg-amber-500/10">
        {t('home.continueWorkflow')}
      </button>}
    </div>
  )
}
