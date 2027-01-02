[English](../../README.md) · **Русский** · [简体中文](../zh-CN/README.md) · [Español](../es/README.md) · [Português (Brasil)](../pt-BR/README.md) · [Deutsch](../de/README.md) · [日本語](../ja/README.md)

# ThreadCells

![ThreadCells](../assets/threadcells-logo-horizontal.png)

**Координируйте работу агентов в одном окне**

Запускайте агентов на ПК с Windows (предварительная версия x64), рабочем компьютере с Linux или Linux-сервере. В сессии проекта собраны терминалы, поручения и результаты проверок. Если агент ждёт вашего решения, откройте его карточку, прочитайте вопрос и ответьте.

**[Сайт](https://iunknown404i.github.io/threadcells/ru/)** ·
**[Документация](https://iunknown404i.github.io/threadcells/ru/docs/)** ·
**[GitHub](https://github.com/IUnknown404I/threadcells)** ·
**[Быстрый запуск](getting-started.md)**

**v1.2.2-beta** · **[Скачать для Windows 11 x64](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/ThreadCells-1.2.2-beta-windows-x64-preview-setup.exe)** · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/ThreadCells-1.2.2-beta-windows-x64-preview-setup.exe.sha256) · [Архив для Linux](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-1.2.2b0-local.tar.gz) · [SHA-256](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-1.2.2b0-local.tar.gz.sha256)

[Что изменилось](https://github.com/IUnknown404I/threadcells/releases/tag/v1.2.2-beta) · Первая задача · [PDF English](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-en.pdf) · [PDF Русский](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.2-beta/threadcells-start-ru.pdf)

Предварительная версия без цифровой подписи. Перед запуском проверьте контрольную сумму. Для агентов и скриптов установки · [downloads.json](../../downloads.json)

![Сессии и задачи, ждущие решения](../../launch-media/output/screenshots/threadcells-home.png)

Ролики записаны в интерфейсе ThreadCells на тестовых данных. [Переслать результат проверки из истории](../../launch-media/output/demo/threadcells-demo.mp4) · [Написать агенту с телефона](../../launch-media/output/demo/threadcells-inbox.mp4)

## Запуск консоли

**[Установка ThreadCells в Windows](installation.md)**

Установите Git for Windows. Скачайте установщик и файл контрольной суммы в одну папку. Сравните SHA-256 из `Get-FileHash` с первым значением в файле `.sha256`. При несовпадении остановитесь.

После проверки запустите установщик под своей учётной записью Windows. Выберите язык и пустую папку на локальном диске. Откройте ThreadCells через меню «Пуск». В комплект входят Python и ConPTY. Для запуска консоли не нужны WSL, Docker и Node.js.

![Установка ThreadCells в Windows](../assets/windows-installer.png)

Откройте ThreadCells из меню «Пуск». Повторный запуск вернёт вас в то же окно. Приложение использует WebView2 и терминал Windows. Сверните окно в трей, чтобы агенты продолжили работу. В меню значка можно перезапустить сервер или выйти из приложения. В разделе «Настройки → О программе» видна текущая версия. Когда выйдет обновление, там появится ссылка на GitHub. Вы сами решаете, когда его установить.

В корне репозитория агент может выполнить `python scripts/download_release.py windows` или `python3 scripts/download_release.py linux`. Скрипт проверит SHA-256, сохранит файл и выведет путь в формате JSON. Установщик автоматически не запускается.

**Settings → [Провайдеры](providers.md)**. Для работы по подписке войдите через официальный CLI, если это разрешает ваш тариф. Без CLI выберите Model API. Укажите облачный сервис, ID модели и ключ отдельно оплачиваемого API либо подключите Ollama, LM Studio или свой локальный сервер Chat Completions с поддержкой инструментов. Укажите базовый адрес, например `http://127.0.0.1:11434/v1`. Проверка отправит короткий запрос без файлов проекта. При запуске выберите сохранённую модель для каждой роли.

Для автоматического распределения задач создайте сессию с координатором. В разделе **Провайдеры для делегированных задач** оставьте его провайдера и модель или выберите другие для разработки и ревью.

![Подключение провайдеров](../assets/provider-connections.png)

**Linux · Ubuntu / Debian**

На Ubuntu или Debian установите Git, Python 3.11+, uv, Node.js 24 с npm и tmux. Откройте каталог, в котором хотите разместить проект, и выполните команды от обычного пользователя.

```bash
git clone --branch v1.2.2-beta https://github.com/IUnknown404I/threadcells.git &&
cd threadcells &&
python3 scripts/quickstart.py --check &&
python3 scripts/quickstart.py
```

Оставьте терминал открытым и перейдите на `http://127.0.0.1:9889`. Если сервер удалённый, сначала настройте SSH-туннель по инструкции [Быстрый запуск](getting-started.md). Затем [дайте задание агенту и отправьте изменения на проверку второму](first-agent.md).

<details>
<summary>Переслать результат проверки из истории · Написать агенту с телефона</summary>

![Переслать результат проверки из истории](../../launch-media/output/demo/threadcells-history.gif)

![Написать агенту с телефона](../../launch-media/output/demo/threadcells-inbox.gif)

</details>

## Как работать с командой агентов

- Поручите задачу координатору. Он может распределить работу между исполнителями и отправить изменения на проверку ревьюеру.
- Следите за работой в терминале tmux. В **Почте** проверьте, доставлено ли сообщение. В **Истории** найдите сохранённый результат по заданию или ID терминала.
- Задайте отдельные лимиты для запусков провайдера, рабочих контекстов и ресурсоёмких задач. Перед очисткой проверьте список файлов на удаление.
- Получайте уведомления в Telegram, когда основная задача завершится, прервётся с ошибкой или потребует вашего решения.

| Задачи и результаты проверки | Предпросмотр очистки |
| --- | --- |
| ![Координатор, разработчик и ревьюер проверяют тестовую форму оплаты](../../launch-media/output/screenshots/threadcells-session-workflow.png) | ![Настройки очистки и защита файлов на тестовых данных](../../launch-media/output/screenshots/threadcells-housekeeping.png) |

[Настройки Telegram до подключения бота и выбора получателя](../../launch-media/output/screenshots/threadcells-telegram.png)

Начните с разделов [Что такое ThreadCells?](overview.md), [Быстрый запуск](getting-started.md) и [Ваш первый проект и агент](first-agent.md). Полное публичное руководство охватывает [установку](installation.md), [основные понятия](concepts.md), [уведомления Telegram](telegram-notifications.md), [удалённый доступ](remote-access.md), [безопасность](../../SECURITY.md) и [эксплуатацию](operations.md). В разделе **Справка** (`/docs`) доступны инструкции для установленной версии.

[Исходный код публичного сайта](../../website/README.md) собирается в статические файлы для GitHub Pages или другого статического хостинга. Настройки провайдеров и профилей находятся в `/settings/providers` и `/settings/profiles`, а запланировать очистку можно в `/settings/housekeeping`.

В [стартовом примере](../../examples/threadcells-starter/README.md) координатор, исполнитель и ревьюер вместе работают над документацией. Для задания не нужны пароли, публикация файлов или изменение служб.

```mermaid
flowchart LR
  B[Browser] --> T[ThreadCells server]
  T --> M[ConPTY on Windows or tmux on Linux]
  M --> A[CLI and API agents]
  A --> W[Managed worktrees]
  T --> S[SQLite state]
  T --> R[Provider / Work / Heavy admission]
  A --> D[Durable results and owner gates]
```

## Безопасность и статус предварительной версии

Оставьте консоль доступной только на локальном адресе. Агенты могут запускать команды с правами вашей учётной записи. Рабочее дерево Git не изолирует их от системы. Изучите [ограничения](limitations.md) перед запуском.

В пакете `ghcr.io/iunknown404i/threadcells-release-bundle` хранятся архивы выпуска и результаты их проверки. Запустить его как контейнер Docker нельзя. Подробнее в разделе [Выпуск версии](release-process.md).

## Частые вопросы

**Откроется ли доступ извне при установке?** Нет. При первом запуске скрипт скачивает зависимости, собирает и проверяет выбранную версию. Сервер принимает подключения только с этого компьютера.

**Как проверить окружение?** В Windows откройте **Настройки → Провайдеры** и проверьте нужное подключение. В Linux после быстрого запуска выполните `.threadcells/venv/bin/threadcells doctor` в каталоге проекта для проверки Python и локальных команд.

**Как подключиться с другого компьютера?** Используйте SSH-туннель. Для постоянного доступа администратор сервера может настроить HTTPS и проверку доступа через Caddy и Authelia. Не открывайте порт ThreadCells в интернет. См. раздел [Удалённый доступ](remote-access.md).

**Можно установить консоль как приложение?** Да, в браузере с поддержкой PWA. Для работы нужно подключение к серверу. В кэше остаются только статические ресурсы приложения.

**Что проверить перед распространением?** Рассматривайте manifest и контрольные суммы кандидата, SBOM, проверку зависимостей, происхождение бренда, политику безопасности и релизные свидетельства как материалы для проверки, а не как разрешение на публикацию.

## Issues и участие в разработке

В [GitHub Discussions](https://github.com/IUnknown404I/threadcells/discussions) можно задать вопрос, обсудить идею или поделиться настройкой. В [GitHub Issues](https://github.com/IUnknown404I/threadcells/issues) собраны подтверждённые задачи для публичного обсуждения. Перед началом работы прочитайте [руководство для участников](contributing.md) и [правила отбора задач](issues.md). Об уязвимостях сообщайте конфиденциально по инструкции в [SECURITY.md](../../SECURITY.md).

## Сопровождение

Проект создал и сопровождает [Subaev Ruslan](https://github.com/IUnknown404I) при участии сообщества ThreadCells.

## Происхождение

ThreadCells развивается независимо на основе AWS Labs CLI Agent Orchestrator. AWS не спонсирует и не участвует в нём. Исходный проект распространяется по лицензии Apache License 2.0. См. [NOTICE](../../NOTICE), [происхождение проекта](provenance.md) и [отличия от исходного проекта](../CHANGES_FROM_UPSTREAM.md).
