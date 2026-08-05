# ARCH-01 — estado pós-split (2026-07-24)

## Entregue

- `js/app/store.js` — store get/set/subscribe
- `js/app/adapters/{storage,network,file}Adapter.js`
- `js/app/controllers/{intakeDraft,library,privacyAi,guideMeasures}Controller.js`
- `js/app/shell/domShell.js` — orquestrador (~261 linhas)
- `js/app/shell/{scopeControls,photoGalleries,libraryUi,reviewUi,guideHandlers,aiHandlers}.js`
- `js/app/shell/{banners,pwa}.js`
- `js/app.js` — composition root (~145 linhas)
- `js/ui/lightboxController.js`

## Controllers testáveis (≥4)

1. `intakeDraftController`
2. `libraryController`
3. `privacyAiController`
4. `guideMeasuresController`

## Estado

Todo o estado de domínio vive no store (`session`, `library`, `stepIndex`, flags IA, dirty intake). Não há `let session` global em `app.js`.

## Split concluído

Ver [docs/PLANO-SPLIT-DOMSHELL.md](../../docs/PLANO-SPLIT-DOMSHELL.md).  
`wire()` permanece no orquestrador (só `addEventListener` delegando). Não há chunk grande pendente obrigatório.
