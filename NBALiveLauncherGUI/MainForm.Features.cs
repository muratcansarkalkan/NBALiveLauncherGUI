using NBALiveLauncherGUI.Services;

namespace NBALiveLauncherGUI;

public sealed partial class MainForm
{
    readonly CheckBox controllersEnabled = new() { Text = "Enable automatic controller setup", AutoSize = true };
    readonly CheckBox keyboardEnabled = new() { Text = "Keyboard enabled", AutoSize = true };
    readonly ComboBox keyboardSide = Choice("HOME", "AWAY", "NEUTRAL");
    readonly ComboBox keyboardConfig = Choice();
    // Modes 0..4 are verified native mode values; their positional labels are not.
    readonly ComboBox keyboardPlayerLock = Choice("-1 - Game default", "0 - Mode 0", "1 - Mode 1", "2 - Mode 2", "3 - Mode 3", "4 - Mode 4");
    readonly CheckBox[] joystickEnabled = Enumerable.Range(0, 4).Select(_ => new CheckBox { Text = "Enabled", AutoSize = true }).ToArray();
    readonly ComboBox[] joystickSide = Enumerable.Range(0, 4).Select(_ => Choice("HOME", "AWAY", "NEUTRAL")).ToArray();
    readonly ComboBox[] joystickConfig = Enumerable.Range(0, 4).Select(_ => Choice()).ToArray();
    readonly ComboBox[] joystickPlayerLock = Enumerable.Range(0, 4)
        .Select(_ => Choice("-1 - Game default", "0 - Mode 0", "1 - Mode 1", "2 - Mode 2", "3 - Mode 3", "4 - Mode 4")).ToArray();
    readonly Label controllerSource = new() { AutoSize = true, MaximumSize = new Size(750, 0) };
    string? configSourceDirectory;
    readonly ComboBox playoffStage = Choice("OFF", "PLAYOFF", "ECSF", "WCSF", "ECF", "WCF", "FINALS");
    readonly CheckBox globalPlayoff = new() { Text = "Apply native playoff mode and round", AutoSize = true };
    readonly ComboBox seriesLength = Choice("1", "3", "5", "7");
    readonly ComboBox seriesGame = Choice();
    readonly ComboBox homeWins = Choice();
    readonly ComboBox awayWins = Choice();
    readonly CheckBox playoffLog = new() { Text = "Log playoff diagnostics", AutoSize = true };
    readonly ComboBox forceMode = Choice("OFF", "ALLSTAR", "ROOKIE");
    readonly Label seriesStatus = new() { AutoSize = true, MaximumSize = new Size(740, 0) };
    bool changingSeries;

    static ComboBox Choice(params string[] options)
    {
        var c = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Width = 220 };
        c.Items.AddRange(options.Cast<object>().ToArray());
        if (c.Items.Count > 0) c.SelectedIndex = 0;
        return c;
    }
    static void SelectPlayerLock(ComboBox c, int mode) =>
        c.SelectedIndex = mode is >= -1 and <= 4 ? mode + 1 : 0;
    static string SelectedPlayerLock(ComboBox c) =>
        (c.SelectedIndex - 1).ToString(System.Globalization.CultureInfo.InvariantCulture);
    static string Selected(ComboBox c, string fallback) => c.SelectedItem?.ToString() ?? fallback;
    static void SelectValue(ComboBox c, string? value, string fallback)
    {
        int index = c.FindStringExact(value ?? fallback);
        if (index < 0) index = c.FindStringExact(fallback);
        c.SelectedIndex = index >= 0 ? index : (c.Items.Count > 0 ? 0 : -1);
    }
    static void SetItems(ComboBox c, IEnumerable<string> items, string? desired)
    {
        c.BeginUpdate(); c.Items.Clear(); c.Items.AddRange(items.Cast<object>().ToArray());
        if (desired != null) SelectValue(c, desired, desired);
        c.EndUpdate();
    }
    void RefreshControllerConfigurations(bool manual = false)
    {
        string docs = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), Game.DocumentsFolder, "configs");
        string installed = Path.Combine(GameConfig.GameDirectory ?? "", "interface", "configs");
        string? activeDir = new[] { docs, installed }.FirstOrDefault(dir => Directory.Exists(dir) &&
            (Directory.EnumerateFiles(dir, "*.kfg").Any() || Directory.EnumerateFiles(dir, "*.jfg").Any()));
        string[] Discover(string ext)
        {
            if (activeDir is null) return Array.Empty<string>();
            try { return Directory.EnumerateFiles(activeDir).Where(f => Path.GetExtension(f).Equals(ext, StringComparison.OrdinalIgnoreCase))
                .Select(Path.GetFileName).Where(x => !string.IsNullOrWhiteSpace(x)).Select(x => x!)
                .Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(x => x, StringComparer.OrdinalIgnoreCase).ToArray(); }
            catch (IOException) { return Array.Empty<string>(); }
            catch (UnauthorizedAccessException) { return Array.Empty<string>(); }
        }
        var kfiles = Discover(".kfg");
        var jfiles = Discover(".jfg");
        string? ksource = kfiles.Length > 0 ? activeDir : null;
        string? jsource = jfiles.Length > 0 ? activeDir : null;
        string? desiredKeyboard = manual ? keyboardConfig.SelectedItem?.ToString() : IniDocument.Load(IniPath).Get("KEYBOARD", "CONFIG");
        SetItems(keyboardConfig, kfiles, desiredKeyboard);
        for (int i = 0; i < 4; i++)
        {
            string? desired = manual ? joystickConfig[i].SelectedItem?.ToString() : IniDocument.Load(IniPath).Get($"JOYSTICK_{i + 1}", "CONFIG");
            SetItems(joystickConfig[i], jfiles, desired);
        }
        configSourceDirectory = ksource ?? jsource;
        controllerSource.Text = $"Keyboard: {ksource ?? "No .kfg files found"}\nJoysticks: {jsource ?? "No .jfg files found"}";
        if (manual) Log("Controller configurations refreshed.");
    }
    void UpdateSeriesChoices()
    {
        int n = int.Parse(Selected(seriesLength, "7"));
        string oldGame = Selected(seriesGame, "0"), oldHome = Selected(homeWins, "-1"), oldAway = Selected(awayWins, "-1");
        changingSeries = true;
        SetItems(seriesGame, new[] { "0" }.Concat(Enumerable.Range(1, n).Select(x => x.ToString())), oldGame);
        SetItems(homeWins, new[] { "-1" }.Concat(Enumerable.Range(0, (n + 1) / 2).Select(x => x.ToString())), oldHome);
        SetItems(awayWins, new[] { "-1" }.Concat(Enumerable.Range(0, (n + 1) / 2).Select(x => x.ToString())), oldAway);
        changingSeries = false; UpdateSeriesStatus();
    }
    bool IsSeriesValid()
    {
        int n = int.Parse(Selected(seriesLength, "7")); int g = int.Parse(Selected(seriesGame, "0"));
        int h = int.Parse(Selected(homeWins, "-1")); int a = int.Parse(Selected(awayWins, "-1"));
        return g >= 1 && g <= n && h >= 0 && a >= 0 && h <= (n - 1) / 2 && a <= (n - 1) / 2 && h + a == g - 1;
    }
    void UpdateSeriesStatus()
    {
        if (seriesStatus is null) return;
        bool stage = Selected(playoffStage, "OFF") != "OFF";
        bool mode = Selected(forceMode, "OFF") != "OFF";
        seriesStatus.Text = mode ? "Special game mode takes priority; playoff forcing will not apply."
            : !stage ? "Native playoff stage; no forced series context."
            : !globalPlayoff.Checked ? "Stadium stage only; series context inactive."
            : Selected(seriesGame, "0") == "0" ? "Stage forced; series context disabled (game 0)."
            : IsSeriesValid() ? "Valid forced series context." : "Invalid series: home + away wins must equal game number minus one; neither team can have clinched.";
    }
    void LoadExtraIni(IniDocument ini)
    {
        controllersEnabled.Checked = ini.GetInt("CONTROLLERS", "ENABLED", 0) != 0;
        keyboardEnabled.Checked = ini.GetInt("KEYBOARD", "ENABLED", 0) != 0;
        SelectValue(keyboardSide, ini.Get("KEYBOARD", "SIDE"), "NEUTRAL");
        SelectPlayerLock(keyboardPlayerLock, ini.GetInt("KEYBOARD", "PLAYER_LOCK", -1));
        for (int i = 0; i < 4; i++)
        {
            string sec = $"JOYSTICK_{i + 1}";
            joystickEnabled[i].Checked = ini.GetInt(sec, "ENABLED", 0) != 0;
            SelectValue(joystickSide[i], ini.Get(sec, "SIDE"), "NEUTRAL");
            SelectPlayerLock(joystickPlayerLock[i], ini.GetInt(sec, "PLAYER_LOCK", -1));
        }
        SelectValue(playoffStage, ini.Get("PLAYOFF", "FORCE_STAGE"), "OFF");
        globalPlayoff.Checked = ini.GetInt("PLAYOFF", "GLOBAL_GAME_MODE", 0) != 0;
        SelectValue(seriesLength, ini.Get("PLAYOFF", "FORCE_SERIES_LENGTH"), "7");
        UpdateSeriesChoices();
        SelectValue(seriesGame, ini.Get("PLAYOFF", "FORCE_SERIES_GAME"), "0");
        SelectValue(homeWins, ini.Get("PLAYOFF", "FORCE_HOME_WINS"), "-1");
        SelectValue(awayWins, ini.Get("PLAYOFF", "FORCE_AWAY_WINS"), "-1");
        playoffLog.Checked = ini.GetInt("PLAYOFF", "LOG_STATE", 0) != 0;
        SelectValue(forceMode, ini.Get("GAME_MODE", "FORCE_MODE"), "OFF");
        UpdateSeriesStatus();
    }
    bool SaveExtraIni(IniDocument ini)
    {
        string stage = Selected(playoffStage, "OFF"), mode = Selected(forceMode, "OFF");
        int game = int.Parse(Selected(seriesGame, "0"));
        if (stage != "OFF" && globalPlayoff.Checked && game > 0 && !IsSeriesValid())
        {
            MessageBox.Show("Invalid forced series: home wins + away wins must equal upcoming game - 1, and neither team may already have clinched.", "Playoff configuration");
            return false;
        }
        if (controllersEnabled.Checked)
        {
            if (keyboardEnabled.Checked && keyboardConfig.SelectedItem is null) { MessageBox.Show("No keyboard .kfg configuration available. Refresh configurations or disable the keyboard override."); return false; }
            for (int i = 0; i < 4; i++) if (joystickEnabled[i].Checked && joystickConfig[i].SelectedItem is null)
            { MessageBox.Show($"No .jfg configuration available for Joystick {i + 1}."); return false; }
        }
        ini.Set("CONTROLLERS", "ENABLED", controllersEnabled.Checked ? "1" : "0");
        // Native runtime uses this to resolve the selected filename. Keep source consistent.
        string docs = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), Game.DocumentsFolder, "configs");
        bool useDocs = string.Equals(configSourceDirectory, docs, StringComparison.OrdinalIgnoreCase);
        ini.Set("CONTROLLERS", "USE_DOCUMENTS_CONFIGS", useDocs ? "1" : "0");
        ini.Set("KEYBOARD", "ENABLED", keyboardEnabled.Checked ? "1" : "0");
        ini.Set("KEYBOARD", "SIDE", Selected(keyboardSide, "NEUTRAL"));
        ini.Set("KEYBOARD", "PLAYER_LOCK", SelectedPlayerLock(keyboardPlayerLock));
        if (keyboardConfig.SelectedItem != null) ini.Set("KEYBOARD", "CONFIG", Selected(keyboardConfig, ""));
        for (int i = 0; i < 4; i++)
        {
            string sec = $"JOYSTICK_{i + 1}";
            ini.Set(sec, "ENABLED", joystickEnabled[i].Checked ? "1" : "0");
            ini.Set(sec, "NATIVE_SLOT", i.ToString());
            ini.Set(sec, "SIDE", Selected(joystickSide[i], "NEUTRAL"));
            ini.Set(sec, "PLAYER_LOCK", SelectedPlayerLock(joystickPlayerLock[i]));
            if (joystickConfig[i].SelectedItem != null) ini.Set(sec, "CONFIG", Selected(joystickConfig[i], ""));
        }
        ini.Set("PLAYOFF", "FORCE_STAGE", stage);
        ini.Set("PLAYOFF", "GLOBAL_GAME_MODE", globalPlayoff.Checked ? "1" : "0");
        ini.Set("PLAYOFF", "FORCE_SERIES_LENGTH", Selected(seriesLength, "7"));
        ini.Set("PLAYOFF", "FORCE_SERIES_GAME", Selected(seriesGame, "0"));
        ini.Set("PLAYOFF", "FORCE_HOME_WINS", Selected(homeWins, "-1"));
        ini.Set("PLAYOFF", "FORCE_AWAY_WINS", Selected(awayWins, "-1"));
        ini.Set("PLAYOFF", "LOG_STATE", playoffLog.Checked ? "1" : "0");
        ini.Set("GAME_MODE", "FORCE_MODE", mode);
        return true;
    }
}
