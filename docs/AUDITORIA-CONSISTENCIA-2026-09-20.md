# Auditoria de convergência, consistência e coerência — 20/09/2026

**Tree:** HEAD `31a7d4c` + remediação desta passagem (sem PNGs `artifacts/`, `tmp/`, anexos Codex).  
**Contratos:** [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md) 19/09 e [NT-ASB-VALIDACAO-001.md](./NT-ASB-VALIDACAO-001.md). A consistência 19/09 ([AUDITORIA-CONSISTENCIA-2026-09-19.md](./AUDITORIA-CONSISTENCIA-2026-09-19.md)) e a ata total 19/09 são evidência; **não** substituem estes contratos.

P1–P3, N1–N20, X01–X16, D2, D-S5 e demais IDs fechados **não foram reabertos** — revalidados sem reprodução nova, salvo o papel geométrico abaixo (D05 aplicado a IDs `target_*` de ocupação na pia).

## Pilares

| Pilar | Resultado |
|---|---|
| (a) Medidas / NT-ASB / `safeMm` / papel geométrico | `safeMm` clamp revalidado (`finalizeTriple(100.06)`, precisão 1 mm). **N21** (abaixo). |
| (b) Persistência / navegação | Sem defeito novo. N1–N4 / N14–N15 / N20 permanecem. |
| (c) Merge / fotos / tombstones | Sem defeito novo. União por ID; tombstone explícito. Probe com dois JPEG idênticos colapsa por hash — não é regressão (A04 usa rasters distintos). |
| (d) Export / strip raster | Strip em `buildSessionFile` e `measureConflicts` no PUT ok. DXF declara layer `OPENINGS` mas **não** emite LINE de vão Medir. |
| (e) Medir `list` / Pro | `'wizard'`/`junk` → `'list'`; Pro em nicho hidrata para `'list'`. |
| (f) Obra › Cômodo › Objectivo / focados | Diagonais e `*_3` recomendáveis não bloqueiam `complete`. Catálogo de cotas inclui `target_*` validados. |
| (g) Schema 9 / DDL 6 / Atlas | Sessão nova = schema 9 + `list`. Enum Mongo inbound `'wizard'` residual já declarado. |
| (h) Docs ↔ código | **N22–N24** (abaixo). |

## Achados novos (remediados nesta passagem)

| ID | Sev | Defeito | Correção |
|---|---|---|---|
| **N21** | Média | `geometricRoleForMeasureId` classificava `bowl`/`trap`/`pipe`/`support` **`_width`** (IDs `target_*` do projeto sob pia, “largura ocupada”) como `clearance`. Referência conservadora saía **mínimo** (400 mm num trio 400/410/420) em vez do **máximo** (420 mm). Profundidade já era obstáculo. Viola NT-ASB D05 / contratos 19/09. | `obstacle_extent` para `_width` e `_depth` desses elementos. CSV/JSON usam o writer shipped. |
| **N22** | Média | GUIA §3.3 (e o gerador do PDF) ainda descreviam o Escopo empilhado (notas / modo / roteiro / IA na faixa aberta). O HTML shipped é duas faixas: **Obrigatório para medir** + **Ajustar depois** fechado (X01). | GUIA + `gen-guia-campo-pdf.py` alinhados. |
| **N23** | Baixa | Ajuda in-app já distinguia **Falta** (vermelho, obrigatório) vs **Atenção** (amarelo, recomendável). GUIA/PDF omitiam o glossário. | GUIA §3.5 + PDF. |
| **N24** | Baixa | README/DOCUMENTACAO congelavam “55 módulos domain”, “15 views”, “108/188 testes”. Tree vivo: **89** domain, **30** ui, **199** `*.test.js`. | Contagens alinhadas; teste trava regressão. |
| **N25** | Baixa | Subtítulo da planta Medir passou a “Vista de cima · piso · …”; a planta Pro ficou sem “piso”. O teste de origem exigia o texto antigo nos dois modos. | `proPlanView` alinhado; teste no caption shipped. |
| **N26** | Média | `buildMissingChecklist` já ignorava `required: false`; `measureProgressForSession` ainda somava diagonais opcionais no total (16 vs 19 no essencial+porta+janela). A barra de progresso pedia o que a conferência marca só como Atenção. | Progresso usa o mesmo filtro do checklist. |

## Testes shipped

- `test/adversarial-audit-regressions.test.js` — N21 (função shipped + CSV/JSON)
- `test/documentation-photo-alignment.test.js` — Escopo duas faixas, Falta/Atenção, contagens
- Revalidação dos invariantes a/d/e/f nos testes já existentes (`math-convergence-audit`, `d2-unified-guide`, `survey-projects`, `export-dxf-plan`, `mongo-documents`)
- `test/a11y-mobile-field.test.js` espera a ilustração ter altura ≥100 px (flake de imagem ainda a 0 px)

## Residuais (inalterados)

- Envelope Pro (`resolveMm`) usa as-built (média) na altura livre da zona.
- `formatLinear` em mm (0 casas) pode mostrar seguro arredondado na tabela HTML; JSON/CSV levam o número armazenado.
- Enum Mongo inbound ainda lista `'wizard'`; PUT hidrata para `list`.
- API `addSurveyProject(..., kind:'room')` aceita extra; a UI não oferece.
- **NT-MEDIA:** croqui `sess_1789684565338_jfga7qq` / `clar_fed614e2-07e4-47c9-a81c-78b301c5b916` `missing_media` sem bytes originais. **Proibido** inventar raster.

## Fora de escopo (inalterado)

D3, A11Y humana, CRDT, Funnel, IFC, mm só por visão, contas na nuvem, S3, GridFS, Mongoose, Decimal128, Pavimento.
