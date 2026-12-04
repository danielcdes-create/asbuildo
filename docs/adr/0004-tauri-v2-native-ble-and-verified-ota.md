# ADR 0004: Aplicativos Nativos Tauri v2, BLE Direto e Canal OTA Verificado

- **Status:** Aceito
- **Data:** 2026-12-04

## Contexto

Em campo, depender exclusivamente do navegador móvel impõe limitações de Web Bluetooth, barra de endereço ocupando área útil, risco de evicção de armazenamento pelo sistema operacional e atrito de atualização manual.

## Decisão

1. Empacotar o mesmo frontend verificado em aplicativos nativos **Tauri v2 + Rust** para Windows (`x64` `.exe` com WinRT BLE GATT) e Android (`arm64-v8a` `.apk`, `minSdk 26` / `targetSdk 36`, ponte Kotlin `AsbuildoAndroidBridge` para GATT BLE da trena Mileseey D9 Pro, `PrintManager` e `MediaStore`).
2. Persistir dados localmente via `NativeLocalStore` em Rust (escrita *write-temp-fsync-rename*, quarentena de corrupção, geração monotônica `wipe_generation` contra ressurreição TOCTOU pós-wipe e `android:allowBackup="false"` no manifesto Android).
3. Operar atualizações OTA sobre HTTPS na malha privada Tailscale (`/api/apk/info`, `/apk`, `/api/exe/info`, `/exe`) validando tamanho exato, hash `SHA-256` de 64 dígitos hexadecimais (com proteção anti-TOCTOU entre consulta e download) e continuidade do certificado oficial de assinatura Android (`SHA-256: 6622...900B`).

## Consequências

- **Positivas:** Tela cheia imersiva real sem Chrome, conexão BLE direta e estável com a trena D9 Pro e atualização OTA auditável ponta a ponta.
- **Trade-offs:** Releases exigem árvore Git limpa e keystore oficial presente na estação de build antes da promoção dos artefatos.
