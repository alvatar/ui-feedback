import { DatabaseSync } from 'node:sqlite';

/** Open the service database and initialize its tables. */
export function openDatabase(file) {
  let db;
  try {
    db = new DatabaseSync(file);
    db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS person (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        invite_hash TEXT UNIQUE,
        created TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS device (
        id INTEGER PRIMARY KEY,
        person_id INTEGER NOT NULL REFERENCES person(id),
        session_hash TEXT NOT NULL UNIQUE,
        created TEXT NOT NULL,
        last_used TEXT NOT NULL,
        user_agent TEXT NOT NULL,
        revoked INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS thread (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        page TEXT NOT NULL,
        url TEXT NOT NULL,
        anchor TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
        created TEXT NOT NULL,
        created_by TEXT NOT NULL,
        closed_at TEXT,
        closed_by TEXT
      );
      CREATE TABLE IF NOT EXISTS thread_context (
        thread_id INTEGER PRIMARY KEY REFERENCES thread(id) ON DELETE CASCADE,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS thread_presence (
        thread_id INTEGER PRIMARY KEY REFERENCES thread(id) ON DELETE CASCADE,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS comment (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        thread_id INTEGER NOT NULL REFERENCES thread(id) ON DELETE CASCADE,
        person_id INTEGER REFERENCES person(id),
        author TEXT NOT NULL,
        text TEXT NOT NULL,
        created TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS device_person ON device(person_id);
      CREATE INDEX IF NOT EXISTS thread_page ON thread(page, status);
      CREATE INDEX IF NOT EXISTS comment_thread ON comment(thread_id, id);
    `);
    return db;
  } catch (error) {
    db?.close();
    throw new Error(`UI_FEEDBACK_DB: ${error.message}`, { cause: error });
  }
}

/** Perform a group of database changes atomically. */
export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
