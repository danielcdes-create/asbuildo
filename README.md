# Asbuildo

Guia web de **as-built** para **leigos**, focado em **marcenaria de precisão** e **design de interiores** (cozinha, banheiro, sala, rebaixo/gesso, cortinas/persianas, mesas, tapetes).

**Ferramentas de campo:** [Mileseey D9 Pro](https://www.mileseey.com/) + trena de 5 m.

---

## Documentação

**Obra › Cômodo › Projeto:** navegação progressiva em três níveis (`#/projects` → `#/projects/work/:workId` → `#/projects/work/:workId/room/:roomId`), permitindo criar obras vazias, gerenciar cômodos (editar nome/tipologia/abrangência, mover entre obras, exportar, arquivar/restaurar e excluir) e administrar projetos de coleta com escopo, medições, duplicação explícita, transferência com proveniência, conclusão/reabertura, arquivamento, exclusão com tombstone e exportação individual. [Fluxo e contrato de dados](docs/HIERARQUIA-PROJETOS.md).

Na revisão, informe as cotas nominais na coluna **Projeto** para comparar com o as-built em **Δ**. Em **Exportação avançada**, baixe o ZIP do levantamento ou escolha um formato individual. [Revisão e exportação na v2.1.12](docs/DOCUMENTACAO.md#48-revisão-das-medidas-e-exportação-na-v2112-28112026) · [Remediação integral da Auditoria Técnica (`AUD-01`..`AUD-26`) na v2.1.13](docs/DOCUMENTACAO.md#49-remediação-integral-da-auditoria-técnica-aud-01aud-26-na-v2113-29112026) · [Hierarquia progressiva, gerenciamento completo e UX/UI na v2.1.14](docs/DOCUMENTACAO.md#50-refatoração-da-hierarquia-gerenciamento-de-entidades-e-uxui-na-v2114-29112026) · [Exclusão definitiva do Levantamento completo e tombstones de sincronização na v2.1.15](docs/DOCUMENTACAO.md#51-exclusão-definitiva-do-levantamento-completo-e-tombstones-de-sincronização-na-v2115-29112026) · [Auditoria profunda de higiene, código morto e endurecimento estático na v2.1.16](docs/DOCUMENTACAO.md#52-auditoria-profunda-de-higiene-código-morto-e-endurecimento-estático-na-v2116-01122026) · [Opcionalidade geométrica, plausibilidade de diagonais e paridade metrológica na v2.1.17](docs/DOCUMENTACAO.md#53-opcionalidade-geométrica-plausibilidade-de-diagonais-e-paridade-metrológica-na-v2117-03122026) · [Padronização de seções recolhíveis na aba 3 · Revisar e hotfix documental na v2.1.18](docs/DOCUMENTACAO.md#54-padronização-de-seções-recolhíveis-na-aba-3--revisar-e-hotfix-documental-na-v2118-04122026) · [Sincronização integral pós-aprovação e consistência transversal do pacote exportado na v2.1.19](docs/DOCUMENTACAO.md#55-sincronização-integral-pós-aprovação-e-consistência-transversal-do-pacote-exportado-na-v2119-04122026) · [Auditoria adversarial autônoma full-stack, endurecimento de segurança/sync/IA e release v2.2.0](docs/DOCUMENTACAO.md#56-auditoria-adversarial-autônoma-full-stack-endurecimento-de-segurançasyncia-e-release-v220-04122026) · [Correções de PDF/instalação/revisão `v2`, binding de `station_mm` e 100% `@ts-check` na v2.2.1](docs/DOCUMENTACAO.md#57-correções-de-pdfinstalaçãorevisão-v2-binding-de-station_mm-e-100-ts-check-na-v221-05122026) · [Persistência em `2 · Medir`, integridade de exportações, coerência de aprovação, síntese IA em pt-BR e PDF na v2.2.2](docs/DOCUMENTACAO.md#58-persistência-em-2--medir-integridade-de-exportações-coerência-de-aprovação-síntese-ia-em-pt-br-e-pdf-na-v222-05122026) · [Auditoria de tolerâncias e correção de `Manter referência` na Revisão na v2.2.3](docs/DOCUMENTACAO.md#59-auditoria-transversal-de-tolerâncias-e-correção-de-manter-referência-na-revisão-na-v223-05122026) · [Seletor de tema Escuro/Claro/Sistema e abertura sem flash na v2.2.4](docs/DOCUMENTACAO.md#60-seletor-de-tema-escuroclarosistema-e-abertura-sem-flash-na-v224-05122026) · [Auditoria definitiva ponta a ponta, paridade das 6 tipologias, reconciliação 3-vias de Undo e ergonomia 320px–1440px na v2.2.5](docs/DOCUMENTACAO.md#61-auditoria-definitiva-ponta-a-ponta-paridade-das-6-tipologias-reconciliação-3-vias-de-undo-e-ergonomia-320px1440px-na-v225-06122026) · [Equivalência JSON sem chaves `undefined` pós-troca de instrumento e alvo SVG `<path>` na v2.2.6](docs/DOCUMENTACAO.md#62-equivalência-json-sem-chaves-undefined-pós-troca-de-instrumento-e-alvo-svg-path-na-v226-06122026) · [Auditoria técnica exaustiva e remediação integral (`ASB-2026-01`..`ASB-2026-28`) na v2.2.7](docs/DOCUMENTACAO.md#63-auditoria-técnica-exaustiva-e-remediação-integral-asb-2026-01asb-2026-28-na-v227-07122026) · [Evolução integral UI/UX — Design System Asbuildo — Breeze, temas Escuro/Claro/Modo Sol AAA/Sistema, tela cheia S23 Ultra, cards mobile e Preview A4 PDF na v2.3.0](docs/DOCUMENTACAO.md#64-evolução-integral-uiux--design-system-asbuildo--breeze-temas-escuroclaromodo-sol-aaasistema-tela-cheia-s23-ultra-cards-mobile-e-preview-a4-pdf-na-v230-07122026) · [Auditoria técnica exaustiva da v2.3.0 e remediação integral (`ASB-2026-R2-01`..`ASB-2026-R2-24`) na v2.3.1](docs/DOCUMENTACAO.md#65-auditoria-técnica-exaustiva-da-v230-e-remediação-integral-asb-2026-r2-01asb-2026-r2-24-na-v231-08122026) · [Auditoria técnica, funcional e de produto da v2.3.1 e remediação integral (`AF-01`..`AF-26`) na v2.3.2](docs/DOCUMENTACAO.md#66-auditoria-técnica-funcional-e-de-produto-da-v231-e-remediação-integral-af-01af-26-na-v232-08122026).

A biblioteca de ambientes mantém cada levantamento salvo; as fotos são otimizadas no aparelho para reduzir armazenamento e transferência.

| Documento | Conteúdo |
| --------- | -------- |
| **[docs/GUIA-DE-CAMPO.md](docs/GUIA-DE-CAMPO.md)** · [PDF](docs/GUIA-DE-CAMPO.pdf) | **Guia de obra** (ritual de campo, hierarquia, modo, convenção, checklist) |
| **[docs/DOCUMENTACAO.md](docs/DOCUMENTACAO.md)** | Manual completo: fluxo, convenção, Int/Ext, módulos, persistência, arquitetura, export, testes |
| **[docs/architecture.md](docs/architecture.md)** · **[docs/runbook.md](docs/runbook.md)** | Diagramas Mermaid de arquitetura/fluxos/máquinas de estado, ADRs (`docs/adr/`) e runbook SRE/produção |
| **[docs/CONTRATOS-OPERACIONAIS.md](docs/CONTRATOS-OPERACIONAIS.md)** | Matriz normativa vigente: schema 10, sync ACID, concorrência multi-aba, referência conservadora, privacidade, PWA e geometria |
| **[docs/HIERARQUIA-PROJETOS.md](docs/HIERARQUIA-PROJETOS.md)** | Navegação progressiva `Obra › Cômodo › Projeto`, ciclo de vida, duplicação, transferência e tombstones |
| **[Evolução geométrica, metrológica e documental (v2.1.9)](docs/NOTA-TECNICA-EVOLUCAO-GEOMETRICA-2026-11-27.md)** | Diagnóstico inicial, causas-raiz, fonte canônica única, portão de fabricação, validação do caso real *Painel TV Suíte* e matriz de rastreabilidade |
| **[docs/NT-ASB-VALIDACAO-001.md](docs/NT-ASB-VALIDACAO-001.md)** | Motor metrológico e de validação (`D01`–`D10` e suíte `T01`–`T20`) |
| **[docs/MODELO-DADOS-MONGODB.md](docs/MODELO-DADOS-MONGODB.md)** | Database `asbuildo` no Atlas (DDL 7, nove coleções, transações ACID e `mediaChunks`) |
| **[docs/D-S5-SYNC-LAN.md](docs/D-S5-SYNC-LAN.md)** | Sincronização multi-dispositivo (`asbuildo-server` Rust, Tailscale Serve e fallback em disco) |
| **[nota_tecnica_deploy_vps.md](nota_tecnica_deploy_vps.md)** | Arquitetura de produção e runbook de deploy na VPS Linux (`alpine:3.21` + `musl` + OTA SHA-256) |
| **[docs/VALIDACAO-CAMPO-A11Y.md](docs/VALIDACAO-CAMPO-A11Y.md)** | Checklist humano de leitor de tela / aparelho real |
| **[docs/README.md](docs/README.md)** | Índice completo da documentação viva e das notas técnicas preservadas |
| **[tools/tuya-recon/README.md](tools/tuya-recon/README.md)** | Trena D9 Pro por BLE: protocolo, chaves, capturas. **No PWA e nos apps Tauri v2:** botão 📡 Trena |

Corpo, projeção, rodapé interferente e largura externa (`obstacle_extent`: coifa, geladeira, quadro, rodapé, cuba/sifão e espessura de arremate de porta, janela e guarda-corpo) publicam o máximo observado em `conservative_reference` e em `safe_mm` / `safe` (preservando `legacy_min_mm` no JSON). O vão útil (`clearance`, como o vão do fogão e larguras/alturas livres) continua no mínimo observado, e desvios geométricos (`plumb`) usam a maior magnitude com sentido explícito (`+Z` / `−Z`). A cadeia Medir partida não assume junta na origem. Todos os contratos operacionais consolidados estão em [docs/CONTRATOS-OPERACIONAIS.md](docs/CONTRATOS-OPERACIONAIS.md) e são validados pelas suítes automatizadas de regressão.

---

O [dossiê da auditoria v2.3.4](docs/audit/v2.3.4-definitiva/README.md) registra a linha de base e consolida as auditorias anteriores. A [matriz de remediação](docs/audit/v2.3.4-definitiva/REMEDIACAO.md) acompanha as mudanças entregues na v2.3.5 e na v2.3.6.

## Início rápido

Requisitos: **Rust 1.85+ (`cargo`)** para o servidor nativo `asbuildo-server` e **Node.js 20.19+** para suíte de testes / auditoria frontend.

```bash
cd asbuildo
npm install
npm start
```

Abra **http://localhost:5173**

`npm start` compila e sobe o **`asbuildo-server` em Rust** (`axum` + `tokio` + `mongodb` + `rustls` — estáticos PWA, Sync D-S5 em disco/MongoDB Atlas, fila de fotos e proxy `/api/ai/*` para xAI; fallback legado de desenvolvimento em `npm run start:node`).
Por segurança, ele aceita conexões somente da própria máquina
(`localhost`/`127.0.0.1`) ou nós verificados da tailnet, e protege o proxy com uma sessão local `HttpOnly`,
limite de corpo/imagem, timeout, concorrência, rate limit e headers
CSP/`nosniff`/anti-frame/Permissions-Policy.

**Credenciais xAI (Asbuildo independente):** use `asbuildo/.env` (gitignored).

```bash
# Windows: copy .env.example .env
# Linux/macOS: cp .env.example .env
# Edite XAI_API_KEY.
npm start
```

A chave fica **só no servidor local do Asbuildo** (não no browser). Em runtime,
o projeto lê apenas o próprio `.env`; não procura credenciais em outros projetos.
O endpoint padrão é `https://api.x.ai/v1`. Uma base diferente exige HTTPS e
`ASBUILDO_ALLOW_CUSTOM_XAI_BASE=1`.

> Não abra via `file://` — módulos ES podem ser bloqueados. Use `npm start`,
> `start-asbuildo.bat` ou o atalho **Asbuildo** na área de trabalho (janela
> **visível** com os logs; não feche enquanto o celular sincroniza).

### Aplicativos Nativos Desktop e Mobile (Tauri v2 · Zero Chrome · `v2.3.6`)

Além do servidor PWA/Web, o Asbuildo possui aplicativos nativos independentes construídos em **Tauri v2 + Rust (`asbuildo-core`)**, eliminando completamente abas, barra de endereço e dependência de Web Bluetooth do Google Chrome:

- **Windows Nativo (`.exe` · `x86_64`)**: `artifacts/asbuildo-windows-x64.exe` — janela própria em **Full Screen** (alternância via **`F11`** ou botão em `⚙ Ajustes`), persistência atômica local em Rust (`NativeLocalStore`), BLE GATT nativo via **WinRT (`windows 0.58`)** para a trena Mileseey D9 Pro (`0x1910` / `0x2B10` / `0x2B11`), diálogo nativo `rfd` para exportação e janela dedicada de impressão do relatório ilustrado.
- **Android Nativo (`.apk` assinado · `arm64-v8a`, `compileSdk/targetSdk 36`)**: `artifacts/asbuildo-arm64.apk` — **Full Screen imersivo real** (`WindowInsetsControllerCompat` ocultando barra de status/relógio/bateria e barra inferior com gesto transitório), injeção em tempo real dos insets físicos do recorte de câmera (ex.: Samsung Galaxy S23 Ultra / One UI 9) em `--native-safe-*`, redimensionamento automático sobre o teclado (`IME`), scanner/GATT BLE nativo (`BluetoothLeScanner` + fila serializada `BluetoothGatt`), `PrintManager` PDF A4, `MediaStore.Downloads` e instalador OTA interno via `FileProvider`.
- **Distribuição OTA Verificada por SHA-256 na VPS (`asbuildo-server`)**: rotas `/api/apk/info`, `/api/v1/apk/info`, `/apk`, `/api/exe/info` e `/exe` validam tamanho exato e hash SHA-256 em disco antes de servir os binários; `/api/sync/tuya-ble-credentials` entrega as credenciais da trena somente a pares autenticados na malha Tailscale ou via `X-Asbuildo-Sync-Token`.

```powershell
# Compilar Windows .exe nativo + manifesto SHA-256
powershell -ExecutionPolicy Bypass -File scripts/build-windows.ps1

# Compilar e assinar Android .apk (arm64-v8a) + verificação aapt/apksigner + manifesto SHA-256
powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1
```

### Usar no celular via navegador / PWA (alternativa sem APK)

**Ritual de obra (PC, tablet e celular):** uma vez na oficina — atalho **Asbuildo** no PC, WebAPK na URL Tailscale, token de sync colado uma vez. Toda visita: kit + atalho + ícone. Detalhe: [docs/GUIA-DE-CAMPO.md §2](docs/GUIA-DE-CAMPO.md).

Por padrão o servidor só aceita a própria máquina. Duas formas de abrir no celular —
**qual escolher depende de querer instalar em tela cheia ou só abrir no navegador:**

- **HTTPS via Tailscale Serve (recomendado para campo / Web Bluetooth / PWA):**
  `npm start` tenta `tailscale serve --bg 5173` e imprime
  `https://<seu-pc>.ts.net` (ex.: `https://estacao-pc.tailnet.ts.net`).
  Abra **essa** URL no Chrome do celular com o app Tailscale ligado (PC e
  telefone na mesma tailnet; Serve precisa estar habilitado na conta).
  Certificado válido, sem instalar CA. Web Bluetooth e "Instalar app"
  (WebAPK tela cheia) funcionam — confirmado no S23 em 2026-08-31.
  Origem nova = reinstalar o WebAPK. **Não use `tailscale funnel`** (público).
  Desligar: `ASBUILDO_TAILSCALE_SERVE=0 npm start`.
- **`localhost` via adb (USB ou sem fio) — fallback sem Tailscale:**
  instalação completa (WebAPK, ícone próprio, `display: fullscreen`) exige **contexto
  seguro** (HTTPS ou `localhost`) — o Chrome recusa isso num IP de LAN puro em HTTP
  (`http://192.168.x.x:5173` abre a página normalmente, mas "Adicionar à tela inicial"
  vira só um atalho de navegador, sem tela cheia). Pra contornar sem HTTPS:
  - **USB:** ative Depuração USB no Android, conecte o cabo, rode
    `adb reverse tcp:5173 tcp:5173` no PC.
  - **Sem fio (Android 11+, sem cabo):** Config → Opções do desenvolvedor →
    **Depuração sem fio** → "Parear dispositivo com código de pareamento" → no PC,
    `adb pair <ip>:<porta-pareamento> <código>` e depois
    `adb connect <ip>:<porta-principal>` (a porta de cima da tela, não a de
    pareamento). Depois, mesmo `adb reverse tcp:5173 tcp:5173` de cima.
  - Nos dois casos, abra `http://localhost:5173` no Chrome do celular e instale
    (⋮ → "Instalar app"). **O app instalado só abre enquanto o túnel adb estiver
    ativo.**
  - Gotchas do modo sem fio: a porta/código mudam a cada sessão e a conexão cai
    sozinha quando a tela do celular apaga (terminal Android/OneUI); reconecte com
    `adb connect <ip>:<porta>` — geralmente não precisa parear de novo, o pareamento
    já fica salvo no celular mesmo que `adb pair` retorne
    `protocol fault (couldn't read status message)` (erro comum e inofensivo nesse
    fluxo, ignorável se `adb connect` funcionar depois). Se o app tiver Tailscale ou
    outra VPN, a tela de Depuração sem fio pode passar a mostrar o IP da VPN
    (faixa `100.64.0.0/10`) em vez do IP da Wi-Fi — pause a VPN no celular se isso
    acontecer.
- **Wi-Fi por IP de LAN (mesma rede local, sem adb) — mais simples, mas só página de
  navegador, não instala em tela cheia:** defina `ASBUILDO_ALLOW_LAN=1` no `.env` (ou
  `ASBUILDO_ALLOW_LAN=1 npm start`) e o terminal mostra a URL da rede local
  (`http://192.168.x.x:5173`) pra abrir no celular. Ative só na sua própria rede
  confiável — com o modo ligado, `/api/ai/*` e `/api/session` também ficam acessíveis
  pela rede local (decisão do usuário: uso pessoal, rede própria, sem outros
  usuários); a chave xAI em si nunca sai do servidor e nunca chega ao browser, só
  quem pode _chamar_ o proxy muda.
- **Sync (Atlas, D-S5):** cada aparelho trabalha offline: índice e corpo da sessão ficam no
  `localStorage`; originais/assets das fotos de medição ficam no IndexedDB.
  Na VPS / Tailscale Serve (`https://seu-servidor.tailnet.ts.net/`), a identidade
  verificada da tailnet (`Tailscale-User-Login`) e o cookie `HttpOnly; SameSite=Strict` autenticam
  o Sync **automaticamente**, sem precisar colar token manualmente no celular (o campo de token
  permanece como fallback para LAN tradicional). O WebAPK **sincroniza sozinho** com o Atlas
  (sobe ao gravar, baixa o que falta na Home). Botões Enviar/Puxar ficam só para forçar.
  Medidas sobem sem JPEG; **Anotar/Excluir/Croqui Imagine** sobe ou apaga a mídia na hora.
  Runbook completo de publicação na VPS e travas de integridade PWA (`format` ➔ `pwa:build` ➔ `vps:pack` + `tar -mxzf`):
  **[nota_tecnica_deploy_vps.md](nota_tecnica_deploy_vps.md)**.
  Ritual: [docs/GUIA-DE-CAMPO.md §2](docs/GUIA-DE-CAMPO.md).
  Modelo: [docs/MODELO-DADOS-MONGODB.md](docs/MODELO-DADOS-MONGODB.md).

**Achado de campo (Android 16 / Chrome 150, 2026-08-09):** um WebAPK instalado pode
ser bloqueado com `"Origem não permitida"` ao abrir — a verificação de atualização em
segundo plano do WebAPK navega com `Sec-Fetch-Site: cross-site` e
`Sec-Fetch-Dest: empty` (não `document`). Já corrigido em `isSameOriginRequest`
(`scripts/dev-server.mjs`) e coberto por teste em `test/dev-server-security.test.js`;
se voltar a acontecer depois de alguma mudança nessa função, é o mesmo padrão.

### Testes, validação rápida local e CI/CD

Requisito: **Node.js 20.19+** (CI valida Node 20.19 e Node 22 em DAG paralelo).

#### Fluxo local rápido (recomendado no dia a dia — sem repetir builds pesados do CI)

No desenvolvimento local, evite recompilar com LTO (`--release`), reempacotar containers ou rodar todas as 63 suítes de navegador a cada edição — o CI já executa esses estágios em paralelo com cache persistente:

```bash
npm run dev          # sobe o asbuildo-server em modo incremental rápido (sem LTO de release)
npm run check:fast   # roda em paralelo: pwa:check + eslint (--cache) + prettier (--cache) + tsc (@ts-check) + python unittest
npm run test:unit    # roda apenas as suítes puras Node/domínio em alta concorrência (sem abrir Chromium)
```

Para validar apenas um shard ou teste específico de navegador localmente:

```bash
npm run browser:install                                            # uma vez: instala Chromium para Playwright
node --test --test-concurrency=2 test/pro-guide-flow.test.js       # suíte E2E pontual da tela alterada
node scripts/run-tests.mjs --mode=e2e --shard=1/8                  # 1/8 balanceado (LPT) da suíte Playwright
```

#### Suíte integral e gates completos (idênticos ao CI)

```bash
cargo fmt --all -- --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked   # testes unitários + contratos HTTP/Mongo/PWA do servidor Rust
npm test                 # suíte completa (domínio + integração + E2E Playwright)
npm run test:recovery    # regressões adversariais consolidadas, incluindo invariantes e falhas concorrentes
npm run audit            # mega-auditoria de consistência
npm run review
npm run probe
npm run coverage         # c8 obrigatório: lines≥85% branches≥65% functions≥80% em js/domain
npm run lint             # eslint com cache incremental em js/, scripts/ e test/ (max-warnings 0)
npm run typecheck        # tsc incremental estrito no código JavaScript do app e no service worker
npm run pwa:check
```

E2E real (sem fallback): `security-privacy-e2e`, `recovery-e2e`, `a11y-lightbox-e2e`, `a11y-guide-progress`, `i18n-screens` e correlatos exigem Playwright no CI. Falhas de contrato ficam visíveis, sem `skip`, `todo` ou inversão de expectativas.

O launcher Windows (`start-asbuildo.bat` `v2.3.0`) abre automaticamente o executável nativo `asbuildo-windows-x64.exe` quando presente; caso contrário, estabelece o túnel seguro SSH (`scripts/proxy_to_vps.py` ➔ VPS, evitando *split-brain* no Atlas) ou inicia o `asbuildo-server` local com `--local`. Porta ocupada por outro processo é rejeitada (`/api/health`).

---

## Fluxo em 30 segundos

1. **Escopo:** responsável (nome deste aparelho), obra, abrangência (cômodo isolado ou coleta geral do imóvel) e objetivo do projeto em **Projetos deste local**. Nome do local obrigatório.
2. **Fotos amplas** (1–5, anti-horário desde a entrada) — JPEG/PNG/WebP/GIF válidos. Use **← / →** para ordenar; toque a miniatura para ampliar e use **⋯** para editar ou organizar. A edição salva camadas e ajustes reversíveis, mantendo o original. Notas do local são opcionais.
3. **Checklist complementar** (perfil/módulos em **Ajustar depois**).
4. **Medir:** 3 leituras por ponto (ou **N/A**). Levantamento completo usa o percurso Profissional de paredes, ângulos e aberturas + itens complementares; projetos específicos (`wall`, `niche`, `sink`, `curtain`, `blind`) abrem diretamente os campos do alvo.
5. **Revisão:** pendências, **cobertura fotográfica**, tabela, desníveis, planta, vista frontal e perfil, auditoria, export e **arquivo de sessão sem mídia por padrão**.

IA é opcional: antes do primeiro envio, o app pede consentimento explícito para
enviar fotos à xAI. O opt-in automático pode rodar a análise ao adicionar foto,
mas o resultado é apenas uma sugestão com diff; aplicar módulos/quantidades exige
clique e confirmação. A **Central de privacidade** permite revogar o consentimento
e limpar todas as chaves/caches Asbuildo.

**Convenção:** origem na entrada → perímetro **anti-horário** → alturas do **NPA** para cima → face **Int** (dentro) por padrão.
No intake e na etapa de convenção do guia, o **croqui SVG** mostra P1…N e a seta anti-horária.

**Glossário rápido:**

| No app               | Significado                                              |
| -------------------- | -------------------------------------------------------- |
| **Obra**             | Pasta do cliente/endereço (agrupa cômodos)               |
| **Cômodo**           | Nome curto da unidade de medição (`roomName`)            |
| **Projeto**          | Trabalho iniciado, com nome, objetivo, medidas e situação próprios |
| **Modo de captura**  | Profissional unificado (percurso de paredes/ângulos em `room`, ou lista focalizada do alvo) |
| **Checklist**        | Perfil + módulos — o *que* medir, não o nome do lugar    |
| **Pares no piso**    | 2 pontos no chão + distância (se o piso “anda”)          |
| **Paredes p/ prumo** | Trecho de parede para ver se “cai” (não é pano de prato) |
| **Vãos cortina**     | Cortina/persiana/rolo — **não substitui** o módulo Porta |

---

## Destaques do produto

| Área               | Comportamento                                                                                                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Medidas            | 3 leituras → as-built (média/mediana) + seguro (mín); recoleta se spread alto — **tolerância maior na trena** que no laser, e **"Aceitar assim mesmo"** libera o ponto com ressalva registrada em todos os exports    |
| Níveis de coleta   | Classificação explícita em **Obrigatória** (`Pendente` / `Falta`), **Recomendável** e **Bônus / Extra** (+ **Dispensado** e presets rápidos de 1 toque para painéis MDF/TV, nichos e armários), evitando pendências artificiais em campo |
| Voz (opcional)     | **🎤 Falar leitura** preenche a próxima leitura vazia pela Web Speech API do browser (some onde não há suporte; nunca inventa número)                                                                              |
| Backup             | **Backup de todos os ambientes** num `.json` (sem fotos por padrão) + restaurar como novos; lembrete na revisão se passar 30 dias                                                                                  |
| Obras e cômodos    | **Biblioteca de ambientes** (`asbuildo_library`): home **Projetos e cômodos** (obra › cômodo); empty state ilustrado; rename/abrir/mover de obra/apagar                                                                |
| Multi-aba          | Reconcilia via `storage`; **merge de medidas** no mesmo id (união + completude/`updatedAt`); banner dispensável                                                                                                    |
| Guia               | `currentStepId` na sessão — F5 / reabrir retoma a etapa; checklist da revisão **abre** o ponto                                                                                                                     |
| Foto               | JPEG/PNG/WebP/GIF validados; fotos de medição e assets no IndexedDB, referências na sessão e bytes na coleção `media` do Atlas. Legenda recebe o nome da etapa; a Revisão confere cobertura sem validar a medida |
| Desníveis          | **Par no piso** (NBR 9050) e **prumo de parede** (práticas NBR 15961-2)                                                                                                                                            |
| Cortinas           | Módulo **cortina/persiana/rolo** (vão, laterais, folga, trilho) — default na **sala**                                                                                                                              |
| Faces              | **Int / Ext** (Lint/Lext) onde faz sentido                                                                                                                                                                         |
| Ajuda na UI        | Botão **i** em todas as telas (Home, Escopo, Medir, Revisão, Ajustes, diálogos); um painel por vez, sem parágrafo solto nem `title=` nativo                                                                         |
| IA de escopo       | Consentimento → foto(s) → croqui/visão → sugestão + diff; **nunca autoaplica** módulos/quantidades                                                                                                                 |
| PWA                | Instalável; precache versionado cobre grafo ESM e assets de campo; atualização é confirmada; `/api/ai/*` sempre na rede                                                                                            |
| Privacidade/export | Revogação e limpeza total local; sessão `.json` sem mídia por padrão, com mídia só por opção explícita                                                                                                             |
| Recuperação        | Central de recuperação: snapshots leves, restaurar como novo, reindexar órfãos, schema versionado                                                                                                                  |
| Pé-direito         | Cantos e meios de parede **escalam** com a qtd de paredes (até 6)                                                                                                                                                  |
| Planta 2D          | Gerada à escala do as-built na Revisão (grupo Desenhos): retângulo, "L", polilinha parcial, percurso Pro ou envelope do projeto focado; vistas frontal e de perfil quando L×H / H×Z existem; não é CAD editável                                                                  |
| Relatório PDF      | "Relatório ilustrado" via impressão do próprio browser (`window.print()`, sem lib/serviço externo) — capa, medidas, planta, fotos opcionais, assinatura informal do cliente (não é assinatura digital certificada) |
| Fotos anotadas     | Camada vetorial (pino/seta/caixa/texto/cota), recorte, rotação, lente/HDR, comparação, desfazer/refazer na abertura atual e retorno persistente ao original e exportação PNG. **Voltar ao original** retorna ao nível zero sem apagar o arquivo original nem a organização da biblioteca. Calibração linear usa 2 cantos; parede inteira exige 4 cantos + largura/altura medidas |
| Modo revisita      | Compara a sessão ativa com um snapshot salvo (visita anterior) — diff por ponto: igual/mudou/novo/removido, na Central de recuperação                                                                              |

Unidade canônica: **mm** (SI). Exibição: mm / cm / m.

---

## Arquitetura (resumo)

Três camadas, regra de dependência de mão única (verificada — zero import ao contrário hoje):

```
js/app/*   →  js/ui/*   →  js/domain/*
(único lugar     (views puras,      (regras do produto,
que toca DOM/     recebem ctx,       0% DOM/storage/fetch —
storage/fetch)    sem storage)       roda igual em Node)
```

```
asbuildo/
├── Cargo.toml            # Workspace Rust v2.3.6 (LTO + strip + unused_qualifications)
├── crates/asbuildo-core/ # Domínio puro Rust (sessão, geometria, tuya_ble, local_store, ota, mídia, IA)
├── asbuildo-server/      # Servidor HTTP Axum/Tokio estático (Sync Disco/Mongo, OTA SHA-256, xAI, PWA)
├── src-tauri/            # App nativo Tauri v2 (.exe Windows WinRT BLE + .apk Android GATT/OTA/FullScreen)
├── index.html            # HTML único da SPA / Shell nativo e PWA offline-first
├── js/app.js             # Composition root (~96 linhas)
├── js/app/               # store · adapters (tauriNativeBridge, storage, rede, arquivo, BLE) · controllers · shell
├── js/ui/                # 37 views puras — intake/guia/revisão + ícones SVG Breeze + seções recolhíveis + hierarquia + appModal + lightbox + overlay + recuperação
├── js/domain/            # 119 módulos de lógica pura (sessão, geometria, catálogo, IA, trena, i18n…)
├── assets/guide/         # 48 ilustrações SVG do guia
├── scripts/              # build-windows.ps1, build-android.ps1, stage-tauri-dist.mjs, build-vps-package.py e gates
├── test/                 # node:test + Playwright E2E (contagem viva: npm test)
└── docs/                 # Documentação viva e notas técnicas (ver tabela acima)
```

**Explicação completa da arquitetura, camada por camada:** [DOCUMENTACAO.md §9](docs/DOCUMENTACAO.md#9-arquitetura-técnica) (119 módulos de domínio + `js/ui/` + `js/app/`). Mapa de arquivos: [DOCUMENTACAO.md §14](docs/DOCUMENTACAO.md#14-mapa-de-arquivos-úteis).

---

## Contratos e escopo deliberado

Contratos operacionais vigentes e invariantes consolidados: **[docs/CONTRATOS-OPERACIONAIS.md](docs/CONTRATOS-OPERACIONAIS.md)**.

| Categoria | Situação |
| ---------- | -------- |
| **Entregue e travado em CI** | Essencial, croqui, checklist adaptativo, CSV/DXF/ZIP, PWA offline-first, merge multi-aba, perímetro Pro, lint/TS estrito, Sync D-S5 Atlas ACID, servidor Rust `musl` e apps nativos Tauri v2 (`.exe` + `.apk`) |
| **Fora de escopo** | FF/FL industrial, nuvem multi-usuário com contas, **cotas mm só por visão**, BIM IFC completo, CRDT, Tailscale Funnel |

---

## Fora de escopo (proposital)

CAD/PDF em escala, **inventar mm a partir da imagem** (a IA de escopo só sugere módulos), contas na nuvem, certificação ABNT formal do software.

A trena D9 Pro **está no PWA** (botão **📡 Trena**): um toque liga a escuta;
cada MEASURE preenche o próximo `r1/r2/r3`. Chrome do PC em `localhost`, ou
celular na URL `https://….ts.net` do `npm start` (Tailscale) — não
`http://192.168.x.x`. Detalhe: [tools/tuya-recon/README.md](tools/tuya-recon/README.md).

---

## Licença / uso

Propriedade privada e todos os direitos reservados (`"private": true` em `package.json`, `publish = false` nos crates Cargo). Consulte [LICENSE](LICENSE) e [CHANGELOG.md](CHANGELOG.md).
