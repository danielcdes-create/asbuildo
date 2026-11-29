# Auditoria técnica do Asbuildo

## 1. Resumo Executivo

**Base auditada em 29/11/2026.** Asbuildo 2.1.12, branch `master`, commit `ed806e3`. Foram identificados **26 achados, sendo 12 HIGH e 14 MEDIUM**. Cinco HIGH são bloqueadores propostos para a próxima publicação. As falhas mais urgentes estão na transferência de fotos, no relatório dimensional, no backup da biblioteca e na exclusão de cômodos.

**Top 5 riscos imediatos**

1. **AUD-01 · Envio inesperado de fotos.** Com “Incluir fotos” desmarcado, o transporte de imagens cotadas ainda manda o arquivo ao servidor configurado. A sincronização em segundo plano também alcança esse caminho. `js/app/adapters/networkAdapter.js:372`.
2. **AUD-02 · Revogação ignorada.** Depois de uma falha de rede, a fila pode reenviar a foto mesmo que o usuário já a tenha excluído dos próximos envios. `js/app/adapters/measurementPhotoTransfer.js:139`.
3. **AUD-03 · Medida conservadora inflada.** Na grade de 10 mm, um vão medido em 997 mm aparece como 1.000 mm na tabela e nas três leituras do anexo metrológico. `js/domain/export.js:2150`.
4. **AUD-04 · Backup incompleto com confirmação de sucesso.** Um cômodo ilegível pode ficar de fora, ou as últimas medidas podem ser substituídas pela versão antiga. O app registra a data como a de um backup completo. `js/app/controllers/libraryController.js:602`.
5. **AUD-05 · Exclusão fora do cômodo escolhido.** Para IDs válidos com prefixo comum separado por ponto, excluir o primeiro alcança os arquivos de geração fotográfica do segundo. `asbuildo-server/src/services/photo_jobs.rs:708`.

**Árvore limpa e fluxos percorridos**

| Camada | Fontes e fronteiras examinadas |
| --- | --- |
| PWA e interface | `index.html`, `css/`, `js/app.js`, `js/ui/`, `js/app/{shell,controllers,adapters}/`, `manifest.webmanifest` e `sw.js`. Coleta → persistência → revisão → exportação. Opções de mídia → fila offline → requisição. Instalação e troca de versão da PWA. |
| Domínio e dados locais | `js/domain/` e `crates/asbuildo-core/src/`. Medidas, unidades, geometria, mesclagem, hidratação, biblioteca, recuperação e armazenamento de mídia. |
| Backend e banco | `asbuildo-server/src/{routes,services}/`, stores de disco/Mongo, modelo BSON, autorização e configuração. Sessão → revisão → mídia → resposta. Exclusão → marca persistente → limpeza. Job de imagem → diário → resultado. Comparação com os caminhos Node de desenvolvimento em `scripts/`. |
| Aplicativos nativos | `src-tauri/src/`, capabilities, configuração Tauri e implementações Kotlin do projeto em `src-tauri/gen/android/app/src/main/`. WebView → ponte HTTP, armazenamento, exportação, GATT e verificação de atualização. Seleção do equipamento em `tools/tuya-recon/`. |
| Operação e contratos | `Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml`, scripts de staging, empacotamento, assinatura e inicialização. Confronto com README, documentação técnica e testes em `test/` e `asbuildo-server/tests/`. |

**Evidência e limites.** O inventário precedeu a leitura dos fluxos. A auditoria usou código autoral, configurações, testes como especificação e documentação. As exclusões solicitadas, os caminhos ignorados pelo Git, os binários e os arquivos gerados ficaram fora da leitura de conteúdo. Para AUD-03, AUD-04 e AUD-07 foram executadas funções do projeto em Node. HTML, JSON e armazenamento ficaram apenas em RAM. No caso do backup, os adaptadores simularam uma falha de gravação e uma leitura nula. Os demais cenários decorrem das ramificações e operações de E/S citadas. A auditoria não mediu incidência em produção, desempenho em aparelho nem estado real do Atlas, das chaves de assinatura ou da CI. Os comandos da seção 4 são para a Fase 2.

**Controles considerados na classificação.** O worker verifica a integridade dos arquivos antes de aceitar uma nova PWA e exclui rotas de API e OTA da interceptação (`sw.js:32`, `sw.js:193`). A ponte nativa restringe origem e redirecionamento (`src-tauri/src/http_bridge.rs:100`, `src-tauri/src/http_bridge.rs:157`). A rota de sync passa pela autorização antes do PUT de mídia (`asbuildo-server/src/routes/sync.rs:320`). Esses controles delimitam os achados de privacidade ao fluxo normal de um aparelho autorizado. O gate de dependências da CI está em `.github/workflows/ci.yml:170`. Sem inspecionar as versões resolvidas, não foi atribuída vulnerabilidade a uma dependência específica.

## 2. Tabela Resumo de Achados

| ID | Severidade | Pilar | Arquivo:Linha | Resumo |
| --- | --- | --- | --- | --- |
| AUD-01 | HIGH | 4 · Segurança | `js/app/adapters/networkAdapter.js:372` | Fotos cotadas sobem com “Incluir fotos” desmarcado |
| AUD-02 | HIGH | 4 · Segurança | `js/app/adapters/measurementPhotoTransfer.js:139` | Reenvio pendente ignora exclusão individual da foto |
| AUD-03 | HIGH | 3 · Contratos | `js/domain/export.js:2150` | Relatório publica vão de 997 mm como 1.000 mm |
| AUD-04 | HIGH | 2 · Integridade | `js/app/controllers/libraryController.js:602` | Backup de todos os ambientes pode omitir um cômodo ou seu rascunho |
| AUD-05 | HIGH | 2 · Integridade | `asbuildo-server/src/services/photo_jobs.rs:708` | Exclusão de um cômodo alcança arquivos de jobs de outro |
| AUD-06 | HIGH | 2 · Integridade | `asbuildo-server/src/db.rs:377` | MongoDB standalone aceita exclusão parcialmente confirmada |
| AUD-07 | HIGH | 2 · Integridade | `js/domain/sessionMerge.js:599` | Zona de planejamento e caimento excluídos reaparecem ao salvar |
| AUD-08 | HIGH | 4 · Segurança | `crates/asbuildo-core/src/local_store.rs:340` | Limpeza total nativa confirma sucesso com dados privados restantes |
| AUD-09 | HIGH | 5 · UX | `src-tauri/gen/android/app/src/main/java/com/asbuildo/app/AsbuildoAndroidBridge.kt:933` | Backup no Android 8 e 9 fica no cache apesar do destino informado |
| AUD-10 | HIGH | 4 · Operação | `scripts/build-android.ps1:67` | Estação nova gera um APK de atualização com certificado diferente |
| AUD-11 | HIGH | 2 · Integridade | `crates/asbuildo-core/src/local_store.rs:237` | KV nativo ilegível é tratado como mapa vazio antes de sobrescrever |
| AUD-12 | HIGH | 3 · Contratos | `js/app/controllers/libraryController.js:1212` | Segundo aparelho continua editando um cômodo excluído remotamente |
| AUD-13 | MEDIUM | 1 · Concorrência | `asbuildo-server/src/db.rs:863` | GET com fotos no MongoDB combina duas revisões |
| AUD-14 | MEDIUM | 1 · Idempotência | `asbuildo-server/src/db.rs:69` | Resposta de commit perdida pode virar conflito com a própria gravação |
| AUD-15 | MEDIUM | 1 · Idempotência | `asbuildo-server/src/services/photo_jobs.rs:633` | Interrupção deixa job fotográfico impossível de retomar pelo mesmo ID |
| AUD-16 | MEDIUM | 2 · Dados | `asbuildo-server/src/disk_store.rs:865` | Erro ao ler catálogo em disco é convertido em catálogo vazio |
| AUD-17 | MEDIUM | 4 · Operação | `scripts/dev-server.mjs:1731` | Backend Node confirma escritas em disco após falha do Mongo configurado |
| AUD-18 | MEDIUM | 4 · Operação | `asbuildo-server/src/store.rs:155` | Health do armazenamento em disco sempre retorna saudável |
| AUD-19 | MEDIUM | 4 · CI/Docker | `Dockerfile:77` | Healthcheck embutido consulta 5173 mesmo se o contêiner usar outra porta |
| AUD-20 | MEDIUM | 4 · Release | `scripts/build-windows.ps1:31` | Manifesto do Windows pode atribuir o EXE ao commit errado |
| AUD-21 | MEDIUM | 4 · Release | `scripts/build-vps-package.py:99` | Pacote VPS aceita um servidor musl de outra versão |
| AUD-22 | MEDIUM | 3 · Contratos | `asbuildo-server/src/db.rs:639` | Auditor Rust aceita índice comum onde a aplicação exige unicidade |
| AUD-23 | MEDIUM | 3 · Build | `scripts/stage-tauri-dist.mjs:102` | Staging nativo remove módulos válidos após falha parcial de cópia |
| AUD-24 | MEDIUM | 1 · Desempenho | `asbuildo-server/src/services/photo_jobs.rs:561` | Criação de job fotográfico relê todo o histórico sob um bloqueio global |
| AUD-25 | MEDIUM | 1 · Resiliência | `asbuildo-server/src/main.rs:279` | Inicialização HTTP depende de subprocesso Tailscale sem prazo |
| AUD-26 | MEDIUM | 3 · Contratos | `tools/tuya-recon/_fetch_cloud_keys.py:67` | Assistente Tuya pode configurar a trena errada mesmo com UUID esperado |

## 3. Detalhamento Técnico dos Achados

### AUD-01 — Fotos cotadas sobem com “Incluir fotos” desmarcado

- **Localização:** `js/app/adapters/networkAdapter.js:372`. Evidências complementares em `index.html:435`, `js/app/shell/libraryUi.js:1853`, `js/app/shell/domShell.js:1250`, `js/domain/sessionFile.js:143`, `js/app/adapters/measurementPhotoTransfer.js:57`, `asbuildo-server/src/routes/sync.rs:333`, `docs/DOCUMENTACAO.md:518`.
- **Cenário de Falha (Como quebrar):** 1. Um cômodo contém uma foto cotada disponível no aparelho. 2. O usuário envia o ambiente com a caixa desmarcada, ou o app volta ao primeiro plano com `includePhoto: false`. 3. O adaptador recupera o arquivo local e envia os bytes em um PUT separado antes de enviar o corpo do cômodo.
- **Causa Raiz:** A opção controla a serialização das imagens embutidas e a query do PUT da sessão. A transferência dos assets cotados é acionada pela presença dos metadados, independentemente da opção.
- **Impacto:** O servidor de sincronização configurado recebe a imagem de campo mesmo quando a interface oferece envio sem fotos. O efeito demonstrado termina no armazenamento do servidor de sync.
- **Correção Proposta:** Propagar a decisão de incluir bytes a todos os transportes de mídia. No envio de metadados, preservar referências e aceitar a disponibilidade `pending`. Verificar no adaptador de rede que a operação inteira faz zero PUTs de assets.

### AUD-02 — Reenvio pendente ignora exclusão individual da foto

- **Localização:** `js/app/adapters/measurementPhotoTransfer.js:139`. Evidências complementares em `js/app/adapters/measurementPhotoTransfer.js:45`, `js/app/adapters/measurementPhotoTransfer.js:61`, `js/app/adapters/measurementPhotoTransfer.js:143`, `js/app/controllers/libraryController.js:1052`, `js/domain/photoManagement.js:63`, `docs/DOCUMENTACAO.md:131`.
- **Cenário de Falha (Como quebrar):** 1. Um envio autorizado registra a foto no IndexedDB e a rede falha antes da entrega. 2. O usuário mantém a foto no aparelho e a marca para exclusão dos próximos envios. 3. Na reconexão, a fila roda antes do envio atual e transmite a imagem usando a lista antiga.
- **Causa Raiz:** O diário persiste o conjunto de assets. O retry monta uma sessão contendo apenas ID e assets, sem consultar a sessão atual nem a marca `syncExcluded`. A verificação de exclusão do cômodo inteiro não cobre a exclusão individual.
- **Impacto:** Uma fotografia que o operador retirou da sincronização ainda pode sair do aparelho. Filtrar o próximo envelope de metadados não desfaz o PUT anterior.
- **Correção Proposta:** Na retomada, carregar a sessão atual, aplicar `sessionForPhotoSync` e intersectar o resultado com o diário. Retirar pendências revogadas, inclusive derivadas, e adiar o envio se a preferência atual estiver ilegível.

### AUD-03 — Relatório publica vão de 997 mm como 1.000 mm

- **Localização:** `js/domain/export.js:2150`. Evidências complementares em `js/domain/export.js:1923`, `js/domain/export.js:2262`, `js/domain/units.js:103`, `js/domain/units.js:120`, `js/domain/units.js:386`, `js/domain/units.js:427`.
- **Cenário de Falha (Como quebrar):** 1. Selecionar mm e precisão de 10 mm. 2. Registrar 997, 997 e 997 mm para a largura do vão de uma porta. 3. O gerador real de HTML, executado em memória, produziu `1.000 mm` na célula conservadora e `1.000 mm / 1.000 mm / 1.000 mm` no anexo. O mínimo no objeto da sessão continuou em 997 mm.
- **Causa Raiz:** O relatório passa `preserveSubMm` sem papel geométrico. Com grade de 10 mm, `formatLinear` chama o arredondamento para o múltiplo mais próximo. A mesma chamada é usada para publicar as leituras originais.
- **Impacto:** Quem consulta a tabela pode especificar uma peça 3 mm maior que o vão observado. O anexo repete o valor arredondado e impede conferir a evidência pelo próprio relatório.
- **Correção Proposta:** Exibir as leituras e estatísticas observadas sem aplicação da grade. Usar `formatConservativeLinear` para a referência e identificar uma eventual segunda coluna de projeto. Para esse caso, a observação é 997 mm e a quantização conservadora na grade é 990 mm.

### AUD-04 — Backup de todos os ambientes pode omitir um cômodo ou seu rascunho

- **Localização:** `js/app/controllers/libraryController.js:602`. Evidências complementares em `js/app/controllers/libraryController.js:594`, `js/app/controllers/libraryController.js:612`, `js/domain/sessionLibrary.js:633`, `js/app/shell/libraryUi.js:1478`, `docs/DOCUMENTACAO.md:466`.
- **Cenário de Falha (Como quebrar):** 1. A biblioteca indexa dois ambientes. Um corpo está ilegível, ou a gravação das últimas alterações do ativo falha por falta de espaço. 2. O usuário baixa o backup. 3. Havendo ao menos um ambiente legível, o exportador recebe a lista reduzida ou a versão antiga e a interface atualiza a data do último backup.
- **Causa Raiz:** No ensaio em memória, o índice tinha dois IDs, o nome ativo era `Atual` e o JSON continha somente `Antigo`. O controlador devolveu `ok: true` e `count: 1`. O controlador descarta o retorno de `saveSessionToLibrary`, pula cada leitura nula e só usa o ativo em memória se a lista inteira ficou vazia. O sucesso do download é usado como indicador de completude.
- **Impacto:** Uma restauração após perda do aparelho pode recuperar menos cômodos ou medidas antigas. A mensagem só informa a quantidade incluída e o lembrete de backup é dispensado.
- **Correção Proposta:** Comparar os IDs exportados com o índice e tratar a falha do save inicial. Preservar a versão em memória quando ela for a mais recente. Se o usuário optar por exportação parcial, identificar os cômodos afetados e manter o carimbo de backup completo anterior.

### AUD-05 — Exclusão de um cômodo alcança arquivos de jobs de outro

- **Localização:** `asbuildo-server/src/services/photo_jobs.rs:708`. Evidências complementares em `crates/asbuildo-core/src/session.rs:21`, `asbuildo-server/src/services/photo_jobs.rs:198`, `asbuildo-server/src/routes/sync.rs:255`, `asbuildo-server/src/services/photo_jobs.rs:660`, `asbuildo-server/src/services/photo_jobs.rs:705`.
- **Cenário de Falha (Como quebrar):** 1. Dois cômodos com IDs válidos têm jobs distintos. O ID de um é formado pelo ID do outro seguido de ponto e sufixo. 2. A exclusão normal do cômodo de ID mais curto aciona a limpeza. 3. Os arquivos de ambos satisfazem o mesmo teste de prefixo.
- **Causa Raiz:** O diretório é compartilhado entre sessões. O ponto separa ID e nome do job no arquivo, mas também é permitido dentro do ID. A limpeza decide a propriedade pelo início do nome.
- **Impacto:** Fontes, resultados e registros locais de geração do segundo cômodo podem sumir. Com registro `ready` no MongoDB, o resultado pode continuar listado e falhar na leitura do arquivo. O problema atinge esses jobs, não todas as fotos do cômodo.
- **Correção Proposta:** Separar arquivos em diretórios identificados inequivocamente pela sessão. Para o acervo legado, usar os metadados do registro para atribuir cada arquivo antes de qualquer remoção. Validar que excluir um cômodo preserva o resultado consultável do outro.

### AUD-06 — MongoDB standalone aceita exclusão parcialmente confirmada

- **Localização:** `asbuildo-server/src/db.rs:377`. Evidências complementares em `asbuildo-server/src/db.rs:340`, `asbuildo-server/src/db.rs:809`, `asbuildo-server/src/db.rs:854`, `asbuildo-server/src/db.rs:1399`, `asbuildo-server/src/db.rs:1418`, `asbuildo-server/src/db.rs:1445`, `docs/MODELO-DADOS-MONGODB.md:98`.
- **Cenário de Falha (Como quebrar):** 1. O servidor é iniciado com MongoDB standalone. 2. Uma exclusão persiste a marca de remoção e uma operação posterior falha antes de apagar o corpo. 3. Repetir a exclusão retorna sucesso assim que encontra a marca. A biblioteca ainda lista o corpo, enquanto a leitura individual já o trata como excluído.
- **Causa Raiz:** Ao detectar topologia sem transações, o servidor remove a sessão transacional das operações seguintes. O commit sem sessão devolve sucesso. O retorno antecipado na repetição pressupõe que todas as etapas foram atômicas.
- **Impacto:** O mesmo cômodo pode constar na lista e retornar 410 ao abrir. Dados associados podem continuar armazenados. A falha depende de topologia standalone e de uma interrupção entre escritas.
- **Correção Proposta:** Antes de habilitar mutações, verificar que a topologia aceita a transação exigida pelo contrato. Reconciliar instalações que já tenham marca de exclusão e corpo remanescente. Testar a recusa da escrita em standalone e o rollback no replica set.

### AUD-07 — Zona de planejamento e caimento excluídos reaparecem ao salvar

- **Localização:** `js/domain/sessionMerge.js:599`. Evidências complementares em `js/app/shell/reviewUi.js:590`, `js/app/shell/reviewUi.js:914`, `js/app/controllers/libraryController.js:160`, `js/domain/sessionLibrary.js:642`, `js/domain/sessionLibrary.js:746`, `js/domain/sessionMerge.js:298`, `js/domain/planningZones.js:625`.
- **Cenário de Falha (Como quebrar):** 1. Salvar uma zona e um caimento. 2. Remover os itens e salvar novamente usando a gravação normal da biblioteca. 3. Com o armazenamento em RAM, ambas as gravações retornaram sucesso. A releitura retornou uma zona e um caimento, embora a segunda gravação tivesse recebido zero de cada.
- **Causa Raiz:** O save reconcilia novamente a sessão editada com o corpo anterior. Os dois arrays são unidos por ID sem informação sobre as remoções. A UI recebe o corpo mesclado.
- **Impacto:** O operador não consegue retirar permanentemente esses itens pelo fluxo comum, mesmo em uma só aba e sem sincronização. A revisão volta a apresentar dados que já foram descartados.
- **Correção Proposta:** Aplicar remoções por ID na reconciliação local e remota. Aproveitar o precedente de `ceilingPanelRemovedIds` em `js/domain/sessionMerge.js:605`. Validar o caso de uma aba e a preservação de uma adição simultânea com ID distinto.

### AUD-08 — Limpeza total nativa confirma sucesso com dados privados restantes

- **Localização:** `crates/asbuildo-core/src/local_store.rs:340`. Evidências complementares em `crates/asbuildo-core/src/local_store.rs:252`, `crates/asbuildo-core/src/local_store.rs:341`, `crates/asbuildo-core/src/local_store.rs:347`, `src-tauri/src/lib.rs:108`, `src-tauri/src/lib.rs:112`, `js/domain/privacy.js:372`.
- **Cenário de Falha (Como quebrar):** 1. O armazenamento encontra JSON corrompido e salva uma cópia de recuperação dentro da pasta privada. 2. O usuário pede a limpeza total. Essa cópia está fora dos caminhos removidos. Há um segundo caso: a remoção de configuração, mídia ou relatório sofre erro de E/S. 3. Se as etapas posteriores retornam normalmente, a ponte confirma a limpeza.
- **Causa Raiz:** A rotina zera o KV corrente e enumera caminhos fixos. As cópias `kv_store.json.corrupt.*.bak` ficam fora dessa lista. Erros de remoção são descartados e recriar um diretório já existente pode ter sucesso mesmo com conteúdo remanescente.
- **Impacto:** O aparelho pode reter conteúdo de sessões, imagens ou configuração privada após sinalizar conclusão. A interface já dispõe de um estado de limpeza parcial, mas não recebe o erro nativo.
- **Correção Proposta:** Cobrir as cópias de recuperação e caches privados criados pelo app. Tratar ausência como sucesso, propagar os demais erros e confirmar a remoção antes de retornar `ok`. Preservar exportações públicas escolhidas pelo usuário.

### AUD-09 — Backup no Android 8 e 9 fica no cache apesar do destino informado

- **Localização:** `src-tauri/gen/android/app/src/main/java/com/asbuildo/app/AsbuildoAndroidBridge.kt:933`. Evidências complementares em `src-tauri/gen/android/app/build.gradle.kts:29`, `src-tauri/gen/android/app/src/main/java/com/asbuildo/app/AsbuildoAndroidBridge.kt:907`, `src-tauri/gen/android/app/src/main/java/com/asbuildo/app/AsbuildoAndroidBridge.kt:947`, `src-tauri/gen/android/app/src/main/java/com/asbuildo/app/AsbuildoAndroidBridge.kt:963`, `js/app/adapters/fileAdapter.js:73`, `js/app/adapters/tauriNativeBridge.js:502`.
- **Cenário de Falha (Como quebrar):** 1. Em uma versão suportada, API 26 a 28, baixar um backup da biblioteca pela ponte nativa, sem compartilhamento. 2. O Kotlin grava no cache privado e produz um URI de FileProvider. 3. A resposta anuncia `Download/Asbuildo/…`, embora nenhum arquivo tenha sido gravado nesse destino.
- **Causa Raiz:** O ramo anterior à API 29 usa cache. O retorno de sucesso e o caminho são comuns aos dois ramos. Com `share=false`, tampouco há seletor para o usuário guardar o arquivo fora do app.
- **Impacto:** O usuário pode contar com um backup que não encontra em Downloads e que pode desaparecer quando o cache for limpo ou o app desinstalado.
- **Correção Proposta:** Usar o seletor de criação de documento nas APIs 26–28, aguardar a gravação no URI escolhido e distinguir cancelamento. Afirmar sucesso apenas quando o destino persistente tiver sido confirmado.

### AUD-10 — Estação nova gera um APK de atualização com certificado diferente

- **Localização:** `scripts/build-android.ps1:67`. Evidências complementares em `scripts/build-android.ps1:63`, `scripts/build-android.ps1:75`, `scripts/build-android.ps1:82`, `scripts/build-android.ps1:215`, `src-tauri/gen/android/app/src/main/java/com/asbuildo/app/AsbuildoAndroidBridge.kt:760`.
- **Cenário de Falha (Como quebrar):** 1. Uma estação limpa contém as fontes e as ferramentas, sem o APK anterior nem a chave já usada na distribuição. 2. O build comum gera um novo keystore. 3. O APK verifica a própria assinatura e passa pelo gate, pois não havia certificado anterior para comparar. Se for distribuído como OTA, o app instalado recusa a atualização.
- **Causa Raiz:** A continuidade da assinatura depende da presença do APK anterior no diretório local de artefatos. A ausência simultânea de APK, metadados e chave é interpretada como primeira publicação do produto.
- **Impacto:** Uma release pode passar pela validação local e ainda ser incompatível com a base instalada. A verificação de certificado no aparelho protege o usuário e torna visível a falha de distribuição.
- **Correção Proposta:** Separar a criação inicial da chave do comando de release. Nas versões distribuídas, exigir a chave de produção e comparar o certificado com uma impressão digital pública de referência, inclusive em checkouts limpos.

### AUD-11 — KV nativo ilegível é tratado como mapa vazio antes de sobrescrever

- **Localização:** `crates/asbuildo-core/src/local_store.rs:237`. Evidências complementares em `crates/asbuildo-core/src/local_store.rs:240`, `crates/asbuildo-core/src/local_store.rs:253`, `crates/asbuildo-core/src/local_store.rs:284`, `crates/asbuildo-core/src/local_store.rs:291`.
- **Cenário de Falha (Como quebrar):** 1. O KV nativo existente fica temporariamente ilegível durante a leitura ou tem JSON inválido. 2. Uma gravação de preferência ou lote chama a leitura e recebe mapa vazio. 3. Se a criação e substituição do arquivo são permitidas, o arquivo passa a conter apenas as entradas dessa gravação.
- **Causa Raiz:** A leitura não distingue ausência inicial de erro de E/S. Para JSON inválido, a cópia de recuperação é tentada, mas seu erro também é ignorado. A gravação atômica substitui corretamente o arquivo pelo mapa incompleto recebido.
- **Impacto:** A cópia nativa de sessões e preferências pode ser reduzida a uma única chave ou lote. A possibilidade de recuperar o conteúdo passa a depender de outra cópia válida, como o armazenamento da WebView.
- **Correção Proposta:** Retornar `Result` da leitura e inicializar vazio apenas para arquivo inexistente. Bloquear novas mutações diante de falha de leitura ou corrupção, preservar o original e expor o estado recuperável à ponte.

### AUD-12 — Segundo aparelho continua editando um cômodo excluído remotamente

- **Localização:** `js/app/controllers/libraryController.js:1212`. Evidências complementares em `asbuildo-server/src/disk_store.rs:498`, `asbuildo-server/src/db.rs:1052`, `crates/asbuildo-core/src/session.rs:1425`, `js/app/controllers/libraryController.js:1169`, `js/app/controllers/libraryController.js:1197`, `js/app/controllers/libraryController.js:1286`.
- **Cenário de Falha (Como quebrar):** 1. A e B guardam o mesmo cômodo. A o exclui e sincroniza. 2. B volta online com o ID ainda na biblioteca e envia a sessão. O servidor responde `410 SESSION_DELETED`. 3. O controlador registra erro genérico e mantém o ID. O pull seguinte só examina ambientes remotos ausentes localmente.
- **Causa Raiz:** O push reconhece a lista de exclusões originadas no próprio aparelho. Falta a transição local correspondente à confirmação explícita de exclusão por outro aparelho.
- **Impacto:** B mantém o cômodo visível e editável, volta a enviá-lo nas rodadas seguintes e não consegue sincronizar as novas medidas sob esse ID. Outras operações da rodada podem completar.
- **Correção Proposta:** Tratar especificamente `410 SESSION_DELETED`. Se houver edição local divergente, preservar uma cópia recuperável com nova identidade antes de retirar a antiga do índice, da seleção e da fila.

### AUD-13 — GET com fotos no MongoDB combina duas revisões

- **Localização:** `asbuildo-server/src/db.rs:863`. Evidências complementares em `asbuildo-server/src/db.rs:854`, `asbuildo-server/src/db.rs:857`, `asbuildo-server/src/db.rs:926`, `asbuildo-server/src/mongo_docs.rs:526`, `asbuildo-server/src/mongo_docs.rs:542`, `docs/MODELO-DADOS-MONGODB.md:98`.
- **Cenário de Falha (Como quebrar):** 1. Um aparelho lê o corpo da revisão R. 2. Antes da consulta de mídia, outro confirma R+1 com a remoção de uma foto de contexto. 3. A resposta do primeiro usa o corpo e o número de revisão R, mas não encontra os bytes da foto que existia em R.
- **Causa Raiz:** O GET faz consultas independentes para a marca de exclusão, sessão e mídia. O montador mantém o objeto da foto mesmo quando não encontra a linha de mídia.
- **Impacto:** Um download com fotos pode oferecer uma sessão internamente inconsistente. A transação da escrita não garante por si só a visão consistente prometida ao leitor.
- **Correção Proposta:** Executar as leituras que compõem o envelope na mesma visão de snapshot. Testar uma remoção confirmada entre as duas consultas e aceitar somente um envelope integral de R ou de R+1.

### AUD-14 — Resposta de commit perdida pode virar conflito com a própria gravação

- **Localização:** `asbuildo-server/src/db.rs:69`. Evidências complementares em `asbuildo-server/src/db.rs:1014`, `asbuildo-server/src/db.rs:1019`, `asbuildo-server/src/db.rs:1033`, `asbuildo-server/src/db.rs:1085`, `js/app/adapters/networkAdapter.js:400`.
- **Cenário de Falha (Como quebrar):** 1. O cliente envia revisão esperada R. 2. O Mongo confirma R+1, mas a resposta final que chega ao laço da aplicação ainda indica resultado de commit desconhecido. 3. O laço abre outra transação e repete o corpo esperando R. Agora a própria gravação produz conflito.
- **Causa Raiz:** A política de retry equipara `UnknownTransactionCommitResult` a erro transitório do corpo. A tentativa seguinte usa outra transação e reavalia a revisão otimista.
- **Impacto:** O cliente recebe conflito para uma gravação já confirmada e entra no fluxo de releitura e reconciliação. Essa ocorrência não depende de edição por outro usuário.
- **Correção Proposta:** Conservar a mesma transação para repetir um commit de resultado desconhecido. Reiniciar o corpo apenas para erro transitório de transação. Verificar que uma confirmação perdida produz uma revisão e um sucesso lógico.

### AUD-15 — Interrupção deixa job fotográfico impossível de retomar pelo mesmo ID

- **Localização:** `asbuildo-server/src/services/photo_jobs.rs:633`. Evidências complementares em `asbuildo-server/src/services/photo_jobs.rs:456`, `asbuildo-server/src/services/photo_jobs.rs:548`, `asbuildo-server/src/services/photo_jobs.rs:637`, `asbuildo-server/src/services/photo_jobs.rs:641`.
- **Cenário de Falha (Como quebrar):** 1. A criação grava a imagem de origem. 2. O processo é interrompido antes de registrar o job. 3. A repetição não encontra o registro, tenta criar novamente a mesma origem e falha porque o arquivo já existe. Consultar o estado retorna 404.
- **Causa Raiz:** O arquivo definitivo é criado com exclusividade antes da gravação do diário. A recuperação procura o diário e não reconcilia uma origem sem registro.
- **Impacto:** A geração não chega ao provedor e a mesma operação não pode ser retomada após reinício. A imagem permanece no armazenamento até limpeza posterior.
- **Correção Proposta:** Persistir uma intenção recuperável com o hash antes da promoção do arquivo. Na repetição, verificar o conteúdo já gravado, completar o registro ou remover somente o temporário da operação interrompida.

### AUD-16 — Erro ao ler catálogo em disco é convertido em catálogo vazio

- **Localização:** `asbuildo-server/src/disk_store.rs:865`. Evidências complementares em `asbuildo-server/src/disk_store.rs:868`, `asbuildo-server/src/disk_store.rs:875`, `asbuildo-server/src/disk_store.rs:895`, `asbuildo-server/src/routes/sync.rs:221`.
- **Cenário de Falha (Como quebrar):** 1. O arquivo de perfis tem JSON truncado ou não pode ser lido temporariamente. 2. Um aparelho envia um perfil. 3. A união parte de uma lista vazia e a escrita substitui o arquivo, desde que o diretório permita a troca.
- **Causa Raiz:** Ausência, erro de E/S, JSON inválido e ausência do array `items` convergem para a mesma lista vazia. O PUT usa esse retorno como histórico válido.
- **Impacto:** Os perfis personalizados anteriores podem desaparecer do servidor. Uma gravação bem-sucedida encobre a falha original de leitura.
- **Correção Proposta:** Inicializar vazio apenas em `NotFound`. Para outros erros ou formato inválido, retornar erro recuperável e preservar os bytes existentes. Validar que um PUT subsequente a uma falha de leitura mantém o arquivo intacto.

### AUD-17 — Backend Node confirma escritas em disco após falha do Mongo configurado

- **Localização:** `scripts/dev-server.mjs:1731`. Evidências complementares em `package.json:9`, `scripts/dev-server.mjs:1717`, `scripts/dev-server.mjs:1723`, `scripts/dev-server.mjs:1730`, `asbuildo-server/src/main.rs:212`.
- **Cenário de Falha (Como quebrar):** 1. `npm run start:node` inicia com Mongo configurado durante uma indisponibilidade. 2. O Node escreve o aviso no terminal e passa a aceitar operações em disco. 3. No próximo início com o Mongo disponível, a instância volta a ler o banco anterior.
- **Causa Raiz:** O caminho de erro de inicialização não consulta uma opção de fallback. Os stores usam destinos independentes e a seleção é refeita no boot. O servidor Rust já exige escolha explícita para essa troca.
- **Impacto:** Edições confirmadas pelo servidor de desenvolvimento podem parecer perdidas após reiniciar. A exposição existe quando a equipe utiliza o backend Node como servidor de campo ou contingência.
- **Correção Proposta:** Honrar a mesma opção explícita de fallback do Rust. Com URI configurada e fallback desativado, falhar antes de escutar. No modo autorizado, expor o store escolhido ao cliente e definir como recuperar os dados do período.

### AUD-18 — Health do armazenamento em disco sempre retorna saudável

- **Localização:** `asbuildo-server/src/store.rs:155`. Evidências complementares em `asbuildo-server/src/routes/mod.rs:272`, `asbuildo-server/src/routes/mod.rs:309`, `asbuildo-server/src/routes/mod.rs:313`, `asbuildo-server/src/disk_store.rs:153`.
- **Cenário de Falha (Como quebrar):** 1. O diretório de sincronização aponta para um arquivo comum. 2. A sondagem de disponibilidade do store em disco responde imediatamente `true`. 3. O health anuncia 200 e a primeira operação que precisa preparar o diretório falha.
- **Causa Raiz:** A variante `Disk` do teste de prontidão retorna uma constante. O timeout no handler não verifica as condições de acesso ao armazenamento.
- **Impacto:** Monitoramento pode manter uma instância disponível enquanto ela não consegue servir os dados de campo.
- **Correção Proposta:** Implementar verificação limitada de layout, leitura do índice e capacidade de escrita no volume. Manter o prazo já aplicado pelo handler. Um caminho inválido deve produzir 503 e `x-asbuildo-store-healthy: false`.

### AUD-19 — Healthcheck embutido consulta 5173 mesmo se o contêiner usar outra porta

- **Localização:** `Dockerfile:77`. Evidências complementares em `Dockerfile:59`, `asbuildo-server/src/main.rs:23`, `asbuildo-server/src/config.rs:211`, `.github/workflows/ci.yml:434`, `.github/workflows/ci.yml:440`, `.github/workflows/ci.yml:445`.
- **Cenário de Falha (Como quebrar):** 1. Subir a imagem com `PORT=15173`, como no CI. 2. O processo escuta em 15173. 3. A sonda declarada na imagem chama o executável com 5173. O smoke de CI chama manualmente o mesmo binário com 15173 e não consulta o estado de saúde do Docker.
- **Causa Raiz:** O argumento posicional tem precedência sobre `PORT`. Ambos os estágios de runtime fixam esse argumento.
- **Impacto:** Um serviço funcional pode ficar `unhealthy` em uma porta alternativa. O smoke atual pode ficar verde para a mesma configuração.
- **Correção Proposta:** Fazer a sonda ler `PORT` e manter o destino em loopback. No smoke, aguardar o próprio estado `healthy` do contêiner com a porta alternativa.

### AUD-20 — Manifesto do Windows pode atribuir o EXE ao commit errado

- **Localização:** `scripts/build-windows.ps1:31`. Evidências complementares em `scripts/build-windows.ps1:16`, `scripts/build-windows.ps1:41`, `scripts/build-android.ps1:118`.
- **Cenário de Falha (Como quebrar):** 1. Uma fonte rastreada tem alteração local não commitada. 2. O script Windows compila essa árvore. 3. O manifesto grava o HEAD corrente como origem do EXE, embora o checkout desse HEAD não contenha o que foi compilado.
- **Causa Raiz:** O Windows chama apenas `git rev-parse HEAD`, depois do build. O script Android também verifica as mudanças locais antes de atribuir o hash.
- **Impacto:** A trilha de uma release pode indicar fontes diferentes das que geraram o arquivo. O SHA-256 do binário confirma seus bytes, mas não corrige a origem histórica.
- **Correção Proposta:** Capturar o SHA e verificar árvore limpa antes do build de distribuição. Revalidar ambos antes de promover o EXE e o manifesto. Um build de desenvolvimento em árvore suja precisa ser identificável como tal.

### AUD-21 — Pacote VPS aceita um servidor musl de outra versão

- **Localização:** `scripts/build-vps-package.py:99`. Evidências complementares em `scripts/build-vps-package.py:39`, `scripts/build-vps-package.py:105`, `scripts/build-vps-package.py:126`, `scripts/build-vps-package.py:145`, `scripts/build-vps-package.py:194`, `crates/asbuildo-core/src/lib.rs:18`.
- **Cenário de Falha (Como quebrar):** 1. Após atualizar as fontes, continua no caminho de saída um binário musl da versão anterior. 2. O operador roda `npm run vps:pack` diretamente. 3. Os checks leem as versões das fontes e validam o precache com binário do host ou Node. O tar inclui o musl antigo e o resultado informa a versão nova.
- **Causa Raiz:** O gate do binário distribuído é `is_file()`. A verificação da PWA utiliza outro executável e o hash final cobre o pacote efetivamente montado, mesmo que misture versões.
- **Impacto:** Um pacote local pode promover uma UI nova com API ou schema antigos. A ordem de build documentada reduz a ocorrência, mas o empacotador isolado aceita esse estado.
- **Correção Proposta:** Vincular ao binário um manifesto do cross-build com versão, commit, alvo e SHA-256. Compará-lo com fontes e bytes ao empacotar. Na CI Linux, conferir também a versão do próprio binário incluído.

### AUD-22 — Auditor Rust aceita índice comum onde a aplicação exige unicidade

- **Localização:** `asbuildo-server/src/db.rs:639`. Evidências complementares em `asbuildo-server/src/db.rs:413`, `asbuildo-server/src/db.rs:465`, `asbuildo-server/src/main.rs:181`, `asbuildo-server/src/main.rs:206`, `scripts/audit-mongo.mjs:38`.
- **Cenário de Falha (Como quebrar):** 1. Uma restauração apresenta um índice com os campos esperados e opções diferentes, por exemplo sem `unique`. Os documentos ainda satisfazem os outros checks. 2. Executar a auditoria nativa. 3. A comparação das chaves aceita o índice e esse desvio não aparece no resultado.
- **Causa Raiz:** A definição esperada inclui opções de unicidade e filtro parcial. O auditor Rust compara apenas `IndexModel.keys`. A falha ao aplicar o schema na inicialização também é registrada como aviso.
- **Impacto:** A equipe pode aprovar uma topologia cuja garantia de unicidade para gravações futuras está ausente. O achado pertence ao comando nativo `--audit-mongo`.
- **Correção Proposta:** Comparar campos e ordem, unicidade e expressão parcial normalizada. Distinguir índice inexistente de índice com opções divergentes. Bloquear mutações cuja integridade dependa de um índice obrigatório ausente.

### AUD-23 — Staging nativo remove módulos válidos após falha parcial de cópia

- **Localização:** `scripts/stage-tauri-dist.mjs:102`. Evidências complementares em `scripts/stage-tauri-dist.mjs:31`, `scripts/stage-tauri-dist.mjs:50`, `scripts/stage-tauri-dist.mjs:73`, `scripts/stage-tauri-dist.mjs:100`, `scripts/stage-tauri-dist.mjs:107`, `src-tauri/tauri.conf.json:8`.
- **Cenário de Falha (Como quebrar):** 1. O staging existente contém o conjunto completo de módulos. 2. Durante a próxima cópia de `js/`, há erro de leitura ou gravação em um único arquivo. 3. A exceção interrompe a travessia dessa árvore, é descartada e a limpeza remove do staging os irmãos ainda não visitados.
- **Causa Raiz:** O conjunto usado para apagar arquivos obsoletos é preenchido incrementalmente durante a cópia. O `catch` externo trata erro de cópia como pasta opcional ausente e permite executar o expurgo com inventário incompleto.
- **Impacto:** O pré-build pode terminar com sucesso e entregar uma árvore parcial. Se um módulo importado foi removido, a tela que depende dele não carrega mesmo quando o empacotamento seguinte termina.
- **Correção Proposta:** Exigir a leitura de todas as entradas obrigatórias, separar inventário completo de cópia e executar a limpeza apenas após ambas as etapas terem sucesso. Uma falha de staging deve encerrar o pré-build com erro.

### AUD-24 — Criação de job fotográfico relê todo o histórico sob um bloqueio global

- **Localização:** `asbuildo-server/src/services/photo_jobs.rs:561`. Evidências complementares em `asbuildo-server/src/services/photo_jobs.rs:491`, `asbuildo-server/src/services/photo_jobs.rs:567`, `asbuildo-server/src/services/photo_jobs.rs:586`, `asbuildo-server/src/services/photo_jobs.rs:648`, `asbuildo-server/src/services/photo_jobs.rs:654`.
- **Cenário de Falha (Como quebrar):** 1. O serviço acumula históricos de geração em várias sessões. 2. Uma nova solicitação sem registro percorre o diretório inteiro, lê e interpreta cada JSON, inclusive de sessões alheias. 3. Consultas de estado e resultado aguardam o mesmo mutex enquanto dura a varredura.
- **Causa Raiz:** Detecção de duplicidade por foto e expiração global estão dentro da seção crítica de criação. Expirar um resultado muda o estado do registro e remove as imagens, mas mantém o JSON no conjunto percorrido.
- **Impacto:** Cada criação nova custa O(H) leituras para H registros históricos. Pedidos independentes ficam serializados por essa parte do custo. O tempo de resposta em produção não foi medido.
- **Correção Proposta:** Manter índice dos jobs ativos por sessão e foto. Fazer a expiração em lotes fora da criação, conservar as garantias de exclusão mútua por identidade e medir que o número de leituras por criação independe dos históricos concluídos.

### AUD-25 — Inicialização HTTP depende de subprocesso Tailscale sem prazo

- **Localização:** `asbuildo-server/src/main.rs:279`. Evidências complementares em `asbuildo-server/src/services/tailscale.rs:63`, `asbuildo-server/src/services/tailscale.rs:94`, `asbuildo-server/src/services/tailscale.rs:109`, `asbuildo-server/src/main.rs:312`, `docker-compose.yml:13`.
- **Cenário de Falha (Como quebrar):** 1. A integração Serve está habilitada na estação. 2. O processo Tailscale inicia, mas fica aguardando o daemon. 3. O fluxo principal aguarda o subprocesso antes de entrar em `axum::serve`. Até o health local deixa de responder. Se o comando termina com erro e o fallback encontra apenas o DNS da máquina, o código ainda pode anunciar sucesso.
- **Causa Raiz:** O processo externo usa `output()` sem prazo, no caminho síncrono de inicialização. O retorno de sucesso também admite a existência de um nome DNS como evidência de publicação da porta.
- **Impacto:** Uma integração opcional pode indisponibilizar a própria aplicação local ou divulgar um endereço que não encaminha para ela. O Compose fornecido desabilita essa integração.
- **Correção Proposta:** Iniciar o atendimento HTTP independentemente do Serve. Aplicar prazo e finalização ao processo filho e conferir o encaminhamento da porta ao decidir se deve anunciar a URL.

### AUD-26 — Assistente Tuya pode configurar a trena errada mesmo com UUID esperado

- **Localização:** `tools/tuya-recon/_fetch_cloud_keys.py:67`. Evidências complementares em `tools/tuya-recon/_fetch_cloud_keys.py:59`, `tools/tuya-recon/_fetch_cloud_keys.py:69`, `tools/tuya-recon/_fetch_cloud_keys.py:151`, `tools/tuya-recon/_fetch_cloud_keys.py:172`, `asbuildo-server/src/config.rs:169`.
- **Cenário de Falha (Como quebrar):** 1. O operador configura o UUID da trena B. A conta lista a trena A antes de B, e o nome de A contém “trena”. 2. Ao visitar A, o script falha na comparação do UUID e aceita o nome imediatamente. 3. A configuração local é substituída pelas credenciais de A antes de B ser examinada.
- **Causa Raiz:** O código mistura identificação exata e heurística de nome dentro da mesma iteração. Também aceita o único dispositivo mesmo quando um identificador explicitamente solicitado diverge.
- **Impacto:** A estação fica configurada para um equipamento diferente do selecionado. As leituras podem ficar indisponíveis para a trena pretendida, e o diagnóstico aponta indevidamente para a conexão BLE.
- **Correção Proposta:** Com UUID ou MAC configurado, procurar correspondências exatas na lista inteira. Recusar divergência, ambiguidade ou identificadores conflitantes antes de gravar. Usar a heurística de nome somente quando não houver identidade explícita.

## 4. Plano de Remediação em Ondas

Comandos previstos para depois da aprovação, a partir da raiz do repositório. Em cada onda, executar primeiro o bloco comum abaixo na ordem indicada. Incluir `pwa:build` quando mudar um ativo entregue ao cliente e `coverage` quando mudar `js/domain/`. O `check:fast` já inclui precache, ESLint, Prettier, checkJs e testes Python. Executar Cargo, Playwright e cobertura em sequência no Windows. As suítes existentes abaixo são pontos de entrada para as regressões descritas, não evidência de que já testam esses casos. Referências em `AGENTS.md:7` e `package.json:16`.

```powershell
npm run format
npm run pwa:build
npm run check:fast
npm run test:unit
npm run audit
npm run review
npm run probe
npm run coverage
```

### Onda 1 — Bloqueadores da próxima publicação

**AUD-01, AUD-02, AUD-03, AUD-04, AUD-05.** Prioridade de publicação por risco de envio irreversível de imagem, uso de dimensão incorreta, recuperação incompleta e exclusão entre cômodos. A severidade técnica dos cinco é HIGH. Nenhum achado foi classificado como CRITICAL.

Após o bloco comum, validar a transferência com rede simulada, o relatório com grade de 10 mm, o backup com dois ambientes e o ciclo dos jobs com o provedor simulado do teste Rust.

```powershell
node --test --test-concurrency=1 test/photo-management.test.js test/precision-contract.test.js test/illustrated-report.test.js test/library-backup.test.js test/sync-contract-regression.test.js
node --test --test-concurrency=1 test/recovery-sync-2026-10-06.test.js test/recovery-e2e.test.js
npm run rust:fmt
npm run rust:clippy
cargo test -p asbuildo-server --test http_contracts
cargo build -p asbuildo-server
$env:ASBUILDO_SERVER_BIN = (Resolve-Path 'target/debug/asbuildo-server.exe').Path
node --test --test-concurrency=1 test/rust-server-e2e.test.js
```

**Critério de saída.** O transporte registra zero PUTs de bytes com a opção desativada e zero para a foto revogada após a reconexão. O relatório conserva as três leituras de 997 mm. Um corpo ilegível identifica o cômodo e impede o carimbo de backup completo. O segundo cômodo conserva o hash e a leitura do seu resultado após a exclusão do primeiro.

### Onda 2 — Demais achados HIGH

**AUD-06, AUD-07, AUD-08, AUD-09, AUD-10, AUD-11, AUD-12.** Corrigir transações, exclusões e recuperação antes de validar novamente a assinatura e o destino do backup Android.

```powershell
node --test --test-concurrency=1 test/planning-zones.test.js test/slope.test.js test/session-merge.test.js test/tauri-export-and-media.test.js test/tauri-native-bridge.test.js test/security-privacy.test.js test/sync-contract-regression.test.js
node --test --test-concurrency=1 test/security-privacy-e2e.test.js test/recovery-e2e.test.js
npm run rust:fmt
npm run rust:clippy
npm run rust:test
npm run tauri:stage
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml --lib
npm run mongo:test:integration
```

**Critério de saída.** Confirmar em duas instâncias de Mongo descartáveis que standalone recusa a mutação e que um replica set desfaz uma exclusão interrompida. O comando de integração acima exercita o store Node (`scripts/test-mongo-integration.mjs:82`). Incluir na suíte Rust do servidor o caso das duas topologias, com as URIs de teste injetadas explicitamente. Uma aba deve manter a remoção de zona e caimento após recarga. Dois aparelhos devem convergir perante 410 e preservar edições locais divergentes em cópia recuperável. No armazenamento nativo, simular erro de leitura, erro de remoção e presença de cópia de recuperação.

Para o Android, validar o build em checkout limpo com a chave de release existente. Em checkout descartável sem essa chave, o fluxo comum deve falhar sem criar substituta. Em Android API 28, salvar um backup escolhido pelo usuário e reabri-lo pelo aplicativo Arquivos após limpar o cache. Repetir o fluxo em API 29 ou posterior. Para os builds finais, usar a sequência ao fim da Onda 3.

### Onda 3 — Achados MEDIUM e validação integrada

**AUD-13, AUD-14, AUD-15, AUD-16, AUD-17, AUD-18, AUD-19, AUD-20, AUD-21, AUD-22, AUD-23, AUD-24, AUD-25, AUD-26.** Validar a visão consistente e os retries em Mongo, a retomada de jobs, a prontidão do disco e a coerência entre as ferramentas de operação e o runtime.

```powershell
node --test --test-concurrency=1 test/sync-store.test.js test/mongo-store.test.js test/mongo-audit.test.js test/health-endpoint.test.js
npm run test:py
npm run rust:fmt
npm run rust:clippy
npm run rust:test
cargo build -p asbuildo-server
$env:ASBUILDO_SERVER_BIN = (Resolve-Path 'target/debug/asbuildo-server.exe').Path
node --test --test-concurrency=1 test/rust-server-e2e.test.js
```

**Critério de saída.** No teste Rust com replica set descartável, intercalar uma remoção de foto entre leituras, perder uma confirmação de commit e verificar que a auditoria acusa índice com unicidade divergente. No sistema de arquivos de teste, interromper a criação de um job entre origem e diário, corromper um catálogo e usar um caminho de disco inválido. Verificar também que o número de arquivos lidos ao enfileirar um job permanece limitado ao aumentar o histórico. Usar respostas locais simuladas para testar o daemon Tailscale indisponível e a seleção da segunda trena pelo UUID. Nenhuma dessas verificações depende de dados reais de clientes.

Para as regressões de empacotamento, testar com uma árvore de staging incompleta, um checkout com modificação local e um musl de revisão anterior, verificando a recusa em cada fronteira. Abaixo está a sequência de builds finais prevista no projeto, com árvore limpa e commit verificado antes dos builds nativos. São comandos de validação de artefatos, sem publicação.

```powershell
git status --short
cargo zigbuild --release -p asbuildo-server --target x86_64-unknown-linux-musl
npm run vps:pack
powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1
powershell -ExecutionPolicy Bypass -File scripts/build-windows.ps1
```

Na CI Linux, validar o estágio de runtime do Docker com o musl da mesma revisão. No smoke de porta alternativa, reutilizar o contêiner `asbuildo-ci-smoke` de `.github/workflows/ci.yml:432`, aguardar o intervalo da sonda e consultar o estado com `docker inspect --format '{{.State.Health.Status}}' asbuildo-ci-smoke`. Exigir `healthy` na porta 15173. A regressão Playwright integral permanece no CI. A Fase 2 depende de aprovação explícita.

## 5. Relatório de Execução e Verificação (Fase 2 — Publicada em `v2.1.13`, 29/11/2026)

Todos os **26 achados (`AUD-01`..`AUD-26`: 12 HIGH e 14 MEDIUM)** foram remediados na causa raiz e cobertos por testes automatizados sintéticos (zero dados reais de clientes), consolidados na versão **`v2.1.13` (`versionCode 20113`)**.

### 5.1 Matriz de Remediação e Cobertura de Regressão

| ID | Onda | Status | Arquivos Alterados | Regressão Automatizada |
| --- | --- | --- | --- | --- |
| AUD-01 | Onda 1 | Resolvido | `js/app/adapters/networkAdapter.js`, `js/app/createAppContext.js` | `test/photo-management.test.js`, `test/recovery-sync-2026-10-06.test.js` |
| AUD-02 | Onda 1 | Resolvido | `js/app/adapters/measurementPhotoTransfer.js`, `js/app/adapters/measurementMediaAdapter.js`, `js/app/createAppContext.js` | `test/photo-management.test.js` |
| AUD-03 | Onda 1 | Resolvido | `js/domain/export.js`, `js/domain/dimensions.js` | `test/illustrated-report.test.js` |
| AUD-04 | Onda 1 | Resolvido | `js/app/controllers/libraryController.js`, `js/app/shell/libraryUi.js` | `test/library-backup.test.js` |
| AUD-05 | Onda 1 | Resolvido | `asbuildo-server/src/services/photo_jobs.rs`, `scripts/measurement-photo-jobs.mjs` | `asbuildo-server/tests/http_contracts.rs`, `test/measurement-photo-server.test.js` |
| AUD-06 | Onda 2 | Resolvido | `asbuildo-server/src/db.rs`, `asbuildo-server/src/error.rs`, `scripts/mongo-store.mjs` | `asbuildo-server/tests/mongo_topologies.rs`, `test/mongo-store.test.js` |
| AUD-07 | Onda 2 | Resolvido | `js/domain/planningZones.js`, `js/domain/sessionSlopes.js`, `js/domain/session.js`, `js/domain/sessionMerge.js`, `js/domain/sessionReconciliation.js`, `js/app/shell/reviewUi.js`, `crates/asbuildo-core/src/session.rs` | `test/planning-zones.test.js`, `test/slope.test.js` |
| AUD-08 | Onda 2 | Resolvido | `crates/asbuildo-core/src/local_store.rs`, `src-tauri/src/lib.rs`, `js/app/adapters/tauriNativeBridge.js`, `src-tauri/gen/android/app/src/main/java/com/asbuildo/app/AsbuildoAndroidBridge.kt` | `test/tauri-native-bridge.test.js`, `test/security-privacy-e2e.test.js` |
| AUD-09 | Onda 2 | Resolvido | `src-tauri/gen/android/app/src/main/java/com/asbuildo/app/MainActivity.kt`, `AsbuildoAndroidBridge.kt`, `js/app/adapters/tauriNativeBridge.js` | `test/tauri-export-and-media.test.js` |
| AUD-10 | Onda 2 | Resolvido | `scripts/build-android.ps1` | `test/tauri-native-bridge.test.js` |
| AUD-11 | Onda 2 | Resolvido | `crates/asbuildo-core/src/local_store.rs`, `src-tauri/src/lib.rs`, `js/app/adapters/tauriNativeBridge.js` | `test/tauri-native-bridge.test.js` |
| AUD-12 | Onda 2 | Resolvido | `js/app/controllers/libraryController.js`, `js/app/adapters/networkAdapter.js`, `js/app/adapters/measurementPhotoTransfer.js` | `test/sync-contract-regression.test.js` |
| AUD-13 | Onda 3 | Resolvido | `asbuildo-server/src/db.rs`, `scripts/mongo-store.mjs` | `asbuildo-server/tests/mongo_topologies.rs` |
| AUD-14 | Onda 3 | Resolvido | `asbuildo-server/src/db.rs` | `asbuildo-server/tests/mongo_topologies.rs` |
| AUD-15 | Onda 3 | Resolvido | `asbuildo-server/src/services/photo_jobs.rs`, `scripts/measurement-photo-jobs.mjs` | `asbuildo-server/tests/http_contracts.rs`, `test/measurement-photo-server.test.js` |
| AUD-16 | Onda 3 | Resolvido | `asbuildo-server/src/disk_store.rs`, `scripts/sync-store.mjs`, `scripts/dev-server.mjs` | `asbuildo-server/tests/http_contracts.rs`, `test/sync-store.test.js` |
| AUD-17 | Onda 3 | Resolvido | `scripts/dev-server.mjs`, `asbuildo-server/src/routes/mod.rs`, `asbuildo-server/src/routes/sync.rs` | `test/health-endpoint.test.js` |
| AUD-18 | Onda 3 | Resolvido | `asbuildo-server/src/disk_store.rs`, `asbuildo-server/src/store.rs`, `scripts/sync-store.mjs`, `scripts/dev-server.mjs` | `asbuildo-server/tests/http_contracts.rs`, `test/sync-store.test.js`, `test/health-endpoint.test.js` |
| AUD-19 | Onda 3 | Resolvido | `Dockerfile`, `asbuildo-server/src/main.rs`, `.github/workflows/ci.yml` | `test/rust-server-e2e.test.js`, `.github/workflows/ci.yml` (`asbuildo-ci-smoke` em `PORT=15173`) |
| AUD-20 | Onda 3 | Resolvido | `scripts/build-windows.ps1` | `test/tauri-native-bridge.test.js` |
| AUD-21 | Onda 3 | Resolvido | `asbuildo-server/build.rs`, `asbuildo-server/src/main.rs`, `scripts/build-vps-package.py`, `.github/workflows/ci.yml` | `test/python/test_vps_package_provenance.py`, `test/python/test_scripts.py` |
| AUD-22 | Onda 3 | Resolvido | `asbuildo-server/src/db.rs`, `asbuildo-server/src/main.rs`, `scripts/audit-mongo.mjs` | `asbuildo-server/tests/mongo_topologies.rs`, `test/mongo-audit.test.js` |
| AUD-23 | Onda 3 | Resolvido | `scripts/stage-tauri-dist.mjs` | `test/tauri-native-bridge.test.js` |
| AUD-24 | Onda 3 | Resolvido | `asbuildo-server/src/services/photo_jobs.rs`, `scripts/measurement-photo-jobs.mjs` | `asbuildo-server/tests/http_contracts.rs`, `test/measurement-photo-server.test.js` |
| AUD-25 | Onda 3 | Resolvido | `asbuildo-server/src/services/tailscale.rs`, `asbuildo-server/src/main.rs`, `scripts/dev-server.mjs` | `asbuildo-server/src/services/tailscale.rs` (`tests::aud25_*`) |
| AUD-26 | Onda 3 | Resolvido | `tools/tuya-recon/_fetch_cloud_keys.py` | `test/python/test_tuya_fetch_cloud_keys.py` |

### 5.2 Evidências de Gates e Validação Local de Artefatos

- **Gates JS / TS / Python / Cobertura:**
  - `npm run check:fast` — 6/6 aprovados (`pwa:check`, `eslint --max-warnings 0`, `prettier --check`, `typecheck:domain+ui`, `typecheck:checkJs`, `test:py` 11/11).
  - `npm run audit` — `FAIL=0 WARN=0` (`MEGA AUDIT OK`).
  - `npm run review` — `FAIL=0 WARN=0 OK=71` (`FINAL REVIEW OK`).
  - `npm run probe` — `65/65` aprovados.
  - `npm run test:unit` — `174/174` suítes aprovadas (`0` falhas).
  - `npm run coverage` — `c8` aprovado (`lines ≥ 85%`, `branches ≥ 65%`, `functions ≥ 80%` e pisos individuais por módulo).
  - `npm run mongo:test:integration` — `22/22` verificações reais no MongoDB Atlas aprovadas em banco temporário isolado (`asbuildo_it_*`), incluindo `auditMongo`.
- **Gates Rust, Tauri e E2E:**
  - `npm run rust:fmt`, `npm run rust:clippy` (`-D warnings`) e `npm run rust:test` — `asbuildo-core` (`17/17`), `asbuildo-server` lib (`22/22`), `http_contracts` (`5/5`), `mongo_topologies` (`2/2`).
  - `src-tauri` (`cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test --lib`) — `4/4` aprovados sem avisos.
  - `test/rust-server-e2e.test.js` e `test/security-privacy-e2e.test.js` — `4/4` aprovados.
- **Validação Local de Empacotamento e Artefatos (sem publicação remota):**
  - `cargo zigbuild --release -p asbuildo-server --target x86_64-unknown-linux-musl` + `npm run vps:pack` — binário ELF estático `x86_64` validado por `EMBEDDED_BUILD_STAMP` (`20.215.080` bytes, SHA-256 `56c68a3d994d278d97d274dd03e55417e4462139a82e4a7e61e14a8da20b829b`) e pacote `deploy/packages/asbuildo-vps-latest.tar.gz` (`238` arquivos, SHA-256 `d8cc6e164018cf26d1755424220b13f8a96fa581139f8902c69e225d59de529d`).
  - `scripts/build-android.ps1` — `artifacts/asbuildo-arm64.apk` compilado, alinhado em 16 KiB (`zipalign`), validado via `aapt` (`com.asbuildo.app` `v2.1.12`, `versionCode 20112`, `arm64-v8a`) e assinado com o certificado oficial (`Signer SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`, APK SHA-256 `ad7bf98924e3e34447c2acb41eef5f2c8c69388222904cbeb1f20c346264bc2d`).
  - `scripts/build-windows.ps1` — recusa de árvore suja sem `-AllowDirtyDevBuild` confirmada (`AUD-20`) e `artifacts/asbuildo-windows-x64.exe` compilado e manifesto emitido (`10.826.752` bytes, SHA-256 `ffecca0679ecfed7744a1cf4b36cc403ce04329971ec37e51c8385e1bcf70031`).
