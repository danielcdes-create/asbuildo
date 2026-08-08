# Auditoria de planos e documentação — 2026-08-07

**Objetivo:** verificar se os planos em `docs/` ainda estão vigentes ou já foram absorvidos pelo código, e deixar **um único plano aberto**.  
**Método:** leitura de todos os `PLANO-*.md` + `D-S5` + `DIVIDAS-RESIDUAIS.md`; cruzamento com exports de domínio, testes e `git status`; execução de 54 testes de perfis/gating/tipos novos.

---

## 1. Veredito

| Conclusão | Detalhe |
|-----------|---------|
| **Quase todos os planos de produto estão fechados** | Código e testes batem com o status “entregue” |
| **Headers/índices estavam desatualizados** | Vários docs ainda diziam “aberto” / “voz aberta” / “F5 aguarda dono” |
| **Único trabalho de feature planejado e não implementado** | **D-S5** (sync LAN multi-dispositivo) — P3, só sob pedido explícito |
| **Risco operacional** | Entrega **Perfis × modos × elementos (2026-08-06)** está no working tree **sem commit** (~2,3k linhas + 4 arquivos untracked) |
| **Ação desta auditoria** | Consolidar o aberto em [PLANO-VIGENTE.md](../PLANO-VIGENTE.md); marcar o resto como histórico |

---

## 2. Inventário de planos (status real)

| Documento | Status no header (antes) | Status real (código) | Destino |
|-----------|--------------------------|----------------------|---------|
| [PLANO-MELHORIAS-FUTURAS.md](./PLANO-MELHORIAS-FUTURAS.md) | ✅ 7/7 fechados | Confirmado (planta, PDF, anotador, revisita, voz, lista de corte, perfis custom) | **Histórico** |
| [PLANO-EVOLUCAO-PLANEJAMENTO.md](./PLANO-EVOLUCAO-PLANEJAMENTO.md) | ✅ F1–F6; mas ainda citava “voz aberta” | F1–F6 no código; voz já fechada em 2026-08-05 | **Histórico** (header corrigido) |
| [PLANO-MODO-PROFISSIONAL.md](./PLANO-MODO-PROFISSIONAL.md) | ✅ MP1–MP7 | `proSequence`, planta/elevação pro, schema v4 | **Histórico** |
| [PLANO-UX-MODO-PROFISSIONAL.md](./PLANO-UX-MODO-PROFISSIONAL.md) | ✅ MP-UX1…6 | Fluxo pro revisado | **Histórico** |
| [PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE.md](./PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE.md) | “Aberto: F5 + A11Y” | F0–F4+F6 feitos; F5 (D1–D3) **decididos**; A11Y gates feitos | **Histórico** (header corrigido) |
| [PLANO-PERFIS-MODOS-ELEMENTOS.md](./PLANO-PERFIS-MODOS-ELEMENTOS.md) | ✅ implementado | 11 perfis, 26 tipos, gating pro — **no disco, não commitado** | **Histórico** (código pendente de commit) |
| [PLANO-VALIDACAO-CAMPO-A11Y.md](./PLANO-VALIDACAO-CAMPO-A11Y.md) | ✅ gates | `a11y-mobile-field` + `a11y-landmarks` | **Histórico** |
| [PLANO-SPLIT-DOMSHELL.md](./PLANO-SPLIT-DOMSHELL.md) | feito | shell split | **Histórico** |
| [D-S5-SYNC-LAN.md](../D-S5-SYNC-LAN.md) | planejado | **Não implementado** (modo LAN `ASBUILDO_ALLOW_LAN` ≠ sync) | Absorvido no **plano vigente** |
| [VALIDACAO-CAMPO-A11Y.md](../VALIDACAO-CAMPO-A11Y.md) | checklist | Procedimento humano (não é plano de código) | Checklist, não plano |

Auditorias datadas (`AUDITORIA-*.md`) são **registro histórico** — não planos abertos.

---

## 3. Cruzamento código × plano de perfis (última entrega)

Medido em runtime (2026-08-07) via `createSurveyScope` + `countActiveMeasures` / `proExtraCatalog` / `profileIsInertInPro`:

| Perfil | Guiado/Lista | Extra em Pro | Inerte em Pro |
|--------|-------------:|-------------:|:-------------:|
| essential | 19 | 0 | sim |
| generic | 58 | 27 | não |
| kitchen | 78 | 49 | não |
| kitchen_service | 96 | 56 | não |
| laundry | 63 | 32 | não |
| bathroom | 74 | 34 | não |
| living | 76 | 36 | não |
| closet_office | 66 | 28 | não |
| balcony | 72 | 38 | não |
| garage_storage | 66 | 39 | não |
| commercial | 67 | 38 | não |

Bate com §10.5 de `PLANO-PERFIS-MODOS-ELEMENTOS.md`.  
Testes: `mode-profile-gating` + `profiles-new` + `element-types-tier1-2` + `profiles` → **54/54 pass**.

---

## 4. Dívidas residuais

[DIVIDAS-RESIDUAIS.md](../DIVIDAS-RESIDUAIS.md): **P1 e P2 históricos fechados**. Único item de feature planejado aberto: **D-S5**.  
Fora de escopo reafirmado: mm só por IA, Bluetooth trena, CAD editável, nuvem multi-usuário, IFC, FF/FL industrial.

Decisões adiadas (não são bugs):

| ID | Decisão | Estado |
|----|---------|--------|
| D2 | Unificar Guiado × Lista livre | Manter os dois até feedback real de campo |
| D3 | Tolerância base por perfil de usuário | Não fazer agora (instrumento + “Aceitar assim mesmo” bastam) |

---

## 5. Docs obsoletos / enganosos (corrigidos nesta auditoria)

1. `PLANO-NOVATOS` header: ainda listava F5 e A11Y como abertos → F5 decidido, gates A11Y feitos.  
2. `PLANO-EVOLUCAO` complementar: “item 7 voz ainda aberto” → voz fechada.  
3. `docs/README.md` e README raiz: listavam vários planos como se fossem roadmap vivo.  
4. `DIVIDAS` “ordem de ataque”: misturava checklist humano com D-S5 e D2 sem um dono único.

---

## 6. Produto após a auditoria

**Asbuildo 1.0.x** está maduro no núcleo de campo: 3 modos de captura, 11 perfis, 26 tipos de elemento, 3 leituras + escape de spread, backup de biblioteca, PWA, IA de escopo opcional, planta/elevação/pro, lista de corte, zonas de projeto.

**Próximo trabalho de produto** não é reabrir planos fechados — é só o que estiver em [PLANO-VIGENTE.md](../PLANO-VIGENTE.md).

---

*Auditoria de documentação; não substitui gate de CI (`npm test` suite completa).*
