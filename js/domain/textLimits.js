// @ts-check
/** Canonical text caps. HTML maxlength must match; hydrate/import cannot bypass. */
export const ROOM_NAME_MAX = 80;
export const BASIC_DESCRIPTION_MAX = 4000;
export const SURVEYOR_NAME_MAX = 80;
export const MEASURE_NOTES_MAX = 500;
export const CUSTOM_LABEL_MAX = 160;
export const UNMEASURED_REASON_MAX = 1200;
export const EVIDENCE_REF_MAX = 300;
export const ATTACHMENT_FILENAME_MAX = 200;
export const WORK_NAME_MAX = 80;

/**
 * @param {unknown} value
 * @param {number} max
 * @returns {string}
 */
export function clampSurveyText(value, max) {
  if (typeof value !== 'string') return '';
  const cap = Number.isFinite(max) && max > 0 ? max : 0;
  return value.trim().slice(0, cap);
}
