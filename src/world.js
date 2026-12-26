// 世界データ（地点・街道・川）を読み込み、地形の関数に登録する。
import * as HF from './heightfield.js';
import { WORLD_W, WORLD_D } from './config.js';

export const world = { places: [], placeById: {}, routes: [], routeById: {}, rivers: [], crossings: [], bridges: [], ferries: [], terraces: [] };

const R_BY_SIZE = [0, 34, 58, 92, 135];
const TYPE_R = { oji: 0.75, pass: 0.62, peak: 0.55, mark: 0.62, temple: 0.9, shrine: 0.9 };
export const ROAD_W = { kaido: 3.8, kodo: 2.5, trail: 1.7 };
const NO_FARM = { temple: 1, peak: 1, pass: 1, mark: 1 };

export async function loadWorld(url) {
  const data = await (await fetch(url)).json();
  // ── 川
  data.rivers.forEach((r, i) => {
    const p = r.p; const n = p.length / 4;
    world.rivers.push({ id: i, name: r.name || '', area: r.a, sea: r.sea, p, n });
    HF.addRiver(p, i);
  });
  // ── 地点と地ならし
  for (const p of data.places) {
    const R = Math.round(R_BY_SIZE[p.s] * (TYPE_R[p.t] || 1));
    const c = Math.max(0, HF.baseH(p.x, p.z));
    let mn = c, mx = c, sum = 0;
    for (let a = 0; a < 8; a++) { const h = Math.max(0, HF.baseH(p.x + Math.cos(a * 0.785) * R * 0.6, p.z + Math.sin(a * 0.785) * R * 0.6)); mn = Math.min(mn, h); mx = Math.max(mx, h); sum += h; }
    const relief = mx - mn;
    const steep = relief > R * 0.22;
    const small = p.t === 'peak' || p.t === 'pass' || p.t === 'mark';
    const h = Math.max(1.9, small ? c : c * 0.5 + (sum / 8) * 0.5);
    const place = { ...p, R, y: h, steep, relief };
    world.places.push(place); world.placeById[p.id] = place;
    HF.addPad({ x: p.x, z: p.z, r: R * (small ? 0.5 : 0.7), fall: R * (steep ? 1.0 : 0.8), h, k: steep ? 0.55 : 0.86 });
    if (p.id === 'tamaki') HF.addPad({ x: p.x - 44, z: p.z + 6, r: 27, fall: 26, h: Math.min(h, HF.baseH(p.x - 44, p.z + 6)), k: 0.96 }); // 社務所の建つ平地
    if (!NO_FARM[p.t]) {
      const terr = p.f.includes('terrace');
      // 耕地は、まわりでいちばん緩い側へ寄せる
      let bx = p.x, bz = p.z, bs = 1e9; const off = R * 0.9 + 40;
      for (let a = 0; a < 8; a++) {
        const x = p.x + Math.cos(a * 0.785) * off, z = p.z + Math.sin(a * 0.785) * off; const h0 = HF.baseH(x, z); if (h0 < 1.5) continue;
        const sl = Math.abs(HF.baseH(x + 12, z) - HF.baseH(x - 12, z)) + Math.abs(HF.baseH(x, z + 12) - HF.baseH(x, z - 12)) + Math.max(0, h0 - c) * 0.3;
        if (sl < bs) { bs = sl; bx = x; bz = z; }
      }
      const fr = terr ? 150 : (p.t === 'village' ? 105 : 80) + p.s * 18;
      HF.addFarm({ x: bx, z: bz, r: fr, step: terr ? 1.3 : 1.05 });
      place.farm = { x: bx, z: bz, r: fr }; if (terr) world.terraces.push(place.farm);
    }
  }
  // ── 街道：路面の高さを決める
  data.routes.forEach((r, ri) => {
    const p = r.p; const n = p.length / 2; const ys = new Float32Array(n);
    for (let i = 0; i < n; i++) { HF.sample(p[i * 2], p[i * 2 + 1], true); ys[i] = Math.max(HF.S.h, HF.S.water > -1e8 ? HF.S.water + 0.35 : -1e9, 0.6); }
    const pin = new Float32Array(n).fill(NaN);
    for (const c of data.crossings) {
      if (c.r !== r.id || c.w > 12) continue;
      const span = Math.ceil((c.w * 0.5 + HF.riverBank(c.w) * 0.6) / 6) + 1;
      for (let i = Math.max(0, c.i - span); i <= Math.min(n - 1, c.i + span + 1); i++) pin[i] = c.y + 0.85;
    }
    const sm = (win) => { const t = ys.slice(); for (let i = 0; i < n; i++) { let s = 0, k = 0; for (let j = Math.max(0, i - win); j <= Math.min(n - 1, i + win); j++) { s += t[j]; k++; } ys[i] = s / k; } };
    for (let i = 0; i < n; i++) if (!isNaN(pin[i])) ys[i] = pin[i];
    sm(4); sm(3);
    for (let i = 0; i < n; i++) if (!isNaN(pin[i])) ys[i] = pin[i];
    sm(1);
    const cum = new Float32Array(n);
    for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]);
    const route = { id: r.id, idx: ri, name: r.name, k: r.k, via: r.via, len: r.len, p, ys, n, cum, width: ROAD_W[r.k] };
    world.routes.push(route); world.routeById[r.id] = route;
    HF.addRoad(p, ys, route.width, ri);
  });
  // ── 渡河点：狭ければ橋、広ければ渡し
  for (const c of data.crossings) {
    const route = world.routeById[c.r]; if (!route) continue;
    const i = Math.min(route.n - 2, c.i); const dx = route.p[i * 2 + 2] - route.p[i * 2], dz = route.p[i * 2 + 3] - route.p[i * 2 + 1]; const l = Math.hypot(dx, dz) || 1;
    const o = { x: c.x, z: c.z, w: c.w, y: c.y, dx: dx / l, dz: dz / l, route, i, river: world.rivers[c.rv] };
    if (c.w <= 12) { o.len = c.w + HF.riverBank(c.w) * 1.2 + 2; o.deckY = c.y + 0.85; world.bridges.push(o); } else world.ferries.push(o);
    world.crossings.push(o);
  }
  for (const p of world.places) p.y = HF.sample(p.x, p.z);
  return world;
}

// いま居る地点（敷地の中なら返す）
export function placeAt(x, z, margin = 1.15) {
  let best = null, bd = 1e9;
  for (const p of world.places) { const d = Math.hypot(x - p.x, z - p.z) / (p.R * margin); if (d < 1 && d < bd) { bd = d; best = p; } }
  return best;
}
export function nearestPlace(x, z, filter) {
  let best = null, bd = 1e18;
  for (const p of world.places) { if (filter && !filter(p)) continue; const d = (x - p.x) ** 2 + (z - p.z) ** 2; if (d < bd) { bd = d; best = p; } }
  return best;
}
// 街道の上の位置（道のり s）から座標
export function routePoint(route, s, out) {
  const cum = route.cum; let lo = 0, hi = route.n - 1;
  if (s <= 0) s = 0; if (s >= cum[hi]) s = cum[hi] - 0.001;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
  const t = (s - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]); const p = route.p;
  out.x = p[lo * 2] + (p[hi * 2] - p[lo * 2]) * t; out.z = p[lo * 2 + 1] + (p[hi * 2 + 1] - p[lo * 2 + 1]) * t;
  out.y = route.ys[lo] + (route.ys[hi] - route.ys[lo]) * t;
  out.dx = p[hi * 2] - p[lo * 2]; out.dz = p[hi * 2 + 1] - p[lo * 2 + 1]; const l = Math.hypot(out.dx, out.dz) || 1; out.dx /= l; out.dz /= l; out.i = lo;
  return out;
}
export const inWorld = (x, z) => x > 30 && z > 30 && x < WORLD_W - 30 && z < WORLD_D - 30;
