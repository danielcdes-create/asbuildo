param(
    [switch]$AllowDirtyDevBuild,
    [switch]$ValidateGitProvenanceOnly,
    [string]$RepoRootOverride = ''
)
$ErrorActionPreference = 'Stop'
$repoRoot = if ($RepoRootOverride) { (Resolve-Path -LiteralPath $RepoRootOverride).Path } else { (Resolve-Path (Join-Path $PSScriptRoot '..')).Path }

function Get-GitProvenance([string]$root) {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $headRaw = (& git -C $root rev-parse HEAD 2>$null)
    $headExit = $LASTEXITCODE
    $dirtyRaw = (& git -C $root status --porcelain 2>$null)
    $statusExit = $LASTEXITCODE
    $ErrorActionPreference = $prevEap
    if ($headExit -ne 0 -or !$headRaw -or $statusExit -ne 0) {
        throw "Não foi possível verificar HEAD/status Git em $root."
    }
    return @{
        head = ([string]$headRaw).Trim()
        dirty = [bool]($dirtyRaw -and ([string]($dirtyRaw | Out-String)).Trim().Length -gt 0)
    }
}

$preGit = Get-GitProvenance $repoRoot
if ($preGit.dirty -and !$AllowDirtyDevBuild) {
    throw "Árvore de trabalho com modificações locais detectada em $repoRoot. Faça commit antes do build de distribuição Windows (ou use -AllowDirtyDevBuild apenas para build local de desenvolvimento)."
}
$verifiedCommitSha = if ($preGit.dirty) { '' } else { [string]$preGit.head }
if ($ValidateGitProvenanceOnly) {
    Write-Output "WIN_PROVENANCE_OK commit=$verifiedCommitSha dirty=$($preGit.dirty)"
    exit 0
}

$pkgJson = Get-Content -LiteralPath (Join-Path $repoRoot 'package.json') -Raw | ConvertFrom-Json
$expectedVersionName = [string]$pkgJson.version
$tauriConf = Get-Content -LiteralPath (Join-Path $repoRoot 'src-tauri\tauri.conf.json') -Raw | ConvertFrom-Json
$expectedVersionCode = [int]$tauriConf.bundle.android.versionCode
if ($expectedVersionCode -le 0 -or $expectedVersionName -ne [string]$tauriConf.version) {
    throw 'A versão Windows deve ser positiva e coincidir em package.json e tauri.conf.json.'
}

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

    $postGit = Get-GitProvenance $repoRoot
    if ($postGit.head -ne $preGit.head) {
        throw "HEAD Git mudou durante o build Windows ($($preGit.head) -> $($postGit.head)). Abortando promoção do EXE."
    }
    if ($postGit.dirty -and !$AllowDirtyDevBuild) {
        throw "A árvore de trabalho ficou suja durante o build Windows. Abortando promoção do EXE e do manifesto."
    }
    $finalCommitSha = if ($postGit.dirty -or $AllowDirtyDevBuild) { '' } else { [string]$postGit.head }

    $artifactsDir = Join-Path $repoRoot 'artifacts'
    New-Item -ItemType Directory -Path $artifactsDir -Force | Out-Null
    $finalExe = Join-Path $artifactsDir 'asbuildo-windows-x64.exe'
    Copy-Item -LiteralPath $builtExe -Destination $finalExe -Force

    $exeSha256 = (Get-FileHash -LiteralPath $finalExe -Algorithm SHA256).Hash.ToLowerInvariant()
    $exeSize = (Get-Item -LiteralPath $finalExe).Length

    $manifest = [ordered]@{
        version_code = $expectedVersionCode
        version_name = $expectedVersionName
        size_bytes = $exeSize
        sha256 = $exeSha256
        sha256_checksum = $exeSha256
        published_at = [DateTime]::UtcNow.ToString('o')
        source_commit = $finalCommitSha
        dirty_worktree = [bool]($postGit.dirty -or $AllowDirtyDevBuild)
        build_channel = if ($postGit.dirty -or $AllowDirtyDevBuild) { 'dev-dirty' } else { 'release' }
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
