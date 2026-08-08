# Asbuildo

Guia web de **as-built** para **leigos**, focado em **marcenaria de precisão** (cozinha, banheiro, sala ou ambiente genérico).

**Ferramentas de campo:** [Mileseey D9 Pro](https://www.mileseey.com/) + trena de 5 m.

---

## Documentação

| Documento | Conteúdo |
| --------- | -------- |
| **[docs/GUIA-DE-CAMPO.md](docs/GUIA-DE-CAMPO.md)** · [PDF](docs/GUIA-DE-CAMPO.pdf) | **Guia de obra** (hierarquia, modo, convenção, checklist de visita) |
| **[docs/DOCUMENTACAO.md](docs/DOCUMENTACAO.md)** | Manual completo: fluxo, convenção, Int/Ext, módulos, persistência, arquitetura, export, testes |
| **[docs/PLANO-VIGENTE.md](docs/PLANO-VIGENTE.md)** | **Único plano aberto** (D-S5 sob pedido; hierarquia/modo já entregues) |
| **[docs/DIVIDAS-RESIDUAIS.md](docs/DIVIDAS-RESIDUAIS.md)** | Backlog consciente (P1–P3) e o que já foi resolvido |
| **[docs/VALIDACAO-CAMPO-A11Y.md](docs/VALIDACAO-CAMPO-A11Y.md)** | Checklist humano de leitor de tela / aparelho real |
| **[docs/README.md](docs/README.md)** | Índice: plano vigente + histórico de planos/auditorias |

---

## Início rápido

Requisitos: **Node.js 20.19+**.

```bash
cd asbuildo
npm install
npm start
```

Abra **http://localhost:5173**

`npm start` sobe o **dev-server** (estáticos + proxy `/api/ai/*` para xAI).
Por segurança, ele aceita conexões somente da própria máquina
(`localhost`/`127.0.0.1`) e protege o proxy com uma sessão local `HttpOnly`,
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

> Não abra via `file://` — módulos ES podem ser bloqueados. Use `npm start` ou `start-asbuildo.bat`.

### Usar no celular (campo)

Por padrão o servidor só aceita a própria máquina. Duas formas de abrir no celular:

- **USB (mais simples, sem mexer em rede):** ative Depuração USB no Android, conecte o cabo, rode `adb reverse tcp:5173 tcp:5173` no PC e abra `http://localhost:5173` no Chrome do celular. Depois de instalar (⋮ → "Adicionar à tela inicial"), funciona **offline** — pode desconectar o cabo.
- **Wi-Fi (mesma rede local, sem cabo):** defina `ASBUILDO_ALLOW_LAN=1` no `.env` (ou `ASBUILDO_ALLOW_LAN=1 npm start`) e o terminal mostra a URL da rede local (`http://192.168.x.x:5173`) pra abrir no celular. Ative só na sua própria rede confiável — com o modo ligado, `/api/ai/*` e `/api/session` também ficam acessíveis pela rede local (decisão do usuário: uso pessoal, rede própria, sem outros usuários); a chave xAI em si nunca sai do servidor e nunca chega ao browser, só quem pode _chamar_ o proxy muda.

### Testes e auditoria

Requisito: **Node.js 20.19+** (CI valida 20.19 e 22).

```bash
npm run browser:install # uma vez: Chromium dos testes E2E (obrigatório no CI Node 22)
npm test                 # suite completa (domínio + integração + E2E Playwright)
npm run audit            # mega-auditoria de consistência
npm run review
npm run probe
npm run coverage         # c8 obrigatório: lines≥85% branches≥65% functions≥80% em js/domain
npm run lint             # eslint em js/, scripts/ e test/ (max-warnings 0)
npm run typecheck        # jsconfig + checkJs em módulos residuais
npm run pwa:check
```

E2E real (sem fallback): `security-privacy-e2e`, `recovery-e2e`, `a11y-lightbox-e2e`, `a11y-guide-progress`, `i18n-screens` e correlatos exigem Playwright no CI.

O launcher Windows (`start-asbuildo.bat`) valida `/api/health` assinado antes de abrir o browser — porta ocupada por outro processo é rejeitada.

---

## Fluxo em 30 segundos

1. **Obra + cômodo** (nome do cômodo obrigatório) e, ao criar o cômodo, **como medir**: Guiado / Lista livre / Profissional.
2. **Fotos amplas** (1–5, anti-horário desde a entrada) — JPEG/PNG/WebP/GIF válidos. Notas do local são opcionais.
3. **Checklist** (perfil/módulos; no Escopo o modo ainda pode ser ajustado no painel compacto *antes* do checklist).
4. **Medir:** 3 leituras por ponto (ou **N/A**). No guia, Guiado ⟷ Lista livre trocam sem perder dados; Pro usa percurso livre.
5. **Revisão:** tabela, desníveis, planta/elevação (Pro), auditoria, export e **arquivo de sessão sem mídia por padrão**.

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
| **Como medir**       | Guiado / Lista livre / Profissional (workflow)           |
| **Checklist**        | Perfil + módulos — o *que* medir, não o nome do lugar    |
| **Pares no piso**    | 2 pontos no chão + distância (se o piso “anda”)          |
| **Paredes p/ prumo** | Trecho de parede para ver se “cai” (não é pano de prato) |
| **Vãos cortina**     | Cortina/persiana/rolo — **não substitui** o módulo Porta |

---

## Destaques do produto

| Área               | Comportamento                                                                                                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Medidas            | 3 leituras → as-built (média/mediana) + seguro (mín); recoleta se spread alto — **tolerância maior na trena** que no laser, e **"Aceitar assim mesmo"** libera o ponto com ressalva registrada em todos os exports    |
| Voz (opcional)     | **🎤 Falar leitura** preenche a próxima leitura vazia pela Web Speech API do browser (some onde não há suporte; nunca inventa número)                                                                              |
| Backup             | **Backup de todos os ambientes** num `.json` (sem fotos por padrão) + restaurar como novos; lembrete na revisão se passar 30 dias                                                                                  |
| Obras e cômodos    | **Biblioteca de ambientes** (`asbuildo_library`): home **Projetos e cômodos** (obra › cômodo); empty state ilustrado; rename/abrir/mover de obra/apagar                                                                |
| Multi-aba          | Reconcilia via `storage`; **merge de medidas** no mesmo id (união + completude/`updatedAt`); banner dispensável                                                                                                    |
| Guia               | `currentStepId` na sessão — F5 / reabrir retoma a etapa; checklist da revisão **abre** o ponto                                                                                                                     |
| Foto               | Otimizada e validada por política única: data URL JPEG/PNG/WebP/GIF, MIME + assinatura mágica + teto; sem SVG/URL remota                                                                                           |
| Desníveis          | **Par no piso** (NBR 9050) e **prumo de parede** (práticas NBR 15961-2)                                                                                                                                            |
| Cortinas           | Módulo **cortina/persiana/rolo** (vão, laterais, folga, trilho) — default na **sala**                                                                                                                              |
| Faces              | **Int / Ext** (Lint/Lext) onde faz sentido                                                                                                                                                                         |
| Ajuda na UI        | Tooltips longos + texto fixo sob quantidades (mobile-friendly)                                                                                                                                                     |
| IA de escopo       | Consentimento → foto(s) → croqui/visão → sugestão + diff; **nunca autoaplica** módulos/quantidades                                                                                                                 |
| PWA                | Instalável; precache versionado cobre grafo ESM e assets de campo; atualização é confirmada; `/api/ai/*` sempre na rede                                                                                            |
| Privacidade/export | Revogação e limpeza total local; sessão `.json` sem mídia por padrão, com mídia só por opção explícita                                                                                                             |
| Recuperação        | Central de recuperação: snapshots leves, restaurar como novo, reindexar órfãos, schema versionado                                                                                                                  |
| Pé-direito         | Cantos e meios de parede **escalam** com a qtd de paredes (até 6)                                                                                                                                                  |
| Planta 2D          | Gerada à escala do as-built na revisão — retângulo exato (4 paredes) ou "L" aproximado (6 paredes); não é CAD editável                                                                                             |
| Relatório PDF      | "Relatório ilustrado" via impressão do próprio browser (`window.print()`, sem lib/serviço externo) — capa, medidas, planta, fotos opcionais, assinatura informal do cliente (não é assinatura digital certificada) |
| Fotos anotadas     | Marcação rápida (seta/círculo/texto) direto na foto pelo lightbox — salva como nova foto, nunca sobrescreve a original                                                                                             |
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
├── index.html          # HTML único da SPA
├── js/app.js           # Composition root (21 linhas)
├── js/app/              # store · adapters (storage/rede/arquivo) · controllers · shell (DOM)
├── js/ui/                # 15 views puras — intake/guia/revisão + lightbox + anotador + recuperação
├── js/domain/            # 49 módulos de lógica pura (sessão, geometria, catálogo, IA, voz, i18n…)
├── assets/guide/         # 41 ilustrações SVG do guia
├── scripts/              # dev-server, gates de auditoria (mega-audit/final-review/probe), build PWA
├── test/                 # 89 arquivos node:test + Playwright E2E
└── docs/                 # Documentação (ver tabela acima)
```

**Explicação completa da arquitetura, camada por camada, com o papel de cada um dos 40 (domain) + 12 (ui) + 20 (app) arquivos:** [DOCUMENTACAO.md §9](docs/DOCUMENTACAO.md#9-arquitetura-técnica). Mapa de arquivos exaustivo: [DOCUMENTACAO.md §14](docs/DOCUMENTACAO.md#14-mapa-de-arquivos-úteis).

---

## Dívidas residuais (visão rápida)

Não são bugs do núcleo atual. Backlog: **[docs/DIVIDAS-RESIDUAIS.md](docs/DIVIDAS-RESIDUAIS.md)**.  
**Plano aberto:** **[docs/PLANO-VIGENTE.md](docs/PLANO-VIGENTE.md)** (P1–P2 históricos fechados; P3 = D-S5 sync LAN sob pedido).

| Prioridade | Exemplos |
| ---------- | -------- |
| **P1 / P2** | ~~fechados~~ (essencial, croqui, checklist, CSV/DXF, CI, PWA, merge, perímetro, lint/TS, …) |
| **P3 aberto** | D-S5 sync LAN multi-dispositivo (só sob pedido explícito) |
| **Fora de escopo** | FF/FL industrial, nuvem multi-usuário, **cotas mm só por visão**, BIM IFC, Bluetooth trena |

---

## Fora de escopo (proposital)

CAD/PDF em escala, Bluetooth da trena, **inventar mm a partir da imagem** (a IA de escopo só sugere módulos), contas na nuvem, certificação ABNT formal do software.

---

## Licença / uso

Projeto privado (`"private": true` no `package.json`). Ajuste conforme a política do repositório.
