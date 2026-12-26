// 描画の共通部品：共有 uniform、霧の差し替え、材質への差し込み、手続き的に描くテクスチャ。
import * as THREE from '../lib/three.module.min.js';

export const U = {
  uTime: { value: 0 },
  uMist: { value: new THREE.Vector4(0, 20, 0.06, 0) },   // x: 谷霧の濃さ y: 霧の上端 z: 高さ方向の減り方 w: 予備
  uSunDirF: { value: new THREE.Vector3(0.3, 0.8, 0.2) },
  uSunColF: { value: new THREE.Color(1, 0.9, 0.7) },
  uSeason: { value: new THREE.Vector4(1, 0, 0, 0) },     // 春・夏・秋・冬の重み
  uWind: { value: new THREE.Vector4(1, 0.3, 0.6, 0) },   // xz: 向き z→ y:強さ
  uWet: { value: 0 },
  uSnow: { value: 0 },                                   // 雪の量（冬）
  uTreeFade: { value: new THREE.Vector2(420, 900) },
  uNight: { value: 0 },
  uRm: { value: new THREE.Vector4(0, 0, 1, 0) }, uRh: { value: new THREE.Vector3(0, 0, -1e9) }, // 開いている店の間取り（中心xz・向き cos sin ／ 半幅・半奥行・天井）
  tSkyV: { value: null }, tSkyT: { value: null }, uSkyV: { value: new THREE.Vector4(0, 0, 1, 0) }, uBnc: { value: new THREE.Vector3() }, // 空の光の届きぐあい（skyvis.js）
};

// three.js 標準の霧を「遠景のかすみ + 谷にたまる霧 + 太陽側の色づき」に差し替える
export function installFog() {
  // 影を落とす物からの距離に応じて縁がぼける（太陽の見かけの大きさ）
  { const S = THREE.ShaderChunk.shadowmap_pars_fragment, k = S.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'), e = S.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )', k);
    if (k > 0 && e > 0) THREE.ShaderChunk.shadowmap_pars_fragment = S.slice(0, k) + `#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
      float tx = 1.0 / shadowMapSize.x, wW = shadowMapSize.x > 3000.0 ? 160.0 : shadowMapSize.x > 1500.0 ? 115.0 : 95.0; float rn = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2832; float bs = 0.0, bn = 0.0, sr = 0.55 / wW;
      for ( int i = 0; i < 6; i ++ ) { float a = rn + float( i ) * 2.39996, q = sqrt( ( float( i ) + 0.5 ) / 6.0 ); float d = unpackRGBAToDepth( texture2D( shadowMap, shadowCoord.xy + vec2( cos( a ), sin( a ) ) * q * sr ) ); if ( d < shadowCoord.z - 0.0002 ) { bs += d; bn += 1.0; } }
      if ( bn > 5.5 ) shadow = 0.0; else if ( bn > 0.0 ) { float dist = max( shadowCoord.z - bs / bn, 0.0 ) * 690.0; float pr = clamp( dist * 0.020 / wW, tx * 0.9, 0.36 / wW ); shadow = 0.0;
        for ( int i = 0; i < SHN; i ++ ) { float a = rn + float( i ) * 2.39996, q = sqrt( ( float( i ) + 0.5 ) / float( SHN ) ); vec2 u = shadowCoord.xy + vec2( cos( a ), sin( a ) ) * q * pr; vec2 st = u * shadowMapSize - 0.5, f = fract( st ); vec2 b = ( floor( st ) + 0.5 ) * tx; shadow += mix( texture2DCompare( shadowMap, b + vec2( step( 0.5, f.x ), step( 0.5, f.y ) ) * tx, shadowCoord.z ), texture2DCompare( shadowMap, u, shadowCoord.z ), 0.5 ); } shadow /= float( SHN ); }
      { vec2 eg = abs( shadowCoord.xy - 0.5 ); shadow = mix( shadow, 1.0, smoothstep( 0.44, 0.495, max( eg.x, eg.y ) ) ); }
`.replaceAll('SHN', SMALL ? '18' : '26') + S.slice(e); }
  THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
  varying float vFogDepth; varying vec3 vFogWorld;
#endif`;
  THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = mvPosition.xyz * mat3( viewMatrix ) + cameraPosition;
#endif`;
  THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogWorld;
  uniform float fogDensity; uniform vec4 uMist; uniform vec3 uSunDirF; uniform vec3 uSunColF;
  float kiiMist( float y ) { return min( 1.0, exp( - ( y - uMist.y ) * uMist.z ) ); }
#endif`;
  THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  vec3 fv = vFogWorld - cameraPosition; float fd = length( fv );
  float ff = 1.0 - exp( - fogDensity * fogDensity * fd * fd );
  float fm = 0.5 * ( kiiMist( mix( cameraPosition.y, vFogWorld.y, 0.3 ) ) + kiiMist( mix( cameraPosition.y, vFogWorld.y, 0.8 ) ) );
  ff = 1.0 - ( 1.0 - ff ) * exp( - uMist.x * fm * fd );
  float fs = pow( max( dot( fv / max( fd, 0.001 ), uSunDirF ), 0.0 ), 6.0 );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, mix( fogColor, uSunColF, fs * 0.45 ), clamp( ff, 0.0, 1.0 ) );
#endif`;
}

// 材質のシェーダーに手を入れる。key は差し込み内容ごとに違う文字列にする。
export function patch(mat, key, fn) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    for (const k in U) if (!sh.uniforms[k]) sh.uniforms[k] = U[k];
    if (fn) fn(sh);
  };
  const pk = mat.__key || '';
  mat.__key = pk + '|' + key;
  mat.customProgramCacheKey = () => mat.__key;
  return mat;
}

// ───────────────── テクスチャを描く
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// 継ぎ目のない値ノイズ（size 画素、period 周期）
function tileNoise(size, period, seed) {
  const r = rng(seed); const g = new Float32Array(period * period); for (let i = 0; i < g.length; i++) g[i] = r();
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const fx = x / size * period, fy = y / size * period; const ix = Math.floor(fx), iy = Math.floor(fy);
    let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
    const a = g[(iy % period) * period + ix % period], b = g[(iy % period) * period + (ix + 1) % period], c = g[((iy + 1) % period) * period + ix % period], d = g[((iy + 1) % period) * period + (ix + 1) % period];
    out[y * size + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  }
  return out;
}
export function tileFbm(size, basePeriod, octaves, seed) {
  const out = new Float32Array(size * size); let amp = 0.5, tot = 0;
  for (let o = 0; o < octaves; o++) { const n = tileNoise(size, basePeriod << o, seed + o * 17); for (let i = 0; i < out.length; i++) out[i] += n[i] * amp; tot += amp; amp *= 0.5; }
  for (let i = 0; i < out.length; i++) out[i] /= tot; return out;
}
function finishTex(tex, repeat = true, srgb = true, aniso = 8) {
  tex.wrapS = tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.needsUpdate = true; return tex;
}
export function noiseTexture(size = 256) {
  const d = new Uint8Array(size * size * 4);
  const ch = [tileFbm(size, 4, 5, 11), tileFbm(size, 8, 4, 23), tileFbm(size, 16, 3, 37), tileFbm(size, 2, 6, 53)];
  for (let i = 0; i < size * size; i++) for (let c = 0; c < 4; c++) d[i * 4 + c] = Math.max(0, Math.min(255, (ch[c][i] - 0.5) * 1.9 * 255 + 127.5));
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat); return finishTex(t, true, false, 4);
}
// 画素ごとの関数で描く。fn(x,y,n1,n2,n3,r) → [r,g,b] か [r,g,b,a]（0..255）
export function pixelTexture(size, seed, fn, opts = {}) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const ctx = cv.getContext('2d');
  const img = ctx.createImageData(size, size); const d = img.data; const r = rng(seed);
  const n1 = tileFbm(size, 4, 5, seed + 1), n2 = tileFbm(size, 16, 4, seed + 2), n3 = tileFbm(size, 64, 2, seed + 3);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x; const c = fn(x, y, n1[i], n2[i], n3[i], r, size);
    d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = c.length > 3 ? c[3] : 255;
  }
  ctx.putImageData(img, 0, 0);
  if (opts.draw) opts.draw(ctx, size, r);
  const t = new THREE.CanvasTexture(cv); return finishTex(t, opts.repeat !== false, opts.srgb !== false, opts.aniso || 8);
}
// キャンバスに直接描く
export function canvasTexture(w, h, draw, opts = {}) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(cv); return finishTex(t, opts.repeat !== false, opts.srgb !== false, opts.aniso || 8);
}
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const lerpColor = mixc;

let _terrainTex = null;
export function terrainTextures() {
  if (_terrainTex) return _terrainTex;
  const grass = pixelTexture(256, 101, (x, y, a, b, c, r) => {
    const v = 0.55 + (a - 0.5) * 0.5 + (b - 0.5) * 0.5 + (c - 0.5) * 0.5 + (r() - 0.5) * 0.12;
    return mixc([58, 84, 36], [128, 150, 66], Math.max(0, Math.min(1, v)));
  });
  const rock = pixelTexture(256, 202, (x, y, a, b, c, r) => {
    let v = 0.5 + (a - 0.5) * 0.9 + (b - 0.5) * 0.6 + (r() - 0.5) * 0.1;
    const crack = Math.abs(c - 0.5) < 0.03 ? 0.55 : 1;
    return mixc([70, 68, 64], [150, 146, 136], Math.max(0, Math.min(1, v))).map((q) => q * crack);
  });
  const soil = pixelTexture(256, 303, (x, y, a, b, c, r) => {
    const v = 0.5 + (a - 0.5) * 0.6 + (b - 0.5) * 0.5 + (r() - 0.5) * 0.2;
    const leaf = c > 0.62 ? [120, 82, 40] : c < 0.36 ? [74, 60, 38] : null;
    const base = mixc([84, 66, 44], [142, 116, 82], Math.max(0, Math.min(1, v)));
    return leaf ? mixc(base, leaf, 0.5) : base;
  });
  const gravel = pixelTexture(256, 404, (x, y, a, b, c, r) => {
    const v = 0.5 + (c - 0.5) * 1.6 + (b - 0.5) * 0.5 + (r() - 0.5) * 0.25;
    return mixc([104, 102, 96], [206, 202, 190], Math.max(0, Math.min(1, v)));
  });
  _terrainTex = { grass, rock, soil, gravel, noise: noiseTexture(256) };
  return _terrainTex;
}

// ───────────────── 形をまとめる小道具
const _m = new THREE.Matrix4(), _n3 = new THREE.Matrix3(), _v = new THREE.Vector3();
// parts: [{ geo, m(Matrix4), color:[r,g,b], leaf:0..1 }] → 一つの形（position, normal, uv, color, aLeaf）
export function mergeParts(parts) {
  let nv = 0, ni = 0;
  for (const p of parts) { nv += p.geo.attributes.position.count; ni += p.geo.index ? p.geo.index.count : p.geo.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3), leaf = new Float32Array(nv);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const p of parts) {
    const g = p.geo, P = g.attributes.position, Nn = g.attributes.normal, Uv = g.attributes.uv, n = P.count;
    const m = p.m || _m.identity(); _n3.getNormalMatrix(m);
    const c = p.color || [1, 1, 1];
    for (let i = 0; i < n; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(m); pos[(vo + i) * 3] = _v.x; pos[(vo + i) * 3 + 1] = _v.y; pos[(vo + i) * 3 + 2] = _v.z;
      if (Nn) { _v.fromBufferAttribute(Nn, i).applyMatrix3(_n3).normalize(); nor[(vo + i) * 3] = _v.x; nor[(vo + i) * 3 + 1] = _v.y; nor[(vo + i) * 3 + 2] = _v.z; }
      if (Uv) { uv[(vo + i) * 2] = Uv.getX(i); uv[(vo + i) * 2 + 1] = Uv.getY(i); }
      const cv = p.colorFn ? p.colorFn(_v.fromBufferAttribute(P, i)) : c;
      col[(vo + i) * 3] = cv[0]; col[(vo + i) * 3 + 1] = cv[1]; col[(vo + i) * 3 + 2] = cv[2]; leaf[vo + i] = p.leaf || 0;
    }
    if (g.index) { const I = g.index.array; for (let i = 0; i < I.length; i++) idx[io++] = I[i] + vo; } else for (let i = 0; i < n; i++) idx[io++] = vo + i;
    vo += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); out.setAttribute('color', new THREE.BufferAttribute(col, 3)); out.setAttribute('aLeaf', new THREE.BufferAttribute(leaf, 1));
  out.setIndex(new THREE.BufferAttribute(idx, 1)); out.computeBoundingSphere();
  return out;
}
export const mat4 = (x, y, z, sx = 1, sy = sx, sz = sx, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
// 頂点をでこぼこにずらした球（葉のかたまり・岩）
export function blob(r, detail, seed, squash = 1, rough = 0.25) {
  const g = new THREE.IcosahedronGeometry(r, detail); const P = g.attributes.position; const rr = rng(seed);
  const cache = new Map();
  for (let i = 0; i < P.count; i++) {
    const k = Math.round(P.getX(i) * 100) + ',' + Math.round(P.getY(i) * 100) + ',' + Math.round(P.getZ(i) * 100);
    let s = cache.get(k); if (s === undefined) { s = 1 + (rr() - 0.5) * 2 * rough; cache.set(k, s); }
    P.setXYZ(i, P.getX(i) * s, P.getY(i) * s * squash, P.getZ(i) * s);
  }
  // 葉のかたまりは、面ごとの角を立てず中心から外向きの法線でやわらかく見せる
  const Nn = g.attributes.normal; const v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) { v.set(P.getX(i), P.getY(i) / squash, P.getZ(i)).normalize(); Nn.setXYZ(i, v.x, v.y, v.z); }
  return g;
}
// 葉むらの明暗（木の材質に貼る）
export function leafTexture() {
  return pixelTexture(128, 707, (x, y, a, b, c, r) => { const v = Math.max(0, Math.min(1, 0.62 + (b - 0.5) * 1.3 + (c - 0.5) * 1.2 + (r() - 0.5) * 0.25)); const k = 120 + v * 135; return [k, k, k * 0.96]; });
}

// ───────────────── 絵のファイル（data/tex）
const loader = new THREE.TextureLoader(); const pending = []; const fileTex = new Map();
// 電話では、GPU がそのまま読める圧縮の絵（data/tex_a）を使う。読めない機種だけ縦横半分の絵（data/tex_s）
export const SMALL = (() => { try { return matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0; } catch (e) { return false; } })();
export const TEX_BASE = new URL(SMALL ? '../data/tex_s/' : '../data/tex/', import.meta.url).href;
let ASTC = false; export const useTextures = (renderer) => { ASTC = SMALL && renderer.extensions.has('WEBGL_compressed_texture_astc'); return ASTC; };
const RAW = ['people_ex.png', 'people_skn.png', 'sky_clouds.webp'];
function loadASTC(name, done) {
  const t = new THREE.CompressedTexture([], 4, 4, THREE.RGBA_ASTC_6x6_Format); t.generateMipmaps = false; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = false; t.version = 0;
  fetch(new URL('../data/tex_a/' + name + '.astc', import.meta.url)).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((a) => {
    const d = new DataView(a), b = d.getUint32(4, true); let w = d.getUint32(8, true), h = d.getUint32(12, true), o = 20; const n = d.getUint32(16, true), m = [];
    for (let i = 0; i < n; i++) { const s = Math.ceil(w / b) * Math.ceil(h / b) * 16; m.push({ data: new Uint8Array(a, o, s), width: w, height: h }); o += s; w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); }
    t.format = b === 8 ? THREE.RGBA_ASTC_8x8_Format : THREE.RGBA_ASTC_6x6_Format; t.mipmaps = m; t.image.width = m[0].width; t.image.height = m[0].height; t.onUpdate = () => { t.onUpdate = null; }; t.needsUpdate = true;
  }).catch((e) => console.warn('texture missing', name, e)).then(done); return t;
}
export function texFile(name, repeat = true, srgb = true) {
  const k = name + srgb + repeat; let t = fileTex.get(k); if (t) return t; let done; pending.push(new Promise((r) => { done = r; }));
  if (ASTC && !RAW.includes(name)) t = loadASTC(name, done); else t = loader.load((ASTC ? TEX_BASE.replace('tex_s', 'tex') : TEX_BASE) + name, () => done(), undefined, () => { console.warn('texture missing', name); done(); });
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = SMALL ? 4 : 8; fileTex.set(k, t); return t;
}
export const texReady = (on) => { let n = 0; return Promise.all(pending.map((p) => p.then(() => on && on(++n, pending.length)))); };
export const pbr = (name) => ({ c: texFile(name + '_c.jpg'), n: texFile(name + '_n.jpg', true, false), r: texFile(name + '_r.jpg', true, false) });
