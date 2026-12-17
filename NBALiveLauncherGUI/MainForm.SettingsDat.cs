using System.Globalization;
using System.Reflection;
using System.Text.Json;

namespace NBALiveLauncherGUI;

public sealed partial class MainForm
{
    private readonly TabPage settingsDatPage = new("Settings.dat");
    private readonly TextBox settingsFilePath = new() { Width = 620, ReadOnly = true };
    private readonly Label settingsNotice = new() { AutoSize = true, MaximumSize = new Size(850, 0) };
    private readonly TextBox settingsSearch = new() { Width = 280, PlaceholderText = "Filter settings by name" };
    private readonly ComboBox settingsGroup = Choice("All", "AI sliders", "Integer", "Boolean");
    private readonly DataGridView settingsGrid = new()
    {
        Dock = DockStyle.Fill, AllowUserToAddRows = false, AllowUserToDeleteRows = false,
        RowHeadersVisible = false, AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.None,
        SelectionMode = DataGridViewSelectionMode.FullRowSelect
    };
    private byte[]? settingsOriginal;
    private readonly List<SettingsField> settingsFields = new();
    private bool settingsUpdating;
    private bool settingsFromBundledPreset;
    private string settingsLoadedGame = "";

    private sealed record SettingsField(string Group, int Id, string Name, int Offset, int Width,
        int? SecondOffset, string Confidence);

    private static int ParseOffset(string text) =>
        text.StartsWith("0x", StringComparison.OrdinalIgnoreCase)
            ? Convert.ToInt32(text[2..], 16) : int.Parse(text, CultureInfo.InvariantCulture);

    private static IEnumerable<SettingsField> ReadSettingsSchema(string game)
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(
            game switch
            {
                "2005" or "05" => "NBALiveLauncherGUI.Resources.nba05_settings_schema.json",
                "06" => "NBALiveLauncherGUI.Resources.nba06_settings_schema.json",
                "07" => "NBALiveLauncherGUI.Resources.nba07_settings_schema.json",
                "08" => "NBALiveLauncherGUI.Resources.nba08_settings_schema.json",
                _ => throw new NotSupportedException($"NBA Live {game} settings are not mapped.")
            })
            ?? throw new InvalidOperationException($"Embedded NBA Live {game} settings schema is missing.");
        using var doc = JsonDocument.Parse(stream);
        foreach (var row in doc.RootElement.GetProperty("rows").EnumerateArray())
        {
            string group = row.GetProperty("group").GetString()!;
            if (group == "AI") group = "SETTINGS_AI_ITEMS";
            else if (group == "BOOL") group = "SETTINGS_BOOL_ITEMS";
            else if (group == "INT") group = "SETTINGS_INT_ITEM";
            string? extra = row.GetProperty("secondary_offset").GetString();
            yield return new SettingsField(group, (row.TryGetProperty("id", out var id) ? id : row.GetProperty("enum_id")).GetInt32(),
                row.GetProperty("name").GetString()!, ParseOffset(row.GetProperty("offset").GetString()!),
                row.GetProperty("width").GetInt32(),
                string.IsNullOrEmpty(extra) ? null : ParseOffset(extra),
                (row.TryGetProperty("confidence", out var confidence) ? confidence : row.GetProperty("status")).GetString() ?? "inferred");
        }
    }

    private TabPage BuildSettingsDat()
    {
        var page = settingsDatPage;
        var header = new FlowLayoutPanel
        {
            Dock = DockStyle.Top, AutoSize = true, FlowDirection = FlowDirection.TopDown,
            WrapContents = false, Padding = new Padding(12, 8, 12, 8)
        };
        var browse = new Button { Text = "Open settings.dat...", AutoSize = true };
        browse.Click += (_, _) => Safe(OpenSettingsFile);
        var reload = new Button { Text = "Reload", AutoSize = true };
        reload.Click += (_, _) => Safe(() =>
        {
            if (settingsFromBundledPreset) LoadBundledSettingsPreset();
            else LoadSettingsFile(settingsFilePath.Text);
        });
        var bundled = new Button { Text = "Load bundled preset", AutoSize = true };
        bundled.Click += (_, _) => Safe(LoadBundledSettingsPreset);
        var save = new Button { Text = "Save settings.dat", AutoSize = true };
        save.Click += (_, _) => Safe(() => SaveSettingsFile());
        var saveAs = new Button { Text = "Save As...", AutoSize = true };
        saveAs.Click += (_, _) => Safe(() => SaveSettingsFile(true));
        header.Controls.Add(Row(browse, reload, bundled, save, saveAs));
        header.Controls.Add(Row(new Label { Text = "File", AutoSize = true }, settingsFilePath));
        header.Controls.Add(Row(new Label { Text = "Group", AutoSize = true }, settingsGroup,
            new Label { Text = "Search", AutoSize = true }, settingsSearch));
        settingsNotice.Text = "NBA Live 05, 06, 07 and 08. You can load the bundled reference preset or open an existing settings.dat. " +
            "The bundled files are reference samples, not certified factory defaults. Do not edit while the game runs. Unknown bytes are preserved.";
        header.Controls.Add(settingsNotice);
        settingsGrid.Columns.Add(new DataGridViewTextBoxColumn { Name = "Group", HeaderText = "Group", Width = 95, ReadOnly = true });
        settingsGrid.Columns.Add(new DataGridViewTextBoxColumn { Name = "Setting", HeaderText = "Setting", Width = 300, ReadOnly = true });
        settingsGrid.Columns.Add(new DataGridViewTextBoxColumn { Name = "ID", HeaderText = "ID", Width = 40, ReadOnly = true });
        settingsGrid.Columns.Add(new DataGridViewTextBoxColumn { Name = "Offset", HeaderText = "Offset", Width = 75, ReadOnly = true });
        settingsGrid.Columns.Add(new DataGridViewTextBoxColumn { Name = "Value", HeaderText = "Action/Arcade", Width = 115 });
        settingsGrid.Columns.Add(new DataGridViewTextBoxColumn { Name = "BankB", HeaderText = "Simulation", Width = 105 });
        settingsGrid.Columns.Add(new DataGridViewTextBoxColumn { Name = "Confidence", HeaderText = "Confidence", Width = 120, ReadOnly = true });
        settingsGrid.CellValidating += (_, e) =>
        {
            if (settingsUpdating || e.RowIndex < 0 || e.ColumnIndex is not (4 or 5)) return;
            if (settingsGrid.Rows[e.RowIndex].Tag is not SettingsField f) return;
            if (e.ColumnIndex == 5 && f.SecondOffset is null) return;
            string input = (e.FormattedValue?.ToString() ?? "").Trim();
            bool valid = TryParseSettingsValue(input, f, out var val)
                && (f.Width == 1 ? val <= 255 : true)
                && (f.Group == "SETTINGS_BOOL_ITEMS" ? val <= 1 : true)
                && (f.Group == "SETTINGS_AI_ITEMS" ? val <= 100 : true);
            if (!valid)
            {
                e.Cancel = true;
                settingsGrid.Rows[e.RowIndex].ErrorText = "Invalid setting: expected " +
                    (f.Name == "SETTINGS_CURRENT_CAMERA" ? "a camera from the dropdown" :
                        f.Group == "SETTINGS_BOOL_ITEMS" ? "True or False" :
                        f.Group == "SETTINGS_AI_ITEMS" ? "0 through 100" :
                        f.Width == 1 ? "0 through 255" : "unsigned 32-bit integer");
            }
            else settingsGrid.Rows[e.RowIndex].ErrorText = "";
        };
        settingsGrid.DataError += (_, e) => { e.ThrowException = false; };
        settingsSearch.TextChanged += (_, _) => FilterSettings();
        settingsGroup.SelectedIndexChanged += (_, _) => FilterSettings();
        // The schema is loaded on game selection; do not retain another game's fields.
        page.Controls.Add(settingsGrid);
        page.Controls.Add(header);
        RefreshSettingsDatTab();
        return page;
    }

    private void RefreshSettingsDatTab()
    {
        if (settingsDatPage is null) return;
        bool supported = cboGame.SelectedItem is not null && (Game.Id is "2005" or "06" or "07" or "08");
        settingsDatPage.Enabled = supported;
        if (!supported)
        {
            settingsNotice.Text = "The settings.dat schema is currently available for NBA Live 05, 06, 07 and 08.";
            return;
        }
        if (settingsLoadedGame != Game.Id)
        {
            settingsLoadedGame = Game.Id;
            settingsFilePath.Clear();
            settingsOriginal = null;
            settingsFromBundledPreset = false;
            settingsGrid.Rows.Clear();
            settingsFields.Clear();
            try
            {
                settingsFields.AddRange(ReadSettingsSchema(Game.Id));
                // A newly selected game starts with its own bundled reference.
                // No file on disk is created or changed until Save/Save As.
                LoadBundledSettingsPreset();
            }
            catch (Exception ex) { settingsNotice.Text = "Settings preset/schema loading failed: " + ex.Message; return; }
        }
    }

    private void OpenSettingsFile()
    {
        using var dialog = new OpenFileDialog
        {
            Title = $"Select NBA Live {Game.Id} settings.dat", Filter = "NBA settings (settings.dat)|settings.dat|DAT files (*.dat)|*.dat|All files (*.*)|*.*",
            CheckFileExists = true
        };
        if (dialog.ShowDialog(this) == DialogResult.OK) LoadSettingsFile(dialog.FileName);
    }

    private static int ExpectedSettingsSize(string game) => game switch
    {
        "2005" or "05" => 0x30C,
        "06" => 0x294,
        "07" => 0x444,
        "08" => 0x430,
        _ => throw new NotSupportedException($"NBA Live {game} settings are not mapped.")
    };

    // Camera identity order from the 2005/06/07 executable name tables.
    // Live 08 retains only the seven names known from the previous GUI;
    // do not infer the unnamed IDs 7-15 from other editions.
    // Camera IDs above the original 5v5 dropdown count are experimental.
    private static string[] CameraChoices(string game) => game switch
    {
        "2005" or "06" => new[] {
            "0 - Sideline", "1 - Baseline Low", "2 - Press Box", "3 - Baseline High",
            "4 - Center Court", "5 - Overhead", "6 - Side Overhead",
            "7 - Dunk Contest Camera", "8 - Head to Head", "9 - 1st Person",
            "10 - 3rd Person Close", "11 - 3rd Person Far", "12 - TV Close",
            "13 - TV Far", "14 - Dynamic", "15 - Blackout" },
        "07" => new[] {
            "0 - Baseline Low", "1 - Baseline Mid", "2 - Baseline High", "3 - Press Box",
            "4 - Overhead", "5 - Side Overhead", "6 - Dunk Contest Camera",
            "7 - Head to Head", "8 - 1st Person", "9 - 3rd Person Close",
            "10 - 3rd Person Far", "11 - TV Close", "12 - TV Far",
            "13 - Dynamic", "14 - Blackout" },
        "08" => new[] {
            "0 - Baseline Low", "1 - Baseline Mid", "2 - Baseline High",
            "3 - Broadcast", "4 - On Court", "5 - Skybox", "6 - Lower Bowl" },
        _ => Array.Empty<string>()
    };

    private bool TryParseSettingsValue(string text, SettingsField field, out uint value)
    {
        if (field.Name == "SETTINGS_CURRENT_CAMERA")
        {
            // The visible option contains a readable camera label, while the
            // serialized field remains its original 32-bit numeric value.
            string number = text.Split(" - ", 2, StringSplitOptions.None)[0];
            var choices = CameraChoices(Game.Id);
            if (uint.TryParse(number, NumberStyles.None, CultureInfo.InvariantCulture, out value)
                && value < choices.Length && text == choices[(int)value]) return true;
            value = 0;
            return false;
        }
        if (field.Group == "SETTINGS_BOOL_ITEMS")
        {
            if (string.Equals(text, "True", StringComparison.OrdinalIgnoreCase))
            {
                value = 1;
                return true;
            }
            if (string.Equals(text, "False", StringComparison.OrdinalIgnoreCase))
            {
                value = 0;
                return true;
            }
        }
        return uint.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out value);
    }

    private static uint ReadSettingsNumber(byte[] data, int offset, int width) =>
        width == 1 ? data[offset] : BitConverter.ToUInt32(data, offset);

    private void LoadBundledSettingsPreset()
    {
        string resource = Game.Id switch
        {
            "2005" or "05" => "NBALiveLauncherGUI.Resources.nba05_settings_reference.dat",
            "06" => "NBALiveLauncherGUI.Resources.nba06_settings_reference.dat",
            "07" => "NBALiveLauncherGUI.Resources.nba07_settings_reference.dat",
            "08" => "NBALiveLauncherGUI.Resources.nba08_settings_reference.dat",
            _ => throw new NotSupportedException($"No bundled preset for NBA Live {Game.Id}.")
        };
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(resource)
            ?? throw new InvalidDataException($"Bundled preset not found: {resource}");
        using var memory = new MemoryStream();
        stream.CopyTo(memory);
        LoadSettingsBytes(memory.ToArray(), null, bundledPreset: true);
    }

    private void LoadSettingsFile(string path)
    {
        if (!File.Exists(path)) throw new FileNotFoundException("Select a settings.dat file.", path);
        LoadSettingsBytes(File.ReadAllBytes(path), path, bundledPreset: false);
    }

    private void LoadSettingsBytes(byte[] bytes, string? path, bool bundledPreset)
    {
        int expected = ExpectedSettingsSize(Game.Id);
        if (bytes.Length != expected)
            throw new InvalidDataException($"Expected exactly {expected} bytes (0x{expected:X}); received {bytes.Length}.");
        if (settingsFields.Count == 0) throw new InvalidOperationException("No schema loaded for the selected game.");
        foreach (var f in settingsFields)
            if (f.Offset < 0 || f.Offset + f.Width > bytes.Length || (f.SecondOffset is int second && second + f.Width > bytes.Length))
                throw new InvalidDataException($"Schema field outside file: {f.Name}.");
        settingsOriginal = bytes;
        settingsFromBundledPreset = bundledPreset;
        settingsFilePath.Text = bundledPreset
            ? $"Bundled reference preset — NBA Live {Game.Id}"
            : path ?? "";
        settingsUpdating = true;
        try
        {
            settingsGrid.Rows.Clear();
            foreach (var field in settingsFields)
            {
                string group = field.Group switch
                {
                    "SETTINGS_AI_ITEMS" => "AI",
                    "SETTINGS_BOOL_ITEMS" => "Boolean",
                    _ => "Integer"
                };
                uint v = ReadSettingsNumber(bytes, field.Offset, field.Width);
                string second = field.SecondOffset is int o
                    ? ReadSettingsNumber(bytes, o, field.Width).ToString(CultureInfo.InvariantCulture) : "";
                int index = settingsGrid.Rows.Add(group,
                    field.Name.Replace("SETTINGS_", ""), field.Id, $"0x{field.Offset:X3}",
                    v.ToString(CultureInfo.InvariantCulture), second, field.Confidence);
                var row = settingsGrid.Rows[index];
                row.Tag = field;
                if (field.Group == "SETTINGS_BOOL_ITEMS")
                {
                    var booleanCell = new DataGridViewComboBoxCell
                    {
                        DisplayStyle = DataGridViewComboBoxDisplayStyle.DropDownButton,
                        FlatStyle = FlatStyle.Standard
                    };
                    booleanCell.Items.AddRange("False", "True");
                    booleanCell.Value = v != 0 ? "True" : "False";
                    row.Cells[4] = booleanCell;
                }
                if (field.Name == "SETTINGS_CURRENT_CAMERA")
                {
                    var choices = CameraChoices(Game.Id);
                    var cameraCell = new DataGridViewComboBoxCell
                    {
                        DisplayStyle = DataGridViewComboBoxDisplayStyle.DropDownButton,
                        FlatStyle = FlatStyle.Standard
                    };
                    cameraCell.Items.AddRange(choices.Cast<object>().ToArray());
                    if (v < choices.Length) cameraCell.Value = choices[(int)v];
                    else row.ErrorText = $"Invalid camera ID {v}. Select a supported camera before saving.";
                    row.Cells[4] = cameraCell;
                }
                if (field.SecondOffset is null) row.Cells[5].ReadOnly = true;
                if (field.SecondOffset is null) row.Cells[5].Style.BackColor = Color.LightGray;
            }
            FilterSettings();
        }
        finally { settingsUpdating = false; }
        settingsNotice.Text = bundledPreset
            ? $"NBA Live {Game.Id} — bundled {expected}-byte reference preset loaded. " +
              "Not a verified EA factory default. Save will ask where to write settings.dat; no automatic overwrite. " +
              "Close the game before saving. All unknown bytes are retained."
            : $"NBA Live {Game.Id} — editing {expected}-byte settings.dat. " +
              "Close the game before saving. All unknown bytes are retained.";
        Log(bundledPreset
            ? $"Loaded bundled NBA Live {Game.Id} settings.dat reference preset (no disk changes)."
            : $"Opened NBA Live {Game.Id} settings.dat: {path}");
    }

    private void FilterSettings()
    {
        if (settingsUpdating) return;
        settingsGrid.EndEdit();
        string filter = settingsSearch.Text.Trim();
        string group = settingsGroup.SelectedItem?.ToString() ?? "All";
        foreach (DataGridViewRow row in settingsGrid.Rows)
        {
            var field = (SettingsField)row.Tag!;
            bool match = (group == "All"
                || (group == "AI sliders" && field.Group == "SETTINGS_AI_ITEMS")
                || (group == "Boolean" && field.Group == "SETTINGS_BOOL_ITEMS")
                || (group == "Integer" && field.Group == "SETTINGS_INT_ITEM"))
                && (field.Name.Contains(filter, StringComparison.OrdinalIgnoreCase)
                    || field.Offset.ToString("X3").Contains(filter, StringComparison.OrdinalIgnoreCase));
            row.Visible = match;
        }
    }

    private static void WriteSettingsNumber(byte[] data, int offset, int width, uint value)
    {
        if (width == 1) data[offset] = checked((byte)value);
        else BitConverter.GetBytes(value).CopyTo(data, offset);
    }

    private void SaveSettingsFile(bool asNew = false)
    {
        settingsGrid.EndEdit();
        if (settingsOriginal is null) throw new InvalidOperationException("Open a settings.dat file first.");
        // A bundled preset does not have a disk destination. Both Save and
        // Save As must request one, even if the user has made no edits.
        bool chooseDestination = asNew || settingsFromBundledPreset;
        string target = settingsFromBundledPreset ? "" : settingsFilePath.Text;
        if (chooseDestination)
        {
            using var dialog = new SaveFileDialog
            {
                Title = $"Save NBA Live {Game.Id} settings.dat",
                Filter = "NBA settings (settings.dat)|settings.dat|DAT files (*.dat)|*.dat",
                FileName = "settings.dat",
                OverwritePrompt = true
            };
            if (dialog.ShowDialog(this) != DialogResult.OK) return;
            target = dialog.FileName;
        }
        byte[] updated = (byte[])settingsOriginal.Clone();
        int changes = 0;
        foreach (DataGridViewRow row in settingsGrid.Rows)
        {
            var field = (SettingsField)row.Tag!;
            foreach (var (col, offset) in new[] { (4, (int?)field.Offset), (5, field.SecondOffset) })
            {
                if (offset is not int o) continue;
                string raw = row.Cells[col].Value?.ToString() ?? "";
                if (!TryParseSettingsValue(raw, field, out uint val))
                    throw new InvalidDataException($"Invalid {field.Name}: '{raw}'. Choose a listed camera for CURRENT_CAMERA.");
                if ((field.Width == 1 && val > 255) ||
                    (field.Group == "SETTINGS_BOOL_ITEMS" && val > 1) ||
                    (field.Group == "SETTINGS_AI_ITEMS" && val > 100))
                    throw new InvalidDataException($"Out-of-range {field.Name}: {val}.");
                if (ReadSettingsNumber(updated, o, field.Width) != val)
                {
                    WriteSettingsNumber(updated, o, field.Width, val);
                    changes++;
                }
            }
        }
        if (changes == 0 && !chooseDestination)
        {
            MessageBox.Show("No changes to save.", "NBA Live settings");
            return;
        }
        if (File.Exists(target))
        {
            string backup = target + ".bak";
            File.Copy(target, backup, overwrite: true);
        }
        string tmp = target + ".tmp";
        File.WriteAllBytes(tmp, updated);
        File.Move(tmp, target, true);
        Log($"Saved {changes} changed fields to {target}");
        LoadSettingsFile(target);
    }
}
