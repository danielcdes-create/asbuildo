# Changelog

Todas as mudanças relevantes deste projeto são documentadas neste arquivo.

O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o versionamento segue [Semantic Versioning](https://semver.org/lang/pt-BR/).

## [2.2.0] - 2026-12-04

### Security
- **Proteção contra DNS Rebinding e CSRF cross-site (`AUDIT-03`):** validação estrita do cabeçalho `Host` em todas as rotas HTTP (`loopback`, IP literal RFC 1918 apenas em modo LAN ou FQDN `.ts.net` válido) e restrição da exceção `Sec-Fetch-Mode: navigate` cross-site exclusivamente a `GET`/`HEAD`.
- **Endurecimento de autenticação Tailscale Serve (`AUDIT-04`):** validação RFC 1123 de `>= 4` rótulos em `*.ts.net`, bloqueio de `X-Forwarded-For` proveniente de IPs fora de loopback/CGNAT Tailscale e suporte a pinning opcional via `ASBUILDO_TAILSCALE_HOST` e `ASBUILDO_TAILSCALE_ALLOWED_USERS`.
- **Rate limit anti-força-bruta e isolamento de cookies (`AUDIT-11`):** eliminação de evasão por cookies múltiplos em `rate_limit_subject_key_verified`, teto rígido de `2048` buckets ativos e aplicação de `429 Too Many Requests` sobre falhas `401` repetidas em `/api/sync/*`.
- **Privacidade Android, ponte Tauri e CSP (`AUDIT-09`, `AUDIT-15`):** `android:allowBackup="false"` e `android:fullBackupContent="false"` em `AndroidManifest.xml`, regras `-keep` para `AsbuildoAndroidBridge` no R8/ProGuard, remoção de `relatorio-ativo.html` efêmero em disco, teto de `32 MiB` em `NativeHttpBridge::execute`, `<meta http-equiv="Content-Security-Policy">` no relatório HTML ilustrado, `frame-ancestors 'none'; form-action 'self'` em `tauri.conf.json` e bloqueio de worktree Git suja por padrão em `scripts/build-android.ps1`.
- **Privacidade e governança em IA (`AUDIT-08`, `AUDIT-12`, `AUDIT-18`):** remoção losslessly de metadados EXIF/tEXt antes do envio de fotos cotadas ao xAI Imagine, bloqueio de fotos marcadas com `syncExcluded`, anonimização de `workName` quando sem consentimento prévio de fotos + `loadSyncToken()` antes de `/api/ai/diagnostics`, cláusula explícita anti-*prompt-injection* e sanitização de URLs em erros de rede upstream (`without_url()`).
- **Supply chain CI/CD e governança de pacotes (`AUDIT-19`, `AUDIT-21`):** pinagem de todas as GitHub Actions por SHA completo de commit, filtro `event == "push"` na deduplicação de artefatos de release e `publish = false` em todos os crates Cargo.

### Fixed
- **Preservação integral de fotos em conflitos `409 VERSION_CONFLICT` (`AUDIT-01`):** `putSyncSession` passa a buscar `?includePhoto=1` sob `withSessionCookieRefresh` e aplicar `mediaSyncMode: 'merge'` no retry, impedindo poda acidental de fotos enviadas por outro dispositivo e mantendo `syncBases` íntegro.
- **Fim do loop infinito de re-upload em `measurementPhotoController.resumePending()` (`AUDIT-02`):** preservação de estados terminais (`failed`) gravados no IndexedDB, classificação terminal para erros definitivos (`4xx`, `404`/`410`, foto removida ou limite de versões) e guarda contra exclusão concorrente.
- **Recuperação pós-restart e proteção contra OOM na fila de fotos cotadas (`AUDIT-05`, `AUDIT-06`):** leitura de corpo serializada sob `media_upload_gate`, teto de fila pendente (`429`), reconciliação de jobs pré-restart (`sending -> outcome_unknown` removendo `.source`, prazos `ready` restaurados e retomada de `queued` sem deadlock `409`) e escrita atômica de `.result`.
- **Integridade referencial e índices no MongoDB Atlas (`AUDIT-07`, `AUDIT-13`, `AUDIT-14`):** correção do fallback de exclusão em `projects` de `"rooms.id"` para `"rooms.sessionId"` com índice dedicado (`projects_room_sessionId`), índice composto `snapshots_active_saved`, índice TTL de 7 dias em `sessionMutationGuards`, projeção enxuta `{ assetId: 1, sha256: 1 }`, limite de `200` perfis customizados (`256 KiB`), bloqueio de colisão case-insensitive NTFS em disco, limpeza de rasters em snapshots locais e correção de 3 fatias UTF-8 em Rust.
- **Transições de estado, Modo Sol WCAG e acessibilidade (`AUDIT-10`, `AUDIT-16`, `AUDIT-17`, `AUDIT-20`):** guardas de `wipeEpoch` em `pushActiveToSync`/`pullFromSync`/timers e geração atômica `save_config_if_unwiped` em `NativeLocalStore`, hidratação `camelCase` de `syncToken` na ponte Tauri, vínculo correto de `setup_photos` via `resolveActiveGuideStep`, contraste WCAG AA no Modo Sol (`var(--warn)` / `var(--danger)` e `--state-na: #8494ab`), alvos táteis `>= 44px`, `aria-labelledby` em `promptDialog`, travas *double-submit* em Sync/Backup/OTA e ancoragem de `/api/` ao escopo do Service Worker.

### Added
- Documentação arquitetural e operacional consolidada: `LICENSE`, `CHANGELOG.md`, `docs/architecture.md`, `docs/runbook.md`, ADRs `0001`–`0004` em `docs/adr/` e relatório completo de auditoria adversarial `docs/audit/2026-12-04.md`.

## [2.1.19] - 2026-12-04

### Fixed
- Propagação integral de revisão técnica aprovada e liberação para fabricação (`frozen` + `technicallyVerified: true`) em `cad-bim.json`, `relatorio.txt`, `conferencia-do-levantamento.txt` e PDF (`NT-ASB-ENG-2026-12-03`).
- Preservação sub-milimétrica (`0,4 mm`) na lista de corte, persistência de `aiDiagnostics` pós-aprovação administrativa e omissão coerente de `planta.dxf` quando dispensada pelo escopo.

## [2.1.18] - 2026-12-04

### Changed
- Padronização de seções recolhíveis (`Progressive Disclosure`) iniciando fechadas por padrão em todas as sub-abas de `3 · Revisar`, com isolamento de botões de ajuda `i` e preservação de estado aberto durante interações internas.

## [2.1.17] - 2026-12-03

### Changed
- Opcionalidade canônica de refinamentos geométricos (`plumb`, diagonais, malha `3×3`, regularidade e nível de apoio), detecção de divergência sistemática de diagonais (`geometric_mismatch`) e separação entre `Pendências` e `Alertas` na Revisão (`NT-ASB-ENG-2026-12-01` Rev. 2).

## [2.1.16] - 2026-12-01

### Changed
- Auditoria profunda de higiene estática em Rust/Tauri/Frontend: cobertura `@ts-check` estrita ampliada, regras ESLint elevadas a erro, unificação `asbuildo_core::tuya_ble` e remoção de artefatos transitórios.
