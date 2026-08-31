# Documentação Asbuildo

## Plano aberto (só este)

| Arquivo | Descrição |
|---------|-----------|
| **[PLANO-VIGENTE.md](./PLANO-VIGENTE.md)** | **Único plano aberto** — D-S5 sync LAN sob pedido; hierarquia+modo de medição já entregues |

## Referência do produto

| Arquivo | Descrição |
|---------|-----------|
| **[GUIA-DE-CAMPO.md](./GUIA-DE-CAMPO.md)** / **[GUIA-DE-CAMPO.pdf](./GUIA-DE-CAMPO.pdf)** | **Guia de obra** (md + PDF) — hierarquia, modo, convenção, checklist de visita |
| [DOCUMENTACAO.md](./DOCUMENTACAO.md) | Manual completo do produto e da arquitetura |
| [DIVIDAS-RESIDUAIS.md](./DIVIDAS-RESIDUAIS.md) | Backlog de dívidas conscientes (P1–P3) e já resolvido |
| [VALIDACAO-CAMPO-A11Y.md](./VALIDACAO-CAMPO-A11Y.md) | Checklist humano (leitor de tela / aparelho em obra) — não é plano de código |
| [D-S5-SYNC-LAN.md](./D-S5-SYNC-LAN.md) | Anexo técnico do D-S5 (design); prioridade em PLANO-VIGENTE §2 |
| [tools/tuya-recon/README.md](../tools/tuya-recon/README.md) | Trena D9 Pro BLE: DP 9 = mm. **No PWA** (📡 Trena, Chrome PC + WebAPK celular). HTTPS Tailscale Serve (`npm start`) |

## Histórico

Planos fechados e auditorias datadas **foram removidos do tree** (só recuperáveis via histórico git). Não reabrir sem achado novo de campo ou pedido explícito.

**Pacote para auditoria externa (outro LLM):** `npm run audit:pack` → `dist/audit-bundle-full/` (+ `.zip`). Perfis: `--profile security` | `architecture`.

## Fluxo de trabalho

Ao fechar qualquer fase do [plano vigente](./PLANO-VIGENTE.md) com o gate verde, **commitar imediatamente**. Nunca acumular mais de um dia de trabalho sem commit.

```bash
npm run pwa:build && npm test && npm run lint && npm run typecheck && npm run audit && npm run coverage && npm run pwa:check && npm run format:check
```

**`pwa:build` antes de `npm test`:** `test/pwa-offline.test.js` recarrega o app offline a partir do `sw-precache.js` do disco. Arquivo novo em `js/` que ainda não esteja no manifesto quebra esse teste com "falha de módulo" — sintoma que não aponta para a causa. Commite o `sw-precache.js` regenerado junto com o módulo novo.

Voltar ao [README principal](../README.md).
