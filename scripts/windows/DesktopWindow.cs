using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;
using Timer = System.Windows.Forms.Timer;

internal sealed partial class DesktopWindow : Form {
    readonly DesktopSettings settings;
    readonly DesktopServer server;
    readonly EventWaitHandle activate, shutdown;
    readonly NotifyIcon tray = new NotifyIcon();
    readonly ContextMenuStrip menu = new ContextMenuStrip();
    readonly Timer events = new Timer { Interval = 180 };
    readonly Timer heartbeat = new Timer { Interval = 3500 };
    readonly Timer loading = new Timer { Interval = 20000 };
    readonly DesktopArt art = new DesktopArt();
    readonly ToolStrip bar = new ToolStrip();
    readonly ToolStripButton back = new ToolStripButton(), forward = new ToolStripButton(),
        reload = new ToolStripButton(), options = new ToolStripButton(), status = new ToolStripButton();
    WebView2 view;
    Form activePrompt;
    DesktopStatus last;
    string state = "starting";
    bool busy, exiting, externalClose, confirming, polling, modal;
    bool dismissedByMouse, dismissingStatusClick;
    int missed;
    FormWindowState previous = FormWindowState.Normal;

    public DesktopWindow(DesktopServer service, DesktopSettings config, EventWaitHandle show, EventWaitHandle close) {
        server = service;
        settings = config;
        activate = show;
        shutdown = close;
        Text = "ThreadCells";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = DesktopStyle.Base;
        Font = new Font("Segoe UI", 10);
        MinimumSize = new Size(640, 460);
        StartPosition = FormStartPosition.Manual;
        RestoreBoundsFromDisk();
        bar.Renderer = new DesktopMenuRenderer();
        bar.GripStyle = ToolStripGripStyle.Hidden;
        bar.BackColor = DesktopStyle.Panel;
        bar.ForeColor = DesktopStyle.Ink;
        bar.Padding = new Padding(10, 2, 10, 2);
        bar.CanOverflow = false;
        Nav(back, "\uE72B", delegate { if (view != null && view.CanGoBack) view.GoBack(); });
        Nav(forward, "\uE72A", delegate { if (view != null && view.CanGoForward) view.GoForward(); });
        Nav(reload, "\uE72C", delegate { if (view != null) view.Reload(); });
        Nav(options, "\uE713", delegate { RunCommand("settings"); });
        options.Alignment = ToolStripItemAlignment.Right;
        status.Alignment = ToolStripItemAlignment.Right;
        status.Font = new Font("Segoe UI", 9, FontStyle.Bold);
        status.Padding = new Padding(9, 4, 9, 4);
        // WinForms auto-closes a context menu on mouse-down, before the
        // button's Click runs. Leave that one dismissal to the toggle.
        menu.Closed += delegate(object sender, ToolStripDropDownClosedEventArgs e) {
            if (e.CloseReason != ToolStripDropDownCloseReason.AppClicked || menu.SourceControl != bar) return;
            dismissedByMouse = true;
            bar.BeginInvoke(new Action(delegate { dismissedByMouse = false; }));
        };
        status.MouseDown += delegate { dismissingStatusClick = dismissedByMouse; };
        status.MouseUp += delegate { dismissingStatusClick = false; };
        status.Click += delegate {
            if (dismissingStatusClick) return;
            if (menu.Visible) {
                menu.Close();
                return;
            }
            // The WebView owns a separate native input window. Take focus
            // while the menu is open so a click there always returns it.
            bar.Focus();
            menu.Show(bar, status.Bounds.Left, bar.Height);
        };
        bar.LostFocus += delegate {
            if (menu.Visible && menu.SourceControl == bar && view != null && view.ContainsFocus)
                menu.Close();
        };
        bar.Items.Add(status);
        Controls.Add(art);
        Controls.Add(bar);
        menu.ShowImageMargin = false;
        menu.ForeColor = DesktopStyle.Ink;
        menu.BackColor = DesktopStyle.Panel;
        menu.Font = Font;
        menu.Renderer = new DesktopMenuRenderer();
        menu.Opening += delegate(object sender, System.ComponentModel.CancelEventArgs e) {
            FillMenu();
            e.Cancel = false;
        };
        tray.Icon = Icon;
        tray.ContextMenuStrip = menu;
        tray.MouseClick += delegate(object sender, MouseEventArgs e) { if (e.Button == MouseButtons.Left) Reveal(); };
        tray.BalloonTipClicked += delegate { Reveal(); };
        events.Tick += delegate {
            if (shutdown.WaitOne(0)) externalClose = true;
            if (externalClose && activePrompt != null) {
                activePrompt.Close();
                return;
            }
            if (externalClose && !busy && !confirming) {
                exiting = true;
                Application.Exit();
                return;
            }
            if (activate.WaitOne(0)) Reveal();
        };
        heartbeat.Tick += async delegate { await Poll(); };
        loading.Tick += delegate {
            loading.Stop();
            if (view != null && !exiting) {
                LogFailure(new TimeoutException("Workspace navigation timed out."));
                ViewError();
            }
        };
        SetState("starting");
    }

    void Nav(ToolStripButton button, string symbol, Action action) {
        button.Text = symbol;
        button.Font = new Font("Segoe MDL2 Assets", 11);
        button.DisplayStyle = ToolStripItemDisplayStyle.Text;
        button.Padding = new Padding(8, 5, 8, 5);
        button.Click += delegate { action(); };
        bar.Items.Add(button);
    }

    string BoundsFile { get { return Path.Combine(server.Folder, "window.txt"); } }
    void RestoreBoundsFromDisk() {
        var area = Screen.FromPoint(Cursor.Position).WorkingArea;
        int w = Math.Min(1360, area.Width), h = Math.Min(900, area.Height);
        Bounds = new Rectangle(area.Left + (area.Width-w)/2, area.Top + (area.Height-h)/2, w, h);
        try {
            if (!File.Exists(BoundsFile)) return;
            int[] values = Array.ConvertAll(File.ReadAllLines(BoundsFile), Int32.Parse);
            if (values.Length != 5) return;
            var saved = new Rectangle(values[0], values[1], values[2], values[3]);
            var screen = Screen.FromRectangle(saved).WorkingArea;
            if (!screen.IntersectsWith(saved) || saved.Width < 640 || saved.Height < 460) return;
            w = Math.Min(screen.Width, saved.Width);
            h = Math.Min(screen.Height, saved.Height);
            Bounds = new Rectangle(Math.Max(screen.Left, Math.Min(saved.X, screen.Right-w)),
                                   Math.Max(screen.Top, Math.Min(saved.Y, screen.Bottom-h)), w, h);
            if (values[4] == 1) WindowState = previous = FormWindowState.Maximized;
        } catch (Exception ex) { Trace.WriteLine(ex); }
    }

    protected override void OnShown(EventArgs e) {
        base.OnShown(e);
        DesktopStyle.Dark(this);
        tray.Visible = true;
        events.Start();
        heartbeat.Start();
        if (settings.StartMinimized) HideToTray();
        RunCommand("start");
    }

    protected override void OnFormClosed(FormClosedEventArgs e) {
        var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        try {
            File.WriteAllLines(BoundsFile, new [] { r.X.ToString(), r.Y.ToString(), r.Width.ToString(), r.Height.ToString(),
                previous == FormWindowState.Maximized ? "1" : "0" });
        } catch (Exception ex) { Trace.WriteLine(ex); }
        events.Dispose();
        loading.Dispose();
        heartbeat.Dispose();
        tray.Visible = false;
        tray.Dispose();
        menu.Dispose();
        base.OnFormClosed(e);
    }

    protected override void OnResize(EventArgs e) {
        base.OnResize(e);
        if (WindowState != FormWindowState.Minimized) previous = WindowState;
    }

    void HideToTray() {
        Hide();
        SetMemoryTarget();
    }

    // Memory hints keep WebSocket and terminal state live in the tray.
    void SetMemoryTarget() {
        if (view == null || view.CoreWebView2 == null) return;
        try {
            view.CoreWebView2.MemoryUsageTargetLevel = Visible
                ? CoreWebView2MemoryUsageTargetLevel.Normal : CoreWebView2MemoryUsageTargetLevel.Low;
        } catch (Exception ex) {
            // Optional on older Evergreen runtimes.
            Trace.WriteLine(ex);
        }
    }

    void Reveal() {
        if (modal || confirming) {
            if (OwnedForms.Length > 0) OwnedForms[0].Activate();
            return;
        }
        if (!Visible) Show();
        if (WindowState == FormWindowState.Minimized) WindowState = previous;
        SetMemoryTarget();
        Activate();
        BringToFront();
    }

    void UpdateBar() {
        bool ready = view != null && view.CoreWebView2 != null && !art.Visible;
        back.Enabled = ready && view.CanGoBack;
        forward.Enabled = ready && view.CanGoForward;
        reload.Enabled = ready;
        back.AccessibleName = back.ToolTipText = LabelFor("back");
        forward.AccessibleName = forward.ToolTipText = LabelFor("forward");
        reload.AccessibleName = reload.ToolTipText = LabelFor("reload");
        options.AccessibleName = options.ToolTipText = LabelFor("settings");
        status.Text = "●  " + LabelFor(state) + "   ▾";
        status.ForeColor = state == "running" ? DesktopStyle.Mint : state == "error" ? DesktopStyle.Amber : DesktopStyle.Muted;
        status.ToolTipText = state == "running" ? server.Url : LabelFor(state);
        tray.Text = "ThreadCells · " + LabelFor(state);
    }

    void SetState(string next) {
        state = next;
        if (next != "running") {
            art.Show();
            bool progress = next == "starting" || next == "stopping";
            if (progress) art.Set("ThreadCells", LabelFor(next), true, false);
            else if (next == "stopped") art.Set(LabelFor(next), "ThreadCells", false, false, Command("start", true));
            else art.Set(LabelFor(next), LabelFor("problem"), false, true, Command("retry", true), Command("logs", false));
        }
        UpdateBar();
    }

    Button Command(string name, bool primary) {
        string symbol;
        switch (name) {
            case "start": symbol = "\uE768"; break;
            case "retry": symbol = "\uE72C"; break;
            case "logs": symbol = "\uE9D5"; break;
            case "browser": symbol = "\uE774"; break;
            default: throw new ArgumentOutOfRangeException("name");
        }
        return DesktopStyle.Button(LabelFor(name), primary, delegate { RunCommand(name); }, symbol);
    }

    void Item(string name, bool enabled) {
        var item = menu.Items.Add(LabelFor(name));
        item.Padding = new Padding(38, 8, 16, 8);
        switch (name) {
            case "open": item.Tag = "\uE8A7"; break;
            case "browser": item.Tag = "\uE774"; break;
            case "settings": item.Tag = "\uE713"; break;
            case "start": item.Tag = "\uE768"; item.ForeColor = DesktopStyle.Mint; break;
            case "restart": item.Tag = "\uE72C"; item.ForeColor = Color.FromArgb(141, 202, 255); break;
            case "stop": item.Tag = "\uE71A"; item.ForeColor = Color.FromArgb(255, 201, 126); break;
            case "quit": item.Tag = "\uE7E8"; item.ForeColor = Color.FromArgb(255, 154, 157); break;
        }
        item.Enabled = enabled;
        item.Click += delegate { RunCommand(name); };
    }

    void FillMenu() {
        while (menu.Items.Count > 0) menu.Items[0].Dispose();
        var summary = menu.Items.Add(LabelFor(state) + (last == null ? "" : "   ·   " + LabelFor("agents") + "  " + last.active));
        summary.Padding = new Padding(12, 7, 12, 7);
        summary.Enabled = false;
        if (last != null && last.recovery > 0) {
            var recovery = menu.Items.Add(LabelFor("recovery") + "   " + last.recovery);
            recovery.Padding = new Padding(12, 3, 12, 6);
            recovery.Enabled = false;
        }
        menu.Items.Add(new ToolStripSeparator());
        Item("open", true);
        Item("browser", !busy && state == "running");
        Item("settings", !modal && !busy);
        menu.Items.Add(new ToolStripSeparator());
        if (state != "running") Item("start", !busy);
        if (state != "stopped") {
            Item("restart", !busy);
            Item("stop", !busy);
        }
        menu.Items.Add(new ToolStripSeparator());
        Item("quit", !busy);
    }

    protected override void OnFormClosing(FormClosingEventArgs e) {
        base.OnFormClosing(e);
        if (exiting || e.CloseReason == CloseReason.WindowsShutDown || e.CloseReason == CloseReason.ApplicationExitCall) return;
        e.Cancel = true;
        if (confirming || modal) return;
        if (state == "stopped" && !busy) { e.Cancel = false; return; }
        string choice = settings.CloseBehavior;
        if (choice == "ask") {
            bool remember;
            choice = Prompt("close", LabelFor("explain"), true, out remember);
            if (remember && choice != "cancel") {
                settings.CloseBehavior = choice;
                try { settings.Save(); }
                catch (Exception ex) { MessageBox.Show(this, ex.Message, "ThreadCells"); }
            }
        }
        if (choice == "tray") HideToTray();
        if (choice == "quit") BeginInvoke(new Action(delegate { RunCommand("quit"); }));
    }

    string Prompt(string title, string body, bool ask, out bool remember) {
        confirming = true;
        string answer = "cancel";
        try {
            using (var dialog = new Form { Text = "ThreadCells", Icon = Icon, BackColor = DesktopStyle.Panel,
                ForeColor = DesktopStyle.Ink, Font = Font, ShowInTaskbar = false, FormBorderStyle = FormBorderStyle.FixedDialog,
                StartPosition = FormStartPosition.CenterParent, MinimizeBox = false, MaximizeBox = false, AutoScaleMode = AutoScaleMode.Dpi }) {
                var content = new FlowLayoutPanel { FlowDirection = FlowDirection.TopDown, WrapContents = false,
                    Padding = new Padding(20), AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink };
                var buttons = new FlowLayoutPanel { AutoSize = true, WrapContents = false, Margin = new Padding(0, 12, 0, 0) };
                var check = new CheckBox { Text = LabelFor("remember"), AutoSize = true, Margin = new Padding(5, 10, 0, 0) };
                content.Controls.Add(new Label { Text = LabelFor(title), Font = new Font("Segoe UI", 15, FontStyle.Bold), AutoSize = true });
                content.Controls.Add(new Label { Text = body, ForeColor = DesktopStyle.Muted, MaximumSize = new Size(440, 0),
                    AutoSize = true, Margin = new Padding(5, 8, 0, 4) });
                if (ask) content.Controls.Add(check);
                if (ask) buttons.Controls.Add(DesktopStyle.Button(LabelFor("tray"), true, delegate { answer = "tray"; dialog.Close(); }));
                var cancel = DesktopStyle.Button(LabelFor("cancel"), !ask, delegate { dialog.Close(); });
                buttons.Controls.Add(cancel);
                buttons.Controls.Add(DesktopStyle.Button(LabelFor(ask ? "quit" : title), false, delegate { answer = "quit"; dialog.Close(); }));
                dialog.CancelButton = cancel;
                content.Controls.Add(buttons);
                dialog.Controls.Add(content);
                dialog.AutoSize = true;
                dialog.AutoSizeMode = AutoSizeMode.GrowAndShrink;
                dialog.Shown += delegate { DesktopStyle.Dark(dialog); if (!ask) cancel.Focus(); };
                activePrompt = dialog;
                dialog.ShowDialog(modal && OwnedForms.Length > 0 ? OwnedForms[0] : this);
                remember = check.Checked;
                if (!ask) check.Dispose();
            }
        } finally {
            activePrompt = null;
            confirming = false;
        }
        return answer;
    }
}
