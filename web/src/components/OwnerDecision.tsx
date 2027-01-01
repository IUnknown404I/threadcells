import { useState } from 'react'
import { MessageSquareWarning } from 'lucide-react'
import type { AgentSummary } from '../api'
import { useI18n } from '../i18n'

export function OwnerDecision({ agent, onContinue }: { agent: AgentSummary; onContinue: () => void }) {
  const { t } = useI18n()
  const [expanded, setExpanded] = useState(false)
  const long = (agent.workflow_reason?.length ?? 0) > 180
  if (agent.workflow_state !== 'owner_gate') return null
  const exited = agent.lifecycle === 'exited' || agent.lifecycle === 'recovery_fenced'
  return (
    <div data-testid={`owner-decision-${agent.id}`} className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-amber-500/60 bg-amber-500/5 px-3 py-2">
      <div className="flex min-w-0 flex-1 basis-64 items-start gap-2 text-xs leading-5 text-amber-100">
        <MessageSquareWarning size={17} className="mt-0.5 shrink-0 text-amber-400"/>
        <span className="[overflow-wrap:anywhere]">
          <strong>{t('home.ownerDecision')}</strong>
          <span className="ml-2 text-amber-200/80">{t(exited ? 'home.agentExited' : agent.execution_state === 'processing' ? 'home.agentProcessing' : 'home.agentReady')}</span>
          {agent.workflow_reason && <span className={long && !expanded ? 'line-clamp-2' : 'block'}>{agent.workflow_reason}</span>}
          {long && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}
            className="min-h-11 font-medium text-amber-200 hover:underline">{t(expanded ? 'inbox.showLess' : 'inbox.showMore')}</button>}
        </span>
      </div>
      {!exited && <button type="button" onClick={onContinue} className="min-h-11 rounded-lg border border-amber-500/50 px-3 text-sm font-semibold text-amber-200 hover:bg-amber-500/10">
        {t('home.continueWorkflow')}
      </button>}
    </div>
  )
}
