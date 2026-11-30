// Thin fetch wrapper. Errors carry the server's message and any details list.
export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details || [];
  }
}

async function request(method, url, body) {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) throw new ApiError(res.status, data?.error || `Request failed (${res.status}).`, data?.details);
  return data;
}

export const api = {
  me: () => request('GET', '/api/me'),
  logout: () => request('POST', '/api/auth/logout'),
  myWarbands: () => request('GET', '/api/pools'),
  createPool: (region, ruleset, guestName) => request('POST', '/api/pools', { region, ruleset, guestName }),
  pool: (id) => request('GET', `/api/pools/${id}`),
  savePool: (id, characters) => request('PUT', `/api/pools/${id}`, { characters }),
  setVisibility: (id, isPublic) => request('PATCH', `/api/pools/${id}`, { isPublic }),
  renameGuest: (id, guestName) => request('PATCH', `/api/pools/${id}`, { guestName }),
  deletePool: (id) => request('DELETE', `/api/pools/${id}`),
  userPools: (handle) => request('GET', `/api/users/${encodeURIComponent(handle)}`),
  sync: () => request('POST', '/api/sync'),
  armory: (characterId) => request('GET', `/api/armory?character=${encodeURIComponent(characterId)}`),
  lookup: (region, q) => request('GET', `/api/lookup?region=${region}&q=${encodeURIComponent(q)}`),
};
