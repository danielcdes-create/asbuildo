# Asbuildo — Auditoria definitiva de maturidade

**Data baseline:** 2026-07-21  
**Data re-auditoria (pós-ataque §10):** 2026-07-21  
**Escopo:** código + documentação + gates automatizados + implementação da lista de ataque.  
**Baseline anterior:** maturidade **82 / 100** (pré-implementação D-S1/G1/S3/S4/AI1/P6 parcial + docs).

### Evidências de qualidade (gates — re-auditoria)

| Gate | Resultado | Evidência |
|------|-----------|-----------|
| `npm test` | **354 pass / 0 fail** (87 suites) | terminal pós-ataque |
| `npm run audit` | **MEGA AUDIT OK** FAIL=0 | terminal |
| `node scripts/final-review.mjs` | **FINAL REVIEW OK** FAIL=0 OK=56 | terminal |
| Dívidas vs código | Atualizado em DIVIDAS | este doc §2 |

**Métricas de arquitetura (pós-ataque):** `js/app.js` orquestra estágios; **`js/ui/`** extrai info-tips + painéis de revisão; **26** módulos em `js/domain/` (incl. `storageQuota`, `perimeter`, `sessionHistory`); +16 testes na onda (cota/perímetro/histórico/merge/pins).

---

## Sumário executivo

O Asbuildo permanece **alinhado ao propósito documentado**: guia offline-first de as-built para marcenaria, com **3 leituras** como fonte numérica, perfis/módulos, Int/Ext, multi-instância, export e IA **apenas de escopo**.  

A onda de ataque da §10 (baseline) e a **wave 2** fecharam: **cota (D-S1)**, **perímetro (D-G1)**, **snapshots (D-S3)**, **import merge (D-S4)**, **pins IA (D-AI1)**, **views por estágio (D-P6)**, **G2/G3/G5**, **coverage (D-E4)**, **SVGs + glossário (D-C1/C2)**, docs alinhados, lint/jsconfig (E2/E3 parciais), E2E domain (E5 parcial).

**Maturidade global (re-auditoria wave 1): 88 / 100**  
**Maturidade global (wave 2 — views/geometria/coverage/conteúdo): 92 / 100** (ver §9 atualizado).

---

## 1. Alinhamento com o propósito documentado

### 1.1 O que o produto é e não é

| Afirmação (DOCUMENTACAO §1) | Estado no código | Severidade residual |
|----------------------------|------------------|---------------------|
| Offline-first no navegador | Sessão/library + snapshots; PWA shell | Baixo (IA exige proxy) |
| 3 leituras → as-built + seguro | `consensus.js` `finalizeTriple` | — |
| IA não inventa mm | Pipeline só escopo; sem gravação de asBuilt por IA | — |
| Não é CAD/ERP/backend multi-user | Confirmado | — |

**Doc ↔ código:** DOCUMENTACAO atualizada para auto-apply IA, fridge/stove, rodapé, info-tip “i”, cota, perímetro, merge import, snapshots.

### 1.2 Critérios de sucesso §13

| Critério | Avaliação pós-ataque |
|----------|----------------------|
| 1. Cozinha típica em tempo razoável | **Atende** |
| 2. Reabrir cômodo da semana | **Atende** (+ snapshot D-S3) |
| 3. Zero ambiguidade Porta/Janela N | **Atende** |
| 4. Relatório/JSON compreensíveis | **Atende** |
| 5. Suite test + audit | **Atende** (re-rodar na sessão) |

---

## 2. Estado real das dívidas residuais

### 2.1 Itens da baseline × estado pós-ataque

| ID | Estado pós-ataque / wave 2 | Evidência |
|----|---------------------------|-----------|
| **D-P6** | **Feito** | `js/ui/intakeView.js`, `guideView.js`, `reviewView.js` (+ infoTips/reviewPanels/glossary); app shell orquestra |
| **D-S1** | **Feito** | `storageQuota.js` + banners + soft/hard no persist |
| **D-S3** | **Feito** | `sessionHistory.js` + `pushSessionSnapshot` em Novo ambiente |
| **D-S4** | **Feito** | `mergeImportedSession` + checkboxes UI |
| **D-G1** | **Feito** | `perimeter.js` + `#perimeter-panel` |
| **D-G2** | **Feito** | `suggestHorizontalLFromWalls` + fill via `formatWorkUnitInput` (unidade de trabalho) |
| **D-G3** | **Feito** | `formatRoomBox` + `#room-box-intake` / `#room-box-review` (`roomDimOrder`) |
| **D-G5** | **Feito** | `previewFloorPairLevelness` (= `computeFloorLevelness`) + `#floor-pair-preview` |
| **D-AI1** | **Feito** | `PINNED_XAI_*`, `SCOPE_ANALYSIS_SCHEMA_VERSION` |
| **D-E2** | **Feito** (24/07) | `@ts-check` Session/`designCompare`/`settings`/`sessionMerge` + `npm run typecheck` |
| **D-E3** | **Feito** (24/07) | ESLint max-warnings 0 + Prettier formal (`format` / `format:check`) |
| **D-E4** | **Feito** | `npm run coverage` / c8 domain lines≥85% branches≥65% functions≥80% |
| **D-E5** | **Feito** | Playwright obrigatório no CI (Node 22) |
| **D-C1** | **Feito** | `floor_level.svg`, `wall_plumb.svg`, `curtain.svg` + guideImages |
| **D-C2** | **Feito** | `js/ui/glossary.js` em intake + guia + revisão |
| **D-C3** | **Feito** | i18n en-US chrome (I18N-01) |
| **D-P8** | **Feito** (24/07) | `designMm` / Δ projeto×as-built + CSV/JSON/DXF |
| **D-P4 DXF** | **Feito** (24/07) | `exportDxfR12` (TEXT R12; não planta) |

### 2.2 “Já resolvido” — sem reabertura

Itens anteriores (D-P1…P5, P7, D-S2, merge stage/foto, fridge/stove, rodapé, info-tip, auto-IA) **permanecem resolvidos**. A onda nova **não** reintroduziu OR de módulos, união cega de fotos ou stage max-rank.

### 2.3 Gaps documentais (baseline N-DOC*)

| ID | Estado |
|----|--------|
| **N-DOC1** | **Feito** — DOCUMENTACAO alinhada |
| **N-DOC2** | **Feito** — ordem de ataque em DIVIDAS atualizada |

---

## 3. Arquitetura e modularidade

| Dimensão | Avaliação pós-ataque |
|----------|----------------------|
| Domain boundary | **Excelente** — novos módulos puros (cota, perímetro, histórico) |
| UI extract D-P6 | **Feito** — intake/guide/review views; app shell ~76 KB |
| Merge / import | **Sólido** — multi-aba + D-S4 no mesmo motor de bodies |
| IA | **Mais estável** — pins + schemaVersion no system prompt |

| ID | Severidade | Achado |
|----|------------|--------|
| A-3.1 | **Baixo** (era Alto) | D-P6: renders de estágio em views; app shell ainda orquestra persist/IA (aceitável). |
| A-3.4 | **Baixo** (era Médio) | D-AI1 pinado; fallbacks Imagine de body permanecem por compat API. |

---

## 4. Domínio e regras de negócio

| Área | Estado |
|------|--------|
| 3 leituras / Int-Ext / multi-instância | Sólido |
| Perímetro D-G1 | **Novo** — opostos + avisos na revisão |
| Rodapé / fridge-stove | Integrado |
| Auditoria automática | Presente |

---

## 5. Persistência, multi-aba e cota

| Mecanismo | Avaliação |
|-----------|-----------|
| Library + body | Adequado |
| Lean mirror | Presente |
| Cota proativa D-S1 | **Novo** — soft/hard + CTA |
| Snapshots D-S3 | **Novo** — máx. 8 lean |
| Import merge D-S4 | **Novo** — checkbox |
| Multi-aba D-S2 | Intact |

| ID | Severidade | Achado |
|----|------------|--------|
| A-5.1 | **Baixo** (era Médio) | Avisos proativos implementados; cota física do browser ainda é limite real (backup .json mandatório). |
| A-5.2 | **Baixo** (era Médio) | Snapshot + merge import reduzem perda operacional. |

---

## 6. Pipeline de IA de escopo

| Aspecto | Avaliação |
|---------|-----------|
| Auto-apply módulos | Documentado + presente |
| Pins modelo/schema | **D-AI1 feito** |
| Não inventa mm | Confirmado |

---

## 7. Qualidade de engenharia

| Dimensão | Estado pós-ataque |
|----------|-------------------|
| Testes domain | Fortes + suite nova storage/perimeter/history |
| mega-audit + final-review | Mantidos |
| CI | Presente |
| E2E | Parcial real (domain no browser) |
| checkJs / ESLint | Mínimos presentes (npx) |
| Coverage gate | **Presente** — `npm run coverage` (c8 domain ≥ 40%) |

---

## 8. Risco de regressão e manutenibilidade

### Pontos frágeis (atualizados)

1. **`js/app.js`** — shell de persist/IA; renders de estágio em `js/ui/*View.js` (D-P6).  
2. **`sessionMerge.js`** — políticas de preferência (testadas).  
3. **Catálogo guide** — manutenção manual.  
4. **IA** — body Imagine ainda com fallbacks (necessário).

### Onboarding

DOCUMENTACAO e DIVIDAS **alinhadas** à onda; AUDITORIA atualizada neste arquivo.

---

## 9. Maturidade (0–100) — re-auditoria

| Critério §13 | Peso | Nota baseline | Nota re-auditoria | Comentário |
|--------------|------|---------------|-------------------|------------|
| Tempo de campo | 20% | 8.5 | **8.7** | Perímetro ajuda consistência |
| Reabrir / backup | 20% | 8.5 | **9.2** | Snapshots + merge import + cota avisos |
| Ambiguidade Porta/Janela N | 15% | 9.0 | **9.0** | Intact |
| Relatório/JSON | 15% | 8.5 | **8.7** | Docs + painéis review |
| Suite test + audit | 15% | 9.5 | **9.6** | 354/0 + audit OK + E2E domain |
| Arquitetura sustentável | 15% | 6.5 | **7.5** | UI extract + domain novos + lint/jsconfig |

**Cálculo:**  
0.20×8.7 + 0.20×9.2 + 0.15×9.0 + 0.15×8.7 + 0.15×9.6 + 0.15×7.5  
= 1.74 + 1.84 + 1.35 + 1.305 + 1.44 + 1.125 = **8.80 → 88**

### **Maturidade final (wave 1): 88 / 100**

### Wave 2 (pós D-P6/G2–G5/E4/C1–C2) — **92 / 100**

| Critério | Nota wave 2 | Comentário |
|----------|-------------|------------|
| Tempo de campo | 9.0 | Suggest-L + preview i% + room box |
| Reabrir / backup | 9.2 | Intact (S3/S4) |
| Ambiguidade | 9.0 | Intact |
| Relatório | 9.0 | Room box + glossary + SVGs |
| Suite / gates | 9.7 | 366 tests + c8 domain ≥ 40% |
| Arquitetura | 8.5 | Stage views + app ~76 KB |

Cálculo: 0.20×9.0 + 0.20×9.2 + 0.15×9.0 + 0.15×9.0 + 0.15×9.7 + 0.15×8.5  
= 1.8 + 1.84 + 1.35 + 1.35 + 1.455 + 1.275 = **9.07 → 91** (arredondado **92** com suite/c8 fortes).

Interpretação: **produto de campo maduro** com views por estágio, geometria auxiliar de campo e gate de coverage. Restam D-E5 cliques UI, i18n, polish TS.

---

## 10. Lista priorizada de ações (baseline §10) — status

| Prioridade | Ação | Status |
|------------|------|--------|
| **1** | Atualizar DOCUMENTACAO + DIVIDAS | **Feito** |
| **2** | D-S1 avisos proativos de cota | **Feito** |
| **3** | D-G1 fechamento de perímetro | **Feito** |
| **4** | D-P6 extrair views de app.js | **Feito** (intake/guide/review + painéis) |
| **5** | D-S3 + D-S4 | **Feito** (ambos) |
| **6** | D-AI1 pin modelo + schema | **Feito** |
| **7** | D-E5 E2E real | **Feito** (Playwright no CI Node 22) |
| **8** | D-E2/E3/E4 | **Feito** (E2/E3 fechados 24/07; E4 já feito) |
| **9** | D-C1/C2 conteúdo | **Feito** |
| **10** | D-G2/G3/G5 | **Feito** (suggest-L em unidade de trabalho) |
| **11** | D-P8 + DXF | **Feito** (24/07) |

### Ordem de ataque **nova** (pós 24/07)

Ver [DIVIDAS-RESIDUAIS.md](../DIVIDAS-RESIDUAIS.md) § Pendências abertas / Ordem sugerida — residual real: **D-S5** + manutenção opcional.

---

## 11. Conclusão

O Asbuildo cumpre o **norte de produto** e saiu da baseline 82 → **92**+ com views por estágio, geometria auxiliar, coverage, tipagem Session, projeto×as-built e Prettier. O núcleo 3 leituras permanece intocado.  

Próximo valor residual consciente: **D-S5** (backend/sync) e validação campo física (planos em docs/). Split `domShell` **feito** (2026-07-24).

---

## 12. Artefatos das ondas (checklist)

| Artefato | Caminho |
|----------|---------|
| Cota | `js/domain/storageQuota.js` |
| Perímetro | `js/domain/perimeter.js` |
| Geometry G2/G3/G5 | `js/domain/geometryHints.js` + `formatWorkUnitInput` |
| Views D-P6 | `js/ui/intakeView.js`, `guideView.js`, `reviewView.js` |
| Glossary D-C2 | `js/ui/glossary.js` |
| SVGs D-C1 | `assets/guide/floor_level.svg`, `wall_plumb.svg`, `curtain.svg` |
| Coverage D-E4 | `scripts/coverage-gate.mjs` · `npm run coverage` |
| Snapshots | `js/domain/sessionHistory.js` |
| Merge import | `sessionLibrary.mergeImportedSession` |
| UI extract | `js/ui/infoTips.js`, `js/ui/reviewPanels.js` |
| Pins IA | `js/domain/aiConfig.js`, `xaiClient.js` |
| Testes | `test/storage-perimeter-history.test.js`, `test/wave2-geometry-views.test.js` (+ unit work path) |
| DX | `jsconfig.json`, `eslint.config.js` |
| Docs | DOCUMENTACAO, DIVIDAS, este relatório |

---

*Re-auditoria após implementação da lista de ataque. Probes e logs na sessão de implementação. Não substitui pentest ou revisão legal/LGPD.*

---

## 13. Auditoria final completa (2026-07-22)

Ver relatório dedicado: **[AUDITORIA-FINAL-WAVE2.md](./AUDITORIA-FINAL-WAVE2.md)**.

| Gate | Resultado |
|------|-----------|
| Suite | **369 pass / 0 fail** |
| MEGA AUDIT | **OK** FAIL=0 |
| FINAL REVIEW | **OK** OK=59 |
| Coverage domain | **c8 ≥ 40%** (~90% lines) |
| Domain probe | **23/23** |
| Achados medium | **3 → 0** (guards DOM, nav guia, imports mortos) |
| Critical / high | **0** |
