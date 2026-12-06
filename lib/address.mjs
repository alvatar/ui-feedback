/** Observe same-document address changes for the lifetime of the mount. */
export function watchAddress(watcher, signal) {
  if (window.navigation && 'oncurrententrychange' in window.navigation) {
    window.navigation.addEventListener('currententrychange', watcher, { signal });
    return;
  }
  let address = location.href;
  function checkAddress() {
    if (address === location.href) return;
    address = location.href;
    watcher();
  }
  window.addEventListener('popstate', checkAddress, { signal });
  window.addEventListener('hashchange', checkAddress, { signal });
  const timer = setInterval(checkAddress, 250);
  signal.addEventListener('abort', () => clearInterval(timer), { once: true });
}

/** Extract an invite token and immediately remove it from the visible address. */
export function takeInvite() {
  if (!location.hash.startsWith('#ui-feedback-join=')) return null;
  const token = new URLSearchParams(location.hash.slice(1)).get('ui-feedback-join');
  history.replaceState(history.state, '', location.pathname + location.search);
  return token || null;
}
