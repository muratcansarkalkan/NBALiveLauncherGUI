# NBA Live Launcher GUI

A standalone Windows launcher and configuration manager for **NBA Live
2005, NBA Live 06, NBA Live 07, and NBA Live 08**.

NBA Live Launcher GUI provides a single interface for configuring
`main.ini`, selecting startup teams by name, managing mod profiles,
changing debug options, and launching the selected game.

The GUI is separate from the game process. It does not inject into the
game and does not need to remain open while playing.

## Requirements

-   Windows
-   .NET 8 Desktop Runtime
-   NBA Live 2005, 06, 07, and/or 08
-   NBA Live Launcher installed in the game directory for the runtime
    features controlled by `main.ini`

The GUI itself has no external NuGet dependencies.

## Getting Started

1.  Start **NBA Live Launcher GUI**.
2.  Select your game from the **Game** dropdown.
3.  Click **Browse...** and select that game's installation directory.
4.  Configure the options you want under **Game Settings** and
    **Debug**.
5.  Optionally create or import a mod profile under **Profiles**.
6.  Click **Launch Game**.

The GUI remembers a separate game directory and state for each supported
NBA Live version.

## Game Settings

The **Game Settings** tab edits the `main.ini` located in the selected
game's directory.

The GUI changes the settings it manages while preserving unrelated
sections, unknown keys, and comments already present in the file.

Available settings include display/window options, resolution,
anti-aliasing, boot/intro options, custom overlays, startup teams,
screenshot settings, and game-specific options such as NBA Live 2005
lighting controls.

Click **Save main.ini** after making changes.

## Startup Teams

Startup teams can be selected by team name instead of manually entering
a numeric team ID.

The launcher searches for `teams.dbf` in the following order:

1.  `Documents\NBA LIVE <version>\database\currentdb\teams.dbf`
2.  `Documents\NBA LIVE <version>\database\originaldb\teams.dbf`
3.  `<Game Directory>\database\Origdb\teams.dbf`

The first valid database found is used.

The launcher reads:

-   `TEAMNUM`
-   `TEAMNAME`
-   `CITYNAME`

The dropdown displays a readable team name while the actual value
written to `main.ini` is `TEAMNUM`.

For example:

``` text
Boston Celtics   -> TEAMNUM 1
Detroit Pistons  -> TEAMNUM 7
```

The EA database names for the two Los Angeles teams are normalized in
the GUI:

``` text
LA Lakers + Lakers       -> Los Angeles Lakers
LA Clippers + Clippers   -> Los Angeles Clippers
```

### Game Default

Select **Game Default** if you do not want the launcher to override that
startup team.

This writes:

``` ini
HOME_TEAMNUM=-1
```

or:

``` ini
AWAY_TEAMNUM=-1
```

The native launcher then leaves the game's normal default team
unchanged.

Use **Refresh Teams** after changing or installing a roster while the
GUI is open.

The path of the database currently being used is displayed beside the
team controls.

# Profiles

Profiles are designed for quickly switching between different NBA Live
mod setups without repeatedly copying files into and out of the game
directory by hand.

Each game has its own independent profile collection.

For example:

``` text
profiles\
├── 2005\
│   ├── Current\
│   ├── 1995-96\
│   └── 2002-03\
├── 06\
├── 07\
└── 08\
```

A profile is simply a folder containing files that should be deployed
into the selected NBA Live installation.

## Profile Folder Structure

The two supported top-level profile folders are:

``` text
assets\
nba\
```

A profile may contain either one or both.

Example:

``` text
profiles\
└── 2005\
    └── 2002-03\
        ├── assets\
        │   ├── overlays\
        │   ├── stadia\
        │   └── ...
        └── nba\
            ├── stadia\
            ├── sgsm\
            └── ...
```

The folder structure below `assets` and `nba` is preserved when files
are deployed.

For example:

``` text
Profile:
profiles\2005\2002-03\nba\sgsm\example.fsh

Deploys to:
<Game Directory>\nba\sgsm\example.fsh
```

and:

``` text
Profile:
profiles\2005\2002-03\assets\overlays\2002.json

Deploys to:
<Game Directory>\assets\overlays\2002.json
```

Other top-level folders are not deployed.

## Creating a Profile

Click **New...**, enter a profile name, and the launcher creates an
empty profile for the currently selected game.

Select the profile and click **Open Folder** to open it in Windows
Explorer.

Place your `assets` and/or `nba` folders inside the profile.

You can then activate it from the GUI.

## Importing an Existing Mod Folder

Click **Import Folder...** and select a folder containing the mod files.

The selected folder is copied into the launcher's profile storage. You
will be asked for a profile name.

For best results, the imported folder should have this form:

``` text
My Mod\
├── assets\
└── nba\
```

Only content under `assets` and `nba` is deployed when the profile is
activated.

Importing a profile does **not** immediately modify the game directory.
Deployment occurs when you click **Activate**.

## Activating a Profile

Select a profile and click **Activate**.

The launcher copies that profile's `assets` and `nba` files into the
configured game directory.

If a destination file already exists, the launcher saves a private
backup of the original before replacing it.

The launcher also records the SHA-256 hash of every file it deploys.
This allows it to distinguish the file it originally installed from a
file that was changed afterward.

The currently active profile is shown beside **Active profile**.

## Switching Profiles

You can switch directly from one profile to another.

For example, if `2002-03` is active and you activate `1995-96`, the
launcher:

1.  Processes the files belonging to `2002-03`.
2.  Restores backed-up original files where appropriate.
3.  Removes unchanged files that were added only by `2002-03`.
4.  Preserves deployed files that have been manually modified since
    activation.
5.  Deploys the files from `1995-96`.
6.  Creates new backups where the new profile replaces existing files.

You do **not** need to click **Deactivate** before activating another
profile.

## Deactivating a Profile

Click **Deactivate** to remove the currently managed profile deployment.

For each tracked file, the launcher attempts to return the game
directory to its state before that profile was activated:

-   If the profile replaced an existing file, the original backup is
    restored.
-   If the profile introduced a new file, that file is removed.
-   If the deployed file has been modified since activation, it is
    preserved instead of being silently deleted.

Afterward, the active profile becomes **None**.

## Protection for Manually Modified Files

The profile system deliberately avoids blindly deleting files.

When a profile is activated, the launcher records a SHA-256 hash of the
deployed copy.

When the profile is later switched or deactivated, the launcher compares
the current file against that hash.

If the file is unchanged, normal restoration/removal can proceed.

If the file has changed, the launcher treats it as an external/manual
modification and preserves it.

The **Activity Log** reports this as:

``` text
Preserved modified file: <path>
```

This protects work performed after profile activation from being
silently discarded.

Because that modified file is preserved, it can prevent the previous
original backup from being automatically restored at that path. Review
the Activity Log when you have manually edited files inside an active
deployment.

## Profile Backups and State

The launcher keeps its deployment bookkeeping under:

``` text
.launcher_state\
```

This contains per-game deployment state and backups used by the profile
restoration system.

Portable GUI configuration is stored in:

``` text
launcher_gui.json
```

These files are part of the launcher's management system. Do not
manually delete `.launcher_state` while a profile is active if you
expect the launcher to restore overwritten files later.

## Rename and Delete

Profiles can be renamed or deleted from the **Profiles** tab.

An active profile cannot be renamed or deleted. Deactivate it first.

Deleting a profile deletes the stored profile folder. It is not a
substitute for deactivation, which is why the GUI requires an active
profile to be deactivated first.

## Open Folder

**Open Folder** opens the selected profile in Windows Explorer.

If no profile is selected, it opens the profile directory for the
currently selected game.

This is useful for manually adding or updating files inside a profile.

If you edit a profile that is already active, activate that profile
again to deploy the updated contents to the game directory.

## Refresh

Click **Refresh** after adding, removing, or renaming profile folders
outside the GUI.

This reloads the profile list and current active-profile state.

## Important Profile Notes

Profiles manage files under `assets` and `nba`. They are not snapshots
of the entire NBA Live installation.

Keep each game's files in that game's profile collection. A profile
created under NBA Live 2005 is not automatically shared with NBA Live
06, 07, or 08.

Profile activation operates on the configured game directory, so verify
that the correct game and directory are selected before activating a
profile.

For important installations or heavily modified game folders,
maintaining an independent backup is still recommended. The launcher's
backups are intended for reversible profile deployment, not as a
general-purpose backup of the entire game.

# Debug Settings

The **Debug** tab controls the debug features exposed by the installed
NBA Live Launcher.

Depending on the selected game, these include:

-   Debug console
-   File logging
-   Failed-file logging
-   File caller information
-   Asset-file logging
-   Animation-bank pair logging
-   Crash diagnostics
-   NBA Live 07 cleanup fix

NBA Live 07 and NBA Live 08 intentionally do not use the low-level Win32
file hooks even if `FILES` is present in `main.ini`. Their higher-level
asset tracking remains available.

NBA Live 07 additionally exposes `LIVE07_CLEANUP_FIX`.

Click **Save Debug Settings** after changing these options.

# Screenshots

The GUI exposes the launcher's screenshot format and
screenshot-directory settings.

Choose the desired format and optionally browse to a custom output
directory, then save `main.ini`.

# Launching the Game

After configuring the selected game, click **Launch Game**.

The GUI saves the managed game settings and starts the normal game
executable from the configured game directory.

Supported executable names are:

``` text
NBA Live 2005: nba2005.exe / nbalive2005.exe
NBA Live 06:   nbalive06.exe
NBA Live 07:   nbalive07.exe
NBA Live 08:   nbalive08.exe
```

If the executable cannot be found, verify the configured game directory.

# Activity Log

The **Activity Log** records actions performed by the GUI, including:

-   profile files deployed
-   original files restored
-   profile-owned files removed
-   manually modified files preserved
-   `main.ini` saves
-   debug-setting saves
-   game launches
-   errors

Check this tab if a profile does not appear to have deployed or restored
as expected.

# Building from Source

Open:

``` text
NBALiveLauncherGUI.sln
```

in Visual Studio 2022 with the **.NET desktop development** workload
installed.

Select the desired configuration, such as **Release**, and build the
solution.

The project targets .NET 8 WinForms and does not require external NuGet
packages.

# Portable Files

The launcher is designed to keep its own configuration and profile data
beside the application:

``` text
NBA Live Launcher GUI\
├── launcher_gui.json
├── profiles\
│   ├── 2005\
│   ├── 06\
│   ├── 07\
│   └── 08\
└── .launcher_state\
```

The actual NBA Live installations remain separate and are selected
through the GUI.

# Summary

NBA Live Launcher GUI provides one front end for all four supported PC
games while keeping each game's configuration and profiles independent.

For everyday use:

1.  Select the game.
2.  Confirm its game directory.
3.  Choose your settings and startup teams.
4.  Select and activate the desired profile.
5.  Launch the game.

When changing mod setups, activate another profile directly. When
returning to the unmanaged game installation, use **Deactivate**.
