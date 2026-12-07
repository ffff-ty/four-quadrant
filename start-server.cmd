@echo off
chcp 65001 >nul
cd /d "%~dp0"
set PORT=8123

echo ==========================================
echo   四象限 . 本地服务器
echo ==========================================
echo.
echo 电脑本机：  http://127.0.0.1:%PORT%
echo 手机访问：  http://本机IP:%PORT%   （手机和电脑连同一个 Wi-Fi）
echo.
echo 本机 IPv4 地址：
ipconfig | findstr /i "IPv4"
echo.
echo 按 Ctrl+C 可停止。
echo.

where python >nul 2>nul
if %errorlevel%==0 (
  python -m http.server %PORT% --bind 0.0.0.0
  goto :eof
)

where py >nul 2>nul
if %errorlevel%==0 (
  py -m http.server %PORT% --bind 0.0.0.0
  goto :eof
)

echo 没有找到 Python。请先安装 Python，或用其他静态服务器打开本目录。
pause
