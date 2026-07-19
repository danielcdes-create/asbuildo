/**
 * Asbuildo — UI do fluxo intake → medidas guiadas → revisão.
 */
import {
  createSession,
  setWidePhoto,
  setBasicDescription,
  advanceFromIntake,
  canAccessMeasureGuide,
  recordTripleMeasure,
  goToReview,
  backToGuide,
  exportSummaryText,
} from './domain/session.js';
import { getAllSteps, getMeasureSteps } from './domain/guide.js';
import { formatMm, DEFAULT_TOLERANCE_MM } from './domain/consensus.js';

const STORAGE_KEY = 'asbuildo_session_v1';

/** @type {import('./domain/session.js').Session} */
let session = createSession();
let stepIndex = 0;

const steps = getAllSteps();
const measureSteps = getMeasureSteps();

const $ = (id) => document.getElementById(id);

function showFileProtocolBanner() {
  if (location.protocol === 'file:') {
    const el = $('file-protocol-banner');
    if (el) el.classList.remove('hidden');
  }
}

function persist() {
  try {
    const toSave = {
      ...session,
      // keep photo in sessionStorage (may be large); still try
    };
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
  } catch {
    /* quota — ignore */
  }
}

function restore() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data && data.id && data.stage) {
      session = data;
    }
  } catch {
    /* ignore */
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

function renderIntake() {
  $('description').value = session.basicDescription || '';
  $('surveyor').value = session.surveyorName || '';
  $('tolerance').value = String(session.toleranceMm ?? DEFAULT_TOLERANCE_MM);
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
  session = {
    ...session,
    surveyorName: $('surveyor').value.trim(),
    toleranceMm: Math.max(0, Number($('tolerance').value) || DEFAULT_TOLERANCE_MM),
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
  let done = 0;
  for (const m of measureSteps) {
    const e = session.measures[m.id];
    if (e && e.finalMm != null && !e.needsRecollect) done++;
  }
  return { done, total: measureSteps.length };
}

function renderGuideStep() {
  if (!canAccessMeasureGuide(session)) {
    session = { ...session, stage: 'intake' };
    setStageVisibility();
    return;
  }

  const step = steps[stepIndex];
  if (!step) return;

  const { done, total } = measureProgress();
  const pct = total ? Math.round((done / total) * 100) : 0;
  $('progress-bar').style.width = `${pct}%`;
  $('progress-label').textContent = `Medidas aceitas: ${done}/${total} (${pct}%)`;

  $('step-section').textContent = step.section;
  $('step-title').textContent = step.title;
  $('step-why').innerHTML = `<strong>Por quê:</strong> ${step.why}`;
  $('step-how').innerHTML = `<strong>Como:</strong> ${step.how}`;
  $('step-tool').innerHTML = `<strong>Ferramenta:</strong> ${step.toolTip}`;
  $('step-counter').textContent = `Etapa ${stepIndex + 1} de ${steps.length}`;

  const isMeasure = step.kind === 'measure';
  $('measure-form').classList.toggle('hidden', !isMeasure);
  $('note-form').classList.toggle('hidden', isMeasure);

  const existing = session.measures[step.id];
  if (isMeasure) {
    $('r1').value = existing?.reading1 ?? '';
    $('r2').value = existing?.reading2 ?? '';
    $('r3').value = existing?.reading3 ?? '';
    $('measure-notes').value = existing?.notes ?? '';
    renderFinalBox(existing);
  } else {
    $('free-notes').value = existing?.notes ?? '';
    $('final-box').classList.add('hidden');
  }

  $('btn-prev').disabled = stepIndex === 0;
  $('btn-next').textContent = stepIndex >= steps.length - 1 ? 'Ir à revisão' : 'Próxima etapa';

  // mini nav for measures only (compact)
  const nav = $('step-nav');
  nav.innerHTML = '';
  measureSteps.forEach((ms, i) => {
    const globalIdx = steps.findIndex((s) => s.id === ms.id);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = String(i + 1);
    btn.title = ms.title;
    const ent = session.measures[ms.id];
    if (globalIdx === stepIndex) btn.classList.add('current');
    if (ent?.finalMm != null && !ent.needsRecollect) btn.classList.add('done');
    if (ent?.needsRecollect) btn.classList.add('recollect');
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
  if (entry.needsRecollect || entry.finalMm == null) {
    box.classList.add('recollect');
    box.innerHTML = `<div class="value">⚠ Recoleta necessária</div>
      <div>As 3 leituras divergem além da tolerância (${session.toleranceMm} mm). Refaça as medições.</div>`;
  } else {
    box.classList.remove('recollect');
    box.innerHTML = `<div class="value">${formatMm(entry.finalMm)}</div>
      <div>Valor final = mediana das 3 leituras (spread aceitável ≤ ${session.toleranceMm} mm).</div>`;
  }
}

function onSaveMeasure() {
  const step = steps[stepIndex];
  if (!step || step.kind !== 'measure') return;
  const { session: next, result } = recordTripleMeasure(
    session,
    step.id,
    $('r1').value,
    $('r2').value,
    $('r3').value,
    $('measure-notes').value
  );
  session = next;
  persist();
  renderFinalBox(session.measures[step.id]);
  const msg = $('measure-msg');
  if (result.ok) {
    msg.className = 'alert success';
    msg.textContent = `Valor final definido: ${formatMm(result.finalMm)} (spread ${result.spreadMm} mm).`;
  } else {
    msg.className = 'alert warn';
    msg.textContent = result.reason || 'Recoleta necessária.';
  }
  msg.classList.remove('hidden');
  renderGuideStep();
}

function onSaveNote() {
  const step = steps[stepIndex];
  if (!step || step.kind === 'measure') return;
  const notes = $('free-notes').value;
  session = {
    ...session,
    measures: {
      ...session.measures,
      [step.id]: {
        id: step.id,
        reading1: null,
        reading2: null,
        reading3: null,
        finalMm: null,
        needsRecollect: false,
        notes,
      },
    },
  };
  persist();
  const msg = $('measure-msg');
  msg.className = 'alert success';
  msg.textContent = 'Anotação salva.';
  msg.classList.remove('hidden');
}

function onNext() {
  if (stepIndex >= steps.length - 1) {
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

function renderReview() {
  const tbody = $('review-body');
  tbody.innerHTML = '';
  for (const m of measureSteps) {
    const e = session.measures[m.id];
    const tr = document.createElement('tr');
    let status = 'Pendente';
    let final = '—';
    if (e?.needsRecollect) {
      status = 'Recoleta';
      final = '—';
    } else if (e?.finalMm != null) {
      status = 'OK';
      final = `${e.finalMm} mm`;
    }
    tr.innerHTML = `<td>${m.title}</td><td>${final}</td><td>${status}</td>`;
    tbody.appendChild(tr);
  }
  $('review-desc').textContent = session.basicDescription;
  $('export-text').value = exportSummaryText(session, measureSteps);
  if (session.widePhotoDataUrl) {
    const img = $('review-photo');
    img.src = session.widePhotoDataUrl;
    img.classList.add('visible');
  }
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
  $('btn-save-measure').addEventListener('click', onSaveMeasure);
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
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', wire);
} else {
  wire();
}
