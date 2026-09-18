using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Windows.Forms;

internal sealed class TrayApplicationContext : ApplicationContext
{
    private readonly string root;
    private readonly string localUrl = "http://127.0.0.1:3210";
    private readonly NotifyIcon notifyIcon;
    private ToolStripMenuItem networkModeItem;
    private Process serverProcess;
    private bool ownsServer;
    private bool lanEnabled;

    public TrayApplicationContext()
    {
        root = Environment.GetEnvironmentVariable("IEOS_ROOT");
        if (String.IsNullOrWhiteSpace(root)) root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
        lanEnabled = LoadLanMode() && HasLanCertificate();

        if (!File.Exists(Path.Combine(root, "apps", "server", "dist", "main.js")))
        {
            ShowError("Build not found at " + root + ". Run pnpm run build first.");
            ExitThread();
            return;
        }

        if (!IsReady()) StartServer();
        if (!IsReady())
        {
            ShowError("IELTS Study did not become ready at " + CurrentUrl() + ".");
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
        networkModeItem = new ToolStripMenuItem();
        var exit = new ToolStripMenuItem("Exit");
        open.Click += delegate { OpenApp(); };
        networkModeItem.Click += delegate { ToggleLanMode(); };
        exit.Click += delegate { CloseApp(); };
        menu.Items.Add(open);
        menu.Items.Add(networkModeItem);
        menu.Items.Add(exit);
        menu.Opening += delegate { RefreshNetworkModeItem(); };
        RefreshNetworkModeItem();
        return menu;
    }

    private string CurrentUrl()
    {
        return lanEnabled ? "https://" + GetLanAddress() + ":3210" : localUrl;
    }

    private string LanModePath()
    {
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "IELTSCompass", "lan-mode.txt");
    }

    private bool LoadLanMode()
    {
        try { return File.Exists(LanModePath()) && File.ReadAllText(LanModePath()).Trim() == "1"; }
        catch { return false; }
    }

    private void SaveLanMode()
    {
        try
        {
            string path = LanModePath();
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            File.WriteAllText(path, lanEnabled ? "1" : "0");
        }
        catch { }
    }

    private bool HasLanCertificate()
    {
        return File.Exists(Path.Combine(root, "certs", "lan-key.pem")) && File.Exists(Path.Combine(root, "certs", "lan-cert.pem"));
    }

    private string GetLanAddress()
    {
        foreach (NetworkInterface nic in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (nic.OperationalStatus != OperationalStatus.Up || nic.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
            if (nic.NetworkInterfaceType != NetworkInterfaceType.Wireless80211 && nic.NetworkInterfaceType != NetworkInterfaceType.Ethernet) continue;
            foreach (UnicastIPAddressInformation item in nic.GetIPProperties().UnicastAddresses)
            {
                IPAddress address = item.Address;
                if (address.AddressFamily != AddressFamily.InterNetwork || IPAddress.IsLoopback(address)) continue;
                byte[] bytes = address.GetAddressBytes();
                if (bytes[0] == 10 || (bytes[0] == 192 && bytes[1] == 168) || (bytes[0] == 172 && bytes[1] >= 16 && bytes[1] <= 31)) return address.ToString();
            }
        }
        return "127.0.0.1";
    }

    private void RefreshNetworkModeItem()
    {
        if (networkModeItem == null) return;
        networkModeItem.Text = lanEnabled ? "Disable LAN (HTTPS)" : "Enable LAN (HTTPS)";
        networkModeItem.Checked = lanEnabled;
        networkModeItem.ToolTipText = lanEnabled ? CurrentUrl() : "Share on trusted private LAN only";
    }

    private void ToggleLanMode()
    {
        bool previous = lanEnabled;
        if (!lanEnabled && !HasLanCertificate())
        {
            ShowError("LAN HTTPS certificate missing. Expected certs\\lan-key.pem and certs\\lan-cert.pem.");
            return;
        }
        lanEnabled = !lanEnabled;
        StopServer();
        if (!IsReady()) StartServer();
        if (!IsReady())
        {
            lanEnabled = previous;
            StopServer();
            if (!IsReady()) StartServer();
            ShowError("Could not switch network mode. Check certificate and Windows Firewall Private rule.");
            return;
        }
        SaveLanMode();
        RefreshNetworkModeItem();
        OpenApp();
    }

    private bool IsReady()
    {
        try
        {
            var request = (HttpWebRequest)WebRequest.Create(CurrentUrl() + "/api/v1/health");
            request.Timeout = 1500;
            if (lanEnabled) request.ServerCertificateValidationCallback = delegate { return true; };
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
            startInfo.EnvironmentVariables["IEOS_HOST"] = lanEnabled ? "0.0.0.0" : "127.0.0.1";
            if (lanEnabled)
            {
                startInfo.EnvironmentVariables["IEOS_TLS_KEY_PATH"] = Path.Combine(root, "certs", "lan-key.pem");
                startInfo.EnvironmentVariables["IEOS_TLS_CERT_PATH"] = Path.Combine(root, "certs", "lan-cert.pem");
            }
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
        Process.Start(new ProcessStartInfo { FileName = CurrentUrl(), UseShellExecute = true });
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
