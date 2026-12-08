/** Create a client for the service and sign out when it rejects the current session. */
export function createClient(endpoint, signal, session, refused) {
  const base = new URL(endpoint, location.href).href.replace(/\/+$/, '');
  return async (path, { method = 'GET', body, join = false } = {}) => {
    const token = join ? null : session();
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + path, { method, headers, body: JSON.stringify(body), signal });
    if (response.status === 401 && token) refused(token);
    const data = await response.json();
    if (response.ok) return data;
    const error = new Error(data.message ?? 'The feedback request failed.');
    error.status = response.status;
    if (response.status === 429) error.retryAfter = Number(response.headers.get('Retry-After'));
    throw error;
  };
}
