using System.Text.Json;
using NBALiveLauncherGUI.Services;

namespace NBALiveLauncherGUI;

/// <summary>
/// Optional, per-theme transition.ini UI. Missing file/key = transitions enabled.
/// Reads/writes only assets\popups\&lt;theme&gt;\transition\transition.ini;
/// the global [OVERLAY] DISABLE_TRANSITIONS setting lives in main.ini instead.
/// </summary>
public sealed partial class MainForm
{
    private void HandleFrontendThemeTransitions(string action, JsonElement root)
    {
        if (!IsSameFrontendGame(root)) return;
        string game = HtmlGameId(Game.Id);
        string theme = root.TryGetProperty("theme", out var themeNode) && themeNode.ValueKind == JsonValueKind.String
            ? themeNode.GetString() ?? "" : "";
        int ticket = root.TryGetProperty("ticket", out var ticketNode) && ticketNode.ValueKind == JsonValueKind.Number && ticketNode.TryGetInt32(out var t) ? t : -1;
        try
        {
            if (!IsValidPresentationName(theme))
                throw new InvalidDataException("Select a valid custom presentation package first.");
            string folder = GameConfig.GameDirectory;
            if (string.IsNullOrWhiteSpace(folder) || !Directory.Exists(folder))
                throw new DirectoryNotFoundException("Configure the installed NBA Live game directory first.");

            // Trust only a theme found in the actual game's assets\popups directory.
            string realTheme = FindPresentationPackages(folder).FirstOrDefault(n =>
                n.Equals(theme, StringComparison.OrdinalIgnoreCase))
                ?? throw new DirectoryNotFoundException("Presentation package is no longer installed: " + theme);
            string path = Path.Combine(folder, "assets", "popups", realTheme, "transition", "transition.ini");
            bool exists = File.Exists(path);
            string? raw = exists ? IniDocument.Load(path).Get("TRANSITION", "ENABLED") : null;
            string actual = raw ?? "missing";

            if (action == "playNowTransitionConfigSave")
            {
                if (!root.TryGetProperty("enabled", out var enabledNode) ||
                    enabledNode.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
                    throw new InvalidDataException("Theme transition value must be a Boolean.");
                if (!root.TryGetProperty("expected", out var expectedNode) || expectedNode.ValueKind != JsonValueKind.String ||
                    expectedNode.GetString() != actual)
                    throw new InvalidDataException("Theme transition.ini changed since it was loaded. Select the theme again to refresh.");
                bool enabled = enabledNode.GetBoolean();
                // Enabling an already-enabled default does NOT create an unnecessary file.
                if (!enabled || raw == "0")
                {
                    var ini = IniDocument.Load(path);
                    if (exists) File.Copy(path, path + ".bak", overwrite: true);
                    ini.Set("TRANSITION", "ENABLED", enabled ? "1" : "0");
                    ini.Save(path);
                    Log($"Theme transitions saved: {game}, package={realTheme}, enabled={(enabled ? 1 : 0)}, backup={(exists ? "yes" : "no")}");
                }
                exists = File.Exists(path);
                raw = exists ? IniDocument.Load(path).Get("TRANSITION", "ENABLED") : null;
            }
            else if (action != "playNowTransitionConfigRead")
                throw new InvalidDataException("Unknown theme transition action.");

            bool isEnabled = raw != "0";
            ReplyPlayNow(new
            {
                type = "playNowTransitionConfigState", game, theme, ticket,
                enabled = isEnabled, exists, rawValue = raw ?? "missing",
                notice = !exists ? "No transition.ini: transitions enabled by default." :
                    raw is null ? "No [TRANSITION] ENABLED key: transitions enabled by default." :
                    raw == "0" ? "Theme transitions disabled in transition.ini." :
                    raw == "1" ? "Theme transitions enabled in transition.ini." :
                    "Unrecognized ENABLED value; transitions are treated as enabled unless it is 0."
            });
        }
        catch (Exception error)
        {
            Log($"Theme transition settings failed: {game}, package={theme}, action={action}: {error.Message}");
            ReplyPlayNow(new { type = "playNowTransitionConfigState", game, theme, ticket, error = error.Message });
        }
    }
}
