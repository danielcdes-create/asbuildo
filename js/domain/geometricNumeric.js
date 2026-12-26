// @ts-check

export function finiteNum(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function fmtPt(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return String(v ?? '');
  return String(v).replace('.', ',');
}

export function round2(v) {
  const r = Math.round(v * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
}

export function escapeXml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
