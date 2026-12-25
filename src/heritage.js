// 社寺と城の造り。反りのある屋根、組物、二軒の垂木、柱間ごとの建具を部品として組む。
// どれも「正面が -z、中心が原点、地面が y=0」。寸法は実寸（m）。
import { MAT_INFO } from './kit.js';

// ───────── 面：縦横に並べた点から、なめらかな法線つきの面を張る。cols = [[点, u, v], …] の列の並び
function surf(b, mat, cols) {
  const B = b.B(mat), base = B.p.length / 3, nu = cols.length, nv = cols[0].length, o = b.o; const W = [], N = new Float32Array(nu * nv * 3);
  for (const c of cols) for (const q of c) W.push(b.w(q[0], q[1], q[2]));
  const idx = []; for (let i = 0; i + 1 < nu; i++) for (let j = 0; j + 1 < nv; j++) { const a = i * nv + j, d = a + nv; idx.push(a, d, d + 1, a, d + 1, a + 1); }
  for (let k = 0; k < idx.length; k += 3) { const A = W[idx[k]], P = W[idx[k + 1]], Q = W[idx[k + 2]]; const ux = P[0] - A[0], uy = P[1] - A[1], uz = P[2] - A[2], vx = Q[0] - A[0], vy = Q[1] - A[1], vz = Q[2] - A[2]; const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; for (let t = 0; t < 3; t++) for (let e = 0; e < 3; e++) N[idx[k + t] * 3 + e] += n[e]; }
  let k = 0; for (const c of cols) for (const q of c) { const P = W[k], l = Math.hypot(N[k * 3], N[k * 3 + 1], N[k * 3 + 2]) || 1; B.p.push(P[0] - o[0], P[1] - o[1], P[2] - o[2]); B.n.push(N[k * 3] / l, N[k * 3 + 1] / l, N[k * 3 + 2] / l); B.g.push(P[1] - b.g0 + 10); if (mat === 'hiwada' || mat === 'kokera') B.u.push(q[4], q[3]); else B.u.push(q[3], q[4]); k++; }
  for (const i of idx) B.i.push(base + i);
}
let LITE = 1; export const setDetail = (lite) => { LITE = lite ? 2 : 1; }; // 携帯では垂木と組物を間引く
const clamp = (x, a = 0, c = 1) => Math.max(a, Math.min(c, x));
// 本瓦の断面：平瓦の谷と、丸瓦の山（一筋 0.30 m）
const HON = [[0, -0.012], [0.3, 0.0], [0.34, 0.055], [0.5, 0.095], [0.66, 0.055], [0.7, 0.0]];

// ───────── 屋根。w,d = 柱の外法、over = 軒の出、y = 軒桁の高さ。
// type: 'hip' 寄棟 / 'pyramid' 宝形 / 'irimoya' 入母屋 / 'skirt' 裳階や塔の下層（inset まで） / 'gable' 切妻
export function roof(b, mat, cx, cz, y, w, d, o = {}) {
  const type = o.type || 'irimoya', over = o.over ?? 1.6, hw = w / 2 + over, hd = d / 2 + over, rise = o.rise ?? hd * 0.62, sori = o.sori ?? Math.min(0.7, hw * 0.045 + 0.12), cv = o.curve ?? 0.42, hon = mat === 'kawara', thick = o.thick ?? (hon ? 0.16 : mat === 'thatch' ? 0.55 : 0.3);
  const run = type === 'skirt' ? over + (o.inset || 0.4) : hd; const gin = type === 'irimoya' ? (o.gable ?? hd * 0.46) : 0; // gin = 妻の面までの入り
  const top = type === 'gable' ? hw : type === 'irimoya' ? hw - gin + (o.verge ?? 0.5) : 0;
  const drop = o.drop ?? over * rise / run * (1 - cv) * 0.72, ey = y - drop, T = MAT_INFO[mat]?.tile || 2;
  const H = (s) => { const t = clamp(s / run); return rise * ((1 - cv) * t + cv * t * t); };
  const lift = (e, s) => sori * Math.pow(clamp(e), 3.2) * Math.pow(1 - clamp(s / run), 1.6);
  const halfF = (s) => type === 'gable' ? hw : type === 'irimoya' ? (s < gin ? hw - s : top) : Math.max(hw - s, type === 'skirt' ? 0.05 : 0.02);
  // 一面を張る。dir 0 正面 1 右 2 背面 3 左
  const P = (dir, x, yy, s) => { const e = (dir & 1 ? hw : hd) - s; return dir === 0 ? [cx + x, yy, cz - e] : dir === 2 ? [cx - x, yy, cz + e] : dir === 1 ? [cx + e, yy, cz + x] : [cx - e, yy, cz - x]; };
  const face = (dir, half0, half, smax, nv = 9) => {
    const L = half0 * 2, step = hon ? 0.30 * LITE : Math.max(0.5, L / 26), n = Math.max(4, Math.round(L / step)); const PF = hon ? HON : [[0, 0]]; const cols = [];
    for (let i = 0; i <= n; i++) for (const [fx, bh] of i === n ? [PF[0]] : PF) {
      const x = -half0 + (i + fx) * L / n, ax = Math.abs(x); let sm = smax; if (type !== 'gable' && ax > half(smax)) { if (type === 'irimoya' && (dir & 1) === 0) sm = ax >= half0 - gin && ax > top ? half0 - ax : ax > half0 - gin ? half0 - ax : smax; else sm = Math.min(smax, half0 - ax); } sm = Math.max(sm, 0.001);
      const c = []; for (let j = 0; j <= nv; j++) { const s = sm * j / nv, e = ax / Math.max(half0 - s, 0.05); const q = P(dir, x, ey + H(s) + lift(type === 'gable' ? ax / hw : e, s) + bh, s); q.push(hon ? (i + fx) * LITE / 8 : x / T, hon ? s / 2.0 : s * 1.12 / T); c.push(q); } cols.push(c);
    } surf(b, mat, cols);
  };
  const smF = type === 'skirt' ? run : hd, smS = type === 'irimoya' ? gin : type === 'skirt' ? run : hw;
  if (type === 'irimoya') { // 下のすそと、棟まで上がる上の面に分けて張る
    const lo = (dir, h0) => face(dir, h0, (s) => h0 - s, gin, 5); lo(0, hw); lo(2, hw); lo(1, hd); lo(3, hd);
    for (const dir of [0, 2]) { const n = Math.max(4, Math.round(top * 2 / (hon ? 0.30 * LITE : 0.8))), cols = []; for (let i = 0; i <= n; i++) for (const [fx, bh] of i === n ? [HON[0]] : hon ? HON : [[0, 0]]) { const x = -top + (i + fx) * top * 2 / n, c = []; for (let j = 0; j <= 7; j++) { const s = gin - 0.02 + (hd - gin + 0.02) * j / 7; const q = P(dir, x, ey + H(s) + lift(Math.abs(x) / Math.max(hw - gin, 0.1), s) * 0.6 + bh + 0.01, s); q.push(hon ? (i + fx) * LITE / 8 : x / T, hon ? s / 2 : s * 1.12 / T); c.push(q); } cols.push(c); } surf(b, mat, cols); }
  } else { face(0, hw, (s) => halfF(s), smF); face(2, hw, (s) => halfF(s), smF); if (type !== 'gable') { const hs = (s) => Math.max(hd - s, 0.02); face(1, hd, hs, Math.min(smS, type === 'skirt' ? run : hd)); face(3, hd, hs, Math.min(smS, type === 'skirt' ? run : hd)); } }
  // 軒の厚み（檜皮は幾重にも葺き重ねた断面）と軒裏、二軒の垂木
  const dirs = type === 'gable' ? [0, 2] : [0, 1, 2, 3]; const wood = o.wood || 'beam', tip = o.tip || (wood === 'vermilion' ? 'gold' : 'white');
  for (const dir of dirs) {
    const h0 = dir & 1 ? hd : hw, n = Math.max(6, Math.round(h0 / 0.7)), f = [], u = []; const Y = (x, s) => ey + H(s) + lift(Math.abs(x) / Math.max(type === 'gable' ? hw : h0 - s, 0.05), s);
    for (let i = 0; i <= n; i++) { const x = -h0 + h0 * 2 * i / n, a = P(dir, x, Y(x, 0) - thick, 0.05), c = P(dir, x, Y(x, 0) + 0.005, 0); a.push(x / T, 0); c.push(x / T, thick * 1.6 / T); f.push([a, c]); const s1 = Math.min(over + 0.25, type === 'gable' ? 9 : Math.max(h0 - Math.abs(x), 0.04)), g = P(dir, x, Y(x, 0) - thick, 0.05), k = P(dir, x, Y(x, s1) - thick - 0.05, s1); g.push(x / 2, 0); k.push(x / 2, s1 / 2); u.push([k, g]); }
    surf(b, mat, f); surf(b, wood, u);
    if (o.rafters !== false && over > 0.5) { const sp = (o.spacing || 0.36) * LITE, m = Math.round((h0 * 2 - 0.3) / sp), t = o.rt || 0.1; for (let i = 0; i <= m; i++) { const x = -h0 + 0.15 + (h0 * 2 - 0.3) * i / m, lim = type === 'gable' ? 9 : h0 - Math.abs(x); if (lim < 0.25) continue; const s1 = Math.min(over + 0.1, lim), sm = Math.min(over * 0.42, lim); const yy = (s) => Y(x, s) - thick - 0.06; b.beam(wood, P(dir, x, yy(0.12), 0.12), P(dir, x, yy(sm), sm), t); if (lim > over * 0.42 + 0.1) b.beam(wood, P(dir, x, yy(sm) - 0.11, sm * 0.92), P(dir, x, yy(s1) - 0.11, s1), t * 1.1); const q = P(dir, x, yy(0.12) - t * 0.42, 0.11), e = P(dir, x, 0, 0.13); const dx = t * 0.44, hx = dir & 1 ? 0 : dx, hz = dir & 1 ? dx : 0; if (o.tips !== false && LITE === 1) b.box(tip, q[0], q[1], q[2], hx ? t * 0.9 : 0.02, t * 0.84, hz ? t * 0.9 : 0.02); } }
    { const seg = 10; for (let i = 0; i < seg; i++) { const x0 = -h0 + 0.1 + (h0 * 2 - 0.2) * i / seg, x1 = -h0 + 0.1 + (h0 * 2 - 0.2) * (i + 1) / seg; b.beam(wood, P(dir, x0, Y(x0, 0) - thick - 0.02, 0.08), P(dir, x1, Y(x1, 0) - thick - 0.02, 0.08), 0.12); } }
  }
  // 隅棟
  const ridgeMat = hon ? 'ibushi' : mat; const yR = ey + rise;
  if (type !== 'gable') { const sE = type === 'irimoya' ? gin : type === 'skirt' ? run : Math.min(hw, hd); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { let p0 = null; for (let j = 0; j <= 7; j++) { const s = sE * j / 7, q = [cx + sx * (hw - s), ey + H(s) + lift(1, s) + (hon ? 0.14 : 0.05), cz + sz * (hd - s)]; if (p0) { b.beam(ridgeMat, p0, q, hon ? 0.26 : 0.2); if (hon) b.beam('ibushi', [p0[0], p0[1] + 0.16, p0[2]], [q[0], q[1] + 0.16, q[2]], 0.15); } p0 = q; } if (hon) { const q = [cx + sx * hw * 0.985, ey + sori + 0.3, cz + sz * hd * 0.985]; b.box('ibushi', q[0], q[1] - 0.25, q[2], 0.34, 0.5, 0.34, 0.785); } b.beam(wood, [cx + sx * (hw - 0.05), ey + sori - thick - 0.12, cz + sz * (hd - 0.05)], [cx + sx * (w / 2), ey + H(over) - thick - 0.16, cz + sz * (d / 2)], 0.24); } }
  // 大棟
  const rl = type === 'gable' ? hw : type === 'irimoya' ? top : type === 'hip' ? hw - hd : 0;
  if (rl > 0.3) {
    const rh = o.ridgeH ?? (hon ? 0.55 : 0.4);
    if (hon) { for (let q = 0; q < 4; q++) b.box('ibushi', cx, yR - 0.05 + q * rh / 4, cz, rl * 2 - 0.05 * q, rh / 4 - 0.025, 0.5 - q * 0.06); b.box('ibushi', cx, yR - 0.05 + rh, cz, rl * 2, 0.14, 0.2); for (const s of [-1, 1]) { b.box('ibushi', cx + s * rl, yR - 0.35, cz, 0.16, rh + 0.75, 0.75, 0, 0.12); b.ball('ibushi', cx + s * (rl + 0.05), yR + rh + 0.4, cz, 0.12, 0.3, 0.16); } }
    else { b.box(o.ridgeMat || 'hiwada', cx, yR - 0.12, cz, rl * 2 + 0.1, 0.3, 0.62); b.box(o.ridgeMat === 'gold' ? 'gold' : 'sumi', cx, yR + 0.16, cz, rl * 2 + 0.2, rh * 0.6, 0.34); b.box('gold', cx, yR + 0.16 + rh * 0.2, cz, rl * 2 + 0.23, 0.05, 0.36); }
  }
  // 妻：破風板、懸魚、狐格子
  if (type === 'irimoya' || type === 'gable') {
    const s0 = type === 'gable' ? 0 : gin, xw = type === 'gable' ? w / 2 : top - (o.verge ?? 0.5) - 0.1, yB = ey + H(s0);
    for (const sg of [-1, 1]) {
      const xf = cx + sg * (type === 'gable' ? hw : top) - sg * 0.04; const cL = [], n = 8, z = (s) => hd - s;
      for (const sz of [-1, 1]) for (let j = 0; j < n; j++) { const a = s0 + (hd - s0) * j / n, c = s0 + (hd - s0) * (j + 1) / n; const ya = ey + H(a) + (type === 'gable' ? lift(1, a) : lift(1, a) * 0.6), yc = ey + H(c) + (type === 'gable' ? lift(1, c) : lift(1, c) * 0.6); const bh = 0.36 + 0.14 * (1 - j / n); b.quad(wood, [xf, ya - bh, cz + sz * z(a)], [xf, yc - 0.40, cz + sz * z(c)], [xf, yc - 0.02, cz + sz * z(c)], [xf, ya - 0.02, cz + sz * z(a)]); if (hon) b.beam('ibushi', [xf - sg * 0.12, ya + 0.1, cz + sz * z(a)], [xf - sg * 0.12, yc + 0.1, cz + sz * z(c)], 0.2); const wa = [cx + sg * xw, Math.max(yB - (type === 'gable' ? drop * 0 + 0.0 : 0.1), y - 0.01 * 0), cz + sz * z(a)], wy = type === 'gable' ? y - (o.wallDown || 0) : yB - 0.1; if (z(a) <= d / 2 + 0.01 || type === 'irimoya') b.quad(o.gableMat || 'plaster', [cx + sg * xw, wy, cz + sz * z(a)], [cx + sg * xw, wy, cz + sz * z(c)], [cx + sg * xw, Math.max(wy, yc - thick), cz + sz * z(c)], [cx + sg * xw, Math.max(wy, ya - thick), cz + sz * z(a)]); }
      const gh = yR - yB, m = Math.max(3, Math.round((hd - s0) * 2 / 0.32)); if (type === 'irimoya' && o.kitsune !== false) for (let i = 1; i < m; i++) { const zz = -(hd - s0) + (hd - s0) * 2 * i / m, hh = H(hd - Math.abs(zz)) - H(s0) - 0.35; if (hh > 0.1) b.box(wood, cx + sg * (xw + 0.05), yB, cz + zz, 0.05, hh, 0.07); }
      b.box(wood, cx + sg * (xw + 0.08), yB + gh * 0.30, cz, 0.12, 0.2, (hd - s0) * 1.25); b.box(wood, cx + sg * (xw + 0.08), yB + gh * 0.30, cz, 0.14, gh * 0.55, 0.2);
      const k = clamp(hd * 0.09, 0.25, 0.8); b.ball(wood === 'vermilion' ? 'gold' : 'white', xf + sg * 0.04, yR - 0.5 - k * 0.6, cz, 0.05, k * 0.75, k * 0.5); b.ball(wood === 'vermilion' ? 'gold' : 'white', xf + sg * 0.04, yR - 0.5 - k * 1.3, cz, 0.05, k * 0.4, k * 0.28);
    }
  }
  return { top: yR, eave: ey, H, run };
}

// ───────── 組物。steps = 手先の数（0 舟肘木 / 1 出組 / 2 二手先 / 3 三手先）
function tokyo(b, mat, x, y, z, dx, dz, steps, u) {
  const tx = -dz, tz = dx; const bx = (px, py, pz, lx, ly, lz) => b.box(mat, px, py, pz, lx, ly, lz); const along = (l, t) => [Math.abs(tx) * l + Math.abs(dx) * t, Math.abs(tz) * l + Math.abs(dz) * t], out = (l, t) => [Math.abs(dx) * l + Math.abs(tx) * t, Math.abs(dz) * l + Math.abs(tz) * t];
  b.box(mat, x, y, z, u * 1.5, u * 0.9, u * 1.5, 0, -0.12);
  for (let k = 0; k <= steps; k++) { const px = x + dx * u * 1.5 * k, pz = z + dz * u * 1.5 * k, py = y + u * (0.9 + k * 1.05); const [ax, az] = along(u * 4.2, u * 0.62); bx(px, py, pz, ax, u * 0.62, az); if (LITE === 1) for (const s of [-1, 0, 1]) b.box(mat, px + tx * s * u * 1.7, py + u * 0.6, pz + tz * s * u * 1.7, u * 0.85, u * 0.48, u * 0.85, 0, -0.1); if (k < steps) { const [ox, oz] = out(u * 3.4, u * 0.62); bx(px + dx * u * 0.7, py, pz + dz * u * 0.7, ox, u * 0.62, oz); } }
}
// ───────── 軸部。bx / bz = 柱間の寸法の並び。fit = 面ごとの建具 'door' 'renji' 'shitomi' 'wall' 'open' 'kato'
export function frame(b, y, bx, bz, h, o = {}) {
  const sum = (a) => a.reduce((p, q) => p + q, 0), w = sum(bx), d = sum(bz), body = o.body || 'wood', wall = o.wall || 'plaster', r = o.col ?? 0.19, st = o.steps ?? 1, u = o.u ?? r * 0.85, bh = u * (0.9 + (st + 1) * 1.05) + 0.02;
  const xs = [-w / 2], zs = [-d / 2]; for (const q of bx) xs.push(xs[xs.length - 1] + q); for (const q of bz) zs.push(zs[zs.length - 1] + q); const hc = h - bh;
  const col = (x, z) => { if (o.square) b.box(body, x, y, z, r * 1.8, hc, r * 1.8); else b.cyl(body, x, y, z, r, r * 0.95, hc, 14, false); if (o.stone !== false) b.cyl('stoneFlat', x, y - 0.02, z, r * 1.7, r * 1.5, 0.1, 12); };
  for (const x of xs) for (const z of [zs[0], zs[zs.length - 1]]) col(x, z); for (const z of zs.slice(1, -1)) for (const x of [xs[0], xs[xs.length - 1]]) col(x, z);
  const F = [[xs, -d / 2, 0, -1, o.front], [xs, d / 2, 0, 1, o.back || o.side], [zs, w / 2, 1, 0, o.side], [zs, -w / 2, -1, 0, o.side]];
  for (const [g, c, dx, dz, kinds] of F) {
    const isX = dz !== 0, L = isX ? w : d; const at = (t, e) => isX ? [t, c + dz * e] : [c + dx * e, t]; const bar = (yy, hh, t, m = body, ext = 0.25) => { const q = at(0, 0); b.box(m, q[0], yy, q[1], isX ? L + ext * 2 : t, hh, isX ? t : L + ext * 2); };
    bar(y + hc - r * 1.5, r * 1.5, r * 1.1); bar(y + hc, r * 0.55, r * 2.3, body, 0.3); if (o.nageshi !== false) { bar(y + hc * 0.74, r * 0.9, r * 2.25, body, 0.05); bar(y, r * 1.1, r * 2.25, body, 0.05); }
    { const q = at(0, -0.02); b.box(wall, q[0], y + hc + r * 0.5, q[1], isX ? L : 0.1, bh + 0.06, isX ? 0.1 : L); }
    for (let i = 0; i + 1 < g.length; i++) {
      const bw = g[i + 1] - g[i], m = (g[i] + g[i + 1]) / 2, n = g.length - 1, k = Array.isArray(kinds) ? kinds[i] : kinds || 'wall', y0 = y + r * 1.1, y1 = y + hc * 0.74, ih = y1 - y0, iw = bw - r * 2; const face = dz < 0 ? 0 : dx > 0 ? 1 : dz > 0 ? 2 : 3; const pn = (mat, t, yy, ww, hh, e) => { const q = at(t, e); b.panel(mat, q[0], yy, q[1], ww, hh, face); }; const bx2 = (mat, t, yy, ww, hh, e, th) => { const q = at(t, e); b.box(mat, q[0], yy, q[1], isX ? ww : th, hh, isX ? th : ww); };
      bx2(k === 'open' ? body : wall, m, y1 - 0.02, iw, hc - (y1 - y) - r * 1.3, 0, k === 'open' ? 0.04 : 0.1);
      if (k === 'open') continue;
      if (k === 'wall') { bx2(wall, m, y0, iw, ih, 0, 0.1); continue; }
      if (k === 'board') { bx2(body, m, y0, iw, ih, 0, 0.1); for (let j = 1; j < iw / 0.32; j++) bx2(body, m - iw / 2 + j * 0.32, y0, 0.03, ih, 0.06, 0.03); continue; }
      if (k === 'door') { bx2('dark', m, y0, 0.01, 0.01, 0, 0.01); for (const s of [-1, 1]) { const lw = iw / 2 - 0.05, lx = m + s * iw / 4; bx2(o.door || body, lx, y0, lw, ih, 0.02, 0.07); for (const q of [0, 1]) bx2(o.door || body, lx + (q ? 1 : -1) * (lw / 2 - 0.06), y0, 0.12, ih, 0.06, 0.05); for (const q of [0, 0.36, 0.7, 1]) bx2(o.door || body, lx, y0 + (ih - 0.12) * q, lw, 0.12, 0.06, 0.05); bx2(o.door || body, lx, y0, 0.08, ih, 0.055, 0.04); for (const q of [0.05, 0.4, 0.74]) bx2(o.metal || 'bronze', lx + s * (lw / 2 - 0.12), y0 + ih * q + 0.05, 0.2, 0.1, 0.09, 0.02); } continue; }
      if (k === 'shitomi') { bx2(body, m, y0, iw, ih, 0, 0.05); const a = Math.round(iw / 0.2), c2 = Math.round(ih / 0.2); for (let j = 0; j <= a; j++) bx2(body, m - iw / 2 + iw * j / a, y0, 0.035, ih, 0.05, 0.04); for (let j = 0; j <= c2; j++) bx2(body, m, y0 + (ih - 0.035) * j / c2, iw, 0.035, 0.05, 0.035); bx2(body, m, y0 + ih * 0.5, iw, 0.1, 0.06, 0.06); continue; }
      if (k === 'renji') { bx2(wall, m, y0, iw, ih, 0, 0.08); const wh = ih * 0.5, wy = y0 + ih * 0.42, ww = iw * 0.72; bx2('sumi', m, wy, ww, wh, 0.045, 0.02); for (let j = 0; j < ww / 0.11; j++) bx2(o.renji || 'green', m - ww / 2 + 0.055 + j * 0.11, wy, 0.055, wh, 0.07, 0.055); for (const q of [-1, 1]) bx2(body, m + q * ww / 2, wy - 0.06, 0.1, wh + 0.12, 0.07, 0.09); for (const q of [0, 1]) bx2(body, m, wy + q * wh - 0.05, ww + 0.1, 0.1, 0.07, 0.09); continue; }
      if (k === 'kato') { bx2(wall, m, y0, iw, ih, 0, 0.08); pn('dark', m, y0 + ih * 0.35, iw * 0.44, ih * 0.5, 0.06); for (const q of [-1, 1]) bx2('sumi', m + q * iw * 0.23, y0 + ih * 0.32, 0.08, ih * 0.5, 0.07, 0.05); bx2('sumi', m, y0 + ih * 0.83, iw * 0.36, 0.08, 0.07, 0.05); continue; }
    }
    // 組物を柱の上に。詰組なら柱の間にも
    const ts = [...g]; if (o.tsume) for (let i = 0; i + 1 < g.length; i++) ts.push((g[i] + g[i + 1]) / 2); for (const t of ts) { const q = at(t, 0); tokyo(b, body, q[0], y + hc + r * 0.55, q[1], dx, dz, st, u); if (!o.tsume) continue; }
    if (!o.tsume && st > 0) for (let i = 0; i + 1 < g.length; i++) { const q = at((g[i] + g[i + 1]) / 2, 0.06); b.box(body, q[0], y + hc + r * 0.55, q[1], isX ? u * 1.1 : 0.1, bh * 0.55, isX ? 0.1 : u * 1.1, 0, 0.1); }
    if (st > 0) { const q = at(0, u * 1.5 * st); b.box(body, q[0], y + h - u * 0.25, q[1], isX ? L + u * 3 * st + 0.4 : u, u, isX ? u : L + u * 3 * st + 0.4); }
  }
  return { w, d, hc, reach: u * 1.5 * st };
}
// 縁と高欄。gap = 正面の階のぶんを空ける幅
export function veranda(b, y, w, d, ew, o = {}) {
  const W = w + ew * 2, D = d + ew * 2, m = o.mat || 'woodH', rl = o.rail || m; b.box(m, 0, y - 0.14, 0, W, 0.14, D); b.platform(0, 0, W, D, y); const n = Math.round(W / 1.9), nz = Math.round(D / 1.9);
  for (let i = 0; i <= n; i++) for (const s of [-1, 1]) b.box(o.post || 'beam', -W / 2 + 0.12 + (W - 0.24) * i / n, o.y0 ?? 0, s * (D / 2 - 0.12), 0.16, y - 0.14 - (o.y0 ?? 0), 0.16); for (let i = 1; i < nz; i++) for (const s of [-1, 1]) b.box(o.post || 'beam', s * (W / 2 - 0.12), o.y0 ?? 0, -D / 2 + 0.12 + (D - 0.24) * i / nz, 0.16, y - 0.14 - (o.y0 ?? 0), 0.16);
  if (o.kouran === false) return; const gap = o.gap || 0;
  const run = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), ex = 0.18, ux = (x1 - x0) / L, uz = (z1 - z0) / L; for (const [yy, t] of [[0.06, 0.09], [0.38, 0.06], [0.74, 0.09]]) b.beam(rl, [x0 - ux * (yy > 0.7 ? ex : 0), y + yy, z0 - uz * (yy > 0.7 ? ex : 0)], [x1 + ux * (yy > 0.7 ? ex : 0), y + yy, z1 + uz * (yy > 0.7 ? ex : 0)], t); const k = Math.max(1, Math.round(L / 1.6)); for (let i = 0; i <= k; i++) b.box(rl, x0 + (x1 - x0) * i / k, y, z0 + (z1 - z0) * i / k, 0.08, 0.72, 0.08); b.solid((x0 + x1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0) + 0.1, Math.abs(z1 - z0) + 0.1, y, y + 0.8, 'wood'); };
  const X = W / 2 - 0.1, Z = D / 2 - 0.1; if (gap) { run(-X, -Z, -gap / 2, -Z); run(gap / 2, -Z, X, -Z); for (const s of [-1, 1]) { b.box(rl, s * gap / 2, y, -Z, 0.16, 0.95, 0.16); b.ball(o.giboshi || 'bronze', s * gap / 2, y + 1.05, -Z, 0.1, 0.14); } } else run(-X, -Z, X, -Z);
  run(X, -Z, X, Z); run(-X, Z, X, Z); run(-X, -Z, -X, Z);
}
export function kidan(b, w, d, h, mat = 'stone') { b.box(mat, 0, -2.2, 0, w, 2.2 + h - 0.16, d, 0, 0.012); b.box('stoneFlat', 0, h - 0.16, 0, w + 0.12, 0.16, d + 0.12); b.platform(0, 0, w + 0.1, d + 0.1, h); }
// 相輪
export function sorin(b, y, H, r = 0.45) {
  b.box('bronze', 0, y, 0, r * 2.2, H * 0.06, r * 2.2); b.ball('bronze', 0, y + H * 0.08, 0, r * 0.8, H * 0.04); b.cyl('bronze', 0, y, 0, r * 0.16, r * 0.1, H * 0.95, 8);
  for (let i = 0; i < 9; i++) { const R = r * (1 - i * 0.055), yy = y + H * (0.17 + i * 0.058); b.cyl('bronze', 0, yy, 0, R, R, H * 0.017, 16); }
  for (let f = 0; f < 4; f++) { const a = f * 1.5708; for (let j = 0; j < 4; j++) { const s = r * (0.9 - j * 0.2); b.box('bronze', Math.cos(a) * s * 0.5, y + H * (0.71 + j * 0.035), Math.sin(a) * s * 0.5, Math.abs(Math.cos(a)) * s + 0.02, H * 0.028, Math.abs(Math.sin(a)) * s + 0.02); } } b.ball('gold', 0, y + H * 0.89, 0, r * 0.26); b.ball('gold', 0, y + H * 0.96, 0, r * 0.3, r * 0.42);
}
export const bays = (n, mid, side = mid) => { const a = Array(n).fill(side); if (n & 1) a[n >> 1] = mid; return a; };

const alter = (b, z, o) => b.poi('altar', 0, z, { kind: o.kind || 'temple', stamp: o.stamp });
const steps = (b, w, y, z1, mat = 'stoneFlat', run = 0.36) => { const n = Math.max(1, Math.round(y / 0.19)); b.stairs(mat, 0, 0, z1 - n * run, w, n, y / n, run); b.box('stone', 0, -3, z1 - n * run / 2, w + 0.5, 3.02, n * run + 0.2); for (const s of [-1, 1]) b.box(mat, s * (w / 2 + 0.14), 0, z1 - n * run / 2, 0.28, y * 0.5, n * run); };
// 唐破風：正面の軒を弓なりに起こす飾り屋根
function karahafu(b, mat, y, z, w, dep, h, wood) { const cols = [], lo = []; for (let i = 0; i <= 20; i++) { const t = i / 10 - 1, yy = y + h * (Math.cos(t * Math.PI) * 0.5 + 0.5) * 1.0 + (Math.abs(t) > 0.85 ? (Math.abs(t) - 0.85) * 0.8 : 0), x = t * w / 2; cols.push([[x, yy, z - dep, x / 1.7, 0], [x, yy, z, x / 1.7, dep / 1.7]]); lo.push([[x, yy - 0.34, z - dep, x / 2, 0], [x, yy, z - dep, x / 2, 0.2]]); } surf(b, mat, cols); surf(b, wood, lo); surf(b, wood, cols.map((c) => [[c[0][0], y - 0.12, z - dep + 0.28, c[0][0] / 2, 0], [c[0][0], c[0][1] - 0.3, z - dep + 0.28, c[0][0] / 2, 0.4]])); b.ball('white', 0, y + h - 0.62, z - dep - 0.03, 0.22, 0.26, 0.04); b.box(mat, 0, y + h - 0.02, z - dep / 2, 0.4, 0.3, dep + 0.2); }

export const HERITAGE = {
  // 仏堂。入母屋の大屋根、縁、向拝。nx,nz = 間数、w,d = 桁行・梁間
  butsudo(b, o = {}) {
    const nx = o.nx || 5, nz = o.nz || 5, w = o.w || 11, d = o.d || 10, h = o.h || 4.2, body = o.body || 'wood', mat = o.roof || 'kawara', base = o.base ?? 0.6, fl = base + (o.floor ?? 0.7); const mid = o.mid || 1.18, cw = w / (nx - 1 + mid), bx = Array(nx).fill(cw); bx[nx >> 1] = cw * mid; const bz = Array(nz).fill(d / nz);
    kidan(b, w + (o.apron || 5), d + (o.apron || 5), base); const ew = o.ew ?? 1.5, front = o.front || bx.map((_, i) => (Math.abs(i - (nx >> 1)) <= (nx > 5 ? 1 : 0) ? 'door' : 'shitomi')), side = o.side || bz.map((_, i) => (i === 0 || i === bz.length - 1 ? 'door' : i % 2 ? 'renji' : 'wall')); if (o.floor !== 0) veranda(b, fl, w, d, ew, { y0: base, gap: o.stairX ? 0 : w * 0.3, rail: o.rail || (body === 'vermilion' ? 'vermilion' : 'beam'), post: o.rail || 'beam' });
    const F = frame(b, fl, bx, bz, h, { body, front, side, back: bx.map((_, i) => (i === nx >> 1 ? 'door' : 'wall')), wall: o.wall, steps: o.steps ?? 1, col: o.col || 0.2, tsume: o.tsume, renji: o.renji, door: o.door });
    const over = o.over ?? 2.2, R = roof(b, mat, 0, 0, fl + h, w, d, { type: o.type || 'irimoya', over, rise: o.rise ?? (d / 2 + over) * 0.66, wood: body === 'vermilion' ? 'vermilion' : 'beam', gableMat: o.gableMat || (body === 'vermilion' ? 'plaster' : 'wood'), gable: o.gable, rt: 0.11 });
    if (o.kohai !== 0) { // 向拝：大屋根の正面から前へのびる
      const kw = o.kohai || cw * mid * 1.9, kd = o.kd || 2.6, z0 = -d / 2 - over + 0.4, z1 = -d / 2 - ew - kd, ky = R.eave + 0.55, k1 = R.eave - 0.35; const cols = [], hon = mat === 'kawara'; const n = Math.round((kw + 1.6) / (hon ? 0.3 : 0.6)); for (let i = 0; i <= n; i++) for (const [fx, bh] of hon && i < n ? HON : [[0, 0]]) { const x = -kw / 2 - 0.8 + (i + fx) * (kw + 1.6) / n; const c = []; for (let j = 0; j <= 5; j++) { const t = j / 5; c.push([x, k1 + (ky - k1) * (t * 0.7 + t * t * 0.3) + 0.12 * Math.pow(Math.abs(x) / (kw / 2 + 0.8), 3) * (1 - t) + bh + 0.05, z1 - 0.9 + (z0 + 0.9 - z1 + 0.9) * t, hon ? (i + fx) * LITE / 8 : x / 1.7, t * 1.6]); } cols.push(c); } surf(b, mat, cols); surf(b, 'beam', cols.map((c) => c.map((q) => [q[0], q[1] - 0.28, q[2] + 0.04, q[0] / 2, q[4]]))); surf(b, mat, cols.map((c) => [[c[0][0], c[0][1] - 0.28, c[0][2] + 0.03, c[0][3], 0], [c[0][0], c[0][1], c[0][2], c[0][3], 0.2]]));
      for (const s of o.kcol === 4 ? [-1, -0.36, 0.36, 1] : [-1, 1]) { b.box('stoneFlat', s * kw / 2, 0, z1, 0.6, 0.25, 0.6); b.box(body, s * kw / 2, 0.25, z1, 0.3, k1 - 0.75, 0.3); tokyo(b, body, s * kw / 2, k1 - 0.55, z1, 0, -1, 0, 0.2); b.solid(s * kw / 2, z1, 0.4, 0.4, 0, k1, 'wood'); } b.box(body, 0, k1 - 1.1, z1, kw + 0.9, 0.36, 0.26); b.box('white', 0, k1 - 0.7, z1, 0.9, 0.36, 0.12, 0, 0.08); if (o.kara) karahafu(b, mat, k1 - 0.02, z1 + 0.5, kw * 0.8, 1.6, 1.1, body);
    }
    b.push(o.stairX || 0, 0, 0, 0); steps(b, w * (o.stairX ? 0.16 : 0.28), fl, -d / 2 - ew, o.floor === 0 || o.stairX ? 'stoneFlat' : 'woodH'); b.pop(); b.prop('saisen', 0, fl, -d / 2 - 0.6); b.prop('waniguchi', 0, fl + h - 0.5, -d / 2 - 0.7, 0, { len: h - 1.6 }); const zf = -d / 2 - ew - 4.6; b.prop('koro', 0, 0, zf); b.smoke(0, 1.1, zf, 'incense', 0.5);
    b.solid(0, 0, w, d, 0, R.top, 'wood'); alter(b, zf + 1.6, o); if (o.lights) for (let i = 0; i < 4; i++) b.light((i - 1.5) * w / 4, fl + 2.4, -d / 2 - 1, 0xffb060, 0.5); return { w: w + 5, d: d + 5, top: R.top };
  },
  // 層塔。w0 = 初重の一辺、H = 総高
  sotou(b, o = {}) {
    const n = o.tiers || 3, w0 = o.w || 4.6, H = o.H || 20, body = o.body || 'vermilion', mat = o.roof || 'hiwada', base = o.base ?? 0.9, dec = o.dec ?? 0.9; kidan(b, w0 + 2.6, w0 + 2.6, base); const sH = H * (o.sr ?? 0.29), tot = H - sH - base; let ws = [], y = base; for (let i = 0; i < n; i++) ws.push(w0 * Math.pow(dec, i)); const h1 = tot * (n === 5 ? 0.265 : 0.36), hr = (tot - h1) / (n - 1 + 0.55);
    for (let i = 0; i < n; i++) {
      const w = ws[i], last = i === n - 1, hs = i === 0 ? h1 * 0.80 : hr * 0.62, over = w * (o.eave ?? 0.46) * (1 - i * 0.02) + 0.35; const bx = [w * 0.31, w * 0.38, w * 0.31]; const st = o.steps ?? 3, u = w0 * (o.us ?? 0.021);
      if (i > 0) { b.box(body, 0, y - 0.1, 0, w + 0.9, 0.14, w + 0.9); for (const [q, t] of [[0.25, 0.05], [0.5, 0.07]]) for (const s of [-1, 1]) { b.box(body, 0, y + q, s * (w / 2 + 0.4), w + 1.0, t, t); b.box(body, s * (w / 2 + 0.4), y + q, 0, t, t, w + 1.0); } }
      frame(b, y, bx, bx, hs, { body, front: ['renji', 'door', 'renji'], side: ['renji', 'door', 'renji'], back: ['renji', 'door', 'renji'], steps: st, u, col: w0 * (0.038 - i * 0.002), stone: i === 0, renji: o.renji });
      y += hs; const nextTop = i === 0 ? h1 * 0.2 + hr * 0.02 : hr * 0.38; const R = roof(b, mat, 0, 0, y, w, w, { type: last ? 'pyramid' : 'skirt', over, inset: last ? 0 : (w - (ws[i + 1] || 0)) / 2 + 0.25, rise: last ? hr * 0.55 + over * 0.45 : nextTop + over * 0.24, wood: body === 'vermilion' ? 'vermilion' : 'beam', sori: w * 0.05 + 0.1, spacing: 0.24, rt: 0.075, thick: mat === 'kawara' ? 0.13 : 0.22, curve: 0.35 }); y = last ? R.top : R.top + 0.05;
      const e = w / 2 + over - 0.15; for (const sx of [-1, 1]) for (const sz of [-1, 1]) { b.cyl('bronze', sx * e, R.eave - 0.35, sz * e, 0.09, 0.05, 0.22, 8); }
    }
    sorin(b, y - 0.1, base + H - y + 0.1 - base, w0 * 0.1); steps(b, w0 * 0.4, base, -w0 / 2 - 1.3); b.solid(0, 0, w0, w0, 0, y, 'wood'); if (o.stamp !== undefined) alter(b, -w0 / 2 - 3, o); return { w: w0 + 2.6, d: w0 + 2.6, h: H };
  },
  // 多宝塔。nb = 初重の柱間の数（根来の大塔は五間）
  tahoto(b, o = {}) {
    const nb = o.nb || 3, w = o.w || 4.8, H = o.H || 15, body = o.body || 'vermilion', mat = o.roof || 'hiwada', base = o.base ?? w * 0.08 + 0.3, big = w > 8; if (!o.engawa) kidan(b, w + w * 0.34 + 1.4, w + w * 0.34 + 1.4, base); else { b.box('plaster', 0, -2, 0, w + 1.5, 2 + base + 0.05, w + 1.5, 0, 0.03); veranda(b, base + 0.25, w, w, 2.1, { y0: 0, gap: w * 0.26, rail: 'beam', post: 'beam' }); } const wd = body === 'vermilion' ? 'vermilion' : 'beam';
    const h1 = H * 0.235, fl = base + (big ? 0.25 : 0.55); if (!big) veranda(b, fl, w, w, 0.95, { y0: base, kouran: false }); const mid = nb >> 1, bx = bays(nb, w / nb * 1.16, w / nb * (nb - 1.16) / (nb - 1)), kinds = bx.map((_, i) => (i === mid || (nb === 5 && Math.abs(i - mid) === 1) ? 'door' : 'renji')); const F = frame(b, fl, bx, bx, h1, { body, front: kinds, side: kinds, back: kinds, steps: big ? 2 : 1, col: w * 0.021 + 0.05, renji: o.renji });
    const over = w * 0.235 + 0.5, y1 = fl + h1, inset = w * 0.21; const R = roof(b, mat, 0, 0, y1, w, w, { type: 'skirt', over, inset, rise: (over + inset) * 0.50, wood: wd, sori: w * 0.03 + 0.15, rt: big ? 0.14 : 0.08, spacing: big ? 0.4 : 0.26, curve: 0.35 });
    // 亀腹（白い饅頭形）と円い上層
    const r2 = w * (big ? 0.285 : 0.265), rk = big ? 0.385 : 0.31, yk = R.top - 0.25, kh = H * (big ? 0.062 : 0.045); { const c = []; for (let i = 0; i <= 32; i++) { const a = i / 32 * 6.28319, q = []; for (let j = 0; j <= 6; j++) { const t = j / 6, rr = r2 * 1.02 + (w * rk - r2) * Math.sqrt(1 - t * t); q.push([Math.cos(a) * rr, yk - 0.4 + (kh + 0.4) * t, Math.sin(a) * rr, a * r2 / 2, t]); } c.push(q); } surf(b, 'plaster', c); }
    const y2 = yk + kh, h2 = H * 0.155, rc = r2 * 0.86; b.cyl(body, 0, y2 - 0.02, 0, r2 * 1.12, r2 * 1.12, 0.12, 32); for (let i = 0; i < 24; i++) { const a = i / 24 * 6.28319, c = (i + 1) / 24 * 6.28319, R3 = r2 * 1.09; b.beam(body, [Math.cos(a) * R3, y2 + h2 * 0.17, Math.sin(a) * R3], [Math.cos(c) * R3, y2 + h2 * 0.17, Math.sin(c) * R3], 0.07); }
    b.cyl('plaster', 0, y2, 0, rc, rc, h2, 32, false); for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * 6.28319; b.cyl(body, Math.cos(a) * rc, y2, Math.sin(a) * rc, w * 0.016 + 0.02, w * 0.016 + 0.02, h2 * 0.66, 10, false); const k = Math.cos(a), s = Math.sin(a); for (let q = 0; q < 4; q++) { const rr = rc + w * 0.034 * q; b.box(body, k * rr, y2 + h2 * (0.66 + q * 0.085), s * rr, w * 0.03, h2 * 0.06, w * 0.085, -a, 0); b.beam(body, [k * rc * 0.9, y2 + h2 * (0.68 + q * 0.085), s * rc * 0.9], [k * (rr + w * 0.03), y2 + h2 * (0.68 + q * 0.085), s * (rr + w * 0.03)], w * 0.014 + 0.03); } } b.cyl(body, 0, y2 + h2 * 0.63, 0, rc * 1.04, rc * 1.04, h2 * 0.05, 32);
    for (let f = 0; f < 4; f++) { const s = f === 0 ? [0, -1] : f === 1 ? [1, 0] : f === 2 ? [0, 1] : [-1, 0]; b.box(body, s[0] * rc * 0.97, y2 + 0.1, s[1] * rc * 0.97, s[0] ? 0.16 : rc * 0.44, h2 * 0.5, s[1] ? 0.16 : rc * 0.44); }
    const w2 = r2 * 2 * 0.98, y3 = y2 + h2, ov2 = w * 0.29 + 0.3; b.box(body, 0, y3 - 0.12, 0, w2 * 1.24, 0.16, w2 * 1.24); const R2 = roof(b, mat, 0, 0, y3 + 0.05, w2, w2, { type: 'pyramid', over: ov2, rise: (w2 / 2 + ov2) * 0.66, wood: wd, sori: w * 0.032 + 0.15, rt: big ? 0.13 : 0.075, spacing: big ? 0.36 : 0.24, curve: 0.42 }); sorin(b, R2.top - 0.1, H + base - R2.top, w * 0.055 + 0.12);
    if (o.engawa) for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(body, sx * w * 0.335, R.top - 1.6, sz * w * 0.335, 0.3, y3 - R.top + 2.3, 0.3); // 上の屋根の隅を支える柱
    if (big || o.chain) for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.beam('bronze', [0, H * 0.93, 0], [sx * (w2 / 2 + ov2) * 0.97, R2.eave + 0.6, sz * (w2 / 2 + ov2) * 0.97], 0.05);
    steps(b, w * 0.26, fl, o.engawa ? -w / 2 - 2.1 : -w / 2 - w * 0.17 - 0.7); b.solid(0, 0, w, w, 0, y3, 'wood'); alter(b, -w / 2 - w * 0.17 - 3.4, o); return { w: w + w * 0.34 + 1.4, d: w + w * 0.34 + 1.4 };
  },
  // 二重門・楼門。通り抜けられる。nx 間、通路は passes 間
  roumon(b, o = {}) {
    const nx = o.nx || 3, w = o.w || 7, d = o.d || 4, H = o.H || 11, body = o.body || 'wood', mat = o.roof || 'kawara', pass = o.pass || 1, two = o.lower !== false && (o.double ?? false), base = o.base ?? 0.35, wd = body === 'vermilion' ? 'vermilion' : 'beam'; b.box('stoneFlat', 0, -1.8, 0, w + 2.2, 1.8 + base, d + 2.2, 0, 0.01); b.platform(0, 0, w + 2.2, d + 2.2, base); if (base > 0.25) for (const s of [-1, 1]) { b.box('stoneFlat', 0, 0, s * (d / 2 + 1.28), w * 0.55, base * 0.5, 0.36); b.platform(0, s * (d / 2 + 1.28), w * 0.55, 0.4, base * 0.5); }
    const bx = bays(nx, w / nx * 1.14, w / nx * (nx - 1.14) / (nx - 1)), m = nx >> 1, hp = pass >> 1, h1 = H * (two ? 0.36 : 0.40), kinds = bx.map((_, i) => (Math.abs(i - m) <= hp ? 'open' : 'board')); frame(b, base, bx, [d / 2, d / 2], h1, { body, front: kinds.map((k) => (k === 'board' ? 'renji' : k)), back: kinds, side: ['wall', 'wall'], steps: o.steps ?? (two ? 2 : 1), u: o.steps === 3 ? 0.17 : undefined, col: o.col || 0.26, nageshi: false, renji: body });
    let x = -w / 2; for (let i = 0; i < nx; i++) { const c = x + bx[i] / 2; if (kinds[i] !== 'open') b.solid(c, 0, bx[i], d, 0, H * 0.6, 'wood'); else for (const s of [-1, 1]) { b.box(body, c + s * (bx[i] / 2 - 0.12), base, d * 0.22, 0.1, h1 * 0.6, bx[i] * 0.44); } x += bx[i]; b.solid(x, -d / 2, 0.5, 0.5, 0, h1, 'wood'); b.solid(x, d / 2, 0.5, 0.5, 0, h1, 'wood'); }
    let y = base + h1, inset = w * 0.03; if (two) { const over = d * 0.36 + 0.6, R = roof(b, mat, 0, 0, y, w, d, { type: 'skirt', over, inset: 0.5, rise: over * 0.62, wood: wd }); y = R.top - 0.15; } const w2 = w - inset * 2, d2 = d - inset * 2; b.box(body, 0, y, 0, w2 + 1.7, 0.16, d2 + 1.7); for (const [q, t] of [[0.35, 0.07], [0.75, 0.1]]) for (const s of [-1, 1]) { b.box(body, 0, y + q, s * (d2 / 2 + 0.78), w2 + 1.9, t, t); b.box(body, s * (w2 / 2 + 0.78), y + q, 0, t, t, d2 + 1.9); } for (let i = 0; i <= nx * 2; i++) for (const s of [-1, 1]) b.box(body, -(w2 / 2 + 0.78) + (w2 + 1.56) * i / nx / 2, y, s * (d2 / 2 + 0.78), 0.08, 0.8, 0.08);
    const h2 = H * (two ? 0.215 : 0.26); frame(b, y + 0.16, bx.map((q) => q * w2 / w), [d2 / 2, d2 / 2], h2, { body, front: bx.map((_, i) => (i === m ? 'door' : 'renji')), back: bx.map((_, i) => (i === m ? 'door' : 'renji')), side: ['wall', 'wall'], steps: o.steps ?? 2, u: o.steps === 3 ? 0.16 : undefined, col: (o.col || 0.26) * 0.8, stone: false, renji: o.renji || 'green' }); y += 0.16 + h2; const ov = d * 0.4 + 0.7; const R2 = roof(b, mat, 0, 0, y, w2, d2, { type: 'irimoya', over: ov, rise: Math.max(1.6, H + base - y - 0.5), wood: wd, gableMat: body === 'vermilion' ? 'plaster' : 'wood', gable: ov * 0.85 }); if (o.sign) b.panel(o.sign, 0, base + h1 - 0.1, -d / 2 - 1.05, 1.0, 1.7, 0, true);
    return { w, d, top: R2.top };
  },
  // 熊野の社殿：切妻・妻入りで、正面に庇（熊野造）。一棟
  kumano(b, o = {}) {
    const s = o.s || 1, w = 3.7 * s, d = 4.5 * s, h = 3.1 * s, base = 0.7, fl = base + 1.3 * s, body = o.body || 'wood', wall = o.wall || 'wood'; kidan(b, w + 4.4, d + 6.4, base); veranda(b, fl, w, d, 1.05 * s, { y0: base, gap: 1.7 * s, rail: body === 'vermilion' ? 'vermilion' : 'beam' });
    frame(b, fl, [w * 0.29, w * 0.42, w * 0.29], [d / 2, d / 2], h, { body, wall, front: ['shitomi', 'door', 'shitomi'], side: ['board', 'board'], back: ['board', 'board', 'board'], steps: 0, col: 0.15 * s, metal: 'gold' });
    b.push(0, 0, 0, 1.5708); roof(b, 'hiwada', 0, 0, fl + h, d, w, { type: 'gable', over: 1.15 * s, rise: (w / 2 + 1.15 * s) * 0.72, wood: body === 'vermilion' ? 'vermilion' : 'beam', gableMat: wall, sori: 0.22, ridgeMat: 'hiwada', ridgeH: 0.35 }); b.pop(); // 棟は前後（奥行）に通る
    const ry = fl + h - 1.15 * s * 0.72 * 0.4 + (w / 2 + 1.15 * s) * 0.72, zr = d / 2 + 1.0 * s; for (const z of [-zr, zr]) for (const q of [-1, 1]) b.beam('woodNew', [q * 0.75 * s, ry - 0.35 * s, z * 0.96], [-q * 0.95 * s, ry + 1.45 * s, z * 0.96], 0.17 * s); for (let i = -1; i <= 1; i++) { b.beam('woodNew', [-0.72 * s, ry + 0.42, i * d * 0.32], [0.72 * s, ry + 0.42, i * d * 0.32], 0.26 * s); for (const q of [-1, 1]) b.box('gold', q * 0.73 * s, ry + 0.3, i * d * 0.32, 0.03, 0.24 * s, 0.24 * s); }
    { const cols = [], z0 = -d / 2 - 0.1, z1 = -d / 2 - 2.7 * s, y0 = fl + h * 0.93, y1 = fl + h * 0.66, kw = w / 2 + 1.0 * s; for (let i = 0; i <= 8; i++) { const x = -kw + kw * 2 * i / 8, c = []; for (let j = 0; j <= 4; j++) { const t = j / 4; c.push([x, y1 + (y0 - y1) * (t * 0.6 + t * t * 0.4) + 0.16 * Math.pow(Math.abs(x) / kw, 3) * (1 - t), z1 + (z0 - z1) * t, x / 1.7, t * 1.5]); } cols.push(c); } surf(b, 'hiwada', cols); surf(b, 'beam', cols.map((c) => c.map((q) => [q[0], q[1] - 0.22, q[2] + 0.03, q[0] / 2, q[4]]))); surf(b, 'hiwada', cols.map((c) => [[c[0][0], c[0][1] - 0.22, c[0][2] + 0.03, c[0][3], 0], [c[0][0], c[0][1], c[0][2], c[0][3], 0.15]])); for (const q of [-1, 1]) { b.box(body, q * w * 0.46, base, z1 + 0.55, 0.2 * s, y1 - base - 0.15, 0.2 * s); } b.box(body, 0, y1 - 0.45, z1 + 0.55, w + 0.7, 0.24, 0.18); }
    { const n = Math.round((fl - base) / 0.2); b.stairs('woodH', 0, base, -d / 2 - 1.05 * s - n * 0.26, 1.5 * s, n, (fl - base) / n, 0.26); } b.solid(0, 0, w, d, 0, ry, 'wood'); if (o.altar !== false) b.poi('altar', 0, -d / 2 - 4.6 * s, { kind: 'shrine', stamp: o.stamp }); return { w: w + 4.4, d: d + 6.4 };
  },
  // 春日造・流造の本殿（檜皮、朱と白、極彩色）
  nagare(b, o = {}) {
    const s = o.s || 1, w = (o.w || 3.6) * s, d = 2.6 * s, h = 2.8 * s, base = 0.6, fl = base + 1.1 * s, body = o.body || 'vermilion', wd = body === 'vermilion' ? 'vermilion' : 'beam'; kidan(b, w + 4, d + 5.6, base); veranda(b, fl, w, d, 0.9 * s, { y0: base, gap: w * 0.5, rail: wd }); const nx = o.nx || 3; frame(b, fl, bays(nx, w / nx), [d], h, { body, front: bays(nx, 'door', nx > 1 ? 'renji' : 'door'), side: ['wall'], back: 'wall', wall: o.wall || 'plaster', steps: 1, col: 0.13 * s, metal: 'gold', u: 0.1 * s });
    const y = fl + h, hw = w / 2 + 1.0 * s, zr = d * 0.12, rise = d * 0.62, zf = -d / 2 - 2.5 * s, zb = d / 2 + 1.0 * s; const P = (z) => { const t = z < zr ? (zr - z) / (zr - zf) : (z - zr) / (zb - zr), k = z < zr ? rise + 1.05 * s : rise + 0.35 * s; return y + rise - k * (1.45 * t - 0.45 * t * t); }; const cols = [], ed = []; for (let i = 0; i <= 14; i++) { const x = -hw + hw * 2 * i / 14, c = [], sor = 0.2 * Math.pow(Math.abs(x) / hw, 3); for (let j = 0; j <= 16; j++) { const z = zf + (zb - zf) * j / 16; c.push([x, P(z) + sor * Math.abs(j - 8) / 8, z, x / 1.7, z / 1.7]); } cols.push(c); } surf(b, 'hiwada', cols); surf(b, wd, cols.map((c) => c.map((q) => [q[0], q[1] - 0.26, q[2], q[0] / 2, q[4]]))); for (const j of [0, 16]) surf(b, 'hiwada', cols.map((c) => [[c[j][0], c[j][1] - 0.26, c[j][2], c[j][3], 0], [c[j][0], c[j][1], c[j][2], c[j][3], 0.2]])); for (const i of [0, 14]) surf(b, wd, cols[i].map((q) => [[q[0], q[1] - 0.46, q[2], q[2] / 2, 0], [q[0], q[1], q[2], q[2] / 2, 0.25]]));
    for (const sx of [-1, 1]) for (let j = 0; j < 8; j++) { const a = -d / 2 + d * j / 8, c = a + d / 8; b.quad(o.wall || 'plaster', [sx * w / 2, y - 0.1, a], [sx * w / 2, y - 0.1, c], [sx * w / 2, P(c) - 0.26, c], [sx * w / 2, P(a) - 0.26, a]); } b.box('sumi', 0, y + rise - 0.05, zr, hw * 2 + 0.1, 0.34, 0.36); b.box('gold', 0, y + rise + 0.05, zr, hw * 2 + 0.14, 0.06, 0.38);
    if (o.chigi !== false) { for (const sx of [-1, 1]) for (const q of [-1, 1]) b.beam(wd === 'vermilion' ? 'sumi' : 'woodNew', [sx * hw * 0.93, y + rise - 0.3, zr + q * 0.5 * s], [sx * hw * 0.93, y + rise + 1.15 * s, zr - q * 0.75 * s], 0.13 * s); for (let i = -1; i <= 1; i++) b.beam('sumi', [i * w * 0.32, y + rise + 0.42, zr - 0.5], [i * w * 0.32, y + rise + 0.42, zr + 0.5], 0.2 * s); }
    for (const sx of [-1, 1]) { b.box(body, sx * w * 0.44, base, zf + 0.9 * s, 0.18 * s, P(zf + 0.9 * s) - base - 0.5, 0.18 * s); } b.box(body, 0, P(zf + 0.9 * s) - 0.62, zf + 0.9 * s, w + 0.6, 0.22, 0.16); const n = Math.round((fl - base) / 0.2); b.stairs('woodH', 0, base, -d / 2 - 0.9 * s - n * 0.26, w * 0.46, n, (fl - base) / n, 0.26); b.solid(0, 0, w, d, 0, y + rise, 'wood'); if (o.altar !== false) b.poi('altar', 0, zf - 1.4, { kind: 'shrine', stamp: o.stamp }); return { w: w + 4, d: d + 5.6 };
  },
  // 唯一神明造：掘立の丸柱、萱葺の切妻・平入り、棟持柱、千木、鰹木
  shinmei(b, o = {}) {
    const s = o.s || 1, w = (o.w || 11.2) * s, d = (o.d || 5.5) * s, fl = 2.3 * s, h = 3.4 * s, m = 'woodNew', nx = o.nx || 3, over = 2.1 * s, rise = (d / 2 + over) * 0.95, r = 0.28 * s + 0.03; veranda(b, fl, w, d, 1.35 * s, { y0: 0, gap: 2.2 * s, mat: m, rail: m, post: m, giboshi: 'gold' }); frame(b, fl, bays(nx, w / nx), [d / 2, d / 2], h, { body: m, wall: m, front: bays(nx, 'door', 'board'), side: ['board', 'board'], back: 'board', steps: 0, u: 0.16 * s, col: r * 0.85, stone: false, metal: 'gold' }); for (let i = 0; i <= nx; i++) for (const z of [-d / 2, d / 2]) b.cyl(m, -w / 2 + w * i / nx, -0.5, z, r, r * 0.95, fl + 0.5, 14, false);
    const R = roof(b, 'thatch', 0, 0, fl + h + 0.95 * s, w, d, { type: 'gable', over, rise, sori: 0.0, curve: 0.02, thick: 0.6 * s, wood: m, gableMat: m, rafters: true, tips: false, ridgeMat: m, ridgeH: 0.4, drop: over * 0.95 }); const yr = R.top; for (const sx of [-1, 1]) { b.cyl(m, sx * (w / 2 + 1.25 * s), -0.5, 0, r * 1.15, r * 0.85, yr + 0.1, 16, false); const x = sx * (w / 2 + over - 0.3); for (const q of [-1, 1]) b.beam(m, [x, yr - 1.8 * s, q * 1.9 * s], [x, yr + 1.9 * s, -q * 2.0 * s], 0.24 * s); for (let k = 0; k < 4; k++) for (const q of [-1, 1]) b.beam(m, [sx * (w / 2 + over - 0.1), yr - (0.7 + k * 0.22) * s, q * (0.75 + k * 0.23) * s], [sx * (w / 2 + over + 0.55 * s), yr - (0.7 + k * 0.22) * s, q * (0.75 + k * 0.23) * s], 0.07 * s); }
    const nk = o.katsuo || 10; for (let i = 0; i < nk; i++) { const x = -w * 0.46 + w * 0.92 * i / (nk - 1); b.beam(m, [x, yr + 0.62, -0.95 * s], [x, yr + 0.62, 0.95 * s], 0.36 * s); for (const q of [-1, 1]) b.box('gold', x, yr + 0.44, q * 0.97 * s, 0.34 * s, 0.34 * s, 0.03); }
    { const n = 10; b.stairs(m, 0, 0, -d / 2 - 1.35 * s - n * 0.3, 2.1 * s, n, fl / n, 0.3); } b.solid(0, 0, w, d, 0, yr, 'wood'); return { w: w + 4, d: d + 5 };
  },
  // 望楼・層塔の天守。tiers = [[幅,奥行,階高],…]、wall 'plaster' 白漆喰 / 'yaki' 下見板
  tenshu(b, o = {}) {
    const T = o.tiers || [[15, 13, 4.2], [11.4, 9.4, 3.8], [7.6, 6.2, 3.6]], bh = o.base ?? 7; let y = bh; const w0 = T[0][0], d0 = T[0][1]; b.box('stone', 0, -3, 0, w0 + bh * 0.62, bh + 3, d0 + bh * 0.62, 0, 0.17); b.solid(0, 0, w0 + bh * 0.5, d0 + bh * 0.5, -3, bh, 'stone');
    T.forEach(([w, d, h], i) => {
      const last = i === T.length - 1; b.box('plaster', 0, y, 0, w, h, d); if (o.wall !== 'plaster') { b.box('yaki', 0, y - 0.02, 0, w + 0.14, h * 0.62, d + 0.14); for (const s of [-1, 1]) { const n = Math.round(w / 0.9); for (let k = 0; k <= n; k++) b.box('sumi', -w / 2 + w * k / n, y, s * (d / 2 + 0.09), 0.06, h * 0.62, 0.05); const m = Math.round(d / 0.9); for (let k = 0; k <= m; k++) b.box('sumi', s * (w / 2 + 0.09), y, -d / 2 + d * k / m, 0.05, h * 0.62, 0.06); } }
      const win = (x, z, f) => { b.panel('dark', x, y + h * 0.36, z, 0.95, h * 0.3, f); const ax = f & 1 ? 0 : 1; for (let k = -2; k <= 2; k++) b.box('plaster', x + ax * k * 0.2, y + h * 0.36, z + (1 - ax) * k * 0.2, ax ? 0.085 : 0.12, h * 0.3, ax ? 0.12 : 0.085); b.box('plaster', x, y + h * 0.66, z, ax ? 1.15 : 0.16, 0.12, ax ? 0.16 : 1.15); b.box('plaster', x, y + h * 0.36 - 0.12, z, ax ? 1.15 : 0.16, 0.12, ax ? 0.16 : 1.15); };
      const nw = Math.max(2, Math.round(w / 3.4)); for (let k = 0; k < nw; k++) for (const s of [-1, 1]) win(-w / 2 + w * (k + 0.5) / nw, s * (d / 2 + 0.1), s < 0 ? 0 : 2); const nd = Math.max(1, Math.round(d / 3.8)); for (let k = 0; k < nd; k++) for (const s of [-1, 1]) win(s * (w / 2 + 0.1), -d / 2 + d * (k + 0.5) / nd, s > 0 ? 1 : 3);
      y += h; if (last) { if (o.kouran) { const yy = y - h + 0.1; for (const s of [-1, 1]) { b.box('beam', 0, yy, s * (d / 2 + 0.55), w + 1.2, 0.1, 0.9); b.box('beam', 0, yy + 0.75, s * (d / 2 + 0.95), w + 2.0, 0.08, 0.08); b.box('beam', s * (w / 2 + 0.55), yy, 0, 0.9, 0.1, d + 1.2); b.box('beam', s * (w / 2 + 0.95), yy + 0.75, 0, 0.08, 0.08, d + 2.0); } } const R = roof(b, 'kawara', 0, 0, y, w, d, { type: 'irimoya', over: 1.5, rise: (d / 2 + 1.5) * 0.74, gable: 1.7, wood: 'plaster', tips: false }); for (const s of [-1, 1]) { const x = s * (w / 2 - 0.35); b.ball(o.shachi || 'bronze', x, R.top + 0.95, 0, 0.32, 0.36, 0.22); b.beam(o.shachi || 'bronze', [x, R.top + 1.0, 0], [x - s * 0.15, R.top + 1.95, 0], 0.26); b.box(o.shachi || 'bronze', x - s * 0.25, R.top + 1.8, 0, 0.5, 0.36, 0.06, 0, -0.2); } y = R.top; return; }
      const n = T[i + 1], ins = Math.min(w - n[0], d - n[1]) / 2, over = 1.35, R = roof(b, 'kawara', 0, 0, y, w, d, { type: 'skirt', over, inset: ins + 0.1, rise: (over + ins) * 0.56, wood: 'plaster', tips: false, rafters: false });
      const hafu = (o.hafu || [])[i]; if (hafu) for (const s of [-1, 1]) { const f = hafu === 'chidori' ? [[0, w * 0.36]] : [[-w * 0.24, w * 0.27], [w * 0.24, w * 0.27]]; for (const [x, hw] of f) { b.push(x, 0, s * (d / 2 - ins * 0.2), s < 0 ? 1.5708 : -1.5708); roof(b, 'kawara', 0, 0, y + 0.1, over * 2 + ins, hw, { type: 'gable', over: 0.35, rise: hw * 0.42, wood: 'plaster', rafters: false, sori: 0.1, ridgeH: 0.3, wallDown: 1.3 }); b.pop(); } } y = R.top - 0.12;
    }); return { w: w0 + bh * 0.62, d: d0 + bh * 0.62, top: y };
  },
};
