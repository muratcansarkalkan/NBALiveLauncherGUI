namespace NBALiveLauncherGUI.Models;

public sealed record JerseyEntry(int Id, int TeamId, int Type, string Year, bool IsUnlocked, string ShapeName = "", int NeckType = 0, int NameType = 0)
{
    public string DisplayName
    {
        get
        {
            string type = Type switch
            {
                0 => "Home", 1 => "Away", 2 => "Alternate",
                3 => "Classic Home", 4 => "Classic Away", 5 => "Classic Alternate",
                6 => "Practice Away", 7 => "Practice Home", _ => $"Type {Type}"
            };
            return $"{(string.IsNullOrWhiteSpace(Year) ? "" : Year + " ")}{type} (ID {Id})" +
                (IsUnlocked ? "" : " [locked in DBF]");
        }
    }
}

public sealed record JerseyDatabaseResult(string Path, IReadOnlyList<JerseyEntry> Jerseys);
