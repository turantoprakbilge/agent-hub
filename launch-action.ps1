param([Parameter(Mandatory)][string]$Action)
$ErrorActionPreference = 'Stop'

$AgentRoot = $PSScriptRoot
$AgentRuntime = Join-Path $AgentRoot 'runtime'
$AgentNode = Join-Path $AgentRuntime 'node-v24.22.1-win-x64\node.exe'
$AgentOpenClaw = Join-Path $AgentRuntime 'openclaw\node_modules\openclaw\openclaw.mjs'
$AgentNanobot = Join-Path $AgentRuntime 'bin\nanobot.exe'
$AgentHermes = Join-Path $env:LOCALAPPDATA 'hermes\bin\hermes.exe'
$AgentCodex = Join-Path $env:LOCALAPPDATA 'Programs\OpenAI\Codex\bin\codex.exe'
$AgentAgy = Join-Path $env:LOCALAPPDATA 'agy\bin\agy.exe'
$AgentAion = Join-Path $env:LOCALAPPDATA 'Programs\AionUi\AionUi.exe'

function Open-LoginWindow([string]$LoginAction) {
    Start-Process -FilePath 'cmd.exe' -ArgumentList @('/c', 'start', '""', 'powershell.exe', '-NoProfile', '-NoExit', '-File', ('"{0}"' -f $PSCommandPath), $LoginAction) -WorkingDirectory $AgentRoot
}

function Start-BackgroundAction([string]$BackgroundAction) {
    Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile', '-NonInteractive', '-File', ('"{0}"' -f $PSCommandPath), $BackgroundAction) -WorkingDirectory $AgentRoot -WindowStyle Hidden
}

switch ($Action) {
    'aionui' { Start-Process -FilePath $AgentAion -WindowStyle Normal }
    'hermes' { Start-BackgroundAction 'run-hermes' }
    'run-hermes' { & $AgentHermes webapp }
    'nanobot' { Start-BackgroundAction 'run-nanobot' }
    'run-nanobot' { & $AgentNanobot webui --port 18790 --gateway-port 18791 --yes --detach }
    'openclaw' { Start-BackgroundAction 'run-openclaw' }
    'run-openclaw' { & $AgentNode $AgentOpenClaw dashboard --yes }
    'spacebot' {
        Start-BackgroundAction 'open-spacebot'
    }
    'open-spacebot' {
        $uri = 'http://127.0.0.1:19898/'
        try { Invoke-WebRequest -UseBasicParsing -Uri $uri -TimeoutSec 1 | Out-Null }
        catch { Start-BackgroundAction 'run-spacebot' }
        for ($attempt = 0; $attempt -lt 20; $attempt++) {
            try {
                Invoke-WebRequest -UseBasicParsing -Uri $uri -TimeoutSec 1 | Out-Null
                Start-Process $uri
                break
            } catch { Start-Sleep -Milliseconds 500 }
        }
    }
    'run-spacebot' { 'exec "$HOME/.local/bin/spacebot" start' | wsl.exe --distribution Ubuntu --exec sh -s }
    'spacebot-setup' { Open-LoginWindow 'login-spacebot-setup' }
    'login-spacebot-setup' { & (Join-Path $AgentRoot 'setup-spacebot.ps1') }
    'codex-login' { Open-LoginWindow 'login-codex' }
    'login-codex' {
        $Host.UI.RawUI.WindowTitle = 'Agent Hub - ChatGPT Codex'
        Write-Host 'ChatGPT / Codex OAuth girisi baslatiliyor...' -ForegroundColor Cyan
        & $AgentCodex login
        Write-Host "`nDurum kontrol ediliyor..." -ForegroundColor DarkGray
        & $AgentCodex login status
    }
    'agy-login' { Open-LoginWindow 'login-agy' }
    'login-agy' {
        $Host.UI.RawUI.WindowTitle = 'Agent Hub - Google Antigravity'
        Write-Host 'Google Antigravity CLI baslatiliyor.' -ForegroundColor Cyan
        Write-Host "Hesap degistirmek veya yeniden giris yapmak icin acilan ekranda '/login' yazip Enter'a basin." -ForegroundColor Yellow
        & $AgentAgy
    }
    'nanobot-codex' { Open-LoginWindow 'login-nanobot-codex' }
    'login-nanobot-codex' {
        $Host.UI.RawUI.WindowTitle = 'Agent Hub - Nanobot Codex'
        & $AgentNanobot provider login openai-codex --set-main
    }
    'openclaw-codex' { Open-LoginWindow 'login-openclaw-codex' }
    'login-openclaw-codex' {
        $Host.UI.RawUI.WindowTitle = 'Agent Hub - OpenClaw Codex'
        & $AgentNode $AgentOpenClaw gateway stop
        if ($LASTEXITCODE) { throw 'OpenClaw needs to stop briefly to add an account.' }
        try { & $AgentNode $AgentOpenClaw models auth login --provider openai --set-default --device-code }
        finally { & $AgentNode $AgentOpenClaw gateway start }
    }
    'hermes-codex' { Open-LoginWindow 'login-hermes-codex' }
    'login-hermes-codex' {
        $Host.UI.RawUI.WindowTitle = 'Agent Hub - Hermes Codex'
        & $AgentHermes auth add openai-codex --type oauth --browser
    }
    default { throw 'Unknown Agent Hub action' }
}
