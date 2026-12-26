// 遊びの進行：調べる・話す・泊まる・買う・渡る・頼まれごと・弁償。
import { land } from './fly.js';
import * as HF from './heightfield.js';
import { world, placeAt, routePoint } from './world.js';
import { state, events, addMoney, survey, save } from './state.js';
import { audio } from './audio.js';
import { ui } from './ui.js';
import * as LORE from './lore.js';
import { SHOPS } from './structures.js';
import * as CASES from './cases.js';
import { CaseMarks } from './cases_world.js';
import { converse } from './lives.js';
import { input } from './input.js';
import { Kago } from './kago.js';
import { Shops } from './shops.js';
import { Hold } from './hold.js';
import { foodById, EATERY } from './meibutsu.js';
import * as THREE from '../lib/three.module.min.js';

const PRICE = { box: 48, jar: 64, bowl: 24, cloth: 180, bale: 400, sack: 90, barrel: 300, tokkuri: 32, tub: 60, fishbox: 40, basket: 28, veg: 8, kettle: 160, charcoal: 70, kasa: 40, waraji: 16, mikanbox: 60, crate: 80, broom: 20, bucket: 36 };
const FEATNAME = { ridge: '尾根道', valley: '谷の道', pass: '峠', coast: '磯の道', ferry: '渡し', bridge: '橋', ichirizuka: '一里塚', chaya: '茶屋', hatago: '旅籠', honjin: '本陣', toiya: '問屋', kosatsu: '高札', jizo: '地蔵', dohyo: '道標', ishidatami: '石畳', choishi: '町石', oji: '王子', tanada: '棚田', sumigama: '炭焼き窯', ikada: '筏流し', torii: '鳥居', kura: '土蔵', ido: '井戸', suisha: '水車', hasa: '稲架', banya: '山見番屋', minato: '湊', sekisho: '関所', namikimatsu: '並木松', koshinzuka: '庚申塚', yamanokami: '山の神', shukubo: '宿坊' };
export class Game {
  constructor(o) { Object.assign(this, o); this.place = null; this.cur = null; this.t = 0; this.saveT = 0; this.warn = 0; this.wasNight = this.env.isNight; this.fade = document.getElementById('fade');
    this.props.onBreak = (i) => this.broke(i); this.props.onImpact = (x, y, z, l) => { if (l > 0.35) this.npcs.react({ type: 'noise', x, z, loud: l }); this.fx.puff(x, y + 0.1, z, 'dust'); };
    this.player.onAct = (a) => this.act(a); this.kago = new Kago(this); this.shops = new Shops(this); this.hold = new Hold(this); this.snow = new Snowfall(this.env.scene); Snowfall.eye = this.player.camera.position;
    this.marks = new CaseMarks(this.env.scene, this.sites); this.npcs.castSpot = (q) => this.marks.personSpot(q, q); CASES.initCases({ ui, audio, env: this.env, addMoney, save });
    this.env.onThunder = () => audio.thunder(0.5 + Math.random() * 0.5);
  }
  // ── 目の前にある「できること」
  find() {
    const P = this.player, p = P.pos, dx = Math.sin(P.yaw), dz = Math.cos(P.yaw); if (this.kago.riding) return this.kago.prompt(); if (this.props.carried) return { text: input.device === 'touch' ? '置く　（「打つ」で投げる）' : `置く　（${input.label('strike')} で投げる）`, fn: () => this.props.drop() };
    if (this.shops.inside) return this.shops.prompt();
    const cl = this.marks.near(p, dx, dz); if (cl) return { text: `あらためる ― ${cl.clue.name}`, fn: () => CASES.examine(cl.case, cl.clue) };
    const dr = this.shops.doorway(p, dx, dz); if (dr) return this.poi(dr);
    const n = this.npcs.target(p, dx, dz, 2.3); if (n) return { text: `${n.roleLabel || n.name}と話す`, fn: () => this.talk(n) };
    const cp = this.castNear(p); if (cp) return { text: `${cp.name}に話しかける`, fn: () => CASES.talk(cp) };
    const kg = this.kago.near(p, dx, dz); if (kg) return kg;
    let best = null, bd = 9; for (const s of this.sites.active) for (const q of s.data.pois) { const ex = q.x - p.x, ez = q.z - p.z, d = Math.hypot(ex, ez); if (d > 2.6 || Math.abs(q.y - p.y) > 2.6) continue; const a = this.poi(q, s); if (!a) continue; const sc = d - (d > 0.4 ? (ex * dx + ez * dz) / d : 1) * 0.8 - (a.pri || 0); if (sc < bd) { bd = sc; best = a; } }
    const pr = this.props.target(p, dx, dz, 1.9); if (pr && (!best || !best.pri)) { const I = pr.info; const use = { bell: '鐘を撞く', suzu: '鈴を鳴らす', waniguchi: '鰐口を打つ', saisen: '賽銭をあげる（四文）', incense: '香を薫じる', drink: '水を汲んで飲む' }[I.use]; if (use) return { text: use, fn: () => this.use(pr) }; if (I.pick) return { text: `${I.label}を持つ`, fn: () => this.props.pick(pr) }; }
    return best;
  }
  poi(q, s) {
    const d = q.data || {}; switch (q.kind) {
      case 'survey': { const k = d.key || (d.r ? 'r:' + d.r : 'f:' + d.f); if (state.surveyed[k]) return null; return { pri: 1.2, text: d.key ? `調べる ― ${d.title}` : d.r ? `道標を読む ― ${world.routeById[d.r]?.name || ''}` : `調べる ― ${FEATNAME[d.f] || 'いわれ'}`, fn: () => this.survey(k) }; }
      case 'inn': return { text: `${d.name}に泊まる`, fn: () => this.inn(d.name) };
      case 'shop': return { text: `${SHOPS[d.shop]?.[0] || d.text}の店に入る`, fn: () => { const h = this.env.time; if (h < 5.5 || h > 19.5) { ui.toast('戸が閉まっている。朝になれば開く'); return; } if (this.shops.enterable(d)) this.shops.enter(); else this.shop(d); } };
      case 'chaya': return { text: '茶屋で休む', fn: () => this.chaya(q) };
      case 'bench': return { text: '床几に腰をおろす', fn: () => { this.player.sitting = true; this.player.vel.set(0, 0, 0); } };
      case 'altar': return { text: '参る', fn: () => this.pray(d, s) };
      case 'well': case 'water': return { text: '水を飲む', fn: () => { audio.splash(q.x, q.y, q.z, 0.4); this.player.stamina = 1; ui.toast('冷たい水で息がととのった'); if (q.kind === 'well') this.survey('f:ido', true); } };
      case 'onsen': return { text: `${d.name}に浸かる（十文）`, fn: () => this.pay(10) && this.pass(2, () => { this.player.stamina = 1; ui.toast('湯に浸かり、足の痛みが引いた', 'good'); }) };
      case 'ferry': return { pri: 0.5, text: d.river === '宮川' ? '宮川の渡しに乗る（銭は取らない）' : `渡し舟で${d.river}を越える（八文）`, fn: () => this.ferry(d) };
      default: return null;
    }
  }
  // 事件の人が姿を見せていない（人波の都合で立てなかった）ときも、居るはずの場所で声を掛けられるようにする
  castHere() { const o = [], p = this.player.pos; for (const s of this.sites.active) if (s.place && Math.hypot(s.x - p.x, s.z - p.z) < s.R + 40) o.push(...CASES.activeCast(s.place.id, this.env.time)); return o; }
  npcOf(id) { return this.npcs.list.find((n) => n.person && n.person.id === id && !n.hidden && n.idx >= 0) || null; }
  castNear(p) { for (const c of this.castHere()) { if (this.npcOf(c.id)) continue; const o = this.marks.personSpot(c, c); if (o && Math.hypot(o.x - p.x, o.z - p.z) < 2.4) return c; } return null; }
  // 勘ばたらき：近くの証拠、用のある人、まだ書き留めていない物を浮かび上がらせる
  leads() {
    const o = []; const want = new Set(); for (const c of CASES.CASES) { const st = CASES.status(c); if (st !== 'open' && st !== 'ready') continue; const g = CASES.goal(c); if (g && c.cast[g.to]) want.add(c.cast[g.to].id); if (st === 'open') for (const p of Object.values(c.cast)) want.add(p.id); }
    for (const c of this.castHere()) { if (!want.has(c.id)) continue; const n = this.npcOf(c.id), q = n || this.marks.personSpot(c, c); if (q) o.push({ x: q.x, y: q.y + 2.0, z: q.z, kind: 'person' }); }
    for (const s of this.sites.active) for (const q of s.data.pois) if (q.kind === 'survey' && Math.abs(q.x - this.player.pos.x) < 60 && Math.abs(q.z - this.player.pos.z) < 60) { const d = q.data || {}; if (!state.surveyed[d.key || (d.r ? 'r:' + d.r : 'f:' + d.f)]) o.push({ x: q.x, y: q.y + 1.1, z: q.z, kind: 'survey' }); }
    return o;
  }
  attend() { if (this.marks.sense > 3) return; this.lead = this.leads(); this.marks.sense = 4.5; audio.ui('move'); const n = this.marks.list.filter((e) => e.kind === 'clue' && e.d < 90).length; if (n) ui.toast(`近くに、気にかかるものが${n > 1 ? `${n}つ` : 'ひとつ'}ある`); else if (!this.lead.length) ui.toast('耳を澄ました。このあたりに、気にかかるものは無い'); }
  interact() { if (this.cur) { audio.ui('select'); this.cur.fn(); this.cur = null; } }
  // 動作の名（input.js の ACTIONS）で受ける。鍵の番号で呼ばれたら、いまの割り当てから引く
  key(c) { this.act(c === 'Mouse2' ? 'interact' : input.actionOf('keys', c)); }
  act(a) {
    if (a === 'interact') this.interact(); else if (a === 'sense') this.attend(); else if (this.kago.riding) { if (a === 'crouch') { if (this.kago.R.done) this.kago.alight(true); else this.kago.menu(); } else if (a === 'view' || a === 'quick') this.kago.toggleView(); else if (a === 'lantern') this.kago.toggleLantern(); return; }
    else if (a === 'strike' || a === 'quick') this.strike(); else if (a === 'crouch') { const P = this.player; if (!P.swimming) { P.crouch = !P.crouch; P.sitting = false; input.stopRun(); } } else if (a === 'call') this.kago.call(); else if (a === 'lantern') { this.player.lantern = !this.player.lantern; audio.ui('select'); } else if (a === 'view') this.player.recenter();
    else if (a === 'drop') { if (this.props.carried) this.props.drop(); } else if (a === 'eat') { if (state.bag && state.bag.length) this.bagMenu(); else if (state.inv.onigiri > 0) { state.inv.onigiri--; this.player.stamina = 1; ui.toast(`握り飯を食べた（残り ${state.inv.onigiri}）`); } else ui.toast('握り飯が無い。茶屋か飯屋で買える', 'bad'); }
  }
  strike() {
    const P = this.player; if (P.swing > 0 || this.kago.riding) return; if (this.props.carried) { this.props.throwCarried(Math.sin(P.cy), Math.cos(P.cy), 0.5 + Math.min(1, P.speed / 6)); audio.whoosh(0.7); return; }
    if (P.speed < 0.5) P.yaw = P.cy; P.swing = 1; P.sitting = false; audio.whoosh(0.6);
    setTimeout(() => {
      const dx = Math.sin(P.yaw), dz = Math.cos(P.yaw), p = P.pos; const h = this.props.strike(p, dx, dz, 1.8, 1); const n = this.npcs.strike(p, dx, dz, 1.6); if (n) { input.rumble(0.7, 120); state.rep -= 1; return; } if (h.length) { input.rumble(0.55, 100); return; } if (this.kago.struck(p, dx, dz)) { input.rumble(0.5, 100); return; }
      let hit = null; this.player.veg.forTrunksNear(p.x + dx, p.z + dz, 1.1, (x, y, z) => { hit = hit || ['wood', x, p.y + 1.1, z]; }); if (!hit) for (let r = 0.5; r < 1.9 && !hit; r += 0.2) for (const y of [1.1, 0.5]) { const o = this.solidAt(p.x + dx * r, p.y + y, p.z + dz * r); if (o) { hit = [o.sound || 'wood', p.x + dx * r, p.y + y, p.z + dz * r]; break; } }
      if (hit) { input.rumble(hit[0] === 'stone' || hit[0] === 'metal' ? 0.9 : 0.5, 90); audio.impact(hit[0], 0.7, hit[1], hit[2], hit[3], 1.4); this.fx.puff(hit[1] - dx * 0.2, hit[2], hit[3] - dz * 0.2, 'dust'); this.npcs.react({ type: 'strike', x: hit[1], z: hit[3], mat: hit[0], loud: 0.4 }); } else audio.impact(HF.S && P.wade ? 'water' : 'earth', 0.25, p.x + dx, p.y, p.z + dz, 1);
    }, 170);
  }
  broke(i) {
    if (i.byPlayer === false) return; const w = this.npcs.react({ type: 'break', x: i.x, z: i.z, mat: i.mat, value: i.value, loud: 0.8 }); if (!i.value || !w.witnesses) return; state.rep -= 1;
    if (w.owner) { this.debt = (this.debt || 0) + i.value; this.debtBy = w.owner; clearTimeout(this.debtT); this.debtT = setTimeout(() => this.compensate(), 1500); }
  }
  compensate() { const v = this.debt, n = this.debtBy; this.debt = 0; if (!v || ui.isBlocking()) { this.debt = v; if (v) this.debtT = setTimeout(() => this.compensate(), 2500); return; } const can = state.money >= v;
    ui.dialogue({ name: n.name, role: n.roleLabel, text: `何をしやがる。壊した物は、しめて${v}文になるぞ。どうしてくれる。`, options: [{ label: can ? `${v}文を払って詫びる` : '有り金を出して詫びる', fn: () => { addMoney(-Math.min(v, state.money)); state.rep += 1; audio.ui('coin'); this.npcs.say(n, 'わかればええ。気ぃつけえよ。', 3); } }, { label: '知らぬ顔をする', fn: () => { state.rep -= 2; this.npcs.say(n, 'あの書役、ろくな者やないぞ！', 4); } }] }); }
  pay(n) { if (state.money < n) { ui.toast('路銀が足りない', 'bad'); audio.ui('error'); return false; } addMoney(-n); audio.ui('coin'); return true; }
  // ── 調べ書き
  survey(k, quiet) {
    const s = k.split(':'); let e; if (s[0] === 'p') { const L = LORE.PLACE_LORE[s[1]], x = L?.entries?.[+s[2]]; if (!x) return; e = { title: x.t, kind: x.k, sub: world.placeById[s[1]].name, body: x.b }; } else if (s[0] === 'r') { const L = LORE.ROUTE_LORE[s[1]]; if (!L) return; e = { title: world.routeById[s[1]].name, kind: '道', sub: 'なぜ、この道はこの形なのか', body: [L.why, ...(L.notes || [])] }; } else { const w = LORE.FEATURE_WHY[s[1]]; if (!w) return; e = { title: FEATNAME[s[1]] || 'いわれ', kind: '理', sub: 'なぜ、ここに在るのか', body: w }; }
    if (!survey(k)) return; audio.ui('page'); addMoney(s[0] === 'p' ? 24 : 16); if (!quiet) ui.showEntry(e); this.checkQuests(); save();
  }
  discover(p) { if (state.discovered[p.id]) return; state.discovered[p.id] = true; events.emit('discover', p); audio.stinger('discover'); const f = { pass: 'pass', oji: 'oji' }[p.t]; if (f && LORE.FEATURE_WHY[f] && !state.surveyed['f:' + f]) this.later = { k: 'f:' + f, t: 4 }; save(); }
  pray(d, s) { audio.impact('wood', 0.2, this.player.pos.x, this.player.pos.y + 1, this.player.pos.z, 0.5); const pl = s.place || this.place; if (d.kind !== 'temple') { setTimeout(() => audio.impact('wood', 0.5, this.player.pos.x, this.player.pos.y + 1.3, this.player.pos.z, 0.4), 500); setTimeout(() => audio.impact('wood', 0.5, this.player.pos.x, this.player.pos.y + 1.3, this.player.pos.z, 0.4), 950); }
    if (d.stamp && pl && !state.stamps[pl.id]) { state.stamps[pl.id] = true; audio.ui('stamp'); events.emit('stamp', pl); save(); } else ui.toast(d.kind === 'temple' ? '手を合わせ、道中の無事を祈った' : '柏手を打ち、道中の無事を祈った'); }
  use(pr) { const u = this.props.use(pr, this.player); if (!u) return; if (pr.info.use === 'saisen') { if (this.pay(4)) state.rep += 0.2; } if (pr.info.use === 'drink') this.player.stamina = 1; if (pr.info.use === 'bell') this.npcs.react({ type: 'bell', x: this.player.pos.x, z: this.player.pos.z, loud: 1 }); }
  // ── 宿と店
  pass(h, then) { this.fade.style.opacity = 1; this.busy = true; setTimeout(() => { this.env.time += h; while (this.env.time >= 24) { this.env.time -= 24; this.env.day++; if (this.env.day % 2 === 0) this.env.month = (this.env.month + 1) % 12; } if (then) then(); setTimeout(() => { this.fade.style.opacity = 0; this.busy = false; }, 350); }, 900); }
  inn(name) { const why = LORE.FEATURE_WHY.hatago; ui.dialogue({ name, role: '旅籠', text: 'お疲れでございましょう。足をすすいで、お上がりなさいませ。', options: [{ label: '泊まる（二食付き二百文）', fn: () => { if (this.pay(200)) this.pass((30.5 - this.env.time) % 24, () => { this.player.stamina = 1; state.inv.onigiri += 1; ui.toast('夜が明けた。宿の者が握り飯を持たせてくれた', 'good'); save(); }); } }, { label: '木賃で泊まる（四十八文）', fn: () => { if (this.pay(48)) this.pass((30 - this.env.time + 24) % 24, () => { this.player.stamina = 1; ui.toast('相部屋で夜を明かした'); save(); }); } }, ...(why && !state.surveyed['f:hatago'] ? [{ label: 'なぜここに宿があるのか尋ねる', fn: () => this.survey('f:hatago') }] : []), { label: 'やめておく' }] }); }
  // 品書きから頼む。頼んだ物は手元に出てくる
  order(st) { const o = st.foods.slice(0, 7).map((f) => ({ label: `${f.f.name}（${f.p}文）`, fn: () => setTimeout(() => this.hold.open({ ...f, kind: 'food', id: f.f.id, name: f.f.name, place: st.place, shop: st.name, type: st.type }), 60) })); ui.dialogue({ name: st.name, role: st.place, text: st.foods[0] ? `何にしまひょ。${st.foods[0].f.name}が、よう出ますで。` : '何にしまひょ。', options: [...o, { label: 'やめておく' }] }); }
  // 包みの食べ物
  bagMenu() { const l = state.bag.slice(-6).reverse(); ui.dialogue({ name: '包み', role: '', text: 'どれを食べよう。', options: [...l.map((q) => ({ label: `${foodById[q.id].name}（${q.place}）`, fn: () => setTimeout(() => this.eatBag(state.bag.indexOf(q)), 60) })), ...(state.inv.onigiri > 0 ? [{ label: `握り飯（残り ${state.inv.onigiri}）`, fn: () => { state.inv.onigiri--; this.player.stamina = 1; ui.toast(`握り飯を食べた（残り ${state.inv.onigiri}）`); } }] : []), { label: 'あとにする' }] }); }
  eatBag(i) { const q = state.bag[i]; if (!q || this.kago.riding) { if (q) ui.toast('駕籠を降りてから食べよう', 'bad'); return; } ui.closeAll(); setTimeout(() => this.hold.open({ ...q, tw: q.tw ? { say: q.tw } : null, kind: 'food', name: foodById[q.id].name, own: true, src: q }), 60); }
  chaya(q) { this.player.stamina = 1; const st = this.shops.stock('chaya', q); const T = LORE.PLACE_LORE[this.place?.id]?.talk || LORE.TALK.chaya || ['お疲れさんやのう。']; ui.dialogue({ name: '茶屋の女', role: '茶屋', text: T[Math.floor(Math.random() * T.length)], options: [{ label: `品書きを見る（${st.foods.slice(0, 2).map((f) => f.f.name).join('、')}…）`, fn: () => setTimeout(() => this.order(st), 60) }, { label: '握り飯を包んでもらう（十二文）', fn: () => { if (this.pay(12)) { state.inv.onigiri++; ui.toast(`握り飯を受け取った（${state.inv.onigiri}つ）`); } } }, ...(state.surveyed['f:chaya'] ? [] : [{ label: 'なぜここで茶屋を開いたのか尋ねる', fn: () => this.survey('f:chaya') }]), { label: '礼を言って立つ' }] }); }
  shop(d, at) { const S = SHOPS[d.shop]; if (!S) return; const h = this.env.time; if (h < 5.5 || h > 19.5) { ui.toast('戸が閉まっている。朝になれば開く'); return; } const goods = LORE.PLACE_LORE[this.place?.id]?.goods || []; const eat = ['meshi', 'udon', 'mochi', 'mikan'].includes(d.shop); const o = []; if (at) { if (EATERY[d.shop]) o.push({ label: '品書きを見て頼む', fn: () => setTimeout(() => this.order(this.shops.cur.stock), 60) }); if (at.tip) o.push({ label: 'ここの品は、よそとどう違うのか尋ねる', fn: () => setTimeout(() => ui.dialogue({ name: at.name, role: this.place?.name || '', text: at.tip, options: [{ label: 'なるほど' }] }), 60) }); }
    if (eat) o.push({ label: '食べる物を買う（十六文）', fn: () => { if (this.pay(16)) { state.inv.onigiri++; ui.toast(`包みを受け取った（食べ物 ${state.inv.onigiri}つ）`); } } }); else { const g = S[1][0], c = PRICE[g] || 40; o.push({ label: `${S[0]}を土産に求める（${c}文）`, fn: () => { if (this.pay(c)) { state.rep += 0.5; state.inv[d.shop] = (state.inv[d.shop] || 0) + 1; ui.toast('荷に加えた。遠い町の問屋なら、もとより高く引き取る'); (state.bought || (state.bought = {}))[d.shop] = [this.player.pos.x, this.player.pos.z, c]; } } }); }
    for (const k in state.bought || {}) { const b = state.bought[k]; if (!state.inv[k]) continue; const far = Math.hypot(b[0] - this.player.pos.x, b[1] - this.player.pos.z); if (far < 700) continue; const pr = Math.round(b[2] * Math.min(2.6, 1.15 + far / 4200)); o.push({ label: `${SHOPS[k][0]}を売る（${pr}文）`, fn: () => { state.inv[k]--; addMoney(pr); audio.ui('coin'); } }); if (o.length > 5) break; }
    o.push({ label: '見るだけにする' }); ui.dialogue({ name: at ? at.name : `${S[0]}屋`, role: this.place?.name || '', text: goods.length ? `いらっしゃいませ。この辺りの名物は、${goods.slice(0, 3).join('、')}でございます。` : 'いらっしゃいませ。ゆっくりご覧なされ。', options: o }); }
  ferry(d) { if (d.river !== '宮川' && !this.pay(8)) return; this.pass(0.3, () => { this.player.place(d.to.x, d.to.z, Math.atan2(d.to.x - this.player.pos.x, d.to.z - this.player.pos.z)); this.sites.update(d.to.x, d.to.z, true); audio.splash(d.to.x, 0, d.to.z, 0.6); this.survey('f:ferry', true); }); }
  // ── 人と話す
  talk(n) {
    if (n.person && CASES.isCasePerson(n.person)) { n.talkT = 6; n.talkD = 6; audio.voice('talk', n.x, n.y + 1.5, n.z); CASES.talk(n.person); return; }
    const qs = LORE.QUESTS.filter((q) => (n.questId ? q.id === n.questId : false)); const q = qs[0]; if (q && !state.quests[q.id]) { ui.dialogue({ name: n.name, role: q.giver, text: `${this.npcs.talk(n).text}\n\nところで書役どの、頼まれてはくれまいか。「${q.title}」。まずは、${q.steps[0].text}ことじゃ。`, options: [{ label: '引き受ける', fn: () => { state.quests[q.id] = { step: 0, done: false }; state.track = q.id; events.emit('quest', { id: q.id, step: 0 }); audio.ui('quest'); this.checkQuests(); save(); } }, { label: 'またの折に' }] }); return; }
    // 噂（事件の入口になるもの）は、最初の挨拶のあとに続けて語らせる
    const ru = this.gossip(); let first = !!ru; converse(n, first ? { ...ui, dialogue: (o) => { if (first) { first = false; o = { ...o, text: [].concat(o.text, ru) }; } ui.dialogue(o); } } : ui, this.npcs);
  }
  // 世間話のついでの噂。片づけた事件の評判か、近在でまだ引き受けていない事件
  gossip() {
    if (!this.place || Math.random() > 0.34) return null; const r = CASES.rumor(this.place.id, (a, b) => { const p = world.placeById[a], q = world.placeById[b]; return p && q ? Math.hypot(p.x - q.x, p.z - q.z) : 1e9; }); if (!r) return null; if (typeof r === 'string') return r;
    const p = world.placeById[r.c.place], h = r.c.cast[r.c.hook]; if (!state.heard[r.c.id]) { state.heard[r.c.id] = true; ui.toast(`事件帳に噂を書き留めた ― ${r.c.title}`, 'good'); } return `そういや、${p.id === this.place.id ? 'この里' : p.name}で妙な話を聞いたで。${r.c.blurb}　${h.name}いう人が、話を聞いてくれる者を探しとるそうな。`;
  }
  // 方位に出す事件の目当て。目印を付けた事件、無ければ本筋の次の章
  caseTarget() {
    const c = CASES.caseById[state.trackCase] || CASES.CASES.find((q) => q.chapter && ['open', 'ready'].includes(CASES.status(q))); if (!c) return null; const t = CASES.targetOf(c); if (!t) return null; const p = world.placeById[t.place]; if (!p) return null; let x = p.x, z = p.z; const here = Math.hypot(p.x - this.player.pos.x, p.z - this.player.pos.z) < p.R + 90;
    if (here) { if (t.clue && CASES.test(c, t.clue.if)) { const s = this.marks.clueSpot(c, t.clue); if (s) { x = s.x; z = s.z; } } else if (t.person) { const n = this.npcOf(t.person.id), s = n || this.marks.personSpot(CASES.whereabouts(t.person), t.person); if (s) { x = s.x; z = s.z; } } }
    return { x, z, label: here && t.person ? t.person.name : here && t.clue && x !== p.x ? t.clue.name : p.name, kind: 'case' };
  }
  // 段の場所に着き、そこの調べ書きを一つでも書けば進む
  checkQuests() { for (const q of LORE.QUESTS) { const s = state.quests[q.id]; if (!s || s.done) continue; while (s.step < q.steps.length) { const at = q.steps[s.step].at; if (!this.place || this.place.id !== at || !Object.keys(state.surveyed).some((k) => k.startsWith(`p:${at}:`))) break; s.step++; if (s.step >= q.steps.length) { s.done = true; addMoney(q.reward); state.rep += 3; events.emit('quest', { id: q.id, step: s.step, done: true }); audio.stinger('complete'); setTimeout(() => { if (!ui.isBlocking()) ui.showEntry({ title: q.title, kind: '調', sub: '書き上げた覚え書き', body: q.done }); }, 1800); } else events.emit('quest', { id: q.id, step: s.step }); if (q.steps[s.step]?.at === at) break; } } }
  targets() { const o = []; const ct = this.caseTarget(); if (ct) o.push(ct); for (const q of LORE.QUESTS) { const s = state.quests[q.id]; if (!s || s.done) continue; const p = world.placeById[q.steps[s.step]?.at]; if (p) o.push({ x: p.x, z: p.z, label: p.name, kind: 'quest' }); } if (this.place) for (const n of this.npcs.giversAt(this.place.id) || []) if (n && n.questId && !state.quests[n.questId]) o.push({ x: n.x, z: n.z, label: '頼みごと', kind: 'giver' }); for (const c of this.castHere()) { const q = CASES.caseById[c.case]; if (q.hook !== c.key || CASES.status(q) !== 'ready' || (ct && ct.label === c.name)) continue; const n = this.npcOf(c.id) || this.marks.personSpot(c, c); if (n) o.push({ x: n.x, z: n.z, label: '困りごと', kind: 'giver' }); } return o.slice(0, 5); }
  goto(id) { this.kago.abort(); const p = world.placeById[id]; let b = null, bd = 1e9; for (const r of world.routes) for (let i = 1; i < r.n - 1; i++) { const d = Math.hypot(r.p[i * 2] - p.x, r.p[i * 2 + 1] - p.z); if (d < bd) { bd = d; b = [r, i]; } } let x = p.x + 3, z = p.z + 3, yaw = 0; if (b && bd < p.R) { const [r, i] = b; const j = Math.max(1, i - 8); x = r.p[j * 2]; z = r.p[j * 2 + 1]; const f = Math.min(r.n - 1, j + 2), g = Math.max(0, j - 1); yaw = Math.atan2(r.p[f * 2] - r.p[g * 2], r.p[f * 2 + 1] - r.p[g * 2 + 1]); } this.sites.update(x, z, true); this.player.place(x, z, yaw); }
  travel(id) { const p = world.placeById[id]; const d = Math.hypot(p.x - this.player.pos.x, p.z - this.player.pos.z); let hr = Math.min(20, d / 500); const at = (this.env.time + hr) % 24; if (at >= 20 || at < 5) hr += (30.5 - at) % 24; // 夜に着くなら途中で宿をとり、朝に入る
    this.pass(hr, () => this.goto(id)); }
  // 名所へひと飛び。時は進めず、銭も要らない
  fly(id) { if (this.busy) return; if (this.props.carried) this.props.drop(); audio.whoosh(0.8); this.pass(0, () => { land(this, id); this.store(); }); }
  routeAt() { const p = this.player.pos; HF.sample(p.x, p.z); if (HF.S.roadD > 6) return null; return world.routes[HF.S.roadId] || null; }
  update(dt) {
    const p = this.player.pos; this.snow.update(dt, this.env.weather.snow || 0, this.env.dayLevel); this.marks.update(dt, p, () => this.lead || []); this.t -= dt; this.saveT += dt; if (this.later && (this.later.t -= dt) < 0 && !ui.isBlocking()) { const k = this.later.k; this.later = null; this.survey(k, true); }
    if (this.t <= 0) { this.t = 0.12; this.cur = ui.isBlocking() || this.busy ? null : this.find(); ui.prompt(this.cur ? this.cur.text : null); const pl = placeAt(p.x, p.z) || null; if (pl !== this.place) { this.place = pl; if (pl) { this.discover(pl); this.checkQuests(); } } this.route = this.routeAt(); this.player.routeNow = this.route; if (this.route?.pave) { let bi = 0, bd = 1e9; const r = this.route; for (let i = 0; i < r.n; i++) { const d = (r.p[i * 2] - p.x) ** 2 + (r.p[i * 2 + 1] - p.z) ** 2; if (d < bd) { bd = d; bi = i; } } this.player.pave = r.pave[bi]; } }
    if (this.env.isNight !== this.wasNight) { this.wasNight = this.env.isNight; audio.stinger(this.wasNight ? 'dusk' : 'dawn'); if (this.wasNight && !this.player.lantern && !this.kago.riding) ui.toast(input.device === 'touch' ? '日が落ちた。「提灯」で灯をともす' : `日が落ちた。${input.label('lantern')} で提灯をともす`); }
    if (this.saveT > 20 && !this.busy) { this.saveT = 0; this.store(); }
  }
  store(n = 0, shot = '') { const p = this.player.pos; state.pos = { x: p.x, z: p.z, yaw: this.player.yaw }; state.ride = this.kago.record(); state.time = this.env.time; state.day = this.env.day; state.month = this.env.month; return save({ place: this.place ? this.place.name : (this.route && this.route.name) || '', date: this.env.dateText(), clock: this.env.clockText(), shot }, n); }
}

// 雪。視点のまわりだけに降らせる
class Snowfall {
  constructor(scene) {
    const N = this.N = 1500; this.a = new Float32Array(N * 3); this.q = []; for (let i = 0; i < N; i++) this.q.push([Math.random() * 40, Math.random() * 20, Math.random() * 40, 0.8 + Math.random() * 0.9, Math.random() * 6.28]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.a, 3)); const cv = document.createElement('canvas'); cv.width = cv.height = 32; const c = cv.getContext('2d'), gr = c.createRadialGradient(16, 16, 1, 16, 16, 15); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, 32, 32);
    this.m = new THREE.PointsMaterial({ size: 0.075, map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, opacity: 0.85 }); this.p = new THREE.Points(g, this.m); this.p.frustumCulled = false; this.p.renderOrder = 6; this.p.visible = false; scene.add(this.p); this.T = 0;
  }
  update(dt, amt, day) {
    this.p.visible = amt > 0.05; if (!this.p.visible) return; this.T += dt; const c = Snowfall.eye, A = this.a, w = (v, o, L) => o + ((((v - o + L / 2) % L) + L) % L) - L / 2; if (!c) return;
    for (let i = 0; i < this.N; i++) { const f = this.q[i]; f[1] -= f[3] * dt; f[0] += dt * 0.35; const o = i * 3; A[o] = w(f[0] + Math.sin(this.T * 0.9 + f[4]) * 0.4, c.x, 40); A[o + 1] = w(f[1], c.y + 4, 20); A[o + 2] = w(f[2] + Math.cos(this.T * 0.7 + f[4]) * 0.4, c.z, 40); }
    this.p.geometry.attributes.position.needsUpdate = true; this.p.geometry.setDrawRange(0, Math.floor(this.N * amt)); this.m.color.setScalar(0.25 + day * 0.75);
  }
}
