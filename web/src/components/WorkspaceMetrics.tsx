import { Activity, ArrowUpRight, Bot, Check, ChevronRight, CircleSlash, Clock3, Layers3 } from 'lucide-react'
import type { UiOverview } from '../api'
import { useI18n } from '../i18n'
import type { HomeNavigation } from './DashboardHome'
import './workspaceMetrics.css'

// Ready, completed and attention can overlap. Only active / total is a part-to-whole chart.
function ActiveShare({ active, total }: { active: number; total: number }) {
  const share = total > 0 ? Math.min(1, Math.max(0, active / total)) : 0
  return <span className="active-share" aria-hidden="true">
    <svg viewBox="0 0 52 52" fill="none" strokeWidth="4.5">
      <circle cx="26" cy="26" r="22" stroke="currentColor" opacity=".17"/>
      {share > 0 && <circle cx="26" cy="26" r="22" stroke="currentColor" pathLength={100}
        strokeDasharray={`${share * 100} 100`} transform="rotate(-90 26 26)"/>}
    </svg>
    <Activity strokeWidth={2.2}/>
  </span>
}

const states = [
  { key: 'waiting', label: 'home.readyWaiting', icon: Clock3, hint: 'home.waitingHint' },
  { key: 'completed', label: 'home.finished', icon: Check, hint: 'home.completedHint' },
  { key: 'cancelled', label: 'home.stopped', icon: CircleSlash, hint: 'home.cancelledHint' },
] as const

export function WorkspaceMetrics({ overview, onNavigate }: {
  overview: UiOverview | null
  onNavigate: (route: HomeNavigation) => void
}) {
  const { t, locale } = useI18n()
  const format = new Intl.NumberFormat(locale)
  const count = (key: keyof UiOverview) => overview ? format.format(overview[key]) : '…'
  const needsDecision = Boolean(overview?.owner_gate)
  const activeHint = overview && overview.agents > 0
    ? t('home.activeShare', { active: count('active'), total: count('agents') })
    : t('home.viewActiveAgents')
  const attentionHint = overview
    ? t(needsDecision ? 'home.decisionHint' : 'home.noDecisionHint')
    : t('home.needsAttention')
  const wideCount = overview && (overview.agents >= 10000 || overview.sessions >= 10000)
  return <section className="workspace-metrics" aria-label={t('home.overview')} data-wide-count={!!wideCount}>
    <button type="button" data-metric="owner_gate" data-priority={needsDecision}
      aria-label={t('home.viewAgents', { label: t('home.needsAttention') })}
      aria-describedby="metric-owner_gate" data-tip={attentionHint}
      onClick={() => onNavigate({ tab: 'agents', filter: 'owner_gate' })}>
      <svg aria-hidden="true" viewBox="0 0 48 48" className="decision-icon" fill="none">
        <path d="M14 3h20l11 11v20L34 45H14L3 34V14Z" fill="currentColor" opacity=".12"/>
        <path d="M17 8h14l9 9v14l-9 9H17l-9-9V17Z" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round"/>
        <path d="M24 16v9m0 6v.2" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round"/>
      </svg>
      <span className="metric-copy">
        <strong id="metric-owner_gate">{count('owner_gate')}</strong>
        <span>{t('home.needsAttention')}</span>
      </span>
      <ArrowUpRight className="metric-jump" aria-hidden="true" size={18}/>
    </button>
    <button type="button" data-metric="active" data-tip={activeHint}
      aria-label={t('home.viewActiveAgents')} aria-describedby="metric-active"
      onClick={() => onNavigate({ tab: 'agents', filter: 'active' })}>
      <ActiveShare active={overview?.active ?? 0} total={overview?.agents ?? 0}/>
      <span className="metric-copy">
        <strong aria-hidden="true">{count('active')}</strong>
        <span id="metric-active" className="sr-only">{overview?.agents ? activeHint : count('active')}</span>
        <span>{t('home.activeAgents')}</span>
      </span>
    </button>
    <div className="metric-states">
      {states.map(({ key, label, icon: Icon, hint }) => (
        <button type="button" key={key} aria-describedby={`metric-${key}`}
          aria-label={t('home.viewAgents', { label: t(label) })}
          data-metric={key} data-tip={t(hint)} data-empty={overview?.[key] === 0}
          onClick={() => onNavigate({ tab: 'agents', filter: key })}>
          <span className="metric-figure">
            <Icon size={20} aria-hidden="true" strokeWidth={key === 'completed' ? 2.6 : 2}/>
            <strong id={`metric-${key}`}>{count(key)}</strong>
          </span>
          <span>{t(label)}</span>
        </button>
      ))}
    </div>
    <div className="metric-totals">
      <button type="button" data-metric="agents" aria-label={t('home.viewTotalAgents')} aria-describedby="metric-agents"
        onClick={() => onNavigate({ tab: 'agents', filter: 'all' })}>
        <Bot size={17} aria-hidden="true"/><span>{t('home.totalAgents')}</span>
        <strong id="metric-agents">{count('agents')}</strong><ChevronRight size={15} aria-hidden="true"/>
      </button>
      <button type="button" data-metric="sessions" aria-label={t('home.viewSessions')} aria-describedby="metric-sessions"
        onClick={() => onNavigate('agents')}>
        <Layers3 size={17} aria-hidden="true"/><span>{t('home.sessions')}</span>
        <strong id="metric-sessions">{count('sessions')}</strong><ChevronRight size={15} aria-hidden="true"/>
      </button>
    </div>
  </section>
}
