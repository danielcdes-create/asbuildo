# Auditoria de estados e transições — 15/09/2026

## Alcance
Revisão transversal do aplicativo: store, identidade de sessão, escopo, modos Guiado/Livre/Profissional, sequência de paredes e elementos, formulários, N/A/recoleta, fotos, ajustes, biblioteca/importação/backup, sincronização, IA, revisão/exportação, aquisição remota e retomada offline. O foco é coerência entre estado persistido, formulário, mensagens e resultado assíncrono; não se trata de comprovação formal de todas as combinações possíveis.

## Problemas corrigidos
1. **Reset do store:** notificava assinantes com o estado novo no lugar do anterior. Agora a transição conserva a origem para invalidar contexto pendente.
2. **Ações com formulário antigo:** N/A, limpar ausência, aceitar spread e Refazer verificam identidade da sessão e da medida, assim como o salvamento.
3. **Refazer:** preservava amostras da aquisição antiga junto de leituras nulas. Isso violava o contrato da evidência e impedia persistir a limpeza. Agora inicia uma revisão vazia da aquisição; a reconciliação reconhece uma aquisição explícita como ação do usuário, inclusive sem notas.
4. **Primeiro elemento de tipo desativado:** o clique aderiu ao tipo mas não ativava sua primeira instância no escopo. Agora ativa e abre a coleta.
5. **Progresso/checklist:** um número residual em estado pendente não conta como medido. Os dois usam a mesma classificação; valores não finitos ou não numéricos não concluem o ponto.
6. **Importação e download de sync:** mudança de sessão ou revisão durante leitura/download cancela a aplicação sobre o ambiente ativo. Após finalização assíncrona de mídia, uma importação não pode restaurar uma navegação antiga.
7. **Backup:** pode terminar de criar cópias na biblioteca em segundo plano; não troca o ambiente nem limpa os rascunhos da tela que foi aberta enquanto processava.
8. **Fotos amplas/anotadas:** resultados de compressão não são aplicados ao ambiente que substituiu o de origem. A operação interrompida de foto ampla deve ser repetida no ambiente pretendido.
9. **IA:** o shell não publica resposta de análise no ambiente que substituiu o de origem. Não houve chamada paga nem geração real durante esta auditoria.
10. **Ajustes:** fechar um painel aberto em outra sessão não aplica seus valores antigos ao novo ambiente.

## Fluxos examinados e verificação
| Área | Evidência |
| --- | --- |
| Escopo e entrada | intake-draft, capture-mode-flow, ai-session-switch-leak; leitura de scopeControls/intakeDraftController |
| Guiado e Livre | guide-flow-fluidity, collection-navigation-state/browser, primeira instância, última etapa, campos parciais, Home e recarregar |
| Profissional | pro-guide-flow, pro-journey, paredes/aberturas, fila, editar/voltar, desfazer, perímetro aberto/fechado |
| Medidas e evidências | session/checklist/unmeasured/spread-tolerance-accept, photo-collection-state-browser, measurement-photos, Refazer com foto/notas/projeto |
| Elementos compartilhados | shared-elements-browser, wall-position-browser, sink-collection-browser, sink-integration, spatial-layout |
| Biblioteca e retomada | library-accessibility-browser, session-revisit/schema-recovery/preserve, library-backup, importação atrasada e restore em segundo plano |
| Sincronização | session-merge/sync, sync-contract-regression e resposta de download após troca de ambiente |
| Revisão/exportação | pro-guide-flow, debt-clearance, CSV com spread aceito, editor/exportação de foto; leitura de reviewUi e seus snapshots de relatório |
| Trena e operações tardias | laser-remote-guide e revisão das reservas por sessão/etapa/slot; hardware não acionado |
| Offline/privacidade | pwa-offline e security-privacy-e2e no navegador |

## Registros
- artifacts/auditoria-estados-final.log: 273 testes aprovados de domínio/controladores/contratos.
- artifacts/auditoria-estados-assincronos.log: 39 testes aprovados, incluindo importação, sync e backup concorrentes (há sobreposição com a bateria anterior).
- artifacts/auditoria-estados-browser.log: 47 cenários; 46 passaram inicialmente. O cenário de compartilhamento usava um botão em ajuda recolhida; teste atualizado para abrir a seção, e aprovado em auditoria-estados-reteste.log.
- artifacts/auditoria-estados-base.log e auditoria-estados-regressoes.log preservam descobertas iniciais, inclusive falhas depois corrigidas. Não são os resultados finais.
- artifacts/auditoria-estados-reteste.log: primeira coleta, limite de instâncias, Refazer e elemento compartilhado aprovados.
- artifacts/auditoria-estados-fluxos-final.log: 34 cenários de navegador aprovados na repetição final de navegação e coleta após correções.

Testes antigos foram ajustados quando dependiam de texto anterior, clique direto no input de arquivo sem abrir a captura, posição fixa de coluna CSV ou botão dentro de seção recolhida. As verificações funcionais foram mantidas. ESLint e typecheck usados nos arquivos de aplicação afetados. O manifesto PWA é reconstruído ao final.

## Limites
A revisão e os testes usam sessões sintéticas e serviços simulados quando aplicável. Não substituem um ensaio físico da D9, sincronização contra todas as instalações reais ou teste exaustivo em cada navegador/dispositivo. Nenhuma sessão real do usuário foi editada pelos ensaios.

Verificação final: ESLint sem avisos e typecheck aprovados. PWA 53b0b4430d2d5fb3, 182 assets, manifesto conferido.
