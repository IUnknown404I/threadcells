import type { Locale } from '@/lib/locales'
import en, { type LandingCopy } from './en'
import ru from './ru'
import de from './de'
import es from './es'
import ja from './ja'
import ptBR from './pt-BR'
import zhCN from './zh-CN'

export const landing: Record<Locale, LandingCopy> = {
  en, ru, de, es, ja, 'pt-BR': ptBR, 'zh-CN': zhCN,
}
