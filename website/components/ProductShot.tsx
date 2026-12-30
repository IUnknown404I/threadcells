import { ArrowRight } from '@/components/Icons'
import { ZoomableImage } from '@/components/ZoomableImage'
import { landing } from '@/lib/landing'
import { assetPath } from '@/lib/site'
import type { Locale } from '@/lib/locales'

type ProductShotProps = {
  src: string
  alt: string
  name: string
  href?: string
  eager?: boolean
  locale: Locale
}

export function ProductShot({ src, alt, name, href, eager = false, locale }: ProductShotProps) {
  const preview = process.env.NODE_ENV === 'production' && src === '/media/screenshots/threadcells-home.webp'
    ? assetPath('/threadcells-home-small.webp') : undefined
  return (
    <figure className="product-shot">
      <ZoomableImage src={assetPath(src)} preview={preview} alt={alt} eager={eager} width={1440} height={960} locale={locale} />
      <figcaption>
        {href ? <a href={href}>{name} <ArrowRight size={16} /></a> : <strong>{name}</strong>}
        {!href && <span>{landing[locale].sample}</span>}
      </figcaption>
    </figure>
  )
}
