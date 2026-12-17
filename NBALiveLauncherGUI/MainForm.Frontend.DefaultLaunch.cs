using System.ComponentModel;
using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace NBALiveLauncherGUI;

public sealed partial class MainForm
{
    /// <summary>
    /// Normal launch only disables [STARTUP] AUTO_START_GAME. It intentionally
    /// does NOT rewrite settings.dat, INTRO, teams, jerseys, stage, controllers,
    /// overlay or any other main.ini setting. In particular, do not reuse the
    /// Play Now launch payload or the native WinForms SaveIni() routine here.
    /// </summary>
    private Process StartGameNormally()
    {
        string directory = GameConfig.GameDirectory;
        if (string.IsNullOrWhiteSpace(directory) || !Directory.Exists(directory))
            throw new InvalidOperationException("Configure the selected game's installation directory first.");
        string exe = Game.ExecutableNames.Select(name => Path.Combine(directory, name)).FirstOrDefault(File.Exists)
            ?? throw new FileNotFoundException("The selected NBA Live executable was not found in the installed game directory.");
        string iniPath = Path.Combine(directory, "main.ini");
        if (!File.Exists(iniPath))
            throw new FileNotFoundException("Installed main.ini is required to disable automatic start. The launcher will not generate a replacement from its example configuration.", iniPath);

        byte[] original = File.ReadAllBytes(iniPath);
        byte[] updated = MainIniWithAutoStartDisabled(original);
        bool needsChange = !original.AsSpan().SequenceEqual(updated);
        string temp = iniPath + ".tmp";
        if (needsChange)
        {
            // The same single rolling backup used by Play Now and Settings.
            File.Copy(iniPath, iniPath + ".bak", overwrite: true);
        }
        try
        {
            if (needsChange)
            {
                File.WriteAllBytes(temp, updated);
                File.Move(temp, iniPath, overwrite: true);
            }
            Process process = Process.Start(new ProcessStartInfo(exe)
            {
                WorkingDirectory = directory,
                UseShellExecute = true
            }) ?? throw new InvalidOperationException("Windows did not start the game process.");
            Log($"Normal launch started {Game.DisplayName} ({Path.GetFileName(exe)}); " +
                (needsChange ? "set [STARTUP] AUTO_START_GAME=0. " : "AUTO_START_GAME was already 0. ") +
                "Other main.ini keys and settings.dat were left unchanged.");
            return process;
        }
        catch
        {
            // On failure, revert ONLY our one INI change. No game should be
            // running if Process.Start failed, so restoring is safe.
            if (needsChange)
            {
                try { File.WriteAllBytes(iniPath, original); }
                catch (Exception rollbackError) { Log("Normal launch main.ini restoration failed: " + rollbackError.Message); }
            }
            throw;
        }
        finally
        {
            if (needsChange)
            {
                try { if (File.Exists(temp)) File.Delete(temp); }
                catch (IOException) { /* A stale temporary file is harmless. */ }
            }
        }
    }

    /// <summary>
    /// Patch the single ASCII startup key byte-for-byte (Latin-1 is a 1:1 byte
    /// projection). Do not normalize a user's encoding, BOM, line endings,
    /// comments, or unrelated values like IniDocument.Save would do.
    /// </summary>
    private static byte[] MainIniWithAutoStartDisabled(byte[] original)
    {
        string text = Encoding.Latin1.GetString(original);
        string[] lines = text.Split('\n'); // Join preserves every original CRLF/LF byte.
        bool inStartup = false;
        bool found = false;
        bool changed = false;
        var key = new Regex(@"^([ \t]*AUTO_START_GAME[ \t]*=[ \t]*)([^;#\r]*?)([ \t]*(?:[;#][^\r]*)?\r?)$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        foreach (var (line, index) in lines.Select((line, index) => (line, index)))
        {
            string trimmed = line.Trim();
            if (trimmed.StartsWith('[') && trimmed.EndsWith(']'))
            {
                inStartup = trimmed[1..^1].Trim().Equals("STARTUP", StringComparison.OrdinalIgnoreCase);
                continue;
            }
            if (!inStartup || trimmed.StartsWith(';') || trimmed.StartsWith('#')) continue;
            var match = key.Match(line);
            if (!match.Success) continue;
            found = true;
            if (match.Groups[2].Value.Trim() == "0") continue;
            lines[index] = match.Groups[1].Value + "0" + match.Groups[3].Value;
            changed = true;
        }
        if (!found)
            throw new InvalidDataException("Installed main.ini is missing [STARTUP] AUTO_START_GAME. Add AUTO_START_GAME=0 to the installed main.ini before launching normally.");
        return changed ? Encoding.Latin1.GetBytes(string.Join("\n", lines)) : original;
    }

    private void HandleFrontendDefaultLaunch(JsonElement request)
    {
        if (!IsSameFrontendGame(request))
        {
            ReplyPlayNow(new { type = "defaultLaunchState", game = HtmlGameId(Game.Id),
                error = "Selected game changed. Select the game again before launching." });
            return;
        }
        try
        {
            Process process = StartGameNormally();
            try
            {
                ReplyPlayNow(new { type = "defaultLaunchState", game = HtmlGameId(Game.Id),
                    processId = process.Id, notice = "Normal game launch started. AUTO_START_GAME=0; other saved settings unchanged." });
                NotifyFrontendState();
            }
            catch (Exception uiError)
            {
                Log("Normal launch succeeded, but the frontend reply failed: " + uiError.Message);
            }
            OnGameProcessStarted(process);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException or InvalidOperationException or Win32Exception)
        {
            Log("Normal game launch rejected: " + ex.Message);
            ReplyPlayNow(new { type = "defaultLaunchState", game = HtmlGameId(Game.Id), error = ex.Message });
        }
    }
}
