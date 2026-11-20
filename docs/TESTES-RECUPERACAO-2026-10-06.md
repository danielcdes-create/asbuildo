# Testes adicionais de recuperação — Asbuildo — 06/10/2026

**Registro histórico da primeira etapa, antes das correções:** foram criados **86 testes executáveis** para os contratos da [auditoria adversarial](AUDITORIA-ADVERSARIAL-CONVERGENCIA-2026-10-06.md). A execução conjunta no checkout local, Node 24.14.0, terminou em **30 passaram / 56 falharam / zero cancelamentos, `skip` ou `todo`**, exit 1, em 25,829 s. Nenhuma correção do produto foi implementada nesta etapa.

As 56 falhas são assertions do comportamento correto ainda não atendido. Não há inversão de expectativas para legitimar defeitos, wrappers de falha esperada, leitura de resultados históricos ou snapshots usados como substituto de execução. Os controles positivos e as falhas tiveram as mesmas contagens na execução isolada e na conjunta com concorrência 4.

## Como executar

```text
npm run test:recovery
```

Esse comando seleciona todas as suítes de recuperação datadas, incluindo as suplementares criadas na implementação. A tabela histórica abaixo registra as quatro suítes originais. Os arquivos também entram no glob normal de `npm test`; portanto o gate completo passa a expor os defeitos já demonstrados. O verde anterior de 1.895 testes pertence ao estado da auditoria antes da inclusão. Não foi repetida a suíte completa nem a cobertura nesta etapa de testes.

Para um arquivo específico, por exemplo:

```text
node --test --test-reporter=tap test/recovery-sync-2026-10-06.test.js
```

Chromium do Playwright precisa estar disponível, como nas suítes browser existentes. ESLint com `--max-warnings 0` e Prettier passaram nos sete arquivos novos de teste/helper e no formato do `package.json`. `pwa:check` passou e o manifesto existente foi preservado. Isso não elimina as falhas anteriores de tipos e formatação do restante do projeto.

## Cobertura e resultado históricos anteriores às correções

| Suíte | Casos | Passaram | Falharam | Contratos exercitados |
|---|---:|---:|---:|---|
| [Domínio](../test/recovery-domain-2026-10-06.test.js) | 38 | 12 | 26 | DG01–DG10, A-DG01/A-DG02; aprovação real, snapshots, geometria derivada, papéis, import contraditório, conflitos e publicação JSON/DXF/corte |
| [Sincronização](../test/recovery-sync-2026-10-06.test.js) | 18 | 6 | 12 | SP01–SP08; ancestral/409, bytes no IndexedDB real, ACK parcial, exclusão, aba suspensa, 201 tombstones, snapshots e índice de disco corrompido |
| [Interface](../test/recovery-ui-2026-10-06.test.js) | 12 | 4 | 8 | UI-01–UI-07 e apresentação DG08; quota, ordem de FileReader, editor/sessão, pausa BLE, Pro vazio, idioma, mover cômodo e foco 390/1440 px |
| [Operação](../test/recovery-operations-2026-10-06.test.js) | 18 | 8 | 10 | OP01–OP04 e controles OP06; HTTP em subprocesso, worker real com builds sintéticas, limpeza parcial, árvore vulnerável e referências de croqui por sessão |
| **Total** | **86** | **30** | **56** | **30 dos 31 achados principais e os dois alertas P3 possuem cenários nesta suíte** |

**OP05** continua coberto pelos próprios gates `lint`, `format:check`, `typecheck`, testes e entrega. Não foi criado um teste redundante que apenas execute esses gates dentro de outro teste ou aceite seus erros como sucesso. **OP06** tem controles de referência/recuperação sintética que passam; isso não recupera o croqui real nem fecha a pendência de dados.

### DG08: distinguir aquisição e verificação

O teste de domínio passa: trena 140/150/145 tem amplitude 10 mm e tolerância de aquisição 15 mm; a API identifica o critério técnico legado de 5 mm, mantém a regra em `fail` e impede aprovação. Não é necessário relaxar esse critério para fazer a suíte passar.

A regressão de UI executa a coleta real e abre Conferência/Medidas. **No baseline anterior às correções**, ela falhou porque a revisão não apresentava o limiar de 5 mm, embora mostrasse linha coletada `OK`, pendência crítica genérica e “Auditoria OK”. **Na implementação atual, o cenário passou:** guia e revisão apresentam a distinção, preservando o critério de 5 mm e o bloqueio técnico. A diferença numérica 15/5 isoladamente não é tratada como defeito.

## Isolamento, controles e limites

- Fixtures próprias usando APIs, adapters, controllers, componentes e composição da aplicação atuais. Domínio usa o gate real; import/export usa escopo e passos normais. O hook de inspeção da UI é acrescentado apenas em memória ao servidor de teste.
- Fotos de SP02 usam PNG sintético capturado pelo controller e IndexedDB real do Chromium. Clones conferem namespace, bytes/hash e preservação da origem; isso não simula expulsão real do storage pelo sistema operacional.
- Rede, credenciais, IA e BLE são controlados por fixtures e barreiras assíncronas. Não há xAI real, leitura de `.env`, Atlas, dados de campo ou perfil instalado do navegador. Stores de disco ficam em diretórios temporários verificados antes da remoção; contextos e servidores são fechados também nas falhas.
- OP01 isola crashes em subprocessos; uma URI inválida não derruba o processo que executa os demais testes. OP02 usa `sw.js` real com módulos V1/V2 sintéticos; os controles demonstram boot offline e atualização/ativação integral V2, sem afirmar incompatibilidade entre dois releases reais.
- OP03 distingue cache ainda presente após erro/`delete=false` de remoção concorrente já concluída. Uma falha parcial não deve restaurar os dados cuja exclusão foi confirmada, nem anunciar limpeza integral.
- OP04 é um guard do lockfile para o advisory conhecido, sem ensaio de exploração. OP06 usa o auditor real com uma API Mongo somente leitura sintética; recuperar bytes de um cômodo não fecha outra referência com o mesmo ID local.
- Controles passam para nova leitura/revisão, dimensões livres/externas válidas, import coerente, percurso completo, conflito resolvido, sincronização com ancestral, bytes staged/committed, delete com ACK, português, foco, autorização HTTP e recuperação de croqui por identidade.

Não houve homologação de câmera, IME, microfone, laser/BLE físico, leitores de tela, CAD comercial ou base real. Esses aceites permanecem no [plano de recuperação](PLANO-RECUPERACAO-2026-10-06.md). Não fechar um ID só porque outro cenário ou controle do mesmo ID passou.

## Evidências e próximo uso

O [resultado conjunto por caso/ID](../artifacts/recovery-tests-2026-10-06/combined-summary.json) e o [log TAP completo](../artifacts/recovery-tests-2026-10-06/combined.log) registram a execução. Há também [resumo de domínio](../artifacts/recovery-tests-2026-10-06/domain-summary.md), [resumo de sync](../artifacts/recovery-tests-2026-10-06/sync-summary.json), [qualidade dos arquivos novos](../artifacts/recovery-tests-2026-10-06/new-files-quality.json), [conferência de preservação](../artifacts/recovery-tests-2026-10-06/verification.json) e [manifesto de hashes](../artifacts/recovery-tests-2026-10-06/evidence-manifest.json).

O código de produto, os testes anteriores e os artefatos da auditoria foram preservados. Mudanças desta etapa: testes/helpers, um comando no `package.json`, documentação de execução e evidências. As versões anteriores dos quatro documentos atualizados foram guardadas na pasta de evidência.

Durante a recuperação, corrigir cada contrato na ordem da [fila canônica](PLANO-PENDENCIAS.md), executar primeiro os casos relacionados e depois o gate final no mesmo estado. Manter as assertions corretas; não apagá-las, enfraquecê-las ou converter falhas em `todo` para obter verde.

## Execução após implementação

As sete suítes atuais passaram conjuntamente: **142 testes, 142 aprovações, zero falhas/cancelamentos/skip/todo**, Node 24.14.0, concorrência 4, em 139,72 s. [Log atual](../artifacts/recovery-implementation-2026-10-06/recovery-final.log). Os logs anteriores 86/30/56 permanecem preservados na pasta histórica.

| Suíte atual | Casos | Resultado |
|---|---:|---|
| Domínio original | 38 | 38 passaram |
| Invariantes suplementares de domínio | 19 | 19 passaram |
| Sincronização ampliada | 30 | 30 passaram |
| Interface original | 12 | 12 passaram |
| Interface/limpeza suplementar | 9 | 9 passaram |
| Operação ampliada | 28 | 28 passaram |
| Lease PWA com app/worker reais | 6 | 6 passaram |
| **Total** | **142** | **142 passaram** |

Os casos novos incluem métodos/estatísticas forjados, cadeia de posição desconhecida, ACK inválido, erro de commit local, replay do asset sem PUT de sessão, autoridade/histórico corrompidos, EN/voz/biblioteca/backup, limpeza parcial com debounce, atualização multitab/integridade, reabertura do PWA após limpeza e auditoria de tombstone versionado. A descrição de snapshot personalizada é preservada mesmo quando coincide com uma frase de sistema. Um limite global de 120 s interrompeu quatro casos UI numa tentativa sob carga; o orçamento agregado passou a 240 s e a execução conjunta foi repetida integralmente. As assertions funcionais permanecem exigindo o comportamento correto; a tentativa interrompida foi preservada.

A [suíte de lease PWA](../test/recovery-pwa-lease-2026-10-06.test.js) exercita modais PT/EN, READY sem novas edições, DEFERRED com valores/foco e retry, callback antigo, nova aba e aprovação entregue depois da troca do controlador. Usa app/worker reais em clones isolados; as mensagens retidas vêm do worker, sem inventar ACK. A correção de painel acrescentou também um negativo de Pro vazio ao teste antigo de revisão, mantendo suas assertions e fixtures de pendências válidas.

A integração Mongo real foi executada em replica set local isolado, com **22 controles aprovados** e limpeza da database `asbuildo_it_*`. O Atlas atingiu quota de coleções e recusou criar o ensaio. As nove coleções reais permaneceram com hashes/contagens inalterados. A suíte completa e a repetição instrumentada passaram nos mesmos 2.038 casos, incluindo os 142 de recuperação, sem falhas/cancelamentos/skip/todo. Todos os 11 gates passaram no código congelado. Os resultados e limites da validação estão no [resultado da recuperação](RESULTADO-RECUPERACAO-2026-10-06.md); mídia real e hardware continuam com seus próprios aceites.
