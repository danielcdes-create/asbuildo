/**
 * Hierarquia Obra › Cômodo › Checklist — roomName e gates.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  setRoomName,
  setBasicDescription,
  resolveRoomName,
  hasRoomIdentity,
  canAccessMeasureGuide,
  advanceFromIntake,
  addWidePhoto,
} from '../js/domain/session.js';
import { deriveSessionTitle, entryFromSession } from '../js/domain/sessionLibrary.js';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('hierarchy — roomName vs description', () => {
  it('resolveRoomName prefere roomName a basicDescription', () => {
    let s = createSession();
    s = setBasicDescription(s, 'Notas longas do local');
    s = setRoomName(s, 'Salinha');
    assert.equal(resolveRoomName(s), 'Salinha');
    assert.equal(deriveSessionTitle(s), 'Salinha');
  });

  it('legado: só basicDescription ainda conta como identidade', () => {
    let s = createSession();
    s = setBasicDescription(s, 'Cozinha antiga');
    assert.equal(resolveRoomName(s), 'Cozinha antiga');
    assert.equal(hasRoomIdentity(s), true);
  });

  it('gate do guia exige foto + identidade (roomName)', () => {
    let s = createSession();
    assert.equal(canAccessMeasureGuide(s), false);
    s = setRoomName(s, 'Banheiro');
    assert.equal(canAccessMeasureGuide(s), false);
    const added = addWidePhoto(s, { dataUrl: TINY_PNG, fileName: 'a.png' });
    assert.equal(added.ok, true);
    assert.equal(canAccessMeasureGuide(added.session), true);
    const advanced = advanceFromIntake(added.session);
    assert.equal(advanced.ok, true);
  });

  it('entryFromSession usa roomName no título', () => {
    let s = createSession();
    s = setRoomName(s, 'Suíte');
    s = setBasicDescription(s, 'nota opcional');
    const e = entryFromSession(s);
    assert.equal(e.title, 'Suíte');
  });
});
