// Settings stay available when the local server is offline.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

internal sealed class DesktopSettings {
    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string Releases = "https://github.com/IUnknown404I/threadcells/releases";
    private static readonly string[] Languages = { "en", "ru", "de", "es", "pt-BR", "zh-CN", "ja" };
    private static readonly string[] LanguageNames = {
        "English", "Русский", "Deutsch", "Español", "Português (Brasil)", "简体中文", "日本語"
    };
    private static readonly string[] CloseActions = { "ask", "tray", "quit" };
    private readonly string state;
    private readonly bool portable;
    private string FileName { get { return Path.Combine(state, "desktop-settings.json"); } }
    private string StartupCommand { get { return "\"" + Application.ExecutablePath + "\" --autostart"; } }
    public bool AutoStart { get; private set; }
    public bool StartMinimized { get; private set; }
    public bool Notifications { get; private set; }
    public string Language { get; private set; }
    public string CloseBehavior { get; set; }

    public string T(string en, string ru, string de, string es, string pt, string zh, string ja) {
        switch (Language) {
            case "ru": return ru;
            case "de": return de;
            case "es": return es;
            case "pt-BR": return pt;
            case "zh-CN": return zh;
            case "ja": return ja;
            default: return en;
        }
    }

    private static Dictionary<string, string> ReadFile(string file) {
        if (File.Exists(file) && new FileInfo(file).Length < 1024 * 1024) {
            var data = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(file));
            var result = new Dictionary<string, string>();
            if (data != null)
                foreach (var item in data)
                    if (item.Value is string) result[item.Key] = (string)item.Value;
            return result;
        }
        return new Dictionary<string, string>();
    }

    public DesktopSettings(string stateDirectory, bool portable) {
        state = stateDirectory;
        this.portable = portable;
        Notifications = true;
        Language = "en";
        CloseBehavior = "ask";
        try {
            var ini = Path.Combine(Application.StartupPath, "..", "install.ini");
            if (File.Exists(ini)) {
                string[] codes = { "1033", "1049", "1031", "1034", "1046", "2052", "1041" };
                foreach (var line in File.ReadLines(ini)) {
                    if (line == "Language=3082") Language = "es";
                    for (int i = 0; i < codes.Length; i++)
                        if (line == "Language=" + codes[i]) Language = Languages[i];
                }
            }
            if (!portable) {
                using (var key = Registry.CurrentUser.OpenSubKey(RunKey))
                    AutoStart = key != null && IsOurCommand(key.GetValue("ThreadCells"));
            }
            var data = ReadFile(FileName);
            string value;
            if (data.TryGetValue("language", out value) && Array.IndexOf(Languages, value) >= 0)
                Language = value;
            if (data.TryGetValue("close", out value) && Array.IndexOf(CloseActions, value) >= 0)
                CloseBehavior = value;
            if (data.TryGetValue("notifications", out value)) Notifications = value != "off";
            if (data.TryGetValue("minimized", out value)) StartMinimized = value == "on";
        } catch (Exception error) {
            // A damaged preference file must not block opening or stopping the server.
            Trace.TraceWarning("Cannot read desktop preferences: " + error.Message);
        }
    }

    private bool IsOurCommand(object value) {
        return String.Equals(value as string, StartupCommand, StringComparison.OrdinalIgnoreCase);
    }

    private void SetStartup(bool enable) {
        if (portable) return;
        using (var key = Registry.CurrentUser.CreateSubKey(RunKey)) {
            object previous = key.GetValue("ThreadCells", null, RegistryValueOptions.DoNotExpandEnvironmentNames);
            if (previous != null && !IsOurCommand(previous))
                throw new IOException(T("The startup entry belongs to another installation",
                    "Автозапуск настроен для другой установки", "Der Autostart gehört zu einer anderen Installation",
                    "Otra instalación usa el inicio automático", "Outra instalação usa a inicialização automática",
                    "启动项已被其他安装占用", "別のインストールが自動起動を使用しています"));
            if (enable) key.SetValue("ThreadCells", StartupCommand);
            else if (previous != null) key.DeleteValue("ThreadCells");
        }
    }

    public void Save() {
        Directory.CreateDirectory(state);
        string temp = FileName + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try {
            File.WriteAllText(temp, new JavaScriptSerializer().Serialize(new {
                language = Language, close = CloseBehavior,
                notifications = Notifications ? "on" : "off", minimized = StartMinimized ? "on" : "off"
            }));
            if (File.Exists(FileName)) File.Replace(temp, FileName, null);
            else File.Move(temp, FileName);
        } finally {
            File.Delete(temp);
        }
    }

    public void Show(IWin32Window owner, Func<string> serverState, Action<string> run, Func<Task> clearCache) {
        using (var dialog = new SettingsForm(this, serverState, run, clearCache))
            if (dialog.ShowDialog(owner) == DialogResult.OK) run("changed");
    }

    private static readonly Color Surface = DesktopStyle.Panel;
    private static readonly Color Line = Color.FromArgb(47, 63, 77);
    private static readonly Color Ink = DesktopStyle.Ink;
    private static readonly Color Muted = DesktopStyle.Muted;
    private static readonly Color Mint = DesktopStyle.Mint;
    private static readonly Color Ground = DesktopStyle.Base;

    private static GraphicsPath Rounded(Rectangle bounds, int radius, bool flatLeft = false, bool flatRight = false) {
        var path = new GraphicsPath();
        int d = radius * 2;
        if (flatLeft) path.AddLine(bounds.Left, bounds.Bottom, bounds.Left, bounds.Top);
        else path.AddArc(bounds.Left, bounds.Top, d, d, 180, 90);
        if (flatRight) path.AddLine(bounds.Right, bounds.Top, bounds.Right, bounds.Bottom);
        else {
            path.AddArc(bounds.Right - d, bounds.Top, d, d, 270, 90);
            path.AddArc(bounds.Right - d, bounds.Bottom - d, d, d, 0, 90);
        }
        if (!flatLeft) path.AddArc(bounds.Left, bounds.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    // Keep keyboard navigation and accessibility semantics of standard controls.
    internal sealed class ActionButton : Button {
        public bool Pill;
        public bool Primary;
        public bool Dropdown;
        public string Symbol;
        public bool Quiet;
        public Color SymbolColor = Mint;
        public string Detail;
        public bool JoinLeft, JoinRight;
        public ActionButton() { DoubleBuffered = true; }
        protected override void OnPaint(PaintEventArgs e) {
            e.Graphics.Clear(Parent.BackColor);
            bool hot = Enabled && ClientRectangle.Contains(PointToClient(Cursor.Position));
            Color bg = Primary ? Mint : Quiet ? Parent.BackColor : Enabled ? Surface : Ground;
            if (hot) bg = Primary ? Color.FromArgb(127, 244, 210) : DesktopStyle.Hover;
            Color fg = !Enabled ? Muted : Primary ? Ground : ForeColor;
            var bounds = new Rectangle(1, 1, Width - 3, Height - 3);
            if (JoinLeft) { bounds.X = 0; bounds.Width++; }
            if (JoinRight) bounds.Width += 2;
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using (var path = Rounded(bounds, Pill ? bounds.Height / 2 : Height / 5, JoinLeft, JoinRight))
            using (var brush = new SolidBrush(bg))
            using (var border = new Pen(Focused && ShowFocusCues ? Ink : Primary || Quiet ? bg : Line)) {
                g.FillPath(brush, path);
                g.DrawPath(border, path);
            }
            var flags = TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix | TextFormatFlags.EndEllipsis;
            if (Detail != null) {
                int inset = Height / 6;
                int iconWidth = Height * 5 / 9;
                var icon = new Rectangle(inset, (Height - iconWidth) / 2, iconWidth, iconWidth);
                using (var path = Rounded(icon, Height / 7))
                using (var brush = new SolidBrush(Color.FromArgb(24, SymbolColor)))
                using (var glyph = new Font("Segoe MDL2 Assets", 13)) {
                    g.FillPath(brush, path);
                    TextRenderer.DrawText(g, Symbol, glyph, icon, SymbolColor,
                        TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
                }
                bounds.X = icon.Right + inset;
                bounds.Width = Width - bounds.X - inset;
                bounds.Y = Height / 2 - Height / 3;
                bounds.Height = Height / 3;
                TextRenderer.DrawText(g, Text, Font, bounds, fg, flags);
                bounds.Y += bounds.Height;
                using (var small = new Font("Segoe UI", 9))
                    TextRenderer.DrawText(g, Detail, small, bounds, Muted, flags);
                return;
            } else if (Dropdown) {
                bounds.Inflate(-Height / 3, 0);
                int x = bounds.Right - Height / 7, y = bounds.Height / 2, d = Height / 9;
                using (var pen = new Pen(Muted, 1.6f))
                    g.DrawLines(pen, new[] { new Point(x - d, y), new Point(x, y + d), new Point(x + d, y) });
                bounds.Width -= Height / 2;
            } else if (Symbol != null) {
                using (var symbolFont = new Font("Segoe MDL2 Assets", 11)) {
                    int iconWidth = Height * 2 / 3;
                    int labelWidth = TextRenderer.MeasureText(g, Text, Font).Width;
                    int inset = Math.Max(0, (bounds.Width - labelWidth - iconWidth) / 2);
                    var iconBounds = new Rectangle(bounds.Left + inset, bounds.Top, iconWidth, bounds.Height);
                    TextRenderer.DrawText(g, Symbol, symbolFont, iconBounds, !Enabled || Primary ? fg : SymbolColor,
                        TextFormatFlags.NoPadding | TextFormatFlags.VerticalCenter);
                    bounds.X += inset + iconWidth;
                    bounds.Width -= inset + iconWidth;
                }
            } else flags |= TextFormatFlags.HorizontalCenter;
            TextRenderer.DrawText(g, Text, Font, bounds, fg, flags);
        }
    }

    private sealed class ServerStatus : Label {
        protected override void OnPaint(PaintEventArgs e) {
            var g = e.Graphics;
            g.Clear(Parent.BackColor);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            int size = Height / 4;
            int w = Math.Min(Width, TextRenderer.MeasureText(g, Text, Font).Width + Height + size);
            var rect = new Rectangle(Width - w, 0, w, Height);
            using (var path = Rounded(rect, Height / 2))
            using (var background = new SolidBrush(Color.FromArgb(24, ForeColor)))
            using (var dot = new SolidBrush(ForeColor)) {
                g.FillPath(background, path);
                g.FillEllipse(dot, rect.X + Height / 3, (Height - size) / 2, size, size);
            }
            rect.X += Height / 2 + size;
            rect.Width -= Height / 2 + size;
            TextRenderer.DrawText(g, Text, Font, rect, ForeColor,
                TextFormatFlags.NoPrefix | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis);
        }
    }

    private sealed class Switch : CheckBox {
        public string Symbol;
        public Switch() { DoubleBuffered = true; }
        protected override void OnPaint(PaintEventArgs e) {
            var g = e.Graphics;
            bool hot = Enabled && ClientRectangle.Contains(PointToClient(Cursor.Position));
            g.Clear(Parent.BackColor);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            if (hot) {
                using (var path = Rounded(new Rectangle(0, 0, Width - 1, Height - 1), Height / 5))
                using (var brush = new SolidBrush(Surface)) g.FillPath(brush, path);
            }
            Color track = Checked ? Mint : Color.FromArgb(68, 85, 100);
            int height = Height / 2, width = height * 2;
            int y = (Height - height) / 2;
            var bounds = new Rectangle(Width - width - Height / 4, y, width, height);
            using (var path = Rounded(bounds, height / 2))
            using (var brush = new SolidBrush(track))
            using (var thumb = new SolidBrush(Checked ? Ground : Ink)) {
                g.FillPath(brush, path);
                int gap = Math.Max(2, height / 7);
                g.FillEllipse(thumb, (Checked ? bounds.Right - height : bounds.Left) + gap,
                    y + gap, height - gap * 2, height - gap * 2);
                if (Focused && ShowFocusCues) g.DrawPath(Pens.White, path);
            }
            using (var icons = new Font("Segoe MDL2 Assets", 11))
                TextRenderer.DrawText(g, Symbol, icons, new Rectangle(0, 0, Height, Height),
                    hot ? Mint : Muted, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
            TextRenderer.DrawText(g, Text, Font, new Rectangle(Height, 0, bounds.Left - Height - 8, Height), ForeColor,
                TextFormatFlags.VerticalCenter | TextFormatFlags.WordBreak | TextFormatFlags.NoPrefix);
        }
    }

    private sealed class SettingsForm : Form {
        private readonly DesktopSettings settings;
        private readonly Func<string> state;
        private readonly Action<string> run;
        private readonly Timer timer = new Timer();
        private readonly Panel content = new Panel();
        private readonly Panel footer = new Panel();
        private readonly Switch autoStart, minimized, notifications;
        private readonly ActionButton toggle, restart, browser, check, cache;
        private bool clearing;
        private readonly Label status, release;
        private readonly Font heading;
        private readonly Font strong;
        private readonly Font sectionTitle;
        private readonly Font glyphs;
        private readonly ToolTip paths = new ToolTip();
        private readonly float scale;
        private readonly string version;
        private int language, closing;
        private string previousState;

        private int Px(int dip) { return (int)Math.Round(dip * scale); }

        public SettingsForm(DesktopSettings s, Func<string> serverState, Action<string> run, Func<Task> clearCache) {
            settings = s;
            state = serverState;
            this.run = run;
            var t = new Func<string, string, string, string, string, string, string, string>(s.T);
            Text = "ThreadCells";
            BackColor = Ground;
            ForeColor = Ink;
            Font = new Font("Segoe UI", 10);
            heading = new Font("Segoe UI Semibold", 17);
            strong = new Font("Segoe UI Semibold", 10);
            sectionTitle = new Font("Segoe UI Semibold", 11.5f);
            glyphs = new Font("Segoe MDL2 Assets", 11);
            AutoScaleMode = AutoScaleMode.None;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MinimizeBox = MaximizeBox = ShowInTaskbar = false;
            StartPosition = FormStartPosition.CenterParent;
            using (var g = CreateGraphics()) scale = g.DpiX / 96f;
            var workArea = Screen.FromPoint(Cursor.Position).WorkingArea;
            int offset = s.portable ? -40 : 0;
            content.Size = new Size(Px(656), Px(570 + offset));
            footer.Height = Px(64);
            footer.Dock = DockStyle.Bottom;
            var viewport = new Panel { AutoScroll = true, Dock = DockStyle.Fill };
            ClientSize = new Size(Math.Min(Px(680), workArea.Width - Px(20)),
                                  Math.Min(content.Height + footer.Height, workArea.Height - Px(56)));
            // Reserve the scrollbar before centering so short displays need only vertical scrolling.
            int scroll = ClientSize.Height < content.Height + footer.Height ? SystemInformation.VerticalScrollBarWidth : 0;
            content.Left = Math.Max(0, (ClientSize.Width - scroll - content.Width) / 2);
            viewport.Controls.Add(content);
            Controls.Add(viewport);
            Controls.Add(footer);
            DesktopStyle.Dark(this);
            LabelAt(t("App settings","Настройки приложения","App-Einstellungen","Ajustes de la aplicación",
                "Configurações do app","应用设置","アプリの設定"), 14, 8, 356, 40).Font = heading;
            version = InstalledVersion();
            release = LabelAt("ThreadCells  " + version, 370, 10, 270, 38);
            release.ForeColor = Muted;
            release.TextAlign = ContentAlignment.MiddleRight;
            Section("\uE7C0", t("Local server","Локальный сервер","Lokaler Server","Servidor local","Servidor local",
                "本地服务器","ローカルサーバー"), 58);
            status = new ServerStatus();
            Position(status, 368, 59, 272, 28);
            browser = ButtonAt(t("Open in browser","Открыть в браузере","Im Browser öffnen","Abrir en navegador",
                "Abrir no navegador","在浏览器中打开","ブラウザーで開く"), 16, 96, 238, delegate { run("browser"); });
            browser.Symbol = "\uE774";
            restart = ButtonAt(t("Restart","Перезапустить","Neu starten","Reiniciar","Reiniciar","重新启动","再起動"),
                262, 96, 194, delegate { run("restart"); });
            restart.Symbol = "\uE72C";
            toggle = ButtonAt("", 464, 96, 176, delegate { run(state() == "running" ? "stop" : "start"); });
            Divider(148);

            Section("\uE713", t("Window and notifications","Окно и уведомления","Fenster und Benachrichtigungen",
                "Ventana y notificaciones","Janela e notificações","窗口和通知","ウィンドウと通知"), 158);
            language = Array.IndexOf(Languages, s.Language);
            closing = Array.IndexOf(CloseActions, s.CloseBehavior);
            Choice("\uE8C1", t("Window language","Язык окна","Fenstersprache","Idioma de la ventana","Idioma da janela",
                "窗口语言","ウィンドウの言語"), 196, LanguageNames, language, i => language = i);
            Choice("\uE8BB", t("When closing the window","При закрытии окна","Beim Schließen","Al cerrar la ventana",
                "Ao fechar a janela","关闭窗口时","ウィンドウを閉じるとき"), 240, new[] {
                t("Ask every time","Всегда спрашивать","Immer fragen","Preguntar siempre","Sempre perguntar","每次询问","毎回確認する"),
                t("Minimize to tray","Свернуть в трей","Im Infobereich ablegen","Minimizar a la bandeja",
                    "Minimizar para a bandeja","最小化到托盘","トレイに最小化"),
                t("Quit ThreadCells","Выйти из ThreadCells","ThreadCells beenden","Salir de ThreadCells",
                    "Sair do ThreadCells","退出 ThreadCells","ThreadCells を終了")
            }, closing, i => closing = i);
            autoStart = SwitchAt("\uE7E8", t("Start when I sign in to Windows","Запускать при входе в Windows",
                "Bei Windows-Anmeldung starten","Iniciar al entrar en Windows","Iniciar ao entrar no Windows",
                "登录 Windows 时启动","Windows サインイン時に起動"), 284, s.AutoStart);
            autoStart.Visible = !s.portable;
            minimized = SwitchAt("\uE896", t("Start minimized to tray","Запускать свёрнутым в трей","Im Infobereich starten",
                "Iniciar en la bandeja","Iniciar na bandeja","启动时最小化到托盘","トレイに最小化して起動"), 324 + offset, s.StartMinimized);
            notifications = SwitchAt("\uE91C", t("Notify me when tasks finish or need my input","Уведомлять о завершении задач и запросах агентов",
                "Bei Abschluss oder Rückfragen benachrichtigen","Avisarme al terminar tareas o si debo intervenir",
                "Avisar ao concluir tarefas ou precisar de mim","任务完成或需要我处理时通知我","タスクの完了時や対応が必要なときに通知"),
                364 + offset, s.Notifications);
            Divider(414 + offset);
            Section("\uED25", t("Folders","Папки","Ordner","Carpetas","Pastas","文件夹","フォルダー"), 424 + offset);
            Folder("\uE8A9", Color.FromArgb(140, 193, 255), t("App folder","Папка приложения","App-Ordner",
                "Carpeta de la app","Pasta do app","应用目录","アプリフォルダー"), "Uninstall.exe", 16, 460 + offset, 208,
                Path.GetFullPath(Path.Combine(Application.StartupPath, ".."))).JoinRight = true;
            Folder("\uE81E", DesktopStyle.Amber, t("Data folder","Папка данных","Datenordner","Carpeta de datos",
                "Pasta de dados","数据文件夹","データフォルダー"), t("History and settings","История и настройки",
                "Verlauf und Optionen","Historial y ajustes","Histórico e ajustes","历史记录和设置","履歴と設定"),
                224, 460 + offset, 220, s.state).JoinLeft = true;
            Folder("\uE9D5", Mint, t("Logs","Журналы","Protokolle","Registros","Registros","日志","ログ"),
                t("Diagnostics","Диагностика","Diagnose","Diagnóstico","Diagnóstico","诊断","診断"),
                456, 460 + offset, 184, Path.Combine(s.state, "logs"));
            cache = ButtonAt(t("Clear WebView2 cache","Очистить кеш WebView2","WebView2-Cache leeren",
                "Borrar caché de WebView2","Limpar cache do WebView2","清理 WebView2 缓存","WebView2 キャッシュを削除"),
                16, 528 + offset, 282, async delegate {
                    if (clearing || state() != "running") return;
                    clearing = true;
                    cache.Enabled = false;
                    try {
                        await clearCache();
                        if (!IsDisposed) cache.Text = t("Cache cleared","Кеш очищен","Cache geleert",
                            "Caché borrada","Cache limpo","缓存已清理","キャッシュを削除しました");
                    } catch (Exception error) {
                        if (!IsDisposed) {
                            clearing = false;
                            cache.Enabled = state() == "running";
                            ShowError(error);
                        }
                    }
                });
            cache.Symbol = "\uEA99";
            cache.ForeColor = Muted;
            cache.SymbolColor = DesktopStyle.Amber;
            cache.Quiet = true;
            check = ButtonAt(t("Check for updates","Проверить обновления","Nach Updates suchen","Buscar actualizaciones",
                "Verificar atualizações","检查更新","更新を確認"), 326, 528 + offset, 314, CheckUpdates);
            check.Symbol = "\uE895";
            check.ForeColor = Mint;
            check.Quiet = true;
            footer.Controls.Add(new Panel { BackColor = Line, Dock = DockStyle.Top, Height = Px(1) });
            var github = FooterButton("GitHub", 20, 120, delegate { Open(Releases); });
            github.Symbol = "\uE8A7";
            github.Quiet = true;
            var cancel = FooterButton(t("Cancel","Отмена","Abbrechen","Cancelar","Cancelar","取消","キャンセル"), 0, 130, null);
            cancel.Symbol = "\uE8BB";
            cancel.SymbolColor = Muted;
            cancel.DialogResult = DialogResult.Cancel;
            CancelButton = cancel;
            var save = FooterButton(t("Save","Сохранить","Speichern","Guardar","Salvar","保存","保存"), 0, 158, Apply);
            save.Primary = true;
            save.Symbol = "\uE73E";
            AcceptButton = save;
            save.Left = ClientSize.Width - save.Width - Px(28);
            cancel.Left = save.Left - cancel.Width - Px(8);
            RefreshStatus();
            timer.Interval = 750;
            timer.Tick += delegate { RefreshStatus(); };
            timer.Start();
        }

        private void RefreshStatus() {
            string next = state();
            if (next == previousState) return;
            previousState = next;
            var s = settings;
            bool running = next == "running";
            browser.Enabled = running;
            cache.Enabled = running && !clearing;
            restart.Enabled = running || next == "error";
            toggle.Enabled = running || next == "stopped" || next == "error";
            toggle.Text = running ? s.T("Stop","Остановить","Anhalten","Detener","Parar","停止","停止")
                : s.T("Start","Запустить","Starten","Iniciar","Iniciar","启动","起動");
            toggle.ForeColor = running ? Color.FromArgb(255, 177, 160) : Mint;
            toggle.SymbolColor = toggle.ForeColor;
            toggle.Symbol = running ? "\uE71A" : "\uE768";
            status.ForeColor = running ? Mint : next == "error" ? Color.FromArgb(255, 177, 160)
                : next == "stopped" ? Muted : DesktopStyle.Amber;
            switch (next) {
                case "running": status.Text = s.T("Running","Работает","Aktiv","En ejecución","Em execução","运行中","稼働中"); break;
                case "starting": status.Text = s.T("Starting…","Запускается…","Startet…","Iniciando…","Iniciando…","正在启动…","起動中…"); break;
                case "stopping": status.Text = s.T("Stopping…","Останавливается…","Stoppt…","Deteniendo…","Parando…","正在停止…","停止中…"); break;
                case "error": status.Text = s.T("Error","Ошибка","Fehler","Error","Erro","错误","エラー"); break;
                default: status.Text = s.T("Stopped","Остановлен","Angehalten","Detenido","Parado","已停止","停止中"); break;
            }
        }

        private void Position(Control control, int x, int y, int w, int h) {
            control.SetBounds(Px(x), Px(y), Px(w), Px(h));
            content.Controls.Add(control);
        }

        private void Divider(int y) {
            Position(new Panel { BackColor = Line }, 16, y, 624, 1);
        }

        private void IconAt(string icon, int x, int y, int height, Color color) {
            var symbol = LabelAt(icon, x, y, 40, height);
            symbol.Font = glyphs;
            symbol.ForeColor = color;
            symbol.TextAlign = ContentAlignment.MiddleCenter;
            symbol.AccessibleRole = AccessibleRole.None;
        }

        private void Section(string icon, string title, int y) {
            IconAt(icon, 6, y, 30, Mint);
            LabelAt(title, 43, y, 320, 30).Font = sectionTitle;
        }

        private Label LabelAt(string text, int x, int y, int width, int height) {
            var label = new Label { Text = text, TextAlign = ContentAlignment.MiddleLeft, UseMnemonic = false };
            Position(label, x, y, width, height);
            return label;
        }

        private ActionButton ButtonAt(string text, int x, int y, int width, EventHandler click) {
            var button = new ActionButton { Text = text, Cursor = Cursors.Hand, Font = strong };
            if (click != null) button.Click += click;
            Position(button, x, y, width, 38);
            return button;
        }

        private ActionButton FooterButton(string text, int x, int width, EventHandler click) {
            var button = new ActionButton { Text = text, Cursor = Cursors.Hand, Font = strong };
            if (click != null) button.Click += click;
            button.SetBounds(Px(x), Px(13), Px(width), Px(38));
            footer.Controls.Add(button);
            return button;
        }

        private ActionButton Folder(string symbol, Color color, string title, string detail, int x, int y, int width, string path) {
            var button = ButtonAt(title, x, y, width, delegate { Open(path); });
            button.Height = Px(62);
            button.Symbol = symbol;
            button.SymbolColor = color;
            button.Detail = detail;
            button.AccessibleDescription = detail + ", " + path;
            paths.SetToolTip(button, path);
            return button;
        }

        private Switch SwitchAt(string icon, string text, int y, bool value) {
            var toggle = new Switch { Text = text, Cursor = Cursors.Hand, Checked = value, Symbol = icon };
            Position(toggle, 14, y, 636, 40);
            return toggle;
        }

        private void Choice(string icon, string label, int y, string[] items, int selected, Action<int> set) {
            IconAt(icon, 14, y, 38, Muted);
            LabelAt(label, 54, y, 282, 38);
            var button = ButtonAt(items[selected], 348, y, 292, null);
            button.Dropdown = true;
            button.AccessibleName = label + ", " + button.Text;
            var menu = new ContextMenuStrip { BackColor = Surface, ForeColor = Ink, Font = Font,
                ShowImageMargin = false, ShowCheckMargin = true, Renderer = new ChoiceRenderer() };
            menu.MinimumSize = new Size(button.Width, 0);
            button.Disposed += delegate { menu.Dispose(); };
            for (int i = 0; i < items.Length; i++) {
                int index = i;
                var item = new ToolStripMenuItem(items[i]) { Checked = i == selected,
                    AutoSize = false, Width = button.Width - 3, Height = Px(34) };
                item.Click += delegate {
                    foreach (ToolStripMenuItem option in menu.Items) option.Checked = false;
                    item.Checked = true;
                    button.Text = item.Text;
                    button.AccessibleName = label + ", " + button.Text;
                    set(index);
                };
                menu.Items.Add(item);
            }
            button.Click += delegate { menu.Show(button, new Point(0, button.Height)); };
        }

        private sealed class ChoiceRenderer : ToolStripRenderer {
            protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e) {
                using (var brush = new SolidBrush(e.Item.Selected ? Line : Surface))
                    e.Graphics.FillRectangle(brush, new Rectangle(Point.Empty, e.Item.Size));
            }
            protected override void OnRenderItemCheck(ToolStripItemImageRenderEventArgs e) {
                TextRenderer.DrawText(e.Graphics, "✓", e.Item.Font, e.ImageRectangle, Mint);
            }
        }

        private void Apply(object sender, EventArgs args) {
            var s = settings;
            var old = (DesktopSettings)s.MemberwiseClone();
            bool startupChanged = false;
            try {
                if (autoStart.Checked != s.AutoStart) {
                    s.SetStartup(autoStart.Checked);
                    startupChanged = true;
                }
                s.Language = Languages[language];
                s.CloseBehavior = CloseActions[closing];
                s.StartMinimized = minimized.Checked;
                s.Notifications = notifications.Checked;
                s.Save();
                s.AutoStart = autoStart.Checked;
                DialogResult = DialogResult.OK;
            } catch (Exception ex) {
                s.Language = old.Language;
                s.CloseBehavior = old.CloseBehavior;
                s.StartMinimized = old.StartMinimized;
                s.Notifications = old.Notifications;
                if (startupChanged) {
                    try { s.SetStartup(old.AutoStart); }
                    catch (Exception rollback) { ShowError(rollback); }
                }
                ShowError(ex);
            }
        }

        private void Open(string path) {
            try {
                if (path != Releases) Directory.CreateDirectory(path);
                Process.Start(new ProcessStartInfo(path) { UseShellExecute = true });
            } catch (Exception error) { ShowError(error); }
        }

        private void ShowError(Exception error) {
            MessageBox.Show(this, error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
        }

        private static string InstalledVersion() {
            string value;
            try {
                if (ReadFile(Path.Combine(Application.StartupPath, "distribution.json")).TryGetValue("displayVersion", out value))
                    return "v" + value;
            } catch (Exception ex) { Trace.TraceWarning(ex.Message); }
            return "";
        }

        private static Version VersionOf(string tag) {
            if (tag == null) return null;
            var match = Regex.Match(tag, @"^v(\d+)\.(\d+)\.(\d+)(?:-(alpha|beta|rc)(?:[.-]?(\d{1,4}))?)?$");
            if (!match.Success) return null;
            int phase = Array.IndexOf(new[] { "alpha", "beta", "rc", "" }, match.Groups[4].Value);
            int number;
            Int32.TryParse(match.Groups[5].Value, out number);
            Version value;
            return Version.TryParse(tag.Substring(1).Split('-')[0] + "." + (phase * 10000 + number), out value) ? value : null;
        }

        private async void CheckUpdates(object sender, EventArgs args) {
            check.Enabled = false;
            var s = settings;
            release.Text = s.T("Checking…","Проверяем…","Suche läuft…","Buscando…","Verificando…","检查中…","確認中…");
            try {
                Version current = VersionOf(version);
                if (current == null) throw new InvalidDataException();
                using (var client = new WebClient())
                using (var deadline = new System.Threading.CancellationTokenSource(15000))
                using (deadline.Token.Register(client.CancelAsync)) {
                    client.Headers[HttpRequestHeader.UserAgent] = "ThreadCells-Desktop";
                    client.Encoding = Encoding.UTF8;
                    // Follow the same Windows channel as the website and download script.
                    string json = await client.DownloadStringTaskAsync("https://iunknown404i.github.io/threadcells/downloads.json");
                    if (IsDisposed || Disposing) return;
                    var manifest = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(json);
                    string newest = manifest["tag"] as string;
                    Version latest = VersionOf(newest);
                    if (latest == null || !manifest.ContainsKey("windows")) throw new InvalidDataException();
                    release.Text = latest > current
                        ? s.T("Available","Доступна версия","Verfügbar","Disponible","Disponível","可用版本","新しいバージョン") + "  " + newest
                        : version + "  ·  " + s.T("Up to date","Актуальная версия","Aktuell","Al día","Atualizado","已是最新版本","最新版");
                }
            } catch (Exception ex) {
                Trace.TraceWarning(ex.Message);
                if (!IsDisposed) release.Text = s.T("Check failed","Сбой проверки","Prüfung fehlgeschlagen",
                    "Error de comprobación","Falha ao verificar","检查失败","確認できませんでした");
            } finally {
                if (!IsDisposed) check.Enabled = true;
            }
        }

        protected override void Dispose(bool disposing) {
            if (disposing) {
                timer.Dispose();
                strong.Dispose();
                heading.Dispose();
                glyphs.Dispose();
                sectionTitle.Dispose();
                paths.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}
