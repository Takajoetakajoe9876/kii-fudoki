// 木と草。近くは一本ずつの木、中距離は簡単な円錐、遠くは地面の色（terrain.js）で森を見せる。
import * as THREE from '../lib/three.module.min.js';
import { KEEP_A } from './keepa.js';
import * as HF from './heightfield.js';
import { H_REAL_TO_GAME } from './config.js';
import { U, patch, mergeParts, rng, texFile } from './gfx.js';
import { world } from './world.js';
import { solidAt } from './collide.js';

// 真上から撮った森（地形の遠景が使う）
export const CANOPY = { c: { value: null }, n: { value: null } };

// 樹種。season: 春夏秋冬の葉色
export const SPECIES = [
  { id: 'sugi', season: [[0.112, 0.158, 0.050], [0.088, 0.140, 0.042], [0.115, 0.140, 0.045], [0.105, 0.120, 0.048]], r: 0.28 },       // 杉・檜
  { id: 'shii', season: [[0.205, 0.245, 0.062], [0.125, 0.190, 0.045], [0.150, 0.180, 0.050], [0.128, 0.155, 0.052]], r: 0.34 },       // 照葉樹（椎・樫）
  { id: 'matsu', season: [[0.120, 0.175, 0.062], [0.100, 0.160, 0.055], [0.112, 0.155, 0.055], [0.110, 0.140, 0.056]], r: 0.25 },      // 松
  { id: 'take', season: [[0.24, 0.32, 0.12], [0.19, 0.30, 0.10], [0.22, 0.29, 0.11], [0.21, 0.26, 0.11]], r: 0.5 },        // 竹
  { id: 'sakura', season: [[0.98, 0.80, 0.83], [0.22, 0.38, 0.12], [0.70, 0.30, 0.10], [0.30, 0.24, 0.20]], r: 0.3 },      // 桜
  { id: 'momiji', season: [[0.250, 0.300, 0.075], [0.150, 0.215, 0.050], [0.80, 0.20, 0.06], [0.30, 0.24, 0.20]], r: 0.25 },     // 落葉樹（楓・橅）
  { id: 'mikan', season: [[0.14, 0.30, 0.10], [0.12, 0.28, 0.09], [0.24, 0.30, 0.08], [0.34, 0.30, 0.06]], r: 0.2 },       // 蜜柑
  { id: 'ume', season: [[0.94, 0.90, 0.88], [0.20, 0.36, 0.12], [0.50, 0.38, 0.12], [0.86, 0.80, 0.80]], r: 0.2 },         // 梅（冬の終わりに咲く）
];
const SP = Object.fromEntries(SPECIES.map((s, i) => [s.id, i]));
const TRUNK = [0.30, 0.22, 0.16];

// ── 枝葉の絵を貼った板を、幹のまわりに組む
const OPAQUE = [0.454834, 0.171387];                       // 絵の中の必ず不透明な点（幹の影抜け防止）
function treeBuilder(seed) {
  const r = rng(seed); const pos = [], nor = [], uv = [], col = [], leaf = [], idx = [];
  const T = {
    r,
    // 幹・枝。pts: [[x,y,z,半径]...]
    limb(pts, seg = 6) {
      const base = pos.length / 3;
      pts.forEach((p, i) => {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
        const u = new THREE.Vector3(0.31, 0.02, 0.95).cross(d).normalize(), v = d.clone().cross(u);
        for (let k = 0; k < seg; k++) { const an = k / seg * 6.2832, c = Math.cos(an), s = Math.sin(an); const n = [u.x * c + v.x * s, u.y * c + v.y * s, u.z * c + v.z * s]; pos.push(p[0] + n[0] * p[3], p[1] + n[1] * p[3], p[2] + n[2] * p[3]); nor.push(...n); uv.push(...OPAQUE); const q = 0.75 + 0.25 * Math.min(1, p[1] / 2); col.push(q, q, q); leaf.push(0); }
      });
      for (let i = 0; i + 1 < pts.length; i++) for (let k = 0; k < seg; k++) { const a = base + i * seg + k, b = base + i * seg + (k + 1) % seg; idx.push(a, a + seg, b, b, a + seg, b + seg); }
    },
    // 葉の板。o: 原点（付け根か中心）, X: 横ベクトル, Y: 縦ベクトル, cell: 絵の升, n: 面の向きのかわりに使う「樹冠の外向き」
    card(o, X, Y, cell, n, shade, y0 = -0.5, y1 = 0.5) {
      const b = pos.length / 3; const cu = (cell % 4) / 4, cv = 1 - (Math.floor(cell / 4) + 1) / 2; const flip = r() < 0.5;
      for (const [sx, sy] of [[-0.5, y0], [0.5, y0], [0.5, y1], [-0.5, y1]]) {
        pos.push(o[0] + X[0] * sx + Y[0] * sy, o[1] + X[1] * sx + Y[1] * sy, o[2] + X[2] * sx + Y[2] * sy);
        const nx = n[0] + X[0] * sx * 0.25, ny = n[1] + 0.12, nz = n[2] + X[2] * sx * 0.25, l = Math.hypot(nx, ny, nz) || 1; nor.push(nx / l, ny / l, nz / l);
        const fu = flip ? 0.5 - sx : sx + 0.5, fv = (sy - y0) / (y1 - y0); uv.push(cu + (0.004 + fu * 0.992) / 4, cv + (0.004 + fv * 0.992) / 2); col.push(shade, shade, shade); leaf.push(1);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    },
    // 樹冠の一かたまり：中心 c、半径 R の楕円体の表面近くへ、外向きの板を散らす
    puff(c, R, sq, n, size, cell, ca) {
      for (let i = 0; i < n; i++) {
        const y = 1 - (i + 0.5) / n * 1.72, a = i * 2.39996 + r() * 0.7, h = Math.sqrt(Math.max(0, 1 - y * y)); const d = [Math.cos(a) * h, y, Math.sin(a) * h]; const k = 0.62 + r() * 0.36;
        const p = [c[0] + d[0] * R * k, c[1] + d[1] * R * sq * k, c[2] + d[2] * R * k]; const w = size * (0.8 + r() * 0.5);
        const f = new THREE.Vector3(d[0] + (r() - 0.5) * 1.1, d[1] * 0.7 + (r() - 0.5) * 0.9, d[2] + (r() - 0.5) * 1.1).normalize(); const up = new THREE.Vector3(Math.cos(r() * 6.28) * 0.5, 1, Math.sin(r() * 6.28) * 0.5); const x = up.clone().cross(f).normalize(), yv = f.clone().cross(x);
        const o = [p[0] - ca[0], (p[1] - ca[1]) * 1.1, p[2] - ca[2]]; const l = Math.hypot(...o) || 1; const sh = 0.30 + 0.74 * Math.max(0, Math.min(1, 0.45 + d[1] * 0.45 + (k - 0.62) * 0.6)) + (r() - 0.5) * 0.1;
        T.card(p, [x.x * w, x.y * w, x.z * w], [yv.x * w, yv.y * w, yv.z * w], cell, o.map((q) => q / l), sh);
      }
    },
    done() {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(leaf, 1)); g.setIndex(idx); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
    },
  };
  return T;
}
function geoSugi() { // 杉：まっすぐな幹、上ほど短い枝が輪に出て垂れる
  const T = treeBuilder(5), r = T.r; T.limb([[0, -0.4, 0, 0.44], [0, 0.12, 0, 0.36], [0, 0.7, 0, 0.29], [0.03, 5, 0.02, 0.235], [0, 9.5, 0, 0.14], [0, 14.0, 0, 0.02]], 10);
  for (let i = 0; i < 7; i++) { const a = r() * 6.28, y = 2.4 + r() * 2.6, L = 0.5 + r() * 0.9; T.limb([[Math.cos(a) * 0.2, y, Math.sin(a) * 0.2, 0.022], [Math.cos(a) * L, y - 0.1 - r() * 0.2, Math.sin(a) * L, 0.006]], 4); }
  // 日本の杉：枝先の葉が丸い房になって重なり、梢はとがった円錐。房は少し垂れてから持ち上がる
  const N = 210; for (let i = 0; i < N; i++) {
    const t = Math.pow((i + 0.5) / N, 0.86), y = 4.3 + t * 9.3, a = i * 2.39996 + r() * 0.5, c = Math.cos(a), s = Math.sin(a);
    const R = (2.15 * Math.pow(1 - t, 0.62) + 0.12) * (0.78 + 0.22 * Math.sin(i * 0.9 + a * 2.0)) * (0.86 + r() * 0.28), inn = i % 4 === 0 ? 0.35 : 0.60 + r() * 0.16; const L = 1.75 * (1 - t * 0.42) * (0.8 + r() * 0.4);
    const el = -0.35 + r() * 0.85 + t * 0.55, ce = Math.cos(el), se = Math.sin(el); const Y = [c * ce * L, se * L, s * ce * L]; const ro = (r() - 0.5) * 2.6, cr = Math.cos(ro), sr = Math.sin(ro), W = L * 0.92;
    const X = [(-s * cr - c * se * sr) * W, ce * sr * W, (c * cr - s * se * sr) * W]; const p = [c * R * inn, y, s * R * inn]; const sh = (0.34 + 0.62 * Math.min(1, inn * 1.1) * (0.72 + 0.28 * Math.max(0, se + 0.4))) * (0.82 + 0.24 * t) + (r() - 0.5) * 0.12;
    T.card(p, X, Y, 0, [c * 0.85, 0.42, s * 0.85], sh, -0.25, 0.75);
    if (i % 3 === 0 && t < 0.9) T.limb([[0, y + 0.1, 0, 0.035], [c * R * 0.55, y - 0.12, s * R * 0.55, 0.012]], 3);
  }
  for (let k = 0; k < 4; k++) { const a = k * 0.785 + 0.2; T.card([0, 13.2, 0], [Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95], [0, 1.5, 0], 0, [Math.cos(a) * 0.3, 0.9, Math.sin(a) * 0.3], 1.0, -0.5, 0.5); }
  return T.done();
}
function geoBroad(seed, trunkH, crown, n, size, cell, per = 9, lean = 0.25) { // 広葉樹：幹が分かれ、枝先ごとに葉のかたまり
  const T = treeBuilder(seed), r = T.r; const lx = (r() - 0.5) * lean * trunkH, lz = (r() - 0.5) * lean * trunkH; const top = [lx, trunkH, lz], ca = [lx, trunkH + crown * 0.45, lz], br = 0.09 + trunkH * 0.055;
  T.limb([[0, -0.4, 0, br * 1.6], [0, 0.35, 0, br * 1.1], [lx * 0.4, trunkH * 0.55, lz * 0.55, br * 0.9], [...top, br * 0.75]], 7);
  for (let i = 0; i < n; i++) {
    const a = i / (n - 1 || 1) * 6.2832 + r() * 0.6, d = i === 0 ? 0 : crown * (0.62 + r() * 0.3), y = trunkH + crown * (i === 0 ? 0.95 : -0.12 + r() * 0.86); const c = [top[0] + Math.cos(a) * d, y, top[2] + Math.sin(a) * d];
    T.limb([[...top, br * 0.6], [top[0] + (c[0] - top[0]) * 0.5 + (r() - 0.5) * 0.3, top[1] + (c[1] - top[1]) * 0.42, top[2] + (c[2] - top[2]) * 0.5, br * 0.36], [...c, 0.025]], 5);
    T.puff(c, crown * (0.52 + r() * 0.14), 0.78, per, size, cell, ca);
  }
  return T.done();
}
function geoMatsu() { // 松：風にねじれた幹、棚になった枝葉
  const T = treeBuilder(9), r = T.r; const s = [[0, -0.4, 0, 0.42], [0.1, 0.8, 0, 0.27], [0.75, 2.6, 0.25, 0.23], [0.5, 4.3, -0.15, 0.18], [1.2, 6.0, 0.1, 0.13], [1.0, 7.5, 0.1, 0.05]]; T.limb(s, 8);
  [[2.5, 4.1, 0.9, 1.45, 2], [-1.35, 4.9, 0.6, 1.5, 3], [0.7, 5.3, -1.9, 1.35, 3], [2.7, 6.3, -0.5, 1.35, 4], [-0.1, 6.7, 1.2, 1.3, 4], [1.05, 7.8, 0.1, 1.5, 5]].forEach(([x, y, z, R, k]) => { const q = s[k]; T.limb([[q[0], q[1], q[2], 0.1], [(q[0] + x) / 2, (q[1] + y) / 2 - 0.2, (q[2] + z) / 2, 0.07], [x, y, z, 0.03]], 5); T.puff([x, y + 0.1, z], R, 0.34, 20, 1.35, 2, [1, 4, 0]); });
  return T.done();
}
function geoTake() { // 竹：しなった稈と、上半分の葉
  const T = treeBuilder(77), r = T.r;
  for (let i = 0; i < 7; i++) {
    const a = r() * 6.28, d = r() * 1.5, h = 7.5 + r() * 3.5, x = Math.cos(a) * d, z = Math.sin(a) * d, b = 0.5 + r() * 1.3, bx = Math.cos(a) * b, bz = Math.sin(a) * b; const at = (t) => [x + bx * t * t, h * t, z + bz * t * t];
    T.limb([0, 0.35, 0.7, 1].map((t) => [...at(t), 0.055 * (1 - t * 0.75)]), 5);
    for (let k = 0; k < 7; k++) { const p = at(0.42 + k * 0.095), an = r() * 6.28, w = 1.7 + r() * 0.8, c = Math.cos(an), s = Math.sin(an); T.card([p[0] + c * 0.35, p[1], p[2] + s * 0.35], [-s * w, 0, c * w], [-c * 0.35 * w, w, -s * 0.35 * w], 3, [c * 0.7 + x * 0.2, 0.55, s * 0.7 + z * 0.2], 0.62 + k * 0.05 + r() * 0.1); }
  }
  return T.done();
}

const NEAR_TILE = 48, NEAR_R = 118, FAR_R = 980, GRASS_TILE = 16, GRASS_R = 44;

export class Vegetation {
  constructor(scene, env) {
    this.scene = scene; this.env = env;
    this.nearTiles = new Map(); this.farTiles = new Map(); this.grassTiles = new Map();
    this.bloom = { sakura: { value: new THREE.Vector2() }, ume: { value: new THREE.Vector2() }, none: { value: new THREE.Vector2() } };
    const leavesTex = texFile('leaves.webp', true, true), leavesN = texFile('leaves_n.webp', true, false), barkTex = texFile('bark_c.jpg', true, true); this.leavesTex = leavesTex; this.barkTex = barkTex;
    const leafPatch = (m, key, id) => patch(m, key, (sh) => {
      sh.uniforms.uCell = this.bloom[id] || this.bloom.none; sh.uniforms.tBark = { value: barkTex }; sh.uniforms.tLeafN = { value: leavesN }; sh.uniforms.uFruit = { value: id === 'mikan' ? 1 : 0 };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLeaf; varying float vLeaf; varying vec3 vLoc; varying vec3 vLocN; varying vec3 vToCam; uniform float uTime; uniform vec4 uWind; uniform vec2 uCell;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv += uCell * aLeaf;\n#endif')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  vLeaf = aLeaf; vLoc = position; vLocN = normal; vToCam = vec3( 0.0, 1.0, 0.0 );
  #ifdef USE_INSTANCING
    vec3 ip = instanceMatrix[3].xyz; float ph = ip.x * 0.31 + ip.z * 0.27; float gust = 0.55 + 0.45 * sin( uTime * 0.37 + ip.x * 0.02 + ip.z * 0.013 );
    float sw = uWind.z * gust * ( sin( uTime * 1.3 + ph ) * 0.022 * transformed.y * transformed.y * 0.12 );
    vec3 fl = aLeaf * uWind.z * 0.055 * vec3( sin( uTime * 3.1 + position.y * 2.0 + ph ), sin( uTime * 2.3 + position.x * 2.4 + ph ), cos( uTime * 2.7 + position.z * 2.2 ) ) * ( uv.x + uv.y );
    transformed += fl + vec3( sw * uWind.x, 0.0, sw * uWind.y );
    vToCam = cameraPosition - ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
  #endif`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLeaf; varying vec3 vLoc; varying vec3 vLocN; varying vec3 vToCam; uniform sampler2D tBark, tLeafN; uniform float uSnow; uniform float uWet; uniform float uFruit; uniform vec4 uSeason;')
        .replace('#include <map_fragment>', `
  vec4 lt = texture2D( map, vMapUv ); vec2 mp = fwidth( vMapUv ) * vec2( 4096.0, 2048.0 ); float mipL = max( 0.0, log2( max( mp.x, mp.y ) ) );
  float frt = uFruit * smoothstep( 0.30, 0.42, lt.r - lt.b ); vec3 frC = mix( vec3( 0.10, 0.20, 0.03 ), vec3( 0.95, 0.27, 0.012 ), clamp( uSeason.z + uSeason.w + uSeason.x * 0.55, 0.0, 1.0 ) ) * lt.r;
  if ( vLeaf > 0.5 ) { diffuseColor.rgb *= lt.rgb * 1.15; diffuseColor.rgb = max( vec3( 0.0 ), mix( vec3( dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) ) ), diffuseColor.rgb, 1.12 ) ) * 0.74; diffuseColor.rgb = mix( diffuseColor.rgb, frC, frt ); diffuseColor.a = lt.a * ( 1.0 + mipL * 0.24 ) * smoothstep( 0.5, 1.5, length( vToCam ) ); }
  if ( vLeaf > 0.5 ) diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.80, 0.83, 0.87 ), clamp( uSnow - 1.0, 0.0, 1.0 ) * smoothstep( 0.35, 0.75, lt.g * 1.6 + vLocN.y * 0.45 ) * 0.8 );
  else { vec2 bu = abs( vLocN.x ) > abs( vLocN.z ) ? vLoc.zy : vLoc.xy; diffuseColor.rgb = texture2D( tBark, bu * vec2( 0.55, 0.32 ) ).rgb * 0.8; diffuseColor.a = 1.0; }`)
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
 normal = normalize( vNormal ); // 裏返しても法線は外向きのまま。葉ごとの向きは絵の法線から足す
 { vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ); vec2 s0 = dFdx( vMapUv ), s1 = dFdy( vMapUv ); vec3 r0 = cross( q1, normal ), r1 = cross( normal, q0 ); vec3 Tt = r0 * s0.x + r1 * s1.x, Bb = r0 * s0.y + r1 * s1.y; float dt = max( dot( Tt, Tt ), dot( Bb, Bb ) ); float sc = dt == 0.0 ? 0.0 : inversesqrt( dt );
   vec3 ln = texture2D( tLeafN, vMapUv ).xyz * 2.0 - 1.0; normal = normalize( mix( normal, normal * 0.75 + ( Tt * sc * ln.x + Bb * sc * ln.y ) * 1.05, step( 0.5, vLeaf ) ) ); }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  float back = pow( max( 0.0, dot( normalize( -vToCam ), normalize( uSunDirF ) ) ), 3.0 ); totalEmissiveRadiance += vLeaf * diffuseColor.rgb * uSunColF * ( 0.015 + 0.30 * back ) * vec3( 1.15, 1.1, 0.45 );
  diffuseColor.rgb *= 1.0 - uWet * 0.2;`);
    });
    const geos = { sugi: geoSugi(), shii: geoBroad(11, 3.4, 3.1, 11, 1.75, 1, 23), matsu: geoMatsu(), take: geoTake(), sakura: geoBroad(23, 2.3, 2.6, 10, 1.45, 4, 19), momiji: geoBroad(31, 3.0, 2.6, 10, 1.55, 5, 19), mikan: geoBroad(47, 0.8, 1.25, 6, 1.1, 6, 13, 0.1), ume: geoBroad(53, 1.2, 1.4, 7, 1.25, 7, 10, 0.6) };
    this.geos = geos;
    this.near = SPECIES.map((s) => {
      const mat = leafPatch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: s.id === 'shii' || s.id === 'mikan' ? 0.72 : 0.95, envMapIntensity: 0.85, map: leavesTex, alphaTest: 0.42, alphaToCoverage: true, ...KEEP_A, side: THREE.DoubleSide }), 'tree', s.id);
      const im = new THREE.InstancedMesh(geos[s.id], mat, 2600); im.count = 0; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(2600 * 3), 3);
      // 影を描くときだけ、近い木（並びの先頭）にしぼる
      im.nS = 0; im.onBeforeShadow = () => { im.nA = im.count; im.count = im.nS; }; im.onAfterShadow = () => { im.count = im.nA; };
      scene.add(im); return im;
    });
    this.makeFar(scene);
    // 草・羊歯・稲
    const tuftGeo = (() => { const g1 = new THREE.PlaneGeometry(1, 1); g1.translate(0, 0.5, 0); const g2 = g1.clone().rotateY(Math.PI / 2); return mergeParts([{ geo: g1, leaf: 1 }, { geo: g2, leaf: 1 }]); })();
    const mk = (tex, cap, nv = 1) => {
      const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.4, alphaToCoverage: true, ...KEEP_A, roughness: 1, envMapIntensity: 0.8, side: THREE.DoubleSide, vertexColors: false });
      patch(m, 'tuft' + nv, (sh) => {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec4 uWind, uRm; uniform vec3 uRh;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
    vec3 ip = instanceMatrix[3].xyz; { vec4 iw = modelMatrix * vec4( ip, 1.0 ); vec2 e = iw.xz - uRm.xy; if ( iw.y < uRh.z && abs( e.x * uRm.z - e.y * uRm.w ) < uRh.x + 0.15 && abs( e.x * uRm.w + e.y * uRm.z ) < uRh.y + 0.15 ) transformed *= 0.0; } float sw = sin( uTime * 1.9 + ip.x * 0.7 + ip.z * 0.9 ) * 0.5 + sin( uTime * 4.1 + ip.x * 1.3 ) * 0.2;
    transformed.x += sw * uv.y * uv.y * 0.16 * uWind.z;
    #ifdef USE_MAP
    float vr = floor( fract( ip.x * 3.17 + ip.z * 1.73 ) * ${nv}.0 ); vMapUv.x = ( vr + 0.004 + vMapUv.x * 0.992 ) / ${nv}.0;
    #endif
  #endif`)
          .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3( 0.0, 1.0, 0.0 );');
        sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );').replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= 0.55 + 0.75 * vMapUv.y; diffuseColor.a *= 1.3;');
      });
      const im = new THREE.InstancedMesh(tuftGeo, m, cap); im.count = 0; im.frustumCulled = false; im.receiveShadow = true;
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); scene.add(im); return im;
    };
    this.grass = mk(texFile('tuft_grass.webp', false, true), 24000, 4);
    this.fern = mk(texFile('tuft_fern.webp', false, true), 3000, 4);
    this.rice = mk(texFile('tuft_rice.png', false, true), 6000);
    this.nearR = NEAR_R; this.grassK = 1; this.farR = FAR_R; this.extra = new Set(); this.lastNear = null; this.lastFar = null; this.lastGrass = null; this.lastSeason = -1;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3(); this._c = new THREE.Color();
    this.orchards = world.places.filter((p) => p.f.includes('mikan') || p.f.includes('ume') || p.f.includes('sakura'));
  }
  // 画質に応じて、近くの木を立てる広さと草の量を変える（携帯は軽く）
  setQuality(q) { const k = { low: [62, 0.3, 560], medium: [92, 0.65, 800], high: [NEAR_R, 1, FAR_R] }[q] || [NEAR_R, 1, FAR_R]; if (this.nearR === k[0]) return; [this.nearR, this.grassK, this.farR] = k; U.uTreeFade.value.set(k[2] * 0.43, k[2] * 0.92); this.lastNear = this.lastGrass = null; }
  // その場所に生える樹種
  speciesAt(x, z, h, r) {
    for (const o of this.orchards) {
      const d = Math.hypot(x - o.x, z - o.z); if (d < o.R * 3.2) { if (o.f.includes('sakura')) { if (r < 0.62) return SP.sakura; } else if (d > o.R * 0.5 && r < 0.75) return o.f.includes('mikan') ? SP.mikan : SP.ume; }
    }
    if (h < 5 && Math.min(HF.baseH(x + 30, z), HF.baseH(x - 30, z), HF.baseH(x, z + 30), HF.baseH(x, z - 30)) < 0.3) return r < 0.85 ? SP.matsu : SP.shii;
    const real = h / H_REAL_TO_GAME; const n = HF.vnoise(x * 0.006 + 40, z * 0.006 + 9);
    if (real > 1300) return r < 0.45 ? SP.sugi : SP.momiji;
    if (real > 500) return n > 0.52 ? (r < 0.85 ? SP.sugi : SP.momiji) : (r < 0.45 ? SP.momiji : r < 0.8 ? SP.shii : SP.sugi);
    if (n > 0.62) return r < 0.9 ? SP.sugi : SP.shii;
    if (n < 0.3 && HF.S.town > 0.02) return SP.take;
    return r < 0.66 ? SP.shii : r < 0.8 ? SP.sugi : r < 0.9 ? SP.momiji : r < 0.96 ? SP.take : SP.sakura;
  }
  genTile(tx, tz, size, spacing) {
    const out = []; const n = Math.round(size / spacing);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const gx = tx * n + i, gz = tz * n + j; const r1 = HF.hash2(gx * 3 + 1, gz * 3 + (spacing | 0)), r2 = HF.hash2(gx * 7 + 5, gz * 5 + 2), r3 = HF.hash2(gx + 91, gz * 11 + 7);
      const x = (gx + 0.15 + r1 * 0.7) * spacing, z = (gz + 0.15 + r2 * 0.7) * spacing;
      const h = HF.sample(x, z); const f = HF.forestAt(x, z);
      // 耕地でも、畦や屋敷まわりには少し木を残す
      const orch = HF.S.farm > 0.3 && HF.S.paddy < 0.1 ? 0.25 : 0;
      if (r3 > Math.max(f, orch) * 0.95) continue;
      if (HF.S.roadD < 3.2 || h < 1.3 || HF.inPrecinct(x, z, 2) || HF.openAt(x, z) > 0.5) continue;
      const sp = this.speciesAt(x, z, h, HF.hash2(gx * 13 + 3, gz * 17 + 1));
      out.push(x, h, z, f > 0.5 ? 1.15 + Math.pow(HF.hash2(gx + 5, gz + 9), 1.6) * 0.95 : 0.8 + HF.hash2(gx + 5, gz + 9) * 0.6, r1 * 6.28, sp, 0.78 + r2 * 0.4);
    }
    return new Float32Array(out);
  }
  tile(map, tx, tz, size, spacing) { const k = tx + ',' + tz; let t = map.get(k); if (!t) { t = this.genTile(tx, tz, size, spacing); map.set(k, t); if (map.size > 1400) map.delete(map.keys().next().value); } return t; }

  update(px, pz, season) {
    const seasonChanged = season !== this.lastSeason; this.lastSeason = season;
    // 樹種ごとの葉色（季節をなめらかに混ぜる）
    if (this.renderer && (this.canSeason !== season)) { const t = this.bakeCanopy(this.renderer, season); if (t) { this.canSeason = season; CANOPY.c.value = t.c; CANOPY.n.value = t.n; } }
    const us = U.uSeason.value;
    this.near.forEach((im, i) => { const s = SPECIES[i].season; im.material.color.setRGB(s[0][0] * us.x + s[1][0] * us.y + s[2][0] * us.z + s[3][0] * us.w, s[0][1] * us.x + s[1][1] * us.y + s[2][1] * us.z + s[3][1] * us.w, s[0][2] * us.x + s[1][2] * us.y + s[2][2] * us.z + s[3][2] * us.w); });
    const ntx = Math.floor(px / NEAR_TILE), ntz = Math.floor(pz / NEAR_TILE), nk = ntx + ',' + ntz;
    // 桜は春、梅は冬の終わりだけ花の絵。ほかの季節は葉の絵へずらす
    if (us.x > 0.5) this.bloom.sakura.value.set(0, 0); else this.bloom.sakura.value.set(0.25, 0.5);
    if (us.x > 0.5 || us.w > 0.5) this.bloom.ume.value.set(0, 0); else this.bloom.ume.value.set(-0.25, 0);
    if (nk !== this.lastNear || seasonChanged) { this.lastNear = nk; this.fx = px; this.fz = pz; this.fillNear(px, pz, ntx, ntz); this.fillFar(ntx, ntz); }
    else if (Math.hypot(px - this.fx, pz - this.fz) > 14) { this.fx = px; this.fz = pz; this.fillNear(px, pz, ntx, ntz); }
    const gtx = Math.floor(px / GRASS_TILE), gtz = Math.floor(pz / GRASS_TILE), gk = gtx + ',' + gtz;
    if (gk !== this.lastGrass || seasonChanged) { this.lastGrass = gk; this.fillGrass(px, pz, gtx, gtz, season); }
  }
  replant() { this.nearTiles?.clear(); this.farTiles?.clear(); this.lastNear = null; }
  plant(list) { for (const e of list) this.extra.add({ ...e, sp: SP[e.id || 'sugi'], src: list }); this.lastNear = null; }
  unplant(list) { for (const e of this.extra) if (e.src === list) this.extra.delete(e); this.lastNear = null; }
  fillNear(px, pz, tx, tz) {
    const R = Math.ceil(this.nearR / NEAR_TILE); const counts = this.near.map(() => 0); this.nearList = []; const SR = this.nearR < 80 ? 40 : 66; for (const pass of [0, 1]) { if (pass) this.near.forEach((im, i) => { im.nS = counts[i]; });
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const cx = (tx + i + 0.5) * NEAR_TILE, cz = (tz + j + 0.5) * NEAR_TILE; if (Math.hypot(cx - (tx + 0.5) * NEAR_TILE, cz - (tz + 0.5) * NEAR_TILE) > this.nearR + NEAR_TILE * 0.5) continue;
      const t = this.tile(this.nearTiles, tx + i, tz + j, NEAR_TILE, 6); this.nearList.push(t);
      for (let k = 0; k < t.length; k += 7) {
        const sp = t[k + 5], im = this.near[sp]; const c = counts[sp]; if (c >= 2600 || (Math.hypot(t[k] - px, t[k + 2] - pz) > SR) !== !!pass) continue;
        const sc = t[k + 3] * (sp === SP.sugi ? 1.15 : 1);
        this._p.set(t[k], t[k + 1] - 0.15, t[k + 2]); this._q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, t[k + 4]); this._s.set(sc, sc * (0.9 + (t[k + 6] - 0.78) * 0.6), sc);
        this._m.compose(this._p, this._q, this._s); im.setMatrixAt(c, this._m);
        const v = t[k + 6]; im.instanceColor.setXYZ(c, v, v, v); counts[sp]++;
      }
    }
    // 社寺の境内などに植えた木
    for (const e of this.extra) { const c = counts[e.sp], ed = Math.hypot(e.x - px, e.z - pz); if (c >= 2600 || ed > 420 || (ed > SR) !== !!pass) continue; const im = this.near[e.sp]; this._p.set(e.x, e.y - 0.2, e.z); this._q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, e.r); this._s.set(e.s, e.s, e.s); this._m.compose(this._p, this._q, this._s); im.setMatrixAt(c, this._m); im.instanceColor.setXYZ(c, 0.9, 0.9, 0.9); counts[e.sp]++; }
    }
    this.near.forEach((im, i) => { im.count = counts[i]; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; });
  }
  // ── 遠くの木：近くの木そのものを撮った絵を、いつもこちらを向く板で立てる
  makeFar(scene) {
    this.farCap = 64000; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.fPos = new THREE.InstancedBufferAttribute(new Float32Array(this.farCap * 4), 4); this.fCol = new THREE.InstancedBufferAttribute(new Float32Array(this.farCap * 4), 4); g.setAttribute('iPos', this.fPos); g.setAttribute('iCol', this.fCol); g.instanceCount = 0;
    this.impRT = new THREE.WebGLRenderTarget(2048, 1536, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
    this.impN = new THREE.WebGLRenderTarget(2048, 1536, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
    this.frames = Array.from({ length: 12 }, () => new THREE.Vector2(6, 8));
    const m = new THREE.MeshStandardMaterial({ map: this.impRT.texture, alphaTest: 0.4, alphaToCoverage: true, ...KEEP_A, roughness: 1, envMapIntensity: 0.75 });
    patch(m, 'treefar', (sh) => {
      sh.uniforms.uFrame = { value: this.frames }; sh.uniforms.tImpN = { value: this.impN.texture };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iPos; attribute vec4 iCol; varying vec3 vTint; varying vec3 vRt; varying vec3 vTc; uniform vec2 uFrame[12];')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nfloat ce = iCol.w; vMapUv = ( vec2( mod( ce, 4.0 ), floor( ce / 4.0 ) ) + 0.004 + uv * 0.992 ) / vec2( 4.0, 3.0 ); vTint = iCol.rgb;')
        .replace('#include <beginnormal_vertex>', 'vec3 tc = cameraPosition - iPos.xyz; tc.y = 0.0; tc = normalize( tc ); vec3 rt = vec3( tc.z, 0.0, -tc.x ); vRt = rt; vTc = tc; vec3 objectNormal = normalize( tc * 0.55 + rt * position.x * 1.3 + vec3( 0.0, 0.35 + position.y * 0.6, 0.0 ) );')
        .replace('#include <begin_vertex>', 'vec2 fr = uFrame[ int( iCol.w ) ]; vec3 transformed = iPos.xyz + rt * position.x * fr.x * iPos.w + vec3( 0.0, position.y * fr.y * iPos.w, 0.0 );');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint; varying vec3 vRt; varying vec3 vTc; uniform sampler2D tImpN; uniform float uSnow;')
        .replace('#include <map_fragment>', 'vec4 lt = texture2D( map, vMapUv, -1.0 ); vec2 mp = fwidth( vMapUv ) * vec2( 1024.0, 768.0 ); float fy = fract( vMapUv.y * 3.0 ); diffuseColor.rgb *= lt.rgb / max( lt.a, 0.06 ) * vTint * 0.92 * ( 0.42 + 0.72 * smoothstep( 0.05, 0.75, fy ) ); diffuseColor.rgb = max( vec3( 0.0 ), mix( vec3( dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) ) ), diffuseColor.rgb, 1.05 ) ) * 0.72; diffuseColor.a = lt.a * ( 1.0 + max( 0.0, log2( max( mp.x, mp.y ) ) ) * 0.12 ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.72, 0.76, 0.80 ), clamp( uSnow - 1.0, 0.0, 1.0 ) * ( 0.25 + 0.45 * fy ) );').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n { vec4 nt = texture2D( tImpN, vMapUv ); vec3 nl = nt.xyz / max( nt.a, 0.06 ) * 2.0 - 1.0; normal = normalize( ( viewMatrix * vec4( vRt * nl.x + vec3( 0.0, nl.y + 0.15, 0.0 ) + vTc * nl.z, 0.0 ) ).xyz ); }');
    });
    this.far = new THREE.Mesh(g, m); this.far.frustumCulled = false; this.far.receiveShadow = false; scene.add(this.far);
  }
  // 絵の読み込みが済んでから一度だけ呼ぶ
  bake(renderer) {
    this.renderer = renderer;
    const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(); const cellOff = { value: new THREE.Vector2() };
    const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { map: { value: this.leavesTex }, tBark: { value: this.barkTex }, uCell: cellOff, uMode: { value: 0 }, uPal: { value: new THREE.Vector3(1, 1, 1) } },
      vertexShader: 'attribute float aLeaf; attribute vec3 color; varying float vL; varying vec2 vU; varying vec3 vC, vP, vN; uniform vec2 uCell; void main(){ vN=normalize(mat3(modelMatrix)*normal); vL=aLeaf; vU=uv+uCell*aLeaf; vC=color; vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying float vL; varying vec2 vU; varying vec3 vC, vP, vN; uniform sampler2D map, tBark; uniform float uMode; uniform vec3 uPal; void main(){ vec4 t=texture2D(map,vU); if(vL<0.5) t=vec4(texture2D(tBark,vP.xy*vec2(0.55,0.32)).rgb*2.2,1.0); else t.rgb*=1.25; if(t.a<0.45) discard; if(uMode>0.5) gl_FragColor=vec4(normalize(vN)*0.5+0.5,1.0); else gl_FragColor=vec4(t.rgb*vC*uPal*(0.8+0.2*vN.y),1.0); }' });
    const mesh = new THREE.Mesh(this.geos.sugi, mat); mesh.frustumCulled = false; sc.add(mesh); const cc = new THREE.Color(); renderer.getClearColor(cc); const ca = renderer.getClearAlpha(); const ac = renderer.autoClear; const rt = this.impRT;
    renderer.setRenderTarget(rt); renderer.setClearColor(0x808080, 0); renderer.clear(); renderer.autoClear = false;
    const list = [...SPECIES.map((s, i) => [s.id, i, 0, 0]), ['sakura', 8, 0.25, 0.5], ['ume', 9, -0.25, 0]];
    for (const target of [this.impRT, this.impN]) { mat.uniforms.uMode.value = target === this.impN ? 1 : 0; renderer.setRenderTarget(target); target.scissorTest = false; target.viewport.set(0, 0, 2048, 1536); renderer.clear();
    for (const [id, cell, ou, ov] of list) {
      const g = this.geos[id], b = g.boundingBox; mesh.geometry = g; cellOff.value.set(ou, ov); const w = Math.max(-b.min.x, b.max.x) * 2.04, h = b.max.y * 1.02; this.frames[cell].set(w, h);
      cam.left = -w / 2; cam.right = w / 2; cam.bottom = 0; cam.top = h; cam.near = 0.1; cam.far = 60; cam.position.set(0, 0, 30); cam.updateProjectionMatrix();
      target.viewport.set(cell % 4 * 512, Math.floor(cell / 4) * 512, 512, 512); target.scissor.copy(target.viewport); target.scissorTest = true; renderer.setRenderTarget(target); renderer.render(sc, cam);
    } target.scissorTest = false; target.viewport.set(0, 0, 2048, 1536); }
    this.bakeMat = mat; this.bakeScene = sc; this.bakeMesh = mesh; this.bakeCell = cellOff;
    renderer.setRenderTarget(null); renderer.setClearColor(cc, ca); renderer.autoClear = ac;
  }
  // 森を真上から撮った敷き詰めの絵。遠い山肌に貼る（近くの木と色も形もそろう）
  bakeCanopy(renderer, season) {
    if (!this.bakeMat) return null; const S = 1024, W = 64; if (!this.canC) { const o = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }; this.canC = new THREE.WebGLRenderTarget(S, S, o); this.canN = new THREE.WebGLRenderTarget(S, S, o); }
    const cc = new THREE.Color(); renderer.getClearColor(cc); const ca = renderer.getClearAlpha(), ac = renderer.autoClear; const cam = new THREE.OrthographicCamera(-W / 2, W / 2, W / 2, -W / 2, 0.1, 80); cam.position.set(0, 40, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0);
    const r = rng(431), T = []; for (let j = 0; j < 14; j++) for (let i = 0; i < 14; i++) { const x = (i + 0.1 + r() * 0.8) / 14 * W - W / 2, z = (j + 0.1 + r() * 0.8) / 14 * W - W / 2; const zone = Math.sin(x / W * 6.283 + 1) + Math.sin(z / W * 6.283 + Math.cos(x / W * 6.283)); const q = r(); T.push([zone > 0.45 ? (q < 0.9 ? 'sugi' : 'shii') : q < 0.74 ? 'shii' : q < 0.86 ? 'momiji' : 'sugi', x, z, 0.85 + r() * 0.5, r() * 6.28, 0.72 + r() * 0.5]); }
    const mesh = this.bakeMesh, m = this.bakeMat; const by = { sugi: [], shii: [], momiji: [] }; for (const t of T) for (const ox of [-W, 0, W]) for (const oz of [-W, 0, W]) if (Math.abs(t[1] + ox) < W / 2 + 5 && Math.abs(t[2] + oz) < W / 2 + 5) by[t[0]].push([t, ox, oz]);
    for (const target of [this.canC, this.canN]) { const nm = target === this.canN; m.uniforms.uMode.value = nm ? 1 : 0; renderer.setRenderTarget(target); renderer.setClearColor(nm ? 0x80ff80 : 0x101408, 1); renderer.autoClear = false; renderer.clear(); this.bakeCell.value.set(0, 0);
      for (const id in by) { mesh.geometry = this.geos[id]; const c = SPECIES[SP[id]].season[season]; for (const [t, ox, oz] of by[id]) { mesh.position.set(t[1] + ox, 0, t[2] + oz); mesh.rotation.y = t[4]; mesh.scale.setScalar(t[3] * (id === 'sugi' ? 1.15 : 1)); m.uniforms.uPal.value.set(c[0] * t[5], c[1] * t[5], c[2] * t[5]); renderer.render(this.bakeScene, cam); } } }
    mesh.position.set(0, 0, 0); mesh.rotation.y = 0; mesh.scale.setScalar(1); m.uniforms.uPal.value.set(1, 1, 1); renderer.setRenderTarget(null); renderer.setClearColor(cc, ca); renderer.autoClear = ac; return { c: this.canC.texture, n: this.canN.texture };
  }
  fillFar(tx, tz) {
    const R = Math.ceil(this.farR / NEAR_TILE); let c = 0; const us = U.uSeason.value, P = this.fPos.array, C = this.fCol.array;
    const pal = SPECIES.map((s) => [0, 1, 2].map((k) => s.season[0][k] * us.x + s.season[1][k] * us.y + s.season[2][k] * us.z + s.season[3][k] * us.w));
    const cell = SPECIES.map((s, i) => (s.id === 'sakura' && this.bloom.sakura.value.y ? 8 : s.id === 'ume' && this.bloom.ume.value.x ? 9 : i));
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const d = Math.hypot(i, j) * NEAR_TILE; if (d > this.farR || d <= this.nearR + NEAR_TILE * 0.5) continue;
      const t = this.tile(this.nearTiles, tx + i, tz + j, NEAR_TILE, 6); const thin = d > 680 ? 28 : d > 420 ? 14 : 7, big = d > 680 ? 1.7 : d > 420 ? 1.3 : 1; // 遠方は一本おきに少し大きく
      for (let k = 0; k < t.length && c < this.farCap; k += thin) {
        const sp = t[k + 5], v = t[k + 6], o = c * 4; P[o] = t[k]; P[o + 1] = t[k + 1] - 0.2; P[o + 2] = t[k + 2]; P[o + 3] = t[k + 3] * (sp === SP.sugi ? 1.15 : 1) * big;
        C[o] = pal[sp][0] * v; C[o + 1] = pal[sp][1] * v; C[o + 2] = pal[sp][2] * v; C[o + 3] = cell[sp]; c++;
      }
    }
    this.far.geometry.instanceCount = c; this.fPos.needsUpdate = true; this.fCol.needsUpdate = true;
  }
  fillGrass(px, pz, tx, tz, season) {
    const R = Math.ceil(GRASS_R / GRASS_TILE); let cg = 0, cf = 0, cr = 0;
    const gcol = [[0.75, 1.0, 0.6], [0.6, 0.95, 0.5], [1.0, 0.85, 0.45], [0.8, 0.72, 0.5]][season];
    const rcol = [[0.55, 0.9, 0.4], [0.4, 0.85, 0.25], [1.0, 0.82, 0.3], [0.7, 0.6, 0.4]][season];
    const riceH = [0.28, 0.75, 0.9, 0.12][season];
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const gx0 = (tx + i) * 8, gz0 = (tz + j) * 8;
      for (let b = 0; b < 8; b++) for (let a = 0; a < 8; a++) {
        const gx = gx0 + a, gz = gz0 + b; const r1 = HF.hash2(gx * 5 + 3, gz * 3 + 11), r2 = HF.hash2(gx * 9 + 1, gz * 7 + 5);
        const x = (gx + r1) * 2, z = (gz + r2) * 2; if (Math.hypot(x - px, z - pz) > GRASS_R) continue;
        const h = HF.sample(x, z); const S = HF.S;
        if (h < 1.0 || S.road > 0.62 || S.gravel > 0.4 || HF.inPrecinct(x, z, -1)) continue; const town = S.town > 0.5; if (town && r2 > 0.7) continue; // 人の踏む所はまばらに
        const rot = r1 * 6.28, farmed = S.farm > 0.2;
        if (S.paddy > 0.5 && Math.abs(HF.baseH(x + 3, z) - HF.baseH(x - 3, z)) + Math.abs(HF.baseH(x, z + 3) - HF.baseH(x, z - 3)) < 1.3) { // 稲は株を詰めて植える
          if (cr >= 5996) continue;
          for (let q = 0; q < 4; q++) { const ox = (q & 1) - 0.5, oz = (q >> 1) - 0.5; this._p.set(x + ox, HF.sample(x + ox, z + oz) - 0.02, z + oz); if (HF.S.paddy < 0.5) continue; this._q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rot + q); this._s.set(0.9, riceH, 0.9); this._m.compose(this._p, this._q, this._s); this.rice.setMatrixAt(cr, this._m); this.rice.instanceColor.setXYZ(cr, rcol[0] * 0.42, rcol[1] * 0.42, rcol[2] * 0.36); cr++; }
          continue;
        }
        const f = HF.forestAt(x, z);
        if (f > 0.45) { if (cf < 3000 && r2 < 0.55) { const s = 0.7 + r1 * 0.7; this._p.set(x, h - 0.03, z); this._q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rot); this._s.set(s * 1.3, s * 0.8, s * 1.3); this._m.compose(this._p, this._q, this._s); this.fern.setMatrixAt(cf, this._m); this.fern.instanceColor.setXYZ(cf, 0.36, 0.44, 0.28); cf++; } continue; }
        // 草は一株ずつ違う丈で、地面の色になじませる
        const nr = Math.hypot(x - px, z - pz) < 24, n = town ? (nr ? 6 : 3) : f > 0.2 ? 5 : nr ? 7 : 8, gx1 = HF.sample(x + 1, z) - h, gz1 = HF.sample(x, z + 1) - h; if (gx1 * gx1 + gz1 * gz1 > 0.5) continue; // 崖には生えない
        for (let q = 0; q < n * this.grassK && cg < 24000; q++) {
          const u1 = HF.hash2(gx * 13 + q * 31, gz * 17 + 7), u2 = HF.hash2(gx * 19 + 3, gz * 23 + q * 37), ox = u1 * 2.2 - 1.1, oz = u2 * 2.2 - 1.1; const sc = 0.55 + ((u1 * 7.3) % 1) * 0.6, tall = (0.28 + Math.pow((u2 * 5.7) % 1, 3) * 0.55) * (farmed ? 0.7 : 1);
          if (town && solidAt(x + ox, h + 0.6, z + oz)) continue;
          this._p.set(x + ox, h + gx1 * ox + gz1 * oz - 0.04, z + oz); this._q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, u1 * 40); this._s.set(sc, tall, sc); this._m.compose(this._p, this._q, this._s); this.grass.setMatrixAt(cg, this._m);
          const v = 0.27 + u2 * 0.16, dry = (u1 * 11.1) % 1 > 0.7 ? 1.35 : 1; this.grass.instanceColor.setXYZ(cg, gcol[0] * v * dry, gcol[1] * v, gcol[2] * v * 0.8); cg++;
        }
      }
    }
    for (const [im, c] of [[this.grass, cg], [this.fern, cf], [this.rice, cr]]) { im.count = c; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; }
  }
  // 近くの幹（当たり判定・打撃用）。fn(x, y, z, 半径, 樹種番号)
  forTrunksNear(x, z, r, fn) {
    if (!this.nearList) return;
    const tx = Math.floor(x / NEAR_TILE), tz = Math.floor(z / NEAR_TILE);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const t = this.nearTiles.get((tx + i) + ',' + (tz + j)); if (!t) continue;
      for (let k = 0; k < t.length; k += 7) { const dx = t[k] - x, dz = t[k + 2] - z; if (dx * dx + dz * dz < r * r) fn(t[k], t[k + 1], t[k + 2], SPECIES[t[k + 5]].r * t[k + 3], t[k + 5]); }
    }
  }
}
