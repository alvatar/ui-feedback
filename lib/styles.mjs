/** Styles installed only in the feedback shadow root. */
export const styles = `
  :host {
    all: initial !important;
    position: fixed !important;
    inset: 0 !important;
    z-index: 2147483647 !important;
    pointer-events: none !important;
    direction: ltr !important;
  }
  :host(:not(:popover-open)) { display: none !important; }
  :host::backdrop {
    display: none !important;
    background: transparent !important;
    pointer-events: none !important;
  }
  .surface {
    position: absolute;
    inset: 0;
    font: 14px/1.45 system-ui, sans-serif;
    color: #17243b;
    padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
    --ink: #1b2c4b;
    --accent: #2058b4;
  }
  .surface.probing { visibility: hidden; }
  *, *::before, *::after { box-sizing: border-box; }
  [hidden] { display: none !important; }
  button, textarea, input { font: inherit; }
  button, textarea, input { min-width: 44px; min-height: 44px; }
  button {
    background: white;
    color: inherit;
    border: 1px solid #c1ccdc;
    border-radius: 7px;
    padding: 6px 10px;
    cursor: pointer;
  }
  button:hover { background: #eaf1ff; }
  button:focus-visible, input:focus-visible, textarea:focus-visible {
    outline: 2px solid #3773d3;
    outline-offset: 2px;
  }
  button:disabled { cursor: progress; opacity: .6; }
  button.primary { color: white; background: var(--accent); border-color: var(--accent); }
  button.primary:hover { background: #184894; }
  .floating {
    position: absolute;
    z-index: 2;
    width: 52px;
    height: 52px;
    padding: 0;
    pointer-events: auto;
    touch-action: none;
    user-select: none;
    border-radius: 50%;
    border-color: transparent;
    color: white;
    background: var(--ink);
    box-shadow: 0 3px 12px #11213c50;
    font-size: 19px;
    font-weight: 700;
    line-height: 1;
  }
  .floating:hover { background: var(--ink); }
  .floating.signed-out { font-size: 11px; }
  .panel {
    position: absolute;
    z-index: 3;
    pointer-events: auto;
    width: min(320px, calc(var(--visible-width, 100vw) - 20px));
    max-height: calc(var(--visible-height, 100vh) - 20px);
    overflow: auto;
    overscroll-behavior: contain;
    padding: 12px;
    background: #fff;
    border: 1px solid #c1ccdc;
    border-radius: 12px;
    box-shadow: 0 8px 26px #16284a38;
  }
  @media (width < 600px) {
    .sheet {
      width: var(--visible-width, 100vw);
      max-height: var(--visible-height, 100vh);
      border-radius: 12px 12px 0 0;
    }
  }
  .menu { width: max-content; max-width: calc(var(--visible-width, 100vw) - 20px); display: grid; gap: 5px; }
  .menu button { text-align: left; }
  .menu .dismiss { justify-self: end; }
  .panel .dismiss { flex: none; width: 44px; padding: 0; text-align: center; font-size: 22px; }
  .panel h2 { font-size: 16px; margin: 0; }
  .panel header { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .panel ul { margin: 10px 0; padding: 0; list-style: none; }
  .panel li + li { margin-top: 6px; }
  .thread-list button { width: 100%; text-align: left; overflow-wrap: anywhere; }
  .thread-list label { display: inline-flex; gap: 4px; align-items: center; margin: 10px 10px 0 0; }
  .thread-list output { display: block; overflow-wrap: anywhere; }
  .comments li { padding: 8px 0; border-top: 1px solid #dfe5ec; }
  .comments p { margin: 5px 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .comments strong, .comments time { overflow-wrap: anywhere; }
  .comments time { color: #425570; font-size: 12px; }
  .actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  .panel form { display: grid; gap: 6px; margin-top: 10px; }
  textarea {
    font-size: 16px;
    color: inherit;
    min-height: 64px;
    width: 100%;
    padding: 6px 8px;
    border: 1px solid #9daec5;
    border-radius: 7px;
    resize: vertical;
  }
  .posting-status { margin: 0; }
  .error { margin: 0; color: #972321; overflow-wrap: anywhere; }
  .panel-outside { position: absolute; inset: 0; z-index: 2; touch-action: none; }
  .surface:has(> .panel:not([hidden])) > .panel-outside { pointer-events: auto; }
  .mark-frame, .mark-clip {
    position: absolute;
    top: 0;
    left: 0;
    pointer-events: none;
  }
  .mark-frame { z-index: 1; }
  .mark {
    position: absolute;
    z-index: 1;
    display: grid;
    place-items: center;
    pointer-events: auto;
    padding: 0;
    color: var(--accent);
    background: #2058b426;
    border: 2px solid var(--accent);
    border-radius: 0;
    user-select: none;
    touch-action: none;
  }
  .mark:hover { background: #2058b445; }
  .mark.point {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    background: var(--accent);
    color: #fff;
    font-weight: 700;
  }
  .mark.closed { opacity: .5; }
  .mark.detached { border-style: dashed; }
  .mark.point.detached { background: #fff; color: var(--accent); }
  .mark.rect, .mark.rect:hover, .mark.rect.detached {
    border: 0;
    background: transparent;
  }
  .mark-outline {
    position: absolute;
    border: 2px solid var(--accent);
    background: #2058b426;
    pointer-events: none;
  }
  .mark.rect:hover .mark-outline { background: #2058b445; }
  .mark.detached .mark-outline { border-style: dashed; }
  .mark.rect .mark-number {
    position: absolute;
    top: 0;
    left: 0;
    padding: 0 4px;
    background: var(--accent);
    color: #fff;
    pointer-events: none;
  }
  .selection { position: absolute; inset: 0; z-index: 4; }
  .selection .panel form { margin-top: 0; }
  .selection-target {
    position: absolute;
    inset: 0;
    pointer-events: auto;
    touch-action: none;
    overscroll-behavior: none;
    cursor: crosshair;
    user-select: none;
    outline: none;
  }
  .selection-hint {
    position: absolute;
    top: calc(var(--visible-top, 0px) + 12px);
    left: var(--visible-center-x, 50%);
    translate: -50% 0;
    width: max-content;
    max-width: calc(var(--visible-width, 100vw) - 24px);
    padding: 5px 10px;
    margin: 0;
    border-radius: 7px;
    background: var(--ink);
    color: white;
  }
  .preview { position: absolute; border: 2px solid var(--accent); background: #2058b426; }
  .preview.point { width: 12px; height: 12px; border-radius: 50%; translate: -50% -50%; }
`;
