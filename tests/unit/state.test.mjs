import test from 'node:test';
import assert from 'node:assert/strict';
import { viewState } from '../../lib/state.mjs';

function makeStorage(entries = []) {
  const values = new Map(entries);
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
}

test('signed-out state cannot open the menu and persists a valid session', () => {
  const storage = makeStorage();
  const state = viewState(storage);
  assert.equal(state.session, null);
  state.toggleMenu();
  assert.equal(state.menu, false);
  state.setSession({ session: 'session-value', name: 'Jo' });
  assert.deepEqual(JSON.parse(storage.getItem('ui-feedback:session')), { session: 'session-value', name: 'Jo' });
  assert.deepEqual(viewState(storage).session, { session: 'session-value', name: 'Jo' });
  state.toggleMenu();
  assert.equal(state.menu, true);
  state.setSession(null);
  assert.equal(state.menu, false);
  assert.equal(storage.getItem('ui-feedback:session'), null);
});

test('the menu toggles and mark visibility persists when the menu closes', () => {
  const storage = makeStorage([['ui-feedback:session', '{"session":"session-value","name":"Jo"}']]);
  const state = viewState(storage);
  assert.equal(state.marks, true);
  state.toggleMenu();
  assert.equal(state.menu, true);
  state.toggleMenu();
  assert.equal(state.menu, false);
  state.toggleMenu();
  state.toggleMarks();
  assert.equal(state.menu, false);
  assert.equal(state.marks, false);
  assert.equal(viewState(storage).marks, false);
  viewState(storage).toggleMarks();
  assert.equal(viewState(storage).marks, true);
});

test('missing or unreadable local storage leaves a usable signed-out state', () => {
  const stored = viewState(makeStorage([['ui-feedback:session', '{"name":"Jo"}']]));
  assert.equal(stored.session, null);
  const unavailable = viewState({
    getItem() { throw new Error('Storage disabled'); },
    setItem() { throw new Error('Storage disabled'); },
    removeItem() { throw new Error('Storage disabled'); },
  });
  assert.equal(unavailable.marks, true);
  unavailable.setSession({ session: 'session-value', name: 'Jo' });
  unavailable.toggleMenu();
  assert.equal(unavailable.menu, true);
});
