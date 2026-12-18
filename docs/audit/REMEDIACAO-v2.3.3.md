# Remediação da auditoria da v2.3.2 na v2.3.3

Baselines `49d2d23` e v2.3.2. A numeração corresponde ao relatório entregue em 18 de dezembro de 2026.

| Achado | Mudança |
|---|---|
| ASB-01 | A assinatura de fabricação inclui as cotas das zonas e a geometria compartilhada usada de referência. Um projeto com zona hospedada de revisão anterior precisa ser reavaliado. |
| ASB-02 | Os documentos indicam a aprovação limitada ao envelope e apresentam suas condicionantes. A aprovação formal exige responsável identificado. |
| ASB-03 | A aprovação grava a evidência e a avaliação da revisão aprovada. A Revisão inclui o relatório e o JSON do mesmo estado no snapshot. |
| ASB-04 | A lista de corte usa a precisão canônica para peças, chapas e fita em mm, cm ou m. |
| ASB-05 | O TXT e o PDF aplicam a mesma política de folgas à lista de corte. |
| ASB-06 | O prumo de projeto focado usa a altura medida e exige indicação do sentido. A ordem das alturas não altera o comprimento. |
| ASB-07 | A recoleta mantém as observações para consulta e omite a referência segura enquanto não houver exceção registrada. |
| ASB-08 | O painel técnico de pendências consulta a classificação metrológica das etapas aplicáveis. |
| ASB-09 | A exportação de um projeto arquivado consulta o escopo do projeto selecionado. |
| ASB-10 | O CAD JSON publica somente conflitos de medidas do escopo exportado. |
| ASB-11 | A situação publicada usa o estado vigente do projeto e preserva a data histórica da conclusão. |
| ASB-12 | A base da sincronização após conflito representa o documento aceito. A exclusão remota recupera a versão local mais recente. |
| ASB-13 | A substituição após conciliação grava a obra do documento conciliado no corpo e no índice. |
| ASB-14 | O merge filtra observações antigas individualmente e conserva as variantes coletadas depois do reinício. |
| ASB-15 | A movimentação com variantes pendentes é bloqueada até que o operador resolva os conflitos. |
| ASB-16 | A movimentação só avança com os originais necessários disponíveis e verificados. |
| ASB-17 | A duplicação atribui novas identidades à foto e aos assets, copia os bytes e informa sucesso depois da gravação. |
| ASB-18 | O merge aplica a exclusão do projeto às novas fotos cotadas vinculadas ao projeto excluído. |
| ASB-19 | A retenção de uploads temporários começa na recepção pelo servidor. A data de captura continua nos metadados. |
| ASB-20 | O importador de backup permite ausências declaradas, preservando a validação das imagens presentes. |
| ASB-21 | Os marcadores de exclusão conservam autoridade após novas exclusões. Mongo mantém o corpo histórico dos snapshots explicitamente excluídos. |
| ASB-22 | O cancelamento do diálogo interrompe o envio do diagnóstico à IA. O diálogo descreve os dados técnicos enviados. |
| ASB-23 | Aplicar uma sugestão deixa o croqui em sua galeria. O filtro também cobre cópias legadas com os mesmos bytes. |
| ASB-24 | A resposta do pipeline associa o resultado aos IDs da lista submetida, respeitando o estado atual de exclusão. |
| ASB-25 | Uma falha ao persistir os croquis impede a mensagem de sucesso e reverte a atualização em memória. |
| ASB-26 | A limpeza da ponte Tauri também esvazia o cache de chaves que não cabiam na WebView. |
| ASB-27 | A seleção de idioma atualiza a sessão antes de repintar os controles de Ajustes. |
| ASB-28 | Leituras em edição usam um rascunho local identificado por sessão e etapa, sem alterar a observação confirmada. |
| ASB-29 | O resultado da IA perde validade quando contém instrução de aguardar assinatura que já ocorreu. O estado enviado segue a avaliação determinística. |
| ASB-30 | O servidor Rust valida as assinaturas dos manifestos de APK e EXE com a mesma chave fixada no cliente nativo. |


## Compatibilidade e verificação

O schema de sessão continua em 10 e o DDL MongoDB em 7. A mudança de assinatura em zonas dependentes de geometria compartilhada pode reabrir uma aprovação anterior. As revisões originais continuam no histórico. O operador pode recuperar o rascunho de leituras no mesmo dispositivo e na mesma unidade.

Para uma nova aprovação, confira o responsável e a identidade do projeto. Compare o cabeçalho, as peças e as condicionantes entre o TXT e o PDF. Em transferências, resolva primeiro os conflitos e disponibilize os arquivos originais das fotos. Os marcadores de exclusão de snapshots permanecem válidos após novas exclusões.

Os testes `test/audit-v233-*.test.js`, as regressões históricas, a integração Mongo e os casos do servidor verificam os contratos. A execução física com D9 Pro, TalkBack e impressão nativa exige o equipamento correspondente.


| Verificação | Abrangência |
|---|---|
| `audit-v233-domain.test.js` | Parede hospedeira, aprovação, snapshot, precisão de corte, folga, prumo, recoleta, pendências, CAD e síntese de IA. |
| `audit-v233-sync.test.js` | Respostas 409/410, mudança de obra, reinício e exclusão concorrentes, conflito, foto indisponível, duplicação e backup parcial. |
| `audit-v233-privacy.test.js` e `audit-v233-native.test.js` | Origem dos croquis, exclusão do envio, falha de gravação e limpeza com a WebView sem espaço. |
| Playwright | Consentimento, idioma, exportação de projeto arquivado, leitura parcial, múltiplas abas, PWA offline e servidor local. |
| Integração MongoDB | Replica set local, transações, retenção de snapshots, fotos antigas e ida e volta de mídia de 16 MiB. |
| Contratos HTTP Rust | Rejeição de APK ou EXE sem assinatura e streaming estável com substituição do arquivo. |

## Distribuição

Use a sequência de `AGENTS.md` com o checkout limpo antes dos builds. O pacote Linux contém o binário musl e a aplicação PWA. Os canais de APK e EXE exigem manifesto assinado com a chave oficial e confirmação de versão, tamanho e SHA-256. Preserve o backup OTA da VPS para rollback.

## Complemento da v2.3.4

A suíte completa da tag v2.3.3 detectou reaproveitamento do rascunho após `Refazer` ou mudança da referência de uma cota. Agora o rascunho parcial é invalidado por ambas as ações e fica vinculado à revisão da própria observação. Um trio preenchido passa pelo fluxo normal de confirmação. As suítes de fluidez, posicionamento e retomada cobrem os três comportamentos.

O relatório de aprovação limitada ao envelope e o nome do ZIP, que inclui o projeto, têm asserções atualizadas nas regressões históricas.
