import { element } from './dom.mjs';

/** Put the isolated feedback host above the page's ordinary boxes and popovers. */
export function createHost(signal) {
  const host = element('div', { popover: 'manual' });
  document.body.append(host);
  host.showPopover();

  let queued = false;
  function raise() {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      if (signal.aborted) return;
      const active = host.shadowRoot?.activeElement;
      if (host.matches(':popover-open')) host.hidePopover();
      host.showPopover();
      active?.focus({ preventScroll: true });
    });
  }

  document.addEventListener('beforetoggle', event => {
    if (event.target !== host && event.target.hasAttribute?.('popover') && event.newState === 'open') raise();
  }, { capture: true, signal });
  document.addEventListener('fullscreenchange', raise, { signal });
  return host;
}
