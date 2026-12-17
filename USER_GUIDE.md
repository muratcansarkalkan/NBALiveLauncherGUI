# NBA Live Launcher GUI — User Guide

## What you need

- Windows x64, an installed copy of NBA Live 2005, 06, 07 or 08, and the compatible NBA Live Launcher ASI installed for the game features you want to use. The GUI does not supply the game.
- The complete published application folder, including its `Frontend` and `ReferenceMainIni` folders and accompanying DLL and runtime files. Do not move the EXE by itself.
- The .NET 8 Windows Desktop Runtime (x64) and Microsoft Edge WebView2 Runtime for the provided framework-dependent build.
- Permission to write to the launcher folder, the game folder and the game's Documents folders. Back up your game configuration and saves before making changes.

## Get started

1. Extract the complete release to a writable folder and run `NBALiveLauncherGUI.exe`.
2. Select your NBA Live edition. In the native launcher controls, choose that edition and use **Browse...** to select the folder containing its game executable. Repeat for each installed edition you want to use.
3. Select **Launch Game Normally** to open the game's normal menus with saved settings. Alternatively choose **Play Now** to set up a matchup in the GUI.

The UI may still display prototype wording about executable detection or launching; the current host contains launch and configuration functionality. If a feature cannot find the installation, check the selected edition and game folder. Creation Studio is not available.

## Set up a Play Now game

1. Choose **Play Now**, then select the away and home teams and jerseys. Available teams, logos and jerseys depend on the selected game's databases and assets.
2. Set quarter length, skill, atmosphere, gameplay style and venue. Choose an arena override only if desired. If available, select a presentation package and configure its transitions. A playoff atmosphere offers series setup.
3. Drag a keyboard or controller icon to a side, or focus it and use the left/right arrows. Click an icon to choose its configuration; use **Refresh devices** if necessary.
4. Select **Advance**. On Starting Lineups, click a player to substitute where available. Select **Start Game** to apply the setup and launch.

**Launch Game Normally** disables automatic Play Now startup and opens the native game menus instead. Results depend on the compatible native launcher and game installation.

## Load a saved roster

Close NBA Live first. On Play Now, choose **Load saved roster…**, select a roster from the selected edition's Documents saves and choose **Load roster**. Season, Playoffs and Dynasty saves may be listed but cannot be imported as rosters. Matching DBF files in `database\currentdb` and `database\workingdb` are replaced; backups are created in `database\roster-import-backups` under the game's Documents folder. Keep your own backup as well.

## Change settings

Choose **Settings** from the main menu. The categories include In-Game, Display, Gameplay, Camera, Rules and Preferences. Changes are staged until saved.

- **Save All** saves changed settings across applicable configuration files; **Save Specific** chooses `settings.dat` or `main.ini`.
- **Open .dat** opens a compatible settings file for the selected edition. **Save As…** saves it to a chosen location. **Reset** reloads settings; check the status before leaving to avoid losing unsaved edits.
- The launcher searches for the game's active `settings.dat` in its Documents settings folder and other known locations. If none is found it loads a bundled reference, which is not necessarily EA's defaults; use **Save As…** to choose a destination. Make sure the game will actually use the location you choose.
- Developer Mode exposes advanced raw settings and diagnostics. Change these only if you understand their effect. Some displayed INI values are read-only.

## Controllers

On the Play Now screen, click a device icon to choose a configuration location and control profile, native joystick slot and player lock. **Edit profile bindings** lets you capture a key or physical DirectInput button, or choose inputs manually. Escape cancels capture. **Save As** creates another profile; **Overwrite + backup** creates a `.bak` backup. Apply the configuration and verify the result in the game's own Controller Configuration menu, especially joystick slots, axes and button numbering.

## Profiles and backups

The native profile tools manage profiles stored beside the launcher in `profiles\<game>\<profile>`. Profile content can contain `assets` and/or `nba`. Before overwriting files during activation, the launcher keeps internal backups in `.launcher_state`. When switching or deactivating a profile, files modified after deployment are preserved rather than silently removed. Keep independent backups and inspect the activity log if restoration or deployment reports a problem.

`launcher_gui.json` stores launcher configuration beside the EXE. The game's `main.ini`, Documents settings and databases, and controller profiles are separate. Preserve these when moving or updating your setup; do not overwrite personal settings with a release's developer configuration.

## Troubleshooting

- **The GUI will not open or the interface is blank:** confirm the complete release was extracted and the x64 .NET 8 Windows Desktop Runtime and WebView2 Runtime are installed. Check folder permissions.
- **The game will not launch:** select the correct edition and installation folder, confirm the game executable works independently, and check the compatible native launcher installation and activity log.
- **Teams, logos, jerseys or players are missing:** check the selected edition, game directory, active roster and required game assets. Some previews may fall back to text if assets cannot be rendered; inspect the activity log for details.
- **Settings do not appear in game:** confirm the correct edition and settings file, save your changes, and check that the game reads that file. A bundled reference is not automatically the active game file.
- **Controller does not work as expected:** reconnect it, select **Refresh devices**, check its profile and native slot, and verify the in-game controller configuration.
- **Roster import fails:** close the game, choose a roster save rather than a season-type save, and check write permissions and the activity log.
