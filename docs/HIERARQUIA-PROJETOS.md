# Obra → Cômodo → Projeto

Implementado em 2026-09-16. A ajuda `?`, o guia de campo e este contrato descrevem o mesmo fluxo.

## Entidades e identidade

- **Obra**: agrupamento do imóvel. O índice local e o envelope Mongo mantêm os nomes internos históricos `projectId/projectName` para a obra. Não representam os novos projetos de coleta. A sessão transporta `workId/workName` como identificação da obra para backup e exportação; o índice local é a autoridade de associação ao abrir/salvar um item existente.
- **Local**: uma sessão com ID estável, `roomName` e `locationKind: room | work`. `room` pode ser cômodo ou área integrada. `work` é uma **coleta geral do imóvel**, sem ambientes separados (rótulo na UI: “Nome desta coleta”). Não agrega nem mescla outras sessões automaticamente.
- **Projeto de coleta**: registro em `surveyProjects`, com ID estável, nome, objetivo imutável (`room`, `niche`, `wall`, `sink`, `curtain`, `blind`), notas, vãos, obstáculos, condição de forro, instalação e data de atualização. `activeProjectId` deve apontar a um projeto não arquivado desta sessão. `whole` é o levantamento completo e não pode ser arquivado. O objetivo é escolhido já no primeiro projeto (Escopo e diálogo Novo cômodo); um alvo extra usa “+ Novo projeto neste local”. A lista **Projetos deste local**, no Escopo, e a lista sob cada cômodo na obra abrem, arquivam e restauram cada projeto. Arquivar um projeto não remove o cômodo, os projetos irmãos nem a obra.

## Medidas, fotos e isolamento

Geometria e fotos amplas pertencem ao local. Medidas do levantamento completo mantêm IDs físicos existentes. Medidas específicas usam `target_<projectId>_<field>`; posições de amostragem e elementos repetidos têm IDs próprios. Trocar nome ou ordem não muda vínculo. Cada posição contém suas próprias três leituras; nenhuma estimativa fotográfica vira leitura de campo.

Projetos específicos usam o modo Medir, sem perímetro obrigatório. Profissional permanece no levantamento completo. Trocar projeto limpa navegação transitória e retoma sua etapa; os dados permanecem na sessão. Diminuir quantidades ou trocar condição de forro oculta pontos sem apagar medidas históricas. Voltar à condição anterior recupera os pontos.

Na Revisão, o grupo **Desenhos** mostra planta, vista frontal e vista de perfil do projeto ativo. Alvo focado usa o envelope L×P×A medido daquele alvo (não o retângulo do cômodo inteiro). Empty só se faltar o eixo daquela vista; o app não inventa mm.

O editor oferece as frentes dos projetos como referências, além das paredes. Calibração frontal usa largura inferior e altura esquerda reais do projeto; os controles devem representar esses limites no mesmo plano. Anotações fora desse plano não herdam precisão física.

Medidas compartilhadas são exibidas para consulta, sem cópias entre projetos. A confirmação registra uma assinatura dos valores e estados compartilhados; correções voltam a indicar revisão. Não equivale a aprovação estrutural, projeto executivo ou fabricação.

## Persistência e conflito

Schema de sessão 9. Hidratação valida tipo, identidade, quantidade e referências; entrada inválida não cria um projeto ativo órfão. Merge faz união por ID, preserva criações independentes e escolhe a versão mais recente do registro, com desempate determinístico. Não há merge campo a campo das configurações de um mesmo projeto. Arquivamento participa da versão e não apaga evidências. A restauração é explícita pelo seletor ou pelo botão Restaurar. O índice do cômodo guarda id, nome, objetivo e arquivamento para a lista da obra.

JSON de sessão/backup, IndexedDB de mídia e split/join Mongo mantêm os identificadores. Projetos estão dentro do corpo da sessão, não em uma nova coleção. A tabela de medidas dos relatórios usa o projeto ativo; JSON completo guarda todos. Exportações incluem nome/ID do projeto e contexto do local. Exclusão do local continua removendo o conjunto local de projetos; arquivamento de um projeto preserva tudo.

## Cortinas, persianas e limites

Sem forro, com forro sem cortineiro, cortineiro existente e instalação futura são estados distintos; “não conferido” continua visível como pendência. As medidas livres de cortineiro só entram para existente. Dimensões futuras e decisões de montagem ficam nas notas, identificadas como PREVISTO; não são leituras observadas. Fixação/ reforços, energia, comando e acesso exigem conferência no local. O app não calcula capacidade de ancoragem nem dimensiona trilhos/tecido automaticamente.

Um projeto não atravessa sessões de cômodos distintos nesta versão. Use uma coleta `work` para um levantamento geral ou projetos separados por cômodo para detalhe. Não há transferência automática de medidas de cômodos existentes para a coleta geral do imóvel.

A conferência de instalação deve ser registrada nas notas e marcada no controle próprio. Mudar forro ou montagem invalida essa confirmação. A completude dos projetos específicos verifica seus pontos, limites/origem, condição do piso, tipo de visita, foto e referências pendentes, sem exigir paredes ou diagonais do cômodo inteiro. Relatórios permanecem parciais quando faltam referências de projeto.

## Verificação

Validação final de 16/09/2026: **1.638 testes aprovados, 0 falhas, 0 ignorados** (`artifacts/hierarchy-verified-suite.log`). Lint, TypeScript e verificação do manifesto PWA aprovados. Guia PDF renderizado e inspecionado em cinco páginas. Trata-se de validação local automatizada; não registra implantação no servidor nem ensaio físico de instalação.

`npm test` limita a execução a quatro arquivos em paralelo para reduzir disputa entre navegadores. Nenhum cenário é ignorado. O teste de foto simula 5,5 segundos de escrita síncrona: a galeria deve abrir antes da escrita, preservando a ativação do toque, e as leituras devem estar gravadas antes do processamento da imagem.

`test/survey-projects.test.js`: isolamento, rename, merge concorrente, arquivamento, forro, revisão compartilhada, backup, exportação e Mongo. `test/survey-projects-browser.test.js`: criação e coleta real no celular, troca, recarga, arquivo/restauração e largura dos controles.
