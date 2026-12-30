import type { Locale } from '@/lib/locales'

export type AnalyticsCopy = {
  title: string
  text: string
  allow: string
  decline: string
  details: string
  settings: string
  notice: string
  choice: string
  close: string
  privacyKicker: string
}

export const analyticsCopy: Record<Locale, AnalyticsCopy> = {
  en: {
    title: 'Analytics',
    text: 'Google receives basic visit data without cookies. Allow analytics cookies for more detailed reports?',
    allow: 'Allow', decline: 'Decline', details: 'Details', settings: 'Analytics settings', close: 'Close', choice: 'Your analytics choice', privacyKicker: 'Privacy notice',
    notice: 'Before you choose, and after you decline, Google may receive limited cookieless visit signals. Analytics cookies and persistent analytics identifiers are not used while consent is denied. Choosing Allow enables detailed Google Analytics. Advertising and personalization are not used. You can change or withdraw this choice here at any time.',
  },
  ru: {
    title: 'Аналитика',
    text: 'Google получает сведения о визите без cookie. Разрешить cookie для подробной статистики?',
    allow: 'Разрешить', decline: 'Отклонить', details: 'Подробнее', settings: 'Настройки аналитики', close: 'Закрыть', choice: 'Настройки аналитики', privacyKicker: 'Конфиденциальность',
    notice: 'До вашего решения и после отказа Google может получать общие сведения о посещении сайта без cookie и постоянных идентификаторов. Если вы выберете «Разрешить», Google Analytics сможет использовать cookie для подробной статистики. Мы не используем рекламу и персонализацию. Изменить решение можно внизу страницы в настройках аналитики.',
  },
  'zh-CN': {
    title: '分析',
    text: 'Google 无需使用 Cookie 即可收到基本访问信息。是否允许使用分析 Cookie 来生成更详细的统计报告？',
    allow: '允许', decline: '拒绝', details: '详情', settings: '分析设置', close: '关闭', choice: '您的分析选择', privacyKicker: '隐私说明',
    notice: '在您选择前及拒绝后，Google 可能会收到有限的无 Cookie 访问讯号。拒绝同意时不会使用分析 Cookie 或持久分析标识符。选择允许会启用详细的 Google Analytics。不会使用广告或个性化。您可随时在此更改或撤回选择。',
  },
  es: {
    title: 'Analítica',
    text: 'Google recibe datos básicos de la visita sin cookies. ¿Permites el uso de cookies para obtener estadísticas más detalladas?',
    allow: 'Permitir', decline: 'Rechazar', details: 'Detalles', settings: 'Configuración de analítica', close: 'Cerrar', choice: 'Tu elección de analítica', privacyKicker: 'Aviso de privacidad',
    notice: 'Antes de elegir y después de rechazar, Google puede recibir señales de visita limitadas sin cookies. Mientras se rechaza el consentimiento, no se usan cookies ni identificadores persistentes de analítica. Permitir activa Google Analytics detallado. No usamos publicidad ni personalización. Puedes cambiar o retirar esta elección aquí en cualquier momento.',
  },
  'pt-BR': {
    title: 'Análises',
    text: 'O Google recebe dados básicos da visita sem cookies. Permitir cookies para gerar estatísticas mais detalhadas?',
    allow: 'Permitir', decline: 'Recusar', details: 'Detalhes', settings: 'Configurações de análises', close: 'Fechar', choice: 'Sua escolha de análises', privacyKicker: 'Aviso de privacidade',
    notice: 'Antes da sua escolha e depois da recusa, o Google pode receber sinais limitados de visita sem cookies. Com o consentimento negado, não são usados cookies nem identificadores persistentes de análises. Permitir ativa o Google Analytics detalhado. Não usamos publicidade nem personalização. Você pode mudar ou retirar essa escolha aqui a qualquer momento.',
  },
  de: {
    title: 'Analysen',
    text: 'Google erhält ohne Cookies grundlegende Daten zum Besuch. Möchtest du Cookies für detailliertere Statistiken erlauben?',
    allow: 'Erlauben', decline: 'Ablehnen', details: 'Details', settings: 'Analyse-Einstellungen', close: 'Schließen', choice: 'Deine Analysewahl', privacyKicker: 'Datenschutzhinweis',
    notice: 'Vor deiner Wahl und nach einer Ablehnung kann Google begrenzte cookielose Besuchssignale erhalten. Bei verweigerter Einwilligung werden keine Analyse-Cookies oder dauerhaften Analysekennungen verwendet. Erlauben aktiviert detailliertes Google Analytics. Werbung und Personalisierung werden nicht verwendet. Du kannst diese Wahl hier jederzeit ändern oder widerrufen.',
  },
  ja: {
    title: '分析',
    text: 'Google は Cookie を使わずに基本的な訪問情報を受け取ります。詳細なアクセス解析のために Cookie の使用を許可しますか？',
    allow: '許可', decline: '拒否', details: '詳細', settings: '分析設定', close: '閉じる', choice: '分析に関する選択', privacyKicker: 'プライバシーに関するお知らせ',
    notice: '選択前および拒否後にも、Google は限定的な Cookie を使わない訪問シグナルを受け取る場合があります。同意が拒否されている間、分析 Cookie と永続的な分析識別子は使用されません。許可すると詳細な Google Analytics が有効になります。広告とパーソナライズは使用しません。ここでいつでも選択を変更または撤回できます。',
  },
}
