// @ts-check
/** Ephemeral input evidence; never serialized or replayed. */
import { parseUserLinear } from '../../domain/units.js';
import { sampleModeForMeasureId } from '../../domain/sampleStrategy.js';
import { manualAcquisition } from '../../domain/measurementAcquisition.js';
const evidence = new WeakMap();
export function bindReadingEvidence(input, context) {
  evidence.set(input, context);
  input.addEventListener?.('input', () => evidence.delete(input), { once: true });
}
export function acquisitionForReadingInputs(session, measureId, inputs) {
  const readings = {};
  for (let i = 0; i < 3; i++) {
    const parsed = parseUserLinear(inputs[i]?.value || '', {
      ...session.settings,
      defaultUnit: session.settings.unit,
    });
    if (!parsed.ok) return undefined;
    readings['reading' + (i + 1)] = parsed.mm;
  }
  const result = manualAcquisition(readings, sampleModeForMeasureId(measureId));
  for (let i = 0; i < 3; i++) {
    const saved = evidence.get(inputs[i]);
    if (
      saved?.sessionId === session.id &&
      saved.measureId === measureId &&
      saved.text === inputs[i].value &&
      saved.sample.mm === readings['reading' + (i + 1)]
    )
      result.samples[i] = {
        ...saved.sample,
        slot: 'reading' + (i + 1),
        appliedAt: new Date().toISOString(),
      };
  }
  return result;
}
