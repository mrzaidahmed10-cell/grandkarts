// Unified input: keyboard, gamepad, on-screen touch controls. Produces { steer, throttle, brake, drift, item, reset, look }.
// Device tracking: input.device is the single source of truth ('touch' | 'gamepad' | 'keyboard'). It follows the last real
// input (setDevice). Touch controls are shown only for touch input and never while a controller is in use.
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

// Controller defaults (W3C "standard" mapping): action -> button indices. Player overrides live in settings.padBinds.
// Steering is not rebindable: left stick, plus D-pad left/right. Menus always use A (select), B (back), D-pad / left stick (move), LB / RB (tabs).
export const DEFAULT_PAD_BINDS = {
  accel: [7, 0], brake: [6, 1], drift: [5, 2], item: [3], jump: [4], look: [10], shiftUp: [12], shiftDown: [13],
  reset: [8], pause: [9], camera: [11], fire: [7], zoom: [6], weaponNext: [3, 15], weaponPrev: [14],
};
export const PAD_ACTIONS = ['accel', 'brake', 'drift', 'item', 'jump', 'look', 'shiftUp', 'shiftDown', 'reset', 'pause', 'camera', 'fire', 'zoom', 'weaponNext', 'weaponPrev'];
const PAD_LABELS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'L3', 'R3', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →', 'Guide'];
/** Button glyph name for a standard-mapping button index. */
export function padLabel(i) { return PAD_LABELS[i] ?? 'Button ' + i; }
/** Merge stored controller overrides over the defaults. */
export function effectivePadBinds(overrides) {
  const o = overrides && typeof overrides === 'object' ? overrides : {}, out = {};
  for (const a of Object.keys(DEFAULT_PAD_BINDS)) out[a] = Array.isArray(o[a]) ? o[a].filter((c) => Number.isInteger(c) && c >= 0 && c <= 31) : DEFAULT_PAD_BINDS[a].slice();
  return out;
}
/** Mirrors Input.device for code outside the class (labels). */
export let activeDevice = 'keyboard';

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
/** The player's controller button name(s) for an action, e.g. "RT", or "A / Y". */
export function padName(action) {
  return [...new Set(effectivePadBinds(store.profile?.settings?.padBinds)[action].map(padLabel))].join(' / ') || 'unbound';
}
/** The player's current key(s) for an action, e.g. "W / ↑". While a controller is in use, its button glyphs instead. */
export function keyName(action) {
  if (activeDevice === 'gamepad') return padName(action);
  return namesOf(effectiveBinds(store.profile?.settings?.binds)[action] || []);
}

export class Input {
  constructor() {
    this.keys = new Set();
    this.mouseSet = new Set();   // mouse buttons currently held, as 'Mouse0' etc. (tracked outside combat too)
    this.binds = effectiveBinds(null); this.padBinds = effectivePadBinds(null); this.boundCodes = new Set(); this._bp = undefined;
    this.touch = { fire: false, zoom: false, wnext: false, left: false, right: false, brake: false, drift: false, item: false, gas: false, jump: false, up: false, dn: false };
    this.wheelAngle = 0; this.wheelMax = 1.9; this.wheelHeld = false; this.gasV = 0; this.brakeV = 0; this.onscreen = false; this.scheme = 'buttons';
    this.state = { steer: 0, throttle: 0, brake: 0, drift: false, item: false, reset: false, look: false, jump: false, gearUp: false, gearDn: false, manual: false, fire: false, zoom: false, wpnNext: false, wpnPrev: false, wpnSlot: -1 };
    this.combat = false; this.lookX = 0; this.lookY = 0; this.mouseBtn = { l: false, r: false }; this.sens = 1;
    this.device = 'keyboard';
    this.lastReal = matchMedia('(pointer:coarse)').matches ? 'touch' : 'keyboard';   // last touch or keyboard input (used when a controller goes away)
    this.uiCapture = false;   // set by the menu layer while a menu, overlay or photo mode has focus: race controls go neutral
    this.padCapture = null;   // function(buttonIndex) while the settings screen waits for a controller button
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
      this.keys.add(e.code); this.setDevice('keyboard');
      this.emit('key', e.code);
      if (this.binds.pause.includes(e.code)) this.emit('pause');
      if (this.binds.reset.includes(e.code)) { this.resetFlag = true; this.emit('reset'); }
      if (this.binds.camera.includes(e.code)) this.emit('camera');
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouseSet.clear(); this.mouseBtn.l = this.mouseBtn.r = false; });
    // combat: mouse aims (pointer lock), left = fire, right = zoom, wheel = weapon
    addEventListener('mousemove', (e) => { if (this.combat && document.pointerLockElement) { this.lookX += e.movementX * 0.0024 * this.sens; this.lookY += e.movementY * 0.0024 * this.sens; this.setDevice('keyboard'); } });
    addEventListener('mousedown', (e) => {
      const ui = e.target.closest && e.target.closest('#ui, #dock, [data-tc]');
      if (!ui) this.mouseSet.add('Mouse' + e.button);
      if (!this.combat || ui) return;
      if (e.button === 0) this.mouseBtn.l = true; if (e.button === 2) this.mouseBtn.r = true;
      if (!document.pointerLockElement && this.lockEl) { try { this.lockEl.requestPointerLock(); } catch {} }
    });
    addEventListener('mouseup', (e) => { this.mouseSet.delete('Mouse' + e.button); if (e.button === 0) this.mouseBtn.l = false; if (e.button === 2) this.mouseBtn.r = false; });
    addEventListener('wheel', (e) => { if (this.combat && document.pointerLockElement) { this.wheelAcc = (this.wheelAcc || 0) + Math.sign(e.deltaY); } }, { passive: true });
    // Device tracking: touch on any pointer touch, keyboard/mouse on a real mouse press outside the touch controls.
    addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') this.setDevice('touch');
      else if (!(e.target.closest && e.target.closest('[data-tc]'))) this.setDevice('keyboard');
    }, { capture: true, passive: true });
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && Math.abs(e.movementX) + Math.abs(e.movementY) > 12) this.setDevice('keyboard'); }, { passive: true });
    this.bindTouch();
    this.rumbleOn = true;
    addEventListener('gamepadconnected', (e) => { this.setDevice('gamepad'); this.emit('padconnect', e.gamepad.id || 'Controller'); });
    addEventListener('gamepaddisconnected', () => { if (!this.pad()) this.setDevice(this.lastReal); this.emit('paddisconnect'); });
    const loop = () => { try { this.padActivity(); } catch {} requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); return () => (this.listeners[ev] = this.listeners[ev].filter((f) => f !== fn)); }
  emit(ev, ...a) { (this.listeners[ev] || []).forEach((f) => f(...a)); }

  /** The single source of truth for the input device. Keeps body classes, touch controls and labels in step. */
  setDevice(dev) {
    if (dev !== 'gamepad') this.lastReal = dev;
    if (dev === this.device) return;
    this.device = dev; activeDevice = dev;
    document.body.classList.toggle('using-pad', dev === 'gamepad');
    document.body.classList.toggle('using-kbd', dev === 'keyboard');
    this.refreshOnscreen();
    this.emit('device', dev);
  }
  /** Any controller button or a stick past the dead zone counts as controller input. */
  padActivity() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || !p.connected) continue;
      if (p.buttons.some((b) => b.pressed) || p.axes.some((a) => Math.abs(a) > 0.4)) { this.setDevice('gamepad'); return; }
    }
  }

  /** Re-read binds when the stored profile changes (cheap: only rebuilds when the profile object is replaced). */
  sync() {
    const p = store.profile;
    if (p === this._bp) return;
    this._bp = p;
    this.binds = effectiveBinds(p?.settings?.binds);
    this.padBinds = effectivePadBinds(p?.settings?.padBinds);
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
  /** Strongest value among the controller buttons bound to an action (triggers are analog). `excl` is a Set of button indices to ignore. */
  padVal(p, action, excl) {
    let m = 0;
    for (const i of this.padBinds[action] || []) {
      if (excl && excl.has(i)) continue;
      const v = p.buttons[i] ? p.buttons[i].value : 0;
      if (v > m) m = v;
    }
    return m;
  }
  padDown(p, action, excl) { return this.padVal(p, action, excl) > 0.5; }
  /** True once when the action's controller button goes down. */
  padEdge(p, action) { const v = this.padDown(p, action), was = !!this.padPrev[action]; this.padPrev[action] = v; return v && !was; }

  // On-screen controls (pointer events, so they work with touch and mouse): buttons, pedals and a steering wheel.
  bindTouch() {
    const map = { 'tc-left': 'left', 'tc-right': 'right', 'tc-brake': 'brake', 'tc-drift': 'drift', 'tc-item': 'item', 'tc-gas': 'gas', 'tc-jump': 'jump', 'tc-up': 'up', 'tc-dn': 'dn', 'tc-fire': 'fire', 'tc-zoom': 'zoom', 'tc-wnext': 'wnext' };
    const set = (k, v) => { this.touch[k] = v; if (v && k === 'item') this.emit('touch-item'); };
    document.addEventListener('pointerdown', (e) => {
      const el = e.target.closest && e.target.closest('[data-tc]'); if (!el) return;
      e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch {}
      el.classList.add('down'); set(map[el.id], true);
      const up = () => { el.classList.remove('down'); set(map[el.id], false); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.removeEventListener('lostpointercapture', up); };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
    }, { passive: false });
    // steering wheel: drag around the hub; springs back to centre on release
    const wheel = document.getElementById('tc-wheel'); this.wheelEl = wheel;
    if (wheel) {
      let id = null, last = 0;
      const ang = (e) => { const r = wheel.getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)); };
      wheel.addEventListener('pointerdown', (e) => { e.preventDefault(); id = e.pointerId; wheel.setPointerCapture(id); last = ang(e); this.wheelHeld = true; }, { passive: false });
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
        const b = z.querySelector('#' + id), on = (v) => (e) => { e.preventDefault(); this.touch[key] = v; };
        b.addEventListener('pointerdown', on(true)); b.addEventListener('pointerup', on(false)); b.addEventListener('pointercancel', on(false)); b.addEventListener('pointerleave', on(false));
      }
      const L = z.querySelector('#ct-look'); let id = null, lx = 0, ly = 0;
      L.addEventListener('pointerdown', (e) => { id = e.pointerId; lx = e.clientX; ly = e.clientY; try { L.setPointerCapture(id); } catch {} });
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
    const pad = this.device === 'gamepad' ? this.pad() : null;
    // Controller edges are read even while a menu is open, so the held state never goes stale.
    const eReset = !!pad && this.padEdge(pad, 'reset'), eCam = !!pad && this.padEdge(pad, 'camera');
    if (this.uiCapture) {   // a menu, overlay or photo mode has focus: race controls stay neutral
      s.steer = 0; s.throttle = 0; s.brake = 0; s.drift = false; s.item = false; s.look = false; s.jump = false; s.gearUp = false; s.gearDn = false;
      s.fire = false; s.zoom = false; s.wpnNext = false; s.wpnPrev = false; s.wpnSlot = -1; s.reset = false; s.manual = !!this.manual;
      this.resetFlag = false; this.kbSteer = 0; this.btnSteer = 0;
      return s;
    }
    if (eReset) { this.resetFlag = true; this.emit('reset'); }
    if (eCam) this.emit('padcamera');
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
    if (d('accel') || d('brake') || d('left') || d('right')) this.setDevice('keyboard');

    // controller (Xbox / standard mapping); bindings in settings.padBinds. Left stick and D-pad left/right steer.
    if (pad) {
      const rs = this.stick(pad, 0, 1), dl = !!pad.buttons[14]?.pressed, dr = !!pad.buttons[15]?.pressed;
      steer = clamp(rs.x + (dr ? 1 : 0) - (dl ? 1 : 0), -1, 1);
      thr = this.padVal(pad, 'accel'); brk = this.padVal(pad, 'brake');
      drift = this.padDown(pad, 'drift'); item = this.padDown(pad, 'item'); jump = this.padDown(pad, 'jump');
      gUp = this.padDown(pad, 'shiftUp'); gDn = this.padDown(pad, 'shiftDown'); look = this.padDown(pad, 'look');
      if (this.combat) {   // fire and zoom are analog triggers by default; the right stick aims; the accel and brake buttons skip the combat ones
        const claimed = new Set(COMBAT_ACTIONS.flatMap((a) => this.padBinds[a] || []));
        const rs2 = this.stick(pad, 2, 3, 0.12), zs = zoom ? 0.45 : 1;
        this.lookX += rs2.x * 2.9 * dt * zs * this.sens; this.lookY += rs2.y * 2.2 * dt * zs * this.sens;
        fire = fire || this.padVal(pad, 'fire') > 0.35; zoom = zoom || this.padVal(pad, 'zoom') > 0.35;
        thr = this.padVal(pad, 'accel', claimed); brk = this.padVal(pad, 'brake', claimed);
        steer = clamp(rs.x, -1, 1);
        wNext = wNext || this.padDown(pad, 'weaponNext'); wPrev = wPrev || this.padDown(pad, 'weaponPrev');
        item = false; look = false; gUp = gDn = false;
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

    { const st = store.profile?.settings || {}, dz = st.steerDead ?? 0.08, a = Math.abs(steer), v = a < dz ? 0 : (a - dz) / (1 - dz); s.steer = Math.sign(steer) * Math.min(1, Math.pow(v, 1.6) * (st.steerSens ?? 0.8) * 1.25); } s.throttle = thr; s.brake = brk; s.drift = !!drift; s.item = !!item; s.look = !!look; s.jump = !!jump; s.gearUp = !!gUp; s.gearDn = !!gDn; s.manual = !!this.manual;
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

  configure({ scheme, onscreen, autoGas, manual }) { this.manual = !!manual; this.scheme = scheme === 'wheel' ? 'wheel' : 'buttons'; this.autoGas = !!autoGas; this.onscreenMode = onscreen; this.refreshOnscreen(); }
  /** Touch controls are on for touch input (Auto) or always (Always), but never while a controller is in use. They only show during a race. */
  refreshOnscreen() {
    const m = this.onscreenMode || 'auto', d = this.device;
    this.onscreen = d !== 'gamepad' && (m === 'on' || (m === 'auto' && d === 'touch'));
    const show = this.onscreen && document.body.classList.contains('racing');
    document.body.classList.toggle('touchmode', show);
    const t = document.getElementById('touch'); if (t) t.hidden = !show;
  }

  anyPress() { return this.keys.size > 0; }
}

export function keyHints(device) {
  if (device === 'touch') return { accel: 'the GAS pedal', steer: 'the wheel / arrow pads', brake: 'the BRAKE pedal', drift: 'DRIFT', item: 'ITEM', reset: 'Menu → Respawn', jump: 'JUMP', shiftUp: 'SHIFT+', shiftDn: 'SHIFT−' };
  if (device === 'gamepad') return { accel: padName('accel'), steer: 'Left stick', brake: padName('brake'), drift: padName('drift'), item: padName('item'), reset: padName('reset'), jump: padName('jump'), shiftUp: padName('shiftUp'), shiftDn: padName('shiftDown') };
  const b = effectiveBinds(store.profile?.settings?.binds), n = (...as) => as.map((a) => namesOf(b[a])).join(' ');
  return { accel: n('accel'), steer: n('left', 'right'), brake: n('brake'), drift: n('drift'), item: n('item'), reset: n('reset'), jump: n('jump'), shiftUp: n('shiftUp'), shiftDn: n('shiftDown') };
}
