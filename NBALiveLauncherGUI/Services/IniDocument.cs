using System.Text;

namespace NBALiveLauncherGUI.Services;

public sealed class IniDocument
{
    private readonly List<string> _lines;
    private IniDocument(List<string> lines) => _lines = lines;
    public static IniDocument Load(string path) => new(File.Exists(path) ? File.ReadAllLines(path).ToList() : new List<string>());

    public string? Get(string section, string key)
    {
        string current = "";
        foreach (var raw in _lines)
        {
            string s = raw.Trim();
            if (s.StartsWith('[') && s.EndsWith(']')) { current = s[1..^1].Trim(); continue; }
            if (!current.Equals(section, StringComparison.OrdinalIgnoreCase) || s.StartsWith(';') || s.StartsWith('#')) continue;
            int eq = raw.IndexOf('='); if (eq < 0) continue;
            if (raw[..eq].Trim().Equals(key, StringComparison.OrdinalIgnoreCase)) return raw[(eq + 1)..].Trim();
        }
        return null;
    }

    public int GetInt(string section, string key, int fallback) => int.TryParse(Get(section, key), out int v) ? v : fallback;

    public void Set(string section, string key, string value)
    {
        int sectionStart = -1, sectionEnd = _lines.Count;
        for (int i = 0; i < _lines.Count; i++)
        {
            string s = _lines[i].Trim();
            if (!(s.StartsWith('[') && s.EndsWith(']'))) continue;
            string name = s[1..^1].Trim();
            if (sectionStart >= 0) { sectionEnd = i; break; }
            if (name.Equals(section, StringComparison.OrdinalIgnoreCase)) sectionStart = i;
        }
        if (sectionStart < 0)
        {
            if (_lines.Count > 0 && !string.IsNullOrWhiteSpace(_lines[^1])) _lines.Add("");
            _lines.Add($"[{section}]"); _lines.Add($"{key}={value}"); return;
        }
        for (int i = sectionStart + 1; i < sectionEnd; i++)
        {
            string s = _lines[i].Trim(); if (s.StartsWith(';') || s.StartsWith('#')) continue;
            int eq = _lines[i].IndexOf('='); if (eq < 0) continue;
            if (_lines[i][..eq].Trim().Equals(key, StringComparison.OrdinalIgnoreCase))
            { _lines[i] = _lines[i][..(eq + 1)] + value; return; }
        }
        _lines.Insert(sectionEnd, $"{key}={value}");
    }

    public void Save(string path)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        string tmp = path + ".tmp";
        File.WriteAllLines(tmp, _lines, new UTF8Encoding(false));
        File.Move(tmp, path, true);
    }
}
