# Documentação Asbuildo

| Arquivo | Descrição |
|---------|-----------|
| [DOCUMENTACAO.md](./DOCUMENTACAO.md) | Manual completo do produto e da arquitetura |
| [DIVIDAS-RESIDUAIS.md](./DIVIDAS-RESIDUAIS.md) | Backlog de dívidas conscientes (P1–P3) |
| [PLANO-MELHORIAS-FUTURAS.md](./PLANO-MELHORIAS-FUTURAS.md) | Roteiro de funcionalidades **novas** propostas (lista de corte, planta 2D, relatório PDF, perfis customizáveis, fotos anotadas, revisita, voz) — não é dívida |
| [PLANO-EVOLUCAO-PLANEJAMENTO.md](./PLANO-EVOLUCAO-PLANEJAMENTO.md) | Plano de evolução para ferramenta de **planejamento** (2026-08-01): modo de captura antes do escopo, catálogo de elementos dirigido por dados, nicho/zona de armário/viga, zonas de projeto, projeto multi-ambiente |
| [PLANO-MODO-PROFISSIONAL.md](./PLANO-MODO-PROFISSIONAL.md) | 3º modo de captura (2026-08-04): percurso livre/sequencial, sem quantidade fixa de paredes, ângulo real por parede, planta horizontal + elevação por parede |
| [PLANO-UX-MODO-PROFISSIONAL.md](./PLANO-UX-MODO-PROFISSIONAL.md) | Revisão de UX/navegação do Modo Profissional (2026-08-04; **implementado e validado 2026-08-05**): auditoria de um ciclo completo em viewport de celular + 6 fases prescritivas (MP-UX1…UX6) |
| [PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE.md](./PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE.md) | Plano 2026-08-05: fácil para novatos, robusto e efetivo — diagnóstico medido no browser (intake 6,6 telas, spread sem escape, revisão triplicada, backup inexistente) + fases F0–F6 |
| [D-S5-SYNC-LAN.md](./D-S5-SYNC-LAN.md) | Plano aprovado: sync LAN multi-dispositivo (não implementado) |
| [PLANO-VALIDACAO-CAMPO-A11Y.md](./PLANO-VALIDACAO-CAMPO-A11Y.md) | Plano: gates móvel/teclado + checklist leitor de tela (**implementado 2026-08-05**) |
| [VALIDACAO-CAMPO-A11Y.md](./VALIDACAO-CAMPO-A11Y.md) | **Checklist humano** — leitor de tela (NVDA/TalkBack/VoiceOver) e aparelho real em obra; o que os gates automáticos não cobrem |
| [PLANO-SPLIT-DOMSHELL.md](./PLANO-SPLIT-DOMSHELL.md) | Split adicional de `domShell.js` (feito 2026-07-24) |
| [AUDITORIA-FINAL-2026-07-24.md](./AUDITORIA-FINAL-2026-07-24.md) | Auditoria exaustiva final (ciclo 1) |
| [AUDITORIA-EXAUSTIVA-2026-07-24-CICLO2.md](./AUDITORIA-EXAUSTIVA-2026-07-24-CICLO2.md) | Auditoria exaustiva ciclo 2 (APTO COM RESSALVAS; delta pós PRIV-EXIF/NET-CRED) |
| [AUDITORIA-EXAUSTIVA-2026-07-25.md](./AUDITORIA-EXAUSTIVA-2026-07-25.md) | Auditoria independente multi-agente (13 agentes + verificação adversarial): 43 achados confirmados, incl. bug de parsing pt-BR 1000x e falso-positivo de perímetro em L |

**Pacote para auditoria externa (outro LLM):** `npm run audit:pack` → `dist/audit-bundle-full/` (+ `.zip`). Perfis: `--profile security` | `architecture`.

## Fluxo de trabalho

Ao fechar qualquer plano/fase com o gate verde, **commitar imediatamente**. Nunca acumular mais de um dia de trabalho sem commit — em 2026-08-05 havia ~3 semanas (47 mil linhas) fora do git, resolvidas com um commit de checkpoint.

```bash
npm run pwa:build && npm test && npm run lint && npm run typecheck && npm run audit && npm run coverage && npm run pwa:check && npm run format:check
```

**`pwa:build` antes de `npm test`:** `test/pwa-offline.test.js` recarrega o app offline a partir do `sw-precache.js` do disco. Arquivo novo em `js/` que ainda não esteja no manifesto quebra esse teste com "falha de módulo" — sintoma que não aponta para a causa. Commite o `sw-precache.js` regenerado junto com o módulo novo.

Voltar ao [README principal](../README.md).
