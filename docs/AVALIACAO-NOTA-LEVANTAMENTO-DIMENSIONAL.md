# Avaliação da nota técnica de levantamento dimensional de alta precisão

**Itens 1–12 implementados** no domínio (síntese das estações, fundo em seis pontos, grade pico a pico, trajetória de tubo, placa e serviço, residual da hipotenusa, cossenos, mm/m, prumo focado, corpo rígido, montagem dentro/fora, incerteza só com modelo nomeado, bloco do nicho). **Bloco posterior implementado:** plano `z = ax + by + c` ao lado da grade (`fitReferencePlane`, sem coeficientes no registro e sem substituir `computeWallPlumb`), grau A–D só da incerteza combinada nomeada (`precisionGrade`), área de giro de 90° da folha (`leafSweepAreaMm2`) e mínimo/máximo dos quatro cantos da face inferior do rebaixo (`listSoffitCornerRanges`). O texto abaixo é a avaliação de antes dos itens 1–12. A fila aberta continua só NT-MEDIA.

Avaliação do protocolo “Referencial → pontos de controle → medidas redundantes → cálculo geométrico → validação → envelope seguro de fabricação” contra o Asbuildo vigente. Não é fila de execução. A fila aberta continua só NT-MEDIA em [PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md), até o dono pedir outra coisa. Contratos de 19/09/2026 e [NT-ASB-VALIDACAO-001.md](./NT-ASB-VALIDACAO-001.md) prevalecem sobre o texto da nota quando os dois discordam.

Cada bloco está **sólido** (o efeito já sai do código, mesmo com outro nome), **parcial** (parte do efeito existe) ou **ausente** (o cálculo da nota não está no símbolo citado). Citação no formato `arquivo` + símbolo.

A nota nomeia os eixos como X esquerda–direita, Y frente–fundo, Z piso–teto. O produto já fixou outra convenção e ela não se troca: `js/domain/coordinateAxes.js` `AXIS_CONVENTION` = `x-horizontal-y-height-z-depth`, com `AXIS_LABELS` (X largura, Y altura, Z profundidade). DXF de planta já existe (`exportDxfR12`). IFC completo e CAD editável continuam fora de escopo; datum não autoriza esses dois.

## (a) Datum, piso acabado e coordenadas

**Classe: parcial.**

O zero vertical é o piso acabado (NPA). O documento guarda o estado do piso à parte das alturas medidas:

- `js/domain/surveyDocument.js` `WORK_FLOOR_STATES` = `subfloor` | `finished` | `mixed`. `formatSurveyDocumentHeader` imprime contrapiso, piso acabado ou misto, acabados pendentes, datum (nota de origem ou marca de nível) e espessura de piso existente ou prevista.
- `js/domain/validationEngine.js` `publishedFinishedHeightMm` devolve a altura medida e não desconta `finishedFloorThicknessMm`. A espessura fica registrada; não reescreve o NPA.

A origem do cômodo inteiro continua nota, foto e marca de nível (`formatSurveyDocumentHeader`). No projeto focado, `projectSteps` declara a origem em texto: piso acabado e limite esquerdo do trecho. Obstáculo e tubulação desse projeto são cotas até a borda, não uma polilinha.

O quadro local da parede, no Profissional, já existe. `js/domain/wallPosition.js` `createWallPosition` mede X ao longo da parede, Y a partir do piso acabado e Z para dentro do ambiente, e grava `axisConvention` igual a `AXIS_CONVENTION`. Y é a altura que a nota chama de Z. `WALL_TECHNICAL_TYPES` marca tomada, interruptor, registros, pontos de água e gás e saída de esgoto com `point: true`. `js/domain/proSequence.js` cria `position3d` com `createWallPosition(..., technical.point)` e `openingSteps` emite `wallPositionSteps`. Com `point: true`, X e Y ancoram no centro. Esse centro não é lacuna. O catálogo Medir (`MEP_SPEC`) não usa esse quadro: lá a tomada ainda é uma altura “ao centro ou à base”, com a distância ao canto nas notas.

## (b) Largura, altura e profundidade em várias estações

**Classe: parcial.**

Há dois mecanismos, e eles não fazem a mesma coisa.

No catálogo do cômodo, as três leituras de certas famílias **são** estações, não repetição do mesmo ponto. `js/domain/sampleStrategy.js` `spatialFamilyForMeasureId` / `sampleModeForMeasureId`: comprimento de parede e deslocamento de vão = `wall-length` (base, meio, alto); largura de porta, janela, nicho e cortina = `opening-width`; altura desses vãos = `opening-height`; pé-direito = `ceiling`; comprimento, profundidade e altura de bancada e `width_N` = `span`. `js/domain/consensus.js` `finalizeTriple`, no modo `spatial`, trata a variação como dado de obra: as-built é a média (ou a mediana se houver outlier) e o valor para o móvel é o mínimo (`computeTripleStats` `safeMm`). `js/domain/surveyDocument.js` `usesNamedHeightStations` e `minPositionFromReadings` nomeiam o lugar desse mínimo como `bottom` | `mid` | `top`, só para comprimento de parede e largura de vão. Altura de vão não ganha esse nome.

No projeto focado (nicho, parede, pia, cortina, persiana), as estações são medidas separadas e cada uma pede três leituras do mesmo ponto. `js/domain/surveyProjects.js` `projectSteps`: largura em baixo, meio e alto; altura em esquerda, centro e direita; profundidade em esquerda, centro e direita para nicho, pia e persiana. A terceira estação e as diagonais são recomendadas, não obrigatórias (`RECOMMENDED_PROJECT_FIELD`, `isRequiredProjectField`). Isso não se reabre: é o fechamento N26.

**Atualização 26/09/2026 (NT-ASB-LEV-001).** Em parede e nicho a grade 3×3 e as seis profundidades de fundo deixam de ser obrigação universal. A grade e as diagonais continuam disponíveis; a terceira estação segue recomendável. Profundidade de fundo só é obrigatória com vão arquitetônico confirmado. Nichos de marcenaria à frente da parede não ativam essa profundidade. O motor está em `js/domain/interventionChecklist.js` e é o que `projectSteps` e a exportação leem. A estação medida fica na própria leitura (`stationMm`): altura na faixa de largura, posição horizontal na faixa de altura. Ponto elétrico afetado é uma coleta que se conclui (posição, espelho e função conhecida ou não identificada). Uma segunda troca de datum volta a envelhecer o prumo. Desatualizado não aparece como OK, e não se aplica crítico não conta como feito.

O que falta é a síntese entre essas estações. `js/domain/floorPlanLayout.js` `resolveProjectEnvelope` chama `firstProjectMm`, que devolve a primeira as-built de `width_1`…`width_3` (e o mesmo para altura e profundidade), não o mínimo, nem o máximo, nem o Δ, nem a frase “converge para o teto”. Cada estação guarda o próprio mínimo de repetição; o nicho não publica um mínimo limitante único.

As seis profundidades de fundo (inferior e superior × esquerda, centro, direita) são obrigatórias só com vão arquitetônico confirmado (`placement` `cavity`). Sem essa confirmação, o fundo fica em `confirm` e não entra como obrigatório. Nicho de marcenaria à frente da parede não ativa essas seis profundidades.

## (c) Desnível e prumo em mm/m e em ângulo

**Classe: parcial.**

Prumo de parede, quando há Δx e H: **sólido.** `js/domain/plumb.js` `computeWallPlumb` calcula `mmPerM = (Δx / H) × 1000`, percentagem, razão e `degrees` por arco-tangente. `formatWallPlumbReport` imprime os dois. Referência de atenção ~2 mm/m (`WALL_PLUMB_LIMIT_MM_PER_M`). `evaluatePlumbPublication` exige instrumento e direção; sem isso não publica como OK.

Desnível de piso e teto: a inclinação existe, o mm/m da nota não é o número publicado. `js/domain/slope.js` `computeSlope` (e `formatSlopeReport` para o teto e as inclinações gravadas) e `js/domain/plumb.js` `computeFloorLevelness` dão Δh, percentagem, razão `1:X` e graus. `formatFloorLevelReport` e `formatSlopeReport` imprimem `i` em %, não em mm/m. A fórmula da nota `S = 1000 × ΔZ / L` é o mesmo quociente que o prumo já usa; no piso e no teto ela não está nomeada.

No projeto focado, o prumo é um único milímetro. `evaluatePlumbContext` (`validationEngine.js`) não copia a altura do nicho para H do prumo: sem direção e altura-base próprias, os dependentes ficam pendentes e largura/profundidade não são descontadas. `focusedPlumbHostHeightMm` existe e não alimenta essa publicação.

## (d) Diagonais, diagonal teórica e ângulo de canto

**Classe: parcial.**

Diagonais e hipotenusa de referência: o cálculo existe e não prova esquadro sozinho.

- `js/domain/audit.js` `listOpeningSquareProofs` compara |D1 − D2| de porta, janela e corrida (catálogo e Pro). Limiar legado `OPENING_DIAGONAL_SPREAD_MM` = 15. Sem pontos e plano confirmados, `squareOk` fica nulo e o finding `opening_diagonal_spread` é aviso. Diagonais do ambiente acima de 30 mm geram `diagonal_spread`, também aviso.
- `js/domain/validationEngine.js` `evaluateRectangleDiagonalHypothesis` calcula `√(W²+H²)` e os residuais `d1MinusHypMm`, `d2MinusHypMm` e `diagonalSpreadMm`. O status é `insufficient_data` até pontos e plano confirmados; confirmados, o status vai a `pass` **sem olhar o tamanho do residual**. `collectRuleResults` chama isso no nicho e na parede usando a as-built do meio (`width_2`, `height_2`), não o conjunto de estações. `evaluateQuadrilateralConsistency` aceita quadrilátero irregular se os triângulos fecham e só falha relação de distância impossível. Confere com a NT, D02: diagonal igual não é prova, e irregular consistente não se rejeita.

Ângulo de canto pela lei dos cossenos e modo 3-4-5: **ausentes.** `js/domain/proSequence.js` `interiorAngleFromTurn` só converte um ângulo que o usuário digitou (`turnDeg` + esquerda/direita) em ângulo interno `180 − signed`. Não há OA, OB, AB nem `arccos`. `js/domain/guide.js` etapa `esquadro_check` é um lembrete manual de comparar diagonais, não uma medição 3-4-5.

## (e) Planicidade da parede

> **Remediação posterior:** a grade 3×3 e o pico a pico cru estão no item 2; o plano `fitReferencePlane` está feito (ver “Posterior — feito”). O parágrafo abaixo é o estado de antes dessa entrega. `computeWallPlumb` continua a não ser esse ajuste.

**Classe: ausente.**

Não há grade 3×3 nem plano por mínimos quadrados. `computeWallPlumb` mede um Δx numa altura; não calcula `max(ri) − min(ri)` de distâncias a um plano laser, nem resíduos `ri = zi − (a xi + b yi + c)`. A família `wall-length` amostra três alturas do comprimento, o que vê convergência da largura, não barriga da face.

O plano por mínimos quadrados a nota marca como versão futura. Fica no fim deste plano, depois de existir uma grade medida.

## (f) Repetibilidade e incerteza combinada

**Classe: parcial.**

Repetibilidade de três leituras no mesmo ponto: **sólida**, e não se reinventa.

- `js/domain/consensus.js` `computeTripleStats`: média na grade de 0,1 mm, mínimo e máximo crus, amplitude, as-built média ou mediana. `safeMm` é o mínimo observado, nunca arredondado para cima e nunca acima do as-built.
- `js/domain/sessionMeasures.js` `recordTripleMeasure` grava esse trio. A tolerância de spread depende do instrumento (`resolveSpreadToleranceMm`: trena dispersa mais que laser). Não é uma incerteza combinada.
- `js/domain/validationEngine.js` `evaluateRepeatRule`: três leituras, amplitude contra o critério legado de 5 mm (`LEGACY_REPEAT_CRITERION_MM`), que não é tolerância universal. `normalizeSpreadException`: aceitar o spread grava motivo, responsável e finalidade e a regra permanece `fail`.
- Modo espacial não entra nessa regra (`collectRuleResults` só chama `evaluateRepeatRule` quando `sampleMode !== 'spatial'`).

Incerteza combinada `√(Uinstrumento² + Urepetição² + Ureferência²)` e `Urep = amplitude/2`: **ausentes.** `evaluateUncertainty` devolve sempre `uncertaintyStatus: 'not_evaluated'`. Três leituras iguais são repetibilidade nula observada, não avaliação de incerteza. `uncertaintyStatusOf` só aceita `evaluated` se a entrada já trouxer `uncertaintyModelId`. `formatTripleStats` (`dimensions.js`) imprime “incerteza não avaliada”. Não se substitui isso por amplitude/2.

## (g) Envelope de fabricação da peça rígida

**Classe: parcial.**

O mínimo limitante de uma medida, e a folga como número de projeto, já existem. A fórmula da nota `Wfab = Wmin − U − CL − CR` no nicho, com a sobra virando tamponamento, não fecha.

- Referência conservadora por papel: `geometricRoleForMeasureId` e `conservativeReferenceMm`. Vão (`clearance`) → mínimo observado. Ocupação de cuba, sifão, tubo, apoio, rodapé em projeção, pilar e viga (`obstacle_extent`) → máximo observado. O mesmo máximo, ao lado do mínimo legado, vale para corpo e projeção da coifa, corpo da geladeira, largura externa do quadro, dimensão externa da cuba e espessura de arremate da porta, da janela e do guarda-corpo (M02 e M03 fechados). O vão do fogão permanece no mínimo. Uma cadeia de paredes partida não assume junta na origem (M04 fechado). É o contrato “Valor seguro” em [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md) e a NT D05. CSV: `exportMeasuresCsv` colunas `geometric_role`, `conservative_reference_kind`, `conservative_reference_mm`. A fila aberta continua só NT-MEDIA.
- `js/domain/planningZones.js` `computeZoneFit`: a largura controlante é o mínimo dos `safeMm` ligados à zona; a altura e a profundidade idem. Para armário, `recommended.widthMm = controlante − 2×sideMm − perda de prumo`, e a altura desconta folga superior e o Δh do par de piso. Variação de largura acima do limiar gera o aviso `walls_not_parallel` (“prever painel de arremate”). Isso é o gérmen do tamponamento, não uma peça fora do corpo rígido.
- `envelopeMeasureIdsForZone` lê face e vão do percurso Profissional, mais ids que a zona listar. Não varre `target_*_width_1`…`_3` do projeto focado. O desenho do nicho continua na primeira as-built (`resolveProjectEnvelope`).
- `U` não entra na conta. Descontar amplitude/2 violaria `evaluateUncertainty`.
- `projectDerivationStatus`: espessura de chapa e folga são derivação. Folga 0 ≠ folga não definida. 118 mm não vira 18.

Interseção de seções: `evaluateAlignedEnvelope` avisa que o mínimo das larguras não é o envelope alinhado quando os intervalos não se sobrepõem. É mais estrito que o `Wmin` simples da nota e não está ligado ao fit do nicho.

---

## Interferências

**Rodapé: parcial, no que a fabricação precisa medir.** Altura e projeção são medidas próprias, não o limite da parede. `js/domain/dimensions.js` `deriveBaseboardCabinetryHints` traduz isso em altura de sapata e redução de profundidade útil. No Profissional, `toggleProWallDetail` com `baseboard` aloca início, fim, altura e espessura ao longo da parede. Perfil (meia-cana, reto, etc.) fica em nota. O app não escolhe entre recortar, remover, avançar ou tamponar: essa escolha continua humana. Não vira tarefa.

**Tubulação com trajetória: ausente.** No projeto sob pia, `projectSteps` registra uma caixa: posição horizontal até a borda esquerda, altura da borda inferior, largura ocupada e projeção. `geometricRoleForMeasureId` trata `pipe_width` / `pipe_depth` como `obstacle_extent` (máximo). `listInterferencesFromSession` ergue medidas com `pipe` no id para largura ou profundidade e uma posição em texto. Não há polilinha P1, P2, P3 nem mudança de direção.

**Tomada pelo centro: parcial.** No Profissional o centro já é o alvo. `js/domain/wallPosition.js` `WALL_TECHNICAL_TYPES.outlet` tem `point: true`. `createWallPosition` ancora X e Y em `center` (Y = altura desde o piso acabado, o Z da nota) e Z na face da parede. `openingSteps` publica essas três distâncias por `wallPositionSteps`. Interruptor e registros seguem o mesmo quadro. O que o ponto não guarda: largura, altura e profundidade da placa. Em `proSequence.js`, tipo com `point: true` apaga `width` / `height` / `depth` antes de gravar o item; `technicalSizeSteps` só emite a dimensão que sobrou em `dimMeasureIds`. Também não há tipo de serviço (energia, rede, coaxial, HDMI, ar-condicionado) como campo. No catálogo Medir, `MEP_SPEC` continua uma altura “do NPA ao centro (ou base)”, com parede e canto nas notas, sem `position3d`.

## Matriz por elemento

| Elemento da nota | Classe | O que já está | Citação |
| --- | --- | --- | --- |
| Guarda-roupa / nicho | parcial | Estações de largura, altura e profundidade, diagonal recomendada, prumo, rodapé. Sem síntese do mínimo, sem planicidade, sem envelope do corpo rígido. | `surveyProjects.js` `projectSteps`, `PROJECT_KINDS.niche` |
| Painel de TV | parcial | Não há tipo próprio. O projeto `wall` cobre largura, altura, diagonal, prumo e rodapé. No Profissional, tomada e interruptor já têm centro X/Y na parede (`WALL_TECHNICAL_TYPES`, `createWallPosition`). Faltam planicidade, tamanho da placa, tipo de serviço, posição da TV, percurso elétrico e plano de frente do móvel. | `PROJECT_KINDS.wall`, `wallPosition.js` `createWallPosition` |
| Bancada | parcial | `counter_N_length`, `_depth` e `_height` são família `span` (três pontos ao longo da corrida, seguro = mínimo). Não há frente ≠ fundo, profundidade esquerda ≠ direita, diagonal, ângulo nem recorte. | `spatialFamilyForMeasureId` |
| Porta | parcial | Largura em três alturas, altura em três posições, diagonais opcionais, peitoril/verga no catálogo, sentido `in` \| `out` \| `sliding` \| `unknown`. A folha aberta não virava área de giro nesta avaliação; o giro de 90° está feito em `leafSweepAreaMm2` (ver “Posterior — feito”). No projeto focado há uma projeção do obstáculo. | `spatialFamilyForMeasureId`, `surveyDocument.js` `normalizeDoorSwing` |
| Janela | parcial | O mesmo quadro da porta, com peitoril. Sem espessura de parede nem guarnição como entidade geométrica obrigatória. | `spatialFamilyForMeasureId` |
| Rebaixo de gesso | parcial | Pé-direito em cantos e meios; módulo `ceiling_drop` com os quatro cantos da face inferior em `ceiling_drop_1` e `ceiling_drop_2`; no Pro, `toggleProWallDetail` `ceilingDrop` pede oito campos (início, fim, queda, profundidade e os quatro cantos) antes de voltar à parede. O mínimo e o máximo dos cantos medidos estão em `listSoffitCornerRanges` (ver “Posterior — feito”). Luminária, cortineiro e ar-condicionado não são pontos obrigatórios desse elemento. | `toggleProWallDetail`, `wallDetailMeasureIds`, `computeZoneFit` (aviso `shared_ceiling_clearance`) |
| Cortina / persiana dentro e fora do vão | parcial | `mounting`: `inside` \| `outside` \| `ceiling` (`normalizeProjectState`). A lista de medidas não troca com o mounting: largura em três alturas e pé-direito valem para os dois; persiana tem profundidade, cortina tem afastamento e recolhimento esquerda/direita. `computeZoneFit` no kind `curtain` soma transbordos (lógica de fora do vão) em vez de usar o mínimo para montagem interna. | `surveyProjects.js` `projectSteps`, `computeZoneFit` |

## Fechamento

**Classes de precisão configuráveis (±10 / ±5 / ±1–3 mm): ausente como modo.** O que existe é outra coisa: `surveyType` preliminar / conferência / final em `formatSurveyDocumentHeader`, e `toleranceMm` de sessão mais instrumento em `resolveSpreadToleranceMm`. A NT deixa explícito que tipo final não é peça apta para fabricação (`evaluateProcessStates`, contrato “Estados do processo”). As classes da nota parecem o D3 adiado (tolerância por perfil de usuário). Não se abre o D3. Se um dia houver modelo de incerteza, o nome da classe pode rotular esse modelo; até lá não é tarefa.

**Validação que bloqueia inconsistência geométrica: parcial.** `evaluateProcessStates` separa coleta, documento, verificação e revisão técnica. Verificação vai a `inconsistencies` quando alguma regra está `fail`. A hipótese retangular fica `fail` quando os pontos e o plano estão confirmados e o residual contra √(W²+H²) passa de 15 mm (40 mm devolve `fail`). Sem pontos ou plano o estado continua `insufficient_data`, mesmo com residual 0. O aviso de diagonal não impede `surveyType: final` nem `planningReady`. Não se deve amarrar o bloqueio ao tipo de visita: isso quebraria o contrato. A regra enxerga o residual: com pontos e plano confirmados, acima de 15 mm fica `fail`.

**Redundância geométrica: parcial.** A hipotenusa e a consistência do quadrilátero estão citadas em (d). Não há segundo caminho para cada cota, nem cossenos.

**Grau de confiança A–D: feito como rótulo do modelo nomeado** (`precisionGrade`; ver “Posterior — feito”). Na data desta avaliação estava ausente: `uncertaintyStatusOf` era só `not_evaluated` | `evaluated`. O campo `confidence` em `js/domain/aiScope.js` continua a confiança 0–1 do escopo por IA e não classifica milímetro. Sem modelo, o texto segue “incerteza não avaliada”.

**Fluxo de campo em cinco etapas: parcial.** O app é Home → Escopo → Medir → Revisão. Datum, geometria grossa, prumo/nível e interferências estão espalhados no roteiro; `esquadro_check` é conferência opcional, não um portão “Levantamento Final”. Não se cria um quinto modo nem se reabre o D2 (Medir já é lista + formulário).

**Relatório do nicho no formato da nota: parcial.** `formatSurveyDocumentHeader`, `projectReportContext` e `exportMeasuresCsv` entregam tipo de visita, piso, datum, papel geométrico e mínimo/máximo por medida. Não há o bloco único com estações, mínimo do nicho, prumo dos dois lados, planicidade, ±U e status P3. O relatório não deve inventar essas linhas antes do cálculo existir.

---

## Plano por importância

Ordem da cadeia da nota. Item já sólido não reaparece como trabalho. Prioridade dentro de cada etapa: o que muda a peça rígida que tem de entrar no vão.

### Já não precisa de trabalho

- Zero no piso acabado, contrapiso/misto/acabado separados, espessura de piso armazenada e não descontada (`publishedFinishedHeightMm`).
- Convenção de eixos shipped. Não adotar o Y = profundidade da nota.
- Três leituras do mesmo ponto, amplitude, `safeMm` = mínimo observado, aceite de spread que permanece `fail`.
- Amostragem espacial do catálogo: variação esperada, seguro = mínimo da corrida, lugar do mínimo em comprimento de parede e largura de vão.
- Prumo em mm/m e em graus quando Δx e H existem, com proveniência.
- Desnível de piso em Δh, % e graus (falta só publicar mm/m; a conta não se reescreve).
- Papel geométrico e referência conservadora; folga 0 ≠ folga ausente.
- Diagonal como hipótese, não como prova; quadrilátero irregular consistente não é rejeitado.
- Rodapé medido à parte da parede, com início e fim no Pro.
- Estados de coleta, documento, verificação e revisão independentes.
- DXF R12 de planta. IFC, CAD editável e milímetro só por visão não entram.
- Terceira estação e diagonais de projeto focado continuam recomendadas (N26). Não voltar a obrigatórias.
- Centro da tomada, do interruptor e dos registros na parede do Profissional: X e Y ancorados no centro, Y desde o piso acabado (`createWallPosition`, `WALL_TECHNICAL_TYPES`). Não medir de novo esse centro.

### O que falta

1. **Pontos de controle — síntese do vão.** No projeto focado, publicar mínimo, máximo, variação e o nome da estação (baixo/meio/alto, esquerda/centro/direita) entre as larguras, alturas e profundidades já gravadas. `resolveProjectEnvelope` e o desenho deixam de usar a primeira média. Não inventar a estação que não foi medida. Não fundir as três leituras de uma estação numa média só: repetição e estação continuam distintas, como `projectSteps` já pede.

2. **Pontos de controle — planicidade por grade.** Distâncias a um plano de referência numa grade (a nota sugere 3×3) e o pico a pico `max − min`. Serve ao fundo do guarda-roupa e ao painel. Sem ajustar plano matemático nesta etapa.

3. **Pontos de controle — profundidade na face.** Onde o corpo encosta no fundo, medir inferior e superior em esquerda, centro e direita (seis pontos), e dizer onde está o mínimo. Hoje a profundidade do nicho tem três posições.

4. **Pontos de controle — interferência que colide com o corpo.** Tubulação como trajetória de pontos (cada mudança de direção), não a caixa do projeto sob pia. Na tomada, o que falta é o tamanho da placa (largura, altura, profundidade) e o tipo de serviço. O centro X/Y no Profissional já nasce com `createWallPosition` quando `point: true`; `technicalSizeSteps` não recupera as dimensões que esse ramo apaga. O catálogo Medir (`MEP_SPEC`) ainda não entra nesse quadro. Não recolocar o centro como trabalho novo.

5. **Medida redundante — residual que enxerga o número.** Comparar as diagonais com `√(W²+H²)` usando as estações, não só a média do meio. Se o residual passar do critério declarado, a regra fica `fail` (verificação `inconsistencies`). Confirmar pontos e plano não pode virar `pass` com dezenas de milímetros de diferença, que é o que `evaluateRectangleDiagonalHypothesis` faz hoje. Não tratar diagonal igual como esquadro provado. Não impedir o tipo de visita `final`: o bloqueio é da verificação, não do rótulo da visita.

6. **Medida redundante — ângulo do canto.** Lei dos cossenos com OA, OB e AB, e o 3-4-5 como atalho do mesmo cálculo (pernas maiores, mais sensível). O ângulo digitado do Profissional (`interiorAngleFromTurn`) permanece para quem já mediu com transferidor; não se substitui um pelo outro em silêncio.

7. **Cálculo — mm/m no piso e no teto.** Ao lado do % e do grau que `computeSlope` / `computeFloorLevelness` já produzem, publicar `1000 × Δh / L`. Não criar outra fórmula de inclinação.

8. **Cálculo — frase de prumo no nicho.** Quando o prumo focado tiver direção e altura-base próprias, o texto mostra o deslocamento em mm e o mm/m. Não herdar H da altura do nicho (`evaluatePlumbContext` já proíbe o desconto automático).

9. **Envelope — corpo rígido do projeto focado.** Ligar as estações do item 1 ao fit que `computeZoneFit` já sabe fazer quando recebe ids: mínimo limitante, menos folga esquerda, menos folga direita, menos perda de prumo, menos calço de piso. A diferença entre máximo e esse corpo fica como arremate (o aviso `walls_not_parallel` é o embrião), não como aumento do corpo. Não subtrair incerteza enquanto `evaluateUncertainty` disser `not_evaluated`.

10. **Envelope — dentro do vão ≠ fora do vão.** Com `mounting = inside`, a cota crítica da persiana/cortina é o mínimo das larguras e das alturas. Com `outside` ou `ceiling`, a cota é a largura externa desejada mais o recolhimento, que é o sentido do ramo `curtain` de `computeZoneFit`. A lista de `projectSteps` passa a seguir o mounting em vez de medir “largura da parede” nos dois casos.

11. **Incerteza combinada, só com modelo nomeado.** Instrumento, repetição e referência entram quando existir `uncertaintyModelId` e `uncertaintyStatus = evaluated`. Até lá o relatório continua “incerteza não avaliada”. Proibido usar amplitude/2 como ±. As classes ±10 / ±5 / ±1–3 mm da nota não se implementam como D3; no máximo nomeiam um modelo futuro.

12. **Relatório do nicho.** Um bloco legível com as estações, o mínimo, o Δ, o prumo em mm e mm/m, as interferências registradas e o corpo rígido do item 9. Linha que o cálculo ainda não tem (planicidade antes da grade, ±U antes do modelo, “precisão P3”) não se imprime.

### Posterior — feito

- Plano por mínimos quadrados `z = ax + by + c`, com máximo para fora, máximo para dentro e pico a pico dos resíduos. **Feito.** `fitReferencePlane` usa só as células medidas da grade 3×3 (coluna = x, linha = y). O registro da grade guarda o pico a pico cru e não recebe coeficientes. Menos de três pontos, ou pontos colineares, não publicam plano. `computeWallPlumb` não é esse ajuste.
- Grau A/B/C/D por medida, depois do modelo do item 11. **Feito.** `precisionGrade`: ≤ 3 mm A, ≤ 5 mm B, ≤ 10 mm C, acima disso D. Só com `uncertaintyModelId` e estado avaliado. Sem modelo, o rótulo continua “incerteza não avaliada”. A confiança da IA de escopo não entra. O grau não altera `safeMm`, o corpo rígido nem `planningReady`.
- Área varrida pela folha e os quatro cantos do rebaixo. **Feito.** `leafSweepAreaMm2` publica π r² / 4 quando o sentido é `in` ou `out` e há largura adotada. `sliding` e `unknown` não inventam raio. `listSoffitCornerRanges` publica mínimo, máximo e contagem dos cantos medidos; canto ausente não vira zero e a altura única não é copiada. Nenhum dos dois muda a largura do corpo rígido do nicho nem a completude de campo.

### Fora desta fila

NT-MEDIA e qualquer raster inventado. Reabrir P1–P3 históricos, D2, N1–N26, X01–X16 ou C01–C05. D3 (tolerância por perfil de usuário) e a passada humana de acessibilidade: a nota encosta no primeiro pelo tema “tolerância configurável”; os dois só andam se o dono pedir, e este plano não os promove. IFC completo, CAD editável, PDF/planta certificada, CRDT, contas na nuvem, cota em milímetro só por visão.
