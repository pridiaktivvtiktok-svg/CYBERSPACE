@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist ".env" (
  echo Файл .env не найден.
  echo Скопируй .env.example в .env и добавь GEMINI_API_KEY.
  pause
  exit /b 1
)
for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
  if "%%A"=="GEMINI_API_KEY" set "GEMINI_API_KEY=%%B"
  if "%%A"=="PORT" set "PORT=%%B"
)
if "%GEMINI_API_KEY%"=="" echo В .env не указан GEMINI_API_KEY. Сайт откроется, но AI-генерация не заработает.
node server.mjs
pause
