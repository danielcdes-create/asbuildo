# Diretrizes de Validação, Build e Release — Asbuildo

Regras operacionais para reduzir o tempo de entrega e evitar contenção de CPU ou retrabalho de gates neste repositório.

## 1. Ordem dos Gates JS / TS / Docs

1. Rodar sempre **nesta ordem e sem concorrência pesada** antes dos testes lentos:
   ```powershell
   npm run format
   npm run pwa:build   # obrigatório se qualquer ativo PWA/UI mudou (regenera sw-precache.js)
   npm run check:fast  # pwa:check, eslint, prettier, checkJs e test:py (~30s)
   ```
2. Em seguida, rodar `npm run test:unit`, `npm run audit`, `npm run review` e `npm run probe`. Rodar `npm run coverage` sempre que houver alteração em `js/domain/`.
3. **Armadilhas recorrentes já mapeadas:**
   - Todo `aria-label` estático em `index.html` exige `data-i18n="..."` + `data-i18n-attr="aria-label"` + chave correspondente em `js/domain/i18n.js` (validado por `test/residual-gallery-i18n.test.js`).
   - Qualquer edição em `docs/GUIA-DE-CAMPO.md` exige regenerar o PDF via `npm run gen:guia-campo-pdf` (validado por `test/documentation-photo-alignment.test.js`).
   - Em `page.evaluate(...)` do Playwright, usar `window.getComputedStyle(...)` em vez de `getComputedStyle(...)` solto para satisfazer o `no-undef` do ESLint.

## 2. Playwright E2E Local Direcionado

- Por padrão em entregas de UI/mobile, **não** rodar toda a suíte E2E local (~265 testes / ~40 min) se a mudança for localizada.
- Executar somente as suítes Playwright diretamente ligadas às telas/fluxos alterados com `--test-concurrency=1` ou `2` (evita saturação e timeouts falsos no Chromium no Windows) + `test/rust-server-e2e.test.js` quando aplicável.
- Deixar a regressão E2E completa (`npm run test:e2e`) para o CI ou quando solicitada explicitamente.

## 3. Builds e Checks Rust sem Redundância

- **Nunca** rodar `cargo check` antes de `cargo clippy --all-targets`: o `clippy` já verifica tudo e evita uma compilação extra completa.
- Se a alteração for apenas em JS/CSS/HTML/Kotlin/docs (incluindo bump de versão sem mudança em `.rs`), evitar `cargo check`/`cargo clippy` completos no workspace inteiro e **não** rodar `cargo build --release -p asbuildo-server` no Windows (LTO `thin` leva ~14 min) só para o `rust-server-e2e.test.js` — usar `cargo build -p asbuildo-server` com `ASBUILDO_SERVER_BIN=target/debug/asbuildo-server.exe`.
- O binário de produção do servidor é exclusivamente o build estático Linux (`cargo zigbuild --release -p asbuildo-server --target x86_64-unknown-linux-musl`).

## 4. Sem Contenção de CPU no Windows

- **Nunca** executar `cargo`/`zigbuild`/`tauri` em paralelo com `npm run test:unit`, `coverage` ou suítes Playwright (disputa de CPU multiplica os tempos em 3×–5× e gera timeouts falsos no browser).
- **Nunca** executar `scripts/build-android.ps1` e `scripts/build-windows.ps1` ao mesmo tempo (ambos acessam `dist-tauri/` e `src-tauri/`).

## 5. Checklist de Versão, Commit, Build e Publicação

1. **Bump de versão** (preservando notas técnicas históricas):
   - `package.json`, `package-lock.json`, `Cargo.toml`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` (`version` + `versionCode`), `js/domain/appVersion.js`, `index.html`, `start-asbuildo.bat`, `README.md` e `docs/DOCUMENTACAO.md`.
2. **Commit limpo antes dos builds finais:**
   - Commitar e revisar `git status --short` **antes** de rodar `build-android.ps1` e `build-windows.ps1`, garantindo `source_commit` preenchido nos manifestos OTA. **Nunca** passar `-AllowSignerRotation`.
3. **Builds finais em sequência:**
   1. `cargo zigbuild --release -p asbuildo-server --target x86_64-unknown-linux-musl`
   2. `npm run vps:pack`
   3. `powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1`
   4. `powershell -ExecutionPolicy Bypass -File scripts/build-windows.ps1`
4. **Push e tag explícita:**
   - `git push origin master && git push origin vX.Y.Z` (`--follow-tags` não envia tags leves).
5. **Deploy VPS & canal OTA:**
   - Usar script Python (lendo `ASBUILDO_VPS_SSH` via `scripts.proxy_to_vps` sem exibir credenciais e sem `$()` dentro de strings PowerShell com aspas duplas).
   - Fazer backup prévio de `/opt/asbuildo/apk/` antes de publicar os 6 artefatos (`.apk`, `.exe`, `apk-info.json`, `exe-info.json`, `*.manifest.json`) e validar `/api/health`, `/api/apk/info`, `/api/exe/info` e `HEAD /apk`.
6. **GitHub Release:**
   - Publicar/atualizar via `gh release create` ou `gh release upload ... --clobber` com os 6 artefatos de `artifacts/`.
