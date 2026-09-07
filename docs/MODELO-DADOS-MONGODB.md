# Modelo de dados MongoDB — Asbuildo

**Cluster:** o mesmo Atlas do Cruzeiro (`cluster0.pjepk.mongodb.net`).  
**Database:** `asbuildo` — **não** `aic_cruzeiro`. Coleções e validadores são só deste produto.  
**Credencial:** `MONGO_URI` + `MONGO_DB=asbuildo` no `asbuildo/.env` (gitignored). A URI não entra no git.

O PWA é **offline-first com sync online**: cada aparelho trabalha no `localStorage` (caderno de campo). Quando o WebAPK alcança o `npm start` (Tailscale HTTPS), o app **sobe e baixa sozinho** para o Atlas (`syncOnlineNow` ao gravar, ao abrir a Home, ao voltar online). O browser **nunca** fala com o Atlas — só o Node, via `/api/sync/*` e o token D-S5. Sem o PC no atalho, o cômodo fica no aparelho e sincroniza na próxima vez que o servidor responder.

---

## Consultas que o modelo atende

| Tela / API | Query | Onde mora |
|------------|--------|-----------|
| Home (lista obras/cômodos) | `sessions.find({}, { body: 0 }).sort({ updatedAt: -1 })` | índice no próprio documento de sessão + resumo em `projects.rooms` |
| Abrir cômodo | `sessions.findOne({ _id })` + opcional `media.find({ sessionId })` | corpo sem foto; bytes à parte |
| Salvar (push D-S5) | `replaceOne` sessão + upsert das fotos com bytes + `deleteMany` dos ids que saíram (`referencedMediaIds`) | uma sessão = um documento; sync sem JPEG **não** limpa `media` restante |
| Anotar / Excluir | mesma query de salvar, com `includePhoto: true` | anotação = documento novo em `media`; exclusão tira o `_id` da sessão e o prune apaga o JPEG |
| Puxar sem foto | só `sessions` | padrão D-S5 |
| Recuperação | `snapshots.find({ sessionId }).sort({ savedAt: -1 })` | já era lean (sem foto) |

Princípio: **dado que é lido junto fica junto**; foto é outlier (estoura 16 MB se embutida em 5 JPEGs).

---

## Coleções (5)

Não há coleção `library` — o índice da Home sai de `sessions` (anti-padrão “coleção desnecessária”). `activeId` é do aparelho, não do Atlas.

### `projects` — Obra

Um-para-poucos cômodos (casa: dezenas, teto 200 no validador). Resumo embutido para a Home sem `$lookup`.

```
{
  _id: "proj_silva_casa",          // mesmo id do índice local
  name: "Casa Silva",
  roomCount: 3,
  rooms: [{ sessionId, title, roomName, stage, updatedAt, measureCount, hasPhoto }],
  createdAt, updatedAt
}
```

Índice: `{ updatedAt: -1 }`.

### `sessions` — Cômodo (sem bytes de foto)

```
{
  _id: "sess_…",                   // id canônico da sessão Asbuildo
  projectId, projectName,          // denormalizado (extended reference)
  title, roomName, roomType, profileId,
  stage: "intake"|"guided_measure"|"review",
  schemaVersion: 6,
  measureCount, hasPhoto, guideViewMode,
  body: { /* Session hidratada, dataUrl de foto = "" */ },
  createdAt, updatedAt
}
```

`body` guarda medidas (3 leituras, N/A, designMm), escopo (`surveyScope.modules` inclusive desligados em campo — “Não tem pilar”), **Modo Profissional** (`proSequence`, `proSequenceClosed`, `guideViewMode`), schema v6 (`spatialSectors`, `ceilingPanels`, `wall.segments`), slopes, zonas, settings, `currentStepId`. **Não** guarda JPEG. Roundtrip split/join reconstitui paredes, cantos esquerda/direita e aberturas hospedadas.

Índices: `{ projectId: 1, updatedAt: -1 }`, `{ updatedAt: -1 }`.

### `media` — Fotos e anotações (outlier)

Um documento por foto, croqui Imagine **ou anotação**. A marcação (seta/círculo/texto) **não** é overlay: vira uma foto nova (`kind` wide / clarified / attachment, `fileName` com “(anotada)”). Cap de produto: 5 amplas × ≤ 750 KB. **Excluir** no lightbox (qualquer modo) tira o id da sessão e o `putSession` faz `deleteMany({ sessionId, _id: { $nin: referencedMediaIds } })`. Sync automático de medidas manda só ids (`keepPhotoMeta`); `hydrateSession` descartaria esses stubs — o store usa o envelope cru (`rawSessionFromSyncBody`) para não apagar JPEG ainda referenciado.

```
{
  _id: "sess_…::wide::wide_1",
  sessionId, kind: "wide"|"clarified"|"attachment"|"legacyWide",
  stepId,          // só attachment
  fileName, contentType, byteLength,
  dataUrl,         // data URL já validada pelo domain
  addedAt, sourceIndex
}
```

Índice: `{ sessionId: 1, kind: 1 }`.

### `snapshots` — Central de recuperação

Mesmo contrato de `sessionHistory` (corpo lean, sem foto). O `syncOnlineNow` **sobe** os snapshots locais (`PUT /api/sync/snapshots/:id`) e **baixa** os que só existem no Atlas; união por `id`, teto 8 no aparelho / 32 no store. Apagar na Central manda `DELETE`. Sem o PC no atalho, o histórico continua só no `localStorage`.

Índice: `{ sessionId: 1, savedAt: -1 }`.

### `catalog` — Perfis personalizados

Um documento `_id: "custom_profiles"`. Lista de `CustomProfileDef` (id `custom:…`, módulos, quantidades, `updatedAt`). União por id no PUT (PC e celular somam perfis; o `updatedAt` mais recente vence no mesmo id). Não é o catálogo builtin.

```
{
  _id: "custom_profiles",
  items: [{ id, label, description, modules, quantities, updatedAt }],
  updatedAt
}
```

---

## O que o Atlas guarda vs o que fica no aparelho

| Superfície | Atlas / `.asbuildo-data/` | Aparelho (`localStorage`) |
|------------|---------------------------|---------------------------|
| Obras + cômodos (medidas, Pro, settings, escopo) | `projects` + `sessions.body` | caderno offline; sobe no `syncOnlineNow`. **Excluir** no aparelho manda `DELETE` no Atlas e grava lápide (`asbuildo_sync_deleted_v1`) para o pull não devolver o cômodo |
| Fotos / anotações / croquis | `media` | JPEG local; sync com `keepPhotoMeta` ou `includePhoto` |
| Snapshots da Central de recuperação | `snapshots` | `asbuildo_snapshots_v1` (máx. 8) |
| Perfis personalizados | `catalog` | `asbuildo_custom_profiles_v1` |
| Token D-S5 | — | `asbuildo_sync_token_v1` (segredo do aparelho) |
| Chaves Tuya BLE | — | `asbuildo_tuya_ble_v1` (PC: GET loopback) |
| Consentimento IA / voz | — | opt-in local |
| Prefs de campo (experiente, wake lock, onboarding) | — | só neste browser |
| `activeId` da biblioteca | — | qual cômodo está aberto aqui |

O browser **nunca** fala com o Mongo. Sem `MONGO_URI`, o Node grava o mesmo contrato em `.asbuildo-data/` (`sessions/`, `snapshots/`, `catalog.json`).

---

## Como ligar

```bash
# asbuildo/.env (nunca commitar)
MONGO_URI=mongodb+srv://…@cluster0.pjepk.mongodb.net/?retryWrites=true&w=majority
MONGO_DB=asbuildo
ASBUILDO_SYNC_TOKEN=…   # continua obrigatório para /api/sync

npm run mongo:ensure    # cria db + coleções + índices + validadores
npm start               # ou atalho Asbuildo (janela visível)
# se MONGO_URI ok, D-S5 grava no Atlas; senão .asbuildo-data/
```

Validadores: `validationLevel: moderate`, `validationAction: error` no envelope; `body`/`session` são objetos flexíveis (schemaVersion 6 evolui no domain).

`putSession` no mesmo cômodo é **last-write** do body (não CRDT). Medidas de ids distintos só se unem no aparelho (multi-aba / “Puxar e mesclar”). Dois aparelhos gravando o mesmo id: o último PUT vence o documento. Lista vazia de fotos no auto-sync (`keepPhotoMeta` sem ids) **não** poda `media`; exclusão real vai com `includePhoto=1` ou stubs com ids.

Código: `scripts/mongo-documents.mjs` (split/join + snapshots + `rawSessionFromSyncBody` / `referencedMediaIds`), `scripts/mongo-store.mjs` (interface D-S5, inclusive `listSnapshots` / `putCatalog`), `scripts/ensure-mongo.mjs` (DDL). Cliente: `libraryController.syncOnlineNow` (cômodos + snapshots + catálogo) e `js/app/shell/photoGalleries.js` (`persistAndSyncPhotos`).

`putSession` no Atlas tem o **mesmo contrato** do store em disco: se `libraryMeta.projectId` / `title` / `projectName` vierem omitidos, o documento anterior **não é desvinculado da obra**. Trocar de obra reconstrói o `projects` antigo (some se ficou vazio) e o novo.
