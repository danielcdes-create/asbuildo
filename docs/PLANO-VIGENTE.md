# Plano vigente — Asbuildo

**Status:** 🔓 **único plano aberto** (atualizado 2026-08-07)  
**Substitui como “próximo trabalho”:** todos os `PLANO-*.md` anteriores e o uso de `D-S5-SYNC-LAN.md` como se fosse roadmap paralelo.  
**Auditoria de origem:** [AUDITORIA-PLANOS-2026-08-07.md](./arquivo/AUDITORIA-PLANOS-2026-08-07.md)  
**Guia de obra:** [GUIA-DE-CAMPO.md](./GUIA-DE-CAMPO.md) · **Manual:** [DOCUMENTACAO.md](./DOCUMENTACAO.md) · **Dívidas:** [DIVIDAS-RESIDUAIS.md](./DIVIDAS-RESIDUAIS.md)

> Planos antigos e auditorias datadas estão em [`docs/arquivo/`](./arquivo/README.md). Não reabrir fases marcadas ✅ sem achado novo de campo ou pedido explícito do dono.

---

## 0. Estado do produto (baseline)

| Área | Estado |
|------|--------|
| Núcleo as-built (3 leituras, mm, Int/Ext, export) | Estável |
| Modos Guiado / Lista livre / Profissional | Entregues |
| 11 perfis + 26 tipos de elemento + gating Pro | Entregue e commitado (§1 ✅) |
| Hierarquia Obra › Cômodo › Checklist | ✅ Entregue 2026-08-07 — [PLANO-HIERARQUIA-UX.md](./arquivo/PLANO-HIERARQUIA-UX.md) |
| Novatos: intake enxuto, spread+escape, backup, voz | Entregues |
| A11Y: gates CI + checklist humano | Gates feitos; passada humana opcional |
| Sync multi-dispositivo (D-S5) | **Não implementado** (§2) |

### 0b. Hierarquia UX + modo de medição — ✅ Feito 2026-08-07

Redesenho: **Obra › Cômodo › Como medir › Checklist**. Topbar breadcrumb, home por obra, `roomName`, diálogos de criação (modo na criação do cômodo + painel compacto no Escopo antes do checklist). Detalhe: [PLANO-HIERARQUIA-UX.md](./arquivo/PLANO-HIERARQUIA-UX.md) · [DOCUMENTACAO.md §2](./DOCUMENTACAO.md#2-fluxo-do-usuário).

Gate de regressão (após qualquer mudança):

```bash
npm run pwa:build && npm test && npm run lint && npm run typecheck && npm run audit && npm run coverage && npm run pwa:check && npm run format:check
```

---

## 1. Higiene imediata — commit da entrega de perfis (P0 operacional) — ✅ Feito 2026-08-07

**Não era feature nova** — o plano [histórico: PLANO-PERFIS-MODOS-ELEMENTOS](./arquivo/PLANO-PERFIS-MODOS-ELEMENTOS.md) já estava implementado e validado, mas o working tree ficou ~2,3k linhas sem commit.

**Feito:** gate completo verde (1033 testes, lint, typecheck, audit 0, coverage, pwa, format) + commit em master com a feature, testes e consolidação de docs (`PLANO-VIGENTE`, `AUDITORIA-PLANOS-2026-08-07`).

---

## 2. D-S5 — Sync LAN multi-dispositivo (único item de feature planejado)

**Prioridade:** P3 — **só implementar com pedido explícito do dono**.  
**Design técnico completo (anexo):** [D-S5-SYNC-LAN.md](./D-S5-SYNC-LAN.md).

### O que NÃO é D-S5 (já existe)

- `ASBUILDO_ALLOW_LAN=1` no dev-server: abre estáticos + APIs na rede local.
- Isso **não** sincroniza sessões entre dispositivos; cada browser tem seu `localStorage`.

### Objetivo (quando priorizado)

Tablet/celular na **mesma LAN** faz push/pull de ambientes contra o `npm start` do PC, com merge via `mergeSessionBodies` (não CRDT, não nuvem).

| Escolha | Detalhe |
|---------|---------|
| Auth | Token opt-in `ASBUILDO_SYNC_TOKEN` (≥ 16 chars) |
| Disco | `.asbuildo-data/` no PC servidor (gitignore) |
| Rotas | `/api/sync/status|library|sessions/:id` |
| Fotos | Default sem mídia no push; opt-in com cap de body |

### Fases de implementação (quando destravar)

| Fase | Entrega | Aceite |
|------|---------|--------|
| **S1** | `scripts/sync-store.mjs` + rotas no dev-server + env no `.env.example` | status/library/CRUD session em disco com token |
| **S2** | Cliente: adapter de sync + UI mínima (status, puxar, empurrar) | roundtrip 2 browsers na LAN |
| **S3** | Merge de conflito reusando `sessionMerge`; push sem mídia default | teste de conflito medido |
| **S4** | Docs + testes de segurança (token ausente, peer inválido) | gate cheio verde |

### Fora de escopo (não negociar neste plano)

- Contas em nuvem, multi-usuário realtime, CRDT  
- Cotas mm só por visão/IA, Bluetooth da trena, CAD editável, IFC  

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

1. **Só existe um plano aberto:** este.  
2. Ao fechar §1 ou §2, marcar a seção ✅ e enxugar. Se D-S5 for entregue e não houver próximo item, o status do arquivo vira `✅ backlog vazio — aguardando pedido de produto`.  
3. Funcionalidade **nova** grande: ou cabe aqui em fases, ou vira um plano novo **que substitui** este (e este vira histórico com data de fechamento).  
4. Não acumular mais de um dia de trabalho sem commit (regra em [docs/README.md](./README.md)).

---

## 6. Histórico de planos (somente leitura)

| Arquivo | Entrega |
|---------|---------|
| [PLANO-MELHORIAS-FUTURAS.md](./arquivo/PLANO-MELHORIAS-FUTURAS.md) | 7 itens (planta, PDF, anotador, revisita, voz, …) |
| [PLANO-EVOLUCAO-PLANEJAMENTO.md](./arquivo/PLANO-EVOLUCAO-PLANEJAMENTO.md) | F1–F6 planejamento / catálogo / zonas / cut list |
| [PLANO-MODO-PROFISSIONAL.md](./arquivo/PLANO-MODO-PROFISSIONAL.md) + [UX](./arquivo/PLANO-UX-MODO-PROFISSIONAL.md) | 3º modo + revisão UX |
| [PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE.md](./arquivo/PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE.md) | Novatos, spread, backup, voz |
| [PLANO-PERFIS-MODOS-ELEMENTOS.md](./arquivo/PLANO-PERFIS-MODOS-ELEMENTOS.md) | 11 perfis, 26 tipos, gating |
| [PLANO-VALIDACAO-CAMPO-A11Y.md](./arquivo/PLANO-VALIDACAO-CAMPO-A11Y.md) + [SPLIT](./arquivo/PLANO-SPLIT-DOMSHELL.md) | A11Y gates; split shell |
| [D-S5-SYNC-LAN.md](./D-S5-SYNC-LAN.md) | Design detalhado do §2 |
| [AUDITORIA-PLANOS-2026-08-07.md](./arquivo/AUDITORIA-PLANOS-2026-08-07.md) | Esta consolidação |

Voltar ao [índice](./README.md).
