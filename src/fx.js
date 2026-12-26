// 煙・湯気・しぶき・雨・行灯の灯り・吹き出し。
import * as THREE from '../lib/three.module.min.js';
import { events, state } from './state.js';
import { patch } from './gfx.js';
const CAP = 700;
export class Fx {
  constructor(scene, env) {
    this.scene = scene; this.env = env; this.src = new Set(); this.lights = new Set(); this.parts = []; this.acc = 0;
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d');
    for (let i = 0; i < 26; i++) { const a = i * 2.4, r = Math.sqrt(i / 26) * 34, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r, s = 16 + (i * 7) % 14; const g = c.createRadialGradient(x, y, 0, x, y, s); g.addColorStop(0, 'rgba(255,255,255,0.17)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.p = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); this.q = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); g.setAttribute('iP', this.p); g.setAttribute('iC', this.q); g.instanceCount = 0;
    const m = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false });
    patch(m, 'puff', (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iP; attribute vec4 iC; varying vec4 vC;')
        .replace('#include <begin_vertex>', 'vC = iC; vec3 cr = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), cu = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] ); float ra = iP.x * 3.7 + iP.z; vec2 qq = mat2( cos( ra ), sin( ra ), -sin( ra ), cos( ra ) ) * position.xy; vec3 transformed = iP.xyz + ( cr * qq.x + cu * qq.y ) * iP.w;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vC;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = vC.rgb; diffuseColor.a *= vC.a;');
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; scene.add(this.mesh);
    // 雨
    const N = 2600, rp = new Float32Array(N * 6); this.rs = []; for (let i = 0; i < N; i++) this.rs.push([(Math.random() - 0.5) * 44, Math.random() * 22, (Math.random() - 0.5) * 44, 17 + Math.random() * 6]); const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3)); this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaab8c4, transparent: true, opacity: 0.26, depthWrite: false })); this.rain.frustumCulled = false; this.rain.visible = false; scene.add(this.rain);
    this.pl = Array.from({ length: 5 }, () => { const l = new THREE.PointLight(0xffa050, 0, 16, 1.8); scene.add(l); return l; }); this.lan = new THREE.PointLight(0xffb060, 0, 15, 1.6); scene.add(this.lan); this.lightT = 0;
    this.host = document.createElement('div'); this.host.className = 'kii-says'; document.body.append(this.host); this.says = []; events.on('say', (o) => this.say(o));
  }
  addSite(s) { for (const k of s.data.smokes) { k.acc = Math.random(); this.src.add(k); } for (const l of s.data.lights) this.lights.add(l); }
  removeSite(s) { for (const k of s.data.smokes) this.src.delete(k); for (const l of s.data.lights) this.lights.delete(l); }
  say(o) { if (this.says.length > 5) this.drop(this.says[0]); const e = document.createElement('div'); e.className = 'kii-say'; e.textContent = o.text; e.style.opacity = 0; this.host.append(e); this.says = this.says.filter((s) => s.npc !== o.npc || !o.npc || (s.e.remove(), false)); this.says.push({ ...o, e, t: o.ttl || 3 }); }
  drop(s) { s.e.remove(); this.says = this.says.filter((x) => x !== s); }
  puff(x, y, z, k) { if (this.parts.length < CAP) this.parts.push({ x, y, z, k, t: 0, L: k === 'spray' ? 1.6 : k === 'dust' ? 0.9 : k === 'steam' ? 3.2 : 6.5, vx: (Math.random() - 0.5) * 0.3, vz: (Math.random() - 0.5) * 0.3, s: 0.6 + Math.random() * 0.6 }); }
  update(dt, cam, pl, lanternOn) {
    const w = this.env.weather, day = this.env.dayLevel, P = this.p.array, C = this.q.array;
    for (const s of this.src) { const d = Math.hypot(s.x - cam.position.x, s.z - cam.position.z); if (d > 170) continue; s.acc += dt * s.rate * (s.kind === 'spray' ? 9 : 2.6); while (s.acc > 1) { s.acc -= 1; const j = s.kind === 'spray' ? 3 : 0.25; this.puff(s.x + (Math.random() - 0.5) * j, s.y, s.z + (Math.random() - 0.5) * j, s.kind); } }
    let n = 0; const c = this.env.horizon;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]; p.t += dt; const u = p.t / p.L; if (u >= 1) { this.parts[i] = this.parts[this.parts.length - 1]; this.parts.pop(); continue; }
      const up = p.k === 'spray' ? 1.4 * (1 - u) : p.k === 'dust' ? 0.25 : p.k === 'steam' ? 0.75 : 0.85; p.x += (p.vx + 0.45 * u) * dt; p.y += up * dt; p.z += (p.vz + 0.2 * u) * dt; const o = n * 4;
      P[o] = p.x; P[o + 1] = p.y; P[o + 2] = p.z; P[o + 3] = p.s * (p.k === 'dust' ? 0.25 + u * 0.7 : p.k === 'incense' ? 0.12 + u * 0.7 : p.k === 'spray' ? 0.8 + u * 3 : 0.35 + u * 2.1);
      const g = p.k === 'smoke' ? 0.62 : p.k === 'dust' ? 0.5 : 0.95, a = Math.min(1, u * 6) * (1 - u) * (p.k === 'incense' ? 0.35 : p.k === 'dust' ? 0.5 : 0.6), lv = 0.12 + day * 0.75; C[o] = (g * 0.75 + c.r * 0.25) * lv; C[o + 1] = (g * (p.k === 'dust' ? 0.62 : 0.75) + c.g * 0.25) * lv; C[o + 2] = (g * (p.k === 'dust' ? 0.42 : 0.75) + c.b * 0.25) * lv; C[o + 3] = a; n++;
    }
    this.mesh.geometry.instanceCount = n; this.p.needsUpdate = this.q.needsUpdate = true;
    this.rain.visible = w.rain > 0.06; if (this.rain.visible) { const a = this.rain.geometry.attributes.position, A = a.array, m = Math.floor(this.rs.length * Math.min(1, w.rain * 1.2)); for (let i = 0; i < m; i++) { const r = this.rs[i]; r[1] -= r[3] * dt; if (r[1] < -8) r[1] += 22; const x = cam.position.x + r[0], z = cam.position.z + r[2], o = i * 6; let y = cam.position.y + r[1]; if (this.dry && y < this.dry.top + 2.5) { const q = this.dry, dx = x - q.x, dz = z - q.z; if (Math.abs(dx * q.c - dz * q.s) < q.hx + 0.6 && Math.abs(dx * q.s + dz * q.c) < q.hz + 0.9) y = -900; } A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = x + 0.05; A[o + 4] = y + 0.55; A[o + 5] = z + 0.02; } this.rain.geometry.setDrawRange(0, m * 2); a.needsUpdate = true; }
    // 灯り：近い五つだけを本物の光にする
    this.lightT -= dt; if (this.lightT <= 0) { this.lightT = 0.4; const ro = this.room || []; this.near = ro.map((l) => [0, l]).concat(this.env.dayLevel < 0.5 ? [...this.lights].map((l) => [Math.hypot(l.x - pl.x, l.z - pl.z), l]).filter((q) => q[0] < 45).sort((a, b) => a[0] - b[0]).slice(0, 5) : []).slice(0, 5); }
    const nt = THREE.MathUtils.clamp(1 - day * 1.8, 0, 1), T = performance.now() / 1000; this.pl.forEach((l, i) => { const q = this.near[i]; if (!q) { l.intensity = 0; return; } l.position.set(q[1].x, q[1].y, q[1].z); l.color.setHex(q[1].color); const k = q[1].day === undefined ? nt : q[1].day ? Math.min(1, day * 1.3) : 0.55 + 0.45 * nt; l.intensity = q[1].power * k * (11 + Math.sin(T * 9 + i * 3) * 0.9 + Math.sin(T * 23 + i) * 0.6); });
    if (this.hold) { this.lan.intensity = 0.55; this.lan.position.set(this.hold.x, this.hold.y, this.hold.z); } else this.lan.intensity = lanternOn ? 9 + Math.sin(T * 11) * 0.7 : 0; if (!this.hold) this.lan.position.set(pl.x + Math.sin(pl.yaw || 0) * 0.5, pl.y + 1.0, pl.z + Math.cos(pl.yaw || 0) * 0.5);
    const v = this._v || (this._v = new THREE.Vector3()); for (const s of [...this.says]) { s.t -= dt; if (s.t <= 0) { this.drop(s); continue; } const q = s.npc || s; v.set(q.x, (q.y ?? s.y) + 1.95, q.z).project(cam); const vis = v.z < 1 && Math.abs(v.x) < (q.edge ? 4 : 1.1) && Math.hypot(q.x - pl.x, q.z - pl.z) < 26; s.e.style.opacity = vis ? Math.min(1, s.t * 2) : 0; if (vis) { const W = innerWidth, m = Math.min(150, W * 0.42), x = Math.min(W - m, Math.max(m, (v.x * 0.5 + 0.5) * W)), hh = s.hh || (s.hh = s.e.offsetHeight), top = W < innerHeight ? 212 : x < 380 ? 122 : 40; s.e.style.transform = `translate(-50%,-100%) translate(${x}px,${Math.max((0.5 - v.y * 0.5) * innerHeight, top + hh)}px)`; } }
  }
}
