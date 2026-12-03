import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const $ = id => document.getElementById(id);

// wait (briefly) for the web fonts so the canvas textures use them
try {
  await Promise.race([
    Promise.all([document.fonts.load('120px "Bowlby One"'), document.fonts.load('800 30px Nunito')]),
    new Promise(r => setTimeout(r, 2000)),
  ]);
} catch (e) { /* fall back to system fonts */ }

// ---------- Constants ----------
let HALF_X = 10, HALF_Z = 7; // set per map in setMap
const PLAYER_R = 0.4;
const BASE_SPEED = 5;
// Three arenas (the arena server rotates through them, one per round). Obstacle lists must match worker/src/index.js.
const MAPS = [
  // 1) galley kitchen: counter along the back wall, an island, a table, a row of bar stools by the back wall, the coffee machine in the corner
  { name: 'Office Kitchen', cartZ: 1.4, lanes: [1.4, -3.7], grates: [[-8.3, 3.2], [8.3, 0.8], [0.8, -3.8], [-6, 5.8]], vent: { x: 7.3, z: -4.2 }, obs: [
    { kind: 'table',   x: -7,   z: -6.2, w: 6,   d: 1.6, h: 0.9 },
    { kind: 'machine', x: 9.3,  z: -6.3, w: 1.4, d: 1.4, h: 1.8 },
    { kind: 'table',   x: -4.5, z: -1.2, w: 3.2, d: 1.6, h: 0.9 },
    { kind: 'table',   x: 5.5,  z: 3.4,  w: 3,   d: 1.6, h: 0.9 },
    { kind: 'stool',   x: 0,    z: -6.5, w: 1,   d: 1,   h: 0.55, c: 0xd2553f },
    { kind: 'stool',   x: 1.3,  z: -6.5, w: 1,   d: 1,   h: 0.55, c: 0xe8b33a },
    { kind: 'stool',   x: 2.6,  z: -6.5, w: 1,   d: 1,   h: 0.55, c: 0x3a9ab5 } ] },
  // 2) boardroom (the big one, 26 x 17): two long tables hug the side walls, two more flank a wide central aisle
  { name: 'Christmas Party', hx: 13, hz: 8.5, cartZ: -4.6, lanes: [-4.6, 4.2], grates: [[-10.8, -0.4], [10.8, 0.4], [0, -7.2], [0, 7.2]], vent: { x: -7.5, z: -2.4 }, obs: [ // a frozen pond in the middle (slippery), a big tree on it, market stalls along the walls
    { kind: 'bigtree', x: 3.4, z: 0, w: 2.4, d: 2.4, h: 3.8 },
    { kind: 'stall', x: -12.05, z: 2, w: 1.9, d: 3.4, h: 2.6, rot: true, sign: 'GLÖGG' },
    { kind: 'stall', x: 12.05, z: -2, w: 1.9, d: 3.4, h: 2.6, rot: true, flip: true, sign: 'PEPPARKAKOR' },
    { kind: 'stall', x: 6.2, z: -7.55, w: 3.4, d: 1.9, h: 2.6, sign: 'JULMUST' },
    { kind: 'stall', x: 6.4, z: 7.55, w: 3.4, d: 1.9, h: 2.6, flip: true, sign: 'LUSSEKATTER' },
    { kind: 'sleigh', x: -5, z: -7.75, w: 3.2, d: 1.5, h: 1.3 },
    { kind: 'gifts', x: -6.2, z: 7.7, w: 2.2, d: 1.6, h: 1.2 },
    { kind: 'tree', x: -12.2, z: -7.7, w: 1.6, d: 1.6, h: 2.6 },
    { kind: 'tree', x: -12.2, z: 7.7,  w: 1.6, d: 1.6, h: 2.6 },
    { kind: 'tree', x: 12.2,  z: 7.7,  w: 1.6, d: 1.6, h: 2.6 },
    { kind: 'tree', x: 12.2,  z: -7.7, w: 1.6, d: 1.6, h: 2.6 } ] },
  { name: 'Rooftop Terrace', cartZ: 1.2, lanes: [1.2, 5.1], grates: [[-6.8, -5], [-3.2, 5.3], [7, -5.2], [2.2, -4.6]], vent: { x: 7.9, z: -3.3 },
    deck: { x0: 3.85, x1: 10, z0: -7, z1: -3.15, h: 0.9, ramp: { x0: 6.0, x1: 10, z1: 0 } }, obs: [
    { kind: 'ledge',   x: 4.0,   z: -5.075, w: 0.3,  d: 3.85, h: 0.3, low: true },
    { kind: 'ledge',   x: 4.995, z: -3.0,   w: 1.69, d: 0.3,  h: 0.3, low: true },
    { kind: 'ledge',   x: 6.0,   z: -1.575, w: 0.3,  d: 3.15, h: 0.3, low: true },
    { kind: 'grill',   x: 9.1,   z: -6.4,   w: 1.8,  d: 1.2,  h: 1.1 },
    { kind: 'planter', x: -4.5,  z: -3.0,   w: 3.6,  d: 1,    h: 0.8 },
    { kind: 'planter', x: 4.5,   z: 3.3,    w: 3.6,  d: 1,    h: 0.8 },
    { kind: 'planter', x: -9.5,  z: 0.5,    w: 1,    d: 3.6,  h: 0.8, rot: true },
    { kind: 'patio',   x: -9.15, z: -6.15,  w: 1.7,  d: 1.7,  h: 0.8 },
    { kind: 'bench',   x: 8.4,   z: 6.55,   w: 3.2,  d: 0.9,  h: 0.5 },
    { kind: 'bench',   x: -8.4,  z: 6.55,   w: 3.2,  d: 0.9,  h: 0.5 } ] },
];
for (const m of MAPS) { m.obs.hx = m.hx || 10; m.obs.hz = m.hz || 7; } // room half-sizes travel with the obstacle list (shared nav code reads them)
const OBSTACLES = []; // the active map's obstacles (+ the cleaning cart while it is out)
// terrain: a raised deck plus a ramp (rooftop). Gameplay stays 2D; height is for looks, the low ledges are what you dash over.
let DECK = null;
function heightAt(x, z) {
  const d = DECK; if (!d) return 0;
  if (x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1) return d.h;
  const r = d.ramp; if (x >= r.x0 && x <= r.x1 && z > d.z1 && z <= r.z1) return d.h * (r.z1 - z) / (r.z1 - d.z1);
  return 0;
}
// light + sky colours per map
const THEMES = [
  { bg: 0x140b08, hemi: [0xffe9c8, 0x5a3a2a, 0.35], key: [0xfff0d8, 1.0], neon: 0xff3d9a, wl: [0xffa24a, 30, 7, 2.4, -5.5] },
  { bg: 0x0a1226, hemi: [0xaec4ff, 0x34456e, 1.05], key: [0xd6e2ff, 1.15], neon: 0xff3d4a, wl: [0xffb060, 30, -7, 2.4, -5.5] },
  { bg: 0x070b1c, hemi: [0xb9c8ff, 0x2c3358, 0.9],  key: [0xb9c8ff, 1.25], neon: 0xff3d9a, wl: [0xffc27a, 50, 0, 3.2, -4.2] },
];
const TYPES = {
  bun:      { r: 0.62, speed: 1.0, name: 'Cinnamon bun' },
  wiener:   { r: 0.5,  speed: 1.2, name: 'Danish pastry' },
  kladd:    { r: 0.8,  speed: 0.8, name: 'Sticky chocolate cake' },
  princess: { r: 0.85, speed: 0.72, name: 'Princess cake' },
  boss:     { r: 1.5,  speed: 0.62, name: 'Giant princess cake' },
  megabun:  { r: 1.4,  speed: 0.8,  name: 'Mega cinnamon bun' },
  semla:    { r: 0.55, speed: 1.05, name: 'Semla' },
};
const TAUNTS = [
  'Nobody took me…', 'Just one little bite?', "Don't be polite. Claim me.",
  "I've been here since 9:00.", "Everyone's too polite to take me.",
  'Your colleagues all walked past me. Why?', "I'm still warm. Mostly.", 'It was always going to be you.',
];

// ---------- Renderer / post-processing ----------
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.8;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x140b08);
scene.fog = new THREE.Fog(0x140b08, 28, 48);
const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 100);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 }));
composer.setPixelRatio(Math.min(devicePixelRatio, 2));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.4, 0.5, 1.15);
composer.addPass(bloom);
composer.addPass(new OutputPass());

let camKScale = 1, hemi = null, mapIdx = -1, themeSmall = false;
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  // portrait screens: pull back only a little and widen the lens instead, so the room stays inside the fog
  const want = Math.max(1, 1.5 / camera.aspect);
  camKScale = Math.min(want, 1.9);
  camera.fov = Math.min(72, 46 * want / camKScale);
  const far = Math.max(1, camKScale);
  scene.fog.near = 28 * far; scene.fog.far = 48 * far;
  const small = Math.min(innerWidth, innerHeight) < 620 || matchMedia('(pointer: coarse)').matches;
  renderer.toneMappingExposure = small ? 1.05 : 0.8;
  themeSmall = small; if (hemi && mapIdx >= 0) applyTheme();
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

// ---------- Helpers ----------
const M = (color, rough = 0.6, metal = 0, env = 0.35) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, envMapIntensity: env });
function glow(hex, boost = 2) { const c = new THREE.Color(hex); c.multiplyScalar(boost); return new THREE.MeshBasicMaterial({ color: c, toneMapped: false }); }
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const rnd = (a, b) => a + Math.random() * (b - a);
// gameplay randomness (spawn spots, which pastry/pickup comes next): seeded in the daily challenge so everyone plays the same day
const mulberry32 = a => () => { a = (a + 0x6D2B79F5) >>> 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
let gRng = Math.random;
const grnd = (a, b) => a + gRng() * (b - a);
const dailyDay = Math.floor(Date.now() / 86400000), dailyDate = new Date(dailyDay * 86400000).toISOString().slice(0, 10), dailySeed = dailyDay * 31 + 7;
let daily = false;
const menuMap = () => daily ? dailyDay % MAPS.length : soloMap;
const clamp01 = x => Math.max(0, Math.min(1, x));
const easeOutBack = x => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
function shadowify(o) { o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; }

// ---------- Lighting ----------
hemi = new THREE.HemisphereLight(0xffe9c8, 0x5a3a2a, 0.35); scene.add(hemi); resize();
const key = new THREE.DirectionalLight(0xfff0d8, 1.0);
key.position.set(7, 15, 9);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -15; key.shadow.camera.right = 15; key.shadow.camera.top = 11; key.shadow.camera.bottom = -11;
key.shadow.bias = -0.0003; key.shadow.normalBias = 0.03; key.shadow.radius = 3;
scene.add(key);

// the spotlight on the Unclaimed pastry
const spot = new THREE.SpotLight(0xffe2b4, 160, 16, 0.36, 0.75, 2);
spot.position.set(0, 9, 0.01); spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0004;
scene.add(spot);
const beam = new THREE.Mesh(
  new THREE.ConeGeometry(2.4, 9, 48, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
);
beam.position.y = 4.5; scene.add(beam);

const neonLight = new THREE.PointLight(0xff3d9a, 55, 16, 2);
neonLight.position.set(0, 2.6, -HALF_Z + 1.4); scene.add(neonLight);
const windowLight = new THREE.PointLight(0xffa24a, 30, 14, 2);
windowLight.position.set(7, 2.4, -HALF_Z + 1.5); scene.add(windowLight);

// floating dust in the spotlight
const MOTES = 90, motePos = new Float32Array(MOTES * 3);
for (let i = 0; i < MOTES; i++) {
  const a = rnd(0, Math.PI * 2), r = Math.sqrt(Math.random()) * 2.2;
  motePos[i * 3] = Math.cos(a) * r; motePos[i * 3 + 1] = rnd(0, 8); motePos[i * 3 + 2] = Math.sin(a) * r;
}
const moteGeo = new THREE.BufferGeometry(); moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({ color: 0xffe2b0, size: 0.06, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }));
scene.add(motes);

// ---------- Room ----------
const fontDisplay = '"Bowlby One", Impact, "Arial Black", sans-serif';
const WALL_H = 3.6;
function tiled(tex, rx, ry) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(rx, ry); return tex; }
// shared shell: floor, base slab, back wall, low side walls. opts: floor texture, slab/wall colours, wall texture
function shell(g, o) {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF_X * 2, HALF_Z * 2), new THREE.MeshStandardMaterial({ map: o.floor, roughness: o.rough ?? 0.4, envMapIntensity: 0.25 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  const slab = new THREE.Mesh(new THREE.BoxGeometry(HALF_X * 2 + 1.2, 0.6, HALF_Z * 2 + 1.2), M(o.slab, 0.8)); slab.position.y = -0.31; g.add(slab);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(HALF_X * 2 + 1.2, WALL_H), new THREE.MeshStandardMaterial({ map: o.wall, roughness: 0.9, envMapIntensity: 0.2 }));
  back.position.set(0, WALL_H / 2, -HALF_Z); back.receiveShadow = true; g.add(back);
  const sideMat = M(o.side, 0.7);
  for (const [x, z, w, d, h] of [[-HALF_X - 0.3, 0, 0.6, HALF_Z * 2 + 1.2, o.sideH ?? 1.4], [HALF_X + 0.3, 0, 0.6, HALF_Z * 2 + 1.2, o.sideH ?? 1.4], [0, HALF_Z + 0.3, HALF_X * 2 + 1.2, 0.6, 0.55]]) {
    const m = shadowify(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, 0.05), sideMat)); m.position.set(x, h / 2, z); g.add(m);
  }
}
function buildKitchen(g) {
const floorTex = canvasTex(512, 512, (g, w, h) => {
  const cols = ['#efe3c8', '#86ad9d'];
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { g.fillStyle = cols[(x + y) % 2]; g.fillRect(x * 256, y * 256, 256, 256); }
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(40,25,10,${Math.random() * 0.06})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  g.strokeStyle = 'rgba(70,55,40,.28)'; g.lineWidth = 3; g.strokeRect(0, 0, w, h);
  g.beginPath(); g.moveTo(256, 0); g.lineTo(256, h); g.moveTo(0, 256); g.lineTo(w, 256); g.stroke();
});
floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(HALF_X, HALF_Z);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF_X * 2, HALF_Z * 2), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.38, envMapIntensity: 0.25 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
const slab = new THREE.Mesh(new THREE.BoxGeometry(HALF_X * 2 + 1.2, 0.6, HALF_Z * 2 + 1.2), M(0x3a2418, 0.8));
slab.position.y = -0.31; g.add(slab);

// back wall: wallpaper + wainscot
const wallTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#f0e1c2'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#e3cfa6'; for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 32, h);
  for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(60,40,20,${Math.random() * 0.05})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
});
wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping; wallTex.repeat.set(HALF_X * 2 / 4, 1);
const backWall = new THREE.Mesh(new THREE.PlaneGeometry(HALF_X * 2 + 1.2, WALL_H), new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9, envMapIntensity: 0.2 }));
backWall.position.set(0, WALL_H / 2, -HALF_Z); backWall.receiveShadow = true; g.add(backWall);
const wainscot = shadowify(new THREE.Mesh(new RoundedBoxGeometry(HALF_X * 2 + 1.2, 1.1, 0.3, 3, 0.05), M(0x6e4527, 0.7)));
wainscot.position.set(0, 0.55, -HALF_Z + 0.1); g.add(wainscot);
const rail = new THREE.Mesh(new RoundedBoxGeometry(HALF_X * 2 + 1.2, 0.1, 0.38, 3, 0.04), M(0xc89a62, 0.5));
rail.position.set(0, 1.12, -HALF_Z + 0.1); g.add(rail);
// side walls (low) + front wall
const sideMat = M(0x6e4527, 0.7);
for (const [x, z, w, d, h] of [[-HALF_X - 0.3, 0, 0.6, HALF_Z * 2 + 1.2, 1.4], [HALF_X + 0.3, 0, 0.6, HALF_Z * 2 + 1.2, 1.4], [0, HALF_Z + 0.3, HALF_X * 2 + 1.2, 0.6, 0.55]]) {
  const m = shadowify(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, 0.05), sideMat)); m.position.set(x, h / 2, z); g.add(m);
}

// window (dusk)
const win = new THREE.Group(); win.position.set(7.4, 2.1, -HALF_Z + 0.08);
win.add(new THREE.Mesh(new RoundedBoxGeometry(2.4, 1.9, 0.14, 3, 0.05), M(0xf4ead4, 0.5)));
const pane = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.6), new THREE.MeshBasicMaterial({ map: canvasTex(64, 128, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ff8a4a'); gr.addColorStop(0.55, '#ffc27a'); gr.addColorStop(1, '#ffe7b0'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }), toneMapped: false }));
pane.position.z = 0.08; pane.material.color.setRGB(1.3, 1.3, 1.3); win.add(pane);
for (const [w, h, x, y] of [[0.06, 1.6, 0, 0], [2.1, 0.06, 0, 0]]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), M(0xf4ead4, 0.5)); bar.position.set(x, y, 0.1); win.add(bar); }
g.add(win);

// poster: the office rule
const poster = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.2), new THREE.MeshStandardMaterial({
  map: canvasTex(340, 440, (g, w, h) => {
    g.fillStyle = '#fff6df'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#c0283a'; g.lineWidth = 10; g.strokeRect(14, 14, w - 28, h - 28);
    g.fillStyle = '#c0283a'; g.textAlign = 'center'; g.font = `34px ${fontDisplay}`; g.fillText('OFFICE', w / 2, 82); g.fillText('RULE #1', w / 2, 124);
    g.fillStyle = '#2a1610'; g.font = `900 38px Nunito, Arial`; g.fillText('Never take', w / 2, 210); g.fillText('the last one.', w / 2, 256);
    g.fillStyle = '#7a5a40'; g.font = `800 20px Nunito, Arial`; g.fillText('(Everyone is watching.)', w / 2, 330);
    g.font = '60px serif'; g.fillText('🥐', w / 2, 400);
  }), roughness: 0.9 }));
poster.position.set(-7.4, 2.15, -HALF_Z + 0.06); poster.rotation.z = 0.03; g.add(poster);

}

let snowPts = null, snowVel = null;
const ICE = { x: 4.6, z: 2.9 }; // half-size of the frozen pond around the platter (0,0)
const onIce = (x, z) => mapIdx === 1 && Math.abs(x) < ICE.x && Math.abs(z) < ICE.z;
let iceHinted = false;
function buildConference(g) { // Christmas Party: a snowy yard at night, lit by fairy lights
  const snow = tiled(canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = '#8fa3c4'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { c.fillStyle = Math.random() < 0.5 ? `rgba(235,242,255,${Math.random() * 0.35})` : `rgba(60,80,120,${Math.random() * 0.22})`; c.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 2, 2); }
    for (let i = 0; i < 90; i++) { c.fillStyle = '#fff'; c.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
  }), HALF_X, HALF_Z);
  const hedge = tiled(canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#16372a'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { c.fillStyle = Math.random() < 0.5 ? 'rgba(10,40,26,.55)' : 'rgba(46,120,70,.4)'; c.beginPath(); c.arc(Math.random() * w, Math.random() * h, 3 + Math.random() * 9, 0, 7); c.fill(); }
    for (let i = 0; i < 500; i++) { c.fillStyle = `rgba(255,255,255,${0.35 + Math.random() * 0.5})`; c.fillRect(Math.random() * w, Math.random() * h * (0.5 + Math.random()), 2 + Math.random() * 3, 2 + Math.random() * 2); }
  }), HALF_X * 2 / 4, 1);
  shell(g, { floor: snow, wall: hedge, slab: 0x5f7298, side: 0xdfe8f7, rough: 0.95, sideH: 0.9 });
  // a row of big spruces behind the hedge
  for (let i = 0, x = -HALF_X + 0.5; x < HALF_X; i++, x += 3.3) {
    const t = buildObstacle({ kind: 'tree', x: 0, z: 0, w: 1, d: 1, h: 2.6, s: 1 }); const k = 1.15 + (i % 3) * 0.15, tall = 2.5 + (i % 3) * 0.35; // narrow and tall so they peek over the hedge
    t.position.set(x, 0, -HALF_Z - 0.5 - 0.85 * k - (i % 2) * 0.3); t.scale.set(k, tall, k); g.add(t);
  }
  // fairy-light garland along the hedge, a wreath, presents and a snowman
  const pts = [], N = 60, swags = 6;
  for (let i = 0; i <= N; i++) { const u = i / N; pts.push(new THREE.Vector3(-HALF_X + u * HALF_X * 2, 3.0 - 0.4 * Math.abs(Math.sin(u * swags * Math.PI)), -HALF_Z + 0.22)); }
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 240, 0.05, 6), M(0x1a1a1a, 0.9)));
  pts.forEach((p, i) => { if (i % 2 === 0) g.add(bulb(p.x, p.y - 0.1, p.z + 0.08, i / 2, 0.085)); });
  for (let k = 0; k <= swags; k++) { const p = pts[Math.round(k / swags * N)]; const bow = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.1), M(0xe0283c, 0.5)); bow.position.set(p.x, p.y, p.z + 0.12); g.add(bow); }
  const wreath = new THREE.Group(); wreath.position.set(0.3, 1.9, -HALF_Z + 0.2);
  wreath.add(new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.13, 10, 32), M(0x1f7a3a, 0.9)));
  for (let j = 0; j < 8; j++) { const a = j / 8 * 6.283; wreath.add(bulb(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.12, j, 0.06)); }
  const wb2 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.26, 0.08), M(0xe0283c, 0.5)); wb2.position.set(0, -0.5, 0.1); wreath.add(wb2); g.add(wreath);
  [[-HALF_X + 2.2, 0.42, 0xe0283c, 0xffd24a], [-HALF_X + 2.9, 0.3, 0x2a9448, 0xff3d9a], [HALF_X - 2.4, 0.4, 0x3b82ff, 0xffd24a], [3.4, 0.34, 0xffd24a, 0xe0283c]].forEach(([x, s, c1, c2]) => {
    const pr = new THREE.Group(); pr.position.set(x, 0, -HALF_Z + 0.32);
    const box = new THREE.Mesh(new THREE.BoxGeometry(s * 1.4, s, s * 1.2), M(c1, 0.5)); box.position.y = s / 2;
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(s * 0.2, s * 1.02, s * 1.24), M(c2, 0.4)); r1.position.y = s / 2;
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(s * 1.44, s * 1.02, s * 0.2), M(c2, 0.4)); r2.position.y = s / 2;
    pr.add(box, r1, r2); g.add(shadowify(pr)); });
  const sm = new THREE.Group(); sm.position.set(-HALF_X + 4.2, 0, -HALF_Z + 0.55); const white = M(0xf8fbff, 0.9);
  for (const [r, y] of [[0.42, 0.4], [0.31, 0.95], [0.22, 1.36]]) { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), white); b.position.y = y; sm.add(b); }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.28, 8), M(0xff7a1a, 0.6)); nose.rotation.x = Math.PI / 2; nose.position.set(0, 1.36, 0.28); sm.add(nose);
  for (const ex of [-0.08, 0.08]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), M(0x111111)); e.position.set(ex, 1.42, 0.2); sm.add(e); }
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.06, 8, 16), M(0xe0283c, 0.7)); scarf.rotation.x = Math.PI / 2; scarf.position.y = 1.15; sm.add(scarf);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.26, 14), M(0x1a1a22, 0.6)); hat.position.y = 1.7; sm.add(hat); g.add(shadowify(sm));
  // snow drifts along the banks
  for (let i = 0; i < 18; i++) {
    const d = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), M(0xf4f8ff, 0.95)); const u = (i * 0.618) % 1;
    d.scale.set(0.9 + (i % 3) * 0.35, 0.16 + (i % 2) * 0.06, 0.45 + (i % 4) * 0.12);
    d.position.set(-HALF_X + 0.8 + u * (HALF_X * 2 - 1.6), 0, i % 3 === 0 ? HALF_Z - 0.35 : -HALF_Z + 0.3 + (i % 2) * 0.2); g.add(d);
  }
  // the frozen pond (slippery, see movePlayer): glossy ice with a wooden curb
  const ice = new THREE.Mesh(new THREE.PlaneGeometry(ICE.x * 2, ICE.z * 2), new THREE.MeshStandardMaterial({ color: 0xcdeaff, roughness: 0.05, metalness: 0.2, envMapIntensity: 1.2, emissive: 0x2a5a8a, emissiveIntensity: 0.35, map: canvasTex(512, 320, (c, w, h) => {
    c.fillStyle = '#d6efff'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 2;
    for (let i = 0; i < 34; i++) { c.beginPath(); const x = Math.random() * w, y = Math.random() * h; c.moveTo(x, y); c.quadraticCurveTo(x + (Math.random() - 0.5) * 220, y + (Math.random() - 0.5) * 60, x + (Math.random() - 0.5) * 300, y + (Math.random() - 0.5) * 90); c.stroke(); }
    c.strokeStyle = 'rgba(80,130,190,.35)'; c.lineWidth = 3; c.beginPath(); c.ellipse(w / 2, h / 2, w * 0.38, h * 0.36, 0, 0, 7); c.stroke(); c.beginPath(); c.moveTo(w / 2, 6); c.lineTo(w / 2, h - 6); c.stroke(); c.beginPath(); c.arc(w / 2, h / 2, 40, 0, 7); c.stroke();
  }) }));
  ice.rotation.x = -Math.PI / 2; ice.position.y = 0.02; ice.receiveShadow = true; g.add(ice);
  const curb = M(0x8a5a3a, 0.7);
  for (const [x, z, w, d] of [[0, -ICE.z, ICE.x * 2 + 0.3, 0.22], [0, ICE.z, ICE.x * 2 + 0.3, 0.22], [-ICE.x, 0, 0.22, ICE.z * 2], [ICE.x, 0, 0.22, ICE.z * 2]]) { const c = new THREE.Mesh(new RoundedBoxGeometry(w, 0.14, d, 2, 0.04), curb); c.position.set(x, 0.07, z); g.add(c); }
  // lamp posts along the side banks, each with a warm pool of light on the snow
  for (const [x, z] of [[-HALF_X + 0.15, -4.8], [HALF_X - 0.15, 4.8], [-HALF_X + 0.15, 5.2], [HALF_X - 0.15, -5.2]]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.4, 8), M(0x1a1a22, 0.5, 0.5)); post.position.set(x, 1.2, z); g.add(post);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc27a).multiplyScalar(2.4), toneMapped: false })); lamp.position.set(x, 2.45, z); g.add(lamp);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(2.6, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc27a).multiplyScalar(0.9), transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); pool.rotation.x = -Math.PI / 2; pool.position.set(x * 0.88, 0.04, z); g.add(pool);
  }
  // falling snow
  const n = 900, pos = new Float32Array(n * 3); snowVel = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { pos[i * 3] = rnd(-HALF_X - 2, HALF_X + 2); pos[i * 3 + 1] = rnd(0, 10); pos[i * 3 + 2] = rnd(-HALF_Z - 2, HALF_Z + 2); snowVel[i * 2] = rnd(0.7, 1.7); snowVel[i * 2 + 1] = rnd(0, 6.28); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  snowPts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.13, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false })); snowPts.frustumCulled = false; g.add(snowPts);
}
function updateSnow(dt) {
  if (!snowPts) return; const p = snowPts.geometry.attributes.position.array;
  for (let i = 0; i < p.length / 3; i++) {
    p[i * 3 + 1] -= snowVel[i * 2] * dt; p[i * 3] += Math.sin(time * 0.8 + snowVel[i * 2 + 1]) * 0.35 * dt; p[i * 3 + 2] += Math.cos(time * 0.6 + snowVel[i * 2 + 1]) * 0.2 * dt;
    if (p[i * 3 + 1] < 0) { p[i * 3 + 1] = 10; p[i * 3] = rnd(-HALF_X - 2, HALF_X + 2); p[i * 3 + 2] = rnd(-HALF_Z - 2, HALF_Z + 2); }
  }
  snowPts.geometry.attributes.position.needsUpdate = true;
}

function buildRooftop(g) {
  const deck = tiled(canvasTex(512, 512, (c, w, h) => {
    const rows = 8; for (let r = 0; r < rows; r++) { const l = 38 + Math.random() * 8; c.fillStyle = `hsl(28, 32%, ${l}%)`; c.fillRect(0, r * (h / rows), w, h / rows - 3); for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(30,15,5,${Math.random() * 0.12})`; c.fillRect(Math.random() * w, r * (h / rows) + Math.random() * (h / rows), rnd(8, 40), 1.5); } c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(0, r * (h / rows) + h / rows - 3, w, 3); c.fillRect((r * 173) % w, r * (h / rows), 3, h / rows); }
  }), HALF_X, HALF_Z);
  const brick = tiled(canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#2a2d44'; c.fillRect(0, 0, w, h); for (let r = 0; r < 8; r++) for (let x = -1; x < 5; x++) { c.fillStyle = `hsl(235, 18%, ${20 + Math.random() * 8}%)`; c.fillRect(x * 64 + (r % 2) * 32 + 2, r * 32 + 2, 60, 28); }
  }), HALF_X * 2 / 4, 1);
  shell(g, { floor: deck, wall: brick, slab: 0x1c2030, side: 0x4b4f6e, rough: 0.8, sideH: 1.1 });
  const cap = new THREE.Mesh(new RoundedBoxGeometry(HALF_X * 2 + 1.4, 0.12, 0.5, 3, 0.04), M(0x7d83a8, 0.6)); cap.position.set(0, 1.15, -HALF_Z + 0.05); g.add(cap);
  // night sky + skyline behind the roof
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(70, 26), new THREE.MeshBasicMaterial({ toneMapped: false, fog: false, map: canvasTex(1024, 380, (c, w, h) => {
    const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#050816'); gr.addColorStop(0.7, '#1a2154'); gr.addColorStop(1, '#4b2f6b'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 220; i++) { c.fillStyle = `rgba(255,255,255,${0.2 + Math.random() * 0.7})`; c.fillRect(Math.random() * w, Math.random() * h * 0.6, 2, 2); }
    c.fillStyle = '#fff6d8'; c.beginPath(); c.arc(790, 70, 30, 0, 7); c.fill(); c.fillStyle = '#e6dcb0'; c.beginPath(); c.arc(780, 62, 7, 0, 7); c.arc(802, 84, 5, 0, 7); c.fill();
    for (let x = 0; x < w;) { const bw = rnd(40, 110), bh = rnd(70, 220); c.fillStyle = '#0b0e22'; c.fillRect(x, h - bh, bw, bh); for (let wy = h - bh + 10; wy < h - 10; wy += 16) for (let wx = x + 7; wx < x + bw - 10; wx += 14) if (Math.random() < 0.35) { c.fillStyle = Math.random() < 0.8 ? '#ffd27a' : '#8fd6ff'; c.fillRect(wx, wy, 6, 8); } x += bw + rnd(2, 14); }
  }) })); sky.position.set(0, 9.5, -HALF_Z - 9); g.add(sky);
  // string lights on two posts
  const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc870).multiplyScalar(2.6), toneMapped: false });
  for (const sx of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.4, 10), M(0x2a2c3a, 0.5)); post.position.set(sx * 9.6, 1.7, -HALF_Z + 1.6); g.add(post); }
  const N = 22, bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), bulbMat, N * 2); const dm = new THREE.Object3D(); let bi = 0;
  const wirePts = [];
  for (const zOff of [1.6, 3.4]) for (let i = 0; i < N; i++) { const u = i / (N - 1), x = -9.6 + u * 19.2, y = 3.35 - Math.sin(u * Math.PI) * 0.55 - zOff * 0.02; dm.position.set(x, y, -HALF_Z + zOff); dm.updateMatrix(); bulbs.setMatrixAt(bi++, dm.matrix); if (zOff === 1.6) wirePts.push(new THREE.Vector3(x, y + 0.05, -HALF_Z + zOff)); }
  g.add(bulbs); g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wirePts), 60, 0.012, 4), M(0x15161e, 0.8)));
  // sun deck + ramp
  const dk = MAPS[2].deck, dw = dk.x1 - dk.x0, dd = dk.z1 - dk.z0, trim = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd27a).multiplyScalar(1.6), toneMapped: false });
  const deckBox = shadowify(new THREE.Mesh(new THREE.BoxGeometry(dw, dk.h, dd), M(0x5b4a6b, 0.7))); deckBox.position.set(dk.x0 + dw / 2, dk.h / 2, dk.z0 + dd / 2); g.add(deckBox);
  const topFloor = new THREE.Mesh(new THREE.BoxGeometry(dw, 0.04, dd), M(0xa57d52, 0.55)); topFloor.position.set(dk.x0 + dw / 2, dk.h + 0.02, dk.z0 + dd / 2); topFloor.receiveShadow = true; g.add(topFloor);
  for (const [x, z, w, d] of [[dk.x0 + 0.075, dk.z0 + dd / 2, 0.15, dd], [(dk.x0 + dk.ramp.x0) / 2, dk.z1 - 0.075, dk.ramp.x0 - dk.x0, 0.15]]) { const tr = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), trim); tr.position.set(x, dk.h + 0.07, z); g.add(tr); }
  const rl = dk.ramp.z1 - dk.z1, rwid = dk.ramp.x1 - dk.ramp.x0, sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(0, dk.h); sh.lineTo(rl, 0); sh.lineTo(0, 0);
  const ramp = shadowify(new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: rwid, bevelEnabled: false }), M(0xb98e58, 0.6)));
  ramp.rotation.y = -Math.PI / 2; ramp.position.set(dk.ramp.x1, 0, dk.z1); g.add(ramp);
  const slope = Math.atan2(dk.h, rl);
  for (let i = 1; i <= 5; i++) { const u = i / 6, st = new THREE.Mesh(new THREE.BoxGeometry(rwid - 0.3, 0.03, 0.08), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd27a).multiplyScalar(1.3), toneMapped: false })); st.position.set(dk.ramp.x0 + rwid / 2, dk.h * (1 - u) + 0.03, dk.z1 + rl * u); st.rotation.x = slope; g.add(st); } // grip stripes
}

// neon sign: UNCLAIMED
const neonTex = canvasTex(1024, 256, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.font = `118px ${fontDisplay}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = '#ff2d95'; g.shadowBlur = 36; g.lineWidth = 9; g.strokeStyle = '#ff2d95';
  g.strokeText('UNCLAIMED', w / 2, h / 2 + 6); g.fillStyle = '#ffe3f1'; g.fillText('UNCLAIMED', w / 2, h / 2 + 6);
});
const neonMat = new THREE.MeshBasicMaterial({ map: neonTex, transparent: true, toneMapped: false, depthWrite: false });
neonMat.color.setRGB(1.7, 1.7, 1.7);
const neonBack = new THREE.Mesh(new RoundedBoxGeometry(7.4, 2.1, 0.12, 3, 0.1), M(0x1b1230, 0.6));
neonBack.position.set(0, 2.35, -HALF_Z + 0.08); scene.add(neonBack);
const neon = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.8), neonMat);
neon.position.set(0, 2.35, -HALF_Z + 0.16); scene.add(neon);


// ---------- Obstacles ----------
function plateWithCrumbs(x, y, z) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.22, 0.035, 28), M(0xffffff, 0.25)); p.position.y = 0.018; g.add(p);
  for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.025, 0.04), M(0xc58a4a, 0.8)); c.position.set(rnd(-0.14, 0.14), 0.045, rnd(-0.14, 0.14)); c.rotation.y = rnd(0, 3); g.add(c); }
  return g;
}
function cup(x, y, z) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.075, 0.13, 18), M(0xffffff, 0.25)); c.position.y = 0.065;
  const t = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.01, 18), M(0x2a1208, 0.3)); t.position.y = 0.125;
  const h = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.015, 8, 14), M(0xffffff, 0.25)); h.position.set(0.1, 0.07, 0); h.rotation.y = Math.PI / 2;
  g.add(c, t, h); return g;
}
function leafy(x, y, z, r, color) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), M(color, 0.8)); m.position.set(x, y, z); m.scale.y = 0.85; return m; }
// christmas lights: four shared bulb materials that twinkle out of phase (see animate)
const XMAS_COL = [0xff3040, 0xffcf5a, 0x3ee07a, 0x5aa8ff];
const xmasMats = XMAS_COL.map(c => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.6), toneMapped: false }));
function gift(g, x, y, z, sx, sy, sz, c1, c2, ry = 0) {
  const p = new THREE.Group(); p.position.set(x, y, z); p.rotation.y = ry;
  const b = new THREE.Mesh(new RoundedBoxGeometry(sx, sy, sz, 2, 0.025), M(c1, 0.5)); b.position.y = sy / 2;
  const r1 = new THREE.Mesh(new THREE.BoxGeometry(sx * 0.16, sy + 0.01, sz + 0.01), M(c2, 0.4)); r1.position.y = sy / 2;
  const r2 = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.01, sy + 0.01, sz * 0.16), M(c2, 0.4)); r2.position.y = sy / 2;
  const bow = new THREE.Mesh(new THREE.SphereGeometry(Math.min(sx, sz) * 0.16, 8, 6), M(c2, 0.4)); bow.position.y = sy + 0.03;
  p.add(b, r1, r2, bow); g.add(p);
}
function bulb(x, y, z, k, r = 0.06) { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), xmasMats[k % 4]); b.position.set(x, y, z); return b; }
function buildObstacle(o) {
  const g = new THREE.Group(); g.position.set(o.x, 0, o.z);
  if (o.kind === 'ledge') return g; // invisible: the deck itself is the visual
  if (o.rot) { o = { ...o, w: o.d, d: o.w }; g.rotation.y = Math.PI / 2; } if (o.flip) g.rotation.y += Math.PI; // w/d in MAPS are the footprint; build upright, then turn
  if (o.kind === 'table') {
    const base = new THREE.Mesh(new RoundedBoxGeometry(o.w - 0.3, o.h - 0.1, o.d - 0.3, 3, 0.05), M(0x6e4527, 0.75)); base.position.y = (o.h - 0.1) / 2;
    const top = new THREE.Mesh(new RoundedBoxGeometry(o.w, 0.1, o.d, 3, 0.04), M(0xd9ab70, 0.45)); top.position.y = o.h - 0.05;
    g.add(base, top);
    g.add(plateWithCrumbs(-0.8, o.h, 0.1), plateWithCrumbs(0.2, o.h, -0.3), cup(0.85, o.h, 0.2), cup(-0.15, o.h, 0.4));
  } else if (o.kind === 'machine') {
    const body = new THREE.Mesh(new RoundedBoxGeometry(o.w, o.h, o.d, 4, 0.08), M(0x3b4048, 0.4, 0.5, 0.6)); body.position.y = o.h / 2;
    const top = new THREE.Mesh(new RoundedBoxGeometry(o.w + 0.08, 0.14, o.d + 0.08, 3, 0.05), M(0x8f98a6, 0.3, 0.7, 0.7)); top.position.y = o.h;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(o.w * 0.7, 0.5, 0.05), M(0x15181d, 0.3)); panel.position.set(0, o.h * 0.72, o.d / 2 + 0.01);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), glow(0xff2a2a, 3)); led.position.set(0.3, o.h * 0.72, o.d / 2 + 0.05);
    const led2 = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), glow(0x2aff8a, 2.4)); led2.position.set(0.15, o.h * 0.72, o.d / 2 + 0.05);
    const spout = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.2), M(0xaab2bf, 0.25, 0.8, 0.8)); spout.position.set(0, o.h * 0.5, o.d / 2 + 0.06);
    const tray = new THREE.Mesh(new THREE.BoxGeometry(o.w * 0.8, 0.05, 0.32), M(0x8f98a6, 0.3, 0.7, 0.7)); tray.position.set(0, o.h * 0.26, o.d / 2 + 0.12);
    g.add(body, top, panel, led, led2, spout, tray, cup(0, o.h * 0.26 + 0.025, o.d / 2 + 0.12));
  } else if (o.kind === 'conftable') { // long meeting table with laptops and abandoned coffee
    const base = new THREE.Mesh(new RoundedBoxGeometry(o.w - 0.5, o.h - 0.08, o.d - 0.5, 3, 0.05), M(0x2a2f3a, 0.6)); base.position.y = (o.h - 0.08) / 2;
    const top = new THREE.Mesh(new RoundedBoxGeometry(o.w, 0.09, o.d, 3, 0.04), M(0x7a5233, 0.25, 0.1, 0.5)); top.position.y = o.h - 0.045;
    g.add(base, top);
    for (const [x, z, ry] of [[-1.9, 0.5, Math.PI], [-0.5, -0.5, 0], [1.0, 0.5, Math.PI], [2.3, -0.5, 0]]) {
      const lap = new THREE.Group(); lap.position.set(x, o.h, z); lap.rotation.y = ry;
      const bs = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.025, 0.3, 2, 0.01), M(0x9aa3b0, 0.3, 0.7)); bs.position.y = 0.013;
      const sc = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.28, 0.02, 2, 0.01), M(0x15181d, 0.3)); sc.position.set(0, 0.16, -0.14); sc.rotation.x = -0.25;
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.24), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x9ad0ff).multiplyScalar(1.3), toneMapped: false })); gl.position.set(0, 0.16, -0.128); gl.rotation.x = -0.25;
      lap.add(bs, sc, gl); g.add(lap);
    }
    g.add(plateWithCrumbs(0.3, o.h, 0), cup(-1.2, o.h, -0.05), cup(1.7, o.h, 0.05), cup(-2.5, o.h, 0.25));
  } else if (o.kind === 'mtable') { // christmas market table: red cloth, snow on the edges, glögg and gingerbread
    const cloth = new THREE.Mesh(new RoundedBoxGeometry(o.w, o.h - 0.05, o.d, 3, 0.05), M(0xb3202e, 0.85)); cloth.position.y = (o.h - 0.05) / 2;
    const trim = new THREE.Mesh(new RoundedBoxGeometry(o.w + 0.04, 0.1, o.d + 0.04, 3, 0.03), M(0xe8b53c, 0.5, 0.4)); trim.position.y = o.h - 0.16;
    const top = new THREE.Mesh(new RoundedBoxGeometry(o.w + 0.1, 0.1, o.d + 0.1, 3, 0.05), M(0x6b4a2e, 0.6)); top.position.y = o.h;
    const sn = new THREE.Mesh(new RoundedBoxGeometry(o.w * 0.35, 0.05, o.d * 0.8, 2, 0.02), M(0xf4f8ff, 0.9)); sn.position.set(o.w * 0.3, o.h + 0.07, 0);
    g.add(cloth, trim, top, sn);
    for (let i = 0; i < 9; i++) g.add(bulb(-o.d / 2 + 0.3 + i * (o.d - 0.6) / 8, o.h - 0.3, o.w / 2 + 0.03, i, 0.06));
    for (const [x, z] of [[-1.6, 0.2], [-0.2, -0.3], [1.5, 0.3]]) { const gb = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.05, 0.22, 2, 0.02), M(0x8a5a2c, 0.8)); gb.position.set(x, o.h + 0.08, z); g.add(gb); }
    g.add(plateWithCrumbs(0.3, o.h + 0.05, 0), cup(-1.2, o.h + 0.05, -0.05), cup(1.7, o.h + 0.05, 0.05), cup(-2.5, o.h + 0.05, 0.25));
  } else if (o.kind === 'bigtree') { // the big tree on the pond, ringed with presents
    const t = buildObstacle({ kind: 'tree', x: 0, z: 0, w: 1, d: 1, h: 2.6, s: 1 }); t.scale.setScalar(1.5); g.add(t);
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283 + 0.3, r = 1.45 + (i % 2) * 0.2; gift(g, Math.cos(a) * r, 0, Math.sin(a) * r, 0.34 + (i % 3) * 0.08, 0.28 + (i % 2) * 0.1, 0.34, [0xe0283c, 0x3b82ff, 0xffd24a, 0x2a9448][i % 4], [0xffd24a, 0xffffff, 0xe0283c, 0xff3d9a][i % 4], a); }
  } else if (o.kind === 'stall') { // christmas market stall: striped roof, snow, sign, lanterns
    const wood = M(0x6b4a2e, 0.7), red = M(0xc4222f, 0.7), white = M(0xf4f8ff, 0.8);
    const counter = new THREE.Mesh(new RoundedBoxGeometry(o.w - 0.2, 0.95, o.d * 0.55, 3, 0.04), wood); counter.position.set(0, 0.475, o.d * 0.18); g.add(counter);
    const cloth = new THREE.Mesh(new RoundedBoxGeometry(o.w - 0.12, 0.5, o.d * 0.55 + 0.04, 3, 0.03), M(0xb3202e, 0.85)); cloth.position.set(0, 0.7, o.d * 0.18); g.add(cloth);
    const back = new THREE.Mesh(new THREE.BoxGeometry(o.w - 0.1, 2.3, 0.14), M(0x4d3320, 0.8)); back.position.set(0, 1.15, -o.d / 2 + 0.12); g.add(back);
    for (const sx of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.35, 0.12), wood); post.position.set(sx * (o.w / 2 - 0.1), 1.175, o.d / 2 - 0.15); g.add(post); }
    const n = Math.max(4, Math.round(o.w / 0.5));
    for (let i = 0; i < n; i++) { const st = new THREE.Mesh(new THREE.BoxGeometry((o.w + 0.2) / n, 0.09, o.d + 0.45), i % 2 ? white : red); st.position.set(-o.w / 2 - 0.1 + ((i + 0.5) * (o.w + 0.2)) / n, 2.42, 0.08); st.rotation.x = -0.12; g.add(st); }
    const snow = new THREE.Mesh(new RoundedBoxGeometry(o.w * 0.8, 0.16, o.d * 0.7, 3, 0.07), white); snow.position.set(0, 2.58, -0.02); snow.rotation.x = -0.12; g.add(snow);
    for (let i = 0; i < 8; i++) g.add(bulb(-o.w / 2 + 0.25 + i * (o.w - 0.5) / 7, 2.28, o.d / 2 + 0.22, i, 0.06));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(o.w - 0.4, 2.2), 0.46), new THREE.MeshBasicMaterial({ toneMapped: false, map: canvasTex(256, 56, (c, w, h) => { c.fillStyle = '#2a1610'; c.fillRect(0, 0, w, h); c.strokeStyle = '#ffcf8a'; c.lineWidth = 4; c.strokeRect(3, 3, w - 6, h - 6); c.fillStyle = '#ffcf8a'; c.font = `26px ${fontDisplay}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(o.sign || 'JUL', w / 2, h / 2 + 2); }) }));
    sign.position.set(0, 1.9, o.d / 2 + 0.2); sign.rotation.x = -0.08; g.add(sign);
    for (const lx of [-o.w * 0.3, o.w * 0.3]) { const lan = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb04a).multiplyScalar(2.2), toneMapped: false })); lan.position.set(lx, 1.15, o.d * 0.3); g.add(lan); }
    for (let i = 0; i < 5; i++) { const gb = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.06, 0.2, 2, 0.02), M([0x8a5a2c, 0xc98a4a][i % 2], 0.8)); gb.position.set(-o.w * 0.35 + i * o.w * 0.17, 1.0, o.d * 0.22); g.add(gb); }
    g.add(cup(-o.w * 0.25, 0.95, o.d * 0.3), cup(o.w * 0.3, 0.95, o.d * 0.3));
  } else if (o.kind === 'sleigh') { // santa's sleigh, loaded
    const red = M(0xc4222f, 0.5), gold = M(0xe8b53c, 0.4, 0.5);
    const body = new THREE.Mesh(new RoundedBoxGeometry(o.w * 0.78, 0.55, o.d * 0.75, 4, 0.12), red); body.position.set(0.1, 0.62, 0); g.add(body);
    const front = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.9, o.d * 0.7, 4, 0.1), red); front.position.set(o.w * 0.42 + 0.05, 0.85, 0); front.rotation.z = -0.25; g.add(front);
    const back = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.95, o.d * 0.7, 4, 0.08), red); back.position.set(-o.w * 0.32, 0.95, 0); g.add(back);
    for (const sz of [-1, 1]) { const run = new THREE.Mesh(new RoundedBoxGeometry(o.w * 0.95, 0.09, 0.1, 3, 0.04), gold); run.position.set(0.15, 0.17, sz * o.d * 0.34); g.add(run); const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.08), gold); post.position.set(0.2, 0.32, sz * o.d * 0.34); g.add(post); }
    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), M(0x8a5a2c, 0.9)); sack.scale.set(1, 0.9, 0.9); sack.position.set(-0.15, 1.25, 0); g.add(sack);
    gift(g, 0.7, 0.9, 0.2, 0.4, 0.34, 0.4, 0x3b82ff, 0xffd24a, 0.3); gift(g, 0.55, 0.9, -0.3, 0.3, 0.3, 0.3, 0x2a9448, 0xff3d9a, -0.2);
    const snow = new THREE.Mesh(new RoundedBoxGeometry(o.w * 0.6, 0.1, o.d * 0.5, 3, 0.05), M(0xf4f8ff, 0.9)); snow.position.set(0, 0.95, 0); g.add(snow);
  } else if (o.kind === 'gifts') { // a tall pile of presents
    gift(g, -0.5, 0, 0.1, 0.9, 0.7, 0.9, 0xe0283c, 0xffd24a, 0.1); gift(g, 0.55, 0, -0.1, 0.7, 0.55, 0.7, 0x2a9448, 0xff3d9a, -0.2); gift(g, 0.05, 0.7, 0, 0.6, 0.5, 0.6, 0x3b82ff, 0xffd24a, 0.5);
    gift(g, -0.3, 0, 0.55, 0.45, 0.4, 0.45, 0xffd24a, 0xe0283c, 0.3); gift(g, 0.9, 0, 0.45, 0.4, 0.35, 0.4, 0xff3d9a, 0xffffff, 0);
  } else if (o.kind === 'urn') { // big coffee urn
    const st = new THREE.Mesh(new RoundedBoxGeometry(o.w, 0.55, o.d, 3, 0.05), M(0x3b4048, 0.5, 0.4)); st.position.y = 0.275;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.85, 28), M(0xc6ccd6, 0.22, 0.9, 0.9)); body.position.y = 0.55 + 0.425;
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), M(0xc6ccd6, 0.22, 0.9, 0.9)); lid.position.y = 1.4; lid.scale.y = 0.55;
    const tap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.22, 8), M(0x9aa3b0, 0.3, 0.8)); tap.rotation.z = Math.PI / 2; tap.position.set(0, 0.85, o.d / 2 - 0.1);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), glow(0xff2a2a, 3)); led.position.set(0.25, 1.1, o.d / 2 - 0.2);
    g.add(st, body, lid, tap, led, cup(0, 0.55, o.d / 2 + 0.0));
  } else if (o.kind === 'tree') { // christmas tree in a red pot (sized to stay inside its footprint)
    g.scale.setScalar(o.s ?? Math.min(1, (o.w / 2 - 0.1) / 0.85));
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.32, 0.5, 20), M(0xb3202e, 0.6)); pot.position.y = 0.25;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.5, 10), M(0x5a3a22, 0.9)); trunk.position.y = 0.6;
    g.add(pot, trunk);
    const tiers = [[0.85, 0.95, 0.95], [0.66, 0.9, 1.5], [0.46, 0.85, 2.0]];
    tiers.forEach(([r, h, y], i) => { const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 18), M(i % 2 ? 0x1f7a3a : 0x2a9448, 0.85)); c.position.y = y; g.add(c);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.66, h * 0.5, 18), M(0xf4f8ff, 0.9)); cap.position.y = y + h * 0.24; g.add(cap);
      for (let j = 0; j < 6; j++) { const a = j / 6 * 6.283 + i * 0.7, rr = r * 0.62; g.add(bulb(Math.cos(a) * rr, y - h * 0.18, Math.sin(a) * rr, j + i, 0.07)); }
      for (let j = 0; j < 3; j++) { const a = j / 3 * 6.283 + i * 1.3 + 0.5, rr = r * 0.5; const bo = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), M([0xe0283c, 0xffd24a, 0x4a8fe0][(i + j) % 3], 0.2, 0.7)); bo.position.set(Math.cos(a) * rr, y - h * 0.05, Math.sin(a) * rr); g.add(bo); } });
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.17), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd24a).multiplyScalar(2.2), toneMapped: false })); star.position.y = 2.55; star.scale.set(1, 1.3, 0.5); g.add(star);
  } else if (o.kind === 'plant') { // potted office plant
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.6, 20), M(0xb5653c, 0.7)); pot.position.y = 0.3;
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.04, 20), M(0x2a1a10, 0.9)); soil.position.y = 0.6;
    g.add(pot, soil);
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28, r = 0.2 + (i % 3) * 0.08, l = leafy(Math.cos(a) * r, 0.95 + (i % 4) * 0.22, Math.sin(a) * r, 0.2 + (i % 3) * 0.04, i % 2 ? 0x2f8f3c : 0x3fae4f); g.add(l); }
    g.add(leafy(0, 1.55, 0, 0.22, 0x3fae4f));
  } else if (o.kind === 'planter') { // long wooden planter with bushes and flowers
    const box = new THREE.Mesh(new RoundedBoxGeometry(o.w, o.h * 0.75, o.d, 3, 0.05), M(0x7a5233, 0.75)); box.position.y = o.h * 0.375;
    g.add(box);
    const n = Math.round(o.w / 0.7);
    for (let i = 0; i < n; i++) { const x = -o.w / 2 + 0.5 + i * ((o.w - 1) / (n - 1)); g.add(leafy(x, o.h * 0.8 + 0.2, rnd(-0.1, 0.1), 0.42, i % 2 ? 0x2f8f3c : 0x3aa14a)); const f = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), M(i % 2 ? 0xff7aa8 : 0xffd24a, 0.5)); f.position.set(x + rnd(-0.2, 0.2), o.h * 0.8 + 0.6, rnd(-0.2, 0.2)); g.add(f); }
  } else if (o.kind === 'bench') { // slatted park bench
    for (let i = 0; i < 4; i++) { const sl = new THREE.Mesh(new RoundedBoxGeometry(o.w, 0.05, 0.16, 2, 0.02), M(0xa97c50, 0.65)); sl.position.set(0, o.h, -0.28 + i * 0.19); g.add(sl); }
    for (const sx of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, o.h, o.d - 0.1), M(0x2a2c3a, 0.5, 0.6)); leg.position.set(sx * (o.w / 2 - 0.2), o.h / 2, 0); g.add(leg); }
    const back = new THREE.Mesh(new RoundedBoxGeometry(o.w, 0.4, 0.05, 2, 0.02), M(0xa97c50, 0.65)); back.position.set(0, o.h + 0.28, 0.4); back.rotation.x = -0.15; g.add(back);
  } else if (o.kind === 'grill') { // barbecue, and the source of the steam
    for (const [x, z] of [[-0.7, -0.4], [0.7, -0.4], [-0.7, 0.4], [0.7, 0.4]]) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.55, 8), M(0x15181d, 0.4, 0.6)); lg.position.set(x, 0.275, z); g.add(lg); }
    const body = new THREE.Mesh(new RoundedBoxGeometry(o.w, 0.45, o.d, 4, 0.08), M(0x1b1e26, 0.35, 0.6, 0.7)); body.position.y = 0.78;
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, o.w - 0.1, 20, 1, false, 0, Math.PI), M(0x2a2e38, 0.3, 0.7, 0.8)); lid.rotation.z = Math.PI / 2; lid.rotation.y = Math.PI / 2; lid.position.y = 1.0; lid.scale.set(1, 1, 1);
    const coals = new THREE.Mesh(new THREE.PlaneGeometry(o.w * 0.8, o.d * 0.65), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff5a1a).multiplyScalar(2), toneMapped: false })); coals.rotation.x = -Math.PI / 2; coals.position.set(0, 1.0, 0);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 8), M(0xaab2bf, 0.3, 0.8)); handle.rotation.z = Math.PI / 2; handle.position.set(0, 1.12, o.d / 2 + 0.22);
    g.add(body, lid, handle); g.userData.coals = coals;
  } else if (o.kind === 'patio') { // round patio table with a lantern
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.07, 32), M(0xe9eef7, 0.35, 0.3)); top.position.y = o.h;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, o.h, 12), M(0x2a2c3a, 0.4, 0.7)); stem.position.y = o.h / 2;
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.45, 0.05, 20), M(0x2a2c3a, 0.4, 0.7)); foot.position.y = 0.025;
    const lant = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.26, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc870).multiplyScalar(2.2), toneMapped: false })); lant.position.set(0, o.h + 0.16, 0);
    g.add(top, stem, foot, lant, cup(0.4, o.h + 0.035, 0.2), cup(-0.35, o.h + 0.035, -0.3), plateWithCrumbs(0.1, o.h + 0.035, -0.5));
  } else {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, o.h, 12), M(0xaab2bf, 0.3, 0.8)); leg.position.y = o.h / 2;
    const baseD = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.06, 20), M(0x3b4048, 0.4, 0.6)); baseD.position.y = 0.03;
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.14, 26), M(o.c, 0.55)); seat.position.y = o.h + 0.05;
    g.add(leg, baseD, seat);
  }
  return shadowify(g);
}

// ---------- Map switching ----------
const BUILDERS = [buildKitchen, buildConference, buildRooftop], mapGroups = [];
function applyTheme() {
  const th = THEMES[Math.max(0, mapIdx)];
  scene.background.setHex(th.bg); scene.fog.color.setHex(th.bg);
  hemi.color.setHex(th.hemi[0]); hemi.groundColor.setHex(th.hemi[1]); hemi.intensity = th.hemi[2] * (themeSmall ? 1.7 : 1);
  key.color.setHex(th.key[0]); key.intensity = th.key[1];
  neonLight.color.setHex(th.neon);
  windowLight.color.setHex(th.wl[0]); windowLight.intensity = th.wl[1]; windowLight.position.set(th.wl[2], th.wl[3], th.wl[4]);
}
function setMap(i) {
  if (i === mapIdx || !MAPS[i]) return;
  const m = MAPS[i], cartWas = typeof cartOn !== 'undefined' && cartOn;
  if (cartWas) setCart(false);
  mapIdx = i;
  HALF_X = m.obs.hx; HALF_Z = m.obs.hz; DECK = m.deck || null;
  neonLight.position.z = -HALF_Z + 1.4; neonBack.position.z = -HALF_Z + 0.08; neon.position.z = -HALF_Z + 0.16; roomK = 1 + (Math.max(HALF_X / 10, HALF_Z / 7) - 1) * 1.3;
  if (!mapGroups[i]) { const g = new THREE.Group(); BUILDERS[i](g); for (const o of m.obs) { const ob = buildObstacle(o); ob.position.y = heightAt(o.x, o.z); g.add(ob); } for (const [x, z] of m.grates || []) g.add(buildGrate(x, z)); scene.add(g); mapGroups[i] = g; }
  mapGroups.forEach((g, k) => { if (g) g.visible = k === i; });
  OBSTACLES.length = 0; OBSTACLES.push(...m.obs);
  Object.assign(VENT, m.vent); ventMesh.position.set(VENT.x, heightAt(VENT.x, VENT.z), VENT.z); cartObs.z = m.cartZ; // the lane is picked per round in setCart
  applyTheme();
  const eb = document.querySelector('.eyebrow'); if (eb) eb.textContent = `THE ${m.name.toUpperCase()}. 3:00 PM.`;
  if (cartWas) setCart(true);
}

// the platter where the last one sits
const platter = new THREE.Group();
const pl = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.06, 48), M(0xffffff, 0.2, 0, 0.5)); pl.position.y = 0.03;
const plRim = new THREE.Mesh(new THREE.TorusGeometry(1.03, 0.035, 8, 48), M(0xffd27a, 0.3, 0.6)); plRim.rotation.x = Math.PI / 2; plRim.position.y = 0.065;
const plRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.62, 48), new THREE.MeshBasicMaterial({ color: 0xffc27a, transparent: true, opacity: 0.5 })); plRing.rotation.x = -Math.PI / 2; plRing.position.y = 0.065;
platter.add(pl, plRim, plRing); shadowify(platter); scene.add(platter);

// ---------- Particles ----------
const POOL = 420, parts = [];
const partGeo = new THREE.BoxGeometry(1, 1, 1);
for (let i = 0; i < POOL; i++) {
  const m = new THREE.Mesh(partGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  m.visible = false; scene.add(m); parts.push({ m, vel: new THREE.Vector3(), life: 0, max: 1, size: 0.1, g: 12, spin: 0, free: true });
}
function emit(pos, vel, color, size, life, g = 12, bright = 1) {
  const p = parts.find(q => q.free); if (!p) return;
  p.free = false; p.life = p.max = life; p.size = size; p.g = g; p.spin = rnd(-8, 8);
  p.m.position.copy(pos); p.vel.copy(vel);
  p.m.material.color.set(color).multiplyScalar(bright); p.m.visible = true;
  p.m.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
}
const _v = new THREE.Vector3(), _p = new THREE.Vector3();
const CONFETTI = [0xff3d6a, 0xffe066, 0x35e68f, 0x3dc9ff, 0xff9a3d, 0xc86bff, 0xffffff];
function confetti(n = 110) { // a rain of paper over the whole room, drifting down
  for (let i = 0; i < n; i++) emit(_p.set(rnd(-HALF_X, HALF_X), rnd(4, 9), rnd(-HALF_Z, HALF_Z)), _v.set(rnd(-1.2, 1.2), rnd(-1, 0.5), rnd(-1.2, 1.2)), CONFETTI[i % CONFETTI.length], rnd(0.1, 0.2), rnd(1.8, 2.8), 1.2, 1.8);
}
function burst(pos, n, colors, speed = 5, size = 0.1, life = 1, bright = 1.5, g = 12) {
  for (let i = 0; i < n; i++) {
    const a = rnd(0, Math.PI * 2), s = rnd(0.3, 1) * speed;
    _v.set(Math.cos(a) * s, rnd(2.5, 6), Math.sin(a) * s);
    emit(pos, _v, colors[i % colors.length], size * rnd(0.6, 1.3), life * rnd(0.7, 1.2), g, bright);
  }
}
function updateParts(dt) {
  for (const p of parts) {
    if (p.free) continue;
    p.life -= dt;
    if (p.life <= 0) { p.free = true; p.m.visible = false; continue; }
    p.vel.y -= p.g * dt;
    p.m.position.addScaledVector(p.vel, dt);
    if (p.m.position.y < 0.04) { p.m.position.y = 0.04; p.vel.multiplyScalar(0.0); p.spin = 0; }
    p.m.rotation.x += p.spin * dt; p.m.rotation.y += p.spin * dt;
    p.m.scale.setScalar(p.size * Math.min(1, p.life / 0.35));
  }
}
const rings = []; // expanding shockwaves
function shockwave(pos, color) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2), transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.position.set(pos.x, 0.08, pos.z); scene.add(m); rings.push({ m, t: 0 });
}

// ---------- Collision ----------
function circleVsRect(px, pz, r, o) {
  const hx = o.w / 2, hz = o.d / 2;
  const cx = Math.max(o.x - hx, Math.min(px, o.x + hx));
  const cz = Math.max(o.z - hz, Math.min(pz, o.z + hz));
  const dx = px - cx, dz = pz - cz, d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return null;
  if (d2 === 0) {
    const l = px - (o.x - hx), rr = o.x + hx - px, t = pz - (o.z - hz), b = o.z + hz - pz, m = Math.min(l, rr, t, b);
    if (m === l) return [-(l + r), 0]; if (m === rr) return [rr + r, 0];
    if (m === t) return [0, -(t + r)]; return [0, b + r];
  }
  const d = Math.sqrt(d2), push = r - d;
  return [dx / d * push, dz / d * push];
}
function resolve(pos, r, hopping) { // hopping: a dash flies over the low ledges
  pos.x = Math.max(-HALF_X + r, Math.min(HALF_X - r, pos.x));
  pos.z = Math.max(-HALF_Z + r, Math.min(HALF_Z - r, pos.z));
  for (const o of OBSTACLES) { if (hopping && o.low) continue; const p = circleVsRect(pos.x, pos.z, r, o); if (p) { pos.x += p[0]; pos.z += p[1]; } }
}
function freeSpot(r, from, minDist) {
  for (let i = 0; i < 80; i++) {
    const x = grnd(-1, 1) * (HALF_X - 1), z = grnd(-1, 1) * (HALF_Z - 1);
    if (OBSTACLES.some(o => circleVsRect(x, z, r + 0.3, o))) continue;
    if (from && Math.hypot(x - from.x, z - from.z) < minDist) continue;
    return new THREE.Vector3(x, 0, z);
  }
  return new THREE.Vector3(-HALF_X + 1.5, 0, -HALF_Z + 1.5);
}

// ---------- Audio ----------
let actx, master, muted = localStorage.getItem('unclaimed_muted') === '1';
function audio() {
  if (!actx) {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    master = actx.createGain(); master.gain.value = muted ? 0 : 1; master.connect(actx.destination);
  }
  return actx;
}
function beep(freq, dur = 0.12, type = 'square', vol = 0.05, slide = 0, delay = 0) {
  try {
    audio();
    const t0 = actx.currentTime + delay, o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.linearRampToValueAtTime(freq + slide, t0 + dur);
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur);
  } catch (e) { /* audio is optional */ }
}
function tone(freq, when, dur, type, vol) {
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(vol, when + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  o.connect(g); g.connect(musicBus); o.start(when); o.stop(when + dur + 0.02);
}
let musicBus, musicLP;
function ensureBus() {
  audio();
  if (!musicBus) { musicBus = actx.createGain(); musicLP = actx.createBiquadFilter(); musicLP.type = 'lowpass'; musicLP.frequency.value = 1200; musicBus.connect(musicLP); musicLP.connect(master); }
}
function kick(when, vol = 0.3) {
  const o = actx.createOscillator(), g = actx.createGain();
  o.frequency.setValueAtTime(150, when); o.frequency.exponentialRampToValueAtTime(42, when + 0.12);
  g.gain.setValueAtTime(vol, when); g.gain.exponentialRampToValueAtTime(0.0001, when + 0.22);
  o.connect(g); g.connect(master); o.start(when); o.stop(when + 0.25);
}
let noiseBuf;
function hit(when, dur, vol, hp) { // filtered noise tick: hi-hat / snare
  if (!noiseBuf) { noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
  s.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = hp;
  g.gain.setValueAtTime(vol, when); g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(when, Math.random() * 0.5); s.stop(when + dur + 0.02);
}
// looping chase track: bass + arpeggio + drums. It builds with survival time, danger and bosses. The menu gets a soft pad.
const music = { timer: null, step: 0, next: 0, menu: false, lvl: 0 };
const BASS = [55, 55, 65.41, 49];
const CHORD = [[220, 261.63, 329.63, 261.63], [220, 261.63, 329.63, 261.63], [261.63, 329.63, 392, 329.63], [196, 246.94, 293.66, 246.94]];
const PAD = [[110, 164.81, 220, 261.63], [110, 164.81, 220, 261.63], [130.81, 196, 261.63, 329.63], [98, 146.83, 196, 246.94]];
function musicLevel() {
  const tt = state === 'mp' ? mp.tm : t;
  const boss = enemies.some(e => e.userData.type === 'boss' || e.userData.type === 'megabun' );
  return clamp01(Math.min(tt, 100) / 100 * 0.55 + (boss ? 0.25 : 0) + dangerLevel * 0.3);
}
function musicTick() {
  try {
    ensureBus();
    music.lvl += (musicLevel() - music.lvl) * 0.1;
    const lvl = music.lvl;
    musicLP.frequency.setTargetAtTime(music.menu ? 700 : 900 + lvl * 5200, actx.currentTime, 0.3);
    while (music.next < actx.currentTime + 0.25) {
      const bpm = music.menu ? 90 : 124 + lvl * 38, sd = 60 / bpm / 4, s = music.step, bar = Math.floor(s / 16) % 4, w = music.next;
      if (music.menu) {
        if (s % 16 === 0) PAD[bar].forEach(f => tone(f, w, sd * 15, 'sine', 0.05));
        if (s % 4 === 2) tone(CHORD[bar][(s / 4) % 4] * 2, w, sd * 3, 'triangle', 0.02);
      } else {
        if (s % 8 === 0 || s % 8 === 3 || s % 8 === 6) tone(BASS[bar], w, sd * 3, 'triangle', 0.1);
        if (s % 2 === 0) tone(CHORD[bar][(s / 2) % 4], w, sd * 1.6, 'square', 0.016);
        if (lvl > 0.25 && s % 4 === 0) kick(w, 0.22 + lvl * 0.12);
        if (lvl > 0.3 && s % 4 === 2) hit(w, 0.05, 0.05 + lvl * 0.04, 7000);
        if (lvl > 0.55 && (s % 16 === 4 || s % 16 === 12)) hit(w, 0.14, 0.12, 1800);
        if (lvl > 0.65 && s % 2 === 1) tone(CHORD[bar][(s >> 1) % 4] * 2, w, sd * 0.9, 'sawtooth', 0.012);
      }
      music.step++; music.next += sd;
    }
  } catch (e) { /* audio is optional */ }
}
function startMusic(menu = false) {
  try {
    ensureBus();
    if (music.timer && music.menu === menu) return;
    clearInterval(music.timer); music.menu = menu; music.step = 0; music.lvl = 0; music.next = actx.currentTime + 0.1; music.timer = setInterval(musicTick, 60);
  } catch (e) { /* optional */ }
}
function stopMusic() { clearInterval(music.timer); music.timer = null; }
// browsers only allow audio after a gesture: start the soft menu pad on the first one
const firstGesture = () => { if (state === 'menu' && !music.timer) startMusic(true); };
addEventListener('pointerdown', firstGesture); addEventListener('keydown', firstGesture);
function toggleMute() {
  muted = !muted; localStorage.setItem('unclaimed_muted', muted ? '1' : '0');
  if (master) master.gain.value = muted ? 0 : 1;
  $('muteBtn').textContent = muted ? '🔇' : '🔊';
}
function noise(dur = 0.3, vol = 0.12, delay = 0) { // decaying white-noise burst (crunch / crash)
  try {
    audio();
    const n = Math.floor(actx.sampleRate * dur), buf = actx.createBuffer(1, n, actx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = actx.createBufferSource(), g = actx.createGain(); s.buffer = buf; g.gain.value = vol;
    s.connect(g); g.connect(master); s.start(actx.currentTime + delay);
  } catch (e) { /* audio is optional */ }
}
const sfx = {
  start: () => { [392, 523, 659, 784].forEach((f, i) => beep(f, 0.14, 'triangle', 0.07, 0, i * 0.07)); beep(98, 0.5, 'sawtooth', 0.05, 30); },
  ui: () => beep(520, 0.05, 'triangle', 0.04),
  wake: () => { beep(110, 0.5, 'sawtooth', 0.07, 80); beep(165, 0.5, 'square', 0.04, 120, 0.05); },
  spawn: () => beep(220, 0.25, 'sawtooth', 0.045, -60),
  coffee: () => [523, 784, 1046].forEach((f, i) => beep(f, 0.1, 'triangle', 0.07, 0, i * 0.05)),
  claim: () => { [659, 880, 1318].forEach((f, i) => beep(f, 0.18, 'sine', 0.09, 0, i * 0.07)); beep(90, 0.4, 'square', 0.06, -40); },
  over: () => {
    noise(0.45, 0.16); beep(900, 0.55, 'sawtooth', 0.06, -760); beep(1200, 0.4, 'square', 0.025, -900, 0.05); // little scream
    beep(300, 0.6, 'sawtooth', 0.09, -240, 0.1); beep(90, 0.7, 'square', 0.1, -40, 0.12); noise(0.25, 0.1, 0.35); // crunch
  },
  slip: () => { beep(900, 0.22, 'sine', 0.05, -600); noise(0.12, 0.05); },
  boss: () => { // siren + sub drop
    for (let i = 0; i < 6; i++) beep(i % 2 ? 330 : 495, 0.2, 'square', 0.05, 0, i * 0.22);
    beep(70, 1.6, 'sawtooth', 0.12, -35, 0.2); noise(0.9, 0.09, 0.2);
  },
  dash: () => beep(260, 0.18, 'sawtooth', 0.05, 600),
  hiss: () => { noise(1.6, 0.07); beep(1800, 1.5, 'sine', 0.012, 1400); },
  blast: () => { noise(0.9, 0.22); beep(80, 0.8, 'sawtooth', 0.16, -50); beep(600, 0.5, 'square', 0.04, -450, 0.02); },
  share: () => [660, 880].forEach((f, i) => beep(f, 0.1, 'triangle', 0.06, 0, i * 0.07)),
  close: () => [988, 1319].forEach((f, i) => beep(f, 0.08, 'square', 0.05, 0, i * 0.06)),
};

// ---------- Player ----------
const SHIRTS = [0x2f9e8f, 0xd9534f, 0x3a7bd5, 0xe8b33a, 0x8e5bd9, 0xf27ea8, 0x3f3f46, 0x4caf50, 0xf0883e, 0x1f3a6e, 0xa6d94a, 0xe9e9ef];
const HAT_NAMES = ['No hat', 'Chef hat', 'Party hat', 'Beanie', 'Crown', 'Headphones', 'Cat ears', 'Bun hat', 'Top hat', 'Wizard hat', 'Cowboy hat', 'Santa hat'];
function buildHat(h) {
  const g = new THREE.Group();
  if (h === 1) { // chef hat
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.21, 0.13, 20), M(0xffffff, 0.5)); band.position.y = 0.3;
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.27, 20, 14), M(0xffffff, 0.5)); puff.scale.y = 0.75; puff.position.y = 0.5;
    g.add(band, puff); for (const [x, z] of [[0.17, 0], [-0.17, 0], [0, 0.17], [0, -0.17]]) { const q = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), M(0xffffff, 0.5)); q.position.set(x, 0.55, z); g.add(q); }
  } else if (h === 2) { // party hat
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.42, 20), M(0xff4fa0, 0.45)); cone.position.y = 0.43;
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), M(0xffe066, 0.5)); pom.position.y = 0.66;
    g.add(cone, pom); for (let i = 0; i < 3; i++) { const st = new THREE.Mesh(new THREE.TorusGeometry(0.15 - i * 0.04, 0.012, 6, 20), M(0xffe066, 0.5)); st.rotation.x = Math.PI / 2; st.position.y = 0.3 + i * 0.12; g.add(st); }
    g.rotation.z = 0.18;
  } else if (h === 3) { // beanie
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.3, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2), M(0xd9534f, 0.8)); cap.position.y = 0.1; cap.scale.y = 0.9;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.05, 8, 24), M(0xa53a35, 0.8)); rim.rotation.x = Math.PI / 2; rim.position.y = 0.12;
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), M(0xffffff, 0.9)); pom.position.y = 0.4;
    g.add(cap, rim, pom);
  } else if (h === 4) { // crown
    const gold = M(0xffcf3a, 0.25, 0.8, 0.9);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.1, 20, 1, true), gold); band.material.side = THREE.DoubleSide; band.position.y = 0.3;
    g.add(band); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28, sp = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.17, 6), gold); sp.position.set(Math.cos(a) * 0.2, 0.42, Math.sin(a) * 0.2); g.add(sp); const jw = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(i % 2 ? 0xff3d6a : 0x3dc9ff).multiplyScalar(1.8), toneMapped: false })); jw.position.set(Math.cos(a) * 0.215, 0.31, Math.sin(a) * 0.215); g.add(jw); }
  } else if (h === 5) { // headphones
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 8, 24, Math.PI), M(0x20242c, 0.4)); band.position.y = 0.02;
    g.add(band); for (const sx of [-1, 1]) { const cupH = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 16), M(0x20242c, 0.4)); cupH.rotation.z = Math.PI / 2; cupH.position.set(sx * 0.3, 0.02, 0); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.015, 6, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3d9a).multiplyScalar(1.8), toneMapped: false })); ring.rotation.y = Math.PI / 2; ring.position.set(sx * 0.34, 0.02, 0); g.add(cupH, ring); }
  } else if (h === 6) { // cat ears
    for (const sx of [-1, 1]) { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 4), M(0x3a3340, 0.7)); ear.position.set(sx * 0.16, 0.3, 0); ear.rotation.z = -sx * 0.25; const inn = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.13, 4), M(0xff9cc0, 0.6)); inn.position.set(sx * 0.16, 0.28, 0.04); inn.rotation.z = -sx * 0.25; g.add(ear, inn); }
  } else if (h === 7) { // a tiny cinnamon bun, naturally
    const bn = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 12), M(0xd9964f, 0.55)); bn.scale.y = 0.65; bn.position.y = 0.3;
    const sw = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 6, 18), M(0x7a3d1c, 0.45)); sw.rotation.x = Math.PI / 2; sw.position.y = 0.42;
    const sw2 = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.02, 6, 12), M(0x7a3d1c, 0.45)); sw2.rotation.x = Math.PI / 2; sw2.position.y = 0.43;
    g.add(bn, sw, sw2);
  } else if (h === 8) { // top hat
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 24), M(0x16181d, 0.35)); brim.position.y = 0.25;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.2, 0.34, 24), M(0x16181d, 0.35)); tube.position.y = 0.43;
    const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.07, 24), M(0xc0283a, 0.5)); ribbon.position.y = 0.3;
    g.add(brim, tube, ribbon);
  } else if (h === 9) { // wizard hat
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 24), M(0x3b2a8c, 0.6)); brim.position.y = 0.25;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.6, 20), M(0x4a35b0, 0.6)); cone.position.y = 0.55; cone.rotation.z = 0.12;
    const star = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe066).multiplyScalar(2), toneMapped: false })); star.position.set(0.05, 0.42, 0.19);
    g.add(brim, cone, star);
  } else if (h === 10) { // cowboy hat
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 28), M(0x9a6a3a, 0.7)); brim.position.y = 0.24;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 0.24, 20), M(0x9a6a3a, 0.7)); crown.position.y = 0.37;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.05, 20), M(0x3a2a1a, 0.6)); band.position.y = 0.3;
    g.add(brim, crown, band);
  } else if (h === 11) { // santa hat
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 20), M(0xd8282f, 0.7)); cone.position.set(0.05, 0.5, 0); cone.rotation.z = -0.35;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.06, 8, 24), M(0xffffff, 0.9)); rim.rotation.x = Math.PI / 2; rim.position.y = 0.27;
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), M(0xffffff, 0.9)); pom.position.set(0.22, 0.68, 0);
    g.add(cone, rim, pom);
  }
  return shadowify(g);
}
function applyLook(g, c, h) {
  const u = g.userData; c = ((c | 0) % SHIRTS.length + SHIRTS.length) % SHIRTS.length; h = ((h | 0) % HAT_NAMES.length + HAT_NAMES.length) % HAT_NAMES.length;
  u.shirt.color.setHex(SHIRTS[c]);
  u.hatSlot.clear(); if (h) u.hatSlot.add(buildHat(h));
  u.hairBun.visible = h === 0;
}
function makePlayer(c = 0, h = 0) {
  const g = new THREE.Group(), skin = M(0xf2c9a0, 0.6), shirt = M(SHIRTS[c], 0.7), trousers = M(0x2b3345, 0.8), hairM = M(0x4a2e1a, 0.8), dark = new THREE.MeshBasicMaterial({ color: 0x1a1210 });
  const legs = [], arms = [];
  for (const sx of [-1, 1]) {
    const p = new THREE.Group(); p.position.set(sx * 0.13, 0.42, 0);
    const l = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.26, 4, 8), trousers); l.position.y = -0.2;
    const shoe = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.1, 0.3, 2, 0.045), M(0xf2f2f2, 0.5)); shoe.position.set(0, -0.4, 0.05);
    const sole = new THREE.Mesh(new RoundedBoxGeometry(0.19, 0.03, 0.31, 2, 0.012), M(0xd9534f, 0.6)); sole.position.set(0, -0.455, 0.05);
    p.add(l, shoe, sole); g.add(p); legs.push(p);
  }
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.3, 6, 14), shirt); torso.position.y = 0.78;
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.265, 0.05, 20), M(0x1a1c22, 0.5)); belt.position.y = 0.55;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.1, 10), skin); neck.position.y = 1.08;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.03, 6, 16), M(0xffffff, 0.6)); collar.rotation.x = Math.PI / 2; collar.position.y = 1.07;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 24, 18), skin); head.position.y = 1.29;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.29, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hairM); hair.position.set(0, 1.32, -0.03); hair.rotation.x = -0.25;
  const hairBun = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), hairM); hairBun.position.set(0, 1.55, -0.12);
  // face (on the head, facing +z)
  const faceG = new THREE.Group(); faceG.position.set(0, 1.29, 0.2);
  const eyes = new THREE.Group(); faceG.add(eyes);
  for (const sx of [-1, 1]) {
    const sc = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 8), M(0xffffff, 0.3)); sc.position.set(sx * 0.1, 0.03, 0.04); sc.scale.z = 0.6;
    const pu = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), dark); pu.position.set(sx * 0.1, 0.03, 0.075);
    eyes.add(sc, pu);
  }
  const brows = []; for (const sx of [-1, 1]) { const br = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.022, 0.02, 2, 0.008), hairM); br.position.set(sx * 0.1, 0.115, 0.08); br.rotation.z = sx * -0.12; faceG.add(br); brows.push(br); }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), M(0xe6ab82, 0.6)); nose.position.set(0, -0.02, 0.09); faceG.add(nose);
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.011, 6, 14, Math.PI), dark); smile.rotation.z = Math.PI; smile.position.set(0, -0.07, 0.07);
  const gasp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), dark); gasp.position.set(0, -0.1, 0.075); gasp.scale.set(1, 1.25, 0.5); gasp.visible = false;
  faceG.add(smile, gasp);
  for (const sx of [-1, 1]) { const ch = new THREE.Mesh(new THREE.CircleGeometry(0.04, 12), new THREE.MeshBasicMaterial({ color: 0xff8a8a, transparent: true, opacity: 0.35 })); ch.position.set(sx * 0.17, -0.04, 0.09); ch.rotation.y = sx * 0.5; faceG.add(ch); }
  // badge on a lanyard
  const cord = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.012, 6, 20), M(0xd9534f, 0.6)); cord.rotation.x = Math.PI / 2; cord.position.y = 1.0; cord.scale.set(1, 1.15, 1);
  const lanyard = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.17, 0.02, 2, 0.01), M(0xffffff, 0.4)); lanyard.position.set(0, 0.85, 0.27);
  const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.05), new THREE.MeshBasicMaterial({ color: 0x3a7bd5 })); badge.position.set(0, 0.87, 0.282);
  for (const sx of [-1, 1]) {
    const p = new THREE.Group(); p.position.set(sx * 0.33, 0.95, 0);
    const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.26, 4, 8), shirt); a.position.y = -0.17;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), skin); hand.position.y = -0.36;
    p.add(a, hand); g.add(p); arms.push(p);
  }
  const mug = cup(0, 0, 0); mug.position.set(0, -0.36, 0.08); mug.scale.setScalar(1.2); arms[1].add(mug);
  const hatSlot = new THREE.Group(); hatSlot.position.set(0, 1.29, 0);
  const headG = new THREE.Group(); headG.add(head, hair, hairBun, faceG, hatSlot);
  g.add(torso, belt, neck, collar, headG, cord, lanyard, badge);
  g.userData = { legs, arms, torso, head: headG, shirt: shirt, hatSlot, hairBun, eyes, brows, smile, gasp, face: faceG, blink: rnd(1, 4) };
  shadowify(g); applyLook(g, c, h);
  return g;
}
const TRAIL_NAMES = ['No trail', 'Sparkles', 'Hearts', 'Rainbow', 'Fire', 'Snowflakes'];
let look = (localStorage.getItem('unclaimed_look') || '0,0,0').split(',').map((n, i) => Math.max(0, Math.min(i === 2 ? TRAIL_NAMES.length - 1 : 11, Math.floor(+n) || 0)));
while (look.length < 3) look.push(0);
const player = makePlayer(look[0], look[1]); scene.add(player);
// ground ring under the player so they read clearly
const playerRing = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.55, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x6fe0ff).multiplyScalar(1.6), transparent: true, opacity: 0.85, toneMapped: false, depthWrite: false }));
playerRing.rotation.x = -Math.PI / 2; playerRing.position.y = 0.05; scene.add(playerRing);
// shield bubble: absorbs one hit
const shieldBubble = new THREE.Mesh(new THREE.SphereGeometry(0.95, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4fa3ff).multiplyScalar(1.6), transparent: true, opacity: 0.28, toneMapped: false, depthWrite: false }));
shieldBubble.position.y = 0.75; shieldBubble.visible = false; player.add(shieldBubble);

// ---- character customisation (menu) ----
function saveLook() { localStorage.setItem('unclaimed_look', look.join(',')); applyLook(player, look[0], look[1]); renderLook(); }
function renderLook() {
  const box = $('swatches'); if (!box.children.length) SHIRTS.forEach((c, i) => { const b = document.createElement('button'); b.className = 'sw'; b.style.background = '#' + c.toString(16).padStart(6, '0'); b.setAttribute('aria-label', 'Shirt colour ' + (i + 1)); b.onclick = () => { look[0] = i; saveLook(); }; box.append(b); });
  [...box.children].forEach((b, i) => b.classList.toggle('on', i === look[0]));
  $('hatName').textContent = HAT_NAMES[look[1]]; $('trailName').textContent = TRAIL_NAMES[look[2]];
}
$('hatPrev').onclick = () => { look[1] = (look[1] + HAT_NAMES.length - 1) % HAT_NAMES.length; saveLook(); };
$('hatNext').onclick = () => { look[1] = (look[1] + 1) % HAT_NAMES.length; saveLook(); };
$('trailPrev').onclick = () => { look[2] = (look[2] + TRAIL_NAMES.length - 1) % TRAIL_NAMES.length; saveLook(); };
$('trailNext').onclick = () => { look[2] = (look[2] + 1) % TRAIL_NAMES.length; saveLook(); };
let trailT = 0, trailHue = 0;
function trailFx(dt, moving) { // cosmetic trail behind the player
  const t = look[2]; if (!t || !moving) return;
  trailT -= dt; if (trailT > 0) return; trailT = t === 4 ? 0.025 : 0.04; trailHue = (trailHue + 0.035) % 1;
  const x = player.position.x + rnd(-0.18, 0.18), z = player.position.z + rnd(-0.18, 0.18), y = player.position.y + rnd(0.15, 0.7);
  if (t === 1) emit(_p.set(x, y, z), _v.set(rnd(-0.5, 0.5), rnd(0.2, 1), rnd(-0.5, 0.5)), Math.random() < 0.5 ? 0xffe066 : 0xffffff, 0.07, 0.7, 0, 2.2);
  else if (t === 2) emit(_p.set(x, y + 0.2, z), _v.set(rnd(-0.3, 0.3), rnd(0.8, 1.5), rnd(-0.3, 0.3)), 0xff4d88, 0.12, 0.9, -0.5, 1.8);
  else if (t === 3) emit(_p.set(x, 0.15, z), _v.set(0, 0.2, 0), new THREE.Color().setHSL(trailHue, 0.9, 0.55), 0.14, 0.8, 0, 2);
  else if (t === 4) emit(_p.set(x, 0.2 + rnd(0, 0.3), z), _v.set(rnd(-0.3, 0.3), rnd(0.8, 1.8), rnd(-0.3, 0.3)), Math.random() < 0.5 ? 0xff7a1a : 0xffc02e, 0.11, 0.55, -1, 2);
  else if (t === 5) emit(_p.set(x, y + 0.3, z), _v.set(rnd(-0.3, 0.3), rnd(-0.1, -0.5), rnd(-0.3, 0.3)), 0xffffff, 0.08, 1.1, 0, 1.5);
}
function closePops() { for (const id of ['lbStart', 'lookCard']) $(id).classList.remove('open'); $('lbBtn').classList.remove('on'); $('lookBtn').classList.remove('on'); }
for (const [btn, pop] of [['lbBtn', 'lbStart'], ['lookBtn', 'lookCard']]) $(btn).onclick = () => { const open = !$(pop).classList.contains('open'); closePops(); if (open) { $(pop).classList.add('open'); $(btn).classList.add('on'); if (pop === 'lbStart') loadBoard(); } };
document.addEventListener('pointerdown', e => { if (!e.target.closest('.popcard, #dock')) closePops(); });
renderLook();

// ---------- Pastries ----------
function tagTex(text, bg) {
  return canvasTex(300, 90, (g, w, h) => {
    g.fillStyle = bg; g.beginPath(); g.roundRect(8, 8, w - 16, h - 16, 18); g.fill();
    g.lineWidth = 5; g.strokeStyle = '#fff'; g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(30, h / 2, 7, 0, 7); g.fill();
    g.font = `30px ${fontDisplay}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2 + 10, h / 2 + 3);
  });
}
const tagUnclaimed = new THREE.SpriteMaterial({ map: tagTex('UNCLAIMED', '#d62f3f'), toneMapped: false, depthWrite: false });
const tagClaimed = new THREE.SpriteMaterial({ map: tagTex('CLAIMED', '#1faa63'), toneMapped: false, depthWrite: false });

function addFace(parent, y, z, s) {
  const f = new THREE.Group(); f.position.set(0, y, z); f.scale.setScalar(s);
  const eyes = new THREE.Group(); f.add(eyes);
  const white = M(0xffffff, 0.25), black = new THREE.MeshBasicMaterial({ color: 0x140c0a });
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), white); e.position.set(sx * 0.19, 0, 0); e.scale.z = 0.75;
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), black); p.position.set(sx * 0.19 - sx * 0.015, -0.015, 0.085);
    const gl = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })); gl.position.set(sx * 0.19 - sx * 0.015 + 0.02, 0.02, 0.13);
    eyes.add(e, p, gl);
    const brow = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.055, 0.06, 2, 0.02), black); brow.position.set(sx * 0.19, 0.17, 0.03); brow.rotation.z = sx * 0.5; f.add(brow);
  }
  const mouth = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.09, 0.06, 2, 0.03), black); mouth.position.set(0, -0.2, 0.03);
  const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.02), white); t1.position.set(-0.07, -0.17, 0.065);
  const t2 = t1.clone(); t2.position.x = 0.07;
  f.add(mouth, t1, t2); parent.add(f);
  return eyes;
}
function makeEnemy(type) {
  const t = TYPES[type], R = t.r, g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  let eyes;
  if (type === 'bun' || type === 'megabun') {
    const R = 0.62, host = new THREE.Group(); host.scale.setScalar(t.r / 0.62); inner.add(host); // the mega bun is the same bun, scaled up
    const dough = new THREE.Mesh(new THREE.SphereGeometry(R, 40, 24), M(0xd9964f, 0.55)); dough.scale.y = 0.7; dough.position.y = 0.2;
    const pts = [];
    for (let a = 0.4; a < Math.PI * 4; a += 0.18) { const r = a / (Math.PI * 4) * R * 0.72, y = 0.2 + R * 0.7 * Math.sqrt(Math.max(0, 1 - (r / R) ** 2)) + 0.025; pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)); }
    const swirl = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 140, 0.05, 8), M(0x7a3d1c, 0.45));
    host.add(dough, swirl);
    for (let i = 0; i < 16; i++) { const a = rnd(0, 6.28), r = rnd(0.1, 0.5) * R, p = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), M(0xffffff, 0.3)); p.position.set(Math.cos(a) * r, 0.2 + R * 0.7 * Math.sqrt(1 - (r / R) ** 2) + 0.03, Math.sin(a) * r); host.add(p); }
    eyes = addFace(host, 0.38, R * 0.8, 1.0);
  } else if (type === 'wiener') {
    const body = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.42, 0.9, 5, 0.12), M(0xe2a95a, 0.55)); body.position.y = 0.21;
    const jam = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.07, 20), M(0xc0182c, 0.15, 0, 0.9)); jam.position.y = 0.44;
    inner.add(body, jam);
    for (const s of [-1, 1]) { const ic = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.025, 0.05, 2, 0.01), M(0xffffff, 0.3)); ic.position.y = 0.43; ic.rotation.y = s * Math.PI / 4; inner.add(ic); }
    eyes = addFace(inner, 0.2, 0.46, 0.85);
  } else if (type === 'semla') { // cardamom bun, whipped cream, almond-paste lid dusted with sugar
    const bunb = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 18), M(0xe6b36e, 0.55)); bunb.scale.set(1, 0.55, 1); bunb.position.y = 0.2;
    const cream = new THREE.Mesh(new THREE.SphereGeometry(0.4, 24, 14), M(0xfffaf0, 0.4)); cream.scale.set(1, 0.7, 1); cream.position.y = 0.46;
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.42, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2.4), M(0xd9b77a, 0.6)); lid.scale.set(1, 0.5, 1); lid.position.y = 0.58;
    const sugar = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), M(0xffffff, 0.9)); sugar.scale.set(1, 0.3, 1); sugar.position.y = 0.75;
    inner.add(bunb, cream, lid, sugar);
    for (const sx of [-1, 1]) { const ear = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), M(0xd9b77a, 0.6)); ear.position.set(sx * 0.36, 0.7, 0); inner.add(ear); }
    eyes = addFace(inner, 0.4, 0.44, 0.8);
  } else if (type === 'kladd') {
    const body = new THREE.Mesh(new RoundedBoxGeometry(1.45, 0.85, 1.45, 5, 0.14), M(0x3a1d12, 0.8)); body.position.y = 0.42;
    const dust = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: canvasTex(128, 128, (c, w, h) => { for (let i = 0; i < 700; i++) { c.fillStyle = `rgba(255,248,235,${rnd(0.3, 0.95)})`; c.fillRect(Math.random() * w, Math.random() * h, rnd(1, 3), rnd(1, 3)); } }) }));
    dust.rotation.x = -Math.PI / 2; dust.position.y = 0.865;
    const berry = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), M(0xd0183a, 0.25, 0, 0.8)); berry.position.set(0.25, 0.95, -0.15);
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), M(0x3a9a3a, 0.6)); leaf.scale.y = 0.4; leaf.position.set(0.25, 1.08, -0.15);
    inner.add(body, dust, berry, leaf);
    eyes = addFace(inner, 0.42, 0.74, 1.15);
  } else { // princess cake (and the giant boss version, k scales the details)
    const k = R / 0.85;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.02, R * 1.02, 0.24 * k, 48), M(0xf6e7c4, 0.6)); base.position.y = 0.12 * k;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), M(0x9fd36c, 0.5)); dome.position.y = 0.24 * k; dome.scale.y = 0.95;
    const rose = new THREE.Mesh(new THREE.SphereGeometry(0.13 * k, 14, 10), M(0xf27ea8, 0.4)); rose.position.y = 0.24 * k + R * 0.95 + 0.05 * k;
    inner.add(base, dome, rose);
    for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28, p = new THREE.Mesh(new THREE.SphereGeometry(0.07 * k, 8, 6), M(0xff9cc0, 0.4)); p.position.set(Math.cos(a) * 0.1 * k, rose.position.y - 0.02 * k, Math.sin(a) * 0.1 * k); inner.add(p); }
    if (type === 'boss') { // crown of cream blobs around the base
      for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28, p = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), M(0xffffff, 0.5)); p.position.set(Math.cos(a) * R * 0.98, 0.26, Math.sin(a) * R * 0.98); inner.add(p); }
    }
    eyes = addFace(inner, 0.5 * k, R * 0.88, 1.2 * k);
  }
  // stubby legs + gloved arms (every pastry has a little personality)
  const LIMB = { bun: [0.66, 0.3, 0.26, 0.62, 0xd9964f, 0.36], megabun: [0.66, 0.3, 0.26, 0.62, 0xd9964f, 0.36], wiener: [0.55, 0.22, 0.22, 0.5, 0xe2a95a, 0.16],
    semla: [0.56, 0.3, 0.2, 0.55, 0xe6b36e, 0.26], kladd: [0.86, 0.4, 0.36, 0.8, 0x4a2618, 0.2], princess: [0.9, 0.36, 0.36, 0.85, 0x9fd36c, 0.2], boss: [0.9, 0.36, 0.36, 0.85, 0x9fd36c, 0.2] }[type];
  const [lax, lay, llx, lbase, lcol, llift] = LIMB, lk = R / lbase, lift = llift * lk;
  const armMat = M(lcol, 0.6), glove = M(0xffffff, 0.35), shoeM = M(0x4a2a18, 0.55), arms = [], legs = [];
  for (const sx of [-1, 1]) {
    const arm = new THREE.Group(); arm.position.set(sx * lax * lk, lay * lk, 0.02 * lk);
    const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.06 * lk, 0.2 * lk, 4, 8), armMat); a.position.y = -0.14 * lk;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.1 * lk, 10, 8), glove); hand.position.y = -0.3 * lk;
    arm.add(a, hand); arm.rotation.z = sx * 0.2; inner.add(arm); arms.push(arm);
    const leg = new THREE.Group(); leg.position.set(sx * llx * lk, lift, 0.04 * lk);
    const lg = new THREE.Mesh(new THREE.CapsuleGeometry(0.07 * lk, Math.max(0.02, lift - 0.12 * lk), 4, 8), armMat); lg.position.y = -lift / 2 - 0.02 * lk;
    const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.11 * lk, 10, 8), shoeM); shoe.scale.set(1, 0.6, 1.4); shoe.position.set(0, -lift + 0.04 * lk, 0.06 * lk);
    leg.add(lg, shoe); g.add(leg); legs.push(leg);
  }
  if (mapIdx === 1) { // christmas party: everyone wears a santa hat
    const top = { bun: 0.634 * R / 0.62, megabun: 0.634 * R / 0.62, wiener: 0.5, semla: 0.8, kladd: 0.9 }[type] ?? (0.24 * (R / 0.85) + R * 0.95), hs = 0.7 + R * 0.6;
    const hat = new THREE.Group(); hat.position.set(0, top - 0.04 * hs, -0.04 * hs); hat.rotation.set(-0.22, 0, 0.3);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.3 * hs, 0.55 * hs, 16), M(0xd7263d, 0.7)); cone.position.y = 0.27 * hs;
    const brim = new THREE.Mesh(new THREE.TorusGeometry(0.3 * hs, 0.07 * hs, 8, 20), M(0xffffff, 0.9)); brim.rotation.x = Math.PI / 2;
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.09 * hs, 10, 8), M(0xffffff, 0.9)); pom.position.set(0.1 * hs, 0.52 * hs, 0);
    hat.add(cone, brim, pom); inner.add(hat);
  }
  shadowify(g);
  const tag = new THREE.Sprite(tagUnclaimed); tag.scale.set(1.5, 0.45, 1); tag.position.y = R + 1.0 + lift; g.add(tag);
  const mats = []; g.traverse(o => { if (o.isMesh && o.material.emissive) mats.push(o.material); });
  g.userData = { type, r: R, inner, eyes, tag, mats, lift, limbs: { arms, legs }, spawn: 0, sleep: 0, phase: rnd(0, 6), blink: rnd(1, 4), claimedShown: false, crumbT: 0, ch: 0, cht: 3, cdx: 0, cdz: 0 };
  return g;
}

// ---------- Pickups ----------
const coinTex = canvasTex(256, 256, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, 128); gr.addColorStop(0, '#fff2b0'); gr.addColorStop(1, '#f0a81c');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#a8650c'; g.lineWidth = 14; g.beginPath(); g.arc(128, 128, 112, 0, 7); g.stroke();
  g.fillStyle = '#7a4208'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `62px ${fontDisplay}`; g.fillText('CLAIM', 128, 112);
  g.font = `38px ${fontDisplay}`; g.fillText('IT!', 128, 168);
});
function makePickup(kind) {
  const g = new THREE.Group(), floating = new THREE.Group(); g.add(floating);
  if (mapIdx === 1) { // christmas party: pickups are presents, colour-coded like their rings
    const c1 = kind === 'coffee' ? 0xe0a02c : kind === 'shield' ? 0x4f8cff : 0x2fbf6a, c2 = kind === 'coffee' ? 0x7a3d1c : 0xffffff;
    const box = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.5, 0.62, 3, 0.04), M(c1, 0.4)); box.position.y = -0.05;
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.52, 0.64), M(c2, 0.4)); r1.position.y = -0.05;
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.52, 0.12), M(c2, 0.4)); r2.position.y = -0.05;
    floating.add(box, r1, r2);
    for (const sx of [-1, 1]) { const loop = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.035, 8, 14), M(c2, 0.4)); loop.position.set(sx * 0.1, 0.27, 0); loop.rotation.y = Math.PI / 2 + sx * 0.5; floating.add(loop); }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), M(c2, 0.4)); knot.position.y = 0.23; floating.add(knot);
  } else if (kind === 'coffee') {
    const c = cup(0, 0, 0); c.scale.setScalar(2.6); c.position.y = -0.1; floating.add(c);
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.02, 24), M(0xffffff, 0.3)); s.position.y = -0.1; floating.add(s);
  } else if (kind === 'shield') { // glowing blue shield badge
    const sh = new THREE.Shape(); sh.moveTo(0, 0.5); sh.bezierCurveTo(0.5, 0.45, 0.5, 0.45, 0.45, 0); sh.bezierCurveTo(0.4, -0.35, 0.15, -0.5, 0, -0.62); sh.bezierCurveTo(-0.15, -0.5, -0.4, -0.35, -0.45, 0); sh.bezierCurveTo(-0.5, 0.45, -0.5, 0.45, 0, 0.5);
    const badge = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.08, bevelEnabled: false }), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4fa3ff).multiplyScalar(1.5), toneMapped: false }));
    badge.position.z = -0.04; floating.add(badge);
  } else {
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 40), [new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf0a81c).multiplyScalar(1.4), toneMapped: false }), new THREE.MeshBasicMaterial({ map: coinTex, toneMapped: false }), new THREE.MeshBasicMaterial({ map: coinTex, toneMapped: false })]);
    coin.rotation.x = Math.PI / 2; floating.add(coin);
  }
  const color = kind === 'coffee' ? 0xffc27a : kind === 'shield' ? 0x4fa3ff : 0x35e68f;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.6, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2), transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; g.add(ring);
  g.userData = { kind, floating, ring, age: 0, color };
  shadowify(floating);
  return g;
}

// ---------- Game state ----------
const keys = {};
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') { if (e.code === 'Enter' && state === 'menu') start(); return; } // typing a name
  keys[e.code] = true;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if ((e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') && (state === 'play' || state === 'mp') && !paused && !e.repeat) dashQueued = true;
  if (e.code === 'Escape' && state === 'mp') leaveArena();
  if (state === 'mp' && /^Digit[1-5]$/.test(e.code)) sendChat(+e.code.slice(5) - 1);
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  if ((e.code === 'Enter' || e.code === 'Space') && (state === 'menu' || state === 'over') && !over_lock) start();
});
addEventListener('keyup', e => { keys[e.code] = false; });
const touch = { active: false, sx: 0, sy: 0, dx: 0, dy: 0 };
const stick = $('stick');
addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch' || (state !== 'play' && state !== 'mp')) return;
  touch.active = true; touch.sx = e.clientX; touch.sy = e.clientY; touch.dx = touch.dy = 0;
  stick.style.display = 'block'; stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px';
});
addEventListener('pointermove', e => {
  if (!touch.active) return;
  touch.dx = (e.clientX - touch.sx) / 50; touch.dy = (e.clientY - touch.sy) / 50;
  const k = Math.min(1, Math.hypot(touch.dx, touch.dy) || 1) / (Math.hypot(touch.dx, touch.dy) || 1);
  stick.firstElementChild.style.transform = `translate(${touch.dx * 28 * k}px, ${touch.dy * 28 * k}px)`;
});
addEventListener('pointerup', () => { touch.active = false; touch.dx = touch.dy = 0; stick.style.display = 'none'; });

let enemies = [], pickups = [];
let state = 'menu', over_lock = false;
let t = 0, time = 0, claims = 0, score = 0;
let best = 0; // personal best on the selected solo map
const savedMap = localStorage.getItem('unclaimed_map'); // first visit: the Christmas map
let soloMap = savedMap === null ? 1 : Math.min(MAPS.length - 1, Math.max(0, Math.floor(+savedMap || 0)));
const bestKey = m => 'unclaimed_best_m' + m;
const loadBest = () => { best = +localStorage.getItem(bestKey(soloMap)) || (soloMap === 0 ? +localStorage.getItem('unclaimed_best_v2') || 0 : 0); };
loadBest();
let shield = false, boost = 0, freeze = 0, nextEnemy = 0, nextPickup = 0, nextTaunt = 0, shake = 0, killer = '', boostMax = 4, freezeMax = 3.2;
let bubbleTimer = 0, dustT = 0, facing = 0;
let prevSpd = 0, stepDist = 0;
const DASH_CD = 2.4;
let bossType = 'boss', bossCount = 0;
const BOSS_BANNER = { boss: 'THE GIANT PRINCESS CAKE IS COMING', megabun: 'THE MEGA CINNAMON BUN IS COMING' };
const BOSS_ARRIVED = { boss: 'The giant princess cake has entered the kitchen.', megabun: 'The mega cinnamon bun is here. Watch for the wind-up!' };
function bossWarning(type) { $('warning').querySelector('span').textContent = BOSS_BANNER[type] || BOSS_BANNER.boss; $('warning').classList.add('on'); }

// cleaning cart: a moving obstacle (same motion formula as the arena server)
const CART_AT = 30, cartX = tm => 6.4 * Math.cos((tm - CART_AT) * 0.5);
const cartObs = { kind: 'cart', x: 6.4, z: 1.0, w: 2.0, d: 1.0 };
let cartOn = false;
const cartGroup = (() => {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(2.0, 0.7, 0.9, 3, 0.07), M(0xe8c43a, 0.45)); body.position.y = 0.62;
  const tray = new THREE.Mesh(new RoundedBoxGeometry(2.05, 0.08, 0.95, 2, 0.03), M(0x9aa3b0, 0.3, 0.6)); tray.position.y = 0.99;
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.42, 20), M(0x3a7ab5, 0.4)); bucket.position.set(0.55, 1.24, 0);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.02, 20), M(0x9ad8ff, 0.1)); water.position.set(0.55, 1.43, 0);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 8), M(0x8a5a35, 0.7)); handle.position.set(-0.55, 1.75, 0.1); handle.rotation.z = 0.25;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), M(0xe7e0d0, 0.9)); head.scale.set(1.3, 0.7, 1); head.position.set(-0.43, 1.12, 0.1);
  g.add(body, tray, bucket, water, handle, head);
  for (const [x, z] of [[-0.75, 0.38], [0.75, 0.38], [-0.75, -0.38], [0.75, -0.38]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.1, 14), M(0x1c1c20, 0.8)); w.rotation.x = Math.PI / 2; w.position.set(x, 0.13, z); g.add(w);
  }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.5), new THREE.MeshStandardMaterial({
    map: canvasTex(384, 128, (c, w, h) => { c.fillStyle = '#ffd21f'; c.fillRect(0, 0, w, h); c.fillStyle = '#1b1b1b'; for (let x = -h; x < w; x += 44) { c.beginPath(); c.moveTo(x, h); c.lineTo(x + 22, h); c.lineTo(x + 22 + h * 0.5, 0); c.lineTo(x + h * 0.5, 0); c.fill(); } c.fillStyle = '#ffd21f'; c.fillRect(70, 26, w - 140, 76); c.fillStyle = '#111'; c.font = `900 40px ${fontDisplay}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('WET FLOOR', w / 2, h / 2 + 2); }), roughness: 0.6 }));
  sign.position.set(0, 0.62, 0.455);
  g.add(sign); g.visible = false; scene.add(g); return shadowify(g);
})();
function setCart(on) {
  if (on) { const L = MAPS[Math.max(0, mapIdx)].lanes; cartObs.z = L[(state === 'mp' ? mp.round : ventSeed) % L.length]; } // a different lane each round
  if (on === cartOn) return;
  cartOn = on; cartGroup.visible = on;
  const i = OBSTACLES.indexOf(cartObs);
  if (on && i < 0) OBSTACLES.push(cartObs); else if (!on && i >= 0) OBSTACLES.splice(i, 1);
}
// steam vent by the coffee machine: telegraphed, then a lethal blast (same timing formula on the arena server)
const VENT = { x: 6.2, z: -3.1, r: 2.3, at: 20, every: 18 };
const ventPhase = tm => { if (tm < VENT.at) return 0; const c = (tm - VENT.at) % VENT.every; return c >= 13.5 && c < 15.5 ? 1 : c >= 15.5 && c < 16.7 ? 2 : 0; };
// steam vent: a new random spot every cycle, derived from (seed, cycle) so solo, the arena server and every client agree
function ventSpot(seed, cycle, obs) {
  let a = (seed * 7919 + cycle * 104729 + 12345) >>> 0;
  const rng = () => { a = (a + 0x6D2B79F5) >>> 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  for (let i = 0; i < 40; i++) {
    const x = (rng() * 2 - 1) * (obs.hx - 2), z = (rng() * 2 - 1) * (obs.hz - 1.6);
    if (Math.hypot(x, z) < 2.5 || obs.some(o => Math.abs(x - o.x) < o.w / 2 + 0.6 && Math.abs(z - o.z) < o.d / 2 + 0.6)) continue;
    return { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 };
  }
  return { x: 6, z: -3 };
}
let ventSeed = 1;
function ventSync(tm) { if (tm < VENT.at) return; const v = ventSpot(state === 'mp' ? mp.round : ventSeed, Math.floor((tm - VENT.at) / VENT.every), MAPS[Math.max(0, mapIdx)].obs); VENT.x = v.x; VENT.z = v.z; ventMesh.position.set(v.x, heightAt(v.x, v.z), v.z); }
let ventLast = 0, ventSteam = 0, ventWarned = false;
const ventMesh = (() => {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(VENT.r, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff5a2a).multiplyScalar(1.6), transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(VENT.r - 0.12, VENT.r, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe066).multiplyScalar(2), transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  for (const m of [disc, ring]) { m.rotation.x = -Math.PI / 2; m.position.y = 0.03; g.add(m); }
  g.userData = { disc, ring }; g.position.set(VENT.x, 0, VENT.z); g.visible = false; scene.add(g); return g;
})();
function ventTick(dt) {
  const vt = state === 'mp' ? (mp.phase === 'play' ? mp.tm + (performance.now() - mp.tmAt) / 1000 : -1) : state === 'play' ? t : -1;
  const vp = vt >= 0 ? ventPhase(vt) : 0;
  if (vp > 0) ventSync(vt);
  if (vp !== ventLast) {
    if (vp === 1) { sfx.hiss(); if (!ventWarned) { ventWarned = true; say('A steam pipe is building up pressure…', 2.6); } }
    if (vp === 2) { sfx.blast(); shake = Math.max(shake, 0.45); }
    ventLast = vp;
  }
  ventMesh.visible = vp > 0;
  if (vp > 0) {
    const u = ventMesh.userData, pulse = Math.sin(time * (vp === 1 ? 16 : 30));
    u.disc.material.opacity = vp === 1 ? 0.22 + pulse * 0.1 : 0.75; u.ring.material.opacity = vp === 1 ? 0.6 + pulse * 0.3 : 1;
    ventSteam += dt * (vp === 2 ? 90 : 14);
    while (ventSteam > 1) {
      ventSteam--; const a = rnd(0, 6.28), r = Math.sqrt(Math.random()) * VENT.r * (vp === 2 ? 0.95 : 0.5);
      emit(_p.set(VENT.x + Math.cos(a) * r, 0.1 + ventMesh.position.y, VENT.z + Math.sin(a) * r), _v.set(rnd(-0.3, 0.3), vp === 2 ? rnd(4, 7) : rnd(1, 2), rnd(-0.3, 0.3)), vp === 2 ? 0xffffff : 0xdddddd, vp === 2 ? 0.2 : 0.1, vp === 2 ? 0.9 : 1.2, -1, 1);
    }
  }
}
// coffee spills: slippery puddles that make you slide
let spills = [], svx = 0, svz = 0, wasSpill = false, nextSpill = 18, nextBoss = 60, bossPending = 0, slow = 0, overT = 0, spillWarned = false;
const killerPos = new THREE.Vector3(), zoomPos = new THREE.Vector3(), zoomLook = new THREE.Vector3();
const spillTex = canvasTex(256, 256, (g, w, h) => {
  g.beginPath();
  for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2, r = 100 + Math.sin(a * 3 + 1) * 14 + Math.sin(a * 5) * 9, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r; i ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.closePath();
  const gr = g.createRadialGradient(100, 100, 10, 128, 128, 125); gr.addColorStop(0, '#6a3a1c'); gr.addColorStop(1, '#2a1307');
  g.fillStyle = gr; g.fill();
  g.fillStyle = 'rgba(255,235,200,.3)'; g.beginPath(); g.ellipse(92, 90, 34, 14, -0.6, 0, 7); g.fill();
  g.fillStyle = 'rgba(255,235,200,.18)'; g.beginPath(); g.ellipse(160, 168, 18, 8, 0.5, 0, 7); g.fill();
});
function mkSpill(x, z, r) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2.3, r * 2.3), new THREE.MeshBasicMaterial({ map: spillTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.rotation.set(-Math.PI / 2, 0, rnd(0, 6.28)); m.position.set(x, 0.025 + heightAt(x, z), z); m.scale.setScalar(0.001);
  scene.add(m); const s = { m, x, z, r: r * 0.9, age: 0, life: 16 }; spills.push(s); return s;
}
function addSpill() {
  const r = grnd(1.0, 1.35), pos = freeSpot(r, player.position, 3.5);
  mkSpill(pos.x, pos.z, r);
}
let dashFromDeck = false, dashT = 0, dashCD = 0, dashQueued = false, lastDX = 0, lastDZ = 1, bonus = 0, pvx = 0, pvz = 0, dangerLevel = 0, paused = false;

function popup(text, pos, cls = '') { // floating text anchored to a world position
  const v = new THREE.Vector3(pos.x, 1.7, pos.z).project(camera), d = document.createElement('div');
  d.className = 'pop ' + cls; d.textContent = text;
  d.style.left = ((v.x * 0.5 + 0.5) * innerWidth) + 'px'; d.style.top = ((-v.y * 0.5 + 0.5) * innerHeight) + 'px';
  document.body.append(d); setTimeout(() => d.remove(), 1100);
}
function togglePause() {
  if (state !== 'play') return;
  paused = !paused; $('pause').classList.toggle('hidden', !paused);
  if (actx) paused ? actx.suspend() : actx.resume();
}
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play' && !paused) togglePause(); });
$('pause').onclick = togglePause;
$('muteBtn').onclick = toggleMute; $('muteBtn').textContent = muted ? '🔇' : '🔊';
const dashBtn = $('dashBtn');
dashBtn.addEventListener('pointerdown', e => { e.stopPropagation(); dashQueued = true; });

const bestText = () => best ? `BEST ${best}` : '';
$('best').textContent = bestText(); $('startBest').textContent = best ? `Your best: ${best}` : '';

function say(text, dur = 2.6, good = false) {
  const b = $('bubble'); b.textContent = text; b.classList.toggle('good', good); b.classList.add('show'); bubbleTimer = dur;
}
function addEnemy(type, at, sleep = 0) {
  const g = makeEnemy(type);
  g.position.copy(at || freeSpot(TYPES[type].r, player.position, 8));
  if (sleep > 0) { g.userData.sleep = sleep; g.userData.eyes.scale.y = 0.08; }
  else { g.userData.spawn = 0.55; g.scale.setScalar(0.001); burst(g.position, 14, [0xffd9a0, 0xff7aa8, 0xffffff], 3, 0.08, 0.8, 1.6, 8); }
  scene.add(g); enemies.push(g); return g;
}
function addPickup() {
  if (pickups.length >= 2) return;
  const rr = gRng(), p = makePickup(rr < 0.4 ? 'coffee' : rr < 0.75 ? 'claim' : 'shield');
  p.position.copy(freeSpot(0.6)); p.position.y = heightAt(p.position.x, p.position.z); p.scale.setScalar(0.001); scene.add(p); pickups.push(p);
}
function resetWorld(sleep) {
  for (const e of enemies) scene.remove(e);
  for (const p of pickups) scene.remove(p);
  for (const s of spills) scene.remove(s.m);
  enemies = []; pickups = []; spills = []; setCart(false);
  player.position.set(0, 0, 4.4); facing = Math.PI; player.rotation.y = facing; // face the platter
  addEnemy('bun', new THREE.Vector3(0, 0.07, 0), sleep);
}
// ---------- Name + global leaderboard ----------
const API = '/api/scores';
const cleanName = s => String(s || '').replace(/[<>\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 12);
let myName = cleanName(localStorage.getItem('unclaimed_name'));
$('nameInput').value = myName;

function renderBoard(el, top, me) {
  el.replaceChildren();
  const note = txt => { const li = document.createElement('li'); li.className = 'note'; li.textContent = txt; el.append(li); };
  if (!top) return note('Leaderboard offline');
  if (!top.length) return note('No claims yet. Be the first.');
  top.forEach((e, i) => {
    const li = document.createElement('li');
    if (me && e.name.toLowerCase() === me.toLowerCase()) li.className = 'me';
    for (const txt of [i + 1, e.name, e.score]) { const s = document.createElement('span'); s.textContent = txt; li.append(s); }
    el.append(li);
  });
  const mine = el.querySelector('.me'); if (mine) el.scrollTop = Math.max(0, mine.offsetTop - el.clientHeight / 2 + mine.offsetHeight / 2);
}
let lbTab = 'solo';
function boardTitle(el) { const n = lbTab === 'solo' ? MAPS[soloMap].name : lbTab === 'daily' ? 'Daily ' + dailyDate : 'Arena'; el.textContent = 'TOP UNCLAIMERS · ' + n.toUpperCase(); }
function loadBoard() { boardTitle($('lbStartTitle')); return lbTab === 'arena' ? loadArenaRecords() : loadSoloBoard(lbTab === 'daily' ? dailyDate : null); }
async function loadArenaRecords() {
  if (!ARENA_HTTP) return renderBoard($('lbStartList'), null);
  try {
    const r = await fetch(`${ARENA_HTTP}/records?room=${encodeURIComponent(ROOM)}`); if (!r.ok) throw new Error(r.status);
    renderBoard($('lbStartList'), (await r.json()).top, myName);
  } catch { renderBoard($('lbStartList'), null); }
}
async function loadSoloBoard(day) {
  try {
    const r = await fetch(day ? `${API}?daily=${day}` : `${API}?map=${soloMap}`); if (!r.ok) throw new Error(r.status);
    renderBoard($('lbStartList'), (await r.json()).top, myName);
  } catch { renderBoard($('lbStartList'), null); }
}
async function submitScore(name, sc, time, cl, bn, day) {
  $('lbOverTitle').textContent = 'TOP UNCLAIMERS · ' + (day ? 'DAILY ' + day : MAPS[soloMap].name.toUpperCase());
  $('rankLine').textContent = 'Submitting…'; renderBoard($('lbOverList'), []);
  try {
    const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, score: sc, time: +time.toFixed(1), claims: cl, bonus: bn, daily: day || undefined, map: day ? undefined : soloMap }) });
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    $('rankLine').textContent = d.rank ? `YOU ARE #${d.rank} ON THE LIST` : '';
    renderBoard($('lbOverList'), d.top, name);
  } catch { $('rankLine').textContent = ''; renderBoard($('lbOverList'), null); }
}
loadBoard();

function ensureName() {
  const nm = cleanName($('nameInput').value) || myName;
  if (!nm) { const i = $('nameInput'); i.classList.remove('err'); void i.offsetWidth; i.classList.add('err'); i.focus(); return false; }
  myName = nm; $('nameInput').value = nm; localStorage.setItem('unclaimed_name', nm); return true;
}

function start() {
  if (!ensureName()) return;
  $('nameInput').blur(); menuUI(false);
  if (daily) { gRng = mulberry32(dailySeed); setMap(dailyDay % MAPS.length); } else { gRng = Math.random; setMap(soloMap); }
  resetWorld(2.4);
  player.visible = true; playerRing.visible = true;
  $('dashLabel').innerHTML = 'DASH <kbd>SPACE</kbd>';
  paused = false; $('pause').classList.add('hidden'); if (actx) actx.resume();
  dashT = dashCD = 0; dashQueued = false; bonus = 0; dangerLevel = 0; startMusic();
  bossCount = 0; svx = svz = 0; wasSpill = false; nextSpill = 18; nextBoss = 60; bossPending = 0; slow = 0; overT = 0; spillWarned = false; ventWarned = false; ventSeed = daily ? dailySeed : 1 + Math.floor(Math.random() * 1e6); ventLast = 0; $('warning').classList.remove('on');
  t = 0; claims = 0; score = 0; boost = freeze = 0; shield = false; ventCD = 0; ventLock = true; ventHinted = false; iceHinted = false; ventBusy = 0; player.scale.setScalar(1); nextEnemy = 14; nextPickup = 6; nextTaunt = 7; shake = 0; killer = '';
  $('start').classList.add('hidden'); $('over').classList.add('hidden'); $('hud').classList.remove('hidden');
  state = 'play'; sfx.start();
  say('The last one. Unclaimed since 9:00.', 2.2);
  setTimeout(() => { if (state === 'play') say('…it just opened its eyes.', 2); }, 1700);
}
function gameOver() {
  state = 'over'; over_lock = true; shake = 0.7; sfx.over(); slow = 0.9; overT = 0; $('warning').classList.remove('on');
  burst(_p.set(player.position.x, 0.8, player.position.z), 40, [0xc58a4a, 0xe0b070, 0x7a3d1c, 0xffffff], 7, 0.12, 1.2, 1.2);
  player.visible = false; playerRing.visible = false;
  const isBest = !daily && score > best;
  if (isBest) { best = score; localStorage.setItem(bestKey(soloMap), String(best)); }
  $('best').textContent = bestText(); $('startBest').textContent = `Your best: ${best}`;
  $('oScore').textContent = score; $('oTime').textContent = t.toFixed(1) + 's'; $('oClaims').textContent = claims;
  $('overKiller').textContent = `Claimed by: ${killer}`;
  $('newBest').textContent = isBest ? '★ NEW BEST ★' : '';
  $('bubble').classList.remove('show'); $('hud').classList.add('hidden');
  stopMusic(); dangerLevel = 0;
  shareText = daily ? `Daily challenge ${dailyDate} in UNCLAIMED: I survived ${t.toFixed(1)}s and scored ${score}. Same pastries for everyone today. Beat me!` : `I survived ${t.toFixed(1)}s and scored ${score} in UNCLAIMED — the last pastry in the office chased me down. Can you beat it?`;
  submitScore(myName, score, t, claims, bonus, daily ? dailyDate : null);
  setTimeout(() => { $('over').classList.remove('hidden'); setTimeout(() => { over_lock = false; }, 500); }, 900);
}
let shareText = '';
$('shareBtn').onclick = async () => {
  const url = location.origin + location.pathname, b = $('shareBtn');
  try {
    if (navigator.share) await navigator.share({ title: 'UNCLAIMED', text: shareText, url });
    else { await navigator.clipboard.writeText(`${shareText} ${url}`); b.textContent = 'COPIED!'; setTimeout(() => { b.textContent = 'SHARE'; }, 1600); }
    sfx.share();
  } catch (e) { /* share cancelled */ }
};
function menuUI(on) { for (const id of ['lbStart', 'lookCard', 'dock']) $(id).style.display = on ? '' : 'none'; if (!on) closePops(); else fitMenu(); }
// the main menu always fits: if the content is taller than the screen, shrink it (CSS zoom keeps layout and centring correct)
let menuZ = 1;
function fitMenu() {
  const inner = $('menuInner'), st = getComputedStyle($('start'));
  const desktop = innerWidth > 900;
  const avail = innerHeight - parseFloat(st.paddingTop) - parseFloat(st.paddingBottom);
  const need = ($('menuHead').getBoundingClientRect().height + document.querySelector('#start .bottom').getBoundingClientRect().height) / menuZ + (desktop ? 26 : 14);
  const z = Math.max(0.4, Math.min(1, avail / need));
  if (Math.abs(z - menuZ) > 0.005) { menuZ = z; inner.style.zoom = z; inner.style.setProperty('--z', z); }
}
addEventListener('resize', fitMenu); setInterval(() => { if (state === 'menu') fitMenu(); }, 400); fitMenu();
function markMap() { document.querySelectorAll('#mapPick button').forEach(b => b.classList.toggle('on', b.dataset.m === 'd' ? daily : !daily && +b.dataset.m === soloMap)); }
document.querySelectorAll('#mapPick button').forEach(b => { b.onclick = () => {
  if (b.dataset.m === 'd') { daily = true; if (state === 'menu') { setMap(dailyDay % MAPS.length); resetWorld(Infinity); } lbTab = 'daily'; }
  else { daily = false; soloMap = +b.dataset.m; localStorage.setItem('unclaimed_map', String(soloMap)); if (state === 'menu') { setMap(soloMap); resetWorld(Infinity); } if (lbTab === 'daily') lbTab = 'solo'; loadBest(); $('best').textContent = bestText(); $('startBest').textContent = best ? `Your best: ${best}` : ''; }
  markMap(); document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x.dataset.tab === lbTab)); $('lbStartList').replaceChildren(); loadBoard();
}; });
markMap();
$('startBtn').onclick = start;
$('againBtn').onclick = () => { if (!over_lock) start(); };
$('menuBtn').onclick = () => { // back to the main menu from the claimed screen
  if (over_lock) return;
  state = 'menu'; stopMusic(); startMusic(true); dangerLevel = 0; boost = freeze = 0;
  $('over').classList.add('hidden'); $('start').classList.remove('hidden'); menuUI(true); $('hud').classList.add('hidden');
  player.visible = true; playerRing.visible = true; $('bubble').classList.remove('show');
  setMap(menuMap()); resetWorld(Infinity); loadBoard();
};

// ---------- Logic update (play only) ----------
// player input, dash, spill sliding and wall/obstacle collision (shared by single player and the arena)
// ---------- Vent grates: step on one, sink down, rise up at another (cooldown). A way to escape.
const VENT_CD = 7, VENT_DOWN = 0.55, VENT_UP = 0.6;
let ventCD = 0, ventLock = true, ventHinted = false, ventBusy = 0, ventAnimT = 0, ventExit = null, ventIconT = 0; // ventBusy: 0 idle, 1 sinking, 2 rising (invulnerable)
const grateGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x6fe0ff).multiplyScalar(1.5), toneMapped: false });
const ventCv = document.createElement('canvas'); ventCv.width = ventCv.height = 128;
const ventTex = new THREE.CanvasTexture(ventCv), ventSpriteMat = new THREE.SpriteMaterial({ map: ventTex, transparent: true, depthWrite: false, toneMapped: false });
function drawVentIcon(prog) { // prog 1 = ready (chevrons), < 1 = charging ring
  const c = ventCv.getContext('2d'); c.clearRect(0, 0, 128, 128); c.lineCap = 'round'; c.lineJoin = 'round'; c.shadowColor = '#6fe0ff'; c.shadowBlur = 14;
  if (prog >= 1) {
    c.globalAlpha = 0.75 + 0.25 * Math.sin(time * 4); c.strokeStyle = '#bdf2ff'; c.lineWidth = 11;
    for (const y of [40, 68]) { c.beginPath(); c.moveTo(38, y); c.lineTo(64, y + 22); c.lineTo(90, y); c.stroke(); }
  } else {
    c.lineWidth = 11; c.strokeStyle = 'rgba(255,255,255,.2)'; c.shadowBlur = 0; c.beginPath(); c.arc(64, 64, 42, 0, Math.PI * 2); c.stroke();
    c.shadowBlur = 14; c.strokeStyle = '#6fe0ff'; c.beginPath(); c.arc(64, 64, 42, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2); c.stroke();
    c.fillStyle = '#bdf2ff'; c.shadowBlur = 8; c.beginPath(); c.moveTo(70, 42); c.lineTo(52, 69); c.lineTo(63, 69); c.lineTo(58, 88); c.lineTo(77, 60); c.lineTo(66, 60); c.closePath(); c.fill();
  }
  ventTex.needsUpdate = true;
}
function buildGrate(x, z) {
  const g = new THREE.Group(); g.position.set(x, heightAt(x, z), z);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.05, 1.3), M(0x1b1e26, 0.5, 0.6, 0.6)); plate.position.y = 0.025; g.add(plate);
  for (let i = -2; i <= 2; i++) { const sl = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.02, 0.07), M(0x4a505c, 0.4, 0.7)); sl.position.set(0, 0.06, i * 0.2); g.add(sl); }
  for (const [rx, rz, w, d] of [[0, -0.66, 1.4, 0.06], [0, 0.66, 1.4, 0.06], [-0.66, 0, 0.06, 1.28], [0.66, 0, 0.06, 1.28]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), grateGlow); b.position.set(rx, 0.06, rz); g.add(b); }
  const sp = new THREE.Sprite(ventSpriteMat); sp.scale.set(1.15, 1.15, 1); sp.position.y = 1.15; g.add(sp);
  return g;
}
const easeIO = x => x * x * (3 - 2 * x);
function useGrates(dt) {
  const G = MAPS[Math.max(0, mapIdx)].grates; if (!G) return;
  const px = player.position.x, pz = player.position.z;
  if (ventBusy === 0) ventCD = Math.max(0, ventCD - dt);
  ventIconT -= dt; if (ventIconT <= 0) { ventIconT = 0.06; drawVentIcon(ventBusy || ventCD <= 0 ? 1 : 1 - ventCD / VENT_CD); }
  grateGlow.color.setHex(0x6fe0ff).multiplyScalar(ventCD > 0 || ventBusy ? 0.45 : 1.4 + Math.sin(time * 5) * 0.3);
  ventSpriteMat.opacity = ventCD > 0 || ventBusy ? 0.85 : 1;
  if (ventBusy === 1) { // sinking into the grate
    ventAnimT += dt; const p = clamp01(ventAnimT / VENT_DOWN); player.scale.setScalar(Math.max(0.001, 1 - easeIO(p)));
    if (Math.random() < dt * 40) emit(_p.set(px + rnd(-0.4, 0.4), heightAt(px, pz) + 0.1, pz + rnd(-0.4, 0.4)), _v.set(rnd(-0.3, 0.3), rnd(1, 2.2), rnd(-0.3, 0.3)), 0xdddddd, 0.09, 0.9, -0.3, 1);
    if (p >= 1) { // gone: pop out at the other grate
      player.position.x = ventExit[0]; player.position.z = ventExit[1]; player.position.y = heightAt(ventExit[0], ventExit[1]); ventBusy = 2; ventAnimT = 0;
      burst(_p.set(ventExit[0], heightAt(ventExit[0], ventExit[1]) + 0.3, ventExit[1]), 26, [0x8a8f9c, 0xffffff, 0x6fe0ff], 4, 0.09, 1.1, 1.2); shockwave(_p.set(ventExit[0], heightAt(ventExit[0], ventExit[1]), ventExit[1]), 0x6fe0ff);
    }
    return;
  }
  if (ventBusy === 2) { // rising out of the exit grate
    ventAnimT += dt; const p = clamp01(ventAnimT / VENT_UP); player.scale.setScalar(Math.max(0.001, easeOutBack(p)));
    if (Math.random() < dt * 30) emit(_p.set(player.position.x + rnd(-0.4, 0.4), player.position.y + 0.1, player.position.z + rnd(-0.4, 0.4)), _v.set(rnd(-0.3, 0.3), rnd(1, 2), rnd(-0.3, 0.3)), 0xdddddd, 0.08, 0.8, -0.3, 1);
    if (p >= 1) { ventBusy = 0; player.scale.setScalar(1); ventCD = VENT_CD; ventLock = true; }
    return;
  }
  if (state === 'mp' && (!mp.alive || mp.waiting)) return;
  const at = G.findIndex(([x, z]) => Math.hypot(px - x, pz - z) < 0.6);
  if (at < 0) { ventLock = false; return; }
  if (ventLock || ventCD > 0) return;
  // exit: one of the two grates farthest from the pastries
  const opts = G.map((g, i) => ({ g, i, d: Math.min(99, ...enemies.map(e => Math.hypot(e.position.x - g[0], e.position.z - g[1]))) })).filter(o => o.i !== at).sort((a, b) => b.d - a.d);
  ventExit = opts[Math.floor(Math.random() * Math.min(2, opts.length))].g;
  ventBusy = 1; ventAnimT = 0; player.position.x = G[at][0]; player.position.z = G[at][1];
  burst(_p.set(px, heightAt(px, pz) + 0.3, pz), 18, [0x8a8f9c, 0xffffff, 0x6fe0ff], 3, 0.09, 0.9, 1.2); shockwave(_p.set(px, heightAt(px, pz), pz), 0x6fe0ff); sfx.dash();
  if (!ventHinted) { ventHinted = true; say('Down the vent, up somewhere else. It needs 7 s to recharge.', 3); }
}
function movePlayer(dt) {
  if (ventBusy) { svx = svz = 0; pvx = pvz = 0; dashQueued = false; player.userData.moving = false; useGrates(dt); return; } // underground: no steering
  let ix = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  let iz = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
  if (touch.active) { ix += Math.max(-1, Math.min(1, touch.dx)); iz += Math.max(-1, Math.min(1, touch.dy)); }
  const len = Math.hypot(ix, iz);
  let sp = BASE_SPEED * (boost > 0 ? 1.6 : 1), mx = 0, mz = 0;
  if (len > 0.05) { const n = Math.min(1, len) / len; mx = ix * n; mz = iz * n; lastDX = ix / len; lastDZ = iz / len; facing = Math.atan2(ix, iz); }
  dashCD = Math.max(0, dashCD - dt);
  if (dashQueued && dashCD <= 0 && dashT <= 0) { dashFromDeck = heightAt(player.position.x, player.position.z) > 0.45; dashT = 0.2; dashCD = DASH_CD; sfx.dash(); shockwave(player.position, 0x6fe0ff); }
  dashQueued = false;
  if (dashT > 0) { dashT -= dt; mx = lastDX; mz = lastDZ; sp = 15; facing = Math.atan2(mx, mz); }
  const ox = player.position.x, oz = player.position.z;
  const onSpill = spills.some(s => s.age > 0.3 && Math.hypot(ox - s.x, oz - s.z) < s.r);
  if (onSpill && !wasSpill) { sfx.slip(); popup('SLIP!', player.position, 'warn'); if (!spillWarned) { spillWarned = true; say('Someone spilled their coffee. Of course.', 2.6); } }
  wasSpill = onSpill;
  const iced = onIce(ox, oz);
  if (iced && !iceHinted && state === 'play') { iceHinted = true; say('The pond froze over. Steering is more of a suggestion.', 2.6); }
  if ((onSpill || iced) && dashT <= 0) { const gr = Math.min(1, dt * (iced && !onSpill ? 2.0 : 1.6)); svx += (mx * sp - svx) * gr; svz += (mz * sp - svz) * gr; } // no grip
  else if (dashT > 0) { svx = mx * sp; svz = mz * sp; } // dash: instant
  else { // run: quick ease in/out instead of snapping to full speed (stopping is a bit snappier than starting; turning around is fastest)
    const tvx = mx * sp, tvz = mz * sp, turning = svx * tvx + svz * tvz < 0;
    const k = 1 - Math.exp(-dt * (len > 0.05 ? (turning ? 34 : 15) : 24));
    svx += (tvx - svx) * k; svz += (tvz - svz) * k;
    if (len <= 0.05 && Math.hypot(svx, svz) < 0.25) svx = svz = 0;
  }
  player.userData.moving = len > 0.05 || dashT > 0 || Math.hypot(svx, svz) > 0.8;
  player.position.x += svx * dt; player.position.z += svz * dt;
  trailFx(dt, player.userData.moving && Math.hypot(svx, svz) > 1.5);
  if ((boost > 0 || dashT > 0) && (mx || mz)) { dustT -= dt; if (dustT <= 0) { dustT = 0.03; _v.set(-mx * 2 + rnd(-1, 1), rnd(0.5, 2), -mz * 2 + rnd(-1, 1)); emit(_p.set(player.position.x, 0.1, player.position.z), _v, dashT > 0 ? 0x6fe0ff : 0xffe2b0, 0.09, 0.5, 6, 1.6); } }
  if (dashT <= 0 && dashFromDeck) { for (let k = 0; k < 14 && OBSTACLES.some(o => o.low && circleVsRect(player.position.x, player.position.z, PLAYER_R, o)); k++) { player.position.x += lastDX * 0.1; player.position.z += lastDZ * 0.1; } dashFromDeck = false; } // dash down from the deck ended inside a ledge: finish the hop (never when walking or dashing from the ground)
  resolve(player.position, PLAYER_R, dashT > 0 && dashFromDeck); // you can dash DOWN over the deck's ledges, but only the ramp leads up
  { // dust puffs: a kick when you start, one on every footfall, a skid when you stop
    const sp2 = Math.hypot(svx, svz), onGround = dashT <= 0 && player.position.y < heightAt(player.position.x, player.position.z) + 0.15;
    const puff = (n, vx, vz, spread, size) => { for (let i = 0; i < n; i++) { _v.set(vx + rnd(-spread, spread), rnd(0.3, 1.1), vz + rnd(-spread, spread)); emit(_p.set(player.position.x + rnd(-0.12, 0.12), heightAt(player.position.x, player.position.z) + 0.06, player.position.z + rnd(-0.12, 0.12)), _v, 0xd9c7a8, size * rnd(0.8, 1.3), rnd(0.35, 0.6), 1.5, 0.9); } };
    if (onGround && !onSpill && !iced) {
      if (prevSpd < 1.5 && sp2 > 2 && len > 0.05) puff(6, -mx * 1.6, -mz * 1.6, 0.9, 0.13); // start
      else if (prevSpd > 4.5 && len <= 0.05) puff(7, svx * 0.35, svz * 0.35, 1.0, 0.14); // skid
      stepDist += sp2 * dt;
      if (sp2 > 2.5 && stepDist > 1.25) { stepDist = 0; puff(2, -svx * 0.15, -svz * 0.15, 0.35, 0.09); } // footfall
    }
    prevSpd = sp2;
  }
  pvx = (player.position.x - ox) / Math.max(dt, 0.001); pvz = (player.position.z - oz) / Math.max(dt, 0.001);
  boost = Math.max(0, boost - dt); freeze = Math.max(0, freeze - dt);
  useGrates(dt);
}

// ---------- Pathfinding: flow fields on a 0.4 grid so pastries walk AROUND furniture ----------
// (same block lives in public/main.js and worker/src/index.js; tools/test-nav.mjs checks it)
const NAV = 0.4, NAV_W = Math.round(28 / NAV) + 1, NAV_H = Math.round(20 / NAV) + 1; // the arrays fit the biggest room; each room's grid starts at its own corner (-hx,-hz), cells outside it count as walls
const navGrids = {}, navFields = new Map();
const NAV_8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function navBlocked(x, z, r, obs) {
  const hx = obs.hx || 10, hz = obs.hz || 7; // room half-sizes ride along on the obstacle list
  if (x < -hx + r || x > hx - r || z < -hz + r || z > hz - r) return true;
  for (const o of obs) {
    const px = Math.max(o.x - o.w / 2, Math.min(x, o.x + o.w / 2)), pz = Math.max(o.z - o.d / 2, Math.min(z, o.z + o.d / 2));
    if ((x - px) * (x - px) + (z - pz) * (z - pz) < r * r) return true;
  }
  return false;
}
function navClear(ax, az, bx, bz, r, obs) {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2));
  for (let k = 1; k <= n; k++) { const u = k / n; if (navBlocked(ax + (bx - ax) * u, az + (bz - az) * u, r, obs)) return false; }
  return true;
}
function navGrid(r, obs, mk) {
  const ox = obs.hx || 10, oz = obs.hz || 7; // which cells a pastry of radius r can stand in (cached per map)
  const key = mk + ':' + r.toFixed(2);
  let g = navGrids[key];
  if (!g) { g = navGrids[key] = new Uint8Array(NAV_W * NAV_H); for (let j = 0; j < NAV_H; j++) for (let i = 0; i < NAV_W; i++) g[i + j * NAV_W] = navBlocked(-ox + i * NAV, -oz + j * NAV, r + 0.04, obs) ? 0 : 1; }
  return { key, g };
}
function navField(gk, g, tx, tz, reach, ox, oz) { // walking distance from every cell to the target (BFS from every cell within kill reach), cached per target cell
  let ti = Math.max(0, Math.min(NAV_W - 1, Math.round((tx + ox) / NAV))), tj = Math.max(0, Math.min(NAV_H - 1, Math.round((tz + oz) / NAV)));
  const key = gk + ':' + ti + ',' + tj; let f = navFields.get(key); if (f) return f;
  const seeds = [], span = Math.ceil(reach / NAV) + 1; // every cell the pastry can stand in that is close enough to catch the target
  for (let dj = -span; dj <= span; dj++) for (let di = -span; di <= span; di++) {
    const i = ti + di, j = tj + dj; if (i < 0 || j < 0 || i >= NAV_W || j >= NAV_H || !g[i + j * NAV_W]) continue;
    if (Math.hypot(-ox + i * NAV - tx, -oz + j * NAV - tz) <= reach) seeds.push(i + j * NAV_W);
  }
  if (!seeds.length) { // nothing in reach: aim at the nearest cell it can stand in
    let bi = -1, bj = -1, bd = 1e9;
    for (let dj = -8; dj <= 8; dj++) for (let di = -8; di <= 8; di++) { const i = ti + di, j = tj + dj; if (i < 0 || j < 0 || i >= NAV_W || j >= NAV_H || !g[i + j * NAV_W]) continue; const d = di * di + dj * dj; if (d < bd) { bd = d; bi = i; bj = j; } }
    if (bi < 0) return null; seeds.push(bi + bj * NAV_W);
  }
  if (navFields.size > 80) navFields.clear();
  const dist = new Int16Array(NAV_W * NAV_H).fill(-1), q = new Int32Array(NAV_W * NAV_H); let h = 0, tl = 0;
  for (const k of seeds) { dist[k] = 0; q[tl++] = k; }
  while (h < tl) {
    const k = q[h++], i = k % NAV_W, j = (k / NAV_W) | 0, dd = dist[k] + 1;
    for (const [di, dj] of NAV_8) {
      const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= NAV_W || b >= NAV_H) continue;
      const n = a + b * NAV_W; if (!g[n] || dist[n] >= 0) continue;
      if (di && dj && (!g[a + j * NAV_W] || !g[i + b * NAV_W])) continue; // no cutting corners
      dist[n] = dd; q[tl++] = n;
    }
  }
  f = { dist, g }; navFields.set(key, f); return f;
}
// unit direction a pastry should walk to reach (tx,tz) around the furniture; null = nothing in the way, go straight
function navSteer(ex, ez, r, mk, obs, tx, tz, reach) {
  const rr = r * 0.97, ox = obs.hx || 10, oz = obs.hz || 7;
  if (navClear(ex, ez, tx, tz, rr, obs)) return null;
  const { key, g } = navGrid(r, obs, mk), f = navField(key, g, tx, tz, reach, ox, oz); if (!f) return null;
  const dist = f.dist;
  let ci = Math.max(0, Math.min(NAV_W - 1, Math.round((ex + ox) / NAV))), cj = Math.max(0, Math.min(NAV_H - 1, Math.round((ez + oz) / NAV)));
  if (dist[ci + cj * NAV_W] < 0) { // hugging a wall: step to the nearest cell the field covers
    let bd = 1e9, bi = -1, bj = -1;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= NAV_W || j >= NAV_H || dist[i + j * NAV_W] < 0) continue; const d = di * di + dj * dj; if (d < bd) { bd = d; bi = i; bj = j; } }
    if (bi < 0) return null; ci = bi; cj = bj;
  }
  let wx = null, wz = null, fx = null, fz = null;
  for (let s = 0; s < 12; s++) { // walk downhill, remember the farthest waypoint we can see from here
    const cur = dist[ci + cj * NAV_W]; if (cur === 0) break;
    let bn = -1, bi = 0, bj = 0;
    for (const [di, dj] of NAV_8) {
      const a = ci + di, b = cj + dj; if (a < 0 || b < 0 || a >= NAV_W || b >= NAV_H) continue;
      const n = a + b * NAV_W; if (dist[n] < 0 || dist[n] >= cur) continue;
      if (di && dj && (!g[a + cj * NAV_W] || !g[ci + b * NAV_W])) continue;
      if (bn < 0 || dist[n] < dist[bn]) { bn = n; bi = a; bj = b; }
    }
    if (bn < 0) break;
    ci = bi; cj = bj; const px = -ox + ci * NAV, pz = -oz + cj * NAV;
    if (fx === null) { fx = px; fz = pz; }
    if (navClear(ex, ez, px, pz, rr, obs)) { wx = px; wz = pz; }
  }
  if (wx === null) { if (fx === null) return null; wx = fx; wz = fz; }
  const dx = wx - ex, dz = wz - ez, d = Math.hypot(dx, dz) || 1;
  return [dx / d, dz / d];
}
// roles: who each pastry aims at. Buns chase, wieners cut you off, kladd/princess lead long, semlor flank from the side. Close in, everyone just chases.
function aimAt(type, id, ex, ez, px, pz, vx, vz, obs) {
  const d = Math.hypot(px - ex, pz - ez);
  if (d < 3) return [px + vx * 0.15, pz + vz * 0.15];
  const lead = type === 'wiener' ? 1.1 : type === 'kladd' ? 0.8 : type === 'princess' ? 0.55 : 0;
  let tx = px + vx * lead, tz = pz + vz * lead;
  if (type === 'semla') { const s = (id % 2 ? 1 : -1) * Math.min(3.2, d * 0.45); tx += -(pz - ez) / d * s; tz += (px - ex) / d * s; }
  const hx = obs.hx || 10, hz = obs.hz || 7;
  return [Math.max(-hx + 0.8, Math.min(hx - 0.8, tx)), Math.max(-hz + 0.8, Math.min(hz - 0.8, tz))];
}
// ---------- end pathfinding ----------

// ---------- Logic update (single player) ----------
function update(dt) {
  t += dt;
  movePlayer(dt);

  // pastries
  const diff = Math.min(t, 120);
  let minGap = 99;
  for (const e of enemies) {
    const u = e.userData, tp = TYPES[u.type];
    if (u.sleep > 0) {
      u.sleep -= dt;
      if (u.sleep <= 0) { u.sleep = 0; shake = 0.35; sfx.wake(); burst(_p.set(e.position.x, 0.6, e.position.z), 18, [0xffe2b0, 0xffffff], 4, 0.07, 0.8, 1.6, 8); }
      continue;
    }
    if (u.spawn > 0) { u.spawn -= dt; e.scale.setScalar(Math.max(0.001, easeOutBack(clamp01(1 - u.spawn / 0.55)))); continue; }
    if (freeze > 0) continue;
    if (u.stun > 0) { u.stun -= dt; continue; }
    const [tgx, tgz] = aimAt(u.type, Math.floor(u.phase * 1000), e.position.x, e.position.z, player.position.x, player.position.z, pvx, pvz, MAPS[Math.max(0, mapIdx)].obs); // role-based aim
    _v.set(tgx - e.position.x, 0, tgz - e.position.z);
    const d = _v.length() || 1, sp = (2.4 + diff * 0.028) * tp.speed;
    let ux = _v.x / d, uz = _v.z / d, spd = sp;
    const nd = navSteer(e.position.x, e.position.z, u.r * 0.8, mapIdx, MAPS[Math.max(0, mapIdx)].obs, tgx, tgz, u.r * 0.85 + PLAYER_R * 0.8); // walk around furniture instead of into it
    if (nd) { ux = nd[0]; uz = nd[1]; }
    const faceX = ux, faceZ = uz;
    if (u.type === 'megabun') { // wind up, then charge in a straight line
      u.cht -= dt;
      if (u.ch === 0 && u.cht <= 0) { u.ch = 1; u.cht = 0.7; sfx.spawn(); }
      if (u.ch === 1) { spd = 0; if (u.cht <= 0) { u.ch = 2; u.cht = 0.8; u.cdx = ux; u.cdz = uz; } }
      else if (u.ch === 2) { ux = u.cdx; uz = u.cdz; spd = sp * 3.4; if (u.cht <= 0) { u.ch = 0; u.cht = rnd(4, 6); } }
    }
    if (u.type === 'semla') { const w = Math.sin(t * 5 + u.phase) * 0.9 * spd; e.position.x += -uz * w * dt; e.position.z += ux * w * dt; } // zig-zags
    e.position.x += ux * spd * dt; e.position.z += uz * spd * dt;
    // smooth turn toward the player
    const target = Math.atan2(faceX, faceZ); let da = ((target - e.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    e.rotation.y += da * Math.min(1, dt * 10);
    u.crumbT -= dt; if (u.crumbT <= 0) { u.crumbT = 0.09; _v.set(rnd(-0.6, 0.6), rnd(0.8, 1.8), rnd(-0.6, 0.6)); emit(_p.set(e.position.x, 0.25, e.position.z), _v, Math.random() < 0.5 ? 0xc58a4a : 0x8a4a24, 0.055, 1.6, 9, 1); }
    resolve(e.position, u.r * 0.8);
    if (u.type === 'boss' || u.type === 'megabun') shake = Math.max(shake, 0.12 * clamp01(1 - d / 9)); // the floor rumbles as it approaches
    const gap = Math.hypot(e.position.x - player.position.x, e.position.z - player.position.z) - (u.r * 0.85 + PLAYER_R * 0.8);
    if (gap < 0 && !ventBusy) {
      if (shield) { // the shield pops and shoves the pastry away
        shield = false; u.stun = 1.4; const kx = e.position.x - player.position.x, kz = e.position.z - player.position.z, kd = Math.hypot(kx, kz) || 1;
        e.position.x += kx / kd * 2.2; e.position.z += kz / kd * 2.2; resolve(e.position, u.r * 0.8);
        shake = 0.5; sfx.claim(); popup('SHIELD!', player.position, 'good'); burst(_p.set(player.position.x, 0.8, player.position.z), 30, [0x4fa3ff, 0xffffff], 6, 0.1, 1, 1.4); shockwave(player.position, 0x4fa3ff);
        continue;
      }
      killer = tp.name; killerPos.copy(e.position); gameOver(); return;
    }
    minGap = Math.min(minGap, gap);
    // close call: get within a hair of a pastry, then get away
    if (gap < 0.35) u.close = true;
    else if (gap > 0.9 && u.close) { u.close = false; bonus += 5; sfx.close(); popup('CLOSE CALL +5', player.position, 'warn'); }
  }
  if (ventPhase(t) === 2) ventSync(t);
  if (ventPhase(t) === 2 && Math.hypot(player.position.x - VENT.x, player.position.z - VENT.z) < VENT.r - 0.1) { killer = 'Scalding steam'; killerPos.set(VENT.x, 0, VENT.z); gameOver(); return; }
  dangerLevel = clamp01((2.4 - minGap) / 2.4);
  for (let i = 0; i < enemies.length; i++) for (let j = i + 1; j < enemies.length; j++) {
    const a = enemies[i], b = enemies[j];
    const dx = b.position.x - a.position.x, dz = b.position.z - a.position.z, d = Math.hypot(dx, dz) || 0.01, min = a.userData.r + b.userData.r - 0.2;
    if (d < min) { const p = (min - d) / 2 / d; a.position.x -= dx * p; a.position.z -= dz * p; b.position.x += dx * p; b.position.z += dz * p; }
  }

  // spawns
  nextEnemy -= dt;
  if (nextEnemy <= 0 && enemies.length < 7) {
    const r = gRng();
    const type = enemies.length < 2 ? 'wiener' : (t > 40 && r < 0.18) ? 'princess' : (t > 25 && r > 0.84) ? 'semla' : r < 0.4 ? 'bun' : r < 0.75 ? 'wiener' : 'kladd';
    addEnemy(type); nextEnemy = 13; sfx.spawn();
    say(`A ${TYPES[type].name.toLowerCase()} was left unclaimed too…`, 3);
  }
  // coffee spills
  nextSpill -= dt;
  if (nextSpill <= 0) { if (spills.length < 3) addSpill(); nextSpill = grnd(13, 19); }
  for (let i = spills.length - 1; i >= 0; i--) { const s = spills[i]; s.age += dt; if (s.age > s.life) { scene.remove(s.m); s.m.material.dispose(); spills.splice(i, 1); } }
  // boss: the giant princess cake, announced by a warning banner
  nextBoss -= dt;
  if (nextBoss <= 0 && bossPending <= 0 && !enemies.some(e => e.userData.type === 'boss' || e.userData.type === 'megabun')) {
    bossType = bossCount++ % 2 === 0 ? 'boss' : 'megabun'; // alternate: giant princess cake, mega cinnamon bun
    bossPending = 2.8; nextBoss = 75; bossWarning(bossType); sfx.boss(); shake = 0.5; say('Something big is coming through the door…', 2.8);
  }
  // cleaning cart: a moving obstacle that rolls through the kitchen after 30 seconds
  if (!cartOn && t >= CART_AT) { setCart(true); say('A cleaning cart is rolling through. Mind the wheels.', 3); sfx.spawn(); }
  if (cartOn) cartObs.x = cartX(t);
  if (bossPending > 0) {
    bossPending -= dt;
    if (bossPending <= 0) { $('warning').classList.remove('on'); addEnemy(bossType); shake = 0.6; say(BOSS_ARRIVED[bossType], 3.5); }
  }
  nextPickup -= dt;
  if (nextPickup <= 0) { addPickup(); nextPickup = 7 + gRng() * 4; }

  // pickups
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i];
    if (Math.hypot(p.position.x - player.position.x, p.position.z - player.position.z) < 0.85) {
      if (p.userData.kind === 'coffee') {
        boost = boostMax; sfx.coffee(); say('☕ Coffee! Run, run, run.', 2); popup('RUSH!', player.position, 'gold');
        burst(_p.set(p.position.x, 0.6, p.position.z), 26, [0xffc27a, 0xffffff, 0x8a4a24], 4, 0.08, 0.9, 1.5);
        shockwave(p.position, 0xffc27a);
      } else if (p.userData.kind === 'shield') {
        shield = true; sfx.coffee(); say('🛡 Shield up. It absorbs one hit.', 2.4); popup('SHIELD', player.position, 'good');
        burst(_p.set(p.position.x, 0.6, p.position.z), 26, [0x4fa3ff, 0xffffff, 0x9ad0ff], 4, 0.08, 0.9, 1.5); shockwave(p.position, 0x4fa3ff);
      } else {
        freeze = freezeMax; claims++; sfx.claim(); shake = 0.5; confetti();
        say('CLAIMED! They freeze. Attention is all they wanted.', 3, true); popup('CLAIMED +50', player.position, 'good');
        burst(_p.set(p.position.x, 0.6, p.position.z), 50, [0x35e68f, 0xffe06a, 0xffffff, 0xff3d9a], 6, 0.1, 1.2, 1.7);
        shockwave(p.position, 0x35e68f); shockwave(player.position, 0x35e68f);
      }
      scene.remove(p); pickups.splice(i, 1);
    }
  }

  nextTaunt -= dt;
  if (nextTaunt <= 0 && bubbleTimer <= 0) { say(TAUNTS[Math.floor(Math.random() * TAUNTS.length)], 2.6); nextTaunt = 6; }

  score = Math.floor((t + claims * 5) * 10) + bonus;
}

// ---------- Visual animation (always) ----------
const dummy = new THREE.Vector3();
function animate(dt) {
  // terrain height: smooth up/down the ramp, a little hop during dashes
  { const hop = dashT > 0 && (state === 'play' || state === 'mp') ? Math.sin(clamp01(1 - dashT / 0.2) * Math.PI) * 0.5 : 0; player.position.y += (heightAt(player.position.x, player.position.z) + hop - player.position.y) * Math.min(1, dt * 16); }
  // player rig
  const pu = player.userData, moving = pu.moving && (state === 'play' || state === 'mp');
  let df = ((facing - player.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  player.rotation.y += df * Math.min(1, dt * 16);
  const spd = Math.hypot(svx, svz), run = moving ? Math.min(1, spd / 4) : 0;
  player.userData.phase = (player.userData.phase || 0) + dt * (moving ? 7 + spd * (boost > 0 ? 1.6 : 1.9) : 0);
  const sw = moving ? Math.sin(player.userData.phase) * (0.35 + 0.65 * run) : 0; // stride follows real speed
  pu.legs[0].rotation.x = sw * 0.9; pu.legs[1].rotation.x = -sw * 0.9;
  pu.arms[0].rotation.x = -sw * 0.8; pu.arms[1].rotation.x = sw * 0.3 - 0.5;
  pu.torso.rotation.x += ((moving ? 0.1 + 0.3 * run : 0) - pu.torso.rotation.x) * Math.min(1, dt * 12); pu.head.position.y = (moving ? Math.abs(sw) * 0.05 : Math.sin(time * 2) * 0.01);
  pu.torso.rotation.z = Math.sin(player.userData.phase) * 0.06 * run; // a little sway
  // face: blinks, and gasps when a pastry is close
  pu.blink -= dt; pu.eyes.scale.y = pu.blink < 0 && pu.blink > -0.12 ? 0.1 : 1; if (pu.blink < -0.12) pu.blink = rnd(1.5, 4.5);
  const scared = state === 'play' && dangerLevel > 0.5; pu.smile.visible = !scared; pu.gasp.visible = scared; pu.brows.forEach((b, i) => { b.position.y = scared ? 0.14 : 0.115; b.rotation.z = (i ? -1 : 1) * (scared ? -0.3 : 0.12); });
  playerRing.position.x = player.position.x; playerRing.position.z = player.position.z; playerRing.position.y = 0.05 + heightAt(player.position.x, player.position.z);
  playerRing.material.opacity = 0.65 + Math.sin(time * 5) * 0.2;
  playerRing.material.color.set(boost > 0 ? 0xffc27a : 0x6fe0ff).multiplyScalar(1.6);

  // pastries
  for (const e of enemies) {
    const u = e.userData, frozen = freeze > 0 && u.sleep <= 0;
    { const hy = heightAt(e.position.x, e.position.z); if (hy > 0 || e.position.y > 0.1) e.position.y = hy; }
    if (u.sleep > 0) {
      u.inner.scale.set(1 + Math.sin(time * 2) * 0.02, 1 + Math.sin(time * 2) * 0.03, 1 + Math.sin(time * 2) * 0.02);
      u.inner.rotation.z = isFinite(u.sleep) && u.sleep < 0.9 ? Math.sin(time * 50) * 0.08 : 0;
      u.eyes.scale.y = isFinite(u.sleep) && u.sleep < 0.5 ? 0.9 : 0.08;
      u.inner.position.y = u.lift;
    } else if (frozen) {
      u.inner.position.y = u.lift; u.inner.rotation.z = Math.sin(time * 40) * 0.03; u.inner.scale.set(1, 1, 1);
    } else {
      const hop = Math.abs(Math.sin(time * 9 + u.phase)), land = 1 - hop;
      if (u.ch === 1) { // mega bun winding up for a charge: shakes and squats
        u.inner.position.y = u.lift; u.inner.rotation.z = Math.sin(time * 60) * 0.12; u.inner.scale.set(1.12, 0.86, 1.12);
      } else if (u.ch === 2) { // charging: stretched forward
        u.inner.position.y = u.lift + 0.05; u.inner.rotation.z = 0; u.inner.scale.set(0.9, 1.05, 1.25);
      } else {
        u.inner.position.y = u.lift + hop * 0.16; u.inner.rotation.z = 0;
        u.inner.scale.set(1 + land * 0.05, 1 - land * 0.07, 1 + land * 0.05);
      }
    }
    if (u.sleep <= 0) { u.blink -= dt; u.eyes.scale.y = u.blink < 0 && u.blink > -0.12 ? 0.1 : 1; if (u.blink < -0.12) u.blink = rnd(1.5, 4); }
    if (frozen !== u.claimedShown) {
      u.claimedShown = frozen; u.tag.material = frozen ? tagClaimed : tagUnclaimed;
      for (const m of u.mats) { m.emissive.setHex(frozen ? 0x14b868 : 0x000000); m.emissiveIntensity = frozen ? 0.55 : 1; }
    }
    u.tag.position.y = u.r + 1.0 + u.lift + Math.sin(time * 3 + u.phase) * 0.05;
    // limbs: legs run, arms reach for you (surrender when frozen, wind up when charging)
    const L = u.limbs, running = u.sleep <= 0 && !frozen, sw2 = running ? Math.sin(time * (u.ch === 2 ? 30 : 16) + u.phase) : 0;
    L.legs[0].rotation.x = sw2 * 0.9; L.legs[1].rotation.x = -sw2 * 0.9;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1, arm = L.arms[i];
      if (frozen) { arm.rotation.x = 0; arm.rotation.z = sx * 2.7; }
      else if (u.ch === 1) { arm.rotation.x = 0; arm.rotation.z = sx * (2.5 + Math.sin(time * 40) * 0.2); }
      else if (u.sleep > 0) { arm.rotation.x = 0; arm.rotation.z = sx * 0.2; }
      else { arm.rotation.x = -1.25 + sw2 * 0.3 * sx; arm.rotation.z = sx * 0.25; }
    }
    if (u.lift > 0) { const hopy = u.inner.position.y - u.lift, st = 1 + Math.max(0, hopy) / u.lift; L.legs[0].scale.y = L.legs[1].scale.y = st; }
  }

  // pickups
  for (const p of pickups) {
    const u = p.userData; u.age += dt;
    p.scale.setScalar(Math.max(0.001, easeOutBack(clamp01(u.age / 0.5))));
    u.floating.position.y = 0.75 + Math.sin(time * 3 + p.position.x) * 0.1; u.floating.rotation.y += dt * 2.2;
    u.ring.scale.setScalar(1 + Math.sin(time * 4) * 0.08);
    if (u.kind === 'coffee' && Math.random() < dt * 6) emit(_p.set(p.position.x + rnd(-0.1, 0.1), 0.95, p.position.z), _v.set(rnd(-0.1, 0.1), 0.6, rnd(-0.1, 0.1)), 0xffffff, 0.08, 1.1, -0.2, 1);
    if (u.kind === 'claim' && Math.random() < dt * 8) emit(_p.set(p.position.x + rnd(-0.4, 0.4), 0.5, p.position.z + rnd(-0.4, 0.4)), _v.set(0, 1.2, 0), 0xffe06a, 0.05, 1, -0.2, 2);
  }

  // rings
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i]; r.t += dt; const k = r.t / 0.7;
    r.m.scale.setScalar(0.5 + k * 7); r.m.material.opacity = Math.max(0, 0.9 * (1 - k));
    if (k >= 1) { scene.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); rings.splice(i, 1); }
  }

  if (cartOn) { cartGroup.position.set(cartObs.x, 0, cartObs.z); }
  shieldBubble.visible = (state === 'mp' ? mp.shield && mp.alive : shield && state === 'play'); if (shieldBubble.visible) { shieldBubble.scale.setScalar(1 + Math.sin(time * 6) * 0.05); shieldBubble.material.opacity = 0.2 + Math.sin(time * 6) * 0.07; }
  ventTick(dt);
  // coffee spills: pop in, fade out near the end
  for (const s of spills) {
    s.m.scale.setScalar(Math.max(0.001, easeOutBack(clamp01(s.age / 0.4))));
    s.m.material.opacity = clamp01((s.life - s.age) / 2);
  }
  // ambience
  const arr = moteGeo.attributes.position.array;
  for (let i = 0; i < MOTES; i++) { arr[i * 3 + 1] += dt * 0.15; arr[i * 3] += Math.sin(time * 0.5 + i) * dt * 0.05; if (arr[i * 3 + 1] > 8) arr[i * 3 + 1] = 0; }
  moteGeo.attributes.position.needsUpdate = true;
  plRing.material.opacity = 0.35 + Math.sin(time * 2) * 0.15;
  if (mapIdx === 1) updateSnow(dt);
  if (mapIdx === 1) xmasMats.forEach((m, k) => m.color.setHex(XMAS_COL[k]).multiplyScalar(0.7 + 1.6 * (0.5 + 0.5 * Math.sin(time * 2.6 + k * 1.7))));
  neonMat.color.setScalar(1.7 * (Math.sin(time * 37) > 0.97 && Math.sin(time * 1.3) > 0.5 ? 0.35 : 1));
  neonLight.intensity = 55 * (neonMat.color.r / 1.7 > 0.5 ? 1 : 0.6);
  spot.intensity = 160 + Math.sin(time * 1.1) * 6;

  updateParts(dt);

  // HUD
  if (state === 'play' || state === 'mp') {
    if (state === 'play') {
      $('score').textContent = score;
      $('meta').textContent = `${t.toFixed(1)}s survived · ${claims} claim${claims === 1 ? '' : 's'}`;
    }
    const bs = $('buffSpeed'), bc = $('buffClaim');
    bs.classList.toggle('on', boost > 0); bc.classList.toggle('on', freeze > 0);
    if (boost > 0) bs.firstElementChild.style.transform = `scaleX(${boost / boostMax})`;
    if (freeze > 0) bc.firstElementChild.style.transform = `scaleX(${freeze / freezeMax})`;
    $('dashFill').style.transform = `scaleX(${1 - dashCD / DASH_CD})`;
    $('dash').classList.toggle('ready', dashCD <= 0);
  } else { $('buffSpeed').classList.remove('on'); $('buffClaim').classList.remove('on'); }
  // screen feedback: red edge when a pastry is close, tint for coffee / claim
  const dg = $('danger'); dg.style.opacity = (state === 'play' ? dangerLevel * 0.9 : 0).toFixed(2);
  const inGame = state === 'play' || state === 'mp';
  $('tint').className = inGame ? (freeze > 0 ? 'claim' : boost > 0 || dashT > 0 ? 'boost' : '') : '';
  $('dash').style.display = inGame ? 'block' : 'none';
  dashBtn.classList.toggle('live', inGame);
  $('muteBtn').style.display = state === 'over' ? 'none' : 'block';
  if (bubbleTimer > 0) { bubbleTimer -= dt; if (bubbleTimer <= 0) $('bubble').classList.remove('show'); }
}

// ---------- Camera ----------
let camBlend = 0, roomK = 1; // roomK: bigger rooms pull the camera back
const gPos = new THREE.Vector3(), gLook = new THREE.Vector3(), mPos = new THREE.Vector3(), mLook = new THREE.Vector3(), cLook = new THREE.Vector3();
function updateCamera(dt) {
  camBlend += ((state === 'menu' ? 0 : 1) - camBlend) * Math.min(1, dt * 2.4);
  const k = camKScale;
  const fx = player.position.x * 0.22, fz = player.position.z * 0.22;
  gPos.set(fx, 15 * k * roomK, 9 * k * roomK + fz); gLook.set(fx, 0, 0.8 + fz);
  if (state === 'over') { // push in on whatever got you
    const z = clamp01(overT / 1.1) * 0.55;
    gPos.lerp(zoomPos.set(killerPos.x, 6.5, killerPos.z + 5.5), z); gLook.lerp(zoomLook.set(killerPos.x, 0.6, killerPos.z), z);
  }
  const a = Math.sin(time * 0.22) * 0.5;
  const mr = 9.5 + (roomK - 1) * 13; // a calm orbit that shows the whole room, further out for bigger rooms
  mPos.set(Math.sin(a) * mr, 7.4 * (1 + (roomK - 1) * 1.6) + Math.sin(time * 0.3) * 0.3, Math.cos(a) * mr * Math.min(1.6, Math.max(1, 1.2 / camera.aspect))); mLook.set(0, 0.5, 2.4);
  const b = camBlend * camBlend * (3 - 2 * camBlend);
  { const off = innerWidth > 900 ? -innerWidth * 0.17 * (1 - b) : 0; // in the menu, slide the room to the right of the menu column
    if (Math.abs(off) > 0.5) camera.setViewOffset(innerWidth, innerHeight, off, 0, innerWidth, innerHeight); else if (camera.view && camera.view.enabled) camera.clearViewOffset(); }
  beam.material.opacity = 0.06 * (1 - b);
  camera.position.lerpVectors(mPos, gPos, b); cLook.lerpVectors(mLook, gLook, b);
  if (shake > 0) { shake = Math.max(0, shake - dt); camera.position.x += rnd(-1, 1) * shake * 0.5; camera.position.y += rnd(-1, 1) * shake * 0.3; }
  camera.lookAt(cLook);
}

// ================= Multiplayer arena (WebSocket, co-op, no player cap) =================
// on localhost always use a local arena server (wrangler dev), otherwise the address from config.js
const ARENA_URL = ['localhost', '127.0.0.1'].includes(location.hostname) ? 'ws://localhost:8787/ws' : (window.ARENA_URL || '');
const ARENA_HTTP = ARENA_URL.replace(/^ws/, 'http').replace(/\/ws$/, '');
const ROOM = new URLSearchParams(location.search).get('room') || 'arena';
const TYPE_IDS = ['bun', 'wiener', 'kladd', 'princess', 'boss', 'megabun', 'semla'];
const mp = {
  ws: null, id: 0, roster: new Map(), looks: new Map(), remotes: new Map(), ents: new Map(), picks: new Map(), spillMap: new Map(), decoys: new Map(),
  tm: 0, tmAt: 0, waiting: false, alive: true, score: 0, claims: 0, round: 0, phase: 'play', sendT: 0, decoyCD: 0, shield: false, players: [], boardT: 0, overUntil: 0, myTag: null,
};
function nameSprite(name, color = '#fff1d6') {
  const tex = canvasTex(256, 64, (g, w, h) => {
    g.font = '900 34px Nunito, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 8; g.strokeStyle = 'rgba(20,8,4,.85)'; g.strokeText(name, w / 2, h / 2 + 2); g.fillStyle = color; g.fillText(name, w / 2, h / 2 + 2);
  });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, toneMapped: false, depthWrite: false, transparent: true }));
  sp.scale.set(1.7, 0.42, 1); sp.position.y = 1.95; return sp;
}
function setGhost(g, on) {
  g.traverse(m => { if (m.isMesh) { m.material.transparent = true; m.material.opacity = on ? 0.32 : 1; m.castShadow = !on; } });
}
function mkRemote(id) {
  const lk = mp.looks.get(id) || [id % SHIRTS.length, 0], g = makePlayer(lk[0], lk[1]);
  const name = mp.roster.get(id) || '…', tag = nameSprite(name); g.add(tag);
  scene.add(g);
  return { id, g, tag, name, tx: 0, tz: 0, tr: 0, alive: true, init: false, lastX: 0, lastZ: 0, speed: 0 };
}
function makeDecoy() {
  const g = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.34, 0.05, 28), M(0xffffff, 0.25)); plate.position.y = 0.03;
  const bun = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 12), M(0xd9964f, 0.5)); bun.scale.y = 0.65; bun.position.y = 0.14;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.65, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x9ad8ff).multiplyScalar(2), transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05;
  g.add(plate, bun, ring); g.userData.ring = ring; return shadowify(g);
}
const angDiff = (a, b) => ((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
const nameOf = id => id === mp.id ? 'You' : (mp.roster.get(id) || 'Someone');

function clearWorld() {
  for (const e of enemies) scene.remove(e);
  for (const p of pickups) scene.remove(p);
  for (const s of spills) scene.remove(s.m);
  enemies = []; pickups = []; spills = []; setCart(false); ventCD = 0; ventLock = true; ventBusy = 0; player.scale.setScalar(1);
}
function mpSend(obj) { if (mp.ws && mp.ws.readyState === 1) mp.ws.send(JSON.stringify(obj)); }

function startMP() {
  if (!ensureName()) return;
  const status = $('mpStatus');
  if (!ARENA_URL) { status.textContent = 'The arena server is not configured yet.'; return; }
  status.textContent = 'Connecting to the arena…';
  let opened = false, ws;
  try { ws = new WebSocket(`${ARENA_URL}?room=${encodeURIComponent(ROOM)}`); } catch { status.textContent = 'Could not reach the arena server.'; return; }
  mp.ws = ws;
  ws.onopen = () => { opened = true; ws.send(JSON.stringify({ t: 'join', name: myName, c: look[0], h: look[1] })); };
  ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } onMP(m); };
  ws.onerror = () => { if (!opened) status.textContent = 'Could not reach the arena server.'; };
  ws.onclose = () => { if (state === 'mp') leaveArena('Disconnected from the arena.'); else if (!opened) status.textContent = 'Could not reach the arena server.'; mp.ws = null; };
}
function enterArena() {
  $('nameInput').blur(); menuUI(false); $('mpStatus').textContent = '';
  clearWorld(); player.visible = true; playerRing.visible = true;
  const a = rnd(0, Math.PI * 2); player.position.set(Math.cos(a) * 1.5, 0, 4 + Math.sin(a) * 0.6); facing = Math.PI; player.rotation.y = facing;
  mp.alive = true; setGhost(player, false); boost = freeze = 0; dashT = dashCD = 0; dashQueued = false; svx = svz = 0; wasSpill = false;
  mp.myTag = nameSprite(myName, '#9ad8ff'); player.add(mp.myTag);
  $('start').classList.add('hidden'); $('over').classList.add('hidden'); $('hud').classList.remove('hidden');
  document.body.classList.add('mpmode'); $('mpBoard').classList.add('on'); $('leaveBtn').classList.add('on'); $('chat').classList.add('on');
  state = 'mp'; sfx.start(); startMusic();
  setWaiting(mp.waiting);
  if (!mp.waiting) say('Welcome to the arena. Everyone shares the same pastries.', 3);
}
// joined mid-round: spectate until the next round starts
function setWaiting(on) {
  mp.waiting = on; $('waitBanner').classList.toggle('on', on);
  player.visible = !on; playerRing.visible = !on;
  if (on) { dashQueued = false; svx = svz = 0; }
}
function leaveArena(msg) {
  if (mp.ws) { const w = mp.ws; mp.ws = null; try { w.close(); } catch { /* */ } }
  for (const r of mp.remotes.values()) scene.remove(r.g);
  for (const m of [mp.remotes, mp.ents, mp.picks, mp.spillMap, mp.decoys]) { if (m !== mp.remotes) for (const o of m.values()) scene.remove(o.m || o); m.clear(); }
  if (mp.myTag) { player.remove(mp.myTag); mp.myTag = null; }
  setGhost(player, false); mp.alive = true; setWaiting(false); mp.roster.clear(); mp.looks.clear(); mp.players = [];
  state = 'menu'; stopMusic(); startMusic(true); dangerLevel = 0; boost = freeze = 0;
  $('start').classList.remove('hidden'); menuUI(true); $('hud').classList.add('hidden');
  for (const c of chats) { c.owner.remove(c.sp); c.sp.material.map.dispose(); c.sp.material.dispose(); } chats.length = 0;
  document.body.classList.remove('mpmode'); $('mpBoard').classList.remove('on'); $('leaveBtn').classList.remove('on'); $('chat').classList.remove('on'); $('mpOver').classList.add('hidden'); $('warning').classList.remove('on'); $('bubble').classList.remove('show');
  $('mpStatus').textContent = msg || '';
  setMap(menuMap()); resetWorld(Infinity); loadBoard();
}
$('mpBtn').onclick = startMP;
$('leaveBtn').onclick = () => leaveArena();
$('mpOver').addEventListener('click', e => { if (e.target.id === 'mpOver') $('mpOver').classList.add('hidden'); });

function onMP(m) {
  if (m.t !== 'welcome' && state !== 'mp') return; // late messages after leaving
  if (m.t === 'welcome') { mp.id = m.id; mp.waiting = !!m.waiting; enterArena(); }
  else if (m.t === 'roster') {
    mp.roster = new Map(m.list.map(e => [e[0], e[1]]));
    for (const e of m.list) { mp.looks.set(e[0], [e[2] | 0, e[3] | 0]); const r = mp.remotes.get(e[0]); if (r) { applyLook(r.g, e[2], e[3]); setGhost(r.g, !r.alive); } }
    for (const r of mp.remotes.values()) { const n = mp.roster.get(r.id); if (n && n !== r.name) { r.name = n; r.g.remove(r.tag); r.tag = nameSprite(n); r.g.add(r.tag); } }
  }
  else if (m.t === 's') onSnapshot(m);
  else if (m.t === 'ev') onMPEvent(m);
}

function onSnapshot(s) {
  mp.round = s.rn; mp.phase = s.ph; freeze = s.fz; mp.players = s.p; t = s.tm; // t drives the music tempo
  // players
  const seen = new Set();
  for (const [id, x, z, ry, alive, score, claims, dcd, sh, ug] of s.p) {
    seen.add(id);
    if (id === mp.id) { mp.score = score; mp.claims = claims; mp.decoyCD = dcd; mp.shield = !!sh; if (!!alive !== mp.alive) { mp.alive = !!alive; setGhost(player, !alive); } continue; }
    let r = mp.remotes.get(id); if (!r) { r = mkRemote(id); mp.remotes.set(id, r); }
    if (r.init && Math.hypot(x - r.g.position.x, z - r.g.position.z) > 4) { // vent teleport: pop out instead of sliding across the room
      burst(_p.set(r.g.position.x, 0.3, r.g.position.z), 16, [0x8a8f9c, 0xffffff], 4, 0.09, 0.8, 1.2); r.g.position.set(x, r.g.position.y, z); burst(_p.set(x, 0.3, z), 16, [0x8a8f9c, 0xffffff, 0x35e68f], 5, 0.09, 0.9, 1.2);
    }
    r.g.visible = !ug; // underground in a vent
    r.tx = x; r.tz = z; r.tr = ry;
    if (!r.init) { r.init = true; r.g.position.set(x, 0, z); r.lastX = x; r.lastZ = z; }
    if (!!alive !== r.alive) { r.alive = !!alive; setGhost(r.g, !alive); }
  }
  for (const [id, r] of mp.remotes) if (!seen.has(id)) { scene.remove(r.g); mp.remotes.delete(id); }
  // pastries
  const eSeen = new Set();
  if (s.mp !== undefined) setMap(s.mp);
  mp.tm = s.tm; mp.tmAt = performance.now(); setCart(!!s.ca);
  for (const [id, ty, x, z, ry, sleeping, spawning, ch] of s.e) {
    eSeen.add(id);
    let e = mp.ents.get(id);
    if (!e) { e = makeEnemy(TYPE_IDS[ty]); e.position.set(x, 0, z); e.rotation.y = ry; e.userData.mpAge = spawning ? 0 : 99; if (spawning) e.scale.setScalar(0.001); if (sleeping) e.userData.sleep = Infinity; mp.ents.set(id, e); scene.add(e); if (spawning) burst(e.position, 14, [0xffd9a0, 0xff7aa8, 0xffffff], 3, 0.08, 0.8, 1.6, 8); }
    e.userData.tx = x; e.userData.tz = z; e.userData.tr = ry; e.userData.ch = ch || 0;
    if (!sleeping && e.userData.sleep > 0) e.userData.sleep = 0;
  }
  for (const [id, e] of mp.ents) if (!eSeen.has(id)) { scene.remove(e); mp.ents.delete(id); }
  enemies = [...mp.ents.values()];
  // pickups
  const kSeen = new Set();
  for (const [id, kind, x, z] of s.k) {
    kSeen.add(id);
    if (!mp.picks.has(id)) { const p = makePickup(kind === 2 ? 'shield' : kind ? 'claim' : 'coffee'); p.position.set(x, heightAt(x, z), z); p.scale.setScalar(0.001); scene.add(p); mp.picks.set(id, p); }
  }
  for (const [id, p] of mp.picks) if (!kSeen.has(id)) { scene.remove(p); mp.picks.delete(id); }
  pickups = [...mp.picks.values()];
  // spills
  const sSeen = new Set();
  for (const [id, x, z, r, age] of s.sp) {
    sSeen.add(id);
    let sp = mp.spillMap.get(id); if (!sp) { sp = mkSpill(x, z, r / 0.9); mp.spillMap.set(id, sp); }
    sp.age = age;
  }
  for (const [id, sp] of mp.spillMap) if (!sSeen.has(id)) { scene.remove(sp.m); sp.m.material.dispose(); spills.splice(spills.indexOf(sp), 1); mp.spillMap.delete(id); }
  // decoys (ghost helpers)
  const dSeen = new Set();
  for (const [id, x, z, ttl] of s.dc) {
    dSeen.add(id);
    let d = mp.decoys.get(id); if (!d) { d = makeDecoy(); d.position.set(x, 0, z); scene.add(d); mp.decoys.set(id, d); }
    d.userData.ttl = ttl;
  }
  for (const [id, d] of mp.decoys) if (!dSeen.has(id)) { scene.remove(d); mp.decoys.delete(id); }
}

function onMPEvent(m) {
  const at = _p.set(m.x ?? 0, 0.6, m.z ?? 0);
  switch (m.k) {
    case 'round':
      $('mpOver').classList.add('hidden'); mp.overUntil = 0;
      if (state === 'mp') {
        const a = rnd(0, Math.PI * 2); player.position.set(Math.cos(a) * 1.5, 0, 4 + Math.sin(a) * 0.6); svx = svz = 0; boost = 0; dashCD = 0; dashT = 0;
        mp.alive = true; setGhost(player, false); setWaiting(false); startMusic(); sfx.start(); if (m.map !== undefined) setMap(m.map); say(`Round ${m.n} · ${MAPS[mapIdx].name}. The last one is stirring…`, 3);
      }
      break;
    case 'wake': sfx.wake(); shake = 0.35; break;
    case 'spawn': sfx.spawn(); say(`A ${TYPE_NAME[m.type]} was left unclaimed too…`, 2.6); break;
    case 'bosswarn': bossWarning(m.type); sfx.boss(); shake = 0.5; say('Something big is coming through the door…', 2.8); break;
    case 'boss': $('warning').classList.remove('on'); shake = 0.6; say(BOSS_ARRIVED[m.type] || BOSS_ARRIVED.boss, 3.5); break;
    case 'cart': say('A cleaning cart is rolling through. Mind the wheels.', 3); sfx.spawn(); break;
    case 'chat': showChat(m.id, m.c); break;
    case 'coffee':
      burst(at, 26, [0xffc27a, 0xffffff, 0x8a4a24], 4, 0.08, 0.9, 1.5); shockwave(at, 0xffc27a);
      if (m.id === mp.id) { boost = boostMax; sfx.coffee(); popup('RUSH!', player.position, 'gold'); say('☕ Coffee! Run, run, run.', 2); }
      break;
    case 'claim':
      burst(at, 50, [0x35e68f, 0xffe06a, 0xffffff, 0xff3d9a], 6, 0.1, 1.2, 1.7); shockwave(at, 0x35e68f); sfx.claim(); shake = Math.max(shake, 0.4); confetti(80);
      if (m.id === mp.id) { popup('CLAIMED +50', player.position, 'good'); say('CLAIMED! They freeze. Attention is all they wanted.', 3, true); }
      else say(`${nameOf(m.id)} CLAIMED it! Everyone's pastries freeze.`, 2.6, true);
      break;
    case 'death':
      burst(at, 30, [0xc58a4a, 0xe0b070, 0x7a3d1c, 0xffffff], 6, 0.12, 1.1, 1.2);
      if (m.id === mp.id) { sfx.over(); shake = 0.7; say(`Claimed by ${m.by}. You're a ghost now: SPACE drops a decoy.`, 5); }
      else say(`${nameOf(m.id)} got claimed by a ${m.by.toLowerCase()}.`, 2.4);
      break;
    case 'shield':
      burst(at, 26, [0x4fa3ff, 0xffffff, 0x9ad0ff], 4, 0.08, 0.9, 1.5); shockwave(at, 0x4fa3ff);
      if (m.id === mp.id) { sfx.coffee(); popup('SHIELD', player.position, 'good'); say('🛡 Shield up. It absorbs one hit.', 2.4); }
      break;
    case 'shieldhit':
      burst(at, 30, [0x4fa3ff, 0xffffff], 6, 0.1, 1, 1.4); shockwave(at, 0x4fa3ff); shake = Math.max(shake, 0.3);
      if (m.id === mp.id) { sfx.claim(); popup('SHIELD!', player.position, 'good'); } else say(`${nameOf(m.id)}'s shield saved them!`, 2);
      break;
    case 'decoy': popup('DECOY!', at, 'warn'); sfx.close(); break;
    case 'roundover': showRoundOver(m); break;
  }
}
const TYPE_NAME = { bun: 'cinnamon bun', wiener: 'Danish pastry', kladd: 'sticky chocolate cake', princess: 'princess cake', boss: 'giant princess cake', megabun: 'mega cinnamon bun', semla: 'semla' };

function showRoundOver(m) {
  stopMusic(); $('warning').classList.remove('on');
  $('mpOverTitle').textContent = `ROUND ${m.n} OVER`;
  const winner = m.results[0];
  $('mpOverLine').textContent = winner ? `${winner.name} lasted the longest: ${winner.score} points.` : 'Everybody got claimed.';
  const ol = $('mpResults'); ol.replaceChildren();
  m.results.forEach((r, i) => {
    const li = document.createElement('li'); if (r.id === mp.id) li.className = 'me';
    for (const txt of [i + 1, (r.rec ? '★ ' : '') + r.name, r.score, `${r.time}s`]) { const s = document.createElement('span'); s.textContent = txt; li.append(s); }
    ol.append(li);
  });
  const rl = $('mpRecords'); rl.replaceChildren();
  (m.records || []).forEach((r, i) => {
    const li = document.createElement('li'); if (myName && r.name.toLowerCase() === myName.toLowerCase()) li.className = 'me';
    for (const txt of [i + 1, r.name, r.score]) { const s = document.createElement('span'); s.textContent = txt; li.append(s); }
    rl.append(li);
  });
  if (!(m.records || []).length) { const li = document.createElement('li'); li.className = 'note'; li.textContent = 'No records yet'; rl.append(li); }
  mp.overUntil = performance.now() + m.wait * 1000;
  $('mpOver').classList.remove('hidden');
}

// ---- quick chat: five canned phrases, shown as a bubble over the speaker ----
const CHAT_TEXT = ['Run!', 'Claim it!', 'Help!', 'Nice one!', 'Sorry!'];
const chats = [];
function showChat(id, c) {
  const owner = id === mp.id ? player : mp.remotes.get(id)?.g; if (!owner || !CHAT_TEXT[c]) return;
  for (let i = chats.length - 1; i >= 0; i--) if (chats[i].owner === owner) { owner.remove(chats[i].sp); chats[i].sp.material.map.dispose(); chats[i].sp.material.dispose(); chats.splice(i, 1); }
  const text = CHAT_TEXT[c];
  const tex = canvasTex(256, 96, (g, w, h) => {
    g.fillStyle = '#fff1d6'; g.beginPath(); g.roundRect(8, 8, w - 16, h - 30, 22); g.fill();
    g.beginPath(); g.moveTo(w / 2 - 14, h - 23); g.lineTo(w / 2 + 14, h - 23); g.lineTo(w / 2, h - 6); g.fill();
    g.fillStyle = '#2a1610'; g.font = '900 36px Nunito, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, (h - 30) / 2 + 8);
  });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, toneMapped: false, depthWrite: false, transparent: true }));
  sp.scale.set(1.9, 0.71, 1); sp.position.y = 2.55; owner.add(sp);
  chats.push({ owner, sp, until: performance.now() + 2800 });
  beep(id === mp.id ? 740 : 560, 0.06, 'triangle', 0.04);
}
function sendChat(c) { if (state === 'mp') mpSend({ t: 'chat', c }); }
document.querySelectorAll('#chat button').forEach(b => { b.onclick = () => sendChat(+b.dataset.c); });
$('chat').addEventListener('pointerdown', e => e.stopPropagation());
document.querySelectorAll('.tabs button').forEach(b => {
  b.onclick = () => {
    lbTab = b.dataset.tab;
    document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
    $('lbStartList').replaceChildren(); loadBoard();
  };
});

// arena minimap (bottom right): furniture, players, pastries, pickups, steam
const miniC = $('mini'), miniG = miniC.getContext('2d');
function drawMini() {
  const W = miniC.width, H = miniC.height, sx = x => (x + HALF_X) / (HALF_X * 2) * W, sz = z => (z + HALF_Z) / (HALF_Z * 2) * H, dot = (x, z, r, c) => { miniG.fillStyle = c; miniG.beginPath(); miniG.arc(sx(x), sz(z), r, 0, 6.3); miniG.fill(); };
  miniG.clearRect(0, 0, W, H); miniG.fillStyle = 'rgba(20,10,6,.55)'; miniG.fillRect(0, 0, W, H);
  miniG.fillStyle = 'rgba(255,241,214,.28)'; for (const o of MAPS[Math.max(0, mapIdx)].obs) miniG.fillRect(sx(o.x - o.w / 2), sz(o.z - o.d / 2), o.w / (HALF_X * 2) * W, o.d / (HALF_Z * 2) * H);
  if (DECK) { miniG.fillStyle = 'rgba(255,210,122,.16)'; miniG.fillRect(sx(DECK.x0), sz(DECK.z0), (DECK.ramp.x1 - DECK.x0) / (HALF_X * 2) * W, (DECK.z1 - DECK.z0) / (HALF_Z * 2) * H); miniG.fillRect(sx(DECK.ramp.x0), sz(DECK.z1), (DECK.ramp.x1 - DECK.ramp.x0) / (HALF_X * 2) * W, (DECK.ramp.z1 - DECK.z1) / (HALF_Z * 2) * H); }
  if (cartOn) { miniG.fillStyle = 'rgba(232,196,58,.7)'; miniG.fillRect(sx(cartObs.x - 1), sz(cartObs.z - 0.5), 2 / (HALF_X * 2) * W, 1 / (HALF_Z * 2) * H); }
  if (ventPhase(mp.tm + (performance.now() - mp.tmAt) / 1000) > 0) { miniG.strokeStyle = 'rgba(255,90,42,.9)'; miniG.lineWidth = 2; miniG.beginPath(); miniG.arc(sx(VENT.x), sz(VENT.z), VENT.r / (HALF_X * 2) * W, 0, 6.3); miniG.stroke(); }
  for (const [gx, gz] of MAPS[Math.max(0, mapIdx)].grates || []) { miniG.strokeStyle = ventCD > 0 ? 'rgba(255,90,42,.8)' : 'rgba(53,230,143,.9)'; miniG.lineWidth = 1.5; miniG.strokeRect(sx(gx) - 3, sz(gz) - 3, 6, 6); }
  for (const p of mp.picks.values()) dot(p.position.x, p.position.z, 2.5, '#' + p.userData.color.toString(16).padStart(6, '0'));
  for (const e of mp.ents.values()) dot(e.position.x, e.position.z, Math.max(2.5, e.userData.r * 3.2), '#ff8a3d');
  for (const r of mp.remotes.values()) dot(r.g.position.x, r.g.position.z, 3, r.alive ? '#fff1d6' : 'rgba(255,255,255,.3)');
  dot(player.position.x, player.position.z, 4, mp.alive ? '#6fe0ff' : 'rgba(111,224,255,.35)');
}

const _rv = new THREE.Vector3();
function updateMP(dt) {
  mp.miniT = (mp.miniT || 0) - dt; if (mp.miniT <= 0) { mp.miniT = 0.08; drawMini(); }
  // my own movement is client-side; ghosts use SPACE for a decoy instead of dashing
  if (mp.waiting) { dashQueued = false; mp.sendT = 0; } else {
  if (!mp.alive && dashQueued) { if (mp.decoyCD <= 0) mpSend({ t: 'ghost' }); dashQueued = false; }
  movePlayer(dt);
  mp.sendT += dt; if (mp.sendT >= 0.066) { mp.sendT = 0; mpSend({ t: 'pos', x: +player.position.x.toFixed(2), z: +player.position.z.toFixed(2), r: +facing.toFixed(2), ug: ventBusy ? 1 : 0 }); }
  }

  // interpolate everyone else toward their latest snapshot position
  const k = 1 - Math.exp(-dt * 14);
  for (const r of mp.remotes.values()) {
    const g = r.g, ox = g.position.x, oz = g.position.z;
    g.position.x += (r.tx - ox) * k; g.position.z += (r.tz - oz) * k;
    g.position.y += (heightAt(g.position.x, g.position.z) - g.position.y) * Math.min(1, dt * 14);
    g.rotation.y += angDiff(r.tr, g.rotation.y) * Math.min(1, dt * 12);
    const sp = Math.hypot(g.position.x - ox, g.position.z - oz) / Math.max(dt, 0.001); r.speed += (sp - r.speed) * Math.min(1, dt * 8);
    const pu = g.userData, mv = r.speed > 0.8, sw = mv ? Math.sin(time * (r.speed > 6 ? 22 : 15)) : 0;
    pu.legs[0].rotation.x = sw * 0.9; pu.legs[1].rotation.x = -sw * 0.9; pu.arms[0].rotation.x = -sw * 0.8; pu.arms[1].rotation.x = sw * 0.3 - 0.5; pu.torso.rotation.x = mv ? 0.18 : 0;
  }
  for (const e of mp.ents.values()) {
    const u = e.userData;
    e.position.x += (u.tx - e.position.x) * k; e.position.z += (u.tz - e.position.z) * k;
    e.rotation.y += angDiff(u.tr, e.rotation.y) * Math.min(1, dt * 10);
    if (u.mpAge < 0.55) { u.mpAge += dt; e.scale.setScalar(Math.max(0.001, easeOutBack(clamp01(u.mpAge / 0.55)))); } else if (u.mpAge < 90) { u.mpAge = 99; e.scale.setScalar(1); }
    if (u.sleep <= 0 && freeze <= 0 && Math.random() < dt * 11) { _v.set(rnd(-0.6, 0.6), rnd(0.8, 1.8), rnd(-0.6, 0.6)); emit(_p.set(e.position.x, 0.25, e.position.z), _v, Math.random() < 0.5 ? 0xc58a4a : 0x8a4a24, 0.055, 1.6, 9, 1); }
  }
  if (cartOn) cartObs.x = cartX(mp.tm + (performance.now() - mp.tmAt) / 1000); // smooth between snapshots
  for (let i = chats.length - 1; i >= 0; i--) { const c = chats[i]; if (performance.now() > c.until) { c.owner.remove(c.sp); c.sp.material.map.dispose(); c.sp.material.dispose(); chats.splice(i, 1); } }
  for (const d of mp.decoys.values()) { d.userData.ring.scale.setScalar(1 + Math.sin(time * 6) * 0.1); d.userData.ring.material.opacity = clamp01(d.userData.ttl / 1.5) * 0.9; d.rotation.y += dt; }
  for (const p of pickups) { /* pop-in handled by animate() */ }

  // HUD: my score, round info, board, ghost ability bar
  $('score').textContent = mp.score;
  const alive = mp.players.filter(p => p[4]).length;
  $('meta').textContent = `Round ${mp.round} · ${alive}/${mp.players.length} alive · ${mp.claims} claim${mp.claims === 1 ? '' : 's'}`;
  $('dashLabel').innerHTML = mp.waiting ? 'SPECTATING' : mp.alive ? 'DASH <kbd>SPACE</kbd>' : '👻 DECOY <kbd>SPACE</kbd>';
  if (!mp.alive && !mp.waiting) { $('dashFill').style.transform = `scaleX(${1 - mp.decoyCD / 6})`; $('dash').classList.toggle('ready', mp.decoyCD <= 0); }
  mp.boardT -= dt;
  if (mp.boardT <= 0) {
    mp.boardT = 0.4; $('mpCount').textContent = mp.players.length;
    const rows = [...mp.players].sort((a, b) => b[5] - a[5]), ol = $('mpList'); ol.replaceChildren();
    const top = rows.slice(0, 8), meIdx = rows.findIndex(p => p[0] === mp.id);
    if (meIdx >= 8) top.push(rows[meIdx]);
    for (const p of top) {
      const li = document.createElement('li'); if (p[0] === mp.id) li.className = 'me';
      const name = p[0] === mp.id ? myName : (mp.roster.get(p[0]) || '…');
      for (const txt of [rows.indexOf(p) + 1, (p[4] ? '' : '👻 ') + name, p[5]]) { const s = document.createElement('span'); s.textContent = txt; li.append(s); }
      ol.append(li);
    }
  }
  if (mp.overUntil) $('mpCountdown').textContent = `Next round in ${Math.max(0, Math.ceil((mp.overUntil - performance.now()) / 1000))}s`;
}

// ---------- Boot ----------
setMap(menuMap()); resetWorld(Infinity); // menu: the last one sleeps in the spotlight
const clock = new THREE.Clock();
function loop() {
  const dt = Math.min(clock.getDelta(), 0.05); time += dt;
  if (state === 'play' && !paused) update(dt); else if (state === 'mp') updateMP(dt);
  const sdt = slow > 0 ? dt * 0.25 : dt; // brief slow-motion when you get caught
  if (slow > 0) slow -= dt;
  if (state === 'over') overT += dt;
  animate(sdt); updateCamera(sdt);
  composer.render();
  requestAnimationFrame(loop);
}
loop();
requestAnimationFrame(() => requestAnimationFrame(() => $('loading').classList.add('done'))); // first frame is up: hide the loading screen
window.__game = { get state() { return state; }, get score() { return score; }, player, enemies: () => enemies, start };
