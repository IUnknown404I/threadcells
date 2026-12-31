// Drive only a disposable NSIS test package on a private, non-input desktop.
// No user windows, global input or real ThreadCells executables are involved.
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class InstallerDialog {
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
    struct Startup {
        public int size;
        public string reserved, desktop, title;
        public int x, y, width, height, cols, rows, fill, flags;
        public short show, reserved2;
        public IntPtr data, stdin, stdout, stderr;
    }

    struct Child { public IntPtr process, thread; public int pid, tid; }
    struct Rect { public int x, y, right, bottom; }
    delegate bool Callback(IntPtr hwnd, IntPtr data);

    [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern IntPtr CreateDesktop(string name, IntPtr device, IntPtr mode, int flags, int mask, IntPtr security);
    [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desk);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll", SetLastError=true)] static extern bool SetThreadDesktop(IntPtr desk);
    [DllImport("user32.dll")] static extern bool EnumDesktopWindows(IntPtr desk, Callback call, IntPtr extra);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, Callback call, IntPtr extra);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr hwnd);
    [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr hwnd, out int pid);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out Rect r);
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr hwnd, IntPtr dc, int options);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hwnd, int id, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern IntPtr GetDlgItem(IntPtr hwnd, int index);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern int GetClassName(IntPtr hwnd, StringBuilder result, int limit);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern IntPtr SendMessage(IntPtr hwnd, int id, IntPtr w, IntPtr l);
    [DllImport("user32.dll", CharSet=CharSet.Unicode, EntryPoint="SendMessageW")]
    static extern IntPtr ReadText(IntPtr hwnd, int id, IntPtr w, StringBuilder result);
    [DllImport("user32.dll", CharSet=CharSet.Unicode, EntryPoint="SendMessageW")]
    static extern IntPtr SetText(IntPtr hwnd, int id, IntPtr w, string text);
    [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)]
    static extern bool CreateProcess(string app, string line, IntPtr process, IntPtr thread, bool inherit,
                                     int flags, IntPtr env, string cwd, ref Startup startup, out Child info);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll")] static extern int WaitForSingleObject(IntPtr obj, int timeout);
    [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr proc, out int exit);
    [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr proc, int exit);

    static readonly IntPtr Zero = IntPtr.Zero;
    static IntPtr desktop;
    static Child child;
    static string screenshots;

    static string ClassName(IntPtr hwnd) {
        var name = new StringBuilder(128);
        GetClassName(hwnd, name, name.Capacity);
        return name.ToString();
    }

    static string Text(IntPtr hwnd) {
        var value = new StringBuilder(2048);
        ReadText(hwnd, 0x000D, (IntPtr)value.Capacity, value); // WM_GETTEXT
        return value.ToString();
    }

    static IntPtr Control(IntPtr parent, string type, string text=null) {
        var result = Zero;
        EnumChildWindows(parent, delegate(IntPtr hwnd, IntPtr unused) {
            if (IsWindowVisible(hwnd) && ClassName(hwnd) == type && (text == null || Text(hwnd) == text)) {
                result = hwnd;
                return false;
            }
            return true;
        }, Zero);
        return result;
    }

    static IntPtr Wait(Func<IntPtr, bool> matches, string step) {
        var timer = Stopwatch.StartNew();
        while (timer.ElapsedMilliseconds < 9000) {
            var result = Zero;
            EnumDesktopWindows(desktop, delegate(IntPtr hwnd, IntPtr unused) {
                int pid;
                GetWindowThreadProcessId(hwnd, out pid);
                if (pid == child.pid && IsWindowVisible(hwnd) && matches(hwnd)) {
                    result = hwnd;
                    return false;
                }
                return true;
            }, Zero);
            if (result != Zero) return result;
            Thread.Sleep(50);
        }
        throw new Exception("Missing test wizard screen: " + step);
    }

    static void Capture(IntPtr hwnd, string page) {
        Thread.Sleep(160);
        Console.WriteLine("=== " + page + " ===");
        Console.WriteLine(Text(hwnd));
        EnumChildWindows(hwnd, delegate(IntPtr item, IntPtr unused) {
            if (IsWindowVisible(item) && (ClassName(item) == "Static" || ClassName(item) == "Button"))
                Console.WriteLine(Text(item));
            return true;
        }, Zero);
        if (screenshots == "") return;
        Rect r;
        GetWindowRect(hwnd, out r);
        using (var bmp = new Bitmap(r.right-r.x, r.bottom-r.y, PixelFormat.Format24bppRgb)) {
            using (var graphics = Graphics.FromImage(bmp)) {
                var dc = graphics.GetHdc();
                try {
                    if (!PrintWindow(hwnd, dc, 2)) throw new Exception("Cannot render the test wizard");
                    SendMessage(hwnd, 0x317, dc, new IntPtr(30)); // WM_PRINT
                } finally { graphics.ReleaseHdc(dc); }
            }
            bmp.Save(screenshots + "-" + page + ".png", ImageFormat.Png);
        }
    }

    static void Next(IntPtr hwnd) {
        if (!IsWindowEnabled(GetDlgItem(hwnd, 1))) throw new Exception("Next is disabled");
        PostMessage(hwnd, 0x111, new IntPtr(1), Zero); // WM_COMMAND, IDOK
    }

    static void Install(string target, int choice, int expected, bool error, bool captureOnly) {
        var selector = Wait(w => Control(w, "ComboBox") != Zero, "language");
        var combo = Control(selector, "ComboBox");
        int count = (int)SendMessage(combo, 0x146, Zero, Zero); // CB_GETCOUNT
        for (int i = 0; i < count; ++i) {
            var label = new StringBuilder(256);
            ReadText(combo, 0x148, (IntPtr)i, label);
            Console.WriteLine("Option " + i + ": " + label);
        }
        int current = (int)SendMessage(combo, 0x147, Zero, Zero);
        Console.WriteLine("Selected: " + current);
        Capture(selector, "language");
        if (count != 7 || current != expected) throw new Exception("Wrong language choices or default");
        if ((int)SendMessage(combo, 0x14E, (IntPtr)choice, Zero) != choice)
            throw new Exception("Selection failed");
        Next(selector);
        var main = Wait(w => w != selector && Control(w, "Static") != Zero, "welcome");
        Capture(main, "welcome");
        Next(main);
        Wait(w => w == main && Control(w, "Edit", target) != Zero, "isolated destination");
        if (captureOnly) {
            const string example = @"C:\Apps\ThreadCells";
            var folder = Control(main, "Edit", target);
            SetText(folder, 0x000C, Zero, example); // WM_SETTEXT
            SendMessage(folder, 0x00B1, Zero, Zero); // EM_SETSEL
            SendMessage(main, 0x0028, GetDlgItem(main, 1), (IntPtr)1); // WM_NEXTDLGCTL
            if (Text(folder) != example || Control(main, "Edit", example) == Zero)
                throw new Exception("Unexpected destination in the documentation screenshot");
            Capture(main, "directory");
            return; // Never click Install, even for a test package.
        }
        Capture(main, "directory");
        Next(main);
        if (error) {
            var alert = Wait(w => w != main && Control(w, "Button") != Zero, "installation error");
            Capture(alert, "error");
            PostMessage(alert, 0x10, Zero, Zero); // WM_CLOSE
            return;
        }
        Wait(w => w == main && IsWindowEnabled(GetDlgItem(w, 1)) &&
                  Control(w, "Edit", target) == Zero && Control(w, "Button") != Zero, "finish");
        Capture(main, "finish");
        // Disable the optional launch even though the package contains a no-op stub.
        EnumChildWindows(main, delegate(IntPtr item, IntPtr unused) {
            if (IsWindowVisible(item) && ClassName(item) == "Button" &&
                (int)SendMessage(item, 0xF0, Zero, Zero) == 1)
                SendMessage(item, 0xF1, Zero, Zero);
            return true;
        }, Zero);
        Next(main);
    }

    static void Uninstall(string target) {
        var main = Wait(w => Control(w, "Static") != Zero, "uninstall");
        Capture(main, "uninstall");
        Next(main);
        Wait(w => w == main && !File.Exists(Path.Combine(target, "app", "ThreadCells.exe")) &&
             IsWindowEnabled(GetDlgItem(w, 1)), "uninstall complete");
        Next(main);
    }

    static int Run(string[] args, string name) {
        string target = Path.GetFullPath(args[0]);
        bool uninstall = args[1] == "uninstall";
        bool error = args[1] == "error";
        bool captureOnly = args[1] == "capture";
        if (!target.StartsWith(Environment.CurrentDirectory + Path.DirectorySeparatorChar,
                               StringComparison.OrdinalIgnoreCase) ||
            !File.Exists("WizardTest.exe") ||
            (uninstall && !File.Exists(Path.Combine(target, "portable.ini"))))
            throw new Exception("Expected an isolated wizard target");
        var setup = uninstall ? Path.Combine(target, "Uninstall.exe") : Path.GetFullPath("WizardTest.exe");
        string line = "\"" + setup + "\"" + (uninstall ? " _?=" : " /PORTABLE /D=") + target;
        var info = new Startup();
        info.size = Marshal.SizeOf(info);
        info.desktop = name;
        if (!CreateProcess(null, line, Zero, Zero, false, 0, Zero, Environment.CurrentDirectory,
                           ref info, out child)) throw new Win32Exception();
        try {
            if (uninstall) Uninstall(target);
            else Install(target, int.Parse(args[2]), int.Parse(args[3]), error, captureOnly);
            if (error || captureOnly) return 0;
            if (WaitForSingleObject(child.process, 8000) != 0)
                throw new Exception("The test wizard did not finish");
            int status;
            if (!GetExitCodeProcess(child.process, out status)) throw new Win32Exception();
            return status;
        } finally {
            if (WaitForSingleObject(child.process, 0) != 0)
                TerminateProcess(child.process, 1);
            WaitForSingleObject(child.process, 5000);
            CloseHandle(child.process);
            CloseHandle(child.thread);
        }
    }

    public static int Main(string[] args) {
        Console.OutputEncoding = new UTF8Encoding(false);
        screenshots = args.Length > 4 ? args[4] : "";
        bool probe = args.Length == 1 && args[0] == "--probe";
        string name = "TC-Wizard-" + Guid.NewGuid().ToString("N");
        SetProcessDPIAware();
        // READOBJECTS, CREATEWINDOW, ENUMERATE, WRITEOBJECTS. Never switch desktops.
        desktop = CreateDesktop(name, Zero, Zero, 0, 0x00C3, Zero);
        try {
            if (desktop == Zero || !SetThreadDesktop(desktop)) {
                int code = Marshal.GetLastWin32Error();
                // Some service accounts have no permission to create desktops.
                if (probe && (code == 5 || code == 1459)) return 77;
                throw new Win32Exception(code);
            }
            if (probe) return 0;
            return Run(args, name);
        } catch (Exception error) {
            Console.Error.WriteLine(error.Message);
            return 1;
        } finally { if (desktop != Zero) CloseDesktop(desktop); }
    }
}
