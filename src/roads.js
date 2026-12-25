// 街道の路面（地面に沿わせた帯）。
import * as THREE from '../lib/three.module.min.js';
import * as HF from './heightfield.js';
import { world } from './world.js';
import { patch, texFile } from './gfx.js';

export class Roads {
  constructor(scene) {
    this.mat = new THREE.MeshStandardMaterial({ map: texFile('g_soil_c.jpg'), roughness: 0.96, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    patch(this.mat, 'road', (sh) => {
      sh.uniforms.tPave = { value: texFile('pave_c.jpg') }; sh.uniforms.tPaveN = { value: texFile('pave_n.jpg', true, false) }; sh.uniforms.tSoilN = { value: texFile('g_soil_n.jpg', true, false) }; sh.uniforms.tGr = { value: texFile('g_gravel_c.jpg') };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aRoad; varying vec2 vRoad; varying vec2 vRuv; varying vec3 vWp; varying vec3 vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = aRoad; vRuv = uv; vWp = position; vWn = normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tPave, tPaveN, tSoilN, tGr; varying vec2 vRoad; varying vec2 vRuv; varying vec3 vWp; varying vec3 vWn; uniform float uWet; vec3 kN; float kP;')
        .replace('#include <map_fragment>', `
  vec2 wu = vWp.xz; vec3 dc = mix( texture2D( map, wu * 0.42 ).rgb, texture2D( map, wu.yx * 0.17 + 0.3 ).rgb, 0.4 ) * 1.55; vec4 pc = texture2D( tPave, wu * 0.42 );
  float bw = min( texture2D( map, wu * 0.031 ).r * 3.0, 0.9 ); float rut = exp( -pow( ( vRuv.x - 0.30 + ( bw - 0.6 ) * 0.05 ) * 13.0, 2.0 ) ) + exp( -pow( ( vRuv.x - 0.70 + ( bw - 0.6 ) * 0.05 ) * 13.0, 2.0 ) );
  vec3 gc = texture2D( tGr, wu * 0.7 ).rgb; gc = mix( gc, vec3( dot( gc, vec3( 0.4, 0.5, 0.1 ) ) ) * vec3( 1.08, 1.0, 0.86 ), 0.85 ); dc = mix( dc, gc * vec3( 1.25, 1.1, 0.85 ), smoothstep( 0.16, 0.30, gc.g ) * 0.45 * ( 1.0 - rut * 0.8 ) ); dc *= 1.0 - rut * ( 0.16 + uWet * 0.3 );
  float e = abs( vRuv.x * 2.0 - 1.0 ); float rag = texture2D( map, wu * 0.23 ).g * 2.2 + pc.g * 0.6; kP = smoothstep( 0.35, 0.6, vRoad.x + ( bw - 0.6 ) * 0.4 );
  diffuseColor.rgb = mix( dc, pc.rgb * 1.05, kP ) * ( 1.0 - uWet * 0.32 );
  diffuseColor.a = ( 1.0 - smoothstep( 0.42 + rag * 0.45, 0.72 + rag * 0.35, e + 0.10 ) ) * vRoad.y;
  vec2 n1 = texture2D( tSoilN, wu * 0.42 ).xy * 2.0 - 1.0, n2 = texture2D( tPaveN, wu * 0.42 ).xy * 2.0 - 1.0; vec2 nn = mix( n1, n2, kP ); kN = normalize( vWn + vec3( nn.x, 0.0, nn.y ) );`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( mix( 0.97, 0.78, kP ), 0.32, uWet * ( 0.4 + rut * 0.5 ) );')
        .replace('#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( kN, 0.0 ) ).xyz );');
    });
    this.group = new THREE.Group(); scene.add(this.group);
    for (const r of world.routes) this.buildRoute(r);
  }
  buildRoute(r) {
    const CH = 48, p = r.p, n = r.n, hw = r.width * 0.5 + 0.35;
    r.pave = new Uint8Array(n);
    for (let i = 1; i < n - 1; i++) { const g = Math.abs(r.ys[i + 1] - r.ys[i - 1]) / Math.max(1, r.cum[i + 1] - r.cum[i - 1]); r.pave[i] = (r.k === 'kodo' && g > 0.1) || (r.k === 'kaido' && g > 0.16) ? 1 : 0; }
    for (let s = 0; s < n - 1; s += CH) {
      const e = Math.min(n - 1, s + CH), cnt = e - s + 1;
      const pos = new Float32Array(cnt * 6), nor = new Float32Array(cnt * 6), uv = new Float32Array(cnt * 4), ar = new Float32Array(cnt * 4); const idx = [];
      for (let i = s, k = 0; i <= e; i++, k++) {
        const x = p[i * 2], z = p[i * 2 + 1]; const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
        let dx = p[b * 2] - p[a * 2], dz = p[b * 2 + 1] - p[a * 2 + 1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        const lx = x - dz * hw, lz = z + dx * hw, rx = x + dz * hw, rz = z - dx * hw;
        const yl = HF.sample(lx, lz) + 0.05, yr = HF.sample(rx, rz) + 0.05;
        HF.sample(x, z); const over = HF.S.riverD < HF.S.riverW * 0.5 + 1.2 ? 0 : 1;
        pos.set([lx, yl, lz, rx, yr, rz], k * 6); const gA = (yl - yr) / (2 * hw), sB = (r.ys[b] - r.ys[a]) / Math.max(0.5, r.cum[b] - r.cum[a]); const nx = dz * gA - dx * sB, nz = -dx * gA - dz * sB, nl = Math.hypot(nx, 1, nz); nor.set([nx / nl, 1 / nl, nz / nl, nx / nl, 1 / nl, nz / nl], k * 6);
        const v = r.cum[i] / (r.width * 1.6); uv.set([0, v, 1, v], k * 4);
        let pv = 0; for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) pv += r.pave[j]; pv /= 5;
        ar.set([pv, over, pv, over], k * 4);
        if (i > s) { const q = (k - 1) * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aRoad', new THREE.BufferAttribute(ar, 2));
      g.setIndex(idx); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, this.mat); m.receiveShadow = true; m.renderOrder = 1; m.matrixAutoUpdate = false; this.group.add(m);
    }
  }
}
