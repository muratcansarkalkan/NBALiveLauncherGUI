using System.Security.Cryptography;
using System.Text.Json;
using NBALiveLauncherGUI.Models;

namespace NBALiveLauncherGUI.Services;

public sealed class ProfileService
{
    private readonly ConfigService _config;
    private static readonly JsonSerializerOptions JsonOptions = new() { WriteIndented = true };
    public ProfileService(ConfigService config) => _config = config;
    public string GameProfiles(GameDefinition g) => Path.Combine(_config.ProfilesRoot, g.Id);
    private string StateFile(GameDefinition g) => Path.Combine(_config.StateRoot, g.Id, "state.json");
    private string BackupRoot(GameDefinition g) => Path.Combine(_config.StateRoot, g.Id, "backups");
    public IReadOnlyList<string> List(GameDefinition g)
    {
        Directory.CreateDirectory(GameProfiles(g));
        return Directory.GetDirectories(GameProfiles(g)).Select(Path.GetFileName).Where(x => !string.IsNullOrWhiteSpace(x)).Cast<string>().OrderBy(x => x).ToList();
    }
    public string Create(GameDefinition g, string name)
    {
        name = Sanitize(name); if (string.IsNullOrWhiteSpace(name)) throw new ArgumentException("Profile name is empty.");
        string p = Path.Combine(GameProfiles(g), name); Directory.CreateDirectory(p); return p;
    }
    public string Import(GameDefinition g, string source, string name)
    {
        string dest = Create(g, name); CopyTree(source, dest, overwrite: false); return dest;
    }
    public void Rename(GameDefinition g, string oldName, string newName)
    {
        string src = Path.Combine(GameProfiles(g), oldName), dst = Path.Combine(GameProfiles(g), Sanitize(newName));
        if (Directory.Exists(dst)) throw new IOException("A profile with that name already exists."); Directory.Move(src, dst);
    }
    public void Delete(GameDefinition g, string name) => Directory.Delete(Path.Combine(GameProfiles(g), name), true);

    public DeploymentState LoadState(GameDefinition g)
    {
        try { return File.Exists(StateFile(g)) ? JsonSerializer.Deserialize<DeploymentState>(File.ReadAllText(StateFile(g)), JsonOptions) ?? new() : new(); }
        catch { return new(); }
    }

    public void Activate(GameDefinition g, string profile, string gameDir, Action<string> log)
    {
        if (!Directory.Exists(gameDir)) throw new DirectoryNotFoundException("Game directory does not exist.");
        var old = LoadState(g); Restore(g, gameDir, old, log);
        var state = new DeploymentState { ActiveProfile = profile };
        string root = Path.Combine(GameProfiles(g), profile);
        var files = Directory.Exists(root) ? Directory.GetFiles(root, "*", SearchOption.AllDirectories) : Array.Empty<string>();
        foreach (var src in files)
        {
            string rel = Path.GetRelativePath(root, src);
            if (!(rel.StartsWith("assets" + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) || rel.StartsWith("nba" + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))) continue;
            string dst = Path.Combine(gameDir, rel); Directory.CreateDirectory(Path.GetDirectoryName(dst)!);
            bool existed = File.Exists(dst); string? backupRel = null;
            if (existed)
            {
                backupRel = rel; string backup = Path.Combine(BackupRoot(g), rel); Directory.CreateDirectory(Path.GetDirectoryName(backup)!); File.Copy(dst, backup, true);
            }
            File.Copy(src, dst, true);
            state.Files.Add(new DeploymentFile { RelativePath = rel, DeployedHash = Hash(dst), HadOriginal = existed, BackupRelativePath = backupRel });
            log($"Deployed {rel}");
        }
        SaveState(g, state);
    }

    public void Deactivate(GameDefinition g, string gameDir, Action<string> log)
    {
        var state = LoadState(g); Restore(g, gameDir, state, log); SaveState(g, new());
    }

    private void Restore(GameDefinition g, string gameDir, DeploymentState state, Action<string> log)
    {
        foreach (var f in state.Files.AsEnumerable().Reverse())
        {
            string dst = Path.Combine(gameDir, f.RelativePath);
            if (File.Exists(dst) && !Hash(dst).Equals(f.DeployedHash, StringComparison.OrdinalIgnoreCase))
            { log($"Preserved modified file: {f.RelativePath}"); continue; }
            if (f.HadOriginal && f.BackupRelativePath is not null)
            {
                string backup = Path.Combine(BackupRoot(g), f.BackupRelativePath);
                if (File.Exists(backup)) { Directory.CreateDirectory(Path.GetDirectoryName(dst)!); File.Copy(backup, dst, true); File.Delete(backup); log($"Restored {f.RelativePath}"); }
            }
            else if (File.Exists(dst)) { File.Delete(dst); log($"Removed {f.RelativePath}"); }
        }
    }
    private void SaveState(GameDefinition g, DeploymentState s) { string p = StateFile(g); Directory.CreateDirectory(Path.GetDirectoryName(p)!); File.WriteAllText(p, JsonSerializer.Serialize(s, JsonOptions)); }
    private static string Hash(string p) { using var sha = SHA256.Create(); using var fs = File.OpenRead(p); return Convert.ToHexString(sha.ComputeHash(fs)); }
    private static string Sanitize(string s) => string.Concat(s.Trim().Select(c => Path.GetInvalidFileNameChars().Contains(c) ? '_' : c));
    private static void CopyTree(string src, string dst, bool overwrite) { foreach (var d in Directory.GetDirectories(src, "*", SearchOption.AllDirectories)) Directory.CreateDirectory(Path.Combine(dst, Path.GetRelativePath(src, d))); foreach (var f in Directory.GetFiles(src, "*", SearchOption.AllDirectories)) { string o = Path.Combine(dst, Path.GetRelativePath(src, f)); Directory.CreateDirectory(Path.GetDirectoryName(o)!); File.Copy(f, o, overwrite); } }
}
