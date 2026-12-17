NBA Live Launcher GUI — consolidated source package (2026-11-21)

Includes the controller editor/capture, legacy-panel removal, startup fix, roster imports (2005/06/07/08), Season save classification, medium team logos, logo bridge diagnostics and cache fix, Starting Lineups player portraits, and the portrait-hidden CSS fix.

BUILD
1. Extract this ZIP to a new folder.
2. Run BUILD_WINDOWS.cmd on Windows with the required .NET SDK installed.
3. Run publish\NBALiveLauncherGUI.exe (see BUILD_WINDOWS.cmd for its exact output path).
4. Ensure publish\Frontend contains the updated assets; they are served from beside the EXE.

Note: this archive contains SOURCE CODE, not a compiled Windows executable.
No Windows build was performed here. JS syntax and archive integrity were validated; actual portrait packages need Windows testing.

Merged carefully: preserved latest logo diagnostics/DOM repair/cache updates while adding portrait request code.
