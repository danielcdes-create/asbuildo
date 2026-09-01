# Auditoria completa — Asbuildo

**Data:** 2026-08-31  
**HEAD:** `cf34b42` (`fix: dizer qual portão barra o microfone na leitura por voz`)  
**Tree auditada:** working tree (HEAD + trena BLE / Tailscale Serve / privacidade **não commitados**)  
**Método:** gates oficiais + revisão independente (segurança, domínio/math, persistência/UI/PWA, qualidade de testes). Código-fonte **não** foi alterado nesta passagem.

> **Nota posterior (mesmo dia, não faz parte da ata):** os bugs do tree foram corrigidos e a trena/Tailscale entrou em `acf668c`. D-S5 (sync LAN) foi implementado em `0b2eb3c`. Os achados abaixo descrevem o **momento da auditoria** — não reescrever.

---

## Veredito

O núcleo as-built (3 leituras → consenso, Int/Ext, mm canônico, perfis/módulos, merge multi-aba, PWA, Playwright de campo) está **maduro e bem defendido**. Os gates estruturais (`lint`, `format:check`, `audit`, `review`, `probe`, `pwa:check`) passaram. **O tree atual não é shippable:** `typecheck` vermelho e `npm test` 1096/1097 (1 falha).

A entrega nova (📡 Trena + HTTPS Tailscale) está **funcionalmente wired** no tree, documentada como shipped, e **ainda fora do git**. Isso é o maior risco operacional: ~900 linhas modificadas + protocolo BLE + laboratório Tuya sem commit.

D-S5 (sync LAN de sessões) continua **não implementado**. Tailscale Serve **está** ligado no `npm start` (não confundir com D-S5).

---

## Gates desta sessão

| Gate | Resultado | Nota |
|------|-----------|------|
| `pwa:check` | OK | manifesto `314cdd1e90acea30`, 134 assets (inclui laser) |
| `lint` | OK | max-warnings 0 |
| `typecheck` | **FAIL** | 11 erros em `laserAdapter.js` + `ShellApi.laser` |
| `format:check` | OK | |
| `npm run audit` | OK | FAIL=0 WARN=0 · 399 steps / 366 measures |
| `npm run review` | OK | 59 OK |
| `npm run probe` | OK | 53/53 · 51 domain · 15 UI |
| `npm test` | **FAIL 1** | 1096 pass / 1097 · 240 suites · ~204 s |
| `npm run coverage` | não rodado | suíte já vermelha; CI roda `npm test` antes |
| Git | dirty | 28 modified + laser/tuya untracked; **não é um git repo no cwd do usuário até `cd asbuildo`** |

**Falha de teste (única):**

```
test/dev-server-security.test.js:718
403 !== 200  — “estático deveria ser alcançável via LAN”
```

Causa: `listLanAddresses()` neste PC devolve `100.83.253.15` (Tailscale) **antes** de `192.168.0.7`. `100.x` **não** é RFC 1918 (`isPrivateLanAddress` = false). O teste usa `lanAddresses[0]`. O servidor 403 é o comportamento correto para 100.x; o teste escolheu o IP errado. Com Tailscale Serve como caminho oficial de campo, **a máquina do dono falha o gate local**; o CI Ubuntu (sem adapter Tailscale) provavelmente continua verde.

---

## O que está sólido (não reabrir sem evidência nova)

- Consenso: média, mediana em outlier, `safeMm ≤ asBuiltMm`, spread > tolerância anula as-built (não inventa mm), 0 ≠ N/A.
- Merge: recoleta mais nova vence OK antigo (`pickMeasureEntry` + `updatedAt`); aba vazia não apaga dado real.
- Perímetro: `opposite_walls` só em retângulo de 4; L de 6 paredes não gera falso-positivo.
- Unidades: bug 1000× do ponto pt-BR em m/cm fechado.
- XSS de notas/fotos: `escapeHtml` / `escapeXml` nas plantas; thumbs via `img.src`; SVG/remoto rejeitados na mídia.
- Import: teto 12 MB; allowlist de estáticos bloqueia `.env`.
- AI: cookie HttpOnly + SameSite=Strict; chave xAI só no servidor; pipeline não autoaplica escopo.
- Autosave no guia (Próxima/Anterior/modo/lista/revisão/`backToIntakeDom`) com as duas guardas de 2026-08-05.
- Leak de IA/anotador/pro-pending no `renderIntake()` (ponto único).
- Catálogo: 399 steps únicos, módulos, imagens em disco, snapshot congelado.
- PWA: precache do grafo ESM; `pwa:check` no CI **antes** de `npm test` (o footgun local `pwa:build && npm test` continua documentado).

---

## Working tree vs HEAD

HEAD `cf34b42` é voz + Permissions-Policy. **Não commitado:**

- Trena: `js/domain/tuyaBle.js`, `laserReading.js`, `js/app/adapters/laserAdapter.js`, wiring em `guideHandlers.js` / `createAppContext.js` / `privacy.js`, 3 arquivos de teste, botão em `index.html`.
- Servidor: Tailscale Serve default-on, `/api/tuya-ble/credentials`, ~270 linhas em `dev-server.mjs`.
- Docs (README, DOCUMENTACAO, GUIA-DE-CAMPO, DIVIDAS) já descrevem a trena como **entregue**.
- Laboratório: `tools/tuya-recon/` (capturas, MAC, e-mail no README).

`sw-precache.js` já lista os três módulos da trena. Sem commit, um clone limpo **não** tem 📡 Trena, mas o manual diz que tem.

---

## Achados

Severidade: **bug** = correção ou perda de dado / gate vermelho; **suggestion** = risco real com condição; **nit** = higiene.

### Bugs

### 1. `npm run typecheck` vermelho (bloqueia o gate documentado)

- **File:** `js/app/adapters/laserAdapter.js:45` · `js/app/shell/guideHandlers.js:69` · `js/app/shell/domShell.js:74`
- `Navigator.bluetooth` não está no lib DOM do tsc; frames Tuya tipados como `object`; `ShellApi` não declara `laser` (o adapter está em `ctx.laser`).
- Workaround atual: `const laser = api.laser || api.ctx?.laser`.
- **Sugestão:** declarar `laser` em `ShellApi` (ou usar só `api.ctx.laser`); tipar o frame BLE; `// @ts-expect-error` pontual no bluetooth ou lib Web Bluetooth.

### 2. Teste LAN + Tailscale 100.x (gate local vermelho)

- **File:** `scripts/dev-server.mjs:318` (`listLanAddresses`) · `test/dev-server-security.test.js:715-732`
- Primeiro IPv4 não-loopback = CGNAT Tailscale. Banner de `ASBUILDO_ALLOW_LAN=1` também pode imprimir `http://100.x:5173`, URL que o próprio servidor recusa.
- **Sugestão:** filtrar `listLanAddresses` com `isPrivateLanAddress`. No teste, escolher o primeiro IP **privado**, não o primeiro da NIC.

### 3. Trio preenchido some ao ir para a Home (caminho de campo)

- **File:** `js/app/shell/domShell.js:443`
- `autoSaveCurrentMeasureIfNeeded()` corre em Próxima/Anterior/modo/lista/revisão/`backToIntakeDom` (`guideHandlers.js:1233-1358`). `openHomeView()` só faz `persistIntakeDraftNow()`. Hierarquia atual: **trocar de cômodo passa pela Home**. DOCUMENTACAO §2 diz autosave antes de “voltar ao início”; o botão Home não chama a função. Ao voltar, `renderGuideStage` repovoa r1–r3 da entry vazia.
- Mesmo buraco em Ajustes e ao abrir outro cômodo da biblioteca (persiste o corpo, não lê o form).
- **Sugestão:** o mesmo contrato de `onNextDom` em `openHomeView` / `openSettingsPanel` / `openLibrarySession` / criar cômodo.

### 4. Trena grava r1/r2/r3 invisíveis no menu Lista/Pro

- **File:** `js/app/shell/guideHandlers.js:884-917`
- `isMeasureFormActive()` só olha `#measure-form.hidden`. No menu, `renderGuidePanel` esconde `#guide-step-view` (`:317`); o form filho pode continuar visível no DOM. MEASURE preenche campos fora da tela; abrir a linha chama `renderGuideStage` e **zera** os inputs. Já existe `isFreeListMenuShowing()` para a barra de polegar — a trena não reusa.
- **Sugestão:** form ativo = etapa de medida na tela (`!isFreeListMenuShowing()` e `#guide-step-view` visível).

### 5. Save explícito com 2 de 3 destrói ponto OK

- **File:** `js/domain/sessionMeasures.js:304-345`
- Autosave recusa 2 de 3 (comentário em `guideHandlers.js:1241-1248`). `recordTripleMeasure` no parse inválido **substitui** a entry por `reading*=null`, `asBuiltMm=null`, `status='recollect'`. “Calcular as-built” / `onSaveMeasure` ainda chama essa API.
- **Sugestão:** se `parsed.ok === false` e já existe as-built/leituras, rejeitar o write e manter a entry. Teste de domínio: OK triple, depois `recordTripleMeasure(..., '', 10, 10)` deve preservar o as-built.

### 6. Altura do vão da janela marcada `[NPA]` (vão ≠ peitoril)

- **File:** `js/domain/elementCatalog.js:222-236` · consumido em `dimensions.js` (`formatLabeledMeasure`)
- `how` / tooltip: **peitoril → verga**. `measureFromNPA: true` → export/UI imprimem `Altura vão Janela N … [NPA]`. O peitoril (`:208-219`) **é** NPA→topo e está certo. Porta altura NPA→verga está certa. Marceneiro que leia a tag como NPA→verga coloca aéreo/persiana um peitoril acima.
- Snapshot `test/fixtures/guide-catalog.snapshot.json` congela o erro. Nenhum teste cruza `how()` com `fromNPA`.
- **Sugestão:** `measureFromNPA: false` em `window.opening_height`; atualizar o snapshot de propósito.

---

### Suggestions

### 7. `GET /api/tuya-ble/credentials` sem cookie, “loopback” = tailnet inteira

- **File:** `scripts/dev-server.mjs:646-666` · `1084` · `laserAdapter.js:256`
- Sem cookie de sessão (ao contrário de `/api/ai/*`). Gate = `isLoopbackAddress(socket.remoteAddress)`. Tailscale Serve (default-on) termina TLS e proxya de `127.0.0.1` → **qualquer cliente da tailnet** (`curl https://gbp360.tail1093e7.ts.net/api/tuya-ble/credentials`) recebe `localKey`. LAN HTTP está corretamente em 403 (teste `:754`). O celular **precisa** da chave para o BLE; o invariante “só o PC” e o caminho de campo se contradizem.
- Ameaça: conta Tailscale com mais de um dispositivo/usuário, ou Funnel (docs já proíbem Funnel).
- **Sugestão:** exigir cookie **e** `Host` de loopback (`localhost`/`127.0.0.1`) neste GET, e um bootstrap explícito no telefone (QR / copiar uma vez). Teste: `Host: *.ts.net` + socket loopback → 403 nesta rota.

### 8. DP 9 repetido pode encher r1=r2=r3 com o mesmo mm

- **File:** `js/app/adapters/laserAdapter.js` (`subscribeMeasures`) · `test/laser-adapter.test.js` espera `[2383,2383,2383]` no eco
- Sem debounce / comparação com `lastMm` (campo gravado e nunca lido). Consenso com spread 0 aceita. Risco se o aparelho reempilha `dis_current` no handshake.
- **Sugestão:** só aplicar DP 9 **diferente** do último (borda 0→N ou N→M).

### 9. Preview de spread ignora tolerância da trena de 5 m

- **File:** `js/ui/guideView.js` / `measureField.js` (`previewLiveTriple`) vs save em `sessionMeasures.js:294`
- Save usa `resolveSpreadToleranceMm` (tape → ≥15 mm, testado). Preview usa a base 5 mm. Trena 8–15 mm aparece “recolete” e **salva OK**. Preview ainda escreve “Valor registrado” na média de um recolllect.
- **Sugestão:** passar a tolerância do instrumento no preview; nunca chamar de “registrado” um valor provisório.

### 10. CSV não neutraliza fórmulas Excel

- **File:** `js/domain/export.js` (escape só `"`, `,`, CR/LF)
- Notas / títulos / ids começando com `= + - @` viram fórmula. Colunas mm são numéricas (seguras).
- **Sugestão:** prefix-quote nesses caracteres + teste `notes: '=1+1'`.

### 11. F4 coifa / guarda-corpo sem Int/Ext e sem caixa L×P×A

- **File:** `js/domain/intExt.js:110-117` · `elementCatalog.js` (hood/railing) · `dimensions.js` (`ELEMENT_GROUPS`)
- Washer/stair/shower/appliance_column têm face. Hood/railing não. Medidas mm não se perdem; Lint/Lext e o box de elementos do relatório humano sim.

### 12. Docs de quantidade defasados

- **File:** `docs/DOCUMENTACAO.md:218-222`
- Tabela: portas/janelas máx. 3. Catálogo vivo: porta/janela/cortina **6**, pilar/prumo/piso **4**.

### 13. Consentimento de foto IA só na UI

- **File:** `privacyAiController.js` vs `scripts/dev-server.mjs` `/api/ai/*`
- SPA exige `asbuildo_ai_photo_consent_v1`. O proxy só olha cookie (emitido em `GET /` ou `/api/session`). Em LAN/tailnet, outro cliente com o cookie gasta xAI. Ameaça alinhada ao modelo “rede própria”; o manual afirma que sem consentimento não há chamada.

### 14. Coverage QA-01 é só `js/domain/**`

- **File:** `scripts/coverage-gate.mjs:204`
- `laserAdapter.js`, controllers e shell **não** derrubam o floor. Documentado (D-E4), mas o caminho BLE novo fica invisível. `evaluateCoverageReport` ainda devolve `ok: true` se os % passam e os testes sob c8 falharam (`testsExitCode` gravado, não enforced). CI mitiga porque roda `npm test` antes.

### 15. `typecheck` não é checkJs de verdade

- **File:** `jsconfig.json:3` · `jsconfig.check.json:4`
- Ambos `checkJs: false`. Só arquivos com `// @ts-check` no grafo de include. CI/README falam “checkJs”. `lint-gate.test.js` usa outro `tsc --checkJs` num fixture.

### 16. Mega-audit / probe / review não conhecem a trena

- Nenhum needle `createLaserAdapter` / `tuya-ble` / bluetooth. Continuam verdes se o adapter for desligado, desde que strings antigas restem. `pack-audit-bundle` (perfis security/architecture) omite os 3 módulos novos.

### 17. Laboratório Tuya: bomba de `git add tools/`

- Secrets (`tinytuya.json`, `.env`, `FOUND_KEYS.txt`, `vendor/`) **estão gitignored** (verificado). **Não** ignorados: `ty_medidas_decifradas.txt` (MAC `dc:23:52:71:90:ff`), `ty_trena_laser.txt`, `ty_att_frames.csv`, README com e-mail e hostname Tailscale.
- **Sugestão:** gitignore das capturas; redigir PII do README; não commitar dumps.

### 18. PWA HTML network-first / JS cache-first enquanto o SW espera “Atualizar”

- **File:** `sw.js` · `js/app/shell/pwa.js`
- Entre deploy e o gesto: `index.html` novo + ESM velho. O botão 📡 nasce `hidden` e o JS antigo não chama `refreshLaserReadingAvailability` — some em vez de ficar morto. Qualquer chrome HTML acoplado a JS novo sofre o mesmo.

### 19. Notas-only no autosave desfaz “Aceitar assim mesmo”

- **File:** `guideHandlers.js:1256` · `sessionMeasures.js` (`spreadAccepted: false` no re-save)
- A guarda só short-circuita se **todo** o form espelha a entry. Editar só notas e navegar recalcula consenso e devolve o ponto a recoleta.

---

### Nits

- DP 8 (`unit_switch`) é lido e **não** convertido; capturas dizem que DP 9 já vem em mm. Se o usuário mudar ft/inch no aparelho, risco residual.
- `connect()` reusa `conn` sem checar `gatt.connected`.
- Chrome de campo (voz, trena, badge Pro) hardcoded PT-BR com locale en-US.
- Relatório humano imprime `[wall_1_length]`; JSON omite steps pendentes (CSV emite `pending`).
- Planta de 6 paredes é L de melhor ajuste (`fitErrorMm` sem teto).
- Merge multi-aba não tem chave `proSequence` (spread `...other`) — duas abas Pro podem perder uma sequência.
- `auditAndRepairSession` não trata `status === 'later'`; loops de piso/prumo hardcoded `n <= 3` (catálogo máx. 4).
- CI Node 20.19 = smoke; suíte + Playwright só no 22. `engines` pede `>=20.19`.

---

## Dívidas conscientes

| Item | Estado nesta auditoria |
|------|------------------------|
| D-S5 sync de sessões | **Não implementado** (sem `/api/sync`, sem `sync-store.mjs`). Não priorizar sem pedido. |
| `ASBUILDO_ALLOW_LAN` | Existe; **não** é D-S5. |
| Tailscale Serve | **Wired** em `startAsbuildoServer`; docs alinhados ao código, desalinhados ao “loopback-only” de chaves da trena. |
| Cotas só por IA / IFC / FF-FL | Fora de escopo (confirmado). |

---

## Ordem de correção recomendada (sem implementar nesta passagem)

1. **Commit-higiene da trena** depois de 2–5: o tree sujo é o risco nº 1. Não `git add tools/` cru.
2. Typecheck (achado 1) + teste LAN (achado 2) — gate verde de novo.
3. Autosave na Home (achado 3) — perda de trio no fluxo Obra › Cômodo.
4. Trena + menu Lista/Pro (achado 4) + debounce DP 9 (achado 8).
5. `recordTripleMeasure` não destruir OK (achado 5).
6. Tag `[NPA]` da janela (achado 6) + tabela de quantidades (achado 12).
7. Portão das chaves Tuya (achado 7) se a tailnet não for só PC+S23.
8. Preview tape (achado 9), CSV (achado 10), needles de trena nos audits (achado 16).

---

## O que esta auditoria não fez

- Não rodou `npm run coverage` (suíte já falhou).
- Não percorreu a jornada no browser / WebAPK / trena física nesta sessão (os testes Playwright de a11y/fluxo passaram; campo 2026-08-31 da trena é relato do tree, não reexecutado aqui).
- Não reviu `tools/tuya-recon/vendor/` (lib de terceiros gitignored).
- Não comparou byte-a-byte com `asbuuildobkp/`.

Anexos de trabalho da revisão paralela (rascunhos): `_audit-scratch-security.md`, `_audit-scratch-domain.md`, `_audit-scratch-product.md`, `_audit-scratch-quality.md` — detalhe arquivo:linha; este documento é a síntese.
