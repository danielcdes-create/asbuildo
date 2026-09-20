# Implementação de fotos cotadas — estado e evidências

Implementação sobre a árvore local existente, preservando as alterações anteriores. Schema de sessão **7** e DDL MongoDB **3**. A migração não foi aplicada ao banco de produção nesta tarefa.

## Matriz de requisitos

| Requisito | Estado | Implementação e evidência |
| --- | --- | --- |
| REQ-PHOTO-01 | Implementado; jornada de campo pendente | Galeria compartilhada da coleta, contexto capturado antes do seletor de arquivo, original no IndexedDB, refs por etapa e recuperação de gravação interrompida. As cinco fotos iniciais mantêm seu fluxo. Smoke Chromium com captura, recarga e restauração; falta percorrer Guiado/Lista/Pro em aparelhos reais. |
| REQ-DIM-01 | Implementado; validação de toque em aparelho pendente | Catálogo elegível, agrupamento por elemento/parede, números derivados da medida validada, cotas independentes, endpoints/linha/offset/texto, zoom/pan/pinch, teclado, confirmar, reatribuir, duplicar, excluir, desfazer/refazer e exportação PNG/JPEG. Testes de geometria, recoleta sem mudar posição, tombstone e conflito; smoke do editor em viewport móvel. |
| REQ-IMG-01 | Implementado; xAI real ensaiado em 13/09/2026 | Uma chamada JSON a `/images/edits`, prompt fixo sem números, original imutável, job privado durável e idempotente, resultado incerto sem reenvio, retomada de intenção autorizada, normalização local, comparação e confirmação por base. Edição real concluída com `grok-imagine-image` na foto fornecida pelo usuário; raster normalizado e inspecionado. Modelo efetivo não informado na resposta. Ver `ENSAIO-D9-XAI-2026-09-13.md`; testes automatizados continuam usando provedor simulado. |
| REQ-BLE-01 | Disparo habilitado no perfil ensaiado | `triggerSingleMeasure` verificado para firmware 4.2, protocolo 3.3 e hardware 1.0. Receita DP10 verdadeiro → ACK → 8 s → falso; DP8 em mm confirmado. Dez aquisições físicas, alvo mudado e reconexão. Emissão e referência remota continuam `unverified`; evidências e limitações em `ENSAIO-D9-XAI-2026-09-13.md`. |
| REQ-BLE-02 | Integrado e testado | ACK/status não preenchem distância. Conclusão exige ACK antes do pulso DP10 falso → verdadeiro e DP9 novo, com unidade mm. Ordem diferente falha e exige reconexão; T-BLE-07 não é aceito por este perfil. Observação física da emissão permanece desconhecida; a interface acompanha as fases do ciclo remoto sem exibir o qualificador “estimada”. |
| REQ-BLE-03 | Software implementado; repetição física comprovada | Ensaio físico confirmou valores iguais em frames distintos e repetição após reconexão. Frames de sequências distintas com o mesmo valor são aceitos; retransmissão idêntica é deduplicada e recebe ACK. Ordenação de notificações e fila de escrita preservadas. Testes do adaptador e protocolo; retransmissão provocada no hardware ainda não ensaiada. |
| REQ-BLE-04 | Integrado ao botão e testado | Reserva fixa de sessão/medida/slot/draft/contexto/epoch antes do comando. Cancelamento por edição, navegação, referência, segundo plano ou desconexão; resposta tardia em quarentena. Campos remotos não recebem também pelo callback físico. |
| REQ-MEAS-01 | Implementado; referência conferida pelo usuário | Evidência allowlist por revisão e slot, repeat/spatial, tripla mantida como agregado, origem BLE vinculada aos inputs e invalidada por edição manual. No disparo pelo app, o usuário seleciona a referência conferida no visor, persistida como `userConfirmed`; não há leitura remota certificada da referência. Referência desconhecida continua desconhecida. Round-trip de aquisição e escolha integral de revisão conflitante testados. |
| REQ-DATA-01 | Implementado e testado nos caminhos automatizados | Schema 7, hidratação, normalizadores, refs legadas, IndexedDB, backup completo/sem mídia, importação com hashes, split/join Mongo e DDL 3. Smoke Chromium restaura bytes em outro namespace e reabre editor após reload. |
| REQ-DATA-02 | Implementado e testado | Vetores por entidade, variantes explícitas, tombstones permanentes, revisão otimista para fotos **e aquisição**, reconciliação de três vias e bloqueio de exportação da medida conflitante. Guard transacional por namespace impede corrida upload/exclusão antes da criação da sessão. MongoDB real validou rollback, conflito, tombstone e corrida; fallback validou recuperação de journal. |
| REQ-SEC-01 | Implementado; revisão automatizada | Endpoints sob autenticação/origem existentes; xAI/Tuya/Mongo ficam fora dos documentos novos. Allowlist elimina campos alheios da aquisição. Restore importa evidência, nunca reserva/comando executável. Hash, MIME, limites, IDs e schema futuro verificados. |
| REQ-DONE-01 | Evidências discriminadas | Receita física comprovada e botão integrado; 121 testes focados aprovados e smoke Chromium com DOM real/hardware simulado. O ensaio físico de dez ciclos usou Python/Bleak. Emissão e comportamento fora do perfil permanecem não certificados. |

## Verificação executada

- Regressão focada em domínio, aquisição, BLE, arquivos, biblioteca, sync, segurança e MongoDB: 282 testes aprovados, zero falhas; log `tmp/fotos-final-regression.log`.
- `npm run lint`, `npm run typecheck` e `npm run pwa:check`.
- Chromium real: captura e IndexedDB; adicionar/excluir/desfazer com novo ID; backup completo com restauração dos bytes em namespace novo; falha de persistência com recuperação por journal; recarga e reabertura. Artefato: `artifacts/fotos-cotadas-mobile.png`.
- MongoDB real: banco temporário `asbuildo_it_1789342215532_32a2d5a4`, removido ao terminar. Checks: schema, put/get, keepPhotoMeta, rollback, delete, measurement-assets, photo-roundtrip, optimistic-conflict, asset-rollback, tombstone, concurrent-upload-delete-before-session, snapshot-preserved e audit.
- A execução inicial de `npm test` no sandbox encontrou restrição de criação de processos Chromium e não concluiu. Não se afirma aprovação da suíte integral.

## Contratos operacionais

O banco IndexedDB `asbuildo_measurement_media_v1` está na versão 2: assets, intenções, journals e última base aceita de sync. Bytes novos não entram no `localStorage`. A identidade de escritor permanece local e estável. Captura legada usa IDs e versão inicial determinísticos; uma falha de gravação mantém o original recuperável pelo botão “Recuperar fotos pendentes”.

O DDL 3 contém oito coleções: as cinco anteriores, `sessionTombstones`, `measurementPhotoJobs` e `sessionMutationGuards`. A última contém somente a guarda de concorrência por namespace; não é fila de comandos nem fonte de medidas. Instalar o DDL e executar a auditoria antes de publicar esta versão. Clientes sem `expectedServerRevision` continuam aceitos somente quando nem a versão recebida nem a armazenada contêm fotos cotadas/aquisição nova. Caso contrário recebem `CLIENT_UPGRADE_REQUIRED`. Conflito de revisão produz pull/reconciliação e um retry; conflito numérico guarda duas séries completas e exige escolha no editor.

Assets são enviados separadamente e publicados junto com a revisão da sessão. O envelope registra disponibilidade `committed`/`pending`; a ausência de bytes não apaga referências. Original, derivados e tombstones continuam no backup editável. A exclusão de um croqui remove sua base/placements e conserva os identificadores removidos; os bytes históricos permanecem retidos por segurança. Não há GC automático de órfãos locais/staged nesta versão.

Jobs usam um processo de servidor, até duas execuções simultâneas e uma por foto. Raster bruto é arquivo privado, nunca base64 no documento Mongo; JSON de status não contém raster. Resultado expira para download após 24 horas, com coleta ao consultar o job; não há varredura periódica independente. Limites transitórios: 12 MiB e 16 MP; o cliente normaliza para a política persistível existente. `sending` após reinício vira `outcome_unknown`, sem cobrança repetida automática. A retomada de intenções verifica consentimento e existência do cômodo/foto de origem. Receitas BLE, reservas e sessões de autenticação não são restauradas de backup.

## Pendências de aceite em campo

1. Disparo no app habilitado somente para o perfil D9 4.2/3.3/1.0 ensaiado, com referência conferida pelo usuário e operação por toque. O botão foi testado no Chromium com hardware simulado. Estados iniciais de emissão, retransmissão provocada no hardware e leitura antes do ACK continuam limitações explícitas; não habilitam emissão independente nem generalização da receita.
2. Ensaio xAI real realizado em 13/09/2026: uma edição concluída. A conferência geométrica pelo usuário e o posicionamento de cotas na foto de campo continuam necessários.
3. Percorrer a matriz completa de jornadas Guiado/Lista/Pro e gestos em PC/celular reais, incluindo suspensão, WebAPK e dois aparelhos offline. O smoke automatizado não certifica esses comportamentos de campo.


### Correção posterior de conexão BLE

`Illegal invocation` reproduzido no Chromium e corrigido vinculando os temporizadores nativos ao contexto global. Regressão: 39 testes de adaptador/formulário e um teste Chromium com adaptador real, GATT simulado e timers nativos, incluindo handshake e aquisição de 8 s. Detalhes no [relatório do ensaio](ENSAIO-D9-XAI-2026-09-13.md#correção-de-conexão-no-navegador--illegal-invocation).

### Revisão do editor de cotas — 13/09/2026

Corrigido o fluxo após relato de foto aberta sem controles úteis. A medida e o botão **Adicionar cota** agora ficam visíveis. Sem leituras validadas, o editor explica a condição e oferece **Coletar/validar medida**; não apresenta uma instrução de arraste sem cota existente. A organização dos controles usa identificadores estáveis, corrigindo também o desaparecimento de botões em inglês.

As pontas A/B podem ser arrastadas ou definidas com **Marcar 2 pontos**. Há ferramentas explícitas para mover a cota, mover o texto, afastar a linha e ajustar a imagem. Alterar a posição exige nova confirmação. Seleção após exclusão, duplicação, movimentação por teclado, tamanho dos alvos de toque, carregamento de imagens e bloqueio durante gravações foram revistos. O diálogo permite rolagem em telas pequenas.

Adicionar cota e baixar a imagem usam o fundo atualmente visualizado. Uma cota sem posição no croqui oferece **Posicionar nesta imagem**, preservando a posição no original. Valores continuam vinculados às medidas validadas; não são calculados pela escala da fotografia.

O seletor de cotas usa o catálogo da sessão inteira: projetos focados (`target_*`), catálogo do cômodo, sequência Pro e panos de forro. Um nicho/parede/pia com as 3 leituras confirmadas aparece mesmo sem `wall_1_length`. Exportações no celular oferecem **Toque para guardar** depois do `await` da composição (gesto de download perdido). Excluir foto ou croqui pede confirmação.

Validação: três testes Chromium em `test/measurement-photo-editor-ui.test.js`, com controles reais, passaram: estado sem medidas em português/inglês; criação, toque, arraste, teclado, confirmação, duplicação, exclusão, desfazer/refazer e reabertura; posições independentes por fundo e exportação PNG do croqui. O teste anterior de captura/IndexedDB/backup/reabertura também passou. Evidências: `artifacts/editor-cotas-mobile-revisado.png` e `artifacts/editor-cotas-export-croqui.png`. A conferência visual foi feita no screenshot de celular. Gestos em dispositivos físicos permanecem sujeitos à validação em campo.

### Retorno da confirmação de posição — 13/09/2026

Após confirmar, o botão passa a **Posição confirmada**, fica desabilitado até nova edição e a mensagem **Posição confirmada e salva** aparece junto aos controles. **Concluir edição** fecha o editor e retorna à coleta. A confirmação continua sendo por cota; concluir não confirma automaticamente outras cotas. Mensagens de falha de gravação aparecem na mesma região e permitem nova tentativa. Confirmar fica indisponível durante a marcação incompleta de dois pontos.

Validação: cinco testes Chromium aprovados, incluindo erro de persistência simulado, tentativa posterior bem-sucedida, conclusão, reabertura com confirmação persistida e regressões anteriores. ESLint dos arquivos alterados e typecheck aprovados.

### Orientações complementares recolhidas — 14/09/2026

Referências de medida compartilhadas pelos modos de coleta, instruções da aquisição D9, explicações de múltiplas superfícies e dicas de cadastro de parede agora usam ajuda recolhida com frase clicável e ⓘ. Elementos HTML details/summary permitem abertura por toque ou teclado. O estado operacional da aquisição e erros permanecem visíveis; instruções de posicionamento/repetição ficam dentro de “Como medir com a trena”.

Verificação desta alteração: ESLint, typecheck e manifesto PWA aprovados. Regressão de guia/Profissional/aquisição: 53 de 54 testes aprovados. O teste “Refazer mantém fotos, notas, nome e cota de projeto” excedeu 30 s esperando o anexo de foto em `test/guide-flow-fluidity.test.js:548`, antes da ação Refazer; não se afirma aprovação integral dessa suíte.

### Consistência da visão profissional — 14/09/2026

Revisão a partir das três capturas do usuário: contagens/perímetro e pé-direito ficam em “Resumo do ambiente”; explicação da conferência fica recolhida; removida a ajuda duplicada sobre elementos compartilhados na parede. Seções expansíveis usam bordas, títulos e espaçamentos consistentes. Adições da parede aparecem em grade de duas colunas com alvos de pelo menos 44 px, sem pílulas tracejadas. A revisão de desenhos é ação secundária enquanto há próxima coleta. Barra inferior no celular usa duas colunas; “Abertura” conserva nome acessível “Adicionar porta, janela ou nicho”.

Teste Chromium específico verifica ajuda inicialmente recolhida, abertura por clique/teclado, ausência de overflow horizontal e altura dos botões. Capturas de conferência visual: `artifacts/pro-layout-wall-mobile.png` e `artifacts/pro-layout-handoff-mobile.png`. O acesso ao pé-direito no teste de percurso completo foi atualizado para abrir o resumo.

Verificação final: aprovados o teste de layout de celular e os dois fluxos Chromium de avanço e percurso completo (seis paredes, duas aberturas, pé-direito e revisão). ESLint, typecheck e PWA aprovados. Resumo e ajuda de conferência abertos são preservados durante atualizações da visão.

### Revisão integral do percurso — 14/09/2026

Abrangência estendida a todas as etapas do catálogo e aos tipos profissionais, incluindo os componentes da pia. Matriz, alterações e evidências na [revisão do percurso](REVISAO-PERCURSO-COLETA-2026-09-14.md). A varredura automatizada cobre 750 IDs de etapa distintos em 5.004 cenários de renderização; testes de interação separados validam os fluxos de coleta.

### Estado consolidado em 15/09/2026

O indicador de emissão por fase está descrito no [ensaio](ENSAIO-D9-XAI-2026-09-13.md#indicador-de-emissão-durante-aquisição--14092026). As correções posteriores de validação da medida antes da foto, respostas assíncronas e rolagem do editor estão na [revisão de navegação](REVISAO-NAVEGACAO-ESTADO-2026-09-14.md). Pendências em vermelho, escopo por modo, croqui da convenção e demais ajustes da interface estão no [registro da sessão](ATUALIZACOES-SESSAO-2026-09-13-A-15.md).

As falhas e limitações citadas nas rodadas datadas acima são registros daquela execução. A falha posterior de Refazer foi corrigida e revalidada na [auditoria de estados de 15/09](AUDITORIA-ESTADOS-TRANSICOES-2026-09-15.md). As contagens de rodadas diferentes não devem ser somadas como uma suíte única.
