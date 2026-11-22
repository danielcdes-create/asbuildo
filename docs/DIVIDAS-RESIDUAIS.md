# Asbuildo — Dívidas residuais (backlog consciente)

Lista **não** trata itens como bugs do núcleo atual.  
Prioridade: **P1** (próximo valor de campo) → **P3** (longo prazo).

**Atualização de 06/10/2026:** o texto histórico abaixo preserva as dívidas/lotes antigos. A [auditoria atual](AUDITORIA-ADVERSARIAL-CONVERGENCIA-2026-10-06.md) reproduziu 31 achados novos principais (17 P1, 14 P2) e dois advisórios P3. Esses defeitos são acompanhados na [fila canônica](PLANO-PENDENCIAS.md), com o [plano de recuperação](PLANO-RECUPERACAO-2026-10-06.md); as 32 correções de código foram implementadas e validadas nos gates atuais da fila; OP06/NT-MEDIA continuam dados-pendentes. As frases históricas “todas feitas” não encerram os IDs novos. M02–M04 e defaultFace anteriores continuam retestados e fechados.

Documentação completa: [DOCUMENTACAO.md](./DOCUMENTACAO.md).  
**Fila aberta:** [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md). Histórico de fases: [PLANO-VIGENTE.md](./PLANO-VIGENTE.md) (§5 coleta/UX **feito 2026-09-05**; P1–P3 e D-S5 fechados).

---

## Pendências abertas (2026-09-04)

P1–P3 históricos (incluindo D-S5) estão **feitos** — não reabrir. **§5 C1–C8 / U1–U7 feito 2026-09-05.** **Diagonal por vão** **feito 2026-09-05.** Ata 2026-09-06 (bugs 1–4 + suggestions/nits 5–30) **feita 2026-09-06** — não reabrir. Opcional: checklist humano A11Y. D2 **feito 19/09/2026**. D3 só com pedido do dono. Auditoria total 19/09: **X11, X10, X12, X05, X07/X14, X01–X03, X13, X06, X16, X15, X07b, X12b feitos**. Inserir parede a meio: **feito**. Bloco posterior da nota dimensional **feito 22/09/2026** (plano da grade, grau A–D, giro da folha, cantos do rebaixo). Convergência 23/09: **K01–K04 feitos** (largura fora do vão sem mm inventado, rótulo de ocupação, mensagem da diagonal, duas frases de doc). Itens 1–12 da avaliação dimensional não se riscam. Funil do Escopo (quatro níveis) **feito**. Motor 03/10: **M02, M03 e M04 feitos** — corpo, projeção, largura externa e espessura de arremate publicam o máximo observado ao lado do mínimo legado; cadeia de paredes partida não assume junta na origem. Não reabrir. Residuais de mídia, separados e sem ID novo de execução: NT-MEDIA, croqui `clar_fed614e2-07e4-47c9-a81c-78b301c5b916` da sessão `sess_1789684565338_jfga7qq`; e o outro `missing_media` `clar_90812508-1c31-4bba-ad5f-45788fd9abd3` (`croqui-imagine-1.jpg`, sessão `sess_1790244835872_zamgk63`). Nenhum dos dois tem bytes no workspace. Proibido inventar raster. A família de avisos `defaultFace on non-face step` está **feita**: o carimbo saiu da planta do rebaixo, da mesa e do tapete, e essas cotas continuam sem face Int/Ext. DXF-PLANTA **feito**. Consistência 20/09 (N21–N26) **feita** — não reabrir.

| Prioridade | ID / item | Status | Nota |
|------------|-----------|--------|------|
| P1 | ~~**IMP-SIZE** — teto no import de sessão~~ | **Feito** | `MAX_SESSION_IMPORT_BYTES` = 157286400 (máx. 150 MB) em `fileAdapter`. P1 continua fechado. |
| P1 | ~~**FMT-01** — Prettier enforcement / CI~~ | **Feito** | `format` aplicado; `format:check` no CI smoke+full |
| P2 | ~~**I18N-RT** — strings/aria runtime~~ | **Feito** | Shell + 33 aria HTML + `aiHandlers` + `privacyAiController` + `messageAfterPhotoPersist` |
| Campo | Validação leitor de tela / dispositivo móvel físico | **Feito (gates + checklist)** 2026-08-05 | Gates automáticos no CI: `test/a11y-mobile-field.test.js` (390×844 com toque: sem overflow horizontal em nenhum estágio, campos com label + `inputmode="decimal"` + ≥44 px, barra fixa ≥44 px, `role="progressbar"` com valores, Escape fecha info-tip, tabela rolando no próprio container) e `test/a11y-landmarks.test.js` (landmarks, rótulos, 48 info-tips nomeados, regiões `role="status"`, diálogos com saída). Corrigidos 3 gaps reais que os gates acharam: **faltava `<main>`**, **22 info-tips sem nome acessível** e **`#measure-msg` não era anunciado**. A validação humana (NVDA/TalkBack/VoiceOver e aparelho em obra) tem procedimento próprio em [VALIDACAO-CAMPO-A11Y.md](./VALIDACAO-CAMPO-A11Y.md) — não é dívida aberta sem dono. |
| P3 | ~~**D-S5** — Backend / sync multi-dispositivo~~ | **Feito 2026-08-31**; Atlas + auto-sync **2026-09-02** | Token + Mongo `asbuildo` (fallback `.asbuildo-data/`). Home → **Sync (Atlas)**; `syncOnlineNow`. Token-only não abre `/api/ai/*`. [D-S5-SYNC-LAN.md](./D-S5-SYNC-LAN.md) |
| Fora de escopo | mm só por visão/IA · IFC completo · multi-usuário realtime · FF/FL ASTM | Não planejar | Trena BLE **está no PWA** (📡 Trena, Chrome PC 2026-08-30 + WebAPK S23 2026-08-31). Celular: URL `https://….ts.net` do `npm start` (Tailscale Serve) |
| Corrigido | **MERGE-RECOLETA** — remedir ponto já OK com spread alto era descartado em silêncio | Corrigido 2026-08-05 | Achado ao percorrer a jornada completa de novato no browser (não por teste). `writeSessionToLibrary` mescla todo save com o corpo do storage, e `pickMeasureEntry` preferia a entrada **mais completa**: `ok` (2) vencia `recollect` (1) mesmo sendo mais antiga. Em campo: o usuário remedia uma parede, o app diz "Refaça as 3 leituras" — mas mantém o valor anterior marcado **OK** na revisão e nos exports, sem sinal nenhum. Também impedia a válvula "Aceitar assim mesmo" de aparecer. Corrigido em `pickMeasureEntry`: entre duas **ações reais** do usuário (completude ≥ 1 nos dois lados) decide o `updatedAt` da entrada; completude só decide quando um lado nunca foi tocado (protege contra aba vazia apagar dado real). Mesma correção que N/A já recebera em 2026-07-25, generalizada. 3 testes de regressão em `test/session-merge.test.js`. |
| Investigado | **R3** — banner "Outra aba atualizou… conflito resolvido" em aba única | Mitigado 2026-08-05 | Não reproduzível em aba única real (3 tentativas com listener de `storage` instalado — zero eventos; as 2 ocorrências originais coincidem com reload sob automação/SW, dois documentos vivos por instante). Causa do texto enganoso corrigida na raiz: `pickMeasureEntry` contava "conflito" para entradas **idênticas** (eco da própria escrita) — agora só difere real conta (`sessionMerge.js`); reconcile no-op (sessão igual à da tela) não mostra banner nenhum (`libraryController.onStorageSync`). Ver PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE F4.3. |

**P1, P2 e P3 do backlog histórico: todas feitas** (incluindo D-P8, DXF, D-E2, Prettier/D-E3, D-S5).  
**Manutenção:** split `domShell` **feito**.

---

## P1 — Produto e campo

| ID | Item | Por quê importa | Esboço de solução |
|----|------|-----------------|-------------------|
| D-P1 | ~~Modo “só o essencial”~~ | **Feito** — perfil `essential` | Ver “Já resolvido” |
| D-P2 | ~~Croqui SVG numerado~~ | **Feito** — `generateSurveySketchSvg` | Ver “Já resolvido” |
| D-P3 | ~~Checklist “o que falta”~~ | **Feito** — `buildMissingChecklist` + painel revisão | Ver “Já resolvido” |
| D-P4 | ~~Export CSV + DXF~~ | **Feito** — `exportMeasuresCsv` + `exportDxfR12` (planta LINE mm + TEXT de cotas; DXF-PLANTA 19/09/2026) | Ver “Já resolvido” |
| D-P5 | ~~PWA / cache offline~~ | **Feito** — `manifest.webmanifest` + `sw.js` | Ver “Já resolvido” |
| D-P6 | ~~Views por estágio~~ | **Feito** — `js/ui/intakeView.js`, `guideView.js`, `reviewView.js` (+ infoTips/reviewPanels/glossary); app shell orquestra persist/sessão | Manutenção futura: extrair mais handlers se doer |
| D-P7 | ~~Auto-disparar pipeline IA após foto (opt-in)~~ | **Feito** — `#ai-auto-pipeline` + status proxy | Default off; não inventa mm |
| D-P8 | ~~Projeto vs as-built~~ | **Feito** — `designMm` + `computeDesignDelta` + UI guia/revisão + CSV/JSON/DXF | Schema v2; `designToleranceMm` (default 5) |

---

## P2 — Persistência, geometria, engenharia

| ID | Item | Notas |
|----|------|-------|
| D-S1 | ~~Avisos proativos de cota~~ | **Feito** — `storageQuota.js` + banners + soft/hard |
| D-S2 | ~~Multi-aba merge de medidas~~ | **Feito** — `mergeSessionBodies` (não é CRDT) |
| D-S3 | ~~Histórico/versões de sessão~~ | **Feito** — `sessionHistory.js` |
| D-S4 | ~~Import com merge~~ | **Feito** — `mergeImportedSession` |
| D-G1 | ~~Fechamento de perímetro~~ | **Feito** — `perimeter.js`. Ressalva fechada em 2026-07-25: a checagem de "paredes opostas" gerava falso-positivo em polígonos pares >4 (ex. cozinha em L com 6 paredes, caso de uso citado no próprio hint) — achado alto da auditoria exaustiva, corrigido no mesmo dia (`opposite_walls` só dispara para retângulo de 4; polígonos maiores viram `info`). |
| D-G2 | ~~Sugerir L de piso/teto a partir de parede~~ | **Feito** — `suggestHorizontalLFromWalls` + painéis guia/revisão |
| D-G3 | ~~Caixa C×L do ambiente~~ | **Feito** — `formatRoomBox` + `#room-box-intake` / `#room-box-review` (honra `roomDimOrder`) |
| D-G5 | ~~Preview i% no guia~~ | **Feito** — `previewFloorPairLevelness` + `#floor-pair-preview` (mesma math `computeFloorLevelness`) |
| D-E1 | ~~CI (test + audit)~~ | **Feito** — `.github/workflows/ci.yml` |
| D-E2 | ~~TypeScript / checkJs no domain~~ | **Feito** — `@ts-check` em Session / `designCompare` / `settings` / `sessionMerge` (+ UI residual); `npm run typecheck`. `strictNullChecks` ligado em 26/07/2026 (ver "Já resolvido" abaixo) |
| D-E3 | ~~ESLint + Prettier~~ | **Feito** — ESLint max-warnings 0; Prettier formal (`npm run format` / `format:check`) + `eslint-config-prettier` (sem reformat em massa) |
| D-E4 | ~~Coverage gate no domain~~ | **Feito (QA-01)** — `npm run coverage` exige `c8` fixo; lines≥85% branches≥65% functions≥80% |
| D-E5 | ~~E2E além do smoke~~ | **Feito (QA-03)** — Playwright obrigatório no CI (Node 22); smoke estrutural em `debt-clearance` |
| D-C1 | ~~SVGs dedicados desnível/prumo/cortina~~ | **Feito** — `floor_level.svg`, `wall_plumb.svg`, `curtain.svg` + `guideImages` |
| D-C2 | ~~Glossário NPA/Int/Ext fixo~~ | **Feito** — `js/ui/glossary.js` em intake, guia e revisão |
| D-C3 | ~~i18n en-US chrome~~ | **Feito (I18N-01)** — catálogos completos pt-BR/en-US + paridade + fallback observável. Lacunas reais fechadas em 2026-07-25 (auditoria exaustiva): checklist de perfil/módulos do intake nunca chamava o catálogo (100% PT-BR mesmo em en-US); maior parte do chrome estático de index.html sem `data-i18n`; rótulos de medida (`MEASURE_ROLES`) 100% PT-BR hardcoded; tradutor pt→en do guia com gaps de case-sensitivity/ordem de frase. Ver `AUDITORIA-EXAUSTIVA-2026-07-25.md`. |
| D-AI1 | ~~Contrato estável da API Imagine~~ | **Feito** — pins + schemaVersion |

---

## P3 — Longe do core atual

| ID | Item | Comentário |
|----|------|------------|
| D-S5 | ~~Backend / sync multi-dispositivo~~ | **Feito 2026-08-31**; Atlas + auto-sync 2026-09-02. Token em `localStorage`; Home → **Sync (Atlas)**. Sem Funnel/CRDT. [D-S5-SYNC-LAN.md](./D-S5-SYNC-LAN.md) · [MODELO-DADOS-MONGODB.md](./MODELO-DADOS-MONGODB.md) |
| — | ~~HTTPS no celular (Tailscale)~~ | **Feito 2026-08-31** | Serve em `https://estacao-pc.tailnet.ts.net`; WebAPK + 📡 Trena no S23. Ver [tools/tuya-recon](../tools/tuya-recon/README.md) |
| — | **Cotas em mm só por visão/IA** (sem trena) | **Fora de escopo** |
| — | BIM IFC completo | Export estruturado basta na fase atual |
| — | FF/FL ASTM (pisos industriais) | **Removido** — fora do foco marcenaria residencial |

> **Nota:** IA de escopo está no produto; **não** inventa mm as-built.

---

## Já resolvido (não reabrir como dívida)

- (histórico anterior mantido) biblioteca, multi-aba, IA escopo, fridge/stove, rodapé, cota, perímetro, snapshots, merge import, pins IA  
- **D-P6 completo (wave 2):** views `intakeView` / `guideView` / `reviewView`; depois **ARCH-01** (2026-07-23): `app.js` composition root + store/adapters/controllers; DOM em `js/app/shell/`  
- **D-G2/G3/G5:** `geometryHints.js`  
- **D-E4:** `npm run coverage` (c8 obrigatório, domain lines≥85% branches≥65% functions≥80%)
- **QA-01/03 + OPS-01/02 (2026-07-23):** gates reais de coverage/lint/E2E; `/api/health` assinado; CI Node 20.19 smoke + Node 22 suite completa  
- **DATA-04/06 + EXP-01 + A11Y + I18N (2026-07-23):** Central de recuperação, schema versionado, slopes revalidados, lightbox/progress acessíveis, i18n completo  
- **D-C1/C2:** SVGs dedicados + glossário fixo multi-superfície  
- **Auditoria final 2026-07-22:** ver **AUDITORIA-FINAL-WAVE2.md**  
- **Rodapé multi-trecho:** quantidade “Trechos rodapé” (1–3); steps `baseboard_N_height|thickness`  
- **Descrição via IA:** se vazia, preenche com summary (não sobrescreve texto do usuário)  
- **Auditoria exaustiva 2026-07-22:** **AUDITORIA-EXAUSTIVA-2026-07-22.md**  
- **Galeria DOM segura:** `js/ui/photoThumbs.js`  
- **Residual L1–L5 (2026-07-23):** galeria DOM, E2E cliques, i18n chrome en-US, lint max0 + typecheck  
- **Fechamento auditoria 23/07/2026:** 28 achados remediated — **AUDITORIA-FECHAMENTO-2026-07-23.md**
- **Ciclo 24/07/2026:** **D-P8** (projeto×as-built), **DXF** (D-P4), **D-E2** (Session tipada), **Prettier** (D-E3); **D-G4** removido do backlog  
- **Split domShell (24/07/2026):** orquestrador fino + `scopeControls` / `photoGalleries` / `libraryUi` / `reviewUi` / `guideHandlers` / `aiHandlers`  
- **Auditoria final 24/07/2026:** APTO COM RESSALVAS — **AUDITORIA-FINAL-2026-07-24.md**; canvas `auditoria-final-2026-07-24`
- **Ciclo 2 auditoria 24/07/2026:** PRIV-EXIF/PWA-FLAKE/NET-CRED confirmados; novos IMP-SIZE/FMT-01/I18N-RT — **AUDITORIA-EXAUSTIVA-2026-07-24-CICLO2.md**
- **D-A1 (26/07/2026):** inversão de dependência domain→ui fechada de verdade — `js/ui/i18n.js` + `js/ui/i18n-guide-en.js` movidos para `js/domain/i18n.js`/`js/domain/i18n-guide-en.js` (catálogo pt-BR/en-US + `t()`/`applyChromeI18n`/`localizeGuideStep` já eram puros, sem dependência real de DOM global — `applyChromeI18n` recebe o elemento raiz por parâmetro). `export.js`/`sessionLibrary.js` agora importam do próprio domain (`./i18n.js`), sem inversão. ~20 arquivos com o import path atualizado (`js/app/shell/*`, `js/app/controllers/*`, `js/ui/glossary.js`, `js/ui/guideView.js`, scripts, testes). `js/domain/` passa de 30 para 32 módulos; `js/ui/` de 12 para 10. Suite completa (565 testes), lint, typecheck, format, `npm run audit`/`review`/`probe`/`coverage`/`pwa:check` seguem limpos.
- **Mitigações pós-ciclo 1:** strip EXIF + sanitize import; PWA E2E 60s; `credentials: 'same-origin'` no pipeline
- **"God module" session.js (26/07/2026):** 52 exports/≥8 responsabilidades divididos em `sessionPhotos.js`, `sessionScope.js`, `sessionMeasures.js`, `sessionStages.js`, `sessionSlopes.js`; `session.js` vira núcleo de schema/lifecycle (`migrateSessionSchema`/`createSession`/`hydrateSession`) + fachada de reexport — zero mudança para os ~51 arquivos consumidores. `js/domain/` passa de 32 para 37 módulos. Suite completa (565 testes, sem teste novo — só reorganização), lint, typecheck, format, audit/review/probe/coverage/pwa:check seguem limpos.
- **`strictNullChecks` (26/07/2026):** achado descoberto durante a correção do domShell (union discriminada `{ok:true,...}|{ok:false,reason}` não narrowa entre arquivos sem esse flag). Ligado em `jsconfig.json` (base, herdado por `jsconfig.check.json`) para os 18 arquivos com `@ts-check`. Revelou 30 erros reais em 8 arquivos, todos corrigidos pela causa raiz — não com cast genérico: `SlopeResult` (`slope.js`) virou union discriminada de verdade; `isSafeImageDataUrl` (`mediaPolicy.js`) virou type-guard real (`value is string`); `finalizeTriple` (`consensus.js`) e `onReindexLibrary`/`onStorageSync` (`libraryController.js`) ganharam tipos que já refletiam o comportamento real da implementação. Resto: casts/narrowing pontuais onde a invariante é real mas o TS não prova sozinho. Suite completa (565 testes), lint, typecheck (as duas configs), format, audit/review/probe/coverage/pwa:check seguem limpos. Fecha o último achado baixo pendente da auditoria 2026-07-25 — os 43 achados confirmados da rodada estão todos corrigidos.
- **Modo Livre + auditoria de fluidez (31/07/2026):** segundo modo de navegação do guia (Lista livre, `js/ui/freeGuideView.js`) — ver [DOCUMENTACAO.md §2](./DOCUMENTACAO.md#2-fluxo-do-usuário). Auditoria de fluidez (4 agentes) → 13 ajustes de UX. **D2 (19/09/2026):** Guiado e Lista livre unificados no modo Medir (`list`); a decisão de unificar está fechada.
- **Trena BLE no PWA (30–31/08/2026):** protocolo Tuya no domain; botão 📡 Trena; HTTPS Tailscale Serve confirmado no S23 (`https://estacao-pc.tailnet.ts.net`); escuta contínua (um toque, N MEASURE). Ver [tools/tuya-recon/README.md](../tools/tuya-recon/README.md).
- **D-S5 sync LAN (31/08/2026):** push/pull de cômodos tablet↔PC (`ASBUILDO_SYNC_TOKEN`, `.asbuildo-data/`, Home → Sync na LAN). Token-only não abre `/api/ai/*`. Commit `0b2eb3c`.
- **Ritual de campo (02/09/2026):** token de sync em `localStorage` (WebAPK tablet/celular); GUIA-DE-CAMPO §2 = atalho PC + ícone + token já no aparelho.
- **MongoDB `asbuildo` (02/09/2026):** mesmo cluster Atlas do Cruzeiro, database próprio (`projects`/`sessions`/`media`/`snapshots`/`catalog`). D-S5 grava no Atlas quando `MONGO_URI` está no `.env`. Snapshots da Central e perfis custom sobem no `syncOnlineNow` (2026-09-05). Token, Trena, consentimentos e prefs de campo ficam no aparelho. [MODELO-DADOS-MONGODB.md](./MODELO-DADOS-MONGODB.md).
- **Sync online automático + atalho visível (02/09/2026):** `syncOnlineNow` (gravar / Home / voltar online); UI **Sync (Atlas)**; `start-asbuildo.bat` com logs na janela (não minimizado).
- **Anotar / Excluir em qualquer modo + Atlas (02/09/2026):** lightbox (`#photo-lightbox-annotate` / `#photo-lightbox-delete`) no Escopo, Guiado, Lista livre, Profissional e anexos de etapa. A marcação vira foto nova (`addWidePhoto` / `addClarifiedPhoto` / `addStepAttachment`); **Excluir** remove do aparelho e prune `media` no Mongo. Sync de medidas usa `keepPhotoMeta` (ids sem JPEG) para não apagar mídia restante. `persistAndSyncPhotos` sobe bytes na hora.

---

## Ordem sugerida de ataque

Tudo o que é “próximo trabalho” vive em **[PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md)**. Resumo:

```
1) R2 residual: croqui NT missing_media só com bytes reais (NT-MEDIA)
—) K01–K04: feitos 23/09/2026 (não reabrir)
—) Posterior da nota dimensional: feito 22/09/2026 (não reabrir)
—) D3 e A11Y humana: só com pedido do dono
—) Não priorizar: CRDT, Funnel, IFC, mm só por visão, S3, Mongoose, Decimal128, Pavimento
```

Fases já fechadas: ver [PLANO-VIGENTE.md](./PLANO-VIGENTE.md).

---

*Atualize este arquivo quando uma dívida for implementada ou surgir item material novo.*
