# Asbuildo — Auditoria exaustiva completa

**Data:** 2026-07-22  
**Escopo:** repositório inteiro (`js/domain/*`, `js/ui/*`, `js/app.js`, `index.html`, `assets/guide`, `test/*`, `scripts/*`)  
**Método:** gates automatizados + probe de domínio + varredura estática (wiring, XSS, unidades, merge, IA)

---

## 1. Sumário executivo

| Resultado | Detalhe |
|-----------|---------|
| **Critical / High** | **0** |
| **Medium** | **0** (sem achados novos bloqueantes) |
| **Low / residual** | polish consciente (ver §5) |
| **Regressão de produto** | **Não detectada** |

O núcleo as-built (3 leituras, N/A, Int/Ext, merge writer-safe, IA só de escopo) permanece íntegro. Evoluções recentes (views D-P6, geometria G*, rodapé multi-trecho, descrição por IA) estão cobertas por testes e probes.

**Veredito:** **APTO para uso de campo** com procedimento de backup `.json` e `npm start` quando IA for necessária.

---

## 2. Gates automatizados

| Gate | Resultado |
|------|-----------|
| `node --test --test-force-exit test/**/*.test.js` | **380 pass / 0 fail** (93 suites) |
| `npm run audit` / `mega-audit.mjs` | **MEGA AUDIT OK** FAIL=0 WARN=0 INFO=2 |
| `final-review.mjs` | **FINAL REVIEW OK** FAIL=0 **OK=59** |
| `npm run coverage` (c8 `js/domain`) | **lines ~90,6%** (≥ threshold 40%) |
| `scripts/exhaustive-probe.mjs` | **51/51 pass** |

**Métricas de código**

| Métrica | Valor |
|---------|--------|
| Módulos `js/domain` | 27 |
| Módulos `js/ui` | 6 |
| Etapas no catálogo guia | 158 (138 measures no audit) |
| Arquivos de teste | 38 |
| `js/app.js` | ~76,9 KB / ~2 186 linhas (shell de orquestração) |

---

## 3. Probe de domínio (caminho real)

| Área | Check | Status |
|------|-------|--------|
| Consensus | `finalizeTriple` 3 iguais → as-built | OK |
| Perímetro D-G1 | 4 paredes retângulo → ok | OK |
| D-G2 | suggest L = as-built parede | OK |
| D-G3 | room box CL | OK |
| Unidades | 4000 mm → input cm `"400"` → parse 4000 mm | OK |
| Rodapé multi | COUNTABLE + steps + qty 2 filtra trecho 3 | OK |
| Alias legado | `baseboard_height` → `baseboard_1_height` | OK |
| D-G5 | preview par piso completo | OK |
| Merge D-S2 | união medidas + preferStage base = intake | OK |
| Fotos | remove sem união cega | OK |
| Lean mirror | sem `data:image` | OK |
| IA descrição | vazio → preenche; texto usuário → mantém | OK |
| D-C1 SVGs | floor_level / wall_plumb / curtain | OK |
| Imports | 27 domain + 6 ui carregam | OK |
| D-P6 | intake/guide/review wired; sem `wireInfoTips` local | OK |
| Nav guia | `ctx.renderGuideStep` (sem globalThis) | OK |
| Suggest-L | `formatWorkUnitInput` em guide + review | OK |
| XSS | notes, formatTripleStats, library title escapados | OK |

---

## 4. Checklist por tema de produto

### 4.1 Núcleo as-built
- [x] 3 leituras → as-built + seguro; recoleta por spread  
- [x] N/A sem inventar zero  
- [x] Int/Ext onde aplicável  
- [x] Gate foto + descrição (descrição pode vir da IA se vazia)

### 4.2 Escopo / módulos
- [x] Perfis essential/generic/kitchen/…  
- [x] Quantidades multi-instância (incl. **rodapé trechos 1–3**)  
- [x] IA evidence-based (`present` omitido ≠ absent)  
- [x] Auto-apply módulos + descrição se vazia  

### 4.3 Persistência / multi-aba
- [x] Biblioteca multi-ambiente  
- [x] Merge medidas + preferStage / writer módulos e fotos  
- [x] Snapshots D-S3, import merge D-S4  
- [x] Cota proativa D-S1  

### 4.4 Geometria / revisão
- [x] Perímetro, room box, suggest-L, preview i%  
- [x] Desnível piso / prumo / slopes  
- [x] Export human/CAD/CSV/JSON  

### 4.5 Arquitetura UI
- [x] Views `intakeView` / `guideView` / `reviewView`  
- [x] infoTips, reviewPanels, glossary  
- [x] Guards em hot paths (`$()`)  

### 4.6 Engenharia
- [x] CI test+audit+coverage  
- [x] jsconfig / eslint / probe script  

---

## 5. Achados residuais (não bloqueantes)

| ID | Sev | Descrição | Ação sugerida |
|----|-----|-----------|---------------|
| L1 | ~~Baixo~~ | Galerias usavam `innerHTML`+dataUrl | **Feito** — `js/ui/photoThumbs.js` |
| L2 | Baixo | Cobertura de `xaiClient` menor (rede/mock) | OK para opt-in |
| L3 | ~~Baixo~~ | E2E só domain import | **Feito** — cliques Playwright intake→medida→review |
| L4 | ~~Baixo~~ | lint/TS/i18n parciais | **Feito** — lint max0, typecheck, chrome en-US |
| L5 | Baixo | IA exige `npm start` + `.env` | Mensagens puras `formatAiProxyStatusMessage`; sem mudar modelo de segurança |

**Residual L1–L4 fechados em 2026-07-23.** L2/L5 conscientes (opt-in IA).

---

## 6. Invariantes reconfirmados (não reabrir)

1. IA **não** grava as-built em mm.  
2. Merge **não** faz OR de módulos nem união cega de fotos.  
3. Stage no merge **não** é max-rank.  
4. Suggest-L **não** preenche raw mm se unit ≠ mm.  
5. Descrição IA **não** sobrescreve texto já digitado pelo usuário.  

---

## 7. Como reproduzir esta auditoria

```bash
cd asbuildo
node --test --test-force-exit test/**/*.test.js
npm run audit
node scripts/final-review.mjs
npm run coverage
node scripts/exhaustive-probe.mjs
```

---

## 8. Conclusão

Auditoria **exaustiva** sem falhas de gate e com probe de domínio 51/51.  
Estado do código: **maduro e coerente** com a documentação atual (wave 2 + rodapé multi-trecho + descrição IA).  

Próximos polish opcionais apenas: E2E de cliques, i18n, aprofundar types/lint — listados em [DIVIDAS-RESIDUAIS.md](../DIVIDAS-RESIDUAIS.md).

---

*Gerado em 2026-07-22. Logs de sessão: `asbuildo-audit-20260722-210057` (test, mega-audit, final-review, coverage, exhaustive-probe).*
