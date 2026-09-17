# Contratos operacionais vigentes — 17/09/2026

Esta matriz é normativa para o estado local corrigido após a auditoria de 16/09. Auditorias e registros datados descrevem o estado observado na data; não substituem estes contratos.

| Área | Contrato vigente | Implementação / validação |
|---|---|---|
| Identidade | Sessão schema 9: Obra → Cômodo/local → Projeto. `projects` no Mongo representa obras; projetos de coleta pertencem à sessão. DDL 3 é independente do schema de sessão. | `session.js`, `surveyProjects.js`, HIERARQUIA-PROJETOS.md |
| Acesso IA | Loopback direto; LAN privada com `ASBUILDO_ALLOW_LAN=1`; Tailscale Serve chega por socket loopback e Host externo e exige token de sync fora do modo LAN. Rotas IA exigem sessão same-origin. | `dev-server.mjs`, testes de segurança |
| Credenciais BLE | Endpoint de credenciais apenas com socket e Host de loopback, inclusive quando IA permite Tailscale. | `dev-server.mjs` |
| Armazenamento | Estado e índice no localStorage; mídia de fotos cotadas no IndexedDB. Servidor usa Mongo ou fallback em disco selecionado na inicialização, sem migração automática entre stores. | adapters, sessionLibrary.js, MODELO-DADOS-MONGODB.md |
| Concorrência | PUT condicionado por `expectedServerRevision`; tombstones centrais de sessão. Entre abas, reconciliação com a última versão conhecida preserva alterações independentes; fotos por ID só são removidas com exclusão explícita. | sessionReconciliation.js, libraryController.js, sessionMerge.js |
| Conflitos | Variantes ficam em `measureConflicts`. A Revisão permite escolher a versão conferida sem foto. Pendência impede completude; export parcial identifica conflito e omite as-built/seguro aprovados. | measureConflicts.js, reviewUi.js, export.js |
| Valor seguro | `safeMm` nunca excede mínimo observado nem as-built. Precisão quantiza as-built; não aumenta o mínimo seguro. Hidratação, auditoria e export respeitam o limite. | sessionMeasures.js, audit.js, export.js |
| Privacidade | Arquivo “sem fotos” remove raster também em variantes e históricos incorporados. Referências de mídia podem permanecer; incluir bytes exige opção explícita. | sessionFile.js |
| Navegação | Trio parcial alterado bloqueia saída. Confirmar só avança após persistência bem-sucedida; falha mantém dados em memória para tentar novamente ou exportar. | guideHandlers.js, guideMeasuresController.js |
| Rascunhos | Nome e notas do projeto persistem em `input`, sem depender de blur. Conferência compartilhada usa assinatura canônica de tamanho fixo incluindo face/referência e conflitos. | surveyProjectUi.js, surveyProjects.js |
| Entrega | CSV inclui obra, local, projeto e objetivo em colunas estáveis. Painel de projetos oferece pt-BR e en-US. | export.js, surveyProjectI18n.js |
| Qualidade | Review verifica aquisição duplicada e recusa de compressão sem decoder. Coverage distingue erro/timeout/resumo ausente de percentuais abaixo da meta; orçamento padrão de 30 min, concorrência 4. Gate de 17/09/2026: 1650/1650 testes, `js/domain` lines 93,2% / branches 79,85% / functions 97,4% (piso por arquivo 50/35/40). | final-review.mjs, coverage-gate.mjs |

Regressões: `test/adversarial-audit-regressions.test.js` e `test/adversarial-audit-browser.test.js`. Os logs da auditoria original em `artifacts/adversarial-audit/` permanecem como evidência anterior às correções.
