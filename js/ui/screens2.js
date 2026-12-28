// Second screen module: redesigned main menu, daily challenges, team battles and party (code) lobbies.
import { $, $$, esc } from './helpers.js';
import { ICON } from './icons.js';
import { store } from '../store.js';
import { api } from '../api.js';
import { PAINT_BY_ID, PAINTS } from '../core/vehicles.js';
import { RACE_TRACKS } from '../core/tracks.js';
import { classFor } from '../core/skill.js';
import { rollQuests, claimQuest, levelFromXp, dailyBonus, localDay } from '../core/economy.js';
import { trackThumb, trackIcon } from './thumbs.js';
import { totalStars, maxStars } from '../core/career.js';

const I = (d) => `<svg viewBox="0 0 48 48" aria-hidden="true">${d}</svg>`;
const ST = 'fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"';
export const ICON2 = {
  coin: I(`<circle cx="24" cy="24" r="17" fill="#ffc23a" stroke="#b97a00" stroke-width="3"/><circle cx="24" cy="24" r="11" fill="none" stroke="#b97a00" stroke-width="2.4"/><path d="M24 15v18M19 20h8a3 3 0 0 1 0 6h-6a3 3 0 0 0 0 6h8" fill="none" stroke="#b97a00" stroke-width="2.6" stroke-linecap="round"/>`),
  team: I(`<circle cx="16" cy="16" r="6" ${ST}/><circle cx="34" cy="16" r="6" ${ST}/><path d="M4 40c0-8 5-12 12-12s12 4 12 12M26 30c2-1.5 4-2 8-2 7 0 10 4 10 12" ${ST}/>`),
  party: I(`<path d="M8 16h32v20H8zM8 22h32M18 16v-5h12v5" ${ST}/><path d="M20 30h8" ${ST}/>`),
  shop: I(`<path d="M6 18l4-10h28l4 10zM8 18v22h32V18M20 40V28h8v12" ${ST}/>`),
  quest: I(`<path d="M12 6h24v36l-12-8-12 8z" ${ST}/><path d="M18 18l4 4 8-8" ${ST}/>`),
  car: I(`<path d="M5 30l3-9 7-5h18l6 5 4 3v6zM9 36a4 4 0 1 0 8 0M31 36a4 4 0 1 0 8 0" ${ST}/>`),
  link: I(`<path d="M20 28l8-8M17 22l-4 4a6 6 0 0 0 9 9l4-4M31 26l4-4a6 6 0 0 0-9-9l-4 4" ${ST}/>`),
};
const W_OPTS = [['auto', 'Auto'], ['clear', 'Clear'], ['rain', 'Rain'], ['storm', 'Storm'], ['snow', 'Snow'], ['fog', 'Fog']];
const MODES = { '1v1': 1, '2v2': 2, '3v3': 3 };
const pid = () => { try { let v = localStorage.getItem('slipstream.pid'); if (!v) { v = Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join(''); localStorage.setItem('slipstream.pid', v); } return v; } catch { return 'guest' + Math.floor(Math.random() * 1e9).toString(36); } };

export const screens2 = {
  // ---------------------------------------------------------------- main menu (v3)
  screenMenu() {
    this.setBack(null);
    let p = store.profile; this.demo();
    // daily bonus + quests for today
    const bonus = dailyBonus(p, localDay());
    if (bonus.ok) { store.update(bonus.patch); p = store.profile; setTimeout(() => this.coach.toast(`Daily bonus +${bonus.bonus} coins · ${bonus.streak}-day streak`, 2800), 700); }
    const q = rollQuests(p, localDay()), claimable = q.list.filter((x) => x.done && !x.claimed).length;
    const lv = levelFromXp(p.xp || 0), cls = classFor(p.rating), paint = PAINT_BY_ID[p.color] || PAINTS[0];
    const item = (act, icon, title, sub, cls2 = '') => `<button class="mi ${cls2}" data-act="${act}"><span class="mi-ic">${icon}</span><span class="mi-tx"><b>${title}</b><small>${sub}</small></span><i class="mi-arrow"></i></button>`;
    const mode = (act, icon, title) => `<button class="md" data-act="${act}"><span>${icon}</span><b>${title}</b></button>`;
    const el = this.show(`<div class="screen shade menu4">
      <header class="m-top">
        <div class="logo">${document.querySelector('.boot-logo')?.innerHTML || ''}<div>GrandKarts<small>RACING</small></div></div>
        <span class="grow"></span>
        <div class="chip3 coins" title="Coins">${ICON2.coin}<b>${(p.coins ?? 0).toLocaleString()}</b></div>
        <button class="chip3 lvl" data-act="quests" title="Daily challenges"><span class="lv">LV <b>${lv.level}</b></span><span class="xbar"><i style="width:${Math.round(lv.frac * 100)}%"></i></span>${claimable ? `<em>${claimable}</em>` : ''}</button>
        <button class="chip3 me" data-act="settings"><span class="av" style="background:${paint.color}">${esc((p.name || 'D')[0].toUpperCase())}</span><span><b>${esc(p.name)}</b><small style="color:${cls.color}">${cls.name}</small></span></button>
      </header>
      <main class="m4">
        <nav class="m4-main">
          <button class="play" data-act="quick"><span class="pl-ic">${ICON.flag}</span><span class="pl-tx"><b>Quick Race</b><small>Pick a track · 8 racers · rivals that match your pace</small></span></button>
          ${item('career', ICON.trophy, 'Career', `The Circuit · ★ ${totalStars(p.career)}/${maxStars()}`)}
          ${item('party', ICON2.party, 'Party Race', 'Race friends online with a code')}
          ${item('garage', ICON2.shop, 'Garage', 'Cars · paint · liveries')}
          <div class="m4-modes"><span class="m4-h">More modes</span>
            ${mode('combat', ICON.flag, 'Game Modes')}${mode('elim', ICON.flag, 'Elimination')}${mode('team', ICON2.team, 'Team Battle')}${mode('gp', ICON.trophy, 'Grand Prix')}${mode('time', ICON.clock, 'Time Trial')}
          </div>
        </nav>
        <aside class="m4-side">
          <button class="sd ${claimable ? 'ping' : ''}" data-act="quests">${ICON2.quest}<span><b>Daily challenges</b><small>${claimable ? `${claimable} reward${claimable > 1 ? 's' : ''} ready` : 'Earn coins every day'}</small></span></button>
          <button class="sd" data-act="ach">${ICON.trophy}<span><b>Achievements</b><small>${Object.keys(p.ach || {}).length} earned</small></span></button>
          <button class="sd" data-act="records">${ICON.board}<span><b>Records</b><small>Leaderboards &amp; bests</small></span></button>
        </aside>
      </main>
      <footer class="m-foot"><button class="btn sm ghost" data-act="help">${ICON.help} How to play</button><button class="btn sm ghost" data-act="settings">${ICON.gear} Settings</button><span class="grow"></span>${store.signedIn ? '<button class="btn sm ghost" data-act="logout">Sign out</button>' : '<button class="btn sm ghost" data-act="signup">Create account to save online</button>'}</footer>
    </div>`);
    this.audio.startMusicOnce('menu');
    this.bind(el, { combat: () => this.screenCombat(), career: () => this.screenCareer(), elim: () => this.screenSetup('elim'), ach: () => this.screenAchievements(), quick: () => this.screenSetup('quick'), team: () => this.screenSetup('team'), party: () => this.screenParty(), gp: () => this.screenSetup('gp'), time: () => this.screenSetup('time'), garage: () => this.screenGarage(), quests: () => this.screenQuests(), records: () => this.screenRecords(), help: () => this.screenHelp(), settings: () => this.screenSettings(),
      logout: async () => { await store.logout(); this.screenTitle(); }, signup: () => this.screenTitle() });
    $('.play', el)?.focus({ preventScroll: true });
  },

  // ---------------------------------------------------------------- daily challenges
  screenQuests() {
    this.setBack(() => this.screenMenu()); this.demoOff?.();
    const draw = () => {
      const p = store.profile, q = rollQuests(p, localDay()), lv = levelFromXp(p.xp || 0);
      const rows = q.list.map((x) => {
        const pct = Math.min(100, Math.round((x.progress / x.goal) * 100));
        return `<div class="qrow ${x.done ? 'done' : ''}"><div class="q-i">${x.done ? ICON.flag : ICON2.quest}</div><div class="q-m"><b>${esc(x.desc)}</b><div class="qbar"><i style="width:${pct}%"></i></div><small>${x.progress}/${x.goal}</small></div>
          ${x.claimed ? '<span class="q-ok">Claimed</span>' : x.done ? `<button class="btn primary sm" data-claim="${x.id}">+${x.reward} ${ICON2.coin}</button>` : `<span class="q-rw">+${x.reward} ${ICON2.coin}</span>`}</div>`;
      }).join('');
      return `<div class="top"><button class="back" data-act="back">${ICON.back}</button><div><h2>Daily challenges</h2><div class="dim small">New ones every day. Streak: <b>${p.questStreak || 1}</b> day${(p.questStreak || 1) > 1 ? 's' : ''} · login bonus grows up to 250 coins.</div></div><span class="grow"></span><div class="chip3 coins">${ICON2.coin}<b>${(p.coins || 0).toLocaleString()}</b></div></div>
        <div class="panel pad" style="margin:14px 0"><div class="row"><b style="font:700 20px var(--disp)">Level ${lv.level}</b><span class="grow"></span><span class="tiny dim">${lv.into} / ${lv.need} XP</span></div><div class="qbar big"><i style="width:${Math.round(lv.frac * 100)}%"></i></div></div>
        <div class="qlist">${rows}</div>
        <div class="panel pad tiny dim" style="margin-top:14px">Earn coins by finishing races (more for podiums and wins), drifting, clean laps and team victories. Spend them in the Garage.</div>`;
    };
    const el = this.show(`<div class="screen shade-full" id="qs">${draw()}</div>`);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-claim]');
      if (b) { const r = claimQuest(store.profile, b.dataset.claim); if (r.ok) { store.update(r.patch); this.audio.sfx('pickup'); this.coach.toast(`+${r.reward} coins`, 1200); $('#qs', el).innerHTML = draw(); } return; }
      if (e.target.closest('[data-act=back]')) this.screenMenu();
    });
  },

  // ---------------------------------------------------------------- party race page
  // A view on the dock's shared party session (js/ui/dock.js). It never polls on its own: it re-renders on P.on().
  screenParty(code) {
    this.setBack(() => this.screenMenu()); this.demoOff?.();
    const P = this.party;
    const page = (html) => {
      const el = this.show(`<div class="screen shade-full"><div class="top"><button class="back" data-act="back">${ICON.back}</button><div><h2>Party race</h2><div class="dim small">Friends join with a code and race <b>live</b> on the same track: you see each other’s karts, with the same weather and start. Results are ranked in the lobby.</div></div></div>${html}</div>`);
      el.addEventListener('click', (e) => { if (e.target.closest('[data-act=back]')) this.screenMenu(); });
      return el;
    };
    if (!P) return page('<div class="panel pad">Party features are still loading. Try again in a moment.</div>');
    // the dock stays a pill here: an open panel would cover the race settings on a 720p screen
    return this.partyEnter(P, code, page);
  },
  async partyEnter(P, code, page) {
    if (code && P.state.code !== code) {
      const r = await P.join(code);
      if (!r.ok) return page(`<div class="party-start"><div class="panel pad col"><h3>Could not join</h3><div class="err" role="alert">${esc(r.error || 'Could not join.')}</div><div class="tiny dim">Use the Back arrow, then try another code.</div></div></div>`);
    }
    if (!P.state.code) { // not in a party: host or join one
      const el = page(`<div class="party-start"><div class="panel pad col"><h3>Host a party</h3><div class="dim small">Pick the format; you choose the track in the lobby.</div>
        <div class="opts" id="pm">${['ffa', '1v1', '2v2', '3v3'].map((m) => `<button class="opt ${m === 'ffa' ? 'on' : ''}" data-m="${m}">${m === 'ffa' ? 'Free-for-all' : m}</button>`).join('')}</div>
        <button class="btn primary wide" id="mk">Create party</button><div class="err" id="e1"></div></div>
        <div class="panel pad col"><h3>Join with a code</h3><input class="inp code" id="cd" maxlength="5" placeholder="ABCDE" spellcheck="false" autocapitalize="characters"><button class="btn wide" id="jn">Join</button><div class="err" id="e2"></div></div></div>`);
      let mode = 'ffa';
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (!b) return; mode = b.dataset.m; el.querySelectorAll('#pm .opt').forEach((x) => x.classList.toggle('on', x === b)); this.audio.sfx('ui'); });
      el.querySelector('#mk').onclick = async () => { const r = await P.create(mode); if (r.ok) this.screenParty(); else el.querySelector('#e1').textContent = r.error || 'Could not create a party.'; };
      el.querySelector('#jn').onclick = async () => { const r = await P.join(el.querySelector('#cd').value); if (r.ok) this.screenParty(); else el.querySelector('#e2').textContent = r.error || 'Could not join.'; };
      return el;
    }
    // lobby for the party I am in
    const el = page('<div id="lobby"></div>');
    let off = null, confirmId = null, confirmT = null;
    const err = (m) => { const n = el.querySelector('#pe'); if (n) n.textContent = m || ''; };
    const render = () => {
      if (!el.isConnected) { off?.(); return; } // the page was replaced: stop listening
      const st = P.state, lob = el.querySelector('#lobby');
      if (!st.code) { off?.(); this.screenParty(); return; } // left: back to the join/host choice
      if (!st.party) { lob.innerHTML = '<div class="dim" style="padding:30px">Connecting…</div>'; return; }
      const party = st.party, s = party.settings, host = st.isHost, m = st.me, team = s.mode !== 'ffa', lobby = party.status === 'lobby';
      const pl = party.players.map((x) => {
        const c = (PAINT_BY_ID[x.color] || PAINTS[0]).color, place = party.ranking.find((r) => r.id === x.id)?.place;
        let mod = '';
        if (host && !x.me) {
          mod = `<span class="pmod"><button class="btn sm ghost" data-mod="promote" data-id="${x.id}">Make host</button>`;
          if (lobby) mod += `<button class="btn sm ghost" data-mod="kick" data-id="${x.id}">Kick</button><button class="btn sm ghost ${confirmId === x.id ? 'danger' : ''}" data-mod="ban" data-id="${x.id}">${confirmId === x.id ? 'Confirm ban' : 'Ban'}</button>`;
          mod += '</span>';
        }
        return `<div class="prow ${x.me ? 'me' : ''} ${team ? 't' + x.team : ''}"><span class="av" style="background:${c}">${esc((x.name || '?')[0].toUpperCase())}</span><b>${esc(x.name)}</b>${x.host ? '<em>HOST</em>' : ''}${team ? `<small>${x.team ? 'Red' : 'Blue'} team</small>` : ''}${lobby && x.ready ? '<small>ready</small>' : ''}<span class="grow"></span>${x.result ? `<span class="pres">${x.result.finished ? '#' + (place || '?') : 'DNF'} · ${x.result.time ? x.result.time.toFixed(2) + 's' : ''}</span>` : ''}${mod}</div>`;
      }).join('');
      const rank = !lobby && party.ranking?.length ? `<div class="panel pad"><h3>Results</h3>${party.ranking.map((r) => `<div class="prow"><b>#${r.place || '–'}</b><span>${esc(r.name)}</span><span class="grow"></span><span>${r.finished ? r.time.toFixed(2) + 's' : 'DNF'}</span></div>`).join('')}${party.teams ? `<div class="tiny" style="margin-top:8px">Team points — Blue ${party.teams.points[0]} · Red ${party.teams.points[1]} ${party.teams.winner != null ? '· Winner: ' + (party.teams.winner ? 'Red' : 'Blue') : ''}</div>` : ''}</div>` : '';
      const teamBtns = team && m && lobby ? `<div class="row">${[0, 1].map((t) => `<button class="opt ${m.team === t ? 'on' : ''}" data-team="${t}">${t ? 'Red' : 'Blue'} team</button>`).join('')}</div>` : '';
      lob.innerHTML = `<div class="lobby-grid"><div class="panel pad col">
          <div class="row"><div><div class="tiny dim">PARTY CODE</div><div class="bigcode" title="Party code">${esc(st.code)}</div></div><span class="grow"></span><button class="btn sm ghost" id="cp">${ICON2.link} Copy invite</button></div>
          <div class="tiny dim">Mode: <b>${s.mode === 'ffa' ? 'Free-for-all' : esc(s.mode)}</b> · ${party.players.length}/${party.cap} players${s.fill ? ' · AI fills empty grid spots' : ''}</div>
          <div class="plist">${pl}</div>${rank}${teamBtns}
          <div class="row wrap">${lobby && m ? `<button class="btn ${m.ready ? '' : 'primary'}" id="rd">${m.ready ? 'Not ready' : 'Ready up'}</button>` : ''}<span class="grow"></span><button class="btn sm ghost" id="lv">Leave party</button></div>
          <div class="tiny dim">The dock (bottom corner) shows the same party from any screen.</div>
        </div>
        <div class="panel pad col"><h3>Race settings</h3>
          <div class="lbl">MAP${host ? '' : ' <small>host picks</small>'}</div>
          <div class="maplist">${RACE_TRACKS.map((t) => `<button class="mrow ${s.track === t.id ? 'sel' : ''}" data-tr="${t.id}" ${host && lobby ? '' : 'disabled'}>${trackIcon(t.id, 40)}<span class="mn"><b>${esc(t.name)}</b><small>${esc(t.theme)}</small></span></button>`).join('')}</div>
          <div class="lbl">WEATHER</div>
          <div class="opts">${W_OPTS.map(([k, l]) => `<button class="opt ${s.weather === k || (k === 'auto' && s.weather === 'default') ? 'on' : ''}" data-wx="${k}" ${host && lobby ? '' : 'disabled'}>${l}</button>`).join('')}</div>
          <div class="lbl">LAPS</div>
          <div class="opts">${[3, 5].map((n) => `<button class="opt ${s.laps === n ? 'on' : ''}" data-lp="${n}" ${host && lobby ? '' : 'disabled'}>${n} laps</button>`).join('')}</div>
          ${lobby ? (host ? '<button class="btn primary wide" id="st">Start race</button><div class="tiny dim">Everyone starts together after a short countdown.</div>' : '<div class="tiny dim">Waiting for the host to start…</div>') : `<div class="tiny dim">Status: ${esc(party.status)}</div>`}
          <div class="err" id="pe" role="alert"></div></div></div>`;
    };
    el.addEventListener('click', async (e) => {
      const st = P.state; if (!st.code) return;
      const hit = (sel) => e.target.closest(sel);
      const tr = hit('[data-tr]'), wx = hit('[data-wx]'), lp = hit('[data-lp]'), md = hit('[data-mod]'), tm = hit('[data-team]');
      if (tr || wx || lp) { if (!st.isHost) return; const r = await P.update(tr ? { track: tr.dataset.tr } : wx ? { weather: wx.dataset.wx } : { laps: +lp.dataset.lp }); if (!r.ok) err(r.error); return; }
      if (md) {
        const id = md.dataset.mod === 'ban' || md.dataset.mod === 'kick' || md.dataset.mod === 'promote' ? md.dataset.id : null; if (!id) return;
        if (md.dataset.mod === 'ban' && confirmId !== id) { confirmId = id; clearTimeout(confirmT); confirmT = setTimeout(() => { confirmId = null; render(); }, 4000); render(); return; }
        confirmId = null;
        const r = md.dataset.mod === 'kick' ? await P.kick(id) : md.dataset.mod === 'ban' ? await P.ban(id) : await P.promote(id);
        if (!r.ok) err(r.error); return;
      }
      if (tm) { const r = await P.update({ team: +tm.dataset.team }); if (!r.ok) err(r.error); return; }
      if (hit('#rd')) { const r = await P.update({ ready: !st.me?.ready }); if (!r.ok) err(r.error); return; }
      if (hit('#st')) { const r = await P.start(); if (!r.ok) err(r.error); return; }
      if (hit('#lv')) { await P.leave(); return; } // the listener sends the page back to the host/join choice
      if (hit('#cp')) {
        const text = `Join my GrandKarts party: ${st.code}  ${location.origin}/?party=${st.code}`;
        if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => this.coach.toast('Invite copied', 1000), () => this.coach.toast('Code: ' + st.code, 2000));
        else this.coach.toast('Code: ' + st.code, 2000);
      }
    });
    off = P.on(render);
    render();
    return el;
  },
};
