using NBALiveLauncherGUI.Models;
using NBALiveLauncherGUI.Services;

namespace NBALiveLauncherGUI;

public sealed partial class MainForm
{
    private readonly CheckBox practiceProfile = new() { Text = "Prepare Individual Practice profile", AutoSize = true };
    private readonly TextBox practicePlayerSearch = new() { Width = 260, PlaceholderText = "Search player name or ID" };
    private readonly ComboBox practicePlayer = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 400 };
    private readonly ComboBox practiceJersey = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 400 };
    private readonly Label practiceJerseyStatus = new() { AutoSize = true, MaximumSize = new Size(780, 0) };
    private readonly CheckBox practiceKeyboardEnabled = new() { Text = "Use keyboard profile (shared with Controllers)", AutoSize = true };
    private readonly ComboBox practiceKeyboardConfig = Choice();
    private readonly Label practiceDbStatus = new() { AutoSize = true, MaximumSize = new Size(780, 0) };
    private readonly Label practiceStatus = new()
    {
        AutoSize = true, MaximumSize = new Size(780, 0),
        Text = "NBA Live 06: Practice player and jersey selection are applied by the native launcher. " +
               "Automatic 3D Practice startup remains experimental. Other game versions are not yet supported."
    };
    private IReadOnlyList<PlayerEntry> practiceAllPlayers = Array.Empty<PlayerEntry>();
    private IReadOnlyList<JerseyEntry> practiceAllJerseys = Array.Empty<JerseyEntry>();
    private int practiceRequestedId = -1;
    private int practiceRequestedJerseyId = -1;
    private bool practiceRefreshingJerseyChoices;
    private sealed record PracticeJerseyChoice(int Id, string Name)
    {
        public override string ToString() => Name;
    }

    TabPage BuildPractice()
    {
        var page = new TabPage("Individual Practice");
        var panel = new FlowLayoutPanel
        {
            Dock = DockStyle.Fill, AutoScroll = true, Padding = new Padding(15),
            FlowDirection = FlowDirection.TopDown, WrapContents = false
        };
        panel.Controls.Add(Heading("Practice session"));
        panel.Controls.Add(Row(practiceProfile));
        panel.Controls.Add(new Label { Text = "Practice subtype: Individual (0)", AutoSize = true });
        panel.Controls.Add(Heading("Player"));
        panel.Controls.Add(Row(new Label { Text = "Find player", Width = 100 }, practicePlayerSearch));
        panel.Controls.Add(Row(new Label { Text = "Participant", Width = 100 }, practicePlayer));
        panel.Controls.Add(practiceDbStatus);
        panel.Controls.Add(Heading("Jersey (NBA Live 06)"));
        panel.Controls.Add(Row(new Label { Text = "Uniform", Width = 100 }, practiceJersey));
        panel.Controls.Add(practiceJerseyStatus);
        panel.Controls.Add(Heading("Keyboard configuration"));
        panel.Controls.Add(Row(practiceKeyboardEnabled));
        panel.Controls.Add(Row(new Label { Text = "Keyboard .kfg", Width = 100 }, practiceKeyboardConfig));
        panel.Controls.Add(new Label
        {
            Text = "When enabled, this profile selects and enables the chosen keyboard configuration. " +
                   "Existing controller sides and player locks are preserved.",
            AutoSize = true, MaximumSize = new Size(760, 0)
        });
        panel.Controls.Add(Heading("Runtime status"));
        panel.Controls.Add(practiceStatus);
        var refresh = new Button { Text = "Refresh Players and Keyboard Profiles", AutoSize = true };
        refresh.Click += (_, _) => RefreshPractice(true);
        var save = new Button { Text = "Save Practice Setup", AutoSize = true };
        save.Click += (_, _) => SavePracticeSetup();
        panel.Controls.Add(Row(refresh, save));
        practiceJersey.SelectedIndexChanged += (_, _) =>
        {
            if (!loading && !practiceRefreshingJerseyChoices &&
                practiceJersey.SelectedItem is PracticeJerseyChoice choice)
                practiceRequestedJerseyId = choice.Id;
        };
        practicePlayerSearch.TextChanged += (_, _) => FilterPracticePlayers();
        practicePlayer.SelectedIndexChanged += (_, _) =>
        {
            if (!loading && practicePlayer.SelectedItem is PlayerEntry player)
            {
                if (practiceRequestedId != player.PlayerId)
                    practiceRequestedJerseyId = -1; // Never carry the old team's jersey to a different player.
                practiceRequestedId = player.PlayerId;
                RefreshPracticeJerseys();
            }
        };
        page.Controls.Add(panel);
        return page;
    }

    void RefreshPractice(bool manual = false)
    {
        var ini = IniDocument.Load(IniPath);
        loading = true;
        practiceProfile.Checked = ini.GetInt("PRACTICE", "PROFILE_ENABLED", 0) != 0;
        practiceKeyboardEnabled.Checked = ini.GetInt("PRACTICE", "USE_KEYBOARD", 0) != 0;
        practiceRequestedId = ini.GetInt("PRACTICE", "PLAYER_DB_ID", -1);
        practiceRequestedJerseyId = ini.GetInt("PRACTICE", "JERSEY_ID", -1);
        var db = PlayerDatabaseService.FindAndLoad(
            Game, GameConfig.GameDirectory, out string dbDiagnostics);
        practiceAllPlayers = db?.Players ?? Array.Empty<PlayerEntry>();
        practiceDbStatus.Text = db != null
            ? $"Loaded {practiceAllPlayers.Count} players from: {db.Path}"
            : "No usable players.dbf found. The following locations were checked in order:" +
              Environment.NewLine + dbDiagnostics;
        if (manual || db is null)
            Log("Practice player DB lookup:" + Environment.NewLine + dbDiagnostics);
        practicePlayerSearch.Text = "";
        FilterPracticePlayers();
        var jerseyDb = JerseyDatabaseService.FindAndLoad(Game, GameConfig.GameDirectory,
            out string jerseyDiagnostics);
        practiceAllJerseys = jerseyDb?.Jerseys ?? Array.Empty<JerseyEntry>();
        practiceJerseyStatus.Text = jerseyDb is null
            ? "No usable teamgear.dbf found. EA's default jersey remains available. " + jerseyDiagnostics
            : $"Jerseys loaded from: {jerseyDb.Path}";
        if (manual && jerseyDb is null)
            Log("Practice jersey DB lookup:" + Environment.NewLine + jerseyDiagnostics);
        RefreshPracticeJerseys();

        string wantedConfig = ini.Get("PRACTICE", "KEYBOARD_CONFIG")
            ?? ini.Get("KEYBOARD", "CONFIG") ?? "";
        string[] keyboardProfiles = keyboardConfig.Items.Cast<object>().Select(x => x.ToString() ?? "")
            .Where(x => x.Length != 0).ToArray();
        SetItems(practiceKeyboardConfig, keyboardProfiles, wantedConfig);
        loading = false;
        if (manual) Log($"Practice refreshed: {practiceAllPlayers.Count} players, {keyboardProfiles.Length} keyboard profiles.");
    }

    void RefreshPracticeJerseys()
    {
        var selectedPlayer = practicePlayer.SelectedItem as PlayerEntry;
        var choices = new List<PracticeJerseyChoice> {
            new(-1, "Default (EA automatic selection)")
        };
        if (Game.Id == "06" && selectedPlayer?.Team is int team)
        {
            foreach (var jersey in practiceAllJerseys.Where(j => j.TeamId == team)
                .OrderBy(j => j.Type).ThenBy(j => j.Year).ThenBy(j => j.Id))
                choices.Add(new PracticeJerseyChoice(jersey.Id, jersey.DisplayName));
        }
        var requested = practiceRequestedJerseyId;
        if (requested >= 0 && choices.All(j => j.Id != requested))
        {
            // No hidden invalid cross-team selection gets saved.
            practiceRequestedJerseyId = -1;
            requested = -1;
        }
        practiceRefreshingJerseyChoices = true;
        practiceJersey.BeginUpdate();
        practiceJersey.Items.Clear();
        practiceJersey.Items.AddRange(choices.Cast<object>().ToArray());
        practiceJersey.SelectedItem = choices.First(j => j.Id == requested);
        practiceJersey.Enabled = Game.Id == "06" && selectedPlayer != null;
        practiceJersey.EndUpdate();
        practiceRefreshingJerseyChoices = false;
        if (Game.Id != "06")
            practiceJerseyStatus.Text = "The native Practice jersey override is currently implemented only for NBA Live 06.";
        else if (selectedPlayer?.Team is not int)
            practiceJerseyStatus.Text = "Selected player has no valid TEAM field; EA's default jersey will be used.";
        else if (choices.Count == 1)
            practiceJerseyStatus.Text = "No matching teamgear entries found for TEAM=" + selectedPlayer.Team + ". EA's default is available.";
        else
            practiceJerseyStatus.Text = $"{choices.Count - 1} jerseys available for TEAM={selectedPlayer.Team}. " +
                "Select a teamgear.dbf ID; -1 keeps EA's default.";
    }

    void FilterPracticePlayers()
    {
        string query = practicePlayerSearch.Text.Trim();
        int selected = practicePlayer.SelectedItem is PlayerEntry p ? p.PlayerId : practiceRequestedId;
        IEnumerable<PlayerEntry> matching = practiceAllPlayers;
        if (query.Length != 0)
        {
            matching = matching.Where(p => p.DisplayName.Contains(query, StringComparison.OrdinalIgnoreCase)
                || p.PlayerId.ToString().Contains(query, StringComparison.OrdinalIgnoreCase));
        }
        var list = matching.Take(500).ToList();
        // Don't lose a previously saved player solely because the unfiltered
        // database contains more than 500 entries.
        if (query.Length == 0 && selected >= 0 && list.All(p => p.PlayerId != selected))
        {
            var saved = practiceAllPlayers.FirstOrDefault(p => p.PlayerId == selected);
            if (saved != null) list.Insert(0, saved);
        }
        practicePlayer.BeginUpdate();
        practicePlayer.Items.Clear();
        practicePlayer.Items.AddRange(list.Cast<object>().ToArray());
        practicePlayer.SelectedItem = list.FirstOrDefault(p => p.PlayerId == selected);
        practicePlayer.EndUpdate();
    }

    // This validates and synchronizes the real, already-working controller
    // profile. It intentionally does NOT call unverified native Practice APIs.
    bool PreparePracticeForSave()
    {
        if (!practiceProfile.Checked) return true;
        if (practicePlayer.SelectedItem is not PlayerEntry selectedPlayer)
        {
            MessageBox.Show("Select a player from players.dbf before saving the Individual Practice profile.",
                "Individual Practice");
            return false;
        }
        practiceRequestedId = selectedPlayer.PlayerId;
        if (Game.Id == "06" &&
            practiceJersey.SelectedItem is PracticeJerseyChoice choice && choice.Id >= 0 &&
            !practiceAllJerseys.Any(j => j.Id == choice.Id && j.TeamId == selectedPlayer.Team))
        {
            MessageBox.Show("The selected jersey does not belong to this player's teamgear.dbf TEAM. " +
                "Select a valid uniform or Default.", "Individual Practice");
            return false;
        }
        if (!practiceKeyboardEnabled.Checked) return true;
        string? chosen = practiceKeyboardConfig.SelectedItem?.ToString();
        if (string.IsNullOrWhiteSpace(chosen) || keyboardConfig.FindStringExact(chosen) < 0)
        {
            MessageBox.Show("Select a valid keyboard .kfg configuration. Refresh the Practice profile list if needed.",
                "Individual Practice");
            return false;
        }
        return true;
    }

    // Save only the settings owned by Individual Practice. The retired legacy
    // Game Settings panel previously saved all configuration sections together;
    // that would overwrite newer edits made through the WebView2 frontend.
    void SavePracticeSetup()
    {
        if (!Directory.Exists(GameConfig.GameDirectory))
        {
            MessageBox.Show("Choose the game directory first.", "Individual Practice");
            return;
        }
        if (!PreparePracticeForSave()) return;
        var ini = IniDocument.Load(IniPath);
        if (Game.Id == "06") WritePracticeIni(ini);
        if (practiceProfile.Checked && practiceKeyboardEnabled.Checked)
        {
            string selected = practiceKeyboardConfig.SelectedItem!.ToString()!;
            ini.Set("CONTROLLERS", "ENABLED", "1");
            ini.Set("KEYBOARD", "ENABLED", "1");
            ini.Set("KEYBOARD", "CONFIG", selected);
            // The runtime reads USE_DOCUMENTS_CONFIGS to choose the profile source.
            string docs = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments),
                Game.DocumentsFolder, "configs");
            ini.Set("CONTROLLERS", "USE_DOCUMENTS_CONFIGS",
                string.Equals(configSourceDirectory, docs, StringComparison.OrdinalIgnoreCase) ? "1" : "0");
        }
        if (File.Exists(IniPath)) File.Copy(IniPath, IniPath + ".bak", true);
        ini.Save(IniPath);
        Log("Saved Individual Practice settings");
        NotifyFrontendState();
    }

    void WritePracticeIni(IniDocument ini)
    {
        ini.Set("PRACTICE", "PROFILE_ENABLED", practiceProfile.Checked ? "1" : "0");
        ini.Set("PRACTICE", "KIND", "0");
        if (practiceProfile.Checked && practicePlayer.SelectedItem is PlayerEntry player)
            ini.Set("PRACTICE", "PLAYER_DB_ID", player.PlayerId.ToString(System.Globalization.CultureInfo.InvariantCulture));
        var selectedJersey = Game.Id == "06" && practiceJersey.SelectedItem is PracticeJerseyChoice choice
            ? choice.Id : -1;
        ini.Set("PRACTICE", "JERSEY_ID", selectedJersey.ToString(System.Globalization.CultureInfo.InvariantCulture));
        ini.Set("PRACTICE", "USE_KEYBOARD", practiceKeyboardEnabled.Checked ? "1" : "0");
        if (practiceKeyboardConfig.SelectedItem != null)
            ini.Set("PRACTICE", "KEYBOARD_CONFIG", practiceKeyboardConfig.SelectedItem.ToString()!);
        // No GAMEMODE_PRACTICE=10 is written to settings.dat or to native FE
        // state: game/session construction has not yet been verified.
    }
}
