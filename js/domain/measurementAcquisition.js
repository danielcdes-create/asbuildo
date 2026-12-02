// @ts-check
/** Persistible evidence allowlist. Runtime reservations and secrets never enter a measure. */
export function normalizeAcquisition(raw, entry) {
  if (raw == null) return undefined;
  const fail = () => {
    throw Object.assign(new Error('Evidência de aquisição inválida.'), {
      code: 'INVALID_ACQUISITION',
    });
  };
  const safe = (v) => typeof v === 'string' && /^[A-Za-z0-9._:-]{1,160}$/.test(v);
  const utc = (v) =>
    typeof v === 'string' &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) &&
    Number.isFinite(Date.parse(v));
  if (
    raw.schemaVersion !== 1 ||
    !safe(raw.collectionRevisionId) ||
    !['repeat', 'spatial'].includes(raw.sampleMode) ||
    !Array.isArray(raw.samples) ||
    raw.samples.length > 3
  )
    fail();
  const seen = new Set();
  const samples = raw.samples.map((s) => {
    if (
      !['reading1', 'reading2', 'reading3'].includes(s.slot) ||
      seen.has(s.slot) ||
      typeof s.mm !== 'number' ||
      !Number.isFinite(s.mm) ||
      s.mm !== entry[s.slot] ||
      !['manual', 'voice', 'tuya-ble', 'legacyUnknown'].includes(s.transport) ||
      !['user', 'app', 'unknown', 'physical'].includes(s.trigger) ||
      !utc(s.appliedAt)
    )
      fail();
    seen.add(s.slot);
    const out = {
      slot: s.slot,
      mm: s.mm,
      transport: s.transport,
      trigger: s.trigger,
      appliedAt: s.appliedAt,
    };
    if (s.transport === 'tuya-ble') {
      if (
        !safe(s.eventId) ||
        !utc(s.receivedAt) ||
        !Number.isInteger(s.mm) ||
        !Number.isSafeInteger(s.frameSeq) ||
        !safe(s.connectionEpoch) ||
        s.unitEvidence?.rawValue !== s.mm ||
        s.unitEvidence?.canonicalUnit !== 'mm'
      )
        fail();
      if (
        s.trigger === 'app' &&
        (!safe(s.operationId) ||
          s.correlation !== 'verified-cycle' ||
          !safe(s.capabilityEvidenceId))
      )
        fail();
      if (
        !['rear', 'front', 'tripod', 'unknown'].includes(s.reference?.mode) ||
        !['device', 'userConfirmed', 'unknown'].includes(s.reference?.source)
      )
        fail();
      Object.assign(out, {
        eventId: s.eventId,
        receivedAt: s.receivedAt,
        frameSeq: s.frameSeq,
        connectionEpoch: s.connectionEpoch,
        correlation: ['verified-cycle', 'ambiguous', 'unknown'].includes(s.correlation)
          ? s.correlation
          : 'unknown',
        unitEvidence: {
          dpId: 9,
          rawValue: s.mm,
          dp8Raw: Number.isInteger(s.unitEvidence.dp8Raw) ? s.unitEvidence.dp8Raw : null,
          canonicalUnit: 'mm',
        },
        reference: {
          mode: s.reference.mode,
          source: s.reference.source,
          confirmedAt: utc(s.reference.confirmedAt) ? s.reference.confirmedAt : null,
        },
        spatialPointKey: s.spatialPointKey == null ? null : String(s.spatialPointKey).slice(0, 100),
      });
      for (const key of [
        'operationId',
        'instrumentModel',
        'protocolProfileId',
        'capabilityEvidenceId',
        'firmware',
        'deviceAlias',
      ])
        if (typeof s[key] === 'string') out[key] = s[key].slice(0, 100);
      if (raw.sampleMode === 'spatial' && !out.spatialPointKey) fail();
    }
    return out;
  });
  return {
    schemaVersion: 1,
    collectionRevisionId: raw.collectionRevisionId,
    sampleMode: raw.sampleMode,
    samples,
  };
}
export function manualAcquisition(entry, sampleMode) {
  return {
    schemaVersion: 1,
    collectionRevisionId: `mrev_${globalThis.crypto.randomUUID()}`,
    sampleMode,
    samples: ['reading1', 'reading2', 'reading3'].map((slot) => ({
      slot,
      mm: entry[slot],
      transport: 'manual',
      trigger: 'user',
      appliedAt: new Date().toISOString(),
    })),
  };
}
