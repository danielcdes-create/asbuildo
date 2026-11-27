# Auditoria adversarial do Asbuildo em 27/11/2026

A auditoria partiu de `f202930`, com a versão 2.1.6 (20106) no repositório. A versão de correção é 2.1.7 (20107) para `com.asbuildo.app` em `arm64-v8a`. A revisão combinou inspeção de código, dados sintéticos, regressões de sessão e sincronização, execução em Chromium e verificação da cadeia de compilação e distribuição. As rotas de escrita foram verificadas com armazenamentos locais de teste.

## Achados corrigidos

| Prioridade | Área | Falha observada e correção |
| --- | --- | --- |
| Alta | Medições sincronizadas | O merge em três vias recolocava medidas que o merge de sessão havia descartado por mudança de marco físico ou exclusão de componente de pia. A reconciliação agora filtra cada candidato pelo contexto da geometria final e preserva exclusões. A troca de marco também limpa conflitos cuja variante pertence ao marco anterior. [Reconciliação](../js/domain/sessionReconciliation.js), [merge](../js/domain/sessionMerge.js), [percurso](../js/domain/proSequence.js) |
| Alta | Liberação para produção | Uma altura elétrica histórica podia satisfazer o checklist e o projeto mesmo quando a coleta moderna de Y estava sem valor efetivo. A regra de compatibilidade agora se limita à identidade histórica e respeita o estado da coleta atual. [Checklist](../js/domain/interventionChecklist.js), [projetos](../js/domain/surveyProjects.js) |
| Alta | Armazenamento de fotos | A exclusão no Rust podia apagar mídia legada de outro ambiente com o mesmo prefixo de ID. A exclusão identifica o ambiente pelo registro. Rust e Node também separaram os metadados laterais dos dados da foto para que IDs terminados em `.meta` continuem utilizáveis, inclusive com dados de versões anteriores. [Rust](../asbuildo-server/src/disk_store.rs), [Node](../scripts/sync-store.mjs) |
| Alta | OTA nativo | Uma resposta de sincronização redirecionada podia carregar o cabeçalho próprio de autenticação para outra origem. O cliente agora restringe a origem de redirecionamentos e do download OTA. O download com limite de tamanho confere contagem e SHA-256 durante a gravação temporária e só promove o arquivo validado. [Bridge HTTP](../src-tauri/src/http_bridge.rs) |
| Alta | Entrega OTA no servidor | O servidor calculava o hash do arquivo inteiro em memória e reabria o caminho para enviá-lo. Uma troca simultânea podia entregar bytes de outra versão. A verificação usa blocos e o download conserva o arquivo já aberto. [Rota OTA](../asbuildo-server/src/routes/ota.rs) |
| Alta | Assinatura Android | O build aceitava ferramentas de validação ausentes e podia selecionar resultado residual de outra variante. O script usa a saída arm64 de release, verifica pacote, ABI, versão, alinhamento e certificado e exige continuidade de assinatura. [Build Android](../scripts/build-android.ps1) |
| Alta | Dispositivos com páginas de 16 KiB | O APK 2.1.6 passou no alinhamento do ZIP, mas os quatro segmentos `PT_LOAD` da biblioteca nativa estavam em 4 KiB. O linker agora alinha o `cdylib` Android em 16 KiB. [Build Rust](../src-tauri/build.rs), [requisitos Android](https://developer.android.com/guide/practices/page-sizes) |
| Alta | Bluetooth Android | Pedidos simultâneos de permissão podiam resolver o callback errado. Uma tentativa de GATT cancelada também podia iniciar mais tarde ou alterar uma conexão nova. A atividade serializa a permissão e o bridge descarta callbacks e timeouts da tentativa anterior. [Atividade](../src-tauri/gen/android/app/src/main/java/com/asbuildo/app/MainActivity.kt), [bridge Android](../src-tauri/gen/android/app/src/main/java/com/asbuildo/app/AsbuildoAndroidBridge.kt) |
| Média | Navegação | O Voltar do Android podia navegar antes de fechar o diálogo. O bootstrap também podia sobrescrever um link inicial válido, e um link com ambiente ausente podia mudar a etapa do ambiente ativo. O roteador aplica a rota de entrada antes de canonicalizar e a atividade dá à interface a oportunidade de fechar o diálogo antes de voltar. [Roteamento](../js/app/shell/hashRouter.js), [atividade](../src-tauri/gen/android/app/src/main/java/com/asbuildo/app/MainActivity.kt) |
| Média | Exportação Android | Uma gravação interrompida podia deixar uma linha incompleta no MediaStore. Em API 29 ou posterior, a exportação grava como pendente, publica após fechar o stream e remove o registro se o fluxo falhar. [Bridge Android](../src-tauri/gen/android/app/src/main/java/com/asbuildo/app/AsbuildoAndroidBridge.kt) |
| Média | Snapshots | Rust e Node aceitavam um ID na URL e escreviam o ID diferente do corpo. Os dois retornam 400 para a divergência. [Rust](../asbuildo-server/src/routes/sync.rs), [Node](../scripts/dev-server.mjs) |
| Média | Persistência em disco | O fallback Rust podia confirmar uma gravação apesar de falha no `sync_all` ou no encerramento do journal. Agora propaga essas falhas e interrompe a operação se os dados necessários para recuperação estiverem ilegíveis. [Armazenamento](../asbuildo-server/src/disk_store.rs) |
| Média | Upload simultâneo | O lock de mídia Rust era adquirido depois de carregar todo o JSON dos uploads grandes. Agora a admissão acontece antes da leitura do corpo. [Sincronização](../asbuildo-server/src/routes/sync.rs) |
| Média | Migração local | A migração podia apagar o token de sincronização legado se a gravação no armazenamento novo falhasse. O valor antigo fica disponível para nova tentativa. [Sessão de sincronização](../js/domain/sessionSync.js) |
| Média | Biblioteca sincronizada | O envio em lote adotava a sessão reconciliada e conservava a base anterior da edição. Uma edição posterior para o valor original podia ser descartada. A base acompanha a sessão adotada. [Biblioteca](../js/app/controllers/libraryController.js) |
| Média | Build reproduzível | O wrapper Gradle passa a verificar o SHA-256 da distribuição. O manifesto Android declara `adjustResize` para entregar os insets do teclado à WebView. [Wrapper](../src-tauri/gen/android/gradle/wrapper/gradle-wrapper.properties), [manifesto](../src-tauri/gen/android/app/src/main/AndroidManifest.xml) |

## Pendências e limites

| Prioridade | Pendência | Evidência |
| --- | --- | --- |
| Alta | Atualizar a imagem Alpine do servidor e validar o container num ambiente representativo. | A série 3.20 encerrou suporte em 01/04/2026. [Dockerfile](../Dockerfile), [ciclo de suporte Alpine](https://alpinelinux.org/releases/) |
| Média | Decidir a política de backup para configurações e credenciais da trena no Android. | O arquivo local de configuração pode entrar no Auto Backup padrão. Uma exclusão precisa preservar a estratégia de recuperação de dados do aplicativo. [Documentação Android](https://developer.android.com/identity/data/autobackup) |
| Média | Disponibilizar as exportações em Android 8 e 9 por meio de destino escolhido pelo usuário. | O fallback grava no cache e o caminho apresentado pode sugerir que a exportação está em Downloads. [Bridge Android](../src-tauri/gen/android/app/src/main/java/com/asbuildo/app/AsbuildoAndroidBridge.kt) |
| Média | Testar a conclusão e a concorrência de trabalhos de impressão. | O bridge retorna sucesso após agendar a abertura da interface do sistema, antes do resultado do `PrintManager`. [Atividade](../src-tauri/gen/android/app/src/main/java/com/asbuildo/app/MainActivity.kt) |
| Média | Garantir monotonicidade dos ancestrais de sincronização entre abas e revisar a identidade de inclusões simultâneas no modo Pro. | Uma confirmação atrasada pode substituir a base mais nova no armazenamento. Em coletas isoladas, o mesmo tipo e ordinal geram a mesma identidade em dois aparelhos. [Mídia e IndexedDB](../js/app/adapters/measurementMediaAdapter.js), [percurso Pro](../js/domain/proSequence.js) |
| Média | Separar os arquivos de jobs de foto por identidade de sessão e tornar a limpeza recuperável. | Rust e Node ainda usam prefixo para limpar os jobs da sessão no diretório legado. IDs com ponto podem tornar o prefixo ambíguo. A rota de exclusão Rust também confirma o tombstone sem verificar se a limpeza dos jobs foi concluída. [Jobs Rust](../asbuildo-server/src/services/photo_jobs.rs), [jobs Node](../scripts/measurement-photo-jobs.mjs), [rota de sincronização](../asbuildo-server/src/routes/sync.rs) |
| Média | Estender o timeout web de rede à leitura do corpo da resposta. | O temporizador atual é encerrado após os cabeçalhos. A sincronização pode ficar pendente se o corpo atrasar. [Adapter de rede](../js/app/adapters/networkAdapter.js) |
| Média | Preservar o histórico quando o Voltar do navegador fecha um overlay na PWA. | O interceptador `popstate` ainda substitui a entrada de histórico já consumida nesse cenário. [Roteamento](../js/app/shell/hashRouter.js) |
| Média | Executar ensaio em aparelho Android com uma trena, teclado, fotos, impressão e atualização sobre a versão anterior. | ADB não encontrou aparelho ou emulador conectado nesta rodada. |
| Média | Reavaliar dependências transitivas após atualização coordenada de Tauri e reqwest. | A consulta OSV sobre os dois locks Rust retornou oito entradas. Há avisos de manutenção e um aviso de GLib da pilha de desktop Linux. O aviso de `cookie` depende de `PrivateJar` em processo que usa `fork`. [RustSec GLib](https://rustsec.org/advisories/RUSTSEC-2024-0429.html), [RustSec cookie](https://rustsec.org/advisories/RUSTSEC-2026-0594.html) |

## Linha de base da CI

No commit anterior às correções, passaram o smoke Node 20.19 e a verificação nativa do Tauri no Windows. A verificação Rust parou no Clippy e a suíte completa Node 22 registrou 97 falhas com 2.046 aprovações. Parte das falhas veio de testes com texto ou números em português executados no navegador com locale inglês. A execução local inicial também registrou intermitência em testes Playwright durante as tarefas concorrentes. [CI de `f202930`](https://github.com/danielcdes-create/asbuildo/actions/runs/45916100625)

A revisão ajustou as três iterações de blocos de tamanho fixo que falhavam no Clippy e configurou `pt_BR.UTF-8` no job de navegador. [CI com as correções](https://github.com/danielcdes-create/asbuildo/actions/runs/45974987455)

## Validação da revisão

- Passaram ESLint, TypeScript, Prettier, manifesto PWA Node (224 recursos), seis testes Python e a checagem de integridade dos objetos Git.
- O lote direcionado Node aprovou 91 de 92 casos. O caso restante foi interrompido por falta de espaço ao copiar a fixture da PWA. Após liberar o cache de compilação, a suíte offline passou em 4 de 4 casos, incluindo esse cenário de atualização.
- As regressões de navegação confirmaram Voltar com diálogo em pilha, o ambiente ativo diante de um link inválido e a abertura direta de Ajustes. O último caso passou isolado após timeouts do navegador local sob carga. Passaram também os sete testes da ponte Tauri em JavaScript.
- O workspace Rust passou nos 41 testes locais, incluindo os contratos HTTP e as regressões de fotos legadas e troca de arquivo durante a entrega OTA.
- `mega-audit`, `final-review` e `exhaustive-probe` passaram. A revisão estrutural aprovou 71 verificações, e o probe aprovou 65.
- A CI aprovou o smoke Node 20.19, o workspace Rust com Clippy, testes, build e manifesto PWA, e a verificação nativa Tauri no Windows. [Execução da CI](https://github.com/danielcdes-create/asbuildo/actions/runs/45974987455)
- O `npm audit` registrou zero alertas nas dependências do lock. A revisão Rust classificou os avisos OSV listados acima, e a árvore Android confirmou a ausência de GLib e da funcionalidade `PrivateJar` no alvo do APK.

A suíte integral com locale configurado passou 2.147 de 2.151 testes. Os quatro casos restantes eram a dependência PyMuPDF ausente no runner, a contagem desatualizada da documentação, a fixture de recarga que esperava perder a rota Home e a fixture BLE que instalava o mock após renderizar o botão. Os quatro ajustes de CI, documentação e testes foram feitos após o build do APK. A extração do PDF usa UTF-8 também no Windows. Os quatro casos passaram na reexecução dirigida. [Suíte integral](https://github.com/danielcdes-create/asbuildo/actions/runs/45974987455)

## Publicação Android

O APK 2.1.7 (20107) foi publicado na VPS em 27/11/2026. O pacote `com.asbuildo.app` contém exclusivamente a ABI `arm64-v8a` e usa o mesmo certificado da 2.1.6. O build passou no `aapt`, no `apksigner`, no alinhamento ZIP de 16 KiB e na inspeção dos quatro segmentos `PT_LOAD` da biblioteca dentro do APK, todos alinhados em 16 KiB.

| Evidência | Resultado |
| --- | --- |
| Commit do build | `c7f66bac1851da04a4f196b07bd6fe6c4df6e746` |
| Tamanho | 15.178.973 bytes |
| SHA-256 do APK | `2e19aa87cc63c3166800d77b3a9c0e157418a6b795da5df74012de94e09bb0b9` |
| Manifestos em HTTPS | `/api/apk/info` e `/api/v1/apk/info` devolveram os mesmos dados da versão 20107 |
| Download em HTTPS | `/apk` entregou o arquivo completo com cabeçalho, tamanho e SHA-256 conferidos a partir da VPS |
| Reversão | A versão 2.1.6 e seus manifestos ficaram em `.ota-backup-2.1.6-2e19aa87cc63c316` |

O Gradle compilou o Kotlin e empacotou o aplicativo pelo caminho alternativo para Windows sem privilégio de symlink. Esse caminho dispensa as tarefas `lintVital` e usa a biblioteca já produzida pelo build Rust. O health check pós-publicação confirmou o backend 2.1.5 saudável. A implantação do backend auditado e o ensaio de instalação em aparelho seguem pendentes.
