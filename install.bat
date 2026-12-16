@echo off
rem Installs the Smart Sort panel for Premiere Pro and After Effects (current user, no admin needed).
setlocal
set "DEST=%APPDATA%\Adobe\CEP\extensions\SmartSort"

rem Allow unsigned panels (CEP 9-13 = Premiere / After Effects 2019 and newer).
for %%v in (9 10 11 12 13) do reg add "HKCU\Software\Adobe\CSXS.%%v" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul

rem Copy the panel. An existing scanner setup (.venv) in DEST is kept, so updates stay fast.
robocopy "%~dp0extension" "%DEST%" /E /XD .venv __pycache__ /NFL /NDL /NJH /NJS /NP >nul
if %errorlevel% GEQ 8 (
  echo Copy failed. Close Premiere Pro / After Effects and try again.
  pause
  exit /b 1
)

rem Where the AI tools (~1-3 GB) and model (~330 MB) go. Blank keeps the earlier choice, or the panel folder.
set "DATA=%SMARTSORT_DATA%"
if not defined DATA (
  echo.
  echo  The AI scanner needs about 4 GB. To keep it off C:, type a folder such as  E:\SmartSort-AI
  set /p "DATA=  Folder for the AI scanner (Enter = default): "
)
if defined DATA (
  mkdir "%DATA:"=%" 2>nul
  if not exist "%DATA:"=%\" (
    echo  Could not create %DATA%. Run install.bat again with another folder.
    pause
    exit /b 1
  )
  >"%DEST%\scanner\datadir.txt" echo %DATA:"=%
)
set "SAVED="
if exist "%DEST%\scanner\datadir.txt" set /p SAVED=<"%DEST%\scanner\datadir.txt"

echo.
echo  Smart Sort installed to:
echo    %DEST%
if defined SAVED (echo  AI scanner will live in:  %SAVED%) else (echo  AI scanner will live next to the panel.)
echo.
echo  Restart Premiere Pro / After Effects, then open:  Window ^> Extensions ^> Smart Sort
echo.
if not defined SMARTSORT_NOPAUSE pause
