# D-S5 — Sync LAN multi-dispositivo

**Status:** ✅ **Entregue 2026-08-31** (`0b2eb3c`) — anexo técnico do [PLANO-VIGENTE.md §2](./PLANO-VIGENTE.md#2-d-s5--sync-lan-multi-dispositivo-único-item-de-feature-planejado) (fechado).  
**Decisão de produto:** 2026-07-24 — sync LAN (não sync-por-arquivo puro; não nuvem).  
**Como usar no campo:** [GUIA-DE-CAMPO.md §3.6](./GUIA-DE-CAMPO.md) · [DOCUMENTACAO.md §7](./DOCUMENTACAO.md#sync-lan-d-s5).

**Não confundir com `ASBUILDO_ALLOW_LAN=1`:** esse flag só abre o PWA (estáticos + health) na rede — cada browser continua com o próprio `localStorage`. D-S5 é o push/pull de cômodos contra o PC (`ASBUILDO_SYNC_TOKEN`, `.asbuildo-data/`, `/api/sync/*`). Reusa `isAllowedGeneralPeer` — não há segundo portão de LAN.

**`/api/ai/*` na LAN (2026-08-01):** com `ALLOW_LAN=1`, um peer da rede pode *chamar* o proxy xAI (uso pessoal, rede própria). A chave nunca vai ao browser. **Token-only** (sync sem `ALLOW_LAN`) **não** abre `/api/ai/*` nem `/api/session`. `/api/sync/*` sempre exige o token.

> Multi-usuário realtime / CRDT / contas em nuvem / Tailscale Funnel permanecem **fora de escopo**.

---

## Objetivo

Permitir que tablet/celular (ou segundo PC) na **mesma rede local** puxe e empurre ambientes de levantamento contra o `npm start` do PC de campo, com merge determinístico via `sessionMerge` já existente.

```mermaid
flowchart LR
  Phone[Tablet_ou_PC_B] -->|Bearer_token| DevServer
  PC[PC_A_browser] -->|Bearer_token| DevServer
  DevServer --> Disk[".asbuildo-data/"]
  Phone -->|mergeSessionBodies| LocalA[localStorage_phone]
  PC -->|mergeSessionBodies| LocalB[localStorage_PC]
```

---

## Decisão de arquitetura

| Escolha | Detalhe |
|---------|---------|
| Transporte | HTTP same-origin no PWA apontando ao host LAN |
| Persistência remota | Pasta em disco no PC servidor (não banco) |
| Auth | Token longo opt-in (`ASBUILDO_SYNC_TOKEN`) |
| Bind | Default loopback; `HOST=0.0.0.0` só com token ≥ 16 chars |
| Conflitos | Reusar `mergeSessionBodies` / `mergeImportedSession` (não CRDT) |
| Fotos | Push sem mídia por default; opção com fotos + body cap |

---

## Segurança (como shipped)

- Default: `HOST=127.0.0.1` + rejeitar remote não-loopback.
- Bind `0.0.0.0` se **`ALLOW_LAN=1` ou** token de sync ≥ 16.
- `/api/sync/*`: `Authorization: Bearer <token>` ou `X-Asbuildo-Sync-Token` (timing-safe). Sem token no servidor: `GET /api/sync/status` → 200 `{ syncEnabled: false }`; outras rotas → 503. Token errado → 401.
- Token-only: estáticos + `/api/health` + `/api/sync/*` na LAN; `/api/ai/*` e `/api/session` **403** de non-loopback.
- `ALLOW_LAN=1`: também `/api/ai/*` e `/api/session` na LAN (decisão 2026-08-01). A chave xAI não sai do servidor.
- PUT: ID da URL tem de bater com `session.id`; body cap 8 MB (16 MB com `includePhoto=1`).
- Pasta `.asbuildo-data/` fora do allowlist estático e no `.gitignore`. IDs `^[A-Za-z0-9._-]{6,80}$`.

---

## Backend

Arquivos:

- `scripts/sync-store.mjs` (fs puro, testável)
- `scripts/dev-server.mjs` (`createAsbuildoServer` / `startAsbuildoServer`)
- `.env.example` (`ASBUILDO_SYNC_TOKEN`, `ASBUILDO_SYNC_DIR`)

Layout em disco:

```
.asbuildo-data/
  library.json
  sessions/{id}.json   # envelope asbuildo-session-v1
```

### Rotas

| Método | Rota | Papel |
|--------|------|--------|
| GET | `/api/sync/status` | `{ ok, syncEnabled, lanMode, entryCount, listenHint }` |
| GET | `/api/sync/library` | índice remoto |
| GET | `/api/sync/sessions/:id` | corpo (query `includePhoto=0` default) |
| PUT | `/api/sync/sessions/:id` | upsert (body = session file JSON) |
| DELETE | `/api/sync/sessions/:id` | remove do store |

### Env

```env
ASBUILDO_SYNC_TOKEN=
HOST=127.0.0.1
ASBUILDO_SYNC_DIR=.asbuildo-data
```

Comportamento do servidor:

- `HOST` não-loopback só com `ALLOW_LAN` **ou** token válido; senão lança.
- Portão geral: `isAllowedGeneralPeer(..., syncLanMode)` (`lanMode || token`).
- Extra: `/api/ai/*` e `/api/session` ainda exigem `lanMode` (`ALLOW_LAN`).
- Log: IPs RFC 1918 + `D-S5 sync LAN ligado`.

---

## Cliente

| Camada | Arquivo | Papel |
|--------|---------|--------|
| Domain | `js/domain/sessionSync.js` | token em `sessionStorage` + `applyPulledSession` (novo vs merge) |
| Adapter | `js/app/adapters/networkAdapter.js` | fetch/put sync + headers Bearer / `X-Asbuildo-Sync-Token` |
| Controller | `js/app/controllers/libraryController.js` | `pushActiveToSync`, `pullFromSync({ mode })` |
| UI | `index.html` + `js/app/shell/libraryUi.js` | Home → **Sync na LAN** |

UI na Home (`#sync-lan-panel`):

- campo token (`sessionStorage` `asbuildo_sync_token_v1`)
- **Conferir status** (`/api/sync/status`) + select de ambientes no PC
- **Enviar ambiente ativo**
- **Puxar como novo** / **Puxar e mesclar no ativo**
- checkbox **Incluir fotos** (off por padrão)

Push: `buildSessionFile(session, { includePhoto: false })` por default; opt-in com cap 8–16 MB.

---

## Testes

- `test/sync-store.test.js` — CRUD disco em tmp dir
- Estender `test/dev-server-security.test.js`:
  - sem token: `HOST=0.0.0.0` falha; sync 503/401
  - com token: peer LAN pode `/api/sync/*` e estáticos; `/api/ai/*` ainda 403 de non-loopback
  - token errado → 401
- `test/session-sync.test.js` — push/pull merge preserva measures / `designMm`

---

## Checklist de implementação

1. ~~Criar `scripts/sync-store.mjs` + `.asbuildo-data/` no `.gitignore`~~
2. ~~Rotas `/api/sync/*` + `HOST`/token LAN; AI continua loopback-only (token-only; ALLOW_LAN não revogado)~~
3. ~~`sessionSync` + `networkAdapter` + `libraryController` + UI biblioteca (Home)~~
4. ~~Testes sync-store, security LAN/token, merge pull~~
5. ~~Fechar D-S5 em `DIVIDAS-RESIDUAIS.md` / `DOCUMENTACAO.md` + `.env.example`~~

---

## Fora de escopo (não expandir neste ID)

- Contas / login / nuvem
- WebSocket / sync realtime
- CRDT / OT
- Expor proxy xAI à LAN **só com o token de sync** (continua exigindo `ALLOW_LAN`)
- Planta/PDF certificado

---

*Feito 2026-08-31: DIVIDAS / PLANO-VIGENTE / DOCUMENTACAO atualizados. Fotos off por default; cap 8 MB (16 MB com mídia).*
