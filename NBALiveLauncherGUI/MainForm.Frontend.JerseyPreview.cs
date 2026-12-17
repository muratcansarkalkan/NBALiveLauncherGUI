using System.Buffers.Binary;
using System.Globalization;
using System.Text;
using System.Text.Json;
using NBALiveLauncherGUI.Services;
using NBALiveLauncherGUI.Models;

namespace NBALiveLauncherGUI;

/// <summary>
/// Read-only Play Now jersey asset bridge. The browser decodes the EA VIV/FSH;
/// this component validates DBF IDs, reads the base uniform VIV, and overlays
/// only matching loose FSH resources from the installed game\nba or game\sgsm folders.
/// Does not require Python or alter EA assets, DBFs, or game launch settings.
/// </summary>
public sealed partial class MainForm
{
    private static string FindUniformViv(string gameDirectory, string documentsFolder, TeamEntry team, JerseyEntry jersey)
    {
        string shape = jersey.ShapeName.Trim();
        if (shape.Length is < 1 or > 8 || !shape.All(char.IsAsciiLetterOrDigit))
            throw new InvalidDataException($"Jersey ID {jersey.Id} has an invalid SHPNAME '{shape}'.");
        // Uniform VIV packages live in the installed game's sgsm\uniforms.
        // Loose FSH files under game\nba or game\sgsm override their
        // individual members; they are not alternative VIV search folders.
        string dir = Path.Combine(gameDirectory, "sgsm", "uniforms");
        // The selected teams.dbf record is authoritative. TEAMABR4 is the
        // four-character filename prefix, SHPNAME the jersey variant. In
        // particular, do NOT guess a prefix from the franchise display name:
        // modded teams and historical editions can use different prefixes.
        string rawAbr = team.TeamAbr4.Trim();
        if (rawAbr.Length < 4)
            throw new InvalidDataException($"TEAMNUM {team.TeamNum} ({team.DisplayName}) has no valid TEAMABR4 in teams.dbf. Uniform preview cannot guess its VIV filename.");
        string prefix = rawAbr[..4];
        if (!prefix.All(char.IsAsciiLetterOrDigit))
            throw new InvalidDataException($"TEAMNUM {team.TeamNum} has an invalid TEAMABR4 '{rawAbr}'. The first four characters must be ASCII letters/digits.");
        if (Directory.Exists(dir))
        {
            var exact = Directory.EnumerateFiles(dir, "*.viv", SearchOption.TopDirectoryOnly)
                .FirstOrDefault(f => Path.GetFileNameWithoutExtension(f)
                    .Equals(prefix + shape, StringComparison.OrdinalIgnoreCase));
            if (exact is not null) return exact;
        }
        throw new FileNotFoundException($"Jersey archive {prefix + shape}.viv was not found in the installed game's sgsm\\uniforms. " +
            "The preview will not substitute another team's uniform.");
    }

    /// <summary>
    /// Enumerate the internal FSH member names from the original EA BIGF/BIG4
    /// directory. Do not unpack or modify member data; JS handles RefPack and
    /// FSH decoding after applying the loose-file replacements.
    /// </summary>
    private static IReadOnlyList<string> ListUniformFshMembers(byte[] viv)
    {
        var data = viv.AsSpan();
        if (data.Length < 16 ||
            !(data[..4].SequenceEqual("BIGF"u8) || data[..4].SequenceEqual("BIG4"u8)))
            throw new InvalidDataException("Uniform VIV is not an EA BIGF/BIG4 archive.");
        uint count = BinaryPrimitives.ReadUInt32BigEndian(data.Slice(8, 4));
        if (count > 2048) throw new InvalidDataException("Uniform VIV has too many entries.");
        int cursor = 16;
        var names = new List<string>();
        var unique = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        for (uint i = 0; i < count; i++)
        {
            if (cursor > data.Length - 9) throw new InvalidDataException("Truncated VIV directory.");
            uint offset = BinaryPrimitives.ReadUInt32BigEndian(data.Slice(cursor, 4));
            uint length = BinaryPrimitives.ReadUInt32BigEndian(data.Slice(cursor + 4, 4));
            cursor += 8;
            int nul = data[cursor..].IndexOf((byte)0);
            if (nul < 0 || nul > 255) throw new InvalidDataException("Invalid VIV member name.");
            string member = Encoding.Latin1.GetString(data.Slice(cursor, nul));
            cursor += nul + 1;
            if ((ulong)offset + length > (ulong)data.Length)
                throw new InvalidDataException("Invalid VIV member data offset.");
            // A loose resource must have exactly the basename used by a VIV
            // member. Never search for unrelated files in the override folders.
            string name = member.Replace('\\', '/').Split('/').Last();
            if (!name.EndsWith(".fsh", StringComparison.OrdinalIgnoreCase)) continue;
            if (name.Length is < 5 or > 128 || name.Any(c => !(char.IsAsciiLetterOrDigit(c) || c is '_' or '-' or '.')))
                throw new InvalidDataException($"Invalid FSH filename inside VIV: {member}");
            if (!unique.Add(name))
                throw new InvalidDataException($"Duplicate FSH member basename in VIV: {name}");
            names.Add(name);
        }
        if (names.Count == 0) throw new InvalidDataException("Uniform VIV contains no FSH members.");
        return names;
    }

    private static IReadOnlyDictionary<string, string> ResolveLooseUniformFshPaths(
        string gameDirectory, IReadOnlyList<string> memberNames)
    {
        // Index each directory only once, even for 07/08 VIVs with 100+
        // numbered FSH files. A file overrides its VIV member only when the
        // basenames match; unrelated user mods are ignored.
        var wanted = new HashSet<string>(memberNames, StringComparer.OrdinalIgnoreCase);
        var matches = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        // If the same file exists in both directories, use nba's version.
        foreach (string folder in new[] { "nba", "sgsm" })
        {
            string directory = Path.Combine(gameDirectory, folder);
            if (!Directory.Exists(directory)) continue;
            foreach (string path in Directory.EnumerateFiles(directory, "*", SearchOption.TopDirectoryOnly))
            {
                string filename = Path.GetFileName(path);
                if (wanted.Contains(filename) && !matches.ContainsKey(filename))
                    matches.Add(filename, path);
            }
        }
        return matches;
    }

    // Read-only acknowledgments prove that the packaged browser received the
    // complete transfer and that its renderer finished texture composition.
    private void HandleFrontendJerseyPreviewAck(string type, JsonElement root)
    {
        if (!IsSameFrontendGame(root)) return;
        string side = root.TryGetProperty("side", out var s) ? s.GetString() ?? "?" : "?";
        int requestId = root.TryGetProperty("requestId", out var r) && r.TryGetInt32(out var id) ? id : -1;
        if (side is not ("left" or "right") || requestId < 0) return;
        Log(type == "playNowJerseyPreviewTransferAck"
            ? $"3D jersey [{side}] browser received complete transfer (request {requestId})."
            : $"3D jersey [{side}] renderer completed jersey composition (request {requestId}).");
    }

    // Browser-side WebGL and decoder errors should be visible in the native log,
    // not only in the iframe console. Never interpret these as save errors.
    private void HandleFrontendJerseyPreviewDiagnostic(JsonElement root)
    {
        if (!IsSameFrontendGame(root)) return;
        string side = root.TryGetProperty("side", out var s) && s.ValueKind == JsonValueKind.String ? s.GetString() ?? "" : "";
        if (side is not ("left" or "right")) return;
        int requestId = root.TryGetProperty("requestId", out var r) && r.TryGetInt32(out var id) ? id : -1;
        string stage = root.TryGetProperty("stage", out var p) && p.ValueKind == JsonValueKind.String ? p.GetString() ?? "error" : "error";
        string detail = root.TryGetProperty("detail", out var d) && d.ValueKind == JsonValueKind.String ? d.GetString() ?? "" : "";
        // Bound messages received from the browser to keep logs readable.
        if (stage.Length > 50) stage = stage[..50];
        if (detail.Length > 600) detail = detail[..600];
        Log($"3D jersey [{side}] browser {stage} (request {requestId}): {detail}");
    }

    private void HandleFrontendJerseyPreview(JsonElement root)
    {
        if (!IsSameFrontendGame(root)) return;
        string side = root.TryGetProperty("side", out var sideNode) && sideNode.ValueKind == JsonValueKind.String
            ? sideNode.GetString() ?? "" : "";
        int requestId = root.TryGetProperty("requestId", out var rid) && rid.TryGetInt32(out var req) ? req : 0;
        if (side is not ("left" or "right")) return;
        // Report each step to the exact requesting panel. If the response fails,
        // the HTML watchdog will report the last successful stage rather than spin forever.
        void Progress(string step, string message)
        {
            ReplyPlayNow(new { type = "playNowJerseyPreviewProgress", game = HtmlGameId(Game.Id),
                side, requestId, step, message });
        }
        try
        {
            Progress("received", "Validating selected team and uniform");
            int teamNum = ReadRequiredNumber(root, "teamNum");
            int jerseyId = ReadRequiredNumber(root, "jerseyId");
            var teams = TeamDatabaseService.FindAndLoad(Game, GameConfig.GameDirectory)
                ?? throw new FileNotFoundException("teams.dbf is unavailable.");
            var team = teams.Teams.SingleOrDefault(t => t.TeamNum == teamNum)
                ?? throw new InvalidDataException("Requested TEAMNUM does not exist in teams.dbf.");
            if (!PlayNowAllowedTeamCodes.Contains(team.TeamCode))
                throw new InvalidDataException("Team classification is not available for Play Now.");
            var jerseys = JerseyDatabaseService.FindAndLoad(Game, GameConfig.GameDirectory, out var diagnostic)
                ?? throw new FileNotFoundException("teamgear.dbf is unavailable. " + diagnostic);
            var jersey = jerseys.Jerseys.SingleOrDefault(j => j.Id == jerseyId && j.TeamId == teamNum)
                ?? throw new InvalidDataException("Selected jersey ID does not belong to the selected team.");
            var players = PlayerDatabaseService.FindAndLoad(Game, GameConfig.GameDirectory, out var playerDiagnostic)
                ?? throw new FileNotFoundException("players.dbf is unavailable. " + playerDiagnostic);
            var best = players.Players.Where(p => p.Team == teamNum && p.OverallRtg.HasValue)
                .OrderByDescending(p => p.OverallRtg).ThenBy(p => p.RosterPos ?? 99).ThenBy(p => p.PlayerId)
                .FirstOrDefault();
            Progress("dbf", "Team, jersey and player records loaded");
            string path = FindUniformViv(GameConfig.GameDirectory, Game.DocumentsFolder, team, jersey);
            Progress("archive", "Reading " + Path.GetFileName(path));
            var file = new FileInfo(path);
            if (file.Length > 16 * 1024 * 1024)
                throw new InvalidDataException($"Uniform VIV is over the 16 MiB preview safety limit: {file.Name}.");
            byte[] viv = File.ReadAllBytes(path);
            var memberNames = ListUniformFshMembers(viv);
            var loosePaths = ResolveLooseUniformFshPaths(GameConfig.GameDirectory, memberNames);
            Progress("overrides", $"Found {memberNames.Count} VIV FSH members; {loosePaths.Count} loose overrides");
            var looseFiles = new List<(string Name, byte[] Data, string Folder)>();
            long totalLooseBytes = 0;
            foreach (string memberName in memberNames)
            {
                if (!loosePaths.TryGetValue(memberName, out string? loosePath)) continue;
                byte[] bytes = File.ReadAllBytes(loosePath);
                if (bytes.Length > 16 * 1024 * 1024)
                    throw new InvalidDataException($"Loose FSH exceeds the 16 MiB safety limit: {loosePath}");
                totalLooseBytes += bytes.Length;
                if (totalLooseBytes > 32 * 1024 * 1024)
                    throw new InvalidDataException("Loose uniform FSH files exceed the 32 MiB preview transfer limit.");
                looseFiles.Add((memberName, bytes, Path.GetFileName(Path.GetDirectoryName(loosePath)) ?? ""));
            }
            // A single WebView2 JSON message can become very large once loose modded
            // FSH files are included. Send individually numbered, bounded chunks
            // instead, with an explicit start/end and a browser-side completion ACK.
            // Each chunk is valid JSON and is processed in order by WebView2.
            const int chunkChars = 48 * 1024; // multiple of 4, safe for base64 slicing
            int ChunkCount(int byteLength) => (int)(((long)byteLength + 2) / 3 * 4 + chunkChars - 1) / chunkChars;
            int vivChunks = ChunkCount(viv.Length);
            int totalChunks = vivChunks + looseFiles.Sum(f => ChunkCount(f.Data.Length));
            Progress("transfer", $"Sending {viv.Length / 1024.0 / 1024.0:F1} MiB VIV and {looseFiles.Count} override file(s) in {totalChunks} chunks");
            ReplyPlayNow(new
            {
                type = "playNowJerseyPreviewTransferStart", game = HtmlGameId(Game.Id), side, requestId,
                teamNum, jerseyId, source = file.Name, shapeName = jersey.ShapeName,
                neckType = jersey.NeckType, nameType = jersey.NameType,
                playerId = best?.PlayerId, playerName = best?.LastName ?? "",
                playerNumber = best?.JerseyNumber?.ToString(CultureInfo.InvariantCulture) ?? "0",
                overallRtg = best?.OverallRtg,
                overridesApplied = looseFiles.Count,
                vivChunks, totalChunks,
                files = looseFiles.Select(f => new { name = f.Name, folder = f.Folder, chunks = ChunkCount(f.Data.Length) }).ToArray()
            });
            void SendChunks(string kind, int fileIndex, byte[] bytes)
            {
                string encoded = Convert.ToBase64String(bytes);
                int count = (encoded.Length + chunkChars - 1) / chunkChars;
                for (int i = 0; i < count; i++)
                {
                    int from = i * chunkChars;
                    ReplyPlayNow(new
                    {
                        type = "playNowJerseyPreviewTransferChunk", game = HtmlGameId(Game.Id), side, requestId,
                        kind, fileIndex, index = i,
                        data = encoded.Substring(from, Math.Min(chunkChars, encoded.Length - from))
                    });
                }
            }
            SendChunks("viv", -1, viv);
            for (int i = 0; i < looseFiles.Count; i++) SendChunks("fsh", i, looseFiles[i].Data);
            ReplyPlayNow(new { type = "playNowJerseyPreviewTransferEnd", game = HtmlGameId(Game.Id), side, requestId });
            Log($"3D jersey preview [{side}] queued {totalChunks} asset chunks for {file.Name} ({looseFiles.Count} overrides).");
        }
        catch (Exception e)
        {
            Log($"3D jersey preview [{side}] failed ({e.GetType().Name}): {e}");
            try { ReplyPlayNow(new { type = "playNowJerseyPreviewState", game = HtmlGameId(Game.Id), side, requestId,
                error = $"{e.GetType().Name}: {e.Message}" }); }
            catch (Exception sendError) { Log("3D jersey error response failed: " + sendError); }
        }
    }
}
