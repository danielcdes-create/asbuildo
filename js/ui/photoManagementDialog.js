// @ts-check
import { readAndCompressImageFile } from '../domain/photo.js';
import { createPhotoOverlay, addOverlayAnnotation } from '../domain/photoOverlay.js';
import { addAssistedReplacement, deleteOriginalWithChildren } from '../domain/photoManagement.js';
import { systemText, uiText } from '../domain/uiSystemText.js';
import { makeInfoTipBtn, wireInfoTips } from './infoTips.js';
let dialogCounter = 0;

function closeAndRemoveDialog(d, opener) {
  try {
    if (d.open) d.close();
  } catch {
    /* ignore */
  }
  d.remove();
  if (opener instanceof HTMLElement && opener.isConnected) {
    opener.focus({ preventScroll: true });
  }
}

/** A native modal provides one reviewable choice for an original and all of its children. */
export async function chooseOriginalDeletion(session, photo) {
  const tr = (text) => systemText(text, session.settings?.locale);
  const children = (session.clarifiedPhotos || []).filter((p) => p.sourceImageId === photo.id);
  return new Promise((resolve) => {
    const opener = document.activeElement;
    const d = document.createElement('dialog');
    d.className = 'photo-management-dialog';
    const titleId = `photo-mgmt-del-title-${++dialogCounter}`;
    const title = document.createElement('h3');
    title.id = titleId;
    title.textContent = tr('Excluir original');
    d.setAttribute('aria-labelledby', titleId);
    const p = document.createElement('p');
    p.textContent =
      photo.fileName +
      ' · ' +
      children.length +
      uiText(
        ' croqui(s) vinculado(s). As medidas de campo permanecem.',
        ' linked sketch(es). Field measurements are kept.',
        session.settings?.locale
      );
    d.append(title, p);
    const finish = (value) => {
      closeAndRemoveDialog(d, opener);
      resolve(value);
    };
    for (const [label, value] of [
      ['Cancelar', null],
      ['Excluir original e manter croquis', 'keep'],
      ...(children.length ? [['Excluir original e todos os croquis', 'delete']] : []),
    ]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = tr(label);
      b.onclick = () => finish(value);
      d.append(b);
    }
    d.oncancel = (e) => {
      e.preventDefault();
      finish(null);
    };
    document.body.append(d);
    d.showModal();
  });
}
export async function removeOriginalReviewed({ photo, getSession, saveSession }) {
  const origin = getSession().id,
    choice = await chooseOriginalDeletion(getSession(), photo);
  if (choice === null) return false;
  if (getSession().id !== origin) throw new Error('O ambiente mudou. Abra a foto novamente.');
  const saved = await saveSession(deleteOriginalWithChildren(getSession(), photo.id, choice));
  if (saved?.ok === false) throw new Error(saved.error || 'Não foi possível salvar a exclusão.');
  return true;
}
/** Substitute is reviewed alongside the original. Both files keep distinct immutable IDs. */
export function openAssistedReplacement({
  photo,
  getSession,
  saveSession,
  writerId,
  onDone,
  onPrepareLegacy,
}) {
  const tr = (text) => systemText(text, getSession().settings?.locale);
  const opener = document.activeElement;
  const origin = getSession().id,
    d = document.createElement('dialog');
  d.className = 'photo-management-dialog';
  const titleId = `photo-mgmt-repl-title-${++dialogCounter}`;
  const headRow = document.createElement('div');
  headRow.className = 'heading-with-info';
  const title = document.createElement('h3');
  title.id = titleId;
  title.textContent = tr('Adicionar foto substituta');
  d.setAttribute('aria-labelledby', titleId);
  const replHelpId = `photo-mgmt-repl-help-${dialogCounter}`;
  const explanation = document.createElement('div');
  explanation.id = replHelpId;
  explanation.className = 'info-tip-panel help-rule hidden';
  explanation.hidden = true;
  explanation.textContent = tr(
    'O original e seus croquis serão preservados para comparação. A substituta terá outro ID e precisará de nova calibração.'
  );
  headRow.append(title, makeInfoTipBtn(replHelpId, tr('Adicionar foto substituta')));
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*,.heic,.heif';
  input.setAttribute('aria-label', tr('Escolher foto substituta'));
  const preview = document.createElement('div');
  preview.className = 'replacement-preview';
  const old = document.createElement('img');
  old.src = photo.dataUrl;
  old.alt = tr('Original preservado');
  preview.append(old);
  const copy = document.createElement('input');
  copy.type = 'checkbox';
  const label = document.createElement('label');
  label.append(copy, tr(' Copiar anotações para revisão (sem escala e sem vínculos a pontos)'));
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = tr('Cancelar');
  cancel.onclick = () => {
    generation++;
    closed = true;
    closeAndRemoveDialog(d, opener);
  };
  const confirm = document.createElement('button');
  confirm.type = 'button';
  confirm.textContent = tr('Confirmar substituta e preservar original');
  confirm.disabled = true;
  /** @type {any} */
  let selected = null;
  let busy = false,
    closed = false,
    generation = 0;
  input.onchange = async () => {
    if (busy || closed) return;
    const request = ++generation;
    const isCurrent = () => {
      if (getSession().id !== origin && !closed) {
        closed = true;
        generation++;
        closeAndRemoveDialog(d, opener);
      }
      return !closed && request === generation;
    };
    d.dataset.uiPending = 'true';
    confirm.disabled = true;
    selected = null;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const r = await readAndCompressImageFile(file);
      if (!isCurrent()) return;
      if (!r.ok) {
        status.textContent = tr(r.error);
        return;
      }
      const image = new Image();
      image.src = r.dataUrl;
      await image.decode();
      if (!isCurrent()) return;
      image.alt = tr('Substituta para revisão');
      preview.replaceChildren(old, image);
      selected = { ...r, width: image.naturalWidth, height: image.naturalHeight };
      confirm.disabled = false;
    } catch (error) {
      if (isCurrent())
        status.textContent = tr(error instanceof Error ? error.message : String(error));
    } finally {
      if (request === generation) d.dataset.uiPending = 'false';
    }
  };
  confirm.onclick = async () => {
    if (!selected || busy) return;
    busy = true;
    d.dataset.uiPending = 'true';
    confirm.disabled = true;
    cancel.disabled = true;
    input.disabled = true;
    copy.disabled = true;
    try {
      if (typeof onPrepareLegacy === 'function') await onPrepareLegacy(selected.dataUrl);
      if (getSession().id !== origin) throw new Error('O ambiente mudou. Reabra a substituição.');
      const r = addAssistedReplacement(getSession(), photo.id, selected);
      let overlay = createPhotoOverlay(r.imageId, selected.width, selected.height, writerId);
      overlay.library = {
        favorite: false,
        cover: false,
        syncExcluded: false,
        previousImageId: photo.id,
      };
      if (copy.checked)
        for (const a of Object.values(getSession().photoOverlays?.[photo.id]?.annotations || {}))
          if (!a.deleted) {
            overlay = addOverlayAnnotation(
              overlay,
              a.kind,
              a.points,
              ('REVISAR · ' + a.text).slice(0, 300),
              writerId
            );
          }
      const saved = await saveSession({
        ...r.session,
        photoOverlays: { ...r.session.photoOverlays, [r.imageId]: overlay },
      });
      if (getSession().id !== origin || closed) {
        closed = true;
        closeAndRemoveDialog(d, opener);
        return;
      }
      if (saved?.ok === false)
        throw new Error(saved.error || 'Não foi possível salvar a substituta.');
      closeAndRemoveDialog(d, opener);
      onDone?.();
    } catch (error) {
      status.textContent = tr(error instanceof Error ? error.message : String(error));
    } finally {
      busy = false;
      d.dataset.uiPending = 'false';
      confirm.disabled = !selected;
      cancel.disabled = false;
      input.disabled = false;
      copy.disabled = false;
    }
  };
  d.oncancel = (e) => {
    if (busy) e.preventDefault();
    else {
      e.preventDefault();
      closed = true;
      generation++;
      closeAndRemoveDialog(d, opener);
    }
  };
  d.append(headRow, explanation, input, preview, label, status, cancel, confirm);
  wireInfoTips(d);
  document.body.append(d);
  d.showModal();
}
