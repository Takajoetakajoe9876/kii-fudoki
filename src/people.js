// 人の形と動き。素体は CC0 の人体データ、衣と髷は build/make_people.py で起こしたもの。骨 17 本を画素に書き、一人ずつ曲げて描く。
// 向きの約束：人は局所 +z を向く。進む向き (dx,dz) へ向けるには yaw = atan2(dx, dz)。y は足元の地面の高さ。
import * as THREE from '../lib/three.module.min.js';
import { patch, texFile, pbr, noiseTexture } from './gfx.js';

// 着物の色（藍・茶・鼠・柿・白・萌黄・墨・臙脂・浅葱・薄茶・紫・縹・生成）
export const PAL = [[0.040, 0.062, 0.115], [0.26, 0.16, 0.09], [0.27, 0.27, 0.28], [0.34, 0.16, 0.06], [0.80, 0.78, 0.70], [0.22, 0.27, 0.12], [0.04, 0.04, 0.05], [0.36, 0.09, 0.09], [0.16, 0.25, 0.27], [0.44, 0.35, 0.23], [0.21, 0.13, 0.27], [0.085, 0.135, 0.20], [0.62, 0.56, 0.42]];
const SKIN = [0.62, 0.42, 0.28], HAIR = [0.03, 0.03, 0.035], STRAW = [0.60, 0.50, 0.26], WOODC = [0.30, 0.20, 0.11], IRON = [0.12, 0.12, 0.13];
const LEGC = { skin: SKIN, ai: PAL[0], white: [0.78, 0.76, 0.70], black: PAL[6], cha: PAL[1] };

// 見た目の種類。pal=着物の色の候補、skirt=裾の長さ、leg=脚の色、hat/hair/item/back
const K = (pal, skirt, leg, hat, hair, item, back, o = {}) => ({ pal, skirt, leg, hat, hair, item, back, sc: 1, w: 1, obi: 6, ...o });
export const KINDS = {
  player: K([0], 0.36, 'ai', null, 'mage', null, null, { obi: 1, head: 'm1', pat: 1 }),
  farmer: K([0, 1, 9, 5], 0.30, 'ai', 'tenugui', 'mage', 'hoe', null),
  townsman: K([0, 2, 1, 11, 9], 0.52, 'skin', null, 'mage', null, null),
  merchant: K([2, 1, 11, 9, 0], 0.54, 'skin', null, 'mage', null, null, { obi: 1 }),
  giver: K([10, 11, 6, 2], 0.56, 'white', null, 'mage', null, null, { obi: 12, w: 1.06 }),
  woman: K([7, 8, 10, 3, 5, 11], 0.58, 'skin', null, 'bun', null, null, { sc: 0.94, w: 0.92, obi: 12 }),
  innkeeper: K([7, 10, 11, 3], 0.58, 'skin', null, 'bun', null, null, { sc: 0.94, w: 0.94, obi: 6 }),
  chaya: K([3, 8, 7], 0.56, 'skin', 'tenugui', 'bun', null, null, { sc: 0.93, w: 0.92, obi: 7 }),
  child: K([3, 8, 7, 5, 0], 0.34, 'skin', null, 'kid', null, null, { sc: 0.66, w: 1.05, obi: 7 }),
  oldman: K([2, 1, 9], 0.54, 'skin', 'zukin', 'bald', 'staff', null, { sc: 0.95, stoop: 0.22 }),
  monk: K([6, 6, 1], 0.58, 'white', null, 'bald', null, null, { obi: 3, kesa: 3 }),
  yamabushi: K([12, 4, 3], 0.36, 'white', 'tokin', 'long', 'staff', 'oi', { obi: 3 }),
  samurai: K([6, 11, 2, 0], 0.56, 'white', null, 'mage', null, null, { obi: 2, sword: true, w: 1.08 }),
  pilgrim: K([4], 0.36, 'white', 'kasa', 'mage', 'staff', 'oi', { obi: 4 }),
  junrei: K([4], 0.36, 'white', 'kasa', 'mage', 'staff', 'oi', { obi: 4 }),
  okage: K([4, 12, 8, 3, 0], 0.34, 'skin', 'kasa', 'mage', 'ladle', 'pack', { obi: 7 }),
  fisher: K([0, 11, 1], 0.20, 'skin', 'tenugui', 'mage', null, null),
  ama: K([4], 0.26, 'skin', 'tenugui', 'bun', null, 'basket', { sc: 0.94, w: 0.92, obi: 4 }),
  kujira: K([7, 0, 11], 0.22, 'skin', 'tenugui', 'mage', null, null, { w: 1.1, obi: 4 }),
  woodcutter: K([1, 0, 9], 0.28, 'ai', 'tenugui', 'mage', 'axe', 'wood'),
  ikadashi: K([0, 11], 0.22, 'skin', 'kasa', 'mage', 'oar', null),
  sumiyaki: K([6, 1, 2], 0.28, 'black', 'tenugui', 'mage', null, 'pack'),
  hikyaku: K([0, 11], 0.16, 'skin', 'tenugui', 'mage', 'pole', null),
  mago: K([1, 0, 9], 0.28, 'ai', 'kasa', 'mage', 'staff', null),
  kannushi: K([4, 8], 0.58, 'white', 'eboshi', 'mage', null, null, { obi: 4, hakama: 8 }),
  komuso: K([6, 2], 0.56, 'white', 'tengai', 'mage', 'flute', null, { obi: 4 }),
  onshi: K([10, 6, 11], 0.58, 'white', 'eboshi', 'mage', null, null, { obi: 12 }),
  doctor: K([2, 5, 9], 0.56, 'white', 'zukin', 'bald', null, null),
  ferry: K([0, 1], 0.24, 'skin', 'kasa', 'mage', 'oar', null),
  peddler: K([0, 1, 9], 0.30, 'ai', 'kasa', 'mage', 'pole', null),
};


// ───────────── 部品の読み込み
let D = null; const GEO = {};
// 画像の画素（RGB）に詰めた数の列をほどく
function unpackImage(bm, bytes) {
  const w = bm.width, h = bm.height, cv = Object.assign(document.createElement('canvas'), { width: w, height: h }), c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(bm, 0, 0);
  const d = c.getImageData(0, 0, w, h).data, o = new Uint8Array(bytes); for (let i = 0, k = 0; k < bytes; i += 4) { o[k++] = d[i]; if (k < bytes) o[k++] = d[i + 1]; if (k < bytes) o[k++] = d[i + 2]; } return o.buffer;
}
export async function loadPeople(base = './data/') {
  const [j, bm] = await Promise.all([fetch(base + 'people.json').then((r) => r.json()), fetch(base + 'people.png').then((r) => r.blob()).then((q) => createImageBitmap(q, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))]);
  const b = unpackImage(bm, j.bytes);
  const T = { p: [Int16Array, 3], n: [Int8Array, 3], uv: [Float32Array, 2], b: [Uint8Array, 4], w: [Uint8Array, 4], t: [Uint8Array, 1], r: [Float32Array, 2], c: [Uint8Array, 4], d: [Uint8Array, 4] }; const seen = new Map();
  const scalp = new THREE.BufferAttribute(new Uint8Array(b, j.scalp[0], j.scalp[1]), 1);
  for (const k in j.parts) { const q = j.parts[k], g = {}; for (const a in T) { if (!q[a]) continue; const id = a + q[a][0]; let at = seen.get(id); if (!at) { let v = new T[a][0](b, q[a][0], q[a][1]); if (a === 't' && v.length < q.nv) v = new Uint8Array(q.nv).fill(v[0]); seen.set(id, at = new THREE.BufferAttribute(v, T[a][1], 'nwcd'.includes(a))); } g[a] = at; } if (g.r) g.s = scalp; g.i = new THREE.BufferAttribute(new Uint16Array(b, q.i[0], q.i[1]), 1); GEO[k] = g; }
  // 表情と顔立ちの差分（頂点 × 30 種）を一枚の表にする
  { const m = j.morph, rows = Math.ceil(m.nv / 2048), src = new Int16Array(b, m.at, m.n * m.nv * 3), H = rows * m.n, o = new Float32Array(2048 * H * 4); for (let k = 0; k < m.n; k++) for (let v = 0; v < m.nv; v++) { const q = ((k * rows + (v >> 11)) * 2048 + (v & 2047)) * 4, u = (k * m.nv + v) * 3; o[q] = src[u] * m.scale; o[q + 1] = src[u + 1] * m.scale; o[q + 2] = src[u + 2] * m.scale; } j.mtex = new THREE.DataTexture(o, 2048, H, THREE.RGBAFormat, THREE.FloatType); j.mtex.needsUpdate = true; j.mrows = rows; }
  D = { ...j, J: j.J.map((a) => new THREE.Vector3(...a)) }; prep();
}
export const peopleReady = () => !!D;

// ───────────── 骨組み
const N = 17, W = 72; const [PEL, SPI, CHE, NEC, HEA, UL, FL, HL, UR, FR, HR, TL, SL, OL, TR, SR, OR] = Array.from({ length: N }, (_, i) => i);
const REST = {}, DOWN = new THREE.Vector3(0, -1, 0); const qi = () => new THREE.Quaternion();
function prep() { // 素体は腕を開いて立つ。まっすぐ下ろした姿を基準に直す
  const J = D.J, to = (a, b) => qi().setFromUnitVectors(_v.subVectors(J[b], J[a]).normalize(), DOWN); REST[UL] = to(UL, FL); REST[UR] = to(UR, FR); REST[FL] = to(FL, HL); REST[FR] = to(FR, HR); REST[TL] = to(TL, SL); REST[TR] = to(TR, SR); REST[SL] = to(SL, OL); REST[SR] = to(SR, OR); D.grip = { L: new THREE.Vector3(...D.wrist.L), R: new THREE.Vector3(...D.wrist.R) }; const hn = (a, g) => qi().setFromUnitVectors(_v.subVectors(g, J[a]).normalize(), DOWN); REST[HL] = hn(HL, D.grip.L); REST[HR] = hn(HR, D.grip.R); D.ank = J[OL].y;
}
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = qi(), _e = new THREE.Euler(), _c = new THREE.Color(), _s = new THREE.Vector3(), _p = new THREE.Vector3(); const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _l = new THREE.Matrix4(), _h = new THREE.Matrix4(); const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const eq = (x, y, z, o = 'YXZ') => qi().setFromEuler(_e.set(x, y, z, o));

// ───────────── 姿勢。t は位相（歩きは距離に、ほかは時間に比例）
const P = {}; const P0 = { hip: null, pitch: 0, lean: 0, twist: 0, sway: 0, lL: 0, lR: 0, kL: 0.04, kR: 0.04, oL: 0.05, oR: 0.05, aL: 0.02, aR: 0.02, eL: 0.22, eR: 0.22, zL: 0.07, zR: 0.07, iL: 0, iR: 0, head: 0, look: 0, tilt: 0, bob: 0 };
function pose(anim, t, o = {}) {
  Object.assign(P, P0); const s = Math.sin(t), c = Math.cos(t), B2 = (l, r, e, z = 0) => { P.aL = l; P.aR = r; P.eL = P.eR = e; P.zL = P.zR = z; };
  const step = (A, K, off) => { P.lL = s * A + off; P.lR = -s * A + off; P.kL = Math.max(0, -Math.cos(t - 0.35)) * K + 0.08 + Math.max(0, s) * 0.06; P.kR = Math.max(0, Math.cos(t - 0.35)) * K + 0.08 + Math.max(0, -s) * 0.06; };
  switch (anim) {
    case 'walk': step(0.40, 0.85, 0.05); P.aL = -s * 0.32; P.aR = s * 0.32; P.eL = 0.24 + Math.max(0, -s) * 0.22; P.eR = 0.24 + Math.max(0, s) * 0.22; P.lean = 0.035; P.twist = s * 0.07; P.sway = c * 0.025; P.head = -0.02; break;
    case 'carry': step(0.34, 0.75, 0.06); B2(0.55, 0.55, 1.05, -0.02); P.iL = P.iR = 0.25; P.lean = 0.04; break;
    case 'run': step(0.80, 1.65, 0.22); P.aL = -s * 0.75 + 0.1; P.aR = s * 0.75 + 0.1; P.eL = P.eR = 1.45; P.lean = 0.20; P.twist = s * 0.15; P.bob = Math.abs(c) * 0.05; P.head = -0.12; break;
    case 'sit': case 'eat': case 'sitdrink': { const h = o.seat ?? 0; if (h > 0.2) { P.hip = h + 0.115; P.lL = 1.42; P.lR = 1.36; P.kL = 1.42; P.kR = 1.30; P.oL = P.oR = 0.14; } else { P.hip = 0.27; P.lL = P.lR = 1.50; P.kL = P.kR = 2.55; P.oL = P.oR = 0.10; P.seiza = true; } B2(0.32, 0.32, 0.85, 0.02); P.iL = P.iR = 0.35; P.lean = 0.05 + Math.sin(t * 0.7) * 0.012; if (anim === 'eat') { const k = sst(-0.2, 0.7, Math.sin(t * 0.9)); P.aL = 0.55; P.eL = 1.55; P.aR = 0.45 + k * 0.35; P.eR = 1.35 + k * 0.75; P.iR = 0.45; P.head = 0.16 - k * 0.1; } break; }
    case 'squat': P.lL = 1.95; P.lR = 1.80; P.kL = 2.35; P.kR = 2.30; P.oL = P.oR = 0.28; P.ank = 0.45; P.lean = 0.50; B2(0.95 + s * 0.12, 0.95 - s * 0.12, 0.55, 0.0); P.head = 0.10; break;
    case 'crouch': P.lL = 1.25; P.lR = 0.55; P.kL = 1.55; P.kR = 1.75; P.lean = 0.42; B2(0.62, 0.5, 0.75, 0.02); P.head = -0.24; break;
    case 'sneak': step(0.42, 0.55, 0.05); P.lL += 0.62; P.lR += 0.62; P.kL += 0.95; P.kR += 0.95; P.aL = -s * 0.2 + 0.35; P.aR = s * 0.2 + 0.35; P.eL = P.eR = 0.75; P.lean = 0.44; P.twist = s * 0.05; P.head = -0.26; break;
    case 'pray': { const k = Math.max(0, Math.sin(t * 0.5)); P.lean = 0.06 + k * 0.40; B2(0.62, 0.62, 1.72, 0.0); P.iL = P.iR = 0.62; P.head = 0.20 + k * 0.1; break; }
    case 'bow': { const k = Math.max(0, Math.sin(Math.min(Math.PI, t))); P.lean = 0.62 * k; P.head = 0.18 * k; B2(0.12 + 0.25 * k, 0.12 + 0.25 * k, 0.22, 0.03); break; }
    case 'work': { const k = 0.5 + 0.5 * Math.sin(t * 1.2), d = 1 - k; P.lean = 0.10 + 0.42 * d; P.aL = 0.75 + k * 1.15; P.aR = 0.60 + k * 1.35; P.eL = 0.45 + k * 0.5; P.eR = 0.75 + k * 0.6; P.iL = 0.35; P.iR = 0.12; P.lL = 0.38; P.lR = -0.22; P.kL = 0.38; P.kR = 0.15; P.twist = -0.15 + k * 0.2; P.head = 0.12; break; }
    case 'tend': P.lean = 0.12 + s * 0.03; B2(0.45 + s * 0.18, 0.45 - s * 0.18, 1.05, 0.0); P.iL = P.iR = 0.30; P.head = 0.20; break;
    case 'sweep': P.lean = 0.16; P.aL = 0.45; P.aR = 0.62; P.eL = 1.1; P.eR = 0.65; P.iL = 0.4; P.iR = 0.2; P.twist = s * 0.28; P.head = 0.15; break;
    case 'wave': case 'tout': P.aR = 1.55; P.eR = 0.85 + Math.sin(t * 3) * 0.35; P.zR = 0.30; P.lean = 0.05; break;
    case 'talk': { const g = Math.max(0, Math.sin(t * 0.9)), h = Math.max(0, Math.sin(t * 0.57 + 2)); P.aR = 0.15 + g * 0.35; P.eR = 0.5 + g * 1.0 + Math.sin(t * 2.6) * 0.12 * g; P.iR = 0.15 * g; P.aL = 0.12 + h * 0.25; P.eL = 0.45 + h * 0.85; P.head = Math.sin(t * 1.4) * 0.05; P.tilt = Math.sin(t * 0.6) * 0.06; P.sway = Math.sin(t * 0.5) * 0.02; P.lean = 0.03; break; }
    case 'startle': P.lean = -0.14; B2(0.55, 0.55, 1.75, 0.35); P.head = -0.12; P.lL = 0.16; P.lR = -0.28; P.kR = 0.2; break;
    case 'angry': P.lean = 0.10; P.aR = 1.55 + Math.sin(t * 9) * 0.10; P.eR = 0.55 + Math.sin(t * 9) * 0.25; P.zR = 0.12; P.aL = -0.1; P.eL = 1.1; P.zL = 0.45; P.lL = 0.18; P.lR = -0.18; P.head = 0.06; break;
    case 'stagger': P.lean = -0.26; P.aL = 0.2; P.aR = 0.9; P.eL = P.eR = 0.7; P.zL = 0.8; P.zR = 0.6; P.lL = 0.42; P.lR = -0.35; P.kL = 0.5; P.kR = 0.4; P.head = -0.2; break;
    case 'sleep': P.hip = 0.13; P.pitch = -1.5; P.sleep = true; B2(0.25, 0.25, 1.1, 0.02); P.iL = P.iR = 0.5; break;
    case 'swim': P.hip = 0.62; P.pitch = 1.32; P.aL = 2.6 + s * 0.6; P.aR = 2.6 - s * 0.6; P.eL = P.eR = 0.35; P.zL = P.zR = 0.25; P.lL = c * 0.28; P.lR = -c * 0.28; P.kL = P.kR = 0.25; P.head = -0.85; P.swim = true; break;
    default: { const b = Math.sin(t * 1.1); P.lean = 0.012 + b * 0.006; P.aL = 0.03 + Math.sin(t * 0.5) * 0.02; P.aR = 0.03 - Math.sin(t * 0.43) * 0.02; P.sway = Math.sin(t * 0.31) * 0.03; P.lL = 0.05; P.lR = -0.04; P.look = Math.sin(t * 0.23) * 0.22 * Math.sin(t * 0.11); }
  }
  return P;
}
// 姿勢 → 骨ごとの行列（人の局所。大きさは掛ける前）
const BM = Array.from({ length: N }, () => new THREE.Matrix4()), AQ = Array.from({ length: N }, qi), BP = Array.from({ length: N }, () => new THREE.Vector3());
function solve(p, hs) {
  const J = D.J, A = AQ, X = BP; const base = eq(p.pitch, 0, 0); A[PEL].copy(base).multiply(eq(p.lean * 0.25, p.twist * -0.5, p.sway)); A[SPI].copy(base).multiply(eq(p.lean * 0.65, p.twist * 0.3, p.sway * -0.3)); A[CHE].copy(base).multiply(eq(p.lean, p.twist, p.sway * -0.6)); A[NEC].copy(base).multiply(eq(p.lean * 0.8 + p.head * 0.5, p.twist * 0.4 + p.look * 0.4, p.tilt * 0.4)); A[HEA].copy(base).multiply(eq(p.lean * 0.45 + p.head, p.look, p.tilt));
  const arm = (u, f, h, a, e, z, inn, sg) => { const q = qi().copy(A[CHE]).multiply(eq(-a, 0, z * sg, 'XYZ')); A[u].copy(q).multiply(REST[u]); q.multiply(eq(0, -inn * sg, 0)).multiply(eq(-e, 0, 0)).multiply(eq(0, 0, -inn * sg * 0.55)); A[f].copy(q).multiply(REST[f]); A[h].copy(q).multiply(eq(0, sg * 0.35, 0)).multiply(REST[h]); };
  arm(UL, FL, HL, p.aL, p.eL, p.zL, p.iL, 1); arm(UR, FR, HR, p.aR, p.eR, p.zR, p.iR, -1);
  const leg = (h, k, f, l, kn, o, sg) => { const q = qi().copy(base).multiply(eq(-l, 0, o * sg, 'XYZ')); A[h].copy(q).multiply(REST[h]); q.multiply(eq(kn, 0, -o * sg * 0.6)); A[k].copy(q).multiply(REST[k]); const fl = p.pitch && !p.swim ? 0 : p.swim ? 1.0 : p.seiza ? 2.5 : Math.max(-0.25, Math.min(0.9, (kn - l) * 0.55 - 0.05)); A[f].copy(p.sleep ? base : p.swim ? base : IDQ).multiply(eq(p.ank ?? (p.hip != null && !p.seiza ? 0 : fl), o * sg * 1.2, 0)); };
  leg(TL, SL, OL, p.lL, p.kL, p.oL, 1); leg(TR, SR, OR, p.lR, p.kR, p.oR, -1);
  X[PEL].copy(J[PEL]); for (let i = 1; i < N; i++) { const q = D.par[i]; X[i].copy(J[i]).sub(J[q]).applyQuaternion(A[q]).add(X[q]); }
  let dy; if (p.hip != null) dy = p.hip - X[PEL].y; else { const fy = (f) => X[f].y - D.ank + Math.min(0, _v.set(0, -D.ank, 0.17).applyQuaternion(A[f]).y + D.ank, _v.set(0, -D.ank, -0.05).applyQuaternion(A[f]).y + D.ank); dy = -Math.min(fy(OL), fy(OR)) + p.bob; }
  for (let i = 0; i < N; i++) { X[i].y += dy; const s = i === HEA ? hs : 1; _s.set(s, s, s); BM[i].compose(X[i], A[i], _s); _h.makeTranslation(-J[i].x, -J[i].y, -J[i].z); BM[i].multiply(_h); }
}
const IDQ = qi();

// ───────────── 絵の具：肌・布・髪・目・藁を一つの材質で塗り分ける
// 一人ぶんの画素：0-50 骨、51-55 色、56-58 表情 12、59-63.xy 顔立ち 18、63.zw 視線、64-65 顔の様子
const VS = `
attribute float iSlot; attribute vec4 aB; attribute vec4 aW; attribute float aT; varying float vT; varying vec2 vU; varying float vSl; uniform sampler2D tData; mat4 kSkin;
vec4 kd( int i ){ return texelFetch( tData, ivec2( i, int( iSlot + 0.5 ) ), 0 ); }
mat4 kBone( float b ){ int i = int( b + 0.5 ) * 3; vec4 a = kd( i ), c = kd( i + 1 ), d = kd( i + 2 ); return mat4( a.x, c.x, d.x, 0.0, a.y, c.y, d.y, 0.0, a.z, c.z, d.z, 0.0, a.w, c.w, d.w, 1.0 ); }
#ifdef KHEAD
attribute vec2 aR; attribute vec4 aC; attribute vec4 aD; attribute float aS; varying vec2 vR; varying vec4 vC; varying vec4 vD; varying float vS; uniform sampler2D tMor; uniform int uMR;
#endif
vec3 kPos( vec3 q ){ vec3 p = q * 0.000125;
#ifdef KHEAD
 for ( int k = 0; k < 8; k ++ ) { vec4 w = kd( 56 + k ); for ( int j = 0; j < 4; j ++ ) { int m = k * 4 + j; if ( m > 29 ) break; if ( abs( w[ j ] ) > 0.004 ) p += w[ j ] * texelFetch( tMor, ivec2( gl_VertexID & 2047, m * uMR + ( gl_VertexID >> 11 ) ), 0 ).xyz; } }
#endif
 return p; }
void kInit(){ kSkin = kBone( aB.x ) * aW.x + kBone( aB.y ) * aW.y + kBone( aB.z ) * aW.z + kBone( aB.w ) * aW.w; vT = aT; vU = uv; vSl = iSlot;
#ifdef KHEAD
 vR = aR; vC = aC; vD = aD; vS = aS - 128.0;
#endif
}`;
const POSV = 'kInit(); vec3 transformed = ( kSkin * vec4( kPos( position ), 1.0 ) ).xyz;';
const FS = `
varying float vT; varying vec2 vU; varying float vSl; uniform sampler2D tData, tEx, tCl, tClN, tSt, tSkn, tNz, tBody; uniform vec3 uFace; uniform float uNight; float kP; float kRough; float kSS; float kThin; vec3 kHT; vec3 kHS; float kAO; vec3 kNv;
#ifdef KHEAD
varying vec2 vR; varying vec4 vC; varying vec4 vD; varying float vS;
#endif
vec4 kd( int i ){ return texelFetch( tData, ivec2( i, int( vSl + 0.5 ) ), 0 ); }
float kLine( float x, float w ){ float f = fwidth( x ) + 1e-4; float d = abs( fract( x ) - 0.5 ); return smoothstep( w * 0.5 + f, w * 0.5 - f, d ) * clamp( 0.35 / f, 0.0, 1.0 ); }
vec3 kPat( vec3 a, vec3 b, float id, vec2 u ){ int k = int( id + 0.5 ); if ( k == 1 ) return mix( a, b, kLine( u.x * 34.0, 0.22 ) ); if ( k == 2 ) return mix( a, b, 0.55 * kLine( u.x * 22.0, 0.34 ) + 0.45 * kLine( u.y * 22.0, 0.34 ) ); if ( k == 3 ) { vec2 g = u * 13.0; g.x += step( 1.0, mod( g.y, 2.0 ) ) * 0.5; vec2 f = abs( fract( g ) - 0.5 ); float x = step( min( f.x, f.y ), 0.055 ) * step( max( f.x, f.y ), 0.20 ); return mix( a, b, x * clamp( 0.09 / fwidth( g.x ), 0.0, 1.0 ) ); } if ( k == 4 ) { vec2 g = u * 46.0; g.x += step( 1.0, mod( g.y, 2.0 ) ) * 0.5; return mix( a, b, smoothstep( 0.26, 0.18, length( fract( g ) - 0.5 ) ) * clamp( 0.2 / fwidth( g.x ), 0.0, 1.0 ) ); } if ( k == 5 ) return mix( a, b, kLine( u.x * 12.0, 0.5 ) * 0.8 + kLine( u.x * 12.0 + 0.36, 0.08 ) ); return a; }
vec3 kLum( vec3 c ){ return vec3( dot( c, vec3( 0.3, 0.59, 0.11 ) ) ); }
// 傾き（勾配）を法線へ。u は絵の座標
vec3 kBump( vec3 n, vec2 u, vec2 g ){ vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ); vec2 s0 = dFdx( u ), s1 = dFdy( u ); vec3 r0 = cross( q1, n ), r1 = cross( n, q0 ); vec3 T = r0 * s0.x + r1 * s1.x, B = r0 * s0.y + r1 * s1.y; float dt = max( dot( T, T ), dot( B, B ) ); return dt == 0.0 ? n : normalize( ( T * g.x + B * g.y ) * inversesqrt( dt ) + n ); }
// 肌の下で散った光：陰の境が赤くにじむ
vec3 kIrr( vec3 L, vec3 N, vec3 V, vec3 col ){ float nl = dot( N, L ); if ( kSS <= 0.0 ) return vec3( saturate( nl ) ) * col; vec3 w = vec3( 0.23, 0.09, 0.05 ) * kSS; float ng = dot( kNv, L ); vec3 d = vec3( mix( nl, ng, 0.55 ), mix( nl, ng, 0.22 ), mix( nl, ng, 0.10 ) ); vec3 r = saturate( ( d + w ) / ( 1.0 + w ) ); r = mix( r, r * r * ( 1.0 + w ), 0.35 ); return ( r + kThin * vec3( 0.75, 0.16, 0.06 ) * pow( saturate( dot( V, - normalize( L + N * 0.3 ) ) ), 2.0 ) ) * col; }
vec3 kHairS( vec3 L, vec3 V, vec3 N ){ vec3 H = normalize( L + V ); float a = dot( normalize( kHT + N * kHS.x ), H ), b = dot( normalize( kHT + N * kHS.y ), H ); float s1 = pow( sqrt( max( 0.0, 1.0 - a * a ) ), 190.0 ), s2 = pow( sqrt( max( 0.0, 1.0 - b * b ) ), 34.0 ); return ( vec3( 0.070 ) * s1 + vec3( 0.030, 0.023, 0.018 ) * s2 ) * kHS.z * smoothstep( -0.35, 0.35, dot( N, L ) ); }`;
const MAPF = `
 kP = floor( vT + 0.5 ); kRough = 0.9; kSS = 0.0; kThin = 0.0; kAO = 1.0; { vec4 a0 = kd( 51 ), a1 = kd( 52 ), a2 = kd( 53 ), a3 = kd( 54 ), a4 = kd( 55 ), f0 = kd( 64 ), f1 = kd( 65 ); vec3 col; vec3 wv = texture2D( tCl, vU * 9.0 ).rgb; vec4 cz = texture2D( tNz, vU * vec2( 1.7, 1.1 ) ), cy = texture2D( tNz, vU * vec2( 60.0, 5.0 ) ); float wl = ( 0.38 + 0.80 * dot( wv, vec3( 0.333 ) ) / 0.55 ) * ( 0.80 + 0.40 * cz.r ) * ( 0.90 + 0.20 * cy.g );
  if ( kP < 0.5 ) { kSS = 1.0; float cav; vec4 nz;
   #ifdef KHEAD
    vec2 bu = - vU - 1.0; bool bd = vU.x < -0.5; vec3 h0 = textureGrad( map, vU, dFdx( vU ), dFdy( vU ) ).rgb, b0 = textureGrad( tBody, bu, dFdx( bu ), dFdy( bu ) ).rgb; col = bd ? b0 : h0; cav = texture2D( tSkn, vU * ( bd ? vec2( 48.0 ) : vec2( 13.0, 24.0 ) ) ).b; nz = texture2D( tNz, vU * vec2( 2.6, 4.8 ) );
    float age = f1.x, hr = f0.x; vec4 n2 = texture2D( tNz, vU * vec2( 9.0, 17.0 ) );
    // 血色・唇・目の下
    col *= mix( vec3( 1.0 ), vec3( 1.10, 0.84, 0.80 ), vC.y * ( 0.35 + 0.35 * nz.r + 0.3 * a4.w ) );
    { vec3 lp = mix( kLum( col ), col, 0.62 ) * vec3( 0.98, 0.84, 0.82 ); lp = mix( lp, col * vec3( 1.0, 0.72, 0.70 ), f1.y ); col = mix( col, lp, vC.x ); }
    col *= mix( vec3( 1.0 ), vec3( 0.84, 0.76, 0.78 ), vD.z * ( 0.25 + 0.6 * age ) );
    // むら・しみ
    col *= 0.93 + 0.14 * nz.g; col *= mix( vec3( 1.0 ), vec3( 1.05, 0.95, 0.92 ), ( nz.b - 0.5 ) * 1.2 ); col *= mix( vec3( 1.0 ), vec3( 0.70, 0.58, 0.48 ), smoothstep( 0.66, 0.80, n2.r ) * smoothstep( 0.35, 0.7, nz.g ) * ( 0.10 + 0.55 * age + 0.2 * a4.w ) );
    { float pw = smoothstep( -30.0, 4.0, vS ) * ( bd ? 0.0 : 1.0 ); vec3 fa = textureLod( map, vec2( 0.5, 0.5 ), 5.0 ).rgb; col = mix( col, fa * ( 0.88 + 0.24 * nz.r ), pw * 0.65 ); }
    // 剃った頭とひげの青み
    float dots = smoothstep( 0.62, 0.36, cav ); float sh = hr > 0.5 && hr < 1.5 ? smoothstep( -4.0, 7.0, vS ) : 0.0; float bz = max( sh * 0.85, vC.w * f0.z ); col = mix( col, col * vec3( 0.66, 0.73, 0.80 ), bz * ( 0.42 + 0.5 * dots ) ); col = mix( col, vec3( 0.045, 0.036, 0.03 ), ( hr > 1.5 ? smoothstep( 3.0, 13.0, vS + ( texture2D( tEx, vec2( 0.5 + fract( vU.y * 9.0 ) * 0.5, vU.x * 3.0 ) ).r - 0.5 ) * 9.0 ) : 0.0 ) * 0.9 );
    // 眉：顔の座標に毛の絵を置く
    { vec2 e = vec2( ( abs( vR.x ) - 0.095 ) / 0.50, ( vR.y - uFace.x - 0.075 ) / 0.125 ); if ( e.x > 0.0 && e.x < 1.0 && e.y > 0.0 && e.y < 1.0 ) { float k = f0.y; vec2 tu = vec2( e.x * 0.25, 1.0 - ( k + 1.0 - e.y ) * 0.25 ); vec2 g0 = dFdx( vR ) * vec2( 0.5, 2.0 ), g1 = dFdy( vR ) * vec2( 0.5, 2.0 ); float d = textureGrad( tEx, tu, g0, g1 ).r; d = clamp( d * ( f0.y < 1.5 ? 2.0 : 1.9 ), 0.0, 0.92 ) * smoothstep( 0.0, 0.14, e.x + ( n2.r - 0.5 ) * 0.1 ); col = mix( col, mix( vec3( 0.032, 0.024, 0.018 ), vec3( 0.40, 0.35, 0.30 ), a3.w * 0.85 ), d * f1.z ); } }
    float ao = vD.w; col *= mix( vec3( 1.0 ), pow( vec3( ao ), vec3( 0.55, 0.85, 0.95 ) ), 0.75 ); kAO = ao; kThin = vD.y;
    kRough = mix( 0.54, 0.40, vC.z ) + ( cav - 0.5 ) * 0.25 + ( nz.r - 0.5 ) * 0.10; kRough = mix( kRough, 0.40, vC.x ); kRough = mix( kRough, 0.30, vD.x * smoothstep( 0.62, 0.35, ao ) ); kRough += sh * 0.05;
   #else
    col = texture2D( map, vU ).rgb; col *= mix( vec3( 1.0 ), textureLod( map, vec2( 0.5 ), 9.0 ).rgb / max( textureLod( map, vU, 4.0 ).rgb, vec3( 0.02 ) ), 0.95 ); cav = texture2D( tSkn, vU * 48.0 ).b; nz = texture2D( tNz, vU * 7.0 ); col *= 0.92 + 0.16 * nz.g; kRough = 0.55 + ( cav - 0.5 ) * 0.2;
   #endif
   col *= a2.w * ( 0.93 + 0.14 * cav );
   col = mix( col, dot( col, vec3( 0.3, 0.59, 0.11 ) ) * vec3( 1.36, 0.92, 0.74 ), 0.15 + 0.28 * f1.x );
   vec3 tan_ = col * vec3( 0.82, 0.72, 0.64 ); col = mix( col, tan_, a4.w ); }
  else if ( kP < 1.5 ) { col = kPat( a0.rgb, a3.rgb, a0.w, vU ); col = mix( kLum( col ) * vec3( 1.04, 1.0, 0.92 ), col, 0.76 ) * wl * 0.80; float fd = smoothstep( 0.45, 0.80, cz.b ); col = mix( col, kLum( col ) * vec3( 1.02, 1.0, 0.95 ) * 1.25 + 0.012, 0.30 * fd ); float ds = smoothstep( -0.95, -1.28, vU.y + ( cz.g - 0.5 ) * 0.25 ); col = mix( col, vec3( 0.17, 0.125, 0.08 ) * wl, ds * 0.40 ); }
  else if ( kP < 2.5 ) { col = kPat( a1.rgb, a1.rgb * 1.6, a1.w, vU ) * wl; }
  else if ( kP < 3.5 ) { col = mix( a2.rgb, a2.rgb * 0.62 + 0.05, kLine( vU.y * 30.0, 0.3 ) * 0.5 ) * wl; kRough = 0.75; }
  else if ( kP < 4.5 ) { vec2 g0 = dFdx( vU ), g1 = dFdy( vU ); vec2 su = vec2( 0.5 + fract( vU.x ) * 0.5, vU.y * 7.0 ); vec4 h = textureGrad( tEx, su, g0 * vec2( 0.5, 7.0 ), g1 * vec2( 0.5, 7.0 ) ); if ( vU.y < h.b * h.b * 0.009 + ( h.r - 0.5 ) * 0.005 - 0.001 ) discard; float gy = clamp( a3.w + ( h.b - 0.5 ) * a3.w * 1.6 * ( 1.0 - a3.w * 0.6 ), 0.0, 1.0 ); vec3 dk = mix( vec3( 0.012, 0.0095, 0.008 ), vec3( 0.032, 0.022, 0.016 ), h.b ); col = mix( dk, vec3( 0.36, 0.35, 0.33 ), gy ) * ( 0.45 + 1.1 * h.r ); kRough = 0.62; kAO = 0.55 + 0.45 * smoothstep( 0.0, 0.02, vU.y ) * h.r * 1.6; kHS = vec3( ( h.g - 0.5 ) * 0.5 + ( h.b - 0.5 ) * 0.22 - 0.04, ( h.b - 0.5 ) * 0.3 + 0.10, ( 0.35 + 0.9 * h.r ) * ( 1.0 + a3.w ) ); }
  #ifdef KHEAD
  else if ( kP < 5.5 ) { // 目：白目・虹彩・瞳。視線の向きで回す
    vec2 gz = kd( 63 ).zw; vec3 d = vec3( vU, sqrt( max( 0.0, 1.0 - dot( vU, vU ) ) ) ); gz.x -= vR.x * 0.03; vec3 g = vec3( sin( gz.x ) * cos( gz.y ), sin( gz.y ), cos( gz.x ) * cos( gz.y ) ); vec3 rx = normalize( vec3( g.z, 0.0, - g.x ) ), ry = cross( g, rx ); vec4 m0 = kd( 12 ), m1 = kd( 13 ), m2 = kd( 14 ); mat3 M = mat3( m0.x, m1.x, m2.x, m0.y, m1.y, m2.y, m0.z, m1.z, m2.z ); vec3 Vw = ( vec4( normalize( vViewPosition ), 0.0 ) * viewMatrix ).xyz; vec3 Vl = normalize( Vw * M );
    vec2 q = vec2( dot( d, rx ), dot( d, ry ) ) / 0.405; float fr = dot( d, g ) > 0.0 ? length( q ) : 9.0; float inn = smoothstep( 1.02, 0.90, fr ); vec2 qi = q - vec2( dot( Vl, rx ), dot( Vl, ry ) ) * 0.22 * inn * ( 1.0 - fr * fr * 0.8 ); float rr = length( qi ), an = atan( qi.y, qi.x );
    vec4 fb = textureLod( tEx, vec2( 0.5 + fract( an * 0.15915 * 2.0 ) * 0.5, rr * 0.12 ), 1.5 ); vec3 ir = mix( vec3( 0.030, 0.012, 0.005 ), vec3( 0.090, 0.040, 0.016 ), clamp( fb.r * 1.5 - 0.35, 0.0, 1.0 ) * smoothstep( 0.98, 0.55, rr ) ); ir *= 1.0 + 0.9 * smoothstep( 0.62, 0.40, rr ); ir *= mix( 1.0, 0.25, smoothstep( 0.74, 1.0, rr ) ); ir = mix( vec3( 0.0025 ), ir, smoothstep( 0.33, 0.39, rr ) );
    vec4 vn = texture2D( tNz, d.xy * 0.55 + vR.x * 0.2 ); float cor = smoothstep( 0.35, 0.95, abs( d.x ) ); vec3 wh = mix( vec3( 0.50, 0.47, 0.44 ), vec3( 0.44, 0.26, 0.22 ), cor * 0.75 ); wh = mix( wh, vec3( 0.50, 0.24, 0.20 ), smoothstep( 0.60, 0.72, vn.r ) * 0.35 * smoothstep( 1.1, 2.0, fr ) ); wh *= mix( vec3( 1.0 ), vec3( 0.95, 0.90, 0.76 ), f1.x );
    float lidA = 1.0 - 0.72 * smoothstep( -0.05, 0.34, d.y ) - 0.35 * smoothstep( -0.18, -0.45, d.y ); lidA *= 1.0 - 0.5 * cor; col = mix( wh, ir, inn ) * clamp( lidA, 0.08, 1.0 ); kAO = clamp( lidA, 0.12, 1.0 ); kRough = mix( 0.20, 0.085, inn );
    vec3 bn = d - g * dot( d, g ); kHT = normalize( ( viewMatrix * vec4( M * ( d + bn * 0.55 * smoothstep( 1.15, 0.5, fr ) ), 0.0 ) ).xyz ); }
  #endif
  else if ( kP < 6.5 ) { col = vec3( 0.52, 0.485, 0.41 ) * wl; }
  else if ( kP < 7.5 ) { col = mix( vec3( 0.36, 0.27, 0.13 ), texture2D( tSt, vU * 1.4 ).rgb * vec3( 1.0, 0.98, 0.72 ), 0.6 ); }
  else if ( kP < 8.5 ) { col = vec3( 0.20, 0.10, 0.04 ); kRough = 0.35; }
  else if ( kP < 9.5 ) { col = mix( kLum( a4.rgb ), a4.rgb, 0.8 ) * wl * 0.72; }
  else if ( kP < 11.5 ) { float e = texture2D( tEx, vec2( 0.25 + vU.x * 0.25, vU.y ) ).r; if ( e < ( vU.y < 0.44 ? 0.72 : 0.42 ) + ( f1.y < 0.3 ? 0.18 : 0.0 ) ) discard; col = mix( vec3( 0.012, 0.010, 0.009 ), vec3( 0.2 ), a3.w * 0.5 ); kRough = 0.7; }
  else if ( kP < 13.5 ) { float x = fract( vU.x + 0.5 ), e = smoothstep( 0.0, 0.10, x ) * smoothstep( 1.0, 0.90, x ); col = mix( vec3( 0.55, 0.50, 0.40 ), vec3( 0.012, 0.010, 0.012 ), f0.w ) * ( 0.35 + 0.65 * e ) * ( 0.30 + 0.40 * vU.y ); kRough = 0.25; }
  else { col = vec3( 0.13, 0.032, 0.028 ); kRough = 0.4; }
  diffuseColor.rgb = col; }`;
const NRMF = `#include <normal_fragment_begin>
 kNv = normal;
 if ( kP < 0.5 ) {
  #ifdef KHEAD
   bool bd = vU.x < -0.5; vec2 ds = bd ? vec2( 48.0 ) : vec2( 13.0, 24.0 ); vec2 mn = texture2D( tSkn, vU * ds ).xy * 2.0 - 1.0; vec2 g = - mn * mix( 0.62, 0.30, vC.x ) * ( 1.0 + kd( 65 ).x * 0.5 ); if ( ! bd ) { vec2 e = vec2( 1.6 / 896.0, 1.6 / 1664.0 ); vec2 a = dFdx( vU ), b = dFdy( vU ); float l0 = dot( textureGrad( map, vU, a, b ).rgb, vec3( 0.33 ) ), l1 = dot( textureGrad( map, vU + vec2( e.x, 0.0 ), a, b ).rgb, vec3( 0.33 ) ), l2 = dot( textureGrad( map, vU + vec2( 0.0, e.y ), a, b ).rgb, vec3( 0.33 ) ); g += clamp( vec2( l1 - l0, l2 - l0 ) * -( 4.0 + 5.0 * kd( 65 ).x ), -0.5, 0.5 ) * ( 1.0 - vD.x ) * ( 1.0 - vC.x * 0.7 ); } normal = kBump( normal, vU, g );
  #else
   vec2 mn = texture2D( tSkn, vU * 48.0 ).xy * 2.0 - 1.0; normal = kBump( normal, vU, - mn * 0.6 );
  #endif
 } else if ( kP == 4.0 ) { vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ); vec2 s0 = dFdx( vU ), s1 = dFdy( vU ); vec3 r0 = cross( q1, normal ), r1 = cross( normal, q0 ); vec3 B = r0 * s0.y + r1 * s1.y; kHT = normalize( B + 1e-9 ); vec3 A = cross( kHT, normal ); normal = normalize( normal + A * kHS.x * 0.9 ); }
 #ifdef KHEAD
 else if ( kP == 5.0 ) normal = kHT;
 #endif
 else if ( kP < 3.5 || kP == 6.0 || kP == 9.0 || kP == 7.0 ) { vec3 mn = texture2D( tClN, vU * 9.0 ).xyz * 2.0 - 1.0 + ( texture2D( tClN, vU * 1.1 ).xyz * 2.0 - 1.0 ) * vec3( 1.7, 1.7, 0.0 ); vec2 fw = vec2( 0.006, 0.0 ); vec2 wu = vU * vec2( 1.5, 0.62 ) + texture2D( tNz, vU * 0.9 ).rg * 0.10; float w0 = texture2D( tNz, wu ).r, wx = texture2D( tNz, wu + fw.xy ).r, wy = texture2D( tNz, wu + fw.yx ).r; normal = kBump( normal, vU, mn.xy * 0.72 - vec2( wx - w0, wy - w0 ) * 5.0 ); }`;
const BOUNCE = ` { // 日なたの地面からの照り返しと、肌・布のふちの柔らかい光、目に映る空
  vec3 kuw = ( vec4( normal, 0.0 ) * viewMatrix ).xyz, kvw = normalize( vViewPosition ); float kdy = clamp( uSunDirF.y * 2.2, 0.0, 1.0 ); vec3 bn = uSunColF * kdy * vec3( 1.0, 0.90, 0.76 ) * ( 0.055 + 0.075 * clamp( 0.45 - kuw.y * 0.75, 0.0, 1.0 ) ); reflectedLight.indirectDiffuse += bn * diffuseColor.rgb * ( kP < 0.5 ? 0.95 : 0.45 ) * mix( 1.0, kAO, 0.7 );
  float rm = pow( 1.0 - clamp( dot( normal, kvw ), 0.0, 1.0 ), 3.0 ); if ( kP < 0.5 ) reflectedLight.indirectDiffuse += vec3( 0.10, 0.045, 0.028 ) * rm * kAO * uSunColF * kdy * 0.3; else if ( kP < 3.5 || kP == 9.0 ) reflectedLight.indirectDiffuse += diffuseColor.rgb * rm * 0.35 * uSunColF * ( 0.1 + 0.5 * kdy );
  if ( kP == 5.0 ) { vec3 rr = ( vec4( reflect( - kvw, normal ), 0.0 ) * viewMatrix ).xyz; reflectedLight.directSpecular += mix( vec3( 0.55, 0.62, 0.70 ) * kdy, vec3( 0.30, 0.17, 0.07 ), uNight ) * smoothstep( 0.30, 0.46, rr.y ) * smoothstep( 0.80, 0.62, rr.y ) * kAO * 0.75; } }`;
const LPARS = () => { const src = THREE.ShaderChunk.lights_physical_pars_fragment; let t = src.replace(/reflectedLight\.directDiffuse\s*\+=\s*irradiance\s*\*\s*BRDF_Lambert\(\s*material\.diffuseColor\s*\)/, 'reflectedLight.directDiffuse += kIrr( directLight.direction, geometryNormal, geometryViewDir, directLight.color ) * mix( 1.0, kAO, 0.6 ) * BRDF_Lambert( material.diffuseColor ); if ( kP == 4.0 ) reflectedLight.directSpecular += directLight.color * kHairS( directLight.direction, geometryViewDir, kNv )').replace(/reflectedLight\.directSpecular\s*\+=\s*irradiance\s*\*/, 'reflectedLight.directSpecular += ( kP == 4.0 ? 0.25 : kP == 5.0 ? 1.0 : smoothstep( 0.2, 0.7, kAO ) ) * irradiance *'); if (t === src) console.warn('people: lights patch'); return t; };
function mats(data) {
  const cl = pbr('cloth'), st = texFile('straw_c.jpg'), ex = texFile('people_ex.png', false, false), skn = texFile('people_skn.png', true, false); const u = { tData: { value: data }, tEx: { value: ex }, tCl: { value: cl.c }, tClN: { value: cl.n }, tSt: { value: st }, tSkn: { value: skn }, tNz: { value: noiseTexture(256) }, tMor: { value: D.mtex }, uMR: { value: D.mrows }, uFace: { value: new THREE.Vector3(D.eyeY, D.mouth[1], 0) } }; const out = {};
  const mk = (map, body) => { const m = new THREE.MeshStandardMaterial({ map, roughness: 1, side: THREE.FrontSide }); if (body) m.defines = { ...m.defines, KHEAD: 1 }; return patch(m, body ? 'peopleH' : 'people', (sh) => { Object.assign(sh.uniforms, u, { tBody: { value: body || map } }); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VS).replace('#include <beginnormal_vertex>', 'kInit(); vec3 objectNormal = mat3( kSkin ) * ( dot( normal, normal ) < 0.02 ? vec3( 0.0, 1.0, 0.0 ) : normal );').replace('#include <begin_vertex>', POSV); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FS).replace('#include <lights_physical_pars_fragment>', LPARS()).replace('#include <map_fragment>', MAPF).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( kRough, 0.04, 1.0 );').replace('#include <normal_fragment_begin>', NRMF).replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.indirectDiffuse *= kP < 0.5 ? mix( vec3( 1.0 ), pow( vec3( kAO ), vec3( 0.7, 1.0, 1.1 ) ), 0.8 ) : vec3( kAO ); reflectedLight.indirectSpecular *= kP == 4.0 ? kAO * 0.7 : kP == 5.0 ? 0.35 + 0.65 * kAO : kAO * kAO;' + BOUNCE + ''); }); };
  for (const k of ['m', 'mm', 'mo', 'f', 'fm', 'fo']) { const b = texFile(`skin_${k}.jpg`, false); out[k] = mk(b); out['h' + k] = mk(texFile(`people_h${k}.jpg`, false), b); }
  out.depth = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), 'peopleD', (sh) => { Object.assign(sh.uniforms, u); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VS).replace('#include <begin_vertex>', POSV); }); return out;
}
const SKINOF = { m1: 'm', m2: 'm', m3: 'mm', m4: 'mm', m5: 'm', m6: 'mm', m7: 'm', mo1: 'mo', mo2: 'mo', mo3: 'mo', f1: 'f', f2: 'f', f3: 'fm', f4: 'f', f5: 'f', f6: 'fm', fo1: 'fo', fo2: 'fo', c1: 'm', c2: 'f', c3: 'm' };
const FEM = new Set(['woman', 'innkeeper', 'chaya', 'ama', 'farmwife', 'sankeiw']);
const hash = (n) => { n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };

// 顔立ち：鼻・口・目・頬・顎などの 18 の幅を、その人の番号から決める
function ident(h, fem, child, age) {
  const o = []; for (let i = 0; i < 18; i++) { const g = (h(40 + i) + h(70 + i) + h(100 + i)) * 2 - 3; o.push(Math.max(-1, Math.min(1, g * (child ? 0.35 : 0.5)))); }
  if (fem) { o[0] -= 0.25; o[13] -= 0.45; o[7] += 0.1; o[5] *= 0.6; o[16] += 0.2; } const a = Math.max(0, (age - 38) / 40); o[17] = o[17] * 0.4 + a * 0.9; o[12] -= a * 0.5; o[7] -= a * 0.3; o[10] *= 0.6; return o;
}
// 一人の見た目を決める
const TABI = new Set(['player', 'pilgrim', 'junrei', 'peddler']); // 足袋と脚絆の旅人
function look(o, i) {
  const kd = KINDS[o.kind] || KINDS.townsman, k = o.kind, fem = o.sex ? o.sex === 'f' : FEM.has(k), v = (o.variant ?? i * 7 + 3) | 0, h = (n) => hash(v * 31 + n), pick = (a, n) => a[Math.floor(h(n) * a.length)]; const age = o.age ?? (k === 'child' ? 7 + Math.floor(h(1) * 5) : kd.hair === 'bald' || k === 'oldman' ? 62 : 20 + Math.floor(h(1) * 34)); const child = age < 13;
  const head = kd.head || (child ? (fem ? 'c2' : pick(['c1', 'c3'], 2)) : fem ? (age > 58 ? pick(['fo1', 'fo2'], 2) : age > 40 ? pick(['f3', 'f6'], 2) : pick(['f1', 'f2', 'f4', 'f5'], 2)) : age > 60 ? pick(['mo1', 'mo2', 'mo3'], 2) : age > 42 ? pick(['m3', 'm4', 'm6'], 2) : pick(['m1', 'm2', 'm5', 'm7', 'm4', 'm6'], 2));
  const ci = Array.isArray(o.color) ? o.color : PAL[kd.pal[(o.color | 0) % kd.pal.length]]; const short = kd.skirt < 0.26, mid = kd.skirt < 0.40; const out = kd.hakama != null || k === 'samurai' ? 'hakama' : fem && !child && !mid ? 'kosode' : short ? 'mijika' : mid ? 'nora' : 'nagagi';
  const hair = kd.hair === 'bald' || kd.hat === 'tengai' ? null : child ? (fem ? 'onnaob' : 'kid') : fem ? (age > 58 ? 'onnaob' : 'onna') : kd.hair === 'long' ? 'long' : age > 60 ? 'thin' : 'mage';
  const lum = (ci[0] + ci[1] + ci[2]) / 3, white = lum > 0.6; const pat = kd.pat ?? (white || k === 'monk' || k === 'samurai' ? 0 : fem ? pick([0, 1, 2, 3, 4, 4], 5) : pick([0, 0, 1, 1, 2, 3, 5], 5)); const c2 = lum < 0.2 ? ci.map((c) => c * 1.7 + 0.07) : ci.map((c) => c * 0.45);
  const shade = 0.85 + h(8) * 0.35; const col = ci.map((c) => c * shade); const lc = LEGC[kd.leg] || SKIN; const parts = []; const add = (n, m, far = 60, sh = false, lo, lm) => parts.push({ n, m, far, sh, lo, lm: lm || m }); const sk = SKINOF[head];
  add('head_' + head, 'h' + sk, 14, true, 'headL_' + head, sk); if (hair) add('hair_' + hair, sk, 60, false); { const g = fem ? 'f' : 'm', a = out === 'mijika' || out === 'nora' ? 'arms' : 'hands'; add(`${a}_${g}`, sk, 3.6, true, `${a}L_${g}`); } add('out_' + out, sk, 15, true, 'outL_' + out);
  if (out !== 'hakama') { const g = fem ? 'f' : 'm'; if (out === 'nagagi' || out === 'kosode') add('calf_' + g, sk, 5, true, 'calfL_' + g); else if (kd.leg === 'skin') add((out === 'nora' ? 'shin_' : 'legs_') + g, sk, 6, true, 'legsL_' + g); else { add('momohiki', sk, 15, true, 'momohikiL'); if (!TABI.has(k)) add('calf_' + g, sk, 9, false, 'calfL_' + g); } } else add('calf_m', sk, 9, false, 'calfL_m');
  add('waraji', sk, 40); if (TABI.has(k) || k === 'hikyaku' || k === 'okage') { add('kyahan', sk, 42); if (TABI.has(k)) add('tabi', sk, 24); } const hat = { kasa: 'hat_kasa', tengai: 'hat_tengai', tenugui: h(9) < 0.5 || fem ? 'hat_tenugui' : 'hat_hachimaki', zukin: 'hat_zukin', eboshi: 'hat_eboshi', tokin: 'hat_tokin' }[kd.hat]; if (hat) add(hat, sk, 80, hat === 'hat_kasa' || hat === 'hat_tengai');
  const gray = Math.min(1, Math.max(0, (age - 46) / 28)); return { kd, parts, sc: (child ? 0.58 + age * 0.022 : (fem ? 0.915 : 0.965) * (0.97 + h(3) * 0.07) * (kd.sc < 0.96 && age > 55 ? 0.97 : 1)), hs: child ? 1.34 - age * 0.018 : 1, wide: child ? 0.94 : kd.w > 1 ? 1.05 : 0.96 + h(4) * 0.09, stoop: age > 58 ? 0.10 + h(6) * 0.16 : kd.stoop || 0,
    px: [...col, pat, ...(kd.hakama != null ? PAL[kd.hakama] : k === 'samurai' ? [0.16, 0.16, 0.18] : lc), kd.hakama != null || k === 'samurai' ? 1 : 0, ...PAL[kd.obi], (fem ? 0.98 : 0.84) + h(7) * 0.12, ...c2, gray, ...(white ? [0.6, 0.58, 0.52] : h(10) < 0.45 && !fem ? [0.03, 0.03, 0.035] : col.map((c) => c * 0.85)), ['fisher', 'kujira', 'farmer', 'ama', 'hikyaku', 'ferry', 'ikadashi', 'sumiyaki', 'mago'].includes(k) ? 0.8 : h(11) * 0.4,
      ...new Array(12).fill(0), ...ident(h, fem, child, age), 0, 0,
      hair === 'mage' || hair === 'kid' || k === 'monk' || (kd.hat === 'zukin' && hair !== 'thin') ? 1 : hair === 'onna' || hair === 'onnaob' || hair === 'long' ? 2 : 0, fem ? pick([3, 2, 3], 12) : pick([0, 1, 2, 0], 12), fem || child ? 0 : k === 'player' ? 0.35 : 0.3 + h(13) * 0.7, fem && age > 24 && h(14) < 0.75 ? 1 : 0, Math.min(1, Math.max(0, (age - 28) / 45)), fem ? 0.55 + h(15) * 0.3 : 0.1, fem ? 0.72 : child ? 0.5 : 0.75 + h(16) * 0.25, 0], hh: h };
}
// 持ち物・背の荷
function itemGeos() {
  const cyl = (a, b, h, s = 8) => { const g = new THREE.CylinderGeometry(a, b, h, s); return g; }; const T = (g, x, y, z) => g.translate(x, y, z); const stick = T(cyl(0.013, 0.016, 1, 7), 0, 0.5, 0);
  const oi = mergeG([T(new THREE.BoxGeometry(0.34, 0.44, 0.20), 0, 0, 0), T(new THREE.BoxGeometry(0.38, 0.03, 0.24), 0, 0.23, 0), T(new THREE.BoxGeometry(0.38, 0.03, 0.24), 0, -0.22, 0), T(cyl(0.012, 0.012, 0.62), 0.17, -0.06, -0.1), T(cyl(0.012, 0.012, 0.62), -0.17, -0.06, -0.1), T(cyl(0.05, 0.05, 0.42, 9).rotateZ(1.5708), 0, 0.30, 0)]);
  const pack = new THREE.SphereGeometry(0.2, 14, 9); { const p = pack.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, Math.sign(x) * Math.pow(Math.abs(x) / 0.2, 0.7) * 0.20, y * 0.85 + Math.sin(x * 30) * 0.006, z * 0.62); } pack.computeVertexNormals(); }
  const basket = mergeG([T(cyl(0.21, 0.15, 0.4, 14), 0, 0, 0), T(new THREE.TorusGeometry(0.21, 0.014, 6, 16).rotateX(1.5708), 0, 0.2, 0)]); const wood = mergeG(Array.from({ length: 11 }, (_, i) => T(cyl(0.032 + (i % 3) * 0.006, 0.036, 0.62, 7).rotateZ(1.5708), 0.01 * (i % 2), (i % 4) * 0.075 - 0.1 + (i > 7 ? 0.03 : 0), Math.floor(i / 4) * 0.08 - 0.08)));
  return { stick: [stick, 'beam'], oi: [oi, 'wood'], pack: [pack, 'cloth'], basket: [basket, 'straw'], wood: [wood, 'bark'], hoe: [mergeG([T(new THREE.BoxGeometry(0.11, 0.02, 0.24), 0, 0, 0.10)]), 'iron'], axe: [T(new THREE.BoxGeometry(0.03, 0.09, 0.17), 0, 0, 0.07), 'iron'], ladle: [T(cyl(0.05, 0.045, 0.09, 12), 0, 0, 0), 'wood'], oar: [T(new THREE.BoxGeometry(0.11, 0.55, 0.025), 0, 0, 0), 'wood'], sword: [mergeG([T(cyl(0.017, 0.014, 0.68, 8), 0, 0, 0), T(cyl(0.014, 0.016, 0.24, 8), 0, 0.47, 0), T(cyl(0.04, 0.04, 0.008, 12), 0, 0.345, 0)]), 'black'], broom: [T(new THREE.ConeGeometry(0.13, 0.42, 9, 1), 0, 0.12, 0), 'straw'] };
}
function mergeG(list) { let n = 0; const gs = list.map((g) => { const t = g.index ? g.toNonIndexed() : g; n += t.attributes.position.count; return t; }); const o = new THREE.BufferGeometry(); for (const [k, s] of [['position', 3], ['normal', 3], ['uv', 2]]) { const a = new Float32Array(n * s); let q = 0; for (const g of gs) { a.set(g.attributes[k].array, q); q += g.attributes[k].array.length; } o.setAttribute(k, new THREE.BufferAttribute(a, s)); } return o; }
let IM = null; const itemMats = () => IM || (IM = Object.fromEntries([['beam', 0x9a7a58], ['wood', 0xb89468], ['cloth', 0x3a4a3a], ['straw', 0xb4aa8c], ['bark', 0x9a8878], ['iron', 0x30302f], ['black', 0x15100e]].map(([k, c]) => { const t = k === 'iron' || k === 'black' ? null : pbr(k); return [k, new THREE.MeshStandardMaterial({ color: c, map: t && t.c, normalMap: t && t.n, roughness: k === 'black' ? 0.25 : k === 'iron' ? 0.5 : 0.9, metalness: k === 'iron' ? 0.6 : 0 })]; })));
function loc(out, px, py, pz, rx, ry, rz, sx = 1, sy = sx, sz = sx) { _e.set(rx, ry, rz, 'YXZ'); return out.compose(_p.set(px, py, pz), _q.setFromEuler(_e), _s.set(sx, sy, sz)); }

export class Crowd {
  constructor(scene, cap = 220) {
    this.cap = cap; this.free_ = []; for (let i = cap - 1; i >= 0; i--) this.free_.push(i); this.used = new Uint8Array(cap); this.sig = new Array(cap).fill(''); this.dirty = false; this.L = new Array(cap).fill(null); this.at = new Float32Array(cap * 4); this.face = new Array(cap).fill(null); this.scene = scene; this.on = !!D; if (!this.on) return;
    this.data = new Float32Array(W * cap * 4); this.tex = new THREE.DataTexture(this.data, W, cap, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true; this.M = mats(this.tex); this.parts = new Map(); this.items = {}; const G = itemGeos(), m = itemMats();
    for (const k in G) { const im = new THREE.InstancedMesh(G[k][0], m[G[k][1]], k === 'stick' ? cap : Math.min(cap, 80)); im.frustumCulled = false; im.castShadow = k !== 'ladle'; im.receiveShadow = true; im.count = 0; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.own = new Array(im.instanceMatrix.count).fill(-1); scene.add(im); this.items[k] = im; } this.held = new Array(cap).fill(null);
  }
  part(n, m) { const key = n + '|' + m; let p = this.parts.get(key); if (p) return p; const g0 = GEO[n], g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', g0.p); g.setAttribute('normal', g0.n); g.setAttribute('uv', g0.uv); g.setAttribute('aB', g0.b); g.setAttribute('aW', g0.w); g.setAttribute('aT', g0.t); if (g0.r && m[0] === 'h') { g.setAttribute('aR', g0.r); g.setAttribute('aC', g0.c); g.setAttribute('aD', g0.d); g.setAttribute('aS', g0.s); } g.setIndex(g0.i); const s = new THREE.InstancedBufferAttribute(new Float32Array(this.cap), 1); s.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iSlot', s); g.instanceCount = 0; const me = new THREE.Mesh(g, this.M[m]); me.customDepthMaterial = this.M.depth; me.frustumCulled = false; me.receiveShadow = true; me.visible = false; this.scene.add(me); p = { me, g, s, n: 0 }; this.parts.set(key, p); return p; }
  alloc() { const i = this.free_.pop(); if (i === undefined) return -1; this.used[i] = 1; this.sig[i] = ''; return i; }
  free(i) { if (i < 0 || !this.used[i]) return; this.used[i] = 0; this.free_.push(i); this.L[i] = null; if (this.on) this.held[i] = null; this.dirty = true; }
  // o = { x,y,z, yaw, kind, color, anim, t, scale, seat, age, sex, variant, talk, look }
  set(i, o) {
    if (i < 0 || !this.on) return; const sig = o.kind + '|' + (Array.isArray(o.color) ? o.color.join() : o.color | 0) + '|' + (o.age ?? '') + (o.sex ?? '') + (o.variant ?? ''); let L = this.L[i]; if (this.sig[i] !== sig || !L) { this.sig[i] = sig; L = this.L[i] = look(o, i); this.data.set(L.px, (i * W + 51) * 4); }
    (this.tk || (this.tk = []))[i] = !!o.talk; (this.md || (this.md = []))[i] = o.mood; let anim = o.anim || 'idle'; if (o.talk && anim === 'idle') anim = 'talk'; const sc = (o.scale || 1) * L.sc; const p = pose(anim, o.t || 0, { seat: o.seat != null ? o.seat / sc : undefined }); p.lean += L.stoop * (p.pitch ? 0 : 1); p.head -= L.stoop * 0.5; if (o.look) p.look = o.look; const it = L.kd.item; const hold = !['swim', 'sleep', 'eat', 'pray'].includes(anim);
    if (hold && (it === 'staff' || it === 'oar') && (anim === 'walk' || anim === 'idle')) { p.aR = 0.42 + (anim === 'walk' ? Math.sin(o.t) * 0.16 : 0); p.eR = 0.85; p.zR = 0.10; } else if (hold && it === 'pole' && (anim === 'walk' || anim === 'idle' || anim === 'run')) { p.aR = 0.75; p.eR = 2.0; p.iR = 0.1; } else if (hold && (it === 'hoe' || it === 'axe') && (anim === 'walk' || anim === 'idle')) { p.aR = 0.65; p.eR = 1.95; p.iR = 0.05; } else if (hold && it === 'ladle' && (anim === 'walk' || anim === 'idle')) { p.aR = 0.5; p.eR = 1.15; } else if (it === 'flute' && hold) { p.aL = p.aR = 0.65; p.eL = p.eR = 1.7; p.iL = p.iR = 0.5; }
    this.write(i, p, L, loc(_r, o.x, o.y + 0.03, o.z, 0, o.yaw || 0, 0, sc * L.wide, sc, sc * L.wide), anim); this.at[i * 4] = o.x; this.at[i * 4 + 1] = o.y; this.at[i * 4 + 2] = o.z; this.at[i * 4 + 3] = 1;
  }
  // 顔の動き：まばたき・視線・話す口・気持ち。o.talk と anim から決まる（o.mood で 'smile' 'sad' 'angry' も指定できる）
  expr(i, cx, cy, cz, dist) {
    const now = performance.now() / 1000, h = this.L[i].hh; const F = this.face[i] || (this.face[i] = { w: new Float32Array(12), nb: now + Math.random() * 3, b: -1, gx: 0, gy: 0, tx: 0, ty: 0, ng: 0, at: 0, last: now, ph: Math.random() * 9 }); const dt = Math.min(0.1, now - F.last); F.last = now; if (F.L !== this.L[i]) { F.L = this.L[i]; F.w.fill(0); }
    const a = this.an && this.an[i] || 'idle', talk = this.tk && this.tk[i], mood = this.md && this.md[i]; const T = _T; T.fill(0); const age = F.L.px[14 * 4]; const m = h(20);
    if (m < 0.45) { T[2] = 0.12 + m * 0.35; T[7] = 0.10; } else if (m > 0.8 && F.L.px[14 * 4 + 1] < 0.3) { T[4] = 0.14; }
    if (a === 'angry' || mood === 'angry') { T[4] = 1.0; T[8] = 0.55; T[7] = 0.35; T[2] = 0; T[1] = a === 'angry' ? 0.25 + 0.2 * Math.sin(now * 11) : 0; } else if (a === 'startle') { T[9] = 1; T[11] = 1; T[1] = 0.45; T[2] = 0; } else if (a === 'stagger') { T[3] = 0.8; T[7] = 0.7; T[1] = 0.3; } else if (a === 'wave' || a === 'tout' || mood === 'smile') { T[2] = 0.75; T[7] = 0.35; T[9] = 0.25; } else if (mood === 'sad') { T[3] = 0.9; T[6] = 0.7; T[2] = 0; } else if (a === 'work') { T[7] = 0.3; T[4] = 0.4; } if (a === 'eat') T[1] = 0.12 + 0.12 * Math.sin(now * 5);
    let quick = 0; if (talk) { const s = now * 1.0 + F.ph, ph = Math.max(0, Math.sin(s * 0.9) + 0.75) > 0.12 ? 1 : 0; const sy = Math.abs(Math.sin(s * 8.3) * 0.65 + Math.sin(s * 5.1 + 1) * 0.35), v = Math.sin(s * 3.7) * Math.sin(s * 2.3 + 2); T[1] = Math.max(T[1], ph * (0.06 + sy * 0.42)); T[5] = ph * Math.max(0, v) * 0.55; T[10] = ph * Math.max(0, -v) * 0.8; T[2] = Math.max(T[2] * 0.8, 0.12 * ph); T[9] += Math.max(0, Math.sin(s * 0.7)) * 0.35; quick = 1; }
    const shut = a === 'sleep' ? 1 : a === 'pray' ? 0.92 : a === 'bow' ? 0.45 : 0; for (let k = 1; k < 12; k++) F.w[k] += (T[k] - F.w[k]) * Math.min(1, dt * (k === 1 || k === 5 || k === 10 ? (quick ? 16 : 7) : 4));
    if (now > F.nb) { F.b = now; F.nb = now + 1.6 + Math.random() * Math.random() * 7; } const bt = now - F.b, bl = bt < 0.07 ? bt / 0.07 : bt < 0.10 ? 1 : bt < 0.26 ? 1 - (bt - 0.10) / 0.16 : 0;
    // 視線：近くの相手の目を見て、ときどき外す
    const q = (i * W + 12) * 4, d = this.data; const hx = d[q + 0] * 0 + d[q + 3], hy = d[q + 7], hz = d[q + 11]; const J = D.J[HEA]; const ex = d[q] * 0 + d[q + 1] * (J.y + 0.045) + d[q + 2] * 0.12 + hx, ey = d[q + 5] * (J.y + 0.045) + d[q + 6] * 0.12 + hy, ez = d[q + 9] * (J.y + 0.045) + d[q + 10] * 0.12 + hz; const vx = cx - ex, vy = cy - ey, vz = cz - ez; const lx = d[q] * vx + d[q + 4] * vy + d[q + 8] * vz, ly = d[q + 1] * vx + d[q + 5] * vy + d[q + 9] * vz, lz = d[q + 2] * vx + d[q + 6] * vy + d[q + 10] * vz; const yw = Math.atan2(lx, lz), pt = Math.atan2(ly, Math.hypot(lx, lz));
    const see = (dist < 5 || talk) && dist > 0.01 && Math.abs(yw) < 0.75 && Math.abs(pt) < 0.5; if (now > F.ng) { F.ng = now + 0.35 + Math.random() * 1.6; const off = see ? (Math.random() < 0.16 ? 1 : 0.10) : 1; F.tx = (Math.random() - 0.5) * 0.55 * off; F.ty = (Math.random() - 0.55) * 0.22 * off; } const down = a === 'work' || a === 'tend' || a === 'sweep' ? -0.3 : 0; const gx = (see ? yw : 0) + F.tx, gy = (see ? pt : down) + F.ty; const gk = Math.min(1, dt * 38); F.gx += (Math.max(-0.62, Math.min(0.62, gx)) - F.gx) * gk; F.gy += (Math.max(-0.45, Math.min(0.35, gy)) - F.gy) * gk;
    F.w[0] = Math.max(shut, bl, Math.max(0, -F.gy) * 0.75 + (age > 0.7 ? 0.06 : 0)); const o = (i * W + 56) * 4; for (let k = 0; k < 12; k++) d[o + k] = F.w[k]; d[o + 30] = F.gx; d[o + 31] = F.gy;
  }
  write(i, p, L, root, anim) {
    if (!this.an) this.an = []; this.an[i] = anim; solve(p, L.hs); const d = this.data; let q = i * W * 4; for (let b = 0; b < N; b++) { const e = _m.multiplyMatrices(root, BM[b]).elements; d[q++] = e[0]; d[q++] = e[4]; d[q++] = e[8]; d[q++] = e[12]; d[q++] = e[1]; d[q++] = e[5]; d[q++] = e[9]; d[q++] = e[13]; d[q++] = e[2]; d[q++] = e[6]; d[q++] = e[10]; d[q++] = e[14]; } this.dirty = true;
    const H = this.held[i] || (this.held[i] = {}); for (const k in H) delete H[k]; const kd = L.kd, put = (k, m) => { H[k + (H[k] ? '#2' : '')] = new THREE.Matrix4().multiplyMatrices(root, m); }; const che = (x, y, z, rx, ry, rz, s = 1) => new THREE.Matrix4().multiplyMatrices(BM[CHE], loc(_l, x, y, z, rx, ry, rz, s)); const cy = D.J[CHE].y;
    if (anim !== 'sleep') { if (kd.back === 'oi') put('oi', che(0, cy + 0.02, -0.27, 0.04, 0, 0)); else if (kd.back === 'pack') put('pack', che(0, cy + 0.04, -0.23, 0, 0, 0.25)); else if (kd.back === 'basket') put('basket', che(0, cy - 0.02, -0.30, 0, 0, 0)); else if (kd.back === 'wood') put('wood', che(0, cy + 0.06, -0.25, 0, 0, 0)); }
    if (kd.sword) for (const k of [0, 1]) { const m = new THREE.Matrix4().multiplyMatrices(BM[PEL], loc(_l, 0.175 - k * 0.04, D.J[PEL].y + 0.055 + k * 0.02, 0.0 + k * 0.05, 1.0 + k * 0.1, -0.3 - k * 0.15, 0, k ? 0.72 : 1)); put('sword', m); }
    const it = kd.item; if (!it || ['swim', 'sleep', 'eat', 'pray', 'sit', 'squat', 'tend'].includes(anim)) { if (anim === 'sweep') { const g = _v.copy(D.grip.R).applyMatrix4(BM[HR]).clone(); put('stick', loc(new THREE.Matrix4(), g.x + 0.1, 0.25, g.z + 0.42, -0.42, 0, 0.15, 0.9, 1.15, 0.9)); put('broom', loc(new THREE.Matrix4(), g.x + 0.12, 0.10, g.z + 0.47, -0.42, 0, 0.15)); } return; }
    const g = _v.copy(D.grip.R).applyMatrix4(BM[HR]).clone(); const M = () => new THREE.Matrix4(); const aim = (from, dir, len, th = 1) => { const m = M(); m.compose(from, qi().setFromUnitVectors(_w.set(0, 1, 0), dir.clone().normalize()), _s.set(th, len, th)); return m; };
    if (it === 'staff' || it === 'oar') { const b = new THREE.Vector3(g.x - 0.02, 0, g.z + 0.14), dir = g.clone().sub(b); put('stick', aim(b, dir, it === 'oar' ? 2.3 : 1.35, 1.25)); if (it === 'oar') { const e = b.clone().addScaledVector(dir.normalize(), 2.1); put('oar', loc(M(), e.x, e.y, e.z, 0, 0, 0)); } }
    else if (it === 'ladle') { const dir = new THREE.Vector3(0, 0.85, 0.5), b = g.clone().addScaledVector(dir.clone().normalize(), -0.12); put('stick', aim(b, dir, 0.55, 0.8)); const e = b.addScaledVector(dir.normalize(), 0.55); put('ladle', loc(M(), e.x, e.y, e.z, 0.5, 0, 0)); }
    else if (it === 'flute') { const f = _w.set(0, D.J[HEA].y + 0.02, 0.10).applyMatrix4(BM[HEA]).clone(); put('stick', aim(f, g.clone().sub(f), 0.54, 1.7)); }
    else if (it === 'pole') { const c = _w.set(-0.13, D.J[NEC].y - 0.015, 0).applyMatrix4(BM[CHE]).clone(); put('stick', loc(M(), c.x, c.y, c.z - 0.85, 1.5708, 0, 0, 1.7, 1.7, 1.7)); for (const s of [1, -1]) put('basket', loc(M(), c.x, c.y - 0.55, c.z + s * 0.78, 0, 0, 0, 0.9)); }
    else { const work = anim === 'work'; let b, dir; if (work) { const l = new THREE.Vector3().copy(D.grip.L).applyMatrix4(BM[HL]); dir = l.clone().sub(g); if (dir.length() < 0.08) dir.set(0, 0.2, 1); dir.x *= 0.3; b = g.clone().addScaledVector(dir.clone().normalize(), -0.12); } else { dir = new THREE.Vector3(0.05, 0.42, -1); b = g.clone().addScaledVector(dir.clone().normalize(), -0.22); } put('stick', aim(b, dir, 1.15, 1.35)); const e = b.clone().addScaledVector(dir.clone().normalize(), 1.1); const m = M(); m.lookAt(new THREE.Vector3(), dir, _w.set(0, 1, 0)); m.multiply(loc(_l, 0, 0, 0, work ? 1.5 : -1.2, 0, 0)); m.setPosition(e); put(it, m); }
  }
  update(camera) {
    if (!this.on) return; const cam = camera || Crowd.view; const cx = cam ? cam.position.x : 0, cy = cam ? cam.position.y : 0, cz = cam ? cam.position.z : 0; let fx = 0, fz = 0; if (cam) { cam.getWorldDirection(_w); fx = _w.x; fz = _w.z; }
    for (const p of this.parts.values()) p.n = 0; const cnt = {}; for (const k in this.items) cnt[k] = 0;
    for (let i = 0; i < this.cap; i++) { const L = this.L[i]; if (!this.used[i] || !L || !this.at[i * 4 + 3]) continue; const dx = this.at[i * 4] - cx, dz = this.at[i * 4 + 2] - cz, dist = cam && !this.near ? Math.hypot(dx, this.at[i * 4 + 1] - cy, dz) : 0; if (cam && !this.near && dist > 12 && dx * fx + dz * fz < -8) continue; if (dist > 130) continue; if (dist < 14) this.expr(i, cx, cy, cz, dist);
      for (const q of L.parts) { if (dist > q.far && !q.lo && q.far < 60) continue; const lo = dist > q.far && q.lo; const p = this.part(lo ? q.lo : q.n, lo ? q.lm : q.m); p.me.castShadow = q.sh; p.s.array[p.n++] = i; }
      if (dist < 70) { const H = this.held[i]; if (H) for (const k in H) { const n = k.replace('#2', ''), im = this.items[n]; if (cnt[n] < im.instanceMatrix.count) im.setMatrixAt(cnt[n]++, H[k]); } } }
    for (const p of this.parts.values()) { p.me.visible = p.n > 0; p.g.instanceCount = p.n; if (p.n) { p.s.clearUpdateRanges(); p.s.addUpdateRange(0, p.n); p.s.needsUpdate = true; } } for (const k in this.items) { const im = this.items[k]; im.count = cnt[k]; im.visible = cnt[k] > 0; im.instanceMatrix.needsUpdate = true; } this.tex.needsUpdate = true; this.dirty = false;
  }
  dispose() { if (!this.on) return; for (const p of this.parts.values()) { this.scene.remove(p.me); p.g.dispose(); } for (const k in this.items) this.scene.remove(this.items[k]); this.tex.dispose(); }
}
const _T = new Float32Array(12);
Crowd.view = null;

// ───────────── 主人公（藩の書役の若者）
export class Figure {
  constructor(opts = {}) {
    this.kind = opts.kind || 'player'; const g = this.group = new THREE.Group(); this.t = 0; this.staffLen = 1.42; this.hand = new THREE.Object3D(); this.handL = new THREE.Object3D(); this.chest = new THREE.Object3D(); g.add(this.hand, this.handL, this.chest); this._a = new THREE.Vector3(); this._b = new THREE.Vector3();
    const im = itemMats(); this.staff = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, this.staffLen, 9).translate(0, this.staffLen / 2, 0), im.beam); this.staff.castShadow = true; g.add(this.staff);
    const paper = new THREE.MeshBasicMaterial({ color: 0xffc070 }); this.lantern = new THREE.Group(); const lp = [[0.028, -0.30], [0.075, -0.27], [0.092, -0.20], [0.092, -0.14], [0.075, -0.07], [0.028, -0.04]].map((a) => new THREE.Vector2(...a)); this.lantern.add(new THREE.Mesh(new THREE.LatheGeometry(lp, 18), paper), new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.025, 12).translate(0, -0.035, 0), im.black), new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.025, 12).translate(0, -0.305, 0), im.black)); g.add(this.lantern); this.lantern.visible = false;
    this.c = null; const G = itemGeos(); const bag = new THREE.Mesh(G.pack[0], im.cloth); bag.position.set(0, -0.09, -0.19); bag.rotation.z = 0.35; bag.scale.set(1.05, 0.72, 0.7); bag.castShadow = true; this.chest.add(bag);
    if (GEO.hat_kasa) { const k = GEO.hat_kasa, q = new THREE.BufferGeometry(), p = new Float32Array(k.p.array.length); let my = 0; for (let i = 0; i < p.length; i++) p[i] = k.p.array[i] / 8000; for (let i = 1; i < p.length; i += 3) my += p[i] / (p.length / 3); for (let i = 1; i < p.length; i += 3) p[i] -= my; q.setAttribute('position', new THREE.BufferAttribute(p, 3)); q.setAttribute('normal', k.n); q.setAttribute('uv', k.uv); q.setIndex(k.i); this.kasa = new THREE.Mesh(q, im.straw); this.kasa.position.set(0, 0.10, -0.25); this.kasa.rotation.x = -1.42; this.kasa.scale.setScalar(0.92); this.kasa.castShadow = true; this.chest.add(this.kasa); }
  }
  update(dt, o = {}) {
    if (!D) return; if (!this.c) { let sc = this.group; while (sc.parent) sc = sc.parent; if (sc === this.group) return; this.c = new Crowd(sc, 1); this.c.near = true; this.i = this.c.alloc(); this.L = look({ kind: this.kind, color: 0, age: 24, sex: 'm', variant: 5 }, 0); this.c.at.fill(0); this.c.L[0] = this.L; this.c.data.set(this.L.px, 51 * 4); this.c.at[3] = 1; }
    const sp = o.speed || 0, anim = o.anim || (sp > 4.2 ? 'run' : sp > 0.25 ? (o.carry ? 'carry' : 'walk') : 'idle'); const mv = anim === 'walk' || anim === 'sneak' || anim === 'run' || anim === 'carry'; this.t += dt * (mv ? Math.max(0.6, sp) * (anim === 'run' ? 1.62 : 2.55) : anim === 'swim' ? 4 : 1);
    const p = pose(anim, this.t, { seat: 0.44 }); const walkStaff = !o.carry && !['swim', 'pray', 'sit', 'run'].includes(anim); if (o.carry) { p.aL = p.aR = 0.55; p.eL = p.eR = 1.05; p.iL = p.iR = 0.25; } else if (walkStaff) { p.aR = 0.38 + (anim === 'walk' ? Math.sin(this.t) * 0.17 : 0); p.eR = 0.95; p.zR = 0.12; } if (o.lantern && !o.carry) { p.aL = 0.5; p.eL = 1.05; p.zL = 0.14; }
    const k = o.strike01 || 0, hit = k > 0 && k < 1; if (hit) { const up = k < 0.32 ? k / 0.32 : 0, dn = k < 0.32 ? 0 : Math.min(1, (k - 0.32) / 0.2), bk = k > 0.7 ? (k - 0.7) / 0.3 : 0; p.aR = k < 0.32 ? 0.4 + up * 2.2 : 2.6 - dn * 1.7 - bk * 0.5; p.eR = k < 0.32 ? 0.95 + up * 0.6 : 1.55 - dn * 1.25 + bk * 0.65; p.twist += k < 0.32 ? -up * 0.45 : -0.45 + dn * 0.95 - bk * 0.5; p.lean += dn * 0.28 - bk * 0.28; p.lL = 0.35 * (up + dn - bk); p.lR = -0.3 * (up + dn - bk); p.kL = 0.35; }
    const s = this.L.sc, root = _r.makeScale(s, s, s); this.group.updateWorldMatrix(true, false); const w = new THREE.Matrix4().multiplyMatrices(this.group.matrixWorld, root); this.c.write(0, p, { ...this.L, kd: { } }, w, anim);
    const at = (ob, b, pt) => { _m.multiplyMatrices(root, BM[b]); ob.position.copy(pt).applyMatrix4(_m); ob.quaternion.copy(AQ[b]); }; at(this.hand, HR, D.grip.R); at(this.handL, HL, D.grip.L); at(this.chest, CHE, D.J[CHE]);
    for (const q of this.c.parts.values()) q.n = 0; if (this.group.visible) this.c.update(Crowd.view); else { for (const q of this.c.parts.values()) { q.me.visible = false; } }
    this.lantern.visible = !!o.lantern && !o.carry; this.lantern.position.copy(this.handL.position); const st = this.staff; st.visible = !(o.carry || ['swim', 'pray'].includes(anim)); if (!st.visible) return; const a = this.hand.position;
    if (hit) { const e = this._b.copy(D.J[FR]).applyMatrix4(_m.multiplyMatrices(root, BM[FR])); e.subVectors(a, e).normalize(); st.quaternion.setFromUnitVectors(UP, e); st.position.copy(a).addScaledVector(e, -0.28); } else if (anim === 'sit') { st.position.set(-0.32, 0, 0.3); st.rotation.set(0.1, 0, 0.08); } else if (anim === 'run') { const e = this._b.set(0.02, 0.25, 1).normalize(); st.quaternion.setFromUnitVectors(UP, e); st.position.copy(a).addScaledVector(e, -0.7); } else { const b = this._b.set(a.x - 0.03, 0, a.z + 0.16 + (anim === 'idle' ? 0 : Math.sin(this.t) * 0.08)); st.position.copy(b); st.quaternion.setFromUnitVectors(UP, this._a.subVectors(a, b).normalize()); }
  }
  staffTip(out) { this.group.updateWorldMatrix(true, true); return this.staff.localToWorld(out.set(0, this.staffLen, 0)); }
}
const UP = new THREE.Vector3(0, 1, 0);
