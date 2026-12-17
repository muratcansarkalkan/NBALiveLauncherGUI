using System.Diagnostics;
using NBALiveLauncherGUI.Models;
using NBALiveLauncherGUI.Services;

namespace NBALiveLauncherGUI;

public sealed partial class MainForm : Form
{
    readonly ConfigService configService = new(); readonly ProfileService profiles; LauncherConfig config;
    GameDefinition Game => (GameDefinition)cboGame.SelectedItem!; GameConfig GameConfig => configService.GetGame(config, Game.Id);
    readonly ComboBox cboGame = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 180 };
    readonly TextBox txtGameDir = new() { Dock = DockStyle.Fill }; readonly Button btnBrowse = new() { Text = "Browse...", AutoSize = true }; readonly Button btnLaunch = new() { Text = "Launch Game", AutoSize = true };
    readonly TabControl tabs = new() { Dock = DockStyle.Fill }; readonly ListBox lstProfiles = new() { Dock = DockStyle.Fill }; readonly Label lblActive = new() { AutoSize = true };
    readonly TextBox log = new() { Dock = DockStyle.Fill, Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical };
    readonly ComboBox cboHome = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 300 }; readonly ComboBox cboAway = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 300 }; readonly Label lblDb = new() { AutoSize = true, MaximumSize = new Size(720, 0) };
    readonly ComboBox resolution = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 180 }; readonly NumericUpDown msaa = new() { Minimum = 1, Maximum = 16, Width = 70 };
    readonly CheckBox supersampling = new() { Text = "Enable supersampling" };
    readonly CheckBox aaDebug = new() { Text = "Anti-aliasing debugging" };
    readonly CheckBox fastLoading = new() { Text = "Fast loading (FAST_FILE_WAIT)", AutoSize = true };
    readonly ComboBox supersamplePercent = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 205 };
    readonly CheckBox windowed = new() { Text = "Windowed" }, aa = new() { Text = "Anti-aliasing" }, intro = new() { Text = "Show intro" }, overlay = new() { Text = "Custom overlay" }; readonly TextBox overlayName = new() { Width = 180 };
    readonly ComboBox shotFormat = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 100 }; readonly TextBox shotDir = new() { Width = 420 };
    readonly FlowLayoutPanel debugPanel = new() { Dock = DockStyle.Top, AutoSize = true, FlowDirection = FlowDirection.TopDown, WrapContents = false }; readonly Dictionary<string, CheckBox> debugChecks = new(StringComparer.OrdinalIgnoreCase);
    readonly CheckBox lighting = new() { Text = "Enable stadium colour lighting" }; readonly NumericUpDown lightScale = new() { DecimalPlaces = 2, Increment = .05M, Minimum = 0, Maximum = 10, Width = 100 }; readonly Panel lightingPanel = new() { Dock = DockStyle.Top, AutoSize = true };
    bool loading;

    public MainForm()
    {
        Text = "NBA Live Launcher GUI"; Width = 980; Height = 720; MinimumSize = new Size(850, 620); StartPosition = FormStartPosition.CenterScreen;
        // These choices are still read by LoadIni(), even though their old
        // WinForms Game Settings tab has been removed in favor of WebView2.
        // Selecting index 0 on an empty ComboBox crashes the main form constructor.
        supersamplePercent.Items.AddRange(new object[] {
            "Legacy scaling (0 / SUPERSAMPLE_SCALE)",
            "125% (1.25×)", "150% (1.50×)", "175% (1.75×)", "200% (2.00×)"
        });
        shotFormat.Items.AddRange(new object[] { "png", "tga" });
        config = configService.Load(); profiles = new(configService); BuildUi();
        cboGame.Items.AddRange(GameDefinition.All); cboGame.SelectedItem = GameDefinition.All.FirstOrDefault(g => g.Id == config.SelectedGame) ?? GameDefinition.All[0];
        cboGame.SelectedIndexChanged += (_, __) => SwitchGame(); btnBrowse.Click += (_, __) => BrowseGame(); btnLaunch.Click += (_, __) => Launch(); txtGameDir.Leave += (_, __) => { if (!loading) { GameConfig.GameDirectory = txtGameDir.Text.Trim(); SaveConfig(); RefreshAll(); NotifyFrontendState(); } };
        SwitchGame();
        Shown += async (_, __) => await InitializeFrontendAsync();
    }

    void BuildUi()
    {
        var top = new TableLayoutPanel { Dock = DockStyle.Top, Height = 42, ColumnCount = 6, Padding = new Padding(8) }; top.ColumnStyles.Add(new(SizeType.AutoSize)); top.ColumnStyles.Add(new(SizeType.AutoSize)); top.ColumnStyles.Add(new(SizeType.Percent, 100)); top.ColumnStyles.Add(new(SizeType.AutoSize)); top.ColumnStyles.Add(new(SizeType.AutoSize));
        top.Controls.Add(new Label { Text = "Game", AutoSize = true, Anchor = AnchorStyles.Left }, 0, 0); top.Controls.Add(cboGame, 1, 0); top.Controls.Add(txtGameDir, 2, 0); top.Controls.Add(btnBrowse, 3, 0); top.Controls.Add(btnLaunch, 4, 0); Controls.Add(tabs); Controls.Add(top);
        // Game Settings, Controllers and Game Presentation have moved to WebView2.
        // Keep the related configuration/backend services, but do not construct legacy tabs.
        BuildFrontendTab();
        tabs.TabPages.Add(BuildProfiles());
        tabs.TabPages.Add(BuildLog());
    }
    TabPage BuildProfiles()
    {
        var page = new TabPage("Profiles"); var split = new SplitContainer { Dock = DockStyle.Fill, SplitterDistance = 260 }; split.Panel1.Padding = new Padding(10); split.Panel1.Controls.Add(lstProfiles); split.Panel1.Controls.Add(new Label { Text = "Profiles", Dock = DockStyle.Top, Height = 25 });
        var buttons = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.TopDown, Padding = new Padding(15), WrapContents = false };
        foreach (var (text, act) in new (string, Action)[] { ("Activate", ActivateProfile), ("Deactivate", DeactivateProfile), ("New...", NewProfile), ("Import Folder...", ImportProfile), ("Rename...", RenameProfile), ("Delete", DeleteProfile), ("Open Folder", OpenProfileFolder), ("Refresh", RefreshProfiles) }) { var b = new Button { Text = text, Width = 150, Height = 30 }; b.Click += (_, __) => Safe(act); buttons.Controls.Add(b); }
        buttons.Controls.Add(new Label { Text = "Active profile:", AutoSize = true, Margin = new Padding(3, 15, 3, 0) }); buttons.Controls.Add(lblActive); split.Panel2.Controls.Add(buttons); page.Controls.Add(split); return page;
    }
    TabPage BuildDebug() { var page = new TabPage("Debug"); var p = new Panel { Dock = DockStyle.Fill, Padding = new Padding(15) }; p.Controls.Add(debugPanel); var save = new Button { Text = "Save Debug Settings", Dock = DockStyle.Bottom, Height = 36 }; save.Click += (_, __) => SaveDebug(); p.Controls.Add(save); page.Controls.Add(p); return page; }
    TabPage BuildLog() { var p = new TabPage("Activity Log"); p.Padding = new Padding(10); p.Controls.Add(log); return p; }
    static Label Heading(string t) => new() { Text = t, Font = new Font(SystemFonts.DefaultFont, FontStyle.Bold), AutoSize = true, Margin = new Padding(0, 12, 0, 4) };
    static FlowLayoutPanel Row(params Control[] c) { var p = new FlowLayoutPanel { AutoSize = true, WrapContents = false, Margin = new Padding(0, 3, 0, 3) }; p.Controls.AddRange(c); foreach (Control x in c) x.Margin = new Padding(3, 5, 6, 3); return p; }

    void SwitchGame() { if (cboGame.SelectedItem is null) return; loading = true; config.SelectedGame = Game.Id; txtGameDir.Text = GameConfig.GameDirectory; loading = false; SaveConfig(); RefreshAll(); NotifyFrontendState(); }
    void RefreshAll() { LoadIni(); LoadTeams(); RefreshControllerConfigurations(); RefreshProfiles(); BuildDebugControls(); RefreshSettingsDatTab(); }

    private void InitializeComponent()
    {

    }

    string IniPath => Path.Combine(GameConfig.GameDirectory, "main.ini");
    void LoadIni()
    {
        loading = true; var ini = IniDocument.Load(IniPath); windowed.Checked = ini.GetInt("DISPLAY", "WINDOWED", 1) != 0; LoadResolution(ini.GetInt("DISPLAY", "RES_X", 1366), ini.GetInt("DISPLAY", "RES_Y", 768)); aa.Checked = ini.GetInt("DISPLAY", "ANTI_ALIASING", 0) != 0; msaa.Value = Clamp(ini.GetInt("DISPLAY", "MSAA_SAMPLES", 4), msaa);
        supersampling.Checked = ini.GetInt("DISPLAY", "SUPERSAMPLING", 0) != 0;
        int ssPercent = ini.GetInt("DISPLAY", "SUPERSAMPLE_PERCENT", 0);
        supersamplePercent.SelectedIndex = ssPercent switch { 125 => 1, 150 => 2, 175 => 3, 200 => 4, _ => 0 };
        supersamplePercent.Enabled = supersampling.Checked;
        aaDebug.Checked = ini.GetInt("DISPLAY", "ANTI_ALIAS_DEBUGGING", 0) != 0; intro.Checked = ini.GetInt("BOOTUP", "INTRO", 1) != 0; fastLoading.Checked = ini.GetInt("LOADING", "FAST_FILE_WAIT", 1) != 0; overlay.Checked = ini.GetInt("OVERLAY", "CUSTOM_OVERLAY", 0) != 0; overlayName.Text = ini.Get("OVERLAY", "CUSTOM_OVERLAY_NAME") ?? "TEST"; shotFormat.SelectedItem = (ini.Get("SCREENSHOT", "FORMAT") ?? "png").ToLowerInvariant(); if (shotFormat.SelectedIndex < 0) shotFormat.SelectedIndex = 0; shotDir.Text = ini.Get("SCREENSHOT", "DIRECTORY") ?? ""; lighting.Checked = ini.GetInt("LIGHTING", "ENABLE", 1) != 0; decimal.TryParse(ini.Get("LIGHTING", "STADIUM_COLOUR_SCALE"), out var ls); lightScale.Value = Math.Clamp(ls == 0 ? 1 : ls, lightScale.Minimum, lightScale.Maximum); lightingPanel.Visible = Game.Id == "2005"; LoadExtraIni(ini); loading = false;
    }

    sealed record ResolutionOption(int Width, int Height, bool IsCustom = false)
    {
        public override string ToString() => IsCustom ? $"Custom: {Width} × {Height}" : $"{Width} × {Height}";
    }
    static readonly ResolutionOption[] Resolutions050607 =
    {
        new(640,480), new(800,600), new(1024,768), new(1280,720), new(1280,1024),
        new(1366,768), new(1440,900), new(1600,900), new(1920,1080), new(2560,1440)
    };
    static readonly ResolutionOption[] Resolutions08 =
    {
        new(640,480), new(800,600), new(1024,768), new(1280,720), new(1280,1024),
        new(1366,768), new(1440,900), new(1600,900), new(1600,1200), new(1680,1050),
        new(1920,1080), new(2560,1440), new(3440,1440), new(3840,1080), new(3840,1200), new(3840,1600)
    };
    void LoadResolution(int width, int height)
    {
        var supported = Game.Id == "08" ? Resolutions08 : Resolutions050607;
        resolution.BeginUpdate();
        resolution.Items.Clear();
        resolution.Items.AddRange(supported.Cast<object>().ToArray());
        var match = supported.FirstOrDefault(r => r.Width == width && r.Height == height);
        if (match is not null) resolution.SelectedItem = match;
        else
        {
            var custom = new ResolutionOption(width, height, true);
            resolution.Items.Insert(0, custom);
            resolution.SelectedItem = custom;
        }
        resolution.EndUpdate();
    }
    static decimal Clamp(int v, NumericUpDown n) => Math.Clamp(v, n.Minimum, n.Maximum);
    bool SaveIni()
    {
        if (!Directory.Exists(GameConfig.GameDirectory)) { MessageBox.Show("Choose the game directory first."); return false; }
        if (!PreparePracticeForSave()) return false;
        var ini = IniDocument.Load(IniPath); ini.Set("DISPLAY", "WINDOWED", windowed.Checked ? "1" : "0"); var selectedResolution = resolution.SelectedItem as ResolutionOption; if (selectedResolution is not null) { ini.Set("DISPLAY", "RES_X", selectedResolution.Width.ToString()); ini.Set("DISPLAY", "RES_Y", selectedResolution.Height.ToString()); }
        ini.Set("DISPLAY", "ANTI_ALIASING", aa.Checked ? "1" : "0"); ini.Set("DISPLAY", "MSAA_SAMPLES", ((int)msaa.Value).ToString());
        ini.Set("DISPLAY", "SUPERSAMPLING", supersampling.Checked ? "1" : "0");
        ini.Set("DISPLAY", "SUPERSAMPLE_PERCENT", (new[] { 0, 125, 150, 175, 200 })[Math.Max(0, supersamplePercent.SelectedIndex)].ToString());
        ini.Set("OVERLAY", "CUSTOM_OVERLAY", overlay.Checked ? "1" : "0"); ini.Set("OVERLAY", "CUSTOM_OVERLAY_NAME", overlayName.Text.Trim()); ini.Set("STARTUP", "HOME_TEAMNUM", SelectedTeam(cboHome).ToString()); ini.Set("STARTUP", "AWAY_TEAMNUM", SelectedTeam(cboAway).ToString()); ini.Set("SCREENSHOT", "FORMAT", shotFormat.SelectedItem?.ToString() ?? "png"); ini.Set("SCREENSHOT", "DIRECTORY", shotDir.Text.Trim()); if (Game.Id == "2005") { ini.Set("LIGHTING", "ENABLE", lighting.Checked ? "1" : "0"); ini.Set("LIGHTING", "STADIUM_COLOUR_SCALE", lightScale.Value.ToString(System.Globalization.CultureInfo.InvariantCulture)); }
        if (!SaveExtraIni(ini)) return false; if (Game.Id == "06") WritePracticeIni(ini); if (File.Exists(IniPath)) File.Copy(IniPath, IniPath + ".bak", true); ini.Save(IniPath); Log("Saved main.ini"); return true;
    }
    int SelectedTeam(ComboBox c) => c.SelectedItem is TeamChoice t ? t.Id : -1;
    sealed record TeamChoice(int Id, string Name) { public override string ToString() => Name; }
    void LoadTeams()
    {
        int home = IniDocument.Load(IniPath).GetInt("STARTUP", "HOME_TEAMNUM", -1), away = IniDocument.Load(IniPath).GetInt("STARTUP", "AWAY_TEAMNUM", -1); var r = TeamDatabaseService.FindAndLoad(Game, GameConfig.GameDirectory); var choices = new List<TeamChoice> { new(-1, "Game Default") }; if (r != null) choices.AddRange(r.Teams.Select(t => new TeamChoice(t.TeamNum, t.DisplayName))); FillTeam(cboHome, choices, home); FillTeam(cboAway, choices, away); lblDb.Text = r is null ? "No valid teams.dbf found — Game Default/manual INI remains available." : $"Teams loaded from: {r.Path}";
    }
    static void FillTeam(ComboBox c, List<TeamChoice> items, int selected) { c.BeginUpdate(); c.Items.Clear(); c.Items.AddRange(items.Cast<object>().ToArray()); c.SelectedItem = items.FirstOrDefault(x => x.Id == selected) ?? items[0]; c.EndUpdate(); }
    void BuildDebugControls() { debugPanel.Controls.Clear(); debugChecks.Clear(); var ini = IniDocument.Load(IniPath); var keys = new List<(string, string)> { ("CONSOLE", "Debug console"), ("FILES", "File logging"), ("ASSET_FILES", "Asset file logging"), ("ANIMBANK", "Animation bank pairs"), ("CRASHES", "Crash diagnostics") }; if (Game.Id is "2005" or "06") { keys.Insert(2, ("FAILED_FILES", "Failed files")); keys.Insert(3, ("FILE_CALLERS", "File callers")); } if (Game.Id == "07") keys.Add(("LIVE07_CLEANUP_FIX", "Live 07 cleanup fix")); foreach (var (key, label) in keys) { var cb = new CheckBox { Text = label, AutoSize = true, Checked = ini.GetInt("DEBUG", key, key == "LIVE07_CLEANUP_FIX" ? 1 : 0) != 0 }; if ((Game.Id is "07" or "08") && key == "FILES") cb.Text += " (runtime low-level hooks disabled for this game)"; debugChecks[key] = cb; debugPanel.Controls.Add(cb); } }
    void SaveDebug() { if (!Directory.Exists(GameConfig.GameDirectory)) { MessageBox.Show("Choose the game directory first."); return; } var ini = IniDocument.Load(IniPath); foreach (var kv in debugChecks) ini.Set("DEBUG", kv.Key, kv.Value.Checked ? "1" : "0"); ini.Save(IniPath); Log("Saved debug settings"); }

    void BrowseGame() { using var d = new FolderBrowserDialog { Description = $"Select {Game.DisplayName} game directory", UseDescriptionForTitle = true }; if (d.ShowDialog() != DialogResult.OK) return; txtGameDir.Text = d.SelectedPath; GameConfig.GameDirectory = d.SelectedPath; SaveConfig(); RefreshAll(); NotifyFrontendState(); }
    void BrowseScreenshot() { using var d = new FolderBrowserDialog { Description = "Select screenshot directory", UseDescriptionForTitle = true }; if (d.ShowDialog() == DialogResult.OK) shotDir.Text = d.SelectedPath; }
    void Launch()
    {
        try
        {
            var process = StartGameNormally();
            OnGameProcessStarted(process);
        }
        catch (Exception ex)
        {
            Log("Normal game launch failed: " + ex.Message);
            MessageBox.Show(ex.Message, "Unable to start game", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
    void RefreshProfiles() { lstProfiles.Items.Clear(); foreach (var p in profiles.List(Game)) lstProfiles.Items.Add(p); var st = profiles.LoadState(Game); lblActive.Text = st.ActiveProfile ?? "None"; GameConfig.ActiveProfile = st.ActiveProfile; SaveConfig(); }
    string? SelectedProfile => lstProfiles.SelectedItem?.ToString();
    void ActivateProfile() { if (SelectedProfile is not string p) throw new InvalidOperationException("Select a profile."); profiles.Activate(Game, p, GameConfig.GameDirectory, Log); RefreshProfiles(); }
    void DeactivateProfile() { profiles.Deactivate(Game, GameConfig.GameDirectory, Log); RefreshProfiles(); }
    void NewProfile() { string? n = Prompt("New profile", "Profile name:"); if (n != null) { profiles.Create(Game, n); RefreshProfiles(); } }
    void ImportProfile() { using var d = new FolderBrowserDialog { Description = "Select a profile folder containing assets and/or nba", UseDescriptionForTitle = true }; if (d.ShowDialog() != DialogResult.OK) return; string? n = Prompt("Import profile", "Profile name:", new DirectoryInfo(d.SelectedPath).Name); if (n != null) { profiles.Import(Game, d.SelectedPath, n); RefreshProfiles(); } }
    void RenameProfile() { if (SelectedProfile is not string p) throw new InvalidOperationException("Select a profile."); if (profiles.LoadState(Game).ActiveProfile == p) throw new InvalidOperationException("Deactivate the profile before renaming it."); string? n = Prompt("Rename profile", "New name:", p); if (n != null) { profiles.Rename(Game, p, n); RefreshProfiles(); } }
    void DeleteProfile() { if (SelectedProfile is not string p) throw new InvalidOperationException("Select a profile."); if (profiles.LoadState(Game).ActiveProfile == p) throw new InvalidOperationException("Deactivate the profile before deleting it."); if (MessageBox.Show($"Delete profile '{p}'?", "Confirm", MessageBoxButtons.YesNo) == DialogResult.Yes) { profiles.Delete(Game, p); RefreshProfiles(); } }
    void OpenProfileFolder() { string p = SelectedProfile is string s ? Path.Combine(profiles.GameProfiles(Game), s) : profiles.GameProfiles(Game); Directory.CreateDirectory(p); Process.Start(new ProcessStartInfo("explorer.exe", $"\"{p}\"") { UseShellExecute = true }); }
    void SaveConfig() { configService.Save(config); }
    void Log(string s) { log.AppendText($"[{DateTime.Now:HH:mm:ss}] {s}{Environment.NewLine}"); }
    void Safe(Action a) { try { a(); } catch (Exception ex) { Log("ERROR: " + ex.Message); MessageBox.Show(ex.Message, "NBA Live Launcher GUI", MessageBoxButtons.OK, MessageBoxIcon.Error); } }
    static string? Prompt(string title, string label, string initial = "") { using var f = new Form { Text = title, Width = 400, Height = 150, StartPosition = FormStartPosition.CenterParent, FormBorderStyle = FormBorderStyle.FixedDialog, MinimizeBox = false, MaximizeBox = false }; var l = new Label { Text = label, Left = 12, Top = 12, AutoSize = true }; var t = new TextBox { Left = 12, Top = 35, Width = 355, Text = initial }; var ok = new Button { Text = "OK", DialogResult = DialogResult.OK, Left = 211, Top = 70, Width = 75 }; var cancel = new Button { Text = "Cancel", DialogResult = DialogResult.Cancel, Left = 292, Top = 70, Width = 75 }; f.Controls.AddRange(new Control[] { l, t, ok, cancel }); f.AcceptButton = ok; f.CancelButton = cancel; return f.ShowDialog() == DialogResult.OK ? t.Text.Trim() : null; }
}
