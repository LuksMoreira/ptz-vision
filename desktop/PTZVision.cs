using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("PTZ Vision")]
[assembly: AssemblyDescription("Controle de câmeras PTZ para Windows")]
[assembly: AssemblyProduct("PTZ Vision")]
[assembly: AssemblyVersion("1.8.0.0")]

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var window = new VisionWindow()) Application.Run(window);
    }
}

internal sealed class VisionWindow : Form
{
    private readonly Uri origin = new Uri("http://127.0.0.1:" + Port() + "/");
    private readonly WebView2 webview;
    private readonly Label status;
    private readonly Timer monitor = new Timer { Interval = 4000 };
    private Process ownedService;
    private bool closing;
    private bool busy;
    private bool offline;
    private Rectangle boundsBeforeFullscreen;
    private FormWindowState stateBeforeFullscreen;
    private FormBorderStyle borderBeforeFullscreen;

    public VisionWindow()
    {
        Text = "PTZ Vision";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(1010, 700);
        MinimumSize = new Size(360, 440);
        BackColor = Color.FromArgb(23, 30, 43);
        status = new Label {
            Text = "Iniciando PTZ Vision…",
            TextAlign = ContentAlignment.MiddleCenter,
            ForeColor = Color.FromArgb(227, 239, 242),
            Dock = DockStyle.Fill,
            Font = new Font("Segoe UI", 12),
            Padding = new Padding(22)
        };
        webview = new WebView2 { Dock = DockStyle.Fill, Visible = false, DefaultBackgroundColor = BackColor };
        Controls.Add(webview);
        Controls.Add(status);
        Shown += async (sender, args) => await Initialize();
        monitor.Tick += async (sender, args) => await CheckConnection();
    }

    private static int Port()
    {
        int port;
        return int.TryParse(Environment.GetEnvironmentVariable("PTZ_VISION_PORT"), out port) &&
            port > 0 && port <= 65535 ? port : 8758;
    }

    private HttpWebRequest Request(string path, string method)
    {
        var request = (HttpWebRequest)WebRequest.Create(new Uri(origin, path));
        request.Method = method;
        request.Proxy = null;
        request.AllowAutoRedirect = false;
        request.Timeout = 600;
        request.ReadWriteTimeout = 600;
        return request;
    }

    private bool IsHealthy()
    {
        try
        {
            using (var response = (HttpWebResponse)Request("health", "GET").GetResponse())
                return response.StatusCode == HttpStatusCode.NoContent && response.Headers["X-PTZ-Vision"] == "1";
        }
        catch (WebException) { return false; }
    }

    private void StartService()
    {
        if (ownedService != null)
        {
            if (!ownedService.HasExited) return;
            ownedService.Dispose();
        }
        var directory = AppDomain.CurrentDomain.BaseDirectory;
        var info = new ProcessStartInfo(Path.Combine(directory, "node.exe"), "servidor.cjs") {
            WorkingDirectory = directory,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        info.EnvironmentVariables["PTZ_VISION_PORT"] = origin.Port.ToString();
        ownedService = Process.Start(info);
    }

    private async Task EnsureService()
    {
        if (await Task.Run(new Func<bool>(IsHealthy)) || closing) return;
        StartService();
        for (var attempt = 0; attempt < 16 && !closing; attempt++)
        {
            await Task.Delay(250);
            if (await Task.Run(new Func<bool>(IsHealthy))) return;
        }
        if (!closing)
            throw new InvalidOperationException("O serviço local do PTZ Vision não respondeu. Feche a janela e abra o aplicativo novamente.");
    }

    private async Task Initialize()
    {
        try
        {
            var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "PTZVision", "WebView2");
            var environment = await CoreWebView2Environment.CreateAsync(null, profile);
            if (closing) return;
            await webview.EnsureCoreWebView2Async(environment);
            if (closing) return;
            var core = webview.CoreWebView2;
            await core.AddScriptToExecuteOnDocumentCreatedAsync("window.ptzVisionDesktop = true;");
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.ContainsFullScreenElementChanged += (sender, args) => {
                if (core.ContainsFullScreenElement) {
                    boundsBeforeFullscreen = Bounds;
                    stateBeforeFullscreen = WindowState;
                    borderBeforeFullscreen = FormBorderStyle;
                    WindowState = FormWindowState.Normal;
                    FormBorderStyle = FormBorderStyle.None;
                    Bounds = Screen.FromControl(this).Bounds;
                } else {
                    FormBorderStyle = borderBeforeFullscreen;
                    Bounds = boundsBeforeFullscreen;
                    WindowState = stateBeforeFullscreen;
                }
            };
            core.NavigationStarting += (sender, args) => {
                Uri target;
                args.Cancel = !Uri.TryCreate(args.Uri, UriKind.Absolute, out target) ||
                    target.Scheme != origin.Scheme || target.Host != origin.Host || target.Port != origin.Port;
            };
            core.NewWindowRequested += (sender, args) => {
                args.Handled = true;
                Uri target;
                if (args.IsUserInitiated && Uri.TryCreate(args.Uri, UriKind.Absolute, out target) &&
                    (target.Scheme == "http" || target.Scheme == "https"))
                {
                    try { Process.Start(new ProcessStartInfo(target.AbsoluteUri) { UseShellExecute = true }); }
                    catch (System.ComponentModel.Win32Exception) { }
                }
            };
            await EnsureService();
            if (closing) return;
            core.Navigate(origin.AbsoluteUri);
            status.Hide();
            webview.Show();
            monitor.Start();
        }
        catch (WebView2RuntimeNotFoundException)
        {
            if (!closing) status.Text = "Instale o Microsoft Edge WebView2 Runtime e abra o PTZ Vision novamente.";
        }
        catch (Exception error)
        {
            if (!closing) status.Text = "O PTZ Vision não pôde iniciar.\r\n\r\n" + error.Message;
        }
    }

    private async Task CheckConnection()
    {
        if (busy || closing) return;
        busy = true;
        try
        {
            if (!await Task.Run(new Func<bool>(IsHealthy)))
            {
                offline = true;
                await EnsureService();
            }
            if (offline && !closing)
            {
                webview.Reload();
                offline = false;
            }
        }
        catch (Exception error) { Debug.WriteLine(error.Message); }
        finally { busy = false; }
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (e.Cancel) return;
        closing = true;
        monitor.Stop();
        monitor.Dispose();
        if (ownedService != null)
        {
            try
            {
                if (!ownedService.HasExited && !ObsMayUseService())
                {
                    try
                    {
                        var request = Request("release", "POST");
                        request.Headers["Origin"] = origin.GetLeftPart(UriPartial.Authority);
                        request.ContentLength = 0;
                        using (request.GetResponse()) { }
                    }
                    catch (WebException) { }
                    ownedService.Kill();
                }
            }
            catch (InvalidOperationException) { }
            catch (System.ComponentModel.Win32Exception) { }
            ownedService.Dispose();
        }
    }

    private bool ObsMayUseService()
    {
        if (origin.Port != 8758) return false;
        var processes = Process.GetProcessesByName("obs64");
        foreach (var process in processes) process.Dispose();
        return processes.Length > 0;
    }
}
