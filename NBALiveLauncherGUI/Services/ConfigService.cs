using System.Text.Json;
using NBALiveLauncherGUI.Models;

namespace NBALiveLauncherGUI.Services;

public sealed class ConfigService
{
    public string Root { get; } = AppContext.BaseDirectory;
    public string ConfigPath => Path.Combine(Root, "launcher_gui.json");
    public string ProfilesRoot => Path.Combine(Root, "profiles");
    public string StateRoot => Path.Combine(Root, ".launcher_state");
    private static readonly JsonSerializerOptions JsonOptions = new() { WriteIndented = true };
    public LauncherConfig Load()
    {
        try { return File.Exists(ConfigPath) ? JsonSerializer.Deserialize<LauncherConfig>(File.ReadAllText(ConfigPath), JsonOptions) ?? new() : new(); }
        catch { return new(); }
    }
    public void Save(LauncherConfig c) => File.WriteAllText(ConfigPath, JsonSerializer.Serialize(c, JsonOptions));
    public GameConfig GetGame(LauncherConfig c, string id)
    {
        if (!c.Games.TryGetValue(id, out var g)) c.Games[id] = g = new GameConfig();
        return g;
    }
}
