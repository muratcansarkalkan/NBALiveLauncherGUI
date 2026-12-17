using System.Globalization;
using System.Text.Json;
using NBALiveLauncherGUI.Services;

namespace NBALiveLauncherGUI;

/// <summary>
/// Reads and edits the existing DeviceNavigation.ini separately from main.ini.
/// A file can be explicitly chosen when it isn't in the game installation root.
/// Never creates a missing configuration or invents other navigation settings.
/// </summary>
public sealed partial class MainForm
{
    private string? selectedDeviceNavigationPath;
    private string? selectedDeviceNavigationGame;

    private string? CurrentDeviceNavigationPath()
    {
        if (selectedDeviceNavigationGame == Game.Id &&
            !string.IsNullOrWhiteSpace(selectedDeviceNavigationPath) &&
            File.Exists(selectedDeviceNavigationPath))
            return selectedDeviceNavigationPath;
        if (string.IsNullOrWhiteSpace(GameConfig.GameDirectory)) return null;
        var gameRootCandidate = Path.Combine(GameConfig.GameDirectory, "DeviceNavigation.ini");
        return File.Exists(gameRootCandidate) ? gameRootCandidate : null;
    }

    private object DeviceNavigationUiState()
    {
        var path = CurrentDeviceNavigationPath();
        if (path == null)
            return new { source = "none", path = "", text = "" };
        try
        {
            return new { source = "installed", path, text = File.ReadAllText(path) };
        }
        catch
        {
            return new { source = "none", path = "", text = "" };
        }
    }

    private void ReplyDeviceNavigation(object payload)
    {
        if (frontendPageReady && frontendView?.CoreWebView2 is not null)
            frontendView.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(payload));
    }

    private void HandleFrontendDeviceNavigationOpen(JsonElement root)
    {
        try
        {
            RequireDeviceNavigationGame(root);
            using var picker = new OpenFileDialog
            {
                Title = "Select the DeviceNavigation.ini read by the game",
                Filter = "DeviceNavigation.ini|DeviceNavigation.ini|INI files (*.ini)|*.ini",
                FileName = "DeviceNavigation.ini",
                CheckFileExists = true,
                Multiselect = false,
                InitialDirectory = Directory.Exists(GameConfig.GameDirectory) ? GameConfig.GameDirectory : Environment.CurrentDirectory
            };
            if (picker.ShowDialog(this) != DialogResult.OK) return;
            if (!string.Equals(Path.GetFileName(picker.FileName), "DeviceNavigation.ini", StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("Choose a file named DeviceNavigation.ini.");
            // No writes on browse. The selected path is held only for this game/session.
            selectedDeviceNavigationGame = Game.Id;
            selectedDeviceNavigationPath = Path.GetFullPath(picker.FileName);
            ReplyDeviceNavigation(new { type = "deviceNavigationIniState", game = HtmlGameId(Game.Id),
                source = "installed", path = selectedDeviceNavigationPath,
                text = File.ReadAllText(selectedDeviceNavigationPath), notice = "Loaded selected DeviceNavigation.ini." });
        }
        catch (Exception ex)
        {
            ReplyDeviceNavigation(new { type = "deviceNavigationIniState", game = HtmlGameId(Game.Id), error = ex.Message });
        }
    }

    private void RequireDeviceNavigationGame(JsonElement root)
    {
        if (!root.TryGetProperty("game", out var gn) || gn.ValueKind != JsonValueKind.String ||
            gn.GetString() != HtmlGameId(Game.Id))
            throw new InvalidDataException("Game selection changed; reload DeviceNavigation.ini.");
    }

    private void HandleFrontendDeviceNavigationSave(JsonElement root)
    {
        try
        {
            RequireDeviceNavigationGame(root);
            if (!root.TryGetProperty("value", out var newNode) || newNode.ValueKind != JsonValueKind.String ||
                !root.TryGetProperty("expected", out var expectedNode) || expectedNode.ValueKind != JsonValueKind.String)
                throw new InvalidDataException("DeviceNavigation.ini update is missing a value or previous value.");
            var requested = newNode.GetString()!;
            var expected = expectedNode.GetString()!;
            if (requested is not ("0" or "1") || expected is not ("0" or "1"))
                throw new InvalidDataException("[DEVICE_NAVIGATION] LOG_TO_FILE must be Off (0) or On (1).");
            var path = CurrentDeviceNavigationPath();
            if (path == null || !File.Exists(path))
                throw new FileNotFoundException("Choose the existing DeviceNavigation.ini before saving.");
            var ini = IniDocument.Load(path);
            var actual = ini.Get("DEVICE_NAVIGATION", "LOG_TO_FILE");
            if (actual == null)
                throw new InvalidDataException("[DEVICE_NAVIGATION] LOG_TO_FILE is absent. No key was inserted.");
            if (!string.Equals(actual, expected, StringComparison.Ordinal))
                throw new InvalidDataException("DeviceNavigation.ini changed externally. Reload it before saving.");
            if (actual != requested)
            {
                var backup = path + ".bak";
                File.Copy(path, backup, overwrite: true);
                ini.Set("DEVICE_NAVIGATION", "LOG_TO_FILE", requested);
                ini.Save(path);
                Log("Saved DeviceNavigation.ini logging switch (backup created): " + path);
            }
            ReplyDeviceNavigation(new { type = "deviceNavigationIniState", game = HtmlGameId(Game.Id),
                source = "installed", path, text = File.ReadAllText(path),
                notice = actual != requested ? "Saved DeviceNavigation.ini (single rolling .bak)." : "Nothing changed." });
        }
        catch (Exception ex)
        {
            Log("DeviceNavigation.ini save rejected: " + ex.Message);
            ReplyDeviceNavigation(new { type = "deviceNavigationIniState", game = HtmlGameId(Game.Id), error = ex.Message });
        }
    }
}
