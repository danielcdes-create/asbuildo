# Revisão de UX/UI do Asbuildo — 10/09/2026

Revisão do código e das telas, com ajustes implementados sobre o estado existente do projeto. A identidade visual e os fluxos Guiado, Lista e Profissional foram mantidos.

## Melhorias implementadas

| Área | Problema observado | Ajuste |
| --- | --- | --- |
| Medição guiada | O mapa permitia trocar de etapa sem salvar as leituras completas. | A navegação usa a mesma proteção de salvamento das outras saídas. |
| Leituras incompletas | Sair com uma ou duas leituras descartava a coleta parcial. | A saída fica na etapa, explica como completar ou limpar os campos e foca a leitura faltante, sem alterar uma medida válida anterior. |
| Anotações | O salvamento com atraso podia ler o formulário da etapa seguinte. | O rascunho captura sessão, etapa, nota, evidência e referência; a saída descarrega o rascunho antes de navegar. |
| Refazer leituras | A exclusão do registro completo removia fotos e contexto. | O reset limpa leituras e resultados derivados, preservando fotos, notas, nome e projeto válido, inclusive após recarregar a página. |
| Biblioteca | O cômodo ativo não tinha ação para retomar; perfis exibiam identificadores técnicos. | Botão Continuar, preservação da sessão ativa e nomes legíveis dos perfis. |
| Lista livre | O nome acessível ocultava o status e o valor presentes na linha. | Leitores de tela recebem status, título e medida com unidade. |
| Menus | Foco se perdia; faltavam atalhos; o menu podia cobrir outro cômodo no celular. | Escape, setas, Home/End, retorno do foco e expansão dentro do card no celular. |
| Navegação | Os atalhos da biblioteca não saíam de Ajustes; abas não respondiam às setas. | Saída de Ajustes com aplicação das preferências e navegação de abas por teclado. |
| Diálogos | O teclado alcançava o fundo dos modais de criação e preferências. | Contenção de foco, Escape, retorno ao acionador/tela atual e bloqueio temporário do fundo. |
| Interface móvel | Cabeçalho alto, nomes truncados e campo de senha sem o estilo dos outros campos. | Cabeçalho compacto, alvos de toque de 44 px, nomes com quebra de linha e campos consistentes. |
| Textos e contraste | A tradução marcava notas opcionais como obrigatórias; controles do topo perdiam contraste no modo sol. | Texto alinhado à validação real e cores legíveis no modo sol. |

## Evidência visual

- Antes: `artifacts/ux-before-library-mobile.png` e `artifacts/ux-before-intake-mobile.png`.
- Depois: `artifacts/ux-after-library-mobile.png` e `artifacts/ux-after-intake-mobile.png`.
- Desktop: `artifacts/ux-after-library-desktop.png`.

## Validação

A suíte direcionada final passou: **170 testes em 36 suítes, sem falhas, cancelamentos ou testes pulados**. Log: `tmp/ux-final-tests.log`. Inclui o percurso Profissional e funcionamento offline. `npm run lint`, `npm run typecheck`, `npm run pwa:check` e `git diff --check` também passaram. O precache foi regenerado com 160 arquivos, incluindo o novo controlador de diálogos.

Testes de navegador verificam navegação, entrada de dados, menus, diálogos, traduções, foco e largura das telas em 320, 390 e 1280 px. Há cobertura de regressão para dados e anexos, além de lint, tipos e manifesto PWA.

Leituras incompletas permanecem no formulário: complete ou limpe os campos para navegar. Não foi criado um novo formato de rascunho persistente para leituras parciais.

A validação utiliza Chromium automatizado. Toque em aparelhos físicos, teclado virtual e leitores de tela reais continuam sendo verificações de campo recomendadas pelo projeto.

Foram atualizadas duas expectativas de testes que já não acompanhavam a interface atual: o seletor de fechamento da Ajuda, que agora possui mais de um botão, e o quarto campo de projeção do rebaixo no percurso Profissional. Nenhuma regra de cálculo foi alterada para acomodar esses testes.

## Próximas melhorias de produto

- Avaliar com usuários em campo a quantidade de informação inicial no Escopo, sobretudo os painéis opcionais de IA e configuração.
- Validar em aparelhos reais os fluxos com teclado virtual, luvas e luz externa, usando `docs/VALIDACAO-CAMPO-A11Y.md`.
