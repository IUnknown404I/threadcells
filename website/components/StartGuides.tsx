import { Book, Download } from '@/components/Icons'
import { landing } from '@/lib/landing'
import type { Locale } from '@/lib/locales'
import { assetPath } from '@/lib/site'

export function StartGuides({ locale }: { locale: Locale }) {
  const languages = locale === 'ru' ? ['ru', 'en'] : ['en', 'ru']
  const title = landing[locale].pdfGuide
  return (
    <div className="start-guides" role="group" aria-label={title}>
      <strong><Book /> {title}</strong>
      <div>
        {languages.map(lang => (
          <a key={lang} href={assetPath('/threadcells-start-' + lang + '.pdf')} hrefLang={lang} download>
            <Download size={16} /> <span lang={lang}>{lang === 'ru' ? 'Русский' : 'English'}</span>
          </a>
        ))}
      </div>
    </div>
  )
}
