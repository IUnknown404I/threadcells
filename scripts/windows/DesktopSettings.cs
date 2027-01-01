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

    private static GraphicsPath Rounded(Rectangle bounds, int radius) {
        var path = new GraphicsPath();
        int d = radius * 2;
        path.AddArc(bounds.Left, bounds.Top, d, d, 180, 90);
        path.AddArc(bounds.Right - d, bounds.Top, d, d, 270, 90);
        path.AddArc(bounds.Right - d, bounds.Bottom - d, d, d, 0, 90);
        path.AddArc(bounds.Left, bounds.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    // Keep keyboard navigation and accessibility semantics of standard controls.
    internal sealed class ActionButton : Button {
        public bool Pill;
        public bool Primary;
        public bool Dropdown;
        public string Symbol;
        protected override void OnPaint(PaintEventArgs e) {
            e.Graphics.Clear(Parent.BackColor);
            bool hot = Enabled && ClientRectangle.Contains(PointToClient(Cursor.Position));
            Color bg = Primary ? Mint : Enabled ? Surface : Ground;
            if (hot) bg = Primary ? Color.FromArgb(127, 244, 210) : DesktopStyle.Hover;
            Color fg = !Enabled ? Muted : Primary ? Ground : ForeColor;
            var bounds = new Rectangle(1, 1, Width - 3, Height - 3);
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using (var path = Rounded(bounds, Pill ? bounds.Height / 2 : Height / 5))
            using (var brush = new SolidBrush(bg))
            using (var border = new Pen(Focused && ShowFocusCues ? Ink : Primary ? bg : Line)) {
                g.FillPath(brush, path);
                g.DrawPath(border, path);
            }
            var flags = TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix | TextFormatFlags.EndEllipsis;
            if (Dropdown) {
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
                    TextRenderer.DrawText(g, Symbol, symbolFont, iconBounds, Primary ? fg : Mint,
                        TextFormatFlags.NoPadding | TextFormatFlags.VerticalCenter);
                    bounds.X += inset + iconWidth;
                    bounds.Width -= inset + iconWidth;
                }
            } else flags |= TextFormatFlags.HorizontalCenter;
            TextRenderer.DrawText(g, Text, Font, bounds, fg, flags);
        }
    }

    private sealed class Switch : CheckBox {
        protected override void OnPaint(PaintEventArgs e) {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            Color track = Checked ? Mint : Color.FromArgb(68, 85, 100);
            int height = Height / 2, width = height * 2;
            int y = (Height - height) / 2;
            var bounds = new Rectangle(Width - width - 3, y, width, height);
            using (var path = Rounded(bounds, height / 2))
            using (var brush = new SolidBrush(track))
            using (var thumb = new SolidBrush(Checked ? Ground : Ink)) {
                g.FillPath(brush, path);
                int gap = Math.Max(2, height / 7);
                g.FillEllipse(thumb, (Checked ? bounds.Right - height : bounds.Left) + gap,
                    y + gap, height - gap * 2, height - gap * 2);
                if (Focused && ShowFocusCues) g.DrawPath(Pens.White, path);
            }
            TextRenderer.DrawText(g, Text, Font, new Rectangle(0, 0, bounds.Left - 8, Height), ForeColor,
                TextFormatFlags.VerticalCenter | TextFormatFlags.WordBreak | TextFormatFlags.NoPrefix);
        }
    }

    private sealed class SettingsForm : Form {
        private readonly DesktopSettings settings;
        private readonly Func<string> state;
        private readonly Action<string> run;
        private readonly Timer timer = new Timer();
        private readonly Panel content = new Panel();
        private readonly Switch autoStart, minimized, notifications;
        private readonly ActionButton toggle, restart, browser, check, cache;
        private bool clearing;
        private readonly Label status, release;
        private readonly Font heading;
        private readonly Font strong;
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
            AutoScaleMode = AutoScaleMode.None;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MinimizeBox = MaximizeBox = ShowInTaskbar = false;
            StartPosition = FormStartPosition.CenterParent;
            using (var g = CreateGraphics()) scale = g.DpiX / 96f;
            var workArea = Screen.FromPoint(Cursor.Position).WorkingArea;
            ClientSize = new Size(Math.Min(Px(620), workArea.Width - Px(20)),
                                  Math.Min(Px(568), workArea.Height - Px(56)));
            AutoScroll = true;
            content.Size = new Size(Px(600), Px(568));
            content.Left = Math.Max(0, (ClientSize.Width - content.Width) / 2);
            Controls.Add(content);
            DesktopStyle.Dark(this);
            LabelAt(t("App settings","Настройки приложения","App-Einstellungen","Ajustes de la aplicación",
                "Configurações do app","应用设置","アプリの設定"), 16, 10, 565, 46).Font = heading;
            LabelAt(t("Local server","Локальный сервер","Lokaler Server","Servidor local","Servidor local",
                "本地服务器","ローカルサーバー"), 16, 62, 288, 26).Font = strong;
            status = LabelAt("", 306, 62, 278, 26);
            status.TextAlign = ContentAlignment.MiddleRight;
            browser = ButtonAt(t("Open in browser","Открыть в браузере","Im Browser öffnen","Abrir en navegador",
                "Abrir no navegador","在浏览器中打开","ブラウザーで開く"), 16, 96, 218, delegate { run("browser"); });
            restart = ButtonAt(t("Restart","Перезапустить","Neu starten","Reiniciar","Reiniciar","重新启动","再起動"),
                242, 96, 170, delegate { run("restart"); });
            toggle = ButtonAt("", 420, 96, 164, delegate { run(state() == "running" ? "stop" : "start"); });
            Divider(150);

            language = Array.IndexOf(Languages, s.Language);
            closing = Array.IndexOf(CloseActions, s.CloseBehavior);
            Choice(t("Window language","Язык окна","Fenstersprache","Idioma de la ventana","Idioma da janela",
                "窗口语言","ウィンドウの言語"), 164, LanguageNames, language, i => language = i);
            Choice(t("When closing the window","При закрытии окна","Beim Schließen","Al cerrar la ventana",
                "Ao fechar a janela","关闭窗口时","ウィンドウを閉じるとき"), 210, new[] {
                t("Ask every time","Всегда спрашивать","Immer fragen","Preguntar siempre","Sempre perguntar","每次询问","毎回確認する"),
                t("Minimize to tray","Свернуть в трей","Im Infobereich ablegen","Minimizar a la bandeja",
                    "Minimizar para a bandeja","最小化到托盘","トレイに最小化"),
                t("Quit ThreadCells","Выйти из ThreadCells","ThreadCells beenden","Salir de ThreadCells",
                    "Sair do ThreadCells","退出 ThreadCells","ThreadCells を終了")
            }, closing, i => closing = i);
            autoStart = SwitchAt(t("Start when I sign in to Windows","Запускать при входе в Windows",
                "Bei Windows-Anmeldung starten","Iniciar al entrar en Windows","Iniciar ao entrar no Windows",
                "登录 Windows 时启动","Windows サインイン時に起動"), 259, s.AutoStart);
            autoStart.Visible = !s.portable;
            int offset = s.portable ? -40 : 0;
            minimized = SwitchAt(t("Start minimized to tray","Запускать свёрнутым в трей","Im Infobereich starten",
                "Iniciar en la bandeja","Iniciar na bandeja","启动时最小化到托盘","トレイに最小化して起動"), 299 + offset, s.StartMinimized);
            notifications = SwitchAt(t("Notify me when tasks finish or need my input","Уведомлять о завершении задач и запросах агентов",
                "Bei Abschluss oder Rückfragen benachrichtigen","Avisarme al terminar tareas o si debo intervenir",
                "Avisar ao concluir tarefas ou precisar de mim","任务完成或需要我处理时通知我","タスクの完了時や対応が必要なときに通知"),
                339 + offset, s.Notifications);
            Divider(392 + offset);
            version = InstalledVersion();
            release = LabelAt("ThreadCells  " + version, 16, 404 + offset, 302, 38);
            check = ButtonAt(t("Check for updates","Проверить обновления","Nach Updates suchen","Buscar actualizaciones",
                "Verificar atualizações","检查更新","更新を確認"), 326, 404 + offset, 258, CheckUpdates);
            ButtonAt(t("Data folder","Папка данных","Datenordner","Carpeta de datos","Pasta de dados","数据文件夹","データフォルダー"),
                16, 452 + offset, 184, delegate { Open(s.state); }).Symbol = "\uED25";
            ButtonAt(t("Logs","Журналы","Protokolle","Registros","Registros","日志","ログ"),
                208, 452 + offset, 184, delegate { Open(Path.Combine(s.state, "logs")); }).Symbol = "\uE9D5";
            ButtonAt("GitHub", 400, 452 + offset, 184, delegate { Open(Releases); }).Symbol = "\uE8A7";
            Divider(504 + offset);
            cache = ButtonAt(t("Clear WebView2 cache","Очистить кеш WebView2","WebView2-Cache leeren",
                "Borrar caché de WebView2","Limpar cache do WebView2","清理 WebView2 缓存","WebView2 キャッシュを削除"),
                16, 517 + offset, 268, async delegate {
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
            var cancel = ButtonAt(t("Cancel","Отмена","Abbrechen","Cancelar","Cancelar","取消","キャンセル"), 302, 517 + offset, 130, null);
            cancel.DialogResult = DialogResult.Cancel;
            CancelButton = cancel;
            var save = ButtonAt(t("Save","Сохранить","Speichern","Guardar","Salvar","保存","保存"), 440, 517 + offset, 144, Apply);
            save.Primary = true;
            AcceptButton = save;
            if (offset != 0) {
                content.Height += Px(offset);
                ClientSize = new Size(ClientSize.Width, Math.Min(content.Height, ClientSize.Height));
            }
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
            status.ForeColor = running ? Mint : Muted;
            switch (next) {
                case "running": status.Text = s.T("Running","Работает","Aktiv","En ejecución","Em execução","运行中","稼働中"); break;
                case "starting": status.Text = s.T("Starting…","Запускается…","Startet…","Iniciando…","Iniciando…","正在启动…","起動中…"); break;
                case "stopping": status.Text = s.T("Stopping…","Останавливается…","Stoppt…","Deteniendo…","Parando…","正在停止…","停止中…"); break;
                case "error": status.Text = s.T("Error","Ошибка","Fehler","Error","Erro","错误","エラー"); break;
                default: status.Text = s.T("Stopped","Остановлен","Angehalten","Detenido","Parado","已停止","停止中"); break;
            }
            status.Text = "●  " + status.Text;
        }

        private void Position(Control control, int x, int y, int w, int h) {
            control.SetBounds(Px(x), Px(y), Px(w), Px(h));
            content.Controls.Add(control);
        }

        private void Divider(int y) {
            Position(new Panel { BackColor = Line }, 16, y, 568, 1);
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

        private Switch SwitchAt(string text, int y, bool value) {
            var toggle = new Switch { Text = text, Cursor = Cursors.Hand, Checked = value };
            Position(toggle, 16, y, 568, 40);
            return toggle;
        }

        private void Choice(string label, int y, string[] items, int selected, Action<int> set) {
            LabelAt(label, 16, y, 282, 38);
            var button = ButtonAt(items[selected], 306, y, 278, null);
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
            }
            base.Dispose(disposing);
        }
    }
}
