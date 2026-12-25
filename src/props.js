// 小物：触れる・持てる・打てる・壊せる。素材ごとに音と壊れ方が違う。
// 描画は種類ごとの InstancedMesh。物理は「眠っている」のが基本で、打つ・蹴る・投げると起きる。
import * as THREE from '../lib/three.module.min.js';
import * as HF from './heightfield.js';
import { U, patch, mergeParts, mat4, texFile } from './gfx.js';
import { audio } from './audio.js';
import { platformY, resolveCircle } from './collide.js';
import { state } from './state.js';

// ───────────── 種類の台帳
// mat: 音と反応の素材。roll: 転がる。spill: 壊れたときの中身。hang: 吊り物（y は吊り元）。cap: 同時に出せる数
const D = (label, mat, mass, r, h, hp, value, o = {}) => ({ label, mat, mass, r, h, hp, value, pick: false, use: null, fixed: false, ...o });
export const PROP_INFO = {
  bucket: D('手桶', 'wood', 1.5, 0.17, 0.3, 2, 30, { pick: true, spill: 'water', cap: 400 }),
  firewood: D('薪の束', 'wood', 6, 0.3, 0.36, 3, 15, { pick: true, cap: 300 }),
  jar: D('甕', 'ceramic', 12, 0.3, 0.62, 1, 80, { pick: true, spill: 'water', cap: 400 }),
  hoe: D('鍬', 'wood', 2, 0.3, 1.3, 3, 60, { pick: true, cap: 200 }),
  basket: D('籠', 'bamboo', 1, 0.26, 0.3, 3, 25, { pick: true, cap: 300 }),
  barrel: D('樽', 'wood', 40, 0.36, 0.9, 4, 300, { roll: true, spill: 'sake', shadow: true, cap: 300 }),
  tub: D('盥', 'wood', 6, 0.42, 0.3, 3, 90, { spill: 'water', cap: 300 }),
  chochin: D('提灯', 'paper', 0.2, 0.17, 0.5, 1, 60, { hang: 0.5, cap: 200 }),
  kettle: D('鉄瓶', 'metal', 2, 0.15, 0.2, 1e9, 0, { pick: true, roll: true, spill: 'water' }),
  bowl: D('碗', 'ceramic', 0.2, 0.08, 0.07, 1, 8, { pick: true, cap: 300 }),
  tokkuri: D('徳利', 'ceramic', 0.5, 0.07, 0.2, 1, 20, { pick: true, spill: 'sake', cap: 300 }),
  saisen: D('賽銭箱', 'wood', 80, 0.55, 0.6, 1e9, 0, { fixed: true, use: 'saisen' }),
  suzu: D('鈴', 'metal', 3, 0.3, 1.7, 1e9, 0, { fixed: true, use: 'suzu', hang: 1.7 }),
  waniguchi: D('鰐口', 'metal', 6, 0.3, 1.8, 1e9, 0, { fixed: true, use: 'waniguchi', hang: 1.8 }),
  koro: D('香炉', 'bronze', 60, 0.4, 0.8, 1e9, 0, { fixed: true, use: 'incense' }),
  bonsho: D('梵鐘', 'bronze', 600, 0.6, 1.6, 1e9, 0, { fixed: true, use: 'bell', hang: 1.6, shadow: true }),
  shumoku: D('撞木', 'wood', 30, 0.3, 1.0, 1e9, 0, { fixed: true, hang: 1.0, internal: true }),
  ladle: D('柄杓', 'bamboo', 0.15, 0.2, 0.08, 3, 10, { pick: true, use: 'drink' }),
  cup: D('湯呑', 'ceramic', 0.15, 0.05, 0.08, 1, 6, { pick: true }),
  mikan1: D('蜜柑', 'food', 0.1, 0.05, 0.08, 1, 2, { pick: true, roll: true, cap: 300 }),
  oar: D('櫂', 'wood', 3, 0.4, 0.1, 4, 50, { pick: true, cap: 200 }),
  charcoal: D('炭俵', 'straw', 15, 0.27, 0.6, 4, 200, { spill: 'charcoal', pick: true, cap: 200 }),
  bale: D('米俵', 'straw', 60, 0.3, 0.6, 6, 400, { roll: true, lying: true, spill: 'rice', shadow: true, cap: 200 }),
  sack: D('麻袋', 'cloth', 20, 0.3, 0.45, 5, 150, { spill: 'rice', cap: 200 }),
  cloth: D('反物', 'cloth', 1, 0.2, 0.1, 1e9, 120, { pick: true, cap: 200 }),
  box: D('木箱', 'wood', 2, 0.2, 0.2, 2, 40, { pick: true, cap: 400 }),
  fishbox: D('魚箱', 'wood', 4, 0.3, 0.16, 2, 60, { pick: true, spill: 'fish', cap: 200 }),
  veg: D('青物', 'food', 1, 0.16, 0.2, 1, 10, { pick: true }),
  broom: D('箒', 'bamboo', 0.6, 0.3, 1.3, 3, 20, { pick: true }),
  kasa: D('菅笠', 'bamboo', 0.2, 0.26, 0.12, 2, 30, { pick: true, cap: 200 }),
  waraji: D('草鞋', 'straw', 0.3, 0.14, 0.12, 1e9, 12, { pick: true, cap: 200 }),
  mikanbox: D('蜜柑箱', 'wood', 8, 0.3, 0.26, 2, 80, { pick: true, spill: 'mikan', cap: 200 }),
  crate: D('荷箱', 'wood', 25, 0.4, 0.6, 4, 120, { shadow: true, cap: 200 }),
  ema: D('絵馬掛け', 'wood', 40, 0.9, 1.9, 1e9, 0, { fixed: true }),
  harpoon: D('銛', 'wood', 2.5, 0.5, 0.1, 5, 100, { pick: true }),
  whalebone: D('鯨の骨', 'stone', 300, 1.0, 1.6, 1e9, 0, { fixed: true, shadow: true }),
  net: D('網', 'cloth', 10, 0.7, 0.4, 1e9, 0, {}),
  fish: D('魚', 'food', 0.4, 0.14, 0.06, 1, 5, { pick: true, cap: 200 }),
};
const FLOATS = { wood: 1, bamboo: 1, straw: 1, paper: 1, food: 1, cloth: 0 };
const REST = { wood: 0.3, ceramic: 0.2, metal: 0.45, bronze: 0.2, bamboo: 0.55, paper: 0.15, straw: 0.08, cloth: 0.04, food: 0.2, stone: 0.2 };
const LIQ = { water: [0.30, 0.42, 0.50], sake: [0.62, 0.60, 0.50], shoyu: [0.10, 0.05, 0.03], juice: [0.75, 0.42, 0.06], rice: [0.80, 0.78, 0.66], ash: [0.10, 0.10, 0.10] };

// ───────────── 形（原点は底の中心。吊り物は吊り元が原点で下へ伸びる）
const C = { wood: [0.42, 0.29, 0.17], woodD: [0.24, 0.16, 0.09], woodN: [0.44, 0.31, 0.185], hoop: [0.36, 0.29, 0.13], cer: [0.30, 0.20, 0.13], cerW: [0.78, 0.76, 0.70], cerB: [0.20, 0.27, 0.42], iron: [0.07, 0.07, 0.08], bronze: [0.20, 0.27, 0.22], gold: [0.72, 0.56, 0.18], straw: [0.66, 0.54, 0.28], rope: [0.48, 0.38, 0.20], paper: [0.92, 0.84, 0.66], red: [0.62, 0.10, 0.07], indigo: [0.085, 0.115, 0.185], white: [0.85, 0.84, 0.80], orange: [0.90, 0.42, 0.04], green: [0.20, 0.42, 0.12], fish: [0.55, 0.62, 0.68], black: [0.04, 0.04, 0.04], bone: [0.80, 0.77, 0.68], bamboo: [0.60, 0.54, 0.28], net: [0.30, 0.26, 0.20], water: [0.25, 0.36, 0.42] };
class Shape {
  constructor() { this.parts = []; }
  add(geo, m, color) { this.parts.push({ geo, m, color }); return this; }
  box(w, h, d, x, y, z, c, ry = 0, rx = 0, rz = 0) { return this.add(new THREE.BoxGeometry(w, h, d), mat4(x, y + h / 2, z, 1, 1, 1, ry, rx, rz), c); }
  // 立った円筒は底が y。rx/rz を与えたら y は中心
  cyl(rt, rb, h, x, y, z, c, seg = 10, rx = 0, rz = 0, ry = 0, open = false) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), mat4(x, rx || rz ? y : y + h / 2, z, 1, 1, 1, ry, rx, rz), c); }
  sph(r, x, y, z, c, sy = 1, sx = 1, sz = 1, d = 1) { return this.add(new THREE.IcosahedronGeometry(r, d), mat4(x, y, z, sx, sy, sz), c); }
  hoop(R, t, x, y, z, c, seg = 12) { return this.add(new THREE.TorusGeometry(R, t, 4, seg), mat4(x, y, z, 1, 1, 1, 0, Math.PI / 2), c); }
  lathe(pts, x, y, z, c, seg = 12) { return this.add(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg), mat4(x, y, z), c); }
  done() { return mergeParts(this.parts); }
}
const S = () => new Shape();
const GEO = {
  bucket: () => S().cyl(0.17, 0.14, 0.28, 0, 0, 0, C.woodN, 10, 0, 0, 0, true).cyl(0.135, 0.135, 0.02, 0, 0.02, 0, C.wood).cyl(0.15, 0.15, 0.01, 0, 0.2, 0, C.water).hoop(0.165, 0.012, 0, 0.22, 0, C.hoop).hoop(0.15, 0.012, 0, 0.07, 0, C.hoop).box(0.03, 0.2, 0.02, 0.16, 0.26, 0, C.woodN).box(0.03, 0.2, 0.02, -0.16, 0.26, 0, C.woodN).box(0.34, 0.025, 0.025, 0, 0.43, 0, C.wood),
  firewood: () => { const s = S(); for (let i = 0; i < 7; i++) s.cyl(0.06, 0.065, 0.55, (i % 4 - 1.5) * 0.13 + (i > 3 ? 0.065 : 0), 0.065 + (i > 3 ? 0.115 : 0), 0, i % 2 ? C.wood : C.woodN, 6, Math.PI / 2); return s.box(0.56, 0.02, 0.03, 0, 0.26, 0.12, C.rope).box(0.56, 0.02, 0.03, 0, 0.26, -0.12, C.rope); },
  jar: () => S().lathe([[0.01, 0], [0.16, 0], [0.27, 0.16], [0.3, 0.34], [0.25, 0.5], [0.15, 0.57], [0.17, 0.62], [0.13, 0.62], [0.12, 0.56]], 0, 0, 0, C.cer).cyl(0.2, 0.2, 0.015, 0, 0.62, 0, C.wood, 12).hoop(0.285, 0.012, 0, 0.36, 0, C.woodD),
  hoe: () => S().cyl(0.018, 0.022, 1.3, 0, 0.66, 0.12, C.woodN, 6, 0.18).box(0.13, 0.03, 0.3, 0, 0.0, 0.12, C.iron, 0, -0.5).box(0.06, 0.06, 0.08, 0, 0.06, 0.02, C.wood),
  basket: () => S().cyl(0.26, 0.2, 0.28, 0, 0, 0, C.bamboo, 12, 0, 0, 0, true).cyl(0.2, 0.2, 0.02, 0, 0, 0, C.rope, 12).hoop(0.26, 0.016, 0, 0.28, 0, C.rope).hoop(0.235, 0.01, 0, 0.14, 0, C.rope).cyl(0.22, 0.22, 0.02, 0, 0.2, 0, C.green, 10),
  barrel: () => S().lathe([[0.01, 0], [0.29, 0], [0.34, 0.2], [0.36, 0.45], [0.34, 0.7], [0.29, 0.9], [0.01, 0.9]], 0, 0, 0, C.woodN, 14).hoop(0.31, 0.02, 0, 0.1, 0, C.hoop, 14).hoop(0.35, 0.02, 0, 0.32, 0, C.hoop, 14).hoop(0.35, 0.02, 0, 0.58, 0, C.hoop, 14).hoop(0.31, 0.02, 0, 0.8, 0, C.hoop, 14).cyl(0.27, 0.27, 0.015, 0, 0.885, 0, C.woodN, 14),
  tub: () => S().cyl(0.42, 0.38, 0.3, 0, 0, 0, C.woodN, 14, 0, 0, 0, true).cyl(0.375, 0.375, 0.02, 0, 0.02, 0, C.wood, 14).cyl(0.39, 0.39, 0.01, 0, 0.22, 0, C.water, 14).hoop(0.41, 0.015, 0, 0.23, 0, C.hoop, 14).hoop(0.39, 0.015, 0, 0.07, 0, C.hoop, 14),
  chochin: () => { const s = S().cyl(0.01, 0.01, 0.1, 0, -0.1, 0, C.black, 4).cyl(0.08, 0.08, 0.035, 0, -0.135, 0, C.black, 10); const p = [[0.08, -0.135]]; for (let i = 0; i <= 8; i++) { const t = i / 8; p.push([0.085 + Math.sin(t * Math.PI) * 0.085 + (i % 2 ? 0.008 : 0), -0.135 - t * 0.32]); } s.lathe(p.reverse(), 0, 0, 0, C.paper, 12); return s.cyl(0.08, 0.08, 0.035, 0, -0.49, 0, C.black, 10).box(0.012, 0.2, 0.1, 0, -0.38, -0.165, C.red); },
  kettle: () => S().lathe([[0.01, 0], [0.11, 0], [0.15, 0.07], [0.14, 0.14], [0.08, 0.18], [0.01, 0.18]], 0, 0, 0, C.iron, 10).sph(0.022, 0, 0.19, 0, C.iron).cyl(0.018, 0.03, 0.13, 0.17, 0.12, 0, C.iron, 6, 0, -0.9).add(new THREE.TorusGeometry(0.11, 0.01, 4, 10, Math.PI), mat4(0, 0.17, 0), C.iron),
  bowl: () => S().lathe([[0.01, 0], [0.035, 0], [0.04, 0.012], [0.075, 0.05], [0.08, 0.07], [0.07, 0.065], [0.035, 0.02], [0.01, 0.02]], 0, 0, 0, C.cerW, 10).hoop(0.079, 0.004, 0, 0.068, 0, C.cerB, 10),
  tokkuri: () => S().lathe([[0.01, 0], [0.05, 0], [0.07, 0.05], [0.065, 0.11], [0.025, 0.15], [0.02, 0.185], [0.032, 0.2], [0.015, 0.2]], 0, 0, 0, C.cerW, 10).hoop(0.066, 0.005, 0, 0.09, 0, C.cerB, 10),
  saisen: () => { const s = S().box(1.1, 0.5, 0.6, 0, 0.08, 0, C.wood).box(1.16, 0.08, 0.66, 0, 0, 0, C.woodD).box(1.16, 0.06, 0.08, 0, 0.58, -0.29, C.woodD).box(1.16, 0.06, 0.08, 0, 0.58, 0.29, C.woodD); for (let i = -4; i <= 4; i++) s.box(0.04, 0.04, 0.56, i * 0.12, 0.58, 0, C.woodD); return s.box(0.05, 0.5, 0.62, -0.5, 0.08, 0, C.iron).box(0.05, 0.5, 0.62, 0.5, 0.08, 0, C.iron); },
  suzu: () => { const s = S().sph(0.13, 0, -0.14, 0, C.gold, 0.9, 1, 1, 1).box(0.2, 0.012, 0.03, 0, -0.2, 0.11, C.black).cyl(0.03, 0.03, 0.04, 0, -0.03, 0, C.gold, 6); for (let i = 0; i < 6; i++) s.cyl(0.028, 0.028, 0.24, (i % 2 ? 0.012 : -0.012), -0.28 - i * 0.235 - 0.24, 0, i % 3 === 0 ? C.red : i % 3 === 1 ? C.white : C.indigo, 6); return s.cyl(0.05, 0.02, 0.1, 0, -1.78, 0, C.red, 6); },
  waniguchi: () => { const s = S().add(new THREE.CylinderGeometry(0.2, 0.2, 0.09, 14), mat4(0, -0.24, 0, 1, 1, 1, 0, Math.PI / 2), C.gold).sph(0.2, 0, -0.24, 0, C.gold, 1, 1, 0.32, 1).box(0.3, 0.02, 0.1, 0, -0.42, 0, C.black).box(0.06, 0.06, 0.03, -0.15, -0.05, 0, C.gold).box(0.06, 0.06, 0.03, 0.15, -0.05, 0, C.gold); for (let i = 0; i < 6; i++) s.cyl(0.035, 0.035, 0.22, 0, -0.3 - i * 0.22 - 0.22, -0.16, i % 2 ? C.red : C.white, 6); return s; },
  koro: () => S().cyl(0.3, 0.36, 0.1, 0, 0, 0, C.bronze, 6).cyl(0.1, 0.14, 0.3, 0, 0.1, 0, C.bronze, 8).lathe([[0.01, 0.4], [0.2, 0.4], [0.34, 0.52], [0.36, 0.66], [0.3, 0.72], [0.01, 0.72]], 0, 0, 0, C.bronze, 12).cyl(0.29, 0.29, 0.01, 0, 0.725, 0, [0.5, 0.5, 0.48], 12).box(0.44, 0.03, 0.44, 0, 0.98, 0, C.bronze).box(0.03, 0.26, 0.03, 0.2, 0.72, 0.2, C.bronze).box(0.03, 0.26, 0.03, -0.2, 0.72, 0.2, C.bronze).box(0.03, 0.26, 0.03, 0.2, 0.72, -0.2, C.bronze).box(0.03, 0.26, 0.03, -0.2, 0.72, -0.2, C.bronze),
  bonsho: () => { const s = S().add(new THREE.TorusGeometry(0.1, 0.03, 5, 8, Math.PI), mat4(0, -0.2, 0), C.bronze).lathe([[0.01, -0.2], [0.3, -0.24], [0.44, -0.4], [0.5, -0.9], [0.53, -1.4], [0.6, -1.62], [0.55, -1.62], [0.48, -1.4], [0.01, -1.4]].reverse(), 0, 0, 0, C.bronze, 16).hoop(0.5, 0.02, 0, -0.75, 0, C.bronze, 16).hoop(0.535, 0.02, 0, -1.3, 0, C.bronze, 16).cyl(0.02, 0.02, 0.2, 0, -0.2, 0, C.iron, 4); for (let a = 0; a < 16; a++) for (let k = 0; k < 2; k++) s.sph(0.022, Math.cos(a * 0.3927) * (0.46 + k * 0.012), -0.5 - k * 0.12, Math.sin(a * 0.3927) * (0.46 + k * 0.012), C.bronze, 1, 1, 1, 0); return s.cyl(0.07, 0.07, 0.03, 0, -1.2, -0.535, C.gold, 8, Math.PI / 2); },
  shumoku: () => S().cyl(0.07, 0.07, 1.5, 0, -1.0, 0, C.woodN, 8, Math.PI / 2).cyl(0.008, 0.008, 1.0, 0, -1.0, -0.5, C.rope, 4).cyl(0.008, 0.008, 1.0, 0, -1.0, 0.5, C.rope, 4).cyl(0.012, 0.012, 0.7, 0, -1.4, -0.7, C.rope, 4).hoop(0.075, 0.012, 0, -1.0, 0.7, C.rope, 8),
  ladle: () => S().cyl(0.045, 0.045, 0.06, 0, 0, 0.13, C.bamboo, 8).cyl(0.009, 0.009, 0.36, 0, 0.045, -0.07, C.bamboo, 5, Math.PI / 2),
  cup: () => S().cyl(0.04, 0.032, 0.07, 0, 0, 0, C.cerW, 8).hoop(0.039, 0.004, 0, 0.05, 0, C.cerB, 8),
  mikan1: () => S().sph(0.045, 0, 0.04, 0, C.orange, 0.85).cyl(0.006, 0.006, 0.01, 0, 0.076, 0, C.green, 4),
  oar: () => S().cyl(0.022, 0.026, 2.1, 0, 0.03, -0.3, C.woodN, 6, Math.PI / 2).box(0.14, 0.025, 0.9, 0, 0.018, 1.1, C.woodN).box(0.24, 0.035, 0.035, 0, 0.012, -1.3, C.wood),
  charcoal: () => S().cyl(0.25, 0.27, 0.58, 0, 0, 0, C.straw, 10).cyl(0.2, 0.2, 0.03, 0, 0.57, 0, C.black, 8).hoop(0.265, 0.014, 0, 0.14, 0, C.rope).hoop(0.26, 0.014, 0, 0.44, 0, C.rope).sph(0.05, 0.08, 0.61, 0.03, C.black, 0.6, 1, 1, 0).sph(0.05, -0.07, 0.61, -0.05, C.black, 0.6, 1, 1, 0),
  bale: () => { const s = S().add(new THREE.LatheGeometry([[0.01, -0.38], [0.24, -0.38], [0.3, -0.25], [0.31, 0], [0.3, 0.25], [0.24, 0.38], [0.01, 0.38]].map((p) => new THREE.Vector2(p[0], p[1])), 12), mat4(0, 0.3, 0, 1, 1, 1, 0, 0, Math.PI / 2), C.straw); for (const x of [-0.24, -0.08, 0.08, 0.24]) s.add(new THREE.TorusGeometry(0.31, 0.014, 4, 12), mat4(x, 0.3, 0, 1, 1, 1, Math.PI / 2), C.rope); return s.cyl(0.012, 0.012, 0.74, 0, 0.61, 0, C.rope, 4, 0, Math.PI / 2).cyl(0.12, 0.12, 0.02, 0.385, 0.3, 0, C.rope, 8, 0, Math.PI / 2).cyl(0.12, 0.12, 0.02, -0.385, 0.3, 0, C.rope, 8, 0, Math.PI / 2); },
  sack: () => S().sph(0.3, 0, 0.2, 0, [0.52, 0.46, 0.34], 0.7, 1.05, 0.8, 1).sph(0.07, 0.2, 0.42, 0, [0.5, 0.44, 0.32], 1.2, 1, 1, 0).hoop(0.05, 0.012, 0.19, 0.38, 0, C.rope, 6),
  cloth: () => S().cyl(0.045, 0.045, 0.36, -0.09, 0.045, 0, C.indigo, 8, Math.PI / 2).cyl(0.045, 0.045, 0.36, 0.01, 0.045, 0, C.white, 8, Math.PI / 2).cyl(0.045, 0.045, 0.36, 0.11, 0.045, 0, [0.5, 0.2, 0.2], 8, Math.PI / 2).cyl(0.045, 0.045, 0.36, -0.04, 0.125, 0, [0.4, 0.42, 0.25], 8, Math.PI / 2).cyl(0.045, 0.045, 0.36, 0.06, 0.125, 0, C.indigo, 8, Math.PI / 2),
  box: () => S().box(0.34, 0.2, 0.26, 0, 0, 0, C.woodN).box(0.36, 0.02, 0.28, 0, 0.2, 0, C.wood).box(0.02, 0.2, 0.27, -0.12, 0.002, 0, C.wood).box(0.02, 0.2, 0.27, 0.12, 0.002, 0, C.wood).box(0.1, 0.07, 0.005, 0, 0.08, -0.132, C.paper),
  fishbox: () => { const s = S().box(0.5, 0.03, 0.34, 0, 0, 0, C.woodN).box(0.5, 0.13, 0.02, 0, 0.03, -0.16, C.woodN).box(0.5, 0.13, 0.02, 0, 0.03, 0.16, C.woodN).box(0.02, 0.13, 0.34, -0.24, 0.03, 0, C.woodN).box(0.02, 0.13, 0.34, 0.24, 0.03, 0, C.woodN); for (let i = 0; i < 5; i++) s.sph(0.05, -0.02 + (i % 2) * 0.05, 0.1 + (i > 2 ? 0.03 : 0), -0.11 + i * 0.055, i % 2 ? C.fish : [0.7, 0.72, 0.74], 0.5, 3.4, 0.8, 0); return s; },
  veg: () => S().cyl(0.035, 0.02, 0.34, 0, 0.04, 0, C.white, 6, Math.PI / 2).cyl(0.035, 0.02, 0.34, 0.08, 0.04, 0.02, C.white, 6, Math.PI / 2).sph(0.06, 0.02, 0.05, -0.2, C.green, 0.7, 1, 1.4, 0).sph(0.06, 0.1, 0.05, -0.18, C.green, 0.7, 1, 1.4, 0).sph(0.07, -0.12, 0.06, 0.05, [0.35, 0.12, 0.3], 0.9, 1, 1.5, 0),
  broom: () => S().cyl(0.014, 0.016, 1.0, 0, 0.82, 0.1, C.bamboo, 5, 0.12).cyl(0.03, 0.12, 0.36, 0, 0.0, 0.03, C.straw, 7).hoop(0.045, 0.01, 0, 0.3, 0.035, C.rope, 6),
  kasa: () => S().cyl(0.02, 0.27, 0.12, 0, 0, 0, C.straw, 14).hoop(0.265, 0.008, 0, 0.005, 0, C.bamboo, 14).hoop(0.14, 0.005, 0, 0.06, 0, C.bamboo, 10),
  waraji: () => { const s = S(); for (let i = 0; i < 4; i++) s.box(0.1, 0.018, 0.25, (i % 2) * 0.03, i * 0.02, (i % 2) * 0.02, i % 2 ? C.straw : [0.6, 0.5, 0.26], i * 0.2); return s.box(0.012, 0.012, 0.3, 0, 0.09, 0, C.rope, 0.8).box(0.012, 0.012, 0.3, 0, 0.09, 0, C.rope, -0.8); },
  mikanbox: () => { const s = S().box(0.52, 0.03, 0.36, 0, 0, 0, C.woodN).box(0.52, 0.2, 0.02, 0, 0.03, -0.17, C.woodN).box(0.52, 0.2, 0.02, 0, 0.03, 0.17, C.woodN).box(0.02, 0.2, 0.36, -0.25, 0.03, 0, C.woodN).box(0.02, 0.2, 0.36, 0.25, 0.03, 0, C.woodN); for (let i = 0; i < 12; i++) s.sph(0.05, -0.17 + (i % 4) * 0.115, 0.21 + ((i * 7) % 3) * 0.012, -0.1 + Math.floor(i / 4) * 0.1, i % 5 ? C.orange : [0.95, 0.55, 0.08], 0.85, 1, 1, 0); return s; },
  crate: () => S().box(0.8, 0.56, 0.6, 0, 0.02, 0, C.woodN).box(0.84, 0.05, 0.64, 0, 0, 0, C.wood).box(0.84, 0.05, 0.64, 0, 0.55, 0, C.wood).box(0.05, 0.56, 0.62, -0.3, 0.02, 0, C.wood).box(0.05, 0.56, 0.62, 0.3, 0.02, 0, C.wood).cyl(0.012, 0.012, 0.86, 0, 0.3, 0.31, C.rope, 4, 0, Math.PI / 2).cyl(0.012, 0.012, 0.86, 0, 0.3, -0.31, C.rope, 4, 0, Math.PI / 2),
  ema: () => { const s = S().box(0.1, 1.9, 0.1, -0.85, 0, 0, C.woodD).box(0.1, 1.9, 0.1, 0.85, 0, 0, C.woodD).box(1.9, 0.06, 0.08, 0, 1.6, 0, C.woodD).box(1.9, 0.06, 0.08, 0, 1.1, 0, C.woodD).box(2.1, 0.05, 0.5, 0, 1.9, 0, C.woodD, 0, 0.2); for (let i = 0; i < 16; i++) { const x = -0.7 + (i % 8) * 0.2, y = i < 8 ? 1.38 : 0.88; s.box(0.15, 0.11, 0.012, x, y + (i % 3) * 0.02, -0.05, C.woodN, 0, 0, (i % 5 - 2) * 0.06).box(0.008, 0.1, 0.008, x, y + 0.11, -0.04, C.red); } return s; },
  harpoon: () => S().cyl(0.016, 0.02, 2.4, 0, 0.03, 0, C.woodN, 6, Math.PI / 2).cyl(0.004, 0.03, 0.26, 0, 0.03, 1.3, C.iron, 4, Math.PI / 2).box(0.09, 0.012, 0.05, 0, 0.024, 1.2, C.iron).hoop(0.03, 0.01, 0, 0.03, -1.0, C.rope, 6),
  whalebone: () => { const s = S(); for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) { const t = i / 5, a = t * 1.25; s.cyl(0.09 - t * 0.05, 0.11 - t * 0.05, 0.62, sx * (1.0 - Math.sin(a) * 0.95), 0.25 + i * 0.5 * Math.cos(a * 0.55), 0, C.bone, 6, 0, sx * (a * 0.75)); } return s.sph(0.2, 0, 0.12, 0.7, C.bone, 0.6, 1, 2.2, 1).sph(0.16, 0.5, 0.1, -0.8, C.bone, 0.6, 1, 1.6, 1); },
  net: () => S().sph(0.7, 0, 0.1, 0, C.net, 0.5, 1, 0.8, 1).sph(0.4, 0.4, 0.2, 0.3, [0.26, 0.24, 0.2], 0.55, 1, 1, 1).sph(0.07, -0.4, 0.34, 0.2, C.woodN, 1, 1, 1, 0).sph(0.07, 0.1, 0.42, -0.3, C.woodN, 1, 1, 1, 0).sph(0.07, 0.55, 0.36, 0.1, C.woodN, 1, 1, 1, 0).hoop(0.3, 0.02, -0.2, 0.36, -0.1, C.rope, 10),
  fish: () => S().sph(0.05, 0, 0.03, 0, C.fish, 0.5, 0.8, 3.0, 1).box(0.005, 0.06, 0.06, 0, 0, -0.17, [0.4, 0.46, 0.5], 0, 0.78),
};

// ───────────── 破片の種類（1 つのプールを形と挙動で使い分ける）
// [sx, sy, sz, 重力, 空気抵抗, 跳ね, 寿命]
const BIT = { plank: [0.05, 0.012, 0.26, 1, 0.3, 0.3, 5], shard: [0.07, 0.012, 0.05, 1, 0.2, 0.35, 6], straw: [0.006, 0.006, 0.16, 0.25, 3.5, 0, 2.6], drop: [0.035, 0.035, 0.035, 1, 0.4, 0, 0.9], paper: [0.09, 0.004, 0.07, 0.18, 4, 0, 3], grain: [0.014, 0.014, 0.014, 1, 0.5, 0.2, 3], chunk: [0.05, 0.04, 0.05, 1, 0.3, 0.25, 5], dust: [0.028, 0.028, 0.028, -0.05, 2.5, 0, 0.9], hoop: [0.2, 0.01, 0.012, 1, 0.3, 0.4, 5] };
const NBIT = 640, NPUD = 40, MAX_AWAKE = 60, GC = 3;
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color(), _pos = { x: 0, z: 0 };
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const gkey = (x, z) => Math.floor(x / GC) * 16384 + Math.floor(z / GC);
const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));

function fallMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uNight: U.uNight }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; varying float vH; attribute float aH; void main(){ vUv = uv; vH = aH; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime, uNight; varying vec2 vUv; varying float vH;
float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = h1(i.x + i.y * 57.0), b = h1(i.x + 1.0 + i.y * 57.0), c = h1(i.x + (i.y + 1.0) * 57.0), d = h1(i.x + 1.0 + (i.y + 1.0) * 57.0); return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
void main(){
  float y = vUv.y * vH; float sp = uTime * (5.0 + 3.0 * (1.0 - vUv.y));
  float s = n2(vec2(vUv.x * 26.0, y * 0.35 + sp * 0.5)) * 0.6 + n2(vec2(vUv.x * 9.0 + 3.0, y * 0.12 + sp * 0.22)) * 0.5 + n2(vec2(vUv.x * 60.0, y * 1.1 + sp * 1.3)) * 0.25;
  float edge = smoothstep(0.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x);
  float a = smoothstep(0.35, 0.95, s) * edge * (0.55 + 0.45 * smoothstep(1.0, 0.8, vUv.y));
  a = max(a, (1.0 - smoothstep(0.0, 0.12, vUv.y)) * edge * 0.85);
  vec3 col = mix(vec3(0.78, 0.86, 0.9), vec3(1.0), s) * (1.0 - 0.72 * uNight);
  gl_FragColor = vec4(col, a * 0.92);
}`,
  });
}

export class Props {
  constructor(scene, env) {
    this.scene = scene; this.env = env; this.onBreak = null; this.onImpact = null;
    this.meshes = {}; this.free = {}; this.top = {}; this.bySite = new Map(); this.grid = new Map(); this.awake = []; this.sway = []; this.falls = new Map();
    this._carried = null; this.count = 0; this.t = 0;
    // 茶色い部分には木目と汚れを実写の板から写す（形ごとの座標で三方向から貼る）
    this.matStd = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0, side: THREE.DoubleSide }), 'propstd', (sh) => {
      sh.uniforms.tGrain = { value: texFile('woodGrey_c.jpg', true, true) };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLp; varying vec3 vLn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vLp = position; vLn = normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLp; varying vec3 vLn; uniform sampler2D tGrain;')
        .replace('#include <color_fragment>', `#include <color_fragment>
  { vec3 an = abs( vLn ); vec2 gu = an.y > 0.7 ? vLp.xz : an.x > an.z ? vLp.zy : vLp.xy; float g1 = dot( texture2D( tGrain, gu * 0.9 + 0.13 ).rgb, vec3( 0.333 ) ), g2 = dot( texture2D( tGrain, gu * 0.31 + 0.4 ).rgb, vec3( 0.333 ) );
    float br = smoothstep( 1.12, 1.5, diffuseColor.r / max( diffuseColor.b, 0.01 ) ); float gm = clamp( g1 / 0.19, 0.35, 1.9 ) * mix( 1.0, clamp( g2 / 0.19, 0.6, 1.4 ), 0.6 );
    diffuseColor.rgb *= mix( mix( 1.0, clamp( g2 / 0.19, 0.7, 1.25 ), 0.45 ), gm, br * 0.8 ); }`); });
    this.matMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.65, side: THREE.DoubleSide });
    this.matGlow = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), 'propglow', (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.55, 0.22) * step(0.5, diffuseColor.r) * ( 0.15 + uNight * 1.6 );'); });
    // 破片と水たまり
    this.bits = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9 }), NBIT); this.bits.frustumCulled = false; for (let i = 0; i < NBIT; i++) this.bits.setMatrixAt(i, ZERO);
    this.bits.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(NBIT * 3).fill(1), 3); scene.add(this.bits);
    this.bit = []; for (let i = 0; i < NBIT; i++) this.bit.push({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, w: 0, life: 0, k: BIT.plank, s: 1, rest: false }); this.bitNext = 0; this.bitLive = 0;
    const pg = new THREE.CircleGeometry(1, 14); pg.rotateX(-Math.PI / 2);
    this.puds = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ roughness: 0.25, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), NPUD); this.puds.frustumCulled = false; this.puds.count = NPUD;
    this.puds.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(NPUD * 3).fill(1), 3); for (let i = 0; i < NPUD; i++) this.puds.setMatrixAt(i, ZERO); scene.add(this.puds);
    this.pud = []; for (let i = 0; i < NPUD; i++) this.pud.push({ life: 0, x: 0, y: 0, z: 0, r: 0, grow: 0 }); this.pudNext = 0;
    this.fallMat = null;
  }

  // ── 種類ごとのメッシュ（最初に使うときに作る）
  mesh(type) {
    let m = this.meshes[type]; if (m) return m;
    const info = PROP_INFO[type]; const geo = (GEO[type] || GEO.box)().done();
    const cap = info.cap || 96; const mat = type === 'chochin' ? this.matGlow : (info.mat === 'metal' || info.mat === 'bronze') ? this.matMetal : this.matStd;
    m = new THREE.InstancedMesh(geo, mat, cap); m.frustumCulled = false; m.count = 0; m.castShadow = !!info.shadow; m.receiveShadow = true;
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    this.scene.add(m); this.meshes[type] = m; this.free[type] = []; this.top[type] = 0; return m;
  }
  alloc(o) {
    const m = this.mesh(o.type), f = this.free[o.type];
    if (f.length) o.slot = f.pop(); else if (this.top[o.type] < m.instanceMatrix.count) { o.slot = this.top[o.type]++; m.count = this.top[o.type]; } else { o.slot = -1; return false; }
    m.setColorAt(o.slot, _c.setRGB(1, 1, 1)); m.instanceColor.needsUpdate = true; return true;
  }
  release(o) { if (o.slot < 0) return; const m = this.meshes[o.type]; m.setMatrixAt(o.slot, ZERO); m.instanceMatrix.needsUpdate = true; this.free[o.type].push(o.slot); o.slot = -1; }
  gridAdd(o) { const k = gkey(o.x, o.z); o.gk = k; let l = this.grid.get(k); if (!l) this.grid.set(k, l = []); l.push(o); }
  gridDel(o) { const l = this.grid.get(o.gk); if (!l) return; const i = l.indexOf(o); if (i >= 0) { l[i] = l[l.length - 1]; l.pop(); } if (!l.length) this.grid.delete(o.gk); }
  gridMove(o) { const k = gkey(o.x, o.z); if (k !== o.gk) { this.gridDel(o); this.gridAdd(o); } }
  near(x, z, r, fn) { const a = Math.floor((x - r) / GC), b = Math.floor((x + r) / GC), c = Math.floor((z - r) / GC), d = Math.floor((z + r) / GC); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const l = this.grid.get(i * 16384 + j); if (l) for (let k = l.length - 1; k >= 0; k--) fn(l[k]); } }

  brokenMap() { if (!state.brokenSet || typeof state.brokenSet !== 'object') state.brokenSet = {}; return state.brokenSet; }

  spawn(type, x, y, z, rot, o, siteId, key) {
    if (!PROP_INFO[type]) type = 'box';
    const info = PROP_INFO[type];
    const p = { type, info, x, y, z, rot: rot || 0, o: o || null, siteId, key, slot: -1, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, q: new THREE.Quaternion().setFromAxisAngle(UP, rot || 0), awake: false, hp: info.hp, alive: true, torn: false, sq: 1, sw: 0, swv: 0, sw2: 0, sw2v: 0, timer: 0, still: 0, wet: false, sc: 1, scy: 1, mate: null, gk: 0, lastSnd: 0 };
    if (type === 'suzu' || type === 'waniguchi') p.scy = THREE.MathUtils.clamp(((o && o.len) || info.hang) / info.hang, 0.6, 1.6);
    if (type === 'bonsho') p.sc = (o && o.s) || 1;
    if (!this.alloc(p)) return null;
    this.gridAdd(p); this.write(p); this.count++;
    if (info.hang) this.sway.push(p);
    return p;
  }
  addSite(site) {
    const list = (site.data && site.data.props) || []; const arr = []; const bm = this.brokenMap();
    for (let i = 0; i < list.length; i++) {
      const d = list[i]; const key = site.id + '#' + i;
      if (d.type === 'fall') { this.addFall(site, d); continue; }
      if (bm[key]) continue;
      const p = this.spawn(d.type, d.x, d.y, d.z, d.rot, d.o, site.id, key); if (!p) continue; arr.push(p);
      if (d.type === 'bonsho') { // 撞木を横に吊る（鐘の正面＝局所 -z 側）
        const s = p.sc, c = Math.cos(d.rot || 0), sn = Math.sin(d.rot || 0); const m = this.spawn('shumoku', d.x + (-1.45 * s) * sn, d.y, d.z + (-1.45 * s) * c, d.rot, null, site.id, null);
        if (m) { m.sc = s; p.mate = m; arr.push(m); this.write(m); }
      }
    }
    this.bySite.set(site.id, arr);
  }
  removeSite(site) {
    const arr = this.bySite.get(site.id); if (arr) { for (const p of arr) if (p.alive) this.kill(p); this.bySite.delete(site.id); }
    const f = this.falls.get(site.id); if (f) { for (const m of f) { this.scene.remove(m); m.geometry.dispose(); } this.falls.delete(site.id); }
  }
  kill(p) {
    if (!p.alive) return; p.alive = false; if (this._carried === p) this._carried = null;
    this.release(p); this.gridDel(p); this.count--;
    let i = this.awake.indexOf(p); if (i >= 0) this.awake.splice(i, 1); p.awake = false;
    if (p.info.hang) { i = this.sway.indexOf(p); if (i >= 0) this.sway.splice(i, 1); }
  }
  addFall(site, d) {
    if (!this.fallMat) this.fallMat = fallMaterial();
    const H = (d.o && d.o.h) || 30, W = (d.o && d.o.w) || 3; const list = this.falls.get(site.id) || []; this.falls.set(site.id, list);
    for (let k = 0; k < 3; k++) {
      const w = W * (k === 0 ? 1 : 0.55), h = H * (k === 0 ? 1 : 0.9 - k * 0.12); const g = new THREE.PlaneGeometry(w, h, 4, 10); g.translate(0, h / 2, 0);
      const P = g.attributes.position; const aH = new Float32Array(P.count); for (let i = 0; i < P.count; i++) { const t = P.getY(i) / h; P.setZ(i, -(1 - t) * (1 - t) * 1.2 + Math.abs(P.getX(i)) * 0.25); aH[i] = h; } g.setAttribute('aH', new THREE.BufferAttribute(aH, 1));
      const m = new THREE.Mesh(g, this.fallMat); m.position.set(d.x, d.y, d.z); m.rotation.y = (d.rot || 0); m.translateX(k === 0 ? 0 : (k === 1 ? -1 : 1) * W * 0.42); m.translateZ(-0.25 * k); m.renderOrder = 3; m.frustumCulled = false;
      this.scene.add(m); list.push(m);
    }
  }

  // ── 行列を書く。転がる物は重心まわりに回す
  write(p) {
    if (p.slot < 0) return; const info = p.info, m = this.meshes[p.type];
    if (info.hang) {
      _e.set(p.sw, p.rot, p.sw2, 'YXZ'); _q.setFromEuler(_e); _s.set(p.sc, p.sc * p.scy * (p.torn ? 0.45 : 1), p.sc); _v.set(p.x, p.y, p.z); _m.compose(_v, _q, _s);
    } else {
      _v.set(0, 1, 0).applyQuaternion(p.q); const up = Math.abs(_v.y); const c = info.h * 0.5 * up + info.r * (1 - up);
      _s.set(1, p.sq, 1); _m.compose(_v.set(p.x, p.y + c * (p.wet ? 0.3 : 1), p.z), p.q, _s); _m2.makeTranslation(0, -info.h * 0.5, 0); _m.multiply(_m2);
    }
    m.setMatrixAt(p.slot, _m); m.instanceMatrix.needsUpdate = true;
  }
  wake(p) { if (p.awake || p.info.fixed || p.info.hang || !p.alive) return; if (this.awake.length >= MAX_AWAKE) { const o = this.awake.shift(); o.awake = false; o.vx = o.vy = o.vz = 0; } p.awake = true; p.still = 0; this.awake.push(p); }
  sound(p, strength, shatter) {
    const mat = p.info.mat, size = Math.max(0.2, p.info.r * 2.2);
    if (shatter) audio.shatter(mat === 'food' ? 'cloth' : mat === 'bronze' ? 'metal' : mat, p.x, p.y, p.z, size);
    else if (this.t - p.lastSnd > 0.07) { p.lastSnd = this.t; audio.impact(mat === 'food' ? 'earth' : mat, strength, p.x, p.y + 0.2, p.z, size); }
    if (this.onImpact && (strength > 0.45 || shatter)) this.onImpact(p.x, p.y, p.z, Math.min(1, (shatter ? 0.8 : strength) * (mat === 'metal' || mat === 'bronze' || mat === 'ceramic' ? 1 : mat === 'wood' || mat === 'bamboo' ? 0.7 : 0.25)), mat);
  }

  // ── 破片・水たまり
  emit(kind, n, x, y, z, col, speed = 2.5, dx = 0, dz = 0, size = 1) {
    const K = BIT[kind];
    for (let i = 0; i < n; i++) {
      const b = this.bit[this.bitNext]; this.bitNext = (this.bitNext + 1) % NBIT; if (!b.on) this.bitLive++;
      const a = rnd(6.283), sp = rnd(0.3, 1) * speed;
      b.on = true; b.k = K; b.x = x + rnd(-0.1, 0.1); b.y = y + rnd(0.02, 0.2); b.z = z + rnd(-0.1, 0.1); b.vx = Math.cos(a) * sp + dx * speed * 0.6; b.vz = Math.sin(a) * sp + dz * speed * 0.6; b.vy = rnd(0.5, 1.4) * speed * (K[3] < 0.3 ? 0.5 : 1);
      b.rx = rnd(6.3); b.ry = rnd(6.3); b.rz = rnd(6.3); b.w = rnd(-9, 9); b.life = K[6] * rnd(0.7, 1.2); b.s = size * rnd(0.6, 1.3); b.rest = false;
      const idx = this.bitNext === 0 ? NBIT - 1 : this.bitNext - 1; b.i = idx; const v = rnd(0.8, 1.15); this.bits.setColorAt(idx, _c.setRGB(col[0] * v, col[1] * v, col[2] * v));
    }
    this.bits.count = NBIT; this.bits.instanceColor.needsUpdate = true;
  }
  puddle(x, z, r, col) {
    const h = HF.heightAt(x, z); const py = Math.max(h, platformY(x, z, h + 0.5, 0.6));
    const p = this.pud[this.pudNext]; const i = this.pudNext; this.pudNext = (this.pudNext + 1) % NPUD;
    p.x = x; p.y = py + 0.02; p.z = z; p.r = r; p.grow = 0.05; p.life = 40; this.puds.setColorAt(i, _c.setRGB(col[0], col[1], col[2])); this.puds.instanceColor.needsUpdate = true;
  }
  spill(p, dx, dz) {
    const k = p.info.spill; if (!k) return; const y = p.y + p.info.h * 0.5;
    if (k === 'water' || k === 'sake' || k === 'shoyu') { this.emit('drop', 14 + p.info.r * 30, p.x, y, p.z, LIQ[k], 2.2, dx, dz, 1); this.puddle(p.x, p.z, 0.3 + p.info.r * 2.2, LIQ[k]); audio.splash(Math.min(1, 0.25 + p.info.r), p.x, p.y, p.z); }
    else if (k === 'rice') { this.emit('grain', 60, p.x, y, p.z, LIQ.rice, 1.6, dx, dz); this.puddle(p.x, p.z, 0.55, LIQ.rice); }
    else if (k === 'charcoal') { this.emit('chunk', 16, p.x, y, p.z, C.black, 2, dx, dz, 1.4); this.emit('dust', 8, p.x, y, p.z, [0.08, 0.08, 0.08], 1, 0, 0, 3); this.puddle(p.x, p.z, 0.5, LIQ.ash); }
    else if (k === 'mikan' || k === 'fish') { const t = k === 'mikan' ? 'mikan1' : 'fish'; const n = k === 'mikan' ? 9 : 5; for (let i = 0; i < n; i++) { const c = this.spawn(t, p.x + rnd(-0.15, 0.15), p.y + 0.15 + rnd(0.2), p.z + rnd(-0.15, 0.15), rnd(6.3), null, p.siteId, null); if (!c) break; c.vx = dx * 1.5 + rnd(-1.6, 1.6); c.vz = dz * 1.5 + rnd(-1.6, 1.6); c.vy = rnd(1.5, 3.2); c.loose = true; const arr = this.bySite.get(p.siteId); if (arr) arr.push(c); this.wake(c); } }
  }

  // ── 壊す
  shatter(p, dx = 0, dz = 0, byPlayer = true) {
    if (!p.alive) return; const info = p.info, mat = info.mat, y = p.y + info.h * 0.5, big = Math.min(2.2, 0.6 + info.r * 2.5);
    this.sound(p, 1, true);
    if (mat === 'wood') { this.emit('plank', Math.round(6 + info.r * 22), p.x, y, p.z, C.woodN, 3, dx, dz, big); this.emit('chunk', 5, p.x, y, p.z, C.wood, 2.4, dx, dz); if (GEO[p.type] && /barrel|bucket|tub/.test(p.type)) this.emit('hoop', 3, p.x, y, p.z, C.hoop, 2.5, dx, dz, big); }
    else if (mat === 'ceramic') { this.emit('shard', Math.round(8 + info.r * 40), p.x, y, p.z, p.type === 'jar' ? C.cer : C.cerW, 3.4, dx, dz, big); this.emit('dust', 3, p.x, y, p.z, [0.6, 0.55, 0.5], 0.8, 0, 0, 2); }
    else if (mat === 'straw' || mat === 'cloth') { this.emit('straw', 40, p.x, y, p.z, C.straw, 2.2, dx, dz, 1.2); this.emit('dust', 6, p.x, y, p.z, [0.6, 0.52, 0.34], 0.8, 0, 0, 3); }
    else if (mat === 'bamboo') { this.emit('straw', 14, p.x, y, p.z, C.bamboo, 3, dx, dz, 2); this.emit('plank', 5, p.x, y, p.z, C.bamboo, 3.2, dx, dz, 0.7); }
    else if (mat === 'food') { const col = p.type === 'fish' ? C.fish : p.type === 'veg' ? C.green : C.orange; this.emit('chunk', 5, p.x, y, p.z, col, 1.6, dx, dz, 0.8); this.emit('drop', 6, p.x, y, p.z, p.type === 'mikan1' ? LIQ.juice : LIQ.water, 1.5, dx, dz, 0.7); this.puddle(p.x, p.z, 0.12 + info.r, p.type === 'mikan1' ? LIQ.juice : LIQ.water); }
    this.spill(p, dx, dz);
    this.finishBreak(p, byPlayer); this.kill(p);
  }
  finishBreak(p, byPlayer) {
    if (p.key) this.brokenMap()[p.key] = 1;
    if (byPlayer && typeof state.broken === 'number' && p.info.value > 0) state.broken++;
    if (this.onBreak) this.onBreak({ type: p.type, label: p.info.label, mat: p.info.mat, value: p.loose ? 0 : p.info.value, x: p.x, y: p.y, z: p.z, siteId: p.siteId, byPlayer: !!byPlayer });
  }
  // 力を加える：素材ごとの反応。戻り値は壊れたかどうか
  hit(p, power, dx, dz, byPlayer = true) {
    if (!p.alive) return false; const info = p.info, mat = info.mat, y = p.y + info.h * 0.6;
    if (info.hang) { // 吊り物：揺れる
      const lx = dx * Math.cos(p.rot) - dz * Math.sin(p.rot), lz = dx * Math.sin(p.rot) + dz * Math.cos(p.rot); const k = p.type === 'bonsho' ? 0.5 : 3.2;
      p.swv += lz * power * k; p.sw2v -= lx * power * k;
      if (p.type === 'chochin') { if (!p.torn) { p.torn = true; this.meshes.chochin.setColorAt(p.slot, _c.setRGB(0.32, 0.28, 0.22)); this.meshes.chochin.instanceColor.needsUpdate = true; this.emit('paper', 12, p.x, p.y - 0.3, p.z, C.paper, 1.6, dx, dz); this.emit('straw', 5, p.x, p.y - 0.3, p.z, C.bamboo, 1.6, dx, dz); this.sound(p, 0.7, true); this.finishBreak(p, byPlayer); p.key = null; return true; } this.sound(p, 0.3); return false; }
      if (p.type === 'bonsho') { audio.bell('bonsho', p.x, p.y - 1, p.z); if (this.onImpact) this.onImpact(p.x, p.y, p.z, 1, 'bronze'); }
      else if (p.type === 'suzu') audio.bell('suzu', p.x, p.y, p.z); else if (p.type === 'waniguchi') audio.bell('waniguchi', p.x, p.y, p.z); else this.sound(p, power);
      return false;
    }
    if (info.fixed) { this.sound(p, Math.min(1, power)); if (mat === 'wood') this.emit('dust', 2, p.x, y, p.z, [0.5, 0.42, 0.3], 0.6, 0, 0, 1.5); return false; }
    // 飛ばす：軽いほどよく飛ぶ
    const imp = power * 7 / Math.sqrt(Math.max(0.25, info.mass)) * (mat === 'bamboo' ? 1.5 : mat === 'metal' ? 1.3 : mat === 'straw' || mat === 'cloth' ? 0.55 : 1);
    p.vx += dx * imp; p.vz += dz * imp; p.vy += Math.min(4.5, imp * (mat === 'bamboo' ? 0.75 : 0.45)); p.wx += dz * imp * 2.2; p.wz -= dx * imp * 2.2; p.wy += rnd(-2, 2) * imp * 0.3; this.wake(p);
    if (mat === 'metal') { this.sound(p, Math.min(1, power)); this.emit('dust', 1, p.x, y, p.z, [0.9, 0.8, 0.5], 0.5); return false; }
    if (mat === 'ceramic') { if (power > 0.3) { this.shatter(p, dx, dz, byPlayer); return true; } this.sound(p, power); return false; }
    if (mat === 'food') { if (power > 0.25) { this.shatter(p, dx, dz, byPlayer); return true; } return false; }
    if (mat === 'straw' || mat === 'cloth') { // へこむ・藁くずが舞う。ほぼ無音
      this.sound(p, Math.min(0.5, power * 0.4)); p.sq = Math.max(0.72, p.sq - 0.06 * power); this.emit('straw', mat === 'straw' ? 9 : 2, p.x, y, p.z, mat === 'straw' ? C.straw : [0.5, 0.46, 0.4], 1.6, dx, dz); this.emit('dust', 2, p.x, y, p.z, [0.6, 0.54, 0.4], 0.5, 0, 0, 2);
      p.hp -= power; if (p.hp <= 0) { this.shatter(p, dx, dz, byPlayer); return true; } return false;
    }
    // 木・竹：数回で割れる
    p.hp -= power * (mat === 'bamboo' ? 0.8 : 1);
    if (p.hp <= 0) { this.shatter(p, dx, dz, byPlayer); return true; }
    this.sound(p, Math.min(1, power)); this.emit(mat === 'bamboo' ? 'straw' : 'chunk', 3, p.x, y, p.z, mat === 'bamboo' ? C.bamboo : C.woodN, 1.6, dx, dz, 0.7);
    if (p.hp < info.hp * 0.5 && info.spill && (info.spill === 'water' || info.spill === 'sake')) this.emit('drop', 5, p.x, y, p.z, LIQ[info.spill], 1.4, dx, dz); // ひびから漏れる
    return false;
  }

  // ── 外から呼ぶ操作
  target(pos, dirx, dirz, reach = 1.9) {
    let best = null, bs = 1e9;
    this.near(pos.x + dirx * reach * 0.5, pos.z + dirz * reach * 0.5, reach, (p) => {
      const info = p.info; if (!p.alive || p === this._carried || info.internal || (!info.pick && !info.use) || (p.torn)) return;
      const dx = p.x - pos.x, dz = p.z - pos.z, d = Math.hypot(dx, dz); if (d > reach + info.r) return;
      const by = info.hang ? p.y - info.hang * p.scy * p.sc : p.y; if (by > pos.y + 2.3 || p.y + (info.hang ? 0 : info.h) < pos.y - 0.9) return;
      const dot = d > 0.05 ? (dx * dirx + dz * dirz) / d : 1; if (dot < 0.25 && d > 0.5) return;
      const s = d * (1.6 - dot) - (info.use ? 0.35 : 0); if (s < bs) { bs = s; best = p; }
    });
    return best;
  }
  strike(pos, dirx, dirz, reach = 1.7, power = 1) {
    const out = [], hits = [];
    this.near(pos.x + dirx * reach * 0.5, pos.z + dirz * reach * 0.5, reach + 0.6, (p) => {
      const info = p.info; if (!p.alive || p === this._carried || info.internal) return;
      const dx = p.x - pos.x, dz = p.z - pos.z, d = Math.hypot(dx, dz); if (d > reach + info.r) return;
      const by = info.hang ? p.y - info.hang * p.scy * p.sc : p.y; if (by > pos.y + 2.2 || (info.hang ? p.y : p.y + info.h) < pos.y - 0.5) return;
      if (d > 0.3 && (dx * dirx + dz * dirz) / d < 0.4) return; hits.push(p);
    });
    hits.sort((a, b) => Math.hypot(a.x - pos.x, a.z - pos.z) - Math.hypot(b.x - pos.x, b.z - pos.z));
    for (let i = 0; i < hits.length && i < 3; i++) { const p = hits[i], mat = p.info.mat; const broke = this.hit(p, power * (i === 0 ? 1 : 0.6), dirx, dirz, true); out.push({ prop: p, mat, broke }); }
    return out;
  }
  pick(p) {
    if (!p || !p.alive || !p.info.pick || this._carried || p.torn) return false;
    const i = this.awake.indexOf(p); if (i >= 0) this.awake.splice(i, 1); p.awake = false; p.vx = p.vy = p.vz = p.wx = p.wy = p.wz = 0; p.wet = false;
    this._carried = p; p.loose = p.loose || false; audio.impact(p.info.mat === 'food' ? 'cloth' : p.info.mat, 0.15, p.x, p.y, p.z, p.info.r * 2); return true;
  }
  get carried() { return this._carried; }
  drop() { const p = this._carried; if (!p) return null; this._carried = null; p.vx = p.vz = 0; p.vy = -0.5; this.wake(p); return p; }
  throwCarried(dirx, dirz, power = 1) {
    const p = this._carried; if (!p) return null; this._carried = null; const sp = (5 + 6 * power) / Math.max(1, Math.pow(p.info.mass, 0.3));
    p.vx = dirx * sp; p.vz = dirz * sp; p.vy = 2.6 + power * 1.6; p.wx = dirz * 7; p.wz = -dirx * 7; p.thrown = true; this.wake(p); audio.whoosh(0.3 + power * 0.4); return p;
  }
  use(p, player) {
    if (!p || !p.alive || !p.info.use) return null; const k = p.info.use;
    if (k === 'bell') { if (p.timer > 0) return null; p.timer = 0.55; if (p.mate) p.mate.swv = -2.6; }
    else if (k === 'suzu') { p.swv += 2.4; p.sw2v += rnd(-1, 1); audio.bell('suzu', p.x, p.y, p.z); }
    else if (k === 'waniguchi') { p.swv += 2.0; audio.bell('waniguchi', p.x, p.y, p.z); }
    else if (k === 'saisen') { audio.ui('coin'); audio.impact('wood', 0.25, p.x, p.y + 0.5, p.z, 1); }
    else if (k === 'drink') { audio.splash(0.15, p.x, p.y, p.z); this.emit('drop', 4, p.x, p.y + 0.1, p.z, LIQ.water, 0.8); }
    else if (k === 'incense') this.emit('dust', 3, p.x, p.y + 0.8, p.z, [0.7, 0.7, 0.72], 0.4, 0, 0, 2);
    return { kind: k, label: p.info.label };
  }

  // ── 毎フレーム
  update(dt, player) {
    dt = Math.min(dt, 0.05); this.t += dt;
    const pp = player && player.pos;
    // 持っている物は胸の前に
    const c = this._carried;
    if (c && pp) { const yaw = player.yaw || 0, fx = Math.sin(yaw), fz = Math.cos(yaw); const f = player.fwd || null; const dx = f ? f.x : fx, dz = f ? f.z : fz; c.x = pp.x + dx * (0.42 + c.info.r * 0.6); c.z = pp.z + dz * (0.42 + c.info.r * 0.6); c.y = pp.y + 0.95; c.q.setFromAxisAngle(UP, Math.atan2(dx, dz)); this.gridMove(c); this.write(c); }
    // 歩いてぶつかった物を蹴る・押す
    if (pp) {
      const pvx = player.vel ? player.vel.x : 0, pvz = player.vel ? player.vel.z : 0, ps = Math.hypot(pvx, pvz), R = player.radius || 0.32;
      if (ps > 0.4) this.near(pp.x, pp.z, R + 0.7, (p) => {
        if (!p.alive || p === c || p.info.fixed || p.info.hang) return; const dx = p.x - pp.x, dz = p.z - pp.z, d = Math.hypot(dx, dz), rr = R + p.info.r * 0.8; if (d > rr || p.y > pp.y + 1.2 || p.y + p.info.h < pp.y - 0.1) return;
        const nx = d > 0.01 ? dx / d : pvx / ps, nz = d > 0.01 ? dz / d : pvz / ps; const vn = pvx * nx + pvz * nz; if (vn <= 0) return;
        const k = Math.min(1, 6 / (2 + p.info.mass)); const was = p.awake; p.vx += nx * vn * k * 1.2; p.vz += nz * vn * k * 1.2; if (p.info.mass < 3) p.vy += vn * 0.3; p.wx += nz * vn * 2 * k; p.wz -= nx * vn * 2 * k; this.wake(p);
        if (!was && vn > 1.5) { if (p.info.mat === 'ceramic' && vn > 5 && p.info.mass < 1) this.hit(p, 0.5, nx, nz, true); else this.sound(p, Math.min(0.6, vn * 0.08 * (p.info.mat === 'metal' ? 2 : 1))); }
      });
    }
    // 起きている物の物理
    for (let i = this.awake.length - 1; i >= 0; i--) { const p = this.awake[i]; if (!p.alive) { this.awake.splice(i, 1); continue; } this.step(p, dt); if (p.alive && !p.awake) { const j = this.awake.indexOf(p); if (j >= 0) this.awake.splice(j, 1); } }
    // 吊り物の揺れ（近くだけ）
    const wind = U.uWind ? U.uWind.value.y : 0.3;
    for (let i = 0; i < this.sway.length; i++) {
      const p = this.sway[i]; const nearP = pp ? Math.abs(p.x - pp.x) + Math.abs(p.z - pp.z) < 60 : true;
      if (p.timer > 0) { p.timer -= dt; if (p.timer <= 0) { audio.bell('bonsho', p.x, p.y - 1, p.z); p.swv += 0.32; if (this.onImpact) this.onImpact(p.x, p.y, p.z, 1, 'bronze'); } }
      if ((!nearP || p.type !== 'chochin' || p.torn) && Math.abs(p.sw) + Math.abs(p.swv) + Math.abs(p.sw2) + Math.abs(p.sw2v) < 0.002) continue;
      const heavy = p.type === 'bonsho', k = heavy ? 9 : p.type === 'shumoku' ? 7 : 16, dmp = heavy ? 0.5 : p.type === 'chochin' ? 0.9 : 1.6;
      if (p.type === 'chochin' && nearP) { p.swv += Math.sin(this.t * 1.7 + p.x) * wind * 1.4 * dt; p.sw2v += Math.cos(this.t * 1.3 + p.z) * wind * 1.4 * dt; }
      p.swv += (-k * p.sw - dmp * p.swv) * dt; p.sw += p.swv * dt; p.sw2v += (-k * p.sw2 - dmp * p.sw2v) * dt; p.sw2 += p.sw2v * dt;
      const lim = heavy ? 0.16 : 0.9; if (p.sw > lim) { p.sw = lim; p.swv *= -0.3; } else if (p.sw < -lim) { p.sw = -lim; p.swv *= -0.3; } if (Math.abs(p.sw2) > lim) { p.sw2 = Math.sign(p.sw2) * lim; p.sw2v *= -0.3; }
      this.write(p);
    }
    this.stepBits(dt);
  }
  step(p, dt) {
    const info = p.info, mat = info.mat;
    p.vy -= 19 * dt; const sp0 = Math.hypot(p.vx, p.vz);
    let nx = p.x + p.vx * dt, nz = p.z + p.vz * dt, ny = p.y + p.vy * dt;
    // 壁
    _pos.x = nx; _pos.z = nz; const hitS = resolveCircle(_pos, Math.max(0.08, info.r * 0.8), ny + 0.05, ny + Math.max(0.15, info.h));
    if (hitS) { let wx = _pos.x - nx, wz = _pos.z - nz; const wl = Math.hypot(wx, wz); if (wl > 1e-5) { wx /= wl; wz /= wl; const vn = p.vx * wx + p.vz * wz; if (vn < 0) { const e = REST[mat] ?? 0.3; p.vx -= (1 + e) * vn * wx; p.vz -= (1 + e) * vn * wz; if (-vn > 1.2) this.land(p, -vn, wx, wz, hitS.sound); } } nx = _pos.x; nz = _pos.z; }
    if (!p.alive) return;
    // 地面・台・水
    const gh = HF.sample(nx, nz); const wl = HF.S.water > -1e8 ? HF.S.water : (gh < 0 ? 0 : -1e9);
    const plat = platformY(nx, nz, Math.max(p.y, ny) + 0.05, 0.25); const ground = Math.max(gh, plat);
    let onGround = false;
    if (ny < wl - info.h * 0.3 && wl > ground) { // 水の中
      if (!p.wet) { p.wet = true; audio.splash(Math.min(1, 0.2 + Math.abs(p.vy) * 0.08 + info.r), nx, wl, nz); this.emit('drop', Math.round(6 + info.r * 20), nx, wl, nz, LIQ.water, 2 + Math.min(3, Math.abs(p.vy) * 0.3)); }
      if (FLOATS[mat]) { p.vy += (wl - info.h * 0.35 - ny) * 30 * dt + 19 * dt; p.vy *= 1 - 4 * dt; p.vx *= 1 - 1.5 * dt; p.vz *= 1 - 1.5 * dt; p.wx *= 1 - 3 * dt; p.wz *= 1 - 3 * dt; if (Math.abs(p.vy) < 0.15 && sp0 < 0.15) p.still += dt; }
      else { p.vy *= 1 - 5 * dt; p.vx *= 1 - 3 * dt; p.vz *= 1 - 3 * dt; p.vy += 12 * dt; }
    } else if (p.wet && ny > wl + 0.1) p.wet = false;
    if (ny <= ground) {
      ny = ground; onGround = true;
      if (p.vy < -1.6) { const v = -p.vy; p.vy = v * (REST[mat] ?? 0.3); if (p.vy < 0.8) p.vy = 0; this.land(p, v, 0, 0, plat > gh ? 'wood' : 'earth'); if (!p.alive) return; } else p.vy = 0;
      // 斜面と摩擦
      const e = 0.5; const sx = (HF.heightAt(nx + e, nz) - gh) / e, sz = (HF.heightAt(nx, nz + e) - gh) / e; const slope = plat > gh ? 0 : Math.hypot(sx, sz);
      const roll = info.roll && (info.lying || Math.abs(_v.set(0, 1, 0).applyQuaternion(p.q).y) < 0.75) || p.type === 'mikan1';
      if (roll) { p.vx -= sx * 9 * dt; p.vz -= sz * 9 * dt; const f = 1 - (mat === 'straw' ? 1.4 : 0.6) * dt; p.vx *= f; p.vz *= f; { const sv = Math.hypot(p.vx, p.vz), dec = 1.3 * dt; if (sv <= dec && slope < 0.15) { p.vx = 0; p.vz = 0; } else if (sv > dec && slope < 0.15) { p.vx *= 1 - dec / sv; p.vz *= 1 - dec / sv; } } p.wx = p.vz / info.r; p.wz = -p.vx / info.r; p.wy *= 1 - 3 * dt; if (mat === 'metal' && sp0 > 1 && this.t - p.lastSnd > 0.22) this.sound(p, Math.min(0.5, sp0 * 0.08)); }
      else { if (slope > 0.55) { p.vx -= sx * 6 * dt; p.vz -= sz * 6 * dt; } const mu = mat === 'straw' || mat === 'cloth' ? 9 : mat === 'bamboo' ? 3.5 : 5.5; const f = Math.max(0, 1 - mu * dt); p.vx *= f; p.vz *= f; const fw = Math.max(0, 1 - 7 * dt); p.wx *= fw; p.wy *= fw; p.wz *= fw; }
      if (Math.hypot(p.vx, p.vz) < 0.12 && Math.abs(p.vy) < 0.1) p.still += dt; else p.still = 0;
    }
    p.x = nx; p.y = ny; p.z = nz;
    // 回転
    const w = Math.hypot(p.wx, p.wy, p.wz);
    if (w > 0.01) { _q.setFromAxisAngle(_v.set(p.wx / w, p.wy / w, p.wz / w), w * dt); p.q.premultiply(_q).normalize(); }
    if (onGround && !info.roll && w < 3) { // 立つか寝るか、近い方へ落ち着く
      _v.set(0, 1, 0).applyQuaternion(p.q); const tall = info.h > info.r * 2.6;
      if (_v.y > (tall ? 0.8 : 0.35)) { _q.setFromUnitVectors(_v, UP); _q2.identity().slerp(_q, Math.min(1, 10 * dt)); p.q.premultiply(_q2).normalize(); }
      else if (_v.y > -0.6 || tall) { _v2.set(_v.x, 0, _v.z); if (_v2.lengthSq() < 1e-4) _v2.set(1, 0, 0); _v2.normalize(); _q.setFromUnitVectors(_v, _v2); _q2.identity().slerp(_q, Math.min(1, 10 * dt)); p.q.premultiply(_q2).normalize(); }
    }
    // ほかの物と押し合う
    if (sp0 > 0.3 || Math.abs(p.vy) > 0.5) this.near(p.x, p.z, info.r + 0.5, (o) => {
      if (o === p || !o.alive || o === this._carried || o.info.internal) return; const oi = o.info; const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz), rr = (info.r + oi.r) * 0.85; if (d >= rr || d < 1e-4) return;
      const oy0 = oi.hang ? o.y - oi.hang * o.sc * o.scy : o.y, oy1 = oi.hang ? o.y : o.y + oi.h; if (p.y > oy1 || p.y + info.h < oy0) return;
      const nx2 = dx / d, nz2 = dz / d; const rel = (p.vx - o.vx) * nx2 + (p.vz - o.vz) * nz2; if (rel <= 0) return;
      const fixed = oi.fixed || oi.hang; const mA = info.mass, mB = fixed ? 1e6 : oi.mass; const j = (1 + 0.3) * rel / (1 / mA + 1 / mB);
      p.vx -= j / mA * nx2; p.vz -= j / mA * nz2; const pen = rr - d; p.x -= nx2 * pen * (fixed ? 1 : 0.5); p.z -= nz2 * pen * (fixed ? 1 : 0.5);
      if (rel > 1.5) { const pw = Math.min(1.5, rel * 0.11 * Math.sqrt(Math.min(4, mA / Math.max(0.2, oi.mass)) + 0.3)); const thrown = !!p.thrown; this.hit(o, fixed ? Math.min(1, rel * 0.1) : pw, nx2, nz2, thrown); if (p.alive) this.land(p, rel, -nx2, -nz2, oi.mat); }
      else if (!fixed) { o.vx += j / mB * nx2; o.vz += j / mB * nz2; this.wake(o); }
    });
    if (!p.alive) return;
    if (p.y < -30) { this.kill(p); return; }
    this.gridMove(p); this.write(p);
    if (p.still > 0.5) { p.awake = false; p.vx = p.vy = p.vz = p.wx = p.wy = p.wz = 0; p.thrown = false; }
  }
  // ぶつかった・落ちた：音と自分へのダメージ
  land(p, v, nx, nz, other) {
    const mat = p.info.mat, thrown = !!p.thrown;
    if (mat === 'ceramic' && v > 3.2) { this.shatter(p, -nx, -nz, thrown || p.byPlayer !== false); return; }
    if (mat === 'food' && v > 5) { this.shatter(p, -nx, -nz, thrown); return; }
    if ((mat === 'wood' || mat === 'bamboo') && v > 6.5 && p.info.hp < 1e8) { p.hp -= (v - 5) * 0.25; if (p.hp <= 0) { this.shatter(p, -nx, -nz, thrown); return; } }
    if (mat === 'straw' && v > 3) this.emit('straw', 4, p.x, p.y + 0.1, p.z, C.straw, 1.2);
    if (mat === 'metal' && v > 4) this.emit('dust', 1, p.x, p.y, p.z, [0.9, 0.8, 0.5], 0.5);
    this.sound(p, Math.min(1, v * 0.1 * (mat === 'metal' ? 1.4 : 1)));
    if (other && other !== 'earth' && v > 3 && other !== mat && this.t - (this._lastOther || 0) > 0.1) { this._lastOther = this.t; audio.impact(other === 'bronze' ? 'bronze' : other, Math.min(0.7, v * 0.06), p.x, p.y, p.z, 1.5); }
    if (p.info.spill === 'water' && v > 4 && mat === 'wood') this.emit('drop', 5, p.x, p.y + p.info.h, p.z, LIQ.water, 1.5);
  }
  stepBits(dt) {
    if (this.bitLive > 0) {
      for (let i = 0; i < NBIT; i++) {
        const b = this.bit[i]; if (!b.on) continue; const K = b.k; b.life -= dt;
        if (b.life <= 0) { b.on = false; this.bitLive--; this.bits.setMatrixAt(i, ZERO); continue; }
        if (!b.rest) {
          b.vy -= 19 * K[3] * dt; const f = Math.max(0, 1 - K[4] * dt); b.vx *= f; b.vz *= f; if (K[4] > 1) b.vy *= f; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.rx += b.w * dt; b.rz += b.w * 0.7 * dt;
          if (b.vy < 0 && K[3] > 0) { const g = HF.heightAt(b.x, b.z); const gp = Math.max(g, platformY(b.x, b.z, b.y + 0.1, 0.2)); if (b.y < gp + 0.01) { b.y = gp + 0.012; if (K[5] > 0 && b.vy < -2) { b.vy *= -K[5]; b.vx *= 0.6; b.vz *= 0.6; b.w *= 0.5; } else { b.rest = true; b.rx = 0; b.rz = 0; if (K === BIT.drop) b.life = Math.min(b.life, 0.05); } } }
        }
        const fade = Math.min(1, b.life * 2.5) * b.s * (K === BIT.dust ? 1 + (0.9 - b.life) * 0.8 : 1);
        _e.set(b.rx, b.ry, b.rz); _q.setFromEuler(_e); _m.compose(_v.set(b.x, b.y, b.z), _q, _s.set(K[0] * fade, K[1] * fade, K[2] * fade)); this.bits.setMatrixAt(i, _m);
      }
      this.bits.instanceMatrix.needsUpdate = true;
    }
    let any = false;
    for (let i = 0; i < NPUD; i++) { const p = this.pud[i]; if (p.life <= 0) continue; any = true; p.life -= dt; p.grow = Math.min(p.r, p.grow + dt * p.r * 1.5); const r = p.life < 6 ? p.grow * p.life / 6 : p.grow; if (p.life <= 0) this.puds.setMatrixAt(i, ZERO); else { _m.makeScale(r, 1, r * 0.85); _m.setPosition(p.x, p.y, p.z); this.puds.setMatrixAt(i, _m); } }
    if (any) this.puds.instanceMatrix.needsUpdate = true;
  }
}
