# ui-feedback

Pin comments to points and areas of a web page. A floating button turns on a comment mode, in which a click marks a point and a drag marks a rectangle. Each mark holds a thread of comments. A small Node service stores the threads, and a command-line tool manages everything through the service's API.

The repository has three parts:

- **The library** (`lib/`): one ES module for the browser. No framework, no runtime dependency, no build step.
- **The service** (`server/`): one Node program with its database in one SQLite file (`node:sqlite`). No runtime dependency.
- **The tool** (`bin/ui-feedback`): a Node command-line tool over the service's API.

Each part works on its own. `example/` holds a page with long scrolling content and nested scroll areas, served with the service for manual use and for the browser tests.

## The library

### Mounting

```js
import { mount } from "./ui-feedback/lib/ui-feedback.mjs";
const feedback = mount({ endpoint: "/feedback", state: () => "Reviewing the draft" });
// feedback.unmount() removes everything it added.
```

- `endpoint` is the base URL of the service, on the same origin or on another one.
- Optional `state` is a synchronous function called with no arguments. It returns a short string naming the host app’s current state, or `undefined`. The library trims it, keeps at most 200 Unicode code points, and omits blank strings, non-string results and exceptions.
- The page key of a thread is `location.pathname + location.search`. The library watches `pushState`, `replaceState` and `popstate`, and shows the threads of the current address.
- Everything the library draws is inside one shadow root, on a host element appended to `document.body` with `popover="manual"` and shown with `showPopover()`, so it sits in the top layer: above every stacking context of the page, and placed against the viewport even when the page transforms or filters `body`. The library never reacts to other elements entering the top layer, so it does not fight a page's popups or a browser extension's menus (a password manager's, for example). It shows its host again, on top of them, only when the user acts on it: opening the menu or a panel, or entering comment mode. so the page's styles do not reach it and its styles do not reach the page. It adds no global names and changes no element of the page.
- The library loads nothing from another origin and uses no inline script or `eval`, so it runs under `Content-Security-Policy: default-src 'self'` with a same-origin endpoint. A cross-origin endpoint needs the page's CSP to allow it in `connect-src`, and the service to list the page's origin in `UI_FEEDBACK_ORIGINS`. It sets its styles through a constructed style sheet (`adoptedStyleSheets`) in its shadow root.

### Access

- A user joins with an invite link: `<page>#ui-feedback-join=<token>`. On load, the library reads the token from the hash, removes it from the address with `replaceState`, and calls `POST /join` with it. The service answers with a device session and the user's name. The library keeps the session in `localStorage` under `ui-feedback:session`.
- Without a session, the button shows only "Not invited"; it draws no marks and sends nothing.
- When the service refuses the session (401), the library drops it and shows "Not invited".

### The button

- A round floating button, by default 24 px from the bottom right corner of the viewport.
- It can be dragged anywhere in the viewport. A drag of under 4 px is a click. The position is kept in `localStorage` (`ui-feedback:button`) and clamped back into the viewport on resize.
- A click opens a small menu:
  - **Show comments** / **Hide comments**: draws or hides the marks of the page (kept in `localStorage`).
  - **Add comment**: enters comment mode.
  - **Threads**: a panel that lists the threads of this page (open first, then closed) and, under a switch, of every page. Choosing a thread of this page scrolls its anchor into view and opens it. A thread of another page shows its address.
- The button shows the count of open threads on the page.

### Panels

- The menu, the threads panel, the thread box and the comment box each have an **X** button at their top right that closes them. No panel has a text "Close" or "Cancel" button.
- A tap or click outside the menu, the threads panel or the thread box closes it, and so does Esc. That press is consumed: it does not reach the page, so it does not also act on what is under it. A press on the floating button closes the open panel the same way and does nothing else.
- The comment box does not close on a press outside it, so a draft is never lost by accident; there a press marks a new point or area, as in comment mode. Its X and Esc leave comment mode with nothing created.

### Look

- The accent is neon pink `#ff2d95`. The floating button, the pins and the rectangles use it, so they stand out on any page. The button is filled with the accent while comments are shown, and hollow (white, with a 3 px accent ring and an accent number) while they are hidden.
- A pin: a 28 px pink circle with its number in white, a 2 px white ring and a soft shadow. A rectangle: a 2 px pink border with a pink fill at 12% opacity and the same shadow, its number in a small pink tag at its top left corner. A hidden or gone anchor draws with a dashed border. A gone anchor also draws a small cross below the pin or rectangle. A closed thread's mark is grey at 50% opacity.
- The menu and the panels look like ordinary compact menus: a white background, a 1 px light border, 8 px rounded corners and a soft shadow; the system font at 14 px; 8 to 12 px padding; menu rows 32 px high with a hover background. Checkboxes keep their native size beside their label. The X is a plain × glyph at the top right, with no border or box. Buttons are compact, with the accent for the main action (Post, Reply).
- The delete confirmation follows the same look, with **Delete** in red.
- The selection line in comment mode and the selection preview use the accent.

### Comment mode

- The host page should call `mount()` before its own scripts add listeners to `window`. The library adds its capture listeners to `window` at mount. A listener that the page added to `window` in the capture phase before mount can still see an input event, but only with the library's host element as its target; no listener on `document` or below sees it.
- A modal `<dialog>` opened with `showModal()` makes the rest of the page inert, the library included. While one is open, the library does not work; it works again when the dialog closes.
- A layer covers the whole viewport above the page. While it is on, no pointer, wheel, touch or keyboard event reaches the page's elements: clicks, hovers, drags, scrolling and keys do nothing to the page. The layer shows a crosshair cursor and a short line: "Click a point or drag an area. Esc to cancel."
- A press and release within 4 px marks a point at the release. A drag marks the rectangle between the press and the release, drawn while it is dragged.
- The library finds the anchor of the mark in the page under the layer, with `document.elementsFromPoint` and the layer excluded:
  - for a point, the deepest element under it;
  - for a rectangle, the deepest element whose box contains the whole rectangle (the nearest common ancestor of the elements at its corners that contains it, or `document.body`).
- Then a box opens beside the mark, with a text field, **Post** and an X. Post creates the thread with its first comment and leaves comment mode. Esc or the X leaves comment mode with nothing created. While the box is open, a new press outside it moves the mark: the box follows and keeps its text.
- After leaving comment mode, the page works as before.

### Phones and tablets

The library works the same with touch, mouse and pen, on iPhone and iPad (Safari), Android (Chrome) and desktop browsers.

- Every gesture uses pointer events. The button, the selection layer and the marks set `touch-action: none`, so a drag on them never scrolls or zooms the page. Outside comment mode, the page scrolls and zooms as usual.
- In comment mode, a tap marks a point and a drag marks a rectangle, as with a mouse. The movement threshold for a tap is 8 px for touch and 4 px for mouse or pen.
- On touch, every control's tap area is at least 44 by 44 px. The visible control can be smaller: a checkbox keeps its native size inside a taller row, and the X is a plain glyph.
- The button, the menu, the panels and the comment box stay inside the visible area, using `visualViewport` where the browser has it: when the on-screen keyboard opens, when the page is zoomed, and in the safe areas of a notched screen (`env(safe-area-inset-*)`). The text field of the comment box stays visible above the keyboard.
- On a screen under 600 px wide, the thread and the comment box open as a sheet at the bottom of the screen instead of beside the mark.
- Text fields use a font size of at least 16 px, so iOS Safari does not zoom into them.

### Anchors

A thread's anchor holds what the library needs to draw its mark again, and what an agent needs to find what the user pointed at:

- `selector`: a CSS selector that matches only the anchor element. It is built from the element up: an `id` stops the walk; otherwise each step uses `data-testid`, `data-ui-feedback` or another stable `data-*` attribute when one is unique among its siblings, else the tag and `:nth-of-type()`.
- `shadowHosts`: present only when the anchor is inside open shadow roots: the CSS selectors of the shadow hosts from the outermost to the innermost, each matched inside the previous host's shadow root (the first in the document). `selector` then matches the anchor inside the innermost root. The library finds the anchor by descending into open shadow roots at the marked point, and stops at a closed one.
- `point` `{x, y}` or `rect` `{x, y, w, h}`: the position inside the anchor element's border box, as fractions of its width and height.
- `fallback`: the same position in document coordinates (`x + scrollX`, `y + scrollY`), and the viewport size.
- `context`: the anchor element's tag, `id`, role, accessible name or trimmed text (at most 200 characters), and its `outerHTML` with children cut at 1,000 characters.
- `viewport` `{width, height, devicePixelRatio}` and `userAgent` at the time of the mark.

### Context at the mark

- On each completed point or rectangle selection, including when a draft is moved, the library samples `state()` and captures the location and surrounding HTML. Posting stores this selection's context with the thread.
- The region is the nearest dialog, landmark or qualifying HTML container, starting at the anchor and walking its composed ancestors, or the body. The containers are `dialog`, `main`, `nav`, `header`, `aside`, `form`, and `section` with an accessible name. ARIA dialog, alertdialog and landmark roles also qualify (a region needs a name).
- `location` contains the region's `role` and accessible `name` where available, and `heading`, the nearest preceding rendered heading in that region's composed order. These strings are each at most 200 Unicode code points. A body fallback has only a heading if one is found. Empty location fields are omitted.
- `snapshot` is at most 8,192 UTF-8 bytes of HTML. The copied anchor has a `data-ui-feedback-anchor` attribute. The snapshot keeps the anchor and as much nearby markup as fits, even when earlier content exceeds the limit. Open shadow contents and assigned slot content are included where they form the region around the anchor. The widget and script, style and template contents are excluded. The library never modifies the host DOM to mark the snapshot.

### Drawing the marks

- A point is a numbered pin; a rectangle is an outlined box with the same number. Closed threads draw faded, or not at all when "Show closed" is off in the threads panel.
- Each mark is placed from its anchor element's current box (`getBoundingClientRect`) and its fractions, so it moves with the element: on window scroll, on scroll of any scrolling ancestor (scroll listeners with `capture: true`), on resize, on layout changes (`ResizeObserver` on the anchors) and on DOM changes (`MutationObserver` on `document.body`). Updates are batched in one `requestAnimationFrame`. Moves that no observer reports, such as a stylesheet change or an animation, are caught within 250 ms: while marks are shown, a timer compares each resolved anchor's rendered state and box with the last layout and lays out again when either changes. The library patches no built-in object or prototype of the page.
- The selector's match is accepted only when it agrees with the anchor's `context`: the same tag, and the same `id`, role, accessible name or text snippet where the context holds one. A match that disagrees is treated as no match. Each layout pass resolves the selector again, so a mark whose element comes back attaches to it again.
- An accepted, rendered anchor has a solid mark (`visible`). An accepted element with no rendered box, including one suppressed by `display: none`, a hidden ancestor or `visibility: hidden`, has a dashed mark at the fallback position (`hidden`). With no accepted element, it has a dashed mark with a cross below it at the fallback position (`gone`). Each has an accessible description of the anchor’s state.
- A mark scrolled out of its clipping ancestor's visible area is clipped with it: it does not draw over content outside that area. Clipping and scrolling out of the viewport do not change a rendered anchor’s state.
- Clicking any mark opens its thread. Choosing a thread with a hidden or gone anchor scrolls to the fallback position.
- While a thread’s marks are enabled, the library reports its initial mark state and transitions via `POST /presence`. Each observation includes the browser time and the current value of `state()` when supplied. A new host state string alone does not trigger a report. Requests are batched. The library retries transient failures and keeps the newest pending observation per thread while a request is in flight or delayed.

### The thread

- A box beside the mark: the saved page state and location when present, each comment with its author, its time and its text (plain text, never parsed as HTML), and a field to reply.
- Actions: **Reply**, **Close thread** / **Reopen thread**, **Delete comment** (on each comment), **Delete thread**. Deletes ask for confirmation in a small box drawn by the library inside the thread box, never a browser `confirm()`: the question, **Delete** in red and **Cancel**. Esc or a press outside the box cancels it.
- A user may delete only their own comments, and a thread only when every comment in it is theirs. Close and reopen are open to every user.
- The library fetches the page's threads when the page key changes, when it opens, and every 30 seconds while marks are shown.

## The service

`node server/server.mjs` with its settings from environment variables:

- `UI_FEEDBACK_DB`: the SQLite file. Required.
- `UI_FEEDBACK_ADMIN_TOKEN`: the agent and admin token. Required, at least 32 characters.
- `UI_FEEDBACK_LISTEN`: `host:port`, default `127.0.0.1:8320`.
- `UI_FEEDBACK_ORIGINS`: the origins allowed to call it from a browser, comma-separated. Empty: same origin only (no CORS headers).
- `UI_FEEDBACK_JOIN_URL`: the page that invite links open, for example `https://demo.example.com/`. Required: an absolute `http` or `https` URL with no hash.

A missing or invalid required setting stops the service with an error that names it. The service creates its tables on start.

### Data

- **person**: name (unique; 1 to 32 characters of `a`–`z`, `0`–`9`, `_` and `-`, starting with a letter or digit), the hash of the current invite token, created.
- **device**: id, person, the hash of its session token, created, last used, user agent, revoked.
- **thread**: id, page, url, anchor (JSON), status (`open` or `closed`), created, created by, closed at, closed by.
- **thread context**: optional captured `state`, `location` and `snapshot`, exposed as fields on the thread.
- **presence**: the last report accepted for a thread, exposed as `presence: {mark, at, state?}`. Absent until a report arrives.
- **comment**: id, thread, author, text, created, edited never.

Tokens are 32 random bytes, base64url. The service stores only their SHA-256.

### Authentication

- A browser sends `Authorization: Bearer <session>`. The agent sends `Authorization: Bearer <admin token>` and acts as the author `agent`, or with `X-UI-Feedback-As: <name>` as that person, who must exist. A name outside the person name rule is refused with 400, in a header, a body or a path.
- Admin routes take only the admin token.
- Wrong or missing credentials: 401. A valid session on an admin route: 403.

### API

All bodies are JSON. Errors are `{"error": "<code>", "message": "<sentence>"}`.

| Route | Who | What |
| --- | --- | --- |
| `POST /join` `{token}` | anyone | Exchanges an invite token for a new device session: `{session, name}`. 401 for an unknown token. |
| `GET /me` | session | `{name}`. |
| `GET /threads?page=<key>&status=open\|closed\|all` | session, admin | Threads with their comments. Without `page`: every page. Default status `all`. |
| `GET /threads/<id>` | session, admin | One thread with its comments. |
| `POST /threads` `{page, url, anchor, text, state?, location?, snapshot?}` | session, admin | Creates a thread with its first comment and optional captured context. `url` is the page's full address when the thread was made (`location.origin + location.pathname + location.search`), at most 2,048 characters; the service stores it as given. |
| `POST /presence` `{reports: [{id, mark, at, state?}]}` | session | Stores the last accepted report per existing thread and returns `{ok: true}`. Unknown thread IDs are ignored, including threads deleted since the browser loaded them. |
| `POST /threads/<id>/comments` `{text}` | session, admin | Adds a reply. |
| `POST /threads/<id>/close`, `/reopen` | session, admin | Changes the status. |
| `DELETE /threads/<id>/comments/<cid>` | author, admin | Deletes a comment. Deleting the last comment deletes the thread. |
| `DELETE /threads/<id>` | admin, or a session whose person wrote every comment | Deletes the thread. |
| `POST /admin/invites` `{name}` | admin | Creates the person, or issues a new invite token for an existing one (the old token stops working; existing devices keep working). Returns `{name, token, link}`, the link `UI_FEEDBACK_JOIN_URL` with `#ui-feedback-join=<token>` appended. |
| `GET /admin/people` | admin | Each person with their devices: id, created, last used, user agent, revoked. |
| `DELETE /admin/people/<name>` | admin | Revokes the invite and every device of the person. Their comments stay. |
| `DELETE /admin/devices/<id>` | admin | Revokes one device. |
| `GET /health` | anyone | 200 `{ok: true}` when the database answers. |

### Limits

- Each device session: 30 writes and 120 reads per minute. `POST /join`: 10 per minute per client IP (the `X-Forwarded-For` first address when `UI_FEEDBACK_TRUST_PROXY=1`, else the socket address). Over a limit: 429 with `Retry-After`. The admin token has no limit. Counters live in memory.
- Presence has a separate limit of 30 requests per minute per device, with 1 to 25 different positive safe integer thread IDs per request. A report’s `mark` is `visible`, `hidden` or `gone`, and `at` is a UTC timestamp in the form produced by `Date.toISOString()` with a four-digit year. The service validates the full batch before writing.
- A supplied state or location string must contain 1 to 200 Unicode code points and have no surrounding whitespace. Location accepts only the optional `role`, `name` and `heading` strings. A supplied snapshot must be a nonempty string of at most 8,192 UTF-8 bytes.
- A comment text is 1 to 5,000 characters after trimming. A request body is at most 64 KB (413 above). An anchor is at most 16 KB of JSON.

## The tool

`bin/ui-feedback <command>`, reading `UI_FEEDBACK_URL` and `UI_FEEDBACK_ADMIN_TOKEN` from the environment or from a file named by `--env <file>`. Every command is one or more API calls. `--json` prints the raw response.

- `list [--page <key>] [--status open|closed|all]`: one line per thread: id, status, page, anchor summary, comment count, last comment's author and time, then the saved state, location, and last reported mark state, its time and reported page state when present.
- `show <id>`: the thread in full: page and full URL (the thread's `url`), the anchor (selector, point or rectangle, context, viewport, user agent), every comment with author, time and text, and the saved state, location, snapshot HTML and last reported mark state, its time and reported page state when present.
- `reply <id> <text> [--as <name>]`, `close <id>`, `reopen <id>`, `delete <id>`, `delete-comment <id> <cid>`.
- `invite <name>` (prints the link), `people`, `revoke <name>`, `revoke-device <id>`.

## Tests

- **Library, unit** (`node --test`): the selector builder (unique, stable, survives sibling insertion when an id or data attribute exists), the fractions from a box and back, the anchor of a rectangle, the menu and session state.
- **Library, browser** (Playwright, Chromium, in five projects: desktop with a mouse, and with touch emulation (`hasTouch`, `isMobile`) an iPhone, an Android phone, an iPad in portrait and an Android tablet in landscape; against `example/` and a running service with a temporary database):
  - the button starts at the bottom right, drags, keeps its place after reload, and stays in the viewport on resize;
  - in comment mode, clicks, double clicks, drags, wheel and keys do not reach the page (the example page counts every event it receives);
  - a point and a rectangle are created, posted and drawn;
  - after scrolling the window, scrolling a nested scroll area, resizing, and inserting content above the anchor, each mark is within 1 px of where its fractions put it on the anchor's current box;
  - visible, hidden and gone marks are distinguishable and open their threads; a mark scrolled out of its scroll area is clipped;
  - replies, close, reopen, both deletes and their rights;
  - show and hide, the threads panel, navigation by `pushState` changes the threads shown;
  - the invite link joins and leaves the address clean; a revoked device sees "Not invited";
  - the page's own styles (aggressive global CSS in the example) do not change the library's look, and the library's do not change the page;
  - the library runs under `default-src 'self'` with no console error;
  - panels: each panel's X closes it; a press outside the menu, the threads panel and the thread box closes it and a page button under that press is not activated; Esc closes them; a press outside the comment box moves the mark and keeps the typed text; no panel shows a text Close or Cancel button;
  - top layer: a popover that another script shows after mount stays above the widget, and the widget does not show itself again in response; opening the menu, a panel or comment mode puts the widget back on top;
  - with touch: tap and drag in comment mode mark a point and a rectangle without scrolling the page; the button drags with a finger; outside comment mode a swipe scrolls the page; every control is at least 44 by 44 px; on a phone the comment box opens as a bottom sheet;
  - with the visual viewport reduced as by an on-screen keyboard, the comment box's text field stays inside it.
- **Service** (`node --test`, a temporary database per test): every route, its rights and its errors, invite reissue, revoking, the rate limits with an injected clock, body and text limits, settings validation, restart keeps data.
- **Tool** (`node --test`, against a running service): every command and its output.

`npm test` runs all of them. The only development dependency is `@playwright/test`.
