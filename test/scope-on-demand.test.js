import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSurveyScope,
  listAddableElements,
  addScopeElement,
  moduleIdForCountKey,
  COUNTABLE_KINDS,
} from '../js/domain/profiles.js';
import { getAllSteps } from '../js/domain/guide.js';
import { createSession, addElementInstance } from '../js/domain/session.js';

describe('F1.b — "+ Adicionar elemento" (Modo Livre): addScopeElement / listAddableElements', () => {
  it('lista tudo em COUNTABLE_KINDS exceto os estruturais (wall/width)', () => {
    const scope = createSurveyScope('essential');
    const addable = listAddableElements(scope);
    const keys = addable.map((a) => a.countKey);
    assert.ok(!keys.includes('wall'));
    assert.ok(!keys.includes('width'));
    assert.equal(keys.length, Object.keys(COUNTABLE_KINDS).length - 2);
  });

  it('moduleIdForCountKey acha o módulo dono de cada countKey (ou null p/ núcleo)', () => {
    assert.equal(moduleIdForCountKey('door'), 'door');
    assert.equal(moduleIdForCountKey('outlet'), 'mep');
    assert.equal(moduleIdForCountKey('switch'), 'mep');
    assert.equal(moduleIdForCountKey('wall'), 'core');
    assert.equal(moduleIdForCountKey('not_a_real_key'), null);
  });

  it('essential: porta já ativa (module on, qty 1); pilar inativo (module off, current 0)', () => {
    const scope = createSurveyScope('essential');
    const addable = listAddableElements(scope);
    const door = addable.find((a) => a.countKey === 'door');
    const pillar = addable.find((a) => a.countKey === 'pillar');
    assert.equal(door.current, 1);
    assert.equal(door.atMax, false);
    assert.equal(pillar.current, 0);
    assert.equal(pillar.atMax, false);
  });

  it('adicionar com módulo desligado liga o módulo e vai para a instância 1', () => {
    const scope = createSurveyScope('essential');
    assert.equal(scope.modules.pillar, false);
    const r = addScopeElement(scope, 'pillar');
    assert.equal(r.addedInstance, 1);
    assert.equal(r.atMax, false);
    assert.equal(r.scope.modules.pillar, true);
    assert.equal(r.scope.quantities.pillar, 1);
  });

  it('adicionar com módulo já ligado soma 1 à quantidade ativa', () => {
    const scope = createSurveyScope('essential'); // door já ligado, qty 1
    const r = addScopeElement(scope, 'door');
    assert.equal(r.addedInstance, 2);
    assert.equal(r.scope.quantities.door, 2);
    assert.equal(r.scope.modules.door, true);
  });

  it('respeita o teto por tipo (fridge max=2) sem mutar o escopo ao estourar', () => {
    let scope = createSurveyScope('kitchen_service'); // fridge já ligado, qty 1
    const first = addScopeElement(scope, 'fridge');
    assert.equal(first.addedInstance, 2);
    scope = first.scope;
    const overflow = addScopeElement(scope, 'fridge');
    assert.equal(overflow.addedInstance, null);
    assert.equal(overflow.atMax, true);
    assert.equal(overflow.scope.quantities.fridge, 2); // inalterado
    assert.deepEqual(overflow.scope, scope);
  });

  it('paredes e larguras são estruturais: adicionar é no-op (não é oferecido, e a função protege mesmo assim)', () => {
    const scope = createSurveyScope('generic');
    const r = addScopeElement(scope, 'wall');
    assert.equal(r.addedInstance, null);
    assert.equal(r.atMax, false);
    assert.deepEqual(r.scope, scope);
  });

  it('countKey desconhecido não lança e não muta o escopo', () => {
    const scope = createSurveyScope('generic');
    const r = addScopeElement(scope, 'not_a_real_key');
    assert.equal(r.addedInstance, null);
    assert.equal(r.atMax, false);
    assert.deepEqual(r.scope, scope);
  });

  it('a nova instância aparece no catálogo real (getAllSteps) e a próxima ainda não', () => {
    const scope = createSurveyScope('essential');
    const r = addScopeElement(scope, 'window'); // window já ligado (essential), 1 -> 2
    const steps = getAllSteps(r.scope);
    assert.ok(steps.some((s) => s.id === 'window_2_width'));
    assert.ok(!steps.some((s) => s.id === 'window_3_width'));
  });
});

describe('F1.b — addElementInstance (fachada de sessão, session.js)', () => {
  it('atualiza surveyScope preservando o resto da sessão intacto', () => {
    const session = createSession({ profileId: 'essential' });
    const out = addElementInstance(session, 'pillar');
    assert.equal(out.addedInstance, 1);
    assert.equal(out.atMax, false);
    assert.equal(out.session.surveyScope.modules.pillar, true);
    assert.equal(out.session.id, session.id);
    assert.equal(out.session.stage, session.stage);
  });

  it('atMax=true não altera a sessão de forma observável (mesmas quantities)', () => {
    let session = createSession({ profileId: 'kitchen_service' });
    session = addElementInstance(session, 'fridge').session; // 1 -> 2
    const overflow = addElementInstance(session, 'fridge'); // 2 -> teto
    assert.equal(overflow.atMax, true);
    assert.equal(overflow.addedInstance, null);
    assert.equal(overflow.session.surveyScope.quantities.fridge, 2);
  });
});
