using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Windows.Forms;

internal sealed class TrayApplicationContext : ApplicationContext
{
    private readonly string root;
    private readonly string url = "http://127.0.0.1:3210";
    private readonly NotifyIcon notifyIcon;
    private Process serverProcess;
    private bool ownsServer;

    public TrayApplicationContext()
    {
        root = Environment.GetEnvironmentVariable("IEOS_ROOT");
        if (String.IsNullOrWhiteSpace(root)) root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');

        if (!File.Exists(Path.Combine(root, "apps", "server", "dist", "main.js")))
        {
            ShowError("Build not found at " + root + ". Run pnpm run build first.");
            ExitThread();
            return;
        }

        if (!IsReady()) StartServer();
        if (!IsReady())
        {
            ShowError("IELTS Study did not become ready at " + url + ".");
            StopServer();
            ExitThread();
            return;
        }

        string iconPath = Path.Combine(root, "packaging", "ielts-study.ico");
        Icon icon = File.Exists(iconPath) ? new Icon(iconPath) : SystemIcons.Application;
        notifyIcon = new NotifyIcon
        {
            Icon = icon,
            Text = "IELTS Study",
            Visible = true,
            ContextMenuStrip = BuildMenu()
        };
        notifyIcon.DoubleClick += delegate { OpenApp(); };
        OpenApp();
    }

    private ContextMenuStrip BuildMenu()
    {
        var menu = new ContextMenuStrip();
        var open = new ToolStripMenuItem("Open");
        var exit = new ToolStripMenuItem("Exit");
        open.Click += delegate { OpenApp(); };
        exit.Click += delegate { CloseApp(); };
        menu.Items.Add(open);
        menu.Items.Add(exit);
        return menu;
    }

    private bool IsReady()
    {
        try
        {
            var request = (HttpWebRequest)WebRequest.Create(url + "/api/v1/health");
            request.Timeout = 1500;
            using (var response = (HttpWebResponse)request.GetResponse())
            using (var reader = new StreamReader(response.GetResponseStream()))
            {
                return response.StatusCode == HttpStatusCode.OK && reader.ReadToEnd().Contains("\"ok\"");
            }
        }
        catch
        {
            return false;
        }
    }

    private void StartServer()
    {
        try
        {
            string serverMain = Path.Combine(root, "apps", "server", "dist", "main.js");
            string stagedNode = Path.Combine(root, "runtime", "node", "node.exe");
            bool useStagedNode = File.Exists(stagedNode);
            var startInfo = new ProcessStartInfo
            {
                FileName = useStagedNode ? stagedNode : "cmd.exe",
                Arguments = useStagedNode ? "\"" + serverMain + "\"" : "/d /c pnpm start",
                WorkingDirectory = root,
                CreateNoWindow = true,
                UseShellExecute = false,
                WindowStyle = ProcessWindowStyle.Hidden
            };
            startInfo.EnvironmentVariables["IEOS_ROOT"] = root;
            string bundledPython = Path.Combine(root, "runtime", "python", "python.exe");
            string bundledModel = Path.Combine(root, "runtime", "whisper-base");
            if (File.Exists(bundledPython)) startInfo.EnvironmentVariables["IEOS_PYTHON"] = bundledPython;
            if (Directory.Exists(bundledModel)) startInfo.EnvironmentVariables["STT_MODEL_PATH"] = bundledModel;
            serverProcess = Process.Start(startInfo);
            ownsServer = true;
            for (int attempt = 0; attempt < 80 && !IsReady(); attempt++) System.Threading.Thread.Sleep(250);
        }
        catch (Exception error)
        {
            ShowError("Could not start IELTS Study: " + error.Message);
        }
    }

    private void OpenApp()
    {
        Process.Start(new ProcessStartInfo { FileName = url, UseShellExecute = true });
    }

    private void StopServer()
    {
        if (ownsServer && serverProcess != null && !serverProcess.HasExited)
        {
            Process.Start(new ProcessStartInfo
            {
                FileName = "taskkill.exe",
                Arguments = "/PID " + serverProcess.Id + " /T /F",
                CreateNoWindow = true,
                UseShellExecute = false,
                WindowStyle = ProcessWindowStyle.Hidden
            }).WaitForExit(3000);
        }
    }

    private void CloseApp()
    {
        notifyIcon.Visible = false;
        notifyIcon.Dispose();
        StopServer();
        ExitThread();
    }

    private static void ShowError(string message)
    {
        MessageBox.Show(message, "IELTS Study", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }
}

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        bool created;
        using (var mutex = new System.Threading.Mutex(true, "Local\\IELTSStudyTray", out created))
        {
            if (!created)
            {
                Process.Start(new ProcessStartInfo { FileName = "http://127.0.0.1:3210", UseShellExecute = true });
                return;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new TrayApplicationContext());
        }
    }
}
