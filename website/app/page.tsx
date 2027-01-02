import { publicMetadata } from '@/lib/metadata'
import type { Metadata } from 'next'
import { ArrowRight, ArrowUpRight, Download, Github, Monitor, Play, Terminal, Tray, Update } from '@/components/Icons'
import { ZoomableImage } from '@/components/ZoomableImage'
import release from '../../downloads.json'
import { CodeBlock } from '@/components/CodeBlock'
import { ProductDemo } from '@/components/ProductDemo'
import { ProductShot } from '@/components/ProductShot'
import { ExecutionMesh } from '@/components/ExecutionMesh'
import { meshCopy } from '@/lib/mesh-copy'
import { SiteFooter } from '@/components/SiteFooter'
import { StartGuides } from '@/components/StartGuides'
import { SiteHeader } from '@/components/SiteHeader'
import { assetPath, canonicalUrl, site } from '@/lib/site'
import { docsPath, localeCopy, type Locale } from '@/lib/locales'
import { landing } from '@/lib/landing'
import { getDoc } from '@/lib/docs'

export const metadata: Metadata = publicMetadata('en')

export function LandingPage({ locale = 'en' }: { locale?: Locale }) {
  const copy = localeCopy[locale]
  const t = landing[locale]
  const guide = (slug: string) => assetPath(docsPath(locale, slug))
  const screenshot = (name: string) => `/media/screenshots/threadcells-${name}.webp`
  // The copy button must run the exact same commands as the published guide.
  const setup = getDoc('getting-started', locale)?.markdown.match(/^```bash\n([\s\S]*?)\n```$/m)?.[1]
  if (!setup) throw new Error(`Missing quick setup commands for ${locale}`)

  const features = [
    { title: t.status, text: t.statusText, slug: 'web-ui' },
    { title: t.worktrees, text: t.worktreesText, slug: 'projects-and-worktrees' },
    { title: t.results, text: t.resultsText, slug: 'workflows-and-results' },
    { title: t.cleanup, text: t.cleanupText, slug: 'resource-model' },
  ]
  const gallery = [
    { name: 'session-workflow', label: t.session, alt: t.sessionAlt, slug: 'workflows-and-results' },
    { name: 'agents', label: t.agents, alt: t.agentsAlt, slug: 'profiles' },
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
    operatingSystem: ['Linux', 'Windows 11 x64'],
    softwareVersion: release.version,
    downloadUrl: [release.windows.url, release.linux.url],
    releaseNotes: release.release_url,
    screenshot: [canonicalUrl('/media/windows-installer.png'), canonicalUrl('/media/provider-connections.png')],
    description: copy.description,
    license: 'https://www.apache.org/licenses/LICENSE-2.0',
    inLanguage: copy.htmlLang,
    url: canonicalUrl(locale === 'en' ? '/' : `/${locale}`),
    codeRepository: site.githubUrl,
    featureList: [t.teamTitle, t.history, ...gallery.map(({ label }) => label)],
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <SiteHeader locale={locale} />
      <main id="top" className="landing" lang={copy.htmlLang}>
        <section className="hero section-shell" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="eyebrow"><Terminal /> ThreadCells · Apache 2.0 · Beta</p>
            <h1 id="hero-title">{t.hero}<em>{t.heroAccent}</em></h1>
            <p className="hero-lede">{copy.description}</p>
            <div className="hero-actions">
              <a className="button button-primary" href="#get-started"><Download /> {t.start}</a>
              <a className="button button-secondary" href="#demo"><Play /> {t.watch}</a>
            </div>
          </div>
          <ExecutionMesh copy={meshCopy[locale]} />
        </section>

        <section id="get-started" className="downloads section-shell" aria-labelledby="native-title">
          <div className="download-heading">
            <h2 id="native-title">{t.native} <span>{t.nativeAccent}</span></h2>
            <a className="text-link" href={release.release_url}>{release.tag} <ArrowUpRight /></a>
          </div>
          <fieldset className="platform-picker" aria-labelledby="native-title">
            <label><input type="radio" name="platform" value="windows" defaultChecked /><Monitor /> Windows 11 x64</label>
            <label><input type="radio" name="platform" value="linux" /><Terminal /> {t.linux}</label>
          </fieldset>
          <div className="native windows-download">
            <div>
              <h3>{t.setupTitle}</h3>
              <p>{t.windowsText}</p>
              <div className="download-actions">
                <a className="button button-primary" href={release.windows.url}><Download /> {t.setupDownload}</a>
                <a href={release.windows.sha256_url}>SHA-256</a>
              </div>
              <p className="download-note">{t.unsigned}</p>
              <a className="text-link" href={guide('installation')}>{t.windowsGuide} <ArrowRight /></a>
            </div>
            <ZoomableImage className="setup-shot" src={assetPath('/media/windows-installer.png')} alt={t.installerAlt} width={585} height={445} locale={locale} />
          </div>
          <div className="native linux-download">
            <div>
              <h3>{t.checkHost}</h3>
              <p>{t.nativeText}</p>
              <div className="download-actions">
                <a className="button button-primary" href={release.linux.url}><Download /> {t.archive}</a>
                <a href={release.linux.sha256_url}>SHA-256</a>
              </div>
              <a className="text-link" href={guide('installation')}>{t.installation} <ArrowRight /></a>
            </div>
            <div className="host-check">
              <h3>{t.fromSource}</h3>
              <CodeBlock code={setup} language="bash" locale={locale} />
              <p>{t.checkText}</p>
              <a className="text-link" href={guide('getting-started')}>{t.quickSetup} <ArrowRight /></a>
            </div>
          </div>
          <StartGuides locale={locale} />
        </section>

        <section className="desktop-app section-shell" aria-labelledby="app-title">
          <div className="desktop-copy">
            <span className="app-platform">Windows 11 x64 · {release.tag}</span>
            <h2 id="app-title">{t.desktopTitle}</h2>
            {[
              { Icon: Monitor, title: t.appWindow, text: t.appWindowText },
              { Icon: Tray, title: t.appTray, text: t.appTrayText },
              { Icon: Update, title: t.appUpdate, text: t.appUpdateText },
            ].map(({ Icon, title, text }) => (
              <div className="desktop-feature" key={title}>
                <Icon size={21} />
                <div><h3>{title}</h3><p>{text}</p></div>
              </div>
            ))}
            <a className="text-link" href={guide('upgrading')}>{getDoc('upgrading', locale)?.title} <ArrowRight /></a>
          </div>
          <div className="desktop-stage">
            <div className="desktop-frame">
              <div className="desktop-bar" aria-hidden="true">
                <Monitor size={15} /> ThreadCells
                <svg width="84" height="12" viewBox="0 0 84 12" stroke="currentColor" fill="none">
                  <path d="M1 6h10 M37 1h10v10H37z M73 1l10 10m0-10L73 11" />
                </svg>
              </div>
              <ZoomableImage className="desktop-shot" src={assetPath(screenshot('session-workflow'))}
                alt={t.sessionAlt} width={1440} height={960} locale={locale} />
            </div>
            <span className="desktop-caption">{t.sample}</span>
          </div>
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

        <section id="how-it-works" className="how section-shell" aria-labelledby="how-title">
          <div>
            <p className="eyebrow">{t.workflow}</p>
            <h2 id="how-title">{t.workflowTitle} <span>{t.workflowAccent}</span></h2>
            <p>{t.workflowText}</p>
            <a className="text-link" href={guide('first-agent')}>{t.starter} <ArrowRight /></a>
          </div>
          <ol className="workflow-steps" role="list">
            {[t.step1, t.step2, t.step3, t.step4].map(step => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </section>

        <section className="problem section-shell" aria-labelledby="problem-title">
          <div>
            <h2 id="problem-title">{t.problem} <span>{t.problemAccent}</span></h2>
            <p>{t.problemText}</p>
          </div>
          <dl className="features">
            {features.map(({ title, text, slug }) => (
              <div key={slug}>
                <dt><a href={guide(slug)}>{title}</a></dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="experience section-shell" aria-labelledby="experience-title">
          <div className="split-heading">
            <div>
              <h2 id="experience-title">{t.gallery} <span>{t.galleryAccent}</span></h2>
              <p>{t.galleryText}</p>
            </div>
            <ProductShot name={t.home} src={screenshot('home')} alt={t.homeAlt} locale={locale} />
          </div>
          <div className="shot-gallery">
            {gallery.map(({ name, label, alt, slug }) => (
              <ProductShot key={name} name={label} alt={alt} src={screenshot(name)} locale={locale} href={guide(slug)} />
            ))}
          </div>
        </section>

        <section className="native team-section section-shell" aria-labelledby="team-title">
          <div>
            <p className="eyebrow">{t.providers}</p>
            <h2 id="team-title">{t.teamTitle}</h2>
            <p>{t.teamText}</p>
            <p>{t.profilesText}</p>
            <a className="text-link" href={guide('profiles')}>{t.profilesLink} <ArrowRight /></a>
          </div>
          <ZoomableImage className="provider-shot" src={assetPath('/media/provider-connections.png')} alt={t.providerAlt} width={1440} height={860} locale={locale} />
        </section>

        <section className="preview section-shell" aria-labelledby="preview-title">
          <h2 id="preview-title">{t.preview} <span>{t.previewAccent}</span></h2>
          <div className="preview-grid">
            {preview.map(({ title, text, link, slug }) => (
              <article key={slug}>
                <h3>{title}</h3>
                <p>{text}</p>
                <a className="text-link" href={guide(slug)}>{link}</a>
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
          <a className="button button-primary" href="#get-started">{t.start} <Download /></a>
        </section>
      </main>
      <SiteFooter locale={locale} />
    </>
  )
}

export default function Home() { return <LandingPage /> }
