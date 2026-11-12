param([switch]$NoBrowser, [switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (!(Test-Path 'src/AsuVPApp.Server/appsettings.Local.json')) {
    throw 'Создайте src/AsuVPApp.Server/appsettings.Local.json с параметрами Keycloak и HTTPS. См. README.md.'
}
if (!$SkipBuild) {
    Push-Location 'src/AsuVPApp.Client'
    try {
        if (!(Test-Path 'node_modules')) { npm.cmd ci; if ($LASTEXITCODE -ne 0) { throw 'Не удалось установить зависимости React.' } }
        npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw 'Сборка React завершилась ошибкой.' }
    } finally { Pop-Location }
    dotnet build src/AsuVPApp.Server/AsuVPApp.Server.csproj
    if ($LASTEXITCODE -ne 0) { throw 'Сборка сервера завершилась ошибкой.' }
}
$browserJob = $null
if (!$NoBrowser) {
    $browserJob = Start-Job {
        for ($i = 0; $i -lt 60; $i++) {
            try {
                $response = Invoke-WebRequest -UseBasicParsing -Uri https://localhost:8444/health/live -TimeoutSec 2
                if ($response.StatusCode -eq 200) { Start-Process 'https://localhost:8444'; break }
            } catch { Start-Sleep -Milliseconds 500 }
        }
    }
}
try { dotnet run --no-build --project src/AsuVPApp.Server }
finally { if ($browserJob) { Stop-Job $browserJob; Remove-Job $browserJob } }
