@echo off
chcp 65001 >nul
setlocal

rem Диагностика установки APK на подключённом по USB телефоне.
rem Включите «Для разработчиков → Отладка по USB» и разрешите доступ.

set "ADB=adb"
if exist "%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" set "ADB=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
if exist "C:\Program Files (x86)\Android\android-sdk\platform-tools\adb.exe" set "ADB=C:\Program Files (x86)\Android\android-sdk\platform-tools\adb.exe"

echo === Устройства ===
"%ADB%" devices -l
echo.
echo === Android ===
"%ADB%" shell getprop ro.build.version.release
"%ADB%" shell getprop ro.build.version.sdk
"%ADB%" shell getprop ro.product.model
echo.
echo === Свободное место /data ===
"%ADB%" shell df -h /data
echo.
echo === Остатки «Мой Канбан» ===
"%ADB%" shell pm list packages | findstr /i "kanban layero"
echo.
echo === Play Protect / верификатор ===
"%ADB%" shell settings get global package_verifier_enable
"%ADB%" shell settings get global verifier_verify_adb_installs
echo.
echo === Пробная установка lite-APK ===
"%ADB%" install -r -d "%~dp0..\artifacts\kanban-lite-1.0.0.apk"
echo.
echo Скопируйте весь вывод выше — по нему видна причина.
pause
