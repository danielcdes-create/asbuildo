import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';

test('pendências têm fonte vermelha em coleta, percurso, elementos e revisão', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(`<main id="panel-guide">
   <button id="submeasure" class="pro-chip-edit measure-pending">Altura pendente</button>
   <button id="measured" class="pro-chip-edit">Largura 1200 mm</button>
   <p id="shared" class="pro-shared-pending">Falta profundidade</p>
   <ul class="pro-pending-list"><li><button id="route">Medir rodapé</button></li></ul>
   <ul><li class="free-guide-row"><span class="tag tag-partial">Parcial</span><span id="free" class="free-guide-row-title">Parede 2</span></li></ul>
   <ul class="sink-fields"><li><button id="sink" class="measure-pending">Cuba</button></li></ul>
   <div class="step-nav"><button id="map" class="point-state-neutral">3</button></div>
  </main><section id="panel-review">
   <ul id="review-pendencies-list"><li><button id="review">Recoletar</button></li></ul>
   <ul class="missing-checklist-list"><li><span class="tag tag-recollect">Recoletar</span><span id="checklist" class="checklist-go-title">Parede</span></li>
   <li><span class="tag tag-attention">Atenção</span><span id="recommended" class="checklist-go-title">Diagonal</span></li></ul>
  </section>`);
    await page.addStyleTag({ content: await readFile('css/styles.css', 'utf8') });
    const colors = await page.evaluate(() =>
      Object.fromEntries(
        [
          'submeasure',
          'measured',
          'shared',
          'route',
          'free',
          'sink',
          'map',
          'review',
          'checklist',
          'recommended',
        ].map((id) => [id, globalThis.getComputedStyle(document.getElementById(id)).color])
      )
    );
    for (const [id, color] of Object.entries(colors)) {
      if (id === 'measured') assert.equal(color, 'rgb(61, 156, 240)');
      else if (id === 'recommended') assert.equal(color, 'rgb(240, 180, 41)', id);
      else assert.equal(color, 'rgb(240, 113, 120)', id);
    }
  } finally {
    await browser.close();
  }
});
