import { transaction } from './database.mjs';
import { HttpError, notFound } from './http.mjs';

function assertOwner(actor, personId) {
  if (!actor.admin && actor.id !== personId) {
    throw new HttpError(403, 'forbidden', 'You do not own the comments.');
  }
}

function publicComment({ id, threadId, author, text, created, personId }) {
  return { id, threadId, author, text, created, authorIsAgent: personId === null };
}

/** Prepare thread and comment queries. */
export function threadStore(db, timestamp, recordUse) {
  const fields = `id, page, url, anchor, status, created, created_by AS createdBy,
    closed_at AS closedAt, closed_by AS closedBy, thread_context.data AS context, thread_presence.data AS presence`;
  const joined = `FROM thread
    LEFT JOIN thread_context ON thread_context.thread_id = thread.id
    LEFT JOIN thread_presence ON thread_presence.thread_id = thread.id`;
  const commentFields = 'id, thread_id AS threadId, person_id AS personId, author, text, created';
  const byId = db.prepare(`SELECT ${fields} ${joined} WHERE id = ?`);
  const all = db.prepare(`
    SELECT ${fields} ${joined}
    WHERE (? IS NULL OR page = ?) AND (? = 'all' OR status = ?)
    ORDER BY id
  `);
  const comments = db.prepare(`SELECT ${commentFields} FROM comment WHERE thread_id = ? ORDER BY id`);
  const commentById = db.prepare(`SELECT ${commentFields} FROM comment WHERE thread_id = ? AND id = ?`);
  const insertThread = db.prepare('INSERT INTO thread (page, url, anchor, created, created_by) VALUES (?, ?, ?, ?, ?)');
  const insertContext = db.prepare('INSERT INTO thread_context (thread_id, data) VALUES (?, ?)');
  const upsertPresence = db.prepare(`
    INSERT INTO thread_presence (thread_id, data)
    SELECT id, ? FROM thread WHERE id = ?
    ON CONFLICT(thread_id) DO UPDATE SET data = excluded.data
  `);
  const insertComment = db.prepare('INSERT INTO comment (thread_id, person_id, author, text, created) VALUES (?, ?, ?, ?, ?)');
  const updateStatus = db.prepare('UPDATE thread SET status = ?, closed_at = ?, closed_by = ? WHERE id = ?');
  const deleteThread = db.prepare('DELETE FROM thread WHERE id = ?');
  const deleteComment = db.prepare('DELETE FROM comment WHERE id = ?');
  const hasComments = db.prepare('SELECT 1 FROM comment WHERE thread_id = ? LIMIT 1');

  function getRow(id) {
    const row = byId.get(id);
    if (!row) throw notFound('Thread');
    return row;
  }

  function withComments({ context, presence, ...row }) {
    return {
      ...row, anchor: JSON.parse(row.anchor), ...(context && JSON.parse(context)),
      ...(presence && { presence: JSON.parse(presence) }), comments: comments.all(row.id).map(publicComment),
    };
  }

  function addComment(id, text, actor, created) {
    const result = insertComment.run(id, actor.id, actor.name, text, created);
    return publicComment(commentById.get(id, result.lastInsertRowid));
  }

  function mutate(actor, work) {
    return transaction(db, () => {
      recordUse(actor);
      return work();
    });
  }

  return {
    list(page, status) {
      return all.all(page, page, status, status).map(withComments);
    },
    get(id) {
      return withComments(getRow(id));
    },
    create({ page, url, anchor, text, details }, actor) {
      return mutate(actor, () => {
        const created = timestamp();
        const id = insertThread.run(page, url, anchor, created, actor.name).lastInsertRowid;
        if (Object.keys(details).length) insertContext.run(id, JSON.stringify(details));
        addComment(id, text, actor, created);
        return withComments(getRow(id));
      });
    },
    reportPresence(reports, actor) {
      mutate(actor, () => {
        for (const { id, ...report } of reports) upsertPresence.run(JSON.stringify(report), id);
      });
    },
    reply(id, text, actor) {
      return mutate(actor, () => {
        getRow(id);
        return addComment(id, text, actor, timestamp());
      });
    },
    changeStatus(id, status, actor) {
      return mutate(actor, () => {
        const thread = getRow(id);
        if (thread.status === status) return withComments(thread);
        const closing = status === 'closed';
        updateStatus.run(status, closing ? timestamp() : null, closing ? actor.name : null, id);
        return withComments(getRow(id));
      });
    },
    deleteComment(id, cid, actor) {
      mutate(actor, () => {
        getRow(id);
        const comment = commentById.get(id, cid);
        if (!comment) throw notFound('Comment');
        assertOwner(actor, comment.personId);
        deleteComment.run(cid);
        if (!hasComments.get(id)) deleteThread.run(id);
      });
    },
    deleteThread(id, actor) {
      mutate(actor, () => {
        getRow(id);
        for (const row of comments.all(id)) assertOwner(actor, row.personId);
        deleteThread.run(id);
      });
    },
  };
}
