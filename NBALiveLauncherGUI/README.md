# NBA Live Launcher GUI

A Windows launcher and configuration interface for NBA Live 2005, 06, 07 and 08. It combines a game-style WebView2 interface with native configuration and profile tools. The GUI works alongside an existing game installation and the compatible NBA Live Launcher ASI; it does not include the games or replace the native launcher.

For installation, match setup, settings, controllers and troubleshooting, see [USER_GUIDE.md](USER_GUIDE.md). Distribute that guide with the complete published application folder.

## Features

- Select an edition, configure its installation directory, and launch normally or set up a Play Now match.
- Choose teams, jerseys, venue, game options, playoff presentation and controller assignments; review and adjust starting lineups.
- Load a saved roster into the game's active databases, with backups.
- Edit game settings in `settings.dat`, selected graphics options in `main.ini`, and controller profiles. Availability and settings vary by edition and installed assets.
- Native tools include game configuration, mod profiles, practice and diagnostic controls; see the application for edition-specific availability.

Some interface text is left over from an earlier prototype. Actual functionality depends on the installed game, compatible native launcher and assets. Creation Studio is unavailable.

## Running a published build

The supplied `BUILD_WINDOWS.cmd` publishes a framework-dependent Windows x64 build. Install the .NET 8 Windows Desktop Runtime (x64) and Microsoft Edge WebView2 Runtime, then run `NBALiveLauncherGUI.exe` from the complete publish folder. A separately installed compatible NBA Live game and native launcher are required for game integration. Keep the folder writable for portable configuration and profile state. See the user guide for setup and backups.

## Building

Install the .NET 8 SDK and a Windows desktop development environment. From `NBALiveLauncherGUI/` run:

```powershell
dotnet restore NBALiveLauncherGUI.csproj
dotnet publish NBALiveLauncherGUI.csproj -c Release -r win-x64 --self-contained false -o publish
```

Alternatively run `BUILD_WINDOWS.cmd`. The project targets `net8.0-windows`, uses Windows Forms and references the `Microsoft.Web.WebView2` NuGet package. Include `Frontend`, `ReferenceMainIni`, the runtime configuration and published dependencies in a release; the executable alone is insufficient. A clean publish directory is recommended for packaging. Do not distribute local `launcher_gui.json`, profile state or the generated `*.exe.WebView2` browser data from a developer's existing directory.

## Project layout

- `NBALiveLauncherGUI/Frontend/` — HTML, CSS and JavaScript UI and previews.
- `MainForm*.cs` — Windows Forms host, frontend bridge and feature implementations.
- `Services/` and `Models/` — configuration, databases, profiles and asset services.
- `Resources/` — embedded per-edition settings schemas and reference data.
- `ReferenceMainIni/` — reference INI files used when an installed file is unavailable.
- `publish/` — generated output, not the source of truth.

## Data and integration

The GUI stores `launcher_gui.json` and profile data next to the executable. Game-specific changes can affect the game's `main.ini`, Documents settings and databases, controller configurations and deployed profile files. Profile deployment tracks overwritten files and preserves deployed files modified after activation. Keep independent backups, particularly before roster imports or mod deployment. The GUI starts the normal game process; native launcher features require the compatible ASI installation.
