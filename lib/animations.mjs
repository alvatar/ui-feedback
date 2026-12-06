const watchers = new Set();
let restore = [];

function watchMethod(prototype, name) {
  const original = prototype[name];
  if (typeof original !== 'function') return;
  const wrapped = function (...args) {
    const result = Reflect.apply(original, this, args);
    for (const watcher of watchers) watcher();
    return result;
  };
  if (Reflect.set(prototype, name, wrapped)) {
    restore.push(() => {
      if (prototype[name] === wrapped) Reflect.set(prototype, name, original);
    });
  }
}

/** Wake idle marks when a script starts a Web Animation. */
export function watchAnimationStarts(signal, schedule) {
  if (!watchers.size) {
    watchMethod(Element.prototype, 'animate');
    watchMethod(Animation.prototype, 'play');
    watchMethod(Animation.prototype, 'reverse');
  }
  watchers.add(schedule);
  signal.addEventListener('abort', () => {
    watchers.delete(schedule);
    if (!watchers.size) {
      for (const method of restore) method();
      restore = [];
    }
  }, { once: true });
}

const localProperties = new Set([
  'offset', 'computedOffset', 'easing', 'composite',
  'opacity', 'transform', 'translate', 'rotate', 'scale', 'transformOrigin', 'filter',
  'color', 'backgroundColor', 'clipPath',
]);

/** Find active animations that can move an anchor or change its visibility. */
export function hasMovingAnimations(ancestors, roots) {
  const affectsMarks = animation => {
    const effect = animation.effect;
    if (!effect?.target || (!animation.pending && animation.playState !== 'running')) return false;
    // Layout properties may move an anchor even when animated on a sibling.
    return ancestors.has(effect.target) ||
      effect.getKeyframes().some(frame => Object.keys(frame).some(key => !localProperties.has(key)));
  };
  return document.getAnimations().some(affectsMarks) ||
    [...roots].some(root => root.getAnimations?.().some(affectsMarks));
}
