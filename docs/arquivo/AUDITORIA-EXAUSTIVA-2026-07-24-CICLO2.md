# Auditoria exaustiva — ciclo 2 (2026-07-24)

Canvas Cursor: `auditoria-exaustiva-2026-07-24-ciclo2` (abrir ao lado do chat).  
Precedente: [AUDITORIA-FINAL-2026-07-24.md](./AUDITORIA-FINAL-2026-07-24.md).

## Veredito

**APTO COM RESSALVAS** para uso de campo via `npm start` (loopback).

| Severidade | Contagem |
|------------|----------|
| Critical / High | **0** |
| Medium abertos | **3** (import sem teto; Prettier/CI; i18n runtime) |
| Low / Info | a11y landmarks, god-files domínio, merge mídia, metadados não-JPEG, cookie Secure, D-S5 / campo |

Ciclo anterior fechou **PRIV-EXIF**, **PWA-FLAKE**, **NET-CRED**. Este ciclo confirma mitigação e aprofunda gaps de processo, a11y e trust boundary de import.

## Gates (esta passagem)

| Comando | Resultado |
|---------|-----------|
| `npm run lint` | OK (max-warnings 0) |
| `npm run typecheck` | OK |
| `npm run audit` | FAIL=0 WARN=0 INFO=2 |
| `npm run review` | FAIL=0 OK=59 |
| `npm run probe` | OK (domain=30 · shell≈11 KB) |
| `npm run coverage` | lines **85.79%** · branches **67.82%** · functions **89.62%** |
| `npm test` | **495/495** pass (incl. PWA E2E) |
| `npm run pwa:check` | Falhou stale → **corrigido** com `pwa:build` (`562b5be380c54cfc`, 106 assets) |
| `npm run format:check` | **FAIL** — 89 ficheiros fora do estilo |

## Delta vs auditoria final (mesmo dia)

| ID | Antes | Agora |
|----|-------|-------|
| PRIV-EXIF | aberto Medium | **Mitigado** (confirmado) |
| PWA-FLAKE | aberto Low | **Mitigado** (495/495) |
| NET-CRED | aberto Low | **Mitigado** (confirmado) |
| PWA-PRECACHE | — | Stale de novo → regenerado nesta auditoria |
| IMP-SIZE | — | **Novo Medium** |
| FMT-01 | tooling “feito” | **Novo Medium** (enforcement ausente) |
| I18N-RT / A11Y-* | parcial | Elevados a achados acionáveis |

## Achados

### Medium

| ID | Achado | Evidência |
|----|--------|-----------|
| **IMP-SIZE** | ~~Import sem teto~~ | **Mitigado**: `MAX_SESSION_IMPORT_BYTES` (12 MB) + regressão |
| **FMT-01** | ~~Prettier sem CI~~ | **Mitigado**: `npm run format` + `format:check` no CI |
| **I18N-RT** | ~~Runtime PT hardcoded no guia~~ | **Mitigado (núcleo)**: `guideView`/`lang`/chrome; residual possível em handlers |

### Low

| ID | Achado | Nota |
|----|--------|------|
| **A11Y-LAND** | Sem `<main>` / skip-link | `index.html` header + cards |
| **A11Y-CAMPO** | Plano móvel/leitor não executado | [PLANO-VALIDACAO-CAMPO-A11Y.md](./PLANO-VALIDACAO-CAMPO-A11Y.md) |
| **A11Y-ARIA** | Labels de info-tip truncados | **Corrigido nesta auditoria** (3 `aria-label` em `index.html`) |
| **MERGE-MEDIA** | `pickPhotoList` não aplica `isSafeImageDataUrl` | [`sessionMerge.js`](../js/domain/sessionMerge.js) — depende de hydrate prévio |
| **PRIV-META** | Strip EXIF só JPEG APP1–15; COM/PNG/restore legado | Residual pós-PRIV-EXIF; hydrate não chama `sanitizeSessionMedia` |
| **GOD-DOM** | Domínio concentrado | `session.js` ~1481 · `guide.js` ~1162 · `sessionLibrary.js` ~883 |
| **TS-PARTIAL** | `@ts-check` só em 4 módulos domain | Session / merge / settings / designCompare |
| **COOKIE** | Cookie IA sem `Secure` | Esperado em HTTP localhost |
| **SSRF-OPTIN** | Base xAI custom ampla se `ASBUILDO_ALLOW_CUSTOM_XAI_BASE=1` | Default pinado `api.x.ai` seguro |

### Info / consciente

| ID | Nota |
|----|------|
| **D-S5** | Sync LAN — só plano; válido e não implementado |
| **PWA-AI** | `aiConfig`/`xaiClient` fora do precache — correto (servidor) |
| **ARCH** | Composition root + shell split (~261 L orquestrador) sólido |
| **SCHEMA** | Envelope ficheiro v1 + corpo `sessionSchemaVersion=2` (`designMm`) — intencional |

## Controles que passam (amostra)

- Dev-server: loopback-only, same-origin, cookie HttpOnly+Strict, rate 30/min, body 5 MB, allowlist+realpath, proxy xAI só data URLs
- Mídia: MIME+magic+750 KB; captura → JPEG; import → `sanitizeSessionMedia`; pipeline `credentials: 'same-origin'`
- XSS: galeria DOM-safe; `escapeHtml` em painéis; SW não cacheia `/api/*`
- Chave IA só no Node; export omite fotos por padrão
- Coverage domain acima do gate; 495 testes verdes

## Ações feitas nesta auditoria

1. Regenerado `sw-precache.js` (`npm run pwa:build`) — `pwa:check` verde
2. Corrigidos 3 `aria-label` truncados em `index.html` (A11Y-ARIA)

## Dívidas conscientes (inalteradas na essência)

Ver [DIVIDAS-RESIDUAIS.md](../DIVIDAS-RESIDUAIS.md):

1. Validação campo a11y (plano) — **P1 sugerido**
2. **D-S5** sync LAN — P3 / sob pedido

## Próximos passos sugeridos (não bloqueantes)

1. Landmarks (`<main>`, skip-link) + executar plano de campo a11y
2. **MERGE-MEDIA** / sanitize no hydrate (defesa em profundidade)
3. i18n residual em `guideHandlers` / `libraryUi` / `aria-label` HTML sob pedido
4. Partir god-files de domínio e alargar `@ts-check` sob pedido

---

*Auditoria estática + gates + revisão segurança/ARCH/a11y. Não substitui validação humana em leitor de tela / aparelho físico.*
