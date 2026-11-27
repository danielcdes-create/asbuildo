# Orientação visual das medições

**Versão Android 2.1.6** · build 20106 · arm64-v8a · 26/11/2026

A orientação fica recolhida ao entrar na coleta. O ícone ao lado do título abre a instrução curta, o SVG e o cuidado essencial no mesmo painel. **Entender melhor** reúne o procedimento detalhado, a finalidade e as ferramentas. O mesmo ícone recolhe a orientação. A atualização do painel trabalha apenas na área de ajuda e a navegação inicia a próxima medida com a orientação recolhida.

## Diagnóstico

O aplicativo já usava `GuideStep` para unificar o catálogo, o percurso profissional, os projetos focados, os subcomponentes da pia e o leiaute espacial. O acionamento do ícone vinha de `infoTips.js`. Os SVGs em `assets/guide` eram mapeados por ID ou atribuídos em cada produtor, com cobertura parcial. A figura ficava fora do painel expansível. As convenções de posição, face, origem e amostragem já tinham seus próprios contratos.

## Inventário e matriz

A [galeria de desenvolvimento](../artifacts/measurement-guidance/galeria.html) contém a matriz completa. Cada ficha registra o nome, o identificador, o esquema associado, a versão, os parâmetros, a instrução revisada, o cuidado e o procedimento de origem. A busca aceita nome ou identificador. Os filtros permitem recortar por origem e família geométrica e alternar entre os temas escuro e Sol.

| Origem | Variantes na matriz | Escopo exercitado |
| --- | ---: | --- |
| Catálogo | 795 | Todas as instâncias enumeradas pelo catálogo, incluindo os dez campos livres e as faces Int/Ext disponíveis |
| Profissional | 233 | Parede, canto OA/OB/AB, pé-direito, aberturas, peças técnicas, rebaixo, rodapé, prumo e origens importadas |
| Posição ajustável | 357 | Combinações adicionais de eixo, origem e âncora nos elementos e detalhes do percurso |
| Setores, trechos e forro | 14 | Altura do setor, início, extensão e altura de trecho, queda e pano de forro com posição, dimensões e altura |
| Conjunto da pia | 124 | Cotas dos 15 tipos de componentes, incluindo recortes, diâmetros e coordenadas |
| Projeto focado | 1.749 | Parede, nicho, pia, cortina, persiana, grade, apoios, interferências, elétrica, forro e cortineiro |
| **Total** | **3.272** | **1.697 identificadores exemplificados e 80 esquemas geométricos parametrizáveis** |

A matriz conta uma vez cada combinação de identificador, chave semântica, configuração da origem e face exercitada. Uma nova instância profissional gerada pelo aplicativo pode ter outro identificador e usar o mesmo esquema. Os testes incluem IDs importados diferentes da posição atual no percurso. As verificações que usam medidas já coletadas, como a conferência de esquadro, conservam o roteiro de conferência. OA, OB, AB e as duas diagonais têm esquemas próprios na coleta.

## Implementação

- [Catálogo semântico](../js/domain/measurementGuidance.js) resolve as medidas fixas pelo ID canônico e os campos dinâmicos por chaves derivadas diretamente nos produtores de passos. O catálogo aproveita os campos de componente da pia e a estratégia de amostragem existente.
- [Produtores do percurso profissional](../js/domain/proSequence.js), [leiaute espacial](../js/domain/spatialLayout.js), [projetos focados](../js/domain/surveyProjects.js) e [posição da parede](../js/domain/wallPosition.js) passam ao guia somente metadados de apresentação. [GuideStep](../js/domain/guide.js) descreve esses metadados.
- [Renderizador SVG](../js/ui/measurementIllustration.js) compõe cotas, setas, marcadores e referências nos mesmos desenhos usados pelo guia e pela galeria. A [folha de estilos](../css/styles.css) aplica os tokens do tema e respeita a preferência por movimento reduzido. O desenho inclui nome acessível e legenda da vista.
- [Tela de coleta](../index.html), [view do guia](../js/ui/guideView.js), [ajuda expansível](../js/ui/infoTips.js) e [traduções](../js/domain/i18n.js) apresentam a orientação. O SVG é criado ao abrir o painel. Se a resolução ou a renderização falhar, o procedimento textual aparece no mesmo local.
- O [manifesto da PWA](../sw-precache.js) inclui o catálogo e o renderizador no cache da instalação. O SVG é montado localmente com os módulos já carregados.
- O [inventário executável](../scripts/measurement-guidance-inventory.mjs) alimenta o [gerador da galeria](../scripts/build-measurement-guidance-gallery.mjs) e o [teste de cobertura e navegador](../test/measurement-guidance-browser.test.js). O [teste móvel de acessibilidade](../test/a11y-mobile-field.test.js) mede a figura após o acionamento pelo ícone.

## Capturas

- [Coleta recolhida](../artifacts/measurement-guidance/coleta-recolhida.png)
- [Coleta expandida com a rede desligada](../artifacts/measurement-guidance/coleta-expandida.png)
- [Coleta expandida no tema Sol](../artifacts/measurement-guidance/coleta-expandida-sol.png)

## Validação e convenções

Os desenhos são esquemáticos. Para os campos livres, os dois pontos são escolhidos em campo e registrados pelo usuário. Nos quatro cantos da face inferior do forro, o inset usa uma numeração esquemática. Mantenha a mesma ordem no croqui e nas leituras. A posição de uma estação medida em milímetros continua registrada pelo formulário. A figura indica a estação de forma esquemática.

A validação cobre as definições de coleta e a apresentação em Chromium. A revisão em obra com trena física e um ambiente real depende de uma sessão de campo.

Para regenerar a galeria local, execute `node scripts/build-measurement-guidance-gallery.mjs`. O arquivo está fora da rota pública e do manifesto de instalação.

Os campos de pé-direito por canto, meio de parede e proximidade do pilar identificam uma região específica no catálogo. O formulário atual aplica a classificação espacial de pé-direito e seus rótulos de posição a todos eles. A orientação relaciona os três pontos à região indicada e usa a classificação de amostragem do formulário.

### Resultados

- Cobertura automatizada de 3.272/3.272 variantes. O Chromium renderizou toda a matriz e verificou os limites dos rótulos de cada desenho distinto. O teste de interface abriu o painel pelo ícone com a rede desligada, preservou o trio de leituras ao alternar a ajuda e encerrou a expansão ao avançar.
- Passaram 141 testes de regressão direcionados, incluindo recarga offline da PWA, coleta móvel, fluxo profissional, amostragem, prumo e conjunto da pia. Também passaram três testes novos de orientação e três testes de acessibilidade de fotos reexecutados isoladamente.
- ESLint, typecheck, manifesto PWA e verificação de whitespace passaram. A rodada integral de `npm test` foi interrompida. Os casos de fotos que falharam na rodada em paralelo passaram na reexecução isolada.

## Publicação Android

O APK 2.1.6 (20106, arm64-v8a, pacote `com.asbuildo.app`) foi publicado no canal OTA em 26/11/2026. O certificado corresponde ao da 2.1.5, preservada como cópia de reversão.

| Evidência | Resultado |
| --- | --- |
| Commit usado no build | `83a51455e725d556ec580b0b47d7a520869cacc8` |
| Tamanho | 15.148.166 bytes |
| SHA-256 do APK | `a14913e169e097f717f85a0e30231c3d467d18600e7bdb78dffb99da6f84e377` |
| Canal OTA | Manifestos em `/api/apk/info` e `/api/v1/apk/info`. Download HTTPS completo em `/apk` com tamanho e SHA-256 conferidos a partir da VPS |
| CI do commit do APK | Smoke e Tauri nativo aprovados. O Clippy do servidor reproduziu o erro preexistente em `tuya_ble.rs`. A suíte completa no Node 22 seguia em execução ao registrar a publicação |

A assinatura e o identificador do pacote foram validados com `apksigner` e `aapt`. A instalação no aparelho e a validação em obra seguem pendentes.
