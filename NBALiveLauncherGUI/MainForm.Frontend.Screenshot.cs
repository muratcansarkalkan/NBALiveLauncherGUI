using System.Text.Json;
using NBALiveLauncherGUI.Services;

namespace NBALiveLauncherGUI;

public sealed partial class MainForm
{
    private void HandleFrontendScreenshotBrowse(JsonElement root)
    {
        if (!IsSameFrontendGame(root)) return;
        using var dialog = new FolderBrowserDialog
        {
            Description = "Choose a directory for NBA Live screenshots",
            UseDescriptionForTitle = true,
            ShowNewFolderButton = true
        };
        // Start at the current installed setting, or the game's Documents tree.
        string initial = Path.Combine(FrontendGameDocumentsPath, "Screenshots");
        try
        {
            var ini = IniDocument.Load(IniPath);
            string configured = Environment.ExpandEnvironmentVariables(ini.Get("SCREENSHOT", "DIRECTORY") ?? "");
            if (Path.IsPathRooted(configured) && Directory.Exists(configured)) initial = configured;
        }
        catch (Exception e) { Log("Screenshot browse initial path unavailable: " + e.Message); }
        if (Directory.Exists(initial)) dialog.InitialDirectory = initial;
        bool ok = dialog.ShowDialog(this) == DialogResult.OK;
        ReplyGraphicsIni(new { type = "screenshotDirectorySelected", game = HtmlGameId(Game.Id),
            canceled = !ok, directory = ok ? dialog.SelectedPath : "" });
    }
}
