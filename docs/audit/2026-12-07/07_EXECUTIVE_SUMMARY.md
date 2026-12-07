# 07 — Sumário Executivo da Auditoria Técnica e Adversarial

- **Sistema Auditado:** **Asbuildo** — Plataforma Offline-First de Levantamento Dimensional *As-Built* para Marcenaria, Arquitetura de Interiores e Engenharia Civil
- **Versão / Commit Auditado:** `v2.2.6` (`versionCode: 20206`) · Commit `271c35199fc00ffd93f09591467ed7f24d76104d` (`master`)
- **Data da Auditoria:** `2026-12-07`
- **Integridade do Escopo:** **Zero alterações no código-fonte** (`git diff` vazio) · **Zero mutações em banco de dados** · **Zero exposição de segredos** · Relatório histórico `docs/audit/2026-12-04.md` integralmente preservado.

---

## 1. Visão Geral Executiva e Maturidade Técnica Observada

O **Asbuildo v2.2.6** demonstra engenharia incomumente disciplinada em várias frentes:
- Domínio JavaScript sem framework externo, tipado via JSDoc `@ts-check` (`177` arquivos aprovados sem erros) e coberto em **94,76% de linhas** (`81,12%` branches, `98,16%` funções) por `183` arquivos de testes unitários;
- Servidor de produção em Rust estático (`asbuildo-server` + `asbuildo-core`, `x86_64-unknown-linux-musl`) com **`0` warnings no Clippy**, **`55/55` testes Rust aprovados**, CSP rigorosa sem `'unsafe-inline'` para scripts, comparação de segredos em tempo constante via SHA-256 (`REF-02`), bloqueio de redirects cross-origin na ponte HTTP nativa (`REF-03`) e pinning exemplar de certificado X.509 no canal OTA Android (`REF-04`);
- Persistência MongoDB Atlas com transações multi-documento (`majority` / `snapshot`), validadores `$jsonSchema` DDL v7 nas 9 coleções e controle de concorrência otimista (OCC `409 VERSION_CONFLICT`).

Todavia, **conformidade com linters e aprovação nos testes existentes não equivalem à ausência de defeitos**. Ao questionar adversarialmente as fronteiras entre módulos (UI ↔ Domínio ↔ Sync 3-vias ↔ Servidor Rust ↔ MongoDB Atlas ↔ Bridge Tauri/BLE ↔ Container `192 MiB`), a equipe de auditoria identificou **28 achados deduplicados** (sendo **13 confirmados por reprodução experimental direta** e **15 confirmados por evidência estática conclusiva**), além de **5 hipóteses formalmente refutadas** na revisão cética independente.

> **Declaração Metodológica:** Nenhum processo de auditoria pode declarar um software completamente seguro ou livre de defeitos; as conclusões deste relatório refletem rigorosamente as evidências estáticas e experimentais obtidas sobre o commit `271c35199fc00ffd93f09591467ed7f24d76104d`, dentro das limitações operacionais documentadas em `04_VALIDATION_EVIDENCE.md` (§5).

---

## 2. Distribuição Consolidada por Severidade × Nível de Confiança

| Severidade | Confirmado por Reprodução | Confirmado por Evidência Estática Conclusiva | Fortemente Sustentado / Pendente | **Total Deduplicado** |
| :--- | :---: | :---: | :---: | :---: |
| **P0 — Crítico** | `1` (`ASB-2026-01`) | `0` | `0` | **1** |
| **P1 — Alto** | `3` (`ASB-2026-02`, `04`, `06`) | `3` (`ASB-2026-03`, `05`, `07`) | `0` | **6** |
| **P2 — Médio** | `7` (`ASB-2026-08`, `13`, `14`, `15`, `16`, `18`, `20`) | `7` (`ASB-2026-09`, `10`, `11`, `12`, `17`, `19`, `21`) | `0` | **14** |
| **P3 — Baixo** | `2` (`ASB-2026-22`, `23`) | `3` (`ASB-2026-24`, `25`, `26`) | `0` | **5** |
| **P4 — Oportunidade** | `0` | `2` (`ASB-2026-27`, `28`) | `0` | **2** |
| **Total Geral** | **13** | **15** | **0** | **28** *(+ 5 Refutados)* |

---

## 3. Principais Riscos Estratégicos que Exigem Ação Prioritária (`P0` e `P1`)

1. **`[P0]` Integridade do Selo `APROVADA PARA FABRICAÇÃO` (`ASB-2026-01` — Reproduzido):**
   - Após um engenheiro aprovar e congelar (`frozen`) um levantamento para corte de marcenaria, é possível alterar folgas/espessuras (`setSessionSettings`, mudando as dimensões da Lista de Corte), editar medidas na UI, alterar `datum`/contrapiso a partir de outro projeto da mesma sessão ou mesclar abas mantendo `documentStatus === 'frozen'`. Pior: ocorre *split-brain* entre exportadores — o relatório `.txt` revoga o selo, enquanto **o PDF técnico e o JSON continuam estampando `APROVADA PARA FABRICAÇÃO`** sobre medidas alteradas.
2. **`[P1]` Bypass de Controle de Acesso Tailscale/Token quando `ASBUILDO_ALLOW_LAN=1` (`ASB-2026-02` — Reproduzido no binário Rust):**
   - Com `ASBUILDO_ALLOW_LAN=1` (ativo no `.env` operacional), `GET /` emite `asbuildo_ai_session` a qualquer cliente HTTP alcançável, e `check_sync_access`/`check_ai_access` autorizam imediatamente o portador do cookie **antes** de avaliar `ASBUILDO_TAILSCALE_ALLOWED_USERS`, `ASBUILDO_TAILSCALE_HOST`, `X-Forwarded-For`, `Tailscale-Funnel-Request` ou `ASBUILDO_SYNC_TOKEN`, concedendo leitura, escrita e exclusão de obras.
3. **`[P1]` Queda do Servidor por OOM-Kill sob `mem_limit: 192m` (`ASB-2026-03`):**
   - Um único worker `MeasurementPhotoJobs` processando foto de `16 MiB` aloca `~193,3 MiB` simultâneos em cópias Base64/UTF-8/JSON DOM (e há `MAX_CONCURRENT_JOBS = 2`, além de downloads de `16 MiB` sem semáforo e `res.text()` ilimitado em `XaiClient`), excedendo sozinho o teto rígido `mem_limit: 192m` do container de produção na VPS.
4. **`[P1]` Erro Metrológico Não-Conservador em Desaprumo e Corpo Rígido (`ASB-2026-04` — Reproduzido):**
   - `computeFocusedRigidBody` usa `recordedMm` em vez de `maxMagnitudeMm` (subestimando a perda de vão útil em `8 mm` no caso `[4, 8, 12]`), e `evaluatePlumbContext` utiliza `reading1` bruto de medidas marcadas como reprovadas (`needsRecollect: true`).
5. **`[P1]` Perda de Anexos Fotográficos em Conflito `409` e Ressurreição de Medidas Excluídas (`ASB-2026-05` & `ASB-2026-06` — Reproduzido):**
   - Em conflito `409`, o auto-sync baixa o remoto sem `?includePhoto=1` (apagando `measures[*].attachments` locais após `acceptSyncBase`), enquanto no servidor `merge_preserved_session_media` **ressuscita medidas inteiras excluídas pelo usuário** caso tivessem foto anexada na versão anterior.
6. **`[P1]` Ressurreição Forense Pós-Wipe de Privacidade (`ASB-2026-07`):**
   - Corridas entre `wipeAllLocalData` e operações em voo no `NativeLocalStore` (Tauri Rust sem `wipe_generation`), `prepareLegacyMedia`, `persistRemoteTombstones` e `beforeunload` permitem que fotos e metadados de clientes reapareçam em disco/IndexedDB/localStorage após confirmação de apagamento total.

---

## 4. Destaques Relevantes de Nível Médio (`P2`) e Evidência Real no Banco Atlas

- **Comprovação empírica somente-leitura no MongoDB Atlas (`ASB-2026-13` & `ASB-2026-14`):** A execução comparativa de `node scripts/audit-mongo.mjs` e `asbuildo-server.exe --audit-mongo` sobre o banco real `asbuildo` revelou que: (a) ambos falham atualmente com `EXIT=1` após um auto-sync normal por tratar `measurement_asset_pending` como falha fatal; e (b) o auditor do binário Rust **deixou escapar 1 `missing_media` real** em `clarifiedPhotos` (`clar_4b2cb49f...`) porque `split_session_for_mongo` descarta `generation` e `resultHash` dos stubs!
- **Segurança Nativa, OTA Windows e BLE (`ASB-2026-08..11`):** HTML injection em `.plumb-title` (mitigado contra execução JS pela CSP, mas permitindo UI spoofing), envio prematuro de `ASBUILDO_SYNC_TOKEN` ao editar `serverUrl`, falta de assinatura assimétrica (Ed25519/Authenticode) no auto-updater Windows `.exe`, e aceitação de `security_flag = 0x04` pós-handshake no motor BLE Tuya.
- **Interoperabilidade DXF R12, Proveniência VPS e Conformidade `LGPL-3.0` (`ASB-2026-18`, `20`, `21`):** Mojibake determinístico em todas as exportações `.dxf` com acentos/`Δ=`; bypass silencioso da verificação de commit do binário `musl` em `build-vps-package.py` quando a worktree está suja; e redistribuição estática de `heic-to.js` (`2,99 MB`, `LGPL-3.0`) em executáveis proprietários fechados (`.exe`/`.apk`) e no precache bloqueante do PWA.

---

## 5. Evolução frente à Auditoria Anterior (`docs/audit/2026-12-04.md`)

A verificação cruzada confirmou que os controles introduzidos após `2026-12-04` permanecem ativos no caminho padrão, porém apresentaram **3 regressões/lacunas de cobertura**:
1. O endurecimento de cabeçalhos Tailscale (`AUDIT-04`) foi testado apenas contra `dev-server.mjs` com `lanMode: false` e sem cookie de sessão, deixando aberto o bypass via `asbuildo_ai_session` no servidor Rust quando `ASBUILDO_ALLOW_LAN=1` (`ASB-2026-02`);
2. A afirmação de *"ausência de ciclos entre módulos"* em `js/domain/` degradou-se com o crescimento para 101 módulos: hoje existem **3 SCCs circulares envolvendo 17 módulos** (`ASB-2026-25`);
3. As novas funcionalidades pós-`2.2.0` (fila assíncrona `MeasurementPhotoJobs`, ativos separados `measurementOriginal`/`measurementImagine`, bridge nativa Tauri/Android e aprovação `frozen` multi-projeto) concentraram a maior parte dos achados `P0`–`P2` desta rodada.

---

## 6. Índice dos 10 Entregáveis Gerados e Próximo Passo Recomendado

Todos os artefatos desta auditoria estão persistidos em `docs/audit/2026-12-07/`:

1. `00_PROJECT_DISCOVERY.md` — Stack exata, levantamento documental, modelo funcional e mapa arquitetural/superfícies de ataque;
2. `01_AUDIT_PLAN.md` — Matriz adaptativa de auditoria (17 dimensões aplicáveis e 3 não aplicáveis justificadas);
3. `02_AUDIT_COVERAGE.md` — Inventário auditado de 100% dos subsistemas, módulos críticos e dependências;
4. `03_AUDIT_FINDINGS.md` — Registro técnico completo dos `28` achados nos `19` campos obrigatórios;
5. `04_VALIDATION_EVIDENCE.md` — Gates executados, métricas `c8`, comparativo somente-leitura no Atlas, PoCs reproduzidos e limitações;
6. `05_ADVERSARIAL_REVIEW.md` — Análise das 5 jornadas críticas + revisão cética independente (`5` hipóteses refutadas e `6` recalibrações);
7. `06_REMEDIATION_PLAN.md` — Plano de correção em 5 ondas (Ondas 0–3 obrigatórias `P0`–`P3`; Onda 4 opcional `P4`);
8. `07_EXECUTIVE_SUMMARY.md` — Este sumário executivo;
9. `findings.json` — Base estruturada legível por máquina dos `28` achados e `5` hipóteses refutadas;
10. `audit_state.json` — Estado persistente completo da auditoria (`Fases I a VIII concluídas`).

**Próximo passo recomendado:** Revisar o plano em `06_REMEDIATION_PLAN.md` e autorizar explicitamente a execução da **Onda 0 (`ASB-2026-01`, `ASB-2026-02`, `ASB-2026-04`)** seguida da **Onda 1 (`ASB-2026-03`, `ASB-2026-05`, `ASB-2026-06`, `ASB-2026-07`)**, com testes de regressão automatizados dedicados para cada defeito corrigido.
