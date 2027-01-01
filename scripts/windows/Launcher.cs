// Thin native entry points. Compile with the inbox .NET Framework C# compiler.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Windows.Forms;

internal static class Launcher {
    // Reconstruct one argv element using Windows' backslash-before-quote rules.
    private static string Quote(string value) {
        var output = new StringBuilder("\"");
        int slashes = 0;
        foreach (char c in value) {
            if (c == '\\') { ++slashes; continue; }
            if (c == '"') output.Append('\\', slashes + 1);
            output.Append('\\', slashes).Append(c);
            slashes = 0;
        }
        return output.Append('\\', 2 * slashes).Append('"').ToString();
    }

    [STAThread]
    private static int Main(string[] args) {
        string executable = Application.ExecutablePath;
        string app = Path.GetDirectoryName(executable);
        string module = "cli_agent_orchestrator.windows_desktop";
#if DESKTOP
        bool desktop = true;
#else
        bool desktop = false;
        app = Directory.GetParent(app).FullName;
        string filename = Path.GetFileNameWithoutExtension(executable);
        module = filename.EndsWith("-mcp-server", StringComparison.OrdinalIgnoreCase)
            ? "cli_agent_orchestrator.mcp_server.server"
            : filename.EndsWith("-server", StringComparison.OrdinalIgnoreCase)
            ? "cli_agent_orchestrator.api.main" : "cli_agent_orchestrator.cli.main";
#endif
        try {
            string runtime = Path.Combine(app, "runtime");
            string bin = Path.Combine(app, "bin");
            var arguments = new List<string> { "-I", "-X", "utf8", "-u", "-B", "-m", module };
#if DESKTOP
            string desktopCommand = String.Join(" ", arguments) + " --quiet --no-browser";
#endif
            foreach (var arg in args) arguments.Add(Quote(arg));
            var child = new ProcessStartInfo(Path.Combine(runtime, "python.exe"), String.Join(" ", arguments));
            child.UseShellExecute = false;
            child.CreateNoWindow = desktop;
            if (desktop) child.WorkingDirectory = app;
            var env = child.EnvironmentVariables;
            string root = Directory.GetParent(app).FullName;
            // A damaged portable installation must never fall back to user state.
            bool portable = File.Exists(Path.Combine(root, "portable.ini"));
            var metadata = File.ReadAllLines(Path.Combine(root, "install.ini"));
            if (Array.IndexOf(metadata, portable ? "Mode=portable" : "Mode=user") < 0)
                throw new InvalidDataException("ThreadCells installation details are missing or inconsistent. Restore the installation before continuing.");
            if (desktop || String.IsNullOrEmpty(env["CAO_HOME_DIR"])) {
                env["CAO_HOME_DIR"] = portable
                    ? Path.Combine(root, "ThreadCellsData")
                    : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                   "ThreadCells", "State");
            }
            if (desktop || String.IsNullOrEmpty(env["THREADCELLS_MCP_SERVER_COMMAND"]))
                env["THREADCELLS_MCP_SERVER_COMMAND"] = Path.Combine(bin, "threadcells-mcp-server.exe");
            string path = env["PATH"] ?? "";
            if (!path.StartsWith(bin + ";", StringComparison.OrdinalIgnoreCase))
                env["PATH"] = bin + ";" + runtime + ";" + path;
#if DESKTOP
            if (Array.IndexOf(args, "--stop") >= 0) {
                if (!DesktopInstance.CloseWindow(env["CAO_HOME_DIR"])) return 1;
            } else if (Array.IndexOf(args, "--no-browser") < 0 &&
                       Array.IndexOf(args, "--quiet") < 0 && Array.IndexOf(args, "--help") < 0) {
                child.Arguments = desktopCommand;
                return DesktopInstance.Run(child, portable, args);
            }
#endif
            using (Process running = Process.Start(child)) {
                running.WaitForExit();
                return running.ExitCode;
            }
        } catch (Exception error) {
            if (desktop && Array.IndexOf(args, "--quiet") < 0)
                MessageBox.Show(error.Message, "ThreadCells", MessageBoxButtons.OK, MessageBoxIcon.Error);
            else Console.Error.WriteLine(error.Message);
            return 1;
        }
    }
}
