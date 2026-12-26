// 建物と工作物。どれも「正面が -z、中心が原点、地面が y=0」の局所座標で組む。
import { signMat } from './kit.js';

const KEN = 1.82;
export const SHOPS = {
  kome: ['米', ['bale', 'bale', 'sack']], sake: ['酒', ['barrel', 'tokkuri', 'tokkuri']], shoyu: ['醤油', ['barrel', 'jar', 'tokkuri']], miso: ['味噌', ['tub', 'jar']],
  momen: ['木綿', ['cloth', 'cloth', 'cloth']], kusuri: ['薬', ['box', 'jar', 'box']], sakana: ['魚', ['fishbox', 'tub', 'fishbox']], yaoya: ['青物', ['basket', 'basket', 'veg']],
  meshi: ['めし', ['bowl', 'tokkuri', 'kettle']], udon: ['うどん', ['bowl', 'kettle']], mochi: ['名物餅', ['box', 'bowl']], sumi: ['炭', ['charcoal', 'charcoal']],
  aramono: ['荒物', ['basket', 'broom', 'bucket']], kasa: ['笠わらじ', ['kasa', 'waraji', 'kasa']], ryogae: ['両替', ['box']], tabako: ['たばこ', ['box', 'box']],
  shikki: ['漆器', ['bowl', 'box', 'bowl']], mikan: ['蜜柑', ['mikanbox', 'mikanbox', 'basket']], ume: ['梅干', ['jar', 'jar', 'tub']], katsuo: ['鰹節', ['box', 'fishbox']],
  kujira: ['鯨', ['tub', 'barrel']], darani: ['陀羅尼助', ['box', 'jar']], kuzu: ['吉野葛', ['box', 'sack']], oshiroi: ['伊勢白粉', ['box', 'box']],
  ofuda: ['御札', ['box']], toiya: ['問屋', ['bale', 'crate', 'crate']], cha: ['茶', ['jar', 'box']], kami: ['紙', ['box', 'box']], abura: ['油', ['jar', 'barrel']],
};

function posts(b, w, d, y0, h, t = 0.14, step = KEN) {
  const nx = Math.max(1, Math.round(w / step));
  for (let i = 0; i <= nx; i++) { const x = -w / 2 + (w * i) / nx; b.box('beam', x, y0, -d / 2, t, h, t); b.box('beam', x, y0, d / 2, t, h, t); }
  const nz = Math.max(1, Math.round(d / step));
  for (let i = 1; i < nz; i++) { const z = -d / 2 + (d * i) / nz; b.box('beam', -w / 2, y0, z, t, h, t); b.box('beam', w / 2, y0, z, t, h, t); }
}
// 石の土台（斜面でも地面に食い込むよう下へ深く）
function footing(b, w, d, top = 0.3, mat = 'stone') { b.box(mat, 0, -2.2, 0, w + 0.5, 2.2 + top, d + 0.5, 0, 0.03, 31); }

export const ST = {
  // ── 農家：茅葺きの寄棟、土壁、縁側
  minka(b, r, o = {}) {
    const w = o.w || KEN * (4 + Math.floor(r() * 2.2)), d = o.d || KEN * 3 + r() * 1.2, fy = 0.3, wh = 2.25;
    footing(b, w, d, fy); b.box('earth', 0, fy, 0, w, wh, d); posts(b, w, d, fy, wh);
    b.box('beam', 0, fy + wh - 0.14, -d / 2, w + 0.1, 0.16, 0.16); b.box('beam', 0, fy + wh - 0.14, d / 2, w + 0.1, 0.16, 0.16);
    const dx = -w / 2 + 1.2; b.panel('dark', dx, fy, -d / 2 - 0.03, 1.5, 1.85); b.panel('wood', dx + 1.15, fy, -d / 2 - 0.05, 0.8, 1.85);
    const sw = w - 3.2; b.panel('shoji', dx + 1.2 + sw / 2 + 0.6, fy + 0.45, -d / 2 - 0.03, sw, 1.4);
    b.box('woodH', dx + 1.2 + sw / 2 + 0.6, fy - 0.02, -d / 2 - 0.5, sw + 0.3, 0.1, 0.95); b.platform(dx + 1.2 + sw / 2 + 0.6, -d / 2 - 0.5, sw + 0.3, 0.95, fy + 0.08);
    for (let i = 0; i < 3; i++) b.box('beam', dx + 1.3 + (sw * i) / 2 + 0.5, 0, -d / 2 - 0.9, 0.1, fy, 0.1);
    b.panel('wood', 0, fy, d / 2 + 0.03, w * 0.5, 0.9, 2); b.panel('wood', -w / 2 - 0.03, fy, 0, d * 0.6, 0.9, 3);
    if (o.roof === 'board' || (o.roof !== 'thatch' && r() < 0.2)) { b.gable('ishioki', 0, fy + wh, 0, w, d, d * 0.26, 0.8, 0.1, 'wood', 0.6); }
    else { const rise = d * 0.62; b.hip('thatch', 0, fy + wh, 0, w, d, rise, 0.95, 0.5, 0.42); b.box('hiwada', 0, fy + wh + rise - 0.12, 0, Math.max(1.6, (w - d) + 1.0), 0.34, 0.9); for (let i = -1; i <= 1; i++) b.box('beam', i * Math.max(0.6, (w - d) / 2.4), fy + wh + rise + 0.18, 0, 0.14, 0.14, 1.3); }
    b.solid(0, 0, w + 0.2, d + 0.2, -1, 6, 'earth'); b.poi('door', dx, -d / 2 - 1.0, { home: true });
    b.prop('bucket', dx - 0.9, 0, -d / 2 - 0.6); if (r() < 0.7) b.prop('firewood', w / 2 + 0.5, 0, 0.5, 1.57); if (r() < 0.5) b.prop('jar', -w / 2 - 0.5, 0, -d / 2 + 0.6); if (r() < 0.5) b.prop('hoe', dx + 0.9, 0, -d / 2 - 0.25); if (r() < 0.4) b.prop('basket', w / 2 - 0.6, fy + 0.1, -d / 2 - 0.5);
    if (r() < 0.5) b.smoke(w * 0.2, fy + wh + d * 0.5, 0, 'smoke', 0.5);
    return { w, d };
  },
  // ── 町家：瓦の切妻・平入り、格子、暖簾、店先の床几
  machiya(b, r, o = {}) {
    const w = o.w || KEN * (3 + Math.floor(r() * 1.6)), d = o.d || KEN * 5 + r() * 2, y0 = 0.16, h1 = 2.5, two = o.two ?? r() < 0.65, h2 = two ? (o.tall ? 2.2 : 1.35) : 0;
    const q = (Math.abs(w * 73.13 + d * 131.7) % 1), wall = o.wall || (q < 0.45 ? 'wood' : q < 0.75 ? 'woodGrey' : 'yaki'), up = o.wall2 || ((q * 7.7) % 1 < 0.62 ? 'plaster' : 'earth');
    footing(b, w, d, y0, 'stoneFlat'); const shop = o.shop ? SHOPS[o.shop] : null, ox = -w * 0.14, ow = w * 0.56, kw = (w - ow) * 0.72, kx = w / 2 - (w - ow) * 0.3 - 0.1;
    if (!shop) b.box(wall, 0, y0, 0, w, h1, d); else { // 商いの家は、戸口と格子窓を本当に開けておく（中は shops.js が、近づいたときに建てる）
      b.box(wall, 0, y0, 0, w, h1, d, 0, 0, 62); const z = -d / 2, F = (a, c, y, h) => b.panel(wall, (a + c) / 2, y0 + y, z, c - a, h), xr = ox + ow / 2, k0 = kx - kw / 2, k1 = Math.min(w / 2 - 0.06, kx + kw / 2);
      F(-w / 2, ox - ow / 2, 0, 1.95); F(xr, k0, 0, 1.95); F(k0, k1, 0, 0.45); F(k0, k1, 1.9, 0.05); F(k1, w / 2, 0, 1.95); F(-w / 2, w / 2, 1.95, h1 - 1.95);
    }
    if (two) { b.box(up, 0, y0 + h1, 0, w, h2, d); if (o.tall) b.panel('shoji', 0, y0 + h1 + 0.3, -d / 2 - 0.03, w * 0.7, h2 - 0.6); else b.koshi(0, y0 + h1 + 0.36, -d / 2 - 0.04, w * 0.66, h2 - 0.66, (q * 3.3) % 1 < 0.55 ? { mat: up, gap: 0.13, bw: 0.06, bd: 0.07, rails: [] } : { gap: 0.11 }); if (o.tall) { b.box('woodH', 0, y0 + h1 - 0.05, -d / 2 - 0.45, w, 0.08, 0.9); for (let i = 0; i <= 6; i++) b.box('beam', -w / 2 + (w * i) / 6, y0 + h1, -d / 2 - 0.86, 0.06, 0.7, 0.06); b.box('beam', 0, y0 + h1 + 0.66, -d / 2 - 0.86, w, 0.07, 0.07); } }
    posts(b, w, d, y0, h1 + h2, 0.15, w);
    b.panel('dark', ox, y0, -d / 2 - 0.03, ow, 1.95); { b.koshi(kx, y0 + 0.45, -d / 2 - 0.09, kw, 1.45, { back: 'dark' }); b.box('stoneFlat', kx, y0 - 0.1, -d / 2 - 0.1, kw + 0.1, 0.42, 0.2); }
    b.shed('kawara', 0, y0 + 2.15, -d / 2 - 0.6, w + 0.3, 1.2, 0.38);
    const text = o.sign || (shop && shop[0]);
    if (text) { b.noren(signMat(text.length > 3 ? text.slice(0, 3) : text, 'noren').name, ox, y0 + 1.16, -d / 2 - 0.2, Math.min(ow * 0.96, 2.3), 0.84, 3, w); b.panel(signMat(text, 'board').name, w / 2 - 0.2, y0 + 1.5, -d / 2 - 1.5, 0.42, 1.25, 1, true); b.beam('beam', [w / 2 - 0.2, y0 + 2.78, -d / 2], [w / 2 - 0.2, y0 + 2.78, -d / 2 - 1.8], 0.07); }
    else if ((q * 5.1) % 1 < 0.5) b.noren(signMat('', 'noren').name, ox, y0 + 1.2, -d / 2 - 0.2, 1.5, 0.8, 3, w); else { b.panel('sudare', ox, y0 + 0.9, -d / 2 - 0.16, ow * 0.9, 1.05); b.beam('bamboo', [ox - ow * 0.46, y0 + 0.9, -d / 2 - 0.17], [ox + ow * 0.46, y0 + 0.9, -d / 2 - 0.17], 0.045); }
    if (shop) { // 店先の床几に品物を並べる。右は戸口へ通るために空けておく
      const sw = ow * 0.46, sx0 = ox - ow * 0.45 + sw / 2, big = { bale: 1, barrel: 1, crate: 1, tub: 1, fishbox: 1, mikanbox: 1, charcoal: 1 }, n = Math.min(shop[1].length, shop[1].some((g) => big[g]) ? 2 : 3);
      b.box('woodH', sx0, 0.42, -d / 2 - 0.75, sw, 0.07, 0.95); for (const sx of [-1, 1]) for (const sz of [-0.4, 0.4]) b.box('beam', sx0 + sx * sw * 0.44, 0, -d / 2 - 0.75 + sz, 0.07, 0.42, 0.07);
      b.platform(sx0, -d / 2 - 0.75, sw, 0.95, 0.49);
      shop[1].forEach((g, i) => { const a = r(), c = r(); if (i < n) b.prop(g, sx0 + (i - (n - 1) / 2) * (sw * 0.9 / n), 0.5, -d / 2 - 0.72 + (a - 0.5) * 0.3, c * 6); });
      b.poi('shop', ox, -d / 2 - 1.9, { shop: o.shop, text });
    }
    b.gable('kawara', 0, y0 + h1 + h2, 0, w, d, d * 0.22, 0.45, 0.14, two ? up : wall, 0.12);
    // 妻壁：貫・軒桁・腰の下見板押さえ・水切り。犬走りの石
    const wy = y0 + h1 + h2; for (const sx of [-1, 1]) { const x = sx * (w / 2 + 0.02); b.box('beam', x, wy - 0.12, 0, 0.13, 0.2, d); b.box('beam', x, y0 + h1 - 0.1, 0, 0.1, 0.16, d); b.box('beam', x, y0, 0, 0.12, 0.14, d); for (let i = 1; i < 4; i++) b.box('beam', x, y0, -d / 2 + d * i / 4, 0.1, h1 + h2, 0.13); b.box('beam', x, wy, 0, 0.1, d * 0.2, 0.13); b.box('beam', x, wy + d * 0.09, 0, 0.08, 0.12, d * 0.56);
      for (let i = 0; i < 9; i++) b.box('woodH', x + sx * 0.03, y0 + 0.16, -d / 2 + d * (i + 0.5) / 9, 0.035, h1 * 0.92, 0.035); if (two) for (const e of [-0.28, 0.2]) { b.panel('lattice', x + sx * 0.03, y0 + h1 + 0.35, d * e, 0.8, 0.62, sx > 0 ? 1 : 3); b.box('beam', x + sx * 0.05, y0 + h1 + 0.98, d * e, 0.1, 0.06, 0.95); } }
    b.box('beam', 0, y0 + 1.95, -d / 2 - 0.05, w, 0.14, 0.14); b.box('beam', 0, y0, -d / 2 - 0.04, w, 0.1, 0.14); b.box('stoneFlat', 0, -0.3, -d / 2 - 0.7, w, 0.38, 0.9);
    // 天水桶と手桶
    if (r() < 0.6) { const tx = -w / 2 + 0.5; b.prop('barrel', tx, 0, -d / 2 - 0.55); b.prop('bucket', tx, 0.95, -d / 2 - 0.55); }
    if (!shop) b.solid(0, 0, w, d, -1, 8, 'wood'); else {
      const T = 0.2, xl = ox - ow / 2, xr = ox + ow / 2, wall1 = (x0, x1, z0, z1, a = -1, c = 8) => b.solid((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, a, c, 'wood'); wall1(-w / 2, w / 2, d / 2 - T, d / 2); wall1(-w / 2, -w / 2 + T, -d / 2, d / 2); wall1(w / 2 - T, w / 2, -d / 2, d / 2);
      wall1(-w / 2, xl, -d / 2, -d / 2 + T); wall1(xr, w / 2, -d / 2, -d / 2 + T); wall1(-w / 2, w / 2, -d / 2, d / 2, y0 + 2.45, 8); wall1(xl, xr, -d / 2, -d / 2 + T); const door = b.solids[b.solids.length - 1];
      b.platform(0, 0, w - 0.1, d, y0 + 0.015); b.poi('room', 0, 0, { shop: o.shop, text, w, d, y0, ox, ow, kx, kw, wall, door }); }
    b.poi('door', ox, -d / 2 - 1.0, { home: true }); if (shop || q < 0.5) b.light(ox, 1.7, -d / 2 - 0.8, 0xffb070, 0.8);
    return { w, d };
  },
  // ── 土蔵
  kura(b, r, o = {}) {
    const w = o.w || 4.6 + r() * 1.6, d = o.d || 6 + r() * 2, h = 4.4 + r() * 0.8;
    footing(b, w, d, 0.2); b.box('namako', 0, 0.2, 0, w, 1.1, d); b.box('plaster', 0, 1.3, 0, w - 0.04, h - 1.1, d - 0.04);
    b.panel('dark', 0, 0.2, -d / 2 - 0.03, 1.2, 1.9); b.box('plaster', -0.95, 0.2, -d / 2 - 0.1, 0.5, 2.0, 0.16); b.box('plaster', 0.95, 0.2, -d / 2 - 0.1, 0.5, 2.0, 0.16);
    b.shed('kawara', 0, 2.3, -d / 2 - 0.4, 2.6, 0.8, 0.3); b.panel('dark', 0, h - 0.6, -d / 2 - 0.03, 0.6, 0.6); b.box('plaster', 0, h - 0.7, -d / 2 - 0.08, 0.9, 0.1, 0.14);
    b.gable('kawara', 0, h + 0.2, 0, w, d, w * 0.3, 0.3, 0.2, 'plaster', 0.25);
    // 水切り瓦（雨の多い紀州の蔵に多い）、鉢巻、折れ釘
    for (const y of [2.35, 3.35]) for (const [x, z, L, ry] of [[0, d / 2, w, 0], [-w / 2, 0, d, 1.5708], [w / 2, 0, d, -1.5708]]) { b.push(x, 0, z, ry === 0 ? 3.1416 : ry === 1.5708 ? 1.5708 : -1.5708); b.shed('kawara', 0, y, -0.12, L + 0.24, 0.24, 0.1, 0.04); b.pop(); }
    b.box('plaster', 0, h - 0.16, 0, w + 0.16, 0.36, d + 0.16); for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) b.beam('sumi', [sx * w / 2, 2.95, -d * 0.36 + d * 0.24 * i], [sx * (w / 2 + 0.16), 3.0, -d * 0.36 + d * 0.24 * i], 0.035);
    b.solid(0, 0, w, d, -1, 9, 'plaster'); return { w, d };
  },
  // ── 旅籠：総二階、欄干、行灯看板
  hatago(b, r, o = {}) {
    const w = o.w || KEN * 5, d = o.d || KEN * 6;
    ST.machiya(b, r, { w, d, two: true, tall: true, sign: o.sign || '御泊宿', wall2: 'wood' });
    const fx = w / 2 + 0.1;
    b.box('beam', -w / 2 + 0.7, 0, -d / 2 - 1.5, 0.12, 1.5, 0.12); b.box('paper', -w / 2 + 0.7, 1.5, -d / 2 - 1.5, 0.42, 0.62, 0.42); b.panel(signMat(o.name || '旅籠', 'lantern').name, -w / 2 + 0.7, 1.5, -d / 2 - 1.72, 0.4, 0.62, 0, true); b.hip('woodGrey', -w / 2 + 0.7, 2.14, -d / 2 - 1.5, 0.5, 0.5, 0.16, 0.12, 0, 0.04);
    b.light(-w / 2 + 0.7, 1.8, -d / 2 - 1.5, 0xffa050, 1.2);
    b.box('woodH', w * 0.2, 0.4, -d / 2 - 1.35, 1.8, 0.07, 0.5); for (const s of [-0.8, 0.8]) b.box('beam', w * 0.2 + s, 0, -d / 2 - 1.35, 0.07, 0.4, 0.4); b.platform(w * 0.2, -d / 2 - 1.35, 1.8, 0.5, 0.47);
    b.prop('tub', -w * 0.14 + 1.6, 0, -d / 2 - 0.9); b.prop('chochin', w / 2 - 0.9, 2.05, -d / 2 - 0.95); b.light(w / 2 - 0.9, 2.0, -d / 2 - 0.95, 0xff9040, 0.9);
    b.poi('inn', -w * 0.14, -d / 2 - 1.7, { name: o.name || '旅籠' }); b.poi('bench', w * 0.2, -d / 2 - 1.9);
    return { w: fx * 2, d };
  },
  // ── 茶屋：よしず張り、床几に緋毛氈、かまどの湯気
  chaya(b, r, o = {}) {
    const w = o.w || 5.2, d = o.d || 3.4, h = 2.2;
    for (const x of [-w / 2, 0, w / 2]) for (const z of [-d / 2, d / 2]) b.box('beam', x, 0, z, 0.12, h + (z > 0 ? 0.5 : 0), 0.12);
    b.panel('bamboo', 0, 0, d / 2, w, h + 0.4, 2); b.panel('bamboo', -w / 2, 0, 0, d, h, 3);
    if (o.roof === 'board') b.shed('ishioki', 0, h, 0, w + 1, d + 1.4, 0.6); else b.shed('thatch', 0, h - 0.05, 0, w + 1, d + 1.4, 0.75, 0.3);
    for (const x of [-w * 0.22, w * 0.25]) { b.box('woodH', x, 0.42, -d / 2 - 1.0, 1.7, 0.06, 0.7); b.box('redcloth', x, 0.48, -d / 2 - 1.0, 1.5, 0.02, 0.72); for (const s of [-0.75, 0.75]) b.box('beam', x + s, 0, -d / 2 - 1.0, 0.06, 0.42, 0.5); b.platform(x, -d / 2 - 1.0, 1.7, 0.7, 0.5); b.poi('bench', x, -d / 2 - 1.6); }
    b.box('earth', w * 0.3, 0, d / 2 - 0.7, 1.0, 0.7, 0.8); b.prop('kettle', w * 0.3, 0.7, d / 2 - 0.7); b.smoke(w * 0.3, 1.1, d / 2 - 0.7, 'steam', 0.6);
    b.box('woodH', -w * 0.25, 0.75, d / 2 - 0.5, 1.6, 0.05, 0.5); b.prop('bowl', -w * 0.4, 0.8, d / 2 - 0.5); b.prop('bowl', -w * 0.2, 0.8, d / 2 - 0.5); b.prop('tokkuri', -w * 0.05, 0.8, d / 2 - 0.5);
    b.box('beam', w / 2 + 0.7, 0, -d / 2 - 0.6, 0.07, 2.9, 0.07); b.panel(signMat(o.sign || '御休処', 'flag').name, w / 2 + 0.7, 1.55, -d / 2 - 0.84, 0.46, 1.3, 1, true);
    b.solid(w * 0.3, d / 2 - 0.7, 1.0, 0.8, 0, 0.9, 'earth'); b.solid(0, d / 2, w, 0.2, 0, 3, 'bamboo');
    b.poi('chaya', 0, -d / 2 - 0.2, { sign: o.sign || '御休処' }); b.prop('bucket', -w / 2 + 0.4, 0, -d / 2 + 0.4);
    return { w, d };
  },
  // ── 鳥居。style: 'myojin'（朱・反り）'shinmei'（白木・直線）'stone'
  torii(b, r, o = {}) {
    const s = o.s || 1, st = o.style || 'myojin', mat = st === 'shinmei' ? 'woodNew' : st === 'stone' ? 'stoneFlat' : 'vermilion', w = 3.6 * s, h = 4.4 * s, t = 0.34 * s;
    for (const x of [-w / 2, w / 2]) { b.cyl(mat, x, 0, 0, t * 0.55, t * 0.46, h, 16, false); if (st === 'myojin') b.cyl('sumi', x, -0.9, 0, t * 0.64, t * 0.6, 0.5 * s + 0.9, 16, true); else b.cyl(st === 'stone' ? mat : 'stoneFlat', x, -0.9, 0, t * 0.75, t * 0.68, 0.98, 14); }
    b.box(mat, 0, h * 0.76, 0, w + 0.9 * s, t * 0.6, t * 0.5);
    if (st === 'shinmei') b.box(mat, 0, h, 0, w + 1.6 * s, t * 0.7, t * 0.7);
    else { b.box(mat, 0, h - 0.02, 0, w + 1.7 * s, t * 0.55, t * 0.7); b.box(st === 'stone' ? mat : 'sumi', 0, h + t * 0.5, 0, w + 2.1 * s, t * 0.5, t * 0.9); for (const sx of [-1, 1]) b.box(st === 'stone' ? mat : 'sumi', sx * (w / 2 + 1.0 * s), h + t * 0.62, 0, 0.5 * s, t * 0.5, t * 0.9, 0, 0); b.box(mat, 0, h * 0.76 + t * 0.6, 0, t * 0.9, h * 0.24 - t * 0.6, t * 0.3); }
    b.solid(-w / 2, 0, t, t, 0, h, st === 'stone' ? 'stone' : 'wood'); b.solid(w / 2, 0, t, t, 0, h, st === 'stone' ? 'stone' : 'wood');
    if (o.rope) { b.beam('rope', [-w / 2, h * 0.7, -0.05], [w / 2, h * 0.7, -0.05], 0.12 * s); for (let i = 1; i < 5; i++) b.panel('white', -w / 2 + (w * i) / 5, h * 0.7 - 0.5, -0.08, 0.14, 0.44); }
  },
  // ── 石灯籠
  toro(b, r, o = {}) {
    const s = o.s || 1; const m = o.mat || 'moss';
    b.cyl(m, 0, -0.6, 0, 0.36 * s, 0.3 * s, 0.6 + 0.2 * s, 6); b.cyl(m, 0, 0.2 * s, 0, 0.13 * s, 0.12 * s, 0.85 * s, 6, false); b.cyl(m, 0, 1.05 * s, 0, 0.16 * s, 0.3 * s, 0.14 * s, 6);
    b.box('paper', 0, 1.19 * s, 0, 0.3 * s, 0.3 * s, 0.3 * s); b.cyl(m, 0, 1.49 * s, 0, 0.44 * s, 0.1 * s, 0.26 * s, 6); b.ball(m, 0, 1.82 * s, 0, 0.09 * s);
    b.solid(0, 0, 0.5 * s, 0.5 * s, 0, 1.8 * s, 'stone'); if (o.light !== false) b.light(0, 1.3 * s, 0, 0xffa860, 0.6);
  },
  // ── 社殿（本殿）。style: 'kumano'（朱と白、檜皮）'shinmei'（白木、茅、千木）'plain'
  honden(b, r, o = {}) {
    const s = o.s || 1, st = o.style || 'kumano', w = 4.2 * s, d = 3.6 * s, base = 1.1 * s, h = 2.4 * s;
    const body = st === 'shinmei' ? 'woodNew' : st === 'kumano' ? 'vermilion' : 'wood', roof = st === 'shinmei' ? 'thatch' : 'hiwada';
    b.box('stone', 0, -1.5, 0, w + 2.4, 1.5 + base * 0.5, d + 2.4, 0, 0.05); b.platform(0, 0, w + 2.4, d + 2.4, base * 0.5);
    for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) b.cyl(body, x, base * 0.5, z, 0.14 * s, 0.14 * s, h + base * 0.5, 8, false);
    b.box('woodH', 0, base, 0, w + 1.1 * s, 0.12, d + 1.1 * s); b.box(st === 'kumano' ? 'plaster' : body, 0, base + 0.12, 0, w, h, d);
    b.panel(st === 'shinmei' ? 'woodNew' : 'lattice', 0, base + 0.12, -d / 2 - 0.03, w * 0.5, h * 0.8); for (const sx of [-1, 1]) b.box(body, sx * w * 0.27, base + 0.12, -d / 2 - 0.03, 0.12, h, 0.1);
    b.stairs('woodH', 0, base * 0.5, -d / 2 - 0.55 * s - 4 * 0.3, 1.8 * s, 4, (base * 0.5 + 0.12) / 4, 0.3);
    for (let i = 0; i <= 8; i++) for (const sx of [-1, 1]) if (Math.abs(-w / 2 - 0.5 + ((w + 1) * i) / 8) > 1.0 * s) b.box(body, -w / 2 - 0.5 * s + ((w + 1 * s) * i) / 8, base + 0.12, -d / 2 - 0.5 * s, 0.07, 0.6, 0.07);
    if (st === 'shinmei') { b.gable(roof, 0, base + h + 0.1, 0, w, d, d * 0.42, 0.9, 0.34, body, 0.8); for (const sx of [-1, 1]) { b.beam('woodNew', [sx * (w / 2 + 0.75), base + h + d * 0.2, -d * 0.2], [sx * (w / 2 + 0.75), base + h + d * 0.42 + 1.0, d * 0.32], 0.12); b.beam('woodNew', [sx * (w / 2 + 0.75), base + h + d * 0.2, d * 0.2], [sx * (w / 2 + 0.75), base + h + d * 0.42 + 1.0, -d * 0.32], 0.12); } for (let i = -2; i <= 2; i++) b.cyl('woodNew', i * w * 0.2, base + h + d * 0.42 + 0.1, -0.35, 0.12, 0.12, 0.0, 6), b.beam('woodNew', [i * w * 0.2, base + h + d * 0.42 + 0.22, -0.4], [i * w * 0.2, base + h + d * 0.42 + 0.22, 0.4], 0.2); b.box('gold', 0, base + h + d * 0.42 + 0.05, 0, w + 1.5, 0.1, 0.14); }
    else { // 流造：手前の屋根を長く伸ばす
      const ry = base + h + 0.1, rise = d * 0.5, x0 = -w / 2 - 0.9, x1 = w / 2 + 0.9;
      b.quad(roof, [x0, ry - 0.5, -d / 2 - 1.9 * s], [x1, ry - 0.5, -d / 2 - 1.9 * s], [x1, ry + rise, 0.1], [x0, ry + rise, 0.1]);
      b.quad(roof, [x1, ry - 0.25, d / 2 + 0.8], [x0, ry - 0.25, d / 2 + 0.8], [x0, ry + rise, 0.1], [x1, ry + rise, 0.1]);
      b.quad('beam', [x0, ry - 0.62, -d / 2 - 1.9 * s], [x1, ry - 0.62, -d / 2 - 1.9 * s], [x1, ry - 0.5, -d / 2 - 1.9 * s], [x0, ry - 0.5, -d / 2 - 1.9 * s]);
      for (const xe of [-w / 2, w / 2]) b.tri(st === 'kumano' ? 'plaster' : body, [xe, ry, -d / 2], [xe, ry, d / 2], [xe, ry + rise - 0.1, 0.1]);
      b.box('gold', 0, ry + rise - 0.05, 0.1, w + 2.0, 0.16, 0.24); for (const sx of [-1, 1]) for (const z of [-d / 2 - 1.5 * s]) b.cyl(body, sx * w * 0.36, base * 0.5, z, 0.11 * s, 0.11 * s, h + base * 0.5 - 0.3, 8, false);
    }
    b.solid(0, 0, w, d, 0, base + h + 3, 'wood'); b.poi('altar', 0, -d / 2 - 2.4 * s, { kind: 'shrine' });
    return { w: w + 2.4, d: d + 2.4 };
  },
  // ── 拝殿：吹き放ちの建物に鈴と賽銭箱
  haiden(b, r, o = {}) {
    const s = o.s || 1, w = 6.4 * s, d = 4 * s, h = 2.7 * s, body = o.style === 'shinmei' ? 'woodNew' : o.style === 'kumano' ? 'vermilion' : 'wood';
    b.box('stone', 0, -1.5, 0, w + 1.2, 1.9, d + 1.2, 0, 0.05); b.platform(0, 0, w + 1.2, d + 1.2, 0.4); b.box('woodH', 0, 0.4, 0, w, 0.1, d);
    for (const x of [-w / 2, -w / 6, w / 6, w / 2]) for (const z of [-d / 2, d / 2]) b.cyl(body, x, 0.4, z, 0.13 * s, 0.13 * s, h, 8, false);
    b.box(body, 0, 0.4 + h - 0.3, -d / 2, w, 0.26, 0.16); b.box(body, 0, 0.4 + h - 0.3, d / 2, w, 0.26, 0.16); b.panel(o.style === 'kumano' ? 'plaster' : 'wood', 0, 0.4, d / 2, w, h, 2);
    b.hip(o.style === 'shinmei' ? 'thatch' : 'hiwada', 0, 0.4 + h, 0, w, d, d * 0.5, 1.1 * s, 0.5, 0.3);
    b.stairs('stoneFlat', 0, 0, -d / 2 - 0.6 - 0.6, 2.6 * s, 2, 0.2, 0.3);
    b.prop('saisen', 0, 0.5, -d / 2 + 0.5); b.prop('suzu', 0, 0.4 + h - 0.45, -d / 2 + 0.1, 0, { len: h - 1.2 });
    b.solid(0, d / 2, w, 0.3, 0, h + 2, 'wood'); b.poi('altar', 0, -d / 2 - 1.6, { kind: 'shrine', stamp: o.stamp });
    return { w: w + 1.2, d: d + 1.2 };
  },
  temizuya(b, r, o = {}) {
    for (const x of [-1, 1]) for (const z of [-0.7, 0.7]) b.cyl('wood', x, 0, z, 0.08, 0.08, 2.1, 6, false);
    b.gable('hiwada', 0, 2.1, 0, 2.2, 1.6, 0.6, 0.5, 0.1, null, 0.4); b.box('moss', 0, 0, 0, 1.5, 0.6, 0.8); b.flat('pond', 0, 0.56, 0, 1.2, 0.5); b.prop('ladle', 0.2, 0.62, -0.3); b.prop('ladle', -0.3, 0.62, -0.3, 0.4);
    b.solid(0, 0, 1.5, 0.8, 0, 0.7, 'stone'); b.poi('water', 0, -1.0);
  },
  // ── 寺の本堂：入母屋風の大屋根（寄棟を二段に重ねて反りを見せる）
  hondo(b, r, o = {}) {
    const s = o.s || 1, w = 10 * s, d = 8 * s, base = 1.0 * s, h = 3.4 * s, roof = o.roof || 'kawara', body = o.body || 'wood';
    b.box('stone', 0, -2, 0, w + 3.2, 2 + base, d + 3.2, 0, 0.04); b.platform(0, 0, w + 3.2, d + 3.2, base);
    b.box('woodH', 0, base, 0, w + 2.2 * s, 0.12, d + 2.2 * s); b.platform(0, 0, w + 2.2 * s, d + 2.2 * s, base + 0.12);
    b.box(body, 0, base + 0.12, 0, w, h, d); posts(b, w, d, base + 0.12, h, 0.22 * s, 2.4 * s);
    for (let i = -2; i <= 2; i++) b.panel(i === 0 ? 'dark' : 'lattice', (i * w) / 5.4, base + 0.12, -d / 2 - 0.04, w / 6, h * 0.72);
    for (let i = -1; i <= 1; i += 2) b.panel('shoji', (i * w) / 2.6, base + 0.5, -d / 2 - 0.04, w / 8, h * 0.5);
    const cols = Math.round(w / 2.4); for (let i = 0; i <= cols; i++) { const x = -w / 2 - 0.9 * s + ((w + 1.8 * s) * i) / cols; b.cyl(body, x, base + 0.12, -d / 2 - 0.9 * s, 0.14 * s, 0.14 * s, h - 0.1, 8, false); if (Math.abs(x) > 1.6 * s) { b.box('beam', x, base + 0.12, -d / 2 - 1.05 * s, 0.07, 0.75, 0.07); } }
    b.box('beam', -w * 0.32, base + 0.8, -d / 2 - 1.05 * s, w * 0.34, 0.08, 0.08); b.box('beam', w * 0.32, base + 0.8, -d / 2 - 1.05 * s, w * 0.34, 0.08, 0.08);
    const ry = base + h + 0.12; b.hip(roof, 0, ry, 0, w + 1.8 * s, d + 1.8 * s, 1.2 * s, 1.3 * s, 0.6, 0.3);
    b.gable(roof, 0, ry + 0.9 * s, 0, w * 0.62, d * 0.72, d * 0.36, 0.5, 0.3, 'plaster', 0.5); b.box(roof, 0, ry + 0.9 * s + d * 0.36 - 0.08, 0, w * 0.62 + 1.4, 0.32, 0.5);
    b.stairs('stoneFlat', 0, 0, -d / 2 - 1.1 * s - 0.2 - 5 * 0.36, 3.6 * s, 5, (base + 0.12) / 5, 0.36);
    b.prop('saisen', 0, base + 0.14, -d / 2 - 0.5 * s); b.prop('waniguchi', 0, base + h - 0.5, -d / 2 - 0.75 * s, 0, { len: h - 1.6 });
    b.prop('koro', 0, 0, -d / 2 - 4.2 * s); b.smoke(0, 1.1, -d / 2 - 4.2 * s, 'incense', 0.5);
    b.solid(0, 0, w, d, 0, ry + 6, 'wood'); b.poi('altar', 0, -d / 2 - 2.8 * s, { kind: 'temple', stamp: o.stamp });
    return { w: w + 3.2, d: d + 3.2 };
  },
  // ── 鐘楼：撞ける鐘
  shoro(b, r, o = {}) {
    const s = o.s || 1;
    b.box('stone', 0, -1, 0, 4.4 * s, 1.9, 4.4 * s, 0, 0.14); b.platform(0, 0, 4.0 * s, 4.0 * s, 0.9);
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.beam('wood', [x * 1.5 * s, 0.9, z * 1.5 * s], [x * 1.25 * s, 4.2 * s, z * 1.25 * s], 0.24 * s);
    b.box('beam', 0, 3.9 * s, 0, 3.0 * s, 0.2, 0.2); b.box('beam', 0, 3.9 * s, 0, 0.2, 0.2, 3.0 * s);
    b.hip(o.roof || 'kawara', 0, 4.2 * s, 0, 3.0 * s, 3.0 * s, 1.3 * s, 1.0 * s, 0, 0.22);
    b.prop('bonsho', 0, 3.85 * s, 0, 0, { s }); b.stairs('stoneFlat', 0, 0, -2.2 * s - 3 * 0.3, 1.4, 3, 0.3, 0.3);
    b.solid(0, 0, 0.9 * s, 0.9 * s, 0.9, 3.5 * s, 'bronze'); b.poi('bell', 0, -1.9 * s, null, 0.9);
  },
  // ── 塔。tiers 層。多宝塔は tahoto
  pagoda(b, r, o = {}) {
    const n = o.tiers || 3, s = o.s || 1, body = o.body || 'vermilion', roof = o.roof || 'hiwada'; let y = 0.7, w = 4.4 * s;
    b.box('stone', 0, -1.5, 0, w + 2.4, 2.2, w + 2.4, 0, 0.05); b.platform(0, 0, w + 2.4, w + 2.4, 0.7);
    for (let i = 0; i < n; i++) {
      const h = (i === 0 ? 2.6 : 1.7) * s; b.box(i === 0 ? body : 'plaster', 0, y, 0, w, h, w); posts(b, w, w, y, h, 0.16 * s, w / 3);
      if (i === 0) for (let f = 0; f < 4; f++) b.panel('dark', f === 1 ? w / 2 + 0.03 : f === 3 ? -w / 2 - 0.03 : 0, y, f === 0 ? -w / 2 - 0.03 : f === 2 ? w / 2 + 0.03 : 0, w * 0.3, h * 0.75, f);
      y += h; b.hip(roof, 0, y, 0, w, w, 0.75 * s, 1.5 * s * (1 - i * 0.07), 0, 0.2); y += 0.45 * s; w *= 0.84;
    }
    b.cyl('bronze', 0, y, 0, 0.1 * s, 0.05 * s, 3.2 * s, 6); for (let i = 0; i < 5; i++) b.cyl('bronze', 0, y + (0.8 + i * 0.42) * s, 0, 0.3 * s, 0.3 * s, 0.06, 8);
    b.solid(0, 0, 4.4 * s, 4.4 * s, 0, y, 'wood'); return { w: 4.4 * s + 2.4, d: 4.4 * s + 2.4, h: y + 3.2 * s };
  },
  tahoto(b, r, o = {}) {
    const s = o.s || 1, w = 9 * s;
    b.box('stone', 0, -2, 0, w + 3, 3.0, w + 3, 0, 0.05); b.platform(0, 0, w + 3, w + 3, 1.0);
    b.box('plaster', 0, 1.0, 0, w, 4.2 * s, w); posts(b, w, w, 1.0, 4.2 * s, 0.3 * s, w / 5);
    for (const m of ['vermilion']) for (let f = 0; f < 4; f++) for (let i = -2; i <= 2; i++) { const c = (i * w) / 5; b.panel(i === 0 ? 'dark' : 'vermilion', f === 1 ? w / 2 + 0.04 : f === 3 ? -w / 2 - 0.04 : c, 1.0, f === 0 ? -w / 2 - 0.04 : f === 2 ? w / 2 + 0.04 : c, w / 5 - 0.5 * s, 3.0 * s, f); }
    let y = 1.0 + 4.2 * s; b.hip('hiwada', 0, y, 0, w, w, 1.3 * s, 2.2 * s, 0, 0.3);
    b.cyl('plaster', 0, y + 0.6 * s, 0, w * 0.34, w * 0.2, 1.6 * s, 16, false); b.cyl('vermilion', 0, y + 2.2 * s, 0, w * 0.2, w * 0.2, 2.6 * s, 16, false);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; b.cyl('vermilion', Math.cos(a) * w * 0.27, y + 2.2 * s, Math.sin(a) * w * 0.27, 0.12 * s, 0.12 * s, 2.6 * s, 6, false); }
    y += 4.8 * s; b.hip('hiwada', 0, y, 0, w * 0.56, w * 0.56, 1.5 * s, 2.4 * s, 0, 0.3);
    b.cyl('bronze', 0, y + 1.4 * s, 0, 0.16 * s, 0.06 * s, 5 * s, 6); for (let i = 0; i < 7; i++) b.cyl('gold', 0, y + (2.4 + i * 0.44) * s, 0, 0.42 * s, 0.42 * s, 0.07, 10);
    b.stairs('stoneFlat', 0, 0, -w / 2 - 1.5 - 5 * 0.34, 4 * s, 5, 0.2, 0.34);
    b.solid(0, 0, w, w, 0, y + 6, 'wood'); b.poi('altar', 0, -w / 2 - 3.4, { kind: 'temple', stamp: o.stamp }); return { w: w + 3, d: w + 3 };
  },
  // ── 山門（二重門）
  sanmon(b, r, o = {}) {
    const s = o.s || 1, w = 9 * s, d = 4.2 * s, h = 4.2 * s, body = o.body || 'wood';
    for (const x of [-w / 2, -w / 6, w / 6, w / 2]) for (const z of [-d / 2, d / 2]) { b.cyl(body, x, 0, z, 0.26 * s, 0.24 * s, h, 10, false); b.solid(x, z, 0.55 * s, 0.55 * s, 0, h, 'wood'); }
    b.panel(body, -w / 3, 0, 0, w / 3, h, 0); b.panel(body, w / 3, 0, 0, w / 3, h, 0); b.box(body, -w / 3, 0, d / 4, w / 3 - 0.5, h * 0.8, 0.1); b.box(body, w / 3, 0, d / 4, w / 3 - 0.5, h * 0.8, 0.1);
    b.solid(-w / 3, 0, w / 3, d, 0, h, 'wood'); b.solid(w / 3, 0, w / 3, d, 0, h, 'wood');
    b.box('beam', 0, h - 0.3, 0, w + 0.6, 0.4, d + 0.4); b.hip(o.roof || 'kawara', 0, h + 0.1, 0, w, d, 0.9 * s, 1.6 * s, 0.6, 0.28);
    if (o.two !== false) { b.box(body === 'vermilion' ? 'plaster' : body, 0, h + 0.7 * s, 0, w * 0.8, 2.2 * s, d * 0.8); posts(b, w * 0.8, d * 0.8, h + 0.7 * s, 2.2 * s, 0.2 * s, w * 0.2); b.hip(o.roof || 'kawara', 0, h + 2.9 * s, 0, w * 0.8, d * 0.8, 1.5 * s, 1.7 * s, 0.6, 0.3); b.gable(o.roof || 'kawara', 0, h + 3.9 * s, 0, w * 0.5, d * 0.6, d * 0.3, 0.4, 0.3, 'plaster', 0.4); }
    if (o.sign) b.panel(signMat(o.sign, 'wide').name, 0, h - 1.1, -d / 2 - 0.35, 2.4 * s, 0.9 * s, 0, true);
    return { w, d };
  },
  // ── 城の天守：石垣の上に白壁の層を重ねる
  tenshu(b, r, o = {}) {
    const tiers = o.tiers || 3, s = o.s || 1, bh = o.base || 6; let w = 15 * s, d = 12 * s, y = bh;
    b.box('stone', 0, -3, 0, w + 5, bh + 3, d + 5, 0, 0.16); b.solid(0, 0, w + 5, d + 5, -3, bh, 'stone');
    for (let i = 0; i < tiers; i++) {
      const h = (i === 0 ? 3.6 : 3.0) * s; b.box(o.black ? 'wood' : 'plaster', 0, y, 0, w, h, d); if (!o.black) b.box('namako', 0, y, 0, w + 0.05, 0.8, d + 0.05);
      for (let k = -2; k <= 2; k++) { b.panel('dark', (k * w) / 5.5, y + h * 0.45, -d / 2 - 0.04, 0.7, 0.9); b.panel('dark', (k * w) / 5.5, y + h * 0.45, d / 2 + 0.04, 0.7, 0.9, 2); }
      y += h;
      if (i < tiers - 1) { b.hip('kawara', 0, y, 0, w, d, 1.5 * s, 1.5 * s, 0.9, 0.3); b.gable('kawara', 0, y + 0.2, -d / 2 - 0.2, w * 0.3, 2.6 * s, 1.5 * s, 0.1, 0.2, 'plaster', 0.3); y += 0.5 * s; w *= 0.76; d *= 0.76; }
    }
    b.hip('kawara', 0, y, 0, w, d, 1.2 * s, 1.5 * s, 0.6, 0.3); b.gable('kawara', 0, y + 0.9 * s, 0, w * 0.75, d * 0.8, d * 0.34, 0.5, 0.3, 'plaster', 0.5);
    for (const sx of [-1, 1]) b.box('gold', sx * (w * 0.375 + 0.3), y + 0.9 * s + d * 0.34, 0, 0.3, 0.7, 0.2);
    return { w: 15 * s + 5, d: 12 * s + 5 };
  },
  // ── 土塀・石垣・柵
  dobei(b, len, o = {}) { b.box('stone', 0, -1.5, 0, len, 1.9, 0.9, 0, 0.05); b.box('plaster', 0, 0.4, 0, len, 1.46, 0.46); b.gable('kawara', 0, 1.92, 0, len, 0.5, 0.28, 0.25, 0.1, null, 0); b.solid(0, 0, len, 0.7, -1, 2.4, 'plaster'); },
  ishigaki(b, len, h, depth = 1.2) { b.box('stone', 0, -1.5, 0, len, h + 1.5, depth, 0, 0.12); b.solid(0, 0, len, depth, -1.5, h, 'stone'); },
  fence(b, len, mat = 'bamboo', h = 1.3) { b.panel(mat, 0, 0, 0, len, h, 0); for (let i = 0; i <= Math.ceil(len / 1.8); i++) b.box('beam', -len / 2 + (len * i) / Math.ceil(len / 1.8), 0, 0, 0.08, h + 0.1, 0.08); b.solid(0, 0, len, 0.15, 0, h, mat === 'bamboo' ? 'bamboo' : 'wood'); },
  // ── 門（薬医門）
  gate(b, r, o = {}) {
    const w = o.w || 3.2, h = 2.9;
    for (const x of [-w / 2, w / 2]) { b.box('beam', x, 0, 0, 0.3, h, 0.3); b.box('beam', x, 0, 1.0, 0.2, h - 0.3, 0.2); b.solid(x, 0.4, 0.4, 1.2, 0, h, 'wood'); }
    b.box('beam', 0, h - 0.3, 0, w + 0.8, 0.3, 0.24); b.gable(o.roof || 'kawara', 0, h, 0.4, w + 0.6, 1.8, 0.7, 0.5, 0.16, 'wood', 0.3);
    if (o.sign) b.panel(signMat(o.sign, 'board').name, -w / 2 - 0.05, 1.0, -0.2, 0.34, 1.5, 0, true);
  },
  // ── 井戸
  ido(b, r) {
    b.box('stone', 0, 0, 0, 1.3, 0.75, 1.3); b.box('dark', 0, 0.74, 0, 0.95, 0.03, 0.95); for (const x of [-0.8, 0.8]) b.box('beam', x, 0, 0, 0.12, 2.5, 0.12);
    b.box('beam', 0, 2.38, 0, 1.9, 0.12, 0.12); b.gable('woodGrey', 0, 2.5, 0, 1.9, 1.3, 0.4, 0.3, 0.06, null, 0.2); b.beam('rope', [0, 2.4, 0], [0.3, 0.9, -0.4], 0.035);
    b.prop('bucket', 0.4, 0.76, -0.4); b.prop('bucket', -1.1, 0, -0.5); b.solid(0, 0, 1.3, 1.3, 0, 0.9, 'stone'); b.poi('well', 0, -1.3);
  },
  // ── 稲架（はさ）：刈った稲を干す
  hasa(b, r, o = {}) {
    const len = o.len || 6;
    for (let i = 0; i <= 2; i++) { const x = -len / 2 + (len * i) / 2; b.beam('beam', [x - 0.5, 0, 0], [x, 1.9, 0], 0.07); b.beam('beam', [x + 0.5, 0, 0], [x, 1.9, 0], 0.07); }
    b.beam('bamboo', [-len / 2 - 0.3, 1.85, 0], [len / 2 + 0.3, 1.85, 0], 0.07);
    for (let i = 0; i < len / 0.42; i++) b.box('straw', -len / 2 + 0.2 + i * 0.42, 0.95, 0, 0.34, 0.9, 0.3);
    b.solid(0, 0, len, 0.4, 0, 1.9, 'straw');
  },
  // ── 高札場
  kosatsu(b, r, o = {}) {
    b.box('stone', 0, 0, 0, 3.4, 0.5, 1.4, 0, 0.1); for (const x of [-1.3, 1.3]) b.box('beam', x, 0.5, 0, 0.16, 2.6, 0.16);
    b.gable('woodGrey', 0, 3.1, 0, 3.0, 1.0, 0.4, 0.35, 0.07, null, 0.3);
    ['定', '火の用心', '切支丹'].forEach((t, i) => b.panel(signMat(t, 'wide').name, -0.85 + i * 0.85, 1.5, -0.1, 0.78, 0.5, 0, true));
    b.panel(signMat('御公儀高札', 'wide').name, 0, 2.2, -0.1, 2.3, 0.5, 0, true);
    ST.fence(b, 3.6, 'wood', 0.7); b.solid(0, 0, 3.4, 1.4, 0, 3, 'wood'); b.poi('survey', 0, -1.6, { f: 'kosatsu' });
  },
  // ── 道標・町石・一里塚・地蔵
  dohyo(b, r, o = {}) { b.box('stoneFlat', 0, -0.7, 0, 0.34, 1.95, 0.34, 0, 0.03); for (let i = 0; i < 4; i++) { const a = i * 1.57 + r(); b.ball('moss', Math.cos(a) * 0.32, 0.02, Math.sin(a) * 0.32, 0.12 + r() * 0.1, 0.09, 0.13, i % 3); } b.panel(signMat(o.text || '右くまの道', 'stone').name, 0, 0.2, -0.175, 0.3, 1.0, 0, true); b.solid(0, 0, 0.4, 0.4, 0, 1.25, 'stone'); b.poi('survey', 0, -1.0, { f: 'dohyo' }); },
  choishi(b, r, o = {}) { // 五輪塔の形をした町石
    b.box('moss', 0, 0, 0, 0.32, 1.7, 0.32); b.ball('moss', 0, 1.88, 0, 0.2); b.cyl('moss', 0, 2.02, 0, 0.26, 0.02, 0.24, 4); b.ball('moss', 0, 2.34, 0, 0.11, 0.13);
    b.panel(signMat(o.text || '一町', 'stone').name, 0, 0.5, -0.165, 0.28, 1.1, 0, true); b.solid(0, 0, 0.36, 0.36, 0, 2.3, 'stone');
  },
  ichirizuka(b, r, o = {}) {
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28 + r() * 0.3; b.ball('moss', Math.cos(a) * 2.7, 0.12, Math.sin(a) * 2.7, 0.55 + r() * 0.3, 0.42, 0.5, i % 3); } // 塚の裾を石で留める
    b.cyl('soil', 0, -0.6, 0, 3.0, 1.5, 1.9, 16); { const w = b.w(0, 1.1, 0); b.trees.push({ id: 'matsu', x: w[0], y: w[1], z: w[2], s: 1.0 + r() * 0.2, r: r() * 6.28 }); }
    b.box('woodNew', 2.4, -0.5, -1.2, 0.14, 2.0, 0.14); b.panel(signMat(o.text || '一里塚', 'board').name, 2.4, 0.7, -1.28, 0.3, 0.8, 0, true);
    b.solid(0, 0, 3.4, 3.4, 0, 1.4, 'earth'); b.poi('survey', 2.4, -2.2, { f: 'ichirizuka' });
  },
  jizo(b, r, o = {}) {
    const n = o.n || 1;
    for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.62; b.box('moss', x, 0, 0, 0.42, 0.2, 0.4); b.cyl('moss', x, 0.2, 0, 0.17, 0.13, 0.6, 7, false); b.ball('moss', x, 0.94, 0, 0.15); b.panel('redcloth', x, 0.58, -0.17, 0.26, 0.22, 0); }
    if (o.roof) { for (const x of [-n * 0.36, n * 0.36]) for (const z of [-0.3, 0.3]) b.box('beam', x, 0, z, 0.07, 1.4, 0.07); b.gable('woodGrey', 0, 1.4, 0, n * 0.72, 0.6, 0.3, 0.3, 0.05, null, 0.2); }
    b.prop('cup', 0.1, 0.02, -0.42); if (r() < 0.6) b.prop('mikan1', -0.15, 0.02, -0.45);
    b.solid(0, 0, n * 0.62, 0.42, 0, 1.1, 'stone'); b.poi('survey', 0, -1.1, { f: 'jizo' });
  },
  gorinto(b, r, o = {}) { const s = o.s || 1; b.box('moss', 0, 0, 0, 0.5 * s, 0.5 * s, 0.5 * s); b.ball('moss', 0, 0.74 * s, 0, 0.26 * s); b.cyl('moss', 0, 0.96 * s, 0, 0.34 * s, 0.03, 0.26 * s, 4); b.ball('moss', 0, 1.3 * s, 0, 0.12 * s, 0.15 * s); },
  // ── 板橋
  bridge(b, len, w = 2.6) {
    b.box('woodH', 0, -0.14, 0, w, 0.14, len); for (const sx of [-1, 1]) { b.box('beam', sx * (w / 2 - 0.08), 0, 0, 0.12, 0.14, len); for (let i = 0; i <= Math.ceil(len / 2.2); i++) { const z = -len / 2 + (len * i) / Math.ceil(len / 2.2); b.box('beam', sx * (w / 2 - 0.08), -2.6, z, 0.2, 3.3, 0.2); } b.box('beam', sx * (w / 2 - 0.08), 0.62, 0, 0.08, 0.08, len); }
    b.platform(0, 0, w, len, 0);
  },
  // ── 和船（浜に引き上げた漁船・渡し舟）
  boat(b, r, o = {}) {
    const L = o.len || 6.5, W = o.w || 1.5, m = o.mat || 'woodGrey';
    b.box(m, 0, 0.1, 0, W * 0.7, 0.1, L * 0.8); for (const sx of [-1, 1]) { b.quad(m, [sx * W * 0.35, 0.1, -L * 0.4], [sx * W * 0.35, 0.1, L * 0.4], [sx * W * 0.5, 0.7, L * 0.42], [sx * W * 0.5, 0.7, -L * 0.42]); b.quad(m, [sx * W * 0.35, 0.1, -L * 0.4], [sx * W * 0.5, 0.7, -L * 0.42], [0, 1.0, -L * 0.62], [0, 0.25, -L * 0.5]); }
    b.quad(m, [-W * 0.5, 0.7, L * 0.42], [W * 0.5, 0.7, L * 0.42], [W * 0.35, 0.1, L * 0.4], [-W * 0.35, 0.1, L * 0.4]);
    for (const z of [-L * 0.15, L * 0.18]) b.box('woodH', 0, 0.55, z, W * 0.92, 0.06, 0.24);
    if (o.stripe) for (const sx of [-1, 1]) b.quad(o.stripe, [sx * W * 0.47, 0.55, -L * 0.4], [sx * W * 0.47, 0.55, L * 0.4], [sx * W * 0.505, 0.72, L * 0.42], [sx * W * 0.505, 0.72, -L * 0.42]);
    b.prop('oar', W * 0.2, 0.62, 0, 0.1); b.solid(0, 0, W, L, 0, 0.8, 'wood'); b.platform(0, 0, W * 0.7, L * 0.8, 0.2);
  },
  // ── 筏
  ikada(b, r, o = {}) { const n = o.n || 6, L = o.len || 7; for (let i = 0; i < n; i++) { b.push((i - (n - 1) / 2) * 0.36, 0.05, 0, 0); b.beam('beam', [0, 0.13, -L / 2 + (i % 2) * 0.2], [0, 0.13, L / 2 - (i % 3) * 0.15], 0.3); b.pop(); } b.beam('rope', [-n * 0.2, 0.3, -L * 0.3], [n * 0.2, 0.3, -L * 0.3], 0.06); b.beam('rope', [-n * 0.2, 0.3, L * 0.3], [n * 0.2, 0.3, L * 0.3], 0.06); b.platform(0, 0, n * 0.36, L, 0.3); },
  // ── 炭焼き窯
  sumigama(b, r) {
    b.ball('earth', 0, 0.2, 0, 2.2, 1.7, 2.6); b.box('stone', 0, 0, -2.3, 1.6, 1.5, 0.6); b.panel('dark', 0, 0, -2.62, 0.7, 0.9); b.cyl('earth', 0.4, 1.6, 1.6, 0.22, 0.18, 0.8, 6);
    for (const x of [-2.2, 2.2]) for (const z of [-2.8, 2.6]) b.box('beam', x, 0, z, 0.14, 2.9, 0.14); b.shed('ishioki', 0, 2.9, 0, 5.4, 6.6, 0.8);
    b.smoke(0.4, 2.5, 1.6, 'smoke', 1.6); b.prop('charcoal', -1.6, 0, -2.6); b.prop('charcoal', -1.6, 0, -1.9); b.prop('charcoal', -1.9, 0.62, -2.2); b.prop('firewood', 1.9, 0, -2.4); b.prop('firewood', 1.9, 0, -1.2);
    b.solid(0, 0, 4, 4.8, 0, 2, 'earth'); b.poi('survey', 0, -3.6, { f: 'sumigama' }); b.poi('work', -1, -3.2, { job: 'sumiyaki' });
  },
  // ── 水車小屋
  suisha(b, r) {
    b.box('wood', 0, 0, 0, 3, 2.2, 3.4); b.gable('thatch', 0, 2.2, 0, 3, 3.4, 1.4, 0.6, 0.3, 'wood', 0.4);
    b.push(-1.9, 1.5, 0, 0); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; b.beam('beam', [0, 0, 0], [0, Math.cos(a) * 1.5, Math.sin(a) * 1.5], 0.09); b.beam('woodGrey', [0, Math.cos(a) * 1.5, Math.sin(a) * 1.5], [0, Math.cos(a + 0.785) * 1.5, Math.sin(a + 0.785) * 1.5], 0.16); } b.pop();
    b.solid(0, 0, 3, 3.4, 0, 3.4, 'wood'); b.poi('survey', 0, -2.4, { f: 'suisha' });
  },
  // ── 番屋・見張り小屋
  koya(b, r, o = {}) { const w = o.w || 3, d = o.d || 2.6; b.box('woodGrey', 0, 0, 0, w, 2.0, d); b.panel('dark', 0, 0, -d / 2 - 0.03, 0.9, 1.7); b.gable(o.roof || 'ishioki', 0, 2.0, 0, w, d, 0.6, 0.5, 0.08, 'woodGrey', 0.4); b.solid(0, 0, w, d, 0, 3, 'wood'); },
  // ── 干し場（魚・網・大根）
  hoshiba(b, r, o = {}) {
    const len = o.len || 5; for (const x of [-len / 2, len / 2]) { b.box('bamboo', x, 0, -0.5, 0.07, 1.7, 0.07); b.box('bamboo', x, 0, 0.5, 0.07, 1.7, 0.07); }
    for (const z of [-0.5, 0.5]) b.beam('bamboo', [-len / 2, 1.6, z], [len / 2, 1.6, z], 0.06);
    if (o.kind === 'net') b.quad('rope', [-len / 2, 0.2, -0.5], [len / 2, 0.2, -0.5], [len / 2, 1.6, -0.5], [-len / 2, 1.6, -0.5]);
    else for (let i = 0; i < len / 0.3; i++) b.box(o.kind === 'squid' ? 'white' : 'fish', -len / 2 + 0.2 + i * 0.3, 1.2, (i % 2) - 0.5, 0.05, 0.36, 0.14);
  },
  // ── 積んだ材木
  zaimoku(b, r, o = {}) { const L = o.len || 7; for (let row = 0; row < 3; row++) for (let i = 0; i < 5 - row; i++) { b.push((i - (4 - row) / 2) * 0.42, 0.21 + row * 0.37, 0, 0); b.beam(row % 2 ? 'woodNew' : 'beam', [0, 0, -L / 2], [0, 0, L / 2], 0.4); b.pop(); } b.solid(0, 0, 2.2, L, 0, 1.2, 'wood'); b.platform(0, 0, 1.2, L, 1.15); },
  // ── 大きな仕込み桶（醤油・酒）
  okeyard(b, r, o = {}) { for (let i = 0; i < (o.n || 3); i++) { const x = i * 2.3 - ((o.n || 3) - 1) * 1.15; b.cyl('woodNew', x, 0, 0, 0.95, 1.08, 1.9, 14, false); b.flat('dark', x, 1.85, 0, 1.4, 1.4); for (const y of [0.3, 0.9, 1.5]) b.cyl('bamboo', x, y, 0, 1.02 + y * 0.06, 1.03 + y * 0.06, 0.08, 14, false); b.solid(x, 0, 1.9, 1.9, 0, 1.9, 'wood'); } },
  // ── 大岩
  rock(b, r, o = {}) { const s = o.s || 2; b.ball(o.mat || 'moss', 0, s * 0.35, 0, s, s * (o.tall || 0.8), s * 0.9, Math.floor(r() * 3)); b.solid(0, 0, s * 1.5, s * 1.4, 0, s, 'stone'); },
  // ── 大杉（御神木）
  sugi(b, r, o = {}) {
    const s = o.s || 1; b.cyl('bark', 0, -0.8, 0, 1.25 * s, 0.86 * s, 2.0, 11, false); b.cyl('bark', 0, 1.2, 0, 0.86 * s, 0.62 * s, 7 * s, 11, false); b.cyl('bark', 0, 1.2 + 7 * s, 0, 0.62 * s, 0.1 * s, 12 * s, 9, false); const w = b.w(0, 0, 0); b.trees.push({ x: w[0], y: w[1], z: w[2], s: 1.75 * s, r: r() * 6.28 });
    if (o.rope) { b.cyl('rope', 0, 1.5, 0, 1.0 * s, 0.98 * s, 0.14, 9, false); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.28; b.panel('white', Math.cos(a) * 1.02 * s, 1.0, Math.sin(a) * 1.02 * s, 0.16, 0.44, 0); } }
    b.solid(0, 0, 1.7 * s, 1.7 * s, 0, 14 * s, 'wood');
  },
  // ── 露店・物売りの台
  yatai(b, r, o = {}) {
    b.box('woodH', 0, 0.75, 0, 1.8, 0.06, 0.8); for (const x of [-0.85, 0.85]) for (const z of [-0.35, 0.35]) b.box('beam', x, 0, z, 0.06, z > 0 ? 2.0 : 0.75, 0.06);
    b.shed('white', 0, 1.75, 0, 2.2, 1.3, 0.3, 0.02); const g = SHOPS[o.shop || 'mochi']; g[1].forEach((p, i) => b.prop(p, -0.5 + i * 0.5, 0.82, 0));
    b.panel(signMat(g[0], 'flag').name, 1.0, 0.9, -0.42, 0.4, 1.1, 1, true); b.solid(0, 0, 1.8, 0.8, 0, 0.8, 'wood'); b.poi('shop', 0, -1.2, { shop: o.shop || 'mochi', text: g[0] });
  },
};
