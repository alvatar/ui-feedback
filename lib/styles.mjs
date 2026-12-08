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
    color: #25232a;
    padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
    --accent: #ff2d95;
    --border: #dedbe2;
    --hover: #f4f2f5;
    --panel-shadow: 0 4px 16px #21142524;
    --mark-shadow: 0 2px 6px #21142540;
  }
  .surface.probing { visibility: hidden; }
  *, *::before, *::after { box-sizing: border-box; }
  [hidden] { display: none !important; }
  button, textarea, input { font: inherit; }
  button {
    background: white;
    color: inherit;
    min-height: 32px;
    border: 1px solid var(--border);
    border-radius: 5px;
    padding: 4px 8px;
    cursor: pointer;
  }
  button:hover { background: var(--hover); }
  button:focus-visible, input:focus-visible, textarea:focus-visible {
    outline: 2px solid #a91661;
    outline-offset: 2px;
  }
  button:disabled { cursor: progress; opacity: .6; }
  button.primary { background: var(--accent); border-color: transparent; color: #241020; }
  button.primary:hover { background: #f1258b; }
  button.danger { background: #bf222e; border-color: transparent; color: white; }
  button.danger:hover { background: #a71c27; }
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
    color: #241020;
    background: var(--accent);
    box-shadow: var(--panel-shadow);
    font-size: 19px;
    font-weight: 700;
    line-height: 1;
  }
  .floating:hover { background: var(--accent); }
  .floating.signed-out { font-size: 11px; }
  .floating.hollow, .floating.hollow:hover { background: #fff; border: 3px solid var(--accent); color: var(--accent); }
  .panel, .confirmation {
    padding: 10px;
    background: #fff;
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: var(--panel-shadow);
  }
  .panel {
    position: absolute;
    z-index: 3;
    pointer-events: auto;
    width: min(320px, calc(var(--visible-width, 100vw) - 20px));
    max-height: calc(var(--visible-height, 100vh) - 20px);
    overflow: auto;
    overscroll-behavior: contain;
  }
  @media (width < 600px) {
    .sheet {
      width: var(--visible-width, 100vw);
      max-height: var(--visible-height, 100vh);
      border-radius: 8px 8px 0 0;
    }
  }
  .menu { width: max-content; max-width: calc(var(--visible-width, 100vw) - 20px); display: grid; padding: 8px; }
  .menu > button:not(.dismiss), .thread-list li > button { border: 0; text-align: left; }
  .menu .dismiss { justify-self: end; }
  .panel .dismiss {
    flex: none;
    width: 24px;
    min-height: 24px;
    padding: 0;
    background: transparent;
    border: 0;
    font-size: 20px;
    line-height: 1;
  }
  .panel .dismiss:hover { color: #a91661; }
  .panel h2 { font-size: inherit; margin: 0; }
  .panel header { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .panel ul { margin: 4px 0; padding: 0; list-style: none; }
  .thread-list button { width: 100%; text-align: left; overflow-wrap: anywhere; }
  .thread-list label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 32px;
    padding: 0 6px;
    border-radius: 5px;
    cursor: pointer;
  }
  .thread-list label:hover { background: var(--hover); }
  .thread-list input { margin: 0; }
  .thread-list output { display: block; overflow-wrap: anywhere; }
  .thread-view { display: flex; flex-direction: column; padding: 0; overflow: hidden; }
  .thread-context p { margin: 0 0 4px; overflow-wrap: anywhere; }
  .thread-content { overflow: auto; overscroll-behavior: contain; padding: 10px; }
  .comments li { padding: 6px 0; border-top: 1px solid var(--border); }
  .comments p { margin: 4px 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .comments strong, .comments time { overflow-wrap: anywhere; }
  .comments time { color: #625e68; font-size: 12px; }
  .actions { display: flex; flex-wrap: wrap; gap: 6px; }
  .thread-view form + .actions { margin-top: 6px; }
  .panel form { display: grid; gap: 6px; }
  textarea {
    font-size: 16px;
    color: inherit;
    min-height: 64px;
    width: 100%;
    padding: 6px 8px;
    border: 1px solid #a59faa;
    border-radius: 5px;
    resize: vertical;
  }
  .posting-status { margin: 0; }
  .error { margin: 0; color: #972321; overflow-wrap: anywhere; }
  .confirmation-backdrop {
    position: absolute;
    inset: 0;
    display: flex;
    padding: 8px;
    background: #fff9;
    overflow: auto;
  }
  .confirmation { margin: auto; }
  .confirmation p { margin: 0 0 8px; }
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
    --mark-color: var(--accent);
    position: absolute;
    z-index: 1;
    display: grid;
    place-items: center;
    pointer-events: auto;
    padding: 0;
    min-height: 0;
    border-radius: 0;
    user-select: none;
    touch-action: none;
  }
  .mark.point {
    width: 28px;
    height: 28px;
    border: 2px solid white;
    border-radius: 50%;
    background: var(--mark-color);
    box-shadow: var(--mark-shadow);
    color: #fff;
    font-size: 12px;
    font-weight: 700;
  }
  .mark.closed { --mark-color: #67636b; opacity: .5; }
  .mark.point.detached { border-style: dashed; }
  .mark.rect, .mark.rect:hover {
    border: 0;
    background: transparent;
  }
  .mark-outline {
    position: absolute;
    border: 2px solid var(--mark-color);
    background: color-mix(in srgb, var(--mark-color) 12%, transparent);
    box-shadow: var(--mark-shadow);
    pointer-events: none;
  }
  .mark.detached .mark-outline { border-style: dashed; }
  .mark-cross {
    position: absolute;
    top: calc(100% + 3px);
    left: 50%;
    transform: translateX(-50%);
    color: var(--mark-color);
    font: 700 16px/12px system-ui, sans-serif;
    text-shadow: -1px 0 white, 1px 0 white, 0 -1px white, 0 1px white;
    pointer-events: none;
  }
  .mark.rect .mark-number {
    position: absolute;
    top: -2px;
    left: -2px;
    padding: 0 4px;
    background: var(--mark-color);
    color: #fff;
    font-size: 12px;
    font-weight: 700;
    pointer-events: none;
  }
  .selection { position: absolute; inset: 0; z-index: 4; }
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
    background: var(--accent);
    color: #241020;
  }
  .preview {
    position: absolute;
    border: 2px solid var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, transparent);
  }
  .preview.point { width: 12px; height: 12px; border-radius: 50%; translate: -50% -50%; }
  @media (pointer: coarse) {
    .panel button, .panel textarea, .thread-list label { min-width: 44px; min-height: 44px; }
    .panel .dismiss { width: 44px; min-height: 44px; }
    .mark.point::before { content: ''; position: absolute; inset: -10px; }
  }
`;
