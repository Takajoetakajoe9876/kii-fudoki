// 足もとの草むら：一本ずつの葉を、頂点シェーダーで主人公のまわりに敷きつめる。高さと濃さは小さな地図から引く。
import * as THREE from '../lib/three.module.min.js';
import * as HF from './heightfield.js';
import { patch } from './gfx.js';
import { platformY, solidAt } from './collide.js';

const N = 128, STEP = 0.5; // 地図の升目の数と幅（m）。64 m 四方を、歩くにつれて端から描き足す
const LEVEL = { low: [60, 0.28, 6], medium: [104, 0.23, 9], high: [160, 0.20, 9], ultra: [210, 0.18, 10] }; // [一辺の株数, 株の間隔 m, 一株の葉数]
// 描かれている地面（2.25 m の三角の面）の高さ。計算上の高さとのずれで草が埋もれないように使う
const M = 2.25, gh = new Map();
function gridH(i, j) { const k = i * 65536 + j; let v = gh.get(k); if (v === undefined) { if (gh.size > 12000) gh.clear(); gh.set(k, v = HF.sample(i * M, j * M)); } return v; }
export function meshH(x, z) { const gx = x / M, gz = z / M, i = Math.floor(gx), j = Math.floor(gz), u = gx - i, w = gz - j, b = gridH(i + 1, j), c = gridH(i, j + 1); if (u + w < 1) { const a = gridH(i, j); return a + u * (b - a) + w * (c - a); } const d = gridH(i + 1, j + 1); return d + (1 - u) * (c - d) + (1 - w) * (b - d); }
export class Turf {
  constructor(scene) {
    this.scene = scene; this.data = new Float32Array(N * N * 4); this.tex = new THREE.DataTexture(this.data, N, N, THREE.RGBAFormat, THREE.FloatType); this.tex.magFilter = this.tex.minFilter = THREE.NearestFilter; this.cx = this.cz = null;
    this.u = { tMap: { value: this.tex }, uC: { value: new THREE.Vector4() }, uPl: { value: new THREE.Vector3() } };
    this.mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.82, envMapIntensity: 0.7, side: THREE.DoubleSide }), 'turf', (sh) => {
      Object.assign(sh.uniforms, this.u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
uniform sampler2D tMap; uniform vec4 uRm; uniform vec3 uRh; uniform vec4 uC; uniform vec3 uPl; uniform float uTime; uniform vec4 uWind; varying vec3 vTc; varying float vT;
float th( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1030 ) ); p += dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y ) * p.x ); }
vec4 tm( ivec2 c ) { return texelFetch( tMap, ivec2( c.x & ${N - 1}, c.y & ${N - 1} ), 0 ); }
vec4 tb( vec2 w ) { vec2 g = w / ${STEP.toFixed(2)}; ivec2 i = ivec2( floor( g ) ); vec2 f = fract( g ); return mix( mix( tm( i ), tm( i + ivec2( 1, 0 ) ), f.x ), mix( tm( i + ivec2( 0, 1 ) ), tm( i + ivec2( 1, 1 ) ), f.x ), f.y ); }`)
        .replace('#include <beginnormal_vertex>', `int gn = int( uC.z ); vec2 gc = uC.xy + vec2( float( gl_InstanceID % gn ), float( gl_InstanceID / gn ) ) - floor( uC.z * 0.5 ); float bi = position.z, h1 = th( gc + bi * 17.3 ), h2 = th( gc.yx + bi * 7.1 + 3.0 ), h3 = th( gc * 1.7 + bi * 31.0 );
  vec2 wp = ( gc + vec2( h1, h2 ) * 1.25 ) * uC.w; vec4 mp = tb( wp ); float rad = uC.z * uC.w * 0.5, ds = distance( wp, uPl.xz ), fd = 1.0 - smoothstep( rad * 0.45, rad * 0.98, ds + h1 * 1.5 );
  float pt = th( floor( wp * 0.7 ) ) * 0.35 + 0.75; float hh = ( 0.07 + 0.20 * h3 * h3 * h3 + 0.07 * h1 ) * pt * fd * ( 0.6 + 0.4 * mp.y ) * step( h2 * 0.98 + 0.01, mp.y * 1.35 );
  { vec2 e = wp - uRm.xy; if ( mp.x < uRh.z && abs( e.x * uRm.z - e.y * uRm.w ) < uRh.x + 0.1 && abs( e.x * uRm.w + e.y * uRm.z ) < uRh.y + 0.1 ) hh = 0.0; }
  float an = h3 * 6.2832 + h1 * 3.0; vec2 dr = vec2( cos( an ), sin( an ) ); float t = position.y, wd = ( 0.0055 + 0.0045 * h2 ) * ( 1.0 + ds * 0.11 ) * ( 1.0 - t * t * 0.92 );
  float gu = sin( uTime * 1.7 + wp.x * 0.45 + wp.y * 0.6 ) * 0.5 + sin( uTime * 3.7 + wp.x * 1.4 + h1 * 6.0 ) * 0.22; vec2 bend = dr * ( 0.35 + 0.6 * h2 ) + uWind.xy * uWind.z * ( 0.25 + gu * 0.45 );
  vec2 aw = wp - uPl.xz; float pr = ( 1.0 - smoothstep( 0.12, 0.55, length( aw ) ) ); bend += aw / max( length( aw ), 0.05 ) * pr * 2.2; float hv = hh * ( 1.0 - 0.6 * pr );
  vec3 gp = vec3( wp.x, mp.x - 0.012, wp.y ) + vec3( bend.x * t * t * hv, t * hv, bend.y * t * t * hv ) + vec3( -dr.y, 0.0, dr.x ) * position.x * wd * step( 0.004, hh );
  vec3 objectNormal = normalize( vec3( dr.x * 0.35 - bend.x * t * 0.3 + position.x * -dr.y * 0.4, 1.0, dr.y * 0.35 - bend.y * t * 0.3 + position.x * dr.x * 0.4 ) );
  vT = t; vTc = mix( vec3( 1.0 ), vec3( 1.55, 1.22, 0.75 ), step( 0.78, h2 ) * 0.8 ) * ( 0.75 + 0.5 * h1 );`)
        .replace('#include <begin_vertex>', 'vec3 transformed = gp;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTc; varying float vT; uniform vec4 uSeason; uniform float uSnow, uWet;')
        .replace('#include <map_fragment>', `vec3 gs = uSeason.x * vec3( 1.0, 1.10, 0.80 ) + uSeason.y * vec3( 0.80, 1.02, 0.72 ) + uSeason.z * vec3( 1.35, 1.0, 0.60 ) + uSeason.w * vec3( 1.35, 1.05, 0.72 );
  diffuseColor.rgb = vec3( 0.150, 0.158, 0.052 ) * gs * vTc * ( 0.55 + 0.85 * vT ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.8, 0.83, 0.88 ), clamp( uSnow - 1.0, 0.0, 1.0 ) * smoothstep( 0.2, 0.7, vT ) * 0.85 );`)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ vec3 vd = normalize( vViewPosition ); float bk = pow( max( dot( -vd, normalize( ( viewMatrix * vec4( uSunDirF, 0.0 ) ).xyz ) ), 0.0 ), 3.0 ); totalEmissiveRadiance += diffuseColor.rgb * uSunColF * vT * ( 0.05 + 0.85 * bk ); }');
    });
    this.setQuality('high');
  }
  setQuality(q) {
    const L = LEVEL[q] || LEVEL.high; if (this.L === L) return; this.L = L; if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); }
    const g = new THREE.InstancedBufferGeometry(), p = [], id = []; for (let b = 0; b < L[2]; b++) { const o = p.length / 3; p.push(-1, 0, b, 1, 0, b, -1, 0.45, b, 1, 0.45, b, 0, 1, b); id.push(o, o + 1, o + 2, o + 2, o + 1, o + 3, o + 2, o + 3, o + 4); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((v, i) => +(i % 3 === 1)), 3)); g.setIndex(id); g.instanceCount = L[0] * L[0];
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.scene.add(this.mesh);
  }
  cell(i, j) {
    const x = i * STEP, z = j * STEP, h = HF.sample(x, z), S = HF.S, o = ((j & (N - 1)) * N + (i & (N - 1))) * 4; const rw = S.road; let k = 1;
    if (h < 0.9 || HF.inPrecinct(x, z) || S.paddy > 0.3 || S.water > h - 0.1) k = 0; else { k *= S.roadD > 1e8 ? 1 : Math.min(1, Math.max(0, (S.roadD - S.roadHw + 1.15) / 1.0)); k *= 1 - Math.min(1, S.gravel * 2.2); const tw = S.town, rd = S.roadD; if (tw > 0.05) { const q = HF.vnoise(x * 0.33, z * 0.33) * 0.7 + HF.vnoise(x * 1.1 + 9, z * 1.1) * 0.3 + Math.min(0.25, Math.max(0, (rd - 3) * 0.03)); k *= 1 - tw + tw * Math.min(1, Math.max(0, (q - 0.36) / 0.2)) * 0.95; if (k > 0 && (platformY(x, z, h + 1.5) > h - 0.3 || solidAt(x, h + 0.5, z))) k = 0; } if (S.farm > 0.2) k *= 0.8; if (k > 0) { const f = HF.forestAt(x, z); k *= 1 - Math.min(0.65, f * 0.9); const sl = Math.hypot(HF.baseH(x + 1, z) - HF.baseH(x - 1, z), HF.baseH(x, z + 1) - HF.baseH(x, z - 1)) / 2 * (1 - rw); k *= 1 - Math.min(1, Math.max(0, (sl - 0.75) / 0.4)); } }
    this.data[o] = meshH(x, z); this.data[o + 1] = k;
  }
  // 家が建ったら、床の上に生えないよう描き直す（数行ずつ）
  refresh() { this.todo = N; }
  update(x, y, z) {
    const cx = Math.round(x / STEP), cz = Math.round(z / STEP), H = N / 2; this.u.uPl.value.set(x, y, z); this.u.uC.value.set(Math.floor(x / this.L[1]), Math.floor(z / this.L[1]), this.L[0], this.L[1]);
    if (this.todo > 0 && this.cx !== null) { for (let r = 0; r < 6 && this.todo > 0; r++) { const j = this.cz - H + --this.todo; for (let i = this.cx - H; i < this.cx + H; i++) this.cell(i, j); } this.tex.needsUpdate = true; }
    if (this.cx !== null && Math.abs(cx - this.cx) < 4 && Math.abs(cz - this.cz) < 4) return; const all = this.cx === null || Math.abs(cx - this.cx) >= H || Math.abs(cz - this.cz) >= H, ox = this.cx, oz = this.cz;
    for (let j = cz - H; j < cz + H; j++) for (let i = cx - H; i < cx + H; i++) { if (!all && i >= ox - H && i < ox + H && j >= oz - H && j < oz + H) { i = Math.min(cx + H, ox + H) - 1; continue; } this.cell(i, j); }
    this.cx = cx; this.cz = cz; this.tex.needsUpdate = true;
  }
}
