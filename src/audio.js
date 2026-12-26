// 音。WebAudio だけで全部その場で合成する（音声ファイルなし）。
// エンジンからは audio.* だけを呼ぶ。init 前や失敗時は何もせず、例外も投げない。

let ctx = null;
let master, comp, sfxGain, ambIn, ambFilter, ambGain, musicGain, revIn;
let white, pink, brown;
let hasPan = false;
const L = { x: 0, y: 0, z: 0, fx: 0, fz: -1 };
const voices = [];            // 発音中のバス { g, end }
const MAX_VOICES = 30;
const lastKey = new Map();    // 同種音の間引き用
let vol = { master: 0.9, music: 0.6 };

const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const chance = (p) => Math.random() < p;
const fq = (f) => clamp(f, 20, 18000);

// ───────── 下ごしらえ
function makeNoise(kind, sec) {
  const n = Math.floor(ctx.sampleRate * sec), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, last = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'white') d[i] = w;
    else if (kind === 'pink') { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22; }
    else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
  }
  return buf;
}
function makeImpulse(sec) {
  const n = Math.floor(ctx.sampleRate * sec), buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c); let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n, w = Math.random() * 2 - 1;
      lp += (w - lp) * (0.75 - 0.6 * t);            // 後ろほど高域が減る
      d[i] = lp * Math.pow(1 - t, 2.6) * (i < 300 ? i / 300 : 1);
    }
  }
  return buf;
}

// 一つの音のための出口。位置があれば距離減衰と左右定位をつける。聞こえないなら null。
function bus(o = {}) {
  if (!ctx) return null;
  const now = ctx.currentTime;
  if (o.key) { const last = lastKey.get(o.key); if (last !== undefined && now - last < (o.gap ?? 0.03)) return null; lastKey.set(o.key, now); }
  let gain = o.gain ?? 1, pan = o.pan || 0;
  if (o.x !== undefined && o.x !== null && Number.isFinite(o.x)) {
    const dx = o.x - L.x, dy = (Number.isFinite(o.y) ? o.y : L.y) - L.y, dz = (o.z || 0) - L.z;
    const d = Math.hypot(dx, dy, dz), range = o.range || 60;
    if (d >= range) return null;
    const a = 1 - d / range;
    gain *= (a * a) / (1 + d / (range * 0.15));
    pan = clamp((dx * -L.fz + dz * L.fx) / Math.max(d, 1.5), -1, 1) * 0.85;
  }
  if (gain < 0.0015) return null;
  if (voices.length >= MAX_VOICES) {              // 古い音から切る
    const v = voices.shift();
    try { v.g.gain.cancelScheduledValues(now); v.g.gain.setTargetAtTime(0, now, 0.012); } catch (e) { /* 無視 */ }
    setTimeout(() => { try { v.g.disconnect(); } catch (e) { /* 無視 */ } }, 120);
  }
  const g = ctx.createGain(); g.gain.value = gain;
  let out = g;
  if (hasPan && pan) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
  out.connect(o.music ? musicGain : o.amb ? ambIn : sfxGain);
  const rev = o.rev ?? 0.1;
  if (rev > 0) { const r = ctx.createGain(); r.gain.value = rev; out.connect(r); r.connect(revIn); }
  voices.push({ g, end: now + (o.dur || 1) + 0.4 });
  return g;
}

// ───────── 音の部品
function env(p, t, a, peak, d) {
  p.setValueAtTime(0.0001, t);
  p.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + Math.max(a, 0.001));
  p.exponentialRampToValueAtTime(0.0001, t + Math.max(a, 0.001) + Math.max(d, 0.005));
}
// 減衰する部分音ひとつ
function tone(b, t, f, peak, d, type = 'sine', a = 0.002, f1 = 0) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(fq(f), t);
  if (f1) o.frequency.exponentialRampToValueAtTime(fq(f1), t + a + d);
  env(g.gain, t, a, peak, d); o.connect(g); g.connect(b);
  o.start(t); o.stop(t + a + d + 0.03);
  return o;
}
// ノイズの一吹き
function nz(b, t, d, peak, ftype = 'bandpass', f = 1000, q = 0.7, f1 = 0, a = 0.002, buf = white) {
  const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = buf; s.loop = true; fl.type = ftype; fl.frequency.setValueAtTime(fq(f), t); fl.Q.value = q;
  if (f1) fl.frequency.exponentialRampToValueAtTime(fq(f1), t + a + d);
  env(g.gain, t, a, peak, d); s.connect(fl); fl.connect(g); g.connect(b);
  s.start(t, rnd(buf.duration * 0.9)); s.stop(t + a + d + 0.05);
}
// 細かい粒（砂利、破片、くずれる音）。前半に密。
function grains(b, t, n, span, fLo, fHi, dLo, dHi, peak, ftype = 'bandpass', q = 1.5) {
  for (let i = 0; i < n; i++) { const u = Math.random(); nz(b, t + span * u * u, rnd(dLo, dHi), peak * rnd(0.3, 1) * (1 - 0.6 * u), ftype, rnd(fLo, fHi), q); }
}
function pings(b, t, n, span, fLo, fHi, dLo, dHi, peak, type = 'sine') {
  for (let i = 0; i < n; i++) { const u = Math.random(); tone(b, t + span * u * u, rnd(fLo, fHi), peak * rnd(0.3, 1) * (1 - 0.5 * u), rnd(dLo, dHi), type, 0.001); }
}
// 震える持続音（虫・蝉）
function am(b, t, f, dur, rate, peak, type = 'sine', f1 = 0) {
  const o = ctx.createOscillator(), g = ctx.createGain(), e = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(fq(f), t); if (f1) o.frequency.linearRampToValueAtTime(fq(f1), t + dur);
  g.gain.value = 0.5; l.type = 'sine'; l.frequency.value = rate; lg.gain.value = 0.5; l.connect(lg); lg.connect(g.gain);
  e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(peak, t + Math.min(0.08, dur * 0.3)); e.gain.setValueAtTime(peak, t + dur * 0.7); e.gain.linearRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(e); e.connect(b);
  o.start(t); l.start(t); o.stop(t + dur + 0.03); l.stop(t + dur + 0.03);
}
// 人や獣の声：のこぎり波を二つのフォルマントに通す
const VOW = { a: [800, 1250], i: [310, 2300], u: [360, 1150], e: [520, 1900], o: [480, 880] };
function syl(b, t, f0, f1, dur, vow, peak, breath = 0.05, vib = 0) {
  const o = ctx.createOscillator(), g = ctx.createGain(), F = VOW[vow] || VOW.a;
  o.type = 'sawtooth'; o.frequency.setValueAtTime(fq(f0), t); o.frequency.linearRampToValueAtTime(fq(f1), t + dur);
  if (vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = vib; lg.gain.value = f0 * 0.05; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.03); }
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + Math.min(0.04, dur * 0.3)); g.gain.setValueAtTime(peak, t + dur * 0.6); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  F.forEach((f, i) => { const bp = ctx.createBiquadFilter(), fg = ctx.createGain(); bp.type = 'bandpass'; bp.frequency.value = f * rnd(0.94, 1.06); bp.Q.value = 6; fg.gain.value = i ? 0.55 : 1; o.connect(bp); bp.connect(fg); fg.connect(g); });
  g.connect(b); o.start(t); o.stop(t + dur + 0.03);
  if (breath) nz(b, t, dur * 0.8, peak * breath, 'bandpass', F[1], 2, 0, 0.02);
}
// 琴ふうの撥弦
function koto(b, t, f, vel = 0.5, dur = 2.2) {
  const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
  o1.type = 'sawtooth'; o2.type = 'triangle';
  for (const o of [o1, o2]) { o.frequency.setValueAtTime(f * 1.012, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.04); }
  o2.detune.value = 4;
  lp.type = 'lowpass'; lp.Q.value = 1.2; lp.frequency.setValueAtTime(fq(f * (5 + 6 * vel)), t); lp.frequency.exponentialRampToValueAtTime(fq(f * 1.3), t + 0.5);
  env(g.gain, t, 0.003, vel * 0.5, dur);
  o1.connect(lp); o2.connect(lp); lp.connect(g); g.connect(b);
  o1.start(t); o2.start(t); o1.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  nz(b, t, 0.02, vel * 0.25, 'bandpass', f * 6, 1.5);   // 爪の当たる音
}
// 尺八ふうの息の混じった持続音
function shaku(b, t, f, dur = 3, vel = 0.3) {
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
  o.type = 'sine'; o2.type = 'triangle';
  for (const x of [o, o2]) { x.frequency.setValueAtTime(f * 0.94, t); x.frequency.exponentialRampToValueAtTime(f, t + 0.35); x.frequency.setValueAtTime(f, t + dur * 0.8); x.frequency.exponentialRampToValueAtTime(f * 0.97, t + dur); }
  l.frequency.setValueAtTime(4.5, t); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.012, t + dur * 0.7);
  l.connect(lg); lg.connect(o.frequency); lg.connect(o2.frequency);
  const g2 = ctx.createGain(); g2.gain.value = 0.25;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vel, t + 0.3); g.gain.setValueAtTime(vel * 0.85, t + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  o.connect(g); o2.connect(g2); g2.connect(g); g.connect(b);
  for (const x of [o, o2, l]) { x.start(t); x.stop(t + dur + 0.05); }
  // 息
  const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), ng = ctx.createGain();
  s.buffer = pink; s.loop = true; bp.type = 'bandpass'; bp.frequency.value = fq(f * 2); bp.Q.value = 2.5;
  ng.gain.setValueAtTime(0.0001, t); ng.gain.linearRampToValueAtTime(vel * 0.9, t + 0.08); ng.gain.linearRampToValueAtTime(vel * 0.3, t + 0.5); ng.gain.linearRampToValueAtTime(0.0001, t + dur);
  s.connect(bp); bp.connect(ng); ng.connect(b); s.start(t, rnd(1)); s.stop(t + dur + 0.05);
}

// ───────── 素材ごとの打撃音。p: [周波数比, 強さ, 減衰秒] n: ノイズ
const MATS = {
  wood: { f: 170, p: [[1, 1, 0.12], [2.6, 0.5, 0.07], [4.3, 0.3, 0.05], [6.9, 0.15, 0.03]], n: [['bandpass', 1100, 1.2, 0.04, 0.7], ['lowpass', 300, 0.7, 0.06, 0.5]], rev: 0.12 },
  bamboo: { f: 480, p: [[1, 1, 0.09], [2.05, 0.6, 0.06], [3.4, 0.35, 0.04], [5.2, 0.2, 0.025]], n: [['bandpass', 2600, 2.5, 0.02, 0.6]], rev: 0.1 },
  ceramic: { f: 1350, p: [[1, 0.8, 0.35], [2.32, 0.6, 0.25], [3.9, 0.45, 0.16], [5.6, 0.3, 0.1], [7.7, 0.2, 0.06]], n: [['highpass', 5000, 0.7, 0.012, 0.4]], rev: 0.15 },
  stone: { f: 850, p: [[1, 0.5, 0.03], [1.83, 0.35, 0.02], [3.1, 0.2, 0.012]], n: [['bandpass', 2800, 0.8, 0.025, 1], ['lowpass', 250, 0.7, 0.05, 0.6]], rev: 0.2 },
  metal: { f: 640, p: [[1, 0.7, 1.1], [2.76, 0.6, 0.9], [5.4, 0.45, 0.6], [8.93, 0.3, 0.4], [13.3, 0.15, 0.2]], n: [['highpass', 6000, 0.7, 0.01, 0.35]], rev: 0.25 },
  bronze: { f: 230, p: [[1, 1, 3], [2.0, 0.5, 2.4], [2.41, 0.45, 2], [3.02, 0.35, 1.5], [4.3, 0.2, 1], [5.9, 0.12, 0.6]], n: [['lowpass', 500, 0.7, 0.05, 0.5]], rev: 0.4, range: 150 },
  paper: { f: 0, p: [], n: [['bandpass', 3200, 0.6, 0.05, 0.8], ['bandpass', 900, 1, 0.04, 0.35]], rev: 0.05 },
  straw: { f: 0, p: [], n: [['lowpass', 800, 0.7, 0.1, 0.9], ['bandpass', 4200, 0.7, 0.13, 0.35]], rev: 0.05 },
  cloth: { f: 0, p: [], n: [['lowpass', 500, 0.7, 0.08, 0.9], ['bandpass', 1800, 0.6, 0.05, 0.25]], rev: 0.05 },
  earth: { f: 75, p: [[1, 1, 0.1]], n: [['lowpass', 260, 0.7, 0.08, 0.9]], rev: 0.05 },
  leaf: { f: 0, p: [], n: [['bandpass', 5200, 0.6, 0.18, 0.6], ['highpass', 7000, 0.7, 0.1, 0.3]], rev: 0.05, grain: [6, 0.25, 3500, 8000, 0.01, 0.04, 0.3] },
  thatch: { f: 0, p: [], n: [['lowpass', 1100, 0.7, 0.08, 0.8], ['bandpass', 5200, 0.8, 0.1, 0.4]], rev: 0.05 },
  plaster: { f: 150, p: [[1, 0.8, 0.06], [2.3, 0.3, 0.03]], n: [['bandpass', 1700, 0.8, 0.045, 0.9]], rev: 0.12, grain: [5, 0.3, 1500, 4000, 0.008, 0.03, 0.25] },
  rope: { f: 190, p: [[1, 0.25, 0.08]], n: [['bandpass', 420, 1.5, 0.09, 0.8]], rev: 0.05, type: 'sawtooth' },
};

function impact(mat, strength, x, y, z, size = 1) {
  const s = clamp(strength ?? 0.5, 0.05, 1);
  if (mat === 'water') return splash(s, x, y, z);
  const M = MATS[mat] || MATS.wood, sz = clamp(size || 1, 0.15, 8);
  const fs = Math.pow(sz, -0.55) * rnd(0.94, 1.06), ds = Math.pow(sz, 0.45);
  const maxd = M.p.reduce((a, p) => Math.max(a, p[2]), 0.2) * ds;
  const b = bus({ x, y, z, range: M.range || 60, rev: M.rev, gain: 0.2 + 0.8 * s, dur: maxd + 0.3, key: 'i' + mat, gap: 0.03 });
  if (!b) return;
  const t = ctx.currentTime + 0.002;
  M.p.forEach(([r, a, d], i) => tone(b, t, M.f * fs * r * (i ? rnd(0.985, 1.015) : 1), a * 0.5 * (i ? 0.45 + 0.55 * s : 1) * rnd(0.8, 1.1), d * ds * (0.7 + 0.3 * s), M.type || 'sine'));
  for (const [ft, f, q, d, a] of M.n) nz(b, t, d * ds, a * 0.6 * (0.4 + 0.6 * s), ft, f * Math.pow(sz, -0.3) * rnd(0.9, 1.1), q);
  if (M.grain) { const G = M.grain; grains(b, t, G[0], G[1], G[2], G[3], G[4], G[5], G[6] * s); }
}

function shatter(mat, x, y, z, size = 1) {
  const sz = clamp(size || 1, 0.15, 8), fs = Math.pow(sz, -0.45);
  const b = bus({ x, y, z, range: 80, rev: 0.18, gain: 1, dur: 1.6, key: 's' + mat, gap: 0.06 });
  if (!b) return;
  const t = ctx.currentTime + 0.002;
  switch (mat) {
    case 'ceramic':
      nz(b, t, 0.03, 0.9, 'highpass', 3000, 0.7);
      tone(b, t, 1300 * fs, 0.4, 0.15); tone(b, t, 3100 * fs, 0.3, 0.1);
      pings(b, t + 0.01, 14 + (sz * 4 | 0), 0.55, 1800 * fs, 7500, 0.03, 0.16, 0.3);   // 破片が散る
      grains(b, t, 10, 0.5, 4000, 9000, 0.005, 0.02, 0.4, 'highpass');
      break;
    case 'wood':
      tone(b, t, 90 * fs, 0.8, 0.12, 'sine', 0.002, 50 * fs);
      for (let i = 0, n = 3 + (rnd(3) | 0); i < n; i++) nz(b, t + i * rnd(0.02, 0.07), rnd(0.02, 0.05), 0.8 - i * 0.1, 'bandpass', rnd(800, 2600) * fs, 2);
      pings(b, t + 0.05, 6, 0.5, 300 * fs, 900 * fs, 0.03, 0.08, 0.3, 'triangle');      // 木っ端
      grains(b, t + 0.04, 6, 0.4, 900, 2500, 0.01, 0.03, 0.3);
      break;
    case 'bamboo':
      for (let i = 0; i < 3; i++) nz(b, t + i * rnd(0.012, 0.03), 0.015, 0.9, 'bandpass', rnd(2000, 3600), 6);
      tone(b, t, 620 * fs, 0.5, 0.12, 'sine', 0.001, 380 * fs); tone(b, t, 1300 * fs, 0.3, 0.07);
      pings(b, t + 0.06, 4, 0.35, 500 * fs, 1100 * fs, 0.04, 0.09, 0.3);
      break;
    case 'paper': case 'cloth': {
      const lo = mat === 'paper' ? 2200 : 900, hi = mat === 'paper' ? 5200 : 2200;
      nz(b, t, 0.28, 0.5, 'bandpass', lo, 0.8, hi, 0.01);
      grains(b, t, 22, 0.3, lo, hi * 1.3, 0.004, 0.012, 0.55, 'bandpass', 1);          // びりびり
      break;
    }
    case 'straw': case 'thatch': case 'leaf':
      nz(b, t, 0.45, 0.8, 'lowpass', 1400, 0.7, 500, 0.05);
      nz(b, t, 0.5, 0.35, 'bandpass', 4500, 0.6, 0, 0.08);
      grains(b, t + 0.05, 14, 0.6, 2500, 7000, 0.01, 0.04, 0.25);
      break;
    case 'stone': case 'plaster': case 'earth':
      tone(b, t, 70 * fs, 0.9, 0.15, 'sine', 0.002, 45 * fs);
      nz(b, t, 0.05, 1, 'bandpass', mat === 'stone' ? 2500 : 1300, 0.8);
      grains(b, t + 0.03, mat === 'stone' ? 7 : 16, 0.7, mat === 'stone' ? 1800 : 900, mat === 'stone' ? 4500 : 3000, 0.008, 0.03, 0.5, 'bandpass', 2);
      break;
    case 'metal': case 'bronze':
      impact(mat, 1, x, y, z, size);
      pings(b, t + 0.03, 6, 0.6, 1500 * fs, 6000, 0.1, 0.5, 0.2);
      nz(b, t, 0.02, 0.8, 'highpass', 5000);
      break;
    default:
      nz(b, t, 0.12, 0.8, 'bandpass', 1200, 0.8); tone(b, t, 100, 0.6, 0.12);
  }
}

// 食べる・飲む・嗅ぐ・包む
function munch(kind, x, y, z, g = 1) {
  const b = bus({ x, y, z, range: 20, rev: 0.03, gain: 0.55 * g, dur: 1.4, key: 'munch', gap: 0.05 }); if (!b) return; const t = ctx.currentTime + 0.002;
  if (kind === 'drink') { for (let i = 0; i < 3; i++) { const q = t + i * 0.26 + rnd(0, 0.03); nz(b, q, 0.13, 0.35, 'bandpass', 1500, 1.2, 2600, 0.03); tone(b, q + 0.14, rnd(190, 240), 0.5, 0.07, 'sine', 0.012, 110); } }
  else if (kind === 'slurp') { nz(b, t, 0.5, 0.5, 'bandpass', 1300, 1.6, 3400, 0.08); grains(b, t, 26, 0.55, 900, 3200, 0.008, 0.03, 0.4); for (let i = 0; i < 3; i++) nz(b, t + 0.68 + i * 0.2, 0.06, 0.4, 'lowpass', 700, 0.8, 0, 0.012); }
  else if (kind === 'crisp') for (let i = 0; i < 4; i++) { const q = t + i * 0.21; nz(b, q, 0.03, 0.8, 'bandpass', rnd(1700, 2600), 1.2); grains(b, q, 9, 0.09, 1800, 6000, 0.004, 0.014, 0.6); }
  else if (kind === 'soft') for (let i = 0; i < 4; i++) { const q = t + i * 0.23; nz(b, q, 0.075, 0.55, 'lowpass', rnd(480, 800), 0.9, 300, 0.018); nz(b, q + 0.05, 0.03, 0.16, 'bandpass', rnd(1500, 2300), 2.5); }
  else if (kind === 'sniff') for (let i = 0; i < 2; i++) nz(b, t + i * 0.4, 0.28, 0.28, 'bandpass', 2100, 0.9, 3300, 0.1);
  else if (kind === 'leaf') { nz(b, t, 0.3, 0.3, 'bandpass', 3400, 0.7, 5200, 0.05); grains(b, t, 24, 0.5, 2400, 8000, 0.004, 0.016, 0.45); }
  else if (kind === 'cup') { tone(b, t, 900, 0.18, 0.09); nz(b, t, 0.03, 0.3, 'bandpass', 2300, 1); }
  else nz(b, t, 0.09, 0.4, 'lowpass', 900, 0.7, 0, 0.02);
}

function splash(strength, x, y, z) {
  const s = clamp(strength ?? 0.5, 0.05, 1);
  const b = bus({ x, y, z, range: 70, rev: 0.1, gain: 0.25 + 0.75 * s, dur: 1, key: 'splash', gap: 0.05 });
  if (!b) return;
  const t = ctx.currentTime + 0.002;
  nz(b, t, 0.18 + 0.4 * s, 0.7, 'bandpass', 1600, 0.6, 450, 0.008);
  nz(b, t + 0.02, 0.25 + 0.4 * s, 0.3, 'highpass', 3500, 0.7, 0, 0.03);
  if (s > 0.4) tone(b, t, 110, 0.5 * s, 0.12, 'sine', 0.003, 60);
  for (let i = 0, n = 3 + (s * 6 | 0); i < n; i++) { const f = rnd(350, 900); tone(b, t + rnd(0.03, 0.45), f, 0.15, rnd(0.03, 0.07), 'sine', 0.004, f * rnd(1.5, 2.2)); } // 泡
}

function whoosh(strength) {
  const s = clamp(strength ?? 0.5, 0.05, 1);
  const b = bus({ gain: 0.2 + 0.35 * s, dur: 0.4, rev: 0.03, key: 'whoosh', gap: 0.08 });
  if (!b) return;
  const t = ctx.currentTime + 0.002, s0 = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s0.buffer = white; f.type = 'bandpass'; f.Q.value = 2.2;
  f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(1500 + 900 * s, t + 0.08); f.frequency.exponentialRampToValueAtTime(400, t + 0.24);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.8, t + 0.07); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
  s0.connect(f); f.connect(g); g.connect(b); s0.start(t, rnd(1)); s0.stop(t + 0.3);
}

function thunder(dist01) {
  const d = clamp(dist01 ?? 0.5, 0, 1), dur = 3.5 + 3 * d;
  const b = bus({ gain: 1 - 0.65 * d, dur, rev: 0.35, key: 'thunder', gap: 0.8 });
  if (!b) return;
  const t = ctx.currentTime + 0.01 + d * 0.3;
  if (d < 0.5) { nz(b, t, 0.25, 0.9 * (1 - d * 2), 'highpass', 1500, 0.7, 0, 0.003); nz(b, t + 0.03, 0.4, 0.8, 'bandpass', 500, 0.5); }
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = brown; s.loop = true; f.type = 'lowpass'; f.frequency.value = 420 - 300 * d; f.Q.value = 0.5;
  const n = 48, curve = new Float32Array(n);
  for (let i = 0; i < n; i++) { const u = i / (n - 1); curve[i] = Math.max(0.0001, (u < 0.06 ? u / 0.06 : Math.pow(1 - u, 1.6)) * rnd(0.45, 1)); }
  curve[n - 1] = 0.0001;
  g.gain.setValueCurveAtTime(curve, t, dur);
  s.connect(f); f.connect(g); g.connect(b); s.start(t, rnd(1)); s.stop(t + dur + 0.1);
}

// ───────── 足音
function footstep(surface, speed01) {
  const sp = clamp(speed01 ?? 0.5, 0, 1);
  const b = bus({ gain: 0.16 + 0.2 * sp, dur: 0.3, rev: surface === 'stone' || surface === 'wood' ? 0.12 : 0.04, pan: rnd(-0.15, 0.15), key: 'foot', gap: 0.09 });
  if (!b) return;
  const t = ctx.currentTime + 0.002, v = rnd(0.9, 1.1);
  switch (surface) {
    case 'stone': nz(b, t, 0.025, 0.8, 'bandpass', 2200 * v, 1.2); tone(b, t, 150 * v, 0.4, 0.04); break;
    case 'wood': tone(b, t, 140 * v, 0.7, 0.08); tone(b, t, 380 * v, 0.3, 0.05); nz(b, t, 0.03, 0.5, 'bandpass', 900 * v, 1.5); break;
    case 'grass': nz(b, t, 0.11, 0.5, 'bandpass', 4000 * v, 0.6, 0, 0.015); nz(b, t, 0.05, 0.4, 'lowpass', 300); break;
    case 'gravel': nz(b, t, 0.04, 0.5, 'lowpass', 500); grains(b, t, 6, 0.11, 2200, 5200, 0.008, 0.025, 0.6); break;
    case 'sand': nz(b, t, 0.13, 0.6, 'lowpass', 1200 * v, 0.7, 500, 0.02); break;
    case 'water': nz(b, t, 0.16, 0.7, 'bandpass', 1500 * v, 0.6, 600, 0.008); tone(b, t + 0.03, 500 * v, 0.15, 0.05, 'sine', 0.004, 950); break;
    case 'tatami': nz(b, t, 0.05, 0.6, 'lowpass', 700 * v); nz(b, t, 0.04, 0.12, 'bandpass', 3000, 0.8); break;
    case 'snow': nz(b, t, 0.14, 0.6, 'bandpass', 1500 * v, 1.2, 900, 0.01); grains(b, t, 5, 0.12, 2500, 3800, 0.01, 0.03, 0.3, 'bandpass', 4); break;
    case 'leaf': nz(b, t, 0.05, 0.4, 'lowpass', 400); grains(b, t, 7, 0.13, 3000, 7500, 0.006, 0.02, 0.5); break;
    default: nz(b, t, 0.07, 0.8, 'lowpass', 480 * v); nz(b, t, 0.05, 0.2, 'bandpass', 1800 * v, 0.8); // 土
  }
}

// ───────── 鐘・鳴り物
function bell(kind, x, y, z) {
  const t0 = () => ctx.currentTime + 0.003;
  if (kind === 'bonsho') {
    const b = bus({ x, y, z, range: 900, rev: 0.6, gain: 1, dur: 16, key: 'bonsho', gap: 1.5 }); if (!b) return;
    const t = t0(), f = 118 * rnd(0.97, 1.03);
    nz(b, t, 0.09, 0.9, 'lowpass', 420, 0.7); tone(b, t, 70, 0.5, 0.12, 'sine', 0.003, 48);       // 撞木の当たり
    // うなり：わずかにずれた二本を重ねる
    for (const [r, a, d, beat] of [[0.5, 0.35, 15, 0.35], [1, 0.6, 14, 0.7], [2.02, 0.3, 9, 1.1], [2.76, 0.22, 6, 0], [3.9, 0.16, 4, 0], [5.3, 0.1, 2.5, 0], [6.8, 0.06, 1.4, 0]]) {
      tone(b, t, f * r, a * 0.5, d, 'sine', 0.006); if (beat) tone(b, t, f * r + beat, a * 0.42, d * 0.95, 'sine', 0.006);
    }
    return;
  }
  if (kind === 'waniguchi') {
    const b = bus({ x, y, z, range: 110, rev: 0.4, dur: 2.4, key: 'wani', gap: 0.12 }); if (!b) return;
    const t = t0(), f = 300 * rnd(0.96, 1.04);
    nz(b, t, 0.02, 0.6, 'bandpass', 1800, 1);
    for (const [r, a, d] of [[1, 0.6, 1.6], [1.48, 0.5, 1.3], [2.31, 0.4, 1], [3.17, 0.3, 0.7], [4.6, 0.2, 0.45], [6.3, 0.12, 0.3]]) tone(b, t, f * r, a * 0.45, d, 'sine', 0.002);
    tone(b, t, f * 1.005, 0.25, 1.5, 'triangle');
    return;
  }
  if (kind === 'suzu') {
    const b = bus({ x, y, z, range: 80, rev: 0.25, dur: 1.6, key: 'suzu', gap: 0.15 }); if (!b) return;
    const t = t0();
    for (let k = 0; k < 3; k++) { const tk = t + k * rnd(0.2, 0.3); pings(b, tk, 9, 0.22, 2600, 6200, 0.06, 0.2, 0.22); grains(b, tk, 6, 0.2, 6000, 10000, 0.005, 0.015, 0.2, 'highpass'); }
    return;
  }
  if (kind === 'rin') {
    const b = bus({ x, y, z, range: 60, rev: 0.35, dur: 6, key: 'rin', gap: 0.2 }); if (!b) return;
    const t = t0(), f = 880 * rnd(0.97, 1.03);
    tone(b, t, f, 0.45, 5.5); tone(b, t, f + 1.3, 0.35, 5); tone(b, t, f * 2.71, 0.2, 2.5); tone(b, t, f * 5.1, 0.08, 0.8);
    nz(b, t, 0.01, 0.3, 'highpass', 4000);
    return;
  }
  if (kind === 'furin') {
    const b = bus({ x, y, z, range: 45, rev: 0.2, gain: 0.6, dur: 2.5, key: 'furin', gap: 0.25 }); if (!b) return;
    const t = t0(), f = 2150 * rnd(0.9, 1.12);
    for (let k = 0, n = 1 + (rnd(3) | 0); k < n; k++) { const tk = t + k * rnd(0.12, 0.4), a = rnd(0.2, 0.45); tone(b, tk, f, a, 1.3); tone(b, tk, f * 2.52, a * 0.5, 0.7); tone(b, tk, f * 4.2, a * 0.2, 0.3); }
    return;
  }
  if (kind === 'hyoshigi') {
    const b = bus({ x, y, z, range: 160, rev: 0.3, dur: 1, key: 'hyoshigi', gap: 0.2 }); if (!b) return;
    const t = t0();
    for (const dt of [0, 0.42]) { tone(b, t + dt, 1150, 0.7, 0.05); tone(b, t + dt, 2950, 0.5, 0.035); tone(b, t + dt, 4700, 0.25, 0.02); nz(b, t + dt, 0.012, 0.7, 'bandpass', 2500, 1); }
    return;
  }
  if (kind === 'taiko') {
    const b = bus({ x, y, z, range: 220, rev: 0.3, dur: 1.2, key: 'taiko', gap: 0.08 }); if (!b) return;
    const t = t0();
    tone(b, t, 125, 0.95, 0.6, 'sine', 0.003, 62); tone(b, t, 240, 0.3, 0.2, 'triangle', 0.002, 130);
    nz(b, t, 0.03, 0.8, 'lowpass', 1600); nz(b, t, 0.15, 0.25, 'bandpass', 300, 0.8);
    return;
  }
  impact('metal', 0.7, x, y, z, 1);
}

// ───────── 生きもの
function animal(kind, x, y, z, amb = false) {
  const mk = (range, dur, gain = 1, rev = 0.18) => bus({ x, y, z, range, dur, gain, rev, amb, key: 'an' + kind, gap: 0.3 });
  const T = () => ctx.currentTime + 0.003;
  let b, t;
  switch (kind) {
    case 'crow':
      if (!(b = mk(160, 1.6, 0.55))) return; t = T();
      for (let i = 0, n = 2 + (rnd(2) | 0); i < n; i++) { const tk = t + i * 0.42; syl(b, tk, 560 * rnd(0.95, 1.05), 430, 0.28, 'a', 0.5, 0.25); am(b, tk, 1500, 0.26, 75, 0.06, 'sawtooth', 1200); }
      break;
    case 'uguisu': {
      if (!(b = mk(140, 2, 0.45))) return; t = T();
      // ホー
      { const os = ctx.createOscillator(), g = ctx.createGain(); os.frequency.setValueAtTime(980, t); os.frequency.linearRampToValueAtTime(1100, t + 0.8); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.4, t + 0.6); g.gain.linearRampToValueAtTime(0.0001, t + 0.85); os.connect(g); g.connect(b); os.start(t); os.stop(t + 0.9); }
      // ホケキョ
      tone(b, t + 0.88, 2700, 0.45, 0.07, 'sine', 0.01, 1900); tone(b, t + 1.0, 3300, 0.5, 0.08, 'sine', 0.008, 3000); tone(b, t + 1.12, 2300, 0.5, 0.2, 'sine', 0.01, 2950);
      break;
    }
    case 'tonbi': {
      if (!(b = mk(260, 2, 0.4))) return; t = T();
      tone(b, t, 3300, 0.4, 0.45, 'sine', 0.04, 2500);
      const os = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
      os.frequency.setValueAtTime(2700, t + 0.5); os.frequency.linearRampToValueAtTime(2000, t + 1.6);
      l.frequency.value = 13; lg.gain.value = 260; l.connect(lg); lg.connect(os.frequency);
      g.gain.setValueAtTime(0.0001, t + 0.5); g.gain.linearRampToValueAtTime(0.35, t + 0.58); g.gain.linearRampToValueAtTime(0.0001, t + 1.6);
      os.connect(g); g.connect(b); os.start(t + 0.5); l.start(t + 0.5); os.stop(t + 1.65); l.stop(t + 1.65);
      break;
    }
    case 'deer':
      if (!(b = mk(220, 1.2, 0.5, 0.35))) return; t = T();
      tone(b, t, 2300, 0.35, 0.75, 'triangle', 0.05, 950); nz(b, t, 0.6, 0.06, 'bandpass', 2000, 3, 1000, 0.05);
      break;
    case 'horse': {
      if (!(b = mk(120, 1.4, 0.55))) return; t = T();
      syl(b, t, 950, 380, 0.85, 'e', 0.5, 0.2, 15);
      nz(b, t + 0.95, 0.25, 0.3, 'bandpass', 700, 0.8, 0, 0.02);   // 鼻を鳴らす
      break;
    }
    case 'higurashi': {
      if (!(b = mk(150, 2.4, 0.35, 0.3))) return; t = T();
      let tk = t, gap = 0.17;
      for (let i = 0; i < 13; i++) { am(b, tk, 3900 - i * 40, gap * 0.8, 55, 0.4 * (i > 9 ? (13 - i) / 4 : 1)); tk += gap; gap = Math.max(0.07, gap * 0.92); }
      break;
    }
    case 'frog':
      if (!(b = mk(70, 1.2, 0.35))) return; t = T();
      for (let i = 0, n = 2 + (rnd(4) | 0); i < n; i++) am(b, t + i * 0.2, 950 * rnd(0.95, 1.05), 0.13, 60, 0.4, 'square', 1100);
      break;
    case 'chicken':
      if (!(b = mk(110, 1.6, 0.5))) return; t = T();
      [[520, 560, 0.14], [720, 700, 0.14], [660, 660, 0.12], [820, 480, 0.5]].reduce((tk, [f0, f1, d]) => { syl(b, tk, f0, f1, d, 'e', 0.5, 0.12, d > 0.3 ? 9 : 0); return tk + d + 0.05; }, t);
      break;
    case 'dog':
      if (!(b = mk(130, 0.8, 0.6))) return; t = T();
      for (let i = 0, n = 1 + (rnd(3) | 0); i < n; i++) { syl(b, t + i * 0.28, 330, 210, 0.13, 'a', 0.6, 0.4); nz(b, t + i * 0.28, 0.08, 0.25, 'bandpass', 900, 1); }
      break;
    case 'cat':
      if (!(b = mk(70, 1, 0.4))) return; t = T();
      syl(b, t, 620, 780, 0.25, 'i', 0.4, 0.05); syl(b, t + 0.22, 780, 520, 0.45, 'a', 0.45, 0.05, 6);
      break;
    case 'owl':
      if (!(b = mk(200, 2.2, 0.4, 0.4))) return; t = T();
      [[0, 0.3], [0.5, 0.14], [0.68, 0.14], [0.95, 0.35], [1.4, 0.35]].forEach(([dt, d]) => tone(b, t + dt, 370, 0.5, d, 'sine', 0.05, 350));
      break;
    case 'whale':
      if (!(b = mk(500, 2.2, 0.8, 0.25))) return; t = T();
      nz(b, t, 1.3, 0.8, 'bandpass', 700, 0.7, 2400, 0.04); nz(b, t, 0.9, 0.4, 'highpass', 3000, 0.7, 0, 0.1);
      tone(b, t + 0.1, 140, 0.25, 1.4, 'sine', 0.4, 95);
      break;
    default: // 小鳥
      if (!(b = mk(110, 1, 0.3))) return; t = T();
      for (let i = 0, n = 2 + (rnd(4) | 0), f = rnd(2600, 4800); i < n; i++) tone(b, t + i * rnd(0.09, 0.16), f * rnd(0.85, 1.15), 0.4, rnd(0.04, 0.09), 'sine', 0.008, f * rnd(0.8, 1.3));
  }
}

// ───────── 人の声（言葉にはならない）
function voice(kind, x, y, z, amb = false) {
  const P = { m: [125, 0.3, 1], f: [235, 0.28, 1], child: [340, 0.22, 1], old: [105, 0.38, 0.9], angry: [170, 0.26, 1.5], monk: [96, 0.5, 1] }[kind] || [125, 0.3, 1];
  const b = bus({ x, y, z, range: kind === 'angry' ? 70 : 45, dur: 1.2, gain: 0.5 * P[2], rev: 0.1, amb, key: 'v' + kind, gap: 0.12 });
  if (!b) return;
  let t = ctx.currentTime + 0.003;
  const f0 = P[0] * rnd(0.9, 1.12), n = kind === 'monk' ? 1 : 1 + (rnd(2.4) | 0);
  for (let i = 0; i < n; i++) {
    const d = P[1] * rnd(0.75, 1.15) / (n > 1 ? 1.3 : 1);
    const up = kind === 'angry' ? 1.35 : kind === 'monk' ? 1 : rnd(0.85, 1.2);
    syl(b, t, f0 * (kind === 'old' ? rnd(0.95, 1.05) : 1), f0 * up, d, pick('aiueo'.split('')), 0.6, kind === 'angry' ? 0.2 : 0.06, kind === 'old' || kind === 'monk' ? 5 : 0);
    t += d * 0.92;
  }
}

// ───────── 画面まわり
function ui(name) {
  const b = bus({ gain: 0.5, dur: 0.8, rev: 0.06, key: 'ui' + name, gap: 0.04 });
  if (!b) return;
  const t = ctx.currentTime + 0.002;
  switch (name) {
    case 'open': nz(b, t, 0.14, 0.35, 'bandpass', 1800, 0.7, 4200, 0.01); tone(b, t + 0.1, 620, 0.4, 0.05); tone(b, t + 0.1, 1700, 0.2, 0.03); break;
    case 'close': nz(b, t, 0.1, 0.3, 'bandpass', 3500, 0.7, 1500, 0.01); tone(b, t + 0.07, 420, 0.45, 0.06); break;
    case 'select': tone(b, t, 1250, 0.5, 0.05); tone(b, t, 3100, 0.3, 0.03); nz(b, t, 0.01, 0.4, 'bandpass', 2500, 1); break;
    case 'move': tone(b, t, 900, 0.25, 0.03); nz(b, t, 0.008, 0.2, 'bandpass', 2000, 1); break;
    case 'discover': koto(b, t, 293.66, 0.6, 1.5); koto(b, t + 0.12, 440, 0.6, 1.8); break;
    case 'coin': for (let i = 0; i < 3; i++) { const tk = t + i * rnd(0.04, 0.07), f = rnd(3900, 4600); tone(b, tk, f, 0.3, 0.25); tone(b, tk, f * 1.47, 0.2, 0.18); tone(b, tk, f * 2.1, 0.08, 0.1); } break;
    case 'page': nz(b, t, 0.13, 0.5, 'highpass', 2000, 0.7, 5000, 0.015); nz(b, t + 0.1, 0.03, 0.3, 'bandpass', 1200, 1); break;
    case 'error': tone(b, t, 150, 0.5, 0.1); tone(b, t + 0.13, 120, 0.5, 0.12); nz(b, t, 0.03, 0.3, 'lowpass', 400); break;
    case 'stamp': tone(b, t, 85, 0.8, 0.1, 'sine', 0.002, 55); nz(b, t, 0.05, 0.5, 'lowpass', 600); nz(b, t + 0.02, 0.06, 0.2, 'bandpass', 3000, 0.7); break;
    case 'quest': tone(b, t, 120, 0.6, 0.45, 'sine', 0.003, 65); nz(b, t, 0.03, 0.4, 'lowpass', 1200); koto(b, t + 0.15, 392, 0.5, 1.6); break;
    default: tone(b, t, 1000, 0.3, 0.04);
  }
}

// ───────── 節（琴と尺八）
const D4 = 293.66;
const MIYAKO = [0, 1, 5, 7, 8], YO = [0, 2, 5, 7, 9];
const deg = (scale, i, base = D4) => base * Math.pow(2, (scale[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5)) / 12);

function stinger(name) {
  const b = bus({ music: true, gain: 0.8, dur: 7, rev: 0.35, key: 'st' + name, gap: 0.5 });
  if (!b) return;
  const t = ctx.currentTime + 0.01;
  switch (name) {
    case 'discover': koto(b, t, D4 / 2, 0.5, 3); [0, 2, 3, 5, 7].forEach((d, i) => koto(b, t + 0.06 + i * 0.1, deg(MIYAKO, d), 0.45 + i * 0.04, 2.6)); break;
    case 'region': koto(b, t, D4 / 4, 0.7, 4.5); koto(b, t + 0.5, deg(MIYAKO, 0), 0.5, 3); koto(b, t + 0.95, deg(MIYAKO, 3), 0.5, 3); koto(b, t + 1.6, deg(MIYAKO, 2), 0.55, 3.5); shaku(b, t + 1.7, deg(MIYAKO, 5), 4, 0.16); break;
    case 'dawn': [0, 1, 2, 3, 5].forEach((d, i) => koto(b, t + i * 0.28, deg(YO, d), 0.4, 2.5)); shaku(b, t + 1.2, deg(YO, 7), 3.5, 0.14); break;
    case 'dusk': [7, 6, 5, 3, 2].forEach((d, i) => koto(b, t + i * 0.34, deg(MIYAKO, d), 0.4, 2.8)); tone(b, t + 1.9, 118, 0.25, 4.5, 'sine', 0.02); tone(b, t + 1.9, 118.7, 0.2, 4.2, 'sine', 0.02); break;
    case 'complete': for (let i = 0; i < 9; i++) koto(b, t + i * 0.055, deg(YO, i), 0.4 + i * 0.03, 2.5); koto(b, t + 0.6, D4 / 2, 0.7, 3.5); tone(b, t + 0.6, 120, 0.6, 0.5, 'sine', 0.003, 62); break;
    default: koto(b, t, D4, 0.5, 2);
  }
}

const mus = { on: false, timer: 8 };
function musicPhrase() {
  const scale = amb.cur.night > 0.5 || chance(0.4) ? MIYAKO : YO;
  const b = bus({ music: true, gain: 0.55, dur: 14, rev: 0.4 });
  if (!b) return;
  let t = ctx.currentTime + 0.05, d = (rnd(6) | 0) + 2;
  const n = 3 + (rnd(5) | 0);
  if (chance(0.5)) koto(b, t, deg(scale, 0) / 2, 0.4, 4);
  for (let i = 0; i < n; i++) {
    koto(b, t, deg(scale, d), rnd(0.25, 0.45), 3);
    if (chance(0.15)) koto(b, t + 0.07, deg(scale, d + 2), 0.25, 2.5);
    d = clamp(d + pick([-2, -1, -1, 1, 1, 2, 3]), 0, 11); t += pick([0.45, 0.6, 0.9, 1.2, 1.8]);
  }
  if (chance(0.55)) shaku(b, t - rnd(0.5, 2), deg(scale, pick([0, 2, 3, 5])) * (chance(0.5) ? 1 : 2), rnd(3, 5), 0.11);
}

// ───────── 環境音の層
const amb = {
  tgt: { wind: 0, forest: 0, river: 0, sea: 0, rain: 0, town: 0, waterfall: 0, fire: 0, night: 0, altitude01: 0, indoor: 0 },
  cur: { wind: 0, forest: 0, river: 0, sea: 0, rain: 0, town: 0, waterfall: 0, fire: 0, night: 0, altitude01: 0, indoor: 0 },
  season: 'spring', layers: {}, time: 0, seaPhase: Math.random(), seaPeriod: 8,
};
function layer(buf, filters, vol0 = 0) {
  const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
  const g = ctx.createGain(); g.gain.value = vol0;
  const fs = [];
  if (Array.isArray(filters[0])) {         // 並列（フォルマント用）
    for (const [type, f, q] of filters) { const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; s.connect(fl); fl.connect(g); fs.push(fl); }
  } else {
    let n = s;
    for (const { type, f, q } of filters) { const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q ?? 0.7; n.connect(fl); n = fl; fs.push(fl); }
    n.connect(g);
  }
  g.connect(ambIn); s.start(0, rnd(buf.duration * 0.9));
  return { g, f: fs };
}
function buildAmbience() {
  const A = amb.layers;
  A.wind = layer(pink, [{ type: 'bandpass', f: 420, q: 0.6 }]);
  A.windHi = layer(white, [{ type: 'bandpass', f: 1700, q: 5 }]);
  A.leaves = layer(pink, [{ type: 'bandpass', f: 4600, q: 0.5 }]);
  A.river = layer(white, [{ type: 'highpass', f: 500 }, { type: 'bandpass', f: 1300, q: 0.5 }]);
  A.riverLo = layer(brown, [{ type: 'lowpass', f: 450 }]);
  A.sea = layer(brown, [{ type: 'lowpass', f: 900 }]);
  A.seaHiss = layer(white, [{ type: 'bandpass', f: 2600, q: 0.4 }]);
  A.rain = layer(white, [{ type: 'highpass', f: 2400 }, { type: 'lowpass', f: 9000 }]);
  A.rainLo = layer(pink, [{ type: 'bandpass', f: 700, q: 0.5 }]);
  A.town = layer(pink, [['bandpass', 520, 1.4], ['bandpass', 1350, 1.8], ['bandpass', 2400, 2]]);
  A.fall = layer(white, [{ type: 'lowpass', f: 3200 }, { type: 'highpass', f: 180 }]);
  A.fallLo = layer(brown, [{ type: 'lowpass', f: 260 }]);
  A.fire = layer(brown, [{ type: 'bandpass', f: 320, q: 0.6 }]);
}
const AMB_KEYS = ['wind', 'forest', 'river', 'sea', 'rain', 'town', 'waterfall', 'fire', 'night', 'altitude01', 'indoor'];
function setAmbience(o) {
  if (!o) return;
  for (const k of AMB_KEYS) if (o[k] !== undefined) amb.tgt[k] = clamp(+o[k] || 0, 0, 1);
  if (o.season) amb.season = o.season;
}
// 聞き手のまわりのどこか
const around = (rMin, rMax, up = 0) => { const a = rnd(Math.PI * 2), r = rnd(rMin, rMax); return [L.x + Math.cos(a) * r, L.y + up, L.z + Math.sin(a) * r]; };

function updateAmbience(dt) {
  const c = amb.cur, now = ctx.currentTime, k = 1 - Math.exp(-dt * 1.6), A = amb.layers;
  for (const key of AMB_KEYS) c[key] += (amb.tgt[key] - c[key]) * k;
  amb.time += dt;
  const T = amb.time, set = (p, v) => p.setTargetAtTime(v, now, 0.12);
  // 風：ゆっくりした強弱。高い所ほど強く、笛のような高音が混じる
  const gust = 0.6 + 0.25 * Math.sin(T * 0.23) + 0.15 * Math.sin(T * 0.61 + 1.3);
  const w = clamp(c.wind * (0.6 + 0.8 * c.altitude01), 0, 1.2);
  set(A.wind.g.gain, w * gust * 0.32); set(A.wind.f[0].frequency, 300 + 500 * gust * (0.5 + c.altitude01));
  set(A.windHi.g.gain, w * c.altitude01 * Math.max(0, gust - 0.55) * 0.12); set(A.windHi.f[0].frequency, 1300 + 900 * gust);
  set(A.leaves.g.gain, c.forest * (0.02 + w * gust * 0.14) * (amb.season === 'winter' ? 0.4 : 1));
  set(A.river.g.gain, c.river * 0.16 * (0.9 + 0.1 * Math.sin(T * 1.7))); set(A.riverLo.g.gain, c.river * 0.22);
  // 波：寄せて、砕けて、引く
  amb.seaPhase += dt / amb.seaPeriod;
  if (amb.seaPhase >= 1) { amb.seaPhase -= 1; amb.seaPeriod = rnd(6.5, 10.5); }
  const p = amb.seaPhase, swell = p < 0.4 ? Math.pow(p / 0.4, 2) : Math.pow(1 - (p - 0.4) / 0.6, 1.5);
  const crash = p > 0.34 && p < 0.75 ? Math.pow(1 - Math.abs(p - 0.44) / 0.31, 2) : 0;
  set(A.sea.g.gain, c.sea * (0.1 + 0.5 * swell)); set(A.sea.f[0].frequency, 500 + 900 * swell);
  set(A.seaHiss.g.gain, c.sea * Math.max(0, crash) * 0.22);
  set(A.rain.g.gain, c.rain * c.rain * 0.3); set(A.rainLo.g.gain, c.rain * 0.12);
  const day = 1 - c.night;
  set(A.town.g.gain, c.town * (0.03 + 0.1 * day));
  A.town.f.forEach((f, i) => set(f.frequency, [520, 1350, 2400][i] * (1 + 0.18 * Math.sin(T * (0.7 + i * 0.37) + i * 2))));
  set(A.fall.g.gain, c.waterfall * 0.5); set(A.fallLo.g.gain, c.waterfall * 0.6);
  set(A.fire.g.gain, c.fire * 0.12);
  set(ambFilter.frequency, 18000 - 17000 * c.indoor + 100); set(ambGain.gain, 1 - 0.45 * c.indoor);

  // ── ときどき鳴るもの（毎秒の割合 × dt）
  const ev = (rate) => chance(rate * dt), S = amb.season, f = c.forest, n = c.night;
  if (f > 0.05) {
    if (n < 0.45) {
      if (ev(0.22 * f * (S === 'winter' ? 0.35 : 1))) animal('bird', ...around(12, 55, rnd(3, 12)), true);
      if (S === 'spring' && ev(0.045 * f)) animal('uguisu', ...around(25, 80, 6), true);
      if (S === 'summer' && ev(0.2 * f)) { const b = bus({ x: around(15, 50)[0], y: L.y + 6, z: around(15, 50)[2], range: 110, amb: true, dur: 4, gain: 0.22, rev: 0.1 }); if (b) { const t = ctx.currentTime, d = rnd(2.5, 4); nz(b, t, d, 0.35, 'bandpass', rnd(5200, 6400), 7, 0, d * 0.3); am(b, t, rnd(5300, 6200), d, rnd(70, 110), 0.12, 'sawtooth'); } } // 蝉
      if (ev(0.012 + 0.012 * c.town)) animal('crow', ...around(30, 110, 15), true);
    }
    if (S === 'summer' && n > 0.25 && n < 0.75 && ev(0.11 * f)) animal('higurashi', ...around(25, 90, 6), true);
    if (n > 0.6) {
      if (ev(0.018 * f)) animal('owl', ...around(40, 130, 8), true);
      if ((S === 'autumn' || S === 'summer') && ev(0.45 * f)) {   // 虫の音
        const [x, y, z] = around(5, 35); const b = bus({ x, y, z, range: 60, amb: true, dur: 2, gain: 0.2, rev: 0.05 });
        if (b) { const t = ctx.currentTime; if (chance(0.5)) for (let i = 0, m = 2 + (rnd(2) | 0); i < m; i++) am(b, t + i * 0.75, rnd(3900, 4300), 0.55, 42, 0.4); else for (let i = 0, m = 3 + (rnd(4) | 0), fr = rnd(4500, 5200); i < m; i++) for (let j = 0; j < 3; j++) tone(b, t + i * 0.35 + j * 0.035, fr, 0.35, 0.03, 'sine', 0.004); }
      }
    }
  }
  if (c.river > 0.1 && n > 0.5 && (S === 'spring' || S === 'summer') && ev(0.25 * c.river)) animal('frog', ...around(8, 40), true);
  if (c.sea > 0.3 && n < 0.5 && ev(0.012 * c.sea)) animal('tonbi', ...around(40, 150, 40), true);
  if (c.town > 0.1) {
    const tw = c.town;
    if (n < 0.6) {
      if (ev(0.45 * tw * day)) { const [x, y, z] = around(6, 30); const b = bus({ x, y, z, range: 45, amb: true, dur: 0.6, gain: 0.35, key: 'geta', gap: 0.2 }); if (b) { const t = ctx.currentTime, fr = rnd(700, 1100); for (let i = 0; i < 2; i++) { tone(b, t + i * rnd(0.22, 0.3), fr * rnd(0.95, 1.05), 0.5, 0.035); nz(b, t + i * 0.26, 0.015, 0.4, 'bandpass', 1800, 1.5); } } } // 下駄
      if (ev(0.16 * tw * day)) voice(pick(['m', 'f', 'm', 'f', 'child', 'old']), ...around(8, 35), true);
      if (ev(0.022 * tw * day)) { const [x, y, z] = around(15, 45); const b = bus({ x, y, z, range: 80, amb: true, dur: 2.5, gain: 0.4, rev: 0.25 }); if (b) { let t = ctx.currentTime; const f0 = rnd(140, 210); for (const [r, d, v] of pick([[[1, 0.3, 'a'], [1, 0.3, 'i'], [1.19, 0.55, 'a'], [1, 0.7, 'o']], [[1.33, 0.5, 'o'], [1, 0.25, 'e'], [1.19, 0.8, 'a']], [[1, 0.25, 'a'], [1.26, 0.25, 'a'], [1.5, 0.9, 'e']]])) { syl(b, t, f0 * r, f0 * r * 0.97, d, v, 0.5, 0.05, d > 0.5 ? 5 : 0); t += d; } } } // 物売りの声
      if (ev(0.008 * tw)) animal('dog', ...around(15, 50), true);
      if (n < 0.3 && ev(0.006 * tw)) animal('chicken', ...around(15, 45), true);
      if (S === 'summer' && ev(0.03 * tw * (0.3 + c.wind))) bell('furin', ...around(5, 20, 2));
    } else if (ev(0.01 * tw)) bell('hyoshigi', ...around(30, 90));   // 夜回り
  }
  if (c.rain > 0.15 && c.indoor < 0.7 && ev(7 * c.rain)) { const b = bus({ amb: true, pan: rnd(-0.8, 0.8), dur: 0.1, gain: 0.12 * c.rain, rev: 0, }); if (b) tone(b, ctx.currentTime, rnd(1500, 4500), 0.5, rnd(0.01, 0.03), 'sine', 0.001); }
  if (c.fire > 0.05 && ev(9 * c.fire)) { const b = bus({ amb: true, pan: rnd(-0.3, 0.3), dur: 0.1, gain: 0.3 * c.fire, rev: 0.03 }); if (b) nz(b, ctx.currentTime, rnd(0.004, 0.02), rnd(0.3, 1), chance(0.5) ? 'highpass' : 'bandpass', rnd(1200, 5000), 1.5, 0, 0.001); }
}

// ───────── 公開する関数
function init() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return true; }
  const AC = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return false;
  try {
    ctx = new AC();
    hasPan = typeof ctx.createStereoPanner === 'function';
    white = makeNoise('white', 2); pink = makeNoise('pink', 3); brown = makeNoise('brown', 3);
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.22;
    master = ctx.createGain(); master.gain.value = vol.master;
    master.connect(comp); comp.connect(ctx.destination);
    sfxGain = ctx.createGain(); sfxGain.gain.value = 0.9; sfxGain.connect(master);
    musicGain = ctx.createGain(); musicGain.gain.value = vol.music * 0.5; musicGain.connect(master);
    ambIn = ctx.createGain(); ambFilter = ctx.createBiquadFilter(); ambFilter.type = 'lowpass'; ambFilter.frequency.value = 18000; ambFilter.Q.value = 0.5;
    ambGain = ctx.createGain(); ambIn.connect(ambFilter); ambFilter.connect(ambGain); ambGain.connect(master);
    revIn = ctx.createGain();
    const conv = ctx.createConvolver(); conv.buffer = makeImpulse(2.4);
    const revOut = ctx.createGain(); revOut.gain.value = 0.5;
    revIn.connect(conv); conv.connect(revOut); revOut.connect(master);
    buildAmbience();
    if (ctx.state === 'suspended') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
    return true;
  } catch (e) {
    ctx = null; return false;
  }
}

function update(dt) {
  dt = clamp(+dt || 0, 0, 0.25);
  const now = ctx.currentTime;
  for (let i = voices.length - 1; i >= 0; i--) if (voices[i].end < now) { try { voices[i].g.disconnect(); } catch (e) { /* 無視 */ } voices.splice(i, 1); }
  if (lastKey.size > 200) lastKey.clear();
  if (ctx.state !== 'running') return;       // 止まっている間は予約をためない
  updateAmbience(dt);
  if (mus.on) { mus.timer -= dt; if (mus.timer <= 0) { musicPhrase(); mus.timer = rnd(22, 48); } }
}

// どの関数も、準備前は黙って何もせず、途中で失敗しても外へ例外を出さない
const errs = [];   // 調べもの用：直近の失敗
const safe = (fn, fallback) => (...a) => { if (!ctx) return fallback; try { return fn(...a); } catch (e) { if (errs.length < 20) errs.push(fn.name + ': ' + (e && e.message)); return fallback; } };

export const audio = {
  init: () => { try { return init(); } catch (e) { return false; } },
  get ready() { return !!ctx; },
  get _ctx() { return ctx; },
  get _out() { return comp; },
  get _errors() { return errs; },
  setListener(x, y, z, fx, fz) {
    L.x = +x || 0; L.y = +y || 0; L.z = +z || 0;
    const l = Math.hypot(+fx || 0, +fz || 0); if (l > 1e-4) { L.fx = fx / l; L.fz = fz / l; }
  },
  setVolume(m, mu) {
    if (Number.isFinite(m)) vol.master = clamp(m, 0, 1);
    if (Number.isFinite(mu)) vol.music = clamp(mu, 0, 1);
    if (!ctx) return;
    try { master.gain.setTargetAtTime(vol.master, ctx.currentTime, 0.05); musicGain.gain.setTargetAtTime(vol.music * 0.5, ctx.currentTime, 0.05); } catch (e) { /* 無視 */ }
  },
  impact: safe(impact),
  shatter: safe(shatter),
  footstep: safe(footstep),
  bell: safe(bell),
  splash: safe(splash), munch: safe(munch),
  whoosh: safe(whoosh),
  thunder: safe(thunder),
  setAmbience(o) { try { setAmbience(o); } catch (e) { /* 無視 */ } },
  animal: safe((kind, x, y, z) => animal(kind, x, y, z)),
  voice: safe((kind, x, y, z) => voice(kind, x, y, z)),
  ui: safe(ui),
  stinger: safe(stinger),
  music(on) { mus.on = !!on; if (mus.on && mus.timer > 12) mus.timer = rnd(4, 10); },
  update: safe(update),
};
