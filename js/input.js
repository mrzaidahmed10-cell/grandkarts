// Unified input: keyboard, gamepad, on-screen touch controls. Produces { steer, throttle, brake, drift, item, reset, look }.
import { clamp, damp } from './core/util.js';
import { store } from './store.js';

// Default binds: action -> KeyboardEvent.code values, plus 'Mouse0' / 'Mouse1' / 'Mouse2' for mouse buttons.
// Player overrides live in settings.binds (only changed actions are stored). An override replaces that action's whole list; [] means unbound.
export const DEFAULT_BINDS = {
  accel: ['ArrowUp', 'KeyW'], brake: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  drift: ['Space'], item: ['KeyE', 'ShiftLeft', 'ShiftRight', 'KeyF'], look: ['KeyC', 'KeyB'], jump: ['KeyJ', 'KeyN'],
  shiftUp: ['KeyX', 'BracketRight'], shiftDown: ['KeyZ', 'KeyQ', 'BracketLeft'], reset: ['KeyR'], pause: ['Escape', 'KeyP'], camera: ['KeyV'],
  fire: ['Mouse0', 'KeyF'], zoom: ['Mouse2', 'KeyG'], weaponNext: ['KeyE'], weaponPrev: ['KeyQ'],
  weapon1: ['Digit1'], weapon2: ['Digit2'], weapon3: ['Digit3'], weapon4: ['Digit4'], weapon5: ['Digit5'],
  weapon6: ['Digit6'], weapon7: ['Digit7'], weapon8: ['Digit8'], weapon9: ['Digit9'],
};
// Label and order for the settings screen.
export const BIND_ACTIONS = [
  ['accel', 'Accelerate'], ['brake', 'Brake / reverse'], ['left', 'Steer left'], ['right', 'Steer right'], ['drift', 'Drift'],
  ['item', 'Use item'], ['jump', 'Jump'], ['look', 'Look back'], ['shiftUp', 'Gear up (manual)'], ['shiftDown', 'Gear down (manual)'],
  ['reset', 'Respawn'], ['pause', 'Pause'], ['camera', 'Camera'],
  ['fire', 'Fire (combat)'], ['zoom', 'Zoom (combat)'], ['weaponNext', 'Next weapon'], ['weaponPrev', 'Previous weapon'],
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ['weapon' + n, 'Weapon ' + n]),
];
// Events that fire on a key press (not held), so mouse buttons are not offered for them.
export const KEY_ONLY_ACTIONS = new Set(['pause', 'reset', 'camera']);
const COMBAT_ACTIONS = ['fire', 'zoom', 'weaponNext', 'weaponPrev', ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => 'weapon' + n)];
const DEFAULT_PREVENT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const NO_PREVENT = new Set(['Tab', 'Enter', 'NumpadEnter', 'Escape', 'Backspace']);

/** Merge stored overrides over the defaults. */
export function effectiveBinds(overrides) {
  const o = overrides && typeof overrides === 'object' ? overrides : {};
  const out = {};
  for (const a of Object.keys(DEFAULT_BINDS)) {
    out[a] = Array.isArray(o[a]) ? o[a].filter((c) => typeof c === 'string' && c) : DEFAULT_BINDS[a].slice();
  }
  return out;
}

const CODE_LABELS = {
  Space: 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', Backspace: 'Backspace', Enter: 'Enter',
  Tab: 'Tab', ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt',
  MetaLeft: 'Meta', MetaRight: 'Meta', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.',
  Slash: '/', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', CapsLock: 'Caps', Mouse0: 'LMB', Mouse1: 'MMB', Mouse2: 'RMB',
};
/** Short player-facing label for a key code or mouse button string. */
export function codeName(code) {
  if (CODE_LABELS[code]) return CODE_LABELS[code];
  let m;
  if ((m = /^Key([A-Z])$/.exec(code))) return m[1];
  if ((m = /^Digit(\d)$/.exec(code))) return m[1];
  if ((m = /^Numpad(\d)$/.exec(code))) return 'Num ' + m[1];
  if ((m = /^Mouse(\d+)$/.exec(code))) return 'Mouse ' + (+m[1] + 1);
  return code;
}
const namesOf = (codes) => [...new Set(codes.map(codeName))].join(' / ') || 'unbound';
/** The player's current key(s) for an action, e.g. "W / ↑". */
export function keyName(action) {
  return namesOf(effectiveBinds(store.profile?.settings?.binds)[action] || []);
}

export class Input {
  constructor() {
    this.keys = new Set();
    this.mouseSet = new Set();   // mouse buttons currently held, as 'Mouse0' etc. (tracked outside combat too)
    this.binds = effectiveBinds(null); this.boundCodes = new Set(); this._bp = undefined;
    this.touch = { fire: false, zoom: false, wnext: false, left: false, right: false, brake: false, drift: false, item: false, gas: false, jump: false, up: false, dn: false };
    this.wheelAngle = 0; this.wheelMax = 1.9; this.wheelHeld = false; this.gasV = 0; this.brakeV = 0; this.onscreen = false; this.scheme = 'buttons';
    this.state = { steer: 0, throttle: 0, brake: 0, drift: false, item: false, reset: false, look: false, jump: false, gearUp: false, gearDn: false, manual: false, fire: false, zoom: false, wpnNext: false, wpnPrev: false, wpnSlot: -1 };
    this.combat = false; this.lookX = 0; this.lookY = 0; this.mouseBtn = { l: false, r: false }; this.sens = 1;
    this.device = 'keyboard';
    this.listeners = {};
    this.kbSteer = 0; this.btnSteer = 0; this.autoGas = false;
    this.padPrev = {};
    this.enabled = true; this.manual = false; this.padGear = { up: false, dn: false };
    this.touchAutoGas = true;
    addEventListener('keydown', (e) => {
      this.sync();
      const inField = e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
      if (!inField && !NO_PREVENT.has(e.code) && (DEFAULT_PREVENT.has(e.code) || (this.boundCodes.has(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey))) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code); this.device = 'keyboard';
      this.emit('key', e.code);
      if (this.binds.pause.includes(e.code)) this.emit('pause');
      if (this.binds.reset.includes(e.code)) { this.resetFlag = true; this.emit('reset'); }
      if (this.binds.camera.includes(e.code)) this.emit('camera');
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouseSet.clear(); this.mouseBtn.l = this.mouseBtn.r = false; });
    // combat: mouse aims (pointer lock), left = fire, right = zoom, wheel = weapon
    addEventListener('mousemove', (e) => { if (this.combat && document.pointerLockElement) { this.lookX += e.movementX * 0.0024 * this.sens; this.lookY += e.movementY * 0.0024 * this.sens; this.device = 'keyboard'; } });
    addEventListener('mousedown', (e) => {
      const ui = e.target.closest && e.target.closest('#ui, #dock, [data-tc]');
      if (!ui) this.mouseSet.add('Mouse' + e.button);
      if (!this.combat || ui) return;
      if (e.button === 0) this.mouseBtn.l = true; if (e.button === 2) this.mouseBtn.r = true;
      if (!document.pointerLockElement && this.lockEl) { try { this.lockEl.requestPointerLock(); } catch {} }
    });
    addEventListener('mouseup', (e) => { this.mouseSet.delete('Mouse' + e.button); if (e.button === 0) this.mouseBtn.l = false; if (e.button === 2) this.mouseBtn.r = false; });
    addEventListener('wheel', (e) => { if (this.combat && document.pointerLockElement) { this.wheelAcc = (this.wheelAcc || 0) + Math.sign(e.deltaY); } }, { passive: true });
    this.bindTouch();
    this.rumbleOn = true; this.navT = 0; this.navHeld = {}; this.navLast = 0;
    addEventListener('gamepadconnected', (e) => { this.device = 'gamepad'; this.emit('padconnect', e.gamepad.id || 'Controller'); });
    addEventListener('gamepaddisconnected', () => { if (!this.pad()) this.device = 'keyboard'; this.emit('paddisconnect'); });
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { document.body.classList.remove('using-pad'); } }, { passive: true });
    const loop = (t) => { const dt = Math.min(0.1, (t - this.navLast) / 1000 || 0.016); this.navLast = t; try { this.navPoll(dt); } catch {} requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); return () => (this.listeners[ev] = this.listeners[ev].filter((f) => f !== fn)); }
  emit(ev, ...a) { (this.listeners[ev] || []).forEach((f) => f(...a)); }

  /** Re-read binds when the stored profile changes (cheap: only rebuilds when the profile object is replaced). */
  sync() {
    const p = store.profile;
    if (p === this._bp) return;
    this._bp = p;
    this.binds = effectiveBinds(p?.settings?.binds);
    this.boundCodes = new Set(Object.values(this.binds).flat());
  }
  /** True when any of the action's keys (or mouse buttons) is held. `excl` is a Set of codes to ignore. */
  down(action, excl) {
    for (const c of this.binds[action] || []) {
      if (excl && excl.has(c)) continue;
      if (c.startsWith('Mouse') ? this.mouseSet.has(c) : this.keys.has(c)) return true;
    }
    return false;
  }

  // On-screen controls (pointer events, so they work with touch and mouse): buttons, pedals and a steering wheel.
  bindTouch() {
    const map = { 'tc-left': 'left', 'tc-right': 'right', 'tc-brake': 'brake', 'tc-drift': 'drift', 'tc-item': 'item', 'tc-gas': 'gas', 'tc-jump': 'jump', 'tc-up': 'up', 'tc-dn': 'dn', 'tc-fire': 'fire', 'tc-zoom': 'zoom', 'tc-wnext': 'wnext' };
    const set = (k, v, pt) => { this.touch[k] = v; if (pt === 'touch' && v) this.device = 'touch'; if (v && k === 'item') this.emit('touch-item'); };
    document.addEventListener('pointerdown', (e) => {
      const el = e.target.closest && e.target.closest('[data-tc]'); if (!el) return;
      e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch {}
      el.classList.add('down'); set(map[el.id], true, e.pointerType);
      const up = () => { el.classList.remove('down'); set(map[el.id], false); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.removeEventListener('lostpointercapture', up); };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
    }, { passive: false });
    // steering wheel: drag around the hub; springs back to centre on release
    const wheel = document.getElementById('tc-wheel'); this.wheelEl = wheel;
    if (wheel) {
      let id = null, last = 0;
      const ang = (e) => { const r = wheel.getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)); };
      wheel.addEventListener('pointerdown', (e) => { e.preventDefault(); id = e.pointerId; wheel.setPointerCapture(id); last = ang(e); this.wheelHeld = true; if (e.pointerType === 'touch') this.device = 'touch'; }, { passive: false });
      wheel.addEventListener('pointermove', (e) => {
        if (e.pointerId !== id) return;
        const a = ang(e); let d = a - last; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; last = a;
        this.wheelAngle = clamp(this.wheelAngle + d, -this.wheelMax * 1.15, this.wheelMax * 1.15);
      });
      const end = (e) => { if (e.pointerId === id) { id = null; this.wheelHeld = false; } };
      wheel.addEventListener('pointerup', end); wheel.addEventListener('pointercancel', end); wheel.addEventListener('lostpointercapture', end);
    }
  }

  /** Turn combat controls on/off (mouse capture, extra on-screen buttons, drag-to-aim area). */
  setCombat(on, lockEl) {
    this.combat = !!on; this.lockEl = lockEl || this.lockEl; this.lookX = this.lookY = 0; this.mouseBtn.l = this.mouseBtn.r = false;
    document.body.classList.toggle('combat', !!on);
    if (!on && document.pointerLockElement) { try { document.exitPointerLock(); } catch {} }
    let z = document.getElementById('combat-touch');
    if (on && !z) {
      z = document.createElement('div'); z.id = 'combat-touch';
      z.innerHTML = '<div id="ct-look"></div><button id="tc-fire" data-tc class="tcb fire">FIRE</button><button id="tc-zoom" data-tc class="tcb zoom">ZOOM</button><button id="tc-wnext" data-tc class="tcb wpn">SWAP</button>';
      document.body.appendChild(z);
      for (const [id, key] of [['tc-fire', 'fire'], ['tc-zoom', 'zoom'], ['tc-wnext', 'wnext']]) {
        const b = z.querySelector('#' + id), on = (v) => (e) => { e.preventDefault(); this.touch[key] = v; if (v && e.pointerType === 'touch') this.device = 'touch'; };
        b.addEventListener('pointerdown', on(true)); b.addEventListener('pointerup', on(false)); b.addEventListener('pointercancel', on(false)); b.addEventListener('pointerleave', on(false));
      }
      const L = z.querySelector('#ct-look'); let id = null, lx = 0, ly = 0;
      L.addEventListener('pointerdown', (e) => { id = e.pointerId; lx = e.clientX; ly = e.clientY; try { L.setPointerCapture(id); } catch {} if (e.pointerType === 'touch') this.device = 'touch'; });
      L.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; this.lookX += (e.clientX - lx) * 0.006 * this.sens; this.lookY += (e.clientY - ly) * 0.005 * this.sens; lx = e.clientX; ly = e.clientY; });
      const end = (e) => { if (e.pointerId === id) id = null; }; L.addEventListener('pointerup', end); L.addEventListener('pointercancel', end);
    }
    if (!on && z) z.remove();
  }
  takeLook() { const r = { x: this.lookX, y: this.lookY }; this.lookX = this.lookY = 0; return r; }

  pad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) if (p && p.connected) return p;
    return null;
  }

  poll(dt) {
    this.sync();
    const s = this.state, d = (a) => this.down(a);
    let steerT = (d('right') ? 1 : 0) - (d('left') ? 1 : 0);
    let thr = d('accel') ? 1 : 0;
    let brk = d('brake') ? 1 : 0;
    let drift = d('drift');
    let item = d('item');
    let look = d('look');
    let jump = d('jump');
    let gUp = d('shiftUp'), gDn = d('shiftDown');
    let fire = false, zoom = false, wNext = false, wPrev = false, wSlot = -1;
    if (this.combat) {   // combat: fire / zoom / weapon keys (mouse buttons too); item is off and Shift also jumps
      const claimed = new Set(COMBAT_ACTIONS.flatMap((a) => this.binds[a]));   // keys owned by combat, so they don't also shift gear
      fire = d('fire'); zoom = d('zoom');
      wNext = d('weaponNext') || (this.wheelAcc || 0) > 0; wPrev = d('weaponPrev') || (this.wheelAcc || 0) < 0; this.wheelAcc = 0;
      for (let i = 0; i < 9; i++) if (d('weapon' + (i + 1))) wSlot = i;
      item = false; gDn = this.down('shiftDown', claimed); jump = jump || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    }
    // keyboard steering ramps for finer control
    const rate = steerT === 0 ? 11 : 5.2;
    this.kbSteer += (steerT - this.kbSteer) * damp(rate, dt);
    let steer = Math.abs(this.kbSteer) < 0.01 ? 0 : this.kbSteer;
    if (d('accel') || d('brake') || d('left') || d('right')) this.device = 'keyboard';

    // gamepad (Xbox / standard mapping): left stick steers, RT gas, LT brake, RB drift, Y item, LB jump, View respawn
    const p = this.pad();
    if (p) {
      const rs = this.stick(p, 0, 1), gs = rs.x;
      const rt = p.buttons[7] ? p.buttons[7].value : 0, lt = p.buttons[6] ? p.buttons[6].value : 0;
      const a = p.buttons[0]?.pressed, b = p.buttons[1]?.pressed, x = p.buttons[2]?.pressed, y = p.buttons[3]?.pressed;
      const lb = p.buttons[4]?.pressed, rb = p.buttons[5]?.pressed;
      const dl = p.buttons[14]?.pressed, dr = p.buttons[15]?.pressed;
      const any = Math.abs(gs) > 0.25 || rt > 0.2 || lt > 0.2 || a || b || x || y || lb || rb || dl || dr;
      if (any) this.device = 'gamepad';
      if (this.device === 'gamepad') {
        steer = clamp(gs + (dr ? 1 : 0) - (dl ? 1 : 0), -1, 1);
        thr = Math.max(rt, a ? 1 : 0); brk = Math.max(lt, b ? 1 : 0);
        drift = !!(rb || x); item = !!y; jump = !!lb; gUp = !!p.buttons[12]?.pressed; gDn = !!p.buttons[13]?.pressed; look = !!(p.buttons[10]?.pressed || p.buttons[11]?.pressed);
        if (this.combat) {   // RT fire, LT zoom, A gas, B brake, right stick aims, Y/D-pad ◂▸ weapon
          const rs2 = this.stick(p, 2, 3, 0.12), zs = zoom ? 0.45 : 1;
          this.lookX += rs2.x * 2.9 * dt * zs * this.sens; this.lookY += rs2.y * 2.2 * dt * zs * this.sens;
          fire = rt > 0.35; zoom = lt > 0.35; thr = a ? 1 : 0; brk = b ? 1 : 0; steer = clamp(gs, -1, 1);
          wNext = !!y || !!dr; wPrev = !!dl; item = false; look = false; gUp = gDn = false;
        }
        const edge = (n, i) => { const v = !!p.buttons[i]?.pressed, r = v && !this.padPrev[n]; this.padPrev[n] = v; return r; };
        if (edge('start', 9)) this.emit('pause');
        if (edge('back', 8)) { this.resetFlag = true; this.emit('reset'); }
      }
    }

    // on-screen controls (touch, or mouse when shown on desktop). Combined with keyboard/pad: the stronger input wins.
    if (this.onscreen) {
      const t = this.touch;
      this.gasV += ((t.gas ? 1 : 0) - this.gasV) * damp(t.gas ? 8 : 16, dt);
      this.brakeV += ((t.brake ? 1 : 0) - this.brakeV) * damp(t.brake ? 9 : 16, dt);
      let ts;
      if (this.scheme === 'wheel') {
        if (!this.wheelHeld) this.wheelAngle *= Math.exp(-9 * dt);
        if (Math.abs(this.wheelAngle) < 0.004) this.wheelAngle = 0;
        ts = clamp(this.wheelAngle / this.wheelMax, -1, 1);
        // progressive response around centre for fine control
        ts = Math.sign(ts) * Math.pow(Math.abs(ts), 1.25);
        if (this.wheelEl) this.wheelEl.style.transform = `rotate(${(this.wheelAngle * 180 / Math.PI).toFixed(1)}deg)`;
      } else {
        const tgt = (t.right ? 1 : 0) - (t.left ? 1 : 0);
        this.btnSteer += (tgt - this.btnSteer) * damp(tgt ? 6.5 : 13, dt); ts = Math.abs(this.btnSteer) < 0.01 ? 0 : this.btnSteer;
      }
      if (Math.abs(ts) > Math.abs(steer)) steer = ts;
      thr = Math.max(thr, this.gasV);
      if (this.autoGas && this.device === 'touch' && !t.brake) thr = Math.max(thr, 1);
      brk = Math.max(brk, this.brakeV);
      drift = drift || t.drift; item = item || t.item; jump = jump || t.jump; gUp = gUp || t.up; gDn = gDn || t.dn;
      const g = document.getElementById('tc-gas'), b = document.getElementById('tc-brake');
      if (g) g.style.setProperty('--p', this.gasV.toFixed(2)); if (b) b.style.setProperty('--p', this.brakeV.toFixed(2));
    }

    s.steer = Math.sign(steer) * Math.pow(Math.min(1, Math.abs(steer)), 1.35); s.throttle = thr; s.brake = brk; s.drift = !!drift; s.item = !!item; s.look = !!look; s.jump = !!jump; s.gearUp = !!gUp; s.gearDn = !!gDn; s.manual = !!this.manual;
    s.fire = !!(fire || this.touch.fire); s.zoom = !!(zoom || this.touch.zoom); s.wpnNext = !!(wNext || (this.touch.wnext)); s.wpnPrev = !!wPrev; s.wpnSlot = wSlot;
    s.reset = !!this.resetFlag; this.resetFlag = false;
    return s;
  }


  // Radial dead zone with a rescaled, slightly progressive response, so small stick movements make small corrections.
  stick(p, ix, iy, dz = 0.16) {
    const x = p.axes[ix] || 0, y = p.axes[iy] || 0, m = Math.hypot(x, y);
    if (m < dz) return { x: 0, y: 0 };
    const k = Math.min(1, (m - dz) / (1 - dz)) / m; return { x: x * k, y: y * k };
  }
  rumble(strong = 0.5, weak = 0.5, ms = 200) {
    if (!this.rumbleOn || this.device !== 'gamepad') return;
    const p = this.pad(), a = p && (p.vibrationActuator || (p.hapticActuators && p.hapticActuators[0])); if (!a) return;
    try { if (a.playEffect) a.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: clamp(strong, 0, 1), weakMagnitude: clamp(weak, 0, 1) }); else if (a.pulse) a.pulse(clamp(strong, 0, 1), ms); } catch {}
  }

  // Menu navigation with the controller: D-pad / left stick moves focus, A selects, B goes back, LB/RB switch tabs.
  navPoll(dt) {
    const p = this.pad(); if (!p) return;
    const root = document.getElementById('ui'); if (!root || !root.children.length) { this.navHeld = {}; this.navHadUI = false; return; }
    if (!this.navHadUI) { this.navHadUI = true; this.navHeld = { a: 1, b: 1, lb: 1, rb: 1 }; }   // buttons held while a screen opens (e.g. gas at the finish) don't trigger it
    const btn = (i) => !!p.buttons[i]?.pressed, st = this.stick(p, 0, 1, 0.5);
    const held = { up: btn(12) || st.y < -0.5, dn: btn(13) || st.y > 0.5, lf: btn(14) || st.x < -0.5, rt: btn(15) || st.x > 0.5, a: btn(0), b: btn(1), lb: btn(4), rb: btn(5) };
    const fire = (k) => { const h = this.navHeld[k]; if (!held[k]) { this.navHeld[k] = 0; return false; } if (h === undefined || h === 0) { this.navHeld[k] = -0.32; return true; } this.navHeld[k] = h + dt; if (this.navHeld[k] > 0) { this.navHeld[k] = -0.09; return true; } return false; };
    const once = (k) => { const was = this.navHeld[k] === 1; this.navHeld[k] = held[k] ? 1 : 0; return held[k] && !was; };
    const anyIn = held.up || held.dn || held.lf || held.rt || held.a || held.b || held.lb || held.rb;
    if (anyIn) { this.device = 'gamepad'; document.body.classList.add('using-pad'); }
    if (!document.body.classList.contains('using-pad')) return;
    const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 4 && r.height > 4 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.disabled; };
    const list = [...root.querySelectorAll('button, a[href], input, select, textarea, [data-act], [data-p], [data-id], [role="button"], [tabindex]:not([tabindex="-1"])')].filter(vis);
    let cur = document.activeElement && root.contains(document.activeElement) && list.includes(document.activeElement) ? document.activeElement : null;
    const setFocus = (el) => { root.querySelectorAll('.padfocus').forEach((e) => e.classList.remove('padfocus')); if (!el) return; el.classList.add('padfocus'); try { el.focus({ preventScroll: true }); } catch {} el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
    if (!cur && list.length) { cur = list.find((e) => e.classList.contains('primary')) || list[0]; setFocus(cur); }
    if (!cur) return;
    if (!cur.classList.contains('padfocus')) setFocus(cur);
    const isRange = cur.tagName === 'INPUT' && cur.type === 'range';
    const dirs = [['up', 0, -1], ['dn', 0, 1], ['lf', -1, 0], ['rt', 1, 0]];
    for (const [k, dx, dy] of dirs) {
      if (!fire(k)) continue;
      if (isRange && dx) { const step = +cur.step || 1; cur.value = clamp(+cur.value + dx * step, +cur.min, +cur.max); cur.dispatchEvent(new Event('input', { bubbles: true })); cur.dispatchEvent(new Event('change', { bubbles: true })); continue; }
      const r0 = cur.getBoundingClientRect(), cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2; let best = null, bs = 1e12;
      for (const el of list) { if (el === cur) continue; const r = el.getBoundingClientRect(), ex = r.left + r.width / 2 - cx, ey = r.top + r.height / 2 - cy, along = ex * dx + ey * dy, perp = Math.abs(ex * dy) + Math.abs(ey * dx);
        if (along <= 2) continue; const sc = along + perp * 2.2; if (sc < bs) { bs = sc; best = el; } }
      if (best) { cur = best; setFocus(cur); }
    }
    if (once('a')) { if (cur.tagName === 'INPUT' && (cur.type === 'text' || cur.type === 'search' || cur.type === 'password')) cur.focus(); else cur.click(); }
    if (once('b')) { const back = root.querySelector('[data-act="back"], .back, [data-p="resume"], #skip, [data-act="menu"]'); if (back && vis(back)) back.click(); }
    const tabs = [...root.querySelectorAll('[role="tab"], .tabs > *, .seg > *, .chips > *')].filter(vis);
    if (tabs.length > 1) { const ai = Math.max(0, tabs.findIndex((t) => t.classList.contains('on') || t.classList.contains('active') || t.getAttribute('aria-selected') === 'true')); if (once('lb')) { const t = tabs[(ai + tabs.length - 1) % tabs.length]; t.click(); } if (once('rb')) { const t = tabs[(ai + 1) % tabs.length]; t.click(); } }
  }

  configure({ scheme, onscreen, autoGas, manual }) { this.manual = !!manual; this.scheme = scheme === 'wheel' ? 'wheel' : 'buttons'; this.autoGas = !!autoGas; this.onscreenMode = onscreen; this.refreshOnscreen(); }
  refreshOnscreen() { const m = this.onscreenMode || 'auto'; this.onscreen = m === 'on' || (m === 'auto' && this.device === 'touch'); }

  anyPress() { return this.keys.size > 0; }
}

export function keyHints(device) {
  if (device === 'touch') return { accel: 'the GAS pedal', steer: 'the wheel / arrow pads', brake: 'the BRAKE pedal', drift: 'DRIFT', item: 'ITEM', reset: 'Menu → Respawn', jump: 'JUMP', shiftUp: 'SHIFT+', shiftDn: 'SHIFT−' };
  if (device === 'gamepad') return { accel: 'RT', steer: 'Left stick', brake: 'LT', drift: 'RB', item: 'Y', reset: 'View', jump: 'LB', shiftUp: 'D-pad ↑', shiftDn: 'D-pad ↓' };
  const b = effectiveBinds(store.profile?.settings?.binds), n = (...as) => as.map((a) => namesOf(b[a])).join(' ');
  return { accel: n('accel'), steer: n('left', 'right'), brake: n('brake'), drift: n('drift'), item: n('item'), reset: n('reset'), jump: n('jump'), shiftUp: n('shiftUp'), shiftDn: n('shiftDown') };
}
