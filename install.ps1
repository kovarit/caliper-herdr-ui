[CmdletBinding()]
param(
    [string]$Ref = $(if ($env:CALIPER_UI_REF) { $env:CALIPER_UI_REF } else { 'main' }),
    [switch]$SwitchLayout,
    [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'

$repoSlug = 'kovarit/caliper-herdr-ui'
$herdrAppHome = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME } else { Join-Path $env:USERPROFILE '.config\herdr-app' }
$managedMods = @('caliper-bar', 'caliper-deck', 'caliper-links')
$tempDir = $null

if ($Uninstall) {
    Write-Host "=== Caliper Herdr UI - Uninstall (Windows) ===" -ForegroundColor Yellow
    $layoutFile = Join-Path $herdrAppHome 'layouts\caliper.json'
    if (Test-Path -LiteralPath $layoutFile) {
        Remove-Item -LiteralPath $layoutFile -Force
        Write-Host "  [REMOVED] $layoutFile" -ForegroundColor Green
    }
    foreach ($m in $managedMods) {
        $mDir = Join-Path $herdrAppHome ("mods\$m")
        if (Test-Path -LiteralPath $mDir) {
            Remove-Item -LiteralPath $mDir -Recurse -Force
            Write-Host "  [REMOVED] $mDir" -ForegroundColor Green
        }
    }
    Write-Host "Uninstall complete. Other Herdr layouts and mods were untouched." -ForegroundColor Green
    return
}

try {
    $scriptPath = $MyInvocation.MyCommand.Path
    $srcRoot = if (-not [string]::IsNullOrWhiteSpace($scriptPath)) { Split-Path -Parent $scriptPath } else { $null }

    if ([string]::IsNullOrWhiteSpace($srcRoot) -or -not (Test-Path -LiteralPath (Join-Path $srcRoot 'layouts\caliper.json'))) {
        $tempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("caliper-herdr-ui-" + [guid]::NewGuid().ToString('N'))
        [System.IO.Directory]::CreateDirectory($tempDir) | Out-Null
        $zipPath = Join-Path $tempDir 'ui.zip'
        $zipUrl = if ($Ref -match '^v\d+\.\d+\.\d+') {
            "https://github.com/$repoSlug/archive/refs/tags/$Ref.zip"
        } else {
            "https://github.com/$repoSlug/archive/$Ref.zip"
        }
        Write-Host "[Download] Fetching $repoSlug ($Ref)..." -ForegroundColor Cyan
        try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}
        Invoke-WebRequest -Uri $zipUrl -OutFile $zipPath -UseBasicParsing
        Expand-Archive -LiteralPath $zipPath -DestinationPath $tempDir -Force
        $extracted = Get-ChildItem -LiteralPath $tempDir -Directory | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'layouts\caliper.json') } | Select-Object -First 1
        if (-not $extracted) { throw "Downloaded archive missing layouts/caliper.json." }
        $srcRoot = $extracted.FullName
    }

    $layoutsDst = Join-Path $herdrAppHome 'layouts'
    [System.IO.Directory]::CreateDirectory($layoutsDst) | Out-Null
    Copy-Item -LiteralPath (Join-Path $srcRoot 'layouts\caliper.json') -Destination (Join-Path $layoutsDst 'caliper.json') -Force
    Write-Host "  [OK] Layout -> $layoutsDst\caliper.json" -ForegroundColor Green

    foreach ($m in $managedMods) {
        $mSrc = Join-Path $srcRoot ("mods\$m")
        $mDst = Join-Path $herdrAppHome ("mods\$m")
        if (Test-Path -LiteralPath $mDst) { Remove-Item -LiteralPath $mDst -Recurse -Force }
        [System.IO.Directory]::CreateDirectory($mDst) | Out-Null
        Get-ChildItem -LiteralPath $mSrc | ForEach-Object {
            Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $mDst $_.Name) -Recurse -Force
        }
        Write-Host "  [OK] Mod    -> $mDst" -ForegroundColor Green
    }

    if (Get-Command herdr-app -ErrorAction SilentlyContinue) {
        foreach ($m in $managedMods) {
            & herdr-app check (Join-Path $herdrAppHome ("mods\$m")) | Out-Host
            if ($LASTEXITCODE -ne 0) {
                throw "herdr-app check failed for mod '$m' (exit=$LASTEXITCODE)."
            }
        }
        if ($SwitchLayout) {
            & herdr-app do layout.switch --name caliper | Out-Host
            if ($LASTEXITCODE -ne 0) {
                throw "herdr-app do layout.switch failed (exit=$LASTEXITCODE)."
            }
        } else {
            Write-Host "`nSwitch to the Caliper layout anytime:" -ForegroundColor Cyan
            Write-Host "  herdr-app do layout.switch --name caliper" -ForegroundColor White
        }
    }
} finally {
    if ($tempDir -and (Test-Path -LiteralPath $tempDir)) {
        Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}
