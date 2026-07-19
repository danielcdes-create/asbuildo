/**
 * Asbuildo — UI: intake → medidas guiadas → revisão / export SI.
 */
import {
  createSession,
  setWidePhoto,
  setBasicDescription,
  advanceFromIntake,
  canAccessMeasureGuide,
  recordTripleMeasure,
  markMeasureAbsent,
  clearMeasureAbsent,
  isMeasureResolved,
  goToReview,
  backToGuide,
  exportSummaryText,
  listCeilingHeights,
  addSlope,
  removeSlope,
  setSessionSettings,
  setSurveyProfile,
  setSurveyModule,
  setSurveyQuantity,
  hydrateSession,
  recordStepNote,
  displayMeasureTitle,
} from './domain/session.js';
import { isCustomMeasureId } from './domain/measureIds.js';
import { getAllSteps, getMeasureSteps, GUIDE_STEPS } from './domain/guide.js';
import { DEFAULT_TOLERANCE_MM } from './domain/consensus.js';
import { pickMaxDeltaHeightPair } from './domain/slope.js';
import {
  formatLinear,
  fromMm,
  unitLegend,
} from './domain/units.js';
import { createProjectSettings, settingsTooltip } from './domain/settings.js';
import {
  formatLabeledMeasure,
  formatTripleStats,
  getMeasureRole,
  listFilledElementGroups,
} from './domain/dimensions.js';
import { exportCadBimText, exportCadBimJson, exportHumanReport } from './domain/export.js';
import {
  PROFILES,
  MODULE_DEFS,
  MODULE_IDS,
  COUNTABLE_KINDS,
  createSurveyScope,
  countActiveMeasures,
  enabledModuleSet,
  normalizeSurveyScope,
  MAX_INSTANCE,
} from './domain/profiles.js';

const STORAGE_KEY = 'asbuildo_session_v1';

/** @type {import('./domain/session.js').Session} */
let session = createSession();
let stepIndex = 0;

const $ = (id) => document.getElementById(id);

/** Escape HTML para evitar XSS em notas do usuário. */
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Etapas ativas conforme perfil/módulos da sessão. */
function steps() {
  ensureScope();
  return getAllSteps(session.surveyScope);
}

function measureSteps() {
  ensureScope();
  return getMeasureSteps(session.surveyScope);
}

function ensureSettings() {
  session = {
    ...session,
    settings: createProjectSettings({
      ...(session.settings || {}),
      toleranceMm:
        typeof session.toleranceMm === 'number'
          ? session.toleranceMm
          : session.settings?.toleranceMm,
    }),
    toleranceMm:
      typeof session.toleranceMm === 'number'
        ? session.toleranceMm
        : createProjectSettings(session.settings || {}).toleranceMm,
  };
  // keep toleranceMm aligned with settings
  session = {
    ...session,
    toleranceMm: session.settings.toleranceMm,
  };
  return session.settings;
}

function fmt(mm) {
  const s = ensureSettings();
  return formatLinear(mm, {
    unit: s.unit,
    locale: s.locale,
    precisionMm: s.precisionMm,
  });
}

function showFileProtocolBanner() {
  if (location.protocol === 'file:') {
    const el = $('file-protocol-banner');
    if (el) el.classList.remove('hidden');
  }
}

function persist() {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    /* quota */
  }
}

function restore() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data && data.id && data.stage) {
      session = hydrateSession(data);
      ensureSettings();
      ensureScope();
    }
  } catch {
    /* ignore corrupt storage */
  }
}

function setStageVisibility() {
  const stage = session.stage;
  $('panel-intake').classList.toggle('hidden', stage !== 'intake');
  $('panel-guide').classList.toggle('hidden', stage !== 'guided_measure');
  $('panel-review').classList.toggle('hidden', stage !== 'review');

  $('badge-intake').classList.toggle('active', stage === 'intake');
  $('badge-guide').classList.toggle('active', stage === 'guided_measure');
  $('badge-review').classList.toggle('active', stage === 'review');

  if (stage === 'guided_measure') renderGuideStep();
  if (stage === 'review') renderReview();
}

function readSettingsFromForm() {
  const precision = Number($('cfg-precision').value);
  return {
    unit: $('cfg-unit').value,
    precisionMm: precision === 5 || precision === 10 ? precision : 1,
    locale: $('cfg-locale').value === 'en-US' ? 'en-US' : 'pt-BR',
    objectDimOrder: $('cfg-object-order').value === 'CLA' ? 'CLA' : 'LPA',
    roomDimOrder: $('cfg-room-order').value === 'LC' ? 'LC' : 'CL',
    toleranceMm: Math.max(0, Number($('tolerance').value) || DEFAULT_TOLERANCE_MM),
    exportUnit: 'mm',
    heightsFromNPA: true,
  };
}

function renderIntake() {
  ensureSettings();
  ensureScope();
  const s = session.settings;
  $('description').value = session.basicDescription || '';
  $('surveyor').value = session.surveyorName || '';
  $('tolerance').value = String(session.toleranceMm ?? s.toleranceMm ?? DEFAULT_TOLERANCE_MM);
  $('cfg-unit').value = s.unit || 'mm';
  $('cfg-precision').value = String(s.precisionMm || 1);
  $('cfg-locale').value = s.locale || 'pt-BR';
  $('cfg-object-order').value = s.objectDimOrder || 'LPA';
  $('cfg-room-order').value = s.roomDimOrder || 'CL';
  const tip = $('settings-tooltip');
  if (tip) tip.title = settingsTooltip(s);
  renderScopeControls();

  const img = $('photo-preview');
  if (session.widePhotoDataUrl) {
    img.src = session.widePhotoDataUrl;
    img.classList.add('visible');
  } else {
    img.removeAttribute('src');
    img.classList.remove('visible');
  }
  $('intake-error').classList.add('hidden');
  $('intake-error').textContent = '';
}

function onPhotoChange(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    session = setWidePhoto(session, String(reader.result), file.name);
    renderIntake();
    persist();
  };
  reader.readAsDataURL(file);
}

function onStartGuide() {
  session = setBasicDescription(session, $('description').value);
  ensureScope();
  // sincroniza perfil do select (módulos já estão na sessão via checkboxes)
  const profileId = $('cfg-profile')?.value || session.surveyScope.profileId;
  if (profileId !== session.surveyScope.profileId) {
    session = setSurveyProfile(session, profileId);
  }
  session = {
    ...setSessionSettings(session, readSettingsFromForm()),
    surveyorName: $('surveyor').value.trim(),
    roomType: session.surveyScope.profileId,
  };
  const result = advanceFromIntake(session);
  const err = $('intake-error');
  if (!result.ok) {
    err.textContent = result.error;
    err.classList.remove('hidden');
    return;
  }
  session = result.session;
  stepIndex = 0;
  persist();
  setStageVisibility();
}

function measureProgress() {
  const ms = measureSteps();
  let done = 0;
  for (const m of ms) {
    if (isMeasureResolved(session.measures[m.id])) done++;
  }
  return { done, total: ms.length };
}

function ensureScope() {
  const surveyScope = normalizeSurveyScope(
    session.surveyScope || { profileId: session.roomType || 'generic' }
  );
  session = {
    ...session,
    surveyScope,
    roomType: surveyScope.profileId,
  };
  return session.surveyScope;
}

function renderScopeControls() {
  ensureScope();
  const scope = session.surveyScope;
  const sel = $('cfg-profile');
  if (sel) sel.value = scope.profileId || 'generic';
  const profile = PROFILES[scope.profileId] || PROFILES.generic;
  const desc = $('profile-desc');
  if (desc) desc.textContent = profile.description;

  const box = $('module-checks');
  if (!box) return;
  box.innerHTML = '';
  for (const id of MODULE_IDS) {
    const def = MODULE_DEFS[id];
    const row = document.createElement('div');
    row.className = 'module-check';
    row.title = def.hint;

    const label = document.createElement('label');
    label.className = 'module-check-main';
    label.title = def.hint;
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.dataset.module = id;
    cb.checked = Boolean(scope.modules[id]);
    cb.disabled = Boolean(def.locked);
    cb.addEventListener('change', () => {
      session = setSurveyModule(session, id, cb.checked);
      persist();
      renderScopeControls();
    });
    const text = document.createElement('span');
    text.innerHTML = `<span class="mod-label">${escapeHtml(def.label)}</span><span class="mod-hint">${escapeHtml(def.hint)}</span>`;
    label.appendChild(cb);
    label.appendChild(text);
    row.appendChild(label);

    // Quantidade (portas / janelas / rebaixos)
    if (def.countable && def.countKey && COUNTABLE_KINDS[def.countKey]) {
      const qtyWrap = document.createElement('div');
      qtyWrap.className = 'module-qty';
      qtyWrap.title =
        'Quantos elementos deste tipo existem? Cada um vira um bloco separado no guia (ex.: Janela 1, Janela 2), com medidas próprias — assim não se confunde qual é qual.';
      const qtyLab = document.createElement('label');
      qtyLab.textContent = 'Qtd:';
      const qtySel = document.createElement('select');
      qtySel.disabled = !scope.modules[id];
      for (let q = 1; q <= MAX_INSTANCE; q++) {
        const opt = document.createElement('option');
        opt.value = String(q);
        opt.textContent = String(q);
        qtySel.appendChild(opt);
      }
      const cur = scope.quantities?.[def.countKey] ?? 1;
      qtySel.value = String(cur);
      qtySel.addEventListener('change', () => {
        session = setSurveyQuantity(session, def.countKey, Number(qtySel.value));
        persist();
        renderScopeControls();
      });
      qtyWrap.appendChild(qtyLab);
      qtyWrap.appendChild(qtySel);
      row.appendChild(qtyWrap);
    }

    box.appendChild(row);
  }

  const n = countActiveMeasures(GUIDE_STEPS, scope);
  const sum = $('scope-summary');
  if (sum) {
    const q = scope.quantities || {};
    const qtxt = [
      scope.modules.door ? `${q.door || 1} porta(s)` : null,
      scope.modules.window ? `${q.window || 1} janela(s)` : null,
      scope.modules.ceiling_drop ? `${q.ceiling_drop || 1} rebaixo(s)` : null,
    ]
      .filter(Boolean)
      .join(', ');
    sum.textContent =
      `Cerca de ${n} pontos numéricos` +
      (qtxt ? ` · ${qtxt}` : '') +
      `. Cada porta/janela/rebaixo tem medidas próprias (Porta 1, Janela 2…). Foto ≠ lista automática.`;
  }
}

function displayReadingInWorkUnit(mm) {
  if (mm == null || !Number.isFinite(mm)) return '';
  const s = ensureSettings();
  const v = fromMm(mm, s.unit);
  // text input: use locale-ish string without thousands for editing
  if (s.locale === 'pt-BR' && !Number.isInteger(v)) {
    return String(v).replace('.', ',');
  }
  return String(v);
}

function renderGuideStep() {
  if (!canAccessMeasureGuide(session)) {
    session = { ...session, stage: 'intake' };
    setStageVisibility();
    return;
  }
  ensureSettings();
  ensureScope();
  const s = session.settings;
  const all = steps();
  if (stepIndex >= all.length) stepIndex = Math.max(0, all.length - 1);
  const step = all[stepIndex];
  if (!step) return;

  const { done, total } = measureProgress();
  const pct = total ? Math.round((done / total) * 100) : 0;
  $('progress-bar').style.width = `${pct}%`;
  $('progress-label').textContent = `Resolvidas (medidas ou N/A): ${done}/${total} (${pct}%) · perfil ${session.surveyScope.profileId}`;
  $('progress-label').title =
    'Só entram medidas dos módulos ligados neste levantamento. Conta medidos OK e N/A. Foto não define a lista automaticamente.';

  $('step-section').textContent = step.section;
  $('step-section').title = `Seção do guia: ${step.section}. Agrupa etapas parecidas (segurança, planta, alturas…).`;
  const existingForTitle = session.measures[step.id];
  const shownTitle = displayMeasureTitle(step, existingForTitle);
  $('step-title').textContent = shownTitle;
  $('step-title').title = shownTitle;

  // Ilustração de exemplo (SVG estático em assets/guide)
  const imgWrap = $('step-image-wrap');
  const img = $('step-image');
  const cap = $('step-image-caption');
  if (step.image) {
    img.src = step.image;
    img.alt = `Exemplo visual: ${step.title}`;
    img.title = `Desenho simples de como fazer: “${step.title}”. Setas azuis = o que medir. É só um esquema — o seu cômodo pode ser diferente.`;
    if (cap) {
      cap.textContent = `Exemplo visual · ${step.title}`;
    }
    imgWrap?.classList.remove('hidden');
  } else {
    img.removeAttribute('src');
    imgWrap?.classList.add('hidden');
  }

  $('step-why').innerHTML = `<strong>Por quê:</strong> ${step.why}`;
  $('step-why').title = `Por que medir isso: ${step.why}`;
  $('step-how').innerHTML = `<strong>Como:</strong> ${step.how}`;
  $('step-how').title = `Como fazer na prática: ${step.how}`;
  $('step-tool').innerHTML = `<strong>Ferramenta:</strong> ${step.toolTip}`;
  $('step-tool').title = `Dica de trena: ${step.toolTip}`;
  $('step-counter').textContent = `Etapa ${stepIndex + 1} de ${all.length}`;
  $('step-counter').title = `Você está na etapa ${stepIndex + 1} de ${all.length} do guia (filtrado pelo perfil/módulos).`;

  const isMeasure = step.kind === 'measure';
  $('measure-form').classList.toggle('hidden', !isMeasure);
  $('note-form').classList.toggle('hidden', isMeasure);

  const existing = session.measures[step.id];
  if (isMeasure) {
    const role = getMeasureRole(step.id);
    const unit = s.unit;
    const customWrap = $('custom-label-wrap');
    if (isCustomMeasureId(step.id)) {
      customWrap?.classList.remove('hidden');
      $('custom-label').value = existing?.customLabel || '';
      $('custom-label').title =
        'Nome livre desta medida extra (ex.: “largura do nicho”). Será o nome no relatório.';
    } else {
      customWrap?.classList.add('hidden');
      if ($('custom-label')) $('custom-label').value = '';
    }
    $('unit-legend-guide').textContent = unitLegend(s);
    let roleText = `${role.label}${role.axis ? ` · eixo ${role.axis}` : ''}`;
    if (role.fromNPA && s.heightsFromNPA) {
      roleText += ' · referência: NPA (nível do piso acabado)';
    }
    roleText += ` · eixos do projeto: X=${s.axisXLabel}, Y=${s.axisYLabel}, Z=${s.axisZLabel}`;
    $('measure-role-label').textContent = roleText;
    $('label-r1').textContent = `Leitura 1 (${role.label}, ${unit})`;
    $('label-r2').textContent = `Leitura 2 (${role.label}, ${unit})`;
    $('label-r3').textContent = `Leitura 3 (${role.label}, ${unit})`;

    const npaHint =
      role.fromNPA && s.heightsFromNPA
        ? ' Medida a partir do chão pronto (NPA) até o ponto.'
        : '';
    const baseTip = `${step.title}. O que você está medindo: ${role.label}${
      role.axis ? ` (eixo ${role.axis})` : ''
    }.${npaHint} Unidade: ${unit}. Pode digitar só o número ou com mm/cm/m.`;
    $('r1').title = `Leitura 1 de 3 — ${baseTip} Meça uma vez com calma (trena laser D9 Pro ou trena de 5 m).`;
    $('r2').title = `Leitura 2 de 3 — ${baseTip} Meça de novo o MESMO vão (não copie o primeiro número).`;
    $('r3').title = `Leitura 3 de 3 — ${baseTip} Terceira medição do mesmo lugar; o app compara as três.`;
    $('label-r1').title = $('r1').title;
    $('label-r2').title = $('r2').title;
    $('label-r3').title = $('r3').title;
    $('measure-notes').title =
      `Anotações de “${step.title}”. Opcional: diga com qual trena mediu, se havia obstáculo, qual face da parede, qual é a frente do móvel, etc.`;
    $('measure-role-label').title =
      `Tipo desta cota: ${role.label}. Eixos do projeto: X = ${s.axisXLabel}, Y = ${s.axisYLabel}, Z = ${s.axisZLabel}. O app nunca assume ordem sem nome.`;

    $('r1').value = displayReadingInWorkUnit(existing?.reading1);
    $('r2').value = displayReadingInWorkUnit(existing?.reading2);
    $('r3').value = displayReadingInWorkUnit(existing?.reading3);
    $('measure-notes').value = existing?.notes ?? '';
    renderFinalBox(existing);
  } else {
    $('free-notes').value = existing?.notes ?? '';
    $('free-notes').title = `Anotações da etapa “${step.title}”: ${step.how} Escreva em linguagem simples o que observou.`;
    $('final-box').classList.add('hidden');
  }

  $('btn-prev').disabled = stepIndex === 0;
  $('btn-next').textContent = stepIndex >= all.length - 1 ? 'Ir à revisão' : 'Próxima etapa';

  const nav = $('step-nav');
  nav.innerHTML = '';
  measureSteps().forEach((ms, i) => {
    const globalIdx = all.findIndex((s2) => s2.id === ms.id);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = String(i + 1);
    btn.title = `Ir para: ${ms.title}. Clique para abrir essa medida sem passar por todas as etapas.`;
    const ent = session.measures[ms.id];
    if (globalIdx === stepIndex) btn.classList.add('current');
    if (ent?.notApplicable) btn.classList.add('absent');
    else if (ent?.asBuiltMm != null && !ent.needsRecollect) btn.classList.add('done');
    if (ent?.needsRecollect && !ent?.notApplicable) btn.classList.add('recollect');
    if (ent?.notApplicable) {
      btn.title = `N/A — ${ms.title} (elemento ausente neste trecho)`;
    }
    btn.addEventListener('click', () => {
      stepIndex = globalIdx;
      renderGuideStep();
    });
    nav.appendChild(btn);
  });
}

function renderFinalBox(entry) {
  const box = $('final-box');
  if (!entry) {
    box.classList.add('hidden');
    return;
  }
  box.classList.remove('hidden');
  const s = ensureSettings();
  if (entry.notApplicable || entry.status === 'absent') {
    box.classList.remove('recollect');
    box.classList.add('absent-box');
    box.innerHTML = `<div class="value">N/A — elemento ausente</div>
      <div>Não há valor numérico (e não se inventa zero). Use as notas para dizer em quais paredes/trechos isso vale.</div>
      ${
        entry.notes
          ? `<div style="margin-top:0.35rem"><strong>Notas:</strong> ${escapeHtml(entry.notes)}</div>`
          : ''
      }`;
    return;
  }
  box.classList.remove('absent-box');
  if (entry.needsRecollect || entry.asBuiltMm == null) {
    box.classList.add('recollect');
    const band =
      entry.minMm != null && entry.maxMm != null
        ? ` Intervalo: ${fmt(entry.minMm)} – ${fmt(entry.maxMm)} (não descartado).`
        : '';
    box.innerHTML = `<div class="value">⚠ Recoleta necessária</div>
      <div>Spread acima de ${s.toleranceMm} mm. Refaça as 3 medições.${band}</div>`;
  } else {
    box.classList.remove('recollect');
    const method = entry.usedMedianForOutlier
      ? 'mediana (outlier detectado)'
      : 'média aritmética';
    const step = steps()[stepIndex];
    const labeled =
      step && step.kind === 'measure'
        ? formatLabeledMeasure(step.id, entry.asBuiltMm, s)
        : fmt(entry.asBuiltMm);
    box.innerHTML = `
      <div class="value">${labeled}</div>
      <div><strong>As-built (real):</strong> ${method} → ${fmt(entry.asBuiltMm)}</div>
      <div><strong>Seguro / encaixe (mínimo):</strong> ${fmt(entry.safeMm)}</div>
      <div><strong>Estatísticas:</strong> ${formatTripleStats(entry, s)}</div>
      <div style="margin-top:0.35rem;font-size:0.85rem;color:var(--muted)">
        ${unitLegend(s)}
      </div>`;
  }
}

function onMarkAbsent() {
  const step = steps()[stepIndex];
  if (!step || step.kind !== 'measure') return;
  const notes = $('measure-notes').value.trim();
  if (isCustomMeasureId(step.id) && $('custom-label')?.value?.trim()) {
    session = {
      ...session,
      measures: {
        ...session.measures,
        [step.id]: {
          ...(session.measures[step.id] || {}),
          customLabel: $('custom-label').value.trim(),
        },
      },
    };
  }
  session = markMeasureAbsent(session, step.id, notes);
  $('r1').value = '';
  $('r2').value = '';
  $('r3').value = '';
  persist();
  const msg = $('measure-msg');
  msg.className = 'alert success';
  msg.textContent =
    'Marcado como ausente (N/A). Nenhum número foi inventado. Pode ir à próxima etapa.';
  msg.classList.remove('hidden');
  renderGuideStep();
}

function onClearAbsent() {
  const step = steps()[stepIndex];
  if (!step || step.kind !== 'measure') return;
  session = clearMeasureAbsent(session, step.id);
  persist();
  const msg = $('measure-msg');
  msg.className = 'alert success';
  msg.textContent = 'N/A desfeito. Agora você pode preencher as 3 leituras.';
  msg.classList.remove('hidden');
  renderGuideStep();
}

function onSaveMeasure() {
  const step = steps()[stepIndex];
  if (!step || step.kind !== 'measure') return;
  const customLabel = isCustomMeasureId(step.id) ? $('custom-label')?.value || '' : undefined;
  if (isCustomMeasureId(step.id) && !String(customLabel || '').trim()) {
    const msg = $('measure-msg');
    msg.className = 'alert warn';
    msg.textContent =
      'Nas medidas extras, diga o que está medindo no campo “O que está medindo?” antes de calcular.';
    msg.classList.remove('hidden');
    return;
  }
  const { session: next, result, warnings } = recordTripleMeasure(
    session,
    step.id,
    $('r1').value,
    $('r2').value,
    $('r3').value,
    $('measure-notes').value,
    customLabel
  );
  session = next;
  persist();
  renderFinalBox(session.measures[step.id]);
  const msg = $('measure-msg');
  if (result.ok) {
    msg.className = 'alert success';
    let t = `As-built: ${fmt(result.asBuiltMm)} · Seguro(mín): ${fmt(result.safeMm)} · Intervalo ${fmt(result.minMm)} – ${fmt(result.maxMm)}.`;
    if (warnings && warnings.length) t += ' ⚠ ' + warnings.join(' ');
    msg.textContent = t;
  } else {
    msg.className = 'alert warn';
    msg.textContent = result.reason || 'Recoleta necessária.';
  }
  msg.classList.remove('hidden');
  renderGuideStep();
}

function onSaveNote() {
  const step = steps()[stepIndex];
  if (!step || step.kind === 'measure') return;
  session = recordStepNote(session, step.id, $('free-notes').value);
  persist();
  const msg = $('measure-msg');
  msg.className = 'alert success';
  msg.textContent = 'Anotação salva.';
  msg.classList.remove('hidden');
}

function onNext() {
  const all = steps();
  if (stepIndex >= all.length - 1) {
    session = goToReview(session);
    persist();
    setStageVisibility();
    return;
  }
  stepIndex += 1;
  $('measure-msg').classList.add('hidden');
  renderGuideStep();
}

function onPrev() {
  if (stepIndex > 0) {
    stepIndex -= 1;
    $('measure-msg').classList.add('hidden');
    renderGuideStep();
  }
}

function buildExportText() {
  ensureSettings();
  ensureScope();
  const ms = measureSteps();
  const mode = $('export-mode')?.value || 'human';
  if (mode === 'cad') return exportCadBimText(session, ms);
  if (mode === 'json') return JSON.stringify(exportCadBimJson(session, ms), null, 2);
  return exportHumanReport(session, ms);
}

function renderReview() {
  ensureSettings();
  ensureScope();
  const s = session.settings;
  $('unit-legend-review').textContent =
    unitLegend(s) +
    ` · Perfil: ${session.surveyScope.profileId} (só módulos ativos no export).`;

  const tbody = $('review-body');
  tbody.innerHTML = '';
  for (const m of measureSteps()) {
    const e = session.measures[m.id];
    const tr = document.createElement('tr');
    const role = getMeasureRole(m.id);
    let status = 'Pendente';
    let asBuilt = '—';
    let safe = '—';
    let stats = '—';
    const disp = displayMeasureTitle(m, e);
    const title = `${disp}${role.axis && !isCustomMeasureId(m.id) ? ` [${role.label}/${role.axis}]` : ''}`;
    if (e?.notApplicable || e?.status === 'absent') {
      status = 'N/A (ausente)';
      asBuilt = '—';
      safe = '—';
      stats = e.notes ? e.notes.slice(0, 40) : 'sem elemento';
    } else if (e?.needsRecollect) {
      status = 'Recoleta';
      stats =
        e.minMm != null ? `${fmt(e.minMm)} – ${fmt(e.maxMm)}` : '—';
    } else if (e?.asBuiltMm != null) {
      status = 'OK';
      asBuilt = fmt(e.asBuiltMm);
      safe = fmt(e.safeMm);
      stats = `${fmt(e.meanMm)} · ${fmt(e.minMm)}–${fmt(e.maxMm)}`;
    }
    const td0 = document.createElement('td');
    td0.textContent = title;
    const td1 = document.createElement('td');
    td1.textContent = asBuilt;
    const td2 = document.createElement('td');
    td2.textContent = safe;
    const td3 = document.createElement('td');
    td3.textContent = stats;
    const td4 = document.createElement('td');
    td4.textContent = status;
    tr.append(td0, td1, td2, td3, td4);
    tbody.appendChild(tr);
  }

  // Element groups L×P×A (só módulos do escopo)
  const boxes = $('element-boxes');
  const ms = measureSteps();
  const groups = listFilledElementGroups(session.measures, s, {
    allowedMeasureIds: new Set(ms.map((m) => m.id)),
    enabledModules: enabledModuleSet(session.surveyScope),
  });
  if (!groups.length) {
    boxes.innerHTML =
      '<p style="color:var(--muted);font-size:0.9rem">Nenhum elemento com dimensões no escopo atual ainda.</p>';
  } else {
    boxes.innerHTML = groups
      .map(
        (g) => `<div class="card" style="margin:0.5rem 0;padding:0.75rem">
        <strong>${escapeHtml(g.label)}</strong>: ${escapeHtml(g.compact)}
        <ul style="margin:0.35rem 0 0;padding-left:1.1rem;color:var(--muted);font-size:0.9rem">
          ${g.labeled.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}
        </ul>
        <div style="font-size:0.8rem;color:var(--muted);margin-top:0.35rem">${escapeHtml(g.legend)}${
          g.frontNote ? ` · ${escapeHtml(g.frontNote)}` : ''
        }</div>
      </div>`
      )
      .join('');
  }

  $('review-desc').textContent = session.basicDescription;
  $('label-slope-L').textContent = `Distância horizontal L entre os pontos (${s.unit})`;
  $('label-slope-L').title = `Distância no CHÃO entre o ponto 1 e o ponto 2, na unidade ${s.unit} (ou com sufixo m/cm/mm). Não é a altura — é o “comprimento do caminho” entre eles no piso.`;
  $('slope-L').title = $('label-slope-L').title;
  renderSlopeUi();
  $('export-text').value = buildExportText();
  if (session.widePhotoDataUrl) {
    const img = $('review-photo');
    img.src = session.widePhotoDataUrl;
    img.classList.add('visible');
  }
}

function renderSlopeUi() {
  const s = ensureSettings();
  const pts = listCeilingHeights(session, measureSteps());
  const sel1 = $('slope-p1');
  const sel2 = $('slope-p2');
  const prev1 = sel1.value;
  const prev2 = sel2.value;
  sel1.innerHTML = '';
  sel2.innerHTML = '';
  if (pts.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = '(meça pé-direitos no guia primeiro)';
    sel1.appendChild(opt.cloneNode(true));
    sel2.appendChild(opt);
  } else {
    for (const p of pts) {
      const o1 = document.createElement('option');
      o1.value = p.id;
      o1.textContent = `${p.label} — ${fmt(p.heightMm)}`;
      sel1.appendChild(o1);
      sel2.appendChild(o1.cloneNode(true));
    }
    if (prev1 && [...sel1.options].some((o) => o.value === prev1)) sel1.value = prev1;
    if (prev2 && [...sel2.options].some((o) => o.value === prev2)) sel2.value = prev2;
    else if (pts.length > 1) sel2.selectedIndex = Math.min(1, pts.length - 1);
  }

  const list = $('slope-list');
  const slopes = session.slopes || [];
  if (slopes.length === 0) {
    list.innerHTML =
      '<p style="color:var(--muted);font-size:0.9rem">Nenhuma inclinação registrada ainda.</p>';
    return;
  }
  let html =
    '<table><thead><tr><th>Par</th><th>Δh</th><th>i%</th><th>Razão</th><th>θ°</th><th>Direção</th><th></th></tr></thead><tbody>';
  for (const sl of slopes) {
    const flag = sl.isHigh ? ' ⚠≥1%' : sl.isNotable ? ' ⚠≥0,5%' : '';
    html += `<tr>
      <td>${sl.point1Label} ↔ ${sl.point2Label}</td>
      <td>${fmt(sl.deltaHMm)}</td>
      <td>${sl.percent}%${flag}</td>
      <td>${sl.ratioLabel}</td>
      <td>${sl.degrees}°</td>
      <td>${sl.directionNote || '—'}</td>
      <td><button type="button" class="secondary slope-del" data-id="${sl.id}" style="margin:0;padding:0.3rem 0.5rem;font-size:0.75rem">Remover</button></td>
    </tr>`;
  }
  html += '</tbody></table>';
  list.innerHTML = html;
  list.querySelectorAll('.slope-del').forEach((btn) => {
    btn.addEventListener('click', () => {
      session = removeSlope(session, btn.getAttribute('data-id'));
      persist();
      renderReview();
    });
  });
}

function onAddSlope() {
  const pts = listCeilingHeights(session, measureSteps());
  const id1 = $('slope-p1').value;
  const id2 = $('slope-p2').value;
  const p1 = pts.find((p) => p.id === id1);
  const p2 = pts.find((p) => p.id === id2);
  const msg = $('slope-msg');
  if (!p1 || !p2) {
    msg.className = 'alert error';
    msg.textContent = 'Selecione dois pontos de pé-direito já medidos.';
    msg.classList.remove('hidden');
    return;
  }
  if (p1.id === p2.id) {
    msg.className = 'alert warn';
    msg.textContent = 'Escolha dois pontos distintos.';
    msg.classList.remove('hidden');
    return;
  }
  const added = addSlope(session, {
    point1Id: p1.id,
    point2Id: p2.id,
    point1Label: p1.label,
    point2Label: p2.label,
    h1Mm: p1.heightMm,
    h2Mm: p2.heightMm,
    lengthMm: $('slope-L').value,
    directionNote: $('slope-dir').value,
  });
  if (!added.ok) {
    msg.className = 'alert error';
    msg.textContent = added.error;
    msg.classList.remove('hidden');
    return;
  }
  session = added.session;
  persist();
  msg.className = 'alert success';
  msg.textContent = `i = ${added.entry.percent}% · ${added.entry.ratioLabel} · θ ≈ ${added.entry.degrees}° (Δh ${fmt(added.entry.deltaHMm)}).`;
  msg.classList.remove('hidden');
  renderReview();
}

function onSuggestExtremes() {
  const pts = listCeilingHeights(session, measureSteps());
  const pair = pickMaxDeltaHeightPair(pts);
  const msg = $('slope-msg');
  if (!pair.ok) {
    msg.className = 'alert warn';
    msg.textContent = pair.reason;
    msg.classList.remove('hidden');
    return;
  }
  $('slope-p1').value = pair.high.id;
  $('slope-p2').value = pair.low.id;
  msg.className = 'alert success';
  msg.textContent =
    pair.deltaHMm === 0
      ? 'Pontos no mesmo nível (Δh = 0). Informe L se quiser registrar nível.'
      : `Par máx/mín: ${pair.high.label || pair.high.id} (${fmt(pair.high.heightMm)}) ↔ ${pair.low.label || pair.low.id} (${fmt(pair.low.heightMm)}), Δh = ${fmt(pair.deltaHMm)}. Meça L no piso e calcule.`;
  msg.classList.remove('hidden');
}

function onNewSession() {
  if (!confirm('Iniciar nova sessão? Os dados atuais desta aba serão limpos.')) return;
  sessionStorage.removeItem(STORAGE_KEY);
  session = createSession();
  stepIndex = 0;
  renderIntake();
  setStageVisibility();
}

function wire() {
  showFileProtocolBanner();
  restore();
  renderIntake();
  setStageVisibility();

  $('photo-input').addEventListener('change', (ev) => {
    const f = ev.target.files?.[0];
    onPhotoChange(f);
  });
  $('btn-start').addEventListener('click', onStartGuide);
  $('cfg-profile')?.addEventListener('change', () => {
    session = setSurveyProfile(session, $('cfg-profile').value);
    persist();
    renderScopeControls();
  });
  $('btn-save-measure').addEventListener('click', onSaveMeasure);
  $('btn-measure-na')?.addEventListener('click', onMarkAbsent);
  $('btn-clear-na')?.addEventListener('click', onClearAbsent);
  $('btn-save-note').addEventListener('click', onSaveNote);
  $('btn-next').addEventListener('click', onNext);
  $('btn-prev').addEventListener('click', onPrev);
  $('btn-to-review').addEventListener('click', () => {
    session = goToReview(session);
    persist();
    setStageVisibility();
  });
  $('btn-back-guide').addEventListener('click', () => {
    session = backToGuide(session);
    persist();
    setStageVisibility();
  });
  $('btn-new').addEventListener('click', onNewSession);
  $('btn-copy-export').addEventListener('click', async () => {
    const t = $('export-text');
    t.select();
    try {
      await navigator.clipboard.writeText(t.value);
      $('copy-msg').textContent = 'Copiado!';
    } catch {
      document.execCommand('copy');
      $('copy-msg').textContent = 'Copiado (fallback).';
    }
  });
  $('btn-refresh-export')?.addEventListener('click', () => {
    $('export-text').value = buildExportText();
  });
  $('export-mode')?.addEventListener('change', () => {
    $('export-text').value = buildExportText();
  });
  $('btn-add-slope').addEventListener('click', onAddSlope);
  $('btn-suggest-extremes').addEventListener('click', onSuggestExtremes);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', wire);
} else {
  wire();
}
