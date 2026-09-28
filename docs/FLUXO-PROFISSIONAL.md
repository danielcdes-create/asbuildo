# Fluxo profissional: coleta e conferência

A coleta mantém paredes, aberturas e acabamentos no contexto da parede. Ao confirmar uma edição aberta pelo cartão ou pela conferência, o aplicativo retorna à parede correspondente. A altura de referência retorna ao resumo do ambiente.

## Uso

1. Meça a altura de referência do ambiente; paredes diferentes podem ter altura própria.
2. Meça uma parede e registre os elementos existentes nela.
3. Em rebaixos, registre início, fim, queda, profundidade e os quatro cantos da face inferior. Todas as cotas podem ser corrigidas no cartão. Tomada, interruptor e registro pedem primeiro X, Y e Z; largura, altura e profundidade entram em Medir tamanho.
4. Em novos rodapés, registre início, fim, altura e projeção, usando o início da parede como origem das duas posições. Zero é válido para um trecho que começa na origem.
5. Confira a elevação da parede. Portas interrompem o rodapé desenhado quando suas posições e larguras foram medidas.
6. Termine o percurso como fechado ou aberto e abra “Conferir antes de entregar”. Cada medida pendente abre sua coleta. O botão de revisão usa a revisão e os exportadores existentes.

Durante a edição de uma parede, fotos gerais e outras medidas do ambiente ficam no resumo, evitando misturar tarefas.

## Compatibilidade e limites

- Dados anteriores são preservados. Rodapés antigos sem posições continuam nas tabelas; o aplicativo não inventa sua extensão no desenho.
- O rodapé possui um intervalo por parede, descontando portas medidas na elevação. Vários trechos separados por outras causas ainda exigem extensão do modelo.
- O rebaixo existente representa um intervalo na face da parede; não modela um teto arbitrário em 3D.
- A conferência lista medidas do escopo atual e não certifica completude geométrica. A revisão mantém seus avisos e verificações. Rodapés com posições invertidas ou fora da parede geram aviso e não são desenhados.

## Verificação

Testes de regressão cobrem retorno à parede, posições de rodapé no reload, compatibilidade com dados anteriores, cotas no CSV e posições inválidas. O teste de navegador percorre referência, parede, rebaixo, rodapé parcial, correção e revisão em 390 × 844.

## Elevação e conferência de elementos

- A elevação identifica os elementos por números e lista suas cotas, inclusive pendências de posicionamento e conflitos. O desenho não recorta uma abertura para fazê-la caber na parede.
- Rebaixo de gesso: região destacada, início, fim, queda, profundidade e os quatro cantos da face inferior. A altura piso–gesso é calculada. Medidas inválidas geram aviso, sem ajuste automático.
- Janela: piso ao topo do peitoril (base do vão), altura e largura do vão. O espaço entre topo do vão e teto/gesso é calculado; usa a parte mais baixa do rebaixo que intercepta a janela. Enquanto a posição da janela ou o rebaixo estiverem incompletos, essa relação não é presumida.
- No cartão da janela, “Conferir topo da janela até teto / gesso” adiciona uma leitura independente. Ela não substitui o cálculo. Diferença superior a 15 mm gera aviso na elevação e na auditoria da revisão.
- Pia/tanque e bancada podem ser adicionados diretamente à parede, com posição lateral e dimensões. A cuba usa altura da borda e altura externa do corpo; o tampo usa altura superior e espessura. Os retângulos mostram o contorno frontal delimitado pelas medidas, sem presumir formatos curvos, sifões ou armários.
- A coleta, a revisão e o relatório ilustrado usam o mesmo desenho. As novas cotas medidas entram nas etapas e exportações habituais.
- Registros antigos de pia e bancada feitos em “Outras medidas” continuam preservados. Sem associação a uma parede não há posição suficiente para colocá-los automaticamente na elevação; os novos elementos devem ser cadastrados na parede correspondente.

## Refinamento da tela de parede

Ao sair de uma coleta, o aplicativo retorna ao contexto da parede correspondente com a tela no topo. A elevação permanece disponível no cartão; não há salto automático para o título ou para os controles de canto. Na coleta, as cotas ficam em “Cotas e conferência”, com contadores de pendências/conflitos; o relatório continua incluindo a legenda completa. A localização na planta pode ser expandida quando necessário.

Toque em um elemento desenhado ou use Tab e Enter/Espaço para abrir sua coleta. O aplicativo retoma os campos numéricos pendentes, preservando medidas salvas e ignorando notas e campos marcados como não aplicáveis. Se não há pendências, abre a edição de posição. Ao terminar, retorna à mesma parede.

Os elementos e cantos usam duas colunas com alvos de toque de pelo menos 48 px. A elevação duplicada no resumo foi removida; cada parede mantém sua própria vista.

### Orientação durante a medição

O contador dos elementos hospedados identifica também a parede (por exemplo, Parede 1 — Janela 1). Durante uma fila de coleta, o formulário informa qual medida abrirá após confirmar a atual. A indicação acompanha a fila restante e desaparece no último campo ou fora dessa fila. Não altera a ordem das medidas nem os dados já registrados.

## Padrões atuais de interface

Preparação e segurança e os requisitos para planejar precedem o percurso. Explicações e resumo do ambiente ficam recolhidos. Submedidas pendentes usam fonte vermelha; os desenhos mantêm a cor semântica de cada categoria e as cotas afastadas do segmento. No Escopo, Itens complementares trata o que fica fora do percurso; o menu avançado de quantidades não aparece.

A atualização da mesma tela mantém a posição. Entrar em outra coleta/tela começa no topo; atalhos explícitos levam ao início da seção. Referências: [mudanças da sessão](ATUALIZACOES-SESSAO-2026-09-13-A-15.md) e [navegação e estado](REVISAO-NAVEGACAO-ESTADO-2026-09-14.md).
