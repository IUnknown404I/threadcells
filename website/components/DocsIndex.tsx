import { ArrowRight, Github } from '@/components/Icons'
import { DocsNavigation } from '@/components/DocsNavigation'
import { StartGuides } from '@/components/StartGuides'
import { docsByGroup, getDocs, navigationItems } from '@/lib/docs'
import { assetPath, site } from '@/lib/site'
import { docsPath, localeCopy, type Locale } from '@/lib/locales'

export function DocsIndex({ locale }: { locale: Locale }) {
  const copy = localeCopy[locale].docsUi
  const documents = getDocs(locale)
  const groups = docsByGroup(locale)
  const plurals = new Intl.PluralRules(locale)
  const articleCount = (count: number) => {
    if (locale === 'ja') return `${copy.articles} ${count} 件`
    if (locale === 'zh-CN') return `${count}${copy.articles}`
    const plural = plurals.select(count)
    const noun = plural === 'one' ? copy.article : plural === 'few' ? copy.articleFew : copy.articles
    return `${count} ${noun}`
  }
  const navigation = navigationItems(documents)
  return (
    <>
      <details className="docs-mobile-browser">
        <summary>{copy.browse}</summary>
        <DocsNavigation documents={navigation} locale={locale} idPrefix={`${locale}-mobile-index`} />
      </details>
      <div className="docs-layout docs-index-layout">
        <aside className="docs-sidebar" aria-label={copy.navLabel}><DocsNavigation documents={navigation} locale={locale} idPrefix={`${locale}-desktop-index`} /></aside>
        <article className="docs-index">
          <p className="eyebrow">{copy.publicGuide} / {articleCount(documents.length)}</p>
          <h1>{copy.indexTitle} <span>{copy.indexAccent}</span></h1>
          <p className="docs-index-lede">{copy.indexDescription}</p>
          <nav className="docs-start-path" aria-label={copy.startHere}>
            {documents.filter(document => ['getting-started', 'first-agent'].includes(document.slug)).map(document => (
              <a key={document.slug} href={assetPath(docsPath(locale, document.slug))}><strong>{document.title}</strong><ArrowRight size={18} /></a>
            ))}
          </nav>
          <StartGuides locale={locale} />
          {groups.map(({ group, docs }) => (
            <section className="docs-group" key={group}>
              <div><h2>{group}</h2><span>{articleCount(docs.length)}</span></div>
              <div>{docs.map(document => <a key={document.slug} href={assetPath(docsPath(locale, document.slug))}><strong>{document.title}</strong><p>{document.description}</p></a>)}</div>
            </section>
          ))}
        </article>
        <aside className="docs-toc docs-index-aside" aria-label={copy.startHere}>
          <strong>{copy.startHere}</strong>
          <p>{copy.quickSetupHint}</p>
          <a href={assetPath(docsPath(locale, 'getting-started'))}>{copy.openQuickSetup}</a>
          <a href={site.githubUrl} target="_blank" rel="noopener noreferrer"><Github size={14} /> {copy.repository}</a>
        </aside>
      </div>
    </>
  )
}
