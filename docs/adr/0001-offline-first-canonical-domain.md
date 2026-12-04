# ADR 0001: Domínio Canônico Puro e Arquitetura Offline-First sem Bundler

- **Status:** Aceito
- **Data:** 2026-12-04

## Contexto

Levantamentos dimensionais em obras ocorrem frequentemente em subsolos, áreas técnicas ou edifícios em reforma sem conectividade móvel confiável. Além disso, erros de arredondamento ou divergências entre tela de revisão, planta SVG, lista de corte, CSV, DXF e PDF comprometem diretamente a fabricação de marcenaria sob medida.

## Decisão

1. Concentrar 100% das regras metrológicas, geométricas, de validação e de exportação em módulos ES2022 puros em `js/domain/` (sem acesso a DOM, `window`, `localStorage` ou `fetch`), espelhando as estruturas de hidratação, mídia e concorrência em `crates/asbuildo-core` (Rust).
2. Operar no cliente sem etapa de transpilação/empacotamento opaco (*zero-bundler ESM*), com cache imutável verificado por SHA-256 no Service Worker (`sw.js` + `sw-precache.js`) e persistência local primária (`localStorage` + `IndexedDB` na Web; `NativeLocalStore` atômico em disco nos apps Tauri v2).
3. Impor fronteira estrita de importação (`js/app/* -> js/ui/* -> js/domain/*`), auditada automaticamente pelos gates do repositório.

## Consequências

- **Positivas:** Operação integral em campo sem internet; testes unitários de domínio rodam diretamente em Node.js em poucos segundos com cobertura `c8` obrigatória; paridade matemática exata entre todas as visualizações e formatos exportados.
- **Trade-offs:** Toda adição ou alteração de ativo estático exige regenerar `sw-precache.js` (`npm run pwa:build`), validado automaticamente em `npm run check:fast` e nos testes de paridade Rust.
