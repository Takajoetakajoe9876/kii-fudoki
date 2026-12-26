// 空・日月・光・天気・季節・時刻。
import * as THREE from '../lib/three.module.min.js';
import { U, noiseTexture, texFile } from './gfx.js';
import * as HF from './heightfield.js';

const C = (r, g, b) => new THREE.Color(r, g, b);
// 太陽高度（sin）ごとの色。[e, 天頂, 地平, 太陽の色, 太陽の強さ, 環境光の強さ]
const KEYS = [
  [-0.40, C(0.004, 0.007, 0.014), C(0.013, 0.019, 0.032), C(0.45, 0.55, 0.85), 0.16, 0.10],
  [-0.12, C(0.012, 0.021, 0.048), C(0.05, 0.058, 0.095), C(0.45, 0.55, 0.85), 0.14, 0.12],
  [-0.03, C(0.06, 0.10, 0.26), C(0.62, 0.34, 0.22), C(1.0, 0.45, 0.2), 0.0, 0.22],
  [0.04, C(0.13, 0.22, 0.46), C(0.95, 0.56, 0.30), C(1.0, 0.52, 0.24), 1.3, 0.38],
  [0.16, C(0.16, 0.31, 0.62), C(0.86, 0.72, 0.56), C(1.0, 0.78, 0.52), 2.5, 0.62],
  [0.40, C(0.15, 0.33, 0.70), C(0.62, 0.76, 0.90), C(1.0, 0.94, 0.84), 3.2, 0.85],
  [1.00, C(0.12, 0.30, 0.72), C(0.56, 0.72, 0.90), C(1.0, 0.97, 0.90), 3.5, 0.95],
];
export const SEASONS = ['春', '夏', '秋', '冬'];
const MONTHS = ['睦月', '如月', '弥生', '卯月', '皐月', '水無月', '文月', '葉月', '長月', '神無月', '霜月', '師走'];
const TOKI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

export class Env {
  constructor(scene, renderer) {
    this.scene = scene;
    this.time = 7.2;            // 時（0..24）
    this.day = 0;               // 経過日数
    this.month = 2;             // 0=睦月。弥生から始める（おかげ参りは春に始まった）
    this.seasonOverride = -1;
    this.weather = { cloud: 0.25, rain: 0, mist: 0.6 };
    this.target = { cloud: 0.25, rain: 0, mist: 0.6 };
    this.weatherTimer = 240;
    this.fixed = null;          // 天気を決めたとき { cloud, rain, mist, fog, snow }。null はおまかせ
    this.sunDir = new THREE.Vector3(); this.moonDir = new THREE.Vector3(); this.lightDir = new THREE.Vector3();
    this.zenith = C(0, 0, 0); this.horizon = C(0, 0, 0); this.sunCol = C(1, 1, 1); this.dayLevel = 1;
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(4096, 4096);
    const sc = this.sun.shadow.camera; sc.left = -80; sc.right = 80; sc.top = 80; sc.bottom = -80; sc.near = 10; sc.far = 700;
    this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.05;
    scene.add(this.sun); scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfd4ff, 0x5a5238, 0.8); scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0x9fb4c8, 0.0002);
    this.mistTop = 20;
    this.lightning = 0;
    this.makeSky();
  }
  makeSky() {
    const T = { noise: noiseTexture(256) }; const cl = texFile('sky_clouds.webp', true, false); cl.wrapT = THREE.ClampToEdgeWrapping; cl.generateMipmaps = false; cl.minFilter = THREE.LinearFilter;
    this.skyU = {
      uZenith: { value: this.zenith }, uHorizon: { value: this.horizon }, uSunDir: { value: this.sunDir }, uMoonDir: { value: this.moonDir }, uSunCol: { value: this.sunCol },
      uCloud: { value: 0.3 }, uTime: U.uTime, tNoise: { value: T.noise }, tClouds: { value: cl }, uNight: { value: 0 }, uDay: { value: 1 }, uFlash: { value: 0 }, uIbl: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = modelViewMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
      fragmentShader: `
uniform vec3 uZenith, uHorizon, uSunDir, uMoonDir, uSunCol; uniform float uCloud, uTime, uNight, uDay, uFlash, uIbl; uniform sampler2D tNoise, tClouds; varying vec3 vDir;
vec4 cloudRow( vec2 u, float r ) { return texture2D( tClouds, vec2( u.x, 1.0 - ( r + 0.004 + ( 1.0 - u.y ) * 0.992 ) / 4.0 ) ); }
float hash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
void main() {
  vec3 d = normalize( vDir ); float h = max( d.y, 0.0 );
  vec3 col = mix( uHorizon, uZenith, pow( h, 0.42 ) );
  float sd = max( dot( d, uSunDir ), 0.0 );
  col += uSunCol * ( pow( sd, 900.0 ) * 12.0 * ( 1.0 - uIbl ) + pow( sd, 40.0 ) * 0.35 + pow( sd, 5.0 ) * 0.12 ) * step( -0.06, uSunDir.y ) * ( 1.0 - uCloud * 0.7 );
  // 月と星
  float md = max( dot( d, uMoonDir ), 0.0 );
  col += vec3( 0.9, 0.93, 1.0 ) * ( smoothstep( 0.99965, 0.9998, md ) * 1.2 + pow( md, 60.0 ) * 0.06 ) * uNight;
  vec3 sp = floor( d * 190.0 ); float st = hash( sp );
  col += vec3( 0.9, 0.95, 1.0 ) * step( 0.9975, st ) * ( 0.5 + 0.5 * sin( uTime * 2.0 + st * 100.0 ) ) * uNight * smoothstep( 0.02, 0.25, d.y ) * ( 1.0 - uCloud );
  // 雲：実写の空から取り出した雲を、太陽の方位に合わせて回し、時刻の光で染め直す
  if ( d.y > 0.0 ) {
    float az = atan( d.x, d.z ) - atan( uSunDir.x, uSunDir.z ); vec2 cu = vec2( 0.5 - az / 6.283185 + uTime * 0.00006, clamp( asin( d.y ) / 1.5708, 0.0, 1.0 ) );
    float lv = clamp( uCloud * 3.6, 0.0, 3.0 ), l0 = min( floor( lv ), 2.0 ), lf = smoothstep( 0.15, 0.85, lv - l0 ); vec4 c0 = cloudRow( cu, l0 ), c1 = cloudRow( cu, l0 + 1.0 );
    float cov = mix( c0.g, c1.g, lf ) * smoothstep( 0.0, 0.12, uCloud ); float br = mix( c0.r, c1.r, lf ), lum = exp2( br * 4.2 - 1.6 );
    float low = 1.0 - smoothstep( 0.0, 0.35, abs( uSunDir.y ) ); vec3 amb = uHorizon * 0.42 + uZenith * 0.38; float over = smoothstep( 0.55, 0.95, uCloud );
    vec3 lit = mix( vec3( dot( uSunCol, vec3( 0.333 ) ) ), uSunCol, 0.6 + 0.4 * low ) * uDay * mix( 0.62, 0.30, over ) * ( 0.35 + 0.65 * pow( sd, 3.0 ) * low + 0.65 * ( 1.0 - low ) );
    vec3 cl = amb * ( 0.45 + 0.35 * lum ) + lit * max( lum - 0.35, 0.0 ) * mix( 0.62, 0.5, over ); cl = mix( cl, vec3( dot( cl, vec3( 0.333 ) ) ) * vec3( 0.97, 1.0, 1.04 ), over * 0.8 * ( 1.0 - low ) );
    cl += uFlash * vec3( 0.8, 0.85, 1.0 ); col = mix( col, cl, cov * smoothstep( 0.0, 0.07, d.y ) * ( 1.0 - uNight * 0.35 ) );
  }
  col = mix( col, uHorizon * mix( vec3( 1.0 ), vec3( 0.86, 0.95, 1.06 ), 0.5 ), smoothstep( 0.07, -0.02, d.y ) );
  if ( uIbl > 0.5 ) { vec3 gr = ( uHorizon * 0.5 + uZenith * 0.25 + uSunCol * uDay * max( uSunDir.y, 0.0 ) * 1.1 ) * vec3( 0.24, 0.20, 0.135 ); col = mix( min( col, vec3( 4.0 ) ), vec3( dot( col, vec3( 0.3, 0.55, 0.15 ) ) ), 0.38 ); col = mix( col, gr, smoothstep( 0.02, -0.10, d.y ) ); }
  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat);
    this.sky.scale.setScalar(20000); this.sky.renderOrder = -10; this.sky.frustumCulled = false;
    this.scene.add(this.sky);
    // 空の照り返し：空を撮って環境光にする
    const m2 = new THREE.ShaderMaterial({ uniforms: { ...this.skyU, uIbl: { value: 1 } }, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, vertexShader: mat.vertexShader, fragmentShader: mat.fragmentShader });
    this.iblScene = new THREE.Scene(); const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), m2); dome.frustumCulled = false; this.iblScene.add(dome); this.iblAt = -99; this.iblWait = 0;
  }
  // 天気を決める（null でおまかせに戻す）。すぐ空へ映す
  setWeather(w) { this.fixed = w ? { cloud: 0, rain: 0, mist: 0, fog: 0, snow: 0, ...w } : null; if (w) { this.target = { ...this.fixed }; Object.assign(this.weather, this.fixed); U.uWet.value = w.rain > 0.1 ? 1 : 0; } else { this.weatherTimer = 20; this.target = { cloud: 0.25, rain: 0, mist: 0.5 }; Object.assign(this.weather, { fog: 0, snow: 0 }); } }
  updateIBL(renderer, dt, force) {
    this.iblWait -= dt; const key = this.time + this.weather.cloud * 6; if (!force && (this.iblWait > 0 || Math.abs(key - this.iblAt) < 0.12)) return; this.iblAt = key; this.iblWait = 2.5;
    if (!this.pmrem) this.pmrem = new THREE.PMREMGenerator(renderer); const rt = this.pmrem.fromScene(this.iblScene, 0, 1, 100); if (this.iblRT) this.iblRT.dispose(); this.iblRT = rt; this.scene.environment = rt.texture;
  }
  get season() { return this.seasonOverride >= 0 ? this.seasonOverride : Math.floor(((this.month + 11) % 12) / 3); } // 睦月〜弥生=春（旧暦）
  get isNight() { return this.sunDir.y < -0.05; }
  clockText() {
    const k = Math.floor(((this.time + 1) % 24) / 2); const half = ((this.time + 1) % 2) >= 1;
    return `${TOKI[k]}の${half ? '下' : '上'}刻`;
  }
  dateText() { return `文政十三年 ${MONTHS[this.month]} ${SEASONS[this.season]}`; }
  weatherText() { const w = this.weather; return w.snow > 0.3 ? '雪' : w.fog > 0.3 ? '霧' : w.rain > 0.6 ? '大雨' : w.rain > 0.15 ? '雨' : w.mist > 0.5 && this.time > 4 && this.time < 9 ? '朝霧' : w.cloud > 0.6 ? '曇り' : w.cloud > 0.42 ? '薄曇り' : this.isNight ? '夜' : '晴れ'; }

  update(dt, focus, cam, minutesPerSec, region) {
    this.time += dt * minutesPerSec / 60;
    if (this.time >= 24) { this.time -= 24; this.day++; if (this.day % 2 === 0) this.month = (this.month + 1) % 12; }
    const s = this.season;
    // 季節の重みをなめらかに
    const us = U.uSeason.value; const k = Math.min(1, dt * 0.5);
    us.x += ((s === 0 ? 1 : 0) - us.x) * k; us.y += ((s === 1 ? 1 : 0) - us.y) * k; us.z += ((s === 2 ? 1 : 0) - us.z) * k; us.w += ((s === 3 ? 1 : 0) - us.w) * k;
    const sn = this.weather.snow > 0.2 ? 2 : s === 3 ? 1 : 0; U.uSnow.value += (sn - U.uSnow.value) * (sn > 1 || U.uSnow.value > 1.01 ? Math.max(k, Math.min(1, dt * 0.12)) : k); // 1=冬の高い所だけ 2=雪の日、里まで積もる
    // 日月の向き（+x 東、+z 南）
    const maxE = [58, 78, 54, 33][s] * Math.PI / 180;
    const a = (this.time - 6) / 12 * Math.PI;
    this.sunDir.set(Math.cos(a), Math.sin(a) * Math.sin(maxE), Math.sin(a) * Math.cos(maxE)).normalize();
    const am = a + Math.PI * 0.92;
    this.moonDir.set(Math.cos(am), Math.sin(am) * 0.8, Math.sin(am) * 0.55 + 0.2).normalize();
    const e = this.sunDir.y;
    let i = 0; while (i < KEYS.length - 2 && e > KEYS[i + 1][0]) i++;
    const A = KEYS[i], B = KEYS[i + 1]; const t = THREE.MathUtils.clamp((e - A[0]) / (B[0] - A[0]), 0, 1);
    this.zenith.copy(A[1]).lerp(B[1], t); this.horizon.copy(A[2]).lerp(B[2], t); this.sunCol.copy(A[3]).lerp(B[3], t);
    let sunI = A[4] + (B[4] - A[4]) * t, amb = A[5] + (B[5] - A[5]) * t;
    // 天気の移り変わり（奥熊野は雨が多い）
    this.weatherTimer -= dt;
    if (this.fixed) this.weatherTimer = 60; else if (this.weatherTimer <= 0) {
      this.weatherTimer = 150 + Math.random() * 260;
      const wet = (region === 'oku' ? 0.42 : 0.24) + (s === 1 ? 0.12 : 0);
      const r = Math.random();
      if (r < wet * 0.5) this.target = { cloud: 0.95, rain: 0.5 + Math.random() * 0.5, mist: 0.3 };
      else if (r < wet) this.target = { cloud: 0.8, rain: 0.2, mist: 0.2 };
      else if (r < wet + 0.25) this.target = { cloud: 0.6, rain: 0, mist: 0.2 };
      else this.target = { cloud: 0.1 + Math.random() * 0.3, rain: 0, mist: Math.random() };
    }
    const w = this.weather, wk = Math.min(1, dt * 0.05);
    w.cloud += (this.target.cloud - w.cloud) * wk; w.rain += (this.target.rain - w.rain) * wk; w.mist += (this.target.mist - w.mist) * wk;
    const overcast = Math.max(0, (w.cloud - 0.45) / 0.55);
    sunI *= 1 - overcast * 0.85; amb *= 1 - overcast * 0.3;
    const grey = new THREE.Color(0.5, 0.53, 0.57).multiplyScalar(Math.max(0.03, Math.min(1, e * 3 + 0.25)));
    this.zenith.lerp(grey, overcast * 0.85); this.horizon.lerp(grey.multiplyScalar(1.15), overcast * 0.8);
    this.dayLevel = THREE.MathUtils.clamp(e * 4 + 0.35, 0.05, 1) * (1 - overcast * 0.35);
    // 稲光
    if (this.lightning > 0) this.lightning = Math.max(0, this.lightning - dt * 4);
    else if (w.rain > 0.75 && Math.random() < dt * 0.03) { this.lightning = 1; this.onThunder && this.onThunder(); }
    // 光
    const night = e < -0.03;
    this.lightDir.copy(night ? this.moonDir : this.sunDir); if (this.lightDir.y < 0.08) { this.lightDir.y = 0.08; this.lightDir.normalize(); }
    this.sun.color.copy(this.sunCol); this.sun.intensity = sunI * (night ? 1 : 2.04) * (night ? Math.max(0, this.moonDir.y) * 3.4 + 1.1 : 1) + this.lightning * 3;
    const tx = Math.round(focus.x / 4) * 4, tz = Math.round(focus.z / 4) * 4;
    this.sun.target.position.set(tx, focus.y, tz); this.sun.position.set(tx, focus.y, tz).addScaledVector(this.lightDir, 320);
    this.hemi.color.copy(this.zenith).lerp(this.horizon, 0.55).multiplyScalar(1.6); this.hemi.groundColor.set(0.46, 0.38, 0.26).multiplyScalar(this.dayLevel * 0.9 + 0.08);
    this.hemi.intensity = amb * (0.28 + 1.3 * (night ? 1 : 0)) + this.lightning; this.scene.environmentIntensity = 0.98 - 0.28 * this.dayLevel * (1 - overcast);
    // 霧
    const fog = this.scene.fog; fog.color.copy(this.horizon).lerp(this.zenith, 0.25);
    fog.density = 0.00011 + w.rain * 0.0011 + overcast * 0.00018 + (w.fog || 0) * 0.0075 + (w.snow || 0) * 0.0016;
    const dawn = Math.max(0, 1 - Math.abs(this.time - 6.2) / 2.6);
    const lowest = Math.min(HF.baseH(focus.x, focus.z), HF.baseH(focus.x + 90, focus.z), HF.baseH(focus.x - 90, focus.z), HF.baseH(focus.x, focus.z + 90), HF.baseH(focus.x, focus.z - 90));
    this.mistTop += (Math.max(2, lowest) + 9 - this.mistTop) * Math.min(1, dt * 0.25);
    U.uMist.value.set(0.009 * dawn * w.mist + w.rain * 0.002, this.mistTop, 0.11, 0);
    U.uSunDirF.value.copy(night ? this.moonDir : this.sunDir); U.uSunColF.value.copy(this.sunCol).multiplyScalar(night ? 0.12 : Math.min(1, sunI / 2.2));
    U.uWet.value += ((w.rain > 0.1 ? 1 : 0) - U.uWet.value) * Math.min(1, dt * (w.rain > 0.1 ? 0.06 : 0.006)); // 雨のあと、しばらく水たまりが残る
    U.uNight.value = THREE.MathUtils.clamp(-e * 6 + 0.1, 0, 1); this.nightLevel = U.uNight.value;
    const su = this.skyU; su.uCloud.value = w.cloud; su.uNight.value = U.uNight.value; su.uDay.value = this.dayLevel; su.uFlash.value = this.lightning;
    this.sky.position.copy(cam.position);
  }
}
