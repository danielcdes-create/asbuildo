$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path

$pkgJson = Get-Content -LiteralPath (Join-Path $repoRoot 'package.json') -Raw | ConvertFrom-Json
$expectedVersionName = [string]$pkgJson.version
$tauriConf = Get-Content -LiteralPath (Join-Path $repoRoot 'src-tauri\tauri.conf.json') -Raw | ConvertFrom-Json
$expectedVersionCode = [int]$tauriConf.bundle.android.versionCode

Push-Location $repoRoot
try {
    Write-Host "[asbuildo-win] Preparando dist-tauri verificado (v$expectedVersionName)..." -ForegroundColor Cyan
    & node scripts/stage-tauri-dist.mjs
    if ($LASTEXITCODE -ne 0) { throw "Falha em stage-tauri-dist.mjs" }

    Write-Host "[asbuildo-win] Compilando executável nativo Windows (.exe) via Tauri v2 + Rust + WinRT BLE..." -ForegroundColor Cyan
    & npx tauri build --no-bundle --ci
    if ($LASTEXITCODE -ne 0) { throw "Falha no build Windows .exe ($LASTEXITCODE)" }

    $builtExe = Join-Path $repoRoot 'src-tauri\target\release\asbuildo.exe'
    if (!(Test-Path -LiteralPath $builtExe)) {
        throw "Executável nativo não encontrado em $builtExe"
    }

    $artifactsDir = Join-Path $repoRoot 'artifacts'
    New-Item -ItemType Directory -Path $artifactsDir -Force | Out-Null
    $finalExe = Join-Path $artifactsDir 'asbuildo-windows-x64.exe'
    Copy-Item -LiteralPath $builtExe -Destination $finalExe -Force

    $exeSha256 = (Get-FileHash -LiteralPath $finalExe -Algorithm SHA256).Hash.ToLowerInvariant()
    $exeSize = (Get-Item -LiteralPath $finalExe).Length
    $commitSha = (& git -C $repoRoot rev-parse HEAD 2>$null)
    if ($commitSha) { $commitSha = $commitSha.Trim() } else { $commitSha = '' }

    $manifest = [ordered]@{
        version_code = $expectedVersionCode
        version_name = $expectedVersionName
        size_bytes = $exeSize
        sha256 = $exeSha256
        sha256_checksum = $exeSha256
        published_at = [DateTime]::UtcNow.ToString('o')
        source_commit = $commitSha
        download_path = '/exe'
        download_url = '/exe'
    }
    $manifestJson = ($manifest | ConvertTo-Json -Depth 4)
    [System.IO.File]::WriteAllText((Join-Path $artifactsDir 'exe-info.json'), $manifestJson, [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Join-Path $artifactsDir 'asbuildo-windows-x64.manifest.json'), $manifestJson, [System.Text.UTF8Encoding]::new($false))

    Write-Host "[asbuildo-win] EXE nativo pronto: $finalExe ($exeSize bytes, SHA-256: $exeSha256)" -ForegroundColor Green
} finally {
    Pop-Location
}
