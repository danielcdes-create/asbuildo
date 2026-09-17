/** Compatibility geometry export. Raster annotation was retired in schema 8.
 * Live galleries use photoOverlayEditor and persist vectors separately. */
export function computeArrowHeadPoints(
  fromX,
  fromY,
  toX,
  toY,
  headLength = 14,
  headAngleRad = Math.PI / 7
) {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  return {
    wing1: {
      x: toX - headLength * Math.cos(angle - headAngleRad),
      y: toY - headLength * Math.sin(angle - headAngleRad),
    },
    wing2: {
      x: toX - headLength * Math.cos(angle + headAngleRad),
      y: toY - headLength * Math.sin(angle + headAngleRad),
    },
  };
}
// Kept for older shell compositions. The editor now builds its accessible dialog on demand.
export function wirePhotoAnnotator(_root) {}
export { closePhotoOverlayEditors as closePhotoAnnotator } from './photoOverlayEditor.js';
