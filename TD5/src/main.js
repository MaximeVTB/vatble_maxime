import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sensors } from './sensors.js';
import { toLocal, fromLocal, bearingOf, cardinal } from './geo.js';
import * as sfx from './audio.js';

const $ = (id) => document.getElementById(id);
const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const ROUND_TIME = 120;     // s
const LOCK_BONUS_TIME = 10; // s added per lock
const BASE_TOL = 3;         // deg of aim tolerance at scale 1
const HOLD_TIME = 1.5;      // s inside tolerance to lock
const FIELD_RADIUS = 15;    // m: walk this close to a beacon for x3
const MAX_OFFSET = 20;      // m: how far the dish can be moved from you
const WALK_SPEED = 6;       // m/s in simulated mode
const SIM_ORIGIN = { lat: 48.8566, lon: 2.3522 };

/* ---------------- renderer & scene ---------------- */
const canvas = $('c');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
} catch (e) {
  document.body.innerHTML = '<p class="fatal">WebGL is not available in this browser.</p>';
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1220);
scene.fog = new THREE.Fog(0x0b1220, 90, 280);

const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 800);
camera.position.set(14, 11, 18);

scene.add(new THREE.HemisphereLight(0x9fc4ff, 0x1a1408, 1.0));
const sun = new THREE.DirectionalLight(0xfff2dd, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 1, far: 220 });
scene.add(sun, sun.target);

function makeLabel(text, color = '#e6edf6', width = 4) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, fog: false }));
  s.scale.set(width, width / 4, 1);
  s.renderOrder = 10;
  s.setText = (t, col = color) => {
    const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 64);
    g.fillStyle = 'rgba(8,14,26,.78)';
    g.beginPath(); g.roundRect(2, 8, 252, 48, 12); g.fill();
    g.fillStyle = col; g.font = '600 28px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(t, 128, 33);
    tex.needsUpdate = true;
  };
  s.setText(text);
  return s;
}

/* ---------------- world: ground, grid, landmarks ---------------- */
const ground = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), new THREE.MeshStandardMaterial({ color: 0x18261c, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
const grid = new THREE.GridHelper(800, 160, 0x3a5a7a, 0x22334a); // 5 m cells
grid.position.y = 0.01;
scene.add(grid);

let seed = 42;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const bldMat = new THREE.MeshStandardMaterial({ color: 0x2b3a4d, roughness: 0.8 });
for (let i = 0; i < 70; i++) {
  const a = rand() * Math.PI * 2, r = 40 + rand() * 200, w = 3 + rand() * 8, h = 3 + rand() * 20;
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * (0.6 + rand())), bldMat);
  b.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
  b.rotation.y = rand() * Math.PI;
  b.castShadow = b.receiveShadow = true;
  scene.add(b);
}
for (const [t, x, z] of [['N', 0, -160], ['E', 160, 0], ['S', 0, 160], ['W', -160, 0]]) {
  const p = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.6, 30, 8), new THREE.MeshStandardMaterial({ color: t === 'N' ? 0xd64545 : 0x7d8aa0 }));
  p.position.set(x, 15, z);
  p.castShadow = true;
  scene.add(p);
  const l = makeLabel(t, t === 'N' ? '#ff6b6b' : '#e6edf6', 16);
  l.position.set(x, 36, z);
  scene.add(l);
}

/* ---------------- player marker ---------------- */
const player = new THREE.Group();
scene.add(player);
const pin = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.6, 16), new THREE.MeshStandardMaterial({ color: 0x4cc9f0, emissive: 0x0a3a50 }));
pin.rotation.x = Math.PI;
pin.position.y = 0.8;
pin.castShadow = true;
player.add(pin);
const flat = (inner, outer, color, opacity) => {
  const m = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 96), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.03;
  return m;
};
const accRing = flat(0.95, 1, 0x4cc9f0, 0.55); // scaled to GPS accuracy
player.add(accRing);
for (const r of [10, 25, 50]) {
  player.add(flat(r - 0.08, r, 0x8aa4c8, 0.35));
  const l = makeLabel(`${r} m`, '#8a9bb2', 3);
  l.position.set(r * 0.707, 0.8, r * 0.707);
  player.add(l);
}
const northTick = new THREE.Mesh(new THREE.ConeGeometry(0.7, 2, 3), new THREE.MeshBasicMaterial({ color: 0xff6b6b }));
northTick.rotation.x = -Math.PI / 2;
northTick.position.set(0, 0.05, -11.5);
player.add(northTick);

/* ---------------- relay dish (the manipulated object) ---------------- */
const dish = new THREE.Group();
scene.add(dish);
const metal = new THREE.MeshStandardMaterial({ color: 0xaab4c0, metalness: 0.6, roughness: 0.35 });
const dishMat = new THREE.MeshStandardMaterial({ color: 0xeef2f6, metalness: 0.25, roughness: 0.4, side: THREE.DoubleSide });
const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.2, 0.6, 24), metal);
base.position.y = 0.3;
const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 2.2, 12), metal);
mast.position.y = 1.5;
const yawPivot = new THREE.Group();
yawPivot.position.y = 2.6;
const pitchPivot = new THREE.Group();
pitchPivot.rotation.order = 'YXZ';
yawPivot.add(pitchPivot);
const bowl = new THREE.Mesh(new THREE.SphereGeometry(1.6, 40, 12, 0, Math.PI * 2, 0, 0.6), dishMat);
bowl.rotation.x = Math.PI / 2; // cap opening faces -Z (the aim direction)
bowl.position.z = 1.45;
const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 6), metal);
arm.rotation.x = Math.PI / 2;
arm.position.z = -0.6;
const feed = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshStandardMaterial({ color: 0x4cc9f0, emissive: 0x2288aa }));
feed.position.z = -1.4;
pitchPivot.add(bowl, arm, feed);
dish.add(base, mast, yawPivot);
dish.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });

// Beam + tolerance cone live in world space so they don't inherit the dish scale.
const aimRig = new THREE.Group();
scene.add(aimRig);
const beamMat = new THREE.MeshBasicMaterial({ color: 0xff5a5f, transparent: true, opacity: 0.85 });
const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 8).translate(0, -0.5, 0).rotateX(Math.PI / 2), beamMat);
beam.scale.z = 180;
const coneMat = new THREE.MeshBasicMaterial({ color: 0xff5a5f, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false });
const cone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 32, 1, true).translate(0, -0.5, 0).rotateX(Math.PI / 2), coneMat);
aimRig.add(beam, cone);

/* ---------------- beacon (the target) ---------------- */
const beacon = new THREE.Group();
scene.add(beacon);
const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.7, 1, 12).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x8892a6, metalness: 0.5, roughness: 0.5 }));
tower.castShadow = true;
const orb = new THREE.Mesh(new THREE.SphereGeometry(1.2, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xffaa00, emissiveIntensity: 2 }));
const haloMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
const halo = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.08, 8, 48), haloMat);
const zone = flat(FIELD_RADIUS - 0.25, FIELD_RADIUS, 0xffd166, 0.5);
const beaconLabel = makeLabel('', '#ffd166', 12);
beacon.add(tower, orb, halo, zone, beaconLabel);
beacon.visible = false;

/* ---------------- state ---------------- */
const sensors = new Sensors();
const G = {
  started: false, over: false, sim: false, tilt: false, mode: 'rotate', selected: false,
  yaw: 0, pitch: 0.25, scale: 1, offset: new THREE.Vector3(3, 0, -2),
  score: 0, locks: 0, time: ROUND_TIME, hold: 0,
  origin: null, simLatLon: { ...SIM_ORIGIN }, playerPos: new THREE.Vector3(),
  beacon: { pos: new THREE.Vector3(), h: 10, lat: 0, lon: 0 },
  last: { err: 180, dist: 0, brg: 0, mult: 1, tol: BASE_TOL },
};
const simPos = () => G.sim || sensors.gpsFailed;
const currentFix = () => (simPos() ? { ...G.simLatLon, acc: 0 } : sensors.gps);

function spawnBeacon() {
  const brg = Math.random() * 360, d = 25 + Math.random() * 45;
  const x = G.playerPos.x + Math.sin(brg * DEG) * d, z = G.playerPos.z - Math.cos(brg * DEG) * d;
  G.beacon.pos.set(x, 0, z);
  G.beacon.h = 6 + Math.random() * 24;
  Object.assign(G.beacon, fromLocal(x, z, G.origin.lat, G.origin.lon));
  beacon.position.copy(G.beacon.pos);
  tower.scale.y = G.beacon.h;
  orb.position.y = halo.position.y = G.beacon.h;
  beaconLabel.position.y = G.beacon.h + 3.5;
  beacon.visible = true;
}

function lock(mult) {
  const pts = Math.round((100 / G.scale) * mult);
  G.score += pts; G.locks++; G.time += LOCK_BONUS_TIME; G.hold = 0;
  sfx.chime();
  navigator.vibrate?.(80);
  toast(`Locked · +${pts}${mult > 1 ? ' (field ×3)' : ''} · +${LOCK_BONUS_TIME}s`);
  spawnBeacon();
}

function gameOver() {
  G.over = true;
  sfx.fail();
  $('overText').textContent = `${G.score} points · ${G.locks} beacon${G.locks === 1 ? '' : 's'} locked`;
  $('over').hidden = false;
}

$('againBtn').onclick = () => {
  Object.assign(G, { over: false, score: 0, locks: 0, time: ROUND_TIME, hold: 0 });
  $('over').hidden = true;
  if (G.origin) spawnBeacon();
};

/* ---------------- input: orbit camera + direct manipulation ---------------- */
const pointers = new Map();
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hitV = new THREE.Vector3();
let drag = null, pinch = null, tap = null;

function pick(e, objects) {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return ray.intersectObjects(objects, true)[0];
}
const within = (o, root) => { for (; o; o = o.parent) if (o === root) return true; return false; };
const pair = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };

// Registered before OrbitControls so we can disable it when a gesture belongs to the dish.
canvas.addEventListener('pointerdown', (e) => {
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2 && G.mode === 'scale') {
    pinch = { d: pair(), s: G.scale }; drag = null; controls.enabled = false;
    return;
  }
  if (pointers.size > 1) return;
  tap = { x: e.clientX, y: e.clientY };
  const hit = pick(e, [dish]);
  if (!hit) return;
  G.selected = true;
  drag = { x: e.clientX, y: e.clientY, yaw: G.yaw, pitch: G.pitch, scale: G.scale };
  if (G.mode === 'move' && ray.ray.intersectPlane(groundPlane, hitV)) drag.grab = hitV.clone().sub(dish.position);
  if (G.mode === 'rotate' && G.tilt) toast('Tilt aim is on: point your phone, or turn it off to drag');
  controls.enabled = false;
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (p) { p.x = e.clientX; p.y = e.clientY; }
  if (pinch && pointers.size === 2) { G.scale = clamp((pinch.s * pair()) / pinch.d, 0.5, 3); return; }
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (G.mode === 'rotate' && !G.tilt) {
    G.yaw = drag.yaw - dx * 0.006;
    G.pitch = clamp(drag.pitch - dy * 0.006, -0.2, 1.45);
  } else if (G.mode === 'move' && drag.grab && (ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), ray.setFromCamera(ndc, camera), ray.ray.intersectPlane(groundPlane, hitV))) {
    G.offset.copy(hitV).sub(drag.grab).sub(G.playerPos).setY(0).clampLength(0, MAX_OFFSET);
  } else if (G.mode === 'scale') {
    G.scale = clamp(drag.scale * Math.exp(-dy * 0.006), 0.5, 3);
  }
});

function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (pointers.size === 0) {
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 6 && !drag) {
      const hit = pick(e, [beacon]);
      if (hit && beacon.visible) {
        const L = G.last;
        toast(`Beacon at ${G.beacon.lat.toFixed(5)}, ${G.beacon.lon.toFixed(5)} · ${L.dist.toFixed(0)} m · ${Math.round(L.brg)}° ${cardinal(L.brg)} · ${G.beacon.h.toFixed(0)} m high`);
      } else G.selected = false;
    }
    drag = null; tap = null;
    controls.enabled = true;
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (e) => {
  if (G.mode !== 'scale') return;
  e.preventDefault();
  e.stopImmediatePropagation(); // keep OrbitControls from zooming
  G.scale = clamp(G.scale * Math.exp(-e.deltaY * 0.001), 0.5, 3);
}, { passive: false });

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.48;
controls.minDistance = 4;
controls.maxDistance = 140;
controls.target.set(0, 2, 0);

const keys = new Set();
addEventListener('keydown', (e) => keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key));
addEventListener('keyup', (e) => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
addEventListener('blur', () => keys.clear());

/* ---------------- HUD wiring ---------------- */
let toastTimer;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

const MODE_HINT = {
  rotate: 'Rotate: drag the dish to aim it',
  move: `Move: drag the dish across the ground (max ${MAX_OFFSET} m from you)`,
  scale: 'Scale: drag up/down, pinch or scroll. Bigger = easier lock, fewer points',
};
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
  G.mode = b.dataset.mode;
  document.querySelectorAll('[data-mode]').forEach((o) => { o.classList.toggle('on', o === b); o.setAttribute('aria-checked', o === b); });
  controls.enableZoom = G.mode !== 'scale';
  sfx.blip();
  toast(MODE_HINT[G.mode]);
}));

function setTilt(on) {
  G.tilt = on;
  $('tiltBtn').setAttribute('aria-pressed', on);
}
$('tiltBtn').onclick = () => {
  if (!G.tilt && (G.sim || !sensors.ori)) return toast(G.sim ? 'Tilt aim needs live sensors: turn off Sim' : 'No orientation data from this device yet');
  setTilt(!G.tilt);
  sfx.blip();
  toast(G.tilt ? 'Tilt aim: point your phone at the beacon' : 'Tilt aim off');
};

$('muteBtn').onclick = () => {
  sfx.setMuted(!sfx.muted);
  $('muteBtn').textContent = sfx.muted ? 'Muted' : 'Sound on';
};

$('recalBtn').onclick = () => {
  sensors.recalibrate();
  haveQ = false;
  // Re-frame the camera behind you, looking toward the current beacon.
  const b = G.last.brg * DEG;
  camera.position.copy(controls.target).add(new THREE.Vector3(-Math.sin(b) * 18, 10, Math.cos(b) * 18));
  sfx.blip();
  toast('Recalibrated: compass resynced, view reset');
};

$('simChip').onclick = async () => {
  G.sim = !G.sim;
  if (G.sim) {
    if (sensors.gps) G.simLatLon = { lat: sensors.gps.lat, lon: sensors.gps.lon };
    setTilt(false);
  } else {
    await sensors.start(); // inside the tap, so iOS can show its permission prompt
    G.origin = null;       // re-anchor the world on your real position
    haveQ = false;
  }
  toast(G.sim ? 'Simulated: W A S D walk, arrow keys aim' : 'Live sensors');
};

function begin(sim) {
  sfx.unlock();
  G.sim = sim;
  G.started = true;
  $('start').hidden = true;
  $('hud').hidden = false;
  toast(sim ? 'Simulated: W A S D walk, arrow keys aim' : 'Waiting for GPS… tap Sim to play without it');
}
$('startSim').onclick = () => begin(true);
$('startSensors').onclick = async () => {
  const started = sensors.start(); // call synchronously in the gesture for iOS
  begin(false);
  await started;
  if (sensors.ori || sensors.oriStatus === 'waiting') setTimeout(() => sensors.ori && setTilt(true), 800);
};

function setChip(el, cls, text) {
  el.className = `chip ${cls}`;
  el.textContent = text;
}

function updateHud(phoneHeading, dishHeading) {
  const fix = currentFix(), L = G.last;
  if (G.sim) setChip($('gpsChip'), 'on', 'GPS sim');
  else if (sensors.gpsFailed) setChip($('gpsChip'), 'bad', `GPS ${sensors.gpsStatus} · sim pos`);
  else if (sensors.gps) setChip($('gpsChip'), sensors.gps.acc <= 20 ? 'ok' : 'warn', `GPS ±${Math.round(sensors.gps.acc)} m`);
  else setChip($('gpsChip'), 'warn', `GPS ${sensors.gpsStatus}`);
  const oriText = { compass: 'Compass', relative: 'Gyro (no north)', waiting: 'Gyro waiting', denied: 'Gyro denied', unsupported: 'No gyro', off: 'Gyro off' };
  if (G.sim) setChip($('oriChip'), 'off', 'Gyro off');
  else setChip($('oriChip'), { compass: 'ok', relative: 'warn', waiting: 'warn' }[sensors.oriStatus] || 'bad', oriText[sensors.oriStatus]);
  $('simChip').className = `chip ${G.sim ? 'on' : ''}`;

  const hd = phoneHeading ?? dishHeading;
  $('heading').textContent = `${phoneHeading != null ? 'Phone' : 'Dish'} heading ${Math.round(hd)}° ${cardinal(hd)}`;
  $('coords').textContent = fix ? `${fix.lat.toFixed(6)}, ${fix.lon.toFixed(6)}${fix.acc ? ` ±${Math.round(fix.acc)} m` : ''}` : 'Waiting for GPS fix…';

  $('score').textContent = G.score;
  const t = Math.max(0, Math.ceil(G.time));
  $('timer').textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  $('timer').classList.toggle('low', t <= 15);
  $('mult').textContent = L.mult > 1 ? 'In beacon field · ×3' : '';

  const ready = !!G.origin;
  $('errOut').textContent = ready ? `${L.err.toFixed(1)}°` : '—';
  $('errOut').style.color = ready && L.err < L.tol ? 'var(--ok)' : '';
  $('distOut').textContent = ready ? `${L.dist.toFixed(0)} m` : '—';
  $('brgOut').textContent = ready ? `${Math.round(L.brg)}° ${cardinal(L.brg)}` : '—';
  $('tolOut').textContent = `±${L.tol.toFixed(1)}° · ${Math.round(100 / G.scale)}`;
  $('lockFill').style.width = `${(G.hold / HOLD_TIME) * 100}%`;
  beaconLabel.setText(`${L.dist.toFixed(0)} m · Δ ${L.err.toFixed(1)}°`, L.err < L.tol ? '#5ee08a' : '#ffd166');
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

/* ---------------- frame loop ---------------- */
const clock = new THREE.Clock();
const tmpQ = new THREE.Quaternion(), smoothQ = new THREE.Quaternion(), wq = new THREE.Quaternion();
const v = new THREE.Vector3(), aim = new THREE.Vector3(), pivotW = new THREE.Vector3(), toB = new THREE.Vector3(), follow = new THREE.Vector3();
let haveQ = false, hudT = 0, tickT = 0;

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1), now = clock.elapsedTime;
  let phoneHeading = null;

  if (G.started) {
    // 1. Position: GPS (or simulated) -> local metres, smoothed against GPS jumps.
    const fix = currentFix();
    if (fix) {
      if (!G.origin) {
        G.origin = { lat: fix.lat, lon: fix.lon };
        G.simLatLon = { lat: fix.lat, lon: fix.lon };
        G.playerPos.set(0, 0, 0);
        spawnBeacon();
      }
      const p = toLocal(fix.lat, fix.lon, G.origin.lat, G.origin.lon);
      G.playerPos.lerp(v.set(p.x, 0, p.z), 1 - Math.exp(-dt * 4));
      accRing.scale.setScalar(Math.max(fix.acc, 1));
    }
    if (simPos() && G.origin) {
      const f = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0), r = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
      if (f || r) {
        camera.getWorldDirection(v).setY(0).normalize();
        const cur = toLocal(G.simLatLon.lat, G.simLatLon.lon, G.origin.lat, G.origin.lon);
        const step = WALK_SPEED * dt;
        G.simLatLon = fromLocal(cur.x + (v.x * f - v.z * r) * step, cur.z + (v.z * f + v.x * r) * step, G.origin.lat, G.origin.lon);
      }
    }

    // 2. Orientation: sensor quaternion, slerp-smoothed; drives the dish when Tilt aim is on.
    if (!G.sim && sensors.readQuat(tmpQ)) {
      if (!haveQ) { smoothQ.copy(tmpQ); haveQ = true; } else smoothQ.slerp(tmpQ, 1 - Math.exp(-dt * 10));
      aim.set(0, 0, -1).applyQuaternion(smoothQ);
      phoneHeading = bearingOf(aim.x, aim.z);
      if (G.tilt) {
        G.yaw = Math.atan2(-aim.x, -aim.z);
        G.pitch = clamp(Math.asin(clamp(aim.y, -1, 1)), -0.2, 1.45);
      }
    }
    if (!G.tilt) {
      G.yaw += ((keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0)) * dt * 0.8;
      G.pitch = clamp(G.pitch + ((keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0)) * dt * 0.6, -0.2, 1.45);
    }
  }

  // 3. Apply state to the 3D rig.
  player.position.copy(G.playerPos);
  dish.position.copy(G.playerPos).add(G.offset);
  dish.scale.setScalar(G.scale);
  yawPivot.rotation.y = G.yaw;
  pitchPivot.rotation.x = G.pitch;
  dish.updateMatrixWorld(true);
  pitchPivot.getWorldPosition(pivotW);
  pitchPivot.getWorldQuaternion(wq);
  aimRig.position.copy(pivotW);
  aimRig.quaternion.copy(wq);
  aim.set(0, 0, -1).applyQuaternion(wq);
  const tol = BASE_TOL * G.scale;
  const coneR = Math.tan(tol * DEG) * 40;
  cone.scale.set(coneR, coneR, 40);

  // 4. Game: aim error, field bonus, lock timer.
  const L = G.last;
  L.tol = tol;
  if (G.started && G.origin && !G.over) {
    toB.copy(G.beacon.pos).setY(G.beacon.h).sub(pivotW);
    L.err = aim.angleTo(toB) / DEG;
    const dx = G.beacon.pos.x - G.playerPos.x, dz = G.beacon.pos.z - G.playerPos.z;
    L.dist = Math.hypot(dx, dz);
    L.brg = bearingOf(dx, dz);
    L.mult = L.dist < FIELD_RADIUS ? 3 : 1;
    G.time -= dt;
    if (G.time <= 0) gameOver();
    else if (L.err < tol) {
      G.hold += dt;
      if (G.hold >= HOLD_TIME) lock(L.mult);
    } else G.hold = Math.max(0, G.hold - dt * 2);
    // Geiger-style ticks that speed up and rise in pitch as you close in.
    if (L.err < tol * 4 && now - tickT > clamp(L.err / tol, 0.25, 4) * 0.12) {
      tickT = now;
      sfx.tone(300 + clamp(1 - L.err / (tol * 4), 0, 1) * 900, 0.035, 'square', 0.035);
    }
  }

  // 5. Visual feedback: beam goes red -> green as you align; selected dish glows.
  const k = clamp(1 - (L.err - tol) / (tol * 4), 0, 1);
  beamMat.color.setHSL(k * 0.33, 0.9, 0.55);
  coneMat.color.copy(beamMat.color);
  coneMat.opacity = 0.08 + k * 0.15;
  dishMat.emissive.setHex(G.selected ? 0x1c3d5a : 0x000000);
  haloMat.color.setHex(L.err < tol ? 0x5ee08a : 0xffd166);
  halo.rotation.set(Math.PI / 2, 0, now);
  halo.scale.setScalar(1 + (G.hold / HOLD_TIME) * 0.6);
  orb.scale.setScalar(1 + Math.sin(now * 4) * 0.12);

  // Camera and sun follow the player, not the dish, so Move drags stay stable.
  follow.copy(G.playerPos).setY(2);
  camera.position.add(v.copy(follow).sub(controls.target));
  controls.target.copy(follow);
  sun.position.copy(G.playerPos).add(v.set(40, 60, 25));
  sun.target.position.copy(G.playerPos);

  controls.update();
  renderer.render(scene, camera);

  if (G.started && now - hudT > 0.1) {
    hudT = now;
    updateHud(phoneHeading, bearingOf(aim.x, aim.z));
  }
});
