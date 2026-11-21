/**
 * Gera `artifacts/ux-audit/visual-catalog.html` a partir de `raw-telemetry.json`.
 * Catálogo visual interativo com filtros por módulo, viewport, alertas ergonômicos,
 * busca instantânea, comparação lado a lado Desktop × Mobile e lightbox de inspeção.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const telemetryPath = path.join(__dirname, 'raw-telemetry.json');
const outHtmlPath = path.join(__dirname, 'visual-catalog.html');

const data = JSON.parse(fs.readFileSync(telemetryPath, 'utf8'));

const MODULE_LABELS = {
  '00-onboarding-banners': '00 · Onboarding & Banners',
  '01-home-library': '01 · Home / Obras e Cômodos',
  '02-intake-scope': '02 · Escopo / Intake',
  '03-guide-measure': '03 · Coleta / 2 · Medir',
  '04-review-export': '04 · Revisão & Exportação',
  '05-media-editors': '05 · Mídia, Lightbox & Editores',
  '06-settings-help': '06 · Ajustes, Temas, i18n & Ajuda',
};

const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Catálogo Visual de Auditoria UX/UI — Asbuildo v${data.appVersion}</title>
  <style>
    :root {
      --bg: #0b1017;
      --surface: #131c27;
      --surface2: #1c2838;
      --border: #2a3a50;
      --text: #e8eef6;
      --muted: #8fa2ba;
      --accent: #3d9cf0;
      --ok: #3ecf8e;
      --warn: #f0b429;
      --danger: #f07178;
      --radius: 12px;
      --font: 'Segoe UI', system-ui, -apple-system, sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: var(--font);
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    header.hero {
      padding: 1.5rem 2rem 1.25rem;
      background: linear-gradient(180deg, #152232 0%, var(--bg) 100%);
      border-bottom: 1px solid var(--border);
    }
    .hero-top {
      max-width: 1440px;
      margin: 0 auto;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-end;
      gap: 1rem;
    }
    h1 { margin: 0; font-size: 1.55rem; letter-spacing: -0.01em; }
    .subtitle { margin: 0.25rem 0 0; color: var(--muted); font-size: 0.92rem; }
    .kpi-strip {
      max-width: 1440px;
      margin: 1.15rem auto 0;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 0.75rem;
    }
    .kpi {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 0.75rem 0.9rem;
    }
    .kpi-val {
      font-size: 1.4rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      color: var(--text);
    }
    .kpi-val.ok { color: var(--ok); }
    .kpi-val.warn { color: var(--warn); }
    .kpi-lbl { font-size: 0.78rem; color: var(--muted); }
    .toolbar {
      position: sticky;
      top: 0;
      z-index: 20;
      background: rgba(11, 16, 23, 0.92);
      backdrop-filter: blur(10px);
      border-bottom: 1px solid var(--border);
      padding: 0.75rem 2rem;
    }
    .toolbar-inner {
      max-width: 1440px;
      margin: 0 auto;
      display: flex;
      flex-wrap: wrap;
      gap: 0.65rem;
      align-items: center;
    }
    input[type="search"], select {
      background: var(--surface);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 0.5rem 0.75rem;
      font: inherit;
      font-size: 0.88rem;
      min-height: 38px;
    }
    input[type="search"] { flex: 1 1 240px; }
    .mode-btn {
      background: var(--surface);
      color: var(--muted);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 0.45rem 0.8rem;
      font: inherit;
      font-size: 0.85rem;
      font-weight: 600;
      cursor: pointer;
      min-height: 38px;
    }
    .mode-btn.active {
      background: var(--accent);
      color: #0b1017;
      border-color: var(--accent);
    }
    .count-pill {
      margin-left: auto;
      font-size: 0.84rem;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }
    main {
      max-width: 1440px;
      margin: 0 auto;
      padding: 1.5rem 2rem 4rem;
    }
    .module-section { margin-bottom: 2.5rem; }
    .module-title {
      font-size: 1.18rem;
      margin: 0 0 1rem;
      padding-bottom: 0.45rem;
      border-bottom: 1px solid var(--border);
      color: var(--accent);
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .cards-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
      gap: 1.1rem;
    }
    .cards-paired {
      display: flex;
      flex-direction: column;
      gap: 1.25rem;
    }
    .pair-row {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 1rem;
    }
    .pair-head {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 0.5rem;
      margin-bottom: 0.85rem;
    }
    .pair-head h3 { margin: 0; font-size: 1rem; color: var(--text); }
    .pair-purpose { margin: 0.2rem 0 0; font-size: 0.86rem; color: var(--muted); width: 100%; }
    .pair-shots {
      display: grid;
      grid-template-columns: 1.85fr 1fr;
      gap: 1rem;
      align-items: start;
    }
    @media (max-width: 900px) {
      .pair-shots { grid-template-columns: 1fr; }
      header.hero, .toolbar, main { padding-inline: 1rem; }
    }
    .shot-card {
      background: var(--surface2);
      border: 1px solid var(--border);
      border-radius: 10px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .shot-thumb-wrap {
      position: relative;
      height: 250px;
      overflow: hidden;
      background: #070a0f;
      cursor: zoom-in;
      border-bottom: 1px solid var(--border);
    }
    .shot-thumb-wrap img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: top center;
      display: block;
      transition: transform 0.2s ease;
    }
    .shot-thumb-wrap:hover img { transform: scale(1.02); }
    .vp-badge {
      position: absolute;
      top: 8px;
      left: 8px;
      padding: 0.18rem 0.5rem;
      border-radius: 6px;
      font-size: 0.72rem;
      font-weight: 700;
      background: rgba(11, 16, 23, 0.86);
      border: 1px solid var(--border);
      color: var(--text);
    }
    .shot-body { padding: 0.7rem 0.85rem; display: flex; flex-direction: column; gap: 0.4rem; }
    .shot-route {
      font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
      font-size: 0.75rem;
      color: var(--accent);
      overflow-wrap: anywhere;
    }
    .shot-title { font-weight: 650; font-size: 0.9rem; }
    .shot-desc { font-size: 0.82rem; color: var(--muted); }
    .metrics {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
      margin-top: 0.2rem;
    }
    .chip {
      font-size: 0.72rem;
      padding: 0.12rem 0.45rem;
      border-radius: 999px;
      background: rgba(143, 162, 186, 0.14);
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }
    .chip.warn { background: rgba(240, 180, 41, 0.18); color: var(--warn); }
    .chip.danger { background: rgba(240, 113, 120, 0.18); color: var(--danger); }
    .chip.ok { background: rgba(62, 207, 142, 0.16); color: var(--ok); }
    table.ina-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.85rem;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      overflow: hidden;
    }
    .ina-table th, .ina-table td {
      text-align: left;
      padding: 0.65rem 0.8rem;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }
    .ina-table th { color: var(--muted); background: var(--surface2); }
    dialog#inspector {
      width: min(1360px, 96vw);
      max-height: 94vh;
      background: var(--surface);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 0;
    }
    dialog#inspector::backdrop { background: rgba(0, 0, 0, 0.82); }
    .insp-head {
      position: sticky;
      top: 0;
      z-index: 3;
      background: var(--surface2);
      padding: 0.85rem 1.15rem;
      border-bottom: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
    }
    .insp-close {
      background: var(--surface);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 0.4rem 0.8rem;
      cursor: pointer;
      font-weight: 700;
    }
    .insp-body {
      padding: 1.15rem;
      overflow-y: auto;
      max-height: calc(94vh - 64px);
    }
    .insp-img-wrap {
      background: #06080c;
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 0.75rem;
      text-align: center;
      overflow: auto;
    }
    .insp-img-wrap img {
      max-width: 100%;
      height: auto;
      border-radius: 6px;
    }
  </style>
</head>
<body>
  <header class="hero">
    <div class="hero-top">
      <div>
        <h1>Catálogo Visual & Telemetria de Interface — Asbuildo v${data.appVersion}</h1>
        <p class="subtitle">Auditoria integral automatizada via Playwright · Desktop (1440×900) &amp; Mobile (390×844) · Gerado em ${data.generatedAt}</p>
      </div>
      <nav style="display:flex;flex-wrap:wrap;gap:0.5rem">
        <a href="UX_AUDIT_REPORT.md" style="color:var(--text);text-decoration:none;background:var(--surface2);border:1px solid var(--border);padding:0.4rem 0.75rem;border-radius:8px;font-size:0.82rem;font-weight:600">UX_AUDIT_REPORT.md</a>
        <a href="navigation-map.md" style="color:var(--text);text-decoration:none;background:var(--surface2);border:1px solid var(--border);padding:0.4rem 0.75rem;border-radius:8px;font-size:0.82rem">navigation-map.md</a>
        <a href="design-system-inventory.md" style="color:var(--text);text-decoration:none;background:var(--surface2);border:1px solid var(--border);padding:0.4rem 0.75rem;border-radius:8px;font-size:0.82rem">design-system-inventory.md</a>
        <a href="screen-inventory.csv" style="color:var(--text);text-decoration:none;background:var(--surface2);border:1px solid var(--border);padding:0.4rem 0.75rem;border-radius:8px;font-size:0.82rem">screen-inventory.csv</a>
        <a href="redesign-prototype.html" style="color:#fff;text-decoration:none;background:#1f6feb;border:1px solid #388bfd;padding:0.4rem 0.85rem;border-radius:8px;font-size:0.82rem;font-weight:700">Abrir Protótipo de Redesenho (Fase 5) →</a>
      </nav>
    </div>
    <div class="kpi-strip" id="kpi-strip"></div>
  </header>

  <div class="toolbar">
    <div class="toolbar-inner">
      <input type="search" id="q" placeholder="Buscar por tela, rota, módulo, estado ou finalidade…" />
      <select id="mod-filter">
        <option value="">Todos os módulos</option>
      </select>
      <select id="vp-filter">
        <option value="all">Todas as viewports</option>
        <option value="desktop">Desktop (1440×900)</option>
        <option value="mobile">Mobile (390×844)</option>
      </select>
      <select id="flag-filter">
        <option value="">Todos os estados</option>
        <option value="tall">Telas longas (&gt; 2.0× altura da tela)</option>
        <option value="infotips">Alta densidade de "i" (&ge; 8 botões)</option>
        <option value="touch44">Controles &lt; 44px detectados</option>
        <option value="overflow">Overflow horizontal</option>
      </select>
      <button type="button" class="mode-btn active" id="btn-mode-paired">Comparar Desktop × Mobile</button>
      <button type="button" class="mode-btn" id="btn-mode-grid">Grade Individual</button>
      <span class="count-pill" id="count-pill"></span>
    </div>
  </div>

  <main>
    <div id="catalog-root"></div>

    <section class="module-section" style="margin-top: 3rem">
      <h2 class="module-title">Superfícies Inacessíveis, Aposentadas no DOM ou Dependentes de Hardware (${data.inaccessible.length})</h2>
      <table class="ina-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>Módulo / Página</th>
            <th>Localização / Rota</th>
            <th>Status</th>
            <th>Evidência Técnica</th>
          </tr>
        </thead>
        <tbody id="ina-tbody"></tbody>
      </table>
    </section>
  </main>

  <dialog id="inspector">
    <div class="insp-head">
      <div>
        <strong id="insp-title"></strong>
        <div id="insp-sub" style="font-size: 0.8rem; color: var(--muted)"></div>
      </div>
      <button type="button" class="insp-close" id="insp-close">Fechar (Esc)</button>
    </div>
    <div class="insp-body">
      <div id="insp-metrics" class="metrics" style="margin-bottom: 0.9rem"></div>
      <div class="insp-img-wrap">
        <img id="insp-img" alt="Captura em resolução original" />
      </div>
    </div>
  </dialog>

  <script>
    const DATA = ${JSON.stringify(data)};
    const MODULE_LABELS = ${JSON.stringify(MODULE_LABELS)};

    let viewMode = 'paired';
    const qInput = document.getElementById('q');
    const modFilter = document.getElementById('mod-filter');
    const vpFilter = document.getElementById('vp-filter');
    const flagFilter = document.getElementById('flag-filter');
    const root = document.getElementById('catalog-root');
    const countPill = document.getElementById('count-pill');

    // KPIs
    const deskRecords = DATA.captured.filter(r => r.viewportKey === 'desktop');
    const avgWaste = deskRecords.length
      ? Math.round(deskRecords.reduce((s, r) => s + (r.telemetry.wastedDesktopSpacePct || 0), 0) / deskRecords.length)
      : 0;
    const maxFold = Math.max(...DATA.captured.map(r => r.telemetry.foldMultiple || 1));

    const kpis = [
      { val: DATA.summary.capturedCount, lbl: 'Screenshots Capturados', cls: 'ok' },
      { val: DATA.summary.distinctScreensStates, lbl: 'Telas / Estados Únicos', cls: '' },
      { val: DATA.summary.inaccessibleDocumentedCount, lbl: 'Superfícies Inacessíveis Doc.', cls: 'warn' },
      { val: DATA.summary.totalPageErrors, lbl: 'Erros de Runtime (pageerror)', cls: DATA.summary.totalPageErrors === 0 ? 'ok' : 'danger' },
      { val: avgWaste + '%', lbl: 'Largura Ociosa Média (Desktop)', cls: 'warn' },
      { val: maxFold.toFixed(1) + '×', lbl: 'Maior Extensão Vertical (Folds)', cls: 'warn' },
    ];
    document.getElementById('kpi-strip').innerHTML = kpis
      .map(k => \`<div class="kpi"><div class="kpi-val \${k.cls}">\${k.val}</div><div class="kpi-lbl">\${k.lbl}</div></div>\`)
      .join('');

    // Module options
    Object.entries(MODULE_LABELS).forEach(([k, v]) => {
      const opt = document.createElement('option');
      opt.value = k;
      opt.textContent = v;
      modFilter.appendChild(opt);
    });

    // Inaccessible rows
    document.getElementById('ina-tbody').innerHTML = DATA.inaccessible.map(i => \`
      <tr>
        <td><code>\${i.id}</code></td>
        <td><strong>\${i.page}</strong><br/><span style="color:var(--muted);font-size:0.78rem">\${i.module}</span></td>
        <td><code>\${i.route}</code></td>
        <td><span class="chip warn">\${i.status}</span></td>
        <td>\${i.purpose}</td>
      </tr>
    \`).join('');

    function metricChips(r) {
      const t = r.telemetry;
      const chips = [
        \`<span class="chip \${t.foldMultiple > 2.2 ? 'warn' : ''}">Altura: \${t.scrollHeight}px (\${t.foldMultiple}×)</span>\`,
        \`<span class="chip">Controles: \${t.interactiveCount}</span>\`,
        \`<span class="chip \${t.infoTipCount >= 8 ? 'warn' : ''}">Botões "i": \${t.infoTipCount}</span>\`,
      ];
      if (r.viewportKey === 'desktop' && t.wastedDesktopSpacePct >= 40) {
        chips.push(\`<span class="chip warn">Vazio lateral: \${t.wastedDesktopSpacePct}%</span>\`);
      }
      if (t.undersizedTouch44Count > 0) {
        chips.push(\`<span class="chip warn">&lt;44px: \${t.undersizedTouch44Count}</span>\`);
      }
      if (t.hasHorizontalOverflow) {
        chips.push(\`<span class="chip danger">Overflow X</span>\`);
      } else {
        chips.push(\`<span class="chip ok">Sem overflow X</span>\`);
      }
      return chips.join('');
    }

    function matches(r) {
      const q = qInput.value.trim().toLowerCase();
      if (modFilter.value && r.module !== modFilter.value) return false;
      if (vpFilter.value !== 'all' && r.viewportKey !== vpFilter.value) return false;
      const f = flagFilter.value;
      if (f === 'tall' && r.telemetry.foldMultiple <= 2.0) return false;
      if (f === 'infotips' && r.telemetry.infoTipCount < 8) return false;
      if (f === 'touch44' && r.telemetry.undersizedTouch44Count === 0) return false;
      if (f === 'overflow' && !r.telemetry.hasHorizontalOverflow) return false;
      if (q) {
        const hay = [r.id, r.module, r.page, r.state, r.route, r.purpose].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }

    function openInspector(r) {
      const dlg = document.getElementById('inspector');
      document.getElementById('insp-title').textContent = \`\${r.baseId} · \${r.page} (\${r.state}) — \${r.viewport}\`;
      document.getElementById('insp-sub').textContent = \`\${r.route} — \${r.purpose}\`;
      document.getElementById('insp-metrics').innerHTML = metricChips(r);
      document.getElementById('insp-img').src = r.screenshot;
      dlg.showModal();
    }

    function renderShotCard(r, showPurpose = true) {
      const idx = DATA.captured.indexOf(r);
      return \`
        <div class="shot-card">
          <div class="shot-thumb-wrap" data-idx="\${idx}">
            <span class="vp-badge">\${r.viewportKey === 'desktop' ? 'Desktop 1440×900' : 'Mobile 390×844'}</span>
            <img src="\${r.screenshot}" loading="lazy" alt="\${r.page} \${r.state}" />
          </div>
          <div class="shot-body">
            <div class="shot-route">\${r.route}</div>
            <div class="shot-title">\${r.id} · \${r.page} — \${r.state}</div>
            \${showPurpose ? \`<div class="shot-desc">\${r.purpose}</div>\` : ''}
            <div class="metrics">\${metricChips(r)}</div>
          </div>
        </div>
      \`;
    }

    function render() {
      const filtered = DATA.captured.filter(matches);
      countPill.textContent = \`Exibindo \${filtered.length} de \${DATA.captured.length} capturas\`;
      const byMod = new Map();
      for (const r of filtered) {
        if (!byMod.has(r.module)) byMod.set(r.module, []);
        byMod.get(r.module).push(r);
      }

      let out = '';
      for (const [mod, items] of byMod.entries()) {
        out += \`<section class="module-section"><h2 class="module-title"><span>\${MODULE_LABELS[mod] || mod}</span><span style="font-size:0.85rem;color:var(--muted)">\${items.length} captura(s)</span></h2>\`;
        if (viewMode === 'paired' && vpFilter.value === 'all') {
          const pairs = new Map();
          for (const item of items) {
            if (!pairs.has(item.baseId)) pairs.set(item.baseId, {});
            pairs.get(item.baseId)[item.viewportKey] = item;
          }
          out += '<div class="cards-paired">';
          for (const [baseId, pair] of pairs.entries()) {
            const ref = pair.desktop || pair.mobile;
            out += \`
              <div class="pair-row">
                <div class="pair-head">
                  <h3>\${baseId} · \${ref.page} — <code>\${ref.state}</code></h3>
                  <code style="color:var(--accent);font-size:0.8rem">\${ref.route}</code>
                  <p class="pair-purpose">\${ref.purpose}</p>
                </div>
                <div class="pair-shots">
                  \${pair.desktop ? renderShotCard(pair.desktop, false) : '<div></div>'}
                  \${pair.mobile ? renderShotCard(pair.mobile, false) : '<div></div>'}
                </div>
              </div>
            \`;
          }
          out += '</div>';
        } else {
          out += '<div class="cards-grid">' + items.map(r => renderShotCard(r, true)).join('') + '</div>';
        }
        out += '</section>';
      }
      root.innerHTML = out || '<p style="color:var(--muted)">Nenhuma captura corresponde aos filtros aplicados.</p>';
      root.querySelectorAll('[data-idx]').forEach(el => {
        el.addEventListener('click', () => openInspector(DATA.captured[Number(el.getAttribute('data-idx'))]));
      });
    }

    [qInput, modFilter, vpFilter, flagFilter].forEach(el => el.addEventListener('input', render));
    document.getElementById('btn-mode-paired').addEventListener('click', (e) => {
      viewMode = 'paired';
      e.target.classList.add('active');
      document.getElementById('btn-mode-grid').classList.remove('active');
      render();
    });
    document.getElementById('btn-mode-grid').addEventListener('click', (e) => {
      viewMode = 'grid';
      e.target.classList.add('active');
      document.getElementById('btn-mode-paired').classList.remove('active');
      render();
    });
    document.getElementById('insp-close').addEventListener('click', () => document.getElementById('inspector').close());
    document.getElementById('inspector').addEventListener('click', (e) => {
      if (e.target.id === 'inspector') e.target.close();
    });

    render();
  </script>
</body>
</html>`;

fs.writeFileSync(outHtmlPath, html, 'utf8');
console.log(`[ux-audit] Generated ${outHtmlPath}`);
