// 集落と道ばたの工作物を、近づいたときに建て、離れたら片づける。
// 町割りは街道から決まる：道の両側に間口を並べ、中心は商い、外れは農家、高みに社寺や城。
import * as THREE from '../lib/three.module.min.js';
import * as HF from './heightfield.js';
import { world } from './world.js';
import { Builder, initKit, signMat } from './kit.js';
import { ST, SHOPS } from './structures.js';
import { HERITAGE } from './heritage.js';
import { makeLandmarks, castleKeep, okaguchi, setDetail } from './landmarks.js';
import { addSet, removeSet } from './collide.js';
import { rng } from './gfx.js';
import * as LORE from './lore.js';

const KEN = 1.82;
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const KANJI = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
export function kanjiNum(n) { if (n >= 100) return (n >= 200 ? KANJI[Math.floor(n / 100)] : '') + '百' + (n % 100 ? kanjiNum(n % 100) : ''); if (n >= 10) return (n >= 20 ? KANJI[Math.floor(n / 10)] : '') + '十' + (n % 10 ? KANJI[n % 10] : ''); return KANJI[n]; }

// その土地らしい商い
const SHOP_PREF = {
  wakayama: ['momen', 'kome', 'sake', 'ryogae', 'kusuri', 'sakana', 'mikan', 'kami', 'abura'], yuasa: ['shoyu', 'shoyu', 'miso', 'sakana', 'kome'], kuroe: ['shikki', 'shikki', 'shikki'], itoga: ['mikan', 'mikan'],
  minabe: ['ume', 'ume', 'sakana'], inami: ['katsuo', 'katsuo', 'sakana'], tanabe: ['sumi', 'ume', 'sakana', 'kome', 'kasa', 'sake'], taiji: ['kujira', 'kujira', 'sakana'], koza: ['kujira', 'sakana', 'sumi'],
  shingu: ['sumi', 'toiya', 'sake', 'kome', 'kasa', 'sakana'], owase: ['sakana', 'toiya', 'sumi', 'kasa'], matsusaka: ['momen', 'momen', 'ryogae', 'kusuri', 'sake', 'kome', 'cha', 'abura'], udamatsuyama: ['kusuri', 'kuzu', 'kusuri'],
  dorogawa: ['darani', 'darani', 'kasa'], yoshino: ['kuzu', 'mochi', 'kasa', 'kusuri'], niu: ['oshiroi', 'oshiroi'], geku: ['ofuda', 'mochi', 'kasa', 'meshi', 'tabako', 'kusuri', 'ofuda'], furuichi: ['meshi', 'sake', 'mochi', 'tabako'], naiku: ['mochi', 'ofuda', 'meshi'],
  tamaru: ['kasa', 'kasa', 'mochi', 'meshi'], hashimoto: ['toiya', 'kome', 'sake', 'abura'], gojo: ['toiya', 'kome', 'sake', 'kusuri'], koyasan: ['ofuda', 'kasa', 'mochi'], hongu: ['kasa', 'mochi', 'meshi', 'ofuda'], nachi: ['mochi', 'kasa', 'ofuda'],
};
const SHOP_BY_TYPE = { castle: ['kome', 'sake', 'momen', 'sakana', 'yaoya', 'aramono', 'kusuri', 'tabako', 'miso', 'abura'], post: ['meshi', 'kasa', 'mochi', 'udon', 'aramono', 'sake', 'tabako'], port: ['sakana', 'sakana', 'aramono', 'kome', 'sake'], monzen: ['mochi', 'kasa', 'ofuda', 'meshi', 'udon', 'tabako'], onsen: ['meshi', 'mochi', 'sake', 'kasa'], village: ['aramono', 'kome'] };
const INN_NAMES = ['松屋', '桔梗屋', '扇屋', '角屋', '大和屋', '柏屋', '亀屋', '油屋', '井筒屋', '鍵屋', '伊勢屋', '紀伊国屋'];
const STYLE = (p) => (p.reg === 'ise' ? 'shinmei' : (p.reg === 'oku' || p.reg === 'kuchi') ? 'kumano' : 'plain');
const TENSHU = { wakayama: { tiers: 3, s: 1.15, base: 7 }, shingu: { tiers: 3, s: 0.7, base: 5 }, toba: { tiers: 3, s: 0.75, base: 5 }, takatori: { tiers: 3, s: 0.8, base: 6 } };

class Ctx {
  constructor(place, seed) {
    this.place = place; this.r = rng(seed); this.b = new Builder(place.x, place.y, place.z); this.lots = []; this.spots = [];
    this.cx = place.x; this.cz = place.z; this.R = place.R;
  }
  h(x, z) { return HF.sample(x, z); }
  free(x, z, rad) { if (HF.openAt(x, z, true) > 0.3) return false;
    for (const l of this.lots) { const dx = x - l.x, dz = z - l.z; if (Math.hypot(dx, dz) >= rad + l.r) continue; if (!l.hw) return false; const lx = Math.abs(dx * l.c - dz * l.s) - l.hw, lz = Math.abs(dx * l.s + dz * l.c) - l.hd; if (Math.hypot(Math.max(lx, 0), Math.max(lz, 0)) < rad) return false; }
    return true;
  }
  // 向きのある矩形どうしの重なり（分離軸）
  freeRect(x, z, rot, w, d) {
    const A = { x, z, hw: w / 2, hd: d / 2, c: Math.cos(rot), s: Math.sin(rot) }; const ra = Math.hypot(w, d) / 2;
    for (const l of this.lots) {
      const dx = l.x - x, dz = l.z - z; if (Math.hypot(dx, dz) >= ra + l.r) continue;
      const B = l.hw ? l : { hw: l.r * 0.8, hd: l.r * 0.8, c: 1, s: 0 }; let sep = false;
      for (const [ux, uz] of [[A.c, -A.s], [A.s, A.c], [B.c, -B.s], [B.s, B.c]]) {
        const pa = A.hw * Math.abs(ux * A.c - uz * A.s) + A.hd * Math.abs(ux * A.s + uz * A.c), pb = B.hw * Math.abs(ux * B.c - uz * B.s) + B.hd * Math.abs(ux * B.s + uz * B.c);
        if (Math.abs(dx * ux + dz * uz) > pa + pb) { sep = true; break; }
      }
      if (!sep) return false;
    }
    return true;
  }
  // 建物の床いっぱいが、どの街道にもかからないか
  offRoad(x, z, rot, w, d) {
    const c = Math.cos(rot), s = Math.sin(rot), nx = Math.ceil(w / 2.2), nz = Math.ceil(d / 2.2);
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const lx = (i / nx - 0.5) * w, lz = (j / nz - 0.5) * d; HF.sample(x + lx * c + lz * s, z - lx * s + lz * c); if (HF.S.roadD < 1.7) return false; }
    return true;
  }
  claimRect(x, z, rot, w, d) { this.lots.push({ x, z, r: Math.hypot(w, d) / 2, hw: w / 2, hd: d / 2, c: Math.cos(rot), s: Math.sin(rot) }); }
  // 建てられる場所か（水・急斜面・道の上を避ける）
  ok(x, z, rad, onRoadOk = false) { if (HF.openAt(x, z, true) > 0.3) return false;
    const h = HF.sample(x, z); const S = HF.S;
    if (h < 1.35 || S.riverD < S.riverW * 0.5 + rad * 0.8 + 1.5) return false;
    if (!onRoadOk && S.roadD < rad * 0.95 + 0.6) return false;
    const e = Math.max(2, rad); const dh = Math.max(Math.abs(HF.sample(x + e, z) - HF.sample(x - e, z)), Math.abs(HF.sample(x, z + e) - HF.sample(x, z - e)));
    if (dh > e * 1.1) return false;
    return onRoadOk === 'nofree' ? true : this.free(x, z, rad);
  }
  // 世界座標に局所座標系を置いて fn を呼ぶ
  at(x, z, rot, fn, yOff = 0) { const y = HF.sample(x, z); const b = this.b; b.push(x - b.f.x, y - b.f.y + yOff, z - b.f.z, rot - b.f.r); fn(b, this.r); b.pop(); return y; }
  claim(x, z, r) { this.lots.push({ x, z, r }); }
  put(x, z, rot, rad, fn, yOff = 0) { if (!this.ok(x, z, rad)) return false; this.claim(x, z, rad); this.at(x, z, rot, fn, yOff); return true; }
  // 地面に沿わせた帯（参道・横町）
  strip(mat, pts, width) {
    const b = this.b;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1]; let dx = bx - ax, dz = bz - az; const l = Math.hypot(dx, dz) || 1; const nx = -dz / l * width / 2, nz = dx / l * width / 2;
      const P = (x, z) => [x - b.f.x, HF.sample(x, z) + 0.07 - b.f.y, z - b.f.z];
      b.quad(mat, P(ax - nx, az - nz), P(ax + nx, az + nz), P(bx + nx, bz + nz), P(bx - nx, bz - nz));
    }
  }
}
const rel = (c, lx, lz) => [c.x + lx * Math.cos(c.rot) + lz * Math.sin(c.rot), c.z - lx * Math.sin(c.rot) + lz * Math.cos(c.rot)];
const faceRot = (fx, fz) => Math.atan2(-fx, -fz); // 正面（-z）を (fx,fz) へ向ける回転

// 敷地を通る街道の区間
function streetsOf(place) {
  const out = [];
  for (const rt of world.routes) {
    let run = null;
    for (let i = 0; i < rt.n; i++) {
      const inside = Math.hypot(rt.p[i * 2] - place.x, rt.p[i * 2 + 1] - place.z) < place.R * 1.02;
      if (inside) { if (!run) run = { route: rt, pts: [], width: rt.width }; run.pts.push([rt.p[i * 2], rt.p[i * 2 + 1]]); } else if (run) { if (run.pts.length > 3) out.push(run); run = null; }
    }
    if (run && run.pts.length > 3) out.push(run);
  }
  return out;
}
function offsetLine(pts, off) {
  const out = [];
  for (let i = 0; i < pts.length; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; out.push([pts[i][0] - dz / l * off, pts[i][1] + dx / l * off]); }
  return out;
}
function uphill(place, frac = 0.55) { // まわりでいちばん高い向き
  let best = 0, bh = -1e9;
  for (let a = 0; a < 16; a++) { const an = a / 16 * 6.283; const h = HF.sample(place.x + Math.cos(an) * place.R * frac, place.z + Math.sin(an) * place.R * frac); if (h > bh && HF.S.riverD > 20) { bh = h; best = an; } }
  return best;
}
function shoreOf(place) { // いちばん近い海辺（x,z と海へ向かう向き）
  let best = null;
  for (let a = 0; a < 24; a++) { const an = a / 24 * 6.283; for (let d = 6; d < place.R * 1.5; d += 4) { const x = place.x + Math.cos(an) * d, z = place.z + Math.sin(an) * d; if (HF.baseH(x, z) < 0.25) { if (!best || d < best.d) best = { d, x, z, dx: Math.cos(an), dz: Math.sin(an) }; break; } } }
  return best;
}
function riverOf(place, R = place.R * 1.5) {
  let best = null;
  for (let a = 0; a < 24; a++) { const an = a / 24 * 6.283; for (let d = 6; d < R; d += 4) { const x = place.x + Math.cos(an) * d, z = place.z + Math.sin(an) * d; HF.sample(x, z); if (HF.S.riverD < HF.S.riverW * 0.5 + 3 && HF.S.riverW > 8) { if (!best || d < best.d) best = { d, x, z, dx: Math.cos(an), dz: Math.sin(an), w: HF.S.riverW }; break; } } }
  return best;
}

// 実際に水へ入る所（地ならしした浜の先）
function seaOf(place) { let best = null; for (let a = 0; a < 24; a++) { const an = a / 24 * 6.283; for (let d = 6; d < 170; d += 3) { const x = place.x + Math.cos(an) * d, z = place.z + Math.sin(an) * d; if (HF.sample(x, z) < -0.3 && HF.S.water < -1e8) { if ((!best || d < best.d) && HF.sample(x + Math.cos(an) * 30, z + Math.sin(an) * 30) < -0.4) best = { d, x, z, dx: Math.cos(an), dz: Math.sin(an) }; break; } } } return best || shoreOf(place); }
// 境内がそっくり収まる所を探す（川・海・急な斜面・街道を避けて、いちばん近い場所へ）
function siteFor(c, w, zf, zb, wall = false) {
  let best = null;
  const cost = (q) => { let k = 0, lo = 1e9, hi = -1e9; for (let i = -2; i <= 2; i++) for (let j = 0; j <= 5; j++) { const [x, z] = rel(q, i / 4 * w, zf + (zb - zf) * j / 5); const h = HF.sample(x, z), S = HF.S; if (h < 1.4) k += 30; if (S.riverD < S.riverW * 0.5 + 6) k += 30; if (S.roadD < 5.5) k += j > 1 || wall ? 14 : 0; if (h < lo) lo = h; if (h > hi) hi = h; } return k + Math.max(0, hi - lo - 1.5) * 2.5; };
  const base = cost(c); if (base < 4) return;
  for (let d = 0; d <= 130; d += 13) for (let a = 0; a < (d ? 12 : 1); a++) for (let t = 0; t < 4; t++) { const q = { x: c.x + Math.cos(a * 0.5236) * d, z: c.z + Math.sin(a * 0.5236) * d, rot: c.rot + [0, 1.57, -1.57, 3.14][t] }; const k = cost(q) + d * 0.14 + (t ? 2 : 0); if (!best || k < best.k) best = { k, q }; }
  if (best.k < base) Object.assign(c, best.q);
}

// ───────────── 社寺の境内
function shrineComplex(ctx, c, style, s = 1, o = {}) {
  siteFor(c, Math.max(20, (o.honden || 1) * 6.6 + 6) * s, -34 * s, 16 * s);
  const P = (lx, lz) => rel(c, lx, lz); const rot = c.rot;
  ctx.claim(c.x, c.z, 24 * s);
  const tz = -30 * s; const [tx, tzw] = P(0, tz);
  ctx.at(tx, tzw, rot, (b, r) => ST.torii(b, r, { s: 1.25 * s, style: style === 'kumano' ? 'myojin' : style === 'shinmei' ? 'shinmei' : 'stone', rope: style !== 'shinmei' }));
  const sando = []; for (let z = tz - 6; z <= -7 * s; z += 3) sando.push(P(0, z)); ctx.strip('laneStone', sando, 2.6 * s);
  for (let z = tz + 5; z < -9 * s; z += 6) for (const sx of [-1, 1]) { const [x, zz] = P(sx * 2.4 * s, z); ctx.at(x, zz, rot, (b, r) => ST.toro(b, r, { s: 1.1 })); }
  { const [x, z] = P(-6 * s, -14 * s); ctx.at(x, z, rot + 1.57, (b, r) => ST.temizuya(b, r)); }
  { const [x, z] = P(0, -3 * s); ctx.at(x, z, rot, (b, r) => ST.haiden(b, r, { s, style, stamp: o.stamp })); }
  const n = o.honden || 1;
  for (let i = 0; i < n; i++) { const [x, z] = P((i - (n - 1) / 2) * 6.6 * s, 8.5 * s); ctx.at(x, z, rot, (b, r) => (style === 'shinmei' ? HERITAGE.shinmei(b, { s: 0.5 * s, katsuo: 6 }) : HERITAGE[style === 'kumano' ? 'kumano' : 'nagare'](b, { s: s * (n > 1 && i !== Math.floor(n / 2) ? 0.85 : 1), body: style === 'kumano' ? 'vermilion' : 'wood', wall: style === 'kumano' ? 'plaster' : 'wood', altar: false }))); }
  // 瑞垣
  const fw = Math.max(13, n * 6.6 + 6) * s; for (const [lx, lz, len, rr] of [[-fw / 2, 9 * s, 12 * s, 1.57], [fw / 2, 9 * s, 12 * s, 1.57], [0, 15 * s, fw, 0]]) { const [x, z] = P(lx, lz); ctx.at(x, z, rot + rr, (b) => ST.fence(b, len, style === 'kumano' ? 'vermilion' : 'woodNew', 1.5)); }
  { const [x, z] = P(9 * s, -10 * s); ctx.at(x, z, rot, (b, r) => ST.sugi(b, r, { s: 1.1, rope: true })); }
  { const [x, z] = P(-9 * s, -4 * s); ctx.at(x, z, rot, (b, r) => ST.sugi(b, r, { s: 0.9 })); }
  if (o.office !== false) { const [x, z] = P(-13 * s, -20 * s); if (ctx.free(x, z, 3)) ctx.at(x, z, rot - 1.57, (b, r) => { ST.minka(b, r, { w: 7.3, d: 5.5, roof: 'board' }); b.prop('ema', 0, 0, -4.2); }); }
  if (o.name) { const [x, z] = P(3.4 * s, tz - 2); ctx.at(x, z, rot, (b, r) => { b.box('stoneFlat', 0, 0, 0, 0.4, 2.0, 0.4, 0, 0.02); b.panel(signMat(o.name, 'stone').name, 0, 0.3, -0.21, 0.36, 1.6, 0, true); b.solid(0, 0, 0.45, 0.45, 0, 2, 'stone'); }); }
  ctx.spots.push({ x: P(2.5 * s, -8 * s)[0], z: P(2.5 * s, -8 * s)[1] });
}
function templeComplex(ctx, c, s = 1, o = {}) {
  siteFor(c, 34 * s, -34 * s, 14 * s, true);
  const P = (lx, lz) => rel(c, lx, lz); const rot = c.rot; ctx.claim(c.x, c.z, 28 * s);
  { const [x, z] = P(0, -28 * s); ctx.at(x, z, rot, (b, r) => HERITAGE.roumon(b, { nx: 3, w: 7.4 * s, d: 4.3 * s, H: 9.6 * s, sign: signMat(o.name || '', 'board').name, body: o.body || 'wood' })); }
  const sando = []; for (let z = -34 * s; z <= -8 * s; z += 3) sando.push(P(0, z)); ctx.strip('laneStone', sando, 3 * s);
  for (const sx of [-1, 1]) for (const len of [12 * s]) { const [x, z] = P(sx * (5 * s + len / 2), -28 * s); ctx.at(x, z, rot, (b) => ST.dobei(b, len)); }
  for (let z = -22 * s; z < -10 * s; z += 6) for (const sx of [-1, 1]) { const [x, zz] = P(sx * 2.6 * s, z); ctx.at(x, zz, rot, (b, r) => ST.toro(b, r, { s: 1.15 })); }
  { const [x, z] = P(0, 4 * s); ctx.at(x, z, rot, (b, r) => { const k = s * (o.big || 1); HERITAGE.butsudo(b, { nx: 5, nz: 5, w: 12 * k, d: 10.4 * k, h: 4.4 * k, roof: o.roof || 'kawara', body: o.body || 'wood', stamp: o.stamp }); }); }
  { const [x, z] = P(12 * s, -14 * s); ctx.at(x, z, rot, (b, r) => ST.shoro(b, r, { s: 0.9 })); }
  if (o.pagoda) { const [x, z] = P(-13 * s, -10 * s); ctx.at(x, z, rot, (b, r) => HERITAGE.sotou(b, { tiers: o.pagoda, w: 4.6, H: 21, roof: 'kawara', body: 'wood' })); }
  if (o.tahoto) { const [x, z] = P(-15 * s, -6 * s); ctx.at(x, z, rot, (b, r) => ST.tahoto(b, r, { s: o.tahoto })); }
  { const [x, z] = P(15 * s, 6 * s); if (ctx.free(x, z, 2)) ctx.at(x, z, rot - 1.57, (b, r) => ST.machiya(b, r, { w: 9, d: 7, two: false })); }
  for (let i = 0; i < (o.graves ?? 8); i++) { const [x, z] = P(-16 * s + (i % 4) * 1.5, 14 * s + Math.floor(i / 4) * 1.6); ctx.at(x, z, rot, (b, r) => ST.gorinto(b, r, { s: 0.8 + r() * 0.5 })); }
  { const [x, z] = P(-8 * s, -18 * s); ctx.at(x, z, rot, (b, r) => ST.sugi(b, r, { s: 0.9 })); }
  ctx.spots.push({ x: P(3 * s, -9 * s)[0], z: P(3 * s, -9 * s)[1] });
}

// ───────────── 家並み
function chooseLot(ctx, zone, pref) {
  const p = ctx.place, r = ctx.r, t = p.t; const q = r();
  const shop = () => pref[Math.floor(r() * pref.length)];
  if (zone === 0) { // 中心
    // 名物で知られた町には、その商いの店が少なくとも二軒は開いている
    if (SHOP_PREF[p.id]) { ctx.lotN = (ctx.lotN || 0) + 1; if ((ctx.shopN || 0) < 2 && ctx.lotN % 2 === 0 && t !== 'castle') return ['machiya', { shop: pref[(ctx.shopN || 0) % pref.length], two: t !== 'village' && r() < 0.6 }]; }
    if (t === 'castle') return q < 0.62 ? ['machiya', { two: true, shop: shop() }] : q < 0.78 ? ['kura', {}] : q < 0.86 ? ['hatago', { name: INN_NAMES[Math.floor(r() * INN_NAMES.length)] }] : ['machiya', { two: r() < 0.6 }];
    if (t === 'post' || t === 'onsen') return q < 0.36 ? ['hatago', { name: INN_NAMES[Math.floor(r() * INN_NAMES.length)] }] : q < 0.72 ? ['machiya', { shop: shop() }] : q < 0.82 ? ['chaya', {}] : q < 0.9 ? ['kura', {}] : ['machiya', {}];
    if (t === 'port') return q < 0.45 ? ['machiya', { shop: shop(), two: r() < 0.4 }] : q < 0.6 ? ['kura', {}] : q < 0.7 ? ['hatago', { name: INN_NAMES[Math.floor(r() * INN_NAMES.length)] }] : ['minka', { roof: 'board' }];
    if (t === 'monzen') return q < 0.5 ? ['machiya', { shop: shop() }] : q < 0.72 ? ['hatago', { name: INN_NAMES[Math.floor(r() * INN_NAMES.length)] }] : q < 0.86 ? ['chaya', { sign: '名物' }] : ['machiya', {}];
    if (t === 'village') return q < 0.12 ? ['machiya', { shop: shop(), two: false }] : q < 0.2 ? ['kura', {}] : ['minka', {}];
    return q < 0.35 ? ['chaya', {}] : ['minka', {}];
  }
  if (t === 'castle' || t === 'monzen' || t === 'post') return q < 0.45 ? ['machiya', { two: r() < 0.4 }] : q < 0.55 ? ['kura', {}] : ['minka', { roof: t === 'castle' ? undefined : 'thatch' }];
  if (t === 'port') return q < 0.75 ? ['minka', { roof: 'board' }] : ['koya', {}];
  return ['minka', {}];
}
const LOT_DIM = (kind, r, o) => kind === 'machiya' ? [KEN * (3 + Math.floor(r() * 1.6)), KEN * 5 + r() * 2] : kind === 'hatago' ? [KEN * 5, KEN * 6] : kind === 'kura' ? [4.8 + r(), 6.4 + r() * 1.6] : kind === 'chaya' ? [5.2, 3.4] : kind === 'koya' ? [3, 2.6] : [KEN * (4 + Math.floor(r() * 2.2)), KEN * 3 + r() * 1.2];
function lineLots(ctx, pts, width, pref, dense) {
  const p = ctx.place, r = ctx.r; if (pts.length < 2) return;
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = cum[cum.length - 1];
  const at = (s) => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const t = (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]); const a = pts[i - 1], b = pts[i]; const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return { x: a[0] + dx * t, z: a[1] + dz * t, dx: dx / l, dz: dz / l }; };
  for (const side of [-1, 1]) {
    let s = 2 + r() * 3;
    while (s < L - 3) {
      const q0 = at(s); const dc = Math.hypot(q0.x - p.x, q0.z - p.z) / p.R; const zone = dc < (p.s >= 3 ? 0.62 : 0.5) ? 0 : 1;
      if (dc > 1) { s += 6; continue; }
      const [kind, o] = chooseLot(ctx, zone, pref); const [w, d] = LOT_DIM(kind, r, o);
      const q = at(s + w / 2); const nx = -q.dz * side, nz = q.dx * side; // 道から離れる向き
      const yard = kind === 'minka' ? 1.5 + r() * 4 : kind === 'chaya' ? 2.6 : 0.9;
      const off = width / 2 + yard + d / 2; const x = q.x + nx * off, z = q.z + nz * off;
      const rad = Math.hypot(w, d) * 0.5 * 0.86; const rot = faceRot(-nx, -nz);
      HF.sample(x, z); const clearRoad = HF.S.roadD > Math.min(w, d) * 0.5 + 0.6 && ctx.offRoad(x, z, rot, w, d);
      if (clearRoad && ctx.ok(x, z, rad, 'nofree') && ctx.freeRect(x, z, rot, w + 0.25, d + (kind === 'chaya' ? 3 : 1.4))) {
        ctx.claimRect(x, z, rot, w + 0.25, d + (kind === 'chaya' ? 3 : 1.4));
        if (o.shop && zone === 0) ctx.shopN = (ctx.shopN || 0) + 1; ctx.at(x, z, rot, (b, rr) => { ST[kind](b, rr, { ...o, w, d }); });
        if (kind === 'minka' && r() < 0.5) { const bx = x + nx * (d / 2 + 4) + q.dx * 3, bz = z + nz * (d / 2 + 4) + q.dz * 3; if (ctx.ok(bx, bz, 2.5)) { ctx.claim(bx, bz, 2.5); ctx.at(bx, bz, faceRot(-nx, -nz) + (r() - 0.5), (b, rr) => (r() < 0.5 ? ST.hasa(b, rr, { len: 5 }) : ST.koya(b, rr, {}))); } }
        if (kind === 'hatago' || (kind === 'machiya' && o.shop)) ctx.spots.push({ x: q.x + nx * (width / 2 + 0.2), z: q.z + nz * (width / 2 + 0.2), tag: kind });
        s += w + (kind === 'minka' ? 3 + r() * (dense ? 5 : 12) : 0.3 + r() * 0.9);
      } else s += 1.6;
    }
  }
}

// ───────────── その場所だけの造り
// 岩の柱：ずれた塊を積み、上へ細く、縦に割れた形にする
function pillar(b, r, x, z, w, h, mat = 'rock', y0 = 0) { const n = Math.max(2, Math.round(h / (w * 1.25))); let px = x, pz = z; for (let i = 0; i < n; i++) { const t = i / n, q = w * (1 - t * t * 0.55) * (0.82 + r() * 0.36); b.ball(mat, px, y0 + h * (i + 0.42) / n, pz, q, h / n * (0.86 + r() * 0.3), q * (0.75 + r() * 0.35), Math.floor(r() * 3)); px += (r() - 0.5) * w * 0.4; pz += (r() - 0.5) * w * 0.4; } }
const FEAT = {
  waterfall(ctx) { // 那智の滝：崖と落水、滝壺、飛瀧権現の鳥居
    const p = ctx.place, up = uphill(p, 1.2); const c = { x: p.x + Math.cos(up) * 16, z: p.z + Math.sin(up) * 16, rot: faceRot(-Math.cos(up), -Math.sin(up)) }; ctx.claim(c.x, c.z, 16);
    ctx.at(c.x, c.z, c.rot, (b, r) => {
      const H = 70; b.box('cliff', 0, -4, 5.5, 34, H * 0.9, 8, 0, 0.3); // 切り立つ岩壁。両脇ほど低く手前へ回りこむ
      for (let k = -6; k <= 6; k++) { const t = Math.abs(k) / 6, top = H * (1.02 - t * t * 0.5) * (0.93 + r() * 0.1), n = Math.ceil(top / 7); for (let i = 0; i < n; i++) { const y = (i + 0.4) * top / n, back = Math.abs(k) < 1 ? 3.4 : 2.2; b.ball(t > 0.6 && r() < 0.3 ? 'moss' : 'cliff', k * 4.3 + (r() - 0.5) * 2.4, y, back - t * t * 9 + y * 0.03 + (r() - 0.5) * 1.6, 3.2 + r() * 1.8, top / n * (0.8 + r() * 0.35), 2.8 + r() * 1.6, Math.floor(r() * 3)); } }
      for (let i = 0; i < 9; i++) b.ball('moss', (r() - 0.5) * 26, 0.2, -6 - r() * 9, 1.2 + r() * 2.2, 0.9 + r() * 1.2, 1.2 + r() * 2, i);
      b.flat('pond', 0, 0.18, -5, 13, 9); b.prop('fall', 0, 0, -1.2, 0, { h: H * 0.99, w: 4.2 }); b.smoke(0, 1, -3, 'spray', 3); b.solid(0, 4, 48, 10, 0, H, 'stone');
      b.poi('fall', 0, -12, { name: '那智の滝' });
    }); p.view = { x: c.x, z: c.z, rot: c.rot, up: 30, d: 62 };
    const [tx, tz] = rel(c, 0, -19); ctx.at(tx, tz, c.rot, (b, r) => { ST.torii(b, r, { s: 1.1, style: 'myojin', rope: true }); b.prop('saisen', 0, 0, 3.2); }); ctx.spots.push({ x: tx + 2, z: tz });
    for (const sx of [-1, 1]) { const [x, z] = rel(c, sx * 9, -15); ctx.at(x, z, 0, (b, r) => ST.sugi(b, r, { s: 1.3, rope: sx > 0 })); }
  },
  hashigui(ctx) { // 橋杭岩：海へ一列に並ぶ岩の柱
    const sh = seaOf(ctx.place); if (!sh) return; const b = ctx.b, r = ctx.r;
    for (let i = 0; i < 22; i++) { const d = 2 + i * 4.2, x = sh.x + sh.dx * d + (r() - 0.5) * 2, z = sh.z + sh.dz * d + (r() - 0.5) * 2; const hh = 4 + r() * 9; b.push(x - b.f.x, -2 - b.f.y, z - b.f.z, r() * 6); pillar(b, r, 0, 0, 2 + r() * 1.7, 2 + hh * (0.55 + r() * 0.5)); b.ball('crag', 1.4 - r() * 2.8, 1.2, 1.2 - r() * 2.4, 1.6 + r() * 1.6, 1.2 + r() * 1.6, 1.4 + r() * 1.2, i + 1); b.solid(0, 0, 3, 3, 0, hh + 2, 'stone'); b.pop(); }
    ctx.spots.push({ x: sh.x - sh.dx * 4, z: sh.z - sh.dz * 4 }); ctx.place.view = { x: sh.x + sh.dx * 30, z: sh.z + sh.dz * 30, rot: faceRot(-sh.dx, -sh.dz) + 0.42, up: 3, d: 44 };
  },
  meotoiwa(ctx) { // 夫婦岩と注連縄
    const sh = seaOf(ctx.place); if (!sh) return; const b = ctx.b; const x = sh.x + sh.dx * 9, z = sh.z + sh.dz * 9;
    b.push(x - b.f.x, -1.5 - b.f.y, z - b.f.z, faceRot(-sh.dx, -sh.dz)); { const r = ctx.r; b.ball('rock', -3.2, 1.6, 0, 3.6, 3.2, 3, 0); b.ball('rock', -3.0, 4.8, 0.2, 2.9, 3.0, 2.5, 1); b.ball('rock', -3.4, 7.6, 0, 1.9, 2.3, 1.7, 2); b.ball('rock', 3.0, 1.4, 0.4, 2.1, 2.2, 1.8, 1); b.ball('rock', 3.1, 3.6, 0.3, 1.4, 1.7, 1.3, 0); } b.ball('crag', -5.6, 0.8, 1, 2, 1.5, 1.6, 2); b.ball('crag', 0.4, 0.6, 1.2, 1.6, 1.1, 1.4, 1); b.ball('crag', 5.4, 0.7, 0.6, 1.4, 1.3, 1.2, 0); b.beam('rope', [-2.6, 8.2, 0], [2.8, 4.9, 0.3], 0.22);
    b.push(-3.2, 9.6, 0, 0); ST.torii(b, ctx.r, { s: 0.32, style: 'shinmei' }); b.pop(); b.pop();
    ctx.at(sh.x - sh.dx * 5, sh.z - sh.dz * 5, faceRot(sh.dx, sh.dz), (bb, r) => { ST.torii(bb, r, { s: 0.9, style: 'shinmei' }); }); ctx.spots.push({ x: sh.x - sh.dx * 7, z: sh.z - sh.dz * 7 }); ctx.place.view = { x, z, rot: faceRot(-sh.dx, -sh.dz) + 0.3, up: 4, d: 21 };
  },
  oyunohara(ctx) { // 熊野本宮：川の中洲に十二社が並ぶ
    const p = ctx.place; const rv = riverOf(p); const dir = rv ? Math.atan2(rv.dz, rv.dx) : uphill(p);
    const c = { x: p.x + Math.cos(dir) * p.R * 0.28, z: p.z + Math.sin(dir) * p.R * 0.28, rot: faceRot(-Math.cos(dir), -Math.sin(dir)) };
    shrineComplex(ctx, c, 'kumano', 1.25, { honden: 5, stamp: true, name: '熊野坐神社' });
    const [gx, gz] = rel(c, 0, -52); ctx.at(gx, gz, c.rot, (b, r) => ST.torii(b, r, { s: 2.6, style: 'myojin' }));
    for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) { const [x, z] = rel(c, sx * (14 + (i % 2) * 5), -34 + i * 11); if (ctx.free(x, z, 1.5)) ctx.at(x, z, 0, (b, r) => ST.sugi(b, r, { s: 1.0 + r() * 0.4 })); }
  },
  nachitaisha(ctx) { // 那智山：社殿と如意輪堂が並び立つ（神仏習合）
    const p = ctx.place, up = uphill(p, 0.7); const c = { x: p.x + Math.cos(up) * 18, z: p.z + Math.sin(up) * 18, rot: faceRot(-Math.cos(up), -Math.sin(up)) };
    shrineComplex(ctx, c, 'kumano', 1.0, { honden: 5, stamp: true, name: '那智山権現', office: false });
    const [hx, hz] = rel(c, 30, -6); ctx.claim(hx, hz, 12); ctx.at(hx, hz, c.rot, (b, r) => ST.hondo(b, r, { s: 1.15, roof: 'hiwada', stamp: true })); ctx.spots.push({ x: rel(c, 24, -16)[0], z: rel(c, 24, -16)[1] });
    const [sx, sz] = rel(c, 40, -18); ctx.at(sx, sz, c.rot, (b, r) => ST.shoro(b, r, { s: 0.8 }));
  },
  konpondaito(ctx) { // 壇上伽藍：根本大塔と金堂
    const p = ctx.place; const st = streetsOf(p)[0]; const c = { x: p.x, z: p.z, rot: 0 }; if (st) { const m = st.pts[st.pts.length >> 1], a = st.pts[Math.max(0, (st.pts.length >> 1) - 2)]; const dx = m[0] - a[0], dz = m[1] - a[1], l = Math.hypot(dx, dz) || 1; c.x = m[0] - dz / l * 34; c.z = m[1] + dx / l * 34; c.rot = faceRot(dz / l, -dx / l); }
    templeComplex(ctx, c, 1.15, { name: '金剛峯寺', big: 1.2, roof: 'hiwada', stamp: true, graves: 0 });
    const [tx, tz] = rel(c, 30, 4); ctx.claim(tx, tz, 12); ctx.at(tx, tz, c.rot, (b, r) => ST.tahoto(b, r, { s: 1.25, stamp: true })); ctx.spots.push({ x: rel(c, 24, -10)[0], z: rel(c, 24, -10)[1] });
    const [mx, mz] = rel(c, -26, 2); ctx.claim(mx, mz, 8); ctx.at(mx, mz, c.rot, (b, r) => ST.hondo(b, r, { s: 0.7, roof: 'hiwada' }));
  },
  daito(ctx) { const p = ctx.place, up = uphill(p); const x = p.x + Math.cos(up) * p.R * 0.5, z = p.z + Math.sin(up) * p.R * 0.5; if (ctx.free(x, z, 9)) { ctx.claim(x, z, 9); ctx.at(x, z, faceRot(-Math.cos(up), -Math.sin(up)), (b, r) => ST.tahoto(b, r, { s: 1.1, stamp: true })); ctx.spots.push({ x: x - Math.cos(up) * 10, z: z - Math.sin(up) * 10 }); } },
  daimon(ctx) { const st = streetsOf(ctx.place)[0]; if (!st) return; const i = st.pts.length >> 1, m = st.pts[i], a = st.pts[Math.max(0, i - 2)]; const dx = m[0] - a[0], dz = m[1] - a[1]; ctx.claim(m[0], m[1], 4); ctx.at(m[0], m[1], faceRot(-dx, -dz), (b, r) => ST.sanmon(b, r, { s: 1.5, body: 'vermilion', sign: '高野山' })); ctx.spots.push({ x: m[0] - dz * 0.3 + 4, z: m[1] + 4 }); },
  nyonindo(ctx) { const p = ctx.place; const x = p.x + 9, z = p.z + 6; if (ctx.ok(x, z, 6)) { ctx.claim(x, z, 7); ctx.at(x, z, faceRot(-1, -0.6), (b, r) => { ST.hondo(b, r, { s: 0.6, roof: 'hiwada' }); b.push(-6, 0, -7, 0); ST.dohyo(b, r, { text: '女人堂' }); b.pop(); }); ctx.spots.push({ x: x - 6, z: z - 5 }); } },
  okunoin(ctx) { // 奥之院：杉木立と無数の石塔、灯籠堂
    const p = ctx.place, r = ctx.r; const st = streetsOf(p)[0]; const b0 = ctx.b;
    const c = { x: p.x, z: p.z, rot: uphill(p) }; c.rot = faceRot(-Math.cos(c.rot), -Math.sin(c.rot));
    ctx.claim(p.x, p.z, 10); ctx.at(p.x, p.z, c.rot, (b, rr) => { ST.hondo(b, rr, { s: 0.95, roof: 'hiwada', stamp: true }); for (let i = 0; i < 6; i++) b.light(-4 + i * 1.6, 2.6, -4.6, 0xffb060, 0.5); });
    for (let i = 0; i < 260; i++) { const a = r() * 6.283, d = 14 + r() * (p.R - 16); const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d; HF.sample(x, z); if (HF.S.roadD < 2.2 || !ctx.free(x, z, 0.5)) continue; ctx.at(x, z, r() * 6.3, (b, rr) => (rr() < 0.12 ? ST.toro(b, rr, { s: 1, light: rr() < 0.3 }) : ST.gorinto(b, rr, { s: 0.7 + rr() * 1.6 }))); }
    for (let i = 0; i < 46; i++) { const a = r() * 6.283, d = 12 + r() * (p.R - 12); const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d; HF.sample(x, z); if (HF.S.roadD < 3 || !ctx.free(x, z, 1.6)) continue; ctx.claim(x, z, 1.4); ctx.at(x, z, 0, (b, rr) => ST.sugi(b, rr, { s: 1.1 + rr() * 0.7 })); }
    ctx.spots.push({ x: p.x + 6, z: p.z - 8 });
  },
  naiku(ctx) { iseShrine(ctx, '皇大神宮', true); }, geku(ctx) { iseShrine(ctx, '豊受大神宮', false); },
  shinmei(ctx) { iseShrine(ctx, '瀧原宮', false, 0.8); },
  kamikura(ctx) { // 神倉山：急な石段の上のゴトビキ岩
    const p = ctx.place, up = uphill(p, 0.9); const x = p.x + Math.cos(up) * p.R * 0.8, z = p.z + Math.sin(up) * p.R * 0.8; ctx.claim(x, z, 8);
    ctx.at(x, z, faceRot(-Math.cos(up), -Math.sin(up)), (b, r) => { b.ball('moss', 0, 3.4, 2, 5, 4.4, 4.4, 1); b.beam('rope', [-4.6, 4.4, -1.2], [4.6, 4.4, -1.2], 0.2); b.push(0, 0, -3.2, 0); ST.honden(b, r, { s: 0.6, style: 'kumano' }); b.pop(); b.push(0, 0, -12, 0); ST.torii(b, r, { s: 0.9, style: 'myojin' }); b.pop(); b.solid(0, 2, 9, 8, 0, 8, 'stone'); });
    ctx.spots.push({ x: x - Math.cos(up) * 9, z: z - Math.sin(up) * 9 });
  },
  kujira(ctx) { // 鯨方：彩色した勢子舟、納屋、解体場
    const sh = shoreOf(ctx.place); if (!sh) return; const r = ctx.r; const px = -sh.dz, pz = sh.dx; const cols = ['boatRed', 'boatBlue', 'white', 'gold'];
    for (let i = 0; i < 6; i++) { const x = sh.x - sh.dx * 5 + px * (i - 2.5) * 3.4, z = sh.z - sh.dz * 5 + pz * (i - 2.5) * 3.4; if (HF.sample(x, z) > 0.4 && ctx.free(x, z, 1.5)) { ctx.claim(x, z, 1.6); ctx.at(x, z, faceRot(sh.dx, sh.dz) + (r() - 0.5) * 0.2, (b, rr) => { ST.boat(b, rr, { len: 8.2, w: 1.5, mat: 'wood', stripe: cols[i % 4] }); b.prop('harpoon', 0.3, 0.7, 1); }); } }
    const nx = sh.x - sh.dx * 16 + px * 4, nz = sh.z - sh.dz * 16 + pz * 4; if (ctx.ok(nx, nz, 7)) { ctx.claim(nx, nz, 8); ctx.at(nx, nz, faceRot(sh.dx, sh.dz), (b, rr) => { ST.kura(b, rr, { w: 9, d: 7 }); b.push(-8, 0, 0, 0); ST.okeyard(b, rr, { n: 2 }); b.pop(); b.prop('tub', 6, 0, -5); b.prop('tub', 7.4, 0, -4.4); b.prop('whalebone', 5, 0, -8); b.poi('work', 4, -6, { job: 'kujira' }); }); ctx.spots.push({ x: nx + sh.dx * 9, z: nz + sh.dz * 9 }); }
  },
  yamami(ctx) { const p = ctx.place, up = uphill(p, 1.1); const x = p.x + Math.cos(up) * p.R * 0.95, z = p.z + Math.sin(up) * p.R * 0.95; ctx.at(x, z, 0, (b, r) => { ST.koya(b, r, { w: 3.4, d: 3 }); b.box('beam', 2.6, 0, 0, 0.14, 7, 0.14); b.panel('white', 3.1, 5.6, 0, 1.0, 1.2, 0); b.panel('redcloth', 3.1, 4.3, 0, 1.0, 1.0, 0); b.poi('survey', 0, -3, { f: 'banya' }); }); ctx.claim(x, z, 4); },
  tomi(ctx) { FEAT.yamami(ctx); },
  shoyu(ctx) { const p = ctx.place, r = ctx.r; for (let k = 0; k < 2; k++) { const a = r() * 6.28, x = p.x + Math.cos(a) * p.R * 0.4, z = p.z + Math.sin(a) * p.R * 0.4; if (ctx.ok(x, z, 9)) { ctx.claim(x, z, 9.5); ctx.at(x, z, a, (b, rr) => { ST.kura(b, rr, { w: 7, d: 12 }); b.push(7, 0, 0, 1.57); ST.okeyard(b, rr, { n: 4 }); b.pop(); b.prop('barrel', -5, 0, -4); b.prop('barrel', -5.9, 0, -4.5); b.prop('barrel', -5.4, 0.95, -4.2); b.poi('work', -4, -7, { job: 'shoyu' }); b.panel(signMat('醤油', 'board').name, 0, 2.6, -6.1, 0.5, 1.5, 0, true); }); ctx.spots.push({ x: x + Math.cos(a + 1.57) * 10, z: z - Math.sin(a + 1.57) * 10 }); } } },
  riverport(ctx) { const rv = riverOf(ctx.place); if (!rv) return; const r = ctx.r; const px = -rv.dz, pz = rv.dx; for (let i = 0; i < 4; i++) { const x = rv.x - rv.dx * 1 + px * (i - 1.5) * 4.5, z = rv.z - rv.dz * 1 + pz * (i - 1.5) * 4.5; ctx.at(x, z, faceRot(rv.dx, rv.dz) + 1.3, (b, rr) => ST.boat(b, rr, { len: 9, w: 1.6 }), 0.1); } for (let i = 0; i < 2; i++) { const x = rv.x - rv.dx * 14 + px * (i * 9 - 4), z = rv.z - rv.dz * 14 + pz * (i * 9 - 4); if (ctx.ok(x, z, 4.5)) { ctx.claim(x, z, 4.5); ctx.at(x, z, faceRot(rv.dx, rv.dz), (b, rr) => { ST.kura(b, rr, {}); b.prop('bale', 3.4, 0, -3); b.prop('bale', 3.4, 0, -2.2); b.prop('crate', 4.2, 0, -2.6); }); } } ctx.spots.push({ x: rv.x - rv.dx * 6, z: rv.z - rv.dz * 6 }); },
  lumber(ctx) { const rv = riverOf(ctx.place) || shoreOf(ctx.place); if (!rv) return; const px = -rv.dz, pz = rv.dx; for (let i = 0; i < 5; i++) { const x = rv.x - rv.dx * 9 + px * (i - 2) * 6, z = rv.z - rv.dz * 9 + pz * (i - 2) * 6; if (ctx.ok(x, z, 3.6)) { ctx.claim(x, z, 3.8); ctx.at(x, z, faceRot(rv.dx, rv.dz), (b, rr) => ST.zaimoku(b, rr, { len: 7 })); } } for (let i = 0; i < 3; i++) { const x = rv.x + rv.dx * 5 + px * (i - 1) * 9, z = rv.z + rv.dz * 5 + pz * (i - 1) * 9; HF.sample(x, z); if (HF.S.water > -1e8 || HF.baseH(x, z) < 0) ctx.b.push(x - ctx.b.f.x, Math.max(0, HF.S.water) - ctx.b.f.y, z - ctx.b.f.z, Math.atan2(px, pz)), ST.ikada(ctx.b, ctx.r, {}), ctx.b.pop(); } ctx.spots.push({ x: rv.x - rv.dx * 5, z: rv.z - rv.dz * 5 }); },
  hinoki(ctx) { FEAT.lumber(ctx); }, ikada(ctx) { FEAT.lumber(ctx); },
  tsuboyu(ctx) { onsen(ctx, 'つぼ湯'); }, sakinoyu(ctx) { onsen(ctx, '崎の湯'); }, kamigoten(ctx) { onsen(ctx, '御殿湯'); },
  stairs(ctx) { // 長い石段の先に本堂
    const p = ctx.place, up = uphill(p, 0.9); const ux = Math.cos(up), uz = Math.sin(up); const top = { x: p.x + ux * p.R * 0.62, z: p.z + uz * p.R * 0.62, rot: faceRot(-ux, -uz) };
    templeComplex(ctx, top, 0.85, { name: p.name.slice(0, 4), stamp: true, pagoda: p.f.includes('pagoda3') ? 3 : 0 }); ctx.done = true;
    const pts = []; for (let d = p.R * 0.62 - 34; d > 4; d -= 2.5) pts.push([p.x + ux * d, p.z + uz * d]); ctx.strip('laneStone', pts, 3);
  },
  pagoda5(ctx) { const p = ctx.place; const x = p.x - 14, z = p.z + 10; if (ctx.free(x, z, 5)) { ctx.claim(x, z, 5); ctx.at(x, z, 0, (b, r) => ST.pagoda(b, r, { tiers: 5, s: 0.62 })); } },
  zaodo(ctx) { const p = ctx.place, up = uphill(p, 0.5); const c = { x: p.x + Math.cos(up) * 26, z: p.z + Math.sin(up) * 26, rot: faceRot(-Math.cos(up), -Math.sin(up)) }; templeComplex(ctx, c, 1.2, { name: '金峯山寺', big: 1.5, roof: 'hiwada', stamp: true, graves: 0 }); ctx.done = true; },
  iwaya(ctx) { const p = ctx.place; ctx.claim(p.x, p.z + 10, 24); ctx.claim(p.x, p.z - 16, 13); ctx.at(p.x, p.z + 10, 0, (b, r) => { b.ball('cliff', 0, 14, 11, 24, 27, 13, 2); b.ball('cliff', -15, 9, 9, 13, 20, 11, 0); b.ball('cliff', 16, 8, 10, 12, 17, 10, 1); b.beam('rope', [-9, 26, -1], [0, 2.5, -9], 0.2); for (let i = 1; i < 7; i++) b.panel('white', -9 + i * 1.28, 26 - i * 3.36 - 1.2, -1 - i * 1.14, 0.3, 1.0, 0); b.push(0, 0, -1.2, 0); ST.fence(b, 8, 'woodNew', 1.0); b.pop(); b.prop('saisen', 0, 0, -2); b.solid(0, 10, 42, 18, 0, 34, 'stone'); b.poi('altar', 0, -3.6, { kind: 'shrine', stamp: true }); }); p.view = { x: p.x, z: p.z + 9, rot: 0, up: 13, d: 32 }; ctx.spots.push({ x: p.x + 5, z: p.z - 1 }); ctx.done = true; },
  onigajo(ctx) { const sh = shoreOf(ctx.place); if (!sh) return; const r = ctx.r, b = ctx.b; for (let i = 0; i < 14; i++) { const d = r() * 14, t = (i - 7) * 5; const x = sh.x + sh.dx * (2 + d * 0.3) - sh.dz * t, z = sh.z + sh.dz * (2 + d * 0.3) + sh.dx * t; b.push(x - b.f.x, HF.sample(x, z) - b.f.y, z - b.f.z, r() * 6); b.ball('stoneFlat', 0, 2, 0, 3 + r() * 3, 2.5 + r() * 4, 3 + r() * 2, i); b.solid(0, 0, 5, 5, 0, 5, 'stone'); b.pop(); } },
  gorge(ctx) { // 瀞八丁：縦に割れた灰白の岩壁が両岸に迫り、水は深い緑
    const rv = riverOf(ctx.place, 90); if (!rv) return; const r = ctx.r, b = ctx.b;
    for (const side of [-1, 1]) for (let i = 0; i < 26; i++) { const t = (i - 12.5) * 4.6 + (r() - 0.5) * 2; let d = 0, ok = false; for (; d < 60; d += 1.5) { const x = rv.x + rv.dx * side * d - rv.dz * t, z = rv.z + rv.dz * side * d + rv.dx * t; HF.sample(x, z); if (HF.S.riverD > HF.S.riverW * 0.5 + 0.5) { ok = true; break; } } if (!ok) continue;
      const x = rv.x + rv.dx * side * (d + 2.6) - rv.dz * t, z = rv.z + rv.dz * side * (d + 2.6) + rv.dx * t, near = side < 0 && Math.abs(t) < 9, hh = near ? 0.8 + r() : 6 + r() * 7 + (side > 0 ? 5 : 0); HF.sample(x, z); if (HF.S.roadD < 4) continue; const y = Math.min(HF.sample(x, z), HF.S.water > -1e8 ? HF.S.water : 1e9) - 1;
      b.push(x - b.f.x, y - b.f.y, z - b.f.z, faceRot(rv.dx, rv.dz) + (r() - 0.5) * 0.5); if (!near) { pillar(b, r, 0, 0, 2.8 + r() * 1.2, hh * 1.08); for (let k = 0; k < 3; k++) b.box('rock', (k - 1) * 1.5 + r() * 0.6, -1, (r() - 0.5) * 2.4, 1.1 + r() * 0.9, hh * (0.6 + r() * 0.5), 2 + r() * 2, (r() - 0.5) * 0.35, 0.18); b.solid(0, 0, 5, 5, 0, hh, 'stone'); } b.ball('crag', (r() - 0.5) * 3, 0.9, side * -2.4, 1 + r() * 1.4, 0.8 + r() * 1.2, 1 + r(), i + 1); b.pop(); }
    ctx.spots.push({ x: rv.x - rv.dx * 8, z: rv.z - rv.dz * 8 }); ctx.place.view = { x: rv.x + rv.dx * rv.w * 0.6 - rv.dz * 26, z: rv.z + rv.dz * rv.w * 0.6 + rv.dx * 26, rot: faceRot(-rv.dx, -rv.dz) + 0.6, up: 4, d: rv.w * 0.6 + 26 };
  },
  giantcedar(ctx) { const p = ctx.place; for (let i = 0; i < 5; i++) { const a = i * 1.3, x = p.x + Math.cos(a) * 16, z = p.z + Math.sin(a) * 16; if (ctx.free(x, z, 2)) { ctx.claim(x, z, 2); ctx.at(x, z, 0, (b, r) => ST.sugi(b, r, { s: 1.7, rope: i === 0 })); } } },
  ipposugi(ctx) { FEAT.giantcedar(ctx); },
  ishibutai(ctx) { const p = ctx.place; const x = p.x + 16, z = p.z - 12; ctx.claim(x, z, 6); ctx.at(x, z, 0.4, (b, r) => { for (const [lx, lz, s] of [[-2.2, 0, 2.2], [2.2, 0, 2.2], [0, 2.4, 2.0]]) b.ball('stoneFlat', lx, 1.2, lz, s * 0.8, 1.6, s, 1); b.ball('stoneFlat', 0, 3.2, 0.6, 4, 1.3, 3.4, 2); b.solid(0, 0.6, 7, 6, 0, 4.4, 'stone'); }); ctx.spots.push({ x: x - 5, z: z - 4 }); },
  honjin(ctx) { const st = streetsOf(ctx.place)[0]; if (!st) return; const i = Math.floor(st.pts.length * 0.42), m = st.pts[i], a = st.pts[Math.max(0, i - 2)]; const dx = m[0] - a[0], dz = m[1] - a[1], l = Math.hypot(dx, dz) || 1; const nx = -dz / l, nz = dx / l; const x = m[0] + nx * (st.width / 2 + 9), z = m[1] + nz * (st.width / 2 + 9); if (ctx.ok(x, z, 9)) { ctx.claim(x, z, 9.5); ctx.at(x, z, faceRot(-nx, -nz), (b, r) => { b.push(0, 0, -7.4, 0); ST.gate(b, r, { sign: '本陣' }); b.pop(); for (const sx of [-1, 1]) { b.push(sx * 5.6, 0, -7.4, 0); ST.dobei(b, 7.2); b.pop(); } b.push(0, 0, 1.5, 0); ST.machiya(b, r, { w: 12, d: 9, two: false }); b.pop(); b.prop('chochin', 1.9, 2.2, -7.6); }); ctx.spots.push({ x: m[0] + nx * (st.width / 2 + 0.4), z: m[1] + nz * (st.width / 2 + 0.4) }); } },
  shunrinken(ctx) { const p = ctx.place, up = uphill(p, 0.8); const x = p.x + Math.cos(up) * p.R * 0.7, z = p.z + Math.sin(up) * p.R * 0.7; if (ctx.ok(x, z, 8)) { ctx.claim(x, z, 9); ctx.at(x, z, faceRot(-Math.cos(up), -Math.sin(up)), (b, r) => { b.push(0, 0, -6.5, 0); ST.gate(b, r, { sign: '春林軒', roof: 'thatch' }); b.pop(); ST.minka(b, r, { w: 11, d: 7, roof: 'thatch' }); b.push(9, 0, 1, 0); ST.kura(b, r, {}); b.pop(); b.prop('jar', -3, 0, -5); b.prop('jar', -3.6, 0, -4.6); b.poi('work', 2, -5.2, { job: 'doctor' }); }); ctx.spots.push({ x: x - Math.cos(up) * 9, z: z - Math.sin(up) * 9 }); } },
  kunizakai(ctx) { const p = ctx.place; ctx.at(p.x + 3, p.z + 2, 0, (b, r) => { b.box('stoneFlat', 0, 0, 0, 0.5, 2.4, 0.5, 0, 0.02); b.panel(signMat('従是紀伊国', 'stone').name, 0, 0.3, -0.26, 0.44, 2.0, 0, true); b.solid(0, 0, 0.5, 0.5, 0, 2.4, 'stone'); }); ctx.spots.push({ x: p.x + 2, z: p.z + 0.5 }); },
  kojindo(ctx) { const p = ctx.place; const x = p.x - 8, z = p.z + 7; if (ctx.ok(x, z, 4)) { ctx.claim(x, z, 5); ctx.at(x, z, 0.5, (b, r) => ST.hondo(b, r, { s: 0.42, roof: 'ishioki' })); } },
  ama(ctx) { const sh = shoreOf(ctx.place); if (!sh) return; for (let i = 0; i < 3; i++) { const x = sh.x - sh.dx * 7 - sh.dz * (i - 1) * 6, z = sh.z - sh.dz * 7 + sh.dx * (i - 1) * 6; if (ctx.ok(x, z, 2.4)) { ctx.claim(x, z, 2.6); ctx.at(x, z, faceRot(sh.dx, sh.dz), (b, r) => { ST.koya(b, r, { roof: 'thatch' }); b.prop('tub', 2.2, 0, -1); b.prop('basket', 2.6, 0, -1.8); b.smoke(-2.4, 0.4, -2, 'smoke', 0.6); b.poi('work', -2, -2.4, { job: 'ama' }); }); } } },
  onshi(ctx) { const p = ctx.place, r = ctx.r; for (let k = 0; k < 3; k++) { const a = r() * 6.28, x = p.x + Math.cos(a) * p.R * 0.5, z = p.z + Math.sin(a) * p.R * 0.5; if (ctx.ok(x, z, 10)) { ctx.claim(x, z, 10.5); ctx.at(x, z, a, (b, rr) => { b.push(0, 0, -8, 0); ST.gate(b, rr, { sign: '御師' }); b.pop(); for (const sx of [-1, 1]) { b.push(sx * 6.2, 0, -8, 0); ST.dobei(b, 8.4); b.pop(); } ST.machiya(b, rr, { w: 13, d: 10, two: true, tall: true }); b.prop('chochin', 2, 2.2, -8.2); b.poi('work', 0, -10, { job: 'onshi' }); }); } } },
  yukaku(ctx) { ctx.tall = true; },
  kusuri(ctx) { /* 薬の町：商いの好みで表す */ }, momen() {}, lacquer() {}, katsuo() {}, mikan() {}, ume() {}, sakura() {}, terrace() {}, ishidatami() {}, junrei() {}, mercury() {}, chaya() {}, gyoja() {}, yaen() {}, kokokuji() {}, tokei() {}, toshogu() {}, awashima() {}, niutsuhime() {}, jisonin() {}, hayatama() {}, pagoda3() {}, ominesanji() {}, mizugori() {}, fudaraku() {}, shukubo() {}, wakayamajo() {}, tanabejo() {}, matsusakajo() {}, umijiro() {}, yamajiro() {},
};
function iseShrine(ctx, name, bridge, s = 1) { // 神明造の正宮。四重の垣の奥、隣に古殿地
  const p = ctx.place, up = uphill(p, 0.6); const c = { x: p.x + Math.cos(up) * p.R * 0.3, z: p.z + Math.sin(up) * p.R * 0.3, rot: faceRot(-Math.cos(up), -Math.sin(up)) }; const P = (lx, lz) => rel(c, lx, lz);
  siteFor(c, 84 * s, -46 * s, 22 * s, true); p.core = c; const rdAt = (q) => { HF.sample(q[0], q[1]); return HF.S.roadD; }, KD = (rdAt(P(34 * s, 4 * s)) < 19 * s && rdAt(P(-34 * s, 4 * s)) > rdAt(P(34 * s, 4 * s)) ? -34 : 34) * s; ctx.claim(c.x, c.z, 30 * s); ctx.done = true;
  const sando = []; for (let z = -44 * s; z <= -12 * s; z += 3) sando.push(P(0, z)); ctx.strip('laneStone', sando, 4 * s);
  for (const z of [-42 * s, -24 * s]) { const [x, zz] = P(0, z); ctx.at(x, zz, c.rot, (b, r) => ST.torii(b, r, { s: 1.5 * s, style: 'shinmei' })); }
  { const [x, z] = P(-7 * s, -30 * s); ctx.at(x, z, c.rot + 1.57, (b, r) => ST.temizuya(b, r)); }
  ctx.at(c.x, c.z, c.rot, (b, r) => {
    b.stairs('stoneFlat', 0, 0, -12 * s - 6 * 0.4, 6 * s, 6, 0.22, 0.4); const y = 1.3;
    b.box('stone', 0, -2, 4 * s, 30 * s, 2 + y, 30 * s, 0, 0.04); b.platform(0, 4 * s, 30 * s, 30 * s, y); b.flat('stoneFlat', 0, y + 0.02, 4 * s, 30 * s, 30 * s);
    for (const [fw, h] of [[26 * s, 2.4], [18 * s, 2.0]]) for (const [lx, lz, len, rr] of [[0, 4 * s - fw / 2, fw, 0], [0, 4 * s + fw / 2, fw, 0], [-fw / 2, 4 * s, fw, 1.57], [fw / 2, 4 * s, fw, 1.57]]) { if (lz < 0 && rr === 0) { for (const sx of [-1, 1]) { b.push(sx * (fw / 4 + 1.2), y, lz, 0); ST.fence(b, fw / 2 - 2.4, 'woodNew', h); b.pop(); } b.push(0, y, lz, 0); ST.torii(b, r, { s: 0.75, style: 'shinmei' }); b.pop(); } else { b.push(lx, y, lz, rr); ST.fence(b, len, 'woodNew', h); b.pop(); } }
    b.push(0, y, 6 * s, 0); HERITAGE.shinmei(b, { s, katsuo: name[0] === '皇' ? 10 : name[0] === '豊' ? 9 : 6 }); b.pop();
    for (const sx of [-1, 1]) { b.push(sx * 8 * s, y, 9 * s, 0); HERITAGE.shinmei(b, { s: 0.42 * s, katsuo: 6 }); b.pop(); }
    b.panel('white', 0, y + 0.3, -9 * s + 4 * s - 0.2, 3, 1.9, 0); b.prop('saisen', 0, y, 4 * s - 13.6 * s); b.poi('altar', 0, 4 * s - 15 * s, { kind: 'shrine', stamp: true }, y);
    // 古殿地（遷宮を終えたばかりの旧い敷地）
    b.box('stone', KD, -2, 4 * s, 26 * s, 2 + y * 0.6, 26 * s, 0, 0.04); b.flat('stoneFlat', KD, y * 0.6 + 0.02, 4 * s, 26 * s, 26 * s); b.platform(KD, 4 * s, 26 * s, 26 * s, y * 0.6); b.push(KD, y * 0.6, 4 * s, 0); ST.koya(b, r, { w: 1.6, d: 1.6, roof: 'thatch' }); b.pop(); b.poi('survey', KD * 0.6, -10 * s, { f: 'torii' });
  });
  for (let i = 0; i < 46; i++) { const a = i * 2.4, q = i < 14, [x, z] = q ? P((i % 2 ? 1 : -1) * (8 + (i % 3) * 5) * s, -44 * s + i * 2.6 * s) : P(Math.cos(a) * (24 + (i % 4) * 5) * s, 4 * s + Math.sin(a) * (22 + (i % 5) * 4) * s); if (q ? Math.abs(P(0, 0)[0]) : Math.hypot(...[KD, 4 * s].map((v, k) => v - (k ? 4 * s + Math.sin(a) * (22 + (i % 5) * 4) * s : Math.cos(a) * (24 + (i % 4) * 5) * s))) > 19 * s) if (HF.sample(x, z) > 1.4 && HF.S.riverD > HF.S.riverW * 0.5 + 3 && HF.S.roadD > 3) ctx.at(x, z, 0, (b, r) => ST.sugi(b, r, { s: 1.3 + r() * 0.5 })); }
  if (bridge) { const rv = riverOf(p); if (rv) { ctx.at(rv.x, rv.z, faceRot(rv.dx, rv.dz), (b, r) => { ST.bridge(b, rv.w + 12, 4); for (const z of [-(rv.w + 12) / 2 - 2, (rv.w + 12) / 2 + 2]) { b.push(0, 0, z, 0); ST.torii(b, r, { s: 1.4, style: 'shinmei' }); b.pop(); } }, 1.4); ctx.spots.push({ x: rv.x - rv.dx * (rv.w / 2 + 9), z: rv.z - rv.dz * (rv.w / 2 + 9) }); } }
  ctx.spots.push({ x: P(4, -30 * s)[0], z: P(4, -30 * s)[1] });
}
function onsen(ctx, name) { // 湯治場：湯小屋、湯けむり、湯桶
  const p = ctx.place; const rv = riverOf(p) || shoreOf(p) || { x: p.x + 10, z: p.z, dx: 1, dz: 0 }; const x = rv.x - rv.dx * 7, z = rv.z - rv.dz * 7;
  ctx.claim(x, z, 6);
  ctx.at(x, z, faceRot(-rv.dx, -rv.dz), (b, r) => {
    b.box('stone', 0, -1, 0, 4.2, 1.5, 3.4, 0, 0.05); b.flat('pond', 0, 0.42, 0, 3.4, 2.6); for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('beam', sx * 2.0, 0, sz * 1.6, 0.14, 2.6, 0.14);
    b.gable('ishioki', 0, 2.6, 0, 4.2, 3.4, 0.8, 0.6, 0.1, null, 0.5); b.panel('bamboo', 0, 0, 1.7, 4.2, 1.9, 2); b.panel(signMat(name, 'board').name, 2.3, 1.2, -1.9, 0.4, 1.3, 0, true);
    b.smoke(0, 0.8, 0, 'steam', 2.2); b.smoke(3.5, 0.2, 2, 'steam', 1.2); b.prop('bucket', -2.5, 0, -1.2); b.prop('bucket', -2.7, 0, -0.6); b.prop('tub', 2.8, 0, -2.2); b.solid(0, 1.7, 4.2, 0.2, 0, 2, 'bamboo'); b.poi('onsen', 0, -2.6, { name });
  }, 0.1);
  ctx.spots.push({ x: x - rv.dx * 4, z: z - rv.dz * 4 });
}

const middle = (place, f) => { const st = streetsOf(place)[0]; if (!st) return null; const i = Math.floor(st.pts.length * f), m = st.pts[i], a = st.pts[Math.max(0, i - 2)], dx = m[0] - a[0], dz = m[1] - a[1], l = Math.hypot(dx, dz) || 1; return { x: m[0], z: m[1], dx: dx / l, dz: dz / l }; };
const LAND = makeLandmarks({ HF, rel, faceRot, uphill, siteFor }), LTOOLS = { street: middle, river: riverOf };
function buildSettlement(place) {
  const ctx = new Ctx(place, hashStr(place.id)); const r = ctx.r, t = place.t; const lore = LORE.PLACE_LORE?.[place.id] || {};
  const streets = streetsOf(place); const pref = [...(SHOP_PREF[place.id] || []), ...(SHOP_BY_TYPE[t] || ['aramono'])];
  for (const st of streets) for (const q of st.pts) ctx.road = true;
  // 中心の目印（調べ書きの一件目はここ）
  const mainSt = streets[0]; let mid = { x: place.x + 2.5, z: place.z + 2.5 };
  if (mainSt) { const i = mainSt.pts.length >> 1, m = mainSt.pts[i], a = mainSt.pts[Math.max(0, i - 1)]; const dx = m[0] - a[0], dz = m[1] - a[1], l = Math.hypot(dx, dz) || 1; mid = { x: m[0] - dz / l * (mainSt.width / 2 + 1.2), z: m[1] + dx / l * (mainSt.width / 2 + 1.2), rot: faceRot(dz / l, -dx / l) }; }
  ctx.claim(mid.x, mid.z, 1.2);
  ctx.at(mid.x, mid.z, mid.rot || 0, (b) => { b.box('woodNew', 0, 0, 0, 0.2, 1.9, 0.2); b.panel(signMat(place.name.replace(/[ 　・].*$/, '').slice(0, 5), 'board').name, 0, 0.75, -0.11, 0.4, 1.15, 0, true); b.solid(0, 0, 0.3, 0.3, 0, 1.9, 'wood'); });
  ctx.spots.unshift({ x: mid.x, z: mid.z, main: true });
  // その場所だけの造り
  const land = LAND[place.id]; if (land?.fn) land.fn(ctx, LTOOLS); for (const f of place.f) if (FEAT[f] && !land?.skip?.includes(f)) FEAT[f](ctx);
  // 種別ごとの核
  const up = uphill(place); const ux = Math.cos(up), uz = Math.sin(up);
  if (t === 'castle') {
    const tc = { x: place.x + ux * place.R * 0.5, z: place.z + uz * place.R * 0.5, rot: faceRot(-ux, -uz) }; siteFor(tc, land?.renritsu ? 60 : 46, land?.renritsu ? -36 : -24, 22, true); place.core = tc; const rot = tc.rot; ctx.claim(tc.x, tc.z, 22);
    const T = land?.tenshu;
    ctx.at(tc.x, tc.z, rot, (b, rr) => {
      const F = land?.renritsu ? 11 : 0; if (T) castleKeep(b, land); else { ST.ishigaki(b, 26, 5, 20); b.platform(0, 0, 26, 20, 5); b.push(0, 5, 0, 0); ST.machiya(b, rr, { w: 12, d: 8, two: false }); b.pop(); }
      for (const sx of [-1, 1]) { b.push(sx * (13 + F * 0.45), 0, -19 - F, 0); ST.dobei(b, 16 + F * 0.4); b.pop(); } b.push(0, 0, -19 - F, 0); if (land?.renritsu) okaguchi(b); else ST.gate(b, rr, { w: 4, sign: '御城' }); b.pop();
      for (const sx of [-1, 1]) { b.push(sx * (21 + F * 0.4), 0, -3 - F / 2, 1.57); ST.dobei(b, 32 + F); b.pop(); }
    });
    ctx.spots.push({ x: rel(tc, 0, land?.renritsu ? -34 : -23)[0], z: rel(tc, 0, land?.renritsu ? -34 : -23)[1] });
    // 武家屋敷：門と土塀の並ぶ一角
    for (let k = 0; k < 4 + place.s; k++) { const a = up + (r() - 0.5) * 2.2, d = place.R * (0.2 + r() * 0.3); const x = place.x + Math.cos(a) * d, z = place.z + Math.sin(a) * d; if (ctx.ok(x, z, 8)) { ctx.claim(x, z, 8.4); ctx.at(x, z, rot + Math.round((r() - 0.5) * 2) * 1.57, (b, rr) => { b.push(0, 0, -6.4, 0); ST.gate(b, rr, {}); b.pop(); for (const sx of [-1, 1]) { b.push(sx * 4.6, 0, -6.4, 0); ST.dobei(b, 5.4); b.pop(); } ST.machiya(b, rr, { w: 9, d: 7, two: false }); }); } }
  }
  if (!ctx.done && (t === 'shrine' || t === 'oji' || (t === 'monzen' && /社|宮|王子|浦|山田|宇治/.test(place.name) && !place.f.includes('oyunohara') && !place.f.includes('nachitaisha')))) {
    const d0 = t === 'monzen' ? place.R * 0.5 : Math.min(place.R * 0.5, 22); const c = { x: place.x + ux * d0, z: place.z + uz * d0, rot: faceRot(-ux, -uz) };
    shrineComplex(ctx, c, STYLE(place), t === 'oji' ? 0.62 : 0.95, { stamp: true, name: place.name.replace(/[ 　・].*$/, '').slice(0, 5), office: t !== 'oji' });
  }
  if (!ctx.done && (t === 'temple' || (t === 'monzen' && !ctx.spots[1]))) {
    const d0 = place.R * (t === 'temple' ? 0.25 : 0.5); const c = { x: place.x + ux * d0, z: place.z + uz * d0, rot: faceRot(-ux, -uz) };
    templeComplex(ctx, c, t === 'temple' && place.s >= 3 ? 1.1 : 0.9, { name: place.name.replace(/[ 　・].*$/, '').slice(0, 4), stamp: true, pagoda: place.f.includes('pagoda3') ? 3 : place.f.includes('pagoda5') ? 0 : 0 });
  }
  if (t === 'peak') { ctx.at(place.x, place.z, 0, (b, rr) => { for (let i = 0; i < 6; i++) b.ball('moss', (rr() - 0.5) * 5, 0.3, (rr() - 0.5) * 5, 0.8 + rr(), 0.6 + rr() * 0.6, 0.8 + rr(), i); b.box('moss', 0, 0, 0, 0.5, 1.4, 0.5); b.solid(0, 0, 0.6, 0.6, 0, 1.4, 'stone'); if (place.f.includes('ominesanji')) { b.push(8, 0, 5, 0.6); ST.hondo(b, rr, { s: 0.7, roof: 'ishioki', stamp: true }); b.pop(); b.push(-6, 0, -9, 0); ST.gate(b, rr, { sign: '女人結界', roof: 'ishioki' }); b.pop(); } else { b.push(3, 0, 2, 0); ST.jizo(b, rr, { n: 1 }); b.pop(); } }); }
  if (t === 'pass') { const st = mainSt; if (st) { const i = st.pts.length >> 1, m = st.pts[i], a = st.pts[Math.max(0, i - 2)]; const dx = m[0] - a[0], dz = m[1] - a[1], l = Math.hypot(dx, dz) || 1; for (const side of [1, -1]) { const x = m[0] - dz / l * side * (st.width / 2 + 3.8), z = m[1] + dx / l * side * (st.width / 2 + 3.8); if (ctx.put(x, z, faceRot(dz / l * side, -dx / l * side), 3, (b, rr) => ST.chaya(b, rr, { roof: 'board', sign: '峠の茶屋' }))) break; } const jx = m[0] + dx / l * 7 + dz / l * 2.4, jz = m[1] + dz / l * 7 - dx / l * 2.4; ctx.at(jx, jz, faceRot(-dz / l, dx / l), (b, rr) => ST.jizo(b, rr, { n: 3, roof: true })); } }
  // 横町（大きな町は街道に並行する通りと、つなぐ小路を持つ）
  const side = [];
  if (place.s >= 3 && mainSt && t !== 'temple' && t !== 'shrine') {
    const offs = place.s >= 4 ? [-52, -26, 26, 52] : [-26, 26];
    for (const off of offs) { const line = offsetLine(mainSt.pts, off).filter((q) => Math.hypot(q[0] - place.x, q[1] - place.z) < place.R * 0.86 && ctx.free(q[0], q[1], 2) && HF.sample(q[0], q[1]) > 1.5 && HF.S.riverD > HF.S.riverW * 0.5 + 4); if (line.length > 5) { side.push(line); ctx.strip('lane', line, 3.2); } }
    for (let i = 6; i < mainSt.pts.length - 6; i += 8) { const a = offsetLine(mainSt.pts, offs[0])[i], b2 = offsetLine(mainSt.pts, offs[offs.length - 1])[i]; if (Math.hypot(a[0] - place.x, a[1] - place.z) < place.R * 0.8 && Math.hypot(b2[0] - place.x, b2[1] - place.z) < place.R * 0.8) { const pts = []; for (let k = 0; k <= 12; k++) pts.push([a[0] + (b2[0] - a[0]) * k / 12, a[1] + (b2[1] - a[1]) * k / 12]); ctx.strip('lane', pts, 2.6); for (const q of pts) ctx.claim(q[0], q[1], 1.7); } }
  }
  // 町の入口：高札場・井戸・地蔵
  if (mainSt && (t === 'castle' || t === 'post' || t === 'monzen' || t === 'port')) { const i = Math.floor(mainSt.pts.length * 0.3), m = mainSt.pts[i], a = mainSt.pts[Math.max(0, i - 2)]; const dx = m[0] - a[0], dz = m[1] - a[1], l = Math.hypot(dx, dz) || 1; const x = m[0] + dz / l * (mainSt.width / 2 + 2.2), z = m[1] - dx / l * (mainSt.width / 2 + 2.2); ctx.put(x, z, faceRot(-dz / l, dx / l), 2.2, (b, rr) => ST.kosatsu(b, rr)); }
  if (ctx.tall) pref.unshift('meshi', 'sake');
  for (const st of streets) lineLots(ctx, st.pts, st.width, pref, place.s >= 2);
  for (const line of side) lineLots(ctx, line, 3.2, pref, true);
  // 井戸・稲架・水車・散らばる農家
  const nWell = 1 + Math.floor(place.s * 0.8); for (let k = 0; k < nWell * 3; k++) { const a = r() * 6.283, d = place.R * (0.15 + r() * 0.5); const x = place.x + Math.cos(a) * d, z = place.z + Math.sin(a) * d; if (ctx.put(x, z, r() * 6.28, 1.6, (b, rr) => ST.ido(b, rr)) && --ctx._w === 0) break; if (k >= nWell * 3 - 1) break; }
  if (place.farm && t !== 'castle') {
    const f = place.farm; const nF = t === 'village' ? 5 + place.s * 2 : 3;
    for (let k = 0, made = 0; k < nF * 4 && made < nF; k++) { const a = r() * 6.283, d = f.r * (0.2 + r() * 0.7); const x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d; HF.sample(x, z); if (HF.S.paddy > 0.3) continue; if (ctx.put(x, z, r() * 6.283, 5.4, (b, rr) => { ST.minka(b, rr, {}); if (rr() < 0.6) { b.push(7, 0, 3, 1.2); ST.hasa(b, rr, { len: 5 }); b.pop(); } b.poi('work', 0, -6, { job: 'farm' }); })) made++; }
    for (let k = 0; k < 6; k++) { const a = r() * 6.283, d = f.r * (0.3 + r() * 0.6); const x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d; HF.sample(x, z); if (HF.S.paddy > 0.5) ctx.spotsFarm = ctx.spotsFarm || { x, z }; if (HF.S.paddy > 0.5 && ctx.free(x, z, 1)) ctx.b.poi('field', x - ctx.b.f.x, z - ctx.b.f.z, { job: 'farm' }, HF.S.h - ctx.b.f.y); }
    const rv = riverOf(place); if (rv && r() < 0.7) { const x = rv.x - rv.dx * 5 + rv.dz * 12, z = rv.z - rv.dz * 5 - rv.dx * 12; ctx.put(x, z, faceRot(-rv.dx, -rv.dz), 2.6, (b, rr) => ST.suisha(b, rr)); }
  }
  // 浦：浜の舟、干し場、番屋
  if (t === 'port') { const sh = shoreOf(place); if (sh) { const px = -sh.dz, pz = sh.dx; for (let i = -4; i <= 4; i++) { const x = sh.x - sh.dx * (4 + r() * 2) + px * i * 4.4, z = sh.z - sh.dz * (4 + r() * 2) + pz * i * 4.4; const h = HF.sample(x, z); if (h < 0.35 || h > 3 || !ctx.free(x, z, 1.6)) continue; ctx.claim(x, z, 1.7); const q = r(); ctx.at(x, z, faceRot(sh.dx, sh.dz) + (r() - 0.5) * 0.5, (b, rr) => { if (q < 0.55) ST.boat(b, rr, {}); else if (q < 0.8) { ST.hoshiba(b, rr, { kind: rr() < 0.5 ? 'net' : 'fish' }); b.prop('basket', 1, 0, -1); } else { b.prop('net', 0, 0, 0); b.prop('tub', 1.2, 0, 0.4); b.prop('fishbox', -1, 0, 0.3); } b.poi('work', 0, -2, { job: 'fisher' }); }); } ctx.spots.push({ x: sh.x - sh.dx * 9, z: sh.z - sh.dz * 9 }); } }
  // 調べ書きの置き場所：見どころに順に割り当てる
  const entries = lore.entries || [];
  entries.forEach((e, i) => { const s = ctx.spots[i % ctx.spots.length]; const j = Math.floor(i / ctx.spots.length); ctx.b.poi('survey', s.x + j * 1.4 - ctx.b.f.x, s.z + j * 1.1 - ctx.b.f.z, { key: `p:${place.id}:${i}`, title: e.t }, HF.sample(s.x, s.z) - ctx.b.f.y); });
  // 屋敷木と畑：空いた所を木立と菜園で埋める。山は杉と楓、海辺は松、里は椎と果樹
  const alt = place.y * 8, shore = !!shoreOf(place), kinds = place.f.includes('sakura') ? ['sakura', 'sakura', 'sugi'] : alt > 500 ? ['sugi', 'sugi', 'sugi', 'momiji'] : shore ? ['matsu', 'matsu', 'shii', 'ume'] : ['shii', 'shii', 'momiji', 'ume', 'mikan', 'sugi', 'take', 'sakura'];
  const holy = t === 'shrine' || t === 'oji' || t === 'temple' || t === 'monzen' || t === 'okunoin';
  for (let k = 0, m = Math.min(110, place.R * (holy ? 1.1 : 0.7)); k < m; k++) {
    const a = r() * 6.283, d = place.R * Math.sqrt(0.02 + r() * 0.95), x = place.x + Math.cos(a) * d, z = place.z + Math.sin(a) * d;
    if (k % 6 === 5 && !holy) { // 菜園：畝を立てる
      if (!ctx.ok(x, z, 4.5)) continue; ctx.claim(x, z, 4.6); ctx.at(x, z, r() * 3, (b) => { for (let q = -3; q <= 3; q++) { b.box('soil', q * 0.95, -0.35, 0, 0.55, 0.55, 6.4, 0, 0.12); for (let u = -5; u <= 5; u++) b.ball('leafy', q * 0.95, 0.27, u * 0.56, 0.17 + r() * 0.06, 0.15, 0.17, u & 1); } }); continue;
    }
    if (!ctx.ok(x, z, 2.3)) continue; ctx.claim(x, z, 1.6); const id = holy && r() < 0.6 && !shore ? 'sugi' : kinds[Math.floor(r() * kinds.length)];
    ctx.b.trees.push({ id, x, y: HF.sample(x, z), z, s: 0.75 + r() * 0.6, r: r() * 6.28 });
  }
  return ctx.b;
}

// ───────────── 道ばた（街道の途中に在るもの）を升目ごとにまとめる
const RS = 256;
function roadsideFeatures() {
  const cells = new Map(); const add = (x, z, fn) => { const k = Math.floor(x / RS) + ',' + Math.floor(z / RS); let c = cells.get(k); if (!c) cells.set(k, c = { x: (Math.floor(x / RS) + 0.5) * RS, z: (Math.floor(z / RS) + 0.5) * RS, list: [] }); c.list.push({ x, z, fn }); };
  const inPlace = (x, z, m = 1.1) => world.places.some((p) => Math.hypot(x - p.x, z - p.z) < p.R * m);
  const sideOf = (rt, i, off) => { const a = Math.max(0, i - 1), b = Math.min(rt.n - 1, i + 1); const dx = rt.p[b * 2] - rt.p[a * 2], dz = rt.p[b * 2 + 1] - rt.p[a * 2 + 1], l = Math.hypot(dx, dz) || 1; return { x: rt.p[i * 2] - dz / l * off, z: rt.p[i * 2 + 1] + dx / l * off, rot: faceRot(dz / l * Math.sign(off), -dx / l * Math.sign(off)), dx: dx / l, dz: dz / l }; };
  const idxAt = (rt, s) => { let lo = 0, hi = rt.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (rt.cum[m] <= s) lo = m; else hi = m; } return lo; };
  for (const rt of world.routes) {
    const r = rng(hashStr(rt.id)); const total = rt.cum[rt.n - 1];
    // 道標（街道の由来の調べ書き）
    for (const i of [Math.min(rt.n - 1, 5), Math.max(0, rt.n - 6), rt.n >> 1]) { const q = sideOf(rt, i, rt.width / 2 + 1.0); if (!inPlace(q.x, q.z, 0.3)) add(q.x, q.z, (ctx) => ctx.at(q.x, q.z, q.rot, (b, rr) => { ST.dohyo(b, rr, { text: rt.name.replace(/[ 　].*$/, '').slice(0, 5) }); b.pois[b.pois.length - 1].data = { r: rt.id }; })); }
    // 一里塚（三十六町＝一里ごと）
    if (rt.k !== 'trail') for (let s = 392.7, n = 1; s < total; s += 392.7, n++) { const i = idxAt(rt, s); for (const sd of [1, -1]) { const q = sideOf(rt, i, sd * (rt.width / 2 + 3.2)); if (!inPlace(q.x, q.z)) add(q.x, q.z, (ctx) => { if (ctx.ok(q.x, q.z, 2.4)) ctx.at(q.x, q.z, q.rot, (b, rr) => ST.ichirizuka(b, rr, { text: kanjiNum(n) + '里' })); }); } }
    // 町石（高野山 町石道：一町ごと）
    if (rt.id === 'choishi') for (let s = 0, n = Math.floor(total / 10.9); s < total; s += 10.9, n--) { const i = idxAt(rt, s); const q = sideOf(rt, i, rt.width / 2 + 0.7); if (n > 0) add(q.x, q.z, (ctx) => ctx.at(q.x, q.z, q.rot, (b, rr) => { ST.choishi(b, rr, { text: kanjiNum(n) + '町' }); if (n % 12 === 0) b.poi('survey', 0, -1.2, { f: 'choishi' }); })); }
    // 地蔵・山の神・庚申塚
    for (let s = 80 + r() * 160; s < total; s += 170 + r() * 260) { const i = idxAt(rt, s); const q = sideOf(rt, i, (r() < 0.5 ? 1 : -1) * (rt.width / 2 + 1.3)); if (inPlace(q.x, q.z)) continue; const k = r(); add(q.x, q.z, (ctx) => { if (!ctx.ok(q.x, q.z, 1.2, true)) return; ctx.at(q.x, q.z, q.rot, (b, rr) => { if (k < 0.55) ST.jizo(b, rr, { n: k < 0.2 ? 6 : 1, roof: k < 0.3 }); else if (k < 0.75) { b.box('moss', 0, 0, 0, 0.6, 1.2, 0.3, 0, 0.04); b.panel(signMat('庚申', 'stone').name, 0, 0.2, -0.16, 0.4, 0.9, 0, true); b.solid(0, 0, 0.6, 0.3, 0, 1.2, 'stone'); b.poi('survey', 0, -1, { f: 'koshinzuka' }); } else { b.push(0, 0, 0, 0); ST.torii(b, rr, { s: 0.42, style: 'myojin' }); b.pop(); b.box('woodGrey', 0, 0.3, 1.2, 0.7, 0.7, 0.6); b.gable('hiwada', 0, 1.0, 1.2, 0.7, 0.6, 0.3, 0.25, 0.05, null, 0.2); b.box('stone', 0, 0, 1.2, 0.9, 0.3, 0.8); b.poi('survey', 0, -1.2, { f: 'yamanokami' }); } }); }); }
    // 峠の茶屋：道の高みで、集落から離れた所
    let last = -1e9;
    for (let i = 8; i < rt.n - 8; i++) { const y = rt.ys[i]; let peak = true; for (let j = 1; j <= 8; j++) if (rt.ys[i - j] > y || rt.ys[i + j] > y) { peak = false; break; } if (!peak || y - Math.min(rt.ys[Math.max(0, i - 40)], rt.ys[Math.min(rt.n - 1, i + 40)]) < 9 || rt.cum[i] - last < 420 || rt.k === 'trail') continue; const q = sideOf(rt, i, rt.width / 2 + 3.6); if (inPlace(q.x, q.z, 1.6)) continue; last = rt.cum[i]; add(q.x, q.z, (ctx) => { if (ctx.put(q.x, q.z, q.rot, 3.2, (b, rr) => { ST.chaya(b, rr, { roof: 'board', sign: '峠の茶屋' }); b.poi('survey', 3.4, -2.6, { f: 'chaya' }); })) { const j = sideOf(rt, i + 2, -(rt.width / 2 + 1.4)); ctx.at(j.x, j.z, j.rot, (b, rr) => ST.jizo(b, rr, { n: 1, roof: true })); } }); }
    // 石畳の調べ
    for (let i = 20; i < rt.n - 20; i += 70) if (rt.pave && rt.pave[i] && r() < 0.5) { const q = sideOf(rt, i, rt.width / 2 + 0.6); add(q.x, q.z, (ctx) => ctx.b.poi('survey', q.x - ctx.b.f.x, q.z - ctx.b.f.z, { f: 'ishidatami' }, HF.sample(q.x, q.z) - ctx.b.f.y)); }
    // 炭焼き窯（口熊野の山あい）
    if (rt.id === 'ryujin-kaido' || rt.id === 'nakahechi' || rt.id === 'hidaka-ryujin') for (let s = 300 + r() * 300; s < total; s += 500 + r() * 500) { const i = idxAt(rt, s); const q = sideOf(rt, i, (r() < 0.5 ? 1 : -1) * (rt.width / 2 + 9)); if (!inPlace(q.x, q.z, 1.3)) add(q.x, q.z, (ctx) => ctx.put(q.x, q.z, q.rot, 4.2, (b, rr) => ST.sumigama(b, rr))); }
  }
  for (const br of world.bridges) add(br.x, br.z, (ctx) => { const b = ctx.b; b.push(br.x - b.f.x, br.deckY - b.f.y, br.z - b.f.z, Math.atan2(br.dx, br.dz)); ST.bridge(b, br.len, Math.max(2.2, br.route.width)); b.poi('survey', 1.6, -br.len / 2 - 1.5, { f: 'bridge' }); b.pop(); });
  for (const fe of world.ferries) add(fe.x, fe.z, (ctx) => { // 渡し場：両岸に舟着き、片岸に番小屋
    for (const sg of [-1, 1]) { const d = fe.w / 2 + HF.riverBank(fe.w) * 0.45; const x = fe.x + fe.dx * sg * d, z = fe.z + fe.dz * sg * d; const b = ctx.b; b.push(x - b.f.x, fe.y + 0.05 - b.f.y, z - b.f.z, Math.atan2(fe.dx, fe.dz) + 0.5); ST.boat(b, ctx.r, { len: 7.5, w: 1.7 }); b.pop();
      const lx = fe.x + fe.dx * sg * (d + 5), lz = fe.z + fe.dz * sg * (d + 5); b.poi('ferry', lx - b.f.x, lz - b.f.z, { to: { x: fe.x - fe.dx * sg * (d + 5), z: fe.z - fe.dz * sg * (d + 5) }, river: fe.river?.name || '川', w: fe.w }, HF.sample(lx, lz) - b.f.y);
      if (sg < 0) { const hx = lx - fe.dz * 5, hz = lz + fe.dx * 5; if (ctx.ok(hx, hz, 2.4)) ctx.at(hx, hz, faceRot(fe.dz, -fe.dx), (bb, rr) => { ST.koya(bb, rr, { roof: 'thatch' }); bb.panel(signMat('渡し', 'flag').name, 2, 0.8, -1.4, 0.4, 1.1, 1, true); bb.poi('survey', 0, -2.4, { f: 'ferry' }); bb.poi('work', 1.6, -2.2, { job: 'ferry' }); }); } }
  });
  // 熊野川・北山川の筏
  for (const rv of world.rivers) if (rv.name === '熊野川' || rv.name === '北山川') for (let i = 40; i < rv.n - 20; i += 46) { const x = rv.p[i * 4], z = rv.p[i * 4 + 1], y = rv.p[i * 4 + 3]; const dx = rv.p[i * 4 + 4] - x, dz = rv.p[i * 4 + 5] - z; add(x, z, (ctx) => { const b = ctx.b; b.push(x - b.f.x, y - b.f.y, z - b.f.z, Math.atan2(dx, dz)); ST.ikada(b, ctx.r, { n: 7, len: 8 }); b.push(0, 0, 8.4, 0.06); ST.ikada(b, ctx.r, { n: 6, len: 8 }); b.pop(); b.poi('work', 0, 0, { job: 'ikada' }, 0.3); b.poi('survey', 0.6, 2, { f: 'ikada' }, 0.3); b.pop(); }); }
  return [...cells.values()];
}

export class Sites {
  constructor(scene) {
    initKit(); this.scene = scene; this.sites = []; this.active = new Set(); this.onBuilt = null; this.onRemoved = null;
    for (const p of world.places) this.sites.push({ id: p.id, place: p, x: p.x, z: p.z, R: Math.max(p.R, p.farm ? p.farm.r * 0.9 : 0) + 30, build: () => { const q = globalThis.KII?.state?.settings.quality; setDetail(q === 'low' || q === 'medium' || matchMedia('(pointer: coarse)').matches); return buildSettlement(p); } });
    for (const c of roadsideFeatures()) this.sites.push({ id: 'rs' + c.x + ',' + c.z, x: c.x, z: c.z, R: RS * 0.75, build: () => { const ctx = new Ctx({ x: c.x, z: c.z, y: HF.sample(c.x, c.z), R: RS, id: 'rs', f: [], t: 'road', s: 1 }, hashStr('rs' + c.x + c.z)); for (const f of c.list) { try { f.fn(ctx); } catch (e) { console.warn('roadside', e); } } return ctx.b; } });
  }
  // 1 回に 1 か所だけ建てる。force なら範囲内を全部
  update(px, pz, force = false) {
    let best = null, bd = 1e9;
    for (const s of this.sites) {
      const d = Math.hypot(px - s.x, pz - s.z) - s.R;
      if (s.data) { if (d > 560) this.remove(s); } else if (force && d < 60) this.make(s); else if (d < 400 && d < bd) { bd = d; best = s; }
    }
    if (best) this.make(best);
  }
  make(s) {
    let b; try { b = s.build(); } catch (e) { console.error('site build failed', s.id, e); s.data = { group: new THREE.Group(), solids: [], platforms: [], props: [], pois: [], lights: [], smokes: [] }; this.active.add(s); return; }
    const group = new THREE.Group(); b.finish(group); this.scene.add(group);
    s.data = { group, solids: b.solids, platforms: b.platforms, props: b.props, pois: b.pois, lights: b.lights, smokes: b.smokes, trees: b.trees };
    addSet(b.solids, b.platforms); this.active.add(s); if (this.onBuilt) this.onBuilt(s);
  }
  remove(s) {
    const d = s.data; if (!d) return; if (this.onRemoved) this.onRemoved(s);
    removeSet(d.solids, d.platforms); this.scene.remove(d.group); d.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    s.data = null; this.active.delete(s);
  }
}
