namespace NBALiveLauncherGUI;

internal static class Program
{
    [STAThread]
    static void Main()
    {
        ApplicationConfiguration.Initialize();
        try
        {
            Application.Run(new MainForm());
        }
        catch (Exception ex)
        {
            // Report constructor/startup errors even when the Activity Log UI
            // never opens. Keep diagnostics outside the game installation.
            string reportPath = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "NBALiveLauncherGUI", "startup-error.log");
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(reportPath)!);
                File.AppendAllText(reportPath,
                    $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}]\r\n{ex}\r\n\r\n");
            }
            catch { reportPath = "(could not write log file)"; }
            MessageBox.Show(
                $"NBA Live Launcher failed to start.\n\n{ex.Message}\n\nDetails: {reportPath}",
                "NBA Live Launcher — Startup Error",
                MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
