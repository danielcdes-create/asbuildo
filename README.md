# Asbuildo

App web que **conduz um leigo** no levantamento **as-built** de cozinha / área de serviço para **marcenaria de precisão**.

## Fluxo

1. **Foto ampla** + **descrição** (obrigatórios — evidência/contexto; **não** montam a lista por IA).
2. **Perfil do ambiente** + **módulos** (o que medir neste cômodo): genérico, cozinha, banheiro, sala…
3. **Guia filtrado** só com os módulos ativos (e **N/A** se um item não existir no trecho).
4. Em cada medida dimensional: **3 leituras** → média / mín / máx (+ seguro).
5. **Revisão** e export (só o escopo ativo).

A foto **não** detecta paredes/móveis. Você escolhe o checklist; a foto amarra o relatório ao local.

### IDs canônicos (ex-legados)

| Antigo | Atual |
|--------|--------|
| `width_near_fridge` | `width_zone_1` |
| `width_near_stove` | `width_zone_2` |
| `width_near_sink` | `width_zone_3` |

Sessões antigas no navegador são migradas ao abrir (`hydrateSession`).

### Medidas extras

Módulo **Medidas extras**: 5 slots livres no fim do guia (`custom_1`…`custom_5`).  
Você nomeia o que está medindo (ex.: “vão do nicho”) e coleta 3 leituras — para o que o checklist fixo não cobre.

## Ferramentas assumidas

- Trena a laser **Mileseey D9 Pro**
- **Trena de 5 m** (manual)
- Nível / esquadro / fita crepe / celular (dicas no guia)

## Regra das 3 medidas (as-built + seguro)

Unidade interna: **milímetros (mm)**.

1. Registra sempre as **3 leituras** e o **intervalo (mín–máx)**.
2. **As-built (real)** = **média aritmética** das 3.
   - Se houver **outlier claro** (um extremo isolado, típico de erro/reflexo do laser), usa a **mediana** em vez da média.
3. **Seguro / encaixe** = **mínimo** das 3 (dimensionamento controlante para marcenaria, clearances e irregularidades de parede).
4. Se `(máximo − mínimo) > tolerância` (padrão **5 mm**, configurável):
   - marca **recoleta** (possível erro de leitura);
   - o intervalo observado **não é apagado**.

Ordem das 3 entradas **não altera** médias, mediana, min nem max (ordem-invariante).

## Amostragem de pé-direito

- **Obrigatório:** todos os cantos, centro do ambiente e próximo ao pilar.
- **Ao longo de cada parede:** a cada **100–150 cm**.
- **Parede curta** (&lt; ~2,5–3 m): extremos + ponto médio.
- **Desnível visual / alta precisão:** densificar para **50–100 cm** no trecho.
- Objetivo: localizar **maior e menor** altura e a inclinação aproximada.

A função `suggestWallCeilingSamples(wallLengthMm)` em `js/domain/consensus.js` calcula as posições ao longo de uma parede.

## Inclinação do pé-direito

A partir de **duas alturas** (h₁, h₂) e da **distância horizontal L** no piso:

| Forma | Fórmula |
|--------|---------|
| Diferença | Δh = \|h₁ − h₂\| |
| Porcentagem | i(%) = (Δh / L) × 100 |
| Razão | 1 : (L / Δh) |
| Graus | θ = arctan(Δh / L) |

- Prefira o par **máx/mín** na direção de interesse (inclinação máxima).
- ≥ **0,5%** e ≥ **1%** são sinalizados (residencial).
- Se o piso desnivelar, o Δh do pé-direito **combina** teto+piso.

API: `computeSlope(h1, h2, L)` em `js/domain/slope.js`. Na UI: etapa **Revisão**.

## Como iniciar

Requisitos: **Node.js 18+**.

```bash
cd C:\Users\danie\asbuildo
npm start
```

Abra no navegador: **http://localhost:5173**

> Abrir o `index.html` direto via `file://` pode bloquear módulos ES. Use `npm start`.

### Testes

```bash
npm test
```

## Unidades e convenções (SI / ABNT / ISO)

| Item | Padrão |
|------|--------|
| Armazenamento linear | **mm** (canônico CAD/BIM) |
| Trabalho / exibição | **mm**, **cm** ou **m** (configurável) |
| Precisão | 1 mm (ou 5 mm / 10 mm) |
| Locale | **pt-BR** (vírgula) ou en-US (ponto) |
| Objetos / móveis | **L × P × A** (ou C × L × A) com rótulos explícitos |
| Eixos | X / Y / Z nomeados (nunca ordem implícita) |
| Alturas | a partir do **NPA** (nível do piso acabado) |
| Áreas / volumes | m² / m³ |
| Export CAD/BIM | preferência **mm** + legenda + labels |

Módulos: `js/domain/units.js`, `settings.js`, `dimensions.js`, `export.js`.

Refs.: SI/Inmetro; ABNT NBR 6492:2021; cotagem NBR 17068 / ISO 129; boas práticas BIM as-built.

## Estrutura

| Caminho | Função |
|--------|--------|
| `index.html` | Entry point da UI |
| `js/domain/session.js` | Sessão + **gate** foto/descrição |
| `js/domain/consensus.js` | `finalizeTriple` (3 leituras → final) |
| `js/domain/units.js` | SI, parse/format, locale |
| `js/domain/settings.js` | Unidade, precisão, ordem L×P×A |
| `js/domain/dimensions.js` | Labels, eixos, grupos de elementos |
| `js/domain/export.js` | Relatório + CAD/BIM texto/JSON |
| `js/domain/guide.js` | Sequência as-built + dicas D9 Pro / trena 5 m |
| `assets/guide/*.svg` | Ilustrações de exemplo por etapa (esquemas simples) |
| `scripts/gen-guide-illustrations.mjs` | Regenera os SVGs padronizados |
| `js/app.js` | UI |
| `test/` | Testes unitários (`node:test`) |

## Fora de escopo

- CAD/PDF em escala, Bluetooth da Mileseey, visão computacional na foto, nuvem/contas, certificação ABNT formal.
