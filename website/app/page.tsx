import { publicMetadata } from '@/lib/metadata'
import type { Metadata } from 'next'
import { ArrowRight, ArrowUpRight, Book, Eye, Gauge, Github, GitBranch, Layers, Play, Terminal } from '@/components/Icons'
import { CodeBlock } from '@/components/CodeBlock'
import { ProductDemo } from '@/components/ProductDemo'
import { ProductShot } from '@/components/ProductShot'
import { SiteFooter } from '@/components/SiteFooter'
import { SiteHeader } from '@/components/SiteHeader'
import { assetPath, canonicalUrl, site } from '@/lib/site'
import { docsPath, localeCopy, type Locale } from '@/lib/locales'
import { landing } from '@/lib/landing'

export const metadata: Metadata = publicMetadata('en')

const checkHost = [
  `git clone ${site.githubUrl}.git`,
  'cd threadcells',
  'python3 scripts/quickstart.py --check',
].join('\n')

export function LandingPage({ locale = 'en' }: { locale?: Locale }) {
  const copy = localeCopy[locale]
  const t = landing[locale]
  const guide = (slug: string) => assetPath(docsPath(locale, slug))
  const screenshot = (name: string) => `/media/screenshots/threadcells-${name}.webp`

  const features = [
    { icon: Eye, title: t.status, text: t.statusText, slug: 'web-ui' },
    { icon: GitBranch, title: t.worktrees, text: t.worktreesText, slug: 'projects-and-worktrees' },
    { icon: Layers, title: t.results, text: t.resultsText, slug: 'workflows-and-results' },
    { icon: Gauge, title: t.cleanup, text: t.cleanupText, slug: 'housekeeping' },
  ]
  const gallery = [
    { name: 'session-workflow', label: t.session, alt: t.sessionAlt, slug: 'workflows-and-results' },
    { name: 'agents', label: t.agents, alt: t.agentsAlt, slug: 'web-ui' },
    { name: 'housekeeping', label: t.housekeeping, alt: t.housekeepingAlt, slug: 'housekeeping' },
    { name: 'capacity', label: t.capacity, alt: t.capacityAlt, slug: 'resource-model' },
    { name: 'statistics', label: t.statistics, alt: t.statisticsAlt, slug: 'statistics' },
    { name: 'telegram', label: t.notifications, alt: t.notificationsAlt, slug: 'telegram-notifications' },
  ]
  const preview = [
    { title: t.host, text: t.hostText, link: t.installation, slug: 'installation' },
    { title: t.providers, text: t.providersText, link: t.compatibility, slug: 'providers' },
    { title: t.trust, text: t.trustText, link: t.limitations, slug: 'limitations' },
  ]
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: site.name,
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Linux',
    description: copy.description,
    license: 'https://www.apache.org/licenses/LICENSE-2.0',
    inLanguage: copy.htmlLang,
    url: canonicalUrl(locale === 'en' ? '/' : `/${locale}`),
    codeRepository: site.githubUrl,
    featureList: [t.history, ...gallery.map(({ label }) => label)],
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <SiteHeader locale={locale} />
      <main id="top" className="landing" lang={copy.htmlLang}>
        <section className="hero section-shell" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="eyebrow"><Terminal /> Linux · Apache 2.0 · Alpha</p>
            <h1 id="hero-title">{t.hero}<em>{t.heroAccent}{locale === 'zh-CN' || locale === 'ja' ? '。' : '.'}</em></h1>
            <p className="hero-lede">{copy.description}</p>
            <div className="hero-actions">
              <a className="button button-primary" href={guide('getting-started')}>{t.start} <ArrowRight /></a>
              <a className="button button-secondary" href="#demo"><Play /> {t.watch}</a>
            </div>
          </div>
          <ProductShot name={t.home} src={screenshot('home')} alt={t.homeAlt} locale={locale} eager />
        </section>

        <ProductDemo copy={{
          demoTitle: t.demoTitle, demoText: t.demoText, demoMobileText: t.demoMobileText,
          demoDesktop: t.demoDesktop, demoMobile: t.demoMobile, videoError: t.videoError,
        }} />

        <section id="control-plane" className="control-plane section-shell" aria-labelledby="control-plane-title">
          <div>
            <p className="eyebrow">{t.history}</p>
            <h2 id="control-plane-title">{t.product} <span>{t.productAccent}</span></h2>
            <p>{t.historyText}</p>
            <a className="text-link" href={guide('web-ui')}>{t.readDocs} <ArrowRight /></a>
          </div>
          <ProductShot name={t.history} src={screenshot('history')} alt={t.historyAlt} locale={locale} />
        </section>

        <section className="problem section-shell" aria-labelledby="problem-title">
          <div className="split-heading">
            <h2 id="problem-title">{t.problem} <span>{t.problemAccent}</span></h2>
            <p>{t.problemText}</p>
          </div>
          <h3 className="feature-heading">{t.capabilities} {t.capabilitiesAccent}</h3>
          <div className="features">
            {features.map(({ icon: Icon, title, text, slug }) => (
              <a key={slug} href={guide(slug)}>
                <Icon size={24} />
                <h4>{title} <ArrowRight size={16} /></h4>
                <p>{text}</p>
              </a>
            ))}
          </div>
        </section>

        <section id="how-it-works" className="how section-shell" aria-labelledby="how-title">
          <div>
            <p className="eyebrow">{t.workflow}</p>
            <h2 id="how-title">{t.workflowTitle} <span>{t.workflowAccent}</span></h2>
            <p>{t.workflowText}</p>
            <a className="text-link" href={`${site.githubUrl}/tree/main/examples/threadcells-starter`} target="_blank" rel="noopener noreferrer">{t.starter} <ArrowUpRight /></a>
          </div>
          <ol className="workflow-steps">
            {[t.step1, t.step2, t.step3, t.step4].map((step, index) => (
              <li key={step}><span aria-hidden="true">{index + 1}</span>{step}</li>
            ))}
          </ol>
        </section>

        <section className="experience section-shell" aria-labelledby="experience-title">
          <div className="split-heading">
            <h2 id="experience-title">{t.gallery} <span>{t.galleryAccent}</span></h2>
            <p>{t.galleryText}</p>
          </div>
          <div className="shot-gallery">
            {gallery.map(({ name, label, alt, slug }) => (
              <ProductShot key={name} name={label} alt={alt} src={screenshot(name)} locale={locale} href={guide(slug)} />
            ))}
          </div>
        </section>

        <section id="get-started" className="native section-shell" aria-labelledby="native-title">
          <div>
            <p className="eyebrow">{t.start}</p>
            <h2 id="native-title">{t.native} <span>{t.nativeAccent}</span></h2>
            <p>{t.nativeText}</p>
          </div>
          <div className="host-check">
            <h3>{t.checkHost}</h3>
            <CodeBlock code={checkHost} language="bash" locale={locale} />
            <p>{t.checkText}</p>
            <a className="text-link" href={guide('getting-started')}>{t.quickSetup} <ArrowRight /></a>
          </div>
        </section>

        <section className="preview section-shell" aria-labelledby="preview-title">
          <h2 id="preview-title">{t.preview} <span>{t.previewAccent}</span></h2>
          <div className="preview-grid">
            {preview.map(({ title, text, link, slug }) => (
              <article key={slug}>
                <h3>{title}</h3>
                <p>{text}</p>
                <a className="text-link" href={guide(slug)}>{link} <ArrowRight /></a>
              </article>
            ))}
          </div>
        </section>

        <section id="open-source" className="ownership section-shell" aria-labelledby="ownership-title">
          <div>
            <h2 id="ownership-title">{t.yourHost}<br />{t.yourTerminals}<br /><span>{t.yourControl}</span></h2>
            <p>{t.remoteText}</p>
            <a className="text-link" href={guide('remote-access')}>{t.remote} <ArrowRight /></a>
          </div>
          <div className="license-panel">
            <p className="eyebrow">{t.source} · Apache 2.0</p>
            <h3>{t.license}</h3>
            <p>{t.licenseText}</p>
            <a className="text-link" href={site.githubUrl} target="_blank" rel="noopener noreferrer"><Github /> {t.github} <ArrowUpRight /></a>
          </div>
        </section>

        <section className="final-cta section-shell" aria-labelledby="cta-title">
          <img src={assetPath('/threadcells-symbol.webp')} alt="" width="80" height="80" loading="lazy" />
          <h2 id="cta-title">{t.cta}</h2>
          <a className="button button-primary" href={guide('getting-started')}><Book /> {t.quickSetup} <ArrowRight /></a>
        </section>
      </main>
      <SiteFooter locale={locale} />
    </>
  )
}

export default function Home() { return <LandingPage /> }
