/** Track the visible viewport and the safe area used by feedback controls. */
export function createViewport(surface, signal, schedule) {
  const visual = window.visualViewport;
  let bounds;

  function measure() {
    const { paddingLeft, paddingTop, paddingRight, paddingBottom } = getComputedStyle(surface);
    const x = visual?.offsetLeft ?? 0;
    const y = visual?.offsetTop ?? 0;
    const left = x + parseFloat(paddingLeft);
    const top = y + parseFloat(paddingTop);
    const right = x + (visual?.width ?? innerWidth) - parseFloat(paddingRight);
    const bottom = y + (visual?.height ?? innerHeight) - parseFloat(paddingBottom);
    if (!bounds || left !== bounds.left || right !== bounds.right || top !== bounds.top || bottom !== bounds.bottom) {
      bounds = { left, top, right, bottom };
      surface.style.setProperty('--visible-top', `${top}px`);
      surface.style.setProperty('--visible-center-x', `${(left + right) / 2}px`);
      surface.style.setProperty('--visible-width', `${Math.max(0, right - left)}px`);
      surface.style.setProperty('--visible-height', `${Math.max(0, bottom - top)}px`);
    }
    return bounds;
  }

  for (const type of ['resize', 'scroll']) visual?.addEventListener(type, schedule, { signal });
  window.addEventListener('resize', schedule, { signal });
  return { measure };
}
