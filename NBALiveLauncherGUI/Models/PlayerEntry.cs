namespace NBALiveLauncherGUI.Models;

// PLAYERID comes from players.dbf. This is a database identifier, not a proven
// native Practice object reference (the latter requires a gameplay handoff trace).
public sealed record PlayerEntry(int PlayerId, string FirstName, string LastName, int? Team, string PlayerPkg = "", int? RosterPos = null, int? OverallRtg = null, int? JerseyNumber = null)
{
    public string DisplayName => $"{LastName}, {FirstName} (ID {PlayerId})";
    public override string ToString() => DisplayName;
}

public sealed record PlayerDatabaseResult(string Path, IReadOnlyList<PlayerEntry> Players);
