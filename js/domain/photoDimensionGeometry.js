// @ts-check
/** One intrinsic-pixel geometry shared by SVG and Canvas. */
export function linearDimensionGeometry(placement, width, height) {
  if (!placement || ![width, height].every((n) => Number.isFinite(n) && n > 0)) return null;
  const a = { x: placement.a.u * width, y: placement.a.v * height };
  const b = { x: placement.b.u * width, y: placement.b.v * height };
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < 4) return null;
  const normal = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
  const offset = placement.offsetN * Math.max(width, height);
  const start = { x: a.x + offset * normal.x, y: a.y + offset * normal.y };
  const end = { x: b.x + offset * normal.x, y: b.y + offset * normal.y };
  const label = placement.labelPosition
    ? { x: placement.labelPosition.u * width, y: placement.labelPosition.v * height }
    : { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  if ([a, b, start, end, label].some((p) => p.x < 0 || p.x > width || p.y < 0 || p.y > height))
    return null;
  const arrowSize = Math.max(width, height) * 0.012;
  const arrow = (tip, direction) => [
    tip,
    {
      x: tip.x + direction * normal.y * arrowSize + (normal.x * arrowSize) / 3,
      y: tip.y - direction * normal.x * arrowSize + (normal.y * arrowSize) / 3,
    },
    {
      x: tip.x + direction * normal.y * arrowSize - (normal.x * arrowSize) / 3,
      y: tip.y - direction * normal.x * arrowSize - (normal.y * arrowSize) / 3,
    },
  ];
  return {
    a,
    b,
    start,
    end,
    label,
    normal,
    lines: [
      [a, start],
      [b, end],
      [start, end],
    ],
    arrows: [arrow(start, 1), arrow(end, -1)],
  };
}
export function clientToPhotoPoint(svg, clientX, clientY, width, height) {
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const point = svg.createSVGPoint();
  point.x = clientX;
  point.y = clientY;
  const local = point.matrixTransform(ctm.inverse());
  return {
    u: Math.max(0, Math.min(1, local.x / width)),
    v: Math.max(0, Math.min(1, local.y / height)),
  };
}
