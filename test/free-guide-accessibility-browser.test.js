import { it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createSession, recordTripleMeasure } from '../js/domain/session.js';
import { getAllSteps, getMeasureSteps } from '../js/domain/guide.js';
import { fmtSession } from '../js/app/sessionHelpers.js';
import { renderFreeGuideList } from '../js/ui/freeGuideView.js';

it('lista livre anuncia status, título e valor com unidade pelo texto visível', async () => {
  let session = createSession({ profileId: 'essential' });
  const steps = getMeasureSteps(session.surveyScope);
  const measured = steps.find((step) => step.id === 'width_1');
  const pending = steps.find((step) => step.id === 'wall_1_length');
  assert.ok(measured);
  assert.ok(pending);
  session = recordTripleMeasure(session, measured.id, 1200, 1200, 1200).session;
  const host = { innerHTML: '', querySelectorAll: () => [] };
  renderFreeGuideList({
    $: (id) => (id === 'free-guide-list' ? host : null),
    session,
    steps: () => getAllSteps(session.surveyScope),
    measureSteps: () => steps,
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
    const value = fmtSession(session, 1200);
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
    const prep = getAllSteps(session.surveyScope).find((step) => step.section === 'Preparação');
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
