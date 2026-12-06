/** Read and validate the service's environment settings. */
export function readSettings(env = process.env) {
  const database = env.UI_FEEDBACK_DB;
  const adminToken = env.UI_FEEDBACK_ADMIN_TOKEN;
  const joinUrl = env.UI_FEEDBACK_JOIN_URL;
  const listen = env.UI_FEEDBACK_LISTEN ?? '127.0.0.1:8320';
  if (!database?.trim() || database === ':memory:') {
    throw new Error('UI_FEEDBACK_DB must name a database file.');
  }
  if (!adminToken || !/^[\x21-\x7e]{32,}$/.test(adminToken)) {
    throw new Error('UI_FEEDBACK_ADMIN_TOKEN must have at least 32 visible ASCII characters.');
  }
  if (!joinUrl || !/^https?:\/\//i.test(joinUrl) || joinUrl.includes('#') ||
      !['http:', 'https:'].includes(URL.parse(joinUrl)?.protocol)) {
    throw new Error('UI_FEEDBACK_JOIN_URL must be an absolute HTTP or HTTPS URL without a hash.');
  }
  const address = /^(\[[^\]]+\]|[^\s:]+):(\d+)$/.exec(listen);
  if (!address || Number(address[2]) > 65535) {
    throw new Error('UI_FEEDBACK_LISTEN must be a host and port.');
  }

  return {
    database, adminToken, joinUrl,
    host: address[1].replace(/^\[|\]$/g, ''),
    port: Number(address[2]),
    origins: (env.UI_FEEDBACK_ORIGINS ?? '').split(',').map(origin => origin.trim()).filter(Boolean),
    trustProxy: env.UI_FEEDBACK_TRUST_PROXY === '1',
  };
}
