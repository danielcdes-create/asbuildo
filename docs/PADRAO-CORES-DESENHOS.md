# Preparação, cotas e cores dos desenhos

Atualizado em 14/09/2026.

## Ordem do percurso

Preparação e segurança aparece antes do construtor do percurso Profissional. O bloco existe desde a entrada no modo, sem depender da primeira parede medida. Tipo de medição, estado do piso e notas de origem ficam no Escopo. A reordenação não confirma requisitos nem bloqueia medições previamente disponíveis.

## Cotas legíveis

Cotas da planta profissional são afastadas pela normal do segmento, com tratamento de parede única e colinear. O afastamento considera o texto e os limites da imagem. Um contorno de fundo protege as letras. P1 usa o mesmo texto das demais paredes. Símbolos de aberturas e instalações ficam acima dos preenchimentos.

## Paleta compartilhada

A fonte única é js/domain/drawingPalette.js, com categoria por tipo e aliases para componentes da pia. O modo sol usa tons mais escuros da mesma família. Preenchimentos usam transparência da cor-base.

A paleta é consumida por plantas do catálogo e Profissional, croqui do percurso, elevações, contatos de piso/teto, cortes laterais, esquema da pia e pelas 48 ilustrações SVG do guia (`assets/guide/`). Relatórios que reutilizam esses SVGs herdam a paleta. A legenda fica recolhida na visão profissional e na ajuda didática de cada etapa. Fotografias e rasters recebidos da IA não são recoloridos.

Um elemento com aviso mantém sua cor de categoria; texto e tracejado indicam o problema. Seleção, setas de medição, origem e alertas têm funções gráficas próprias.

## Verificação

- 89 testes de domínio, plantas, elevações, relatórios, jornada e requisitos aprovados.
- Chromium: preparação antes da coleta, presente sem paredes, e caixa da cota P1 separada da linha.
- Chromium: cores coincidem entre planta, elevação e contatos de superfícies, nos temas escuro e sol.
- ESLint, typecheck e manifesto PWA aprovados.
- Capturas: artifacts/parede-unica-cota-legivel.png, artifacts/paleta-desenhos-dark.png e artifacts/paleta-desenhos-sun.png.

## Cores por categoria

| Categoria | Escuro | Sol |
|---|---|---|
| Parede | #b5c3d3 | #4b5563 |
| Piso | #6ebfa0 | #27765c |
| Teto / gesso | #c497ed | #7d46aa |
| Rodapé | #d59a62 | #98572c |
| Elétrica | #f2c94c | #946f08 |
| Hidráulica | #5eb7ee | #246da1 |
| Porta | #69c887 | #27733d |
| Janela | #71d7e6 | #267b88 |
| Nicho | #ad9bdf | #6b5299 |
| Cortina | #e19abd | #9b5279 |
| Bancada / pedra | #dfb479 | #896027 |
| Estrutura | #dd8383 | #9f4242 |
| Gás | #f5a25d | #a45b1f |
| Climatização | #7abcb1 | #326f66 |
| Outro elemento | #b6b6c0 | #62626e |

## Ampliação para todo o app — 14/09/2026

### Ordem coerente entre etapas

- Escopo precede coleta; o catálogo guiado mantém segurança e preparação no início.
- Medir e Profissional compartilham preparação e requisitos antes da coleta, inclusive sem paredes medidas.
- Revisar agora apresenta checklist e requisitos do levantamento antes dos desenhos e das zonas de projeto, e antes da exportação. A preparação não é reaberta nem confirmada automaticamente.

### Legibilidade em situações semelhantes

- Plantas de catálogo (retângulo/L) e profissionais (percurso livre, parede única e colineares) usam a mesma função de afastamento pela normal do segmento: js/domain/drawingLayout.js.
- Cotas e identificadores mantêm margem, limites do viewport e contorno de contraste. A cor de P1 não muda em relação às demais cotas.
- Croquis do Escopo/guia usam o mesmo afastamento; a geometria reserva espaço para ENTRADA e rodapé, incluindo seis paredes.
- As 48 ilustrações didáticas recebem contorno de fundo nos textos. Elevações já usam contorno nos identificadores; fotos cotadas já usam contorno de contraste na edição e na composição exportada.

### Temas, legenda e entrega

- Plantas de catálogo, croquis e estados sem medidas agora respeitam o modo sol, assim como as plantas profissionais, elevações, contatos e cortes auxiliares.
- Os estilos SVG são limitados ao tema do desenho. Desenhos claros e escuros podem coexistir sem que o último SVG altere os anteriores.
- A mudança de modo sol atualiza o painel atual; os demais são renderizados ao entrar.
- Revisão inclui a mesma legenda recolhida usada na coleta. Relatórios HTML/PDF incluem legenda aberta e plantas/elevações com fundo claro e cores da paleta sol para impressão.
- As categorias e seus aliases continuam centralizados em js/domain/drawingPalette.js. Texto, símbolos e tracejados complementam cores; alertas não substituem a identidade de um elemento.
- Ilustrações didáticas são arquivos com fundo escuro próprio e usam a variante escura da paleta. Fotografias, cotas com estilo escolhido pelo usuário e imagens xAI preservam suas cores. Exportações CSV/JSON/texto não têm desenho. DXF R12 exporta planta LINE em mm (camadas WALLS/OPENINGS) e a lista TEXT de cotas ao lado; não é uma planta colorida.

### Validação desta ampliação

- 122 testes de domínio e integração leve aprovados: plantas, croquis, elevações, relatórios, preparação e persistência.
- Chromium: preparação antes da primeira parede; requisitos antes de planejamento/exportação; cotas separadas das paredes em retângulo e L; ENTRADA separada do croqui; temas simultâneos sem interferência; cores consistentes em planta, elevação e contatos.
- A captura artifacts/consistencia-app-plantas.png registra os quatro exemplos (retângulo/L, escuro/sol).
- A cobertura não afirma resolver colisões arbitrárias entre todos os elementos de um levantamento extremamente denso. A regra compartilhada evita sobreposição da cota com seu próprio segmento, e o contorno preserva contraste com outras formas.

- A prévia dos cantos e o corte do gesso também usam parede/gesso da paleta, inclusive antes de existir uma medida.
- Verificação final: ESLint e typecheck aprovados; PWA 062b5812f6f6f34c com 182 arquivos, manifesto conferido.

## Pendências na interface - 15/09/2026

A fonte de itens pendentes usa var(--danger) nas submedidas, Lista livre, navegação do guia, componentes da pia, contadores e revisão. Medidas concluídas conservam sua apresentação habitual. Essa regra é independente da paleta dos desenhos: parede, piso, rodapé e demais elementos mantêm a cor da categoria quando há pendência. A indicação textual acompanha a cor. Verificação de estilos calculados em `test/pending-text-color-browser.test.js` e contratos em [CONTRATOS-OPERACIONAIS.md](CONTRATOS-OPERACIONAIS.md).
