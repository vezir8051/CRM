# Rapport CRM Live-Demo: startet die Demo und holt neue Korrekturen alle 15 Sekunden von GitHub.
# Texte ohne Umlaute: Windows PowerShell 5.1 liest sie sonst falsch.
param([int]$Pause = 15, [int]$Runden = 0)
Set-Location $PSScriptRoot
$compose = @('compose', '-f', 'docker-compose.yml', '-f', 'docker-compose.live.yml')
# Aendern sich diese Dateien, muss das Image neu gebaut werden. Alles andere liest der Container direkt.
$neuBauen = 'package\.json|package-lock\.json|Dockerfile|docker-|demo/|vite\.config|tsconfig|api/data'

function Starten {
  & docker @compose up -d --build | Out-Host
  return $LASTEXITCODE -eq 0
}
function Erreichbar {
  try { return (Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 'http://localhost:8080/api/health').StatusCode -eq 200 } catch { return $false }
}

& docker version --format '{{.Server.Version}}' | Out-Null
if ($LASTEXITCODE -ne 0) { Write-Host 'Docker Desktop laeuft nicht. Bitte oeffnen, auf "Engine running" warten und nochmals starten.'; exit 1 }

& git pull --ff-only --quiet
if ($LASTEXITCODE -ne 0) { Write-Host 'Hinweis: git pull ging nicht. Es laeuft der Stand auf diesem Computer.' }
Write-Host 'Demo startet (beim ersten Mal einige Minuten) ...'
if (-not (Starten)) { Write-Host 'Start fehlgeschlagen. Bitte die letzten Zeilen an Claude schicken.'; exit 1 }
for ($i = 0; $i -lt 90 -and -not (Erreichbar); $i++) { Start-Sleep 2 }
if (-not (Erreichbar)) { & docker @compose logs --tail 30 app; Write-Host 'Die Demo antwortet nicht. Bitte die Zeilen oben an Claude schicken.'; exit 1 }

& docker @compose logs --no-log-prefix geheimnisse | Select-String 'Passwort' | Select-Object -Last 1 | ForEach-Object { Write-Host $_.Line }
Write-Host 'Bereit: http://localhost:8080  Dieses Fenster offen lassen. Beenden mit Ctrl+C.'
if ($Runden -eq 0) { Start-Process 'http://localhost:8080' }

try {
  for ($n = 1; $Runden -eq 0 -or $n -le $Runden; $n++) {
    Start-Sleep $Pause
    $alt = & git rev-parse HEAD
    & git pull --ff-only --quiet
    if ($LASTEXITCODE -ne 0) { Write-Host "$(Get-Date -Format HH:mm:ss) git pull ging nicht, neuer Versuch folgt."; continue }
    $neu = & git rev-parse HEAD
    if ($alt -eq $neu) { continue }
    $dateien = @(& git diff --name-only $alt $neu)
    if ($dateien -match $neuBauen) {
      Write-Host "$(Get-Date -Format HH:mm:ss) Groessere Aenderung, die Demo wird kurz neu gebaut ..."
      if (-not (Starten)) { Write-Host 'Neubau fehlgeschlagen. Bitte die letzten Zeilen an Claude schicken.'; continue }
      for ($i = 0; $i -lt 60 -and -not (Erreichbar); $i++) { Start-Sleep 2 }
    } else { Start-Sleep 5 }
    Write-Host "$(Get-Date -Format HH:mm:ss) Neu: $(& git log -1 --format=%s). Seite neu laden."
  }
} finally {
  & docker @compose stop
}
