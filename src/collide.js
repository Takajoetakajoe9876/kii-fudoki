// 当たり判定の台帳：建物などの固い箱（solid）と、乗れる面（platform）。
const CELL = 16;
const solidGrid = new Map(), platGrid = new Map();
const key = (gx, gz) => gx * 8192 + gz;
function cells(o, pad, fn) {
  const r = Math.hypot(o.hx, o.hz) + pad;
  for (let gz = Math.floor((o.z - r) / CELL); gz <= Math.floor((o.z + r) / CELL); gz++) for (let gx = Math.floor((o.x - r) / CELL); gx <= Math.floor((o.x + r) / CELL); gx++) fn(key(gx, gz));
}
function add(grid, o) { cells(o, 0.5, (k) => { let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(o); }); }
function del(grid, o) { cells(o, 0.5, (k) => { const l = grid.get(k); if (!l) return; const i = l.indexOf(o); if (i >= 0) l.splice(i, 1); if (!l.length) grid.delete(k); }); }
export function addSet(solids, platforms) { for (const s of solids) add(solidGrid, s); for (const p of platforms) add(platGrid, p); }
export function removeSet(solids, platforms) { for (const s of solids) del(solidGrid, s); for (const p of platforms) del(platGrid, p); }

// 円（半径 r、足元 y0〜頭 y1）を固い箱から押し出す。pos.x, pos.z を書き換える。ぶつかった箱を返す
export function resolveCircle(pos, r, y0, y1) {
  let hit = null;
  for (let it = 0; it < 2; it++) {
    const l = solidGrid.get(key(Math.floor(pos.x / CELL), Math.floor(pos.z / CELL))); if (!l) return hit;
    for (let i = 0; i < l.length; i++) {
      const s = l[i]; if (y0 > s.y1 - 0.05 || y1 < s.y0) continue;
      const dx = pos.x - s.x, dz = pos.z - s.z; const lx = dx * s.c - dz * s.s, lz = dx * s.s + dz * s.c;
      const cx = Math.max(-s.hx, Math.min(s.hx, lx)), cz = Math.max(-s.hz, Math.min(s.hz, lz));
      let ex = lx - cx, ez = lz - cz; const d2 = ex * ex + ez * ez; if (d2 >= r * r) continue;
      let px, pz;
      if (d2 > 1e-8) { const d = Math.sqrt(d2); px = cx + ex / d * r; pz = cz + ez / d * r; }
      else { const ox = s.hx - Math.abs(lx), oz = s.hz - Math.abs(lz); if (ox < oz) { px = (lx > 0 ? 1 : -1) * (s.hx + r); pz = lz; } else { px = lx; pz = (lz > 0 ? 1 : -1) * (s.hz + r); } }
      pos.x = s.x + px * s.c + pz * s.s; pos.z = s.z - px * s.s + pz * s.c; hit = s;
    }
  }
  return hit;
}
// その位置で乗れる面の高さ（足元 y より少し上までなら乗れる）。無ければ -Infinity
export function platformY(x, z, y, stepUp = 0.6) {
  const l = platGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!l) return -Infinity;
  let best = -Infinity;
  for (let i = 0; i < l.length; i++) {
    const p = l[i]; if (p.y > y + stepUp || p.y <= best) continue;
    const dx = x - p.x, dz = z - p.z; const lx = dx * p.c - dz * p.s, lz = dx * p.s + dz * p.c;
    if (Math.abs(lx) <= p.hx && Math.abs(lz) <= p.hz) best = p.y;
  }
  return best;
}
// 線分（打撃や投げた物）が最初に当たる固い箱。おおまかに点で刻んで調べる
export function solidAt(x, y, z) {
  const l = solidGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!l) return null;
  for (let i = 0; i < l.length; i++) { const s = l[i]; if (y > s.y1 || y < s.y0) continue; const dx = x - s.x, dz = z - s.z; const lx = dx * s.c - dz * s.s, lz = dx * s.s + dz * s.c; if (Math.abs(lx) <= s.hx && Math.abs(lz) <= s.hz) return s; }
  return null;
}
