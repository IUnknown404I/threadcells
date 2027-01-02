---
slug: first-agent
source: docs/FIRST_AGENT.md
source_sha256: sha256:4bb01ace4af83dd82990d9c6175470b73f7dc41dd95b59117b1b03a0c30d8289
---
# Первый проект и агент

После [быстрого запуска](getting-started.md) оставьте ThreadCells работать и [подключите провайдера](providers.md). Попросите разработчика изменить учебный README, затем передайте изменения ревьюеру. Провайдер может взимать плату за запросы.

[Что изменилось](https://github.com/IUnknown404I/threadcells/releases/tag/v1.2.3-beta) · Первая задача · [PDF English](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-start-en.pdf) · [PDF Русский](https://github.com/IUnknown404I/threadcells/releases/download/v1.2.3-beta/threadcells-start-ru.pdf)

## Создайте учебный репозиторий

Откройте второй терминал на компьютере, где работает ThreadCells. Выполните только блок для своей системы и сохраните полный путь из последней строки. Имя и адрес автора используются только для учебного коммита.

**Windows (PowerShell)**

```powershell
& {
  $project = Join-Path $env:USERPROFILE ("threadcells-first-" + [guid]::NewGuid().ToString("N"))
  git init -q $project
  if ($LASTEXITCODE) { throw "git init failed" }
  $readme = Join-Path $project "README.md"
  Set-Content -LiteralPath $readme -Value "# First project" -Encoding Ascii -ErrorAction Stop
  git -C $project add README.md
  if ($LASTEXITCODE) { throw "git add failed" }
  git -C $project -c user.name=Demo -c user.email=demo@example.invalid commit -qm "First project"
  if ($LASTEXITCODE) { throw "git commit failed" }
  $project
}
```

**Linux (Bash)**

```bash
(
  set -e
  project=$(mktemp -d "$HOME/threadcells-first.XXXXXXXX")
  git init -q "$project"
  printf '# First project\n' > "$project/README.md"
  git -C "$project" add README.md
  git -C "$project" -c user.name=Demo -c user.email=demo@example.invalid commit -qm 'First project'
  printf '%s\n' "$project"
)
```

## Выберите роль и модель

Для правки выберите `developer`, для последующей проверки `reviewer`. Укажите модель, доступную вашей учётной записи. Для DeepSeek выберите модель из списка. У агентов DeepSeek нет доступа к командной оболочке, поэтому команды Git вы выполните сами.

При создании сессии с `supervisor` откройте раздел **Провайдеры для делегированных задач**. По умолчанию разработчик и ревьюер наследуют провайдера и модель координатора. Вы можете изменить их для каждой роли. Агенты запустятся, когда получат задание.

Регистрируйте только те репозитории, которым доверяете. Codex может загружать их настройки и запускать хуки. В Windows при `approval_policy = "never"` ThreadCells автоматически разрешает вызов только отдельных инструментов встроенного локального MCP-сервера в зависимости от роли агента.

## Зарегистрируйте проект и запустите сессию

Откройте `http://127.0.0.1:9889`. Если сервер удалённый, сначала установите [SSH-туннель](remote-access.md).

1. В разделе **Настройки → Проекты** нажмите **Добавить проект**. Укажите название и путь. Оставьте флажок создания каталога снятым. Нажмите **Добавить проект**, проверьте путь и подтвердите выбор.
2. На вкладке **Главная** нажмите **Создать сессию**. Выберите доступного провайдера и подходящий [профиль](profiles.md).
3. В поле **Проект** выберите учебный проект и проверьте путь. Один раз нажмите **Создать сессию**. Запустится терминал агента. Задачу вы отправите на следующем шаге.

## Отправьте задачу

В разделе **Агенты → Сессии** разверните новую сессию, если она ещё свёрнута. На карточке агента нажмите **Задача**, вставьте запрос ниже и нажмите **Отправить задачу**.

```text
Add a two-line Usage section to README.md. Change only that file.
Leave the change uncommitted. Do not push or deploy.
Report what you changed. I will run the Git checks myself.
```

Дождитесь ответа в терминале. Если агент не запускается, проверьте раздел **Настройки → Провайдеры** и [доступные ресурсы](resource-model.md). Если задача остаётся в очереди, откройте [руководство по устранению неполадок](troubleshooting.md).

## Проверьте результат

На карточке агента нажмите **История** и перейдите на одноимённую вкладку. Нажмите **Показать подробности**, чтобы прочитать задание и сохранённый результат, если он есть. До удаления сессии сопоставьте отчёт с изменениями в файлах.

В карточке агента рядом с подписью **Изолированное управляемое рабочее дерево** нажмите **Скопировать путь к рабочей папке**. В PowerShell вставьте путь по запросу. В Bash замените путь в примере до запуска команд. В исходном каталоге изменений может не быть.

**Windows (PowerShell)**

```powershell
& {
  $workspace = Read-Host "Workspace path"
  git -C $workspace status --short
  git -C $workspace diff --check
  git -C $workspace diff HEAD -- README.md
}
```

**Linux (Bash)**

```bash
workspace="/replace/with/the/agent/worktree"
git -C "$workspace" status --short
git -C "$workspace" diff --check
git -C "$workspace" diff HEAD -- README.md
```

Измениться должен только `README.md`. Прежде чем принимать правки, убедитесь, что проверяете нужное [рабочее дерево](projects-and-worktrees.md).

## Отправьте изменения второму агенту на проверку

1. В той же активной сессии нажмите **Добавить агента**. Выберите учебный проект, доступного провайдера и совместимый профиль. Нажмите **Добавить** и дождитесь готовности второго терминала.
2. На карточке второго агента откройте **Почту**. Сверьте ID терминала. Вставьте запрос ниже, а под ним текст проверенных изменений из вывода Git. У второго агента может быть другое рабочее дерево.
3. Удалите из текста личные данные и один раз нажмите **Отправить**. Статус **Доставлено** означает, что сообщение попало в терминал. Прочитайте ответ в этом терминале и сверьте его с изменениями.

```text
Review only the README.md diff pasted below. Check that it adds a two-line
Usage section. Report any issue in the terminal. Do not edit files,
run commands or delegate work.
```

Обычный ответ в терминале может не сохраниться как результат. Если есть завершённый результат с сохранённым текстом, откройте **Историю** агента или сессии. На вкладке **История** выберите **Показать подробности → Переслать результат**. Выберите другого запущенного агента этой сессии. В **Почте** проверьте получателя и отредактируйте черновик. После нажатия **Отправить** агент получит только текст черновика.

Сообщение придёт от вашего имени. Право записи останется у прежнего владельца, дочерняя задача не появится. Для делегирования с отслеживанием результата сравните [Assign и Handoff](workflows-and-results.md).
