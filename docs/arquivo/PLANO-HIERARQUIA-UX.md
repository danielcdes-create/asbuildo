# Plano — Hierarquia Obra › Cômodo › Checklist (2026-08-07)

**Status:** ✅ **implementado e validado** (2026-08-07) — hierarquia + ponto do **modo de medição**; documentação alinhada em [GUIA-DE-CAMPO.md](../GUIA-DE-CAMPO.md) e [DOCUMENTACAO.md §2](../DOCUMENTACAO.md#2-fluxo-do-usuário).  
**Origem:** feedback do dono — projeto/ambiente/perfil “sem lógica”; depois: modo (Guiado/Lista/Pro) no lugar errado do fluxo.

## Diagnóstico (como estava)

| Conceito real | Onde morava | Problema de UI |
|---------------|-------------|----------------|
| **Obra/projeto** (cliente, endereço) | `projectId` só no índice; botão `prompt()` órfão | Parecia secundário; criar projeto sem cômodo era absurdo |
| **Cômodo** (unidade de medição) | `basicDescription` + título da lista | Descrição do local = nome do cômodo; confuso |
| **Checklist** (como medir) | `surveyScope.profileId` (“Perfil”) | Parecia “tipo de sala” igual ao nome |

Boas práticas (apps de obra/campo, Files, Notion, Linear, apps de survey):

1. **Container primeiro** — obra agrupa cômodos; vazio permite “criar obra → primeiro cômodo”.
2. **Nome ≠ nota** — identidade curta vs. descrição livre.
3. **Contexto sempre visível** — breadcrumb `Obra › Cômodo` no topo.
4. **Ações no nível certo** — “+ Obra” no topo da home; “+ Cômodo” dentro da obra (ou com seletor de obra).
5. **Template secundário** — checklist/perfil é “como medir”, não o nome do lugar.

## Modelo alvo

```
Obra (projeto)          ex.: "Casa Silva", "Apt 302 — Bloco B"
  └── Cômodo            ex.: "Cozinha", "Salinha"
        └── Checklist   perfil: genérico / cozinha / essencial… (como medir)
```

## Entregas

1. Campo `session.roomName` (nome do cômodo); descrição vira nota opcional.
2. Home **Projetos e cômodos** com grupos claros + CTAs corretos.
3. Diálogos: nova obra → em seguida novo cômodo; novo cômodo com seletor de obra.
4. Topbar: breadcrumb `Obra › Cômodo`; logo abre a home com aria claro.
5. Intake: bloco “Onde estou medindo” (obra + cômodo + checklist).
6. Gate do guia: foto + identidade do cômodo (`roomName` ou legado descrição).
7. **Modo de medição** (Guiado / Lista / Pro) — ver § abaixo (2026-08-07).

## Modo de medição — onde e por quê (2026-08-07)

O modo **não é** obra, cômodo nem checklist. É *como* a coleta acontece.

| Boas práticas | Aplicação no Asbuildo |
|---------------|------------------------|
| Decisão de workflow no início da unidade de trabalho | Diálogo **Novo cômodo** → “Como você vai medir?” (3 cards) |
| Ajuste perto do que depende dela | Escopo: painel compacto **antes do checklist** (`#capture-mode-panel`) |
| Troca operacional no contexto de uso | Medir: Guiado ⟷ Lista; Pro = badge |
| Não enterrar no meio de formulário de conteúdo | Removido o bloco longo solto no meio do Escopo |

Detalhe de produto: [DOCUMENTACAO.md §2](../DOCUMENTACAO.md#2-fluxo-do-usuário).

## Fora de escopo

- Sync multi-dispositivo (D-S5).
- Renomear ids de perfil builtin.
- Cloud / multi-usuário.
