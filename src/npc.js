// 暮らしと往来。集落の住人は時刻に合わせて家と仕事場を行き来し、街道には旅人が歩く。
import * as THREE from '../lib/three.module.min.js';
import * as HF from './heightfield.js';
import { routePoint } from './world.js';
import { resolveCircle, platformY } from './collide.js';
import { events, state } from './state.js';
import { audio } from './audio.js';
import * as LORE from './lore.js';
import { Crowd } from './people.js';
import * as LV from './lives.js';

// 事件の人物（cases.js）は、あれば使う。無くても町は動く
let CASES = null, ANCHOR = null; import('./cases_world.js').then((m) => { ANCHOR = m.anchor; }).catch(() => {}); import('./cases.js').then((m) => { CASES = m; LV.initLives({ cases: m }); }).catch(() => {});

// 身分 → 見た目(kind)・呼び名・台詞の引き先(TALK のキー)・声
const R = (kind, label, talk, voice = 'm', female = false) => ({ kind, label, talk, voice, female });
const ROLES = {
  farmer: R('farmer', '百姓', 'farmer'), farmwife: R('woman', '百姓の女房', 'farmer', 'f', true), townsman: R('townsman', '町の者', 'merchant'), merchant: R('merchant', '店の主', 'merchant'),
  woman: R('woman', '町の女', 'woman', 'f', true), child: R('child', '子ども', 'child', 'child'), oldman: R('oldman', '隠居', 'oldman', 'old'), innkeeper: R('innkeeper', '旅籠の女将', 'innkeeper', 'f', true),
  chaya: R('chaya', '茶屋の女', 'chaya', 'f', true), monk: R('monk', '僧', 'monk', 'monk'), kannushi: R('kannushi', '神職', 'kannushi'), yamabushi: R('yamabushi', '山伏', 'yamabushi'),
  samurai: R('samurai', '藩士', 'samurai'), pilgrim: R('pilgrim', '熊野詣の道者', 'pilgrim'), junrei: R('junrei', '西国巡礼', 'junrei'), okage: R('okage', 'おかげ参りの者', 'okage'),
  fisher: R('fisher', '漁師', 'fisher'), ama: R('ama', '海女', 'ama', 'f', true), kujira: R('kujira', '鯨方の羽指', 'kujira'), woodcutter: R('woodcutter', '杣人', 'woodcutter'),
  ikadashi: R('ikadashi', '筏師', 'ikadashi'), sumiyaki: R('sumiyaki', '炭焼き', 'sumiyaki'), hikyaku: R('hikyaku', '飛脚', 'hikyaku'), mago: R('mago', '馬子', 'mago'),
  onshi: R('onshi', '御師の手代', 'onshi'), komuso: R('komuso', '虚無僧', 'komuso'), ferry: R('ferry', '渡し守', 'ikadashi'), doctor: R('doctor', '医者', 'oldman', 'old'),
  shoyu: R('farmer', '蔵人', 'merchant'), peddler: R('peddler', '行商', 'merchant'), sankei: R('townsman', '参詣の者', 'pilgrim'), sankeiw: R('woman', '参詣の女', 'pilgrim', 'f', true),
};
const NAME_M = ['権兵衛', '太助', '与作', '喜八', '弥七', '清吉', '伝蔵', '佐平', '茂吉', '久蔵', '藤助', '長次', '源太', '平六', '卯之助', '半兵衛', '安兵衛', '甚五郎', '惣七', '文吉', '留吉', '八十吉', '嘉兵衛', '市松', '常七', '亀吉', '寅松', '彦三', '庄助', '利右衛門'];
const NAME_F = ['おたね', 'おきく', 'おはな', 'おみつ', 'おしげ', 'おとよ', 'おふじ', 'おかね', 'おさと', 'おりん', 'おまつ', 'おこう', 'おなみ', 'おせん', 'おいと', 'おすえ', 'おたみ', 'およし', 'おつる', 'おくま'];
const NAME_M2 = ['伊兵衛', '市助', '宇八', '嘉平', '勘太', '吉右衛門', '九助', '源七', '幸吉', '佐吉', '治兵衛', '新助', '清六', '惣八', '多吉', '忠蔵', '長八', '伝次', '藤吉', '徳松', '仁助', '半七', '平吉', '孫兵衛', '茂七', '弥助', '与三郎', '利八', '六兵衛', '和助'];
const NAME_F2 = ['おあき', 'おいし', 'おうた', 'おえい', 'おかつ', 'おきぬ', 'おくら', 'おこと', 'おさい', 'おしな', 'おすみ', 'おそで', 'おたか', 'おちよ', 'おつね', 'おとめ', 'おなか', 'おのぶ', 'おはつ', 'おひさ', 'おふで', 'おみね', 'おむめ', 'おもと', 'およね', 'おらく', 'おりせ', 'おれん', 'おわか', 'おゆう'];
const NAME_C2 = ['寅', '亀吉', '辰坊', '市松', '与太', '留吉', '太助', '金太'], NAME_CF = ['お春', 'お千代', 'おあや', 'おとら', 'お花', 'おさよ', 'おまき', 'おつゆ'];
const NAME_MONK = ['良寛坊', '覚順', '智海', '円了', '快山', '宥全', '慈雲', '道円', '了然', '真澄'];
const NAME_SAM = ['岡野', '三浦', '水野', '久野', '安藤', '渡辺', '加納', '小出', '伊達', '村上'];
const NAME_C = ['松', '竹', '梅吉', '千代', '三吉', 'お春', '捨吉', '小六'];
const EXCL = { m: ['おおっ！', '何事や！', 'あれまあ…', 'なんちゅうことを！'], f: ['きゃっ！', 'まあ、えらいこと！', 'あれ、もったいない…'], child: ['わあっ！', '逃げろー！', 'おっかあー！'], old: ['やれやれ、近ごろの若い者は…', 'おお、怖や怖や。'], monk: ['南無…', '乱暴はいけませぬぞ。'] };
const CALL = {
  innkeeper: ['お泊まりなさいませ。', '足をお洗いなされ、湯も沸いとります。', '日が暮れますで、お泊まりを。'], chaya: ['お休みなされ、茶が入っとります。', '名物、食べていきなされ。'], merchant: ['いらっしゃい。見ていっとくれ。', '安うしときますで。', '見るだけやったら、ただや。', 'ええのが入ってまっせ。', 'そこの旅のお方、草臥れた顔してまんな。', '残りわずか。……昨日からやけど。'],
  okage: ['おかげでさ、するりとな、抜けたとさ！', '抜けたとさ、抜けたとさ！', 'お伊勢さんへ、お伊勢さんへ！'], pilgrim: ['南無大師遍照金剛…', 'ようお参り。'], junrei: ['ようお参り。'], child: ['旅のおっちゃんや！', 'あっち行こ！', '十数えたら探すでー！', '帳面、見せてー！'], hikyaku: ['えっさ、ほいさ！'], mago: ['はいはい、どうどう。'], farmer: ['ええ日和やのう。', 'さあ、もうひと畝。', '腰が、空を向かんわ。', '今年の稲は、行儀がええ。'], woman: ['ええお日和で。', '洗濯もん、よう乾くわ。', '晩は何にしよ。芋か、芋か。', 'あの子、どこまで行ったんやろ。'],
};
const BELL = ['ええ音や…', '鐘が鳴ったのう。', '（手を合わせる）'];
const OKAGE_RT = { isehonkaido: 1, sangu: 1, 'wakayama-kaido': 1, 'futami-michi': 1, nakakaido: 0.5, 'matsuyama-michi': 0.6, iseji: 0.35, yamato: 0.3, 'shima-michi': 0.3 };
const KUMANO_RT = { kiiji: 1, nakahechi: 1, ohechi: 1, kohechi: 1, iseji: 1, akagi: 1, dainichi: 1, kumotori: 1, 'nachi-michi': 1, koyazaka: 1, hongudo: 1, 'kumanokaido-w': 1, 'yuzaki-michi': 0.4 };
const KOYA_RT = { choishi: 1, fudozaka: 1, 'jison-michi': 1, 'amano-michi': 1, 'arida-koya': 1, kohechi: 0.5 };
const SHUGEN_RT = { okugake: 1, 'zenki-michi': 1, 'dorogawa-michi': 1, 'yoshino-michi': 0.5 };
const NPOP = [0, 8, 16, 28, 40];
const ROLE_OF = { giver: 'merchant' }; // 見た目の種類 → 役
const NOWAY = new Set(['sit', 'eat', 'sleep']);
const DOING = new Set(['idle', 'sit', 'eat', 'pray', 'work', 'tend', 'squat', 'sweep', 'shop', 'tout', 'talk', 'wave', 'play', 'sleep']);
const mulb = (seed) => () => { let a = seed = (seed + 0x6D2B79F5) | 0; a = Math.imul(a ^ (a >>> 15), 1 | a); a = (a + Math.imul(a ^ (a >>> 7), 61 | a)) ^ a; return ((a ^ (a >>> 14)) >>> 0) / 4294967296; };
const angd = (a) => { while (a > Math.PI) a -= 6.2832; while (a < -Math.PI) a += 6.2832; return a; };
const pick = (a, r) => a[Math.floor(r() * a.length) % a.length];
const _v = new THREE.Vector3(); const _rp = { x: 0, y: 0, z: 0, dx: 0, dz: 1, i: 0 }; const _pose = { x: 0, y: 0, z: 0, yaw: 0, kind: '', color: 0, anim: 'idle', t: 0, scale: 1, seat: 0, age: 30, sex: 'm', variant: 0, talk: false, look: 0 };

export class Npcs {
  constructor(scene, env, world) {
    this.env = env; this.world = world; this.crowd = new Crowd(scene, 220); this.list = []; this.bySite = new Map(); this.givers = new Map();
    this.nextId = 1; this.frame = 0; this.seed = 12345; this.px = 0; this.pz = 0; this.py = 0; this.travN = 0; this.spawnT = 0; this.candT = 0; this.cands = []; this.chatT = 4; this.travInit = false; this.sayT = 0; this.low = new Map(); this.sites = new Map(); this.chats = []; this.socT = 1; this.castT = 0; LV.initLives({ env });
    this.r = () => { let a = this.seed = (this.seed + 0x6D2B79F5) | 0; a = Math.imul(a ^ (a >>> 15), 1 | a); a = (a + Math.imul(a ^ (a >>> 7), 61 | a)) ^ a; return ((a ^ (a >>> 14)) >>> 0) / 4294967296; };
  }
  get count() { return this.list.length; }

  // 名・背格好・歩みは鍵（o.key）だけで決まる。いつ会うても同じ人になる
  _mk(role, x, z, o = {}) {
    const R0 = ROLES[role] || ROLES.townsman, P = o.person || null, key = o.key || 'x' + this.nextId, hk = LV.hash(key), r = mulb(hk); const cf = role === 'child' && r() < 0.5, fem = P ? P.sex === 'f' : R0.female || cf;
    let name = o.name || (P && P.name); if (!name) { const L = role === 'monk' || role === 'yamabushi' || role === 'komuso' ? NAME_MONK : role === 'child' ? (cf ? NAME_CF : [...NAME_C.filter((q) => q[0] !== 'お'), ...NAME_C2]) : fem ? [...NAME_F, ...NAME_F2] : [...NAME_M, ...NAME_M2]; let i = Math.floor(r() * L.length); if (role === 'samurai') name = pick(NAME_SAM, r) + pick(['十蔵', '主馬', '源之進', '左門', '新八'], r); else { for (let k = 0; k < L.length && o.used && o.used.has(L[i]); k++) i = (i + 1) % L.length; name = L[i]; } } if (o.used) o.used.add(name);
    const age = P ? P.age : 0; const n = { id: this.nextId++, key, ord: o.ord || 0, person: P, fem, name, role, kind: o.kind || R0.kind, roleLabel: o.label || (cf ? '女の子' : R0.label), talkKey: R0.talk, voice: P ? (age < 14 ? 'child' : fem ? 'f' : R0.voice === 'monk' ? 'monk' : age > 58 ? 'old' : 'm') : cf ? 'child' : R0.voice, x, y: 0, z, yaw: o.yaw || 0, placeId: o.placeId || null, siteId: o.siteId || null,
      hx: o.hx ?? x, hz: o.hz ?? z, wx: o.wx ?? x, wz: o.wz ?? z, wyaw: o.wyaw ?? (o.yaw || 0), wanim: o.wanim || 'idle', wy: o.wy, seat: o.seat || 0, fixed: !!o.fixed, wander: !!o.wander, spots: o.spots || null, out0: o.out0 || [0, -1],
      t0: (o.t0 ?? 5.9) + (r() - 0.5) * 0.9, t1: (o.t1 ?? 18) + (r() - 0.5) * 0.9, outdoor: !!o.outdoor, st: 'in', goal: 'work', tx: x, tz: z, dwell: 0, anim: 'idle', t: r() * 6, speed: (o.speed || 1.15) * (0.85 + r() * 0.3), color: P && P.color != null ? P.color : Math.floor(r() * 8), scale: P ? 1 : 0.96 + r() * 0.08, variant: P && P.variant != null ? P.variant : hk % 100000, age: 0, sex: fem ? 'f' : 'm',
      idx: -1, hidden: true, acc: 0, stuck: 0, side: r() < 0.5 ? 1 : -1, talkT: 0, talkD: 0, mood: null, moodT: 0, fx: 0, fz: 0, questId: o.questId || null, trav: false, look: 0, chat: null, cool: 1 + r() * 9, fresh: true };
    n.y = HF.heightAt(x, z); this.list.push(n); return n;
  }

  // ───────────── 集落の住人
  addSite(site) {
    const d = site.data; if (!d || this.bySite.has(site.id)) return; const mine = []; this.bySite.set(site.id, mine);
    const place = site.place || null, pid = place ? place.id : null, r = mulb(LV.hash('site:' + site.id)); const folk = pid ? LV.peopleAt(pid) : []; const used = new Set(folk.map((q) => q.name)); if (CASES && pid) for (const q of CASES.CASE_PEOPLE) if (q.place === pid) used.add(q.name); let ord = 0; const ords = {}, nth = (role) => { const g = LV.roleGroup(role); return (ords[g] = (ords[g] ?? -1) + 1); }; const pois = d.pois || [];
    const W = (p, lx, lz) => [p.x + lx * Math.cos(p.rot) + lz * Math.sin(p.rot), p.z - lx * Math.sin(p.rot) + lz * Math.cos(p.rot)];
    const of = (k) => pois.filter((p) => p.kind === k); const doors = of('door'), shops = of('shop'), inns = of('inn'), chayas = of('chaya'), altars = of('altar'), wells = of('well'), benches = of('bench'), works = of('work'), fields = of('field'), ferries = of('ferry');
    const home = (x, z) => { let b = null, bd = 1e9; for (const p of doors) { const dd = (p.x - x) ** 2 + (p.z - z) ** 2 + r() * 60; if (dd < bd) { bd = dd; b = p; } } return b ? { hx: b.x, hz: b.z } : { hx: x, hz: z }; };
    const add = (role, x, z, o) => { const c = o.wanim === 'sit' || o.wy != null ? [x, z] : this._clear(site.id, x, z, o.rot); const n = this._mk(role, c[0], c[1], { placeId: pid, siteId: site.id, key: `s:${site.id}:${ord++}`, ord: nth(role), used, ...o }); mine.push(n); return n; };
    // 床几と店先の台。立つ場所にはしない。床几には席を三つ数える
    this.low.set(site.id, [...benches, ...shops].map((p) => [p.x, p.z])); const S = { site, pois, W, of, doors, benches, slots: [], eaves: [], mine }; for (const p of doors) for (const sx of [0.95, -0.95]) { const w = W(p, sx, 0.35), c = this._clear(site.id, w[0], w[1], p.rot); if ((c[0] - w[0]) ** 2 + (c[1] - w[1]) ** 2 < 1.5) S.eaves.push([c[0], c[1], p.rot + Math.PI]); } this.sites.set(site.id, S);
    for (const p of benches) for (const lx of [0, 0.52, -0.52]) { const [x, z] = W(p, lx, 0.52); S.slots.push({ x, z, yaw: p.rot + Math.PI, by: null }); }
    let budget = place ? NPOP[place.s] || 10 : 6;
    // 頼みごとの主
    if (place) for (const q of LORE.QUESTS || []) if (q.place === pid) {
      const sv = pois.find((p) => p.kind === 'survey' && p.data && p.data.key === `p:${pid}:0`) || shops[0] || pois[0]; if (!sv) continue; const k = this.givers.get(pid) ? this.givers.get(pid).length : 0;
      const g = q.giver || ''; const kind = /僧/.test(g) ? 'monk' : /神職|社家/.test(g) ? 'kannushi' : /役人|手代/.test(g) ? 'samurai' : /筏/.test(g) ? 'ikadashi' : /鯨/.test(g) ? 'kujira' : 'giver';
      const n = add(kind === 'giver' ? 'merchant' : kind, sv.x + 1.6 + k * 1.3, sv.z + 1.2, { kind, label: g, fixed: true, t0: 5.2, t1: 21.5, questId: q.id, wanim: 'idle' }); n.t0 = 5.2; n.t1 = 21.5; 
      if (!this.givers.has(pid)) this.givers.set(pid, []); this.givers.get(pid).push(n);
    }
    // 店・旅籠・茶屋
    for (const p of inns) { const [x, z] = W(p, 1.4, 0.4); add('innkeeper', x, z, { ...home(x, z), hx: p.x, hz: p.z + 0.01, wyaw: p.rot + Math.PI, wanim: 'tout', t0: 6, t1: 21.2, label: `${p.data?.name || '旅籠'}の女将` }); budget--; }
    shops.forEach((p, i) => { if (budget <= 2 && i > 2) return; const [x, z] = W(p, 1.7, 1.0); const fem = r() < 0.3; add(fem ? 'woman' : 'merchant', x, z, { hx: p.x, hz: p.z + 0.9, wyaw: p.rot + Math.PI, wanim: 'shop', t0: 6.3, t1: 18.6, label: `${p.data?.text || '店'}屋の${fem ? 'おかみ' : '主'}`.replace('問屋屋', '問屋').replace('めし屋', '飯屋') }); budget--; });
    for (const p of chayas) { const [x, z] = W(p, 1.6, 0.9); const n = add('chaya', x, z, { wyaw: p.rot + Math.PI, wanim: 'tend', t0: 6, t1: 18.4, fixed: !place }); n.talkKey = 'chaya'; budget--; }
    // 床几の客（旅人が腰を掛ける）
    benches.forEach((p, i) => { if (r() < 0.5) return; const role = pick(['pilgrim', 'merchant', 'oldman', 'okage', 'farmer', 'junrei'], r), sl = S.slots[i * 3]; const n = add(role, sl.x, sl.z, { fixed: true, wyaw: sl.yaw, wanim: r() < 0.3 ? 'eat' : 'sit', seat: 0.48, t0: 8 + r() * 3, t1: 15 + r() * 2.5 }); sl.by = n; n.t0 = 7.5 + r() * 4; n.t1 = n.t0 + 2 + r() * 5; });
    // 社寺
    for (const p of altars) { const temple = p.data?.kind === 'temple'; const [x, z] = W(p, 3.2, 0.6); add(temple ? 'monk' : 'kannushi', x, z, { ...home(x, z), wyaw: p.rot + Math.PI - 0.5, wanim: 'idle', t0: 5.2, t1: 18, fixed: doors.length === 0 });
      const nw = place && place.s >= 3 ? 2 : 1; for (let k = 0; k < nw; k++) { const [wx, wz] = W(p, (k - 0.5) * 1.1, 0.1 - k * 0.2); const role = pick(temple ? ['sankei', 'sankeiw', 'junrei', 'oldman'] : ['sankei', 'sankeiw', 'pilgrim', 'okage'], r); const n = add(role, wx, wz, { fixed: true, wyaw: p.rot, wanim: 'pray' }); n.t0 = 6.5 + r() * 6; n.t1 = n.t0 + 1.5 + r() * 4; } budget -= 1; }
    // 仕事場
    const JOB = { farm: ['farmer', 'work', true], fisher: ['fisher', 'squat', true], ama: ['ama', 'tend', true], kujira: ['kujira', 'tend', true], shoyu: ['shoyu', 'tend', false], ikada: ['ikadashi', 'idle', true], ferry: ['ferry', 'idle', true], onshi: ['onshi', 'idle', false], doctor: ['doctor', 'idle', false] };
    let nf = 0; for (const p of works) { const j = JOB[p.data?.job]; if (!j) continue; if (j[0] === 'farmer' && (nf++ > 5 || r() < 0.35)) continue; if (j[0] === 'fisher' && r() < 0.4) continue; const [x, z] = W(p, (r() - 0.5) * 1.5, (r() - 0.5) * 1.0); add(j[0] === 'farmer' && r() < 0.35 ? 'farmwife' : j[0], x, z, { ...home(x, z), wyaw: r() * 6.28, wanim: j[1], outdoor: j[2], fixed: !place || j[0] === 'ikadashi', wy: j[0] === 'ikadashi' ? p.y - HF.heightAt(p.x, p.z) : undefined }); budget--; }
    for (const p of fields) { if (r() < 0.3) continue; add(r() < 0.3 ? 'farmwife' : 'farmer', p.x, p.z, { ...home(p.x, p.z), wyaw: r() * 6.28, wanim: 'work', outdoor: true, t0: 5.6, t1: 17.6 }); budget--; }
    for (const p of wells) { if (r() < 0.25) continue; const [x, z] = W(p, 1.1, -0.9); add('woman', x, z, { ...home(x, z), wyaw: p.rot + 2.4, wanim: 'tend', t0: 6, t1: 9.5, outdoor: true }); budget--; }
    // 町をぶらつく人びと
    if (place && doors.length) {
      const spots = [...shops, ...wells, ...altars, ...of('survey'), ...inns].map((p) => [p.x + (r() - 0.5) * 2, p.z + (r() - 0.5) * 2]); if (spots.length < 2) for (const p of doors) spots.push([p.x + (r() - 0.5) * 3, p.z - 1 + (r() - 0.5) * 3]);
      const mix = place.t === 'castle' ? ['townsman', 'woman', 'samurai', 'child', 'oldman', 'townsman', 'samurai', 'peddler'] : place.t === 'port' ? ['fisher', 'woman', 'child', 'oldman', 'townsman'] : place.t === 'monzen' ? ['townsman', 'woman', 'sankei', 'sankeiw', 'child', 'monk', 'oldman'] : place.t === 'village' ? ['farmer', 'farmwife', 'child', 'oldman'] : ['townsman', 'woman', 'child', 'oldman', 'peddler', 'farmer'];
      for (let k = 0, nW = Math.max(3, budget - folk.length) + place.s * 2; k < nW; k++) { const dp = doors[Math.floor(r() * doors.length)]; const role = mix[Math.floor(r() * mix.length)]; add(role, dp.x, dp.z, { hx: dp.x, hz: dp.z, wander: true, spots, outdoor: true, t0: role === 'child' ? 7.5 : 6.2, t1: role === 'child' ? 17 : 18.6, speed: role === 'child' ? 1.7 : role === 'oldman' ? 0.75 : 1.1 }); }
    }
    // 名のある住人。一日の行き先は時刻ごとに決まる
    for (const q of folk) this._person(S, q, mine);
    // 渡し守（道ばたの渡し場）
    if (!place) for (const p of ferries) { if (works.some((w) => w.data?.job === 'ferry' && Math.hypot(w.x - p.x, w.z - p.z) < 12)) continue; add('ferry', p.x + 1.2, p.z + 0.8, { fixed: true, wanim: 'idle', t0: 5.5, t1: 18.8 }); }
    for (const n of mine) { n.x = n.hx; n.z = n.hz; n.y = HF.heightAt(n.x, n.z); }
  }
  removeSite(site) {
    const mine = this.bySite.get(site.id); if (!mine) return; this.bySite.delete(site.id);
    for (const n of mine) { if (n.idx >= 0) { this.crowd.free(n.idx); n.idx = -1; } n.dead = true; }
    this.list = this.list.filter((n) => !n.dead);
    this.low.delete(site.id); this.sites.delete(site.id); this.chats = this.chats.filter((c) => { if (!c.a.dead && !c.b.dead) return true; c.a.chat = c.b.chat = null; return false; });
    if (site.place) this.givers.delete(site.place.id);
  }
  // ───────────── 名のある人・事件の人
  _low(sid, x, z) { const l = this.low.get(sid); if (!l) return false; let near = false; for (const q of l) if ((q[0] - x) ** 2 + (q[1] - z) ** 2 < 7) { near = true; break; } if (!near) return false; const g = HF.heightAt(x, z), p = platformY(x, z, g + 0.1, 0.7); return p > g + 0.22 && p < g + 0.75; }
  _clear(sid, x, z, rot) { // 台の上と建物の中を避けた立ち位置
    const bad = (a, b) => this._low(sid, a, b) || this._low(sid, a + 0.28, b) || this._low(sid, a - 0.28, b) || this._low(sid, a, b + 0.28) || this._low(sid, a, b - 0.28);
    let bx = x, bz = z; if (bad(x, z)) { let done = false; const a0 = rot != null ? rot + Math.PI : 0; for (let d = 0.3; d < 3 && !done; d += 0.3) for (let k = 0; k < 12; k++) { const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5236, nx = x + Math.sin(a) * d, nz = z + Math.cos(a) * d; if (!bad(nx, nz)) { _v.set(nx, 0, nz); const g = HF.heightAt(nx, nz); if (resolveCircle(_v, 0.3, g + 0.35, g + 1.5)) continue; bx = nx; bz = nz; done = true; break; } } }
    else { _v.set(x, 0, z); const g = HF.heightAt(x, z); if (resolveCircle(_v, 0.32, g + 0.35, g + 1.5) && !bad(_v.x, _v.z)) { bx = _v.x; bz = _v.z; } }
    return [bx, bz];
  }
  _poi(S, kind, h) { const FB = { door: ['shop', 'inn', 'work'], shop: ['inn', 'door'], inn: ['shop', 'door'], chaya: ['bench', 'inn', 'shop'], altar: ['survey', 'well'], well: ['water', 'door'], work: ['shop', 'door'], field: ['work', 'door'], onsen: ['water', 'well'], ferry: ['work', 'door'], survey: ['altar', 'shop'], bench: ['chaya', 'shop'] }; for (const k of [kind, ...(FB[kind] || [])]) { const l = S.of(k); if (l.length) return l[h % l.length]; } return S.pois[h % Math.max(1, S.pois.length)] || null; }
  _person(S, p, mine, cast) {
    const h = LV.hash(p.id), pid = S.site.place ? S.site.place.id : null; let fam = p.id; if (!cast) for (const k in p.rel) if (LV.personById[k] && LV.personById[k].place === p.place && /亭主|女房|母|父|おとう|おっ母|娘|息子|姉|妹|兄|弟|孫|婿|嫁/.test(p.rel[k].split('：')[0]) && k < fam) fam = k;
    const door = S.doors.length ? S.doors[LV.hash(fam) % S.doors.length] : this._poi(S, 'survey', h); if (!door) return null;
    const role = ROLES[p.kind] ? p.kind : ROLE_OF[p.kind] || 'townsman'; const near = p.at && p.at.near; const n = this._mk(role, door.x, door.z, { key: p.id, person: p, kind: p.kind, label: p.job, placeId: pid, siteId: S.site.id, hx: door.x, hz: door.z, outdoor: true, speed: p.age < 14 ? 1.5 : p.age > 64 ? 0.8 : 1.15 });
    n.age = p.age; n.S = S; n.door = door; n.si = -1; if (cast) { n.cast = true; this._castAt(n); } else { n.sched = p.day; n.work = near === 'spot' ? null : this._poi(S, near || 'door', h >>> 3); n.spots = this._spots(S, h); } mine.push(n); return n;
  }
  _spots(S, h) { const o = [...S.of('shop'), ...S.of('well'), ...S.of('altar'), ...S.of('survey'), ...S.of('inn'), ...S.of('chaya'), ...S.doors].filter((q, i) => ((h >>> (i % 24)) & 3) < 2).slice(0, 9).map((q) => S.W(q, 0.4, -1.2)); return o.length > 1 ? o : S.pois.slice(0, 5).map((q) => [q.x + 1.5, q.z + 1.5]); }
  _castAt(n) { const p = n.person, S = n.S, a = p.at || {}; n.castKey = `${a.near}|${a.dx}|${a.dz}`; n.fixed = false; n.t0 = -1; n.t1 = 25; n.outdoor = false; n.wanim = 'idle';
    // 目印と同じ所に立たせる（game が castSpot を渡せばそれを、無ければ台本の読み方で）
    let q = this.castSpot && this.castSpot(p); const given = !!q; if (!q && ANCHOR) q = ANCHOR(S.site.place.id, a.near, a.dx, a.dz, S.pois); if (q) { const c = given ? [q.x, q.z] : this._clear(S.site.id, q.x, q.z); n.wx = c[0]; n.wz = c[1]; const o = S.of(a.near || 'x').sort((u, v) => (u.x - q.x) ** 2 + (u.z - q.z) ** 2 - (v.x - q.x) ** 2 - (v.z - q.z) ** 2)[0]; n.wyaw = o ? o.rot + Math.PI : Math.atan2(S.site.x - c[0], S.site.z - c[1]); return; }
    const poi = a.near && a.near !== 'spot' ? this._poi(S, a.near, 0) : S.of('survey')[0] || S.pois[0]; if (!poi) return; const w = S.W(poi, (a.dx || 0) || 1.2, (a.dz || 0)); const c = this._clear(S.site.id, w[0], w[1], poi.rot); n.wx = c[0]; n.wz = c[1]; n.wyaw = poi.rot + Math.PI;}
  // いまの刻の行き先を決める
  _plan(n, h) {
    const D = n.sched; let i = D.length - 1; for (let k = 0; k < D.length; k++) if (h >= D[k][0]) i = k; if (h < D[0][0]) i = D.length - 1; if (i === n.si) return; n.si = i; const S = n.S, sid = S.site.id, hk = LV.hash(n.key + i); let [, anim, wh] = D[i];
    if (n.slot) { n.slot.by = null; n.slot = null; } n.wander = false; n.seat = 0; n.visit = null; n.asleep = false; n.outdoor = wh === 'field' || wh === 'spot' || wh === 'well'; if (!DOING.has(anim)) anim = 'idle';
    if (anim === 'sleep') { n.asleep = true; if (n.st !== 'in') { n.st = 'go'; n.goal = 'home'; n.tx = n.hx; n.tz = n.hz; } return; }
    if (wh === 'visit') { const l = Object.keys(n.person.rel || {}).map((k) => S.mine.find((m) => m.person && m.person.id === k)).filter(Boolean); if (l.length) { n.visit = l[(this.env.day + hk) % l.length]; anim = 'idle'; } else wh = 'spot'; }
    let poi = null; if (wh === 'work') { poi = n.work; if (!poi) wh = 'spot'; } else if (wh === 'home' || wh === 'door') poi = n.door; else if (wh === 'bath') poi = S.of('onsen')[0] || n.door; else if (wh !== 'spot' && wh !== 'visit') poi = this._poi(S, wh, LV.hash(n.key + wh));
    if (wh === 'work' && poi && poi.kind === 'bench' && anim === 'idle') anim = 'sit'; if ((wh === 'bench' || (poi && poi.kind === 'bench')) && NOWAY.has(anim)) { const f = S.slots.filter((s) => !s.by || s.by.dead); if (f.length) { n.slot = f[hk % f.length]; n.slot.by = n; n.wx = n.slot.x; n.wz = n.slot.z; n.wyaw = n.slot.yaw; n.seat = 0.48; } }
    if (!n.slot) { if (wh === 'spot' || anim === 'play') { n.wander = true; anim = 'idle'; } else if (n.visit) { n.wx = n.visit.x; n.wz = n.visit.z; } else if (poi) { const sp = poi.kind === 'altar' ? [((hk % 5) - 2) * 0.7, -0.2 - (hk >>> 4) % 3 * 0.55] : poi.kind === 'shop' ? [1.7 - (hk % 2) * 0.6, 0.2] : poi.kind === 'well' ? [1.0, -0.8 + (hk % 3) * 0.7] : [((hk % 5) - 2) * 0.55, -0.3 - (hk >>> 4) % 3 * 0.4]; const w = S.W(poi, sp[0], sp[1]); const c = this._clear(sid, w[0], w[1], poi.rot); n.wx = c[0]; n.wz = c[1]; n.wyaw = anim === 'pray' || (anim === 'tend' && poi.kind === 'well') ? poi.rot : poi.kind === 'field' ? hk % 6 : poi.rot + Math.PI; } }
    n.wanim = anim; if (n.st !== 'in') this._go(n);
  }
  _go(n) { n.st = 'go'; this._next(n); }
  _castSync(h) {
    if (!CASES || !CASES.activeCast) return; for (const S of this.sites.values()) { if (!S.site.place) continue; let L; try { L = CASES.activeCast(S.site.place.id, h) || []; } catch (e) { continue; } const ids = new Set(L.map((p) => p.id));
      for (const p of L) { const n = S.mine.find((m) => m.cast && !m.dead && m.person.id === p.id); if (!n) { const q = this._person(S, p, S.mine, true); if (q) q.t = 1; } else { n.person = p; n.leave = false; const a = p.at || {}; if (n.castKey !== `${a.near}|${a.dx}|${a.dz}`) { this._castAt(n); if (n.st !== 'in') this._go(n); } } }
      for (const n of S.mine) if (n.cast && !ids.has(n.person.id) && n.talkT <= 0) { n.leave = true; if (n.hidden || n.d2 > 2500) { if (n.idx >= 0) { this.crowd.free(n.idx); n.idx = -1; } if (n.chat) this._endChat(n.chat); n.dead = true; this.castGone = true; } }
      if (this.castGone) { S.mine = S.mine.filter((n) => !n.dead); this.bySite.set(S.site.id, S.mine); } }
    if (this.castGone) { this.castGone = false; this.list = this.list.filter((n) => !n.dead); }
  }
  personAt(id) { return this.list.find((n) => n.person && n.person.id === id) || null; }
  giverAt(placeId) { const g = this.givers.get(placeId); return g && g.length ? g[0] : null; }
  giversAt(placeId) { return this.givers.get(placeId) || []; }

  // ───────────── 毎フレーム
  update(dt, player, env = this.env) {
    const pp = player.pos; this.px = pp.x; this.py = pp.y; this.pz = pp.z; this.frame++; this.sayT -= dt; if ((this.castT -= dt) <= 0) { this.castT = 1.5; this._castSync(env.time); }
    const h = env.time, rain = (env.weather?.rain || 0) > 0.3; const list = this.list; let removed = false;
    for (let i = 0; i < list.length; i++) {
      const n = list[i]; const dx = n.x - pp.x, dz = n.z - pp.z, d2 = dx * dx + dz * dz; n.d2 = d2;
      if (d2 > 22500 && ((this.frame + n.id) & 7)) { n.acc += dt; continue; }
      const step = Math.min(1.5, dt + n.acc); n.acc = 0;
      if (n.trav) { if (this._stepTrav(n, step, h, d2)) { removed = true; continue; } } else this._stepRes(n, step, h, rain, d2);
      // 描く・描かない
      const show = !n.hidden && d2 < 67600;
      if (show && n.idx < 0) n.idx = this.crowd.alloc(); else if (!show && n.idx >= 0) { this.crowd.free(n.idx); n.idx = -1; }
      if (n.idx >= 0) { _pose.x = n.x; _pose.y = n.y + (n.st === 'at' && n.wy && !n.mood ? n.wy : 0); if (!n.age) n.age = LV.lifeOf(n).age; const sitting = NOWAY.has(n.anim); this._look(n, step); _pose.seat = sitting ? n.seat : 0; _pose.age = n.age; _pose.sex = n.sex; _pose.variant = n.variant; _pose.talk = !!n.speaking; _pose.look = n.look; _pose.z = n.z; _pose.yaw = n.yaw; _pose.kind = n.kind; _pose.color = n.color; _pose.anim = n.anim; _pose.t = n.t; _pose.scale = n.scale; this.crowd.set(n.idx, _pose); }
    }
    if (removed) this.list = list.filter((n) => !n.dead);
    this._traffic(dt, h); this._social(dt, h, rain); this._chatter(dt, h);
    this.crowd.update();
  }
  _face(n, x, z, step) { const want = Math.atan2(x - n.x, z - n.z); let d = want - n.yaw; while (d > Math.PI) d -= 6.2832; while (d < -Math.PI) d += 6.2832; n.yaw += d * Math.min(1, step * 8); }
  _look(n, step) { let w = 0; const c = n.chat, tx = c ? (c.a === n ? c.b : c.a).x : this.px, tz = c ? (c.a === n ? c.b : c.a).z : this.pz; if (c || n.talkT > 0 || (n.d2 < 26 && n.anim !== 'pray' && n.anim !== 'work')) { const d = angd(Math.atan2(tx - n.x, tz - n.z) - n.yaw); if (Math.abs(d) < 1.9) w = Math.max(-1.05, Math.min(1.05, d)); } n.look += (w - n.look) * Math.min(1, step * 5); }
  _ground(n) { const g = HF.heightAt(n.x, n.z); const p = platformY(n.x, n.z, Math.max(g, n.y) + 0.1, 0.5); n.y = p > g && !(p < g + 0.75 && p > g + 0.22 && this._low(n.siteId, n.x, n.z)) ? p : g; }
  // 目標へ歩く。着いたら true
  _move(n, tx, tz, v, step) {
    let dx = tx - n.x, dz = tz - n.z; const d = Math.hypot(dx, dz); if (d < 0.4) return true; dx /= d; dz /= d;
    if (n.stuck > 0.25) { const k = n.side * Math.min(1.4, 0.6 + n.stuck * 0.4); const ox = dx; dx = dx - dz * k; dz = dz + ox * k; const l = Math.hypot(dx, dz); dx /= l; dz /= l; }
    const mv = Math.min(d, v * step); _v.set(n.x + dx * mv, 0, n.z + dz * mv); let hit = resolveCircle(_v, 0.3, n.y + 0.35, n.y + 1.5); if (n.siteId && this._low(n.siteId, _v.x, _v.z) && !this._low(n.siteId, n.x, n.z) && !(n.slot && d < 1.2)) { _v.x = n.x + (_v.x - n.x) * 0.1 - dz * mv * 0.5 * n.side; _v.z = n.z + (_v.z - n.z) * 0.1 + dx * mv * 0.5 * n.side; if (this._low(n.siteId, _v.x, _v.z)) { _v.x = n.x; _v.z = n.z; } hit = true; }
    // 主人公を避ける
    const ex = _v.x - this.px, ez = _v.z - this.pz, e2 = ex * ex + ez * ez; if (e2 < 0.5 && e2 > 1e-4 && Math.abs(n.y - this.py) < 1.5) { const e = Math.sqrt(e2); _v.x += ex / e * (0.71 - e) * 0.6 - dz * 0.02; _v.z += ez / e * (0.71 - e) * 0.6 + dx * 0.02; }
    const got = Math.hypot(_v.x - n.x, _v.z - n.z);
    if (hit && got < mv * 0.55) { n.stuck += step; if (n.stuck > 3.2) n.side = -n.side, n.stuck = 1.2, n.flip = (n.flip || 0) + 1; if ((n.flip || 0) > 3) { if (n.d2 > 900 || n.flip > 6) { n.x = tx; n.z = tz; n.flip = 0; n.stuck = 0; this._ground(n); return true; } } }
    else n.stuck = Math.max(0, n.stuck - step * 0.5);
    if (got > 1e-4) this._face(n, n.x + (_v.x - n.x) * 50, n.z + (_v.z - n.z) * 50, step * 0.8);
    n.x = _v.x; n.z = _v.z; this._ground(n); n.t += got * 4.7 / Math.max(0.7, n.scale * (n.kind === 'child' ? 0.66 : 1));
    return false;
  }
  _mood(n, step) { // 驚き・怒り・逃げ・話の最中
    if (n.moodT > 0) {
      n.moodT -= step; n.t += step * 4;
      if (n.mood === 'flee') { n.anim = 'run'; this._move(n, n.x + n.fx * 5, n.z + n.fz * 5, 3.4, step); n.t += step * 6; }
      else { n.anim = n.mood; this._face(n, n.fx, n.fz, step); }
      if (n.moodT <= 0) { n.mood = null; if (n.st === 'at' && !n.wander && !n.fixed) this._go(n); }
      return true;
    }
    const seated = n.st === 'at' && NOWAY.has(n.wanim);
    if (n.talkT > 0) { n.talkT -= step; if (n.d2 > 20) n.talkT = 0; n.t += step * 2.4; n.speaking = true; if (seated) { n.anim = 'sit'; return true; } this._face(n, this.px, this.pz, step); n.anim = n.talkT > n.talkD - 1.1 && n.role !== 'samurai' ? 'bow' : 'idle'; if (n.anim === 'bow') n.t = (n.talkD - n.talkT) * 2.9; return true; }
    n.speaking = false;
    if (n.chat) { const c = n.chat, o = c.a === n ? c.b : c.a; n.speaking = c.who === n; n.t += step * 1.8; if (c.kind === 'help' && c.a === n && c.i < 3) { n.anim = 'squat'; return true; } if (seated) { n.anim = 'sit'; return true; } this._face(n, o.x, o.z, step * 0.8); if (c.kind === 'bow' && c.a === n && c.age < 1.1) { n.anim = 'bow'; n.t = c.age * 2.9; } else n.anim = 'idle'; return true; }
    return false;
  }
  _stepRes(n, step, h, rain, d2) {
    if (n.sched) this._plan(n, h); if (n.cool > 0) n.cool -= step;
    const up = n.leave ? false : n.sched ? !n.asleep : h >= n.t0 && h < n.t1, wet = rain && n.outdoor;
    if (n.st === 'in') {
      if (!up || (wet && (n.id % 3 === 0 || !n.siteId))) { n.hidden = true; n.fresh = false; return; } n.hidden = false; n.mood = null; this._next(n);
      if (n.fixed || n.fresh) { n.x = n.tx; n.z = n.tz; this._ground(n); n.st = 'at'; n.yaw = n.wyaw; n.dwell = n.wander ? this.r() * 14 : 1e9; n.fresh = false; } else { n.x = n.hx; n.z = n.hz; this._ground(n); n.st = 'go'; } return;
    }
    if (this._mood(n, step)) return;
    if (n.st === 'go') {
      if (!up && n.goal !== 'home') { n.goal = 'home'; n.tx = n.hx; n.tz = n.hz; n.stuck = n.flip = 0; } else if (up && wet && n.goal === 'work') this._shelter(n);
      if (n.goal === 'help' && n.aid) { n.tx = n.aid.x; n.tz = n.aid.z; if (n.aid.dead || n.aid.hidden) { n.aid = null; this._next(n); } else if ((n.aid.x - n.x) ** 2 + (n.aid.z - n.z) ** 2 < 1.4) { const o = n.aid; n.aid = null; this._next(n); this._startChat(o, n, 'help'); return; } }
      else if (n.visit && n.goal === 'work') { const o = n.visit; if (o.hidden) { n.visit = null; n.wander = true; this._next(n); } else { n.tx = o.x; n.tz = o.z; if ((o.x - n.x) ** 2 + (o.z - n.z) ** 2 < 1.7) { n.st = 'at'; n.wx = n.x; n.wz = n.z; n.wyaw = Math.atan2(o.x - n.x, o.z - n.z); n.dwell = 1e9; n.cool = 0; if (d2 < 900) this._startChat(n, o); return; } } }
      else if (n.kid && n.kid.siteId === n.siteId && !n.kid.hidden) { n.tx = n.kid.x; n.tz = n.kid.z; if ((n.tx - n.x) ** 2 + (n.tz - n.z) ** 2 < 1.2) { const k = n.kid; n.kid = null; if (k.wander && !k.chat && !k.mood) { k.kid = null; k.st = 'go'; this._next(k); k.run = 6; } n.st = 'at'; n.dwell = 1 + this.r() * 2; return; } if ((n.chase -= step) < 0) n.kid = null; }
      else if (n.meet) { const o = n.meet; if (o.hidden || o.dead || (n.chase -= step) < 0) this._next(n); else { n.tx = o.x; n.tz = o.z; if ((o.x - n.x) ** 2 + (o.z - n.z) ** 2 < 2.2) { n.meet = null; n.st = 'at'; n.dwell = 3 + this.r() * 6; n.wyaw = Math.atan2(o.x - n.x, o.z - n.z); if (d2 < 1600) this._startChat(n, o, o.wanim === 'shop' ? 'buy' : undefined); return; } } }
      const fast = n.goal === 'help' || wet || n.kid || (n.run || 0) > 0; if (n.run > 0) n.run -= step; n.anim = fast ? 'run' : 'walk';
      if (this._move(n, n.tx, n.tz, fast ? Math.max(1.9, n.speed * 1.7) : n.speed, step)) {
        if (n.goal === 'home') { n.st = 'in'; n.hidden = true; } else { n.st = 'at'; n.run = 0; n.dwell = n.goal === 'eave' ? 1e9 : n.wander ? 4 + this.r() * 18 : 1e9; if (n.goal === 'eave') n.yaw = n.eyaw; else if (!n.wander) { n.yaw = n.wyaw; if (n.seat || n.wy != null) { n.x = n.wx; n.z = n.wz; this._ground(n); } } } }
      return;
    }
    // その場に居る
    if (!up) { if (n.fixed) { n.st = 'in'; n.hidden = true; } else { n.st = 'go'; n.goal = 'home'; n.tx = n.hx; n.tz = n.hz; n.stuck = n.flip = 0; } return; }
    if (n.goal === 'eave') { n.t += step * 1.4; n.anim = 'idle'; if (!wet) this._go(n); return; } if (wet) { n.st = 'go'; this._shelter(n); return; }
    if (n.visit) { const o = n.visit; if (o.hidden) { n.visit = null; n.wander = true; n.dwell = 1; } else if ((o.x - n.x) ** 2 + (o.z - n.z) ** 2 > 9) { this._go(n); return; } }
    n.t += step * (n.wanim === 'work' ? 2.6 : 1.6);
    if (n.wander) { n.anim = 'idle'; n.dwell -= step; if (n.dwell <= 0) this._go(n); return; }
    let a = n.wanim; const near = d2 < 20;
    if (a === 'tout') a = h > 15 && d2 < 200 ? 'wave' : 'idle'; else if (a === 'shop') a = near ? 'idle' : (Math.sin(n.t * 0.13 + n.id) > 0.3 ? 'tend' : 'idle'); else if (a === 'talk' || a === 'play') a = 'idle';
    if (near && (n.wanim === 'shop' || n.wanim === 'tout' || n.wanim === 'idle')) this._face(n, this.px, this.pz, step); else if (n.wanim !== 'work' && n.wanim !== 'squat') n.yaw += angd(n.wyaw - n.yaw) * Math.min(1, step * 3);
    n.anim = a;
  }
  _shelter(n) { const S = this.sites.get(n.siteId); let b = null, bd = 1600; if (S) for (let i = 0; i < S.eaves.length; i++) { const e = S.eaves[i], d = (e[0] - n.x) ** 2 + (e[1] - n.z) ** 2 + ((i * 7 + n.id) % 5) * 9; if (d < bd) { bd = d; b = e; } } n.stuck = n.flip = 0; if (!b) { n.goal = 'home'; n.tx = n.hx; n.tz = n.hz; return; } n.goal = 'eave'; n.tx = b[0]; n.tz = b[1]; n.eyaw = b[2]; }
  _next(n) {
    n.goal = 'work'; n.stuck = 0; n.flip = 0; n.kid = null; n.meet = null;
    if (n.wander && n.spots && n.spots.length) {
      if (n.age && n.age < 14 && this.r() < 0.6) { const S = this.sites.get(n.siteId); const l = S ? S.mine.filter((m) => m !== n && m.wander && m.age && m.age < 14 && !m.hidden && (m.x - n.x) ** 2 + (m.z - n.z) ** 2 < 900) : []; if (l.length) { n.kid = l[Math.floor(this.r() * l.length)]; n.chase = 12; n.tx = n.kid.x; n.tz = n.kid.z; return; } }
      if (n.d2 < 1600 && n.role !== 'samurai' && this.r() < 0.45) { // 顔見知りを見かけて、話しに寄る
        const S = this.sites.get(n.siteId); let b = null, bs = 1e9; if (S) for (const m of S.mine) { if (m === n || m.hidden || m.st !== 'at' || m.chat || m.mood || m.cool > 6 || m.role === 'samurai' || m.cast || !m.age || (m.age < 14) !== (n.age < 14) || m.anim === 'pray') continue; const d = Math.hypot(m.x - n.x, m.z - n.z); if (d > 32) continue; const k = d * (0.4 + this.r()) - (n.person && n.person.rel && m.person && n.person.rel[m.person.id] ? 60 : 0); if (k < bs) { bs = k; b = m; } }
        if (b) { n.meet = b; n.chase = 40; n.tx = b.x; n.tz = b.z; return; } }
      const s = n.spots[Math.floor(this.r() * n.spots.length)]; const c = this._clear(n.siteId, s[0] + (this.r() - 0.5) * 2.5, s[1] + (this.r() - 0.5) * 2.5); n.tx = c[0]; n.tz = c[1];
    } else { n.tx = n.wx; n.tz = n.wz; }
  }

  // ───────────── 人と人
  _startChat(a, b, kind) {
    if (!a || !b || a === b || a.chat || b.chat || a.talkT > 0 || b.talkT > 0 || a.mood || b.mood || a.hidden || b.hidden) return false;
    const c = { a, b, kind, lines: LV.chatLines(a, b, kind, this.r), i: 0, t: kind === 'bow' ? 1.1 : 0.7, age: 0, who: null }; a.chat = b.chat = c; this.chats.push(c); return true;
  }
  _endChat(c) { for (const n of [c.a, c.b]) { n.chat = null; n.speaking = false; n.cool = (c.kind === 'bow' ? 70 : 18) + this.r() * 35; if (n.wander && n.st === 'at') n.dwell = Math.min(n.dwell, 1 + this.r() * 3); } const i = this.chats.indexOf(c); if (i >= 0) this.chats.splice(i, 1); }
  _social(dt, h, rain) {
    for (let k = this.chats.length - 1; k >= 0; k--) { const c = this.chats[k], { a, b } = c; c.age += dt; if (a.dead || b.dead || a.hidden || b.hidden || a.mood || b.mood || a.talkT > 0 || b.talkT > 0 || a.d2 > 2500 || (a.x - b.x) ** 2 + (a.z - b.z) ** 2 > 40) { this._endChat(c); continue; } if ((c.t -= dt) > 0) continue; if (c.i >= c.lines.length) { this._endChat(c); continue; } const [w, tx] = c.lines[c.i++], n = w ? b : a; c.who = n; const ttl = 1.7 + tx.length * 0.09; if (n.d2 < 400 && n.idx >= 0) { this.say(n, tx, ttl); this.chatT = Math.max(this.chatT, 3); } c.t = ttl + 0.25; }
    this.socT -= dt; if (this.socT > 0) return; this.socT = 0.9; if (this.chats.length >= 4) return; const r = this.r;
    const L = this._cl || (this._cl = []); L.length = 0; for (const n of this.list) if (n.idx >= 0 && n.d2 < 1000 && !n.chat && !n.mood && !(n.talkT > 0) && !n.hidden && !n.cast && !n.kid && !n.aid) L.push(n);
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j]; const d = (a.x - b.x) ** 2 + (a.z - b.z) ** 2; if (d > 12 || Math.abs(a.y - b.y) > 1.2) continue;
      const sa = a.role === 'samurai', sb = b.role === 'samurai'; if (sa !== sb && !a.trav && !b.trav) { const lo = sa ? b : a, hi = sa ? a : b; if (lo.cool <= 0 && hi.cool <= 0 && !NOWAY.has(lo.anim) && r() < 0.3 && this._startChat(lo, hi, 'bow')) return; continue; }
      if (a.trav || b.trav || a.cool > 0 || b.cool > 0) continue; const ka = a.age < 14, kb = b.age < 14; if (ka !== kb) { const ad = ka ? b : a, ch = ka ? a : b; if (r() < 0.25 && this._startChat(ad, ch, 'scold')) { ch.cool = 60; return; } continue; }
      const seller = a.wanim === 'shop' ? a : b.wanim === 'shop' ? b : null, buyer = seller === a ? b : a; if (seller && buyer.wander && r() < 0.7) { if (this._startChat(buyer, seller, 'buy')) return; continue; }
      const kin = a.person && b.person && a.person.rel && a.person.rel[b.person.id]; if (d < 7 && r() < (kin ? 0.9 : 0.3) && this._startChat(a, b)) return;
    }
    if (!rain && h > 7 && h < 18 && r() < 0.012) { // つまずく人と、手を貸す人
      const f = L.find((n) => !n.trav && n.wander && n.st === 'go' && n.age > 45); if (f) { const o = L.find((n) => n !== f && !n.trav && n.siteId === f.siteId && n.age > 14 && !n.seat && n.role !== 'samurai' && (n.x - f.x) ** 2 + (n.z - f.z) ** 2 < 140); if (o) { f.mood = 'stagger'; f.moodT = 1.1; f.fx = f.x + Math.sin(f.yaw); f.fz = f.z + Math.cos(f.yaw); f.st = 'at'; f.dwell = 14; o.aid = f; o.st = 'go'; o.goal = 'help'; o.stuck = o.flip = 0; } } }
  }

  // ───────────── 街道の往来
  _stepTrav(n, step, h, d2) {
    const night = h < 4.6 || h > 19.6;
    if (d2 > (night ? 140 * 140 : 410 * 410)) { this._kill(n); return true; }
    if (this._mood(n, step)) { if (n.mood === 'flee') { n.mood = 'startle'; } return false; } if (n.cool > 0) n.cool -= step;
    const rt = n.route; n.s += n.dir * n.speed * step * (night ? 1.25 : 1);
    if (n.s <= 2 || n.s >= rt.cum[rt.n - 1] - 2) { if (d2 > 3600) { this._kill(n); return true; } n.dir = -n.dir; n.s = Math.max(3, Math.min(rt.cum[rt.n - 1] - 3, n.s)); }
    routePoint(rt, n.s, _rp); n.x = _rp.x - _rp.dz * n.off; n.z = _rp.z + _rp.dx * n.off;
    const ex = n.x - this.px, ez = n.z - this.pz, e2 = ex * ex + ez * ez; if (e2 < 0.6 && e2 > 1e-4) { const e = Math.sqrt(e2); n.x += ex / e * (0.78 - e); n.z += ez / e * (0.78 - e); n.off += (ex * -_rp.dz + ez * _rp.dx > 0 ? 1 : -1) * step * 0.8; }
    n.y = Math.abs(n.off) < rt.width * 0.5 + 0.1 ? _rp.y : Math.max(_rp.y - 0.3, HF.heightAt(n.x, n.z));
    const want = Math.atan2(_rp.dx * n.dir, _rp.dz * n.dir); let d = want - n.yaw; while (d > Math.PI) d -= 6.2832; while (d < -Math.PI) d += 6.2832; n.yaw += d * Math.min(1, step * 6);
    n.anim = n.role === 'hikyaku' ? 'run' : 'walk'; n.t += n.speed * step * (n.role === 'hikyaku' ? 3.2 : 4.7);
    return false;
  }
  _kill(n) { if (n.idx >= 0) { this.crowd.free(n.idx); n.idx = -1; } n.dead = true; if (n.trav) this.travN--; }
  _traffic(dt, h) {
    const day = h > 5.2 && h < 18.8; const cap = day ? (h < 6.5 || h > 17.5 ? 22 : 44) : 0;
    this.candT -= dt; if (this.candT <= 0) { this.candT = 3; this._cands(); }
    this.spawnT -= dt; if (this.spawnT > 0 || this.travN >= cap || !this.cands.length) return; this.spawnT = this.travInit ? 0.8 : 0.05;
    const r = this.r; const c = this.cands[Math.floor(r() * this.cands.length)]; const rt = c.rt; if (this.travInit && c.d < 110) return;
    if (this.travN > cap * 0.6 || (this.initT = (this.initT || 0) + 1) > 80) this.travInit = true;
    const id = rt.id; let role, group = 1; const q = r();
    if (q < (OKAGE_RT[id] || 0) * 0.6) { role = 'okage'; group = 2 + Math.floor(r() * 5); }
    else if (q < (KUMANO_RT[id] || 0) * 0.62) { role = r() < 0.3 ? 'junrei' : 'pilgrim'; group = 1 + Math.floor(r() * 3); }
    else if (q < (KOYA_RT[id] || 0) * 0.7) { role = pick(['monk', 'pilgrim', 'sankei', 'sankeiw', 'monk'], r); group = 1 + Math.floor(r() * 2); }
    else if (q < (SHUGEN_RT[id] || 0) * 0.8) { role = 'yamabushi'; group = 1 + Math.floor(r() * 3); }
    else if (rt.k === 'trail') role = pick(['woodcutter', 'sumiyaki', 'farmer', 'yamabushi', 'peddler', 'woodcutter'], r);
    else if (rt.k === 'kodo') role = pick(['farmer', 'peddler', 'pilgrim', 'woodcutter', 'mago', 'monk'], r);
    else role = pick(['merchant', 'peddler', 'hikyaku', 'mago', 'samurai', 'farmer', 'komuso', 'farmwife', 'peddler', 'townsman'], r);
    const dir = r() < 0.5 ? 1 : -1, sp = role === 'hikyaku' ? 3.3 : role === 'okage' ? 1.3 : 1.05 + r() * 0.35, side = (dir > 0 ? 1 : -1) * (rt.width * 0.22);
    for (let k = 0; k < group && this.travN < cap + 4; k++) {
      let q = Math.floor(r() * 97), key = ''; for (let g = 0; g < 97; g++) { key = `t:${id}:${role}:${q}`; if (!this.list.some((m) => m.key === key)) break; q = (q + 1) % 97; }
      const n = this._mk(role, 0, 0, { speed: 1, key, ord: q }); n.trav = true; n.route = rt; n.dir = dir; n.s = Math.max(3, Math.min(rt.cum[rt.n - 1] - 3, c.s - dir * k * (1.1 + r() * 0.8))); n.off = side + (r() - 0.5) * rt.width * 0.45; n.speed = sp * (group > 1 ? 1 : 0.9 + r() * 0.2); n.hidden = false; n.st = 'trav';
      routePoint(rt, n.s, _rp); n.x = _rp.x; n.z = _rp.z; n.y = _rp.y; n.yaw = Math.atan2(_rp.dx * dir, _rp.dz * dir); this.travN++;
    }
  }
  _cands() { // 主人公のまわりの街道の点を拾う（街道ほど人通りが多い）
    const c = this.cands; c.length = 0; const px = this.px, pz = this.pz;
    for (const rt of this.world.routes) { const w = rt.k === 'kaido' ? 3 : rt.k === 'kodo' ? 2 : 1; const p = rt.p;
      for (let i = 4; i < rt.n - 4; i += 8) { const dx = p[i * 2] - px; if (dx > 330 || dx < -330) continue; const dz = p[i * 2 + 1] - pz; const d = Math.hypot(dx, dz); if (d > 330 || d < 24) continue; for (let k = 0; k < w; k++) c.push({ rt, s: rt.cum[i], d }); } }
  }
  _chatter(dt, h) { // 通りすがりの声
    this.chatT -= dt; if (this.chatT > 0) return; this.chatT = 5 + this.r() * 6; let best = null, bd = 90;
    for (const n of this.list) { if (n.idx < 0 || n.d2 > bd || n.talkT > 0 || n.mood || n.chat) continue; if (this.r() < 0.5) { best = n; bd = n.d2; } }
    if (!best) return; const n = best; let k = n.role === 'woman' && n.wanim === 'shop' ? 'merchant' : n.role; if (k === 'innkeeper' && h < 14.5) return; const l = CALL[k] || (n.trav ? CALL[n.talkKey] : null); if (!l || this.r() < 0.35) return;
    this.say(n, pick(l, this.r), 3.2);
  }
  say(n, text, ttl = 3.5) { events.emit('say', { x: n.x, y: n.y + 1.75 * n.scale * (n.kind === 'child' ? 0.66 : 1), z: n.z, text, ttl, npc: n }); try { if (audio.ready !== false) audio.voice(n.mood === 'angry' ? 'angry' : n.voice, n.x, n.y + 1.4, n.z); } catch (e) { /* 音が無くても進む */ } }

  // ───────────── 主人公とのやりとり
  target(pos, dirx, dirz, reach = 2.4) {
    let best = null, bs = 1e9;
    for (const n of this.list) { if (n.idx < 0 || n.d2 > reach * reach || Math.abs(n.y - pos.y) > 2) continue; const dx = n.x - pos.x, dz = n.z - pos.z, d = Math.hypot(dx, dz); const dot = d > 0.01 ? (dx * dirx + dz * dirz) / d : 1; if (dot < 0.25 && d > 1.1) continue; const s = d - dot * 0.8 - (n.questId ? 0.5 : 0); if (s < bs) { bs = s; best = n; } }
    return best;
  }
  talk(n) { // 挨拶。顔と前の話を覚えている
    if (n.chat) this._endChat(n.chat); const text = LV.talkLine(n); n.talkD = 6; n.talkT = 6; if (n.mood !== 'angry') { n.mood = null; n.moodT = 0; }
    try { if (audio.ready !== false) audio.voice(n.voice, n.x, n.y + 1.4, n.z); } catch (e) { /* 無音でよい */ }
    return { name: n.name, role: n.roleLabel, text, npc: n };
  }
  topics(n) { return LV.topics(n); }
  tell(n, id) { return LV.tell(n, id, this); }
  lifeOf(n) { return LV.lifeOf(n); }
  // 物が壊れた・大きな音がした・鐘が鳴った
  react(ev) {
    const rad = ev.type === 'bell' ? 40 : 9 + (ev.loud || 0.5) * 16; if (ev.type === 'bell') LV.initLives({ bell: { t: (this.env.day || 0) * 24 + this.env.time } }); let witnesses = 0, owner = null, od = 15 * 15, said = 0; const r = this.r;
    for (const n of this.list) {
      if (n.hidden) continue; const dx = n.x - ev.x, dz = n.z - ev.z, d2 = dx * dx + dz * dz; if (d2 > rad * rad) continue; witnesses++;
      if (ev.type === 'bell') { if (n.trav || n.mood || n.talkT > 0 || NOWAY.has(n.anim)) continue; if (r() < 0.4) { n.mood = 'pray'; n.moodT = 3 + r() * 2; n.fx = ev.x; n.fz = ev.z; if (said++ < 1 && this.sayT <= 0) { this.say(n, pick(BELL, r), 3); this.sayT = 3; } } continue; }
      n.fx = ev.x; n.fz = ev.z;
      if (n.role === 'child' && !n.trav) { const d = Math.sqrt(d2) || 1; n.mood = 'flee'; n.moodT = 3.5; n.fx = dx / d; n.fz = dz / d; if (said++ < 2) this.say(n, pick(EXCL.child, r), 2.5); continue; }
      n.mood = 'startle'; n.moodT = 1.6 + r() * 1.6; n.talkT = 0;
      if (ev.type === 'break' && (ev.value || 0) > 0 && !n.trav && d2 < od && (n.wanim === 'shop' || n.wanim === 'tout' || n.wanim === 'tend' || n.role === 'chaya' || n.role === 'monk' || n.role === 'kannushi' || d2 < 36)) { od = d2; owner = n; }
      else if (said < 2 && r() < 0.5 && this.sayT <= 0) { said++; this.say(n, pick(EXCL[n.voice] || EXCL.m, r), 2.6); }
    }
    if (owner) { LV.trust(owner, -1); owner.mood = 'angry'; owner.moodT = 5; this.say(owner, pick(LORE.TALK?.angry || ['こら！何をする！'], r), 4.5); this.sayT = 2; } else if (said) this.sayT = 1.5;
    return { witnesses, owner };
  }
  // 杖が人に当たった
  strike(pos, dirx, dirz, reach = 1.6) {
    let best = null, bd = reach;
    for (const n of this.list) { if (n.idx < 0 || n.d2 > 9) continue; const dx = n.x - pos.x, dz = n.z - pos.z, d = Math.hypot(dx, dz); if (d > bd || Math.abs(n.y - pos.y) > 1.6) continue; if (d > 0.5 && (dx * dirx + dz * dirz) / d < 0.45) continue; bd = d; best = n; }
    if (!best) return null; const n = best, r = this.r; _v.set(n.x + dirx * 0.6, 0, n.z + dirz * 0.6); resolveCircle(_v, 0.3, n.y + 0.35, n.y + 1.5); if (!n.trav) { n.x = _v.x; n.z = _v.z; this._ground(n); }
    n.talkT = 0; n.struck = (n.struck || 0) + 1; LV.trust(n, -3); LV.met(n).flags.hit = 1;
    if (n.role === 'child' || n.voice === 'f' || n.voice === 'old') { n.mood = n.trav ? 'stagger' : 'flee'; n.moodT = 4; n.fx = n.trav ? pos.x : dirx; n.fz = n.trav ? pos.z : dirz; this.say(n, n.role === 'child' ? 'うわーん！' : pick(['ひっ、何をなさる！', 'あれ、乱暴な！', '痛たた…堪忍しとくれ。'], r), 3); }
    else { n.mood = n.struck > 1 ? 'angry' : 'stagger'; n.moodT = n.struck > 1 ? 5 : 1.2; n.fx = pos.x; n.fz = pos.z; this.say(n, pick(n.role === 'samurai' ? ['無礼者！', '御用の者とて、容赦せぬぞ。'] : n.role === 'monk' || n.role === 'yamabushi' ? ['喝！', '何の恨みあってのことか。'] : LORE.TALK?.angry || ['痛っ！何しよる！'], r), 3.5); }
    this.sayT = 2;
    for (const o of this.list) { if (o === n || o.hidden || o.mood) continue; const d2 = (o.x - n.x) ** 2 + (o.z - n.z) ** 2; if (d2 < 144) { o.mood = o.role === 'child' && !o.trav ? 'flee' : 'startle'; o.moodT = 2; const d = Math.sqrt(d2) || 1; o.fx = o.mood === 'flee' ? (o.x - n.x) / d : n.x; o.fz = o.mood === 'flee' ? (o.z - n.z) / d : n.z; } }
    return n;
  }
  // 主人公が人をすり抜けないよう押し出す
  resolve(pos, r = 0.32) {
    const R = r + 0.26;
    for (const n of this.list) { if (n.idx < 0 || n.d2 > 9) continue; const dx = pos.x - n.x, dz = pos.z - n.z, d2 = dx * dx + dz * dz; if (d2 >= R * R || d2 < 1e-6 || Math.abs(pos.y - n.y) > 1.5) continue; const d = Math.sqrt(d2); pos.x = n.x + dx / d * R; pos.z = n.z + dz / d * R; }
  }
}
