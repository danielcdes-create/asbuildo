# Plano vigente — Asbuildo (arquivo de fases fechadas)

**Status:** histórico. **Próximo trabalho:** [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md) (consolidado 19/09/2026).  
**D2 unificação Medir fechada 19/09/2026.** **§5 coleta/UX fechado 2026-09-05.** Ata 2026-09-06 **fechada 2026-09-06.** Interiores §8 **fechado 2026-09-07.** Hierarquia espacial NT-IA-002 §9 **fechada 2026-09-07**. P1–P3 históricos e D-S5/Atlas fechados. Auditoria 19/09 (H11–H15, M10–M15, B5–B8, N1–N10, X11/X10/X12/X05/X07/X01–X03, X13/X06/X16/X15, X07b/X12b) **remediada**. Bloco posterior da nota dimensional **fechado 22/09/2026**. Convergência 23/09 **K01–K04 fechados**. Motor 03/10: **M02, M03 e M04 fechados** (máximo observado ao lado do mínimo legado no corpo, na projeção, na largura externa e na espessura de arremate; cadeia partida sem junta na origem). Residual vivo só em [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md) (NT-MEDIA).  
**Este arquivo não é mais a fila de execução.** Não reabrir fases ✅ sem achado novo de campo ou pedido explícito do dono.  
**Auditoria de origem:** AUDITORIA-PLANOS-2026-08-07 (removida do tree; só no histórico git) · revalidação 2026-09-04  
**Guia de obra:** [GUIA-DE-CAMPO.md](./GUIA-DE-CAMPO.md) · **Manual:** [DOCUMENTACAO.md](./DOCUMENTACAO.md) · **Dívidas:** [DIVIDAS-RESIDUAIS.md](./DIVIDAS-RESIDUAIS.md)

> Planos fechados e auditorias datadas foram **apagados do tree** (recuperáveis só via `git log` / commits anteriores). Não reabrir fases ✅ sem achado novo de campo ou pedido explícito do dono.

---

## 0. Estado do produto (baseline)

| Área | Estado |
|------|--------|
| Núcleo as-built (3 leituras, mm, Int/Ext, export) | Estável |
| Modos Medir (lista unificada) / Profissional | Entregues (D2 19/09/2026) |
| 13 perfis + 28 tipos de elemento + gating Pro | Entregue (§1 ✅; interiores 2026-09-07) |
| Hierarquia Obra › Cômodo › Checklist | ✅ Entregue 2026-08-07 — **PLANO-HIERARQUIA-UX.md** |
| Novatos: intake enxuto, spread+escape, backup, voz | Entregues |
| A11Y: gates CI + checklist humano | Gates feitos; passada humana opcional |
| Sync multi-dispositivo (D-S5) | ✅ Entregue 2026-08-31; Atlas + auto-sync 2026-09-02 (§2) |
| Anotar / Excluir fotos | ✅ Qualquer modo; anotação = foto nova em `media`; exclusão prune no Atlas (2026-09-02) |
| Coleta Pro (planta ao vivo) | ✅ 2026-09-03 — coach parede→abertura→esquerda/direita; croqui de partida; elevação no guia; extras “Tem X?” |
| Atlas = disco (projectId) | ✅ 2026-09-03 — `mongo-store.putSession` não desvincula obra se `libraryMeta` omitir |
| Continuidade da coleta | ✅ 2026-09-03 — Próxima/Confirmar/lista/Pro caem no campo r1, não no topo |
| Convergência auditoria 2026-09-04 | ✅ later/hydrate, teto catálogo 4, gate roomName, prumo Pro no export, cortina sem [NPA] no vão, coverage falha se teste falhou, autosave no apagar cômodo |
| Diagonal por vão (prova de esquadro) | ✅ 2026-09-05 — `door`/`window`/`cabinet_run` `diagonal_1`+`diagonal_2`; audit 15 mm; essencial permanece 22 |
| Desenhos da Revisão (planta / frontal / perfil) | ✅ 19/09/2026 — Medir e Pro; levantamento completo e projetos focados; envelope L×P×A; celular sem distorção |
| Auditoria total 19/09 (X11→X10, X12, X05, X07, Escopo) | ✅ 19/09/2026 — DDL 6 grade 0,1 mm; `mediaChunks` no Atlas de campo; strip de conflitos no PUT; trapézio Medir não fecha retângulo; vão×host cedo; Escopo em duas faixas |

### 0b. Hierarquia UX + modo de medição — ✅ Feito 2026-08-07

Redesenho: **Obra › Cômodo › Objectivo**. Topbar breadcrumb, home por obra, `roomName`, diálogos de criação (modo na criação do cômodo). No Escopo, faixa obrigatória (obra, local, objectivo, foto, CTA) e o resto em **Ajustar depois**. Desde 23/09/2026 essa faixa é o funil de quatro níveis (responsável, obra, abrangência, estratégia); o comportamento vigente está em [DOCUMENTACAO.md §2](./DOCUMENTACAO.md#2-fluxo-do-usuário) e no [GUIA-DE-CAMPO.md §3.3](./GUIA-DE-CAMPO.md). Detalhe da fase de 07/08: **PLANO-HIERARQUIA-UX.md**.

Gate de regressão (após qualquer mudança):

```bash
npm run pwa:check && npm test && npm run lint && npm run typecheck && npm run audit && npm run coverage && npm run format:check
```

---

## 1. Higiene imediata — commit da entrega de perfis (P0 operacional) — ✅ Feito 2026-08-07

**Não era feature nova** — o plano **histórico: PLANO-PERFIS-MODOS-ELEMENTOS** já estava implementado e validado, mas o working tree ficou ~2,3k linhas sem commit.

**Feito:** gate completo verde (1033 testes, lint, typecheck, audit 0, coverage, pwa, format) + commit em master com a feature, testes e consolidação de docs (`PLANO-VIGENTE`, `AUDITORIA-PLANOS-2026-08-07`).

---

## 2. D-S5 — Sync LAN multi-dispositivo — ✅ Feito 2026-08-31

**Design:** [D-S5-SYNC-LAN.md](./D-S5-SYNC-LAN.md).

WebAPK (Tailscale HTTPS) sincroniza cômodos com o `npm start` do PC, que grava no Atlas (`asbuildo`). `localStorage` = caderno offline; online o app sobe/baixa sozinho. Merge via `mergeSessionBodies` / `mergeImportedSession` (não CRDT, não Funnel).

| Escolha | Detalhe |
|---------|---------|
| Auth | Token opt-in `ASBUILDO_SYNC_TOKEN` (≥ 16 chars); Bearer ou `X-Asbuildo-Sync-Token` |
| Disco / Atlas | MongoDB `asbuildo` se `MONGO_URI`; senão `.asbuildo-data/` |
| Rotas | `/api/sync/status\|library\|sessions/:id\|snapshots\|catalog` |
| Fotos | Medidas sem JPEG (`keepPhotoMeta`); Anotar/Excluir (qualquer modo) sobe ou apaga `media`; checkbox da Home para forçar envio com foto (cap 8 MB / 16 MB) |
| UI | Home → **Sync (Atlas)**; token em `localStorage` (uma vez); `syncOnlineNow` automático |

`ASBUILDO_ALLOW_LAN=1` continua sendo só “abrir o app na rede”. Token-only liga sync + estáticos na LAN **sem** abrir `/api/ai/*`.

### Fora de escopo (permanece)

- Contas em nuvem, multi-usuário realtime, CRDT, Tailscale Funnel

---

## 3. Opcional — validação humana de campo (não bloqueia release)

Procedimento: [VALIDACAO-CAMPO-A11Y.md](./VALIDACAO-CAMPO-A11Y.md).  
Gates automáticos já no CI. Executar quando houver aparelho + leitor de tela real; anotar data/resultado no checklist. **Sem código pendente** só por existir o checklist.

---

## 4. Decisões de produto adiadas (não viram tarefa sozinhas)

| ID | Tema | Posição atual |
|----|------|----------------|
| **D2** | Unificar Guiado × Lista livre | **Feito 19/09/2026** — um modo **Medir** (`list`): lista + formulário; `'wizard'` hidrata para `'list'`. Profissional intacto. |
| **D3** | Tolerância base por “perfil de usuário” | Não fazer; instrumento + “Aceitar assim mesmo” cobrem o caso |

Se o dono decidir o D3, a tarefa entra em [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md). Este arquivo continua só o arquivo das fases fechadas.

---

## 5. Qualidade da coleta e UX — ✅ Feito 2026-09-05

Não reabrir P1–P3. Itens abaixo **não** eram números as-built errados no núcleo (3 leituras, consenso, Int/Ext, mm). Entregues em 2026-09-05; nenhum C/U adiado. Testes: `test/plano-s5.test.js` + `test/voice-mic-gating.test.js` + `test/dev-server-security.test.js`.

### 5.1 Coleta de medidas

| ID | Item | Status | Evidência |
|----|------|--------|-----------|
| **C1** | Confirmar mm da voz antes de gravar r1/r2/r3 | ✅ | `pendingVoiceHit` + Confirmar; `fillNextEmptyReading` |
| **C2** | Fechamento de perímetro **no guia**, não só na revisão | ✅ | `#guide-perimeter-hint` + `formatGuidePerimeterHint` |
| **C3** | Planta de 6 paredes em L é melhor ajuste | ✅ | `L_SHAPE_MAX_FIT_ERROR_MM`; residual alto recusa e sugere Pro |
| **C4** | Desfazer a última leitura do trio | ✅ | “Limpar última” → `clearLastFilledReading` (só o formulário) |
| **C5** | Merge multi-aba da sequência Pro | ✅ | `unionProSequence` por `id`; tombstone no Desfazer |
| **C6** | Aba Revisar a partir do Escopo | ✅ | `reviewTabTargetFromStage('intake')` → guia |
| **C7** | JSON CAD emitir pontos pendentes | ✅ | `exportCadBimJson` stubs `status: 'pending'` |
| **C8** | DP 8 (`unit_switch`) da D9 Pro | ✅ | `laserUnitIsKnownMm`; recusa enum ≠ `0x76` |

### 5.2 Experiência do usuário

| ID | Item | Status | Evidência |
|----|------|--------|-----------|
| **U1** | PWA: HTML network-first × JS cache-first | ✅ | `isNetworkFirstStatic` cobre `/js/`, `.css`, `.mjs` |
| **U2** | Chrome de campo em PT com locale en-US | ✅ | Documentado pt-BR-only (GUIA-DE-CAMPO + DOCUMENTACAO) |
| **U3** | Privacidade da leitura por voz | ✅ | Opt-in `asbuildo_voice_cloud_consent_v1` |
| **U4** | Relatório humano sem `[wall_1_length]` | ✅ | Título localizado; id só em CSV/JSON |
| **U5** | Ilustração da coifa reusa `stove_width.svg` | ✅ | `assets/guide/hood_width.svg` |
| **U6** | Δ projeto×as-built ignora face | ✅ | `designFace` persistido; Int vs Ext → `comparable: false` |
| **U7** | `GET /api/tuya-ble/credentials` via Tailscale Serve | ✅ | `isLoopbackAddress` **e** `isLoopbackHttpHost`; paste JSON no celular |

### 5.3 Fora desta lista (não fazer)

- CRDT, Tailscale Funnel, cotas em mm só por visão, BIM IFC, contas na nuvem, FF/FL industrial  
- Reabrir P1–P3 fechados (D-S5, CSV/DXF, PWA, merge, perímetro L, coverage domain-only **como está documentado**)  
- Passada humana NVDA/TalkBack (`VALIDACAO-CAMPO-A11Y.md` continua opcional)

### 5.4 Diagonal por vão — ✅ Feito 2026-09-05

Item opcional da revisão de ofício (onda 2): prova de esquadro **da abertura**, sem substituir as diagonais do ambiente.

| Peça | Onde |
|------|------|
| Dims `diagonal_1` / `diagonal_2` | `elementCatalog.js` — porta, janela, corrida de armário; `required: false`; SVG `assets/guide/diagonal.svg` |
| Essencial = 22 | `isStepActive` exclui as ids `door/window/cabinet_run_N_diagonal_1/2` |
| Auditoria | `opening_diagonal_spread` se \|D1−D2\| > **15 mm** (ambiente: 30 mm / `diagonal_spread`) |
| Revisão | `#opening-square-panel` |
| Export | `opening_square_proofs` no JSON CAD; seção no relatório humano e no pacote |
| Pro | entra na fila da abertura (N/A se não for medir) |

Testes: `test/opening-square-proof.test.js`.

---

## 6. Como manter este documento

1. **Só existe um plano aberto:** [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md). Este arquivo é o histórico das fases fechadas.  
2. Funcionalidade **nova** grande entra na fila de pendências ou substitui esse arquivo (com data).  
3. Não acumular mais de um dia de trabalho sem commit (regra em [docs/README.md](./README.md)).

---

## 7. Histórico de planos (somente leitura)

Documentos de planos fechados e auditorias datadas **não estão mais no tree** — só no histórico git (último estado completo: commit de arquivamento em `docs/arquivo/`, depois hard-delete). Resumo do que já foi entregue:

| Tema | Entrega |
|------|---------|
| Melhorias futuras | Planta 2D, PDF, anotador, revisita, voz, cut list, perfis custom |
| Evolução planejamento | F1–F6 catálogo / zonas / cut list |
| Modo Profissional + UX | 3º modo de captura |
| Novatos / robustez | Intake enxuto, spread, backup, voz |
| Perfis / elementos | 11 perfis, 26 tipos, gating Pro |
| Interiores (gesso, cortinas-projeto, mesa, tapete) | 13 perfis, 28 tipos — 2026-09-07 |
| Hierarquia UX | Obra › Cômodo › Como medir › Checklist |
| A11Y campo | Gates CI + checklist humano |
| Split domShell | Shell modular |
| [D-S5-SYNC-LAN.md](./D-S5-SYNC-LAN.md) | Sync (Atlas) — entregue 2026-08-31; auto-sync 2026-09-02 |
| Fotos anotadas no Atlas | Anotar/Excluir em qualquer modo; `media` + `keepPhotoMeta` — 2026-09-02 |
| Coleta Pro intuitiva | Percurso esquerda/direita + planta/elevação ao vivo + extras “Tem X?” — 2026-09-03 |
| Continuidade da coleta | Pinça r1 ao avançar (Guiado / Lista / Pro) — 2026-09-03 |
| Qualidade da coleta + UX (§5) | C1–C8 / U1–U7 — 2026-09-05 |
| Ata 2026-09-06 (sync/IA/UX/docs) | Bugs 1–4 + suggestions 5–30 — 2026-09-06 |

---

## 8. Expansão interiores — ✅ Feito 2026-09-07

Pedido do dono: o app também serve **designers e arquitetos de interiores**, não só marcenaria.

| Peça | Onde |
|------|------|
| Perfil `gypsum` | Rebaixo / forro de gesso — teto como trabalho principal |
| Perfil `window_treatments` | Cortinas / persianas (projeto) |
| Tipo `table` | Mesa solta (jantar / centro / lateral): L × P × A + circulação |
| Tipo `rug` | Tapete no piso: L × P; espessura e offset opcionais |
| Rebaixo em planta | `ceiling_drop_N_plan_length` / `plan_width` + nota |
| Sala / genérico / comercial | ligam mesa + tapete; varanda liga mesa |

Não reabre P1–P3. As-built continua 3 leituras / N/A. IA não inventa mm.

---

## 9. Hierarquia espacial (NT-IA-002) — ✅ Feito 2026-09-07

Pedido do dono: encerrar o tema (espaço ≠ face ≠ intervenção) e, em seguida, **adotar** setor, trecho, multi-âncora e pano de forro — todos **opt-in no Profissional**.

| Peça | Onde |
|------|------|
| Árvore do produto | Inalterada: Obra › Espaço › Checklist › Pontos |
| Altura / rebaixo na face | `pro_wall_N_height`, `pro_wall_N_ceiling_drop_*`; livre = altura − queda |
| Herança | Sem opt-in → padrão do setor (se houver) e depois do espaço; opt-in vazio → incompleto |
| Intervenção | `hostFaceId(s)` / `hostOpeningId(s)` / `hostPanelId`; sem âncora exigida não exporta |
| Setor espacial | `session.spatialSectors` — Cozinha / Área de Serviço **no mesmo cômodo**; “+” no nome **não** vira setor |
| Trecho | `wall.segments[]` — variação no meio da face |
| Pano de forro | `session.ceilingPanels` — retângulo em planta, 1+ faces |
| Multi-âncora | Armário em P1+P4 = min das alturas livres; trilho em 2 vãos = soma das larguras |
| Essencial | 22 medidas; sem setor/trecho/disciplina |
| Schema | v6 |

Fixture: `test/spatial-hierarchy.test.js` + `test/spatial-layout.test.js`.

Voltar ao [índice](./README.md).
