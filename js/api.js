// Thin client for the /api backend. Every call degrades gracefully when the backend is unreachable.
const TOKEN_KEY = 'slipstream.token', USER_KEY = 'slipstream.user';
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };

async function req(method, path, body, opts = {}) {
  const timeout = opts.timeout || 6000; // token is optional: guests (no token) work for party endpoints
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
  const headers = { 'Content-Type': 'application/json' };
  const tok = opts.noAuth ? null : store.get(TOKEN_KEY); if (tok) headers.Authorization = 'Bearer ' + tok;
  try {
    const r = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal });
    let data = null; try { data = await r.json(); } catch {}
    if (!r.ok && !data) return { ok: false, status: r.status, error: 'Server unavailable' };
    return { ok: r.ok, status: r.status, ...(data || {}) };
  } catch { return { ok: false, status: 0, error: 'Offline' }; } finally { clearTimeout(t); }
}

export const api = {
  online: null,
  get token() { return store.get(TOKEN_KEY); },
  get username() { return store.get(USER_KEY); },
  async ping() { const r = await req('GET', '/api/ping', null, { timeout: 2500 }); this.online = !!r.ok; return this.online; },
  async signup(username, password, profile) { const r = await req('POST', '/api/signup', { username, password, profile }); if (r.ok) { store.set(TOKEN_KEY, r.token); store.set(USER_KEY, r.username); } return r; },
  async login(username, password) { const r = await req('POST', '/api/login', { username, password }); if (r.ok) { store.set(TOKEN_KEY, r.token); store.set(USER_KEY, r.username); } return r; },
  async logout() { await req('POST', '/api/logout'); store.set(TOKEN_KEY, null); store.set(USER_KEY, null); },
  async me() { return req('GET', '/api/me'); },
  async saveProfile(profile) { return req('PUT', '/api/me', { profile }); },
  async score(body) { return req('POST', '/api/score', body); },
  async leaderboard(track, mode) { return req('GET', `/api/leaderboard?track=${encodeURIComponent(track)}&mode=${mode}`); },
  // Party races (synchronized same-race lobbies; see functions/api/[[path]].js). Guests identify by a client-made pid.
  partyCreate(b) { return req('POST', '/api/party', b); },
  partyGet(code, pid) { return req('GET', `/api/party/${encodeURIComponent(code)}${pid ? '?pid=' + encodeURIComponent(pid) : ''}`); },
  partyJoin(code, b) { return req('POST', `/api/party/${encodeURIComponent(code)}/join`, b); },
  partyUpdate(code, b) { return req('POST', `/api/party/${encodeURIComponent(code)}/update`, b); },
  partyStart(code, b) { return req('POST', `/api/party/${encodeURIComponent(code)}/start`, b); },
  partyResult(code, b) { return req('POST', `/api/party/${encodeURIComponent(code)}/result`, b); },
  partySig(code, b) { return req('POST', `/api/party/${encodeURIComponent(code)}/sig`, b); },
  partySigGet(code, pid, from) { return req('GET', `/api/party/${encodeURIComponent(code)}/sig?pid=${encodeURIComponent(pid)}&from=${encodeURIComponent(from)}`); },
  partyLeave(code, b) { return req('POST', `/api/party/${encodeURIComponent(code)}/leave`, b); },
  // Host moderation (target = the opaque member id from the party view). Kick/ban only work in the lobby.
  partyKick(code, b) { return req('POST', `/api/party/${encodeURIComponent(code)}/kick`, b); },
  partyBan(code, b) { return req('POST', `/api/party/${encodeURIComponent(code)}/ban`, b); },
  partyUnban(code, b) { return req('POST', `/api/party/${encodeURIComponent(code)}/unban`, b); },
  partyPromote(code, b) { return req('POST', `/api/party/${encodeURIComponent(code)}/promote`, b); },
  // Friends + presence (logged-in accounts only; guests get 401 and the dock shows a sign-in note instead).
  friends() { return req('GET', '/api/friends'); },
  friendRequest(user) { return req('POST', '/api/friends/request', { user }); },
  friendAccept(user) { return req('POST', '/api/friends/accept', { user }); },
  friendDecline(user) { return req('POST', '/api/friends/decline', { user }); },
  friendRemove(user) { return req('POST', '/api/friends/remove', { user }); },
  friendInvite(user, code) { return req('POST', '/api/friends/invite', { user, code }); },
  presence(party) { return req('POST', '/api/presence', { party: party || null }); },
  clearSession() { store.set(TOKEN_KEY, null); store.set(USER_KEY, null); },
};
