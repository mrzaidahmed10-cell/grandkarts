// Combat modes: mode picker + setup, and the combat results board.
import { $, $$, esc } from './helpers.js';
import { ICON } from './icons.js';
import { store } from '../store.js';
import { trackIcon } from './thumbs.js';
import { RACE_TRACKS, ARENA_TRACKS } from '../core/tracks.js';
import { DIFFICULTIES } from '../core/skill.js';
import { COMBAT_MODES, WEAPONS } from '../core/combat.js';

const back = `<button class="back" data-act="back" aria-label="Back">${ICON.back}</button>`;
const MODE_ICON = {
  dm: '<path d="M4 20 20 4M4 4l16 16M12 2v4M12 18v4M2 12h4M18 12h4"/>', tdm: '<circle cx="8" cy="9" r="3.2"/><circle cx="17" cy="9" r="3.2"/><path d="M2 20c0-4 3-6 6-6s6 2 6 6M12 20c0-3.5 2.5-5.5 5-5.5s5 2 5 5.5"/>',
  lms: '<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 018-2.8A4.5 4.5 0 0120 10c0 5.8-8 11-8 11z"/>', koth: '<path d="M3 18h18l-2-10-4.5 4L12 5l-2.5 7L5 8z"/>', gunrace: '<path d="M5 21V4M5 4h13l-3 4 3 4H5"/>',
};
const ic = (id) => `<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${MODE_ICON[id]}</svg>`;

export const screens4 = {
  screenCombat() {
    this.setBack(() => this.screenMenu()); this.demoOff?.();
    const o = this.copts ||= { mode: 'dm', track: 'crater', bots: 7, difficulty: 'auto', weather: 'auto' };
    const arena = ARENA_TRACKS, circuits = RACE_TRACKS;
    const draw = () => {
      const M = COMBAT_MODES[o.mode], list = M.race ? circuits : [...arena, ...circuits];
      if (!list.some((t) => t.id === o.track)) o.track = list[0].id;
      el.innerHTML = `<div class="top">${back}<div><h2>Game Modes</h2><div class="dim small">Roof-mounted weapons. Aim with the crosshair — mouse, right stick or touch drag.</div></div></div>
      <div class="cb-body">
        <div class="cb-modes">${Object.values(COMBAT_MODES).map((m) => `<button class="cb-mode ${o.mode === m.id ? 'on' : ''}" data-m="${m.id}">${ic(m.id)}<span><b>${m.name}</b><small>${m.tag}</small></span></button>`).join('')}</div>
        <div class="cb-main">
          <div class="cb-desc"><h3>${M.name}</h3><p>${M.desc}</p><div class="cb-meta">${M.race ? '3 laps' : M.target ? `First to ${M.target} ${M.unit === 'seconds' ? 'sec on the hill' : M.unit}` : `${M.lives} lives each`}${M.time ? ` · ${Math.round(M.time / 60)} min limit` : ''}</div></div>
          <div class="lbl">MAP ${M.race ? '<small>circuits only</small>' : ''}</div>
          <div class="maplist">${list.map((t) => `<button class="mrow ${o.track === t.id ? 'sel' : ''}" data-tr="${t.id}">${trackIcon(t.id, 40)}<span class="mn"><b>${esc(t.name)}</b><small>${t.arena ? 'arena' : esc(t.theme)}</small></span></button>`).join('')}</div>
          <div class="lbl">BOTS</div><div class="opts">${[3, 5, 7].map((n) => `<button class="opt ${o.bots === n ? 'on' : ''}" data-b="${n}">${n}</button>`).join('')}</div>
          <div class="lbl">BOT DIFFICULTY</div><div class="opts">${DIFFICULTIES.map((d) => `<button class="opt ${o.difficulty === d.id ? 'on' : ''}" data-d="${d.id}">${d.id === 'auto' ? 'Auto' : d.name}</button>`).join('')}</div><div class="dim small">${DIFFICULTIES.find((d) => d.id === o.difficulty).blurb}</div>
          <div class="lbl">ARSENAL <small>${WEAPONS.length} weapons · keys 1–9, then swap with next/prev</small></div>
          <div class="cb-weps">${WEAPONS.map((w, i) => `<div style="--c:${w.color}"><kbd>${i < 9 ? i + 1 : '+'}</kbd><b>${w.name}</b><em class="tier">${w.tier}</em><small>${w.desc}</small></div>`).join('')}</div>
        </div>
      </div>
      <div class="foot"><button class="btn big primary" id="go">Start ${M.name}</button></div>`;
      el.querySelector('[data-act=back]').onclick = () => this.screenMenu();
      el.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { o.mode = b.dataset.m; this.audio.sfx('ui-move'); draw(); }));
      el.querySelectorAll('[data-tr]').forEach((b) => (b.onclick = () => { o.track = b.dataset.tr; this.audio.sfx('ui-move'); draw(); }));
      el.querySelectorAll('[data-b]').forEach((b) => (b.onclick = () => { o.bots = +b.dataset.b; this.audio.sfx('ui-move'); draw(); }));
      el.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { o.difficulty = b.dataset.d; this.audio.sfx('ui-move'); draw(); }));
      el.querySelector('#go').onclick = () => { this.audio.sfx('ui-ok'); this.runCombat({ ...o }); };
      el.querySelector('#go').focus({ preventScroll: true });
    };
    const el = this.show('<div class="screen shade-full setup2 combat-setup"></div>').querySelector('.combat-setup') || this.root.querySelector('.combat-setup');
    draw();
  },

  screenCombatResults({ board, mode, summary, again }) {
    this.setBack(null);
    const me = board.find((r) => r.isPlayer), win = board[0] && board[0].isPlayer, M = COMBAT_MODES[mode];
    const team = M.teams ? (board[0].team === 0 ? 'RED' : 'BLUE') : null;
    const el = this.show(`<div class="screen shade-full cb-res"><div class="panel cb-panel">
      <div class="cb-h ${win || (M.teams && me && me.team === board[0].team) ? 'win' : 'lose'}">${M.teams ? (me && me.team === board[0].team ? 'VICTORY' : 'DEFEAT') : win ? 'VICTORY' : `#${board.indexOf(me) + 1} PLACE`}</div>
      <div class="dim small" style="text-align:center;letter-spacing:.2em">${M.name.toUpperCase()}${team ? ' · ' + team + ' TEAM WINS' : ''}</div>
      <div class="cb-tbl"><div class="th"><span>#</span><span>RACER</span><em>${M.id === 'koth' ? 'SEC' : M.id === 'lms' ? 'LIVES' : 'K'}</em><em>K</em><em>D</em></div>
        ${board.map((r, i) => `<div class="${r.isPlayer ? 'me' : ''} ${r.team === 0 ? 'r' : r.team === 1 ? 'b' : ''}"><span>${i + 1}</span><span>${esc(r.name)}</span><em>${r.score}</em><em>${r.kills}</em><em>${r.deaths}</em></div>`).join('')}</div>
      ${summary ? `<div class="cb-rew">+${summary.coins} coins${summary.xp ? ` · +${summary.xp} XP` : ''}</div>` : ''}
      <div class="row" style="justify-content:center;gap:10px;margin-top:12px"><button class="btn primary" id="again">Play again</button><button class="btn ghost" id="menu">Menu</button></div></div></div>`);
    $('#again', el).onclick = () => again(); $('#menu', el).onclick = () => this.screenMenu(); $('#again', el).focus();
  },
};
