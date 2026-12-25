// 仕上げ：隙間の陰（SSAO）、明るい所のにじみ、陽の筋、色調。すべて一枚の絵と奥行きから計算する。
import * as THREE from '../lib/three.module.min.js';
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }';
const DEPTH = 'uniform sampler2D tDepth; uniform vec2 uNF; uniform vec2 uProj; float zv(vec2 u){ float d=texture2D(tDepth,u).x; return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); } vec3 vp(vec2 u){ float z=zv(u); return vec3((u*2.0-1.0)*uProj*z,-z); }';
export class Post {
  constructor(renderer) {
    this.r = renderer; this.quality = 'high'; this.scale = 1; this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const M = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false });
    const dep = () => ({ tDepth: { value: null }, uNF: { value: new THREE.Vector2() }, uProj: { value: new THREE.Vector2() } });
    this.ao = M(`varying vec2 vUv; ${DEPTH} uniform vec2 uRes; uniform float uT;
      float h(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }
      void main(){ float z=zv(vUv); if(z>140.0){ gl_FragColor=vec4(1.0,z,0.0,1.0); return; } vec3 P=vp(vUv); vec2 px=1.0/uRes;
        vec3 l=P-vp(vUv-vec2(px.x,0.0)), r=vp(vUv+vec2(px.x,0.0))-P, d=P-vp(vUv-vec2(0.0,px.y)), t=vp(vUv+vec2(0.0,px.y))-P; vec3 N=normalize(cross(abs(l.z)<abs(r.z)?l:r, abs(d.z)<abs(t.z)?d:t));
        float a=h(gl_FragCoord.xy)*6.2832, occ=0.0; float R=min(0.24, 1.15/(uProj.y*z*2.0)); float wr=1.15;
        for(int i=0;i<12;i++){ float s=(float(i)+0.5)/12.0; float an=a+float(i)*2.39996; vec2 o=vec2(cos(an)*uProj.y/uProj.x,sin(an))*R*sqrt(s)*mix(0.25,1.0,s); vec3 v=vp(vUv+o)-P; float L=length(v)+1e-4; occ+=max(0.0,dot(N,v)/L-0.06-z*0.0006)*smoothstep(wr*2.2,wr*0.4,L); }
        gl_FragColor=vec4(clamp(1.0-occ/12.0*2.6,0.0,1.0),z,0.0,1.0); }`, { ...dep(), uRes: { value: new THREE.Vector2() }, uT: { value: 0 } });
    this.blur = M('varying vec2 vUv; uniform sampler2D t; uniform vec2 uD; void main(){ vec2 c=texture2D(t,vUv).rg; float s=c.r,w=1.0; for(int i=-3;i<=3;i++){ if(i==0)continue; vec2 q=texture2D(t,vUv+uD*float(i)).rg; float k=exp(-float(i*i)*0.14)*exp(-abs(q.g-c.g)*(6.0/(0.4+c.g*0.12))); s+=q.r*k; w+=k; } gl_FragColor=vec4(s/w,c.g,0.0,1.0); }', { t: { value: null }, uD: { value: new THREE.Vector2() } });
    this.bright = M('varying vec2 vUv; uniform sampler2D t; uniform vec2 uP; void main(){ vec3 c=vec3(0.0); for(int i=0;i<4;i++){ vec2 o=vec2(float(i%2)*2.0-1.0,float(i/2)*2.0-1.0); c+=min(texture2D(t,vUv+o*uP).rgb,vec3(9.0)); } c*=0.25; float l=max(c.r,max(c.g,c.b)); gl_FragColor=vec4(c*smoothstep(0.95,2.2,l),1.0); }', { t: { value: null }, uP: { value: new THREE.Vector2() } });
    this.gauss = M('varying vec2 vUv; uniform sampler2D t; uniform vec2 uD; void main(){ vec3 c=texture2D(t,vUv).rgb*0.196; c+=(texture2D(t,vUv+uD*1.41).rgb+texture2D(t,vUv-uD*1.41).rgb)*0.297; c+=(texture2D(t,vUv+uD*3.29).rgb+texture2D(t,vUv-uD*3.29).rgb)*0.0945; gl_FragColor=vec4(c,1.0); }', { t: { value: null }, uD: { value: new THREE.Vector2() } });
    this.rays = M(`varying vec2 vUv; ${DEPTH} uniform vec3 uSun; void main(){ if(uSun.z<=0.0){ gl_FragColor=vec4(0.0); return; } vec2 d=(uSun.xy-vUv)*0.055; vec2 u=vUv+d*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(0.067,0.0058)))); float s=0.0,w=1.0; for(int i=0;i<16;i++){ s+=step(9000.0,zv(clamp(u,0.0,1.0)))*w; w*=0.93; u+=d; } float r=length((uSun.xy-vUv)*vec2(1.6,1.0)); gl_FragColor=vec4(vec3(s/11.0*exp(-r*1.9)*uSun.z),1.0); }`, { ...dep(), uSun: { value: new THREE.Vector3() } });
    this.final = M(`varying vec2 vUv; uniform sampler2D t,tAO,tB1,tB2,tR; uniform vec3 uSunCol; uniform float uAO,uExp,uT,uNight;
      // 写真の現像に近い調子（AgX の近似）。明るい所が白へなだらかに抜ける
      vec3 agx(vec3 v){ const mat3 a=mat3(0.842479062253094,0.0423282422610123,0.0423756549057051,0.0784335999999992,0.878468636469772,0.0784336,0.0792237451477643,0.0791661274605434,0.879142973793104);
        const mat3 b=mat3(1.19687900512017,-0.0528968517574562,-0.0529716355144438,-0.0980208811401368,1.15190312990417,-0.0980434501171241,-0.0990297440797205,-0.0989611768448433,1.15107367264116);
        v=a*max(v,vec3(0.0)); v=clamp((log2(max(v,vec3(1e-6)))+12.47393)/(4.026069+12.47393),0.0,1.0); vec3 x2=v*v,x4=x2*x2; v=15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+0.4298*x2+0.1191*v-0.00232;
        float l=dot(v,vec3(0.2126,0.7152,0.0722)); v=pow(max(v,vec3(0.0)),vec3(1.28)); v=mix(vec3(dot(v,vec3(0.2126,0.7152,0.0722))),v,1.16); return pow(max(b*v,vec3(0.0)),vec3(2.2)); }
      void main(){ vec3 c=texture2D(t,vUv).rgb; { vec2 px=1.0/vec2(textureSize(t,0)); vec3 n4=min(texture2D(t,vUv+vec2(px.x,0.0)).rgb,vec3(4.0))+min(texture2D(t,vUv-vec2(px.x,0.0)).rgb,vec3(4.0))+min(texture2D(t,vUv+vec2(0.0,px.y)).rgb,vec3(4.0))+min(texture2D(t,vUv-vec2(0.0,px.y)).rgb,vec3(4.0)); vec3 cm=min(c,vec3(4.0)); c=max(c*0.6,c+clamp((cm-n4*0.25)*0.38,-cm*0.25,cm*0.25)); } float a=mix(1.0,texture2D(tAO,vUv).r,uAO); float l=dot(c,vec3(0.3,0.59,0.11)); c*=mix(vec3(a),vec3(1.0),smoothstep(0.6,2.0,l)); c+=texture2D(tB1,vUv).rgb*0.10+texture2D(tB2,vUv).rgb*0.09; c+=uSunCol*texture2D(tR,vUv).r*0.34;
        { float ln=dot(c,vec3(0.25,0.60,0.15)); c=mix(c,ln*vec3(0.78,0.94,1.18),uNight*0.70*(1.0-smoothstep(0.02,0.14,ln))*(1.0-smoothstep(2.4,4.5,c.r/max(c.b,0.0005)))); } c=agx(c*uExp); l=dot(c,vec3(0.3,0.59,0.11)); c=mix(c*vec3(0.985,0.995,1.02),c*vec3(1.02,1.0,0.975),smoothstep(0.08,0.7,l));
        vec2 q=vUv-0.5; c*=1.0-dot(q,q)*0.30; c=mix(c*12.92,1.055*pow(max(c,vec3(0.0)),vec3(0.41666))-0.055,step(0.0031308,c)); c+=(fract(sin(dot(gl_FragCoord.xy+uT,vec2(12.9898,78.233)))*43758.5453)-0.5)*0.012; gl_FragColor=vec4(c,1.0); }`,
    { t: { value: null }, tAO: { value: null }, tB1: { value: null }, tB2: { value: null }, tR: { value: null }, uSunCol: { value: new THREE.Color() }, uAO: { value: 1 }, uExp: { value: 1 }, uT: { value: 0 }, uNight: { value: 0 } });
    this.resize();
  }
  resize() {
    const s = this.r.getDrawingBufferSize(new THREE.Vector2()); this.dispose(); const w = Math.max(2, Math.round(s.x * this.scale)), h = Math.max(2, Math.round(s.y * this.scale)); const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }; const T = (d) => new THREE.WebGLRenderTarget(Math.max(2, w / d | 0), Math.max(2, h / d | 0), o);
    this.main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.quality === 'low' ? 2 : 4, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    this.a1 = T(2); this.a2 = T(2); this.b1 = T(4); this.b1b = T(4); this.b2 = T(12); this.b2b = T(12); this.ry = T(4); this.list = [this.main, this.a1, this.a2, this.b1, this.b1b, this.b2, this.b2b, this.ry]; this.w = w; this.h = h;
  }
  dispose() { if (this.list) { this.main.depthTexture.dispose(); this.list.forEach((t) => t.dispose()); } this.list = null; }
  pass(m, target) { this.quad.material = m; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  render(scene, camera, env, time) {
    const r = this.r, low = this.quality === 'low'; const sm = r.shadowMap, hold = sm.autoUpdate; if (hold) { sm.autoUpdate = false; sm.needsUpdate = this.fn === undefined || this.fn % (low ? 3 : 2) === 0; this.fn = (this.fn || 0) + 1; } r.setRenderTarget(this.main); r.render(scene, camera); sm.autoUpdate = hold; this.tris = r.info.render.triangles; this.calls = r.info.render.calls;
    const ty = Math.tan(camera.fov * Math.PI / 360); for (const m of [this.ao, this.rays]) { m.uniforms.tDepth.value = this.main.depthTexture; m.uniforms.uNF.value.set(camera.near, camera.far); m.uniforms.uProj.value.set(ty * camera.aspect, ty); }
    const sh = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    if (!low) { this.ao.uniforms.uRes.value.set(this.a1.width, this.a1.height); this.pass(this.ao, this.a1); const B = this.blur.uniforms; B.t.value = this.a1.texture; B.uD.value.set(1 / this.a1.width, 0); this.pass(this.blur, this.a2); B.t.value = this.a2.texture; B.uD.value.set(0, 1 / this.a1.height); this.pass(this.blur, this.a1); }
    this.bright.uniforms.t.value = this.main.texture; this.bright.uniforms.uP.value.set(1 / this.w, 1 / this.h); this.pass(this.bright, this.b1); const g = this.gauss.uniforms; const bl = (a, b) => { g.t.value = a.texture; g.uD.value.set(1 / a.width, 0); this.pass(this.gauss, b); g.t.value = b.texture; g.uD.value.set(0, 1 / a.height); this.pass(this.gauss, a); };
    bl(this.b1, this.b1b); g.t.value = this.b1.texture; g.uD.value.set(1 / this.b1.width, 0); this.pass(this.gauss, this.b2); bl(this.b2, this.b2b); bl(this.b2, this.b2b);
    const v = (this._v || (this._v = new THREE.Vector3())).copy(env.sunDir).multiplyScalar(1000).add(camera.position).project(camera); const vis = v.z < 1 && env.sunDir.y > -0.02 ? Math.max(0, 1.3 - Math.max(Math.abs(v.x), Math.abs(v.y)) * 0.6) * (1 - env.weather.cloud * 0.8) : 0; this.rays.uniforms.uSun.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, low ? 0 : Math.min(1, vis)); this.pass(this.rays, this.ry);
    const F = this.final.uniforms; F.t.value = this.main.texture; F.tAO.value = this.a1.texture; F.uAO.value = low ? 0 : 0.92; F.tB1.value = this.b1.texture; F.tB2.value = this.b2.texture; F.tR.value = this.ry.texture; F.uSunCol.value.copy(env.sunCol); F.uExp.value = 1.64 + 0.7 * (env.nightLevel || 0); F.uNight.value = env.nightLevel || 0; F.uT.value = (time * 60) % 97; this.pass(this.final, null); r.shadowMap.autoUpdate = sh;
  }
}
