// npm run build:guide from web/. Render the same illustrations and UI labels
// as the launch screen. Only the authoring step needs Chromium.
import { readFile, writeFile } from 'node:fs/promises'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const copy = {
  ru: {
    heading: 'Как запустить агента',
    caption: 'После установки',
    note: 'Достаточно одного',
    role: 'Уже есть готовые',
    folder: 'По желанию',
    run: 'Теперь запускайте!',
    providers: 'Провайдер даёт агенту доступ к ИИ. Если подключение готово, переходите дальше. Иначе выберите способ подключения и следуйте подсказкам на экране.',
    profiles: 'Профиль определяет, что делает агент. Координатор распределяет задачи, разработчик меняет код, ревьюер проверяет изменения. Свой профиль создавать не нужно.',
    projects: 'Чтобы работать с файлами, укажите название и полный путь к проверенной папке на компьютере с ThreadCells. Для пробного вопроса проект можно пропустить.',
    session: 'Сессия объединяет агентов и историю их работы. Выберите готовый профиль, провайдера и модель. Если добавили проект, выберите его. Подтвердите запуск.',
    ask: 'Дайте агенту задание',
    command: 'Раскройте сессию, нажмите «Задача» у агента и вставьте пример',
    history: 'Читайте ответ в терминале агента. Чтобы вернуться к сохранённым результатам, откройте «Историю» у агента или сессии.',
    help: 'Если агент не запускается, проверьте подключение и доступ к модели в разделе «Провайдеры»',
  },
  en: {
    heading: 'Start your first agent',
    caption: 'After installation',
    note: 'One is enough',
    role: 'Built in for you',
    folder: 'Optional',
    run: 'Ready to launch!',
    providers: 'A provider gives the agent access to AI. If a connection is ready, continue to the next step. Otherwise, choose a connection method and follow the prompts.',
    profiles: 'A profile defines the agent’s role. The Supervisor assigns tasks, the Developer changes code and the Reviewer checks changes. You can use a built-in profile.',
    projects: 'To work with files, enter a name and the full path to a trusted folder on the computer running ThreadCells. You can skip this for a practice question.',
    session: 'A session groups agents and their work history. Choose a built-in profile, provider and model. If you added a project, select it here. Confirm to start the agent.',
    ask: 'Give the agent a task',
    command: 'Expand the session, click Task next to the agent and select Use example',
    history: 'Read the reply in the agent’s terminal. Open History for the agent or session to revisit saved results.',
    help: 'If the agent won’t start, check your connection and model access under Providers',
  },
}

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
const browser = await chromium.launch()
try {
  const { StepArt, SketchArrow, Underline, stops } = await server.ssrLoadModule('/src/components/FirstStepsArt.tsx')
  const { catalogs } = await server.ssrLoadModule('/src/i18n/catalogs.ts')
  const css = await readFile('scripts/first-steps-print.css', 'utf8')
  const icon = (await readFile('public/android-chrome-192x192.png')).toString('base64')
  for (const [lang, text] of Object.entries(copy)) {
    const strings = catalogs[lang]
    const t = key => {
      if (!strings[key]) throw new Error(key)
      return strings[key]
    }
    const steps = stops.map((step, i) => {
      const path = step === 'session' ? [t('nav.home'), t('home.newSession')]
        : [t('nav.settings'), t('settings.section.' + step)]
      if (step === 'projects') path.push(t('settings.projects.registerNew'))
      return h('section', { key: step, className: step },
        h('div', null, h(StepArt, { step }), step !== 'session' && h(SketchArrow)),
        h('div', null, h('h2', null, t('start.' + step)), h('b', null, path.join('  →  ')), h('p', null, text[step])),
        h('aside', null, [text.note, text.role, text.folder, text.run][i]))
    })
    const body = h('main', null,
      h('header', null, h('img', { src: 'data:image/png;base64,' + icon }), 'ThreadCells', h('span', null, text.caption)),
      h('h1', null, text.heading, h(Underline)),
      ...steps,
      h('article', null,
        h('h2', null, text.ask),
        h('b', null, [t('nav.agents'), t('agents.task'), t('terminal.sendTask')].join('  →  ')),
        h('p', null, text.command),
        h('blockquote', null, t('start.prompt')),
        h('p', null, text.history)),
      h('footer', null, text.help))
    const page = await browser.newPage()
    await page.emulateMedia({ media: 'print' })
    let fonts = ''
    for (const name of ['manrope', 'caveat']) {
      for (const subset of lang === 'ru' ? ['latin', 'cyrillic'] : ['latin']) {
        const font = await readFile(`node_modules/@fontsource-variable/${name}/files/${name}-${subset}-wght-normal.woff2`)
        fonts += `@font-face{font-family:${name};font-weight:400 800;src:url(data:font/woff2;base64,${font.toString('base64')}) format("woff2");unicode-range:${subset === 'latin' ? 'U+0000-03FF,U+2000-22FF' : 'U+0400-052F'}}`
      }
    }
    await page.setContent(`<!doctype html><html lang="${lang}"><meta charset="utf-8"><title>ThreadCells | ${text.heading}</title><style>${fonts}${css}</style>${renderToStaticMarkup(body)}</html>`)
    await page.evaluate(() => document.fonts.ready)
    if (await page.evaluate(() => document.querySelector('main').scrollHeight > 1122)) throw new Error('Guide overflows A4: ' + lang)
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true })
    if (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length !== 1) throw new Error('Expected one page')
    await writeFile(`public/threadcells-start-${lang}.pdf`, pdf)
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
}
