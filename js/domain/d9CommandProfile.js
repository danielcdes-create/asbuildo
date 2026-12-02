// @ts-check
/** Profile backed by ten acquisitions, changed target and reconnection in the field log. */
export const D9_COMMAND_PROFILE = Object.freeze({
  id: 'd9-tuya-4.2-3.3-1.0',
  evidenceId: 'd9-field-2026-09-13-ten-cycles',
  firmware: '4.2',
  protocol: '3.3',
  hardware: '1.0',
  preparationMs: 8000,
  ackTimeoutMs: 12000,
  measurementTimeoutMs: 3000,
});

export function verifiedD9Profile(info) {
  return info?.firmware === D9_COMMAND_PROFILE.firmware &&
    info?.protocol === D9_COMMAND_PROFILE.protocol &&
    info?.hardware === D9_COMMAND_PROFILE.hardware
    ? D9_COMMAND_PROFILE
    : null;
}
