// 建物の部品箱。材質（手描きのテクスチャ）と、形を積む Builder。
import * as THREE from '../lib/three.module.min.js';
import { U, patch, canvasTexture, pixelTexture, rng, blob, pbr, texFile, noiseTexture } from './gfx.js';

// ───────────────── 材質
const M = {};
export const MAT_INFO = {}; // 名前 → { tile(m), sound(打ったときの素材) }
// 実写と造形計算から焼いた材質（data/tex）。[絵の名, 1 枚の実寸 m, 凹凸の強さ, 色の掛け]
const PBR = {
  wood: ['wood', 2.6, 1.3], woodH: ['woodH', 1.25, 1], woodNew: ['woodNew', 1.6, 1], yaki: ['wood', 2.2, 1.5, 0x57524e], woodGrey: ['woodGrey', 2.4, 1.4], beam: ['beam', 1.1, 1.2], plaster: ['plaster', 3.2, 1], earth: ['earth', 2.6, 1.3], thatch: ['thatch', 2.4, 1.2],
  kawara: ['kawara', 2.16, 1.15], hiwada: ['hiwada', 1.7, 1.1], kokera: ['hiwada', 1.3, 0.7, 0xaab4c0], ishioki: ['ishioki', 2.2, 1.2], stone: ['stone', 3.0, 1.2], stoneFlat: ['pave', 2.6, 1], moss: ['moss', 1.7, 1.2], rock: ['g_rock', 3.4, 1.7, 0xd9d6cc], crag: ['g_rock', 5.2, 1.8, 0xb9b5a6], cliff: ['g_rock', 9.5, 2, 0xc6c2b6], namako: ['namako', 1.25, 1], straw: ['straw', 0.8, 1.2],
  soil: ['g_soil', 2.4, 1], rope: ['straw', 0.35, 1.4, 0xd8c8a0], redcloth: ['cloth', 0.5, 1, 0x94302a], indigo: ['cloth', 0.5, 1, 0x2f3f55], white: ['cloth', 0.5, 1, 0xf2ecdc], noren: ['cloth', 0.6, 1, 0x2b3b52],
  ibushi: ['plaster', 1.4, 0.7, 0x62656a], vermilion: ['beam', 1.6, 0.8, 0], boatRed: ['woodGrey', 2, 1, 0xd04a34], boatBlue: ['woodGrey', 2, 1, 0x3a78a8], bark: ['bark', 1.6, 1.3], paveSoil: ['g_gravel', 1.6, 1], gravelW: ['g_gravel', 1.7, 0.8, 0xe9e0cf],
};
let noiseTex = null;
// 建物に共通の「使い込み」：大きなむら、裾の泥はね、雨の濡れ、上向き面の雪と苔
function weather(m, o = {}) {
  patch(m, 'wx' + (o.red ? 'r' : '') + (o.sat || 0) + (o.wall ? 'w' : '') + (o.edge ? 'e' : ''), (sh) => {
    sh.uniforms.tNz = { value: noiseTex || (noiseTex = noiseTexture(256)) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGr; varying float vGr; varying vec3 vWp; varying vec3 vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGr = aGr; vWp = ( modelMatrix * vec4( position, 1.0 ) ).xyz; vWn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn; varying float vGr; uniform sampler2D tNz; uniform float uWet; uniform float uSnow;')
      .replace('#include <map_fragment>', `#include <map_fragment>
  ${o.red ? 'diffuseColor.rgb = mix( vec3( 0.235, 0.050, 0.028 ), diffuseColor.rgb * 1.3, 0.34 ) * ( 0.75 + dot( diffuseColor.rgb, vec3( 3.2 ) ) );' : ''}
  vec4 wz = texture2D( tNz, vec2( vWp.x + vWp.z, vWp.y * 0.6 + vWp.x * 0.4 ) * 0.047 ); vec4 wz2 = texture2D( tNz, vec2( vWp.x - vWp.z, vWp.y ) * 0.31 );
  diffuseColor.rgb *= 0.80 + 0.30 * wz.r + 0.14 * wz2.g; diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.06, 0.99, 0.90 ), wz.b );
  ${o.edge ? 'if ( vGr < 0.12 + 0.52 * wz2.r + 0.34 * texture2D( tNz, vWp.xz * 1.7 ).r ) discard;' : ''}
  ${o.sat ? `diffuseColor.rgb = mix( diffuseColor.rgb, vec3( dot( diffuseColor.rgb, vec3( 0.35, 0.5, 0.15 ) ) ) * vec3( 1.05, 1.0, 0.93 ), ${o.sat.toFixed(2)} );` : ''}
  if ( vGr > 5.0 ) { float gh = vGr - 10.0, up = 1.0 - smoothstep( 0.3, 0.7, abs( vWn.y ) ), hx = vWp.x + vWp.z;
    float st1 = texture2D( tNz, vec2( hx * 0.83, vWp.y * 0.035 ) ).g, st2 = texture2D( tNz, vec2( hx * 0.27 + 0.4, vWp.y * 0.02 ) ).r; // 雨だれの筋
    diffuseColor.rgb *= mix( 1.0, ${o.wall ? '0.86 + 0.22 * st1 * ( 0.5 + 0.8 * st2 )' : '0.76 + 0.46 * st1'}, up );
    float sp = ( 1.0 - smoothstep( 0.02, 0.38 + 0.55 * wz2.r, gh ) ) * up; diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 0.45 + vec3( 0.080, 0.062, 0.040 ), sp * 0.62 ); // 裾の泥はね
    diffuseColor.rgb *= mix( 1.0, 0.55 + 0.45 * smoothstep( -0.05, 0.22, gh ), up ); }
  float wUp = smoothstep( 0.25, 0.9, vWn.y ); diffuseColor.rgb *= 1.0 - uWet * ( 0.18 + 0.22 * wUp );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.86, 0.88, 0.92 ), min( uSnow, 1.0 ) * wUp * max( smoothstep( 60.0, 110.0, vWp.y + wz.r * 30.0 ), clamp( uSnow - 1.0, 0.0, 1.0 ) ) * smoothstep( 0.35, 0.6, wz2.r + 0.25 ) );`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, roughnessFactor * 0.45, uWet * ( 0.4 + 0.6 * wUp ) );');
  });
}
function def(name, tex, o = {}) {
  const P = PBR[name]; const T = P ? pbr(P[0]) : null;
  const m = new THREE.MeshStandardMaterial({ map: T ? T.c : tex || null, color: P ? (P[3] || 0xffffff) : o.color || 0xffffff, roughness: T ? 1 : o.rough ?? 0.9, metalness: o.metal ?? 0, side: THREE.DoubleSide, transparent: !!o.transparent, alphaTest: o.alphaTest || 0 });
  if (T) { m.normalMap = T.n; m.normalScale.set(P[2], P[2]); m.roughnessMap = T.r; m.aoMap = T.r; m.aoMapIntensity = 1; }
  if (o.emissive) {
    m.emissive = new THREE.Color(o.emissive); m.emissiveMap = tex || null; m.emissiveIntensity = o.emissiveIntensity ?? 1;
    patch(m, 'glow', (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= uNight;'); });
  } else if (T) weather(m, { red: name === 'vermilion', sat: { wood: 0.42, woodGrey: 0.3, woodH: 0.3, beam: 0.4, yaki: 0.6, stone: 0.35, stoneFlat: 0.45, namako: 0.4, earth: 0.42 }[name], edge: name === 'gravelW', wall: name === 'plaster' || name === 'earth' }); else patch(m, 'kit');
  // 隣の家の軒が、入れる店の中へ突き出さないように切る
  if (T && ['thatch', 'kawara', 'ishioki', 'kokera', 'hiwada'].includes(name)) patch(m, 'cut', (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uRm; uniform vec3 uRh;').replace('#include <map_fragment>', '{ vec2 e = vWp.xz - uRm.xy; if ( vWp.y < uRh.z && abs( e.x * uRm.z - e.y * uRm.w ) < uRh.x && abs( e.x * uRm.w + e.y * uRm.z ) < uRh.y ) discard; }\n#include <map_fragment>'); });
  m.name = name; M[name] = m; MAT_INFO[name] = { tile: P ? P[1] : o.tile || 2, sound: o.sound || 'wood', noShadow: !!o.noShadow, fit: P ? false : !!o.fit };
  return m;
}

// 平らな板の向こうに奥行きのある土間と板の間を見せる（視線と部屋の箱の交点を画素ごとに求める）
function room(m) {
  patch(m, 'room', (sh) => {
    sh.uniforms.tRw = { value: texFile('wood_c.jpg') }; sh.uniforms.tRs = { value: texFile('g_soil_c.jpg') }; sh.uniforms.tRe = { value: texFile('earth_c.jpg') };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRoom; varying vec4 vRoom; varying vec3 vRd; varying vec3 vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoom = aRoom; vRd = ( modelMatrix * vec4( position, 1.0 ) ).xyz - cameraPosition; vWn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vRoom; varying vec3 vRd; varying vec3 vWn; uniform sampler2D tRw, tRs, tRe; uniform vec4 uRm; uniform vec3 uRh; vec3 roomC; float roomL;')
      .replace('#include <map_fragment>', `
  { vec3 w = vRd + cameraPosition; vec2 e = w.xz - uRm.xy; if ( w.y < uRh.z && abs( e.x * uRm.z - e.y * uRm.w ) < uRh.x + 0.05 && abs( e.x * uRm.w + e.y * uRm.z ) < uRh.y + 0.35 ) discard; }
  { vec3 D = normalize( vRd ), n = normalize( vec3( vWn.x, 0.0, vWn.z ) + vec3( 1e-5, 0.0, 0.0 ) ); if ( dot( D, n ) < 0.0 ) n = -n;
    vec2 q = vMapUv; float W = max( vRoom.x, 0.5 ), H = max( vRoom.y, 0.5 ); vec3 p = vec3( q.x * W, q.y * H, 0.0 ), d = vec3( dot( D.xz, vRoom.zw ), D.y, max( dot( D, n ), 0.02 ) );
    float R = 0.7, B = 4.3, C = 2.55, F = 0.45, Fz = 1.25; float t = B / d.z; int k = 0; float tx = ( ( d.x > 0.0 ? W + R : -R ) - p.x ) / ( abs( d.x ) < 1e-4 ? ( d.x > 0.0 ? 1e-4 : -1e-4 ) : d.x ); if ( tx < t ) { t = tx; k = 1; }
    if ( d.y > 1e-4 ) { float ty = ( C - p.y ) / d.y; if ( ty < t ) { t = ty; k = 2; } }
    if ( p.y > F ) { if ( d.y < -1e-4 ) { float t1 = ( F - p.y ) / d.y; if ( t1 * d.z > Fz ) { if ( t1 < t ) { t = t1; k = 3; } } else { float t2 = Fz / d.z, t0 = -p.y / d.y; if ( t0 < t2 ) { if ( t0 < t ) { t = t0; k = 4; } } else if ( t2 < t ) { t = t2; k = 5; } } } }
    else { float t2 = Fz / d.z; if ( d.y < -1e-4 && -p.y / d.y < t2 ) { t2 = -p.y / d.y; if ( t2 < t ) { t = t2; k = 4; } } else if ( t2 < t ) { t = t2; k = 5; } }
    vec3 h = p + d * t; vec3 c; float g = 1.0;
    if ( k == 0 ) { vec2 u = vec2( ( h.x + R ) / ( W + 2.0 * R ), 0.36 + 0.60 * clamp( ( h.y - F ) / ( C - F ), 0.0, 1.0 ) ); c = textureGrad( map, u, vec2( 0.004, 0.0 ), vec2( 0.0, 0.004 ) ).rgb * 3.2 + vec3( 0.012, 0.009, 0.006 ); }
    else if ( k == 1 ) { c = textureGrad( tRe, h.zy * 0.4, vec2( 0.004, 0.0 ), vec2( 0.0, 0.004 ) ).rgb * 0.8; float pz = h.z; if ( pz > 1.5 && pz < 3.7 && h.y > 0.7 && h.y < 2.0 ) c = textureGrad( map, vec2( mix( 0.14, 0.45, ( pz - 1.5 ) / 2.2 ), mix( 0.35, 0.62, ( h.y - 0.7 ) / 1.3 ) ), vec2( 0.003, 0.0 ), vec2( 0.0, 0.003 ) ).rgb * 3.0; if ( fract( pz / 1.82 + 0.1 ) < 0.07 ) c = vec3( 0.05, 0.035, 0.022 ); }
    else if ( k == 2 ) { c = vec3( 0.045, 0.032, 0.022 ) * ( fract( h.x / 0.91 ) < 0.13 ? 0.4 : 1.0 ); }
    else if ( k == 3 ) c = textureGrad( tRw, h.zx * vec2( 0.38 ), vec2( 0.004, 0.0 ), vec2( 0.0, 0.004 ) ).rgb * vec3( 1.35, 1.3, 1.2 );
    else if ( k == 4 ) c = textureGrad( tRs, h.xz * 0.42, vec2( 0.004, 0.0 ), vec2( 0.0, 0.004 ) ).rgb * 1.1;
    else c = textureGrad( tRw, h.xy * 0.38, vec2( 0.004, 0.0 ), vec2( 0.0, 0.004 ) ).rgb * 0.9;
    float ex = min( h.x + R, W + R - h.x ); g = ( 0.10 + 0.90 * exp( -h.z * 0.62 ) ) * ( 0.45 + 0.55 * smoothstep( 0.0, 0.5, ex ) ) * mix( 1.0, 0.55, smoothstep( 1.4, 2.5, h.y ) );
    vec3 lp = vec3( W * 0.35, 1.35, 2.7 ); roomL = 1.0 / ( 1.0 + dot( h - lp, h - lp ) * 0.75 ); roomC = c; diffuseColor.rgb = c * g * 0.9; }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = roomC * vec3( 1.0, 0.55, 0.24 ) * roomL * 5.0;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directSpecular *= 0.0; reflectedLight.indirectSpecular *= 0.15; reflectedLight.directDiffuse *= 0.35;');
  });
}

export function initKit() {
  if (M.wood) return M;
  def('wood', null, { sound: 'wood' });
  def('woodH', null, { sound: 'wood' });
  def('woodNew', null, { sound: 'wood' });
  def('woodGrey', null, { sound: 'wood' });
  def('beam', null, { sound: 'wood' }); def('yaki', null, { sound: 'wood' });
  def('plaster', null, { sound: 'plaster' });
  def('earth', null, { sound: 'earth' });
  def('thatch', null, { sound: 'thatch' });
  def('kawara', null, { sound: 'ceramic' });
  def('hiwada', null, { sound: 'wood' }); def('kokera', null, { sound: 'wood' });
  def('ishioki', null, { sound: 'wood' });
  def('stone', null, { sound: 'stone' });
  def('stoneFlat', null, { sound: 'stone' });
  def('moss', null, { sound: 'stone' }); def('rock', null, { sound: 'stone' }); def('crag', null, { sound: 'stone' }); def('cliff', null, { sound: 'stone' });
  def('lattice', canvasTexture(128, 128, (ctx, w, h) => { ctx.fillStyle = '#17110c'; ctx.fillRect(0, 0, w, h); for (let i = 0; i < 12; i++) { ctx.fillStyle = i % 2 ? '#5a4030' : '#4c3628'; ctx.fillRect(i * w / 12 + 2, 0, w / 12 - 5, h); } ctx.fillStyle = '#4c3628'; ctx.fillRect(0, h * 0.34, w, 5); ctx.fillRect(0, h * 0.7, w, 5); }), { tile: 1.4, sound: 'wood' });
  const shojiTex = canvasTexture(128, 128, (ctx, w, h) => { ctx.fillStyle = '#efe8d4'; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = '#5a4332'; ctx.lineWidth = 3; for (let i = 0; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(i * w / 4, 0); ctx.lineTo(i * w / 4, h); ctx.stroke(); } for (let j = 0; j <= 6; j++) { ctx.beginPath(); ctx.moveTo(0, j * h / 6); ctx.lineTo(w, j * h / 6); ctx.stroke(); } ctx.fillStyle = '#4a3628'; ctx.fillRect(0, h - 18, w, 18); });
  def('shoji', shojiTex, { tile: 1.8, sound: 'paper', emissive: 0xffb060, emissiveIntensity: 0.85, rough: 1 });
  // 戸口の奥：土間、板の間、棚、奥の障子のほのかな明かり
  def('dark', canvasTexture(256, 256, (c, w, h) => {
    const r = rng(99); let g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0b0806'); g.addColorStop(0.55, '#1f1610'); g.addColorStop(0.72, '#2a1f16'); g.addColorStop(1, '#4a3b2a'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#3a2a1c'; c.fillRect(20, 168, 236, 14); c.fillStyle = '#17100a'; c.fillRect(20, 182, 236, 12); for (let i = 0; i < 9; i++) { c.fillStyle = `rgba(90,64,40,${0.12 + r() * 0.15})`; c.fillRect(20 + i * 26, 168, 24, 13); }
    c.fillStyle = 'rgba(214,190,140,0.30)'; c.fillRect(150, 74, 74, 92); c.strokeStyle = 'rgba(20,12,6,0.85)'; c.lineWidth = 3; for (let i = 0; i <= 3; i++) { c.beginPath(); c.moveTo(150 + i * 24.6, 74); c.lineTo(150 + i * 24.6, 166); c.stroke(); } for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(150, 74 + i * 23); c.lineTo(224, 74 + i * 23); c.stroke(); }
    c.fillStyle = '#241910'; c.fillRect(34, 96, 84, 72); for (let y = 0; y < 3; y++) { c.fillStyle = '#0c0805'; c.fillRect(38, 100 + y * 23, 76, 17); for (let i = 0; i < 6; i++) { const s = 6 + r() * 7; c.fillStyle = ['#5a4630', '#4a3a3a', '#6a5a40', '#38424a'][i % 4]; c.fillRect(41 + i * 12, 117 + y * 23 - s, 8, s); } }
    for (let i = 0; i < 5; i++) { c.fillStyle = '#140d08'; c.fillRect(0, 18 + i * 11, w, 4); } g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(0,0,0,0.65)'); g.addColorStop(0.5, 'rgba(0,0,0,0.15)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  }), { sound: 'wood', noShadow: true, fit: true, emissive: 0xff9a48, emissiveIntensity: 2.2 });
  room(M.dark);
  def('noren', null, { sound: 'cloth' });
  def('green', null, { color: 0x3a5244, sound: 'wood', rough: 0.85 });
  def('redcloth', null, { color: 0xa82020, sound: 'cloth', rough: 1 });
  def('indigo', null, { color: 0x243a5a, sound: 'cloth', rough: 1 });
  def('white', null, { color: 0xe9e4d6, sound: 'cloth', rough: 1 });
  def('vermilion', null, { sound: 'wood' });
  def('tatami', canvasTexture(128, 128, (ctx, w, h) => { const r = rng(71); ctx.fillStyle = '#b9ae74'; ctx.fillRect(0, 0, w, h); for (let i = 0; i < 128; i += 2) { ctx.fillStyle = `rgba(90,96,40,${0.1 + r() * 0.16})`; ctx.fillRect(i, 0, 1, h); } ctx.fillStyle = '#2c2a22'; ctx.fillRect(0, 0, w, 5); ctx.fillRect(0, 0, 5, h); }), { tile: 1.8, sound: 'straw' });
  def('bamboo', canvasTexture(128, 128, (ctx, w, h) => { ctx.fillStyle = '#2a2414'; ctx.fillRect(0, 0, w, h); for (let i = 0; i < 10; i++) { const g = ctx.createLinearGradient(i * 12.8, 0, i * 12.8 + 12, 0); g.addColorStop(0, '#5e5030'); g.addColorStop(0.5, '#a8935c'); g.addColorStop(1, '#4e4226'); ctx.fillStyle = g; ctx.fillRect(i * 12.8 + 1, 0, 11, h); ctx.fillStyle = 'rgba(40,36,16,0.6)'; ctx.fillRect(i * 12.8 + 1, (i * 37) % h, 11, 3); } ctx.fillStyle = '#2a2014'; ctx.fillRect(0, 30, w, 5); ctx.fillRect(0, 92, w, 5); }), { tile: 1.6, sound: 'bamboo' });
  def('sudare', canvasTexture(256, 256, (c, w, h) => { const r = rng(17); c.fillStyle = '#2a2013'; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 4) { const k = 0.75 + r() * 0.4; c.fillStyle = `rgb(${150 * k | 0},${122 * k | 0},${78 * k | 0})`; c.fillRect(0, y, w, 3); c.fillStyle = 'rgba(255,240,200,0.10)'; c.fillRect(0, y, w, 1); for (let i = 0; i < 3; i++) { c.fillStyle = `rgba(50,34,16,${0.1 + r() * 0.3})`; c.fillRect(r() * w, y, 10 + r() * 60, 3); } } for (const x of [30, 94, 158, 222]) { c.fillStyle = '#3a2c1a'; c.fillRect(x, 0, 4, h); } }), { tile: 0.85, sound: 'bamboo', rough: 1 });
  def('namako', null, { sound: 'plaster' });
  def('straw', null, { sound: 'straw' });
  def('rope', null, { color: 0xc9b47a, sound: 'rope', rough: 1 });
  def('paper', null, { color: 0xf2ead2, sound: 'paper', emissive: 0xff9a40, emissiveIntensity: 1.6, rough: 1 });
  def('bronze', null, { color: 0x4e6a58, sound: 'bronze', metal: 0.7, rough: 0.5 });
  def('ibushi', null, { sound: 'ceramic' });
  def('sumi', null, { color: 0x14110f, sound: 'wood', rough: 0.62 });
  def('iron', null, { color: 0x2a2a2c, sound: 'metal', metal: 0.8, rough: 0.55 });
  def('gold', null, { color: 0xd6a83a, sound: 'metal', metal: 0.9, rough: 0.35 });
  def('skin', null, { color: 0xd9a47c, sound: 'cloth' });
  def('soil', null, { sound: 'earth' });
  def('leafy', pixelTexture(64, 93, (x, y, a, b, c, r) => { const v = (b - 0.5) * 70 + (r() - 0.5) * 30; return [54 + v * 0.5, 92 + v, 38 + v * 0.4]; }), { tile: 1.5, sound: 'leaf', rough: 1 });
  def('pond', null, { color: 0x141d17, sound: 'water', rough: 0.06, metal: 0, noShadow: true });
  def('ceramic', null, { color: 0x6a4a34, sound: 'ceramic', rough: 0.4 });
  def('ceramicBlue', null, { color: 0xdcdfe2, sound: 'ceramic', rough: 0.3 });
  def('orange', null, { color: 0xe88a1c, sound: 'leaf', rough: 0.8 });
  def('fish', null, { color: 0x9aa4ac, sound: 'cloth', rough: 0.5, metal: 0.3 });
  def('char', null, { color: 0x18171a, sound: 'ceramic', rough: 0.8 });
  def('whale', null, { color: 0x1c1f24, sound: 'cloth', rough: 0.5 });
  def('boatRed', null, { color: 0x9a2a1c, sound: 'wood', rough: 0.7 });
  def('boatBlue', null, { color: 0x1f4a6a, sound: 'wood', rough: 0.7 });
  def('bark', null, { sound: 'wood' });
  // 横町の土の道：縁が草に溶ける帯
  for (const [nm, a] of [['lane', 'g_soil'], ['laneStone', 'pave']]) {
    const T = pbr(a); const m = new THREE.MeshStandardMaterial({ map: T.c, normalMap: T.n, roughness: 0.96, side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    patch(m, nm, (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vEd;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvEd = uv; vec2 wxz = ( modelMatrix * vec4( position, 1.0 ) ).xz * 0.42; vMapUv = wxz; vNormalMapUv = wxz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vEd; uniform float uWet;').replace('#include <map_fragment>', `vec4 lc = texture2D( map, vMapUv ); float lr = texture2D( map, vMapUv * 0.53 ).g * ${nm === 'lane' ? '2.2' : '0.6'}; float le = abs( vEd.x * 2.0 - 1.0 ); diffuseColor.rgb = lc.rgb * ${nm === 'lane' ? '1.5' : '1.0'} * ( 1.0 - uWet * 0.3 ); diffuseColor.a = 1.0 - smoothstep( ${nm === 'lane' ? '0.35 + lr * 0.4, 0.7 + lr * 0.35' : '0.86, 0.98'}, le );`); });
    m.name = nm; M[nm] = m; MAT_INFO[nm] = { tile: 1, sound: 'earth', noShadow: true, fit: true };
  } def('paveSoil', null, { sound: 'stone' }); Object.assign(def('gravelW', null, { sound: 'stone', noShadow: true }), { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  return M;
}
export const mats = M;

// 文字の入った看板・暖簾・提灯
const signCache = new Map();
export function signMat(text, style = 'board') {
  const key = style + ':' + text; let m = signCache.get(key); if (m) return m;
  const vertical = style !== 'noren' && style !== 'wide';
  const nor = style === 'noren', cw = nor ? 384 : vertical ? 128 : 320, ch = nor ? 160 : vertical ? 340 : 120; const hue = nor ? [...text].reduce((q, c) => q + c.charCodeAt(0), 0) % 6 : 0;
  const tex = canvasTexture(cw, ch, (ctx, w, h) => {
    const bg = { board: '#574532', noren: '#1d3350', wide: '#574532', lantern: '#f1e6c4', stone: '#8c8a82', flag: '#e8e2d0', red: '#a02820', white: '#ece6d6' }[style] || '#6a4c30';
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    if (nor) { // 藍・褐色・柿渋・生成り。日に焼け、裾が汚れる
      const r = rng(hue * 31 + text.length), col = ['#27354a', '#2e3d52', '#1e2a3c', '#6b3a22', '#c9bea2', '#27354a'][hue]; ctx.fillStyle = col; ctx.fillRect(0, 0, w, h); for (let i = 0; i < w; i += 2) { ctx.fillStyle = `rgba(${r() < 0.5 ? '255,245,225' : '0,0,0'},${r() * 0.055})`; ctx.fillRect(i, 0, 1, h); } for (let i = 0; i < h; i += 2) { ctx.fillStyle = `rgba(${r() < 0.5 ? '255,245,225' : '0,0,0'},${r() * 0.045})`; ctx.fillRect(0, i, w, 1); }
      const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(235,220,190,0.13)'); g.addColorStop(0.5, 'rgba(235,220,190,0.02)'); g.addColorStop(1, 'rgba(60,42,24,0.30)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); }
    if (style === 'board' || style === 'wide') { ctx.strokeStyle = 'rgba(30,18,8,0.35)'; for (let i = 0; i < 14; i++) { ctx.beginPath(); ctx.moveTo(0, i * h / 14 + 3); ctx.lineTo(w, i * h / 14); ctx.stroke(); } ctx.strokeStyle = '#2a1a0e'; ctx.lineWidth = 6; ctx.strokeRect(0, 0, w, h); }
    if (style === 'lantern') { ctx.strokeStyle = 'rgba(120,90,50,0.5)'; for (let i = 1; i < 10; i++) { ctx.beginPath(); ctx.moveTo(0, i * h / 10); ctx.lineTo(w, i * h / 10); ctx.stroke(); } ctx.fillStyle = '#1a1410'; ctx.fillRect(0, 0, w, 16); ctx.fillRect(0, h - 16, w, 16); }
    ctx.fillStyle = { board: '#0e0906', wide: '#0e0906', noren: hue === 4 ? '#2a211a' : '#ddd4bd', lantern: '#1a0e08', stone: '#2c2a26', flag: '#1a1410', red: '#f2e8d0', white: '#1a1410' }[style] || '#000';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const chars = [...text];
    if (vertical) { const fs = Math.min(w * 0.72, (h - 44) / chars.length); ctx.font = `${fs}px "Yuji Syuku","Shippori Mincho","Hiragino Mincho ProN","Yu Mincho",serif`; chars.forEach((c, i) => ctx.fillText(c, w / 2, 22 + fs * (i + 0.5) + (h - 44 - fs * chars.length) / 2)); }
    else { const fs = Math.min(h * 0.7, (w - 30) / chars.length); ctx.font = `${fs}px "Yuji Syuku","Shippori Mincho","Hiragino Mincho ProN","Yu Mincho",serif`; chars.forEach((c, i) => ctx.fillText(c, 15 + fs * (i + 0.5) + (w - 30 - fs * chars.length) / 2, h / 2)); }
  }, { repeat: false });
  const skin = { noren: 'cloth', flag: 'cloth', red: 'cloth', white: 'cloth', stone: 'g_rock' }[style] || 'beam';
  m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide, normalMap: style === 'lantern' ? null : texFile(skin + '_n.jpg', true, false) });
  if (style === 'lantern') { m.emissive = new THREE.Color(0xff9a40); m.emissiveMap = tex; m.emissiveIntensity = 1.3; patch(m, 'glow', (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= uNight;'); }); } else if (style === 'board' || style === 'wide') patch(m, 'board', (sh) => { // 隣の看板が、開いた店の中へ突き出さないように
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBw = ( modelMatrix * vec4( position, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBw; uniform vec4 uRm; uniform vec3 uRh;').replace('#include <map_fragment>', '{ vec2 e = vBw.xz - uRm.xy; if ( vBw.y < uRh.z + 0.4 && abs( e.x * uRm.z - e.y * uRm.w ) < uRh.x && abs( e.x * uRm.w + e.y * uRm.z ) < uRh.y ) discard; }\n#include <map_fragment>'); });
  else patch(m, 'kit');
  m.name = 'sign:' + key; MAT_INFO[m.name] = { tile: 1, sound: style === 'noren' || style === 'flag' || style === 'red' || style === 'white' ? 'cloth' : style === 'lantern' ? 'paper' : style === 'stone' ? 'stone' : 'wood', noShadow: true, fit: true };
  M[m.name] = m; signCache.set(key, m); return m;
}

// ───────────────── 形を積む
const ICO = (() => { const g = new THREE.IcosahedronGeometry(1, 1); return { p: g.attributes.position.array, n: g.attributes.position.count }; })();
const ROCK = [0, 1, 2].map((i) => { const g = blob(1, 1, 400 + i * 13, 1, 0.3); return { p: g.attributes.position.array, nn: g.attributes.normal.array, n: g.attributes.position.count }; });

export class Builder {
  constructor(ox, oy, oz) {
    this.o = [ox, oy, oz]; this.buf = new Map(); this.stack = []; this.f = { x: ox, y: oy, z: oz, c: 1, s: 0, r: 0 }; this.g0 = oy;
    this.solids = []; this.platforms = []; this.props = []; this.pois = []; this.lights = []; this.smokes = []; this.interact = []; this.trees = [];
  }
  // 局所座標系。x,y,z は親の座標、rot は Y 回り
  push(x, y, z, rot = 0) { this.stack.push(this.f); const p = this.f; const w = this.w(x, y, z); if (this.stack.length === 1) this.g0 = w[1]; this.f = { x: w[0], y: w[1], z: w[2], r: p.r + rot, c: Math.cos(p.r + rot), s: Math.sin(p.r + rot) }; return this; }
  pop() { this.f = this.stack.pop(); return this; }
  w(x, y, z) { const f = this.f; return [f.x + x * f.c + z * f.s, f.y + y, f.z - x * f.s + z * f.c]; }
  wdir(x, z) { const f = this.f; return [x * f.c + z * f.s, -x * f.s + z * f.c]; }
  get rot() { return this.f.r; }
  B(mat) { let b = this.buf.get(mat); if (!b) { b = { p: [], n: [], u: [], i: [], g: [] }; this.buf.set(mat, b); } return b; }
  // 四角形。a,b,c,d は局所座標の頂点（a→b が横、a→d が縦）。uv は実寸をタイル寸で割る
  quad(mat, a, b, c, d, fit = false) {
    const B = this.B(mat), base = B.p.length / 3; const o = this.o;
    const A = this.w(a[0], a[1], a[2]), Bb = this.w(b[0], b[1], b[2]), C = this.w(c[0], c[1], c[2]), D = this.w(d[0], d[1], d[2]);
    const ux = Bb[0] - A[0], uy = Bb[1] - A[1], uz = Bb[2] - A[2], vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    for (const P of [A, Bb, C, D]) { B.p.push(P[0] - o[0], P[1] - o[1], P[2] - o[2]); B.n.push(nx, ny, nz); B.g.push(P[1] - this.g0 + 10); }
    const info = MAT_INFO[mat] || { tile: 2 };
    if (fit || info.fit) B.u.push(0, 0, 1, 0, 1, 1, 0, 1);
    else { const t = info.tile, lu = Math.hypot(ux, uy, uz) / t, lv = Math.hypot(vx, vy, vz) / t; const u0 = (a[0] + a[2]) / t, v0 = a[1] / t; B.u.push(u0, v0, u0 + lu, v0, u0 + lu, v0 + lv, u0, v0 + lv); }
    if (mat === 'dark') { const lu = Math.hypot(ux, uy, uz) || 1, lv = Math.hypot(vx, vy, vz); (B.r || (B.r = [])); for (let k = 0; k < 4; k++) B.r.push(lu, lv, ux / lu, uz / lu); }
    B.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  tri(mat, a, b, c) {
    const B = this.B(mat), base = B.p.length / 3; const o = this.o; const A = this.w(...a), Bb = this.w(...b), C = this.w(...c);
    const ux = Bb[0] - A[0], uy = Bb[1] - A[1], uz = Bb[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const t = (MAT_INFO[mat] || { tile: 2 }).tile;
    for (const [P, L] of [[A, a], [Bb, b], [C, c]]) { B.p.push(P[0] - o[0], P[1] - o[1], P[2] - o[2]); B.n.push(nx, ny, nz); B.g.push(P[1] - this.g0 + 10); B.u.push((L[0] + L[2]) / t, L[1] / t); }
    B.i.push(base, base + 1, base + 2);
  }
  // 箱。中心 x,z と底の y、寸法 sx,sy,sz。ry は箱だけを回す角度。taper は上面の縮み（石垣の勾配）
  box(mat, cx, y0, cz, sx, sy, sz, ry = 0, taper = 0, faces = 63) {
    if (ry) { this.push(cx, 0, cz, ry); cx = 0; cz = 0; }
    const x0 = cx - sx / 2, x1 = cx + sx / 2, z0 = cz - sz / 2, z1 = cz + sz / 2, y1 = y0 + sy;
    const tx = taper * sy, X0 = x0 + tx, X1 = x1 - tx, Z0 = z0 + tx, Z1 = z1 - tx;
    if (faces & 1) this.quad(mat, [x0, y0, z0], [x1, y0, z0], [X1, y1, Z0], [X0, y1, Z0]);   // 手前（-z）
    if (faces & 2) this.quad(mat, [x1, y0, z1], [x0, y0, z1], [X0, y1, Z1], [X1, y1, Z1]);   // 奥
    if (faces & 4) this.quad(mat, [x0, y0, z1], [x0, y0, z0], [X0, y1, Z0], [X0, y1, Z1]);   // 左
    if (faces & 8) this.quad(mat, [x1, y0, z0], [x1, y0, z1], [X1, y1, Z1], [X1, y1, Z0]);   // 右
    if (faces & 16) this.quad(mat, [X0, y1, Z0], [X1, y1, Z0], [X1, y1, Z1], [X0, y1, Z1]);  // 上
    if (faces & 32) this.quad(mat, [x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]);  // 下
    if (ry) this.pop();
    return this;
  }
  // 2 点を結ぶ角材
  beam(mat, a, b, t = 0.12) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const L = Math.hypot(dx, dy, dz); if (L < 1e-4) return this;
    const ry = Math.atan2(dx, dz), pitch = Math.atan2(dy, Math.hypot(dx, dz));
    this.push(a[0], a[1], a[2], ry);
    const c = Math.cos(pitch), s = Math.sin(pitch), h = t / 2; const P = (x, y, z) => [x, y * c + z * s, -y * s + z * c];
    this.quad(mat, P(-h, -h, 0), P(h, -h, 0), P(h, -h, L), P(-h, -h, L)); this.quad(mat, P(-h, h, 0), P(h, h, 0), P(h, h, L), P(-h, h, L));
    this.quad(mat, P(-h, -h, 0), P(-h, h, 0), P(-h, h, L), P(-h, -h, L)); this.quad(mat, P(h, -h, 0), P(h, h, 0), P(h, h, L), P(h, -h, L));
    this.pop(); return this;
  }
  cyl(mat, cx, y0, cz, r0, r1, h, seg = 8, cap = true) {
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * 6.2832, a1 = (i + 1) / seg * 6.2832; const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      this.quad(mat, [cx + c0 * r0, y0, cz + s0 * r0], [cx + c1 * r0, y0, cz + s1 * r0], [cx + c1 * r1, y0 + h, cz + s1 * r1], [cx + c0 * r1, y0 + h, cz + s0 * r1]);
      if (seg >= 12) this.soften(mat, [[c0, s0], [c1, s1], [c1, s1], [c0, s0]], r0 - r1, h);
      if (cap && r1 > 0.01) this.tri(mat, [cx, y0 + h, cz], [cx + c0 * r1, y0 + h, cz + s0 * r1], [cx + c1 * r1, y0 + h, cz + s1 * r1]);
    }
    return this;
  }
  // 直前に張った面の向きを、丸みに沿ってなめらかにする
  soften(mat, dirs, dr, h) {
    const N = this.B(mat).n, k = N.length - dirs.length * 3; const l = Math.hypot(h, dr) || 1;
    for (let i = 0; i < dirs.length; i++) { const a = Array.isArray(dr) ? dr[i] : [h / l, dr / l], d = this.wdir(dirs[i][0] * a[0], dirs[i][1] * a[0]), j = k + i * 3; const s = d[0] * N[j] + a[1] * N[j + 1] + d[1] * N[j + 2] < 0 ? -1 : 1; N[j] = d[0] * s; N[j + 1] = a[1] * s; N[j + 2] = d[1] * s; }
  }
  // 壺や甕：[半径, 高さ] を連ねた形
  pot(mat, cx, y0, cz, pts, seg = 20) {
    const nn = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], h = b[1] - a[1], r = a[0] - b[0], l = Math.hypot(h, r) || 1; return [h / l, r / l]; });
    for (let j = 0; j + 1 < pts.length; j++) { const [r0, h0] = pts[j], [r1, h1] = pts[j + 1]; for (let i = 0; i < seg; i++) { const a0 = i / seg * 6.2832, a1 = (i + 1) / seg * 6.2832, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1); this.quad(mat, [cx + c0 * r0, y0 + h0, cz + s0 * r0], [cx + c1 * r0, y0 + h0, cz + s1 * r0], [cx + c1 * r1, y0 + h1, cz + s1 * r1], [cx + c0 * r1, y0 + h1, cz + s0 * r1]); this.soften(mat, [[c0, s0], [c1, s1], [c1, s1], [c0, s0]], [nn[j], nn[j], nn[j + 1], nn[j + 1]]); } }
    return this;
  }
  // 丸いもの（像の頭、石、提灯）
  ball(mat, cx, cy, cz, rx, ry = rx, rz = rx, rock = -1) {
    const B = this.B(mat), base = B.p.length / 3, o = this.o; const src = rock >= 0 ? ROCK[rock % 3] : ICO; const t = (MAT_INFO[mat] || { tile: 2 }).tile;
    for (let i = 0; i < src.n; i++) {
      const lx = src.p[i * 3], ly = src.p[i * 3 + 1], lz = src.p[i * 3 + 2]; const W = this.w(cx + lx * rx, cy + ly * ry, cz + lz * rz);
      B.p.push(W[0] - o[0], W[1] - o[1], W[2] - o[2]); B.g.push(W[1] - this.g0 + 10); const nl = Math.hypot(lx, ly, lz) || 1; const d = this.wdir(lx / nl, lz / nl); B.n.push(d[0], ly / nl, d[1]);
      B.u.push((lx * rx + lz * rz) / t, ly * ry / t); B.i.push(base + i);
    }
    return this;
  }
  // 垂直な板（戸・障子・格子・看板）。facing: 0=-z 向き、1=+x、2=+z、3=-x
  panel(mat, cx, y0, cz, w, h, facing = 0, fit = false) {
    const hw = w / 2;
    // 表から見て字が正しく読める向きに張る。横向きの看板は両面とも読めるよう二枚合わせにする
    const P = (k, e) => { const q = facing & 1 ? [cx + e, 0, cz - k * hw] : [cx - k * hw, 0, cz + e]; return [[q[0], y0, q[2]], [q[0], y0 + h, q[2]]]; };
    const put = (sg, e) => { const L = P(-sg, e), T = P(sg, e); this.quad(mat, L[0], T[0], T[1], L[1], fit); };
    const sg = facing === 0 || facing === 1 ? 1 : -1; if (fit && facing & 1) { put(1, 0.012); put(-1, -0.012); } else put(sg, 0);
    return this;
  }
  // 暖簾：竿に掛けた布。裾は割れ、縦に襞が寄る。正面（-z）から字が読める
  noren(mat, cx, y0, cz, w, h, n = 3, seed = 0) {
    const B = this.B(mat), o = this.o, nx = 7, ny = 5, hw = w / 2; this.beam('bamboo', [cx - hw - 0.12, y0 + h, cz], [cx + hw + 0.12, y0 + h, cz], 0.035);
    for (let k = 0; k < n; k++) {
      const base = B.p.length / 3, ph = seed * 3.1 + k * 2.3, Z = (fx, v) => { const s = (1 - v); return cz - 0.012 - Math.sin(fx * 7.5 + ph) * 0.030 * (0.25 + s) - Math.sin(fx * 3.1 + ph * 1.7) * 0.05 * s * s - 0.03 * s; };
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        const v = j / ny, g = Math.min(1, (1 - v) * 3) * 0.016 / w * n, fx = i / nx, u = (k + g + fx * (1 - 2 * g)) / n; const x = cx + hw - u * w, y = y0 + h * v + (1 - v) * 0.012 * Math.sin(k * 5 + seed), z = Z(fx, v);
        const dzx = (Z(fx + 0.02, v) - Z(fx - 0.02, v)) / (-0.04 * w / n), dzy = (Z(fx, v + 0.02) - Z(fx, v - 0.02)) / (0.04 * h); const l = Math.hypot(dzx, dzy, 1), N = this.wdir(dzx / l, -1 / l), P = this.w(x, y, z);
        B.p.push(P[0] - o[0], P[1] - o[1], P[2] - o[2]); B.n.push(N[0], dzy / l, N[1]); B.u.push(u, v); B.g.push(P[1] - this.g0 + 10);
      }
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = base + j * (nx + 1) + i; B.i.push(q, q + 1, q + nx + 2, q, q + nx + 2, q + nx + 1); }
    }
    return this;
  }
  // 立体の格子：縦桟と貫、四方の枠。facing は -z だけ
  koshi(cx, y0, cz, w, h, o = {}) {
    const m = o.mat || 'beam', gap = o.gap || 0.092, bw = o.bw || 0.034, bd = o.bd || 0.045, n = Math.max(3, Math.round(w / gap)); this.panel(o.back || 'sumi', cx, y0, cz + 0.05, w, h);
    for (let i = 1; i < n; i++) this.box(m, cx - w / 2 + w * i / n, y0, cz, bw, h, bd, 0, 0, 13); for (const f of o.rails || [0.33, 0.7]) this.box(m, cx, y0 + h * f, cz + 0.02, w, 0.035, 0.03, 0, 0, 49);
    for (const s of [-1, 1]) this.box(m, cx + s * w / 2, y0, cz - 0.005, 0.07, h, 0.08); this.box(m, cx, y0 + h, cz - 0.005, w + 0.1, 0.07, 0.09); this.box(m, cx, y0 - 0.06, cz - 0.015, w + 0.14, 0.07, 0.13); return this;
  }
  flat(mat, cx, y, cz, w, d, fit = false) { this.quad(mat, [cx - w / 2, y, cz - d / 2], [cx + w / 2, y, cz - d / 2], [cx + w / 2, y, cz + d / 2], [cx - w / 2, y, cz + d / 2], fit); return this; }
  // 桟瓦葺き：0.27 m ごとに波打つ面。a,b=軒の左右、c,d=棟の右左（a→b と d→c は平行）
  tileRoof(a, b, c, d) {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.round(L / 0.27); if (n < 3 || n > 160) return this.quad('kawara', a, b, c, d);
    const B = this.B('kawara'), base = B.p.length / 3, o = this.o; const e1 = [(b[0] - a[0]) / L, (b[2] - a[2]) / L]; const m = [(d[0] + c[0] - a[0] - b[0]) / 2, (d[1] + c[1] - a[1] - b[1]) / 2, (d[2] + c[2] - a[2] - b[2]) / 2], H = Math.hypot(...m);
    let nx = -m[1] * e1[0], ny = Math.hypot(m[0], m[2]), nz = -m[1] * e1[1]; { const u = [b[0] - a[0], 0, b[2] - a[2]]; nx = u[1] * m[2] - u[2] * m[1]; ny = u[2] * m[0] - u[0] * m[2]; nz = u[0] * m[1] - u[1] * m[0]; const l = Math.hypot(nx, ny, nz) || 1, sg = ny < 0 ? -1 : 1; nx *= sg / l; ny *= sg / l; nz *= sg / l; }
    const W = this.wdir(nx, nz), PF = [[0, 0], [0.09, 0.028], [0.17, 0.038], [0.25, 0.028], [0.34, 0], [0.67, -0.014]], wT = L / n; let k = 0; const TU = (c[0] - d[0]) * e1[0] + (c[2] - d[2]) * e1[1];
    for (let i = 0; i <= n; i++) for (const [fx, h] of i === n ? [PF[0]] : PF) {
      const t = (i + fx) * wT / L, P = [a[0] + (b[0] - a[0]) * t + nx * h, a[1] + ny * h, a[2] + (b[2] - a[2]) * t + nz * h], Q = [d[0] + (c[0] - d[0]) * t + nx * h, d[1] + ny * h, d[2] + (c[2] - d[2]) * t + nz * h];
      const u0 = (i + fx) / 8, u1 = TU < L * 0.98 ? (n * (0.5 + (t - 0.5) * TU / L)) / 8 : u0; for (const [q, uu, v] of [[P, u0, 0], [Q, u1, H / 2.16]]) { const w = this.w(q[0], q[1], q[2]); B.p.push(w[0] - o[0], w[1] - o[1], w[2] - o[2]); B.g.push(w[1] - this.g0 + 10); B.n.push(W[0], ny, W[1]); B.u.push(uu, v); } k++;
    }
    for (let i = 0; i + 1 < k; i++) { const q = base + i * 2; B.i.push(q, q + 2, q + 3, q, q + 3, q + 1); } return this;
  }
  // 棟瓦：熨斗を積み、丸瓦を伏せ、両端に鬼瓦
  ridgeTiles(x0, x1, y, z) {
    const L = x1 - x0; if (L < 1) return; this.box('ibushi', (x0 + x1) / 2, y - 0.06, z, L, 0.09, 0.30); this.box('plaster', (x0 + x1) / 2, y + 0.03, z, L - 0.02, 0.025, 0.25); this.box('ibushi', (x0 + x1) / 2, y + 0.055, z, L, 0.05, 0.27); this.box('plaster', (x0 + x1) / 2, y + 0.105, z, L - 0.02, 0.02, 0.21); this.box('ibushi', (x0 + x1) / 2, y + 0.125, z, L, 0.045, 0.23);
    const n = Math.max(2, Math.round(L / 0.30)); for (let i = 0; i < n; i++) { const xa = x0 + L * i / n, xb = x0 + L * (i + 1) / n + 0.02; for (let q = 0; q < 4; q++) { const a = q * 0.7854, b = a + 0.7854, r = 0.088, r2 = 0.076; this.quad('ibushi', [xa, y + 0.165 + Math.sin(a) * r, z + Math.cos(a) * r], [xb, y + 0.165 + Math.sin(a) * r2, z + Math.cos(a) * r2], [xb, y + 0.165 + Math.sin(b) * r2, z + Math.cos(b) * r2], [xa, y + 0.165 + Math.sin(b) * r, z + Math.cos(b) * r]); } }
    for (const [x, s] of [[x0, -1], [x1, 1]]) { this.box('ibushi', x + s * 0.05, y - 0.22, z, 0.10, 0.30, 0.42); this.box('ibushi', x + s * 0.05, y + 0.06, z, 0.10, 0.20, 0.30); this.ball('ibushi', x + s * 0.06, y + 0.26, z, 0.07, 0.10, 0.13); this.ball('ibushi', x + s * 0.11, y - 0.02, z, 0.05, 0.11, 0.11); }
  }
  // 切妻屋根。棟は x 方向。y は軒桁の高さ、rise は棟までの上がり、over は軒の出
  gable(mat, cx, y, cz, w, d, rise, over = 0.7, thick = 0.16, wallMat = null, overX = 0.5) {
    const hd = d / 2, k = rise / hd, ey = y - over * k, x0 = cx - w / 2 - overX, x1 = cx + w / 2 + overX, zf = cz - hd - over, zb = cz + hd + over, ry = y + rise;
    for (const [ze, sg] of [[zf, 1], [zb, -1]]) {
      const a = [x0, ey, ze], b = [x1, ey, ze], c = [x1, ry, cz], dd = [x0, ry, cz];
      if (mat === 'kawara') this.tileRoof(a, b, c, dd); else if (sg > 0) this.quad(mat, a, b, c, dd); else this.quad(mat, b, a, dd, c);
      this.quad(mat, [x0, ey - thick, ze], [x1, ey - thick, ze], [x1, ry - thick, cz], [x0, ry - thick, cz]);
      this.quad(mat, [x0, ey - thick, ze], [x1, ey - thick, ze], b, a);
      for (const xe of [x0, x1]) this.quad(mat, [xe, ey - thick, ze], [xe, ry - thick, cz], [xe, ry, cz], [xe, ey, ze]);
    }
    // 垂木・破風板・軒先の丸瓦
    if (w > 2 && over > 0.25) {
      const nR = Math.min(60, Math.round((x1 - x0) / 0.46)); for (let i = 0; i <= nR; i++) { const x = x0 + 0.08 + (x1 - x0 - 0.16) * i / nR; for (const sg of [-1, 1]) this.beam('beam', [x, ey - thick - 0.05, cz + sg * (hd + over - 0.05)], [x, y - thick - 0.05 + 0.3 * k, cz + sg * (hd - 0.3)], 0.075); }
      for (const xe of [x0 - 0.02, x1 + 0.02]) for (const ze of [zf, zb]) this.quad('beam', [xe, ey - thick - 0.16, ze], [xe, ry - thick - 0.16, cz], [xe, ry - 0.03, cz], [xe, ey - 0.03, ze]);
    }
    if (mat === 'kawara') { this.eaveTiles(x0, x1, ey, zf, -1, thick), this.eaveTiles(x0, x1, ey, zb, 1, thick); if (w > 2) { this.ridgeTiles(x0, x1, ry + 0.02, cz); for (const xe of [x0 + 0.08, x1 - 0.08]) for (const ze of [zf, zb]) this.beam('ibushi', [xe, ey + 0.05, ze], [xe, ry + 0.05, cz], 0.13); } }
    if (mat === 'ishioki') for (let i = 0; i < w * 1.6; i++) { const u = ((i * 0.618) % 1), q = ((i * 0.377 + 0.13) % 1), sg = i % 2 ? 1 : -1; const z = q * (hd + over) * 0.92; this.ball('moss', x0 + 0.3 + u * (x1 - x0 - 0.6), ry - z * k + 0.06, cz + sg * z, 0.13 + 0.05 * q, 0.09, 0.12, i); }
    if (wallMat) for (const xe of [cx - w / 2, cx + w / 2]) this.tri(wallMat, [xe, y, cz - hd], [xe, y, cz + hd], [xe, ry - thick, cz]);
    return this;
  }
  // 軒先に並ぶ丸い瓦当
  eaveTiles(x0, x1, y, z, sg, thick) {
    // 丸い瓦当と、間をつなぐ垂れ
    const n = Math.round((x1 - x0) / 0.27), r = 0.066, zz = z + sg * 0.035, yy = y - 0.012; this.box('ibushi', (x0 + x1) / 2, y - 0.075, z + sg * 0.012, x1 - x0, 0.07, 0.03);
    for (let i = 0; i < n; i++) { const x = x0 + (i + 0.5) * (x1 - x0) / n; for (let q = 0; q < 10; q++) { const a = q * 0.62832, b = a + 0.62832, ca = Math.cos(a) * r, sa = Math.sin(a) * r, cb = Math.cos(b) * r, sb = Math.sin(b) * r; this.tri('ibushi', [x, yy, zz + sg * 0.006], [x + ca, yy + sa, zz], [x + cb, yy + sb, zz]); if (q < 5) this.quad('ibushi', [x + ca, yy + sa, zz], [x + cb, yy + sb, zz], [x + cb, yy + sb + 0.055, zz - sg * 0.2], [x + ca, yy + sa + 0.055, zz - sg * 0.2]); } }
  }
  // 寄棟屋根。ridge は棟の長さの割合（0 で方形）
  hip(mat, cx, y, cz, w, d, rise, over = 0.8, ridge = 0.45, thick = 0.2) {
    const hw = w / 2 + over, hd = d / 2 + over, ey = y - over * rise / (Math.min(w, d) / 2), ry = y + rise, rl = Math.max(0, (w - d) / 2 + w * ridge * 0.1) * (ridge > 0 ? 1 : 0);
    const A = [cx - hw, ey, cz - hd], B = [cx + hw, ey, cz - hd], C = [cx + hw, ey, cz + hd], D = [cx - hw, ey, cz + hd], R0 = [cx - rl, ry, cz], R1 = [cx + rl, ry, cz];
    if (mat === 'kawara' && rl > 0.4) { this.tileRoof(A, B, R1, R0); this.tileRoof(D, C, R1, R0); } else { this.quad(mat, A, B, R1, R0); this.quad(mat, C, D, R0, R1); }
    if (mat === 'kawara' && w > 3) { for (const [p, q] of [[A, R0], [D, R0], [B, R1], [C, R1]]) { this.beam('ibushi', [p[0], p[1] + 0.07, p[2]], [q[0], q[1] + 0.07, q[2]], 0.2); this.beam('ibushi', [p[0], p[1] + 0.18, p[2]], [q[0], q[1] + 0.18, q[2]], 0.12); } if (rl > 0.4) this.ridgeTiles(cx - rl - 0.1, cx + rl + 0.1, ry + 0.05, cz); }
    if (rl > 0.01) { this.tri(mat, D, A, R0); this.tri(mat, B, C, R1); } else { this.tri(mat, D, A, R0); this.tri(mat, B, C, R0); }
    const t = thick;
    this.quad(mat, [A[0], ey - t, A[2]], [B[0], ey - t, B[2]], B, A); this.quad(mat, [C[0], ey - t, C[2]], [D[0], ey - t, D[2]], D, C);
    this.quad(mat, [D[0], ey - t, D[2]], [A[0], ey - t, A[2]], A, D); this.quad(mat, [B[0], ey - t, B[2]], [C[0], ey - t, C[2]], C, B);
    this.flat('beam', cx, ey - t, cz, hw * 2, hd * 2);
    if (mat !== 'thatch' && over > 0.4 && w > 3) { for (const sg of [-1, 1]) { const n = Math.round(hw * 2 / 0.42); for (let i = 1; i < n; i++) this.beam('beam', [cx - hw + hw * 2 * i / n, ey - t - 0.05, cz + sg * (hd - 0.06)], [cx - hw + hw * 2 * i / n, ey - t - 0.05, cz + sg * (hd - over)], 0.09); const m = Math.round(hd * 2 / 0.42); for (let i = 1; i < m; i++) this.beam('beam', [cx + sg * (hw - 0.06), ey - t - 0.05, cz - hd + hd * 2 * i / m], [cx + sg * (hw - over), ey - t - 0.05, cz - hd + hd * 2 * i / m], 0.09); } }
    if (mat === 'kawara') this.eaveTiles(cx - hw, cx + hw, ey, cz - hd, -1, t), this.eaveTiles(cx - hw, cx + hw, ey, cz + hd, 1, t);
    return this;
  }
  // 片流れ（庇）。奥（+z 側）が高い
  shed(mat, cx, y, cz, w, d, rise, thick = 0.08) {
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    if (mat === 'kawara') { this.tileRoof([x0, y, z0], [x1, y, z0], [x1, y + rise, z1], [x0, y + rise, z1]); this.eaveTiles(x0, x1, y, z0, -1, thick); const nr = Math.round(w / 0.45); for (let i = 0; i <= nr; i++) this.beam('beam', [x0 + 0.05 + (w - 0.1) * i / nr, y - thick - 0.04, z0 + 0.04], [x0 + 0.05 + (w - 0.1) * i / nr, y + rise - thick - 0.04, z1], 0.055); } else this.quad(mat, [x0, y, z0], [x1, y, z0], [x1, y + rise, z1], [x0, y + rise, z1]);
    this.quad(mat, [x0, y - thick, z0], [x1, y - thick, z0], [x1, y, z0], [x0, y, z0]);
    return this;
  }
  // 当たり・足場・小物・目印
  solid(cx, cz, sx, sz, y0, y1, sound = 'wood') { const p = this.w(cx, 0, cz); this.solids.push({ x: p[0], z: p[2], hx: sx / 2, hz: sz / 2, c: this.f.c, s: this.f.s, y0: this.f.y + y0, y1: this.f.y + y1, sound }); return this; }
  platform(cx, cz, sx, sz, top) { const p = this.w(cx, 0, cz); this.platforms.push({ x: p[0], z: p[2], hx: sx / 2, hz: sz / 2, c: this.f.c, s: this.f.s, y: this.f.y + top }); return this; }
  prop(type, x, y, z, rot = 0, o = null) { const p = this.w(x, y, z); this.props.push({ type, x: p[0], y: p[1], z: p[2], rot: this.f.r + rot, o }); return this; }
  poi(kind, x, z, data = null, y = 0) { const p = this.w(x, y, z); this.pois.push({ kind, x: p[0], y: p[1], z: p[2], rot: this.f.r, data }); return this; }
  light(x, y, z, color = 0xffa050, power = 1) { const p = this.w(x, y, z); this.lights.push({ x: p[0], y: p[1], z: p[2], color, power }); return this; }
  smoke(x, y, z, kind = 'smoke', rate = 1) { const p = this.w(x, y, z); this.smokes.push({ x: p[0], y: p[1], z: p[2], kind, rate }); return this; }
  // 階段（-z 側から +z 側へ上がる）。足場も置く
  stairs(mat, cx, y0, z0, w, steps, rise = 0.2, run = 0.34) {
    for (let i = 0; i < steps; i++) { this.box(mat, cx, y0, z0 + run * (i + 0.5) + (steps - i - 1) * 0, w, rise * (i + 1), run); this.platform(cx, z0 + run * (i + 0.5), w, run + 0.02, y0 + rise * (i + 1)); }
    return this;
  }
  finish(group) {
    const meshes = [];
    for (const [name, b] of this.buf) {
      if (!b.i.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); if (b.g.length * 3 === b.p.length) g.setAttribute('aGr', new THREE.Float32BufferAttribute(b.g, 1)); if (b.r && b.r.length * 3 === b.p.length * 4) g.setAttribute('aRoom', new THREE.Float32BufferAttribute(b.r, 4));
      g.setIndex(b.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(b.i, 1) : new THREE.Uint16BufferAttribute(b.i, 1)); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, M[name]); const info = MAT_INFO[name] || {};
      m.castShadow = !info.noShadow; m.receiveShadow = true; m.position.set(this.o[0], this.o[1], this.o[2]); m.matrixAutoUpdate = false; m.updateMatrix();
      group.add(m); meshes.push(m);
    }
    this.buf.clear(); return meshes;
  }
}
