// 문명 관찰자 — 카메라·연결·선택. 플레이어는 없다. 오직 지켜본다.
import * as THREE from './vendor/three.module.js';
import { WorldScene } from './scene.js';
import { UI } from './ui.js';

const canvas = document.getElementById('view');
const isMobile = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
const quality = isMobile ? 'low' : 'high';

const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isMobile ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.22;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(44, innerWidth / innerHeight, 0.4, 700);
const world = new WorldScene(scene, quality);

// ── 카메라 ────────────────────────────────────────────────────────────────
const cam = {
  theta: 0.72, phi: 0.74, dist: 58,
  target: new THREE.Vector3(0, 0.5, 0),
  want: new THREE.Vector3(0, 0.5, 0),
  follow: false, followId: null,
};
const HOME = { theta: 0.72, phi: 0.74, dist: 58 };

function updateCamera(dt) {
  // 따라가기
  if (cam.follow && cam.followId != null) {
    const p = world.selectedAgentPos(cam.followId);
    if (p) cam.want.copy(p);
    else { cam.follow = false; cam.followId = null; }
  }
  const k = 1 - Math.pow(0.00005, dt);
  cam.target.lerp(cam.want, k);
  cam.target.x = THREE.MathUtils.clamp(cam.target.x, -80, 80);
  cam.target.z = THREE.MathUtils.clamp(cam.target.z, -84, 84);
  cam.target.y = THREE.MathUtils.clamp(cam.target.y, 0.4, 10);

  const cp = Math.cos(cam.phi), sp = Math.sin(cam.phi);
  camera.position.set(
    cam.target.x + cam.dist * cp * Math.sin(cam.theta),
    cam.target.y + cam.dist * sp,
    cam.target.z + cam.dist * cp * Math.cos(cam.theta),
  );
  camera.lookAt(cam.target);
}

function resetCamera() {
  cam.theta = HOME.theta; cam.phi = HOME.phi; cam.dist = HOME.dist;
  cam.want.set(0, 0.5, 0);
  cam.follow = false; cam.followId = null;
  selectedId = null;
  syncSelection();
}

function panByPixels(dx, dy) {
  const scale = cam.dist * 0.0022;
  const forward = new THREE.Vector3(cam.target.x - camera.position.x, 0, cam.target.z - camera.position.z).normalize();
  const right = new THREE.Vector3(forward.z, 0, -forward.x);
  cam.want.addScaledVector(right, -dx * scale);
  cam.want.addScaledVector(forward, -dy * scale * 1.35);
  if (cam.follow) { cam.follow = false; }
}

// ── 입력 ──────────────────────────────────────────────────────────────────
const pointers = new Map();
let dragging = false, dragMoved = 0, dragStart = 0, panMode = false;
let lastPinch = 0, lastMid = null;

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  dragging = true; dragMoved = 0; dragStart = performance.now();
  panMode = e.button === 2 || e.button === 1 || e.ctrlKey || pointers.size > 1;
  hideHint();
  if (pointers.size === 2) {
    const pts = [...pointers.values()];
    lastPinch = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    lastMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
  }
});

canvas.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
  prev.x = e.clientX; prev.y = e.clientY;
  dragMoved += Math.abs(dx) + Math.abs(dy);
  if (!dragging) return;

  if (pointers.size >= 2) {
    const pts = [...pointers.values()];
    const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    if (lastPinch > 0) {
      const factor = d / lastPinch;
      cam.dist = THREE.MathUtils.clamp(cam.dist / factor, 9, 150);
    }
    lastPinch = d;
    const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    if (lastMid) panByPixels(mid.x - lastMid.x, mid.y - lastMid.y);
    lastMid = mid;
    return;
  }
  if (panMode || e.buttons === 2) {
    panByPixels(dx, dy);
  } else if (e.pointerType === 'touch' || e.buttons === 1) {
    cam.theta -= dx * (e.pointerType === 'touch' ? 0.0062 : 0.0042);
    cam.phi = THREE.MathUtils.clamp(cam.phi + dy * (e.pointerType === 'touch' ? 0.0052 : 0.0038), 0.16, 1.32);
    if (cam.follow) { /* 따라가면서 회전은 유지 */ }
  }
});

function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size === 0) dragging = false;
  if (pointers.size < 2) { lastPinch = 0; lastMid = null; }
  if (pointers.size === 0 && dragMoved < 10 && performance.now() - dragStart < 2600) {
    handleTap(e.clientX, e.clientY, e.pointerType === 'touch');
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.dist = THREE.MathUtils.clamp(cam.dist * Math.exp(e.deltaY * 0.0011), 9, 150);
  hideHint();
}, { passive: false });

// 키보드
const keys = new Set();
addEventListener('keydown', (e) => { keys.add(e.code); });
addEventListener('keyup', (e) => keys.delete(e.code));
function keyboardCamera(dt) {
  const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const r = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  if (keys.has('KeyQ')) cam.theta += dt * 1.2;
  if (keys.has('KeyE')) cam.theta -= dt * 1.2;
  if (keys.has('Equal') || keys.has('NumpadAdd')) cam.dist = Math.max(9, cam.dist - dt * 28);
  if (keys.has('Minus') || keys.has('NumpadSubtract')) cam.dist = Math.min(150, cam.dist + dt * 28);
  if (f || r) {
    const speed = cam.dist * 0.9 * dt;
    const forward = new THREE.Vector3(cam.want.x - camera.position.x, 0, cam.want.z - camera.position.z).normalize();
    const right = new THREE.Vector3(forward.z, 0, -forward.x);
    cam.want.addScaledVector(forward, f * speed);
    cam.want.addScaledVector(right, r * speed);
    cam.follow = false;
  }
}

// ── 선택 ──────────────────────────────────────────────────────────────────
let selectedId = null;
let selectedBuilding = null;

function handleTap(x, y, touch) {
  const agents = world.agentScreenPositions(camera, innerWidth, innerHeight);
  let best = null, bd = touch ? 48 : 34;
  const sorted = agents.map((a) => ({ ...a, d: Math.hypot(a.x - x, a.y - y) })).sort((p, q) => p.d - q.d);
  for (const a of sorted) {
    if (a.d < bd) { bd = a.d; best = a; }
  }
  // 손가락은 작은 주민을 놓치기 쉬우니, 아주 가까운 한 명이 뚜렷하면 잡아 준다
  if (!best && touch && sorted.length) {
    const second = sorted[1] ? sorted[1].d : 999;
    if (sorted[0].d < 90 && second - sorted[0].d > 26) best = sorted[0];
  }
  if (best) {
    selectedId = best.id;
    selectedBuilding = null;
    cam.follow = true; cam.followId = best.id;
    const p = world.selectedAgentPos(best.id);
    if (p) cam.want.copy(p);
    cam.dist = Math.min(cam.dist, 17);
    ui.showAgent(best.id, lastState);
    syncSelection();
    return;
  }
  // 건물
  let bb = null, bbd = 30;
  for (const [, entry] of world.buildings) {
    const v = new THREE.Vector3(entry.x, entry.type === 'watchtower' ? 3.5 : 1.6, entry.z).project(camera);
    if (v.z > 1) continue;
    const sx = (v.x * 0.5 + 0.5) * innerWidth;
    const sy = (-v.y * 0.5 + 0.5) * innerHeight;
    const d = Math.hypot(sx - x, sy - y);
    if (d < bbd) { bbd = d; bb = entry; }
  }
  if (bb) {
    selectedId = null; selectedBuilding = bb;
    cam.follow = false;
    cam.want.set(bb.x, 1.2, bb.z);
    cam.dist = Math.min(cam.dist, 34);
    ui.showBuilding(bb.id, lastState);
    syncSelection();
    return;
  }
  // 빈 곳 — 선택 해제
  selectedId = null; selectedBuilding = null;
  cam.follow = false;
  ui.closeCard();
  syncSelection();
}

function syncSelection() {
  if (lastState) {
    for (const a of lastState.agents) a.selected = a.id === selectedId;
    world.syncAgents(lastState.agents, lastState.age);
  }
}

function hideHint() {
  const h = document.getElementById('hint');
  if (h) h.classList.add('fade');
}

// ── 연결 ──────────────────────────────────────────────────────────────────
let ws = null;
let lastState = null;
let worldReady = false;
let retryTimer = null;
let lastNodesAt = 0;

const ui = new UI({
  onSpeed: (v) => { send({ t: 'speed', v }); },
  onResetCamera: () => { resetCamera(); },
  onCloseCard: () => { selectedId = null; selectedBuilding = null; cam.follow = false; syncSelection(); },
});

function send(obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}

function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => { ui.setConnected(true); clearTimeout(retryTimer); };
  ws.onclose = () => { ui.setConnected(false); retryTimer = setTimeout(connect, 1600); };
  ws.onerror = () => { try { ws.close(); } catch (e) {} };
  ws.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch (err) { return; }
    if (m.t === 'hello') initWorld(m);
    else if (m.t === 'snap') applyState(m);
  };
}
connect();

function initWorld(msg) {
  if (worldReady) return;
  worldReady = true;
  world.setDefs(msg.defs || {});
  world.buildTerrain(msg.static.layout);
  world.buildResources(msg.static);
  world.initWeather();
  world.updateNodes(msg.state.nodes);
  ui.setDefs(msg.defs);
  document.getElementById('boot').classList.add('gone');
  setTimeout(() => { const b = document.getElementById('boot'); if (b) b.remove(); }, 800);
  applyState(msg.state);
}

function applyState(s) {
  lastState = s;
  if (!worldReady) return;
  s.agents.forEach((a) => { a.selected = a.id === selectedId; });
  ui.setMeta(s);
  world.syncBuildings(s.buildings, s.age);
  world.syncAgents(s.agents.map((a) => ({ ...a, selected: a.id === selectedId })), s.age);
  const now = performance.now();
  if (now - lastNodesAt > 480) {
    lastNodesAt = now;
    world.updateNodes(s.nodes);
  }
  if (selectedId != null && !s.agents.some((a) => a.id === selectedId)) {
    selectedId = null; cam.follow = false; ui.closeCard();
  }
  if (s.speed != null && ui.speed !== s.speed && performance.now() - (ui._speedAt || 0) > 1500) {
    ui.speed = s.speed;
    document.querySelectorAll('#speed button').forEach((b) => b.classList.toggle('on', Number(b.dataset.speed) === s.speed));
  }
}

// ── 라벨 ──────────────────────────────────────────────────────────────────
const labelLayer = document.getElementById('labels');
const labelMap = new Map();
function setLabel(key, text, wx, wy, wz, cls = '') {
  let el = labelMap.get(key);
  if (!el) { el = document.createElement('div'); el.className = 'flabel ' + cls; labelLayer.appendChild(el); labelMap.set(key, el); }
  const v = new THREE.Vector3(wx, wy, wz).project(camera);
  if (v.z > 1) { el.style.display = 'none'; return; }
  el.style.display = '';
  el.innerHTML = text;
  el.style.left = ((v.x * 0.5 + 0.5) * innerWidth) + 'px';
  el.style.top = ((-v.y * 0.5 + 0.5) * innerHeight) + 'px';
}
function updateLabels() {
  const seen = new Set();
  if (lastState) {
    for (const b of lastState.buildings) {
      if (b.built) continue;
      const key = 'b' + b.id;
      seen.add(key);
      setLabel(key, `공사 <span class="pct">${Math.round(b.p * 100)}%</span>`, b.x, 4.4, b.z, 'build');
    }
  }
  if (selectedId != null) {
    const p = world.selectedAgentPos(selectedId);
    const a = lastState && lastState.agents.find((x) => x.id === selectedId);
    if (p && a) {
      const key = 'sel';
      seen.add(key);
      setLabel(key, a.n, p.x, p.y + 1.15, p.z, 'name');
    }
  }
  for (const [k, el] of labelMap) {
    if (!seen.has(k)) { el.remove(); labelMap.delete(k); }
  }
}

// ── 루프 ──────────────────────────────────────────────────────────────────
let last = performance.now();
function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000));
  last = t;
  if (!worldReady || !lastState) return;
  try {
    world.camTarget = cam.target;
    world.tickVisual(dt, {
      hour: lastState.hour + lastState.minute / 60,
      weather: lastState.weather,
      era: lastState.age,
    });
    keyboardCamera(dt);
    updateCamera(dt);
    updateLabels();
    renderer.render(scene, camera);
  } catch (e) {
    if (!loop._warned) { loop._warned = true; console.error('render', e); }
  }
}
requestAnimationFrame(loop);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// 검증용 훅 (화면에는 영향 없음)
window.__civ = {
  get state() { return lastState; },
  world, camera, ui,
  screenOf(id) {
    const p = world.selectedAgentPos(id);
    if (!p) return null;
    const v = p.clone().project(camera);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
  },
  select(id) {
    const a = lastState && lastState.agents.find((x) => x.id === id);
    if (!a) return false;
    selectedId = id; cam.follow = true; cam.followId = id;
    const p = world.selectedAgentPos(id);
    if (p) cam.want.copy(p);
    ui.showAgent(id, lastState);
    syncSelection();
    return true;
  },
  deselect() { selectedId = null; selectedBuilding = null; cam.follow = false; ui.closeCard(); syncSelection(); },
  cameraState: () => ({ theta: cam.theta, phi: cam.phi, dist: cam.dist, x: camera.position.x, y: camera.position.y, z: camera.position.z, target: cam.target.toArray(), follow: cam.follow, followId: cam.followId, selectedId }),
  setCamera(o) { if (o.theta != null) cam.theta = o.theta; if (o.phi != null) cam.phi = o.phi; if (o.dist != null) cam.dist = o.dist; },
  counts: () => ({ agents: world.agents.size, buildings: world.buildings.size, drawCalls: renderer.info.render.calls }),
};
