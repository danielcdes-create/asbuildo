// @ts-check
import { isLightThemeActive } from '../domain/fieldPrefs.js';
import { uiText } from '../domain/uiSystemText.js';
import { drawingColor } from '../domain/drawingPalette.js';
import { sharedWallContacts } from '../domain/spatialElements.js';
import { fitTransform, toSvg, escapeXml, fmtMm } from '../domain/floorPlanView.js';
import { planViewOrigin, planOriginSvg } from '../domain/measurementReference.js';
import { infoTipPair } from './infoTips.js';

/** @param {any} ctx @param {string} id */
const wallName = (ctx, id) =>
  uiText('Parede ', 'Wall ', ctx.session.settings?.locale) +
  ((ctx.session.proSequence || []).find((w) => w.id === id)?.order ?? '?');
/** @param {any} ctx @param {any} source */
function editButton(ctx, source) {
  return (
    '<button type="button" class="pro-chip-edit" data-shared-edit="' +
    ctx.escapeHtml(source.editMeasureId) +
    '">' +
    uiText('Editar ', 'Edit ', ctx.session.settings?.locale) +
    ctx.escapeHtml(source.label) +
    '</button>'
  );
}
/** @param {any} ctx @param {any} wall */
export function sharedWallHtml(ctx, wall) {
  const model = ctx.spatial;
  if (!model) return '';
  const e = ctx.escapeHtml;
  const tr = (pt, en) => uiText(pt, en, ctx.session.settings?.locale);
  const incoming = sharedWallContacts(model, wall.id);
  const owners = model.volumes.filter((v) => v.hostWallId === wall.id);
  const outgoing = owners
    .map((source) => {
      const names = [
        ...new Set([
          ...model.wallContacts
            .filter((c) => c.source.key === source.key && c.wallId !== wall.id)
            .map((c) => wallName(ctx, c.wallId)),
          ...model.horizontalContacts
            .filter((c) => c.source.key === source.key)
            .map((c) => (c.surface === 'floor' ? tr('Piso', 'Floor') : tr('Teto', 'Ceiling'))),
        ]),
      ];
      return names.length
        ? '<p><strong>' +
            e(source.label) +
            '</strong>' +
            tr(' · também em ', ' · also on ') +
            e(names.join(', ')) +
            '.</p>'
        : '';
    })
    .join('');
  const rows = incoming
    .map(
      (c) =>
        '<li data-shared-contact="' +
        e(c.source.key) +
        '"><strong>' +
        e(c.source.label) +
        '</strong><p>' +
        (c.projected
          ? tr(
              'Projeção frontal do volume medido. Cadastro na ',
              'Front projection of the measured volume. Recorded on '
            )
          : tr('Mesmo elemento, cadastrado na ', 'Same element, recorded on ')) +
        e(wallName(ctx, c.source.hostWallId)) +
        tr('. Nesta vista: X ', '. In this view: X ') +
        e(ctx.fmt(c.start)) +
        tr(' a ', ' to ') +
        e(ctx.fmt(c.end)) +
        tr(' · piso à base ', ' · floor to base ') +
        e(ctx.fmt(c.bottom)) +
        '.</p>' +
        editButton(ctx, c.source) +
        '</li>'
    )
    .join('');
  const pending = model.pending
    .filter((p) => p.hostWallId === wall.id)
    .map(
      (p) =>
        '<p class="pro-shared-pending">' +
        e(p.label) +
        tr(': falta ', ': missing ') +
        e(p.missing.join(', ')) +
        tr(
          ' para calcular contatos nas outras superfícies.',
          ' needed to calculate contacts on the other surfaces.'
        ) +
        '</p>'
    )
    .join('');
  if (!rows && !outgoing && !pending) return '';
  const wallSharedTip = infoTipPair(
    'info-shared-wall-' + e(wall.id),
    tr('Ajuda: elementos compartilhados', 'Help: Shared elements'),
    tr(
      'Ao editar ou remover o original, todas as vistas acompanham. Uma marca compartilhada não acrescenta outro elemento ao levantamento.',
      'Editing or removing the source updates all views. A shared mark represents the same element.'
    )
  );
  return (
    '<details class="pro-shared-elements context-help" aria-label="' +
    tr('Compartilhamento da ', 'Shared elements on ') +
    e(wallName(ctx, wall.id)) +
    '"><summary>' +
    tr('Um cadastro · várias superfícies', 'One element · several surfaces') +
    '</summary><div class="label-with-info"><span>' +
    tr('Vínculos ativos', 'Active links') +
    '</span>' +
    wallSharedTip.btn +
    '</div>' +
    wallSharedTip.panel +
    outgoing +
    (rows ? '<ul>' + rows + '</ul>' : '') +
    pending +
    '</details>'
  );
}

/** @param {import('./proGuideView.js').ProGuideViewCtx & {spatial:any}} ctx @param {'floor'|'ceiling'} surface */
export function surfaceContactsSvg(ctx, surface) {
  const W = 340,
    H = 280,
    walk = ctx.walk;
  if (!walk.ok) return '';
  const t = fitTransform(walk.boundsMm, W, H - 32, 32),
    shifted = { ...t, padTop: t.padTop + 32 };
  const points = (poly) =>
    poly
      .map((p) => {
        const q = toSvg(p, shifted);
        return q.x.toFixed(1) + ',' + q.y.toFixed(1);
      })
      .join(' ');
  const contacts = ctx.spatial.horizontalContacts.filter((c) => c.surface === surface);
  const tr = (pt, en) => uiText(pt, en, ctx.session.settings?.locale);
  const label =
    surface === 'floor'
      ? tr('Piso · contatos no nível 0', 'Floor · contacts at level 0')
      : tr('Teto alto · contatos', 'Upper ceiling · contacts');
  const theme = isLightThemeActive() ? 'sun' : 'dark';
  const groups = new Map();
  for (const contact of contacts) {
    if (!groups.has(contact.source.key)) groups.set(contact.source.key, []);
    groups.get(contact.source.key).push(contact);
  }
  const marks = [...groups.values()]
    .map((parts) => {
      const c = parts[0];
      const color = drawingColor(c.source.typeId, theme);
      const path = parts
        .map((p) => 'M ' + points(p.footprint).split(' ').join(' L ') + ' Z')
        .join(' ');
      return (
        '<path data-shared-source="' +
        escapeXml(c.source.key) +
        '" data-shared-edit="' +
        escapeXml(c.source.editMeasureId) +
        '" tabindex="0" role="button" aria-label="' +
        tr('Editar ', 'Edit ') +
        escapeXml(c.source.label) +
        ' (' +
        escapeXml(fmtMm(c.height)) +
        ')" d="' +
        path +
        '" fill="' +
        color +
        '" fill-opacity="0.5"></path>'
      );
    })
    .join('');
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    W +
    ' ' +
    H +
    '" role="img" aria-label="' +
    label +
    '"><rect width="100%" height="100%" rx="8" fill="var(--surface, #1a2332)"/><text x="170" y="18" text-anchor="middle" fill="var(--text, #e8eef6)" font-size="12">' +
    label +
    ' · X → / Z ↑</text><' +
    (ctx.spatial.roomKnown ? 'polygon' : 'polyline') +
    ' points="' +
    points(walk.points) +
    '" fill="' +
    drawingColor(surface, theme) +
    '18" stroke="' +
    drawingColor('wall', theme) +
    '" stroke-width="2"/>' +
    marks +
    planOriginSvg(toSvg(planViewOrigin(walk.points), shifted)) +
    '</svg>'
  );
}
/** @param {any} ctx */
export function sharedSurfacesHtml(ctx) {
  if (!ctx.spatial?.volumes.length && !ctx.spatial?.pending.length) return '';
  const e = ctx.escapeHtml;
  const tr = (pt, en) => uiText(pt, en, ctx.session.settings?.locale);
  const surfacesTip = infoTipPair(
    'info-shared-surfaces',
    tr('Ajuda: Piso e teto compartilhados', 'Help: Shared floor and ceiling'),
    tr(
      'Contatos calculados pela posição e pelo volume de cada cadastro. O teto usa a altura medida da parede de origem; diferenças de nível devem ser conferidas por setor.',
      'Contacts follow each element’s position and volume. The ceiling uses the measured height at the host wall. Check level differences by area.'
    )
  );
  const sections = /** @type {('floor'|'ceiling')[]} */ (['floor', 'ceiling'])
    .map((surface) => {
      const contacts = ctx.spatial.horizontalContacts.filter((c) => c.surface === surface);
      const unique = [...new Map(contacts.map((c) => [c.source.key, c])).values()];
      return (
        '<section>' +
        surfaceContactsSvg(ctx, surface) +
        '<ul>' +
        unique
          .map(
            (c) =>
              '<li><strong>' +
              e(c.source.label) +
              '</strong>' +
              tr(' · cota ', ' · elevation ') +
              e(ctx.fmt(c.height)) +
              '<br>' +
              editButton(ctx, c.source) +
              '</li>'
          )
          .join('') +
        '</ul>' +
        (unique.length
          ? ''
          : '<p>' +
            tr('Nenhum contato calculado neste plano.', 'No contacts calculated on this plane.') +
            '</p>') +
        '</section>'
      );
    })
    .join('');
  return (
    '<details class="pro-shared-surfaces"><summary>' +
    tr('Piso e teto · elementos compartilhados', 'Floor and ceiling · shared elements') +
    '</summary><div class="label-with-info" style="margin-top:0.35rem"><span>' +
    tr('Contatos em planta', 'Plan contacts') +
    '</span>' +
    surfacesTip.btn +
    '</div>' +
    surfacesTip.panel +
    ctx.spatial.notices.map((n) => '<p class="alert warn">' + e(n) + '</p>').join('') +
    ctx.spatial.pending
      .filter((p) => !p.hostWallId)
      .map(
        (p) =>
          '<p class="pro-shared-pending">' + e(p.label) + ': ' + e(p.missing.join(', ')) + '</p>'
      )
      .join('') +
    sections +
    '</details>'
  );
}
