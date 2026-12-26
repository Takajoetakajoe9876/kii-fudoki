// 空の光の届きぐあい：建物を真上から写した高さの図をもとに、軒下・路地・門の下へ空の光がどれだけ入るかを求める。
// 足りない分には、日の当たる地面や壁からの照り返しを足す（間接光の近似）。まわりを移ったときだけ計算し、毎コマの負担は増やさない。
import * as THREE from '../lib/three.module.min.js';
import { U } from './gfx.js';
const N = 256, W = 128;
export class SkyVis {
  constructor(renderer, scene, terrain, sites) {
    Object.assign(this, { r: renderer, scene, terrain, sites, x: 1e9, z: 1e9, n: -1, wait: 0 });
    const T = () => new THREE.WebGLRenderTarget(N, N, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });
    this.top = T(); this.top.texture.minFilter = this.top.texture.magFilter = THREE.NearestFilter; this.gnd = T(); this.out = T(); this.tmp = T(); this.cam = new THREE.OrthographicCamera(-W / 2, W / 2, W / 2, -W / 2, 1, 900); this.cam.up.set(0, 0, -1);
    const vs = 'varying float vY; void main(){ vec4 p=vec4(position,1.0);\n#ifdef USE_INSTANCING\n p=instanceMatrix*p;\n#endif\n p=modelMatrix*p; vY=p.y; gl_Position=projectionMatrix*viewMatrix*p; }';
    const mk = (fs, u) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: u, side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendEquationAlpha: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
    this.mG = mk('varying float vY; void main(){ gl_FragColor=vec4(vY,0.0,0.0,vY); }', {});
    this.mB = mk(`varying float vY; uniform sampler2D tG; void main(){ float g=texture2D(tG,gl_FragCoord.xy/${N}.0).r; if(vY<g+0.62) discard; gl_FragColor=vec4(vY,0.0,0.0,vY); }`, { tG: { value: this.gnd.texture } });
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tG: { value: this.gnd.texture }, tT: { value: this.top.texture } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }',
      fragmentShader: `varying vec2 vUv; uniform sampler2D tG,tT;
      vec3 sn(vec3 dy,float r){ vec3 k=max(dy,0.0); k*=k; return k/(k+r*r); }
      void main(){ float g=texture2D(tG,vUv).r; vec3 y=g+vec3(0.4,2.2,5.0), vis=vec3(0.0);
        for(int d=0;d<14;d++){ float a=(float(d)+0.5)*0.448799; vec2 o=vec2(cos(a),sin(a)); vec3 low=vec3(0.0), hi=vec3(1.0), cov=vec3(0.0), was=vec3(1.0);
          for(int i=0;i<8;i++){ float r=0.35*pow(1.72,float(i)); vec2 u=vUv+o*r/${W}.0; vec4 t=texture2D(tT,u); float gg=texture2D(tG,u).r; low=max(low,sn(gg-y,r)); if(t.r>-900.0){ vec3 solid=step(vec3(t.a),y+0.35), sh=sn(t.r-y,r), sl=sn(t.a-y,r); low=max(low,sh*solid); vec3 up=mix(min(sh,hi),hi,was); cov+=(1.0-solid)*max(up-max(sl,low),0.0); hi=mix(min(hi,sl),hi,solid); was=1.0-solid; } else was=vec3(0.0); }
          vis+=max(vec3(0.0),1.0-low-cov); }
        gl_FragColor=vec4(vis/14.0,g); }` }));
    this.b = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: this.tmp.texture } }, vertexShader: this.q.material.vertexShader, fragmentShader: `varying vec2 vUv; uniform sampler2D t; void main(){ vec4 c=texture2D(t,vUv); vec3 s=vec3(0.0); float w=0.0; for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){ float k=exp(-float(i*i+j*j)*0.3); s+=texture2D(t,vUv+vec2(i,j)/${N}.0).rgb*k; w+=k; } gl_FragColor=vec4(s/w,c.a); }` }); this.a = this.q.material;
    this.q.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.q); this.qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    U.tSkyV.value = this.out.texture; U.tSkyT.value = this.top.texture;
  }
  // 9 m 動くか、近くの建物が増減したら作り直す
  update(px, pz, env, dt) {
    const e = Math.max(0, env.lightDir.y) * env.sun.intensity * 0.017; U.uBnc.value.set(env.sun.color.r * e, env.sun.color.g * e * 0.86, env.sun.color.b * e * 0.68);
    this.wait -= dt; const n = this.sites.active.size; const far = Math.hypot(px - this.x, pz - this.z); if (far < 9 && (n === this.n || this.wait > 0)) return;
    this.n = n; this.wait = 0.8; const s = W / N * 4, x = this.x = Math.round(px / s) * s, z = this.z = Math.round(pz / s) * s; this.bake(x, z); U.uSkyV.value.set(x, z, 1 / W, 1);
  }
  bake(x, z) {
    const { r, scene } = this, C = this.cam; C.position.set(x, 600, z); C.lookAt(x, 0, z); C.updateMatrixWorld();
    const vis = scene.children.map((c) => c.visible), sm = r.shadowMap.autoUpdate, ac = r.autoClear, col = r.getClearColor(new THREE.Color()), al = r.getClearAlpha(), rt = r.getRenderTarget(), bg = scene.background, env = scene.environment, fog = scene.fog; r.shadowMap.autoUpdate = false; r.autoClear = false; scene.background = null; scene.environment = null; scene.fog = null;
    const draw = (set, m, target) => { for (const c of scene.children) c.visible = set.has(c); scene.overrideMaterial = m; r.setRenderTarget(target); this.clear(target); r.render(scene, C); };
    draw(new Set([this.terrain.group]), this.mG, this.gnd); draw(new Set([...this.sites.active].map((s) => s.data?.group)), this.mB, this.top);
    scene.children.forEach((c, i) => { c.visible = vis[i]; }); scene.overrideMaterial = null; scene.background = bg; scene.environment = env; scene.fog = fog; this.q.material = this.a; r.setRenderTarget(this.tmp); r.render(this.qs, this.qc); this.q.material = this.b; r.setRenderTarget(this.out); r.render(this.qs, this.qc); r.setRenderTarget(rt); r.shadowMap.autoUpdate = sm; r.autoClear = ac; r.setClearColor(col, al);
  }
  clear(t) { const gl = this.r.getContext(); this.r.setRenderTarget(t); gl.colorMask(true, true, true, true); gl.disable(gl.SCISSOR_TEST); gl.clearBufferfv(gl.COLOR, 0, [-1000, 0, 0, 1000]); }
}
// どの材質にも効くよう、間接光を足すところへ差し込む
export function installSkyVis() {
  const C = THREE.ShaderChunk;
  C.fog_pars_fragment = C.fog_pars_fragment.replace('#ifdef USE_FOG', '#ifdef USE_FOG\n  uniform sampler2D tSkyV;\n  #ifndef KII_TER\n  uniform sampler2D tSkyT;\n  #endif\n  uniform vec4 uSkyV; uniform vec3 uBnc;');
  C.lights_fragment_end += `
#if defined( USE_FOG ) && defined( RE_IndirectDiffuse )
  if ( uSkyV.w > 0.5 ) { vec3 svN = ( vec4( normal, 0.0 ) * viewMatrix ).xyz; vec2 svU = ( vFogWorld.xz + svN.xz * 0.75 - uSkyV.xy ) * uSkyV.z; vec2 svE = abs( svU );
    if ( max( svE.x, svE.y ) < 0.5 ) { vec2 svT = vec2( svU.x, - svU.y ) + 0.5; vec4 sv = texture2D( tSkyV, svT ); float svH = vFogWorld.y + svN.y * 0.15 - sv.a, svK = svH < 2.2 ? mix( sv.r, sv.g, clamp( ( svH - 0.4 ) / 1.8, 0.0, 1.0 ) ) : mix( mix( sv.g, sv.b, clamp( ( svH - 2.2 ) / 2.8, 0.0, 1.0 ) ), 1.0, smoothstep( 5.0, 13.0, svH ) );
#ifndef KII_TER
      float svTop = texture2D( tSkyT, vec2( vFogWorld.x - uSkyV.x, uSkyV.y - vFogWorld.z ) * uSkyV.z + 0.5 ).r; svK = mix( svK, 1.0, smoothstep( svTop - 1.0, svTop - 0.25, vFogWorld.y ) * smoothstep( 0.05, 0.35, svN.y ) * step( -900.0, svTop ) );
#endif
      svK = mix( svK, 1.0, smoothstep( 0.40, 0.49, max( svE.x, svE.y ) ) ); float svA = 0.17 + 0.83 * svK;
      reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * svA + diffuseColor.rgb * uBnc * ( 1.0 - svK ) * ( 0.75 - 0.25 * svN.y ); reflectedLight.indirectSpecular *= svA; } }
#endif`;
}
