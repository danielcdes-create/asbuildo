/**
 * F3.c — perfis personalizados: domain + adapter + fallback.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROFILES,
  createSurveyScope,
  normalizeSurveyScope,
  mergeCustomProfile,
  normalizeCustomProfile,
  unionCustomProfiles,
  isBuiltinProfileId,
  isCustomProfileId,
  resolveProfileDef,
  ensureCustomProfileId,
  createSurveyScopeFromDefinition,
  MODULE_IDS,
} from '../js/domain/profiles.js';
import {
  createCustomProfilesAdapter,
  CUSTOM_PROFILES_KEY,
} from '../js/app/adapters/customProfilesAdapter.js';
import { createSession, hydrateSession, setSurveyProfile } from '../js/domain/session.js';

function mockStorage() {
  /** @type {Record<string, string>} */
  const map = {};
  return {
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => {
      map[k] = String(v);
    },
    removeItem: (k) => {
      delete map[k];
    },
    clear: () => {
      for (const k of Object.keys(map)) delete map[k];
    },
    key: (i) => Object.keys(map)[i] ?? null,
    get length() {
      return Object.keys(map).length;
    },
  };
}

describe('custom profiles — domain', () => {
  it('isBuiltinProfileId / isCustomProfileId', () => {
    assert.equal(isBuiltinProfileId('essential'), true);
    assert.equal(isBuiltinProfileId('generic'), true);
    assert.equal(isBuiltinProfileId('custom:foo'), false);
    assert.equal(isCustomProfileId('custom:foo'), true);
    assert.equal(isCustomProfileId('custom:'), false);
    assert.equal(isCustomProfileId('essential'), false);
  });

  it('ensureCustomProfileId nunca colide com builtin', () => {
    assert.equal(ensureCustomProfileId('essential'), 'custom:essential');
    assert.ok(ensureCustomProfileId('meu-perfil').startsWith('custom:'));
    assert.equal(ensureCustomProfileId('custom:abc'), 'custom:abc');
  });

  it('unionCustomProfiles une ids distintos e vence o updatedAt mais recente', () => {
    const a = normalizeCustomProfile({
      id: 'escritorio',
      label: 'Escritório A',
      modules: ['core'],
      updatedAt: '2026-09-01T00:00:00.000Z',
    });
    const b = normalizeCustomProfile({
      id: 'escritorio',
      label: 'Escritório B',
      modules: ['core', 'door'],
      updatedAt: '2026-09-05T00:00:00.000Z',
    });
    const c = normalizeCustomProfile({
      id: 'atelier',
      label: 'Ateliê',
      modules: ['core'],
      updatedAt: '2026-09-03T00:00:00.000Z',
    });
    const u = unionCustomProfiles([a], [b, c]);
    assert.equal(u.length, 2);
    const office = u.find((p) => p.id === 'custom:escritorio');
    assert.equal(office.label, 'Escritório B');
    assert.ok(u.some((p) => p.id === 'custom:atelier'));
  });

  it('normalizeCustomProfile filtra módulos e força core', () => {
    const n = normalizeCustomProfile({
      id: 'escritorio',
      label: '  Meu escritório  ',
      modules: ['door', 'window', 'nope', 'mep'],
      quantities: { door: 2, wall: 4 },
    });
    assert.ok(n);
    assert.equal(n.id, 'custom:escritorio');
    assert.equal(n.label, 'Meu escritório');
    assert.ok(n.modules.includes('core'));
    assert.ok(n.modules.includes('door'));
    assert.ok(!n.modules.includes('nope'));
    assert.equal(n.quantities?.door, 2);
  });

  it('normalizeCustomProfile com id builtin vira custom:… (não sobrescreve)', () => {
    const n = normalizeCustomProfile({
      id: 'kitchen_service',
      label: 'Minha cozinha',
      modules: ['core', 'fridge'],
    });
    assert.ok(n);
    assert.equal(n.id, 'custom:kitchen_service');
    assert.ok(isBuiltinProfileId('kitchen_service'));
    assert.equal(PROFILES.kitchen_service.label.includes('Cozinha'), true);
  });

  it('mergeCustomProfile sobrescreve label/modules sem mutar base', () => {
    const base = { ...PROFILES.generic };
    const baseModules = [...base.modules];
    const merged = mergeCustomProfile(base, {
      id: 'custom:x',
      label: 'Closet',
      modules: ['core', 'door', 'niche'],
      quantities: { door: 2 },
    });
    assert.equal(merged.label, 'Closet');
    assert.deepEqual(merged.modules.filter((m) => m !== 'core').sort(), ['door', 'niche'].sort());
    assert.equal(merged.quantities?.door, 2);
    assert.deepEqual(base.modules, baseModules);
  });

  it('resolveProfileDef encontra builtin e custom', () => {
    const list = [
      normalizeCustomProfile({
        id: 'custom:closet',
        label: 'Closet',
        modules: ['core', 'door'],
      }),
    ];
    assert.equal(resolveProfileDef('living', list)?.label, PROFILES.living.label);
    assert.equal(resolveProfileDef('custom:closet', list)?.label, 'Closet');
    assert.equal(resolveProfileDef('custom:gone', list), null);
  });

  it('createSurveyScope continua backward-compatible sem opts', () => {
    const s = createSurveyScope('essential');
    assert.equal(s.profileId, 'essential');
    assert.equal(s.modules.core, true);
    assert.equal(s.modules.door, true);
    assert.equal(s.modules.fridge, false);
  });

  it('createSurveyScope aplica custom com quantidades', () => {
    const custom = normalizeCustomProfile({
      id: 'custom:cozinha-rapida',
      label: 'Cozinha rápida',
      modules: ['core', 'door', 'fridge', 'counter'],
      quantities: { door: 2, fridge: 1, wall: 4 },
    });
    const s = createSurveyScope('custom:cozinha-rapida', { customProfiles: [custom] });
    assert.equal(s.profileId, 'custom:cozinha-rapida');
    assert.equal(s.modules.fridge, true);
    assert.equal(s.modules.counter, true);
    assert.equal(s.modules.stove, false);
    assert.equal(s.quantities.door, 2);
  });

  it('createSurveyScope com custom apagado cai para generic', () => {
    const s = createSurveyScope('custom:apagado', { customProfiles: [] });
    assert.equal(s.profileId, 'generic');
    assert.equal(s.modules.door, true);
  });

  it('createSurveyScopeFromDefinition', () => {
    const s = createSurveyScopeFromDefinition({
      id: 'custom:x',
      modules: ['core', 'window'],
      quantities: { window: 3 },
    });
    assert.equal(s.profileId, 'custom:x');
    assert.equal(s.modules.window, true);
    assert.equal(s.modules.door, false);
    assert.equal(s.quantities.window, 3);
  });

  it('normalizeSurveyScope com lista: custom apagado → generic', () => {
    const n = normalizeSurveyScope(
      {
        profileId: 'custom:sumiu',
        modules: { core: true, door: true, fridge: true },
        quantities: { door: 2 },
      },
      { customProfiles: [] }
    );
    assert.equal(n.profileId, 'generic');
    // Módulos do raw são preservados (overlay)
    assert.equal(n.modules.fridge, true);
    assert.equal(n.quantities.door, 2);
  });

  it('normalizeSurveyScope com lista: custom existente mantém id', () => {
    const custom = normalizeCustomProfile({
      id: 'custom:ok',
      label: 'OK',
      modules: ['core', 'door'],
    });
    const n = normalizeSurveyScope(
      {
        profileId: 'custom:ok',
        modules: { core: true, door: true },
      },
      { customProfiles: [custom] }
    );
    assert.equal(n.profileId, 'custom:ok');
  });
});

describe('custom profiles — adapter CRUD', () => {
  it('save / list / get / remove com store injetado', () => {
    const store = mockStorage();
    const adapter = createCustomProfilesAdapter({ local: store });

    assert.deepEqual(adapter.list(), []);

    const saved = adapter.save({
      label: 'Escritório',
      modules: ['core', 'door', 'window', 'mep'],
      quantities: { door: 1, window: 2 },
    });
    assert.ok(saved);
    assert.ok(saved.id.startsWith('custom:'));
    assert.equal(saved.label, 'Escritório');
    assert.ok(store.getItem(CUSTOM_PROFILES_KEY));

    const listed = adapter.list();
    assert.equal(listed.length, 1);
    assert.equal(adapter.get(saved.id)?.label, 'Escritório');

    const updated = adapter.save({
      id: saved.id,
      label: 'Escritório 2',
      modules: ['core', 'door'],
    });
    assert.equal(updated?.label, 'Escritório 2');
    assert.equal(adapter.list().length, 1);

    assert.equal(adapter.remove(saved.id), true);
    assert.equal(adapter.list().length, 0);
    assert.equal(adapter.remove(saved.id), false);
  });

  it('save com id igual a builtin não sobrescreve catálogo fixo', () => {
    const store = mockStorage();
    const adapter = createCustomProfilesAdapter({ local: store });
    const saved = adapter.save({
      id: 'generic',
      label: 'Meu genérico',
      modules: ['core', 'door'],
    });
    assert.ok(saved);
    assert.equal(saved.id, 'custom:generic');
    assert.ok(
      PROFILES.generic.label.includes('genérico') || PROFILES.generic.label.includes('Ambiente')
    );
    assert.notEqual(PROFILES.generic.label, 'Meu genérico');
    assert.equal(adapter.get('generic'), null);
    assert.ok(adapter.get('custom:generic'));
  });

  it('remove não apaga builtin', () => {
    const store = mockStorage();
    const adapter = createCustomProfilesAdapter({ local: store });
    assert.equal(adapter.remove('essential'), false);
  });
});

describe('custom profiles — session hydrate / setSurveyProfile', () => {
  it('setSurveyProfile com custom aplica módulos', () => {
    const custom = normalizeCustomProfile({
      id: 'custom:banheiro-plus',
      label: 'Banheiro+',
      modules: ['core', 'door', 'window', 'counter', 'niche'],
      quantities: { niche: 2 },
    });
    let s = createSession({ profileId: 'essential' });
    s = setSurveyProfile(s, 'custom:banheiro-plus', { customProfiles: [custom] });
    assert.equal(s.surveyScope.profileId, 'custom:banheiro-plus');
    assert.equal(s.surveyScope.modules.niche, true);
    assert.equal(s.surveyScope.modules.fridge, false);
    assert.equal(s.surveyScope.quantities.niche, 2);
    assert.equal(s.roomType, 'custom:banheiro-plus');
  });

  it('setSurveyProfile com custom apagado cai para generic', () => {
    let s = createSession({ profileId: 'essential' });
    s = setSurveyProfile(s, 'custom:nao-existe', { customProfiles: [] });
    assert.equal(s.surveyScope.profileId, 'generic');
  });

  it('hydrateSession com customProfiles: perfil apagado → generic', () => {
    const raw = {
      ...createSession({ profileId: 'essential' }),
      surveyScope: {
        profileId: 'custom:fantasma',
        modules: Object.fromEntries(MODULE_IDS.map((id) => [id, id === 'core' || id === 'door'])),
        quantities: createSurveyScope('generic').quantities,
      },
    };
    const h = hydrateSession(raw, { customProfiles: [] });
    assert.equal(h.surveyScope.profileId, 'generic');
    assert.equal(h.roomType, 'generic');
  });

  it('hydrateSession sem opts preserva id custom (módulos do raw)', () => {
    const raw = {
      ...createSession({ profileId: 'essential' }),
      surveyScope: {
        profileId: 'custom:ainda-la',
        modules: Object.fromEntries(MODULE_IDS.map((id) => [id, id === 'core' || id === 'window'])),
        quantities: createSurveyScope('generic').quantities,
      },
    };
    const h = hydrateSession(raw);
    assert.equal(h.surveyScope.profileId, 'custom:ainda-la');
    assert.equal(h.surveyScope.modules.window, true);
  });

  it('round-trip adapter → createSurveyScope → hydrate', () => {
    const store = mockStorage();
    const adapter = createCustomProfilesAdapter({ local: store });
    const saved = adapter.save({
      label: 'Varanda',
      modules: ['core', 'door', 'window', 'curtains'],
      quantities: { curtain: 2, door: 1 },
    });
    assert.ok(saved);
    let s = createSession();
    s = setSurveyProfile(s, saved.id, { customProfiles: adapter.list() });
    assert.equal(s.surveyScope.modules.curtains, true);

    const h = hydrateSession(s, { customProfiles: adapter.list() });
    assert.equal(h.surveyScope.profileId, saved.id);

    adapter.remove(saved.id);
    const h2 = hydrateSession(s, { customProfiles: adapter.list() });
    assert.equal(h2.surveyScope.profileId, 'generic');
  });
});
