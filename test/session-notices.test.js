import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  dismissSessionNotice,
  markDismissibleNotice,
  sessionNoticeDismissed,
} from '../js/ui/sessionNotices.js';

const root = join(import.meta.dirname, '..');

function fakeEl() {
  /** @type {any} */
  const el = {
    dataset: {},
    className: '',
    attrs: {},
    removed: false,
    classList: {
      add: (c) => {
        el.className += ' ' + c;
      },
    },
    getAttribute: (n) => el.attrs[n],
    setAttribute: (n, v) => {
      el.attrs[n] = v;
    },
    hasAttribute: (n) => Object.hasOwn(el.attrs, n),
    remove: () => {
      el.removed = true;
    },
  };
  return el;
}

describe('avisos da sessão', () => {
  it('marca o aviso e a mesma chave some na sessão', () => {
    const key = 'legacy-media-missing-test-' + Date.now();
    const el = fakeEl();
    assert.equal(sessionNoticeDismissed(key), false);
    const marked = markDismissibleNotice(el, key);
    assert.equal(marked, el);
    assert.equal(el.dataset.sessionDismiss, key);
    assert.match(el.className, /session-dismissible/);
    dismissSessionNotice(key);
    assert.equal(sessionNoticeDismissed(key), true);
    const again = fakeEl();
    assert.equal(markDismissibleNotice(again, key), null);
    assert.equal(again.removed, true);
  });

  it('boot do app usa aviso dispensável na migração de fotos', () => {
    const app = readFileSync(join(root, 'js/app.js'), 'utf8');
    assert.match(app, /markDismissibleNotice/);
    assert.match(app, /legacy-media-missing/);
    assert.match(app, /sessionNoticeDismissed/);
  });
});
