param(
    [switch]$AllowSignerRotation
)
$ErrorActionPreference = 'Stop'

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$sdkPath = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$javaPath = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { Join-Path $env:ProgramFiles 'Android\Android Studio\jbr' }
$ndkDir = Join-Path $sdkPath 'ndk\27.1.12297006'
if (!(Test-Path -LiteralPath $ndkDir)) {
    $ndkDir = Get-ChildItem -Path (Join-Path $sdkPath 'ndk') -Directory | Sort-Object Name -Descending | Select-Object -First 1 -ExpandProperty FullName
}

if (!(Test-Path -LiteralPath (Join-Path $javaPath 'bin\java.exe'))) {
    throw "Java (JBR) não encontrado em $javaPath"
}
if (!(Test-Path -LiteralPath $ndkDir)) {
    throw "Android NDK não encontrado em $sdkPath\ndk"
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

# Keystore persistente fora do repositório git (padrão Financial Twin / SpamShield)
$keysDir = Join-Path (Split-Path $repoRoot -Parent) '.asbuildo-release-keys'
New-Item -ItemType Directory -Path $keysDir -Force | Out-Null
$jksPath = Join-Path $keysDir 'asbuildo-release.jks'
$cfgPath = Join-Path $keysDir 'asbuildo-release.json'

if (!(Test-Path -LiteralPath $cfgPath) -or !(Test-Path -LiteralPath $jksPath)) {
    if (Test-Path -LiteralPath $jksPath) {
        throw "Keystore existe mas metadados JSON estão ausentes em $cfgPath. Abortando para evitar rotação acidental."
    }
    Write-Host "[asbuildo-ota] Gerando keystore de release dedicado em $keysDir (1x por máquina)..." -ForegroundColor Cyan
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $pwBytes = New-Object byte[] 24
    $rng.GetBytes($pwBytes)
    $storePass = [Convert]::ToBase64String($pwBytes) -replace '[^A-Za-z0-9]', 'A'
    $alias = 'asbuildo_release'
    $keytool = Join-Path $javaPath 'bin\keytool.exe'
    & $keytool -genkeypair `
        -v `
        -keystore $jksPath `
        -storetype PKCS12 `
        -alias $alias `
        -keyalg RSA `
        -keysize 4096 `
        -validity 10000 `
        -storepass $storePass `
        -keypass $storePass `
        -dname "CN=Asbuildo Precision As-Built, OU=Engineering, O=Asbuildo, L=Sao Paulo, ST=SP, C=BR" | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Falha ao gerar keystore com keytool ($LASTEXITCODE)."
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
$env:ASBUILDO_KEYSTORE_PATH = [string]$keyCfg.keystore_path
$env:ASBUILDO_KEYSTORE_PASSWORD = [string]$keyCfg.keystore_password
$env:ASBUILDO_KEY_ALIAS = [string]$keyCfg.key_alias
$env:ASBUILDO_KEY_PASSWORD = [string]$keyCfg.key_password

$pkgJson = Get-Content -LiteralPath (Join-Path $repoRoot 'package.json') -Raw | ConvertFrom-Json
$expectedVersionName = [string]$pkgJson.version
$tauriConf = Get-Content -LiteralPath (Join-Path $repoRoot 'src-tauri\tauri.conf.json') -Raw | ConvertFrom-Json
$expectedVersionCode = [int]$tauriConf.bundle.android.versionCode

Push-Location $repoRoot
try {
    Write-Host "[asbuildo-ota] Preparando dist-tauri verificado (v$expectedVersionName, versionCode $expectedVersionCode)..." -ForegroundColor Cyan
    & node scripts/stage-tauri-dist.mjs
    if ($LASTEXITCODE -ne 0) { throw "Falha em stage-tauri-dist.mjs" }

    Write-Host "[asbuildo-ota] Compilando APK Android nativo (aarch64 / arm64-v8a) via Tauri v2 + Rust + Gradle..." -ForegroundColor Cyan
    $soSource = Join-Path $repoRoot 'src-tauri\target\aarch64-linux-android\release\libasbuildo_lib.so'
    $jniDestDir = Join-Path $repoRoot 'src-tauri\gen\android\app\src\main\jniLibs\arm64-v8a'
    $jniDestSo = Join-Path $jniDestDir 'libasbuildo_lib.so'

    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $tauriOut = & npx tauri android build --apk --target aarch64 --ci 2>&1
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
                & .\gradlew.bat app:assembleArm64Release -x rustBuildArm64Release -x lintVitalArm64Release -x lintVitalAnalyzeArm64Release --console=plain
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

    $apkOutputsDir = Join-Path $repoRoot 'src-tauri\gen\android\app\build\outputs\apk'
    $builtApk = Get-ChildItem -Path $apkOutputsDir -Filter '*.apk' -Recurse |
        Where-Object { $_.Name -match 'release' -and $_.Name -notmatch 'unsigned' } |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First 1

    if (!$builtApk) {
        $unsignedApk = Get-ChildItem -Path $apkOutputsDir -Filter '*release-unsigned.apk' -Recurse |
            Sort-Object LastWriteTime -Descending |
            Select-Object -First 1
        if (!$unsignedApk) {
            throw "Nenhum APK de release produzido em $apkOutputsDir"
        }
        $zipalign = Join-Path $sdkPath 'build-tools\36.0.0\zipalign.exe'
        $inputToSign = $unsignedApk.FullName
        if (Test-Path -LiteralPath $zipalign) {
            $alignedTmp = Join-Path $unsignedApk.DirectoryName 'app-arm64-release-aligned.apk'
            if (Test-Path -LiteralPath $alignedTmp) { Remove-Item -LiteralPath $alignedTmp -Force }
            & $zipalign -p -f 4 $unsignedApk.FullName $alignedTmp
            if ($LASTEXITCODE -ne 0) { throw "Falha ao alinhar APK com zipalign ($LASTEXITCODE)" }
            $inputToSign = $alignedTmp
        }
        $apksignerSign = Join-Path $sdkPath 'build-tools\36.0.0\apksigner.bat'
        $signedTmp = Join-Path $unsignedApk.DirectoryName 'app-arm64-release-signed.apk'
        & $apksignerSign sign `
            --ks $env:ASBUILDO_KEYSTORE_PATH `
            --ks-pass env:ASBUILDO_KEYSTORE_PASSWORD `
            --ks-key-alias $env:ASBUILDO_KEY_ALIAS `
            --key-pass env:ASBUILDO_KEY_PASSWORD `
            --out $signedTmp `
            $inputToSign
        if ($LASTEXITCODE -ne 0) { throw "Falha ao assinar APK com apksigner ($LASTEXITCODE)" }
        $builtApk = Get-Item -LiteralPath $signedTmp
    }

    $artifactsDir = Join-Path $repoRoot 'artifacts'
    New-Item -ItemType Directory -Path $artifactsDir -Force | Out-Null
    $candidateDir = Join-Path $artifactsDir 'candidate'
    New-Item -ItemType Directory -Path $candidateDir -Force | Out-Null
    $candidateApk = Join-Path $candidateDir 'asbuildo-arm64.apk'
    Copy-Item -LiteralPath $builtApk.FullName -Destination $candidateApk -Force

    # 1. Valida badging com aapt
    $aapt = Join-Path $sdkPath 'build-tools\36.0.0\aapt.exe'
    if (Test-Path -LiteralPath $aapt) {
        $badging = & $aapt dump badging $candidateApk
        $pkgMatch = $badging | Select-String "^package: name='com\.asbuildo\.app' versionCode='(\d+)' versionName='([^']+)'"
        if (!$pkgMatch) {
            throw "Badging inesperado no APK gerado."
        }
        $builtCode = [int]$pkgMatch.Matches[0].Groups[1].Value
        $builtName = [string]$pkgMatch.Matches[0].Groups[2].Value
        if ($builtCode -ne $expectedVersionCode -or $builtName -ne $expectedVersionName) {
            throw "Divergência de versão no APK: esperado v$expectedVersionName ($expectedVersionCode), obtido v$builtName ($builtCode)"
        }
        Write-Host "[asbuildo-ota] Badging verificado via aapt: com.asbuildo.app v$builtName (versionCode $builtCode)" -ForegroundColor Green
    }

    # 2. Valida assinatura criptográfica v1/v2/v3 e proteção contra rotação acidental de certificado
    $apksigner = Join-Path $sdkPath 'build-tools\36.0.0\apksigner.bat'
    $signerSha = ''
    if (Test-Path -LiteralPath $apksigner) {
        $prevEapSig = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        $sigOut = & $apksigner verify --verbose --print-certs $candidateApk 2>&1
        $sigExit = $LASTEXITCODE
        $ErrorActionPreference = $prevEapSig
        if ($sigExit -ne 0) {
            throw "Assinatura Android inválida no APK candidato: $($sigOut | Out-String)"
        }
        $certLine = @($sigOut | ForEach-Object { "$_" } | Select-String '^Signer #\d+ certificate SHA-256 digest: ([0-9a-fA-F]{64})$')
        if ($certLine.Count -ge 1) {
            $signerSha = $certLine[0].Matches[0].Groups[1].Value.ToUpperInvariant()
        }
        $publishedApk = Join-Path $artifactsDir 'asbuildo-arm64.apk'
        if ((Test-Path -LiteralPath $publishedApk) -and !$AllowSignerRotation) {
            $prevEapPrev = $ErrorActionPreference
            $ErrorActionPreference = 'Continue'
            $prevOut = & $apksigner verify --verbose --print-certs $publishedApk 2>&1
            $prevExit = $LASTEXITCODE
            $ErrorActionPreference = $prevEapPrev
            if ($prevExit -eq 0) {
                $prevCert = @($prevOut | ForEach-Object { "$_" } | Select-String '^Signer #\d+ certificate SHA-256 digest: ([0-9a-fA-F]{64})$')
                if ($prevCert.Count -ge 1) {
                    $prevSha = $prevCert[0].Matches[0].Groups[1].Value.ToUpperInvariant()
                    if ($prevSha -ne $signerSha) {
                        throw "Rotação de certificado detectada ($prevSha -> $signerSha). Use -AllowSignerRotation se intencional."
                    }
                }
            }
        }
        Write-Host "[asbuildo-ota] Assinatura APK verificada via apksigner (Signer SHA-256: $signerSha)" -ForegroundColor Green
    }

    # 3. Promove artefato verificado e grava manifesto OTA unificado
    $finalApk = Join-Path $artifactsDir 'asbuildo-arm64.apk'
    Copy-Item -LiteralPath $candidateApk -Destination $finalApk -Force
    $apkSha256 = (Get-FileHash -LiteralPath $finalApk -Algorithm SHA256).Hash.ToLowerInvariant()
    $apkSize = (Get-Item -LiteralPath $finalApk).Length
    $commitSha = (& git -C $repoRoot rev-parse HEAD 2>$null)
    if ($commitSha) { $commitSha = $commitSha.Trim() } else { $commitSha = '' }

    $manifest = [ordered]@{
        version_code = $expectedVersionCode
        version_name = $expectedVersionName
        size_bytes = $apkSize
        sha256 = $apkSha256
        sha256_checksum = $apkSha256
        signer_sha256 = $signerSha
        published_at = [DateTime]::UtcNow.ToString('o')
        source_commit = $commitSha
        download_path = '/apk'
        download_url = '/apk'
    }
    $manifestJson = ($manifest | ConvertTo-Json -Depth 4)
    [System.IO.File]::WriteAllText((Join-Path $artifactsDir 'apk-info.json'), $manifestJson, [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Join-Path $artifactsDir 'asbuildo-arm64.manifest.json'), $manifestJson, [System.Text.UTF8Encoding]::new($false))

    Write-Host "[asbuildo-ota] APK pronto: $finalApk ($apkSize bytes, SHA-256: $apkSha256)" -ForegroundColor Green
} finally {
    Pop-Location
}
