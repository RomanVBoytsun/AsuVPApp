$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot 'src/AsuVPApp.Client')
$inspection = docker inspect keycloak | ConvertFrom-Json
$envs = @{}
foreach ($item in $inspection[0].Config.Env) { $pair = $item -split '=',2; $envs[$pair[0]] = $pair[1] }
$auth = Invoke-RestMethod -Method Post -Uri 'http://localhost:8080/realms/master/protocol/openid-connect/token' -ContentType application/x-www-form-urlencoded -Body @{grant_type='password';client_id='admin-cli';username=$envs['KEYCLOAK_ADMIN'];password=$envs['KEYCLOAK_ADMIN_PASSWORD']}
$headers = @{Authorization=('Bearer '+$auth.access_token)}
$base = 'http://localhost:8080/admin/realms/asuvp'
$username = 'asuvp-check-'+[Guid]::NewGuid().ToString('N').Substring(0,8)
$password = [Guid]::NewGuid().ToString('N')+'aA1!'
$user = @{username=$username;firstName='Проверка';lastName='Интерфейса';email=($username+'@example.invalid');emailVerified=$true;enabled=$true;requiredActions=@();credentials=@(@{type='password';value=$password;temporary=$false})}
Invoke-RestMethod -Method Post -Uri ($base+'/users') -Headers $headers -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes(($user | ConvertTo-Json -Depth 10))) | Out-Null
$created = Invoke-RestMethod -Uri ($base+'/users?username='+$username+'&exact=true') -Headers $headers
$userId = $created[0].id
if (!$userId) { throw 'Test user creation failed' }
try {
    $role = Invoke-RestMethod -Uri ($base+'/roles/asu_telemetry_reader') -Headers $headers
    $roleBody = '['+($role | ConvertTo-Json -Depth 10 -Compress)+']'
    Invoke-RestMethod -Method Post -Uri ($base+'/users/'+$userId+'/role-mappings/realm') -Headers $headers -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($roleBody)) | Out-Null
    $env:ASUVP_TEST_USER = $username
    $env:ASUVP_TEST_PASSWORD = $password
    node e2e.mjs
    $testExit = $LASTEXITCODE
    if ($testExit -eq 0) {
        $writerRole = Invoke-RestMethod -Uri ($base+'/roles/asu_telemetry_writer') -Headers $headers
        $roleBody = '['+($writerRole | ConvertTo-Json -Depth 10 -Compress)+']'
        Invoke-RestMethod -Method Post -Uri ($base+'/users/'+$userId+'/role-mappings/realm') -Headers $headers -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($roleBody)) | Out-Null
        node e2e-writer.mjs
        $testExit = $LASTEXITCODE
    }
} finally {
    Remove-Item Env:\ASUVP_TEST_USER -ErrorAction SilentlyContinue
    Remove-Item Env:\ASUVP_TEST_PASSWORD -ErrorAction SilentlyContinue
    Invoke-RestMethod -Method Delete -Uri ($base+'/users/'+$userId) -Headers $headers | Out-Null
    Write-Output 'Temporary QA user removed.'
    $idPath = Join-Path $PSScriptRoot 'artifacts/qa-reading-id.txt'
    if (Test-Path -LiteralPath $idPath) {
        $recordId = [Guid]::Parse([IO.File]::ReadAllText($idPath).Trim())
        $sql = 'DELETE FROM "Telemetries" WHERE "Id" = '''+$recordId.ToString()+''' AND "MeterId" = ''__asuvp_app_qa__'';'
        $sql | docker exec -i asuvpapi-postgres psql -U postgres -d asuvpapi -v ON_ERROR_STOP=1
        if ($LASTEXITCODE -ne 0) { throw 'QA telemetry cleanup failed' }
        Remove-Item -LiteralPath $idPath
    }
}
exit $testExit