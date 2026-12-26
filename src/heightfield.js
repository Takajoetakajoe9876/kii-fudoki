// 地面の高さを決める関数。実測の標高格子に、細かな起伏・集落の地ならし・棚田・川・道を重ねる。
// 地形メッシュも、木や家の配置も、歩行の当たりも、すべてここを通る。
import { GW, GH, CELL, H_REAL_TO_GAME, WORLD_W, WORLD_D } from './config.js';

export let heights = null;       // Float32Array(GW*GH) ゲーム内の高さ（m）
const HASH = 32;                 // 線分の空間ハッシュの升目（m）
const HX = Math.ceil(WORLD_W / HASH) + 1, HZ = Math.ceil(WORLD_D / HASH) + 1;

// ── 標高画像の読み込み（R=上位 G=下位、値=(実標高+100)*20）
export async function loadHeights(url, onProgress) {
  const res = await fetch(url);
  const blob = await res.blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  heights = new Float32Array(GW * GH);
  const STRIP = 256;
  const cv = Object.assign(document.createElement('canvas'), { width: GW, height: STRIP });
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  for (let y0 = 0; y0 < GH; y0 += STRIP) {
    const hgt = Math.min(STRIP, GH - y0);
    ctx.clearRect(0, 0, GW, STRIP);
    ctx.drawImage(bmp, 0, y0, GW, hgt, 0, 0, GW, hgt);
    const d = ctx.getImageData(0, 0, GW, hgt).data;
    for (let i = 0, n = GW * hgt, o = y0 * GW; i < n; i++) {
      const real = (d[i * 4] * 256 + d[i * 4 + 1]) / 20 - 100;
      heights[o + i] = Math.max(-40, real * H_REAL_TO_GAME);
    }
    if (onProgress) onProgress((y0 + hgt) / GH);
    await new Promise((r) => setTimeout(r, 0));
  }
  bmp.close && bmp.close();
}
export function setHeightsForTest(arr) { heights = arr; }

// ── 格子の三次補間（Catmull-Rom）
export function baseH(x, z) {
  let gx = x / CELL, gz = z / CELL;
  if (gx < 1) gx = 1; else if (gx > GW - 3) gx = GW - 3;
  if (gz < 1) gz = 1; else if (gz > GH - 3) gz = GH - 3;
  const ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz;
  const a0 = ((-0.5 * fx + 1) * fx - 0.5) * fx, a1 = (1.5 * fx - 2.5) * fx * fx + 1, a2 = ((-1.5 * fx + 2) * fx + 0.5) * fx, a3 = (0.5 * fx - 0.5) * fx * fx;
  const b0 = ((-0.5 * fz + 1) * fz - 0.5) * fz, b1 = (1.5 * fz - 2.5) * fz * fz + 1, b2 = ((-1.5 * fz + 2) * fz + 0.5) * fz, b3 = (0.5 * fz - 0.5) * fz * fz;
  const H = heights; let o = (iz - 1) * GW + ix - 1;
  const r0 = H[o] * a0 + H[o + 1] * a1 + H[o + 2] * a2 + H[o + 3] * a3; o += GW;
  const r1 = H[o] * a0 + H[o + 1] * a1 + H[o + 2] * a2 + H[o + 3] * a3; o += GW;
  const r2 = H[o] * a0 + H[o + 1] * a1 + H[o + 2] * a2 + H[o + 3] * a3; o += GW;
  const r3 = H[o] * a0 + H[o + 1] * a1 + H[o + 2] * a2 + H[o + 3] * a3;
  return r0 * b0 + r1 * b1 + r2 * b2 + r3 * b3;
}

// ── 乱数と値ノイズ
export function hash2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}
export function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z); let fx = x - ix, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}
export function fbm(x, z, oct = 3) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, z * f); a *= 0.5; f *= 2.03; }
  return s;
}
export function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export const smooth = (a, b, x) => { let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };

// ── 地ならし（集落・社寺の敷地）と耕地
export const pads = [];          // {x,z,r,fall,h,k}
export const farms = [];         // {x,z,r,step}
const padGrid = new Map(), farmGrid = new Map();
const PG = 128;
function gridAdd(grid, o, reach) {
  const x0 = Math.floor((o.x - reach) / PG), x1 = Math.floor((o.x + reach) / PG), z0 = Math.floor((o.z - reach) / PG), z1 = Math.floor((o.z + reach) / PG);
  for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) { const k = gx + gz * 4096; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(o); }
}
export function addPad(p) { pads.push(p); gridAdd(padGrid, p, p.r + p.fall); }
export function addFarm(f) { farms.push(f); gridAdd(farmGrid, f, f.r * 1.25); }

// ── 線分（川・道）の空間ハッシュ
function makeSegStore() {
  return { n: 0, ax: [], az: [], bx: [], bz: [], ya: [], yb: [], wa: [], wb: [], id: [], grid: new Array(HX * HZ).fill(null) };
}
export const riverSegs = makeSegStore();
export const roadSegs = makeSegStore();
function addSeg(S, ax, az, bx, bz, ya, yb, wa, wb, id, reach) {
  const i = S.n++;
  S.ax.push(ax); S.az.push(az); S.bx.push(bx); S.bz.push(bz); S.ya.push(ya); S.yb.push(yb); S.wa.push(wa); S.wb.push(wb); S.id.push(id);
  const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach) / HASH)), x1 = Math.min(HX - 1, Math.floor((Math.max(ax, bx) + reach) / HASH));
  const z0 = Math.max(0, Math.floor((Math.min(az, bz) - reach) / HASH)), z1 = Math.min(HZ - 1, Math.floor((Math.max(az, bz) + reach) / HASH));
  for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) { const k = gx + gz * HX; (S.grid[k] || (S.grid[k] = [])).push(i); }
}
export const riverBank = (w) => 3 + w * 0.45;
export const riverDepth = (w) => Math.min(2.4, 0.55 + w * 0.055);
export function addRiver(pts, id) { // pts: 平らな配列 [x,z,w,y,...]
  for (let i = 0; i + 7 < pts.length; i += 4) {
    const w = Math.max(pts[i + 2], pts[i + 6]);
    addSeg(riverSegs, pts[i], pts[i + 1], pts[i + 4], pts[i + 5], pts[i + 3], pts[i + 7], pts[i + 2], pts[i + 6], id, w * 0.5 + riverBank(w) + 2);
  }
}
export function addRoad(pts, ys, width, id) { // pts: [x,z,...] ys: 各点の路面高
  for (let i = 0, j = 0; i + 3 < pts.length; i += 2, j++) addSeg(roadSegs, pts[i], pts[i + 1], pts[i + 2], pts[i + 3], ys[j], ys[j + 1], width, width, id, width * 0.5 + 5);
}

// いちばん近い線分。結果は near.d（距離）near.t（線分上の位置）near.i（番号、無ければ -1）
const near = { d: 1e9, t: 0, i: -1 };
function nearest(S, x, z) {
  near.d = 1e9; near.i = -1;
  const gx = Math.floor(x / HASH), gz = Math.floor(z / HASH);
  if (gx < 0 || gz < 0 || gx >= HX || gz >= HZ) return near;
  const l = S.grid[gx + gz * HX]; if (!l) return near;
  let bd = 1e18, bt = 0, bi = -1;
  for (let k = 0; k < l.length; k++) {
    const i = l[k]; const ax = S.ax[i], az = S.az[i]; const dx = S.bx[i] - ax, dz = S.bz[i] - az;
    let t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz + 1e-9); t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = ax + dx * t - x, pz = az + dz * t - z; const d = px * px + pz * pz;
    if (d < bd) { bd = d; bt = t; bi = i; }
  }
  if (bi >= 0) { near.d = Math.sqrt(bd); near.t = bt; near.i = bi; }
  return near;
}

// ── 総合。結果は S に入る（使い回すので、すぐ読み取ること）
export const S = { h: 0, gravel: 0, farm: 0, town: 0, road: 0, roadD: 1e9, roadId: -1, riverD: 1e9, riverW: 0, water: -1e9, riverId: -1, paddy: 0, roadHw: 0 };
export function sample(x, z, noRoad = false) {
  let h = baseH(x, z);
  S.gravel = 0; S.farm = 0; S.town = 0; S.road = 0; S.roadD = 1e9; S.roadId = -1; S.riverD = 1e9; S.riverW = 0; S.water = -1e9; S.riverId = -1; S.paddy = 0;
  // 集落の地ならし
  let padW = 0;
  const pl = padGrid.get(Math.floor(x / PG) + Math.floor(z / PG) * 4096);
  if (pl) for (let i = 0; i < pl.length; i++) {
    const p = pl[i]; const d = Math.hypot(x - p.x, z - p.z); if (d >= p.r + p.fall) continue;
    const w = (1 - smooth(p.r, p.r + p.fall, d));
    h += (p.h - h) * w * p.k; if (w > padW) padW = w;
  }
  S.town = padW;
  // 細かな起伏（海辺と敷地では弱める）
  const land = h < 0.4 ? 0 : h > 3 ? 1 : (h - 0.4) / 2.6;
  if (land > 0) {
    const n = vnoise(x * 0.021 + 7.1, z * 0.021 + 3.3) * 1.9 + vnoise(x * 0.063, z * 0.063) * 0.75 + vnoise(x * 0.19, z * 0.19) * 0.28 - 1.46;
    h += n * land * (1 - padW * 0.85);
  }
  // 耕地：等高線に沿った段（棚田）
  const fl = farmGrid.get(Math.floor(x / PG) + Math.floor(z / PG) * 4096);
  if (fl && h > 1.0) {
    let fw = 0, step = 1.1;
    for (let i = 0; i < fl.length; i++) {
      const f = fl[i]; const d = Math.hypot(x - f.x, z - f.z);
      const edge = f.r * (0.8 + 0.4 * vnoise(x * 0.012 + f.x, z * 0.012 + f.z));
      const w = 1 - smooth(edge * 0.82, edge, d); if (w > fw) { fw = w; step = f.step; }
    }
    fw *= 1 - padW;
    if (fw > 0.01) {
      const t = h / step, fl0 = Math.floor(t), fr = t - fl0;
      const ht = (fl0 + smooth(0.78, 1.0, fr)) * step;
      h += (ht - h) * fw;
      S.farm = fw; S.paddy = fr < 0.74 ? fw : 0;
    }
  }
  // 川
  const rn = nearest(riverSegs, x, z);
  if (rn.i >= 0) {
    const i = rn.i, t = rn.t; const w = riverSegs.wa[i] + (riverSegs.wb[i] - riverSegs.wa[i]) * t; const ws = riverSegs.ya[i] + (riverSegs.yb[i] - riverSegs.ya[i]) * t;
    const hw = w * 0.5, bank = riverBank(w), d = rn.d;
    if (d < hw + bank) {
      const dep = riverDepth(w);
      S.riverD = d; S.riverW = w; S.riverId = riverSegs.id[i];
      if (d < hw) {
        const q = d / hw; h = Math.min(h, ws - dep * (1 - q * q * 0.75)); S.water = ws; S.gravel = 1; S.farm = 0; S.paddy = 0;
      } else {
        const q = (d - hw) / bank; const sq = q * q * (3 - 2 * q);
        const edge = ws - dep * 0.25 + q * (dep * 0.25 + 0.5);
        h = edge + (Math.max(h, ws + 0.5) - edge) * sq;
        S.gravel = 1 - sq; if (q < 0.25) S.water = ws; S.farm *= sq; S.paddy *= sq; S.town *= sq;
      }
    }
  }
  // 道
  if (!noRoad) {
    const dn = nearest(roadSegs, x, z);
    if (dn.i >= 0) {
      const i = dn.i; const hw = roadSegs.wa[i] * 0.5 + 0.7; const d = dn.d;
      S.roadD = d; S.roadHw = hw; S.roadId = roadSegs.id[i];
      if (d < hw + 4 && !(S.riverD < S.riverW * 0.5 + 0.5)) {
        const ry = roadSegs.ya[i] + (roadSegs.yb[i] - roadSegs.ya[i]) * dn.t;
        const w = 1 - smooth(hw, hw + 4, d);
        h += (ry - h) * w; S.road = w; S.farm *= 1 - w; S.paddy *= 1 - w;
      }
    }
  }
  S.h = h;
  return h;
}
export function heightAt(x, z) { return sample(x, z); }
export function slopeAt(x, z, e = 1.5) {
  const hx = sample(x + e, z) - sample(x - e, z), hz = sample(x, z + e) - sample(x, z - e);
  return Math.hypot(hx, hz) / (2 * e);
}
export function normalAt(x, z, out, e = 1.2) {
  const hx = sample(x + e, z) - sample(x - e, z), hz = sample(x, z + e) - sample(x, z - e);
  const l = Math.hypot(hx, 2 * e, hz); out.x = -hx / l; out.y = 2 * e / l; out.z = -hz / l; return out;
}
// 木の生えやすさ 0..1（地形メッシュの色と、木の配置で同じ値を使う）
export function forestAt(x, z, s = S) {
  if (s.h < 1.2 || s.road > 0.2 || s.gravel > 0.3) return 0;
  let f = 0.58 + 0.9 * vnoise(x * 0.004 + 11, z * 0.004 + 5) + 0.3 * vnoise(x * 0.02, z * 0.02) - 0.25;
  f *= 1 - s.town; f *= 1 - s.farm;
  if (s.h < 2.5) f *= (s.h - 1.2) / 1.3;
  if (f > 0 && OPEN.length) f *= 1 - openAt(x, z);
  return f < 0 ? 0 : f > 1 ? 1 : f;
}
// 見晴らしのために木を払ってある所。[x1, z1, x2, z2, 半径, 家も建てないなら 1]
export const OPEN = [
  [8008, 2117, 7937, 2119, 32, 1], // takatori
  [14478, 657, 14506, 591, 32, 1], // matsusaka
  [17566, 1710, 17617, 1660, 32, 1], // toba
  [3906, 1882, 3841, 1912, 32, 1], // kishiwada
  [3961, 10036, 4010, 10089, 32, 1], // tanabe
  [15482, 1526, 15548, 1556, 32, 1], // tamaru
  [5879, 4669, 5900, 4724, 15, 1], // garan
  [8640, 10608, 8706, 10611, 13, 1], // nachifall
  [8652, 8204, 8613, 8232, 13, 1], // doro
  [9217, 8479, 9217, 8479, 165], // maruyama
  [4420, 6016, 4420, 6016, 150], // aragijima
  [10698, 4938, 10698, 4938, 60], // odai
  [9144, 4188, 9144, 4188, 38], // sanjo
  [7470, 8076, 7470, 8076, 38], // hatenashi
];
export function openAt(x, z, built = false) { let k = 0; for (const o of OPEN) { if (built && !o[5]) continue; const dx = o[2] - o[0], dz = o[3] - o[1], l = dx * dx + dz * dz, px = x - o[0], pz = z - o[1]; if (Math.abs(px) > 700 || Math.abs(pz) > 700) continue; const t = l ? Math.max(0, Math.min(1, (px * dx + pz * dz) / l)) : 0, d = Math.hypot(px - dx * t, pz - dz * t); k = Math.max(k, Math.min(1, Math.max(0, (o[4] - d) / 6))); } return k; }

// 社寺の境内：森の木を生やさず、草を抑える四角い区画（真ん中の x,z と向き、半幅、半奥行）
export const PRECINCTS = [];
export function addPrecinct(x, z, rot, w, d) { if (PRECINCTS.some((p) => Math.abs(p.x - x) + Math.abs(p.z - z) < 1)) return; PRECINCTS.push({ x, z, c: Math.cos(rot), s: Math.sin(rot), w: w / 2, d: d / 2, r: Math.hypot(w, d) / 2 }); }
export function inPrecinct(x, z, m = 0) { for (const p of PRECINCTS) { const dx = x - p.x, dz = z - p.z; if (Math.abs(dx) > p.r + m || Math.abs(dz) > p.r + m) continue; if (Math.abs(dx * p.c - dz * p.s) < p.w + m && Math.abs(dx * p.s + dz * p.c) < p.d + m) return true; } return false; }
