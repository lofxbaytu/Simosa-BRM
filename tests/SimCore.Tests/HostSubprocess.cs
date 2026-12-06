using System.Diagnostics;
using Xunit;

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// 以本測試所用的 dotnet 啟動已建置的主控程序(build/bin/SimCore.Host/&lt;組態&gt;/net8.0/SimosaBRM.SimCore.Host.dll;本測試專案引用 SimCore.Host,建置測試時一併建置)。
/// 第四十輪的 --replay 判讀與 --self-check 測試共用。逾時上限 120 s 只是防止卡死(平常 1–2 s;不是量牆上時間的判定)。
/// </summary>
internal static class HostSubprocess
{
    public sealed record Result(int ExitCode, string Stdout, string Stderr)
    {
        public string[] Lines => Stdout.Replace("\r\n", "\n").Split('\n');
        public override string ToString() => $"結束碼 {ExitCode}\n--- stdout\n{Stdout}\n--- stderr\n{Stderr}";
    }

    public static string HostDll()
    {
        var baseDir = AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        var config = new DirectoryInfo(baseDir).Parent?.Name ?? "Release";
        var found = new[] { config, "Release", "Debug" }
            .Select(c => Path.Combine(TestData.Root, "build", "bin", "SimCore.Host", c, "net8.0", "SimosaBRM.SimCore.Host.dll"))
            .FirstOrDefault(File.Exists);
        Assert.True(found is not null, "找不到 SimosaBRM.SimCore.Host.dll(本測試專案引用 SimCore.Host,應該已一併建置)");
        return found!;
    }

    private static string DotnetExe()
    {
        var self = Process.GetCurrentProcess().MainModule?.FileName;
        if (self is not null && Path.GetFileNameWithoutExtension(self).Equals("dotnet", StringComparison.OrdinalIgnoreCase)) return self;
        var root = System.Environment.GetEnvironmentVariable("DOTNET_ROOT");
        if (root is not null && File.Exists(Path.Combine(root, "dotnet"))) return Path.Combine(root, "dotnet");
        return "dotnet";
    }

    public static Result Run(IEnumerable<string> args, IReadOnlyDictionary<string, string?>? env = null)
    {
        var psi = new ProcessStartInfo(DotnetExe())
        {
            WorkingDirectory = TestData.Root,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = System.Text.Encoding.UTF8,
            StandardErrorEncoding = System.Text.Encoding.UTF8,
            UseShellExecute = false,
        };
        psi.ArgumentList.Add(HostDll());
        foreach (var a in args) psi.ArgumentList.Add(a);
        if (env is not null)
            foreach (var (k, v) in env)
                if (v is null) psi.Environment.Remove(k); else psi.Environment[k] = v;
        using var p = Process.Start(psi)!;
        var stdout = p.StandardOutput.ReadToEndAsync();
        var stderr = p.StandardError.ReadToEndAsync();
        if (!p.WaitForExit(120_000))
        {
            try { p.Kill(entireProcessTree: true); } catch (InvalidOperationException) { }
            Assert.Fail("主控程序 120 s 內未結束");
        }
        p.WaitForExit();
#pragma warning disable xUnit1031 // 子程序已結束,讀完輸出
        return new Result(p.ExitCode, stdout.Result, stderr.Result);
#pragma warning restore xUnit1031
    }
}
