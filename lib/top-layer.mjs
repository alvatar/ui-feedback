import { element } from './dom.mjs';

/** Put the isolated feedback host above the page's ordinary boxes and observable popovers. */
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
      if (signal.aborted || !host.isConnected) return;
      const active = host.shadowRoot?.activeElement;
      if (host.matches(':popover-open')) host.hidePopover();
      host.showPopover();
      active?.focus({ preventScroll: true });
    });
  }

  function onToggle(event) {
    if (event.target !== host && event.target.hasAttribute?.('popover') && event.newState === 'open') raise();
  }

  const watched = new WeakSet();
  const changes = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node instanceof Element) scan(node);
      }
    }
  });

  function scan(tree) {
    if (tree !== host && tree.shadowRoot) observe(tree.shadowRoot);
    for (const child of tree.querySelectorAll('*')) {
      if (child !== host && child.shadowRoot) observe(child.shadowRoot);
    }
  }

  function observe(root) {
    if (watched.has(root)) return;
    watched.add(root);
    root.addEventListener('beforetoggle', onToggle, { capture: true, signal });
    changes.observe(root, { childList: true, subtree: true });
    scan(root);
    // A component can open its popover in the same task as its insertion.
    if (root instanceof ShadowRoot && root.querySelector(':popover-open')) raise();
  }

  observe(document);
  document.addEventListener('fullscreenchange', raise, { signal });
  signal.addEventListener('abort', () => changes.disconnect(), { once: true });
  return host;
}

/** Find a modal in the document or along an input event's open shadow path. */
export function pageModal(event) {
  return document.querySelector('dialog:modal') || event.composedPath().some(node =>
    node instanceof HTMLDialogElement && node.matches(':modal'));
}
