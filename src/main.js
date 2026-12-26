// 紀伊風土記：起動と毎フレームの流れ。
import * as THREE from '../lib/three.module.min.js';
import * as HF from './heightfield.js';
import { loadWorld, world, nearestPlace } from './world.js';
import { H_REAL_TO_GAME } from './config.js';
import { SkyVis, installSkyVis } from './skyvis.js';
import { installFog, U, texReady, useTextures, SMALL } from './gfx.js';
import { Terrain } from './terrain.js';
import { Env } from './env.js';
import { Water } from './water.js';
import { Roads } from './roads.js';
import { Vegetation } from './vegetation.js';
import { Turf } from './turf.js';
import { Sites } from './settlements.js';
import { Post } from './post.js';
import { Fx } from './fx.js';
import { Props } from './props.js';
import { Npcs } from './npc.js';
import { Player } from './player.js';
import { input } from './input.js';
import { loadPeople, Crowd } from './people.js';
import { Game } from './game.js';
import { solidAt } from './collide.js';
import { audio } from './audio.js';
import { ui } from './ui.js';
import { state, load, reset, loadSettings, saveSettings } from './state.js';

const G = window.KII = { ready: false, world, HF, state, ui, THREE };
const tick = () => new Promise((r) => setTimeout(r, 0));
async function boot() {
  ui.setLoading(0.02, '紀伊の山と海を写している'); installFog(); installSkyVis(); const canvas = document.getElementById('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (playing && !game.busy) game.store(); G.halt = true; const d = document.createElement('div'); d.className = 'kii-lost'; d.textContent = '描画が止まった（メモリ不足のおそれ）。触れると読み込み直す。'; d.onclick = () => location.reload(); document.body.append(d); }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = true;
  useTextures(renderer);
  // 画質ごとの [画面の細かさ, 影の細かさ, 影の届く幅, 描く細かさの初め, 下限, 上限]。描く細かさは、動きの軽さを見て自動で上下する
  const Q = SMALL ? { low: [1.5, 1024, 45, 1.35, 1.2, 1.5], medium: [2, 2048, 55, 1.6, 1.35, 2], high: [2.5, 2048, 55, 2, 1.4, 2.5], ultra: [3, 4096, 80, 2.4, 1.6, 3] } : { low: [1, 1024, 60, 1, 0.8, 1], medium: [1.5, 2048, 70, 1.25, 1, 1.5], high: [2, 4096, 80, 1.6, 1.25, 2], ultra: [2, 4096, 80, 2, 1.5, 2] }; const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.18, 30000);
  await HF.loadHeights('./data/height.png', (f) => ui.setLoading(0.02 + f * 0.3)); ui.setLoading(0.36, '川を流し、街道を通している'); await tick(); await loadWorld('./data/world.json');
  ui.setLoading(0.5, '空と海を張っている'); await tick(); const env = new Env(scene, renderer), terrain = new Terrain(scene), water = new Water(scene, env); ui.setLoading(0.58, '道を踏み固めている'); await tick(); const roads = new Roads(scene);
  ui.setLoading(0.66, '木を植えている'); await tick(); const veg = new Vegetation(scene, env), turf = new Turf(scene); ui.setLoading(0.74, '材木と瓦を運んでいる'); await tick(); const sites = new Sites(scene); await loadPeople('./data/'); await texReady((n, N) => ui.setLoading(0.74 + 0.09 * n / N, `絵を広げている（${n}／${N}）`)); veg.bake(renderer); Crowd.view = camera;
  const skyvis = new SkyVis(renderer, scene, terrain, sites), post = new Post(renderer), fx = new Fx(scene, env), props = new Props(scene, env), npcs = new Npcs(scene, env, world), player = new Player(scene, camera, canvas, veg); const game = new Game({ env, sites, props, npcs, fx, player, solidAt });
  let nPre = 0; sites.onBuilt = (s) => { if (nPre !== HF.PRECINCTS.length) { nPre = HF.PRECINCTS.length; veg.replant(); } turf.refresh(); props.addSite(s); npcs.addSite(s); fx.addSite(s); game.kago.addSite(s); game.shops.addSite(s); if (s.data.trees && s.data.trees.length) veg.plant(s.data.trees); }; sites.onRemoved = (s) => { props.removeSite(s); npcs.removeSite(s); fx.removeSite(s); game.kago.removeSite(s); game.shops.removeSite(s); if (s.data.trees && s.data.trees.length) veg.unplant(s.data.trees); };
  let quality = null, res = 1, resMax = 9; const setRes = (v) => { const out = renderer.getPixelRatio(); res = Math.min(v, out); post.scale = res / out; post.resize(); }; const setQuality = (q) => { q = Q[q] ? q : 'high'; if (q !== quality) { res = Q[q][3]; resMax = Q[q][5]; } quality = q; renderer.setPixelRatio(Math.min(devicePixelRatio, Q[q][0])); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); post.quality = q; setRes(res); veg.setQuality(q); turf.setQuality(q); { const c = env.sun.shadow.camera, e = Q[q][2]; if (c.right !== e) { c.left = c.bottom = -e; c.right = c.top = e; c.updateProjectionMatrix(); } } if (env.sun.shadow.mapSize.x !== Q[q][1]) { env.sun.shadow.mapSize.set(Q[q][1], Q[q][1]); if (env.sun.shadow.map) { env.sun.shadow.map.dispose(); env.sun.shadow.map = null; } } };
  addEventListener('resize', () => setQuality(quality));
  let playing = false, block = true; const settings = () => { const s = state.settings; env.seasonOverride = s.season ?? -1; audio.setVolume(s.volume, s.music); G.timeScale = s.clock ?? 1; if (s.quality !== quality) setQuality(s.quality); };
  const snapSeason = () => { const s = env.season; U.uSeason.value.set(+(s === 0), +(s === 1), +(s === 2), +(s === 3)); U.uSnow.value = +(s === 3); veg.lastSeason = -1; };
  // 天気の決めごと（おまかせのときは null）
  const SKY = { clear: { cloud: 0.1, mist: 0.15 }, thin: { cloud: 0.52, mist: 0.3 }, cloudy: { cloud: 0.86, mist: 0.2 }, drizzle: { cloud: 0.86, rain: 0.28, mist: 0.3 }, heavy: { cloud: 0.98, rain: 0.95, mist: 0.3 }, fog: { cloud: 0.72, mist: 1, fog: 1 }, snow: { cloud: 0.85, snow: 1 } };
  const applySky = () => { env.setWeather(SKY[state.settings.weather] || null); env.iblWait = 0; env.iblAt = -99; };
  // 記録に添える小さな絵
  const snap = () => { try { post.render(scene, camera, env, T); const c = document.createElement('canvas'), W = 256, H = 144; c.width = W; c.height = H; const k = Math.max(W / canvas.width, H / canvas.height), w = canvas.width * k, h = canvas.height * k; c.getContext('2d').drawImage(canvas, (W - w) / 2, (H - h) / 2, w, h); return c.toDataURL('image/jpeg', 0.72); } catch (e) { return ''; } };
  const actions = {
    setWeather(w) { state.settings.weather = w; if (w === 'snow' && env.season !== 3) actions.setSeason(3); applySky(); }, saveSettings() { saveSettings(); },
    start(isNew, slot) { if (props.carried) props.drop(); input.auto = false; game.later = null; if (isNew) reset(); else load(slot); state.introSeen = true; audio.init(); settings(); env.time = state.time; env.day = state.day; env.month = state.month; snapSeason(); applySky(); game.place = null; const ride = state.ride; game.kago.abort(); if (!isNew && state.pos) { sites.update(state.pos.x, state.pos.z, true); player.place(state.pos.x, state.pos.z, state.pos.yaw); } else game.goto('wakayama'); if (!isNew && ride) game.kago.resume(ride); playing = true; mark(true); try { navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); } catch (e) { /* 頼めない場所では、そのまま */ } if (input.device === 'pad') setTimeout(() => { const c = audio._ctx; if (c && c.state !== 'running') ui.toast('音を出すには、一度だけ画面を押すか、鍵盤のどれかを押す'); }, 1500); document.body.classList.add('playing'); player.active = !block; player.lock(); if (isNew) setTimeout(() => ui.toast(input.device === 'touch' ? '道標や高札、店先に寄って「調べる」と、風土記に書き留められる' : `道標や高札、店先を ${input.label('interact')} で調べると、風土記に書き留められる`), 6000); },
    fly(id) { ui.closeAll(); game.fly(id); }, fastTravel(id) { ui.closeAll(); game.travel(id); }, setSeason(i) { state.settings.season = i; env.seasonOverride = i; snapSeason(); if (state.settings.weather === 'snow' && env.season !== 3) { state.settings.weather = 'auto'; applySky(); } }, eatBag(i) { game.eatBag(i); }, setHour(h) { env.time = h; env.iblWait = 0; }, rest(h) { game.pass(h); }, saveNow() { return game.store(); }, get busy() { return !!game.busy; }, saveSlot(n) { return !game.busy && game.store(n, snap()); }, setSetting() { settings(); },
    onBlock(b) { block = b; player.active = playing && !b; if (b) { input.clear(); if (document.pointerLockElement) { G.release = performance.now(); document.exitPointerLock(); } } else if (playing) player.lock(); },
  };
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && playing && !block && input.device === 'kbm' && performance.now() - (G.release || 0) > 500) ui.openMenu(); });
  input.attach({ player, canvas, ui, playing: () => playing }); ui.init({ world, env, actions, audio }); setQuality(state.settings.quality); loadSettings(); settings(); const RUN = 'kii_run', mark = (v) => { try { v ? localStorage.setItem(RUN, '1') : localStorage.removeItem(RUN); } catch (e) {} }; let fell = false; try { fell = SMALL && !!localStorage.getItem(RUN); } catch (e) {} mark(false); if (fell) { state.settings.quality = 'low'; settings(); }
  Object.assign(G, { turf, renderer, scene, camera, env, terrain, water, roads, veg, sites, post, fx, props, npcs, player, game, audio, actions });
  // 題字の背景：和歌の浦から城下を望む空撮
  const w = world.placeById.wakayama; ui.setLoading(0.84, '城下に人を呼んでいる'); await tick(); sites.update(w.x, w.z, true); veg.update(w.x, w.z, env.season); camera.position.set(w.x + 60, w.y + 30, w.z + 70); { let n = 0; while (terrain.update(camera.position, 40) > 0 && n++ < 600) if (n % 10 === 0) { ui.setLoading(0.86 + Math.min(0.12, n / 1500)); await tick(); } }
  G.cam = (x, y, z, a, b, c) => { G.free = true; camera.position.set(x, y, z); camera.lookAt(a, b, c); }; G.settle = () => { const p = camera.position; env.update(0.001, p, camera, 1, 'oku'); env.updateIBL(renderer, 0, true); veg.update(p.x, p.z, env.season); let n = 0, z = 0; while (z < 9 && n++ < 900) z = terrain.update(p, 50) > 0 ? 0 : z + 1; };
  G.view = (id, dist = 90, h = 35, ang = 0.6) => { const p = world.placeById[id]; sites.update(p.x, p.z, true); G.cam(p.x + Math.cos(ang) * dist, p.y + h, p.z + Math.sin(ang) * dist, p.x, p.y + 3, p.z); G.settle(); return { n: sites.active.size, tris: post.tris, calls: post.calls }; };
  const EXP = post.exp || 1.95, clock = new THREE.Clock(); let T = 0, ambT = 0, siteT = 0, uiT = 0, slow = 0, light = 0; const fps = [];
  const frame = () => {
    input.update(Math.min(0.1, G.lastDt || 0.016)); const raw = G.lastDt = clock.getDelta(), dt = Math.min(0.05, raw); T += dt; U.uTime.value = T; const p = player.pos; const paused = playing && block;
    if (playing && !paused && !G.free) { if (game.kago.riding) game.kago.ride(dt); else player.update(dt, props.carried); props.update(dt, player); npcs.update(dt, player, env); npcs.resolve(p, player.radius); game.update(dt); game.kago.update(dt); }
    else if (!playing && !G.free) { const a = T * 0.02 + 0.7; camera.position.set(w.x + Math.cos(a) * 105, w.y + 34, w.z + Math.sin(a) * 105); camera.lookAt(w.x, w.y + 9, w.z); props.update(dt, player); npcs.update(dt, { pos: new THREE.Vector3(w.x, w.y, w.z), vel: player.vel, radius: 0.3, yaw: 0 }, env); }
    if (playing && !G.free) { game.shops.update(dt); if (game.hold.on) game.hold.update(dt); post.exp = EXP * (1 + 0.75 * game.shops.eye); }
    const foc = playing && !G.free ? p : G.free ? camera.position : w; const pl = nearestPlace(foc.x, foc.z); env.update(paused ? 0.0001 : dt, foc, camera, G.timeScale ?? 1, (pl && (pl.place || pl).reg) || 'oku'); env.updateIBL(renderer, dt);
    siteT -= dt; if (siteT <= 0 && playing) { siteT = 0.1; sites.update(p.x, p.z); } turf.update(foc.x, foc.y ?? 0, foc.z); terrain.update(camera.position, 4); water.update(camera); veg.update(foc.x, foc.z, env.season);
    for (const m of roads.group.children) { const s = m.geometry.boundingSphere; m.visible = s.center.distanceTo(camera.position) < 2600 + s.radius; }
    fx.update(paused ? 0 : dt, camera, playing ? Object.assign({ yaw: player.yaw }, { x: p.x, y: p.y, z: p.z }) : w, player.lantern);
    ambT -= dt; if (ambT <= 0 && playing) { ambT = 0.3; HF.sample(p.x, p.z); const S = HF.S, W = env.weather; let fall = 0; for (const s of sites.active) for (const q of s.data.pois) if (q.kind === 'fall') fall = Math.max(fall, 1 - Math.hypot(q.x - p.x, q.z - p.z) / 90); let c = 1e9; for (const d of [20, 60]) for (let i = 0; i < 6; i++) if (HF.baseH(p.x + Math.cos(i) * d, p.z + Math.sin(i) * d) < 0) c = Math.min(c, d); audio.setAmbience({ wind: Math.min(1, 0.15 + p.y / 220), forest: HF.forestAt(p.x, p.z), river: Math.max(0, 1 - Math.max(0, S.riverD - S.riverW * 0.5) / 45), sea: c < 30 ? 1 : c < 80 ? 0.5 : 0, rain: W.rain, town: game.place && !env.isNight ? Math.min(1, game.place.s * 0.24) : 0, waterfall: fall, fire: 0, night: env.isNight ? 1 : 0, season: env.season, altitude01: Math.min(1, p.y / 230), indoor: game.shops.inside ? 1 : 0 }); }
    audio.setListener(camera.position.x, camera.position.y, camera.position.z, Math.sin(player.cy), Math.cos(player.cy)); audio.update(dt);
    uiT -= dt; if (uiT <= 0 && playing) { uiT = 0.05; ui.update(0.05, { x: p.x, z: p.z, yaw: Math.PI - player.cy, place: game.place, routeName: game.route?.name || '', clock: env.clockText(), date: env.dateText(), weather: env.weatherText(), stamina01: player.stamina, money: state.money, altReal: Math.max(0, p.y) / H_REAL_TO_GAME, targets: game.targets() }); }
    skyvis.update(foc.x, foc.z, env, dt); post.render(scene, camera, env, T); G.frames = (G.frames || 0) + 1;
    // 重ければ描く細かさを下げ、軽ければ上げる。下限でも重いときは画質を一段下げる
    if (playing && !paused && !G.keepQuality && raw < 0.5) { fps.push(raw); if (fps.length >= 60) { const m = fps.sort((a, b) => a - b)[fps.length >> 1]; fps.length = 0; const q = Q[quality];
      if (m > 0.038) { light = 0; if (res > q[4] + 0.01) { resMax = Math.max(q[4], res - 0.1); setRes(Math.max(q[4], res - (m > 0.055 ? 0.4 : 0.2))); } else if (m > 0.045 && ++slow >= 3 && quality !== 'low') { slow = 0; state.settings.quality = { ultra: 'high', high: 'medium' }[quality] || 'low'; settings(); ui.toast('動きが重いので画質を一段下げた（品書きで戻せる）'); } }
      else { slow = 0; if (m < 0.0215 && res < Math.min(resMax, renderer.getPixelRatio()) - 0.05 && ++light >= 4) { light = 0; setRes(Math.min(resMax, res + 0.2)); } } } }
    if (!G.halt) requestAnimationFrame(frame);
  };
  // 隠れたら書き留める（電話では、そのまま閉じられることが多い）
  const hide = () => { if (!playing) return; input.clear(); if (!game.busy) game.store(); }; document.addEventListener('visibilitychange', () => { const c = audio._ctx; mark(playing && !document.hidden); if (document.hidden) { hide(); if (c && c.suspend) c.suspend().catch(() => {}); } else { clock.getDelta(); if (c && c.resume) c.resume().catch(() => {}); } }); addEventListener('pagehide', () => { hide(); if (!G.halt) mark(false); });
  G.input = input; G.frame = frame; G.setRes = setRes; G.res = () => res; frame(); G.ready = true; ui.setLoading(1); ui.hideLoading(); ui.showTitle();
}
boot().catch((e) => { console.error(e); G.error = String((e && e.stack) || e); ui.setLoading(1, '始められなかった。この画面を撮って知らせてほしい。［' + String((e && e.message) || e).slice(0, 160) + '］'); });
