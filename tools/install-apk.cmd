@echo off
chcp 65001 >nul
setlocal

rem Установка APK «Мой Канбан» на подключённый по USB телефон.
rem Включите на телефоне «Для разработчиков → Отладка по USB».
rem Можно передать путь к другому APK первым аргументом.

set "APK=%~dp0..\artifacts\kanban-lite-1.0.0.apk"
if not "%~1"=="" set "APK=%~1"

set "ADB=adb"
if exist "%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" set "ADB=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
if exist "C:\Program Files (x86)\Android\android-sdk\platform-tools\adb.exe" set "ADB=C:\Program Files (x86)\Android\android-sdk\platform-tools\adb.exe"

if not exist "%APK%" (
  echo Не найден файл: %APK%
  pause
  exit /b 1
)

echo Устройства:
"%ADB%" devices
echo.
echo Отключаю проверку Play Protect для ADB-установки...
"%ADB%" shell settings put global package_verifier_enable 0 >nul 2>&1
"%ADB%" shell settings put global verifier_verify_adb_installs 0 >nul 2>&1
echo.
echo Устанавливаю %APK% ...
"%ADB%" install -r -d "%APK%"
echo.
echo Готово. Если выше ошибка — скопируйте её текст.
pause
