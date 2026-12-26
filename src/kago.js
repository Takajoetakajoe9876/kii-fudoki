// 駕籠：町の駕籠屋、街道を担がれて行く旅、四つ手駕籠の形。
import * as THREE from '../lib/three.module.min.js';
import * as HF from './heightfield.js';
import { world } from './world.js';
import { state, events, addMoney } from './state.js';
import { audio } from './audio.js';
import { ui } from './ui.js';
import { input } from './input.js';
import { Crowd } from './people.js';
import { patch, canvasTexture, rng } from './gfx.js';
import { addSet, removeSet, resolveCircle, platformY, solidAt } from './collide.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), pick = (l) => l[Math.floor(Math.random() * l.length)];
const POLE = 1.37, FLOOR = 0.22, HOLD = 1.5; // 担いだときの棒の高さ、床の高さ、担ぎ手の位置

// ───────────── 形。竹・網代・畳表・縄・棒の材を分けて積み、材ごとに一つへまとめる
let M = null;
function mats() {
  if (M) return M; const mk = (name, tex, o = {}) => { const m = new THREE.MeshStandardMaterial({ map: tex, bumpMap: o.bump ? tex : null, bumpScale: o.bump || 1, roughness: o.rough ?? 0.85, side: THREE.DoubleSide, color: o.color || 0xffffff }); patch(m, 'kago'); m.name = 'kago-' + name; return m; };
  M = {
    // 枯れた竹：縦の筋と、古びた染み
    bamboo: mk('bamboo', canvasTexture(128, 512, (c, w, h) => { const r = rng(11), g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#a08a4c'); g.addColorStop(0.4, '#bfa765'); g.addColorStop(0.75, '#a99252'); g.addColorStop(1, '#a08a4c'); c.fillStyle = g; c.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '70,52,22' : '226,206,140'},${0.05 + r() * 0.11})`; c.fillRect(r() * w, r() * h, 1 + r() * 1.5, 40 + r() * 240); } for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(56,38,18,${0.05 + r() * 0.12})`; c.beginPath(); c.ellipse(r() * w, r() * h, 2 + r() * 9, 6 + r() * 34, 0, 0, 7); c.fill(); } }), { rough: 0.55, bump: 0.6, color: 0xc4b294 }),
    // 網代：割り竹を斜めに組む
    ajiro: mk('ajiro', canvasTexture(256, 256, (c, w, h) => { const r = rng(5), n = 16, s = w / n; c.fillStyle = '#4a3a1e'; c.fillRect(0, 0, w, h); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = ((x + y) >> 1) % 2 === 0, k = 0.82 + r() * 0.26, col = `rgb(${172 * k | 0},${140 * k | 0},${80 * k | 0})`; const g = v ? c.createLinearGradient(x * s, 0, x * s + s, 0) : c.createLinearGradient(0, y * s, 0, y * s + s); g.addColorStop(0, '#5e4824'); g.addColorStop(0.25, col); g.addColorStop(0.75, col); g.addColorStop(1, '#5e4824'); c.fillStyle = g; c.fillRect(x * s + (v ? 0.8 : 0), y * s + (v ? 0 : 0.8), s - (v ? 1.6 : 0), s - (v ? 0 : 1.6)); } }), { rough: 0.78, bump: 2.2, color: 0xc8b496 }),
    // 畳表：藺草の細い目と、経糸の並び
    goza: mk('goza', canvasTexture(256, 256, (c, w, h) => { const r = rng(8); c.fillStyle = '#ab9f68'; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 2) { const k = r(); c.fillStyle = `rgba(${k < 0.5 ? '92,92,44' : '212,200,146'},${0.14 + r() * 0.24})`; c.fillRect(0, y, w, 1.2); } for (let x = 0; x < w; x += 16) { const g = c.createLinearGradient(x, 0, x + 16, 0); g.addColorStop(0, 'rgba(54,46,18,.42)'); g.addColorStop(0.2, 'rgba(54,46,18,0)'); g.addColorStop(0.8, 'rgba(54,46,18,0)'); g.addColorStop(1, 'rgba(54,46,18,.32)'); c.fillStyle = g; c.fillRect(x, 0, 16, h); } }), { rough: 0.95, bump: 1.2, color: 0xd6c8a4 }),
    rope: mk('rope', canvasTexture(64, 64, (c, w, h) => { c.fillStyle = '#9c8752'; c.fillRect(0, 0, w, h); for (let i = -8; i < 16; i++) { c.strokeStyle = i % 2 ? 'rgba(60,44,18,.75)' : 'rgba(224,204,146,.55)'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, i * 8); c.lineTo(w, i * 8 + 40); c.stroke(); } }), { rough: 1, bump: 2 }),
    // 担ぎ棒：手脂で黒ずんだ杉の丸太
    pole: mk('pole', canvasTexture(128, 512, (c, w, h) => { const r = rng(21); c.fillStyle = '#6e4e30'; c.fillRect(0, 0, w, h); for (let i = 0; i < 420; i++) { c.fillStyle = `rgba(${r() < 0.6 ? '34,20,10' : '176,132,86'},${0.05 + r() * 0.14})`; c.fillRect(r() * w, r() * h, 1, 50 + r() * 300); } for (let i = 0; i < 5; i++) { const x = r() * w, y = r() * h; for (let k = 5; k > 0; k--) { c.fillStyle = k % 2 ? '#40290f' : '#5c3e22'; c.beginPath(); c.ellipse(x, y, k * 1.6, k * 3.4, 0, 0, 7); c.fill(); } } }), { rough: 0.5, bump: 0.8 }),
    ai: mk('ai', canvasTexture(128, 128, (c, w, h) => { const r = rng(31); c.fillStyle = '#25364f'; c.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 16) { c.fillStyle = '#5c6d80'; c.fillRect(x, 0, 2, h); c.fillStyle = '#1b283c'; c.fillRect(x + 7, 0, 3, h); } for (let i = 0; i < 2200; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '10,14,22' : '146,160,178'},.12)`; c.fillRect(r() * w, r() * h, 2, 1); } }), { rough: 1, bump: 0.6 }),
    red: mk('red', null, { rough: 1, color: 0x8e2a20 }),
    paper: (() => { const t = canvasTexture(256, 128, (c, w, h) => { c.fillStyle = '#efe2be'; c.fillRect(0, 0, w, h); for (let i = 0; i < 13; i++) { c.fillStyle = 'rgba(120,88,44,.4)'; c.fillRect(0, i * h / 13, w, 1.6); } c.fillStyle = '#1a1009'; c.font = '56px "Yuji Syuku","Shippori Mincho","Hiragino Mincho ProN",serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; for (const x of [0.25, 0.75]) c.fillText('駕', w * x, h / 2); }); const m = new THREE.MeshStandardMaterial({ map: t, emissive: 0xffa04a, emissiveMap: t, emissiveIntensity: 0, roughness: 1, side: THREE.DoubleSide }); patch(m, 'kago'); return m; })(),
    sign: mk('sign', canvasTexture(128, 384, (c, w, h) => { const r = rng(41); c.fillStyle = '#8a6a44'; c.fillRect(0, 0, w, h); for (let i = 0; i < 150; i++) { c.fillStyle = `rgba(52,32,14,${0.05 + r() * 0.13})`; c.fillRect(r() * w, r() * h, 1.4, 60 + r() * 260); } c.fillStyle = '#120b06'; c.font = '104px "Yuji Syuku","Shippori Mincho","Hiragino Mincho ProN",serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; [...'かご'].forEach((q, i) => c.fillText(q, w / 2, h * (0.28 + i * 0.4))); }, { repeat: false }), { rough: 0.9 }),
  }; return M;
}
class Pack {
  constructor() { this.b = {}; }
  add(mat, g, m) { const b = this.b[mat] || (this.b[mat] = { p: [], n: [], u: [], i: [] }); if (m) g.applyMatrix4(m); const o = b.p.length / 3, P = g.attributes; for (const v of P.position.array) b.p.push(v); for (const v of P.normal.array) b.n.push(v); for (const v of P.uv.array) b.u.push(v); if (g.index) for (const v of g.index.array) b.i.push(v + o); else for (let k = 0; k < P.position.count; k++) b.i.push(k + o); g.dispose(); return this; }
  cyl(mat, a, b, r0, r1 = r0, seg = 9, tile = 1.1) { const d = b.clone().sub(a), L = d.length(), g = new THREE.CylinderGeometry(r1, r0, L, seg, 1); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * L / tile); return this.add(mat, g, new THREE.Matrix4().compose(a.clone().addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1))); }
  // 竹の竿：節ごとに少しふくらみ、節の上に白い粉の段がつく
  bamboo(a, b, r, step = 0.2) { const L = a.distanceTo(b), d = b.clone().sub(a).normalize(); this.cyl('bamboo', a, b, r, r * 0.94, 10); for (let s = step * 0.6; s < L - 0.02; s += step * (0.92 + ((s * 7) % 1) * 0.2)) { const c = a.clone().addScaledVector(d, s); this.cyl('bamboo', c.clone().addScaledVector(d, -0.006), c.clone().addScaledVector(d, 0.004), r * 0.98, r * 1.2, 10); this.cyl('bamboo', c.clone().addScaledVector(d, 0.004), c.clone().addScaledVector(d, 0.011), r * 1.2, r * 0.98, 10); } return this; }
  tube(mat, pts, r, seg = 14, rad = 7, tile = 0.1) { const cv = new THREE.CatmullRomCurve3(pts), L = cv.getLength(), g = new THREE.TubeGeometry(cv, seg, r, rad, false), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { const u = uv.getX(i); uv.setXY(i, uv.getY(i), u * L / tile); } return this.add(mat, g); }
  // 四隅を結ぶ面。bow は真ん中のふくらみ
  sheet(mat, a, b, c, d, tu, tv, nu = 6, nv = 6, bow = null) { const g = new THREE.PlaneGeometry(1, 1, nu, nv), p = g.attributes.position, uv = g.attributes.uv, wu = a.distanceTo(b) / tu, wv = a.distanceTo(d) / tv, q = V(0, 0, 0), e = V(0, 0, 0); for (let i = 0; i < p.count; i++) { const u = uv.getX(i), v = uv.getY(i); q.copy(a).lerp(b, u); e.copy(d).lerp(c, u); q.lerp(e, v); if (bow) q.addScaledVector(bow, Math.sin(u * Math.PI) * Math.sin(v * Math.PI)); p.setXYZ(i, q.x, q.y, q.z); uv.setXY(i, u * wu, v * wv); } g.computeVertexNormals(); return this.add(mat, g); }
  // 縄の巻き。軸 ax のまわりに n 重
  coil(c, ax, r, n, t = 0.008) { for (let i = 0; i < n; i++) { const g = new THREE.TorusGeometry(r, t, 6, 14); this.add('rope', g, new THREE.Matrix4().compose(c.clone().addScaledVector(ax, (i - (n - 1) / 2) * t * 1.75), new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), ax), V(1, 1, 1))); } return this; }
  group() { const g = new THREE.Group(), T = mats(); for (const k in this.b) { const b = this.b[k], q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); q.setIndex(b.i); const m = new THREE.Mesh(q, T[k]); m.castShadow = m.receiveShadow = true; g.add(m); } return g; }
}
// 四つ手駕籠。四本の竹で床を吊り、網代の屋根をのせ、左右に畳表の垂れ。+z が前、y=0 は担いで歩くときの地面
let PROTO = null;
function proto() {
  if (PROTO) return PROTO; const P = new Pack(), X = 0.36, Z = 0.46, Y = V(0, 1, 0), ZZ = V(0, 0, 1);
  // 担ぎ棒と、肩の当たる所・吊り元の縄
  P.cyl('pole', V(0, POLE, -2.05), V(0, POLE, 0), 0.034, 0.043, 14, 1.4).cyl('pole', V(0, POLE, 0), V(0, POLE, 2.05), 0.043, 0.034, 14, 1.4); for (const s of [-1, 1]) { P.coil(V(0, POLE, s * 0.38), ZZ, 0.05, 9, 0.0085); P.coil(V(0, POLE, s * 1.94), ZZ, 0.038, 4, 0.006); }
  // 四本の竹：床の隅から立ち、上でしなって棒へ寄る
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const pts = [V(sx * X, FLOOR - 0.03, sz * Z), V(sx * (X + 0.012), 0.62, sz * Z), V(sx * (X + 0.004), 0.98, sz * (Z - 0.005)), V(sx * 0.285, 1.2, sz * (Z - 0.03)), V(sx * 0.13, 1.325, sz * 0.40), V(sx * 0.018, POLE + 0.028, sz * 0.38)]; const cv = new THREE.CatmullRomCurve3(pts); P.tube('bamboo', pts, 0.0165, 26, 9, 1.1); for (let u = 0.07; u < 0.95; u += 0.135) { const c = cv.getPointAt(u), t = cv.getTangentAt(u); P.cyl('bamboo', c.clone().addScaledVector(t, -0.006), c.clone().addScaledVector(t, 0.004), 0.0165, 0.0205, 9).cyl('bamboo', c.clone().addScaledVector(t, 0.004), c.clone().addScaledVector(t, 0.011), 0.0205, 0.0165, 9); } P.coil(V(sx * X, FLOOR + 0.02, sz * Z), Y, 0.026, 5, 0.006); P.coil(V(sx * (X + 0.012), 0.6, sz * Z), Y, 0.0235, 4, 0.005); P.coil(V(sx * 0.325, 1.13, sz * (Z - 0.02)), Y, 0.026, 4, 0.005); }
  // 床：枠の竹、割り竹の簀の子、裏の横木
  for (const sx of [-1, 1]) P.bamboo(V(sx * X, FLOOR, -Z - 0.07), V(sx * X, FLOOR, Z + 0.07), 0.021); for (const z of [-Z, 0, Z]) P.bamboo(V(-X - 0.06, FLOOR - 0.035, z), V(X + 0.06, FLOOR - 0.035, z), 0.018); for (let i = 0; i < 15; i++) { const x = -X + 0.03 + i * (2 * X - 0.06) / 14; P.add('bamboo', new THREE.BoxGeometry(0.036, 0.008, 2 * Z + 0.05), new THREE.Matrix4().makeTranslation(x, FLOOR + 0.02 + (i % 2) * 0.002, 0)); }
  // 敷物：畳表と、縞の座布団
  P.sheet('goza', V(-X + 0.02, FLOOR + 0.031, Z - 0.02), V(X - 0.02, FLOOR + 0.031, Z - 0.02), V(X - 0.02, FLOOR + 0.031, -Z + 0.02), V(-X + 0.02, FLOOR + 0.031, -Z + 0.02), 0.34, 0.34); { const g = new THREE.SphereGeometry(1, 26, 12), p = g.attributes.position, uv = g.attributes.uv, se = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e); for (let i = 0; i < p.count; i++) { const x = se(p.getX(i), 0.42) * 0.29, y = se(p.getY(i), 0.8) * 0.034 * (1 - 0.35 * Math.exp(-(p.getX(i) ** 2 + p.getZ(i) ** 2) * 5)), z = se(p.getZ(i), 0.42) * 0.32; p.setXYZ(i, x, y, z); uv.setXY(i, x * 4, z * 4); } g.computeVertexNormals(); P.add('ai', g, new THREE.Matrix4().makeTranslation(0, FLOOR + 0.066, -0.06)); }
  // 腰まわりの網代。前は低く、後ろは背もたれの高さまで
  for (const [sz, top] of [[1, 0.56], [-1, 0.84]]) { P.sheet('ajiro', V(-X, FLOOR, sz * (Z + 0.012)), V(X, FLOOR, sz * (Z + 0.012)), V(X, top, sz * (Z + 0.02)), V(-X, top, sz * (Z + 0.02)), 0.24, 0.24, 8, 6, V(0, 0, sz * 0.03)); P.bamboo(V(-X - 0.045, top, sz * (Z + 0.02)), V(X + 0.045, top, sz * (Z + 0.02)), 0.0135, 0.17); for (const sx of [-1, 1]) P.coil(V(sx * (X + 0.012), top, sz * (Z + 0.008)), Y, 0.026, 3, 0.005); }
  for (const sx of [-1, 1]) { P.sheet('ajiro', V(sx * (X + 0.014), FLOOR, -Z), V(sx * (X + 0.014), FLOOR, Z), V(sx * (X + 0.02), 0.43, Z), V(sx * (X + 0.02), 0.43, -Z), 0.24, 0.24, 8, 4, V(sx * 0.015, 0, 0)); P.bamboo(V(sx * (X + 0.02), 0.43, -Z - 0.04), V(sx * (X + 0.02), 0.43, Z + 0.04), 0.0125, 0.18); }
  // 屋根：むくりのついた網代に、畳表の覆い。縁を割り竹で押さえる
  { const RX = 0.33, RZ = 0.565, ry = (x) => 1.245 - 0.125 * (x / RX) ** 2; for (const [mat, dy, k] of [['goza', 0.012, 1], ['ajiro', 0, 0.985]]) { const g = new THREE.PlaneGeometry(1, 1, 18, 10), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) { const x = (uv.getX(i) * 2 - 1) * RX * k, z = (uv.getY(i) * 2 - 1) * RZ * k; p.setXYZ(i, x, ry(x) + dy - 0.014 * (z / RZ) ** 2, z); uv.setXY(i, z / 0.3, x / 0.3); } g.computeVertexNormals(); P.add(mat, g); }
    for (const z of [-0.56, -0.28, 0, 0.28, 0.56]) P.tube('bamboo', [-1, -0.5, 0, 0.5, 1].map((u) => V(u * RX, ry(u * RX) - 0.012 - 0.014 * (z / RZ) ** 2, z)), 0.0085, 14, 6, 1.1); for (const sx of [-1, 1]) for (const dy of [0.02, -0.016]) P.bamboo(V(sx * RX, ry(RX) + dy - 0.006, -RZ - 0.02), V(sx * RX, ry(RX) + dy - 0.006, RZ + 0.02), 0.0095, 0.19); for (const sx of [-0.55, 0.55]) P.bamboo(V(sx * RX, ry(sx * RX) - 0.022, -RZ + 0.02), V(sx * RX, ry(sx * RX) - 0.022, RZ - 0.02), 0.0095, 0.2); for (const sz of [-1, 1]) { P.tube('bamboo', [-1, -0.5, 0, 0.5, 1].map((u) => V(u * RX, ry(u * RX) + 0.013, sz * RZ)), 0.0095, 14, 6, 1.1); P.coil(V(0, 1.27, sz * 0.38), ZZ, 0.03, 3, 0.006); } }
  // 力綱：揺れに耐えるため、客が握る
P.tube('red', [V(-0.03, POLE - 0.04, 0.35), V(-0.026, 1.22, 0.35), V(-0.018, 1.07, 0.352), V(0, 1.015, 0.354), V(0.018, 1.07, 0.352), V(0.026, 1.22, 0.35), V(0.03, POLE - 0.04, 0.35)], 0.0075, 30, 7).coil(V(0, POLE, 0.335), ZZ, 0.048, 3, 0.007);
  const body = P.group();
  // 垂れ：巻き上げた形と、下ろした形
  const roll = (sx) => { const Q = new Pack(), x = sx * 0.352, y = 1.075; Q.cyl('goza', V(x, y, -0.42), V(x, y, 0.42), 0.046, 0.046, 18, 0.34); for (const r of [0.036, 0.024, 0.012]) for (const sz of [-1, 1]) Q.add('goza', new THREE.TorusGeometry(r, 0.0045, 5, 14), new THREE.Matrix4().makeTranslation(x, y, sz * 0.42)); for (const z of [-0.24, 0.24]) { Q.coil(V(x, y, z), ZZ, 0.049, 2, 0.0055); Q.tube('rope', [V(x, y - 0.045, z), V(x + sx * 0.008, y - 0.12, z), V(x, y - 0.2, z + 0.008)], 0.0045, 8, 5); } return Q.group(); };
  const down = (sx) => { const Q = new Pack(), x = sx * 0.372; Q.sheet('goza', V(x, 0.36, -0.43), V(x, 0.36, 0.43), V(sx * 0.345, 1.115, 0.43), V(sx * 0.345, 1.115, -0.43), 0.34, 0.34, 8, 12, V(sx * 0.024, 0, 0)); for (const [y, xx] of [[0.36, x], [1.112, sx * 0.346]]) Q.sheet('ai', V(xx + sx * 0.004, y - 0.02, -0.433), V(xx + sx * 0.004, y - 0.02, 0.433), V(xx + sx * 0.004, y + 0.025, 0.433), V(xx + sx * 0.004, y + 0.025, -0.433), 0.3, 0.3, 1, 1); Q.bamboo(V(x, 0.352, -0.44), V(x, 0.352, 0.44), 0.009, 0.2); return Q.group(); };
  // 棒先の小田原提灯
  const lamp = new THREE.Group(); { const pts = []; for (let i = 0; i <= 26; i++) pts.push(new THREE.Vector2(0.058 + (i % 2) * 0.0035, i / 26 * 0.2)); const pm = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), mats().paper); pm.position.y = -0.33; const Q = new Pack(); for (const y of [-0.34, -0.13]) Q.cyl('pole', V(0, y, 0), V(0, y + 0.018, 0), 0.064, 0.064, 18); Q.tube('rope', [V(0, 0.05, 0), V(0.004, -0.04, 0), V(0, -0.115, 0)], 0.005, 6, 5).coil(V(0, 0.0, 0), ZZ, 0.042, 2, 0.006); lamp.add(pm, Q.group()); lamp.position.set(0, POLE, 0.86); }
  return (PROTO = { body, roll: [roll(1), roll(-1)], down: [down(1), down(-1)], lamp });
}
function makeKago() {
  const p = proto(), g = new THREE.Group(), u = g.userData; g.add(p.body.clone()); u.roll = p.roll.map((q) => q.clone()); u.down = p.down.map((q) => q.clone()); u.lamp = p.lamp.clone(); g.add(...u.roll, ...u.down, u.lamp); u.blinds = (l, r) => { [l, r].forEach((v, i) => { u.roll[i].visible = !v; u.down[i].visible = !!v; }); }; u.blinds(0, 0); u.lamp.visible = false; g.rotation.order = 'YXZ'; return g;
}
let STICK = null; const makeStick = () => { if (!STICK) { const P = new Pack(); P.cyl('pole', V(0, 0, 0), V(0, 1.22, 0), 0.012, 0.015, 8).coil(V(0, 1.0, 0), V(0, 1, 0), 0.0165, 6, 0.004); STICK = P.group(); } return STICK.clone(); };
let SIGN = null; const makeSign = () => { if (!SIGN) { const P = new Pack(); P.cyl('pole', V(0, 0, 0), V(0, 1.72, 0), 0.03, 0.026, 10); P.add('pole', new THREE.BoxGeometry(0.36, 0.03, 0.09), new THREE.Matrix4().makeTranslation(0, 1.71, 0.01)); SIGN = P.group(); for (const s of [1, -1]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.78), mats().sign); b.position.set(0, 1.27, s * 0.034); if (s < 0) b.rotation.y = Math.PI; b.castShadow = true; SIGN.add(b); } } return SIGN.clone(); };

// ───────────── 道のきまり。駕籠の入れる道・割増の道・入れない道
const NO = {
  choishi: '町石道は、一町ごとの石に手を合わせて登る道。担がれて行く人はおらん。お山へは、学文路から不動坂へ回りなはれ。',
  'amano-michi': '天野の里へは、肩幅ほどの山道や。棒が曲がり切れん。', kohechi: '小辺路は、伯母子に三浦に果無と、大きな峠がいくつも続く。空の駕籠でも越えられん。', kumotori: '大雲取は胴切坂というてな、石の段が胸につくほど立っとる。あそこは、己の足だけの道や。',
  akagi: '赤木越は細い尾根道や。二人並んで担げる幅が無い。', dainichi: '大日越は木の根の急坂や。駕籠は勘弁しとくれ。', okugake: '奥駈は行者さんの修行の道。担がれて行ったら、修行にならん。', 'asama-michi': '朝熊の岳道は坂がきつい。お参りは、歩いて登るもんや。',
};
const NO_TRAIL = '杣人や行者の通う細道や。長い棒では、曲がり角が抜けられん。';
const NO_PLACE = { yakiyama: '八鬼山は、西国一の難所。岩の段が続いて、駕籠はとても担ぎ上げられん。あの山だけは、足で越えなはれ。' };
const NO_END = { koyasan: '女人堂から先は、お山の内。駕籠は遠慮して、ここまでにしとります。' };
const PASS = { shishigase: '鹿ヶ瀬の坂', magose: '馬越の石畳', nisaka: '荷坂の峠', takami: '高見の峠' };
const EXTRA = new Set(['yamanaka', 'kamuro', 'haibara', 'haze', 'take', 'mitsue', 'tochihara', 'nyonindo']), HAS = { castle: 1, post: 1, monzen: 1, port: 1 };
const isStop = (p) => p.id !== 'koyasan' && (EXTRA.has(p.id) || (HAS[p.t] && p.s >= 2));
const RI = 392.7, PER_RI = 24, BOAT = 16;

let NET = null;
function net() {
  if (NET) return NET; const st = [], by = new Map(); const R = world.routes;
  const stop = (r, i) => { const k = r.id + ':' + i; let s = by.get(k); if (!s) { by.set(k, s = { r, i, x: r.p[i * 2], z: r.p[i * 2 + 1], pl: null, e: [], n: st.length }); st.push(s); } return s; };
  const nearest = (r, x, z) => { let b = 0, bd = 1e18; for (let i = 0; i < r.n; i++) { const d = (r.p[i * 2] - x) ** 2 + (r.p[i * 2 + 1] - z) ** 2; if (d < bd) { bd = d; b = i; } } return [b, Math.sqrt(bd)]; };
  for (const r of R) { stop(r, 0); stop(r, r.n - 1); for (const p of world.places) { const [i, d] = nearest(r, p.x, p.z); if (d < Math.max(24, p.R * 0.8)) stop(r, i).pl = p; } }
  const links = []; for (const r of R) for (const i of [0, r.n - 1]) for (const q of R) { if (q === r) continue; const [j, d] = nearest(q, r.p[i * 2], r.p[i * 2 + 1]); if (d < 25) links.push([stop(r, i), stop(q, j), d]); }
  for (const r of R) { const l = st.filter((s) => s.r === r).sort((a, b) => a.i - b.i); for (let k = 1; k < l.length; k++) { const a = l[k - 1], b = l[k], len = r.cum[b.i] - r.cum[a.i]; let m = r.k === 'kodo' ? 1.5 : 1, no = NO[r.id] || (r.k === 'trail' ? NO_TRAIL : null); for (const s of [a, b]) if (s.pl) { if (NO_PLACE[s.pl.id]) no = NO_PLACE[s.pl.id]; if (NO_END[s.pl.id]) no = no || NO_END[s.pl.id]; if (PASS[s.pl.id]) m = Math.max(m, 1.8); } a.e.push({ to: b, len, m, no }); b.e.push({ to: a, len, m, no }); } }
  for (const [a, b, d] of links) { a.e.push({ to: b, len: d, m: 1, link: 1 }); b.e.push({ to: a, len: d, m: 1, link: 1 }); }
  return (NET = st);
}
const routeStops = (id) => net().filter((s) => s.pl && s.pl.id === id && s.e.some((e) => !e.no && !e.link));
// 出立の町から、行ける所すべてへの道
function reach(id, max = 5200) {
  const st = net(), D = new Float64Array(st.length).fill(1e18), from = new Array(st.length).fill(null), q = []; for (const s of routeStops(id)) { D[s.n] = 0; q.push(s); }
  while (q.length) { let k = 0; for (let i = 1; i < q.length; i++) if (D[q[i].n] < D[q[k].n]) k = i; const a = q.splice(k, 1)[0]; if (a.done === D) continue; a.done = D; for (const e of a.e) { if (e.no) continue; const d = D[a.n] + e.len * e.m + 0.01; if (d < D[e.to.n]) { D[e.to.n] = d; from[e.to.n] = [a, e]; q.push(e.to); } } }
  const out = new Map(); for (const s of st) { if (!s.pl || s.pl.id === id || !isStop(s.pl) || D[s.n] > max * 1.8) continue; const o = out.get(s.pl.id); if (!o || D[s.n] < o.d) out.set(s.pl.id, { p: s.pl, d: D[s.n], s }); }
  return [...out.values()].map((o) => { const legs = []; for (let s = o.s; from[s.n]; s = from[s.n][0]) legs.unshift([from[s.n][0], s, from[s.n][1]]); return { p: o.p, legs, len: legs.reduce((a, l) => a + l[2].len, 0), w: o.d }; }).filter((o) => o.len > 60 && o.len < max).sort((a, b) => a.len - b.len);
}
// 一本の線にのばす。渡し場・峠・途中の町を、道のりの順に並べておく
function trace(o) {
  const X = [], Z = [], Yy = [], W = [], marks = []; const cross = []; const put = (x, z, y, w) => { const n = X.length; if (n && Math.hypot(x - X[n - 1], z - Z[n - 1]) < 0.4) return; X.push(x); Z.push(z); Yy.push(y); W.push(w); };
  for (const [a, b, e] of o.legs) { if (e.link) { put(b.x, b.z, HF.heightAt(b.x, b.z), 0); continue; } const r = a.r, k = b.i > a.i ? 1 : -1; for (let i = a.i; ; i += k) { put(r.p[i * 2], r.p[i * 2 + 1], r.ys[i], r.width); for (const f of world.ferries) if (f.route === r && f.i === i) cross.push([X.length - 1, f]); if (i === b.i) break; } if (b.pl) marks.push([X.length - 1, b.pl]); }
  const n = X.length, cum = new Float32Array(n); for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]); const total = cum[n - 1], ev = [];
  for (const [i, f] of cross) { const h = f.w * 0.5 + HF.riverBank(f.w) * 0.8 + 1; ev.push({ d: Math.max(0, cum[i] - h), to: Math.min(total, cum[i] + h), kind: 'boat', river: f.river?.name || '川' }); } for (const [i, p] of marks) if (p.id !== o.p.id) ev.push(PASS[p.id] ? { d: Math.max(0, cum[i] - 160), kind: 'pass', p } : { d: Math.max(0, cum[i] - p.R * 0.9), kind: 'place', p });
  ev.sort((a, b) => a.d - b.d); return { X, Z, Y: Yy, W, cum, n, total, ev };
}
function at(T, d, out) { d = clamp(d, 0, T.total - 0.001); let lo = 0, hi = T.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T.cum[m] <= d) lo = m; else hi = m; } const t = (d - T.cum[lo]) / Math.max(1e-6, T.cum[hi] - T.cum[lo]); out.x = T.X[lo] + (T.X[hi] - T.X[lo]) * t; out.z = T.Z[lo] + (T.Z[hi] - T.Z[lo]) * t; out.y = T.Y[lo] + (T.Y[hi] - T.Y[lo]) * t; out.w = Math.min(T.W[lo], T.W[hi]); const dx = T.X[hi] - T.X[lo], dz = T.Z[hi] - T.Z[lo], l = Math.hypot(dx, dz) || 1; out.dx = dx / l; out.dz = dz / l; return out; }
const boats = (T) => T.ev.filter((e) => e.kind === 'boat'); const fareOf = (o, T, night) => Math.max(24, Math.round(o.w / RI * PER_RI * (night ? 1.3 : 1) / 4) * 4) + boats(T).filter((b) => b.river !== '宮川').length * BOAT;

const MEN = [{ kind: 'hikyaku', color: 0, variant: 411, age: 31, name: '先棒の男' }, { kind: 'hikyaku', color: 11, variant: 977, age: 26, name: '後棒の男' }];
const CHANT = ['えっ、ほっ', 'ほい、さっ', 'えっ、ほっ', 'ほい、ほい'];
const LEAN = 0.24; // 息杖は、振り出した左手の下に突く
const _a = {}, _b = {}, _o = {};

export class Kago {
  constructor(game) { this.G = game; this.scene = game.env.scene; this.player = game.player; this.posts = new Map(); this.R = null; this.back = null; this.crowd = null; this.view = 'out'; this.lampOn = false; this.T = 0; this.cool = 0; this.missed = []; }
  get riding() { return !!this.R; }
  get open() { const h = this.G.env.time; return h >= 5 && h < 21; }
  man() { if (!this.crowd) this.crowd = new Crowd(this.scene, 14); return this.crowd.alloc(); }
  // 担ぎ手。担ぐときは、肩に棒を当てる腕の形を飛脚から借り、天秤の荷は持たせない
  put(i, m, x, y, z, yaw, anim, t, extra) { if (i < 0) return; this.crowd.set(i, { kind: anim === 'run' || anim === 'walk' ? m.kind : 'fisher', color: m.color, variant: m.variant, age: m.age, sex: 'm', scale: 1, x, y, z, yaw, anim, t, ...extra }); const H = this.crowd.held && this.crowd.held[i]; if (H) for (const k in H) delete H[k]; }

  // ───────── 町の駕籠屋
  addSite(s) {
    const p = s.place; if (!p || !isStop(p) || this.posts.has(s)) return; const stops = routeStops(p.id); if (!stops.length) return; const spot = this.spot(s, p, stops); if (!spot) { this.missed.push(p.id); return; }
    const g = makeKago(); g.position.set(spot.x, spot.y - FLOOR + 0.055, spot.z); g.rotation.set(spot.pitch, spot.yaw, 0); const sign = makeSign(); const c = Math.cos(spot.yaw), n = Math.sin(spot.yaw), W = (lx, lz) => [spot.x + lx * c + lz * n, spot.z - lx * n + lz * c]; const [sx, sz] = W(-spot.side * 0.75, -1.45); sign.position.set(sx, HF.heightAt(sx, sz), sz); sign.rotation.y = spot.yaw; this.scene.add(g, sign);
    const box = (lx, lz, hx, hz, y0, y1) => { const q = W(lx, lz); return { x: q[0], z: q[1], hx, hz, c, s: n, y0: spot.y + y0, y1: spot.y + y1, sound: 'wood' }; }; const solids = [box(0, 0, 0.4, 0.52, -0.3, 1.14), box(0, 1.28, 0.05, 0.78, 1.0, 1.3), box(0, -1.28, 0.05, 0.78, 1.0, 1.3), box(-spot.side * 0.75, -1.45, 0.06, 0.06, -0.3, 1.9)];
    const men = [W(spot.side * 0.72, 0.95), W(-spot.side * 0.55, 1.75)].map(([x, z], i) => ({ ...MEN[i], x, y: 0, z, yaw: spot.yaw + (i ? Math.PI * 0.75 : Math.PI / 2) * spot.side, i: -1, t: i * 2, base: spot.yaw + (i ? 0.5 : 1.35) * spot.side })); for (const m of men) m.y = Math.max(HF.heightAt(m.x, m.z), platformY(m.x, m.z, spot.y + 0.3, 0.3)); addSet(solids, []);
    this.posts.set(s, { s, p, g, sign, solids, men, out: false, ...spot });
  }
  removeSite(s) { const q = this.posts.get(s); if (!q) return; this.scene.remove(q.g, q.sign); removeSet(q.out ? q.solids.slice(3) : q.solids, []); for (const m of q.men) if (m.i >= 0) this.crowd.free(m.i); this.posts.delete(s); }
  // 道ばたの空いた所を探す。戸口・店先・木・物の前は避ける
  spot(s, p, stops) {
    const KEEP = { door: 1.5, shop: 2.3, inn: 2.3, chaya: 2.3, altar: 2.5, well: 1.8, survey: 1.5, bench: 1.6, ferry: 2 }; const veg = this.player.veg, cand = [];
    for (const q of stops) { const r = q.r, m = Math.ceil(p.R * 0.95 / 6); for (let k = 1; k <= m * 2 + 1; k++) { const i = q.i + (k % 2 ? 1 : -1) * (k >> 1); if (i < 2 || i > r.n - 3) continue; for (const side of [1, -1]) for (const ex of [1.0, 1.7, 2.6]) cand.push([Math.abs(i - q.i) * 6 + ex * 5, r, i, side, ex]); } }
    cand.sort((a, b) => a[0] - b[0]);
    for (const [, r, i, side, ex] of cand) {
      const dx0 = r.p[i * 2 + 2] - r.p[i * 2 - 2], dz0 = r.p[i * 2 + 3] - r.p[i * 2 - 1], l = Math.hypot(dx0, dz0) || 1, dx = dx0 / l, dz = dz0 / l, lat = side * (r.width / 2 + ex), x = r.p[i * 2] + dz * lat, z = r.p[i * 2 + 1] - dx * lat, yaw = Math.atan2(dx, dz); const y = HF.sample(x, z); if (y < 0.7 || HF.S.water > y - 0.2 || HF.S.riverD < HF.S.riverW * 0.5 + 3) continue;
      let ok = true, lo = 1e9, hi = -1e9; for (let u = -2.3; u <= 2.31 && ok; u += 0.35) for (const v of [-1.05, -0.5, 0, 0.5, 1.05]) { const qx = x + dx * u + dz * v, qz = z + dz * u - dx * v, h = HF.heightAt(qx, qz); lo = Math.min(lo, h); hi = Math.max(hi, h); if (solidAt(qx, y + 0.35, qz) || solidAt(qx, y + 1.15, qz) || solidAt(qx, y + 1.9, qz) || platformY(qx, qz, y + 0.5, 1) > h + 0.12) { ok = false; break; } } if (!ok || hi - lo > 0.75) continue;
      const seg = (a, b) => { const ex2 = a - x, ez = b - z, t = clamp(ex2 * dx + ez * dz, -2.05, 2.05); return Math.hypot(ex2 - dx * t, ez - dz * t); };
      if (s.data.pois.some((o) => KEEP[o.kind] && seg(o.x, o.z) < KEEP[o.kind]) || s.data.props.some((o) => seg(o.x, o.z) < 0.9) || (s.data.trees || []).some((o) => { const tx = o.x ?? o[0], tz = o.z ?? o[2] ?? o[1]; return seg(tx, tz) < 1.1; })) continue; let tree = false; veg.forTrunksNear(x, z, 3, (tx, ty, tz, tr) => { if (seg(tx, tz) < tr + 0.8) tree = true; }); if (tree) continue;
      const hf = HF.heightAt(x + dx * 0.45, z + dz * 0.45), hb = HF.heightAt(x - dx * 0.45, z - dz * 0.45); return { x, y: Math.max((hf + hb) / 2, HF.heightAt(x, z)), z, yaw, pitch: -Math.atan2(hf - hb, 0.9), side };
    } return null;
  }
  near(p, dx, dz) {
    for (const q of this.posts.values()) {
      if (q.out || Math.abs(q.x - p.x) > 5 || Math.abs(q.z - p.z) > 5) continue; const see = (x, z, r) => { const ex = x - p.x, ez = z - p.z, d = Math.hypot(ex, ez); return d < r && (d < 1 || (ex * dx + ez * dz) / d > 0.2); };
      if (this.open && q.men.some((m) => see(m.x, m.z, 2.3))) return { text: '駕籠屋と話す', fn: () => this.talk(q) }; if (see(q.x, q.z, 2.4)) return this.open ? { text: '駕籠を頼む', fn: () => this.talk(q) } : { text: '駕籠を見る', fn: () => ui.toast('駕籠屋は寝ている。明け六つ前には起きてくる') };
    } return null;
  }
  struck(p, dx, dz) { const x = p.x + dx * 0.9, z = p.z + dz * 0.9; for (const q of this.posts.values()) { if (q.out) continue; const m = this.open && q.men.find((o) => Math.hypot(o.x - x, o.z - z) < 0.75); if (m) { audio.impact('cloth', 0.6, m.x, p.y + 1, m.z, 1); state.rep -= 1; this.say(m, pick(['痛っ、何しよる！', '商売道具の肩やぞ！'])); return true; } if (Math.hypot(q.x - x, q.z - z) < 0.8) { audio.impact('wood', 0.6, q.x, p.y + 0.6, q.z, 0.8); if (this.open) this.say(q.men[1], pick(['ああっ、駕籠を叩かんといて！', 'それで飯食うとるんや、堪忍してくれ。'])); return true; } } return false; }
  say(m, text, ttl = 2.8) { events.emit('say', { x: m.x, y: m.y, z: m.z, text, ttl, npc: m }); audio.voice('m', m.x, m.y + 1.4, m.z); }

  // 呼ぶ。声の届く所に駕籠屋がいれば寄ってきて、いなければ、いちばん近い駕籠屋を思い出す
  call() {
    const p = this.player.pos; let b = null, bd = 70; for (const q of this.posts.values()) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (!q.out && d < bd) { bd = d; b = q; } }
    if (b) { if (!this.open) { ui.toast('駕籠屋は寝ている。明け六つ前には起きてくる'); return; } if (this.G.props.carried) this.G.props.drop(); this.talk(b); return; }
    let n = null, nd = 1e9; for (const q of world.places) { if (!isStop(q) || !routeStops(q.id).length) continue; const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < nd) { nd = d; n = q; } } if (!n) return;
    const k = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][(Math.round(Math.atan2(n.x - p.x, p.z - n.z) / 0.7854) + 8) % 8]; ui.toast(nd < n.R ? `${n.name}の駕籠屋には、ここからでは声が届かない（${k}へ ${ui.fmtDist(nd)}）` : `近くに駕籠はいない。いちばん近い駕籠屋は${n.name}（${k}へ ${ui.fmtDist(nd)}）`);
  }

  // ───────── 行き先を決める
  talk(q) {
    for (const m of q.men) m.base = Math.atan2(this.player.pos.x - m.x, this.player.pos.z - m.z); const L = this.list(q.p.id), night = this.G.env.time >= 19 || this.G.env.time < 5.5; let page = 0; const who = { name: '駕籠かき', role: `${q.p.name}の駕籠屋` };
    const show = (text) => { const per = 4, o = L.slice(page * per, page * per + per).map((d) => { const f = fareOf(d, d.T, night); return { label: `${d.p.name}まで　${ui.fmtDist(d.len)}　${f}文${d.hard ? '（坂の増しを含む）' : ''}`, fn: () => this.ask(q, d, f, show) }; }); if (L.length > per) o.push({ label: (page + 1) * per < L.length ? 'もっと先の行き先' : '近い行き先に戻る', fn: () => { page = (page + 1) * per < L.length ? page + 1 : 0; show('へい。ほかやと、このへんまで。'); } }); o.push({ label: '行けない所と、お代のわけを聞く', fn: () => this.why(q, show) }, { label: 'やめておく' }); ui.dialogue({ ...who, text, options: o }); };
    audio.voice('m', q.men[0].x, q.men[0].y + 1.4, q.men[0].z); if (!L.length) { ui.dialogue({ ...who, text: 'すんまへん。ここからは、駕籠の通れる道がおませんのや。' }); return; } show(night ? 'へい、駕籠でっか。夜は提灯を提げますよって、三割ほど増しを頂きます。どちらまで。' : pick(['へい、駕籠でっか。どちらまで。', '旦那、お疲れでっしゃろ。担がせてもらいまっせ。', '空いてまっせ。行き先を言うておくんなはれ。']));
  }
  list(id) { if (!this.memo) this.memo = new Map(); let L = this.memo.get(id); if (!L) { L = reach(id).slice(0, 12).map((d) => { d.T = trace(d); d.hard = d.w > d.len * 1.06; return d; }); this.memo.set(id, L); } return L; }
  ask(q, d, f, back) {
    const b = boats(d.T), ps = d.T.ev.filter((e) => e.kind === 'pass').map((e) => PASS[e.p.id]); const t = [`${d.p.name}まで、${ui.fmtDist(d.len)}。${f}文、先に頂きます。`]; if (ps.length) t.push(`途中に${ps.join('と')}がおます。そこは骨が折れるよって、増しを頂いとります。`); else if (d.hard) t.push('山がかりの坂道が続きます。そのぶん、増しを頂いとります。'); if (b.length) t.push(`${[...new Set(b.map((e) => e.river))].join('と')}は、駕籠ごと舟で渡します。${b.some((e) => e.river === '宮川') ? '宮川の舟は、銭を取りまへん。' : '舟賃も込みでっせ。'}`);
    const can = state.money >= f; ui.dialogue({ name: '駕籠かき', role: `${q.p.name}の駕籠屋`, text: t, options: [{ label: can ? `${f}文を払って乗る` : `${f}文に足りない（手持ち ${Math.round(state.money)}文）`, fn: () => { if (can) this.board(q, d, f); else back('お足が足らんようでんな。もう少し近うまでなら、どないです。'); } }, { label: 'ほかの行き先にする', fn: () => back('へい、どちらまで。') }, { label: 'やめておく' }] });
  }
  why(q, back) {
    const l = []; for (const s of net()) if (s.pl && s.pl.id === q.p.id) for (const e of s.e) if (e.no && !l.includes(e.no)) l.push(e.no); for (const d of this.list(q.p.id)) for (const s of net()) if (s.pl === d.p && l.length < 3) for (const e of s.e) if (e.no && e.no !== NO_TRAIL && !l.includes(e.no)) l.push(e.no);
    ui.dialogue({ name: '駕籠かき', role: `${q.p.name}の駕籠屋`, text: ['お代は、一里につき二十四文が決まり。坂の多い古道は五割増し、大きな峠の前後は八割増し。二人の肩で担ぎますよってな。', ...l.slice(0, 3), l.length ? '街道のええ所なら、どこへなと。' : 'このへんの道なら、たいてい担いで行けます。遠い所は、宿場で駕籠を継いでおくれやす。'], options: [{ label: '行き先を選ぶ', fn: () => back('へい、どちらまで。') }, { label: '礼を言って離れる' }] });
  }

  // ───────── 乗る
  board(q, d, f) { if (!this.G.pay(f)) return; if (this.G.props.carried) this.G.props.drop(); this.G.pass(0, () => { this.abort(); this.begin(q.p.id, d, 0, f); this.player.cy = this.R.yaw; this.player.cp = 0.12; ui.toast(`${d.p.name}へ向かう。${input.device === 'touch' ? '下の札' : input.label('interact')}で声をかけ、${input.device === 'touch' ? '「視点」' : input.label(input.device === 'pad' ? 'quick' : 'view')}で中と外を切り替える`); this.say(this.R.men[0], 'ほな、行きまっせ。しっかり綱を握っとくなはれ。', 3.6); this.G.store(); }); }
  begin(from, d, dist, fare, fast = false) {
    const g = makeKago(); this.scene.add(g); const post = [...this.posts.values()].find((q) => q.p.id === from); if (post && dist < 40) this.take(post); this.R = { from, to: d.p.id, p: d.p, T: d.T, d: clamp(dist, 1.6, d.T.total - 1), fare, fast, g, v: 0, stop: false, lift: 0, ph: 0, off: 0.3, offT: 0.3, yaw: null, y: null, scan: 0, chant: 1, t: 0, men: MEN.map((m) => { const stick = makeStick(); this.scene.add(stick); return { ...m, i: this.man(), x: 0, y: 0, z: 0, stick }; }), me: this.man(), ev: d.T.ev.filter((e) => e.d > dist + 2) };
    const P = this.player; P.vel.set(0, 0, 0); P.speed = 0; P.swimming = P.sitting = false; P.swing = 0; P.fig.group.visible = false; P.fig.update(0, {}); this.pose(this.R, 0); this.seat(0);
  }
  take(q) { q.out = true; q.g.visible = false; removeSet(q.solids.slice(0, 3), []); for (const m of q.men) if (m.i >= 0) { this.crowd.free(m.i); m.i = -1; } }
  give(q) { if (!q.out) return; q.out = false; q.g.visible = true; addSet(q.solids.slice(0, 3), []); }
  record() { const R = this.R; return R ? { from: R.from, to: R.to, d: +R.d.toFixed(1), fare: R.fare, fast: R.fast } : null; }
  // 乗ったまま書き留めた旅を、同じ所から続ける
  resume(r) { const d = r && this.list(r.from).find((o) => o.p.id === r.to); if (!d) { state.ride = null; return; } this.abort(); this.begin(r.from, d, +r.d || 0, +r.fare || 0, !!r.fast); this.player.cy = this.R.yaw; }
  drop(R) { if (!R) return; this.scene.remove(R.g); for (const m of R.men) { this.scene.remove(m.stick); if (m.i >= 0) this.crowd.free(m.i); } if (R.me >= 0) this.crowd.free(R.me); }
  abort() { if (this.R) { this.drop(this.R); this.R = null; this.player.fig.group.visible = true; this.player.camY = null; } if (this.back) { this.drop(this.back); this.back = null; } for (const q of this.posts.values()) this.give(q); state.ride = null; if (this.crowd) this.crowd.update(); }

  // 行く手の固い物を避けて、左右へ寄る
  steer(R, dt) {
    R.scan -= dt; if (R.scan <= 0) { R.scan = 0.18; let best = 0.3, bs = 1e9; for (const o of [0.3, -0.5, 1.1, -1.3, 1.9, -2.1, 2.8, -3, 3.8, -4]) { let c = Math.abs(o - 0.3) * 0.5 + Math.abs(o - R.off) * 0.25; for (const f of [-1.5, 0, 1.5, 3, 4.5, 6, 7.5]) { at(R.T, R.d + f, _o); const x = _o.x + _o.dz * o, z = _o.z - _o.dx * o; for (const e of [-0.55, 0, 0.55]) if (solidAt(x + _o.dz * e, _o.y + 0.7, z - _o.dx * e) || solidAt(x + _o.dz * e, _o.y + 1.25, z - _o.dx * e)) c += f > 5 ? 3 : 7; if (Math.abs(o) > 1.5) { const h = HF.heightAt(x, z); if (Math.abs(h - _o.y) > 0.6) c += 5; } } if (c < bs) { bs = c; best = o; } } R.offT = best; }
    const k = Math.max(0.4, R.v) * 0.42 * dt; R.off += clamp(R.offT - R.off, -k, k);
  }
  ground(o, off) { return Math.abs(off) < o.w * 0.5 + 0.1 ? o.y : Math.max(o.y - 0.4, HF.heightAt(o.x + o.dz * off, o.z - o.dx * off), platformY(o.x + o.dz * off, o.z - o.dx * off, o.y + 0.2, 0.4)); }
  // 二人の足の位置から、棒の向きと傾きを決める
  pose(R, dt, dir = 1) {
    const T = R.T; at(T, R.d + HOLD, _a); at(T, R.d - HOLD, _b); const ya = this.ground(_a, R.off), yb = this.ground(_b, R.off), ax = _a.x + _a.dz * R.off, az = _a.z - _a.dx * R.off, bx = _b.x + _b.dz * R.off, bz = _b.z - _b.dx * R.off; let L = Math.hypot(ax - bx, az - bz); const yaw = L > 0.3 ? Math.atan2(ax - bx, az - bz) : R.yaw ?? 0; const k = R.yaw == null ? 1 : Math.min(1, dt * 7); R.dyaw = R.yaw == null ? 0 : wrap(yaw - R.yaw) * k; R.yaw = R.yaw == null ? yaw : R.yaw + R.dyaw; const x = (ax + bx) / 2, z = (az + bz) / 2, y0 = (ya + yb) / 2; R.y = R.y == null ? y0 : R.y + (y0 - R.y) * Math.min(1, dt * 12);
    const mv = Math.min(1, R.v / 1.6), bob = Math.abs(Math.sin(R.ph)) * 0.022 * mv, sw = Math.sin(R.ph) * 0.016 * mv, down = (1 - R.lift) * (FLOOR - 0.055); R.x = x; R.z = z; R.bob = bob - down; R.pitch = -Math.atan2(ya - yb, Math.max(1, L)) + Math.sin(R.ph * 2 + 0.6) * 0.006 * mv; R.roll = sw; const g = R.g; g.position.set(x, R.y + bob - down, z); g.rotation.set(R.pitch, R.yaw, sw);
    const c = Math.cos(R.yaw), s = Math.sin(R.yaw), fast = R.v > 2.1, walk = R.v > 0.15; R.men.forEach((m, i) => { const sg = i ? -1 : 1, lz = sg * HOLD, rest = 1 - R.lift, lx = (0.135 + rest * 0.42) * dir; m.x = x + lx * c + lz * s; m.z = z - lx * s + lz * c; const e = sg > 0 ? ya : yb; m.y = m.y && dt ? m.y + (e - m.y) * Math.min(1, dt * 14) : e; const t = R.ph + (i ? 0.5 : 0); this.put(m.i, m, m.x, m.y, m.z, R.yaw + (rest > 0.6 ? sg * 2.6 : dir < 0 ? Math.PI : 0), walk ? (fast ? 'run' : 'walk') : 'idle', walk ? t : this.T + i, null); const st = m.stick, sx = lx + 0.30 * dir, k2 = walk ? Math.sin(t) : 0; st.position.set(x + sx * c + (lz + (0.1 + LEAN + k2 * 0.24) * dir) * s, e, z - sx * s + (lz + (0.1 + LEAN + k2 * 0.24) * dir) * c); st.rotation.set(0, R.yaw, 0); st.rotateX(-k2 * 0.22 + 0.08); st.position.y = e + (walk ? Math.max(0, Math.cos(t)) * 0.1 : 0); });
    const env = this.G.env, rain = env.weather.rain > 0.15 || env.weather.snow > 0.3, dark = env.dayLevel < 0.42 || this.lampOn; g.userData.blinds(rain, rain && this.view === 'out'); if (dir > 0) this.player.lantern = dark; g.userData.lamp.visible = dark || env.time > 17 || env.time < 7; mats().paper.emissiveIntensity = dark ? 1.5 : 0;
  }
  // 客の座と、目の高さ
  seat(dt) {
    const R = this.R, P = this.player, c = P.camera, inn = this.view === 'in'; P.pos.set(R.x, R.y, R.z); P.yaw = R.yaw; P.speed = 0; P.vel.set(0, 0, 0); P.wade = false; P.crouch = false; P.aim = 0; P.fig.group.visible = false; if (R.dyaw) P.cy += R.dyaw;
    if (!inn) { const v = V(0, FLOOR - 0.13, -0.07).applyEuler(R.g.rotation).add(R.g.position); this.crowd.set(R.me, { kind: 'player', color: 0, age: 24, sex: 'm', variant: 5, scale: 1, x: v.x, y: v.y - 0.05, z: v.z, yaw: R.yaw, anim: 'sit', seat: 0, t: this.T, look: clamp(wrap(P.cy - R.yaw), -0.9, 0.9) }); const d0 = P.dist; P.dist = clamp(d0, 3.2, 11); P.look(dt); P.dist = d0; P.fig.group.visible = false; return; }
    this.crowd.set(R.me, { kind: 'player', color: 0, age: 24, sex: 'm', variant: 5, scale: 0.001, x: R.x, y: R.y - 40, z: R.z, yaw: 0, anim: 'idle', t: 0 }); P.cp = clamp(P.cp, -0.7, 0.75); const e = V(0, FLOOR + 0.76, -0.2).applyEuler(R.g.rotation).add(R.g.position); c.position.copy(e); const cp = Math.cos(P.cp); c.up.set(Math.cos(R.yaw) * R.roll * 0.6, 1, -Math.sin(R.yaw) * R.roll * 0.6); c.lookAt(e.x + Math.sin(P.cy) * cp, e.y - Math.sin(P.cp), e.z + Math.cos(P.cy) * cp); c.up.set(0, 1, 0); const f = Math.max(64, P.fov()); if (Math.abs(c.fov - f) > 0.05) { c.fov = f; c.updateProjectionMatrix(); }
  }
  toggleView() { this.view = this.view === 'in' ? 'out' : 'in'; this.player.camY = null; if (this.view === 'in') { this.player.cy = this.R.yaw; this.player.cp = 0.05; } audio.ui('select'); }
  toggleLantern() { this.lampOn = !this.lampOn; audio.ui('select'); }
  prompt() { const R = this.R; return { text: R.done ? '駕籠を降りる' : R.stop ? '声をかける（止まっている）' : `駕籠かきに声をかける　（${R.p.name}まで ${ui.fmtDist(R.T.total - R.d)}）`, fn: () => (R.done ? this.alight(true) : this.menu()) }; }
  menu() {
    const R = this.R, S = { name: '先棒の男', role: '駕籠かき' }, left = R.T.total - R.d, ret = Math.floor(R.fare * left / R.T.total / 2 / 4) * 4, o = [];
    o.push(R.stop ? { label: '出してもらう', fn: () => { R.stop = false; this.say(R.men[0], 'へい、よいしょっと。'); } } : { label: '止めて、景色を眺める', fn: () => { R.stop = true; this.say(R.men[0], 'へい、一服しまひょ。'); } }, { label: this.view === 'in' ? '外から眺める' : '中から眺める', fn: () => this.toggleView() }, { label: `うとうとして、${R.p.name}に着くまで眠る`, fn: () => this.sleep() });
    if (!R.fast) o.push({ label: '酒手をはずんで急いでもらう（二十四文）', fn: () => { if (this.G.pay(24)) { R.fast = true; R.stop = false; this.say(R.men[0], 'こら、おおきに！ 飛ばしまっせ！'); } } }); o.push({ label: ret > 0 ? `ここで降りる（${ret}文が戻る）` : 'ここで降りる', fn: () => { if (ret > 0) addMoney(ret); this.alight(false); } }, { label: 'なんでもない' });
    ui.dialogue({ ...S, text: R.stop ? 'へい、どないしまひょ。' : pick(['へい、何ぞ。', '揺れまっか。じきに慣れまっせ。', 'ええ風でんな。どないしはりました。']), options: o });
  }
  sleep() { const R = this.R, left = R.T.total - R.d; this.G.pass(state.settings.clock === 0 ? 0 : left / 480, () => { if (this.R !== R) return; R.d = R.T.total - 1.7; R.ev = []; R.y = null; R.yaw = null; R.stop = false; R.v = 0; R.lift = 1; at(R.T, R.d, _o); this.G.sites.update(_o.x, _o.z, true); this.pose(R, 0); this.player.cy = R.yaw; this.seat(0); }); }

  // ───────── 毎フレーム（乗っているあいだ）
  ride(dt) {
    const R = this.R, T = R.T, end = T.total - 1.6; R.t += dt; const halt = R.stop || R.done || this.G.busy; at(T, R.d + 3, _a); at(T, R.d - 3, _b); const gr = (_a.y - _b.y) / 6; const want = halt ? 0 : (R.fast ? 4.9 : 3.1) * clamp(1 - Math.max(0, gr) * 1.5 - Math.max(0, -gr) * 0.6, 0.5, 1) * Math.min(1, 0.25 + (end - R.d) * 0.3);
    R.lift += clamp((halt && R.v < 0.2 && !this.G.busy ? 0 : 1) - R.lift, -dt * 1.6, dt * 1.4); R.v += clamp((R.lift > 0.9 ? want : 0) - R.v, -dt * 3.2, dt * 1.7); const p0 = R.ph; R.d = Math.min(end, R.d + R.v * dt); R.ph += R.v * dt * (R.v > 2.1 ? 2.75 : 4.6); this.steer(R, dt);
    if (R.v > 0.3 && Math.floor(p0 / Math.PI) !== Math.floor(R.ph / Math.PI)) { audio.footstep(this.player.surface(), 0.45); const m = R.men[Math.floor(R.ph / Math.PI) & 1]; if (this.G.env.weather.rain < 0.1 && this.view === 'out' && Math.random() < 0.35) this.G.fx.puff(m.x, m.y + 0.05, m.z, 'dust'); }
    this.pose(R, dt); this.seat(dt); this.part(R, dt);
    if ((R.chant -= dt) <= 0 && R.v > 1.5) { const k = R.beat = (R.beat || 0) + 1, m = R.men[k & 1]; if (R.t < 14 || k % 5 < 2) { if (R.t > 4) this.say(m, CHANT[k % 4], 1.1); } R.chant = R.t < 14 ? 1.3 : k % 5 < 2 ? 1.3 : 4.5; }
    const e = R.ev[0]; if (e && R.d >= e.d) { R.ev.shift(); if (e.kind === 'boat') this.boat(R, e); else if (e.kind === 'pass') this.say(R.men[0], `ここからが${PASS[e.p.id]}や。息を合わせていくで。`, 4); else this.say(R.men[0], `${e.p.name}に入りまっせ。`, 3.4); R.chant = 4; }
    if (!R.done && R.d >= end - 0.05) { R.done = true; this.say(R.men[0], `へい、${R.p.name}でおます。足元に気ぃつけて。`, 4); this.G.t = 0; R.auto = 2.6; } if (R.done && (R.auto -= dt) < 0 && R.lift < 0.05) this.alight(true);
  }
  boat(R, e) { this.say(R.men[0], `${e.river}や。舟に載せますよって、じっとしといておくれやす。`, 3); this.G.pass(state.settings.clock === 0 ? 0 : 0.3, () => { if (this.R !== R) return; R.d = Math.min(e.to, R.T.total - 1.7); R.ev = R.ev.filter((q) => q.d > R.d - 1 || q.kind !== 'boat'); R.y = R.yaw = null; at(R.T, R.d, _o); this.G.sites.update(_o.x, _o.z, true); this.pose(R, 0); this.player.cy = R.yaw; this.seat(0); audio.splash(_o.x, _o.y, _o.z, 0.6); ui.toast(`${e.river}を、駕籠ごと舟で渡った`); }); }
  // 往来の人は道をあける
  part(R, dt) { const s = Math.sin(R.yaw), c = Math.cos(R.yaw); for (const n of this.G.npcs.list) { if (n.idx < 0 || n.d2 > 60 || n.st === 'at' && n.fixed) continue; const ex = n.x - R.x, ez = n.z - R.z, f = ex * s + ez * c, l = ex * c - ez * s; if (f < -2.6 || f > 6 || Math.abs(l) > 1.15) continue; const sg = l >= 0 ? 1 : -1, k = dt * 1.7; if (n.trav) { const side = (Math.sin(n.yaw) * s + Math.cos(n.yaw) * c) * n.dir > 0 ? -1 : 1; n.off = clamp(n.off + sg * side * k, -3, 3); } else { n.x += c * sg * k; n.z -= s * sg * k; resolveCircle(n, 0.3, n.y + 0.35, n.y + 1.5); } } }
  // 降りる。空の駕籠は、担ぎ手が来た道を戻っていく
  alight(arrived) {
    const R = this.R, P = this.player; if (!R) return; this.R = null; state.ride = null; if (R.me >= 0) this.crowd.free(R.me); R.me = -1; const c = Math.cos(R.yaw), s = Math.sin(R.yaw); let x = R.x, z = R.z; for (const l of [-1.15, 1.15, -1.8, 1.8, -2.6]) { x = R.x + l * c; z = R.z - l * s; if (!solidAt(x, R.y + 0.8, z) && Math.abs(HF.heightAt(x, z) - R.y) < 0.7) break; } P.place(x, z, null); P.pos.y = Math.max(HF.heightAt(x, z), platformY(x, z, R.y + 0.4, 0.5)); P.yaw = R.yaw; P.camY = null; P.fig.group.visible = true; P.lantern = this.G.env.isNight; P.camera.fov = P.fov(); P.camera.updateProjectionMatrix(); audio.footstep(P.surface(), 0.6);
    R.t = 0; R.stop = false; R.v = 0; this.back = R; if (arrived) { ui.toast(`${R.p.name}に着いた`, 'good'); this.say(R.men[1], pick(['おおきに。また使うとくなはれ。', 'ほな、ええ旅を。']), 3); } else this.say(R.men[1], 'ほな、わしらは戻ります。気ぃつけて。', 3); this.G.store();
  }
  leave(dt) { const R = this.back, P = this.player.pos; R.t += dt; if (R.t > 2.5) { R.lift += clamp(1 - R.lift, 0, dt * 1.4); R.v += clamp((R.lift > 0.9 ? 2.6 : 0) - R.v, -dt * 3, dt * 1.5); if (!R.turn && R.lift > 0.9) R.turn = R.d < 40 ? 1 : -1; if (R.turn) R.d = clamp(R.d + R.turn * R.v * dt, 1.6, R.T.total - 1.6); R.ph += R.v * dt * 2.75; this.steer(R, dt); } this.pose(R, dt, R.turn || 1); const far = Math.hypot(R.x - P.x, R.z - P.z); if (far > 75 || R.t > 45 || R.d <= 1.7) { this.drop(R); this.back = null; for (const q of this.posts.values()) this.give(q); } }

  update(dt) {
    this.T += dt; const P = this.player.pos, open = this.open, day = this.G.env.dayLevel; if (this.back) this.leave(dt); let any = !!this.R || !!this.back;
    for (const q of this.posts.values()) {
      const d = Math.hypot(q.x - P.x, q.z - P.z), show = !q.out && open && d < 140; q.g.userData.lamp.visible = day < 0.6; if (!q.out) { const w = this.G.env.weather, r = w.rain > 0.15 || w.snow > 0.3; q.g.userData.blinds(r, r); if (day < 0.42 && d < 60) mats().paper.emissiveIntensity = open ? 1.5 : 0; }
      q.men.forEach((m, i) => { if (show && m.i < 0) m.i = this.man(); else if (!show && m.i >= 0) { this.crowd.free(m.i); m.i = -1; any = true; } if (m.i < 0) return; any = true; const near = d < 7; m.yaw += wrap((near ? Math.atan2(P.x - m.x, P.z - m.z) : m.base) - m.yaw) * Math.min(1, dt * 3); m.t += dt; this.put(m.i, m, m.x, m.y, m.z, m.yaw, i || near ? 'idle' : 'squat', i || near ? m.t : 1.2, { look: 0 });
        if (!this.R) { const ex = P.x - m.x, ez = P.z - m.z, e = Math.hypot(ex, ez); if (e < 0.58 && e > 1e-3) { P.x = m.x + ex / e * 0.58; P.z = m.z + ez / e * 0.58; } } });
      if (show && d < 9 && d > 3 && !this.R && (this.cool -= dt) < 0) { this.cool = 40 + Math.random() * 40; this.say(q.men[1], pick(['駕籠はどないだす。', '戻り駕籠、安うしときまっせ。', '旦那、お足が重そうでんな。'])); }
    }
    if (any || this.was) this.crowd && this.crowd.update(); this.was = any;
  }
}
// 試しと確かめのための口
export const kagoDebug = { net, reach, trace, isStop, routeStops, makeKago };
