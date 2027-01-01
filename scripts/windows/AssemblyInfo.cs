using System.Reflection;
using System.Runtime.Versioning;

[assembly: AssemblyTitle("ThreadCells")]
[assembly: AssemblyProduct("ThreadCells")]
// The standalone compiler does not infer the target framework from app.config.
// WinForms reads this attribute before opting in to PerMonitorV2 scaling.
[assembly: TargetFramework(".NETFramework,Version=v4.8")]
