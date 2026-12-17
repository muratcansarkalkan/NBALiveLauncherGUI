using System.Globalization;
using System.Text;
using NBALiveLauncherGUI.Models;

namespace NBALiveLauncherGUI.Services;

public static class DbfReader
{
    private sealed record Field(string Name, char Type, int Length, int Offset);

    public static IReadOnlyList<TeamEntry> ReadTeams(string path)
    {
        using var fs = File.Open(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
        using var br = new BinaryReader(fs, Encoding.ASCII, leaveOpen: true);
        if (fs.Length < 32) throw new InvalidDataException("DBF header is truncated.");
        byte version = br.ReadByte();
        fs.Position = 4;
        uint recordCount = br.ReadUInt32();
        ushort headerLength = br.ReadUInt16();
        ushort recordLength = br.ReadUInt16();
        if (headerLength < 33 || recordLength < 2 || headerLength > fs.Length) throw new InvalidDataException("Invalid DBF header.");

        var fields = new List<Field>();
        fs.Position = 32;
        int offset = 1; // physical deletion marker
        while (fs.Position < headerLength)
        {
            byte first = br.ReadByte();
            if (first == 0x0D) break;
            var descriptor = new byte[32]; descriptor[0] = first;
            int got = br.Read(descriptor, 1, 31); if (got != 31) throw new InvalidDataException("Truncated DBF field descriptor.");
            string name = Encoding.ASCII.GetString(descriptor, 0, 11).TrimEnd('\0', ' ');
            char type = (char)descriptor[11];
            int len = descriptor[16];
            fields.Add(new Field(name, type, len, offset));
            offset += len;
        }

        Field Need(string name) => fields.FirstOrDefault(f => f.Name.Equals(name, StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidDataException($"teams.dbf is missing required field {name}.");
        var teamNum = Need("TEAMNUM"); var teamName = Need("TEAMNAME"); var cityName = Need("CITYNAME"); var teamCode = Need("TEAMCODE");
        // TEAMABR4 is the authoritative four-character prefix for uniform VIV files.
        // Older/partial modded DBFs may lack it; team selection still works, but a
        // 3D jersey preview then gives a specific error instead of guessing a prefix.
        var teamAbr4 = fields.FirstOrDefault(f => f.Name.Equals("TEAMABR4", StringComparison.OrdinalIgnoreCase));
        var teamAbr2 = fields.FirstOrDefault(f => f.Name.Equals("TEAMABR2", StringComparison.OrdinalIgnoreCase))
            ?? fields.FirstOrDefault(f => f.Name.Equals("TEAMABBR2", StringComparison.OrdinalIgnoreCase));
        // Official link to location.dbf. TEAMNUM is not a LOCATIONID.
        var locationId = fields.FirstOrDefault(f => f.Name.Equals("LOCATIONID", StringComparison.OrdinalIgnoreCase));
        var logicalDeleted = fields.FirstOrDefault(f => f.Name.Equals("DELETED", StringComparison.OrdinalIgnoreCase));
        var teams = new List<TeamEntry>();
        fs.Position = headerLength;
        var record = new byte[recordLength];
        for (uint i = 0; i < recordCount && fs.Position + recordLength <= fs.Length; i++)
        {
            if (br.Read(record, 0, record.Length) != record.Length) break;
            if (record[0] == (byte)'*') continue;
            string Read(Field f) => Encoding.ASCII.GetString(record, f.Offset, Math.Min(f.Length, record.Length - f.Offset)).Trim('\0', ' ');
            if (logicalDeleted is not null)
            {
                var d = Read(logicalDeleted);
                if (d.Equals("T", StringComparison.OrdinalIgnoreCase) || d.Equals("Y", StringComparison.OrdinalIgnoreCase)) continue;
            }
            if (!int.TryParse(Read(teamNum), NumberStyles.Integer, CultureInfo.InvariantCulture, out int id)) continue;
            if (!int.TryParse(Read(teamCode), NumberStyles.Integer, CultureInfo.InvariantCulture, out int code))
                throw new InvalidDataException($"teams.dbf TEAMNUM={id} has an invalid TEAMCODE value.");
            int? linkedLocation = null;
            if (locationId is not null && int.TryParse(Read(locationId), NumberStyles.Integer, CultureInfo.InvariantCulture, out int loc) && loc >= 0)
                linkedLocation = loc;
            teams.Add(new TeamEntry(id, Read(teamName), Read(cityName), code, teamAbr4 is null ? "" : Read(teamAbr4), linkedLocation, teamAbr2 is null ? "" : Read(teamAbr2)));
        }
        return teams.OrderBy(t => t.TeamNum).ToList();
    }
}
