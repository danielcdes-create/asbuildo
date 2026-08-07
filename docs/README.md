# Documentação Asbuildo

## Plano aberto (só este)

| Arquivo | Descrição |
|---------|-----------|
| **[PLANO-VIGENTE.md](./PLANO-VIGENTE.md)** | **Único plano aberto** — D-S5 sync LAN sob pedido; hierarquia+modo de medição já entregues |

Auditoria que consolidou os planos: **[AUDITORIA-PLANOS-2026-08-07.md](./AUDITORIA-PLANOS-2026-08-07.md)**.

## Referência do produto

| Arquivo | Descrição |
|---------|-----------|
| **[GUIA-DE-CAMPO.md](./GUIA-DE-CAMPO.md)** / **[GUIA-DE-CAMPO.pdf](./GUIA-DE-CAMPO.pdf)** | **Guia de obra** (md + PDF) — hierarquia, modo, convenção, checklist de visita |
| [DOCUMENTACAO.md](./DOCUMENTACAO.md) | Manual completo do produto e da arquitetura |
| [DIVIDAS-RESIDUAIS.md](./DIVIDAS-RESIDUAIS.md) | Backlog de dívidas conscientes (P1–P3) e já resolvido |
| [VALIDACAO-CAMPO-A11Y.md](./VALIDACAO-CAMPO-A11Y.md) | Checklist humano (leitor de tela / aparelho em obra) — não é plano de código |
| [PLANO-HIERARQUIA-UX.md](./PLANO-HIERARQUIA-UX.md) | Histórico: Obra › Cômodo › Como medir › Checklist (entregue) |
| [D-S5-SYNC-LAN.md](./D-S5-SYNC-LAN.md) | Anexo técnico do D-S5 (design); prioridade em PLANO-VIGENTE §2 |

## Histórico — planos fechados (não reabrir sem achado novo)

| Arquivo | Entrega |
|---------|---------|
| [PLANO-MELHORIAS-FUTURAS.md](./PLANO-MELHORIAS-FUTURAS.md) | 7 itens (planta 2D, PDF, anotador, revisita, voz, …) |
| [PLANO-EVOLUCAO-PLANEJAMENTO.md](./PLANO-EVOLUCAO-PLANEJAMENTO.md) | F1–F6 planejamento / catálogo / zonas / cut list |
| [PLANO-MODO-PROFISSIONAL.md](./PLANO-MODO-PROFISSIONAL.md) | 3º modo de captura (sequência livre) |
| [PLANO-UX-MODO-PROFISSIONAL.md](./PLANO-UX-MODO-PROFISSIONAL.md) | MP-UX1…6 |
| [PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE.md](./PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE.md) | F0–F6 novatos / robustez |
| [PLANO-PERFIS-MODOS-ELEMENTOS.md](./PLANO-PERFIS-MODOS-ELEMENTOS.md) | 11 perfis, 26 tipos, gating Pro |
| [PLANO-VALIDACAO-CAMPO-A11Y.md](./PLANO-VALIDACAO-CAMPO-A11Y.md) | Gates CI a11y/mobile |
| [PLANO-SPLIT-DOMSHELL.md](./PLANO-SPLIT-DOMSHELL.md) | Split de `domShell.js` |

## Histórico — auditorias

| Arquivo | Notas |
|---------|-------|
| [AUDITORIA-PLANOS-2026-08-07.md](./AUDITORIA-PLANOS-2026-08-07.md) | Consolidação de planos (este ciclo) |
| [AUDITORIA-EXAUSTIVA-2026-07-25.md](./AUDITORIA-EXAUSTIVA-2026-07-25.md) | Multi-agente; 43 achados |
| [AUDITORIA-EXAUSTIVA-2026-07-24-CICLO2.md](./AUDITORIA-EXAUSTIVA-2026-07-24-CICLO2.md) | Ciclo 2 |
| [AUDITORIA-FINAL-2026-07-24.md](./AUDITORIA-FINAL-2026-07-24.md) | Ciclo 1 |
| Demais `AUDITORIA-*.md` | Registro datado; ver pasta |

**Pacote para auditoria externa (outro LLM):** `npm run audit:pack` → `dist/audit-bundle-full/` (+ `.zip`). Perfis: `--profile security` | `architecture`.

## Fluxo de trabalho

Ao fechar qualquer fase do [plano vigente](./PLANO-VIGENTE.md) com o gate verde, **commitar imediatamente**. Nunca acumular mais de um dia de trabalho sem commit — em 2026-08-05 havia ~3 semanas (47 mil linhas) fora do git; em 2026-08-07 a entrega de perfis ainda estava sem commit (ver PLANO-VIGENTE §1).

```bash
npm run pwa:build && npm test && npm run lint && npm run typecheck && npm run audit && npm run coverage && npm run pwa:check && npm run format:check
```

**`pwa:build` antes de `npm test`:** `test/pwa-offline.test.js` recarrega o app offline a partir do `sw-precache.js` do disco. Arquivo novo em `js/` que ainda não esteja no manifesto quebra esse teste com "falha de módulo" — sintoma que não aponta para a causa. Commite o `sw-precache.js` regenerado junto com o módulo novo.

Voltar ao [README principal](../README.md).
