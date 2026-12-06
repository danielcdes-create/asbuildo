# Guia de campo — Asbuildo

**Para quem:** quem está na obra com celular + trena (Mileseey D9 Pro e/ou trena de 5 m) — marcenaria, gesso, cortinas/persianas e interiores.  
**Manual técnico completo:** [DOCUMENTACAO.md](./DOCUMENTACAO.md).  
**PDF imprimível:** [GUIA-DE-CAMPO.pdf](./GUIA-DE-CAMPO.pdf) — gere com `npm run gen:guia-campo-pdf` (`python scripts/gen-guia-campo-pdf.py`).  
**Atualizado:** 2026-12-06 (`v2.2.5`). A coleta usa o fluxo profissional unificado (percurso de paredes no cômodo ou lista focalizada no alvo, com isolamento independente de revisão e aprovação por projeto no mesmo cômodo). O tema visual (`Sistema`, `Claro` ou `Escuro`) pode ser alternado direto no topo ou em `Ajustes`, com `Modo sol` dedicado à luz direta e abertura sem piscar de cor. Aquisição e verificação têm critérios separados; o instrumento selecionado permanece aderente entre pontos e recalcula a dispersão de coleta ao ser trocado; desvios usuais de obra (ex.: prumo até `15 mm` / `5 mm/m`) entram como referência técnica sem falso alerta de erro, e alertas confirmados em `Manter referência` ficam registrados sem alterar notas; dados conflitantes ficam pendentes; ações reversíveis na Revisão oferecem `Desfazer` imediato; documentos congelados podem abrir `Nova revisão (v2)` mantendo o histórico da revisão anterior; atualização do app preserva rascunhos em todas as abas. M02, M03 e M04 históricos preservados.

---

## 1. Hierarquia em uma frase

**Obra › Cômodo › Objectivo**: o imóvel agrupa locais físicos; cada local pode ter vários objetivos de coleta. O roteiro é configuração da coleta.

| No app | Significado | Exemplo |
|--------|-------------|---------|
| **Obra** | Imóvel do cliente | Casa Silva, Apt 302 |
| **Cômodo** | Unidade que você está medindo agora | Cozinha, Salinha, Banheiro social |
| **Projeto** | Objetivo completo ou específico no local | Nicho, parede, armário sob pia, cortina, persiana |
| **Coleta** | Percurso do cômodo, ou os campos do alvo | Paredes e ângulos; nicho, parede, pia, cortina, persiana |
| **Checklist** | Roteiro de pontos (perfil + módulos) | Essencial, Cozinha isolada, Rebaixo/gesso, Cortinas… |
| **Notas do local** | Texto livre opcional | “Janela na parede do fundo” |

Não use o **checklist** como se fosse o nome do cômodo. “Ambiente genérico” é o roteiro, não o nome da sala.

Em **Abrangência do local**, escolha **Coleta geral do imóvel** para um levantamento sem cadastrar cômodos separados. O nome desse local não é “cômodo”. Isso não combina cômodos já existentes nem fecha uma planta do imóvel. Para detalhe por ambiente, cadastre cada cômodo.

No Escopo (e no diálogo **Novo cômodo**), escolha o **objetivo** já no primeiro projeto: levantamento completo, nicho, parede, armário sob a pia, cortina ou persiana. A lista **Projetos deste local** abre, arquiva ou restaura cada alvo. **+ Novo projeto neste local** acrescenta outro. Arquivar um projeto não apaga o cômodo, a obra nem os outros projetos. Na tela Projetos, a mesma lista aparece sob o cômodo. Em parede ou nicho, o roteiro segue a intervenção: vão confirmado pede profundidade de fundo; nichos do móvel à frente da parede não pedem essa profundidade. Prumo, diagonais, grade 3×3, regularidade da superfície e nível dos apoios são refinamentos opcionais (nunca bloqueiam a aprovação; dispersão nesses itens gera alerta informativo na Revisão). O rodapé só entra se permanecer e interferir. Uma coluna até o encontro superior pede as alturas desse encontro, mesmo com o topo do painel livre. A largura guarda a altura real da estação e a altura guarda a posição horizontal. Ponto elétrico afetado pede posição, espelho e função conhecida ou não identificada. Leitura desatualizada não conta como OK, e não se aplica num item crítico não conta como feito. Sob pia acrescenta face inferior da pedra, cuba, sifão, tubulações e apoios. Cortinas/persianas incluem pé-direito, largura, vãos, obstáculos e espaço para fixação/recolhimento. Informe quantos vãos e obstáculos existem; 0 significa nenhum. Cada ponto pede três leituras reais, sem copiar valores de fotos.

**Forro:** indique não conferido, sem forro, forro sem cortineiro, cortineiro existente ou futuro. Forro existente pede altura até sua face inferior; cortineiro existente pede comprimento, largura e profundidade livres em várias posições. Valores futuros ficam nas notas como **PREVISTO**, com nova conferência após execução. Anote teto estrutural, suporte/ reforço confirmado ou desconhecido, comando/motor, energia e manutenção. Gesso não comprova capacidade de fixação. Marque instalação no vão, fora do vão ou no teto.

Fora do vão ou no teto, a largura da cortina ou persiana só existe quando os dois recolhimentos foram medidos. Um lado ausente não vira zero. Zero medido continua zero. Dentro do vão, a largura é o mínimo observado.

As fotos amplas e medidas físicas do local são compartilhadas; medidas dos alvos ficam separadas por projeto. Consulte **Medidas compartilhadas do local** e confirme após revisar. Corrigir uma leitura compartilhada pede nova conferência em outros projetos. Renomear não muda vínculos. **Arquivar** preserva os dados e deixa o cômodo, a obra e os outros projetos no lugar; **Restaurar** ou selecionar um arquivado devolve-o. JSON de sessão guarda todos os projetos; tabela de exportação usa o projeto ativo. No editor, **Associar parede ou projeto** permite calibrar a frente de um alvo usando sua largura inferior e altura à esquerda; só é válido no mesmo plano. As cotas da foto continuam estimativas.

“Cozinha + Área de Serviço” é **um** cômodo. Pé-direito e rebaixo que mudam ficam **na parede** (ou no trecho / pano de forro). Armário, persiana e gesso **ancoram** nessa parede ou vão — não crie outro cômodo para cada um. Setor (Cozinha / Área de Serviço) é opcional e **não** nasce sozinho do nome com “+”. O roteiro **Essencial** não pede isso.

---

## 2. Ritual de campo (PC, tablet e celular)

Em projetos de cortina/persiana, marque **Conferi e registrei fixação…** depois de registrar a checagem nas notas. Mudar o forro ou a montagem pede nova conferência. A revisão de projetos específicos cobra os pontos do alvo, sem exigir a planta do cômodo inteiro.

Cada passo extra na obra é um ponto de falha. O setup é **uma vez na oficina**. Na visita só o kit + os atalhos. Vale igual no tablet da oficina e no celular (WebAPK).

### 2.1 Uma vez na oficina

**PC**

1. Atalho **Asbuildo** na área de trabalho (`start-asbuildo.bat`) — abre o aplicativo nativo Windows (ou estabelece túnel seguro para a VPS / sobe o `asbuildo-server` local com logs visíveis).
2. No `.env` do servidor: `ASBUILDO_SYNC_TOKEN` (≥ 16) e `MONGO_URI` (database `asbuildo`). Se for usar IA: `XAI_API_KEY`.
3. Tailscale na **mesma conta** do tablet/celular.

**Tablet e celular (mesmo ritual)**

1. Tailscale na mesma conta, ligado.
2. Instale o **APK Android nativo** (`asbuildo-arm64.apk`) ou abra o Chrome na URL Tailscale HTTPS (`https://seu-servidor.tailnet.ts.net` — **não** `http://192.168.x.x`) e instale o app (WebAPK). Origem nova = reinstalar o WebAPK.
3. Na URL HTTPS do Tailscale Serve a identidade da conta autentica a sincronização automaticamente; em LAN tradicional ou se solicitado em **⚙ Ajustes → Sincronização**, informe o token **uma vez** (fica gravado neste aparelho).

Fallback sem Tailscale (laboratório, não é obra): cabo + `adb reverse tcp:5173 tcp:5173` e `http://localhost:5173` no Chrome.

### 2.2 Toda visita

1. Kit: bateria, calçado antiderrapante, fita crepe, D9 Pro + trena 5 m.
2. PC: atalho **Asbuildo** (janela visível: Mongo + Tailscale + “D-S5 sync LAN ligado”). Não feche.
3. Tablet/celular: ícone **Asbuildo**. Token já no campo; o app sincroniza **sozinho** com o Atlas.
4. Se for usar **📡 Trena**: encerre o Smart Life e desconecte a trena dos outros aparelhos; mantenha o Bluetooth ligado no aparelho que usará o Asbuildo. A trena aceita uma conexão por vez.

Não reinstale o PWA, não cole o token, não digite URL.

### 2.3 Na obra, dois aparelhos

Com o PC no atalho e o WebAPK aberto o sync é **automático** (sobe ao gravar, baixa o que falta na Home). Botões **Enviar** / **Puxar** só para forçar — ver §3.6. Sem o token no `.env` do PC, cada aparelho fica isolado.

---

## 3. Fluxo na obra (ordem recomendada)

### 3.1 Abrir a Home

- Toque **Asbuildo** (logo) ou o breadcrumb **Obra › Cômodo › Projeto** no topo.
- Tela: **Projetos e cômodos**.

### 3.2 Criar obra e cômodo

1. **+ Nova obra** → nome (ex.: Casa Silva) → Continuar.
2. No diálogo **Novo cômodo**:
   - obra (já preenchida ou avulso),  
   - **nome do cômodo** (obrigatório — chips Cozinha/Banheiro/…),  
   - **primeiro projeto** (opcional: levantamento completo, nicho, parede, armário sob a pia, cortina ou persiana).  
3. **Criar cômodo**. O diálogo não pede modo de coleta.

Cancelar esse primeiro cômodo (Escape ou Cancelar) apaga só a obra que acabou de ser nomeada, e só se ela ainda não tem cômodo. Uma obra vazia que já estava na biblioteca, aberta pelo botão Cômodo, permanece. Obra que já tem cômodo também permanece; a exclusão explícita só remove a obra quando ela está vazia.

Sem obra: **+ Novo cômodo** / “Cômodo avulso” na empty state.

### 3.3 Escopo (aba 1)

Duas faixas. A aberta é **Obrigatório para medir**; o resto fica em **Ajustar depois**, fechado e abaixo do botão principal.

**Obrigatório para medir** — quatro níveis, do macro para o detalhe:

1. **Responsável** — texto no topo, preenchido com o nome guardado neste aparelho. Não é um campo vazio a cada levantamento.
2. **Obra** — toque a obra recente (ou Avulso). O breadcrumb acompanha a escolha.
3. **Abrangência** — **Cômodo isolado** ou **Imóvel inteiro** (coleta geral do imóvel; o rótulo do nome não diz “cômodo”). No cômodo isolado, nomeie o local ou use Suíte, Cozinha, Fachada.
4. **Projetos deste local** — escolha o objetivo ao criar o projeto no cômodo (**Levantamento completo**, **Parede ou trecho**, **Nicho**, **Armário sob a pia**, **Cortina** ou **Persiana**). Essa escolha prepara o trabalho e não confirma vão arquitetônico por conta própria. No imóvel (`Coleta geral do imóvel`), os cômodos já salvos permanecem separados; nada é mesclado nem apagado automaticamente.

**Fotos amplas** (1–5, anti-horário desde a entrada) — **obrigatório** para começar a medir. O botão principal é **Tirar foto**. Use **← / →** para corrigir a ordem. Toque a miniatura para ampliar; use **⋯** para editar, organizar ou excluir. O editor mantém o arquivo original e salva ajustes/vetores separadamente. Vale no Escopo e na coleta.

O CTA **Continuar a medir** fica fixo na base da tela. Sem nome do local e sem foto, ele não abre o guia.

**Ajustar depois** (fechado): notas do local, documento do levantamento (a espessura do piso só entra depois de contrapiso; o que ainda vai mudar são pílulas; obstáculos usam − e +), organizar a coleta (itens complementares) e sugestões pelas fotos / roteiros personalizados. Módulos avançados começam recolhidos; na coleta dá para adicionar o que aparecer.

O croqui da convenção P1…N é um exemplo da numeração. A planta usa as paredes coletadas.

### 3.4 Medir (aba 2)

- Percorra o cômodo. “+ Primeira parede” no batente da entrada; a coleta do comprimento abre no topo. Depois de cada trecho o app pergunta se tem porta/janela **nesta parede** e se o próximo trecho vira **à esquerda ou à direita**. Se o cômodo **não fecha** (cozinha em U integrada à sala, L, vão para outro ambiente), toque **Ambiente aberto** — o vão até a entrada não é parede. A planta e a elevação crescem na hora.
- Pontos fora do percurso ficam na lista. Toque o ponto; a coleta abre no topo. **Confirmar** (ou Próxima da lista) abre o próximo. “+ Adicionar elemento” se faltar algo. Três leituras ou **N/A**. Pilar, viga e eletros só se existirem (“Não tem” some o pedido). Parede avulsa, nicho, pia, cortina e persiana medem o próprio alvo, sem exigir o perímetro do cômodo.
- **Rebaixo nesta parede:** início, fim, queda, profundidade e, em seguida, os quatro cantos da face inferior. O contador começa em **1 de 8**. Depois da oitava cota a parede volta, o cartão do rebaixo aparece e **Janela nesta parede** fica visível.
- **Tomada, interruptor e registro:** a fila automática é só X, Y e Z. Largura, altura e profundidade continuam no item e entram ao tocar **Medir tamanho**. Confirmado o Z, o guia volta à parede e a elevação desenha o ponto.
- Páginas e coletas começam **no topo**, sem abrir o teclado automaticamente. Salvar ou atualizar a mesma tela mantém sua posição. Atalhos abrem no início da seção escolhida. Ajuda, diálogos e fotos também reabrem no início do conteúdo.
- Em **Fotos desta etapa**, toque no **i** para a **Foto recomendada**: vistas conforme o item e cobertura ausente, parcial ou atingida. A recomendação ajuda a documentar; não aprova a medida nem avalia nitidez.
- Câmera/galeria vinculam a foto à etapa aberta e usam o título da etapa como legenda. Em **NÃO MEDIDO** ou restrição da pia, a referência da foto pode ser preenchida automaticamente; confira o texto antes de registrar.
- Abra a miniatura para editar. **Mão, Pino, Seta, Cota, Caixa, Texto e Traço** ficam numa barra horizontal no celular. **Adicionar cota** vincula uma medida **já validada** (3 leituras confirmadas) do projeto ativo — nicho, parede, pia, cortina, persiana — e das demais medidas lineares do cômodo; o número não sai dos pixels. Na mesma foto dá para colocar quantas cotas quiser; **Excluir cota** tira só a selecionada, sem apagar a medida nem a foto. Cada fundo (original ou croqui) mantém sua própria posição. Se o download no celular não começar, use **Toque para guardar**.
- **Calibrar rodapé** usa dois cantos e apenas a linha X. **Calibrar parede · 4 cantos** exige largura e altura já medidas e calcula o plano X/Y. As posições são estimativas fotográficas pendentes de conferência; nunca preenchem as três leituras.
- Original/croqui podem ser vistos separados, sobrepostos ou lado a lado. O alinhamento usa quatro pares tocados ou calibrações válidas da mesma parede. Lente ultra-wide e tons HDR são ajustes manuais; não recuperam detalhe perdido.
- **Voltar ao original** retorna ao nível zero persistente de edição. Preserva o arquivo original e favorita/capa/exclusão de sync. **Desfazer/Refazer** trata o histórico da abertura atual, inclusive o reinício enquanto o editor continua aberto.
- Em cada ponto numérico: **3 leituras** (ou **N/A** se não existir).
- **Pé-direito, comprimento de parede, vãos:** as 3 leituras são **3 pontos distintos** (extremos da corrida + meio, ou 3 alturas na mesma parede). Não dispare 3 vezes no mesmo lugar. A variação da obra é dado — o móvel precisa caber no **mínimo**. Recoleta só se um valor estiver absurdo (viga, furo).
- Tomada, offset, espessura, **diagonal do vão**: 3 leituras **no mesmo ponto** (pega erro de mira). Diagonais 1 e 2 da porta/janela/corrida são **opcionais** — prova de esquadro do vão, não substituem as diagonais do ambiente. No Essencial o app não pede; nos outros roteiros, N/A se não for medir.
- Instrumento: D9 Pro vs trena 5 m muda a tolerância de spread (só no modo repetição).
- Spread alto no mesmo ponto: reconverja **ou** “Aceitar assim mesmo” (fica ressalva nos exports).
- Opcional: **🎤 Falar leitura** (Chrome). Confirme o mm na tela antes de gravar. O áudio vai à nuvem Google — o app pede consentimento. Textos de sistema e reconhecimento de voz seguem o locale **pt-BR** ou **en-US**; nomes e notas permanecem como foram escritos.
- **Critérios distintos:** coleta com trena de mão pode ser aceita com tolerância de aquisição de 15 mm; a verificação técnica de repetição mantém o critério legado de 5 mm. A Revisão explica o bloqueio quando a coleta está OK e a verificação falhou.
- **Atualizar o app:** salve as coletas e feche os editores em todas as abas. Uma aba com trio parcial, gravação pendente ou erro de armazenamento adia a atualização. Mídia pendente continua identificada; metadados sincronizados não garantem foto disponível.
- Opcional: **📡 Trena** conecta a D9 Pro (no seletor, **TY**; unidade ensaiada: **DC:23:52:71:90:FF**). O botão físico MEASURE preenche a próxima leitura vazia. No perfil compatível, abra **Medir com a D9 Pro pelo app**, confira a referência no visor, apoie a trena e toque **Medir pelo app**: a aquisição leva cerca de 9 segundos. Cada ponto exige novo preparo/toque. O indicador acompanha o ciclo. As orientações ficam em **Como medir com a trena**.
- **Preparação e segurança** aparece antes da coleta. Tipo de medição, estado do piso e notas de origem ficam no **Escopo**. Ajuda adicional fica em “i” ou frases clicáveis. Pendências têm fonte vermelha e, em projetos focados, chips e grupos com pendência ou restrição técnica destacam a borda em vermelho; os grupos da tela de medição abrem recolhidos por padrão. Paredes, piso, rodapé, gesso e instalações mantêm suas próprias cores nos desenhos.
- **Valor calculado** é a prévia das leituras. Ao abrir a câmera, galeria ou editor, trios completos passam pelo salvamento/validação. A mensagem **Foto salva** confirma a foto; a disponibilidade da cota depende da medida atual. O croqui gerado por xAI é apoio visual e deve ser conferido; não fornece medidas pela escala da imagem.
- **Resíduo da grade:** as distâncias da grade 3×3 continuam com o pico a pico cru. Quando há plano, a revisão mostra o resíduo (máximo para fora, máximo para dentro e pico a pico dos resíduos). Isso não é o prumo da parede. O “i” da etapa explica; a coleta não pede coeficientes.
- **Grau A–D** só aparece com incerteza combinada de um modelo nomeado já avaliado (até 3 mm A, até 5 mm B, até 10 mm C, acima disso D). Sem modelo, o texto continua “incerteza não avaliada”. A confiança da sugestão por foto não dá grau.
- **Área varrida pela folha:** com sentido para dentro ou para fora e largura adotada, o giro de 90° publica π r² / 4. De correr e sentido indeterminado não publicam área. A explicação fica no “i” do sentido de abertura.
- **Cantos da face inferior do rebaixo:** até quatro alturas, uma por canto. O mínimo e o máximo usam só os cantos medidos. Canto ausente não vira zero e a altura única do rebaixo não é copiada. Não mudam o corpo rígido do nicho.

### 3.5 Revisão (aba 3)

Quatro grupos: **Conferência**, **Desenhos**, **Medidas**, **Exportar**. Só o grupo aberto é o conteúdo principal.

Comece por **Pendências**, **Alertas** e **Cobertura fotográfica** (Conferência). Todas as seções da aba **3 · Revisar** (**Pendências**, **Alertas**, **Cobertura fotográfica** e seus subgrupos, **Envelopes geométricos e suficiência**, **Achados e recomendações técnicas**, **O que falta (checklist)**, **O que falta para planejar (ofício)**, bem como os blocos de **Desenhos**, **Medidas** e **Exportar**) abrem recolhidas por padrão exibindo contador e resumo no cabeçalho; toque no título para abrir ou recolher, no botão **i** para ver a ajuda sem abrir a seção e numa linha para voltar à coleta. Os atalhos **Ir à medida →** dos bloqueios levam direto à etapa correspondente (inclusive datum em projetos focados). A cobertura organiza evidências e não valida a geometria.

Na completude de ofício, **Falta** (vermelho) é só o obrigatório; **Atenção** (amarelo) é recomendável no catálogo do cômodo. Em parede ou nicho, o recomendável vazio — diagonais de esquadro e a terceira estação de amostragem — aparece como **Recomendável**. Recomendações não bloqueiam a coleta de campo.

No grupo **Desenhos**: planta 2D à escala, vista frontal (comprimento × altura) e vista de perfil (altura × profundidade Z). Vale no levantamento completo e em projeto focado (nicho, parede, pia, cortina, persiana). Com 1 parede ou recorte já medido, o desenho mostra essa geometria; empty só se faltar o eixo daquela vista. Porta ou janela sem parede anfitriã não é posicionada — o app não inventa essa hospedagem nem milímetros. Uma cadeia partida não assume junta na origem (M04 fechado): se só as paredes 1 e 4 foram medidas, a parede 4 não sai do mesmo canto da parede 1. No celular as quatro abas cabem na largura e os desenhos mantêm a proporção.

Depois confira a tabela, **esquadro dos vãos**, desníveis, export, relatório ilustrado e backup. O painel **Esquadro dos vãos** compara D1 e D2 da porta/janela/corrida (aviso se diferirem mais de 15 mm).

### 3.6 Sync (Atlas)

Cada aparelho trabalha offline: índice/corpo da sessão ficam no `localStorage` e os originais/assets das fotos de medição no IndexedDB (ou no armazenamento atômico nativo nos apps Tauri). Quando alcança `https://….ts.net`, o WebAPK ou app nativo **sincroniza sozinho com o Atlas**: sobe o cômodo ao gravar e baixa o que falta na Home (ou ao voltar online). Também sobe/baixa snapshots da Central e perfis personalizados. Chaves da trena, token local e consentimentos **não** vão ao Mongo.

1. Servidor ativo (VPS na tailnet ou PC no atalho **Asbuildo** com `MONGO_URI`).
2. Tablet/celular: ícone **Asbuildo**; status **Online — … no Atlas** (controle manual em **⚙ Ajustes → Sincronização**).
3. Botões **Enviar** / **Puxar** só se quiser forçar (fotos: marque a opção).

O cliente **não** fala direto com o Mongo — só o `asbuildo-server` (no PC ou na VPS). Offline, o cômodo fica no aparelho e sobe na próxima vez. Mesclar (botão) usa a mesma regra do import de arquivo. Dois aparelhos no **mesmo** cômodo: confira as pendências de sincronização. Fotos cotadas e aquisições têm revisão e reconciliação; conflitos de leituras preservam as séries para escolha, sem combinar amostras incompatíveis. Sem `MONGO_URI`, o servidor local grava em `.asbuildo-data/` (gitignored).

Análise de IA no celular (URL `https://….ts.net` via Tailscale Serve) usa a sessão autenticada da própria tailnet (`Tailscale-User-Login` + cookie `HttpOnly`, ou o token de Sync em `⚙ Ajustes → Sincronização` fora do Tailscale Serve). No PC (`localhost`) a IA também opera com o cookie da sessão local.

---

## 4. Como a coleta anda

O levantamento do cômodo percorre paredes e ângulos reais. O ambiente pode fechar ou ficar aberto (U, L, integrado). Pontos fora do percurso ficam na lista, com três leituras ou N/A. Parede avulsa, nicho, pia, cortina e persiana medem o próprio alvo, sem exigir o perímetro do cômodo. Uma sessão antiga abre neste mesmo fluxo; as medidas já gravadas permanecem e o app não inventa paredes nem milímetros.

---

## 5. Convenção de numeração (não negociar)

A ordem das paredes é a do percurso que você inserir (ângulos reais).

1. **Origem:** batente interno da porta de entrada (ou canto marcado com fita).
2. **Planta:** perímetro **anti-horário** → Parede 1, Porta 1, Janela 1…
3. **Vertical:** alturas do **NPA** (piso acabado) para cima.
4. **Horizontal:** faces acabadas.
5. **Int / Ext:** padrão **Int** (dentro); Ext só se o projeto pedir fachada.
6. **3 leituras** por ponto (ou N/A — não invente zero). Pé-direito/parede/vão: 3 **pontos distintos**. Tomada/offset: o mesmo lugar.

No Escopo e na etapa **Convenção de levantamento** do guia, o croqui SVG mostra P1…N e a seta anti-horária.

---

## 6. Glossário rápido de campo

| Termo | Significado |
|-------|-------------|
| **NPA** | Nível do piso acabado — zero vertical |
| **Int / Ext** | Face interna vs externa (Lint/Lext, Cint/Cext…) |
| **Par no piso** | 2 pontos no chão + distância L (se o piso “anda”) |
| **Parede p/ prumo** | Trecho se a parede “cai” (Δx, H) — não é pano de prato |
| **Vãos cortina** | Cortina/persiana/rolo — **não** substitui o módulo Porta |
| **Esquadro do vão** | Diagonais 1 e 2 da porta/janela/corrida; aviso se \|D1−D2\| > 15 mm. **Não** substitui as diagonais do ambiente |
| **As-built** | Valor de registro (média ou mediana se outlier) |
| **Seguro** | Campo legado `safeMm` = mínimo das 3 leituras. Na confirmação, na revisão e na ajuda, a ocupação mostra o máximo observado ao lado desse mínimo. Isso inclui corpo e projeção da coifa, corpo da geladeira, largura externa do quadro, dimensão externa da cuba e espessura de arremate da porta, da janela e do guarda-corpo (M02 e M03 fechados). O vão do fogão continua no mínimo. O mínimo não é o encaixe de toda medida. Relatório: “não usar o mínimo” também quando a ocupação está em recoleta, sem adoptar valor |
| **Spread** | Máx − mín. No mesmo ponto: se alto → recoleta ou “Aceitar assim mesmo”. Em 3 pontos distintos (pé-direito, parede): variação da obra; o mínimo é o que o móvel precisa caber |
| **Anotar / editar** | Camada vetorial e ajustes reversíveis sobre uma base preservada; Exportar PNG cria a cópia visível |
| **Voltar ao original** | Zera enquadramento, lente/tons, alinhamento, calibração e marcas; mantém o arquivo original e a organização |
| **Excluir** | Remove a evidência escolhida; ao excluir um original com croquis, o app pergunta se mantém ou exclui os filhos |

---

## 7. Checklist de 2 minutos (fim da visita)

- [ ] Todos os cômodos da obra criados e nomeados
- [ ] Fotos amplas ordenadas no Escopo e cobertura fotográfica revisada nos pontos críticos
- [ ] Sem pontos presos em recoleta sem ressalva
- [ ] Se o esquadro da folha/módulo importa: diagonais 1 e 2 do vão (ou N/A)
- [ ] Planta, frontal e perfil no grupo Desenhos (também em projeto focado)
- [ ] Export ou **backup da biblioteca** baixado (não vive só no browser)
- [ ] Se usou dois aparelhos: Home mostra **Online — … no Atlas** (token já no aparelho; PC no atalho)

---

## 8. Onde achar ajuda no app

- Logo **Asbuildo** / breadcrumb → Home
- **?** → drawer de ajuda / glossário
- **i** ao lado dos rótulos, em **todas** as telas → a dica só aparece se você tocar; não há parágrafo de ajuda solto
- Ajustes (**⚙**) → unidade, precisão, modo sol, privacidade, recuperação, glossário

Voltar ao [índice](./README.md) · [DOCUMENTACAO.md](./DOCUMENTACAO.md).
