# 07 — Resumo Executivo da Auditoria Técnica e Adversarial (`v2.3.0`)

- **Sistema Auditado:** **Asbuildo** — Plataforma Offline-First de Levantamento Dimensional *As-Built* para Marcenaria de Precisão e Engenharia de Interiores
- **Versão / Commit Auditado:** `v2.3.0` (`versionCode: 20300`) · Commit `142b4fcaabe4d5f7a092e3fdea77e969544209d5` (`master`)
- **Data da Avaliação:** `2026-12-07`
- **Garantias da Execução:** **Zero alterações no código-fonte** durante todas as fases da auditoria · **Zero escritas em bancos de dados** · **Zero segredos ou tokens expostos** · Relatórios anteriores (`docs/audit/2026-12-04.md` e `docs/audit/2026-12-07/`) integralmente preservados.

---

## 1. Diagnóstico Geral e Evolução Frente à Auditoria Anterior (`v2.2.6` → `v2.3.0`)

A inspeção do commit `142b4fc` (`v2.3.0`) confirmou que o projeto mantém uma base de engenharia sólida: `0` vulnerabilidades em dependências (`npm audit`), `100%` dos módulos JS verificados por `@ts-check` (`0` erros TypeScript/ESLint), `94,54%` de cobertura de linhas em `js/domain/**` (`183` suítes unitárias), `0` ciclos de importação em runtime (DAG puro em `js/domain/`), `58/58` testes Rust aprovados sem avisos no `clippy`, validadores MongoDB DDL v7 1:1 entre Rust e Node e proteções robustas contra CSRF, XSS, SSRF e Path Traversal (`REF-R2-01`..`REF-R2-12`).

Contudo, ao auditar adversarialmente **(a)** a nova superfície introduzida na `v2.3.0` (Design System Breeze, 4 modos de tema, tela cheia S23 Ultra, cards mobile e Preview A4 PDF) e **(b)** as fronteiras transacionais multi-runtime (`js/domain` ↔ `crates/asbuildo-core` ↔ `asbuildo-server` ↔ MongoDB Atlas ↔ Tauri/Android Kotlin), identificamos **`24` achados deduplicados por causa raiz** (**`9` confirmados por reprodução empírica direta** em Node/Chromium e **`15` confirmados por evidência estática conclusiva**), além de **`12` hipóteses adversariais formalmente refutadas**.

---

## 2. Distribuição Consolidada: Severidade × Nível de Confiança

| Severidade | Confirmado por Reprodução | Confirmado por Evidência Estática Conclusiva | Hipótese Pendente | **Total Deduplicado** |
| :--- | :---: | :---: | :---: | :---: |
| **P0 — Crítico** | `0` *(recalibrados na Fase VI)* | `0` | `0` | **0** |
| **P1 — Alto** | `6` (`R2-01`, `02`, `04`, `06`, `07`*) | `3` (`R2-03`, `05`, `08`, `09`*) | `0` | **9** |
| **P2 — Médio** | `2` (`R2-10`, `12`) | `8` (`R2-11`, `13`, `14`, `15`, `16`, `17`, `18`, `19`) | `0` | **10** |
| **P3 — Baixo** | `0` | `4` (`R2-20`, `21`, `22`, `23`) | `0` | **4** |
| **P4 — Oportunidade** | `0` | `1` (`R2-24`) | `0` | **1** |
| **Total Geral** | **8** | **16** | **0** | **24** *(+ 12 Refutados)* |

*(Nota: `R2-01`, `R2-04`, `R2-07`, `R2-10` e `R2-12` combinam reprodução experimental direta em Node/Playwright com prova estática completa de suas variantes).*

---

## 3. Síntese dos 9 Riscos Prioritários (`P1 — Alto`)

1. **`ASB-2026-R2-01` — Integridade de `frozen` e `technically_verified: true` pós-mutação (`POC-01`, `POC-02`, `NEW-01`):** `computeFabricationContentSignature` nunca hasheia `planningZones` de projetos focados (`projectId` removido na normalização); 6 famílias de mutadores não chamam `invalidateFrozenDocument`; `reconcileSessionRevision` preserva `docRevisionState: 'frozen'` em projetos reconciliados; e `technically_verified: true` ignora `signatureIntact === false`.
2. **`ASB-2026-R2-02` — Metrologia não-conservadora em `effectiveSafeMm` e salto de `100 mm` no rodapé (`POC-03`, `POC-04`):** Vãos de lavadora (`washer_N_*`) publicam o **máximo** em vez do **mínimo** (`+13 mm` de colisão); leituras reprovadas (`recollect`) vazam `safe_mm` numérico para `CSV`, `CAD TXT` e `CAD JSON`; e a altura recomendada salta `100 mm` dependendo da coleta opcional de diagonais quando há rodapé interferente.
3. **`ASB-2026-R2-03` — Corrupção silenciosa de pias detalhadas Pro (`proo_sink_*`) e coordenadas negativas no servidor Rust:** `asbuildo_core::hydrate_session` omite `_sink_..._[xz]` e `level_*` dos IDs assinados e falha em todos os obstáculos `proo_sink_*`, sobrescrevendo `safeMm` a cada sync.
4. **`ASB-2026-R2-04` — Crash de merge 3-vias com `:`, violação `multipleOf: 0.1` (`1000.26 mm`) e quarentena falsa (`POC-05`, `POC-06`):** Conflitos concorrentes em fotos com `:` lançam `INVALID_MEASUREMENT_PHOTO`; centésimos sobrevivem em `safeMm` (rejeitados pelo MongoDB DDL v7); e outliers aceitos com centésimos são anulados na publicação.
5. **`ASB-2026-R2-05` — Câmera nativa (`Tirar foto`) inoperante no APK Android + resíduo pós-wipe:** `res/xml/file_paths.xml` não mapeia `DIRECTORY_PICTURES` para o `FileProvider` do Tauri, `#photo-input` não declara `image/*`, `AndroidManifest.xml` omite `<queries>` `IMAGE_CAPTURE` (`targetSdk 36`) e `clearPrivateCaches()` não apaga `DIRECTORY_PICTURES`.
6. **`ASB-2026-R2-06` — Perda de leituras em andamento em `2 · Medir` ao alternar tema (`BPOC-01`):** Tocar `#btn-theme-toggle` sob o sol (ou mudança automática do SO) re-renderiza o formulário e apaga `#r1`, `#r2`, `#r3` e notas não confirmadas.
7. **`ASB-2026-R2-07` — Vazamento de fotos de projetos irmãos e excluídos no PDF A4 (`v2.3.0`):** `deleteSurveyProject` não remove `measurementPhotos` de projetos focados excluídos, e `assembleIllustratedReportFromForm` inclui todas as fotos da sessão no PDF do projeto ativo.
8. **`ASB-2026-R2-08` — Risco de OOM-Kill (`mem_limit: 384m`) em `GET /api/sync/sessions/:id?includePhoto=1`:** `MongoStore::get_session_tx` carrega todos os `dataUrl` Base64 inline (`<= 750 KB`) de `measurementOriginal`/`measurementImagine` sem filtro de `kind`, sem projeção e sem `media_download_gate`.
9. **`ASB-2026-R2-09` — Ressurreição pós-wipe via `#toast-host` Undo, modais assíncronos e credenciais BLE:** Toasts `Desfazer` globais e callbacks BLE sem checagem de `sessionEpoch`/`wipeEpoch` permitem sobrescrever outro cômodo ou ressuscitar sessões e `local_key` BLE após limpeza total de privacidade.

---

## 4. Verificação dos Critérios de Encerramento e Declaração Metodológica

Todos os critérios da Seção 14 foram integralmente cumpridos: stack e versões verificadas (`00`), documentação e divergências analisadas (`00`, `R2-23`), componentes e fronteiras mapeados (`00`, `01`), critérios avaliados com denominadores explícitos (`02`), jornadas críticas e revisão adversarial independente executadas (`05`), evidências experimentais registradas sem modificar o código (`04`), lacunas de hardware físico documentadas (`02`, `04`) e plano de remediação priorizado em 3 ondas (`06`), acompanhados de `findings.json` e `audit_state.json`.

> **Declaração Obrigatória de Escopo:** Esta auditoria atesta rigorosamente os achados confirmados e as hipóteses refutadas sobre o commit `142b4fcaabe4d5f7a092e3fdea77e969544209d5` dentro das condições e limitações documentadas; **nenhuma auditoria pode declarar que um software está integralmente seguro ou livre de defeitos**.
