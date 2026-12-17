using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using NBALiveLauncherGUI.Models;
using NBALiveLauncherGUI.Services;

namespace NBALiveLauncherGUI;

/// <summary>
/// WebView2 hosts the HTML frontend and schema-driven settings.dat editor.
/// Most main.ini values are read-only; four allowlisted [DISPLAY] AA/SS keys
/// have a separate explicit-save bridge. Play Now is a non-destructive preview.
/// Legacy WinForms settings remain available as migration fallback.
/// </summary>
public sealed partial class MainForm
{
    private readonly TabPage frontendTab = new("HTML Frontend");
    private WebView2? frontendView;
    private bool frontendInitializing;
    private bool frontendPageReady;
    private bool frontendFailed;
    private const string FrontendVirtualHost = "nba-live-frontend.local";
    private string FrontendDirectory => Path.Combine(AppContext.BaseDirectory, "Frontend");
    private string FrontendPath => Path.Combine(FrontendDirectory, "index.html");
    private static bool IsTrustedFrontendPage(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return false;
        return uri.Scheme == Uri.UriSchemeHttps &&
            string.Equals(uri.Host, FrontendVirtualHost, StringComparison.OrdinalIgnoreCase) &&
            (uri.AbsolutePath == "/index.html" || uri.AbsolutePath == "/");
    }

    private void BuildFrontendTab()
    {
        tabs.TabPages.Insert(0, frontendTab);
        frontendView = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(232, 239, 251) };
        frontendTab.Controls.Add(frontendView);
    }

    private async Task InitializeFrontendAsync()
    {
        if (frontendInitializing || frontendView is null) return;
        frontendInitializing = true;
        try
        {
            if (!File.Exists(FrontendPath))
                throw new FileNotFoundException("HTML frontend was not copied to the output folder.", FrontendPath);

            // The virtual host serves files from the executable output directory, not the source tree.
            // Always log the resolved path when diagnosing stale frontend resources.
            Log($"[LOGO] Frontend files: {FrontendDirectory}");
            foreach (var relative in new[] { "index.html", "assets\\boot.js", "assets\\launcher.js", "pages\\play-now.html" })
            {
                string filename = Path.Combine(FrontendDirectory, relative);
                Log(File.Exists(filename)
                    ? $"[LOGO] Frontend asset: {relative}, {new FileInfo(filename).Length} bytes, modified {File.GetLastWriteTime(filename):yyyy-MM-dd HH:mm:ss}"
                    : $"[LOGO] Frontend asset MISSING: {filename}");
            }
            await frontendView.EnsureCoreWebView2Async();
            if (IsDisposed || frontendView.IsDisposed) return;
            // A private HTTPS origin allows same-origin fetch() of HTML partials.
            // DenyCors blocks resource loads by unrelated origins.
            frontendView.CoreWebView2.SetVirtualHostNameToFolderMapping(
                FrontendVirtualHost, FrontendDirectory, CoreWebView2HostResourceAccessKind.DenyCors);
            frontendView.CoreWebView2.Settings.IsWebMessageEnabled = true;
            frontendView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
            frontendView.CoreWebView2.WebMessageReceived += FrontendMessageReceived;
            frontendView.CoreWebView2.NavigationStarting += FrontendNavigationStarting;
            frontendView.CoreWebView2.ProcessFailed += (_, e) =>
            {
                Log("WebView2 process failed: " + e.ProcessFailedKind);
            };
            frontendView.Source = new Uri($"https://{FrontendVirtualHost}/index.html");
        }
        catch (Exception ex)
        {
            frontendFailed = true;
            Log("HTML frontend unavailable: " + ex.Message);
            if (frontendView is not null) frontendView.Visible = false;
            var notice = new Label
            {
                Dock = DockStyle.Fill,
                TextAlign = ContentAlignment.MiddleCenter,
                Font = new Font(SystemFonts.DefaultFont.FontFamily, 11),
                Text = "HTML frontend could not start. The original settings tabs are still available.\n\n"
                     + ex.Message + "\n\nInstall the Microsoft Edge WebView2 Runtime and restart the application."
            };
            frontendTab.Controls.Add(notice);
            notice.BringToFront();
        }
    }

    private void FrontendNavigationStarting(object? sender, CoreWebView2NavigationStartingEventArgs e)
    {
        // Only the packaged local document is permitted. No external web pages
        // may send messages to the native application.
        if (!IsTrustedFrontendPage(e.Uri))
        {
            e.Cancel = true;
            Log("Blocked frontend navigation outside the trusted local virtual host.");
        }
    }

    private void FrontendMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (frontendFailed || !IsTrustedFrontendPage(e.Source))
            return;

        try
        {
            using var document = JsonDocument.Parse(e.WebMessageAsJson);
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object ||
                !root.TryGetProperty("type", out var typeNode) || typeNode.ValueKind != JsonValueKind.String)
                return;

            switch (typeNode.GetString())
            {
                case "ready":
                    frontendPageReady = true;
                    NotifyFrontendState();
                    Log("HTML frontend ready; main.ini graphics edits require explicit Save.");
                    break;

                case "selectGame":
                    if (!root.TryGetProperty("game", out var gameNode) || gameNode.ValueKind != JsonValueKind.String)
                        return;
                    var nativeId = gameNode.GetString() switch
                    {
                        "2005" => "2005", "2006" => "06", "2007" => "07", "2008" => "08", _ => null
                    };
                    if (nativeId is null) return;
                    var selection = GameDefinition.All.First(g => g.Id == nativeId);
                    if (Game.Id != nativeId)
                    {
                        // The existing SelectedIndexChanged handler runs SwitchGame(),
                        // persisting only SelectedGame in launcher_gui.json.
                        cboGame.SelectedItem = selection;
                    }
                    else NotifyFrontendState();
                    Log($"Frontend selected {selection.DisplayName} (no INI writes).");
                    break;

                case "settingsDatRequest":
                case "settingsDatOpen":
                case "settingsDatReset":
                case "settingsDatSave":
                    HandleFrontendSettingsMessage(typeNode.GetString()!, root);
                    break;

                case "graphicsIniSave":
                    HandleFrontendGraphicsIniSave(root);
                    break;

                case "screenshotDirectoryBrowse":
                    HandleFrontendScreenshotBrowse(root);
                    break;

                case "deviceNavigationIniOpen":
                    HandleFrontendDeviceNavigationOpen(root);
                    break;

                case "deviceNavigationIniSave":
                    HandleFrontendDeviceNavigationSave(root);
                    break;

                case "graphicsIniReload":
                    if (root.TryGetProperty("game", out var graphicsGame) && graphicsGame.ValueKind == JsonValueKind.String && graphicsGame.GetString() == HtmlGameId(Game.Id)) NotifyFrontendState();
                    break;

                case "playNowJerseyPreviewRequest":
                    HandleFrontendJerseyPreview(root);
                    break;

                case "playNowJerseyPreviewTransferAck":
                case "playNowJerseyPreviewRenderAck":
                    HandleFrontendJerseyPreviewAck(typeNode.GetString()!, root);
                    break;
                case "playNowJerseyPreviewDiagnostic":
                    HandleFrontendJerseyPreviewDiagnostic(root);
                    break;

                case "controllerCaptureStart":
                case "controllerCapturePoll":
                case "controllerCaptureStop":
                    HandleFrontendControllerCapture(typeNode.GetString()!, root);
                    break;

                case "controllerEditorOpen":
                case "controllerEditorSave":
                    HandleFrontendControllerEditor(typeNode.GetString()!, root);
                    break;

                case "playNowControllerCatalogRequest":
                    HandleFrontendControllerCatalog(root);
                    break;

                case "rosterImportList":
                case "rosterImportApply":
                    HandleFrontendRosterImport(typeNode.GetString()!, root);
                    break;

                case "playNowMediumLogoRequest":
                    HandleFrontendMediumLogo(root);
                    break;
                case "playNowMediumLogoDiagnostic":
                    if (IsSameFrontendGame(root))
                    {
                        string side = root.TryGetProperty("side", out var diagnosticSide) && diagnosticSide.ValueKind == JsonValueKind.String ? diagnosticSide.GetString() ?? "?" : "?";
                        string stage = root.TryGetProperty("stage", out var diagnosticStage) && diagnosticStage.ValueKind == JsonValueKind.String ? diagnosticStage.GetString() ?? "?" : "?";
                        string detail = root.TryGetProperty("detail", out var diagnosticDetail) && diagnosticDetail.ValueKind == JsonValueKind.String ? diagnosticDetail.GetString() ?? "" : "";
                        Log($"[LOGO] Browser [{side}] {stage}: {(detail.Length > 400 ? detail[..400] : detail)}");
                    }
                    break;

                case "playNowPortraitRequest":
                    HandleFrontendPlayerPortrait(root);
                    break;

                case "playNowTransitionConfigRead":
                case "playNowTransitionConfigSave":
                    HandleFrontendThemeTransitions(typeNode.GetString()!, root);
                    break;

                case "playNowCatalogRequest":
                    HandleFrontendPlayNowCatalog(root);
                    break;

                case "launchDefaultGame":
                    HandleFrontendDefaultLaunch(root);
                    break;

                case "launchGame":
                    HandleFrontendPlayNowLaunch(root);
                    break;
            }
        }
        catch (JsonException ex)
        {
            Log("Ignored invalid frontend message: " + ex.Message);
        }
        catch (Exception ex)
        {
            Log("Frontend bridge error: " + ex.Message);
            if (frontendView?.CoreWebView2 is not null && frontendPageReady)
            {
                var message = new { type = "settingsDatState", game = HtmlGameId(Game.Id), error = ex.Message };
                frontendView.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(message));
            }
        }
    }

    private static string HtmlGameId(string nativeId) => nativeId switch
    {
        "2005" => "2005", "06" => "2006", "07" => "2007", "08" => "2008", _ => "2005"
    };

    private void NotifyFrontendState()
    {
        if (!frontendPageReady || frontendView?.CoreWebView2 is null || frontendFailed) return;

        var game = Game;
        var configured = Directory.Exists(GameConfig.GameDirectory);
        string installedIniPath = Path.Combine(GameConfig.GameDirectory, "main.ini");
        bool installedIniExists = configured && File.Exists(installedIniPath);
        string referencePath = Path.Combine(AppContext.BaseDirectory, "ReferenceMainIni", game.Id, "main.ini");
        string activeIniPath = installedIniExists ? installedIniPath : referencePath;
        bool referenceExists = File.Exists(referencePath);
        string source = installedIniExists ? "installed" : referenceExists ? "reference" : "none";

        // We send the keys as actually read from disk. The old WinForms controls,
        // their fallbacks and any inferred mappings are never used as source data.
        var settings = (installedIniExists || referenceExists)
            ? ReadRawIniSettings(activeIniPath)
            : new Dictionary<string, Dictionary<string, string>>(StringComparer.OrdinalIgnoreCase);

        bool executableFound = configured && game.ExecutableNames.Any(name =>
            File.Exists(Path.Combine(GameConfig.GameDirectory, name)));
        var message = new
        {
            type = "hostState",
            game = HtmlGameId(game.Id),
            gameDirectoryConfigured = configured,
            executableFound,
            ini = new { source, path = source == "none" ? "" : activeIniPath, sections = settings },
            readOnly = true, // Other main.ini settings are not yet editable in HTML.
            deviceNavigationIni = DeviceNavigationUiState(),
            graphicsIniWritable = installedIniExists
        };
        frontendView.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(message));
    }

    /// <summary>Lossless values for UI consumption; no key normalization or default inference.</summary>
    private static Dictionary<string, Dictionary<string, string>> ReadRawIniSettings(string path)
    {
        var sections = new Dictionary<string, Dictionary<string, string>>(StringComparer.OrdinalIgnoreCase);
        string? current = null;
        foreach (string raw in File.ReadLines(path))
        {
            string trimmed = raw.Trim();
            if (trimmed.Length == 0 || trimmed.StartsWith(';') || trimmed.StartsWith('#')) continue;
            if (trimmed.StartsWith('[') && trimmed.EndsWith(']'))
            {
                current = trimmed[1..^1].Trim();
                if (!sections.ContainsKey(current))
                    sections[current] = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                continue;
            }
            if (current is null) continue;
            int index = raw.IndexOf('=');
            if (index < 0) continue;
            var key = raw[..index].Trim();
            if (key.Length > 0) sections[current][key] = raw[(index + 1)..].Trim();
        }
        return sections;
    }
}
