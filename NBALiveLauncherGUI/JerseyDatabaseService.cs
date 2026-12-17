using System.Globalization;
using System.Text;
using NBALiveLauncherGUI.Models;

namespace NBALiveLauncherGUI.Services;

public static class JerseyDatabaseService
{
    private sealed record Field(string Name, int Length, int Offset);

    public static JerseyDatabaseResult? FindAndLoad(
        GameDefinition game, string gameDirectory, out string diagnostics)
    {
        string docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
        var paths = new List<string> {
            Path.Combine(docs, game.DocumentsFolder, "database", "currentdb", "teamgear.dbf"),
            Path.Combine(docs, game.DocumentsFolder, "database", "originaldb", "teamgear.dbf")
        };
        if (!string.IsNullOrWhiteSpace(gameDirectory))
            paths.Add(Path.Combine(gameDirectory, "database", "Origdb", "teamgear.dbf"));
        var attempts = new List<string>();
        foreach (var path in paths)
        {
            if (!File.Exists(path)) { attempts.Add($"NOT FOUND: {path}"); continue; }
            try
            {
                var rows = ReadJerseys(path);
                if (rows.Count != 0)
                {
                    diagnostics = $"LOADED: {path} ({rows.Count} jerseys)";
                    return new JerseyDatabaseResult(path, rows);
                }
                attempts.Add($"EMPTY: {path}");
            }
            catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException)
            {
                attempts.Add($"UNUSABLE: {path} ({ex.Message})");
            }
        }
        diagnostics = string.Join(Environment.NewLine, attempts);
        return null;
    }

    public static IReadOnlyList<JerseyEntry> ReadJerseys(string path)
    {
        using var fs = File.Open(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
        using var reader = new BinaryReader(fs, Encoding.ASCII, leaveOpen: true);
        if (fs.Length < 33) throw new InvalidDataException("Truncated teamgear.dbf header.");
        fs.Position = 4;
        uint recordCount = reader.ReadUInt32();
        ushort headerLength = reader.ReadUInt16();
        ushort recordLength = reader.ReadUInt16();
        if (headerLength < 33 || recordLength < 2 || headerLength > fs.Length)
            throw new InvalidDataException("Invalid teamgear.dbf dimensions.");
        var fields = new List<Field>();
        fs.Position = 32;
        int offset = 1;
        while (fs.Position < headerLength)
        {
            byte marker = reader.ReadByte();
            if (marker == 0x0D) break;
            if (fs.Position + 31 > headerLength)
                throw new InvalidDataException("Truncated field descriptor.");
            var desc = new byte[32];
            desc[0] = marker;
            if (reader.Read(desc, 1, 31) != 31)
                throw new InvalidDataException("Truncated field descriptor.");
            int length = desc[16];
            if (length <= 0 || offset + length > recordLength)
                throw new InvalidDataException("Invalid field size in teamgear.dbf.");
            fields.Add(new Field(Encoding.ASCII.GetString(desc, 0, 11).TrimEnd('\0', ' '), length, offset));
            offset += length;
        }
        Field? Find(string name) => fields.FirstOrDefault(f =>
            f.Name.Equals(name, StringComparison.OrdinalIgnoreCase));
        var id = Find("ID") ?? throw new InvalidDataException("Missing ID.");
        var team = Find("TEAM") ?? throw new InvalidDataException("Missing TEAM.");
        var type = Find("JERSEYTYPE") ?? throw new InvalidDataException("Missing JERSEYTYPE.");
        var year = Find("YEAR");
        var shapeName = Find("SHPNAME");
        var neckType = Find("NECKTYPE");
        var nameType = Find("NAMETYPE");
        var deleted = Find("DELETED");
        var unlocked = Find("ISUNLOCKED");
        var result = new Dictionary<int, JerseyEntry>();
        fs.Position = headerLength;
        var data = new byte[recordLength];
        for (uint i = 0; i < recordCount && fs.Position + recordLength <= fs.Length; ++i)
        {
            if (reader.Read(data, 0, data.Length) != data.Length) break;
            if (data[0] == (byte)'*') continue;
            string Read(Field field) => Encoding.ASCII.GetString(data, field.Offset, field.Length).Trim('\0', ' ');
            if (deleted is not null && Read(deleted) is "T" or "Y" or "1") continue;
            if (!int.TryParse(Read(id), NumberStyles.Integer, CultureInfo.InvariantCulture, out int jerseyId) ||
                jerseyId < 0 || jerseyId > 32767 ||
                !int.TryParse(Read(team), NumberStyles.Integer, CultureInfo.InvariantCulture, out int teamId) ||
                !int.TryParse(Read(type), NumberStyles.Integer, CultureInfo.InvariantCulture, out int jerseyType)) continue;
            bool isUnlocked = unlocked is null || Read(unlocked) is "T" or "Y" or "1";
            result.TryAdd(jerseyId, new JerseyEntry(jerseyId, teamId, jerseyType,
                year is null ? "" : Read(year), isUnlocked,
                shapeName is null ? "" : Read(shapeName),
                neckType != null && int.TryParse(Read(neckType), out int neck) ? neck : 0,
                nameType != null && int.TryParse(Read(nameType), out int nameStyle) ? nameStyle : 0));
        }
        return result.Values.OrderBy(j => j.TeamId).ThenBy(j => j.Type)
            .ThenBy(j => j.Year).ThenBy(j => j.Id).ToArray();
    }
}
