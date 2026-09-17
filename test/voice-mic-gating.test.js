/**
 * Leitura por voz: a mensagem de erro tem que dizer QUAL portão fechou.
 *
 * Achado de campo 2026-08-10: a voz falhou duas vezes seguidas com a mesma
 * frase ("permita o acesso nas configurações do site") por causas
 * completamente diferentes — primeiro a Permissions-Policy do dev-server
 * (`microphone=()`), depois a origem insegura no celular (IP da LAN, onde o
 * Chrome recusa a Web Speech API mesmo com permissão dada). Nos dois casos
 * não havia nada a permitir nas configurações do site, e a mensagem mandava
 * o usuário para o lugar errado.
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../js/domain/session.js';
import { createAppStore } from '../js/app/store.js';
import { createGuideHandlers } from '../js/app/shell/guideHandlers.js';

/** @param {string} id */
function el(id) {
  const classes = new Set(['hidden']);
  const attrs = /** @type {Record<string, string>} */ ({});
  return {
    id,
    textContent: '',
    value: '',
    classList: {
      add: (/** @type {string[]} */ ...c) => c.forEach((x) => classes.add(x)),
      remove: (/** @type {string[]} */ ...c) => c.forEach((x) => classes.delete(x)),
      toggle: (/** @type {string} */ c, /** @type {boolean} */ force) => {
        if (force) classes.add(c);
        else classes.delete(c);
      },
      contains: (/** @type {string} */ c) => classes.has(c),
    },
    setAttribute(/** @type {string} */ k, /** @type {unknown} */ v) {
      attrs[k] = String(v);
    },
    getAttribute(/** @type {string} */ k) {
      return attrs[k] ?? null;
    },
    _classes: classes,
    _attrs: attrs,
    dispatchEvent() {},
  };
}

describe('voz: motivo do bloqueio do microfone', () => {
  /** @type {any} */
  let prevWindow;
  /** @type {any} */
  let prevDocument;
  /** @type {any} */
  let nodes;
  /** @type {any} */
  let handlers;
  /** @type {any[]} */
  let started;

  /**
   * SpeechRecognition falso: registra que .start() foi chamado, para provar
   * que o portão barra ANTES de tocar no microfone (senão o Chrome mostraria
   * o prompt/erro dele por cima da nossa mensagem).
   */
  function FakeRecognition() {
    started.push(this);
    this.start = () => {
      this.startedFor = true;
    };
    this.stop = () => {};
  }

  beforeEach(() => {
    prevWindow = globalThis.window;
    prevDocument = globalThis.document;
    started = [];
    nodes = {
      'voice-reading-msg': el('voice-reading-msg'),
      'btn-voice-reading': el('btn-voice-reading'),
      'btn-voice-confirm': el('btn-voice-confirm'),
      'btn-voice-cancel': el('btn-voice-cancel'),
      r1: el('r1'),
      r2: el('r2'),
      r3: el('r3'),
    };
    globalThis.window = /** @type {any} */ ({
      isSecureContext: true,
      SpeechRecognition: FakeRecognition,
      confirm: () => true,
    });
    globalThis.document = /** @type {any} */ ({ addEventListener() {}, removeEventListener() {} });
    const store = createAppStore({ session: createSession({ profileId: 'essential' }) });
    /** @type {any} */
    const api = {
      $: (/** @type {string} */ id) => nodes[id] || null,
      store,
      getSession: () => store.getState().session,
      escapeHtml: (/** @type {string} */ s) => String(s ?? ''),
      fmt: (/** @type {number|null} */ mm) => (mm == null ? '—' : `${mm} mm`),
      persist: () => ({ ok: true }),
      guide: {},
      intakeDraft: {},
    };
    handlers = createGuideHandlers(api);
  });

  afterEach(() => {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
  });

  const msg = () => nodes['voice-reading-msg'].textContent;

  it('origem insegura (IP da LAN): nomeia o contexto seguro e não abre o microfone', () => {
    globalThis.window.isSecureContext = false;
    handlers.onVoiceReadingDom();
    assert.match(msg(), /origem segura/i);
    assert.match(msg(), /localhost/);
    assert.equal(started.length, 0, 'não pode instanciar/iniciar o reconhecimento');
  });

  it('Permissions-Policy nega microfone: aponta o header, não as configurações do site', () => {
    globalThis.document.featurePolicy = {
      allowsFeature: (/** @type {string} */ f) => f !== 'microphone',
    };
    handlers.onVoiceReadingDom();
    assert.match(msg(), /Permissions-Policy/);
    assert.match(msg(), /reinicie/i);
    assert.equal(started.length, 0);
  });

  it('página liberada: chega a iniciar o reconhecimento', () => {
    globalThis.document.featurePolicy = { allowsFeature: () => true };
    handlers.onVoiceReadingDom();
    assert.equal(started.length, 1);
    assert.match(msg(), /Ouvindo/);
  });

  it('not-allowed sem portão de página: manda checar o site E o Chrome no Android', () => {
    globalThis.document.featurePolicy = { allowsFeature: () => true };
    handlers.onVoiceReadingDom();
    started[0].onerror({ error: 'not-allowed' });
    assert.match(msg(), /Android/);
    assert.doesNotMatch(msg(), /Permissions-Policy/);
  });

  it('not-allowed com origem insegura: prefere o motivo real ao palpite de permissão', () => {
    globalThis.document.featurePolicy = { allowsFeature: () => true };
    handlers.onVoiceReadingDom();
    globalThis.window.isSecureContext = false;
    started[0].onerror({ error: 'not-allowed' });
    assert.match(msg(), /origem segura/i);
  });

  it('erro comum de captação continua com a mensagem curta de sempre', () => {
    globalThis.document.featurePolicy = { allowsFeature: () => true };
    handlers.onVoiceReadingDom();
    started[0].onerror({ error: 'no-speech' });
    assert.match(msg(), /tente de novo/i);
  });

  it('U3: recusar o opt-in de nuvem não abre o microfone', () => {
    globalThis.window.confirm = () => false;
    globalThis.document.featurePolicy = { allowsFeature: () => true };
    handlers.onVoiceReadingDom();
    assert.equal(started.length, 0);
    assert.match(msg(), /não sai do aparelho/i);
  });

  it('C1: onresult mostra o mm e só Confirmar preenche r1', () => {
    globalThis.document.featurePolicy = { allowsFeature: () => true };
    handlers.onVoiceReadingDom();
    started[0].onresult({ results: [[{ transcript: '2650' }]] });
    assert.equal(nodes.r1.value, '');
    assert.equal(nodes.r2.value, '');
    assert.match(msg(), /Confirme/i);
    handlers.onVoiceConfirmDom();
    assert.equal(nodes.r1.value, '2650');
    assert.equal(nodes.r2.value, '');
  });

  it('C1: Cancelar descarta o pending e não grava', () => {
    globalThis.document.featurePolicy = { allowsFeature: () => true };
    handlers.onVoiceReadingDom();
    started[0].onresult({ results: [[{ transcript: '2650' }]] });
    handlers.onVoiceCancelDom();
    assert.equal(nodes.r1.value, '');
    assert.match(msg(), /nada foi gravado/i);
    handlers.onVoiceConfirmDom();
    assert.equal(nodes.r1.value, '');
  });

  it('C4: Limpar última apaga só r3 do formulário', () => {
    nodes.r1.value = '1000';
    nodes.r2.value = '1001';
    nodes.r3.value = '1002';
    handlers.onClearLastReadingDom();
    assert.equal(nodes.r1.value, '1000');
    assert.equal(nodes.r2.value, '1001');
    assert.equal(nodes.r3.value, '');
  });
});
