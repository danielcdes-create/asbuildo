// @ts-check
/**
 * Catálogos pt-BR / en-US completos (I18N-01).
 * Cobre: chrome, forms, messages, library, privacy, recovery, profiles,
 * glossary, guide e relatório humano. Lexicon NPA/Int/Ext/Lint/Lext preservado.
 */

import { GUIDE_STEPS } from './guide.js';
import { PROFILES, MODULE_DEFS, QTY_UI, COUNTABLE_KINDS } from './profiles.js';
import { MEASURE_ROLES } from './dimensions.js';
import { guideEnFromPt } from './i18n-guide-en.js';
import { systemText } from './uiSystemText.js';

/** @typedef {'pt-BR'|'en-US'} UiLocale */

/** Chaves ausentes observadas em runtime (testável via getMissingI18nKeys). */
const missingI18nKeys = new Set();

/** @returns {string[]} */
export function getMissingI18nKeys() {
  return [...missingI18nKeys].sort();
}

/** Limpa registro de faltantes (testes). */
export function resetMissingI18nKeys() {
  missingI18nKeys.clear();
}

/** Marcador visível quando a chave não existe no catálogo. */
export const I18N_MISSING_PREFIX = '[i18n:';

/**
 * @param {string} key
 * @returns {string}
 */
function formatMissingI18nKey(key) {
  return `${I18N_MISSING_PREFIX}${key}]`;
}

/**
 * @param {string|null|undefined} locale
 * @returns {UiLocale}
 */
export function normalizeUiLocale(locale) {
  return locale === 'en-US' ? 'en-US' : 'pt-BR';
}

/** @type {Record<string, { 'pt-BR': string, 'en-US': string }>} */
const STATIC_STRINGS = {
  'library.newProject.nameRequired': {
    'pt-BR': 'Informe o nome da obra (ex.: Casa Silva).',
    'en-US': 'Enter the property name (e.g. Silva House).',
  },
  'library.newProject.placeholder': { 'pt-BR': 'Ex.: Casa Silva', 'en-US': 'E.g. Silva House' },
  'library.newEnv.placeholder': { 'pt-BR': 'Ex.: Cozinha', 'en-US': 'E.g. Kitchen' },
  'pwa.updateDeferred': {
    'pt-BR': 'Atualização adiada. Salve as coletas e feche os editores em todas as abas.',
    'en-US': 'Update deferred. Save measurements and close editors in every tab.',
  },
  'pwa.preparing': {
    'pt-BR': 'Preparando atualização. A edição está pausada enquanto todas as abas confirmam.',
    'en-US': 'Preparing update. Editing is paused while all tabs confirm.',
  },
  'library.msg.partialMedia': {
    'pt-BR':
      'Cômodo recuperado parcialmente: há arquivos de fotos ausentes ou não verificados. Confira as mídias e tente novamente antes de considerar a recuperação completa.',
    'en-US':
      'Room partially recovered: some photo files are missing or unverified. Check the media and retry before considering recovery complete.',
  },
  'sync.msg.partialMedia': {
    'pt-BR':
      'Sincronização parcial: os dados do cômodo foram tratados, mas ainda há arquivos de fotos pendentes ou não verificados. Confira as mídias e tente novamente.',
    'en-US':
      'Partial sync: room data was processed, but photo files are still pending or unverified. Check the media and retry.',
  },
  'ai.apply.storageFailed': {
    'pt-BR':
      'Não foi possível gravar a sugestão. Nada foi aplicado; a proposta continua disponível para tentar novamente.',
    'en-US':
      'The suggestion could not be saved. Nothing was applied; the proposal remains available to retry.',
  },
  'privacy.clearPartial': {
    'pt-BR':
      'Limpeza incompleta. Foram removidas {keys} chaves e {caches} caches, mas alguns dados permanecem. A biblioteca foi conferida com os dados retidos; rascunhos apagados não foram regravados. Tente novamente antes de considerar a exclusão concluída.',
    'en-US':
      'Cleanup is incomplete. {keys} keys and {caches} caches were removed, but some data remains. The library was reconciled with retained data; deleted drafts were not rewritten. Retry before considering deletion complete.',
  },
  'library.msg.saveFailed': {
    'pt-BR':
      'Não foi possível gravar a mudança de obra. O vínculo anterior foi mantido; tente novamente.',
    'en-US': 'The work-site change could not be saved. The previous link was kept; retry.',
  },
  'review.description': { 'pt-BR': 'Descrição:', 'en-US': 'Description:' },
  'review.pendencies': { 'pt-BR': 'Pendências', 'en-US': 'Pending items' },
  'review.newRevision': { 'pt-BR': 'Nova versão do levantamento', 'en-US': 'New survey revision' },
  'review.criteria': {
    'pt-BR': 'Critérios de coleta e verificação',
    'en-US': 'Acquisition and verification criteria',
  },
  'review.acquisition': {
    'pt-BR': 'Coleta: tolerância de {tol} mm ({instrument}).',
    'en-US': 'Acquisition: tolerance {tol} mm ({instrument}).',
  },
  'review.legacyCriterion': {
    'pt-BR': 'Verificação técnica: critério legado de {tol} mm; não é tolerância universal.',
    'en-US':
      'Technical verification: legacy criterion {tol} mm; this is not a universal tolerance.',
  },
  'review.repeatFail': {
    'pt-BR':
      'Spread {spread} mm — recolete entre os mesmos pontos ou revise uma exceção com restrição. A aceitação da coleta não aprova a verificação técnica.',
    'en-US':
      'Spread {spread} mm — repeat between the same points or review a restricted exception. Accepted acquisition does not approve technical verification.',
  },
  'review.repeatPass': {
    'pt-BR': 'Spread {spread} mm dentro do critério de repetição.',
    'en-US': 'Spread {spread} mm within the repeat criterion.',
  },
  'review.repeatInsufficient': {
    'pt-BR': 'Dados insuficientes para verificar a repetição.',
    'en-US': 'Insufficient data to verify repetition.',
  },
  'review.emptyCollection': {
    'pt-BR': 'Nenhuma medida coletada — adicione os pontos ou paredes antes da revisão final.',
    'en-US': 'No measurements collected — add points or walls before final review.',
  },
  'review.completeCollection': {
    'pt-BR': 'Nenhuma pendência — coleta completa para exportação final.',
    'en-US': 'No pending items — acquisition complete for final export.',
  },
  'review.pendingCount': { 'pt-BR': '{count} pendências', 'en-US': '{count} pending items' },
  'review.pendingCountOne': { 'pt-BR': '{count} pendência', 'en-US': '{count} pending item' },
  'review.seeAllPending': {
    'pt-BR': 'Ver todas as {count} pendências ↓',
    'en-US': 'See all {count} pending items ↓',
  },
  'review.surveyorMissing': {
    'pt-BR': 'Responsável vazio — preencha “Seu nome” no Escopo para conferência entre visitas.',
    'en-US': 'Surveyor missing — fill in “Your name” in Scope for comparison between visits.',
  },
  'review.backupReminder': {
    'pt-BR':
      'Seus {count} ambientes existem só neste navegador — limpar os dados do site os apaga. Baixe um backup em Ajustes → Central de recuperação.',
    'en-US':
      'Your {count} rooms exist only in this browser — clearing site data deletes them. Download a backup in Settings → Recovery center.',
  },
  'badge.intake': { 'pt-BR': '1 · Escopo', 'en-US': '1 · Scope' },
  'badge.guide': { 'pt-BR': '2 · Medir', 'en-US': '2 · Measure' },
  'badge.review': { 'pt-BR': '3 · Revisar', 'en-US': '3 · Review' },
  'heading.home': { 'pt-BR': 'Obras e cômodos', 'en-US': 'Properties and rooms' },
  'heading.intake': { 'pt-BR': '1 · Escopo', 'en-US': '1 · Scope' },
  'heading.guide': { 'pt-BR': '2 · Medir', 'en-US': '2 · Measure' },
  'heading.review': { 'pt-BR': '3 · Revisar', 'en-US': '3 · Review' },
  // Achado médio #10 da auditoria 2026-07-25: a maior parte do texto
  // estático (títulos de seção, cabeçalhos de tabela) não tinha hook
  // data-i18n; trocar para en-US só traduzia um subconjunto pequeno.
  'heading.intake.aiScope': {
    'pt-BR': 'Sugestões pelas fotos (opcional)',
    'en-US': 'Suggestions from photos (optional)',
  },
  'heading.intake.scopeModules': {
    'pt-BR': 'Organizar a coleta',
    'en-US': 'Plan the survey',
  },
  'heading.intake.settings': {
    'pt-BR': 'Configurações de medidas (SI / ABNT)',
    'en-US': 'Measurement settings (SI / ABNT)',
  },
  'heading.review.checklist': {
    'pt-BR': 'O que falta (checklist)',
    'en-US': 'What’s missing (checklist)',
  },
  'heading.review.table': {
    'pt-BR': 'Tabela de medidas (as-built + seguro)',
    'en-US': 'Measurement table (as-built + safe)',
  },
  'heading.intake.surveyDocument': {
    'pt-BR': 'Documento do levantamento',
    'en-US': 'Survey document',
  },
  'heading.review.tradeCompleteness': {
    'pt-BR': 'O que falta para planejar (ofício)',
    'en-US': 'What’s missing for planning (trade)',
  },
  'heading.review.interferences': { 'pt-BR': 'Interferências', 'en-US': 'Interferences' },
  'heading.review.openingSquare': { 'pt-BR': 'Esquadro dos vãos', 'en-US': 'Opening square-proof' },
  'help.openingSquare': {
    'pt-BR': 'Ajuda: Esquadro dos vãos',
    'en-US': 'Help: Opening square-proof',
  },
  'table.openingSquare.opening': { 'pt-BR': 'Vão', 'en-US': 'Opening' },
  'table.openingSquare.d1': { 'pt-BR': 'Diagonal 1', 'en-US': 'Diagonal 1' },
  'table.openingSquare.d2': { 'pt-BR': 'Diagonal 2', 'en-US': 'Diagonal 2' },
  'table.openingSquare.spread': { 'pt-BR': 'Δ', 'en-US': 'Δ' },
  'table.openingSquare.square': { 'pt-BR': 'Esquadro', 'en-US': 'Square' },
  'openingSquare.empty': {
    'pt-BR':
      'Nenhuma prova de esquadro de vão ainda (opcional no guia: diagonal 1 e 2 da porta/janela/corrida).',
    'en-US':
      'No opening square-proof yet (optional in the guide: door/window/cabinet-run diagonals 1 and 2).',
  },
  'openingSquare.ok': { 'pt-BR': 'OK', 'en-US': 'OK' },
  'openingSquare.warn': { 'pt-BR': 'fora', 'en-US': 'out' },
  'openingSquare.partial': { 'pt-BR': 'incompleto', 'en-US': 'incomplete' },
  'help.surveyDocument': {
    'pt-BR': 'Ajuda: Documento do levantamento',
    'en-US': 'Help: Survey document',
  },
  'help.tradeCompleteness': {
    'pt-BR': 'Ajuda: Completude de ofício',
    'en-US': 'Help: Trade completeness',
  },
  'heading.review.photoEvidence': {
    'pt-BR': 'Cobertura fotográfica',
    'en-US': 'Photo coverage',
  },
  'help.photoEvidence': {
    'pt-BR': 'Ajuda: Cobertura fotográfica',
    'en-US': 'Help: Photo coverage',
  },
  'help.laserRemote': {
    'pt-BR': 'Ajuda: Medir com a trena pelo app',
    'en-US': 'Help: Measure with the laser meter in the app',
  },
  'help.unmeasuredReason': {
    'pt-BR': 'Ajuda: Documentar restrição',
    'en-US': 'Help: Document restriction',
  },
  'help.sinkEvidence': {
    'pt-BR': 'Ajuda: Referência de evidência',
    'en-US': 'Help: Evidence reference',
  },
  'photoEvidence.info': {
    'pt-BR':
      'Confere se restrições e etapas importantes têm vistas vinculadas. É uma lista de evidências para revisão: fotos e cotas visuais não validam nem substituem as três leituras de campo. Toque numa linha para voltar à etapa.',
    'en-US':
      'Checks whether restrictions and important steps have linked views. This is an evidence review: photos and visual dimensions do not validate or replace the three field readings. Select a row to return to that step.',
  },
  'table.interference.type': { 'pt-BR': 'Tipo', 'en-US': 'Type' },
  'table.interference.wall': { 'pt-BR': 'Parede', 'en-US': 'Wall' },
  'table.interference.asBuilt': { 'pt-BR': 'As-built', 'en-US': 'As-built' },
  'table.interference.photos': { 'pt-BR': 'Fotos', 'en-US': 'Photos' },
  'heading.review.elements': {
    'pt-BR': 'Elementos (L × P × A)',
    'en-US': 'Elements (W × D × H)',
  },
  'heading.review.audit': { 'pt-BR': 'Auditoria da sessão', 'en-US': 'Session audit' },
  'heading.review.floorPlan': {
    'pt-BR': 'Planta 2D à escala (gerada do as-built)',
    'en-US': '2D scaled floor plan (generated from as-built)',
  },
  'heading.review.frontElevation': {
    'pt-BR': 'Vista frontal de elevação',
    'en-US': 'Front elevation view',
  },
  'heading.review.profileElevation': {
    'pt-BR': 'Vista de perfil de elevação',
    'en-US': 'Profile elevation view',
  },
  'heading.review.interventions': {
    'pt-BR': 'Intervenções (armário, rebaixo, cortina)',
    'en-US': 'Interventions (cabinet, ceiling drop, curtain)',
  },
  'heading.review.spatialLayout': {
    'pt-BR': 'Área do cômodo, trecho e forro',
    'en-US': 'Room area, wall run and ceiling panel',
  },
  'review.group.check': { 'pt-BR': 'Conferência', 'en-US': 'Check' },
  'review.group.drawings': { 'pt-BR': 'Desenhos', 'en-US': 'Drawings' },
  'review.group.measures': { 'pt-BR': 'Medidas', 'en-US': 'Measurements' },
  'review.group.export': { 'pt-BR': 'Exportar', 'en-US': 'Export' },
  'heading.review.floorLevel': {
    'pt-BR': 'Desnível de piso (se o chão “anda”)',
    'en-US': 'Floor levelness (if the floor “moves”)',
  },
  'heading.review.wallPlumb': {
    'pt-BR': 'Prumo da parede (se a parede “cai”)',
    'en-US': 'Wall plumb (if the wall “leans”)',
  },
  'heading.review.ceilingSlope': {
    'pt-BR': 'Inclinação do pé-direito',
    'en-US': 'Ceiling height slope',
  },
  'heading.review.sessionFile': { 'pt-BR': 'Arquivo de sessão', 'en-US': 'Session file' },
  'heading.review.export': {
    'pt-BR': 'Exportação avançada (CAD/BIM/CSV)',
    'en-US': 'Advanced export (CAD/BIM/CSV)',
  },
  'table.review.pointLabel': { 'pt-BR': 'Ponto / rótulo', 'en-US': 'Point / label' },
  'table.review.design': { 'pt-BR': 'Projeto', 'en-US': 'Design' },
  'table.review.asBuilt': { 'pt-BR': 'As-built', 'en-US': 'As-built' },
  'table.review.delta': { 'pt-BR': 'Δ', 'en-US': 'Δ' },
  'table.review.readings': { 'pt-BR': 'Leituras (1·2·3)', 'en-US': 'Readings (1·2·3)' },
  'table.review.spread': { 'pt-BR': 'Spread', 'en-US': 'Spread' },
  'table.review.safe': { 'pt-BR': 'Seguro (mín)', 'en-US': 'Safe (min)' },
  'table.review.stats': { 'pt-BR': 'Média · mín–máx', 'en-US': 'Mean · min–max' },
  'table.review.instrument': { 'pt-BR': 'Instrumento', 'en-US': 'Instrument' },
  'table.review.status': { 'pt-BR': 'Status', 'en-US': 'Status' },
  'chrome.multiTabDismiss': { 'pt-BR': 'Entendi', 'en-US': 'Got it' },
  'chrome.pwaUpdateText': {
    'pt-BR': 'Uma versão nova do Asbuildo está pronta.',
    'en-US': 'A new version of Asbuildo is ready.',
  },
  'chrome.pwaUpdateApply': { 'pt-BR': 'Atualizar agora', 'en-US': 'Update now' },
  'label.photos': {
    'pt-BR': 'Fotos amplas do local (obrigatório · até 5)',
    'en-US': 'Wide room photos (required · up to 5)',
  },
  'label.description': {
    'pt-BR': 'Notas do local (opcional)',
    'en-US': 'Room description / notes (optional)',
  },
  'form.placeholder.description': {
    'pt-BR': 'Ex.: Sala retangular com 1 porta e 2 janelas; ou cozinha com bancada e geladeira…',
    'en-US': 'E.g. Rectangular room with 1 door and 2 windows; or kitchen with counter and fridge…',
  },
  'form.placeholder.surveyor': {
    'pt-BR': 'Quem está medindo',
    'en-US': 'Who is surveying',
  },
  'form.label.profile': { 'pt-BR': 'Perfil do ambiente', 'en-US': 'Room profile' },
  'form.label.surveyor': { 'pt-BR': 'Seu nome (opcional)', 'en-US': 'Your name (optional)' },
  'form.label.importMode': { 'pt-BR': 'Modo da importação', 'en-US': 'Import mode' },
  'form.label.modules': { 'pt-BR': 'Módulos de medição', 'en-US': 'Measurement modules' },
  'form.label.scopeHeading': {
    'pt-BR': 'O que existe neste cômodo? (perfil + módulos)',
    'en-US': 'What is in this room? (profile + modules)',
  },
  'form.label.settings': {
    'pt-BR': 'Configurações de medidas (SI / ABNT)',
    'en-US': 'Measurement settings (SI / ABNT)',
  },
  'form.btn.continueGuide': {
    'pt-BR': 'Continuar a medir',
    'en-US': 'Continue measuring',
  },
  'scope.author.kicker': { 'pt-BR': 'Responsável', 'en-US': 'Surveyor' },
  'scope.author.unknown': {
    'pt-BR': 'Responsável não informado',
    'en-US': 'Surveyor not set',
  },
  'scope.level.work': { 'pt-BR': 'Obra', 'en-US': 'Work' },
  'scope.level.extent': { 'pt-BR': 'Abrangência', 'en-US': 'Extent' },
  'scope.level.strategy': { 'pt-BR': 'Estratégia', 'en-US': 'Strategy' },
  'scope.extent.room': { 'pt-BR': 'Cômodo isolado', 'en-US': 'Single room' },
  'scope.extent.work': { 'pt-BR': 'Imóvel inteiro', 'en-US': 'Whole property' },
  'scope.focus.wall': { 'pt-BR': 'Parede ou trecho', 'en-US': 'Single wall' },
  'scope.focus.perimeter': {
    'pt-BR': 'Perímetro completo (360°)',
    'en-US': 'Full perimeter (360°)',
  },
  'scope.focus.niche': { 'pt-BR': 'Nicho para guarda-roupa', 'en-US': 'Wardrobe niche' },
  'scope.group.queue': {
    'pt-BR': 'Fila de ambientes isolados',
    'en-US': 'Separate-room queue',
  },
  'scope.group.plan': { 'pt-BR': 'Planta baixa contínua', 'en-US': 'Continuous floor plan' },
  'scope.adjust': { 'pt-BR': 'Ajustar depois', 'en-US': 'Adjust later' },
  'scope.photo.camera': { 'pt-BR': 'Tirar foto', 'en-US': 'Take photo' },
  'scope.checklist.lead': {
    'pt-BR': 'Fila desta obra. Cada cômodo continua separado; nada é mesclado nem apagado.',
    'en-US': 'Queue for this work. Each room stays separate; nothing is merged or deleted.',
  },
  'scope.checklist.unnamed': { 'pt-BR': 'Este cômodo', 'en-US': 'This room' },
  'form.btn.backIntake': { 'pt-BR': '←\u00A0Voltar ao início', 'en-US': '←\u00A0Back to start' },
  'form.btn.backGuide': { 'pt-BR': 'Voltar ao guia', 'en-US': 'Back to guide' },
  'form.btn.newEnvironment': { 'pt-BR': 'Novo cômodo', 'en-US': 'New room' },
  'form.btn.newEnvironmentReview': { 'pt-BR': 'Novo ambiente', 'en-US': 'New environment' },
  'form.importMode.new': {
    'pt-BR': 'Criar um ambiente novo',
    'en-US': 'Create a new environment',
  },
  'form.importMode.replace': {
    'pt-BR': 'Substituir o ambiente aberto do mesmo ID (sem merge)',
    'en-US': 'Replace open environment with same ID (no merge)',
  },
  'form.importMode.merge': {
    'pt-BR': 'Mesclar no ambiente aberto (mostrar resumo)',
    'en-US': 'Merge into open environment (show summary)',
  },
  'ai.cta': {
    'pt-BR': 'Analisar fotos e gerar sugestão',
    'en-US': 'Analyze photos and generate suggestion',
  },
  'ai.reapply': {
    'pt-BR': 'Revisar sugestões',
    'en-US': 'Review suggestions',
  },
  'ai.status.unreachable': {
    'pt-BR':
      'Servidor de IA não alcançado. Use npm start ou start-asbuildo.bat (lê asbuildo/.env). Módulos manuais OK.',
    'en-US':
      'AI server unreachable. Run npm start or start-asbuildo.bat (reads asbuildo/.env). Manual modules OK.',
  },
  'ai.status.lanBlocked': {
    'pt-BR':
      'Assistente de IA não alcançável a partir deste dispositivo. Ative ASBUILDO_ALLOW_LAN=1 no computador que roda "npm start" e conecte-se pela mesma rede local, ou preencha escopo e módulos manualmente aqui.',
    'en-US':
      'AI assistant not reachable from this device. Enable ASBUILDO_ALLOW_LAN=1 on the computer running "npm start" and connect over the same local network, or fill scope and modules manually here.',
  },
  'ai.status.noKey': {
    'pt-BR': 'API IA sem chave. Crie asbuildo/.env a partir de .env.example. Módulos manuais OK.',
    'en-US': 'AI API key missing. Create asbuildo/.env from .env.example. Manual modules OK.',
  },
  'ai.status.ready': { 'pt-BR': 'IA pronta', 'en-US': 'AI ready' },
  'ai.privacy.consentOn': {
    'pt-BR':
      'Consentimento ativo: fotos podem ser enviadas à xAI somente quando você iniciar uma análise.',
    'en-US': 'Consent active: photos may be sent to xAI only when you start an analysis.',
  },
  'ai.privacy.consentOff': {
    'pt-BR': 'Consentimento não concedido: nenhuma foto pode ser enviada à xAI.',
    'en-US': 'Consent not granted: no photos can be sent to xAI.',
  },
  'ai.apply.needConfirm': {
    'pt-BR':
      'A sugestão não foi aplicada: confirme o resumo do diff pelo botão “Aplicar sugestão”.',
    'en-US':
      'Suggestion was not applied: confirm the diff summary with the “Apply suggestion” button.',
  },
  'ai.apply.none': {
    'pt-BR': 'Nenhuma sugestão para aplicar. Rode a análise primeiro.',
    'en-US': 'No suggestion to apply. Run the analysis first.',
  },
  'ai.apply.nonePending': {
    'pt-BR': 'Nenhuma sugestão pendente.',
    'en-US': 'No pending suggestion.',
  },
  'ai.apply.kept': {
    'pt-BR': 'Sugestão mantida, mas não aplicada.',
    'en-US': 'Suggestion kept, but not applied.',
  },
  'ai.apply.done': {
    'pt-BR':
      'Sugestão aplicada após confirmação. {diff} Você ainda pode ligar/desligar módulos manualmente.',
    'en-US': 'Suggestion applied after confirmation. {diff} You can still toggle modules manually.',
  },
  'ai.apply.summaryHeader': {
    'pt-BR': 'Aplicado ao escopo:',
    'en-US': 'Applied to scope:',
  },
  'ai.apply.confirm': {
    'pt-BR':
      'APLICAR SUGESTÃO DA IA?\n\n{diff}\n\nIsso altera módulos/quantidades do guia e pode preencher a descrição se ela estiver vazia. Nenhuma cota em mm será criada.',
    'en-US':
      'APPLY AI SUGGESTION?\n\n{diff}\n\nThis changes guide modules/quantities and may fill the description if it is empty. No mm dimensions will be created.',
  },
  'ai.consent.dialog': {
    'pt-BR':
      'CONSENTIMENTO PARA IA\n\nPara analisar, o Asbuildo enviará as fotos selecionadas à xAI. As imagens sairão deste dispositivo e serão processadas pelo provedor externo.\n\nA análise apenas gera uma sugestão; módulos e quantidades só mudam após outra confirmação.\n\nVocê autoriza este envio? O consentimento fica salvo localmente e pode ser revogado na Central de privacidade.',
    'en-US':
      'AI CONSENT\n\nTo analyze, Asbuildo will send the selected photos to xAI. Images will leave this device and be processed by the external provider.\n\nAnalysis only produces a suggestion; modules and quantities change only after another confirmation.\n\nDo you authorize this transfer? Consent is stored locally and can be revoked in the Privacy center.',
  },
  'ai.status.offline': {
    'pt-BR': 'Modo offline — o escopo manual continua disponível. Fotos: {n}/{max}.',
    'en-US': 'Offline mode — manual scope remains available. Photos: {n}/{max}.',
  },
  'ai.pipeline.httpFail': {
    'pt-BR': 'Falha IA HTTP {status}',
    'en-US': 'AI HTTP failure {status}',
  },
  'ai.pipeline.sketchesKept': {
    'pt-BR': ' · {n} croqui(s) Imagine já salvos — clique nas miniaturas para abrir.',
    'en-US': ' · {n} Imagine sketch(es) already saved — click thumbnails to open.',
  },
  'ai.pipeline.photosAnalyzed': {
    'pt-BR': 'Fotos analisadas: {n} (Imagine por foto + visão conjunta, ordem anti-horária).',
    'en-US': 'Photos analyzed: {n} (Imagine per photo + joint view, counterclockwise order).',
  },
  'ai.pipeline.sketchesSaved': {
    'pt-BR': 'Croquis salvos: {n} — clique em qualquer miniatura para abrir.',
    'en-US': 'Sketches saved: {n} — click any thumbnail to open.',
  },
  'ai.pipeline.noSketch': {
    'pt-BR': 'Nenhum croqui data URL retornado (veja status da API).',
    'en-US': 'No sketch data URL returned (see API status).',
  },
  'ai.pipeline.confidence': {
    'pt-BR': 'Confiança: {pct}%',
    'en-US': 'Confidence: {pct}%',
  },
  'ai.pipeline.omit': {
    'pt-BR': 'Sugerido desligar: {list}',
    'en-US': 'Suggested off: {list}',
  },
  'ai.pipeline.present': {
    'pt-BR': 'Presentes: {list}',
    'en-US': 'Present: {list}',
  },
  'ai.pipeline.notAppliedYet': {
    'pt-BR': 'Sugestão ainda NÃO aplicada:',
    'en-US': 'Suggestion NOT applied yet:',
  },
  'ai.pipeline.reviewDiff': {
    'pt-BR':
      'Confira o diff e clique em “Aplicar sugestão” para confirmar. A análise automática nunca altera módulos ou quantidades.',
    'en-US':
      'Review the diff and click “Apply suggestion” to confirm. Automatic analysis never changes modules or quantities.',
  },
  'ai.pipeline.doneStatus': {
    'pt-BR':
      'Análise concluída ({n} foto(s)). Nenhuma mudança foi aplicada; confira o diff e confirme pelo botão.',
    'en-US':
      'Analysis complete ({n} photo(s)). No changes were applied; review the diff and confirm with the button.',
  },
  'ai.pipeline.failManual': {
    'pt-BR': 'Falha no pipeline IA. Continue com perfil/módulos manuais.',
    'en-US': 'AI pipeline failed. Continue with manual profile/modules.',
  },
  'ai.pipeline.sessionSwitched': {
    'pt-BR': 'Análise ignorada: o cômodo mudou enquanto a IA rodava.',
    'en-US': 'Analysis ignored: the room changed while AI was running.',
  },
  'photo.persist.fail': {
    'pt-BR': 'Falha ao gravar a foto no navegador.',
    'en-US': 'Failed to save the photo in the browser.',
  },
  'photo.persist.stripped': {
    'pt-BR':
      'Medidas salvas, mas a foto não coube no armazenamento do navegador (removida). Baixe o arquivo de sessão e limpe ambientes antigos.',
    'en-US':
      'Measures saved, but the photo did not fit in browser storage (removed). Download the session file and clear old environments.',
  },
  'photo.persist.ok': {
    'pt-BR': 'Foto registrada (otimizada para o navegador).',
    'en-US': 'Photo saved (optimized for the browser).',
  },
  'ai.pipeline.running': {
    'pt-BR': 'Analisando fotos…',
    'en-US': 'Analyzing photos…',
  },
  'ai.pipeline.noPhotos': {
    'pt-BR': 'Insira 1 a 5 fotos amplas (anti-horário desde a entrada) antes de analisar.',
    'en-US': 'Add 1 to 5 wide photos (counterclockwise from the entry) before analyzing.',
  },
  'ai.pipeline.consent': {
    'pt-BR': 'Análise bloqueada: autorize o envio de fotos à xAI na Central de privacidade.',
    'en-US': 'Analysis blocked: authorize sending photos to xAI in the Privacy center.',
  },
  'ai.pipeline.queuedOffline': {
    'pt-BR': 'Sem rede — a análise entra na fila e roda sozinha assim que a conexão voltar.',
    'en-US': 'Offline — analysis is queued and runs on its own once the connection returns.',
  },
  'ai.pipeline.fail': {
    'pt-BR': 'Falha no pipeline IA.',
    'en-US': 'AI pipeline failed.',
  },
  'ai.photo.optimizing': {
    'pt-BR': 'Otimizando foto(s)…',
    'en-US': 'Optimizing photo(s)…',
  },
  'ai.photo.limit': {
    'pt-BR': 'Limite de {max} fotos amplas. Remova uma para adicionar outra.',
    'en-US': 'Limit of {max} wide photos. Remove one to add another.',
  },
  'ai.photo.fail': { 'pt-BR': 'Falha na foto', 'en-US': 'Photo failed' },
  'ai.photo.attachFail': {
    'pt-BR': 'Não foi possível anexar.',
    'en-US': 'Could not attach.',
  },
  'ai.photo.saved': {
    'pt-BR':
      '{added} foto(s) ampla(s) salva(s) ({count}/{max}). Ordem = anti-horário desde a entrada.',
    'en-US':
      '{added} wide photo(s) saved ({count}/{max}). Order = counterclockwise from the entry.',
  },
  'ai.photo.autoRunning': {
    'pt-BR': ' · Auto-IA: rodando Imagine → análise…',
    'en-US': ' · Auto-AI: running Imagine → analysis…',
  },
  'privacy.clearConfirm': {
    'pt-BR':
      'LIMPAR TODOS OS DADOS DO ASBUILDO?\n\nIsso remove ambientes, fotos, medidas, preferências, consentimento de IA e caches offline deste navegador. A ação não pode ser desfeita. Baixe antes um arquivo de sessão se precisar de backup.\n\nPara confirmar, digite ASBUILDO abaixo:',
    'en-US':
      'CLEAR ALL ASBUILDO DATA?\n\nThis removes environments, photos, measures, preferences, AI consent and offline caches from this browser. This cannot be undone. Download a session file first if you need a backup.\n\nTo confirm, type ASBUILDO below:',
  },
  'privacy.clearConfirm.mismatch': {
    'pt-BR': 'Digite exatamente ASBUILDO (maiúsculas) para confirmar. Nada foi apagado.',
    'en-US': 'Type ASBUILDO exactly (uppercase) to confirm. Nothing was deleted.',
  },
  'privacy.clearDone': {
    'pt-BR': 'Limpeza concluída: {keys} chave(s) e {caches} cache(s) removidos.',
    'en-US': 'Cleanup complete: {keys} key(s) and {caches} cache(s) removed.',
  },
  'review.desc': { 'pt-BR': 'Descrição:', 'en-US': 'Description:' },
  'library.heading': { 'pt-BR': 'Biblioteca de ambientes', 'en-US': 'Environment library' },
  'library.meta.empty': {
    'pt-BR': 'Nenhum ambiente salvo ainda — o atual será gravado ao medir ou ao avançar.',
    'en-US': 'No saved environments yet — the current one is saved when you measure or continue.',
  },
  'library.emptyList': {
    'pt-BR': 'Biblioteca vazia. Comece um levantamento; ele fica salvo ao fechar o browser.',
    'en-US': 'Empty library. Start a survey; it is saved when you close the browser.',
  },
  'library.importSession': { 'pt-BR': 'Importar arquivo…', 'en-US': 'Import file…' },
  'library.downloadNoMedia': {
    'pt-BR': 'Baixar sessão sem mídia (padrão)',
    'en-US': 'Download session without media (default)',
  },
  'library.downloadWithMedia': {
    'pt-BR': 'Baixar sessão com mídia…',
    'en-US': 'Download session with media…',
  },
  'library.stage.intake': { 'pt-BR': 'início', 'en-US': 'start' },
  'library.stage.guide': { 'pt-BR': 'medindo', 'en-US': 'measuring' },
  'library.stage.review': { 'pt-BR': 'revisão', 'en-US': 'review' },
  'library.badge.active': { 'pt-BR': 'Ativo', 'en-US': 'Active' },
  'library.btn.open': { 'pt-BR': 'Abrir', 'en-US': 'Open' },
  'library.btn.continue': { 'pt-BR': 'Continuar', 'en-US': 'Continue' },
  'library.btn.moreActionsAria': {
    'pt-BR': 'Mais ações para {title}',
    'en-US': 'More actions for {title}',
  },
  'library.meta.count': {
    'pt-BR': '{count} ambiente(s) neste navegador · ativo: {title}',
    'en-US': '{count} environment(s) in this browser · active: {title}',
  },
  'library.btn.openAria': {
    'pt-BR': 'Abrir ambiente {title}',
    'en-US': 'Open room {title}',
  },
  'library.btn.renameAria': {
    'pt-BR': 'Renomear na lista',
    'en-US': 'Rename room',
  },
  'library.btn.deleteAria': {
    'pt-BR': 'Apagar ambiente da biblioteca',
    'en-US': 'Delete room',
  },
  'library.prompt.rename': {
    'pt-BR': 'Nome do ambiente (só na lista):',
    'en-US': 'Environment name (list only):',
  },
  'library.confirm.delete': {
    'pt-BR':
      'Apagar “{title}” deste navegador?\nBaixe o arquivo de sessão antes se quiser guardar.',
    'en-US':
      'Delete “{title}” from this browser?\nDownload the session file first if you want to keep it.',
  },
  'library.confirm.deleteSnapshot': {
    'pt-BR': 'Apagar este snapshot da Central de recuperação?',
    'en-US': 'Delete this snapshot from the Recovery center?',
  },
  'library.confirm.downloadMedia': {
    'pt-BR':
      'Incluir fotos e croquis no arquivo de sessão?\n\nA mídia pode conter dados pessoais e aumenta bastante o arquivo. Escolha OK somente se precisa desse backup completo.',
    'en-US':
      'Include photos and sketches in the session file?\n\nMedia may contain personal data and greatly increases file size. Choose OK only if you need a full backup.',
  },
  'library.confirm.newEnv': {
    'pt-BR':
      'Criar um NOVO ambiente?\n\nO ambiente atual permanece na biblioteca deste navegador.\nUse “Apagar” na lista se quiser removê-lo.\n\nUm snapshot leve (sem fotos) é guardado para recuperação.',
    'en-US':
      'Create a NEW environment?\n\nThe current one stays in this browser’s library.\nUse “Delete” in the list if you want to remove it.\n\nA light snapshot (no photos) is kept for recovery.',
  },
  'library.msg.opened': {
    'pt-BR': 'Ambiente aberto: {title}',
    'en-US': 'Environment opened: {title}',
  },
  'library.msg.snapshotRestored': {
    'pt-BR': 'Snapshot restaurado como novo ambiente: {title}',
    'en-US': 'Snapshot restored as a new environment: {title}',
  },
  'library.msg.importFail': {
    'pt-BR': 'Falha ao importar.',
    'en-US': 'Import failed.',
  },
  'library.msg.importMerge': {
    'pt-BR': 'Arquivo mesclado no ambiente aberto. {summary}',
    'en-US': 'File merged into the open environment. {summary}',
  },
  'library.msg.importReplace': {
    'pt-BR': 'Ambiente substituído fielmente, sem merge. {summary}',
    'en-US': 'Environment replaced faithfully, without merge. {summary}',
  },
  'library.msg.importNew': {
    'pt-BR': 'Arquivo importado como NOVO ambiente, com ID novo; o original foi preservado.',
    'en-US': 'File imported as a NEW environment with a new ID; the original was preserved.',
  },
  'library.msg.downloadedMedia': {
    'pt-BR': 'Arquivo de sessão baixado com mídia após confirmação explícita.',
    'en-US': 'Session file downloaded with media after explicit confirmation.',
  },
  'library.msg.downloadedSafe': {
    'pt-BR': 'Arquivo de sessão baixado sem mídia (padrão seguro).',
    'en-US': 'Session file downloaded without media (safe default).',
  },
  'library.msg.downloadFail': {
    'pt-BR': 'Falha ao baixar.',
    'en-US': 'Download failed.',
  },
  'library.msg.deleteSnapshotFail': {
    'pt-BR': 'Falha ao apagar snapshot.',
    'en-US': 'Failed to delete snapshot.',
  },
  'library.project.none': {
    'pt-BR': 'Sem projeto',
    'en-US': 'No project',
  },
  'library.project.count': {
    'pt-BR': '{count} ambiente(s)',
    'en-US': '{count} environment(s)',
  },
  'library.btn.moveProject': {
    'pt-BR': 'Mover para outra obra…',
    'en-US': 'Move to another property…',
  },
  'library.btn.moveProjectAria': {
    'pt-BR': 'Mover cômodo para outra obra',
    'en-US': 'Move room to another property',
  },
  'aria.homeBreadcrumb': {
    'pt-BR': 'Caminho da hierarquia',
    'en-US': 'Hierarchy breadcrumb',
  },
  'aria.scopeContextSummary': {
    'pt-BR': 'Contexto do levantamento atual',
    'en-US': 'Current survey context',
  },
  'aria.homeSyncIndicator': {
    'pt-BR': 'Estado da sincronização',
    'en-US': 'Sync status',
  },
  'settings.syncHeading': {
    'pt-BR': 'Sincronização (Atlas / Rede)',
    'en-US': 'Synchronization (Atlas / Network)',
  },
  'library.btn.newProject': {
    'pt-BR': 'Nova obra',
    'en-US': 'New property',
  },
  'library.btn.renameProject': {
    'pt-BR': 'Renomear obra',
    'en-US': 'Rename property',
  },
  'library.btn.renameProjectAria': {
    'pt-BR': 'Renomear obra {name}',
    'en-US': 'Rename property {name}',
  },
  'library.btn.exportProject': {
    'pt-BR': 'Exportar obra',
    'en-US': 'Export property',
  },
  'library.btn.exportProjectAria': {
    'pt-BR': 'Exportar relatório consolidado da obra {name}',
    'en-US': 'Export consolidated report for property {name}',
  },
  'library.prompt.newProject': {
    'pt-BR': 'Nome da nova obra:',
    'en-US': 'New property name:',
  },
  'library.prompt.renameProject': {
    'pt-BR': 'Novo nome da obra (atualiza todos os cômodos vinculados):',
    'en-US': 'New property name (updates all linked rooms):',
  },
  'library.prompt.moveProject': {
    'pt-BR':
      'Mover para qual obra?\n\nDigite o número da opção:\n{options}\n\n0 = Avulso (sem obra)\nN = Nova obra',
    'en-US':
      'Move to which property?\n\nEnter the option number:\n{options}\n\n0 = Ungrouped (no property)\nN = New property',
  },
  'library.msg.movedProject': {
    'pt-BR': 'Cômodo movido para a obra “{name}”.',
    'en-US': 'Room moved to property “{name}”.',
  },
  'library.msg.clearedProject': {
    'pt-BR': 'Cômodo movido para Avulsos (sem obra).',
    'en-US': 'Room moved to Ungrouped (no property).',
  },
  'library.msg.projectRenamed': {
    'pt-BR': 'Obra renomeada para “{name}” ({count} cômodo(s)).',
    'en-US': 'Property renamed to “{name}” ({count} room(s)).',
  },
  'library.msg.projectExportOk': {
    'pt-BR': 'Relatório consolidado da obra “{name}” baixado ({count} cômodo(s)).',
    'en-US': 'Consolidated property report “{name}” downloaded ({count} room(s)).',
  },
  'library.msg.projectExportFail': {
    'pt-BR': 'Falha ao exportar a obra.',
    'en-US': 'Failed to export the property.',
  },
  'library.msg.projectExportEmpty': {
    'pt-BR': 'Nenhum cômodo legível nesta obra para exportar.',
    'en-US': 'No readable rooms in this property to export.',
  },
  'guide.final.absentTitle': {
    'pt-BR': 'N/A — elemento ausente',
    'en-US': 'N/A — element absent',
  },
  'guide.final.absentBody': {
    'pt-BR':
      'Não há valor numérico (e não se inventa zero). Use as notas para dizer em quais paredes/trechos isso vale.',
    'en-US':
      'There is no numeric value (and zero is not invented). Use notes to say which walls/spans this applies to.',
  },
  'guide.final.notes': { 'pt-BR': 'Notas:', 'en-US': 'Notes:' },
  'guide.final.recollectTitle': {
    'pt-BR': '⚠ Recoleta necessária',
    'en-US': '⚠ Re-measure required',
  },
  'guide.final.recollectBody': {
    'pt-BR': 'Spread acima de {tol} mm. Refaça as 3 medições.',
    'en-US': 'Spread above {tol} mm. Redo the 3 measurements.',
  },
  'guide.final.interval': {
    'pt-BR': ' Faixa: {min} – {max} (não descartado).',
    'en-US': ' Range: {min} – {max} (not discarded).',
  },
  'guide.final.methodMedian': {
    'pt-BR': 'mediana (outlier detectado)',
    'en-US': 'median (outlier detected)',
  },
  'guide.final.methodMean': {
    'pt-BR': 'média aritmética',
    'en-US': 'arithmetic mean',
  },
  'guide.final.asBuilt': {
    'pt-BR': 'As-built (real):',
    'en-US': 'As-built (actual):',
  },
  'guide.final.safe': {
    'pt-BR': 'Seguro (mínimo legado):',
    'en-US': 'Safe (legacy minimum):',
  },
  'guide.final.occupancy': {
    'pt-BR': 'Referência de ocupação (máximo observado):',
    'en-US': 'Occupancy reference (observed maximum):',
  },
  'guide.final.stats': { 'pt-BR': 'Estatísticas:', 'en-US': 'Statistics:' },
  'guide.msg.missingCustomLabel': {
    'pt-BR':
      'Nas medidas extras, diga o que está medindo no campo “O que está medindo?” antes de calcular.',
    'en-US':
      'For extra measures, say what you are measuring in “What are you measuring?” before calculating.',
  },
  'guide.msg.asBuiltOk': {
    'pt-BR': 'As-built: {asBuilt} · Seguro(mín): {safe}',
    'en-US': 'As-built: {asBuilt} · Safe(min): {safe}',
  },
  'guide.msg.recollectNeeded': {
    'pt-BR': 'Recoleta necessária.',
    'en-US': 'Re-measure required.',
  },
  'guide.msg.markedAbsent': {
    'pt-BR': 'Marcado como ausente (N/A). Nenhum número foi inventado. Pode ir à próxima etapa.',
    'en-US': 'Marked as absent (N/A). No number was invented. You can go to the next step.',
  },
  'guide.msg.clearAbsent': {
    'pt-BR': 'N/A desfeito. Agora você pode preencher as 3 leituras.',
    'en-US': 'N/A cleared. You can now fill in the 3 readings.',
  },
  'guide.msg.designInvalid': {
    'pt-BR':
      'Valor de projeto inválido — não foi salvo. Use número (com unidade opcional mm/cm/m).',
    'en-US': 'Invalid design value — not saved. Use a number (with optional mm/cm/m unit).',
  },
  'lightbox.download': {
    'pt-BR': 'Baixar imagem',
    'en-US': 'Download image',
  },
  'aria.lightboxClose': {
    'pt-BR': 'Fechar visualização ampliada',
    'en-US': 'Close enlarged view',
  },
  'aria.lightboxPrev': { 'pt-BR': 'Foto anterior', 'en-US': 'Previous photo' },
  'aria.lightboxNext': { 'pt-BR': 'Próxima foto', 'en-US': 'Next photo' },
  'aria.annotatePhoto': {
    'pt-BR': 'Anotar esta foto (seta, círculo, texto)',
    'en-US': 'Annotate this photo (arrow, circle, text)',
  },
  'aria.deletePhoto': {
    'pt-BR': 'Excluir esta foto',
    'en-US': 'Delete this photo',
  },
  'aria.annotatorClose': {
    'pt-BR': 'Fechar editor de marcação',
    'en-US': 'Close markup editor',
  },
  'aria.about': {
    'pt-BR': 'Sobre {label}',
    'en-US': 'About {label}',
  },
  'measure.axisWord': {
    'pt-BR': 'eixo',
    'en-US': 'axis',
  },
  'measure.defaultLabel': {
    'pt-BR': 'Dimensão',
    'en-US': 'Dimension',
  },
  'aria.widePhotos': {
    'pt-BR': 'Fotos amplas do ambiente (ordem anti-horária)',
    'en-US': 'Wide room photos (counterclockwise order)',
  },
  'aria.aiAutoTip': {
    'pt-BR': 'Sobre auto-IA ao adicionar foto',
    'en-US': 'About auto-AI when adding a photo',
  },
  'aria.surveySketch': {
    'pt-BR': 'Croqui esquemático do ambiente',
    'en-US': 'Schematic room sketch',
  },
  'aria.guideShortcuts': {
    'pt-BR': 'Atalhos das medidas',
    'en-US': 'Measurement shortcuts',
  },
  'aria.documentPoint': {
    'pt-BR': 'O que significa documentar um ponto',
    'en-US': 'What documenting a point means',
  },
  'aria.recentWorks': {
    'pt-BR': 'Obras recentes',
    'en-US': 'Recent works',
  },
  'help.scopeExtent': {
    'pt-BR': 'Ajuda: abrangência do local',
    'en-US': 'Help: location extent',
  },
  'aria.scopeExtent': {
    'pt-BR': 'Abrangência do local',
    'en-US': 'Location extent',
  },
  'aria.quickPlaceNames': {
    'pt-BR': 'Nomes rápidos do local',
    'en-US': 'Quick place names',
  },
  'aria.roomFocus': {
    'pt-BR': 'Foco do cômodo',
    'en-US': 'Room focus',
  },
  'aria.propertyGrouping': {
    'pt-BR': 'Agrupamento do imóvel',
    'en-US': 'Property grouping',
  },
  'aria.librarySearch': {
    'pt-BR': 'Buscar obra ou cômodo',
    'en-US': 'Search property or room',
  },
  'aria.libraryStageFilter': {
    'pt-BR': 'Filtrar por etapa',
    'en-US': 'Filter by stage',
  },
  'aria.reviewKpiSummary': {
    'pt-BR': 'Resumo executivo do levantamento',
    'en-US': 'Executive survey summary',
  },
  'aria.reviewFilterStatus': {
    'pt-BR': 'Filtrar medidas por situação',
    'en-US': 'Filter measurements by status',
  },
  'aria.reviewFilterWall': {
    'pt-BR': 'Filtrar por parede',
    'en-US': 'Filter by wall',
  },
  'aria.reviewSearchMeasures': {
    'pt-BR': 'Buscar na tabela de medidas',
    'en-US': 'Search measurements table',
  },
  'help.firstProject': {
    'pt-BR': 'Ajuda: Primeiro projeto',
    'en-US': 'Help: First project',
  },
  'aria.guideModeToggle': {
    'pt-BR': 'Modo de captura',
    'en-US': 'Capture mode',
  },
  'aria.guideSketch': {
    'pt-BR': 'Croqui esquemático da convenção de levantamento',
    'en-US': 'Schematic sketch of the survey convention',
  },
  'aria.stepPhotoGallery': {
    'pt-BR': 'Fotos anexadas nesta etapa',
    'en-US': 'Photos attached in this step',
  },
  'aria.guideNav': {
    'pt-BR': 'Navegação do guia de medidas',
    'en-US': 'Measurement guide navigation',
  },
  'help.library': {
    'pt-BR': 'Ajuda: Ambientes salvos',
    'en-US': 'Help: Saved rooms',
  },
  'help.intakeIntro': {
    'pt-BR': 'Ajuda: Escopo do levantamento',
    'en-US': 'Help: Survey scope',
  },
  'help.widePhotos': {
    'pt-BR': 'Ajuda: Fotos amplas do local',
    'en-US': 'Help: Wide site photos',
  },
  'help.captureMode': {
    'pt-BR': 'Ajuda: Como você quer levantar este ambiente',
    'en-US': 'Help: How to survey this room',
  },
  'help.scope': {
    'pt-BR': 'Ajuda: O que existe neste cômodo',
    'en-US': 'Help: What exists in this room',
  },
  'help.aiScope': {
    'pt-BR': 'Ajuda: Assistente IA de escopo',
    'en-US': 'Help: AI scope assistant',
  },
  'help.clarifiedIntake': {
    'pt-BR': 'Ajuda: Croquis gerados pela IA',
    'en-US': 'Help: AI-generated sketches',
  },
  'help.modules': {
    'pt-BR': 'Ajuda: Módulos de medição',
    'en-US': 'Help: Measurement modules',
  },
  'help.surveySketch': {
    'pt-BR': 'Ajuda: Croqui da convenção',
    'en-US': 'Help: Convention sketch',
  },
  'help.guideMode': {
    'pt-BR': 'Ajuda: Modo de captura do guia',
    'en-US': 'Help: Guide capture mode',
  },
  'help.floorPlan': {
    'pt-BR': 'Ajuda: Planta 2D à escala',
    'en-US': 'Help: Scaled 2D floor plan',
  },
  'help.planningZones': {
    'pt-BR': 'Ajuda: Intervenções',
    'en-US': 'Help: Interventions',
  },
  'help.spatialLayout': {
    'pt-BR': 'Ajuda: Área do cômodo, trecho e forro',
    'en-US': 'Help: Room area, wall run and ceiling panel',
  },
  'help.frontElevation': {
    'pt-BR': 'Ajuda: Vista frontal de elevação',
    'en-US': 'Help: Front elevation view',
  },
  'help.profileElevation': {
    'pt-BR': 'Ajuda: Vista de perfil de elevação',
    'en-US': 'Help: Profile elevation view',
  },
  'help.photosReview': {
    'pt-BR': 'Ajuda: Fotos do ambiente',
    'en-US': 'Help: Room photos',
  },
  'help.missingChecklist': {
    'pt-BR': 'Ajuda: Checklist do que falta',
    'en-US': 'Help: Missing items checklist',
  },
  'help.audit': {
    'pt-BR': 'Ajuda: Auditoria do levantamento',
    'en-US': 'Help: Survey audit',
  },
  'help.floorLevel': {
    'pt-BR': 'Ajuda: Desnível de piso',
    'en-US': 'Help: Floor levelness',
  },
  'help.wallPlumb': {
    'pt-BR': 'Ajuda: Prumo da parede',
    'en-US': 'Help: Wall plumb',
  },
  'help.ceilingSlope': {
    'pt-BR': 'Ajuda: Inclinação do teto',
    'en-US': 'Help: Ceiling slope',
  },
  'help.sessionFile': {
    'pt-BR': 'Ajuda: Arquivo de sessão',
    'en-US': 'Help: Session file',
  },
  'help.illustratedReport': {
    'pt-BR': 'Ajuda: Relatório ilustrado',
    'en-US': 'Help: Illustrated report',
  },
  'help.exportFormats': {
    'pt-BR': 'Ajuda: Formatos de export',
    'en-US': 'Help: Export formats',
  },
  'help.projectDefaults': {
    'pt-BR': 'Ajuda: Padrões do projeto',
    'en-US': 'Help: Project defaults',
  },
  'help.measureStep': {
    'pt-BR': 'Como medir esta etapa',
    'en-US': 'How to measure this step',
  },
  'help.description': {
    'pt-BR': 'Ajuda: Notas do local (opcional)',
    'en-US': 'Help: Room description / notes (optional)',
  },
  'help.cfgProfile': {
    'pt-BR': 'Ajuda: Perfil do ambiente',
    'en-US': 'Help: Room profile',
  },
  'help.surveyor': {
    'pt-BR': 'Ajuda: Seu nome (opcional)',
    'en-US': 'Help: Your name (optional)',
  },
  'help.cfgUnit': {
    'pt-BR': 'Ajuda: Unidade de trabalho (exibição e entrada)',
    'en-US': 'Help: Working unit (display and input)',
  },
  'help.cfgPrecision': {
    'pt-BR': 'Ajuda: Arredondamento (precisão)',
    'en-US': 'Help: Rounding (precision)',
  },
  'help.cfgLocale': {
    'pt-BR': 'Ajuda: Formatação numérica (separador decimal)',
    'en-US': 'Help: Number formatting (decimal separator)',
  },
  'help.cfgObjectOrder': {
    'pt-BR': 'Ajuda: Ordem dimensional de objetos / móveis',
    'en-US': 'Help: Dimensional order for objects / furniture',
  },
  'help.cfgRoomOrder': {
    'pt-BR': 'Ajuda: Ordem em planta (ambiente)',
    'en-US': 'Help: Floor-plan order (room)',
  },
  'help.tolerance': {
    'pt-BR': 'Ajuda: Diferença máxima entre as 3 leituras (mm)',
    'en-US': 'Help: Maximum difference between the 3 readings (mm)',
  },
  'help.materialThickness': {
    'pt-BR': 'Ajuda: Espessura de chapa',
    'en-US': 'Help: Sheet thickness',
  },
  'help.materialThicknessBody': {
    'pt-BR':
      'Espessura do material (MDF, compensado, etc.) usada na lista de corte e no estimador de área de chapa. Padrão 18 mm — comum em marcenaria.',
    'en-US':
      'Material thickness (MDF, plywood, etc.) used in the cut list and sheet area estimate. Default 18 mm — common in cabinetry.',
  },
  'help.edgeBand': {
    'pt-BR': 'Ajuda: Fita de borda',
    'en-US': 'Help: Edge banding',
  },
  'help.edgeBandBody': {
    'pt-BR':
      'Referência da fita de borda (ex.: 0,4 mm melamínica). Os totais da lista de corte usam metros lineares de perímetro das faces — este valor só documenta a espessura escolhida.',
    'en-US':
      'Edge-band reference (e.g. 0.4 mm melamine). Cut-list totals use linear meters of face perimeter — this value only documents the chosen thickness.',
  },
  'help.photosGuide': {
    'pt-BR': 'Ajuda: Fotos do ambiente no guia',
    'en-US': 'Help: Room photos in the guide',
  },
  'help.customLabel': {
    'pt-BR': 'Ajuda: O que está medindo? (medida extra)',
    'en-US': 'Help: What are you measuring? (extra measurement)',
  },
  'help.readings': {
    'pt-BR': 'Ajuda: Três leituras na mesma unidade',
    'en-US': 'Help: Three readings in the same unit',
  },
  'help.designMm': {
    'pt-BR': 'Ajuda: Cota de projeto',
    'en-US': 'Help: Design dimension',
  },
  'help.face': {
    'pt-BR': 'Ajuda: Face da cota (Int ou Ext)',
    'en-US': 'Help: Dimension face (Int or Ext)',
  },
  'help.measureNotes': {
    'pt-BR': 'Ajuda: Notas deste ponto (orientação / face / frente)',
    'en-US': 'Help: Notes for this point (orientation / face / front)',
  },
  'help.measureNa': {
    'pt-BR': 'Ajuda: Sem este elemento ou N/A',
    'en-US': 'Help: No such element or N/A',
  },
  'help.freeNotes': {
    'pt-BR': 'Ajuda: Anotações desta etapa',
    'en-US': 'Help: Notes for this step',
  },
  'help.stepPhotos': {
    'pt-BR': 'Ajuda: Fotos anexadas nesta etapa',
    'en-US': 'Help: Photos attached in this step',
  },
  'help.slopeP1': {
    'pt-BR': 'Ajuda: Ponto 1 — altura h1 (NPA → teto)',
    'en-US': 'Help: Point 1 — height h1 (NPA → ceiling)',
  },
  'help.slopeP2': {
    'pt-BR': 'Ajuda: Ponto 2 — altura h2 (NPA → teto)',
    'en-US': 'Help: Point 2 — height h2 (NPA → ceiling)',
  },
  'help.slopeL': {
    'pt-BR': 'Ajuda: Distância horizontal L entre os pontos',
    'en-US': 'Help: Horizontal distance L between the points',
  },
  'help.slopeDir': {
    'pt-BR': 'Ajuda: Direção da inclinação (croqui)',
    'en-US': 'Help: Slope direction (sketch)',
  },
  'help.exportMode': {
    'pt-BR': 'Ajuda: Formato',
    'en-US': 'Help: Format',
  },
  'help.reviewTable': {
    'pt-BR': 'Ajuda: Tabela de medidas',
    'en-US': 'Help: Measures table',
  },
  'help.annotator': { 'pt-BR': 'Ajuda: Marcar na foto', 'en-US': 'Help: Annotate photo' },
  'help.signature': {
    'pt-BR': 'Ajuda: Assinatura informal',
    'en-US': 'Help: Informal signature',
  },
  'help.privacy': {
    'pt-BR': 'Ajuda: Central de privacidade',
    'en-US': 'Help: Privacy center',
  },
  'help.importMode': {
    'pt-BR': 'Ajuda: Modo da importação',
    'en-US': 'Help: Import mode',
  },
  'help.recovery': {
    'pt-BR': 'Ajuda: Central de recuperação',
    'en-US': 'Help: Recovery center',
  },
  'help.newProject': { 'pt-BR': 'Ajuda: Nova obra', 'en-US': 'Help: New project' },
  'help.newEnv': { 'pt-BR': 'Ajuda: Novo cômodo', 'en-US': 'Help: New room' },
  'help.newEnvMode': {
    'pt-BR': 'Ajuda: Como você vai medir?',
    'en-US': 'Help: How will you measure?',
  },
  'help.onboarding': {
    'pt-BR': 'Ajuda: Preferências iniciais',
    'en-US': 'Help: Initial preferences',
  },
  'help.proOther': {
    'pt-BR': 'Ajuda: outras medidas',
    'en-US': 'Help: other measurements',
  },
  'help.nativeOta': {
    'pt-BR': 'Ajuda: Aplicativo nativo e atualização OTA',
    'en-US': 'Help: Native app and OTA updates',
  },
  'privacy.heading': { 'pt-BR': 'Central de privacidade', 'en-US': 'Privacy center' },
  'privacy.consent': {
    'pt-BR': 'Autorizo o envio das fotos selecionadas à xAI para gerar análises de escopo.',
    'en-US': 'I authorize sending selected photos to xAI to generate scope analyses.',
  },
  'privacy.revoke': { 'pt-BR': 'Revogar consentimento da IA', 'en-US': 'Revoke AI consent' },
  'privacy.revokeVoice': {
    'pt-BR': 'Revogar consentimento da voz',
    'en-US': 'Revoke voice consent',
  },
  'guide.reading1': { 'pt-BR': 'Leitura 1', 'en-US': 'Reading 1' },
  'guide.reading2': { 'pt-BR': 'Leitura 2', 'en-US': 'Reading 2' },
  'guide.reading3': { 'pt-BR': 'Leitura 3', 'en-US': 'Reading 3' },
  'guide.threeReadings': {
    'pt-BR': '{label} — 3 leituras em {unit}',
    'en-US': '{label} — 3 readings in {unit}',
  },
  'guide.role.axis': { 'pt-BR': 'eixo', 'en-US': 'axis' },
  'guide.role.face': { 'pt-BR': 'face', 'en-US': 'face' },
  'guide.role.npa': {
    'pt-BR': 'referência: NPA (nível do piso acabado)',
    'en-US': 'datum: FFL (finished floor level)',
  },
  'guide.role.axes': {
    'pt-BR': 'eixos: X={x}, Y={y}, Z={z}',
    'en-US': 'axes: X={x}, Y={y}, Z={z}',
  },
  'guide.understandMore': { 'pt-BR': 'Entender melhor', 'en-US': 'Learn more' },
  'guide.confirmAdvance': { 'pt-BR': 'Confirmar e avançar', 'en-US': 'Confirm and continue' },
  'privacy.clearAll': {
    'pt-BR': 'Limpar todos os dados locais…',
    'en-US': 'Clear all local data…',
  },
  'recovery.heading': { 'pt-BR': 'Central de recuperação', 'en-US': 'Recovery center' },
  'recovery.reindex': { 'pt-BR': 'Reindexar biblioteca…', 'en-US': 'Reindex library…' },
  'recovery.empty': {
    'pt-BR':
      'Nenhum snapshot ainda. Ao usar Novo ambiente, o atual é guardado aqui (sem fotos) para recuperação.',
    'en-US':
      'No snapshots yet. When using New environment, the current one is saved here (no photos) for recovery.',
  },
  'recovery.restore': { 'pt-BR': 'Restaurar como novo', 'en-US': 'Restore as new' },
  'recovery.delete': { 'pt-BR': 'Apagar', 'en-US': 'Delete' },
  'glossary.title': { 'pt-BR': 'Glossário', 'en-US': 'Glossary' },
  'glossary.titleFull': {
    'pt-BR': 'Glossário (NPA · Int · Ext)',
    'en-US': 'Glossary (NPA · Int · Ext)',
  },
  'glossary.npa.term': { 'pt-BR': 'NPA', 'en-US': 'NPA' },
  'glossary.npa.def': {
    'pt-BR': 'Nível do piso acabado — referência zero para alturas (do chão pronto para cima).',
    'en-US': 'Finished floor level — zero reference for heights (from the finished floor upward).',
  },
  'glossary.int.term': { 'pt-BR': 'Int', 'en-US': 'Int' },
  'glossary.int.def': {
    'pt-BR': 'Face interna (Lint/Cint/Aint) — vão/coto do lado de dentro do ambiente.',
    'en-US': 'Internal face (Lint/Cint/Aint) — opening/recess on the inside of the room.',
  },
  'glossary.datum.term': { 'pt-BR': 'Datum', 'en-US': 'Datum' },
  'glossary.datum.def': {
    'pt-BR': 'Ponto de origem — referência fixa de onde partem todas as medidas do ambiente.',
    'en-US': 'Origin point — fixed reference all measurements in the room are taken from.',
  },
  'glossary.ext.term': { 'pt-BR': 'Ext', 'en-US': 'Ext' },
  'glossary.ext.def': {
    'pt-BR': 'Face externa (Lext/…) — fora/fachada; só use se o projeto pedir contorno externo.',
    'en-US':
      'External face (Lext/…) — outside/facade; use only if the project needs outer contour.',
  },
  'guide.progress': {
    'pt-BR': 'Concluídos {measured} de {total}',
    'en-US': 'Completed {measured} of {total}',
  },
  'guide.progress.na': { 'pt-BR': '{na} N/A', 'en-US': '{na} N/A' },
  'guide.progress.recollect': {
    'pt-BR': '{recollect} recoletar',
    'en-US': '{recollect} recollect',
  },
  'guide.progress.extra': {
    'pt-BR': '+{extra} rec./bônus',
    'en-US': '+{extra} rec./bonus',
  },
  'guide.progress.profile': { 'pt-BR': 'perfil {profileId}', 'en-US': 'profile {profileId}' },
  'guide.progress.project': { 'pt-BR': 'projeto {project}', 'en-US': 'project {project}' },
  'guide.progress.aria': {
    'pt-BR':
      '{measured} de {total} pontos de medida concluídos · {na} N/A · {recollect} para recoletar',
    'en-US': '{measured} of {total} measure points completed · {na} N/A · {recollect} to recollect',
  },
  'guide.progress.live': {
    'pt-BR':
      '{measured} de {total} pontos de medida concluídos, {na} N/A, {recollect} para recoletar',
    'en-US': '{measured} of {total} measure points completed, {na} N/A, {recollect} to recollect',
  },
  'guide.whyPrefix': { 'pt-BR': 'Por quê:', 'en-US': 'Why:' },
  'guide.howPrefix': { 'pt-BR': 'Como:', 'en-US': 'How:' },
  'guide.spatial.banner': {
    'pt-BR':
      'Móveis planejados cabem no ponto mais apertado. Meça 3 pontos distintos — a variação da obra é dado, não erro. Só recolete se um valor estiver claramente absurdo (viga, furo, lugar errado).',
    'en-US':
      'Built-in furniture has to fit the tightest point. Take 3 distinct stations — job-site variation is data, not a mistake. Re-measure only if one reading is clearly absurd (beam, hole, wrong spot).',
  },
  'guide.spatial.howCeiling': {
    'pt-BR':
      'Do NPA (piso acabado) até o teto acabado em 3 pontos distintos da corrida de armários: um extremo, o meio da área de trabalho, o outro extremo. Não meça o mesmo lugar 3 vezes. Laje, contrapiso e forro variam — o as-built é a média; o valor seguro (mínimo) é o que o piso–teto precisa caber.',
    'en-US':
      'From FFL (finished floor) to the finished ceiling at 3 distinct stations along the cabinet run: one end, the middle of the work area, the other end. Do not repeat the same spot. Slab, screed and ceiling vary — as-built is the mean; the safe value (minimum) is what floor-to-ceiling units must fit.',
  },
  'guide.spatial.howWallLength': {
    'pt-BR':
      'Face a face acabada (Cint) em 3 alturas da mesma parede: junto ao NPA/rodapé, na altura da bancada (~90 cm) e na altura dos aéreos (~140–150 cm). Parede fora de prumo e “barriga” são variação real. O comprimento seguro (mínimo) é o que a corrida de módulos precisa caber.',
    'en-US':
      'Finished face to face (Cint) at 3 heights on the same wall: at FFL/baseboard, at counter height (~90 cm) and at wall-unit height (~140–150 cm). Out-of-plumb and bow are real variation. The safe length (minimum) is what the cabinet run must fit.',
  },
  'guide.spatial.howOpeningWidth': {
    'pt-BR':
      'Largura livre (Lint) em 3 alturas do vão: embaixo, no meio e em cima. Batentes raramente são paralelos. O mínimo é o que a porta/módulo precisa passar.',
    'en-US':
      'Clear width (Lint) at 3 heights of the opening: bottom, middle and top. Jambs are rarely parallel. The minimum is what the door/module must pass through.',
  },
  'guide.spatial.howOpeningHeight': {
    'pt-BR':
      'Altura livre em 3 estações ao longo do vão (um lado, meio, outro lado). O mínimo controla o encaixe do módulo/folha.',
    'en-US':
      'Clear height at 3 stations along the opening (one side, middle, other side). The minimum controls the fit of the module/leaf.',
  },
  'guide.spatial.howSpan': {
    'pt-BR':
      '3 estações ao longo do vão: perto de uma extremidade, no meio, na outra. O mínimo é o controlante para o móvel.',
    'en-US':
      '3 stations along the span: near one end, the middle, the other end. The minimum is the controlling value for the furniture.',
  },
  'guide.spatial.unitLabel': {
    'pt-BR': '{label} — 3 pontos distintos em {unit}',
    'en-US': '{label} — 3 distinct stations in {unit}',
  },
  'guide.spatial.point1': { 'pt-BR': 'Ponto 1', 'en-US': 'Station 1' },
  'guide.spatial.point2': { 'pt-BR': 'Ponto 2', 'en-US': 'Station 2' },
  'guide.spatial.point3': { 'pt-BR': 'Ponto 3', 'en-US': 'Station 3' },
  'guide.spatial.posBottom': {
    'pt-BR': 'Base (NPA / rodapé)',
    'en-US': 'Bottom (FFL / baseboard)',
  },
  'guide.spatial.posMid': { 'pt-BR': 'Meio (bancada)', 'en-US': 'Mid (counter height)' },
  'guide.spatial.posTop': { 'pt-BR': 'Alto (aéreos)', 'en-US': 'Top (wall units)' },
  'guide.spatial.hintCeiling1': {
    'pt-BR': 'extremo da corrida',
    'en-US': 'end of the run',
  },
  'guide.spatial.hintCeiling2': {
    'pt-BR': 'meio da área de trabalho',
    'en-US': 'middle of the work area',
  },
  'guide.spatial.hintCeiling3': {
    'pt-BR': 'outro extremo',
    'en-US': 'other end',
  },
  'guide.spatial.hintWall1': {
    'pt-BR': 'junto ao NPA / rodapé',
    'en-US': 'at FFL / baseboard',
  },
  'guide.spatial.hintWall2': {
    'pt-BR': 'altura da bancada',
    'en-US': 'counter height',
  },
  'guide.spatial.hintWall3': {
    'pt-BR': 'altura dos aéreos',
    'en-US': 'wall-unit height',
  },
  'guide.spatial.hintOpenW1': { 'pt-BR': 'embaixo do vão', 'en-US': 'bottom of opening' },
  'guide.spatial.hintOpenW2': { 'pt-BR': 'meio do vão', 'en-US': 'middle of opening' },
  'guide.spatial.hintOpenW3': { 'pt-BR': 'em cima do vão', 'en-US': 'top of opening' },
  'guide.spatial.hintOpenH1': { 'pt-BR': 'um lado do vão', 'en-US': 'one side of opening' },
  'guide.spatial.hintOpenH2': { 'pt-BR': 'meio', 'en-US': 'middle' },
  'guide.spatial.hintOpenH3': { 'pt-BR': 'outro lado', 'en-US': 'other side' },
  'guide.spatial.hintSpan1': { 'pt-BR': 'um extremo', 'en-US': 'one end' },
  'guide.spatial.hintSpan2': { 'pt-BR': 'meio', 'en-US': 'middle' },
  'guide.spatial.hintSpan3': { 'pt-BR': 'outro extremo', 'en-US': 'other end' },
  'guide.spatial.spreadOk': {
    'pt-BR': 'variação {spread} mm entre pontos · esperada em obra',
    'en-US': '{spread} mm variation between stations · expected on site',
  },
  'guide.spatial.spreadOutlier': {
    'pt-BR': 'ponto isolado (spread {spread} mm) — confira se não apontou para viga/vão',
    'en-US': 'isolated station (spread {spread} mm) — check you did not hit a beam/void',
  },
  'guide.spatial.safeHint': {
    'pt-BR': 'seguro (móvel) = mínimo {safe}',
    'en-US': 'safe (furniture) = minimum {safe}',
  },
  'guide.nav.advanceSequence': {
    'pt-BR': 'Avançar à sequência\u00A0→',
    'en-US': 'Next in sequence\u00A0→',
  },
  'guide.nav.advanceList': {
    'pt-BR': 'Próxima da lista\u00A0→',
    'en-US': 'Next in list\u00A0→',
  },
  'guide.final.spatialNote': {
    'pt-BR': 'Variação entre 3 pontos: {spread} mm — o móvel precisa caber no mínimo.',
    'en-US': 'Variation across 3 stations: {spread} mm — furniture must fit the minimum.',
  },
  'guide.final.recollectSpatial': {
    'pt-BR': 'Um ponto ficou isolado. Confira a mira; se a variação for real da obra, aceite.',
    'en-US': 'One station is isolated. Check your aim; if the variation is real, accept it.',
  },
  'guide.toolPrefix': { 'pt-BR': 'Ferramenta:', 'en-US': 'Tool:' },
  'guide.sectionAria': { 'pt-BR': 'Seção: {section}', 'en-US': 'Section: {section}' },
  'guide.stepCounter': {
    'pt-BR': 'Etapa {current} de {total}',
    'en-US': 'Step {current} of {total}',
  },
  'guide.pointCounter': {
    'pt-BR': '{section} · ponto {current} de {total}',
    'en-US': '{section} · point {current} of {total}',
  },
  'guide.prepCounter': {
    'pt-BR': '{section} · {current} de {total}',
    'en-US': '{section} · {current} of {total}',
  },
  'guide.nextStep': { 'pt-BR': 'Próxima etapa', 'en-US': 'Next step' },
  'aria.reviewGroups': { 'pt-BR': 'Grupos da revisão', 'en-US': 'Review groups' },
  'chrome.skipToContent': { 'pt-BR': 'Ir para o conteúdo', 'en-US': 'Skip to content' },
  'chrome.appTitle': { 'pt-BR': 'Asbuildo', 'en-US': 'Asbuildo' },
  'chrome.loading': { 'pt-BR': 'Carregando Asbuildo…', 'en-US': 'Loading Asbuildo…' },
  'chrome.saveStatus.saved': { 'pt-BR': '✓ salvo', 'en-US': '✓ saved' },
  'chrome.saveStatus.saving': { 'pt-BR': 'salvando…', 'en-US': 'saving…' },
  'chrome.saveStatus.error': { 'pt-BR': 'erro ao salvar', 'en-US': 'save error' },
  'chrome.settings': { 'pt-BR': 'Ajustes', 'en-US': 'Settings' },
  'chrome.settingsOpen': { 'pt-BR': 'Abrir ajustes', 'en-US': 'Open settings' },
  'chrome.settingsBack': { 'pt-BR': '← Voltar', 'en-US': '← Back' },
  'chrome.homeOpen': { 'pt-BR': 'Ver obras e cômodos', 'en-US': 'View properties and rooms' },
  'chrome.homeBack': { 'pt-BR': '← Voltar', 'en-US': '← Back' },
  'chrome.help': { 'pt-BR': 'Ajuda', 'en-US': 'Help' },
  'chrome.noActiveEnv': { 'pt-BR': 'Sem ambiente', 'en-US': 'No room' },
  'chrome.progressShort': { 'pt-BR': '{done}/{total}', 'en-US': '{done}/{total}' },
  'settings.heading': { 'pt-BR': 'Ajustes', 'en-US': 'Settings' },
  'settings.nativeOta.heading': {
    'pt-BR': 'Aplicativo nativo e atualização OTA',
    'en-US': 'Native app & OTA updates',
  },
  'settings.nativeOta.info': {
    'pt-BR':
      'Execução nativa em janela própria no Windows (.exe) e aplicativo nativo instalável no Android (.apk assinado), com persistência atômica, BLE nativo da trena Mileseey D9 Pro em Rust (zero Chrome) e atualização OTA verificada por SHA-256 via Tailscale na VPS.',
    'en-US':
      'Native standalone window on Windows (.exe) and installable native app on Android (signed .apk), with atomic persistence, native Rust BLE for the Mileseey D9 Pro laser meter (zero Chrome) and SHA-256 verified OTA updates over Tailscale on your VPS.',
  },
  'settings.nativeOta.runtimeChecking': {
    'pt-BR': 'Modo de execução: verificando ambiente…',
    'en-US': 'Runtime mode: checking environment…',
  },
  'settings.nativeOta.serverLabel': {
    'pt-BR': 'Servidor Tailscale / VPS (Sync, IA e OTA)',
    'en-US': 'Tailscale / VPS server (Sync, AI & OTA)',
  },
  'settings.nativeOta.saveServer': {
    'pt-BR': 'Salvar servidor',
    'en-US': 'Save server',
  },
  'settings.nativeOta.fullscreen': {
    'pt-BR': 'Alternar tela cheia (F11)',
    'en-US': 'Toggle fullscreen (F11)',
  },
  'settings.nativeOta.checkBtn': {
    'pt-BR': 'Verificar atualização OTA',
    'en-US': 'Check OTA update',
  },
  'settings.nativeOta.installBtn': {
    'pt-BR': 'Baixar e instalar APK verificado',
    'en-US': 'Download & install verified APK',
  },
  'settings.nativeOta.downloadApk': {
    'pt-BR': 'Baixar APK Android',
    'en-US': 'Download Android APK',
  },
  'settings.nativeOta.downloadExe': {
    'pt-BR': 'Baixar Windows .exe',
    'en-US': 'Download Windows .exe',
  },
  'settings.measurement': {
    'pt-BR': 'Padrões de medição',
    'en-US': 'Measurement standards',
  },
  'settings.cabinetry': { 'pt-BR': 'Marcenaria', 'en-US': 'Cabinetry' },
  'settings.dataBackup': { 'pt-BR': 'Dados e backup', 'en-US': 'Data & backup' },
  'settings.standardsChip': {
    'pt-BR': 'Padrões do projeto',
    'en-US': 'Project standards',
  },
  'settings.adjustStandards': {
    'pt-BR': 'Ajustar padrões',
    'en-US': 'Adjust standards',
  },
  'settings.toleranceLabel': {
    'pt-BR': 'Diferença máxima entre as 3 leituras (mm)',
    'en-US': 'Maximum difference between the 3 readings (mm)',
  },
  'settings.tripleRuleInfo': {
    'pt-BR':
      'Regra das 3 leituras (sempre ligada): registra média, mínima e máxima. As-built = média (mediana se outlier). O mínimo legado não é o encaixe de toda medida: em ocupação (obstáculo) a referência conservadora é o máximo observado. Spread > tolerância → recoleta.',
    'en-US':
      '3-reading rule (always on): records mean, min and max. As-built = mean (median if outlier). The legacy minimum is not the fit of every measure: for occupancy (obstacle) the conservative reference is the observed maximum. Spread > tolerance → re-measure.',
  },
  'library.prompt.envName': {
    'pt-BR': 'Nome do ambiente (obrigatório)',
    'en-US': 'Room name (required)',
  },
  'library.msg.envNameRequired': {
    'pt-BR': 'Informe um nome para o ambiente.',
    'en-US': 'Enter a name for the room.',
  },
  'sync.heading': {
    'pt-BR': 'Sync (Atlas)',
    'en-US': 'Sync (Atlas)',
  },
  'help.syncLan': { 'pt-BR': 'Ajuda: Sync', 'en-US': 'Help: Sync' },
  'sync.help': {
    'pt-BR':
      'Cole o token UMA VEZ. Com o PC no atalho Asbuildo (Tailscale), o app sincroniza sozinho com o Atlas: sobe o cômodo ao gravar e baixa os que faltam ao abrir a Home. Online: grava no Atlas. Offline: só neste aparelho, sobe sozinho depois.',
    'en-US':
      'Paste the token ONCE. With the PC Asbuildo shortcut running (Tailscale), the app syncs to Atlas on its own: it uploads the room on save and downloads missing rooms on Home. Online: saved to Atlas. Offline: this device only, uploads later.',
  },
  'sync.helpShort': {
    'pt-BR': 'Online: grava no Atlas. Offline: só neste aparelho, sobe sozinho depois.',
    'en-US': 'Online: saved to Atlas. Offline: this device only, uploads later.',
  },
  'sync.tokenLabel': { 'pt-BR': 'Token de sync', 'en-US': 'Sync token' },
  'sync.tokenAutoPlaceholder': {
    'pt-BR': 'Autenticado automaticamente (Tailscale / sessão)',
    'en-US': 'Authenticated automatically (Tailscale / session)',
  },
  'sync.status.sessionAuth': {
    'pt-BR': 'Conectado ao Atlas automaticamente — {count} ambiente(s).',
    'en-US': 'Connected to Atlas automatically — {count} room(s).',
  },
  'chrome.appVersion': {
    'pt-BR': 'Versão v{version}',
    'en-US': 'Version v{version}',
  },
  'chrome.appVersionBuild': {
    'pt-BR': 'Versão v{version} · build {build}',
    'en-US': 'Version v{version} · build {build}',
  },
  'guide.regenerateImagine': {
    'pt-BR': '↻ Gerar croqui técnico',
    'en-US': '↻ Generate technical sketch',
  },
  'sync.statusBtn': { 'pt-BR': 'Conferir status', 'en-US': 'Check status' },
  'sync.remoteLabel': { 'pt-BR': 'Ambiente no PC', 'en-US': 'Room on the PC' },
  'sync.remoteEmpty': {
    'pt-BR': 'Conferir status para listar',
    'en-US': 'Check status to list rooms',
  },
  'sync.includePhoto': {
    'pt-BR': 'Incluir fotos (até 16 MB)',
    'en-US': 'Include photos (up to 16 MB)',
  },
  'sync.push': { 'pt-BR': 'Enviar ambiente ativo', 'en-US': 'Send active room' },
  'sync.pullNew': { 'pt-BR': 'Puxar como novo', 'en-US': 'Pull as new' },
  'sync.pullMerge': {
    'pt-BR': 'Puxar e mesclar no ativo',
    'en-US': 'Pull and merge into active',
  },
  'sync.status.off': {
    'pt-BR': 'Sync desligado neste PC. Defina ASBUILDO_SYNC_TOKEN (≥ 16) no .env.',
    'en-US': 'Sync is off on this PC. Set ASBUILDO_SYNC_TOKEN (≥ 16) in .env.',
  },
  'sync.status.on': {
    'pt-BR': 'Sync ligado — {count} ambiente(s) no Atlas.',
    'en-US': 'Sync on — {count} room(s) on Atlas.',
  },
  'sync.status.online': {
    'pt-BR': 'Online — {count} no Atlas (enviados {pushed}, novos {pulled}).',
    'en-US': 'Online — {count} on Atlas (sent {pushed}, new {pulled}).',
  },
  'sync.msg.pushed': {
    'pt-BR': 'Ambiente ativo enviado ao PC.',
    'en-US': 'Active room sent to the PC.',
  },
  'sync.msg.pulledNew': {
    'pt-BR': 'Ambiente puxado como novo (ID novo; o aberto foi preservado).',
    'en-US': 'Room pulled as new (new ID; the open one was kept).',
  },
  'sync.msg.pulledMerge': {
    'pt-BR':
      'Ambiente do PC mesclado no aberto (medidas unidas; em conflito vence a mais recente).',
    'en-US': 'PC room merged into the open one (measures united; newest wins on conflict).',
  },
  'sync.confirm.merge': {
    'pt-BR':
      'Mesclar o ambiente do PC no cômodo aberto?\n\nPontos ausentes no PC são preservados; em conflito vence a entrada mais completa/recente.',
    'en-US':
      'Merge the PC room into the open one?\n\nPoints missing on the PC are kept; on conflict the more complete/recent entry wins.',
  },
  'sync.msg.fail': { 'pt-BR': 'Falha no sync.', 'en-US': 'Sync failed.' },
  'library.chip.kitchen': { 'pt-BR': 'Cozinha', 'en-US': 'Kitchen' },
  'library.chip.bathroom': { 'pt-BR': 'Banheiro', 'en-US': 'Bathroom' },
  'library.chip.bedroom': { 'pt-BR': 'Quarto', 'en-US': 'Bedroom' },
  'library.chip.living': { 'pt-BR': 'Sala', 'en-US': 'Living room' },
  'library.chip.service': { 'pt-BR': 'Área de serviço', 'en-US': 'Utility room' },
  'library.chip.other': { 'pt-BR': 'Outro', 'en-US': 'Other' },
  'library.unnamed': { 'pt-BR': 'Sem nome', 'en-US': 'Unnamed room' },
  'library.newEnv.chipsAria': {
    'pt-BR': 'Sugestões de nome',
    'en-US': 'Name suggestions',
  },
  'chrome.stagesAria': {
    'pt-BR': 'Etapas do levantamento',
    'en-US': 'Survey stages',
  },
  'chrome.helpClose': { 'pt-BR': 'Fechar ajuda', 'en-US': 'Close help' },
  'aria.pointMap': {
    'pt-BR': 'Mapa de pontos de medida',
    'en-US': 'Measure points map',
  },
  'aria.instrument': {
    'pt-BR': 'Instrumento deste ponto',
    'en-US': 'Instrument for this point',
  },
  'aria.naReason': { 'pt-BR': 'Motivo N/A', 'en-US': 'N/A reason' },
  'aria.fieldActions': {
    'pt-BR': 'Ações de campo',
    'en-US': 'Field actions',
  },
  'aria.fieldPrev': { 'pt-BR': 'Anterior', 'en-US': 'Previous' },
  'aria.fieldNext': { 'pt-BR': 'Próxima', 'en-US': 'Next' },
  'guide.visualExampleAlt': {
    'pt-BR': 'Exemplo visual: {title}',
    'en-US': 'Visual example: {title}',
  },
  'guide.visualExampleCaption': {
    'pt-BR': 'Exemplo visual · {title}',
    'en-US': 'Visual example · {title}',
  },
  'guide.floorPreviewComplete': {
    'pt-BR': 'Preview desnível (D-G5):',
    'en-US': 'Floor levelness preview (D-G5):',
  },
  'guide.floorPreviewPartial': {
    'pt-BR': 'Preview desnível:',
    'en-US': 'Floor levelness preview:',
  },
  'guide.floorPreviewOverLimit': {
    'pt-BR': ' ⚠ acima do limite de atenção',
    'en-US': ' ⚠ above attention threshold',
  },
  'guide.suggestLShort': { 'pt-BR': 'Sugerir L:', 'en-US': 'Suggest L:' },
  'guide.suggestLTitle': {
    'pt-BR': 'Sugerir L a partir de parede (D-G2):',
    'en-US': 'Suggest L from wall (D-G2):',
  },
  'guide.suggestLUse': {
    'pt-BR': 'Usar {value} · {wall}',
    'en-US': 'Use {value} · {wall}',
  },
  'guide.suggestLHint': {
    'pt-BR':
      'Clique preenche a Leitura 1 na unidade do projeto ({unit}) — confira e complete as 3 leituras.',
    'en-US':
      'Click fills Reading 1 in the project unit ({unit}) — check and complete all 3 readings.',
  },
  'chrome.copied': { 'pt-BR': 'Copiado!', 'en-US': 'Copied!' },
  'chrome.copiedFallback': {
    'pt-BR': 'Copiado (fallback).',
    'en-US': 'Copied (fallback).',
  },
  'chrome.storagePrefix': {
    'pt-BR': 'Armazenamento: {msg}',
    'en-US': 'Storage: {msg}',
  },
  'chrome.prefSaveFail': {
    'pt-BR': 'Falha ao salvar preferência.',
    'en-US': 'Could not save preference.',
  },
  'report.title': {
    'pt-BR': 'ASBUILDO — Relatório de as-built',
    'en-US': 'ASBUILDO — As-built report',
  },
  'report.basicCollectionComplete': {
    'pt-BR': 'Coleta básica completa.',
    'en-US': 'Basic field collection complete.',
  },
  'report.collectionPendingOne': {
    'pt-BR': 'Coleta de campo com 1 pendência — {items}.',
    'en-US': 'Field collection has 1 open item — {items}.',
  },
  'report.collectionPending': {
    'pt-BR': 'Coleta de campo com {n} pendências — {items}.',
    'en-US': 'Field collection has {n} open items — {items}.',
  },
  'report.session': { 'pt-BR': 'Sessão', 'en-US': 'Session' },
  'report.date': { 'pt-BR': 'Data', 'en-US': 'Date' },
  'report.surveyor': { 'pt-BR': 'Responsável', 'en-US': 'Surveyor' },
  'report.surveyorUnknown': { 'pt-BR': '(não informado)', 'en-US': '(not provided)' },
  'report.description': { 'pt-BR': 'Descrição', 'en-US': 'Description' },
  'report.profile': { 'pt-BR': 'Perfil do levantamento', 'en-US': 'Survey profile' },
  'report.modulesActive': { 'pt-BR': 'Módulos ativos', 'en-US': 'Active modules' },
  'report.quantities': { 'pt-BR': 'Quantidades', 'en-US': 'Quantities' },
  'aria.addOpening': {
    'pt-BR': 'Adicionar porta, janela ou nicho',
    'en-US': 'Add door, window or niche',
  },
  'report.convention': {
    'pt-BR':
      'Convenção: P1 = entrada; somente paredes são numeradas, em percurso anti-horário (CCW). Zero local no canto inferior esquerdo da vista: frontal X → / Y ↑; planta X → / Z ↑. Y é altura desde o piso de referência.',
    'en-US':
      'Convention: entry starts the route numbering. Local zero is at the bottom-left of the view: front X → / Y ↑; plan X → / Z ↑. Y is height from the reference floor.',
  },
  'report.faces': {
    'pt-BR':
      'Faces: Int (Lint/Cint/Aint) = cotas internas/vão livre (padrão marcenaria); Ext (Lext…) = externas/fachada.',
    'en-US':
      'Faces: Int (Lint/Cint/Aint) = internal/clear opening dims (cabinetry default); Ext (Lext…) = external/facade.',
  },
  'report.noteEvidence': {
    'pt-BR':
      'Nota: fotos amplas + anexos = evidência; lista = perfil+módulos (manual ou sugestão IA de escopo); cotas em mm só por trena (3 leituras).',
    'en-US':
      'Note: wide photos + attachments = evidence; list = profile+modules (manual or AI scope suggestion); mm dims only by tape (3 readings).',
  },
  'report.section.measures': {
    'pt-BR': '--- Medidas pontuais do escopo (rótulos explícitos) ---',
    'en-US': '--- Scoped point measures (explicit labels) ---',
  },
  'report.section.elements': {
    'pt-BR': '--- Elementos (L × P × A / C × L × A) ---',
    'en-US': '--- Elements (W × D × H / L × W × H) ---',
  },
  'report.section.openingSquare': {
    'pt-BR': '--- Esquadro dos vãos (diagonais da abertura) ---',
    'en-US': '--- Opening square-proof (opening diagonals) ---',
  },
  'report.openingSquare.none': {
    'pt-BR': '(nenhuma prova de esquadro de vão — opcional no guia)',
    'en-US': '(no opening square-proof — optional in the guide)',
  },
  'report.openingSquare.partial': {
    'pt-BR': 'incompleto (falta uma diagonal)',
    'en-US': 'incomplete (one diagonal missing)',
  },
  'report.openingSquare.out': {
    'pt-BR': 'fora de esquadro',
    'en-US': 'out of square',
  },
  'report.noMeasures': {
    'pt-BR': '(nenhuma medida no escopo ativo — confira perfil/módulos)',
    'en-US': '(no measures in active scope — check profile/modules)',
  },
  'report.noElements': {
    'pt-BR': '(nenhum grupo tridimensional no escopo com dados)',
    'en-US': '(no 3D groups in scope with data)',
  },
  'report.notCollected': { 'pt-BR': '(não coletada)', 'en-US': '(not collected)' },
  'report.absent': {
    'pt-BR': 'AUSENTE / N/A (elemento não existe neste trecho)',
    'en-US': 'ABSENT / N/A (element does not exist in this segment)',
  },
  'report.recollect': { 'pt-BR': 'RECOLETA NECESSÁRIA', 'en-US': 'RE-MEASURE REQUIRED' },
  'report.later': {
    'pt-BR': 'MEDIR DEPOIS (pendência de campo)',
    'en-US': 'MEASURE LATER (field pending)',
  },
  'report.interval': { 'pt-BR': 'intervalo', 'en-US': 'range' },
  'report.faceInt': { 'pt-BR': ' · face Int (Lint/Cint)', 'en-US': ' · face Int (Lint/Cint)' },
  'report.faceExt': { 'pt-BR': ' · face Ext (Lext/Cext)', 'en-US': ' · face Ext (Lext/Cext)' },
  'report.notes': { 'pt-BR': 'Notas', 'en-US': 'Notes' },
  'report.instrument': { 'pt-BR': 'Instrumento', 'en-US': 'Instrument' },
  'report.instrument.d9': { 'pt-BR': 'D9 Pro (laser)', 'en-US': 'D9 Pro (laser)' },
  'report.instrument.tape': { 'pt-BR': 'trena 5 m', 'en-US': '5 m tape' },
  'report.verticalRef': {
    'pt-BR': 'Referência vertical: NPA (nível do piso acabado)',
    'en-US': 'Vertical reference: NPA (finished floor level)',
  },
  'report.customValue': {
    'pt-BR': '(medida extra nomeada pelo usuário)',
    'en-US': '(extra measure named by user)',
  },
  'report.orientation': { 'pt-BR': 'Orientação', 'en-US': 'Orientation' },
  'report.value': { 'pt-BR': 'Valor', 'en-US': 'Value' },
};

const PROFILE_EN = {
  essential: { label: 'Essential (quick field)' },
  generic: { label: 'Generic room (any space)' },
  kitchen_service: { label: 'Kitchen / utility area' },
  kitchen: { label: 'Kitchen (standalone)' },
  laundry: { label: 'Laundry / utility room' },
  bathroom: { label: 'Bathroom / powder room' },
  living: { label: 'Living / bedroom / circulation' },
  closet_office: { label: 'Closet / bedroom / home office' },
  balcony: { label: 'Balcony / gourmet veranda' },
  garage_storage: { label: 'Garage / storage / pantry' },
  commercial: { label: 'Commercial space / office' },
  gypsum: { label: 'Ceiling drop / plaster' },
  window_treatments: { label: 'Curtains / blinds (project)' },
};

const MODULE_EN = {
  core: 'Core (always)',
  pillar: 'Structural pillar',
  baseboard: 'Baseboard',
  door: 'Door(s)',
  window: 'Window(s)',
  ceiling_drop: 'Ceiling drop',
  floor_levelness: 'Floor levelness (if floor “moves”)',
  wall_plumb: 'Wall plumb (if wall “leans”)',
  counter: 'Counter / top',
  fridge: 'Fridge',
  stove: 'Stove / cooktop',
  sink_tank: 'Sink / tub / basin',
  mep: 'Outlets, switches and installations',
  curtains: 'Curtains / blinds / roller',
  slope: 'Ceiling slope (advanced)',
  finishes: 'Finishes',
  extras: 'Extra measures (free)',
  niche: 'Niche / built-in opening',
  cabinet_run: 'Cabinet run / carpentry',
  beam: 'Exposed beam',
  ac_unit: 'AC unit / split',
  shaft: 'Shaft / exposed pipes',
  // 2026-08-06 — F4 (PLANO-PERFIS-MODOS-ELEMENTOS.md).
  appliance_column: 'Built-in oven column',
  washer: 'Washer / dryer',
  hood: 'Range hood',
  railing: 'Railing',
  stair: 'Under-stair opening',
  shower_box: 'Shower box',
  table: 'Tables (dining / coffee / side)',
  rug: 'Rugs',
};

const QTY_EN = {
  wall: 'Walls',
  width: 'Widths',
  pillar: 'Pillars',
  door: 'Doors',
  window: 'Windows',
  ceiling_drop: 'Ceiling drops',
  floor_pair: 'Floor pairs',
  wall_plumb: 'Wall plumb segments',
  counter: 'Counters',
  fridge: 'Fridges',
  stove: 'Stoves',
  sink: 'Sinks',
  outlet: 'Outlets',
  switch: 'Switches',
  curtain: 'Curtain openings',
  baseboard: 'Baseboard segments',
  custom: 'Extras',
  niche: 'Niches',
  cabinet_run: 'Cabinet runs',
  beam: 'Exposed beams',
  cornice: 'Cornices / moldings',
  threshold: 'Thresholds',
  ac_unit: 'AC units',
  shaft: 'Shafts',
  panel: 'Electrical panels',
  appliance_column: 'Oven columns',
  washer: 'Washers / dryers',
  hood: 'Range hoods',
  railing: 'Railings',
  stair: 'Under-stair openings',
  shower_box: 'Shower boxes',
  table: 'Tables',
  rug: 'Rugs',
};

const COUNTABLE_EN = {
  wall: (n) => `Wall ${n}`,
  width: (n) => `Width zone ${n}`,
  pillar: (n) => `Pillar ${n}`,
  door: (n) => `Door ${n}`,
  window: (n) => `Window ${n}`,
  ceiling_drop: (n) => `Ceiling drop ${n}`,
  counter: (n) => `Counter ${n}`,
  fridge: (n) => `Fridge ${n}`,
  stove: (n) => `Stove ${n}`,
  sink: (n) => `Sink ${n}`,
  outlet: (n) => `Outlet ${n}`,
  switch: (n) => `Switch ${n}`,
  floor_pair: (n) => `Floor pair ${n}`,
  wall_plumb: (n) => `Wall plumb ${n}`,
  curtain: (n) => `Curtain/blind ${n}`,
  baseboard: (n) => `Baseboard ${n}`,
  custom: (n) => `Extra measure ${n}`,
  niche: (n) => `Niche ${n}`,
  cabinet_run: (n) => `Cabinet run ${n}`,
  beam: (n) => `Beam ${n}`,
  cornice: (n) => `Cornice ${n}`,
  threshold: (n) => `Threshold ${n}`,
  ac_unit: (n) => `AC unit ${n}`,
  shaft: (n) => `Shaft ${n}`,
  panel: (n) => `Electrical panel ${n}`,
  appliance_column: (n) => `Oven column ${n}`,
  washer: (n) => `Washer ${n}`,
  hood: (n) => `Range hood ${n}`,
  railing: (n) => `Railing ${n}`,
  stair: (n) => `Under-stair opening ${n}`,
  shower_box: (n) => `Shower box ${n}`,
  table: (n) => `Table ${n}`,
  rug: (n) => `Rug ${n}`,
};

/**
 * @param {string} template
 * @param {Record<string, string>} [params]
 */
function interpolate(template, params = {}) {
  return String(template).replace(/\{(\w+)\}/g, (_, k) =>
    Object.prototype.hasOwnProperty.call(params, k) && params[k] != null
      ? String(params[k])
      : `{${k}}`
  );
}

function buildProfileCatalog() {
  /** @type {Record<string, { 'pt-BR': string, 'en-US': string }>} */
  const out = {};
  for (const [id, profile] of Object.entries(PROFILES)) {
    out[`profiles.profile.${id}.label`] = {
      'pt-BR': profile.label,
      'en-US': PROFILE_EN[id]?.label ?? guideEnFromPt(profile.label),
    };
    // Achado baixo relacionado (auditoria 2026-07-25): PROFILES usa o campo
    // `description`, não `desc` — a descrição do perfil nunca entrava no
    // catálogo i18n antes deste fix.
    if (profile.description) {
      out[`profiles.profile.${id}.desc`] = {
        'pt-BR': profile.description,
        'en-US': guideEnFromPt(profile.description),
      };
    }
  }
  for (const [id, def] of Object.entries(MODULE_DEFS)) {
    out[`profiles.module.${id}.label`] = {
      'pt-BR': def.label,
      'en-US': MODULE_EN[id] ?? guideEnFromPt(def.label),
    };
    if (def.hint) {
      out[`profiles.module.${id}.hint`] = {
        'pt-BR': def.hint,
        'en-US': guideEnFromPt(def.hint),
      };
    }
    if (def.fixedGuideLabel) {
      out[`profiles.module.${id}.fixedGuideLabel`] = {
        'pt-BR': def.fixedGuideLabel,
        'en-US': guideEnFromPt(def.fixedGuideLabel),
      };
    }
  }
  for (const [key, ui] of Object.entries(QTY_UI)) {
    out[`profiles.qty.${key}.label`] = {
      'pt-BR': ui.label,
      'en-US': QTY_EN[key] ?? guideEnFromPt(ui.label),
    };
    if (ui.title) {
      out[`profiles.qty.${key}.title`] = {
        'pt-BR': ui.title,
        'en-US': guideEnFromPt(ui.title),
      };
    }
    if (ui.shortHelp) {
      out[`profiles.qty.${key}.shortHelp`] = {
        'pt-BR': ui.shortHelp,
        'en-US': guideEnFromPt(ui.shortHelp),
      };
    }
  }
  for (const [kind, cfg] of Object.entries(COUNTABLE_KINDS)) {
    out[`profiles.countable.${kind}.pattern`] = {
      'pt-BR': cfg.label(1).replace(/1/, '{n}'),
      'en-US': (COUNTABLE_EN[kind]?.(1) ?? cfg.label(1)).replace(/1/, '{n}'),
    };
  }
  return out;
}

/**
 * Rótulos de MEASURE_ROLES (achado médio #9 da auditoria 2026-07-25) —
 * dimensions.js fica livre do catálogo i18n de propósito (função pura de
 * formatação, label injetável via opts.labelOverride), então o catálogo é
 * gerado aqui, do mesmo jeito que buildProfileCatalog/buildGuideCatalog já
 * fazem para PROFILES/MODULE_DEFS/GUIDE_STEPS.
 */
function buildMeasureRolesCatalog() {
  /** @type {Record<string, { 'pt-BR': string, 'en-US': string }>} */
  const out = {};
  for (const [id, role] of Object.entries(MEASURE_ROLES)) {
    out[`measure.role.${id}.label`] = {
      'pt-BR': role.label,
      'en-US': guideEnFromPt(role.label),
    };
  }
  return out;
}

function buildGuideCatalog() {
  /** @type {Record<string, { 'pt-BR': string, 'en-US': string }>} */
  const out = {};
  for (const step of GUIDE_STEPS) {
    for (const field of ['title', 'why', 'how', 'toolTip', 'section']) {
      const value = step[field];
      if (value == null || value === '') continue;
      const key = `guide.step.${step.id}.${field}`;
      out[key] = {
        'pt-BR': String(value),
        'en-US': guideEnFromPt(String(value)),
      };
    }
  }
  return out;
}

export const UI_STRINGS = Object.freeze({
  ...STATIC_STRINGS,
  ...buildProfileCatalog(),
  ...buildMeasureRolesCatalog(),
  ...buildGuideCatalog(),
});

export function assertI18nKeyParity(catalog = UI_STRINGS) {
  const errors = [];
  for (const [key, row] of Object.entries(catalog)) {
    if (!row?.['pt-BR']) errors.push(`${key}: missing pt-BR`);
    if (!row?.['en-US']) errors.push(`${key}: missing en-US`);
  }
  if (errors.length) {
    throw new Error(
      `i18n key parity failed (${errors.length}):\n${errors.slice(0, 20).join('\n')}`
    );
  }
}

export function t(key, locale, params) {
  const loc = normalizeUiLocale(locale);
  const row = UI_STRINGS[key];
  if (!row) {
    missingI18nKeys.add(key);
    return formatMissingI18nKey(key);
  }
  const raw = row[loc] || row['pt-BR'];
  if (!raw) {
    missingI18nKeys.add(`${key}:${loc}`);
    return formatMissingI18nKey(key);
  }
  return params ? interpolate(raw, params) : raw;
}

export function applyChromeI18n(root, locale) {
  const elRoot = root || (typeof document !== 'undefined' ? document : null);
  if (!elRoot || typeof elRoot.querySelectorAll !== 'function') return 0;
  elRoot.querySelectorAll('[data-system-text]').forEach((element) => {
    element.textContent = systemText(element.getAttribute('data-system-text') || '', locale);
  });
  const loc = normalizeUiLocale(locale);
  // I18N-RT: sincroniza lang do documento com a UI.
  const doc =
    typeof elRoot.ownerDocument !== 'undefined' && elRoot.ownerDocument
      ? elRoot.ownerDocument
      : typeof document !== 'undefined'
        ? document
        : null;
  if (doc?.documentElement) {
    doc.documentElement.lang = loc;
  }
  let n = 0;
  elRoot.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (!key) return;
    const text = t(key, loc);
    if (text.startsWith(I18N_MISSING_PREFIX)) el.setAttribute('data-i18n-missing', key);
    else el.removeAttribute('data-i18n-missing');

    const attr = el.getAttribute('data-i18n-attr');
    if (attr) el.setAttribute(attr, text);
    else if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      if (el.hasAttribute('placeholder')) el.setAttribute('placeholder', text);
      else el.textContent = text;
    } else if (el.tagName === 'OPTION') {
      el.textContent = text;
    } else {
      el.textContent = text;
    }
    n += 1;
  });
  return n;
}

/**
 * "Concluídos X de 25 · N N/A · M recoletar · perfil Y" — medido, N/A e
 * recoleta são 3 contagens distintas (§4 da UX spec: misturar medido+N/A
 * num único número esconde o estado real do levantamento). Segmentos de
 * N/A/recoleta só aparecem quando > 0, para não poluir o caso limpo.
 * @param {{ measured?: number, done?: number, total: number, na?: number, recollect?: number, extraDone?: number, projectObjective?: string|null, profileId?: string }} stats
 * @param {string} [locale]
 */
export function formatGuideProgress(stats, locale) {
  const measured = stats.measured ?? stats.done ?? 0;
  const na = stats.na ?? 0;
  const recollect = stats.recollect ?? 0;
  const extraDone = stats.extraDone ?? 0;
  const parts = [
    t('guide.progress', locale, { measured: String(measured), total: String(stats.total) }),
  ];
  if (na > 0) parts.push(t('guide.progress.na', locale, { na: String(na) }));
  if (recollect > 0) {
    parts.push(t('guide.progress.recollect', locale, { recollect: String(recollect) }));
  }
  if (extraDone > 0) {
    parts.push(t('guide.progress.extra', locale, { extra: String(extraDone) }));
  }
  if (stats.projectObjective) {
    parts.push(
      t('guide.progress.project', locale, {
        project: systemText(stats.projectObjective, locale),
      })
    );
    return parts.join(' · ');
  }
  const rawPid = stats.profileId || '—';
  const profileKey = `profiles.profile.${rawPid}.label`;
  const profileLabel = UI_STRINGS[profileKey] ? t(profileKey, locale) : rawPid;
  parts.push(t('guide.progress.profile', locale, { profileId: profileLabel }));
  return parts.join(' · ');
}

export function localizeGuideStep(step, locale) {
  const loc = normalizeUiLocale(locale);
  if (loc === 'pt-BR') return step;
  const out = { ...step };
  for (const field of ['title', 'why', 'how', 'toolTip', 'section']) {
    const key = `guide.step.${step.id}.${field}`;
    if (UI_STRINGS[key]) out[field] = t(key, loc);
  }
  return out;
}

/**
 * @param {string} profileId
 * @param {string} fallback pt-BR original (usado se a chave não existir)
 * @param {string} [locale]
 */
export function tProfileLabel(profileId, fallback, locale) {
  const key = `profiles.profile.${profileId}.label`;
  const val = t(key, locale);
  return val.startsWith(I18N_MISSING_PREFIX) ? fallback || profileId : val;
}

export function tProfileDesc(profileId, fallback, locale) {
  const key = `profiles.profile.${profileId}.desc`;
  const val = t(key, locale);
  return val.startsWith(I18N_MISSING_PREFIX) ? fallback : val;
}

export function tModuleLabel(moduleId, locale) {
  return t(`profiles.module.${moduleId}.label`, locale) || moduleId;
}

/**
 * @param {string} moduleId
 * @param {string} fallback pt-BR original (usado se a chave não existir)
 * @param {string} [locale]
 */
export function tModuleHint(moduleId, fallback, locale) {
  const val = t(`profiles.module.${moduleId}.hint`, locale);
  return val.startsWith(I18N_MISSING_PREFIX) ? fallback : val;
}

/**
 * @param {string} moduleId
 * @param {string} fallback pt-BR original (usado se a chave não existir)
 * @param {string} [locale]
 */
export function tModuleFixedLabel(moduleId, fallback, locale) {
  const val = t(`profiles.module.${moduleId}.fixedGuideLabel`, locale);
  return val.startsWith(I18N_MISSING_PREFIX) ? fallback : val;
}

export function tQtyLabel(qtyKey, locale) {
  return t(`profiles.qty.${qtyKey}.label`, locale) || qtyKey;
}

/**
 * Texto longo do “i” ao lado do seletor de quantidade (não fica visível na linha).
 * @param {string} qtyKey
 * @param {string} fallback
 * @param {string} [locale]
 */
export function tQtyTitle(qtyKey, fallback, locale) {
  const val = t(`profiles.qty.${qtyKey}.title`, locale);
  return val.startsWith(I18N_MISSING_PREFIX) ? fallback : val;
}

/**
 * @param {string} measureId
 * @param {string} fallback pt-BR original (MEASURE_ROLES[id].label, ou o
 *   default de getMeasureRole se o id não estiver no catálogo domain)
 * @param {string} [locale]
 */
export function tMeasureLabel(measureId, fallback, locale) {
  const val = t(`measure.role.${measureId}.label`, locale);
  return val.startsWith(I18N_MISSING_PREFIX) ? fallback : val;
}

/** @param {string} [locale] */
export function tAxisWord(locale) {
  return t('measure.axisWord', locale);
}

export function getGlossaryEntries(locale) {
  return [
    { id: 'npa', term: t('glossary.npa.term', locale), def: t('glossary.npa.def', locale) },
    { id: 'int', term: t('glossary.int.term', locale), def: t('glossary.int.def', locale) },
    { id: 'ext', term: t('glossary.ext.term', locale), def: t('glossary.ext.def', locale) },
    { id: 'datum', term: t('glossary.datum.term', locale), def: t('glossary.datum.def', locale) },
  ];
}

export function glossaryTitle(locale, compact = false) {
  return t(compact ? 'glossary.title' : 'glossary.titleFull', locale);
}

export function formatAiProxyStatusMessage(st, locale) {
  const loc = normalizeUiLocale(locale);
  const n = Number(st.widePhotoCount) || 0;
  const max = Number(st.maxWide) || 5;
  if (st.lanBlocked) return t('ai.status.lanBlocked', loc);
  if (!st.reachable) return t('ai.status.unreachable', loc);
  if (!st.configured) return t('ai.status.noKey', loc);
  const ready = t('ai.status.ready', loc);
  const models = [st.chatModel, st.imageModel].filter(Boolean).join(' / ');
  if (loc === 'en-US') {
    return `${ready}${models ? ` (${models})` : ''} — asbuildo/.env. Wide photos: ${n}/${max}${
      n ? ' (CCW → Imagine → analysis → suggestion; confirmation required)' : ' — still needed'
    }.`;
  }
  return `${ready}${models ? ` (${models})` : ''} — asbuildo/.env. Fotos amplas: ${n}/${max}${
    n ? ' (anti-horário → Imagine → análise → sugestão; confirmação obrigatória)' : ' — ainda falta'
  }.`;
}

export { measurementPhotoText } from './measurementPhotoI18n.js';
