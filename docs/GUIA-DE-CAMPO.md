# Guia de campo — Asbuildo

**Para quem:** quem está na obra com celular + trena (Mileseey D9 Pro e/ou trena de 5 m).  
**Manual técnico completo:** [DOCUMENTACAO.md](./DOCUMENTACAO.md).  
**PDF imprimível:** [GUIA-DE-CAMPO.pdf](./GUIA-DE-CAMPO.pdf) — gere com `python scripts/gen-guia-campo-pdf.py`.  
**Atualizado:** 2026-08-31 (trena BLE via Tailscale + sync LAN D-S5).

---

## 1. Hierarquia em uma frase

**Obra** (cliente/endereço) agrupa **cômodos** (nome curto). Em cada cômodo você escolhe **como medir** e o **checklist** (o que o app vai pedir).

| No app | Significado | Exemplo |
|--------|-------------|---------|
| **Obra / projeto** | Pasta do cliente ou endereço | Casa Silva, Apt 302 |
| **Cômodo** | Unidade que você está medindo agora | Cozinha, Salinha, Banheiro social |
| **Como medir** | Fluxo de coleta (workflow) | Guiado · Lista livre · Profissional |
| **Checklist** | Roteiro de pontos (perfil + módulos) | Essencial, Cozinha isolada, Genérico… |
| **Notas do local** | Texto livre opcional | “Janela na parede do fundo” |

Não use o **checklist** como se fosse o nome do cômodo. “Ambiente genérico” é *como medir*, não o nome da sala.

---

## 2. Antes de sair de casa

1. Instale o Asbuildo no celular (PWA) se for usar offline depois.  
2. Confirme bateria, calçado antiderrapante, fita crepe, D9 Pro + trena 5 m.  
3. Se for usar IA de escopo: `npm start` no PC com `XAI_API_KEY` no `.env` (e LAN só em rede confiável).  
4. Se for preencher medidas pelo **📡 Trena** (D9 Pro via Bluetooth): no PC, `npm start` ou o atalho **Asbuildo** na área de trabalho. No celular, Tailscale na **mesma conta**, abra no **Chrome** a URL `https://….ts.net` que o start imprimir (neste PC: `https://gbp360.tail1093e7.ts.net`) — **não** o `http://192.168.x.x`. Instale o app (WebAPK) por essa URL. Sem Tailscale: cabo + `adb reverse tcp:5173 tcp:5173` e `http://localhost:5173` no Chrome. Force-stop o Smart Life e desligue o Bluetooth do celular (a trena só aceita uma conexão).  
5. Se tablet e PC forem **editar os mesmos cômodos**: no `.env` do PC, `ASBUILDO_SYNC_TOKEN` (≥ 16 caracteres). No tablet, Home → **Sync na LAN**, cole o mesmo token (ver §3.6). Sem isso, cada aparelho tem a sua biblioteca isolada.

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
2. **Fotos amplas** (1–5, anti-horário desde a entrada) — **obrigatório** para Medir.  
3. **Notas do local** — opcional.  
4. **Como medir este cômodo** — painel compacto (ajuste se mudou de ideia).  
5. **Checklist** — perfil/módulos/quantidades (no Profissional, só o que fica fora do percurso).  
6. IA de escopo — opcional; **nunca** inventa mm; aplicar exige confirmação.

### 3.4 Medir (aba 2)

- **Guiado:** passo a passo (segurança → convenção → pontos).  
- **Lista livre:** toque o ponto que quiser; “+ Adicionar elemento” se faltar algo.  
- **Profissional:** “+ Parede” (comprimento + ângulo) e “+ Abertura” na parede certa.  
- Em cada ponto numérico: **3 leituras** (ou **N/A** se não existir).  
- Instrumento: D9 Pro vs trena 5 m muda a tolerância de spread.  
- Spread alto: reconverja **ou** “Aceitar assim mesmo” (fica ressalva nos exports).  
- Opcional: **🎤 Falar leitura** (onde o browser suportar).  
- Opcional: **📡 Trena** — um toque liga (chooser **TY**); cada MEASURE preenche o próximo `r1/r2/r3` vazio e segue nas etapas seguintes. Toque de novo só para pausar. Chrome do PC em `localhost`, ou celular na URL HTTPS Tailscale / WebAPK.

### 3.5 Revisão (aba 3)

Tabela, pendências, planta (e elevações no Pro), desníveis, export, relatório ilustrado, backup da biblioteca.

### 3.6 Sync na LAN (dois aparelhos)

Cada navegador guarda a biblioteca no próprio `localStorage`. Para copiar cômodos entre tablet e o PC de campo:

1. PC: `ASBUILDO_SYNC_TOKEN=…` no `.env` (≥ 16) e `npm start`.  
2. Tablet: abrir o mesmo endereço (`http://IP:5173` ou `https://….ts.net`).  
3. Home → **Sync na LAN** → colar o token.  
4. **Enviar ambiente ativo** (fotos só se marcar a opção) ou **Puxar como novo** / **Puxar e mesclar no ativo**.

O PC grava em `.asbuildo-data/` (não vai para o git). Mesclar usa a mesma regra do import de arquivo (união de pontos; em conflito, o mais completo/recente). Isso **não** é nuvem nem tempo real.

---

## 4. Qual modo escolher?

| Modo | Use quando | Não use quando |
|------|------------|----------------|
| **Guiado** | 1ª vez no app / no cômodo; quer roteiro ilustrado | Já sabe o que falta e quer pular |
| **Lista livre** | Já conhece o cômodo; quer ordem livre de toque | Precisa de ângulos reais de parede |
| **Profissional** | Polígono fora do retângulo/L; quer planta com ângulos reais | Só quer checklist rápido de 19 pontos |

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
6. **3 leituras** por ponto (ou N/A — não invente zero).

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
| **As-built** | Valor de registro (média ou mediana se outlier) |
| **Seguro** | Mínimo das 3 leituras (móvel precisa caber) |
| **Spread** | Máx − mín; se alto → recoleta ou “Aceitar assim mesmo” |

---

## 7. Checklist de 2 minutos (fim da visita)

- [ ] Todos os cômodos da obra criados e nomeados  
- [ ] Fotos amplas no Escopo (e anexos nos pontos críticos)  
- [ ] Sem pontos presos em recoleta sem ressalva  
- [ ] Planta/elevação (Pro) ou croqui coerente com o percurso  
- [ ] Export ou **backup da biblioteca** baixado (não vive só no browser)  
- [ ] Se usou dois aparelhos: **Sync na LAN** enviado/puxado (token do `.env` do PC)

---

## 8. Onde achar ajuda no app

- Logo **Asbuildo** / breadcrumb → Home  
- **?** → drawer de ajuda / glossário  
- **i** ao lado dos rótulos → painéis de ajuda (sem tooltip nativo)  
- Ajustes (**⚙**) → unidade, precisão, modo sol, privacidade, recuperação  

Voltar ao [índice](./README.md) · [DOCUMENTACAO.md](./DOCUMENTACAO.md).
