@echo off
chcp 65001 >nul
title 艾尔德里奇 · 大纲预览
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 未找到 Node，改为打开离线单文件版...
  start "" "大纲-离线版.html"
  exit /b
)
node "工具\文档预览\server.js" 8765 --open
pause
