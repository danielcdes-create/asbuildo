# Obra → Cômodo → Projeto

Implementado em 2026-09-16; revisado em 2026-10-06 para registros e situação de trabalho e em 2026-11-29 (`v2.1.14`) para navegação hierárquica progressiva, gerenciamento integral de Obras/Cômodos/Projetos, tombstones de projetos (`surveyProjectRemovedIds`), duplicação e transferência rastreável (`movedFrom`). A ajuda `?` e este contrato descrevem o fluxo atual.

## Entidades e identidade

- **Obra**: agrupamento do imóvel. O índice local e o envelope Mongo mantêm os nomes internos históricos `projectId/projectName` para a obra. Não representam os novos projetos de coleta. A sessão transporta `workId/workName` como identificação da obra para backup e exportação; o índice local é a autoridade de associação ao abrir/salvar um item existente.
- **Local**: uma sessão com ID estável, `roomName` e `locationKind: room | work`. `room` pode ser cômodo ou área integrada. `work` é uma **coleta geral do imóvel**, sem ambientes separados (rótulo na UI: “Nome desta coleta”). Não agrega nem mescla outras sessões automaticamente.
- **Projeto de coleta**: trabalho individual registrado em `surveyProjects`, com ID estável, nome, objetivo imutável (`room`, `niche`, `wall`, `sink`, `curtain`, `blind`), situação, notas, vãos, obstáculos, condição de forro, instalação e datas de início e conclusão. O tipo é definido na criação; não é um seletor que troca de registro ou cria outro trabalho ao alternar uma opção. A ação **Criar projeto** inicia um registro novo. **Abrir** retoma a identidade e as medidas daquele registro. Vários projetos de parede ou nicho no mesmo cômodo têm IDs distintos.

Na tela **Obras e cômodos**, os rótulos Obra, Cômodo e Coleta geral identificam o nível de cada nome. O agrupamento conta locais, pois também pode incluir coletas gerais. **Projetos de coleta** lista os trabalhos iniciados, em andamento e concluídos; a contagem inclui os registros reais não arquivados. Os arquivados continuam disponíveis para restauração. O objetivo aparece abaixo do nome apenas quando difere dele.

Criar só um cômodo é permitido: a lista fica vazia até criar um projeto ou iniciar a medição. `whole` continua reservado para a geometria física legada, com `not_started` interno enquanto não foi iniciado; esse placeholder não aparece nem conta como projeto. Leituras ou configurações reais legadas preservam o levantamento existente. Um nome próprio dado ao projeto legado sem situação explícita preserva esse registro como Iniciado, mesmo sem medidas; `not_started` explícito continua respeitado. Fotos gerais e o nome do cômodo, isoladamente, não iniciam um levantamento completo. Há um único levantamento completo por local, pois suas medidas pertencem à geometria compartilhada; projetos específicos têm leituras próprias. Um levantamento completo existente deve ser aberto ou reaberto para continuar.

**Iniciado** indica criação explícita; **Em andamento** indica evidências/configuração de coleta registradas; **Concluído** exige a ação Concluir. **Reabrir** retoma o trabalho, preservando as medidas e a data da última conclusão. Alterações semânticas posteriores nas medidas, referências ou configuração retiram a conclusão atual. Renomear ou trocar a seleção não reabre por si só. Conclusão é situação de trabalho declarada pelo usuário; a conferência técnica continua com seus critérios próprios. Falha de persistência não anuncia criação/conclusão nem deixa a memória adiantada em relação ao registro salvo.

## Medidas, fotos e isolamento

Geometria e fotos amplas pertencem ao local. Medidas do levantamento completo mantêm IDs físicos existentes. Medidas específicas usam `target_<projectId>::<field>`; posições de amostragem e elementos repetidos têm IDs próprios. IDs legados sem delimitador migram quando a identidade é inequívoca. Trocar nome ou ordem não muda vínculo. Cada posição contém suas próprias três leituras; nenhuma estimativa fotográfica vira leitura de campo.

Projetos específicos (`niche`, `sink`, `curtain`, `blind`) abrem diretamente a lista focalizada de pontos do alvo, sem perímetro obrigatório, mantendo `guideViewMode: 'pro'` unificado no schema. **Parede ou trecho** (`wall`) usa a vista dedicada da parede avulsa (`focusedProWallView.js`) com os pontos do projeto ativo, sem exigir percurso ou fecho de cômodo. Seus IDs `target_<projectId>::<field>` permanecem estáveis. O percurso completo do local não substitui a parede avulsa na coleta, nos desenhos ou nas exportações. Trocar projeto limpa navegação transitória e retoma sua etapa; os dados permanecem na sessão. Diminuir quantidades ou trocar condição de forro oculta pontos sem apagar medidas históricas. Voltar à condição anterior recupera os pontos.

Na Revisão, o grupo **Desenhos** mostra planta, vista frontal e vista de perfil do projeto ativo. Alvo focado usa o envelope L×P×A medido daquele alvo (não o retângulo do cômodo inteiro). Empty só se faltar o eixo daquela vista; o app não inventa mm.

O editor oferece as frentes dos projetos como referências, além das paredes. Calibração frontal usa largura inferior e altura esquerda reais do projeto; os controles devem representar esses limites no mesmo plano. Anotações fora desse plano não herdam precisão física.

Medidas compartilhadas são exibidas para consulta, sem cópias entre projetos. A confirmação registra uma assinatura dos valores e estados compartilhados; correções voltam a indicar revisão. Não equivale a aprovação estrutural, projeto executivo ou fabricação.

## Persistência e conflito

Schema de sessão **10**, com migração local dos formatos anteriores. Hidratação valida tipo, identidade, quantidade e referências; entrada inválida não cria um projeto ativo órfão. Merge faz união por ID, preserva criações independentes e mantém a situação versionada separadamente das edições de configuração/nome. A assinatura de conclusão verifica o conteúdo atual. Não há merge campo a campo das configurações de um mesmo projeto. Arquivamento participa da versão e não apaga evidências. A restauração é explícita pelo botão Restaurar. O índice do cômodo guarda nome, objetivo, situação e datas para a lista da obra.

O servidor recusa escritas de clientes com schema antigo ou futuro (`CLIENT_UPGRADE_REQUIRED`) antes de alterar o registro, para que uma build anterior não descarte a situação e as datas dos projetos. Importação/backup legado passa pela migração do cliente atual. Os validadores DDL 7 aceitam metadados opcionais de situação para preservar históricos; sua definição no código não representa aplicação automática ao Atlas.

JSON de sessão/backup, IndexedDB de mídia e split/join Mongo mantêm os identificadores. Projetos estão dentro do corpo da sessão, não em uma nova coleção. A tabela de medidas dos relatórios usa o projeto ativo; JSON completo guarda todos. Exportações incluem nome/ID do projeto e contexto do local. Exclusão do local continua removendo o conjunto local de projetos; arquivamento de um projeto preserva tudo.

## Cortinas, persianas e limites

Sem forro, com forro sem cortineiro, cortineiro existente e instalação futura são estados distintos; “não conferido” continua visível como pendência. As medidas livres de cortineiro só entram para existente. Dimensões futuras e decisões de montagem ficam nas notas, identificadas como PREVISTO; não são leituras observadas. Fixação/ reforços, energia, comando e acesso exigem conferência no local. O app não calcula capacidade de ancoragem nem dimensiona trilhos/tecido automaticamente.

Projetos específicos (`wall`, `niche`, `sink`, `curtain`, `blind`) podem ser duplicados (escopo apenas ou cópia explícita das medições) ou movidos para outro cômodo mediante aviso geométrico, confirmação explícita das medições existentes, cópia dos ativos fotográficos, registro de origem em `movedFrom` e tombstone `surveyProjectRemovedIds` no cômodo de origem. O `Levantamento completo` (`whole`) permanece vinculado ao cômodo que representa sua geometria compartilhada. Use uma coleta `work` para um levantamento geral ou projetos separados por cômodo para detalhe. Não há transferência silenciosa de medidas de cômodos existentes para a coleta geral do imóvel.

A conferência de instalação deve ser registrada nas notas e marcada no controle próprio. Mudar forro ou montagem invalida essa confirmação. A completude dos projetos específicos verifica seus pontos, limites/origem, condição do piso, tipo de visita, foto e referências pendentes, sem exigir paredes ou diagonais do cômodo inteiro. Relatórios permanecem parciais quando faltam referências de projeto.

## Classificação de Coletas em 3 Níveis e Multi-Elementos X/Y (`v2.1.5`)

Todas as coletas do aplicativo distinguem explicitamente três níveis de exigência operacional (além dos estados condicionais **Confirmar** e **Dispensado**):

1. **Obrigatória (`Pendente` / `Falta`)**: indispensável para fabricar, posicionar ou evitar interferência física real. Conta no denominador da barra de progresso (`Concluídos X de Y`).
   - *Parede / revestimento MDF + TV (`tv_panel`)*: faixas úteis de largura (`width_1..2`) e altura (`height_1..2`), coordenadas `X` (distância da esquerda ao centro) e `Y` (altura do piso acabado/NPA ao centro) de cada ponto elétrico/dados (`electrical_position` + `electrical_height` para o ponto 1; `electrical_N_position` + `electrical_N_height` para os pontos `2..12`), vãos/obstáculos cadastrados (`X`, `Y`, `largura`, `altura da peça` e `avanço Z` de obstáculos), e rodapé (`baseboard_height`/`baseboard_depth`) apenas quando mantido com interferência; superfície (`surface_regularity`) torna-se obrigatória em colagem/fixação direta/pré-corte, e prumo (`plumb`) em vãos, encaixes justos (`fit`) ou colunas.
   - *Armário sob a pia (`sink`)*: vão (`width_1..2`, `stone_underside_1..2`, `depth_1..2`), cuba (`bowl_*`) e sifão (`trap_*`).
   - *Cortina (`curtain`) e Persiana (`blind`)*: larguras e alturas úteis (`1..2`), afastamento frontal (`clearance`, quando aplicável) e profundidade de requadro (`depth_1..2`, quando embutida no vão).
   - *Modo Profissional (`room`)*: comprimentos de parede, pé-direito de referência, vãos estruturais e coordenadas de centro X/Y dos pontos técnicos (`outlet`, `switch`, `water_point`, `gas_point`, `drain`).
2. **Recomendável (`Recomendável`)**: boas práticas de conferência técnica que agregam segurança ao projeto, mas não bloqueiam o fechamento da coleta (ex.: diagonais de esquadro, função do ponto elétrico com atalhos rápidos sem campos numéricos de mm, projeção de abertura de porta/janela, prumo/regularidade em painéis sobrepostos com estrutura regulável, altura de fixação existente, folgas laterais de cortina, tubulações secundárias/mão-francesa sob pia).
3. **Bônus / Extra (`Bônus`)**: refinamentos de alta densidade ou detalhamento opcional sob demanda (ex.: 3ª estação de amostragem `*_3`, grade 3×3 de planicidade `flatness_1..9`, largura e altura do espelho elétrico `electrical_plate` / `electrical_plate_height`, polilinha de desvios hidráulicos `pipe_pt_1..3_*`, afastamento `Z` e dimensões físicas de espelhos de tomadas no Modo Profissional, e os 4 cantos inferiores extras de rebaixo de gesso). Leituras recomendadas/bônus realizadas são reconhecidas positivamente na barra de progresso (`+N rec./bônus`).

Tanto em **2 · Medir** quanto em **1 · Escopo**, projetos focados permitem adicionar ou ocultar pontos elétricos (`1..12`), portas/janelas (`0..12`) e obstáculos (`0..12`) com 1 toque, preservando integralmente leituras já registradas e plotando em escala os elementos medidos na **Vista frontal do projeto**.

## Verificação

Atualização de 06/10/2026: execução ampla de **2.071 testes**, sem cancelados ou ignorados. A primeira execução registrou 2.066 aprovados e cinco falhas: expectativa antiga de título, contagem documental de views, texto novo de ajuda apagado pelo marcador de idioma vazio, timeout na atualização entre três abas e cabeçalho móvel alto demais. Os quatro ajustes foram aplicados e seus arquivos/cenários reexecutados com sucesso. O cenário de atualização passou isolado, com as assertions originais, sem mudar PWA ou timeouts; carga/tempo é hipótese, não causa demonstrada. Não houve uma segunda execução completa depois desses ajustes.

Os aceites novos de hierarquia em 360/1440 verificam criação explícita, situação, conclusão/reabertura, arquivamento/restauração, recarga, isolamento, falhas de salvamento e retomada entre cômodos. Parede Profissional verifica coleta, alternância de modo, irmãos, recarga e revisão. O DXF usa a geometria do projeto ativo. Os 22 testes de situação cobrem também arquivamento preservando modo/etapa de irmãos e migração de um levantamento legado com nome próprio. Lint, TypeScript, formatação e manifesto PWA passaram. Logs e capturas atuais: [`artifacts/project-records-2026-10-06`](../artifacts/project-records-2026-10-06/).

O servidor local foi recarregado e voltou com MongoDB, sem fallback para disco. O endereço HTTPS do celular serve o mesmo manifesto da workspace. Os testes usaram dados sintéticos e viewport de navegador; não houve teste no aparelho físico nem aplicação de DDL no Atlas.

Validação final de 16/09/2026: **1.638 testes aprovados, 0 falhas, 0 ignorados** (`artifacts/hierarchy-verified-suite.log`). Lint, TypeScript e verificação do manifesto PWA aprovados. Guia PDF renderizado e inspecionado em cinco páginas. Trata-se de validação local automatizada; não registra implantação no servidor nem ensaio físico de instalação.

`npm test` limita a execução a quatro arquivos em paralelo para reduzir disputa entre navegadores. Nenhum cenário é ignorado. O teste de foto simula 5,5 segundos de escrita síncrona: a galeria deve abrir antes da escrita, preservando a ativação do toque, e as leituras devem estar gravadas antes do processamento da imagem.

`test/survey-projects.test.js`: isolamento, rename, merge concorrente, arquivamento, forro, revisão compartilhada, backup, exportação e Mongo. `test/survey-projects-browser.test.js`: criação e coleta real no celular, troca, recarga, arquivo/restauração e largura dos controles.
