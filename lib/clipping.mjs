import { composedParent } from './anchors.mjs';

const clips = value => value !== 'visible';
const paint = style => /\b(paint|strict|content)\b/.test(style.contain);
const coordinate = (value, length) =>
  value.endsWith('%') ? Number.parseFloat(value) / 100 * length : Number.parseFloat(value);

function establishesBlock(style, fixed) {
  return (!fixed && style.position !== 'static') || style.transform !== 'none' ||
    style.translate !== 'none' || style.rotate !== 'none' || style.scale !== 'none' ||
    style.perspective !== 'none' || style.filter !== 'none' || style.backdropFilter !== 'none' ||
    /\b(layout|paint|strict|content)\b/.test(style.contain) ||
    /\b(transform|translate|rotate|scale|perspective|filter|backdrop-filter|contain)\b/.test(style.willChange) ||
    style.contentVisibility === 'auto' || style.containerType !== 'normal';
}

function containingBlock(node, fixed) {
  for (let parent = composedParent(node); parent; parent = composedParent(parent)) {
    if (establishesBlock(getComputedStyle(parent), fixed)) return parent;
  }
  return document.documentElement;
}

function radius(style, rect, offsetX, offsetY, farX, farY, scaleX, scaleY) {
  const corners = [
    [style.borderTopLeftRadius, offsetX, offsetY], [style.borderTopRightRadius, farX, offsetY],
    [style.borderBottomRightRadius, farX, farY], [style.borderBottomLeftRadius, offsetX, farY],
  ];
  const rounded = corners.map(([value, x, y]) => {
    const [horizontal, vertical = horizontal] = value.split(' ');
    return [
      Math.max(0, coordinate(horizontal, rect.width / scaleX) * scaleX - x),
      Math.max(0, coordinate(vertical, rect.height / scaleY) * scaleY - y),
    ];
  });
  return [0, 1].map(axis => rounded.map(corner => corner[axis] + 'px').join(' ')).join(' / ');
}

/** Return the rendered anchor box and the ancestor clips that apply to it. */
export function anchorBox(node, viewport) {
  if (!node.getClientRects().length || getComputedStyle(node).visibility !== 'visible') return null;
  if (node.checkVisibility && !node.checkVisibility({ opacityProperty: true, contentVisibilityAuto: true })) return null;
  const box = node.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  const bounds = { ...viewport };
  const boundaries = [];
  let block = null;

  for (let ancestor = node; ancestor; ancestor = composedParent(ancestor)) {
    const style = getComputedStyle(ancestor);
    if (Number(style.opacity) === 0 || style.contentVisibility === 'hidden') return null;
    if (ancestor === block) block = null;
    if (style.clipPath !== 'none') {
      const { left, top, width, height } = ancestor.getBoundingClientRect();
      boundaries.push({ left, top, width, height, path: style.clipPath });
    }
    const containsPaint = paint(style);
    const horizontal = containsPaint || clips(style.overflowX);
    const vertical = containsPaint || clips(style.overflowY);
    if (ancestor !== node && ancestor !== document.documentElement &&
        (containsPaint || !block) && (horizontal || vertical)) {
      const rect = ancestor.getBoundingClientRect();
      const scaleX = rect.width / (ancestor.offsetWidth || rect.width || 1) || 1;
      const scaleY = rect.height / (ancestor.offsetHeight || rect.height || 1) || 1;
      const insetX = ancestor.clientLeft * scaleX;
      const insetY = ancestor.clientTop * scaleY;
      const clipLeft = rect.left + insetX;
      const clipTop = rect.top + insetY;
      const clipWidth = ancestor.clientWidth * scaleX;
      const clipHeight = ancestor.clientHeight * scaleY;
      const margin = /\bclip\b/.test(style.overflow) ? parseFloat(style.overflowClipMargin) || 0 : 0;
      if (horizontal) {
        bounds.left = Math.max(bounds.left, clipLeft - margin * scaleX);
        bounds.right = Math.min(bounds.right, clipLeft + clipWidth + margin * scaleX);
      }
      if (vertical) {
        bounds.top = Math.max(bounds.top, clipTop - margin * scaleY);
        bounds.bottom = Math.min(bounds.bottom, clipTop + clipHeight + margin * scaleY);
      }
      if (horizontal && vertical && !margin && [style.borderTopLeftRadius, style.borderTopRightRadius,
        style.borderBottomLeftRadius, style.borderBottomRightRadius].some(value => value !== '0px')) {
        boundaries.push({ left: clipLeft, top: clipTop, width: clipWidth, height: clipHeight,
          radius: radius(style, rect, insetX, insetY, rect.width - insetX - clipWidth,
            rect.height - insetY - clipHeight, scaleX, scaleY) });
      }
    }
    if (ancestor.matches(':popover-open, :fullscreen, :modal')) break;
    if (!block && (style.position === 'absolute' || style.position === 'fixed')) {
      block = containingBlock(ancestor, style.position === 'fixed');
    }
  }
  return { box, bounds, boundaries: boundaries.reverse() };
}
