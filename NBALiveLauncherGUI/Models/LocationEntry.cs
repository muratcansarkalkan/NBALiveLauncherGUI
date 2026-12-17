namespace NBALiveLauncherGUI.Models;

// LOCATIONID identifies a stadium record; it is not TEAMNUM.
public sealed record LocationEntry(int LocationId, string Stadium, string LoLocation, string City, string State);
public sealed record LocationDatabaseResult(string Path, IReadOnlyList<LocationEntry> Locations);
