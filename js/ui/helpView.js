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
  <div id="help-topics">${TOPICS.map(
    (
      topic,
      index
    ) => `<details class="help-topic" id="help-topic-${topic.id}" ${index === 0 ? 'open' : ''}>
    <summary>${escapeHtml(systemText(topic.title, locale))}</summary><div class="help-topic-body">${topic.paragraphs.map((p) => `<p>${escapeHtml(systemText(p, locale))}</p>`).join('')}</div>
  </details>`
  ).join('')}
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
