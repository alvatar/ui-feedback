import { locationText } from '../lib/thread-details.mjs';

const escaped = new Map([['\t', '\\t'], ['\n', '\\n'], ['\r', '\\r']]);

function terminal(value, multiline = false) {
  const text = String(value ?? '');
  const lines = multiline ? text.replaceAll('\r\n', '\n') : text;
  return lines.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, character => {
    if (multiline && character === '\n') return character;
    const hex = character.charCodeAt(0).toString(16);
    return escaped.get(character) ?? (hex.length > 2 ? '\\u' + hex : '\\x' + hex.padStart(2, '0'));
  });
}

function summary(anchor) {
  const shape = anchor.rect ? 'rect' : 'point';
  const geometry = anchor[shape];
  return geometry ? `${anchor.selector} ${shape} ${JSON.stringify(geometry)}` : anchor.selector;
}

function anchorJSON(anchor) {
  return JSON.stringify(anchor, null, 2).replace(/[\x7f-\x9f\u2028\u2029]/g, character =>
    '\\u' + character.charCodeAt(0).toString(16).padStart(4, '0'));
}

function commentLine(comment) {
  return `#${comment.id} ${terminal(comment.author)} ${terminal(comment.created)}\n${terminal(comment.text, true)}`;
}

/** Format the results of thread and access commands. */
export const output = {
  list(threads) {
    return threads.map(thread => {
      const last = thread.comments.at(-1);
      const { state, location, presence } = thread;
      return [thread.id, thread.status, thread.page, summary(thread.anchor),
        thread.comments.length, last?.author, last?.created,
        ...(state || location || presence ? [state, locationText(location)] : []),
        ...(presence ? [presence.mark, presence.at, presence.state] : []),
      ].map(value => terminal(value)).join('\t');
    }).join('\n');
  },
  show(thread) {
    const { state, location, snapshot, presence } = thread;
    const where = locationText(location);
    return [
      `Thread #${thread.id} (${thread.status})`,
      `Page: ${terminal(thread.page)}`,
      `URL: ${terminal(thread.url)}`,
      `Created: ${terminal(thread.created)} by ${terminal(thread.createdBy)}`,
      ...(thread.closedAt ? [`Closed: ${terminal(thread.closedAt)} by ${terminal(thread.closedBy)}`] : []),
      `Anchor: ${anchorJSON(thread.anchor)}`,
      ...(state ? [`Page state: ${terminal(state)}`] : []),
      ...(where ? [`Location: ${terminal(where)}`] : []),
      ...(presence ? [`Mark: ${terminal(presence.mark)} at ${terminal(presence.at)}` +
        (presence.state ? ` (page state: ${terminal(presence.state)})` : '')] : []),
      ...(snapshot ? [`Snapshot:\n${terminal(snapshot, true)}`] : []),
      ...thread.comments.map(commentLine),
    ].join('\n\n');
  },
  reply: commentLine,
  invite: invite => terminal(invite.link),
  people(people) {
    return people.map(person => {
      const devices = person.devices.map(device => [
        ' ', device.id, device.created, device.lastUsed, device.userAgent,
        device.revoked ? 'revoked' : 'active',
      ].map(value => terminal(value)).join('\t'));
      return [`${terminal(person.name)}\t${terminal(person.created)}`, ...devices].join('\n');
    }).join('\n');
  },
};
