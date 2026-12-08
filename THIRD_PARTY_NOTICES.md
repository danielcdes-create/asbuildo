# Avisos de Software de Terceiros (Third-Party Open-Source Notices)

Este documento relaciona componentes de código aberto de terceiros distribuídos junto com o **Asbuildo** (PWA web, aplicativo desktop Windows `.exe` e aplicativo Android `.apk`), em cumprimento às respectivas licenças. As cláusulas proprietárias de `LICENSE` aplicam-se exclusivamente ao código original da Asbuildo Engineering e **não** restringem seus direitos sobre as bibliotecas abaixo.

---

## 1. `heic-to` (`libheif` WebAssembly / ESM) — GNU LGPL-3.0-or-later

- **Componente:** `heic-to` versão `1.5.2` (`assets/vendor/heic-to.js`, bundle `dist/csp/heic-to.js` sem modificações)
- **Finalidade:** Decodificação sob demanda (lazy dynamic `import()`) de imagens `.heic` / `.heif` no cliente (`js/domain/photo.js`)
- **Licença:** GNU Lesser General Public License v3.0 ou posterior (`LGPL-3.0-or-later`)
- **Textos integrais das licenças (LGPL-3.0 §4b):**
  - GNU LGPL v3.0: `assets/vendor/heic-to.LICENSE`
  - GNU GPL v3.0: `assets/vendor/gpl-3.0.LICENSE`
- **Código-Fonte Correspondente (Corresponding Source — LGPL-3.0 §4d):**
  - Repositório upstream `heic-to`: https://github.com/hoppergee/heic-to (tag `v1.5.2`)
  - Repositório upstream `libheif`: https://github.com/strukturag/libheif
  - Pacote exato fixado em `package-lock.json` (`node_modules/heic-to@1.5.2`): para reproduzir o arquivo idêntico, execute `npm ci` e copie `node_modules/heic-to/dist/csp/heic-to.js` para `assets/vendor/heic-to.js`.

### Como substituir ou revincular uma versão modificada de `heic-to` (LGPL-3.0 §4d1 / §4e)

O Asbuildo consome `heic-to` exclusivamente como módulo JavaScript ESM dinâmico em tempo de execução (`await import('../../assets/vendor/heic-to.js')`), exportando `isHeic(file)` e `heicTo({ blob, type, quality })`:

1. **No servidor web / PWA / código-fonte:** substitua `assets/vendor/heic-to.js` pela sua build compatível de `heic-to` (mantendo as exportações ESM `isHeic` e `heicTo`) e regenere o manifesto do Service Worker com `npm run pwa:build`.
2. **Em pacotes Tauri (`.exe` Windows / `.apk` Android):** os ativos de frontend em `dist-tauri/assets/vendor/heic-to.js` são empacotados sem ofuscação de interface; para reempacotar com uma versão modificada de `heic-to.js`, substitua `assets/vendor/heic-to.js` e execute `node scripts/stage-tauri-dist.mjs` seguido do build Tauri correspondente (`cargo tauri build` / `cargo tauri android build`).

---

## 2. Fonte Tipográfica `Figtree` — SIL Open Font License 1.1 (`OFL-1.1`)

- **Componente:** `Figtree` Variable Font (`wght 400..800`, `assets/fonts/figtree-latin.woff2` e `assets/fonts/figtree-latin-ext.woff2`), projetada por Erik Kennedy.
- **Finalidade:** Tipografia de interface e numerais tabulares offline-first do sistema visual *Asbuildo — Breeze* (`css/styles.css`).
- **Licença:** SIL Open Font License 1.1 (`OFL-1.1`, sem Nome de Fonte Reservado restritivo à distribuição web/app).
- **Texto integral da licença:** `assets/fonts/Figtree.LICENSE` (repositório upstream: https://github.com/erikdkennedy/figtree / https://github.com/google/fonts/tree/main/ofl/figtree).
