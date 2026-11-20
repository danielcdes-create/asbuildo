import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, emptyMeasureEntry } from '../js/domain/session.js';
import { addProWall } from '../js/domain/proSequence.js';
import { normalizeAcquisition } from '../js/domain/measurementAcquisition.js';
import { createAppStore } from '../js/app/store.js';
import { stepsForSession } from '../js/app/sessionHelpers.js';
import { createGuideHandlers } from '../js/app/shell/guideHandlers.js';
import { acquisitionForReadingInputs } from '../js/app/controllers/readingEvidence.js';

class FakeElement extends globalThis.EventTarget {
  constructor(id) {
    super();
    this.id = id;
    this.value = '';
    this.textContent = '';
    this.disabled = false;
    this.dataset = {};
    this.attributes = new Map();
    const classes = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      contains: (name) => classes.has(name),
      toggle: (name, force = !classes.has(name)) => {
        if (force) classes.add(name);
        else classes.delete(name);
        return force;
      },
    };
  }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }
  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }
  removeAttribute(name) {
    this.attributes.delete(name);
  }
  focus() {}
}

function fixture({ values = ['', '', ''], connected = true, reference = 'rear' } = {}) {
  const nodes = Object.fromEntries(
    [
      'btn-laser-reading',
      'laser-reading-msg',
      'btn-laser-measure',
      'btn-laser-cancel',
      'laser-remote-status',
      'laser-reference',
      'laser-emission-state',
      'r1',
      'r2',
      'r3',
      'measure-form',
      'guide-step-view',
    ].map((id) => [id, new FakeElement(id)])
  );
  const inputs = [nodes.r1, nodes.r2, nodes.r3];
  inputs.forEach((input, index) => (input.value = values[index]));
  nodes['laser-reference'].value = reference;
  let session = {
    ...createSession({ profileId: 'essential' }),
    stage: 'guided_measure',
    guideViewMode: 'pro',
  };
  session = addProWall(addProWall(session).session).session;
  const steps = stepsForSession(session);
  const stepIndex = steps.findIndex((step) => step.kind === 'measure');
  assert.ok(stepIndex >= 0, 'fixture has a collectable measurement');
  const measureId = steps[stepIndex].id;
  const store = createAppStore({ session, stepIndex, guideListSubview: 'form' });
  const calls = [];
  const subscribers = new Set();
  let epoch = 'epoch1';
  let requiresReconnect = false;
  let unitRaw = 118;
  let connectCalls = 0;
  const capabilities = {
    receiveDistance: 'verified',
    setLaserEmission: 'unverified',
    triggerSingleMeasure: 'verified',
    remoteReference: 'unverified',
    evidenceId: 'd9-field-20260913-fw42',
    firmware: '4.2',
    protocolProfileId: 'd9-tuya-v1',
  };
  const laser = {
    isAvailable: () => true,
    isConnected: () => connected,
    getCapabilities: () => capabilities,
    getDeviceState: () => ({
      connectionEpoch: epoch,
      observedLaserState: 'unknown',
      requiresReconnect,
      unitRaw,
    }),
    connect: async () => {
      connectCalls += 1;
    },
    subscribeMeasures: (fn) => {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
    subscribeDeviceState: () => () => {},
    onDisconnected: () => () => {},
    cancelAcquisition: () => ({ physicalStopConfirmed: false }),
    triggerSingleMeasure: (options) =>
      new Promise((resolve, reject) => {
        calls.push({ options, resolve, reject, connectionEpoch: epoch });
      }),
  };
  const handlers = createGuideHandlers({
    $: (id) => nodes[id] ?? null,
    store,
    getSession: () => store.getState().session,
    escapeHtml: (text) => String(text ?? ''),
    fmt: (mm) => `${mm} mm`,
    persist: () => ({ ok: true }),
    guide: {},
    proSequence: {},
    intakeDraft: {},
    laser,
  });
  const readingFor = (call = calls.at(-1), overrides = {}) => ({
    ok: true,
    mm: 2126,
    operationId: call.options.operationId,
    connectionEpoch: call.connectionEpoch,
    eventId: 'd9-event-1',
    frameSeq: 31,
    receivedAt: '2026-09-14T00:10:00.000Z',
    unitEvidence: { dpId: 9, rawValue: 2126, dp8Raw: 118, canonicalUnit: 'mm' },
    classification: 'measurement',
    correlation: 'verified-cycle',
    trigger: 'app',
    capabilityEvidenceId: capabilities.evidenceId,
    firmware: capabilities.firmware,
    protocolProfileId: capabilities.protocolProfileId,
    instrumentModel: 'Mileseey D9 Pro',
    ...overrides,
  });
  handlers.refreshLaserReadingAvailability();
  return {
    nodes,
    inputs,
    store,
    measureId,
    handlers,
    calls,
    capabilities,
    readingFor,
    get connectCalls() {
      return connectCalls;
    },
    setEpoch: (value) => (epoch = value),
    requireReconnect: () => (requiresReconnect = true),
    setUnitRaw: (value) => (unitRaw = value),
    emit: (reading) => subscribers.forEach((fn) => fn(reading)),
    values: () => inputs.map((input) => input.value),
  };
}

async function letTriggerStart() {
  await Promise.resolve();
  await Promise.resolve();
}

describe('guia — aquisição remota D9 com destino reservado', () => {
  it('preenche somente o próximo slot e preserva evidência verificável e referência confirmada', async () => {
    const f = fixture({ values: ['2110', '', '2110'] });
    const pending = f.handlers.onLaserRemoteMeasureDom();
    await letTriggerStart();
    assert.equal(f.calls.length, 1);
    assert.deepEqual(f.values(), ['2110', '', '2110']);
    assert.equal(f.nodes['btn-laser-measure'].disabled, true);
    assert.equal(f.nodes['btn-laser-cancel'].disabled, false);
    assert.ok(f.calls[0].options.operationId);
    f.calls[0].resolve(f.readingFor());
    await pending;
    assert.deepEqual(f.values(), ['2110', '2126', '2110']);
    assert.doesNotMatch(f.nodes['laser-reading-msg'].textContent, /aperte MEASURE/i);
    const session = f.store.getState().session;
    const acquisition = acquisitionForReadingInputs(session, f.measureId, f.inputs);
    const normalized = normalizeAcquisition(acquisition, {
      reading1: 2110,
      reading2: 2126,
      reading3: 2110,
    });
    assert.equal(normalized.samples[0].transport, 'manual');
    assert.equal(normalized.samples[2].transport, 'manual');
    const sample = normalized.samples[1];
    assert.equal(sample.slot, 'reading2');
    assert.equal(sample.transport, 'tuya-ble');
    assert.equal(sample.trigger, 'app');
    assert.equal(sample.operationId, f.calls[0].options.operationId);
    assert.equal(sample.correlation, 'verified-cycle');
    assert.equal(sample.capabilityEvidenceId, f.capabilities.evidenceId);
    assert.equal(sample.firmware, '4.2');
    assert.equal(sample.reference.mode, 'rear');
    assert.equal(sample.reference.source, 'userConfirmed');
    assert.ok(Number.isFinite(Date.parse(sample.reference.confirmedAt)));
  });

  it('recusa referência desconhecida sem disparo ou prompt', async () => {
    const previousWindow = globalThis.window;
    let prompts = 0;
    globalThis.window = {
      isSecureContext: true,
      prompt: () => {
        prompts += 1;
        return 'rear';
      },
    };
    try {
      const f = fixture({ reference: 'unknown' });
      await f.handlers.onLaserRemoteMeasureDom();
      assert.equal(f.calls.length, 0);
      assert.equal(prompts, 0);
      assert.match(f.nodes['laser-remote-status'].textContent, /referência/i);
      assert.deepEqual(f.values(), ['', '', '']);
    } finally {
      if (previousWindow === undefined) delete globalThis.window;
      else globalThis.window = previousWindow;
    }
  });

  it('recusa trena desconectada sem iniciar conexão automaticamente', async () => {
    const f = fixture({ connected: false });
    await f.handlers.onLaserRemoteMeasureDom();
    assert.equal(f.calls.length, 0);
    assert.equal(f.connectCalls, 0);
    assert.equal(f.nodes['btn-laser-measure'].disabled, true);
  });

  it('recusa firmware sem capacidade verificada mesmo se conectado', async () => {
    const f = fixture();
    f.capabilities.triggerSingleMeasure = 'unverified';
    f.capabilities.evidenceId = null;
    f.handlers.refreshLaserReadingAvailability();
    await f.handlers.onLaserRemoteMeasureDom();
    assert.equal(f.calls.length, 0);
    assert.equal(f.nodes['btn-laser-measure'].disabled, true);
  });

  it('recusa novo disparo quando o adapter exige reconexão', async () => {
    const f = fixture();
    f.requireReconnect();
    f.handlers.refreshLaserReadingAvailability();
    await f.handlers.onLaserRemoteMeasureDom();
    assert.equal(f.calls.length, 0);
    assert.equal(f.connectCalls, 0);
    assert.equal(f.nodes['btn-laser-measure'].disabled, true);
  });

  it('recusa disparo sem unidade mm confirmada pela trena', async () => {
    const f = fixture();
    f.setUnitRaw(null);
    f.handlers.refreshLaserReadingAvailability();
    await f.handlers.onLaserRemoteMeasureDom();
    assert.equal(f.calls.length, 0);
    assert.equal(f.nodes['btn-laser-measure'].disabled, true);
    assert.match(f.nodes['laser-remote-status'].textContent, /mm|milímetros|unidade/i);
  });

  it('não dispara com três campos completos ou formulário oculto', async () => {
    const full = fixture({ values: ['2100', '2100', '2100'] });
    await full.handlers.onLaserRemoteMeasureDom();
    assert.equal(full.calls.length, 0);
    assert.deepEqual(full.values(), ['2100', '2100', '2100']);
    const hidden = fixture();
    hidden.nodes['guide-step-view'].classList.add('hidden');
    await hidden.handlers.onLaserRemoteMeasureDom();
    assert.equal(hidden.calls.length, 0);
  });

  it('dois cliques durante a mesma aquisição enviam apenas um disparo', async () => {
    const f = fixture();
    const first = f.handlers.onLaserRemoteMeasureDom();
    const second = f.handlers.onLaserRemoteMeasureDom();
    await letTriggerStart();
    assert.equal(f.calls.length, 1);
    f.calls[0].resolve(f.readingFor());
    await Promise.all([first, second]);
    assert.deepEqual(f.values(), ['2126', '', '']);
  });

  for (const [label, change] of [
    [
      'troca de etapa',
      (f) => {
        const state = f.store.getState();
        const next = stepsForSession(state.session).findIndex(
          (step, index) => index > state.stepIndex && step.kind === 'measure'
        );
        assert.ok(next >= 0);
        f.store.setStepIndex(next);
      },
    ],
    [
      'troca de sessão',
      (f) => f.store.setSession({ ...f.store.getState().session, id: 'session-other' }),
    ],
    [
      'nova revisão da medida',
      (f) => {
        const session = f.store.getState().session;
        f.store.setSession({
          ...session,
          measures: {
            ...session.measures,
            [f.measureId]: {
              ...emptyMeasureEntry(f.measureId),
              acquisition: { collectionRevisionId: 'mrev-other' },
            },
          },
        });
      },
    ],
    ['nova conexão BLE', (f) => f.setEpoch('epoch2')],
    [
      'mudança da referência física',
      (f) => {
        f.nodes['laser-reference'].value = 'front';
        f.nodes['laser-reference'].dispatchEvent(new Event('change'));
      },
    ],
  ]) {
    it(`descarta retorno tardio após ${label}`, async () => {
      const f = fixture();
      const pending = f.handlers.onLaserRemoteMeasureDom();
      await letTriggerStart();
      assert.equal(f.calls.length, 1);
      change(f);
      f.handlers.refreshLaserReadingAvailability();
      f.calls[0].resolve(f.readingFor());
      await pending;
      assert.deepEqual(f.values(), ['', '', '']);
    });
  }

  it('editar e limpar o campo durante o disparo invalida a reserva original', async () => {
    const f = fixture();
    const pending = f.handlers.onLaserRemoteMeasureDom();
    await letTriggerStart();
    f.nodes.r1.value = '99';
    f.nodes.r1.dispatchEvent(new Event('input'));
    f.nodes.r1.value = '';
    f.nodes.r1.dispatchEvent(new Event('input'));
    f.calls[0].resolve(f.readingFor());
    await pending;
    assert.deepEqual(f.values(), ['', '', '']);
  });

  it('cancelar aborta a espera e impede que o resultado tardio preencha a coleta', async () => {
    const f = fixture();
    const pending = f.handlers.onLaserRemoteMeasureDom();
    await letTriggerStart();
    f.handlers.onLaserRemoteCancelDom();
    assert.equal(f.calls[0].options.signal.aborted, true);
    f.calls[0].resolve(f.readingFor());
    await pending;
    assert.deepEqual(f.values(), ['', '', '']);
  });

  it('recepção contínua não aplica o mesmo evento remoto pela subscrição e pela Promise', async () => {
    const f = fixture();
    await f.handlers.onLaserReadingDom();
    const pending = f.handlers.onLaserRemoteMeasureDom();
    await letTriggerStart();
    const reading = f.readingFor();
    f.emit(reading);
    assert.deepEqual(f.values(), ['', '', '']);
    f.calls[0].resolve(reading);
    await pending;
    f.emit(reading);
    assert.deepEqual(f.values(), ['2126', '', '']);
  });

  it('erro do adapter libera a reserva sem gravar distância', async () => {
    const f = fixture();
    const pending = f.handlers.onLaserRemoteMeasureDom();
    await letTriggerStart();
    f.calls[0].reject(new Error('A trena não entregou uma nova medição.'));
    await pending;
    assert.deepEqual(f.values(), ['', '', '']);
    assert.equal(f.nodes['btn-laser-cancel'].disabled, true);
    assert.match(f.nodes['laser-remote-status'].textContent, /nova medição/i);
  });
});
