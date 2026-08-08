# Auditoria independente — Plano F1–F6 (2026-08-02)

**Escopo:** reverificação independente da entrega F1–F6 de [PLANO-EVOLUCAO-PLANEJAMENTO.md](./PLANO-EVOLUCAO-PLANEJAMENTO.md), implementada por outro agente e autodeclarada "GO" em [AUDITORIA-EXAUSTIVA-2026-08-01.md](./AUDITORIA-EXAUSTIVA-2026-08-01.md).
**Método:** não reutilizei nenhum resultado do relatório anterior — rodei todos os gates do zero, reli o código-fonte de cada fase linha a linha (matemática de `consensus.js`/`planningZones.js`/`cutList.js`, escaping XSS das views novas, migração de schema, wiring de reset de estado, integração do catálogo com `guide.js`/`aiScope.js`/`intExt.js`) e conferi as alegações da documentação contra o código real.
**Veredito:** ✅ **GO** — mas o autorrelato de 2026-08-01 tinha **3 falhas reais não detectadas** (1 já existente no código, 2 de gates nunca executados) e **2 divergências de documentação**. Todas corrigidas nesta sessão; gates 100% verdes ao final.

---

## 1. Divergências do autorrelato vs. verificação independente

| # | Achado | O que o autorrelato dizia | O que a reexecução mostrou | Causa raiz | Correção |
|---|--------|---------------------------|------------------------------|-----------|----------|
| 1 | `test/pwa-offline.test.js` — "instala uma segunda versão" | "754 pass, fail 0" | **Falhou** na 1ª corrida completa (`Execution context was destroyed` em `waitForController`); passou 100% (7/7) em reruns isolados | Corrida de condição real: `page.click('#pwa-update-apply')` dispara `location.reload()` assíncrono (via `controllerchange`); o `page.waitForLoadState('domcontentloaded')` seguinte podia resolver contra o **documento antigo** (já carregado) em vez de esperar a navegação real, deixando o `page.evaluate` seguinte correr durante o reload de verdade | Troquei para `Promise.all([page.waitForNavigation(...), page.click(...)])` — registra o listener de navegação **antes** do clique disparar o reload. 4 reruns consecutivos 100% verdes depois |
| 2 | `npm run pwa:check` | "manifesto OK (121 assets, hash regenerado)" | **Falhou** (`sw-precache.js desatualizado`) — confirmado que já falhava mesmo restaurando a versão do arquivo tal como estava no índice do git, antes de qualquer edição minha | `sw-precache.js` não foi regenerado após a última alteração de conteúdo em algum arquivo do grafo ESM (o SHA-256 do manifesto não bate) | `npm run pwa:build` (2×: uma vez após meu fix de formatação também invalidar o hash) |
| 3 | `npm run format:check` (rodado no CI real, `.github/workflows/ci.yml`, mas **ausente** do "Anexo C" do plano e do checklist do autorrelato) | não mencionado | **Falhou em 27 arquivos** — a maior parte das fases F1–F6 nunca passou pelo Prettier (`elementCatalog.js`, `planningZones.js`, `cutList.js`, `sessionScope`-relacionados, `planningZonesView.js`, `freeGuideView.js`, todos os testes novos, + alguns arquivos mais antigos) | O checklist "Anexo C" do próprio plano nunca incluiu `format:check`, então cada fase validou os gates que o plano lista, não os que o CI real roda | `npm run format` (Prettier `--write`) nos 27 arquivos; confirmado `format:check` limpo depois |

**Por que isso importa:** os 3 achados acima teriam feito o CI (`test-audit` job) falhar caso o estado atual fosse empurrado como está — apesar do relatório de 2026-08-01 dizer "GO para uso em campo" com gates verdes. Nenhum dos três é um bug de produto (não afeta o usuário final em campo); são falhas de **processo de entrega** (teste flaky, artefato de build não regenerado, formatação nunca checada).

## 2. Divergências de documentação (não sobreviveriam a uma leitura atenta)

| Arquivo | Dizia | Devia dizer | Correção |
|---------|-------|-------------|----------|
| `docs/DOCUMENTACAO.md` (linha da seção "Sessão/storage") | `sessionSchemaVersion` "hoje `2`" | `3` (F4 bumped 2→3) | Corrigido. Este item já era um "achado lateral" *explicitamente listado no próprio plano* (`PLANO-EVOLUCAO-PLANEJAMENTO.md` §7, item 1) como algo a corrigir "no primeiro commit de qualquer fase" — não foi feito em nenhuma das 6 fases |
| `docs/DOCUMENTACAO.md` (changelog #24) | "744 testes" | 754 testes (contagem real do `npm test`) | Corrigido |
| `docs/PLANO-MELHORIAS-FUTURAS.md` (item 4 + tabela) | Item 4 ("Perfis customizáveis pela UI") listado como aberto (`—`, sem risco) | **Absorvido por F3.c** (o próprio F3.c já implementa perfis customizados e o plano F1–F6 §7 item 2 mandava marcar isso) | Corrigido — item 4 agora tachado, com link para F3.c e resumo do que foi entregue, no mesmo padrão já usado para o item 1 (absorvido por F5) |

## 3. O que foi conferido e confirmado correto (sem achados)

Revisão direta de código, não apenas leitura do relatório anterior:

- **`js/domain/consensus.js`** — `safeMm = Math.min(roundMm(minMm), asBuiltMm)` garante `safe ≤ asBuilt` mesmo em casos de arredondamento de grade (ex.: 1000.04mm×3 → min cru 1000.04 > mean arredondado 1000.0 sem o `Math.min`). Confirmado matematicamente correto, não só testado.
- **`js/domain/planningZones.js`** — `controllingWidthMm = Math.min(...widthVals)` (não média); `plumbLossMm`/`floorShimMm` calculados corretamente a partir de `plumb.js`/`slope.js`; zero import de `app`/`ui` (módulo-folha confirmado por grep).
- **`js/domain/cutList.js`** — `ceilMaterial` nunca subestima (arredonda sempre para cima, rejeita ≤0); espessura/fita/folga negativas são rejeitadas com lista vazia + aviso `error`, não silenciosamente aceitas.
- **`js/domain/elementCatalog.js`** — snapshot byte-a-byte (`test/element-catalog-snapshot.test.js`) verificado passando; 13 tipos + `panel` (MEP) corretamente exportados; nenhum import de `profiles.js`/`guide.js`/`dimensions.js`/`intExt.js`/`aiScope.js` (módulo-folha, sem ciclo).
- **`js/domain/intExt.js`** — `faceAppliesToMeasure` cobre todas as dimensões de vão dos 8 tipos novos do F3 (niche/cabinet_run/beam/cornice/threshold/ac_unit/shaft/panel), consistente com `defaultFace` do catálogo.
- **`js/domain/session.js`** — `migrateSessionSchema` v2→v3 idempotente (reaplicar não altera o corpo); `hydrateSession` normaliza `planningZones` e roda auditoria de refs órfãs.
- **Reset de estado entre ambientes** — `resetPlanningZoneDraft()` corretamente wireado em `renderIntake()` (`domShell.js`), o ponto único já usado para os 3 vazamentos reais anteriores (anotador de fotos, sugestão de IA, `guideListSubview`). Sem regressão da classe de bug mais recorrente do projeto.
- **XSS/escaping** — `js/ui/planningZonesView.js` e `js/ui/freeGuideView.js` escapam consistentemente todo valor derivado de dado do usuário (`escapeHtml` em ids, labels, notas, opções de `<select>`); os únicos valores não escapados são de enums fixos no próprio código-fonte (`kindOptions`), não dado do usuário.
- **`measureIds.js`** — nenhum id novo do F3 colide com alias legado (confirmado por grep — os tipos novos nunca tiveram id legado para colidir).
- **`js/app/adapters/customProfilesAdapter.js`** — `isBuiltinProfileId(id) ? ensureCustomProfileId(id) : ensureCustomProfileId(id)` era um `if`/`else` com os dois ramos idênticos (`ensureCustomProfileId` já reprefixaria um id builtin internamente). Não era bug funcional, mas dead code confuso — simplificado para uma linha incondicional.
- **Sem novas chaves de i18n** (`js/domain/i18n.js`) introduzidas pelas fases F1–F6 além do reuso já documentado de `aria.guideModeToggle` — consistente com a decisão pt-BR-only do projeto.

## 4. Limpeza

- Removidos `scratch_repro.mjs` e `adversarial-notes.md` da raiz do projeto — scripts/notas de depuração do agente anterior, sem uso por código/teste/CI (confirmado por grep), não deveriam ir para o repositório.

## 5. Gates — execução independente completa (não reaproveitei nenhum log do relatório anterior)

Sequência executada do zero, nesta ordem, após todas as correções acima:

| Gate | Resultado |
|------|-----------|
| `npm run lint` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm run format:check` | exit 0 (após `npm run format`) |
| `npm test` | **754/754 pass**, fail 0 (após fix da corrida em `pwa-offline.test.js`) |
| `npm run coverage` | OK — domain 43 módulos, thresholds atendidos |
| `npm run audit` (mega-audit) | FAIL=0 WARN=0 INFO=2 |
| `npm run review` (final-review) | FAIL=0 WARN=0 OK=59 |
| `npm run probe` | 53/53 |
| `npm run pwa:check` | OK (após 2× `npm run pwa:build` — uma para o estado herdado, outra pós-formatação) |

## 6. Conclusão

O trabalho de implementação das 6 fases (F1–F6) em si está **correto e bem projetado** — a matemática do domínio, a arquitetura de camadas e o design do catálogo dirigido por dados resistiram a uma revisão adversarial linha a linha. As falhas reais encontradas nesta auditoria são todas de **processo de fechamento** (teste flaky não estabilizado, artefato de build não regenerado no estado final, gate de formatação nunca incluído no checklist do próprio plano) — não de lógica de produto. Todas foram corrigidas nesta sessão; o estado atual do repositório passa os 9 gates (incluindo os 2 que o autorrelato anterior não cobria) de forma limpa e reproduzível.

**Pendência que não é bug:** todo o trabalho (F1–F6 e o restante do diff acumulado de sessões anteriores) continua **não commitado** no git (working tree). Não commitei nada nesta auditoria — apenas corrigi o conteúdo. Commit é uma ação que o usuário deve solicitar explicitamente.
