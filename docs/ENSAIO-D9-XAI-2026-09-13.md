# Ensaio D9 Pro e xAI — 13/09/2026

## xAI: execução real concluída

- Entrada fornecida pelo usuário: `20250628_084915.jpg` (cozinha). Original preservado; entrada reencodificada pelo compressor do app antes do envio.
- Consulta autenticada ao endpoint oficial de modelos: HTTP 200; `grok-imagine-image` disponível.
- Uma edição real via `/v1/images/edits`, usando `measurement-line-drawing-v1`. Nenhum fallback para geração criativa.
- Início: `2026-09-13T23:52:25.485Z`; término: `2026-09-13T23:52:45.250Z`.
- Job: `req_c8d88b77-ad2c-40a0-8687-eeefc54bf4de`, estado `ready`. Modelo solicitado: `grok-imagine-image`; a resposta não informou identificador do modelo efetivamente retornado.
- Raster recebido: JPEG real. Resultado passou pela normalização do app: 66.678 bytes.
- SHA-256 final: `1c23e56468af229a2415c65e972070cbbd838eacb1c50deeeada1b0101f00544`.
- Inspeção visual: disposição geral de geladeira, bancada, fogão, tanque, janela e luminárias mantida; detalhes simplificados. Não há cotas numéricas geradas. Não certifica fidelidade geométrica; posicionamento vetorial continua exigindo revisão por base.

Arquivos: [croqui normalizado](../artifacts/ensaio-d9-xai/imagine-normalizado.jpg), [entrada normalizada](../artifacts/ensaio-d9-xai/original-normalizado.jpg), [metadados do ensaio](../artifacts/ensaio-d9-xai/ensaio.json).

## D9 Pro: dez aquisições concluídas; habilitação do perfil autorizada

Credenciais existentes disponíveis. A primeira varredura dirigida não encontrou a trena durante a preparação. A segunda encontrou a D9 Pro. Handshake: firmware 4.2, protocolo 3.3, hardware 1.0. Referência traseira confirmada pelo usuário. Após o ensaio, o usuário solicitou explicitamente habilitar o disparo no app. A receita comprovada foi integrada somente no perfil ensaiado; o controle independente de emissão continua não habilitado.

Registro sanitizado: [frames e observações](../artifacts/ensaio-d9-xai/d9-20260913T235706Z.jsonl). Horários abaixo em UTC (no Brasil, ainda 13/09).

| Ensaio | Resultado |
| --- | --- |
| Inicialização | DP9 = 0, sequência 6; não representa aquisição nova. |
| Controle pelo botão físico | 23:58:02.842, DP9 = 2126 mm, sequência 9. Usuário confirmou visor e referência traseira. |
| DP10 falso isolado | ACK e DP10 falso, sem DP9 na janela de 8 s. Usuário informou que o ponto não apagou. |
| DP10 verdadeiro isolado | ACK e DP10 verdadeiro, sem DP9 na janela de 8 s. Usuário informou ausência de medida nova; ponto apagou depois, sem instante ou causa determinados. |
| Verdadeiro, espera de 8 s, falso | 00:01:26.912, DP9 = 2133 mm, sequência 19, 577 ms após transmissão de falso. Usuário confirmou 2133 mm sem tocar em qualquer botão durante a sequência. |
| Repetição 1 da sequência | 00:03:52.412, DP9 = 2133 mm, sequência 27. |
| Repetição 2 da sequência | 00:04:03.749, DP9 = 2133 mm, sequência 33. |
| Repetição 3 da sequência | 00:04:15.032, DP9 = 2133 mm, sequência 39. |

A receita comprovada neste ensaio é DP10 verdadeiro → espera de 8 s após ACK → DP10 falso. O intervalo é o utilizado no ensaio, não um mínimo estabelecido. As três repetições apresentam frames distintos com o mesmo valor, confirmadas conjuntamente pelo usuário. Após mover a trena, foram obtidos seis resultados de 1979 mm, três deles após reconexão com novo epoch e o mesmo firmware. O usuário confirmou o visor e ausência de qualquer botão pressionado desde a mudança de posição; informou ponto apagado ao final. Os controles sem comando de 8 s, no novo alvo e após reconexão, não receberam DP9. O DP9 = 0 da nova inicialização foi excluído da contagem.

**DP10 falso não está validado como comando de desligamento da emissão:** foi seguido por uma aquisição na sequência candidata. Não deve ser usado como cancelamento físico ou desligamento automático. Os nomes `laser-on`/`laser-off` presentes no log são rótulos experimentais do gravador, não semântica física certificada. ACK, DP10 reportado e observação do ponto são evidências distintas.

`tools/tuya-recon/field_trial.py` registra frames por sequência, ACKs, DPs 8/9/10, firmware/protocolo/hardware e observações do visor. Só admite as escritas booleanas de DP10 já observadas; não enumera comandos. Logs omitem endereço, chaves e payloads de autenticação. A evidência física depende da preparação, controles e dez aquisições descritos no §20.4 da nota técnica.



## Consolidação dos dez ciclos

Plataforma: Windows, Python/Bleak, gravador local; não é ensaio do botão no navegador. Payload de preparação `0a010101`, espera de 8 s após ACK, payload de aquisição `0a010100`, janela de observação de 3 s. ACK limitado a 12 s no gravador, sem reenvio pelo driver de ensaio; o transporte vendor pode retransmitir. Esses limites de ensaio não estabelecem uma política validada de timeout para produção.

| Ciclo | TX falso / ACK seq | DP9 seq | mm | TX falso → DP9 |
| --- | --- | --- | --- | --- |
| sequencia-off-on-off | 16 / 16 | 19 | 2133 | 577 ms |
| rep01-adquirir | 24 / 24 | 27 | 2133 | 564 ms |
| rep02-adquirir | 30 / 30 | 33 | 2133 | 689 ms |
| rep03-adquirir | 36 / 36 | 39 | 2133 | 634 ms |
| alvo-b-01-adquirir | 42 / 42 | 45 | 1979 | 687 ms |
| alvo-b-02-adquirir | 48 / 48 | 51 | 1979 | 691 ms |
| alvo-b-03-adquirir | 54 / 54 | 57 | 1979 | 626 ms |
| reconexao-01-adquirir | 10 / 10 | 13 | 1979 | 696 ms |
| reconexao-02-adquirir | 16 / 16 | 19 | 1979 | 874 ms |
| reconexao-03-adquirir | 22 / 22 | 25 | 1979 | 629 ms |

Todos os dez ciclos tiveram ACK antes do DP9, sem falha na janela de observação. O DP9 espontâneo (`responseTo = 0`) veio após DP10 falso → verdadeiro. Não carrega ID de operação: a correlação é temporal em ensaio controlado, com confirmação humana de ausência de botão físico. Os testes isolados desfavoráveis permanecem registrados acima.

Evidências: [ciclos estruturados](../artifacts/ensaio-d9-xai/ciclos.json), [log da reconexão e confirmação final](../artifacts/ensaio-d9-xai/d9-20260914T001137Z.jsonl). Os valores de 2133 mm foram confirmados por bloco; o usuário confirmou 1979 mm após a primeira aquisição no novo alvo e ao final, não individualmente a cada ciclo.

## Limites e decisão de entrega

A receita demonstrou aquisição nesta unidade, com firmware 4.2, protocolo 3.3 e hardware 1.0. O usuário substituiu a orientação anterior de manter o disparo desabilitado pela solicitação explícita de resolver a integração e habilitá-lo. A habilitação fica restrita a esse perfil e à receita completa; não se generaliza para outros firmwares nem transforma DP10 em estado físico da emissão.

O gate integral da §20.4 não é declarado concluído sem ressalvas: os estados físicos iniciais ligado/desligado não foram controlados e testemunhados em cada variação, e não houve ensaio provocado de timeout ou retransmissão. Não houve captura adicional do Smart Life; essa captura é condicional à existência de controle de medição no app de referência. Essas limitações permanecem documentadas. A ausência de certificação do desligamento e de referência remota diz respeito às capabilities independentes de emissão e referência; não anula as dez aquisições demonstradas. A referência traseira foi informada pelo usuário e deve continuar registrada como `userConfirmed`.

O contrato de habilitação exige reserva do destino antes do envio, uma operação por conexão, uso da espera ensaiada, assinatura de conclusão com DP9 novo após o ciclo observado e tratamento de timeout/cancelamento sem retransmitir o disparo. ACK ou DP10 isolado não concluem a aquisição. Respostas tardias não podem preencher outro campo nem cair na recepção física. Não há comando de cancelamento físico certificado: cancelar interrompe a espera e associação no app, sem prometer apagar o ponto. `setLaserEmission` e `remoteReference` continuam `unverified`.

A execução física acima usou Python/Bleak. A integração do botão no navegador foi implementada depois do ensaio. A evidência física continua sendo a execução Python/Bleak; testes do navegador usam hardware simulado. A validação executada antes dessa integração foi: 56 testes de BLE/protocolo aprovados, lint e typecheck aprovados; precache PWA regenerado. O adaptador já foi corrigido para não converter DP10 em emissão física observada.

## Contrato implementado no aplicativo

- Perfil `d9-tuya-4.2-3.3-1.0`, evidência `d9-field-2026-09-13-ten-cycles`. Firmware, protocolo e hardware são conferidos no handshake; DP8 precisa confirmar milímetros (118) antes do envio e no resultado.
- Cada toque reserva sessão, medida, slot vazio, revisão do formulário, contexto físico e conexão. O usuário seleciona a referência conferida no visor; cada toque confirma o preparo do ponto indicado. Não há tripla automática para pontos espaciais.
- DP10 verdadeiro, ACK, espera de 8 s, DP10 falso. Só o ACK seguido do pulso falso → verdadeiro e DP9 novo encerra a aquisição. A assinatura fica restrita à ordem observada nos dez ciclos. No cenário T-BLE-07 (distância antes do ACK), o perfil recusa a leitura e exige reconexão, em vez de assumir correlação não ensaiada.
- Timeout de ACK de 12 s e janela de conclusão de 3 s após envio do falso; limites operacionais conservadores do ensaio. Não há reenvio automático. Cancelamento, erro, timeout, troca de alvo ou desconexão invalidam a reserva; a conexão incerta precisa ser renovada.
- A leitura retorna só ao campo reservado e guarda `trigger=app`, operação, evento, epoch, firmware, perfil, evidência e referência `userConfirmed`. Eventos remotos não entram também no preenchimento da escuta física.
- A observação física da emissão continua desconhecida; o indicador por fase acrescentado em 14/09 está descrito abaixo. Cancelar interrompe o processamento local, sem enviar um suposto comando de desligamento.

## Validação da integração

- Regressão focada: **121 testes aprovados, zero falhas**, cobrindo adaptador, protocolo, leituras, formulário, roteador de aquisição, persistência de evidência e controladores. Log: `tmp/remote-trigger-regression.log`.
- Chromium: fluxo com `index.html`, contexto, shell e wiring reais, substituindo somente a dependência da trena por simulador. Clique de conexão, seleção de referência, botão habilitado, preenchimento de slot, proveniência e cancelamento verificados. [Captura do controle](../artifacts/ensaio-d9-xai/controle-remoto-app.png). Esse teste não é descrito como novo ensaio físico pelo navegador.
- Lint e verificação de tipos aprovados. Cache PWA regenerado para incluir o perfil e o controlador novos.
- Um teste antigo de importação ainda esperava texto de limite de 12 MB; foi atualizado para conferir o limite configurado de 150 MB já adotado no backup com fotos. Sem alteração adicional na política de importação.

Uso: recarregar o app, conectar em **📡 Trena**, abrir **Medir com a D9 Pro pelo app**, selecionar a referência conferida no visor e tocar em **Medir pelo app** para o ponto indicado. Uma aquisição leva aproximadamente 9 s; cada novo ponto exige preparo e novo toque.

## Correção de conexão no navegador — Illegal invocation

Após a habilitação, o usuário encontrou `Illegal invocation` ao conectar. O erro foi reproduzido com temporizadores nativos do Chromium: guardar `setTimeout`/`clearTimeout` em um objeto e chamá-los como métodos mudava o receptor exigido pelo navegador. Os temporizadores padrão do handshake e da aquisição agora ficam vinculados a `globalThis`; a injeção de relógios de teste permanece disponível. Os testes anteriores no Node e o smoke de interface com adaptador simulado não cobriam essa diferença do navegador. A regressão de conexão/formulário aprovou 39 testes.

Regressão adicional: `test/laser-adapter-browser.test.js` aprovada no Chromium com o adaptador real, GATT cifrado simulado e timers nativos, sem injetar relógio. Cobriu handshake, espera real de 8 s, nova distância, cancelamento e desconexão. Lint e tipos aprovados. PWA atualizado para `9a612a4a6616f387`. O servidor local usado pelo Tailscale estava parado e foi reiniciado; GET local do adaptador e manifesto confirmou HTTP 200 e a correção. A checagem direta da URL HTTPS neste PC expirou; não foi declarada verificação externa bem-sucedida.

### Indicador de emissão durante aquisição — 14/09/2026

A interface acompanha as fases do ciclo D9 verificado: ligada durante preparo e espera da leitura; desligada fora do ciclo, inclusive após parear. Por preferência do usuário, a interface não exibe o qualificador “estimada”. Esta é uma projeção de interface do ciclo remoto, não telemetria física: `observedLaserState` permanece `unknown`, sem alterar comandos, capacidade de controle ou evidência persistida. Cancelamento/erro que exige reconexão retorna a estado desconhecido; desconexão mostra sem conexão. Botões físicos fora do ciclo não são acompanhados por esta projeção.

Regressão focada: 40 testes aprovados (adaptador, aquisição no guia e indicador).
