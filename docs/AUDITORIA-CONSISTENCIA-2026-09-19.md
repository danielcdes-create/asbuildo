# Auditoria adversarial de consistência e convergência — 19/09/2026 (2ª passagem)

> **Remediação posterior:** a passagem de 20/09/2026 está em [AUDITORIA-CONSISTENCIA-2026-09-20.md](./AUDITORIA-CONSISTENCIA-2026-09-20.md). Esta ata não foi reescrita.

**Tree:** HEAD `de5687f` + flake E2E / N20 desta passagem (sem PNGs `artifacts/`, `tmp/`, anexos Codex).  
**Contratos:** [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md) 19/09 e [NT-ASB-VALIDACAO-001.md](./NT-ASB-VALIDACAO-001.md). Atas 16/09 e a 1ª passagem 19/09 (`AUDIT_PLAN.md`, H11–B8) são evidência; não substituem estes contratos.

P1–P3, PLANO-VIGENTE §5, A01–A12 e H11–B8 **não foram reabertos** — revalidados sem reprodução nova.

## Pilares (achado ou “sem defeito novo”)

| Pilar | Resultado |
|---|---|
| (a) Medidas / NT-ASB / `safeMm` / papel geométrico | Sem defeito novo. Clamp em writer, hydrate, audit, export. Aceite de spread permanece `fail`. |
| (b) Persistência / quota | **N1–N4** (abaixo). |
| (c) Merge / conflitos / fotos / tombstones | Sem defeito novo. |
| (d) Export / strip raster | Strip ok. **N5** CSV alinhado ao JSON/relatório (colunas no fim). |
| (e) D2 Medir (`list`) / Pro | Hidratação `'wizard'`→`'list'` ok. **N6–N7** JSDoc e registro de projeto. |
| (f) Obra → Cômodo → Projeto | Sem defeito novo. Focado não fica em Pro. |
| (g) Sync Atlas / schema 9 | Sem defeito novo. |
| (h) Docs ↔ código | **N8–N10** manuais canónicos (diagrama Guiado/Lista/Pro, glossário “seguro”, dívida D2 “em aberto”). |

## Achados novos (remediados nesta passagem)

| ID | Sev | Defeito | Correção |
|---|---|---|---|
| **N1** | Alta | `onSaveMeasure`: persist `ok:false` deixava as-built só na memória | Snapshot + revert do store |
| **N2** | Alta | `onMarkAbsent`: idem para N/A (chips do shell já revertiam) | Snapshot + revert |
| **N3** | Alta | `openGuideAtStepId` devolvia `{ ok: true, reason: 'storage_failed' }` e avançava a UI | `ok: false` + revert; shell/revisão avisam |
| **N4** | Média | Entrar em Pro com perfil inerte persistia `generic` **antes** do modo; falha do modo deixava generic | Um persist; falha devolve sessão original |
| **N5** | Baixa | CSV sem papel geométrico / referência conservadora | Colunas estáveis intactas; `geometric_role`, `conservative_reference_kind`, `conservative_reference_mm` no fim |
| **N6** | Baixa | JSDoc `'wizard'|'list'|'pro'` como união viva | Captura viva `'list'|'pro'`; `setGuideViewMode` ainda aceita alias `wizard` |
| **N7** | Baixa | `normalizeProjectState` reexportava `wizard` no projeto | `wizard`→`list`; Pro só em levantamento completo |
| **N8–N10** | Média/baixa | Diagrama DOCUMENTACAO, glossário GUIA, DIVIDAS “unificar em aberto” | Alinhados a D2 + NT-ASB D05 |
| **N11** | Alta | `finalizeTriple(100.06)` arredondava o mínimo para 100.1 | `safeMm` não sobe o min observado |
| **N12** | Alta | `resolveMeasureConflict` republicava variante sem clamp | passa por `emptyMeasureEntry` |
| **N13** | Alta | `measureSafeMm` confiava em `safeMm` inflado | min das evidências |
| **N14** | Alta | Confirmar nota de pia avançava com persist falho | revert + não avança |
| **N15** | Média | Resolver conflito na Revisão ignorava persist | revert + aviso |
| **N16** | Média | `publicationSession` não capava contra r1–r3 / chave sem `id` | clamp por chave + leituras |
| **N19** | Média | Referência conservadora nula sem min/max; `ceiling_drop` como vão | leituras; obstáculo |
| **N20** | Média | Lock H2 de 300 ms começava em `markAdvanced`; render lento (c8) esgotava a janela e o 2.º Confirmar avançava a parede seguinte | `notifyStepShown` recomeça `busyMs` quando o próximo passo está no ecrã |

## Testes shipped

- `test/adversarial-audit-regressions.test.js` — N1–N5, N11–N13, N16, N19 (writers reais)
- `test/d2-unified-guide.test.js` — N7–N8

Chrome D2 não mudou (2 cards já no HTML).

E2E sob carga: `awaitAppReady` / `gotoOrigin` esperam o boot (`body` deixa de estar `inert`/`data-app-loading`) e navegam com `domcontentloaded` (timeout 60s). Sem isto, concorrência 4 + c8 estouravam 10s em `page.goto(..., load)` e interceptavam cliques no chrome. Helpers: `test/helpers/uiActions.js`.

H2: `test/audit-plan-remediation.test.js` — lock rearmado + caminho shipped (dois `detail=1` avançam uma etapa).

## Gate desta passagem

| Comando | Resultado |
|---|---|
| `npm test` (concorrência 4, antes do N20) | 1754 pass / 0 fail (~1000 s) |
| `npm run coverage` (com N20) | **OK** · EXIT=0 · 1755 pass / 0 fail · domain lines 93,36% / branches 79,42% / functions 97,42% (piso 85/65/80; per-file 50/35/40) |

Primeira corrida do coverage sob c8: `c8-exit:1` no teste «dois confirms detail=1» — o botão reativava porque o render comia os 300 ms. Percentagens já estavam acima do piso. Correção **N20**; reexecução verde.

## Residuais (não bloqueiam fabricação nesta passagem)

- Envelope Pro (`resolveMm`) ainda usa as-built (média) na altura livre da zona.
- `formatLinear` em mm (0 casas) pode mostrar seguro arredondado na tabela HTML; JSON/CSV levam o número armazenado.
- Enum Mongo ainda lista `'wizard'` no inbound; PUT hidrata para `list`.
- API `addSurveyProject(..., kind:'room')` aceita extra; a UI não oferece.

## Fora de escopo (inalterado)

D3, A11Y humana, CRDT, Funnel, IFC, mm só por visão, contas na nuvem.
