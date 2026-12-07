param(
    [Parameter(Mandatory)][ValidateSet('Protect','Read','Delete')][string]$Action,
    [Parameter(Mandatory)][ValidateSet('openrouter','vercel','openai','anthropic','google','xai','groq')][string]$Provider
)
$ErrorActionPreference = 'Stop'
$vaultDir = Join-Path $PSScriptRoot 'runtime\vault'
$protectedPath = Join-Path $vaultDir "$Provider.dpapi"

if ($Action -eq 'Protect') {
    $incoming = [Console]::In.ReadToEnd().Trim()
    if (-not $incoming) { throw 'Empty credential' }
    New-Item -ItemType Directory -Force -Path $vaultDir | Out-Null
    $secureValue = ConvertTo-SecureString $incoming -AsPlainText -Force
    [IO.File]::WriteAllText($protectedPath, (ConvertFrom-SecureString $secureValue))
} elseif ($Action -eq 'Read') {
    if (-not (Test-Path -LiteralPath $protectedPath)) { exit 0 }
    $secureValue = ConvertTo-SecureString ([IO.File]::ReadAllText($protectedPath))
    $buffer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureValue)
    try { [Console]::Write([Runtime.InteropServices.Marshal]::PtrToStringBSTR($buffer)) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($buffer) }
} else {
    if (Test-Path -LiteralPath $protectedPath) { Remove-Item -LiteralPath $protectedPath -Force }
}
