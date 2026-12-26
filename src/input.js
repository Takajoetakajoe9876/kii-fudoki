// 入力：鍵盤・マウス・ゲームパッド・指。どの機器からも同じ「動作」に直して、遊びと画面へ渡す。
// 割り当ては state.settings.keys（鍵盤とマウス）と state.settings.pad（ゲームパッド）に、既定から変えた分だけを残す。
import { state } from './state.js';

// [動作, 呼び名, 鍵盤・マウスの既定, ゲームパッドの既定, 指の札の名]
export const ACTIONS = [
  ['fwd', '前へ', 'KeyW', null], ['back', '後ろへ', 'KeyS', null], ['left', '左へ', 'KeyA', null], ['right', '右へ', 'KeyD', null],
  // コントローラーの既定は『サイバーパンク2077』の徒歩の配置に合わせる。'' は既定では割り当てなし（自分で付けられる）
  ['run', '走る', 'ShiftLeft', 'B10', '走る'], ['jump', '跳ぶ', 'Space', 'B0', '跳ぶ'], ['interact', '話す・調べる・持つ', 'KeyE', 'B2', '調べる'], ['strike', '打つ・投げる', 'Mouse0', 'B7', '打つ'],
  ['sense', '勘ばたらき', 'KeyV', 'B4', '勘'], ['lantern', '提灯を出す・しまう', 'KeyF', 'B3', '提灯'], ['eat', '包みや握り飯を食べる', 'KeyR', 'B12', '飯'], ['drop', '持ち物を置く', 'KeyQ', 'B5'],
  ['auto', '歩きつづける', 'KeyG', ''], ['view', '視点を正面へ（駕籠では中と外）', 'KeyC', '', '視点'], ['zoom', '視点の寄り引き', 'KeyZ', ''],
  ['map', '地図', 'KeyM', 'B8', '地図'], ['cases', '事件帳', 'KeyK', 'B14', '事件帳'], ['codex', '風土記', 'KeyJ', 'B13'], ['menu', '品書き', 'KeyP', 'B9', '品書き'],
  ['save', '記録（保存と読み込み）', 'KeyO', '', '記録'], ['crouch', 'しゃがむ（駕籠では降りる）', 'KeyX', 'B1'], ['aim', '狙う・目を凝らす（押すあいだ）', 'KeyB', 'B6'], ['quick', '素早く打つ（駕籠では中と外）', null, 'B11'], ['call', '駕籠を呼ぶ', 'KeyH', 'B15'], ['fly', '名所へ飛ぶ', 'KeyN', '', '飛ぶ'],
];
const DEF = { keys: {}, pad: {} }, NAME = {}, TOUCH = {}; for (const [id, name, k, p, t] of ACTIONS) { DEF.keys[id] = k; if (p != null) DEF.pad[id] = p; NAME[id] = name; TOUCH[id] = t || name; }
// ほかに割り当てが無いときだけ効く、昔からの別の鍵
const ALT = { ArrowUp: 'fwd', ArrowDown: 'back', ArrowLeft: 'left', ArrowRight: 'right', ShiftRight: 'run', Tab: 'codex', Mouse2: 'interact' };
const PADN = {
  std: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'L3', 'R3', '十字上', '十字下', '十字左', '十字右'],
  ps: ['×', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', '十字上', '十字下', '十字左', '十字右'],
  nin: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '－', '＋', 'L3', 'R3', '十字上', '十字下', '十字左', '十字右'],
};
const KEYN = { Space: 'Space', ShiftLeft: 'Shift', ShiftRight: '右Shift', Enter: 'Enter', Backspace: 'BackSpace', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Mouse0: '左クリック', Mouse1: '中クリック', Mouse2: '右クリック', Mouse3: '戻るボタン', Mouse4: '進むボタン', Comma: '、', Period: '。', Slash: '/', Semicolon: ';', Quote: ':', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`', Backslash: '\\', IntlRo: 'ろ', IntlYen: '¥', CapsLock: 'Caps', Tab: 'Tab' };
const BANNED = /^(Escape|Control|Meta|Alt|F\d|OS|ContextMenu|Lang|Convert|NonConvert|KanaMode)/;
export const codeName = (c) => (!c ? '―' : KEYN[c] || c.replace(/^Key|^Digit/, '').replace(/^Numpad/, '数字盤'));
// 並びが標準でない機器（一部の無線・変換器）を、標準の並び（ボタン 16 と軸 4）へ直す。
// 十字が軸で来るもの、引き金が軸で来るもの（放したとき ±1 で止まる）を見分ける
const RAW_PS = [1, 2, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11]; let rest = null;
function normal(g) {
  const B = g.buttons.map((b) => (typeof b === 'object' ? b.pressed || b.value > 0.5 : b > 0.5)); if (g.mapping === 'standard') return { b: B.slice(0, 16), a: g.axes };
  const A = [...g.axes], ps = padKind === 'ps' && B.length < 16; if (!rest || rest.id !== g.index) rest = { id: g.index, r: A.map((v) => (Math.abs(v) > 0.9 ? v : 0)) };
  const b = Array.from({ length: 16 }, (_, i) => (ps ? RAW_PS[i] !== undefined && !!B[RAW_PS[i]] : !!B[i])); let hat = -1;
  if (A.length > 9) hat = 9; if (hat > 0) { const v = A[hat]; if (v >= -1.05 && v <= 1.05) { const k = Math.round((v + 1) * 3.5); if (Math.abs((v + 1) * 3.5 - k) < 0.12 && v !== 0) { if (k === 7 || k <= 1) b[12] = true; if (k >= 1 && k <= 3) b[15] = true; if (k >= 3 && k <= 5) b[13] = true; if (k >= 5 && k <= 7) b[14] = true; } } }
  else if (A.length >= 8) { if (A[6] < -0.5) b[14] = true; if (A[6] > 0.5) b[15] = true; if (A[7] < -0.5) b[12] = true; if (A[7] > 0.5) b[13] = true; }
  const s = []; for (let i = 2; i < Math.min(6, A.length); i++) if (!rest.r[i]) s.push(i); const [rx, ry] = ps && A.length > 5 ? [2, 5] : s;
  return { b, a: [A[0], A[1], rx == null ? 0 : A[rx], ry == null ? 0 : A[ry]] };
}
const S = () => state.settings;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const coarse = () => { try { return matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0; } catch (e) { return false; } };
const el = (tag, cls, txt) => { const e = document.createElement(tag); e.className = cls; if (txt) e.textContent = txt; return e; };

let P = null, UI = null, canvas = null, isPlaying = () => false;
const padHeld = new Set(), touchHeld = new Set(), eaten = new Set(); let prev = [], padIdx = -1, padKind = 'std', padBlocked = false, padName = '';
let capture = null, swallow = 0, lastTouch = -1e9, navT = 0, navD = '', runLatch = false, latchUsed = false, T = null, stick = null, lookId = null, pinch = null; const fingers = new Map();

export const input = {
  device: coarse() ? 'touch' : 'kbm', touchable: coarse(), auto: false, lx: 0, ly: 0, listeners: [],
  get padConnected() { return padIdx >= 0; }, get padBlocked() { return padBlocked; }, get padName() { return padName; },
  onDevice(fn) { this.listeners.push(fn); },
  setDevice(d) { if (this.device === d) return; this.device = d; document.body.dataset.input = d; if (d !== 'touch') this.dropTouch(); for (const f of this.listeners) f(d); },
  // ── 割り当て
  code(kind, a) { const m = S()[kind]; const v = m && typeof m === 'object' ? m[a] : undefined; return typeof v === 'string' ? v : DEF[kind][a] || ''; },
  actionOf(kind, code) { for (const [id] of ACTIONS) if (code && this.code(kind, id) === code) return id; return kind === 'keys' ? ALT[code] || null : null; },
  // 重なったら、相手と入れ替える。入れ替えた相手の名を返す
  bind(kind, a, code) { const m = { ...(S()[kind] || {}) }; const old = this.code(kind, a); let other = null; if (old === code) return null; for (const [id] of ACTIONS) if (id !== a && this.code(kind, id) === code) { m[id] = old; other = id; } m[a] = code; for (const k in m) if (m[k] === DEF[kind][k]) delete m[k]; S()[kind] = m; this.relabel(); return other ? NAME[other] : null; },
  resetBinds(kind) { S()[kind] = {}; this.relabel(); },
  relabel() { for (const f of this.listeners) f(this.device); },
  padLabel(c) { return !c ? '―' : PADN[padKind][+c.slice(1)] || c; },
  codeLabel(kind, c) { return kind === 'pad' ? this.padLabel(c) : codeName(c); },
  // いま使っている機器での呼び名
  label(a) { return this.device === 'touch' ? TOUCH[a] : this.device === 'pad' && a in DEF.pad ? this.padLabel(this.code('pad', a)) : a === 'menu' ? 'Esc' : codeName(this.code('keys', a)); },
  confirmLabel() { return this.device === 'pad' ? PADN[padKind][padKind === 'nin' ? 1 : 0] : this.label('interact'); },
  backLabel() { return this.device === 'pad' ? PADN[padKind][padKind === 'nin' ? 0 : 1] : 'Esc'; },
  // 次に押された鍵・ボタンを一つ受け取る
  listen(kind, cb) { capture = { kind, cb, at: performance.now() }; }, unlisten() { capture = null; }, get listening() { return !!capture; },
  // ── 遊びから読む
  down(a) { if (touchHeld.has(a) || padHeld.has(a)) return true; if (!P) return false; for (const c of P.keys) if (this.actionOf('keys', c) === a) return true; return false; },
  // 進む向き（右 x・前 z）と強さ
  move() {
    let x = 0, z = 0, m = 0; if (this.down('fwd')) z += 1; if (this.down('back')) z -= 1; if (this.down('left')) x -= 1; if (this.down('right')) x += 1; if (x || z) m = 1; else if (this.lx || this.ly) { x = this.lx; z = -this.ly; m = Math.min(1, Math.hypot(x, z)); } else if (stick && (stick.x || stick.y)) { x = stick.x; z = -stick.y; m = Math.min(1, Math.hypot(x, z)); }
    if (m && z < -0.3) this.auto = false; if (this.auto && !m) { z = 1; m = 1; } if (m) latchUsed = runLatch; else if (latchUsed) { runLatch = latchUsed = false; if (T) T.run.setAttribute('aria-pressed', 'false'); }
    return { x, z, m, run: m > 0.55 && (this.down('run') || runLatch || !!(stick && stick.far)) };
  },
  stopRun() { if (this.device === 'pad') runLatch = latchUsed = false; },
  clear() { P && P.keys.clear(); padHeld.clear(); touchHeld.clear(); this.lx = this.ly = 0; for (let i = 0; i < prev.length; i++) if (prev[i]) eaten.add(i); this.dropTouch(); },
  dropTouch() { stick = null; lookId = null; pinch = null; fingers.clear(); touchHeld.clear(); if (T) { T.base.classList.remove('is-on'); T.knob.style.transform = ''; } },
  rumble(strong = 0.5, ms = 90) {
    if (S().vibrate === false) return; if (this.device === 'touch') { try { navigator.vibrate && navigator.vibrate(Math.min(40, ms / 3)); } catch (e) { /* 震えない機種 */ } return; } if (this.device !== 'pad') return;
    try { const g = navigator.getGamepads()[padIdx], v = g && g.vibrationActuator; if (v && v.playEffect) { const p = v.playEffect('dual-rumble', { startDelay: 0, duration: ms, weakMagnitude: Math.min(1, strong * 0.8), strongMagnitude: strong }); if (p && p.catch) p.catch(() => {}); } else if (g && g.hapticActuators && g.hapticActuators[0]) g.hapticActuators[0].pulse(strong, ms); } catch (e) { /* 震えない機種 */ }
  },
  look(dx, dy) { P.cy -= dx; P.cp = clamp(P.cp + dy * (S().invertY ? -1 : 1), -0.75, 1.25); },
  // 動作を起こす。画面が先に受け、残りを遊びへ
  act(a) { if (!a) return; if (UI.act(a)) return; if (!P.active) return; if (a === 'auto') { this.auto = !this.auto; return; } if (a === 'zoom') { P.dist = P.dist < 3 ? 4.2 : P.dist < 5.5 ? 7.5 : 2.4; return; } if (P.onAct) P.onAct(a); },

  attach(o) {
    P = o.player; UI = o.ui; canvas = o.canvas; isPlaying = o.playing; document.body.dataset.input = this.device;
    addEventListener('keydown', (e) => this.keydown(e)); addEventListener('keyup', (e) => P.keys.delete(e.code)); addEventListener('blur', () => this.clear());
    // マウス。掴めない場所では、押したまま動かして見回す
    const ghost = () => performance.now() - lastTouch < 900; let drag = null;
    addEventListener('mousedown', (e) => { if (ghost()) return; if (capture && capture.kind === 'keys') { e.preventDefault(); e.stopPropagation(); swallow = performance.now(); const c = capture; capture = null; c.cb('Mouse' + e.button); return; } this.setDevice('kbm'); }, true);
    for (const t of ['click', 'contextmenu', 'auxclick']) addEventListener(t, (e) => { if (performance.now() - swallow < 500) { e.preventDefault(); e.stopPropagation(); } }, true);
    document.addEventListener('mousemove', (e) => { if (!P.active || ghost()) return; const s = 0.0024 * (S().sens || 1); if (document.pointerLockElement === canvas) this.look(e.movementX * s, e.movementY * s); else if (drag) { drag.m += Math.abs(e.movementX) + Math.abs(e.movementY); this.look(e.movementX * s * 1.6, e.movementY * s * 1.6); } });
    canvas.addEventListener('mousedown', (e) => { if (!P.active || ghost()) return; if (document.pointerLockElement === canvas) { P.keys.add('Mouse' + e.button); this.act(this.actionOf('keys', 'Mouse' + e.button)); } else { drag = { m: 0, b: e.button }; P.lock(); } });
    addEventListener('mouseup', (e) => { P.keys.delete('Mouse' + e.button); if (drag && drag.m < 5 && P.active && document.pointerLockElement !== canvas) this.act(this.actionOf('keys', 'Mouse' + drag.b)); drag = null; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault()); canvas.addEventListener('wheel', (e) => { e.preventDefault(); P.dist = clamp(P.dist * (1 + Math.sign(e.deltaY) * 0.1), 1.6, 11); }, { passive: false });
    this.touches();
  },
  keydown(e) {
    if (e.isComposing) return; const c = e.code;
    if (capture) { e.preventDefault(); const k = capture; if (c === 'Escape') { capture = null; k.cb(null); } else if (k.kind === 'keys' && !e.repeat) { capture = null; k.cb(BANNED.test(c) ? false : c); } return; }
    if (!(e.metaKey || e.ctrlKey || e.altKey) && this.device !== 'kbm' && c) this.setDevice('kbm');
    const a = this.actionOf('keys', c); if (UI.key(e, a)) return; if (!P.active || e.metaKey || e.ctrlKey || e.altKey) return;
    if (a || ['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c)) e.preventDefault(); if (!e.repeat) { P.keys.add(c); this.act(a); }
  },

  // ── ゲームパッド。毎フレーム読む
  update(dt) {
    let list = null; if (!padBlocked) try { list = navigator.getGamepads ? navigator.getGamepads() : null; } catch (e) { padBlocked = true; }
    let g = null; if (list) { const live = [...list].filter((q) => q && q.connected !== false); g = live.find((q) => q.index === padIdx) || live[0] || null; for (const q of live) if (q !== g && q.buttons.some((b) => b.pressed)) { g = q; prev = []; break; } }
    if (!g) { if (padIdx >= 0) { padIdx = -1; rest = null; prev = []; padHeld.clear(); this.lx = this.ly = 0; UI.toast('コントローラーが外れた', 'bad'); if (this.device === 'pad') this.setDevice(this.touchable ? 'touch' : 'kbm'); if (P.active) UI.openMenu(); } return; }
    if (padIdx !== g.index) { padIdx = g.index; padName = String(g.id || ''); padKind = /xbox|045e|xinput/i.test(padName) ? 'std' : /sony|dualsense|dualshock|054c|playstation|wireless controller/i.test(padName) ? 'ps' : /nintendo|057e|joy-?con|switch|pro controller/i.test(padName) ? 'nin' : 'std'; prev = []; UI.toast('コントローラーがつながった。題字も会話も、すべてこれで操れる', 'good'); this.relabel(); }
    const dz = clamp(S().dead ?? 0.15, 0.02, 0.6); const N = normal(g); const st = (x, y) => { const m = Math.hypot(x || 0, y || 0); if (m < dz) return [0, 0]; const k = Math.min(1, (m - dz) / (0.96 - dz)) / m; return [x * k, y * k]; };
    let L = st(N.a[0], N.a[1]), R = st(N.a[2], N.a[3]); if (S().swapSticks) [L, R] = [R, L]; const blocked = UI.isBlocking();
    if (L[0] || L[1] || R[0] || R[1]) this.setDevice('pad');
    const now = N.b; padHeld.clear();
    for (let i = 0; i < now.length; i++) {
      if (!now[i]) { eaten.delete(i); prev[i] = false; continue; } const edge = !prev[i]; prev[i] = true; if (edge) { this.setDevice('pad'); if (capture && capture.kind === 'pad') { if (i < 16) { const c = capture; capture = null; eaten.add(i); c.cb('B' + i); } continue; } }
      const a = this.actionOf('pad', 'B' + i);
      if (blocked) { eaten.add(i); if (edge && !capture) this.padUi(i, a); } else if (!eaten.has(i) && a) { padHeld.add(a); if (edge) { if (a === 'run') runLatch = !runLatch; this.act(a); if (UI.isBlocking()) eaten.add(i); } }
    }
    if (capture) { if (capture.kind === 'pad' && performance.now() - capture.at > 7000) { const c = capture; capture = null; c.cb(null); } this.lx = this.ly = 0; return; }
    if (blocked || UI.isBlocking()) {
      this.lx = this.ly = 0; const pm = UI.padMap(L[0], L[1], R[1], dt, R[0]); if (pm === true) L = [0, 0]; else if (!pm && R[1]) UI.scroll(R[1] * 900 * dt);
      const dx = (now[15] ? 1 : 0) - (now[14] ? 1 : 0) || (Math.abs(L[0]) > 0.6 && Math.abs(L[0]) > Math.abs(L[1]) ? Math.sign(L[0]) : 0), dy = (now[13] ? 1 : 0) - (now[12] ? 1 : 0) || (Math.abs(L[1]) > 0.6 && Math.abs(L[1]) >= Math.abs(L[0]) ? Math.sign(L[1]) : 0), d = dx + ',' + dy;
      if (d !== navD) { navD = d; navT = 0.36; if (dx || dy) UI.nav(dx, dy); } else if (dx || dy) { navT -= dt; if (navT <= 0) { navT = 0.1; UI.nav(dx, dy); } } return;
    }
    navD = ''; this.lx = L[0]; this.ly = L[1]; const sp = 2.6 * (S().padSens ?? 1) * dt, cv = (v) => Math.sign(v) * Math.pow(Math.abs(v), 1.6); if (P.active && (R[0] || R[1])) this.look(cv(R[0]) * sp, cv(R[1]) * sp * 0.75);
  },
  padUi(i, a) { if (i === 2 && UI.flyKey()) return; const ok = padKind === 'nin' ? 1 : 0, no = padKind === 'nin' ? 0 : 1; if (i === ok || (i === 2 && UI.talking())) UI.confirm(); else if (i === no) UI.back(); else if (i === 4 || i === 5) UI.tab(i === 4 ? -1 : 1); else if (i === 9) UI.back(true); else if (i === 3 || (i < 12 && a === 'save')) UI.records(); else if (i < 12 && (a === 'map' || a === 'cases' || a === 'codex')) UI.act(a); },

  // ── 指
  buildTouch() {
    const box = el('div', 'kii-touch'); box.setAttribute('aria-label', '指で操る札'); T = { box }; T.base = el('div', 'kii-stick'); T.knob = el('i', ''); T.base.append(T.knob); box.append(T.base);
    const b = (a, cls, txt, tap) => { const e = el('button', 'kii-tb ' + cls, txt || TOUCH[a]); e.type = 'button'; e.dataset.a = a; if (tap) { e.addEventListener('click', (ev) => { ev.stopPropagation(); tap(); }); } else { e.addEventListener('pointerdown', (ev) => { ev.preventDefault(); lastTouch = performance.now(); this.setDevice('touch'); try { e.setPointerCapture(ev.pointerId); } catch (er) { /* 掴めなくても続ける */ } e.classList.add('is-down'); if (a === 'run') { runLatch = !runLatch; e.setAttribute('aria-pressed', String(runLatch)); return; } touchHeld.add(a); this.act(a); }); const up = () => { e.classList.remove('is-down'); touchHeld.delete(a); }; e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up); e.addEventListener('lostpointercapture', up); } return e; };
    const pad = el('div', 'kii-tpad'); pad.append(b('interact', 'is-main a1'), b('strike', 'is-main a2'), b('jump', 'a3'), T.run = b('run', 'a4'), b('sense', 'a5'), b('lantern', 'a6'), T.view = b('view', 'a7'));
    const top = el('div', 'kii-ttop'); const go = (a) => () => this.act(a); top.append(b('map', '', '', go('map')), b('fly', '', '', go('fly')), b('cases', '', '', go('cases')), b('save', '', '', go('save')), b('menu', '', '', go('menu')));
    const d = document.documentElement, can = (document.fullscreenEnabled || document.webkitFullscreenEnabled) && (d.requestFullscreen || d.webkitRequestFullscreen); if (can) top.append(b('full', '', '全画面', () => this.fullscreen()));
    box.append(top, pad); return box;
  },
  fullscreen() { try { const d = document.documentElement; let p; if (document.fullscreenElement || document.webkitFullscreenElement) p = (document.exitFullscreen || document.webkitExitFullscreen).call(document); else p = (d.requestFullscreen || d.webkitRequestFullscreen).call(d); if (p && p.catch) p.catch(() => UI.toast('この場所では全画面にできない')); } catch (e) { UI.toast('この場所では全画面にできない'); } },
  showTouch(on) { if (T) T.box.hidden = !on; if (!on) this.dropTouch(); },
  touches() {
    const rad = 52; canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return; e.preventDefault(); lastTouch = performance.now(); this.setDevice('touch'); if (!P.active) return; try { canvas.setPointerCapture(e.pointerId); } catch (er) { /* 続ける */ }
      const x = e.clientX, y = e.clientY; fingers.set(e.pointerId, { x, y });
      if (!stick && x < innerWidth * 0.45 && y > innerHeight * 0.3) { stick = { id: e.pointerId, x0: x, y0: y, x: 0, y: 0, far: false }; if (T) { const r = T.box.getBoundingClientRect(); T.base.style.left = `${x - r.left}px`; T.base.style.top = `${y - r.top}px`; T.base.classList.add('is-on'); } }
      else if (lookId == null) lookId = e.pointerId; else if (!pinch) { const q = fingers.get(lookId); if (q) pinch = { id: e.pointerId, d: Math.hypot(q.x - x, q.y - y), dist: P.dist }; }
    });
    canvas.addEventListener('pointermove', (e) => {
      const f = fingers.get(e.pointerId); if (!f) return; lastTouch = performance.now(); const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY; if (!P.active) return;
      if (stick && stick.id === e.pointerId) { let sx = f.x - stick.x0, sy = f.y - stick.y0; const m = Math.hypot(sx, sy), k = m > rad ? rad / m : 1; sx *= k; sy *= k; const mm = Math.min(m, rad); const z = mm < 7 ? 0 : (mm - 7) / (rad - 7) / (mm || 1); stick.x = sx * z; stick.y = sy * z; stick.far = m > rad * 1.7; if (T) { T.knob.style.transform = `translate(${sx}px,${sy}px)`; T.base.classList.toggle('is-far', stick.far); } return; }
      if (pinch) { const a = fingers.get(lookId), b = fingers.get(pinch.id); if (a && b) P.dist = clamp(pinch.dist * pinch.d / Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), 1.6, 11); return; }
      if (e.pointerId === lookId) { const s = 0.0062 * (S().sens || 1) * Math.min(1.4, 700 / Math.max(420, Math.min(innerWidth, innerHeight) * 1.6)); this.look(dx * s, dy * s * 0.8); }
    });
    const up = (e) => { if (!fingers.delete(e.pointerId)) return; lastTouch = performance.now(); if (stick && stick.id === e.pointerId) { stick = null; if (T) { T.base.classList.remove('is-on', 'is-far'); T.base.style.left = T.base.style.top = ''; T.knob.style.transform = ''; } } else if (pinch && (e.pointerId === pinch.id || e.pointerId === lookId)) { lookId = e.pointerId === lookId ? pinch.id : lookId; pinch = null; } else if (e.pointerId === lookId) lookId = null; };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false }); canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') { lastTouch = performance.now(); this.setDevice('touch'); } }, true);
    for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false }); let lt = 0; document.addEventListener('touchend', (e) => { const n = performance.now(); if (n - lt < 320 && !(e.target.closest && e.target.closest('button,input,summary,.kii-map-canvas'))) e.preventDefault(); lt = n; }, { passive: false });
  },
};
export const actionName = (a) => NAME[a];
