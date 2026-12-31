@echo off
chcp 65001 >nul
cd /d "%~dp0.."
where node >nul 2>nul || (echo Node.js bulunamadi. & pause & exit /b 1)
node --no-warnings yerel-demo\demo.mjs %*
pause
