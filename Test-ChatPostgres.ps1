param([string]$KeycloakUrl = 'https://localhost:8445')
$ErrorActionPreference='Stop'
$inspection=docker inspect keycloak|ConvertFrom-Json;$envs=@{}
foreach($value in $inspection[0].Config.Env){$p=$value -split '=',2;$envs[$p[0]]=$p[1]}
function AdminHeaders {
    $auth=Invoke-RestMethod -Method Post "$keycloakUrl/realms/master/protocol/openid-connect/token" -ContentType application/x-www-form-urlencoded -Body @{grant_type='password';client_id='admin-cli';username=$envs.KEYCLOAK_ADMIN;password=$envs.KEYCLOAK_ADMIN_PASSWORD}
    return @{Authorization='Bearer '+$auth.access_token}
}
$base="$keycloakUrl/admin/realms/asuvp";$headers=AdminHeaders
$username='chatpg-check-'+[Guid]::NewGuid().ToString('N').Substring(0,10)
$password=[Guid]::NewGuid().ToString('N')+'aA1!'
$user=@{username=$username;firstName='Chat';lastName='MigrationTest';email=($username+'@example.invalid');emailVerified=$true;enabled=$true;requiredActions=@();credentials=@(@{type='password';value=$password;temporary=$false})}
$id=$null;$testExit=1
try {
    Invoke-RestMethod -Method Post ($base+'/users') -Headers $headers -ContentType application/json -Body ($user|ConvertTo-Json -Depth 10)|Out-Null
    $created=Invoke-RestMethod ($base+'/users?username='+$username+'&exact=true') -Headers $headers
    $id=$created[0].id;if(!$id){throw 'Temporary test user not found'}
    $role=Invoke-RestMethod ($base+'/roles/asu_telemetry_reader') -Headers $headers
    Invoke-RestMethod -Method Post ($base+'/users/'+$id+'/role-mappings/realm') -Headers $headers -ContentType application/json -Body ('['+($role|ConvertTo-Json -Depth 10 -Compress)+']')|Out-Null
    $env:ASUVP_TEST_USER=$username;$env:ASUVP_TEST_PASSWORD=$password
    Push-Location (Join-Path $PSScriptRoot 'src/AsuVPApp.Client')
    try {node e2e-chat-postgres.mjs;$testExit=$LASTEXITCODE} finally {Pop-Location}
} finally {
    Remove-Item Env:\ASUVP_TEST_USER,Env:\ASUVP_TEST_PASSWORD -ErrorAction SilentlyContinue
    if($id){
        $headers=AdminHeaders
        Invoke-RestMethod -Method Delete ($base+'/users/'+$id) -Headers $headers|Out-Null
        dotnet run --configuration Release --project (Join-Path $PSScriptRoot 'tests/AsuVPApp.QaCleanup/AsuVPApp.QaCleanup.csproj') -- 'C:\inetpub\AsuVPApp\appsettings.Local.json' $id
        if($LASTEXITCODE -ne 0){throw 'Temporary PostgreSQL portal data cleanup failed'}
    }
    Write-Output 'Temporary chat migration test user removed.'
}
exit $testExit
