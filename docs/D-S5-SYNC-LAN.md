# D-S5 — Sync LAN multi-dispositivo

**Status:** ✅ **Entregue 2026-08-31** (`0b2eb3c`); persistência Atlas + sync automático 2026-09-02; consolidado em Rust (`asbuildo-server` + `asbuildo-core`) e paridade Node em `v2.1.16` (01/12/2026).  
**Decisão de produto:** sync via `asbuildo-server` no PC ou na VPS privada Tailscale (não sync-por-arquivo puro; não Funnel).  
**Como usar no campo:** [GUIA-DE-CAMPO.md §2](./GUIA-DE-CAMPO.md) (ritual único) · [§3.6](./GUIA-DE-CAMPO.md) · [DOCUMENTACAO.md §7](./DOCUMENTACAO.md#sync-atlas-d-s5) · [MODELO-DADOS-MONGODB.md](./MODELO-DADOS-MONGODB.md).

**Não confundir com `ASBUILDO_ALLOW_LAN=1`:** esse flag só abre o PWA (estáticos + health + IA) na rede local. D-S5 é o push/pull de cômodos contra o servidor (`ASBUILDO_SYNC_TOKEN` ou identidade `Tailscale-User-Login`, MongoDB `asbuildo` ou `.asbuildo-data/`, `/api/sync/*`). O PWA e os apps nativos Tauri v2 sincronizam **sozinhos** quando alcançam o servidor. Reusa `is_allowed_general_peer` / `isAllowedGeneralPeer` — não há segundo portão de LAN.

**`/api/ai/*` na LAN e no Tailscale:** com `ALLOW_LAN=1`, um peer da rede local pode *chamar* o proxy xAI (uso pessoal, rede própria). A chave nunca vai ao browser. **Token-only** (sync sem `ALLOW_LAN`) **não** abre `/api/ai/*` nem `/api/session` por IP de LAN puro. **Tailscale Serve** chega por socket loopback + `Host: *.ts.net` com `Tailscale-User-Login` verificado pelo `tailscaled` local (recusando `Tailscale-Funnel-Request`), autenticando automaticamente a sessão `HttpOnly` e o Sync sem exigir colar token manualmente no aparelho (o token segue aceito via `Bearer` / `X-Asbuildo-Sync-Token` para LAN tradicional e apps nativos).

> Multi-usuário realtime / CRDT / contas em nuvem / Tailscale Funnel permanecem **fora de escopo**.

---

## Objetivo

Permitir que tablet/celular (WebAPK na URL Tailscale) sincronize cômodos com o `npm start` do PC, que grava no **Atlas** (`asbuildo`). `localStorage` é o caderno offline; online o app sobe ao gravar e baixa o que falta na Home. Merge manual via `sessionMerge`.

```mermaid
flowchart LR
  Phone[WebAPK_tablet_celular] -->|Bearer_token_Tailscale_HTTPS| DevServer
  PC[PC_browser] -->|Bearer_token| DevServer
  DevServer --> Atlas["MongoDB db asbuildo"]
  DevServer -.-> Disk[".asbuildo-data/ fallback"]
  Phone -->|localStorage| LocalA[caderno_offline]
  PC -->|localStorage| LocalB[caderno_offline]
```

---

## Decisão de arquitetura

| Escolha | Detalhe |
|---------|---------|
| Transporte | HTTP same-origin no PWA (origem Tailscale HTTPS / localhost) |
| Persistência remota | MongoDB `asbuildo` se `MONGO_URI`; senão pasta `.asbuildo-data/` |
| Auth | Token longo opt-in (`ASBUILDO_SYNC_TOKEN`) |
| Bind | Default loopback; `HOST=0.0.0.0` só com token ≥ 16 chars |
| Conflitos | Reusar `mergeSessionBodies` / `mergeImportedSession` (não CRDT) |
| Exclusão | `DELETE /api/sync/sessions/:id` + lápide local `asbuildo_sync_deleted_v1` — o pull **não** ressuscita cômodo apagado neste aparelho |
| Fotos | Push de medidas sem JPEG (`keepPhotoMeta`: ids ficam). Anotar/excluir sobe ou apaga `media` na hora. Checkbox da Home para forçar envio com foto (cap 8 MB / 16 MB) |

---

## Segurança (como shipped)

- Default: `HOST=127.0.0.1` + rejeitar remote não-loopback.
- Bind `0.0.0.0` se **`ALLOW_LAN=1` ou** token de sync ≥ 16.
- `/api/sync/*`: aceita:
  1. `Authorization: Bearer <token>` ou `X-Asbuildo-Sync-Token` (timing-safe);
  2. Identidade **Tailscale Serve** verificada pelo `tailscaled` local (`Tailscale-User-Login` em socket loopback + `Host: *.ts.net`, bloqueando `Tailscale-Funnel-Request`);
  3. Em modo confiável (`ASBUILDO_ALLOW_LAN=1`), sessão same-origin autenticada por cookie `HttpOnly; SameSite=Strict` (com renovação transparente via `/api/session` quando o PWA abre do cache offline).
  Sem token configurado no servidor: `GET /api/sync/status` → 200 `{ syncEnabled: false }`; outras rotas → 503. Não autorizado → 401.
- Token-only: estáticos + `/api/health` + `/api/sync/*` na LAN; `/api/ai/*` e `/api/session` **403** de non-loopback.
- `ALLOW_LAN=1`: também `/api/ai/*` e `/api/session` na LAN (decisão 2026-08-01). A chave xAI não sai do servidor.
- PUT: ID da URL tem de bater com `session.id`; body cap 8 MB (16 MB com `includePhoto=1`).
- Pasta `.asbuildo-data/` fora do allowlist estático e no `.gitignore`. IDs `^[A-Za-z0-9._-]{6,80}$`.

---

## Backend

Arquivos (servidor primário em Rust + harness Node de paridade em testes):

- `asbuildo-server/src/db.rs` + `asbuildo-server/src/mongo_docs.rs` + `asbuildo-server/src/disk_store.rs` + `asbuildo-server/src/routes/sync.rs` (produção em Rust Axum/Tokio)
- `scripts/sync-store.mjs` (fs puro Node, paridade em testes; fallback sem `MONGO_URI`)
- `scripts/mongo-store.mjs` + `scripts/mongo-documents.mjs` + `scripts/dev-server.mjs` (paridade DDL v7 e testes de contrato HTTP)
- `.env.example` (`ASBUILDO_SYNC_TOKEN`, `ASBUILDO_SYNC_DIR`, `MONGO_URI`, `MONGO_DB`)

Layout em disco (sem Mongo):

```
.asbuildo-data/
  library.json
  sessions/{id}.json   # envelope asbuildo-session-v1
```

Com `MONGO_URI`: database `asbuildo` com as 9 coleções do DDL v7 (`projects`, `sessions`, `media`, `mediaChunks`, `snapshots`, `catalog`, `sessionTombstones`, `sessionMutationGuards` e `measurementPhotoJobs`). Modelo: [MODELO-DADOS-MONGODB.md](./MODELO-DADOS-MONGODB.md). Sem URI: `.asbuildo-data/sessions/`, `snapshots/`, `catalog.json`.

### Rotas

| Método | Rota | Papel |
|--------|------|--------|
| GET | `/api/sync/status` | `{ ok, syncEnabled, lanMode, entryCount, listenHint }` |
| GET | `/api/sync/library` | índice remoto |
| GET | `/api/sync/snapshots` | lista de snapshots lean (Central de recuperação) |
| PUT | `/api/sync/snapshots/:id` | upsert de um snapshot |
| DELETE | `/api/sync/snapshots/:id` | apaga no store |
| GET | `/api/sync/catalog` | perfis personalizados |
| PUT | `/api/sync/catalog` | união por id (`updatedAt` vence no empate) |
| GET | `/api/sync/sessions/:id` | corpo (query `includePhoto=0` default) |
| PUT | `/api/sync/sessions/:id` | upsert (body = session file JSON, `expectedServerRevision`) |
| DELETE | `/api/sync/sessions/:id` | remove do store e grava tombstone central |
| GET | `/api/sync/sessions/:id/measurement-assets/:assetId` | download binário de foto cotada / croqui (`media` + `mediaChunks`) |
| PUT | `/api/sync/sessions/:id/measurement-assets/:assetId` | upload binário idempotente com verificação SHA-256 (até 16 MiB) |
| GET | `/api/sync/tuya-ble-credentials` | entrega credenciais locais da trena D9 Pro apenas a pares autenticados de Sync |

### Env

```env
ASBUILDO_SYNC_TOKEN=
MONGO_URI=
MONGO_DB=asbuildo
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
| Domain | `js/domain/sessionSync.js` | token em `localStorage` (migra `sessionStorage` legado) + `applyPulledSession` (novo vs merge) |
| Adapter | `js/app/adapters/networkAdapter.js` | fetch/put sync + headers Bearer / `X-Asbuildo-Sync-Token` |
| Controller | `js/app/controllers/libraryController.js` | `pushActiveToSync`, `pullFromSync`, **`syncOnlineNow`** (auto) |
| UI | `index.html` + `js/app/shell/libraryUi.js` | `⚙ Ajustes` → **Sincronização** |

UI de Sincronização (`#sync-lan-panel` em `⚙ Ajustes`):

- campo token (`localStorage` `asbuildo_sync_token_v1`; dispensável em HTTPS via Tailscale Serve com `Tailscale-User-Login`, ou colado **uma vez** em LAN tradicional)
- **sync automático:** ao gravar (debounce 1,5 s, medidas sem JPEG — `keepPhotoMeta` preserva ids em `media`), ao abrir a Home, ao voltar online / ao app voltar ao primeiro plano
- **Anotar / Excluir / Croqui Imagine**: sincroniza ou apaga a mídia correspondente (`media` / `measurement-assets`)
- **Conferir status** + seletor de ambientes remotos
- **Enviar** / **Puxar como novo** / **Puxar e mesclar** — forçar; checkbox **Incluir fotos** (off no automático de medidas)

Push: `buildSessionFile(session, { includePhoto, keepPhotoMeta: !includePhoto })`. Sem bytes, o store **não** apaga JPEGs ainda referenciados. Cap 8–16 MB com mídia. Launcher: `start-asbuildo.bat` deixa a janela **visível** (não minimizar).

---

## Testes

- `test/sync-store.test.js` — CRUD disco em tmp dir
- Estender `test/dev-server-security.test.js`:
  - sem token: `HOST=0.0.0.0` falha; sync 503/401
  - com token: peer LAN pode `/api/sync/*` e estáticos; `/api/ai/*` ainda 403 de non-loopback
  - token errado → 401
- `test/session-sync.test.js` — push/pull merge; `syncOnlineNow` puxa ausentes com o mesmo id
- `test/mongo-documents.test.js` / `test/mongo-store.test.js` — split foto fora do body; CRUD in-memory; `keepPhotoMeta` não apaga mídia; exclusão no meta prune no Atlas; roundtrip Pro (`proSequence` + canto direita); `putSession` sem `libraryMeta` preserva `projectId`; troca de obra reconstrói os dois `projects`

---

## Checklist de implementação

1. ~~Criar `scripts/sync-store.mjs` + `.asbuildo-data/` no `.gitignore`~~
2. ~~Rotas `/api/sync/*` + `HOST`/token LAN; AI continua loopback-only (token-only; ALLOW_LAN não revogado)~~
3. ~~`sessionSync` + `networkAdapter` + `libraryController` + UI biblioteca (Home)~~
4. ~~Testes sync-store, security LAN/token, merge pull~~
5. ~~Documentar contrato em `CONTRATOS-OPERACIONAIS.md` / `DOCUMENTACAO.md` + `.env.example`~~

---

## Fora de escopo (não expandir neste ID)

- Contas / login / nuvem
- WebSocket / sync realtime
- CRDT / OT
- Expor proxy xAI à LAN **só com o token de sync** (continua exigindo `ALLOW_LAN`)
- Planta/PDF certificado

---

*Feito 2026-08-31: rotas + disco. 2026-09-02: Atlas `asbuildo`, token em `localStorage`, sync automático, atalho com logs visíveis. Anotar/excluir (qualquer modo) sobe ou apaga `media`; sync de medidas usa `keepPhotoMeta` (não limpa JPEG restante). Cap 8 MB (16 MB com mídia).*
