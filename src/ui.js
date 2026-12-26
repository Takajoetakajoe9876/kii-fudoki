// 画面（DOM と 2D canvas）。HUD、題字、会話、調べ書き、地図、風土記、品書き。
// 3D には触れない。`#ui` の中に必要な要素をすべて自分で作る。
import { FOODS, KINDS as FOODKIND, foodById, goodById, compare } from './meibutsu.js';
import { tasteBars, record } from './hold.js';
import * as ST from './state.js';
import * as LORE from './lore.js';
import * as HFm from './heightfield.js';
import * as CFG from './config.js';
import * as CASES from './cases.js';
import { input, ACTIONS } from './input.js';
import { LANDMARKS } from './fly.js';

const { state, events } = ST;
const COL = { washi: '#e8dec5', washiDeep: '#d5c7a3', sumi: '#1e1b18', sumiSoft: '#5a5146', shu: '#b3372a', ai: '#2b4a63', kincha: '#9a742f' };
const FONT_BODY = '"Shippori Mincho","Hiragino Mincho ProN","Yu Mincho",serif';
const FONT_FUDE = '"Yuji Syuku","Shippori Mincho","Hiragino Mincho ProN","Yu Mincho",serif';
const TYPE_LABEL = { castle: '城下', post: '宿場', port: '湊', monzen: '門前', temple: '寺', shrine: '社', onsen: '湯治場', village: '村', oji: '王子', pass: '峠', peak: '山', mark: '名所' };
const ROUTE_KIND = { kaido: '街道', kodo: '参詣の古道', trail: '山道' };
const INN_TYPES = { castle: 1, post: 1, port: 1, monzen: 1, onsen: 1 };
const FEATURE_LABEL = {
  ridge: '尾根道', valley: '谷道', pass: '峠', coast: '磯道・浜道', ferry: '渡し', bridge: '橋', ichirizuka: '一里塚', chaya: '茶屋', hatago: '旅籠', honjin: '本陣',
  toiya: '問屋場', kosatsu: '高札場', jizo: '地蔵', dohyo: '道標', ishidatami: '石畳', choishi: '町石', oji: '王子', tanada: '棚田', sumigama: '炭窯', ikada: '筏',
  torii: '鳥居', kura: '蔵', ido: '井戸', suisha: '水車', hasa: '稲架', banya: '番屋', minato: '湊', sekisho: '関所・番所', namikimatsu: '並木松', koshinzuka: '庚申塚',
  yamanokami: '山の神', shukubo: '宿坊',
};
const SEASON_NAMES = ['暦どおり', '春', '夏', '秋', '冬'];
const HOURS = [['朝', 6.5], ['昼', 12], ['夕', 17.3], ['夜', 21]];
const WEATHER = [['auto', 'おまかせ'], ['clear', '晴れ'], ['thin', '薄曇り'], ['cloudy', '曇り'], ['drizzle', '小雨'], ['heavy', '大雨'], ['fog', '霧'], ['snow', '雪']];
const CLOCK = [[0, '止める'], [0.35, 'ゆっくり'], [1, 'ふつう'], [4, '速い']];
const QUALITY = [['ultra', '最高'], ['high', '高'], ['medium', '中'], ['low', '低']];

// ───────── 小道具
const h = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; for (const k of kids) if (k != null && k !== false) e.append(k); return e; };
const btn = (cls, label, fn) => { const b = h('button', cls, label); b.type = 'button'; if (fn) b.addEventListener('click', (e) => { e.stopPropagation(); fn(e); }); return b; };
const clear = (e) => { while (e.firstChild) e.removeChild(e.firstChild); return e; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapPi = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
const hash2 = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16; return (n >>> 0) / 4294967296; };
const strHash = (s) => { let n = 7; for (let i = 0; i < s.length; i++) n = Math.imul(n, 31) + s.charCodeAt(i) | 0; return (n >>> 0); };
const typingTarget = (e) => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); };
const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
// 道のり（ゲーム内 m）を里・町で。1 町 ≒ 109 m、1 里 = 36 町
export function fmtDist(gameM) {
  const cho = Math.max(1, Math.round(gameM * CFG.SCALE / 109.09)); const ri = Math.floor(cho / 36), rem = cho % 36;
  return ri > 0 ? (rem ? `${ri}里${rem}町` : `${ri}里`) : `${cho}町`;
}
const settings = () => state.settings || (state.settings = {});
const placeLore = (id) => (LORE.PLACE_LORE && LORE.PLACE_LORE[id]) || {};
const entriesOf = (id) => (Array.isArray(placeLore(id).entries) ? placeLore(id).entries : []);

let G = null;                 // { world, env, actions }
let D = null;                 // 作った要素
let lastHud = null;
let lastBlock = false;
let dlg = null;               // 開いている会話
let entryOpen = false, sheetOpen = false;
let win = null;               // 'map' | 'codex' | 'menu' | null
let winAt = 0;
let titleOn = false, introOn = false, loadingOn = false;
const act = (name, ...a) => { try { const f = G && G.actions && G.actions[name]; if (typeof f === 'function') return f(...a); } catch (e) { console.error(e); } return undefined; };
const places = () => (G && G.world && G.world.places) || [];
const placeById = (id) => (G && G.world && ((G.world.placeById && G.world.placeById[id]) || places().find((p) => p.id === id))) || null;

function ensureState() { for (const k of ['discovered', 'surveyed', 'stamps', 'quests']) if (!state[k]) state[k] = {}; }
function blocking() { return !!(loadingOn || titleOn || introOn || dlg || entryOpen || sheetOpen || win); }
function notifyBlock() {
  const b = blocking(); touchVis(); guide();
  if (D) D.hud.hidden = loadingOn || titleOn || introOn || win === 'hold';
  if (b !== lastBlock) { lastBlock = b; act('onBlock', b); }
}

// 札の文字。いま使っている機器の鍵の名を添える（指のときは添えない）
const keyName = (a) => (a === 'back' ? input.backLabel() : a === 'ok' ? (input.device === 'pad' && dlg && !sheetOpen ? input.padLabel('B2') : input.confirmLabel()) : input.label(a));
const klText = (e) => { e.textContent = input.device === 'touch' ? e.dataset.kl : `${e.dataset.kl}（${keyName(e.dataset.ka)}）`; };
const keyed = (text, a) => { const e = h('span', 'kii-kl'); e.dataset.kl = text; e.dataset.ka = a; klText(e); return e; };
function relabel() {
  if (!D) return; D.root.classList.toggle('is-pad', input.device === 'pad'); D.root.classList.toggle('is-touch', input.device === 'touch'); D.root.querySelectorAll('.kii-kl').forEach(klText); if (dlg) dlgFoot(); cache.prompt = null; if (promptNow) ui.prompt(promptNow); touchVis(); guide(); padNote();
  if (win === 'keys') keysUI.labels(); if (win === 'map') { mapUI.note(); mapUI.draw(); } const f = scope(); if (input.device === 'pad' && f && !f.contains(document.activeElement)) focusFirst(f);
}
// コントローラーのとき、いま効くボタンを画面の下に出す
function guide() {
  if (!D || !D.guide) return; const on = input.device === 'pad' && blocking() && !loadingOn; D.guide.hidden = !on; if (!on) return; const L = (n) => input.padLabel('B' + n), it = [];
  if (dlg && !sheetOpen && dlg.i < dlg.pages.length - 1) it.push([keyName('ok'), '送る'], [keyName('back'), '切り上げる']); else if (win === 'map' && !sheetOpen) it.push(['スティック', '動かす'], [`${L(4)} ${L(5)}`, '縮める・広げる'], ['十字', '選ぶ'], [keyName('ok'), '決める'], [input.padLabel('B2'), '名所へ飛ぶ'], [keyName('back'), '戻る']);
  else if (win === 'hold' && !sheetOpen) it.push(['右スティック', '回して見る'], [`${L(4)} ${L(5)}`, '離す・寄せる'], ['十字', '選ぶ'], [keyName('ok'), '決める'], [keyName('back'), '戻す']);
  else { it.push(['十字・スティック', '選ぶ'], [keyName('ok'), '決める']); if (!(titleOn && !sheetOpen) && !introOn) it.push([keyName('back'), '戻る']); if (win === 'fly' && !sheetOpen) it.push([`${L(4)} ${L(5)}`, '組を替える']); if (win === 'codex' && !sheetOpen) it.push([`${L(4)} ${L(5)}`, '見出しを替える']); }
  if (!introOn && !recOn && (!titleOn || ST.hasSave())) it.push([L(3), '記録']); clear(D.guide); for (const [k, t] of it) D.guide.append(h('span', null, h('kbd', null, k), t));
}
function padNote() { if (D && D.padNote) D.padNote.textContent = input.device === 'pad' ? 'コントローラーで操作中' : input.padBlocked ? '' : 'コントローラーでも遊べる。つないで、どれかのボタンを押す'; }
function touchVis() { input.showTouch(input.device === 'touch' && !blocking()); }

// ───────── 要素を作る
function ensureDom() {
  if (D) return D;
  let root = document.getElementById('ui');
  if (!root) { root = h('div'); root.id = 'ui'; document.body.append(root); }
  D = { root };
  // HUD
  D.compass = h('canvas', 'kii-compass'); D.compass.setAttribute('aria-hidden', 'true');
  D.locName = h('div', 'kii-loc-name'); D.locRoute = h('div', 'kii-loc-route'); D.locMeta = h('div', 'kii-loc-meta'); D.locDate = h('div', 'kii-loc-meta');
  D.purseN = h('span', 'kii-purse-n', '0');
  D.promptKey = h('kbd'); D.promptText = h('span');
  D.prompt = h('div', 'kii-prompt', D.promptKey, D.promptText); D.prompt.hidden = true; D.prompt.addEventListener('pointerdown', (e) => { e.preventDefault(); if (e.pointerType === 'touch') input.setDevice('touch'); input.act('interact'); });
  D.staminaBar = h('i'); D.stamina = h('div', 'kii-stamina', D.staminaBar);
  D.hud = h('div', 'kii-hud', D.compass, h('div', 'kii-loc', D.locName, D.locRoute, D.locMeta, D.locDate),
    h('div', 'kii-purse', h('span', 'kii-purse-label', '路銀'), D.purseN, h('span', null, '文')), D.prompt, D.stamina);
  D.hud.hidden = true;
  D.bannerT = h('div', 'kii-banner-t'); D.bannerS = h('div', 'kii-banner-s');
  D.banner = h('div', 'kii-banner', D.bannerT, D.bannerS); D.banner.setAttribute('aria-live', 'polite');
  D.toasts = h('div', 'kii-toasts'); D.toasts.setAttribute('role', 'status');
  // 窓の後ろ幕
  D.backdrop = h('div', 'kii-backdrop'); D.backdrop.hidden = true; D.backdrop.addEventListener('click', () => { if (performance.now() - winAt > 350 && !input.listening) closeWin(); });
  D.winHost = h('div'); D.overHost = h('div');
  // 会話
  D.dlgName = h('span', 'kii-dlg-name'); D.dlgRole = h('span', 'kii-dlg-role'); D.dlgText = h('p', 'kii-dlg-text'); D.dlgOpts = h('div', 'kii-dlg-opts'); D.dlgNext = h('div', 'kii-dlg-next');
  D.dlg = h('div', 'kii-dlg kii-paper', h('div', 'kii-dlg-head', D.dlgName, D.dlgRole), D.dlgText, D.dlgOpts, D.dlgNext);
  D.dlg.setAttribute('role', 'dialog'); D.dlg.hidden = true;
  D.dlg.addEventListener('click', () => dlgAdvance(false));
  // 読み込み
  D.loadBar = h('i'); D.loadText = h('div', 'kii-loading-text');
  D.loading = h('div', 'kii-loading', h('div', 'kii-daiji', '紀伊風土記'), h('div', 'kii-loading-bar', D.loadBar), D.loadText); D.loading.hidden = true;
  D.title = h('div', 'kii-title'); D.title.hidden = true;
  D.intro = h('div', 'kii-intro'); D.intro.hidden = true;
  D.touch = input.buildTouch(); D.touch.hidden = true; D.guide = h('div', 'kii-guide'); D.guide.hidden = true; D.guide.setAttribute('aria-hidden', 'true');
  root.append(D.hud, D.touch, D.banner, D.backdrop, D.winHost, D.dlg, D.title, D.intro, D.overHost, D.guide, D.toasts, D.loading);
  input.onDevice(relabel); root.classList.toggle('is-touch', input.device === 'touch');
  window.addEventListener('resize', () => { if (win === 'map') mapUI.draw(); });
  return D;
}

// ───────── HUD
const cache = {};
function setText(el, key, text) { if (cache[key] !== text) { cache[key] = text; el.textContent = text; } }
function updateHud(hud) {
  const p = hud.place;
  setText(D.locName, 'name', p ? p.name : '');
  setText(D.locRoute, 'route', hud.routeName || '');
  D.locRoute.hidden = !hud.routeName;
  const alt = Number.isFinite(hud.altReal) ? `標高 ${Math.round(hud.altReal)} m` : '';
  setText(D.locMeta, 'meta', [hud.clock, hud.weather, alt].filter(Boolean).join('　'));
  setText(D.locDate, 'date', hud.date || '');
  setText(D.purseN, 'money', String(Math.round(hud.money ?? state.money ?? 0)));
  const st = hud.stamina01 == null ? 1 : clamp(hud.stamina01, 0, 1);
  D.stamina.classList.toggle('is-on', st < 0.985); D.stamina.classList.toggle('is-low', st < 0.25);
  D.staminaBar.style.transform = `scaleX(${st.toFixed(3)})`;
  drawCompass(hud);
}
function drawCompass(hud) {
  const cv = D.compass; const w = cv.clientWidth, ht = cv.clientHeight; if (!w || !ht) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(ht * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(ht * dpr); }
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, ht);
  const HALF = 75 * Math.PI / 180, ppr = (w / 2) / HALF, yaw = hud.yaw || 0;
  const fade = (rel) => clamp(1.25 - Math.abs(rel) / HALF * 1.25, 0, 1);
  c.shadowColor = 'rgba(0,0,0,0.85)'; c.shadowBlur = 4; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.strokeStyle = COL.washi; c.fillStyle = COL.washi; c.lineWidth = 1;
  const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(232,222,197,0)'); g.addColorStop(0.2, 'rgba(232,222,197,0.6)'); g.addColorStop(0.8, 'rgba(232,222,197,0.6)'); g.addColorStop(1, 'rgba(232,222,197,0)');
  c.strokeStyle = g; c.beginPath(); c.moveTo(0, 13.5); c.lineTo(w, 13.5); c.stroke();
  const CARD = { 0: '北', 90: '東', 180: '南', 270: '西' };
  for (let deg = 0; deg < 360; deg += 15) {
    const rel = wrapPi(deg * Math.PI / 180 - yaw); if (Math.abs(rel) > HALF) continue;
    const x = w / 2 + rel * ppr; c.globalAlpha = fade(rel);
    const big = deg % 90 === 0, mid = deg % 45 === 0;
    c.strokeStyle = deg === 0 ? COL.shu : COL.washi; c.lineWidth = big ? 2 : 1;
    c.beginPath(); c.moveTo(x, 13.5); c.lineTo(x, big ? 3 : mid ? 7 : 10); c.stroke();
    if (big) { c.font = `17px ${FONT_FUDE}`; c.fillStyle = deg === 0 ? '#e0796c' : COL.washi; c.fillText(CARD[deg], x, 32); }
  }
  // 目当てと、近くの知っている地点
  const marks = [];
  for (const t of hud.targets || []) marks.push({ x: t.x, z: t.z, label: t.label || '', target: true });
  const near = [];
  for (const p of places()) { if (!state.discovered || !state.discovered[p.id]) continue; if (hud.place && hud.place.id === p.id) continue; const d = Math.hypot(p.x - hud.x, p.z - hud.z); if (d < 2600) near.push([d, p]); }
  near.sort((a, b) => a[0] - b[0]);
  for (const [, p] of near.slice(0, 6)) marks.push({ x: p.x, z: p.z, label: p.name, target: false });
  const used = [];
  for (const m of marks) {
    const dx = m.x - hud.x, dz = m.z - hud.z; const d = Math.hypot(dx, dz); if (d < 3) continue;
    const rel = wrapPi(Math.atan2(dx, -dz) - yaw); const cl = clamp(rel, -HALF * 0.96, HALF * 0.96);
    if (!m.target && cl !== rel) continue;
    const x = w / 2 + cl * ppr; c.globalAlpha = m.target ? 1 : fade(rel) * 0.95;
    c.fillStyle = m.target ? '#e0796c' : COL.washi; c.strokeStyle = c.fillStyle; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(x, 8); c.lineTo(x + 5, 13.5); c.lineTo(x, 19); c.lineTo(x - 5, 13.5); c.closePath();
    if (m.target) c.fill(); else { c.save(); c.fillStyle = 'rgba(20,17,14,0.7)'; c.fill(); c.restore(); c.stroke(); }
    if (used.some((u) => Math.abs(u - x) < 58)) continue; used.push(x);
    c.font = `12px ${FONT_BODY}`; c.fillStyle = m.target ? '#f0b1a6' : COL.washi;
    const text = `${m.label.length > 8 ? m.label.slice(0, 7) + '…' : m.label} ${fmtDist(d)}`;
    const hwT = c.measureText(text).width / 2 + 2; c.fillText(text, clamp(x, hwT, w - hwT), 44);
  }
  c.globalAlpha = 1; c.fillStyle = COL.washi; c.beginPath(); c.moveTo(w / 2, 14); c.lineTo(w / 2 - 4, 20); c.lineTo(w / 2 + 4, 20); c.closePath(); c.fill();
}

// ───────── 知らせ
function toast(text, kind = 'info') {
  ensureDom();
  const t = h('div', `kii-toast kii-paper is-${kind}`, String(text)); D.toasts.append(t);
  while (D.toasts.children.length > 5) D.toasts.firstChild.remove();
  setTimeout(() => t.classList.add('is-out'), 3600); setTimeout(() => t.remove(), 4200);
}
let bannerTimer = 0;
function banner(title, sub) {
  ensureDom();
  D.bannerT.textContent = title || ''; D.bannerS.textContent = sub || ''; D.bannerS.hidden = !sub;
  D.banner.classList.add('is-on'); clearTimeout(bannerTimer); bannerTimer = setTimeout(() => D.banner.classList.remove('is-on'), 3200);
}

// ───────── 会話
function dialogue(o = {}) {
  ensureDom(); if (win) closeWin();
  const pages = (Array.isArray(o.text) ? o.text : [o.text]).filter((t) => t != null && t !== '').map(String);
  dlg = { pages: pages.length ? pages : ['……'], i: 0, options: Array.isArray(o.options) && o.options.length ? o.options : [{ label: '閉じる' }], at: performance.now() };
  D.dlgName.textContent = o.name || ''; D.dlgRole.textContent = o.role || '';
  D.dlg.hidden = false; renderDlg(); notifyBlock();
}
function renderDlg() {
  const last = dlg.i >= dlg.pages.length - 1;
  D.dlgText.textContent = dlg.pages[dlg.i];
  if (!reducedMotion() && D.dlgText.animate) D.dlgText.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
  clear(D.dlgOpts);
  if (last) dlg.options.forEach((op, i) => {
    const b = btn('kii-dlg-opt', null, () => { if (performance.now() - dlg.at > 200 || dlg.pages.length > 1) dlgChoose(i); }); b.append(h('span', 'n', `${i + 1}`), h('span', null, op.label || '閉じる')); D.dlgOpts.append(b);
  });
  guide(); dlgFoot(); if (last && input.device === 'pad') { const f = D.dlgOpts.querySelector('button'); if (f) f.focus({ preventScroll: true }); }
}
function dlgFoot() {
  const last = dlg.i >= dlg.pages.length - 1, t = input.device === 'touch', k = keyName('ok'), n = `${dlg.i + 1} / ${dlg.pages.length}`;
  D.dlgNext.textContent = last ? (dlg.options.length === 1 ? (t ? '' : `${k} で閉じる`) : t ? '' : input.device === 'pad' ? `${k} で選ぶ　${keyName('back')} で切り上げる` : '数字の鍵でも選べる') : t ? `触れると先へ　${n}` : `${k} で送る　${n}`;
}
function dlgAdvance(fromKey) {
  if (!dlg) return;
  if (performance.now() - dlg.at < 260) return;    // 開いた同じ鍵での送りを防ぐ
  if (dlg.i < dlg.pages.length - 1) { dlg.i++; dlg.at = performance.now() - 200; renderDlg(); return; }
  if (dlg.options.length === 1) dlgChoose(0);
  else if (fromKey) { const f = D.dlgOpts.querySelector('button'), i = [...D.dlgOpts.children].indexOf(document.activeElement); if (i >= 0) dlgChoose(i); else if (f) f.focus(); }
}
function dlgChoose(i) {
  if (!dlg) return; const op = dlg.options[i]; if (!op) return;
  dlg = null; D.dlg.hidden = true; if (document.activeElement && D.dlg.contains(document.activeElement)) document.activeElement.blur();
  notifyBlock();
  if (typeof op.fn === 'function') { try { op.fn(); } catch (e) { console.error(e); } }
}
function closeDlg() { if (!dlg) return; dlg = null; D.dlg.hidden = true; notifyBlock(); }

// ───────── 調べ書き一件（巻物）と、紙一枚の読み物
let overClose = null;
function openOver(node, onClose) {
  clear(D.overHost);
  const veil = h('div', 'kii-veil', node); veil.addEventListener('click', (e) => { if (e.target === veil) closeOver(); });
  D.overHost.append(veil); overClose = onClose || null;
  const b = node.querySelector('button'); if (b) b.focus({ preventScroll: true });
}
function closeOver() {
  if (!entryOpen && !sheetOpen) return;
  clear(D.overHost); entryOpen = false; sheetOpen = false; recOn = false; const f = overClose; overClose = null; notifyBlock(); if (f) f();
}
function showEntry(o = {}) {
  ensureDom(); if (win) closeWin();
  const body = Array.isArray(o.body) ? o.body.join('\n\n') : String(o.body || '');
  const head = h('div', 'kii-scroll-head', o.kind ? h('span', 'kii-seal', o.kind) : null, h('h2', 'kii-scroll-title', o.title || ''));
  const inner = h('div', 'kii-scroll-body', head, o.sub ? h('p', 'kii-scroll-sub', o.sub) : null, h('p', 'kii-scroll-text', body),
    h('div', 'kii-scroll-foot', btn('kii-btn', keyed('巻く', 'ok'), closeOver)));
  const scroll = h('div', 'kii-scroll kii-paper', inner); scroll.setAttribute('role', 'dialog'); scroll.setAttribute('aria-label', o.title || '調べ書き');
  entryOpen = true; overAt = performance.now(); openOver(scroll); notifyBlock();
}
let overAt = 0;
function showSheet(title, node, onClose) {
  const sheet = h('div', 'kii-sheet kii-paper', h('h2', null, title), node, h('div', 'kii-scroll-foot', btn('kii-btn', '閉じる', closeOver)));
  sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', title);
  sheetOpen = true; overAt = performance.now(); openOver(sheet, onClose); notifyBlock();
}
// いまの機器での操作の一覧
function keysList() {
  const dl = h('dl', 'kii-keys'); const add = (k, v) => dl.append(h('dt', null, h('kbd', null, k)), h('dd', null, v)); const d = input.device;
  if (d === 'touch') { add('左を引く', '歩く（大きく引くと走る）'); add('右をなぞる', '見回す'); add('二本指', '視点の寄り引き'); add('調べる', '話す・調べる・持つ（下に出る札に触れてもよい）'); add('打つ', '杖で打つ（持っている物は投げる）'); add('勘', '証拠や用のある人を浮かび上がらせる'); return dl; }
  if (d === 'pad') { const sw = settings().swapSticks; add(sw ? '右スティック' : '左スティック', '移動（傾けるほど速い）'); add(sw ? '左スティック' : '右スティック', '視点'); } else { add(['fwd', 'left', 'back', 'right'].map((a) => input.label(a)).join(' '), '移動'); add('マウス', '視点（輪で寄り引き）'); }
  for (const [id, name] of ACTIONS) { if (['fwd', 'back', 'left', 'right'].includes(id) || input.label(id) === '―') continue; add(id === 'menu' && d === 'kbm' ? 'Esc' : input.label(id), id === 'sense' ? '勘ばたらき（証拠や用のある人を浮かび上がらせる）' : id === 'strike' ? '杖で打つ（持っている物は投げる）' : name); }
  return dl;
}
function notesList() {
  const ol = h('ol'); const notes = Array.isArray(LORE.ERA_NOTES) ? LORE.ERA_NOTES : [];
  for (const n of notes) ol.append(h('li', null, String(n)));
  if (!notes.length) ol.append(h('li', null, '水平は実際の十分の一に縮め、町や村は実在の位置に、数を絞って置いている。'));
  ol.append(h('li', null, '登場する人物と事件は創作。地名、街道、社寺は史実をもとにし、細部は推定で補っている。'));
  ol.append(h('li', null, '素材：地形は AWS Terrain Tiles、人の体は MakeHuman 系の CC0 素材、質感は CC0 の素材をもとに加工した。描画は three.js（MIT License）。'));
  return ol;
}

// ───────── 読み込みと題字
function setLoading(frac, text) {
  ensureDom(); loadingOn = true; D.loading.hidden = false;
  D.loadBar.style.transform = `scaleX(${clamp(frac || 0, 0, 1).toFixed(3)})`; if (text != null) D.loadText.textContent = text;
  notifyBlock();
}
function hideLoading() { ensureDom(); loadingOn = false; D.loading.hidden = true; notifyBlock(); }
function showTitle() {
  ensureDom(); closeWin(); closeDlg(); closeOver();
  clear(D.title);
  const head = h('div', 'kii-title-head', h('h1', 'kii-daiji', '紀伊風土記'), h('div', 'kii-title-sub', '文政十三年　御蔭参りの春'));
  const body = h('div', 'kii-title-body',
    h('p', 'kii-title-lead', '紀州藩『紀伊続風土記』編纂の書役として、紀伊半島の道と村を歩いて書き留める。'),
    btn('kii-title-btn', 'はじめから', () => askNew()),
    ST.hasSave() ? btn('kii-title-btn', 'つづきから', () => { hideTitle(); act('start', false); }) : null,
    ST.hasSave() ? btn('kii-title-btn', '記録をえらぶ', () => recUI.open()) : null,
    btn('kii-title-btn is-minor', '操作の一覧', () => showSheet('操作', keysList())),
    btn('kii-title-btn is-minor', '考証の断り書き', () => showSheet('考証の断り書き', notesList())),
    D.padNote = h('p', 'kii-title-pad', ''));
  padNote();
  D.title.append(head, body); D.title.hidden = false; titleOn = true; notifyBlock();
  const bs = [...body.querySelectorAll('button')], b = bs.find((e) => e.textContent === 'つづきから') || bs[0]; if (b) b.focus({ preventScroll: true });
}
function hideTitle() { titleOn = false; D.title.hidden = true; notifyBlock(); }
function beginNew() {
  const intro = (Array.isArray(LORE.INTRO) ? LORE.INTRO : []).map(String);
  if (!intro.length) { hideTitle(); act('start', true); return; }
  clear(D.intro); const inner = h('div', 'kii-intro-inner'); let i = 0;
  const finish = () => { introOn = false; D.intro.hidden = true; titleOn = false; D.title.hidden = true; try { state.introSeen = true; } catch (e) { /* 状態が凍っていても続ける */ } notifyBlock(); act('start', true); };
  const row = h('div', 'kii-intro-row');
  const next = btn('kii-btn', '次へ', () => step());
  const skip = btn('kii-btn', '飛ばして歩き出す', finish);
  function step() {
    if (i >= intro.length) { finish(); return; }
    clear(inner); for (const t of intro.slice(i, i + 2)) inner.append(h('p', null, t)); i += 2;
    next.textContent = i >= intro.length ? '歩き出す' : '次へ'; skip.hidden = i >= intro.length;
    inner.append(row); next.focus({ preventScroll: true });
  }
  row.append(next, skip); D.intro.append(inner); D.intro.hidden = false; introOn = true; titleOn = false; D.title.hidden = true; step(); notifyBlock();
}

// ───────── 旅の記録（三つの札と、自動の控え）
let recOn = false;
const KAN = ['控', '一', '二', '三'];
const when = (t) => { if (!t) return '以前の記録'; const d = new Date(t), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const recUI = {
  list: null, ask: null, back: null, onTitle: false,
  open() {
    if (loadingOn || introOn || recOn || (titleOn && !ST.hasSave())) return; if (act2('busy')) { toast('移っているあいだは記録できない。少し待つ'); return; }
    if (entryOpen || sheetOpen) closeOver(); this.back = document.activeElement; this.onTitle = titleOn; this.ask = null; this.list = h('div', 'kii-recs'); if (!this.onTitle) act('saveNow');
    recOn = true; showSheet(this.onTitle ? '記録をえらぶ' : '旅の記録', this.list, () => { const b = this.back; if (b && b.isConnected && blocking()) b.focus({ preventScroll: true }); if (titleOn) showTitle(); }); this.render();
  },
  render(focus) {
    clear(this.list); if (!this.onTitle) this.list.append(h('p', 'kii-win-note', '一・二・三の札に保存できる。「控」は歩くあいだ自動で書かれ、札は上書きしない。'));
    for (const n of [1, 2, 3, 0]) this.list.append(this.card(n)); const b = this.list.querySelector(focus || (this.onTitle ? 'button' : `[data-n="${this.last || 1}"] button`)) || this.list.querySelector('button'); if (b) { b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest' }); }
  },
  card(n) {
    const i = ST.slotInfo(n), acts = h('div', 'kii-rec-acts'), b = (cls, t, fn) => { const e = btn('kii-btn ' + cls, t, fn); e.setAttribute('aria-label', `${n ? KAN[n] + 'の札' : '自動の控え'}：${t}`); return e; };
    const pic = h('div', 'kii-rec-pic', h('span', 'kii-seal', KAN[n])); if (i && i.shot) { const m = h('img'); m.src = i.shot; m.alt = ''; pic.prepend(m); }
    const text = i ? h('div', 'kii-rec-text', h('b', null, i.place || (i.at ? '道の途中' : '以前からの旅')), h('span', null, [i.date, i.clock].filter(Boolean).join('　')), h('span', null, `訪ねた地 ${i.discovered}　書留 ${i.surveyed}　解いた事件 ${i.solved}　路銀 ${i.money}文`), h('span', 'kii-dim', (n ? '' : '自動の控え　') + when(i.at))) : h('div', 'kii-rec-text', h('b', null, n ? '空いている' : 'まだ控えがない'));
    const ask = this.ask && this.ask.n === n ? this.ask.k : null, no = b('', 'やめる', () => { this.ask = null; this.render(`[data-n="${n}"] button`); }), want = (k) => () => { this.ask = { n, k }; this.render(`[data-n="${n}"] button${k === 'del' ? ':last-child' : ''}`); };
    if (ask) acts.append(h('span', 'kii-rec-ask', { save: '前の記録は消える。上書きする？', load: '保存していない分は消える。この記録から始める？', del: 'この記録を消す？' }[ask]), b('kii-btn-shu', { save: '上書きする', load: '読み込む', del: '消す' }[ask], () => this[ask](n)), no);
    else { if (n && !this.onTitle) acts.append(b('kii-btn-shu', i ? '上書き保存' : 'ここに保存', i ? want('save') : () => this.save(n))); if (i && (n || this.onTitle)) acts.append(b('', this.onTitle ? 'ここから始める' : '読み込む', this.onTitle ? () => this.load(n) : want('load'))); if (i && n) acts.append(b('is-del', '消す', want('del'))); }
    const c = h('div', 'kii-rec' + (i ? '' : ' is-empty'), pic, text, acts); c.dataset.n = n; return c;
  },
  save(n) { const ok = act('saveSlot', n); this.ask = null; if (ok) this.last = n; if (G.audio && ok) G.audio.ui('stamp'); toast(ok ? `${KAN[n]}の札に旅を記録した` : '保存できなかった。この機器の空きが足りないか、書き留めが許されていない', ok ? 'good' : 'bad'); this.render(`[data-n="${n}"] button`); },
  load(n) { this.last = n || this.last; this.back = null; titleOn = false; D.title.hidden = true; closeOver(); closeDlg(); closeWin(); act('start', false, n); toast(`${n ? KAN[n] + 'の札' : '控え'}から旅をつづける`, 'good'); },
  del(n) { ST.erase(n); this.ask = null; if (this.last === n) this.last = 0; toast(`${KAN[n]}の札を空けた`); if (this.onTitle && !ST.hasSave()) { closeOver(); return; } this.render(`[data-n="${n}"] button`); },
};
const act2 = (k) => { try { return G.actions[k]; } catch (e) { return undefined; } };
// はじめから。控えにしか無い旅があれば、消える前に尋ねる
function askNew() {
  if (!ST.unsaved()) { beginNew(); return; } const free = [1, 2, 3].find((n) => !ST.slotInfo(n)); const go = () => { closeOver(); beginNew(); };
  showSheet('はじめから', h('div', null, h('p', null, '札に保存していない進みがある。新しく始めると、自動の控えは新しい旅で書き換わる。'), h('div', 'kii-menu-main', free ? btn('kii-btn kii-btn-shu', `${KAN[free]}の札に残して始める`, () => { if (ST.copy(0, free)) go(); else toast('残せなかった。この機器の空きが足りない', 'bad'); }) : null, btn('kii-btn', '残さずに始める', go), free ? null : btn('kii-btn', '記録を見る', () => { closeOver(); recUI.open(); }))));
}
// ───────── 窓の出し入れ
function openWin(name) {
  ensureDom(); if (loadingOn || titleOn || introOn || dlg || entryOpen || sheetOpen) return;
  if (win === name) return; if (win) closeWin(true);
  ensureState(); win = name; document.body.classList.toggle('is-hold', name === 'hold'); winAt = performance.now(); D.backdrop.hidden = false; D.backdrop.classList.toggle('is-clear', name === 'menu'); clear(D.winHost);
  if (name === 'map') mapUI.open(); else if (name === 'codex') codexUI.open(); else if (name === 'keys') keysUI.open(); else if (name === 'fly') flyUI.open(); else if (name === 'hold') holdUI.open(); else menuUI.open();
  notifyBlock();
}
function closeWin(silent) {
  if (!win) return; if (win === 'map') mapUI.close(); input.unlisten(); if (win === 'menu' || win === 'keys') act('saveSettings');
  const wasHold = win === 'hold' && holdCtl; win = null; document.body.classList.remove('is-hold'); if (D) { clear(D.winHost); D.backdrop.hidden = true; } if (wasHold) { const c = holdCtl; holdCtl = null; c.closed(); }
  if (document.activeElement && document.activeElement !== document.body && document.activeElement.blur) document.activeElement.blur();
  if (!silent) notifyBlock();
}
const toggleWin = (name) => { if (win === name) closeWin(); else openWin(name); };
function winFrame(title, note, body, extraHead) {
  const head = h('div', 'kii-win-head', h('h2', 'kii-win-title', title), extraHead || null, note ? h('span', 'kii-win-note', note) : null, btn('kii-btn kii-win-close', keyed('閉じる', 'back'), () => closeWin()));
  const w = h('div', 'kii-win kii-paper', head, h('div', 'kii-win-body', body)); w.setAttribute('role', 'dialog'); w.setAttribute('aria-label', title);
  D.winHost.append(w); return w;
}

// ───────── 地図
const mapUI = {
  base: null, cv: null, info: null, cx: 0, cz: 0, scale: 0.06, sel: null, hits: [], drag: null,
  bake() {
    const BW = 1536, BH = 1152; const cv = document.createElement('canvas'); cv.width = BW; cv.height = BH; const c = cv.getContext('2d');
    const img = c.createImageData(BW, BH); const d = img.data; const H = HFm.heights; const GW = CFG.GW, GH = CFG.GH;
    const sx = (GW - 1) / (BW - 1), sy = (GH - 1) / (BH - 1);
    const at = (x, y) => (H ? H[clamp(Math.round(y * sy), 0, GH - 1) * GW + clamp(Math.round(x * sx), 0, GW - 1)] : 5);
    for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) {
      const v = at(x, y); const o = (y * BW + x) * 4;
      const grain = (hash2(x, y) - 0.5) * 9 + (hash2(x >> 5, y >> 5) - 0.5) * 5 + (hash2(x >> 3, y >> 3) - 0.5) * 3;
      let r, g, b;
      if (v < 0.05) {
        const dp = clamp(-v / 16, 0, 1); r = 186 - 52 * dp; g = 201 - 42 * dp; b = 198 - 26 * dp;
        const coast = at(x + 2, y) >= 0.05 || at(x - 2, y) >= 0.05 || at(x, y + 2) >= 0.05 || at(x, y - 2) >= 0.05;
        if (coast) { r = 58; g = 82; b = 102; } else if ((y + Math.round(Math.sin(x * 0.045 + (y >> 4)) * 2)) % 8 === 0 && hash2(x >> 3, y) > 0.42) { r -= 16; g -= 13; b -= 8; }
      } else {
        const dx = at(x + 1, y) - at(x - 1, y), dz = at(x, y + 1) - at(x, y - 1);
        const s = clamp((dx + dz) * 0.075, -1, 1), mag = clamp(Math.hypot(dx, dz) * 0.05, 0, 1);
        const t = clamp(v / 190, 0, 1), low = clamp(1 - v / 9, 0, 1);
        r = 232 - 22 * t - 8 * low; g = 222 - 28 * t + 1 * low; b = 197 - 34 * t - 10 * low;
        const ink = clamp((s < 0 ? -s * 0.72 : 0) + mag * 0.16, 0, 0.85);
        r += (62 - r) * ink; g += (54 - g) * ink; b += (46 - b) * ink;
        if (s > 0) { r += s * 16; g += s * 15; b += s * 12; }
      }
      d[o] = clamp(r + grain, 0, 255); d[o + 1] = clamp(g + grain, 0, 255); d[o + 2] = clamp(b + grain, 0, 255); d[o + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    const k = BW / CFG.WORLD_W; c.lineCap = 'round'; c.lineJoin = 'round';
    for (const rv of (G.world.rivers || [])) {
      const p = rv.p || []; const n = p.length / 4; c.strokeStyle = 'rgba(43,74,99,0.92)';
      for (let i = 0; i < n - 1; i += 5) {
        c.lineWidth = clamp(p[i * 4 + 2] / 12 * 1.15, 0.55, 4.2); c.beginPath(); c.moveTo(p[i * 4] * k, p[i * 4 + 1] * k);
        for (let j = i + 1; j <= Math.min(n - 1, i + 5); j++) c.lineTo(p[j * 4] * k, p[j * 4 + 1] * k); c.stroke();
      }
    }
    const line = (r, style, width, dash) => { const p = r.p || []; c.strokeStyle = style; c.lineWidth = width; c.setLineDash(dash); c.beginPath(); for (let i = 0; i < p.length; i += 2) { if (i === 0) c.moveTo(p[i] * k, p[i + 1] * k); else c.lineTo(p[i] * k, p[i + 1] * k); } c.stroke(); };
    const order = { trail: 0, kodo: 1, kaido: 2 };
    for (const r of [...(G.world.routes || [])].sort((a, b) => (order[a.k] || 0) - (order[b.k] || 0))) {
      line(r, 'rgba(232,222,197,0.55)', r.k === 'trail' ? 2 : 3, []);
      if (r.k === 'kaido') line(r, 'rgba(179,55,42,0.95)', 1.5, []); else if (r.k === 'kodo') line(r, 'rgba(179,55,42,0.95)', 1.25, [4.5, 2.6]); else line(r, 'rgba(74,64,54,0.9)', 1, [1.2, 2.8]);
    }
    c.setLineDash([]); this.base = cv;
  },
  fit() { const r = this.cv.getBoundingClientRect(); return Math.min(r.width / CFG.WORLD_W, r.height / CFG.WORLD_D); },
  me() { if (lastHud) return { x: lastHud.x, z: lastHud.z, yaw: lastHud.yaw || 0 }; const p = state.pos; return p ? { x: p.x, z: p.z, yaw: p.yaw || 0 } : { x: CFG.WORLD_W / 2, z: CFG.WORLD_D / 2, yaw: 0 }; },
  open() {
    this.cv = h('canvas', 'kii-map-canvas'); this.cv.tabIndex = 0; this.cv.setAttribute('aria-label', '紀伊半島の絵図。矢印の鍵で動かし、＋と－で寄り引きする');
    this.info = h('div', 'kii-map-info');
    const legend = h('div', 'kii-map-legend', h('span', null, h('i'), '街道'), h('span', null, h('i', 'kodo'), '参詣の古道'), h('span', null, h('i', 'trail'), '山道'), h('span', null, h('i', 'river'), '川'));
    const tools = h('div', 'kii-map-tools', btn('kii-btn', '＋', () => this.zoom(1.5)), btn('kii-btn', '－', () => this.zoom(1 / 1.5)), btn('kii-btn', '現在地', () => { const m = this.me(); this.cx = m.x; this.cz = m.z; this.draw(); }), btn('kii-btn', '全図', () => { this.cx = CFG.WORLD_W / 2; this.cz = CFG.WORLD_D / 2; this.scale = this.fit(); this.draw(); }));
    this.win = winFrame('紀伊国絵図', '　', h('div', null, this.cv, legend, tools, this.info));
    this.note(); this.cv.parentElement.style.cssText = 'position:absolute;inset:0;overflow:hidden';
    if (!this.base) { try { this.bake(); } catch (e) { console.error(e); } }
    const m = this.me(); this.cx = m.x; this.cz = m.z; this.scale = this.fit() * 2.6; this.sel = null;
    const cv = this.cv;
    const pts = new Map(); let pin = null; const grab = (x, y, moved) => { this.drag = { x, y, cx: this.cx, cz: this.cz, moved }; };
    cv.addEventListener('pointerdown', (e) => { try { cv.setPointerCapture(e.pointerId); } catch (er) { /* 続ける */ } pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()]; pin = Math.hypot(a[0] - b[0], a[1] - b[1]); if (this.drag) this.drag.moved = true; } else grab(e.clientX, e.clientY, false); cv.classList.add('is-drag'); });
    cv.addEventListener('pointermove', (e) => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size >= 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), r = cv.getBoundingClientRect(); if (pin > 0 && d > 0) this.zoom(d / pin, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); pin = d; return; }
      const g = this.drag; if (!g) return; const dx = e.clientX - g.x, dy = e.clientY - g.y; if (Math.abs(dx) + Math.abs(dy) > (e.pointerType === 'touch' ? 9 : 4)) g.moved = true; if (!g.moved) return; this.cx = g.cx - dx / this.scale; this.cz = g.cz - dy / this.scale; this.draw(); });
    const up = (e) => { if (!pts.delete(e.pointerId)) return; if (pts.size) { const [a] = [...pts.values()]; pin = null; grab(a[0], a[1], true); return; } const g = this.drag; this.drag = null; cv.classList.remove('is-drag'); if (g && !g.moved && e.type === 'pointerup') this.pick(e, e.pointerType === 'touch' ? 30 : 18); };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); const r = cv.getBoundingClientRect(); this.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0016)), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    cv.addEventListener('keydown', (e) => {
      const st = 60 / this.scale; let hit = true;
      if (e.key === 'ArrowLeft') this.cx -= st; else if (e.key === 'ArrowRight') this.cx += st; else if (e.key === 'ArrowUp') this.cz -= st; else if (e.key === 'ArrowDown') this.cz += st;
      else if (e.key === '+' || e.key === ';' || e.key === '=') this.zoom(1.4); else if (e.key === '-') this.zoom(1 / 1.4); else hit = false;
      if (hit) { e.preventDefault(); this.draw(); }
    });
    this.renderInfo(); this.draw();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (win === 'map') this.draw(); });
    cv.focus({ preventScroll: true });
  },
  note() { const e = this.win && this.win.querySelector('.kii-win-note'); if (e) e.textContent = input.device === 'pad' ? `スティックで動かす ・ ${input.padLabel('B4')} ${input.padLabel('B5')} で寄り引き ・ ${keyName('ok')} で真ん中の地点を選ぶ ・ 十字で札へ` : input.device === 'touch' ? '指で動かす ・ 二本指で寄る ・ 地点に触れる' : 'ドラッグで動かす ・ ホイールで寄る ・ 地点を選ぶ'; },
  pickMid() { const r = this.cv.getBoundingClientRect(); this.pick({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }, 46); },
  close() { this.win = null; this.cv = null; this.info = null; this.drag = null; },
  zoom(f, px, py) {
    if (!this.cv) return; const r = this.cv.getBoundingClientRect(); if (px == null) { px = r.width / 2; py = r.height / 2; }
    const wx = this.cx + (px - r.width / 2) / this.scale, wz = this.cz + (py - r.height / 2) / this.scale;
    const fit = this.fit(); this.scale = clamp(this.scale * f, fit * 0.9, 0.42);
    this.cx = wx - (px - r.width / 2) / this.scale; this.cz = wz - (py - r.height / 2) / this.scale; this.draw();
  },
  pick(e, reach = 18) {
    const r = this.cv.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top; let best = null, bd = reach;
    for (const ht of this.hits) { const d = Math.hypot(ht.x - x, ht.y - y); if (d < bd) { bd = d; best = ht.p; } }
    this.sel = best; this.renderInfo(); this.draw();
  },
  cost(p) { const m = this.me(); return Math.max(10, Math.round(Math.hypot(p.x - m.x, p.z - m.z) / 50 / 5) * 5); },
  renderInfo() {
    const box = clear(this.info); const p = this.sel; const m = this.me();
    if (!p) {
      const n = places().filter((q) => state.discovered && state.discovered[q.id]).length;
      box.append(h('h3', null, '絵図の見方'), h('p', null, `足を踏み入れた土地は ${n} / ${places().length}。名の出ていない点は、まだ訪ねていない土地。`), h('p', 'kii-dim', '点を選ぶと、そこへすぐ飛べる。景色を見ながら行くなら、町の駕籠屋に頼む。'), btn('kii-btn kii-btn-shu', '名所の一覧から飛ぶ', () => openWin('fly')));
      return;
    }
    const known = !!(state.discovered && state.discovered[p.id]); const d = Math.hypot(p.x - m.x, p.z - m.z);
    box.append(h('h3', null, known ? p.name : '未踏の地'));
    if (known && p.kana) box.append(h('p', 'kii-dim', p.kana));
    box.append(h('p', null, `${TYPE_LABEL[p.t] || ''}${known && Number.isFinite(p.alt) ? `　標高 ${p.alt} m` : ''}　ここから ${fmtDist(d)}`));
    if (known && placeLore(p.id).tag) box.append(h('p', null, placeLore(p.id).tag));
    if (d > 12) box.append(btn('kii-btn kii-btn-shu', 'ここへ飛ぶ', () => act('fly', p.id)));
    if (!known) { box.append(h('p', 'kii-dim', '訪ねれば名と由来が書き込まれる。')); return; }
    if (INN_TYPES[p.t]) {
      if (d <= (p.R || 40)) box.append(h('p', 'kii-dim', 'いま、この町に居る。'));
      else {
        const cost = this.cost(p); const b = btn('kii-btn', `宿をとりながら歩いて行く（時が進む・${cost} 文）`, () => {
          if ((state.money || 0) < cost) return;
          if (ST.addMoney) ST.addMoney(-cost); else { state.money = Math.max(0, (state.money || 0) - cost); events.emit('money', -cost); }
          closeWin(); act('fastTravel', p.id, cost);
        });
        if ((state.money || 0) < cost) { b.disabled = true; box.append(b, h('p', 'kii-dim', `路銀が足りない（手持ち ${state.money || 0} 文）。`)); } else box.append(b);
      }
    }
    box.append(btn('kii-btn', '風土記で読む', () => { codexUI.tab = 'chishi'; codexUI.reg = p.reg; codexUI.place = p.id; openWin('codex'); }));
  },
  draw() {
    const cv = this.cv; if (!cv) return; const r = cv.getBoundingClientRect(); const w = r.width, ht = r.height; if (!w || !ht) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(ht * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(ht * dpr); }
    const pad = 300; this.cx = clamp(this.cx, -pad, CFG.WORLD_W + pad); this.cz = clamp(this.cz, -pad, CFG.WORLD_D + pad);
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); const s = this.scale;
    const X = (wx) => (wx - this.cx) * s + w / 2, Y = (wz) => (wz - this.cz) * s + ht / 2;
    c.fillStyle = '#c9bb97'; c.fillRect(0, 0, w, ht);
    if (this.base) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(this.base, X(0), Y(0), CFG.WORLD_W * s, CFG.WORLD_D * s); }
    c.strokeStyle = COL.sumi; c.lineWidth = 1; c.strokeRect(X(0) - 3, Y(0) - 3, CFG.WORLD_W * s + 6, CFG.WORLD_D * s + 6); c.lineWidth = 2.5; c.strokeRect(X(0) - 8, Y(0) - 8, CFG.WORLD_W * s + 16, CFG.WORLD_D * s + 16);
    const zr = s / this.fit(); c.textAlign = 'center'; c.textBaseline = 'middle';
    // 国と海の名
    const BIG = [['紀伊国', 135.47, 33.99, 1.25], ['大和国', 135.89, 34.31, 1], ['伊勢国', 136.38, 34.43, 1], ['志摩国', 136.83, 34.345, 0.6], ['和泉国', 135.44, 34.44, 0.7], ['熊野灘', 136.42, 33.78, 1.1], ['紀伊水道', 135.03, 33.72, 0.95], ['枯木灘', 135.52, 33.44, 0.7], ['伊勢の海', 136.76, 34.585, 0.7], ['茅渟の海', 135.14, 34.52, 0.7]];
    for (const [name, lon, lat, k] of BIG) {
      const [wx, wz] = CFG.ll2w(lon, lat); const fs = clamp(24 * k * Math.sqrt(zr), 13, 64);
      c.font = `${fs}px ${FONT_FUDE}`; c.fillStyle = name.endsWith('国') ? 'rgba(30,27,24,0.34)' : 'rgba(43,74,99,0.5)';
      const chars = [...name]; const gap = fs * 1.5; chars.forEach((ch, i) => c.fillText(ch, X(wx) + (i - (chars.length - 1) / 2) * gap, Y(wz)));
    }
    // 川の名
    if (zr > 1.5) {
      c.font = `12px ${FONT_BODY}`; c.fillStyle = COL.ai; c.strokeStyle = 'rgba(232,222,197,0.85)'; c.lineWidth = 3;
      for (const rv of (G.world.rivers || [])) { if (!rv.name || !rv.p) continue; const n = rv.p.length / 4; const i = Math.floor(n * 0.62) * 4; const x = X(rv.p[i]) + 10, y = Y(rv.p[i + 1]) - 9; c.strokeText(rv.name, x, y); c.fillText(rv.name, x, y); }
    }
    // 地点
    this.hits = []; const rects = []; const minS = zr < 1.5 ? 3 : zr < 3 ? 2 : 1; c.textAlign = 'left';
    const sorted = [...places()].sort((a, b) => (b.s || 0) - (a.s || 0));
    for (const p of sorted) {
      const x = X(p.x), y = Y(p.z); if (x < -30 || y < -30 || x > w + 30 || y > ht + 30) continue;
      const known = !!(state.discovered && state.discovered[p.id]); const sel = this.sel === p; this.hits.push({ x, y, p });
      if (!known) { c.fillStyle = 'rgba(30,27,24,0.55)'; c.beginPath(); c.arc(x, y, sel ? 3.5 : 2, 0, 7); c.fill(); if (sel) { c.strokeStyle = COL.shu; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 8, 0, 7); c.stroke(); } continue; }
      const rad = 2.5 + (p.s || 1) * 0.9; c.lineWidth = 1.4; c.strokeStyle = COL.sumi;
      if (p.t === 'castle') { c.fillStyle = COL.shu; c.fillRect(x - rad, y - rad, rad * 2, rad * 2); c.strokeRect(x - rad, y - rad, rad * 2, rad * 2); }
      else if (p.t === 'shrine' || p.t === 'oji') { c.fillStyle = COL.shu; c.beginPath(); c.moveTo(x, y - rad - 1); c.lineTo(x + rad + 0.5, y + rad); c.lineTo(x - rad - 0.5, y + rad); c.closePath(); c.fill(); c.stroke(); }
      else if (p.t === 'temple') { c.fillStyle = COL.sumi; c.beginPath(); c.moveTo(x, y - rad - 1); c.lineTo(x + rad + 1, y); c.lineTo(x, y + rad + 1); c.lineTo(x - rad - 1, y); c.closePath(); c.fill(); }
      else if (p.t === 'pass' || p.t === 'peak') { c.beginPath(); c.moveTo(x - rad - 1, y + rad); c.lineTo(x, y - rad); c.lineTo(x + rad + 1, y + rad); c.stroke(); }
      else { c.fillStyle = COL.washi; c.beginPath(); c.arc(x, y, rad, 0, 7); c.fill(); c.stroke(); if (INN_TYPES[p.t]) { c.fillStyle = COL.sumi; c.beginPath(); c.arc(x, y, rad * 0.4, 0, 7); c.fill(); } }
      if (sel) { c.strokeStyle = COL.shu; c.lineWidth = 2; c.beginPath(); c.arc(x, y, rad + 6, 0, 7); c.stroke(); }
      if ((p.s || 1) < minS && !sel) continue;
      const fs = clamp(11 + (p.s || 1) * 1.4, 12, 17); c.font = `${fs}px ${FONT_BODY}`; const tw = c.measureText(p.name).width;
      const rc = { x: x + rad + 4, y: y - fs / 2 - 1, w: tw + 2, h: fs + 2 };
      if (!sel && rects.some((q) => rc.x < q.x + q.w && rc.x + rc.w > q.x && rc.y < q.y + q.h && rc.y + rc.h > q.y)) continue;
      rects.push(rc); c.lineWidth = 3.5; c.strokeStyle = 'rgba(232,222,197,0.9)'; c.strokeText(p.name, rc.x, y); c.fillStyle = COL.sumi; c.fillText(p.name, rc.x, y);
    }
    // 調べの目当て
    for (const t of (lastHud && lastHud.targets) || []) {
      const x = X(t.x), y = Y(t.z); c.strokeStyle = COL.shu; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 9, 0, 7); c.stroke(); c.beginPath(); c.arc(x, y, 4, 0, 7); c.fillStyle = COL.shu; c.fill();
      if (t.label) { c.font = `12px ${FONT_BODY}`; c.lineWidth = 3.5; c.strokeStyle = 'rgba(232,222,197,0.9)'; c.strokeText(t.label, x + 13, y + 13); c.fillStyle = COL.shu; c.fillText(t.label, x + 13, y + 13); }
    }
    if (input.device === 'pad') { c.strokeStyle = COL.shu; c.lineWidth = 1.6; c.beginPath(); c.arc(w / 2, ht / 2, 13, 0, 7); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(w / 2 + a * 9, ht / 2 + b * 9); c.lineTo(w / 2 + a * 20, ht / 2 + b * 20); } c.stroke(); }
    // 現在地
    const m = this.me(); c.save(); c.translate(X(m.x), Y(m.z)); c.rotate(m.yaw); c.fillStyle = COL.shu; c.strokeStyle = COL.washi; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(0, -11); c.lineTo(7, 8); c.lineTo(0, 4); c.lineTo(-7, 8); c.closePath(); c.fill(); c.stroke(); c.restore();
    // 方位と縮尺（一里）
    const bx = w - 52, by = ht - 62; c.strokeStyle = COL.sumi; c.fillStyle = COL.sumi; c.lineWidth = 1.2; c.beginPath(); c.moveTo(bx, by + 22); c.lineTo(bx, by - 20); c.moveTo(bx - 16, by); c.lineTo(bx + 16, by); c.stroke();
    c.beginPath(); c.moveTo(bx, by - 26); c.lineTo(bx - 5, by - 14); c.lineTo(bx + 5, by - 14); c.closePath(); c.fillStyle = COL.shu; c.fill();
    c.font = `15px ${FONT_FUDE}`; c.textAlign = 'center'; c.fillStyle = COL.sumi; c.fillText('北', bx, by - 37);
    let ri = 1; const riM = 3927 / CFG.SCALE; while (riM * ri * s < 46 && ri < 16) ri *= 2; const len = riM * ri * s; const ex = w - 84, ey = ht - 18;
    c.lineWidth = 1.5; c.strokeStyle = COL.sumi; c.beginPath(); c.moveTo(ex - len, ey - 5); c.lineTo(ex - len, ey); c.lineTo(ex, ey); c.lineTo(ex, ey - 5); c.stroke();
    c.font = `12px ${FONT_BODY}`; c.textAlign = 'right'; c.fillText(`${ri} 里`, ex - len - 6, ey - 3);
  },
};

// ───────── 名所へ飛ぶ。絵の札を選ぶと、そこへ降りる
const flyUI = {
  box: null, last: null,
  open() {
    this.box = h('div', 'kii-fly'); for (const [g, l] of LANDMARKS) { const grid = h('div', 'kii-fly-grid'); for (const [id, name] of l) { const p = placeById(id); if (!p) continue; const im = h('img'); im.src = `./data/fly/${id}.jpg`; im.alt = ''; im.loading = 'lazy'; im.onerror = () => im.remove(); const here = lastHud && lastHud.place && lastHud.place.id === id;
      const b = btn('kii-fly-b' + (state.discovered[id] ? ' is-known' : ''), h('span', 'kii-fly-pic', im), () => { this.last = id; act('fly', id); }); b.append(h('b', null, name), h('small', null, here ? 'いま、ここに居る' : placeLore(id).tag || TYPE_LABEL[p.t] || '')); b.dataset.id = id; grid.append(b); } this.box.append(h('section', null, h('h3', null, g), grid)); }
    const w = winFrame('名所へ飛ぶ', '選ぶとすぐに着く。時も路銀も減らない', this.box); w.classList.add('is-fly'); const b = this.box.querySelector(`[data-id="${this.last}"]`) || this.box.querySelector('button'); b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'center' });
  },
  jump(d) { const S = [...this.box.querySelectorAll('section')], i = S.findIndex((s) => s.contains(document.activeElement)), s = S[(Math.max(0, i) + d + S.length) % S.length]; s.querySelector('button').focus({ preventScroll: true }); s.scrollIntoView({ block: 'start' }); },
};
// ───────── 風土記
const codexUI = {
  tab: 'chishi', reg: null, place: null, route: null, feat: null, quest: null, jken: null, wrong: null, body: null, tabsEl: null,
  TABS: [['jiken', '事件帳'], ['chishi', '地誌'], ['kaido', '街道'], ['tebiki', '暮らしの手引き'], ['shirabe', '調べ'], ['nokyo', '納経帳'], ['aji', '味くらべ帳']],
  open() {
    this.tabsEl = h('div', 'kii-tabs'); this.tabsEl.setAttribute('role', 'tablist');
    this.body = h('div'); this.body.style.cssText = 'position:absolute;inset:0';
    winFrame('紀伊風土記', null, this.body, this.tabsEl); this.render();
    const b = this.tabsEl.querySelector('[aria-selected="true"]'); if (b) b.focus({ preventScroll: true });
  },
  render() { const a = document.activeElement, t = a && D.winHost.contains(a) ? (a.querySelector('.t') || a).textContent : null; this.paint(); if (t != null) { const b = [...D.winHost.querySelectorAll('button')].find((q) => (q.querySelector('.t') || q).textContent === t && !q.disabled) || D.winHost.querySelector('[aria-selected="true"]'); if (b) b.focus({ preventScroll: true }); } },
  paint() {
    clear(this.tabsEl);
    for (const [id, label] of this.TABS) { const b = btn('kii-tab', label, () => { this.tab = id; this.render(); }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(this.tab === id)); this.tabsEl.append(b); }
    clear(this.body);
    ({ jiken: this.jiken, chishi: this.chishi, kaido: this.kaido, tebiki: this.tebiki, shirabe: this.shirabe, nokyo: this.nokyo, aji: () => ajiUI.paint(this) })[this.tab].call(this);
  },
  cols(n) { const g = h('div', 'kii-codex' + (n === 2 ? ' two' : n === 1 ? ' one' : '')); const cs = []; for (let i = 0; i < n; i++) { const c = h('div', 'kii-col'); cs.push(c); g.append(c); } this.body.append(g); return cs; },
  item(title, sub, current, fn, cls) { const b = btn('kii-item' + (cls ? ' ' + cls : ''), null, fn); b.append(h('span', 't', title), sub ? h('span', 's', sub) : null); if (current) b.setAttribute('aria-current', 'true'); return h('li', null, b); },
  jiken() {
    const [c1, c2] = this.cols(2); const all = CASES.CASES, st = (c) => CASES.status(c), nm = (id) => (placeById(id) || {}).name || id; const show = all.filter((c) => st(c) === 'open' || st(c) === 'done' || (st(c) === 'ready' && (c.chapter || state.heard[c.id] || state.discovered[c.place])));
    const track = CASES.caseById[state.trackCase]; if (!this.jken || !show.some((c) => c.id === this.jken)) this.jken = ((track && show.includes(track) && track) || show.find((c) => st(c) === 'open') || show[0] || {}).id;
    const group = (label, l) => { if (!l.length) return; const ul = h('ul', 'kii-list'); for (const c of l) { const s = st(c); ul.append(this.item(c.title, `${c.chapter ? `本筋　第${'一二三四五六七'[c.chapter - 1]}章` : c.kind}　${nm(c.place)}${state.trackCase === c.id ? '　◆目印' : ''}`, this.jken === c.id, () => { this.jken = c.id; this.wrong = null; this.render(); }, s === 'done' ? 'is-done' : '')); } c1.append(h('div', 'kii-case-group', label), ul); };
    group('追っている事件', show.filter((c) => st(c) === 'open')); group('耳にした事件', show.filter((c) => st(c) === 'ready')); group('片づいた事件', show.filter((c) => st(c) === 'done'));
    const rest = all.length - show.length; if (rest) c1.append(h('p', 'kii-win-note', `まだ耳にしていない事件　${rest} 件。旅先の世間話に、噂が混じる。`));
    const read = h('div', 'kii-read kii-case'); c2.append(read); const c = CASES.caseById[this.jken]; if (!c) return; const s = st(c), r = state.cases[c.id], has = (t) => !!(r && r.k[t]); const seal = (k, t, note) => h('h4', null, h('span', 'kii-seal', k), t, note ? h('span', 'kii-win-note', note) : null);
    read.append(h('h3', null, c.title), h('p', 'meta', `${c.chapter ? '本筋' : c.kind}　${nm(c.place)}　頼み手 ${c.cast[c.hook].name}`), h('p', null, c.blurb));
    const g = CASES.goal(c); if (g) { const t = CASES.targetOf(c); read.append(h('div', 'kii-case-goal', h('span', null, h('b', null, '次に　'), g.text, t ? h('span', 'kii-dim', `　（${nm(t.place)}）`) : null), btn('kii-btn' + (state.trackCase === c.id ? ' is-on' : ''), state.trackCase === c.id ? '目印を外す' : '目印を付ける', () => { CASES.track(c.id); this.render(); }))); }
    if (s === 'ready') { read.append(h('p', 'kii-dim', `${nm(c.place)}で${c.cast[c.hook].name}（${c.cast[c.hook].job}）に会えば、話が始まる。`)); return; }
    if (s === 'done') { const e = c.ends.find((q) => q.id === r.end); read.append(seal('結', e.label), ...e.text.map((t) => h('p', null, t)), h('p', 'kii-case-rumor', `世間では ―「${e.rumor}」`)); }
    // 推理
    if (s === 'open') {
      const solved = CASES.test(c, 'solved'); read.append(seal('解', '筋を立てる', solved ? '筋は一本につながった' : ''));
      for (const d of c.deduce) {
        const ok = has(d.id), can = CASES.test(c, d.need); const box = h('div', 'kii-ded' + (ok ? ' is-ok' : can ? '' : ' is-lock')); box.append(h('p', 'q', can || ok ? d.q : '（まだ材料が足りない）')); read.append(box);
        if (ok) box.append(h('p', 'a', d.opts[d.a]), h('p', 'why', d.why));
        else if (can) { const basis = d.need.split('&').map((t) => CASES.nameOf(c, t.trim())).filter(Boolean); if (basis.length) box.append(h('p', 'kii-win-note', `拠りどころ：${basis.join('、')}`)); d.opts.forEach((o, i) => { const miss = this.wrong && this.wrong[c.id + d.id + i]; const b = btn('kii-ded-opt' + (miss ? ' is-miss' : ''), o, () => { const a = CASES.answer(c.id, d.id, i); if (a === false) { (this.wrong = this.wrong || {})[c.id + d.id + i] = 1; toast('それでは、つじつまが合わない。聞き書きを読み返そう', 'bad'); } this.render(); }); if (miss) b.disabled = true; box.append(b); }); }
      }
    }
    const clues = Object.values(c.clues).filter((q) => has(q.id)); read.append(seal('証', '見つけた証拠', `${clues.length} / ${Object.keys(c.clues).length}`)); if (!clues.length) read.append(h('p', 'kii-dim', `まだ無い。「勘ばたらき」${input.device === 'touch' ? '' : `（${input.label('sense')}）`}で、近くの気にかかるものが浮かぶ。`));
    for (const q of clues) read.append(h('details', 'kii-fold', h('summary', null, q.name, h('span', 'kii-dim', `　${nm(q.place)}`)), ...q.text.map((t) => h('p', null, t))));
    const facts = Object.entries(c.facts).filter(([t]) => has(t)); read.append(seal('聞', '聞き書き', `${facts.length} / ${Object.keys(c.facts).length}`));
    for (const p of Object.values(c.cast)) { const l = facts.filter(([, f]) => f.who === p.key); if (l.length) read.append(h('div', 'kii-testi', h('b', null, p.name), ...l.map(([, f]) => h('p', null, f.text)))); }
    const known = Object.values(c.cast).filter((p) => p.key === c.hook || facts.some(([, f]) => f.who === p.key) || c.goals.some((q) => q.to === p.key && (!q.if || q === g))); read.append(seal('人', 'かかわりの人びと'));
    for (const p of known) { const w = CASES.whereabouts(p), met = facts.some(([, f]) => f.who === p.key); read.append(h('div', 'kii-testi', h('b', null, p.name), h('span', 'kii-dim', `　${p.job}　${p.age}歳　${w ? nm(w.place) + (w.hours ? `　${w.hours[0]}時〜${w.hours[1]}時ごろ` : '') : '行方知れず'}`), met ? h('p', null, p.life) : null, met ? h('p', 'kii-think', `「${p.think}」`) : null)); }
  },
  regionStats(reg) {
    let n = 0, found = 0, ents = 0, done = 0;
    for (const p of places()) { if (p.reg !== reg) continue; n++; if (state.discovered && state.discovered[p.id]) found++; const es = entriesOf(p.id); ents += es.length; es.forEach((e, i) => { if (state.surveyed && state.surveyed[`p:${p.id}:${i}`]) done++; }); }
    return { n, found, ents, done };
  },
  chishi() {
    const [c1, c2, c3] = this.cols(3); const regs = LORE.REGIONS || {};
    const ids = Object.keys(regs).length ? Object.keys(regs) : [...new Set(places().map((p) => p.reg))];
    if (!this.reg || !ids.includes(this.reg)) this.reg = (lastHud && lastHud.place && lastHud.place.reg) || ids[0];
    const l1 = h('ul', 'kii-list');
    for (const id of ids) {
      const st = this.regionStats(id); const li = this.item((regs[id] && regs[id].name) || id, `踏んだ土地 ${st.found}/${st.n}　調べ書き ${st.done}/${st.ents}`, this.reg === id, () => { this.reg = id; this.place = null; this.render(); });
      const m = h('span', 'kii-meter', h('i')); m.firstChild.style.width = `${st.ents ? Math.round(st.done / st.ents * 100) : 0}%`; li.firstChild.append(m); l1.append(li);
    }
    c1.append(l1);
    const list = places().filter((p) => p.reg === this.reg).sort((a, b) => (state.discovered[b.id] ? 1 : 0) - (state.discovered[a.id] ? 1 : 0) || (b.s || 0) - (a.s || 0));
    if (!this.place || !list.some((p) => p.id === this.place)) this.place = (list.find((p) => state.discovered[p.id]) || list[0] || {}).id;
    const l2 = h('ul', 'kii-list');
    for (const p of list) {
      const known = !!state.discovered[p.id]; const es = entriesOf(p.id); const done = es.filter((e, i) => state.surveyed[`p:${p.id}:${i}`]).length;
      l2.append(this.item(known ? p.name : '未踏の地', known ? `${TYPE_LABEL[p.t] || ''}　調べ書き ${done}/${es.length}` : (TYPE_LABEL[p.t] || ''), this.place === p.id, () => { this.place = p.id; this.render(); }, known ? '' : 'is-unknown'));
    }
    c2.append(l2);
    const read = h('div', 'kii-read'); c3.append(read);
    if (regs[this.reg] && regs[this.reg].desc) read.append(h('p', 'kii-dim', regs[this.reg].desc));
    const p = list.find((q) => q.id === this.place); if (!p) return;
    if (!state.discovered[p.id]) { read.append(h('h3', null, '未踏の地'), h('p', null, `この編にある${TYPE_LABEL[p.t] || '土地'}のひとつ。まだ足を踏み入れていない。訪ねれば名と由来が書き込まれる。`)); return; }
    const L = placeLore(p.id);
    read.append(h('h3', null, p.name), p.kana ? h('div', 'kana', p.kana) : null, L.tag ? h('p', 'tag', L.tag) : null,
      h('p', 'meta', `${TYPE_LABEL[p.t] || ''}${Number.isFinite(p.alt) ? `　標高 ${p.alt} m` : ''}${state.stamps && state.stamps[p.id] ? '　朱印あり' : ''}`));
    if (L.why) read.append(h('div', 'why-label', 'なぜ此処に'), h('p', null, L.why));
    if (Array.isArray(L.goods) && L.goods.length) { const ul = h('ul', 'kii-chips'); L.goods.forEach((g) => ul.append(h('li', null, String(g)))); read.append(ul); }
    entriesOf(p.id).forEach((e, i) => {
      const done = !!state.surveyed[`p:${p.id}:${i}`];
      if (done) read.append(h('h4', null, h('span', 'kii-seal', e.k || '記'), e.t || ''), h('p', null, e.b || ''));
      else read.append(h('h4', 'is-hidden', h('span', 'kii-seal', e.k || '記'), '●'.repeat(clamp([...(e.t || '')].length, 3, 12)), h('span', 'kii-win-note', '未調査')));
    });
  },
  kaido() {
    const [c1, c2] = this.cols(2); const routes = (G.world.routes || []); const RL = LORE.ROUTE_LORE || {};
    if (!this.route || !routes.some((r) => r.id === this.route)) this.route = (routes.find((r) => state.surveyed['r:' + r.id]) || routes[0] || {}).id;
    const l = h('ul', 'kii-list');
    for (const r of routes) l.append(this.item(r.name, `${ROUTE_KIND[r.k] || ''}　${fmtDist(r.len || 0)}${state.surveyed['r:' + r.id] ? '　書留済' : ''}`, this.route === r.id, () => { this.route = r.id; this.render(); }));
    c1.append(l);
    const r = routes.find((q) => q.id === this.route); const read = h('div', 'kii-read'); c2.append(read); if (!r) return;
    const via = (r.via || []).map((id) => placeById(id)).filter(Boolean).map((p) => (state.discovered[p.id] ? p.name : '…'));
    read.append(h('h3', null, r.name), h('p', 'meta', `${ROUTE_KIND[r.k] || ''}　道のり ${fmtDist(r.len || 0)}`), via.length ? h('p', 'kii-dim', via.join(' ― ')) : null);
    const L = RL[r.id] || {};
    if (state.surveyed['r:' + r.id]) {
      if (L.why) read.append(h('div', 'why-label', 'なぜこの道筋か'), h('p', null, L.why));
      if (Array.isArray(L.notes) && L.notes.length) { const ul = h('ul', 'kii-notes'); L.notes.forEach((n) => ul.append(h('li', null, String(n)))); read.append(h('h4', null, h('span', 'kii-seal', '道'), '道中の覚え'), ul); }
    } else read.append(h('p', null, 'この道はまだ書き留めていない。道を歩き、道端の調べどころで由来を確かめると、ここに記される。'));
  },
  tebiki() {
    const [c1, c2] = this.cols(2); const FW = LORE.FEATURE_WHY || {}; const keys = [...new Set([...Object.keys(FEATURE_LABEL), ...Object.keys(FW)])].filter((k) => FW[k] != null);
    const known = keys.filter((k) => state.surveyed['f:' + k]);
    if (!this.feat || !keys.includes(this.feat)) this.feat = known[0] || keys[0];
    const l = h('ul', 'kii-list');
    for (const k of keys) { const ok = !!state.surveyed['f:' + k]; l.append(this.item(ok ? (FEATURE_LABEL[k] || k) : '●●●', ok ? '' : 'まだ見ていない', this.feat === k, () => { this.feat = k; this.render(); }, ok ? '' : 'is-unknown')); }
    c1.append(h('p', 'kii-win-note', `見て確かめたもの ${known.length} / ${keys.length}`), l);
    const read = h('div', 'kii-read'); c2.append(read); const k = this.feat; if (!k) { read.append(h('p', null, 'まだ何も書き留めていない。')); return; }
    if (!state.surveyed['f:' + k]) { read.append(h('h3', null, '●●●'), h('p', null, '道や村で実物を見て調べると、なぜそれがそこに在るのかがここに記される。')); return; }
    const v = FW[k]; const text = typeof v === 'string' ? v : (v && (v.b || v.why || v.text)) || '';
    read.append(h('h3', null, (v && v.t) || FEATURE_LABEL[k] || k), h('div', 'why-label', 'なぜ在るのか'), h('p', null, text));
  },
  shirabe() {
    const [c1, c2] = this.cols(2); const qs = Array.isArray(LORE.QUESTS) ? LORE.QUESTS : []; const Q = state.quests || {};
    const rank = (q) => (Q[q.id] ? (Q[q.id].done ? 1 : 0) : 2);
    const sorted = [...qs].sort((a, b) => rank(a) - rank(b));
    if (!this.quest || !qs.some((q) => q.id === this.quest)) this.quest = (sorted[0] || {}).id;
    const l = h('ul', 'kii-list');
    for (const q of sorted) { const s = Q[q.id]; l.append(this.item(q.title || q.id, s ? (s.done ? '書き上げた' : `進行中　${Math.min(s.step || 0, (q.steps || []).length)}/${(q.steps || []).length}`) : '未着手', this.quest === q.id, () => { this.quest = q.id; this.render(); })); }
    c1.append(l);
    const read = h('div', 'kii-read'); c2.append(read); const q = qs.find((x) => x.id === this.quest); if (!q) { read.append(h('p', null, '調べの頼まれ事はまだ無い。')); return; }
    const s = Q[q.id]; const start = placeById(q.place);
    read.append(h('h3', null, q.title || ''), h('p', 'meta', `頼み手　${q.giver || '―'}${q.reward ? `　手当 ${q.reward} 文` : ''}`));
    if (!s) { read.append(h('p', null, `まだ引き受けていない。${start ? (state.discovered[start.id] ? `${start.name}で話を聞く。` : 'まだ訪ねていない土地で頼まれる。') : ''}`)); return; }
    const ul = h('ul', 'kii-steps');
    (q.steps || []).forEach((st, i) => { const at = placeById(st.at); const li = h('li', s.done || i < (s.step || 0) ? 'is-done' : i === (s.step || 0) ? 'is-now' : '', h('span', null, `${st.text || ''}${at ? `（${at.name}）` : ''}`)); ul.append(li); });
    read.append(ul); if (s.done && q.done) read.append(h('h4', null, h('span', 'kii-seal', '結'), '結び'), h('p', null, q.done));
  },
  nokyo() {
    const [c] = this.cols(1); const ids = Object.keys(state.stamps || {}).filter((id) => state.stamps[id]);
    c.append(h('p', 'kii-win-note', `社寺で受けた朱印　${ids.length} 箇所`));
    if (!ids.length) { c.append(h('p', null, 'まだ一つも受けていない。社寺の拝殿や納経所で頼むと、ここに朱印が押される。')); return; }
    const grid = h('div', 'kii-stamps');
    for (const id of ids) {
      const p = placeById(id); const name = (p && p.name) || id; const joined = name.replace(/[ 　]/g, ''); const short = [...joined].length <= 5 && !joined.includes('・') ? joined : (name.replace(/[ 　・].*$/, '') || name);
      const ring = h('div', 'kii-stamp-ring' + ([...short].length > 4 ? ' is-long' : ''), h('span', null, short)); ring.style.transform = `rotate(${(strHash(id) % 13) - 6}deg)`;
      grid.append(h('div', 'kii-stamp', ring, h('small', null, name)));
    }
    c.append(grid);
  },
};

// ───────── 品書き（メニュー）
const segOf = (items, cur, fn, idp) => { const g = h('div', 'kii-seg'); items.forEach(([val, label]) => { const b = btn('kii-btn', label, () => { if (fn(val) === false) return; [...g.children].forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }); b.id = `${idp}-${val}`; b.setAttribute('aria-pressed', String(val === cur)); g.append(b); }); return g; };
const rangeOf = (id, key, min, max, step, def = 1) => { const i = h('input'); i.type = 'range'; i.id = id; i.min = min; i.max = max; i.step = step; i.value = settings()[key] ?? def; i.addEventListener('input', () => { const v = parseFloat(i.value); settings()[key] = v; act('setSetting', key, v); }); return i; };
const checkOf = (id, key, def = false) => { const i = h('input'); i.type = 'checkbox'; i.id = id; i.checked = !!(settings()[key] ?? def); i.addEventListener('change', () => { settings()[key] = i.checked; act('setSetting', key, i.checked); }); return i; };
const rowOf = (label, ctl, forId) => { const lab = h(forId ? 'label' : 'div', forId ? null : 'lab', label); if (forId) lab.htmlFor = forId; return h('div', 'kii-row', lab, ctl); };
const menuUI = {
  timeText() { const t = G && G.env ? G.env.time : 12, m = Math.round(t * 60) % 1440; return `${G && G.env ? G.env.clockText() : ''}（今の${Math.floor(m / 60)}時${m % 60 ? `${m % 60}分` : ''}ごろ）`; },
  open() {
    const s = settings(); const now = h('div', 'kii-win-note kii-now'); const slide = h('input'); slide.type = 'range'; slide.id = 'kii-set-time'; slide.min = 0; slide.max = 24; slide.step = 0.05; slide.dataset.step = 0.25; slide.value = G.env ? G.env.time : 12;
    const tick = () => { now.textContent = this.timeText(); slide.setAttribute('aria-valuetext', now.textContent); }; slide.addEventListener('input', () => { act('setHour', parseFloat(slide.value) % 24); tick(); }); tick();
    const quick = h('div', 'kii-seg'); for (const [n, v] of HOURS) quick.append(btn('kii-btn', n, () => { slide.value = v; act('setHour', v); tick(); }));
    const press = (idp, val) => D.winHost.querySelectorAll(`[id^="${idp}-"]`).forEach((b) => b.setAttribute('aria-pressed', String(b.id === `${idp}-${val}`)));
    const menu = h('div', 'kii-menu kii-paper', h('h2', null, '品書き'),
      h('div', 'kii-menu-main',
        btn('kii-btn kii-btn-shu', 'つづける', () => closeWin()),
        btn('kii-btn', '記録（保存・読み込み）', () => recUI.open()),
        btn('kii-btn', '名所へ飛ぶ', () => openWin('fly')), btn('kii-btn', '地図', () => openWin('map')), btn('kii-btn', '事件帳', () => openCases()), btn('kii-btn', '風土記', () => { if (codexUI.tab === 'jiken') codexUI.tab = 'chishi'; openWin('codex'); }),
        btn('kii-btn', '操作の割り当て', () => openWin('keys')),
        btn('kii-btn', '題字へ戻る', () => { act('saveNow'); closeWin(true); showTitle(); })),
      h('h3', null, '天気と時'),
      rowOf('天気', segOf(WEATHER, s.weather || 'auto', (v) => { settings().weather = v; act('setWeather', v); press('kii-set-season', settings().season ?? -1); }, 'kii-set-weather')),
      rowOf('時刻', h('div', 'kii-time', slide, now, quick), 'kii-set-time'),
      rowOf('時の進み', segOf(CLOCK, s.clock ?? 1, (v) => { settings().clock = v; act('setSetting', 'clock', v); }, 'kii-set-clock')),
      rowOf('季節', segOf(SEASON_NAMES.map((n, i) => [i - 1, n]), s.season ?? -1, (v) => { settings().season = v; act('setSeason', v); act('setSetting', 'season', v); press('kii-set-weather', settings().weather || 'auto'); tick(); }, 'kii-set-season')),
      h('h3', null, '音と絵'),
      rowOf('音量', rangeOf('kii-set-volume', 'volume', 0, 1, 0.05), 'kii-set-volume'),
      rowOf('音楽の音量', rangeOf('kii-set-music', 'music', 0, 1, 0.05), 'kii-set-music'),
      rowOf('画質', segOf(QUALITY, s.quality || 'high', (v) => { settings().quality = v; act('setSetting', 'quality', v); }, 'kii-set-quality')),
      h('h3', null, '操作'), keysList());
    menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', '品書き');
    D.winHost.append(menu); const b = menu.querySelector('button'); if (b) b.focus({ preventScroll: true });
  },
};
// ───────── 操作の割り当て
const keysUI = {
  btns: [],
  open() {
    this.btns = []; const list = h('div', 'kii-binds'); list.append(h('div', 'kii-bind is-head', h('span', null, '動作'), h('span', null, '鍵盤・マウス'), h('span', null, 'コントローラー')));
    for (const [id, name, , pad] of ACTIONS) { const mk = (kind) => { const b = btn('kii-btn kii-bind-b', '', () => this.listen(kind, id, b)); b.setAttribute('aria-label', `${name}（${kind === 'pad' ? 'コントローラー' : '鍵盤・マウス'}）`); this.btns.push([b, kind, id]); return b; }; list.append(h('div', 'kii-bind', h('span', null, name), mk('keys'), pad != null ? mk('pad') : h('span', 'kii-dim kii-fixed', '左スティック'))); }
    const reset = (kind, t) => btn('kii-btn', t, () => { input.resetBinds(kind); toast('割り当てを既定に戻した', 'good'); });
    this.state = h('p', 'kii-win-note');
    const body = h('div', 'kii-keyswin', this.state, h('p', 'kii-dim', '変えたい札を選び、新しい鍵かボタンを押す。ほかの動作と重なったときは、二つを入れ替える。Esc はいつでも品書き。'), list, h('div', 'kii-menu-main', reset('keys', '鍵盤・マウスを既定に戻す'), reset('pad', 'コントローラーを既定に戻す')), h('h3', null, '効き具合'),
      rowOf('視点の感度（マウス・指）', rangeOf('kii-set-sens', 'sens', 0.3, 2.5, 0.1), 'kii-set-sens'), rowOf('視点の感度（スティック）', rangeOf('kii-set-padsens', 'padSens', 0.3, 2.5, 0.1), 'kii-set-padsens'),
      rowOf('スティックの遊び', rangeOf('kii-set-dead', 'dead', 0.05, 0.4, 0.01, 0.15), 'kii-set-dead'), rowOf('視点の上下を逆に', checkOf('kii-set-inverty', 'invertY'), 'kii-set-inverty'), rowOf('左右のスティックを入れ替える', checkOf('kii-set-swap', 'swapSticks'), 'kii-set-swap'), rowOf('打ったときの震え', checkOf('kii-set-vib', 'vibrate', true), 'kii-set-vib'));
    const w = winFrame('操作の割り当て', null, body); w.classList.add('is-keys'); const c = w.querySelector('.kii-win-close'); const back = btn('kii-btn kii-win-close', keyed('品書きへ戻る', 'back'), () => openWin('menu')); c.replaceWith(back); this.labels(); this.btns[0][0].focus({ preventScroll: true });
  },
  labels() { if (win !== 'keys') return; for (const [b, kind, id] of this.btns) { b.textContent = input.codeLabel(kind, input.code(kind, id)); b.classList.remove('is-wait'); } this.state.textContent = input.padBlocked ? 'この場所では、コントローラーの読み取りが許されていない。' : input.padConnected ? `つながっているコントローラー：${input.padName.replace(/\(.*$/, '').trim() || '名前なし'}` : 'コントローラーはつながっていない。つないで、どれかのボタンを押す。'; },
  listen(kind, id, b) {
    if (kind === 'pad' && !input.padConnected) { toast('先にコントローラーをつなぎ、どれかのボタンを押す', 'bad'); return; }
    this.labels(); b.textContent = '押して…'; b.classList.add('is-wait'); input.listen(kind, (code) => { if (win !== 'keys') return; if (code === false) toast('その鍵は使えない。ほかの鍵を選ぶ', 'bad'); else if (code) { const o = input.bind(kind, id, code); if (o) toast(`「${o}」と入れ替えた`, 'good'); } this.labels(); b.focus({ preventScroll: true }); });
  },
};

function openCases(id) { codexUI.tab = 'jiken'; if (id) codexUI.jken = id; if (win === 'codex') codexUI.render(); else openWin('codex'); }
// ───────── 十字とスティック、矢印の鍵で、札から札へ移る
function scope() { if (!D || loadingOn) return null; return entryOpen || sheetOpen ? D.overHost : introOn ? D.intro : dlg ? D.dlg : win ? D.winHost : titleOn ? D.title : null; }
const focusables = (s) => [...s.querySelectorAll('button:not(:disabled),input:not(:disabled),summary')].filter((e) => e.getClientRects().length);
function focusFirst(s) { const l = focusables(s); const b = s.querySelector('.kii-map-info button:not(:disabled)') || l.find((e) => e.getAttribute('aria-current') === 'true') || l.find((e) => e.getAttribute('aria-selected') === 'true') || l[0]; if (b) b.focus({ preventScroll: true }); return b; }
function scroller(s) { const l = [...s.querySelectorAll('.kii-col:last-child,.kii-codex,.kii-menu,.kii-sheet,.kii-scroll-body,.kii-keyswin,.kii-fly,.kii-map-info,.kii-dlg')]; if (s.scrollHeight > s.clientHeight + 4) l.push(s); return l.find((e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)); }
function scrollBy(d) { const s = scope(), e = s && scroller(s); if (!e) return false; const t = e.scrollTop; e.scrollTop += d; return Math.abs(e.scrollTop - t) > 0.5; }
function nav(dx, dy) {
  const s = scope(); if (!s) return; if (dlg && !sheetOpen && dlg.i < dlg.pages.length - 1) return; const cur = document.activeElement; const list = focusables(s);
  if (!cur || !list.includes(cur)) { focusFirst(s); return; }
  if (cur.type === 'range' && dx) { const st = parseFloat(cur.dataset.step || cur.step) || 0.1; cur.value = clamp(parseFloat(cur.value) + dx * st, +cur.min, +cur.max); cur.dispatchEvent(new Event('input')); return; }
  const a = cur.getBoundingClientRect(); let best = null, bs = 1e9, gap = 0;
  for (const e of list) {
    if (e === cur) continue; const b = e.getBoundingClientRect(); const g = dy > 0 ? b.top - a.bottom : dy < 0 ? a.top - b.bottom : dx > 0 ? b.left - a.right : a.left - b.right; if (g < -Math.min(8, (dy ? Math.min(a.height, b.height) : Math.min(a.width, b.width)) * 0.4)) continue;
    const off = dy ? Math.max(0, b.left - a.right, a.left - b.right) : Math.max(0, b.top - a.bottom, a.top - b.bottom); if (dx && off > 40) continue; const c = dy ? Math.abs(b.left - a.left) : Math.abs((b.top + b.bottom) / 2 - (a.top + a.bottom) / 2); const k = Math.max(0, g) + off * 2.2 + c * 0.12; if (k < bs) { bs = k; best = e; gap = g; }
  }
  if (dy && (!best || gap > 240) && scrollBy(dy * 90)) return; if (best) { best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (G.audio) G.audio.ui('move'); }
}
function padConfirm() {
  const s = scope(); if (!s) return; const a = document.activeElement;
  if (dlg && !sheetOpen && !entryOpen) { if (dlg.i < dlg.pages.length - 1 || !D.dlgOpts.contains(a)) dlgAdvance(true); else a.click(); return; }
  if (win === 'map' && a === mapUI.cv) { mapUI.pickMid(); return; } if (a && s.contains(a) && a !== s && a.type !== 'range' && a.matches('button,input,summary')) { a.click(); return; } if (entryOpen || sheetOpen) closeOver(); else focusFirst(s);
}
function padBack(all) { if (entryOpen || sheetOpen) closeOver(); else if (dlg) closeDlg(); else if (win === 'keys' && !all) openWin('menu'); else if (win) closeWin(); }
function padTab(d) { if (win === 'hold') { holdCtl.near(d * 0.12); return; } if (win === 'map') { mapUI.zoom(d > 0 ? 1.5 : 1 / 1.5); return; } if (win === 'fly') { flyUI.jump(d); return; } if (win !== 'codex') return; const T = codexUI.TABS, i = T.findIndex((t) => t[0] === codexUI.tab); codexUI.tab = T[(i + d + T.length) % T.length][0]; codexUI.render(); const b = codexUI.tabsEl.querySelector('[aria-selected="true"]'); if (b) b.focus({ preventScroll: true }); }
function padMap(x, y, ry, dt, rx = 0) { if (win === 'hold' && holdCtl && !entryOpen && !sheetOpen) { if (holdCtl.done && Math.abs(ry) > Math.abs(rx)) holdCtl.card.scrollTop += ry * 900 * dt; else if (rx || ry) holdCtl.turn(rx * dt * 2.6, ry * dt * 2.6); return 2; } if (win !== 'map' || !mapUI.cv || entryOpen || sheetOpen) return false; if (x || y) { const k = 620 * dt / mapUI.scale; mapUI.cx += x * k; mapUI.cz += y * k; mapUI.cv.focus({ preventScroll: true }); } if (ry) mapUI.zoom(Math.exp(-ry * 1.8 * dt)); else if (x || y) mapUI.draw(); return true; }
// 動作を受ける。画面で使ったら true
function onAct(a) {
  if (a === 'save') { recUI.open(); return true; }
  if (loadingOn || titleOn || introOn || entryOpen || sheetOpen || dlg) return true;
  if (a === 'map') toggleWin('map'); else if (a === 'fly') toggleWin('fly'); else if (a === 'codex') { if (win !== 'codex' && codexUI.tab === 'jiken') codexUI.tab = 'chishi'; toggleWin('codex'); } else if (a === 'cases') { if (win === 'codex' && codexUI.tab === 'jiken') closeWin(); else openCases(); } else if (a === 'menu') { if (win) closeWin(); else openWin('menu'); } else return !!win; return true;
}
// ───────── 鍵。画面で使ったら true
const ARROW = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
function onKey(e, a) {
  if (e.defaultPrevented || loadingOn) return true;
  const k = e.key, on = e.target, typing = typingTarget(e), ar = ARROW[e.code], mod = e.metaKey || e.ctrlKey || e.altKey, use = () => { e.preventDefault(); return true; };
  const ok = a === 'interact' || (k === 'Enter' && on.tagName !== 'BUTTON' && on.tagName !== 'SUMMARY');
  if (ar && blocking() && !mod && !typing && on !== mapUI.cv) { nav(ar[0], ar[1]); return use(); }
  if (a === 'save' && !recOn && !introOn && !typing && !mod && !e.repeat) { recUI.open(); return use(); }
  if (recOn && ok && a === 'interact') { if (!e.repeat) padConfirm(); return use(); }
  if (entryOpen || sheetOpen) { if (k === 'Escape' || (!typing && !e.repeat && ok && performance.now() - overAt > 260)) { closeOver(); return use(); } return true; }
  if (introOn || titleOn) return true;
  if (dlg) {
    if (k === 'Escape') { closeDlg(); return use(); } if (e.repeat) return true;
    if (k >= '1' && k <= '9' && dlg.i >= dlg.pages.length - 1) { const i = +k - 1; if (dlg.options[i] && performance.now() - dlg.at > 260) { dlgChoose(i); return use(); } return true; }
    if (ok || k === ' ') { dlgAdvance(true); return use(); } return true;
  }
  if (k === 'Escape') { if (win === 'keys') openWin('menu'); else if (win) closeWin(); else openWin('menu'); return use(); }
  if (win === 'hold' && a === 'interact' && !mod) { if (!e.repeat) padConfirm(); return use(); }
  if (win && (typing || e.repeat || mod || k === 'Tab')) return true; if (e.repeat || mod) return blocking();
  if (['map', 'cases', 'codex', 'menu', 'fly'].includes(a)) { onAct(a); return use(); } return blocking();
}

// ───────── 部品どうしの連絡
function surveyTitle(key) {
  const s = String(key || '').split(':');
  if (s[0] === 'p') { const e = entriesOf(s[1])[+s[2]]; const p = placeById(s[1]); return e ? `${p ? p.name + '　' : ''}${e.t || ''}` : ''; }
  if (s[0] === 'r') { const r = (G && G.world && (G.world.routes || []).find((x) => x.id === s[1])); return r ? r.name : ''; }
  if (s[0] === 'f') return FEATURE_LABEL[s[1]] || '';
  return '';
}
function wireEvents() {
  events.on('money', (n) => { if (!n) return; toast(`路銀 ${n > 0 ? '＋' : '－'}${Math.abs(Math.round(n))} 文`, 'money'); });
  events.on('survey', (key) => { const t = surveyTitle(key); toast(t ? `風土記に書き留めた ― ${t}` : '風土記に書き留めた', 'good'); });
  events.on('discover', (p) => { if (!p) return; const pl = typeof p === 'string' ? placeById(p) : p; if (pl) banner(pl.name, placeLore(pl.id).tag || TYPE_LABEL[pl.t] || ''); });
  events.on('quest', (d) => { if (!d) return; const q = (Array.isArray(LORE.QUESTS) ? LORE.QUESTS : []).find((x) => x.id === d.id); const t = (q && q.title) || ''; toast(d.done ? `調べを書き上げた ― ${t}` : (d.step | 0) === 0 ? `新しい調べ ― ${t}` : `調べが進んだ ― ${t}`, 'good'); });
  events.on('stamp', (d) => { const p = typeof d === 'string' ? placeById(d) : d; toast(`納経帳に朱印を受けた${p && p.name ? ' ― ' + p.name : ''}`, 'good'); });
}

// ───────── 手に取った品（中身は hold.js が作る）
let holdCtl = null;
const holdUI = { open() { D.backdrop.hidden = true; D.winHost.append(holdCtl.el); } };
// ───────── 味くらべ帳
const ajiUI = {
  key: null,
  paint(cx) {
    const [c1, c2] = cx.cols(2), T = Object.entries(state.tasted || {}).map(([k, r]) => ({ ...record(r), key: k })).filter((r) => r.f), bag = (state.bag || []).filter((q) => foodById[q.id]), gd = Object.entries(state.goods || {}).filter(([id, n]) => n > 0 && goodById[id]);
    if (bag.length) { c1.append(h('h3', 'kii-aji-h', '包みの中（まだ食べていない）')); const l = h('ul', 'kii-list'); bag.forEach((q) => l.append(cx.item(foodById[q.id].name, `${q.place}　${q.shop}　取り出して食べる`, false, () => act('eatBag', state.bag.indexOf(q))))); c1.append(l); }
    if (!T.length) c1.append(h('p', 'kii-dim', 'まだ何も味わっていない。店ののれんをくぐり、品を手に取って食べると、ここに味が書き留められる。'));
    if (!T.some((r) => r.key === this.key)) this.key = (T.slice().sort((a, b) => b.at - a.at)[0] || {}).key; const kinds = [...new Set(T.map((r) => r.f.kind))];
    for (const k of kinds) { const all = FOODS.filter((f) => f.kind === k).length, l = T.filter((r) => r.f.kind === k).sort((a, b) => b.at - a.at); c1.append(h('h3', 'kii-aji-h', FOODKIND[k], h('small', null, `${new Set(l.map((r) => r.id)).size} / ${all}種`))); const ul = h('ul', 'kii-list'); for (const r of l) ul.append(cx.item(r.f.name, `${r.place}　${r.shop}`, r.key === this.key, () => { this.key = r.key; cx.render(); })); c1.append(ul); }
    if (gd.length) { c1.append(h('h3', 'kii-aji-h', '買った土産'), h('ul', 'kii-aji-goods', ...gd.map(([id, n]) => h('li', null, `${goodById[id].name}${n > 1 ? `　${n}つ` : ''}`)))); }
    const read = h('div', 'kii-read'); c2.append(read); const r = T.find((q) => q.key === this.key); if (!r) return; const o = T.filter((q) => q.key !== r.key && q.f.kind === r.f.kind).sort((a, b) => b.at - a.at);
    read.append(h('h3', null, r.f.name), h('p', 'meta', `${FOODKIND[r.f.kind]}　${r.place}　${r.shop}　${r.p}文`), tasteBars(r.t), h('p', null, `歯ざわり　${r.f.teeth}`), h('p', null, r.f.look), h('p', null, r.f.bites[1] || r.f.bites[0]), r.tw ? h('p', 'kii-hold-tw', `店の者いわく「${r.tw}」`) : null, h('p', 'kii-hold-note', r.f.note)); if (r.f.e) read.append(h('p', 'kii-hold-est', 'この土地の名物だが、当時この形で店に並んだかは推し量り。'));
    read.append(h('h4', null, '食べくらべ')); if (!o.length) read.append(h('p', 'kii-dim', `くらべる相手がまだ無い。よその土地の${FOODKIND[r.f.kind]}も味わってみよう。`)); for (const q of o.slice(0, 6)) read.append(h('p', 'kii-hold-cmp', compare(r, q)));
  },
};

// ───────── 公開する口
let wired = false, promptNow = null;
export const ui = {
  init(g) { G = g || {}; ensureDom(); if (!wired) { wired = true; wireEvents(); } lastBlock = blocking(); if (D) D.hud.hidden = loadingOn || titleOn || introOn || win === 'hold'; act('onBlock', lastBlock); },
  setLoading, hideLoading, showTitle,
  update(dt, hud) { if (!D || !hud) return; lastHud = hud; if (!D.hud.hidden) updateHud(hud); },
  prompt(text) { ensureDom(); promptNow = text; if (!text) { D.prompt.hidden = true; cache.prompt = null; return; } const key = input.device === 'touch' ? '触' : input.label('interact'), s = key + '|' + text; if (cache.prompt !== s) { cache.prompt = s; D.promptKey.textContent = key; D.promptText.textContent = text; } D.prompt.hidden = false; },
  hold(ctl) { if (blocking()) return false; holdCtl = ctl; openWin('hold'); if (win !== 'hold') { holdCtl = null; return false; } const b = ctl.act.firstChild; if (b) b.focus({ preventScroll: true }); return true; }, closeHold() { if (win === 'hold') closeWin(); },
  toast, banner, dialogue, showEntry, openCases,
  toggleMap() { toggleWin('map'); }, toggleCodex() { toggleWin('codex'); }, toggleMenu() { toggleWin('menu'); },
  openMenu() { if (!blocking()) openWin('menu'); },
  closeAll() { if (!D) return; closeDlg(); closeOver(); closeWin(); },
  isBlocking: blocking, key: onKey, act: onAct, nav, confirm: padConfirm, back: padBack, tab: padTab, scroll: scrollBy, padMap, records() { recUI.open(); }, flyKey() { if (win !== 'map' || sheetOpen || entryOpen) return false; openWin('fly'); return true; }, talking: () => !!dlg && !sheetOpen && !entryOpen,
  fmtDist,
};
