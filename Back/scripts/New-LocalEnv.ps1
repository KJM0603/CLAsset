$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$localEnvPath = Join-Path $repoRoot 'Infra/.env'

if (Test-Path -LiteralPath $localEnvPath) {
    Write-Output 'Infra/.env already exists; left unchanged.'
    exit 0
}

function New-LocalSecret([int] $ByteCount) {
    $bytes = New-Object byte[] $ByteCount
    $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $generator.GetBytes($bytes)
        return [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
    }
    finally {
        $generator.Dispose()
    }
}

$localValues = @(
    'POSTGRES_DB=classet'
    'POSTGRES_USER=postgres'
    ('POSTGRES_PASSWORD=' + (New-LocalSecret 16))
    'APP_DB_USER=classet_app'
    ('APP_DB_PASSWORD=' + (New-LocalSecret 16))
    ('JWT_SECRET=' + (New-LocalSecret 24))
)
[System.IO.File]::WriteAllLines($localEnvPath, $localValues, (New-Object System.Text.UTF8Encoding $false))
Write-Output 'Created Infra/.env with local-only credentials. Values were not printed.'
