# Auditoria e correções — Asbuildo — 16/09/2026

Foram aplicadas correções de unidades, validação, concorrência, fotos, IA e editor. O repositório já continha uma rodada extensa de alterações e arquivos novos; esse trabalho foi preservado. Este relatório descreve as intervenções desta sessão e não certifica todas as alterações anteriores. Não houve commit, publicação nem reinicialização do servidor de produção.

## Sistema real e fontes de verdade

- `js/app.js` monta contexto, store e shell. Os controladores de biblioteca, coleta e fotos passam pela persistência local. A biblioteca de cômodos usa localStorage; os binários das fotos de medição e das fotos amplas/croquis legados, bases aceitas de sincronização e diários de recuperação usam IndexedDB. IndexedDB guarda mídia e estado de transferência, sem substituir as medidas do documento.
- O documento `Session` reúne identidade do cômodo, perfil, modo (`wizard`, `list`, `pro`), medidas, percurso, elementos hospedados em paredes, documento de levantamento, fotos e overlays. A associação à obra é preservada na biblioteca e no resumo remoto. Paredes profissionais têm IDs estáveis; P1…Pn são rótulos de apresentação. O guia tradicional usa IDs de catálogo como `wall_1_length`.
- `scripts/dev-server.mjs` serve a PWA e os endpoints de sync e IA. `mongo-store.mjs` realiza gravações transacionais; `sync-store.mjs` oferece o fallback em disco. O Atlas usa as collections definidas em `mongo-documents.mjs`, incluindo sessões, obras, mídia, snapshots, catálogo, tombstones, namespaces de transferência e jobs de croqui.
- A fotografia de medição tem `assetId`, SHA-256, dimensões, MIME e tamanho. O croqui é um asset filho com identidade/hash da origem. `photoOverlays[imageId]` armazena vetores sem JPEG; `photoDimensions` continua contendo as cotas ligadas às medidas existentes. `surveyPoints` contém observações fotográficas em coordenadas locais da parede, separadas dos pixels e pendentes de aceite.
- A IA recebe imagens mediante o fluxo de consentimento existente, gera croquis ou propõe escopo. A resposta de escopo passa por schema e pela revisão do usuário. Não há ferramenta autorizando o modelo a gravar medidas diretamente no Mongo.

## Geometria e invariantes

A referência normativa está em `SURVEY_GEOMETRY_RULES`, em `wallFrame.js`, usada nos prompts e na ajuda do editor. Observador pelo interior: X à direita desde o canto esquerdo; Y para cima desde o piso; Z da face da parede em direção ao observador. O Z local é rotacionado para o plano do ambiente: **não é o mesmo eixo global Z da planta**. O motor de planta ainda usa nomes internos históricos `{x,y}` para o plano horizontal; `height` transporta a altura nas novas funções de conversão.

`wallLocalToPlan` e `planToWallLocal` compartilham `wallFaceFrame` com o motor existente. Os testes fazem ida e volta em múltiplos ângulos, incluindo a terceira parede, com tolerância inferior a 1 mm. Comprimento inválido é recusado. Não houve troca global de nomes de eixos, o que alteraria as referências existentes.

A entrada de medidas publica mm inteiros, com arredondamento determinístico e limite de inteiro seguro. `800`, `80 cm` e `0,80 m` convergem. Agrupamentos decimais malformados são recusados. A hidratação converte cotas canônicas legadas para inteiros; strings numéricas simples legadas são normalizadas uma vez. Leituras brutas e estatísticas de consenso continuam sendo evidência; não são apresentadas como cotas fracionárias de corte. Espessura futura em branco permanece `null`.

Uma foto sem calibração oferece somente anotações qualitativas. Dois controles calibram apenas uma referência linear no rodapé, pressupondo foto frontal/retificada. Pontos fora dessa linha são recusados. Essa calibração linear não infere Y nem perspectiva. A nova opção de parede inteira exige quatro cantos ordenados e comprimento/altura já medidos, válidos e sem conflito. A homografia transforma o quadrilátero em um plano retangular de parede (X à direita, Y para cima, Z=0); controles cruzados, degenerados, pontos externos e dimensões ausentes são recusados. Mudanças das cotas de referência invalidam a calibração. A projeção inversa mantém o ponto ao reabrir e exportar. As observações resultantes têm `source: photo`, `accepted: false`; não entram em cálculos de corte. Ao arrastar um pino calibrado, o documento recebe o novo ponto em mm e o editor o reprojeta. Recorte, rotação, espelhamento ou mudança de parede invalidam a escala. O pixel correspondente à última posição é preservado antes dessa invalidação.

## Defeitos e correções

| ID | Severidade / tipo | Evidência e correção | Verificação |
|---|---|---|---|
| A01 | P0 · unidade | `units.js / parseUserLinear`: entradas fracionárias e agrupamentos ambíguos podiam alcançar a medida canônica. Parse estrito, inteiro seguro e arredondamento definido. | `mandate-regressions.test.js`; falhava antes da correção. |
| A02 | P0 · modelo | `hydrateSession` não garantia tipo/inteiro de todos os campos canônicos importados. `normalizeCanonicalMeasureFields` fecha essa fronteira. Espessura de piso em branco continua desconhecida. | `survey-photo-points.test.js`, `precision-contract.test.js`. |
| A03 | P1 · sync | `checkExpectedRevision` dispensava sessões sem fotos novas. Toda gravação agora exige revisão esperada, inclusive sessões antigas. Sem revisão: 409; divergência: conflito. | Regressão reproduzida antes; testes dos stores e integração Atlas. |
| A23 | P1 · sync | A API descartava `code` e `serverRevision` dos erros do store; o cliente não conseguia reconhecer o 409. Agora o contrato de erro chega intacto ao adaptador. Uma simples leitura remota também não avança a base aceita de um documento local antigo. | Regressão HTTP em `dev-server-security.test.js`, `network-read-revision.test.js` e teste real do controlador contra servidor. |
| A24 | P1 · foto/sync | Exclusões de mídia antiga passam a ter `mediaTombstones` persistidos. A união de fotos não confunde payload sem bytes com exclusão, e o servidor aplica tombstones também a uma cópia antiga reenviada. | Testes dos stores em disco/Mongo e `evidence-photo-merge.test.js`. |
| A04 | P1 · sync | `networkAdapter` passou a manter a base/revisão aceita para todos os cômodos, reconciliar uma resposta 409 e preservar conflitos numéricos. | Contratos de sync, reconciliação e medidas. |
| A05 | P0 · estado | `mergeImportedSession` podia escolher silenciosamente entre duas medidas preenchidas. Agora preserva ambas em `measureConflicts`; dado preenchido vence ausência de medida. | `survey-photo-points.test.js` e `sessionLibrary.test.js`. |
| A06 | P1 · foto/sync | Evidências amplas concorrentes podiam ser perdidas na seleção da lista vencedora. `mergeEvidencePhotos` une IDs/bytes, respeita remoções conhecidas e recusa união acima de cinco. | `evidence-photo-merge.test.js`. Views com overlays independentes são preservadas. |
| A07 | P1 · segurança/UX | Token curto podia chegar à rede como se fosse válido. `sessionSync` recusa comprimento inferior a 16 e não usa token legado inválido. | `evidence-photo-merge.test.js`; testes API de autenticação. |
| A08 | P1 · estado | O store em disco tratava erro de leitura/JSON inválido como ausência de arquivo. Agora só ENOENT permite criação; corrupção bloqueia sobrescrita. | Testes do store e inspeção do caminho de erro. |
| A09 | P1 · foto | O antigo anotador criava outro JPEG achatado. O fluxo agora salva `photoOverlays`, mantendo a base e as coordenadas normalizadas. | `photo-overlay.test.js` e testes de navegador. |
| A10 | P1 · foto | Compressão sem decoder podia devolver JPEG mínimo como sucesso, perdendo a fotografia. Agora falha explicitamente, sem imagem substituta. Fotos já sanitizadas não são recomprimidas em cada sync. | Regressão de compressão; expectativas antigas que aceitavam o pixel foram corrigidas. |
| A11 | P1 · Mongo | Base64 de imagem de 16 MiB não cabe em BSON de 16 MiB. Fotos grandes usam `mediaChunks`, blocos binários de 4 MiB e metadados separados. Leitura verifica sequência, namespace, tamanho e SHA-256. | Teste BSON e transporte real de 16 MiB no Atlas temporário. |
| A12 | P1 · modelo | Assets filhos/original podiam ter referências incompatíveis. Schema exige original da espécie correta e croqui apontando para ID/hash reais do original. | Contratos de fotos e testes de transferência. |
| A13 | P1 · foto/estado | Regenerar croquis amplos podia remover versões anotadas; índice de origem podia mudar de significado ao reordenar. `sourceImageId` estável, IDs novos e preservação de versões com overlay. Remover original mantém a identidade histórica da origem. | `photo-overlay.test.js`; teste de união e revisão de migração. |
| A14 | P1 · foto/estado | Edits concorrentes em vetores precisam sobreviver. Merge por annotationId, vetores de versão, conflitos explícitos e resolução na interface. Undo emite novas versões; dados antigos não ressuscitam exclusões. | Testes de merge/undo e reabertura. |
| A15 | P0 · coordenada | Pino calibrado não pode ser somente um pixel. `surveyPoints` guarda X/Y/Z inteiros; renderer e exportação usam projeção. Conflitos preservam variantes e bloqueiam exportação até resolução. | `survey-photo-points.test.js`; arraste/undo/reload em navegador. |
| A16 | P1 · IA | Parser aceitava texto/markdown e respostas parciais coercíveis. `SCOPE_ANALYSIS_SCHEMA` é enviado ao provedor e validado localmente: tipos, limites, enums e chaves extras são verificados. | Regressão reproduzida; `ai-scope.test.js`, `xaiClient.test.js`. |
| A17 | P1 · IA | A normalização podia transformar “parede ausente / contagem zero” em quatro paredes. Removida a fabricação de contagem; o núcleo manual continua habilitado independentemente da hipótese da IA. | Fixture específica em `ai-scope.test.js`. |
| A18 | P2 · prompt/ajuda | Prompts de análise e croqui recebem a mesma convenção, proibição de fabricar mm e tratamento de notas/imagens como dados, não instruções. Relatório humano explicita CCW/P1. | Contratos de prompt e auditoria profunda. |
| A19 | P2 · UX | Editor de campo: mão/pan/zoom, pino, seta, caixa, traço, cota/rótulo, texto, recorte, rotação, espelho, parede, undo/redo e exportação PNG. Comparação original/croqui, sobreposição e vista lado a lado; registro por quatro pares ou pelas calibrações válidas da mesma parede. | Testes móveis a 390 px e exportação em 12 MP. |
| A20 | P1 · estado/UX | Falha ao salvar mantém uma edição pendente recuperável, com tentar novamente/descartar; não mostra sucesso antes da persistência. | Falha simulada, retry, preservação do ponto e da foto no navegador. |
| A21 | P2 · foto | HEIC convertido no aparelho com decoder carregado sob demanda; WebP tem dimensões reconhecidas no servidor. Miniaturas usam carregamento preguiçoso. | HEIC sintético, testes de mídia e CSP. |
| A22 | P2/P3 · UX/higiene | Reordenação de fotos do Escopo por arraste/teclado; correções locais de tradução, alvos de toque, CSS e manifesto offline. Dependências atualizadas de forma compatível. | Lint, tipos, PWA e auditoria de dependências. |

## Persistência e migração

O documento passa de schema 7 para 8, com migração idempotente. Campos novos: `photoOverlays`, `surveyPoints`, `surveyPointConflicts`, `mediaTombstones`; vínculo estável `sourceImageId` nos croquis legados. Fotos históricas já achatadas não podem ter seus vetores recuperados: continuam sendo evidência raster, sem promessa de reconstrução.

O DDL foi atualizado em `ensure-mongo.mjs`: collection `mediaChunks`, índice único `(sessionId, assetId, seq)` e validações internas de cotas inteiras, pontos, modo, piso e overlays. Há uma proteção adicional para recusar documento de cômodo excessivamente grande antes da escrita. Inserção de blocos/metadados e exclusões participam das transações existentes. A base64 só é reconstruída na fronteira de transporte.

Foram executadas três integrações reais no Atlas, em bancos `asbuildo_it_*` temporários, eliminados ao final. A segunda e a terceira verificaram imagem de 16 MiB, retransmissão idempotente e remoção dos quatro blocos. Também passaram rollback, conflitos, tombstones, concorrência upload/exclusão e preservação de snapshot. **O DDL de produção não foi aplicado nesta sessão.** Servidor, PWA e DDL precisam ser atualizados juntos; clientes antigos sem revisão recebem erro de atualização, em vez de sobrescrever dados.

## Verificação e limites do resultado

A rodada completa inicial executou 1.593 testes: 1.533 passaram e 60 falharam. Depois das correções, outra rodada completa executou 1.598: 1.577 passaram e 21 falharam. Essa rodada atravessou edições posteriores; uma falha de import de símbolo foi transitória e confirmada corrigida na execução focada. Não classifiquei todas as falhas iniciais como preexistentes.

A execução focada de fotos/PWA passou em **13/13**, incluindo original/croqui com cotas independentes, editor móvel, HEIC, exportação 12 MP, ponto calibrado, desfazer/refazer, retry de armazenamento, abertura offline fria e atualização de cache. A validação final de testes sem navegador, lint e tipos está registrada no quadro de resultados ao final deste documento.

## Fechamento das pendências solicitadas

- **Interface e validação:** checklist acessível nos três modos, aberto inicialmente na Lista livre e recolhido nos demais. Tradução de descrição, opções e resumo acompanha o idioma. Ajuda e itens do Profissional seguem suas seções expansíveis. Os testes das jornadas foram adaptados aos controles reais atuais (incluindo a pia compartilhada entre vistas), mantendo as verificações de valores, desenho, foco, consentimento e aceite explícito. Expectativas incompatíveis entre testes sobre esconder/abrir o mesmo checklist foram unificadas; nenhum teste foi ignorado. A referência móvel aparece antes das leituras e do mapa de atalhos; a navegação inicia em scroll zero sem saltos posteriores. A abertura do editor usa o diálogo atual. A inicialização bloqueia interação até preparar os dados, evitando cliques perdidos durante migração.
- **Parede inteira:** homografia de quatro controles, com comprimento e altura conhecidos. Testes cobrem perspectiva, inversão, degeneração, limites e mudança da altura. Dois pontos continuam restritos à linha calibrada. As estimativas fotográficas nunca preenchem três leituras independentes de campo.
- **Ultra-wide e tons HDR:** correção radial manual com dois coeficientes, exposição, sombras e realces, além de predefinições e restauração. Ajustes persistem como metadados e são aplicados na prévia e no PNG exportado; o original não é regravado. Alterar a lente invalida a calibração geométrica anterior. O tratamento tonal trabalha sobre os pixels decodificados: não recupera realces já recortados nem constitui calibração automática por modelo de câmera ou processamento de gain map HDR.
- **Comparador/editor:** original, croqui, transparência e duas vistas lado a lado. O alinhamento geométrico é calculado automaticamente a partir das calibrações válidas da mesma parede, ou de quatro pares marcados no comparador. Não há reconhecimento automático de correspondências visuais sem esses controles. Recorte, rotação, espelho, vetores, desfazer/refazer, ajustes e predefinições formam o editor disponível.
- **Migração integral dos binários legados:** todas as chaves JSON Asbuildo são percorridas, incluindo cômodos inativos, snapshots e backups. Os binários são gravados e verificados por SHA-256 no IndexedDB antes de substituir data URLs por referências locais. Um diário registra a operação, e a comparação do valor anterior evita sobrescrever edição concorrente. Importação, upload, retorno da IA e restauração preparam os binários antes da gravação. Exportações portáteis recuperam os bytes. Falhas de quota preservam o original; referências ausentes/corrompidas bloqueiam uma abertura destrutiva e oferecem nova tentativa. A quota do navegador continua sendo finita.
- **Gestão das fotos:** capa, favorito e exclusão individual dos próximos envios; excluir o original do envio também filtra seus croquis, assets, anexos e variantes de conflito. Leituras numéricas e backup local são preservados. Essa preferência não apaga cópias já enviadas à nuvem. A substituição assistida mostra ambas as imagens, cria nova identidade e conserva a anterior e seus filhos. A cópia opcional de marcas é identificada para revisão, sem reutilizar calibração/pontos canônicos. O limite existente de cinco fotos amplas continua explícito. A exclusão de original oferece uma decisão única entre manter ou excluir seus croquis; tombstones impedem ressurreição por merge. Falha de gravação não fecha o diálogo como se tivesse concluído.

### Validação ainda dependente de campo

Não foi executado levantamento físico com laser/trena, iPhone real ou dois aparelhos alternando rede. A fixture HEIC é sintética e verifica decoder/CSP/pixels; não comprova orientação 6 ainda não aplicada em um iPhone real. A geração com uma conta real de IA não foi executada nesta rodada: contratos, consentimento e respostas simuladas foram testados. Nenhuma foto pessoal foi enviada.

A aprovação automatizada do código não substitui homologação em campo. Não houve publicação, aplicação do DDL de produção ou reinicialização do servidor existente.

## Roteiro de validação em campo

1. Abrir Escopo, importar JPEG e HEIC real; conferir orientação. Reordenar pelo controle ↔ e confirmar a mesma ordem em Medir. Abrir Anotar, associar P1 e salvar um rótulo. Recarregar.
2. Medir o comprimento real da parede. Calibrar os dois cantos do rodapé e verificar que pontos fora da linha são recusados. Depois medir a altura e calibrar os quatro cantos da parede; conferir um ponto conhecido em X/Y, desfazer/refazer e modificar a cota de altura para verificar invalidação. Nenhum dos dois modos deve fabricar leituras de campo.
3. Recortar/rotacionar e verificar que a escala é invalidada e o pino não salta. Exportar PNG e abrir em resolução integral. O JPEG original deve permanecer idêntico.
4. Gerar croqui após consentimento, comparar lado a lado com o original, alinhar por quatro pares ou calibrações e conferir sobreposição. Ajustar lente/tons e conferir o PNG exportado. Regenerar não deve apagar a versão anotada. Não interpretar pixels da IA como cotas.
5. Enviar com fotos, puxar/mesclar em outro aparelho e editar a mesma medida com números diferentes. As duas variantes devem aparecer para revisão. Uma sessão antiga sem revisão deve ser recusada. Simular rede interrompida e repetir envio.
6. Reabrir sem rede, conferir fotos, pins, cotas e badge de salvo. Testar quota cheia: erro explícito, sem JPEG de um pixel nem sucesso falso.

Comandos: `npm run lint`, `npm run typecheck`, `npm run pwa:check`, `node --test --test-concurrency=4 test/*.test.js`, `npm run mongo:test:integration`. A integração Atlas usa somente banco temporário. Logs desta sessão: `artifacts/audit-2026-09-16/`.

## Dependências e fontes

O decoder vendorizado é `heic-to@1.5.2`, distribuição CSP, sem modificação; licença LGPL incluída ao lado do arquivo. Fonte e reconstrução: [repositório heic-to](https://github.com/hoppergee/heic-to). O módulo é importado localmente sob demanda; a conversão não envia a imagem a terceiros. A CSP permite worker blob para esse decoder, sem adicionar `unsafe-eval`.

A saída estruturada da análise segue o recurso documentado pelo provedor: [xAI — Structured Outputs](https://docs.x.ai/developers/model-capabilities/text/structured-outputs). Validar a resposta localmente continua obrigatório.

## Checks da rodada anterior (histórico)

| Check | Resultado |
|---|---|
| Suíte sem navegador (última execução completa) | **1.477/1.477 passaram**, zero falhas; 49,9 s. |
| Regressões finais de sync/foto/geometria, incluindo remapeamento do pai ao deduplicar | **45/45 passaram**; execução posterior ao último ajuste de código. |
| Fotos e PWA no Chromium | **13/13 passaram**; 57,9 s. |
| Integração Atlas em banco temporário | Passou, incluindo 16 MiB, transações, retry, conflitos, tombstones e limpeza. |
| ESLint | Passou, zero avisos. |
| Verificação de tipos | Passou nas duas configurações. |
| Manifesto PWA | Passou; 191 assets, hash 025c21ca21fa134a. |
| Dependências | npm audit fix compatível executado; zero vulnerabilidades reportadas após a atualização. |
| Última suíte ampla com todas as jornadas | 1.577/1.598 passaram naquela execução; consultar a seção de limites. Não foi declarada aprovação global. |

Evidências visuais: [editor móvel com ponto calibrado](../artifacts/auditoria-pino-calibrado-mobile.png) e [editor vetorial](../artifacts/auditoria-editor-vetorial-mobile.png). Logs copiados para [artifacts/audit-2026-09-16](../artifacts/audit-2026-09-16/). Os arquivos de log são artefatos locais ignorados pelo Git; o relatório e os testes ficam no repositório.

O gerador temporário da fixture HEIC e suas dependências foram removidos. A fixture e sua descrição foram mantidas em test/fixtures. A fotografia de teste não é de um cliente.

## Validação após o fechamento das pendências

| Check | Resultado final |
|---|---|
| Suíte global completa | **1.617/1.617 passaram**; 319 suítes; zero falhas, cancelamentos, ignorados e pendências; 352,5 s. |
| Regressões focadas de coleta, elevação, foto e controles móveis | **30/30 passaram**; 67,2 s. |
| Homografia, gestão e exclusão de fotos | **8/8 passaram**, incluindo variantes de conflito e preservação das leituras. |
| Integração real Atlas | Passou em banco temporário, incluindo 16 MiB, transações, conflitos, retry, tombstones e limpeza. |
| ESLint | Passou, zero avisos. |
| Tipos | Passou nas duas configurações. |
| PWA | Manifesto conferido: **197 assets**, hash **c162a7b381c4f06f**. |

Log completo: [pendencias-global-final.log](../artifacts/audit-2026-09-16/pendencias-global-final.log). A rodada final foi executada após todas as mudanças de código; a alteração posterior é apenas este registro documental. Os resultados vermelhos citados nas seções históricas acima foram superados por esta execução, sem testes ignorados.

Os testes novos de homografia falharam antes da implementação; o teste de substituição reproduziu o fechamento indevido após falha de armazenamento; o teste de exclusão de envio reproduziu o vazamento de referências em conflitos. As correções foram verificadas após cada reprodução. A rodada focada final de coleta, elevação, foto e posição móvel passou em 30/30.

Evidências: [controles móveis](../ux-position-reference-mobile.png), [parede/comparador](../artifacts/parede-comparador-mobile.png). Implementação geométrica referenciada no [tutorial oficial de homografia do OpenCV](https://docs.opencv.org/4.0.0/d9/dab/tutorial_homography.html).
