// @ts-check
/**
 * Auditoria de sessão + catálogo: integra dados, corrige inconsistências sanáveis.
 * Chamada no hydrate e ao entrar na revisão.
 */

import {
  migrateMeasureIdsDetailed,
  resolveCanonicalMeasureId,
  isCustomMeasureId,
} from './measureIds.js';
import {
  normalizeSurveyScope,
  isStepActive,
  inferModuleFromId,
  STEP_MODULES,
  parseCountableStep,
  COUNTABLE_KINDS,
} from './profiles.js';
import { createProjectSettings } from './settings.js';
import { faceAppliesToMeasure, defaultFaceForMeasure, normalizeFace } from './intExt.js';
import {
  computeFloorLevelness,
  computeWallPlumb,
  evaluatePlumbPublication,
  isPlumbDeviationMeasureId,
  plumbMeasureCollectsMinPosition,
  resolveEffectivePlumbSpanMm,
  WALL_PLUMB_LIMIT_ABS_MM,
  WALL_PLUMB_LIMIT_MM_PER_M,
} from './plumb.js';
import { GUIDE_STEPS } from './guide.js';
import { buildProElevationModel } from './proElevationModel.js';
import {
  stepsFromProSequence,
  listOpeningWallRuns,
  walkProSequence,
  PRO_TURN_SUM_TOL_DEG,
} from './proSequence.js';
import { stepsFromSpatialLayout } from './spatialLayout.js';
import { activeSurveyProject, allFocusedProjectSteps, isFocusedProject } from './surveyProjects.js';
import { roundToPrecision } from './units.js';
import { isLocalMediaRef } from './localMediaCodec.js';
import { isSafeImageDataUrl } from './mediaPolicy.js';
import { normalizeSessionSlopes } from './slope.js';
import { normalizePlanningZones, stripOrphanZoneMeasureRefs } from './planningZones.js';
import { hasDurableImagineRef, hasWidePhoto } from './sessionPhotos.js';
import { isActiveMeasure, measureEvidenceIssues } from './measureAvailability.js';

/**
 * @typedef {{
 *   code: string,
 *   severity: 'info'|'warn'|'error',
 *   message: string,
 *   fixed?: boolean,
 *   detail?: string,
 * }} AuditFinding
 */

/** Limite de |D1 − D2| no vão (mais apertado que as diagonais do ambiente, 30 mm). */
export const OPENING_DIAGONAL_SPREAD_MM = 15;

const OPENING_DIAGONAL_RE = /^(?:pro_)?(door|window|cabinet_run)_(\d+)_diagonal_([12])$/;

/**
 * @typedef {{
 *   type: string,
 *   n: string,
 *   id: string,
 *   title: string,
 *   source: 'catalog'|'pro',
 *   d1Mm: number|null,
 *   d2Mm: number|null,
 *   spreadMm: number|null,
 *   spreadOk?: boolean|null,
 *   squareOk: boolean|null,
 *   geometryStatus?: string,
 *   hypothesis?: string,
 *   thresholdMm: number,
 *   d1Id: string,
 *   d2Id: string,
 *   pointsConfirmed?: boolean,
 *   planeConfirmed?: boolean,
 * }} OpeningSquareProof
 */

/**
 * Provas de esquadro por vão (porta/janela/corrida), catálogo e Modo Pro.
 * Não inclui as diagonais do ambiente (`diagonal_1` / `diagonal_2`).
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {OpeningSquareProof[]}
 */
export function listOpeningSquareProofs(session) {
  const measures =
    session?.measures && typeof session.measures === 'object' ? session.measures : {};
  if (session && isFocusedProject(session)) {
    const proj = activeSurveyProject(session);
    const d1Id = `target_${proj.id}::diagonal_a`;
    const d2Id = `target_${proj.id}::diagonal_b`;
    const e1 = measures[d1Id] || measures[`target_${proj.id}_diagonal_a`];
    const e2 = measures[d2Id] || measures[`target_${proj.id}_diagonal_b`];
    const d1Mm = e1 && isActiveMeasure(e1) && Number.isFinite(e1.asBuiltMm) ? e1.asBuiltMm : null;
    const d2Mm = e2 && isActiveMeasure(e2) && Number.isFinite(e2.asBuiltMm) ? e2.asBuiltMm : null;
    if (d1Mm == null && d2Mm == null) return [];
    const spreadMm = d1Mm != null && d2Mm != null ? Math.abs(d1Mm - d2Mm) : null;
    const spreadOk = spreadMm != null ? spreadMm <= OPENING_DIAGONAL_SPREAD_MM : null;
    const pointsConfirmed = Boolean(
      (e1 && isActiveMeasure(e1) && e1.pointsConfirmed) ||
      (e2 && isActiveMeasure(e2) && e2.pointsConfirmed)
    );
    const planeConfirmed = Boolean(
      (e1 && isActiveMeasure(e1) && e1.planeConfirmed) ||
      (e2 && isActiveMeasure(e2) && e2.planeConfirmed)
    );
    const geometryConfirmed = Boolean(pointsConfirmed && planeConfirmed);
    return [
      {
        type: proj.kind,
        n: '1',
        id: proj.id,
        title: proj.name || proj.id,
        source: 'catalog',
        d1Mm,
        d2Mm,
        spreadMm,
        spreadOk,
        squareOk: geometryConfirmed ? spreadOk === true : null,
        geometryStatus: geometryConfirmed
          ? spreadOk === false
            ? 'fail'
            : spreadOk === true
              ? 'pass'
              : 'insufficient_data'
          : 'insufficient_data',
        hypothesis: 'opening_rectangle',
        pointsConfirmed,
        planeConfirmed,
        thresholdMm: OPENING_DIAGONAL_SPREAD_MM,
        d1Id,
        d2Id,
      },
    ];
  }
  /** @type {Map<string, OpeningSquareProof>} */
  const byKey = new Map();
  for (const [id, entry] of Object.entries(measures)) {
    const m = id.match(OPENING_DIAGONAL_RE);
    if (!m || !entry || typeof entry !== 'object') continue;
    const active = isActiveMeasure(entry);
    const type = m[1];
    const n = m[2];
    const which = m[3];
    const source = id.startsWith('pro_') ? 'pro' : 'catalog';
    const key = `${source}:${type}_${n}`;
    const prev = byKey.get(key) || {
      type,
      n,
      id: `${type}_${n}`,
      title: titleForOpeningSquare(type, n),
      source,
      d1Mm: null,
      d2Mm: null,
      spreadMm: null,
      spreadOk: null,
      squareOk: null,
      geometryStatus: 'insufficient_data',
      hypothesis: 'opening_rectangle',
      pointsConfirmed: false,
      planeConfirmed: false,
      thresholdMm: OPENING_DIAGONAL_SPREAD_MM,
      d1Id: source === 'pro' ? `pro_${type}_${n}_diagonal_1` : `${type}_${n}_diagonal_1`,
      d2Id: source === 'pro' ? `pro_${type}_${n}_diagonal_2` : `${type}_${n}_diagonal_2`,
    };
    const val = active && Number.isFinite(entry.asBuiltMm) ? entry.asBuiltMm : null;
    if (which === '1') prev.d1Mm = val;
    else prev.d2Mm = val;
    if (active) {
      prev.pointsConfirmed = Boolean(prev.pointsConfirmed || entry.pointsConfirmed);
      prev.planeConfirmed = Boolean(prev.planeConfirmed || entry.planeConfirmed);
    }
    byKey.set(key, prev);
  }
  const out = [];
  for (const row of byKey.values()) {
    if (row.d1Mm == null && row.d2Mm == null) continue;
    if (row.d1Mm != null && row.d2Mm != null) {
      row.spreadMm = Math.abs(row.d1Mm - row.d2Mm);
      row.spreadOk = row.spreadMm <= OPENING_DIAGONAL_SPREAD_MM;
    }
    const geometryConfirmed = Boolean(row.pointsConfirmed && row.planeConfirmed);
    row.geometryStatus = geometryConfirmed
      ? row.spreadOk === false
        ? 'fail'
        : row.spreadOk === true
          ? 'pass'
          : 'insufficient_data'
      : 'insufficient_data';
    row.hypothesis = 'opening_rectangle';
    row.squareOk = geometryConfirmed ? row.spreadOk === true : null;
    out.push(row);
  }
  return out.sort((a, b) => a.id.localeCompare(b.id) || a.source.localeCompare(b.source));
}

/**
 * @param {string} type
 * @param {string} n
 */
function titleForOpeningSquare(type, n) {
  const labels = { door: 'Porta', window: 'Janela', cabinet_run: 'Corrida de armário' };
  return `${labels[type] || type} ${n}`;
}

/**
 * @typedef {{
 *   findings: AuditFinding[],
 *   session: any,
 *   fixedCount: number,
 * }} AuditResult
 */

/**
 * Normaliza e corrige uma sessão (medidas, scope, faces, aliases).
 * @param {any} session
 * @param {{ autoFix?: boolean, catalogSteps?: {id:string,kind?:string,defaultFace?:string|null}[] }} [opts]
 * @returns {AuditResult}
 */
export function auditAndRepairSession(session, opts = {}) {
  const autoFix = opts.autoFix !== false;
  /** @type {AuditFinding[]} */
  const findings = [];
  let fixedCount = 0;

  if (!session || typeof session !== 'object') {
    return {
      findings: [{ code: 'no_session', severity: 'error', message: 'Sessão inválida.' }],
      session,
      fixedCount: 0,
    };
  }

  let s = { ...session };

  // Mídia legada: remove qualquer payload remoto, SVG, MIME falso, assinatura
  // inválida ou imagem acima do teto antes de migrar/mesclar medidas.
  let unsafeMediaCount = 0;
  const safeRecords = (raw, { allowImagineRef = false } = {}) => {
    if (!Array.isArray(raw)) return [];
    return raw.filter((record) => {
      const safe =
        record &&
        typeof record === 'object' &&
        (isSafeImageDataUrl(record.dataUrl) ||
          isLocalMediaRef(record.dataUrl) ||
          (allowImagineRef && hasDurableImagineRef(record)));
      if (!safe) unsafeMediaCount += 1;
      return safe;
    });
  };
  const safeWidePhotos = safeRecords(s.widePhotos);
  const safeClarifiedPhotos = safeRecords(s.clarifiedPhotos, { allowImagineRef: true });
  let safeLegacyWidePhoto =
    typeof s.widePhotoDataUrl === 'string' && s.widePhotoDataUrl ? s.widePhotoDataUrl : null;
  if (
    safeLegacyWidePhoto &&
    !isSafeImageDataUrl(safeLegacyWidePhoto) &&
    !isLocalMediaRef(safeLegacyWidePhoto)
  ) {
    unsafeMediaCount += 1;
    safeLegacyWidePhoto = null;
  }
  const rawMediaMeasures = s.measures && typeof s.measures === 'object' ? s.measures : {};
  /** @type {Record<string, any>} */
  const mediaSafeMeasures = {};
  for (const [key, entry] of Object.entries(rawMediaMeasures)) {
    if (!entry || typeof entry !== 'object') continue;
    mediaSafeMeasures[key] = {
      ...entry,
      attachments: Array.isArray(entry.attachments)
        ? entry.attachments.filter((a) =>
            typeof a?.measurementPhotoId === 'string' &&
            /^[A-Za-z0-9._-]{1,160}$/.test(a.measurementPhotoId)
              ? true
              : safeRecords([a]).length > 0
          )
        : [],
    };
  }
  if (unsafeMediaCount > 0) {
    if (autoFix) {
      s = {
        ...s,
        widePhotos: safeWidePhotos,
        clarifiedPhotos: safeClarifiedPhotos,
        widePhotoDataUrl: safeLegacyWidePhoto,
        widePhotoName: safeLegacyWidePhoto ? s.widePhotoName : null,
        measures: mediaSafeMeasures,
      };
      fixedCount += 1;
    }
    findings.push({
      code: 'unsafe_attachment_stripped',
      severity: 'warn',
      message: `${unsafeMediaCount} mídia(s) legada(s) insegura(s) removida(s).`,
      detail: 'Permitidos: JPEG, PNG, WebP e GIF com MIME/assinatura válidos e tamanho limitado.',
      fixed: autoFix,
    });
  }

  // Settings
  const settings = createProjectSettings({
    ...(s.settings || {}),
    toleranceMm: typeof s.toleranceMm === 'number' ? s.toleranceMm : s.settings?.toleranceMm,
  });
  if (!s.settings || s.toleranceMm !== settings.toleranceMm) {
    if (autoFix) {
      s = { ...s, settings, toleranceMm: settings.toleranceMm };
      fixedCount++;
      findings.push({
        code: 'settings_normalized',
        severity: 'info',
        message: 'Settings/tolerância normalizados.',
        fixed: true,
      });
    }
  } else {
    s = { ...s, settings, toleranceMm: settings.toleranceMm };
  }

  // Scope
  const scope = normalizeSurveyScope(s.surveyScope || { profileId: s.roomType });
  if (JSON.stringify(scope) !== JSON.stringify(s.surveyScope)) {
    if (autoFix) {
      s = { ...s, surveyScope: scope, roomType: scope.profileId };
      fixedCount++;
      findings.push({
        code: 'scope_normalized',
        severity: 'info',
        message: 'Escopo (perfil/módulos/quantidades) normalizado; core forçado.',
        fixed: true,
      });
    }
  } else {
    s = { ...s, surveyScope: scope, roomType: scope.profileId };
  }

  // Migrate measure IDs
  const rawMeasures = s.measures && typeof s.measures === 'object' ? s.measures : {};
  const migration = migrateMeasureIdsDetailed(rawMeasures);
  /** @type {Record<string, any>} */
  let measures = migration.measures;
  if (migration.changed) {
    fixedCount++;
    findings.push({
      code: 'ids_migrated',
      severity: 'info',
      message: 'IDs legados migrados para multi-instância (ex.: wall_A → wall_1).',
      fixed: true,
    });
  }
  for (const conflict of migration.conflicts) {
    findings.push({
      code: 'measure_alias_conflict',
      severity: 'warn',
      message: `[${conflict.canonicalId}] Colisão de aliases (${conflict.sourceIds.join(
        ', '
      )}); mantida a entrada mais completa/recente (${conflict.selectedSourceId}) e unidos notas/anexos seguros.`,
      fixed: true,
      detail: `sources=${conflict.sourceIds.join('|')}; selected=${conflict.selectedSourceId}`,
    });
  }

  const noteLikeStepIds = new Set(
    [
      ...GUIDE_STEPS.filter((st) => st.kind && st.kind !== 'measure').map((st) => st.id),
      ...stepsFromProSequence(s)
        .filter((st) => st.kind && st.kind !== 'measure')
        .map((st) => st.id),
    ].filter(Boolean)
  );
  const isNonNumericStepId = (mid) =>
    noteLikeStepIds.has(mid) ||
    /^(?:safety_|setup_|esquadro|tile_note|extras_intro|ceiling_sampling|ceiling_extremes|ceiling_slope|floor_level_intro|wall_plumb_intro)/.test(
      mid
    ) ||
    /_sink_[^_]+_(?:evidence|definition|note)$/.test(mid) ||
    /_service$/.test(mid);

  // Repair each measure entry
  /** @type {Record<string, any>} */
  const repaired = {};
  for (const [key, entry] of Object.entries(measures)) {
    if (!entry || typeof entry !== 'object') continue;
    const id = resolveCanonicalMeasureId(/** @type {any} */ (entry).id || key);
    /** @type {any} */
    let e = { ...entry, id };

    // Coerência status / N/A / recolecta
    if (e.status === 'unmeasured') {
      e = {
        ...e,
        status: 'unmeasured',
        notApplicable: false,
        measureLater: false,
        needsRecollect: false,
        spreadAccepted: false,
        asBuiltMm: null,
        safeMm: null,
        finalMm: null,
        adoptedValueMm: null,
        adoptionMethod: null,
        adoptionReason: null,
        reading1: null,
        reading2: null,
        reading3: null,
        minMm: null,
        maxMm: null,
        meanMm: null,
        medianMm: null,
        spreadMm: null,
        unmeasuredReason:
          typeof e.unmeasuredReason === 'string' ? e.unmeasuredReason.trim() || null : null,
        evidenceRef: typeof e.evidenceRef === 'string' ? e.evidenceRef.trim() || null : null,
      };
    } else if (e.notApplicable || e.status === 'absent') {
      if (
        e.asBuiltMm != null ||
        e.finalMm != null ||
        e.adoptedValueMm != null ||
        e.reading1 != null ||
        e.reading2 != null ||
        e.reading3 != null ||
        e.needsRecollect
      ) {
        if (autoFix) {
          e = {
            ...e,
            asBuiltMm: null,
            finalMm: null,
            safeMm: null,
            adoptedValueMm: null,
            adoptionMethod: null,
            adoptionReason: null,
            reading1: null,
            reading2: null,
            reading3: null,
            minMm: null,
            maxMm: null,
            meanMm: null,
            medianMm: null,
            spreadMm: null,
            needsRecollect: false,
            notApplicable: true,
            status: 'absent',
            alertAcknowledgedSignature: null,
            alertAcknowledgedAt: null,
          };
          fixedCount++;
          findings.push({
            code: 'na_cleared_numbers',
            severity: 'warn',
            message: `[${id}] N/A tinha números — limpos (não se inventa valor).`,
            fixed: true,
          });
        }
      } else {
        e = {
          ...e,
          notApplicable: true,
          status: 'absent',
          needsRecollect: false,
          alertAcknowledgedSignature: null,
          alertAcknowledgedAt: null,
        };
      }
    } else if (e.measureLater || e.status === 'later') {
      // Writer zera as-built/seguro e pode guardar r1 leftover. Não promover
      // leftover a cota (hydrate autoFix destruía o status later).
      e = {
        ...e,
        status: 'later',
        measureLater: true,
        notApplicable: false,
        needsRecollect: false,
        asBuiltMm: null,
        safeMm: null,
        finalMm: null,
        adoptedValueMm: null,
        adoptionMethod: null,
        adoptionReason: null,
        minMm: null,
        maxMm: null,
        meanMm: null,
        medianMm: null,
        spreadMm: null,
        spreadAccepted: false,
        alertAcknowledgedSignature: null,
        alertAcknowledgedAt: null,
      };
    } else if (
      e.status === 'ok' &&
      e.asBuiltMm == null &&
      !(typeof e.pointFunction === 'string' && e.pointFunction.trim())
    ) {
      const hasNoteOrPhoto =
        (typeof e.notes === 'string' && e.notes.trim().length > 0) ||
        (Array.isArray(e.attachments) && e.attachments.length > 0) ||
        (Array.isArray(e.evidencePhotoIds) && e.evidencePhotoIds.length > 0) ||
        (Array.isArray(e.evidenceLinks) && e.evidenceLinks.length > 0);
      if (isNonNumericStepId(id) && hasNoteOrPhoto) {
        e = {
          ...e,
          status: 'ok',
          needsRecollect: false,
          notApplicable: false,
          adoptedValueMm: null,
        };
      } else {
        e = {
          ...e,
          status: 'pending',
          needsRecollect: false,
          notApplicable: false,
          adoptedValueMm: null,
        };
      }
    } else if (
      e.needsRecollect ||
      e.status === 'recollect' ||
      (e.asBuiltMm == null && e.reading1 != null)
    ) {
      const caps = [e.minMm, e.asBuiltMm, e.reading1, e.reading2, e.reading3].filter(
        (v) => typeof v === 'number' && Number.isFinite(v)
      );
      e = {
        ...e,
        status: 'recollect',
        needsRecollect: true,
        notApplicable: false,
        asBuiltMm: null,
        finalMm: null,
        adoptedValueMm: null,
        safeMm:
          e.safeMm == null || !Number.isFinite(Number(e.safeMm))
            ? null
            : caps.length
              ? Math.min(Number(e.safeMm), ...caps)
              : null,
      };
    } else if (e.asBuiltMm != null) {
      e = { ...e, status: 'ok', notApplicable: false, needsRecollect: false };
      // safeMm = min se faltar
      if (e.safeMm == null && e.minMm != null && autoFix) {
        e = { ...e, safeMm: e.minMm };
        fixedCount++;
        findings.push({
          code: 'safe_from_min',
          severity: 'info',
          message: `[${id}] Seguro (mín) preenchido a partir de minMm.`,
          fixed: true,
        });
      }
      if (e.finalMm == null && autoFix) {
        e = { ...e, finalMm: e.asBuiltMm };
        fixedCount++;
      }
      const currentCanonical = Number(e.asBuiltMm);
      if (Number.isFinite(currentCanonical)) {
        const roundedCanonical = roundToPrecision(currentCanonical, settings.precisionMm);
        const canonicalOutOfGrid = Math.abs(currentCanonical - roundedCanonical) > 1e-9;
        const finalOutOfSync =
          e.finalMm == null ||
          !Number.isFinite(Number(e.finalMm)) ||
          Math.abs(Number(e.finalMm) - roundedCanonical) > 1e-9;
        if (canonicalOutOfGrid || finalOutOfSync) {
          // NT-ASB-VALIDACAO-001 T13: arredondamento de exibição não altera o armazenado.
          if (e.finalMm == null && autoFix) {
            e = { ...e, finalMm: currentCanonical };
            fixedCount++;
          }
          findings.push({
            code: 'canonical_precision_display_only',
            severity: 'info',
            message: `[${id}] Valor armazenado ${currentCanonical} mm; exibição na grade ${settings.precisionMm} mm = ${roundedCanonical} mm. Validação usa o armazenado.`,
            fixed: false,
          });
        }
        if (
          autoFix &&
          e.safeMm != null &&
          Number.isFinite(Number(e.safeMm)) &&
          Number(e.safeMm) >
            Math.min(
              currentCanonical,
              e.minMm ?? Infinity,
              ...[e.reading1, e.reading2, e.reading3].filter(
                (v) => typeof v === 'number' && Number.isFinite(v)
              )
            )
        ) {
          // safe acima do as-built / mínimo observado (legado / quantização) → clamp.
          e = {
            ...e,
            safeMm: Math.min(
              Number(e.safeMm),
              e.minMm ?? Infinity,
              currentCanonical,
              ...[e.reading1, e.reading2, e.reading3].filter(
                (v) => typeof v === 'number' && Number.isFinite(v)
              )
            ),
          };
          fixedCount++;
          findings.push({
            code: 'safe_clamped_to_asbuilt',
            severity: 'info',
            message: `[${id}] safeMm ajustado para não exceder asBuiltMm (${roundedCanonical} mm).`,
            fixed: true,
          });
        }
      }
    } else if (
      e.reading1 == null &&
      e.reading2 == null &&
      e.reading3 == null &&
      e.asBuiltMm == null &&
      !(typeof e.pointFunction === 'string' && e.pointFunction.trim())
    ) {
      const hadOrphanAdoption = Boolean(
        e.adoptionMethod != null ||
        e.adoptionReason != null ||
        e.adoptedValueMm != null ||
        e.acquisitionCriterion != null ||
        e.spreadException != null
      );
      e = {
        ...e,
        status: 'pending',
        minMm: null,
        maxMm: null,
        meanMm: null,
        medianMm: null,
        asBuiltMm: null,
        safeMm: null,
        finalMm: null,
        spreadMm: null,
        adoptedValueMm: null,
        adoptionMethod: null,
        adoptionReason: null,
        spreadException: null,
        alertAcknowledgedSignature: null,
        alertAcknowledgedAt: null,
        usedMedianForOutlier: false,
        needsRecollect: false,
        spreadAccepted: false,
        notApplicable: false,
        measureLater: false,
        ...(hadOrphanAdoption ? { instrument: null } : {}),
      };
      if (hadOrphanAdoption) {
        delete e.acquisitionCriterion;
        delete e.instrumentResolutionMm;
        delete e.instrumentDeclaredAccuracyMm;
        if (autoFix) fixedCount++;
      }
    }

    const evidenceIssues = measureEvidenceIssues(e);
    if (evidenceIssues.length) {
      e = { ...e, evidenceIssues };
      findings.push({
        code: 'measurement_evidence_inconsistent',
        severity: 'error',
        detail: id,
        message: `[${id}] Evidência preservada em quarentena: ${evidenceIssues.join('; ')}.`,
        fixed: false,
      });
    } else if (e.evidenceIssues) {
      const rest = { ...e };
      delete rest.evidenceIssues;
      e = rest;
    }

    // Face Int/Ext — nunca em N/A/ausente; default só em medidas “vivas”
    if (e.notApplicable || e.status === 'absent') {
      if (e.face != null && autoFix) {
        e = { ...e, face: null };
        fixedCount++;
        findings.push({
          code: 'face_cleared_na',
          severity: 'info',
          message: `[${id}] Face removida de medida N/A.`,
          fixed: true,
        });
      }
    } else if (faceAppliesToMeasure(id)) {
      const face = normalizeFace(e.face);
      if (!face) {
        const def = defaultFaceForMeasure(id);
        if (def && autoFix) {
          e = { ...e, face: def };
          fixedCount++;
          findings.push({
            code: 'face_defaulted',
            severity: 'info',
            message: `[${id}] Face padrão ${def === 'int' ? 'Int (Lint)' : 'Ext (Lext)'} aplicada.`,
            fixed: true,
          });
        }
      } else {
        e = { ...e, face };
      }
    } else if (e.face != null && autoFix) {
      e = { ...e, face: null };
      fixedCount++;
      findings.push({
        code: 'face_cleared',
        severity: 'info',
        message: `[${id}] Face Int/Ext removida (não se aplica a este tipo).`,
        fixed: true,
      });
    }

    // custom label só em custom_*
    if (e.customLabel && !isCustomMeasureId(id) && !String(id).startsWith('custom_')) {
      // keep — user may have named something; only warn
      findings.push({
        code: 'custom_label_on_catalog',
        severity: 'info',
        message: `[${id}] Tem rótulo custom em id de catálogo (ok se intencional).`,
      });
    }

    if (repaired[id] && repaired[id].asBuiltMm != null && e.asBuiltMm == null) {
      // keep better entry
      findings.push({
        code: 'dup_id_keep_filled',
        severity: 'warn',
        message: `[${id}] Duplicata na migração — mantida entrada com valor.`,
      });
      continue;
    }
    repaired[id] = e;
  }
  measures = repaired;
  s = { ...s, measures };

  // EXP-01: revalida slopes via computeSlope; remove inválidos com finding
  {
    const slopeNorm = normalizeSessionSlopes(s.slopes);
    if (autoFix) {
      const beforeLen = Array.isArray(s.slopes) ? s.slopes.length : 0;
      s = { ...s, slopes: slopeNorm.slopes };
      if (slopeNorm.findings.length) {
        fixedCount += slopeNorm.findings.filter((f) => f.fixed).length;
        findings.push(.../** @type {AuditFinding[]} */ (slopeNorm.findings));
      } else if (beforeLen !== slopeNorm.slopes.length) {
        fixedCount++;
      }
    } else {
      for (const f of slopeNorm.findings) {
        if (f.code === 'slope_invalid_removed') {
          findings.push(/** @type {AuditFinding} */ ({ ...f, fixed: false }));
        } else if (!Array.isArray(s.slopes)) {
          findings.push({
            code: 'slopes_array',
            severity: 'warn',
            message: 'Lista de inclinações ausente ou inválida.',
          });
        }
      }
    }
  }

  // F4: zonas de projeto — normaliza + remove refs órfãs/fora do escopo (zona permanece)
  {
    const zonesIn = Array.isArray(s.planningZones) ? normalizePlanningZones(s.planningZones) : [];
    const stripped = stripOrphanZoneMeasureRefs(zonesIn, s, { autoFix });
    if (autoFix) {
      s = { ...s, planningZones: stripped.zones };
      if (stripped.findings.length) {
        fixedCount += stripped.findings.filter((f) => f.fixed).length;
        findings.push(...stripped.findings);
      }
    } else {
      for (const f of stripped.findings) {
        findings.push({ ...f, fixed: false });
      }
      if (!Array.isArray(s.planningZones)) {
        findings.push({
          code: 'planning_zones_array',
          severity: 'warn',
          message: 'Lista de zonas de projeto ausente ou inválida.',
        });
      }
    }
  }

  // Pares de piso incompletos (aviso) — teto = catálogo (máx. 4), não 3 hardcoded.
  for (const row of listFloorLevelResults(measures)) {
    const any = row.h1Mm != null || row.h2Mm != null || row.lengthMm != null;
    if (any && !row.complete) {
      findings.push({
        code: 'floor_pair_incomplete',
        severity: 'warn',
        message: `Par piso ${row.n}: colete h1, h2 e L para calcular i% (NBR 9050).`,
      });
    } else if (
      row.complete &&
      row.result?.ok &&
      (row.result.exceedsTransverse || row.result.exceedsLongitudinal)
    ) {
      findings.push({
        code: 'floor_out_of_limit',
        severity: 'warn',
        message: `Par piso ${row.n}: i=${row.result.percent}% — confira limites NBR 9050.`,
        detail: row.result.abruptClass || undefined,
      });
    }
  }

  // Desaprumo incompleto (catálogo 1..N + Pro `pro_wall_N_plumb_*`)
  for (const row of listWallPlumbResults(measures)) {
    if (row.source === 'target') continue;
    const label = row.source === 'pro' ? `Parede ${row.n}` : String(row.n);
    const any = row.deltaXMm != null || row.heightMm != null;
    if (any && !row.complete) {
      findings.push({
        code: 'plumb_incomplete',
        severity: 'warn',
        message: `Desaprumo ${label}: colete Δx e H para mm/m.`,
      });
    } else if (
      row.complete &&
      row.result?.ok &&
      (row.result.exceedsMmPerM || row.result.exceedsAbs)
    ) {
      findings.push({
        code: 'plumb_out_of_limit',
        severity: 'warn',
        message: row.result.exceedsMmPerM
          ? `Desaprumo ${label}: ${row.result.mmPerM} mm/m — acima da ref. ${WALL_PLUMB_LIMIT_MM_PER_M} mm/m.`
          : `Desaprumo ${label}: ${Math.abs(row.deltaXMm ?? 0)} mm — acima da ref. ${WALL_PLUMB_LIMIT_ABS_MM} mm.`,
      });
    }
  }

  // Medidas fora do escopo (só aviso — não apaga dados do usuário)
  // Modo Profissional: ids `pro_*` nunca existem em GUIDE_STEPS por
  // construção (a sequência livre não passa pelo catálogo estático) — sem
  // isto, toda medida do Modo Profissional geraria um orphan_measure
  // falso-positivo em todo hydrate/auditoria.
  const catalog = opts.catalogSteps || [
    ...GUIDE_STEPS,
    ...stepsFromProSequence(s),
    ...stepsFromSpatialLayout(s),
    ...allFocusedProjectSteps(s),
  ];
  for (const id of Object.keys(measures)) {
    const step = catalog.find((st) => st && st.id === id);
    if (!step && !isCustomMeasureId(id)) {
      findings.push({
        code: 'orphan_measure',
        severity: 'info',
        message: `[${id}] Medida sem step no catálogo (legado ou custom).`,
      });
      continue;
    }
    if (step?.kind === 'measure' && !String(id).startsWith('target_') && !isStepActive(id, scope)) {
      findings.push({
        code: 'out_of_scope',
        severity: 'info',
        message: `[${id}] Fora do escopo atual (módulo off ou qtd menor) — mantida no storage.`,
      });
    }
  }

  for (const id of Object.keys(measures)) {
    if (!isPlumbDeviationMeasureId(id)) continue;
    const entry = measures[id];
    if (!entry || entry.notApplicable || entry.asBuiltMm == null) continue;
    const ev = evaluatePlumbPublication(entry, { measureId: id, session: s });
    if (!ev.provenanceOk) {
      findings.push({
        code: 'plumb_missing_provenance',
        severity: 'warn',
        message: `[${id}] Desvio de prumo sem instrumento ou direção — não publicar como OK.`,
      });
    } else if (ev.outOfRange && plumbMeasureCollectsMinPosition(id)) {
      const obs = [
        entry.reading1,
        entry.reading2,
        entry.reading3,
        entry.maxMm,
        entry.minMm,
        entry.asBuiltMm,
      ]
        .filter((v) => typeof v === 'number' && Number.isFinite(v))
        .map((v) => Math.abs(v));
      const absDx = obs.length ? Math.max(...obs) : Math.abs(entry.asBuiltMm);
      const detail =
        ev.result?.mmPerM != null && ev.result.exceedsMmPerM
          ? `${ev.result.mmPerM} mm/m — acima da ref. ${WALL_PLUMB_LIMIT_MM_PER_M} mm/m.`
          : `${absDx} mm — acima da ref. ${WALL_PLUMB_LIMIT_ABS_MM} mm.`;
      findings.push({
        code: 'plumb_out_of_limit',
        severity: 'warn',
        message: `Desaprumo ${id}: ${detail}`,
      });
    }
  }

  // Diagonais vs paredes (soft check) — ambiente, não vão
  const d1 = measures.diagonal_1?.asBuiltMm;
  const d2 = measures.diagonal_2?.asBuiltMm;
  if (d1 != null && d2 != null && Math.abs(d1 - d2) > 30) {
    findings.push({
      code: 'diagonal_spread',
      severity: 'warn',
      message: `Diagonais diferem ${Math.abs(d1 - d2)} mm — possível fora de esquadro (anote na revisão).`,
    });
  }

  for (const row of listOpeningSquareProofs(s)) {
    if (row.d1Mm == null || row.d2Mm == null || row.spreadMm == null) continue;
    if (row.spreadMm <= OPENING_DIAGONAL_SPREAD_MM) continue;
    findings.push({
      code: 'opening_diagonal_spread',
      severity: 'warn',
      message: `${row.title}: diagonais do vão diferem ${row.spreadMm} mm (critério legado ${OPENING_DIAGONAL_SPREAD_MM} mm). Hipótese de vão retangular; sem pontos/plano confirmados a conclusão geométrica é insuficiente.`,
    });
  }

  // A focused project owns its target_* geometry. Room route diagnostics
  // stay available when the room survey is selected; they must not become
  // defects of a sibling wall or niche. Numeric evidence is still audited
  // throughout the session, and shared evidence has its explicit review.
  const roomGeometryActive = !isFocusedProject(s);
  for (const wall of roomGeometryActive ? s.proSequence || [] : []) {
    if (wall.kind !== 'wall' || !wall.baseboard?.startMeasureId || !wall.baseboard.endMeasureId)
      continue;
    const start = s.measures[wall.baseboard.startMeasureId]?.asBuiltMm;
    const end = s.measures[wall.baseboard.endMeasureId]?.asBuiltMm;
    const length = s.measures[wall.lengthMeasureId]?.asBuiltMm;
    if (
      Number.isFinite(start) &&
      Number.isFinite(end) &&
      (start < 0 || end <= start || (Number.isFinite(length) && end > length))
    ) {
      findings.push({
        code: 'PRO_BASEBOARD_EXTENT',
        severity: 'warn',
        message: `Parede ${wall.order}: confira início e fim do rodapé; o trecho deve estar dentro da parede e o fim deve ser maior que o início.`,
      });
    }
  }
  for (const wall of (roomGeometryActive ? s.proSequence || [] : []).filter(
    (it) => it.kind === 'wall'
  )) {
    const model = buildProElevationModel(s, wall);
    for (const item of model.items)
      for (const issue of item.issues)
        findings.push({
          code: 'pro_elevation_conflict',
          severity: 'warn',
          message: `Parede ${wall.order} — ${item.label}: ${issue}.`,
        });
    for (const notice of model.notices.filter((text) => text.includes('incompatíveis')))
      findings.push({
        code: 'pro_elevation_drop',
        severity: 'warn',
        message: `Parede ${wall.order} — ${notice}`,
      });
  }
  for (const row of roomGeometryActive ? listOpeningWallRuns(s) : []) {
    if (row.ok) continue;
    const trio = row.offsetMm != null && row.endOffsetMm != null;
    findings.push({
      code: 'opening_wall_run',
      severity: 'error',
      message: trio
        ? `${row.label} na ${row.hostLabel}: início (${row.offsetMm} mm) + vão (${row.widthMm} mm) + trecho final (${row.endOffsetMm} mm) = ${row.sumMm} mm, parede ${row.wallMm} mm (Δ ${row.deltaMm} mm). Confira as 3 cotas — o app não inventa o resto.`
        : `${row.label} na ${row.hostLabel}: vão (${row.widthMm} mm)${
            row.offsetMm != null ? ` + início (${row.offsetMm} mm)` : ''
          } não cabe na parede ${row.wallMm} mm (Δ ${row.deltaMm} mm).`,
    });
  }

  if (roomGeometryActive && s.proSequenceClosed) {
    const walk = walkProSequence(s);
    if (walk.turnSumErrorDeg != null && walk.turnSumErrorDeg > PRO_TURN_SUM_TOL_DEG) {
      findings.push({
        code: 'pro_turn_sum',
        severity: 'warn',
        message: `Percurso fechado: soma dos giros ${Math.round(walk.signedTurnDeg)}° (esperado ±360° ±${PRO_TURN_SUM_TOL_DEG}°). O fecho linear permanece; o app não inventa mm.`,
      });
    }
    if (walk.routeIsCcw === false) {
      findings.push({
        code: 'pro_route_clockwise',
        severity: 'warn',
        message:
          'Percurso Pro fechado no sentido horário. A convenção de campo é anti-horário (P1 = entrada, faces Int à esquerda).',
      });
    }
  }

  // Contáveis com instância > max qty mas com dado
  for (const [id, e] of Object.entries(measures)) {
    const inst = parseCountableStep(id);
    if (!inst || e.asBuiltMm == null) continue;
    const qty = scope.quantities?.[inst.kind] ?? 1;
    if (inst.instance > qty) {
      findings.push({
        code: 'qty_below_data',
        severity: 'warn',
        message: `[${id}] Há dado na instância ${inst.instance}, mas quantidade de ${inst.kind} é ${qty}. Aumente a qtd no intake se quiser no guia.`,
      });
    }
  }

  // Catálogo: steps sem módulo
  let unmapped = 0;
  for (const st of catalog) {
    if (!st) continue;
    if (!STEP_MODULES[st.id] && !inferModuleFromId(st.id)) unmapped++;
  }
  if (unmapped > 0) {
    findings.push({
      code: 'catalog_unmapped',
      severity: 'warn',
      message: `${unmapped} steps sem módulo mapeado.`,
    });
  }

  // Stage gate — mesma identidade que canAccessMeasureGuide / canContinueSurvey
  // (roomName, ou descrição legada). Notas do local vazias NÃO são erro.
  // Foto ampla ausente após strip de cota é aviso (continuar é permitido).
  if (s.stage === 'guided_measure' || s.stage === 'review') {
    const named = typeof s.roomName === 'string' ? s.roomName.trim() : '';
    const desc = typeof s.basicDescription === 'string' ? s.basicDescription.trim() : '';
    const hasIdentity = named.length > 0 || desc.length > 0;
    if (!hasIdentity) {
      findings.push({
        code: 'gate_incomplete',
        severity: 'error',
        message:
          'Identidade do cômodo faltando com guia/revisão abertos — volte ao Escopo e nomeie o cômodo.',
      });
    } else if (!hasWidePhoto(s)) {
      findings.push({
        code: 'gate_photo_missing',
        severity: 'warn',
        message:
          'Foto ampla ausente (evidência). Medidas preservadas — reanexe no Escopo quando puder.',
      });
    }
  }

  if (fixedCount === 0 && findings.filter((f) => f.severity !== 'info').length === 0) {
    findings.push({
      code: 'audit_ok',
      severity: 'info',
      message: 'Auditoria OK — dados integrados, sem inconsistências críticas.',
    });
  }

  return { findings, session: s, fixedCount };
}

/**
 * Calcula desníveis de piso a partir das medidas da sessão.
 * @param {Record<string, {asBuiltMm?: number|null, notes?: string}>} measures
 * @param {number} [maxPairs] default = teto do catálogo (floor_pair.max)
 */
export function listFloorLevelResults(measures, maxPairs) {
  const cap =
    typeof maxPairs === 'number' && Number.isFinite(maxPairs) && maxPairs > 0
      ? maxPairs
      : COUNTABLE_KINDS.floor_pair?.max || 4;
  const activeVal = (entry) =>
    isActiveMeasure(entry) &&
    typeof entry?.asBuiltMm === 'number' &&
    Number.isFinite(entry.asBuiltMm)
      ? entry.asBuiltMm
      : null;
  /** @type {any[]} */
  const out = [];
  for (let n = 1; n <= cap; n++) {
    const h1 = activeVal(measures?.[`floor_level_${n}_h1`]);
    const h2 = activeVal(measures?.[`floor_level_${n}_h2`]);
    const L = activeVal(measures?.[`floor_level_${n}_L`]);
    if (h1 == null || h2 == null || L == null) {
      out.push({
        n,
        complete: false,
        h1Mm: h1 ?? null,
        h2Mm: h2 ?? null,
        lengthMm: L ?? null,
        result: null,
      });
      continue;
    }
    const result = computeFloorLevelness(h1, h2, L);
    out.push({
      n,
      complete: true,
      h1Mm: h1,
      h2Mm: h2,
      lengthMm: L,
      notes: measures[`floor_level_${n}_h1`]?.notes || '',
      result,
    });
  }
  return out;
}

/**
 * Calcula desaprumos a partir das medidas.
 * Inclui ids de catálogo `wall_plumb_N_*`, ids Pro `pro_wall_N_plumb_*` e alvos focados `target_<id>::plumb`.
 * @param {Record<string, any>} measures
 * @param {number} [max] teto das instâncias de catálogo (default = wall_plumb.max)
 * @param {{ session?: any, activeProjectId?: string|null }} [opts]
 */
export function listWallPlumbResults(measures, max, opts = {}) {
  const cap =
    typeof max === 'number' && Number.isFinite(max) && maxPairsOrMax(max)
      ? max
      : COUNTABLE_KINDS.wall_plumb?.max || 4;
  const activeVal = (entry) =>
    isActiveMeasure(entry) &&
    typeof entry?.asBuiltMm === 'number' &&
    Number.isFinite(entry.asBuiltMm)
      ? entry.asBuiltMm
      : null;
  const maxMagOf = (entry, fallbackDx) => {
    const nums = [
      entry?.reading1,
      entry?.reading2,
      entry?.reading3,
      entry?.minMm,
      entry?.maxMm,
      fallbackDx,
    ]
      .filter((v) => typeof v === 'number' && Number.isFinite(v))
      .map((v) => Math.abs(Number(v)));
    return nums.length ? Math.max(...nums) : null;
  };
  const signedOf = (dx, dir) => {
    if (dx == null) return null;
    if (dir === 'out') return -Math.abs(dx);
    if (dir === 'in') return Math.abs(dx);
    return dx;
  };
  /** @type {any[]} */
  const out = [];
  const explicitProjectScope =
    opts.activeProjectId ||
    (opts.session
      ? isFocusedProject(opts.session)
        ? activeSurveyProject(opts.session).id
        : 'whole'
      : null);
  const includeRoomPlumbs = !explicitProjectScope || explicitProjectScope === 'whole';
  const includeTargetPlumbs = !explicitProjectScope || explicitProjectScope !== 'whole';

  if (includeRoomPlumbs) {
    for (let n = 1; n <= cap; n++) {
      const entryDx = measures?.[`wall_plumb_${n}_delta_x`];
      const dx = activeVal(entryDx);
      const H = activeVal(measures?.[`wall_plumb_${n}_height`]);
      const dir = entryDx?.plumbDirection || null;
      if (dx == null || H == null) {
        out.push({
          n,
          measureId: `wall_plumb_${n}_delta_x`,
          source: 'catalog',
          recorded: dx != null,
          complete: false,
          deltaXMm: dx ?? null,
          signedDeltaZMm: signedOf(dx, dir),
          maxMagnitudeMm: dx != null ? maxMagOf(entryDx, dx) : null,
          direction: dir,
          minPosition: entryDx?.minPosition || null,
          heightMm: H ?? null,
          notes: entryDx?.notes || '',
          result: null,
        });
        continue;
      }
      const result = computeWallPlumb(dx, H);
      out.push({
        n,
        measureId: `wall_plumb_${n}_delta_x`,
        source: 'catalog',
        recorded: true,
        complete: true,
        deltaXMm: dx,
        signedDeltaZMm: signedOf(dx, dir),
        maxMagnitudeMm: maxMagOf(entryDx, dx),
        direction: dir,
        minPosition: entryDx?.minPosition || null,
        heightMm: H,
        notes: entryDx?.notes || '',
        result,
      });
    }
    const proOrders = new Set();
    for (const id of Object.keys(measures || {})) {
      const m = String(id).match(/^pro_wall_(\d+)_plumb_(delta_x|height)$/);
      if (m) proOrders.add(Number(m[1]));
    }
    for (const n of [...proOrders].sort((a, b) => a - b)) {
      const entryDx = measures?.[`pro_wall_${n}_plumb_delta_x`];
      const dx = activeVal(entryDx);
      const H = activeVal(measures?.[`pro_wall_${n}_plumb_height`]);
      const dir = entryDx?.plumbDirection || null;
      if (dx == null || H == null) {
        out.push({
          n,
          measureId: `pro_wall_${n}_plumb_delta_x`,
          source: 'pro',
          recorded: dx != null,
          complete: false,
          deltaXMm: dx ?? null,
          signedDeltaZMm: signedOf(dx, dir),
          maxMagnitudeMm: dx != null ? maxMagOf(entryDx, dx) : null,
          direction: dir,
          minPosition: entryDx?.minPosition || null,
          heightMm: H ?? null,
          notes: entryDx?.notes || '',
          result: null,
        });
        continue;
      }
      const result = computeWallPlumb(dx, H);
      out.push({
        n,
        measureId: `pro_wall_${n}_plumb_delta_x`,
        source: 'pro',
        recorded: true,
        complete: true,
        deltaXMm: dx,
        signedDeltaZMm: signedOf(dx, dir),
        maxMagnitudeMm: maxMagOf(entryDx, dx),
        direction: dir,
        minPosition: entryDx?.minPosition || null,
        heightMm: H,
        notes: entryDx?.notes || '',
        result,
      });
    }
  }
  if (!includeTargetPlumbs) return out;
  let targetIdx = 0;
  for (const id of Object.keys(measures || {}).sort()) {
    const tm = String(id).match(/^target_([A-Za-z0-9_-]+)(?:::|_)plumb$/);
    if (!tm) continue;
    const projId = tm[1];
    if (opts.activeProjectId && projId !== opts.activeProjectId) continue;
    const entry = measures[id];
    const dx = activeVal(entry);
    if (dx == null) continue;
    targetIdx += 1;
    const dir = entry?.plumbDirection || null;
    const H = resolveEffectivePlumbSpanMm(entry, {
      measureId: id,
      session: opts.session || { measures },
    });
    const maxMag = maxMagOf(entry, dx);
    const complete = H != null && H > 0;
    const result = complete ? computeWallPlumb(dx, H) : null;
    out.push({
      n: targetIdx,
      projectId: projId,
      measureId: id,
      source: 'target',
      recorded: true,
      complete: Boolean(complete && result?.ok),
      deltaXMm: Math.abs(dx),
      signedDeltaZMm: signedOf(dx, dir),
      maxMagnitudeMm: maxMag,
      direction: dir,
      minPosition: entry?.minPosition || null,
      positionXMm:
        typeof entry?.plumbPositionXMm === 'number' && Number.isFinite(entry.plumbPositionXMm)
          ? entry.plumbPositionXMm
          : null,
      startHeightMm:
        typeof entry?.plumbStartHeightMm === 'number' && Number.isFinite(entry.plumbStartHeightMm)
          ? entry.plumbStartHeightMm
          : null,
      endHeightMm:
        typeof entry?.plumbEndHeightMm === 'number' && Number.isFinite(entry.plumbEndHeightMm)
          ? entry.plumbEndHeightMm
          : null,
      heightMm: H ?? null,
      exceedsAbs: maxMag != null && maxMag > WALL_PLUMB_LIMIT_ABS_MM,
      notes: entry?.notes || '',
      result,
    });
  }
  return out;
}

/** @param {number} n */
function maxPairsOrMax(n) {
  return n > 0;
}
