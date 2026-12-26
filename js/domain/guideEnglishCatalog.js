// @ts-check
// English copy for the canonical guide, profiles and measurement roles.
// Numbered entries share a template while retaining every reading and item number.

const EXACT_ENGLISH = Object.freeze({
  'Checklist curto: paredes, larguras, diagonais, portas e janelas. Pé-direito por amostra (centro e 2 cantos opostos). Desníveis, MEP, eletros, cortinas, extras e acabamentos ficam desligados — ligue o que precisar nos módulos.':
    'Short checklist: walls, widths, diagonals, doors, and windows. Sample ceiling heights at the center and at 2 opposite corners. Level differences, MEP, appliances, curtains, extras, and finishes are off by default. Enable the modules you need.',
  'Núcleo + portas/janelas + rodapé + pilar + viga + nicho + vão sob escada + mesas + tapetes + desnível de piso/parede + MEP + extras. Quantidades ajustáveis.':
    'Core survey, doors and windows, baseboards, columns, beams, niches, under-stair openings, tables, rugs, floor and wall level differences, MEP, and extras. Quantities are adjustable.',
  'Cozinha isolada: eletros, bancada, pia, torre quente, coifa, pilar, rebaixo, corrida de armário, desníveis, MEP, acabamentos, extras. Sem lavanderia integrada — para isso use o perfil área de serviço.':
    'Separate kitchen: appliances, countertops, sinks, oven towers, range hoods, columns, dropped ceilings, cabinet runs, level differences, MEP, finishes, and extras. Use the utility area profile for an integrated laundry.',
  'Cozinha integrada com área de serviço: eletros completos (geladeira, fogão, coifa, torre quente), bancada, pia, tanque, máquina de lavar, pilar, rebaixo, corrida de armário, nicho, prumada, cortinas, split, desníveis, MEP, extras.':
    'Kitchen with integrated laundry: all appliances (refrigerator, stove, range hood, and oven tower), countertop, kitchen sink, laundry sink, washer, columns, dropped ceilings, cabinet runs, niches, service risers, curtains, split AC units, level differences, MEP, and extras.',
  'Área de serviço isolada: tanque, máquina de lavar/secar, bancada, armário, prumada, MEP. Caimento do piso (ralo) entra como prioridade, não como opcional.':
    'Separate utility area: laundry sink, washer or dryer, countertop, cabinets, service riser, and MEP. Measuring the floor slope to the drain is required.',
  'Núcleo + aberturas + bancada/cuba + nichos + corrida de armário + rebaixo + box de vidro + desníveis + MEP + extras.':
    'Core survey, openings, countertops and sink bowls, niches, cabinet runs, dropped ceilings, glass shower enclosures, level differences, MEP, and extras.',
  'Núcleo + portas/janelas + cortinas + mesas + tapetes + nichos + corrida de armário + split + pilar + viga + rebaixo + desníveis + MEP + extras.':
    'Core survey, doors and windows, curtains, tables, rugs, niches, cabinet runs, split AC units, columns, beams, dropped ceilings, level differences, MEP, and extras.',
  'Marcenaria: corrida de armário, nichos, split, viga (limita altura útil) e MEP na altura da bancada.':
    'Cabinetry: cabinet runs, niches, split AC units, beams that restrict clear height, and MEP at countertop height.',
  'Varanda/sacada: cortinas, bancada, pia, mesa, corrida de armário, guarda-corpo, pilar, viga, MEP, extras.':
    'Balcony: curtains, countertops, sinks, tables, cabinet runs, guardrails, columns, beams, MEP, and extras.',
  'Estrutura aparente (pilar, viga), bancada de trabalho, armário, prumada, MEP — sem eletros de cozinha.':
    'Exposed structure (columns and beams), workbenches, cabinets, service risers, and MEP. Kitchen appliances are excluded.',
  'Núcleo + aberturas + bancada + corrida de armário + mesas + tapetes + pilar + viga + prumada + rebaixo + MEP + acabamentos + extras. Para loja ou sala comercial.':
    'Core survey, openings, countertops, cabinet runs, tables, rugs, columns, beams, service risers, dropped ceilings, MEP, finishes, and extras. For retail or commercial spaces.',
  'Rebaixo / forro de gesso': 'Dropped and suspended drywall ceilings',
  'Projeto de teto: rebaixos (queda + tamanho em planta), sancas, vigas, cortinas (trilho no forro), split, MEP e extras. Perfil para o forro, não para marcenaria.':
    'Ceiling design: drops (drop height and plan dimensions), cornices, beams, ceiling-mounted curtain tracks, split AC units, MEP, and extras. This profile covers ceiling work.',
  'Cortinas / persianas (projeto)': 'Curtain and blind design',
  'Projeto de cortinas/persianas: vão, laterais, folga, trilho; portas/janelas; viga e rebaixo que interferem no trilho. Sem corrida de armário.':
    'Curtain and blind design: openings, sides, clearances, and tracks. Includes doors, windows, beams, and ceiling drops that may interfere with tracks. Cabinet runs are excluded.',
  'Sempre ativo: segurança, croqui, paredes, larguras, diagonais e pé-direito. Use “Paredes” e “Larguras” ao lado para quantos trechos o guia pede (ex. cozinha retangular: Paredes 4, Larguras 1 ou 2).':
    'Always on: safety, sketch, walls, widths, diagonals, and ceiling height. Set Walls and Widths to the number of segments the guide should ask for. Example for a rectangular kitchen: 4 walls and 1 or 2 widths.',
  'Ligue se houver coluna/pilar. O número ao lado = quantos pilares no croqui; cada um pede largura, profundidade e distância às paredes.':
    'Enable this for structural columns. The number alongside it is the number of columns on the sketch. Measure the width, depth, and distance to the walls for each column.',
  Rodapé: 'Baseboard',
  'Ligue se houver rodapé em algum trecho. O número “Trechos rodapé” = quantos tipos/trechos distintos medir (cada um: altura + espessura). Ex.: 1 se todo o cômodo é igual; 2 se a cozinha e a parede da geladeira diferem. Em trechos sem rodapé use N/A — não invente zero. Útil para sapatas e recortes de módulos baixos.':
    'Enable this if any section has a baseboard. Set Baseboard sections to the number of different sections. Measure height and thickness for each. Use 1 if the whole room is consistent or 2 if the kitchen and refrigerator wall differ. Mark sections without a baseboard as N/A. Use these measurements for cabinet feet and cutouts.',
  'Largura, altura e posição de cada porta (anti-horário desde a entrada). Soleiras/degraus usam o seletor “Soleiras”. Porta de vidro com cortina: ligue também “Cortinas / persianas”.':
    'Measure the width, height, and position of each door, counterclockwise from the entrance. Use the Thresholds selector for thresholds and steps. For a glass door with a curtain, also enable Curtains / blinds.',
  'Peitoril, altura e largura de cada janela (anti-horário). Se for planejar persiana/cortina no vão, use também o módulo Cortinas.':
    'Measure the sill height, height, and width of each window counterclockwise. For a blind or curtain in the opening, also enable Curtains.',
  'Forro/gesso rebaixado em trechos e sancas/molduras. Cada rebaixo pede queda, pé-direito sob o forro e tamanho em planta (comprimento × largura). Quantidade de rebaixos + seletor de sancas.':
    'Measure sections of dropped drywall ceiling and cornices. For each drop, measure the vertical drop, clear height below it, and length × width in plan. Set the counts for drops and cornices.',
  'Liga medições no CHÃO: cada “par” = 2 pontos + a distância entre eles. O app calcula se o piso inclina (importante para porta e marcenaria). O número ao lado = quantos pares (1 costuma bastar).':
    'Enable floor readings. Each pair has 2 points and the distance between them. The app calculates the floor slope, which affects doors and cabinets. Set the number of pairs. Usually 1 is enough.',
  'Liga medições de prumo: em cada trecho, se a parede está vertical ou “cai” para dentro/fora. O número “Paredes p/ prumo” = quantos trechos medir (priorize onde vai móvel alto).':
    'Enable plumb checks to tell whether each wall section stands vertically or leans in or out. Set Walls to check for plumb to the number of sections. Prioritize locations for tall cabinets.',
  'Comprimento, profundidade e altura de cada trecho de bancada. Em L, suba a quantidade para 2 se quiser cada perna separada.':
    'Measure length, depth, and height for each countertop section. For an L-shaped top, use 2 if you want separate readings for each run.',
  'Nicho da geladeira (largura × profundidade × altura). Ligue só se houver geladeira no croqui. O número “Geladeiras” = quantas (cada uma vira Geladeira 1, 2…).':
    'Measure the refrigerator opening (width × depth × height). Enable this only if a refrigerator appears on the sketch. Set Refrigerators to the quantity. Each entry is numbered Refrigerator 1, 2, and so on.',
  'Fogão / cooktop': 'Stove / cooktop',
  'Largura do fogão ou cooktop. Ligue só se houver no croqui. O número “Fogões” = quantos (Fogão 1, 2…). Independente da geladeira.':
    'Measure stove or cooktop width. Enable this only if it appears on the sketch. Set Stoves to the quantity (Stove 1, 2, and so on). This count is independent of the refrigerator.',
  'Largura externa e altura da borda (NPA) de cada pia/tanque/cuba. Quantidade = quantas cubas no croqui.':
    'Measure the outside width and rim height above NPA for each kitchen sink, laundry sink, or basin. Set the quantity to the number of bowls shown on the sketch.',
  'Altura de tomadas e interruptores, quadro elétrico e nota de água/gás. Ajuste as quantidades; o resto pode ficar só na foto.':
    'Measure outlet and switch heights and the electrical panel, and add a water or gas note. Adjust the quantities. Other details may be recorded in photos.',
  'Vãos embutidos com L×P×A e altura da base ao NPA — para prateleira ou módulo no vão (ex.: suíte, banheiro).':
    'For recessed openings, measure width × depth × height and the base height above NPA. Used for shelves or cabinet units in the opening, for example in bathrooms.',
  'Zona de planejado: 3 larguras do vão (topo/meio/base), alturas esq./dir. e profundidade livre. O mais importante para marcenaria de precisão.':
    'For fitted cabinets, measure 3 opening widths (top, middle, and bottom), heights on the left and right, and clear depth. Prioritize these measurements for precise cabinet fitting.',
  'Viga de concreto/aço com seção visível (largura, queda e posição). Forro/gesso que desce = módulo Rebaixo na parede, não viga.':
    'Measure the visible width, drop, and position of a concrete or steel beam. Use the Dropped ceiling module for drywall ceiling drops.',
  'Aparelho de ar-condicionado: largura, projeção, altura da base e folga ao teto. Conflita com cortina e armário alto.':
    'Measure AC unit width, projection, base height, and ceiling clearance. Check for conflicts with curtains and tall cabinets.',
  'Caixa ou feixe de tubos aparente (prumada) que rouba profundidade de armário — meça largura e profundidade do volume; o número ao lado = quantas prumadas distintas.':
    'An exposed box or pipe bundle can reduce cabinet depth. Measure the width and depth of the enclosure and enter the number of distinct service risers.',
  'Pacote do tecido/persiana: vão (ex. porta de vidro sala→varanda), laterais (stack/painel), folga de profundidade (prateleira/ripado) e altura do trilho. Não substitui o módulo Porta/Janela — se precisar do vão no croqui de marcenaria, ligue Porta ou Janela em paralelo. O número = quantos vãos de cortina distintos.':
    'Measure the curtain or blind opening (for example, a living-room glass door to a balcony), side space for the stack or panel, depth clearance at shelves or slats, and track height. Also enable Door or Window if the opening is needed on the cabinetry sketch. Enter the number of distinct openings.',
  'Explica o método e libera o bloco na revisão: escolha dois pés-direitos já medidos + L no chão para % / 1:X / graus. Marque se o teto “desce” de um lado para o outro. Vários pares se registram na revisão (sem seletor aqui).':
    'Use 2 measured ceiling heights and the floor distance L to calculate percent slope, the 1:X ratio, and degrees in Review. Note the direction in which the ceiling slopes. Record multiple pairs in Review.',
  'cálculo na revisão': 'calculation in the review',
  Acabamentos: 'Finishes',
  'Só material e irregularidades visuais (piso, azulejo, rachadura). Inclinação geométrica fica em Desnível de piso/parede — não misture aqui. Um bloco de notas no guia (sem quantidade).':
    'Record materials and visible irregularities such as floor finishes, tiles, and cracks. Use Floor/wall level difference for geometric slope. Add one note in the guide.',
  '1 nota de material': '1 material note',
  'Até 10 slots de uma dimensão avulsa com nome livre. Nichos, soleiras, split, corridas de armário, mesas e tapetes têm módulos próprios — use extras só para o que ainda não tem tipo.':
    'Up to 10 slots for an extra dimension with a custom name. Niches, thresholds, split AC units, cabinet runs, tables, and rugs have their own modules. Use extras for items without a module.',
  'Coluna embutida de forno e micro-ondas. Ligue se houver (ou for prevista) no croqui. O número ao lado = quantas torres (cada uma vira Torre quente 1, 2…).':
    'Enable this if a built-in oven and microwave tower is present or planned on the sketch. Enter the number of towers (Oven tower 1, 2, and so on).',
  'Nicho da máquina (inclui empilhada). A profundidade já deve contar a folga da mangueira atrás — erro comum é medir só o gabinete.':
    'Measure the washer opening, including stacked units. Include rear clearance for the hose when measuring depth.',
  'Coifa ou depurador acima do fogão. Largura, projeção e altura da base definem o armário superior ao redor.':
    'Measure width, projection, and base height for the range hood above the stove. These dimensions determine the adjacent upper cabinet fit.',
  'Guarda-corpo de varanda/sacada (vidro, alvenaria ou metal). Comprimento, altura e espessura do topo — limita bancada ou parapeito de marcenaria.':
    'For a glass, masonry, or metal balcony guardrail, measure length, height, and top thickness. These dimensions limit nearby countertops or cabinet ledges.',
  'Vão aproveitável sob a escada para armário planejado. O ponto mais baixo do vão é o que limita a altura útil.':
    'Measure the usable space under the stairs for built-in cabinets. The lowest point sets the usable cabinet height.',
  'Vão do box de banheiro (largura, profundidade, altura do vidro) — restringe o gabinete/porta ao lado.':
    'Measure the shower opening width, depth, and glass height. These dimensions can restrict the adjacent cabinet or door.',
  'Móvel solto: comprimento × largura do tampo, altura ao NPA e circulação até a parede ou outro móvel. Nas notas diga se é jantar, centro, lateral ou escritório. Não é bancada embutida — essa continua no módulo Bancada.':
    'For a freestanding table, measure top length × width, height above NPA, and clearance to walls or other furniture. Note whether it is a dining table, coffee table, side table, or desk. Use Countertop for a built-in surface.',
  Tapetes: 'Carpets',
  'Tapete no piso: comprimento × largura (o retângulo). Espessura só se a porta raspar ou houver cadeira com rodízio; distância à parede se a posição importar no projeto.':
    'Measure the rug footprint length × width. Include thickness if it affects door swing or caster clearance. Measure the wall distance if positioning matters to the design.',
  Paredes: 'Walls',
  'Quantos trechos de parede no perímetro? Retângulo = 4. Em L ou com reentrâncias, conte cada face (até 6). No guia vira Parede 1, 2, 3… no sentido anti-horário desde a entrada. Ex. cozinha retangular: 4.':
    'How many pieces of wall in the perimeter? Rectangle = 4. In L or with recesses, count each face (up to 6). In the guide turns Wall 1, 2, 3... in the counterclockwise direction from the entrance. Ex. Rectangular kitchen: 4.',
  'Retângulo típico = 4. Em L ou reentrância, conte cada face (até 6). Vira Parede 1, 2… anti-horário desde a entrada.':
    'Typical rectangle = 4. In L or reentry, count each face (up to 6). Turn Wall 1, 2... counterclockwise from the entrance.',
  Larguras: 'Width',
  'Quantas vezes medir a “largura do vão” (parede a parede, perpendicular)? 1 = um vão típico. 2–3 = se a largura muda (ex.: zona da geladeira e da pia) ou para checar se as paredes estão paralelas.':
    'How many times do you measure the “opening width” (wall wall, perpendicular)? 1 = a typical opening. 2–3 = if the width changes (e.g. refrigerator and sink area) or to check whether the walls are parallel.',
  '1 = um vão parede a parede. 2–3 se a largura muda (ex. geladeira vs pia) ou para checar se as paredes são paralelas.':
    '1 = an opening wall to wall. 2–3 if the width changes (e.g. refrigerator vs sink) or to check if the walls are parallel.',
  Pilares: 'Pillars',
  'Quantos pilares/colunas estruturais neste cômodo? Cada um gera Pilar 1, 2… com largura, profundidade e distância às paredes. Sem pilar: deixe 0 ou desligue o módulo.':
    'How many structural columns are in this room? Each entry becomes Column 1, 2, and so on. Measure width, depth, and distances to the walls. With no columns, enter 0 or disable the module.',
  'Quantos pilares/colunas. Sem pilar: desligue o módulo. Cada um pede largura, profundidade e distância às paredes.':
    'How many columns/columns. No column: turn off the module. Each asks for width, depth and distance from the walls.',
  Portas: 'Doors',
  'Quantas portas (vãos) medir? Cada uma pede largura, altura e distância ao canto. Numeração anti-horária desde a entrada (Porta 1, 2…). Inclua a porta de entrada se for medir o vão. Se for planejar cortina/persiana no mesmo vão de vidro, use também o módulo Cortinas (não substitui esta porta — é o pacote do tecido/trilho).':
    'How many doors (openings) to measure? Each asks for width, height and distance to the corner. Counterclockwise numbering from the entrance (door 1, 2...). Include the entrance door if you are going to measure the opening. If you are planning curtain/window blind in the same glass opening, also use the Curtains module (does not replace this door — it is the fabric/rail package).',
  'Vãos de porta (inclui entrada). Cada uma: largura, altura e distância ao canto. Porta de vidro + cortina: veja também o módulo Cortinas.':
    'Door openings (includes entrance). Each: width, height and distance to the corner. Glass door + curtain: see also module Curtains.',
  Janelas: 'Windows',
  'Quantas janelas medir? Cada uma pede peitoril, altura e largura do vão. Numeração anti-horária (Janela 1, 2…). Conte só as que importam para o móvel/croqui. Persiana/cortina no mesmo vão: módulo Cortinas em separado.':
    'How many windows to measure? Each asks for window base, height and width of the opening. Counterclockwise numbering (Window 1, 2...). Count only those that matter to the mobile/sketch. Window blind/curtain at the same opening: Module Separate Curtains.',
  'Quantas janelas no croqui (peitoril + altura + largura). Só as que importam para o móvel. Cortina na janela: módulo Cortinas.':
    'How many windows in the sketch (window base + height + width). Only those that matter to the mobile. Curtain in the window: Module Curtains.',
  'Quantos trechos distintos de teto/forro rebaixado? Ex.: 1 sobre a mesa + 1 no corredor = 2. Cada rebaixo pede pé-direito sob o forro e “degrau” do rebaixo.':
    'How many different sections of lowered ceiling/suspension ceiling? e.g.: 1 on the table + 1 in the corridor = 2. Each lowered ceiling asks for ceiling height under the suspended ceiling and “step” of the lowered ceiling.',
  'Trechos de forro/gesso rebaixado distintos (ex.: 1 sobre a mesa + 1 no corredor = 2).':
    'Distinguishing suspended/reduced roof excerpts (e.g. 1 on the table + 1 on the corridor = 2).',
  'Quantos pares no piso? Cada par = ponto A + ponto B + distância L no chão (não no ar). O app calcula se o chão sobe/desce entre A e B. 1 costuma bastar; 2 se o piso “anda” em direções diferentes (ex.: para a pia e para a porta).':
    'How many pairs on the floor? Each pair = point A + point B + distance L on the floor (not in the air). The app calculates if the floor goes up/down between A and B. 1 usually suffices; 2 if the floor “walks” in different directions (e.g., to the sink and to the door).',
  '1 par = dois pontos no chão (A e B) + a distância entre eles. Serve para ver se o piso “anda” (inclina).':
    '1 pair = two points on the floor (A and B) + the distance between them. It serves to see if the floor “walk” (incl.).',
  'Quantos trechos de parede medir o prumo? Em cada um o guia pede: (1) quanto a parede se afasta da vertical e (2) em que altura. Não é “pano de prato” — é face/trecho de parede. 1–2 costuma bastar (ex.: parede da bancada + parede do armário alto).':
    'How many sections of the wall do you measure the plumb? In each one the guide asks: (1) as far as the wall moves away from the vertical and (2) at what height. It is not “plate handle” — it is face/wall block. 1–2 usually suffices (e.g., wall of the bench + wall of the top cabinet).',
  '1 = um trecho de parede para ver se está “em pé” ou se “cai” (desaprumo). Priorize onde vai móvel alto.':
    '1 = a stretch of wall to see if it is “standing up” or if it “falls” (disapprehension). Prioritise where high mobile goes.',
  'Quantos trechos de bancada/tampo? Em “L”, conte 2 se quiser comprimento/profundidade/altura de cada perna separados. Cada trecho = Bancada 1, 2…':
    'How many portions of the bench/top? In “L”, count 2 if you want length/depth/height of each leg separated. Each section = Bench 1, 2...',
  'Trechos de tampo. Em L, use 2 se quiser cada perna separada (comprimento × profundidade × altura).':
    'In L, use 2 if you want each leg separated (length × depth × height).',
  'Quantas geladeiras (ou nichos de geladeira) medir? Cada uma pede largura × profundidade × altura para o vão/nicho da marcenaria.':
    'How many refrigerators (or refrigerator niches) to measure? Each asks for width × depth × height for the opening/niche of the custom cabinets.',
  'Nichos de geladeira a medir (L × P × A). Só as que existem no local.':
    'Refrigerator ridges to be measured (L × P × A). Only those that exist on site.',
  'Quantos fogões ou cooktops medir a largura do vão? Inclui o espaço livre onde o aparelho senta — útil para o recorte da bancada.':
    'How many stoves or cooktops to measure the width of the opening? Includes the free space where the appliance sits — useful for cutting the bench.',
  'Largura do vão do fogão/cooktop no lugar de uso (útil para recorte da bancada).':
    'Width of the stove/cooktop opening in place of use (useful for cutting of the bench).',
  'Quantas pias, tanques ou cubas medir? Cada uma pede largura externa e altura da borda ao piso (NPA).':
    'How many sinks, tanks or sinks do you measure? Each asks for external width and height from the edge to the floor (NPA).',
  'Pias, tanques ou cubas (largura externa + altura da borda ao piso).':
    'Sinks, tanks or sink basins (external width + height from edge to floor).',
  'Quantas tomadas registrar em detalhe (altura do centro ao piso)? Só as importantes para marcenaria (atrás de geladeira, bancada, etc.).':
    'How many outlets to record in detail (height from center to floor)? Only the important ones for custom-made cabinets (behind refrigerator, countertop, etc.).',
  'Só as importantes para marcenaria (altura ao piso). As demais podem ficar só na foto.':
    'Only the important ones for custom cabinets (height to the floor). The others can be only in the photo.',
  'Quantos interruptores (ou interfone) registrar a altura ao piso? Numeração no croqui; as demais podem ficar só na foto/nota.':
    'How many switches (or intercom) register the height to the floor? Numbering in the sketch; the others can be only in the photo/note.',
  'Interruptores/interfone em detalhe (altura ao piso). Numeração no croqui.':
    'Switches/interphone in detail (height to the floor). Numbering in the sketch.',
  'Quantos vãos de cortina, persiana, rolo ou blackout medir? Cada um pede largura e altura do vão, laterais livres (stack/painel), folga de profundidade (ex. prateleira) e altura do trilho. Ex. sala com porta de vidro para a varanda = 1. Se também quiser a porta no croqui de marcenaria (batente, distância ao canto), ligue o módulo Porta em paralelo — Cortinas não substitui Porta.':
    'How many curtain openings, window blind, roller or blackout measure? Each asks for width and height of the opening, free sides (stack/panel), deep clearance (e.g. shelf) and height of the rail. e.g. room with glass door to the balcony = 1. If you also want the door in the custom cabinets (door deck, distance to the corner), connect the module Door in parallel — Curtains does not replace Door.',
  '1 vão = porta de vidro/janela/parede com cortina ou persiana. Não substitui o módulo Porta — é o pacote do tecido/trilho/folga.':
    '1 opening = glass door/window/wall with curtain or window blind. It does not replace the module Door — it is the package of fabric/track/fold.',
  'Quantos trechos distintos de rodapé medir? Ex.: paredes iguais = 1; se a cozinha tem 10 cm na sala e 8 cm só na parede da geladeira = 2. Cada trecho vira Rodapé 1, 2… com altura (NPA→topo) e espessura/projeção. Anote nas notas quais paredes o trecho cobre. Sem rodapé no cômodo: desligue o módulo.':
    'How many different sections of baseboard do you measure? e.g.: equal walls = 1; if the kitchen has 10 cm in the living room and 8 cm only in the wall of the refrigerator = 2. Each section turns to Baseboard 1, 2... with height (NPA→top) and thickness/projection. Note in the notes which walls the stretch covers. No baseboard in the room: turn off the module.',
  '1 trecho = um tipo de rodapé (ex. parede A+B iguais; trecho C diferente). Cada trecho pede altura + espessura. Sem rodapé: desligue o módulo ou use N/A.':
    '1 stretch = a baseboard type (e.g. A+B wall equal; different C stretch). Each stretch asks for height + thickness. No baseboard: turn off the module or use N/A.',
  Extras: 'Extras',
  'Quantas medidas extras livres? Cada slot vira “Medida extra 1…N” (nome livre + 3 leituras). Máximo 10. Prefira Nicho, Corrida de armário ou Split quando couber. Sem extras: desligue o módulo.':
    'How many extra measurements? Each slot becomes Extra measurement 1…N with a custom name and 3 readings. Maximum 10. Use the dedicated Niche, Cabinet run, or Split AC module if applicable. Disable extras if none are needed.',
  'Slots livres (1–10) para uma dimensão avulsa. Nichos, armários, split, mesas e tapetes têm módulos próprios — use extras só para o que ainda não tem tipo.':
    'Free slots (1–10) for a single dimension. Niches, cabinets, splits, tables and carpets have their own modules — use extras only for what is not yet typed.',
  Nichos: 'Niches',
  'Quantos nichos/vãos embutidos medir? Cada um pede largura, altura, profundidade e altura da base ao NPA.':
    'How many built-in niches/openings to measure? Each asks for width, height, depth and height from base to NPA.',
  'Vãos embutidos (L×P×A + base ao piso) para prateleira/armário no vão.':
    'Built-in openings (L×P×A + base to floor) for shelf/cabinet at opening.',
  'Quantas corridas/zonas de armário planejado? Cada uma pede larguras (topo/meio/base), alturas esq./dir. e profundidade livre.':
    'How many rows of closets/ closet areas planned? Each calls for widths (top/half/base), heights sq./dir. and free depth.',
  'Vãos de marcenaria: 3 larguras + 2 alturas + profundidade livre.':
    'Suitable cabinet openings: 3 widths + 2 heights + free depth.',
  'Quantas vigas estruturais (concreto/aço) relevantes para marcenaria/cortina? Forro de gesso não conta — use Rebaixo de teto na parede.':
    'How many structural beams (concrete/steel) relevant to tailor-made cabinets/curtain? Hanging plaster ceiling does not count — use low ceiling ceiling ceiling ceiling on the wall.',
  'Viga de concreto/aço com seção visível. Forro/gesso que desce = Rebaixo na parede, não viga.':
    'Concrete/steel beam with visible section. Hanging/grey ceiling descending = ceiling lowered on the wall, not beam.',
  'Quantas sancas/molduras distintas? Entram no módulo de rebaixamento de teto.':
    'How many different ceiling frames/frames? They enter the ceiling lowering module.',
  'Sanca de gesso: projeção + queda (módulo Rebaixamento).':
    'Gypsum ceiling frame: projection + fall (module Lowering).',
  'Quantas soleiras/degraus de porta medir? Entram no módulo de portas.':
    'How many door/door steps thresholds do you measure?',
  'Degraus/soleiras de porta (altura, largura, profundidade).':
    'Steps/door door thresholds (height, width, depth).',
  'Quantos splits/evaporadoras no cômodo?': 'How many splits/evaporators in the room?',
  'Evaporadoras: largura, projeção, altura NPA, folga ao teto.':
    'Evaporators: width, projection, NPA height, ceiling clearance.',
  Prumadas: 'Service risers',
  'Quantas prumadas ou caixas de tubulação aparentes?':
    'How many vertical tubings or apparent tubing boxes?',
  'Prumadas/tubulações aparentes (roubam profundidade de armário).':
    'Service risers/appearance pipes (steal closet depth).',
  'Quantos quadros de luz/medidores acessíveis no cômodo?':
    'How many light frames/measurers accessible in the room?',
  'Quadro de luz/medidor (largura, altura, base NPA). Módulo MEP.':
    'Light frame/measurer (width, height, NPA base).',
  'Quantas torres quentes (coluna de forno + micro-ondas embutidos) medir? Cada uma vira Torre quente 1, 2… com largura, profundidade e altura do vão.':
    'How many hot towers (inlined oven column + microwave) to measure? Each one turns closet with built-in oven 1, 2... with width, depth and height of the opening.',
  'Coluna de forno + micro-ondas embutidos (largura, profundidade, altura do vão).':
    'Inline oven column + microwave (width, depth, height of opening).',
  'Quantas máquinas (lavar/secar) medir? Cada uma vira Máquina 1, 2… — a profundidade já deve incluir a folga da mangueira atrás.':
    'How many machines (washing/drying) to measure? Each turns Machine 1, 2... — the depth should already include the clearance of the hose behind.',
  'Máquina de lavar/secar (inclui empilhada). Lembre da folga de mangueira na profundidade.':
    'Washing/drying machine (includes stacked). Remember the hose clearance at the depth.',
  'Quantas coifas/depuradores medir? Cada uma vira Coifa 1, 2… com largura, profundidade e altura da base.':
    'Each one becomes range hood 1, 2 with width, depth and height of base.',
  'Coifa/depurador (largura, profundidade, altura da base ao fogão).':
    'Range hood (width, depth, height from base to stove).',
  'Quantos trechos de guarda-corpo medir? Cada um vira Guarda-corpo 1, 2… com comprimento, altura e espessura do vidro/alvenaria.':
    'How many pieces of guardrail to measure? Each one turns Grid of protection 1, 2... with length, height and thickness of glass/masonry.',
  'Trechos de guarda-corpo de varanda/sacada (comprimento, altura, espessura).':
    'Balcony protection railings (length, height, thickness).',
  'Quantos vãos sob escada medir? Cada um vira Vão sob escada 1, 2… com largura, profundidade e altura no ponto mais baixo.':
    'How many openings under the stairs do you measure, each of you turn to opening under ladder 1, 2 with width, depth and height at the lowest point.',
  'Vãos aproveitáveis sob a escada para armário planejado.':
    'Useable openings under the stairs for the planned closet.',
  'Quantos box de vidro medir? Cada um vira Box 1, 2… com largura, profundidade e altura.':
    'How many glass boxes do you measure, each one turns into Box 1, 2 with width, depth and height.',
  'Vãos de box de banheiro (largura, profundidade, altura do vidro).':
    'Bathroom box openings (width, depth, height of glass).',
  Mesas: 'Tables',
  'Quantas mesas medir? Cada uma vira Mesa 1, 2… com comprimento e largura do tampo, altura ao NPA e, se importar, o vão de circulação até a parede/móvel. Nas notas: jantar / centro / lateral.':
    'How many tables to measure? Each becomes Table 1, 2... with length and width of the top, height to NPA and, if you care, the opening of circulation to the wall/mobile. In the notes: dinner / center / side.',
  'Mesas soltas (jantar, centro, lateral): comprimento × largura × altura + circulação ao redor.':
    'Loose tables (dinner, center, side): length × width × height + circulation around.',
  'Quantos tapetes medir? Cada um vira Tapete 1, 2… com comprimento e largura no piso. Espessura (porta/rodízio) e distância à parede de referência são opcionais.':
    'How many mats to measure? Each becomes Carpet 1, 2... with length and width on the floor. Thickness (door/rodizio) and distance to the reference wall are optional.',
  'Tapetes no piso (comprimento × largura; espessura e posição opcionais).':
    'Carpets on the floor (length × width; optional thickness and position).',
  'Medida extra': 'Extra measure',
  'Pé-direito': 'Ceiling height',
  'Calçado e piso': 'Footwear and flooring',
  'Piso perto de pia e tanque pode estar molhado e escorregadio.':
    'Floor close to sink and laundry sink may be wet and slippery.',
  'Use calçado antiderrapante. Seque o piso se estiver molhado. Não obstrua portas de saída.':
    'Use non-slip shoes. Dry the floor if wet. Do not block exit doors.',
  'Ainda sem trena: só confira calçado e piso seco. Área de pia/tanque escorrega — seque antes de medir.':
    'Still no tape measure: only check shoes and dry floor. Laundry sink/pee area slips — dry before measuring.',
  Segurança: 'Security',
  'Pets, escada e objetos': 'Pets, ladders and objects',
  'Tropeços e quedas são as principais causas de acidente em levantamento.':
    'Trips and falls are the main causes of accident in the survey.',
  'Coloque pets em outro cômodo. Nunca suba em móveis ou eletros — use escada estável, de preferência com ajuda. Cuidado com tomadas e, se houver, ponto de gás.':
    'Put pets in another room. Never climb furniture or appliances — use stable ladders, preferably with help. Beware of sockets and, if any, gas point.',
  'Ideal em dupla: um mede com D9 Pro/trena, outro digita no app. Nunca suba em geladeira, fogão ou cadeira.':
    'Ideal in double: one measures with D9 Pro/meter tape, another type in the app. Never climb in refrigerator, stove or chair.',
  'Fotos gerais e croqui': 'General photos and sketch',
  'Fotos e croqui amarram as medidas aos cantos e aos elementos numerados (Porta 1, Janela 2…). As fotos amplas do Escopo (1–5, anti-horário) são o gate de entrada; aqui você anexa croqui e detalhes.':
    'Photos and sketch tie the measurements to the corners and numbered elements (Door 1, Window 2...). The ample photos of the Scope (1–5, counterclockwise direction) are the gateway; here you attach sketch and details.',
  'Use “+ Anexar foto(s)” abaixo para o croqui no papel e os ângulos do cômodo (até 6). Planta à mão: numere Parede 1, 2, 3… e cada porta/janela/pilar na mesma ordem do percurso (no Profissional: a ordem do percurso que você criou). Marque a entrada. Anote o que falta no campo de anotações da etapa — o nome do cômodo já está no Escopo.':
    'Use “+ Attach photo(s)” below for the sketch on paper and the angles of the room (up to 6). Hand Plant: Number Wall 1, 2, 3... and each door/window/column in the same order of the route (in Professional: the order of the route you created). Mark the entry. Write down what is missing in the field of notes of the step — the name of the room is already in the Scope.',
  'Anexe croqui e detalhes aqui. Nas de detalhe, deixe a trena de 5 m ou o D9 Pro no quadro (escala). Numeração = convenção do app (ou percurso Pro).':
    'Attach sketch and details here. In detail, leave the tape measure of 5 m or the D9 Pro in the frame (scale). Numbering = app convention (or Pro route).',
  Preparação: 'Preparation',
  'Convenção de levantamento (ordem padrão)': 'Survey convention (default order)',
  'O percurso numera as paredes e a vista de frente define o zero das coordenadas. Eixos e sentidos valem em todo o levantamento.':
    'The survey route determines wall numbering. The front view defines the coordinate origin. The same axes and directions apply throughout the survey.',
  '1) INÍCIO DO PERCURSO: batente INTERNO da porta de entrada (ou canto marcado). 2) PLANTA: perímetro ANTI-HORÁRIO na ordem do percurso, com ângulo real em cada canto — Parede 1, Porta 1, Janela 1…. 3) ORIGEM LOCAL: olhando cada parede de frente pelo interior, X cresce da esquerda para a direita. 4) Y sobe do piso e Z sai da parede em direção à pessoa. O percurso não define o lado da medida. 5) Int vs Ext: padrão = Int (Lint/Cint/Aint = cotas de DENTRO, vão livre). Ext (Lext…) = fora/fachada — só se o projeto pedir; use o seletor Int/Ext em cada medida. 6) PISO: grade cantos + 1,0–1,5 m. 7) PRUMO: quinas e meio do pano. 8) 3 leituras por ponto.':
    '1) ROUTE START: the INNER jamb of the entrance door or a marked corner. 2) FLOOR PLAN: follow the perimeter counterclockwise in route order, recording the actual angle at each corner (Wall 1, Door 1, Window 1…). 3) LOCAL ORIGIN: face each wall from inside the room. X increases from left to right. 4) Y increases upward from the floor, and Z extends from the wall toward you. Route order does not determine the measurement face. 5) Int vs Ext: use Int by default (Lint/Cint/Aint are INTERNAL clear dimensions). Use Ext (Lext…) for exterior dimensions only when the design calls for it. Choose Int or Ext for each reading. 6) FLOOR: survey the corners and a grid at 1.0–1.5 m spacing. 7) PLUMB: check corners and midpoints of wall sections. 8) Take 3 readings at each point.',
  'Fita crepe na origem e setas anti-horárias no croqui. Marque a origem e ande o perímetro na ordem real. Seletor Int/Ext em cada medida. Ferramentas: D9 Pro + trena de 5 m.':
    'Put masking tape at the origin and draw counterclockwise arrows on the sketch. Mark the origin and follow the actual perimeter. Set Int or Ext for each measurement. Tools: D9 Pro and a 5 m tape measure.',
  'Origem das medidas e início do percurso': 'Measurement origin and start of the route',
  'A origem do percurso numera o ambiente. Cada parede tem sua própria origem de posicionamento na vista de frente.':
    'The origin of the route numbers the room. Each wall has its own origin of positioning in the front view.',
  'Marque a entrada para iniciar o percurso e numerar as paredes. Olhe a parede de frente, pelo interior do ambiente. X = 0 no canto esquerdo e cresce para a direita; Y = 0 no piso e cresce para cima; Z = 0 na face da parede e cresce em sua direção. O percurso só numera as paredes. Vista de cima: zero no canto inferior esquerdo da vista, X para a direita e Z para cima do desenho. Y continua sendo altura, a partir do piso de referência.':
    'Mark the entry to start the route and number the walls. Look at the front wall, through the interior of the room. X = 0 in the left corner and grow to the right; Y = 0 on the floor and grow upward; Z = 0 on the face of the wall and grow towards it. The route only numbers the walls. View from above: zero in the bottom left corner of the view, X to the right and Z to the top of the drawing. Y continues to be height, from the reference floor.',
  'Marque o início do percurso na entrada e o zero local no canto inferior esquerdo da vista. Depois: D9 Pro do canto ao alvo; confira com trena de 5 m se o laser não “ver” o canto.':
    'Mark the beginning of the route at the entrance and the local zero at the bottom left corner of the view. Then: D9 Pro from corner to target; check with tape measure of 5 m if the laser does not “see” the corner.',
  'D9 Pro de face interna a face interna do trecho (Cint). Mire o canto de chegada; se o laser não “ver” o canto, confira com trena de 5 m. 3 leituras no mesmo alinhamento.':
    'D9 Pro internal face the inner side of the stretch (Cint). Aim for the finish corner; if the laser does not “see” the corner, check with tape measure of 5 m. 3 readings in the same alignment.',
  'A. Planta baixa': 'A. Low plant',
  'Várias larguras (Lint) mostram se as paredes estão paralelas — cota interna livre.':
    'Several widths (Lint) show whether the walls are parallel — free internal dimension.',
  'D9 Pro perpendicular à parede oposta (não na diagonal). Mantém a trena/laser no mesmo nível. 3 leituras; se as paredes “abrem”, anote na zona.':
    'D9 Pro perpendicular to the opposite wall (not diagonally). Keep the tape measure/laser at the same level. 3 readings; if the walls “open”, write down in the area.',
  'Trena de 5 m ou D9 Pro na face mais larga do pilar (acabamento Int). Em pilares estreitos a trena costuma ser mais fácil. 3 leituras.':
    '5 m or D9 Pro tape measure on the widest side of the column (Int finishing). In narrow columns the tape measure is usually easier. 3 readings.',
  'Trena de 5 m na face perpendicular à largura (quanto o pilar “entra” no cômodo). Confira no croqui o sentido da cota.':
    '5 m tape measure on the face perpendicular to the width (as the column “enters” in the room). Check the direction of the dimension in the sketch.',
  'Do pilar até a parede de um lado (faces internas; anote qual no croqui).':
    'From the column to the wall on one side (internal faces; note which in the sketch).',
  'D9 Pro ou trena: face do pilar → parede do lado A. Anote no croqui qual é o lado A (ex.: “para a janela”).':
    'D9 Pro or tape measure: column face → side wall A. Note in the sketch which side A is (e.g. “for window”).',
  'Do pilar até a outra parede de referência (Int).':
    'From the column to the other reference wall (Int).',
  'Mesma ferramenta do lado A, na outra parede. Confira: vão A + largura do pilar + vão B ≈ comprimento da parede de fundo.':
    'Same tool on side A, on the other wall. Check out: opening A + column width + aperture B',
  'Passagem e abertura de portas/móveis.': 'Pass and opening of doors/mobiles.',
  'D9 Pro ou trena no menor vão livre ao lado do pilar (passagem). É o que a porta do móvel ou a circulação “vê”.':
    'D9 Pro or tape measure in the smallest free opening next to the column (passage). It is what the mobile door or circulation “sees”.',
  'A comparação entre as diagonais ajuda a conferir a geometria. Confira também os lados e os ângulos dos cantos.':
    'Comparison between diagonals helps to check geometry. Also check the sides and angles of the corners.',
  'Diagonal 1: canto inferior esquerdo → canto superior direito. Na vista de cima do croqui, meça entre estes cantos internos na mesma altura. Faça 3 leituras. Em ambientes irregulares, identifique os cantos usados no croqui.':
    'Diagonal 1: Bottom left → Top right corner. In the top view of the sketch, measure between these inner corners at the same height. Do 3 readings. In irregular environments, identify the corners used in the sketch.',
  'Prefira Mileseey D9 Pro (diagonais costumam passar de 5 m). Trena de 5 m só se a diagonal couber nela. Mire canto interno a canto oposto; 3 leituras.':
    'Prefer Mileseey D9 Pro (diagonals usually go over 5 m). 5 m tape measure only if the diagonal fits it. Aim for inner corner to opposite corner; 3 readings.',
  'A. Planta baixa / Esquadro': 'A. Low Plant / Frame',
  'Compare com a diagonal 1, com os lados e com os ângulos dos cantos.':
    'Compare with diagonal 1, with sides and angles of corners.',
  'Diagonal 2: canto inferior direito → canto superior esquerdo. Mantenha a orientação do croqui e a altura da diagonal 1. Faça 3 leituras. Em ambientes irregulares, identifique os cantos usados no croqui.':
    'Diagonal 2: Bottom right → Top left corner. Keep the orientation of the sketch and the height of the diagonal 1. Do 3 readings. In irregular environments, identify the corners used in the sketch.',
  'Use a mesma ferramenta e a mesma altura do laser da diagonal 1 para comparar os valores.':
    'Use the same tool and laser height of diagonal 1 to compare the values.',
  'Plano de amostragem do pé-direito': 'Ceiling height sampling plan',
  'Não é preciso medir a cada poucos cm; o objetivo é achar a maior e a menor altura e onde elas caem.':
    'It is not necessary to measure every few inches; the goal is to find the largest and smallest height and where they fall.',
  'Cantos: tantos quantas paredes (mín. 4, até 6). Centro + meio de cada parede (escala com a qtd de paredes do intake). Ao longo da parede: 100–150 cm; parede curta: extremos + meio. Densifique 50–100 cm se notar desnível.':
    'Corners: as many walls (min. 4, up to 6). Center + middle of each wall (scale with qtd of Scope walls). Along the wall: 100–150 cm; short wall: extremes + medium. Densify 50–100 cm if you notice level difference.',
  'Marque os pontos no croqui com fita crepe. Ferramenta: Mileseey D9 Pro na vertical (NPA → teto); trena de 5 m se o teto escuro engolir o laser.':
    'Mark the dots in the sketch with masking tape. Tool: Mileseey D9 Pro vertically (NPA → ceiling); tape measure of 5 m if the dark ceiling swallows the laser.',
  'B. Alturas': 'B. Heights',
  'D9 Pro na vertical no canto (NPA → teto). Se o teto escuro “engolir” o laser, use trena de 5 m com ajuda. Marque o canto no croqui.':
    'D9 Pro vertically in the corner (NPA → ceiling). If the dark ceiling “engages” the laser, use 5 m tape measure with help. Mark the corner in the sketch.',
  'Pé-direito — centro do ambiente': 'Ceiling height — centre of the room',
  'O centro costuma revelar flecha de laje ou forro que os cantos sozinhos não mostram.':
    'The center usually reveals slab arrow or suspended ceiling that the corners alone do not show.',
  'Meça no centro geométrico aproximado da cozinha/área de serviço (ou centro da área de trabalho principal).':
    'Measure in the geometric center of the kitchen/service area (or center of the main work area).',
  'D9 Pro vertical no centro aproximado. Se o piso for irregular, apoie o laser em base estável e plana. 3 leituras no mesmo ponto.':
    'D9 Pro vertical in the approximate center. If the floor is irregular, support the laser on a stable and flat basis. 3 readings at the same point.',
  'Pé-direito — próximo ao pilar (se houver)': 'Ceiling height — next to the column (if any)',
  'Junto ao pilar a laje/forro muda; útil para armários altos.':
    'Next to the column the slab / suspended ceiling changes; useful for high cabinets.',
  'Perto do Pilar 1 (ou principal). Se não houver pilar: N/A.':
    'Near Column 1 (or main). If there is no column: N/A.',
  'D9 Pro vertical perto do pilar (NPA → teto). Se o laser “pular” no pilar, use trena de 5 m. Sem pilar? N/A e siga.':
    'D9 Pro vertical near the column (NPA → ceiling). If the laser “jumps” into the column, use 5 m tape measure. No column? N/A and follow.',
  'D9 Pro vertical no meio da parede (NPA → teto). Marque o ponto no croqui; se notar desnível, densifique a cada 50–100 cm.':
    'D9 Pro vertical in the middle of the wall (NPA → ceiling). Mark the point in the sketch; if you notice a difference in level, densify every 50–100 cm.',
  'Registrar maior e menor pé-direito observados':
    'Record higher and lower ceiling height observed',
  'Com o conjunto de pontos dá para calcular inclinação aproximada e dimensionar marcenaria piso–teto com o mínimo controlante.':
    'With the set of dots you can calculate approximate slope and scale floor-to-ceiling custom cabinets with minimal control.',
  'Nas notas: anote qual ponto teve a menor altura (valor seguro para encaixe) e a maior. Se densificou algum trecho (50–100 cm), diga onde e por quê.':
    'In the notes: write down which point had the lowest height (safe value for fitting) and the highest. If you have desensified some stretch (50–100 cm), tell me where and why.',
  'Olhe os valores “seguro (mín)” já calculados pelo app em cada ponto. Anote aqui o menor e o maior pé-direito e onde caem no croqui.':
    'Look at the “safe (mini)” values already calculated by the app at each point. Write down here the smallest and highest ceiling height and where they fall into the sketch.',
  'Como calcular a inclinação do pé-direito': 'How to calculate the slope of the ceiling height',
  'Quantifica desnível de forma objetiva (%, razão 1:X e graus) para o croqui as-built e marcenaria piso–teto.':
    'Quantifies level difference in objective shape (%, ratio 1:X and degrees) for the as-build and floor-to-ceiling tailor-made cabinets.',
  'Escolha dois pontos na direção de interesse (ex.: ao longo de uma parede). Prefira o de maior e o de menor altura para a inclinação máxima nessa direção. Meça a distância horizontal L no piso (realmente horizontal). Δh = |h1 − h2|; i(%) = (Δh/L)×100; razão 1:(L/Δh); θ = arctan(Δh/L). Repita em outros pares. Anote a direção (ex.: “desce em direção à janela”). Valores ≥ 0,5–1% merecem registro detalhado. Se o piso também desnivelar, o Δh do pé-direito combina teto+piso.':
    'Choose two points in the direction of interest, for example along a wall. Use the highest and lowest ceiling heights to find the maximum slope in that direction. Measure the horizontal distance L along the floor. Δh = |h1 − h2|; i(%) = (Δh/L)×100; ratio 1:(L/Δh); θ = arctan(Δh/L). Repeat for other pairs. Note the direction, for example “down toward the window.” Record slopes at or above 0.5–1% in detail. If the floor is uneven, Δh combines the floor and ceiling changes.',
  'L no piso com D9 Pro ou trena (horizontal real). O cálculo numérico fica na Revisão: escolha dois pés-direitos já medidos + digite L.':
    'L on the floor with D9 Pro or tape measure (real horizontal). The numerical calculation is in the Review: choose two heights of the ceiling already measured + type L.',
  'B. Alturas / Inclinação': 'B. Heights / Tilting',
  'Rodapé — trechos e onde existe': 'Baseboard — snippets and where it exists',
  'Nem todas as paredes têm o mesmo rodapé (ou rodapé nenhum). Marcenaria precisa de altura e projeção por trecho distinto.':
    'Not all walls have the same baseboard (or no baseboard). Precise custom-made cabinets of height and projection by distinct stretch.',
  'No intake você escolhe quantos trechos medir (1 se tudo for igual; 2+ se alturas/espessuras mudarem). Para cada trecho: anote nas notas quais paredes (ex. “P1–P3”) e meça altura + espessura. Trecho sem rodapé: N/A — não invente zero. Material (PVC/madeira/cerâmica) nas notas.':
    'In the Scope you choose how many excerpts to measure (1 if everything is equal; 2+ if heights/thickness change). For each stretch: note on notes which walls (e.g. “P1–P3”) and measure height + thickness. Unbased drillboard: N/A — do not invent zero. Material (PVC/wood/ceramic) in the notes.',
  'Foto com trena ao lado do rodapé ajuda. 1 trecho típico em cozinha retangular; suba a qtd se a projeção ou altura mudar entre paredes.':
    'Photo with tape measure next to the baseboard helps. 1 typical stretch in rectangular kitchen; climb to qtd if projection or height changes between walls.',
  'B. Alturas / Rodapé': 'B. Heights / Baseboard',
  'Trena ou régua: NPA → topo do rodapé neste trecho. Sem rodapé? N/A. Preferência: menor altura se variar no mesmo trecho.':
    'Tape measure or ruler: NPA → top of the baseboard in this stretch. No baseboard? N/A. Preferences: lower height if vary in the same stretch.',
  'Trena: face da parede → face saliente do rodapé (trecho N). Ausente? N/A.':
    'Tape measure: face of the wall → protruding face of the baseboard. Absent? N/A.',
  'Desnível de piso — o que é um “par” (2 pontos no chão)':
    'Floor level difference — what is a “pair” (2 points on the floor)',
  'Se o piso “anda” (inclina), porta e marcenaria sofrem. Um par mostra quanto sobe/desce entre dois pontos.':
    'If the floor “walks” (incl.), door and custom cabinets suffer. A pair shows how high/down between two points.',
  'Em linguagem simples: 1) marque o ponto A no chão e leia a cota (h1); 2) marque o ponto B e leia h2; 3) meça no PISO a distância L entre A e B (linha reta horizontal — não a diagonal no ar). O app calcula a inclinação. 1 par costuma bastar; 2 se o piso anda em direções diferentes. Ref. práticas NBR 9050 (transversal ≤2%, etc.).':
    'In simple language: 1) mark point A on the ground and read the dimension (h1); 2) mark point B and read h2; 3) measure in the PISO the distance L between A and B (horizontal straight line — not diagonal in the air). The app calculates the slope. 1 pair usually suffices; 2 if the floor walks in different directions. Ref. practices NBR 9050 (transversal ≤2%, etc.).',
  '1 par = A + B + L no chão. Ferramentas: nível a laser (ou bolha) + trena/D9 Pro no piso para L. Nunca meça L no ar na diagonal.':
    '1 pair = A + B + L on the floor. Tools: laser level (or bubble) + tape measure/D9 Pro on the floor for L. Never measure L on the diagonal air.',
  'Desnível de piso': 'Floor level difference',
  'Laser de linha/nível no ponto A; se usar trena vertical, 3 leituras. Marque “A” no croqui com fita crepe.':
    'Line/level laser in point A; if you use vertical tape measure, 3 readings. Mark “A” in the sketch with masking tape.',
  'Mesmo método e mesma referência de h1, no ponto B do par. Marque “B” no croqui. Δh = |h1 − h2|.':
    'At point B, use the same method and reference as for h1. Label point B on the sketch. Δh = |h1 − h2|.',
  'Sem a distância no chão o app não calcula a inclinação (quanto sobe por metro).':
    'Without the distance on the ground the app does not calculate the slope (as it rises per meter).',
  'Trena de 5 m ou D9 Pro no PISO entre A e B (linha reta horizontal). Não meça no ar na diagonal. i = Δh/L.':
    '5 m or D9 Pro tape measure on PISO between A and B (horizontal straight line). Do not measure in diagonal air. i = Δh/L.',
  'Prumo da parede — se a parede “cai” (não é “pano de prato”)':
    'Pruning of the wall — if the wall falls (it is not “plate of dish”)',
  'Parede fora de prumo (desaprumo) atrapalha armário alto, revestimento e esquadria.':
    'Wall out of plumb (disappropriate) disturbs high cabinet, coating and door or window marker.',
  'Em linguagem simples: em cada trecho de parede (1 “prumo” no intake), meça (1) quanto a face se afasta da vertical (Δx, em mm) com fio de prumo ou laser, e (2) a altura H em que você mediu. O app vira isso em mm por metro. Priorize paredes onde vai marcenaria alta. Anote se “cai” para dentro ou para fora. Ref. prática marcenaria: até 5 mm/m ou 15 mm.':
    'In simple language: in each stretch of wall (1 “prust” in the Scope), measure (1) as the face moves away from the vertical (Δx, in mm) with plumb wire or laser, and (2) the height H at which you measured. The app turns this in mm per meter. Prioritise walls where closets are to be measured high. Note that it “falls” in or out. Ref. Practically custom-made cabinets: up to 5 mm/m or 15 mm.',
  'Não é pano de prato: é trecho de parede. Ferramentas: laser/fio de prumo + trena. Meça Δx (afastamento da vertical) e H (altura).':
    'It is not a dishcloth: it is wall stretch. Tools: laser/thread plumb + tape measure. Measure Δx (removal of vertical) and H (height).',
  'Desnível de parede (desaprumo)': 'Wall level difference (disapprehension)',
  'Com fio de prumo ou laser, meça quantos mm a face da parede se afasta da linha vertical. 3 leituras. Nas notas: qual parede e se cai para dentro ou para fora.':
    'With plumb wire or laser, measure how many mm the face of the wall moves away from the vertical line. 3 readings. In the notes: which wall and falls in or out.',
  'Fio de prumo ou laser de prumo; trena no afastamento horizontal Δx entre a linha de prumo e a face da parede. Notas: para dentro ou para fora.':
    'Thread plumb or plumb laser; tape measure in horizontal distance Δx between the plumb line and the face of the wall. Notes: in or out.',
  'Sem a altura, o app não calcula “quantos mm por metro” a parede cai.':
    'Without the height, the app does not calculate “how many mm per meter” the wall falls.',
  'Altura vertical entre a base (piso ou marca) e o ponto onde mediu o afastamento Δx. 3 leituras. Com Δx e H o app calcula o desaprumo.':
    'Vertical height between the base (step or mark) and the point where the distance Δx. 3 readings was measured. With Δx and H the app calculates the clearance.',
  'D9 Pro vertical ou trena: altura H entre a base de referência e o ponto onde leu Δx. i (mm/m) = (Δx/H)×1000.':
    'D9 Pro or tape measure: height H between the reference base and the point where you read Δx. i (mm/m) = (Δx/H)×1000.',
  'Rebaixamento de teto — o que medir': 'Ceiling lowering — what to measure',
  'Forro/gesso rebaixado muda o pé-direito útil, a marcenaria piso–teto / aéreos e o projeto de teto (sanca, iluminação, trilho).':
    'Suspended ceiling/degraded plaster changes the height of the useful ceiling, to floor-to-air tailor-made cabinets and the ceiling design (ceiling frame, lighting, rail).',
  'No intake você disse quantos trechos de rebaixo existem. Cada “Rebaixo N” deve ser identificado no croqui (ex.: Rebaixo 1 = sobre a mesa; Rebaixo 2 = corredor). Meça o pé-direito sob o forro, a queda (degrau) e o tamanho em planta (comprimento × largura). Sem rebaixo? Desligue o módulo ou use N/A.':
    'In the Scope you said how many stretches of lowered ceiling there are. Each “N” lowered ceiling should be identified in the sketch (e.g.: Lowered ceiling 1 = on the table; Lowered ceiling 2 = corridor). Measure the ceiling height under the suspended ceiling, drop (step) and plan dimensions (length × width). No lowered ceiling? Turn off the module or use N/A.',
  'Primeiro desenhe no croqui o contorno de cada rebaixo. Ferramenta: D9 Pro na vertical; trena de 5 m se o gesso escuro “engolir” o laser. Comprimento e largura em planta: trena no piso projetando o contorno do forro.':
    'First draw in the sketch the outline of each lowered ceiling. Tool: D9 Pro vertically; tape measure of 5 m if the dark plaster “engolds” the laser. Length and width in plan: tape measure on the floor projecting the contour of the suspended ceiling.',
  'B. Alturas / Rebaixamento': 'B. Heights / Lowering',
  'D9 Pro vertical do piso acabado até a face inferior do forro. Escada estável se precisar — nunca suba em móveis. 3 leituras.':
    'Hold the D9 Pro vertically from the finished floor to the underside of the suspended ceiling. Use a stable ladder if needed. Never climb on furniture. Take 3 readings.',
  'Diferença entre o teto alto (ou laje) e a face inferior do rebaixo — meça o “degrau” vertical do rebaixo, ou meça os dois pés-direitos e anote a diferença. 3 leituras do mesmo vão vertical.':
    'Difference between the high ceiling (or slab) and the lower face of the lowered ceiling — measure the vertical “step” of the lowered ceiling, or measure the two ceiling heights and note the difference. 3 readings of the same vertical opening.',
  'Se acessível: D9 Pro do forro rebaixado até o teto alto (degrau). Senão: meça os dois pés-direitos e anote a diferença nas notas.':
    'If accessible: D9 Pro from the suspended ceiling lowered to the high ceiling (step). Otherwise: measure the two ceiling heights and note the difference in the notes.',
  'No piso, meça o comprimento do contorno do forro rebaixado (marque com fita se o gesso não coincidir com uma parede). 3 leituras.':
    'On the floor, measure the length of the contour of the lowered suspended ceiling (mark with tape if the plaster does not match a wall). 3 readings.',
  'Trena no piso, projetando o contorno do rebaixo. Se o forro for irregular, meça o maior trecho contínuo e anote nas notas.':
    'Tape measure on the floor, projecting the outline of the lowered ceiling. If the suspended ceiling is irregular, measure the largest continuous stretch and note in the notes.',
  'Largura do trecho de forro (perpendicular ao comprimento) — fecha o retângulo do gesso em planta.':
    'Width of the suspended ceiling stretch (perpendicular to length) — closes the rectangle of the plaster in plan.',
  'No piso, meça a largura do contorno do forro rebaixado (parede a borda do rebaixo, ou borda a borda). 3 leituras.':
    'On the floor, measure the width of the contour of the lowered suspended ceiling (wall the edge of the lowered ceiling, or edge to edge). 3 readings.',
  'Trena no piso, perpendicular ao comprimento. Rebaixo só numa faixa (ex. sobre a mesa): largura = essa faixa, não o cômodo inteiro.':
    'Tape measure on the floor perpendicular to the length. Ceiling lowered only in a strip (e.g. on the table): width = this band, not the entire room.',
  'Meça este canto. Não copie a altura única do rebaixo para os quatro cantos. Canto ausente fica de fora e não entra como zero.':
    'Measure this corner. Do not copy the unique height of the lowered ceiling to the four corners. Absent corner is outside and does not enter as zero.',
  'D9 Pro na vertical, do piso acabado até a face inferior neste canto. Três leituras do mesmo ponto.':
    'D9 Pro vertically, from the finished floor to the lower face in this corner. Three readings from the same point.',
  'Formato, iluminação e interferências não cabem só no número.':
    "Format, lighting and interferences don't just fit in the number.",
  'Anote: gesso liso ou sanca; spots/fita LED; se o trilho de cortina entra no rebaixo; se o rebaixo é ilha (solto) ou encosta na parede.':
    'Write down: plain plaster or ceiling frame; LED spots/tape; if the curtain rail enters the lowered ceiling; if the lowered ceiling is island (dropped) or pulls onto the wall.',
  'Texto livre: “rebaixo sobre a mesa, 4 spots, trilho no forro alto”.':
    'Free text: “Ceiling debased on the table, 4 spots, rail on the high suspended ceiling”.',
  'Do NPA até a face superior do peitoril pelo lado INTERNO (Int). Se medir o peitoril pela fachada, marque Ext.':
    'From the NPA to the top of the bottom of the window by the INTERNAL side (Int). If you measure the base of the window by the facade, mark Ext.',
  'D9 Pro vertical ou trena: NPA → topo do peitoril (lado de dentro). Meça no centro do peitoril; se a pedra for irregular, use o ponto mais alto controlante.':
    'D9 Pro vertical or tape measure: NPA → top of the bottom of the window (inside). Measure at the center of the bottom of the window; if the stone is irregular, use the highest controlling point.',
  'B. Alturas / C. Aberturas': 'B. Heights / C. Openings',
  'Do peitoril interno até a verga/topo do vão (Aint). Ext se medir pelo lado da fachada.':
    'From the bottom of the internal window to the opening edge/top (Aint). Ext is measured by the side of the facade.',
  'D9 Pro vertical no vão (peitoril → verga Int). Trena de 5 m se o laser ofuscar no alumínio/vidro. 3 leituras no mesmo eixo.':
    'D9 Pro in the opening (window base → Int beam). 5 m tape measure if the laser overshadows in aluminum/glass. 3 readings on the same axis.',
  'Largura do vão pelo lado INTERNO (Lint). Lext = contorno externo/fachada. Anote nº de folhas se deslizante.':
    'Width of the opening by the INTERNAL side (Lint). Lext = external/failed contour. Write down on the slip sheet.',
  'D9 Pro horizontal no vão interno (face a face). Se o alumínio ofuscar o laser, use a trena de 5 m. Anote se for deslizante (nº de folhas).':
    'D9 Pro horizontal in the inner aperture (face to face). If aluminum overshadows the laser, use the 5 m tape measure. Note if it is sliding (in the sheet).',
  'C. Aberturas': 'C. Openings',
  'Olhe a parede de frente pelo interior. Meça do canto esquerdo da parede até a borda esquerda do vão. Se usar outro canto, registre essa referência nas notas.':
    'Look at the wall facing the inside. Measure from the left corner of the wall to the left edge of the opening. If you use another corner, register this reference in the notes.',
  'Trena: vão da janela → canto. No card, escolha em qual parede está a janela.':
    'Tape measure: window opening → corner. In the card, choose which wall is the window.',
  'Espessura do vão — revel, peitoril e profundidade útil da marcenaria sob a janela.':
    'Aperture thickness — revel, window base and useful depth of the custom cabinets under the window.',
  'Da face interna à face externa do vão (ou profundidade do peitoril).':
    'From the inner face to the outer face of the opening (or depth of the bottom of the window).',
  'Trena na profundidade do vão / peitoril.':
    'Tape measure at the depth of the window opening/base.',
  'Diagonal 1: canto inferior esquerdo → canto superior direito. Olhe o vão de frente pelo interior. Meça entre os cantos internos; 3 leituras no mesmo par.':
    'Diagonal 1: lower left corner → upper right corner. Look at the front opening through the inside. Measure between the inner corners; 3 readings in the same pair.',
  'Trena ou D9 Pro: canto interno a canto oposto do vão. Compare com a diagonal 2. 3 leituras no mesmo par.':
    'Tape measure or D9 Pro: measure from the inner corner to the opposite corner of the opening. Compare with diagonal 2. Take 3 readings on the same pair of corners.',
  'Diagonal 2: canto inferior direito → canto superior esquerdo. Olhe o vão de frente pelo interior. Meça entre os cantos internos; 3 leituras no mesmo par.':
    'Diagonal 2: lower right corner → upper left corner. Look at the front opening through the inside. Measure between the inner corners; 3 readings in the same pair.',
  'Mesma ferramenta e mesma altura da diagonal 1. Compare os dois valores: diferença grande = fora de esquadro.':
    'Same tool and same diagonal height 1. Compare the two values: big difference = no right angles.',
  'Vão livre entre batentes INTERNOS (Lint). Se medir o vão de alvenaria bruta ou contorno externo da esquadria, marque Ext (Lext). Notas: sentido de abertura e nome (ex.: “Porta 2 = banheiro”).':
    'Free opening between internal door (Lint). If you measure the opening of raw masonry or external contour of the door or window mark, mark Ext (Lext). Notes: opening direction and name (e.g. “Port 2 = bathroom”).',
  'Trena de 5 m ou D9 Pro no vão LIVRE entre batentes internos (Lint). Laser no batente oposto; se o metal ofuscar, use a trena. 3 leituras no mesmo vão.':
    '5 m or D9 Pro tape measure in the FREE opening between internal port landmarks (Lint). Laser in the opposite port frame; if the metal overshadows, use the tape measure. 3 readings in the same opening.',
  'Do piso acabado (NPA) até a face inferior da verga / batente superior (Aint). Ext se for peitoril/verga pelo lado de fora.':
    'From the finished floor (NPA) to the lower side of the upper door/mark (Aint). Ext if it is the base of the window/bar from the outside.',
  'D9 Pro na vertical (piso → verga) ou trena de 5 m. Apoie no NPA, não no batente inferior se ele for soleira alta. 3 leituras.':
    'D9 Pro vertically (blow →) or 5 m tape measure. Support the NPA, not in the frame of the lower door if it is high door threshold. 3 readings.',
  'Olhe a parede de frente pelo interior. Meça do canto esquerdo da parede até a borda esquerda do batente. Se usar um pilar ou o lado direito, identifique essa referência nas notas.':
    'Look at the wall facing the inside. Measure from the left corner of the wall to the left edge of the door marker. If you use a column or the right side, identify this reference in the notes.',
  'Trena de 5 m ou D9 Pro: batente (face Int) → canto/pilar. Anote no croqui se é à esquerda ou à direita da porta.':
    '5 m or D9 Pro tape measure: port mark (face Int) → corner/column. Note in the sketch whether it is left or right of the door.',
  'Da face interna à face externa do vão (profundidade da parede no vão). 3 leituras no mesmo eixo.':
    'From the inner face to the outer face of the opening (the depth of the wall in the opening). 3 readings on the same axis.',
  'Trena na profundidade do vão (Int → Ext). Anote se mediu só o batente ou a alvenaria bruta.':
    'Tape measure at the depth of the opening (Int → Ext). Note that only the mark of the door or the rough masonry was measured.',
  'D9 Pro ao longo da parede (ou trena em trechos curtos): comprimento do trecho de tampo face a face. Em L, meça só este trecho N.':
    'D9 Pro along the wall (or tape measure in short stretches): length of the tip face to face. In L, measure only this stretch N.',
  'D. Bancadas e fixos': 'D. Seats and seats',
  'Profundidade de marcenaria e cuba.': 'Depth of custom cabinets and sink basin.',
  'Trena de 5 m (ou D9 Pro em vão curto): parede de fundo → borda frontal do tampo. Inclui a projeção da pedra se houver.':
    '5 m tape measure (or D9 Pro in short aperture): bottom wall → front edge of the top. Includes the projection of the stone if any.',
  'Altura do tampo para módulos e ergonomia (sem Int/Ext — referência NPA).':
    'Cap height for modules and ergonomics (without Int/Ext — NPA reference).',
  'Trena ou D9 Pro vertical: NPA → face superior do tampo. Se o piso desnivelar, use o ponto mais baixo sob a bancada (seguro).':
    'Tape measure or D9 Pro: NPA → Top face of the top. If the floor unlevels, use the lowest point under the bench (safe).',
  'Largura máxima do corpo (portas fechadas). Face Int = cota do vão/nicho no ambiente.':
    'Maximum width of the body (closed doors). Face Int = dimension of the aperture/niche in the room.',
  'Trena de 5 m na largura máxima do corpo (portas fechadas) ou no vão do nicho se o aparelho ainda não estiver. 3 leituras.':
    '5 m tape measure at the maximum width of the body (closed doors) or at the opening of the niche if the apparatus is not yet. 3 readings.',
  'D. Eletros': 'D. Home appliances',
  'Alinhamento e circulação.': 'Alignment and circulation.',
  'Da traseira/parede até a parte mais saliente da frente (Int).':
    'From the rear/wall to the furthest part of the front (Int).',
  'Trena: parede/traseira → ponto mais saliente da frente (puxador conta). Define se a porta do móvel ao lado abre sem bater.':
    'Tape measure: wall/back → More protruding point of the front (screwer counts). Defines whether the mobile door next door opens without knocking.',
  'Armários altos e ventilação (sem Int/Ext).': 'High cabinets and ventilation (without Int/Ext).',
  'Do piso até o topo do aparelho.': 'From the floor to the top of the device.',
  'D9 Pro vertical ou trena: NPA → topo do aparelho. Reserve folga de ventilação no croqui se o projeto pedir.':
    'D9 Pro vertical or tape measure: NPA → top of the device. Book ventilation clearance in the sketch if required by the design.',
  'Largura total no lugar de uso (Int). Localize gás visualmente (não force conexões).':
    'Total width in place of use (Int). Visually locate gas (do not force connections).',
  'Trena de 5 m na largura total do fogão/cooktop no lugar de uso. Cuidado se o fogão estiver quente — espere esfriar. Localize o gás visualmente (não force conexões).':
    '5 m tape measure in the total width of the stove/cooktop in place of use. Be careful if the stove is hot — wait for cooling. Visually locate the gas (do not force connections).',
  'Largura externa principal (Int). Notas: cozinha ou serviço.':
    'Main external width (Int). Notes: kitchen or service.',
  'Trena de 5 m na largura externa principal da cuba/tanque (borda a borda). Anote se é cozinha ou área de serviço.':
    '5 m tape measure in the main external width of the laundry sink basin/pia (edge to edge). Note whether it is kitchen or service area.',
  'D. Pia / tanque': 'D. Pia/laundry sink',
  'Alinha marcenaria e tampo (sem Int/Ext).':
    'Lines up custom cabinets and tops (without Int/Ext).',
  'Do piso até a borda superior.': 'From the floor to the top edge.',
  'Trena: NPA → borda superior. Piso seco (área molhada escorrega). Se o piso desnivelar, use o ponto mais baixo sob a pia.':
    'Tape measure: NPA → upper edge. Dry floor (wet area slips). If the floor unlevelled, use the lowest point under the sink.',
  'Largura do vão onde a coluna (forno + micro-ondas) vai encaixar.':
    'Width of the opening where the column (furn + microwave) will fit.',
  'Face a face interna do vão, no ponto mais estreito.':
    'Face the inner face of the opening, at the narrowest point.',
  'Trena ou D9 Pro, face a face interna. 3 leituras.':
    'Tape measure or D9 Pro, face to face. 3 readings.',
  'Profundidade livre do vão — limita o forno embutido.':
    'Open-free depth — limits the built-in furnace.',
  'Da face da parede até o fundo do vão (ou até o batente).':
    'From the face of the wall to the bottom of the opening (or to the marker of the door).',
  'Trena curta: boca → fundo do vão. 3 leituras.':
    'Short tape measure: mouth → opening background. 3 readings.',
  'Altura livre do vão inteiro (NPA ao teto/rebaixo no alinhamento da torre).':
    'Free height of the entire opening (NPA to ceiling/ceiling lowered in tower alignment).',
  'Do NPA até o teto ou rebaixo, no mesmo alinhamento vertical da torre.':
    'From NPA to the lowered ceiling or ceiling, in the same vertical alignment of the tower.',
  'D9 Pro na vertical: NPA → teto/rebaixo. 3 leituras.':
    'D9 Pro vertically: NPA → ceiling/ceiling lowered. 3 readings.',
  'Ergonomia e posição do nicho do forno dentro da torre.':
    'Ergonomics and position of the oven niche inside the tower.',
  'Do NPA até onde a base do forno deve ficar.':
    'From the NPA to where the base of the oven should be.',
  'Laser ou trena: NPA → altura desejada da base do forno.':
    'Laser or tape measure: NPA → desired oven base height.',
  'Tomada dedicada atrás da torre — evita furo errado na marcenaria.':
    'Dedicated take behind the tower — avoids wrong hole in custom cabinets.',
  'Do NPA até o centro da tomada atrás da torre.':
    'From the NPA to the center of the socket behind the tower.',
  'Trena: NPA → centro da tomada.': 'Tape measure: NPA → center of the socket.',
  'Largura da coifa/depurador — junto com o fogão, define os armários superiores ao redor.':
    'Width of the kitchen/debugger exhaust — along with the stove, sets the top cabinets around.',
  'Largura externa do corpo da coifa (ou do vão, se embutida).':
    'External width of the range hood body (or the opening, if embedded).',
  'Trena na largura da coifa. 3 leituras.': 'Tape measure in range hood width. 3 readings.',
  'Projeção da coifa a partir da parede — limita o armário logo acima.':
    'Projection of the range hood from the wall — limits the cabinet just above.',
  'Da parede até a face frontal da coifa.': 'From the wall to the front of the range hood.',
  'Trena: parede → frente da coifa.': 'Tape measure: wall → front range hood.',
  'Altura da coifa acima do fogão — define o armário superior e a distância de segurança.':
    'Height of the range hood above the stove — sets the top cabinet and the safety distance.',
  'Do NPA até a base (parte mais baixa) da coifa.':
    'From the NPA to the base (lowest part) of the range hood.',
  'Trena vertical: NPA → base da coifa.': 'Vertical tape measure: NPA → range hood base.',
  'Saber se a coifa tem duto para fora (ou é só filtro) evita recorte errado no armário/parede.':
    'To know if the range hood has a pipe out (or is just filter) avoids wrong cutting in the closet/wall.',
  'Anote: com duto (direção/diâmetro aproximado) ou sem duto (só filtro/recirculação).':
    'Write down: with pipeline (approximate direction/diameter) or without duct (filter/recirculation only).',
  'Sem medição — só observação.': 'No measurement — just observation.',
  'Largura do vão da lavadora/secadora (inclui empilhada, se for o caso).':
    'Width of the washing machine/dryer opening (includes stacked, if applicable).',
  'Trena face a face interna. 3 leituras.': 'Tape measure face to face. 3 readings.',
  'Erro clássico: medir só o gabinete e esquecer a folga da mangueira atrás — a máquina não encosta na parede.':
    'Classic error: measuring only the cabinet and forgetting the slack of the hose behind — the machine does not touch the wall.',
  'Da face da parede até o fundo do vão, já contando a folga da mangueira.':
    'From the face of the wall to the bottom of the opening, counting the clearance of the hose.',
  'Trena curta: parede → fundo do vão. 3 leituras.':
    'Short tape measure: wall → opening background. 3 readings.',
  'Altura livre acima da máquina — define se cabe bancada ou prateleira em cima.':
    'Free height above the machine — defines whether it fits bench or shelf on top.',
  'Do piso (NPA) até a bancada/prateleira/teto do vão.':
    'From floor (NPA) to bench/shelf/opening ceiling.',
  'D9 Pro vertical: NPA → topo do vão. 3 leituras.': 'D9 Pro: NPA → top of opening. 3 readings.',
  'Trena ao longo da parede até o centro da placa. Não use a borda.':
    'Tape measure along the wall to the center of the plate. Do not use the edge.',
  'E. Instalações': 'E. Facilities',
  'Trena de 5 m: piso acabado → centro da tomada. Não force plugues.':
    '5 m tape measure: finished floor → center of the socket. Do not force plugs.',
  'De uma borda lateral da placa à outra.': 'From one side edge of the plate to the other.',
  '3 leituras da largura da própria placa.': '3 readings of the width of the plate itself.',
  'Da base ao topo da própria placa, não até o piso.':
    'From the base to the top of the plate itself, not to the floor.',
  '3 leituras da altura da placa.': 'Take 3 readings of the cover plate height.',
  'Da face da parede até a face frontal da placa.':
    'From the face of the wall to the front of the plate.',
  '3 leituras da projeção da placa.': 'Take 3 readings of the cover plate projection.',
  'O serviço distingue energia, rede, coaxial, HDMI e ar-condicionado.':
    'The service distinguishes energy, network, coaxial, HDMI and air conditioning.',
  'Escreva um destes: energia, rede, coaxial, HDMI ou ar-condicionado.':
    'Write one of these: energy, network, coaxial, HDMI or air conditioning.',
  'Texto do serviço. Não invente milímetro.': "Service text, don't invent a millimeter.",
  'Trena ao longo da parede até o centro. Não use a borda.':
    'Tape measure along the wall to the center. Do not use the edge.',
  'Trena de 5 m: piso acabado → centro do interruptor. Marque no croqui qual é o N.':
    '5 m tape measure: finished floor → switch center. Check in the sketch which is the N.',
  'Largura do quadro: tem de continuar acessível — restringe onde o armário pode ir.':
    'Width of the board: it must remain accessible — it restricts where the closet can go.',
  'Largura externa do quadro (ou da caixa de medidor). Notas: parede e se a porta abre para o cômodo.':
    'External width of the frame (or meter box). Notes: wall and if the door opens to the room.',
  'Trena: largura da caixa. Não abra o quadro se não for eletricista.':
    'Tape measure: box width. Do not open the frame if you are not an electrician.',
  'Altura da caixa (não a cota ao piso).': 'Height of the box (not the dimension to the floor).',
  'Da base ao topo da caixa do quadro.': 'From the bottom to the top of the frame box.',
  'Trena na vertical sobre a caixa.': 'Tape measure vertically over the box.',
  'Posiciona o quadro no croqui e na zona de armário.':
    'Place the frame in the sketch and closet area.',
  'Do NPA até a base da caixa.': 'From the NPA to the base of the box.',
  'Trena: NPA → base do quadro.': 'Tape measure: NPA → frame base.',
  'Pontos de água, esgoto e gás (descritivo)': 'Water, sewage and gas points (descriptive)',
  'MEP é essencial para as-built seguro.': 'MEP is essential for safe as-build.',
  'Nas notas: localize água, esgoto, ralos e gás (altura aproximada se visível). Não desconecte registros sem necessidade.':
    'In notes: locate water, sewage, drains and gas (approximate height if visible). Do not disconnect records without need.',
  'Etapa descritiva: escreva onde ficam água, esgoto e gás. Só meça altura com trena se o ponto for acessível e seguro — nunca force registros.':
    'Descriptive step: write down where water, sewage and gas are. Only measure height with tape measure if the point is accessible and secure — never make records.',
  'Cortinas / persianas — o que medir (vão + laterais + folga)':
    'Curtains / blinds — what to measure (open + side + slack)',
  'Cortina, persiana, rolo ou blackout precisa do vão livre, laterais para stack/painel e folga de profundidade (prateleira, ripado, puxador). Ex.: porta de vidro da sala para a varanda. Este módulo não substitui “Porta” no croqui de marcenaria — se quiser batente e distância ao canto, ligue também o módulo Porta.':
    'Curtain, window blind, roller or blackout need free opening, side to stack/panel and depth clearance (shelf, ribbed, handle). e.g.: glass door from the living room to the balcony. This module does not replace “Door” in the custom-made cabinets — if you want to mark the door and distance to the corner, also connect the Door module.',
  'Para cada vão no croqui (Cortina 1, 2…): (1) largura e altura do vão de vidro/esquadria; (2) altura de queda desejada (piso a piso ou peitoril); (3) laterais livres esquerda/direita até a parede ou painel; (4) folga de profundidade se houver prateleira/móvel na frente do trilho (ex.: “5 cm críticos”); (5) altura do ponto de fixação do trilho (teto ou parede). Nas notas: tipo (cortina / persiana / rolo) e se o trilho é no teto ou na parede. Porta de vidro: pode medir a porta no módulo Porta e o pacote cortina aqui — ou só cortina se a porta já estiver documentada.':
    'For each opening on the sketch (Curtain 1, 2…): (1) measure the glass or frame opening width and height; (2) specify the drop to the floor or sill; (3) measure clear sides to the wall or panel; (4) check depth clearance in front of the track, for example 5 cm at a shelf; (5) measure track mounting height on the ceiling or wall. Note the type (curtain, blind, or roller) and the mounting surface. Record the glass door in the Door module and the curtain here. If the door is already documented, record only the curtain.',
  'Pense no croqui da sala: porta de vidro + laterais + folga da prateleira. D9 Pro ou trena de 5 m; 3 leituras por ponto. Prefira mm.':
    'Think of the living room: glass door + side + shelf clearance. D9 Pro or tape measure of 5 m; 3 readings per point. Prefer mm.',
  'Cortinas / persianas': 'Curtains / blinds',
  'Face a face do vão INTERNO (Lint): batente a batente ou vidro a vidro, o que a cortina/persiana “enxerga”. Marque no croqui (ex.: “porta sala→varanda”). 3 leituras.':
    'Face the face of the INTERNAL opening (Lint): mark of the door the mark of the door or glass the glass, what the curtain/window blind “see”. Mark in the sketch (e.g. “room door→balcony”). 3 readings.',
  'D9 Pro ou trena no vão livre interno (porta de vidro / janela). Metal ofusca laser? Use a trena. 3 leituras no mesmo vão.':
    'D9 Pro or tape measure in the internal free opening (glass door/window). Metal obfusca laser? Use tape measure. 3 readings in the same opening.',
  'Do peitoril (ou do NPA se for porta piso a teto) até a face inferior da verga / batente superior, pelo lado INTERNO. Porta de vidro de piso: NPA → verga. 3 leituras.':
    'From the base of the window (or from the NPA if it is door-to-ceiling) to the lower side of the beam / mark of the upper door, by the INTERNAL side. Floor glass door: NPA → rebar. 3 readings.',
  'D9 Pro vertical no vão (piso ou peitoril → verga). Porta de varanda costuma ser NPA → verga. 3 leituras.':
    'D9 Pro vertical in the opening (step or base of window → verga). Balcony door is usually NPA → verga. 3 readings.',
  'Define o comprimento do tecido/lâmina: do trilho (ou do teto) até onde a peça termina no piso ou peitoril.':
    'Sets the length of the fabric/blade: from the rail (or ceiling) to where the piece ends on the floor or bottom of the window.',
  'Do NPA até o ponto onde a cortina/persiana deve terminar (piso acabado, soleira ou peitoril). Se o trilho for no teto, compare com o pé-direito. Notas: “toca o piso” ou “2 cm acima”. 3 leituras.':
    'From the NPA to the point where the curtain/window blind should end (finished step, door threshold or window base). If the rail is on the ceiling, compare to the ceiling height. Notes: “touch the floor” or “2 cm above”. 3 readings.',
  'Trena ou D9 Pro: NPA → ponto da bainha desejada (quase sempre o piso em cortina de sala). Folga de 1–2 cm se não quiser arrastar.':
    "Tape measure or D9 Pro: NPA → point of desired sheath (almost always floor in living room curtain). Folly 1–2 cm if you don't want to drag.",
  'Onde o trilho, suporte de persiana ou rolo será fixado (teto ou parede alta).':
    'Where the rail, window blind support or roller will be fixed (ceiling or high wall).',
  'Do NPA até o ponto de fixação (face do teto/forro se for trilho no teto; ou marca na parede). 3 leituras. Notas: “trilho no teto” ou “suporte na parede”.':
    'From the NPA to the fixing point (ceiling face/ceiling suspended if it is rail on the ceiling; or wall mark). 3 readings. Notes: “ceiling rail” or “wall support”.',
  'D9 Pro vertical: NPA → teto (trilho embutido/aparente) ou marca na parede. Prefira o mesmo ponto em que o instalador vai furar.':
    'D9 Pro: NPA → ceiling (integrated/apparent rail) or wall mark. Prefer the same point where the installer will drill.',
  'Espaço à esquerda do vão para stack de cortina, painel ripado ou retorno do trilho (ex. painel 30 cm no croqui).':
    'Space to the left of the opening for curtain stack, dashed panel or return of the rail (e.g. panel 30 cm in the sketch).',
  'Do batente/esquadria do lado ESQUERDO até a parede, canto ou face do painel. Marque “E” no croqui. Se não houver lateral (vão de canto a canto), N/A. 3 leituras.':
    'From the door/port marker or window from the LEFT side to the wall, corner or face of the panel. Mark “E” in the sketch. If there is no side (opening from corner to corner), N/A. 3 readings.',
  'Trena: batente esquerdo do vão → parede/painel. Serve para stack e para painel/ripado ao lado da porta de vidro.':
    'Tape measure: left aperture door frame → wall/panel. Serves for stack and for panel/rigbed next to the glass door.',
  'Espaço à direita do vão (mesmo papel da lateral esquerda).':
    'Space to the right of the opening (even paper from the left side).',
  'Do batente/esquadria do lado DIREITO até a parede, canto ou painel. Marque “D” no croqui. Sem lateral? N/A. 3 leituras.':
    'From the door/door marker or window on the right side to the wall, corner or panel. Mark “D” in the sketch. No side? N/A. 3 readings.',
  'Trena: batente direito do vão → parede/painel. No croqui da sala, costuma ser o lado do painel/prateleira.':
    'Tape measure: mark of the right door of the opening → wall/panel. In the sketch of the room, it is usually the side of the panel/shelf.',
  'Folga crítica entre a parede/trilho e prateleira, móvel ou ripado na frente — se for pequena, a cortina/persiana bate (ex. “5 cm gap” no croqui).':
    'Critical break between the wall/rail and shelf, movable or scratched in front — if small, the curtain/window blind beats (e.g. “5 cm gap” in the sketch).',
  'Da face da parede (ou do plano do trilho) até a borda mais próxima do obstáculo à frente (prateleira, nicho, puxador). Se não houver obstáculo, N/A e anote “vão livre”. 3 leituras. Notas: “folga prateleira 5 cm”.':
    'From the face of the wall (or from the plane of the rail) to the border closest to the obstacle in front (shelf, niche, handle). If there is no obstacle, N/A and note “free opening”. 3 readings. Notes: “leave shelf 5 cm”.',
  'Trena curta: parede/trilho → borda da prateleira ou painel. Este é o “gap crítico” do croqui — meça com calma.':
    'Short tape measure: wall/rail → edge of the shelf or panel. This is the “critical gap” of the sketch — measure calmly.',
  'Tipo de peça e restrições não cabem só no número.':
    'Part type and restrictions do not fit only in the number.',
  'Anote: cortina / persiana / rolo / blackout; trilho no teto ou parede; se há painel ripado, AC, interruptor no caminho; sentido de abertura da porta de vidro; se precisa cobrir só o vão ou parede inteira.':
    'Write down: curtain / window blind/roll/blackout; rail on the ceiling or wall; if there is dashed panel, AC, switch on the way; direction of opening the glass door; if you need to cover only the entire opening or wall.',
  'Texto livre: “persiana rolo blackout, trilho no teto, painel 30 cm à direita, folga prateleira 5 cm”.':
    'Free text: “window blind roll blackout, rail on the ceiling, panel 30 cm to the right, shelf clearance 5 cm”.',
  'Face a face INTERNA do nicho, no ponto mais estreito. Se o revestimento variar, meça no topo, no meio e na base e registre a menor nas notas.':
    'Face the internal face of the niche at the narrowest point. If the coating varies, measure at the top, middle and base and register the smallest in the notes.',
  'D9 Pro ou trena de 5 m, face a face interna. Se o nicho for revestido, meça sobre o revestimento acabado. 3 leituras.':
    'D9 Pro or tape measure of 5 m, face to face inside. If the niche is coated, measure on the finished coating. 3 readings.',
  'D. Nichos e marcenaria': 'D. Niches and custom cabinets',
  'Do fundo do nicho (ou base interna) até o teto interno do vão, no ponto mais baixo se houver irregularidade.':
    'From the bottom of the niche (or internal base) to the inner ceiling of the opening, at the lowest point if there is irregularity.',
  'Trena ou laser na vertical dentro do nicho. 3 leituras.':
    'Tape measure or laser vertical inside the niche. 3 readings.',
  'Da face da parede (ou borda do vão) até o fundo do nicho, no ponto mais raso.':
    'From the face of the wall (or edge of the opening) to the bottom of the niche, at the shallowest point.',
  'Trena curta ou laser: boca → fundo. 3 leituras.':
    'Short tape measure or laser: mouth → background. 3 readings.',
  'Do NPA até a base interna (fundo) do nicho.':
    'From the NPA to the internal (bottom) base of the niche.',
  'Laser ou trena: NPA → base do nicho.': 'Laser or tape measure: NPA → niche base.',
  'As 3 larguras (topo/meio/base) mostram se a parede “abre” ou fecha — coração da marcenaria.':
    'The 3 widths (top/half/base) show whether the wall “opens” or closes — the heart of the custom cabinets.',
  'Parede a parede (ou canto a canto) na altura do topo do planejado. Face interna.':
    'Wall the wall (or corner by corner) at the height of the top of the planned. Inner face.',
  'Trena/laser horizontal no topo do vão. 3 leituras no mesmo nível.':
    'Metric/laser tape horizontal at the top of the opening. 3 readings at the same level.',
  'Meio do vão: compara com topo e base para detectar paredes não paralelas.':
    'Aperture medium: compares with top and base to detect non-parallel walls.',
  'Mesma linha de vão, na meia-altura da peça prevista.':
    'Same opening line on the half-height of the intended piece.',
  'Trena/laser na meia-altura do planejado.': 'Metric/laser tape in the half-height of the plan.',
  'Base do vão (perto do rodapé/NPA). Controla a largura do módulo baixo.':
    'Aperture base (close to baseboard/NPA). Controls the width of the low module.',
  'Parede a parede junto ao piso/rodapé, na linha do planejado.':
    'Wall the wall next to the floor/baseboard, in line of plan.',
  'Trena na base. Cuidado com rodapé/projeção.':
    'Tape measure at the base. Watch out for board/projection.',
  'Altura controlante do lado esquerdo (teto, sanca ou viga).':
    'Controlling height on the left side (ceiling, ceiling frame or beam).',
  'Do NPA até o obstáculo superior (teto/sanca/viga) no extremo esquerdo da corrida.':
    'From the NPA to the upper obstacle (ceiling/beam ceiling/frame) at the left end of the cabinet line.',
  'Laser vertical no canto esquerdo da corrida.':
    'Vertical laser in the left corner of the locker line.',
  'Altura controlante do lado direito — se diferir da esquerda, o teto/sanca não é nivelado.':
    'Controlling height on the right side — if different from the left, the ceiling/frame of the ceiling is not leveled.',
  'Do NPA até o obstáculo superior no extremo direito da corrida.':
    'From NPA to the upper obstacle at the right end of the cabinet line.',
  'Laser vertical no canto direito da corrida.':
    'Vertical laser in the right corner of the cabinet line.',
  'Profundidade útil até o primeiro obstáculo (porta abrindo, circulação, prumada).':
    'Useful depth until the first obstacle (open door, circulation, service riser).',
  'Da parede de fundo até o limite livre à frente (circulação ou obstáculo).':
    'From the bottom wall to the free limit at the front (circulation or obstacle).',
  'Trena: parede de fundo → limite livre. Notas: o que limita.':
    'Tape measure: back wall → free limit. Notes: what limits.',
  'Largura da viga aparente em planta.': 'Width of the apparent beam in plan.',
  'Largura da face inferior da viga (ou seção visível).':
    'Width of the underside of the beam (or visible section).',
  'Trena na seção da viga.': 'Tape measure in the beam section.',
  'B. Alturas / Estrutura': 'B. Heights / Structure',
  'Quanto a viga desce do teto — define altura útil de armário alto e caminho de trilho.':
    'As the beam descends from the ceiling — it defines useful height of high cabinet and track path.',
  'Do forro/teto até a face inferior da viga.':
    'From the suspended ceiling to the bottom of the beam.',
  'Trena ou laser: teto → fundo da viga.': 'Tape measure or laser: ceiling → beam bottom.',
  'Posiciona a viga no croqui e na zona de armário/cortina.':
    'Place the beam in the sketch and in the closet/curtain area.',
  'Da face da parede de referência até a face da viga. Anote qual parede nas notas.':
    'From the face of the reference wall to the face of the beam. Write down which wall in the notes.',
  'Trena: parede → viga.': 'Tape measure: wall → beam.',
  'Projeção da moldura/sanca a partir da parede — distinta de rebaixo pleno.':
    'Design of the ceiling frame/frame from the wall — distinct from the fully lowered ceiling.',
  'Da face da parede até a borda da sanca (projeção em planta).':
    'From the face of the wall to the edge of the ceiling frame (plant projection).',
  'Trena na projeção da sanca.': 'Tape measure in the projection of the ceiling frame.',
  'B. Alturas / Rebaixo': 'B. Heights / Lowered ceiling',
  'Queda da sanca em relação ao forro — altura útil sob a moldura.':
    'Fall of the ceiling frame from the suspended ceiling — useful height under the frame.',
  'Do forro principal até a face inferior da sanca/moldura.':
    'From the main hanging ceiling to the lower face of the ceiling/frame frame.',
  'Trena: forro → fundo da sanca.': 'Tape measure: hanging ceiling → ceiling frame background.',
  'Desnível da soleira: afeta folha, barra de cortina e transição de piso.':
    'Door threshold level difference: affects sheet, curtain bar and floor transition.',
  'Do piso acabado mais baixo até o topo da soleira/degrau.':
    'From the lowest finished floor to the top of the door/step threshold.',
  'Trena no degrau da soleira.': 'Tape measure on the step of the door threshold.',
  'Largura da soleira no vão da porta.': 'Width of the door threshold at the door opening.',
  'Largura da peça de soleira ou do vão na base.':
    'Width of the door threshold or opening part at the base.',
  'Trena na soleira.': 'Tape measure at the door threshold.',
  'Profundidade da soleira (espessura no sentido da passagem).':
    'Depth of the door threshold (passing direction thickness).',
  'Da face interna à externa da soleira (profundidade da peça).':
    'From the inside to the outside of the door threshold (deep part).',
  'Trena na profundidade da soleira.': 'Tape measure at the depth of the door threshold.',
  'Largura da evaporadora — conflita com trilho de cortina e armário alto.':
    'Width of the evaporator — conflict with curtain rail and high cabinet.',
  'Largura externa do aparelho (ou do vão se embutido).':
    'External width of the device (or opening if embedded).',
  'Trena na largura do split.': 'Tape measure in split width.',
  'Projeção da parede — espaço ocupado na profundidade do cômodo.':
    'Projection of the wall — space occupied at the depth of the room.',
  'Da parede até a face frontal do aparelho.': 'From the wall to the front of the device.',
  'Trena: parede → frente do split.': 'Tape measure: wall → split front.',
  'Posiciona o aparelho e a zona de manutenção.': 'Place the device and the maintenance area.',
  'Do NPA até a base do aparelho.': 'From the NPA to the base of the device.',
  'Laser: NPA → base do split.': 'Laser: NPA → split base.',
  'Folga de manutenção até o teto/forro.': 'Maintenance break to the suspended ceiling/ceiling.',
  'Do topo do aparelho até o teto ou forro.':
    'From the top of the device to the ceiling or ceiling suspended.',
  'Trena: topo do split → teto.': 'Tape measure: top of the split → ceiling.',
  'Largura da prumada/tubulação aparente — rouba espaço de armário.':
    'Width of vertical piping/apparent piping — steals closet space.',
  'Largura da caixa ou do feixe de tubos visível.': 'Width of the visible box or tube beam.',
  'Trena na largura da prumada.': 'Tape measure at service riser width.',
  'Projeção da parede — reduz profundidade útil do móvel.':
    'Wall projection — reduces useful mobile depth.',
  'Da face da parede até a face frontal da prumada.':
    'From the face of the wall to the front face of the service riser.',
  'Trena: parede → face da prumada.': 'Tape measure: wall → face of service riser.',
  'Posiciona a prumada no croqui.': 'Positions the service riser in the sketch.',
  'Olhando de frente pelo interior, meça do canto esquerdo da parede até a borda esquerda da prumada. Se usar outra referência, identifique-a nas notas.':
    'Looking from the inside, measure from the left corner of the wall to the left edge of the service riser. If you use another reference, identify it in the notes.',
  'Trena: canto → prumada.': 'Tape measure: singing → service riser.',
  'Comprimento do trecho de guarda-corpo — limita bancada/armário na varanda.':
    'Length of the protection grate stretch — limits bench/cabinet on the balcony.',
  'De ponta a ponta do trecho reto (ou por segmento, se houver quina).':
    'From tip to tip of the straight stretch (or by segment, if there is corner).',
  'Trena ou D9 Pro ao longo do guarda-corpo. 3 leituras.':
    'Tape measure or D9 Pro along the protective grid. 3 readings.',
  'Altura do topo do guarda-corpo — limita a altura de bancada ou parapeito de marcenaria.':
    'Height of the top of the guardrail — limits the height of the bench or parapet of tailor-made cabinets.',
  'Do NPA até o topo (corrimão/vidro) do guarda-corpo.':
    'From the NPA to the top (corrimon/glass) of the protective grid.',
  'D9 Pro vertical: NPA → topo. 3 leituras.': 'D9 Pro: NPA → top. 3 readings.',
  'Espessura do peitoril/vidro — afeta o encaixe de bancada ou requadro.':
    'Window/glass base thickness — affects bench or reframe fitting.',
  'Espessura do material no topo (vidro, alvenaria ou peitoril).':
    'Thickness of the material at the top (glass, masonry or window base).',
  'Paquímetro ou trena curta.': 'Pachymeter or short tape measure.',
  'Material e estado não cabem só no número.': "Material and state don't just fit in the number.",
  'Anote: vidro, alvenaria ou metal; fixação; se há reforço estrutural previsto.':
    'Write down: glass, masonry or metal; fixation; if there is planned structural reinforcement.',
  'Texto livre.': 'Free text.',
  'Largura do vão sob a escada — define o armário planejado que cabe ali.':
    'Width of the opening under the ladder — defines the planned cabinet that fits there.',
  'Profundidade útil do vão sob o degrau de referência.':
    'Useful depth of the opening under the reference step.',
  'Da face da parede/guarda-corpo até o fundo do vão, no degrau de referência.':
    'From the face of the wall/steel to the bottom of the opening, on the reference step.',
  'Trena: boca → fundo do vão. 3 leituras.':
    'Tape measure: mouth → opening background. 3 readings.',
  'O ponto mais baixo do vão é o que limita o armário mais alto que cabe ali.':
    'The lowest point of the opening is the one that limits the highest cabinet that fits there.',
  'Do piso até o fundo do degrau, no ponto mais baixo que ainda é útil.':
    'From the floor to the bottom of the step, at the lowest point that is still useful.',
  'D9 Pro vertical no ponto mais baixo do vão. 3 leituras.':
    'D9 Pro at the lowest point of the opening. 3 readings.',
  'Número de degraus e o desenho da escada ajudam a planejar as gavetas/portas do armário.':
    'Number of steps and the drawing of the ladder help to plan the drawers/doors of the closet.',
  'Anote: quantos degraus cobre o vão, se a escada é reta ou tem lance, altura de cada degrau se variar.':
    'Write down: how many steps cover the opening, if the ladder is straight or has pitch, the height of each step varies.',
  'Largura do vão do box — restringe o gabinete/porta ao lado.':
    'Width of the opening of the box — restricts the cabinet/door next door.',
  'Face a face do vão onde o box vai encaixar (parede a parede, ou até a borda da base).':
    'Face the opening face where the box will fit (wall the wall, or to the edge of the base).',
  'Trena face a face. 3 leituras.': 'Tape measure face to face. 3 readings.',
  'D. Box e vidros': 'D. Boxing and glass',
  'Profundidade do nicho do box — junto com a largura, fecha a área do banho.':
    'Depth of the box niche — along with the width, closes the bath area.',
  'Da parede de fundo até a linha do box (batente ou face do vidro).':
    'From the bottom wall to the box line (door or glass face mark).',
  'Trena curta: fundo → linha do box. 3 leituras.':
    'Short tape measure: background → box line. 3 readings.',
  'Altura do box — confere com o pé-direito e o requadro de acabamento.':
    'Box height — matches the ceiling height and the finishing frame.',
  'Do NPA até o topo do vidro/estrutura do box.': 'From NPA to the top of the glass/box structure.',
  'D9 Pro vertical: NPA → topo do box. 3 leituras.': 'D9 Pro: NPA → top box. 3 readings.',
  'Tipo de abertura e vidro não cabem só no número.':
    'Type of opening and glass do not fit only in the number.',
  'Anote: correr, articulado ou fixo; vidro incolor ou jateado; novo ou existente.':
    'Write down: run, articulated or fixed; colourless or blasted glass; new or existing.',
  'Comprimento do tampo (eixo maior) — define lugares, passagem e tapete sob a mesa.':
    'Length of the top (largest axis) — defines seats, passage and carpet under the table.',
  'Borda a borda no sentido longo do tampo (não inclua cadeiras). Mesa redonda: diâmetro neste ponto e anote “redonda” nas notas. 3 leituras.':
    'Edge to edge in the long direction of the top (do not include chairs). Round table: diameter at this point and note “round” in the notes. 3 readings.',
  'Trena no tampo, sentido longo. Redonda: diâmetro. 3 leituras no mesmo par de bordas.':
    'Tape measure on top, long direction. Round: diameter. 3 readings on the same pair of edges.',
  'E. Interiores (móveis soltos)': 'E. Interiors (loose furniture)',
  'Largura do tampo (eixo menor) — com o comprimento fecha a planta da mesa.':
    'Width of the top (minor axis) — with length closes the table plan.',
  'Borda a borda no sentido curto. Mesa redonda: N/A (já mediu o diâmetro no comprimento) e anote. 3 leituras.':
    'Edge to edge in the short direction. Round table: N/A (already measured diameter in length) and note. 3 readings.',
  'Trena no tampo, sentido curto. Redonda: N/A. 3 leituras.':
    'Tape measure on top, short direction. Round: N/A. 3 readings.',
  'Altura do tampo ao piso acabado — jantar ~750 mm; centro/lateral costuma ser mais baixo.':
    'Height of the top to the finished floor — dinner ~750 mm; center/side is usually lower.',
  'Do NPA até a face superior do tampo (não até o pé). 3 leituras.':
    'From the NPA to the top of the top (not to the foot). 3 readings.',
  'D9 Pro ou trena vertical: NPA → topo do tampo. 3 leituras.':
    'D9 Pro or vertical tape measure: NPA → top of top. 3 readings.',
  'Vão livre da borda do tampo até a parede ou móvel mais próximo — passagem de cadeira (cerca de 900 mm é o alvo típico).':
    'Free opening from the edge of the top to the nearest wall or furniture — chair passage (about 900 mm is the typical target).',
  'Da borda do tampo até o obstáculo mais apertado (parede, aparador, sofá). Se os quatro lados diferem, meça o menor e anote os outros nas notas. 3 leituras.':
    'From the edge of the top to the tightest obstacle (wall, trimmer, sofa). If the four sides differ, measure the smallest and note the others in the notes. 3 readings.',
  'Trena: borda do tampo → parede/móvel no trecho mais estreito. Anote se um lado é passagem e o outro encosta.':
    'Tape measure: edge of the top → wall/mobile in the narrowest stretch. Note if one side is passage and the other slope.',
  'Uso, forma e se a peça já existe não cabem só no número.':
    'Use, shape and if the piece already exists do not fit only in the number.',
  'Anote: jantar / centro / lateral / escritório; retangular, redonda ou oval; existente ou a comprar; quantos lugares.':
    'Write down: dinner / center / side / office; rectangular, round or oval; existing or to buy; how many seats.',
  'Texto livre: “jantar 8 lugares, retangular, existente”.':
    'Free text: “Dinner 8 places, rectangular, existing”.',
  'Eixo maior do tapete (ou do vão que ele deve cobrir).':
    'Largest axis of the carpet (or the opening it should cover).',
  'No piso, meça o comprimento desejado (ou o tapete existente, borda a borda no sentido longo). 3 leituras.':
    'On the floor, measure the desired length (or the existing carpet, edge to edge in the long direction). 3 readings.',
  'Trena no piso. Existente: borda a borda. A comprar: marque com fita o retângulo e meça. 3 leituras.':
    'Tape measure on the floor. Existing: edge to edge. Buying: Tape dial the rectangle and measure. 3 readings.',
  'Eixo menor — com o comprimento fecha o retângulo no piso.':
    'Smaller axis — with length closes the rectangle on the floor.',
  'No piso, meça a largura (perpendicular ao comprimento). Redondo: N/A e anote o diâmetro no comprimento. 3 leituras.':
    'On the floor, measure the width (perpendicular to length). Round: N/A and note the diameter in length. 3 readings.',
  'Trena no piso, sentido curto. Redondo: N/A. 3 leituras.':
    'Tape measure on the floor, short direction. Round: N/A. 3 readings.',
  'Altura do tapete (pelo) — porta de vai-e-vem e rodízio de cadeira podem bater se for alto.':
    'Height of the carpet (by) — back-and-back door and chair castor can crash if it is high.',
  'Da face do piso acabado até o topo do tapete no ponto mais alto do pelo. Sem peça no local: N/A e anote o tipo (flatweave, felpudo). 3 leituras.':
    'From the face of the finished floor to the top of the carpet at the highest point of the fur. No piece on site: N/A and note the type (flatweave, felt). 3 readings.',
  'Trena curta ou paquímetro: piso → topo do pelo. Só precisa se a porta raspa ou se houver cadeira com rodízio.':
    'Short tape measure or caliper: floor → top of the fur. You only need if the door scrapes or if there is a chair with castor.',
  'Posição em planta: quanto o tapete afasta da parede de referência (entrada, sofá, mesa).':
    'Position in plan: how far the carpet departs from the reference wall (entry, sofa, table).',
  'Da face da parede de referência até a borda mais próxima do tapete (ou da fita que marca o retângulo). Anote qual parede. Sem posição definida: N/A. 3 leituras.':
    'From the face of the reference wall to the nearest edge of the carpet (or the tape marking the rectangle). Write down which wall. No position defined: N/A. 3 readings.',
  'Trena no piso: parede → borda do tapete. Marque no croqui a parede de referência.':
    'Tape measure on the floor: wall → carpet edge. Mark the reference wall in the sketch.',
  'Uso e forma não cabem só no número.': "Use and shape don't just fit in the number.",
  'Anote: sala / jantar / quarto; retangular ou redondo; existente ou a comprar; se fica sob a mesa/sofá.':
    'Write down: living/dining/room; rectangular or round; existing or to buy; if it is under the table/sofa.',
  'Texto livre: “jantar, sob a mesa + 60 cm cada lado, a comprar”.':
    'Free text: “Dinner, under the table + 60 cm each side, to buy”.',
  'Acabamentos (piso, azulejo, materiais)': 'Finishes (thread, tile, materials)',
  'Material e irregularidades visuais (desnível geométrico fica nos módulos Desnível de piso / Desaprumo).':
    'Material and visual irregularities (geometric level difference is in the modules Floor level difference / Disappropriation).',
  'Anote: tipo e tamanho aproximado de piso/azulejo, altura de revestimento, rachaduras, o que é fixo vs móvel. Não use esta etapa para calcular inclinação — use Desnível de piso/parede.':
    'Write down: approximate type and size of floor/blue, coating height, cracks, which is fixed vs movable. Do not use this step to calculate slope — use Floor/wall level difference.',
  'Etapa de texto: material e irregularidades visuais. Se quiser amostra de azulejo, régua ou trena de 5 m. Inclinação geométrica = módulos de desnível.':
    'Text step: material and visual irregularities. If you want sample tile, ruler or tape measure of 5 m. Geometric tilt = level difference modules.',
  'F. Acabamentos': 'F. Finishes',
  'Conferir esquadro e consistência': 'Check frame and consistency',
  'Antes de encerrar, valide se perímetro + diagonais fazem sentido.':
    'Before closing, validate if perimeter + diagonals make sense.',
  'Compare diagonal 1 e 2. Some trechos de parede e confira com medidas opostas. Se o spread das 3 leituras de algum ponto passou da tolerância, refaça esse ponto.':
    'Compare diagonal 1 and 2. Add portions of wall and check with opposite measures. If the spread of the 3 readings of some point has passed from tolerance, retrace this point.',
  'Releia com Mileseey D9 Pro os vãos longos e com trena de 5 m os detalhes. Compare diagonais e soma das paredes. Pontos em recoleta: meça de novo.':
    'Read with Mileseey D9 Pro the long openings and tape measure of 5 m the details. Compare diagonals and sum of walls. Recollect points: measure again.',
  'Verificação final': 'Final verification',
  'Medidas extras (o que não está no checklist)': 'Extra measures (which is not on the checklist)',
  'Nenhum catálogo cobre 100% dos ambientes. Use os slots abaixo para uma dimensão avulsa com nome livre. Nichos, soleiras e splits têm módulos próprios — prefira-os quando couber.':
    'No catalog covers 100% of the environments. Use the slots below for a single dimension with a free name. Niches, port thresholds and splits have their own modules — prefer them when it fits.',
  'Em cada “Medida extra N”, digite um nome claro do que está medindo e as 3 leituras. Se não precisar de um slot, marque N/A ou pule. Ative/desative o módulo “Medidas extras” no início se quiser esconder tudo.':
    'In each “Extra N Measure”, enter a clear name of what you’re measuring and the 3 readings. If you don’t need a slot, mark N/A or jump. Enable/disable the “Extra Measures” module at first if you want to hide everything.',
  'Slots livres (até 10): nomeie o vão e meça 3 vezes (D9 Pro ou trena). Prefira mm. Se não usar um slot, N/A ou pule.':
    'Free slots (up to 10): Name the opening and measure 3 times (D9 Pro or tape measure). Choose mm. If you do not use a slot, N/A or jump.',
  'Medidas extras': 'Additional measures',
  'Slot livre para algo importante que não está nas etapas anteriores.':
    'Free slot for something important that is not in the previous steps.',
  'Dê um nome no campo “O que está medindo?” e faça 3 leituras do mesmo vão. Ex.: “altura do peitoril do ar-condicionado”, “largura do nicho”.':
    'Give a name in the field “What are you measuring?” and do 3 readings of the same opening. e.g. “height of the base of the air-conditioning window”, “width of the niche”.',
  'Primeiro nomeie o que é (ex.: “nicho sob escada”). Depois 3 leituras do mesmo vão com D9 Pro ou trena → média / mín / seguro.':
    'First name what it is (e.g., “niche under ladder”). Then 3 readings of the same opening with D9 Pro or tape measure → medium / minimum / safe.',
  'Segundo slot livre.': 'Second free slot.',
  'Nomeie o que está medindo e colete 3 leituras. N/A se não usar.':
    'Name the item and take 3 readings. Mark N/A if this slot is unused.',
  'Nomeie o vão e meça 3 vezes (D9 Pro ou trena de 5 m). N/A se este slot não for necessário.':
    'Name the opening and measure 3 times (D9 Pro or 5 m tape measure). N/A if this slot is not required.',
  'Terceiro slot livre.': 'Third slot free.',
  'Nomeie e meça 3 vezes o mesmo ponto. N/A se não usar.':
    'Name and measure 3 times the same point. N/A if not used.',
  'Quarto slot livre.': 'Room slot clear.',
  'Nomeie e meça 3 vezes. N/A se não usar.': 'Name and measure 3 times. N/A if not used.',
  'Quinto slot livre.': 'Fifth slot free.',
  'Sexto slot livre.': 'Sixth slot free.',
  'Sétimo slot livre.': 'Seventh slot free.',
  'Oitavo slot livre.': 'Eighth slot free.',
  'Nono slot livre.': 'Ninth slot free.',
  'Décimo slot livre — teto do módulo extras (F3.a).':
    'Tenth free slot — extra module roof (F3.a).',
  'Nomeie e meça 3 vezes. Se ainda faltar algo, anote no croqui/foto e use as notas da revisão — ou adicione um tipo de elemento no intake.':
    'Name and measure 3 times. If something is missing, write down in the sketch/photo and use the revision notes — or add a type of element to the Scope.',
  'Último slot: nomeie e meça 3 vezes. Preferir tipos dedicados (nicho, corrida, split, mesa, tapete) quando couber.':
    'Last slot: Name and measure 3 times. Prefer dedicated types (niche, cabinet run, split, table, carpet) when fit.',
  'Olhando a pia de frente: X cresce da borda esquerda da pedra para a direita; Y sobe do piso acabado de referência do projeto (o mesmo NPA/datum do levantamento); Z sai da face acabada da parede do fundo. Para peças, registre a borda esquerda, a base e o fundo. Centros de furos e conexões são identificados como CENTRO. A posição da pedra na parede é coletada à parte: X na parede = X da pedra na parede + X local da peça. Y mantém o zero no piso e Z na parede. Z negativo indica embutimento. O percurso só numera as paredes.':
    'Face the sink from inside the room. X increases to the right from the left edge of the worktop. Y rises from the project’s finished floor reference (the survey NPA/datum). Z extends from the finished face of the back wall into the room. For each part, record its left edge, base and rear face. Label the centers of holes and connections CENTER. Measure the worktop position separately: wall X equals worktop X on the wall plus the local X of the part. Y is zero at the floor and Z is zero at the wall. Negative Z indicates a recessed part. The survey route determines wall numbering only.',
  'Olhe a parede de frente, pelo interior do ambiente. X = 0 no canto esquerdo e cresce para a direita; Y = 0 no piso e cresce para cima; Z = 0 na face da parede e cresce em sua direção. O percurso só numera as paredes.':
    'Face the wall from inside the room. X is zero at the left corner and increases to the right. Y is zero at the floor and increases upward. Z is zero at the wall face and increases toward you. The survey route determines wall numbering only.',
  'Horizontal (X)': 'Horizontal (X)',
  'Altura (Y)': 'Height (Y)',
  'Profundidade (Z)': 'Depth (Z)',
  'Canto esquerdo da parede': 'Left corner of the wall',
  'Canto direito da parede': 'Right corner of the wall',
  'Piso acabado': 'Floor finished',
  'Teto alto desta parede': 'High ceiling of this wall',
  'Face da parede → ambiente': 'Face of the wall → environment',
  'Face da parede → embutido': 'Face of the wall → embedded',
  'Borda esquerda': 'Left edge',
  Centro: 'Centre',
  'Borda direita': 'Right edge',
  'Base do elemento': 'Base of element',
  'Topo do elemento': 'Element top',
  'Face traseira do elemento': 'Rear face of element',
  'Centro da profundidade': 'Center of depth',
  'Face frontal do elemento': 'Front face of the element',
  'Pedra / tampo': 'Stone/top',
  'Chapa horizontal; meça a espessura real, sem somar a saia.':
    'Horizontal plate; measure the actual thickness without adding the skirt.',
  'Referências e condição da pedra': 'References and condition of the stone',
  'Identifique parede do fundo, formato (reto ou trecho de L/U), material, acabamento e condição observada. Este conjunto representa UMA pedra/trecho reto. Para L/U, cadastre outro conjunto para cada trecho e identifique a junção nas notas; uma largura não descreve os retornos. Marque a origem no croqui. Registre emendas, quinas, balanços e folgas junto às paredes/vizinhos, com medidas extras se necessário.':
    'Identify the wall of the background, shape (straight or stretch of L/U), material, finish and condition observed. This set represents A stone/straight. For L/U, register another set for each stretch and identify the junction in the notes; a width does not describe the returns. Mark the origin in the sketch. Register amendments, quinas, swings and clearances next to the walls/neighbours, with extra measures if necessary.',
  'X da pedra · parede → borda esquerda': 'Stone X · wall → left edge',
  'Olhando a parede de frente pelo interior, meça do canto ESQUERDO da parede até a borda ESQUERDA da pedra. Esta é a ligação entre a origem da parede e a origem local do conjunto.':
    'Looking at the wall facing the inside, measure from the corner LEFT from the wall to the edge LEFT from the stone. This is the link between the origin of the wall and the local origin of the set.',
  'Z da pedra · parede → fundo': 'Stone Z · wall → background',
  'Da face acabada da parede do fundo até a borda traseira da pedra. Zero é válido se estiver encostada.':
    'From the finished face of the bottom wall to the back edge of the stone. Zero is valid if it is leaned against.',
  'Comprimento total da pedra · X': 'Total length of stone · X',
  'Da extremidade esquerda à direita da pedra. Inclua as bordas externas; identifique cada trecho quando houver retorno.':
    'From the left end to the right of the stone. Include the outer edges; identify each section when there is return.',
  'Profundidade total da pedra · Z': 'Total depth of stone · Z',
  'Da borda traseira à borda frontal da pedra. Não confunda com o corpo da cuba.':
    'From the rear edge to the front edge of the stone. Do not confuse with the body of the sink basin.',
  'Espessura real da pedra': 'Real stone thickness',
  'Meça a espessura da chapa em trecho acessível. Não use a altura da saia como espessura.':
    'Measure the thickness of the sheet in accessible stretch. Do not use the height of the skirt as thickness.',
  'Piso → topo · esquerda': 'Floor → top · left',
  'Do piso acabado até a face superior da pedra, no lado esquerdo. Use o mesmo datum de nível do projeto nas três posições. Repita no MESMO ponto; os três locais têm registros separados para preservar o desnível.':
    'From the finished floor to the top of the stone, on the left side. Use the same design level dateum in the three positions. Repeat at the SAME dot; the three sites have separate records to preserve the level difference.',
  'Piso → topo · centro': 'Floor → top · center',
  'Do piso acabado até a face superior da pedra, no centro. Use o mesmo datum de nível do projeto nas três posições. Repita no MESMO ponto; os três locais têm registros separados para preservar o desnível.':
    'From the finished floor to the top face of the stone, in the center. Use the same design level datum in the three positions. Repeat at the SAME dot; the three sites have separate records to preserve the level difference.',
  'Piso → topo · direita': 'Floor → top · right',
  'Do piso acabado até a face superior da pedra, no lado direito. Use o mesmo datum de nível do projeto nas três posições. Repita no MESMO ponto; os três locais têm registros separados para preservar o desnível.':
    'From the finished floor to the top of the stone, on the right side. Use the same design level datum in the three positions. Repeat at the SAME point; the three sites have separate records to preserve the level difference.',
  'Piso → face inferior da pedra': 'Floor → Bottom face of the stone',
  'Do piso acabado até a face inferior da chapa, no centro. Não meça até a cuba, saia ou suporte; cada um tem seu próprio registro.':
    'From the finished floor to the bottom of the plate, in the center. Do not measure up to the sink basin, exit or support; each has its own record.',
  'Foto frontal da pia': 'Front photo of the sink',
  'Mostre o conjunto inteiro e a origem X. Anexe a foto com escala e identificação da peça, ou indique uma foto/ponto de evidência já registrado. Nas notas, identifique o que a imagem mostra.':
    'Show the entire set and source X. Attach the photo with scale and piece identification, or enter a photo/point of evidence already registered. In the notes, identify what the image shows.',
  'Foto superior da pedra': 'Top picture of the stone',
  'Mostre cuba, bordas, furos e encontro com a parede. Anexe a foto com escala e identificação da peça, ou indique uma foto/ponto de evidência já registrado. Nas notas, identifique o que a imagem mostra.':
    'Show sink basin, edges, holes and encounter with the wall. Attach the photo with scale and piece identification, or indicate a photo/point of evidence already recorded. In the notes, identify what the image shows.',
  'Foto geral sob a pia': 'General photo under the sink',
  'Mostre cuba, sifão, shaft, suportes, pontos e acessos sem pressupor que estão livres. Anexe a foto com escala e identificação da peça, ou indique uma foto/ponto de evidência já registrado. Nas notas, identifique o que a imagem mostra.':
    'Show sink basin, siphon, shaft, supports, dots and accesses without assuming they are free. Attach the photo with scale and piece identification, or enter a photo/point of evidence already registered. In the notes, identify what the image shows.',
  Cuba: 'Sink Basin',
  'Recipiente da pia, incluindo o corpo que ocupa espaço por baixo.':
    'Container of the sink, including the body that occupies space underneath.',
  'X · borda esquerda': 'X · left edge',
  'Da borda ESQUERDA da pedra até borda esquerda do componente, horizontalmente. Zero é válido; valor negativo significa à esquerda da pedra.':
    'From the LEFT edge of the stone to the left edge of the component, horizontally. Zero is valid; negative value means to the left of the stone.',
  'Y · base': 'Y · base',
  'Do piso acabado até o ponto MAIS BAIXO do componente.':
    'From finished floor to LOWER part point.',
  'Z · fundo': 'Z · background',
  'Da face acabada da parede do fundo até o limite TRASEIRO do componente, perpendicular à parede. Zero significa encostado; Z negativo indica um limite embutido atrás da face da parede.':
    'From the finished face of the bottom wall to the THROUGH edge of the component, perpendicular to the wall. Zero means leaning; negative Z indicates an embedded limit behind the wall face.',
  'Largura X externa': 'External X Width',
  'Meça de esquerda a direita a maior largura ocupada, incluindo saliências e fixações.':
    'Measure from left to right the largest width occupied, including protrusions and anchorages.',
  'Altura Y externa': 'External Y height',
  'Meça de baixo para cima a altura total ocupada, do ponto mais baixo ao mais alto.':
    'Measure from bottom to top the total height occupied, from the lowest point to the highest.',
  'Profundidade Z externa': 'External Z depth',
  'Meça do fundo para a frente a profundidade total ocupada, incluindo conexões e saliências.':
    'Measure from the bottom to the front the full depth occupied, including connections and protrusions.',
  'Largura interna da cuba · X': 'Internal width of the sink basin · X',
  'Entre faces internas esquerda e direita; não equivale ao recorte da pedra.':
    'Between internal sides left and right; it does not equal the cut of the stone.',
  'Profundidade interna da cuba · Z': 'Internal depth of the sink basin · Z',
  'Entre as faces internas traseira e frontal.': 'Between the internal sides rear and front.',
  'Altura interna da cuba · Y': 'Internal height of the sink basin · Y',
  'Do fundo interno à borda superior da cuba, na vertical.':
    'From the inner bottom to the upper edge of the sink basin, vertically.',
  'Recorte na pedra · largura X': 'Cut in stone · width X',
  'Meça SOMENTE se o recorte real estiver acessível. Não use a largura externa da cuba. Se oculto, registre NÃO MEDIDO, motivo e evidência.':
    'Measure ONLY if the actual clipping is accessible. Do not use the external width of the sink basin. If hidden, register NOT MEASURED, motive and evidence.',
  'Recorte na pedra · profundidade Z': 'Cut in stone · depth Z',
  'Meça SOMENTE a abertura real acessível na pedra; nunca estime pelo corpo da cuba.':
    'Measure only the real opening accessible in the stone; never estimate by the body of the sink basin.',
  'Válvula da cuba · centro X': 'Sink Basin Valve · Center X',
  'Da borda esquerda da pedra até o CENTRO da válvula de saída da cuba.':
    'From the left edge of the stone to the exit valve CENTER of the sink basin.',
  'Válvula da cuba · centro Y': 'Valve of the sink basin · centre Y',
  'Do piso acabado até o CENTRO da conexão de saída da cuba.':
    'From the finished floor to the exit connection CENTER of the sink basin.',
  'Válvula da cuba · centro Z': 'Sink Basin Valve · Center Z',
  'Da parede do fundo até o CENTRO da conexão de saída da cuba.':
    'From the bottom wall to the exit connection CENTER of the sink basin.',
  'Diâmetro medido da saída': 'Measured output diameter',
  'Registre o diâmetro efetivamente medido e identifique nas notas se é interno ou externo. Não deduza pela aparência.':
    'Record the diameter effectively measured and identify in the notes whether it is internal or external. Do not deduce by appearance.',
  'Tipo, recorte e encontros da cuba': 'Like, clipping and meetings of the sink basin',
  'Informe tipo (embutida, sobreposta, integrada ou outra), modelo visível, formato/cantos, borda de apoio, extravasor e condição. Identifique restrições para medir recorte e folgas até pedra, saia ou outras cubas.':
    'Inform type (built, superimposed, integrated or other), visible model, shape/songs, support edge, extravasator and condition. Identify restrictions to measure cutout and clearances up to stone, skirt or other basins of the sink.',
  'Fotos superior e inferior da cuba': 'Upper and lower pictures of the sink basin',
  'Identifique a mesma cuba nas duas vistas e destaque a saída. Anexe a foto com escala e identificação da peça, ou indique uma foto/ponto de evidência já registrado. Nas notas, identifique o que a imagem mostra.':
    'Identify the same basin in the sink in both views and highlight the output. Attach the photo with scale and identification of the piece, or indicate a photo/point of evidence already registered. In the notes, identify what the image shows.',
  Frontão: 'Front',
  'Pedra vertical contra a parede, ACIMA do tampo; não é saia nem guarnição.':
    'Vertical stone against the wall, OVER the top; it is neither skirt nor trim.',
  'Encontros e retornos do frontão': 'Meetings and returns of the front',
  'Identifique parede/trecho, retorno lateral, juntas, folgas e condição. Mantenha os eixos da parede de referência: X lateral, Y altura, Z profundidade. No frontão do fundo, a espessura ocupa Z; no retorno lateral, ocupa X e o comprimento acompanha Z. Meça cada trecho separadamente, olhando na mesma direção da pia.':
    'Identify wall/shaft, lateral return, joints, clearances and condition. Keep the axes of the reference wall: X lateral, Y height, Z depth. On the bottom front, the thickness occupies Z; on the lateral return, it occupies X and the length accompanies Z. Measure each section separately, looking in the same direction as the sink.',
  'Foto e identificação': 'Photo and identification',
  'Anexe a foto com escala e identificação da peça, ou indique uma foto/ponto de evidência já registrado. Nas notas, identifique o que a imagem mostra.':
    'Attach the photo with scale and piece identification, or enter a photo/point of evidence already registered. In the notes, identify what the image shows.',
  'Guarnição / borda elevada': 'Garnishing / high edge',
  'Borda que sobe ACIMA do tampo para conter água; identifique cada lado.':
    'Embroidery that rises ACIMA from the top to contain water; identify each side.',
  'Lado e perfil da guarnição': 'Endowment side and profile',
  'Identifique lado frontal, traseiro, esquerdo ou direito, perfil e encontro. Cadastre cada trecho; mantenha X/Y/Z fixos mesmo numa peça lateral.':
    'Identify front, rear, left or right side, profile and match. Register each stretch; keep X/Y/Z fixed even in a side piece.',
  'Saia da pedra': 'Get out of the stone',
  'Faixa vertical que desce ABAIXO do tampo, na frente ou na lateral.':
    'Vertical strip that descends ABAIXO from the top, on the front or on the side.',
  'Lado, espessura e recuo da saia': 'Side, thickness and indentation of skirt',
  'Identifique o lado e as emendas. Registre folgas internas e recuo em relação à borda da pedra; o volume medido inclui toda a faixa. Não trate a altura da saia como espessura da chapa.':
    'Identify the side and the seams. Register internal slacks and indentation relative to the edge of the stone; the measured volume includes the entire strip. Do not treat the height of the skirt as thickness of the plate.',
  'Torneira / furo': 'Tap/hole',
  'Torneira e seu furo; o centro do furo é medido separado do volume da peça.':
    'Tap and its hole; the center of the hole is measured separately from the volume of the part.',
  'Furo · centro X': 'Hole · centre X',
  'Da borda esquerda da pedra até o CENTRO do furo.':
    'From the left edge of the stone to the hole CENTER.',
  'Furo · centro Y': 'Hole · centre Y',
  'Do piso acabado até o CENTRO do furo na superfície que recebe a torneira.':
    'From the finished floor to the hole CENTER on the surface that receives the tap.',
  'Furo · centro Z': 'Hole · centre Z',
  'Da parede do fundo até o CENTRO do furo.': 'From the back wall to the hole center.',
  'Diâmetro do furo acessível': 'Affordable bore diameter',
  'Meça a abertura real se acessível. Se a torneira esconder o furo, registre NÃO MEDIDO com motivo/evidência; não deduza do corpo da torneira.':
    'Measure the actual opening if accessible. If the tap hides the hole, register NOT MEASURED with motive/evidence; do not deduct from the tap body.',
  'Tipo, fixação e furos adicionais': 'Type, attachment and additional holes',
  'Informe torneira de parede ou de mesa, tipo e fixação observável. Cadastre cada torneira/furo separadamente; identifique furos sem peça e ocupação sob o tampo.':
    'Inform wall or table faucet, type and observable fixture. Register each tap/hole separately; identify holes without part and occupancy under the top.',
  'Sifão e tubulação aparente': 'Syphon and apparent piping',
  'Volume total ocupado sob a cuba, incluindo curvas e conexões.':
    'Total volume occupied under the sink basin, including curves and connections.',
  'Trajeto e acesso ao sifão': 'Path and access to the syphon',
  'Descreva trajeto, conexões, pontos rígidos/flexíveis e acesso à desmontagem. Meça o volume na posição encontrada. Identifique a saída da cuba e o ponto de esgoto associados; não estime o trajeto oculto.':
    'Describe path, connections, rigid/flexible points and access to disassembly. Measure the volume in the position found. Identify the exit of the sink basin and the associated sewer point; do not estimate the hidden path.',
  'Foto do sifão e conexões': 'Photo of the syphon and connections',
  'Mostre todo o percurso visível e os limites do volume medido. Anexe a foto com escala e identificação da peça, ou indique uma foto/ponto de evidência já registrado. Nas notas, identifique o que a imagem mostra.':
    'Show the entire visible path and the limits of the measured volume. Attach the photo with scale and piece identification, or enter a photo/point of evidence already registered. In the notes, identify what the image shows.',
  'Shaft / fechamento técnico': 'Shaft / technical closure',
  'Caixa, prumada ou fechamento que ocupa espaço e pode exigir acesso.':
    'Box, service riser or closing that occupies space and may require access.',
  'Fechamento e inspeção do shaft': 'Shaft closing and inspection',
  'Descreva material, irregularidades, tampa de inspeção e faces acessíveis. Meça a envoltória externa, sem pressupor dimensões internas ou do trecho oculto.':
    'Describe material, irregularities, inspection cover and accessible faces. Measure the outer envelope, without presupposing internal dimensions or hidden stretch.',
  'Água / registro / conexão': 'Water/registration/connection',
  'Cada ponto de água fria/quente e registro, identificado individualmente.':
    'Each point of cold/hot water and record, identified individually.',
  'Conexão · centro X': 'Connection · centre X',
  'Da borda esquerda da pedra até o CENTRO da conexão/caixa identificada. Este centro não é a borda da envoltória.':
    'From the left edge of the stone to the identified connection/box CENTER. This center is not the edge of the envelope.',
  'Conexão · centro Y': 'Connection · Y centre',
  'Do piso acabado até o CENTRO da conexão/caixa identificada.':
    'From the finished floor to the identified connection/box CENTER.',
  'Conexão · centro Z': 'Connection · centre Z',
  'Da parede do fundo até o CENTRO da conexão/caixa identificada.':
    'From the bottom wall to the identified connection/box CENTER.',
  'Diâmetro medido da conexão': 'Measured connection diameter',
  'Identifique qual conexão e se o diâmetro é interno ou externo. Marca nominal visível deve ir nas notas, sem virar medida.':
    'Identify which connection and whether the diameter is internal or external. Nominal mark visible must go on the notes without being measured.',
  'Água, conexões e acesso': 'Water, connections and access',
  'Identifique fria/quente, registro, conexão e mangueira, condição aparente e o espaço necessário para acessar o ponto. A envoltória externa e o CENTRO da conexão têm registros separados.':
    'Identify cold/hot, record, connection and hose, apparent condition and the space needed to access the point. The external wrap and connection CENTER have separate records.',
  'Ponto de esgoto': 'Sewage point',
  'Saída no piso/parede, medida pelo centro e com sua projeção real.':
    'Exit on the floor/wall, measured by the center and with its actual projection.',
  'Diâmetro medido do esgoto': 'Measured diameter of the sewer',
  'Meça o diâmetro acessível e indique interno/externo. Não deduza pelo sifão conectado.':
    'Measure the accessible diameter and indicate internal/external. Do not deduct by connected syphon.',
  'Superfície e conexão do esgoto': 'Sewage surface and connection',
  'Informe se está no piso ou na parede e a conexão com o sifão. Registre condição observável e acesso; dimensões incluem conexões aparentes.':
    'Tell us if you are on the floor or wall and the connection to the siphon. Register observable condition and access; dimensions include apparent connections.',
  'Gás / registro': 'Gas/registration',
  'Ponto ou registro existente e sua envoltória, sem intervenções.':
    'Existing point or record and its envelope, without interventions.',
  'Identificação e acesso ao gás': 'Identification and access to gas',
  'Identifique o ponto e a projeção do registro/conexões na posição observada. Registre acessibilidade e elementos próximos; não desconecte nem manobre para coletar medidas.':
    'Identify the point and projection of the record/connections in the observed position. Register accessibility and nearby elements; do not disconnect or maneuver to collect measurements.',
  'Tomada / caixa elétrica': 'Take/Electric box',
  'Caixa, placa, plugue e projeções presentes sob ou junto à pia.':
    'Box, plate, plug and projections present under or next to the sink.',
  'Placa, plugue e acesso': 'Plate, plug and access',
  'Identifique cada ponto e se a envoltória inclui plugue conectado. Registre acesso e posição aparente; não abra a caixa para medir.':
    'Identify each point and if the wrap includes connected plug. Register access and apparent position; do not open the box to measure.',
  'Mão-francesa / grapa': 'French Hand/grape',
  'Cadastre MF-01, MF-02… da ESQUERDA para a DIREITA; cada suporte tem medidas próprias.':
    'Register MF-01, MF-02... from LEFT TO RIGHT; each support has its own measures.',
  'Braço horizontal · alcance Z': 'Horizontal arm · Z range',
  'Da fixação traseira à ponta do braço sob a pedra. Meça cada suporte separadamente.':
    'From the rear to the end of the arm under the stone. Measure each support separately.',
  'Braço vertical · altura Y': 'Vertical arm · height Y',
  'Do extremo inferior ao superior do braço junto à parede.':
    'From the lower end to the upper arm next to the wall.',
  'Largura da seção do suporte': 'Width of support section',
  'Meça a largura da seção do perfil/chapa; identifique o trecho nas notas.':
    'Measure the width of the profile/hat section; identify the snippet in the notes.',
  'Espessura da seção do suporte': 'Support section thickness',
  'Meça somente a espessura acessível do perfil/chapa. Não estime por foto ou pela largura.':
    'Measure only the accessible profile/plate thickness. Do not estimate by photo or width.',
  'Tipo, fixação e folgas do suporte': 'Type, fixing and stand clearances',
  'Identifique material, perfil, diagonal/reforço e fixações/calços visíveis, condição observada e folgas até borda da pedra, saia, cuba e sifão. Inclua saliências no volume externo; anote medidas extras de interferências. Não conclua capacidade estrutural.':
    'Identify material, profile, diagonal/strength and visible anchorages/foots, condition observed and clearances to the edge of the stone, skirt, basin of the sink and siphon. Include protrusions in the external volume; note extra interference measures. Do not complete structural capacity.',
  'MF · foto frontal com escala': 'MF · front photo with scale',
  'Mostre identificação MF e a posição da fixação. Anexe a foto com escala e identificação da peça, ou indique uma foto/ponto de evidência já registrado. Nas notas, identifique o que a imagem mostra.':
    'Show MF identification and attachment position. Attach the photo with scale and piece identification, or enter a photo/point of evidence already registered. In the notes, identify what the image shows.',
  'MF · foto lateral com escala': 'MF · lateral photo with scale',
  'Mostre braços, reforço, ponto mais baixo e alcance sob a pedra. Anexe a foto com escala e identificação da peça, ou indique uma foto/ponto de evidência já registrado. Nas notas, identifique o que a imagem mostra.':
    'Show arms, reinforcement, lower point and range under the stone. Attach the photo with scale and identification of the piece, or enter a photo/point of evidence already registered. In the notes, identify what the image shows.',
  'Outro apoio / pé / base': 'Other support / foot / base',
  'Outros apoios físicos, além das mãos-francesas; um registro por peça.':
    'Other physical support, in addition to French hands; one record per piece.',
  'Tipo de apoio e condição': 'Type of support and condition',
  'Identifique pé, alvenaria, base, rodapé ou outro apoio, material e condição observada. Registre contato com piso/pedra e folgas; não faça avaliação de capacidade estrutural.':
    'Identify foot, masonry, base, baseboard or other support, material and condition observed. Register contact with floor/stone and clearances; do not evaluate structural capacity.',
  'Espaço livre / acesso': 'Free space / access',
  'Vão livre efetivamente medido para inspeção/manutenção; não é dimensão de armário.':
    'Free opening effectively measured for inspection/maintenance; it is not closet size.',
  'Do piso acabado até o ponto MAIS BAIXO do espaço livre.':
    'From the finished floor to the LOWER point of the free space.',
  'Da face acabada da parede do fundo até o limite TRASEIRO do espaço livre, perpendicular à parede. Zero significa encostado; Z negativo indica um limite embutido atrás da face da parede.':
    'From the finished face of the bottom wall to the THROUGH limit of the free space, perpendicular to the wall. Zero means leaning; negative Z indicates an embedded limit behind the face of the wall.',
  'Largura X livre': 'Free X Width',
  'Meça de esquerda a direita a largura desobstruída.':
    'Measure from left to right the width clear.',
  'Altura Y livre': 'Free Y height',
  'Meça de baixo para cima a altura desobstruída.': 'Measure from the bottom up the clear height.',
  'Profundidade Z livre': 'Free Z depth',
  'Meça do fundo para a frente a profundidade desobstruída.':
    'Measure from the bottom to the front the clear depth.',
  'Finalidade e limites do acesso': 'Purpose and limits of access',
  'Identifique o que precisa ser acessado, as faces que limitam o vão e obstáculos móveis/fixos. Meça o espaço existente; não transforme essa medida em dimensão de projeto de armário.':
    'Identify what needs to be accessed, the faces that limit the opening and moving/fixed obstacles. Measure the existing space; do not turn this measure into a closet design dimension.',
});
const NUMBERED_ENGLISH = Object.freeze({
  'Comprimento Parede {n}': 'Length Wall {0}',
  'Largura zona {n}': 'Zone {0} width',
  'Diagonal {n}': 'Diagonal {0}',
  'Altura Rodapé {n}': 'Height Baseboard {0}',
  'Espessura Rodapé {n}': 'Baseboard Thickness {0}',
  'Pé-direito canto {n}': 'Ceiling height corner {0}',
  'Pé-direito meio P{n}': 'Ceiling height at the midpoint of wall P{0}',
  'Largura Porta {n}': 'Width Door {0}',
  'Altura Porta {n}': 'Height Door {0}',
  'Posição Porta {n}': 'Position Door {0}',
  'Espessura vão Porta {n}': 'Thickness opening Door {0}',
  'Diagonal {n} Porta {n}': 'Diagonal {0} Door {1}',
  'Peitoril Janela {n}': 'Window Base Window {0}',
  'Altura vão Janela {n}': 'Height Aperture Window {0}',
  'Largura Janela {n}': 'Width Window {0}',
  'Posição Janela {n}': 'Position Window {0}',
  'Espessura vão Janela {n}': 'Thickness opening Window {0}',
  'Diagonal {n} Janela {n}': 'Diagonal {0} Window {1}',
  'Largura Pilar {n}': 'Column Width {0}',
  'Profundidade Pilar {n}': 'Column Depth {0}',
  'Pilar {n} → parede A': 'Column {0} → wall A',
  'Pilar {n} → parede B': 'Column {0} → wall B',
  'Vão livre Pilar {n}': 'Free opening Column {0}',
  'Pé-dir. sob Rebaixo {n}': 'Foot-dir. Under low ceiling {0}',
  'Prof. Rebaixo {n}': 'Prof. Ceiling demoted {0}',
  'Comp. em planta Rebaixo {n}': 'Comp. on lowered ceiling plant {0}',
  'Larg. em planta Rebaixo {n}': 'Larg. in lowered ceiling plant {0}',
  'Canto {n} da face inferior, Rebaixo {n}': 'Corner {0} of the lower face, Lowered ceiling {1}',
  'Comprimento Bancada {n}': 'Length Bench {0}',
  'Profundidade Bancada {n}': 'Bench Depth {0}',
  'Altura Bancada {n}': 'Height Countertop {0}',
  'Largura Geladeira {n}': 'Width Fridge {0}',
  'Profundidade Geladeira {n}': 'Depth Fridge {0}',
  'Altura Geladeira {n}': 'Height Fridge {0}',
  'Largura Fogão {n}': 'Width Stove {0}',
  'Largura externa Pia {n}': 'External width Pia {0}',
  'Altura Pia {n}': 'Height Pia {0}',
  'Centro X Tomada {n}': 'Outlet {0} center X',
  'Altura Tomada {n}': 'Taken Height {0}',
  'Largura da placa Tomada {n}': 'Outlet {0} cover plate width',
  'Altura da placa Tomada {n}': 'Outlet {0} cover plate height',
  'Profundidade da placa Tomada {n}': 'Outlet {0} cover plate projection',
  'Centro X Interruptor {n}': 'Center X Switch {0}',
  'Altura Interruptor {n}': 'Switch Height {0}',
  'Largura da placa Interruptor {n}': 'Width of the Switch card {0}',
  'Altura da placa Interruptor {n}': 'Plate height Switch {0}',
  'Profundidade da placa Interruptor {n}': 'Depth of the Switch {0} board',
  'Largura quadro {n}': 'Table {0} width',
  'Altura caixa quadro {n}': 'Height Box Table {0}',
  'Base quadro {n} (NPA)': 'Table {0} base (NPA)',
  'Cota piso h{n} (par {n})': 'Dimension floor h{0} (par {1})',
  'Distância L par piso {n}': 'Distance L pair floor {0}',
  'Δx desaprumo {n}': 'Δx clearance {0}',
  'H desaprumo {n}': 'H detachment {0}',
  'Largura vão cortina {n}': 'Width opening curtain {0}',
  'Altura vão cortina {n}': 'Height curtain opening {0}',
  'Queda cortina {n}': 'Curtain Fall {0}',
  'Altura trilho cortina {n}': 'Height Curtain Track {0}',
  'Lateral E cortina {n}': 'Side And Curtain {0}',
  'Lateral D cortina {n}': 'Side D curtain {0}',
  'Folga profundidade cortina {n}': 'Leaf depth curtain {0}',
  'Largura Nicho {n}': 'Width Niche {0}',
  'Altura Nicho {n}': 'Height Niche {0}',
  'Profundidade Nicho {n}': 'Depth Nichol {0}',
  'Base Nicho {n} (NPA)': 'Niche Base {0} (NPA)',
  'Largura topo corrida {n}': 'Width top cabinet run {0}',
  'Largura meio corrida {n}': 'Width half cabinet run {0}',
  'Largura base corrida {n}': 'Base width cabinet run {0}',
  'Altura esq. corrida {n}': 'Height sq. cabinet run {0}',
  'Altura dir. corrida {n}': 'Height dir. Cabinet run {0}',
  'Profundidade livre corrida {n}': 'Depth free cabinet run {0}',
  'Diagonal {n} Corrida {n}': 'Diagonal {0} Cabinet run {1}',
  'Largura Viga {n}': 'Width Beam {0}',
  'Queda Viga {n}': 'Beamfall {0}',
  'Posição Viga {n}': 'Position beam {0}',
  'Projeção Sanca {n}': 'Projection Ceiling frame {0}',
  'Queda Sanca {n}': 'Fall Ceiling frame {0}',
  'Altura Soleira {n}': 'Threshold Height {0}',
  'Largura Soleira {n}': 'Threshold Width Door {0}',
  'Profundidade Soleira {n}': 'Depth Door Threshold {0}',
  'Largura Split {n}': 'Split Width {0}',
  'Profundidade Split {n}': 'Split Depth {0}',
  'Base Split {n} (NPA)': 'Split Base {0} (NPA)',
  'Folga topo Split {n}': 'Home Top Split {0}',
  'Largura Prumada {n}': 'Width Service riser {0}',
  'Profundidade Prumada {n}': 'Depth Service riser {0}',
  'Posição Prumada {n}': 'Position Service riser {0}',
  'Largura Torre {n}': 'Width Tower {0}',
  'Profundidade Torre {n}': 'Depth Tower {0}',
  'Altura Torre {n}': 'Height Tower {0}',
  'Base forno Torre {n} (NPA)': 'Base kiln Tower {0} (NPA)',
  'Tomada Torre {n} (NPA)': 'Tower {0} socket (NPA)',
  'Largura Máquina {n}': 'Width Machine {0}',
  'Profundidade Máquina {n}': 'Depth Machine {0}',
  'Altura Máquina {n}': 'Height Machine {0}',
  'Largura Coifa {n}': 'Width Kitchen Exhaustor {0}',
  'Profundidade Coifa {n}': 'Depth Cooking Exhaust {0}',
  'Base Coifa {n} (NPA)': 'Base Range hood {0} (NPA)',
  'Comprimento Guarda-corpo {n}': 'Length Guardrail {0}',
  'Altura Guarda-corpo {n}': 'Height Guardrail {0}',
  'Espessura Guarda-corpo {n}': 'Thickness Guardrail {0}',
  'Largura Vão escada {n}': 'Width Opening ladder {0}',
  'Profundidade Vão escada {n}': 'Depth Opening ladder {0}',
  'Altura baixa Vão escada {n}': 'Low height Opening ladder {0}',
  'Largura Box {n}': 'Width Box {0}',
  'Profundidade Box {n}': 'Depth Box {0}',
  'Altura Box {n}': 'Height Box {0}',
  'Comprimento Mesa {n}': 'Table Length {0}',
  'Largura Mesa {n}': 'Table {0} Width',
  'Altura Mesa {n}': 'Height Table {0}',
  'Circulação Mesa {n}': 'Circulation Table {0}',
  'Comprimento Tapete {n}': 'Length Carpet {0}',
  'Largura Tapete {n}': 'Width Carpet {0}',
  'Espessura Tapete {n}': 'Carpet Thickness {0}',
  'Offset Tapete {n}': 'Offset Carpet {0}',
  'Parede {n} — comprimento (Cint / perímetro)': 'Wall {0} — length (Cint / perimeter)',
  'Segmento {n} do perímetro. Numeração anti-horária desde a entrada. Cota padrão = Int (Cint): face a face de DENTRO.':
    'Perimeter segment {0}. Anti-clock numbering from entry. Default dimension = Int (Cint): face to face of DENTRE.',
  'Olhe a Parede {n} de frente pelo interior. Meça do canto esquerdo ao direito, nas faces ACABADAS INTERNAS (Cint/Lint). Se precisar da cota de fora (fachada), marque Ext (Cext) no seletor Int/Ext. {n} leituras. Notas: o que a parede contém.':
    'Look at Wall {0} from the front through the inside. Measure from the left corner to the right, on the inner faces (Cint/Lint). If you need the outside dimension (stack), mark Ext (Cext) on the Int/Ext selector {1} readings. Notes: what the wall contains.',
  'Largura do espaço — zona {n} (Lint)': 'Space width — zone {0} (Lint)',
  'Zona {n} no percurso anti-horário. Meça parede a parede, perpendicular, nas faces INTERNAS (Lint). Ext só se o projeto pedir largura externa.':
    'Zone {0} in the counterclockwise direction. Measure wall to wall, perpendicular, on the INTERNAL faces (Lint). Ext only if the design asks for external width.',
  'Pilar {n} — largura (Lint)': 'Column {0} — width (Lint)',
  'Dimensão em planta do Pilar {n}. Numere no croqui na ordem anti-horária.':
    'Dimension in Column plant {0}. Number in the sketch in counterclockwise order.',
  'Face mais larga do Pilar {n} (acabada, lado do ambiente — Int).':
    'Broader side of Column {0} (finished, side of the room — Int).',
  'Pilar {n} — profundidade (Pint)': 'Column {0} — depth (Pint)',
  'Quanto o Pilar {n} “entra” no ambiente.': 'When Column {0} “enters” in the room.',
  'Face perpendicular à largura do Pilar {n} (Int).':
    'Face perpendicular to the width of Column {0} (Int).',
  'Pilar {n} — distância à parede adjacente (lado A, Int)':
    'Column {0} — distance from the adjacent wall (front A, Int)',
  'Posiciona o Pilar {n}.': 'Place Column {0}.',
  'Pilar {n} — distância à parede adjacente (lado B, Int)':
    'Column {0} — distance from the adjacent wall (side B, Int)',
  'Fecha a posição do Pilar {n}.': 'Close the position of Column {0}.',
  'Pilar {n} — vão livre de circulação (Lint)': 'Column {0} — Free movement (Lint)',
  'Menor largura livre ao lado do Pilar {n} no caminho principal (Int).':
    'Lower free width next to Column {0} on the main path (Int).',
  'Diagonal {n} do ambiente (Dint)': 'Environment Diagonal {0} (Dint)',
  'Pé-direito — canto {n}': 'Ceiling height — corner {0}',
  'Canto {n} do perímetro (malha mínima de extremos).':
    'Corner {0} of the perimeter (minimum edge mesh).',
  'Do NPA ao teto no canto {n} (ordem anti-horária no croqui). {n} leituras. Se este canto não existir (qtd de paredes menor): o guia oculta o passo.':
    'From NPA to ceiling in corner {0} (counterclockwise order in the sketch). {1} readings. If this corner does not exist (smaller wall qtd): the guide hides the step.',
  'Canto {n} — ativo quando o intake tem {n}+ paredes (cômodo não retangular).':
    'Corner {0} — active when the Scope has {1}+ walls (non-rectangular dresser).',
  'Pé-direito — meio da Parede {n} (amostra)': 'Ceiling height — middle Wall {0} (sample)',
  'Amostra ao longo da Parede {n} (escala com a quantidade de paredes).':
    'Sample along Wall {0} (scale with the amount of walls).',
  'No meio da Parede {n} (anti-horário). Densifique {n}–{n} cm se notar desnível. Objetivo: achar máx/mín de pé-direito.':
    'In the middle of Wall {0} (counterclockwise sense). Densify {1}–{2} cm if you notice level difference. Objective: find max/min ceiling height.',
  'Rodapé {n} — altura (NPA → topo)': 'Baseboard {0} — height (NPA → top)',
  'Altura do trecho {n} define sapata e recorte de módulo baixo nesse trecho.':
    'Height of stretch {0} defines dyke and low modulus clipping in this stretch.',
  'Só meça onde o trecho {n} existe. Do NPA até o topo. Nas notas: quais paredes (ex. “P{n} e P{n}”). Sem rodapé neste trecho? Botão N/A — não digite zero.':
    'Only measure where section {0} exists. From NPA to the top. In the notes: which walls (e.g. “P{1} and P{2}”). No baseboard in this section? N/A button — do not type zero.',
  'Rodapé {n} — espessura / projeção': 'Baseboard {0} — thickness / projection',
  'Projeção do trecho {n} reduz profundidade útil do móvel junto à parede.':
    'Projection of stretch {0} reduces useful depth of the furniture next to the wall.',
  'Só se houver rodapé no trecho {n}: da face da parede acabada até a face mais saliente. Nas notas: paredes cobertas. Ausente? N/A.':
    'Only if there is a baseboard in section {0}: from the face of the finished wall to the most prominent face. In the notes: covered walls. Absent? N/A.',
  'Par no piso {n} — ponto A (cota h{n})': 'Par on floor {0} — point A (h{1} dimension)',
  'Primeiro dos dois pontos do par {n} no chão.': 'First of the two par {0} points on the floor.',
  'Ponto A do par {n}: leia a cota de nível (ou altura de referência) e marque A no croqui com fita crepe. {n} leituras se usar trena; se laser de piso, repita a leitura {n}×.':
    'Point A of par {0}: read the level dimension (or reference height) and mark A in the sketch with masking tape. {1} readings if you use tape measure; if floor laser, repeat reading {2}×.',
  'Par no piso {n} — ponto B (cota h{n})': 'Par on floor {0} — point B (h{1} dimension)',
  'Segundo ponto do par {n} no chão (o “par” é A + B + distância).':
    'Second point of pair {0} on the floor (the “pair” is A + B + distance).',
  'Ponto B do mesmo par {n}, com o mesmo método de A. A diferença |h{n} − h{n}| é quanto o piso sobe/desce entre A e B.':
    'Point B of pair {0}, using the same method as point A. The difference |h{1} − h{2}| is the rise or fall of the floor between A and B.',
  'Par no piso {n} — distância no chão (L)': 'Par on floor {0} — distance on the ground (L)',
  'Meça no PISO a distância em linha reta entre A e B do par {n}. Não meça na diagonal no ar. Com h{n}, h{n} e L o app calcula se o piso “anda”.':
    'Measure in the PISO the straight distance between A and B of the pair {0}. Do not measure diagonally in the air. With h{1}, h{2} and L the app calculates whether the floor “walk”.',
  'Prumo parede {n} — quanto a parede “cai” (Δx)': 'Prumo wall {0} — as for the wall “falls” (Δx)',
  'Afastamento horizontal da vertical no trecho {n} (numere no croqui).':
    'Horizontal distance from vertical in stretch {0} (number in sketch).',
  'Prumo parede {n} — altura da leitura (H)': 'Prumo wall {0} — reading height (H)',
  'Rebaixo {n} — pé-direito sob o rebaixo (piso → face inferior)':
    'Lowered ceiling {0} — ceiling height under the lowered ceiling (step → bottom face)',
  'Altura útil sob o Rebaixo {n} (o “teto” que se vê no forro).':
    'Useful height under the lowered ceiling {0} (the “ceiling” that is seen on the suspended ceiling).',
  'No trecho do Rebaixo {n}: do NPA até a face inferior do forro rebaixado. Nas notas: onde fica (ex.: “sobre a mesa”). {n} leituras no mesmo ponto.':
    'In the stretch of the lowered Ceiling {0}: from the NPA to the lower face of the lowered suspended ceiling. In the notes: where it is (e.g. “on the table”). {1} readings at the same point.',
  'Rebaixo {n} — altura do rebaixo (profundidade do “degrau”)':
    'Lowered ceiling {0} — height of the lowered ceiling (deepness of the step)',
  'Quanto o Rebaixo {n} desce em relação ao teto mais alto / estrutural.':
    'As the lowered ceiling {0} descends from the higher/structural ceiling.',
  'Rebaixo {n} — comprimento em planta': 'Lowered ceiling {0} — plant length',
  'Tamanho do Rebaixo {n} no sentido longo (ex.: ao longo da mesa ou do corredor) — necessário para o projeto de gesso, não só a queda.':
    'Size of the Lowered Ceiling {0} in the long direction (e.g. along the table or corridor) — necessary for the plaster design, not only the fall.',
  'Rebaixo {n} — largura em planta': 'Lowered ceiling {0} — plant width',
  'Rebaixo {n} — cantos da face inferior, canto {n}':
    'Lowered ceiling {0} — corners of the bottom face, corner {1}',
  'Altura do piso acabado até o canto {n} da face inferior do Rebaixo {n}. O mínimo e o máximo usam só os cantos medidos e não mudam o corpo rígido do nicho.':
    'Height of the finished floor up to corner {0} of the lower face of the lowered ceiling {1}. The minimum and maximum use only the measured corners and do not change the rigid body of the niche.',
  'Rebaixo {n} — tipo e observações': 'Lowered ceiling {0} — type and observations',
  'Janela {n} — altura do peitoril (Int)': 'Window {0} — window base height (Int)',
  'Peitoril da Janela {n} (lado interno por padrão). Marque no croqui qual é a {n}.':
    'Base of Window {0} window (internal side by default). Check the sketch which is {1}.',
  'Janela {n} — altura do vão (Aint)': 'Window {0} — opening height (Aint)',
  'Altura livre do vão da Janela {n} (lado interno).': 'Open height of Window {0} (internal side).',
  'Janela {n} — largura do vão (Lint)': 'Window {0} — Opening width (Lint)',
  'Largura do vão da Janela {n} para marcenaria sob/ao lado (Lint).':
    'Width of Window {0} opening for custom-made cabinets under/by-side (Lint).',
  'Janela {n} — distância até canto (Int)': 'Window {0} — distance to corner (Int)',
  'Posiciona a Janela {n} no croqui e na corrida de marcenaria.':
    'Place Window {0} in the sketch and line of custom cabinet cabinets.',
  'Janela {n} — espessura da alvenaria / peitoril': 'Window {0} — masonry thickness / window base',
  'Janela {n} — diagonal {n} do vão (Dint)': 'Window {0} — opening diagonal {1} (Dint)',
  'Prova de esquadro da Janela {n}: canto a canto oposto no plano do vão. Não substitui as diagonais do ambiente.':
    'Test of right angles of Window {0}: Corner the opposite corner in the opening plane. It does not replace the room diagonals.',
  'Compara com a diagonal {n} da Janela {n}. Diferença grande = vão fora de esquadro (folha/módulo não fecha).':
    'Compared to the diagonal {0} of Window {1}. Large difference = aperture has no right angles (sheet/module does not close).',
  'Porta {n} — largura do vão (Lint)': 'Door {0} — Opening width (Lint)',
  'Largura livre interna (Lint) da Porta {n} — o que a folha/móvel “vê”. Marque no croqui qual é a {n}.':
    'Indoor Free Width (Lint) of Door {0} — what the sheet/mobile “sees”. Check in the sketch which is {1}.',
  'Porta {n} — altura do vão (Aint)': 'Door {0} — opening height (Aint)',
  'Altura livre da Porta {n} (NPA → verga interna).': 'Free height of Door {0} (NPA → inner beam).',
  'Porta {n} — distância até canto/pilar (Int)': 'Door {0} — distance to corner/column (Int)',
  'Posiciona a Porta {n} no croqui e nos módulos laterais (cota interna).':
    'Position Door {0} in the sketch and side modules (internal dimension).',
  'Porta {n} — espessura da alvenaria / revel': 'Door {0} — masonry/revel thickness',
  'Espessura do vão da Porta {n} (alvenaria ou batente) — define o revel da folha e da marcenaria de arremate.':
    'Thickness of the opening of Door {0} (alvenaria or door marker) — defines the revel of the sheet and of the cabinets to be cast off.',
  'Porta {n} — diagonal {n} do vão (Dint)': 'Door {0} — opening diagonal {1} (Dint)',
  'Prova de esquadro da Porta {n}: canto a canto oposto no plano do vão. Não substitui as diagonais do ambiente.':
    'Test of right angles of the Door {0}: corner the opposite corner in the opening plane. It does not replace the room diagonals.',
  'Compara com a diagonal {n} da Porta {n}. Diferença grande = vão fora de esquadro (folha/módulo não fecha).':
    'Compared to the diagonal {0} of the Door {1}. Large difference = aperture has no right angles (sheet/module does not close).',
  'Bancada {n} — comprimento (Cint)': 'Countertop {0} — length (Cint)',
  'Comprimento do trecho da Bancada {n}.': 'Length of the stretch of Boundary {0}.',
  'Ao longo do trecho {n} (anti-horário no croqui, faces internas). Trechos em L = bancadas separadas se qtd > {n}.':
    'Along stretch {0} (counterclockwise in the sketch, internal faces). L-sections = separate countertops if qtd > {1}.',
  'Bancada {n} — profundidade (Pint)': 'Table {0} — depth (Pint)',
  'Da parede até a borda frontal da Bancada {n} (Int).':
    'From the wall to the front edge of Boundary {0} (Int).',
  'Bancada {n} — altura (NPA → tampo)': 'Countertop {0} — height (NPA → top)',
  'Do piso acabado até a face superior da Bancada {n}.':
    'From the finished floor to the upper face of Boundary {0}.',
  'Geladeira {n} — largura (Lint)': 'Fridge {0} — width (Lint)',
  'Nicho da Geladeira {n}.': 'Fridge Niche {0}.',
  'Geladeira {n} — profundidade (Pint)': 'Fridge {0} — depth (Pint)',
  'Geladeira {n} — altura (NPA)': 'Fridge {0} — height (NPA)',
  'Fogão {n} — largura (Lint)': 'Stove {0} — width (Lint)',
  'Vão do Fogão {n}.': 'Opening of Firehouse {0}.',
  'Pia/tanque {n} — largura externa (Lint)': 'Laundry sink {0} — external width (Lint)',
  'Dimensão externa da cuba/tanque {n}.': 'External dimension of the sink basin/laundry floor {0}.',
  'Pia/tanque {n} — altura (NPA → borda)': 'Laundromat Pia/pia {0} — height (NPA → edge)',
  'Torre quente {n} — largura do vão': 'Locker with built-in oven {0} — opening width',
  'Torre quente {n} — profundidade livre': 'Cabinet with built-in oven {0} — free depth',
  'Torre quente {n} — altura total do vão': 'Locker with built-in oven {0} — total opening height',
  'Torre quente {n} — altura da base do forno (NPA)':
    'Cabinet with built-in oven {0} — oven base height (NPA)',
  'Torre quente {n} — altura do ponto elétrico (NPA)':
    'Cabinet with built-in oven {0} — electrical point height (NPA)',
  'Coifa {n} — largura': 'Range hood {0} — width',
  'Coifa {n} — profundidade / projeção': 'Range hood {0} — Depth / Projection',
  'Coifa {n} — altura da base ao NPA': 'Range hood {0} — Base height to NPA',
  'Coifa {n} — saída de duto': 'Kitchen exhaustor {0} — pipe outlet',
  'Máquina {n} — largura do vão': 'Machine {0} — opening width',
  'Máquina {n} — profundidade (inclui folga de mangueira)':
    'Machine {0} — depth (includes hose clearance)',
  'Máquina {n} — altura livre até a bancada/prateleira':
    'Machine {0} — free height up to bench/shelf',
  'Tomada {n} — centro a partir do canto esquerdo': 'Outlet {0} — center from the left corner',
  'Posição horizontal do centro da Tomada {n} ao longo da parede.':
    'Horizontal position of the center of Outlet {0} along the wall.',
  'Do canto esquerdo da parede, visto de frente, até o centro da Tomada {n}.':
    'From the left corner of the wall, seen from the front, to the center of Outlet {0}.',
  'Tomada {n} — altura do centro ao piso acabado':
    'Outlet {0} — height from centre to finished floor',
  'Altura do centro da Tomada {n} a partir do piso acabado.':
    'Height of the center of Outlet {0} from the finished floor.',
  'Do piso acabado (NPA) ao centro da Tomada {n}.':
    'From the finished floor (NPA) to the center of Outlet {0}.',
  'Tomada {n} — largura da placa': 'Outlet {0} — plate width',
  'Largura da placa da Tomada {n}. O centro já medido não muda.':
    'Width of the socket plate {0}. The measured center does not change.',
  'Tomada {n} — altura da placa': 'Outlet {0} — Plate height',
  'Altura da placa da Tomada {n}, da base ao topo da peça.':
    'Height of the Outlet {0} plate, from the base to the top of the piece.',
  'Tomada {n} — profundidade da placa': 'Outlet {0} — cover plate depth',
  'Quanto a placa da Tomada {n} avança a partir da face da parede.':
    'As the tablet of Outlet {0} advances from the face of the wall.',
  'Tomada {n} — tipo de serviço': 'Outlet {0} — type of service',
  'Interruptor {n} — centro a partir do canto esquerdo': 'Switch {0} — centre from left corner',
  'Posição horizontal do centro do Interruptor {n} ao longo da parede.':
    'Horizontal position of the center of Switch {0} along the wall.',
  'Do canto esquerdo da parede, visto de frente, até o centro do Interruptor {n}.':
    'From the left corner of the wall, seen from the front, to the center of Switch {0}.',
  'Interruptor {n} — altura do centro ao piso acabado':
    'Switch {0} — height from centre to finished floor',
  'Altura do centro do Interruptor {n} a partir do piso acabado.':
    'Height of centre of Switch {0} from finished floor.',
  'Do piso acabado (NPA) ao centro do Interruptor {n}.':
    'From the finished floor (NPA) to the center of Switch {0}.',
  'Interruptor {n} — largura da placa': 'Switch {0} — plate width',
  'Largura da placa do Interruptor {n}. O centro já medido não muda.':
    'Width of the switch plate {0}. The center already measured does not change.',
  'Interruptor {n} — altura da placa': 'Switch {0} — plate height',
  'Altura da placa do Interruptor {n}.': 'Switch {0} plate height.',
  'Interruptor {n} — profundidade da placa': 'Switch {0} — cover plate depth',
  'Quanto a placa do Interruptor {n} avança a partir da face da parede.':
    'As the switch plate {0} advances from the face of the wall.',
  'Interruptor {n} — tipo de serviço': 'Switch {0} — type of service',
  'Quadro elétrico {n} — largura': 'Electrical panel {0} — width',
  'Quadro elétrico {n} — altura da caixa': 'Electrical panel {0} — box height',
  'Quadro elétrico {n} — altura da base ao piso (NPA)':
    'Electrical panel {0} — height from base to floor (NPA)',
  'Cortina/persiana {n} — largura do vão (Lint)': 'Curtain/window blind {0} — opening width (Lint)',
  'Largura livre do vão {n} (porta de vidro, janela ou abertura) — base para tecido, lâminas ou rolo.':
    'Open width {0} (glass door, window or opening) — base for fabric, blades or roller.',
  'Cortina/persiana {n} — altura do vão (Aint)': 'Curtain/window blind {0} — opening height (Aint)',
  'Altura livre do vão {n} (peitoril/piso → verga) para a peça e o trilho.':
    'Free height of the opening {0} (window/foot base → beam) for the piece and rail.',
  'Cortina/persiana {n} — altura de queda (NPA → bainha)':
    'Curtain/window blind {0} — fall height (NPA → sheath)',
  'Cortina/persiana {n} — altura do trilho / fixação (NPA)':
    'Curtain/window blind {0} — track height/fixing (NPA)',
  'Cortina/persiana {n} — lateral esquerda livre (Int)':
    'Curtain/window blind {0} — free left side (Int)',
  'Cortina/persiana {n} — lateral direita livre (Int)':
    'Curtain/window blind {0} — free right side (Int)',
  'Cortina/persiana {n} — folga de profundidade (parede → obstáculo)':
    'Curtain/window blind {0} — depth clearance (wall → obstacle)',
  'Cortina/persiana {n} — tipo e observações': 'Curtain/window blind {0} — type and observations',
  'Nicho {n} — largura interna (Lint)': 'Niche {0} — internal width (Lint)',
  'Largura livre do Nicho {n}: é o que a prateleira ou o módulo vai ter que caber.':
    'Free Width of Niche {0}: is what the shelf or module will have to fit.',
  'Nicho {n} — altura interna': 'Niche {0} — internal height',
  'Altura livre do Nicho {n} (fundo/teto do vão).':
    'Free height of Niche {0} (opening background/ceiling).',
  'Nicho {n} — profundidade interna': 'Niche {0} — internal depth',
  'Profundidade útil do Nicho {n} para prateleira/gaveta.':
    'Useful depth of Niche {0} for shelf/drawer.',
  'Nicho {n} — altura da base ao piso (NPA)': 'Niche {0} — height from base to floor (NPA)',
  'Posiciona a base do Nicho {n} em relação ao NPA (prateleira/armário).':
    'Positions the base of Niche {0} in relation to the NPA (shelf/cabinet).',
  'Corrida {n} — largura no topo (vão)': 'Cabinet run {0} — width at the top (opening)',
  'Corrida {n} — largura no meio (vão)': 'Line cabinets {0} — width in the middle (opening)',
  'Corrida {n} — largura na base (vão)': 'Line cabinets {0} — width at the base (opening)',
  'Corrida {n} — altura útil à esquerda (NPA → topo)':
    'Line cabinets {0} — useful height on the left (NPA → top)',
  'Corrida {n} — altura útil à direita (NPA → topo)':
    'Line cabinets {0} — useful height on the right (NPA → top)',
  'Corrida {n} — profundidade livre': 'Cabinet run {0} — free depth',
  'Corrida {n} — diagonal {n} do vão (Dint)': 'Locker line {0} — opening diagonal {1} (Dint)',
  'Prova de esquadro da Corrida {n}: canto a canto oposto no plano do vão. Não substitui as diagonais do ambiente.':
    'Test of right angles of the Cabinet run {0}: corner the opposite corner in the plane of the opening. It does not replace the diagonals of the room.',
  'Compara com a diagonal {n} da Corrida {n}. Diferença grande = vão fora de esquadro (folha/módulo não fecha).':
    'Compared to diagonal {0} of the Cabinet run {1}. Large difference = aperture has no right angles (sheet/module does not close).',
  'Viga {n} — largura (seção)': 'Beam {0} — width (section)',
  'Viga {n} — queda do teto (drop)': 'Beam {0} — Ceiling drop (drop)',
  'Viga {n} — distância à parede de referência': 'Beam {0} — distance from the reference wall',
  'Sanca {n} — projeção horizontal': 'Ceiling frame {0} — horizontal projection',
  'Sanca {n} — queda / altura da moldura': 'Ceiling Frame {0} — Fall / Frame Height',
  'Soleira {n} — altura do degrau': 'Door Threshold {0} — step height',
  'Soleira {n} — largura do vão': 'Door Threshold {0} — opening width',
  'Soleira {n} — profundidade / espessura': 'Door Threshold {0} — Depth / Thickness',
  'Split/AC {n} — largura do aparelho': 'Split/AC {0} — apparatus width',
  'Split/AC {n} — profundidade / projeção': 'Split/AC {0} — depth/projection',
  'Split/AC {n} — altura da base ao piso (NPA)': 'Split/AC {0} — height from base to floor (NPA)',
  'Split/AC {n} — folga até o teto': 'Split/AC {0} — clearance to ceiling',
  'Prumada {n} — largura aparente': 'Service riser {0} — apparent width',
  'Prumada {n} — profundidade / projeção': 'Service riser {0} — depth/projection',
  'Prumada {n} — distância ao canto': 'Service riser {0} — distance to corner',
  'Guarda-corpo {n} — comprimento do trecho': 'Guardrail {0} — length of stretch',
  'Guarda-corpo {n} — altura ao NPA': 'Guardrail {0} — NPA height',
  'Guarda-corpo {n} — espessura do vidro/alvenaria': 'Guardrail {0} — thickness of glass/masonry',
  'Guarda-corpo {n} — tipo e observações': 'Guardrail {0} — Type and observations',
  'Vão sob escada {n} — largura': 'Opening under ladder {0} — width',
  'Vão sob escada {n} — profundidade': 'Opening under ladder {0} — depth',
  'Vão sob escada {n} — altura no ponto mais baixo':
    'Opening under ladder {0} — height at lowest point',
  'Vão sob escada {n} — degraus e observações': 'Opening under stairs {0} — steps and observations',
  'Box {n} — largura do vão': 'Box {0} — opening width',
  'Box {n} — profundidade do vão': 'Box {0} — depth of opening',
  'Box {n} — altura do vidro (NPA)': 'Box {0} — Glass height (NPA)',
  'Box {n} — tipo e observações': 'Box {0} — type and observations',
  'Mesa {n} — comprimento do tampo': 'Table {0} — Cover length',
  'Mesa {n} — largura do tampo': 'Table {0} — Cover width',
  'Mesa {n} — altura do tampo (NPA)': 'Table {0} — height of top (NPA)',
  'Mesa {n} — circulação ao redor': 'Table {0} — movement around',
  'Mesa {n} — tipo e observações': 'Table {0} — Type and comments',
  'Tapete {n} — comprimento': 'Carpet {0} — length',
  'Tapete {n} — largura': 'Carpet {0} — width',
  'Tapete {n} — espessura': 'Carpet {0} — thickness',
  'Tapete {n} — distância à parede de referência': 'Carpet {0} — distance from the reference wall',
  'Tapete {n} — tipo e observações': 'Carpet {0} — type and observations',
  'Medida extra {n}': 'Extra measure {0}',
});

const NUMBER = /\d+(?:[.,]\d+)?/g;

/** @param {string} source */
export function guideCatalogEnglish(source) {
  source = source.trim();
  if (Object.hasOwn(EXACT_ENGLISH, source)) return EXACT_ENGLISH[source];
  const values = source.match(NUMBER);
  if (!values) return null;
  const key = source.replace(NUMBER, '{n}');
  if (!Object.hasOwn(NUMBERED_ENGLISH, key)) return null;
  return NUMBERED_ENGLISH[key].replace(/\{(\d+)\}/g, (_, index) =>
    values[Number(index)].replace(',', '.')
  );
}
