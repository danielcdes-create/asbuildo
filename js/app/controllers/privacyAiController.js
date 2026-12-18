// @ts-check
import { sessionForPhotoSync } from '../../domain/photoManagement.js';
import { prepareLegacyMedia } from '../adapters/legacyMediaAdapter.js';
/**
 * Controller testável: privacidade + pipeline IA (sem DOM).
 */

import {
  listWidePhotos,
  listClarifiedPhotos,
  setClarifiedPhotosFromPipeline,
  MAX_WIDE_PHOTOS,
} from '../../domain/session.js';
import {
  mergeAnalysisIntoScope,
  applyAnalysisToSession,
  diffSurveyScopes,
  buildPartialSuggestedScope,
} from '../../domain/aiScope.js';
import {
  grantAiPhotoConsent,
  hasAiPhotoConsent,
  revokeAiPhotoConsent,
  revokeVoiceCloudConsent,
} from '../../domain/privacy.js';
import { isSafeImageDataUrl } from '../../domain/mediaPolicy.js';
import { formatAiProxyStatusMessage, t } from '../../domain/i18n.js';
import { loadSyncToken } from '../../domain/sessionSync.js';

export const AI_AUTO_PREF_KEY = 'asbuildo_ai_auto_pipeline';

/**
 * Orçamento seguro (bytes) pro corpo de /api/ai/pipeline: abaixo do limite
 * real do servidor (AI_BODY_MAX_BYTES = 5MB em scripts/dev-server.mjs), com
 * margem pro overhead do JSON (currentScope etc.). Cada foto ampla já é
 * comprimida para no máx. ~900KB (ver PHOTO_MAX_DATA_URL_CHARS em
 * domain/photo.js), então 5 fotos somam no pior caso ~4,3MB — esta checagem
 * client-side pega qualquer payload que ainda assim passe disso ANTES de
 * tentar a rede, em vez de deixar a conexão cair no meio do upload (visto
 * como "Failed to fetch" sem explicação em Wi-Fi real — achado 2026-08-08).
 */
export const AI_PIPELINE_MAX_PAYLOAD_BYTES = 4_700_000;

/**
 * @param {import('../store.js').AppStore} store
 * @param {{
 *   network: ReturnType<typeof import('../adapters/networkAdapter.js').createNetworkAdapter>,
 *   persist: () => { ok: boolean, error?: string },
 *   storage?: ReturnType<typeof import('../adapters/storageAdapter.js').createStorageAdapter>,
 *   confirm?: (msg: string) => boolean | Promise<boolean>,
 *   localStorage?: Storage,
 *   navigator?: Navigator,
 * }} deps
 */
export function createPrivacyAiController(store, deps) {
  const confirmFn = deps.confirm ?? ((msg) => globalThis.confirm(msg));
  const ls = deps.localStorage ?? globalThis.localStorage;
  const nav = deps.navigator ?? globalThis.navigator;

  function locale() {
    return store.getState().session?.settings?.locale;
  }

  function syncToken() {
    return loadSyncToken(ls);
  }

  function collectSessionPhotos() {
    const { session } = store.getState();
    const seen = new Set();
    return listWidePhotos(sessionForPhotoSync(session))
      .filter((photo) => {
        if (!isSafeImageDataUrl(photo.dataUrl) || seen.has(photo.dataUrl)) return false;
        seen.add(photo.dataUrl);
        return true;
      })
      .slice(0, MAX_WIDE_PHOTOS);
  }

  function isAiAutoPipelineEnabled(checked) {
    if (typeof checked === 'boolean') return checked;
    return Boolean(checked);
  }

  function loadAiAutoPref() {
    try {
      return ls.getItem(AI_AUTO_PREF_KEY) === '1';
    } catch {
      return false;
    }
  }

  function saveAiAutoPref(checked) {
    try {
      ls.setItem(AI_AUTO_PREF_KEY, checked ? '1' : '0');
    } catch {
      /* ignore */
    }
  }

  function shouldAutoRunAiPipeline(checkboxChecked) {
    const state = store.getState();
    return (
      isAiAutoPipelineEnabled(checkboxChecked) && state.aiProxyAvailable && !state.aiPipelineRunning
    );
  }

  function finishGrantAiPhotoConsent() {
    const saved = grantAiPhotoConsent(ls);
    if (!saved.ok) return { ok: false, granted: false, error: saved.error };
    return { ok: true, granted: true };
  }

  /**
   * @param {{ confirmed?: boolean, message?: string }} [opts]
   */
  function ensureAiPhotoConsent(opts = {}) {
    if (hasAiPhotoConsent(ls)) return { ok: true, granted: true };
    const accepted =
      opts.confirmed === true ? true : confirmFn(opts.message || t('ai.consent.dialog', locale()));
    if (accepted && typeof (/** @type {any} */ (accepted).then) === 'function') {
      return /** @type {Promise<boolean>} */ (/** @type {unknown} */ (accepted)).then((ok) =>
        ok ? finishGrantAiPhotoConsent() : { ok: false, granted: false, reason: 'denied' }
      );
    }
    if (!accepted) return { ok: false, granted: false, reason: 'denied' };
    return finishGrantAiPhotoConsent();
  }

  /**
   * @param {{ confirmed?: boolean, scopeOverride?: import('../../domain/profiles.js').SurveyScope }} [opts]
   */
  function applyAiSuggestedScope(opts = {}) {
    if (opts.confirmed !== true) {
      return { ok: false, reason: 'not_confirmed' };
    }
    const state = store.getState();
    if (!state.lastAiSuggestedScope && !state.lastAiAnalysis) {
      return { ok: false, reason: 'no_suggestion' };
    }
    const result = applyAnalysisToSession(state.session, state.lastAiAnalysis, {
      suggestedScope: opts.scopeOverride || state.lastAiSuggestedScope || undefined,
      applyProfile: false,
      fillDescription: 'if_empty',
    });
    const session = result.session;
    store.setState({
      session,
      lastAiSuggestedScope: result.after,
    });
    let saved;
    try {
      saved = deps.persist();
    } catch (error) {
      saved = { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
    if (!saved?.ok) {
      store.setState({
        session: state.session,
        lastAiSuggestedScope: state.lastAiSuggestedScope,
        lastAiAnalysis: state.lastAiAnalysis,
      });
      return { ok: false, reason: 'storage_failed', error: saved?.error };
    }
    return {
      ok: true,
      diff: result.diff,
      descriptionFilled: Boolean(result.descriptionFilled),
      session,
    };
  }

  async function refreshAiStatus() {
    const { session } = store.getState();
    const loc = session?.settings?.locale || 'pt-BR';
    const n = listWidePhotos(session).length;
    if (typeof nav !== 'undefined' && nav.onLine === false) {
      store.setState({ aiProxyAvailable: false });
      return {
        aiProxyAvailable: false,
        message: t('ai.status.offline', loc, {
          n: String(n),
          max: String(MAX_WIDE_PHOTOS),
        }),
      };
    }
    try {
      let res = await deps.network.fetchAiStatus({ token: syncToken() });
      if (res.status === 401) {
        const sessionResponse = await deps.network.fetchDevSession({ token: syncToken() });
        if (sessionResponse.ok) {
          res = await deps.network.fetchAiStatus({ token: syncToken() });
        }
      }
      if (res.status === 403) {
        // Servidor alcançado mas peer não autorizado (LAN mode desligado,
        // ou peer fora da rede privada mesmo com o modo ligado). Mensagem
        // específica em vez do genérico "servidor não alcançado", que
        // induz o usuário a tentar reiniciar um servidor que já está rodando.
        store.setState({ aiProxyAvailable: false });
        return {
          aiProxyAvailable: false,
          lanBlocked: true,
          message: formatAiProxyStatusMessage(
            { reachable: false, lanBlocked: true, widePhotoCount: n, maxWide: MAX_WIDE_PHOTOS },
            loc
          ),
        };
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const st = await res.json();
      store.setState({ aiProxyAvailable: Boolean(st.configured) });
      return {
        aiProxyAvailable: Boolean(st.configured),
        message: formatAiProxyStatusMessage(
          {
            reachable: true,
            configured: Boolean(st.configured),
            chatModel: st.chatModel,
            imageModel: st.imageModel,
            message: st.message,
            widePhotoCount: n,
            maxWide: MAX_WIDE_PHOTOS,
          },
          loc
        ),
      };
    } catch {
      store.setState({ aiProxyAvailable: false });
      return {
        aiProxyAvailable: false,
        message: formatAiProxyStatusMessage(
          { reachable: false, widePhotoCount: n, maxWide: MAX_WIDE_PHOTOS },
          loc
        ),
      };
    }
  }

  /**
   * Offline: entra na fila em vez de só falhar (§7.7 da UX spec) — não
   * tenta o fetch, marca `aiPipelineQueued` e devolve `reason:'offline'`.
   * Quem já escuta o evento `online` (domShell.js) reexecuta 1× ao voltar
   * a rede, sem exigir clique novo do usuário.
   */
  async function onAiPipeline() {
    const initialState = store.getState();
    const initialPhotos = collectSessionPhotos().map((p) => p.dataUrl);
    if (!initialPhotos.length) {
      return { ok: false, reason: 'no_photos' };
    }
    const initialBytes = initialPhotos.reduce((sum, p) => sum + p.length, 0);
    if (initialBytes > AI_PIPELINE_MAX_PAYLOAD_BYTES) {
      return { ok: false, reason: 'too_large', payloadBytes: initialBytes };
    }
    if (initialState.aiPipelineRunning) return { ok: false, reason: 'running' };
    if (typeof nav !== 'undefined' && nav.onLine === false) {
      store.setState({ aiPipelineQueued: true });
      return { ok: false, reason: 'offline', queued: true };
    }
    const originSessionId = initialState.session?.id;
    const originEpoch = initialState.sessionEpoch;
    const originWipeEpoch = initialState.wipeEpoch || 0;
    store.setState({ aiPipelineQueued: false });
    if (!hasAiPhotoConsent(ls)) {
      const accepted = await Promise.resolve(confirmFn(t('ai.consent.dialog', locale())));
      if (!accepted) {
        return {
          ok: false,
          reason: 'consent',
          consent: { ok: false, granted: false, reason: 'denied' },
        };
      }
      const afterModal = store.getState();
      if (
        afterModal.wipeInProgress ||
        (afterModal.wipeEpoch || 0) !== originWipeEpoch ||
        (originSessionId &&
          (afterModal.session?.id !== originSessionId || afterModal.sessionEpoch !== originEpoch))
      ) {
        return {
          ok: false,
          reason: 'session_switched',
          error: t('ai.pipeline.sessionSwitched', locale()),
        };
      }
      const consent = await Promise.resolve(ensureAiPhotoConsent({ confirmed: true }));
      if (!consent.ok) return { ok: false, reason: 'consent', consent };
    }

    const state = store.getState();
    if (
      state.wipeInProgress ||
      (state.wipeEpoch || 0) !== originWipeEpoch ||
      (originSessionId &&
        (state.session?.id !== originSessionId || state.sessionEpoch !== originEpoch))
    ) {
      return {
        ok: false,
        reason: 'session_switched',
        error: t('ai.pipeline.sessionSwitched', locale()),
      };
    }
    const sentPhotos = collectSessionPhotos();
    const photos = sentPhotos.map((p) => p.dataUrl);
    if (!photos.length) {
      return { ok: false, reason: 'no_photos' };
    }
    const payloadBytes = photos.reduce((sum, p) => sum + p.length, 0);
    if (payloadBytes > AI_PIPELINE_MAX_PAYLOAD_BYTES) {
      return { ok: false, reason: 'too_large', payloadBytes };
    }
    if (state.aiPipelineRunning) return { ok: false, reason: 'running' };
    store.setState({
      aiPipelineRunning: true,
      lastAiAnalysis: null,
      lastAiSuggestedScope: null,
    });

    try {
      const res = await deps.network.fetchAiPipeline(
        {
          images: photos,
          profileHint: state.session.surveyScope?.profileId || 'generic',
          currentScope: state.session.surveyScope,
          applyProfile: false,
        },
        { token: syncToken() }
      );
      if (res.status === 403) {
        // Mesmo achado do refreshAiStatus: peer não autorizado (LAN mode
        // desligado no servidor, ou peer fora da rede privada).
        throw new Error(t('ai.status.lanBlocked', locale()));
      }
      const data = await res.json().catch(() => ({}));
      const live = store.getState();
      if (
        originSessionId &&
        (live.session?.id !== originSessionId || live.sessionEpoch !== originEpoch)
      ) {
        return {
          ok: false,
          reason: 'session_switched',
          error: t('ai.pipeline.sessionSwitched', locale()),
        };
      }

      const clarifiedList = (Array.isArray(data.clarified) ? data.clarified : []).filter(
        (c) => !c?.error
      );
      if (clarifiedList.length) {
        // Usa o estado ATUAL (não `state`, capturado antes do await de rede
        // acima) — do contrário, edições feitas pelo usuário enquanto o
        // pipeline estava em voo seriam descartadas por este merge baseado
        // em sessão obsoleta (achado #3 da auditoria 2026-07-25).
        await prepareLegacyMedia(clarifiedList);
        if (
          store.getState().session.id !== originSessionId ||
          store.getState().sessionEpoch !== originEpoch
        )
          throw new Error('O ambiente mudou durante a gravação.');
        const previous = store.getState().session;
        const permitted = new Set(collectSessionPhotos().map((p) => p.id));
        const results = clarifiedList.flatMap((croqui, i) => {
          const source = sentPhotos[croqui.sourceIndex ?? i];
          return source && permitted.has(source.id)
            ? [{ ...croqui, sourceImageId: source.id }]
            : [];
        });
        if (results.length) {
          const session = setClarifiedPhotosFromPipeline(previous, results);
          store.setState({ session });
          try {
            const saved = deps.persist();
            if (!saved.ok) throw new Error(saved.error || 'Não foi possível salvar os croquis.');
          } catch (error) {
            store.setState({ session: previous });
            throw error;
          }
        }
      }

      const loc = locale();
      if (!res.ok || data.ok === false) {
        const nCl = listClarifiedPhotos(store.getState().session).length;
        throw new Error(
          (data.error || t('ai.pipeline.httpFail', loc, { status: String(res.status) })) +
            (nCl ? t('ai.pipeline.sketchesKept', loc, { n: String(nCl) }) : '')
        );
      }

      const lastAiAnalysis = data.analysis || null;
      let lastAiSuggestedScope = data.suggestedScope || null;
      if (!lastAiSuggestedScope && lastAiAnalysis) {
        lastAiSuggestedScope = mergeAnalysisIntoScope(
          store.getState().session.surveyScope,
          lastAiAnalysis
        );
      }
      store.setState({ lastAiAnalysis, lastAiSuggestedScope });

      const pendingDiff = diffSurveyScopes(
        store.getState().session.surveyScope,
        lastAiSuggestedScope || store.getState().session.surveyScope
      );

      const nCl = listClarifiedPhotos(store.getState().session).length;
      const lines = [];
      lines.push(t('ai.pipeline.photosAnalyzed', loc, { n: String(photos.length) }));
      lines.push(
        nCl
          ? t('ai.pipeline.sketchesSaved', loc, { n: String(nCl) })
          : t('ai.pipeline.noSketch', loc)
      );
      if (data.analysis?.summary) lines.push(data.analysis.summary);
      lines.push(
        t('ai.pipeline.confidence', loc, {
          pct: ((data.analysis?.confidence ?? 0) * 100).toFixed(0),
        })
      );
      const omit = data.analysis?.omitModules || [];
      if (omit.length) {
        lines.push(t('ai.pipeline.omit', loc, { list: omit.join(', ') }));
      }
      const els = data.analysis?.elements || {};
      const present = Object.entries(els)
        .filter(([, v]) => v && v.present)
        .map(([k, v]) => `${k}${v.count != null ? `×${v.count}` : ''}`);
      if (present.length) {
        lines.push(t('ai.pipeline.present', loc, { list: present.join(', ') }));
      }
      lines.push(t('ai.pipeline.notAppliedYet', loc));
      lines.push(...pendingDiff.lines);
      lines.push(t('ai.pipeline.reviewDiff', loc));

      return {
        ok: true,
        summaryLines: lines,
        statusMessage: t('ai.pipeline.doneStatus', loc, {
          n: String(photos.length),
        }),
        canApply: Boolean(lastAiSuggestedScope),
      };
    } catch (e) {
      if (
        store.getState().session.id !== originSessionId ||
        store.getState().sessionEpoch !== originEpoch
      ) {
        return {
          ok: false,
          reason: 'session_switched',
          error: t('ai.pipeline.sessionSwitched', locale()),
        };
      }
      store.setState({ lastAiAnalysis: null, lastAiSuggestedScope: null });
      return {
        ok: false,
        error: e instanceof Error ? e.message : t('ai.pipeline.failManual', locale()),
      };
    } finally {
      if (store.getState().sessionEpoch === originEpoch)
        store.setState({ aiPipelineRunning: false });
    }
  }

  function buildApplyScopeConfirmMessage() {
    const state = store.getState();
    if (!state.lastAiSuggestedScope && !state.lastAiAnalysis) return null;
    const pendingScope =
      state.lastAiSuggestedScope ||
      (state.lastAiAnalysis
        ? mergeAnalysisIntoScope(state.session.surveyScope, state.lastAiAnalysis)
        : state.session.surveyScope);
    const pendingDiff = diffSurveyScopes(state.session.surveyScope, pendingScope);
    return t('ai.apply.confirm', locale(), {
      diff: pendingDiff.lines.join('\n'),
    });
  }

  return {
    collectSessionPhotoDataUrls: () => collectSessionPhotos().map((p) => p.dataUrl),
    isAiAutoPipelineEnabled,
    loadAiAutoPref,
    saveAiAutoPref,
    shouldAutoRunAiPipeline,
    ensureAiPhotoConsent,
    applyAiSuggestedScope,
    refreshAiStatus,
    onAiPipeline,
    buildApplyScopeConfirmMessage,
    hasAiPhotoConsent: (s = ls) => hasAiPhotoConsent(s),
    grantAiPhotoConsent: (s = ls, now = undefined) => grantAiPhotoConsent(s, now),
    revokeAiPhotoConsent: (s = ls) => revokeAiPhotoConsent(s),
    revokeVoiceCloudConsent: (s = ls) => revokeVoiceCloudConsent(s),
    diffSurveyScopes,
    mergeAnalysisIntoScope,
    applyAnalysisToSession,
    buildPartialSuggestedScope,
  };
}
