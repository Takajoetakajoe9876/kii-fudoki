// 海と川の水面。
import * as THREE from '../lib/three.module.min.js';
import * as HF from './heightfield.js';
import { GW, GH, WORLD_W, WORLD_D } from './config.js';
import { U, noiseTexture } from './gfx.js';
import { world } from './world.js';

export class Water {
  constructor(scene, env) {
    this.env = env;
    const T = { noise: noiseTexture(256) };
    // 岸からの深さを引くための地図（標高を 2 画素おきに 8 bit で）
    const dw = GW >> 1, dh = GH >> 1; const d = new Uint8Array(dw * dh);
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) d[y * dw + x] = Math.max(0, Math.min(255, (HF.heights[y * 2 * GW + x * 2] + 12) / 24 * 255));
    const depth = new THREE.DataTexture(d, dw, dh, THREE.RedFormat); depth.magFilter = depth.minFilter = THREE.LinearFilter; depth.needsUpdate = true;
    this.u = {
      tDepth: { value: depth }, tNoise: { value: T.noise }, uWorld: { value: new THREE.Vector2(WORLD_W, WORLD_D) },
      uZenith: { value: env.zenith }, uHorizon: { value: env.horizon }, uDay: { value: 1 }, uChop: { value: 1 },
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...U,
    };
    const common = `
uniform sampler2D tNoise; uniform vec3 uZenith, uHorizon; uniform float uDay, uTime, uChop;
vec3 waterShade( vec3 base, vec3 n, vec3 wpos, float bankK, out float fres ) {
  vec3 V = normalize( cameraPosition - wpos );
  fres = 0.03 + 0.97 * pow( 1.0 - max( dot( n, V ), 0.0 ), 5.0 );
  vec3 R = reflect( -V, n ); R.y = abs( R.y );
  vec3 sky = mix( uHorizon, uZenith, pow( R.y, 0.5 ) );
  // 川面には岸の山と木立が映る
  vec3 bk = vec3( 0.030, 0.042, 0.018 ) * ( 0.2 + uDay * 1.4 ) + uHorizon * 0.05; sky = mix( sky, mix( bk, sky, smoothstep( 0.16, 0.55, R.y + n.x * 0.8 ) ), bankK );
  vec3 col = mix( base * ( 0.25 + 0.75 * uDay ), sky, fres );
  col += uSunColF * pow( max( dot( R, uSunDirF ), 0.0 ), 220.0 ) * 3.0;
  return col;
}`;
    this.seaMat = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, fog: true, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `varying vec3 vWPos;
#include <fog_pars_vertex>
void main(){ vec4 wp = modelMatrix * vec4( position, 1.0 ); vWPos = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`,
      fragmentShader: `uniform sampler2D tDepth; uniform vec2 uWorld; varying vec3 vWPos;
#include <fog_pars_fragment>
${common}
void main(){
  vec2 uv = vWPos.xz / uWorld; float hgt = texture2D( tDepth, clamp( uv, 0.0, 1.0 ) ).r * 24.0 - 12.0;
  bool inW = uv.x > 0.0 && uv.y > 0.0 && uv.x < 1.0 && uv.y < 1.0; if ( inW && hgt > 0.30 ) discard; // 陸の上には海を描かない（遠くの奥行き誤差で透けるのを防ぐ）
  float depth = max( -hgt, 0.0 ); if ( uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 ) depth = 12.0;
  vec2 p = vWPos.xz; float dist = length( vWPos - cameraPosition ); float nearK = 1.0 - smoothstep( 60.0, 400.0, dist );
  vec2 n1 = texture2D( tNoise, p * 0.0091 + uTime * vec2( 0.011, 0.007 ) ).rg - 0.5;
  vec2 n2 = texture2D( tNoise, p * 0.037 - uTime * vec2( 0.019, -0.012 ) ).gb - 0.5;
  vec2 n3 = texture2D( tNoise, p * 0.17 + uTime * vec2( 0.045, 0.035 ) ).br - 0.5;
  vec3 n = normalize( vec3( ( n1 * 0.9 + n2 * 0.55 + n3 * 0.4 * nearK ) * uChop * ( 0.35 + 0.65 * smoothstep( 0.0, 3.0, depth ) ), 1.0 ) ).xzy;
  vec3 base = mix( vec3( 0.050, 0.115, 0.095 ), vec3( 0.006, 0.030, 0.048 ), smoothstep( 0.0, 7.0, depth ) );
  float fres; vec3 col = waterShade( base, n, vWPos, 0.0, fres );
  float wave = sin( depth * 3.2 - uTime * 1.3 + n1.x * 9.0 ) * 0.5 + 0.5;
  float foam = ( smoothstep( 0.16, 0.0, depth ) * 0.5 + smoothstep( 1.1, 0.1, depth ) * pow( wave, 5.0 ) * 0.75 ) * step( 0.004, depth ) * smoothstep( 0.30, 0.75, 0.5 + n3.x * 1.3 + n2.x * 0.8 );
  foam = clamp( foam, 0.0, 1.0 );
  col = mix( col, vec3( 0.9, 0.93, 0.95 ) * ( 0.2 + 0.8 * uDay ), foam );
  float alpha = max( max( mix( 0.25, 0.97, smoothstep( 0.0, 2.4, depth ) ), foam ), fres );
  if ( inW ) alpha *= 1.0 - smoothstep( 0.02, 0.30, hgt );
  gl_FragColor = vec4( col, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
    });
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 96, 96).rotateX(-Math.PI / 2), this.seaMat);
    this.sea.scale.setScalar(60000); this.sea.renderOrder = 2; this.sea.frustumCulled = false;
    scene.add(this.sea);

    this.riverMat = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, fog: true, depthFunc: THREE.LessDepth, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      vertexShader: `attribute vec3 aFlow; varying vec3 vWPos; varying vec3 vFlow; varying vec2 vUv;
#include <fog_pars_vertex>
void main(){ vUv = uv; vFlow = aFlow; vec4 wp = modelMatrix * vec4( position, 1.0 ); vWPos = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`,
      fragmentShader: `varying vec3 vWPos; varying vec3 vFlow; varying vec2 vUv;
#include <fog_pars_fragment>
${common}
void main(){
  float edge = abs( vUv.x ); float sp = 0.25 + vFlow.x * 2.2;
  vec2 fuv = vec2( vUv.x * vFlow.y * 0.06, vUv.y * 0.12 - uTime * sp * 0.12 );
  vec2 n1 = texture2D( tNoise, fuv ).rg - 0.5; vec2 n2 = texture2D( tNoise, fuv * 3.1 + vec2( 0.0, -uTime * sp * 0.2 ) ).gb - 0.5;
  vec2 n3 = texture2D( tNoise, vWPos.xz * 0.23 + uTime * vec2( 0.03, 0.05 ) ).rg - 0.5; vec3 n = normalize( vec3( ( n1 + n2 * 0.6 + n3 * 0.5 ) * ( 0.22 + vFlow.x * 1.5 ), 1.0 ) ).xzy;
  vec3 base = mix( vec3( 0.070, 0.080, 0.045 ), vec3( 0.010, 0.034, 0.024 ), smoothstep( 1.0, 0.2, edge ) );
  float fres; vec3 col = waterShade( base, n, vWPos, 1.0, fres );
  float rapid = smoothstep( 0.035, 0.16, vFlow.x );
  float foam = clamp( rapid * ( 0.25 + ( n1.x + n2.y ) * 2.4 ) + smoothstep( 0.9, 1.0, edge ) * max( 0.0, n2.x * 1.5 ) * 0.4, 0.0, 1.0 );
  col = mix( col, vec3( 0.9, 0.93, 0.95 ) * ( 0.2 + 0.8 * uDay ), foam );
  float alpha = max( mix( 0.93, 0.0, smoothstep( 0.42, 0.97, edge + n2.x * 0.10 ) ), foam * 0.8 ) * vFlow.z; if ( alpha < 0.02 ) discard;
  gl_FragColor = vec4( col, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
    });
    this.rivers = new THREE.Group(); scene.add(this.rivers);
    this.buildRivers();
  }
  buildRivers() {
    const join = (o, x, z) => { let bd = 1e9, bi = -1; for (let i = 0; i < o.n; i += 4) { const d = Math.hypot(o.p[i * 4] - x, o.p[i * 4 + 1] - z); if (d < bd) { bd = d; bi = i; } } if (bd > 150) return null; const m = Math.max(0, bi - 4), e = Math.min(o.n - 1, bi + 4); for (let i = m; i <= e; i++) { const d = Math.hypot(o.p[i * 4] - x, o.p[i * 4 + 1] - z); if (d <= bd) { bd = d; bi = i; } } return { d: bd, w: o.p[bi * 4 + 2], y: o.p[bi * 4 + 3] }; };
    const CH = 60; // 一つのメッシュにまとめる点数
    for (const rv of world.rivers) {
      const p = rv.p, n = rv.n;
      for (let s = 0; s < n - 1; s += CH) {
        const e = Math.min(n - 1, s + CH); const cnt = e - s + 1;
        const pos = new Float32Array(cnt * 6), uv = new Float32Array(cnt * 4), fl = new Float32Array(cnt * 6); const idx = [];
        let len = s * 7;
        for (let i = s, k = 0; i <= e; i++, k++) {
          const x = p[i * 4], z = p[i * 4 + 1], w = p[i * 4 + 2], y = p[i * 4 + 3];
          const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
          const l = Math.hypot(p[b * 4] - p[a * 4], p[b * 4 + 1] - p[a * 4 + 1]) || 1, wn = Math.min(8, Math.ceil(w / 6) + 1), A = Math.max(0, i - wn), B = Math.min(n - 1, i + wn); let dx = p[B * 4] - p[A * 4], dz = p[B * 4 + 1] - p[A * 4 + 1]; { const q = Math.hypot(dx, dz) || 1; dx /= q; dz /= q; } // 曲がり角で水面が折り重ならないよう、向きはなだらかに
          const slope = Math.max(0, (p[a * 4 + 3] - p[b * 4 + 3]) / l);
          const hw = w * 0.5 + HF.riverBank(w) * 0.22;
          let fade = i === 0 ? 0 : 1; if (fade && (i > n - 40 || i < 40)) for (const o of world.rivers) { if (o === rv) continue; const c = join(o, x, z); if (c && (c.w > w || (c.w === w && world.rivers.indexOf(o) < world.rivers.indexOf(rv))) && Math.abs(c.y - y) < 2.5) fade = Math.min(fade, Math.max(0, Math.min(1, (c.d - c.w * 0.5 + 5) / 5))); } // 合流点では、太い川の水面だけを残す
          pos.set([x - dz * hw, y, z + dx * hw, x + dz * hw, y, z - dx * hw], k * 6);
          uv.set([-1, len, 1, len], k * 4); fl.set([slope, hw, fade, slope, hw, fade], k * 6);
          if (i > s) { const q = (k - 1) * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
          if (i < e) len += Math.hypot(p[i * 4 + 4] - x, p[i * 4 + 5] - z);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aFlow', new THREE.BufferAttribute(fl, 3));
        g.setIndex(idx); g.computeBoundingSphere();
        const m = new THREE.Mesh(g, this.riverMat); m.renderOrder = 3 + Math.max(0, 500 - p[2]) / 1e3 + s / 1e6; m.matrixAutoUpdate = false; this.rivers.add(m);
      }
    }
  }
  update(cam) {
    this.sea.position.set(Math.round(cam.position.x / 50) * 50, 0, Math.round(cam.position.z / 50) * 50);
    this.u.uDay.value = this.env.dayLevel; this.u.uChop.value = 1 + this.env.weather.rain * 1.2;
  }
}
