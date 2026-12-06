/** Create a widget element using text and DOM attributes. */
export function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

/** Make a button that does not submit its surrounding form. */
export function button(text, attributes = {}) {
  return element('button', { type: 'button', ...attributes }, text);
}

/** Set an element's viewport coordinates. */
export function moveTo(node, x, y) {
  node.style.left = `${x}px`;
  node.style.top = `${y}px`;
}

/** Keep coordinates within a closed interval. */
export function clamp(value, lower, upper) {
  return Math.min(Math.max(value, lower), Math.max(lower, upper));
}

/** Place a panel beside its anchor and keep it inside the viewport. */
export function placeNear(panel, anchor, viewport, preferAbove = false) {
  const { left, top, right, bottom } = viewport;
  const sheet = innerWidth < 600 && panel.classList.contains('sheet');
  if (sheet) {
    moveTo(panel, left, Math.max(top, bottom - panel.getBoundingClientRect().height));
    return;
  }
  const { width, height } = panel.getBoundingClientRect();
  const gap = 10;
  const fitsRight = anchor.right + gap + width <= right - gap;
  const fitsLeft = anchor.left - gap - width >= left + gap;
  const fitsBelow = anchor.bottom + gap + height <= bottom - gap;
  const side = !preferAbove && (fitsRight || fitsLeft);
  let x = anchor.right - width;
  let y = fitsBelow && !preferAbove ? anchor.bottom + gap : anchor.top - height - gap;
  if (side) {
    x = fitsRight ? anchor.right + gap : anchor.left - gap - width;
    y = anchor.top;
  } else if (preferAbove && y < top + gap && fitsBelow) {
    y = anchor.bottom + gap;
  }
  moveTo(panel,
    clamp(x, left + gap, right - gap - width),
    clamp(y, top + gap, bottom - gap - height));
}

/** Turn a point or rectangle into a positioning reference for a panel. */
export function reference({ x, y, w = 0, h = 0 }) {
  return { left: x, right: x + w, top: y, bottom: y + h };
}
