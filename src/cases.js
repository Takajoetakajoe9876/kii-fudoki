// 事件帳：台本（cases_*.js の文字だけの筋書き）を読み、聞き込み・証拠・つきつけ・推理・結末を進める。
// 3D にも DOM にも触れない。画面と音は initCases で受け取る。
import { state, events } from './state.js';
import main from './cases_main.js';
import kihoku from './cases_kihoku.js';
import kumano from './cases_kumano.js';
import ise from './cases_ise.js';

// ───────── 台本の読み取り。行頭の一字が種類を表す（書き方は cases_main.js の冒頭）
const cut = (s, sep = '|') => s.split(sep).map((x) => x.trim());
const pages = (s) => s.split('//').map((x) => x.trim()).filter(Boolean);
const toks = (s) => (s || '').split(',').map((x) => x.trim()).filter(Boolean);
const tail = (s) => { const i = s.lastIndexOf('>>'); return i < 0 ? [s.trim(), []] : [s.slice(0, i).trim(), toks(s.slice(i + 2))]; };
function spot(s) { const [near, dx, dz] = cut(s || '', ','); return { near: near || null, dx: +dx || 0, dz: +dz || 0 }; }
function hours(s) { if (!s) return null; const [a, b] = s.split('-').map(Number); return [a, b]; }
export function parse(src) {
  const out = []; let c = null, p = null, d = null, e = null, mode = '';
  src.split('\n').forEach((raw, ln) => {
    const line = raw.trim(); if (!line || line.startsWith('#')) return; const i = line.indexOf(' '); const k = i < 0 ? line : line.slice(0, i), v = i < 0 ? '' : line.slice(i + 1).trim(); const f = () => cut(' ' + v, ' > ');
    const bad = (m) => { throw new Error(`台本 ${c ? c.id : ''} ${ln + 1}行: ${m}: ${line.slice(0, 60)}`); };
    switch (k) {
      case 'CASE': { const a = cut(v); c = { id: a[0], title: a[1], kind: a[2], place: a[3], hook: a[4], open: a[5] || '', chapter: /^m\d/.test(a[0]) ? +a[0].slice(1) : 0, blurb: '', intro: [], goals: [], cast: {}, clues: {}, facts: {}, deduce: [], ends: [] }; out.push(c); break; }
      case 'B': c.blurb = v; break;
      case 'I': c.intro = pages(v); break;
      case 'G': { const a = f(); if (a.length < 2) bad('G'); c.goals.push({ if: a.length > 2 ? a[0] : '', text: a[a.length > 2 ? 1 : 0], to: a[a.length > 2 ? 2 : 1] }); break; }
      case 'P': { const a = cut(v); if (a.length < 10) bad('P'); p = { id: `c_${c.id}_${a[0]}`, key: a[0], case: c.id, name: a[1], kana: a[2], age: +a[3], sex: a[4], kind: a[5].split(':')[0], color: +(a[5].split(':')[1] || 0), place: a[6], at: spot(a[7]), hours: hours(a[8]), job: a[9], life: '', think: '', worry: '', secret: '', rel: {}, day: [], talk: [], spots: [], hi: [], ask: [], thrust: [] }; c.cast[p.key] = p; mode = 'P'; break; }
      case 'L': p.life = v; break; case 'K': p.think = v; break; case 'W': p.worry = v; break; case 'S': p.secret = v; break;
      case 'R': for (const q of v.split(';')) { const [a, b] = cut(q, '='); if (b) p.rel[`c_${c.id}_${a}`] = b; } break;
      case 'N': p.talk = pages(v); break;
      case 'Y': p.day = v.split(';').map((q) => { const a = cut(q, ','); return [+a[0], a[1], a[2] || '']; }); break;
      case 'A': { const a = f(); if (a[1] === '-') p.spots.push({ if: a[0], none: true }); else { const b = cut(a[1]); p.spots.push({ if: a[0], place: b[0], at: spot(b[1]), hours: hours(b[2]) }); } break; }
      case 'H': { const a = f(); p.hi.push(a.length > 1 ? { if: a[0], text: pages(a[1]) } : { if: '', text: pages(a[0]) }); break; }
      case 'Q': { const [b, g] = tail(v); const a = cut(' ' + b, ' > '); if (a.length !== 3) bad('Q'); p.ask.push({ if: a[0], q: a[1], a: pages(a[2]), get: g, n: p.ask.length }); break; }
      case 'X': { const [b, g] = tail(v); const a = cut(' ' + b, ' > '); if (a.length !== 3) bad('X'); p.thrust.push({ on: toks(a[0]), if: a[1], a: pages(a[2]), get: g }); break; }
      case 'T': { const j = v.indexOf('='); c.facts[v.slice(0, j).trim()] = { who: p.key, text: v.slice(j + 1).trim() }; break; }
      case 'C': { const [b, g] = tail(v); const a = cut(b); if (a.length < 6) bad('C'); c.clues[a[0]] = { id: a[0], name: a[1], place: a[2], spec: a[3], if: a[4], text: pages(a[5]), get: g }; break; }
      case 'D': { const a = cut(v); d = { id: `d${c.deduce.length + 1}`, q: a[0], need: (a[1] || '').replace(/,/g, ' & '), opts: [], a: -1, why: '' }; c.deduce.push(d); mode = 'D'; break; }
      case '+': d.a = d.opts.length; d.opts.push(v); break;
      case '-': d.opts.push(v); break;
      case '=': if (mode === 'D') d.why = v; else e.text = pages(v); break;
      case 'E': { const a = cut(v); e = { id: a[0], label: a[1], if: a[2], who: a[3], text: [], money: 0, rep: 0, gone: [], rumor: '', after: {} }; c.ends.push(e); mode = 'E'; break; }
      case 'F': { const a = cut(v, ','); e.money = +a[0] || 0; e.rep = +a[1] || 0; break; }
      case 'Z': e.gone = toks(v); break;
      case 'U': e.rumor = v; break;
      case 'V': { const a = f(); e.after[a[0]] = pages(a[1]); break; }
      default: bad('行の種類が分からない');
    }
  });
  for (const q of out) for (const g of q.deduce) { const r = (g.q.length * 7 + g.a) % g.opts.length; const t = g.opts[g.a]; g.opts.splice(g.a, 1); g.opts.splice(r, 0, t); g.a = r; } // 正答の位置をばらす
  return out;
}
export const CASES = [main, kihoku, kumano, ise].flatMap(parse);
export const caseById = Object.fromEntries(CASES.map((c) => [c.id, c]));
export const CASE_PEOPLE = CASES.flatMap((c) => Object.values(c.cast));
const personById = Object.fromEntries(CASE_PEOPLE.map((p) => [p.id, p]));

// ───────── 状態と条件
let X = { ui: null, audio: null, env: null, addMoney: null, save: null };
export function initCases(o) { Object.assign(X, o); if (!state.cases) state.cases = {}; }
const all = () => state.cases || (state.cases = {});
const rec = (id) => all()[id];
const has = (r, t) => !!(r && r.k[t]);
const isNight = () => { const h = X.env ? X.env.time : state.time; return h >= 18.5 || h < 5; };
function token(c, t) {
  if (t === 'night') return isNight(); if (t === 'day') return !isNight(); if (t === 'solved') return !!rec(c.id) && c.deduce.every((d) => has(rec(c.id), d.id));
  if (t.startsWith('done.')) { const [, a, b] = t.split('.'); const r = rec(a); return !!(r && r.end && (!b || r.end === b)); }
  if (t.startsWith('f.')) return !!state.surveyed['f:' + t.slice(2)]; if (t.startsWith('at.')) return !!state.discovered[t.slice(3)];
  return has(rec(c.id), t);
}
// 「a & !b | c」：& が先、| が後
export function test(c, s) { if (!s) return true; return s.split('|').some((q) => q.split('&').every((w) => { w = w.trim(); return !w || (w[0] === '!' ? !token(c, w.slice(1).trim()) : token(c, w)); })); }
export const status = (c) => { const r = rec(c.id); return r ? (r.end ? 'done' : 'open') : test(c, c.open) ? 'ready' : 'locked'; };
const active = () => CASES.filter((c) => status(c) === 'open');
export function nameOf(c, t) { return c.clues[t] ? c.clues[t].name : c.facts[t] ? `${c.cast[c.facts[t].who].name}の話` : ''; }
function gain(c, list) {
  const r = rec(c.id); if (!r) return; let n = 0;
  for (const t of list) { if (r.k[t]) continue; r.k[t] = 1; const fact = c.facts[t]; if (fact) { n++; X.ui && X.ui.toast(`聞き書き ― ${c.cast[fact.who].name}`, 'good'); } }
  if (n && X.audio) X.audio.ui('page'); events.emit('case', { id: c.id }); X.save && X.save();
}
export function begin(id) { const c = caseById[id]; if (rec(id)) return; all()[id] = { k: {}, asked: {}, end: null, miss: 0, at: Date.now() }; state.trackCase = id; X.ui && X.ui.banner(c.title, c.chapter ? `本筋　第${'一二三四五六七'[c.chapter - 1]}章` : c.kind); X.audio && X.audio.ui('quest'); events.emit('case', { id, start: true }); X.save && X.save(); }

// ───────── 人がどこに居るか
export function whereabouts(p) {
  const c = caseById[p.case]; const st = status(c), r = rec(c.id);
  if (st === 'done') { const e = c.ends.find((q) => q.id === r.end); if (e && e.gone.includes(p.key)) return null; }
  for (const s of p.spots) if (test(c, s.if)) return s.none ? null : s;
  if (st === 'locked' && c.chapter) return null;
  return p;
}
const views = {};
// いま、その土地に居るはずの人。返る物は台本の人物そのもの（居場所が移ったときは居場所だけ差し替えた写し）
export function activeCast(placeId, hour) {
  const h = hour == null ? (X.env ? X.env.time : 12) : hour; const o = [];
  for (const p of CASE_PEOPLE) { const w = whereabouts(p); if (!w || w.place !== placeId) continue; const hr = w.hours; if (hr && !(hr[0] <= hr[1] ? h >= hr[0] && h < hr[1] : h >= hr[0] || h < hr[1])) continue;
    if (w === p) o.push(p); else { const v = views[p.id] || (views[p.id] = Object.create(p)); v.place = w.place; v.at = w.at; v.hours = w.hours; o.push(v); } }
  return o;
}
export const isCasePerson = (p) => !!(p && personById[p.id]);

// ───────── 話す
export function talk(pid) {
  const p = personById[pid] || personById[pid.id]; if (!p) return false; const c = caseById[p.case], st = status(c); const say = (text, options) => X.ui.dialogue({ name: p.name, role: p.job, text, options });
  if (st === 'done') { const e = c.ends.find((q) => q.id === rec(c.id).end); const t = e.after[p.key]; say(t || p.talk.slice(-1)[0] || 'その節は、世話になりました。', [{ label: '別れる' }]); return true; }
  if (st !== 'open') {
    if (st === 'ready' && c.hook === p.key) { say(c.intro, [{ label: `話を引き受ける ― 「${c.title}」`, fn: () => { begin(c.id); talk(pid); } }, { label: 'いまは先を急ぐ' }]); return true; }
    p._i = ((p._i ?? -1) + 1) % Math.max(1, p.talk.length); say(p.talk[p._i] || '……', [{ label: '別れる' }]); return true;
  }
  const hi = p.hi.find((q) => test(c, q.if)); menu(c, p, hi ? hi.text : [p.talk[0] || '……']); return true;
}
function menu(c, p, text) {
  const r = rec(c.id), av = p.ask.filter((q) => test(c, q.if)); const fresh = av.filter((q) => !r.asked[p.key + q.n]), old = av.filter((q) => r.asked[p.key + q.n]); const o = [];
  const ans = (q) => { r.asked[p.key + q.n] = 1; gain(c, q.get); menu(c, p, q.a); };
  for (const e of c.ends) if (e.who === p.key && test(c, e.if)) o.push({ label: `◆ ${e.label}`, fn: () => confirmEnd(c, p, e) });
  for (const q of fresh.slice(0, 5)) o.push({ label: q.q, fn: () => ans(q) });
  if (held(c).length) o.push({ label: '証拠や聞き書きをつきつける', fn: () => thrustMenu(c, p, 0) });
  if (old.length) o.push({ label: 'もう一度聞く', fn: () => X.ui.dialogue({ name: p.name, role: p.job, text: '何をお尋ねで。', options: [...old.slice(-7).map((q) => ({ label: q.q, fn: () => ans(q) })), { label: '戻る', fn: () => menu(c, p, ['……']) }] }) });
  o.push({ label: '別れる' }); X.ui.dialogue({ name: p.name, role: p.job, text, options: o });
}
export function held(c) { const r = rec(c.id); return [...Object.keys(c.clues), ...Object.keys(c.facts)].filter((t) => has(r, t)); }
function thrustMenu(c, p, pg) {
  const l = held(c), n = 6, part = l.slice(pg * n, pg * n + n); const o = part.map((t) => ({ label: c.clues[t] ? `【証】${c.clues[t].name}` : `【聞】${nameOf(c, t)}：${c.facts[t].text.slice(0, 22)}…`, fn: () => thrust(c, p, t) }));
  if (l.length > n) o.push({ label: '次を繰る', fn: () => thrustMenu(c, p, (pg + 1) * n >= l.length ? 0 : pg + 1) }); o.push({ label: 'やめる', fn: () => menu(c, p, ['……']) });
  X.ui.dialogue({ name: p.name, role: p.job, text: 'どれをつきつけるか。', options: o });
}
const SHRUG = ['それが、どうかしましたか。', 'はて。私には何とも。', 'お役に立てる話は、ござりませんな。', '……それは、別のお人に聞きなされ。'];
export function thrust(c, p, t) { const x = p.thrust.find((q) => q.on.includes(t) && test(c, q.if)); if (!x) { menu(c, p, [SHRUG[(t.length + p.name.length) % SHRUG.length]]); return false; } X.audio && X.audio.ui('stamp'); gain(c, x.get); menu(c, p, x.a); return true; }
function confirmEnd(c, p, e) { X.ui.dialogue({ name: 'おまえ', role: '紀伊続風土記　書役', text: `「${e.label}」\n\nこれで決めれば、後戻りはできない。`, options: [{ label: '心を決める', fn: () => finish(c.id, e.id) }, { label: 'まだ考える', fn: () => menu(c, p, ['……']) }] }); }
export function finish(id, eid) {
  const c = caseById[id], e = c.ends.find((q) => q.id === eid), r = rec(id); r.end = eid; if (state.trackCase === id) state.trackCase = null; if (e.money && X.addMoney) X.addMoney(e.money); state.rep += e.rep; X.audio && X.audio.stinger('complete'); events.emit('case', { id, done: true, end: eid });
  if (X.ui) X.ui.dialogue({ name: c.title, role: '結び', text: e.text, options: [{ label: '帳面を閉じる', fn: () => { X.ui.toast(`事件帳に記した ― ${c.title}`, 'good'); } }] }); X.save && X.save();
}

// ───────── 証拠
export function liveClues() { const o = []; for (const c of active()) for (const q of Object.values(c.clues)) if (!has(rec(c.id), q.id) && test(c, q.if)) o.push({ case: c, clue: q }); return o; }
export function examine(c, q) { const r = rec(c.id); if (!r || r.k[q.id]) return; r.k[q.id] = 1; gain(c, q.get); X.audio && X.audio.ui('discover'); X.ui && X.ui.showEntry({ title: q.name, kind: '証', sub: c.title, body: q.text }); }

// ───────── 推理
export function answer(id, did, i) {
  const c = caseById[id], r = rec(id), d = c.deduce.find((q) => q.id === did); if (!r || r.end || has(r, did) || !test(c, d.need)) return null;
  if (i === d.a) { r.k[did] = 1; if (X.audio) X.audio.ui('stamp'); if (test(c, 'solved')) { X.audio && X.audio.stinger('discover'); X.ui && X.ui.toast('筋が一本につながった', 'good'); } events.emit('case', { id }); X.save && X.save(); return true; }
  r.miss++; X.audio && X.audio.ui('error'); return false;
}

// ───────── 目当て
export function goal(c) { const st = status(c); if (st === 'ready') return { text: `${c.cast[c.hook].name}に会う`, to: c.hook }; if (st !== 'open') return null; return c.goals.find((g) => test(c, g.if)) || null; }
export function targetOf(c) { // → { place, person?, clue?, label }
  const g = goal(c); if (!g) return null; if (g.to[0] === '@') return { place: g.to.slice(1), label: g.text };
  if (c.clues[g.to]) return { place: c.clues[g.to].place, clue: c.clues[g.to], label: g.text }; const p = c.cast[g.to]; if (!p) return null; const w = whereabouts(p); return w && { place: w.place, person: p, label: p.name };
}
export function track(id) { state.trackCase = state.trackCase === id ? null : id; events.emit('case', { id }); }
// 片づいた事件の噂、まだ知らぬ事件の噂
export function rumor(placeId, dist) {
  const near = []; for (const c of CASES) { const st = status(c); if (st === 'done') { const e = c.ends.find((q) => q.id === rec(c.id).end); if (e.rumor && dist(c.place, placeId) < 2600) near.push(e.rumor); } else if (st === 'ready' && !c.chapter && dist(c.place, placeId) < 3200) near.push({ c }); }
  if (!near.length) return null; return near[Math.floor(Math.random() * near.length)];
}
