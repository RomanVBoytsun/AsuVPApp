param([string]$ApiSettingsDirectory='C:\inetpub\AsuVPApi')
$ErrorActionPreference='Stop'
$workspace=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$toolProject=Join-Path $workspace 'integration-tests\ChatMigration\ChatMigration.csproj'
$tool=Join-Path $workspace 'integration-tests\ChatMigration\bin\Release\net10.0\ChatMigration.dll'
dotnet build $toolProject -c Release --nologo
if($LASTEXITCODE -ne 0){throw 'Migration test helper build failed'}
$state=Join-Path 'C:\inetpub\history' ('AsuVP-chat-tests-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $state|Out-Null
icacls.exe $state /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F'|Out-Null
if($LASTEXITCODE -ne 0){throw 'Test settings ACL failed'}
$settings=Join-Path $state 'settings.json';$testExit=1
try {
    dotnet $tool prepare-tests $ApiSettingsDirectory $settings
    if($LASTEXITCODE -ne 0){throw 'Isolated PostgreSQL test database preparation failed'}
    $env:ASUVP_CHAT_TEST_CONNECTION=([IO.File]::ReadAllText($settings)|ConvertFrom-Json).ConnectionString
    dotnet test (Join-Path $PSScriptRoot 'AsuVPApp.slnx') -c Release --nologo
    $testExit=$LASTEXITCODE
} finally {
    Remove-Item Env:\ASUVP_CHAT_TEST_CONNECTION -ErrorAction SilentlyContinue
    if(Test-Path -LiteralPath $settings){dotnet $tool cleanup-tests $settings;if($LASTEXITCODE -ne 0){throw 'Temporary PostgreSQL test database cleanup failed'}}
    if(@(Get-ChildItem -LiteralPath $state -Force).Count -eq 0){Remove-Item -LiteralPath $state}
}
if($testExit -ne 0){throw 'Server tests failed'}
