using System.Globalization;
using System.Text;
using NBALiveLauncherGUI.Models;

namespace NBALiveLauncherGUI.Services;

/// <summary>Read NBA Live location.dbf with the same fallback order as teams.dbf.</summary>
public static class LocationDatabaseService
{
    private sealed record Field(string Name, int Offset, int Length);

    public static LocationDatabaseResult? FindAndLoad(GameDefinition game, string gameDirectory, out string diagnostics)
    {
        string docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
        var candidates = new List<string>
        {
            Path.Combine(docs, game.DocumentsFolder, "database", "currentdb", "location.dbf"),
            Path.Combine(docs, game.DocumentsFolder, "database", "originaldb", "location.dbf")
        };
        if (!string.IsNullOrWhiteSpace(gameDirectory))
            candidates.Add(Path.Combine(gameDirectory, "database", "Origdb", "location.dbf"));

        var attempts = new List<string>();
        foreach (var path in candidates)
        {
            if (!File.Exists(path)) { attempts.Add("NOT FOUND: " + path); continue; }
            try
            {
                var rows = ReadLocations(path);
                if (rows.Count > 0)
                {
                    diagnostics = $"LOADED: {path} ({rows.Count} arenas)";
                    return new LocationDatabaseResult(path, rows);
                }
                attempts.Add("NO ARENAS: " + path);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException)
            {
                attempts.Add($"UNUSABLE: {path} ({ex.Message})");
            }
        }
        diagnostics = string.Join(Environment.NewLine, attempts);
        return null;
    }

    public static IReadOnlyList<LocationEntry> ReadLocations(string path)
    {
        using var fs = File.Open(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
        using var br = new BinaryReader(fs, Encoding.ASCII, leaveOpen: true);
        if (fs.Length < 33) throw new InvalidDataException("Truncated location.dbf header.");
        fs.Position = 4;
        uint count = br.ReadUInt32();
        ushort headerLength = br.ReadUInt16();
        ushort recordLength = br.ReadUInt16();
        if (headerLength < 33 || headerLength > fs.Length || recordLength < 2)
            throw new InvalidDataException("Invalid location.dbf dimensions.");

        var fields = new List<Field>();
        fs.Position = 32;
        int offset = 1;
        while (fs.Position < headerLength)
        {
            int first = br.ReadByte();
            if (first == 0x0D) break;
            if (fs.Position + 31 > headerLength) throw new InvalidDataException("Truncated location.dbf field descriptor.");
            var descriptor = new byte[32];
            descriptor[0] = (byte)first;
            if (br.Read(descriptor, 1, 31) != 31) throw new InvalidDataException("Truncated location.dbf field descriptor.");
            int len = descriptor[16];
            if (len <= 0 || offset + len > recordLength) throw new InvalidDataException("Invalid location.dbf field length.");
            fields.Add(new Field(Encoding.ASCII.GetString(descriptor, 0, 11).TrimEnd('\0', ' '), offset, len));
            offset += len;
        }
        Field? FieldNamed(string name) => fields.FirstOrDefault(f => f.Name.Equals(name, StringComparison.OrdinalIgnoreCase));
        var locationId = FieldNamed("LOCATIONID") ?? throw new InvalidDataException("location.dbf has no LOCATIONID field.");
        var stadium = FieldNamed("STADIUM") ?? throw new InvalidDataException("location.dbf has no STADIUM field.");
        var loLocation = FieldNamed("LOLOCATION");
        var city = FieldNamed("CITY");
        var state = FieldNamed("STATE");
        var deleted = FieldNamed("DELETED");
        var result = new Dictionary<int, LocationEntry>();
        fs.Position = headerLength;
        var record = new byte[recordLength];
        for (uint i = 0; i < count && fs.Position + recordLength <= fs.Length; i++)
        {
            if (br.Read(record, 0, recordLength) != recordLength) break;
            if (record[0] == (byte)'*') continue;
            string Read(Field? f) => f is null ? "" : Encoding.ASCII.GetString(record, f.Offset, f.Length).Trim('\0', ' ');
            if (Read(deleted) is "T" or "Y" or "1") continue;
            if (!int.TryParse(Read(locationId), NumberStyles.Integer, CultureInfo.InvariantCulture, out int id) || id < 0)
                continue;
            string stadiumName = Read(stadium), alternate = Read(loLocation);
            if (string.IsNullOrWhiteSpace(stadiumName) && string.IsNullOrWhiteSpace(alternate)) continue;
            // Keeping the first valid ID prevents a duplicated modded record from silently replacing it.
            result.TryAdd(id, new LocationEntry(id, stadiumName, alternate, Read(city), Read(state)));
        }
        return result.Values.OrderBy(r => r.LocationId).ToArray();
    }
}
