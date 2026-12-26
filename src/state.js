// 遊びの状態（保存の対象）と、部品どうしの連絡。
const listeners = {};
export const events = {
  on(name, fn) { (listeners[name] || (listeners[name] = [])).push(fn); },
  emit(name, data) { (listeners[name] || []).forEach((f) => { try { f(data); } catch (e) { console.error(e); } }); },
};

// 指で操る小さな機器（電話・板）。画質を控えめに始める
const small = () => { try { return matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0; } catch (e) { return false; } };
export const SAVE_KEY = 'kii-fudoki-save-v1';
export function freshState() {
  return {
    v: 1,
    money: 320,                // 路銀（文）
    discovered: {},            // 地点 id → true（足を踏み入れた）
    surveyed: {},              // 調べ書きの鍵 → true（'p:地点id:番号' 'r:街道id' 'f:種別'）
    stamps: {},                // 納経・朱印を受けた地点 id → true
    quests: {},                // 調べ id → { step, done }
    cases: {},                 // 事件 id → { k:{手がかり・証言・印}, asked, end, miss }
    trackCase: null,           // 方位と絵図に出す事件
    heard: {},                 // 噂で聞いた事件
    rep: 0,                    // 土地での評判（物を壊すと下がる）
    broken: 0,                 // 壊した物の数
    inv: { onigiri: 2, waraji: 1 },
    tasted: {},                // 味わった物 '品@店' → { id, t:[六味], place, shop, tw, p, n, at }
    bag: [],                   // 包んでもらった食べ物
    goods: {},                 // 買った土産 id → 数
    pos: null,                 // { x, z, yaw }
    time: 7.2, day: 0, month: 2,
    walked: 0,                 // 歩いた道のり（ゲーム内 m）
    ride: null,                // 乗っている駕籠 { from, to, d, fare, fast }
    settings: {
      volume: 0.8, music: 0.6, quality: small() ? 'medium' : 'high', qv: 2,
      season: -1, weather: 'auto', clock: 1,       // 季節（-1 は暦どおり）、天気（auto はおまかせ）、時の進み（1 が既定、0 で止まる）
      sens: 1, invertY: false, padSens: 1, dead: 0.15, swapSticks: false, vibrate: true, keys: {}, pad: {}, padv: 2, // 操作。割り当ては既定から変えた分だけ
    },
    introSeen: false,
  };
}
export const state = freshState();

// ── 旅の記録。手で残す札が三つ（1〜3）と、歩くあいだ自動で書く控え（0）。控えは札を上書きしない。
// 音・画質・操作の好みはどの旅でも共通なので、別に置く
export const SLOTS = 3;
const SET_KEY = 'kii-fudoki-settings-v1', keyOf = (n) => (n ? `kii-fudoki-slot-${n}` : SAVE_KEY);
const JOURNEY = ['season', 'weather', 'clock'];      // 好みではなく、旅の側に付く設定
const read = (k) => { try { const s = JSON.parse(localStorage.getItem(k) || 'null'); return s && typeof s === 'object' ? s : null; } catch (e) { return null; } };
const readSlot = (n) => { const s = read(keyOf(n)); return s && s.v === 1 ? s : null; };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
export const saveSettings = () => write(SET_KEY, state.settings);
// meta は一覧に出す見出し { at, place, date, clock, shot }
export function save(meta, n = 0) { state.meta = { at: Date.now(), ...(meta || {}) }; saveSettings(); return write(keyOf(n), state); }
export function erase(n) { try { localStorage.removeItem(keyOf(n)); return true; } catch (e) { return false; } }
export function copy(a, b) { const s = readSlot(a); return !!s && write(keyOf(b), s); }
export function slotInfo(n) {
  const s = readSlot(n); if (!s) return null; const m = s.meta || {}, len = (o) => Object.keys(o || {}).length;
  return { n, at: m.at || 0, place: m.place || '', date: m.date || '', clock: m.clock || '', shot: typeof m.shot === 'string' && m.shot.startsWith('data:image/') ? m.shot : '', money: s.money | 0, discovered: len(s.discovered), surveyed: len(s.surveyed), solved: Object.values(s.cases || {}).filter((c) => c && c.end).length };
}
// いちばん新しい記録の番号（無ければ -1）
export function newest() { let b = -1, t = -1; for (let n = 0; n <= SLOTS; n++) { const i = slotInfo(n); if (i && i.at > t) { t = i.at; b = n; } } return b; }
export const hasSave = () => newest() >= 0;
// 札に残していない進みがあるか（新しく始めると消える）
export function unsaved() { const a = slotInfo(0); if (!a) return false; for (let n = 1; n <= SLOTS; n++) { const i = slotInfo(n); if (i && a.at - i.at < 120000) return false; } return true; }
export function loadSettings() {
  const old = read(SET_KEY) || (readSlot(0) || {}).settings || {}, f = freshState().settings; state.settings = Object.assign(f, old);
  if (!old.qv && small()) state.settings.quality = 'medium'; state.settings.qv = 2; for (const k of ['keys', 'pad']) if (!state.settings[k] || typeof state.settings[k] !== 'object') state.settings[k] = {};
  if (old.padv !== 2) { state.settings.pad = {}; state.settings.padv = 2; }   // 既定の配置を入れ替えたので、古い割り当ては一度戻す
  // 札が無かったころの記録は、一の札へも写しておく
  const a = readSlot(0); if (a && !a.meta && ![1, 2, 3].some((n) => read(keyOf(n)))) write(keyOf(1), a);
}
export function load(n = newest()) {
  const s = n >= 0 && readSlot(n); if (!s) return false;
  const f = freshState(), mine = state.settings; for (const k of Object.keys(state)) delete state[k]; Object.assign(state, f, s);
  state.settings = { ...f.settings, ...mine }; for (const k of JOURNEY) if (s.settings && s.settings[k] !== undefined) state.settings[k] = s.settings[k];
  state.inv = Object.assign(f.inv, s.inv || {}); if (!Array.isArray(state.bag)) state.bag = []; return true;
}
// 初めからやり直す。音・画質・操作の好みは残し、季節・天気・時の進みは旅のはじめに戻す
export function reset() { const f = freshState(); f.settings = { ...f.settings, ...state.settings, season: -1, weather: 'auto', clock: 1 }; for (const k of Object.keys(state)) delete state[k]; Object.assign(state, f); }
export function addMoney(n) { state.money = Math.max(0, state.money + n); events.emit('money', n); }
export function survey(key) { if (state.surveyed[key]) return false; state.surveyed[key] = true; events.emit('survey', key); return true; }
