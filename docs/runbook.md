# Runbook Operacional (SRE & Produção) — Asbuildo

Procedimentos operacionais padronizados para implantação, validação pós-deploy, rollback de emergência e resposta a incidentes na VPS Linux e no canal OTA.

---

## 1. Pré-Requisitos e Verificação Pré-Deploy

1. Árvore Git **100% limpa** na branch `master` (`git status --short` vazio) antes de gerar qualquer artefato de produção — os scripts `build-vps-package.py`, `build-android.ps1` e `build-windows.ps1` validam o commit `HEAD` e bloqueiam árvores sujas por padrão.
2. Credenciais configuradas apenas em `.env` local (gitignored) e keystore oficial Android em `..\.asbuildo-release-keys\asbuildo-release.jks` (`SHA-256: 6622465EDC3FA762CE71A854BEE64735D5913190D55C3055AE784A121D59900B`). **Jamais** utilize `-AllowSignerRotation` em releases de produção.
3. Para distribuição Windows, disponibilize o certificado de assinatura de código EV/OV e a chave do token ou HSM ao usuário do build em `Cert:\CurrentUser\My` ou `Cert:\LocalMachine\My`. Instale o SignTool do Windows SDK. Na sessão de build, configure `ASBUILDO_AUTHENTICODE_THUMBPRINT` com o thumbprint do certificado e `ASBUILDO_AUTHENTICODE_TIMESTAMP_URL` com a URL RFC 3161 fornecida pela autoridade de assinatura. Verifique a configuração com `powershell -ExecutionPolicy Bypass -File scripts/build-windows.ps1 -ValidateAuthenticodeOnly`.

---

## 2. Procedimento de Build e Implantação em Produção (VPS + OTA)

Executar estritamente em sequência na estação de build Windows (sem concorrência de CPU):

```powershell
# 1. Compilar binário estático Linux musl do servidor
cargo zigbuild --release -p asbuildo-server --target x86_64-unknown-linux-musl

# 2. Empacotar tarball determinístico da VPS (verifica versão, commit e precache PWA)
npm run vps:pack

# 3. Compilar e assinar APK Android (arm64-v8a) + verificação aapt/apksigner/zipalign
powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1

# 4. Compilar EXE x64, assinar com Authenticode e gerar o manifesto OTA do EXE assinado
powershell -ExecutionPolicy Bypass -File scripts/build-windows.ps1
```

O build Windows exige `Valid` em `Get-AuthenticodeSignature`, o certificado configurado e o carimbo de tempo antes de gerar o manifesto OTA. A impressão digital `signer_sha256` do manifesto identifica o certificado OTA. O campo `sha256` corresponde ao conteúdo completo do EXE após a assinatura Authenticode.

### Publicação na VPS (`/opt/asbuildo`)

1. **Backup prévio obrigatório dos artefatos OTA atuais** em `/opt/asbuildo/apk/backup-<timestamp>/`.
2. Transferência via SSH (`scripts.proxy_to_vps` lendo `ASBUILDO_VPS_SSH` do `.env` sem expor credenciais no terminal):
   - Extrair `deploy/packages/asbuildo-vps-latest.tar.gz` em `/opt/asbuildo/`.
   - Copiar os 6 artefatos de `artifacts/` (`asbuildo-arm64.apk`, `asbuildo-windows-x64.exe`, `apk-info.json`, `exe-info.json`, `asbuildo-arm64.manifest.json`, `asbuildo-windows-x64.manifest.json`) para `/opt/asbuildo/apk/`.
3. Aplicar DDL/índices idempotentes e reconstruir o container:
   ```bash
   cd /opt/asbuildo
   docker compose build --pull
   docker compose run --rm asbuildo /app/asbuildo-server --ensure-mongo
   docker compose run --rm asbuildo /app/asbuildo-server --audit-mongo
   docker compose up -d
   ```
4. **Smoke pós-deploy obrigatório:**
   - `GET http://127.0.0.1:5173/api/health` → `ok: true`, `version: "2.3.5"`, header `x-asbuildo-store-healthy: true`.
   - `GET http://127.0.0.1:5173/api/apk/info` e `/api/exe/info` → `version_code: 20305`, `manifest_signature` RSA-4096 presente e `sha256` idêntico aos manifestos em `artifacts/`.
   - `HEAD http://127.0.0.1:5173/apk` e `HEAD http://127.0.0.1:5173/exe` → `200 OK` com `Content-Length` exato.

---

## 3. Procedimento de Rollback Rápido (< 2 minutos)

Caso o healthcheck pós-deploy falhe ou seja detectada regressão em produção:

1. **Rollback dos artefatos OTA (`/opt/asbuildo/apk/`):**
   ```bash
   cp -f /opt/asbuildo/apk/backup-<timestamp>/* /opt/asbuildo/apk/
   ```
   > Para reverter um APK já instalado em campo, publique um hotfix a partir da tag estável com um `versionCode` superior ao instalado. O instalador Android rejeita downgrade automático.
2. **Rollback do container `asbuildo-server`:**
   - Baixar o ativo `asbuildo-vps-v<versao-anterior>.tar.gz` da GitHub Release anterior (`gh release download v2.1.19`), validar seu `.sha256`, extrair sobre `/opt/asbuildo` e executar `docker compose build && docker compose up -d`.

---

## 4. Resposta a Incidentes Comuns

### 4.1. Container reiniciando no boot (`Split-Brain Protection`)
- **Sintoma:** `docker logs asbuildo-server` exibe falha ao conectar em `MONGO_URI` e encerra com código `!= 0`.
- **Causa:** Quando `MONGO_URI` está configurada, o servidor recusa cair silenciosamente para `.asbuildo-data/` a fim de evitar *split-brain*.
- **Ação:**
  1. Verificar conectividade DNS/TLS da VPS até o MongoDB Atlas e IP allowlist do cluster.
  2. Testar manualmente: `docker compose run --rm asbuildo /app/asbuildo-server --audit-mongo`.
  3. **Apenas em contingência extrema prolongada**, definir temporariamente `ASBUILDO_ALLOW_DISK_FALLBACK=1` em `/opt/asbuildo/.env` (o servidor sinalizará `x-asbuildo-disk-fallback: true` em `/api/health`) e remover a flag assim que o Atlas normalizar.

### 4.2. Falha em `--audit-mongo` (`missing_index`, `index_options_drift` ou `missing_media`)
- **Sintoma:** `audit-mongo` retorna `"ok": false`.
- **Ação:**
  - Para `missing_index` ou `index_options_drift`: executar `/app/asbuildo-server --ensure-mongo` (idempotente) para recriar índices obrigatórios (`projects_room_sessionId`, `snapshots_active_saved`, `guard_updatedAt_ttl`, `measurement_asset_unique`, `media_chunk_unique`).
  - Para `project_membership_mismatch` ou exclusão parcial interrompida: reiniciar o `asbuildo-server` (executa `reconcile_partial_deletions()` automaticamente no boot).
  - Para `missing_media`: inspecionar a sessão listada (pode indicar sincronização antiga interrompida antes do envio do binário); reabrir a sessão no aparelho de origem com **"Incluir fotos"** marcado e clicar em **Enviar ambiente atual** restaura os bytes em `media`/`mediaChunks`.

Os auditores Node e Rust usam a mesma [exceção de mídia histórica](../asbuildo-server/src/audit-accepted-missing-media.json). Ela se aplica à ausência do documento do croqui da Suíte na base `asbuildo`. Documentos de mídia existentes e outras referências passam pelas verificações normais.

### 4.3. Erros `429` ou Timeout nas Rotas `/api/ai/*` (xAI)
- **Sintoma:** Síntese executiva ou geração de croqui retorna `429` ou `504`.
- **Causa:** Limite concorrente de proteção de RAM (`media_upload_gate` / `media_download_gate` / `ai_gate` sob `mem_limit: 384m`) ou latência/cota da API xAI.
- **Ação:**
  1. Conferir uso de memória do container: `docker stats --no-stream asbuildo-server` (normal em repouso: `~3–12 MiB`; pico sob upload de 16 MiB: `< 110 MiB`).
  2. Verificar validade/saldo de `XAI_API_KEY` e ajustar `XAI_HTTP_TIMEOUT_MS` se necessário.
  3. A coleta dimensional, os cálculos geométricos e todas as exportações (`ZIP`, `PDF`, `DXF`, `CSV`, `JSON`) seguem **100% operacionais offline** independentemente da disponibilidade da xAI.

---

## 5. Backup e Recuperação de Desastres — MongoDB Atlas (PITR & `mongodump`/`mongorestore`)

### 5.1. Retenção Cloud Backup / Point-in-Time Restore (PITR)
- No cluster MongoDB Atlas de produção (database `asbuildo`, DDL v7, 9 coleções: `sessions`, `projects`, `media`, `mediaChunks`, `snapshots`, `catalog`, `sessionTombstones`, `sessionMutationGuards`, `measurementPhotoJobs`), mantenha **Cloud Backup** habilitado com snapshots diários (retenção mínima de 7 dias) e **Continuous Cloud Backup (PITR)** quando suportado pelo tier do cluster.

### 5.2. Backup Lógico Consistente sob Demanda (`mongodump --oplog`)
Para gerar um dump consistente transacional antes de migrações estruturais:
```bash
mongodump --uri="$MONGO_URI" --db=asbuildo --gzip --archive="/secure-backups/asbuildo-$(date -u +%Y%m%dT%H%M%SZ).gz"
```
> Nunca armazene arquivos `.gz` de backup dentro do diretório público do repositório ou em `/opt/asbuildo/apk/`.

### 5.3. Restauração Verificada em Destino Limpo (`mongorestore` + `--ensure-mongo` + `--audit-mongo`)
1. Pausar o tráfego de escrita (`docker compose stop asbuildo`) para evitar mutações concorrentes durante o restore.
2. Restaurar o arquivo em database limpo ou cluster de recuperação:
   ```bash
   mongorestore --uri="$MONGO_URI" --nsInclude="asbuildo.*" --drop --gzip --archive="/secure-backups/asbuildo-<timestamp>.gz"
   ```
3. Reaplicar validadores `$jsonSchema` DDL v7 e índices únicos, auditar integridade referencial/chunks e religar o serviço:
   ```bash
   cd /opt/asbuildo
   docker compose run --rm asbuildo /app/asbuildo-server --ensure-mongo
   docker compose run --rm asbuildo /app/asbuildo-server --audit-mongo
   docker compose up -d
   ```
4. Confirmar `"ok": true` no `--audit-mongo` (`0` chunks ausentes, `0` órfãos) e `x-asbuildo-store-healthy: true` em `GET /api/health`.
