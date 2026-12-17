using System.Text.Json.Serialization;

namespace NBALiveLauncherGUI.Models;

public sealed class LauncherConfig
{
    public string SelectedGame { get; set; } = "2005";
    public Dictionary<string, GameConfig> Games { get; set; } = new(StringComparer.OrdinalIgnoreCase);
}

public sealed class GameConfig
{
    public string GameDirectory { get; set; } = "";
    public string? ActiveProfile { get; set; }
}

public sealed class DeploymentState
{
    public string? ActiveProfile { get; set; }
    public List<DeploymentFile> Files { get; set; } = new();
}

public sealed class DeploymentFile
{
    public string RelativePath { get; set; } = "";
    public string DeployedHash { get; set; } = "";
    public bool HadOriginal { get; set; }
    public string? BackupRelativePath { get; set; }
}
