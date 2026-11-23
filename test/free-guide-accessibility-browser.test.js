import { it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createSession, recordTripleMeasure } from '../js/domain/session.js';
import { addProWall } from '../js/domain/proSequence.js';
import { fmtSession, stepsForSession, measureStepsForSession } from '../js/app/sessionHelpers.js';
import { renderFreeGuideList } from '../js/ui/freeGuideView.js';

it('lista livre complementar anuncia status, título e valor com unidade pelo texto visível', async () => {
  let session = addProWall(addProWall(createSession()).session).session;
  const steps = measureStepsForSession(session);
  const measured = steps.find((s) => s.id === 'pro_wall_1_length');
  const pending = steps.find((s) => s.id === 'pro_wall_2_length');
  assert.ok(measured);
  assert.ok(pending);
  session = recordTripleMeasure(session, measured.id, 2700, 2700, 2700).session;
  const host = { innerHTML: '', querySelectorAll: () => [] };
  renderFreeGuideList({
    $: (id) => (id === 'free-guide-list' ? host : null),
    session,
    steps: () => stepsForSession(session),
    measureSteps: () => measureStepsForSession(session),
    fmt: (mm) => fmtSession(session, mm),
    escapeHtml: (value) =>
      String(value).replace(
        /[&<>"']/g,
        (char) =>
          ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;',
          })[char]
      ),
    onOpenStep: () => {},
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(host.innerHTML);
    const value = fmtSession(session, 2700);
    assert.match(value, /mm/);
    assert.equal(
      await page
        .getByRole('button', {
          name: `OK ${measured.title} ${value}`,
          exact: true,
        })
        .count(),
      1
    );
    assert.equal(
      await page
        .getByRole('button', {
          name: `Pendente ${pending.title}`,
          exact: true,
        })
        .count(),
      1
    );
    const prep = stepsForSession(session).find((step) => step.section === 'Preparação');
    assert.ok(prep);
    assert.equal(
      await page
        .getByRole('button', {
          name: `Ver ${prep.title}`,
          exact: true,
        })
        .count(),
      1
    );
  } finally {
    await browser.close();
  }
});
