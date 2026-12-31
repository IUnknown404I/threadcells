import { MessageSquareWarning } from 'lucide-react'
import { useI18n } from '../i18n'

export function ProviderOutcomeNotice({ code }: { code?: string | null }) {
  const { t } = useI18n()
  const missingModel = code === 'PROVIDER_MODEL_UNAVAILABLE'
  if (!missingModel && code !== 'PROVIDER_CONTENT_UNAVAILABLE') return null

  return <div data-testid={missingModel ? 'provider-model-unavailable' : 'provider-content-unavailable'} role="status" className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-100">
    <MessageSquareWarning size={15} className="mt-0.5 shrink-0 text-amber-400" />
    <span>
      <strong className="block font-semibold">{t(missingModel ? 'providerOutcome.modelTitle' : 'providerOutcome.title')}</strong>
      {t(missingModel ? 'providerOutcome.modelDescription' : 'providerOutcome.description')}
      {missingModel && <a href="/docs/first-agent" className="mt-1 block w-fit font-semibold underline underline-offset-4">{t('home.firstGuide')}</a>}
    </span>
  </div>
}
