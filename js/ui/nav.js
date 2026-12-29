// Controller and keyboard navigation for every menu, overlay and modal.
//   Controller: D-pad / left stick move focus to the nearest element in that direction; A activates; B goes back;
//   LB / RB switch the tab row; right stick (or LT / RT) scrolls; Y opens the party dock (or types a space in the
//   gamepad keyboard); Start pauses (or confirms the gamepad keyboard).
//   Keyboard: arrows / WASD move, Enter / Space activate, Backspace goes back. Esc stays the game's pause / back key.
// Focus is only managed while a menu, overlay or modal is open. During a race the layer does nothing except
// forward Start (pause), and input.uiCapture keeps race controls neutral while any overlay is up.
import { clamp } from '../core/util.js';
import { PAINTS } from '../core/vehicles.js';

const SEL = 'button, a[href], input, select, textarea, [role="button"], [role="tab"], [role="slider"], [data-nav], [data-act], [data-dk], .mitem, .opt, .tile, .mrow, .mcard, .tcard, .pcard, .vbtn, .sw, .ev, .sd, .md';
const GROUPS = '[data-nav-tabs], .tabs, .gtabs, [role="tablist"]';
const DIRS = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
const TEXT_TYPES = ['text', 'search', 'password', 'email', 'url', 'tel', 'number', ''];
export const isTextField = (t) => !!t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && TEXT_TYPES.includes(t.type)));
const LETTERS = [['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'], ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'], ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', '-'], ['z', 'x', 'c', 'v', 'b', 'n', 'm', '_', '.', '@'], ['shift', 'space', 'bksp', 'done', 'cancel']];
const NUMBERS = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['-', '0', '.'], ['bksp', 'done', 'cancel']];
const FN_LABEL = { shift: '⇧', space: 'Space', bksp: '⌫', done: 'Done', cancel: 'Cancel' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class Nav {
  constructor(app) {
    this.app = app; this.root = app.root;
    this.navring = false; this.moving = false; this.identity = null; this.lastSig = ''; this.lastIdx = 0;
    this.prev = {}; this.rep = {}; this.btnPrev = []; this.kbTarget = null; this.kbClosedFor = null; this.kbShift = false;
    this.dragging = false; this.pending = false; this.last = performance.now();
    this.mo = new MutationObserver(() => this.schedule());
    this.mo.observe(this.root, { childList: true, subtree: true });
    this.mo.observe(document.body, { childList: true });
    addEventListener('keydown', (e) => this.onKey(e));
    addEventListener('pointerdown', () => this.setRing(false), { capture: true, passive: true });
    document.addEventListener('focusin', (e) => this.onFocusIn(e));
    document.addEventListener('focusout', (e) => { if (e.target === this.kbClosedFor) this.kbClosedFor = null; });
    const loop = (t) => {
      const dt = Math.min(0.1, Math.max(0, (t - this.last) / 1000)); this.last = t;
      try { this.pollPad(dt); } catch (err) { console.error(err); }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    this.schedule();
  }

  // ------------------------------------------------------------ scope: which elements are navigable right now
  /** The active layer: gamepad keyboard, dock panel, photo / replay bar, topmost overlay, or the screen. null during a race. */
  scope() {
    const app = this.app, root = this.root;
    const kb = document.getElementById('padkb');
    if (kb) return { kind: 'kb', roots: [kb], id: kb };
    const dock = document.getElementById('dk-panel');
    if (dock && !dock.hidden && document.getElementById('dock')?.dataset.open === '1' && !app.raceCtl) return { kind: 'dock', roots: [dock], id: dock };
    const modal = document.getElementById('photo') || document.getElementById('replay');
    if (modal) return { kind: 'overlay', roots: [modal], id: modal };
    const ovs = [...root.querySelectorAll('.overlay')].filter((o) => this.visible(o));
    if (ovs.length) { const ov = ovs[ovs.length - 1]; return { kind: 'overlay', roots: [ov], id: ov }; }
    if (app.raceCtl) return null;
    return { kind: 'screen', roots: [root, document.getElementById('dk-pill')].filter(Boolean), id: root.firstElementChild || root };
  }
  visible(el) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4;
  }
  /** Enabled, visible, focusable elements inside the given roots, in document order. */
  candidates(roots) {
    const out = [], seen = new Set();
    for (const r of roots) {
      if (!r) continue;
      for (let el of r.querySelectorAll(SEL)) {
        if (el.tagName === 'LABEL') { el = el.querySelector('input'); if (!el) continue; }   // a colour swatch label -> its colour input
        if (seen.has(el)) continue; seen.add(el);
        if (el.disabled || el.closest('[hidden],[inert],[data-nav="off"]')) continue;
        if (el.tagName === 'INPUT' && el.type === 'hidden') continue;
        if (!this.visible(el)) continue;
        if (!/^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && el.tabIndex < 0) el.tabIndex = 0;
        out.push(el);
      }
    }
    return out;
  }
  active(sc) { const a = document.activeElement; return a && a !== document.body && sc.roots.some((r) => r.contains(a)) ? a : null; }
  primaryOf(list) { return list.find((e) => e.matches('[data-nav-primary]')) || list.find((e) => e.matches('.btn.primary')) || list[0]; }
  findIn(roots, sel) { for (const r of roots) for (const el of r.querySelectorAll(sel)) if (!el.disabled && this.visible(el)) return el; return null; }
  canScroll(e) { return e.scrollHeight > e.clientHeight + 8 && /(auto|scroll)/.test(getComputedStyle(e).overflowY); }
  scrollBoxOf(el) { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (this.canScroll(p)) return p; return null; }
  firstScroller(roots) { for (const r of roots) { if (this.canScroll(r)) return r; for (const e of r.querySelectorAll('*')) if (this.canScroll(e)) return e; } return null; }
  sig(el) { return el.tagName + '|' + Object.entries(el.dataset || {}).map(([k, v]) => k + '=' + v).join('&') + '|' + el.id + '|' + (el.textContent || '').trim().slice(0, 24); }

  // ------------------------------------------------------------ focus
  setRing(on) { this.navring = on; document.body.classList.toggle('navring', on); }
  mark(el) { for (const x of document.querySelectorAll('.nav-focus')) if (x !== el) x.classList.remove('nav-focus'); el.classList.add('nav-focus'); }
  focusEl(el) {
    if (!el) return;
    this.moving = true;
    try { el.focus({ preventScroll: true }); } catch {}
    this.moving = false;
    this.lastSig = this.sig(el); this.mark(el);
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch {}
  }
  focusAt(list, el) { if (!el) return; this.lastIdx = list.indexOf(el); this.focusEl(el); }
  schedule() {
    if (this.pending) return;
    this.pending = true;
    setTimeout(() => { this.pending = false; try { this.sync(); } catch (e) { console.error(e); } }, 16);
  }
  /** New layer: focus its primary action. Same layer, focus lost (element re-rendered): put it back where it was. */
  sync() {
    const sc = this.scope();
    if (!sc) { this.identity = null; return; }
    const list = this.candidates(sc.roots), a = document.activeElement;
    const inside = !!a && a !== document.body && sc.roots.some((r) => r.contains(a));
    if (sc.id !== this.identity) {
      this.identity = sc.id;
      if (!inside) this.focusAt(list, this.primaryOf(list));
      return;
    }
    if (!inside && this.navring && list.length) {
      const hit = list.find((e) => this.sig(e) === this.lastSig) || list[Math.min(this.lastIdx, list.length - 1)];
      this.focusAt(list, hit);
    }
  }
  onFocusIn(e) {
    const t = e.target;
    if (t && t.classList) this.mark(t);
    // a text field focused by the app itself (not by a D-pad move) opens the gamepad keyboard while a controller is in use
    if (!this.moving && this.app.input.device === 'gamepad' && isTextField(t) && t !== this.kbClosedFor && !this.kbEl()) this.openKb(t);
  }

  // ------------------------------------------------------------ moves and actions
  /** Spatial move: the nearest element in the direction, preferring the same row or column. */
  move(sc, dx, dy, from) {
    const list = this.candidates(sc.roots);
    if (!list.length) return;
    const cur = from && list.includes(from) ? from : null;
    if (!cur) { this.focusAt(list, this.primaryOf(list)); return; }
    const r0 = cur.getBoundingClientRect(), cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2;
    let best = null, bs = Infinity;
    for (const el of list) {
      if (el === cur) continue;
      const r = el.getBoundingClientRect(), ex = r.left + r.width / 2 - cx, ey = r.top + r.height / 2 - cy;
      const along = ex * dx + ey * dy;
      if (along < 4) continue;
      const perp = Math.abs(ex * dy) + Math.abs(ey * dx);
      const overlap = dx ? (r.top < r0.bottom - 4 && r.bottom > r0.top + 4) : (r.left < r0.right - 4 && r.right > r0.left + 4);
      const score = along + perp * (overlap ? 0.6 : 2.2);
      if (score < bs) { bs = score; best = el; }
    }
    if (best) { this.focusAt(list, best); return; }
    const box = this.scrollBoxOf(cur);   // nothing that way: scroll the box the element sits in
    if (box) { box.scrollTop += dy * 160; box.scrollLeft += dx * 160; }
  }
  dir(dx, dy) {
    const sc = this.scope(); if (!sc) return;
    const cur = this.active(sc);
    if (cur && dx && this.adjust(cur, dx)) return;
    this.move(sc, dx, dy, cur);
  }
  /** Left / right on a slider, number field or colour field changes its value. Returns true when it did. */
  adjust(el, dx) {
    if (el.tagName !== 'INPUT') return false;
    if (el.type === 'range') {
      const st = +el.step > 0 ? +el.step : Math.max(1, (+el.max - +el.min) / 50);
      el.value = clamp(+el.value + dx * st, +el.min, +el.max); return this.fire(el);
    }
    if (el.type === 'number') {
      const st = +el.step > 0 ? +el.step : 1, lo = el.min === '' ? -Infinity : +el.min, hi = el.max === '' ? Infinity : +el.max;
      el.value = String(clamp((parseInt(el.value, 10) || 0) + dx * st, lo, hi)); return this.fire(el);
    }
    if (el.type === 'color') {   // steps through the palette
      const hex = PAINTS.map((p) => p.color.toLowerCase()), i = hex.indexOf(el.value.toLowerCase());
      const n = i < 0 ? (dx > 0 ? 0 : hex.length - 1) : (i + dx + hex.length) % hex.length;
      el.value = hex[n]; return this.fire(el);
    }
    return false;
  }
  fire(el) { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true; }
  activate() {
    const sc = this.scope(); if (!sc) return;
    const cur = this.active(sc);
    if (!cur) { const list = this.candidates(sc.roots); this.focusAt(list, this.primaryOf(list)); return; }
    if (isTextField(cur)) { this.openKb(cur); return; }
    if (cur.tagName === 'SELECT') { cur.selectedIndex = (cur.selectedIndex + 1) % cur.options.length; this.fire(cur); return; }
    if (cur.tagName === 'INPUT' && cur.type === 'range') return;
    cur.click();
  }
  back() {
    if (this.kbEl()) return this.closeKb();
    const dock = document.getElementById('dk-panel');
    if (dock && !dock.hidden && document.getElementById('dock')?.dataset.open === '1' && !this.app.raceCtl) { dock.querySelector('[data-dk="close"]')?.click(); return; }
    const sc = this.scope(); if (!sc) return;
    const b = this.findIn(sc.roots, '[data-nav-back], [data-p="resume"], [data-act="close"], [data-act="back"], .back');
    if (b) { b.click(); return; }
    if (sc.kind === 'overlay' && document.getElementById('photo')) { this.app.exitPhoto?.(); return; }
    if (sc.kind === 'overlay' && document.getElementById('replay')) { this.app.exitReplay?.(); return; }
    if (sc.kind === 'screen') this.app.getBack?.()?.();
  }
  /** Y: open or close the party dock. */
  toggleDock() {
    const party = this.app.party; if (!party || this.app.raceCtl) return;
    const open = document.getElementById('dock')?.dataset.open === '1';
    if (open) { party.collapse(); document.getElementById('dk-pill')?.focus({ preventScroll: true }); } else party.expand();
    this.identity = null; this.schedule();
  }
  /** LB / RB: the tab row that holds focus (or the first one in the layer). */
  switchTab(step) {
    const sc = this.scope(); if (!sc) return;
    const cur = this.active(sc);
    const groups = sc.roots.flatMap((r) => [...r.querySelectorAll(GROUPS)]).filter((g) => this.visible(g));
    const group = (cur && groups.find((g) => g.contains(cur))) || groups[0];
    if (!group) return;
    const tabs = [...group.querySelectorAll('button')].filter((b) => !b.disabled && this.visible(b));
    if (tabs.length < 2) return;
    const ai = Math.max(0, tabs.findIndex((t) => t.classList.contains('on') || t.classList.contains('active') || t.getAttribute('aria-selected') === 'true'));
    const next = tabs[(ai + step + tabs.length) % tabs.length];
    next.click();
    if (next.isConnected) this.focusEl(next);
  }
  scrollBy(px) {
    const sc = this.scope(); if (!sc) return;
    const cur = this.active(sc);
    const box = (cur && this.scrollBoxOf(cur)) || this.firstScroller(sc.roots);
    if (box) box.scrollTop += px;
  }
  handlePause() {   // called by the game's pause / back event: closes the gamepad keyboard first
    if (this.kbEl()) { this.closeKb(); return true; }
    return false;
  }

  // ------------------------------------------------------------ gamepad keyboard (text entry)
  kbEl() { return document.getElementById('padkb'); }
  openKb(input) {
    if (this.kbEl() || !input.isConnected) return;
    this.kbTarget = input; this.kbShift = false;
    const rows = input.type === 'number' ? NUMBERS : LETTERS;
    const label = input.getAttribute('aria-label') || input.placeholder || input.name || 'Type';
    const ov = document.createElement('div');
    ov.id = 'padkb'; ov.className = 'padkb';
    ov.innerHTML = `<div class="pk-panel panel modal" role="dialog" aria-label="On-screen keyboard">
      <div class="pk-title">${esc(label)}</div>
      <div class="pk-val" id="pk-val"></div>
      <div class="pk-grid">${rows.map((r) => `<div class="pk-row">${r.map((k) => this.keyBtn(k)).join('')}</div>`).join('')}</div>
      <div class="pk-hint">A type · X delete · Y space · Start done · B cancel</div></div>`;
    ov.addEventListener('click', (e) => { const b = e.target.closest('[data-pk]'); if (b) this.pk(b.dataset.pk); });
    document.body.appendChild(ov);
    this.refreshVal();
    this.focusEl(ov.querySelector('[data-pk="q"], [data-pk="1"], .nk'));
  }
  keyBtn(k) {
    const fn = FN_LABEL[k];
    return `<button type="button" class="nk${fn ? ' fn' : ''}${k === 'space' ? ' wide' : ''}" data-pk="${k}" aria-label="${esc(fn || k)}">${esc(fn || k)}</button>`;
  }
  refreshVal() {
    const v = document.getElementById('pk-val'), t = this.kbTarget; if (!v || !t) return;
    const shown = t.type === 'password' ? '•'.repeat(t.value.length) : t.value;
    v.textContent = shown || t.placeholder || ' ';
    v.classList.toggle('dim', !shown);
    document.querySelectorAll('#padkb [data-pk]').forEach((b) => { const k = b.dataset.pk; if (k.length === 1 && /[a-z]/.test(k)) b.textContent = this.kbShift ? k.toUpperCase() : k; });
  }
  pk(k) {
    if (!this.kbTarget) return this.closeKb();
    if (k === 'done') return this.confirmKb();
    if (k === 'cancel') return this.closeKb();
    if (k === 'bksp') return this.edit('', true);
    if (k === 'space') return this.edit(' ');
    if (k === 'shift') { this.kbShift = !this.kbShift; this.refreshVal(); return; }
    this.edit(this.kbShift ? k.toUpperCase() : k);
  }
  edit(ch, back = false) {
    const t = this.kbTarget; if (!t) return;
    let v = t.value, s = t.selectionStart ?? v.length, e = t.selectionEnd ?? s, pos;
    if (back) { if (s === e) s = Math.max(0, s - 1); v = v.slice(0, s) + v.slice(e); pos = s; }
    else {
      if (t.type === 'number' && !/^[0-9.-]$/.test(ch)) return;
      if (t.maxLength > 0 && v.length - (e - s) + ch.length > t.maxLength) return;
      v = v.slice(0, s) + ch + v.slice(e); pos = s + ch.length;
    }
    t.value = v;
    try { t.setSelectionRange(pos, pos); } catch {}
    t.dispatchEvent(new Event('input', { bubbles: true }));
    this.refreshVal();
  }
  closeKb() {
    const ov = this.kbEl(); if (!ov) return;
    const t = this.kbTarget; this.kbTarget = null; ov.remove();
    if (t && t.isConnected) { this.kbClosedFor = t; this.focusEl(t); }
  }
  /** Start / Done: move on to the next empty field of the form, or submit the form. Without a form, move down. */
  confirmKb() {
    const t = this.kbTarget; this.closeKb();
    if (!t || !t.isConnected) return;
    const f = t.form;
    if (f) {
      const empty = [...f.querySelectorAll('input, textarea')].find((i) => i !== t && isTextField(i) && !i.value && !i.disabled && this.visible(i));
      if (empty) { this.focusEl(empty); return; }
      if (typeof f.requestSubmit === 'function') f.requestSubmit(); else f.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      return;
    }
    const sc = this.scope(); if (sc) this.move(sc, 0, 1, t);
  }

  // ------------------------------------------------------------ keyboard
  onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape') return;   // the game's pause / back event (main.js) handles Esc, including the gamepad keyboard
    const sc = this.scope(); if (!sc) return;
    const t = e.target, textish = isTextField(t), type = t?.type || '';
    const d = DIRS[e.code];
    if (d) {
      const horiz = d[0] !== 0;
      if (textish && type !== 'number' && horiz) return;   // the caret moves
      e.preventDefault(); this.setRing(true);
      this.dir(d[0], d[1]);
      return;
    }
    if (e.code === 'Backspace' && !textish) { e.preventDefault(); this.setRing(true); this.back(); return; }
    if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') {
      if (textish || !t) return;
      if (t.tagName === 'BUTTON' || t.tagName === 'A' || (t.tagName === 'INPUT' && /^(button|submit|reset|checkbox|radio)$/.test(t.type))) return;   // the browser clicks these
      e.preventDefault(); this.setRing(true); this.activate();
    }
  }

  // ------------------------------------------------------------ controller
  pollPad(dt) {
    const input = this.app.input, p = input.pad();
    if (!p) { this.prev = {}; this.btnPrev = []; this.rep = {}; return; }
    const pressed = (i) => { const b = p.buttons[i]; return !!b && (b.pressed || b.value > 0.5); };
    const ls = input.stick(p, 0, 1, 0.5), rs = input.stick(p, 2, 3, 0.15);
    const now = {
      up: pressed(12) || ls.y < -0.5, dn: pressed(13) || ls.y > 0.5, lf: pressed(14) || ls.x < -0.5, rt: pressed(15) || ls.x > 0.5,
      a: pressed(0), b: pressed(1), x: pressed(2), y: pressed(3), lb: pressed(4), rb: pressed(5), pause: input.padDown(p, 'pause'),
    };
    // Raw button presses, for the controller-binding screen.
    const edges = [];
    for (let i = 0; i < p.buttons.length; i++) { const dn = pressed(i); if (dn && !this.btnPrev[i]) edges.push(i); this.btnPrev[i] = dn; }
    if (input.padCapture) { if (edges.length) input.padCapture(edges[0]); this.prev = {}; return; }
    const rise = (k) => now[k] && !this.prev[k];
    // Directions repeat while held: first step at once, then after 0.4 s, every 0.1 s.
    const step = (k) => {
      if (!now[k]) { this.rep[k] = 0; return false; }
      if (!this.prev[k]) { this.rep[k] = 0.4; return true; }
      this.rep[k] -= dt; if (this.rep[k] <= 0) { this.rep[k] = 0.1; return true; }
      return false;
    };
    const R = step('rt'), L = step('lf'), D = step('dn'), U = step('up');
    const A = rise('a'), B = rise('b'), X = rise('x'), Y = rise('y'), LB = rise('lb'), RB = rise('rb'), PAUSE = rise('pause');
    this.prev = now;

    const sc = this.scope();
    input.uiCapture = !!sc && sc.kind !== 'screen';   // a menu, overlay or photo mode has focus: race controls go neutral
    const photo = !!document.getElementById('photo') && !!this.app.photoOn, replay = !!document.getElementById('replay');
    // Start pauses in a race and opens or closes the pause menu. Where a menu uses the same button as pause, the menu wins.
    if (PAUSE) {
      const shares = sc && sc.kind === 'screen' && input.padBinds.pause.some((i) => i === 0 || i === 1);
      if (!shares) { if (this.kbEl()) this.confirmKb(); else input.emit('pause'); }
    }
    if (!sc) return;
    const any = R || L || D || U || A || B || X || Y || LB || RB;
    if (any) this.setRing(true);
    if (photo) this.photoPad(input, p, dt, input.stick(p, 0, 1, 0.16), now, rise);
    if (R || L) this.dir(R ? 1 : -1, 0);
    if (D || U) this.dir(0, D ? 1 : -1);
    if (A) this.activate();
    if (B) this.back();
    if (X && this.kbEl()) this.pk('bksp');
    if (Y) {
      if (this.kbEl()) this.pk('space');
      else if (replay) document.getElementById('rp-play')?.click();
      else if (!photo) this.toggleDock();
    }
    if ((LB || RB) && !photo && !this.kbEl()) this.switchTab(LB ? -1 : 1);
    if (!this.kbEl() && !photo) {
      const rt = p.buttons[7]?.value || 0, lt = p.buttons[6]?.value || 0;
      const px = (rs.y + rt - lt) * 900 * dt;   // right stick, or the triggers, scroll
      if (px) this.scrollBy(px);
    }
    // Garage: the right stick turns the car on its stand.
    if (document.getElementById('stage') && sc.kind === 'screen' && this.app.game) {
      if (Math.abs(rs.x) > 0) { if (!this.dragging) { this.app.game.garageDrag(0, true); this.dragging = true; } this.app.game.garageDrag(rs.x * 2.6 * dt); }
      else this.dragging = false;
    }
  }
  /** Photo mode: left stick orbits, triggers move the camera in and out, LB / RB raise and lower it, X captures, Y changes filter. */
  photoPad(input, p, dt, ls, now, rise) {
    const ph = this.app.game?.photo; if (!ph) return;
    const rt = p.buttons[7]?.value || 0, lt = p.buttons[6]?.value || 0;
    ph.yaw -= ls.x * 1.8 * dt;
    ph.pitch = clamp(ph.pitch + ls.y * 1.2 * dt, -0.1, 1.45);
    ph.dist = clamp(ph.dist * (1 + (rt - lt) * 0.9 * dt), 2.4, 24);
    ph.h = clamp(ph.h + ((now.rb ? 1 : 0) - (now.lb ? 1 : 0)) * 1.6 * dt, -0.5, 4);
    if (rise('x')) document.getElementById('ph-shot')?.click();
    if (rise('y')) {
      const opts = [...document.querySelectorAll('#ph-f .opt')];
      if (opts.length) { const i = opts.findIndex((o) => o.classList.contains('on')); opts[(i + 1) % opts.length].click(); }
    }
  }
}
