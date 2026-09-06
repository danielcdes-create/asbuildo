# Documentação Asbuildo

## Plano vigente

| Arquivo | Descrição |
|---------|-----------|
| **[PLANO-VIGENTE.md](./PLANO-VIGENTE.md)** | Único plano — §5 coleta/UX feito 2026-09-05 (P1–P3 históricos fechados) |

## Referência do produto

| Arquivo | Descrição |
|---------|-----------|
| **[GUIA-DE-CAMPO.md](./GUIA-DE-CAMPO.md)** / **[GUIA-DE-CAMPO.pdf](./GUIA-DE-CAMPO.pdf)** | **Guia de obra** (md + PDF) — ritual de campo (§2), hierarquia, modo, Anotar/Excluir, convenção, checklist de visita |
| [DOCUMENTACAO.md](./DOCUMENTACAO.md) | Manual completo do produto e da arquitetura |
| [DIVIDAS-RESIDUAIS.md](./DIVIDAS-RESIDUAIS.md) | Backlog de dívidas conscientes (P1–P3) e já resolvido |
| [VALIDACAO-CAMPO-A11Y.md](./VALIDACAO-CAMPO-A11Y.md) | Checklist humano (leitor de tela / aparelho em obra) — não é plano de código |
| [D-S5-SYNC-LAN.md](./D-S5-SYNC-LAN.md) | D-S5 — spec (Atlas, auto-sync, token no aparelho) |
| [MODELO-DADOS-MONGODB.md](./MODELO-DADOS-MONGODB.md) | Database `asbuildo` no Atlas (projects/sessions/media/snapshots) |
| [AUDITORIA-COMPLETA-2026-08-31.md](./AUDITORIA-COMPLETA-2026-08-31.md) | Ata da auditoria (achados daquele momento; D-S5/trena depois commitados) |
| [tools/tuya-recon/README.md](../tools/tuya-recon/README.md) | Trena D9 Pro BLE: DP 9 = mm. **No PWA** (📡 Trena, Chrome PC + WebAPK celular). HTTPS Tailscale Serve (`npm start`) |

## Histórico

Planos fechados e a maioria das auditorias datadas **foram removidos do tree** (só recuperáveis via histórico git). A ata [AUDITORIA-COMPLETA-2026-08-31.md](./AUDITORIA-COMPLETA-2026-08-31.md) permanece como registro daquele dia. Não reabrir fases sem achado novo de campo ou pedido explícito.

**Pacote para auditoria externa (outro LLM):** `npm run audit:pack` → `dist/audit-bundle-full/` (+ `.zip`). Perfis: `--profile security` | `architecture`.

## Fluxo de trabalho

Ao fechar qualquer fase do [plano vigente](./PLANO-VIGENTE.md) com o gate verde, **commitar imediatamente**. Nunca acumular mais de um dia de trabalho sem commit.

```bash
npm run pwa:build && npm test && npm run lint && npm run typecheck && npm run audit && npm run coverage && npm run pwa:check && npm run format:check
```

**`pwa:build` antes de `npm test`:** `test/pwa-offline.test.js` recarrega o app offline a partir do `sw-precache.js` do disco. Arquivo novo em `js/` que ainda não esteja no manifesto quebra esse teste com "falha de módulo" — sintoma que não aponta para a causa. Commite o `sw-precache.js` regenerado junto com o módulo novo.

Voltar ao [README principal](../README.md).
