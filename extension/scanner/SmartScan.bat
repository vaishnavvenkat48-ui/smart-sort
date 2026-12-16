@echo off
rem SmartScan: drag a footage folder onto this file, or double-click it.
rem The Smart Sort panel runs it as:  SmartScan.bat --list <file with one media path per line>
setlocal
set "HERE=%~dp0"
rem The AI tools (~1-3 GB) and model (~330 MB) live in DATA: this folder, or the one install.bat saved in datadir.txt.
set "DATA=%HERE%."
if exist "%HERE%datadir.txt" set /p DATA=<"%HERE%datadir.txt"
set "VENV=%DATA%\.venv"
set "PY=%VENV%\Scripts\python.exe"
set "HF_HOME=%DATA%\models"
set ERR=0

where ffmpeg >nul 2>&1 || (echo ffmpeg was not found. Install it with:  winget install Gyan.FFmpeg  then restart the app. & goto fail)
rem "ready" is written only after a full install, so a half-finished setup is retried
if exist "%VENV%\ready" goto run

echo First run: setting up SmartScan in %DATA% (one-time download, a few minutes)...
if not exist "%DATA%\tmp" mkdir "%DATA%\tmp" || goto fail
rem keep pip's downloads and unpacking off C: (the GPU build is ~3 GB)
set "TEMP=%DATA%\tmp"
set "TMP=%DATA%\tmp"
set PIP_NO_CACHE_DIR=1
python -m venv "%VENV%" || (echo Python was not found. Install it from python.org and tick "Add python.exe to PATH". & goto fail)
nvidia-smi >nul 2>&1 && (
  echo NVIDIA GPU found: installing GPU PyTorch for faster scans...
  "%PY%" -m pip install torch --index-url https://download.pytorch.org/whl/cu130 || goto fail
)
"%PY%" -m pip install -r "%HERE%requirements.txt" || goto fail
echo ok> "%VENV%\ready"
rmdir /s /q "%DATA%\tmp" 2>nul

:run
if not "%~1"=="" goto args
set /p "DIR=Drag your footage folder into this window, then press Enter: "
"%PY%" "%HERE%smartscan.py" "%DIR:"=%"
if errorlevel 1 goto fail
goto end
:args
"%PY%" "%HERE%smartscan.py" %*
if errorlevel 1 goto fail
goto end

:fail
set ERR=1
:end
if not defined SMARTSORT_NOPAUSE pause
exit /b %ERR%
