# Checklist — validação de campo (leitor de tela / dispositivo real)

**O que este arquivo é:** o procedimento humano que os testes automáticos **não** conseguem cobrir. Os gates automáticos já rodam no CI (ver abaixo); o plano de implementação original foi removido do tree (histórico git).

**O que já é automático** (roda em `npm test`, trava regressão):

| Gate | Arquivo | Cobre |
|---|---|---|
| Campo/móvel | `test/a11y-mobile-field.test.js` | viewport 390×844 com toque: intake→guia→revisão sem overflow horizontal; `r1/r2/r3` com label + `inputmode="decimal"` + altura ≥ 44 px; botões da barra fixa ≥ 44 px; `role="progressbar"` com `aria-valuenow/max`; Escape fecha o info-tip; tabela da revisão rola no próprio container |
| Landmarks | `test/a11y-landmarks.test.js` | `<main>`; painéis com `aria-labelledby`; tablist dos estágios; inputs com rótulo; os 48 info-tips com `aria-label` + `aria-controls`; regiões que mudam sozinhas com `role="status"`; diálogos com `role/aria-modal` e saída |
| Teclado/foco | `test/a11y-guide-progress.test.js`, `test/a11y-lightbox-e2e.test.js` | progresso anunciado; lightbox com foco preso e Escape |

**O que só um humano fecha:** leitor de tela real e aparelho real na obra. É isso que este checklist cobre.

---

## 1. Leitor de tela — desktop (NVDA ou JAWS)

Percorra com o leitor ligado e **só o teclado** (sem mouse):

- [ ] `Tab` a partir do topo alcança: abas de estágio → obra/local (identidade) → objectivo → fotos → "Continuar a medir". Documento, notas, modo e roteiro ficam em “Ajustar depois”. Nada é pulado nem fica preso.
- [ ] Logo Asbuildo e breadcrumb **Obra › Cômodo** abrem a Home; empty state e botões “Nova obra” / “Novo cômodo” são anunciados com nomes úteis.
- [ ] O comando de landmarks (NVDA: `D`) encontra **banner** (topo) e **main** (conteúdo).
- [ ] Entrando no guia, o leitor anuncia o título da etapa e o progresso ("x de y pontos").
- [ ] Nos campos de leitura, o leitor lê "Leitura 1/2/3" — não apenas "edição".
- [ ] Ao confirmar uma medida, a mensagem de resultado é anunciada **sem** precisar navegar até ela (é `role="status"`).
- [ ] Com spread alto, o botão **"Aceitar assim mesmo"** é alcançável por `Tab` e seu nome é lido por inteiro.
- [ ] Info-tip "i": o leitor anuncia "Ajuda: <assunto>", `Enter` abre, `Escape` fecha.
- [ ] Na revisão, a tabela é navegável por células e os cabeçalhos são anunciados.
- [ ] Lightbox de foto: abre, o foco fica preso dentro, `Escape` fecha e devolve o foco ao ponto de origem.

Anote: data · leitor + versão · navegador · resultado por item.

## 2. Android — TalkBack + Chrome

- [ ] Instalado como PWA (⋮ → "Instalar app" na URL Tailscale `https://….ts.net`) e abrindo em tela cheia.
- [ ] `⚙ Ajustes` → **Sincronização**: em sessão HTTPS via Tailscale Serve a autenticação é automática (`Tailscale-User-Login`); em LAN tradicional, o token colado uma vez permanece ao fechar o WebAPK e o status vira **Online**.
- [ ] Explorar por toque anuncia os controles com nomes úteis (nada como "botão sem rótulo").
- [ ] Teclado numérico aparece direto nos campos de leitura (não o alfabético).
- [ ] Gesto de rolagem não gera rolagem lateral em nenhuma tela.
- [ ] `🎤 Falar leitura`: aparece, pede permissão de microfone uma vez e preenche a leitura seguinte.
- [ ] Modo sol (Ajustes → Modo sol) legível sob luz direta na obra.

## 3. iOS — VoiceOver + Safari

- [ ] Mesmos itens do TalkBack.
- [ ] Se `🎤 Falar leitura` não aparecer, está correto: o botão só existe onde o navegador suporta.

## 4. Aparelho real, condições de obra

- [ ] Uma mão só, celular na vertical: dá para medir 3 leituras e confirmar sem reposicionar a mão.
- [ ] Zoom do sistema em 200%: nada some nem sobrepõe; sem rolagem lateral.
- [ ] Luvas / dedo sujo: os alvos de 44 px respondem ao primeiro toque.
- [ ] Modo avião (offline): o app abre, o levantamento continua e a IA fica indisponível com aviso claro.
- [ ] Bateria/tela: com "manter tela acesa" ligado, a tela não apaga no meio da coleta.

---

## Registro das rodadas

| Data | Quem | Ambiente (leitor / aparelho) | Resultado | Ações geradas |
|---|---|---|---|---|
| — | — | — | — | — |

> Preencha uma linha por rodada. Achado que vire correção de código deve ganhar teste de regressão automatizado e atualizar [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md).

Voltar ao [índice de documentação](./README.md).
