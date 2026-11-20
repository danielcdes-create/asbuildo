/**
 * AC27-08: os SVG enviados da revisão não põem o token auto no atributo height.
 * A planta 3000/2000/2800/2000 continua polilinha aberta, com Piso e fitErrorMm 200.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createSession, recordTripleMeasure } from '../js/domain/session.js';
import { buildFloorPlanLayout } from '../js/domain/floorPlanLayout.js';
import { generateFloorPlanSvg, unavailableSvg } from '../js/domain/floorPlanView.js';
import { addProWall, walkProSequence } from '../js/domain/proSequence.js';
import { generateProFloorPlanSvg, generateProStarterSketchSvg } from '../js/domain/proPlanView.js';
import {
  generateCatalogProfileSvg,
  generateCatalogWallElevationSvg,
  generateProWallElevationSvg,
  generateProWallProfileSvg,
} from '../js/domain/proElevationView.js';

const root = join(import.meta.dirname, '..');

function sessionWithWalls(lengthsMm) {
  let session = createSession({ profileId: 'generic' });
  for (let i = 0; i < lengthsMm.length; i++) {
    const mm = lengthsMm[i];
    session = recordTripleMeasure(session, `wall_${i + 1}_length`, mm, mm, mm).session;
  }
  return session;
}

function assertLengthHeight(svg, label) {
  assert.equal(typeof svg, 'string', label);
  assert.match(svg, /<svg\b/, label);
  assert.doesNotMatch(svg, /height="auto"/, `${label}: atributo height não aceita auto`);
  assert.doesNotMatch(svg, /height='auto'/, `${label}: atributo height não aceita auto`);
}

test('planta 3000/2000/2800/2000 permanece polilinha e o SVG não usa height="auto"', () => {
  const session = sessionWithWalls([3000, 2000, 2800, 2000]);
  const layout = buildFloorPlanLayout(session);
  assert.equal(layout.shape, 'polyline');
  assert.equal(layout.closed, false);
  assert.equal(layout.fitErrorMm, 200);
  assert.equal(layout.nudgePro, true);

  const plan = generateFloorPlanSvg(layout, []);
  assertLengthHeight(plan, 'planta medir');
  assert.match(plan, /Piso/);

  const front = generateCatalogWallElevationSvg({ n: 1, mm: 3000 }, 2400);
  const profile = generateCatalogProfileSvg({
    heightMm: 2400,
    depthMm: 600,
    label: 'Ambiente',
  });
  assertLengthHeight(front, 'frontal catálogo');
  assertLengthHeight(profile, 'perfil catálogo');
  assert.match(front, /data-review-drawing="front"/);
  assert.match(profile, /data-review-drawing="profile"/);
  assert.match(front, />Piso</);
  assert.match(profile, />Piso</);
});

test('planta, frontal e perfil do percurso Pro e o SVG vazio também omitem height="auto"', () => {
  assertLengthHeight(unavailableSvg('Sem planta.'), 'planta indisponível');
  assertLengthHeight(generateProStarterSketchSvg(), 'croqui de partida');

  let session = createSession({ profileId: 'essential' });
  const first = addProWall(session);
  session = recordTripleMeasure(
    first.session,
    first.item.lengthMeasureId,
    3000,
    3000,
    3000
  ).session;
  session = recordTripleMeasure(session, 'pro_ceiling_height_default', 2700, 2700, 2700).session;
  const walk = walkProSequence(session);
  const wall = session.proSequence[0];
  assertLengthHeight(generateProFloorPlanSvg(walk), 'planta pro');
  assertLengthHeight(generateProWallElevationSvg(session, wall, walk), 'frontal pro');
  assertLengthHeight(generateProWallProfileSvg(session, wall, walk), 'perfil pro');
});

test('a folha da revisão conserva height: auto para a proporção do viewBox', () => {
  const css = readFileSync(join(root, 'css/styles.css'), 'utf8');
  const rule = css.slice(css.indexOf('#panel-review [data-review-drawing] svg'));
  assert.match(rule, /#floor-plan-panel svg\s*\{[^}]*height:\s*auto/);
});
