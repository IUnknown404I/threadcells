using System;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed partial class DesktopWindow {
    bool pickingProject;

    void EnableProjectPicker(WebView2 target, CoreWebView2 core) {
        // Top-level documents only. Never send a selected path into a new document.
        int navigation = 0;
        core.NavigationStarting += delegate { navigation++; };
        core.WebMessageReceived += delegate(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
            Uri source;
            if (target != view || exiting || pickingProject ||
                !Uri.TryCreate(e.Source, UriKind.Absolute, out source) || !Local(source)) return;
            string request;
            try { request = e.TryGetWebMessageAsString(); }
            catch (ArgumentException) { return; }
            const string prefix = "project-folder:";
            Guid id;
            if (request == null || !request.StartsWith(prefix, StringComparison.Ordinal) ||
                !Guid.TryParseExact(request.Substring(prefix.Length), "D", out id)) return;
            int document = navigation;
            pickingProject = true;
            // WebView2 does not support nested modal loops inside its event handlers.
            BeginInvoke(new Action(delegate {
                try {
                    if (view != target || exiting || navigation != document) return;
                    string path = null;
                    bool failed = false;
                    try { path = ProjectFolderDialog.Pick(Handle); }
                    catch (Exception ex) { LogFailure(ex); failed = true; }
                    if (view != target || exiting || navigation != document) return;
                    core.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new {
                        projectFolderRequest = request, path, failed
                    }));
                } catch (Exception ex) { LogFailure(ex); }
                finally { pickingProject = false; }
            }));
        };
    }
}

// .NET Framework's FolderBrowserDialog uses the legacy tree view.
// Use the Windows Common Item Dialog for the Explorer address bar and Quick Access.
internal static class ProjectFolderDialog {
    [ComImport, Guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7")]
    class FileOpenDialog {}

    // IFileDialog slots in shell item order through GetResult.
    [ComImport, Guid("42F85136-DB7E-439C-85F1-E4075D135FC8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IFileDialog {
        [PreserveSig] int Show(IntPtr owner);
        void SetFileTypes(); void SetFileTypeIndex(); void GetFileTypeIndex();
        void Advise(); void Unadvise();
        void SetOptions(uint flags);
        void GetOptions(out uint flags);
        void SetDefaultFolder(); void SetFolder(); void GetFolder(); void GetCurrentSelection();
        void SetFileName(); void GetFileName(); void SetTitle(); void SetOkButtonLabel();
        void SetFileNameLabel();
        void GetResult(out IShellItem item);
    }

    [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItem {
        void BindToHandler(); void GetParent();
        void GetDisplayName(uint format, [MarshalAs(UnmanagedType.LPWStr)] out string name);
    }

    internal static string Pick(IntPtr owner) {
        const uint pickFolders = 0x20, forceFileSystem = 0x40, pathMustExist = 0x800,
            dontAddToRecent = 0x2000000, fileSystemPath = 0x80058000;
        var dialog = (IFileDialog)new FileOpenDialog();
        IShellItem item = null;
        try {
            uint options;
            dialog.GetOptions(out options);
            dialog.SetOptions(options | pickFolders | forceFileSystem | pathMustExist | dontAddToRecent);
            int result = dialog.Show(owner);
            if (result == unchecked((int)0x800704C7)) return null; // User cancelled
            Marshal.ThrowExceptionForHR(result);
            dialog.GetResult(out item);
            string path;
            item.GetDisplayName(fileSystemPath, out path);
            return path;
        } finally {
            if (item != null) Marshal.ReleaseComObject(item);
            Marshal.ReleaseComObject(dialog);
        }
    }
}
