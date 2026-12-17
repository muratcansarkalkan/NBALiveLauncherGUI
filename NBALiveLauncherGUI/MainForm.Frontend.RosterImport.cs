using System.Buffers.Binary;
using System.Text.Json;

namespace NBALiveLauncherGUI;

public sealed partial class MainForm
{
    private sealed record RosterSave(string Folder, string Name, string Kind, int Count);

    // NBA Live saved-game metadata: 0x10C-byte records; category DWORD at offset 0x04.
    // Observed NBA Live 06 samples: roster (1), season (0x08), dynasty (0x0C), playoffs (0x10).
    // The user reports that 2005/07/08 use the same format; keep unknown values non-importable.
    private static string ClassifyRosterSave(string path)
    {
        if (!File.Exists(path)) return "Missing save.dat";
        using var stream = File.OpenRead(path);
        if (stream.Length != 0x10C) return "Invalid save.dat";
        Span<byte> header = stackalloc byte[8];
        stream.ReadExactly(header);
        return BinaryPrimitives.ReadUInt32LittleEndian(header[4..8]) switch
        {
            1 => "Roster", 0x08 => "Season", 0x0C => "Dynasty", 0x10 => "Playoffs", _ => "Unknown save type"
        };
    }

    private static bool IsReadableDbf(string path)
    {
        using var file = File.OpenRead(path);
        if (file.Length < 33) return false;
        Span<byte> header = stackalloc byte[32];
        file.ReadExactly(header);
        ushort headSize = BinaryPrimitives.ReadUInt16LittleEndian(header[8..10]);
        ushort recordSize = BinaryPrimitives.ReadUInt16LittleEndian(header[10..12]);
        return headSize >= 33 && headSize <= file.Length && recordSize > 1;
    }

    private string RosterSavesPath => Path.Combine(FrontendGameDocumentsPath, "saves");
    private string RosterDatabasePath => Path.Combine(FrontendGameDocumentsPath, "database");

    private static string[] DbfsInSave(string directory) =>
        Directory.EnumerateFiles(directory, "*", SearchOption.TopDirectoryOnly)
            .Where(path => string.Equals(Path.GetExtension(path), ".dbf", StringComparison.OrdinalIgnoreCase))
            .OrderBy(Path.GetFileName, StringComparer.OrdinalIgnoreCase).ToArray();

    private List<RosterSave> FindRosterSaves()
    {
        if (!Directory.Exists(RosterSavesPath)) return new();
        return Directory.EnumerateDirectories(RosterSavesPath)
            .Select(path => new RosterSave(Path.GetFileName(path), Path.GetFileName(path),
                ClassifyRosterSave(Path.Combine(path, "save.dat")), DbfsInSave(path).Length))
            .OrderBy(item => item.Name, StringComparer.OrdinalIgnoreCase).ToList();
    }

    private void HandleFrontendRosterImport(string action, JsonElement root)
    {
        if (!IsSameFrontendGame(root)) return;
        string gameId = HtmlGameId(Game.Id);
        if (action == "rosterImportList")
        {
            try
            {
                ReplyPlayNow(new { type = "rosterImportListResult", game = gameId,
                    items = FindRosterSaves().Select(x => new { folder = x.Folder, name = x.Name, kind = x.Kind, count = x.Count }) });
            }
            catch (Exception ex) { ReplyPlayNow(new { type = "rosterImportListResult", game = gameId, error = ex.Message }); }
            return;
        }
        if (!root.TryGetProperty("folder", out var folderNode) || folderNode.ValueKind != JsonValueKind.String) return;
        string folder = folderNode.GetString() ?? "";
        // Resolve only folders actually listed by the launcher; never accept paths from WebView2.
        RosterSave? selected = FindRosterSaves().FirstOrDefault(x => x.Folder == folder && x.Kind == "Roster");
        if (selected is null)
        {
            ReplyPlayNow(new { type = "rosterImportApplyResult", game = gameId, error = "Selected folder is not a verified roster save." });
            return;
        }
        try
        {
            string source = Path.Combine(RosterSavesPath, selected.Folder);
            string[] dbfs = DbfsInSave(source);
            if (dbfs.Length == 0) throw new InvalidDataException("The roster has no DBF files.");
            if (!dbfs.Any(p => Path.GetFileName(p).Equals("players.dbf", StringComparison.OrdinalIgnoreCase)) ||
                !dbfs.Any(p => Path.GetFileName(p).Equals("teams.dbf", StringComparison.OrdinalIgnoreCase)))
                throw new InvalidDataException("A roster needs both players.dbf and teams.dbf.");
            foreach (string dbf in dbfs)
                if (!IsReadableDbf(dbf)) throw new InvalidDataException("Invalid DBF header: " + Path.GetFileName(dbf));

            Directory.CreateDirectory(RosterDatabasePath);
            string backupRoot = Path.Combine(RosterDatabasePath, "roster-import-backups");
            string backup = Path.Combine(backupRoot, DateTime.Now.ToString("yyyyMMdd_HHmmss_fff"));
            Directory.CreateDirectory(backup);
            // NBA Live active databases: update both folders and preserve backups.
            var destinations = new[] { "currentdb", "workingdb" };
            var completed = new List<(string Destination, string? Original)>();
            try
            {
                foreach (string dir in destinations)
                {
                    string destinationRoot = Path.Combine(RosterDatabasePath, dir);
                    Directory.CreateDirectory(destinationRoot);
                    foreach (string file in dbfs)
                    {
                        string name = Path.GetFileName(file);
                        string destination = Path.Combine(destinationRoot, name);
                        string? original = null;
                        if (File.Exists(destination))
                        {
                            string backDir = Path.Combine(backup, dir);
                            Directory.CreateDirectory(backDir);
                            original = Path.Combine(backDir, name);
                            File.Copy(destination, original, overwrite: false);
                        }
                        string temp = destination + ".roster-import-" + Guid.NewGuid().ToString("N") + ".tmp";
                        try
                        {
                            File.Copy(file, temp);
                            // Record before committing so errors cannot omit rollback.
                            completed.Add((destination, original));
                            if (original is not null) File.Replace(temp, destination, null);
                            else File.Move(temp, destination);
                        }
                        finally { if (File.Exists(temp)) File.Delete(temp); }
                    }
                }
            }
            catch
            {
                foreach (var item in completed.AsEnumerable().Reverse())
                {
                    if (item.Original is not null && File.Exists(item.Original)) File.Copy(item.Original, item.Destination, true);
                    else if (item.Original is null && File.Exists(item.Destination)) File.Delete(item.Destination);
                }
                throw;
            }
            Log($"Roster imported: {selected.Name}, {dbfs.Length} DBFs -> currentdb + workingdb, backup {backup}");
            ReplyPlayNow(new { type = "rosterImportApplyResult", game = gameId, count = dbfs.Length, backup });
        }
        catch (Exception ex)
        {
            Log("Roster import failed: " + ex);
            ReplyPlayNow(new { type = "rosterImportApplyResult", game = gameId, error = ex.Message });
        }
    }
}
