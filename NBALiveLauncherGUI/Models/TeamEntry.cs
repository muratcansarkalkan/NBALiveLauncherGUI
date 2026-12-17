namespace NBALiveLauncherGUI.Models;

public sealed record TeamEntry(int TeamNum, string TeamName, string CityName, int TeamCode, string TeamAbr4 = "", int? LocationId = null, string TeamAbr2 = "")
{
    public string DisplayName
    {
        get
        {
            if (CityName.Equals("LA Lakers", StringComparison.OrdinalIgnoreCase) && TeamName.Equals("Lakers", StringComparison.OrdinalIgnoreCase)) return "Los Angeles Lakers";
            if (CityName.Equals("LA Clippers", StringComparison.OrdinalIgnoreCase) && TeamName.Equals("Clippers", StringComparison.OrdinalIgnoreCase)) return "Los Angeles Clippers";
            if (string.IsNullOrWhiteSpace(CityName)) return TeamName;
            if (string.IsNullOrWhiteSpace(TeamName)) return CityName;
            return $"{CityName} {TeamName}";
        }
    }
    public override string ToString() => DisplayName;
}

public sealed record TeamDatabaseResult(string Path, IReadOnlyList<TeamEntry> Teams);
