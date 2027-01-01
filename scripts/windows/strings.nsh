; Column order follows the installer language menu. Require every translation.
!macro Localized key en ru de es ptBR ja zhCN
  LangString ${key} ${LANG_ENGLISH} "${en}"
  LangString ${key} ${LANG_RUSSIAN} "${ru}"
  LangString ${key} ${LANG_GERMAN} "${de}"
  LangString ${key} ${LANG_SPANISH} "${es}"
  LangString ${key} ${LANG_PORTUGUESEBR} "${ptBR}"
  LangString ${key} ${LANG_JAPANESE} "${ja}"
  LangString ${key} ${LANG_SIMPCHINESE} "${zhCN}"
!macroend

!insertmacro Localized WelcomeTitle \
  "ThreadCells for Windows" \
  "ThreadCells для Windows" \
  "ThreadCells für Windows" \
  "ThreadCells para Windows" \
  "ThreadCells para Windows" \
  "Windows 版 ThreadCells" \
  "Windows 版 ThreadCells"

!insertmacro Localized WelcomeText \
  "ThreadCells runs on your PC. The app uses Microsoft Edge WebView2 and includes Python and a terminal.$\r$\n$\r$\nAdd Git for Windows to PATH. Connect your agents in Settings after installation.$\r$\n$\r$\nOn the next screen, choose a folder or keep the suggested location. Setup installs for your Windows account only.$\r$\n$\r$\nUpdating stops ThreadCells terminals. Finish any active tasks first." \
  "ThreadCells работает на вашем ПК и использует Microsoft Edge WebView2. В комплект входят Python и терминал.$\r$\n$\r$\nДобавьте Git for Windows в PATH. После установки подключите агентов в настройках.$\r$\n$\r$\nНа следующем шаге выберите папку или оставьте предложенную. Установка действует только для вашей учётной записи.$\r$\n$\r$\nОбновление остановит терминалы ThreadCells. Сначала завершите активные задачи." \
  "ThreadCells läuft lokal mit Microsoft Edge WebView2. Python und ein Terminal sind enthalten.$\r$\n$\r$\nFügen Sie Git für Windows zu PATH hinzu. Verbinden Sie die Agenten nach der Installation in den Einstellungen.$\r$\n$\r$\nWählen Sie im nächsten Schritt einen Ordner. Die Installation gilt nur für Ihr Windows-Konto.$\r$\n$\r$\nEin Update beendet alle ThreadCells-Terminals. Schließen Sie laufende Aufgaben vorher ab." \
  "ThreadCells se ejecuta en tu equipo con Microsoft Edge WebView2. Incluye Python y una terminal.$\r$\n$\r$\nAñade Git para Windows a PATH. Tras la instalación, conecta tus agentes en Configuración.$\r$\n$\r$\nElige una carpeta en el siguiente paso. La instalación es solo para tu cuenta de Windows.$\r$\n$\r$\nLa actualización detiene las terminales de ThreadCells. Termina tus tareas antes de continuar." \
  "O ThreadCells usa o Microsoft Edge WebView2 neste computador. Inclui Python e um terminal.$\r$\n$\r$\nAdicione o Git para Windows ao PATH. Após a instalação, conecte seus agentes nas configurações.$\r$\n$\r$\nEscolha uma pasta na próxima etapa. A instalação vale só para sua conta do Windows.$\r$\n$\r$\nA atualização encerra os terminais do ThreadCells. Conclua suas tarefas antes de continuar." \
  "ThreadCells はこの PC で Microsoft Edge WebView2 を使って動作します。Python とターミナルが付属します。$\r$\n$\r$\nGit for Windows を PATH に追加してください。インストール後に設定からエージェントを接続できます。$\r$\n$\r$\n次の画面でフォルダーを選択します。現在の Windows ユーザー専用のインストールです。$\r$\n$\r$\n更新すると ThreadCells のターミナルが終了します。先に作業を完了してください。" \
  "ThreadCells 在本机使用 Microsoft Edge WebView2 运行，内含 Python 和终端。$\r$\n$\r$\n请将 Git for Windows 添加到 PATH。安装后，在设置中连接代理。$\r$\n$\r$\n请在下一步选择文件夹或保留默认位置。本次安装仅适用于当前 Windows 账户。$\r$\n$\r$\n更新会关闭 ThreadCells 终端，请先完成正在进行的任务。"

!insertmacro Localized FolderText \
  "Choose an empty folder on a local drive. To update, use the existing installation folder. Keep projects elsewhere. Updates replace the app subfolder." \
  "Выберите пустую папку на локальном диске. Для обновления укажите прежнюю папку установки. Храните проекты отдельно. При обновлении подпапка app заменяется целиком." \
  "Wählen Sie einen leeren lokalen Ordner. Verwenden Sie für Updates den bisherigen Installationsordner. Speichern Sie Projekte separat. Updates ersetzen den Unterordner app." \
  "Elige una carpeta local vacía. Para actualizar, usa la carpeta de instalación actual. Guarda los proyectos fuera de ella. La actualización reemplaza la subcarpeta app." \
  "Escolha uma pasta local vazia. Para atualizar, use a pasta atual de instalação. Guarde os projetos em outro local. A atualização substitui a subpasta app." \
  "ローカルドライブの空のフォルダーを選択してください。更新時は現在のインストール先を指定します。更新で app サブフォルダーが置き換わるため、プロジェクトは別の場所に保存してください。" \
  "请选择本地磁盘上的空文件夹。更新时请使用原安装文件夹。更新会替换 app 子文件夹，请将项目保存在其他位置。"

!insertmacro Localized FinishTitle \
  "ThreadCells is installed" \
  "ThreadCells установлен" \
  "ThreadCells ist installiert" \
  "Se instaló ThreadCells" \
  "ThreadCells instalado" \
  "インストールが完了しました" \
  "ThreadCells 已安装"

!insertmacro Localized FinishInfo \
  "Open ThreadCells from Start or the desktop.$\r$\n$\r$\nYou can keep agents running by minimizing to the system tray. To stop the server and agents, right-click the tray icon and exit ThreadCells." \
  "Запустите ThreadCells из меню «Пуск» или с рабочего стола.$\r$\n$\r$\nЧтобы агенты продолжили работу, сверните окно в трей. Чтобы остановить сервер и агентов, нажмите правой кнопкой на значок в трее и выйдите из ThreadCells." \
  "Öffnen Sie ThreadCells über das Startmenü oder den Desktop.$\r$\n$\r$\nBeim Minimieren in den Infobereich laufen die Agenten weiter. Um Server und Agenten zu stoppen, klicken Sie mit der rechten Maustaste auf das Symbol im Infobereich und beenden Sie ThreadCells." \
  "Abre ThreadCells desde Inicio o el escritorio.$\r$\n$\r$\nMinimiza la ventana al área de notificación para que los agentes sigan activos. Para detener el servidor y los agentes, haz clic derecho en el icono de esa área y sal de ThreadCells." \
  "Abra o ThreadCells pelo menu Iniciar ou pela área de trabalho.$\r$\n$\r$\nMinimize para a área de notificação para manter os agentes ativos. Para parar o servidor e os agentes, clique com o botão direito no ícone dessa área e saia do ThreadCells." \
  "スタートメニューまたはデスクトップから ThreadCells を開けます。$\r$\n$\r$\n通知領域に最小化すると、エージェントは動作を続けます。サーバーとエージェントを停止するには、通知領域のアイコンを右クリックして ThreadCells を終了します。" \
  "从开始菜单或桌面打开 ThreadCells。$\r$\n$\r$\n最小化到系统托盘后，代理会继续运行。要停止服务器和代理，请右键单击托盘图标并退出 ThreadCells。"

!insertmacro Localized PortableInfo \
  "This copy stores its data in ThreadCellsData in the installation folder. Run app\ThreadCells.exe --stop to stop the server and agents." \
  "Данные этой копии хранятся в ThreadCellsData в папке установки. Чтобы остановить сервер и агентов, выполните app\ThreadCells.exe --stop." \
  "Die Daten dieser Kopie liegen im Installationsordner unter ThreadCellsData. Mit app\ThreadCells.exe --stop beenden Sie Server und Agenten." \
  "Esta copia guarda sus datos en ThreadCellsData, dentro de la carpeta de instalación. Ejecuta app\ThreadCells.exe --stop para detener el servidor y los agentes." \
  "Esta cópia salva dados em ThreadCellsData na pasta de instalação. Execute app\ThreadCells.exe --stop para encerrar o servidor e os agentes." \
  "データはインストール先の ThreadCellsData に保存されます。サーバーとエージェントを停止するには app\ThreadCells.exe --stop を実行してください。" \
  "此副本的数据保存在安装目录下的 ThreadCellsData 中。运行 app\ThreadCells.exe --stop 可停止服务器和代理。"

!insertmacro Localized OpenApp \
  "Open ThreadCells" \
  "Открыть ThreadCells" \
  "ThreadCells öffnen" \
  "Abrir ThreadCells" \
  "Abrir ThreadCells" \
  "ThreadCells を開く" \
  "打开 ThreadCells"

!insertmacro Localized RemoveTitle \
  "Uninstall ThreadCells" \
  "Удаление ThreadCells" \
  "ThreadCells deinstallieren" \
  "Desinstalar ThreadCells" \
  "Desinstalar ThreadCells" \
  "ThreadCells のアンインストール" \
  "卸载 ThreadCells"

!insertmacro Localized RemoveText \
  "Uninstall ThreadCells and stop its local server and terminals? Finish active tasks first. Your data stays on this PC by default." \
  "Удалить ThreadCells и остановить локальный сервер и терминалы? Сначала завершите задачи. По умолчанию данные останутся на ПК." \
  "ThreadCells entfernen und Server und Terminals beenden? Schließen Sie laufende Aufgaben ab. Ihre Daten bleiben standardmäßig auf diesem PC." \
  "¿Desinstalar ThreadCells y detener el servidor y las terminales? Termina las tareas activas. Tus datos se conservan de forma predeterminada." \
  "Desinstalar o ThreadCells e parar o servidor e os terminais? Conclua as tarefas ativas. Por padrão, seus dados serão mantidos." \
  "ThreadCells を削除し、サーバーと端末を停止しますか？先に作業を終了してください。通常はデータが残ります。" \
  "卸载 ThreadCells 并停止本地服务器和终端？请先完成任务。默认保留本机数据。"

!insertmacro Localized EraseChoice \
  "Also delete settings, history and local app data" \
  "Удалить также настройки, историю и данные приложения" \
  "Auch Einstellungen, Verlauf und lokale App-Daten löschen" \
  "Eliminar también ajustes, historial y datos locales" \
  "Excluir também configurações, histórico e dados locais" \
  "設定、履歴、アプリのデータも削除する" \
  "同时删除设置、历史记录和本地应用数据"

!insertmacro Localized EraseInfo \
  "This deletes everything in the folder below, including unsaved work in managed worktrees. External projects and separate backups are kept." \
  "Будут удалены все файлы в папке ниже, включая изменения в рабочих деревьях агентов. Проекты и резервные копии вне папки сохранятся." \
  "Alle Dateien im Ordner unten werden gelöscht, auch Änderungen in verwalteten Arbeitsbäumen. Externe Projekte und separate Sicherungen bleiben erhalten." \
  "Se borrará toda la carpeta indicada, incluidos los cambios en árboles de trabajo gestionados. Se conservan los proyectos y las copias externas." \
  "Toda a pasta abaixo será apagada, inclusive alterações em árvores de trabalho gerenciadas. Projetos e cópias externas serão mantidos." \
  "下記のフォルダー内のすべてのデータと管理対象の作業ツリーの変更が消えます。外部のプロジェクトとバックアップは残ります。" \
  "删除下列文件夹中的所有文件，包括托管工作树中的更改。保留外部项目和备份。"

!insertmacro Localized EraseConfirm \
  "Permanently delete this folder and all its contents?" \
  "Безвозвратно удалить эту папку со всем содержимым?" \
  "Diesen Ordner samt Inhalt endgültig löschen?" \
  "¿Eliminar definitivamente esta carpeta y su contenido?" \
  "Excluir permanentemente esta pasta e seu conteúdo?" \
  "このフォルダーと内容を完全に削除しますか？" \
  "永久删除此文件夹及全部内容？"

!insertmacro Localized EraseFailed \
  "Could not safely remove all data. Close ThreadCells, check for links or locked files and try again. The app is still installed." \
  "Не удалось безопасно удалить все данные. Закройте ThreadCells, проверьте ссылки и занятые файлы и повторите попытку. Приложение остаётся установленным." \
  "Daten konnten nicht sicher gelöscht werden. Schließen Sie ThreadCells und prüfen Sie Links und gesperrte Dateien. Die App bleibt installiert." \
  "No se pudieron borrar los datos de forma segura. Cierra ThreadCells y revisa enlaces y archivos bloqueados. La aplicación sigue instalada." \
  "Não foi possível apagar os dados com segurança. Feche o ThreadCells e verifique links e arquivos bloqueados. O aplicativo continua instalado." \
  "データを安全に削除できません。ThreadCells を閉じてリンクや使用中のファイルを確認してください。アプリは残っています。" \
  "无法安全删除全部数据。请关闭 ThreadCells，检查链接和被占用的文件后重试。应用仍已安装。"

!insertmacro Localized WindowsRequired \
  "ThreadCells requires 64-bit Windows." \
  "Для ThreadCells требуется 64-разрядная версия Windows." \
  "ThreadCells erfordert eine 64-Bit-Version von Windows." \
  "ThreadCells requiere Windows de 64 bits." \
  "O ThreadCells requer o Windows de 64 bits." \
  "ThreadCells には 64 ビット版 Windows が必要です。" \
  "ThreadCells 需要 64 位 Windows。"

!insertmacro Localized OriginalFolder \
  "Update ThreadCells in its original folder or uninstall it before choosing a new folder." \
  "Чтобы обновить ThreadCells, выберите прежнюю папку. Перед сменой папки удалите установленную версию." \
  "Aktualisieren Sie ThreadCells im bisherigen Ordner. Deinstallieren Sie es vor einem Ordnerwechsel." \
  "Actualiza ThreadCells en su carpeta actual o desinstálalo antes de elegir otra." \
  "Atualize o ThreadCells na pasta atual ou desinstale-o antes de escolher outra." \
  "更新には現在のフォルダーを指定してください。別のフォルダーを選ぶには、先にアンインストールしてください。" \
  "请在原文件夹中更新 ThreadCells。要更换安装位置，请先卸载原版本。"

!insertmacro Localized OtherInstall \
  "That folder belongs to another installation. Choose a new folder." \
  "Эту папку занимает другая установка. Выберите новую папку." \
  "Dieser Ordner gehört zu einer anderen Installation. Wählen Sie einen neuen Ordner." \
  "Esta carpeta pertenece a otra instalación. Elige otra carpeta." \
  "Esta pasta pertence a outra instalação. Escolha outra pasta." \
  "このフォルダーは別のインストールで使用中です。別のフォルダーを選択してください。" \
  "其他安装已占用该文件夹，请选择其他文件夹。"

!insertmacro Localized MissingPortable \
  "Restore the portable.ini file before updating this installation." \
  "Перед обновлением восстановите файл portable.ini." \
  "Stellen Sie vor dem Update die Datei portable.ini wieder her." \
  "Restaura el archivo portable.ini antes de actualizar." \
  "Restaure o arquivo portable.ini antes de atualizar." \
  "更新前に portable.ini を復元してください。" \
  "请先恢复 portable.ini，再进行更新。"

!insertmacro Localized UnexpectedPortable \
  "This installation contains an unexpected portable.ini file." \
  "В папке установки обнаружен лишний файл portable.ini." \
  "Im Installationsordner befindet sich eine unerwartete Datei portable.ini." \
  "Se encontró un archivo portable.ini inesperado en la carpeta de instalación." \
  "Foi encontrado um arquivo portable.ini inesperado na pasta de instalação." \
  "インストール先に想定外の portable.ini があります。" \
  "安装文件夹中出现了不应存在的 portable.ini 文件。"

!insertmacro Localized NonemptyFolder \
  "Select an empty folder for ThreadCells." \
  "Выберите пустую папку для ThreadCells." \
  "Wählen Sie einen leeren Ordner für ThreadCells." \
  "Elige una carpeta vacía para ThreadCells." \
  "Escolha uma pasta vazia para o ThreadCells." \
  "ThreadCells 用に空のフォルダーを選択してください。" \
  "请为 ThreadCells 选择一个空文件夹。"

!insertmacro Localized ExistingBackup \
  "A previous update is incomplete. Restore the previous application before retrying." \
  "Предыдущее обновление не завершено. Восстановите прежнюю версию приложения и повторите попытку." \
  "Das letzte Update wurde nicht abgeschlossen. Stellen Sie zuerst die vorherige Version wieder her." \
  "La última actualización no se completó. Restaura la versión anterior antes de volver a intentarlo." \
  "A atualização anterior ficou incompleta. Restaure a versão anterior antes de tentar novamente." \
  "前回の更新が未完了です。以前のバージョンを復元してから再試行してください。" \
  "上次更新未完成。请恢复以前的版本，然后重试。"

!insertmacro Localized NotWritable \
  "Cannot write to this folder. Choose a folder owned by your Windows user." \
  "Нет доступа для записи в эту папку. Выберите папку вашей учётной записи Windows." \
  "In diesen Ordner kann nicht geschrieben werden. Wählen Sie einen Ordner Ihres Windows-Kontos." \
  "No se puede escribir en esta carpeta. Elige una carpeta de tu cuenta de Windows." \
  "Não é possível gravar nesta pasta. Escolha uma pasta da sua conta do Windows." \
  "このフォルダーに書き込めません。ご自身の Windows アカウントが所有するフォルダーを選択してください。" \
  "无法写入此文件夹。请选择当前 Windows 账户拥有的文件夹。"

!insertmacro Localized DiskSpace \
  "Could not extract ThreadCells. Check free disk space." \
  "Не удалось распаковать ThreadCells. Проверьте свободное место на диске." \
  "ThreadCells konnte nicht entpackt werden. Prüfen Sie den freien Speicherplatz." \
  "No se pudo extraer ThreadCells. Comprueba el espacio libre en el disco." \
  "Não foi possível extrair o ThreadCells. Verifique o espaço livre no disco." \
  "ThreadCells を展開できません。ディスクの空き容量を確認してください。" \
  "无法解压 ThreadCells，请检查磁盘可用空间。"

!insertmacro Localized StopBeforeUpdate \
  "Close ThreadCells before updating." \
  "Перед обновлением остановите ThreadCells." \
  "Beenden Sie ThreadCells vor dem Update." \
  "Detén ThreadCells antes de actualizar." \
  "Encerre o ThreadCells antes de atualizar." \
  "更新前に ThreadCells を停止してください。" \
  "请先停止 ThreadCells，再进行更新。"

!insertmacro Localized InUse \
  "The application is still in use. Close ThreadCells and retry." \
  "Файлы ещё заняты. Остановите ThreadCells и повторите попытку." \
  "Die Dateien sind noch in Verwendung. Beenden Sie ThreadCells und versuchen Sie es erneut." \
  "Hay archivos en uso. Detén ThreadCells e inténtalo de nuevo." \
  "Há arquivos em uso. Encerre o ThreadCells e tente novamente." \
  "ファイルが使用中です。ThreadCells を停止して再試行してください。" \
  "文件仍在使用中。请停止 ThreadCells 并重试。"

!insertmacro Localized Activation \
  "Could not activate the new files. Retry the installation." \
  "Не удалось применить обновление. Повторите установку." \
  "Die neuen Dateien konnten nicht aktiviert werden. Wiederholen Sie die Installation." \
  "No se pudieron activar los archivos nuevos. Repite la instalación." \
  "Não foi possível ativar os novos arquivos. Repita a instalação." \
  "新しいファイルを有効にできませんでした。インストールを再試行してください。" \
  "无法启用新文件，请重新安装。"

!insertmacro Localized OldUninstaller \
  "The previous uninstaller is missing or busy. Restore it and retry." \
  "Программа удаления отсутствует или занята. Восстановите её и повторите попытку." \
  "Das bisherige Deinstallationsprogramm fehlt oder wird verwendet. Stellen Sie es wieder her und versuchen Sie es erneut." \
  "El desinstalador anterior no está disponible. Restáuralo y vuelve a intentarlo." \
  "O desinstalador anterior está ausente ou em uso. Restaure-o e tente novamente." \
  "以前のアンインストーラーが見つからないか、使用中です。復元して再試行してください。" \
  "原卸载程序缺失或正在使用。请将其恢复后重试。"

!insertmacro Localized SaveFailure \
  "Could not save the installation details. Check the folder permissions." \
  "Не удалось сохранить данные об установке. Проверьте права доступа к папке." \
  "Die Installationsdaten konnten nicht gespeichert werden. Prüfen Sie die Ordnerberechtigungen." \
  "No se pudieron guardar los datos de instalación. Comprueba los permisos de la carpeta." \
  "Não foi possível salvar os dados da instalação. Verifique as permissões da pasta." \
  "インストール情報を保存できません。フォルダーのアクセス許可を確認してください。" \
  "无法保存安装信息，请检查文件夹权限。"

!insertmacro Localized BusyBackup \
  "Update installed, but files in app-previous are still in use. Close other ThreadCells processes before removing that backup." \
  "Обновление установлено, но файлы в app-previous ещё заняты. Перед удалением резервной копии завершите процессы ThreadCells." \
  "Update installiert. Dateien in app-previous sind noch in Verwendung. Beenden Sie andere ThreadCells-Prozesse, bevor Sie diese Sicherung löschen." \
  "La actualización se instaló, pero aún hay archivos en uso en app-previous. Cierra los demás procesos de ThreadCells antes de borrar esa copia." \
  "Atualização instalada. Os arquivos em app-previous ainda estão em uso. Encerre os outros processos do ThreadCells antes de remover esse backup." \
  "更新は完了しましたが、app-previous のファイルは使用中です。他の ThreadCells プロセスを終了してから、このバックアップを削除してください。" \
  "更新已安装，但 app-previous 中的文件仍在使用。请先关闭其他 ThreadCells 进程，再删除此备份。"

!insertmacro Localized ShortcutFailure \
  "Files installed, but Windows could not add all shortcuts or settings. Use the uninstaller in the installation folder before retrying." \
  "Файлы установлены, но Windows не удалось добавить все ярлыки или параметры. Удалите программу через Uninstall.exe в папке установки и повторите попытку." \
  "Die Dateien wurden installiert, aber Windows konnte nicht alle Verknüpfungen oder Einstellungen anlegen. Führen Sie vor einem erneuten Versuch Uninstall.exe im Installationsordner aus." \
  "Los archivos se instalaron, pero Windows no pudo crear todos los accesos directos o ajustes. Ejecuta Uninstall.exe en la carpeta de instalación antes de volver a intentarlo." \
  "Arquivos instalados, mas o Windows não conseguiu criar todos os atalhos ou configurações. Execute Uninstall.exe na pasta de instalação antes de tentar novamente." \
  "ファイルはインストールされましたが、一部のショートカットまたは設定を追加できませんでした。インストール先の Uninstall.exe を実行してから再試行してください。" \
  "文件已安装，但 Windows 未能添加全部快捷方式或设置。请运行安装目录中的 Uninstall.exe，然后重试。"

!insertmacro Localized NotInstalled \
  "No ThreadCells installation was found here." \
  "В этой папке не найдена установленная версия ThreadCells." \
  "In diesem Ordner wurde keine ThreadCells-Installation gefunden." \
  "No se encontró una instalación de ThreadCells en esta carpeta." \
  "Nenhuma instalação do ThreadCells foi encontrada nesta pasta." \
  "このフォルダーに ThreadCells が見つかりません。" \
  "未在此文件夹中找到已安装的 ThreadCells。"

!insertmacro Localized RestorePortable \
  "Restore portable.ini before uninstalling this copy." \
  "Перед удалением этой копии восстановите файл portable.ini." \
  "Stellen Sie vor der Deinstallation dieser Kopie portable.ini wieder her." \
  "Restaura portable.ini antes de desinstalar esta copia." \
  "Restaure o arquivo portable.ini antes de desinstalar esta cópia." \
  "このコピーをアンインストールする前に portable.ini を復元してください。" \
  "请先恢复 portable.ini，再卸载此副本。"

!insertmacro Localized InvalidMode \
  "The ThreadCells installation mode is missing or invalid." \
  "Режим установки ThreadCells не указан или указан неверно." \
  "Der ThreadCells-Installationsmodus fehlt oder ist ungültig." \
  "Falta el modo de instalación de ThreadCells o no es válido." \
  "O modo de instalação do ThreadCells está ausente ou é inválido." \
  "ThreadCells のインストールモードが未設定か、無効です。" \
  "ThreadCells 的安装模式缺失或无效。"

!insertmacro Localized StopBeforeRemoval \
  "Close ThreadCells before uninstalling." \
  "Перед удалением остановите ThreadCells." \
  "Beenden Sie ThreadCells vor der Deinstallation." \
  "Detén ThreadCells antes de desinstalarlo." \
  "Encerre o ThreadCells antes de desinstalar." \
  "アンインストール前に ThreadCells を停止してください。" \
  "请先停止 ThreadCells，再卸载。"

!insertmacro Localized RemovalBusy \
  "Some files are still in use. Close ThreadCells and retry." \
  "Некоторые файлы ещё заняты. Остановите ThreadCells и повторите попытку." \
  "Einige Dateien sind noch in Verwendung. Beenden Sie ThreadCells und versuchen Sie es erneut." \
  "Algunos archivos siguen en uso. Detén ThreadCells e inténtalo de nuevo." \
  "Alguns arquivos ainda estão em uso. Encerre o ThreadCells e tente novamente." \
  "一部のファイルが使用中です。ThreadCells を停止して再試行してください。" \
  "部分文件仍在使用中。请停止 ThreadCells 并重试。"

!insertmacro Localized PreviewName \
  "Windows Preview" \
  "Предварительная версия для Windows" \
  "Windows-Vorschau" \
  "Vista previa para Windows" \
  "Prévia para Windows" \
  "Windows プレビュー版" \
  "Windows 预览版"
