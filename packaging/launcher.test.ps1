$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot 'IELTSCompass.cs'
$sourceText = [IO.File]::ReadAllText($source)
$batch = Join-Path (Split-Path $PSScriptRoot -Parent) 'start-ielts.bat'
$cscCandidates = @(
  "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe",
  "$env:WINDIR\Microsoft.NET\Framework\v4.0.30319\csc.exe"
)
$csc = $cscCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $csc) { throw 'Windows .NET Framework csc.exe not found.' }

$testRoot = Join-Path ([IO.Path]::GetTempPath()) "ieos-launcher-test-$([guid]::NewGuid().ToString('N'))"
New-Item -ItemType Directory -Path $testRoot | Out-Null

try {
  $harnessPath = Join-Path $testRoot 'LauncherTestHarness.cs'
  @'
using System;
using System.IO;

internal static class LauncherTestHarness
{
    private static void AssertEqual(string actual, string expected)
    {
        if (actual != expected) throw new Exception("Expected " + expected + ", got " + actual + ".");
    }

    private static void AssertThrows(Action action, string message)
    {
        try { action(); }
        catch (Exception error)
        {
            if (error.Message.Contains(message)) return;
            throw new Exception("Expected error containing " + message + ", got " + error.Message + ".");
        }
        throw new Exception("Expected error containing " + message + ".");
    }

    private static int Main(string[] args)
    {
        string root = args[0];
        AssertEqual(LauncherConfiguration.ResolveServerUrl(root, null, null, null), "http://127.0.0.1:3210");
        AssertEqual(LauncherConfiguration.ResolveServerUrl(root, "4321", null, null), "http://127.0.0.1:4321");

        string keyPath = Path.Combine(root, "key.pem");
        string certPath = Path.Combine(root, "cert.pem");
        File.WriteAllText(keyPath, "test private key");
        File.WriteAllText(certPath, "test certificate");
        AssertEqual(LauncherConfiguration.ResolveServerUrl(root, "4431", keyPath, certPath), "https://127.0.0.1:4431");
        AssertThrows(() => LauncherConfiguration.ResolveServerUrl(root, "3210", keyPath, null), "must be set together");
        AssertThrows(() => LauncherConfiguration.ResolveServerUrl(root, "3210", Path.Combine(root, "missing-key.pem"), certPath), "TLS key file not found");
        AssertThrows(() => LauncherConfiguration.ResolveServerUrl(root, "3210", keyPath, Path.Combine(root, "missing-cert.pem")), "TLS certificate file not found");

        foreach (string port in new[] { "", "0", "65536", "3210.5", "invalid" })
            AssertThrows(() => LauncherConfiguration.ResolveServerUrl(root, port, null, null), "PORT must be an integer between 1 and 65535.");

        Console.WriteLine("PASS: launcher URL resolver");
        return 0;
    }
}
'@ | Set-Content -LiteralPath $harnessPath -Encoding Ascii

  $assemblyPath = Join-Path $testRoot 'launcher-tests.exe'
  & $csc /nologo /target:exe /main:LauncherTestHarness "/out:$assemblyPath" /reference:System.dll /reference:System.Drawing.dll /reference:System.Windows.Forms.dll $source $harnessPath
  if ($LASTEXITCODE -ne 0) { throw "Launcher C# compilation failed: $LASTEXITCODE" }
  & $assemblyPath $testRoot
  if ($LASTEXITCODE -ne 0) { throw "Launcher resolver checks failed: $LASTEXITCODE" }

  if ($sourceText -notmatch 'WebRequest\.Create\(currentUrl \+ "/api/v1/health"\)') { throw 'Readiness check does not use resolved launcher URL.' }
  if (([regex]::Matches($sourceText, 'FileName\s*=\s*currentUrl')).Count -ne 2) { throw 'Tray open and second-instance launch do not both use resolved launcher URL.' }
  if ($sourceText -notmatch 'new TrayApplicationContext\(root, currentUrl\)') { throw 'Tray context does not receive resolved launcher URL.' }
  if ($sourceText -match 'ServerCertificateValidationCallback') { throw 'Launcher disables HTTPS certificate validation.' }

  $fakePnpm = Join-Path $testRoot 'pnpm.cmd'
  @'
@echo off
if /i "%1"=="run" if /i "%2"=="build" exit /b 0
if /i "%1"=="start" echo SCHEMA_PREFLIGHT_FAILURE_FOR_TEST
if /i "%1"=="start" exit /b 37
exit /b 2
'@ | Set-Content -LiteralPath $fakePnpm -Encoding Ascii

  $processInfo = New-Object Diagnostics.ProcessStartInfo
  $processInfo.FileName = $env:ComSpec
  $processInfo.Arguments = '/d /c "' + $batch + '"'
  $processInfo.UseShellExecute = $false
  $processInfo.CreateNoWindow = $true
  $processInfo.RedirectStandardOutput = $true
  $processInfo.RedirectStandardError = $true
  $processInfo.EnvironmentVariables['PATH'] = "$testRoot;$env:PATH"
  $process = New-Object Diagnostics.Process
  $process.StartInfo = $processInfo
  if (-not $process.Start()) { throw 'Could not launch start-ielts.bat with fake pnpm.' }
  $stdout = $process.StandardOutput.ReadToEnd()
  $stderr = $process.StandardError.ReadToEnd()
  $process.WaitForExit()
  if ($process.ExitCode -ne 37) { throw "Batch did not preserve startup exit code 37; got $($process.ExitCode). stdout=$stdout stderr=$stderr" }
  if ($stdout -notmatch 'SCHEMA_PREFLIGHT_FAILURE_FOR_TEST') { throw "Batch did not surface schema preflight message. stdout=$stdout stderr=$stderr" }

  Write-Output 'PASS: launcher URL resolution, validation, second-instance URL wiring, and batch preflight error passthrough'
} finally {
  if (Test-Path -LiteralPath $testRoot) { Remove-Item -LiteralPath $testRoot -Recurse -Force }
}
