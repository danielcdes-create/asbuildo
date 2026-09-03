# Plano vigente — Asbuildo

**Status:** ✅ **coleta Pro + paridade Atlas 2026-09-03** (percurso esquerda/direita, planta/elevação ao vivo, extras só se existirem; `mongo-store` alinhado ao disco). Backlog de produto vazio de novo.  
**Substitui como “próximo trabalho”:** todos os `PLANO-*.md` anteriores e o uso de `D-S5-SYNC-LAN.md` como se fosse roadmap paralelo.  
**Auditoria de origem:** AUDITORIA-PLANOS-2026-08-07 (removida do tree; só no histórico git)  
**Guia de obra:** [GUIA-DE-CAMPO.md](./GUIA-DE-CAMPO.md) · **Manual:** [DOCUMENTACAO.md](./DOCUMENTACAO.md) · **Dívidas:** [DIVIDAS-RESIDUAIS.md](./DIVIDAS-RESIDUAIS.md)

> Planos fechados e auditorias datadas foram **apagados do tree** (recuperáveis só via `git log` / commits anteriores). Não reabrir fases ✅ sem achado novo de campo ou pedido explícito do dono.

---

## 0. Estado do produto (baseline)

| Área | Estado |
|------|--------|
| Núcleo as-built (3 leituras, mm, Int/Ext, export) | Estável |
| Modos Guiado / Lista livre / Profissional | Entregues |
| 11 perfis + 26 tipos de elemento + gating Pro | Entregue e commitado (§1 ✅) |
| Hierarquia Obra › Cômodo › Checklist | ✅ Entregue 2026-08-07 — **PLANO-HIERARQUIA-UX.md** |
| Novatos: intake enxuto, spread+escape, backup, voz | Entregues |
| A11Y: gates CI + checklist humano | Gates feitos; passada humana opcional |
| Sync multi-dispositivo (D-S5) | ✅ Entregue 2026-08-31; Atlas + auto-sync 2026-09-02 (§2) |
| Anotar / Excluir fotos | ✅ Qualquer modo; anotação = foto nova em `media`; exclusão prune no Atlas (2026-09-02) |
| Coleta Pro (planta ao vivo) | ✅ 2026-09-03 — coach parede→abertura→esquerda/direita; croqui de partida; elevação no guia; extras “Tem X?” |
| Atlas = disco (projectId) | ✅ 2026-09-03 — `mongo-store.putSession` não desvincula obra se `libraryMeta` omitir |

### 0b. Hierarquia UX + modo de medição — ✅ Feito 2026-08-07

Redesenho: **Obra › Cômodo › Como medir › Checklist**. Topbar breadcrumb, home por obra, `roomName`, diálogos de criação (modo na criação do cômodo + painel compacto no Escopo antes do checklist). Detalhe: **PLANO-HIERARQUIA-UX.md** · [DOCUMENTACAO.md §2](./DOCUMENTACAO.md#2-fluxo-do-usuário).

Gate de regressão (após qualquer mudança):

```bash
npm run pwa:build && npm test && npm run lint && npm run typecheck && npm run audit && npm run coverage && npm run pwa:check && npm run format:check
```

---

## 1. Higiene imediata — commit da entrega de perfis (P0 operacional) — ✅ Feito 2026-08-07

**Não era feature nova** — o plano **histórico: PLANO-PERFIS-MODOS-ELEMENTOS** já estava implementado e validado, mas o working tree ficou ~2,3k linhas sem commit.

**Feito:** gate completo verde (1033 testes, lint, typecheck, audit 0, coverage, pwa, format) + commit em master com a feature, testes e consolidação de docs (`PLANO-VIGENTE`, `AUDITORIA-PLANOS-2026-08-07`).

---

## 2. D-S5 — Sync LAN multi-dispositivo — ✅ Feito 2026-08-31

**Design:** [D-S5-SYNC-LAN.md](./D-S5-SYNC-LAN.md).

WebAPK (Tailscale HTTPS) sincroniza cômodos com o `npm start` do PC, que grava no Atlas (`asbuildo`). `localStorage` = caderno offline; online o app sobe/baixa sozinho. Merge via `mergeSessionBodies` / `mergeImportedSession` (não CRDT, não Funnel).

| Escolha | Detalhe |
|---------|---------|
| Auth | Token opt-in `ASBUILDO_SYNC_TOKEN` (≥ 16 chars); Bearer ou `X-Asbuildo-Sync-Token` |
| Disco / Atlas | MongoDB `asbuildo` se `MONGO_URI`; senão `.asbuildo-data/` |
| Rotas | `/api/sync/status\|library\|sessions/:id` |
| Fotos | Medidas sem JPEG (`keepPhotoMeta`); Anotar/Excluir (qualquer modo) sobe ou apaga `media`; checkbox da Home para forçar envio com foto (cap 8 MB / 16 MB) |
| UI | Home → **Sync (Atlas)**; token em `localStorage` (uma vez); `syncOnlineNow` automático |

`ASBUILDO_ALLOW_LAN=1` continua sendo só “abrir o app na rede”. Token-only liga sync + estáticos na LAN **sem** abrir `/api/ai/*`.

### Fora de escopo (permanece)

- Contas em nuvem, multi-usuário realtime, CRDT, Tailscale Funnel

---

## 3. Opcional — validação humana de campo (não bloqueia release)

Procedimento: [VALIDACAO-CAMPO-A11Y.md](./VALIDACAO-CAMPO-A11Y.md).  
Gates automáticos já no CI. Executar quando houver aparelho + leitor de tela real; anotar data/resultado no checklist. **Sem código pendente** só por existir o checklist.

---

## 4. Decisões de produto adiadas (não viram tarefa sozinhas)

| ID | Tema | Posição atual |
|----|------|----------------|
| **D2** | Unificar Guiado × Lista livre | Manter os dois; reavaliar com uso real em campo |
| **D3** | Tolerância base por “perfil de usuário” | Não fazer; instrumento + “Aceitar assim mesmo” cobrem o caso |

Se o dono decidir, a decisão vira tarefa **neste** arquivo (não reabrir planos históricos).

---

## 5. Como manter este documento

1. **Só existe um plano aberto:** este. Status atual: backlog vazio.  
2. Funcionalidade **nova** grande: ou cabe aqui em fases, ou vira um plano novo **que substitui** este (e este vira histórico com data de fechamento).  
3. Não acumular mais de um dia de trabalho sem commit (regra em [docs/README.md](./README.md)).

---

## 6. Histórico de planos (somente leitura)

Documentos de planos fechados e auditorias datadas **não estão mais no tree** — só no histórico git (último estado completo: commit de arquivamento em `docs/arquivo/`, depois hard-delete). Resumo do que já foi entregue:

| Tema | Entrega |
|------|---------|
| Melhorias futuras | Planta 2D, PDF, anotador, revisita, voz, cut list, perfis custom |
| Evolução planejamento | F1–F6 catálogo / zonas / cut list |
| Modo Profissional + UX | 3º modo de captura |
| Novatos / robustez | Intake enxuto, spread, backup, voz |
| Perfis / elementos | 11 perfis, 26 tipos, gating Pro |
| Hierarquia UX | Obra › Cômodo › Como medir › Checklist |
| A11Y campo | Gates CI + checklist humano |
| Split domShell | Shell modular |
| [D-S5-SYNC-LAN.md](./D-S5-SYNC-LAN.md) | Sync (Atlas) — entregue 2026-08-31; auto-sync 2026-09-02 |
| Fotos anotadas no Atlas | Anotar/Excluir em qualquer modo; `media` + `keepPhotoMeta` — 2026-09-02 |
| Coleta Pro intuitiva | Percurso esquerda/direita + planta/elevação ao vivo + extras “Tem X?” — 2026-09-03 |

Voltar ao [índice](./README.md).
