using System;
using System.Diagnostics;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed partial class DesktopWindow {
    bool quitPending;
    void LogFailure(Exception ex) {
        try {
            string logs = Path.Combine(server.Folder, "logs");
            Directory.CreateDirectory(logs);
            File.AppendAllText(Path.Combine(logs, "window.log"), DateTime.Now.ToString("s") + " " + ex + Environment.NewLine);
        } catch (Exception error) { Trace.WriteLine(error); }
    }

    void Notify(string key) {
        if (settings.Notifications)
            tray.ShowBalloonTip(5000, "ThreadCells", LabelFor(key), ToolTipIcon.Info);
    }

    async Task Poll() {
        if (busy || polling || state != "running") return;
        polling = true;
        try {
            var sample = await Task.Run(() => server.Status());
            if (busy || exiting || state != "running" || sample.pid != server.Pid) return;
            missed = 0;
            if (last != null && last.pid == sample.pid) {
                if (sample.requests > last.requests && sample.completed > last.completed) {
                    if (settings.Notifications) tray.ShowBalloonTip(5000, "ThreadCells",
                        LabelFor("attention") + "\n" + LabelFor("done"), ToolTipIcon.Info);
                } else if (sample.requests > last.requests) Notify("attention");
                else if (sample.completed > last.completed) Notify("done");
            }
            last = sample;
        } catch (Exception ex) {
            if (!busy && !exiting && state == "running" && ++missed >= 3) {
                LogFailure(ex);
                DropView();
                last = null;
                SetState("error");
                Notify("error");
            }
        } finally { polling = false; }
    }

    async Task<DesktopStatus> CheckActivity() {
        try { return await Task.Run(() => server.Status()); }
        catch (Exception ex) { LogFailure(ex); return null; }
    }

    async Task<bool> ConfirmStop(string command) {
        if (state == "stopped" || server.Pid == 0) return true;
        var sample = await CheckActivity();
        while (!externalClose && !exiting) {
            Reveal();
            string counts = sample == null ? LabelFor("unknown") :
                LabelFor("agents") + "   " + sample.active + "     ·     " + LabelFor("terminals") + "   " + sample.terminals;
            bool remember;
            string warning = sample != null && sample.terminals == 0 && sample.active == 0 ?
                LabelFor("idleStop") : LabelFor("warning");
            if (Prompt(command, counts + "\n\n" + warning, false, out remember) != "quit") return false;
            var fresh = await CheckActivity();
            if (externalClose || exiting) return false;
            if (sample == null ? fresh == null :
                fresh != null && fresh.active <= sample.active && fresh.terminals <= sample.terminals &&
                fresh.attention <= sample.attention) return true;
            sample = fresh;
        }
        return false;
    }

    Task ClearDiskCache() {
        if (view == null || view.CoreWebView2 == null)
            throw new InvalidOperationException(LabelFor("view"));
        // Chromium owns its index. Keep cookies, site storage and provider sign-ins.
        return view.CoreWebView2.Profile.ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.DiskCache);
    }

    async void RunCommand(string action) {
        try {
            if (exiting || confirming || externalClose) return;
            if (action == "open") { Reveal(); return; }
            if (action == "logs") { Process.Start(Path.Combine(server.Folder, "logs")); return; }
            if (action == "settings") {
                if (modal) return;
                Reveal();
                modal = true;
                try { settings.Show(this, () => state, RunCommand, ClearDiskCache); }
                finally { modal = false; }
                return;
            }
            if (action == "changed") { SetState(state); return; }
            if (action == "browser") {
                if (state == "running") Process.Start(server.Url);
                return;
            }
            if (busy) {
                if (action == "quit") quitPending = true;
                return;
            }
            busy = true;
            try {
                if (action == "stop" || action == "restart" || action == "quit") {
                    if (!await ConfirmStop(action)) return;
                    DropView();
                    last = null;
                    SetState("stopping");
                    await Task.Run(() => server.Stop());
                    SetState("stopped");
                    if (action == "quit") {
                        exiting = true;
                        Application.Exit();
                        return;
                    }
                    if (action == "stop") return;
                }
                if (action == "retry" && state == "running") {
                    await OpenView();
                    return;
                }
                SetState("starting");
                last = await Task.Run(() => server.Start());
                missed = 0;
                SetState("running");
                if (!externalClose) await OpenView();
            } catch (Exception ex) {
                if (exiting) return;
                LogFailure(ex);
                DropView();
                SetState("error");
                if (ex.Message.Contains("Git for Windows"))
                    art.Set(LabelFor("error"), LabelFor("git"), false, true, Command("retry", true));
                if (!Visible) Notify("error");
            } finally {
                busy = false;
                if (quitPending && !exiting) {
                    quitPending = false;
                    BeginInvoke(new Action(delegate { RunCommand("quit"); }));
                }
            }
        } catch (Exception ex) {
            LogFailure(ex);
            if (!exiting) MessageBox.Show(this, ex.Message, "ThreadCells");
        }
    }

    void DropView() {
        loading.Stop();
        var old = view;
        view = null;
        if (old != null) old.Dispose();
        art.Show();
    }

    void ViewError() {
        DropView();
        art.Set(LabelFor("view"), LabelFor("web"), false, true, Command("retry", true), Command("browser", false));
        UpdateBar();
    }

    bool Local(Uri uri) {
        return uri.Scheme == Uri.UriSchemeHttp && uri.Host == "127.0.0.1" &&
               uri.Port == server.Port && String.IsNullOrEmpty(uri.UserInfo);
    }

    void OpenLink(string url) {
        Uri uri;
        if (!Uri.TryCreate(url, UriKind.Absolute, out uri)) return;
        if (Local(uri)) view.CoreWebView2.Navigate(uri.AbsoluteUri);
        else if (uri.Scheme == Uri.UriSchemeHttps && String.IsNullOrEmpty(uri.UserInfo)) {
            try { Process.Start(uri.AbsoluteUri); }
            catch (Exception ex) { LogFailure(ex); }
        }
    }

    async Task OpenView() {
        DropView();
        art.Set("ThreadCells", LabelFor("loading"), true, false);
        try {
            var target = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = DesktopStyle.Base };
            view = target;
            target.CreationProperties = new CoreWebView2CreationProperties {
                UserDataFolder = Path.Combine(server.Folder, "WebView2")
            };
            Controls.Add(target);
            target.BringToFront();
            art.BringToFront();
            // WinForms lays out docked siblings in reverse z-order.
            bar.SendToBack();
            Task init = target.EnsureCoreWebView2Async(null);
            if (await Task.WhenAny(init, Task.Delay(20000)) != init)
                throw new TimeoutException("WebView2 initialization timed out.");
            await init;
            if (target != view || exiting) return;
            var core = target.CoreWebView2;
            SetMemoryTarget();
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsWebMessageEnabled = true;
            EnableProjectPicker(target, core);
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs e) {
                Uri uri;
                if (Uri.TryCreate(e.Uri, UriKind.Absolute, out uri) && Local(uri)) return;
                e.Cancel = true;
                if (e.IsUserInitiated && !e.IsRedirected) OpenLink(e.Uri);
            };
            core.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs e) {
                e.Handled = true;
                if (e.IsUserInitiated) OpenLink(e.Uri);
            };
            core.HistoryChanged += delegate { if (view == target) UpdateBar(); };
            core.NavigationCompleted += delegate(object sender, CoreWebView2NavigationCompletedEventArgs e) {
                if (view != target || exiting || e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return;
                loading.Stop();
                if (e.IsSuccess && e.HttpStatusCode < 400) {
                    art.Hide();
                    UpdateBar();
                } else BeginInvoke(new Action(delegate { if (view == target) ViewError(); }));
            };
            core.ProcessFailed += delegate(object sender, CoreWebView2ProcessFailedEventArgs e) {
                if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                    e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                    BeginInvoke(new Action(delegate { if (view == target) ViewError(); }));
            };
            await core.AddScriptToExecuteOnDocumentCreatedAsync(
                "if(window===top && location.origin==='" + server.Url.TrimEnd('/') +
                "') window.threadCellsProjectPicker=true;");
            if (target != view || exiting) return;
            if (settings.Language == "ru")
                await core.AddScriptToExecuteOnDocumentCreatedAsync(
                    "if(location.origin==='" + server.Url.TrimEnd('/') + "' && !localStorage.getItem('threadcells.app.locale')) " +
                    "localStorage.setItem('threadcells.app.locale','ru')");
            loading.Start();
            core.Navigate(server.Url);
        } catch (Exception ex) {
            LogFailure(ex);
            if (!exiting) ViewError();
        }
    }
}
