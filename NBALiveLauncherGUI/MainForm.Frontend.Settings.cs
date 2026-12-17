using System.Globalization;
using System.Reflection;
using System.Text.Json;

namespace NBALiveLauncherGUI;

/// <summary>
/// HTML Game Settings milestone. This editor writes settings.dat only, not main.ini.
/// Schema and record lengths are inherited from the existing per-game binary parser.
/// Reference presets are samples, not verified EA default values.
/// </summary>
public sealed partial class MainForm
{
    private byte[]? frontendSettingsBytes;
    private string frontendSettingsGame = "";
    private string? frontendSettingsPath;
    private string frontendSettingsSource = "reference";

    private static readonly HashSet<string> FrontendDetailFields = new(StringComparer.Ordinal)
    {
        "SETTINGS_PC_INGAME_RESOLUTION", "SETTINGS_PC_TEXTURE_FILTER", "SETTINGS_PC_PRESET_DEFAULTS",
        "SETTINGS_PC_PLAYERS_DETAIL", "SETTINGS_PC_BENCH_PLAYERS", "SETTINGS_PC_ENVIRONMENT",
        "SETTINGS_PC_LIGHTING", "SETTINGS_PC_REFLECTIONS", "SETTINGS_PC_TEXTURE_DETAIL",
        "SETTINGS_PC_BRIGHTNESS", "SETTINGS_PC_TRIPLE_BUFFER", "SETTINGS_PC_VSYNC",
        "SETTINGS_PC_CROWD_ANIMATIONS", "SETTINGS_PC_SHADOWS"
    };

    private static readonly Dictionary<string, HashSet<uint>> FrontendDetailEnums = new(StringComparer.Ordinal)
    {
        ["SETTINGS_PC_TEXTURE_FILTER"] = new() { 0, 1, 2 },
        ["SETTINGS_PC_PRESET_DEFAULTS"] = new() { 0, 1, 2, 3, 4 },
        ["SETTINGS_PC_PLAYERS_DETAIL"] = new() { 1, 2 },
        ["SETTINGS_PC_BENCH_PLAYERS"] = new() { 0, 1, 2, 3 },
        ["SETTINGS_PC_ENVIRONMENT"] = new() { 0, 1, 2, 3 },
        ["SETTINGS_PC_LIGHTING"] = new() { 0, 1 },
        ["SETTINGS_PC_REFLECTIONS"] = new() { 0, 1, 2, 3 },
        ["SETTINGS_PC_TEXTURE_DETAIL"] = new() { 0, 1, 2, 3 }
    };

    // Additional opt-in settings.dat fields exposed by the HTML tabs.
    // Each game version is filtered through its own schema before allowing a write.
    private static readonly HashSet<string> FrontendExtendedFields = new(StringComparer.Ordinal)
    {
        // Rules (only FOUL_OUT is a numeric field).
        "SETTINGS_FOUL_OUT", "SETTINGS_BACK_COURT", "SETTINGS_GOAL_TENDING",
        "SETTINGS_HALF_COURT_CLOCK", "SETTINGS_HAS_3_POINT_LINE", "SETTINGS_ILLEGAL_DEFENSE",
        "SETTINGS_INBOUND_CLOCK", "SETTINGS_INBOUND_AT_FULL_COURT", "SETTINGS_OUT_OF_BOUNDS",
        "SETTINGS_SHOT_CLOCK", "SETTINGS_THREE_IN_KEY", "SETTINGS_TRAVELING",
        // Preferences.
        "SETTINGS_AUDIO_MODE", "SETTINGS_DISPLAY_STAMINA", "SETTINGS_DISPLAY_MOMENTUM", "SETTINGS_SCORE_OVERLAY",
        "SETTINGS_FREESTYLE_OVERLAY", "SETTINGS_PLAY_BY_PLAY", "SETTINGS_INJURY_NOTIFICATIONS",
        "SETTINGS_VOLUME_AMBIENT_SFX", "SETTINGS_VOLUME_ARENA",
        "SETTINGS_VOLUME_MUSIC_FE", "SETTINGS_VOLUME_MUSIC_IN_GAME", "SETTINGS_VOLUME_NETWORK_SPEECH",
        "SETTINGS_VOLUME_ON_COURT_SPEECH", "SETTINGS_VOLUME_SFX", "SETTINGS_VOLUME_SPEECH",
        // In-game settings. Unknown integer enums remain raw values.
        "SETTINGS_GAMEPLAY_STYLE", "SETTINGS_USER_SHOT_CONTROL", "SETTINGS_CPU_ASSISTANCE",
        "SETTINGS_USE_GAME_SKILL_LEVEL", "SETTINGS_INJURIES", "SETTINGS_FATIGUE_EFFECT",
        "SETTINGS_ONE_TOUCH_PASS", "SETTINGS_PERIOD_LENGTH",
        "SETTINGS_PERIOD_LENGTH_OVERTIME", "SETTINGS_PERIOD_LENGTH_SIM_GAME",
        "SETTINGS_PERIOD_LENGTH_IN_SECONDS", "SETTINGS_SKILL_LEVEL", "SETTINGS_CURRENT_CAMERA",
        "SETTINGS_AUTO_REPLAY", "SETTINGS_INDICATOR_PLAYERS",
        "SETTINGS_CAMERA_CUTS", "SETTINGS_3P_COMP_CAMERA"
    };

    private static bool IsCameraProfileField(string name) =>
        (name.StartsWith("SETTINGS_CAMERA_AUTO_ZOOM_", StringComparison.Ordinal) ||
         name.StartsWith("SETTINGS_CAMERA_ZOOM_LEVEL_", StringComparison.Ordinal)) &&
        int.TryParse(name[(name.LastIndexOf('_') + 1)..], out int slot) && slot >= 0 && slot <= 15;

    private static bool IsFrontendField(SettingsField field) =>
        (field.Group == "SETTINGS_AI_ITEMS" && field.Name.StartsWith("SETTINGS_AI_", StringComparison.Ordinal))
        || ((field.Group == "SETTINGS_INT_ITEM" || field.Group == "SETTINGS_BOOL_ITEMS")
            && (FrontendDetailFields.Contains(field.Name) || FrontendExtendedFields.Contains(field.Name) || IsCameraProfileField(field.Name)));

    private string FrontendSettingsReferenceResource => Game.Id switch
    {
        "2005" => "NBALiveLauncherGUI.Resources.nba05_settings_reference.dat",
        "06" => "NBALiveLauncherGUI.Resources.nba06_settings_reference.dat",
        "07" => "NBALiveLauncherGUI.Resources.nba07_settings_reference.dat",
        "08" => "NBALiveLauncherGUI.Resources.nba08_settings_reference.dat",
        _ => throw new NotSupportedException($"Unsupported NBA Live game: {Game.Id}")
    };

    private void LoadFrontendSettingsReference()
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(FrontendSettingsReferenceResource)
            ?? throw new InvalidDataException("Missing bundled settings.dat reference.");
        using var output = new MemoryStream();
        stream.CopyTo(output);
        LoadFrontendSettingsBuffer(output.ToArray(), null, "reference");
    }

    private void LoadFrontendSettingsBuffer(byte[] bytes, string? path, string source)
    {
        var expected = ExpectedSettingsSize(Game.Id);
        if (bytes.Length != expected)
            throw new InvalidDataException($"Wrong settings.dat format for {Game.DisplayName}. Expected {expected} bytes, got {bytes.Length}.");
        // Validate that every field the HTML can modify fits this exact game version.
        foreach (var field in ReadSettingsSchema(Game.Id))
        {
            if (field.Offset < 0 || field.Offset + field.Width > bytes.Length ||
                (field.SecondOffset is int b && (b < 0 || b + field.Width > bytes.Length)))
                throw new InvalidDataException($"Schema offset outside settings.dat: {field.Name}");
        }
        frontendSettingsGame = Game.Id;
        frontendSettingsBytes = bytes;
        frontendSettingsPath = path;
        frontendSettingsSource = source;
    }

    // Documents may be redirected to OneDrive or a network folder. Never hardcode
    // C:\Users\<user>\Documents; ask Windows for the configured known folder.
    private string FrontendGameDocumentsPath => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), Game.DocumentsFolder);

    private IEnumerable<(string Path, string Source)> FrontendSettingsCandidates()
    {
        string docs = FrontendGameDocumentsPath;
        // Windows Explorer may hide the .dat suffix; support an extensionless file too.
        // The game's active settings.dat is stored in Documents/NBA LIVE XX/settings/.
        // Read this first, rather than a stale top-level or installation copy.
        yield return (Path.Combine(docs, "settings", "settings.dat"), "documents");
        // Old installs and manually moved files may still have one here, but
        // Play Now specifically requires the canonical settings/ subdirectory.
        yield return (Path.Combine(docs, "settings.dat"), "documents");
        yield return (Path.Combine(docs, "settings"), "documents");
        if (!string.IsNullOrWhiteSpace(GameConfig.GameDirectory))
            yield return (Path.Combine(GameConfig.GameDirectory, "settings.dat"), "installed");
    }

    private void EnsureFrontendSettingsLoaded()
    {
        if (frontendSettingsBytes is not null && frontendSettingsGame == Game.Id) return;
        // Always select the correct edition's schema; never silently cross-load.
        frontendSettingsBytes = null;
        frontendSettingsPath = null;
        var expectedLength = ExpectedSettingsSize(Game.Id);
        foreach (var (candidate, source) in FrontendSettingsCandidates())
        {
            if (!File.Exists(candidate)) continue;
            try
            {
                var file = new FileInfo(candidate);
                if (file.Length != expectedLength)
                {
                    Log($"Ignored {candidate}: expected {expectedLength} bytes, found {file.Length}.");
                    continue;
                }
                LoadFrontendSettingsBuffer(File.ReadAllBytes(candidate), candidate, source);
                Log($"Auto-detected {Game.DisplayName} settings.dat ({source}): {candidate}");
                return;
            }
            catch (IOException ex)
            {
                Log($"Cannot read {candidate}: {ex.Message}");
            }
            catch (UnauthorizedAccessException ex)
            {
                Log($"Cannot access {candidate}: {ex.Message}");
            }
            catch (InvalidDataException ex)
            {
                Log($"Invalid settings.dat at {candidate}: {ex.Message}");
            }
        }
        LoadFrontendSettingsReference();
        Log($"No compatible settings.dat detected for {Game.DisplayName}; using bundled reference (read-only until Save As).");
    }

    private void SendFrontendSettingsState(string? notice = null, bool? saved = null)
    {
        if (!frontendPageReady || frontendView?.CoreWebView2 is null || frontendSettingsBytes is null) return;
        var response = new
        {
            type = "settingsDatState",
            game = HtmlGameId(Game.Id),
            source = frontendSettingsSource,
            path = frontendSettingsPath ?? "",
            bytesBase64 = Convert.ToBase64String(frontendSettingsBytes),
            notice = notice ?? "",
            saved = saved
        };
        frontendView.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(response));
    }

    private void HandleFrontendSettingsMessage(string type, JsonElement root)
    {
        // A stale page must not write settings of a game different from the native selected game.
        if (!root.TryGetProperty("game", out var idNode) || idNode.ValueKind != JsonValueKind.String ||
            idNode.GetString() != HtmlGameId(Game.Id)) return;

        switch (type)
        {
            case "settingsDatRequest":
                // Refresh auto-discovered settings when Settings is reopened, but preserve
                // a file explicitly selected through Open and any unsaved browser edits.
                if (root.TryGetProperty("refresh", out var refresh) && refresh.ValueKind == JsonValueKind.True &&
                    frontendSettingsSource != "selected")
                {
                    frontendSettingsBytes = null;
                    frontendSettingsPath = null;
                }
                EnsureFrontendSettingsLoaded();
                SendFrontendSettingsState();
                return;
            case "settingsDatOpen":
            {
                using var dialog = new OpenFileDialog
                {
                    Title = $"Open {Game.DisplayName} settings.dat",
                    Filter = "NBA settings (settings.dat)|settings.dat|DAT files (*.dat)|*.dat|All files (*.*)|*.*",
                    CheckFileExists = true,
                    InitialDirectory = Directory.Exists(FrontendGameDocumentsPath)
                        ? FrontendGameDocumentsPath : Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments)
                };
                if (dialog.ShowDialog(this) != DialogResult.OK) return;
                LoadFrontendSettingsBuffer(File.ReadAllBytes(dialog.FileName), dialog.FileName, "selected");
                SendFrontendSettingsState();
                return;
            }
            case "settingsDatReset":
            {
                EnsureFrontendSettingsLoaded();
                if (frontendSettingsPath is not null)
                    LoadFrontendSettingsBuffer(File.ReadAllBytes(frontendSettingsPath), frontendSettingsPath, frontendSettingsSource);
                else LoadFrontendSettingsReference();
                SendFrontendSettingsState("Reloaded from disk/reference.");
                return;
            }
            case "settingsDatSave":
            {
                EnsureFrontendSettingsLoaded();
                SaveFrontendSettingsChanges(root);
                return;
            }
        }
    }

    private void SaveFrontendSettingsChanges(JsonElement root)
    {
        if (frontendSettingsBytes is null) throw new InvalidOperationException("No settings.dat loaded.");
        if (!root.TryGetProperty("changes", out var changesNode) || changesNode.ValueKind != JsonValueKind.Array)
            throw new InvalidDataException("Invalid settings changes payload.");
        bool saveAs = root.TryGetProperty("saveAs", out var saveAsNode) && saveAsNode.ValueKind == JsonValueKind.True;
        bool developerMode = root.TryGetProperty("developerMode", out var devNode) && devNode.ValueKind == JsonValueKind.True;
        var allowed = ReadSettingsSchema(Game.Id).Where(f => developerMode || IsFrontendField(f))
            .ToDictionary(f => f.Name, StringComparer.Ordinal);
        byte[] updated = (byte[])frontendSettingsBytes.Clone();
        int count = 0;
        HashSet<int> seenOffsets = new();
        foreach (var entry in changesNode.EnumerateArray())
        {
            if (entry.ValueKind != JsonValueKind.Object ||
                !entry.TryGetProperty("name", out var nameNode) || nameNode.ValueKind != JsonValueKind.String ||
                !entry.TryGetProperty("bank", out var bankNode) || bankNode.ValueKind != JsonValueKind.String ||
                !entry.TryGetProperty("value", out var valueNode) || valueNode.ValueKind != JsonValueKind.Number ||
                !valueNode.TryGetUInt32(out uint value))
                throw new InvalidDataException("Invalid settings.dat field update.");
            string name = nameNode.GetString()!;
            string bank = bankNode.GetString()!;
            if (!allowed.TryGetValue(name, out var field))
                throw new InvalidDataException($"Unsupported settings field: {name}");
            // Raw inspector accepts any value valid for the schema's physical storage
            // width; normal UI enforces the known/observed semantic ranges.
            if (field.Group == "SETTINGS_AI_ITEMS" && value > 100)
                throw new InvalidDataException($"AI {name} must be between 0 and 100.");
            if (!developerMode)
            {
                if (name.StartsWith("SETTINGS_CAMERA_ZOOM_LEVEL_", StringComparison.Ordinal) && value > 16)
                    throw new InvalidDataException("Camera zoom has an interim 0–16 ceiling based on saved sample values.");
                if (name == "SETTINGS_3P_COMP_CAMERA" && value > 15)
                    throw new InvalidDataException("3-Point camera slot must be between 0 and 15.");
                // Fixed option values decoded from NBA Live 06 dtlstngs.apt and dtlstngs.const.
                // 2005/07/08 present the same tentative menu mapping but keep their own binary offsets.
                // Resolution slot tables remain edition-specific, with 07/08 startup remapping.
                if (name == "SETTINGS_FOUL_OUT" && value > 9)
                    throw new InvalidDataException("Foul Out must be between 0 and 9.");
                // These ranges are derived from original Live 06 menu options (not
                // from an arbitrary uint32 storage width). Names are shared by
                // SETTINGS_* identifier; binary offsets remain version-specific.
                if (name == "SETTINGS_SKILL_LEVEL" && value > 3)
                    throw new InvalidDataException("Skill Level must be 0–3 (Rookie to Superstar).");
                if (name == "SETTINGS_PERIOD_LENGTH" && (value < 2 || value > 12))
                    throw new InvalidDataException("Quarter Length must be 2–12 minutes.");
                // Confirmed menu ranges. Do not rewrite pre-existing out-of-range
                // reference values when saving unrelated fields: only changed rows
                // are sent from the HTML editor.
                if (name.StartsWith("SETTINGS_VOLUME_", StringComparison.Ordinal) && value > 16)
                    throw new InvalidDataException($"{name} must be between 0 and 16 (16 maximum).");
                if (name == "SETTINGS_PC_BRIGHTNESS" && value > 100)
                    throw new InvalidDataException("Brightness must be between 0 and 100.");
                // Reuse the original Launcher GUI camera definitions (per game).
                // Experimental IDs are accepted only if listed in this edition's executable-derived camera identities (or legacy 08 GUI).
                if (name == "SETTINGS_CURRENT_CAMERA" && value >= (uint)CameraChoices(Game.Id).Length)
                    throw new InvalidDataException($"Camera ID {value} is not valid for {Game.DisplayName}.");
                if (name == "SETTINGS_PC_INGAME_RESOLUTION" && value >= (Game.Id == "08" ? 16u : 10u))
                    throw new InvalidDataException($"Resolution slot {value} is not valid for {Game.DisplayName}.");
                if (FrontendDetailEnums.TryGetValue(name, out var validValues) && !validValues.Contains(value))
                    throw new InvalidDataException($"Unsupported detail setting value {value} for {name}.");
            }
            if (field.Group == "SETTINGS_BOOL_ITEMS" && value > 1)
                throw new InvalidDataException($"Boolean {name} must be 0 or 1.");
            if (field.Width == 1 && value > 255)
                throw new InvalidDataException($"Byte field {name} exceeds its storage width.");
            int offset = bank switch
            {
                "arcade" => field.Offset,
                "simulation" when field.Group == "SETTINGS_AI_ITEMS" && field.SecondOffset is int b => b,
                _ => throw new InvalidDataException($"Unsupported settings bank: {bank}")
            };
            if (!seenOffsets.Add(offset)) throw new InvalidDataException($"Duplicate settings offset: 0x{offset:X}");
            if (offset < 0 || offset + field.Width > updated.Length)
                throw new InvalidDataException($"Invalid offset for {name}");
            if (ReadSettingsNumber(updated, offset, field.Width) == value) continue;
            WriteSettingsNumber(updated, offset, field.Width, value);
            count++;
        }

        if (count == 0 && !saveAs && frontendSettingsPath is not null)
        {
            SendFrontendSettingsState("No settings changed.", true);
            return;
        }
        string? destination = frontendSettingsPath;
        if (saveAs || destination is null)
        {
            using var picker = new SaveFileDialog
            {
                Title = $"Save {Game.DisplayName} settings.dat",
                Filter = "NBA settings (*.dat)|*.dat",
                FileName = "settings.dat", OverwritePrompt = true,
                InitialDirectory = Directory.Exists(Path.Combine(FrontendGameDocumentsPath, "settings"))
                    ? Path.Combine(FrontendGameDocumentsPath, "settings")
                    : Directory.Exists(FrontendGameDocumentsPath)
                        ? FrontendGameDocumentsPath : Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments)
            };
            if (picker.ShowDialog(this) != DialogResult.OK) { SendFrontendSettingsState("Save canceled.", false); return; }
            destination = picker.FileName;
        }
        if (string.IsNullOrWhiteSpace(destination)) throw new InvalidOperationException("No settings.dat destination selected.");
        // Only an explicit Save/Save As writes the file. Never write main.ini from this screen.
        if (File.Exists(destination))
        {
            var backup = destination + ".bak";
            File.Copy(destination, backup, overwrite: true);
        }
        string temp = destination + ".tmp";
        try
        {
            File.WriteAllBytes(temp, updated);
            File.Move(temp, destination, overwrite: true);
        }
        finally
        {
            if (File.Exists(temp)) File.Delete(temp);
        }
        string savedSource = destination.StartsWith(FrontendGameDocumentsPath + Path.DirectorySeparatorChar,
            StringComparison.OrdinalIgnoreCase) ? "documents" : "selected";
        LoadFrontendSettingsBuffer(updated, destination, savedSource);
        Log($"HTML Settings: saved {count} changed values to {destination} (main.ini untouched).");
        SendFrontendSettingsState($"Saved {count} values.", true);
    }
}
