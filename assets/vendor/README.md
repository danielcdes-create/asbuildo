# heic-to vendorizado

Distribuição `dist/csp/heic-to.js` de `heic-to@1.5.2`, copiada sem alterações. A dependência e sua integridade estão fixadas no `package-lock.json`. Licenças acompanhantes (LGPL-3.0 §4b): `heic-to.LICENSE` (GNU LGPL v3.0 ou posterior) e `gpl-3.0.LICENSE` (GNU GPL v3.0). Fonte, instruções de construção e instruções de substituição/revinculação: consulte `THIRD_PARTY_NOTICES.md` na raiz do projeto e https://github.com/hoppergee/heic-to (`npm ci`, depois copiar `node_modules/heic-to/dist/csp/heic-to.js`).

A aplicação carrega este ESM somente sob demanda quando converte arquivos HEIC/HEIF (excluído do precache bloqueante inicial do Service Worker e aquecido em segundo plano após ativação). O bundle CSP usa um worker local blob; não requer `unsafe-eval`. Não remover os avisos/licenças ao redistribuir.
