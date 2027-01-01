export const locales = ['en', 'ru', 'zh-CN', 'es', 'pt-BR', 'de', 'ja'] as const
export const translatedLocales = locales.filter(locale => locale !== 'en')
export type Locale = (typeof locales)[number]

type LocaleCopy = {
  code: Locale
  short: string
  name: string
  htmlLang: string
  title: string
  description: string
  nav: readonly [string, string, string, string]
  docs: string
  github: string
  language: string
  footer: string
  back: string
  footerNav: string
  skip: string
  homeLabel: string
  primaryNav: string
  controlPlane: string
  creator: string
  downstream: string
  screenshot: {
    expanded: string
    close: string
    closeButton: string
    expand: string
    expandButton: string
    fit: string
  }
  docsUi: {
    copy: string
    copied: string
    manual: string
    browse: string
    publicGuide: string
    articles: string
    article: string
    articleFew?: string
    onThisPage: string
    previous: string
    next: string
    startHere: string
    quickSetupHint: string
    openQuickSetup: string
    repository: string
    search: string
    searchPlaceholder: string
    navLabel: string
    noMatches: string
    paginationLabel: string
    viewRepository: string
    linkTo: string
    indexTitle: string
    indexAccent: string
    indexDescription: string
    groups: Record<string, string>
  }
}

export const localeCopy: Record<Locale, LocaleCopy> = {
  en: {
    code: 'en', short: 'EN', name: 'English', htmlLang: 'en',
    title: 'ThreadCells · Coding agents for Windows and Linux',
    description: 'Run Codex, Claude Code and DeepSeek in one session. Review changes and send results between agents on a Linux PC or server, or try the Windows x64 preview.',
    nav: ['Product', 'How it works', 'Open source', 'Get started'], docs: 'Docs', github: 'GitHub', language: 'Language',
    footer: 'Run coding agents on your own PC or server', back: 'Back to top', footerNav: 'Footer navigation',
    skip: 'Skip to content',
    homeLabel: 'ThreadCells home', primaryNav: 'Primary navigation', controlPlane: 'CONTROL PLANE',
    creator: 'Created and maintained by Subaev Ruslan, with contributions from the ThreadCells community',
    downstream: 'Independent, unofficial downstream of AWS Labs CLI Agent Orchestrator. No AWS sponsorship or endorsement is implied.',
    screenshot: { expanded: 'Expanded screenshot:', close: 'Close expanded screenshot', closeButton: 'Close', expand: 'Click to expand:', expandButton: 'Click to expand', fit: 'Fit to window' },
    docsUi: {
      copy: 'Copy', copied: 'Copied', manual: 'Copy manually',
      browse: 'Browse docs', publicGuide: 'PUBLIC GUIDE', articles: 'articles', article: 'article', onThisPage: 'On this page', previous: 'Previous', next: 'Next', startHere: 'Start here',
      quickSetupHint: 'Install the Windows app or start ThreadCells on a Linux PC or server',
      openQuickSetup: 'Open Quick Setup', repository: 'GitHub repository', search: 'Search documentation', searchPlaceholder: 'Search articles…', navLabel: 'Documentation articles', noMatches: 'No matching articles.', paginationLabel: 'Previous and next articles', viewRepository: 'View the repository', linkTo: 'Link to', indexTitle: 'ThreadCells', indexAccent: 'guides',
      indexDescription: 'Connect a provider, run your first agent and check the result. Find instructions for remote access, backups and recovery.',
      groups: { 'Getting started': 'Getting started', 'Using ThreadCells': 'Using ThreadCells', Configuration: 'Configuration', Operations: 'Operations', Safety: 'Safety', About: 'About' },
    },
  },
  ru: {
    code: 'ru', short: 'RU', name: 'Русский', htmlLang: 'ru',
    title: 'ThreadCells · ИИ-агенты для разработки на Windows и Linux',
    description: 'Запускайте Codex, Claude Code и DeepSeek в одной сессии. Проверяйте изменения и передавайте результаты между агентами на ПК или сервере с Linux либо в предварительной версии для Windows x64.',
    nav: ['Продукт', 'Как это работает', 'Открытый код', 'Запуск'], docs: 'Документация', github: 'GitHub', language: 'Язык',
    footer: 'Агенты для разработки на вашем компьютере или сервере', back: 'Наверх', footerNav: 'Навигация в нижней части страницы',
    skip: 'Перейти к содержанию',
    homeLabel: 'Главная ThreadCells', primaryNav: 'Основная навигация', controlPlane: 'ПАНЕЛЬ УПРАВЛЕНИЯ',
    creator: 'Создано и поддерживается Субаевым Русланом при участии сообщества ThreadCells',
    downstream: 'Независимый неофициальный проект на основе AWS Labs CLI Agent Orchestrator. AWS не спонсирует и не участвует в нём.',
    screenshot: { expanded: 'Развёрнутый скриншот:', close: 'Закрыть развёрнутый скриншот', closeButton: 'Закрыть', expand: 'Открыть:', expandButton: 'Открыть', fit: 'Показать целиком' },
    docsUi: {
      copy: 'Копировать', copied: 'Скопировано', manual: 'Скопируйте вручную',
      browse: 'Разделы документации', publicGuide: 'ПУБЛИЧНОЕ РУКОВОДСТВО', articles: 'статей', article: 'статья', articleFew: 'статьи', onThisPage: 'На этой странице', previous: 'Назад', next: 'Далее', startHere: 'С чего начать',
      quickSetupHint: 'Установите приложение для Windows или запустите ThreadCells на ПК или сервере с Linux',
      openQuickSetup: 'Открыть быстрый запуск', repository: 'Репозиторий GitHub', search: 'Поиск по документации', searchPlaceholder: 'Найти статью…', navLabel: 'Статьи документации', noMatches: 'Ничего не найдено.', paginationLabel: 'Предыдущая и следующая статьи', viewRepository: 'Открыть репозиторий', linkTo: 'Ссылка на раздел', indexTitle: 'Руководство', indexAccent: 'по ThreadCells',
      indexDescription: 'Подключите провайдера, запустите первого агента и проверьте результат. Здесь же есть инструкции по удалённому доступу, резервному копированию и восстановлению.',
      groups: { 'Getting started': 'Начало работы', 'Using ThreadCells': 'Работа с ThreadCells', Configuration: 'Настройка', Operations: 'Эксплуатация', Safety: 'Безопасность', About: 'О проекте' },
    },
  },
  'zh-CN': {
    code: 'zh-CN', short: 'ZH', name: '简体中文', htmlLang: 'zh-CN',
    title: 'ThreadCells · 适用于 Windows 和 Linux 的编程智能体',
    description: '在同一会话中使用 Codex、Claude Code 和 DeepSeek，查看改动并转发结果。可在 Linux 电脑或服务器上运行，也可试用 Windows x64 预览版。',
    nav: ['产品', '工作原理', '开源', '开始使用'], docs: '文档', github: 'GitHub', language: '语言',
    footer: '在自己的电脑或服务器上运行编程智能体', back: '返回顶部', footerNav: '页脚导航',
    skip: '跳到正文',
    homeLabel: 'ThreadCells 首页', primaryNav: '主导航', controlPlane: '控制平面',
    creator: '由 Subaev Ruslan 创建并维护，ThreadCells 社区共同贡献',
    downstream: '基于 AWS Labs CLI Agent Orchestrator 的独立非官方下游项目。并非由 AWS 赞助或认可。',
    screenshot: { expanded: '展开的屏幕截图：', close: '关闭展开的屏幕截图', closeButton: '关闭', expand: '点击展开：', expandButton: '点击展开', fit: '适应窗口' },
    docsUi: {
      copy: '复制', copied: '已复制', manual: '请手动复制',
      browse: '浏览文档', publicGuide: '公开指南', articles: '篇文章', article: '篇文章', onThisPage: '本页内容', previous: '上一篇', next: '下一篇', startHere: '从这里开始',
      quickSetupHint: '安装 Windows 应用，或在 Linux 电脑或服务器上运行 ThreadCells',
      openQuickSetup: '打开快速启动指南', repository: 'GitHub 仓库', search: '搜索文档', searchPlaceholder: '搜索文章…', navLabel: '文档文章', noMatches: '没有匹配的文章。', paginationLabel: '上一篇和下一篇', viewRepository: '查看仓库', linkTo: '链接到', indexTitle: 'ThreadCells', indexAccent: '使用指南',
      indexDescription: '连接提供商，启动第一个智能体并检查结果。还可以查阅远程访问、备份和恢复指南。',
      groups: { 'Getting started': '入门', 'Using ThreadCells': '使用 ThreadCells', Configuration: '配置', Operations: '运维', Safety: '安全', About: '关于' },
    },
  },
  es: {
    code: 'es', short: 'ES', name: 'Español', htmlLang: 'es',
    title: 'ThreadCells · Agentes de programación para Windows y Linux',
    description: 'Usa Codex, Claude Code y DeepSeek en una sesión. Revisa cambios en un PC o servidor Linux o prueba la versión preliminar para Windows x64.',
    nav: ['Producto', 'Cómo funciona', 'Código abierto', 'Empezar'], docs: 'Docs', github: 'GitHub', language: 'Idioma',
    footer: 'Agentes de programación en tu PC o servidor', back: 'Volver arriba', footerNav: 'Navegación del pie',
    skip: 'Saltar al contenido',
    homeLabel: 'Inicio de ThreadCells', primaryNav: 'Navegación principal', controlPlane: 'PLANO DE CONTROL',
    creator: 'Creado y mantenido por Subaev Ruslan, con contribuciones de la comunidad de ThreadCells',
    downstream: 'Proyecto derivado, independiente y no oficial de AWS Labs CLI Agent Orchestrator. AWS no lo patrocina ni lo respalda.',
    screenshot: { expanded: 'Captura ampliada:', close: 'Cerrar la captura ampliada', closeButton: 'Cerrar', expand: 'Ampliar:', expandButton: 'Ampliar', fit: 'Ajustar a la ventana' },
    docsUi: {
      copy: 'Copiar', copied: 'Copiado', manual: 'Copia manualmente',
      browse: 'Explorar la documentación', publicGuide: 'GUÍA PÚBLICA', articles: 'artículos', article: 'artículo', onThisPage: 'En esta página', previous: 'Anterior', next: 'Siguiente', startHere: 'Empieza aquí',
      quickSetupHint: 'Instala la aplicación para Windows o inicia ThreadCells en un PC o servidor Linux',
      openQuickSetup: 'Abrir la guía de inicio rápido', repository: 'Repositorio de GitHub', search: 'Buscar en la documentación', searchPlaceholder: 'Buscar artículos…', navLabel: 'Artículos de documentación', noMatches: 'No hay artículos coincidentes.', paginationLabel: 'Artículos anterior y siguiente', viewRepository: 'Ver el repositorio', linkTo: 'Enlace a', indexTitle: 'Guía de', indexAccent: 'ThreadCells',
      indexDescription: 'Conecta un proveedor, inicia tu primer agente y revisa el resultado. También encontrarás instrucciones de acceso remoto, copias de seguridad y recuperación.',
      groups: { 'Getting started': 'Primeros pasos', 'Using ThreadCells': 'Uso de ThreadCells', Configuration: 'Configuración', Operations: 'Operaciones', Safety: 'Seguridad', About: 'Acerca de' },
    },
  },
  'pt-BR': {
    code: 'pt-BR', short: 'PT-BR', name: 'Português (Brasil)', htmlLang: 'pt-BR',
    title: 'ThreadCells · Agentes de programação para Windows e Linux',
    description: 'Use Codex, Claude Code e DeepSeek na mesma sessão. Revise mudanças em um PC ou servidor Linux ou experimente a prévia para Windows x64.',
    nav: ['Produto', 'Como funciona', 'Código aberto', 'Começar'], docs: 'Docs', github: 'GitHub', language: 'Idioma',
    footer: 'Agentes de programação no seu PC ou servidor', back: 'Voltar ao topo', footerNav: 'Navegação do rodapé',
    skip: 'Ir para o conteúdo',
    homeLabel: 'Início do ThreadCells', primaryNav: 'Navegação principal', controlPlane: 'PLANO DE CONTROLE',
    creator: 'Criado e mantido por Subaev Ruslan, com contribuições da comunidade ThreadCells',
    downstream: 'Projeto derivado, independente e não oficial do AWS Labs CLI Agent Orchestrator. Não é patrocinado nem endossado pela AWS.',
    screenshot: { expanded: 'Captura ampliada:', close: 'Fechar a captura ampliada', closeButton: 'Fechar', expand: 'Ampliar:', expandButton: 'Ampliar', fit: 'Ajustar à janela' },
    docsUi: {
      copy: 'Copiar', copied: 'Copiado', manual: 'Copie manualmente',
      browse: 'Explorar a documentação', publicGuide: 'GUIA PÚBLICO', articles: 'artigos', article: 'artigo', onThisPage: 'Nesta página', previous: 'Anterior', next: 'Próximo', startHere: 'Comece aqui',
      quickSetupHint: 'Instale o aplicativo para Windows ou inicie o ThreadCells em um PC ou servidor Linux',
      openQuickSetup: 'Abrir o guia de início rápido', repository: 'Repositório no GitHub', search: 'Pesquisar na documentação', searchPlaceholder: 'Pesquisar artigos…', navLabel: 'Artigos da documentação', noMatches: 'Nenhum artigo correspondente.', paginationLabel: 'Artigos anterior e próximo', viewRepository: 'Ver o repositório', linkTo: 'Link para', indexTitle: 'Guia do', indexAccent: 'ThreadCells',
      indexDescription: 'Conecte um provedor, inicie seu primeiro agente e confira o resultado. Consulte também as instruções para acesso remoto, backup e recuperação.',
      groups: { 'Getting started': 'Primeiros passos', 'Using ThreadCells': 'Uso do ThreadCells', Configuration: 'Configuração', Operations: 'Operações', Safety: 'Segurança', About: 'Sobre' },
    },
  },
  de: {
    code: 'de', short: 'DE', name: 'Deutsch', htmlLang: 'de',
    title: 'ThreadCells · KI-Agenten für Windows und Linux',
    description: 'Nutze Codex, Claude Code und DeepSeek in einer Sitzung. Prüfe Änderungen auf einem Linux-PC oder Server oder teste die Vorschau für Windows x64.',
    nav: ['Produkt', 'Funktionsweise', 'Open Source', 'Einstieg'], docs: 'Doku', github: 'GitHub', language: 'Sprache',
    footer: 'Coding-Agenten auf deinem eigenen PC oder Server', back: 'Nach oben', footerNav: 'Fußnavigation',
    skip: 'Zum Inhalt springen',
    homeLabel: 'ThreadCells-Startseite', primaryNav: 'Hauptnavigation', controlPlane: 'STEUERUNGSEBENE',
    creator: 'Erstellt und gepflegt von Subaev Ruslan, mit Beiträgen der ThreadCells-Community',
    downstream: 'Unabhängiges, inoffizielles Derivat des AWS Labs CLI Agent Orchestrator. Keine Förderung oder Unterstützung durch AWS.',
    screenshot: { expanded: 'Vergrößerter Screenshot:', close: 'Vergrößerten Screenshot schließen', closeButton: 'Schließen', expand: 'Vergrößern:', expandButton: 'Vergrößern', fit: 'Ganzes Bild anzeigen' },
    docsUi: {
      copy: 'Kopieren', copied: 'Kopiert', manual: 'Manuell kopieren',
      browse: 'Dokumentation durchsuchen', publicGuide: 'ÖFFENTLICHER LEITFADEN', articles: 'Artikel', article: 'Artikel', onThisPage: 'Auf dieser Seite', previous: 'Zurück', next: 'Weiter', startHere: 'Hier beginnen',
      quickSetupHint: 'Installiere die Windows-App oder starte ThreadCells auf einem Linux-PC oder Server',
      openQuickSetup: 'Schnellstart öffnen', repository: 'GitHub-Repository', search: 'Dokumentation durchsuchen', searchPlaceholder: 'Artikel suchen…', navLabel: 'Dokumentationsartikel', noMatches: 'Keine passenden Artikel.', paginationLabel: 'Vorheriger und nächster Artikel', viewRepository: 'Repository anzeigen', linkTo: 'Link zu', indexTitle: 'ThreadCells', indexAccent: 'Handbuch',
      indexDescription: 'Verbinde einen Anbieter, starte deinen ersten Agenten und prüfe das Ergebnis. Hier findest du außerdem Anleitungen zu Fernzugriff, Sicherungen und Wiederherstellung.',
      groups: { 'Getting started': 'Erste Schritte', 'Using ThreadCells': 'ThreadCells verwenden', Configuration: 'Konfiguration', Operations: 'Betrieb', Safety: 'Sicherheit', About: 'Über das Projekt' },
    },
  },
  ja: {
    code: 'ja', short: 'JA', name: '日本語', htmlLang: 'ja',
    title: 'ThreadCells · Windows と Linux 向けの開発用 AI エージェント',
    description: 'Codex、Claude Code、DeepSeek を同じセッションで使い、変更点を確認できます。Linux の PC やサーバーで実行するか、Windows x64 向けプレビュー版をお試しください。',
    nav: ['製品', '仕組み', 'オープンソース', 'はじめに'], docs: 'ドキュメント', github: 'GitHub', language: '言語',
    footer: '自分の PC やサーバーでコーディングエージェントを実行', back: 'ページ上部へ', footerNav: 'フッターナビゲーション',
    skip: '本文に移動',
    homeLabel: 'ThreadCells ホーム', primaryNav: 'メインナビゲーション', controlPlane: 'コントロールプレーン',
    creator: 'Subaev Ruslan が作成・保守し、ThreadCells コミュニティが貢献しています',
    downstream: 'AWS Labs CLI Agent Orchestrator を基にした独立・非公式の派生プロジェクトです。AWS による支援や推奨はありません。',
    screenshot: { expanded: '拡大したスクリーンショット：', close: '拡大表示を閉じる', closeButton: '閉じる', expand: '拡大表示：', expandButton: '拡大表示', fit: '全体を表示' },
    docsUi: {
      copy: 'コピー', copied: 'コピーしました', manual: '手動でコピーしてください',
      browse: 'ドキュメントを見る', publicGuide: '公開ガイド', articles: '記事', article: '記事', onThisPage: 'このページの内容', previous: '前へ', next: '次へ', startHere: 'ここから始める',
      quickSetupHint: 'Windows アプリをインストールするか、Linux の PC やサーバーで ThreadCells を起動します',
      openQuickSetup: 'クイックスタートを開く', repository: 'GitHub リポジトリ', search: 'ドキュメントを検索', searchPlaceholder: '記事を検索…', navLabel: 'ドキュメント記事', noMatches: '一致する記事はありません。', paginationLabel: '前後の記事', viewRepository: 'リポジトリを見る', linkTo: 'リンク先', indexTitle: 'ThreadCells', indexAccent: 'ガイド',
      indexDescription: 'プロバイダーに接続して最初のエージェントを起動し、結果を確認します。リモート接続、バックアップ、復元の手順も参照できます。',
      groups: { 'Getting started': 'はじめに', 'Using ThreadCells': 'ThreadCells の使用', Configuration: '設定', Operations: '運用', Safety: '安全性', About: 'プロジェクトについて' },
    },
  },
}

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value)
}

export function localePrefix(locale: Locale) {
  return locale === 'en' ? '' : `/${locale}`
}

export function localizedPath(locale: Locale, path = '/') {
  const normalized = path === '/' ? '' : path.startsWith('/') ? path : `/${path}`
  return `${localePrefix(locale)}${normalized}` || '/'
}

export function landingPath(locale: Locale, anchor = '') {
  const root = localizedPath(locale).replace(/\/$/, '')
  return `${root}/${anchor}` || '/'
}

export function docsPath(locale: Locale, slug?: string) {
  return localizedPath(locale, `/docs${slug ? `/${slug}` : ''}`)
}

export function localeAlternates(path = '/') {
  return Object.fromEntries(locales.map(locale => [localeCopy[locale].htmlLang, localizedPath(locale, path)]))
}
