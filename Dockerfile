# Binário estático Linux (musl) pré-compilado via `cargo zigbuild --release -p asbuildo-server --target x86_64-unknown-linux-musl`
FROM alpine:3.20

RUN apk add --no-cache ca-certificates tzdata && \
    adduser -D -u 1000 asbuildo

WORKDIR /app

COPY target/x86_64-unknown-linux-musl/release/asbuildo-server /app/asbuildo-server
COPY index.html manifest.webmanifest asbuildo.ico sw.js sw-precache.js ./
COPY css/ ./css/
COPY js/ ./js/
COPY assets/ ./assets/

RUN chmod +x /app/asbuildo-server && \
    mkdir -p /app/.asbuildo-data /app/tools/tuya-recon /app/apk && \
    chown -R asbuildo:asbuildo /app/.asbuildo-data /app/tools/tuya-recon /app/apk

USER asbuildo

EXPOSE 5173

ENV PORT=5173
ENV HOST=127.0.0.1
ENV ASBUILDO_TAILSCALE_SERVE=0
ENV RUST_LOG=info

HEALTHCHECK --interval=30s --timeout=15s --start-period=15s --retries=3 \
  CMD ["/app/asbuildo-server", "--health-check", "5173", "127.0.0.1"]

ENTRYPOINT ["/app/asbuildo-server"]
