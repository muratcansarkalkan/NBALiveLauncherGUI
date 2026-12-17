namespace NBALiveLauncherGUI.Models;

public sealed record GameDefinition(string Id, string DisplayName, string DocumentsFolder, string[] ExecutableNames)
{
    public static readonly GameDefinition[] All =
    {
        new("2005", "NBA Live 2005", "NBA LIVE 2005", new[]{"nba2005.exe", "nbalive2005.exe"}),
        new("06", "NBA Live 06", "NBA LIVE 06", new[]{"nbalive06.exe"}),
        new("07", "NBA Live 07", "NBA LIVE 07", new[]{"nbalive07.exe"}),
        new("08", "NBA Live 08", "NBA LIVE 08", new[]{"nbalive08.exe"})
    };

    public override string ToString() => DisplayName;
}
