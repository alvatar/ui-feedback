/** Convert viewport coordinates to fractions of an element's border box. */
export function toFractions(shape, box) {
  const width = box.width || 1;
  const height = box.height || 1;
  const result = { x: (shape.x - box.left) / width, y: (shape.y - box.top) / height };
  if ('w' in shape) Object.assign(result, { w: shape.w / width, h: shape.h / height });
  return result;
}

/** Convert fractions of an element's border box to viewport coordinates. */
export function fromFractions(shape, box) {
  const result = { x: box.left + shape.x * box.width, y: box.top + shape.y * box.height };
  if ('w' in shape) Object.assign(result, { w: shape.w * box.width, h: shape.h * box.height });
  return result;
}

/** Get the rectangle spanned by two viewport coordinates. */
export function between(a, b) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}
