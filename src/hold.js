// 手に取って見る：品を目の前へ寄せ、回し、触り、嗅ぎ、食べ、味をくらべる。
import * as THREE from '../lib/three.module.min.js';
import { state, addMoney, save } from './state.js';
import { audio } from './audio.js';
import { ui } from './ui.js';
import { input } from './input.js';
import { Held } from './foodmodel.js';
import { AXES, KINDS, foodById, goodById, compare } from './meibutsu.js';

const h = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; for (const k of kids) if (k != null && k !== false) e.append(k); return e; };
const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, ease = (t) => t * t * (3 - 2 * t);
const DRINK = new Set(['cha', 'sake']);
// 六つの味を帯で見せる
export function tasteBars(t) { return h('dl', 'kii-taste', ...AXES.flatMap((n, i) => { const b = h('i'); b.style.width = `${t[i] / 5 * 100}%`; const v = Math.round(t[i] * 2) / 2; return [h('dt', null, n), (() => { const d = h('dd', null, b); d.setAttribute('aria-label', `五のうち ${v}`); return d; })()]; })); }
// 覚え書きを、くらべられる形に戻す
export const record = (r) => ({ ...r, f: foodById[r.id] });
export const sameKind = (id, key) => { const k = foodById[id].kind; return Object.entries(state.tasted || {}).filter(([q, r]) => q !== key && foodById[r.id] && foodById[r.id].kind === k).map(([, r]) => record(r)).sort((a, b) => b.at - a.at); };

export class Hold {
  constructor(game) { this.G = game; this.P = game.player; this.on = false; this.cam = game.player.camera; }
  get kind() { return this.o.kind; }
  // o = { kind:'food'|'goods', id, name, p, t, tw, key, place, shop, type, own（包みから出した） }
  open(o) {
    if (this.on || this.G.busy) return; this.o = o; this.f = o.kind === 'food' ? foodById[o.id] : goodById[o.id]; this.paid = !!o.own; this.eaten = 0; this.done = false; this.used = false; this.start();
    this.build(); if (!ui.hold(this)) { this.end(); return; } this.on = true; audio.impact(o.kind === 'goods' ? 'cloth' : 'ceramic', 0.12, this.cam.position.x, this.cam.position.y - 0.3, this.cam.position.z, 0.25); this.say(this.f.look); this.buttons();
  }
  start() { this.item = new Held(this.o.id); this.g = this.item.g; this.g.rotation.order = 'YXZ'; this.ry = 0; this.rx = 0; this.vy = 0.5; this.T = 0; this.zoom = 1; this.move = null; this.sq = 0; this.G.env.scene.add(this.g); if (this.fov0 == null) this.fov0 = this.cam.fov; const D = this.P; this.dir = D.sitting ? D.yaw : D.cy; if (this.kind !== 'food' && this.item.m.s.z > this.item.m.s.y * 3 && this.item.m.s.y < 0.05) this.rx = 0.45; }
  end() { this.on = false; if (this.g) { this.G.env.scene.remove(this.g); } this.g = null; this.G.fx.hold = null; this.P.fig.group.visible = true; if (this.fov0 != null) { this.cam.fov = this.fov0; this.cam.updateProjectionMatrix(); this.fov0 = null; } this.P.camY = null; }
  // ui から、窓が閉じたときに呼ばれる
  closed() { const o = this.o, left = this.kind === 'food' && this.paid && !this.done && !this.eaten; this.end(); if (left && o.own) ui.toast(`${o.name}を包みに戻した`); else if (left) { this.bag(o); ui.toast(`${o.name}は、包んでもらった`); } }

  // ── 画面
  build() {
    const o = this.o, f = this.f; this.text = h('p', 'kii-hold-say'); this.text.setAttribute('aria-live', 'polite'); this.more = h('div', 'kii-hold-more'); this.act = h('div', 'kii-hold-act');
    const card = h('section', 'kii-hold-card kii-paper', h('p', 'kii-hold-where', `${o.place}　${o.shop}`), h('h2', null, o.name), h('p', 'kii-hold-price', o.kind === 'food' ? KINDS[f.kind] : '土産', h('b', null, o.own ? '包みの中' : `${o.p}文`)), this.text, this.more, this.act);
    const pad = h('div', 'kii-hold-pad'); let last = null; pad.addEventListener('pointerdown', (e) => { last = [e.clientX, e.clientY]; try { pad.setPointerCapture(e.pointerId); } catch (er) { /* 続ける */ } }); pad.addEventListener('pointermove', (e) => { if (!last) return; this.turn((e.clientX - last[0]) * 0.009, (e.clientY - last[1]) * 0.009); last = [e.clientX, e.clientY]; }); for (const n of ['pointerup', 'pointercancel']) pad.addEventListener(n, () => { last = null; }); pad.addEventListener('wheel', (e) => { e.preventDefault(); this.near(-Math.sign(e.deltaY) * 0.08); }, { passive: false });
    this.el = h('div', 'kii-hold', pad, card); this.el.setAttribute('role', 'dialog'); this.el.setAttribute('aria-label', `${o.name}を手に取る`); this.card = card;
  }
  turn(a, b) { this.ry += a; this.rx = clamp(this.rx + b, -1.1, 1.5); this.vy = 0; this.used = true; }
  near(v) { this.zoom = clamp(this.zoom + v, 0.75, 1.6); }
  say(t, extra) { this.text.textContent = t; this.text.classList.remove('is-new'); void this.text.offsetWidth; this.text.classList.add('is-new'); this.more.replaceChildren(...(extra || [])); this.card.scrollTop = 0; }
  buttons() {
    const o = this.o, f = this.f, l = [], add = (id, label, fn, main) => l.push([id, label, fn, main]), food = o.kind === 'food', drink = food && (f.drink || DRINK.has(f.kind));
    if (food && !this.done) { if (this.item.wrapped) add('open', f.wrap || '葉をひらく', () => this.unwrap(), true); else add('eat', this.eaten ? (drink ? 'もうひと口、飲む' : 'もうひと口') : (this.paid ? (drink ? '飲む' : '食べる') : `${o.p}文払って、${drink ? '飲む' : '食べる'}`), () => this.bite(), true); }
    if (!food) add('act', f.act[0], () => this.use(), true); if (!this.done) { if (!this.eaten) add('touch', drink || this.f.kind === 'men' || this.f.kind === 'kayu' ? '器を持つ' : 'さわる', () => this.touch()); add('smell', '匂いをかぐ', () => this.smell()); }
    if (!o.own && !this.eaten && !this.paid && (!food || !drink || f.kind === 'sake')) add('buy', `${o.p}文で${food ? '包んでもらう' : '買う'}`, () => this.buy()); if (this.done && !o.own) add('again', `もう一つ頼む（${o.p}文）`, () => this.again());
    add('back', this.done ? '置いて立つ' : this.eaten ? '残して戻す' : o.own ? '包みに戻す' : '棚に戻す', () => ui.closeHold()); const was = document.activeElement && document.activeElement.dataset.id; this.act.replaceChildren(...l.map(([id, t, fn, main]) => { const b = h('button', 'kii-btn' + (main ? ' kii-btn-shu' : ''), t); b.type = 'button'; b.dataset.id = id; b.addEventListener('click', () => { if (this.move) return; audio.ui('move'); fn(); }); return b; })); const k = this.act.querySelector(`[data-id="${was}"]`) || this.act.firstChild; if (k) k.focus({ preventScroll: true });
  }
  pay() { if (this.paid) return true; if (!this.G.pay(this.o.p)) return false; this.paid = true; return true; }
  sound(k, g = 1) { const c = this.cam.position; audio.munch(k, c.x, c.y - 0.1, c.z, g); }

  // ── しぐさ
  unwrap() { this.sound('leaf'); this.go('near', 0.5, () => { this.item.unwrap(); this.say(`${this.f.wrap ? '' : '葉をひらいた。'}${this.f.nose}`); this.buttons(); }); }
  touch() { this.sq = 1; const m = this.f.kind; this.sound(m === 'cha' || m === 'men' || m === 'kayu' ? 'cup' : 'touch'); input.rumble(0.2, 60); this.say(this.f.hand); }
  smell() { this.sound('sniff'); this.go('near', 0.9); this.say(this.f.nose); }
  use() { const a = this.f.act, c = this.cam.position; this.sq = 1; if (['cloth', 'wood', 'straw', 'paper', 'stone', 'metal', 'ceramic', 'bamboo', 'leaf', 'rope'].includes(a[1])) audio.impact(a[1], 0.45, c.x, c.y - 0.3, c.z, 0.5); else audio.impact('wood', 0.3, c.x, c.y - 0.3, c.z, 0.4); input.rumble(0.25, 70); this.say(a[2], [h('p', 'kii-hold-note', this.f.note)]); }
  bite() {
    if (!this.pay()) return; const f = this.f, o = this.o, drink = f.drink || DRINK.has(f.kind), k = drink ? 'drink' : f.kind === 'men' || f.kind === 'kayu' ? 'slurp' : /ぱり|さく|かり|こり|しゃ|ぽり|ばり|かた/.test(f.teeth) ? 'crisp' : 'soft'; if (o.own && !this.eaten) { const i = (state.bag || []).indexOf(o.src); if (i >= 0) state.bag.splice(i, 1); }
    this.go('mouth', 0.75, () => { const n = this.eaten++; this.sound(k); input.rumble(0.25, 60); this.done = this.item.bite() || this.eaten >= 3; const last = this.done; this.say(last ? f.bites[Math.max(n, f.bites.length - 1)] : f.bites[n] || ''); if (last) this.finish(); this.buttons(); });
  }
  finish() {
    const o = this.o, f = this.f, prev = state.tasted[o.key], old = sameKind(o.id, o.key), me = { f, t: o.t, place: o.place, shop: o.shop }; state.tasted[o.key] = { id: o.id, t: o.t.map((v) => Math.round(v * 10) / 10), place: o.place, shop: o.shop, tw: o.tw ? o.tw.say : '', p: o.p, n: ((prev && prev.n) || 0) + 1, at: Date.now() }; this.P.stamina = 1; if (!prev) audio.ui('stamp'); save();
    const x = [h('p', 'kii-hold-teeth', `歯ざわり　${f.teeth}`), tasteBars(o.t)]; if (o.tw && o.tw.say) x.push(h('p', 'kii-hold-tw', `店の者いわく「${o.tw.say}」`)); if (old.length) { const seen = new Set(), l = old.filter((r) => { const k = r.id + r.place; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 2); x.push(h('h3', null, '食べくらべ'), ...l.map((r) => h('p', 'kii-hold-cmp', compare(me, r)))); } else x.push(h('p', 'kii-hold-cmp', `${KINDS[f.kind]}は、これが初めて。よその土地で同じ${KINDS[f.kind]}を味わえば、ここに違いが出る。`)); x.push(h('p', 'kii-hold-note', f.note)); if (f.e) x.push(h('p', 'kii-hold-est', 'この土地の名物だが、当時この形で店に並んだかは推し量り。')); this.more.replaceChildren(...x);
  }
  again() { if (!this.G.pay(this.o.p)) return; this.end(); this.start(); this.paid = true; this.on = true; this.eaten = 0; this.done = false; this.say(this.f.look); this.buttons(); }
  bag(o) { (state.bag || (state.bag = [])).push({ id: o.id, t: o.t, key: o.key, place: o.place, shop: o.shop, p: o.p, tw: o.tw ? o.tw.say : '' }); if (state.bag.length > 24) state.bag.shift(); }
  buy() {
    const o = this.o; if (!this.G.pay(o.p)) return; if (o.kind === 'food') { this.bag(o); this.sound('leaf'); ui.toast(`${o.name}を包んでもらった（${input.device === 'touch' ? '「飯」' : input.label('eat')}で食べられる）`, 'good'); this.say('経木でくるりと包み、紐をかけてくれた。旅先で、よその品と食べくらべるのもいい。'); }
    else { const g = state.goods || (state.goods = {}); g[o.id] = (g[o.id] || 0) + 1; if (o.type) { state.inv[o.type] = (state.inv[o.type] || 0) + 1; (state.bought || (state.bought = {}))[o.type] = [this.P.pos.x, this.P.pos.z, o.p]; } state.rep += 0.5; this.sound('leaf'); ui.toast(`${o.name}を荷に加えた。遠い町の店なら、もとより高く引き取る`, 'good'); this.say('風呂敷に包んで渡してくれた。', [h('p', 'kii-hold-note', this.f.note)]); } save(); this.buttons();
  }
  go(kind, dur, mid) { this.move = { kind, dur, t: 0, mid }; }

  // ── 毎フレーム
  update(dt) {
    if (!this.on) return; const c = this.cam, P = this.P, a = c.aspect, tall = a < 1; this.T += dt; const R = this.item.R, seat = P.sitting ? 1.12 : 1.46, pit = 0.44; let D = Math.max(0.34, 0.24 + R * 2.1) * (R > 0.3 ? 1.25 : 1) / this.zoom; D = Math.max(D, 0.21 + R); const fov = tall ? 52 : 40; if (Math.abs(c.fov - fov) > 0.05) { c.fov += (fov - c.fov) * Math.min(1, dt * 9); c.updateProjectionMatrix(); }
    const eye = V(P.pos.x, P.pos.y + seat, P.pos.z), f = V(Math.sin(this.dir) * Math.cos(pit), -Math.sin(pit), Math.cos(this.dir) * Math.cos(pit)); c.position.copy(eye).addScaledVector(V(f.x, 0, f.z), 0.1); c.lookAt(c.position.x + f.x, c.position.y + f.y, c.position.z + f.z); c.updateMatrixWorld(); if (P.fig.group.visible) { P.fig.group.visible = false; P.fig.update(dt, { speed: 0, anim: P.sitting ? 'sit' : undefined }); }
    let m = 0, tilt = 0; if (this.move) { const q = this.move; q.t += dt / q.dur; const k = Math.min(1, q.t); m = Math.sin(Math.PI * ease(k)); if (k >= 0.5 && q.mid) { const fn = q.mid; q.mid = null; fn(); } if (k >= 1) { this.move = null; } if (q.kind === 'mouth') tilt = -m * ((this.f.drink || DRINK.has(this.f.kind)) ? 0.75 : 0.28); else m *= 0.55; }
    if (!this.g) return; const hv = Math.tan(c.fov * 0.00872665) * D, off = V(tall ? 0 : -hv * a * 0.24, tall ? hv * 0.40 : 0.0, -D); off.y += Math.sin(this.T * 1.3) * 0.0018; off.x *= 1 - m; off.y = off.y * (1 - m) - m * 0.055; off.z += m * Math.max(0, D - 0.205 - R * 0.75); this.g.position.copy(off.applyMatrix4(c.matrixWorld)); if (!this.used) this.ry = Math.sin(this.T * 0.55) * 0.38; this.sq = Math.max(0, this.sq - dt * 3.2); const s = Math.sin(this.sq * Math.PI) * 0.055; this.g.scale.set(1 + s * 0.5, 1 - s, 1 + s * 0.5); this.g.rotation.set(this.rx + tilt, this.dir + Math.PI + this.ry, 0); this.item.update(c);
    const l = V(-0.30, 0.34, -D * 0.35).applyMatrix4(c.matrixWorld); this.G.fx.hold = { x: l.x, y: l.y, z: l.z };
  }
}
