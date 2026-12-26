// 店の中：近づいた店の内側を建て、品を並べ、主と客を座らせる。のれんをくぐれば、町と地続きで入れる。
import * as THREE from '../lib/three.module.min.js';
import { Builder, signMat, mats } from './kit.js';
import { U, SMALL, patch } from './gfx.js';
import { events } from './state.js';
import { audio } from './audio.js';
import { Crowd } from './people.js';
import { addSet, removeSet } from './collide.js';
import { placeAt, nearestPlace } from './world.js';
import { stockOf, EATERY } from './meibutsu.js';
import { model, shelfMesh, trim } from './foodmodel.js';

const OPEN = 5.5, SHUT = 19.5, DOMA = 3.4, FONT = '"Shippori Mincho","Hiragino Mincho ProN","Yu Mincho",serif', FUDE = '"Yuji Syuku",' + FONT;
const seedOf = (x, z) => { let a = (Math.round(x * 7) * 73856093 ^ Math.round(z * 7) * 19349663) >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
const placeName = (x, z) => { const p = placeAt(x, z) || nearestPlace(x, z); return (p && p.name) || '街道筋'; };
// 店の構え：[左の壁の大物, 奥の棚に積む物]
const LOOK = { kome: ['bale', 'bale'], toiya: ['bale', 'box'], sake: ['taru', 'jar'], shoyu: ['oke', 'jar'], miso: ['oke', 'jar'], abura: ['oke', 'jar'], ume: ['oke', 'jar'], kujira: ['oke', 'box'], sakana: ['fune', 'box'], katsuo: ['fune', 'box'], momen: ['tansu', 'cloth'], shikki: ['tansu', 'bowl'], kami: ['tansu', 'paper'], kusuri: ['tansu', 'drawer'], darani: ['tansu', 'drawer'], oshiroi: ['tansu', 'drawer'], cha: ['jar', 'jar'], tabako: ['tansu', 'drawer'], ryogae: ['tansu', 'drawer'], ofuda: ['tansu', 'paper'], sumi: ['bale', 'char'], aramono: ['fune', 'basket'], kasa: ['fune', 'basket'], yaoya: ['fune', 'basket'], mikan: ['fune', 'box'], kuzu: ['jar', 'box'] };
const GREET = ['おいでやす。', 'ようお越し。', 'へえ、いらっしゃい。', 'まあ、中へどうぞ。'];

export class Shops {
  constructor(game) { this.G = game; this.scene = game.env.scene; this.P = game.player; this.list = new Map(); this.cur = null; this.inside = false; this.eye = 0; this.crowd = null; this.wait = 0; this.T = 0; }
  addSite(s) { const l = s.data.pois.filter((q) => q.kind === 'room'); if (l.length) this.list.set(s, l); }
  removeSite(s) { const l = this.list.get(s); if (l && this.cur && l.includes(this.cur.q)) this.drop(); this.list.delete(s); }
  get open() { const h = this.G.env.time; return h >= OPEN && h <= SHUT; }
  local(q, x, z) { const c = Math.cos(q.rot), s = Math.sin(q.rot), dx = x - q.x, dz = z - q.z; return [dx * c - dz * s, dx * s + dz * c]; }
  world(q, x, z) { const c = Math.cos(q.rot), s = Math.sin(q.rot); return [q.x + x * c + z * s, q.z - x * s + z * c]; }
  stock(type, q) { return Object.assign(stockOf(type, q.x, q.z), { type, place: placeName(q.x, q.z) }); }

  update(dt) {
    this.T += dt; const p = this.P.pos; this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = 0.2; let b = null, bd = 17; for (const l of this.list.values()) for (const q of l) { const [lx, lz] = this.local(q, p.x, p.z), d = Math.hypot(Math.max(0, Math.abs(lx) - q.data.w / 2), Math.max(0, Math.abs(lz) - q.data.d / 2)) + (lz > 0 ? 4 : 0); if (d < bd && Math.abs(p.y - q.y) < 6) { bd = d; b = q; } }
      const c = this.cur; if (c && b !== c.q && !this.inside) { const [lx, lz] = this.local(c.q, p.x, p.z), d = Math.hypot(Math.max(0, Math.abs(lx) - c.w / 2), Math.max(0, Math.abs(lz) - c.d / 2)); if (d > 24 || (b && bd < d - 0.7)) this.drop(); }
      if (!this.cur && b) this.build(b);
    }
    const c = this.cur; if (!c) { this.inside = false; this.P.room = null; this.eye += (0 - this.eye) * Math.min(1, dt * 2.5); return; }
    const [lx, lz] = this.local(c.q, p.x, p.z), was = this.inside; this.inside = Math.abs(lx) < c.w / 2 && lz > -c.d / 2 + 0.05 && lz < c.zb && Math.abs(p.y - c.q.y) < 2; this.P.room = c.rect;
    this.eye += ((this.inside ? 1 : 0) - this.eye) * Math.min(1, dt * 2.5); const op = this.open || this.inside; if (op !== c.isOpen) this.door(op);
    if (this.inside && !was) { this.P.dist0 = this.P.dist; setTimeout(() => { if (this.cur === c && this.inside) this.say(c.greet++ ? 'ゆっくり見ていきなはれ。' : `${GREET[c.seed % GREET.length]}${c.stock.foods[0] ? `うちは${c.stock.foods[0].f.name}が看板でっせ。` : c.stock.goods[0] ? `${c.stock.goods[0].name}、手に取って見とくなはれ。` : ''}`); }, 700); }
    if (c.queue.length) { const f = c.queue.shift(); f(); }
    for (const m of c.men) { if (m.i < 0) continue; m.t += dt; const wx = m.x, wz = m.z, d = Math.hypot(p.x - wx, p.z - wz), a = Math.atan2(p.x - wx, p.z - wz) - m.yaw; const look = this.inside && d < 5 ? THREE.MathUtils.clamp(Math.atan2(Math.sin(a), Math.cos(a)), -0.8, 0.8) : 0; m.look += (look - m.look) * Math.min(1, dt * 3); this.crowd.set(m.i, { kind: m.kind, color: m.color, age: m.age, sex: m.sex, variant: m.variant, scale: 1, x: wx, y: m.y, z: wz, yaw: m.yaw, anim: m.anim, seat: m.seat, t: m.t, look: m.look, talk: m === c.men[0] && this.talkT > 0 }); }
    this.talkT = Math.max(0, (this.talkT || 0) - dt); if (this.crowd) this.crowd.update();
  }
  say(text, ttl = 4) { const c = this.cur, m = c && c.men[0]; if (!m) return; this.talkT = 1.6; events.emit('say', { x: m.x, y: m.y + 0.1 - (m.seat === 0 && m.anim === 'sit' ? 0.75 : 0), z: m.z, text, ttl, npc: m.bub || (m.bub = { edge: true, x: m.x, y: m.y - (m.anim === 'sit' ? 0.7 : 0), z: m.z }) }); audio.voice(m.sex === 'f' ? 'f' : 'm', m.x, m.y + 1.2, m.z); }
  door(op) { const c = this.cur; c.isOpen = op; c.shut.visible = !op; if (op) removeSet([c.D.door], []); else addSet([c.D.door], []); U.uRh.value.set(c.w / 2 - 0.02, c.d / 2, op ? c.q.y + c.D.y0 + 2.2 : -1e9); }
  drop() {
    const c = this.cur; if (!c) return; this.cur = null; if (c.isOpen) addSet([c.D.door], []); removeSet(c.solids, []); U.uRh.value.z = -1e9; this.scene.remove(c.g); this.G.fx.room = this.G.fx.dry = null; for (const f of c.free) f(); c.g.traverse((o) => { if (o.geometry && o.userData.own) o.geometry.dispose(); }); for (const m of c.men) if (m.i >= 0) this.crowd.free(m.i); if (this.crowd) this.crowd.update(); this.P.room = null; trim();
  }

  // ── 建てる
  build(q) {
    const D = q.data, { w, d, y0, ox, ow, kx, kw, wall } = D, r = seedOf(q.x, q.z), eat = !!EATERY[D.shop], stock = this.stock(D.shop, q), b = new Builder(q.x, q.y, q.z), hw = w / 2, z0 = -d / 2, zf = z0 + 0.07, F = z0 + DOMA, zb = Math.min(d / 2 - 0.25, z0 + 6.6), fl = y0 + 0.02, rf = y0 + 0.42, ch = y0 + 2.40; const look = LOOK[D.shop] || ['tansu', 'box'];
    const c = this.cur = { q, D, w, d, zb, F, stock, eat, g: new THREE.Group(), shut: new THREE.Group(), queue: [], men: [], items: [], seats: [], free: [], isOpen: null, seed: Math.floor(r() * 1e6), greet: 0, rect: { x: q.x, z: q.z, c: Math.cos(q.rot), s: Math.sin(q.rot), hx: hw, z0, z1: zb, y: q.y + fl, top: q.y + ch, hz: d / 2 } };
    U.uRm.value.set(q.x, q.z, c.rect.c, c.rect.s); b.push(0, 0, 0, q.rot); const xl = ox - ow / 2, xr = ox + ow / 2, k0 = kx - kw / 2, k1 = Math.min(hw - 0.06, kx + kw / 2);
    // 床・壁・天井
    b.flat('soil', 0, fl, (zf + F) / 2, w - 0.1, F - zf); b.flat('stoneFlat', (xl + xr) / 2, fl + 0.012, zf + 0.22, ow, 0.42);
    b.flat(eat ? 'woodH' : 'tatami', 0, rf, (F + 0.9 + zb) / 2, w - 0.1, zb - F - 0.9); b.flat('woodH', 0, rf + 0.004, F + 0.45, w - 0.1, 0.9); b.panel('wood', 0, fl, F + 0.03, w - 0.1, 0.4); b.box('beam', 0, rf - 0.13, F, w - 0.1, 0.14, 0.13);
    b.box('stoneFlat', -hw * 0.25, fl, F - 0.24, 0.95, 0.2, 0.36);
    for (const [x, f] of [[-hw + 0.08, 1], [hw - 0.08, 3]]) { b.panel('earth', x, fl, (zf + zb) / 2, zb - zf, ch - fl, f); b.panel('wood', x + (f === 1 ? 0.012 : -0.012), fl, (zf + zb) / 2, zb - zf, 0.95, f); b.box('beam', x + (f === 1 ? 0.02 : -0.02), fl + 0.95, (zf + zb) / 2, 0.05, 0.06, zb - zf); for (let i = 0; i <= 4; i++) b.box('beam', x, fl, zf + 0.06 + (zb - zf - 0.12) * i / 4, 0.13, ch - fl, 0.12); }
    const G = (a, e, y, h) => e - a > 0.01 && b.panel(wall, (a + e) / 2, y0 + y, zf, e - a, h, 2); G(-hw, xl, 0, 1.95); G(xr, k0, 0, 1.95); G(k0, k1, 0, 0.45); G(k1, hw, 0, 1.95); G(-hw, hw, 1.93, 0.5); b.box('beam', 0, y0 + 1.88, zf + 0.02, w, 0.14, 0.12); for (const x of [xl, xr]) b.box('beam', x, fl, zf - 0.04, 0.13, 1.9, 0.16);
    b.box('woodH', 0, ch, (z0 + zb) / 2, w - 0.05, 0.04, zb - z0, 0, 0, 32); for (let z = zf + 0.5; z < zb; z += 0.92) b.box('beam', 0, ch - 0.15, z, w - 0.1, 0.16, 0.11, 0, 0, 47); b.box('beam', 0, ch - 0.36, F + 0.02, w - 0.1, 0.24, 0.15);
    // 奥の仕切り：襖と、奥へ通る暖簾
    b.panel('plaster', 0, rf, zb, w - 0.1, ch - rf); b.box('beam', 0, rf + 1.75, zb - 0.03, w - 0.1, 0.1, 0.08); b.box('beam', 0, rf, zb - 0.03, w - 0.1, 0.05, 0.08); const nx = hw - 0.75; b.panel('sumi', nx, rf, zb - 0.012, 0.95, 1.75); b.noren(signMat(stock.name[0], 'noren').name, nx, rf + 0.72, zb - 0.09, 0.92, 1.02, 2, 3); for (const x of [nx - 0.5, nx + 0.5]) b.box('beam', x, rf, zb - 0.04, 0.09, ch - rf, 0.09);
    // 神棚
    b.box('woodH', -hw * 0.3, ch - 0.5, zb - 0.2, 0.95, 0.03, 0.3); b.box('wood', -hw * 0.3, ch - 0.47, zb - 0.18, 0.3, 0.2, 0.16); b.shed('woodH', -hw * 0.3, ch - 0.28, zb - 0.2, 0.42, 0.3, 0.07, 0.02); for (const s of [-1, 1]) { b.cyl('white', -hw * 0.3 + s * 0.27, ch - 0.47, zb - 0.22, 0.025, 0.018, 0.09, 8); b.ball('moss', -hw * 0.3 + s * 0.27, ch - 0.32, zb - 0.22, 0.05, 0.08, 0.05); }
    // 奥の棚
    const bx0 = -hw + 0.25, bx1 = nx - 0.7; this.shelf(b, look[1], bx0, bx1, rf, zb - 0.2, r);
    // 帳場：低い格子の囲いと机、帳面、銭箱
    const cx = hw - 1.15, cz = F + 1.55; b.box('woodH', cx, rf + 0.26, cz - 0.42, 0.82, 0.035, 0.42); for (const s of [-1, 1]) b.box('wood', cx + s * 0.37, rf, cz - 0.42, 0.03, 0.26, 0.38); b.box('paper', cx - 0.12, rf + 0.295, cz - 0.42, 0.24, 0.025, 0.3, 0.1); b.box('indigo', cx + 0.24, rf + 0.295, cz - 0.42, 0.18, 0.05, 0.13, -0.2); b.box('wood', cx + 0.62, rf, cz - 0.1, 0.3, 0.22, 0.24);
    for (let i = 0; i < 15; i++) b.box('beam', cx - 0.62 + i * 0.085, rf, cz - 0.76, 0.016, 0.42, 0.016); b.box('beam', cx, rf + 0.42, cz - 0.76, 1.26, 0.03, 0.035); b.box('beam', cx, rf + 0.12, cz - 0.76, 1.24, 0.02, 0.025); b.flat('indigo', cx, rf + 0.03, cz + 0.12, 0.6, 0.56); b.box('indigo', cx, rf, cz + 0.12, 0.6, 0.03, 0.56);
    // 行灯
    const lam = this.lamp(), al = [cx - 0.95, cz + 0.05]; b.box(lam, al[0], rf + 0.28, al[1], 0.2, 0.3, 0.2, 0, 0, 15); for (const [a, e] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.box('beam', al[0] + a * 0.105, rf, al[1] + e * 0.105, 0.018, 0.62, 0.018); b.box('beam', al[0], rf, al[1], 0.25, 0.03, 0.25); const lz = zb - 0.75; b.cyl(lam, -hw * 0.1, ch - 0.52, lz, 0.1, 0.1, 0.27, 14, false); for (const e of [-0.52, -0.255]) b.cyl('beam', -hw * 0.1, ch + e, lz, 0.105, 0.105, 0.018, 14); b.beam('rope', [-hw * 0.1, ch - 0.25, lz], [-hw * 0.1, ch, lz], 0.012);
    // 左の壁ぎわの大物
    const front = b.solids.length; if (eat) this.kamado(b, -hw + 0.55, zf + 1.25, fl, r); else this.bulk(b, look[0], -hw + 0.12, zf + 0.35, F - 0.45, fl, r);
    // 品を並べる段：框の上に二段。食べさせる店は品を絞り、土間に床几を出す
    const its = [...stock.foods.map((o) => ({ kind: 'food', id: o.f.id, ...o, g: null, name: o.f.name })), ...stock.goods.map((g) => ({ kind: 'goods', id: g.id, g, p: g.p, name: g.name }))].map((o) => ({ ...o, place: stock.place, shop: stock.name, type: D.shop }));
    const x0 = -hw + 0.35, x1 = hw - 2.0, W = x1 - x0, cols = Math.max(2, Math.min(5, Math.floor(W / 0.68))), n = Math.min(its.length, cols * 2), nf = Math.min(cols, Math.ceil(n / Math.min(2, Math.ceil(n / cols)))); const T1 = rf + 0.34, T2 = rf + 0.62;
    b.box('woodH', (x0 + x1) / 2, T1 - 0.03, F + 0.32, W, 0.03, 0.46); b.panel('wood', (x0 + x1) / 2, rf, F + 0.1, W, T1 - rf - 0.03); b.box('woodH', (x0 + x1) / 2, T2 - 0.03, F + 0.78, W, 0.03, 0.46); b.panel('wood', (x0 + x1) / 2, T1, F + 0.56, W, T2 - T1 - 0.03); for (const x of [x0 + 0.02, x1 - 0.02]) { b.box('wood', x, rf, F + 0.32, 0.03, T1 - rf - 0.03, 0.44); b.box('wood', x, rf, F + 0.78, 0.03, T2 - rf - 0.03, 0.44); }
    if (n > nf || !eat) b.flat('redcloth', (x0 + x1) / 2, T2 + 0.003, F + 0.78, W - 0.1, 0.40);
    if (n <= nf) this.row(b, look[1], x0 + 0.1, x1 - 0.1, T2 + 0.004, F + 0.78, r);
    const slot = its.slice(0, n).map((o, i) => { const row = i < nf ? 0 : 1, m = row ? n - nf : nf, k = row ? i - nf : i; return { ...o, x: x0 + W * (k + 0.5) / m, y: row ? T2 + 0.004 : T1, z: F + (row ? 0.80 : 0.32), sw: W / m, tz: F + (row ? 0.60 : 0.13) }; });
    its.slice(n).forEach((o, i) => slot.push({ ...o, x: cx + 0.1, y: rf + 0.02, z: F + 0.25 + i * 0.3, sw: 0.7, tz: F + 0.12 })); c.items = slot.map((o) => { const [wx, wz] = this.world(q, o.x, o.z); return Object.assign(o, { wx, wz, wy: q.y + o.y }); });
    if (eat) { // 床几：緋毛氈をかけた腰掛け
      for (const [x, z, sx, sz] of [[hw - 0.75, F - 1.55, 0.5, 1.7], [ox + ow * 0.12, F - 0.95, 1.5, 0.46]]) { b.box('redcloth', x, fl + 0.40, z, sx, 0.045, sz); b.box('woodH', x, fl + 0.36, z, sx - 0.04, 0.04, sz - 0.04); for (const a of [-1, 1]) for (const e of [-1, 1]) b.box('beam', x + a * (sx / 2 - 0.06), fl, z + e * (sz / 2 - 0.06), 0.05, 0.36, 0.05); b.solid(x, z, sx - 0.1, sz - 0.1, fl, fl + 0.7, 'wood'); }
      c.seats.push({ x: hw - 0.75, z: F - 2.05, a: -1.5708 }, { x: hw - 0.75, z: F - 1.1, a: -1.5708 }, { x: ox + ow * 0.12 + 0.35, z: F - 0.95, a: 0 });
    }
    b.solid(0, (F + zb) / 2, w, zb - F, fl, fl + 1.1, 'wood');
    // 閉まっているときの大戸
    b.pop(); b.finish(c.g); const s = new Builder(q.x, q.y, q.z); s.push(0, 0, 0, q.rot); s.panel('wood', ox, y0, z0 - 0.05, ow, 1.95); for (let i = 1; i < 5; i++) s.box('beam', ox - ow / 2 + ow * i / 5, y0, z0 - 0.07, 0.05, 1.95, 0.04); s.box('beam', ox, y0 + 0.9, z0 - 0.08, ow, 0.07, 0.04); s.pop(); s.finish(c.shut); c.g.add(c.shut); c.g.traverse((o) => { if (o.isMesh) o.userData.own = true; });
    c.solids = b.solids; addSet(c.solids, []); this.scene.add(c.g);
    // 札と品書きは一枚の絵にまとめる
    this.signs(c, -hw + 0.10, zf + (eat ? 2.35 : 1.55), fl);
    for (const o of c.items) c.queue.push(() => this.lay(c, o)); c.queue.push(() => this.people(c, cx, cz + 0.12, rf, fl));
    const L = (x, y, z, color, power, day = 0) => { const [wx, wz] = this.world(q, x, z); return { x: wx, y: q.y + y, z: wz, color, power, day }; };
    this.G.fx.room = [L(ox, y0 + 1.35, z0 + 0.75, 0xdfe8f4, 0.55, 1), L(-hw * 0.32, ch - 0.65, F - 0.8, 0xffb46a, 0.42), L(al[0], rf + 0.75, al[1] - 0.2, 0xffa652, 0.36)]; this.G.fx.dry = c.rect; this.door(this.open);
  }
  // 店の行灯は、昼でも点している
  lamp() { if (!mats.andon) { const m = new THREE.MeshStandardMaterial({ color: 0xe9d6ac, roughness: 1, emissive: 0xff9a45, emissiveIntensity: 1.1, side: THREE.DoubleSide }); m.name = 'andon'; mats.andon = patch(m, 'kit'); } return 'andon'; }
  shelf(b, kind, x0, x1, y, z, r) {
    const W = x1 - x0, xc = (x0 + x1) / 2; if (W < 0.6) return; const put = (x, yy, s) => this.put(b, kind, x, yy, s, z, r);
    if (kind === 'drawer') { const n = Math.floor(W / 0.24), wd = W / n; b.box('wood', xc, y, z, W, 1.62, 0.34); for (let j = 0; j < 7; j++) for (let i = 0; i < n; i++) { const x = x0 + wd * (i + 0.5), yy = y + 0.05 + j * 0.222; b.box('woodH', x, yy, z - 0.175, wd - 0.025, 0.2, 0.014); b.box('paper', x, yy + 0.115, z - 0.184, wd * 0.5, 0.06, 0.003); b.ball('iron', x, yy + 0.06, z - 0.19, 0.013); } return; }
    for (let j = 0; j < 4; j++) { const yy = y + 0.12 + j * 0.42; b.box('woodH', xc, yy - 0.03, z, W, 0.03, 0.34); const n = Math.max(1, Math.floor(W / 0.42)); for (let i = 0; i < n; i++) if (r() < 0.9) put(x0 + W * (i + 0.5) / n, yy, 0.40); } for (const x of [x0, xc, x1]) b.box('beam', x, y, z + 0.02, 0.05, 1.76, 0.34);
  }
  put(b, kind, x, yy, s, z, r) {
    const k = r(); switch (kind) {
        case 'cloth': { const m = ['indigo', 'white', 'indigo', 'indigo', 'white'][Math.floor(k * 5)]; for (let i = 0; i < 3 + Math.floor(r() * 3); i++) b.box(m, x + (r() - 0.5) * 0.02, yy + i * 0.055, z, s * 0.84, 0.05, 0.28); break; }
        case 'jar': b.pot('ceramic', x, yy, z, [[0.19, 0], [0.265, 0.045], [0.315, 0.10], [0.328, 0.145], [0.30, 0.195], [0.235, 0.235], [0.19, 0.255], [0.20, 0.275]].map((p) => [p[0] * s, p[1]]), 18); b.cyl('paper', x, yy + 0.262, z, s * 0.225, s * 0.205, 0.035, 16); break;
        case 'bowl': for (let i = 0; i < 4; i++) b.cyl(k < 0.5 ? 'redcloth' : 'sumi', x, yy + i * 0.045, z, s * 0.17, s * 0.30, 0.055, 14, i === 3); break;
        case 'paper': for (let i = 0; i < 4 + Math.floor(k * 4); i++) b.box(i % 3 === 1 ? 'straw' : 'paper', x + (r() - 0.5) * 0.02, yy + i * 0.035, z, s * 0.7, 0.032, 0.26); break;
        case 'char': for (let i = 0; i < 9; i++) b.beam('char', [x - s * 0.36 + (i % 3) * s * 0.3 + (i > 5 ? 0.02 : 0), yy + 0.03 + Math.floor(i / 3) * 0.055, z - 0.13], [x - s * 0.36 + (i % 3) * s * 0.3 + r() * 0.03, yy + 0.03 + Math.floor(i / 3) * 0.055, z + 0.13], 0.052); break;
        case 'bale': b.box('straw', x, yy, z, s * 0.86, 0.26, 0.28); for (const e of [-0.28, 0.28]) b.box('rope', x + e * s, yy - 0.003, z, 0.02, 0.267, 0.287); break;
        case 'basket': b.cyl('bamboo', x, yy, z, s * 0.26, s * 0.37, 0.15 + k * 0.08, 12, false); b.cyl('straw', x, yy, z, s * 0.24, s * 0.3, 0.1, 10); break;
        default: b.box(k < 0.6 ? 'wood' : 'woodGrey', x, yy, z, s * 0.78, 0.13 + r() * 0.12, 0.27); b.box('paper', x, yy + 0.05, z - 0.138, s * 0.22, 0.07, 0.004);
      }
  }
  row(b, kind, x0, x1, y, z, r) { const n = Math.floor((x1 - x0) / 0.42); for (let i = 0; i < n; i++) this.put(b, kind === 'drawer' ? 'box' : kind, x0 + (x1 - x0) * (i + 0.5) / n, y, 0.38, z, r); }
  bulk(b, kind, x, z0, z1, y, r) {
    const L = z1 - z0, at = (n, s) => Array.from({ length: n }, (_, i) => z0 + L * (i + 0.5) / n); const wide = kind === 'tansu' ? 0.42 : 0.62; b.solid(x + wide / 2, (z0 + z1) / 2, wide, L, y, y + 1.5, 'wood');
    if (kind === 'tansu') { b.box('wood', x + 0.2, y, (z0 + z1) / 2, 0.4, 0.95, L); const n = Math.max(2, Math.round(L / 0.5)); for (let j = 0; j < 4; j++) for (let i = 0; i < n; i++) { const z = z0 + L * (i + 0.5) / n; b.box('woodH', x + 0.405, y + 0.05 + j * 0.222, z, 0.012, 0.2, L / n - 0.03); b.box('iron', x + 0.416, y + 0.14 + j * 0.222, z, 0.012, 0.014, 0.09); } b.box('woodH', x + 0.2, y + 0.95, (z0 + z1) / 2, 0.44, 0.03, L + 0.03); return; }
    if (kind === 'taru') { for (const z of at(Math.max(2, Math.floor(L / 0.62)))) for (let j = 0; j < 2; j++) { const yy = y + j * 0.58; b.cyl('straw', x + 0.31, yy, z, 0.25, 0.285, 0.28, 16, false); b.cyl('straw', x + 0.31, yy + 0.28, z, 0.285, 0.25, 0.27, 16); for (const h of [0.08, 0.27, 0.46]) b.cyl('rope', x + 0.31, yy + h, z, 0.288, 0.288, 0.022, 16, false); b.panel(signMat('酒', 'white').name, x + 0.602, yy + 0.14, z, 0.2, 0.28, 1, true); } return; }
    if (kind === 'oke' || kind === 'jar') { for (const z of at(Math.max(2, Math.floor(L / 0.72)))) { const h = 0.62 + r() * 0.2; if (kind === 'jar') { b.pot('ceramic', x + 0.31, y, z, [[0.16, 0], [0.225, 0.2], [0.27, 0.45], [0.285, 0.64], [0.265, 0.8], [0.21, 0.93], [0.17, 1], [0.185, 1.03]].map((p) => [p[0], p[1] * h]), 22); b.cyl('paper', x + 0.31, y + h, z, 0.19, 0.17, 0.05, 14); } else { b.cyl('wood', x + 0.33, y, z, 0.27, 0.31, h, 18, false); for (const e of [0.12, 0.8]) b.cyl('bamboo', x + 0.33, y + h * e, z, 0.293 + e * 0.02, 0.297 + e * 0.02, 0.035, 18, false); b.cyl('woodH', x + 0.33, y + h - 0.08, z, 0.28, 0.28, 0.03, 18); b.ball('stone', x + 0.33, y + h - 0.0, z, 0.12, 0.08, 0.1, Math.floor(r() * 3)); } } return; }
    if (kind === 'bale') { const n = Math.max(2, Math.floor(L / 0.66)); for (let j = 0; j < 3; j++) for (const z of at(n - (j === 2 ? 1 : 0))) { const yy = y + 0.2 + j * 0.37; for (let k = 0; k < 10; k++) { const a = k * 0.6283, e = a + 0.6283; b.quad('straw', [x + 0.03, yy + Math.sin(a) * 0.2, z + Math.cos(a) * 0.26], [x + 0.58, yy + Math.sin(a) * 0.2, z + Math.cos(a) * 0.26], [x + 0.58, yy + Math.sin(e) * 0.2, z + Math.cos(e) * 0.26], [x + 0.03, yy + Math.sin(e) * 0.2, z + Math.cos(e) * 0.26]); b.tri('straw', [x + 0.6, yy, z], [x + 0.58, yy + Math.sin(a) * 0.2, z + Math.cos(a) * 0.26], [x + 0.58, yy + Math.sin(e) * 0.2, z + Math.cos(e) * 0.26]); for (const q of [0.14, 0.31, 0.48]) b.beam('rope', [x + q, yy + Math.sin(a) * 0.206, z + Math.cos(a) * 0.266], [x + q, yy + Math.sin(e) * 0.206, z + Math.cos(e) * 0.266], 0.02); } } return; }
    for (const z of at(Math.max(2, Math.floor(L / 0.7)))) { b.box('woodGrey', x + 0.3, y, z, 0.5, 0.42, 0.56); b.box('woodH', x + 0.3, y + 0.42, z, 0.54, 0.02, 0.6); for (const e of [-1, 1]) { b.box('wood', x + 0.3, y + 0.44, z + e * 0.28, 0.54, 0.1, 0.022); b.box('wood', x + 0.3 + e * 0.26, y + 0.44, z, 0.022, 0.1, 0.56); } b.box('straw', x + 0.3, y + 0.445, z, 0.48, 0.04, 0.5); }
  }
  // かまど：土の竈に羽釜。口には熾き火
  kamado(b, x, z, y, r) {
    b.box('earth', x + 0.05, y, z, 0.8, 0.62, 1.5, 0, 0.03); for (const e of [-0.38, 0.38]) { b.box('sumi', x + 0.462, y + 0.08, z + e, 0.012, 0.28, 0.34); for (let i = 0; i < 4; i++) b.beam('char', [x + 0.2, y + 0.1, z + e - 0.1 + i * 0.06], [x + 0.56, y + 0.09, z + e - 0.14 + i * 0.09], 0.045); b.cyl('iron', x + 0.05, y + 0.6, z + e, 0.27, 0.27, 0.035, 20); b.cyl('iron', x + 0.05, y + 0.63, z + e, 0.23, 0.2, 0.1, 20, false); b.cyl('woodH', x + 0.05, y + 0.73, z + e, 0.23, 0.23, 0.04, 20); b.box('beam', x + 0.05, y + 0.77, z + e, 0.34, 0.035, 0.05); }
    for (let i = 0; i < 5; i++) b.beam('wood', [x - 0.2 + i * 0.1, y + 0.04 + (i % 2) * 0.07, z - 1.0], [x - 0.2 + i * 0.1, y + 0.04, z - 0.85 + 0.05 * i], 0.06); b.solid(x + 0.05, z, 0.8, 1.5, y, y + 0.9, 'earth');
  }
  signs(c, bx, bz, y) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1024; const x = cv.getContext('2d'); x.fillStyle = '#ece2c6'; x.fillRect(0, 0, 1024, 1024); for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${i % 2 ? '120,96,50' : '255,252,240'},.07)`; x.fillRect(Math.random() * 1024, Math.random() * 1024, 2 + Math.random() * 22, 1); }
    const fit = (t, f, s, w) => { do { x.font = `${s}px ${f}`; s -= 2; } while (s > 14 && x.measureText(t).width > w); }; x.textBaseline = 'middle'; const P = [], N = [], Uv = [], I = []; const q = c.q, yaw = q.rot; x.fillStyle = '#1b130c';
    const quad = (A, B, Cc, D, u0, v0, u1, v1) => { const k = P.length / 3; for (const p of [A, B, Cc, D]) { const [wx, wz] = this.world(q, p[0], p[2]); P.push(wx - q.x, p[1], wz - q.z); } const e = new THREE.Vector3(P[k * 3 + 3] - P[k * 3], P[k * 3 + 4] - P[k * 3 + 1], P[k * 3 + 5] - P[k * 3 + 2]), f = new THREE.Vector3(P[k * 3 + 9] - P[k * 3], P[k * 3 + 10] - P[k * 3 + 1], P[k * 3 + 11] - P[k * 3 + 2]); e.cross(f).normalize(); for (let i = 0; i < 4; i++) N.push(e.x, e.y, e.z); Uv.push(u0, 1 - v1, u1, 1 - v1, u1, 1 - v0, u0, 1 - v0); I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    c.items.forEach((o, i) => { const cx = (i % 2) * 512, cy = (i >> 1) * 84; x.textAlign = 'left'; fit(o.name, FUDE, 46, 330); x.fillText(o.name, cx + 16, cy + 43); x.textAlign = 'right'; x.fillStyle = '#8a2418'; fit(o.p + '文', FUDE, 40, 130); x.fillText(o.p + '文', cx + 496, cy + 43); x.fillStyle = '#1b130c'; x.strokeStyle = 'rgba(70,40,20,.5)'; x.strokeRect(cx + 5, cy + 5, 502, 74); const w = Math.min(0.40, o.sw * 0.8), h = w * 0.165; quad([o.x + w / 2, o.y + 0.004, o.tz], [o.x - w / 2, o.y + 0.004, o.tz], [o.x - w / 2, o.y + 0.004 + h * 0.9, o.tz + 0.035], [o.x + w / 2, o.y + 0.004 + h * 0.9, o.tz + 0.035], cx / 1024, cy / 1024, (cx + 512) / 1024, (cy + 84) / 1024); });
    // 壁に貼る品書き（右から左へ、縦書き）
    const l = c.items.slice(0, 9), Y = 600, n = l.length + 1, cw = Math.min(100, 1024 / n), WW = cw * n; const col = (t, i, s, y0, y1) => { const ch = [...t], st = Math.min(s, (y1 - y0) / ch.length); x.font = `${st}px ${FUDE}`; x.textAlign = 'center'; ch.forEach((k, j) => x.fillText(k === 'ー' ? '｜' : k, WW - cw * (i + 0.5), y0 + st * (j + 0.55))); }; x.strokeStyle = '#3a2412'; x.lineWidth = 6; x.strokeRect(4, Y + 4, WW - 8, 416); col(c.stock.name, 0, 62, Y + 26, Y + 400); const K = '〇一二三四五六七八九', num = (v) => v >= 100 ? (v >= 200 ? K[v / 100 | 0] : '') + '百' + (v % 100 ? num(v % 100) : '') : v >= 10 ? (v >= 20 ? K[v / 10 | 0] : '') + '十' + (v % 10 ? K[v % 10] : '') : K[v]; l.forEach((o, i) => { col(o.name, i + 1, 40, Y + 22, Y + 300); x.fillStyle = '#8a2418'; col(num(o.p) + '文', i + 1, 32, Y + 312, Y + 408); x.fillStyle = '#1b130c'; });
    const bh = 0.62, bw = bh * WW / 424; const z = Math.min(bz, c.F - bw / 2 - 0.1); quad([bx + 0.03, y + 1.32, z + bw / 2], [bx + 0.03, y + 1.32, z - bw / 2], [bx + 0.03, y + 1.32 + bh, z - bw / 2], [bx + 0.03, y + 1.32 + bh, z + bw / 2], WW / 1024, Y / 1024, 0, 1); { const u = Uv.length - 8; [Uv[u], Uv[u + 2], Uv[u + 4], Uv[u + 6]] = [0, WW / 1024, WW / 1024, 0]; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(Uv, 2)); g.setIndex(I); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const m = this.sm || (this.sm = patch(new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide }), 'shopsign')); m.map = t; const me = new THREE.Mesh(g, m); me.position.set(q.x, q.y, q.z); me.receiveShadow = true; me.userData.own = true; c.g.add(me); c.free.push(() => t.dispose());
  }
  // 一品を棚へ並べる
  lay(c, o) {
    const s = model(o.id, 0.45).s, r = seedOf(o.wx, o.wz), q = c.q, long = s.x > 0.6, big = s.x > 0.24, nx = long ? 1 : Math.max(1, Math.min(o.sw > 1 ? 6 : 3, Math.floor((Math.min(o.sw, 1.15) - 0.1) / (s.x + 0.035)))), nz = Math.max(1, Math.min(2, Math.floor(0.42 / (s.z + 0.02)))), cap = SMALL ? 2 : 6, at = []; const m = model(o.id, 0.45);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { if (at.length >= cap) break; const a = long ? 0 : big ? 0 : (r() - 0.5) * 0.35, x = o.x + (i - (nx - 1) / 2) * (s.x + 0.035) * (big ? 1 : 1.12), z = o.z + (j - (nz - 1) / 2) * (s.z + 0.025); const [wx, wz] = this.world(q, x, z); at.push([wx - q.x, o.y + s.y / 2 - m.c.y, wz - q.z, q.rot + Math.PI + a, long ? Math.min(1, (o.sw - 0.04) / s.x) : 1]); }
    const g = shelfMesh(o.id, at); g.position.set(q.x, q.y, q.z); c.g.add(g); c.free.push(() => g.userData.free()); o.mesh = g;
  }
  people(c, x, z, rf, fl) {
    if (this.cur !== c) return; if (!this.crowd) this.crowd = new Crowd(this.scene, 6); const q = c.q, r = seedOf(q.z, q.x), add = (o, x, y, z, a) => { const [wx, wz] = this.world(q, x, z); c.men.push({ i: this.crowd.alloc(), t: r() * 6, look: 0, color: Math.floor(r() * 5), variant: Math.floor(r() * 90), seat: 0, ...o, x: wx, y: q.y + y, z: wz, yaw: q.rot + a }); };
    const f = r() < 0.4; add({ kind: f ? 'innkeeper' : 'merchant', sex: f ? 'f' : 'm', age: 32 + Math.floor(r() * 30), anim: 'sit' }, x, rf + 0.03, z, Math.PI);
    if (c.eat) { const s = c.seats[1]; add({ kind: r() < 0.5 ? 'farmer' : 'townsman', sex: 'm', age: 24 + Math.floor(r() * 36), anim: 'eat', seat: 0.44 }, s.x, fl, s.z, s.a); s.by = 1; if (r() < 0.7) add({ kind: 'chaya', sex: 'f', age: 18 + Math.floor(r() * 25), anim: 'tend' }, -c.w / 2 + 1.25, fl, -c.d / 2 + 1.0, -1.5708); }
  }

  // ── できること
  prompt() {
    const c = this.cur, P = this.P, p = P.pos; if (!c || !this.inside) return null; const yaw = P.speed > 0.4 ? P.yaw : P.cy, dx = Math.sin(yaw), dz = Math.cos(yaw); let b = null, bs = 1e9; const on = (x, z, reach, text, fn, w = 0) => { const ex = x - p.x, ez = z - p.z, d = Math.hypot(ex, ez); if (d > reach) return; const k = (ex * dx + ez * dz) / (d || 1); if (k < -0.2) return; const s = d - k * 1.5 + w; if (s < bs) { bs = s; b = { text, fn }; } };
    if (P.sitting && c.eat) return { text: '品書きを見て頼む', fn: () => this.order() };
    for (const o of c.items) on(o.wx, o.wz, 1.75, `手に取る ― ${o.name}（${o.p}文）`, () => this.G.hold.open(o)); const m = c.men[0]; if (m) on(m.x, m.z, 2.9, '店の主に声をかける', () => this.talk(), 0.35);
    if (c.eat) for (const s of c.seats) { if (s.by) continue; const [x, z] = this.world(c.q, s.x, s.z); on(x, z, 1.5, '床几に座って、食べる物を頼む', () => { this.sit(s); this.order(); }, 0.1); } const [ex, ez] = this.world(c.q, c.D.ox + c.D.ow * 0.2, -c.d / 2); on(ex, ez, 1.6, '外へ出る', () => this.leave(), 0.2); return b;
  }
  hop(then) { const f = this.G.fade; if (this.G.busy) return; this.G.busy = true; f.style.transition = 'opacity .22s'; f.style.opacity = 1; setTimeout(() => { then(); setTimeout(() => { f.style.opacity = 0; this.G.busy = false; setTimeout(() => { f.style.transition = ''; }, 260); }, 90); }, 250); }
  // のれんの正面で、店の方を向いているか
  doorway(p, dx, dz) { const c = this.cur; if (!c || !this.open || this.inside) return null; const [lx, lz] = this.local(c.q, p.x, p.z), f = this.local(c.q, c.q.x + dx, c.q.z + dz); return Math.abs(lx - c.D.ox) < c.D.ow * 0.6 && lz < -c.d / 2 && lz > -c.d / 2 - 2.6 && f[1] > 0.7 ? { kind: 'shop', data: c.D } : null; }
  enterable(d) { const c = this.cur; return c && c.D.shop === d.shop && !this.inside; }
  enter() { const c = this.cur; if (!c) return; if (this.G.props.carried) this.G.props.drop(); audio.impact('cloth', 0.35, this.P.pos.x, this.P.pos.y + 1.6, this.P.pos.z, 1); this.hop(() => { const [x, z] = this.world(c.q, c.D.ox + c.D.ow * 0.12, -c.d / 2 + (c.eat ? 1.35 : 1.9)); this.stand(x, z, c.q.rot); }); }
  leave() { const c = this.cur; if (!c) return; audio.impact('cloth', 0.35, this.P.pos.x, this.P.pos.y + 1.6, this.P.pos.z, 1); this.hop(() => { const [x, z] = this.world(c.q, c.D.ox + c.D.ow * 0.24, -c.d / 2 - 1.5); this.stand(x, z, c.q.rot + Math.PI); this.P.cy = c.q.rot + 1.75; }); }
  stand(x, z, yaw) { const P = this.P; P.place(x, z, yaw); P.cp = 0.22; P.camD = 1.6; P.crouch = false; this.wait = 0; }
  sit(s) { const c = this.cur, P = this.P, [x, z] = this.world(c.q, s.x, s.z); P.pos.set(x, c.rect.y, z); P.vel.set(0, 0, 0); P.yaw = c.q.rot + s.a; P.cy = P.yaw; P.cp = 0.3; P.sitting = true; P.camY = null; }
  order() { this.G.order(this.cur.stock); }
  talk() { const c = this.cur, t = c.stock.foods.find((o) => o.tw); this.talkT = 2; this.G.shop(c.D, { name: c.stock.name, tip: t ? `${t.f.name}でっか。${t.tw.say}` : '', items: c.items }); }
}
