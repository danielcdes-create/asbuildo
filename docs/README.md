# Documentação Asbuildo

## Plano vigente

| Arquivo | Descrição |
|---------|-----------|
| **[PLANO-PENDENCIAS.md](./PLANO-PENDENCIAS.md)** | **Fila canônica** atualizada em 06/10: 31 achados principais (17 P1, 14 P2), dois advisórios P3 e evidência histórica NT-MEDIA. Lotes antigos fechados preservados |
| [PLANO-RECUPERACAO-2026-10-06.md](./PLANO-RECUPERACAO-2026-10-06.md) | Ordem, dependências, preservação, rollback e aceites dos 33 IDs; 32 correções de código validadas, mídia real pendente |
| [TESTES-RECUPERACAO-2026-10-06.md](./TESTES-RECUPERACAO-2026-10-06.md) | Regressões adicionais executáveis, controles positivos, resultados e limites; comando `npm run test:recovery` |
| [RESULTADO-RECUPERACAO-2026-10-06.md](./RESULTADO-RECUPERACAO-2026-10-06.md) | Implementação, evidência atual de testes/gates e limites da validação |
| [PRESERVACAO-E-MIDIA-2026-10-06.md](./PRESERVACAO-E-MIDIA-2026-10-06.md) | Backups/hashes, leitura isolada e ausências OP06/NT-MEDIA delimitadas às origens inspecionadas |
| [PLANO-VIGENTE.md](./PLANO-VIGENTE.md) | Arquivo das fases já fechadas (não é fila de execução) |

## Atualizações de 13 a 16/09/2026

| Documento | Abrangência |
|---|---|
| [Registro consolidado da sessão](ATUALIZACOES-SESSAO-2026-09-13-A-15.md) | Pedidos, alterações e referências; escopo por modo e pendências em vermelho |
| [Implementação de fotos cotadas](IMPLEMENTACAO-FOTOS-COTADAS.md) | Matriz de requisitos, editor, confirmação e persistência |
| [Ensaio D9 Pro e xAI](ENSAIO-D9-XAI-2026-09-13.md) | Evidência física, disparo remoto, pareamento e indicador de emissão |
| [Nota técnica de fotos cotadas](NOTA-TECNICA-FOTOS-COTADAS-GROK-IMAGINE.md) | Especificação original e vínculo com o estado implementado |
| [Revisão integral do percurso](REVISAO-PERCURSO-COLETA-2026-09-14.md) | Ajuda recolhida, layout e cobertura das etapas |
| [Cores, preparação e cotas](PADRAO-CORES-DESENHOS.md) | Ordem do fluxo e convenções dos desenhos |
| [Navegação e estado](REVISAO-NAVEGACAO-ESTADO-2026-09-14.md) | Contexto de coleta, fotos e entrada no topo |
| [Auditoria de estados](AUDITORIA-ESTADOS-TRANSICOES-2026-09-15.md) | Revisão transversal e evidências de testes |
| [Fluxo profissional](FLUXO-PROFISSIONAL.md) | Uso do percurso, paredes e elementos |

## Atualização de 26/11/2026

[Orientação visual das medições](ORIENTACAO-VISUAL-MEDICOES.md) documenta o Android 2.1.6 e a cobertura do guia de coleta.

## Referência do produto

[Contratos operacionais vigentes](CONTRATOS-OPERACIONAIS.md): schema, acesso, persistência, conflitos, referência conservadora, estados independentes, privacidade e navegação. [NT-ASB-VALIDACAO-001](NT-ASB-VALIDACAO-001.md): motor de validação, D01–D10 e T01–T20.

| Arquivo | Descrição |
|---------|-----------|
| **[GUIA-DE-CAMPO.md](./GUIA-DE-CAMPO.md)** / **[GUIA-DE-CAMPO.pdf](./GUIA-DE-CAMPO.pdf)** | **Guia de obra** (md + PDF) — ritual de campo (§2), fotos inteligentes, editor/referência, cobertura na revisão e checklist de visita |
| [DOCUMENTACAO.md](./DOCUMENTACAO.md) | Manual completo do produto e da arquitetura |
| [DIVIDAS-RESIDUAIS.md](./DIVIDAS-RESIDUAIS.md) | Backlog de dívidas conscientes (P1–P3) e já resolvido |
| [VALIDACAO-CAMPO-A11Y.md](./VALIDACAO-CAMPO-A11Y.md) | Checklist humano (leitor de tela / aparelho em obra) — não é plano de código |
| [D-S5-SYNC-LAN.md](./D-S5-SYNC-LAN.md) | D-S5 — spec (Atlas, auto-sync, token no aparelho) |
| [MODELO-DADOS-MONGODB.md](./MODELO-DADOS-MONGODB.md) | Database `asbuildo` no Atlas (projects/sessions/media/snapshots) |
| [AUDITORIA-ADVERSARIAL-CONVERGENCIA-2026-10-06.md](./AUDITORIA-ADVERSARIAL-CONVERGENCIA-2026-10-06.md) | Auditoria transversal atual, reproduções, resultados vivos, riscos e lacunas de validação |
| [AUDITORIA-COERENCIA-MOTOR-2026-10-03.md](./AUDITORIA-COERENCIA-MOTOR-2026-10-03.md) | 03/10: M02–M04. Remediação no topo; matriz intacta. Não é a fila |
| [AUDITORIA-ADVERSARIAL-2026-10-03.md](./AUDITORIA-ADVERSARIAL-2026-10-03.md) | 03/10: F03-01–F03-08. Remediação no topo; matriz intacta. Não é a fila |
| [AUDITORIA-CONVERGENCIA-2026-09-23.md](./AUDITORIA-CONVERGENCIA-2026-09-23.md) | 23/09: registo de K01–K04. Remediação no topo; achados originais intactos. Não é a fila |
| [AUDITORIA-CONVERGENCIA-2026-09-26-1e42828.md](./AUDITORIA-CONVERGENCIA-2026-09-26-1e42828.md) | 26/09 no HEAD `1e42828`. Remediação no topo; achados intactos. Não é a fila |
| [AUDITORIA-CONVERGENCIA-2026-09-26.md](./AUDITORIA-CONVERGENCIA-2026-09-26.md) | Passagem anterior contra `19a2e83`. Não é evidência do HEAD `1e42828` |
| [AUDITORIA-CONSISTENCIA-2026-09-19.md](./AUDITORIA-CONSISTENCIA-2026-09-19.md) | 2ª passagem 19/09: persistência, D2, CSV/NT-ASB, docs (N1–N20) |
| [AUDITORIA-CONSISTENCIA-2026-09-20.md](./AUDITORIA-CONSISTENCIA-2026-09-20.md) | 3ª passagem 20/09: papel geométrico pia, Escopo duas faixas, Falta/Atenção, progresso vs checklist, planta Pro (N21–N26) |
| [AUDITORIA-COMPLETA-2026-09-06.md](./AUDITORIA-COMPLETA-2026-09-06.md) | Ata da auditoria pós-§5 (HEAD `84f52c6`; 4 bugs de sync/IA, núcleo as-built sólido) |
| [AUDITORIA-COMPLETA-2026-08-31.md](./AUDITORIA-COMPLETA-2026-08-31.md) | Ata da auditoria (achados daquele momento; D-S5/trena depois commitados) |
| [tools/tuya-recon/README.md](../tools/tuya-recon/README.md) | Trena D9 Pro BLE: DP 9 = mm. **No PWA** (📡 Trena, Chrome PC + WebAPK celular). HTTPS Tailscale Serve (`npm start`) |

## Como interpretar documentos datados

O comportamento vigente para o usuário está no **? do app**, no
[GUIA-DE-CAMPO](./GUIA-DE-CAMPO.md) e em [DOCUMENTACAO.md](./DOCUMENTACAO.md), nessa ordem de
proximidade com o uso. Notas técnicas e auditorias datadas registram decisões e resultados daquele
momento; números de testes, hashes PWA e limitações descritas nelas não substituem o estado atual.

## Histórico

Planos fechados e a maioria das auditorias datadas **foram removidos do tree** (só recuperáveis via histórico git). A ata [AUDITORIA-COMPLETA-2026-08-31.md](./AUDITORIA-COMPLETA-2026-08-31.md) permanece como registro daquele dia. Não reabrir fases sem achado novo de campo ou pedido explícito.

**Pacote para auditoria externa (outro LLM):** `npm run audit:pack` → `dist/audit-bundle-full/` (+ `.zip`). Perfis: `--profile security` | `architecture`.

## Fluxo de trabalho

Ao fechar qualquer item do [plano de pendências](./PLANO-PENDENCIAS.md) com o gate verde, **commitar imediatamente**. Nunca acumular mais de um dia de trabalho sem commit.

```bash
npm run pwa:check && npm test && npm run lint && npm run typecheck && npm run audit && npm run coverage && npm run format:check
```

**CI e local usam `pwa:check` antes de `npm test`.** Se o grafo ESM mudou, rode `pwa:build` e commite o `sw-precache.js` regenerado junto com o módulo novo — senão `pwa-offline` quebra com "falha de módulo".

Voltar ao [README principal](../README.md).
# Hierarquia de coleta

[Obra → Cômodo → Projeto](HIERARQUIA-PROJETOS.md): fluxo implementado, identidade, projetos específicos, cortineiros, persistência e limites. A ajuda `?` e o guia de campo cobrem as mesmas funções.
