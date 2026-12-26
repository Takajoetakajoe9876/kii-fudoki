// 地形メッシュ。四分木で、近くは細かく（2.25 m 格子）、遠くは粗く張る。
import * as THREE from '../lib/three.module.min.js';
import * as HF from './heightfield.js';
import { world } from './world.js';
import { WORLD_W, WORLD_D } from './config.js';
import { CANOPY } from './vegetation.js';
import { U, patch, noiseTexture, texFile } from './gfx.js';

const ROOT = 4608, MAX_LEVEL = 6, N = 32;      // 葉は 72 m 四方、32 分割
const SPLIT = 1.55, MERGE = 1.8;
const V = N + 1, VS = V * V;

let indexAttr = null;
function sharedIndex() {
  if (indexAttr) return indexAttr;
  const idx = [];
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const a = z * V + x, b = a + 1, c = a + V, d = c + 1; idx.push(a, c, b, b, c, d); }
  // すそ（隣と細かさが違っても隙間が見えないよう、縁を下へ垂らす）
  const edge = (get, flip) => { for (let i = 0; i < N; i++) { const a = get(i), b = get(i + 1), sa = VS + skirtOf(a), sb = VS + skirtOf(b); if (flip) idx.push(a, b, sa, b, sb, sa); else idx.push(a, sa, b, b, sa, sb); } };
  edge((i) => i, false); edge((i) => N * V + i, true); edge((i) => i * V, true); edge((i) => i * V + N, false);
  indexAttr = new THREE.BufferAttribute(new Uint16Array(idx), 1);
  return indexAttr;
}
// 縁の頂点 → すそ頂点の番号
const skirtMap = new Map(); let skirtCount = 0;
function skirtOf(v) { let s = skirtMap.get(v); if (s === undefined) { s = skirtCount++; skirtMap.set(v, s); } return s; }

export class Terrain {
  constructor(scene) {
    this.scene = scene; this.group = new THREE.Group(); scene.add(this.group);
    this.material = this.makeMaterial();
    this.roots = [];
    for (let z = 0; z < WORLD_D; z += ROOT) for (let x = 0; x < WORLD_W; x += ROOT) this.roots.push(this.node(x, z, ROOT, 0));
    this.queue = []; this.built = 0;
    sharedIndex();
  }
  node(x, z, size, level) { return { x, z, size, level, mesh: null, empty: false, children: null, minY: -40, maxY: 320, known: false, queued: false }; }

  makeMaterial() {
    const g = (n) => [texFile('g_' + n + '_c.jpg'), texFile('g_' + n + '_n.jpg', true, false)]; const G = g('grass'), K = g('rock'), S = g('soil'), V_ = g('gravel'), F = g('forest');
    const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 }); m.defines.KII_TER = '';
    this.tu = { tGrass: { value: G[0] }, tGrassN: { value: G[1] }, tRock: { value: K[0] }, tRockN: { value: K[1] }, tSoil: { value: S[0] }, tSoilN: { value: S[1] }, tGravel: { value: V_[0] }, tGravelN: { value: V_[1] }, tForest: { value: F[0] }, tNoise: { value: noiseTexture(256) }, tCanopy: CANOPY.c, tCanopyN: CANOPY.n, uTer: { value: [0, 1, 2].map((i) => { const f = world.terraces[i]; return f ? new THREE.Vector3(f.x, f.z, f.r * 1.2) : new THREE.Vector3(0, 0, 0); }) } };
    patch(m, 'terrain', (sh) => {
      Object.assign(sh.uniforms, this.tu);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aMask; varying vec4 vMask; varying vec3 vWPos; varying vec3 vWN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMask = aMask; vWPos = ( modelMatrix * vec4( position, 1.0 ) ).xyz; vWN = normal;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec4 vMask; varying vec3 vWPos; varying vec3 vWN;
uniform sampler2D tGrass, tGrassN, tRock, tRockN, tSoil, tSoilN, tGravel, tGravelN, tForest, tNoise, tCanopy, tCanopyN;
uniform vec4 uSeason; uniform float uWet; uniform float uSnow; uniform vec2 uTreeFade; uniform vec3 uTer[3]; uniform vec4 uRm; uniform vec3 uRh;
float kiiPaddyWater = 0.0; vec3 kiiN = vec3( 0.0, 1.0, 0.0 ); float kiiRough = 0.95;
// 同じ絵を向きと大きさを変えて重ね、繰り返しを隠す
vec3 kT( sampler2D s, vec2 p, float k ) { return mix( texture2D( s, p ).rgb, texture2D( s, vec2( p.y * 0.41 - p.x * 0.23, p.x * 0.41 + p.y * 0.23 ) + 0.37 ).rgb, k ); }`)
        .replace('#include <map_fragment>', `
  { vec2 e = vWPos.xz - uRm.xy; if ( vWPos.y < uRh.z && abs( e.x * uRm.z - e.y * uRm.w ) < uRh.x && abs( e.x * uRm.w + e.y * uRm.z ) < uRh.y ) discard; }
  vec2 tuv = vWPos.xz; vec3 wn = normalize( vWN ); float slope = 1.0 - wn.y;
  float dist = length( vWPos - cameraPosition );
  vec4 nzA = texture2D( tNoise, tuv * 0.0021 ); vec4 nzB = texture2D( tNoise, tuv * 0.037 );
  float nearK = 1.0 - smoothstep( 120.0, 420.0, dist );
  float brk = smoothstep( 0.3, 0.7, nzB.g );
  vec3 grass = mix( vec3( 0.100, 0.112, 0.046 ), kT( tGrass, tuv * 0.27, brk * 0.75 ) * 1.12, nearK ) * ( 0.70 + 0.62 * nzA.r );
  grass = mix( grass, grass * vec3( 1.32, 1.08, 0.72 ), smoothstep( 0.5, 0.8, nzA.b ) * 0.7 );
  vec3 gSeason = uSeason.x * vec3( 1.0, 1.08, 0.86 ) + uSeason.y * vec3( 0.86, 1.0, 0.8 ) + uSeason.z * vec3( 1.2, 0.98, 0.62 ) + uSeason.w * vec3( 1.12, 0.98, 0.72 );
  grass *= gSeason;
  grass = mix( vec3( dot( grass, vec3( 0.35, 0.5, 0.15 ) ) ), grass, 0.74 ) * vec3( 0.80, 0.78, 0.68 );
  { float hill = ( 1.0 - vMask.z ) * smoothstep( 0.01, 0.07, slope ); vec4 nzC = texture2D( tNoise, tuv * 0.013 + 0.31 ), nzD = texture2D( tNoise, tuv * 0.19 ); // 斜面は笹や茅、裸土がまだらに混じる
    float br = smoothstep( 0.42, 0.62, nzC.r * 0.5 + nzB.b * 0.3 + nzD.g * 0.2 ); grass *= 1.0 - 0.46 * br * hill; grass = mix( grass, vec3( 0.135, 0.105, 0.055 ) * ( 0.7 + 0.6 * nzD.r ), hill * 0.62 * smoothstep( 0.50, 0.66, nzC.b * 0.55 + nzB.r * 0.25 + nzD.b * 0.2 ) ); grass *= 0.82 + 0.36 * mix( 0.5, nzD.r, nearK ); }
  float sideX = smoothstep( 0.35, 0.65, abs( wn.x ) / ( abs( wn.x ) + abs( wn.z ) + 1e-4 ) ); vec2 ruX = vWPos.zy * 0.17, ruZ = vWPos.xy * 0.17;
  vec3 rock = mix( vec3( 0.19, 0.175, 0.14 ), mix( texture2D( tRock, ruZ ).rgb, texture2D( tRock, ruX ).rgb, sideX ), nearK ) * mix( vec3( 1.0 ), texture2D( tRock, vWPos.xy * 0.021 ).rgb * 5.0, 0.35 ) * ( 0.85 + 0.3 * nzA.g );
  rock = mix( vec3( dot( rock, vec3( 0.3, 0.59, 0.11 ) ) ), rock, 0.5 ) * vec3( 0.80, 0.765, 0.69 );
  vec3 soil = mix( vec3( 0.20, 0.13, 0.068 ), kT( tSoil, tuv * 0.38, brk * 0.6 ), nearK );
  vec3 floorC = mix( vec3( 0.108, 0.066, 0.026 ), kT( tForest, tuv * 0.30, brk * 0.6 ), nearK );
  vec3 gravel = mix( vec3( 0.21, 0.205, 0.19 ), kT( tGravel, tuv * 0.52, brk * 0.5 ), nearK ) * 1.35;
  vec3 col = grass;
  float forest = vMask.w;
  col = mix( col, floorC, forest * 0.9 * smoothstep( 0.25, 0.6, forest + ( nzB.r - 0.5 ) * 0.5 ) );
  col *= 1.0 - 0.52 * forest * smoothstep( 40.0, 130.0, dist );
  // 遠くの森は樹冠の色で塗る（近くは実際の木が立つ）
  float can = forest * smoothstep( uTreeFade.x, uTreeFade.y, dist );
  // 真上から撮った森を、斜面では引き伸びないよう高さも使って貼る
  vec2 cuv = vec2( tuv.x, - tuv.y ) + vec2( wn.x, - wn.z ) * vWPos.y * 0.9; vec2 cu1 = cuv / 64.0, cu2 = vec2( cuv.y * 0.83 + cuv.x * 0.31, - cuv.x * 0.83 + cuv.y * 0.31 ) / 118.0; float cm = smoothstep( 0.35, 0.65, nzB.r * 0.5 + nzA.g * 0.5 );
  vec3 canopy = mix( texture2D( tCanopy, cu1 ).rgb, texture2D( tCanopy, cu2 ).rgb, cm ) * 0.86; canopy *= 0.72 + 0.55 * nzA.r + 0.25 * nzB.b;
  vec3 cnT = mix( texture2D( tCanopyN, cu1 ).rgb, texture2D( tCanopyN, cu2 ).rgb, cm * 0.6 ) * 2.0 - 1.0;
  col = mix( col, canopy, can );
  float rk = smoothstep( 0.30, 0.48, slope + ( nzB.g - 0.5 ) * 0.14 );
  col = mix( col, rock, rk * ( 1.0 - can * 0.75 ) );
  float sand = 1.0 - smoothstep( 0.35, 1.0, vWPos.y + ( nzB.b - 0.5 ) * 0.5 );
  col = mix( col, mix( gravel, soil * vec3( 1.9, 1.95, 2.1 ), 0.72 ), sand * ( 1.0 - rk ) );
  col = mix( col, gravel, vMask.x );
  // 耕地：平らな面は田（季節で水・青田・稲穂・刈田）、段の法面は草
  float flatn = smoothstep( 0.972, 0.994, wn.y );
  vec3 paddy = uSeason.x * vec3( 0.075, 0.082, 0.055 ) + uSeason.y * vec3( 0.11, 0.21, 0.035 ) + uSeason.z * vec3( 0.42, 0.29, 0.07 ) + uSeason.w * vec3( 0.20, 0.145, 0.08 );
  paddy *= 0.85 + 0.3 * nzB.r;
  // 畦で一枚ずつ区切る。並びは少しゆがみ、一枚ごとに水の張りぐあいと色が違う
  vec2 pq = vWPos.xz + ( nzA.rg - 0.5 ) * 26.0; pq = vec2( pq.x * 0.94 + pq.y * 0.34, - pq.x * 0.34 + pq.y * 0.94 ) / vec2( 27.0, 15.0 ); pq.x += floor( pq.y ) * 0.37; vec2 pf = fract( pq ), pid = floor( pq ); float ph1 = fract( sin( dot( pid, vec2( 12.99, 78.23 ) ) ) * 43758.5 ), ph2 = fract( ph1 * 91.7 );
  vec2 pe = min( pf, 1.0 - pf ) * vec2( 27.0, 15.0 ); float pw = max( 0.0, fwidth( pq.y ) * 15.0 ); float aze = ( 1.0 - smoothstep( 0.35, 0.75 + pw, min( pe.x, pe.y ) ) ) * ( 1.0 - 0.5 * smoothstep( 1.0, 6.0, pw ) );
  paddy *= 0.72 + 0.56 * ph1; paddy = mix( paddy, vec3( 0.125, 0.19, 0.045 ), uSeason.x * step( 0.72, ph2 ) * 0.85 ); paddy = mix( paddy, grass * 0.82, aze );
  float farm = vMask.y;
  // 千枚田：高さで切った細い棚。石積みの縁と、空を映す水面を遠くからも見せる
  float ter = 0.0, terW = 0.0; for ( int i = 0; i < 3; i ++ ) ter = max( ter, 1.0 - step( uTer[ i ].z, distance( vWPos.xz, uTer[ i ].xy ) ) ); ter *= smoothstep( 0.35, 0.6, farm );
  if ( ter > 0.0 ) { float ty = vWPos.y / 1.3 + 0.5, tf = abs( fract( ty ) - 0.5 ), fwT = fwidth( ty ); terW = smoothstep( 0.27 - fwT, 0.33 + fwT, tf ) * smoothstep( 0.02, 0.05, slope + fwT ); float tid = fract( sin( floor( ty ) * 12.9898 + floor( ( vWPos.x + vWPos.z * 0.6 ) / 23.0 + fract( sin( floor( ty ) * 3.7 ) * 99.0 ) ) * 78.233 ) * 43758.5 );
    flatn = mix( flatn, 1.0 - terW, ter ); rk *= 1.0 - ter; aze = mix( aze, 0.0, ter ); ph1 = mix( ph1, 0.45 + tid * 0.55, ter ); ph2 = mix( ph2, tid * 0.86, ter );
    paddy = mix( paddy, paddy * ( 0.8 + 0.5 * tid ), ter ); }
  col = mix( col, mix( grass * 1.1, paddy, flatn ), farm * ( 1.0 - rk ) );
  col = mix( col, mix( rock * 1.25, grass * 1.05, 0.35 + 0.4 * nzB.g ), ter * terW );
  // 田の水：浅い水面に、土の盛り上がりと濁りがまだらに残る
kiiPaddyWater = farm * flatn * uSeason.x * ( 1.0 - aze ) * step( 0.38, ph1 ) * ( 1.0 - 0.7 * step( 0.72, ph2 ) ) * max( ter, smoothstep( 0.22, 0.42, nzB.g * 0.45 + nzA.r * 0.55 ) );
  col = mix( col, soil * 1.18, vMask.z * 0.95 * ( 0.18 + 0.82 * smoothstep( 0.36, 0.64, nzB.r * 0.6 + nzB.b * 0.4 + ( vMask.z - 0.6 ) * 0.5 ) ) * ( 1.0 - rk * 0.6 ) );
  // 雪（冬の高所）
  float snow = min( uSnow, 1.0 ) * smoothstep( 0.0, 1.0, ( vWPos.y - 70.0 + nzA.r * 40.0 ) / 40.0 + max( uSnow - 1.0, 0.0 ) * ( 1.7 + 1.1 * nzB.g ) - vMask.z * 0.35 * max( uSnow - 1.0, 0.0 ) ) * smoothstep( 0.55, 0.25, slope );
  col = mix( col, vec3( 0.9, 0.92, 0.95 ), snow );
  col *= 1.0 - uWet * 0.30;
  // 凹凸：いちばん効いている地面の法線を世界座標で足す
  float kSoil = clamp( vMask.z * 0.9 + forest * 0.9, 0.0, 1.0 ), kGr = clamp( max( vMask.x, sand * 0.4 ), 0.0, 1.0 ); float nk = nearK * ( 1.0 - snow );
  vec3 nG = texture2D( tGrassN, tuv * 0.27 ).xyz * 2.0 - 1.0, nS = texture2D( tSoilN, tuv * 0.34 ).xyz * 2.0 - 1.0, nV = texture2D( tGravelN, tuv * 0.52 ).xyz * 2.0 - 1.0;
  vec2 fl = mix( mix( nG.xy, nS.xy * 1.3, kSoil ), nV.xy * 1.2, kGr ) * ( 1.0 - rk ) * ( 1.0 - kiiPaddyWater );
  vec3 rZ = texture2D( tRockN, ruZ ).xyz * 2.0 - 1.0, rX = texture2D( tRockN, ruX ).xyz * 2.0 - 1.0; vec3 rn = mix( vec3( rZ.x, rZ.y, 0.0 ), vec3( 0.0, rX.y, rX.x ), sideX ) * 1.7 * rk;
  vec3 wnT = normalize( mix( wn, mix( vec3( 0.0, 1.0, 0.0 ), normalize( vec3( wn.x, 0.25 * length( wn.xz ), wn.z ) + vec3( 0.0, 1e-3, 0.0 ) ), terW ), ter * 0.85 ) );
  kiiN = normalize( wnT + ( vec3( fl.x, 0.0, fl.y ) + rn ) * nk ); kiiRough = mix( mix( 0.97, 0.86, rk ), 0.8, kGr );
  // 森の遠景は、樹冠の起伏ぶんの陰影を付ける
  kiiN = normalize( mix( kiiN, normalize( wn * 0.9 + vec3( cnT.x, max( cnT.y, 0.0 ) * 0.5, cnT.z ) * 1.1 ), can ) );
  diffuseColor.rgb = col;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = kiiRough;\nroughnessFactor = mix( roughnessFactor, 0.12, kiiPaddyWater ); roughnessFactor = mix( roughnessFactor, 0.5, uWet * 0.6 );')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.indirectSpecular *= mix( 1.0, mix( 0.30, 0.85, ter ), kiiPaddyWater );')
        .replace('#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( kiiN, 0.0 ) ).xyz );');
    });
    return m;
  }

  build(node) {
    const { x, z, size } = node; const step = size / N; const G = N + 3;
    const hs = this._hs || (this._hs = new Float32Array(G * G));
    const pos = new Float32Array((VS + 4 * N) * 3), nor = new Float32Array((VS + 4 * N) * 3), mask = new Uint8Array((VS + 4 * N) * 4);
    let mn = 1e9, mx = -1e9;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const wx = x + (i - 1) * step, wz = z + (j - 1) * step;
      const h = HF.sample(wx, wz); hs[j * G + i] = h;
      if (i >= 1 && j >= 1 && i <= V && j <= V) {
        const v = (j - 1) * V + (i - 1);
        pos[v * 3] = (i - 1) * step; pos[v * 3 + 1] = h; pos[v * 3 + 2] = (j - 1) * step;
        if (h < mn) mn = h; if (h > mx) mx = h;
        const S = HF.S;
        mask[v * 4] = S.gravel * 255; mask[v * 4 + 1] = S.farm * 255; mask[v * 4 + 2] = Math.max(S.town * 0.8, S.road * 0.5) * 255; mask[v * 4 + 3] = HF.forestAt(wx, wz) * 255;
      }
    }
    node.minY = mn; node.maxY = mx; node.known = true;
    if (mx < -2.5) { node.empty = true; return; }      // 深い海の底は張らない
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
      const g = (j + 1) * G + (i + 1); const dx = hs[g + 1] - hs[g - 1], dz = hs[g + G] - hs[g - G];
      const l = Math.hypot(dx, 2 * step, dz); const v = j * V + i;
      nor[v * 3] = -dx / l; nor[v * 3 + 1] = 2 * step / l; nor[v * 3 + 2] = -dz / l;
    }
    const drop = size * 0.06 + 1.5;
    for (const [v, s] of skirtMap) {
      const o = (VS + s) * 3, p = v * 3;
      pos[o] = pos[p]; pos[o + 1] = pos[p + 1] - drop; pos[o + 2] = pos[p + 2];
      nor[o] = nor[p]; nor[o + 1] = nor[p + 1]; nor[o + 2] = nor[p + 2];
      mask[(VS + s) * 4] = mask[v * 4]; mask[(VS + s) * 4 + 1] = mask[v * 4 + 1]; mask[(VS + s) * 4 + 2] = mask[v * 4 + 2]; mask[(VS + s) * 4 + 3] = mask[v * 4 + 3];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aMask', new THREE.BufferAttribute(mask, 4, true));
    g.setIndex(sharedIndex());
    g.boundingBox = new THREE.Box3(new THREE.Vector3(0, mn - drop, 0), new THREE.Vector3(size, mx, size));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(size / 2, (mn + mx) / 2, size / 2), Math.hypot(size, size, mx - mn + drop) / 2 + 1);
    const m = new THREE.Mesh(g, this.material);
    m.position.set(x, 0, z); m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); m.visible = false;
    this.group.add(m); node.mesh = m; this.built++;
  }
  ready(n) { return n.mesh || n.empty; }
  drop(node) {
    if (node.mesh) { this.group.remove(node.mesh); node.mesh.geometry.dispose(); node.mesh = null; }
    if (node.children) { for (const c of node.children) this.drop(c); node.children = null; }
    node.empty = false; node.queued = false; node.dead = true;
  }
  dist(node, cam) {
    const dx = Math.max(node.x - cam.x, 0, cam.x - node.x - node.size), dz = Math.max(node.z - cam.z, 0, cam.z - node.z - node.size);
    const dy = node.known ? Math.max(node.minY - cam.y, 0, cam.y - node.maxY) : 0;
    return Math.hypot(dx, dy, dz);
  }
  want(node) { if (!this.ready(node) && !node.queued) { node.queued = true; this.queue.push(node); } }
  visit(node, cam) {
    const d = this.dist(node, cam); node.d = d;
    const split = node.level < MAX_LEVEL && !node.empty && d < node.size * (node.children ? MERGE : SPLIT);
    if (split) {
      if (!node.children) { const h = node.size / 2, l = node.level + 1; node.children = [this.node(node.x, node.z, h, l), this.node(node.x + h, node.z, h, l), this.node(node.x, node.z + h, h, l), this.node(node.x + h, node.z + h, h, l)]; }
      let all = true; for (const c of node.children) { c.d = this.dist(c, cam); if (!this.ready(c)) { all = false; this.want(c); } }
      if (all) { if (node.mesh) node.mesh.visible = false; for (const c of node.children) this.visit(c, cam); return; }
      for (const c of node.children) this.hide(c);
    } else if (node.children) { for (const c of node.children) this.drop(c); node.children = null; node.dead = false; }
    if (!this.ready(node)) this.want(node); else if (node.mesh) node.mesh.visible = true;
  }
  hide(node) { if (node.mesh) node.mesh.visible = false; if (node.children) for (const c of node.children) this.hide(c); }
  // 毎フレーム。budgetMs の範囲で不足分を作る。戻り値は残りの件数
  update(cam, budgetMs = 5) {
    for (const r of this.roots) this.visit(r, cam);
    if (this.queue.length) {
      this.queue.sort((a, b) => (b.d - b.size * 0.2) - (a.d - a.size * 0.2));
      const t0 = performance.now();
      while (this.queue.length && performance.now() - t0 < budgetMs) {
        const n = this.queue.pop(); n.queued = false;
        if (!n.dead && !this.ready(n)) this.build(n);
      }
    }
    return this.queue.length;
  }
}
