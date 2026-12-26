# syntax=docker/dockerfile:1.7
# Pipeline multi-estágio com camada de dependências imune a bump de versão (`runtime-standalone`)
# e estágio padrão enxuto (`runtime`) compatível com pacote determinístico da VPS (1 vCPU / 1 GB RAM).

FROM alpine:3.21 AS runtime-base
RUN apk add --no-cache ca-certificates tzdata && \
    adduser -D -u 1000 asbuildo && \
    mkdir -p /app/.asbuildo-data /app/tools/tuya-recon /app/apk && \
    chown -R asbuildo:asbuildo /app/.asbuildo-data /app/tools/tuya-recon /app/apk
WORKDIR /app

# --- Estágio opcional de compilação isolada de dependências (imune a bump de versão) ---
FROM rust:1-alpine3.21 AS rust-deps
RUN apk add --no-cache musl-dev pkgconfig
WORKDIR /build
COPY Cargo.toml Cargo.lock ./
COPY crates/asbuildo-core/Cargo.toml crates/asbuildo-core/Cargo.toml
COPY asbuildo-server/Cargo.toml asbuildo-server/Cargo.toml
COPY src-tauri/Cargo.toml src-tauri/Cargo.toml
RUN sed -i -E 's/^version\s*=\s*"[^"]+"/version = "0.0.0"/' Cargo.toml && \
    sed -i -E 's/^version\s*=\s*"[^"]+"/version = "0.0.0"/' src-tauri/Cargo.toml && \
    awk 'BEGIN{pkg=""} /^\[\[package\]\]/{pkg=""} /^name = "(asbuildo-core|asbuildo-server|asbuildo-tauri)"/{pkg=$3} /^version = / && pkg != "" {$0="version = \"0.0.0\""; pkg=""} {print}' Cargo.lock > Cargo.lock.norm && \
    mv Cargo.lock.norm Cargo.lock && \
    mkdir -p crates/asbuildo-core/src asbuildo-server/src src-tauri/src && \
    printf 'pub const APP_VERSION: &str = "0.0.0";\n' > crates/asbuildo-core/src/lib.rs && \
    printf 'pub fn stub() {}\n' > asbuildo-server/src/lib.rs && \
    printf 'fn main() {}\n' > asbuildo-server/src/main.rs && \
    printf 'pub fn stub() {}\n' > src-tauri/src/lib.rs && \
    printf 'fn main() {}\n' > src-tauri/src/main.rs
RUN --mount=type=cache,target=/usr/local/cargo/registry,sharing=locked \
    --mount=type=cache,target=/usr/local/cargo/git,sharing=locked \
    CARGO_INCREMENTAL=0 cargo build --locked --release -p asbuildo-server --target x86_64-unknown-linux-musl && \
    rm -rf crates/asbuildo-core/src asbuildo-server/src \
           target/x86_64-unknown-linux-musl/release/asbuildo-server \
           target/x86_64-unknown-linux-musl/release/deps/asbuildo* \
           target/x86_64-unknown-linux-musl/release/deps/libasbuildo* \
           target/x86_64-unknown-linux-musl/release/.fingerprint/asbuildo-*

FROM rust-deps AS rust-builder
COPY Cargo.toml Cargo.lock ./
COPY crates/asbuildo-core ./crates/asbuildo-core
COPY asbuildo-server ./asbuildo-server
COPY src-tauri/Cargo.toml src-tauri/Cargo.toml
RUN --mount=type=cache,target=/usr/local/cargo/registry,sharing=locked \
    --mount=type=cache,target=/usr/local/cargo/git,sharing=locked \
    CARGO_INCREMENTAL=0 cargo build --locked --release -p asbuildo-server --target x86_64-unknown-linux-musl && \
    install -Dm755 target/x86_64-unknown-linux-musl/release/asbuildo-server /out/asbuildo-server

# --- Runtime completo compilado a partir do código-fonte (`docker buildx build --target runtime-standalone`) ---
FROM runtime-base AS runtime-standalone
COPY assets/ ./assets/
COPY css/ ./css/
COPY manifest.webmanifest asbuildo.ico sw.js ./
COPY js/ ./js/
COPY index.html sw-precache.js ./
COPY --from=rust-builder --chmod=0755 /out/asbuildo-server /app/asbuildo-server
USER asbuildo
EXPOSE 5173
ENV PORT=5173 \
    HOST=127.0.0.1 \
    ASBUILDO_TAILSCALE_SERVE=0 \
    RUST_LOG=info
HEALTHCHECK --interval=30s --timeout=15s --start-period=15s --retries=3 \
  CMD ["/app/asbuildo-server", "--health-check"]
ENTRYPOINT ["/app/asbuildo-server"]

# --- Estágio padrão (`runtime`): usa binário estático musl pré-compilado (CI artifact / VPS tarball) ---
FROM runtime-base AS runtime
COPY assets/ ./assets/
COPY css/ ./css/
COPY manifest.webmanifest asbuildo.ico sw.js ./
COPY js/ ./js/
COPY index.html sw-precache.js ./
COPY --chmod=0755 target/x86_64-unknown-linux-musl/release/asbuildo-server /app/asbuildo-server
USER asbuildo
EXPOSE 5173
ENV PORT=5173 \
    HOST=127.0.0.1 \
    ASBUILDO_TAILSCALE_SERVE=0 \
    RUST_LOG=info
HEALTHCHECK --interval=30s --timeout=15s --start-period=15s --retries=3 \
  CMD ["/app/asbuildo-server", "--health-check"]
ENTRYPOINT ["/app/asbuildo-server"]
