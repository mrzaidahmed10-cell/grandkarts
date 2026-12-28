// Party dock: ONE party session for the whole app, plus friends, presence and invites.
// mountDock(app) adds the dock to <body> (outside #ui, so screen changes never remove it) and sets app.party:
//   state                 { code, party, me, isHost, pid, resuming }   read-only snapshot of the live party
//   on(fn)                fn runs after every change; returns the unsubscribe function
//   create(mode) join(code) leave() update(patch) start()
//   kick(id) ban(id) unban(id) promote(id)     host only; ids are the opaque member ids from the party view
//   friends               { loggedIn, friends, incoming, outgoing, invites }
//   friendAction(kind, user) invite(user) expand(tab) collapse()
// One poll loop (a single setTimeout chain, never two): 1.5 s while in a party or the panel is open, 5 s idle,
// 6 s when the tab is hidden. Presence heartbeat every 30 s while logged in. Leaving stops party polling at once.
import { api } from '../api.js';
import { store } from '../store.js';
import { esc } from './helpers.js';
import { PAINT_BY_ID, PAINTS } from '../core/vehicles.js';

const PARTY_KEY = 'slipstream.party', DOCK_KEY = 'slipstream.dock', PID_KEY = 'slipstream.pid';
const PARTY_MAX_AGE = 2 * 3600 * 1000; // the server keeps a party for 2 h after its last write
const MODES = [['ffa', 'FFA'], ['1v1', '1v1'], ['2v2', '2v2'], ['3v3', '3v3']];
const ICON = {
  party: '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path d="M8 16h32v20H8zM8 22h32M18 16v-5h12v5M20 30h8" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  crown: '<svg viewBox="0 0 24 24" role="img" aria-label="Host"><path d="M3 8l5 4 4-7 4 7 5-4-2 11H5z" fill="currentColor"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>',
};

const LS = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
// Same id as the lobby used before (screens2 pid()): one anonymous id per browser, shared by every screen.
function pidOf() {
  let v = null; try { v = localStorage.getItem(PID_KEY); } catch {}
  if (!v) { v = Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join(''); try { localStorage.setItem(PID_KEY, v); } catch {} }
  return v;
}

export function mountDock(app) {
  if (document.getElementById('dock')) return app.party;
  const el = document.createElement('div');
  el.id = 'dock'; el.className = 'dock'; el.dataset.open = '0'; el.dataset.mode = 'menu';
  el.innerHTML = `<div class="dk-toasts" aria-live="polite"></div>
    <section class="dk-panel" id="dk-panel" aria-label="Party and friends" hidden></section>
    <button class="dk-pill" id="dk-pill" type="button" aria-expanded="false" aria-controls="dk-panel"></button>`;
  document.body.appendChild(el);
  const panel = el.querySelector('#dk-panel'), pill = el.querySelector('#dk-pill'), toastBox = el.querySelector('.dk-toasts');

  // ---- state
  const S = { code: null, party: null, sig: '', launched: null, launching: false, resuming: false, offline: false };
  const F = { list: [], incoming: [], outgoing: [], invites: [], loaded: false, sig: '' };
  const prefs = LS.get(DOCK_KEY) || {};
  const UI = { open: !!prefs.open, tab: 'party', mode: 'ffa', share: !!prefs.share, draftCode: '', draftFriend: '', confirm: null, invited: {}, seen: new Set(), busy: {} };
  const listeners = new Set();
  let timer = null, ticking = false, lastPresence = 0, lastFriends = 0, confirmTimer = null, lastPanel = '', lastPill = '';
  const saved = LS.get(PARTY_KEY);
  if (saved && saved.code && Date.now() - saved.t < PARTY_MAX_AGE) { S.code = saved.code; S.resuming = true; } // rejoin after a reload
  else LS.set(PARTY_KEY, null);

  const me = () => S.party?.players.find((x) => x.me) || null;
  const ident = () => { const p = store.profile || {}; return { pid: pidOf(), name: p.name || 'Driver', vehicle: p.vehicle || 'comet', color: p.color || 'crimson' }; };
  const busyRun = async (key, fn) => {
    if (UI.busy[key]) return { ok: false, busy: true, error: 'Working…' };
    UI.busy[key] = true;
    try { return await fn(); } finally { UI.busy[key] = false; }
  };
  function toast(msg, ms = 2600) {
    const t = document.createElement('div'); t.className = 'dk-toast'; t.textContent = msg;
    toastBox.appendChild(t);
    while (toastBox.children.length > 3) toastBox.firstElementChild.remove();
    setTimeout(() => t.remove(), ms);
  }
  function emit() { render(); for (const fn of [...listeners]) { try { fn(); } catch (e) { console.error(e); } } }

  // ---- party session
  function setParty(code, party) {
    S.code = code; S.party = party; S.sig = ''; S.resuming = false;
    if (!code) S.launched = null;
    LS.set(PARTY_KEY, code ? { code, t: Date.now() } : null);
  }
  async function create(mode = UI.mode) {
    return busyRun('create', async () => {
      if (S.code) await leave({ silent: true });
      const r = await api.partyCreate({ track: 'apex', laps: 3, weather: 'auto', mode, fill: true, ...ident() });
      if (!r.ok) { const error = r.error || 'Could not create a party (are you online?)'; toast(error); return { ok: false, error }; }
      setParty(r.code, r.party); sendPresence(); emit(); soon();
      toast(`Party ${r.code} created`, 2000);
      return { ok: true, code: r.code };
    });
  }
  async function join(raw) {
    const code = String(raw || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{5}$/.test(code)) { const error = 'Enter the 5-letter party code.'; toast(error); return { ok: false, error }; }
    if (S.code === code && S.party) { await pollParty(); return { ok: true, code }; }
    return busyRun('join', async () => {
      if (S.code && S.code !== code) await leave({ silent: true });
      const r = await api.partyJoin(code, ident());
      if (!r.ok) {
        const error = r.status === 404 ? 'No party with that code.' : r.status === 0 ? 'Can’t reach the server. Check your connection.' : (r.error || 'Could not join.');
        toast(error); return { ok: false, error, status: r.status };
      }
      UI.draftCode = ''; setParty(code, r.party); sendPresence(); emit(); soon();
      return { ok: true, code };
    });
  }
  async function leave({ silent = false } = {}) {
    const code = S.code; if (!code) return { ok: true };
    setParty(null, null); UI.confirm = null; emit();
    if (!silent) toast('Left the party', 1600);
    sendPresence();
    return api.partyLeave(code, { pid: pidOf() }); // server removes me and hands host to the next member
  }
  async function pollParty() {
    const code = S.code; if (!code) return;
    const quiet = S.resuming;
    const r = await api.partyGet(code, pidOf());
    if (S.code !== code) return; // left or switched while this request was in flight
    if (!r.ok) {
      if (r.status === 404) { setParty(null, null); if (!quiet) toast('That party has ended.', 3000); emit(); }
      else if (!S.offline) { S.offline = true; render(); }   // keep the party, retry on the next tick
      return;
    }
    S.offline = false;
    if (r.kicked) {
      setParty(null, null); toast(r.kicked === 'banned' ? 'You were banned from that party.' : 'You were kicked from the party.', 4000); emit();
      api.partyLeave(code, { pid: pidOf() }); // clears the server's notice
      return;
    }
    if (!r.party) return;
    if (!r.party.players.some((x) => x.me)) { // not in it any more (e.g. the account changed on this device)
      setParty(null, null); if (!quiet) toast('You are no longer in that party.', 3000); emit(); return;
    }
    S.party = r.party; S.resuming = false;
    const sig = JSON.stringify({ ...r.party, serverNow: 0 });
    if (sig !== S.sig) { S.sig = sig; emit(); }
    maybeLaunch();
  }
  // The party race launches here for everyone: once per startAt, never over another race or during onboarding.
  function maybeLaunch() {
    const p = S.party, m = me();
    if (!p || !m || p.status !== 'racing' || m.result || S.launching || S.launched === p.startAt) return;
    if (app.raceCtl || !store.profile?.onboarded || typeof app.runPartyRace !== 'function') return;
    S.launched = p.startAt; S.launching = true; emit();
    Promise.resolve(app.runPartyRace(S.code, p)).catch((e) => console.error(e)).finally(() => { S.launching = false; emit(); soon(); });
  }
  async function start() {
    const code = S.code; if (!code) return { ok: false, error: 'Not in a party.' };
    return busyRun('start', async () => {
      const r = await api.partyStart(code, { pid: pidOf() });
      if (S.code !== code) return { ok: false };
      if (!r.ok) { const error = r.error || 'Cannot start yet.'; toast(error); return { ok: false, error }; }
      S.party = r.party; S.sig = ''; emit(); maybeLaunch();
      return { ok: true };
    });
  }
  async function update(patch) {
    const code = S.code; if (!code) return { ok: false, error: 'Not in a party.' };
    const r = await api.partyUpdate(code, { ...patch, pid: pidOf() });
    if (S.code !== code) return { ok: false };
    if (!r.ok) { const error = r.error || 'Could not change that.'; toast(error); return { ok: false, error }; }
    S.party = r.party; S.sig = ''; emit();
    return { ok: true };
  }
  const MOD = { kick: api.partyKick, ban: api.partyBan, unban: api.partyUnban, promote: api.partyPromote };
  const MOD_DONE = { kick: 'Player kicked', ban: 'Player banned', unban: 'Player unbanned', promote: 'Host passed on' };
  async function moderate(kind, target) {
    const code = S.code; if (!code || !MOD[kind]) return { ok: false };
    const r = await MOD[kind](code, { pid: pidOf(), target });
    if (S.code !== code) return { ok: false };
    if (!r.ok) { const error = r.error || 'That did not work.'; toast(error); return { ok: false, error }; }
    if (r.party) { S.party = r.party; S.sig = ''; }
    toast(MOD_DONE[kind], 2000); emit();
    return { ok: true };
  }

  // ---- presence, friends, invites
  async function sendPresence() {
    if (!api.token) return;
    lastPresence = Date.now();
    await api.presence(UI.share && S.code ? S.code : null);
  }
  async function loadFriends() {
    lastFriends = Date.now();
    if (!api.token) { if (F.loaded || F.list.length) { Object.assign(F, { list: [], incoming: [], outgoing: [], invites: [], loaded: false, sig: '' }); emit(); } return; }
    const r = await api.friends();
    if (!r.ok) { if (r.status === 401) { F.loaded = false; emit(); } return; }
    const data = { list: r.friends || [], incoming: r.incoming || [], outgoing: r.outgoing || [], invites: r.invites || [] };
    for (const i of data.invites) { // a toast the first time each invite is seen
      const k = `${i.from}|${i.code}|${i.t}`;
      if (!UI.seen.has(k)) { UI.seen.add(k); toast(`@${i.from} invited you to party ${i.code}`, 4200); }
    }
    F.loaded = true;
    const sig = JSON.stringify(data);
    if (sig !== F.sig) { Object.assign(F, data, { sig }); emit(); }
  }
  async function friendAction(kind, user) {
    const fn = { request: api.friendRequest, accept: api.friendAccept, decline: api.friendDecline, remove: api.friendRemove }[kind];
    if (!fn || !user) return { ok: false };
    if (kind === 'request') UI.draftFriend = '';
    const r = await busyRun('f:' + kind + user, () => fn.call(api, user));
    if (r.busy) return r;
    if (!r.ok) { toast(r.error || 'That did not work.'); return { ok: false, error: r.error }; }
    if (kind === 'request') toast(r.state === 'friends' ? `You and @${user} are friends` : `Request sent to @${user}`, 2200);
    if (kind === 'remove') toast(`Removed @${user}`, 1800);
    await loadFriends();
    return { ok: true, state: r.state };
  }
  async function invite(user) {
    if (!S.code) { toast('Join or create a party first.'); return { ok: false }; }
    const r = await api.friendInvite(user, S.code);
    if (!r.ok) { toast(r.error || 'Could not send the invite.'); return { ok: false, error: r.error }; }
    UI.invited[user] = Date.now(); toast(`Invite sent to @${user}`, 2000); render();
    return { ok: true };
  }
  async function joinCode(code) { const r = await join(code); if (r.ok) setOpen(true, { focus: false }); return r; }

  // ---- loop
  function schedule() {
    clearTimeout(timer); timer = null;
    timer = setTimeout(tick, document.hidden ? 6000 : (S.code || UI.open ? 1500 : 5000));
  }
  function soon() { clearTimeout(timer); timer = setTimeout(tick, 30); }
  async function tick() {
    timer = null;
    if (ticking) { schedule(); return; }
    ticking = true;
    try {
      const now = Date.now(), jobs = [];
      if (S.code) jobs.push(pollParty());
      if (api.token) {
        if (now - lastPresence >= 30000) jobs.push(sendPresence());
        if (now - lastFriends >= (UI.open && UI.tab === 'friends' ? 6000 : 30000)) jobs.push(loadFriends());
      }
      await Promise.all(jobs);
    } catch (e) { console.error(e); }
    finally { ticking = false; schedule(); }
    render();
  }

  // ---- rendering
  function partyHtml() {
    if (!S.code) {
      return `<div class="dk-card">
          <div class="dk-h">Host a party</div>
          <div class="dk-modes" role="group" aria-label="Format">${MODES.map(([m, l]) => `<button type="button" class="dk-chip ${UI.mode === m ? 'on' : ''}" data-dk="mode" data-m="${m}" aria-pressed="${UI.mode === m}">${l}</button>`).join('')}</div>
          <button type="button" class="dk-btn primary wide" data-dk="create">Create party</button>
        </div>
        <form class="dk-card" data-dk="joinform">
          <div class="dk-h">Join with a code</div>
          <div class="dk-row"><input id="dk-code" class="dk-input code" maxlength="5" placeholder="ABCDE" autocomplete="off" spellcheck="false" autocapitalize="characters" aria-label="Party code"><button type="submit" class="dk-btn">Join</button></div>
        </form>
        <p class="dk-note">Race live with friends on the same track. Create a party or join one with its code.</p>`;
    }
    const p = S.party, m = me();
    if (!p) return `<div class="dk-card"><div class="dk-h">Reconnecting…</div><p class="dk-note">Party ${esc(S.code)}</p><div class="dk-row"><span class="grow"></span><button type="button" class="dk-btn danger" data-dk="leave">Leave</button></div></div>`;
    const host = !!m?.host, team = p.settings.mode !== 'ffa', lobby = p.status === 'lobby';
    const rows = p.players.map((x) => {
      const paint = (PAINT_BY_ID[x.color] || PAINTS[0]).color;
      const stat = !lobby ? (x.result ? (x.result.finished ? 'Finished' : 'DNF') : 'Racing') : (x.ready ? 'Ready' : 'Not ready');
      const tm = team ? `<span class="dk-tm t${x.team}">${x.team ? 'Red' : 'Blue'}</span>` : '';
      let ctl = '';
      if (host && !x.me) {
        ctl = `<button type="button" data-dk="promote" data-id="${x.id}" title="Make host">Host</button>`;
        if (lobby) ctl += `<button type="button" data-dk="kick" data-id="${x.id}" title="Remove from the party">Kick</button><button type="button" class="${UI.confirm === 'ban:' + x.id ? 'warn' : ''}" data-dk="ban" data-id="${x.id}" title="Remove and block from rejoining">${UI.confirm === 'ban:' + x.id ? 'Sure?' : 'Ban'}</button>`;
      }
      return `<li class="dk-mem ${x.me ? 'me' : ''}"><span class="dk-av" style="background:${paint}" aria-hidden="true">${esc((x.name || '?')[0].toUpperCase())}</span><span class="dk-nm">${x.host ? ICON.crown : ''}${esc(x.name)}${x.me ? ' <em>you</em>' : ''}</span>${tm}<span class="dk-st ${x.ready && lobby ? 'on' : ''}">${stat}</span>${ctl ? `<span class="dk-ctl">${ctl}</span>` : ''}</li>`;
    }).join('');
    const banned = host && p.banned?.length ? `<div class="dk-bans"><div class="dk-lbl">Banned (${p.banned.length})</div>${p.banned.map((id, i) => `<div class="dk-mem"><span class="dk-nm">Player ${i + 1}</span><span class="dk-ctl"><button type="button" data-dk="unban" data-id="${id}">Unban</button></span></div>`).join('')}</div>` : '';
    const teams = team && m && lobby ? `<div class="dk-row"><span class="dk-lbl">Team</span>${[0, 1].map((t) => `<button type="button" class="dk-chip ${m.team === t ? 'on' : ''}" data-dk="team" data-t="${t}" aria-pressed="${m.team === t}">${t ? 'Red' : 'Blue'}</button>`).join('')}</div>` : '';
    const ready = lobby && m ? `<button type="button" class="dk-btn ${m.ready ? '' : 'primary'}" data-dk="ready">${m.ready ? 'Not ready' : 'Ready up'}</button>` : '';
    const start = host && lobby ? `<button type="button" class="dk-btn primary" data-dk="start">Start race</button>` : '';
    const status = lobby ? 'In lobby' : p.status === 'racing' ? 'Race on' : 'Race finished';
    return `<div class="dk-card">
        <div class="dk-codebox"><div><span class="dk-lbl">Party code</span><b class="dk-code-big">${esc(S.code)}</b></div><button type="button" class="dk-btn sm" data-dk="copy">Copy invite</button></div>
        <div class="dk-meta">${p.settings.mode === 'ffa' ? 'Free-for-all' : esc(p.settings.mode)} · ${p.players.length}/${p.cap} · ${status}${p.settings.fill ? ' · AI fills the grid' : ''}</div>
        <ul class="dk-mems">${rows}</ul>
        ${banned}${teams}
        <div class="dk-row wrap">${ready}${start}<button type="button" class="dk-btn" data-dk="open">Race settings</button><span class="grow"></span><button type="button" class="dk-btn danger" data-dk="leave">Leave</button></div>
        <label class="dk-check"><input type="checkbox" data-dk="share" ${UI.share ? 'checked' : ''}> Let friends join from their list</label>
        ${S.offline ? '<p class="dk-note warn">Connection is flaky. Retrying…</p>' : ''}
      </div>`;
  }
  function friendsHtml() {
    if (!api.token) return `<div class="dk-card"><div class="dk-h">Friends</div><p class="dk-note">Log in to add friends. Guests can still race with a party code.</p><div class="dk-row"><button type="button" class="dk-btn primary" data-dk="signin">Log in</button></div></div>`;
    const inv = F.invites.map((i) => `<div class="dk-mem"><span class="dk-nm">@${esc(i.from)} <small>party ${esc(i.code)}</small></span><span class="dk-ctl"><button type="button" class="primary" data-dk="joinfriend" data-code="${esc(i.code)}">Join</button><button type="button" data-dk="dismiss" data-code="${esc(i.code)}" data-user="${esc(i.from)}" aria-label="Dismiss invite">×</button></span></div>`).join('');
    const inc = F.incoming.map((u) => `<div class="dk-mem"><span class="dk-nm">@${esc(u)}</span><span class="dk-ctl"><button type="button" class="primary" data-dk="accept" data-user="${esc(u)}">Accept</button><button type="button" data-dk="decline" data-user="${esc(u)}">Decline</button></span></div>`).join('');
    const out = F.outgoing.map((u) => `<div class="dk-mem"><span class="dk-nm">@${esc(u)} <small>pending</small></span><span class="dk-ctl"><button type="button" data-dk="remove" data-user="${esc(u)}">Cancel</button></span></div>`).join('');
    const rows = F.list.map((f) => {
      const invited = UI.invited[f.user] && Date.now() - UI.invited[f.user] < 120000;
      const join = f.party && f.party !== S.code ? `<button type="button" class="primary" data-dk="joinfriend" data-code="${esc(f.party)}">Join</button>` : '';
      const invite = S.code && f.party !== S.code ? (invited ? '<small class="dk-sent">Invited</small>' : `<button type="button" data-dk="invite" data-user="${esc(f.user)}">Invite</button>`) : '';
      return `<div class="dk-mem"><span class="dk-dot ${f.online ? 'on' : ''}" title="${f.online ? 'Online' : 'Offline'}" aria-label="${f.online ? 'online' : 'offline'}"></span><span class="dk-nm">@${esc(f.user)}${f.party ? ' <small class="dk-sent">in a party</small>' : ''}</span><span class="dk-ctl">${join}${invite}<button type="button" data-dk="remove" data-user="${esc(f.user)}" aria-label="Remove @${esc(f.user)}">Remove</button></span></div>`;
    }).join('');
    const list = !F.loaded ? '<p class="dk-note">Loading…</p>' : (rows || '<p class="dk-note">No friends yet. Add someone by username.</p>');
    return `<form class="dk-card" data-dk="addform"><div class="dk-h">Add a friend</div><div class="dk-row"><input id="dk-friend" class="dk-input" maxlength="16" placeholder="Username" autocomplete="off" spellcheck="false" autocapitalize="off" aria-label="Username"><button type="submit" class="dk-btn primary">Add</button></div></form>
      ${inv ? `<div class="dk-card"><div class="dk-h">Party invites</div>${inv}</div>` : ''}
      ${inc ? `<div class="dk-card"><div class="dk-h">Requests</div>${inc}</div>` : ''}
      <div class="dk-card"><div class="dk-h">Friends <small>${F.list.filter((f) => f.online).length} online</small></div>${list}${out}</div>`;
  }
  function panelHtml() {
    const invN = F.invites.length, t = UI.tab;
    return `<header class="dk-head"><div class="dk-tabs" role="tablist" aria-label="Party dock">
        <button type="button" role="tab" aria-selected="${t === 'party'}" class="${t === 'party' ? 'on' : ''}" data-dk="tab" data-tab="party">Party</button>
        <button type="button" role="tab" aria-selected="${t === 'friends'}" class="${t === 'friends' ? 'on' : ''}" data-dk="tab" data-tab="friends">Friends${invN ? ` <i>${invN}</i>` : ''}</button>
      </div><button type="button" class="dk-x" data-dk="close" aria-label="Collapse party dock">${ICON.close}</button></header>
      <div class="dk-body">${t === 'friends' ? friendsHtml() : partyHtml()}</div>`;
  }
  const fkey = (a) => (a.id ? '#' + a.id : a.dataset && a.dataset.dk ? [a.dataset.dk, a.dataset.id, a.dataset.user, a.dataset.t, a.dataset.m, a.dataset.tab, a.dataset.code].join('|') : null);
  function render() {
    const race = !!app.raceCtl;
    el.dataset.mode = race ? 'race' : 'menu';
    el.dataset.open = UI.open ? '1' : '0';
    el.hidden = race && !S.code; // during a race the dock only shows a member-count chip, and only while in a party
    const count = S.party ? S.party.players.length : 0;
    const pHtml = S.code
      ? `${ICON.party}<b>${S.party ? count : '…'}</b>${F.invites.length ? '<i class="dk-badge" aria-hidden="true"></i>' : ''}`
      : `${ICON.party}<span>Party</span>${F.invites.length ? '<i class="dk-badge" aria-hidden="true"></i>' : ''}`;
    if (pHtml !== lastPill) { lastPill = pHtml; pill.innerHTML = pHtml; }
    pill.setAttribute('aria-expanded', String(UI.open && !race));
    pill.setAttribute('aria-label', S.code ? `Party ${S.code}, ${count} player${count === 1 ? '' : 's'}` : 'Party and friends');
    const show = UI.open && !race;
    panel.hidden = !show;
    if (!show) return;
    const html = panelHtml();
    if (html === lastPanel) return;
    lastPanel = html;
    const a = document.activeElement, had = a && panel.contains(a) ? { key: fkey(a), pos: a.selectionStart ?? null } : null;
    panel.innerHTML = html;
    const c = panel.querySelector('#dk-code'); if (c) c.value = UI.draftCode;
    const f = panel.querySelector('#dk-friend'); if (f) f.value = UI.draftFriend;
    if (had && had.key) {
      let n = null;
      if (had.key[0] === '#') n = panel.querySelector(had.key);
      else for (const x of panel.querySelectorAll('[data-dk]')) if (fkey(x) === had.key) { n = x; break; }
      if (n) { n.focus({ preventScroll: true }); if (had.pos != null && n.setSelectionRange) n.setSelectionRange(had.pos, had.pos); }
    }
  }
  function setOpen(v, { focus = true } = {}) {
    UI.open = !!v; LS.set(DOCK_KEY, { open: UI.open, share: UI.share });
    if (UI.open) { if (UI.tab === 'friends') loadFriends(); soon(); }
    render();
    if (UI.open && focus && !app.raceCtl) panel.querySelector('.dk-tabs button, .dk-body button, .dk-body input')?.focus({ preventScroll: true });
  }
  function copyInvite() {
    if (!S.code) return;
    const text = `Join my GrandKarts party: ${S.code}  ${location.origin}/?party=${S.code}`;
    const fail = () => toast(`Code ${S.code}. Copy it by hand.`, 3000);
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => toast('Invite copied', 1400), fail);
    else fail();
  }

  // ---- events
  el.addEventListener('click', (e) => {
    if (e.target.closest('#dk-pill')) { setOpen(!UI.open); return; }
    const t = e.target.closest('[data-dk]');
    if (!t || t.tagName === 'INPUT') return;
    const a = t.dataset.dk, id = t.dataset.id, user = t.dataset.user, code = t.dataset.code;
    app.audio?.sfx?.('ui');
    switch (a) {
      case 'close': setOpen(false); pill.focus({ preventScroll: true }); break;
      case 'tab': UI.tab = t.dataset.tab; if (UI.tab === 'friends') loadFriends(); emit(); break;
      case 'mode': UI.mode = t.dataset.m; emit(); break;
      case 'create': create(UI.mode); break;
      case 'copy': copyInvite(); break;
      case 'open': UI.open = false; LS.set(DOCK_KEY, { open: false, share: UI.share }); render(); app.screenParty?.(S.code); break;
      case 'leave': leave(); break;
      case 'ready': update({ ready: !me()?.ready }); break;
      case 'team': update({ team: +t.dataset.t }); break;
      case 'start': start(); break;
      case 'kick': moderate('kick', id); break;
      case 'promote': moderate('promote', id); break;
      case 'unban': moderate('unban', id); break;
      case 'ban':
        if (UI.confirm === 'ban:' + id) { UI.confirm = null; clearTimeout(confirmTimer); moderate('ban', id); }
        else { UI.confirm = 'ban:' + id; clearTimeout(confirmTimer); confirmTimer = setTimeout(() => { UI.confirm = null; render(); }, 4000); render(); }
        break;
      case 'signin': setOpen(false, { focus: false }); app.screenTitle?.(); break;
      case 'accept': friendAction('accept', user); break;
      case 'decline': friendAction('decline', user); break;
      case 'remove': friendAction('remove', user); break;
      case 'invite': invite(user); break;
      case 'joinfriend': joinCode(code); break;
      case 'dismiss': F.invites = F.invites.filter((i) => !(i.code === code && i.from === user)); emit(); break;
      default: break;
    }
  });
  el.addEventListener('change', (e) => {
    if (e.target.dataset && e.target.dataset.dk === 'share') { UI.share = e.target.checked; LS.set(DOCK_KEY, { open: UI.open, share: UI.share }); sendPresence(); }
  });
  el.addEventListener('input', (e) => {
    if (e.target.id === 'dk-code') { UI.draftCode = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); if (e.target.value !== UI.draftCode) e.target.value = UI.draftCode; }
    if (e.target.id === 'dk-friend') UI.draftFriend = e.target.value;
  });
  el.addEventListener('submit', (e) => {
    const f = e.target; e.preventDefault();
    if (f.dataset.dk === 'joinform') join(f.querySelector('#dk-code')?.value);
    if (f.dataset.dk === 'addform') { const v = String(f.querySelector('#dk-friend')?.value || '').trim().toLowerCase(); UI.draftFriend = ''; if (v) friendAction('request', v); }
  });
  document.addEventListener('pointerdown', (e) => { if (UI.open && !el.contains(e.target)) setOpen(false); }, true);   // tap outside closes the panel
  el.addEventListener('keydown', (e) => { // Escape closes the panel without also firing the game's back/pause action
    if (e.code === 'Escape' && UI.open && el.contains(document.activeElement)) { e.stopPropagation(); setOpen(false); pill.focus({ preventScroll: true }); }
  });
  addEventListener('keydown', (e) => { // P toggles the dock (not during a race, not while typing)
    if (e.code !== 'KeyP' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || app.raceCtl) return;
    if (/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || '')) return;
    setOpen(!UI.open);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(); });

  // ---- public API for the screens
  const party = {
    get state() { return { code: S.code, party: S.party, me: me(), isHost: !!me()?.host, pid: pidOf(), resuming: S.resuming }; },
    get friends() { return { loggedIn: !!api.token, friends: F.list, incoming: F.incoming, outgoing: F.outgoing, invites: F.invites }; },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    create, join, leave, update, start, refresh: pollParty,
    kick: (id) => moderate('kick', id), ban: (id) => moderate('ban', id), unban: (id) => moderate('unban', id), promote: (id) => moderate('promote', id),
    friendAction, invite, loadFriends,
    expand(tab) { if (tab) UI.tab = tab; setOpen(true, { focus: false }); },
    collapse() { setOpen(false, { focus: false }); },
    setShare(v) { UI.share = !!v; LS.set(DOCK_KEY, { open: UI.open, share: UI.share }); sendPresence(); render(); },
  };
  app.party = party;

  render();
  schedule();
  if (S.code) soon();
  return party;
}
