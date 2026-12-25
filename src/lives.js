// 人の一生と考え、話題、信頼、覚え。3D にも DOM にも触れない。
// lifeOf(npc) … その人の人生。topics/tell … 話題と語り。converse(n, ui, npcs) … 会話の画面を進める。
import { state, events } from './state.js';
import { world } from './world.js';
import * as LORE from './lore.js';
import * as G from './lives_gen.js';
import A from './lives_a.js';
import B from './lives_b.js';
import C from './lives_c.js';

// ───────── 名のある人びと
const DAY = {
  shop: [[5.6, 'sweep', 'work'], [6.4, 'shop', 'work'], [12, 'eat', 'bench'], [12.7, 'shop', 'work'], [16.3, 'talk', 'visit'], [16.9, 'shop', 'work'], [18.2, 'pray', 'altar'], [18.9, 'sit', 'bath'], [20, 'sleep', 'home']],
  inn: [[5, 'tend', 'well'], [6, 'tout', 'work'], [8.6, 'sweep', 'work'], [10.3, 'tend', 'well'], [11.3, 'talk', 'visit'], [12.4, 'eat', 'bench'], [13.2, 'tout', 'work'], [21.4, 'sleep', 'home']],
  farm: [[5.2, 'work', 'field'], [9.6, 'eat', 'field'], [10.1, 'work', 'field'], [12.2, 'eat', 'door'], [13.2, 'work', 'field'], [16.8, 'tend', 'well'], [17.6, 'talk', 'visit'], [18.6, 'sit', 'bath'], [19.6, 'sleep', 'home']],
  fish: [[4.4, 'tend', 'work'], [8.6, 'squat', 'work'], [11.6, 'eat', 'work'], [12.3, 'sleep', 'home'], [14.2, 'squat', 'work'], [16.4, 'talk', 'visit'], [17.4, 'sit', 'bath'], [18.8, 'sleep', 'home']],
  temple: [[4.6, 'sweep', 'altar'], [5.8, 'pray', 'altar'], [7, 'idle', 'work'], [11.6, 'eat', 'bench'], [12.4, 'idle', 'work'], [14.6, 'talk', 'visit'], [15.6, 'sweep', 'altar'], [17.2, 'pray', 'altar'], [18.6, 'idle', 'work'], [20, 'sleep', 'home']],
  old: [[5.8, 'pray', 'altar'], [6.9, 'idle', 'work'], [9, 'sit', 'bench'], [11.8, 'eat', 'door'], [13, 'talk', 'visit'], [14.6, 'idle', 'work'], [16.4, 'sit', 'bench'], [17.6, 'sit', 'bath'], [19.2, 'sleep', 'home']],
  house: [[5.4, 'tend', 'well'], [7.2, 'sweep', 'door'], [8.4, 'tend', 'work'], [10.4, 'idle', 'shop'], [11.4, 'eat', 'door'], [12.4, 'tend', 'work'], [15, 'talk', 'visit'], [16.4, 'tend', 'well'], [17.6, 'pray', 'altar'], [18.4, 'sit', 'bath'], [19.4, 'sleep', 'home']],
  craft: [[6, 'tend', 'work'], [10, 'idle', 'bench'], [10.4, 'tend', 'work'], [12, 'eat', 'bench'], [12.8, 'tend', 'work'], [16.4, 'talk', 'visit'], [17.4, 'sit', 'bath'], [18.4, 'sit', 'bench'], [20.2, 'sleep', 'home']],
  office: [[7, 'idle', 'work'], [9.6, 'idle', 'spot'], [11, 'idle', 'work'], [12, 'eat', 'bench'], [12.8, 'idle', 'altar'], [14, 'idle', 'work'], [16.2, 'talk', 'visit'], [18, 'sit', 'bench'], [20.4, 'sleep', 'home']],
  boat: [[5, 'tend', 'work'], [6.4, 'idle', 'work'], [11.8, 'eat', 'work'], [12.4, 'idle', 'work'], [16.6, 'talk', 'visit'], [17.6, 'pray', 'altar'], [18.4, 'sit', 'bath'], [19.8, 'sleep', 'home']],
  forest: [[5.4, 'pray', 'altar'], [6.2, 'tend', 'work'], [11.6, 'eat', 'bench'], [12.4, 'work', 'work'], [15.8, 'talk', 'visit'], [17, 'tend', 'well'], [18, 'sit', 'bath'], [19.2, 'sleep', 'home']],
  child: [[7, 'play', 'spot'], [9, 'tend', 'work'], [11.6, 'eat', 'door'], [12.6, 'play', 'spot'], [15, 'talk', 'visit'], [16, 'tend', 'well'], [17.6, 'sleep', 'home']],
  night: [[11, 'sweep', 'door'], [12.4, 'pray', 'altar'], [13.4, 'talk', 'visit'], [15, 'idle', 'work'], [17, 'eat', 'bench'], [18, 'idle', 'work'], [23.6, 'sleep', 'home']],
};
export const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); return (h ^ (h >>> 13)) >>> 0; };
export const PEOPLE = [A, B, C].flatMap((t) => t.trim().split(/\n\s*\n/)).map((b) => {
  const [h, life, think, worry, want, secret, rel, talk] = b.split('\n'); const [id, name, kana, age, sex, kind, place, near, job, day, iss] = h.split('/'); const q = hash(id); const rl = {};
  for (const r of rel.split(';')) { const m = r.match(/^(\w+)=([^：]+)：(.+)$/); if (m) rl[m[1]] = m[2] + '：' + m[3]; }
  const sh = ((q >>> 7) % 9 - 4) * 0.06;
  return { id, name, kana, age: +age, sex, kind, color: q % 5, place, at: { near, dx: (q % 5 - 2) * 0.5, dz: ((q >>> 4) % 3) * -0.4 }, hours: null, job, life, think, worry, want, secret, rel: rl, day: DAY[day].map((d, i) => [d[0] + (i ? sh : sh * 0.5), d[1], d[2]]), talk: talk.split('//'), iss: iss.slice(0, -1), stance: iss.endsWith('+') ? 1 : -1, variant: q % 100000 };
});
export const personById = Object.fromEntries(PEOPLE.map((p) => [p.id, p]));
const byPlace = {}; for (const p of PEOPLE) (byPlace[p.place] || (byPlace[p.place] = [])).push(p);
export const peopleAt = (id) => byPlace[id] || [];

// ───────── 人の割れる論点。pro/con＝語り、ps/cs＝立ち話の一言、yes/no＝主人公の答え方
export const ISS = {
  okage: { n: '抜け参りの施し', q: '抜け参りに、ただで飯や銭を出すこと。どう思う。', pro: '困った者に飯を出すんは、理屈やない。', con: 'ただの粥には、出す側の泣き顔が入っとる。', ps: '腹の減った子に、理由を聞くんか。', cs: 'うちの子の飯は、誰が出すんや。', yes: '施しは、出せるうちは続けたほうがよい', no: '出す側が倒れては、元も子もない' },
  nyonin: { n: '女人禁制', q: '山や祭りに、女は入れん決まり。どう思う。', pro: '決まりがあるから、守られてきたもんもある。', con: '戒めを、女だけに背負わせるんはおかしい。', ps: '昔からの決まりや。', cs: 'その昔に、女は聞かれたんか。', yes: '千年の決まりには、わけがあると思う', no: '門の前で泣いた人の話も、書き残すべきだ' },
  shiire: { n: '藩の御仕入', q: '藩が炭や木の値を決めて買い上げる御仕入。どう思う。', pro: '値が決まっとるから、越せる冬もある。', con: '値を決める者が、いちばん肥えとる。', ps: '前貸しがあるから冬が越せる。', cs: 'その前貸しで首が締まるんや。', yes: '値の底があるのは、弱い者の助けになる', no: '作った者が、値を言えるべきだ' },
  kobuchi: { n: '七年前の騒動', q: '七年前の百姓の騒ぎ。あんたなら、どう書く。', pro: '声を上げた者がおったから、直ったこともある。', con: '力で押したら、泣くのはいつも弱い者や。', ps: '黙っとったら、今も水は来てへん。', cs: '壊された戸の内側にも、子がおったんや。', yes: '追いつめられた訳から、書きはじめる', no: '壊された側の夜も、書かねばならぬ' },
  yama: { n: '山の木', q: '木を伐って銭にすること。どう思う。', pro: '伐って、植えて、食う。それで山が回るんや。', con: '伐る者は、戻る日までは見とらん。', ps: '伐らな、苗を植える銭も出ん。', cs: '戻るんは、孫の孫の代やで。', yes: '伐って植えてこそ、山は続く', no: '伐る前に、もう一年待てぬものか' },
  kami: { n: '薬と祈り', q: '病になったら、薬か、祈りか。どっちや。', pro: '薬は、効く訳がある。訳のあるもんに頼る。', con: '薬で治らんとき、最後に残るんは手ぇ合わせることや。', ps: 'まず医者や。拝むんは待ち時間でええ。', cs: '医者が匙を投げたら、誰が拾うんや。', yes: 'まず薬だと思う', no: '祈る間の心持ちも、薬のうちだと思う' },
  ie: { n: '家を継ぐこと', q: '家は、長男が継ぐもんやろか。', pro: '決まっとるから、もめずに続くんや。', con: '継ぎたい者、できる者が継いだらええ。', ps: '家は柱や。柱は動かん。', cs: '柱にされた者は、どこへも行けんのやで。', yes: '決まりがあるから、家は続くのだろう', no: '継ぎたい者が継ぐのが、よいと思う' },
  kane: { n: '借りた銭', q: '借りた銭は、何があっても返すもんやろか。', pro: '借りは返す。それを崩したら、世が崩れる。', con: '銭で人が死ぬんは、おかしな話や。', ps: '返さん者のぶんは、誰かが泣くんや。', cs: '首を締めて、銭が出るかいな。', yes: '約束は、守られねばならぬ', no: '返せぬ者は、待ってやればよい' },
  yoso: { n: 'よそ者', q: 'よそから来た者を、すぐ仲間に入れてええもんやろか。', pro: 'よそ者は、荷と一緒に風を運んでくる。', con: '訳のある決まりを、知らん者は踏み荒らす。', ps: '皆、元はよそ者や。', cs: '火の始末を知らん者は、困るんや。', yes: '迎えたほうが、土地は豊かになる', no: '入る者が、まず土地の決まりを学ぶべきだ' },
  kaku: { n: '書かれること', q: 'お前さんの帳面に、この土地のことが載る。それは、ええことか。', pro: '書いてもらわな、無かったことになる。', con: '書かれたら、書かれた通りの所になってしまう。', ps: '後の人が読むんやで。', cs: '読んだ者が、押しかけてくるわ。', yes: '残さなければ、消えてしまうから書く', no: '書かずにおくべきことも、あると思う' },
  shin: { n: '神仏のこと', q: '神さん仏さんは、ほんまに見てなさると思うか。', pro: '見てなさる。見られとると思うから、背筋が伸びる。', con: '見てなさるんなら、泣かんでええ子が泣いとるはずがない。', ps: 'ちゃんと見てなさるわ。', cs: '見とるんなら、なんで助けんのや。', yes: '見ておられると思う', no: '分からない。けれど、手は合わせる' },
  kujira: { n: '鯨を獲ること', q: '鯨を獲って浦が食う。それは罪か、恵みか。', pro: '恵みや。骨まで使うて、手を合わせて、食う。', con: '罪や。罪と知って食うんが、せめてもの筋や。', ps: '一頭で、七浦が冬を越すんや。', cs: '向こうにも、子がおるんやで。', yes: '残さず使うなら、恵みだと思う', no: '忘れずに弔うことが、要ると思う' },
};
const ISK = Object.keys(ISS);

// ───────── 名の無い人の一生（鍵から決まる。いつ会うても同じ人）
const rnd = (seed) => () => { let a = seed = (seed + 0x6D2B79F5) | 0; a = Math.imul(a ^ (a >>> 15), 1 | a); a = (a + Math.imul(a ^ (a >>> 7), 61 | a)) ^ a; return ((a ^ (a >>> 14)) >>> 0) / 4294967296; };
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
// 同じ土地の中では、部品を一巡するまで同じものが当たらない引き方
const deal = (arr, site, ord, salt) => { const L = arr.length, h = hash(site + salt); let st = 1 + ((h >>> 8) % L); while (gcd(st, L) !== 1) st++; return arr[(h + ord * st) % L]; };
const kan = (n) => { const K = '〇一二三四五六七八九'; if (n < 10) return K[n]; if (n >= 100) return n + ''; const t = Math.floor(n / 10); return (t > 1 ? K[t] : '') + '十' + (n % 10 ? K[n % 10] : ''); };
const pick = (a, r) => a[Math.floor(r() * a.length) % a.length];
export const roleGroup = (role) => (role === 'child' ? 'child' : role === 'monk' || role === 'yamabushi' || role === 'komuso' || role === 'kannushi' ? 'monk' : role === 'samurai' ? 'samurai' : 'folk');
export function lifeOf(n) {
  if (n._life) return n._life; const key = n.key || 'n' + n.id;
  if (n.person) { const p = n.person; const att = Object.keys(G.ATT)[hash(p.id + 'att') % 8]; const i = p.iss || ISK[hash(p.id) % ISK.length];
    return (n._life = { id: p.id, named: true, name: p.name, age: p.age, sex: p.sex, birth: '', family: '', event: p.life, gossip: `${p.name}か。${p.job}の。`, worry: p.worry, worryKey: '', belief: p.think, wish: p.want || '', secret: p.secret || '', attitude: att, iss: i, stance: p.stance || 1, job: (p.talk && p.talk[0]) || '', person: p }); }
  const r = rnd(hash(key)), g = roleGroup(n.role), fem = !!n.fem, site = n.siteId || (n.route ? 't' + n.route.id : 't'), ord = n.ord || 0, ch = g === 'child';
  const age = ch ? 6 + Math.floor(r() * 8) : n.role === 'oldman' ? 60 + Math.floor(r() * 19) : 20 + Math.floor(r() * 36); const I = ch ? (fem ? 'うち' : 'わい') : g === 'samurai' ? 'それがし' : fem ? 'うち' : 'わし';
  const here = n.placeId && world.placeById[n.placeId]; let birth = here ? here.name : ''; const trav = !!n.trav;
  if (trav || r() < 0.42) { const l = world.places.filter((p) => p !== here && (!here || Math.hypot(p.x - here.x, p.z - here.z) < 4200) && p.s < 4 && ['castle', 'port', 'post', 'village', 'onsen'].includes(p.t)); if (l.length) birth = trav && r() < 0.55 ? pick(['阿波の徳島', '大坂の船場', '讃岐の丸亀', '播磨の姫路', '尾張の一宮', '三河の岡崎', '江戸の深川', '京の西陣', '備前の岡山', '近江の八幡'], r) : pick(l, r).name; }
  const ev = deal(ch ? G.EVT_CH : g === 'monk' ? G.EVT_MONK : g === 'samurai' ? G.EVT_SAM : fem && ord % 3 === 0 ? G.EVT_F : fem ? G.EVT.filter((e) => !/親方|相撲|嫁が来た|奉公先の蔵|博打/.test(e[0])) : G.EVT, site, ord, 'ev'), wo = deal(ch ? G.WORRY_CH : G.WORRY, site, ord, 'wo');
  const samu = (s) => (g === 'samurai' ? s.replace(/んや。/g, 'のだ。').replace(/や。/g, 'だ。').replace(/わし/g, 'それがし').replace(/しとる/g, 'しておる').replace(/おかしな話やろ。/, 'おかしな話だ。') : fem ? s.replace(/わし/g, 'うち').replace(/女房の咳/, '亭主の咳') : s);
  const fam = ch ? pick(['兄ちゃんが二人おる。二人とも、すぐ怒る。', 'おっ母とばあちゃんと三人や。', '弟をおんぶしてるんが、いつものわいや。', 'おっ父は船に乗ってて、正月しか帰らへん。', '七人きょうだいの、まんなかや。'], r) : g === 'monk' ? pick(['家は出た。だが、母の命日だけは忘れぬ。', '身寄りはない。寺の猫がおるくらいじゃ。', '弟が里で田を守っておる。', '家族とは、年に一度の文だけの仲じゃ。'], r) : samu(deal(G.FAM.filter((f) => !fem || !/女房と子|婿に来た/.test(f)), site, ord, 'fa'));
  return (n._life = { id: key, named: false, name: n.name, age, sex: fem ? 'f' : 'm', I, birth, family: fam, event: samu(ev[0]), gossip: ev[1].replace('{N}', n.name), worry: samu(wo[0]), worryKey: wo[1], belief: ch ? deal(G.BELIEF_CH, site, ord, 'be') : g === 'monk' ? deal(G.BELIEF_MONK, site, ord, 'be') : g === 'samurai' ? deal(G.BELIEF_SAM, site, ord, 'be') : deal(G.BELIEF, site, ord, 'be'),
    wish: samu(ch ? deal(G.WISH_CH, site, ord, 'wi') : deal(G.WISH, site, ord, 'wi')), secret: samu(ch ? deal(G.SECRET_CH, site, ord, 'se') : deal(G.SECRET, site, ord, 'se')), attitude: deal(Object.keys(G.ATT), site, ord, 'at'), iss: deal(ISK.filter((k) => k !== 'kujira' || (here && here.t === 'port')), site, ord, 'is'), stance: r() < 0.5 ? 1 : -1, job: pick(G.JOB[n.role] || G.JOB[n.kind] || G.JOB[n.talkKey] || (fem ? G.JOB.woman : G.JOB.townsman), r) });
}

// ───────── 覚えと信頼
const keyOf = (n) => (n.person ? n.person.id : n.key || 'n' + n.id);
export function met(n) { const m = state.met || (state.met = {}); const k = keyOf(n); return m[k] || (m[k] = { n: 0, trust: 0, last: -1, flags: {} }); }
export function trust(n, d, flag) { const m = met(n); if (flag) { if (m.flags[flag]) return m.trust; m.flags[flag] = 1; } m.trust = Math.max(-5, Math.min(10, m.trust + d)); return m.trust; }
const S = { env: null, bell: null, cases: null };
export function initLives(o) { Object.assign(S, o); }
const dayNow = () => (S.env ? S.env.day : state.day) || 0;
const has = (n, f) => !!met(n).flags[f];

function greet(n) {
  const m = met(n), L = lifeOf(n), d = dayNow(), at = G.ATT[L.attitude], i = hash(keyOf(n) + d + ':' + m.n); const own = n.person && n.person.talk && n.person.talk.length ? n.person.talk[i % n.person.talk.length] : ''; const pre = at.hi[i % at.hi.length];
  if (m.flags.hit && m.trust < 1) return L.sex === 'f' || L.age < 15 ? '……こっち来んといて。この前、杖で打ったやろ。' : 'お前か。この前の杖の跡、まだ青いぞ。話すことなんぞ、あるんか。';
  if (m.trust <= -2) return 'あんたに話すことは、あんまり無いんやけどな。……何や。';
  if (!m.n) return own || (n.trav ? pre + ' お互い、足が頼りやな。' : pre + (state.rep < -3 ? ' ……あんた、あちこちで物を壊して回っとる書役さんやな。' : ''));
  if (m.last === d) return pick(['また来たん。', 'まだおったんかいな。', 'おや、さっきぶりや。', 'なんや、忘れもんか。'], rnd(i)) + (own ? ' ' + own : '');
  if (m.trust >= 6) return pick(['待っとったんや。元気にしとったか。', 'あんたの足音は、もう分かるようになったわ。', 'おかえり。……おかえり、でええやろ？'], rnd(i));
  if (d - m.last > 5) return `久しぶりやなあ。${m.flags.help ? 'あのときの礼、忘れてへんで。' : '帳面は、進んだか。'}`;
  return (m.trust >= 3 ? pick(['ああ、書役さん。ええとこへ来た。', 'お、また話しに来てくれたんか。'], rnd(i)) : pre) + (own ? ' ' + own : '');
}
export function talkLine(n) { const m = met(n); const t = greet(n); m.n++; m.last = dayNow(); if (m.n <= 3) m.trust = Math.min(10, m.trust + 0.34); return t; }

export function topics(n) {
  const m = met(n), L = lifeOf(n), o = [{ id: 'self', label: '身の上を聞く' }, { id: 'job', label: '仕事のことを聞く' }, { id: 'mind', label: 'ものの考えを聞く' }, { id: 'land', label: n.trav ? 'この道のことを聞く' : 'この土地と道のことを聞く' }, { id: 'gossip', label: '人のうわさを聞く' }, { id: 'news', label: '近ごろの出来事を聞く' }];
  if (m.trust >= 1) o.push({ id: 'worry', label: '悩みはないかと尋ねる' }); if (m.trust >= 3 && L.wish) o.push({ id: 'wish', label: '望みを尋ねる' }); if (m.trust >= 5 && L.secret) o.push({ id: 'secret', label: '胸のうちを、黙って待つ' });
  return o.map((t) => ({ ...t, seen: has(n, 't_' + t.id) }));
}
const relOf = (p) => Object.entries((p && p.rel) || {}).map(([id, s]) => { const i = s.indexOf('：'); return { id, p: personById[id], label: i < 0 ? '' : s.slice(0, i), line: i < 0 ? s : s.slice(i + 1) }; });

function gossip(n, npcs) {
  const L = lifeOf(n), m = met(n), k = (m.flags.gi = (m.flags.gi || 0) + 1) - 1, o = []; const me = n.person;
  if (me) for (const r of relOf(me)) if (r.p) { const q = r.p; let t = `${q.name}か。${r.label}や。${r.line}。`.replace(/。。/, '。'); if (q.iss === L.iss && q.stance !== L.stance) t += `\n\n${ISS[L.iss].n}のことでも、${q.name}は「${q.stance > 0 ? ISS[L.iss].ps : ISS[L.iss].cs}」と言うけどな。わしは、そうは思わん。`.replace('わしは', L.sex === 'f' ? 'うちは' : 'わしは'); const om = state.met && state.met[q.id]; if (om && om.n) t += '\n\nもう会うたんか。何ぞ、余計なことを言うてへんかったか。'; o.push(t); }
  const pl = n.placeId; if (pl) for (const q of peopleAt(pl)) if (!me || (q.id !== me.id && !me.rel[q.id])) { const s = q.stance > 0 ? ISS[q.iss].ps : ISS[q.iss].cs; const same = q.iss === L.iss ? q.stance === L.stance : (hash(L.id + q.id) & 1) === 1; o.push(`${q.name}いう人、知っとるか。${q.job}や。\n\n「${s}」が口癖でな。${same ? 'わしも、あの人の言う通りやと思うわ。' : 'あれだけは、どうも、よう飲み込まん。'}`.replace('わしも', L.sex === 'f' ? 'うちも' : 'わしも')); }
  if (npcs) for (const q of npcs.list) if (q !== n && !q.person && q.siteId && q.siteId === n.siteId && !q.questId && q.ord != null && ((q.ord * 7 + (n.ord || 0)) % 5) === 0) o.push(lifeOf(q).gossip + (q.role !== 'monk' && q.role !== 'samurai' && lifeOf(q).worryKey ? ` 今は${lifeOf(q).worryKey}のことで、頭がいっぱいらしいで。` : ''));
  if (S.cases && S.cases.rumor && pl) { try { const w = S.cases.rumor(pl, (a, b) => { const p = world.placeById[a], q = world.placeById[b]; return p && q ? Math.hypot(p.x - q.x, p.z - q.z) : 1e9; }); if (typeof w === 'string') o.unshift(w); else if (w && w.c) o.unshift(`${world.placeById[w.c.place]?.name || '近く'}で、妙な話があるらしい。${w.c.blurb}`); } catch (e) { /* 事件帳がまだ無い */ } }
  if (!o.length) o.push(n.trav ? '道で会うた人のことは、道に置いてくることにしとる。……けど、一人だけ、ええ笑い方をする巡礼がおったな。' : pick(G.GOSSIP_ME, rnd(hash(L.id))));
  return o[(hash(L.id) + k) % o.length === 0 ? 0 : (k === 0 ? 0 : (hash(L.id) + k) % o.length)];
}
function news(n) {
  const L = lifeOf(n), m = met(n), e = S.env, o = [], h = e ? e.time : 12, w = e && e.weather ? e.weather : {}, se = e ? e.season : 0; const k = (m.flags.ni = (m.flags.ni || 0) + 1) - 1; const ch = L.age < 15;
  const cs = state.cases || {}; for (const id in cs) if (cs[id] && cs[id].end) { const c = S.cases && S.cases.caseById && S.cases.caseById[id]; if (c) o.push(`「${c.title}」の一件、片を付けたんは、あんたやてな。${L.stance > 0 ? 'ようやってくれた。これで眠れる者がおる。' : '暴かれて楽になる者も、ならん者もおるわ。……それでも、知らんよりはええ。'}`); }
  if (S.bell && Math.abs(S.bell.t - (dayNow() * 24 + h)) < 6) o.push(ch ? 'さっきの鐘、おっちゃんやろ。わいも撞きたい！' : 'さっき鐘が鳴ったな。撞く者によって、音の丸さが違うもんや。');
  if (state.broken > 12) o.push('物がよう壊れるんやて、このごろ。……杖を持った書役が通ったあとに、とか。わしが言うたんやないで。'); else if (state.rep >= 6) o.push('あんたのこと、もう街道じゅうで噂や。話を最後まで聞いてくれる役人が来た、いうてな。'); else if (state.rep <= -4) o.push('役人やからて、何をしてもええわけやない。……皆、そう言うとる。');
  const nst = Object.keys(state.stamps || {}).length; if (nst > 4) o.push(`朱印を${nst}も集めたんか。足の裏のほうが、ようけ印を押しとるやろ。`);
  if (w.rain > 0.3) o.push(pick(['この雨で、下の道はぬかるむ。石畳を選んで歩き。', '雨やと、皆が軒の下で同じ話を三べんする。もう二へん聞いた。', 'この雨で川が増えたら、渡しは止まるで。急ぐんなら今のうちや。'], rnd(hash(L.id + dayNow())))); else if (w.cloud > 0.7) o.push('雲が低いな。燕も低い。洗濯もんは、もう入れたほうがええ。'); else o.push('よう晴れとる。こういう日は、峠の向こうから知らん人が来るもんや。……ほら、来た。');
  o.push([`春の伊勢は、えらい人出や。阿波の子らが、柄杓一本で何千と渡ってきたそうな。`, `暑うなると、水のことで揉める。去年も、下の村と上の村で、桶が飛んだ。`, `稲の色がええ。けど、刈るまで「ええ」とは言わん。言うたら、嵐が来よる。`, `寒い寒い。火の始末だけは、頼むで。去年は、火鉢一つで三軒いった。`][se]);
  o.push(h < 8 ? '朝早うから、飛脚が二人も走っていった。江戸で何かあったんやろか。' : h > 17 ? '日が暮れる。このごろ、宿を取れんで道端に寝る人が増えた。気の毒にな。' : 'お伊勢さんのお札が降った、いう村があるそうや。踊り明かして、田植えを忘れたとか。');
  o.push('藩の偉い学者が『紀伊続風土記』いう大きな書物を作っとるんやて。……ああ、それで歩いとるんか、あんた。');
  if (L.iss === 'okage') o.push(`抜け参りの話で、町が二つに割れとる。わしか？ 「${L.stance > 0 ? ISS.okage.ps : ISS.okage.cs}」や。`);
  return o[k % o.length].replace(/わし/g, L.sex === 'f' ? 'うち' : ch ? 'わい' : 'わし');
}
function land(n) {
  const L = lifeOf(n), m = met(n), k = (m.flags.li = (m.flags.li || 0) + 1) - 1, o = [];
  if (n.route && LORE.ROUTE_LORE[n.route.id]) { const R = LORE.ROUTE_LORE[n.route.id]; o.push(`この道のことか。歩いとると、よう分かる。\n\n${R.why}`, ...(R.notes || []).map((x) => (typeof x === 'string' ? x : x.b || x.t || '')).filter(Boolean)); }
  const pl = n.placeId && LORE.PLACE_LORE[n.placeId]; if (pl) { if (pl.why) o.push(`なんでここに人が住んどるか、いう話やな。\n\n${pl.why}`); o.push(...(pl.talk || [])); if (pl.goods && pl.goods.length) o.push(`ここへ来たら、${pl.goods.slice(0, 3).join('、')}は見ていき。それを見たら、土地の水と土が分かる。`); }
  if (!o.length) o.push(L.birth ? `わしは${L.birth}の生まれでな、この辺りは道のことしか知らん。水の音がするほうへ下りたら、たいてい家がある。` : '水と坂を見たら、道の訳は分かる。人は、水に近うて、水に浸からん所を歩くもんや。');
  return o[k % o.length].replace(/^わし/, L.sex === 'f' ? 'うち' : 'わし');
}
// 話題 → { text, choice? }。choice があれば主人公の考えを問う
export function tell(n, id, npcs) {
  const L = lifeOf(n), p = n.person; const first = !has(n, 't_' + id); const add = (d) => trust(n, d, 't_' + id); let text = '……';
  switch (id) {
    case 'self': text = L.named ? p.life + (p.age ? `\n\n歳か。${kan(p.age)}や。` : '') : L.age < 15 ? `${L.name}や。${kan(L.age)}${L.age < 10 ? 'つ' : ''}。${L.family}\n\n${L.event}` : `${L.name}という。${kan(L.age)}になる。${L.birth ? (n.placeId && world.placeById[n.placeId]?.name === L.birth ? 'ここの生まれや。' : `生まれは${L.birth}や。`) : ''}${L.family}\n\n${L.event}`; if (n.role === 'samurai' && !L.named) text = text.replace('生まれは', '生国は').replace(/や。/g, 'だ。'); add(0.7); break;
    case 'job': text = L.named ? `${p.job}や。${(p.talk || []).join('\n\n')}`.replace(/や。/, n.role === 'samurai' ? 'だ。' : 'や。') : L.job; add(0.5); break;
    case 'mind': { const I = ISS[L.iss], st = L.stance > 0 ? I.pro : I.con; text = `${L.belief}${L.named && p.iss ? '' : '\n\n' + st}`; const op = (state.opinions || {})[L.iss]; text += `\n\n${I.q}`; if (op && op.who !== L.id && op.name) text += `\n（${op.name}には「${op.v > 0 ? I.yes : I.no}」と答えた、と聞いたで。）`; add(0.6); return { text, choice: L.iss, first }; }
    case 'land': text = land(n); add(0.4); break;
    case 'gossip': text = gossip(n, npcs); add(0.3); break;
    case 'news': text = news(n); add(0.3); break;
    case 'worry': text = has(n, 'help') ? `${L.worry}\n\n……いや、あれは、もうええんや。あんたが聞いてくれてから、少し軽うなった。` : L.worry; add(0.6); return { text, help: !has(n, 'help'), first };
    case 'wish': text = L.wish; add(0.7); break;
    case 'secret': text = (first ? '……誰にも言わんといてや。\n\n' : '……前にも言うたな。\n\n') + L.secret; add(1.5); break;
    default: text = talkLine(n);
  }
  return { text, first };
}
// 主人公の考えを述べる。v = +1 / -1 / 0（決めかねる）
export function opine(n, iss, v) {
  const L = lifeOf(n), a = G.ATT[L.attitude], I = ISS[iss]; const same = v === L.stance; const i = v === 0 ? 2 : same ? 0 : 1; const prev = (state.opinions || (state.opinions = {}))[iss];
  if (v) state.opinions[iss] = { v, who: L.id, name: L.name }; trust(n, a.d[i], 'op_' + iss);
  if (v && prev && prev.v !== v && prev.who !== L.id && L.attitude !== 'のんびり') return `おや。${prev.name}には、逆のことを言うたそうやないか。\n\n……まあ、道を歩けば、考えも変わるわな。`;
  if (v === 0) return L.attitude === '頑固' ? '決めかねる、か。帳面にもそう書くんか。……まあ、嘘を書くよりはええ。' : 'すぐに答えんのは、ええことや。答えが早い者は、だいたい人の話を聞いとらん。';
  return (same ? a.ok : a.no) + (same ? '' : `\n\n「${L.stance > 0 ? I.ps : I.cs}」 わしは、そう思うとるけどな。`.replace('わしは', L.sex === 'f' ? 'うちは' : L.age < 15 ? 'わいは' : 'わしは'));
}

// ───────── 会話の画面（事件の人物でない人すべて）
export function converse(n, ui, npcs) {
  const L = lifeOf(n), P = n.person, role = P ? P.job : n.roleLabel, hail = npcs.talk(n); let page = 0;
  const show = (text, options) => ui.dialogue({ name: n.name, role, text: String(text).split('\n\n').filter(Boolean), options }); const hold = () => { n.talkT = 4.5; };
  const bye = { label: '別れる', fn: () => { n.talkT = 0; const m = met(n); if (m.trust >= 3 && npcs.say && !((hash(L.id) + m.n) % 3)) npcs.say(n, m.trust >= 6 ? '気ぃつけてな。……また、おいで。' : '気ぃつけて行きや。', 3); events.emit('met', { n, id: L.id }); } };
  const menu = (text) => { hold(); const all = topics(n); all.sort((a, b) => (a.seen ? 1 : 0) - (b.seen ? 1 : 0)); const per = 5; const cut = all.slice(page * per, page * per + per); const o = cut.map((t) => ({ label: t.label + (t.seen && !['gossip', 'news', 'land'].includes(t.id) ? '（もう一度）' : ''), fn: () => on(t.id) })); if (all.length > per) o.push({ label: page ? 'はじめの話題に戻る' : 'ほかの話題', fn: () => { page = page ? 0 : 1; menu('……ほかに、何が聞きたい。'); } }); o.push(bye); show(text, o); };
  const on = (id) => {
    const t = tell(n, id, npcs); page = 0; hold();
    if (t.choice) { const I = ISS[t.choice]; const say = (v) => () => menu(opine(n, t.choice, v)); show(t.text, [{ label: `「${I.yes}」`, fn: say(1) }, { label: `「${I.no}」`, fn: say(-1) }, { label: '「まだ、決めかねています」', fn: say(0) }]); return; }
    if (t.help) { const o = [{ label: '黙って、最後まで聞く', fn: () => { trust(n, 1, 'heard'); menu('……聞いてもろただけで、ずいぶん違うもんやな。おおきに。'); } }]; if ((state.inv.onigiri || 0) > 0) o.push({ label: `握り飯を渡す（残り ${state.inv.onigiri}）`, fn: () => { state.inv.onigiri--; trust(n, 2, 'help'); state.rep += 0.3; menu('こんなにしてもろて……。半分は、家の者に持って帰るわ。忘れへんで。'); } }); if (state.money >= 24) o.push({ label: '二十四文を包む', fn: () => { const pr = L.attitude === '頑固' || L.attitude === '皮肉屋'; if (pr) { trust(n, 0.5, 'coin'); menu('銭は、しまい。……気持ちだけ、もろとく。気持ちは、重いほうがええ。'); } else { state.money -= 24; events.emit('money', -24); trust(n, 1.5, 'help'); state.rep += 0.3; menu('すまん。……ほんまに、すまん。いつか、必ず返すさかい。'); } } }); o.push({ label: '話を変える', fn: () => menu('ああ、すまんな。暗い話をして。') }); show(t.text, o); return; }
    menu(t.text);
  };
  menu(hail.text);
}

// ───────── 立ち話。二人の間柄と考えの違いから、短いやりとりを作る → [[話す側 0|1, 言葉], …]
const FAMILY = /亭主|女房|父|母|おとう|おっ母|おじい|おば|叔父|娘|息子|姉|妹|兄|弟|孫|甥|姪|婿|家/;
const clip = (s, l = 22) => { const q = (s.match(/^[^。！？]*[。！？]?/) || [''])[0]; return q.length <= l ? q : ''; };
const RECENT = [];
export function chatLines(a, b, kind, r = Math.random) { // 近ごろ耳にしたやりとりは避ける
  let l; for (let i = 0; i < 6; i++) { l = lines(a, b, kind, r); if (!RECENT.includes(l[0][1])) break; } if (kind !== 'bow') { RECENT.push(l[0][1]); if (RECENT.length > 12) RECENT.shift(); } return l;
}
function lines(a, b, kind, r) {
  const A = lifeOf(a), B = lifeOf(b); const pk = (l) => l[Math.floor(r() * l.length) % l.length]; const e = S.env, h = e ? e.time : 12, rain = e && e.weather && e.weather.rain > 0.3;
  if (kind === 'buy') return pk([[[0, 'もう一声、まからんか。'], [1, '一声いうて、もう五声めでっせ。'], [0, '数えとったんかいな。']], [[0, 'これ、長持ちするか。'], [1, 'お客さんよりは。'], [0, '……ほな、もらうわ。']], [[0, 'うちのに頼まれてな。どれやったかいな。'], [1, 'いつものでっしゃろ。包んどきました。'], [0, 'わしより詳しいな。']], [[0, 'これ、なんぼ？'], [1, 'へえ、三十二文で。'], [0, '……二十八文。'], [1, '三十文。これで泣かしとくれ。']], [[0, '昨日のより小さないか。'], [1, '目ぇが大きなったんと違いますか。'], [0, '口のうまい店やな。一つおくれ。']], [[0, 'つけ、いけるか。'], [1, '先月のつけが、まだここで寝とります。'], [0, '……起こさんといて。']], [[0, 'ええ匂いやなあ。'], [1, '匂いは、ただでっせ。'], [0, 'ほな、匂いを二つ。']]]);
  if (kind === 'help') return pk([[[1, 'あっ、大丈夫か！'], [0, 'あいたた……膝が笑うてしもた。'], [1, 'ほら、肩貸すで。立てるか。'], [0, 'すまんなあ。おおきに。']], [[1, 'どないした、足か。'], [0, '草鞋の紐が、切れよった。'], [1, 'わしの替え、使い。'], [0, '……この恩は忘れん。']]]);
  if (kind === 'scold') return pk([[[0, 'こら！ 走ったら危ない！'], [1, 'ごめんなさーい！']], [[0, 'また垣根を破ったん、お前やろ。'], [1, '犬や、犬！'], [0, 'その犬、草履を履いとったぞ。']], [[0, '手習いは終わったんか。'], [1, '……いま、行くとこ！']]]);
  if (kind === 'bow') return [[0, pk(['これは、お侍さま。', 'お役目、ご苦労さまでございます。'])], [1, pk(['うむ。……頭は上げてよい。', 'よい日和だな。', '精が出るな。'])]];
  const kid = A.age < 15 && B.age < 15; if (kid) return pk([[[0, '鬼やで、鬼！'], [1, 'ずるい、いまの無し！']], [[0, '蟬の抜け殻、十個や。'], [1, '……わい、蛇の抜け殻持ってる。'], [0, '負けた！']], [[0, 'おばけ、おるんやて。あそこの藪。'], [1, '先に行けや。'], [0, 'お前が行けや。']]]);
  const ra = a.person && a.person.rel && a.person.rel[B.id], rb = b.person && b.person.rel && b.person.rel[A.id];
  if (A.iss === B.iss && A.stance !== B.stance && (ra || r() < 0.7)) { const I = ISS[A.iss]; return [[0, A.stance > 0 ? I.ps : I.cs], [1, B.stance > 0 ? I.ps : I.cs], [0, pk(['……そこだけは、合わんなあ。', 'その話は、もうやめとこ。', '分からず屋！'])], [1, pk(['お互いさまや。', '晩に、もういっぺん聞く。', 'せやけど、飯は一緒に食うで。'])]]; }
  if (ra) { const lab = ra.split('：')[0], fam = FAMILY.test(lab); const ta = clip(pk(a.person.talk)), tb = clip(pk(b.person.talk));
    const l = fam ? pk([[[0, '飯は食うたか。'], [1, h < 12 ? 'まだや。一緒に食べよか。' : 'とうに食うた。そっちは？'], [0, '……顔見たら、腹が減ってきた。']], [[0, '顔色わるいで。寝てへんのやろ。'], [1, 'よけいな世話や。……ようわかるな。'], [0, '何年見てると思てるん。']], [[0, 'ちょっと、襟が曲がっとる。'], [1, '人の前でやめてくれ。'], [0, 'はい、まっすぐ。']]]) : pk([[[0, 'どうや、調子は。'], [1, 'ぼちぼちや。そっちは。'], [0, 'ぼちぼちやな。']], [[0, 'この前の礼、まだ言うてへんかったな。'], [1, '礼は、忘れた頃でええ。'], [0, '……ほな、忘れるまで待つわ。']], [[0, 'さっきの旅の人、見たか。'], [1, '帳面を持っとる人やろ。'], [0, 'わしらの話も、書くんやて。'], [1, 'ええように書いてや、て言うとき。']]]);
    if (ta && r() < 0.5) return [[0, ta], [1, tb || pk(['またそれや。', '耳にたこや。', 'はいはい。'])]]; return l; }
  if (rain) return pk([[[0, 'よう降るなあ。'], [1, '軒、もうちょっと詰めて。'], [0, 'はいはい、お隣さん。']], [[0, '洗濯もん、入れたか？'], [1, '……あっ！']]]);
  return pk([[[0, '昨日の晩、犬がえらい鳴いとったな。'], [1, 'うちの亭主の歌や。'], [0, '……ええ喉しとる。']].map((x) => (B.sex === 'f' ? x : [x[0], x[1].replace('亭主', '親父')])), [[0, '帳面を持った人、もう来たか。'], [1, '来た来た。飯の炊き方まで書いていったわ。'], [0, 'うちは水加減が違う言うとかな。']], [[0, '橋の普請、いつ始まるんや。'], [1, '去年も「来月」て聞いたで。']], [[0, '塩、余ってへんか。'], [1, 'あるで。味噌と替えよか。'], [0, 'おおきに、助かるわ。']], [[0, 'あんたの顔見たら、用事を忘れた。'], [1, '思い出したら、また来い。'], [0, 'それで三へん目や。']], [[0, A.worryKey ? `${A.worryKey}のことで、困っとってな。` : 'ええ日和やなあ。'], [1, B.attitude === '皮肉屋' ? '困っとる顔には見えんがな。' : 'そうか。……まあ、飯でも食べに来い。'], [0, 'おおきに。']], [[0, 'おかげ参り、また増えたな。'], [1, B.iss === 'okage' && B.stance < 0 ? '米が、もつんかいな。' : '踊りの声で、朝が来るわ。']], [[0, '聞いたか、お札が降ったて。'], [1, B.attitude === '皮肉屋' ? '屋根の上に、誰ぞおったんやろ。' : 'ありがたい、ありがたい。']], [[0, clip(A.belief) || 'なあ、そう思わんか。'], [1, G.ATT[B.attitude].ok]], [[0, '息災か。'], [1, 'おかげさんで。'], [0, 'それが一番や。']]]);
}
