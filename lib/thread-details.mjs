export const stateLimit = 200;
export const snapshotLimit = 8192;
export const presenceBatchLimit = 25;

/** Format the saved region and heading as a single location. */
export function locationText({ role, name, heading } = {}) {
  const region = name && role ? `${name} (${role})` : name || role;
  return [region, heading].filter(Boolean).join(' › ');
}
