// 事件帳と土地をつなぐ：台本の「所と近く」を立てる位置に直し、証拠の在りかに淡い灯を置き、勘ばたらき（V）で浮かび上がらせる。
import * as THREE from '../lib/three.module.min.js';
import * as HF from './heightfield.js';
import { world, routePoint } from './world.js';
import { resolveCircle, platformY } from './collide.js';
import { liveClues } from './cases.js';

const P = new THREE.Vector3(), Q = {};
function standable(x, z) { const h = HF.sample(x, z); if (h < 0.35 || HF.S.water > h - 0.05) return false; if (HF.slopeAt(x, z) > 0.85) return false; P.set(x, h, z); return !resolveCircle(P, 0.45, h + 0.1, h + 1.7); }
// 近くの立てる所を渦巻きに探す
function settle(x, z, taken) {
  for (let i = 0; i < 160; i++) { const r = 0.62 * Math.sqrt(i) * 1.25, a = i * 2.39996; const qx = x + Math.cos(a) * r, qz = z + Math.sin(a) * r; if (taken && taken.some((t) => Math.hypot(t.x - qx, t.z - qz) < 1.7)) continue; if (standable(qx, qz)) return { x: qx, z: qz }; }
  return { x, z };
}
function shore(p) { let best = null, bd = 1e9; for (let a = 0; a < 24; a++) { const dx = Math.cos(a * 0.2618), dz = Math.sin(a * 0.2618); for (let d = 4; d < p.R + 130 && d < bd; d += 3) { const x = p.x + dx * d, z = p.z + dz * d, h = HF.sample(x, z); if (h < 0.2 || HF.S.water > h) { bd = d; best = { x: p.x + dx * (d - 5), z: p.z + dz * (d - 5) }; break; } } } return best; }
function nearRoute(p) { let b = null, bd = 1e18; for (const r of world.routes) for (let i = 0; i < r.n; i++) { const d = (r.p[i * 2] - p.x) ** 2 + (r.p[i * 2 + 1] - p.z) ** 2; if (d < bd) { bd = d; b = [r, r.cum[i]]; } } return b; }
export function anchor(placeId, near, dx, dz, pois) {
  const p = world.placeById[placeId]; if (!p) return null; dx = +dx || 0; dz = +dz || 0;
  if (near === 'road') { const b = nearRoute(p); if (b) { const s = b[1] + dx, o = routePoint(b[0], s < 2 || s > b[0].len - 2 ? b[1] - dx : s, Q); const w = b[0].width / 2 + 0.2 + dz; return { x: o.x - o.dz * w, z: o.z + o.dx * w }; } }
  if (near === 'edge') { const a = dx * Math.PI / 180, r = p.R * 0.82; return { x: p.x + Math.cos(a) * r - Math.sin(a) * dz, z: p.z + Math.sin(a) * r + Math.cos(a) * dz }; }
  if (near === 'farm') { const f = p.farm || p; return { x: f.x + dx, z: f.z + dz }; }
  if (near && near !== 'water' && pois) { let b = null, bd = 1e18; for (const q of pois) { if (q.kind !== near && !(q.kind === 'survey' && q.data && q.data.f === near)) continue; const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2; if (d < bd) { bd = d; b = q; } } if (b) return { x: b.x + dx, z: b.z + dz }; }
  if (near === 'water' || near === 'ferry' || near === 'work') { const s = shore(p); if (s) return { x: s.x + dx, z: s.z + dz }; }
  return { x: p.x + dx, z: p.z + dz };
}

const tex = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.16, 'rgba(255,255,255,0.75)'); r.addColorStop(0.4, 'rgba(255,255,255,0.2)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
const COLOR = { clue: 0xffc46a, person: 0xff8a6a, survey: 0x9cc8e8 };
export class CaseMarks {
  constructor(scene, sites) { this.scene = scene; this.sites = sites; this.pool = []; this.spots = new Map(); this.sense = 0; this.t = 0; this.map = null; this.list = []; }
  siteOf(id) { for (const s of this.sites.active) if (s.place && s.place.id === id && s.data) return s; return null; }
  // 建っている土地だけ解ける。土地が消えれば忘れる
  spot(key, placeId, at) {
    const s = this.siteOf(placeId); const c = this.spots.get(key); if (c && c.data === (s && s.data) && s) return c; if (!s) return null;
    const a = anchor(placeId, at.near, at.dx, at.dz, s.data.pois); if (!a) return null; const taken = []; for (const [k, q] of this.spots) if (k !== key && q.data === s.data) taken.push(q);
    const o = settle(a.x, a.z, taken); const h = HF.heightAt(o.x, o.z); o.y = Math.max(h, platformY(o.x, o.z, h + 0.5)); o.data = s.data; this.spots.set(key, o); return o;
  }
  clueSpot(c, q) { const [near, dx, dz] = q.spec.split(',').map((x) => x.trim()); return this.spot(`c:${c.id}:${q.id}`, q.place, { near, dx, dz }); }
  personSpot(w, p) { return this.spot(`p:${p.id}:${w.place}`, w.place, w.at); }
  // extra：勘ばたらきの間だけ示す物 [{x,y,z,kind}]
  update(dt, pos, extra) {
    this.t += dt; this.sense = Math.max(0, this.sense - dt); const l = this.list; l.length = 0; const s = Math.min(1, this.sense * 1.4);
    for (const { case: c, clue } of liveClues()) { const o = this.clueSpot(c, clue); if (!o) continue; const d = Math.hypot(o.x - pos.x, o.z - pos.z); if (d > 160) continue; l.push({ x: o.x, y: o.y + 0.55, z: o.z, d, kind: 'clue', case: c, clue }); }
    const n = l.length; if (s > 0) for (const e of extra()) { const d = Math.hypot(e.x - pos.x, e.z - pos.z); if (d < 90) l.push({ ...e, d }); }
    for (let i = 0; i < Math.max(l.length, this.pool.length); i++) {
      let m = this.pool[i]; const e = l[i]; if (!e) { m.visible = false; continue; }
      if (!m) { this.map = this.map || tex(); m = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.map, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); m.renderOrder = 8; this.pool.push(m); this.scene.add(m); }
      const beat = 0.5 + 0.5 * Math.sin(this.t * 2.6 + i * 1.7); const base = i < n ? Math.max(0, 1 - e.d / 38) * (0.4 + 0.35 * beat) : 0; const a = Math.max(base, s * (0.7 + 0.3 * beat));
      m.visible = a > 0.01; m.position.set(e.x, e.y + beat * 0.05, e.z); m.material.color.setHex(COLOR[e.kind]); m.material.opacity = a; m.material.depthTest = !s; const k = 0.42 + s * (0.5 + e.d * 0.022); m.scale.set(k, k, 1);
    }
  }
  near(pos, dx, dz) { let b = null, bs = 1e9; for (const e of this.list) { if (e.kind !== 'clue') continue; const d = Math.hypot(e.x - pos.x, e.z - pos.z); if (d > 2.7 || Math.abs(e.y - 0.55 - pos.y) > 2.8) continue; const sc = d - (d > 0.4 ? ((e.x - pos.x) * dx + (e.z - pos.z) * dz) / d : 1) * 0.7; if (sc < bs) { bs = sc; b = e; } } return b; }
}
