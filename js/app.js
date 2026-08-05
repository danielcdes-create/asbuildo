/**
 * Asbuildo — composition root (ARCH-01).
 * Intake → medidas guiadas → revisão / export SI.
 */

import { createAppContext } from './app/createAppContext.js';
import { createDomShell } from './app/shell/domShell.js';

/** Composition root: store + adapters + controllers + DOM shell. */
const ctx = createAppContext();
const ui = createDomShell(ctx);

function wire() {
  ui.wire();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', wire);
} else {
  wire();
}
