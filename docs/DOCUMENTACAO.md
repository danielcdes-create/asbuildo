# Asbuildo — Documentação completa

**Versão do produto:** 2.3.3 (PWA offline-first + `asbuildo-server` em Rust `axum`/`tokio`/`mongodb` + aplicativos nativos Tauri v2 Windows `.exe` / Android `.apk`)
**Público:** marceneiros, projetistas de cozinha, designers e arquitetos de interiores, e auxiliares em campo  
**Stack:** Rust 2021 (`crates/asbuildo-core` + `asbuildo-server`, binário estático `musl` em `alpine:3.21` + `src-tauri/` Tauri v2) + HTML + CSS + JavaScript ESM (`npm start` = `cargo run --release -p asbuildo-server`)  
**Contratos operacionais vigentes:** [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md) (schema 10, projetos com situação persistida, sync, conflitos, referência conservadora por papel geométrico, estados independentes, privacidade, navegação). NT-ASB-VALIDACAO-001: [NT-ASB-VALIDACAO-001.md](./NT-ASB-VALIDACAO-001.md). Notas técnicas datadas descrevem o estado observado na data; não substituem essa matriz.

---

## 1. Propósito

### O que é

O **Asbuildo** é um guia web **offline-first** (núcleo de medidas no navegador) que conduz um **leigo** no levantamento **as-built** de ambientes residenciais e comerciais (cozinha, banheiro, sala, genérico), com rigor útil para **marcenaria de precisão** e para **design de interiores** (rebaixo/gesso, cortinas/persianas, mesas, tapetes).

Opcionalmente, no intake, um **pipeline de IA** (Grok Imagine + visão) ajuda a **definir o escopo** (o que existe no cômodo / o que medir), sem substituir a trena.

### O que não é

| Não é | Por quê |
|-------|---------|
| CAD 2D/3D interativo | Não desenha planta editável |
| **Cotas em mm só por IA/visão** | As-built numérico = **3 leituras** (ou N/A), não inventado da foto |
| Topografia / laser scanner | Medidas manuais com trena/laser de obra |
| ERP / orçamento / CRM | Só coleta e exporta medidas |
| Backend multi-usuário em nuvem | Sessão no navegador (+ arquivo JSON); sync LAN opt-in (D-S5) no PC de campo, sem contas |

### Valor central

1. Reduz erro de medição (3 leituras → as-built + seguro).  
2. Remove ambiguidade (“qual janela?”) com **quantidades**, **numeração** e **convenção de percurso**.  
3. Fala a língua da marcenaria: **NPA**, **Int/Ext (Lint/Lext)**, desnível de piso/parede, export com labels explícitos.  
4. (Opcional) Acelera o **escopo** com croqui IA + sugestão de módulos — sempre com override manual.

### Ferramentas de campo assumidas

- Trena a laser **Mileseey D9 Pro**
- **Trena de 5 m** (manual)
- Nível / esquadro / fita crepe / celular (dicas no guia)

---

## 2. Fluxo do usuário

Os relatos datados no histórico (§15) descrevem a versão da época; as regras deste fluxo, [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md), o [GUIA-DE-CAMPO.md](./GUIA-DE-CAMPO.md) e o **? do app** descrevem o comportamento atual.

### Organização da coleta e consistência visual

**Organizar a coleta** apresenta **O que medir** no modo Medir e **Itens complementares (opcional)** no Profissional. Módulos/quantidades avançados começam recolhidos; na coleta dá para adicionar o que aparecer. O croqui da convenção P1…N aparece nos dois modos; é um exemplo da numeração, não a planta medida do percurso.

**Sugestões pelas fotos (opcional)** e **Roteiros personalizados** começam recolhidos. **Revisar sugestões** só aparece quando há mudanças aplicáveis. A proposta respeita o modo e o ambiente atuais; no Profissional, exclui módulos/quantidades gerenciados pelo percurso. Alterações de ambiente, modo ou escopo invalidam uma revisão anterior antes de aplicar.

Preparação e requisitos vêm antes da coleta. Explicações complementares ficam em “i” ou frases expansíveis; campos, valores, pendências e erros continuam visíveis. Pendências usam fonte vermelha na coleta, submedidas, lista, pia e revisão. Desenhos usam [cores fixas por categoria](PADRAO-CORES-DESENHOS.md); a cor do estado não substitui a identidade do elemento.

### Fotos cotadas e aquisição remota

A galeria da coleta apresenta orientação contextual de enquadramento e cobertura. A captura mantém `sessionId`, `measureId` e título da etapa antes do processamento assíncrono; a foto volta à origem correta mesmo se o usuário navegar. O título vira legenda. Em `unmeasured` e restrições da pia, uma referência vazia pode ser preenchida com a nova foto, sempre para conferência humana.

O editor permite Mão/pan/zoom, Pino, Seta, Cota, Caixa, Texto, Traço, recorte, rotação, espelho, lente/HDR, comparação e exportação PNG. Original e croqui têm posições independentes. **Voltar ao original** zera o estado persistente de edição sem apagar o original nem preferências de organização. A calibração linear de dois cantos vale somente para o rodapé; a homografia da parede inteira exige quatro cantos ordenados e largura/altura já medidas. Pinos/cotas fotográficos são estimativas pendentes de aceite e nunca preenchem `r1/r2/r3`.

Na Revisão, **Cobertura fotográfica** classifica restrição sem foto como prova necessária, sugere vistas para vãos/pia/posições já coletados e reconhece etapas com a quantidade recomendada. É um painel de evidências com deep-link para a etapa, não um validador geométrico ou de nitidez.

A D9 Pro permite disparo pelo app no perfil físico ensaiado (firmware 4.2, protocolo 3.3, hardware 1.0), com referência conferida no visor e um toque por aquisição de cerca de 9 segundos. O indicador de emissão acompanha o ciclo; sua natureza estimada fica na camada técnica, mantendo a observação física como desconhecida. Reserva do campo e cancelamento impedem preencher outra medida com uma resposta tardia. Ver [implementação de fotos](IMPLEMENTACAO-FOTOS-COTADAS.md) e [ensaio da D9/xAI](ENSAIO-D9-XAI-2026-09-13.md).


### Hierarquia mental (obrigatória para ler o resto)

```
Obra               →  Casa Silva, Apt 302
  └── Cômodo       →  nome curto (Salinha, Cozinha) = session.roomName
        └── Projeto →  levantamento completo | nicho | parede | sob pia | cortina | persiana
              └── Como medir / roteiro → coleta conforme o objetivo
```

- **Obra** agrupa cômodos (índice da biblioteca: `projectId` / `projectName`).
- **Cômodo** é a unidade de medição; o nome **não** é o checklist.
- **Projeto de coleta** vive em `session.surveyProjects`; `activeProjectId` identifica o registro aberto. Nome, objetivo definido na criação, situação e medidas pertencem ao projeto. Medidas dos alvos são separadas por ID; medidas e fotos gerais são compartilhadas. **Coleta geral do imóvel** (`locationKind: work`) permite um local geral sem subdivisão, mas não agrega sessões existentes. Contrato, persistência, cortineiro e limitações: [HIERARQUIA-PROJETOS.md](./HIERARQUIA-PROJETOS.md).
- **Notas do local** (`basicDescription`) são opcionais; legados que só tinham descrição ainda contam como identidade no gate.
- **Home** (`#panel-home`, logo Asbuildo ou breadcrumb do topo): **Obras e cômodos**, com os projetos de cada cômodo — não fica embutida no Escopo.

Guia prático de obra: **[GUIA-DE-CAMPO.md](./GUIA-DE-CAMPO.md)**.

```
0. HOME                      1. ESCOPO                    2. MEDIR                   3. REVISÃO
┌──────────────────┐       ┌────────────────────┐       ┌──────────────────┐       ┌────────────────────┐
│ Obras e cômodos  │       │ Obra + nome local  │       │ 3 leituras / N/A │       │ Tabela as-built    │
│ + Nova obra      │  →    │ Projeto            │  →    │ Medir / Pro      │       │ Planta / elevação  │
│ + Novo cômodo    │       │ Foto (≥1)          │       │ Int/Ext, anexos  │       │ Desníveis / teto   │
│ (modo na criação)│       │ CTA Continuar      │       │                  │       │ Auditoria / export │
└──────────────────┘       │ Ajustar depois     │       └──────────────────┘       └────────────────────┘
                           │ (modo / roteiro)   │
                           └────────────────────┘
```

No Escopo, a faixa **Obrigatório para medir** identifica responsável (texto do aparelho), obra e abrangência (cômodo isolado ou imóvel inteiro). O painel de projetos oferece criação explícita por objetivo e abertura dos registros existentes. No imóvel, fila de ambientes isolados ou planta baixa contínua orientam o trabalho sem criar projetos ao escolher uma opção. Nicho não confirma vão arquitetônico. Nome do local e ≥1 foto continuam obrigatórios. O CTA fixo é **Continuar a medir** quando há um projeto, ou **Iniciar levantamento completo** para começar o primeiro levantamento sem usar o formulário de criação. **Como medir** ajusta o modo do projeto aberto, incluindo Profissional para parede avulsa. Documento, notas, roteiro e IA ficam em **Ajustar depois** (`#intake-adjust-later`), fechado. A espessura do piso só aparece com contrapiso. Criar um cômodo permite deixar seu primeiro projeto para depois.

### Gate obrigatório (entrar em Medir)

Sem **≥1 foto ampla** e **identidade do cômodo** não se acessa o guia.

- Identidade = `roomName` **ou**, em sessões legadas, `basicDescription` não vazia (`resolveRoomName` / `hasRoomIdentity` em `sessionStages.js`).
- Notas do local sozinhas, se o usuário já preencheu **nome do cômodo**, não substituem o nome.

A lista de passos vem do **perfil + módulos + quantidades** (e, no Pro, da sequência livre). Isso pode ser:

1. **Manual** (padrão, sempre disponível), ou  
2. **Sugerido pela IA de escopo** (opcional). Após o pipeline, o app **preenche sugestão** de módulos/quantidades; aplicar exige clique + confirmação (nunca autoaplica).

A IA **não** preenche leituras em mm.

### Ajuda na UI (info-tip “i”)

Toda dica contextual (Home, Escopo, Medir, Revisão, Ajustes e diálogos) fica no botão **“i”** ao lado do rótulo — um painel que abre/fecha no clique, sem `title=` nativo do browser. Status (`role="status"`), estados vazios, alertas, decisões e identificação da etapa continuam visíveis. O drawer **?** é o manual básico completo, da criação do cômodo à exportação; inclui todas as ferramentas do editor, referência geométrica, gestão de fotos e cobertura fotográfica. O glossário em Ajustes concentra termos como NPA e Int/Ext.

### N/A (ausente)

Se o elemento não existe no trecho (ex.: sem rodapé), use **Sem este elemento / N/A**.  
Não se inventa zero. A auditoria limpa números e face se o storage estiver inconsistente.

### Modo de captura unificado (Profissional + projetos focados)

A etapa **2. Medir** opera com `session.guideViewMode: 'pro'` unificado no schema (`'list'`, `'wizard'` e valores legados hidratam automaticamente para `'pro'` em `sessionStages.js`). O fluxo de coleta adapta-se automaticamente ao objetivo do projeto ativo em `session.surveyProjects`:
- **Levantamento completo (`room`)**: abre o percurso Profissional de paredes, ângulos e aberturas hospedadas, mais a lista de itens complementares ao lado.
- **Parede ou trecho (`wall`)**: abre a vista dedicada da parede avulsa (`focusedProWallView.js`) sobre os IDs `target_<projectId>::<field>`, sem exigir percurso do cômodo.
- **Projetos específicos (`niche`, `sink`, `curtain`, `blind`)**: abrem diretamente a lista focalizada de pontos do alvo (`freeGuideView.js`), sem exigir perímetro do ambiente.

Hierarquia: **Obra › Cômodo › Projeto**. Cada projeto é um registro de trabalho com nome, objetivo, medidas e situação próprios (**Iniciado**, **Em andamento** e **Concluído**, com ações **Concluir/Reabrir**). Escolher o tipo só prepara a criação; **Criar projeto** inicia um novo registro e **Abrir** retoma um existente. É possível criar apenas o cômodo e iniciar seus projetos depois. [Contrato de hierarquia](HIERARQUIA-PROJETOS.md).

Nos dois modos, avançar, abrir ou voltar de uma coleta **começa no topo da tela**, sem focar automaticamente um campo nem abrir o teclado. Atalhos explícitos levam ao início da seção escolhida. Salvar, digitar ou atualizar a mesma tela mantém a posição. Biblioteca, ajustes, ajuda, diálogos e editores seguem as regras de navegação em [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md).

**Editar, organizar e excluir fotos** vale em qualquer modo. Vetores e ajustes permanecem separados da base. Favorita, capa e exclusão individual dos próximos envios não alteram os pixels. A substituição assistida cria outra identidade e preserva a anterior. Ao excluir um original com croquis, o diálogo decide se os filhos são mantidos ou excluídos; tombstones impedem ressurreição por merge.

**Default:** toda sessão opera em `guideViewMode: 'pro'` (`'list'`, `'wizard'` e valores legados hidratam automaticamente para `'pro'`).

Detalhes de implementação relevantes para manutenção futura:

- A identidade de sessão, tela, modo, subvista e etapa controla a entrada no topo. O shell e o guia coordenam foco sem rolagem; não há salto automático para r1, referência ou botão. Diálogos e visualizadores reiniciam também o painel interno ao abrir; a atualização do mesmo conteúdo preserva a posição.
- Uma leitura **digitada mas não confirmada** (r1/r2/r3 preenchidos, botão "Salvar" não tocado) é **salva automaticamente** antes de qualquer navegação para longe da etapa (Próxima/Anterior/Ir à revisão/Voltar ao início/trocar de modo/voltar à lista) — `autoSaveCurrentMeasureIfNeeded()` em `js/app/shell/guideHandlers.js`. Se a etapa é uma **medida extra** (`custom_1..10`) sem nome preenchido, a navegação é **bloqueada** (fica na etapa, com aviso) em vez de perder a leitura em silêncio. Duas guardas do autosave, ambas de defeitos reais encontrados em 2026-08-05: (1) ele **não regrava** quando o formulário apenas **espelha** o que já está salvo — regravar recalculava o consenso e desfazia um ponto aceito por "Aceitar assim mesmo", devolvendo-o a 'recoleta'; (2) ele **só grava com as 3 leituras preenchidas**; um trio parcial alterado **bloqueia a navegação** e mantém o formulário recuperável. Falha de persistência também impede “Confirmar e avançar”, N/A, aceite de spread, Refazer, voltar ao guia e troca de modo — a UI reverte e pede retry/export. O save **explícito** continua avisando normalmente nos dois casos.
- Trocar de ambiente invalida o contexto transitório no store e nos controladores, independentemente de passar pelo Escopo. Formulário, voz, fotos, IA, fila e ajustes conferem sua sessão/etapa de origem. Fotos concluídas em segundo plano não restauram a navegação anterior. Ver [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md).
- **Modo Profissional é um caminho de dados paralelo, auto-contido** (`js/domain/proSequence.js`): sua própria lista ordenada (`session.proSequence`), seu próprio motor geométrico (`walkProSequence` — anda o polígono com os ângulos reais, N ilimitado, generaliza `floorPlanLayout.js`'s `walkPolygon`), e um único ponto de funil (`stepsFromProSequence` + `stepsFromSpatialLayout`, consumido por `js/app/sessionHelpers.js`'s `stepsForSession`/`measureStepsForSession`) que faz export/progresso/checklist/auditoria "enxergarem" o modo sem precisar de consciência dele espalhada por esses módulos. Ids `pro_wall_N_*`/`pro_<tipo>_N_*` nunca colidem com o catálogo estático (`wall_N_length` etc.) — namespace deliberadamente separado. Depois de cada comprimento o coach pergunta abertura **nesta parede** e se o próximo trecho vira **à esquerda ou à direita** (não 90°/270° interno). A planta desenha croqui de partida com 0 paredes e o trecho + fantasma do próximo; a elevação da última parede aparece no guia. Extras do perfil (pilar, viga…) nascem colapsados com “Tem X? / Não tem”.

#### Envelope no Profissional (NT-IA-002)

A árvore do produto **não muda**: Obra (opcional) › Espaço/cômodo › Checklist › Pontos. O que muda é a **unidade de persistência** no Profissional:

| Onde | O quê |
|------|--------|
| Espaço | Padrão `pro_ceiling_height_default`; “Cozinha + Área de Serviço” é **um** cômodo |
| Face (`prow_N`) | Altura e rebaixo **opt-in**; altura livre = altura − queda |
| Abertura (`proo_*`) | Peitoril, verga, vão — nunca `window_N_*` do Essencial |
| Intervenção (zona de projeto) | Consome face e/ou vão por âncora; sem âncora exigida não vai ao exporto |
| Setor espacial (opt-in) | Recorte Cozinha / Área de Serviço **no mesmo espaço** — não é outro cômodo; nomes com “+” **não** viram setor sozinhos |
| Trecho (opt-in) | Fatia no meio da parede quando altura/forro muda |
| Pano de forro (opt-in) | Retângulo de gesso em planta, ancorado em uma ou mais faces |
| Multi-âncora | `hostFaceIds[]` / `hostOpeningIds[]` — L, trilho em dois vãos, pano entre duas paredes |

**Herança sem mentira:** face sem opt-in herda o padrão do setor (se houver) e depois o do espaço; opt-in ligado e leitura vazia → **incompleto** (não copia o 2620 mm). O Essencial permanece 22 medidas, sem setor/trecho/disciplina. A hierarquia foi introduzida no schema v6; a sessão atual usa **v10**, incluindo fotos cotadas, evidências de aquisição e projetos com situação dentro do cômodo. Fixture: `test/spatial-hierarchy.test.js` + `test/spatial-layout.test.js`.

---

## 3. Convenção de levantamento

Documentada na etapa do guia **“Convenção de levantamento (ordem padrão)”** e no export.

| # | Regra |
|---|--------|
| 1 | **Origem:** batente interno da porta de entrada (ou canto marcado) |
| 2 | **Planta:** perímetro **anti-horário** → Parede 1, Porta 1, Janela 1… |
| 3 | **Vertical:** alturas do **NPA** (nível do piso acabado) para cima |
| 4 | **Horizontal:** faces acabadas |
| 5 | **Int / Ext:** padrão = **Int** (Lint/Cint/Aint = dentro); Ext só se o projeto pedir fora/fachada |
| 6 | **Piso:** grade cantos + 1,0–1,5 m (módulo Desnível de piso) |
| 7 | **Prumo:** quinas e meio do pano (módulo Desnível de parede) |
| 8 | **3 leituras** por ponto: **espaciais** (pé-direito, parede, vão) em 3 estações distintas; **repetição** (tomada, offset, espessura) no mesmo lugar. Média/mediana + mín controlante |

### Croqui SVG numerado (D-P2)

`js/domain/surveySketch.js` gera um croqui esquemático (polígono com **P1…N**, **ENTRADA**, seta **CCW**).  
Aparece no **intake** (atualiza com a quantidade de paredes) e na etapa **`setup_survey_convention`** do guia.  
Não é planta cotada — só a convenção de numeração.

**Geometria (planta, norte em cima):** P1 = parede da entrada (embaixo no desenho); P2…N seguem **anti-horário** (para n=4: sul → leste → norte → oeste).

### Faces Int / Ext

| Face | Símbolos | Uso |
|------|----------|-----|
| **Int** (padrão marcenaria) | Lint, Cint, Pint, Aint | Vão livre / face a face de **dentro** |
| **Ext** | Lext, Cext… | Fachada, peitoril de fora, contorno externo |
| *(não aplica)* | — | Pé-direito, Δx de prumo, tomadas, alturas NPA de móvel |

---

## 4. Perfis, módulos e quantidades

### Perfis

13 perfis builtin (11 de 2026-08-06 + `gypsum` / `window_treatments` em 2026-09-07). Nenhum módulo fica de fora de todo perfil (trava em `test/profiles-new.test.js`).

| ID | Uso típico |
|----|------------|
| `essential` | **Campo rápido (D-P1, default):** paredes, larguras, diagonais **do ambiente**, portas, janelas (vão completo) + pé-direito **por amostra** — 22 pontos. Diagonais de vão (porta/janela/corrida) são opcionais e ficam de fora deste perfil. |
| `generic` | Qualquer cômodo (enxuto + pilar/viga/nicho/vão sob escada + desníveis + MEP + extras) |
| `kitchen` | Cozinha **isolada** — eletros, bancada, torre quente, coifa; sem lavanderia |
| `kitchen_service` | Cozinha **integrada** com área de serviço — o `kitchen` acima + máquina de lavar (id mantido por compatibilidade histórica; o rótulo é o que mudou) |
| `laundry` | Área de serviço / lavanderia **isolada** — caimento do piso (ralo) tratado como prioridade |
| `bathroom` | Banheiro / lavabo — inclui corrida de armário (gabinete) e box de vidro |
| `living` | Sala / quarto / circulação — cortinas/persianas, mesas, tapetes, pilar e sanca por padrão |
| `closet_office` | Closet / home office — corrida de armário e nicho na frente |
| `balcony` | Varanda / sacada / área gourmet — inclui guarda-corpo e mesa |
| `garage_storage` | Garagem / depósito — estrutura aparente + bancada de trabalho, sem eletros de cozinha |
| `commercial` | Loja / sala comercial — inclui mesas e tapetes |
| `gypsum` | **Rebaixo / forro de gesso** — projeto de teto (queda + tamanho em planta, sancas, vigas, trilho) |
| `window_treatments` | **Cortinas / persianas (projeto)** — vão, laterais, folga, trilho; sem corrida de armário |

API: `createEssentialScope()` ≡ `createSurveyScope('essential')`. Depois o usuário pode religar módulos nos checkboxes.

**Amostragem de pé-direito por perfil (decisão D1, 2026-08-05).** O `essential` pedia 9 pontos só de teto (4 cantos + centro + 4 meios de parede) — sobre-amostragem que contradizia a promessa de "campo rápido" e fazia o novato desistir no meio. Agora ele coleta a malha mínima: **centro + 2 cantos opostos** (`ceiling_corner_1`/`ceiling_corner_3`), que já revela teto caído ou inclinado. Os demais perfis mantêm a malha completa, que escala com a quantidade de paredes. Total do essencial: **25 → 19 → 22 pontos** (vão de porta/janela ganhou espessura e posição da janela). Diagonais de vão (`door_N_diagonal_1/2`, `window_N_diagonal_1/2`, `cabinet_run_N_diagonal_1/2`) **não** entram no essencial — `isStepActive` as exclui para o campo rápido continuar em 22. Regra em `js/domain/profiles.js`; travada por `test/profiles.test.js` e `test/opening-square-proof.test.js`.

**Perfil × Modo Profissional (2026-08-06).** Em Modo Profissional, paredes/aberturas/prumo/rebaixo vêm da sequência livre — o perfil só decide o que fica **fora** dela (pilar, MEP, bancada, eletros, acabamentos, extras). `essential` (o default) não liga nenhum desses módulos, então rende **0 pontos** nesse modo — achado direto do dono do produto, olhando o intake. `js/domain/guide.js`'s `profileIsInertInPro(profileId)` detecta isso; `js/app/shell/scopeControls.js` desabilita a opção no `<select>` com o motivo no texto e troca automaticamente para `generic` (com toast desfazível) ao entrar em Profissional com um perfil inerte. `PRO_MANAGED_MODULE_IDS` (`js/domain/proSequence.js`) esconde do intake, nesse modo, os módulos cujo controle não faz nada (porta/janela/nicho/cortina/prumo); `ceiling_drop` é caso à parte — só o seletor "Rebaixos" some, "Sancas" continua. Sugestão de perfil relacionado ("smart nudge", `getRelatedProfileSuggestion` em `profiles.js`): ao escolher `kitchen`/`laundry`/`kitchen_service`, um aviso oferece trocar para o perfil isolado/integrado correspondente — nunca troca sozinho, só sugere.

### Módulos (exemplos)

- **Núcleo (sempre):** segurança, convenção, paredes, larguras, diagonais, pé-direito  
- **Porta / Janela / Pilar / Rebaixo** — contáveis  
- **Cortinas / persianas / rolo** — vão + laterais + folga de profundidade + trilho (default no perfil `living`)  
- **Desnível de piso** (NBR 9050) — “pares no piso” = 2 pontos no chão + distância L  
- **Prumo da parede** (desaprumo; práticas NBR 15961-2) — trecho de parede se “cai” (Δx, H)  
- **Inclinação do teto** (avançado, revisão)  
- **Acabamentos** — só material/visual (sem misturar geometria)  
- **Bancada, pia, MEP, extras**
- **Mesas** (jantar / centro / lateral) e **tapetes** — móveis soltos de interiores  
- **Geladeira** e **Fogão/cooktop** — módulos **separados** (`fridge` / `stove`; não mais um único “kitchen_appliances”)  
- **Rodapé** — trechos 1…N (quantidade no intake); cada trecho = altura + espessura; derivados de marcenaria na revisão; legado `baseboard_height` migra para trecho 1

#### Porta / janela / corrida vs cortina (não confundir)

| Módulo | O que mede |
|--------|------------|
| **Porta** | Vão de marcenaria: largura, altura, distância ao canto, espessura; **diagonais 1 e 2 do vão** (opcional, prova de esquadro — não substitui as diagonais do ambiente) |
| **Janela** | Peitoril, altura/largura do vão, posição, espessura; mesmas diagonais de vão opcionais |
| **Corrida de armário** | Larguras topo/meio/base, alturas, profundidade livre; mesmas diagonais de vão opcionais |
| **Cortinas / persianas** | Pacote do tecido/persiana: vão, laterais (stack/painel), folga (ex. prateleira 5 cm), altura do trilho |

Uma **porta de vidro sala→varanda** pode usar **os dois** em paralelo. Cortinas **não substitui** Porta.

### Quantidades (1…N)

Cada tipo contável vira **instâncias numeradas** no guia (ex.: `Janela 1`, `Janela 2`).  
Na UI, cada seletor tem **rótulo leigo** + ajuda no painel **“i”** (`title` / `shortHelp` no domínio; sem texto solto na linha e sem `title=` nativo).

| Tipo | Default | Máx. | Rótulo UI (resumo) |
|------|---------|------|--------------------|
| Paredes | **4** | 6 | Perímetro anti-horário |
| Larguras | 1 | 3 | Vão parede a parede |
| Portas / janelas | 1 | 6 | Elementos do croqui |
| Pilares / rebaixos / bancadas | 1 | 4 | Elementos do croqui |
| Pares no piso | 1 | 4 | 2 pontos no chão + L |
| Paredes p/ prumo | 1 | 4 | Trechos se a parede “cai” |
| Vãos cortina | 1 | 6 | Cortina/persiana/rolo |
| Geladeira / fogão / pia | 1 | 2 | Eletros / cubas |

**Pé-direito** escala com paredes: cantos `1…max(4, wallQty)` e meios `ceiling_wall_mid_1…wallQty`.

---

## 5. Regra das 3 medidas

**Armazenamento canônico:** milímetros (mm).

Dois modos de amostragem (`js/domain/sampleStrategy.js`):

| Modo | Onde | O que as 3 entradas são | Spread alto |
|------|------|-------------------------|-------------|
| **Espacial** | Pé-direito, comprimento de parede, vão de porta/janela, larguras, bancada | **3 pontos distintos** da corrida (não o mesmo lugar 3 vezes) | Variação **esperada** (laje, piso, prumo). Recoleta só se um ponto ficar **isolado** e absurdo (viga, furo, lugar errado) |
| **Repetição** | Tomada, offset até canto, espessura, **diagonal de vão**, prumo Δx | 3 leituras do **mesmo ponto** (pega erro de mira) | `(máx − mín) > tolerância efetiva` → **recoleta** |

1. Sempre registra as **3 leituras** e o intervalo **mín–máx**.  
2. **As-built** = média aritmética; se houver **outlier claro**, usa a **mediana**. O método de adoção fica explícito; diferença média/mediana **não é erro**.  
3. **Mínimo/máximo observados** no relatório. O campo legado `safeMm` é o mínimo. Referência conservadora depende do papel geométrico: vão livre → mínimos; obstáculo (ex. rodapé) → máximos.  
4. Repeat: se `(máx − mín) > critério legado de 5 mm` (identificado, não tolerância universal): marca **recoleta**; o intervalo **não é apagado**. Aceite grava **exceção** e a regra permanece `fail`. Spatial: o spread vira dado de obra.

Ordem das 3 entradas **não altera** o resultado (ordem-invariante).

**Qualidade do móvel planejado:** o armário precisa caber no ponto mais apertado. Por isso o pé-direito linear pede 3 estações (extremos da corrida + meio), não 3 disparos no mesmo lugar.

**Tolerância efetiva depende do instrumento** (`resolveSpreadToleranceMm`): o chip **Trena 5 m** usa `max(base × 3, 15 mm)`; **D9 Pro** (ou sem instrumento declarado) usa a base do projeto (padrão **5 mm**). Uma trena de mão numa parede de 3 m dispersa mais que o laser — cobrar dela a tolerância do laser prendia o ponto em "recoleta" para sempre.

**Válvula de escape do spread:** com o ponto preso em recoleta e as 3 leituras registradas, o botão **"Aceitar assim mesmo (marcar p/ conferir)"** grava **mediana** como valor adotado, **não altera a amplitude** e registra exceção (motivo, responsável, finalidade, restrição). A regra de repetição **permanece `fail`** — o aceite não vira `pass` nem libera fabricação. Relatório: linha `EXCEÇÃO (regra de repetição permanece fail, não pass)`. CSV/JSON: `spread_accepted` + `spread_exception`. Uma recoleta posterior dentro do critério limpa a flag.

**Leitura por voz (opcional):** `🎤 Falar leitura` reconhece o número e **pede confirmação** antes de preencher r1/r2/r3 (`fillNextEmptyReading`). Chrome envia o áudio à nuvem Google — o app exige opt-in (`asbuildo_voice_cloud_consent_v1`). Textos de sistema e reconhecimento de voz seguem o locale **pt-BR** ou **en-US**; nomes e notas do usuário não são traduzidos. A pausa invalida conexões/capturas pendentes e impede que uma leitura tardia preencha o campo.

**Leitura pela trena D9 Pro (opcional):** um toque em `📡 Trena` liga a escuta BLE; cada MEASURE preenche o próximo `r1/r2/r3` vazio (e a etapa seguinte). Toque de novo pausa. DP 9 (`dis_current`, mm) via Web Bluetooth. Protocolo Tuya BLE no domain (`js/domain/tuyaBle.js` — AES-CBC com padding zero, MD5 puro; WebCrypto PKCS#7 quebraria o frame). O adapter (`js/app/adapters/laserAdapter.js`) é o único lugar que toca `navigator.bluetooth` (`0xA201` no filtro, `0x1910` em `optionalServices`; `subscribeMeasures` para a escuta contínua). Chaves em `localStorage` (`asbuildo_tuya_ble_v1`) ou, no PC, `GET /api/tuya-ble/credentials` (socket **e** `Host` de loopback; lê `tools/tuya-recon/.env`). Peer de LAN HTTP e `Host: *.ts.net` (Tailscale Serve) levam **403**. Confirmado no Chrome do PC (2026-08-30) e no Chrome/WebAPK do celular via Tailscale (2026-08-31). No celular exige contexto seguro: URL `https://….ts.net` do `npm start` (Tailscale Serve), não `http://192.168.x.x`. Laboratório e capturas: [tools/tuya-recon/README.md](../tools/tuya-recon/README.md).

API: `finalizeTriple` / `resolveSpreadToleranceMm` em `js/domain/consensus.js`; `acceptSpreadMeasure` em `js/domain/sessionMeasures.js`.

---

## 6. Desníveis e inclinações

### Desnível de piso (módulo dedicado)

Em linguagem de obra: **1 “par no piso”** = ponto A + ponto B no chão + distância L entre eles (se o piso “anda”).

- Pares: cota h1, h2, distância L horizontal  
- \( i(\%) = (\Delta h / L) \times 100 \)  
- Limites de atenção: transversal ~2 %, longitudinal ≥5 % como rampa (NBR 9050)  
- Desnível abrupto: ≤5 mm / 5–20 mm / >20 mm  
- UI: coleta no guia; **cálculo na revisão** + export

### Prumo da parede / desaprumo

**Não é “pano de prato”:** é um **trecho de parede** medido para ver se está vertical ou “cai”.

- Δx (deslocamento horizontal), H (altura)  
- \( i = \Delta x / H \) em mm/m (ref. prática marcenaria ≤ 5 mm/m e máx. absoluto ≤ 15 mm/pano; orientação de arremate a partir de > 5 mm)  
- UI: coleta no guia; **cards na revisão** + export

### Cortinas / persianas (módulo dedicado)

Por vão (`curtain_N_*`): largura e altura do vão, altura de queda, altura do trilho, laterais E/D, folga de profundidade, notas (tipo, fixação).  
Perfil **living** liga o módulo por padrão.

### Anexos de foto por etapa

No guia, cada etapa pode receber até **6** fotos (croqui no papel, ângulos, detalhe com trena). A **Foto recomendada** fica no **i** de “Fotos desta etapa” e adapta o enquadramento a vãos, pontos, superfícies, acabamentos e pia. A miniatura abre o editor vetorial/cotas ou permite excluir somente o vínculo escolhido. Remover foto/anexo preserva as medidas numéricas.
Toda mídia inline persistida em data URL usa a mesma política pura (`mediaPolicy.js`): somente data URL
base64 JPEG/PNG/WebP/GIF, com MIME igual à assinatura mágica e até 750 000 bytes (enquanto ativos binários de fotos cotadas no IndexedDB / `measurement-assets` / `mediaChunks` suportam até 16 MiB).
SVG, URL `http(s)`, base64 inválido e MIME falso são descartados. Na hidratação,
legados inseguros geram o finding `unsafe_attachment_stripped` e o corpo reparado
é regravado no mesmo slot/ID.

### Inclinação do teto (revisão)

- Dois pés-direitos + L no piso  
- % · razão 1:X · graus · direção no croqui  
- API: `computeSlope` em `js/domain/slope.js`

---

## 6b. Pipeline IA de escopo (opcional)

Requer `npm start` (`asbuildo-server` em Rust; fallback legado `npm run start:node`) e `asbuildo/.env` com `XAI_API_KEY`.
Antes do primeiro envio de fotos, a UI exige consentimento explícito e persistido localmente.

| Etapa | O que faz | API / módulo |
|-------|-----------|----------------|
| 0. Fotos | Até **5** fotos amplas no intake, ordem **anti-horária** desde a entrada | `widePhotos[]` · `MAX_WIDE_PHOTOS` |
| 1. Imagine | **Cada** foto → croqui B&W as-built (mesmo `LINE_DRAWING_PROMPT`) | `clarifyPhotoToLineDrawing` · `/images/edits` |
| 2. Análise | Conjunto de croquis → JSON de elementos (visão multi-parede) | `analyzeLineDrawingsForScope` · chat visão |
| 3. Merge | JSON → `modules` + `quantities` (evidence-based) | `mergeAnalysisIntoScope` |
| 4. UI | Galeria + sugestão ainda não aplicada; **Revisar sugestões** abre as mudanças pertinentes ao modo, e a aplicação exige confirmação no contexto atual; opt-in `#ai-auto-pipeline` só autoexecuta a análise | `diffSurveyScopes` · `applyAnalysisToSession` · `#btn-ai-pipeline` |
| 5. Contrato | Modelos e schema pinados (D-AI1) | `PINNED_XAI_*` · `SCOPE_ANALYSIS_SCHEMA_VERSION` em `aiConfig.js` |

**Regras de merge (importantes — evidence-based):**

- **Chave de elemento omitida** no JSON: **não altera** o módulo da base (não inventa `present:false`).  
- **`present: false` explícito** desliga o módulo mapeado.  
- **`present: true` explícito** força o módulo ON e **vence** `omitModules` que liste o mesmo módulo.  
- **`present` omitido + `count > 0`:** trata como presente e atualiza quantidade (ex.: `{ door: { count: 2 } }`).  
- **Objeto incompleto** (`{}`, `count: 0` sem `present`): **ignorado** (sem forceOff).  
- **`omitModules`:** só a lista **explícita** do modelo desliga módulos adicionais.  
- **Geladeira e fogão** são módulos **separados** (`fridge` / `stove`); legado `kitchen_appliances` migra no hydrate.  
- `mep` = tomada **ou** interruptor (só se as chaves forem citadas).  
- **core** permanece ligado.

**Proxy:** `asbuildo-server` (`asbuildo-server/src/routes/ai.rs` + `scripts/dev-server.mjs`) expõe `/api/ai/status|clarify|analyze|pipeline|diagnostics`, `/api/ai/measurement-photo-jobs` e `/api/ai/measurement-photo-jobs/:id[/result]` (suportando fotos cotadas até 16 MiB e respeitando `XAI_HTTP_TIMEOUT_MS`).
Por padrão o listener aceita somente **localhost / 127.0.0.1 / ::1**. Com
**modo LAN** ligado (`ASBUILDO_ALLOW_LAN=1`), estáticos,
`/api/health`, `/api/session` e **`/api/ai/*`** passam a aceitar peers na
mesma rede local (`isPrivateLanAddress` — faixas RFC 1918 + link-local, nunca
IP público). Fora do modo LAN, o socket deve ser loopback; o acesso via Tailscale Serve
(`https://*.ts.net`) aceita identidade verificada `Tailscale-User-Login` (recusando `Tailscale-Funnel-Request`) ou exige o token de sincronização. As rotas IA exigem sessão same-origin
em cookie `HttpOnly` e aplicam limite de corpo, timeout, concorrência (`OwnedAiPermit`) e rate
limit chaveado por identidade. Imagens remotas e `profileHint` fora dos IDs reais de `PROFILES` são
rejeitados antes do upstream. A chave **não** vai ao browser — o proxy nunca
expõe `XAI_API_KEY` na resposta nem em `Debug`/logs. Todas as respostas
recebem CSP (`self`, ESM/SW, `data:` apenas para imagem), `nosniff`,
`Referrer-Policy`, bloqueio de frame, `X-Request-Id` e `Permissions-Policy`
(`camera=(self), microphone=(self), bluetooth=(self)`).

**HTTPS no celular (Tailscale Serve, confirmado 2026-08-31):** `npm start`
tenta `tailscale serve --bg <porta>` e imprime `https://<seu-pc>.ts.net` (ex.:
`https://estacao-pc.tailnet.ts.net`). O servidor escuta em HTTP no loopback;
o daemon Tailscale termina TLS. O browser do telefone manda
`Origin: https://….ts.net` — `isSameOriginRequest` compara o **host** (http
ou https), não força `http://${host}` (isso barrava o celular com "Origem não
permitida"). Cookie de sessão ganha `Secure` só nesse caso.
`ASBUILDO_TAILSCALE_SERVE=0` desliga o proxy. **Não usar `tailscale funnel`**
(público). A tailnet precisa ter o Serve habilitado (página
`https://login.tailscale.com/f/serve?…` na primeira vez). Sem Tailscale:
`adb reverse tcp:5173 tcp:5173` → `http://localhost:5173` no Chrome do
telefone. Testes em `test/dev-server-security.test.js`.

Sem chave ou sem servidor: mensagem clara; perfil/módulos manuais intactos.

**Achado 2026-08-03 — PWA instalado (ícone da tela inicial) era bloqueado por engano.** `isSameOriginRequest` (portão same-origin de toda requisição) rejeitava qualquer header `Sec-Fetch-Site: cross-site`, incluindo a navegação inicial de um PWA instalado no Android: o Chrome marca essa abertura como cross-site porque o "iniciador" é o WebAPK/launcher do sistema, não uma página web — mesmo sendo o próprio usuário abrindo o próprio app. Resultado real: instalar o Asbuildo na tela inicial via USB (`adb reverse`) e abrir pelo ícone retornava `{"ok":false,"error":"Origem não permitida."}`. Corrigido: a rejeição por `cross-site` agora é pulada quando a requisição é uma navegação de documento no topo (`Sec-Fetch-Mode: navigate` + `Sec-Fetch-Dest: document`) — não enfraquece a proteção real, porque (a) todo fetch feito depois pela própria página carregada é `same-origin` de verdade, e (b) uma navegação cross-site maliciosa de verdade continua barrada pelo cookie de sessão `SameSite=Strict`, que o browser nunca anexa numa navegação disparada por outra origem. Teste de regressão: `test/dev-server-security.test.js` ("abrir um PWA instalado…").

---

## 7. Persistência

### Credenciais xAI (IA)

| Arquivo | Papel |
|---------|--------|
| `asbuildo/.env` | Única fonte em arquivo no runtime — `XAI_API_KEY`, modelos e, opcionalmente, endpoint (gitignored) |
| `.env.example` | Modelo sem segredo |

O endpoint padrão é exclusivamente `https://api.x.ai/v1`. `XAI_BASE_URL`
customizado só é usado quando for HTTPS (sem credenciais/query/fragmento) e
`ASBUILDO_ALLOW_CUSTOM_XAI_BASE=1`. O status informa apenas `xai-default` ou
`custom-https`, sem revelar a URL. Não há fallback runtime para xsearch nem
caminho pessoal hardcoded.

### Biblioteca de obras e cômodos (localStorage)

| Chave | Conteúdo |
|-------|----------|
| `asbuildo_library_v1` | Índice: `activeId` + entradas (título, perfil, `projectId`/`projectName`, updatedAt, …) |
| `asbuildo_sess_{id}` | Corpo **completo** da sessão (`roomName`, foto + anexos + medidas, …) |
| `asbuildo_session_v1` | Espelho **enxuto** da ativa (compat legado): **sem** `widePhotoDataUrl` nem anexos de etapa; medidas numéricas intactas (`leanMirrorSession`) |
| `asbuildo_snapshots_v1` | Até **8** snapshots leves (D-S3) antes de “Novo cômodo” — medidas sem data URLs; o sync também grava em `snapshots` no Atlas |

**Cota (D-S1):** `storageQuota.js` estima bytes das chaves Asbuildo. Soft ~70% / hard ~90% de 5 MiB típico. Banners no intake e na revisão (`#storage-quota-banner*`) + aviso no `persist` quando soft/hard.

**Operações na UI (Home — Obras e cômodos):**

- Listar por **obra** (grupos) + **avulsos**; empty state ilustrado quando vazio  
- **+ Nova obra** → em seguida diálogo de **primeiro cômodo** (nome + modo de medição). Cancelar esse diálogo (Escape ou Cancelar) apaga só a obra que `confirmNewProjectName` acabou de gravar, e só se ela ainda não tem cômodo. Abrir Cômodo numa obra vazia já existente não a remove. Obra que já tem cômodo permanece; a exclusão explícita só remove a obra vazia.  
- **+ Novo cômodo** (obra opcional, nome e primeiro projeto opcional) — o atual permanece na lista; grava snapshot leve D-S3. Criar só o cômodo deixa a contagem de projetos em zero; uma foto geral não cria um levantamento. Dentro de cada cômodo, projetos reais têm nome e situação, podem ser abertos, concluídos, reabertos e arquivados sem apagar medidas.  
- Abrir / renomear cômodo / mover de obra / apagar (menu **⋯**)  
- Importar / Baixar arquivo de sessão `.json`; o padrão seguro omite toda mídia,
  e a opção “com mídia” é separada e confirmada  
- Importação tem três modos explícitos: **novo ambiente** (ID novo, padrão),
  **substituir mesmo ID** (sem merge) e **mesclar no aberto** com resumo do
  diff. Corpos sem ID são rejeitados no arquivo; slots locais legados sem ID
  são reparados no próprio slot e auditados.

**Título na lista:** preferência `session.roomName`; se vazio, legados usam `basicDescription`. Com `roomName` explícito, o título da lista acompanha o nome do cômodo a cada save.

### Central de privacidade

- Consentimento versionado em `asbuildo_ai_photo_consent_v1`; sem ele, nenhuma
  chamada que envie fotos à xAI é feita.
- O consentimento pode ser revogado a qualquer momento.
- “Limpar todos os dados locais” exige confirmação e remove todas as chaves
  `asbuildo_*` de `localStorage`/`sessionStorage` e caches cujo nome começa por
  `asbuildo`, preservando chaves/caches de outras aplicações.

### Central de recuperação (DATA-04 / DATA-06)

- Snapshots leves (`asbuildo_snapshots_v1`, máx. 8) listados no intake com data,
  motivo, descrição e contagem de pontos.
- **Restaurar como novo** importa o snapshot com ID novo e grava `before_restore`
  do ambiente atual (desfazer).
- **Apagar** remove só o snapshot.
- **Reindexar biblioteca** varre `asbuildo_sess_*` órfãos, remove entradas sem
  corpo, alinha ID do slot e guarda backup do índice (`asbuildo_library_index_backup_v1`).
  Também roda automaticamente em todo boot (`bootstrapLibrary`), mas só grava
  backup/índice quando há algo real para corrigir — um boot sem órfãos/reparos
  não sobrescreve o backup nem regrava o storage (fix 2026-07-25).
- Corpos vivos usam `sessionSchemaVersion` (hoje `10`) com migração idempotente no hydrate (`surveyType` / `workCondition` / `datum` / `completenessStatus` / projetos de coleta com situação / fotos cotadas).
- **Backup de todos os ambientes (fora do browser).** Snapshots e backup de índice
  moram no mesmo `localStorage` — limpar os dados do site apaga tudo junto.
  **"Baixar backup (todos os ambientes)"** gera um único `.json`
  (`asbuildo-library-backup-v1`) com todas as sessões da biblioteca, **sem mídia
  por padrão** (checkbox "Incluir fotos" para o opt-in). **"Restaurar backup…"**
  importa o arquivo passando cada sessão pelo mesmo pipeline de sanitize do
  import de sessão única e adiciona **como ambiente novo** — nunca sobrescreve
  os existentes. API: `buildLibraryBackup`/`parseLibraryBackup`
  (`js/domain/sessionFile.js`).
- **Lembrete de backup:** com ≥ 2 ambientes e nenhum backup nos últimos 30 dias,
  a revisão mostra um aviso não-bloqueante (`shouldRemindBackup`,
  `js/domain/fieldPrefs.js`; carimbo em `asbuildo_last_backup_at_v1`).

**Posição no guia:** campo `currentStepId` na sessão — sobrevive a F5, reabrir ambiente e import; se o id sair do escopo (módulo/qty), é **clampado** a `null`.

### Multi-aba

- Evento `storage` em outras abas do mesmo origin.  
- Reconcilia a **lista**; se o corpo do id aberto nesta aba ainda existe, **não força** troca de ambiente.  
- Escrita concorrente no **mesmo id**: **merge de medidas** (`mergeSessionBodies` em `sessionMerge.js`):
  - ids distintos → **união** (as duas abas contribuem);
  - mesmo id, **os dois lados tocados pelo usuário** (as-built OK, N/A ou recoleta — completude ≥ 1) → vence o **`updatedAt` mais recente da entrada**. A completude **não** decide aqui: uma recoleta deliberada precisa vencer um número antigo. Sem essa regra, remedir um ponto já OK e obter spread alto era **descartado em silêncio** — o app dizia "Refaça as 3 leituras" e mantinha o valor anterior marcado OK na revisão e nos exports (defeito real, corrigido em 2026-08-05; é a mesma correção que N/A já recebera em 2026-07-25, agora generalizada);
  - mesmo id, **um lado nunca tocado** (vazio/pending) → vence a entrada com conteúdo, por mais antiga que seja (uma aba vazia jamais apaga dado real);
  - empate total de relógio → preferência da gravação/storage;
  - **conflito só é anunciado quando os lados diferem de verdade:** duas entradas idênticas (eco da própria escrita voltando pelo reconcile) não contam como conflito, e um reconcile que não muda nada não mostra banner nenhum;
  - `currentStepId`: no **save**, vence o writer (navegação avança); no **reconcile**, vence a aba local;
  - save no library também mescla com o corpo já gravado antes de sobrescrever.
- Banner multi-aba (`#multi-tab-banner`, dispensável) informa que houve merge (não é last-write cego de medidas).  
- **Não** é CRDT/OT multi-dispositivo.

### Foto

1. No intake: até **5 fotos amplas** (`widePhotos`, ordem anti-horária desde a entrada); **← / →** alteram a posição e **⋯** abre edição/organização.  
2. Gate para **entrar** no guia: `hasWidePhoto` (≥1 JPEG/PNG/WebP/GIF) + **identidade do cômodo** (`hasRoomIdentity` = `roomName` ou descrição legada).  
3. **Continuar** mid-guia/revisão: `canContinueSurvey` — após strip de cota **não expulsa** se a identidade do cômodo permanece (reanexe foto como evidência quando puder).  
4. Fotos de medição e assets vivem no IndexedDB; o corpo da sessão guarda referências. Migração de binários legados só remove o data URL depois de gravar e verificar o SHA-256. Se houver quota/asset ausente, mantém o original recuperável ou bloqueia a operação com erro; **medidas são preservadas**.  
5. Pipeline IA: só fotos amplas do intake (máx. 5, CCW); Imagine **por foto**, análise conjunta; croquis salvos mesmo se a análise falhar.  
6. O editor guarda overlays/ajustes reversíveis e a exportação PNG compõe a aparência. Favorita, capa, exclusão de sync e substituição assistida pertencem à gestão da foto. Exclusões explícitas usam tombstones; o sync automático de medidas manda referências (`keepPhotoMeta`) sem confundir ausência de bytes com exclusão.

### Arquivo de sessão

- Formato: `asbuildo-session-v1`  
- Contém estado completo (medidas, faces, módulos, foto opcional, slopes, settings, **`currentStepId`**)  
- **Não** confundir com export CAD/BIM JSON (`asbuildo-cad-bim-v1`)

### Sync (Atlas, D-S5)

O PWA trabalha offline com `localStorage` para índice/corpo da sessão e IndexedDB para originais/assets das fotos de medição. Com o PC no atalho (Tailscale HTTPS), **sincroniza sozinho** com o Atlas. O browser nunca fala com o Mongo. **Não** é CRDT nem Funnel.

| Peça | Detalhe |
|------|---------|
| Autenticação | Na URL HTTPS via Tailscale Serve (`Tailscale-User-Login` verificado pelo `tailscaled`), a autenticação é automática; em LAN tradicional ou nos apps nativos, usa `ASBUILDO_SYNC_TOKEN` ≥ 16 informado uma vez em **⚙ Ajustes → Sincronização** (`localStorage` `asbuildo_sync_token_v1`; migra `sessionStorage` legado) |
| Disco / Atlas | Sem `MONGO_URI`: `.asbuildo-data/` no servidor. Com URI: database **`asbuildo`** no Atlas (nove coleções DDL v7, incluindo `projects` / `sessions` / `media` / `mediaChunks` / `snapshots`). Fotos fora do body (limite 16 MiB). [MODELO-DADOS-MONGODB.md](./MODELO-DADOS-MONGODB.md) |
| Rotas | `GET /api/sync/status\|library\|snapshots\|catalog\|tuya-ble-credentials`, `GET/PUT/DELETE /api/sync/sessions/:id`, `GET/PUT /api/sync/sessions/:id/measurement-assets/:assetId`, `PUT/DELETE /api/sync/snapshots/:id`, `PUT /api/sync/catalog` — sessão Tailscale verificada, Bearer ou `X-Asbuildo-Sync-Token` |
| Fotos | Push automático de medidas sem bytes (`keepPhotoMeta` — ids ficam, JPEG não). Anotar/excluir/croqui Imagine sobe ou apaga a mídia correspondente. Opção em **⚙ Ajustes → Sincronização** para forçar envio com foto (cap 8 MB / 16 MiB) |
| Auto | `syncOnlineNow`: ao gravar (1,5 s), ao abrir a Home, ao voltar online / ao app voltar ao primeiro plano. Sobe/baixa cômodos, snapshots da Central e perfis custom. **Excluir cômodo** no aparelho apaga também no Atlas (`DELETE`); lápide local impede o pull de ressuscitar. Anotar/excluir foto sobe ou apaga no Atlas (`includePhoto: true`). |
| Merge | `mergeImportedSession` / `mergeSessionBodies` (mesmo critério do import de arquivo) — só no botão Puxar e mesclar |
| LAN | Token sozinho abre estáticos + `/api/sync/*` em `0.0.0.0`. `/api/ai/*` só na LAN se `ASBUILDO_ALLOW_LAN=1` |

Ritual de campo: [GUIA-DE-CAMPO.md §2](./GUIA-DE-CAMPO.md) — uma vez na oficina (atalho **Asbuildo** no PC, WebAPK na URL Tailscale, token colado uma vez no tablet **e** no celular). Toda visita: kit + atalho + ícone. Com o PC no ar, o PWA **sincroniza sozinho** com o Atlas (sobe ao gravar, baixa o que falta na Home). Botões Enviar/Puxar continuam para forçar. `ASBUILDO_ALLOW_LAN=1` continua opcional (abre também `/api/ai/*` na LAN).

---

## 7b. Revisão: checklist “o que falta” (D-P3)

Na revisão, `buildMissingChecklist` lista pontos do escopo em ordem:

1. **Recoleta** (3 leituras divergiram)  
2. **Parcial** (alguma leitura/nota sem as-built)  
3. **Pendente** (nunca medido)

N/A conta como resolvido. Cada item **clicável** abre o guia na etapa (`openGuideAtStepId` + `currentStepId`).

Na completude de ofício, **Falta** (vermelho) é obrigatório; **Atenção** (amarelo) é `required: false` no catálogo do cômodo (diagonais de esquadro e terceira estação). Recomendações não entram em `fieldMissing` nem bloqueiam `complete`. Em parede e nicho (NT-ASB-LEV-001) a exigência sai do contexto da intervenção: profundidade de vão só com cavidade confirmada; grade 3×3 e diagonais continuam método; recomendável vazio aparece como **Recomendável**, não como Atenção. Item dispensado fica em “Itens dispensados e motivos”. Coluna até o encontro superior exige as alturas desse encontro sem alterar o topo do painel. Faixa de largura e de altura guardam a posição medida da estação. Ponto elétrico afetado é coleta obrigatória (posição, espelho e função) e deixa de bloquear a conclusão quando essa coleta está registrada. Leitura desatualizada não entra como OK; não se aplica num item crítico não entra como feito.

### 7c. Revisão: desenhos (planta, frontal, perfil)

Planta, vista frontal e perfil aparecem no **Medir** e no **Profissional**, no levantamento completo e no projeto focado. Grupo **Desenhos** (`#review-group-drawings`). Os hosts `#floor-plan-panel`, `#pro-elevations-panel` e `#review-profile-elevations` permanecem no fluxo em projeto focado (não `display: none`).

| Vista | Com mm | Empty |
|-------|--------|-------|
| Planta 2D | Retângulo só se 4 paredes e \|P1−P3\|+\|P2−P4\| ≤ max(10, `toleranceMm`); senão polilinha + `nudgePro`. "L" (6) se o residual cabe; polilinha das paredes medidas; percurso Pro (aberto ou fechado); envelope L×P do projeto ativo. Cadeia partida não assume junta na origem (M04 fechado): parede medida sem antecessor desenhado não parte do (0, 0) da parede 1 quando a cadeia ainda não saiu desse ponto | Nenhum comprimento de planta medido |
| Frontal | Comprimento × altura (L×H) | Falta comprimento ou altura |
| Perfil | Altura × profundidade Z (eixo perpendicular do cômodo, profundidade do alvo, rebaixo/peça no Pro) | Falta altura ou Z |

Não inventa mm nem hospedagem de vão do catálogo Medir numa parede. Projeto focado desenha o envelope do alvo, não o retângulo do cômodo inteiro. No celular (390×844) a folha de estilo usa `height: auto` no SVG da revisão para conservar a proporção do `viewBox`; o atributo `height` do SVG não leva o token `auto`. As quatro abas cabem e têm ≥44 px.

Testes: `test/review-drawings.test.js`, `test/review-groups.test.js`, `test/review-groups-browser.test.js`.

---

## 8. Unidades e export

| Item | Padrão |
|------|--------|
| Storage linear | **mm** |
| Exibição | mm / cm / m |
| Precisão | 1 / 5 / 10 mm |
| Locale | pt-BR ou en-US |
| Objetos | L × P × A (ou C × L × A), rótulos explícitos |
| Eixos | X / Y / Z nomeados |
| Alturas | a partir do **NPA** |
| Export CAD | preferência mm + face + labels |

### Formatos de export (revisão)

| Modo | Uso |
|------|-----|
| Relatório legível | Humano / WhatsApp / e-mail |
| **CSV de medidas** | Excel / planilha (`exportMeasuresCsv`: id, status, as_built_mm, safe_mm, face, …) |
| CAD/BIM texto | Lista técnica para desenhista |
| JSON CAD/BIM | Máquina (`measures`, `floor_level_pairs`, `wall_plumbs`, `survey_scope`, …) |
| Relatório ilustrado (PDF) | Cliente / fornecedor — capa, tabela, planta, fotos opcionais, assinatura informal (impressão do browser) |
| Lista de corte / ficha de instalação | Marceneiro — peças e material a partir das zonas de projeto |
| Arquivo de sessão | Continuar levantamento depois / outro PC (1 ambiente) |
| **Backup da biblioteca** | Todos os ambientes num `.json` — sobrevive a limpar os dados do site (Ajustes → Central de recuperação) |

Um ponto aceito com **spread acima da tolerância** carrega a ressalva em todos eles: `spread_accepted` no CSV e no JSON, `ATENÇÃO: spread … aceito` no relatório humano, `OK (spread aceito)` no PDF ilustrado e `15 mm (aceito)` na tabela da revisão.

**pt-BR na entrada:** milhar com ponto em grupos de 3 (`2.650` → 2650 mm; `1.234,56` → 1234.56). Decimal com 1–2 dígitos após ponto (`2.65`) permanece decimal (digitação mista).

Refs. citadas no app: SI/Inmetro; ABNT NBR 6492:2021; NBR 17068 / ISO 129; NBR 9050 (piso); práticas NBR 15961-2 (desaprumo); BIM as-built.

---

## 9. Arquitetura técnica

### 9.1 Camadas e regra de dependência

O código-fonte (`js/`) tem três camadas. A regra é simples e **verificada por grep, sem exceção hoje** (zero import na direção proibida):

```
        index.html  →  js/app.js   (composition root, ~96 linhas)
                             │
                             ├──▶ js/app/store.js               (estado)
                             ├──▶ js/app/adapters/*              (storage / rede / arquivo / BLE / Tauri)
                             ├──▶ js/app/controllers/*           (lógica de app testável, sem DOM)
                             ├──▶ js/app/shell/*                 (só aqui o DOM é tocado de verdade)
                             │        │
                             │        ▼
                             │    js/ui/*                        (views: recebem ctx, devolvem o que mudou)
                             │        │
                             ▼        ▼
                        js/domain/*                               (puro: 0 DOM, 0 storage, 0 fetch)
```

| Camada | Pode importar de | Não pode importar de | Papel |
|--------|-------------------|------------------------|-------|
| `js/domain/` | outros módulos de `js/domain/` | `js/app/`, `js/ui/` | Regras do produto (sessão, medidas, geometria, export…). Roda igual em Node ou browser — é por isso que `npm run coverage` cobra ≥85%/65%/80% só desta pasta. |
| `js/ui/` | `js/domain/` | `js/app/` | Funções de render "puras" — recebem um objeto `ctx` (elementos DOM + estado + callbacks) e devolvem o que mudou; não leem `localStorage`/`fetch` diretamente. |
| `js/app/` | `js/domain/` **e** `js/ui/` | — (é o topo) | *Composition root*: o único lugar que instancia adapters de I/O real, monta o `AppContext`, decide o que vai na tela e liga eventos do DOM. |

**Por que essa separação:** o domínio (a parte que decide "3 leituras viram um as-built", "esse perímetro fecha", "esse módulo liga com esse perfil") não precisa de browser nenhum para ser testado — por isso 104 arquivos de `js/domain/` rodam inteiros sob `node:test` sem jsdom, sem mock de DOM, em milissegundos. A contagem viva também sai em `npm run review` (`readdir` de `js/domain/`). Cada camada acima só entra quando o passo anterior exige DOM/rede/storage de verdade. Essa é também a razão histórica do achado de arquitetura "inversão domain→ui" (D-A1, já corrigido — `js/ui/i18n.js` morava fora do lugar e o domain importava dele): a regra da tabela acima é o que se está protegendo.

### 9.2 Camada `js/domain/` — módulos agrupados por assunto

Nenhum arquivo desta pasta importa de `js/app/` ou `js/ui/`. Todos são testáveis isoladamente (ver `test/`).

#### Sessão — ciclo de vida (7 arquivos)

Um "god module" de 52 exports (`session.js`) foi dividido em 2026-07-26 em 5 módulos coesos por responsabilidade. `session.js` virou o núcleo + uma fachada de reexport: **todo o resto do código continua importando de `./session.js` sem saber que a implementação está espalhada** (mesmo padrão que o arquivo já usava para reexportar `isSafeImageDataUrl`/`computeDesignDelta` de outros módulos).

| Módulo | Responsabilidade |
|--------|-------------------|
| `session.js` | Núcleo: `SESSION_SCHEMA_VERSION` (**10**), `migrateSessionSchema`, `createSession`, `hydrateSession`, `exportSummaryText`. Reexporta os 5 módulos abaixo — é o único ponto de import para quem consome |
| `sessionPhotos.js` | Fotos amplas (intake) + croquis Imagine; gate `hasWidePhoto` (data:image) |
| `sessionScope.js` | Perfil, módulos, quantidades da sessão (`setSurveyProfile`/`Module`/`Quantity`) |
| `sessionMeasures.js` | Ciclo de vida do ponto de medida: entrada vazia, 3 leituras (triple measure), N/A, face, anexos de foto, checklist "o que falta" — o maior dos 5, mas ainda uma responsabilidade só (`MeasureEntry`) |
| `sessionStages.js` | Gates de navegação Escopo→Medir→Revisão, `roomName`/`resolveRoomName`/`hasRoomIdentity`, settings, `currentStepId`, auditoria sob demanda (depende de `sessionPhotos.js` para `hasWidePhoto`) |
| `sessionSlopes.js` | Inclinações de teto: pontos coletados, registrar/remover |
| `surveyDocument.js` | Tipo de levantamento, estado da obra, datum, completude de ofício, interferências |

#### Sessão — biblioteca, persistência e histórico (7 arquivos)

| Módulo | Responsabilidade |
|--------|-------------------|
| `sessionLibrary.js` | Biblioteca multi-ambiente, cota, multi-aba, **lean mirror**, `mergeImportedSession`, **reindexOrphanSessionBodies** (DATA-06) |
| `sessionHistory.js` | Snapshots leves + Central de recuperação (DATA-04: listar/restaurar-as-new/apagar/`before_restore`) |
| `sessionRevisit.js` | Modo revisita: `diffSessionMeasures`/`summarizeRevisitDiff`/`formatRevisitRow` — as-built×as-built de duas visitas (snapshot × sessão ativa), não reaproveita `designCompare.js` (assinatura é para design×as-built de uma entrada só) |
| `sessionFile.js` | Envelope `.json` de sessão (incl. `sessionSchemaVersion`), storage legado |
| `sessionMerge.js` | Merge multi-aba de medidas (não CRDT) |
| `sessionSync.js` | D-S5: token em `localStorage` (migra `sessionStorage` legado) + `applyPulledSession` (novo vs merge) |
| `storageQuota.js` | Estimativa de cota + soft/hard (D-S1) |

#### Geometria e medição (11 arquivos)

| Módulo | Responsabilidade |
|--------|-------------------|
| `consensus.js` | 3 leituras → as-built/seguro, detecção de outlier, `finalizeTriple` |
| `perimeter.js` | Fechamento de perímetro / paredes opostas (D-G1) |
| `geometryHints.js` | Sugerir L (D-G2), caixa C×L (D-G3), preview i% piso (D-G5) |
| `slope.js` | Inclinação de teto/piso — `computeSlope`, razão 1:X, graus |
| `plumb.js` | Desaprumo de parede (desnível vertical) |
| `surveySketch.js` | Croqui SVG P1…N + ENTRADA + seta CCW (D-P2) — esquemático, não à escala |
| `floorPlanLayout.js` | Planta 2D **à escala**: retângulo (4 paredes com opostos dentro do limiar), "L" (6), polilinha + `nudgePro` se o trapézio não fecha, envelope L×P de projeto focado |
| `floorPlanView.js` | Renderiza `floorPlanLayout.js` como SVG (mesmo padrão de `surveySketch.js` — string pura, sem DOM) |
| `dimensions.js` | Roles de medida (`MEASURE_ROLES` = catálogo + avulsos), L×P×A, rodapé dimensional, `formatLabeledMeasure` (fica de propósito livre do catálogo i18n — recebe label/eixo já traduzidos de fora) |
| `intExt.js` | Face Int/Ext (Lint/Lext); IDs Pro (`pro_*`) usam a mesma regra; default via `elementCatalog.defaultFaceForMeasure` |
| `sampleStrategy.js` | Amostragem `repeat` vs `spatial` (3 pontos distintos vs 3 no mesmo ponto) |

#### Modo Profissional (4 arquivos)

| Módulo | Responsabilidade |
|--------|-------------------|
| `proSequence.js` | Percurso livre: paredes + aberturas + `walkProSequence`; `resolveFaceHeight` / `resolveFaceDrop` / `resolveFaceFreeHeight` (NT-IA-002) |
| `spatialLayout.js` | Setor espacial, trecho de parede, pano de forro, multi-face (`resolveHostFreeHeight` / `resolveMultiFaceFreeHeight`) |
| `proPlanView.js` | Planta SVG do percurso Pro |
| `proElevationView.js` | Elevação por parede (pé-direito, aberturas, desaprumo) |

#### Catálogo de campo — perfis, etapas, unidades (6 arquivos)

| Módulo | Responsabilidade |
|--------|-------------------|
| `elementCatalog.js` | **Fonte única** dos 28 tipos de elemento (F2, F3.b, F4 + interiores): `ELEMENT_TYPE_SPECS` + builders (`buildStepsForType`, `buildMeasureRoles`, `buildCountableKinds`, `buildImageMap`, maps de IA, `defaultFaceForMeasure`). Módulo-folha — não importa de `guide`/`profiles`/`dimensions`/`intExt`/`aiScope` (eles importam dele) |
| `profiles.js` | 13 perfis (os 11 de F2/F3 + `gypsum` / `window_treatments`), módulos (`fridge`/`stove` separados; `table`/`rug`), quantidades, `isStepActive`, `getRelatedProfileSuggestion`; `COUNTABLE_KINDS` derivado do catálogo + avulsos |
| `guide.js` | Catálogo de etapas do guia (builders multi-instância via `buildStepsForType`); também `proExtraCatalog`/`countProExtraPoints`/`profileIsInertInPro` (gating de perfil × Modo Profissional — é a camada de topo que combina `profiles.js` + `proSequence.js` sem criar ciclo) |
| `guideImages.js` | Mapa step → ilustração SVG (entradas dos 28 tipos via `buildImageMap`) |
| `units.js` | SI, conversão, parsing pt-BR (milhar com ponto) |
| `settings.js` | `ProjectSettings`: unidade, precisão, locale, ordem dimensional |

#### Mídia e privacidade (3 arquivos)

| Módulo | Responsabilidade |
|--------|-------------------|
| `photo.js` | Compressão de foto (canvas / pure fallback), strip de EXIF (JPEG/PNG/WebP) |
| `mediaPolicy.js` | Allowlist raster — MIME + magic bytes + teto de bytes por imagem; `isSafeImageDataUrl` (type-guard) |
| `privacy.js` | Consentimento xAI e limpeza seletiva de storage/caches |

#### Export, auditoria e planejamento (6 arquivos)

| Módulo | Responsabilidade |
|--------|-------------------|
| `export.js` | Relatório humano + **CSV** + CAD texto/JSON + `buildIllustratedReportHtml` (relatório PDF ilustrado, HTML autocontido para `window.print()`) (slopes só revalidados, nunca recalculados às cegas) |
| `audit.js` | Auto-reparo de sessão: IDs legados, faces, N/A, settings, slopes inválidos |
| `measureIds.js` | Aliases legados → IDs canônicos (ver §10) |
| `designCompare.js` | Delta projeto × as-built (D-P8); `designToleranceMm` (default 5 mm) |
| `planningZones.js` | Zonas de projeto = unidade de intervenção: âncora em face/vão/pano (`hostFaceIds` / `hostOpeningIds` / `hostPanelId`), `computeZoneFit`, exporto só se executável |
| `cutList.js` | Lista de corte + fichas de instalação a partir de zonas (F5); material sempre para cima |

#### Pipeline de IA de escopo (4 arquivos)

| Módulo | Responsabilidade |
|--------|-------------------|
| `aiConfig.js` | Modelos/schema pinados (D-AI1), allowlist de baseURL |
| `aiPrompts.js` | Prompts de Imagine (croqui B&W) e de análise multi-visão |
| `aiScope.js` | Merge evidence-based do JSON de análise em `modules`/`quantities` |
| `xaiClient.js` | Cliente HTTP puro (fetch injetável) consumido pelo backend Node de paridade (`scripts/dev-server.mjs`); excluído do precache PWA e dos pacotes de produção Tauri/Docker |

#### Internacionalização (2 arquivos)

| Módulo | Responsabilidade |
|--------|-------------------|
| `i18n.js` | Catálogo pt-BR/en-US completo (chrome, forms, mensagens, perfis, glossário, guia), `t()`, `localizeGuideStep`, `applyChromeI18n`. Movido de `js/ui/` para cá em 2026-07-26 — o catálogo já era puro (`applyChromeI18n` recebe o elemento raiz por parâmetro, nunca lê `document` global), então morar em `js/domain/` fechou a inversão de camada D-A1 sem qualquer mudança de import para quem consome (ver §12) |
| `i18n-guide-en.js` | Tradutor mecânico pt→en do catálogo do guia (dicionário de frases + regra de capitalização) |

#### Campo, trena e preferências (5 arquivos)

| Módulo | Responsabilidade |
|--------|-------------------|
| `tuyaBle.js` | Protocolo Tuya BLE (AES-CBC padding zero, MD5) — sem `navigator.bluetooth` |
| `laserReading.js` | DP 9 → mm; debounce de MEASURE idêntico |
| `measureField.js` | Estado do campo de leitura (r1/r2/r3, preview, instrumento) |
| `fieldPrefs.js` | Modo experiente, wake lock, lembrete de backup |
| `voiceInput.js` | Texto reconhecido → leitura em mm (`speechToReading`) |

### 9.3 Camada `js/app/` — composition root

Único lugar que instancia I/O real (storage, fetch, DOM). Estrutura interna, do mais abstrato ao mais concreto:

```
js/app.js                     — ~96 linhas: cria o AppContext, cria o DomShell, chama wire() e bootstrap().
js/app/createAppContext.js    — monta store + adapters + controllers num objeto único (AppContext)
js/app/store.js               — estado mínimo: { session, library, stepIndex, flags de IA/UI }; get/set/subscribe
js/app/sessionHelpers.js      — glue puro (sem DOM) entre domain e os controllers: ensureScope, ensureSettings…
js/app/adapters/              — fronteira de I/O real (10 arquivos: storage, IndexedDB mídia, rede, arquivo, perfis, trena BLE, ponte nativa Tauri, APK OTA…)
js/app/controllers/           — lógica de aplicação testável SEM DOM (12 arquivos: intake, library, privacyAi, guideMeasures, proSequence, measurementPhotos, laser…)
js/app/shell/                 — única camada que toca o DOM de verdade (13 arquivos)
  ├── domShell.js                orquestrador fino: monta um objeto `api` incrementalmente e liga listeners em wire()
  ├── router.js                  Hash Router bidirecional (`#/projects`, `#/settings`, `#/room/:id/...`)
  ├── scopeControls.js           controles de escopo (perfil/módulos/quantidades/croqui)
  ├── surveyProjectUi.js         gestão e seleção de projetos de coleta por cômodo
  ├── photoGalleries.js          galerias (wide/clarified/anexos) + overlay vetorial + persistAndSyncPhotos
  ├── measurementPhotoUi.js      fotos cotadas de etapa + editor vetorial + jobs Imagine
  ├── libraryUi.js               hierarquia Obras › Cômodos › Projetos, recuperação, revisita, import/export, Sync
  ├── reviewUi.js                revisão: conferência, desenhos, tabela nominal/Δ, export ZIP/PDF/CSV/DXF
  ├── guideHandlers.js           guia: render de etapa + handlers de gravação/navegação
  ├── aiHandlers.js              pipeline IA: consentimento, disparo, aplicar sugestão
  ├── banners.js                 banners e mensagens de storage
  ├── pwa.js                     registro de service worker / trava atômica de atualização multi-aba
  └── toast.js                   toasts curtos (perfil inerte no Pro, etc.)
```

**O padrão `ShellApi`:** os 6 módulos de `shell/*Ui|Handlers.js` recebem e mutam o **mesmo objeto `api`** — cada um lê métodos que os módulos anteriores já anexaram e devolve os seus próprios. É um DI leve por bag mutável, tipado de verdade desde 2026-07-26 por um `@typedef {object} ShellApi` (~65 propriedades) em `domShell.js`, referenciado por `@param {import('./domShell.js').ShellApi} api` nos 6 módulos — `npm run typecheck` cobre os 7 arquivos. O acoplamento em si (objeto mutável em vez de import estático entre os 6 módulos) é uma dívida estrutural conhecida e deliberadamente não resolvida (acordo baixo, sem bug ativo — ver §12).

### 9.4 Camada `js/ui/` — views puras (37 arquivos)

Recebem um `ctx` (elementos DOM já resolvidos + estado + callbacks vindos de `js/app/shell/`) e devolvem o que mudou (ex.: `{ session }`). Não leem `localStorage`/`fetch` diretamente — só `js/app/` faz isso.

| Módulo | Responsabilidade |
|--------|-------------------|
| `appModal.js` | Diálogo acessível unificado (`<dialog class="app-modal">`) com `confirmDialog`/`promptDialog`/`alertDialog`/`formDialog` estruturado e integrado ao botão Voltar (`popstate`) |
| `icons.js` | Biblioteca offline de ícones vetoriais SVG inline (`BREEZE_ICONS` e `projectGoalIconHtml`) do Design System Asbuildo — Breeze |
| `hierarchyView.js` | Cards, menus contextuais, breadcrumbs, estados vazios e especificações de modais da navegação progressiva `Obra › Cômodo › Projeto de coleta` |
| `surveyProjectView.js` | Resumo contextual compacto (`#scope-context-summary`) e editor técnico de projeto de coleta em `1 · Escopo` |
| `intakeView.js` | Render do estágio intake (D-P6) |
| `guideView.js` | Render do estágio guia de medidas (D-P6) |
| `reviewView.js` | Render do estágio revisão/export (D-P6) |
| `recoveryView.js` | Central de recuperação — listagem de snapshots e ações (DATA-04) |
| `reviewPanels.js` | Painéis auxiliares da revisão: cota de storage + perímetro + diagnóstico técnico |
| `reviewCollapsible.js` | Componente e helpers reutilizáveis (`<details>`/`<summary>`) das seções recolhíveis da aba `3 · Revisar`, preservação de estado por sessão/projeto e isolamento de painéis `i` |
| `glossary.js` | Glossário fixo NPA/Int/Ext (D-C2), reutilizado em guia e revisão |
| `infoTips.js` | Ajuda clicável "i" (painéis, sem `title=` nativo) |
| `lightboxController.js` | Lightbox acessível (A11Y): foco, trap, Escape, setas; **Anotar** e **Excluir** (`onAnnotate` / `onRemove`); `#photo-annotator` fora do `inert` |
| `lightboxView.js` | DOM do lightbox (Anotar / Excluir / nav); `[hidden]` vence `button { display }` no Android |
| `photoThumbs.js` | Miniaturas de foto seguras — nunca concatena `dataUrl` em string HTML, só via `img.src =` |
| `signaturePad.js` | Captura de assinatura informal via `<canvas>`/pointer events (`createSignaturePad`) — efêmera, nunca persiste na sessão |
| `photoOverlayEditor.js` / `photoOverlay.js` | Editor atual de fotos amplas/croquis: vetores, calibração, comparação, ajustes, gestão e reset persistente sem alterar o original |
| `measurementPhotoEditor.js` / `photoDimensions.js` | Fotos de etapa no IndexedDB e cotas vinculadas às medidas; posicionamento independente por fundo |
| `photoAnnotator.js` | Utilitário legado de anotação raster mantido apenas para suíte histórica de testes; fora do precache PWA e dos pacotes Tauri/Docker (as galerias usam `photoOverlayEditor.js`) |
| `freeGuideView.js` | Lista do Modo Livre (`renderFreeGuideList`): todas as medidas ativas por seção + card fixo de Segurança/Preparação + rodapé "+ Adicionar elemento" (F1.b) |

### 9.5 Estágios e fluxo de eventos

- Estágios da sessão: `intake` \| `guided_measure` \| `review`.
- Um evento de UI (clique, input) chega em `js/app/shell/*`, chama um controller ou uma função de domínio, grava o novo estado no `store`, e re-renderiza a view de `js/ui/` correspondente ao estágio atual.
- Persistência a cada alteração relevante (`currentStepId` no guia sobrevive a F5).
- Listener `storage` do browser + **banner multi-aba** reconciliam edição concorrente entre abas (ver §7 "Multi-aba").
- XSS: toda string de usuário passa por `escapeHtml` antes de virar HTML (inclusive `formatTripleStats`).

### 9.6 Qualidade e ferramentas próprias de auditoria

| Comando | Função |
|---------|--------|
| `npm test` | Suite `node:test` — domínio + integração + E2E Playwright (concorrência 4). Contagem viva de `*.test.js`: o próprio comando. |
| `npm run coverage` | Gate c8 em `js/domain` (agregado lines≥85% branches≥65% functions≥80%, **e** floor por arquivo 50/35/40). Orçamento 30 min; falha de teste, timeout e resumo ausente não viram `NaN`. Snapshot 19/09/2026: lines 93,36% / branches 79,42% / functions 97,42% |
| `npm run lint` | ESLint em `js/`, `scripts/` e `test/` (`max-warnings 0`) |
| `npm run typecheck` | `tsc --noEmit` sobre todos os 111 arquivos com `// @ts-check` (`js/` + `sw.js`) em modo estrito (`jsconfig.check.json`) |
| `npm run audit` | `scripts/mega-audit.mjs` — auditoria de consistência (catálogo, faces, IDs) |
| `npm run review` | `scripts/final-review.mjs` — revisão estrutural (wiring, HTML, contagem de módulos) |
| `npm run probe` | `scripts/exhaustive-probe.mjs` — integridade pós-mudança (domain + wiring + PWA) |
| `npm run pwa:check` | Confere se `sw-precache.js` está sincronizado com o grafo ESM real (`scripts/build-pwa.mjs --check` e `asbuildo-server --build-pwa --check`) |

Essas ferramentas foram escritas pelo mesmo autor do produto e **auto-verificam o próprio código-fonte** (ex.: `mega-audit`/`final-review`/`exhaustive-probe` fazem `readdirSync('js/domain')` e comparam contra expectativas, então a contagem de módulos deste documento e a delas nunca diverge por muito tempo sem um teste quebrar). Relatórios pontuais de auditorias intermediárias já incorporadas ao código foram removidos da árvore ativa (preservados no histórico Git); a matriz normativa viva está em [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md).

### 9.7 Servidor local, CI, OTA e PWA

| Item | Detalhe |
|------|---------|
| `npm start` | Compila e inicia `asbuildo-server` em Rust em `:5173`; `GET /api/health` assinado (OPS-01 + prontidão do store); Tailscale Serve; D-S5 `/api/sync/*` (MongoDB `asbuildo` com fail-fast se `MONGO_URI`, senão `.asbuildo-data/`); distribuição OTA verificada por SHA-256 (`/api/apk/info`, `/api/v1/apk/info`, `/apk`, `/api/exe/info`, `/exe`) |
| Flags CLI do `asbuildo-server` | `--health-check [port] [host]`, `--ensure-mongo`, `--audit-mongo [--output <json>]`, `--build-pwa [--check]`, `--print-build-stamp` |
| `npm run mongo:ensure` | Cria db `asbuildo` + coleções/índices/validadores DDL v7 no Atlas (paridade 1:1 com `--ensure-mongo`) |
| **CI** | `.github/workflows/ci.yml` — workspace Rust (`asbuildo-core` + `asbuildo-server`), workspace Tauri (`src-tauri`), smoke Node **20.19**, suíte completa Node **22** (8 shards Playwright) e `release-gate` Docker/VPS |
| **PWA** | `manifest.webmanifest` + `sw.js` + `sw-precache.js` gerado (`scripts/build-pwa.mjs` / `asbuildo-server --build-pwa`, grafo ESM real + assets de campo, cache por hash, atualização confirmada pelo usuário; `/api/*`, `/apk` e `/exe` sempre bypassam o cache) |

### 9.8 Como iniciar

```bash
cd asbuildo
npm start
# http://localhost:5173
```

Windows: `start-asbuildo.bat` (abre o executável nativo `asbuildo-windows-x64.exe` quando disponível, ou conecta o túnel SSH `scripts/proxy_to_vps.py` / inicia `asbuildo-server` local com `--local`).  
**Não** use `file://` para desenvolvimento — módulos ES podem ser bloqueados.

Sync (D-S5): automático via Tailscale Serve (`Tailscale-User-Login`) ou com `ASBUILDO_SYNC_TOKEN` no `.env` (≥ 16) informado uma vez em **⚙ Ajustes → Sincronização**. Persistência: `MONGO_URI` + `npm run mongo:ensure` (db `asbuildo`) ou pasta `.asbuildo-data/`. Ritual: [GUIA-DE-CAMPO.md §2](./GUIA-DE-CAMPO.md). Detalhe: [D-S5-SYNC-LAN.md](./D-S5-SYNC-LAN.md) · [MODELO-DADOS-MONGODB.md](./MODELO-DADOS-MONGODB.md).

---

## 10. IDs canônicos e migração

Exemplos de aliases (storage antigo → atual):

| Antigo | Atual |
|--------|--------|
| `width_near_fridge` / `width_zone_1` | `width_1` |
| `wall_A_length` | `wall_1_length` |
| `door_width` | `door_1_width` |
| `fridge_width` | `fridge_1_width` |
| `ceiling_wall_mid_A` | `ceiling_wall_mid_1` |

`hydrateSession` + `migrateMeasureIds` aplicam na abertura.  
Padrão multi-instância: `elemento_N_dimensão` (ex.: `window_2_width`).

---

## 11. Testes e qualidade

### Suite (`test/`)

- Domínio: consensus, units, slope, plumb, profiles, quantities  
- Integração: session + library + session file + foto (Anotar/Excluir em qualquer modo) + **sync Atlas (D-S5)** (`keepPhotoMeta`, prune `media`)  
- Dívida: multi-aba, cota, pé-direito escalado, XSS, E2E smoke  
- Auditoria: `mega-audit.test.js` spawna o script real  

### Comandos

```bash
npm test
npm run audit
node scripts/final-review.mjs
```

### E2E

E2E **obrigatório** no CI (Node 22 + Playwright):

| Arquivo | Fluxo |
|---------|--------|
| `security-privacy-e2e.test.js` | Consentimento IA, diff sem autoaplicar, limpeza de privacidade |
| `recovery-e2e.test.js` | Snapshot após Novo ambiente + restaurar como novo |
| `a11y-lightbox-e2e.test.js` | Lightbox: foco, setas, Escape (só teclado); Anotar/Excluir no DOM |
| `a11y-guide-progress.test.js` | Progressbar acessível + info-tips |
| `a11y-mobile-field.test.js` | **Campo/móvel (390×844 com toque):** intake→guia→revisão sem overflow horizontal; leituras com label + `inputmode="decimal"` + ≥44 px; barra fixa ≥44 px; `role="progressbar"` com valores; Escape fecha info-tip; tabela da revisão rola no próprio container |
| `i18n-screens.test.js` | Intake/guia/revisão em pt-BR e en-US |
| `intake-first-run.test.js` | Primeiro uso: módulos recolhidos + altura do intake, Medir por padrão, 1 banner de topo por vez |
| `guide-flow-fluidity.test.js` | Não perder dado ao navegar; aceite de spread sobrevive à navegação |
| `pro-guide-flow.test.js` | Modo Profissional ponta a ponta (percurso, planta, elevações) |

Smoke **estrutural** (sem browser): `test/debt-clearance.test.js` — shell HTML, wiring ARCH-01, XSS guards; `test/a11y-landmarks.test.js` — landmarks, rótulos, info-tips nomeados, regiões anunciadas, diálogos com saída. Atlas: `test/mongo-documents.test.js` / `test/mongo-store.test.js` (`keepPhotoMeta`, prune); `test/wide-photos.test.js` (Anotar/Excluir em guia/pro).

Controle de gates: `test/coverage-gate.test.js`, `test/lint-gate.test.js`, `test/health-endpoint.test.js`.

**Ordem do gate:** o CI roda `pwa:check` **antes** de `npm test` (o manifesto commitado tem que bater com o grafo). Local, o mesmo — assim um `sw-precache.js` velho falha igual. Se entrou arquivo novo em `js/`, rode `pwa:build` e **commite** o manifesto regenerado.

```bash
npm run pwa:check && npm test && npm run lint && npm run typecheck && npm run audit && npm run coverage && npm run format:check
```

---

## 12. Contratos fechados e escopo deliberado

A matriz normativa consolidada está em **[CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md)**.

### Entregas estruturais consolidadas

**M02, M03 e M04 fechados**: corpo, projeção, largura externa e espessura de arremate publicam o máximo observado ao lado do mínimo legado; cadeia de paredes partida não assume junta na origem. **K01–K04 fechados**: largura fora do vão ou no teto só com os dois recolhimentos finitos; ocupação mostra o máximo ao lado do mínimo legado; `insufficient_data` da diagonal pede confirmação; frase do residual e nove coleções Mongo DDL 7. **Bloco dimensional complementar consolidado**: plano da grade ao lado do pico a pico cru (`fitReferencePlane`), grau A–D só com modelo nomeado, área de giro de 90° da folha e mínimo/máximo dos cantos medidos do rebaixo.

| Item | Situação |
|------|----------|
| **D-S5** — Backend / sync multi-dispositivo | **Consolidado** — [D-S5-SYNC-LAN.md](./D-S5-SYNC-LAN.md). `asbuildo-server` Rust + Atlas `asbuildo` DDL 7 ACID + Tailscale Serve / **⚙ Ajustes → Sincronização** |
| **Aplicativos Nativos Tauri v2** | **Consolidado** — Windows `.exe` (WinRT BLE nativo) e Android `.apk` (`BluetoothGatt` BLE nativo, Full Screen imersivo, OTA SHA-256) |
| **Split arquitetural `session.js` / `domShell.js` / `js/ui/`** | **Consolidado** — `104 módulos` em `js/domain/`, `36 arquivos` em `js/ui/`, `181 arquivos` `@ts-check` (100% do grafo ESM, 0 ciclos) |
| **Validação leitor de tela / móvel (gates)** | **Consolidado** — checklist humano complementar: [VALIDACAO-CAMPO-A11Y.md](./VALIDACAO-CAMPO-A11Y.md) |

### Explicitamente fora de escopo (não planejar como bug)

- **Cotas as-built (mm) geradas só por visão/IA** (sem 3 leituras reais)  
- Bluetooth Web em navegadores sem Web Bluetooth / sem HTTPS (nos apps nativos Tauri v2 Windows `.exe` e Android `.apk` o BLE opera nativamente sem navegador; no PWA opera em Chrome/Edge via `localhost` ou `https://….ts.net`; ver [tools/tuya-recon/README.md](../tools/tuya-recon/README.md))
- PDF/planta em escala certificada ou CAD/IFC editável  
- Certificação ABNT formal do software  
- Multi-usuário realtime (CRDT) / contas em nuvem / Tailscale Funnel  

> **IA de escopo** (Imagine + sugestão de módulos) e **síntese executiva assistida** (`/api/ai/diagnostics`) **estão no produto** (opcionais).  
> Não confundir com “medir sem trena”.

---

## 13. Critérios de sucesso (norte do produto)

1. Completar cozinha típica em campo em tempo razoável (com perfil certo).  
2. Reabrir qualquer cômodo da semana (biblioteca + arquivo de sessão + sync LAN no PC de campo).  
3. Zero ambiguidade Porta/Janela N (convenção + quantidades).  
4. Relatório e JSON compreensíveis por marceneiro e projetista.  
5. Suite verde: `npm test` + `npm run audit`.

---

## 14. Mapa de arquivos úteis

Árvore completa (arquivos gerados marcados **[gerado]** — não editar à mão). Para o detalhe dos 104 módulos de `js/domain/`, ver §9.2 — aqui só a forma da árvore.

```
asbuildo/
├── Cargo.toml / Cargo.lock        # Workspace Rust v2.3.0 (asbuildo-core + asbuildo-server)
├── crates/asbuildo-core/          # Domínio puro Rust (sessão, geometria, tuya_ble, local_store, ota, mídia, IA)
├── asbuildo-server/               # Servidor HTTP Axum/Tokio estático (Sync Disco/Mongo ACID, OTA SHA-256, xAI, PWA)
├── src-tauri/                     # App nativo Tauri v2 (.exe Windows WinRT BLE + .apk Android GATT/OTA/FullScreen)
├── Dockerfile / docker-compose.yml# Container alpine:3.21 estático musl (network_mode: host, 127.0.0.1:5173)
├── index.html                     # HTML único da SPA / Shell nativo (Home/Escopo/Medir/Revisão/Ajustes)
├── css/styles.css                 # Folha de estilo responsiva (Dark + Modo Sol WCAG AA/AAA)
├── manifest.webmanifest           # PWA: nome, ícones, display
├── sw.js                          # Service worker (trava atômica multi-aba e cache versionado)
├── sw-precache.js                 # [gerado] npm run pwa:build — lista de assets verificados por SHA-256
│
├── js/
│   ├── app.js                     # Composition root (~96 linhas) — cria AppContext + DomShell, chama wire()
│   ├── app/                       # Camada app — único lugar que toca storage/fetch/DOM real (§9.3)
│   │   ├── createAppContext.js · store.js · sessionHelpers.js
│   │   ├── adapters/              #   fronteira de I/O (11 arquivos)
│   │   ├── controllers/           #   lógica de app testável sem DOM (12 arquivos)
│   │   └── shell/                 #   DOM e roteamento (13 arquivos)
│   ├── ui/                        # Camada ui — views puras, sem storage/fetch (§9.4, 36 arquivos)
│   └── domain/                    # Camada domain — puro, 0 DOM/storage/fetch, 104 módulos (§9.2)
│
├── assets/
│   ├── guide/*.svg                # 48 ilustrações vetoriais do guia de campo
│   └── icon-192.png, icon-512.png # ícones PWA
│
├── scripts/                       # Automação de build, empacotamento OTA/VPS, paridade Mongo/HTTP e gates
│   ├── build-android.ps1 · build-windows.ps1 · stage-tauri-dist.mjs · build-vps-package.py
│   ├── proxy_to_vps.py · gen-guia-campo-pdf.py · build-pwa.mjs · check-fast.mjs · run-tests.mjs
│   ├── dev-server.mjs · sync-store.mjs · mongo-documents.mjs · mongo-store.mjs · ensure-mongo.mjs · audit-mongo.mjs
│   └── coverage-gate.mjs · mega-audit.mjs · final-review.mjs · exhaustive-probe.mjs · pack-audit-bundle.mjs
│
├── test/                          # node:test + Playwright E2E + unittest Python (§11)
│
├── docs/
│   ├── README.md                  #   índice canônico da documentação viva e notas técnicas
│   ├── GUIA-DE-CAMPO.md / .pdf    #   guia de obra (Markdown + PDF gerado)
│   ├── DOCUMENTACAO.md            #   este arquivo — manual completo
│   ├── CONTRATOS-OPERACIONAIS.md  #   matriz normativa consolidada
│   ├── HIERARQUIA-PROJETOS.md     #   contrato Obra › Cômodo › Projeto
│   ├── D-S5-SYNC-LAN.md           #   especificação do Sync multi-dispositivo
│   ├── MODELO-DADOS-MONGODB.md    #   database `asbuildo` DDL 7 no MongoDB Atlas
│   └── NT-ASB-VALIDACAO-001.md · NOTA-TECNICA-*.md · ENSAIO-D9-XAI-2026-09-13.md
│
├── AGENTS.md                      # Diretrizes de validação, contenção zero de CPU, build e release
├── nota_tecnica_deploy_vps.md     # Arquitetura e runbook de produção na VPS Linux
├── jsconfig.json / jsconfig.check.json # Checagem estrita TypeScript (`111` arquivos `@ts-check`)
├── eslint.config.js / .prettierrc.json
├── .env.example                   # Modelo sem segredo para criar `asbuildo/.env`
├── .github/workflows/ci.yml       # Pipeline CI/CD (Rust, Tauri, Node 20.19/22, 8 shards E2E e Docker release-gate)
├── package.json / package-lock.json
├── start-asbuildo.bat             # Launcher Windows (app nativo / túnel VPS / servidor local)
├── asbuildo.ico                   # Favicon e ícone Windows
└── README.md                      # Ponto de entrada rápido do repositório
```

---

## 15. Histórico de evolução (resumo)

1. Guia as-built + 3 leituras + SI/ABNT  
2. Perfis/módulos (genérico ≠ cozinha fixa)  
3. Quantidades multi-instância + convenção anti-horária  
4. Int/Ext, desnível piso/parede, acabamentos separados  
5. localStorage + arquivo de sessão  
6. Biblioteca multi-ambiente + compressão de foto  
7. Multi-aba, cota com strip de foto, pé-direito escalado, XSS/E2E  
8. Ajuda leiga via painéis **“i”** (info-tip; sem title nativo)  
9. Módulo **Cortinas / persianas / rolo** (living default; porta ≠ cortina)  
10. Anexos de foto por etapa do guia  
11. Pipeline **IA de escopo** (Imagine → análise → sugestão + aplicação confirmada)  
12. Credenciais **asbuildo/.env** independente + dev-server  
13. Split **geladeira/fogão**; rodapé dimensional; merge multi-aba writer-safe  
14. Onda maturidade: cota proativa (D-S1), perímetro (D-G1), snapshots (D-S3), import merge (D-S4), pins IA (D-AI1), extract UI parcial (D-P6), lint/jsconfig  
15. Wave 2: D-P6 views completas; D-G2/G3/G5; D-E4 coverage; D-C1 SVGs + D-C2 glossário  
16. **Auditoria final wave 2:** gates verdes; fixes M1–M3. Relatório: **AUDITORIA-FINAL-WAVE2.md**  
17. **Auditoria exaustiva 2026-07-22:** 380 testes; MEGA AUDIT + final-review + c8 + probe 51/51; critical/high 0. Relatório: **AUDITORIA-EXAUSTIVA-2026-07-22.md**  
18. **Polish residual:** galerias com DOM seguro (`photoThumbs`); i18n chrome `en-US` (catálogo + `data-i18n`); E2E cliques Playwright; `npm run lint` / `typecheck` no CI; status IA via mensagem pura
19. **Hardening IA/privacidade:** mídia raster validada por assinatura, endpoint xAI fechado, consentimento/revogação/limpeza, export sem mídia por padrão, diff sem auto-apply e headers HTTP defensivos
20. **Fechamento auditoria 23/07/2026 (28 achados):** schema/reindex/recuperação; slopes revalidados; A11Y lightbox+progress; i18n completo; ARCH composition root; gates c8/lint/E2E honestos; `/api/health` + CI Node 20.19/22 — ver canvas `auditoria-exaustiva-asbuildo` e plano `fechar_achados_restantes`
21. **Auditoria exaustiva 2026-07-25 + fechamento 2026-07-26 (43 achados: 5 alto, 14 médio, 23 baixo — todos corrigidos):** bug de parsing pt-BR 1000x e falso-positivo de perímetro em L (os dois de maior impacto real); `start:static` exposto na LAN; race condition e timeout do pipeline IA; i18n do intake/rótulos completo; **arquitetura:** `session.js` (52 exports/"god module") dividido em 6 módulos coesos (§9.2), inversão domain→ui fechada de verdade (`i18n.js` movido para `js/domain/`, D-A1), split de `domShell.js` ganhou tipagem real (`ShellApi`, §9.3), `strictNullChecks` ligado no typecheck. Ver **AUDITORIA-EXAUSTIVA-2026-07-25.md** (histórico git) e [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md)
22. **Modo Livre (Guiado/Lista livre) + auditoria de fluidez 2026-07-31:** segundo modo de navegação do guia — menu de etapas (`js/ui/freeGuideView.js`) com card fixo de Segurança/Preparação, alternável sem perda de dados com o Guiado clássico via botão segmentado (§2, "Modo de captura"); sessão nova abre em Lista livre. Auditoria de fluidez (4 agentes) recomendou e eu apliquei **13 ajustes rápidos**: scroll-to-topo ao navegar, esconder nav de etapa redundante na Lista livre, esconder "Ir à revisão" só na última etapa real (não num índice fiel desatualizado), reordenar intake (fotos/IA/descrição antes da biblioteca), renomear export "Exportação avançada (CAD/BIM/CSV)", entre outros. Revisão adversarial direta (sem workflow, que bateu limite de sessão) encontrou e corrigiu mais **4 bugs reais**: medida extra sem nome perdia a leitura em silêncio ao avançar (agora bloqueia e avisa); `guideListSubview` ficava "presa" no formulário da etapa ao trocar de sessão sem passar por "Voltar à lista"; a mesma lacuna de auto-save (leitura digitada mas não confirmada) existia em Anterior/Ir à revisão/Voltar ao início além de Próxima etapa; e o mais sério — **sugestão de IA vazava entre ambientes** (`lastAiAnalysis`/`lastAiSuggestedScope` e o botão "Aplicar sugestão" não eram resetados ao trocar de sessão, permitindo aplicar a sugestão de um ambiente em outro). Todos os resets de estado entre sessões agora passam por `renderIntake()` (`js/app/shell/domShell.js`), o ponto único já usado para o vazamento do anotador de fotos. Cobertura nova: `test/guide-flow-fluidity.test.js` (3 testes E2E) e `test/ai-session-switch-leak.test.js` (1 teste E2E, mocka `/api/ai/pipeline` via `page.route`).
23. **F1 + F2 do plano de planejamento (2026-08-01):** (F1) seletor de modo de captura no intake + "+ Adicionar elemento" sob demanda na Lista livre. (F2) catálogo dirigido por dados — `js/domain/elementCatalog.js` extrai os tipos de elemento; snapshot byte-a-byte. Ver **PLANO-EVOLUCAO-PLANEJAMENTO.md**.
24. **Plano de planejamento completo F1–F6 (2026-08-01) — aprovado para uso:** F3 tipos novos + tetos + perfis customizáveis; F4 zonas de projeto (schema v3); F5 lista de corte + fichas; F6 projetos multi-ambiente na biblioteca. Domain 43 módulos; 754 testes; audit/coverage/review/probe/pwa verdes. UI em pt-BR.
25. **Modo Profissional (2026-08-04):** 3º modo de captura — percurso livre/sequencial/vetorial, sem quantidade fixa de paredes, com ângulo/sentido de giro real coletado por parede. Substitui o solver de retângulo/L (`floorPlanLayout.js`, só funcionava com exatamente 4 ou 6 paredes) por um motor que anda o polígono com os dados reais coletados (`js/domain/proSequence.js`'s `walkProSequence`), sem teto de paredes. Entrega também a **primeira elevação por parede** do app (`js/domain/proElevationView.js`) — pé-direito, rebaixo de teto, aberturas posicionadas, desaprumo — algo que nenhum dos outros 2 modos tem, porque nunca coletaram pé-direito por parede nem posição de abertura. Independente dos outros 2 modos por decisão de produto (sem troca em runtime — ver §2). Schema v4 (`proSequence`/`proSequenceClosed`); 5 arquivos novos de domínio/UI/controller; 106 testes novos (unit + Playwright E2E), incluindo um fluxo ponta-a-ponta com 6 paredes em ângulo livre + 2 tipos de abertura + revisão mostrando as 2 plantas. Ver **PLANO-MODO-PROFISSIONAL.md** para o desenho completo.
26. **Perfis, modos e catálogo de elementos (2026-08-06):** origem — o dono do produto, olhando o intake em Modo Profissional, perguntou "devo ou não selecionar algo aqui?"; o perfil default (`essential`) rendia 0 pontos fora da sequência livre nesse modo, sem sinal nenhum na UI. **F1 (gating):** `profileIsInertInPro`/`countProExtraPoints`/`proExtraCatalog` (`guide.js` — não em `proSequence.js`, que é módulo-folha e não pode importar `profiles.js`/`guide.js` sem criar ciclo); `<option>` desabilitada + troca automática para `generic` com toast desfazível ao entrar em Profissional com perfil inerte; controles mortos do intake (`wall_plumb` tinha checkbox/seletor que não fazia nada nesse modo) removidos via `PRO_MANAGED_MODULE_IDS`, com `ceiling_drop` tratado à parte (só o seletor "Rebaixos" some, "Sancas" continua). **F2 (perfis existentes):** `beam` deixou de ser módulo órfão (em nenhum perfil); `bathroom` ganhou `cabinet_run` (o gabinete é o item principal do cômodo); `generic`/`living` ganharam pilar/sanca/viga. **F3 (perfis novos, 5 → 11):** `kitchen` (isolada) desmembrado de `kitchen_service` (relabeled "integrada", id mantido — sem sessões salvas a migrar), `laundry`, `closet_office`, `balcony`, `garage_storage`, `commercial`; sugestão de perfil relacionado (`getRelatedProfileSuggestion` — "smart nudge" não-destrutivo, só sugere) liga cozinha isolada ⟷ integrada ⟷ área de serviço isolada. **F4 (catálogo, 20 → 26 tipos):** `appliance_column` (torre quente), `washer`, `hood`, `railing`, `stair`, `shower_box` — mesmo padrão dirigido por dados de `elementCatalog.js`, todos herdam automaticamente contagem/IA/imagem/Int-Ext via os builders existentes (só 2 arquivos precisaram de regra nova por tipo: `intExt.js` para a lista de ids com face, `i18n-guide-en.js`/`i18n.js` para o dicionário mecânico pt→en, que exige toda label de módulo genuinamente diferente do pt-BR). Snapshot `test/fixtures/guide-catalog.snapshot.json` regenerado e diffado byte-a-byte contra os 20 tipos antigos (zero mudança, só adição). 47 testes novos. Ver **PLANO-PERFIS-MODOS-ELEMENTOS.md**.
27. **Trena BLE + Tailscale (30–31/08/2026):** botão **📡 Trena** no PWA (Chrome PC + WebAPK no `https://….ts.net`). Protocolo Tuya no domain; `GET /api/tuya-ble/credentials` só com socket **e** Host de loopback. Ver [tools/tuya-recon/README.md](../tools/tuya-recon/README.md).
28. **D-S5 sync LAN (31/08/2026):** tablet/PC na mesma rede fazem push/pull de cômodos (`ASBUILDO_SYNC_TOKEN`, `.asbuildo-data/`, Home → Sync na LAN). Merge via `mergeImportedSession`. Token-only não abre o proxy IA. Commit `0b2eb3c`. Spec: [D-S5-SYNC-LAN.md](./D-S5-SYNC-LAN.md).
29. **Ritual de campo (02/09/2026):** token de sync em `localStorage` (migra `sessionStorage` legado); Home pré-preenche e confere status em silêncio. GUIA-DE-CAMPO §2 passou a ser um único ritual (atalho Asbuildo no PC + WebAPK na URL Tailscale + token colado uma vez no tablet/celular). Vale igual na versão mobile.
30. **MongoDB `asbuildo` (02/09/2026):** persistência D-S5 no Atlas (mesmo cluster do Cruzeiro, database próprio). Coleções `projects` / `sessions` / `media` / `snapshots`; fotos fora do body. Spec: [MODELO-DADOS-MONGODB.md](./MODELO-DADOS-MONGODB.md).
31. **Sync online automático + atalho visível (02/09/2026):** `syncOnlineNow` sobe ao gravar e baixa cômodos ausentes na Home / ao voltar online. UI **Sync (Atlas)**. `start-asbuildo.bat` deixa a janela aberta com os logs (não mais tela preta minimizada).
32. **Anotar / Excluir em qualquer modo + Atlas (02/09/2026):** o lightbox (originais, croquis Imagine, anexos de etapa) liga **Anotar** e **Excluir** no Escopo, Guiado, Lista livre e Profissional — o modo não muda as fotos. A marcação vira foto nova; exclusão prune `media`. Sync de medidas usa `keepPhotoMeta`; o store lê o envelope cru (`rawSessionFromSyncBody`) para o hydrate não apagar JPEG restante. `persistAndSyncPhotos` sobe bytes na hora.
33. **Coleta Pro intuitiva (03/09/2026):** depois de cada parede o coach pergunta abertura **nesta parede** e se o próximo trecho vira **à esquerda ou à direita**; planta com croqui de partida + fantasma do próximo trecho; elevação no guia; extras “Tem X? / Não tem”.
34. **MongoDB paridade com disco (03/09/2026):** `mongo-store.putSession` preserva `projectId`/título/obra se `libraryMeta` omitir (o store em disco já fazia); troca de obra reconstrói os dois `projects`. Roundtrip Atlas verificado: `proSequence` (canto direita) e módulo pilar desligado sobrevivem split/join.
35. **Continuidade da coleta (03/09/2026; comportamento substituído em 15/09/2026 pela entrada no topo):** troca de medida (Guiado / Lista livre / Pro) pinça a viewport no campo de coleta (`pinCollectField`); fotos/ilustração compactam (`#panel-guide.is-collecting`). Campo de obra: [GUIA-DE-CAMPO.md §3.4](./GUIA-DE-CAMPO.md). Detalhe: §2 acima.
36. **Diagonal por vão (05/09/2026):** prova de esquadro da abertura (`diagonal_1`/`diagonal_2` em porta, janela e corrida de armário). Opcional; não substitui as diagonais do ambiente; essencial continua em 22 pontos. Auditoria `opening_diagonal_spread` se \|D1−D2\| > 15 mm (ambiente continua 30 mm / `diagonal_spread`). Painel na revisão, JSON `opening_square_proofs`, relatório humano e pacote documental. Pro inclui as duas diagonais na fila da abertura (N/A se não for medir). Testes: `test/opening-square-proof.test.js`.
37. **Interiores além da marcenaria (07/09/2026):** perfis `gypsum` (rebaixo/forro) e `window_treatments` (cortinas/persianas como trabalho principal); tipos `table` e `rug`; rebaixo ganha `plan_length`/`plan_width` em planta. Sala / genérico / comercial ligam mesa+tapete; varanda liga mesa. Essencial permanece 22. Domain 55 módulos. Testes: `test/element-types-interior.test.js`, `test/profiles-new.test.js`.
38. **Hierarquia espacial NT-IA-002 + schema v6 (07/09/2026):** espaço ≠ face ≠ intervenção. Envelope no Profissional (`resolveFaceHeight`/`Drop`/`FreeHeight`); setor espacial, trecho de parede, pano de forro e multi-âncora — todos opt-in. Schema v6 (`spatialSectors`, `ceilingPanels`, `wall.segments`). Intervenção sem âncora exigida não entra no export de execução. Nomes com “+” **não** viram setor sozinhos. Fixture: `test/spatial-hierarchy.test.js` + `test/spatial-layout.test.js`. Ver §2 Envelope.
39. **D2 unificação Guiado × Lista livre (19/09/2026):** um único modo **Medir** (`list`): lista + formulário passo a passo + “+ Adicionar elemento”. Toggle Guiado ⟷ Lista removido. `'wizard'` hidrata para `'list'`. Profissional inalterado. Testes: `test/d2-unified-guide.test.js`.
40. **Auditoria de consistência 19/09/2026:** persist falho reverte gravar trio, N/A no controller e abrir etapa; Pro+perfil inerte num único persist; CSV ganha papel geométrico no fim; `wizard` não reexporta no projeto. Contratos em [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md).
41. **Desenhos da Revisão em todo modo e projeto (19/09/2026):** planta, frontal e perfil gerados do as-built no Medir e no Profissional, no levantamento completo e em nicho/parede/pia/cortina/persiana. Polilinha parcial e envelope L×P×A; empty só no eixo ausente. Celular sem distorção do `viewBox`. Testes: `test/review-drawings.test.js`. Ver §7c.
42. **Auditoria adversarial total 19/09/2026 (X11→X10, X12, X05, X07, Escopo):** DDL 6 com grade 0,1 mm (`multipleOf: 0.1`) e IT `1002.3` em `asbuildo_it_*` antes do `mongo:ensure` no `asbuildo`; coleção `mediaChunks` + índices no Atlas de campo; `splitSessionForMongo` stripa raster em `measureConflicts`; trapézio Medir não fecha retângulo (`fitErrorMm` real + `nudgePro`); vão maior que a hospedeira falha assim que existem width+parede (Pro e Medir); Escopo em duas faixas (obrigatório / Ajustar depois), glossário Obra › Cômodo › Objectivo, alvos ≥44 px. Testes: `test/mongo-schema.test.js`, `test/mongo-documents.test.js`, `test/floor-plan-layout.test.js`, `test/pro-opening-end-offset.test.js`, `test/intake-zero-friction.test.js`.
43. **Auditoria de consistência 20/09/2026:** largura ocupada de cuba/sifão/tubo/apoio no projeto sob pia passa a `obstacle_extent` (máximo observado, NT-ASB D05); GUIA/PDF alinhados ao Escopo em duas faixas e a **Falta** vs **Atenção**; progresso de campo ignora recomendações como o checklist; planta Pro nomeia o piso como a Medir; contagens de `js/domain` e `js/ui` alinhadas ao tree.
44. **Migração para Rust + Redesign Integral UX/UI v2.0.0 (21/11/2026):** backend migrado integralmente para workspace Cargo em Rust (`crates/asbuildo-core` + `asbuildo-server` com `axum 0.7`, `tokio`, `mongodb 3.1`, `reqwest` `rustls-tls`, fila assíncrona de fotos, gerador determinístico `--build-pwa`, healthcheck criptográfico nativo `--health-check` e imagem Docker estática `x86_64-unknown-linux-musl` sobre `alpine:3.20`). Aplicados integralmente os 20 achados do `UX_AUDIT_REPORT.md` (`F-01`–`F-20`) e aposentadoria de código morto (`INA01`–`INA03`): auto-inferência de perfil pelo nome do cômodo, fim de snapshots fantasmas `"Sem nome"`, barra rápida 1-toque de pé-direito padrão, humanização de zonas de projeto, Hash Router bidirecional (`#/projects`, `#/settings`, `#/room/:id/...`) com guarda de `popstate`, clique direto em `3 · Revisar`, stepper horizontal de paredes `P1..Pn`, layout split-pane Desktop `1320px` + KPI strip e tabela filtrável na Revisão, cotas externas paralelas em SVG 2D, semântica neutra de pendências (`--status-pending-fg`), `<dialog class="app-modal">` unificado, contraste WCAG AA/AAA em Dark e Modo Sol (`--accent-fill`), `tabular-nums` universal e supressão de `401` ruidoso no boot sem token. Contagens vivas alinhadas (`97 módulos` em `js/domain`, `32 arquivos` em `js/ui`).

45. **Evolução da inteligência geométrica, metrológica e documental v2.1.9 (28/11/2026):** fonte canônica única (`resolveCanonicalMeasurement`, `NT-ASB-GEO-2.0`) compartilhada entre UI, CSV, CAD JSON e PDF; medida conservadora por papel geométrico (`clearance` mín., `obstacle_extent` máx., `geometric_deviation` maior magnitude, `qualitative` semântica) e quantização direcional preservando sub-milímetros (`11,5 mm`); status em 5 dimensões independentes; desvio-padrão amostral de Bessel ($s$) e incerteza combinada $u_c$; motor `geometricIntelligence.js` (malha 3×3 de planicidade por mínimos quadrados + mapa SVG, 4 envelopes + maior retângulo útil, prumo com sinal e vão parcial $H$, relação entre espelhos elétricos sem inventar `120 mm`, circulação frontal paramétrica, completude ponderada e portão de aptidão para fabricação com invalidação automática); motor híbrido `technicalDiagnostics.js` + síntese executiva opcional `/api/ai/diagnostics` com cache por `inputHash`; eliminação definitiva da planta falsa `2420 × 12 mm` em painéis sobrepostos e Perfil Lateral Esquemático `Y × Z`; PDF executivo reestruturado com Página 1, Anexo Metrológico e supressão de corte vazio `0 m²`. Relatório e rastreabilidade: [NOTA-TECNICA-EVOLUCAO-GEOMETRICA-2026-11-27.md](./NOTA-TECNICA-EVOLUCAO-GEOMETRICA-2026-11-27.md). Contagens vivas alinhadas (`100 módulos` em `js/domain`, `33 arquivos` em `js/ui`).

46. **Ajustes de UX de campo e exportação móvel v2.1.10 (28/11/2026):** destaque visual com borda vermelha (`var(--danger)`) em chips e grupos com coleta pendente ou restrição técnica/metrológica aberta (ex.: `Desvio de prumo` sem vão efetivo $H$ ou fora da referência), preservando a semântica neutra do texto (`--status-pending-fg`); grupos de `2 · Medir` em projetos focados (`Dimensões do trecho`, `Condições e apoios do trecho`, pontos elétricos, obstáculos e atalhos/grade) recolhidos por padrão; **Cobertura fotográfica** em `3 · Revisar › Conferência` recolhida por padrão com agrupamento alternável por estado (`Restrição sem prova`, `Recomendado`, `Coberta`) ou por grupo do levantamento e recolhimento rápido; **Achados e recomendações técnicas** recolhido por padrão no diagnóstico de aptidão; navegação direta funcional de `Ir à medida →` / `Ir ao escopo →` nos bloqueios de fabricação (`setup_datum`, escopo, acabamentos e envelope) inclusive em projetos focados de parede/trecho (`resolveAuxiliaryGuideStep` e persistência imediata de `datum-origin-note` e `#survey-project-datum-origin`); correção da exportação e compartilhamento nativo do pacote completo (`Baixar pacote do levantamento`) no APK Android Tauri v2 (`saveToDownloads` com `share: true`, MIME normalizado sem `;charset=utf-8`, nome de arquivo ASCII seguro e confirmação em `#copy-msg`). Contagens vivas preservadas (`100 módulos` em `js/domain`, `33 arquivos` em `js/ui`).

---

### 47. Pendências de coleta e cobertura fotográfica na v2.1.11 (28/11/2026)

- Em **2 · Medir**, a borda vermelha indica uma pendência de coleta, como uma medida obrigatória em aberto, uma recoleta ou um conflito. Recomendações e bônus em branco ficam neutros. No Painel TV Suíte, as três leituras de desaprumo estavam registradas. O desvio fora da referência e a falta do comprimento vertical efetivo aparecem no diagnóstico de aptidão para fabricação em **3 · Revisar**.
- Em **3 · Revisar › Conferência**, a **Cobertura fotográfica** aparece por seção do levantamento. As seções começam recolhidas. Toque no título para abrir ou recolher a lista e toque em uma etapa para voltar à coleta.
- Android `arm64-v8a`, `versionCode 20111`. A regra de destaque e a interação na revisão têm cobertura em `test/field-ux-fixes-v2110.test.js` e `test/photo-evidence-review-browser.test.js`.

---

### 48. Revisão das medidas e exportação na v2.1.12 (28/11/2026)

- **Coleta de campo.** A revisão distingue medidas obrigatórias pendentes, medidas complementares ainda sem coleta e itens dispensados. O relatório nomeia os requisitos de campo em aberto e apresenta a aptidão para fabricação em um bloco próprio. Recomendações de precisão e referências compartilhadas permanecem visíveis.
- **Caso Painel TV Suíte.** Os 20 itens coletados, os 13 complementares em branco e as seis profundidades dispensadas aparecem com o mesmo estado no relatório e nos dados estruturados. Os mínimos observados de 2.420 mm na largura e 2.617 mm na altura são identificados como leituras. A liberação para corte depende da verificação do encaixe retangular.
- **Projeto e Δ.** Informe a cota nominal em **3 · Revisar › Medidas › Projeto**. Confirme com Enter ou ao sair do campo. O Δ calcula as-built menos projeto quando os valores são comparáveis e aparece também nas exportações.
- **Desenhos.** A elevação frontal mantém as cotas principais e os identificadores P1/P2 no desenho. A legenda reúne as cotas por posição, os pontos elétricos e o rodapé. Em parede sobreposta sem cavidade, o PDF usa a elevação e o perfil lateral.
- **Síntese executiva assistida.** Use **Atualizar síntese executiva (IA)** na aba Medidas ou no diagnóstico. Alterações relevantes nas cotas invalidam a síntese anterior. O diagnóstico calculado pelo Asbuildo fica disponível durante a atualização.
- **Exportação avançada.** **Baixar pacote do levantamento (ZIP)** reúne relatório legível, CSV, DXF R12, CAD/BIM texto e JSON, lista de corte, fichas de instalação e a conferência do levantamento. **Baixar formato selecionado** salva a opção do menu. O relatório ilustrado em PDF tem sua própria ação.
- Android `arm64-v8a`, `versionCode 20112`. Os testes de regressão do Painel TV Suíte cobrem os estados exportados, a edição da cota nominal, a atualização da síntese e o ZIP pela ponte Android simulada no Chromium. A conferência do instalador em aparelho físico fica a cargo da validação de campo.

---

### 49. Remediação integral da Auditoria Técnica (`AUD-01`..`AUD-26`) na v2.1.13 (29/11/2026)

- **Privacidade fotográfica e revogação (`AUD-01`, `AUD-02`).** Enviar sem “Incluir fotos” bloqueia integralmente os PUTs binários de `measurement-assets` (inclusive em background/online sync), preservando apenas referências `pending`. A retomada da fila offline (`measurementPhotoTransfer.retry`) consulta a sessão vigente com `sessionForPhotoSync`, expurgando fotos e derivadas marcadas com `syncExcluded` e adiando o envio caso a preferência esteja temporariamente ilegível.
- **Metrologia conservadora e integridade de backup (`AUD-03`, `AUD-04`).** No relatório ilustrado e nos resumos de exportação, as leituras `r1/r2/r3` e estatísticas observadas permanecem exatas sem arredondamento da grade de exibição, enquanto a referência conservadora aplica quantização direcional (`formatConservativeLinear`, ex.: `997 mm` → `990 mm` em grade de `10 mm`). O backup completo da biblioteca prioriza o estado ativo mais recente em memória, detecta qualquer cômodo ilegível/ausente no índice e exige confirmação explícita antes de gerar um backup parcial (sem atualizar o carimbo de backup completo).
- **Transações MongoDB, tombstones e convergência 410 (`AUD-06`, `AUD-07`, `AUD-12`, `AUD-13`, `AUD-14`, `AUD-22`).** Tanto o servidor Rust quanto o store Node verificam suporte transacional (`hello`/`isMaster`) antes de mutar, recusando topologias standalone sem escrita parcial e reconciliando exclusões parciais legadas. Leituras `GET` executam em visão `snapshot`, respostas de commit com `UnknownTransactionCommitResult` repetem `commitTransaction` na mesma sessão transacional, e `--audit-mongo` / `mongo:audit` diferenciam `missing_index` de `index_options_drift`, bloqueando mutações caso falte índice único obrigatório. Remoções de zonas de planejamento e caimentos persistem por tombstones (`planningZoneRemovedIds` / `slopeRemovedIds`), e respostas `410 SESSION_DELETED` preservam edições locais divergentes como cópia recuperável antes de aposentar o ID excluído.
- **Jobs fotográficos isolados, retomáveis e O(1) (`AUD-05`, `AUD-15`, `AUD-24`).** Os arquivos locais de jobs Imagine ficam isolados em subdiretórios por sessão (`<prefix>_<sha256>`), protegendo sessões com prefixo comum separado por ponto. Cada criação grava intenção recuperável (`.intent`) antes da promoção atômica de `.source`, permitindo retomada idempotente pelo mesmo `requestId`, enquanto o índice ativo (`active-jobs.json`) e a expiração em lotes fora do caminho crítico eliminam varreduras `O(H)` sobre o histórico.
- **Armazenamento nativo, Android 8/9 e assinatura OTA (`AUD-08`, `AUD-09`, `AUD-10`, `AUD-11`).** `NativeLocalStore` inicializa vazio somente em `NotFound`, isola `kv_store.json` corrompido em `.corrupt.<ts>.<uuid>.bak` bloqueando sobrescritas cegas, e a limpeza total remove todo o diretório privado e caches privados (`ota/`, `reports/`, `exports/`) propagando falhas reais. Em Android 8 e 9 (APIs 26–28), exportações sem compartilhamento abrem o seletor SAF (`ACTION_CREATE_DOCUMENT`) e confirmam a gravação persistente. `scripts/build-android.ps1` fixa a impressão digital SHA-256 do certificado público de produção e falha fechado em checkouts sem a chave oficial.
- **Operação, contingência em disco, empacotamento e Tuya (`AUD-16`..`AUD-21`, `AUD-23`, `AUD-25`, `AUD-26`).** `DiskStore` retorna `503 CATALOG_CORRUPT` preservando `catalog.json` ilegível e executa sonda real de leitura/escrita em `/api/health`. O backend Node (`scripts/dev-server.mjs`) honra `ASBUILDO_ALLOW_DISK_FALLBACK=1` igual ao Rust: sem essa flag, falha antes do bind quando `MONGO_URI` falha; quando ativada em contingência, anuncia `x-asbuildo-disk-fallback: true` e `diskFallbackActive: true` (ao restabelecer o MongoDB, importe os arquivos `.asbuildo-data/sessions/*.json` antes de desligar a flag). O `HEALTHCHECK` do Docker respeita `PORT`, o Tailscale Serve roda em segundo plano com timeout estrito e confirmação de porta, `stage-tauri-dist.mjs` só expurga obsoletos após inventário e cópia 100% concluídos, `build-windows.ps1` valida árvore Git limpa antes e depois do build, `build-vps-package.py` verifica o carimbo `ASBUILDO_BUILD_STAMP` embutido no ELF `musl`, e `_fetch_cloud_keys.py` seleciona a trena por correspondência exata e unívoca de UUID/MAC na lista inteira.
- Android `arm64-v8a`, `versionCode 20113` (certificado oficial `SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`).

---

### 50. Refatoração da Hierarquia, Gerenciamento de Entidades e UX/UI na v2.1.14 (29/11/2026)

- **Navegação hierárquica progressiva e contexto explícito.** `#panel-home` passa a operar em três níveis dedicados com breadcrumbs e botão Voltar hierárquico (`stepUpHomeHierarchy` integrado ao `popstate` e Voltar do Android): **Tela de Obras** (`#/projects`) → **Tela de Cômodos da Obra** (`#/projects/work/:workId` ou `#/projects/loose`) → **Tela de Projetos de Coleta do Cômodo** (`#/projects/work/:workId/room/:roomId`). Excluir, arquivar ou mover o projeto ativo limpa a seleção sem auto-selecionar silenciosamente outro projeto do cômodo.
- **Gerenciamento completo em todos os níveis.**
  - **Obras:** criação de obra vazia sem exigir cômodo simultâneo (`#btn-new-project-only`), renomeação propagada aos corpos salvos, exportação consolidada, arquivamento/restauração e exclusão em cascata atômica com rollback de storage, tombstones sincronizáveis e confirmação proporcional (`X cômodos e Y projetos de coleta`).
  - **Cômodos:** criação sem projetos iniciais, edição estruturada de nome + tipologia (`profileId`) + abrangência (`locationKind`), movimentação entre obras via modal estruturado (`Mover para outra obra…`, substituindo prompts numéricos), exportação do cômodo, arquivamento/restauração e exclusão com confirmação proporcional.
  - **Projetos de coleta:** criação via modal dedicado, abertura/continuação/consulta, renomeação, edição de escopo, duplicação explícita distinguindo escopo/configurações vs cópia de medições (`duplicateSurveyProject`), movimentação entre cômodos com aviso geométrico, confirmação explícita quando há medidas, transferência de mídias, proveniência auditável (`movedFrom`) e tombstone na origem (`transferSurveyProjectBetweenRooms`), conclusão/reabertura, arquivamento/restauração, exclusão com tombstone sincronizável (`deleteSurveyProject` + `surveyProjectRemovedIds` respeitado em `mergeSessionBodies` e `reconcileSessionRevision`) e exportação individual.
- **Eliminação de metadados ambíguos e refatoração de `1 · Escopo` e Sincronização.** Removidas contagens agregadas de pontos (`18 pontos`), `"início"`, `"editado agora"` e ícones de câmera fora do projeto em execução; dentro do projeto aberto, o resumo explicita `X pontos previstos · Y pontos coletados · Z pendentes`, e reduções de escopo com leituras gravadas solicitam confirmação preservando os dados históricos. Em `1 · Escopo`, `#scope-context-summary` apresenta resumo somente leitura (`Obra › Cômodo › Projeto`) com atalhos para `Projetos do cômodo` e `Editar local`. O painel técnico `#sync-lan-panel` foi transferido da Home para `⚙ Ajustes → Sincronização`, mantendo na Home apenas o indicador discreto `#home-sync-indicator`.
- **Padronização visual, menus contextuais e arquitetura `js/ui/`.** Títulos de projetos renderizados como tipografia pura (sem aparência de caixa/botão), badges com ícone + texto distinguindo seleção (`● Aberto`) de execução (`○ Iniciado`, `◐ Em andamento`, `✓ Concluído`, `▣ Arquivado`), menus `⋯` padronizados (bottom-sheet móvel com alvos ≥ 48 px e popover desktop com auto-flip `.drop-up`) e extração pura para `js/ui/hierarchyView.js` e `js/ui/surveyProjectView.js` (`101 módulos` em `js/domain`, `35 arquivos` em `js/ui`), zero overflow horizontal de `320px` a `1440px`.
- Android `arm64-v8a`, `versionCode 20114` (certificado oficial `SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`).

---

### 51. Exclusão definitiva do Levantamento completo e tombstones de sincronização na v2.1.15 (29/11/2026)

- **Causa-raiz corrigida na exclusão de `Levantamento completo` (`whole`).** Na `v2.1.14`, `normalizeRemovedProjectIds` descartava `'whole'` e `deleteSurveyProject(session, 'whole')` zerava `whole.updatedAt = ''` sem gravar tombstone. Ao persistir (`libraryController.persist()` → `reconcileSessionRevision` + `saveSessionToLibrary` → `mergeSessionBodies`), a sessão prévia na biblioteca local ou a réplica remota no VPS/Atlas tinha `updatedAt` mais recente e reintroduzia imediatamente `whole` (`◐ Em andamento`), medidas gerais do cômodo e `proSequence` — fazendo o card permanecer visível mesmo após o aviso `Projeto “Levantamento completo” excluído.`.
- **Tombstone `'whole'` + corte temporal monotônico `wholeResetAt`.** `deleteSurveyProject(session, 'whole')` passa a registrar `'whole'` em `surveyProjectRemovedIds`, gravar `wholeResetAt` estritamente posterior a todos os carimbos anteriores do cômodo, redefinir `whole` para `not_started` com `updatedAt = wholeResetAt`, expurgar medidas/fotos/conflitos fora de `target_*` e converter itens de `proSequence`, `slopes`, `planningZones` e `ceilingPanels` nos respectivos arrays `*RemovedIds`. Caso o usuário inicie intencionalmente um novo `Levantamento completo` depois, `addSurveyProject` remove `'whole'` de `surveyProjectRemovedIds` com `startedAt > wholeResetAt` e `nextMeasureStamp` avança além de `wholeResetAt + 1 ms`, impedindo que medidas pré-exclusão ressuscitem e permitindo novas coletas limpas.
- **Convergência local, multi-aba e Rust/MongoDB (`asbuildo-core`).** `mergeProjectState`, `mergeSessionBodies` e `reconcileSessionRevision` propagam `surveyProjectRemovedIds` e `wholeResetAt` antes da reconciliação de `measures`, suprimindo ressurreição e falsos `measureConflicts` em merges locais e `syncOnlineNow`. No backend Rust (`crates/asbuildo-core/src/session.rs`), `merge_stored_session_media` (`merge = true`), `hydrate_session` e `normalize_survey_projects` preservam `surveyProjectRemovedIds` e `wholeResetAt`, impedindo que medidas excluídas com fotos anexadas (`attachments`) voltem do documento anterior no VPS/Atlas. `deleteProjectCascade` também aguarda o flush assíncrono dos tombstones antes de disparar o sync online.
- Android `arm64-v8a`, `versionCode 20115` (certificado oficial `SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`).

---

### 52. Auditoria profunda de higiene, código morto e endurecimento estático na v2.1.16 (01/12/2026)

- **Endurecimento estático em Rust, Tauri e Android.** Em `src-tauri/src/lib.rs`, os submódulos internos (`ble_engine`, `http_bridge`, `winrt_ble`) passaram de `pub mod` para `mod` privado, eliminando o ponto cego de `dead_code` no crate da biblioteca Tauri; habilitado `unused_qualifications = "warn"` nos dois workspaces Cargo; movidos `tower` (`asbuildo-server`) e `tokio` feature `"macros"` (`src-tauri`) para `[dev-dependencies]`; removidas features ociosas de `axum`, `tower-http`, `chrono` e `uuid`; isoladas estruturas e funções exclusivas de teste atrás de `#[cfg(test)]` em `geometry.rs` e `ota.rs`; unificada a leitura e validação de credenciais Tuya BLE em `asbuildo_core::tuya_ble`; ligado `XAI_HTTP_TIMEOUT_MS` em `AppConfig` → `AppState::upstream_timeout_ms` e `MongoStore::reconcile_partial_deletions()` no boot do servidor Rust; removidos `android.software.leanback` e `LEANBACK_LAUNCHER` do `AndroidManifest.xml`.
- **Endurecimento estático no Frontend, ESLint, TypeScript e empacotamento.** Em `eslint.config.js`, todas as regras ativas foram elevadas a `'error'`, adicionadas `no-unreachable`, `no-dupe-keys`, `no-duplicate-case`, `no-constant-binary-expression`, `no-self-assign` e `no-useless-assignment` (corrigindo 23 atribuições mortas), e removidos `process`/`Buffer` de `browserGlobals`. Cobertura estrita de `// @ts-check` ampliada de 61 para **111 módulos** (`js/` + `sw.js`), eliminando a invocação duplicada de `tsc` em `check:fast`. Removidos exports/re-exports mortos em `js/app/`, `js/ui/` e `js/domain/`, corrigidas 2 chaves i18n ausentes (`err.storageSave` e prompt inicial de preferências), podadas 80 chaves i18n mortas e 525 linhas de seletores CSS órfãos, conectado `asbuildo.ico` em `index.html`, movido `mongodb` para `devDependencies` e isolados `js/domain/xaiClient.js` e `js/ui/photoAnnotator.js` fora do precache PWA e dos pacotes Tauri/Docker/VPS.
- **Higiene documental e limpeza de repositório.** Removidos 182 artefatos transitórios rastreados em `artifacts/` (preservando os 20 arquivos formais vinculados às notas técnicas), 28 relatórios pontuais superados, 8 capturas soltas na raiz e 3 scripts legados sem uso; `.gitignore`, `README.md`, `docs/README.md`, `docs/CONTRATOS-OPERACIONAIS.md`, `docs/GUIA-DE-CAMPO.md` + `.pdf`, `docs/DOCUMENTACAO.md`, `docs/D-S5-SYNC-LAN.md`, `docs/MODELO-DADOS-MONGODB.md` e `nota_tecnica_deploy_vps.md` alinhados 100% ao código real com zero links quebrados.
- **Correções de regressões de fluxo e CI (`v2.1.16`).** Restaurada em `libraryUi.js` (`setPendingNewProject` / `commitPendingNewProject`) a limpeza automática de obra vazia recém-criada quando o primeiro cômodo encadeado (`Enter` / `Criar e adicionar cômodo…`) é cancelado via `Escape` ou `Cancelar`, preservando obras vazias criadas explicitamente; estendida a trava de confirmação `createFieldConfirmGuard` ao botão `#btn-sink-note-continue` em etapas de nota da pia; reforçado `isPlaywrightTestFile` em `scripts/run-tests.mjs` e eliminados avisos `clippy` da toolchain Linux recente em `Cargo.toml` e `mongo_topologies.rs`.
- Android `arm64-v8a`, `versionCode 20116` (certificado oficial `SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`).

---

### 53. Opcionalidade geométrica, plausibilidade de diagonais e paridade metrológica na v2.1.17 (03/12/2026)

- **Refinamentos geométricos sempre opcionais e não bloqueantes (`NT-ASB-ENG-2026-12-01` Rev. 2, `RN-01` e `RN-02`).** Em todos os perfis e objetivos (inclusive projetos focados de `wall`/`niche` e cômodo `living`), `plumb` (Desvio de prumo), `diagonal_a` / `diagonal_b` (Diagonais), `flatness_1..9` (Planicidade 3×3), `surface_regularity` (Regularidade da área) e `support_level` (Nível dos apoios) operam com `applicability_class: 'optional'` (`requirement: 'optional'` ou `'bonus'`), nunca entram em `completeness.mandatoryTotal`/`criticalTotal`, `validation.process.blockingPendencies` ou `readiness.blockers`, e exibem `"Opcional · não coletada"` quando ausentes. Com larguras e alturas obrigatórias válidas (`status === 'ok'`), `envelopes.conservativeDesign` calcula o envelope conservador (`observedMinWidthMm`/`observedMinHeightMm` menos folgas) com ressalvas explícitas em `assumptions`/`notes`, liberando `aptForFabrication` e `canApprove` sem travar em `insufficient_verifications`. Dispersão em item opcional resulta em `severity: 'warn'` (alerta informativo), `plumb_context` permanece `severity: 'info'` (`registrar_altura_base_opcional` quando `direction` já foi informado) e `data_missing_flatness_with_high_plumb` foi rebaixado para `'info'`.
- **Consistência lógica e geométrica no motor (`FIX-A1`..`FIX-A7` e `FIX-B1`).** `correlation.diagonals.state` distingue `'unmeasured'`, `'inconclusive'` e `'valid'`, suprimindo `data_missing_diagonals`; `evaluateRectangleDiagonalHypothesis` detecta `geometric_mismatch` (`severity: 'warn'`) quando ambas as diagonais divergem `> 35 mm` na mesma direção da hipotenusa esperada $\sqrt{\bar{L}^2 + \bar{H}^2}$ (`geo_diagonal_mismatch`, ex.: trena/laser sobre rodapé ou referência invertida); `floorVsCeilingAttributionKnown` exige nivelamento real de piso (`floor_level_pairs` ou `support_level` com referência contínua); `station_coord_sanity` avisa sobre coordenadas de estação fora de faixa (`height_2` fora de $[25\%, 75\%]$ da largura ou `width_*` acima da altura medida) e o formulário limpa/persiste `#station-mm` sem deslocamento entre etapas; `projectReportContext` sincroniza `status: 'completed'` quando `collectionStatus === 'closed'` e `completedAt` existe; `cleanScopeQuantitiesForExport` zera quantidades órfãs de módulos desativados e `reportedQuantities` reflete os elementos efetivamente coletados; diagnósticos de pontos elétricos (`interf_electrical_*`) e profundidade sobreposta (`simp_overlay_wall_depth`) usam redação condicional honesta.
- **Revisão (`3 · Revisar`), paridade JSON/CSV/TXT/PDF e localização `pt-BR` (`FIX-C1`..`FIX-C4`).** A aba `3 · Revisar` separa estritamente `Pendências` obrigatórias (`listReviewPendencies` em paridade 1:1 com o KPI `PENDENTES`) do novo painel `Alertas (N)` (`listReviewAlerts` em paridade com `COM ALERTA`, oferecendo `Manter referência`, `Descartar leitura` via `discardMeasureReadings` com revisão monotônica e `Recoletar`), esclarece a nota de fotos gerais da sessão em `#photo-evidence-summary` e impede quebra interna de linha em badges (`white-space: nowrap`). `exportCadBimJson` expõe `instrument`, `std_dev_mm` (desvio-padrão amostral de Bessel para `n >= 2`), `adoption_method` e `adoption_reason` em paridade com o CSV e preserva `0,1 mm` em `display`; o Anexo Metrológico do PDF lista todas as medidas com leituras numéricas (incluindo `recollect`); todos os textos e relatórios em `pt-BR` usam vírgula decimal (`0,1 mm`, `0,4 mm`), datas `DD/MM/AAAA HH:mm UTC`, notação ortogonal `(Δz/H)` e enums traduzidos (`registrada`, `executivo`, `Parede ou trecho`). Nos desenhos SVG, pontos elétricos usam prefixo `E1`, `E2` (distinto de paredes `P1`, `P2`) e o perfil lateral indica explicitamente quando o vão vertical `H` é esquemático.
- Android `arm64-v8a`, `versionCode 20117` (certificado oficial `SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`).

---

### 54. Padronização de seções recolhíveis na aba 3 · Revisar e hotfix documental na v2.1.18 (04/12/2026)

- **Progressive Disclosure padronizado em toda a aba `3 · Revisar` (`js/ui/reviewCollapsible.js`).** Centralizado em componente/helper único (`renderReviewCollapsibleHtml`, `readReviewSectionOpen`, `stampReviewNavKey`, `syncReviewInfoPanelSlot`, `collapseAllReviewSections` e `wireReviewCollapsibles`) o padrão `<details>`/`<summary>` nativo com setas `▶`/`▼`, tema escuro/modo sol e navegação por teclado (`Enter`/`Space`), sem botão global de expandir/recolher tudo. Todas as seções com listas, subcards ou conteúdo extenso das quatro sub-abas iniciam **recolhidas por padrão** ao carregar ou reentrar na aba `3 · Revisar`, exibindo cabeçalho informativo com título + contador/resumo quando recolhidas e preservando a barra lateral de destaque em `Pendências` e `Alertas`:
  - **Conferência:** `Pendências (N)`, `Alertas (N)`, `Cobertura fotográfica (N)` (bloco externo recolhível mantendo os subgrupos internos `details[data-evidence-group]` recolhíveis), `Envelopes geométricos e suficiência`, `Achados e recomendações técnicas (N)`, `O que falta (checklist)` e `O que falta para planejar (ofício)`.
  - **Desenhos:** `Área do cômodo, trecho e forro (N)` (eliminada a abertura automática prévia quando havia itens cadastrados) e `Intervenções (armário, rebaixo, cortina) (N)`.
  - **Medidas:** `Fotos do ambiente (N)`, `Pia N · coleta` (`sinkAssemblyReport.js`), `Interferências (N)`, `Esquadro dos vãos (N)`, `Tabela de medidas (as-built + seguro)`, `Elementos (L × P × A) (N)`, `Auditoria da sessão`, `Desnível de piso (N)`, `Prumo da parede (N)` e `Inclinação do pé-direito (N)`.
  - **Exportar:** `Arquivo de sessão`, `Relatório ilustrado (PDF)` e `Exportação avançada (CAD/BIM/CSV)`.
- **Isolamento de botões `i` e preservação de estado em ações internas.** Todos os botões `.review-collapsible-info-btn` operam fora de `<summary>`/`<details>`, exibindo a ajuda logo abaixo do cabeçalho tanto recolhido quanto expandido sem disparar toggle acidental; ações internas (`Manter referência`, `Descartar leitura`, `Recoletar`, `Abrir etapa →`, `Gerar/Atualizar síntese executiva (IA)`, `Nova versão do levantamento`, edição de cota de projeto e cálculo de inclinação) preservam a seção aberta na sessão/projeto ativos.
- **Integridade documental e metrológica (`NT-ASB-HOTFIX-2026-12-02`, `A1`..`A6`).** Eliminados literais `(undefined)` em avisos de estação (`stationWarnings`), alinhado o status `pending_approval` (`APTA TECNICAMENTE (aguardando assinatura)`) entre capa PDF, JSON e diagnóstico sem emitir `fab_gate_blocked` espúrio, zeradas pendências em itens opcionais retidos, garantida coerência `severity: 'warn'` ↔ `status: 'warn'` em `station_coord_sanity`, sincronizado `hierarchy.status: 'completed'` em sessões encerradas e ampliado o `viewBox` do perfil lateral esquemático no PDF com substituição de setas Unicode por notação explícita `(piso ...)` / `(teto ...)` e coluna `Instrumento` sem quebra.
- Android `arm64-v8a`, `versionCode 20118` (certificado oficial `SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`).

---

### 55. Sincronização integral pós-aprovação e consistência transversal do pacote exportado na v2.1.19 (04/12/2026)

- **Propagação completa do estado de revisão técnica e liberação para fabricação (`NT-ASB-ENG-2026-12-03` `#1`).** Alinhados todos os artefatos exportados (`cad-bim.json`, `relatorio.txt`, `conferencia-do-levantamento.txt` e PDF): `validation.process.technicallyVerified` reflete `true` quando aprovado sem bloqueadores, `validation.process.document` e `documentStatus` assumem `'frozen'` (`documento congelado (revisão técnica aprovada)` em vez de `documento rascunho`), `completeness.technicalReviewPendenciesCount` zera itens opcionais consultivos já revisados na aprovação formal (`0`), `validation.publication.labels` emite `['revisão técnica aprovada', 'aprovada para fabricação']`, `interventionReportLines` suprime `"Isto não libera fabricação"` quando há liberação ativa na revisão e a seção `Confirmação do cliente` do PDF exibe `Revisão técnica interna (concluída) e liberação para fabricação (APROVADA PARA FABRICAÇÃO)`, mantendo invalidação imediata ao editar qualquer leitura ou datum.
- **Preservação de sub-milímetro na lista de corte (`#2`).** `exportCutListText` (`lista-de-corte.txt`) e a seção `Lista de corte` do PDF preservam casas sub-milimétricas (`preserveSubMm: true` para valores fracionários como `edgeBandMm: 0.4`), imprimindo `Fita de borda (ref.): 0,4 mm` em paridade exata com `cad-bim.json` e `relatorio.txt`.
- **Interferências estruturadas e uniformidade de etiquetas em `conferencia-do-levantamento.txt` (`#3`).** `buildSurveyPackText` incorpora as interferências estruturadas de projetos focados (`electricalAndObstacles.interferences`: rodapé e interfaces de pontos elétricos) na seção `— Interferências —` e uniformiza a grafia minúscula `[opcional]` em todos os itens opcionais de `— Conferência de ofício —`.
- **Persistência e recuperação da síntese executiva assistida pós-aprovação (`#4`).** O digest canônico de `buildTechnicalDiagnostics` normaliza a transição puramente administrativa `pending_approval` ↔ `apt` (sem mudança em medidas, envelopes, escopo ou revisão), impedindo que a assinatura formal invalide `session.aiDiagnostics`, além de recuperar retroativamente caches pré-aprovação já gravados em sessões `v2.1.18` enquanto invalida qualquer edição metrológica real.
- **Marcador `OPTIONAL_RETAINED` em `cad-bim.txt` e dispensa coerente de `planta.dxf` (`#5`).** Etapas opcionais retidas por dispersão (como diagonais consultivas) exportam `OPTIONAL_RETAINED` em `cad-bim.txt` (reservando `RECOLLECT` às medidas obrigatórias/condicionais); quando a planta horizontal 2D está explicitamente dispensada na tipologia ativa (ex.: parede/painel sobreposto sem profundidade de cavidade), `isHorizontalFloorPlanDispensed` omite `planta.dxf` do pacote ZIP e desabilita a opção individual no seletor de exportação, mantendo `$DWGCODEPAGE` (`ANSI_1252`) explícito no DXF para escopos aplicáveis.
- **Refino tipográfico e descrição fiel do vínculo de fotos no PDF (`#6`).** Ajustada a legenda da tabela `Medidas` (`O desvio (Δ) corresponde à medida coletada...`, eliminando colagem `Δé` na extração textual), protegido `<span class="nowrap">(coord.)</span>` contra quebra de linha em células estreitas e diferenciada na seção `Fotos` a presença de vistas gerais sem amarração individual versus fotos efetivamente vinculadas às etapas.
- Android `arm64-v8a`, `versionCode 20119` (certificado oficial `SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`).

---

### 56. Auditoria adversarial autônoma full-stack, endurecimento de segurança/sync/IA e release v2.2.0 (04/12/2026)

- **Segurança HTTP, Tailscale Serve e Rate Limiting (`AUDIT-03`, `AUDIT-04`, `AUDIT-11`, `AUDIT-18`).** Adicionada validação global do header `Host` contra *DNS rebinding* (`loopback`, IP RFC 1918 literal em modo LAN ou FQDN `.ts.net` válido com `>= 4` rótulos RFC 1123), restrição de `Sec-Fetch-Mode: navigate` cross-site exclusivamente a `GET`/`HEAD`, recusa de `X-Forwarded-For` externo em conexões Tailscale Serve, suporte a pinning via `ASBUILDO_TAILSCALE_HOST` e `ASBUILDO_TAILSCALE_ALLOWED_USERS`, correção de evasão por múltiplos cookies em `RateLimiter` (com teto de `2048` buckets), limitação `429` sobre falhas `401` em `/api/sync/*`, parsing `IpAddr` real em `is_private_or_local_hostname` e exigência de `sha256` hexadecimal em manifestos OTA.
- **Preservação de fotos em conflitos `409` e fila durável de IA (`AUDIT-01`, `AUDIT-02`, `AUDIT-05`, `AUDIT-06`, `AUDIT-08`, `AUDIT-12`).** Em `putSyncSession`, conflitos `409 VERSION_CONFLICT` passam a buscar `?includePhoto=1` sob `withSessionCookieRefresh` com `mediaSyncMode: 'merge'` no retry, eliminando poda acidental de fotos remotas e preservando `syncBases`. No cliente, `measurementPhotoController.resumePending()` respeita estados terminais (`failed`) sem loops de re-upload e bloqueia fotos `syncExcluded`; no servidor, `POST /api/ai/measurement-photo-jobs` opera sob `media_upload_gate` e limite de fila pendente (`mem_limit: 192m`), reconcilia jobs pré-restart (`sending`, `ready` e `queued` sem deadlock `409`), grava `.result` atomicamente e remove metadados EXIF/tEXt antes do upload à xAI. `reviewUi.js`, `xaiClient.js` e `xai.rs` alinham anonimização de `workName` sem consentimento prévio de fotos, `loadSyncToken()`, Regra `(5)` (`pending_approval`), fronteira anti-*prompt-injection*, tratamento de `refusal` e truncamento pós-parse.
- **Integridade MongoDB Atlas, paridade Disk/NTFS e guardas de estado/mobile (`AUDIT-07`, `AUDIT-09`, `AUDIT-10`, `AUDIT-13`..`AUDIT-21`).** Corrigido o fallback de exclusão em `projects` de `"rooms.id"` para `"rooms.sessionId"` com índice dedicado (`projects_room_sessionId`), criados `snapshots_active_saved` e TTL `guard_updatedAt_ttl` em `sessionMutationGuards`, limitada a coleção `catalog` (`<= 200` perfis / `256 KiB`), bloqueada colisão case-insensitive NTFS em disco, removidos rasters de snapshots em disco e corrigidas 3 fatias UTF-8 em Rust. Nos apps nativos e na UI: `android:allowBackup="false"`, regra ProGuard para `AsbuildoAndroidBridge`, hidratação `camelCase` de `syncToken`, geração monotônica `wipe_generation` em `NativeLocalStore` + `wipeEpoch` em Sync/timers, teto de `32 MiB` em `NativeHttpBridge`, CSP no relatório HTML e em `tauri.conf.json`, contraste WCAG AA no Modo Sol (`var(--warn)` / `var(--danger)`), alvos táteis `>= 44px`, `aria-labelledby` em `promptDialog`, GitHub Actions pinadas por SHA e nova suíte documental (`LICENSE`, `CHANGELOG.md`, `docs/architecture.md`, `docs/runbook.md`, `docs/adr/0001..0004`, `docs/audit/2026-12-04.md`).
- Android `arm64-v8a`, `versionCode 20200` (certificado oficial `SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`).

---

### 57. Correções de PDF/instalação/revisão `v2`, binding de `station_mm` e 100% `@ts-check` na v2.2.1 (05/12/2026)

- **Glifo `Δ` no relatório PDF e cabeçalho `tipo de visita: preliminar`.** Em `js/domain/export.js`, `(Δ)` e `<th>Δ</th>` passam a ser emitidos como `(Delta)` e `<th>Delta</th>` com sanitização defensiva `sanitizePdfDeltaGlyphs()` (substituindo `U+0394`/`U+2206`, incluindo `ΔX`/`ΔY`) e fallback tipográfico reforçado (`Noto Sans`, `Liberation Sans`, `DejaVu Sans`), eliminando lacunas `( )` na renderização/extração PDF. Em `js/domain/surveyDocument.js`, `formatSurveyDocumentHeader()` adapta o rótulo de `tipo de visita: preliminar` para `(visita de origem preliminar; aptidão liberada mediante revisão técnica aprovada)` quando `technicallyVerified === true && fabricationReady === true`.
- **Coerência pós-aprovação de `validatedForInstallation` e `aptForInstallation`.** Em `js/domain/geometricIntelligence.js`, tipologias sem controle separado de assinatura de instalação (`wall`, `niche`, `sink`, `room`) passam a sincronizar `envelopes.validatedForInstallation` (`status: "validated"`, dimensões validadas e `blockers: []`) e `readiness.aptForInstallation: true` junto à aprovação formal de fabricação, preservando bloqueios físicos reais (como datum ausente) e o checklist explícito de `installationVerified` em `curtain`/`blind`. Em `js/domain/technicalDiagnostics.js`, o digest de síntese de IA isola o estado de assinatura de `validatedForInstallation` (mantendo fallback legado) para não invalidar `ai_synthesis` após a aprovação.
- **Reabertura de documentos `frozen` via `"Nova revisão (v2)"` e binding isolado de `station_mm`.** Adicionada `reopenSurveyRevision()` em `js/domain/surveyDocument.js` e o controle `"Nova revisão (vN+1)"` na aba `3 · Revisar` (`reviewPanels.js` / `reviewUi.js`), abrindo novo ciclo editável (`surveyRevision + 1`, `document: "draft"`) com preservação do histórico congelado em `previousFrozenRevision` / `documentRevisions` (também exportado em `cad-bim.json`). Corrigidos `DataCloneError` causado por função residual (`intersectAxisIntervals`) no retorno de `evaluateGeometricEnvelopes()` e a ressurreição de `fabricationApproval` antigo em `js/domain/sessionMerge.js`. Na aba `1 · Escopo`, o seletor `ceiling` fica acessível em todos os projetos focados junto a `datum.originNote` e `notes`; na aba `2 · Medir`, `#measure-trade-extras` e `#station-mm` recebem carimbo `data-measure-id`/`data-session-id` e flush dedicado no autosave, impedindo vazamento de estação entre `height_1`, `height_2` e `height_3`.
- **Cobertura estrita de `// @ts-check` em 100% do grafo ESM (`177/177` arquivos).** Concluída a anotação e validação estrita (`tsc -p jsconfig.check.json --noEmit`) nos 65 arquivos restantes de `js/app/`, `js/ui/`, `js/domain/` e `sw.js`, passando com `0` erros e travada por regressão automática em `test/lint-gate.test.js`.
- Android `arm64-v8a`, `versionCode 20201` (certificado oficial `SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`).

---

### 58. Persistência em `2 · Medir`, integridade de exportações, coerência de aprovação, síntese IA em pt-BR e PDF na v2.2.2 (05/12/2026)

- **Ciclo de vida e isolamento de estado ao Voltar/Avançar em `2 · Medir` (Bloco A).** Adicionado *blur* síncrono de IME/controle focado (`commitFocusedMeasureControlBlur`) antes da confirmação/autosave e antes de mutar `.value` ao trocar de etapa, `autocomplete="off"` em `#measure-notes`, carimbo estrito `data-measure-id`/`data-session-id` (fail-closed) e checagem de propriedade em `onStorageSync` e `pushActiveToSync`, eliminando duplicação de `notes` entre etapas adjacentes e vazamento de `station_mm`. Adicionada validação imediata durante a digitação (`validateStationCoordinate` + `#station-mm-warning`), campos opcionais completos do prumo (`plumbBaseHeightMm`, `plumbPositionXMm`, `plumbStartHeightMm`, `plumbEndHeightMm`) persistidos atomicamente em `onSaveMeasure` e `collectOwnedStepMetaChanges`, instrumento aderente (`session.lastInstrument`) hidratado mesmo após etapas sem chips (`electrical_function`) com sincronização de `acquisitionCriterion.instrument` em `setMeasureInstrument`, limpeza integral de metadados de adoção (`adoptionMethod`, `adoptionReason`, `adoptedValueMm`, `acquisitionCriterion`) em `discardMeasureReadings` e `auditAndRepairSession`, e isolamento de evidências fotográficas (`captureContext` invalidado em toda troca de etapa/subvista, botão `#btn-step-wide-photo` sem resetar `guideListSubview`, sincronização Prev/Next de `#photo-lightbox-bind`, merge 3-way de `widePhotos[i].stepId` em `evidencePhotoMerge.js` e reatribuição de etapa em `measurementPhotoEditor.js`).
- **Integridade de `medidas.csv`, `cad-bim.txt`, `cad-bim.json`, ZIP e `safe_mm` conservador (Bloco B).** `surveyZip.js` passa a gerar buffer contíguo único com época MS-DOS segura em `UTC−03:00` e atributo externo `0x20`; `reviewUi.js`, `src-tauri/src/lib.rs` e `AsbuildoAndroidBridge.kt` bloqueiam escrita de `0` bytes e sincronizam `MediaStore` (`"wt"` + `fd.sync()` + verificação `statSize`), com revogação de Blob URL ampliada para `60 s`. `exportCadBimJson` e `exportCadBimText` passam a popular `wall_plumbs` / `# wall_plumb_panels` e `wall_baseboards` / `# wall_baseboards_pro` também para projetos focados (`target_<projId>::plumb` e `baseboard_*`) e encerram `cad-bim.txt` com `# end_of_cad_bim`. `safe_mm` / `safe` segue `effectiveSafeMm` por papel geométrico (`clearance` → mínimo, `obstacle_extent` → máximo observado, `geometric_deviation` → maior magnitude, preservando `legacy_min_mm` no JSON), e os relatórios em texto (`relatorio.txt`, `conferencia-do-levantamento.txt`, `cad-bim.txt`) exibem explicitamente o sinal e a direção do desaprumo (`+Z` avanço / `−Z` recuo).
- **Validação de diagonais ausentes, coerência de `APROVADA PARA FABRICAÇÃO`, síntese IA em pt-BR e apresentação do PDF (Bloco C).** A regra `rectangle_diagonal_hypothesis` só dispara quando há leituras de diagonais coletadas. `createProjectSettings` preserva `clearanceSpecified: false` na reidratação, `ceiling === 'planned'` bloqueia liberação para fabricação e aprovações com `ceiling === 'unknown'`, folga `0 mm`, lista de corte vazia ou diagonais ausentes expõem escopo (`approvalScope: "as_built_envelope_for_detailing"`) e condicionantes explícitas na UI, JSON e PDF (em vez de `"Sem bloqueios ativos de liberação."`). `buildAiDiagnosticsPromptPayload`, `sanitizeAiSynthesisText` e `asbuildo-server/src/services/xai.rs` garantem síntese executiva 100% em português técnico sem chaves internas de schema. No PDF ilustrado, datas usam fuso local padronizado com offset explícito (`Início da coleta` vs. `Emissão da revisão`), `.views-stack` e o `viewBox` da elevação frontal protegem o rótulo `"Teto"` contra corte superior, o anexo metrológico omite a coluna `Incerteza est. (U95)` quando não avaliada em todas as linhas (exibindo nota explicativa) e os pontos elétricos usam numeração uniforme `"Ponto elétrico 1 — ..."`.
- Android `arm64-v8a`, `versionCode 20202` (certificado oficial `SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`).

---

### 59. Auditoria transversal de tolerâncias e correção de `Manter referência` na Revisão na v2.2.3 (05/12/2026)

- **Persistência de `"Manter referência"` e estilos em `3 · Revisar › Alertas`.** `acknowledgeReviewAlert` (`js/domain/measureField.js`) grava assinatura determinística (`alertAcknowledgedSignature` / `alertAcknowledgedAt`) em `MeasureEntry` sem sobrescrever `notes`, convertendo e reconhecendo em clique único também itens oriundos de `recollect` (`acceptSpreadMeasure`), ocultando `#review-alerts` quando zerado, sincronizando 1:1 o KPI `COM ALERTA` (`OK (ref. mantida)`) em `Medidas`, oferecendo *toast* com **Desfazer** e reativando o alerta automaticamente se leituras ou `designMm` forem alterados. O botão `"Descartar leitura"` passa a usar `ghost-danger btn-compact` (e `button.ghost` é definido em `css/styles.css`), removendo o fundo azul primário sólido da ação destrutiva.
- **Auditoria e recalibração de tolerâncias em todas as famílias de coleta.** O limite prático de alerta de desaprumo (`WALL_PLUMB_LIMIT_MM_PER_M` / `WALL_PLUMB_LIMIT_ABS_MM`) passa de `2 mm/m` / `10 mm` para **`5 mm/m` (`1:200`) e `15 mm` por pano**, preservando nota técnica informativa de compensação/arremate a partir de `> 5 mm` sem abrir falso alerta em paredes residenciais usuais (ex.: `11 mm` em `2,62 m` = `4,2 mm/m`) e corrigindo a mensagem de `audit.js` quando `H` não é informado. Portas residenciais existentes (`door_N_width < 800 mm`) deixam de disparar `out_of_reference` sem `designMm` explícito. Os diagnósticos de afunilamento (`dim_width_taper`), variação de altura (`dim_height_variation`) e planicidade 3×3 (`geo_surface_flatness`) passam a exigir `> 5 mm` (`high >= 10 mm` na malha), e o fechamento retangular de 4 paredes em `perimeter.js` adota `max(15 mm, 3 × base)` por padrão, alinhado ao piso de `15 mm` do modo Profissional e preservando intacta a separação `DG08` (`15 mm` aquisição trena vs. `5 mm` verificação legada).
- Android `arm64-v8a`, `versionCode 20203` (certificado oficial `SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`).

---

### 60. Seletor de tema Escuro/Claro/Sistema e abertura sem flash na v2.2.4 (05/12/2026)

- **Seletor `Sistema / Claro / Escuro` acessível no topo e em `Ajustes`.** Adicionado modelo de preferência `asbuildo_theme_mode_v1` (`'system' | 'light' | 'dark'`) em `js/domain/fieldPrefs.js`, botão rápido `#btn-theme-toggle` no cabeçalho (com toque `≥ 44×44 px` validado até `320 px`) e grupo segmentado acessível (`#cfg-theme-mode`, `role="radiogroup"`) em `Ajustes › Campo e tela` localizado em PT-BR/EN-US, mantendo `Modo sol` dedicado ao alto contraste + fonte `1.15rem` sob luz direta. O modo `Sistema` reage ao vivo a `prefers-color-scheme`, todas as vistas SVG seguem `isLightThemeActive()` e escolher `Escuro` ou `Sistema` limpa automaticamente eventual `Modo sol` legado.
- **Eliminação completa do flash escuro → claro no boot (Web/PWA, Android e Windows).** Adicionado bootstrap síncrono pré-pintura `js/themeBoot.js` em `<head>` (externo para CSP `script-src 'self'` e precache PWA), sincronização nativa em `MainActivity.kt` / `AsbuildoAndroidBridge.kt` (`SharedPreferences` + migração automática única de `kv_store.json`, `values/colors.xml` e `values-night/colors.xml`, fundo de janela/`WebView` e barras do sistema) e em `src-tauri/src/lib.rs` (`asbuildo_set_window_theme` + aplicação no `setup` antes do primeiro frame desktop).
- Android `arm64-v8a`, `versionCode 20204` (certificado oficial `SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`).

---

### 61. Auditoria definitiva ponta a ponta, paridade das 6 tipologias, reconciliação 3-vias de Undo e ergonomia 320px–1440px na v2.2.5 (06/12/2026)

- **Paridade completa das 6 tipologias (`room`, `wall`, `niche`, `sink`, `curtain`, `blind`) e isolamento multi-projeto no mesmo cômodo.** `openingControl.js` e `geometricIntelligence.js` unificam `LINING_HEIGHT_STATIONS` e `STONE_UNDERSIDE_STATIONS` no envelope vertical de `sink`, integram `criticalTreatmentSize` + travas de `mounting`/`ceiling` em `curtain`/`blind`, habilitam `approveSessionForFabrication` em `room` (`defaultMeasureStepsForReadiness` + guarda `envelopes.applicable`) e agrupam `obstacle_N_left`/`bottom`/`projection` em `listInterferencesFromSession`. `surveyProjects.js` e `surveyDocument.js` isolam `docRevisionState` por projeto (`surveyRevision`, `documentStatus: 'frozen'`, `fabricationApproval`, `frozenRevisionId`, `frozenSnapshot`, `documentRevisions`), eliminam o salto duplo `v1 -> v3` em `reopenSurveyRevision` e filtram `planningZones`, regras, interferências, prumos e esquadros pelo projeto ativo. `setMeasureInstrument` recalcula `finalizeTriple` ao trocar o instrumento (preservando `DG08`), `listReviewAlerts` restringe falhas bloqueantes exclusivamente a `listReviewPendencies` e `exportCadBimJson` oculta rascunhos de itens não coletados (`later`/`absent`).
- **Álgebra direcional 3-vias de tombstones e ciclo de vida de UI/Feedback.** `reconcileSessionRevision` (`js/domain/sessionReconciliation.js`) e `libraryController.persist` reconciliam tombstones (`slopeRemovedIds`, `planningZoneRemovedIds`, `ceilingPanelRemovedIds`, `proSequenceRemovedIds`, `surveyProjectRemovedIds`) via `inLocal || (!inBase && inRemote)`, restaurando fielmente ações de `Desfazer` locais sem ressuscitar cópias remotas obsoletas. `reviewUi.js` e `libraryUi.js` restauram `#copy-msg` no download ZIP pós-troca de projeto, resetam filtros/editor de fotos (`closePhotoOverlayEditors()`) na troca de projeto do mesmo cômodo e adicionam `pushSessionSnapshot` + toast `"Desfazer"` ao remover inclinações e zonas.
- **Qualidade gráfica de SVGs/PDF, contraste em 3 temas, alvos `>= 44×44 px` e paridade Rust/Mongo/Android.** `proElevationView.js` elimina todas as sobreposições de cotas/rótulos nas vistas frontal e de perfil (`0` colisões nos 7 cenários), `export.js` omite a coluna derivada `Delta` quando `hasAnyDesignMm === false`, `styles.css` reorganiza `.app-topbar` em `320px` (`0` overflow), protege `.sr-only`/`.sr-only-action` (`min-width: 0; min-height: 0`), corrige contrastes AA em `Claro`/`Modo sol` e padroniza alvos `>= 44×44 px`. No backend e apps nativos: alinhados `hydrate_session`/`lean_mirror_session` em `asbuildo-core`, incluído `js/themeBoot.js` em `pwa_builder.rs`, sincronizado `surveyProjectSchema` 1:1 entre `ensure-mongo.mjs` e `mongo_docs.rs`, e limpa `SharedPreferences("asbuildo_ui_prefs")` em `AsbuildoAndroidBridge.kt`. Regressão permanente em `test/v225-definitive-audit.test.js` e `test/v225-definitive-audit-browser.test.js`.
- Android `arm64-v8a`, `versionCode 20205` (certificado oficial `SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`).

---

### 62. Equivalência JSON sem chaves `undefined` pós-troca de instrumento e alvo SVG `<path>` na v2.2.6 (06/12/2026)

- **Eliminação de conflito fantasma entre memória (`structuredClone`) e disco (`JSON.stringify`) em `stablePhotoJson` (`P0-09`).** `stablePhotoJson` (`js/domain/photoDimensionMerge.js`) omite propriedades com valor `undefined` durante a comparação canônica 3-vias de revisões (`mergeMeasureRevisions`), e `setMeasureInstrument` (`js/domain/measureField.js`) remove `repeatRuleStatus` com `delete` ao recalcular `finalizeTriple`, preservando equivalência exata após trocar o chip de instrumento (`Trena` / `D9 Pro`) e regravar leituras (`DG08`).
- **Alvo interativo `>= 44×44 px` com `<path class="pev-hit-target">` em `proElevationView.js` (`P2-13`).** Mantém a área de toque mínima em aberturas e pontos na vista frontal interativa sem adicionar elementos `<rect>` auxiliares dentro de `[data-elevation-element]`.
- Android `arm64-v8a`, `versionCode 20206` (certificado oficial `SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`).

---

### 63. Auditoria técnica exaustiva e remediação integral (`ASB-2026-01`..`ASB-2026-28`) na v2.2.7 (07/12/2026)

- **Integridade de fabricação, metrologia conservadora, merge 3-vias e exportações (`ASB-2026-01`, `04`, `05`, `06`, `15`, `16`, `17`, `18`, `23`, `25`, `28`).** Assinatura determinística de conteúdo (`computeFabricationContentSignature` em `documentState.js`) verificada *fail-closed* e invalidação automática de congelamento em todos os mutadores de zonas, projetos, tolerâncias e cota/nota/datum (`MAX_DOCUMENT_REVISIONS = 50`); `effectiveSafeMm` conservador (`maxMm` para obstáculos, `minMm` para vãos) unificado em cota sobre foto, pia, rodapés, lista de corte, CSV/CAD e Rust; desconto de prumo no corpo rígido por `maxMagnitudeMm` e bloqueio de `reading1` quando `needsRecollect === true`; estabilidade numérica em malha de planicidade colinear; auto-sync `409 VERSION_CONFLICT` buscando `includePhoto: true` e reconciliação 3-vias granular para `ceilingPanels`, `proSequence` e `SurveyProject`; exportação DXF R12 binária `ANSI_1252` sem Mojibake, neutralização de fórmulas CSV pós-aspas, limites ZIP32 e grafo `js/domain/` 100% acíclico (`104 módulos`, `0` ciclos Tarjan SCC, zero globals de DOM).
- **Segurança Tailscale/Funnel, orçamento de memória IA, paridade MongoDB DDL v7 e OTA/BLE nativo (`ASB-2026-02`, `03`, `07`, `08`, `09`, `10`, `11`, `12`, `13`, `14`, `19`, `20`, `21`, `22`, `24`, `26`, `27`).** Restrição de `SyncAuthMode::Session` a loopback direto não-proxiado, bloqueio `403` global para `Tailscale-Funnel-Request` e isolamento de `syncToken` nativo exclusivamente em Rust (`hasSyncToken`); assinatura criptográfica `RSA-4096 PKCS#1 v1.5 SHA-256` obrigatória nos manifestos OTA Windows `.exe` (`manifest_signature`) com chave pública oficial pinada em `asbuildo-core::ota`; barreira monotônica `wipe_generation` / `nativeWipeEpoch` contra ressurreição pós-wipe; guarda monotônica pós-handshake BLE (`security_flag == 0x05`) e priorização de MAC pinado no D9 Pro; parser streaming leve no `XaiClient` + `mem_limit: 384m` + ciclo `/ack` e cota global de disco em `MeasurementPhotoJobs`; preservação de `generation`/`resultHash` em `clarifiedPhotos`, tombstones para `measurementOriginal`/`measurementImagine`, `409 Conflict` em troca de `kind` de asset, paridade 1:1 DDL v7 Rust/Node, conformidade LGPL-3.0 + precache lazy de `heic-to.js` e job `android-kotlin` no CI.
- Android `arm64-v8a`, `versionCode 20207` (certificado oficial `SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`).

---

### 64. Evolução integral UI/UX — Design System Asbuildo — Breeze, temas Escuro/Claro/Modo Sol AAA/Sistema, tela cheia S23 Ultra, cards mobile e Preview A4 PDF na v2.3.0 (07/12/2026)

- **Design System *Asbuildo — Breeze* 100% offline (`320px–1440px`, PWA Web + Tauri v2 Windows `.exe` / Android `.apk`).** Tipografia variável `Figtree` (`wght 400..800`, SIL OFL 1.1) auto-hospedada em `assets/fonts/figtree-latin*.woff2` (zero CDN externo sob CSP `default-src 'self'`), biblioteca de ícones SVG inline `js/ui/icons.js`, tokens cromáticos Breeze Dark (`#0f1419` / `#1a2332` / `#222e40` / `#1f6feb`), Breeze Light (`#f8fafc` / `#ffffff` / `#0b57d0`), **Modo Sol (Outdoor AAA Light)** (`#ffffff` / bordas `2px` / numerais tabulares ampliados) e sincronia automática com o **Sistema**, com alternância de **Tela Cheia (Full Screen)** em Tauri e navegador e respeito integral aos insets físicos `--safe-*` (ex.: recorte de câmera e barra de gestos do Samsung Galaxy S23 Ultra).
- **Fluxo completo redesenhado de `Obras e Cômodos` a `3 · Revisar` e `⚙ Ajustes`.** Topbar com indicador azul, pílula de autosave, segmented tabs em pílula (`1 · Escopo | 2 · Medir | 3 · Revisar`) e botões circulares SVG `44×44 px`; Bottom Sheets mobile (`<= 639px`) com alça de arraste e toast flutuante invertido (`Desfazer`); grade `2×3` de cards visuais de objetivo do levantamento em `1 · Escopo` sincronizada com `#survey-project-kind`; ergonomia Breeze em `2 · Medir` (toggle segmentado `Int | Ext`, destaque `[data-next-slot="true"]` na próxima leitura, anel âmbar em outlier, pílulas `Traseira | Dianteira | Tripé` + barra de aquisição `~9s` da Mileseey D9 Pro BLE e badges de 3 níveis em projetos focados); editores de foto tokenizados com safe-area; `3 · Revisar` com KPIs executivos, 4 sub-abas em pílula, **cards comparativos mobile** (`< 768px`, Projeto vs As-built vs Δ) + tabela sticky de 10 colunas (`>= 768px`) e modal de **Preview A4 do Relatório Ilustrado (`#report-preview-dialog`)** em `<iframe sandbox="">`. Regressão permanente em `test/breeze-ui-contracts-browser.test.js`.
- Android `arm64-v8a`, `versionCode 20300` (certificado oficial `SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`).

---

### 65. Auditoria técnica exaustiva da v2.3.0 e remediação integral (`ASB-2026-R2-01`..`ASB-2026-R2-24`) na v2.3.1 (08/12/2026)

- **Integridade de congelamento (`frozen`/`fab1_*`), metrologia conservadora, paridade Rust/JS e merge 3-vias (`ASB-2026-R2-01`..`04`, `12`, `13`, `23`, `24`).** Escopo exato de `planningZones` focadas em `computeFabricationContentSignature` + inclusão de `surveyScope`, `spatialSectors`, `referenceGrids`, `referencePlanes`, `pipeRuns` e metadados geométricos; rebaixamento automático de `technically_verified` sob violação de assinatura e invalidação de `docRevisionState` em todas as 6 famílias de mutadores e em `mergeSessionBodies` / `reconcileSessionRevision` (incluindo projetos irmãos inativos e merge 3-vias granular por subchave de `settings`, `datum` e `workCondition`). Alinhamento de `geometricRoleForMeasureId` (`washer_N_*`, `pro_ceiling_panel_*`, `outlet/switch_N_plate_*`, `stone_underside_*`, `basin_*`, `ceiling_*`), dedução contínua de `bbCutMm`, piso `floorTenthMm` na grade `0,1 mm`, aceitação de `roundMm` em outliers e homografia 4-cantos (`photoOverlay.js`), preservação de `planningZones` focadas em `deleteSurveyProject('whole')`, prumo Pro/focado em `planningZones`, paridade `crates/asbuildo-core` (`_sink_..._[xz]`, `level_*`, obstáculos `proo_sink_*`, `pointFunction`) e consistência transversal entre `DXF`, `CAD TXT`, `PDF A4` e `nicheReport`.
- **Orçamento de RAM `384m`, `DiskStore`, `PhotoJobManager` e hardening de API/IA (`ASB-2026-R2-08`, `14`..`16`, `19`, `21`).** Filtro `kind: { $in: ["wide", "clarified", "attachment", "legacyWide"] }` + projeção `{ assetId: 1, sha256: 1 }` + `media_download_gate` em `MongoStore::get_session_tx(..., include_photo=true)` (e eliminação de loop N+1 em `mongo-store.mjs`); iteração streaming em `--audit-mongo`, `totalRoomCount: 0` em obras esvaziadas e poda de tombstones de snapshots; validação de existência do `.json` e remoção pós-journal `.json`+`.meta` em `DiskStore`; desbloqueio da fila FIFO `PhotoJobManager` (`running + queued < max_concurrent * 2`) com reconciliação `read_record` e `replace_one`; escape `</` + limites de stream em `xaiClient.js`/`dev-server.mjs`, preservação de bucket em `SessionTokenRing` e evicção LRU em `RateLimiter`.
- **Câmera nativa Android, isolamento de épocas/wipe, BLE/OTA e UI Breeze (`ASB-2026-R2-05`..`07`, `09`..`11`, `17`, `18`, `20`, `22`).** Habilitação completa de `"Tirar foto"` no APK Android (`file_paths.xml` `<external-files-path>`, `<queries>` `IMAGE_CAPTURE`, `accept="image/*"` e limpeza de `DIRECTORY_PICTURES` em `clearPrivateCaches()`); rotação do cookie jar em `NativeHttpBridge`, retenção de `local_key` BLE exclusivamente em Rust (`NativeLocalStore` + `wipe_generation`) e guarda de época em toasts `Desfazer` e modais; trava pós-pareamento `markPaired()` em `tuyaBle.js`, `TIME2` binário, `connect_lock` + `expected_epoch` na desconexão BLE e retry GATT Android ampliado; assinatura `RSA-4096` (`manifest_signature`) também em `apk-info.json` com `EphemeralKeySet` e validação em `ota.rs`; preservação de rascunhos não salvos em `2 · Medir` e `1 · Escopo`, saída limpa do `Modo sol`, isolamento de fotos cotadas por projeto no PDF A4, restauração de foco em `.review-design-input`/`#report-preview-dialog`, safe-area `.measurement-photo-editor[open]` sem loop IME e acessibilidade/i18n `en-US`. Relatórios integrais em `docs/audit/2026-12-07-v2.3.0/` e regressão permanente em `test/audit-2026-12-07-v231-remediations.test.js`.
- Android `arm64-v8a`, `versionCode 20301` (certificado oficial `SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`).

---

### 66. Auditoria técnica, funcional e de produto da v2.3.1 e remediação integral (`AF-01`..`AF-26`) na v2.3.2 (08/12/2026)

- **Isolamento entre projetos irmãos, transferência atômica de mídia e precisão metrológica/fabricação (`AF-01`..`AF-03`, `AF-05`..`AF-11`, `AF-25`).** `transferSurveyProjectBetweenRooms` e `deleteSurveyProject` transferem/purgam fotos vinculadas por `ownerStepId`, remapeiam `target_<id>::*`, preservam assets compartilhados com fotos mantidas e isolam `photoDimensions`, `photoOverlays` e `planningZones`; `buildCutList` elimina duplo desconto de `settings.clearanceMm` quando a zona já desconta folgas, subtrai `2 × thicknessMm` em `base_tampo`, adota fundo de `6 mm` (`BACK_PANEL_THICKNESS_MM`) sem fita de borda e opera por padrão sobre `executablePlanningZones(session)`; `synthesizeProjectAxes` governa a altura útil pelo menor `minMm` entre `height`, `lining_height` e `stone_underside`; `parseUserLinear` preserva sub-milímetros `"0.500"`/`"-0.500"`, trata vírgula decimal em `m`/`cm` sob `en-US` e alerta agrupamento ambíguo `"1.500"` em `mm`; `approveSessionForFabrication` congela `frozenSnapshot` completo, preserva `surveyRevision` em edições sucessivas do mesmo rascunho reaberto e inclui `installationVerified`/`notes` em `computeFabricationContentSignature`; todas as exportações de fabricação (`Lista de corte`, `Fichas de instalação`, `CAD/BIM TXT` e `DXF R12`) estampam cabeçalho de aptidão e avisos de dispersão aceita (`spreadAccepted`); `normalizeProjectState`, `openingControl.js` (slots `null` da grade 3×3), `countFilledMeasures` (`unmeasured` + `pointFunction`) e `migrateMeasureIds` (`designMm`) mantêm paridade 1:1 entre JS e Rust.
- **Privacidade IA, sincronização idempotente 3-vias, orçamento de RAM `384m` e persistência MongoDB DDL v7 (`AF-04`, `AF-12`..`AF-14`, `AF-17`, `AF-21`, `AF-22`).** `fetchAiDiagnostics` exige consentimento explícito (`ensureAiPhotoConsent()`) e `buildAiDiagnosticsPromptPayload` anonimiza obra/ambiente/projeto por padrão; `restoreSessionSnapshot` estampa `restoredAt` para honrar `Desfazer` remoto na reconciliação 3-vias, `PUT /api/sync/sessions/:id` aceita token idempotente `clientMutationId` (cache LRU de 512 entradas em Rust e Node) e reconcilia `libraryMeta` em `409`; `tauriNativeBridge` espelha `asbuildo*` em `NativeLocalStore` com evento de erro e `leanMirrorSession` enxuga `frozenSnapshot`/`documentRevisions`; `join_and_verify_measurement_media_asset` valida dimensões diretamente nos bytes antes do encode Base64 (eliminando pico duplicado de `21,3 MiB`) e `--audit-mongo` projeta `{ dataUrl: 0 }`; `projects[].archived` persiste 1:1 em MongoDB, `DiskStore` e `sync-store.mjs`, com teto de 128 tombstones de snapshots, poda oportunista de mídia `staged` (> 24 h) e jobs terminais (> 7 d), rotação de 8 h em `SessionTokenRing` e proteção anti-DoS por cliente Tailscale em `RateLimiter`.
- **BLE D9 Pro, plataformas nativas Android/Windows, OTA RSA-4096, exportações/impressão e UX/A11y WCAG (`AF-15`, `AF-16`, `AF-18`..`AF-20`, `AF-23`, `AF-24`, `AF-26`).** Retry automático de `DEVICE_STATUS` + alerta `DP 8 != 118` (mm) + filtro anti-bounce de 280 ms e guarda de transição de 350 ms na trena BLE; varredura proativa de temporários de câmera (`sweepCameraTempFiles`), permissão `RECORD_AUDIO` no `AndroidManifest.xml`, aceitação `.heic,.heif` na galeria, suporte `image/gif` em `raster_dimensions`, espera de decode de imagens antes de `window.print()`, verificação SHA-256 de `lazyIntegrity` em `sw.js` e bloqueio de reload do SW durante captura BLE/jobs IA; verificação incondicional de `manifest_signature` RSA-4096 para `.exe` e `.apk` em `http_bridge.rs` e `ota.rs`, staging atômico `.part` no OTA Windows e regeneração automática de `artifacts/checksums.txt`; carimbo `"Croqui IA / Imagem sem escala"` e `"cota anotada (sem calibração)"` em overlays exportados, BOM UTF-8 no CSV, CP1252 + `notes` no DXF R12, barra de escala gráfica nas plantas SVG, `@media print` limpo, auto-criação do projeto focado ao tocar `Começar medição`, microcopy de campo em PT/EN, contraste WCAG AA/1.4.11 (`--control-border`, `.entity-open-pill`, `.survey-project-status[data-status='completed']`) e 100% dos alvos interativos `>= 44 px`. Regressão permanente em `test/audit-v232-remediations.test.js`.
- Android `arm64-v8a`, `versionCode 20302` (certificado oficial `SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`).

---

*Documento gerado para o projeto Asbuildo. Atualize este arquivo quando o núcleo de produto ou os contratos operacionais mudarem de forma material.*

### 67. Remediação da auditoria da v2.3.2 na v2.3.3

Consulte a [matriz ASB-01 a ASB-30](audit/REMEDIACAO-v2.3.3.md) para as mudanças por fluxo e as verificações de compatibilidade.
