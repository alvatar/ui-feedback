function summary(anchor) {
  const shape = anchor.rect ? 'rect' : 'point';
  const geometry = anchor[shape];
  return geometry ? `${anchor.selector} ${shape} ${JSON.stringify(geometry)}` : anchor.selector;
}

function commentLine(comment) {
  return `#${comment.id} ${comment.author} ${comment.created}\n${comment.text}`;
}

/** Format the results of thread and access commands. */
export const output = {
  list(threads) {
    return threads.map(thread => {
      const last = thread.comments.at(-1);
      return [thread.id, thread.status, thread.page, summary(thread.anchor),
        thread.comments.length, last?.author, last?.created].join('\t');
    }).join('\n');
  },
  show(thread) {
    return [
      `Thread #${thread.id} (${thread.status})`,
      `Page: ${thread.page}`,
      `URL: ${thread.url}`,
      `Created: ${thread.created} by ${thread.createdBy}`,
      ...(thread.closedAt ? [`Closed: ${thread.closedAt} by ${thread.closedBy}`] : []),
      `Anchor: ${JSON.stringify(thread.anchor, null, 2)}`,
      ...thread.comments.map(commentLine),
    ].join('\n\n');
  },
  reply: commentLine,
  invite: invite => invite.link,
  people(people) {
    return people.map(person => {
      const devices = person.devices.map(device => [
        ' ', device.id, device.created, device.lastUsed, device.userAgent,
        device.revoked ? 'revoked' : 'active',
      ].join('\t'));
      return [`${person.name}\t${person.created}`, ...devices].join('\n');
    }).join('\n');
  },
};
