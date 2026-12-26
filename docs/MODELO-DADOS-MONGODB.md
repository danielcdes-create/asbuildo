# Modelo de dados MongoDB — Asbuildo

Revisado após a auditoria da `v2.3.4` (DDL v7). O banco de produção é `asbuildo`. O servidor Rust e os scripts Node aceitam esse nome ou ambientes explícitos `asbuildo_*` / `asbuildo-*`. A conexão usa `MONGO_URI` do `.env` ignorado pelo Git.

O aplicativo trabalha primeiro localmente (`localStorage` + `IndexedDB` no navegador/PWA, ou `NativeLocalStore` atômico nos apps nativos Tauri v2). O cliente acessa `/api/sync/*` no `asbuildo-server` (autenticado via identidade verificada `Tailscale-User-Login` ou `X-Asbuildo-Sync-Token`); somente o servidor conecta ao MongoDB. A biblioteca local, o banco MongoDB e o armazenamento em `.asbuildo-data/` são armazenamentos distintos. Quando `MONGO_URI` está configurada, o `asbuildo-server` recusa fallback silencioso em disco no boot (prevenindo *split-brain*, salvo `ASBUILDO_ALLOW_DISK_FALLBACK=1` explícito); sem `MONGO_URI`, opera em `.asbuildo-data/`.

## Coleções e consultas

Schema de sessão **10** (evoluído do schema 9): o corpo de `sessions` contém `locationKind`, `surveyProjects` (com situação e datas opcionais omitidas quando nulas) e `activeProjectId`. A coleção histórica `projects` e os campos `projectId/projectName` continuam representando **obras**. Os projetos de coleta são filhos da sessão; não são documentos dessa coleção. `workId/workName` acompanham a sessão como identificação portátil. Veja o [contrato de hierarquia](./HIERARQUIA-PROJETOS.md), inclusive união por ID, arquivamento e escopo de medidas.

| Coleção | Conteúdo | Consulta principal | Índices além de `_id` |
| --- | --- | --- | --- |
| `projects` | Resumo derivado de uma obra e seus cômodos | Atualizar o resumo após salvar, mover ou excluir cômodo | `{ updatedAt: -1 }`, `{ 'rooms.sessionId': 1 }` |
| `sessions` | Um cômodo, suas medidas e referências de mídia | Biblioteca sem `body`; abertura por `_id` | `{ projectId: 1, updatedAt: -1 }`, `{ updatedAt: -1 }` |
| `media` | Um arquivo de imagem por documento | Imagens do cômodo por `sessionId` | `{ sessionId: 1, kind: 1 }`, `{ sessionId: 1, assetId: 1 }` único parcial (`assetId` string) |
| `mediaChunks` | Fatias binárias de originais grandes (`chunks-v1`) | Join por `sessionId` + `assetId` | `{ sessionId: 1, assetId: 1, seq: 1 }` único |
| `snapshots` | Estado de recuperação sem imagens | Os 32 snapshots ativos mais recentes (retenção podada até 40 ativos) | `{ savedAt: -1 }`, `{ sessionId: 1, savedAt: -1 }`, `{ 'deletedSnapshot.version': 1, savedAt: -1 }` |
| `catalog` | Perfis personalizados em `custom_profiles` | Leitura e união por ID | Somente `_id` |
| `sessionTombstones` | IDs de cômodos excluídos | Impedir PUT de cópia antiga | Somente `_id` |
| `sessionMutationGuards` | Trava de transação por sessão | Escritas concorrentes no mesmo ID | `{ updatedAt: 1 }` (TTL `604800s` / 7 dias) |
| `measurementPhotoJobs` | Fila de upload/processamento de foto de medida (`queued`..`acknowledged`) | Estado por `sessionId` + `requestId` | `{ sessionId: 1, requestId: 1 }` único, `{ state: 1, updatedAt: 1 }` |

Não existe uma coleção `library`: a Home consulta `sessions` com projeção que exclui `body`. `activeId` pertence ao aparelho.

### Obra — `projects`

```js
{
  _id: 'proj_casa_silva',
  name: 'Casa Silva',
  roomCount: 3,
  rooms: [{ sessionId, title, roomName, stage, updatedAt, measureCount, hasPhoto }],
  createdAt, updatedAt // BSON Date
}
```

O resumo embute até 2000 cômodos (`roomCount` representa a quantidade embutida em `rooms`, enquanto `totalRoomCount` preserva a contagem total da obra quando houver mais cômodos). A fonte completa dos cômodos continua sendo `sessions`. `createdAt` da obra é o menor `createdAt` dos cômodos; quando o último cômodo é removido ou movido para outra obra, o resumo da obra permanece com `roomCount: 0` e `rooms: []` (sem apagar a obra vazia) e atualiza as duas obras envolvidas. O resumo é derivado, e não deve ser editado diretamente.

### Cômodo — `sessions`

```js
{
  _id: 'sess_exemplo',
  projectId, projectName, title,
  roomName, roomType, profileId,
  stage: 'intake' | 'guided_measure' | 'review',
  schemaVersion: 10,
  measureCount, hasPhoto, guideViewMode: 'pro',
  body: { /* sessão normalizada, com referências de imagens e sem bytes */ },
  createdAt, updatedAt // BSON Date
}
```

`body` preserva medidas e leituras, N/A, escopo e módulos desligados, configurações, etapa atual, sequência profissional, paredes e aberturas, origem de medição, coordenadas XYZ, pia, setores espaciais e elementos compartilhados. A normalização usa as migrações do domínio. Os testes cobrem a conversão sessão → documentos → sessão desses campos.

Os IDs de sessão e obra seguem `^[A-Za-z0-9._-]{6,80}$`. A API verifica se o ID do corpo corresponde ao da URL, tanto no envelope de arquivo quanto no formato legado. Se título ou obra forem omitidos em `libraryMeta`, o servidor preserva os valores anteriores.

### Imagens — `media`

```js
{
  _id: 'sess_exemplo::wide::foto_1',
  sessionId: 'sess_exemplo',
  kind: 'wide' | 'clarified' | 'attachment' | 'legacyWide' | 'measurementOriginal' | 'measurementImagine',
  stepId, fileName, contentType, byteLength,
  dataUrl,
  addedAt, // BSON Date
  sourceIndex // inteiro não negativo ou null
}
```

Fotos amplas, croquis e ativos de fotos cotadas ficam separados do corpo para evitar carregar imagens na biblioteca e controlar o tamanho de cada documento. Anotações e cotas são camadas vetoriais independentes sobre o original preservado ou sobre o croqui derivado (`measurementImagine`). O aplicativo limita a cinco fotos amplas e aplica as políticas de tamanho e formato do domínio antes da persistência (até 750 KB inline em `media`, ou fatiado em blocos de 4 MiB até 16 MiB em `mediaChunks`).

A identidade usa sessão, tipo e ID local. Para anexos inclui também a etapa canônica: `mediaDocId(sessionId, 'att', JSON.stringify([stepId, attachmentId]))`. IDs longos recebem um hash determinístico. A leitura aceita o ID legado do anexo, mas confere sessão, tipo e etapa antes de associar o arquivo. Nomes iguais não são usados para associar imagens.

Referências sem bytes usam `dataUrl: ''`. Elas sobrevivem à leitura e à escrita no MongoDB mesmo quando o arquivo não está disponível. Isso conserva a informação necessária para diagnosticar e tentar recuperar uma imagem ausente; não significa que a imagem está salva. `byteLength` corresponde ao tamanho decodificado do base64.

### Recuperação — `snapshots`

Cada snapshot contém `_id`, `sessionId`, `savedAt` como BSON Date, título, motivo, descrição, quantidade de medidas e `session` sem bytes. A gravação exige identidade coerente entre `sessionId` e `session.id`; a quantidade é derivada do corpo normalizado.

A consulta retorna até 32 snapshots ativos. Após gravação, o servidor retém até 40 ativos e poda os mais antigos. O aparelho mantém até oito. A exclusão de um cômodo preserva seus snapshots para recuperação. O índice `snapshots_unseen_ttl` expira após 30 dias os marcadores criados para IDs que o servidor ainda desconhecia. A exclusão de um snapshot já recebido conserva o marcador e seu corpo histórico. O índice `snapshots_savedAt` atende à ordenação global quando o filtro de ativos usa desigualdade no campo da versão do marcador.

### Perfis — `catalog`

```js
{
  _id: 'custom_profiles',
  items: [{ id, label, description, modules, quantities, updatedAt }],
  updatedAt // BSON Date
}
```

O store usa um documento para os perfis personalizados, separado do catálogo builtin. O PUT une perfis por ID e usa a data de atualização para resolver versões do mesmo perfil. A operação de leitura, união e escrita ocorre em transação.

## Atomicidade e sincronização

No MongoDB, salvar um cômodo grava o corpo, atualiza as imagens, aplica exclusões e reconstrói os resumos das obras na mesma transação. Excluir um cômodo também remove imagens e atualiza a obra atomicamente. A leitura com imagens usa uma visão consistente da sessão e de suas mídias. As transações usam a mesma sessão do cliente em todas as operações, `readConcern: snapshot`, `writeConcern: majority` e execução sequencial. É necessário um replica set ou cluster compatível; o Atlas auditado atende esse requisito. A API `withTransaction` do driver trata erros transitórios conforme a [documentação oficial](https://www.mongodb.com/docs/drivers/node/v6.x/crud/transactions/).

O cliente atual envia `mediaSyncMode: 'merge'`: fotos que existem no servidor e não aparecem na cópia local são preservadas. A exclusão é explícita no envelope:

```js
{
  mediaSyncMode: 'merge',
  deletedMedia: [
    { kind: 'wide', id: 'foto_1' },
    { kind: 'attachment', id: 'anexo_1', stepId: 'etapa_canonica' }
  ],
  session: { /* ... */ }
}
```

As exclusões ficam na fila local até a confirmação do PUT. Remover a última foto funciona mesmo no envio sem bytes. Uma lista ausente/vazia de fotos, por exemplo após redução do armazenamento por cota, não é uma ordem para remover os arquivos remotos. Clientes antigos sem `mediaSyncMode` mantêm o contrato anterior de poda por referências.

O aparelho mantém os IDs dos cômodos excluídos para impedir a importação automática desses mesmos IDs. Se um PUT em andamento terminar depois da exclusão local, o cliente repete o DELETE. O servidor também mantém `sessionTombstones`: uma cópia antiga de outro aparelho não recria silenciosamente o mesmo ID excluído.

**Concorrência vigente:** `expectedServerRevision` condiciona o PUT à revisão lida. `writeLibrary` (rename obra/título) filtra a mesma `serverRevision` e faz `$inc` — rename obsoleto após um PUT que avançou a revisão conflita (`VERSION_CONFLICT`), não last-write-wins só em `_id`. Em divergência, o cliente reconcilia o documento e preserva variantes em `measureConflicts`, que exigem resolução explícita na Revisão. `splitSessionForMongo` aplica `stripEmbeddedMedia` nessas variantes: o body Atlas não contém `data:image`. A união de fotos por ID respeita tombstones; ausência numa cópia antiga não exclui mídia. Transações mantêm corpo, mídia e índices consistentes.

`mediaChunks` é coleção obrigatória (introduzida no DDL 6 e mantida no DDL 7): fotos cotadas >750 KB vão a blocos de 4 MiB, índice único `{ sessionId, assetId, seq }`. Sem a coleção, o PUT de asset 16 MiB não tem sítio. Instalar o DDL no `asbuildo` só depois do IT em `asbuildo_it_*` com as-built `1002.3`.

## Validação e auditoria

A revisão **DDL 7** (evoluída da DDL 6; `MONGO_SCHEMA_REVISION = 7` em `scripts/ensure-mongo.mjs` e `asbuildo-server/src/mongo_docs.rs`) define validadores idênticos 1:1 para as nove coleções (`projects`, `sessions`, `media`, `mediaChunks`, `snapshots`, `catalog`, `sessionTombstones`, `sessionMutationGuards`, `measurementPhotoJobs`). Datas do envelope são BSON Date, contagens são inteiros não negativos (`multipleOf: 1`), coordenadas de `surveyPoints` aceitam inteiros seguros assinados (`±MAX_SAFE_INTEGER`), versões são inteiros positivos, e as medidas em mm (`asBuiltMm`, `safeMm`, `finalMm`, `designMm`) usam a grade 0,1 (`multipleOf: 0.1`, BSON Double/int/long). Não há Decimal128.

A política é `validationLevel: moderate` e `validationAction: error`. Nessa política, documentos antigos que já eram inválidos podem ser atualizados sem satisfazer o novo validador; por isso instalar o DDL não certifica a base existente. A [documentação oficial de validação](https://www.mongodb.com/docs/manual/core/schema-validation/specify-validation-level/) explica essa diferença. A auditoria verifica os documentos existentes separadamente e cruza as referências entre coleções.

```bash
npm run mongo:ensure
npm run mongo:audit -- --output artifacts/mongo-audit.json
npm run mongo:test:integration
npm start
```

`mongo:ensure` cria ou atualiza as nove coleções do produto, sem reescrever seus documentos nem remover índices existentes. `mongo:audit` é somente leitura: verifica validadores, índices, tipos, tamanho BSON, metadados derivados, referências, arquivos, snapshots e resumos. Retorna código 1 se houver pendências, inclusive referência de foto/croqui no corpo sem arquivo em `media`. O relatório não contém bytes de fotos nem credenciais. A auditoria carrega os documentos em memória; para uma base muito maior será necessário adaptar essa etapa para cursores/paginação.

`mongo:test:integration` cria um banco temporário `asbuildo_it_*`, instala o DDL, grava dados sintéticos (incluindo PUT com as-built `1002.3` e recusa de mm fora da grade 0,1), confere rollback de transação e remove exclusivamente esse banco ao terminar. Não usa os cômodos reais. Exige permissão para criar e remover o banco temporário.

## Dados que permanecem no aparelho

Além do caderno offline, ficam no aparelho o cômodo ativo, token de sync, chaves BLE, consentimentos de IA/voz, preferências de campo e filas de exclusão. Credenciais e preferências locais não fazem parte das coleções. Tombstones de sessão também têm representação central, descrita abaixo.

Código principal: `asbuildo-server/src/db.rs`, `asbuildo-server/src/mongo_docs.rs`, `scripts/mongo-documents.mjs`, `scripts/mongo-store.mjs`, `scripts/mongo-client.mjs`, `scripts/ensure-mongo.mjs`, `scripts/audit-mongo.mjs`. Contrato de sincronização: `crates/asbuildo-core/src/session.rs`, `js/domain/sessionFile.js`, `js/domain/sessionSync.js`, `js/app/controllers/libraryController.js` e `asbuildo-server/src/disk_store.rs`.

## Contrato atual de fotos cotadas (sessão schema 10 / DDL 7)

Fotos cotadas foram introduzidas no schema 7 (DDL 6); projetos e ciclo de vida elevaram o schema da sessão para 10 e os validadores para DDL 7. O DDL é uma versão independente.

A implementação de fotos cotadas amplia o conjunto para nove coleções. `sessionTombstones` guarda exclusões permanentes; `measurementPhotoJobs` guarda apenas o journal de geração; `sessionMutationGuards` serializa mutações do namespace na mesma transação, inclusive upload anterior à criação da sessão. Não contém comandos BLE ou credenciais. O raster transitório de IA permanece em arquivo privado no servidor.

`media` reconhece `measurementOriginal` e `measurementImagine`, com hash imutável, assetId e estado staged/committed. As cotas, referências e evidências da aquisição permanecem no corpo da sessão. `serverRevision`/`expectedServerRevision` controlam concorrência; clientes antigos não podem substituir documentos com dados novos sem informar a revisão. O envelope informa disponibilidade de mídia, inclusive pending deliberado.

Ver a matriz de implementação e os limites de validação em [IMPLEMENTACAO-FOTOS-COTADAS.md](IMPLEMENTACAO-FOTOS-COTADAS.md). A instalação/testes desta tarefa ocorreram apenas em bancos temporários; não equivalem a uma migração do banco de produção.
