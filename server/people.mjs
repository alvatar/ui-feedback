import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { transaction } from './database.mjs';
import { HttpError, notFound } from './http.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');

function forbidden() {
  return new HttpError(403, 'forbidden', 'You do not have permission for this action.');
}

function unauthorized() {
  return new HttpError(401, 'unauthorized', 'Valid credentials are required.');
}

/** Read a name in its public API representation. */
export function personName(name) {
  if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,31}$/.test(name)) {
    throw new HttpError(400, 'invalid_input', 'Use 1 to 32 lowercase letters, digits, underscores or hyphens, starting with a letter or digit.');
  }
  return name;
}

/** Prepare invite, device, and authentication operations. */
export function peopleStore(db, settings, timestamp) {
  const adminHash = Buffer.from(hash(settings.adminToken), 'hex');
  const insertPerson = db.prepare(`
    INSERT INTO person (name, invite_hash, created) VALUES (?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET invite_hash = excluded.invite_hash
  `);
  const byInvite = db.prepare('SELECT id, name FROM person WHERE invite_hash = ?');
  const byName = db.prepare('SELECT id, name FROM person WHERE name = ?');
  const addDevice = db.prepare(`
    INSERT INTO device (person_id, session_hash, created, last_used, user_agent) VALUES (?, ?, ?, ?, ?)
  `);
  const bySession = db.prepare(`
    SELECT device.id AS device, person.id, person.name FROM device
    JOIN person ON person.id = device.person_id WHERE session_hash = ? AND revoked = 0
  `);
  const used = db.prepare('UPDATE device SET last_used = ? WHERE id = ? AND revoked = 0');
  const listPeople = db.prepare('SELECT id, name, created FROM person ORDER BY name');
  const listDevices = db.prepare(`
    SELECT id, created, last_used AS lastUsed, user_agent AS userAgent, revoked
    FROM device WHERE person_id = ? ORDER BY id
  `);
  const clearInvite = db.prepare('UPDATE person SET invite_hash = NULL WHERE id = ?');
  const revokeDevices = db.prepare('UPDATE device SET revoked = 1 WHERE person_id = ?');
  const revokeOne = db.prepare('UPDATE device SET revoked = 1 WHERE id = ?');

  return {
    invite(name) {
      const token = newToken();
      insertPerson.run(name, hash(token), timestamp());
      return { name, token, link: `${settings.joinUrl}#ui-feedback-join=${token}` };
    },
    join(token, userAgent) {
      if (typeof token !== 'string') throw unauthorized();
      return transaction(db, () => {
        const person = byInvite.get(hash(token));
        if (!person) throw unauthorized();
        const session = newToken();
        const created = timestamp();
        addDevice.run(person.id, hash(session), created, created, userAgent);
        return { session, name: person.name };
      });
    },
    authenticate(header, access) {
      const token = /^Bearer (\S+)$/i.exec(header ?? '')?.[1];
      if (!token) throw unauthorized();
      const digest = hash(token);
      if (timingSafeEqual(adminHash, Buffer.from(digest, 'hex'))) {
        if (access === 'session') throw forbidden();
        return { admin: true, id: null, name: 'agent' };
      }

      const person = bySession.get(digest);
      if (!person) throw unauthorized();
      if (access === 'admin') throw forbidden();
      return person;
    },
    recordUse(actor) {
      if (actor.device !== undefined && !used.run(timestamp(), actor.device).changes) throw unauthorized();
    },
    impersonate(actor, name) {
      if (name === undefined) return actor;
      personName(name);
      if (!actor.admin) return actor;
      const person = byName.get(name);
      if (!person) throw notFound('Person');
      return { ...actor, ...person };
    },
    list() {
      return listPeople.all().map(({ id, name, created }) => ({
        name, created,
        devices: listDevices.all(id).map(device => ({ ...device, revoked: Boolean(device.revoked) })),
      }));
    },
    revokePerson(name) {
      const person = byName.get(name);
      if (!person) throw notFound('Person');
      transaction(db, () => {
        clearInvite.run(person.id);
        revokeDevices.run(person.id);
      });
    },
    revokeDevice(id) {
      if (!revokeOne.run(id).changes) throw notFound('Device');
    },
  };
}
