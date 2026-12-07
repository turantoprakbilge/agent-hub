$ErrorActionPreference = 'Stop'
$archive = Join-Path $PSScriptRoot 'runtime\spacebot-linux.tar.gz'
if (-not (Test-Path -LiteralPath $archive)) { throw 'The verified Spacebot release has not been downloaded.' }

$virt = (Get-CimInstance Win32_Processor | Select-Object -First 1).VirtualizationFirmwareEnabled
if (-not $virt) {
    Write-Host ''
    Write-Host 'Spacebot (Linux/WSL2) icin islemci sanallastirma (Intel VT-x / Virtualization) BIOS icinde kapali gorunuyor.' -ForegroundColor Yellow
    Write-Host '1. Bilgisayari yeniden baslatin ve BIOS/UEFI ayarlarindan Virtualization Technology (VT-x) secenegini acin.' -ForegroundColor Cyan
    Write-Host '2. Windows acildiktan sonra Ubuntu kurulumunu tamamlayin ve Spacebot kurulumunu tekrar calistirin.' -ForegroundColor Cyan
    Write-Host ''
}

wsl.exe --distribution Ubuntu --exec id -u
if ($LASTEXITCODE) {
    wsl.exe --install -d Ubuntu --no-launch
    if ($LASTEXITCODE) { throw 'Restart Windows (and enable VT-x in BIOS if disabled), then open Ubuntu once and finish its initial setup.' }
    throw 'Open Ubuntu once and create its Linux user, then run this action again.'
}

$linuxArchive = (wsl.exe --distribution Ubuntu --exec wslpath -a $archive | Out-String).Trim()
if ($LASTEXITCODE -or -not $linuxArchive) { throw 'Could not resolve the Spacebot package in Ubuntu.' }
$install = 'set -eu; if [ "$(id -u)" = 0 ]; then echo "Create a regular Ubuntu user before installing Spacebot." >&2; exit 1; fi; staging=$(mktemp -d); tar -xzf "$1" -C "$staging"; binary=$(find "$staging" -type f -name spacebot -print -quit); test -n "$binary"; install -D -m 755 "$binary" "$HOME/.local/bin/spacebot"; "$HOME/.local/bin/spacebot" --version'
$install | wsl.exe --distribution Ubuntu --exec sh -s -- $linuxArchive
if ($LASTEXITCODE) { throw 'Spacebot installation in Ubuntu failed.' }
New-Item -ItemType File -Force -Path (Join-Path $PSScriptRoot 'runtime\spacebot-ready') | Out-Null
& (Join-Path $PSScriptRoot 'launch-action.ps1') 'spacebot'
