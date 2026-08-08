# Auditoria exaustiva — Asbuildo (2026-08-01)

**Escopo:** projeto completo após entrega F1–F6 do [PLANO-EVOLUCAO-PLANEJAMENTO.md](./PLANO-EVOLUCAO-PLANEJAMENTO.md).  
**Objetivo:** garantir funcionalidade, consistência estrutural e **convergência matemática** nas APIs de domínio embarcadas (triple → as-built/safe, slope/plumb/piso, perimeter, zone fit, cut-list ceil).  
**Veredito:** ✅ **GO para uso em campo** (FAIL = 0 em todos os gates; matemática verificada nas funções *shipped*).

---

## 1. Gates (Anexo C + cobertura)

| Gate | Resultado | Evidência |
|------|-----------|-----------|
| `npm run lint` | EXIT 0 | `{SCRATCH}/gates.log`, `gates-final.log` |
| `npm run typecheck` | EXIT 0 | idem |
| `npm test` | **754 pass**, fail 0 (inclui regressões safe≤asBuilt + face F3) | `gates-safe-fix.log` |
| `npm run audit` | **FAIL=0 WARN=0** INFO=2 | após alinhamento F3 face; `structure.log` + re-run |
| `npm run coverage` | OK lines **91.23%** / branches 74.41% / functions 96.48% | `gates-final.log` |
| `npm run pwa:check` | manifesto OK (121 assets, hash regenerado) | `gates-final.log` |
| `npm run review` | SUMMARY FAIL=0 WARN=0 OK=59 | `gates-final.log` |
| `npm run probe` | 53/53 pass | `structure.log` |

Logs capturados em sessão de auditoria sob o scratch do implementer:
- `gates.log` / `gates-final.log`
- `math-tests.log` / `math-convergence.log`
- `structure.log`
- `adversarial-notes.md` (28 checks OK / 0 FAIL)

**Playwright E2E** (já na suite `npm test`): capture-mode (F1), pwa-offline, a11y lightbox, AI session leak, guide-flow — todos verdes na corrida completa.

---

## 2. Convergência matemática (APIs shipped)

Fonte: `test/math-convergence-audit.test.js` + suíte existente (consensus, slope, plumb, planning-zones, cut-list, units) + script adversarial.

| Domínio | Função shipped | Invariante verificada | Status |
|---------|----------------|----------------------|--------|
| Triple | `finalizeTriple` / `recordTripleMeasure` | `safeMm ≤ asBuiltMm` **sempre** (incl. decimais + quantização `precisionMm`); `spreadMm = max−min`; recoleta se spread > tol | OK (corrigido 2026-08-01: roundMm mean vs min cru; clamp safe após grade do projeto) |
| Inclinação | `computeSlope(h1,h2,L)` | `percent = round((Δh/L)×100, 1)` (ex.: 20/2000 → 1%) | OK |
| Prumo | `computeWallPlumb(Δx,H)` | `mmPerM = (Δx/H)×1000` (2 mm / 1000 mm → 2 mm/m) | OK |
| Piso | `computeFloorLevelness` | Ex.: Δh 6 em L 3000 → 0,2%; classes NBR 9050 (atenção, não veredito legal) | OK |
| Zona | `computeZoneFit` | Largura controlante = **mínimo** dos `safeMm`, não média; spread = max−min; recommended ≥ 0 quando válido | OK |
| Lista de corte | `ceilMaterial` / `buildCutList` | Totais **sempre ≥** valor cru (ceil); negativos rejeitados | OK |
| Schema | `migrateSessionSchema` / `hydrateSession` | v2→3 `planningZones: []`; reaplicar é **idempotente** | OK |

Interpretação de “convergência”: reaplicar migrate/hydrate não altera o corpo; fórmulas são estáveis e monotônicas nos sentidos documentados (safe ≤ as-built; material nunca subestimado). **Não** é teorema de ponto fixo formal.

---

## 3. Coerência de catálogo / camadas

| Check | Resultado |
|-------|-----------|
| IDs de `GUIDE_STEPS` únicos | 343 steps, set size = length |
| Toda measure step tem imagem em disco | OK (`getStepImage` + `existsSync`) |
| `MEASURE_ROLES` para measures não-custom | OK |
| `COUNTABLE_KINDS.max` = `buildCountableKinds()` | OK (incl. F3.a tetos) |
| `ELEMENT_GROUPS` cobre `door_6` etc. | OK |
| Schema `SESSION_SCHEMA_VERSION` | **3** (docs alinhados) |
| Imports `js/domain` → app/ui | **0** vazamentos |
| Domain modules | 43 |

---

## 4. Achados adversarial e correções nesta auditoria

### 4.1 Corrigido

| Achado | Severidade | Ação |
|--------|------------|------|
| 78× `WARN: defaultFace on non-face step` (tipos F3) | WARN → **0** | `faceAppliesToMeasure` em `js/domain/intExt.js` passou a reconhecer cotas de vão/planta de niche, cabinet_run, beam, cornice, threshold, ac_unit, shaft, panel (alinhado ao `defaultFace` do catálogo). Testes em `test/intExt.test.js`. |
| Coverage floor em `intExt.js` após expansão | FAIL gate coverage (transitório) | Cobertura restaurada com asserts F3 + re-run gate OK. |
| **`safeMm > asBuiltMm` com decimais / precisionMm** (skeptic) | **HIGH / math** | `computeTripleStats`: safe = `min(roundMm(min), asBuilt)` na mesma grade 0,1 mm. `recordTripleMeasure`: quantiza **safe e asBuilt** com `roundToPrecision` e clamp `safe ≤ asBuilt`. `audit.js`: ao reparar canônica, re-clamp safe. Repro: `finalizeTriple(1000.04×3)` e `recordTripleMeasure(..., 1000.4, precision=1)`. Testes: `test/consensus.test.js`, `test/math-convergence-audit.test.js`. |

### 4.2 Residuais aceitos (não bloqueantes)

| Residual | Severidade | Por quê aceitar |
|----------|------------|-----------------|
| INFO mega-audit (catalog steps/measures counts) | INFO | Informativo. |
| AVISO normativo NBR 9050 / 15961-2 no app | produto | Linguagem de “limite de atenção”, nunca bloqueio legal — fora de escopo certificar norma. |
| SVGs genéricos em vários dims F3 | baixo | Arte reutilizada; ids e MEASURE_ROLES corretos; não afeta mm. |
| Cobertura de ramos raros em `photo.js` / `aiScope` | baixo | Já acima do floor global; sem FAIL. |

### 4.3 Não encontrados

- Inconsistência safe vs as-built  
- Zone fit usando média em vez de min  
- Cut-list subestimando material  
- Schema v3 não idempotente  
- Import domain→ui/app  
- Steps duplicados ou imagens faltando  

---

## 5. Plano F1–F6 vs código

| Fase | Código presente | Testes |
|------|-----------------|--------|
| F1 captura + add element | index + sessionScope + freeGuideView | capture-mode-flow, scope-on-demand |
| F2 elementCatalog | elementCatalog.js + snapshot | element-catalog-snapshot |
| F3 tipos/tetos/perfis custom | catalog + profiles + customProfilesAdapter | element-types-new, custom-profiles |
| F4 planningZones schema 3 | planningZones.js + session migrate | planning-zones |
| F5 cutList | cutList.js + export modes | cut-list |
| F6 library projects | sessionLibrary projectId | library-projects |

---

## 6. GO / NO-GO

| Critério de aceite do goal | Status |
|----------------------------|--------|
| Gates com zero FAIL | ✅ |
| Math consistente nas APIs shipped | ✅ |
| Catálogo/schema/camadas coerentes | ✅ |
| Relatório em `docs/` | ✅ este arquivo |
| FAILs encontrados corrigidos no repo | ✅ faceApplies F3 |

### ✅ GO para uso em campo

Recomendação: usar em levantamento real; validar no celular (viewport ~412 px) o tempo de render da Lista livre com escopo maximizado se o catálogo parecer lento — mitigação já prevista no plano (virtualizar seções).

---

## 7. Comandos para revalidar

```bash
cd C:\Users\danie\asbuildo
npm run lint && npm run typecheck && npm test && npm run coverage && npm run audit && npm run review && npm run probe && npm run pwa:check
node --test test/math-convergence-audit.test.js
```

---

*Auditoria executada na sessão 2026-08-01. Evidências de corrida em scratch do implementer; testes reexecutáveis no repositório.*
