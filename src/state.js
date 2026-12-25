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
    pos: null,                 // { x, z, yaw }
    time: 7.2, day: 0, month: 2,
    walked: 0,                 // 歩いた道のり（ゲーム内 m）
    ride: null,                // 乗っている駕籠 { from, to, d, fare, fast }
    settings: {
      volume: 0.8, music: 0.6, quality: small() ? 'medium' : 'high', qv: 2,
      season: -1, weather: 'auto', clock: 1,       // 季節（-1 は暦どおり）、天気（auto はおまかせ）、時の進み（1 が既定、0 で止まる）
      sens: 1, invertY: false, padSens: 1, dead: 0.15, swapSticks: false, vibrate: true, keys: {}, pad: {}, // 操作。割り当ては既定から変えた分だけ
    },
    introSeen: false,
  };
}
export const state = freshState();

export function save() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); return true; } catch (e) { return false; }
}
export function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } }
export function load() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (!s || s.v !== 1) return false;
    const f = freshState();
    Object.assign(state, f, s); const old = s.settings || {}; state.settings = Object.assign(f.settings, old); if (!old.qv && small()) state.settings.quality = 'medium'; state.settings.qv = 2; for (const k of ['keys', 'pad']) if (!state.settings[k] || typeof state.settings[k] !== 'object') state.settings[k] = {};
    state.inv = Object.assign(f.inv, s.inv || {});
    return true;
  } catch (e) { return false; }
}
// 初めからやり直す。音・画質・操作の好みは残し、季節・天気・時の進みは旅のはじめに戻す
export function reset() { const f = freshState(); f.settings = { ...f.settings, ...state.settings, season: -1, weather: 'auto', clock: 1 }; for (const k of Object.keys(state)) delete state[k]; Object.assign(state, f); }
export function addMoney(n) { state.money = Math.max(0, state.money + n); events.emit('money', n); }
export function survey(key) { if (state.surveyed[key]) return false; state.surveyed[key] = true; events.emit('survey', key); return true; }
