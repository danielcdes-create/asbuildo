param(
    [switch]$AllowSignerRotation,
    [switch]$AllowDirtyDevBuild,
    [switch]$InitNewKeystore,
    [switch]$ValidateKeystoreOnly,
    [switch]$ValidateGitProvenanceOnly,
    [string]$KeysDirOverride = '',
    [string]$RepoRootOverride = ''
)
$ErrorActionPreference = 'Stop'

# Impressão digital pública de referência do certificado oficial de distribuição Android (OTA)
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

if ($ValidateGitProvenanceOnly) {
    $preGitOnly = Get-GitProvenance $repoRoot
    if ($preGitOnly.dirty -and !$AllowDirtyDevBuild) {
        throw "Árvore de trabalho com modificações locais detectada em $repoRoot. Faça commit antes do build de distribuição Android (ou use -AllowDirtyDevBuild apenas para build local de desenvolvimento)."
    }
    $verifiedShaOnly = if ($preGitOnly.dirty) { '' } else { [string]$preGitOnly.head }
    Write-Output "ANDROID_PROVENANCE_OK commit=$verifiedShaOnly dirty=$($preGitOnly.dirty)"
    exit 0
}
$onWindowsHost = ($env:OS -eq 'Windows_NT') -or ([System.Environment]::OSVersion.Platform -eq 'Win32NT')
if ($onWindowsHost) {
    $sdkPath = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } elseif ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA 'Android\Sdk' } else { '' }
    $javaPath = if ($env:JAVA_HOME) { $env:JAVA_HOME } elseif ($env:ProgramFiles) { Join-Path $env:ProgramFiles 'Android\Android Studio\jbr' } else { '' }
    $javaExe = if ($javaPath) { Join-Path $javaPath 'bin\java.exe' } else { '' }
    $keytool = if ($javaPath) { Join-Path $javaPath 'bin\keytool.exe' } else { '' }
    if (!$javaExe -or !(Test-Path -LiteralPath $javaExe)) {
        $javaCmd = Get-Command java -ErrorAction SilentlyContinue
        $ktCmd = Get-Command keytool -ErrorAction SilentlyContinue
        if ($javaCmd -and $ktCmd) {
            $javaExe = $javaCmd.Source
            $keytool = $ktCmd.Source
        } else {
            throw "Java (JBR) não encontrado em $javaPath"
        }
    }
} else {
    $sdkPath = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { '' }
    $javaPath = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { '' }
    $javaExe = if ($javaPath -and (Test-Path -LiteralPath (Join-Path $javaPath 'bin/java'))) { Join-Path $javaPath 'bin/java' } else { (Get-Command java -ErrorAction SilentlyContinue).Source }
    $keytool = if ($javaPath -and (Test-Path -LiteralPath (Join-Path $javaPath 'bin/keytool'))) { Join-Path $javaPath 'bin/keytool' } else { (Get-Command keytool -ErrorAction SilentlyContinue).Source }
    if (!$javaExe -or !$keytool) {
        throw "Java / keytool não encontrado no ambiente."
    }
}

if (!$ValidateKeystoreOnly) {
    $ndkDir = Join-Path $sdkPath 'ndk\27.1.12297006'
    if (!(Test-Path -LiteralPath $ndkDir)) {
        $ndkDir = Get-ChildItem -Path (Join-Path $sdkPath 'ndk') -Directory | Sort-Object Name -Descending | Select-Object -First 1 -ExpandProperty FullName
    }
    if (!(Test-Path -LiteralPath $ndkDir)) {
        throw "Android NDK não encontrado em $sdkPath\ndk"
    }

    $buildToolsDir = Join-Path $sdkPath 'build-tools\36.0.0'
    $aapt = Join-Path $buildToolsDir 'aapt.exe'
    $apksigner = Join-Path $buildToolsDir 'apksigner.bat'
    $zipalign = Join-Path $buildToolsDir 'zipalign.exe'
    $tauriCli = Join-Path $repoRoot 'node_modules\.bin\tauri.cmd'
    foreach ($tool in @($aapt, $apksigner, $zipalign, $tauriCli)) {
        if (!(Test-Path -LiteralPath $tool -PathType Leaf)) {
            throw "Ferramenta obrigatória de validação Android ausente: $tool"
        }
    }

    $env:JAVA_HOME = $javaPath
    $env:ANDROID_HOME = $sdkPath
    $env:ANDROID_SDK_ROOT = $sdkPath
    $env:NDK_HOME = $ndkDir
    $env:ANDROID_NDK_HOME = $ndkDir
    $env:PATH = "$javaPath\bin;$sdkPath\platform-tools;$env:PATH"
    if ($env:JAVA_TOOL_OPTIONS -notmatch '--enable-native-access') {
        $env:JAVA_TOOL_OPTIONS = "$env:JAVA_TOOL_OPTIONS --enable-native-access=ALL-UNNAMED".Trim()
    }
}

# Keystore persistente fora do repositório git (padrão Financial Twin / SpamShield)
$keysDir = if ($KeysDirOverride) { $KeysDirOverride } elseif ($env:ASBUILDO_KEYS_DIR) { $env:ASBUILDO_KEYS_DIR } else { Join-Path (Split-Path $repoRoot -Parent) '.asbuildo-release-keys' }
$jksPath = Join-Path $keysDir 'asbuildo-release.jks'
$cfgPath = Join-Path $keysDir 'asbuildo-release.json'
$artifactsDir = Join-Path $repoRoot 'artifacts'
$finalApk = Join-Path $artifactsDir 'asbuildo-arm64.apk'

function Get-KeystoreCertSha256([string]$ksPath, [string]$ksPass, [string]$alias) {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $env:ASBUILDO_TMP_KS_PASS = $ksPass
    try {
        $pemLines = & $keytool -exportcert -rfc -keystore $ksPath -alias $alias -storepass:env ASBUILDO_TMP_KS_PASS 2>&1
        $ktExit = $LASTEXITCODE
    } finally {
        Remove-Item Env:\ASBUILDO_TMP_KS_PASS -ErrorAction SilentlyContinue
        $ErrorActionPreference = $prevEap
    }
    if ($ktExit -ne 0) {
        throw "Falha ao exportar certificado do keystore ${ksPath}: $($pemLines | Out-String)"
    }
    $pemText = ($pemLines | Out-String)
    if ($pemText -notmatch '-----BEGIN CERTIFICATE-----\s*([A-Za-z0-9+/=\r\n]+?)\s*-----END CERTIFICATE-----') {
        throw "Certificado PEM não encontrado no keystore $ksPath (alias $alias)."
    }
    $derBytes = [Convert]::FromBase64String(($Matches[1] -replace '\s+', ''))
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $hashBytes = $sha.ComputeHash($derBytes)
    } finally {
        $sha.Dispose()
    }
    return ([BitConverter]::ToString($hashBytes) -replace '-', '').ToUpperInvariant()
}

function Get-ApkSignerSha([string]$apk) {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $sigOut = & $apksigner verify --verbose --print-certs $apk 2>&1
    $sigExit = $LASTEXITCODE
    $ErrorActionPreference = $prevEap
    if ($sigExit -ne 0) {
        throw "Assinatura Android inválida em ${apk}: $($sigOut | Out-String)"
    }
    $cert = @($sigOut | ForEach-Object { "$_" } | Select-String '^Signer #\d+ certificate SHA-256 digest: ([0-9a-fA-F]{64})$')
    if ($cert.Count -ne 1) {
        throw "Esperado um único certificado identificável em $apk."
    }
    return $cert[0].Matches[0].Groups[1].Value.ToUpperInvariant()
}

$previousSignerSha = ''
if (!$ValidateKeystoreOnly -and (Test-Path -LiteralPath $finalApk) -and !$AllowSignerRotation) {
    $previousSignerSha = Get-ApkSignerSha $finalApk
}

if (!(Test-Path -LiteralPath $cfgPath) -or !(Test-Path -LiteralPath $jksPath)) {
    if (!$InitNewKeystore) {
        throw "Keystore de produção ausente em $keysDir ($jksPath / $cfgPath). O fluxo de build/release exige a chave oficial de produção ($ReferenceProdSignerSha256) mesmo em checkouts limpos. Restaure a chave antes de compilar."
    }
    if (!$AllowSignerRotation) {
        throw "Inicializar um novo keystore (-InitNewKeystore) exige -AllowSignerRotation explícito, pois gerará certificado distinto do oficial ($ReferenceProdSignerSha256)."
    }
    if ((Test-Path -LiteralPath $jksPath) -or (Test-Path -LiteralPath $cfgPath)) {
        throw "Arquivo parcial de keystore já existe em $keysDir. Abortando inicialização para evitar sobrescrita acidental."
    }
    New-Item -ItemType Directory -Path $keysDir -Force | Out-Null
    Write-Host "[asbuildo-ota] Inicializando novo keystore dedicado em $keysDir (-InitNewKeystore -AllowSignerRotation)..." -ForegroundColor Yellow
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $pwBytes = New-Object byte[] 24
    $rng.GetBytes($pwBytes)
    $storePass = [Convert]::ToBase64String($pwBytes) -replace '[^A-Za-z0-9]', 'A'
    $alias = 'asbuildo_release'
    $env:ASBUILDO_TMP_GEN_PASS = $storePass
    try {
        & $keytool -genkeypair `
            -v `
            -keystore $jksPath `
            -storetype PKCS12 `
            -alias $alias `
            -keyalg RSA `
            -keysize 4096 `
            -validity 10000 `
            -storepass:env ASBUILDO_TMP_GEN_PASS `
            -keypass:env ASBUILDO_TMP_GEN_PASS `
            -dname "CN=Asbuildo Precision As-Built, OU=Engineering, O=Asbuildo, L=Sao Paulo, ST=SP, C=BR" | Out-Null
        $genExit = $LASTEXITCODE
    } finally {
        Remove-Item Env:\ASBUILDO_TMP_GEN_PASS -ErrorAction SilentlyContinue
    }
    if ($genExit -ne 0) {
        throw "Falha ao gerar keystore com keytool ($genExit)."
    }
    $keyMeta = @{
        keystore_path = $jksPath
        keystore_password = $storePass
        key_alias = $alias
        key_password = $storePass
    }
    [System.IO.File]::WriteAllText($cfgPath, ($keyMeta | ConvertTo-Json -Depth 4), [System.Text.UTF8Encoding]::new($false))
}

$keyCfg = Get-Content -LiteralPath $cfgPath -Raw | ConvertFrom-Json
$resolvedKsPath = if ([string]$keyCfg.keystore_path -and (Test-Path -LiteralPath ([string]$keyCfg.keystore_path))) {
    [string]$keyCfg.keystore_path
} else {
    $jksPath
}
$keystoreSha = Get-KeystoreCertSha256 $resolvedKsPath ([string]$keyCfg.keystore_password) ([string]$keyCfg.key_alias)
if (!$AllowSignerRotation -and $keystoreSha -ne $ReferenceProdSignerSha256) {
    throw "Certificado do keystore ($keystoreSha) diverge da impressão digital pública de produção ($ReferenceProdSignerSha256). Abortando release."
}
if ($ValidateKeystoreOnly) {
    Write-Output "KEYSTORE_VALIDATED_SHA256=$keystoreSha"
    exit 0
}

$env:ASBUILDO_KEYSTORE_PATH = $resolvedKsPath
$env:ASBUILDO_KEYSTORE_PASSWORD = [string]$keyCfg.keystore_password
$env:ASBUILDO_KEY_ALIAS = [string]$keyCfg.key_alias
$env:ASBUILDO_KEY_PASSWORD = [string]$keyCfg.key_password

$pkgJson = Get-Content -LiteralPath (Join-Path $repoRoot 'package.json') -Raw | ConvertFrom-Json
$expectedVersionName = [string]$pkgJson.version
$tauriConf = Get-Content -LiteralPath (Join-Path $repoRoot 'src-tauri\tauri.conf.json') -Raw | ConvertFrom-Json
$expectedVersionCode = [int]$tauriConf.bundle.android.versionCode
if ($expectedVersionCode -le 0 -or $expectedVersionName -ne [string]$tauriConf.version) {
    throw 'A versão Android deve ser positiva e o versionName deve coincidir em package.json e tauri.conf.json.'
}
$rootCargoRaw = Get-Content -LiteralPath (Join-Path $repoRoot 'Cargo.toml') -Raw
$tauriCargoRaw = Get-Content -LiteralPath (Join-Path $repoRoot 'src-tauri\Cargo.toml') -Raw
if ($rootCargoRaw -notmatch "(?m)^\s*version\s*=\s*`"$([regex]::Escape($expectedVersionName))`"" -or
    $tauriCargoRaw -notmatch "(?m)^\s*version\s*=\s*`"$([regex]::Escape($expectedVersionName))`"") {
    throw "Cargo.toml / src-tauri\Cargo.toml divergem da versão v$expectedVersionName declarada em package.json."
}
$preGit = Get-GitProvenance $repoRoot
if ($preGit.dirty -and !$AllowDirtyDevBuild) {
    throw "Árvore de trabalho com modificações locais detectada em $repoRoot. Faça commit antes do build de distribuição Android (ou use -AllowDirtyDevBuild apenas para build local de desenvolvimento)."
}
$commitSha = if ($preGit.dirty -or $AllowDirtyDevBuild) { '' } else { [string]$preGit.head }

$prevCargoTargetDir = $env:CARGO_TARGET_DIR
$prevReleasePanic = $env:CARGO_PROFILE_RELEASE_PANIC
$env:CARGO_TARGET_DIR = Join-Path $repoRoot 'src-tauri\target'
$env:CARGO_PROFILE_RELEASE_PANIC = 'abort'
Push-Location $repoRoot
try {
    Write-Host "[asbuildo-ota] Preparando dist-tauri verificado (v$expectedVersionName, versionCode $expectedVersionCode)..." -ForegroundColor Cyan
    & node scripts/stage-tauri-dist.mjs
    if ($LASTEXITCODE -ne 0) { throw "Falha em stage-tauri-dist.mjs" }

    Write-Host "[asbuildo-ota] Compilando APK Android nativo (aarch64 / arm64-v8a) via Tauri v2 + Rust + Gradle..." -ForegroundColor Cyan
    $soSource = Join-Path $repoRoot 'src-tauri\target\aarch64-linux-android\release\libasbuildo_lib.so'
    $jniDestDir = Join-Path $repoRoot 'src-tauri\gen\android\app\src\main\jniLibs\arm64-v8a'
    $jniDestSo = Join-Path $jniDestDir 'libasbuildo_lib.so'
    $apkOutputDir = Join-Path $repoRoot 'src-tauri\gen\android\app\build\outputs\apk\arm64\release'
    $gradleSignedApk = Join-Path $apkOutputDir 'app-arm64-release.apk'
    $gradleUnsignedApk = Join-Path $apkOutputDir 'app-arm64-release-unsigned.apk'
    foreach ($stale in @($soSource, $jniDestSo, $gradleSignedApk, $gradleUnsignedApk)) {
        if (Test-Path -LiteralPath $stale) { Remove-Item -LiteralPath $stale -Force }
    }

    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $tauriOut = & $tauriCli android build --apk --target aarch64 --ci 2>&1
    $tauriExit = $LASTEXITCODE
    $ErrorActionPreference = $prevEap
    $tauriText = ($tauriOut | Out-String)

    if ($tauriExit -ne 0) {
        if ((Test-Path -LiteralPath $soSource) -and ($tauriText -match 'symbolic link|SeCreateSymbolicLinkPrivilege')) {
            Write-Host "[asbuildo-ota] Windows sem Developer Mode para symlink; copiando libasbuildo_lib.so fisicamente e invocando Gradle..." -ForegroundColor Yellow
            New-Item -ItemType Directory -Path $jniDestDir -Force | Out-Null
            if (Test-Path -LiteralPath $jniDestSo) { Remove-Item -LiteralPath $jniDestSo -Force }
            Copy-Item -LiteralPath $soSource -Destination $jniDestSo -Force
            Push-Location (Join-Path $repoRoot 'src-tauri\gen\android')
            try {
                & .\gradlew.bat app:assembleArm64Release -x rustBuildArm64Release -x lintVitalArm64Release -x lintVitalAnalyzeArm64Release --build-cache --parallel --console=plain
                if ($LASTEXITCODE -ne 0) {
                    throw "Falha no Gradle assembleArm64Release ($LASTEXITCODE)"
                }
            } finally {
                Pop-Location
            }
        } else {
            Write-Host $tauriText
            throw "Falha no build Tauri Android ($tauriExit)"
        }
    }

    $builtApk = $gradleSignedApk
    if (!(Test-Path -LiteralPath $gradleSignedApk -PathType Leaf)) {
        if (!(Test-Path -LiteralPath $gradleUnsignedApk -PathType Leaf)) {
            throw "Nenhum APK arm64 de release produzido em $apkOutputDir"
        }
        $alignedTmp = Join-Path $apkOutputDir 'app-arm64-release-aligned.apk'
        & $zipalign -P 16 -f 4 $gradleUnsignedApk $alignedTmp
        if ($LASTEXITCODE -ne 0) { throw "Falha ao alinhar APK com zipalign ($LASTEXITCODE)" }
        $signedTmp = Join-Path $apkOutputDir 'app-arm64-release-signed.apk'
        & $apksigner sign `
            --ks $env:ASBUILDO_KEYSTORE_PATH `
            --ks-pass env:ASBUILDO_KEYSTORE_PASSWORD `
            --ks-key-alias $env:ASBUILDO_KEY_ALIAS `
            --key-pass env:ASBUILDO_KEY_PASSWORD `
            --out $signedTmp `
            $alignedTmp
        if ($LASTEXITCODE -ne 0) { throw "Falha ao assinar APK com apksigner ($LASTEXITCODE)" }
        $builtApk = $signedTmp
    }

    $candidateDir = Join-Path $artifactsDir 'candidate'
    New-Item -ItemType Directory -Path $candidateDir -Force | Out-Null
    $candidateApk = Join-Path $candidateDir 'asbuildo-arm64.apk'
    Copy-Item -LiteralPath $builtApk -Destination $candidateApk -Force

    # 1. Valida badging com aapt
    $badging = & $aapt dump badging $candidateApk
    if ($LASTEXITCODE -ne 0) { throw "Falha ao verificar badging com aapt ($LASTEXITCODE)." }
    $pkgMatch = $badging | Select-String "^package: name='com\.asbuildo\.app' versionCode='(\d+)' versionName='([^']+)'"
    if (!$pkgMatch -or !($badging -match "^native-code: 'arm64-v8a'\s*$")) {
        throw 'Badging inesperado. O APK deve usar o pacote com.asbuildo.app e somente a ABI arm64-v8a.'
    }
    $builtCode = [int]$pkgMatch.Matches[0].Groups[1].Value
    $builtName = [string]$pkgMatch.Matches[0].Groups[2].Value
    if ($builtCode -ne $expectedVersionCode -or $builtName -ne $expectedVersionName) {
        throw "Divergência de versão no APK: esperado v$expectedVersionName ($expectedVersionCode), obtido v$builtName ($builtCode)"
    }
    & $zipalign -c -P 16 4 $candidateApk
    if ($LASTEXITCODE -ne 0) { throw "Alinhamento de 16 KiB não confirmado no APK ($LASTEXITCODE)." }
    Write-Host "[asbuildo-ota] Badging verificado via aapt: com.asbuildo.app v$builtName (versionCode $builtCode)" -ForegroundColor Green

    # 2. Valida assinatura criptográfica e protege continuidade do certificado de produção
    $signerSha = Get-ApkSignerSha $candidateApk
    if (!$AllowSignerRotation -and $signerSha -ne $ReferenceProdSignerSha256) {
        throw "Certificado do APK compilado ($signerSha) diverge da impressão digital pública de produção ($ReferenceProdSignerSha256)."
    }
    if ($previousSignerSha -and $previousSignerSha -ne $signerSha) {
        throw "Rotação de certificado detectada ($previousSignerSha -> $signerSha). Use -AllowSignerRotation se intencional."
    }
    Write-Host "[asbuildo-ota] Assinatura APK verificada via apksigner (Signer SHA-256: $signerSha)" -ForegroundColor Green

    $postGit = Get-GitProvenance $repoRoot
    if ($postGit.head -ne $preGit.head) {
        throw "HEAD Git mudou durante o build Android ($($preGit.head) -> $($postGit.head)). Abortando promoção do APK."
    }
    if ($postGit.dirty -and !$AllowDirtyDevBuild) {
        throw "A árvore de trabalho ficou suja durante o build Android. Abortando promoção do APK e do manifesto."
    }
    $commitSha = if ($postGit.dirty -or $AllowDirtyDevBuild) { '' } else { [string]$postGit.head }

    # 3. Promove artefato verificado, assina manifesto RSA-4096 (android-apk) e grava manifesto OTA unificado
    Copy-Item -LiteralPath $candidateApk -Destination $finalApk -Force
    $apkSha256 = (Get-FileHash -LiteralPath $finalApk -Algorithm SHA256).Hash.ToLowerInvariant()
    $apkSize = (Get-Item -LiteralPath $finalApk).Length

    $canonicalPayload = "asbuildo-ota-v1`nartifact=android-apk`nversion_code=$expectedVersionCode`nversion_name=$expectedVersionName`nsize_bytes=$apkSize`nsha256=$apkSha256`nsigner_sha256=$signerSha"
    $otaCert = $null
    $rsaKey = $null
    $manifestSigB64 = ''
    try {
        $otaCert = try {
            New-Object System.Security.Cryptography.X509Certificates.X509Certificate2(
                $resolvedKsPath,
                [string]$keyCfg.keystore_password,
                [System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]::EphemeralKeySet
            )
        } catch {
            New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($resolvedKsPath, [string]$keyCfg.keystore_password)
        }
        $rsaKey = [System.Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($otaCert)
        if ($null -eq $rsaKey) {
            throw "Chave privada RSA indisponível no keystore OTA $resolvedKsPath."
        }
        $sigBytes = $rsaKey.SignData(
            [System.Text.Encoding]::UTF8.GetBytes($canonicalPayload),
            [System.Security.Cryptography.HashAlgorithmName]::SHA256,
            [System.Security.Cryptography.RSASignaturePadding]::Pkcs1
        )
        $manifestSigB64 = [Convert]::ToBase64String($sigBytes)
    } finally {
        if ($null -ne $rsaKey) { $rsaKey.Dispose() }
        if ($null -ne $otaCert) { $otaCert.Dispose() }
    }

    $manifest = [ordered]@{
        version_code = $expectedVersionCode
        version_name = $expectedVersionName
        size_bytes = $apkSize
        sha256 = $apkSha256
        sha256_checksum = $apkSha256
        signer_sha256 = $signerSha
        manifest_signature = $manifestSigB64
        published_at = [DateTime]::UtcNow.ToString('o')
        source_commit = $commitSha
        dirty_worktree = [bool]($postGit.dirty -or $AllowDirtyDevBuild)
        build_channel = if ($postGit.dirty -or $AllowDirtyDevBuild) { 'dev-dirty' } else { 'release' }
        download_path = '/apk'
        download_url = '/apk'
    }
    $manifestJson = ($manifest | ConvertTo-Json -Depth 4)
    [System.IO.File]::WriteAllText((Join-Path $artifactsDir 'apk-info.json'), $manifestJson, [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Join-Path $artifactsDir 'asbuildo-arm64.manifest.json'), $manifestJson, [System.Text.UTF8Encoding]::new($false))

    $checksumLines = New-Object System.Collections.Generic.List[string]
    foreach ($artifactName in @('asbuildo-arm64.apk', 'asbuildo-windows-x64.exe', 'apk-info.json', 'exe-info.json', 'asbuildo-arm64.manifest.json', 'asbuildo-windows-x64.manifest.json', 'asbuildo-vps-latest.tar.gz')) {
        $artifactPath = Join-Path $artifactsDir $artifactName
        if (Test-Path -LiteralPath $artifactPath -PathType Leaf) {
            $digest = (Get-FileHash -LiteralPath $artifactPath -Algorithm SHA256).Hash.ToLowerInvariant()
            $checksumLines.Add("$digest  $artifactName")
        }
    }
    [System.IO.File]::WriteAllText((Join-Path $artifactsDir 'checksums.txt'), (($checksumLines -join "`n") + "`n"), [System.Text.UTF8Encoding]::new($false))

    Write-Host "[asbuildo-ota] APK pronto: $finalApk ($apkSize bytes, SHA-256: $apkSha256)" -ForegroundColor Green
} finally {
    $env:CARGO_TARGET_DIR = $prevCargoTargetDir
    $env:CARGO_PROFILE_RELEASE_PANIC = $prevReleasePanic
    Pop-Location
}
