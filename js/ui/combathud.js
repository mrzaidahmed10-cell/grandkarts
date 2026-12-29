// Combat HUD: crosshair, health, weapon/ammo, kill feed, mode score, respawn overlay, sniper scope.
import { keyName } from '../input.js';
import { WEAPONS } from '../core/combat.js';
const esc = (t) => String(t ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export class CombatHud {
  constructor(root) {
    this.root = root; this.last = {};
    this.el = document.createElement('div'); this.el.className = 'chud'; this.el.hidden = true;
    this.el.innerHTML = `
      <div class="ch-score" id="ch-score"></div>
      <div class="ch-feed" id="ch-feed"></div>
      <div class="ch-cross" id="ch-cross"><i></i><i></i><i></i><i></i><b></b></div>
      <div class="ch-hit" id="ch-hit"></div>
      <div class="ch-dmg" id="ch-dmg"></div>
      <div class="ch-scope" id="ch-scope"><span></span></div>
      <div class="ch-hp" id="ch-hp"><div class="hpbar"><i id="ch-hpf"></i></div><b id="ch-hpn">100</b><small>HEALTH</small></div>
      <div class="ch-wpn" id="ch-wpn"><div class="wslots" id="ch-slots"></div><div class="wname" id="ch-wname"></div><div class="wammo"><b id="ch-ammo">0</b><span id="ch-mag">/0</span></div><div class="wbar"><i id="ch-wbar"></i></div><small id="ch-wmsg"></small></div>
      <div class="ch-dead" id="ch-dead"><div class="dd-t">WRECKED</div><div class="dd-by" id="ch-by"></div><div class="dd-r" id="ch-resp"></div></div>
      <div class="ch-lock" id="ch-lock">CLICK TO AIM &nbsp;·&nbsp; MOUSE aim · ${keyName('fire')} fire · ${keyName('zoom')} zoom · ${keyName('weapon1')}–${keyName('weapon4')} / wheel weapon</div>
      <div class="ch-board" id="ch-board"></div>`;
    root.appendChild(this.el);
    this.q = (id) => this.el.querySelector('#' + id);
    this.ids = ['ch-score', 'ch-feed', 'ch-cross', 'ch-hit', 'ch-dmg', 'ch-scope', 'ch-hpf', 'ch-hpn', 'ch-slots', 'ch-wname', 'ch-ammo', 'ch-mag', 'ch-wbar', 'ch-wmsg', 'ch-dead', 'ch-by', 'ch-resp', 'ch-lock', 'ch-board'];
    this.E = Object.fromEntries(this.ids.map((i) => [i, this.q(i)]));
  }
  show(on) { this.el.hidden = !on; document.body.classList.toggle('combat-hud', !!on); }
  set(key, v, fn) { if (this.last[key] !== v) { this.last[key] = v; fn(v); } }

  update(c, s) {
    if (!c) { if (!this.el.hidden) this.show(false); return; }
    if (this.el.hidden) this.show(true);
    const E = this.E, set = (k, v, f) => this.set(k, v, f);
    // top: mode + score + time
    const sc = c.teams ? `<span class="t0 ${c.myTeam === 0 ? 'me' : ''}">${c.teamScore[0]}</span><em>RED</em><i>${esc(c.name)}</i><em>BLUE</em><span class="t1 ${c.myTeam === 1 ? 'me' : ''}">${c.teamScore[1]}</span>`
      : `<i>${esc(c.name)}</i><span class="me">${c.mode === 'lms' ? c.lives + ' ♥' : c.score}</span>${c.target ? `<em>/ ${c.target}</em>` : ''}`;
    set('score', sc + '|' + (c.timed ? Math.ceil(c.timeLeft) : -1), () => (E['ch-score'].innerHTML = `${sc}${c.timed ? `<b class="ctime">${fmt(c.timeLeft)}</b>` : ''}`));
    if (c.timed) { const t = fmt(c.timeLeft); set('ct', t, () => { const b = E['ch-score'].querySelector('.ctime'); if (b) b.textContent = t; }); }
    // health
    const hpp = Math.max(0, c.hp) / c.maxHp;
    E['ch-hpf'].style.width = (hpp * 100).toFixed(1) + '%'; E['ch-hpf'].className = hpp < 0.3 ? 'low' : hpp < 0.6 ? 'mid' : '';
    set('hp', Math.ceil(c.hp), (v) => (E['ch-hpn'].textContent = v));
    // weapon
    // slot strip: a window of five around the selected weapon; keys 1-9, then "+" (reached with next/prev only)
    const N = c.slots.length, VIS = 5, start = Math.max(0, Math.min(c.wpn - 2, N - VIS));
    set('slots', c.slots.map((w) => w.a).join(',') + '|' + c.wpn, () => (E['ch-slots'].innerHTML = (start > 0 ? '<em class="more">‹</em>' : '') + c.slots.slice(start, start + VIS).map((w, j) => { const i = start + j; return `<span class="${i === c.wpn ? 'on' : ''}" style="--c:${w.c}"><kbd>${i < 9 ? i + 1 : '+'}</kbd><i style="height:${Math.round(w.a / w.m * 100)}%"></i></span>`; }).join('') + (start + VIS < N ? '<em class="more">›</em>' : '')));
    set('wn', c.wname, (v) => { E['ch-wname'].textContent = v; E['ch-wname'].style.color = c.wcolor; });
    set('ammo', c.ammo, (v) => (E['ch-ammo'].textContent = v)); set('mag', c.mag, (v) => (E['ch-mag'].textContent = '/' + v));
    const rl = c.reloadT > 0; E['ch-wbar'].style.width = (rl ? (1 - c.reloadT / c.reload) * 100 : c.ammo / c.mag * 100).toFixed(1) + '%'; E['ch-wbar'].className = rl ? 'rl' : '';
    set('wmsg', rl ? 'RELOADING' : c.ammo === 0 ? 'EMPTY' : (WEAPONS[c.wpn]?.tier ?? ''), (v) => (E['ch-wmsg'].textContent = v));
    // crosshair state
    E['ch-cross'].className = 'ch-cross' + (c.hit > 0 ? ' hit' : '') + (c.zoomed ? ' zoom' : '') + (c.dead ? ' off' : '');
    E['ch-scope'].className = 'ch-scope' + (c.zoomed ? ' on' : '');
    E['ch-dmg'].style.opacity = c.dmgT > 0 ? Math.min(1, c.dmgT * 1.8) : 0;
    // feed
    set('feed', c.feed.map((f) => f.text).join('|'), () => (E['ch-feed'].innerHTML = c.feed.map((f) => `<div class="${f.team === 0 ? 'r' : f.team === 1 ? 'b' : ''}">${esc(f.text)}</div>`).join('')));
    // death overlay
    E['ch-dead'].classList.toggle('on', c.dead && !c.done);
    if (c.dead) { set('by', c.killer || '', (v) => (E['ch-by'].textContent = v ? 'Taken out by ' + v : 'You crashed out')); E['ch-resp'].textContent = c.mode === 'lms' && c.lives <= 0 ? 'ELIMINATED — spectating' : 'Respawning in ' + Math.ceil(c.respawnT); }
    // pointer-lock hint (mouse/keyboard only)
    const needLock = !c.pad && !c.touch && !c.locked && !c.dead && s.state !== 'countdown';
    E['ch-lock'].style.display = needLock ? 'block' : 'none';
    // Tab scoreboard
    const showB = this.showBoard;
    E['ch-board'].style.display = showB ? 'block' : 'none';
    if (showB) E['ch-board'].innerHTML = `<h4>${esc(c.name)}</h4>` + c.board.map((r, i) => `<div class="${r.isPlayer ? 'me' : ''} ${r.team === 0 ? 'r' : r.team === 1 ? 'b' : ''} ${r.dead ? 'dead' : ''}"><b>${i + 1}</b><span>${esc(r.name)}</span><em>${r.kills}</em><em>${r.deaths}</em></div>`).join('');
  }
}
addEventListener('keydown', (e) => { if (e.code === 'Tab' && document.body.classList.contains('combat-hud')) { e.preventDefault(); CombatHud.board(true); } });
addEventListener('keyup', (e) => { if (e.code === 'Tab') CombatHud.board(false); });
CombatHud.inst = null; CombatHud.board = (v) => { if (CombatHud.inst) CombatHud.inst.showBoard = v; };
