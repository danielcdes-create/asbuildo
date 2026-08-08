# Plano — Split adicional de `domShell.js`

**Status:** ✅ **FECHADO (histórico)** — feito (2026-07-24).  
**Não é plano aberto.** Trabalho futuro: [PLANO-VIGENTE.md](../PLANO-VIGENTE.md).

## Objetivo

Extrair de `js/app/shell/domShell.js` (~1390 linhas) os chunks scope, fotos, library/recovery, review/export, guia e IA, no padrão `banners.js` / `pwa.js`. `createDomShell` permanece orquestrador fino. Sem mudança de produto (mesmos IDs DOM e controllers).

## Módulos

| Arquivo | Conteúdo |
|---------|----------|
| `scopeControls.js` | Perfil, módulos, qty, croqui |
| `photoGalleries.js` | Galerias wide/clarified/strips, anexos de etapa |
| `libraryUi.js` | Biblioteca, recuperação, download/import, multi-aba |
| `reviewUi.js` | Revisão, export, audit, slope, checklist |
| `guideHandlers.js` | Render guia + handlers medida/N/A/nav |
| `aiHandlers.js` | Auto-pipeline, apply scope, status IA |

## Fora de escopo

- Extrair mais controllers de domínio
- Mudar HTML/IDs
- Refator grande de `sessionHelpers.js`
