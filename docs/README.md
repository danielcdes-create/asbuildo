# Documentação Asbuildo

Índice canônico da documentação viva e das notas técnicas preservadas (`v2.3.1` — 08/12/2026).

## Referência do produto e contratos vigentes

| Arquivo | Descrição |
| --- | --- |
| **[GUIA-DE-CAMPO.md](./GUIA-DE-CAMPO.md)** · **[GUIA-DE-CAMPO.pdf](./GUIA-DE-CAMPO.pdf)** | **Guia de obra** (Markdown + PDF gerado por `npm run gen:guia-campo-pdf`) — ritual de campo (§2), hierarquia, escopo em duas faixas, fotos cotadas, cobertura na revisão e checklist de visita |
| **[DOCUMENTACAO.md](./DOCUMENTACAO.md)** | Manual completo do produto, fluxos, persistência, arquitetura em camadas, servidor Rust/Tauri, exportações, testes e histórico de evolução |
| **[architecture.md](./architecture.md)** | Diagramas Mermaid de componentes, pipeline IA/fila durável xAI, sincronização ACID no Atlas e máquinas de estado |
| **[runbook.md](./runbook.md)** · **[adr/](./adr/0001-offline-first-canonical-domain.md)** | Runbook operacional SRE (deploy VPS, OTA, rollback, incidentes) e Architecture Decision Records (`0001`–`0004`) |
| **[CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md)** | Matriz normativa vigente: schema 10, ciclo de vida de projetos, níveis de coleta, acesso IA/BLE, MongoDB DDL 7 ACID, concorrência multi-aba/remota, referência conservadora, privacidade, PWA e geometria |
| **[HIERARQUIA-PROJETOS.md](./HIERARQUIA-PROJETOS.md)** | Contrato detalhado da navegação e ciclo de vida `Obra → Cômodo/local → Projeto`, duplicação, transferência e tombstones |
| **[MODELO-DADOS-MONGODB.md](./MODELO-DADOS-MONGODB.md)** | Modelo do database `asbuildo` no MongoDB Atlas (DDL 7, nove coleções, transações ACID, `mediaChunks` e auditoria) |
| **[D-S5-SYNC-LAN.md](./D-S5-SYNC-LAN.md)** | Especificação de sincronização multi-dispositivo (`asbuildo-server` Rust + Atlas/disco + autenticação automática Tailscale Serve ou token) |
| **[FLUXO-PROFISSIONAL.md](./FLUXO-PROFISSIONAL.md)** | Coleta e conferência no percurso Profissional de paredes, vãos, rebaixos, rodapés e elevações |
| **[PADRAO-CORES-DESENHOS.md](./PADRAO-CORES-DESENHOS.md)** | Ordem do percurso, afastamento de cotas e paleta semântica unificada dos desenhos SVG e das 48 ilustrações do guia |
| **[ORIENTACAO-VISUAL-MEDICOES.md](./ORIENTACAO-VISUAL-MEDICOES.md)** | Cobertura visual das medições, cartões ilustrativos e integração nos aplicativos nativos |
| **[IMPLEMENTACAO-FOTOS-COTADAS.md](./IMPLEMENTACAO-FOTOS-COTADAS.md)** | Matriz de requisitos (`REQ-PHOTO-01`..`REQ-DONE-01`), editor vetorial de cotas e persistência IndexedDB/Mongo |
| **[VALIDACAO-CAMPO-A11Y.md](./VALIDACAO-CAMPO-A11Y.md)** | Checklist humano complementar (leitores de tela NVDA/TalkBack/VoiceOver e ergonomia física em obra) |
| **[../tools/tuya-recon/README.md](../tools/tuya-recon/README.md)** | Protocolo Tuya BLE da trena laser Mileseey D9 Pro (`DP 9 = mm`), pareamento, disparo remoto e operação no PWA e nos apps Tauri v2 |
| **[../AGENTS.md](../AGENTS.md)** | Diretrizes operacionais de validação, ordem estrita de gates, prevenção de contenção de CPU, build e release |

## Notas técnicas e registros de engenharia preservados

| Documento | Escopo |
| --- | --- |
| **[NT-ASB-VALIDACAO-001.md](./NT-ASB-VALIDACAO-001.md)** | Motor metrológico e de validação (`D01`–`D10` e suíte `T01`–`T20` em `test/nt-asb-validacao-001.test.js`) |
| **[NOTA-TECNICA-EVOLUCAO-GEOMETRICA-2026-11-27.md](./NOTA-TECNICA-EVOLUCAO-GEOMETRICA-2026-11-27.md)** | Fonte canônica única (`NT-ASB-GEO-2.0`), portão de aptidão para fabricação, malha 3×3 e validação do caso *Painel TV Suíte* |
| **[NOTA-TECNICA-FOTOS-COTADAS-GROK-IMAGINE.md](./NOTA-TECNICA-FOTOS-COTADAS-GROK-IMAGINE.md)** | Especificação técnica original de fotos cotadas, controle remoto D9 Pro e contratos transacionais |
| **[ENSAIO-D9-XAI-2026-09-13.md](./ENSAIO-D9-XAI-2026-09-13.md)** | Relatório de ensaio físico com hardware real (Mileseey D9 Pro BLE + Grok Imagine xAI) e evidências em `artifacts/ensaio-d9-xai/` |
| **[AVALIACAO-NOTA-LEVANTAMENTO-DIMENSIONAL.md](./AVALIACAO-NOTA-LEVANTAMENTO-DIMENSIONAL.md)** | Avaliação comparativa do protocolo dimensional de alta precisão contra o domínio implementado |
| **[../nota_tecnica_deploy_vps.md](../nota_tecnica_deploy_vps.md)** | Arquitetura de produção e runbook operacional na VPS Linux (`alpine:3.21` + `musl` + Tailscale Serve + canal OTA SHA-256) |
| **[audit/2026-12-04.md](./audit/2026-12-04.md)** | Relatório da auditoria adversarial autônoma full-stack (`AUDIT-01`..`AUDIT-22`), plano de remediação e evidências de smoke real (`v2.2.0`) |
| **[audit/2026-12-07-v2.3.0/07_EXECUTIVE_SUMMARY.md](./audit/2026-12-07-v2.3.0/07_EXECUTIVE_SUMMARY.md)** | Relatório completo (10 entregáveis) da auditoria técnica exaustiva e adversarial sobre a `v2.3.0` (`ASB-2026-R2-01`..`ASB-2026-R2-24`, remediados na `v2.3.1`) |
| `Asbuildo_Nota_Tecnica_Checklist_Adaptativo_Grok_Build_v1.docx` | Documento de referência original do checklist adaptativo por intervenção |

## Como interpretar documentos datados

O comportamento vigente para o usuário está no **? do app**, no [GUIA-DE-CAMPO.md](./GUIA-DE-CAMPO.md), em [CONTRATOS-OPERACIONAIS.md](./CONTRATOS-OPERACIONAIS.md) e em [DOCUMENTACAO.md](./DOCUMENTACAO.md). Notas técnicas e ensaios datados preservam decisões de projeto e evidências físicas da época; relatórios pontuais de auditorias intermediárias já incorporadas ao código e às suítes automatizadas foram removidos da árvore ativa (preservados no histórico Git).

**Pacote para auditoria externa:** `npm run audit:pack` → `dist/audit-bundle-full/` (+ `.zip`). Perfis: `--profile security` | `architecture`.

## Ordem recomendada de validação local

Siga sempre a ordem sequencial definida em [../AGENTS.md](../AGENTS.md) (sem concorrência pesada entre Rust e Node/Playwright):

```powershell
npm run format
npm run pwa:build   # obrigatório se qualquer ativo PWA/UI mudou (regenera sw-precache.js)
npm run check:fast  # pwa:check + eslint + prettier + tsc (@ts-check) + python unittest
npm run test:unit   # suítes rápidas de domínio e contratos Node sem Chromium
```

Se editar `docs/GUIA-DE-CAMPO.md`, regenere sempre o PDF com `npm run gen:guia-campo-pdf`.

Voltar ao [README principal](../README.md).
