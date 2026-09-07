# Guia de campo — Asbuildo

**Para quem:** quem está na obra com celular + trena (Mileseey D9 Pro e/ou trena de 5 m) — marcenaria, gesso, cortinas/persianas e interiores.  
**Manual técnico completo:** [DOCUMENTACAO.md](./DOCUMENTACAO.md).  
**PDF imprimível:** [GUIA-DE-CAMPO.pdf](./GUIA-DE-CAMPO.pdf) — gere com `python scripts/gen-guia-campo-pdf.py`.  
**Atualizado:** 2026-09-07 (envelope Pro: face, setor, trecho, pano de forro; interiores).

---

## 1. Hierarquia em uma frase

**Obra** (cliente/endereço) agrupa **cômodos** (nome curto). Em cada cômodo você escolhe **como medir** e o **checklist** (o que o app vai pedir).

| No app | Significado | Exemplo |
|--------|-------------|---------|
| **Obra / projeto** | Pasta do cliente ou endereço | Casa Silva, Apt 302 |
| **Cômodo** | Unidade que você está medindo agora | Cozinha, Salinha, Banheiro social |
| **Como medir** | Fluxo de coleta (workflow) | Guiado · Lista livre · Profissional |
| **Checklist** | Roteiro de pontos (perfil + módulos) | Essencial, Cozinha isolada, Rebaixo/gesso, Cortinas… |
| **Notas do local** | Texto livre opcional | “Janela na parede do fundo” |

Não use o **checklist** como se fosse o nome do cômodo. “Ambiente genérico” é *como medir*, não o nome da sala.

No **Profissional**, “Cozinha + Área de Serviço” é **um** cômodo. Pé-direito e rebaixo que mudam ficam **na parede** (ou no trecho / pano de forro). Armário, persiana e gesso **ancoram** nessa parede ou vão — não crie outro cômodo para cada um. Setor (Cozinha / Área de Serviço) é opcional e **não** nasce sozinho do nome com “+”. O modo **Essencial** não pede isso.

---

## 2. Ritual de campo (PC, tablet e celular)

Cada passo extra na obra é um ponto de falha. O setup é **uma vez na oficina**. Na visita só o kit + os atalhos. Vale igual no tablet da oficina e no celular (WebAPK).

### 2.1 Uma vez na oficina

**PC**

1. Atalho **Asbuildo** na área de trabalho (`start-asbuildo.bat`) — a janela **fica aberta** com os logs (Tailscale, Mongo, token). Não feche.  
2. No `.env`: `ASBUILDO_SYNC_TOKEN` (≥ 16) e `MONGO_URI` (database `asbuildo`). Se for usar IA: `XAI_API_KEY`.  
3. Tailscale na **mesma conta** do tablet/celular.

**Tablet e celular (mesmo ritual)**

1. Tailscale na mesma conta, ligado.  
2. Chrome → `https://gbp360.tail1093e7.ts.net` (a URL que o atalho imprime — **não** `http://192.168.x.x`).  
3. Instalar o app (WebAPK). Origem nova = reinstalar.  
4. Abrir o **ícone Asbuildo**, Home → **Sync (Atlas)**, colar o token **uma vez**. Fica gravado neste aparelho. Cole de novo só se limpar os dados do site.

Fallback sem Tailscale (laboratório, não é obra): cabo + `adb reverse tcp:5173 tcp:5173` e `http://localhost:5173` no Chrome.

### 2.2 Toda visita

1. Kit: bateria, calçado antiderrapante, fita crepe, D9 Pro + trena 5 m.  
2. PC: atalho **Asbuildo** (janela visível: Mongo + Tailscale + “D-S5 sync LAN ligado”). Não feche.  
3. Tablet/celular: ícone **Asbuildo**. Token já no campo; o app sincroniza **sozinho** com o Atlas.  
4. Se for usar **📡 Trena**: force-stop o Smart Life e desligue o Bluetooth do celular (a trena só aceita uma conexão).

Não reinstale o PWA, não cole o token, não digite URL.

### 2.3 Na obra, dois aparelhos

Com o PC no atalho e o WebAPK aberto o sync é **automático** (sobe ao gravar, baixa o que falta na Home). Botões **Enviar** / **Puxar** só para forçar — ver §3.6. Sem o token no `.env` do PC, cada aparelho fica isolado.

---

## 3. Fluxo na obra (ordem recomendada)

### 3.1 Abrir a Home

- Toque **Asbuildo** (logo) ou o breadcrumb **Obra › Cômodo** no topo.  
- Tela: **Projetos e cômodos**.

### 3.2 Criar obra e cômodo

1. **+ Nova obra** → nome (ex.: Casa Silva) → Continuar.  
2. No diálogo **Novo cômodo**:  
   - obra (já preenchida ou avulso),  
   - **nome do cômodo** (obrigatório — chips Cozinha/Banheiro/…),  
   - **como medir** (3 cards — ver §4).  
3. **Criar cômodo**.

Sem obra: **+ Novo cômodo** / “Cômodo avulso” na empty state.

### 3.3 Escopo (aba 1)

Ordem na tela:

1. **Onde estou medindo** — obra + nome do cômodo (pode ajustar).  
2. **Fotos amplas** (1–5, anti-horário desde a entrada) — **obrigatório** para Medir. Toque a foto → **Anotar** (vira foto nova, vai ao Atlas) ou **Excluir** (some do aparelho e do Mongo). Vale no Escopo e em Guiado / Lista / Profissional.  
3. **Notas do local** — opcional.  
4. **Como medir este cômodo** — painel compacto (ajuste se mudou de ideia).  
5. **Checklist** — perfil/módulos/quantidades (no Profissional, só o que fica fora do percurso).  
6. IA de escopo — opcional; **nunca** inventa mm; aplicar exige confirmação.

### 3.4 Medir (aba 2)

- **Guiado:** passo a passo (segurança → convenção → pontos). **Confirmar e avançar** (ou Próxima) já cai no campo da próxima medida — não volta às fotos.  
- **Lista livre:** toque o ponto que quiser; o trio r1/r2/r3 já aparece na tela. “+ Adicionar elemento” se faltar algo.  
- **Profissional:** percorra o cômodo. “+ Primeira parede” no batente da entrada; o comprimento abre no campo. Depois de cada trecho o app pergunta se tem porta/janela **nesta parede** e se o próximo trecho vira **à esquerda ou à direita**. Se o cômodo **não fecha** (cozinha em U integrada à sala, L, vão para outro ambiente), toque **Ambiente aberto** — o vão até a entrada não é parede. A planta e a elevação crescem na hora. Pilar/viga/eletros só se existirem (“Não tem” some o pedido).  
- Nos três modos a tela **segue o campo de coleta** (Leitura 1 vazia). Fotos e ilustração compactam enquanto você mede; role para cima se quiser conferir a foto.  
- Toque uma foto (original, croqui Imagine ou anexo da etapa) para **Anotar** ou **Excluir** — igual nos três modos.  
- Em cada ponto numérico: **3 leituras** (ou **N/A** se não existir).  
- **Pé-direito, comprimento de parede, vãos:** as 3 leituras são **3 pontos distintos** (extremos da corrida + meio, ou 3 alturas na mesma parede). Não dispare 3 vezes no mesmo lugar. A variação da obra é dado — o móvel precisa caber no **mínimo**. Recoleta só se um valor estiver absurdo (viga, furo).  
- Tomada, offset, espessura, **diagonal do vão**: 3 leituras **no mesmo ponto** (pega erro de mira). Diagonais 1 e 2 da porta/janela/corrida são **opcionais** — prova de esquadro do vão, não substituem as diagonais do ambiente. No Essencial o app não pede; nos outros perfis e no Profissional, N/A se não for medir.  
- Instrumento: D9 Pro vs trena 5 m muda a tolerância de spread (só no modo repetição).  
- Spread alto no mesmo ponto: reconverja **ou** “Aceitar assim mesmo” (fica ressalva nos exports).  
- Opcional: **🎤 Falar leitura** (Chrome). Confirme o mm na tela antes de gravar. O áudio vai à nuvem Google — o app pede consentimento. Chrome de campo (voz / trena / Pro) é pt-BR.  
- Opcional: **📡 Trena** — um toque liga (chooser **TY**); cada MEASURE preenche o próximo `r1/r2/r3` vazio. No **PC** (`localhost`) as chaves vêm de GET; no **celular** (Tailscale) cole o JSON `{uuid, localKey, deviceId}` uma vez. Toque de novo só para pausar.

### 3.5 Revisão (aba 3)

Tabela, pendências, planta (e elevações no Pro), **esquadro dos vãos**, desníveis, export, relatório ilustrado, backup da biblioteca. O painel **Esquadro dos vãos** compara D1 e D2 da porta/janela/corrida (aviso se diferirem mais de 15 mm).

### 3.6 Sync (Atlas)

Cada aparelho trabalha no próprio `localStorage` (funciona **sem rede**). Com o PC no atalho, o WebAPK alcança `https://….ts.net` e o app **sincroniza sozinho com o Atlas**: sobe o cômodo ao gravar e baixa os que faltam ao abrir a Home (ou ao voltar online). Também sobe/baixa snapshots da Central e perfis personalizados. O token já foi colado **uma vez** na oficina (§2.1). Token, chaves da trena e consentimentos **não** vão ao Mongo.

1. PC no atalho **Asbuildo** (janela aberta; `.env` com `ASBUILDO_SYNC_TOKEN` + `MONGO_URI`).  
2. Tablet/celular: ícone **Asbuildo**. Token já preenchido; status **Online — … no Atlas**.  
3. Botões **Enviar** / **Puxar** só se quiser forçar (fotos: marque a opção).

O browser **não** fala com o Mongo — só o Node no PC. Sem o atalho, o cômodo fica no aparelho e sobe na próxima vez. Mesclar (botão) usa a mesma regra do import de arquivo. Dois aparelhos no **mesmo** cômodo: o último a gravar vence o corpo inteiro (não é união automática). Limpar dados do site apaga o token — cole de novo na oficina. Sem `MONGO_URI`, o PC grava em `.asbuildo-data/` (gitignored).

Análise de IA no celular (URL `https://….ts.net`) usa o **mesmo token** já colado em Sync. Sem token, o proxy xAI responde 403. No PC (`localhost`) a IA continua só com o cookie da sessão.

---

## 4. Qual modo escolher?

| Modo | Use quando | Não use quando |
|------|------------|----------------|
| **Guiado** | 1ª vez no app / no cômodo; quer roteiro ilustrado | Já sabe o que falta e quer pular |
| **Lista livre** | Já conhece o cômodo; quer ordem livre de toque | Precisa de ângulos reais de parede |
| **Profissional** | Polígono fora do retângulo; ambiente aberto (U / integrado); quer planta com ângulos reais | Só quer checklist rápido de 22 pontos |

- Guiado ⟷ Lista livre: troca a qualquer momento **sem perder medidas**.  
- Sair do **Profissional** com percurso já inserido: o app **confirma**; nada é apagado, mas o percurso some da tela até você voltar ao Pro.

**Default:** primeiro uso do navegador → Guiado; depois do onboarding → Lista livre.

---

## 5. Convenção de numeração (não negociar)

Vale em **Guiado e Lista livre**. No **Profissional**, a ordem das paredes é a do percurso que você inserir (ângulos reais).

1. **Origem:** batente interno da porta de entrada (ou canto marcado com fita).  
2. **Planta:** perímetro **anti-horário** → Parede 1, Porta 1, Janela 1…  
3. **Vertical:** alturas do **NPA** (piso acabado) para cima.  
4. **Horizontal:** faces acabadas.  
5. **Int / Ext:** padrão **Int** (dentro); Ext só se o projeto pedir fachada.  
6. **3 leituras** por ponto (ou N/A — não invente zero). Pé-direito/parede/vão: 3 **pontos distintos**. Tomada/offset: o mesmo lugar.

No Escopo e na etapa **Convenção de levantamento** do guia, o croqui SVG mostra P1…N e a seta anti-horária.

---

## 6. Glossário rápido de campo

| Termo | Significado |
|-------|-------------|
| **NPA** | Nível do piso acabado — zero vertical |
| **Int / Ext** | Face interna vs externa (Lint/Lext, Cint/Cext…) |
| **Par no piso** | 2 pontos no chão + distância L (se o piso “anda”) |
| **Parede p/ prumo** | Trecho se a parede “cai” (Δx, H) — não é pano de prato |
| **Vãos cortina** | Cortina/persiana/rolo — **não** substitui o módulo Porta |
| **Esquadro do vão** | Diagonais 1 e 2 da porta/janela/corrida; aviso se \|D1−D2\| > 15 mm. **Não** substitui as diagonais do ambiente |
| **As-built** | Valor de registro (média ou mediana se outlier) |
| **Seguro** | Mínimo das 3 leituras (móvel precisa caber) |
| **Spread** | Máx − mín. No mesmo ponto: se alto → recoleta ou “Aceitar assim mesmo”. Em 3 pontos distintos (pé-direito, parede): variação da obra; o mínimo é o que o móvel precisa caber |
| **Anotar** | Toque a foto → seta/círculo/texto; vira foto nova (Atlas) |
| **Excluir** | Some do aparelho e do Mongo — originais, croquis e anexos |

---

## 7. Checklist de 2 minutos (fim da visita)

- [ ] Todos os cômodos da obra criados e nomeados  
- [ ] Fotos amplas no Escopo (e anexos nos pontos críticos); Anotar/Excluir se precisar  
- [ ] Sem pontos presos em recoleta sem ressalva  
- [ ] Se o esquadro da folha/módulo importa: diagonais 1 e 2 do vão (ou N/A)  
- [ ] Planta/elevação (Pro) ou croqui coerente com o percurso  
- [ ] Export ou **backup da biblioteca** baixado (não vive só no browser)  
- [ ] Se usou dois aparelhos: Home mostra **Online — … no Atlas** (token já no aparelho; PC no atalho)

---

## 8. Onde achar ajuda no app

- Logo **Asbuildo** / breadcrumb → Home  
- **?** → drawer de ajuda / glossário  
- **i** ao lado dos rótulos, em **todas** as telas → a dica só aparece se você tocar; não há parágrafo de ajuda solto  
- Ajustes (**⚙**) → unidade, precisão, modo sol, privacidade, recuperação, glossário  

Voltar ao [índice](./README.md) · [DOCUMENTACAO.md](./DOCUMENTACAO.md).
