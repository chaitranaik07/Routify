@echo off
cd /d "%~dp0"
echo Starting Sanctuary Personal Routine & Private Diary...
start "Sanctuary Server" cmd /k "cd /d "%~dp0" && node node_modules\tsx\dist\cli.mjs src\server\index.ts"
powershell -NoProfile -Command "for ($i=0; $i -lt 30; $i++) { try { Invoke-RestMethod http://localhost:3001/api/health -TimeoutSec 1 | Out-Null; break } catch { Start-Sleep -Milliseconds 300 } }"
start http://localhost:3001
