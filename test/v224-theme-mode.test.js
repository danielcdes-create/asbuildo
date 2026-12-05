// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  THEME_MODE_KEY,
  getThemeMode,
  setThemeMode,
  nextThemeMode,
  isSunModeEnabled,
  setSunModeEnabled,
  resolveEffectiveTheme,
} from '../js/domain/fieldPrefs.js';

function createMemoryStorage() {
  /** @type {Map<string, string>} */
  const map = new Map();
  return /** @type {Storage} */ ({
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k) {
      return map.has(k) ? (map.get(k) ?? null) : null;
    },
    key(i) {
      return Array.from(map.keys())[i] ?? null;
    },
    removeItem(k) {
      map.delete(k);
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
  });
}

describe('v2.2.4 — Tema Escuro / Claro / Sistema em fieldPrefs', () => {
  it('padrão sem preferência é dark; preferência legada de Modo sol migra para light', () => {
    const store = createMemoryStorage();
    assert.equal(getThemeMode(store), 'dark');

    setSunModeEnabled(true, store);
    assert.equal(getThemeMode(store), 'light');
    assert.equal(isSunModeEnabled(store), true);
  });

  it('setThemeMode alterna entre system, light e dark e desativa Modo sol ao escolher dark ou system', () => {
    const store = createMemoryStorage();
    setSunModeEnabled(true, store);
    assert.equal(isSunModeEnabled(store), true);

    assert.equal(setThemeMode('dark', store), true);
    assert.equal(store.getItem(THEME_MODE_KEY), 'dark');
    assert.equal(getThemeMode(store), 'dark');
    assert.equal(isSunModeEnabled(store), false);

    setSunModeEnabled(true, store);
    assert.equal(setThemeMode('system', store), true);
    assert.equal(getThemeMode(store), 'system');
    assert.equal(isSunModeEnabled(store), false);

    assert.equal(setThemeMode('light', store), true);
    assert.equal(getThemeMode(store), 'light');
  });

  it('resolveEffectiveTheme resolve system conforme prefersDark e aplica metaThemeColor e drawingTheme corretos', () => {
    const sysDark = resolveEffectiveTheme({
      themeMode: 'system',
      sunMode: false,
      prefersDark: true,
    });
    assert.equal(sysDark.effectiveTheme, 'dark');
    assert.equal(sysDark.drawingTheme, 'dark');
    assert.equal(sysDark.metaThemeColor, '#0f1419');

    const sysLight = resolveEffectiveTheme({
      themeMode: 'system',
      sunMode: false,
      prefersDark: false,
    });
    assert.equal(sysLight.effectiveTheme, 'light');
    assert.equal(sysLight.drawingTheme, 'sun');
    assert.equal(sysLight.metaThemeColor, '#f8fafc');

    const light = resolveEffectiveTheme({
      themeMode: 'light',
      sunMode: false,
      prefersDark: true,
    });
    assert.equal(light.effectiveTheme, 'light');
    assert.equal(light.drawingTheme, 'sun');
    assert.equal(light.metaThemeColor, '#f8fafc');

    const sun = resolveEffectiveTheme({
      themeMode: 'dark',
      sunMode: true,
      prefersDark: true,
    });
    assert.equal(sun.effectiveTheme, 'light');
    assert.equal(sun.drawingTheme, 'sun');
    assert.equal(sun.metaThemeColor, '#ffffff');
  });

  it('nextThemeMode cicla system -> light -> dark -> system', () => {
    assert.equal(nextThemeMode('dark'), 'system');
    assert.equal(nextThemeMode('system'), 'light');
    assert.equal(nextThemeMode('light'), 'dark');
  });
});
