using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

// The UI mutex covers the whole window lifetime. Python separately serializes
// server operations so the CLI and installer can also manage headless sessions.
internal static class DesktopInstance {
    static string Key(string folder) {
        using (var sha = SHA256.Create()) {
            var bytes = Encoding.UTF8.GetBytes(Path.GetFullPath(folder).ToUpperInvariant());
            return @"Local\ThreadCells.Window." + BitConverter.ToString(sha.ComputeHash(bytes));
        }
    }

    static bool Acquire(Mutex mutex, int timeout) {
        try { return mutex.WaitOne(timeout); }
        catch (AbandonedMutexException) { return true; }
    }

    internal static bool CloseWindow(string folder) {
        string key = Key(folder);
        using (var close = new EventWaitHandle(false, EventResetMode.AutoReset, key + ".Close"))
        using (var mutex = new Mutex(false, key)) {
            if (!Acquire(mutex, 0)) {
                close.Set();
                if (!Acquire(mutex, 105000)) return false;
            }
            mutex.ReleaseMutex();
            return true;
        }
    }

    internal static int Run(ProcessStartInfo python, bool portable, string[] args) {
        string folder = python.EnvironmentVariables["CAO_HOME_DIR"];
        string key = Key(folder);
        int port = 9889;
        bool auto = false;
        for (int i = 0; i < args.Length; i++) {
            if (args[i] == "--autostart") auto = true;
            else if (args[i] != "--port" || ++i >= args.Length ||
                     !Int32.TryParse(args[i], out port) || port < 1 || port > 65535)
                throw new ArgumentException("Usage: ThreadCells.exe [--port 9889] [--autostart]");
        }
        using (var show = new EventWaitHandle(false, EventResetMode.AutoReset, key + ".Show"))
        using (var close = new EventWaitHandle(false, EventResetMode.AutoReset, key + ".Close"))
        using (var mutex = new Mutex(false, key)) {
            if (!Acquire(mutex, 0)) {
                if (!auto) show.Set();
                return 0;
            }
            try {
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Directory.CreateDirectory(folder);
                var settings = new DesktopSettings(folder, portable);
                var server = new DesktopServer(python, port, folder);
                using (var window = new DesktopWindow(server, settings, show, close)) {
                    Application.Run(window);
                }
                return 0;
            } finally { mutex.ReleaseMutex(); }
        }
    }
}

internal sealed class DesktopStatus {
    public DesktopStatus() { active = terminals = attention = completed = requests = -1; }
    public int pid { get; set; }
    public int recovery { get; set; }
    public int active { get; set; }
    public int attention { get; set; }
    public int completed { get; set; }
    public int requests { get; set; }
    public int terminals { get; set; }
}

internal sealed class DesktopServer {
    readonly ProcessStartInfo command;
    readonly string prefix;
    readonly int requested;
    public readonly string Folder;
    public int Port { get; private set; }
    public int Pid { get; private set; }
    public string Url { get { return "http://127.0.0.1:" + Port + "/"; } }

    public DesktopServer(ProcessStartInfo python, int port, string folder) {
        command = python;
        command.RedirectStandardOutput = true;
        command.RedirectStandardError = true;
        command.StandardErrorEncoding = Encoding.UTF8;
        prefix = command.Arguments;
        requested = Port = port;
        Folder = folder;
    }

    string Execute(string action) {
        command.Arguments = prefix + " " + action;
        using (var proc = Process.Start(command)) {
            var error = proc.StandardError.ReadToEndAsync();
            string output = proc.StandardOutput.ReadToEnd();
            proc.WaitForExit();
            if (proc.ExitCode != 0) throw new InvalidOperationException(error.Result.Trim());
            return output.Trim();
        }
    }

    public DesktopStatus Start() {
        string output = Execute("--port " + requested);
        Port = Int32.Parse(output);
        var json = new JavaScriptSerializer();
        var record = json.Deserialize<DesktopStatus>(File.ReadAllText(Path.Combine(Folder, "desktop-server.json")));
        Pid = record.pid;
        return Status();
    }

    public void Stop() {
        if (Pid > 0) Execute("--stop --expected-pid " + Pid);
        Pid = 0;
    }

    public DesktopStatus Status() {
        if (Pid <= 0) throw new InvalidOperationException("No desktop server attached.");
        var request = (HttpWebRequest)WebRequest.Create(Url + "desktop/status");
        request.Proxy = null;
        request.Timeout = request.ReadWriteTimeout = 2000;
        request.AllowAutoRedirect = false;
        using (var response = (HttpWebResponse)request.GetResponse())
        using (var reader = new StreamReader(response.GetResponseStream())) {
            if (response.ContentLength < 1 || response.ContentLength > 4096)
                throw new InvalidDataException("Invalid desktop status length.");
            var data = new JavaScriptSerializer { MaxJsonLength = 4096 }.Deserialize<DesktopStatus>(reader.ReadToEnd());
            if (response.StatusCode != HttpStatusCode.OK || data == null || data.pid <= 0 || data.pid != Pid ||
                data.active < 0 || data.terminals < 0 || data.attention < 0 || data.requests < 0 || data.completed < 0)
                throw new InvalidDataException("The local server changed.");
            return data;
        }
    }
}
