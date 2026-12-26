// 主人公：歩く・走る・跳ぶ・泳ぐ・打つ、と後ろから追う視点。
import * as THREE from '../lib/three.module.min.js';
import * as HF from './heightfield.js';
import { resolveCircle, platformY, solidAt } from './collide.js';
import { Figure } from './people.js';
import { audio } from './audio.js';
import { state } from './state.js';
import { input } from './input.js';
const lerpA = (a, b, t) => { let d = (b - a) % 6.28318; if (d > Math.PI) d -= 6.28318; if (d < -Math.PI) d += 6.28318; return a + d * t; };
const STILL = { x: 0, z: 0, m: 0, run: false };
export class Player {
  constructor(scene, camera, canvas, veg) {
    this.camera = camera; this.canvas = canvas; this.veg = veg; this.fig = new Figure({ kind: 'player' }); scene.add(this.fig.group);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.radius = 0.32; this.yaw = 0; this.cy = 0; this.cp = 0.16; this.dist = 4.2; this.camD = 4.2; this.stamina = 1; this.vy = 0; this.ground = true; this.keys = new Set(); this.active = false; this.swing = 0; this.step = 0; this.lantern = false; this.swimming = false; this.T = 0; this.camY = null; this.sitting = false; this.crouch = false; this.aim = 0;
  }
  lock() { if (input.device !== 'kbm') return; try { const p = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* 掴めない環境では、押したまま動かして見回す */ } }
  // 開いている店の中では、山の地面ではなく土間が足元になる
  inRoom(x, z, pad = 0) { const r = this.room; if (!r) return false; const dx = x - r.x, dz = z - r.z, lx = dx * r.c - dz * r.s, lz = dx * r.s + dz * r.c; return Math.abs(lx) < r.hx - pad && lz > r.z0 + pad && lz < r.hz - pad; }
  land(x, z) { return this.inRoom(x, z) ? this.room.y : HF.heightAt(x, z); }
  floor(x, z, y) { return Math.max(this.land(x, z), platformY(x, z, y, 0.55)); }
  place(x, z, yaw) { this.pos.set(x, 0, z); this.pos.y = Math.max(HF.heightAt(x, z), platformY(x, z, 1e4, 0)); if (this.pos.y > HF.heightAt(x, z) + 3) this.pos.y = HF.heightAt(x, z); this.vel.set(0, 0, 0); this.vy = 0; if (yaw != null) { this.yaw = yaw; this.cy = yaw; } this.camY = null; this.sitting = false; this.crouch = false; resolveCircle(this.pos, this.radius, this.pos.y + 0.4, this.pos.y + 1.6); this.pos.y = this.floor(this.pos.x, this.pos.z, this.pos.y + 0.3); }
  surface() { if (platformY(this.pos.x, this.pos.z, this.pos.y, 0.1) > HF.heightAt(this.pos.x, this.pos.z) + 0.05) return 'wood'; HF.sample(this.pos.x, this.pos.z); const S = HF.S; if (S.gravel > 0.4) return 'gravel'; if (this.pos.y < 2) return 'sand'; if (S.road > 0.4) { const r = this.routeNow; return r && r.pave && this.pave ? 'stone' : 'soil'; } return HF.forestAt(this.pos.x, this.pos.z) > 0.5 ? 'leaf' : S.town > 0.4 ? 'soil' : 'grass'; }
  update(dt, carrying) {
    this.T += dt; const on = this.active, M = on ? input.move() : STILL, ix = M.x, iz = M.z, mv = M.m > 0; if (mv) this.sitting = false; const fx = Math.sin(this.cy), fz = Math.cos(this.cy); let wx = fx * iz - fz * ix, wz = fz * iz + fx * ix; const l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l;
    HF.sample(this.pos.x, this.pos.z); const wat = Math.max(HF.S.water > -1e8 ? HF.S.water : -1e9, 0); const deep = HF.S.h < wat - 1.05 && platformY(this.pos.x, this.pos.z, this.pos.y, 0.6) < wat - 0.3; this.wade = HF.S.h < wat - 0.12 && this.pos.y < wat;
    const run = mv && M.run && this.stamina > 0.02 && !carrying; if (mv && M.run && !run) input.stopRun(); if (run || deep) this.crouch = false; const low = this.crouch && this.ground; const sp = !mv ? 0 : (deep ? (run ? 2.6 : 1.7) : run ? 6.6 : 2.7) * (this.wade && !deep ? 0.6 : 1) * (carrying ? 0.8 : 1) * (low ? 0.5 : 1) * (run ? 1 : Math.max(0.3, M.m));
    this.stamina = THREE.MathUtils.clamp(this.stamina + dt * (run ? -0.075 : deep ? -0.012 : 0.14), 0, 1); const a = Math.min(1, dt * (this.ground ? 9 : 2.5)); this.vel.x += (wx * sp - this.vel.x) * a; this.vel.z += (wz * sp - this.vel.z) * a;
    const px = this.pos.x, pz = this.pos.z, py = this.pos.y; const sub = Math.max(1, Math.ceil(Math.hypot(this.vel.x, this.vel.z) * dt / 0.25)); let hit = null;
    for (let i = 0; i < sub; i++) { this.pos.x += this.vel.x * dt / sub; this.pos.z += this.vel.z * dt / sub; hit = resolveCircle(this.pos, this.radius, this.pos.y + 0.5, this.pos.y + 1.6) || hit; }
    this.veg.forTrunksNear(this.pos.x, this.pos.z, 1.2, (tx, ty, tz, tr) => { const dx = this.pos.x - tx, dz = this.pos.z - tz, d = Math.hypot(dx, dz) || 1e-3, m = tr + this.radius; if (d < m) { this.pos.x = tx + dx / d * m; this.pos.z = tz + dz / d * m; } });
    let g = this.floor(this.pos.x, this.pos.z, this.pos.y); // 急すぎる斜面は登れない
    const mvd = Math.hypot(this.pos.x - px, this.pos.z - pz); if (this.ground && !deep && mvd > 1e-4 && g - py > mvd * 1.9 + 0.02 && platformY(this.pos.x, this.pos.z, this.pos.y, 0.55) < g - 0.01) { this.pos.x = px; this.pos.z = pz; g = this.floor(px, pz, py); }
    if (deep) { this.swimming = true; this.vy = 0; this.ground = false; this.pos.y += (wat - 1.18 + Math.sin(this.T * 1.7) * 0.04 - this.pos.y) * Math.min(1, dt * 5); }
    else {
      if (this.swimming) this.swimming = false;
      if (on && input.down('jump') && this.ground && this.stamina > 0.05) { this.vy = 4.7; this.ground = false; this.stamina -= 0.05; this.sitting = false; this.crouch = false; }
      if (!this.ground) { this.vy -= 13.5 * dt; this.pos.y += this.vy * dt; if (this.pos.y <= g && this.vy <= 0) { if (this.vy < -5) audio.footstep(this.surface(), 1.5); if (this.vy < -13) this.stamina = 0; this.pos.y = g; this.ground = true; this.vy = 0; } }
      else if (g < this.pos.y - 0.7) { this.ground = false; this.vy = 0; } else this.pos.y += (g - this.pos.y) * Math.min(1, dt * 16);
    }
    const v = Math.hypot(this.vel.x, this.vel.z); this.speed = v; const aim = on && !this.sitting && input.down('aim'); this.aim += ((aim ? 1 : 0) - this.aim) * Math.min(1, dt * 10); if (aim) this.yaw = lerpA(this.yaw, this.cy, Math.min(1, dt * 14)); else if (mv && !this.sitting) this.yaw = lerpA(this.yaw, Math.atan2(this.vel.x, this.vel.z), Math.min(1, dt * 11)); if (this.ground || deep) { state.walked += mvd; this.step += mvd; const st = v > 4.2 ? 1.25 : 0.72; if (this.step > st) { this.step = 0; if (deep || this.wade) audio.splash && audio.splash(this.pos.x, wat, this.pos.z, 0.25); else audio.footstep(this.surface(), v / (low ? 7 : 3)); if (this.onStep) this.onStep(v); } }
    if (this.swing > 0) this.swing = Math.max(0, this.swing - dt / 0.42);
    this.fig.group.position.copy(this.pos); this.fig.group.position.y += 0.015; this.fig.group.rotation.y = this.yaw; this.fig.update(dt, { speed: v, anim: this.sitting ? 'sit' : deep ? 'swim' : low && !carrying ? (v > 0.2 ? 'sneak' : 'crouch') : undefined, strike01: this.swing > 0 ? 1 - this.swing : 0, carry: !!carrying, lantern: this.lantern });
    this.look(dt);
  }
  // 縦に持った画面では、横が狭くなりすぎないよう縦の画角を広げる
  fov() { const a = this.camera.aspect; return a >= 1 ? 58 : Math.min(74, 2 * Math.atan(0.42 / a) * 57.2958); }
  recenter() { this.cy = this.yaw; this.cp = 0.16; }
  look(dt) {
    const c = this.camera; const h = this.pos.y + (this.swimming ? 1.25 : this.crouch ? 1.02 : 1.5); this.camY = this.camY == null || Math.abs(this.camY - h) > 4 ? h : this.camY + (h - this.camY) * Math.min(1, dt * 11); const cp = Math.cos(this.cp), sx = Math.sin(this.cy), sz = Math.cos(this.cy); const bx = -sx * cp, by = Math.sin(this.cp), bz = -sz * cp; const inn = this.room && this.inRoom(this.pos.x, this.pos.z); this.sd = (this.sd ?? 0.42) + ((inn ? Math.min(0.72, 0.42 * c.aspect + 0.06) : 0.42) - (this.sd ?? 0.42)) * Math.min(1, dt * 6); let side = this.sd; if (inn) { const q = this.room, dx = this.pos.x - sz * side - q.x, dz = this.pos.z + sx * side - q.z; if (Math.abs(dx * q.c - dz * q.s) > q.hx - 0.3 || dx * q.s + dz * q.c < q.z0 + 0.3) side = 0.1; } const ox = this.pos.x - sz * side, oz = this.pos.z + sx * side; const far = this.dist + (Math.min(this.dist, 1.9) - this.dist) * this.aim; let D = far;
    for (let d = 0.35; d <= far; d += 0.22) { const x = ox + bx * d, y = this.camY + by * d, z = oz + bz * d; const nearWall = d > 1.7 && (solidAt(x + 1.15, y, z) || solidAt(x - 1.15, y, z) || solidAt(x, y, z + 1.15) || solidAt(x, y, z - 1.15)); // 軒やのれんの下へ入れない
      if (nearWall || solidAt(x, y, z) || HF.heightAt(x, z) > y - 0.22) { D = Math.max(0.35, d - 0.3); break; } }
    const rm = this.room, ind = rm && this.inRoom(this.pos.x, this.pos.z) && this.pos.y < rm.top; if (ind) { // 室内：壁と天井の内側で、視点を引けるだけ引く
      const L = (x, z) => { const dx = x - rm.x, dz = z - rm.z; return [dx * rm.c - dz * rm.s, dx * rm.s + dz * rm.c]; }, o = L(ox, oz), e = L(ox + bx, oz + bz), vx = e[0] - o[0], vz = e[1] - o[1]; let t = Math.min(far, 2.7); const cut = (p, v, lo, hi) => { if (v > 1e-4) t = Math.min(t, (hi - p) / v); else if (v < -1e-4) t = Math.min(t, (lo - p) / v); }; cut(o[0], vx, -rm.hx + 0.28, rm.hx - 0.28); cut(o[1], vz, rm.z0 + 0.3, rm.z1 - 0.3); cut(this.camY, by, rm.y + 0.25, rm.top - 0.3); D = Math.max(0.3, t); }
    this.camD += (D - this.camD) * Math.min(1, dt * (D < this.camD ? 26 : 5)); const d = this.camD; c.position.set(ox + bx * d, this.camY + by * d, oz + bz * d); const wl = ind ? rm.y : HF.heightAt(c.position.x, c.position.z); if (c.position.y < wl + 0.2) c.position.y = wl + 0.2; if (c.position.y < 0.25 && wl < 0) c.position.y = 0.25; c.lookAt(ox + sx * 3, this.camY - Math.tan(this.cp) * 3, oz + sz * 3);
    const f = this.fov() + Math.min(7, Math.max(0, this.speed - 3) * 1.8) - 16 * this.aim; if (Math.abs(c.fov - f) > 0.05) { c.fov += (f - c.fov) * Math.min(1, dt * (this.aim > 0.02 ? 12 : 4)); c.updateProjectionMatrix(); } this.fig.group.visible = d > 0.75;
  }
}
