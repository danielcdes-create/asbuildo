# Documentação Asbuildo

| Arquivo | Descrição |
|---------|-----------|
| [DOCUMENTACAO.md](./DOCUMENTACAO.md) | Manual completo do produto e da arquitetura |
| [DIVIDAS-RESIDUAIS.md](./DIVIDAS-RESIDUAIS.md) | Backlog de dívidas conscientes (P1–P3) |
| [PLANO-MELHORIAS-FUTURAS.md](./PLANO-MELHORIAS-FUTURAS.md) | Roteiro de funcionalidades **novas** propostas (lista de corte, planta 2D, relatório PDF, perfis customizáveis, fotos anotadas, revisita, voz) — não é dívida |
| [PLANO-EVOLUCAO-PLANEJAMENTO.md](./PLANO-EVOLUCAO-PLANEJAMENTO.md) | Plano de evolução para ferramenta de **planejamento** (2026-08-01): modo de captura antes do escopo, catálogo de elementos dirigido por dados, nicho/zona de armário/viga, zonas de projeto, projeto multi-ambiente |
| [PLANO-MODO-PROFISSIONAL.md](./PLANO-MODO-PROFISSIONAL.md) | 3º modo de captura (2026-08-04): percurso livre/sequencial, sem quantidade fixa de paredes, ângulo real por parede, planta horizontal + elevação por parede |
| [PLANO-UX-MODO-PROFISSIONAL.md](./PLANO-UX-MODO-PROFISSIONAL.md) | Revisão de UX/navegação do Modo Profissional (2026-08-04, **não implementado**): auditoria de um ciclo completo em viewport de celular + 6 fases prescritivas (MP-UX1…UX6) |
| [D-S5-SYNC-LAN.md](./D-S5-SYNC-LAN.md) | Plano aprovado: sync LAN multi-dispositivo (não implementado) |
| [PLANO-VALIDACAO-CAMPO-A11Y.md](./PLANO-VALIDACAO-CAMPO-A11Y.md) | Plano: gates móvel/teclado + checklist leitor de tela (não implementado) |
| [PLANO-SPLIT-DOMSHELL.md](./PLANO-SPLIT-DOMSHELL.md) | Split adicional de `domShell.js` (feito 2026-07-24) |
| [AUDITORIA-FINAL-2026-07-24.md](./AUDITORIA-FINAL-2026-07-24.md) | Auditoria exaustiva final (ciclo 1) |
| [AUDITORIA-EXAUSTIVA-2026-07-24-CICLO2.md](./AUDITORIA-EXAUSTIVA-2026-07-24-CICLO2.md) | Auditoria exaustiva ciclo 2 (APTO COM RESSALVAS; delta pós PRIV-EXIF/NET-CRED) |
| [AUDITORIA-EXAUSTIVA-2026-07-25.md](./AUDITORIA-EXAUSTIVA-2026-07-25.md) | Auditoria independente multi-agente (13 agentes + verificação adversarial): 43 achados confirmados, incl. bug de parsing pt-BR 1000x e falso-positivo de perímetro em L |

**Pacote para auditoria externa (outro LLM):** `npm run audit:pack` → `dist/audit-bundle-full/` (+ `.zip`). Perfis: `--profile security` | `architecture`.

Voltar ao [README principal](../README.md).
