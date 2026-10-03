# Auditoria adversarial — 2026-10-03

**Remediação:** F03-01 a F03-08 foram corrigidos no código que acompanha este registro. A matriz e o veredito abaixo ficam como o achado da passagem e não entram na fila. A fila aberta continua [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md) (NT-MEDIA). M02, M03 e M04, da ata de coerência do mesmo dia, foram corrigidos no código posterior e também não entram na fila.

HEAD auditado: `cc7151c` (`cc7151c58317d626fb11d6aab32dacbdd0e02888`, 2026-09-27 21:46, `fix: alinha o rebaixo de oito campos, o ponto e a obra cancelada`). Árvore limpa no início da passagem. Schema de sessão permanece 9. Esta ata não substitui [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md), não edita [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md) e não altera código de produto. A fila de execução continua um único item: NT-MEDIA.

Distinta da ata de 19/09 e da ata de 27/09. AUD-01 a AUD-09 permanecem fechados no código de `a9b5d85` e `cc7151c`. Um ID antigo só reaparece aqui quando a sonda nova, neste HEAD, ainda produz o resultado mau. Nenhuma sonda reabriu esses IDs.

## Método

Cada número abaixo saiu de uma chamada à função shipped, importada de `js/domain` neste HEAD. Não há fórmula reescrita no lugar do app. As superfícies pedidas foram: geometria e validação, captura Medir e Profissional, desenhos da revisão, export DXF/CSV/JSON, persistência/sync/mídia, funil de Escopo, fotos e croqui.

O browser não correu nesta passagem. O primeiro paint do Escopo não foi medido. `npm run mongo:audit` correu contra o Atlas configurado no ambiente e devolveu `ok: false` (ver Mídia). Não se afirma Atlas limpo.

Escala usada: P0 publica um eixo não medido como milímetro rotulado. P1 publica o extremo errado de leituras reais, ou uma geometria que uma escala ou um CAD pode mandar para a serra. P2 é furo de posição, de cadeia ou de fricção, sem milímetro falso na cota.

## Cobertura por superfície

Cada linha nomeia a função shipped que a sonda chamou e o caso gravado no log. Onde não há ID novo, a frase é explícita: a sonda não achou defeito novo nesta superfície.

| Superfície | Sonda shipped | Resultado desta passagem |
| --- | --- | --- |
| Geometria e validação de domínio | `geometricRoleForMeasureId`, `conservativeReferenceMm`, `buildFloorPlanLayout`, `buildPartialWallLayout`, `listSoffitCornerRanges`. Casos `roles`, `ceiling_drop_1_height_useful`, `ac_unit_1_width`, `shaft_1_depth`, `cornice_1_drop`, `pillar_1_to_wall_a`, `plan-opposite-only`, `soffit-range`, `safe-grid` | Achados novos: F03-02, F03-03, F03-04, F03-07, F03-08. O intervalo dos cantos (`minMm` 2300, `maxMm` 2400) e a grade 100,1 não abrem ID |
| Captura Medir e Profissional | `collectionItemReady` (`na-critical`), `evaluateProcessStates` (`fabrication`), `archiveSurveyProject` (`archive-whole`), `insertProWallAfter` (`insert-reopen`) | A sonda não achou defeito novo nesta superfície. N/A com bloqueio fica Pendente (`ready` false); N/A simples continua a contar. Visita `final` deixa `fabricationReady` false. Arquivar o levantamento completo lança «O levantamento completo permanece neste local.» Inserir parede depois do fecho reabre o perímetro (`proSequenceClosed` false) |
| Desenhos da revisão | `resolveReviewDrawingEnvelope`, `generateCatalogProfileSvg`, `generateProWallProfileSvg`, `buildFloorPlanLayout`. Casos `profile-opposite-walls`, `profile-width_1-as-depth`, `profile-adjacent-walls`, `pro-profile-90`, `pro-profile-45`, `plan-opposite-only` | Achados novos: F03-01, F03-05, F03-07. O controlo de paredes adjacentes 4000 e 3000 devolve profundidade 3000, a parede 2 |
| Export DXF/CSV/JSON | `exportMeasuresCsv`, `exportCadBimJson`, `exportDxfR12`, `collectDxfPlanLines`. Casos de publicação dos papéis, `spread-dxf`, `conflict-stats`, `pro-opening-clamped` | Achado novo: F03-06. As colunas CSV dos F03-02, F03-03 e F03-04 são o mesmo papel, não outro ID. Conflito e spread da tomada permanecem como a recontagem abaixo |
| Persistência, sync e mídia | `writeSessionBody` (`quota`), `projectMeasureId` (`project-id`), `npm run mongo:audit` | A sonda não achou defeito novo nesta superfície. A segunda quota devolve a frase de disco cheio. Os ids `target_p_ab::c_width` e `target_p_ab_c::width` ficam distintos. `mongo:audit` devolve `ok: false` por um `missing_media` residual; isso não é achado novo de execução |
| Funil de Escopo | Ordem em `index.html` (`#scope-level-author`, `#scope-level-work`, `#scope-level-extent`, `#scope-level-strategy`, `#scope-sticky-footer`) e `padding-bottom: 14rem` em `#panel-intake` | A sonda não achou defeito novo nesta superfície. O browser não correu e o primeiro paint em 390×844 não foi medido, por isso o lote antigo de ecrã não se reabre e o primeiro paint não se declara corrigido |
| Fotos e croqui | `observePhotoPoint` em `js/domain/surveyPoints.js` (sonda de seguimento), `calibrateBaseline`, `applyAnalysis` (`ai-no-mm`), texto de `js/ui/helpView.js` | A sonda não achou defeito novo nesta superfície. Base 3120 mm: as-built e `reading1` ficam 3120; o ponto fica `{x:1560, y:0, z:0, source:'photo', accepted:false}`. `applyAnalysis` devolve `measureCount` 0. O tema de ajuda já diz «Lado a lado». A primeira tentativa do script importou `observePhotoPoint` do módulo errado e lançou; esse lançamento é do script, não do app |

## Veredito

O motor neste HEAD não está robusto para marcenaria de alta precisão por causa de **F03-01**. `resolveProjectEnvelope` e `generateCatalogProfileSvg` publicam, na vista de perfil do cômodo, um milímetro rotulado num eixo de profundidade que não foi medido como profundidade. Com as paredes 1 = 4000 mm e 3 = 4100 mm, e as paredes 2 e 4 por medir, mais `ceiling_center` 2600 mm, o rótulo é `Vista de perfil Ambiente: 2.600 mm × 4.100 mm`. Os 4.100 mm são o comprimento da parede 3.

NT-MEDIA não é a razão deste veredito e não é trabalho novo desta ata.

## Matriz de achados novos

| ID | Sev. | Função shipped | Entrada | Resultado | Contrato que quebra |
| --- | --- | --- | --- | --- | --- |
| F03-01 | P0 | `resolveProjectEnvelope`; `resolveReviewDrawingEnvelope`; `generateCatalogProfileSvg` | Cômodo: paredes 4000, ausente, 4100, ausente; `ceiling_center` 2600/2600/2600. Segundo caso: só `wall_1_length` 5000 e `width_1` 900, teto 2600 | `depthMm` 4100 e aria `2.600 mm × 4.100 mm`. No segundo caso `depthMm` 900 e aria `2.600 mm × 900 mm` | Profundidade rotulada com o comprimento de outra parede, ou com a largura da zona 1. O cabeçalho de `floorPlanLayout.js` diz que a planta não inventa o lado que falta. O perfil inventa o eixo Z |
| F03-02 | P1 | `geometricRoleForMeasureId`; `conservativeReferenceMm` | `ceiling_drop_1_height_useful` 2400/2401/2402. Faixa larga 2380/2400/2420. O mesmo papel em `ceiling_drop_1_underside_corner_1`, `pro_wall_1_ceiling_drop_underside_corner_1` e `pro_wall_1_ceiling_drop_start` 400/420/480 | Papel `obstacle_extent`. Caso apertado: as-built 2401, seguro 2400, referência 2402. Caso largo: as-built vazio, seguro 2380, CSV `conservative_reference_mm` 2420. O início do rebaixo publica 480 | Pé-direito sob a face inferior é vão livre: a referência de corte é o mínimo. O início do trecho ocupado, levado ao máximo, encolhe o intervalo. A expressão `/ceiling_drop/` corre antes do teste de vão |
| F03-03 | P1 | `geometricRoleForMeasureId` | `ac_unit_1_width` 800/820/900; `shaft_1_depth` 120/140/180; `threshold_1_height` 12/15/18; `threshold_1_depth` 20/25/40; `pro_wall_1_baseboard_height` 70/80/95 | Papel `clearance`, referência o mínimo (800, 120, 12, 20, 70). O mesmo papel em `ac_unit_1_depth`, `shaft_1_width` e `baseboard_1_height` | Ocupação (aparelho, prumada, degrau, projeção da soleira, altura do rodapé que define a sapata) publica o mínimo. A peça cabe no papel e não cabe na maior leitura |
| F03-04 | P1 | `geometricRoleForMeasureId` | `cornice_1_drop` 80/90/120; `cornice_1_projection` 40/50/70 | Papel `other`. Referência `none` / vazio. Seguro 80 e 40. Máximo só em `max_mm` (120 e 70) | Queda e projeção da sanca são ocupação. A coluna conservadora sai vazia e o seguro fica no mínimo, abaixo da maior leitura |
| F03-05 | P1 | `generateProWallProfileSvg` | Duas paredes Pro, 4000 mm e 2000 mm, pé-direito 2600. Giro à esquerda 90° e, noutro percurso, 45° | Os dois polígonos são `128.1,232.0 128.1,71.0 251.9,71.0 251.9,232.0`. A aria só diz `2.600 mm de altura` | `roomDepthMm` é o comprimento do segmento seguinte, sem o ângulo. A largura desenhada equivale a 2000 mm na escala da altura (123,8 px sobre 161 px / 2600 mm). O título não imprime 2000: `svg.includes('2000')` acerta `http://www.w3.org/2000/svg` |
| F03-06 | P1 | `collectDxfPlanLines` dentro de `exportDxfR12`; o walk avisa em `walkProSequence` | Porta Pro, deslocamento 2000 mm, largura 800 mm, anfitriã 1000 mm | Aviso no walk: deslocamento maior que a anfitriã. Ponto clampado em (0, 0). DXF: `LINE` WALLS de 0 a 1000 e `LINE` OPENINGS de 0 a −800. O TEXT do vão não leva o aviso | A largura 800 mm é leitura real. A LINE sai 800 mm fora da anfitriã. Quem traça a camada OPENINGS corta fora da parede |
| F03-07 | P2 | `buildPartialWallLayout` via `buildFloorPlanLayout` | Paredes 1 = 4000 e 3 = 4100, 2 e 4 ausentes | `shape` `polyline`, `fitErrorMm` 0, `approximate` true. Parede 3 de (0, 0) a (−4100, 0), no mesmo vértice da parede 1. Rótulos 4000 e 4100 são as leituras | O lado que falta não ganha rótulo. A cadeia partida reparte a origem, o `fitErrorMm` fica 0 e o vão em X das duas LINE é 8100 mm. O rodapé da SVG já diz que o ângulo de 90° é convenção e que o lado em falta não é inventado |
| F03-08 | P2 | `geometricRoleForMeasureId` | `pillar_1_to_wall_a` 300/320/360. O mesmo papel em `pillar_1_to_wall_b` e `shaft_1_to_corner` | Papel `other`. Referência vazia. Seguro 300, que é o mínimo | Distância à parede ou ao canto não entra na coluna conservadora. O seguro guarda o mínimo; quem lê só `conservative_reference_mm` não vê esse vão |

### F03-01 — perfil do cômodo rotula profundidade que não foi medida

`resolveProjectEnvelope` (`js/domain/floorPlanLayout.js`) para `kind === 'room'` faz a profundidade com a média das paredes 2 e 4. Se esse par é nulo e há pelo menos duas paredes medidas, usa `measured[1].mm`, o segundo slot medido na ordem. Com as paredes 1 e 3 medidas, esse segundo slot é a parede 3. Se há menos de duas paredes medidas, a profundidade cai em `asBuiltMmOf(session, 'width_1')`, a largura da zona 1.

`resolveReviewDrawingEnvelope` copia esse envelope e preenche a altura com a malha de teto. `renderProfileElevationsPanel` desenha `generateCatalogProfileSvg` quando `heightMm` e `depthMm` existem. A aria e o título levam os dois milímetros, com separador de milhar (`4.100`, por isso a busca literal `4100` no SVG dá falso mesmo com o rótulo presente). No caso da zona 1, `900` aparece no SVG.

Controle que se sustenta: paredes 1 = 4000 e 2 = 3000, teto 2600, devolvem comprimento 4000 e profundidade 3000. A profundidade é a parede 2, medida como profundidade. Projeto focado (nicho, parede, pia, cortina, persiana) continua no mínimo das estações medidas; esse envelope documentado não é este achado. A planta das paredes 1 e 3 não copia 4100 para uma parede ausente (isso é o F03-07, e o AUD-01 permanece fechado).

Risco: a oficina que lê a vista de perfil corta a profundidade do móvel em 4100 mm, ou em 900 mm, sem uma estação de profundidade.

Resultado correctivo: a profundidade do cômodo só entra quando a parede 2 ou a parede 4 tem as-built publicado. Parede 3 e `width_1` não ocupam esse eixo. Sem profundidade real, o perfil fica no estado vazio que já existe para `depthMm == null`.

### F03-02 — vão livre do rebaixo classificado como ocupação

O catálogo de `height_useful` é «pé-direito sob o rebaixo (piso → face inferior)». O canto da face inferior é a altura do piso até esse canto. Os dois ids contêm `ceiling_drop`. `geometricRoleForMeasureId` devolve `obstacle_extent` nesse teste, antes do teste genérico de vão (`width|height|length|depth|clearance`). `conservativeReferenceMm` para ocupação devolve o máximo.

Caso dentro da tolerância, 2400/2401/2402: `status` `ok`, `sampleMode` `repeat`, as-built 2401, seguro 2400, máximo 2402, referência `max_observed` 2402. Caso em recoleta, 2380/2400/2420: as-built vazio, seguro 2380, e o CSV ainda publica média 2400, máximo 2420 e `conservative_reference_mm` 2420. O mesmo papel e o mesmo máximo saem do canto de catálogo e do canto Pro.

`pro_wall_1_ceiling_drop_start` 400/420/480: papel `obstacle_extent`, seguro 400, referência 480. O início conservador do trecho ocupado é o menor início; o máximo atrasa o começo e encolhe a ocupação. O fim (`pro_wall_1_ceiling_drop_end`) no máximo é o extremo que alonga o trecho: permanece ocupação. `drop_depth` 180/200/220 publica máximo 220, e `plan_length`, `plan_width`, profundidade e projeção do rebaixo permanecem ocupação. Esses quatro não entram neste achado.

`listSoffitCornerRanges` com cantos 2300 e 2400 publica `minMm` 2300 e `maxMm` 2400 e não altera `safeMm`. Essa função segura. O furo é o papel geométrico e a coluna conservadora de cada canto, não o intervalo entre cantos.

Risco: um armário cortado em 2402 mm, ou na referência 2420 mm, não entra sob a face lida em 2400 mm ou 2380 mm.

Resultado correctivo: `height_useful` e os quatro cantos da face inferior são `clearance` (mínimo), avaliados antes de `/ceiling_drop/`. O início do rebaixo é posição, com o mínimo no extremo conservador do começo. Queda, planta, profundidade, projeção e o fim do trecho continuam `obstacle_extent`.

### F03-03 — ocupação classificada como vão

O teste genérico `width|height|depth` devolve `clearance` para ids que o catálogo descreve como espaço ocupado:

- Split, largura externa do aparelho e projeção até a face frontal (`ac_unit_1_width`, `ac_unit_1_depth`).
- Prumada, largura aparente e projeção (`shaft_1_width`, `shaft_1_depth`).
- Soleira, altura do degrau e profundidade da peça (`threshold_1_height`, `threshold_1_depth`).
- Rodapé, altura do NPA ao topo, a que a sapata do módulo baixo tem de vencer (`baseboard_1_height`, `pro_wall_1_baseboard_height`).

A folga do topo do split (`ac_unit_1_clearance_top`) é vão e permanece `clearance`. A largura do vão da soleira (`threshold_1_width`) e a largura da porta permanecem vão. A espessura do rodapé já é `obstacle_extent`. A base do split ao piso (`ac_unit_1_height_npa`) é a folga sob o aparelho; o mínimo é o extremo que protege essa folga e não entra neste achado.

Risco: planejar o móvel pela largura 800 mm de um split lido até 900 mm, ou pela prumada 120 mm lida até 180 mm.

Resultado correctivo: esses ids de ocupação são `obstacle_extent` antes do teste genérico de vão. Vão de porta, largura de soleira e folga de topo continuam `clearance`.

### F03-04 — sanca sem referência conservadora

`cornice_1_drop` e `cornice_1_projection` não casam com `ceiling_drop` nem com `width|height|depth|clearance`. Caem em `other`. A referência fica `none` e o valor sai vazio. O seguro gravado é o mínimo (80 mm de queda, 40 mm de projeção). O catálogo mede a queda do forro até a face inferior da sanca e a projeção da parede até a borda: as duas são ocupação. O máximo observado (120 mm e 70 mm) só aparece em `max_mm`.

Risco: usar o seguro 80 mm onde a moldura foi lida a 120 mm.

Resultado correctivo: queda e projeção da sanca são `obstacle_extent`, e a coluna conservadora passa a levar o máximo.

### F03-05 — perfil Pro desenha a parede seguinte como profundidade

`generateProWallProfileSvg` comenta que só desenha profundidade medida (projeção de rebaixo ou peça com Z). O polígono do cômodo, porém, usa `nextSeg.mm`: o comprimento do segmento seguinte, ou o primeiro se o percurso estiver fechado. O giro não entra. 90° (`signedTurnDeg` 180 neste par) e 45° (`signedTurnDeg` 135) produzem o mesmo retângulo. A aria só declara a altura.

A altura do polígono vai de y 71,0 a y 232,0 (161 px) para 2600 mm. A largura vai de x 128,1 a x 251,9 (123,8 px). Na mesma escala isso é 2000 mm, o comprimento da parede 2, também no giro de 45°, em que a profundidade perpendicular seria outra.

Risco: escalar o SVG ou copiar o retângulo para o corte como se a profundidade do ambiente fosse a parede seguinte.

Resultado correctivo: o retângulo do cômodo só aparece quando o segmento seguinte é perpendicular ao da face. Sem esse giro, o perfil não desenha essa fatia. Volume com Z medido (rebaixo, peça) continua.

### F03-06 — LINE de vão fora da anfitriã

`walkProSequence` compara o deslocamento com o comprimento da anfitriã, grava o aviso e clamp o ponto com `Math.min(Math.max(offsetMm, 0), hostMm)`. `collectDxfPlanLines` ignora o aviso (`label: null`) e emite a LINE com a largura inteira a partir desse ponto, no eixo `along` de `wallFaceFrame`. Numa única parede de (0, 0) a (1000, 0), o percurso trata a área como anti-horário, a origem da face vai para o fim do segmento e `along` aponta para −X. O clamp em 1000 mm cai em (0, 0). A largura 800 mm segue até x = −800.

O bloqueio de fabricação que já recusa este vão permanece (o lote do vão fora da parede não é reaberto). O desenho é que ainda emite a LINE.

Risco: a camada OPENINGS do DXF descreve 800 mm de vão que não estão sobre a parede de 1000 mm.

Resultado correctivo: não emitir LINE de OPENINGS quando o intervalo do vão não cabe na anfitriã. O aviso do walk permanece.

### F03-07 — cadeia partida com `fitErrorMm` 0

`buildPartialWallLayout` começa cada parede sem antecessora medido em (0, 0), com rumo `(n − 1) × 90°`, e devolve `fitErrorMm` 0. Paredes 1 e 3 ficam colineares e opostas, do mesmo vértice, e o intervalo em X é 8100 mm. Os rótulos são 4000 mm e 4100 mm, as leituras reais. A planta não copia profundidade para a parede 2 ou 4. O rodapé da SVG, quando `nudgePro` é falso, diz que a polilinha é parcial, a 90° por convenção, e que o lado em falta não é inventado.

Risco: um consumidor das coordenadas (o DXF usa `from`/`to` destes segmentos) lê um vão de 8100 mm entre dois extremos que não são um ambiente fechado, com ajuste declarado 0.

Resultado correctivo: cadeia com slot ausente no meio não reporta `fitErrorMm` 0 e não encosta a parede seguinte na origem como continuação. O comprimento medido continua na tabela. A LINE dessa parede só sai quando o antecessor medido existe, ou o segmento sai marcado como trecho solto, fora da corrente.

### F03-08 — distância ao canto sem coluna conservadora

`beam_*_to_wall` já é `clearance` (AUD-04 fechado: leituras 800/820/900, referência 800). `pillar_1_to_wall_a` e `pillar_1_to_wall_b` não casam com esse sufixo nem com `width|depth`, e `shaft_1_to_corner` também não. Os três caem em `other`. No pilar, 300/320/360, o seguro é 300 e `conservative_reference_mm` sai vazio. Não há máximo publicado no lugar do mínimo.

Risco: a coluna que o CSV oferece como referência de vão fica em branco numa distância à parede.

Resultado correctivo: distância do pilar à parede e distância da prumada ao canto são `clearance`, e a coluna conservadora leva o mínimo. Isto é posterior aos itens que publicam o extremo errado.

## Sondas que se sustentam

Os achados novos estão na matriz e na cobertura por superfície. O que segue é o que a sonda chamou e não abre ID.

Captura Medir e Profissional. A sonda não achou defeito novo nesta superfície. `collectionItemReady` com `blocksNa` e medida N/A devolve pronto falso e rótulo Pendente. N/A sem `blocksNa` continua a contar, como o contrato manda. `insertProWallAfter` depois do fecho põe `proSequenceClosed` em falso. `archiveSurveyProject` do levantamento completo lança «O levantamento completo permanece neste local.» Grade 100,06: as-built, seguro e as três leituras ficam 100,1; o mínimo não sobe acima do as-built. O rebaixo de oito campos e o ponto em X/Y/Z são o comportamento shipped deste HEAD (`cc7151c`); esta passagem não achou outro furo de captura nesses caminhos.

Estado de fabricação. `evaluateProcessStates` com visita `final`, documento `frozen` e revisão `approved_for_declared_purpose` devolve `fabricationReady` false, `technicallyVerified` false, `canApprove` false, `surveyTypeIsNotVerification` true, `declaredPurpose` null e `blockingPendencies` vazio. `fabricationReady` está fixo em falso em `validationEngine.js`.

Export que se sustenta. Conflito 4000 contra 4100: CSV com as-built, seguro, mínimo, máximo e referência vazios, `status` `conflict`. A linha JSON anula as-built, seguro, mínimo, máximo, média e as três leituras. 4000 e 4100 sobrevivem só em `measureConflicts.*.variants[]` (leituras, estatística, as-built, seguro, final, amostras e valor adotado). Isso é o registo do conflito, não uma cota solta. Uma nota, não um achado: o JSON achatado ainda contém as duas versões dentro de `measureConflicts`.

Parede espacial 1000/1020/1010, tolerância 5: `sampleMode` `spatial`, `status` `ok`, as-built 1010, sem aceite de spread. O HTML diz OK e não diz «spread aceito». O rótulo de planta `P1 1010 mm` é a média contratada. Tomada 1000/1020/1010 é repetição: antes do aceite, `recollect`, as-built nulo, seguro 1000; depois do aceite, `status` `ok`, as-built 1010, `repeatRuleStatus` `fail`, e o TEXT do DXF é `[outlet_1_height] Tomada 1: as-built=1010 mm | nao libera corte`.

Papéis que a sonda confirmou no extremo certo: `beam_1_to_wall` e `pillar_1_clearance` no mínimo; `beam_1_width`, `beam_1_drop`, `pillar_1_width`, `pillar_1_depth`, `pipe_pt` largura/profundidade (com ou sem prefixo `target_`), `target_sink1_bowl_width` e `baseboard_1_thickness` no máximo. `door_1_width` e `wall_1_length` são vão.

Fotos e croqui. A sonda não achou defeito novo nesta superfície. `observePhotoPoint` no meio de uma base calibrada de 3120 mm grava o ponto `{x:1560, y:0, z:0, source:'photo', accepted:false}` e deixa `asBuiltMm` e `reading1` em 3120. O x é a projeção da base já medida, não um milímetro novo. `applyAnalysis` devolve `measureCount` 0 e não grava 4000. `js/ui/helpView.js` explica «Lado a lado» no tópico do editor. Não houve passagem de ecrã.

Persistência, sync e mídia no código local. A sonda não achou defeito novo nesta superfície. A segunda `QuotaExceededError` em `writeSessionBody` devolve «Espaço do navegador cheio. Apague ambientes antigos ou baixe o arquivo de sessão.» Identificadores de projeto `target_p_ab::c_width` e `target_p_ab_c::width` permanecem distintos. Nenhum módulo de `js/ui` importa `js/app`.

Funil de Escopo. A sonda não achou defeito novo nesta superfície. A ordem no HTML continua responsável, obra, abrangência, estratégia, rodapé fixo (`#scope-level-author`, `#scope-level-work`, `#scope-level-extent`, `#scope-level-strategy`, `#scope-sticky-footer`). `#panel-intake` tem `padding-bottom: 14rem`. O primeiro paint em 390×844 não foi medido; esta passagem não reabre o lote de ecrã e não declara o primeiro paint corrigido nem ainda coberto.

Mídia. `npm run mongo:audit` em 2026-10-03, base `asbuildo`: projects 1, sessions 1, media 1, mediaChunks 0, snapshots 13, catalog 1, sessionTombstones 24, sessionMutationGuards 25, measurementPhotoJobs 0. `invalidCount` 0 em todas. Um finding: `missing_media` `clar_90812508-1c31-4bba-ad5f-45788fd9abd3`, ficheiro `croqui-imagine-1.jpg`, sessão `sess_1790244835872_zamgk63`. `ok: false`. Essa sessão é a única presente nesta coleção. O croqui de NT-MEDIA não estava neste resultado. Ausência neste lote não fecha NT-MEDIA. `clar_90812508-1c31-4bba-ad5f-45788fd9abd3` não é ID de execução. Nenhum raster foi criado.

## O que foi recontado e se sustenta

AUD-01. Parede 3 N/A no retângulo 4000/3000/4000/3000: planta `polyline`, três LINE, ids das paredes 1, 2 e 4, sem rótulo P3. Paredes 1 e 2 medidas (4000 e 3000) e 3 e 4 ausentes: a planta fica só com esses dois milímetros.

AUD-02. O TEXT da tomada com spread aceite inclui `nao libera corte`. O caso da parede espacial não é aceite de spread.

AUD-03. CSV e a linha publicada do JSON anulam as-built, seguro e a estatística da medida em conflito.

AUD-04 e AUD-09. Viga até à parede no mínimo. Estação `pipe_pt` largura/profundidade no máximo.

AUD-06. Os dois ids de projeto citados acima não colidem.

AUD-07. A frase de disco cheio é a que a segunda falha de quota devolve.

AUD-08. `js/ui` não importa `js/app`.

Lotes K01–K04, C01–C05, X01–X16 (incluindo X07b, X12b, X13, X06, X16, X15), N1–N26, H11–H15, M10–M15, B5–B8, D2, P1–P3, D-S5, DXF-PLANTA, o bloco posterior da nota dimensional, o funil de Escopo e AC27-01 a AC27-08 não tiveram sonda nova a falhar. Não entram nesta matriz. O F03-06 não reabre o bloqueio de fabricação do vão: reabre só a LINE.

Fora desta ata, e não promovidos a bug: CRDT, Tailscale Funnel, contas na nuvem, IFC, PDF certificado, Pavimento, S3, GridFS, Mongoose, Decimal128, FF/FL ASTM, BLE fora de Chrome/HTTPS, D3 e passagem humana de leitor de ecrã.

## Plano de melhoria, por risco de corte

A ordem é a do risco de a cota ir para a serra. Cada item é o resultado correctivo, não um patch. Nada disto entra em `PLANO-PENDENCIAS.md`.

1. **F03-01, P0.** Risco: profundidade rotulada em 4100 mm (comprimento da parede 3) ou em 900 mm (`width_1`) na vista de perfil, com teto 2600 mm. Resultado: profundidade do cômodo só a partir das paredes 2 e 4; sem esse eixo, o perfil não desenha.
2. **F03-02, P1.** Risco: pé-direito sob o rebaixo e canto da face inferior publicam o máximo (2402 mm no caso apertado; 2420 mm na coluna conservadora do caso 2380/2400/2420). O início do trecho publica 480 mm em vez do menor início, 400 mm. Resultado: alturas livres e cantos no mínimo; início do rebaixo no mínimo; queda, planta, profundidade, projeção e fim no máximo.
3. **F03-03, P1.** Risco: largura do split 800 mm contra leitura 900 mm; prumada 120 mm contra 180 mm; degrau 12 mm contra 18 mm; profundidade da soleira 20 mm contra 40 mm; altura de rodapé 70 mm contra 95 mm. Resultado: esses ids de ocupação no máximo, antes do teste genérico de vão.
4. **F03-04, P1.** Risco: queda de sanca com seguro 80 mm e referência vazia, máximo observado 120 mm; projeção com seguro 40 mm e máximo 70 mm. Resultado: as duas colunas conservadoras passam a levar o máximo.
5. **F03-05, P1.** Risco: o perfil Pro desenha a mesma fatia de 2000 mm com giro de 90° e de 45°. A aria não imprime esse 2000. Resultado: fatia retangular só com o segmento seguinte perpendicular; sem isso, não desenhar a fatia.
6. **F03-06, P1.** Risco: DXF OPENINGS de (0, 0) a (−800, 0) com anfitriã de 0 a 1000 e aviso só no walk. Resultado: não emitir a LINE fora da anfitriã.
7. **F03-07, P2.** Risco: coordenadas de paredes 1 e 3 partilham a origem, `fitErrorMm` 0, vão em X de 8100 mm, rótulos ainda verdadeiros. Resultado: cadeia partida não declara ajuste 0 e não trata a parede seguinte como continuação desde a origem.
8. **F03-08, P2.** Risco: distância do pilar à parede (mínimo 300 mm no seguro) sai com referência conservadora vazia. Resultado: essa distância e a da prumada ao canto entram como vão, no mínimo.
9. **Escopo, sem ID novo.** O primeiro paint não foi medido. A folga de 14 rem existe. Qualquer conclusão de ecrã espera uma passagem de browser; não se reabre o lote antigo por estrutura de HTML.

## Fila que esta ata não mexe

NT-MEDIA permanece o único item de código em [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md): croqui Imagine `clar_fed614e2-07e4-47c9-a81c-78b301c5b916` na sessão `sess_1789684565338_jfga7qq`, `missing_media`. Sem bytes no workspace. Proibido inventar JPEG ou PNG. O finding `clar_90812508-1c31-4bba-ad5f-45788fd9abd3` desta corrida de `mongo:audit` é outro `missing_media` e não é ID de execução.
