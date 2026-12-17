using NBALiveLauncherGUI.Models;

namespace NBALiveLauncherGUI.Services;

public static class TeamDatabaseService
{
    public static TeamDatabaseResult? FindAndLoad(GameDefinition game, string gameDirectory)
    {
        string docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
        var candidates = new[]
        {
            Path.Combine(docs, game.DocumentsFolder, "database", "currentdb", "teams.dbf"),
            Path.Combine(docs, game.DocumentsFolder, "database", "originaldb", "teams.dbf"),
            string.IsNullOrWhiteSpace(gameDirectory) ? "" : Path.Combine(gameDirectory, "database", "Origdb", "teams.dbf")
        };
        foreach (var p in candidates.Where(p => !string.IsNullOrWhiteSpace(p)))
        {
            if (!File.Exists(p)) continue;
            try { return new TeamDatabaseResult(p, DbfReader.ReadTeams(p)); }
            catch { /* invalid candidate: continue to the next fallback */ }
        }
        return null;
    }
}
