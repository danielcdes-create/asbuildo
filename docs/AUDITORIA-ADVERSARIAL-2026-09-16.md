# Auditoria adversarial — Asbuildo — 16/09/2026

**Estado das correções (17/09/2026):** os 12 achados foram tratados no working tree. Contratos vigentes: [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md). Regressões: `test/adversarial-audit-regressions.test.js` e `test/adversarial-audit-browser.test.js`. Este relatório permanece como evidência do estado observado; não substitui os contratos nem a suíte.

**Revalidação de coverage (17/09/2026):** `npm run coverage` aprovado. 1650/1650 testes, 0 falhas; `js/domain` lines 93,2% (34147/36637), branches 79,85% (8023/10047), functions 97,4% (1650/1694); 87 módulos, 188 arquivos de teste, 587,8 s. Log: `artifacts/coverage-full.log`. O `NaN` da auditoria original era timeout de 300 s (A10), não cobertura abaixo da meta.

Auditoria do estado local em 16/09/2026, com execução concluída em UTC em 17/09. Base Git: `fe687b9a911ccc04110d91306a1e982f2339b348`, **mais todas as alterações locais existentes**. Esse hash sozinho não reproduz o código auditado. Não foram corrigidos arquivos de produção, feito commit ou publicado o aplicativo.

**Resultado: 12 achados consolidados — 4 P1, 7 P2 e 1 P3.** Há riscos de publicar cotas incorretas, exportar fotografia contra a opção de privacidade e perder alterações entre abas. Não recomendo tratar o estado atual como validado para entrega de medidas sem corrigir os P1.

A suíte existente passou em **1.638/1.638 testes**, sem falhas, cancelamentos ou ignorados. Os cenários adversariais adicionais reproduziram defeitos apesar desse resultado. “Passou no teste existente” e “não há defeitos” são afirmações diferentes.

## Método e evidências

Leitura prévia de README, índice, manual, guia de campo, contrato Obra → Cômodo → Projeto, fluxo profissional, modelo Mongo e auditorias/dívidas anteriores. Inspeção dos caminhos de entrada, persistência, merge, exportação, projetos e componentes de interface. Execução da suíte completa e dos verificadores. Experimentos adicionais em domínio/controladores e Chromium isolado, com imagens sintéticas e viewport de 390 × 844. Os testes existentes também cobrem outras dimensões, inclusive 360 px e desktop.

Os scripts adicionais **registram e, em alguns casos, afirmam o comportamento defeituoso observado**. São instrumentos de reprodução, não testes verdes que certificam a ausência desses bugs. Não foram integrados à suíte normal nem alteraram a implementação.

Evidências em [artifacts/adversarial-audit](../artifacts/adversarial-audit/):

- [Resultados de domínio](../artifacts/adversarial-audit/domain-results.json) e [reprodução](../artifacts/adversarial-audit/domain-probes.mjs).
- [Arredondamento e perda de foto](../artifacts/adversarial-audit/more-results.json) e [reprodução](../artifacts/adversarial-audit/more-probes.mjs).
- [Navegador: conflitos, rascunhos, abas e idiomas](../artifacts/adversarial-audit/browser-results.json) e [reprodução](../artifacts/adversarial-audit/browser-probes.mjs).
- [Navegador: teclado e falha de gravação](../artifacts/adversarial-audit/extra-browser-results.json) e [reprodução](../artifacts/adversarial-audit/extra-browser-probes.mjs).
- [Contrato do controlador sob quota](../artifacts/adversarial-audit/storage-failure-result.json) e [reprodução](../artifacts/adversarial-audit/storage-failure-probe.mjs).
- [Contexto do CSV](../artifacts/adversarial-audit/csv-context-result.json) e [reprodução](../artifacts/adversarial-audit/csv-context-probe.mjs).

## Achados

### A01 — P1 — Valor “seguro” pode exceder o menor vão realmente medido

**Código:** `js/domain/sessionMeasures.js:587–591`, também `acceptSpreadMeasure` em `:671`; reparação semelhante em `js/domain/audit.js:373–403`.

**Reprodução:** precisão de 5 ou 10 mm; três leituras de 1.008 mm para `wall_1_length`.

**Obtido:** `minMm=1008`, `safeMm=1010`, `asBuiltMm=1010`. Com precisão de 1 mm, o seguro fica em 1008. O arredondamento ao múltiplo mais próximo aumenta o mínimo. Limitar `safeMm <= asBuiltMm` não garante `safeMm <= minMm`.

**Impacto:** o campo descrito como mínimo seguro para o móvel deixa de ser conservador. Exportação e consumidores de `safeMm` recebem uma disponibilidade maior que a observada. A diferença pode chegar a vários milímetros na precisão de 10 mm.

**Correção recomendada:** preservar o mínimo real como seguro, ou quantizá-lo conservadoramente para baixo, segundo um contrato explícito. Aplicar a mesma regra à gravação, aceite de spread, hidratação, auditoria e exportação. Testar os dois lados de cada fronteira de arredondamento.

### A02 — P1 — Conflito numérico não aparece na revisão e sai como “OK” nos relatórios

**Código:** `js/domain/export.js:94–103,567–635`; `js/app/shell/reviewUi.js:216–224`; resolução em `js/ui/measurementPhotoEditor.js:767–779`.

**Reprodução:** reconciliar duas séries válidas de 3.000 e 3.100 mm para a mesma parede, produzindo um registro em `measureConflicts`. Abrir efetivamente a revisão e exportar CSV, JSON CAD/BIM e relatório humano.

**Obtido:** CSV contém `wall_1_length,Parede 1,ok,,3000,...`; o JSON não leva o conflito; o relatório humano não o indica. A revisão não mostra aviso ou botão de resolução desse conflito. O único chamador encontrado de `resolveMeasureConflict` é o editor de fotos de medição: quem só coletou números não tem uma resolução direta no fluxo principal.

**Impacto:** uma escolha interna entre versões pode ser entregue como medida validada. O editor fotográfico recusa algumas vinculações conflitantes, mas o exportador tabular não aplica o mesmo contrato.

**Correção recomendada:** propagar estado de conflito para completude, revisão e todos os formatos; disponibilizar resolução sem exigir foto; não publicar uma variante como cota aprovada. Relatório parcial, se permitido, deve identificar o conflito e evitar que o número pareça liberado.

**Inconvergência adicional:** o merge de import/sync preserva variantes, enquanto `mergeSessionBodies` usado na biblioteca/abas escolhe a entrada e não cria variantes. A estratégia de vencedor por data está documentada historicamente para abas; ela não oferece a mesma garantia dos caminhos novos. O experimento produziu zero variantes no merge entre abas, contra uma variante de conflito no caminho de reconciliação.

### A03 — P1 — Exportar “sem fotos” ainda inclui fotos guardadas em conflitos

**Código:** `js/domain/sessionFile.js:91–141`; variantes em `js/domain/measureConflicts.js:91–93`.

**Reprodução:** criar conflito de medida em que uma das versões possui anexo raster legado e chamar `buildSessionFile(session)` sem optar por fotos.

**Obtido:** o data URL completo permanece em `session.measureConflicts.<id>.variants[].attachments[].dataUrl`. A função limpa `measures`, `widePhotos` e `clarifiedPhotos`, mas espalha o restante do documento sem sanitizar esse caminho.

**Impacto:** o arquivo prometido como sem mídia pode revelar uma foto do local. O fato de novas capturas usarem IndexedDB não elimina anexos legados válidos ou importados.

**Correção recomendada:** usar uma política de serialização sem mídia que cubra todos os locais permitidos do schema, incluindo variantes e históricos incorporados. Testar sessão e backup por busca estrutural de payloads raster, preservando referências quando apropriado.

### A04 — P1 — Uma aba desatualizada apaga alterações de outra, incluindo fotos

**Código:** `js/app/controllers/libraryController.js:135–137`; `js/domain/sessionMerge.js:463,499–503`; gravação em `js/domain/sessionLibrary.js:532`.

**Reprodução 1, navegador:** abrir o mesmo cômodo em A e B. Renomear em A para “Nome novo na aba A”; aguardar persistência. B continua mostrando “Auditoria”. Editar apenas as notas em B. O nome salvo volta a “Auditoria”.

**Reprodução 2, armazenamento de teste:** começar com `photo1`; A salva `photo1+photo2`; B salva sua cópia anterior com apenas `photo1` e outra alteração. Antes do segundo save há duas fotos; depois há somente `photo1`, sem ordem de exclusão.

**Causa:** `onStorageSync` descarta a sessão reconciliada quando não há merge de medidas, mesmo que outros campos tenham mudado. Ao salvar, escalares e lista de fotos seguem o escritor; a presença de bytes em ambas as cópias impede o fallback de preservação.

**Impacto:** perda de metadados e do vínculo de evidência. O experimento prova remoção da lista da sessão; não afirma destruição física do blob no IndexedDB/Atlas.

**Correção recomendada:** detectar mudanças do documento inteiro, respeitar rascunhos por campo e usar merge de fotos por ID com tombstones explícitos também no save local. Testar duas abas reais e uma aba suspensa que retoma com cópia antiga.

### A05 — P2 — “Confirmar e avançar” progride quando a gravação falha

**Código:** `js/app/controllers/guideMeasuresController.js:193–201`; `js/app/shell/guideHandlers.js`, `onFieldConfirmDom`.

**Reprodução:** medida persistida em 3000; editar o trio para 4200; simular `QuotaExceededError` em todas as escritas Asbuildo; tocar Confirmar e avançar.

**Obtido:** avança para `wall_2_length`; 4200 existe somente na memória. Após recarregar, reaparece 3000. O controlador retorna `ok:true` apesar de `persist()` retornar `ok:false`.

**Ressalva:** o estado global registra `lastStorageError`; portanto não é correto afirmar que inexiste qualquer aviso. O defeito é a ação tratar validação do trio como sucesso de persistência e abandonar o formulário.

**Correção recomendada:** separar “trio válido” de “gravado”; impedir avanço em falha e manter edição recuperável com tentar novamente/exportar. Aplicar também a N/A e aceite de spread, que ignoram o retorno da persistência.

### A06 — P2 — Notas de projeto desaparecem ao recarregar com o campo ainda em foco

**Código:** `js/app/shell/surveyProjectUi.js:119–130`.

**Reprodução:** criar projeto, escrever em “Limites, referências e decisões do projeto” e recarregar antes de sair do campo.

**Obtido:** a nota volta vazia. Os campos do projeto dependem de `change`; o rascunho central do Escopo não inclui esse textarea.

**Impacto:** perda de decisões e referências digitadas; particularmente relevante para cortinas e instalações futuras, cuja documentação instrui registrar essas decisões nas notas.

**Correção recomendada:** integrar os campos ao mecanismo de rascunho, atualizar em `input` e descarregar no ciclo de saída. Testar recarga, troca de projeto e fechamento de página antes do blur.

### A07 — P2 — Conferência de medidas compartilhadas fica obsoleta ou impossível de concluir

**Código:** `js/domain/surveyProjects.js:55,176–184,202–204`.

**Reprodução 1:** confirmar medidas compartilhadas; mudar somente a face da medida de `int` para `ext`, mantendo as leituras. A lista de avisos permanece vazia.

**Reprodução 2:** construir 500 medidas compartilhadas e confirmar. A assinatura possui 22.391 caracteres, mas `reviewedShared` é truncada para 20.000. A pendência continua imediatamente após confirmar.

**Causa:** a assinatura considera apenas ID, trio, as-built e status; não inclui face e outros atributos que mudam o significado físico. Além disso, uma representação de tamanho variável é truncada e comparada com a versão integral.

**Correção recomendada:** assinatura canônica de tamanho fixo que cubra o conteúdo relevante, inclusive face/referencial e conflitos. Testar alteração sem mudança numérica e sessões extensas. O caso de 500 medidas é sintético; o caminho Profissional não impõe o mesmo teto pequeno do catálogo tradicional.

### A08 — P2 — Pendência com papel de botão não responde ao teclado

**Código:** `js/app/shell/reviewUi.js:141–143`.

**Reprodução:** na revisão, focar “Origem e datum de nível registrados” em Obrigatório para planejar e pressionar Enter; depois ativar com clique.

**Obtido:** Enter mantém `stage=review`; clique abre `guided_measure`. O elemento tem `role=button` e `tabindex=0`, mas recebe somente listener de clique. A lista de pendências próxima implementa Enter/Espaço, tornando o comportamento inconsistente.

**Correção recomendada:** usar botão nativo ou compartilhar o comportamento de teclado já existente. Verificar Enter e Espaço em todos os deep-links da revisão.

### A09 — P2 — CSV omite o contexto humano de obra, cômodo e projeto

**Código:** `js/domain/export.js:567–635`.

**Reprodução:** exportar o projeto “Cortina Auditada”, do cômodo “Suite Auditada”, na “Obra Auditada”.

**Obtido:** nenhum dos três nomes consta no CSV. Há `session_id` e IDs internos `target_...`, mas não nome/objetivo do projeto nem identificação legível do local. O contrato de hierarquia exige contexto e nome/ID do projeto nos exports; outros formatos já o incluem.

**Impacto:** planilhas entregues fora do app dependem de contexto externo para identificar a coleta, aumentando ambiguidade quando há vários projetos no mesmo cômodo.

**Correção recomendada:** acrescentar metadados explícitos e estáveis de obra, local, projeto e objetivo, sem comprometer a importação tabular.

### A10 — P2 — Verificadores de qualidade não acompanham o comportamento e o tamanho atuais

**Código:** `scripts/final-review.mjs:103,220–228`.

**Obtido:** `npm run review` termina com `FAIL=2`, `OK=61`:

- Procura o símbolo textual `isNewLaserMeasure` no conjunto de código, embora o caminho atual de aquisição use outra organização. Isso não prova defeito de debounce da trena; os testes específicos passaram.
- Exige compressão pura de uma imagem sintética sem decoder. O contrato corrigido de fotos recusa compressão que não consegue decodificar, em vez de inventar imagem substituta. Além de falhar, imprime “OK: photo pure shrink” logo depois de “FAIL” para o mesmo caso.

**Impacto:** o gate não serve como evidência confiável de conformidade e incentiva restaurar um comportamento de compressão indesejado para ficar verde.

**Correção recomendada:** checar semântica de deduplicação e recusa de compressão sem decoder, em vez de nome de função e redução fictícia de bytes. Emitir um resultado inequívoco por caso.

**Cobertura:** a reexecução autorizada na auditoria terminou sem resumo e com `FAIL (below-threshold:lines=NaN branches=NaN functions=NaN)`. `scripts/coverage-gate.mjs` limitava o processo a 300 segundos e não distinguia timeout de percentual baixo. A suíte normal levou 656,8 segundos nesta máquina; o log de cobertura parava no meio dos testes. `NaN` não demonstrava cobertura abaixo da meta.

**Correção (17/09/2026):** orçamento padrão 30 min, concorrência 4, razões `coverage-timeout` / `c8-exit` / `missing-coverage-summary`. Reexecução completa aprovada: 1650/1650, lines 93,2% / branches 79,85% / functions 97,4%. Log em `artifacts/coverage-full.log`.

**Higiene adicional, sem somar novo achado:** `format:check` aponta dez arquivos. A lista completa está em `format.log`; não foi feito reformat em massa sobre alterações preexistentes.

### A11 — P2 — Documentação vigente contém contratos operacionais contraditórios

**Fontes:** `docs/MODELO-DADOS-MONGODB.md:111–113,138+`; `docs/DOCUMENTACAO.md:167,387` e seções de persistência/arquitetura; comparar com `docs/HIERARQUIA-PROJETOS.md` e implementação.

**Exemplos confirmados:**

- O modelo Mongo diz que não há registro central de exclusão nem versão condicional; depois descreve `sessionTombstones` e `expectedServerRevision`.
- O manual diz que a sessão atual é schema 7, enquanto hierarquia e implementação usam 9.
- Trechos antigos de IA/sync dizem que o proxy continua apenas loopback fora do modo LAN; o guia atual descreve acesso pelo token em Tailscale.
- O manual descreve o autosave parcial como apenas não executado, mas o código atual bloqueia navegação quando há trio incompleto.

**Impacto:** quem lê antes de operar, migrar ou diagnosticar recebe orientações incompatíveis. Auditorias datadas podem preservar história, mas o corpo normativo dos manuais precisa identificar claramente regras substituídas.

**Correção recomendada:** consolidar uma matriz atual de schema, autenticação, armazenamento, conflitos e navegação; mover versões antigas para histórico explicitamente rotulado. Não atualizar apenas a data do documento.

### A12 — P3 — Novo painel de projetos ignora o idioma selecionado

**Código:** `js/app/shell/surveyProjectUi.js:53–96`; rótulos de `PROJECT_KINDS` e `CEILING_KINDS` em `js/domain/surveyProjects.js`.

**Reprodução:** definir `settings.locale=en-US` e renderizar Escopo.

**Obtido:** “Projeto · o que vou levantar”, “Projeto deste local”, “Limites, referências e decisões do projeto” e opções permanecem em português. Há strings diretamente no template, sem catálogo de tradução.

**Correção recomendada:** internacionalizar as novas superfícies e avisos; testar o painel inteiro, não só os rótulos antigos usados pela suíte de i18n.

## Matriz de cobertura

| Área/telas | Exercício realizado | Resultado/limite |
|---|---|---|
| Home, biblioteca, obras e cômodos | Suíte de biblioteca/importação/recuperação; duas abas reais; rename e reload | A04; demais cenários existentes passaram |
| Escopo, perfis, quantidades e três modos | Fluxos existentes; entrada em Guiado/Lista/Pro a 390 px | Sem overflow global nesses três cenários; A06/A12 |
| Projetos de nicho, parede, pia, cortina e persiana | Suíte de hierarquia/domínio, browser de projeto; assinatura compartilhada; CSV | A06/A07/A09; não houve ensaio físico de instalação |
| Guiado e Lista livre | Suíte de navegação, autosave, N/A, notas, fotos, acessibilidade; quota simulada | A01/A05; não houve erro JS no roteiro exploratório principal |
| Profissional | Jornada de paredes/ângulos, ambiente aberto, vãos, rebaixo, rodapé, elevações e edição | Testes existentes passaram; não é certificação geométrica de todo ambiente possível |
| Pia e elementos espaciais | Testes de alinhamento, coordenadas, integração, componentes, desenho/export | Passaram nos cenários existentes |
| Revisão e pendências | Abertura real, inspeção, conflito sintético e teclado | A02/A08 |
| Fotos, galerias, lightbox e organização | Suíte de ordenação, substituição, exclusão, HEIC, cobertura e editor | A03/A04; mídias de teste, sem fotos privadas enviadas |
| Editor, cotas, calibração e export PNG | Testes de homografia, reset, overlay, undo/redo, conflitos, 12 MP | Passaram nos cenários existentes; conflito numérico não converge com relatório (A02) |
| Relatórios, CSV, CAD/BIM, DXF, lista de corte e pacote | Suíte de export; probes de conflito, valor seguro e identidade | A01/A02/A09 |
| Arquivo de sessão, backup e recuperação | Suíte de roundtrip, snapshots e recovery; probe de mídia em variante | A03 |
| Ajustes, ajuda, privacidade e idiomas | Testes de diálogos, ajuda, consentimento, limpeza, unidades e i18n | A01/A12; limitações descritas abaixo |
| Voz e D9 Pro | Testes de gating, adaptador, protocolo, captura tardia e disparo remoto simulado | Sem novo ensaio físico de trena, microfone ou latência real |
| IA de escopo e croquis | Suíte de schema, consentimento, falhas, contexto e respostas simuladas | Sem chamada paga/real ao provedor nesta auditoria |
| Sync, Mongo e fallback em disco | Testes de contratos, stores, versões, chunking, tombstones e segurança | Dados sintéticos/mocks; sem auditoria do banco de produção |
| PWA, offline e atualização | Testes de abertura offline, manifest/precache e atualização | Suíte completa e `pwa:check` passaram; sem reinstalar WebAPK real |
| Segurança HTTP/XSS/importação | Testes locais de origem, sessão, headers, arquivos, tamanho, conteúdo e sanitização | A03; não equivale a pentest de Tailscale/infraestrutura pública |
| Engenharia e documentação | Lint, tipos, audit, review, probe, coverage, format e leitura cruzada | A10/A11 e quadro abaixo |

## Verificadores

| Comando | Resultado |
|---|---|
| `npm run pwa:check` | Passou; manifesto `d3151ebc92243887`, 201 assets |
| `npm test` | 1.638 passaram; 0 falhas/ignorados/cancelados; 656,8 segundos |
| `npm run lint` | Passou |
| `npm run typecheck` | Passou |
| `npm run audit` | Passou com 28 avisos e 2 informações; zero FAIL. É auditoria de consistência do aplicativo, não scan de vulnerabilidades npm |
| `npm run probe` | 56/56 |
| `npm run review` | Falhou: 2 checagens (A10) |
| `npm run format:check` | Falhou: 10 arquivos |
| `npm run coverage` | **Na auditoria:** não aprovado (`NaN`/timeout). **Revalidação 17/09:** aprovado — 1650/1650, lines 93,2% / branches 79,85% / functions 97,4%; ver A10 e `artifacts/coverage-full.log` |
| `npm audit --json` | Não executado: bloqueado pela revisão automática de permissões antes da consulta externa |

A primeira tentativa da suíte normal também encontrou `spawn EPERM` e foi interrompida. O resultado de 1.638/1.638 refere-se à reexecução autorizada em `tests-enabled.log`. Erros de sandbox não foram classificados como defeitos do aplicativo.

## Limites e próximos passos

Esta é uma auditoria local ampla, com aprofundamento em invariantes e falhas, e não uma prova de ausência de bugs em todas as combinações. Não foram acessados dados de produção, aplicados validadores Mongo, reiniciado servidor operacional ou enviados arquivos pessoais. Leituras assistivas reais, aparelho físico, BLE real, Atlas real, provedor IA real e condições prolongadas de campo permanecem fora da validação desta execução.

A consulta de vulnerabilidades de dependências está bloqueada: a revisão automática considerou que `npm audit` enviaria manifesto/árvore e possivelmente nomes de pacotes ao registro externo sem autorização específica. Não houve tentativa de contornar. Para executá-la, é necessária autorização para enviar esses metadados ao registro npm; código-fonte, fotos e credenciais não são o payload pretendido dessa consulta.

Ordem recomendada de correção: A01–A04; depois gravação/rascunhos e conferência (A05–A07); em seguida teclado/export/qualidade/documentação (A08–A12). Cada correção deve converter a reprodução correspondente em regressão que afirme o comportamento desejado. Preservar os logs atuais como evidência do estado anterior.

