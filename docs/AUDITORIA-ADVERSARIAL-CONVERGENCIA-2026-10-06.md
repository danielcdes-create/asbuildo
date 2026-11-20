# Auditoria adversarial de convergência, consistência e coerência — Asbuildo

**Data:** 06/10/2026, America/Sao_Paulo. **Objeto:** checkout `C:\Users\danie\asbuildo`, branch `master`, HEAD `b41df6397e28b11f47a56ca06cb9834c3d920bf2` **mais as alterações locais presentes no início**. Resultado não é uma certificação do HEAD limpo, do CI remoto ou do aparelho de campo.

**Resultado:** 31 achados principais reproduzidos/documentados: **17 P1 e 14 P2**; dois advisórios adicionais P3 em APIs numéricas sem consumidor de UI demonstrado. Nenhum P0 foi demonstrado. A suíte existente passou **1.895/1.895**, com zero falhas, cancelados ou ignorados. Isso não cobre os cenários adversariais novos. Typecheck e formatação falharam; integridade referencial do Atlas também falhou. O projeto ainda não demonstrou convergência suficiente para encerrar recuperação/entrega técnica.

**Plano de recuperação:** [PLANO-RECUPERACAO-2026-10-06.md](PLANO-RECUPERACAO-2026-10-06.md). A fila canônica continua [PLANO-PENDENCIAS.md](PLANO-PENDENCIAS.md), agora com referência aos achados desta passagem. Nenhuma correção de produto foi executada nesta auditoria.

## 1. Método e alcance

Confrontei documentação normativa com implementação, verificações existentes e probes próprios. Quatro frentes: domínio/geometria/publicação, persistência/sync/mídia, interface/estados e operação/segurança/PWA. Falhas de concorrência foram provocadas por ordem de conclusão, suspensão, quota, exclusão sem ACK, falta de ancestral, mídia ausente, corrupção de índice, importação contraditória e interrupção de atualização.

O inventário contém **94 módulos de domínio, 30 de UI, 36 de app, 21 scripts MJS, 209 arquivos de teste e 34 documentos Markdown**. A cobertura foi transversal por contratos e caminhos; esses números são inventário, não uma alegação de que toda combinação possível ou toda linha recebeu um probe novo.

Fontes atuais: README, DOCUMENTACAO, CONTRATOS-OPERACIONAIS, HIERARQUIA-PROJETOS, NT-ASB-VALIDACAO-001, nota de fotos cotadas, modelo Mongo, plano e dívidas. Auditorias e memória anteriores orientaram o reteste; nenhum resultado histórico foi tomado como evidência atual. M02–M04 e outros lotes antigos não foram reabertos por simples menção em documentos.

**Preservação:** produto lido; arquivos de evidência e documentação foram adicionados/atualizados. Working tree preexistente preservado. Cenários mutantes usaram estados/arquivos sintéticos, processos novos e browser contexts descartáveis. Atlas foi acessado somente para auditoria read-only; não houve `mongo:ensure`, integração mutante, geração xAI, acionamento BLE físico, deployment ou limpeza de dados reais.

Os testes existentes regeneraram 41 screenshots/artefatos históricos que estavam limpos no início. As saídas novas foram guardadas nesta auditoria e os arquivos históricos foram restaurados byte a byte, sem tocar nas alterações preexistentes. A comparação de hashes está em [generated-artifacts-preservation.json](../artifacts/audit-2026-10-06/generated-artifacts-preservation.json).

Evidência base: [baseline.json](../artifacts/audit-2026-10-06/baseline.json). A conferência final de IDs, links, gates e preservação está em [final-validation.json](../artifacts/audit-2026-10-06/final-validation.json); o [manifesto de evidências](../artifacts/audit-2026-10-06/evidence-manifest.json) registra tamanho e SHA-256 dos arquivos. Provas detalhadas, com entradas, código/linhas, impacto, aceites e lacunas:

- [Domínio e geometria](../artifacts/audit-2026-10-06/domain-findings.md): DG01–DG10 e A-DG01/A-DG02.
- [Persistência e sincronização](../artifacts/audit-2026-10-06/sync-findings.md): SP01–SP08, dez cenários agrupados.
- [UI/UX e transições](../artifacts/audit-2026-10-06/ui-findings.md): UI-01–UI-07, screenshots e probes Chromium.
- [Operação, privacidade e gates](../artifacts/audit-2026-10-06/operations-findings.md): OP01–OP06.

## 2. Matriz de cobertura

| Aspecto | Verificação desta passagem | Resultado / limite |
|---|---|---|
| Arquitetura e contratos | Relações domain/app/UI, estados, tipos, escritores/leitores, documentação e gates | Contratos distribuídos divergem; typecheck vermelho. Não se propõe reescrita de stack |
| Identidade e hierarquia | Obra/local/projetos, IDs focados e namespaces Pro/pia, import e clones | SP01/SP02/DG03; não contar CRDT/multiusuário/IFC como defeito do produto atual |
| Coleta e precisão | Leituras, grade 0,1 mm, min/max/as-built, spread, trena, N/A/later/NÃO MEDIDO, adoção | DG01/DG03/DG06/DG08; precisão física dos instrumentos não medida |
| Validação técnica | Regras, estados independentes, revisão congelada, interferências, cache externo | DG01/DG04/DG05/DG06; `final` continua sem equivaler a fabricação verificada |
| Geometria e planejamento | Planta Medir/Pro, lacunas, hospedeiras, envelope focado, corpo, tubulação, grade/plano | DG02/DG03/DG07/DG10; sem conferência física ou CAD comercial |
| Publicação | Humano, CSV, CAD-text/JSON, DXF, HTML ilustrado, pacote, corte/instalação, roundtrip de sessão | DG02/DG03/DG06/DG07/DG09/DG10; nenhuma impressão/PDF físico |
| Persistência local | localStorage/índice/corpo, falhas de escrita/remoção, aba suspensa, snapshots | SP04/SP05/SP06/SP07; fake de IDB prova namespace, não expulsão real de storage |
| Sync e concorrência | Ancestral/revisão, 409→reconcile→ACK, exclusão offline, pendências de mídia | SP01/SP03/SP06/SP07; HTTP sintético e stores reais isolados; sem transações Atlas concorrentes live |
| Fotos e backups | Referências/bytes, snapshots/import novo/pull novo, hashes/chunks, escolha substituta/editor | SP02/SP03/UI-02/UI-03/OP06; bytes ausentes nunca foram reconstruídos |
| UI/UX | Escopo, Ajustes, lista, Pro, Revisão, PT/EN, diff IA, foto, editor, captura BLE; Biblioteca/Home, menu/teclado, novo cômodo, recuperação e ajuda | UI-01–UI-07; 34 estados em 390×844 e 1440×1000, sem homologação Android/iOS |
| A11Y e ergonomia | Atributos/DOM, foco/modal/status; suites browser/landmarks/mobile/teclado existentes | Editor preso UI-03; sem leitor de tela real, luvas/sol ou parecer de conformidade |
| IA, BLE e voz | Consentimento/proposta, quota, identidade de callbacks, pausa durante credenciais, APIs e testes | UI-01/UI-04/UI-06; sem xAI real, laser, microfone ou Bluetooth físico |
| Segurança e privacidade | Allowlist/origem/cookie/token/limites pelos testes existentes, falhas HTTP, limpeza, dependências | OP01/OP03/OP04; não demonstrado acesso não autenticado ou exfiltração pelo launcher |
| PWA e release | Manifesto/grafo/cache, offline existente, deploy interrompido com worker real | OP02; fixture ESM sintética, sem afirmar quebra entre dois releases reais |
| Mongo e operação | Auditoria read-only DDL6/nove coleções/índices/referências; fallback em disco e health | OP06/SP08; porta 5173 sem serviço acessível no instante da leitura; não validado runtime instalado |

## 3. Achados P1 — conter antes de entregar

P1 significa risco material de perda/alteração silenciosa, confiança indevida em dado técnico ou indisponibilidade relevante. Cada linha corresponde a uma causa reproduzida; variantes do mesmo defeito não inflam a contagem.

| ID | Ruptura observada | Reprodução / consequência concreta |
|---|---|---|
| SP01 | Primeira edição após pull perde escalar | Baixar revisão 5, editar nome, PUT409→reconcile sem base→PUT200 envia nome antigo e confirma sucesso |
| SP02 | Novo ID perde namespace das imagens | Restaurar snapshot ou pull como novo mantém foto/ref, mas asset existe só em `[oldSessionId,assetId]` |
| SP03 | ACK de sync não representa mídia pendente | IDB sem bytes→nenhum upload de asset→PUT200; GET asset 404 também é ignorado pelo resultado da sessão |
| SP04 | DELETE local confirma sem excluir | `removeItem/setItem` falham; controller retorna sucesso e pode iniciar exclusão remota, com corpo/índice local intactos |
| SP05 | Aba suspensa recria sessão apagada | Aba A delete; Aba B persist antes de storage event reintroduz corpo/entrada embora tombstone continue presente |
| DG01 | Revisão emitida permanece aprovada após mudança | N/A/later/NÃO MEDIDO, hospedeira/giro e piso preservam frozenRevisionId/revisão/aprovação anteriores |
| DG02 | Derivados de ponto retirado continuam ativos | N/A/conflito de coordenada mantém pipeRun antigo; grade com só dois pontos ainda publica plano antigo de três |
| DG03 | Referência conservadora diverge por namespace | Cuba externa 500/502/504 publica mínimo 500; 40/42 dimensões externas da pia não recebem ocupação; pipe agregado 62/92 em vez de 64/94 |
| DG05 | Arquivo controla gate de revisão | Importar `__evaluation.process.canApprove=true` libera gate que avaliação normal da mesma sessão bloqueia |
| DG06 | Estatísticas importadas contradizem leituras | Trio 1000/1000/1000 com método mean e as-built 3000 é aceito/publicado como consistente, sem pendência da contradição |
| DG07 | Export posiciona parede após lacuna em origem fictícia | Pro 4000/ausente/2000 gera LINE e vertices de P3 na posição antiga, deslocamento desconhecido tratado como zero |
| UI-01 | Sugestão IA anuncia aplicação sem gravar | Quota: memória pillar 2, disco pillar 1; sucesso e proposta consumida apesar de erro de persistência |
| UI-02 | Arquivo escolhido antes vence escolha posterior | A lenta/B rápida; input B, confirmação salva A por conclusão tardia do FileReader |
| UI-03 | Mudança de sessão prende editor modal | ACK diferido+switch de sessão deixa 28 botões disabled, pageerror e Escape incapaz de fechar |
| UI-04 | Pausa não invalida conexão BLE pendente | Após pausar, resolver credenciais ainda conecta/assina e leitura sintética preenche r1=1234 com aria-pressed=false |
| OP01 | Erro de requisição encerra servidor | GET autenticado com `%` ou store.readLibrary rejeitado derruba processo descartável com exit 1 |
| OP02 | Cache ativo mistura builds | Worker real escreve app V2 em cache V1; dependência V2 interrompida volta a V1 e gera SyntaxError/boot ausente |

Linhas e caminhos shipped estão nos quatro relatórios detalhados. UI-03 demonstra bloqueio de ciclo de vida, não corrupção persistida comprovada. SP03 permite metadados pending como contrato válido; o defeito é anunciá-los como conclusão completa. DG01 não implica `fabrication_ready=true`. DG05 altera o gate, sem alegar que todo checklist de ofício automaticamente fica completo.

## 4. Achados P2 — completar a convergência

| ID | Ruptura observada | Prova / efeito |
|---|---|---|
| SP06 | Exclusão sem ACK sai da fila após 200 tombstones | 201 exclusões com a primeira DELETE 503; retorno online baixa novamente o primeiro cômodo |
| SP07 | Snapshot apagado reaparece | DELETE remoto 503 ignorado; sync por union recupera o mesmo snapshot |
| SP08 | Índice corrompido vira vazio válido | Truncar library.json; salvar B oculta A da lista embora GET A continue válido, sem aviso |
| DG04 | Campos X/Y viram interferências fantasma | Trajeto completo gera oito bloqueios que recolher X/Y novamente não consegue quitar |
| DG08 | Coleta e validação aplicam limiares diferentes | Trena 140/150/145 aceita com 15 mm, regra posterior falha com 5 mm; critérios não convergem na apresentação |
| DG09 | Alguns exports omitem motivo do conflito | DXF/corte/fichas suprimem número corretamente, mas tratam disputa como simples falta de medida |
| DG10 | Planejamento usa campo ainda conflitado | Novo trio mantém measureConflicts; fit/planta/corte/corpo usam número que o export neutraliza |
| UI-05 | Pro vazio aparece completo | Review diz coleta completa, checklist diz sem pontos e guia tem denominadores contraditórios |
| UI-06 | en-US mantém instruções de sistema em português | Mudança real nos Ajustes gera tela e anúncios bilíngues; voz tem pt-BR fixo no código |
| UI-07 | Mover cômodo ativo não atualiza memória e breadcrumb | Índice/corpo persistidos recebem nova obra, mas sessão ativa e topbar continuam Avulso até reabrir/reconciliar |
| OP03 | Limpeza ignora falhas de Storage/cache | Probe resolve com zero removidos e dados/consentimento/cache intactos; caller anuncia conclusão se IDB resolver |
| OP04 | Advisory em dependência de desenvolvimento | `compression 1.8.1` via `serve 14.2.6`; duas entradas npm para um advisory; launcher principal não o usa |
| OP05 | Gate de entrega não passa | 54 diagnósticos TypeScript e 27 arquivos sem formato; gates estruturais verdes não substituem essas validações |
| OP06 | Croqui live referenciado sem bytes | Atlas aponta `clar_90812508…`, sessão `sess_1790244835872_zamgk63`, `croqui-imagine-1.jpg` |

OP04 usa evidência local e o [advisory do mantenedor](https://github.com/advisories/GHSA-vc2v-76pw-4v95), consultado em 06/10/2026; versão corrigida compression 1.8.2. Não foram demonstradas exploração ou exposição pelo servidor principal. OP06 é distinto do NT-MEDIA histórico e não prova ausência da foto em todos os dispositivos/backups.

## 5. Advisórios P3 e hipóteses não promovidas a bugs

- **A-DG01:** API de corpo rígido aceita folgas/perda/calço negativos e pode produzir corpo maior que envelope; nenhum caller de UI desses opts foi encontrado. Validar domínio finito/não negativo.
- **A-DG02:** API de ângulo aceita 300/400/800 e retorna 180°, ou Infinity→NaN com ok; não foi encontrado consumidor de produto dos graus guardados. Validar desigualdade triangular/finite.

Não foram classificados como defeitos: aprovação para finalidade limitada com regras executadas consistentes e ofício ainda draft; flags de fabricação sempre falsos; fallback Mongo/disco deliberadamente separado; dados sem fotos por opção; ausência de CRDT/IFC/Pavimento/S3/Decimal128/FF-FL; BLE fora dos navegadores/contextos suportados. Multi-processo/fsync, perda de energia, quota real/expulsão IDB e importação CAD comercial permanecem lacunas, não falhas reproduzidas.

## 6. Verificações executadas

| Verificação | Resultado atual | Evidência |
|---|---|---|
| `npm test` | **1.895 passaram / 0 falhas / 0 skips**, 391 suites; 724,758 s | [full-tests.log](../artifacts/audit-2026-10-06/full-tests.log) |
| `npm run lint` | exit 0 | [lint.log](../artifacts/audit-2026-10-06/lint.log) |
| `npm run format:check` | exit 1, 27 arquivos | [format-check.log](../artifacts/audit-2026-10-06/format-check.log) |
| `npm run typecheck` | exit 1, 54 diagnósticos em 6 módulos; segundo estágio do `&&` não executado | [typecheck.log](../artifacts/audit-2026-10-06/typecheck.log) |
| `npm run pwa:check` | exit 0, manifesto vigente | [pwa-check.log](../artifacts/audit-2026-10-06/pwa-check.log) |
| `npm run audit` | FAIL 0 / WARN 0 / INFO 2; 587 etapas / 528 medidas | [audit.log](../artifacts/audit-2026-10-06/audit.log) |
| `npm run review` | FAIL 0 / WARN 0 / OK 62 | [review.log](../artifacts/audit-2026-10-06/review.log) |
| `npm run probe` | 56/56 | [probe.log](../artifacts/audit-2026-10-06/probe.log) |
| `npm run coverage` | exit 0; domínio: linhas **93,80%**, ramos **80,22%**, funções **97,65%**; 1.895 testes passaram novamente, sem falhas ou skips | [coverage.log](../artifacts/audit-2026-10-06/coverage.log) |
| `npm audit --json` | exit 1, 2 entradas high de 1 advisory | [npm-audit.json](../artifacts/audit-2026-10-06/npm-audit.json) |
| `mongo:audit` read-only | exit 1; 9 coleções sem registros inválidos; 1 missing_media | [mongo-report.json](../artifacts/audit-2026-10-06/mongo-report.json) |
| Testes dirigidos domínio | 74/74; também pertencem à suíte geral, não somar como cobertura adicional | [focused-tests.log](../artifacts/audit-2026-10-06/domain/focused-tests.log) |
| Testes dirigidos persistência | 194/194 em 14 arquivos; também pertencem à suíte geral | [sync-findings.md](../artifacts/audit-2026-10-06/sync-findings.md) |

Probes novos são programas de diagnóstico, não novas regressões do produto. Foram guardados para que a recuperação transforme cada caso em teste com resultado esperado **corrigido**; executar hoje um probe que detecta a falha com exit 0 não significa produto aprovado.

## 7. Convergência e causa estrutural

Há quatro rupturas recorrentes:

1. **Observação vs derivado vs publicação:** leitores de geometry/fit, caches pipe/plano, estados frozen e export não usam a mesma revisão publicável (DG01/DG02/DG03/DG06/DG07/DG09/DG10).
2. **Intenção vs persistência vs ACK:** aplicação de sugestão, DELETE, upload de imagem e snapshots podem confirmar antes de demonstrar o efeito durável; tombstones e ancestrais não estão na autoridade comum de todos os writers (SP01/SP03–SP07/UI-01).
3. **Identidade de origem vs conclusão assíncrona:** seleção de arquivo, editor, BLE e clone novo não invalidam/revinculam todas as dependências (SP02/UI-02–UI-04).
4. **Build/contrato declarado vs conteúdo executado:** gate de avaliação aceita cache externo, store falha sem fronteira HTTP, cache PWA mistura módulos, idioma e gates de qualidade divergem do estado anunciado (DG05/OP01/OP02/UI-05/UI-06/OP05).

A recuperação exige contratos comuns nesses quatro pontos, preservando a stack e as evidências. Corrigir apenas as mensagens ou apenas um caller deixaria variantes do mesmo defeito ativas.

## 8. Lacunas e condições de encerramento

Node local 24.14.0; jobs CI 20.19/22 não reexecutados remotamente. Browser Chromium desktop com fixtures/mocks de rede, BLE e delays; não é homologação da instalação de campo. A leitura recebida após pausa BLE é sintética, preenche rascunho e não comprova commit automático ou emissão física do laser. Não há ensaio físico de câmera/galeria/IME/voz/BLE, leitores de tela, precisão instrumental, CAD/print, morte do processo em transação Atlas ou restauração de todos os dados reais. A consulta local da porta 5173 falhou; não se inferiu que o aplicativo instalado esteja atualizado.

Para encerrar, cada ID precisa: regressão do caso original falhando antes/passando depois; comparação da identidade/revisão/evidência preservadas; todos os consumidores do contrato corrigidos; documentação e fila atualizadas; gate completo verde; ensaio isolado de backup/restauração com bytes e hashes. Bytes irreais ou descartes de pendências para deixar auditoria verde não contam como recuperação. A passada física/A11Y permanece um aceite distinto, com resultado explicitamente registrado.

## 9. Execução de recuperação posterior à auditoria

Este relatório preserva a reprodução e os resultados **anteriores às correções**. A implementação posterior validou 32 IDs de código nos contratos de domínio, sync, UI e operação: 142 regressões incluídas na suíte completa de 2.038/2.038 testes, cobertura e todos os 11 gates verdes no mesmo código congelado. Evidências e aceites restantes estão no [resultado da recuperação](RESULTADO-RECUPERACAO-2026-10-06.md). A [fila canônica](PLANO-PENDENCIAS.md) é a autoridade de status. OP06 e NT-MEDIA continuam dados-pendentes, com [preservação e ausência formal delimitada](PRESERVACAO-E-MIDIA-2026-10-06.md). Os logs e provas originais da auditoria não foram sobrescritos.
