# Remediação da auditoria v2.3.4

A linha de base continua em [Achados](ACHADOS.md). A matriz registra a remediação da v2.3.5 e o fechamento dos três itens complementares na v2.3.6.

| Achado | Implementação |
| --- | --- |
| ASB-24-01 | Quantitativos, diagonais e prumos usam o projeto ativo. Chaves antigas ambíguas ficam fora do relatório focado. |
| ASB-24-02 | Parâmetros de circulação entram na assinatura de fabricação. O formato `fab1_` e as assinaturas sem parâmetros são preservados. |
| ASB-24-03 | MongoDB e disco do Node filtram tombstones antes e depois do merge. MongoDB devolve conflito ao tentar trocar o tipo de um asset. |
| ASB-24-04 | Sync, restauração e preparação de mídia descartam resultados de operações anteriores à limpeza. |
| ASB-24-05 | Driver MongoDB 7.10 mantém compatibilidade com Node 20.19. O lockfile resolve o semver corrigido. O job Kotlin prepara os arquivos Gradle gerados com a versão Tauri do lockfile. |
| ASB-24-06 | Rust retém `safeMm` na recoleta sem aceitação, respeita o papel declarado e reconhece campos de obstáculo com prefixo de projeto. |
| ASB-24-07 | Evidência de projeto e poda de conflitos ajustadas. JS e Rust compartilham a assinatura `v3` de conclusão. A migração de assinaturas `v2` é validada pelo cliente antes de promover uma conclusão legada. |
| ASB-24-08 | Rotação em oito horas com cinco minutos de graça após o horário previsto, sem prolongar tokens antigos se o servidor ficar ocioso. |
| ASB-24-09 | Buckets de sync usam endereço do socket ou identidade Tailscale validada. O Node já tinha limite global de 2.048 buckets. |
| ASB-24-10 | Cliente confirma o croqui após gravá-lo. A fila retém prazos que falharam na limpeza, o Node aplica cota de 256 MiB e os stores em disco podam uploads sem referência após 24 horas. |
| ASB-24-11 | O auditor Node percorre corpos por cursor e o Rust executa as sete checagens. Marcadores novos para IDs de snapshot desconhecidos têm prazo de 30 dias. O índice de `savedAt` atende à ordenação global com filtro `$ne` e foi mantido. [Ordenação com índices MongoDB](https://www.mongodb.com/docs/manual/tutorial/sort-results-with-indexes/) |
| ASB-24-12 | UI e relatórios do conjunto da pia usam unidade e idioma do projeto e preservam a dimensão observada. |
| ASB-24-13 | A limpeza cancela a geração de conexão BLE em curso. A checagem física com a trena continua em aberto. |
| ASB-24-14 | Operações Pro, alterações de escopo selecionadas, controles do guia e ações auditadas da Revisão tratam falha de gravação com rollback. |
| ASB-24-15 | O texto do runtime, da atualização e da tela cheia acompanha o runtime e o idioma. |
| ASB-24-16 | Ajuda, referências da D9, miniaturas e controles de campo receberam versões em inglês na v2.3.5. A v2.3.6 inclui textos técnicos do guia, perfis, papéis dimensionais, peças da pia, contatos e referências de posicionamento. As variantes numeradas usam modelos comuns e preservam siglas, unidades e fórmulas. |
| ASB-24-17 | Os controles de coleta, o autosave, as alterações Pro e as ações auditadas da Revisão preservam o documento congelado até a reabertura explícita. |
| ASB-24-18 | O Compose usa `.env` e os defaults da imagem. [Precedência no Docker Compose](https://docs.docker.com/compose/how-tos/environment-variables/envvars-precedence/) |
| ASB-24-19 | O pacote de auditoria inclui os caminhos vigentes, o dossiê completo e falha antes de copiar quando falta um arquivo obrigatório. |
| ASB-24-20 | Fluxos de importação e servidor rejeitam imagens com estruturas truncadas no caminho de remoção de metadados. |
| ASB-24-21 | A síntese de revisão verifica sessão e limpeza após consentimento e resposta. |
| ASB-24-22 | HTML e APIs compartilham a política de rede para emissão do cookie. |
| ASB-24-23 a 25 | Ajustes de área segura e alvo tátil, varredura de temporários em falhas de leitura e limite de 500 caracteres em notas livres. |
| ASB-24-26 e 27 | Referências históricas redirecionadas para a consolidação. O modelo de dados distingue limite de consulta, retenção ativa e marcadores. |
| ASB-24-28 | `checkJs` ativo por padrão. Efeitos de tema, áudio e tela usam o adaptador. Exceções ESLint restritas aos globais de imagem usados. |
| ASB-24-29 | Stub de anotação raster, seu teste e função Python sem chamadores removidos na v2.3.5. A v2.3.6 divide os nove módulos identificados na auditoria. As separações abrangem catálogos, exportação ilustrada e DXF, planicidade, percurso, etapas de projeto, avaliação de medidas, rascunhos de coleta, recuperação, sincronização e controles OTA. |
| ASB-24-30 | Merge de escopo por campo e rollback das imagens novas em transferência de projeto. |
| ASB-24-31 | O probe percorre o grafo estático completo do frontend e a cobertura opcional por camada preserva os pisos do domínio. Na v2.3.6, servidor, núcleo e Tauri compartilham o lockfile raiz e resolvem uma única versão de `reqwest`. Os clientes HTTP mantêm a mesma cadeia de confiança WebPKI. [Workspace Cargo](https://doc.rust-lang.org/cargo/reference/workspaces.html) |

## Verificações da v2.3.5

- `check:fast`, 2.058 testes unitários, `audit`, `review` e `probe` passaram. Cobertura do domínio de 94,71% em linhas, 80,60% em ramos e 98,20% em funções.
- Clippy passou com `-D warnings` no workspace e no Tauri. Passaram 57 testes Rust no workspace e cinco no Tauri.
- Passaram 17 testes direcionados de navegador e servidor. Após ajustar o autosave de documentos congelados, os seis casos direcionados à navegação, ao percurso Pro e ao servidor Rust passaram novamente. Os geradores Node e Rust validaram o mesmo manifesto PWA final.
- `npm run coverage -- --scope=all` passou com os pisos do domínio ativos e exibiu as métricas informativas de app e UI.
- `npm audit --audit-level=moderate` encontrou zero vulnerabilidades. O pacote de auditoria reuniu 114 arquivos. O Compose foi validado na VPS com a configuração da candidata.
- A integração em um banco temporário do Atlas passou em 22 cenários. A leitura de produção antes do deploy encontrou nove coleções e zero documentos inválidos. Havia um índice novo por aplicar, uma referência histórica sem mídia e quatro imagens pendentes.
- O teste de paleta agora instala o adaptador de tema, os testes de recuperação simulam cursores MongoDB e o teste de Revisão confirma o bloqueio e reabre o documento antes de editar. O job Kotlin gera as classes de atividade a partir dos templates Tauri e Wry fixados pelo lockfile. As três suítes passaram na repetição local após os ajustes apontados pela primeira execução do CI.

## Verificações da v2.3.6

- Passaram os cinco gates rápidos, 2.060 testes unitários, a auditoria, a revisão e o probe do grafo de módulos. Os nove arquivos identificados em ASB-24-29 ficaram abaixo de 2.300 linhas após a separação. O pacote de auditoria inclui os módulos extraídos e reuniu 144 arquivos sem faltas.
- A cobertura por camada passou com os pisos do domínio ativos. O domínio atingiu 94,88% em linhas, 80,62% em ramos e 98,20% em funções. O manifesto PWA foi validado pelos geradores Node e Rust.
- Clippy passou no núcleo e servidor e no Tauri. Passaram 57 testes Rust de núcleo e servidor e cinco do aplicativo nativo. A resolução do Cargo apresenta apenas uma versão de reqwest, 0.13.5. O Compose da candidata foi validado na VPS.
- Passaram 46 testes direcionados de navegador, recuperação e servidor, incluindo posicionamento, coleta da pia, biblioteca, percurso Pro, Revisão, temas e português e inglês.
- O teste de localização verifica cobertura das etapas do guia, referências de medição, a fórmula de inclinação e os identificadores de componentes da pia. A auditoria npm encontrou zero vulnerabilidades.

## Validação externa pendente

- **PEND-01.** Nenhum certificado de assinatura de código foi encontrado no repositório pessoal de certificados do Windows. Authenticode exige provisionamento.
- **PEND-02 e PEND-03.** O `adb` não encontrou aparelho conectado. Ficam pendentes a homologação física Android com a trena Mileseey D9 Pro, TalkBack, impressão nativa e confirmação de BLE com R8 antes de ativá-lo em produção.
