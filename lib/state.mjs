/** Read a persisted JSON value, including when storage is disabled. */
export function readStored(storage, key) {
  try {
    return JSON.parse(storage.getItem(key));
  } catch {
    return null;
  }
}

/** Persist or remove a JSON value when storage is available. */
export function writeStored(storage, key, value) {
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(value));
  } catch {
    // The current mount still works when storage is unavailable.
  }
}

/** Manage the session, menu, and mark visibility for one mount. */
export function viewState(storage) {
  const sessionKey = 'ui-feedback:session';
  const marksKey = 'ui-feedback:marks';
  const saved = readStored(storage, sessionKey);
  let session = typeof saved?.session === 'string' && saved.session &&
    typeof saved.name === 'string' && saved.name ? saved : null;
  let marks = readStored(storage, marksKey) !== false;
  let menu = false;

  return {
    get session() { return session; },
    get marks() { return marks; },
    get menu() { return menu; },
    setSession(value) {
      session = value;
      menu = false;
      writeStored(storage, sessionKey, value);
    },
    refuseSession(token) {
      if (session?.session !== token) return;
      session = null;
      menu = false;
      if (readStored(storage, sessionKey)?.session === token) writeStored(storage, sessionKey, null);
    },
    setMenu(value) { menu = Boolean(session && value); },
    toggleMenu() { menu = Boolean(session && !menu); },
    toggleMarks() {
      marks = !marks;
      menu = false;
      writeStored(storage, marksKey, marks);
    },
  };
}
