import { element } from './dom.mjs';

/** Mount the isolated feedback host in the top layer. */
export function createHost() {
  const host = element('div', { popover: 'manual' });
  document.body.append(host);
  host.showPopover();
  return host;
}

/** Move the feedback host to the top while keeping focus inside it. */
export function raiseHost(host) {
  if (!host.isConnected) return;
  const active = host.shadowRoot.activeElement;
  if (host.matches(':popover-open')) host.hidePopover();
  host.showPopover();
  active?.focus({ preventScroll: true });
}

/** Find a modal in the document or along an input event's open shadow path. */
export function pageModal(event) {
  return document.querySelector('dialog:modal') || event.composedPath().some(node =>
    node instanceof HTMLDialogElement && node.matches(':modal'));
}
