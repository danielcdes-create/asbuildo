# Revisão do percurso de coleta — 14/09/2026

## Abrangência

A revisão percorreu o catálogo completo e as etapas geradas do modo Profissional. O teste `test/route-layout-browser.test.js` usa os componentes reais de renderização e o HTML/CSS do aplicativo: 501 etapas do catálogo em Guiado, as mesmas 501 em Lista e 249 etapas profissionais, incluindo todos os tipos de abertura/instalação e todos os componentes da pia. São 750 IDs de etapa distintos e 5.004 cenários ao combinar telas de 390/1100 px e estados vazio/preenchido. A relação por ID, modo, tamanho e resultado está em `artifacts/revisao-percurso-etapas.json`.

Essa varredura cobre renderização e acesso aos campos; não representa 5.004 medições físicas nem 5.004 jornadas completas. Os testes de interação descritos abaixo complementam a varredura.

| Etapas | Revisão aplicada |
|---|---|
| Preparação, origem, nível e notas | Formulário comum, ajuda didática recolhida e identificação do passo preservada. |
| Paredes, diagonais e pé-direito | Resumo de ambiente recolhido; referência, leitura, resultado e ações consistentes. |
| Rodapé, rebaixo, forro e prumo | Convenções de extremidades e referência do rebaixo recolhidas. Controles de posição e pendências acessíveis. |
| Porta, janela, nicho, cortina e bancada | Formulário comum; identificação e seleção de face preservadas; referência complementar recolhida. Botões de posição e edição padronizados. |
| Tomadas, hidráulica, gás, quadros, shafts, pilares, vigas, ar-condicionado e demais tipos técnicos do catálogo | Mesma coleta X/Y/Z, seletores visíveis, ajuda explicativa e distâncias calculadas recolhidas; alvos de toque e grade consistentes. |
| Pia/tanque — pedra, cuba, frontão, bordas, saia, torneira, sifão, shaft, pontos de instalações, suportes e acesso | Descrições por componente, identificação dos eixos e critérios de conclusão em ajuda recolhida; presença, progresso e pendências visíveis; ações de coletar/remover diferenciadas. |
| Piso, desníveis, teto e panos de forro | Referência comum nos três modos; ajuda para posicionar panos; campos de referência preservados. |
| Medidas opcionais, personalizadas, fotos e evidências | Estrutura de coleta comum, mantendo campos obrigatórios de nome/restrição/evidência; seleção e edição de fotos preservadas. |

## Padrão de interface

- Ajuda complementar em `details/summary`, operável por toque ou teclado; controles de decisão, valores e erros permanecem visíveis.
- Seções com borda, raio, tamanho de título e espaçamentos comuns em toda a coleta.
- Alvos de leitura/ação com pelo menos 44 px; textos longos quebram sem rolagem horizontal.
- Eixos e descrição técnica da cota ficam na ajuda das leituras; a cota de projeto opcional vem depois da coleta.
- Seletores de origem/âncora X/Y/Z permanecem visíveis. Mudar referência continua invalidando somente a leitura daquele eixo.
- O editor de fotos e a aquisição BLE conservam seus comportamentos; nenhuma alteração no protocolo, no cálculo das medidas ou na geração xAI.

## Evidências

Varredura de 5.004 cenários aprovada, sem campo de leitura/confirmar oculto, perda de valor preenchido ou overflow horizontal. Conferência visual das capturas `artifacts/percurso-janela-mobile.png`, `artifacts/percurso-tomada-mobile.png`, `artifacts/percurso-pia-mobile.png` e `artifacts/percurso-piso-mobile.png`. Domínio de pia, posição e layout espacial: 37 testes aprovados.

A validação de interação inclui Lista acessível, referências do piso nos três modos, origem em plantas, importação de posição, presença e evidências da pia. Testes anteriores foram adaptados onde agora é necessário abrir o resumo do ambiente ou a ajuda de referências.

Resultado final dos testes de interação: dez testes Chromium aprovados, contando a varredura integral, Lista acessível, três fluxos de pia e cinco fluxos de posição/piso/planta. As três falhas iniciais eram expectativas de acesso anteriores ao recolhimento da ajuda/resumo; após ajustar os cliques de abertura e a localização da explicação, os três percursos passaram. ESLint dos arquivos alterados, typecheck e manifesto PWA aprovados.

### Preparação, cotas e cores — 14/09/2026

Preparação e requisitos agora precedem a coleta desde a primeira entrada no modo Profissional. Cotas da planta têm afastamento perpendicular, inclusive para uma única parede. A paleta semântica é compartilhada entre desenhos e ilustrações; ver [padrão de cores](PADRAO-CORES-DESENHOS.md), com tabela e evidências de validação.

### Ampliação transversal dos três padrões

Aplicada também à revisão e à entrega: requisitos antes das zonas de projeto, cotas do catálogo e do Profissional com posicionamento compartilhado, croquis sem colisão de ENTRADA, temas SVG isolados e legenda única na coleta, revisão e relatório. Ver detalhes e limites em [PADRAO-CORES-DESENHOS.md](PADRAO-CORES-DESENHOS.md).

### Navegação e máquina de estado

Revisão adicional documentada em [REVISAO-NAVEGACAO-ESTADO-2026-09-14.md](REVISAO-NAVEGACAO-ESTADO-2026-09-14.md): isolamento de ambiente/etapa, descarte de respostas tardias, persistência de fotos sem restaurar a rota antiga e retorno à parede de origem.

### Complementos de 15/09/2026

A revisão posterior ampliou a fonte vermelha de pendências para coleta, submedidas, Lista livre, pia e revisão. O Escopo passou a explicar o papel do roteiro conforme o modo; módulos/quantidades avançados aparecem somente no Guiado, e o croqui da convenção aparece nos três modos. IA e roteiros personalizados ficam recolhidos, com revisão de sugestões vinculada ao contexto atual. Detalhes e testes no [registro consolidado](ATUALIZACOES-SESSAO-2026-09-13-A-15.md). A [matriz de navegação](REVISAO-NAVEGACAO-ESTADO-2026-09-14.md) especifica entrada no topo e preservação da posição em atualizações.
