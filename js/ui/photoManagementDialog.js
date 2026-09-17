import { readAndCompressImageFile } from '../domain/photo.js';
import { createPhotoOverlay, addOverlayAnnotation } from '../domain/photoOverlay.js';
import { addAssistedReplacement, deleteOriginalWithChildren } from '../domain/photoManagement.js';
import { prepareLegacyMedia } from '../app/adapters/legacyMediaAdapter.js';
/** A native modal provides one reviewable choice for an original and all of its children. */
export async function chooseOriginalDeletion(session, photo) {
  const children = (session.clarifiedPhotos || []).filter((p) => p.sourceImageId === photo.id);
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'photo-management-dialog';
    const title = document.createElement('h3');
    title.textContent = 'Excluir original';
    const p = document.createElement('p');
    p.textContent =
      photo.fileName +
      ' · ' +
      children.length +
      ' croqui(s) vinculado(s). As medidas de campo permanecem.';
    d.append(title, p);
    const finish = (value) => {
      d.close();
      d.remove();
      resolve(value);
    };
    for (const [label, value] of [
      ['Cancelar', null],
      ['Excluir original e manter croquis', 'keep'],
      ...(children.length ? [['Excluir original e todos os croquis', 'delete']] : []),
    ]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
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
export function openAssistedReplacement({ photo, getSession, saveSession, writerId, onDone }) {
  const origin = getSession().id,
    d = document.createElement('dialog');
  d.className = 'photo-management-dialog';
  const title = document.createElement('h3');
  title.textContent = 'Adicionar foto substituta';
  const explanation = document.createElement('p');
  explanation.textContent =
    'O original e seus croquis serão preservados para comparação. A substituta terá outro ID e precisará de nova calibração.';
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*,.heic,.heif';
  input.setAttribute('aria-label', 'Escolher foto substituta');
  const preview = document.createElement('div');
  preview.className = 'replacement-preview';
  const old = document.createElement('img');
  old.src = photo.dataUrl;
  old.alt = 'Original preservado';
  preview.append(old);
  const copy = document.createElement('input');
  copy.type = 'checkbox';
  const label = document.createElement('label');
  label.append(copy, ' Copiar anotações para revisão (sem escala e sem vínculos a pontos)');
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Cancelar';
  cancel.onclick = () => {
    d.close();
    d.remove();
  };
  const confirm = document.createElement('button');
  confirm.type = 'button';
  confirm.textContent = 'Confirmar substituta e preservar original';
  confirm.disabled = true;
  let selected = null,
    busy = false;
  input.onchange = async () => {
    confirm.disabled = true;
    selected = null;
    const file = input.files?.[0];
    if (!file) return;
    const r = await readAndCompressImageFile(file);
    if (!r.ok) {
      status.textContent = r.error;
      return;
    }
    const image = new Image();
    image.src = r.dataUrl;
    await image.decode();
    image.alt = 'Substituta para revisão';
    preview.replaceChildren(old, image);
    selected = { ...r, width: image.naturalWidth, height: image.naturalHeight };
    confirm.disabled = false;
  };
  confirm.onclick = async () => {
    if (!selected || busy) return;
    busy = true;
    confirm.disabled = true;
    cancel.disabled = true;
    try {
      await prepareLegacyMedia(selected.dataUrl);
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
      if (saved?.ok === false)
        throw new Error(saved.error || 'Não foi possível salvar a substituta.');
      d.close();
      d.remove();
      onDone?.();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      confirm.disabled = !selected;
      cancel.disabled = false;
    }
  };
  d.oncancel = (e) => {
    if (busy) e.preventDefault();
    else d.remove();
  };
  d.append(title, explanation, input, preview, label, status, cancel, confirm);
  document.body.append(d);
  d.showModal();
}
