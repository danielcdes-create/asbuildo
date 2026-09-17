# Revisão da navegação e do contexto de coleta

Data: 14/09/2026.

## Problemas encontrados

1. Mensagens de resultado, voz e última leitura da trena ficavam no DOM ao abrir outra coleta.
2. Contadores e ações profissionais eram calculados antes de reconciliar o índice com a etapa persistida.
3. Um salto da revisão/editor para outra medida podia carregar a fila anterior e não descarregava notas pendentes pela mesma proteção de saída.
4. O estado transitório da navegação era limpo principalmente ao renderizar o Escopo, deixando outros caminhos de troca de ambiente dependentes dessa renderização.
5. A conclusão da captura de foto redesenhava a etapa de origem mesmo quando outra etapa estava aberta. O botão de recuperação também conservava o primeiro stepId em seu callback.
6. A gravação de foto tinha uma cópia de sessão anterior a um await do journal: podia restaurar a tela antiga e substituir leituras editadas enquanto a foto era gravada. A recuperação tinha risco semelhante.
7. Respostas tardias do reconhecimento de voz não estavam vinculadas à instância da navegação que iniciou a escuta.
8. Voltar de uma medida levava ao resumo geral; detalhes abertos podiam ser herdados por outro ambiente com IDs de elementos iguais.

## Contrato de estado

A identidade de uma coleta é ambiente + etapa. Tela, modo e subvista determinam se ela está ativa. O índice é reconciliado com currentStepId antes de calcular informações e ações. O formulário publicado registra seu ambiente e etapa; salvamento recusa um formulário de outra identidade.

| Transição | Comportamento |
|---|---|
| Trocar ambiente | Restaurar etapa do destino; limpar fila, seletor de parede/objeto, sugestões de IA e campos transitórios do ambiente anterior |
| Abrir medida diretamente | Descarregar notas; proteger leituras incompletas; abrir formulário certo; abandonar fila que não começa nessa medida |
| Confirmar item em criação | Seguir a fila do próprio item e retornar à parede anfitriã ao concluir |
| Voltar do formulário profissional | Abrir a parede proprietária da medida; medidas globais voltam ao resumo |
| Sair da coleta / trocar modo | Encerrar fila transitória; preservar medidas persistidas |
| Alvo removido / seletor órfão | Limpar destino inválido e voltar ao menu, sem abrir uma coleta alheia |
| Mudar coleta, tela ou ambiente | Limpar mensagens de coleta; invalidar voz antiga; renovar foco/rolagem no próximo render |
| Foto conclui em segundo plano | Salvar no ambiente/etapa de origem sobre a sessão atual; só atualizar a galeria/mensagem se o destino continuar visível |
| Trocar ambiente na revisão | Limpar rascunho de zona, assinatura, opções de relatório, formulário de inclinação e mensagens transitórias |

A conexão física e o estado do dispositivo não são tratados como dados de uma parede. A última mensagem numérica de leitura é contextual; o estado de emissão continua vindo do adaptador. Aquisições remotas já reservam ambiente/etapa/campo e mantêm seus testes contra retorno tardio.

## Implementação

- `js/app/store.js`: limite de identidade entre ambientes e saída da coleta.
- `js/app/controllers/guideMeasuresController.js`: normalização da rota, validação da fila e propriedade do formulário.
- `js/app/shell/guideHandlers.js`: sincronização antes do render, proteção de voz, mensagens, foco e retorno à parede.
- `js/ui/guideView.js`: identidade publicada do formulário e atualização do índice antes dos callbacks.
- `js/domain/proSequence.js`: resolução da parede proprietária pelo ID da medida.
- `js/ui/proGuideView.js`: expansão local ao ambiente/parede e título coerente para parede ainda não medida.
- `js/app/shell/photoGalleries.js`: callbacks e mensagens vinculados ao destino correto.
- `js/app/controllers/measurementPhotoController.js`: publicação de captura/recuperação baseada no estado mais recente após awaits.
- `js/app/shell/reviewUi.js`: atalhos com proteção de saída e limpeza de rascunhos na troca de ambiente.

## Validação

- Testes de estado: troca de ambiente com IDs iguais, fila de abertura, salto para outra parede, saída de tela, modo, índice divergente, alvo removido e formulário antigo recusado.
- Navegador com shell real: duas paredes, retorno à anfitriã, mensagens de resultado/trena, resposta de voz atrasada, foto carregada após navegar, recuperação na etapa atual e troca de ambiente.
- Guiado e Lista livre: preparação → medida com notas descarregadas e campos corretos.
- Gravação concorrente: pausa no journal da foto, alteração da leitura e navegação para revisão; a conclusão preserva nova leitura, nota e tela.
- Regressões de percurso profissional, pia/componentes, posicionamento XYZ e reserva de leitura remota.

Os testes usam dados isolados, reconhecimento de voz simulado e mídia local. Não exigem nova medição física nem geração paga de imagem. A revisão cobre as transições descritas; não substitui uma nova rodada de uso em obra.

Resultado final: 66 testes de lógica aprovados; 28 casos de navegador verificados entre a execução abrangente e as reexecuções direcionadas. As duas expectativas antigas do percurso foram atualizadas (retorno à parede e escopo da lista de extras após mover a preparação). ESLint e typecheck aprovados. PWA 2733d7a1549e5799, 182 arquivos, manifesto conferido.


## Correção de coerência entre leituras e fotos — 15/09/2026

- A prévia de todos os modos de coleta usa “Valor calculado”; o cálculo no formulário não é anunciado como registro persistido.
- Antes da câmera, galeria ou editor de cotas, trios completos passam pelo mesmo salvamento/validador da navegação. Coletas parciais continuam admitindo evidências fotográficas sem descartar os campos.
- O aviso de upload confirma somente o salvamento da foto. A elegibilidade das cotas é consultada pelo editor no estado atual, sem instrução de validação congelada no aviso.
- Ao alterar leituras, o resultado final anterior e mensagens de sucesso deixam de representar os novos campos.
- Verificação: teste real de captura com trio editado, criação do vínculo da cota e preservação de coleta parcial; regressões de navegação entre paredes e upload assíncrono em outra etapa.


## Entrada das telas no topo — 15/09/2026

- Abrir uma coleta, trocar modo/ambiente, entrar na revisão, no escopo, na biblioteca ou nos ajustes começa no topo. Retornar dessas telas também começa no topo.
- A identidade da página e da coleta controla a rolagem. Salvar, digitar ou redesenhar a mesma tela não força uma nova rolagem.
- A entrada foca o painel sem rolar até o primeiro campo nem abrir o teclado. Foi removida a disputa entre rolagens para campo, orientação, seletor e botão principal.
- Atalhos explícitos para trechos continuam levando ao início da seção escolhida; abrir uma ajuda recolhida mantém o contexto.
- Diálogos abrem no início do conteúdo. Fechar editores, fotos e ajuda restaura o foco sem deslocar a página. A restauração automática de posição pelo navegador foi desativada.
- Verificação automatizada em larguras de 390 e 1280 px, nos modos Guiado, Lista livre e Profissional: navegação, retorno, atualização da mesma tela e recarregamento. Regressões também cobrem confirmação e avanço, seletor de ângulo, atalhos de seção, diálogos e operações assíncronas de coleta.


## Abrangência da rolagem nas telas secundárias — 15/09/2026

A inspeção complementar percorreu os pontos de navegação, foco e rolagem do shell e dos componentes de interface. Encontrou um caso que a primeira revisão não cobria: os diálogos reutilizados zeravam o overlay, mas o conteúdo rolava em um painel interno. O teste reproduziu o diálogo Novo cômodo reabrindo em 325 px no celular e 294 px no desktop.

| Superfície | Regra de entrada e retorno | Verificação |
|---|---|---|
| Escopo, Medir e Revisar | Topo ao trocar tela; posição mantida na atualização da mesma tela | Navegador, Guiado/Lista livre/Profissional, 390 e 1280 px |
| Ambiente e coleta | Topo ao trocar ambiente ou medida, avançar e voltar | Navegador com shell real e seletores do percurso |
| Biblioteca e Ajustes | Topo ao entrar e retornar; atualizar menus não força rolagem pelo foco | Navegação e regressões da biblioteca |
| Nova obra, Novo cômodo, preferências iniciais | Zerar o painel interno ao abrir/reabrir; fechar preserva a origem | Reabertura dos três diálogos e testes de teclado |
| Ajuda | Zerar painel ao abrir; foco sem mover a página de origem | Reabertura, busca e teclado |
| Fotos e croquis ampliados | Zerar painel ao abrir e trocar imagem; fechar preserva a origem | Reabertura, setas, download e teclado |
| Anotador de setas/círculos/texto | Zerar painel ao abrir outra foto ou reabrir | Reabertura com foto vertical em viewport curto |
| Editor de fotos cotadas | Topo ao abrir/trocar imagem; atualizar e editar a mesma imagem preservam posição | Reabertura, original/croqui e regressões do editor |
| Atalhos para trecho e pendências | Início da seção solicitada | Inspeção dos destinos e teste dos atalhos profissionais |
| Ajuda contextual, menus, opções, resultados de IA e painéis da revisão | Expansões na mesma tela preservam o contexto | Inspeção dos controladores; sem reset global ao renderizar |

Correções adicionais: reset do painel interno nos diálogos e visualizadores; retirada do foco adiado do lightbox que poderia executar após outra transição; foco sem rolagem ao restaurar menus da biblioteca, abrir a ajuda e editar alças de cotas; reset do editor ao trocar a imagem base, somente no início da transição.

Esta matriz descreve a abrangência da rolagem. Seletores nativos de arquivo, câmera e pareamento Bluetooth são controlados pelo navegador/sistema, não pelo layout do aplicativo. Não foi necessário executar geração paga ou medição física.

Resultado da rodada complementar: 21 testes de navegador aprovados, incluindo as regressões de editor, biblioteca, ajuda, lightbox, diálogos e navegação principal. ESLint, typecheck e conferência do manifesto PWA aprovados (47883203939475ac, 182 arquivos).
