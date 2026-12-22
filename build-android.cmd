@echo off
setlocal
cd /d "%~dp0"
if not defined JAVA_HOME if exist "%ProgramFiles%\Android\Android Studio\jbr\bin\java.exe" set "JAVA_HOME=%ProgramFiles%\Android\Android Studio\jbr"
if not defined ANDROID_HOME if exist "%LOCALAPPDATA%\Android\Sdk" set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
call "%~dp0android\gradlew.bat" -p "%~dp0android" assembleDebug
if errorlevel 1 (
  echo Build failed. Check the output above.
  pause
  exit /b 1
)
if not exist "%~dp0exports" mkdir "%~dp0exports"
copy /y "%~dp0android\app\build\outputs\apk\debug\app-debug.apk" "%~dp0exports\Kalima-android.apk" >nul
echo APK ready: %~dp0exports\Kalima-android.apk
pause
