using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using NBALiveLauncherGUI.Services;
using NBALiveLauncherGUI.Models;

namespace NBALiveLauncherGUI;

/// <summary>
/// Play Now bridge. Team/jersey DBF IDs are separate from starting-five
/// roster slots (players.dbf ROSTERPOS 0..11). Does not use the legacy
/// WinForms SaveIni() path or rewrite unrelated settings.
/// </summary>
public sealed partial class MainForm
{
    // Play Now supports these teams.dbf classifications, including the modded
    // 13/14 classifications. Never use TEAMNUM as a substitute for TEAMCODE.
    private static readonly HashSet<int> PlayNowAllowedTeamCodes = new() { 0, 1, 2, 4, 6, 7, 11, 12, 13, 14 };

    private void ReplyPlayNow(object message)
    {
        if (frontendPageReady && frontendView?.CoreWebView2 is not null)
            frontendView.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(message));
    }

    /// <summary>
    /// Called only after Windows confirms the game process was started.
    /// Keep the launcher alive (do not hide or close it), return its frontend
    /// to the selected edition menu, then minimize the WinForms window.
    /// A failed launch never enters this path.
    /// </summary>
    private void OnGameProcessStarted(Process process)
    {
        try
        {
            ReplyPlayNow(new
            {
                type = "launcherGameStarted",
                game = HtmlGameId(Game.Id),
                processId = process.Id
            });
            if (!IsDisposed && IsHandleCreated)
            {
                // Post the minimize after the current launch event completes.
                BeginInvoke(new Action(() =>
                {
                    if (!IsDisposed) WindowState = FormWindowState.Minimized;
                }));
            }
        }
        catch (Exception e)
        {
            // The process is already running. Never treat a UI notification
            // failure as a launch failure or roll back the successful launch.
            Log("Game started, but could not minimize/reset the launcher: " + e.Message);
        }
    }

    private bool IsSameFrontendGame(JsonElement root) =>
        root.TryGetProperty("game", out var node) && node.ValueKind == JsonValueKind.String &&
        node.GetString() == HtmlGameId(Game.Id);

    /// <summary>
    /// Return only safe package directory names. The C++ overlay loader resolves
    /// assets\popups\<name>, so no file paths or parent segments are accepted.
    /// Never create the directory on behalf of the UI.
    /// </summary>
    private static string[] FindPresentationPackages(string gameDirectory)
    {
        if (string.IsNullOrWhiteSpace(gameDirectory)) return Array.Empty<string>();
        string root = Path.Combine(gameDirectory, "assets", "popups");
        if (!Directory.Exists(root)) return Array.Empty<string>();
        return Directory.EnumerateDirectories(root, "*", SearchOption.TopDirectoryOnly)
            .Select(dir => Path.GetFileName(dir))
            .Where(name => name is not null && IsValidPresentationName(name))
            .Select(name => name!)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(name => name, StringComparer.OrdinalIgnoreCase)
            .ToArray();
    }

    private static bool IsValidPresentationName(string name) =>
        name.Length is > 0 and <= 80 &&
        name.All(ch => char.IsAsciiLetterOrDigit(ch) || ch is '_' or '-');

    private void HandleFrontendPlayNowCatalog(JsonElement root)
    {
        if (!IsSameFrontendGame(root)) return;
        try
        {
            var teamResult = TeamDatabaseService.FindAndLoad(Game, GameConfig.GameDirectory)
                ?? throw new FileNotFoundException("No valid teams.dbf found in Documents/currentdb, Documents/originaldb or the game's Origdb directory.");
            var jerseyResult = JerseyDatabaseService.FindAndLoad(Game, GameConfig.GameDirectory, out var jerseyDiagnostic);
            var playerResult = PlayerDatabaseService.FindAndLoad(Game, GameConfig.GameDirectory, out var playerDiagnostic)
                ?? throw new FileNotFoundException("No usable players.dbf found for Play Now. " + playerDiagnostic);
            // Arena names are display metadata. If location.dbf is unavailable, keep
            // Play Now functional and show the existing home-arena fallback labels.
            var locationResult = LocationDatabaseService.FindAndLoad(Game, GameConfig.GameDirectory, out var locationDiagnostic);

            var distinctTeams = teamResult.Teams.Where(t => t.TeamNum >= 0 && PlayNowAllowedTeamCodes.Contains(t.TeamCode)).OrderBy(t => t.TeamNum).ToArray();
            if (distinctTeams.Length == 0 || distinctTeams.Select(t => t.TeamNum).Distinct().Count() != distinctTeams.Length)
                throw new InvalidDataException("teams.dbf has missing or duplicate TEAMNUM values.");

            var presentationPackages = FindPresentationPackages(GameConfig.GameDirectory);
            var activeIniPath = Path.Combine(GameConfig.GameDirectory, "main.ini");
            var activeIni = File.Exists(activeIniPath) ? IniDocument.Load(activeIniPath) : null;
            string configuredOverlay = activeIni?.Get("OVERLAY", "CUSTOM_OVERLAY") == "1"
                ? activeIni?.Get("OVERLAY", "CUSTOM_OVERLAY_NAME") ?? "" : "";
            if (!presentationPackages.Contains(configuredOverlay, StringComparer.OrdinalIgnoreCase))
                configuredOverlay = "";
            ReplyPlayNow(new
            {
                type = "playNowCatalogState", game = HtmlGameId(Game.Id),
                presentationPackages, configuredOverlay,
                teamSource = teamResult.Path, jerseySource = jerseyResult?.Path ?? "",
                playersSource = playerResult.Path, locationSource = locationResult?.Path ?? "",
                teams = distinctTeams.Select(t => new { teamNum = t.TeamNum, teamCode = t.TeamCode, teamAbr4 = t.TeamAbr4, teamAbr2 = t.TeamAbr2, locationId = t.LocationId, city = t.CityName, name = t.TeamName, displayName = t.DisplayName }),
                locations = (locationResult?.Locations ?? Array.Empty<LocationEntry>())
                    .Select(l => new { locationId = l.LocationId, stadium = l.Stadium, loLocation = l.LoLocation, city = l.City, state = l.State }),
                jerseys = (jerseyResult?.Jerseys ?? Array.Empty<JerseyEntry>())
                    .Select(j => new { id = j.Id, teamNum = j.TeamId, type = j.Type, name = j.DisplayName, unlocked = j.IsUnlocked, shapeName = j.ShapeName, neckType = j.NeckType, nameType = j.NameType }),
                players = playerResult.Players
                    .Where(p => p.Team.HasValue)
                    .Select(p => new { playerId = p.PlayerId, teamNum = p.Team!.Value, rosterPos = p.RosterPos,
                        overallRtg = p.OverallRtg, jerseyNumber = p.JerseyNumber, playerPkg = p.PlayerPkg, lastName = p.LastName, name = (p.FirstName + " " + p.LastName).Trim() }),
                notice = jerseyResult is null ? "Jersey database unavailable; EA default jerseys will be used." : ""
            });
            Log($"Play Now: {distinctTeams.Length} teams, {jerseyResult?.Jerseys.Count ?? 0} jerseys, {playerResult.Players.Count} players, {locationResult?.Locations.Count ?? 0} arena locations loaded.");
            Log($"Play Now DBF sources: teams={teamResult.Path}; players={playerResult.Path}; jerseys={jerseyResult?.Path ?? "unavailable"}; locations={locationResult?.Path ?? "unavailable"}");
            if (locationResult is null) Log("Play Now location.dbf unavailable; using home-arena labels. " + locationDiagnostic);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidDataException or FileNotFoundException)
        {
            Log("Play Now catalog failed: " + e.Message);
            ReplyPlayNow(new { type = "playNowCatalogState", game = HtmlGameId(Game.Id), error = e.Message });
        }
    }

    private async void HandleFrontendMediumLogo(JsonElement root)
    {
        if (!IsSameFrontendGame(root))
        {
            Log("[LOGO] Ignored request: requested game does not match the selected native edition.");
            return;
        }
        string side = root.TryGetProperty("side", out var sideNode) ? sideNode.GetString() ?? "" : "";
        int teamNum = root.TryGetProperty("teamNum", out var teamNode) && teamNode.TryGetInt32(out var parsed) ? parsed : -1;
        string requestedGame = HtmlGameId(Game.Id);
        if (side is not ("left" or "right" or "lineupLeft" or "lineupRight"))
        {
            Log($"[LOGO] Ignored request: invalid side '{side}'.");
            return;
        }
        string code = "";
        Log($"[LOGO] Request: game={requestedGame}, side={side}, TEAMNUM={teamNum}.");
        try
        {
            var catalog = TeamDatabaseService.FindAndLoad(Game, GameConfig.GameDirectory);
            code = catalog?.Teams.FirstOrDefault(t => t.TeamNum == teamNum)?.TeamAbr2 ?? "";
            string folder = GameConfig.GameDirectory;
            Log($"[LOGO] Resolved: game={requestedGame}, side={side}, TEAMNUM={teamNum}, TEAMABR2='{code}', gameDirectory='{folder}'.");
            if (string.IsNullOrWhiteSpace(code)) throw new InvalidDataException("TEAMABR2 is missing for team " + teamNum);
            var logo = await Task.Run(() => FrontendLogoService.Load(folder, code));
            Log($"[LOGO] Rendered: game={requestedGame}, side={side}, TEAMABR2='{code}', source='{logo.Source}', dimensions={logo.Width}x{logo.Height}, origin=({logo.OriginX},{logo.OriginY}).");
            if (HtmlGameId(Game.Id) == requestedGame)
            {
                Log($"[LOGO] Sending image to WebView2: side={side}, TEAMNUM={teamNum}.");
                ReplyPlayNow(new { type = "playNowMediumLogoResult", game = requestedGame, side, teamNum,
                    code, dataUri = logo.DataUri, source = logo.Source, width = logo.Width, height = logo.Height,
                    originX = logo.OriginX, originY = logo.OriginY });
            }
            else Log($"[LOGO] Discarded stale render: game switched away from {requestedGame}.");
        }
        catch (Exception error)
        {
            Log($"[LOGO] Failed: game={requestedGame}, side={side}, TEAMNUM={teamNum}, TEAMABR2='{code}': {error}");
            if (HtmlGameId(Game.Id) == requestedGame)
                ReplyPlayNow(new { type = "playNowMediumLogoResult", game = requestedGame, side, teamNum, code, error = error.Message });
        }
    }

    private async void HandleFrontendPlayerPortrait(JsonElement root)
    {
        if (!IsSameFrontendGame(root)) return;
        string side = root.TryGetProperty("side", out var sideNode) ? sideNode.GetString() ?? "" : "";
        int playerId = root.TryGetProperty("playerId", out var playerNode) && playerNode.TryGetInt32(out var parsed) ? parsed : -1;
        string requestedGame = HtmlGameId(Game.Id);
        if (side != "left" && side != "right") return;
        string playerPkg = "";
        try
        {
            Log($"[PORTRAIT] Request: game={requestedGame}, side={side}, playerId={playerId}");
            var players = PlayerDatabaseService.FindAndLoad(Game, GameConfig.GameDirectory, out var diagnostics)
                ?? throw new FileNotFoundException("No usable players.dbf found for portraits. " + diagnostics);
            var player = players.Players.FirstOrDefault(p => p.PlayerId == playerId)
                ?? throw new InvalidDataException("PLAYERID " + playerId + " was not found in players.dbf.");
            playerPkg = player.PlayerPkg?.Trim() ?? "";
            if (string.IsNullOrWhiteSpace(playerPkg)) throw new InvalidDataException("PLAYERPKG is missing for PLAYERID " + playerId + ".");
            var portrait = await Task.Run(() => FrontendPortraitService.Load(GameConfig.GameDirectory, playerPkg));
            Log($"[PORTRAIT] Rendered: game={requestedGame}, side={side}, playerId={playerId}, PLAYERPKG='{playerPkg}', source='{portrait.Source}'");
            if (HtmlGameId(Game.Id) == requestedGame)
                ReplyPlayNow(new { type = "playNowPortraitResult", game = requestedGame, side, playerId,
                    playerPkg, dataUri = portrait.DataUri, source = portrait.Source, width = portrait.Width, height = portrait.Height });
        }
        catch (Exception error)
        {
            Log($"[PORTRAIT] Failed: game={requestedGame}, side={side}, playerId={playerId}, PLAYERPKG='{playerPkg}': {error.Message}");
            if (HtmlGameId(Game.Id) == requestedGame)
                ReplyPlayNow(new { type = "playNowPortraitResult", game = requestedGame, side, playerId, playerPkg, error = error.Message });
        }
    }

    private void HandleFrontendPlayNowLaunch(JsonElement root)
    {
        if (!IsSameFrontendGame(root))
        {
            ReplyPlayNow(new { type = "launchState", game = HtmlGameId(Game.Id), error = "Selected game changed. Reload Play Now." });
            return;
        }
        try
        {
            string folder = GameConfig.GameDirectory;
            if (string.IsNullOrWhiteSpace(folder) || !Directory.Exists(folder))
                throw new InvalidOperationException("Configure the installed game directory first in the native launcher.");
            string exe = Game.ExecutableNames.Select(n => Path.Combine(folder, n)).FirstOrDefault(File.Exists)
                ?? throw new FileNotFoundException("The selected NBA Live executable was not found in the configured directory.");
            string iniPath = Path.Combine(folder, "main.ini");
            if (!File.Exists(iniPath)) throw new FileNotFoundException("Installed main.ini is missing.", iniPath);

            // Never launch with sample/default/reference settings.dat. The game uses
            // Documents\NBA LIVE XX\settings\settings.dat; a selected file elsewhere is NOT the active copy.
            EnsureFrontendSettingsLoaded();
            string requiredSettingsPath = Path.Combine(FrontendGameDocumentsPath, "settings", "settings.dat");
            if (frontendSettingsPath is null ||
                !Path.GetFullPath(frontendSettingsPath).Equals(Path.GetFullPath(requiredSettingsPath), StringComparison.OrdinalIgnoreCase) ||
                !File.Exists(requiredSettingsPath) ||
                new FileInfo(requiredSettingsPath).Length != ExpectedSettingsSize(Game.Id))
                throw new InvalidOperationException($"Play Now requires the selected game's settings.dat at {requiredSettingsPath}. Open it and use Save As to the settings subfolder first. Bundled sample settings are not used for game launch.");

            var teams = TeamDatabaseService.FindAndLoad(Game, folder)
                ?? throw new FileNotFoundException("teams.dbf missing. Play Now cannot use example teams.");
            int away = ReadRequiredNumber(root, "awayTeamNum");
            int home = ReadRequiredNumber(root, "homeTeamNum");
            var allowedTeams = teams.Teams.Where(t => t.TeamNum >= 0 && PlayNowAllowedTeamCodes.Contains(t.TeamCode)).Select(t => t.TeamNum).ToHashSet();
            if (!allowedTeams.Contains(away) || !allowedTeams.Contains(home))
                throw new InvalidDataException("Select teams with an allowed TEAMCODE in teams.dbf.");
            int venue = ReadRequiredNumber(root, "venueTeamNum");
            string arenaMode = root.TryGetProperty("arenaMode", out var arenaNode) && arenaNode.ValueKind == JsonValueKind.String
                ? arenaNode.GetString() ?? "" : "";
            if (arenaMode is not ("default" or "fallback" or "force"))
                throw new InvalidDataException("Invalid arena override mode.");
            if (arenaMode == "default" && venue != -1)
                throw new InvalidDataException("EA default arena must not request a venue override.");
            if (arenaMode != "default" && venue == -1)
                throw new InvalidDataException("Select a venue before enabling an arena override.");
            if (venue != -1 && !allowedTeams.Contains(venue))
                throw new InvalidDataException("Venue does not match a TEAMNUM in teams.dbf.");
            int awayJersey = ReadRequiredNumber(root, "awayJerseyId");
            int homeJersey = ReadRequiredNumber(root, "homeJerseyId");
            var jerseys = JerseyDatabaseService.FindAndLoad(Game, folder, out _);
            bool HasJersey(int id, int teamNum) => id == -1 || (jerseys != null && jerseys.Jerseys.Any(j => j.Id == id && j.TeamId == teamNum));
            if (!HasJersey(awayJersey, away) || !HasJersey(homeJersey, home))
                throw new InvalidDataException("A selected jersey ID does not belong to the chosen team in teamgear.dbf.");

            string stage = root.TryGetProperty("atmosphere", out var a) && a.ValueKind == JsonValueKind.String
                ? a.GetString() switch
                {
                    "OFF" => "OFF", "PLAYOFF" => "PLAYOFF", "ECR1" => "ECR1", "WCR1" => "WCR1",
                    "ECSF" => "ECSF", "WCSF" => "WCSF", "ECF" => "ECF", "WCF" => "WCF", "FINALS" => "FINALS",
                    _ => throw new InvalidDataException("Invalid playoff atmosphere stage.")
                }
                : throw new InvalidDataException("Game atmosphere is missing.");
            bool playoff = stage != "OFF";
            if (!root.TryGetProperty("series", out var series) || series.ValueKind != JsonValueKind.Object)
                throw new InvalidDataException("Playoff series configuration is missing.");
            int seriesGame = ReadRequiredNumber(series, "game");
            int seriesLength = ReadRequiredNumber(series, "length");
            int homeWins = ReadRequiredNumber(series, "homeWins");
            int awayWins = ReadRequiredNumber(series, "awayWins");
            if (seriesLength is not (1 or 3 or 5 or 7))
                throw new InvalidDataException("Series length must be 1, 3, 5, or 7 games.");
            if (!playoff)
            {
                // An exhibition must not inherit a forced playoff series.
                seriesGame = 0; seriesLength = 7; homeWins = -1; awayWins = -1;
            }
            else if (seriesGame == 0)
            {
                // Presentation stage still applies, but no forced series state.
                homeWins = -1; awayWins = -1;
            }
            else if (seriesGame < 1 || seriesGame > seriesLength ||
                     homeWins < 0 || awayWins < 0 || homeWins + awayWins != seriesGame - 1 ||
                     homeWins >= (seriesLength / 2 + 1) || awayWins >= (seriesLength / 2 + 1))
            {
                throw new InvalidDataException("Invalid playoff series state: game must be 1..series length, " +
                    "wins must be nonnegative and total game-1, and neither team may have clinched the series.");
            }
            // Do not trust a stale/forged browser selection: independently verify
            // that the chosen package is a directory in the installed game.
            string selectedOverlay = root.TryGetProperty("presentationPackage", out var overlayNode) &&
                overlayNode.ValueKind == JsonValueKind.String ? overlayNode.GetString() ?? "" : "";
            var allowedPackages = FindPresentationPackages(folder);
            if (selectedOverlay.Length > 0 &&
                (!IsValidPresentationName(selectedOverlay) ||
                 !allowedPackages.Contains(selectedOverlay, StringComparer.OrdinalIgnoreCase)))
                throw new InvalidDataException("Selected presentation package is no longer available in assets\\popups. Refresh Play Now.");
            // Match the actual case of the folder name when saving the native INI.
            if (selectedOverlay.Length > 0)
                selectedOverlay = allowedPackages.First(name => name.Equals(selectedOverlay, StringComparison.OrdinalIgnoreCase));
            var ini = IniDocument.Load(iniPath);
            if (ini.Get("OVERLAY", "CUSTOM_OVERLAY") is null || ini.Get("OVERLAY", "CUSTOM_OVERLAY_NAME") is null)
                throw new InvalidDataException("Installed main.ini is missing [OVERLAY] CUSTOM_OVERLAY or CUSTOM_OVERLAY_NAME.");
            // Verify the native launcher supports the actual boot keys; no fallback to
            // a legacy HTML preview or inferred hooks.
            foreach (var (section, key) in new[] {
                ("BOOTUP", "INTRO"), ("STARTUP", "AUTO_START_GAME"),
                ("STARTUP", "HOME_TEAMNUM"), ("STARTUP", "AWAY_TEAMNUM"),
                ("STARTUP", "HOME_JERSEY_ID"), ("STARTUP", "AWAY_JERSEY_ID"),
                ("STARTUP", "ARENA_TEAMNUM"), ("STARTUP", "ARENA_FORCE"),
                ("PLAYOFF", "FORCE_STAGE"), ("PLAYOFF", "GLOBAL_GAME_MODE"),
                ("PLAYOFF", "FORCE_SERIES_GAME"), ("PLAYOFF", "FORCE_SERIES_LENGTH"),
                ("PLAYOFF", "FORCE_HOME_WINS"), ("PLAYOFF", "FORCE_AWAY_WINS") })
            {
                if (ini.Get(section, key) is null)
                    throw new InvalidDataException($"Missing required launcher setting [{section}] {key}. Update your installed main.ini first.");
            }

            ini.Set("OVERLAY", "CUSTOM_OVERLAY", selectedOverlay.Length > 0 ? "1" : "0");
            ini.Set("OVERLAY", "CUSTOM_OVERLAY_NAME", selectedOverlay);
            ini.Set("BOOTUP", "INTRO", "0");
            ini.Set("STARTUP", "AUTO_START_GAME", "1");
            ini.Set("STARTUP", "HOME_TEAMNUM", home.ToString(CultureInfo.InvariantCulture));
            ini.Set("STARTUP", "AWAY_TEAMNUM", away.ToString(CultureInfo.InvariantCulture));
            ini.Set("STARTUP", "HOME_JERSEY_ID", homeJersey.ToString(CultureInfo.InvariantCulture));
            ini.Set("STARTUP", "AWAY_JERSEY_ID", awayJersey.ToString(CultureInfo.InvariantCulture));
            ini.Set("STARTUP", "ARENA_TEAMNUM", venue.ToString(CultureInfo.InvariantCulture));
            ini.Set("STARTUP", "ARENA_FORCE", arenaMode == "force" ? "1" : "0");
            ini.Set("PLAYOFF", "FORCE_STAGE", stage);
            // Enable the native game mode and presentation stage together for
            // every postseason stage; clear both for regular Play Now games.
            if (ini.Get("GAME_MODE", "FORCE_MODE") is not null) ini.Set("GAME_MODE", "FORCE_MODE", "OFF");
            ini.Set("PLAYOFF", "GLOBAL_GAME_MODE", playoff ? "1" : "0");
            ini.Set("PLAYOFF", "FORCE_SERIES_GAME", seriesGame.ToString(CultureInfo.InvariantCulture));
            ini.Set("PLAYOFF", "FORCE_SERIES_LENGTH", seriesLength.ToString(CultureInfo.InvariantCulture));
            ini.Set("PLAYOFF", "FORCE_HOME_WINS", homeWins.ToString(CultureInfo.InvariantCulture));
            ini.Set("PLAYOFF", "FORCE_AWAY_WINS", awayWins.ToString(CultureInfo.InvariantCulture));
            // The C++ GameSetup startup override expects five zero-based roster
            // slots in C,PF,SF,SG,PG order. These are ROSTERPOS 0..11, not PLAYERID.
            // Re-read the DBF and check both positions and Player IDs so stale UI
            // state cannot silently select a different player after roster changes.
            var playerData = PlayerDatabaseService.FindAndLoad(Game, folder, out var playerDiagnostic)
                ?? throw new InvalidDataException("Could not verify starting five against players.dbf: " + playerDiagnostic);
            var awayFive = ReadAndValidateStartingFive(root, "awayStarting5", "awayStartingPlayerIds", away,
                playerData.Players);
            var homeFive = ReadAndValidateStartingFive(root, "homeStarting5", "homeStartingPlayerIds", home,
                playerData.Players);
            if (ini.Get("STARTUP", "HOME_STARTING5") is null || ini.Get("STARTUP", "AWAY_STARTING5") is null)
                throw new InvalidDataException("main.ini is missing HOME_STARTING5 or AWAY_STARTING5.");
            ini.Set("STARTUP", "HOME_STARTING5", string.Join(",", homeFive));
            ini.Set("STARTUP", "AWAY_STARTING5", string.Join(",", awayFive));

            string keyboardStatus = "unchanged", gamepadStatus = "unchanged";
            if (root.TryGetProperty("assignment", out var assignment) && assignment.ValueKind == JsonValueKind.Object)
            {
                static string? Side(JsonElement obj, string key) =>
                    obj.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String
                        ? v.GetString()?.ToUpperInvariant() : null;
                static bool ValidSide(string? side) => side is "HOME" or "AWAY" or "NEUTRAL";
                string? keyboard = Side(assignment, "keyboard");
                if (!ValidSide(keyboard)) throw new InvalidDataException("Keyboard assignment is invalid.");
                if (ini.Get("CONTROLLERS", "ENABLED") is null || ini.Get("KEYBOARD", "ENABLED") is null)
                    throw new InvalidDataException("Installed main.ini does not contain the native controller setup keys.");
                string source = Side(assignment, "configSource") ?? "DOCUMENTS";
                if (source is not ("DOCUMENTS" or "INSTALLED")) throw new InvalidDataException("Invalid controller configuration source.");
                string configDir = source == "DOCUMENTS"
                    ? Path.Combine(FrontendGameDocumentsPath, "configs")
                    : Path.Combine(folder, "interface", "configs");
                static string ConfirmConfig(JsonElement obj, string key, string dir, string extension)
                {
                    if (!obj.TryGetProperty(key, out var node) || node.ValueKind != JsonValueKind.String)
                        throw new InvalidDataException($"Missing {key} controller configuration selection.");
                    var filename = node.GetString() ?? "";
                    if (filename.Length == 0) return ""; // empty = native/default config
                    if (filename != Path.GetFileName(filename) ||
                        !Path.GetExtension(filename).Equals(extension, StringComparison.OrdinalIgnoreCase) ||
                        !File.Exists(Path.Combine(dir, filename)))
                        throw new InvalidDataException($"Selected {key} configuration is not in {dir}: {filename}");
                    return filename;
                }
                string kfg = ConfirmConfig(assignment, "keyboardConfig", configDir, ".kfg");
                ini.Set("CONTROLLERS", "USE_DOCUMENTS_CONFIGS", source == "DOCUMENTS" ? "1" : "0");
                int keyboardLock = ReadRequiredNumber(assignment, "keyboardPlayerLock");
                if (keyboardLock is < -1 or > 4)
                    throw new InvalidDataException("Keyboard player lock must be EA default (-1) or native mode 0..4.");
                ini.Set("KEYBOARD", "CONFIG", kfg);
                ini.Set("KEYBOARD", "PLAYER_LOCK", keyboardLock.ToString(CultureInfo.InvariantCulture));
                ini.Set("KEYBOARD", "ENABLED", keyboard == "NEUTRAL" ? "0" : "1");
                ini.Set("KEYBOARD", "SIDE", keyboard!);
                keyboardStatus = keyboard + (kfg.Length > 0 ? " / " + kfg : " / native profile");

                var present = EnumerateFrontendControllers(out _).ToDictionary(d => d.Id, StringComparer.OrdinalIgnoreCase);
                if (!assignment.TryGetProperty("controllers", out var requested) || requested.ValueKind != JsonValueKind.Array)
                    throw new InvalidDataException("Controller assignment data is missing. Refresh Play Now.");
                if (requested.GetArrayLength() > 4)
                    throw new InvalidDataException("Up to four joystick assignments are supported by the native runtime.");
                var usedSlots = new HashSet<int>();
                // Clear old joystick overrides first: unplugged devices must not
                // inherit a previously enabled controller's side/configuration.
                for (int i = 1; i <= 4; i++)
                {
                    ini.Set($"JOYSTICK_{i}", "ENABLED", "0");
                    ini.Set($"JOYSTICK_{i}", "SIDE", "NEUTRAL");
                    ini.Set($"JOYSTICK_{i}", "PLAYER_LOCK", "-1");
                }
                int index = 0;
                foreach (var entry in requested.EnumerateArray())
                {
                    index++;
                    if (entry.ValueKind != JsonValueKind.Object) throw new InvalidDataException("Invalid joystick entry.");
                    var id = entry.GetProperty("id").GetString() ?? "";
                    string? side = Side(entry, "side");
                    if (!ValidSide(side)) throw new InvalidDataException("Invalid joystick side.");
                    if (!present.TryGetValue(id, out var device))
                        throw new InvalidDataException("A joystick was disconnected or changed. Refresh Controllers before launching.");
                    if (device.Api != "DirectInput" && side != "NEUTRAL")
                        throw new InvalidDataException($"{device.Name} is XInput-only; native DirectInput compatibility has not been confirmed.");
                    if (device.XInputBacked && side != "NEUTRAL")
                        throw new InvalidDataException($"{device.Name} is XInput-backed. Switch the controller to DirectInput mode (if available) and refresh devices.");
                    int playerLock = ReadRequiredNumber(entry, "playerLock");
                    if (playerLock is < -1 or > 4)
                        throw new InvalidDataException("Joystick player lock must be EA default (-1) or native mode 0..4.");
                    string jfg = ConfirmConfig(entry, "config", configDir, ".jfg");
                    int nativeSlot = ReadRequiredNumber(entry, "nativeSlot");
                    if (nativeSlot < -1 || nativeSlot > 6)
                        throw new InvalidDataException("Native joystick slot must be -1 or 0..6.");
                    if (side != "NEUTRAL" && nativeSlot == -1)
                        throw new InvalidDataException($"Choose the verified native slot for {device.Name} before assigning it to a team.");
                    if (side != "NEUTRAL" && jfg.Length > 0 && nativeSlot > 3 &&
                        (ini.Get($"JOYSTICK_{index}", "CONFIG_DEVICE_INDEX") is null ||
                         string.Equals(ini.Get($"JOYSTICK_{index}", "CONFIG_DEVICE_INDEX"), "AUTO", StringComparison.OrdinalIgnoreCase)))
                        throw new InvalidDataException($"Native slot {nativeSlot} cannot automatically derive a .jfg loader index. Configure JOYSTICK_{index}.CONFIG_DEVICE_INDEX explicitly, or use a verified slot 0..3.");
                    if (nativeSlot >= 0 && !usedSlots.Add(nativeSlot))
                        throw new InvalidDataException("Two controllers cannot use the same native joystick slot.");
                    string section = $"JOYSTICK_{index}";
                    ini.Set(section, "PLAYER_LOCK", playerLock.ToString(CultureInfo.InvariantCulture));
                    ini.Set(section, "CONFIG", jfg);
                    ini.Set(section, "NATIVE_SLOT", nativeSlot.ToString(CultureInfo.InvariantCulture));
                    ini.Set(section, "ENABLED", side == "NEUTRAL" ? "0" : "1");
                    ini.Set(section, "SIDE", side!);
                    if (side != "NEUTRAL") gamepadStatus = $"{device.Name}: {side} / slot {nativeSlot} / " + (jfg.Length > 0 ? jfg : "native profile");
                }
                ini.Set("CONTROLLERS", "ENABLED", keyboard == "NEUTRAL" && gamepadStatus == "unchanged" ? "0" : "1");
            }

            // One rolling backup, shared with Settings and the native Save action.
            // This is the immediate pre-launch state and can restore a failed launch.
            string backup = iniPath + ".bak";
            File.Copy(iniPath, backup, overwrite: true);
            Process process;
            try
            {
                ini.Save(iniPath);
                process = Process.Start(new ProcessStartInfo(exe) { WorkingDirectory = folder, UseShellExecute = true })
                    ?? throw new InvalidOperationException("Windows did not start the game process.");
            }
            catch
            {
                // Roll back boot settings only if saving or process startup failed.
                // Never roll back after the game has actually started.
                File.Copy(backup, iniPath, overwrite: true);
                throw;
            }
            Log($"Play Now launched {Game.DisplayName}: away TEAMNUM={away}, home TEAMNUM={home}, venue={venue}, jerseys={awayJersey}/{homeJersey}, HOME_STARTING5={string.Join(",", homeFive)}, AWAY_STARTING5={string.Join(",", awayFive)}, stage={stage}, overlay={(selectedOverlay.Length > 0 ? selectedOverlay : "EA default")}, series={seriesGame}/{seriesLength} ({homeWins}-{awayWins}). Keyboard={keyboardStatus}, gamepad={gamepadStatus}. main.ini backup: {backup}");
            try
            {
                ReplyPlayNow(new { type = "launchState", game = HtmlGameId(Game.Id),
                    exe = Path.GetFileName(exe), processId = process.Id,
                    notice = $"Process started. Home five={string.Join(",", homeFive)}; away five={string.Join(",", awayFive)}. Keyboard={keyboardStatus}; gamepad={gamepadStatus}." });
                NotifyFrontendState();
            }
            catch (Exception notifyError)
            {
                // A frontend notification failure does not undo a successful launch.
                Log("Game started, but frontend notification failed: " + notifyError.Message);
            }
            OnGameProcessStarted(process);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidDataException or InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            Log("Play Now launch rejected: " + e.Message);
            ReplyPlayNow(new { type = "launchState", game = HtmlGameId(Game.Id), error = e.Message });
        }
    }

    private static int[] ReadAndValidateStartingFive(
        JsonElement launch, string positionsKey, string idsKey, int teamNum,
        IReadOnlyList<PlayerEntry> playerDb)
    {
        if (!launch.TryGetProperty(positionsKey, out var positions) || positions.ValueKind != JsonValueKind.Array ||
            positions.GetArrayLength() != 5 ||
            !launch.TryGetProperty(idsKey, out var playerIds) || playerIds.ValueKind != JsonValueKind.Array ||
            playerIds.GetArrayLength() != 5)
            throw new InvalidDataException($"{positionsKey} requires exactly five roster positions and matching player IDs.");

        int[] selected = new int[5];
        var roster = playerDb.Where(p => p.Team == teamNum && p.RosterPos is >= 0 and <= 11).ToArray();
        var duplicates = roster.GroupBy(p => p.RosterPos).Where(g => g.Count() > 1).Select(g => g.Key).ToArray();
        if (duplicates.Length > 0)
            throw new InvalidDataException($"Team {teamNum} has duplicate ROSTERPOS values: {string.Join(",", duplicates)}.");
        var bySlot = roster.ToDictionary(p => p.RosterPos!.Value);
        for (int i = 0; i < selected.Length; ++i)
        {
            var item = positions[i];
            var idItem = playerIds[i];
            if (item.ValueKind != JsonValueKind.Number || !item.TryGetInt32(out var slot) ||
                slot < 0 || slot > 11 || idItem.ValueKind != JsonValueKind.Number ||
                !idItem.TryGetInt32(out var playerId))
                throw new InvalidDataException($"Invalid {positionsKey} entry at position {i}. ROSTERPOS must be 0–11.");
            if (!bySlot.TryGetValue(slot, out var actual) || actual.PlayerId != playerId)
                throw new InvalidDataException($"Team {teamNum}, ROSTERPOS {slot}: players.dbf has changed since the lineup was loaded. Reload Play Now.");
            selected[i] = slot;
        }
        if (selected.Distinct().Count() != 5)
            throw new InvalidDataException($"{positionsKey} contains duplicate starters.");
        return selected;
    }

    private static int ReadRequiredNumber(JsonElement obj, string name)
    {
        if (!obj.TryGetProperty(name, out var node) || node.ValueKind != JsonValueKind.Number || !node.TryGetInt32(out int n))
            throw new InvalidDataException($"Invalid or missing integer {name}.");
        return n;
    }
}
