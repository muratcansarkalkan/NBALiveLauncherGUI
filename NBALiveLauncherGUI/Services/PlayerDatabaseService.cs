using System.Globalization;
using System.Text;
using NBALiveLauncherGUI.Models;

namespace NBALiveLauncherGUI.Services;

public static class PlayerDatabaseService
{
    private sealed record Field(string Name, int Length, int Offset);

    // Search in the same priority order as TeamDatabaseService:
    // Documents/currentdb -> Documents/originaldb -> installation/Origdb.
    // The diagnostic overload makes missing files and DBF parsing errors visible.
    public static PlayerDatabaseResult? FindAndLoad(GameDefinition game, string gameDirectory)
        => FindAndLoad(game, gameDirectory, out _);

    public static PlayerDatabaseResult? FindAndLoad(
        GameDefinition game, string gameDirectory, out string diagnostics)
    {
        string docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
        var candidates = new List<(string Label, string Path)>
        {
            ("Documents currentdb", Path.Combine(docs, game.DocumentsFolder, "database", "currentdb", "players.dbf")),
            ("Documents originaldb", Path.Combine(docs, game.DocumentsFolder, "database", "originaldb", "players.dbf"))
        };
        if (!string.IsNullOrWhiteSpace(gameDirectory))
        {
            candidates.Add(("Installation Origdb",
                Path.Combine(gameDirectory, "database", "Origdb", "players.dbf")));
        }

        var attempts = new List<string>();
        foreach (var (label, path) in candidates)
        {
            if (!File.Exists(path))
            {
                attempts.Add($"NOT FOUND [{label}]: {path}");
                continue;
            }

            try
            {
                var players = ReadPlayers(path);
                if (players.Count > 0)
                {
                    attempts.Add($"LOADED [{label}]: {path} ({players.Count} players)");
                    diagnostics = string.Join(Environment.NewLine, attempts);
                    return new PlayerDatabaseResult(path, players);
                }
                attempts.Add($"NO USABLE PLAYERS [{label}]: {path} (file exists, but no player records passed validation)");
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException)
            {
                attempts.Add($"UNUSABLE [{label}]: {path} ({ex.GetType().Name}: {ex.Message})");
            }
        }

        if (string.IsNullOrWhiteSpace(gameDirectory))
            attempts.Add("NOT CHECKED [Installation Origdb]: game directory is not configured.");

        diagnostics = string.Join(Environment.NewLine, attempts);
        return null;
    }

    public static IReadOnlyList<PlayerEntry> ReadPlayers(string path)
    {
        using var stream = File.Open(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
        using var reader = new BinaryReader(stream, Encoding.ASCII, leaveOpen: true);
        if (stream.Length < 33) throw new InvalidDataException("Truncated players.dbf header.");
        stream.Position = 4;
        uint recordCount = reader.ReadUInt32();
        ushort headerLength = reader.ReadUInt16();
        ushort recordLength = reader.ReadUInt16();
        if (headerLength < 33 || recordLength < 2 || headerLength > stream.Length)
            throw new InvalidDataException("Invalid players.dbf dimensions.");

        var fields = new List<Field>();
        stream.Position = 32;
        int offset = 1;  // A DBF record begins with a physical deletion marker.
        while (stream.Position < headerLength)
        {
            byte marker = reader.ReadByte();
            if (marker == 0x0D) break;
            if (stream.Position + 31 > headerLength)
                throw new InvalidDataException("Truncated players.dbf field descriptor.");
            var descriptor = new byte[32];
            descriptor[0] = marker;
            if (reader.Read(descriptor, 1, 31) != 31)
                throw new InvalidDataException("Truncated players.dbf field descriptor.");
            string name = Encoding.ASCII.GetString(descriptor, 0, 11).TrimEnd('\0', ' ');
            int length = descriptor[16];
            if (length == 0 || offset + length > recordLength)
                throw new InvalidDataException("Invalid players.dbf field length.");
            fields.Add(new Field(name, length, offset));
            offset += length;
        }
        Field? Find(string name) => fields.FirstOrDefault(f => f.Name.Equals(name, StringComparison.OrdinalIgnoreCase));
        var idField = Find("PLAYERID") ?? throw new InvalidDataException("Missing PLAYERID in players.dbf.");
        // NBA Live 2005–08 normally stores first name as FNAME and surname as NAME.
        // Accept longer aliases for external/modded DBF schemas, but prefer EA fields.
        var firstField = Find("FNAME") ?? Find("FIRSTNAME")
            ?? throw new InvalidDataException("Missing first-name field (FNAME or FIRSTNAME) in players.dbf.");
        var lastField = Find("NAME") ?? Find("LASTNAME")
            ?? throw new InvalidDataException("Missing last-name field (NAME or LASTNAME) in players.dbf.");
        var numberField = Find("NUMBER");
        var teamField = Find("TEAM");
        var packageField = Find("PLAYERPKG");
        var rosterPositionField = Find("ROSTERPOS");
        var overallRatingField = Find("OVERALLRTG") ?? throw new InvalidDataException("Missing OVERALLRTG in players.dbf.");
        var deletedField = Find("DELETED");
        var players = new Dictionary<int, PlayerEntry>();
        stream.Position = headerLength;
        var data = new byte[recordLength];
        for (uint n = 0; n < recordCount && stream.Position + recordLength <= stream.Length; ++n)
        {
            if (reader.Read(data, 0, recordLength) != recordLength) break;
            if (data[0] == (byte)'*') continue;
            string Text(Field field) => Encoding.ASCII.GetString(data, field.Offset, field.Length).Trim('\0', ' ');
            if (deletedField != null && Text(deletedField) is "T" or "Y" or "1") continue;
            if (!int.TryParse(Text(idField), NumberStyles.Integer, CultureInfo.InvariantCulture, out int id) || id < 0) continue;
            string firstName = Text(firstField), lastName = Text(lastField);
            if (firstName.Length == 0 && lastName.Length == 0) continue;
            int? team = teamField != null && int.TryParse(Text(teamField), NumberStyles.Integer, CultureInfo.InvariantCulture, out int tid)
                ? tid : null;
            string playerPkg = packageField != null ? Text(packageField) : string.Empty;
            int? rosterPos = rosterPositionField != null && int.TryParse(Text(rosterPositionField), NumberStyles.Integer, CultureInfo.InvariantCulture, out int rp)
                ? rp : null;
            int? overallRtg = int.TryParse(Text(overallRatingField), NumberStyles.Integer, CultureInfo.InvariantCulture, out int ovr)
                ? ovr : null;
            int? number = numberField != null && int.TryParse(Text(numberField), NumberStyles.Integer, CultureInfo.InvariantCulture, out int num) && num is >= 0 and <= 99 ? num : null;
            players.TryAdd(id, new PlayerEntry(id, firstName, lastName, team, playerPkg, rosterPos, overallRtg, number));
        }
        return players.Values.OrderBy(p => p.LastName, StringComparer.OrdinalIgnoreCase)
            .ThenBy(p => p.FirstName, StringComparer.OrdinalIgnoreCase)
            .ThenBy(p => p.PlayerId).ToArray();
    }
}
