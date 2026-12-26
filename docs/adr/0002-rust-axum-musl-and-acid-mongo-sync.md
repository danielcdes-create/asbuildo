# ADR 0002: Servidor Estático Rust (`musl`) e Sincronização ACID no MongoDB Atlas

- **Status:** Aceito
- **Data:** 2026-12-04

## Contexto

O servidor de produção compartilha uma instância VPS Linux restrita (`1 vCPU / 956 MiB RAM`) com outros serviços em produção e sincroniza levantamentos com fotos entre celular/tablet de campo e estação de escritório. Falhas no meio de um envio ou edições concorrentes entre dois aparelhos não podem corromper obras, perder fotos nem causar *split-brain* entre disco local e banco remoto.

## Decisão

1. Compilar `asbuildo-server` (`axum` + `tokio` + `mongodb` + `rustls`) como binário estático `x86_64-unknown-linux-musl` em container `alpine:3.21`. O Compose vigente tem `mem_limit: 384m`. A medição histórica registrou redução de ~110 MiB (Node.js) para ~3,3 MiB em repouso.
2. Persistir no database `asbuildo` (DDL v7, 9 coleções com `$jsonSchema` idêntico entre Rust e Node) usando transações ACID (`ReadConcern::snapshot`, `WriteConcern::majority`) condicionadas por `expectedServerRevision` (`409 VERSION_CONFLICT`), separando rasters binários em `media` + `mediaChunks` (`<= 2 MiB`) e governando exclusões por tombstones monotônicos.
3. No conflito `409`, o cliente busca o envelope remoto completo com `?includePhoto=1` e reconcilia em 3 vias contra a base ancestral (`syncBases`) com `mediaSyncMode: 'merge'`, preservando fotos enviadas por outros dispositivos.
4. Quando `MONGO_URI` está definida, bloquear fallback silencioso para disco no boot (*fail-fast*), salvo flag explícita de emergência `ASBUILDO_ALLOW_DISK_FALLBACK=1`.

## Consequências

- **Positivas:** Consumo mínimo de RAM, proteção contra OOM via semáforos (`media_upload_gate` / `ai_gate`), consistência transacional comprovada sob falhas de rede e zero perda silenciosa de mídia em conflitos concorrentes.
- **Trade-offs:** Exige topologia Replica Set / Atlas para transações MongoDB e compilação cruzada `cargo-zigbuild` no fluxo de release.
