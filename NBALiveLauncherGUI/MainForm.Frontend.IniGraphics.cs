using System.Globalization;
using System.Text.Json;
using NBALiveLauncherGUI.Services;

namespace NBALiveLauncherGUI;

/// <summary>
/// Explicit, allowlisted edits of installed main.ini display, audio, presentation and diagnostic keys.
/// Does not touch settings.dat or bundled reference INIs. No missing keys are inserted.
/// </summary>
public sealed partial class MainForm
{
    // Exact section/key allowlist from the supplied version-specific main.ini files.
    // Installed files remain authoritative: missing keys are never injected.
    private static readonly Dictionary<string, HashSet<string>> GraphicsAllowed = new(StringComparer.Ordinal)
    {
        ["DISPLAY:RES_X"] = new(),
        ["DISPLAY:RES_Y"] = new(),
        ["SCREENSHOT:FORMAT"] = new() { "png", "tga" },
        ["SCREENSHOT:DIRECTORY"] = new(),
        ["DISPLAY:WINDOWED"] = new() { "0", "1" },
        ["DISPLAY:ANTI_ALIASING"] = new() { "0", "1" },
        ["DISPLAY:MSAA_SAMPLES"] = new() { "2", "4", "8", "16" },
        ["DISPLAY:SUPERSAMPLING"] = new() { "0", "1" },
        ["DISPLAY:SUPERSAMPLE_PERCENT"] = new() { "0", "125", "150", "175", "200" },
        ["DISPLAY:ANTI_ALIAS_DEBUGGING"] = new() { "0", "1" },
        ["DISPLAY:FORCE_BENCH_LOD_B"] = new() { "0", "1" },
        ["OVERLAY:DISABLE_TRANSITIONS"] = new() { "0", "1" },
        ["JERSEY:JERSEY_LOG"] = new() { "0", "1" },
        ["AUDIO:07_DITTIES"] = new() { "0", "1" },
        ["AUDIO:07_TEAMCHANTS"] = new() { "0", "1" },
        ["PRESENTATION:07_CUTSCENES"] = new() { "0", "1" },
        ["PRESENTATION:07_OVERLAYS"] = new() { "0", "1" },
        ["LOADING:FAST_FILE_WAIT"] = new() { "0", "1" },
        ["LOADING:FILE_WAIT_LOG"] = new() { "0", "1" },
        ["CONTROLLERS:LOG_TO_FILE"] = new() { "0", "1" },
        ["DEBUG:BENCH_IDENTITY_LOG"] = new() { "0", "1" },
        ["DEBUG:CONSOLE"] = new() { "0", "1" },
        ["DEBUG:FILES"] = new() { "0", "1" },
        ["DEBUG:FAILED_FILES"] = new() { "0", "1" },
        ["DEBUG:FILE_CALLERS"] = new() { "0", "1" },
        ["DEBUG:CRASHES"] = new() { "0", "1" },
        ["DEBUG:ASSET_FILES"] = new() { "0", "1" },
        ["DEBUG:ANIMBANK"] = new() { "0", "1" },
        ["DEBUG:LIVE07_CLEANUP_FIX"] = new() { "0", "1" },
        ["STARTUP:STARTING5_TRACE"] = new() { "0", "1" },
        ["STARTUP:ARENA_TRACE"] = new() { "0", "1" },
        ["STARTUP:BOOT_SELECTOR_TRACE"] = new() { "0", "1" },
        ["PLAYOFF:LOG_STATE"] = new() { "0", "1" }
    };

    private void ReplyGraphicsIni(object payload)
    {
        if (frontendView?.CoreWebView2 is not null && frontendPageReady)
            frontendView.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(payload));
    }

    private void HandleFrontendGraphicsIniSave(JsonElement root)
    {
        try
        {
            if (!root.TryGetProperty("game", out var gameNode) || gameNode.ValueKind != JsonValueKind.String ||
                gameNode.GetString() != HtmlGameId(Game.Id))
                throw new InvalidDataException("The selected game changed; reload its INI before saving.");
            if (!root.TryGetProperty("changes", out var changes) || changes.ValueKind != JsonValueKind.Array)
                throw new InvalidDataException("Expected a list of edited launcher main.ini keys.");

            if (string.IsNullOrWhiteSpace(GameConfig.GameDirectory) || !Directory.Exists(GameConfig.GameDirectory))
                throw new InvalidDataException("Configure the selected NBA Live installation folder first.");
            var installedPath = Path.Combine(GameConfig.GameDirectory, "main.ini");
            if (!File.Exists(installedPath))
                throw new FileNotFoundException("The selected game's installed main.ini was not found.", installedPath);

            // Read the real file afresh. The WinForms control values and reference INIs are never trusted.
            var ini = IniDocument.Load(installedPath);
            var edits = new Dictionary<string, (string section, string key, string value)>(StringComparer.Ordinal);
            foreach (var item in changes.EnumerateArray())
            {
                if (item.ValueKind != JsonValueKind.Object ||
                    !item.TryGetProperty("section", out var sectionNode) || sectionNode.ValueKind != JsonValueKind.String ||
                    !item.TryGetProperty("key", out var keyNode) || keyNode.ValueKind != JsonValueKind.String ||
                    !item.TryGetProperty("value", out var valueNode) || valueNode.ValueKind != JsonValueKind.String ||
                    !item.TryGetProperty("expected", out var expectNode) || expectNode.ValueKind != JsonValueKind.String)
                    throw new InvalidDataException("Invalid main.ini update.");

                var section = sectionNode.GetString()!;
                var key = keyNode.GetString()!;
                var value = valueNode.GetString()!;
                var expected = expectNode.GetString()!;
                var composite = $"{section}:{key}";
                bool legacyKey = composite is "DISPLAY:FORCE_BENCH_LOD_B" or "JERSEY:JERSEY_LOG";
                bool live06Key = composite is "AUDIO:07_DITTIES" or "AUDIO:07_TEAMCHANTS" or
                    "PRESENTATION:07_CUTSCENES" or "PRESENTATION:07_OVERLAYS";
                if ((legacyKey && Game.Id is not ("2005" or "06")) ||
                    (live06Key && Game.Id != "06"))
                    throw new InvalidDataException($"[{section}] {key} is not supported by {Game.DisplayName}.");
                if (!GraphicsAllowed.TryGetValue(composite, out var valid))
                    throw new InvalidDataException($"Unsupported key in main.ini: [{section}] {key}.");
                if (composite == "DISPLAY:RES_X" || composite == "DISPLAY:RES_Y")
                {
                    if (!int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out var dimension) ||
                        dimension < (key == "RES_X" ? 320 : 240) || dimension > (key == "RES_X" ? 8192 : 4320))
                        throw new InvalidDataException($"Unsupported custom resolution dimension [{section}] {key}={value}.");
                }
                else if (composite == "SCREENSHOT:DIRECTORY")
                {
                    if (value.Length > 512 || value.Any(char.IsControl) || value.IndexOfAny(['<', '>', '"', '|', '?', '*']) >= 0 ||
                        (value.Contains(':') && !(value.Length >= 2 && char.IsAsciiLetter(value[0]) && value[1] == ':' && value.IndexOf(':', 2) < 0)))
                        throw new InvalidDataException("Invalid screenshot directory (maximum 512 characters; Windows path expected).");
                }
                else if (!valid.Contains(value))
                    throw new InvalidDataException($"Unsupported key or value in main.ini: [{section}] {key}={value}.");
                if (!edits.TryAdd(composite, (section, key, value)))
                    throw new InvalidDataException($"Duplicate main.ini update: {composite}.");
                var actual = ini.Get(section, key);
                // This optional global transition key defaults to enabled when absent.
                // Only an explicit edit may create it; all other missing keys are rejected.
                if (actual is null && composite != "OVERLAY:DISABLE_TRANSITIONS")
                    throw new InvalidDataException($"The installed main.ini has no [{section}] {key}; no keys were added.");
                if (!string.Equals(actual ?? "", expected, StringComparison.Ordinal))
                    throw new InvalidDataException($"[{section}] {key} changed outside the frontend. Reload before saving.");
            }

            if (edits.Count == 0)
            {
                ReplyGraphicsIni(new { type = "graphicsIniState", game = HtmlGameId(Game.Id),
                    sections = ReadRawIniSettings(installedPath), path = installedPath, notice = "Nothing changed." });
                return;
            }

            // Save exactly the nominated section/key pairs, preserving all unrelated INI values.
            // No silent writes during game launch, game selection or settings.dat saves.
            string backup = installedPath + ".bak";
            File.Copy(installedPath, backup, overwrite: true);
            foreach (var edit in edits.Values) ini.Set(edit.section, edit.key, edit.value);
            ini.Save(installedPath);
            Log($"Saved {edits.Count} launcher INI key(s) to installed main.ini; backup: {Path.GetFileName(backup)}");
            try { LoadIni(); } // Keep old WinForms graphics controls synchronized, if possible.
            catch (Exception refreshError) { Log("Graphics settings saved; legacy GUI refresh warning: " + refreshError.Message); }
            var updated = ReadRawIniSettings(installedPath);
            ReplyGraphicsIni(new { type = "graphicsIniState", game = HtmlGameId(Game.Id),
                sections = updated, path = installedPath, notice = "Saved main.ini (backup created)." });
            NotifyFrontendState();
        }
        catch (Exception ex)
        {
            Log("HTML main.ini save rejected: " + ex.Message);
            ReplyGraphicsIni(new { type = "graphicsIniState", game = HtmlGameId(Game.Id), error = ex.Message });
        }
    }
}
