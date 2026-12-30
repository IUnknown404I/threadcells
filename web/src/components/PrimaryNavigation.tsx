import { applyAgentFilterState, DEFAULT_AGENT_FILTER_STATE } from '../agentFilters'
import type { ReactNode } from 'react'
import { BarChart3, BookOpen, Bot, Clock, Home, Settings } from 'lucide-react'
import { useI18n, type TranslationKey } from '../i18n'

export type TabKey = 'home' | 'agents' | 'flows' | 'statistics' | 'settings' | 'docs'

export const NAVIGATION_ITEMS: { key: TabKey; labelKey: TranslationKey; icon: ReactNode }[] = [
  { key: 'home', labelKey: 'nav.home', icon: <Home size={16} /> },
  { key: 'agents', labelKey: 'nav.agents', icon: <Bot size={16} /> },
  { key: 'flows', labelKey: 'nav.flows', icon: <Clock size={16} /> },
  { key: 'statistics', labelKey: 'nav.statistics', icon: <BarChart3 size={16} /> },
  { key: 'docs', labelKey: 'nav.docs', icon: <BookOpen size={16} /> },
  { key: 'settings', labelKey: 'nav.settings', icon: <Settings size={16} /> },
]

export function PrimaryNavigation({ tab, navigate }: { tab: TabKey; navigate: (tab: TabKey) => void }) {
  const { t } = useI18n()

  const hrefFor = (key: TabKey) => {
    if (key === 'docs') return '/docs'
    if (key === 'settings') return '/settings'
    const url = new URL(window.location.href)
    url.pathname = '/'
    if (key !== 'agents') url.search = applyAgentFilterState(url.searchParams, DEFAULT_AGENT_FILTER_STATE).toString()
    if (key === 'home') url.searchParams.delete('tab')
    else url.searchParams.set('tab', key)
    return `${url.pathname}${url.search}`
  }

  return (
    <nav className="app-navigation" aria-label={t('nav.sections')}>
      <div data-testid="primary-navigation-rail" className="primary-navigation-rail">
        {NAVIGATION_ITEMS.map(({ key, labelKey, icon }, index) => (
          <a key={key} href={hrefFor(key)} aria-current={tab === key ? 'page' : undefined}
            data-tip={`Alt+${index + 1}`} onClick={event => {
              if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
              event.preventDefault()
              navigate(key)
            }}>
            {icon}<span>{t(labelKey)}</span>
          </a>
        ))}
      </div>
    </nav>
  )
}
