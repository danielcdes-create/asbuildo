param(
    [switch]$AllowSignerRotation,
    [switch]$AllowDirtyDevBuild,
    [switch]$ValidateKeystoreOnly,
    [switch]$ValidateGitProvenanceOnly,
    [string]$KeysDirOverride = '',
    [string]$RepoRootOverride = ''
)
$ErrorActionPreference = 'Stop'
$ReferenceProdSignerSha256 = '6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B'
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

$keysDir = if ($KeysDirOverride) { $KeysDirOverride } elseif ($env:ASBUILDO_KEYS_DIR) { $env:ASBUILDO_KEYS_DIR } else { Join-Path (Split-Path $repoRoot -Parent) '.asbuildo-release-keys' }
$jksPath = Join-Path $keysDir 'asbuildo-release.jks'
$cfgPath = Join-Path $keysDir 'asbuildo-release.json'
if (!(Test-Path -LiteralPath $cfgPath) -or !(Test-Path -LiteralPath $jksPath)) {
    throw "Keystore oficial de assinatura OTA ausente em $keysDir ($jksPath / $cfgPath). O build de distribuição Windows exige a chave oficial ($ReferenceProdSignerSha256) para assinar o manifesto OTA."
}
$keyCfg = Get-Content -LiteralPath $cfgPath -Raw | ConvertFrom-Json
$resolvedKsPath = if ([string]$keyCfg.keystore_path -and (Test-Path -LiteralPath ([string]$keyCfg.keystore_path))) {
    [string]$keyCfg.keystore_path
} else {
    $jksPath
}
$otaCert = try {
    New-Object System.Security.Cryptography.X509Certificates.X509Certificate2(
        $resolvedKsPath,
        [string]$keyCfg.keystore_password,
        [System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]::EphemeralKeySet
    )
} catch {
    New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($resolvedKsPath, [string]$keyCfg.keystore_password)
}
$shaHasher = [System.Security.Cryptography.SHA256]::Create()
try {
    $certSha256 = ([BitConverter]::ToString($shaHasher.ComputeHash($otaCert.RawData)) -replace '-', '').ToUpperInvariant()
} finally {
    $shaHasher.Dispose()
}
if (!$AllowSignerRotation -and $certSha256 -ne $ReferenceProdSignerSha256) {
    $otaCert.Dispose()
    throw "Certificado do keystore ($certSha256) diverge da chave pública oficial pinada no binário Windows ($ReferenceProdSignerSha256). Abortando release."
}
if ($ValidateKeystoreOnly) {
    $otaCert.Dispose()
    Write-Output "WIN_OTA_SIGNER_VALIDATED_SHA256=$certSha256"
    exit 0
}

$pkgJson = Get-Content -LiteralPath (Join-Path $repoRoot 'package.json') -Raw | ConvertFrom-Json
$expectedVersionName = [string]$pkgJson.version
$tauriConf = Get-Content -LiteralPath (Join-Path $repoRoot 'src-tauri\tauri.conf.json') -Raw | ConvertFrom-Json
$expectedVersionCode = [int]$tauriConf.bundle.android.versionCode
if ($expectedVersionCode -le 0 -or $expectedVersionName -ne [string]$tauriConf.version) {
    throw 'A versão Windows deve ser positiva e coincidir em package.json e tauri.conf.json.'
}
$rootCargoRaw = Get-Content -LiteralPath (Join-Path $repoRoot 'Cargo.toml') -Raw
$tauriCargoRaw = Get-Content -LiteralPath (Join-Path $repoRoot 'src-tauri\Cargo.toml') -Raw
if ($rootCargoRaw -notmatch "(?m)^\s*version\s*=\s*`"$([regex]::Escape($expectedVersionName))`"" -or
    $tauriCargoRaw -notmatch "(?m)^\s*version\s*=\s*`"$([regex]::Escape($expectedVersionName))`"") {
    throw "Cargo.toml / src-tauri\Cargo.toml divergem da versão v$expectedVersionName declarada em package.json."
}

$prevCargoTargetDir = $env:CARGO_TARGET_DIR
$prevReleasePanic = $env:CARGO_PROFILE_RELEASE_PANIC
$env:CARGO_TARGET_DIR = Join-Path $repoRoot 'src-tauri\target'
$env:CARGO_PROFILE_RELEASE_PANIC = 'abort'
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

    $canonicalPayload = "asbuildo-ota-v1`nartifact=windows-exe`nversion_code=$expectedVersionCode`nversion_name=$expectedVersionName`nsize_bytes=$exeSize`nsha256=$exeSha256`nsigner_sha256=$certSha256"
    $rsaKey = [System.Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($otaCert)
    if ($null -eq $rsaKey) {
        throw "Chave privada RSA indisponível no keystore OTA $resolvedKsPath."
    }
    try {
        $sigBytes = $rsaKey.SignData(
            [System.Text.Encoding]::UTF8.GetBytes($canonicalPayload),
            [System.Security.Cryptography.HashAlgorithmName]::SHA256,
            [System.Security.Cryptography.RSASignaturePadding]::Pkcs1
        )
        $manifestSigB64 = [Convert]::ToBase64String($sigBytes)
    } finally {
        $rsaKey.Dispose()
    }

    $manifest = [ordered]@{
        version_code = $expectedVersionCode
        version_name = $expectedVersionName
        size_bytes = $exeSize
        sha256 = $exeSha256
        sha256_checksum = $exeSha256
        signer_sha256 = $certSha256
        manifest_signature = $manifestSigB64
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

    $checksumLines = New-Object System.Collections.Generic.List[string]
    foreach ($artifactName in @('asbuildo-arm64.apk', 'asbuildo-windows-x64.exe', 'apk-info.json', 'exe-info.json', 'asbuildo-arm64.manifest.json', 'asbuildo-windows-x64.manifest.json', 'asbuildo-vps-latest.tar.gz')) {
        $artifactPath = Join-Path $artifactsDir $artifactName
        if (Test-Path -LiteralPath $artifactPath -PathType Leaf) {
            $digest = (Get-FileHash -LiteralPath $artifactPath -Algorithm SHA256).Hash.ToLowerInvariant()
            $checksumLines.Add("$digest  $artifactName")
        }
    }
    [System.IO.File]::WriteAllText((Join-Path $artifactsDir 'checksums.txt'), (($checksumLines -join "`n") + "`n"), [System.Text.UTF8Encoding]::new($false))

    Write-Host "[asbuildo-win] EXE nativo assinado pronto: $finalExe ($exeSize bytes, SHA-256: $exeSha256, Signer: $certSha256)" -ForegroundColor Green
} finally {
    if ($null -ne $otaCert) { $otaCert.Dispose() }
    $env:CARGO_TARGET_DIR = $prevCargoTargetDir
    $env:CARGO_PROFILE_RELEASE_PANIC = $prevReleasePanic
    Pop-Location
}
