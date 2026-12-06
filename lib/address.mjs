const watchers = new Set();
let restore = null;
const methods = ['pushState', 'replaceState'];

function notify() {
  for (const watcher of watchers) watcher();
}

/** Observe browser history changes and release the hooks when the last mount leaves. */
export function watchAddress(watcher) {
  if (!watchers.size) {
    const original = methods.map(method => history[method]);
    const descriptors = methods.map(method => Object.getOwnPropertyDescriptor(history, method));
    const wrappers = original.map(method => function (...args) {
      const value = Reflect.apply(method, this, args);
      notify();
      return value;
    });
    methods.forEach((method, index) => { history[method] = wrappers[index]; });
    window.addEventListener('popstate', notify);
    window.addEventListener('hashchange', notify);
    restore = () => {
      window.removeEventListener('popstate', notify);
      window.removeEventListener('hashchange', notify);
      methods.forEach((method, index) => {
        if (history[method] !== wrappers[index]) return;
        const descriptor = descriptors[index];
        if (descriptor) Object.defineProperty(history, method, descriptor);
        else delete history[method];
      });
    };
  }
  watchers.add(watcher);
  return () => {
    watchers.delete(watcher);
    if (!watchers.size) {
      restore();
      restore = null;
    }
  };
}

/** Extract an invite token and immediately remove it from the visible address. */
export function takeInvite() {
  if (!location.hash.startsWith('#ui-feedback-join=')) return null;
  const token = new URLSearchParams(location.hash.slice(1)).get('ui-feedback-join');
  history.replaceState(history.state, '', location.pathname + location.search);
  return token || null;
}
