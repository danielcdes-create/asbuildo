# D-S5 — Plano: Sync LAN multi-dispositivo

**Status:** 📎 **ANEXO TÉCNICO** do plano vigente — não implementado; **não** é roadmap paralelo.  
**Plano aberto (dono da prioridade):** [PLANO-VIGENTE.md §2](./PLANO-VIGENTE.md#2-d-s5--sync-lan-multi-dispositivo-único-item-de-feature-planejado).  
**Decisão de produto:** 2026-07-24 — opção **sync LAN** (não sync-por-arquivo puro; não nuvem).  
**Backlog:** [DIVIDAS-RESIDUAIS.md](./DIVIDAS-RESIDUAIS.md)

**Nota (2026-07-26) — não confundir com o "modo LAN" já implementado:** um recurso menor e independente foi implementado em `scripts/dev-server.mjs` (`ASBUILDO_ALLOW_LAN=1`) que resolve só a metade "abrir o app de outro dispositivo" deste plano — sem token, sem sync, sem `.asbuildo-data/`, sem rotas `/api/sync/*`. Ele libera estáticos + `/api/health` pra LAN quando ligado (a sessão vive só no `localStorage` do próprio celular, sem precisar sincronizar nada com o PC). Este documento continua descrevendo o D-S5 completo (push/pull, merge, token, dois dispositivos editando a mesma sessão) — isso **não** está implementado; se for construído, deve reaproveitar o flag `ASBUILDO_ALLOW_LAN`/`isAllowedGeneralPeer` já existente em vez de duplicar a lógica de portão.

**Atualização (2026-08-01) — `/api/ai/*` e `/api/session` deixaram de ser loopback-only:** o princípio "não negociável" original (seção "Segurança" abaixo, escrito pensando no D-S5 completo com token de sync) previa manter essas duas rotas sempre restritas a loopback, mesmo com o modo LAN ligado, para nunca expor a chave xAI pela rede. O usuário pediu explicitamente para remover essa restrição no modo LAN — uso pessoal, rede própria, sem outros usuários — e ela foi removida (`scripts/dev-server.mjs`, o portão estrito virou `isAllowedGeneralPeer` em vez de `isLoopbackAddress` puro). A chave xAI continua nunca sendo enviada ao browser (o proxy não a expõe em nenhuma resposta); o que mudou é que agora um peer da LAN pode *chamar* o proxy, não que a chave vaze. Isso **não** revoga o princípio para o D-S5 completo abaixo — se/quando o sync com token for implementado, a decisão de exigir token para `/api/sync/*` (e não só para `/api/ai/*`) permanece válida; reavaliar caso a caso.

> Este documento guarda o plano aprovado para implementação futura.  
> Multi-usuário realtime / CRDT / contas em nuvem permanecem **fora de escopo**.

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

## Segurança (não negociável)

- Default: `HOST=127.0.0.1` + rejeitar remote não-loopback (como hoje).
- LAN só se **ambas** as condições:
  - `ASBUILDO_SYNC_TOKEN` definido, comprimento ≥ 16
  - `HOST=0.0.0.0` (ou IP da máquina)
- `/api/ai/*` e emissão de cookie IA: **sempre** exigem peer loopback, mesmo com LAN ligado (não vazar chave xAI).
- `/api/sync/*`: exige header `Authorization: Bearer <token>` (ou `X-Asbuildo-Sync-Token`).
- Estáticos + `/api/health` + `/api/sync/*` acessíveis na LAN quando LAN ativo (para o PWA carregar no tablet).
- Pasta de dados fora do allowlist estático; `.asbuildo-data/` no `.gitignore`.

---

## Backend

Arquivos previstos:

- Novo: `scripts/sync-store.mjs` (fs puro, testável)
- Ajustes: `scripts/dev-server.mjs` (`createAsbuildoServer` / `startAsbuildoServer`)
- Env: `.env.example`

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

- Permitir `HOST` não-loopback **somente** com token válido.
- Substituir o `403` global de non-loopback por: permitir se `lanMode`, **exceto** paths `/api/ai` e `/api/session`.
- Log claro: `http://<ip>:5173` + aviso de token.

---

## Cliente

| Camada | Arquivo | Papel |
|--------|---------|--------|
| Domain | `js/domain/sessionSync.js` | helpers pull (`importSessionAsNew` vs merge no ativo) |
| Adapter | `js/app/adapters/networkAdapter.js` | fetch/put/delete sync + token |
| Controller | `js/app/controllers/libraryController.js` | `pushActiveToSync`, `pullFromSync({ mode })` |
| UI | `index.html` + `js/app/shell/domShell.js` | painel biblioteca |

UI prevista no painel biblioteca:

- campo token (guardado em `sessionStorage` key `asbuildo_sync_token_v1`)
- status sync (`/api/sync/status`)
- **Enviar ambiente ativo**
- **Puxar como novo** / **Puxar e mesclar no ativo**
- ajuda: abrir no tablet `http://IP:5173`, colar o mesmo token

Push: `buildSessionFile(session, { includePhoto: false })` por default; checkbox opcional “incluir fotos” com body cap explícito (ex. 8–16 MB).

---

## Testes previstos

- `test/sync-store.test.js` — CRUD disco em tmp dir
- Estender `test/dev-server-security.test.js`:
  - sem token: `HOST=0.0.0.0` falha; sync 503/401
  - com token: peer LAN pode `/api/sync/*` e estáticos; `/api/ai/*` ainda 403 de non-loopback
  - token errado → 401
- `test/session-sync.test.js` — push/pull merge preserva measures / `designMm`

---

## Checklist de implementação

1. Criar `scripts/sync-store.mjs` + `.asbuildo-data/` no `.gitignore`
2. Rotas `/api/sync/*` + `HOST`/token LAN; AI continua loopback-only
3. `sessionSync` + `networkAdapter` + `libraryController` + UI biblioteca
4. Testes sync-store, security LAN/token, merge pull
5. Fechar D-S5 em `DIVIDAS-RESIDUAIS.md` / `DOCUMENTACAO.md` + `.env.example`

---

## Fora de escopo (não expandir neste ID)

- Contas / login / nuvem
- WebSocket / sync realtime
- CRDT / OT
- Expor proxy xAI à LAN
- Planta/PDF certificado

---

*Quando D-S5 for implementado, marcar feito em DIVIDAS e mover este arquivo para “já resolvido” ou arquivar com nota de data.*
