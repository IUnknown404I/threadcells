import { ArrowUpRight, BookOpen, Copy, FileDown, Plus, Zap } from 'lucide-react'
import { useI18n } from '../i18n'
import { useStore } from '../store'
import type { HomeNavigation } from './DashboardHome'
import { SketchArrow, StepArt, stops, Underline } from './FirstStepsArt'
import '@fontsource-variable/caveat'
import './firstSteps.css'

export function GuideDownload() {
  const { locale, t } = useI18n()
  return <a className="inline-flex min-h-11 w-fit items-center gap-2 text-sm font-semibold text-emerald-300 hover:underline"
    href={`/threadcells-start-${locale}.pdf`} download>
    <FileDown size={17} aria-hidden="true"/>{t('start.sheet')}
  </a>
}

export function FirstSteps({ onNavigate }: { onNavigate: (destination: HomeNavigation) => void }) {
  const { t } = useI18n()
  const showSnackbar = useStore(state => state.showSnackbar)
  const actions = { providers: 'start.connect', profiles: 'start.roles', projects: 'start.folders', session: 'home.newSession' } as const

  async function copyExample() {
    try {
      await navigator.clipboard.writeText(t('start.prompt'))
      showSnackbar({ type: 'success', message: t('common.copied') })
    } catch {
      showSnackbar({ type: 'error', message: t('interactions.copyFailed') })
    }
  }

  return <section className="first-steps" aria-labelledby="first-steps-title">
    <header>
      <h2 id="first-steps-title">{t('start.title')}<Underline/></h2>
      <p>{t('start.intro')}</p>
    </header>

    <ol className="start-route">
      {stops.map(step => <li key={step} data-step={step}>
        <StepArt step={step}/>
        <h3>{t(`start.${step}`)}</h3>
        <p id={`step-${step}`}>{t(`start.${step}Info`)}</p>
        <button type="button" aria-describedby={`step-${step}`}
          aria-label={step === 'session' ? t('home.createSession') : undefined}
          onClick={() => onNavigate(step === 'session' ? { tab: 'agents', intent: 'create-session' } : { tab: 'settings', section: step })}>
          {step === 'session' && <Plus size={17} aria-hidden="true"/>}
          {t(actions[step])}
          {step !== 'session' && <ArrowUpRight size={16} aria-hidden="true"/>}
        </button>
        {step !== 'session' && <SketchArrow/>}
      </li>)}
    </ol>

    <section className="start-example">
      <h3>{t('start.promptLabel')}</h3>
      <div>
        <blockquote>{t('start.prompt')}</blockquote>
        <button type="button" aria-label={t('start.copy')} data-tip={t('start.copy')} onClick={copyExample}>
          <Copy size={18} aria-hidden="true"/>
        </button>
      </div>
      <p>{t('start.send')}</p>
    </section>

    <footer>
      <GuideDownload/>
      <a href="/docs/first-agent"><BookOpen size={16} aria-hidden="true"/>{t('start.guide')}</a>
      <button type="button" onClick={() => onNavigate('flows')}><Zap size={16} aria-hidden="true"/>{t('home.manageFlows')}</button>
    </footer>
  </section>
}
