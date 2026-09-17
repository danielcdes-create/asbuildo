# Atualizações da sessão - 13 a 15/09/2026

Este registro consolida os pedidos atendidos na sessão e aponta a documentação de cada mudança. Os relatórios datados conservam os resultados obtidos na época; contagens de testes de rodadas diferentes não devem ser somadas como cobertura única. Estado do produto conferido contra a implementação em 15/09/2026.

## Rastreabilidade dos pedidos

| Pedido / área | Comportamento implementado | Referência |
|---|---|---|
| Fotos cotadas e xAI | Original preservado, cotas vinculadas a medidas, posições independentes por imagem, geração e exportação | [Implementação e requisitos](IMPLEMENTACAO-FOTOS-COTADAS.md) e [nota técnica](NOTA-TECNICA-FOTOS-COTADAS-GROK-IMAGINE.md) |
| Ensaio da D9 Pro e geração real | Dez aquisições físicas; uma edição xAI da foto fornecida | [Ensaio e limitações](ENSAIO-D9-XAI-2026-09-13.md) |
| Habilitar disparo remoto | Receita habilitada somente no perfil ensaiado, com reserva de campo e referência confirmada pelo usuário | [Ensaio e integração](ENSAIO-D9-XAI-2026-09-13.md) |
| Pareamento e Illegal invocation | Identificação da D9 e temporizadores vinculados ao contexto nativo do navegador | [Correção BLE](ENSAIO-D9-XAI-2026-09-13.md#correção-de-conexão-no-navegador--illegal-invocation) |
| Editor sem controles / confirmar sem retorno | Controles de cota acessíveis; confirmação com mensagem, estado persistido e ação Concluir edição | [Editor e confirmação](IMPLEMENTACAO-FOTOS-COTADAS.md#revisão-do-editor-de-cotas--13092026) |
| Indicador de emissão | Interface acompanha as fases do ciclo; a natureza estimada fica na camada técnica, sem qualificador na tela | [Indicador de emissão](ENSAIO-D9-XAI-2026-09-13.md#indicador-de-emissão-durante-aquisição--14092026) |
| Textos excessivos e layout inconsistente | Ajuda recolhida, resumo de ambiente, hierarquia de ações, espaçamentos e alvos de toque comuns | [Percurso completo](REVISAO-PERCURSO-COLETA-2026-09-14.md) |
| Preparação antes de medir, cotas legíveis e cores consistentes | Preparação/requisitos antes da coleta; afastamento da cota; paleta por categoria em desenhos e relatórios | [Padrão de desenhos](PADRAO-CORES-DESENHOS.md) |
| Navegação com dados da parede/ambiente anterior | Contexto por sessão e etapa, fila coerente, retorno à parede anfitriã, descarte de respostas tardias | [Navegação e estado](REVISAO-NAVEGACAO-ESTADO-2026-09-14.md) |
| Foto pedia validar leituras já feitas | Trio completo salvo antes de câmera/galeria/editor; aviso de foto neutro e elegibilidade consultada no estado atual | [Leituras e fotos](REVISAO-NAVEGACAO-ESTADO-2026-09-14.md#correção-de-coerência-entre-leituras-e-fotos--15092026) |
| Revisão transversal de estados | Proteção de formulário antigo, Refazer, N/A, progresso, importação, backup, sync, IA e ajustes | [Auditoria de estados](AUDITORIA-ESTADOS-TRANSICOES-2026-09-15.md) |
| Pendências em vermelho em todo o fluxo | Fonte vermelha nos itens pendentes de coleta, lista, submedidas, pia e revisão; categorias dos desenhos preservadas | Seção abaixo e [padrão de desenhos](PADRAO-CORES-DESENHOS.md) |
| Menu inicial, croqui e escopo conforme o modo | Organização de escopo por modo; menu avançado apenas no Guiado; croqui de convenção nos três modos | Seção abaixo |
| Entrada das páginas e seções no topo | Topo nas transições; posição preservada nas atualizações; painéis internos também reiniciados | [Matriz de rolagem](REVISAO-NAVEGACAO-ESTADO-2026-09-14.md#abrangência-da-rolagem-nas-telas-secundárias--15092026) |

## Escopo e IA coerentes com o modo

O bloco inicial se chama **Organizar a coleta**. A seleção do roteiro aparece antes de **Sugestões pelas fotos (opcional)**, que começa recolhido.

| Modo | Rótulo da seleção inicial | Papel do roteiro e controles |
|---|---|---|
| Guiado | Roteiro inicial | Define o catálogo inicial. Ajustar módulos e quantidades fica disponível, recolhido. |
| Lista livre | Referência para sugestões (opcional) | Dá contexto às sugestões; os elementos são adicionados durante a coleta. O menu avançado de quantidades não aparece. |
| Profissional | Itens complementares (opcional) | Trata itens fora do percurso. Paredes e elementos hospedados são criados no percurso; o menu avançado não aparece. |

- Roteiros personalizados concentram salvar/aplicar perfis numa seção recolhida. Não há ação de salvar perfil competindo com a coleta principal.
- O croqui de convenção P1…N é renderizado nos três modos pelo mesmo gerador. É um exemplo da convenção; no Profissional, a planta real vem das paredes coletadas.
- **Revisar sugestões** só aparece quando há mudanças aplicáveis ao modo atual. A análise automática, quando escolhida, analisa fotos; não aplica o escopo sem revisão.
- No Profissional, a revisão e a aplicação excluem módulos e quantidades administrados pelo percurso. Não trocam silenciosamente o roteiro escolhido.
- A revisão da sugestão guarda ambiente, modo e escopo de origem. Se esse contexto mudar, é necessário revisar a proposta atual antes de aplicar; não se usa uma seleção antiga em outro contexto.
- Linguagem interna como “diff” e configuração de servidor foi retirada dos controles desse bloco.

Implementação: scopeControls, aiHandlers, index.html e i18n. Verificação em navegador: test/intake-scope-modes-browser.test.js, test/intake-convention-browser.test.js e test/ai-session-switch-leak.test.js. Essas verificações usam IA simulada, sem geração paga.

## Fonte das pendências

Pendência usa a cor de texto de alerta do tema (var(--danger)), incluindo medidas faltantes, parciais ou para recoleta. Aplica-se aos botões de submedidas de parede/elemento, Lista livre, navegação do guia, componentes da pia, contadores e listas de revisão. Itens concluídos conservam sua apresentação habitual. O estado continua escrito, não depende apenas da cor.

Isso é uma regra de estado da interface, distinta da paleta semântica dos desenhos: uma parede com pendência continua com a cor de parede. Verificação por cor calculada no navegador em test/pending-text-color-browser.test.js, cobrindo pendentes e concluídos.

## Documentos alinhados nesta conferência

Índice de documentação, manual do produto, fluxo profissional, guia de campo em Markdown e PDF, matriz de implementação de fotos e documentos de percurso/cores apontam para o comportamento atual. A nota técnica original e as auditorias históricas continuam identificadas como registros históricos; não são reescritas como se todas as mudanças já existissem naquelas datas.

A documentação distingue teste automatizado, simulação e ensaio físico. Atualizá-la não representa uma nova medição, chamada xAI, migração de produção ou publicação externa.

Conferência documental: destinos locais dos links verificados em 19 documentos, sem referência de arquivo ausente; PDF de quatro páginas regenerado, textos atuais conferidos e páginas inspecionadas visualmente. O gerador incorpora fonte Unicode e mantém títulos junto ao conteúdo. Manifesto PWA conferido; nenhuma alteração de comportamento do app nesta rodada documental.
