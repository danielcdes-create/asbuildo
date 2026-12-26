// @ts-check
import { PLAN_REFERENCE, DIAGONAL_REFERENCE } from '../domain/coordinateAxes.js';
import { WALL_FRONT_HELP } from '../domain/wallFrame.js';
import { SINK_REFERENCE_HELP } from '../domain/sinkAssembly.js';
import { buildGlossaryHtml } from './glossary.js';
import { systemText, uiText } from '../domain/uiSystemText.js';

const TOPICS = [
  {
    id: 'overview',
    title: '01 · Comece aqui: o que o app faz',
    paragraphs: [
      'O Asbuildo organiza um levantamento em três telas: 1 · Escopo, para identificar o local e escolher o que será medido; 2 · Medir, para registrar leituras, fotos e observações; e 3 · Revisar, com grupos Conferência, Desenhos, Medidas e Exportar, para conferir pendências, desenhos e arquivos de saída.',
      'O caminho básico é: crie ou abra um cômodo, adicione as fotos amplas, selecione um roteiro, percorra o percurso e resolva as pendências antes de exportar. O app salva o andamento neste navegador enquanto você trabalha.',
      'Use o botão Projetos para trocar de obra ou cômodo, a engrenagem para abrir Ajustes e o botão ? para consultar esta ajuda. Os botões “i” ao lado de campos explicam somente aquele item. Os indicadores 1 · Escopo, 2 · Medir e 3 · Revisar também servem para voltar a uma tela já liberada.',
    ],
  },
  {
    id: 'library',
    title: '02 · Obras, cômodos e biblioteca',
    paragraphs: [
      'A hierarquia é Obra › Cômodo › Objectivo. Obra é a pasta do imóvel do cliente, como “Apartamento Silva”. Cômodo (ou local) é o sítio físico, como Suíte ou Cozinha integrada. Objectivo é o projeto de coleta: guarda-roupa, parede da TV, armário sob a pia, cortina, persiana ou levantamento completo. Um local pode ter vários objectivos, cada um com nome e leituras próprias.',
      'Em Projetos e cômodos, use “Nova obra” para criar um grupo e “Novo cômodo” para iniciar um levantamento. Ao abrir um item existente, o app retoma seus dados salvos. Renomear altera a identificação. Excluir um cômodo remove só esse cômodo; a obra continua, mesmo vazia. Faça backup quando o conteúdo for importante.',
      'Criar um novo cômodo não precisa apagar o atual: os ambientes ficam separados na biblioteca. A coleta do cômodo é o percurso de paredes e ângulos. Nicho, parede, pia, cortina e persiana medem o próprio alvo, com três leituras ou N/A, sem pedir o perímetro do ambiente.',
      'Em “Abrangência do local”, escolha “Coleta geral do imóvel” para um levantamento sem cadastrar ambientes separados. O nome desse local não é “cômodo”. Essa opção não junta automaticamente os cômodos já cadastrados nem calcula uma planta única do imóvel. Para detalhes por ambiente, mantenha cômodos separados.',
      'No Escopo, “Objetivo” é a primeira escolha do projeto: levantamento completo, nicho, parede, armário sob a pia, cortina ou persiana. Isso já vale no primeiro projeto do cômodo, não só no segundo. O diálogo “Novo cômodo” também pede o objetivo. Depois de criado, o objetivo não muda; outro alvo vira um projeto novo. A lista “Projetos deste local”, no Escopo, e a lista sob o cômodo na obra abrem, arquivam e restauram cada um. Arquivar preserva medidas e fotos e não apaga o cômodo, a obra nem os outros projetos. Para restaurar, use Restaurar ou selecione o projeto marcado como arquivado.',
      'Fotos amplas e geometria do cômodo são compartilhadas. As medidas específicas usam identificadores próprios por projeto. Consulte “Medidas compartilhadas do local”; para corrigi-las, abra o levantamento completo. Uma alteração pede nova conferência nos projetos. “Conferi as medidas compartilhadas” reconhece o estado atual, sem copiar leituras. O backup JSON guarda todos os projetos; a tabela de medidas exportada segue o projeto ativo.',
    ],
  },
  {
    id: 'scope',
    title: '03 · Escopo: preparar o levantamento',
    paragraphs: [
      'No Escopo, a faixa obrigatória identifica o responsável (texto do aparelho, no topo), a obra em toque único e a abrangência (cômodo isolado ou coleta geral do imóvel), com nome do local e atalhos rápidos. No cômodo isolado, escolha o objetivo ao criar o trabalho em “Projetos deste local” — levantamento completo, parede ou trecho, nicho para guarda-roupa, armário sob a pia, cortina ou persiana (sem iniciar pelo primeiro acesso, o botão principal abre o levantamento completo). Essa escolha de nicho não confirma vão arquitetônico. Na coleta geral do imóvel, a estratégia oferece fila de ambientes isolados ou planta baixa contínua — a fila não mescla nem apaga cômodos; a planta contínua abre o percurso desta coleta. Foto e nome continuam obrigatórios. O botão “Continuar a medir” fica fixo na base. Documento, notas, roteiro e IA ficam em “Ajustar depois”, fechado e visualmente abaixo do botão principal. A espessura do piso só aparece depois de contrapiso. Obstáculos usam − e +. O que ainda vai mudar fica em pílulas. Em “Documento do levantamento”, informe se a visita é preliminar, de conferência ou final, o estado do piso e os acabamentos que ainda vão mudar.',
      'Adicione de uma a cinco fotos amplas, de preferência começando na entrada e seguindo em sentido anti-horário. As fotos situam o ambiente e podem apoiar sugestões, mas não substituem as medidas. O nome do local e a evidência exigida pela tela liberam a continuação.',
      'Escolha um roteiro inicial, como Essencial, Cozinha, Banheiro, Gesso ou Cortinas. O roteiro liga módulos e quantidades adequados ao uso. Em “Ajustar módulos e quantidades”, você pode incluir, retirar ou repetir itens. “Salvar como roteiro” guarda a combinação para outros cômodos.',
      'O croqui mostrado no Escopo explica a convenção Parede 1…N; ele ainda não é a planta medida. Confira o resumo e toque em “Continuar a medir”.',
      'Projetos específicos têm coleta direcionada, sem exigir o perímetro inteiro. Em parede ou nicho o roteiro segue a intervenção: um vão confirmado pede profundidade de fundo; nichos do móvel à frente da parede não pedem. A regularidade da superfície continua necessária, e a grade 3×3 e as diagonais são método, não obrigação de todo caso. O rodapé só entra se permanecer e interferir. Uma coluna até o encontro superior pede as alturas desse encontro, mesmo com o topo do painel livre. Cada faixa de largura guarda a altura real da estação, e cada faixa de altura guarda a posição horizontal. Ponto elétrico afetado pede posição, espelho e função conhecida ou não identificada. Leitura desatualizada não fica OK, e não se aplica num item crítico não conta como feito. Sob a pia: espaço livre, face inferior da pedra, cuba, sifão, tubulações e apoios; anote acesso para manutenção. Cada ponto pede três leituras reais; fotos não preenchem essas leituras.',
      'Cortina e persiana: meça largura, pé-direito, portas/janelas, profundidade quando indicada, fixação existente, afastamento e recolhimento. Informe quantos obstáculos existem, incluindo painel de TV, ar-condicionado, puxadores e móveis. A origem é o piso acabado e o limite esquerdo do trecho, visto de frente. Registre posição, largura, altura e projeção dos elementos; inclua a abertura das folhas.',
      'Em “Forro e cortineiro”, escolha: não conferido, sem forro, forro sem cortineiro, cortineiro existente ou futuro. Se existente, o roteiro pede piso → face inferior do forro e as dimensões livres do cortineiro em várias posições. Identifique também o teto estrutural acessível nas notas. Se futuro, registre dimensões como PREVISTO nas notas e confira após a execução; não use previsões como leituras de campo. Informe fixação no vão, fora do vão ou no teto, reforço confirmado/desconhecido, comando ou motor, energia e acesso. A presença de gesso não comprova suporte para fixação.',
      'Na foto, “Associar parede ou projeto” também oferece a frente dos projetos específicos. A calibração usa a largura inferior e a altura à esquerda desse mesmo alvo: os controles precisam corresponder a esses limites no mesmo plano. Superfícies em outra profundidade continuam sem escala confiável. Para medir cotas físicas, volte à coleta; as anotações da foto são referências estimadas.',
      'Após conferir instalação, interferências, comando/energia e manutenção, registre as decisões nas notas e marque “Conferi e registrei fixação…”. Mudar o forro ou o tipo de montagem pede nova conferência. A revisão do projeto específico considera seus próprios pontos e referências; não exige fechar a planta do cômodo.',
    ],
  },
  {
    id: 'modes',
    title: '04 · Medir',
    paragraphs: [
      'A tela Medir registra a coleta. No cômodo, use “Primeira parede”, acrescente paredes e aberturas e informe os ângulos; depois feche o perímetro ou finalize uma forma aberta, como L, U ou ambiente integrado. Pontos fora do percurso — pilar, instalações, acabamentos — ficam na lista ao lado.',
      'Cada ponto da lista aceita três leituras ou N/A. Dá para adicionar o elemento que aparecer. Parede avulsa, nicho, pia, cortina e persiana abrem só os campos daquele alvo, sem exigir o perímetro do cômodo.',
    ],
  },
  {
    id: 'ai',
    title: '05 · Sugestões por IA e privacidade',
    paragraphs: [
      'Em “Sugestões pelas fotos”, a IA pode analisar as fotos amplas, gerar croquis visuais e propor módulos para o roteiro. A análise não cria medidas em milímetros. Abra “Revisar sugestões”, marque somente o que deseja e aplique a seleção.',
      'A opção automática inicia a análise ao adicionar uma foto quando o serviço estiver disponível, mas ainda exige sua revisão antes de mudar o roteiro. Os croquis são referências visuais sem escala e podem omitir ou alterar detalhes.',
      'Antes do primeiro envio, a Central de privacidade pede consentimento para enviar as fotos selecionadas à xAI. É possível revogar o consentimento depois. Revogar impede novos usos; não apaga automaticamente material que já tenha sido enviado ao provedor.',
    ],
  },
  {
    id: 'navigation',
    title: '06 · Como navegar durante a coleta',
    paragraphs: [
      'Na tela Medir, o topo informa o progresso. No percurso do cômodo, use “Voltar à sequência”. Num ponto da lista, registre os campos e use “Voltar à lista” ou “Próxima da lista”.',
      'O desenho e o texto da etapa indicam onde apoiar a trena, qual referência usar e se as leituras são repetições ou posições diferentes. O botão “i” abre a explicação completa. As anotações da etapa são salvas junto com aquele ponto.',
      'Os estados concluído, parcial, pendente, N/A e recoletar ajudam a acompanhar o trabalho. “Ir à revisão” permite conferir o conjunto; “Voltar ao guia” retoma a coleta sem perder o que já foi salvo.',
    ],
  },
  {
    id: 'readings',
    title: '07 · Registrar medidas e três leituras',
    paragraphs: [
      'Digite a medida na unidade escolhida em Ajustes. Um número sem sufixo usa essa unidade; você também pode escrever mm, cm ou m. O app guarda o valor internamente em milímetros e mostra a unidade junto ao campo.',
      'Quando a etapa pede três leituras, siga o rótulo: Leitura 1/2/3 repete o mesmo ponto; Base/Meio/Alto ou Esquerda/Centro/Direita mede posições diferentes. Depois de preencher, o app salva o as-built, mínimo, máximo, dispersão e valor seguro.',
      'As-built é a média, ou a mediana quando há um valor claramente fora do conjunto. O mínimo legado é o menor valor controlante. Em ocupação (obstáculo), a referência conservadora é o máximo observado, mostrado ao lado desse mínimo. M02 e M03 estão fechados: corpo e projeção da coifa, corpo da geladeira, largura externa do quadro, dimensão externa da cuba e espessura de arremate da porta, da janela e do guarda-corpo usam esse máximo. O vão do fogão continua no mínimo. Se a diferença ultrapassar a tolerância, o app pede recoleta e o relatório da ocupação diz para não usar o mínimo. Isso não adiciona folga de fabricação ou instalação.',
      'Cota de projeto é opcional e serve para comparar projeto com as-built. Ela não entra no cálculo das três leituras. Use notas para registrar face, orientação, obstáculo ou condição que ajude outra pessoa a repetir a medição.',
    ],
  },
  {
    id: 'capture-tools',
    title: '08 · Trena, laser, voz e fotos da etapa',
    paragraphs: [
      'Você pode digitar as leituras manualmente. Quando disponível, o botão de voz preenche uma leitura após o consentimento do microfone; sempre confira o número reconhecido antes de confirmar. “Limpar última leitura” corrige a captura mais recente.',
      'A D9 Pro pode preencher leituras quando estiver conectada. Selecione a referência conferida no visor — traseira, dianteira ou tripé —, mantenha a trena imóvel e inicie “Medir pelo app”. O estado de conexão e de emissão aparece no próprio painel. Se algo divergir, cancele e repita.',
      'Em “Fotos desta etapa”, toque no “i” para ver a “Foto recomendada”: enquadramentos conforme o item (vista frontal e lateral para vãos, origem e destino para posições, instrumento para nível/prumo e vista inferior para pia). O indicador informa se não há foto, se a cobertura é parcial ou se a quantidade recomendada foi atingida. Ele orienta a evidência; não aprova a medida nem avalia a qualidade da imagem.',
      'Use a câmera ou a galeria para anexar evidências ao ponto atual. A foto é vinculada automaticamente à etapa aberta. Se você estiver documentando NÃO MEDIDO ou uma restrição da pia, o app preenche a referência com o nome da nova foto; confira o texto antes de registrar. Toque na miniatura para ampliar, baixar, anotar, cotar ou excluir.',
    ],
  },
  {
    id: 'pending',
    title: '09 · N/A, NÃO MEDIDO, refazer e pendências',
    paragraphs: [
      'Use N/A e depois “Não existe” somente quando o elemento realmente não estiver presente. “Medir depois” mantém uma pendência. “NÃO MEDIDO” indica que o item existe ou precisa ser verificado, mas o acesso impediu a leitura.',
      'Para NÃO MEDIDO, informe o motivo e identifique uma foto ou ponto que mostre a restrição. Não use zero ou uma estimativa para preencher uma medida inacessível. A pendência continua visível até que a medição seja feita.',
      '“Refazer” limpa a coleta daquele campo para uma nova tentativa. Aceitar uma dispersão registra conscientemente leituras acima da tolerância; use apenas quando a variação pertence à geometria real e está documentada. A Revisão reúne tudo que ainda exige ação.',
    ],
  },
  {
    id: 'axes',
    title: '10 · Eixos, origem e sentido das medidas',
    paragraphs: [
      WALL_FRONT_HELP,
      'Use faces acabadas como referência. Posição é a distância até uma borda, base ou centro indicado; dimensão é o tamanho da peça. Largura X, altura Y e profundidade Z não se tornam intercambiáveis ao mudar de vista.',
      'A regra esquerda → direita e baixo → cima acompanha a vista indicada. Cada parede tem seu próprio canto esquerdo, olhando de dentro. O zero da planta e o zero local de uma peça são referências distintas, identificadas no formulário; o app converte suas posições para o ambiente.',
    ],
  },
  {
    id: 'walls',
    title: '11 · Paredes, aberturas e vista frontal',
    paragraphs: [
      'Inicie o levantamento pela entrada e siga a numeração do percurso. O sentido anti-horário organiza as paredes; ele não define o lado de onde você mede. Mesmo com percurso horário ou parede inclinada, olhe cada parede de frente pelo interior para reconhecer esquerda e direita.',
      'Portas, janelas, painel elétrico, tomadas, interruptores, bancadas, rodapés e demais itens usam a parede à qual estão vinculados. Confira o nome da parede antes de coletar e use a vista frontal para conferir altura e posição lateral. Tomada e interruptor guardam o centro a partir do piso acabado e do canto esquerdo, mais largura, altura e profundidade da placa e o tipo de serviço. Medir a placa não desloca esse centro.',
      'A planta mostra a posição no ambiente; a vista frontal mostra a projeção sobre a parede selecionada. Afastamento em Z pode existir mesmo quando a peça aparece alinhada à parede na vista frontal.',
      'Portas, janelas e nichos são aberturas da parede. Registre posição, largura, altura, peitoril ou base e profundidade quando solicitados. As faces Int e Ext distinguem o lado interno e externo; não copie automaticamente uma medida de uma face para a outra. A área varrida pela folha sai da largura adotada quando o sentido é para dentro ou para fora; de correr não inventa percurso.',
    ],
  },
  {
    id: 'anchors',
    title: '12 · Borda, centro e referências alternativas',
    paragraphs: [
      'Leia os dois extremos da medida: de onde sai e até onde chega. Para um painel a 113 mm do canto esquerdo até sua borda esquerda, use X = 113 mm com referência esquerda e âncora borda esquerda. Se a largura for 300 mm, o centro estará a 263 mm; são medidas diferentes.',
      'Quando o formulário permitir, você pode medir desde a parede lateral direita ou desde o teto, e escolher borda, base, topo ou centro. O app converte para a referência da vista usando as dimensões medidas. Sem a dimensão necessária, a posição não deve ser tratada como resolvida.',
      'Trocar uma referência pode exigir recoletar a medida afetada. Não reaproveite o mesmo número como se borda, centro, piso e teto fossem equivalentes. Pontos de conexão e furos indicados como CENTRO devem ser medidos até o centro.',
    ],
  },
  {
    id: 'plan',
    title: '13 · Piso, teto, planta e diagonais',
    paragraphs: [
      PLAN_REFERENCE,
      'Piso e teto usam a orientação da planta indicada na tela. “Para cima do desenho” na planta é Z, não altura Y. Ao passar à vista frontal de uma parede, o app transforma a orientação; não copie um X global como X local de outra parede.',
      `${DIAGONAL_REFERENCE[1]} ${DIAGONAL_REFERENCE[2]}`,
      'Cada diagonal é a distância entre os dois cantos identificados, e não uma coordenada X, Y ou Z. Preserve esses extremos ao repetir a leitura. Em ambientes irregulares, siga os pontos e o desenho da etapa; não presuma que todo canto forma 90°.',
    ],
  },
  {
    id: 'levels',
    title: '14 · NPA, datum, alturas e desníveis',
    paragraphs: [
      'NPA é o nível do piso acabado. Datum é o nível de referência marcado para comparar alturas. Use o mesmo piso de referência do projeto nas cotas Y e identifique essa marca nas fotos e notas.',
      'Registre desníveis de piso, prumo da parede e variação do pé-direito nas etapas próprias. Um piso irregular não cria um novo zero Y a cada componente. Não misture uma leitura desde o piso local com outra desde um datum diferente sem registrar e converter a diferença.',
      'Altura até a base, até o topo e altura da própria peça são grandezas distintas. Em um rebaixo, registre também a face inferior e a referência de teto usadas. Os quatro cantos da face inferior têm alturas próprias: o mínimo e o máximo usam só os cantos medidos, e um canto ausente não vira zero nem copia a altura única. Z positivo avança para o ambiente; Z negativo indica embutimento na parede nos campos que o permitem.',
    ],
  },
  {
    id: 'shared',
    title: '15 · Elementos, volumes e superfícies',
    paragraphs: [
      'Cadastre uma única origem para o elemento e meça sua posição e volume ocupado. A geometria medida permite ao app mostrar seus efeitos nas outras paredes, no piso e no teto. Edite o elemento de origem para atualizar as vistas vinculadas; não crie cópias para representar cada contato.',
      'Exemplo: um rebaixamento de gesso acima da janela na Parede 2 também aparece na Parede 1 se o volume alcançar esse canto. Informe início e fim em X, altura do rebaixamento e avanço em Z. A profundidade determina quanto ele ocupa junto à parede lateral.',
      'A regra também vale para volumes de bancadas, shafts, rodapés e outros elementos com geometria compatível. Uma projeção visível não prova contato físico. Se faltarem medidas, orientação do ambiente ou posição, complete os dados antes de confiar na interferência.',
      'Trechos com alturas ou profundidades diferentes precisam ser identificados separadamente. Uma redução local do teto afeta somente a região que o elemento realmente ocupa.',
      'Medidas extras registram algo que não faz parte do roteiro. Dê um nome claro, associe à parede ou superfície correta e documente a referência. Na Revisão, agrupe o armário, o rebaixo ou a cortina como uma intervenção para planejar o volume.',
    ],
  },
  {
    id: 'sink',
    title: '16 · Conjunto da pia e vínculo com a parede',
    paragraphs: [
      SINK_REFERENCE_HELP,
      'Exemplo: pedra a X = 213 mm da esquerda da parede e componente a X local = 30 mm resultam em X na parede = 243 mm. Alterar a posição X da pedra desloca o conjunto; Y continua referido ao piso e Z à parede, sem somar a altura ou a profundidade da pedra.',
      'Colete pedra, cuba, acabamentos, instalações e apoios pelas etapas do conjunto. Cada mão francesa (MF-01, MF-02…), shaft, sifão, registro, conexão e espaço de acesso tem sua identificação e medidas. Numere apoios da esquerda para a direita.',
      'Registre a caixa ocupada real de cada componente: bordas em X, base e topo em Y, fundo e frente em Z. Meça os centros de furos e conexões separadamente; não presuma simetria. Espaço livre para acesso é uma medida própria, não um obstáculo.',
      'Use um conjunto por trecho reto de pedra. Em L ou U, vincule cada trecho à sua parede e documente a junção. Dados faltantes continuam pendentes; fotos não substituem medidas para um futuro armário de precisão.',
    ],
  },
  {
    id: 'stone',
    title: '17 · Pedra: frontão, guarnição, saia e cuba',
    paragraphs: [
      'Pedra: meça largura, profundidade, espessura real, posição na parede, alturas do topo à esquerda/centro/direita e face inferior. A altura da saia não é a espessura da pedra.',
      'Frontão: peça elevada junto à parede ou retorno lateral. Guarnição: arremate identificado no conjunto. Saia: faixa que desce na borda da pedra. Registre cada peça presente, sua posição, dimensões e foto identificada em “Acabamentos da pedra”.',
      'Um retorno lateral mantém os mesmos eixos do conjunto: sua espessura pode estar em X e seu comprimento em Z. Não gire mentalmente os eixos para chamar todo comprimento de X.',
      'Cuba: dimensões externas, internas e recorte da pedra são coletas diferentes. Um recorte encoberto não pode ser deduzido da borda externa da cuba. Registre a restrição quando não houver acesso.',
      'Sifão, shaft e mãos francesas: fotografe de frente e de lado com escala, meça o volume ocupado, os braços e posições acessíveis e descreva as restrições. O levantamento registra a condição observada, sem determinar capacidade estrutural.',
    ],
  },
  {
    id: 'photos',
    title: '18 · Fotos, desenhos Imagine e arquivos originais',
    paragraphs: [
      'Use fotos amplas para situar o ambiente e fotos de detalhe para identificar bordas, conexões e restrições. Inclua escala e identificação do ponto quando necessário. Vincule a imagem à parede ou etapa correta quando essa opção estiver disponível.',
      'Nas fotos amplas, os botões ← e → mudam a foto uma posição para a esquerda ou para a direita. Eles aparecem quando há pelo menos duas fotos; a seta do limite fica desabilitada. A ordem recomendada começa na entrada e segue em sentido anti-horário. O botão × remove a foto e ⋯ abre as opções de edição e organização.',
      'Toque uma miniatura para ampliar a foto ou o desenho Imagine. Use as setas para navegar, × ou Escape para fechar e “Baixar imagem” para salvar a imagem que está aberta. O download preserva o arquivo da imagem disponível na sessão. Em “Esta foto documenta”, escolha o ponto do roteiro que a foto amplia. “O cômodo inteiro” deixa a foto como visão geral. A cobertura da revisão conta a foto no ponto escolhido. Isso não cria medida.',
      'No editor de foto cotada, “Adicionar cota” lista as medidas já validadas do projeto ativo (nicho, parede, pia, cortina, persiana) e as demais medidas lineares do cômodo. O número vem da coleta, nunca dos pixels. Dá para colocar várias cotas na mesma foto; depois de confirmar uma, escolha outra medida e toque de novo em Adicionar cota. “Excluir cota” remove só a selecionada, sem apagar a medida nem a foto. Sem três leituras confirmadas a cota fica bloqueada; use “Coletar/validar medida” e volte à foto. Em “Vínculo, fundo e arquivos” você anota/calibra, troca o vínculo, gera croqui Imagine, guarda PNG/JPEG ou backup, e exclui foto ou croqui com confirmação. Se o download do aparelho não começar, use “Toque para guardar”.',
      'Croquis Imagine são apoio visual e podem omitir ou alterar detalhes. Mantenha o original como evidência. Recorte, rotação, lente, tons e marcas ficam salvos como edição separada e não reescrevem os pixels do arquivo importado.',
      'Em “Organizar esta foto”, marque favorita, escolha a capa ou exclua a foto dos próximos envios para a nuvem. A exclusão de envio não apaga cópias que já estejam no servidor. “Adicionar foto substituta” cria outra foto ligada à anterior para conferência; não sobrescreve o original.',
      'Ao excluir uma foto original que possui croquis, escolha se deseja manter ou excluir também os filhos. A decisão fica registrada para que uma sincronização antiga não faça a imagem apagada reaparecer. Excluir uma foto não apaga as leituras numéricas da etapa.',
    ],
  },
  {
    id: 'photo-editor',
    title: '19 · Editor, alinhamento e referência de imagens',
    paragraphs: [
      'Abra uma foto ou croqui, toque em “Anotar” e escolha uma ferramenta. No celular, deslize a barra Ferramentas horizontalmente para ver todos os botões. O botão amarelo indica a ferramenta ativa. Escreva antes no campo “Texto / rótulo / NÃO MEDIDO” quando quiser dar um nome à próxima marca.',
      'Mão serve para examinar a foto sem criar marca: arraste para mover, use dois dedos para ampliar ou reduzir e dê dois toques para alternar o zoom. Quando um Pino de ponto estiver ligado a uma calibração válida, a Mão também permite arrastá-lo para corrigir a posição.',
      'Pino de ponto cria uma marca com um toque. Em uma parede calibrada por quatro cantos, o app calcula uma posição X/Y estimada e mantém o ponto pendente de conferência. Sem plano válido, o pino continua sendo apenas uma indicação visual.',
      'Seta usa dois toques: início e ponta. Cota usa dois toques nas extremidades; com calibração válida, mostra uma distância estimada, e sem escala usa o texto informado ou “NÃO MEDIDO”. Caixa de vão usa dois cantos opostos para contornar uma porta, janela, nicho ou outra área retangular.',
      'Texto coloca o conteúdo do campo de rótulo no ponto tocado. Traço de parede liga dois pontos para destacar uma linha ou limite visível. Recortar usa dois cantos opostos, conserva o arquivo original e invalida a calibração anterior porque muda o enquadramento.',
      'Rotacionar 90° gira a vista, Inverter horizontal espelha a foto e Restaurar enquadramento remove rotação, espelho e recorte. Essas mudanças invalidam a calibração. Desfazer e Refazer percorrem as alterações da abertura atual; Exportar PNG salva uma cópia da aparência visível.',
      'Desfazer e Refazer atuam no histórico da abertura atual. Depois de fechar e retomar, use “Voltar ao original” para retornar ao nível zero persistente: enquadramento, rotação, espelho, lente, tons, alinhamento, calibração, anotações e pontos fotográficos são removidos. A foto original e as preferências de biblioteca são preservadas. Enquanto o editor ainda estiver aberto, esse reinício também pode ser desfeito.',
      'Antes de calibrar, escolha a parede no seletor. Calibrar rodapé pede dois toques: canto esquerdo e canto direito sobre a mesma linha. Usa o comprimento já medido da parede para estimar posições ao longo de X; não determina altura nem corrige perspectiva.',
      'Calibrar parede · 4 cantos exige largura e altura já medidas e validadas. Toque nesta ordem: inferior esquerdo, inferior direito, superior direito e superior esquerdo. O app calcula o plano X/Y e rejeita cantos cruzados ou degenerados. Alterar largura, altura, lente, recorte, rotação ou espelho invalida a calibração anterior.',
      'Pinos e cotas sobre um plano válido são estimativas da foto e ficam pendentes de aceite. Eles não preenchem automaticamente as três leituras de campo e não substituem laser ou trena. Sem calibração válida, a Cota é apenas um rótulo “NÃO MEDIDO” ou um texto informado por você.',
      'Em croquis Imagine, o grupo “Conferir croqui e original” junta a vista, a transparência e o alinhamento. O “i” desse grupo explica o passo a passo. “Lado a lado” mostra o original à esquerda e o croqui à direita. “Alinhar por 4 pares” pede o mesmo canto no original à esquerda e no croqui à direita, repetido quatro vezes. “Alinhar pelas calibrações” funciona quando as duas imagens têm quatro cantos válidos da mesma parede. “Aceitar como referência” só fica válido depois desse alinhamento e da parede ou projeto associado; grava a conferência visual e não altera milímetros. Mudar a parede, o alinhamento ou o enquadramento desfaz a aceitação.',
      'Organizar esta foto contém Favorita, Usar como capa, Excluir dos próximos envios para a nuvem e, quando disponível, Adicionar foto substituta. Favorita destaca a imagem; capa escolhe a representação do cômodo; excluir do sync afeta envios futuros; a substituta é adicionada como outra evidência e não sobrescreve o original.',
      '“Lente ultra-wide / tons HDR” oferece correção radial manual, exposição, sombras, realces e predefinições. Ajustar a lente invalida alinhamento e calibração porque muda a geometria da imagem. Os tons melhoram a leitura do arquivo disponível, mas não recuperam detalhes que já foram recortados pela câmera. “Restaurar lente e tons” remove somente esses ajustes; “Voltar ao original” zera toda a edição.',
      'Anotações e vínculos lista as marcas salvas, permite excluir cada uma e mostra conflitos entre versões sincronizadas quando existirem. Referência geométrica resume como X, Y, paredes e pontos fotográficos são interpretados. Concluir fecha o editor depois que as alterações foram salvas.',
    ],
  },
  {
    id: 'review',
    title: '20 · Revisar: conferir o levantamento',
    paragraphs: [
      'A tela Revisar está em quatro grupos: Conferência, Desenhos, Medidas e Exportar. Só o grupo aberto é o conteúdo principal; os outros continuam a um toque, sem varrer a página inteira.',
      'Conferência começa pelas pendências e pelo checklist do que falta. Toque em um item para voltar ao ponto correspondente no guia. A completude de ofício mostra informações necessárias para planejar, como origem, estado da obra e evidências vinculadas. **Falta** (vermelho) é só o obrigatório. No catálogo do cômodo, **Atenção** (amarelo) é recomendável. Em parede ou nicho, o recomendável vazio — diagonais de esquadro e a terceira estação de amostragem — aparece como **Recomendável**.',
      'Todas as seções da aba Revisar (Pendências, Alertas, Cobertura fotográfica e seus subgrupos, Achados e recomendações técnicas, O que falta e blocos de Desenhos, Medidas e Exportar) abrem recolhidas por padrão com contador e resumo no cabeçalho, preservando a seção aberta durante ações internas e isolando o botão i. Cobertura fotográfica separa restrições sem prova, vistas recomendadas e etapas já cobertas. Toque numa linha para retornar diretamente à coleta. Fotos novas recebem o nome da etapa como legenda, facilitando a conferência e a exportação. Essa cobertura organiza evidências; ela não valida a medida nem substitui as três leituras.',
      'Em Medidas, a tabela compara projeto, as-built, diferença, três leituras, dispersão, seguro, instrumento e status. A auditoria procura inconsistências e corrige somente casos seguros; avisos continuam visíveis para sua decisão.',
      'Confira também elementos, interferências, esquadro dos vãos, desnível do piso, prumo da parede e inclinação do teto. O resíduo da grade é o afastamento ao plano calculado e não substitui o pico a pico cru nem o prumo. O grau A, B, C ou D só aparece quando a incerteza combinada do modelo nomeado foi avaliada; confiança da IA de escopo não dá esse grau. “Nova versão do levantamento” preserva o histórico e abre uma revisão identificada para uma nova visita.',
    ],
  },
  {
    id: 'drawings',
    title: '21 · Planta, elevações, intervenções e lista de corte',
    paragraphs: [
      'No grupo Desenhos, a planta 2D, a vista frontal e a vista de perfil aparecem no levantamento completo e em projeto focado (nicho, parede, pia, cortina, persiana). Com comprimento já medido a planta desenha essa geometria — inclusive 1 parede ou recorte. Empty só se faltar o eixo daquela vista; o app não inventa milímetros nem hospedagem de vão. M04 está fechado: uma cadeia partida não assume junta na origem. A parede 4 medida, com as paredes 2 e 3 ausentes, não parte do mesmo canto da parede 1.',
      'A planta 2D vem do as-built (retângulo, "L", polilinha ou envelope L×P do alvo) e marca o piso. A vista frontal é comprimento × altura, com piso, parede e teto nomeados. A vista de perfil é altura × profundidade Z medida (vão/nicho/projeto ou o eixo perpendicular do cômodo), com a mesma leitura de superfícies. Porta ou janela sem parede anfitriã não é posicionada.',
      'Interferências sinalizam volumes que se encontram segundo os dados disponíveis. Elas ajudam a conferir o levantamento, mas não substituem a avaliação técnica da obra. O esquadro compara diagonais de vãos quando os pontos necessários foram medidos.',
      'Intervenções agrupam um armário, rebaixo ou cortina para planejar a instalação. A partir delas, o app pode preparar lista de corte e fichas de instalação. Revise medidas, material, espessura e fita de borda antes de usar esses resultados.',
    ],
  },
  {
    id: 'exports',
    title: '22 · Relatórios, arquivos e exportações',
    paragraphs: [
      '“Relatório ilustrado (PDF)” monta uma versão para leitura, com opções de fotos, planta, lista de corte, fichas de instalação e assinatura informal. O navegador abre a impressão; escolha “Salvar como PDF”. A assinatura visual não é uma assinatura digital certificada.',
      'Em Exportação avançada, “Relatório legível” gera texto para pessoas, CSV abre em planilhas, CAD/BIM texto e JSON fornecem dados técnicos, e DXF R12 gera a planta em LINE (mm) mais a lista TEXT de cotas. “Copiar exportação” leva o texto para a área de transferência.',
      '“Baixar pacote do levantamento (ZIP)” reúne todos os formatos avançados. “Baixar formato selecionado” salva apenas o arquivo escolhido. No Android, os arquivos ficam em Downloads e podem ser compartilhados. “Exportar PNG” dentro do editor salva a imagem visível. O arquivo de sessão serve para continuar o trabalho depois; ele é diferente dos formatos de relatório e CAD/BIM.',
    ],
  },
  {
    id: 'data',
    title: '23 · Salvar, importar, sincronizar e recuperar',
    paragraphs: [
      'O app salva automaticamente neste navegador. O índice e os dados do cômodo ficam no armazenamento local; originais e versões das fotos de medição ficam numa área própria para arquivos maiores. “Exportar sessão” baixa o cômodo atual em JSON; por padrão, sem mídia. Escolha a opção com mídia quando precisar transportar também fotos e croquis. Na importação, “Criar novo” preserva o atual, “Substituir” exige o mesmo ID e “Mesclar” combina os dados mostrando um resumo.',
      'Em Ajustes → Dados e backup, “Baixar backup” reúne todos os ambientes. Marque “Incluir fotos” somente quando necessário, pois o arquivo cresce. “Restaurar backup” adiciona cópias novas. A Central de recuperação guarda snapshots leves antes de ações destrutivas e permite comparar e restaurar sem sobrescrever silenciosamente o atual.',
      'No Sync Atlas, informe o token, confira o status e escolha o ambiente remoto. “Enviar ambiente ativo” publica a versão atual; “Puxar como novo” cria outra cópia; “Puxar e mesclar” combina com o ativo. A opção de fotos controla o envio da mídia. Offline, as alterações permanecem neste aparelho até haver conexão.',
      'O medidor de armazenamento avisa quando o navegador está perto do limite. Bibliotecas grandes de fotos podem exceder a quota; faça backups regulares. “Reindexar biblioteca” reconstrói a lista quando os ambientes existem, mas não aparecem corretamente.',
    ],
  },
  {
    id: 'settings',
    title: '24 · Ajustes, tela e limpeza de dados',
    paragraphs: [
      'Em Ajustes, escolha unidade, arredondamento, separador decimal, ordem das dimensões e tolerância entre leituras. Para marcenaria, informe espessura da chapa e da fita de borda. Essas opções afetam exibição e cálculos futuros; confirme os valores antes de exportar.',
      '“Modo experiente” oculta parte da explicação didática durante a coleta. “Manter tela acesa” tenta evitar que o aparelho bloqueie no campo. “Modo sol” aumenta contraste e tamanho do texto para uso sob luz forte.',
      'A Central de privacidade permite revogar consentimentos de IA e voz. “Limpar todos os dados locais” remove a biblioteca deste navegador; faça um backup antes se quiser conservar os levantamentos. O idioma e a formatação escolhidos alteram os rótulos e números exibidos, sem mudar o valor físico armazenado.',
    ],
  },
];

const EN_TOPICS = {
  overview: [
    'Start here: what the app does',
    'Asbuildo organizes a survey into three screens. Scope identifies the site and what to measure. Measure records readings, photos and notes. Review groups checks, drawings, measurements and exports.',
    'Create or open a room, add overview photos, choose a survey profile, follow the collection route and resolve pending items before exporting. The app saves progress in this browser.',
    'Use Projects to switch properties or rooms, Settings to configure the app and ? for help. The “i” buttons explain individual fields. Use the three stage indicators to return to an unlocked screen.',
  ],
  library: [
    'Properties, rooms and library',
    'A property groups a client’s rooms. A room is the physical location. Each room can contain several survey projects, such as a wardrobe niche, TV wall, under-sink cabinet, curtain, blind or full survey. Each project has its own name and readings.',
    'In Projects and rooms, choose New property to create a group or New room to start a survey. Opening a saved item restores its data. Renaming changes its identification. Deleting a room preserves its property. Back up important surveys.',
    'Creating a room keeps the current one in the library. Full-room collection follows walls and angles. A focused survey records three readings or N/A for each point on its target and can proceed without the room perimeter.',
    'Under Site scope, choose Whole property survey to work without separate rooms. This option does not combine existing rooms or calculate one plan from them. Keep rooms separate for room-by-room detail.',
    'Choose the project objective at creation, including for the first project. A different objective needs a new project. Open, archive and restore individual projects under Projects at this site or in the property library. Archiving preserves its data and the other projects.',
    'Overview photos and room geometry are shared. Focused readings use project-specific IDs. Open the full survey to correct shared measurements, then check them again in each focused project. Acknowledging the shared measurements records the current state. JSON backups include every project. Measurement exports follow the active project.',
  ],
  scope: [
    'Scope: prepare the survey',
    'Identify the surveyor, property and site scope, then name the site and add its evidence. For a single room, choose a project objective under Projects at this site. Without a focused project, the main button opens the full survey. A wardrobe niche does not by itself confirm a wall opening. For a whole property, choose separate rooms or one continuous plan. The queue preserves existing rooms. Continue measuring stays at the bottom. Open Adjust later for documents, notes, profiles and AI. Add floor thickness after selecting an unfinished floor, use − and + for obstacles, and mark pending finishes. In Survey document, identify the visit as preliminary, check or final.',
    'Add one to five overview photos, starting at the entrance and moving counterclockwise if possible. Photos document the setting and can support suggestions. The site name and required evidence unlock collection.',
    'Choose an initial profile, such as Essential, Kitchen, Bathroom, Drywall or Curtains. Adjust modules and quantities to add, omit or repeat items. Save as a profile to reuse the combination in another room.',
    'The Scope sketch explains wall numbering. Review the summary and choose Continue measuring to start collecting the geometry.',
    'A focused target has its own route. A confirmed wall opening needs its back depth. Cabinet niches in front of a wall do not. Surface regularity still matters. A 3×3 grid and diagonals are measurement methods. Include skirting that will remain and interfere. A column reaching an upper joint needs heights at that joint, including when the panel top is free. Record the actual height of each width station and the horizontal position of each height station. An affected electrical point needs its position, plate and known or unidentified function. Stale readings and N/A on critical fields do not complete the work. Under a sink, record clearance, underside, bowl, trap, pipes, supports and maintenance access. Take three real readings at each point.',
    'For curtains and blinds, measure width, ceiling height, openings, indicated depths, existing mounting, offsets and retraction. Count obstacles such as TV panels, air conditioners, handles and furniture. Start at the finished floor and left edge when facing the target. Record positions, width, height, projection and the swing of leaves.',
    'In Ceiling and curtain recess, choose unchecked, no suspended ceiling, a ceiling without a recess, an existing recess or a future recess. For an existing recess, measure floor to underside and clear dimensions at several stations. Note the accessible structural ceiling. Record future dimensions as PLANNED in the notes and verify after construction. Check inside, outside or ceiling mounting, reinforcement, control or motor, power and access. Plasterboard alone does not confirm mounting support.',
    'Associate wall or project also offers the front of each focused project. Calibrate using its bottom width and left height on the same plane. Surfaces at another depth remain unscaled. Return to field collection for physical dimensions.',
    'Check mounting, interference, control, power and maintenance, record the conclusions and acknowledge the mounting check. Changes to the ceiling or mounting require a new check. Focused review uses its own points and references and does not require a closed room plan.',
  ],
  modes: [
    'Measure',
    'Start with First wall, add walls and openings and enter their angles. Close the perimeter or finish an open plan such as an L, U or integrated room. Use the side list for columns, services and finishes off the route.',
    'Each listed point accepts three readings or N/A. Add elements as you encounter them. A standalone wall, niche, sink, curtain or blind opens only the fields for that target without requiring the room perimeter.',
  ],
  ai: [
    'AI suggestions and privacy',
    'Photo suggestions can analyze overview photos, generate sketches and suggest profile modules. Analysis does not create measurements. Open Review suggestions, select the items you want and apply them.',
    'Automatic analysis can start when a photo is added and the service is available. Review suggestions before changing the profile. Sketches are unscaled and can omit or alter details.',
    'The Privacy center requests consent before sending selected photos to xAI. You can revoke consent to prevent future use. Revocation does not delete material already sent to the provider.',
  ],
  navigation: [
    'Navigate during collection',
    'The top of Measure shows progress. Choose Back to sequence on the room route, or Back to list and Next in list while measuring a listed point.',
    'The drawing and instructions show where to place the tool, which reference to use and whether readings are repeated or taken at different positions. Tap “i” for the full explanation. Notes are saved with the point.',
    'Complete, partial, pending, N/A and recollect indicate progress. Go to review to check the whole survey and Back to guide to resume saved work.',
  ],
  readings: [
    'Record measurements and three readings',
    'Enter readings in the unit chosen in Settings or append mm, cm or m. The app stores the physical value in millimeters and shows the display unit beside the field.',
    'Follow the reading labels. Reading 1/2/3 repeats the same point. Bottom/Middle/Top or Left/Center/Right samples different positions. The app saves as-built, minimum, maximum, spread and safe value.',
    'The as-built value is the mean, or the median for a clear outlier. For obstacles, use the maximum observed value for conservative occupancy. This covers hood body and projection, fridge body, panel outer width, bowl outer dimension and door, window and railing trim thickness. Stove clearance still uses the minimum. Excessive spread requires new readings. These values do not add fabrication or installation clearance.',
    'A design dimension is optional and compares intended and measured values. It does not enter the three-reading calculation. Record the face, orientation, obstacle or conditions needed to reproduce the reading.',
  ],
  'capture-tools': [
    'Tape, laser, voice and step photos',
    'Type readings or use voice entry where available, after microphone consent. Check the recognized number before confirming. Clear last reading corrects the most recent entry.',
    'The connected D9 Pro can fill readings. Set the reference shown on its display to Rear, Front or Tripod, hold the meter still and start Measure from app. Check the connection and emission status on the panel. Cancel and repeat if they differ.',
    'Under Step photos, tap “i” for recommended views. Typical views are front and side for openings, origin and target for positions, the instrument for level or plumb, and underneath a sink. The indicator describes coverage. It does not approve the measurement or assess photo quality.',
    'Add evidence from the camera or gallery. Images attach to the current step. For NOT MEASURED or a sink restriction, check the reference filled from the new photo name. Open a thumbnail to zoom, download, annotate, add dimensions or delete.',
  ],
  pending: [
    'N/A, not measured, redo and pending items',
    'Use N/A and Not present only for absent elements. Measure later leaves a pending item. NOT MEASURED records an existing or required item where access prevented collection.',
    'Give a reason and identify a photo or point that shows the restriction. Leave inaccessible measurements pending until they can be measured.',
    'Redo clears that field for another attempt. Accepting a spread records a deliberate exception for real, documented geometry. Review lists remaining actions.',
  ],
  axes: [
    'Axes, origin and measurement direction',
    'Look at each wall from inside the room. Its left edge, finished floor and face define its local reference.',
    'Use finished faces. A position locates an edge, base or center. A dimension describes size. X is width, Y is height and Z is depth.',
    'Follow left to right and bottom to top in the indicated view. The plan origin and a component’s local origin are distinct. The app converts local references to room coordinates.',
  ],
  walls: [
    'Walls, openings and the front view',
    'Start at the entrance and follow the route numbering. Regardless of clockwise or counterclockwise travel, face each wall from inside to identify left and right.',
    'Check the host wall for doors, windows, electrical panels, outlets, switches, counters and skirting. Use the front view to check height and lateral position. Outlets and switches use their center from the left corner and finished floor, plus plate width, height, depth and service. Measuring the plate preserves the center.',
    'The plan shows position in the room. The front view shows projection onto a selected wall. An item can still have a Z offset even if it looks aligned in front view.',
    'Record opening position, width, height, sill or base and depth as requested. Internal and external faces have separate readings. A hinged opening uses its chosen width and swing direction. A sliding leaf has no swing arc.',
  ],
  anchors: [
    'Edges, centers and alternate references',
    'Read both measurement endpoints. A panel whose left edge is 113 mm from the left corner has X = 113 mm at its left-edge anchor. If it is 300 mm wide, its center is at 263 mm.',
    'Where allowed, measure from the right wall or ceiling and choose an edge, base, top or center. Conversion needs the related reference dimensions to be measured.',
    'Changing an anchor can require new readings. A reading to an edge, center, floor or ceiling is specific to that endpoint. Measure holes and connections marked CENTER to their center.',
  ],
  plan: [
    'Floor, ceiling, plan and diagonals',
    'Follow the plan reference and corner labels on the drawing.',
    'Up on the floor or ceiling plan is the Z direction. Y measures height. A wall’s front view has its own local axis, which the app converts from the room orientation.',
    'Identify the corner pair on the drawing before measuring each diagonal. Use the same endpoints on repeat readings.',
    'A diagonal is the distance between two labeled corners. In irregular rooms, follow each step’s endpoints without assuming a right angle.',
  ],
  levels: [
    'Finished floor, datum, heights and level differences',
    'NPA is the finished-floor level. The datum is the marked reference for comparing heights. Use the project’s common floor reference for Y and identify it in photos and notes.',
    'Record floor variation, wall plumb and ceiling height variation in their own steps. Use one Y datum even on an irregular floor. When using a different local level, record and convert the difference.',
    'Height to base, height to top and component height are separate values. For a soffit, record its underside and the ceiling reference. Compare measured underside corners only. Positive Z goes into the room. Negative Z indicates recess into the wall where supported.',
  ],
  shared: [
    'Elements, volumes and surfaces',
    'Create one source element, then measure its position and occupied volume. The app projects its effects onto other surfaces. Edit the source instead of duplicating the element for each contact.',
    'A soffit over a window on Wall 2 can appear on Wall 1 where its volume reaches the corner. Record the X endpoints, drop height and Z projection.',
    'Counters, shafts and skirting follow the same rule when their geometry is available. A visible projection alone does not establish contact. Complete the dimensions and position before relying on interference results.',
    'Record sections with different heights or depths separately. A local ceiling drop affects the area occupied by the element.',
    'Use extra measurements for items outside the profile. Name the item, select its surface and document the reference. In Review, group work such as a cabinet, soffit or curtain as an intervention.',
  ],
  sink: [
    'Sink assembly and its wall reference',
    'The worktop has a wall position. Each component has a local X from the worktop origin, Y from the finished floor and Z from the wall face.',
    'If the worktop starts at wall X = 213 mm and the component local X is 30 mm, its wall X is 243 mm. Moving the worktop X moves the assembly laterally. Y and Z retain their floor and wall references.',
    'Collect the worktop, bowl, finishes, services and supports in the assembly steps. Identify and measure each bracket (MF-01, MF-02 and so on), shaft, trap, valve, connection and access area. Number supports left to right.',
    'Record the actual occupied envelope: edges in X, bottom and top in Y, rear and front in Z. Measure hole and connection centers separately. Record maintenance clearance separately from obstacles.',
    'Use one assembly per straight run. For an L or U, link each run to its wall and document the joint. Keep missing values pending and collect physical readings for precision cabinetry.',
  ],
  stone: [
    'Worktop, backsplash, trim, apron and bowl',
    'Measure worktop width, depth, actual thickness, wall position, top heights at left/center/right and underside. Record apron height separately from slab thickness.',
    'A backsplash is an elevated piece against the wall or a return. Trim finishes an edge. An apron drops below the worktop edge. Record each present piece, its position, dimensions and a labeled photo.',
    'A side return still uses the assembly axes. Its thickness can be along X and its length along Z.',
    'Collect bowl outer and inner dimensions and the worktop cutout separately. Record a restriction if the bowl hides the cutout.',
    'Photograph traps, shafts and brackets with scale in front and side views. Measure the occupied envelope, arms and accessible positions. Record the observed condition without assigning structural capacity.',
  ],
  photos: [
    'Photos, Imagine sketches and original files',
    'Use overview photos for context and detail photos for edges, connections and restrictions. Include scale and identify the point when needed. Link the image to its wall or step.',
    'Use ← and → to move an overview photo one position. Start at the entrance and follow a counterclockwise order. × removes the photo and ⋯ opens editing and organization.',
    'Tap a thumbnail to enlarge a photo or sketch. Use the arrows to navigate, × or Escape to close and Download image to save the displayed file. Under This photo documents, choose a step or the whole room. This affects evidence coverage without recording a reading.',
    'Add dimension lists validated linear measurements for the active project and room. Values come from field readings. Confirm each dimension to add more. Delete dimension preserves the reading and photo. With missing readings, choose Collect or validate measurement. Under Links, background and files, edit or calibrate, relink, generate an Imagine sketch, save PNG/JPEG or a backup, and confirm photo or sketch deletion. If a download does not start, use Tap to save.',
    'Imagine sketches can omit or alter details. Keep the original as evidence. Cropping, rotation, lens and tone adjustments and annotations are stored separately from the imported pixels.',
    'Under Organize photo, mark a favorite, select the cover or exclude a photo from future uploads. Excluding uploads preserves copies already on the server. Add replacement photo creates another linked image and preserves the original.',
    'When deleting an original with sketches, choose whether to keep or delete its derivatives. A saved deletion prevents stale sync from restoring deleted files. Step readings remain available.',
  ],
  'photo-editor': [
    'Editor, alignment and image references',
    'Open a photo or sketch and choose Annotate. On mobile, swipe across Tools to see all controls. Yellow indicates the active tool. Fill Text / label / NOT MEASURED before placing a named mark.',
    'Use Pan to move the image, pinch to zoom and double-tap to toggle zoom. Pan can also reposition a point pin linked to a valid calibration.',
    'A point pin uses one tap. Four-corner wall calibration estimates its X/Y location, pending review. Without that plane the pin is a visual marker.',
    'Arrow uses a start and end tap. Dimension uses two endpoints and shows an estimate with valid calibration or a label without scale. Opening box uses opposite corners to outline a rectangle.',
    'Text uses the label at the tapped point. Wall line connects two points. Crop uses opposite corners and preserves the original, while invalidating the previous calibration.',
    'Rotate 90°, Mirror horizontally and Reset framing change the view and invalidate calibration. Undo and Redo work within the current editor session. Export PNG saves a copy of the visible result.',
    'After reopening the editor, Reset to original clears saved crop, rotation, mirroring, lens and tone adjustments, alignment, calibration, marks and photo points. The original image and library preferences are preserved. The reset can be undone while the editor remains open.',
    'Choose the wall before calibration. Calibrate skirting uses two points on the same line at the left and right corners. It estimates X using measured wall length and does not establish height or perspective.',
    'Four-corner calibration requires validated width and height. Tap bottom left, bottom right, top right and top left. Crossed or degenerate corners are rejected. Changes to dimensions, lens or framing invalidate calibration.',
    'Pins and dimensions on a calibrated plane remain photo estimates pending acceptance. They do not fill the three field readings. Without calibration, dimensions show a supplied label or NOT MEASURED.',
    'Under Check sketch and original, compare side by side, adjust transparency or align by tapping four matching point pairs. Alignment from calibrations uses four valid corners of the same wall in both images. Accept as reference after alignment and association. This records a visual check and does not change dimensions. Changes to wall, alignment or framing require a new check.',
    'Use Organize photo to mark favorites, set the cover, exclude future uploads or add a linked replacement without overwriting the original.',
    'Ultra-wide lens / HDR tones provides radial correction, exposure, shadows, highlights and presets. Lens changes invalidate alignment and calibration. Tone controls cannot recover clipped detail. Reset lens and tones clears those adjustments. Reset to original clears all edits.',
    'Annotations and links lists saved marks, supports removal and shows sync conflicts. Geometric reference explains the axes, walls and photo points. Choose Done after saving.',
  ],
  review: [
    'Review the survey',
    'Review has four groups: Checks, Drawings, Measurements and Export. Switch to the group you need.',
    'Open a pending item to return to its collection step. The trade checklist covers planning evidence such as origin and site condition. Missing in red denotes a required item. Yellow denotes recommended checks. A focused wall or niche can recommend squareness diagonals and the third sampling station.',
    'Review sections start collapsed and show counts and summaries. Open sections stay open during actions. Photo coverage distinguishes undocumented restrictions, recommended views and covered steps. Select a row to revisit it. New photos use the step name as their caption. Coverage organizes evidence without validating readings.',
    'The measurements table compares design, as-built, difference, readings, spread, safe value, instrument and status. Audit fixes safe cases and leaves other alerts for review.',
    'Check interference, openings, floor level, plumb and ceiling slope. A grid residual measures deviation from the fitted plane. It is separate from raw peak-to-peak and plumb. Grades A to D require combined uncertainty from the named model. New survey revision preserves history and opens a draft for editing.',
  ],
  drawings: [
    'Plan, elevations, interventions and cut list',
    'Drawings offers plan, front and side views for full and focused projects. Measured spans are drawn even for a single wall. The view remains empty when its axis is missing. A disconnected wall segment does not start at the first wall’s origin.',
    'The 2D plan shows the measured shape and floor. Front views show length and height. Side views show height and measured Z depth. Openings need a host wall to be placed.',
    'Interference flags overlapping volumes from available data. Use it during technical review. Opening squareness compares measured diagonals.',
    'Interventions group work such as cabinets, soffits or curtains for installation planning. Review dimensions, material, thickness and edge banding before using a cut list or installation sheet.',
  ],
  exports: [
    'Reports, files and exports',
    'Illustrated report (PDF) can include photos, plans, cut lists, installation sheets and an informal signature. Use Save as PDF in the print dialog. The visual signature is not a certified digital signature.',
    'Advanced exports include a human-readable report, spreadsheet CSV, CAD/BIM text and JSON and an R12 DXF with plan lines in millimeters and dimension text. Copy export sends text to the clipboard.',
    'Download survey package (ZIP) includes the advanced formats. Download selected format saves one file. Android saves shared files in Downloads. Export PNG in the editor saves the visible image. Use the session file to resume work.',
  ],
  data: [
    'Save, import, sync and recover',
    'The app automatically saves room data in this browser and stores measurement photo files separately. Export session downloads JSON without media by default. Include media to move photos and sketches too. Import as New preserves the current room. Replace requires the same ID. Merge combines records and shows a summary.',
    'Download backup in Settings includes all rooms. Select Include photos when needed. Restore backup creates new copies. The Recovery center keeps light snapshots and allows comparison and recovery without silently overwriting the current room.',
    'In Atlas Sync, enter the token, check status and choose the remote room. Send active room publishes the current version. Pull as new creates a copy, and Pull and merge combines it with the active room. Photo sync is optional. Offline changes stay on this device until it reconnects.',
    'The storage meter shows quota pressure. Back up large libraries regularly. Reindex library rebuilds the list when existing rooms are missing from it.',
  ],
  settings: [
    'Settings, display and clearing data',
    'Choose units, rounding, decimal separator, dimension order and reading tolerance. For cabinetry, set sheet and edge band thickness. Check these settings before exporting.',
    'Experienced mode hides some collection guidance. Keep screen on helps prevent screen lock. Sun mode increases contrast and text size for bright conditions.',
    'The Privacy center lets you revoke AI and voice consent. Clear all local data removes this browser’s library. Back up surveys you want to keep. Language and formatting change the display while stored physical values stay the same.',
  ],
};

const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char]
  );
const searchable = (value) =>
  String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Render topics on demand; measurements use the same reference text as the collection UI. */
export function renderHelpContent(host, locale = 'pt-BR') {
  if (!host) return;
  host.innerHTML = `<div class="help-axis-card" aria-label="${escapeHtml(uiText('Resumo dos eixos', 'Axis summary', locale))}">
    <span><strong>X →</strong> ${escapeHtml(uiText('Lateral', 'Horizontal', locale))}</span><span><strong>Y ↑</strong> ${escapeHtml(uiText('Altura', 'Height', locale))}</span><span><strong>Z</strong> ${escapeHtml(uiText('Profundidade', 'Depth', locale))}</span>
    <p>${escapeHtml(uiText('Na parede: esquerda · piso · face acabada. Na planta: canto inferior esquerdo, X/Z.', 'On a wall: left · floor · finished face. On plan: bottom-left corner, X/Z.', locale))}</p>
  </div>
  <label for="help-search">${escapeHtml(uiText('Buscar na ajuda', 'Search help', locale))}</label>
  <div class="help-search-row"><input id="help-search" type="search" placeholder="${escapeHtml(uiText('Ex.: começar, roteiro, laser, foto, backup', 'E.g.: start, profile, laser, photo, backup', locale))}" autocomplete="off" aria-controls="help-topics" />
    <button id="help-search-clear" class="secondary" type="button" hidden>${escapeHtml(uiText('Limpar', 'Clear', locale))}</button></div>
  <p id="help-search-status" class="help-search-status" role="status" aria-live="polite"></p>
  <div id="help-topics">${TOPICS.map((topic, index) => {
    const [title, ...paragraphs] =
      locale === 'en-US'
        ? [topic.title.slice(0, 5) + EN_TOPICS[topic.id][0], ...EN_TOPICS[topic.id].slice(1)]
        : [topic.title, ...topic.paragraphs];
    return `<details class="help-topic" id="help-topic-${topic.id}" ${index === 0 ? 'open' : ''}>
    <summary>${escapeHtml(systemText(title, locale))}</summary><div class="help-topic-body">${paragraphs.map((p) => `<p>${escapeHtml(systemText(p, locale))}</p>`).join('')}</div>
  </details>`;
  }).join('')}
  <details class="help-topic" id="help-topic-glossary"><summary>${escapeHtml(uiText('25 · Glossário: palavras usadas no app', '25 · Glossary: terms used in the app', locale))}</summary>
    <div id="glossary-help" class="help-topic-body">${buildGlossaryHtml({ locale })}</div></details></div>`;
  const input = host.querySelector('#help-search');
  const clear = host.querySelector('#help-search-clear');
  const status = host.querySelector('#help-search-status');
  const topics = [...host.querySelectorAll('.help-topic')];
  /** @type {boolean[]|null} */
  let beforeSearch = null;
  const update = () => {
    const words = searchable(input.value).trim().split(/\s+/).filter(Boolean);
    if (words.length && !beforeSearch) beforeSearch = topics.map((topic) => topic.open);
    let count = 0;
    topics.forEach((topic, index) => {
      const matches = words.every((word) => searchable(topic.textContent).includes(word));
      topic.hidden = !matches;
      if (matches) count += 1;
      if (words.length) topic.open = matches;
      else if (beforeSearch) topic.open = beforeSearch[index];
    });
    if (!words.length) beforeSearch = null;
    clear.hidden = !input.value;
    status.textContent = words.length
      ? count
        ? uiText(
            `${count} de ${topics.length} tópicos encontrados.`,
            `${count} of ${topics.length} topics found.`,
            locale
          )
        : uiText(
            'Nenhum tópico encontrado. Tente “começar”, “medir”, “foto” ou “backup”.',
            'No topics found. Try “start”, “measure”, “photo”, or “backup”.',
            locale
          )
      : uiText(
          `${topics.length} tópicos · Abra um título para consultar.`,
          `${topics.length} topics · Open a heading to read.`,
          locale
        );
  };
  input.addEventListener('input', update);
  clear.addEventListener('click', () => {
    input.value = '';
    update();
    input.focus();
  });
  update();
}
