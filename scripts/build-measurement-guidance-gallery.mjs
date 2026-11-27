import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { guidanceInventory } from './measurement-guidance-inventory.mjs';
import { guidanceDiagram, measurementIllustration } from '../js/ui/measurementIllustration.js';

const destination = new URL('../artifacts/measurement-guidance/galeria.html', import.meta.url);
const output = fileURLToPath(destination);
const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char]
  );

export async function writeGuidanceGallery(file = output, rows = guidanceInventory()) {
  const css = await readFile(new URL('../css/styles.css', import.meta.url), 'utf8');
  const palette = [
    css.match(/^:root\s*\{[^}]+\}/)?.[0],
    css.match(/body\.sun-mode\s*\{[^}]+\}/)?.[0],
  ].join('\n');
  const illustrationStyles = css.slice(css.indexOf('#step-measurement-guidance:empty'));
  const cards = rows
    .map(({ source, step, face, guidance }) => {
      if (!guidance) throw new Error('Orientação ausente: ' + step.id);
      const d = guidanceDiagram(guidance);
      const parameters = [
        face === 'int' ? 'Int' : 'Ext',
        guidance.reference,
        guidance.anchor,
        guidance.station && 'posição ' + guidance.station,
        guidance.spatialFamily,
      ]
        .filter(Boolean)
        .join(' · ');
      return `<article data-family="${escape(guidance.geometry)}" data-source="${escape(source)}">
      <h2>${escape(step.title)}</h2>
      <p class="metadata"><code>${escape(step.id)}</code> · ${escape(source)}</p>
      <p class="metadata">${escape(guidance.geometry)} · ${escape(parameters)} · v${guidance.version}</p>
      <p>${escape(d.instruction)}</p>${measurementIllustration(d)}
      <p>${escape(d.caution)}</p>
      <details><summary>Procedimento do catálogo</summary><p>${escape(step.how)}</p></details>
      </article>`;
    })
    .join('\n');
  const options = (values) =>
    [...new Set(values)]
      .sort()
      .map((value) => `<option>${escape(value)}</option>`)
      .join('');
  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Galeria de orientação visual · Asbuildo</title>
<style>
${palette}
${illustrationStyles}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 1rem system-ui,sans-serif; }
main { max-width: 96rem; margin: auto; padding: clamp(.75rem,3vw,2rem); }
h1 { margin: 0; }
.filters { display: flex; flex-wrap: wrap; gap: .65rem 1rem; margin-block: 1rem; }
input, select { display: block; padding: .4rem; max-width: 100%; background: var(--surface); color: var(--text); border: 1px solid var(--border); border-radius: .25rem; }
#cards { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,19rem),1fr)); gap: 1rem; }
article { content-visibility: auto; contain-intrinsic-size: auto 32rem; background: var(--surface); border: 1px solid var(--border); border-radius: .75rem; padding: .8rem; overflow-wrap: anywhere; }
h2 { font-size: 1.05rem; margin: 0; }
p { margin-block: .45rem; }
.metadata { font-size: .8rem; color: var(--muted); }
</style></head>
<body><main>
<h1>Orientação visual das medições</h1>
<p>Galeria de desenvolvimento do Asbuildo. Cada ficha registra a associação usada pelo painel de coleta. As ilustrações são esquemáticas.</p>
<div class="filters">
<label>Busca<input id="search" type="search" placeholder="Nome ou identificador"></label>
<label>Origem<select id="source"><option value="">Todas</option>${options(rows.map((r) => r.source))}</select></label>
<label>Família geométrica<select id="family"><option value="">Todas</option>${options(rows.map((r) => r.guidance.geometry))}</select></label>
<label>Tema<select id="theme"><option value="">Escuro</option><option value="sun">Sol</option></select></label>
</div>
<p id="visible-count" aria-live="polite">${rows.length} variantes</p>
<section id="cards" aria-label="Matriz de cobertura">${cards}</section>
</main><script>
const cards = Array.from(document.querySelectorAll('article'));
const source = document.querySelector('#source');
const family = document.querySelector('#family');
const theme = document.querySelector('#theme');
const search = document.querySelector('#search');
const count = document.querySelector('#visible-count');
function filter() {
  const query = search.value.toLowerCase().trim();
  let shown = 0;
  for (const card of cards) {
    card.hidden = (source.value && card.dataset.source !== source.value) ||
      (family.value && card.dataset.family !== family.value) ||
      (query && !card.querySelector('h2').textContent.toLowerCase().includes(query) &&
        !card.querySelector('code').textContent.toLowerCase().includes(query));
    if (!card.hidden) shown++;
  }
  count.textContent = shown + ' variantes';
}
search.addEventListener('input', filter);
source.addEventListener('change', filter);
family.addEventListener('change', filter);
theme.addEventListener('change', () => document.body.classList.toggle('sun-mode', theme.value === 'sun'));
</script></body></html>`;
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, html);
  return rows.length;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log(`${await writeGuidanceGallery()} variantes em ${output}`);
}
