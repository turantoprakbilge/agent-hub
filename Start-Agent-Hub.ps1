$ErrorActionPreference = 'Stop'
$AgentRoot = $PSScriptRoot
$AgentOrigin = 'http://127.0.0.1:9178/'
$AgentNode = Join-Path $AgentRoot 'runtime\node-v24.22.1-win-x64\node.exe'
$AgentLogs = Join-Path $AgentRoot 'runtime\logs'

function Test-AgentHub {
    try {
        $health = Invoke-RestMethod -Uri "${AgentOrigin}health" -TimeoutSec 2
        return $health.name -eq 'agent-hub' -and $health.version -ge 2
    } catch { return $false }
}

if (-not (Test-AgentHub)) {
    # Stop any stale Agent Hub process if an older version is bound to 9178
    $stale = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*AgentHub*server.mjs*' })
    foreach ($proc in $stale) { Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue }
    New-Item -ItemType Directory -Force -Path $AgentLogs | Out-Null
    Start-Process -FilePath $AgentNode -ArgumentList ('"{0}"' -f (Join-Path $AgentRoot 'server.mjs')) -WorkingDirectory $AgentRoot -RedirectStandardOutput (Join-Path $AgentLogs 'hub.log') -RedirectStandardError (Join-Path $AgentLogs 'hub-error.log') -WindowStyle Hidden
    for ($attempt = 0; $attempt -lt 24; $attempt++) {
        if (Test-AgentHub) { break }
        Start-Sleep -Milliseconds 250
    }
}

if (-not (Test-AgentHub)) { throw 'Agent Hub could not start. See runtime\logs\hub-error.log.' }

$AgentBrowser = @(
    (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
    (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'),
    (Join-Path $env:LOCALAPPDATA 'BraveSoftware\Brave-Browser\Application\brave.exe'),
    (Join-Path $env:ProgramFiles 'BraveSoftware\Brave-Browser\Application\brave.exe'),
    (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
    (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')
) | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1

if ($AgentBrowser) {
    Start-Process -FilePath $AgentBrowser -ArgumentList "--app=$AgentOrigin" -WindowStyle Normal
} else {
    Start-Process $AgentOrigin
}
