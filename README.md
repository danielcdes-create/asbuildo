# Asbuildo

App web que **conduz um leigo** no levantamento **as-built** de cozinha / área de serviço para **marcenaria de precisão**.

## Fluxo

1. **Foto ampla do local** + **descrição básica** (obrigatórios — sem isso o guia de medidas não abre).
2. **Guia passo a passo** (segurança, perímetro, aberturas, eletros/fixos, alturas, instalações, diagonais/esquadro).
3. Em cada medida dimensional: **3 leituras** → o sistema define o **valor final** automaticamente.
4. **Revisão** com tabela e texto copiável.

## Ferramentas assumidas

- Trena a laser **Mileseey D9 Pro**
- **Trena de 5 m** (manual)
- Nível / esquadro / fita crepe / celular (dicas no guia)

## Regra das 3 medidas (valor final)

Unidade interna: **milímetros (mm)**.

1. Ordena as 3 leituras.
2. **Valor final = mediana** (o valor do meio).
3. Se `(máximo − mínimo) > tolerância` (padrão **2 mm**, configurável no intake):
   - o app **não aceita** o ponto;
   - marca **recoleta** (não inventa média silenciosa).

Ordem das 3 entradas **não altera** o resultado (regra ordem-invariante).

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

## Estrutura

| Caminho | Função |
|--------|--------|
| `index.html` | Entry point da UI |
| `js/domain/session.js` | Sessão + **gate** foto/descrição |
| `js/domain/consensus.js` | `finalizeTriple` (3 leituras → final) |
| `js/domain/guide.js` | Sequência as-built + dicas D9 Pro / trena 5 m |
| `js/app.js` | UI |
| `test/` | Testes unitários (`node:test`) |

## Fora de escopo

- CAD/PDF em escala, Bluetooth da Mileseey, visão computacional na foto, nuvem/contas, certificação ABNT formal.
