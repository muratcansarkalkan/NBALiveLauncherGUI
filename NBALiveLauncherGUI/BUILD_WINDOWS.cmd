@echo off
setlocal
cd /d "%~dp0"
where dotnet >nul 2>nul
if errorlevel 1 (
  echo ERROR: .NET 8 SDK not found. Install the .NET 8 SDK or Visual Studio 2022.
  exit /b 1
)
dotnet restore NBALiveLauncherGUI.csproj || exit /b 1
dotnet publish NBALiveLauncherGUI.csproj -c Release -r win-x64 --self-contained false -o publish || exit /b 1
echo.
echo Build finished. Run publish\NBALiveLauncherGUI.exe
endlocal
