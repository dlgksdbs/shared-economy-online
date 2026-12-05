// LIVING WORLD 3D — 1인칭 클라이언트
import * as THREE from './vendor/three.module.js';
import { buildTown } from './town.js';
import { Environment } from './environment.js';
import { buildCharacter, animateCharacter, attachTool, buildViewmodel, nameTag } from './models.js';
import { UI } from './ui.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const lerpAngle = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};
const isTouch = matchMedia('(pointer: coarse)').matches || window.innerWidth < 820;

// ── 시점 감도 ────────────────────────────────────────────────────────────────
// 화면 드래그 1px 당 회전(rad). 배틀 아레나(0.0069)보다 확실히 빠릿하게 잡았다.
// 도움말(❔) 안의 슬라이더로 0.4× ~ 2.4× 까지 조절하고 폰에 저장한다.
const LOOK = { yaw: 0.0098, pitch: 0.0070, mouseMul: 0.34, fsBoost: 1.12, scale: 1 };
try {
  const saved = parseFloat(localStorage.getItem('lw-look-scale'));
  if (Number.isFinite(saved)) LOOK.scale = clamp(saved, 0.4, 2.4);
} catch (e) { /* 사생활 보호 모드 */ }
const isFullscreenNow = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
const lookSens = (base) => base * LOOK.scale * (isFullscreenNow() ? LOOK.fsBoost : 1);
function setLookScale(v) {
  const n = Math.round(clamp(Number(v) || 1, 0.4, 2.4) * 100) / 100;
  LOOK.scale = n;
  try { localStorage.setItem('lw-look-scale', String(n)); } catch (e) { /* 저장 못 해도 이번 판은 적용 */ }
  if (ui) ui.refreshSensLabel();
  return n;
}
// 화면을 민 만큼 고개가 돈다 (터치 드래그 · PC 포인터 락이 같은 함수를 쓴다)
function applyLook(dx, dy, mul = 1) {
  if (!dx && !dy) return;
  player.yaw -= dx * lookSens(LOOK.yaw) * mul;
  player.pitch = clamp(player.pitch - dy * lookSens(LOOK.pitch) * mul, -1.15, 1.15);
}

let layout, defs, ui;
let scene, camera, renderer, town, env, vm;
let clock;
let world = null;           // 최신 서버 상태
let npcRows = [];
let npcMeta = new Map();
let ws = null;
let joined = false;
let reconnectTimer = null;

const player = { x: 0, z: 16, yaw: 0, pitch: 0, building: null, speed: 0 };
const keys = new Set();
const touch = { moveX: 0, moveZ: 0, sprint: false, sneak: false };
// 부드러운 가감속 — 입력이 곧 속도가 아니라, 속도가 목표를 향해 차오르고 잦아든다 (m/s)
const velWorld = { x: 0, z: 0 };
let bobPhase = 0;         // 걸음 박자 (카메라·손이 같은 박자를 쓴다)
let stepDist = 0;         // 발소리용 누적 이동 거리
let fovNow = 72;
let strafeAmt = 0;        // 좌우 이동량 (카메라 기울기)

let chars = new Map();      // id → {group, data, target, tag, tool}
let remotePlayers = new Map();
const doors = [];
let currentInt = null;
let lastStateAt = 0;
let lastMoveSent = 0;
let lastPromptAt = 0;
let pendingIntent = null;

// ── 오디오 (사용자 제스처 뒤에 시작) ─────────────────────────────────────────
const Sound = {
  ctx: null, master: null, noiseBuf: null, ambient: null,
  init() {
    if (this.ctx) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      // 바람 소리
      const src = this.ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
      const g = this.ctx.createGain(); g.gain.value = 0.035;
      src.connect(f); f.connect(g); g.connect(this.master); src.start();
      this.ambient = g;
    } catch (e) { /* ignore */ }
  },
  noise(dur = 0.12, freq = 900, gain = 0.25, type = 'bandpass') {
    if (!this.ctx) return;
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = 1.2;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(gain, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(); s.stop(this.ctx.currentTime + dur);
  },
  tone(freq = 440, dur = 0.12, gain = 0.12, type = 'sine') {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(gain, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    o.connect(g); g.connect(this.master); o.start(); o.stop(this.ctx.currentTime + dur);
  },
  step() { this.noise(0.09, 240, 0.22, 'lowpass'); },
  door() { this.tone(180, 0.35, 0.05, 'sawtooth'); this.noise(0.25, 600, 0.06); },
  hit() { this.noise(0.1, 1600, 0.3); this.tone(220, 0.08, 0.08, 'square'); },
  coin() { this.tone(880, 0.08, 0.09); setTimeout(() => this.tone(1180, 0.1, 0.08), 70); },
  ok() { this.tone(660, 0.12, 0.08); setTimeout(() => this.tone(990, 0.16, 0.06), 90); },
  fail() { this.tone(180, 0.2, 0.1, 'sawtooth'); },
  discover() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.5, 0.07), i * 120)); },
};

// ── 부트 ────────────────────────────────────────────────────────────────────
async function boot() {
  clock = new THREE.Clock();
  renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.6 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  const QUALITY = new URLSearchParams(location.search).get('quality');
  renderer.shadowMap.enabled = QUALITY !== 'low';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if (QUALITY === 'low') { renderer.setPixelRatio(0.6); renderer.setSize(window.innerWidth, window.innerHeight); }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 520);
  camera.rotation.order = 'YXZ';
  scene.add(camera);
  scene.add(new THREE.AmbientLight('#ffffff', 0.05));

  env = new Environment(scene, renderer);
  const status = (t, p) => { $('load-status').textContent = t; if (p) $('load-bar').style.width = p + '%'; };
  status('땅과 길을 만드는 중…', 12);
  const [lay, dfn] = await Promise.all([
    fetch('/api/layout').then((r) => r.json()),
    fetch('/api/defs').then((r) => r.json()),
  ]);
  layout = lay; defs = dfn;
  status('집과 지붕을 올리는 중…', 34);
  await new Promise((r) => setTimeout(r, 30));
  town = buildTown(scene, layout);
  town.windows ||= [];
  doors.push(...town.doors);
  status('주민을 깨우는 중…', 62);

  // 1인칭 팔 — 화면 비율에 맞춰 '화면 오른쪽 아래'에 앉힌다 (예전엔 화면 밖에 있어 안 보였다)
  vm = buildViewmodel();
  camera.add(vm.root);
  layoutViewmodel();
  const handLight = new THREE.PointLight('#ffe6c8', 2.4, 16, 1.5);
  window.__handLight = handLight;
  handLight.position.set(0.1, -0.25, 0.1);
  camera.add(handLight);

  // 충돌체 준비
  colliders = layout.colliders.map((c) => ({ x0: c.x - c.w / 2, x1: c.x + c.w / 2, z0: c.z - c.d / 2, z1: c.z + c.d / 2, h: c.h }));

  ui = new UI({
    defs, layout, onAct: sendAct, onClose: onPanelToggle,
    look: { get: () => LOOK.scale, set: setLookScale },
  });
  buildInteractionTargets();
  status('마을에 연결하는 중…', 82);
  setupInput();
  setupNetwork();
  updateLoadReady();
  requestAnimationFrame(loop);
}

let colliders = [];

function updateLoadReady() {
  const btn = $('enter-btn');
  btn.disabled = false;
  $('load-bar').style.width = '100%';
  $('load-status').textContent = '준비 완료 — 이름을 적고 들어가세요.';
  btn.textContent = '마을로 들어가기';
  const saved = localStorage.getItem('lw-name');
  if (saved && !$('name-input').value) $('name-input').value = saved;
  btn.onclick = () => enter();
  const params = new URLSearchParams(location.search);
  if (params.get('auto') === '1') {
    if (params.get('name')) $('name-input').value = params.get('name');
    setTimeout(enter, 120);
  }
}

function enter() {
  if (joined) return;
  const name = ($('name-input').value || '').trim().slice(0, 12) || '나그네';
  localStorage.setItem('lw-name', name);
  Sound.init();
  const token = localStorage.getItem('lw-token') || (crypto.randomUUID ? crypto.randomUUID() : 'tok' + Math.random().toString(36).slice(2));
  localStorage.setItem('lw-token', token);
  $('enter-btn').disabled = true;
  $('load-status').textContent = '세계에 들어가는 중…';
  connect(token, name);
}

// ── 네트워크 ────────────────────────────────────────────────────────────────
function setupNetwork() { /* connect 는 enter 에서 */ }

function connect(token, name) {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => {
    ws.send(JSON.stringify({ t: 'join', token, name }));
  };
  ws.onmessage = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch (e) { return; }
    handleMessage(msg);
  };
  ws.onclose = () => {
    if (!joined) return;
    $('load-status').textContent = '연결이 끊겼다. 다시 연결하는 중…';
    ui && ui.toast({ type: 'crime', icon: '⚠️', title: '연결 끊김', text: '서버와 다시 연결을 시도한다.' });
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => connect(token, name), 3000);
  };
  ws.onerror = () => { /* onclose 처리 */ };
}

let myToken = '';
function handleMessage(msg) {
  if (msg.t === 'welcome') {
    joined = true;
    myToken = msg.token;
    world = msg;
    npcRows = [];
    npcMeta = new Map(msg.npcs.map((n) => [n.id, n]));
    for (const p of msg.players || []) ensureRemotePlayer(p);
    $('loading').style.opacity = '0';
    setTimeout(() => { $('loading').hidden = true; }, 650);
    $('hud').hidden = false;
    $('mobile').hidden = !isTouch;
    setPlayerFromServer(msg.you, true);
    ui.setState({ ...msg, time: msg.world.time, weather: msg.world.weather, season: msg.world.season, news: msg.world.news, npcs: [], you: msg.you, shops: {} });
    env.setTime(msg.world.time.hour, msg.world.time.minute, msg.world.weather, msg.world.season);
    applyTime({ time: msg.world.time, weather: msg.world.weather, season: msg.world.season });
    for (const ev of []) ui.toast(ev);
    ui.chat('아르벨', '마을에 오신 것을 환영합니다. 시청 게시판에서 일자리를 찾아보세요.', 'npc');
    if (!isTouch) requestLock();
    return;
  }
  if (msg.t === 'state') {
    world = msg;
    npcRows = msg.npcs || [];
    lastStateAt = Date.now();
    ui.setState(msg);
    applyTime(msg);
    handleEvents(msg.events || []);
    updateChat(msg.says || []);
    if (!msg._placed) setPlayerFromServer(msg.you, false);
    if (msg.you && msg.you.wanted > 0) setPromptWanted();
    syncNpcs(npcRows);
    syncPlayers(msg.players);
    return;
  }
  if (msg.t === 'ack') {
    handleAck(msg);
    return;
  }
  if (msg.t === 'chat') {
    ui.chat(msg.name, msg.text, msg.id === (world && world.you.id) ? 'mine' : '');
    return;
  }
  if (msg.t === 'pong') return;
}

function handleAck(res) {
  if (res.teleport) {
    player.x = res.teleport.x; player.z = res.teleport.z;
    if (typeof res.teleport.yaw === 'number') player.yaw = res.teleport.yaw - Math.PI;
    fadeTeleport(() => {});
  }
  if (res.ok === false && res.msg && !['shop'].includes(res.kind)) {
    ui.toast({ type: 'crime', icon: '✕', title: '할 수 없다', text: res.msg });
    Sound.fail();
  }
  if (res.ok && res.msg && ['work', 'craft', 'eat', 'bank', 'rest', 'job', 'buy', 'sell', 'exit', 'use'].includes(res.kind)) {
    if (!['buy', 'sell'].includes(res.kind)) ui.toast({ icon: '✓', title: '완료', text: res.msg });
  }
  if (res.ok && res.kind === 'work') { Sound.hit(); vm.play('swing', 700); }
  if (res.ok && res.kind === 'craft') { Sound.hit(); vm.play('swing', 800); }
  if (res.ok && res.kind === 'steal') {
    if (res.success) { Sound.coin(); vm.play('reach', 900); }
    else { Sound.fail(); }
    if (res.success && res.msg) ui.toast({ type: res.seen ? 'crime' : '', icon: res.seen ? '⚠️' : '🌒', title: res.seen ? '들켰다' : '성공', text: res.msg });
    if (res.success && !res.seen) Sound.ok();
    if (res.wanted) $('vignette').classList.add('wanted');
  }
  if (res.ok && res.kind === 'discover') {
    Sound.discover();
    ui.toast({ icon: '⭐', title: '숨겨진 장소', text: res.msg });
  }
  if (res.kind === 'shop' && res.shop) {
    if (pendingIntent === 'eat') { openEatFromShop(res); pendingIntent = null; }
    else ui.onAck(res);
    return;
  }
  if (res.kind === 'talk' || res.kind === 'buy' || res.kind === 'sell' || res.kind === 'shop') {
    ui.onAck(res);
    if (res.kind === 'talk') Sound.tone(520, 0.06, 0.05);
  }
  if (res.kind === 'work' || res.kind === 'craft') refreshStationPanel();
}

// ── 상태 반영 ────────────────────────────────────────────────────────────────
function setPlayerFromServer(you, hard) {
  if (!you) return;
  if (hard) {
    player.x = you.x; player.z = you.z;
    player.yaw = (you.yaw || 0) - Math.PI;
  } else if (!joined) {
    player.x = you.x; player.z = you.z;
  }
  // 서버가 강제로 옮긴 경우(텔레포트)와 클라이언트 예측이 크게 벌어졌을 때만 보정
  if (!hard) {
    const d = Math.hypot(player.x - you.x, player.z - you.z);
    if (d > 8) { player.x = you.x; player.z = you.z; }
  }
  if (you.hunger >= 95) $('bar-hunger').style.background = '#d7706a';
}

function applyTime(state) {
  if (!state.time) return;
  const key = `${state.time.day}-${state.time.hour}-${state.time.minute}-${state.weather}`;
  if (applyTime._key === key) return;
  applyTime._key = key;
  env.setTime(state.time.hour, state.time.minute, state.weather, state.season);
  const night = state.time.phase === 'night';
  for (const l of town.lights) l.intensity = night ? 40 : 30;
  for (const l of town.lamps) l.intensity = night ? 48 : 0;
  for (const w of town.windows) w.material.emissiveIntensity = night ? 0.85 : 0.0;
  if (town.lampGlass) { /* noop */ }
  scene.traverse((o) => {
    if (o.userData && o.userData.lampGlass) o.userData.lampGlass.material.color.set(night ? '#ffd9a0' : '#8a8a86');
  });
}

function handleEvents(events) {
  for (const ev of events) {
    ui.toast(ev);
    if (ev.type === 'title') Sound.discover();
    if (ev.type === 'hidden_job') Sound.discover();
    if (ev.type === 'crime') Sound.fail();
    if (ev.type === 'caught') Sound.fail();
  }
}

const seenSays = new Set();
function updateChat(says) {
  for (const s of says) {
    if (seenSays.has(s.t)) continue;
    seenSays.add(s.t);
    if (s.kind === 'player') continue;
    ui.chat(s.name, s.text, 'npc');
    if (seenSays.size > 200) seenSays.clear();
  }
}

function setPromptWanted() { $('vignette').classList.add('wanted'); }

// ── NPC · 다른 플레이어 ──────────────────────────────────────────────────────
const TOOL_BY_JOB = { farmer: 'hoe', miner: 'pickaxe', woodcutter: 'axe', fisher: 'rod', blacksmith: 'hammer', guard: 'sword', cook: 'ladle' };

function ensureNpc(id) {
  if (chars.has(id)) return chars.get(id);
  const meta = npcMeta.get(id);
  if (!meta) return null;
  const g = buildCharacter(meta.look);
  scene.add(g);
  const tag = nameTag(meta.name, meta.jobName);
  tag.position.y = 2.15;
  g.add(tag);
  const tool = TOOL_BY_JOB[meta.job] || null;
  if (tool) attachTool(g, tool);
  const c = { group: g, tag, meta, tx: 0, tz: 0, tyaw: 0, state: 'idle', building: null, visible: true, working: false, slept: false, placed: false };
  chars.set(id, c);
  return c;
}

function syncNpcs(list) {
  if (!list) return;
  const myBuilding = currentBuilding();
  for (const row of list) {
    const [id, x, z, yaw, state, building, sleeping] = row;
    const c = ensureNpc(id);
    if (!c) continue;
    c.tx = x; c.tz = z; c.tyaw = yaw || 0;
    if (!c.placed) { c.group.position.set(x, 0, z); c.group.rotation.y = yaw || 0; c.placed = true; }
    c.state = state;
    c.building = building || null;
    c.sleeping = !!sleeping;
    const sameRoom = !c.building || (myBuilding && myBuilding.id === c.building);
    const dist = Math.hypot(x - player.x, z - player.z);
    const viewDist = (new URLSearchParams(location.search).get('quality') === 'low') ? 34 : 70;
    c.visible = sameRoom && dist < viewDist && !(c.sleeping && !myBuilding);
    c.group.visible = c.visible;
    if (c.tag) c.tag.visible = c.visible && dist < 12 && dist > 3.2;
    c.working = state === 'work' && !!TOOL_BY_JOB[c.meta.job];
  }
}

function syncPlayers(list) {
  if (!list) return;
  const active = new Set();
  for (const [id, name, x, z, yaw] of list) {
    active.add(id);
    let c = remotePlayers.get(id);
    if (!c) {
      const g = buildCharacter({ skin: '#e9c0a0', shirt: '#4a6a8a', pants: '#333c4a', hair: '#2a2018', hairStyle: 'short', height: 1.72 });
      const tag = nameTag(name, '모험가');
      tag.position.y = 2.2;
      g.add(tag);
      scene.add(g);
      c = { group: g, tag, name, tx: x, tz: z, tyaw: yaw || 0, hidden: false, placed: false };
      g.position.set(x, 0, z);
      remotePlayers.set(id, c);
    }
    c.tx = x; c.tz = z; c.tyaw = yaw;
    c.group.visible = true;
  }
  for (const [id, c] of remotePlayers) {
    if (!active.has(id)) { c.group.visible = false; }
  }
}

function currentBuilding() {
  for (const b of layout.buildings) {
    if (Math.abs(player.x - b.x) <= b.w / 2 + 0.1 && Math.abs(player.z - b.z) <= b.d / 2 + 0.1) return b;
  }
  return null;
}

// ── 입력 ────────────────────────────────────────────────────────────────────
let pointerLocked = false;
let sneaking = false;

function setupInput() {
  const canvas = $('game');
  window.addEventListener('resize', onResize);
  onResize();

  canvas.addEventListener('click', () => {
    if (ui.panel) return;
    if (!isTouch) requestLock();
  });
  document.addEventListener('pointerlockchange', () => {
    pointerLocked = document.pointerLockElement === canvas;
    if (!pointerLocked) { keys.clear(); }
  });
  document.addEventListener('mousemove', (e) => {
    if (!pointerLocked || ui.panel) return;
    applyLook(e.movementX, e.movementY, LOOK.mouseMul);
  });
  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.id === 'chat-input') return;
    const k = e.code;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ControlLeft'].includes(k)) e.preventDefault();
    if (k === 'Escape') { if (ui.panel) ui.close(); return; }
    if (ui.panel) return;
    if (k === 'KeyE' || k === 'Space') { interact(); return; }
    if (k === 'KeyI') { ui.open('bag'); return; }
    if (k === 'KeyJ') { ui.open('journal'); return; }
    if (k === 'KeyM') { ui.open('map'); return; }
    if (k === 'KeyH') { ui.open('help'); return; }
    if (k === 'KeyT' || k === 'Enter') { openChat(); return; }
    if (k === 'KeyF') { toggleTorch(); return; }
    if (k === 'ShiftLeft' || k === 'ShiftRight') keys.add('sprint');
    else if (k === 'ControlLeft' || k === 'KeyC') { if (e.repeat) return; sneaking = !sneaking; ui.toast({ icon: '👣', title: '', text: sneaking ? '몸을 낮췄다. 발소리가 작아진다.' : '일어섰다.' }); }
    else keys.add(k);
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.delete('sprint');
    else keys.delete(e.code);
  });
  // 채팅
  $('chat-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const text = $('chat-input').value.trim();
      if (text && ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'chat', text }));
      $('chat-input').value = '';
      closeChat();
    } else if (e.key === 'Escape') closeChat();
    e.stopPropagation();
  });
  $('fullscreen-btn').addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
    else document.exitFullscreen && document.exitFullscreen();
  });

  // 모바일
  if (isTouch) {
    setupTouch();
  }
  document.querySelectorAll('.hud-buttons [data-panel]').forEach((b) => b.addEventListener('click', () => {
    if (isTouch) $('mobile').hidden = true;
  }));
  // 패널은 열고 닫을 때만 모바일 컨트롤을 감춘다/보인다 (onPanelToggle).
  // 예전엔 문서 click 캡처에서 매번 #mobile 을 껐다 켜서, 버튼을 누르는 순간
  // 컨트롤이 사라지거나 엉뚱한 요소가 눌리는 일이 있었다.
}

function requestLock() {
  const c = $('game');
  if (!c.requestPointerLock) return;
  try {
    const r = c.requestPointerLock();
    if (r && r.catch) r.catch(() => {});
  } catch (e) { /* 사용자 제스처가 없으면 다음 클릭에 */ }
}

function openChat() {
  if (isTouch) { $('mobile').hidden = true; }
  $('chat-input-wrap').hidden = false;
  $('chat-input').focus();
  if (document.pointerLockElement) document.exitPointerLock();
}
function closeChat() {
  $('chat-input-wrap').hidden = true;
  $('chat-input').blur();
  if (isTouch) $('mobile').hidden = false;
}

function onPanelToggle(open) {
  if (open) {
    if (document.pointerLockElement) document.exitPointerLock();
    if (isTouch) $('mobile').hidden = true;
  } else {
    if (isTouch) $('mobile').hidden = false;
    if (!isTouch) requestLock();
  }
}

function setupTouch() {
  /* ── 조이스틱 ─────────────────────────────────────────────────────────
     · 중심은 반드시 '스틱 전체'의 중심을 쓴다. 예전엔 이벤트가 닿은 요소
       (손잡이 50px)의 좌상단 +60 을 중심으로 삼아, 손잡이를 잡으면
       중심이 60px 어긋나 대각선으로만 걸어졌다.
     · pointerId 하나만 따라가 두 번째 손가락에 흔들리지 않는다.
     · pointerup/pointercancel/lostpointercapture/blur 로 반드시 놓아 준다
       (이동이 눌린 채 굳는 문제 방지). */
  const stick = $('stick'), knob = $('stick-knob');
  let stickId = null, sx = 0, sy = 0, SR = 42;
  const setKnob = (dx, dy) => { knob.style.transform = `translate(${dx}px,${dy}px)`; };
  const stickReset = () => {
    stickId = null;
    touch.moveX = 0; touch.moveZ = 0;
    setKnob(0, 0);
    stick.classList.remove('on');
  };
  const handleStick = (x, y) => {
    let dx = x - sx, dy = y - sy;
    const len = Math.hypot(dx, dy);
    if (len > SR) { dx = dx / len * SR; dy = dy / len * SR; }
    setKnob(dx, dy);
    touch.moveX = dx / SR;
    touch.moveZ = -dy / SR;
  };
  stick.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    e.preventDefault();
    stickId = e.pointerId;
    const r = stick.getBoundingClientRect();
    sx = r.left + r.width / 2; sy = r.top + r.height / 2;
    SR = Math.max(26, r.width * 0.36);
    stick.classList.add('on');
    try { stick.setPointerCapture(e.pointerId); } catch (err) { /* 합성 이벤트 */ }
    handleStick(e.clientX, e.clientY);
  }, { passive: false });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) handleStick(e.clientX, e.clientY); });
  stick.addEventListener('pointerup', (e) => { if (e.pointerId === stickId) stickReset(); });
  stick.addEventListener('pointercancel', (e) => { if (e.pointerId === stickId) stickReset(); });
  stick.addEventListener('lostpointercapture', () => { if (stickId !== null) stickReset(); });
  window.addEventListener('blur', stickReset);

  /* ── 시점 ─────────────────────────────────────────────────────────────
     화면 어디를 밀어도 시야가 따라온다. 버튼·입력창·조이스틱·열린 패널 위에서
     시작한 터치는 그대로 그 요소가 받는다(버튼이 눌린다). 두 번째 손가락은 무시. */
  let lookId = null, lx = 0, ly = 0, downX = 0, downY = 0, engaged = false;
  const NO_LOOK = 'button, input, textarea, select, a, #stick, #stick-knob, .panel-card, #panel, #chat-input-wrap, #mobile .mbtn';
  const noLook = (t) => !!(t && t.closest && t.closest(NO_LOOK));
  const beginLook = (id, x, y, target) => {
    if (lookId !== null) return false;
    if (noLook(target)) return false;
    lookId = id; lx = downX = x; ly = downY = y; engaged = false;
    return true;
  };
  const moveLook = (id, x, y) => {
    if (lookId === null || id !== lookId) return;
    const dx = x - lx, dy = y - ly;
    lx = x; ly = y;
    if (!engaged) {
      if (Math.hypot(x - downX, y - downY) < 4) return;   // 톡 누른 손떨림은 시점으로 안 친다
      engaged = true;
    }
    applyLook(dx, dy);
  };
  const endLook = (id) => {
    if (lookId === null) return;
    if (id !== undefined && id !== lookId) return;
    lookId = null; engaged = false;
  };
  if (typeof window.PointerEvent === 'function') {
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      beginLook(e.pointerId, e.clientX, e.clientY, e.target);
    }, { capture: true, passive: true });
    window.addEventListener('pointermove', (e) => { moveLook(e.pointerId, e.clientX, e.clientY); }, { capture: true, passive: true });
    window.addEventListener('pointerup', (e) => endLook(e.pointerId), true);
    window.addEventListener('pointercancel', (e) => endLook(e.pointerId), true);
    window.addEventListener('lostpointercapture', (e) => endLook(e.pointerId), true);
  } else {
    // 포인터 이벤트가 없는 옛 웹뷰 — 터치 이벤트로 같은 동작
    let tid = null;
    window.addEventListener('touchstart', (e) => {
      const t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      if (beginLook('t' + t.identifier, t.clientX, t.clientY, e.target)) tid = t.identifier;
    }, { capture: true, passive: true });
    window.addEventListener('touchmove', (e) => {
      if (tid === null || !e.changedTouches) return;
      for (const t of e.changedTouches) if (t.identifier === tid) moveLook('t' + t.identifier, t.clientX, t.clientY);
    }, { capture: true, passive: true });
    const touchEnd = (e) => {
      if (tid === null || !e.changedTouches) return;
      for (const t of e.changedTouches) if (t.identifier === tid) { tid = null; endLook(); }
    };
    window.addEventListener('touchend', touchEnd, true);
    window.addEventListener('touchcancel', touchEnd, true);
  }
  window.addEventListener('blur', () => endLook());

  // 버튼 — 손가락에는 click 대신 pointerup 에서 바로 반응 (즉각적이고 씹히지 않는다)
  const bindTap = (el, fn) => {
    if (!el) return;
    let done = 0;
    el.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse') return;
      if (Date.now() - done < 450) return;
      done = Date.now();
      fn(e);
    });
    el.addEventListener('click', (e) => {
      if (Date.now() - done < 450) { e.preventDefault(); e.stopPropagation(); return; }
      fn(e);
    });
  };
  bindTap($('btn-interact'), interact);
  bindTap($('btn-sprint'), () => {
    touch.sprint = !touch.sprint;
    $('btn-sprint').classList.toggle('on', touch.sprint);
  });
  bindTap($('btn-sneak'), () => {
    sneaking = !sneaking;
    $('btn-sneak').classList.toggle('on', sneaking);
    ui.toast({ icon: '👣', title: '', text: sneaking ? '몸을 낮췄다. 발소리가 작아진다.' : '일어섰다.' });
  });
  bindTap($('btn-bag'), () => ui.open('bag'));
  bindTap($('btn-chat'), openChat);
}

function onResize() {
  if (!renderer) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.documentElement.style.setProperty('--vh', window.innerHeight + 'px');
  layoutViewmodel();
}

// 1인칭 손·도구가 화면의 오른쪽 아래에 오도록 배치한다 (화면 밖으로 나가 보이지 않던 문제 수정).
// 화면 비율이 바뀌면(회전·전체화면) 다시 잡는다.
function layoutViewmodel() {
  if (!vm || !camera) return;
  const aspect = window.innerWidth / window.innerHeight;
  const portrait = aspect < 1;
  const S = portrait ? 0.26 : 0.30;
  const z0 = portrait ? 0.95 : 0.90;          // 손까지의 거리(m)
  const sx = portrait ? 0.40 : 0.48;          // 화면 오른쪽 비율(NDC)
  const sy = -0.80;                            // 화면 아래 비율(NDC)
  const r = portrait ? 0.42 : 0.30;
  const tanH = Math.tan((camera.fov * Math.PI) / 360);
  const hx0 = 0.245 * S, hy0 = -0.42 * S, hz0 = -0.6 * S;   // 손의 로컬 좌표
  const cos = Math.cos(r), sin = Math.sin(r);
  const hx = hx0 * cos + hz0 * sin;
  const hz = -hx0 * sin + hz0 * cos;
  const X = sx * z0 * tanH * aspect;
  const Y = sy * z0 * tanH;
  vm.root.scale.setScalar(S);
  vm.root.rotation.y = r;
  vm.root.position.set(X - hx, Y - hy0, -z0 - hz);
  vm.root.userData.base = { x: vm.root.position.x, y: vm.root.position.y };
}

// ── 충돌 ────────────────────────────────────────────────────────────────────
function blockedAt(x, z) {
  const r = 0.34;
  for (const c of colliders) {
    if (c.h < 0.55) continue;
    if (x + r > c.x0 && x - r < c.x1 && z + r > c.z0 && z - r < c.z1) return true;
  }
  // 연못
  if (layout.pond && Math.hypot(x - layout.pond.x, z - layout.pond.z) < layout.pond.r - 0.2) return true;
  return false;
}

function tryMove(dx, dz) {
  // 이미 충돌체 안에 있다면(문턱에 끼거나 텔레포트 직후) 빠져나올 수 있게 통과시킨다
  const stuck = blockedAt(player.x, player.z);
  const nx = player.x + dx;
  if (stuck || !blockedAt(nx, player.z)) player.x = nx;
  const nz = player.z + dz;
  if (stuck || !blockedAt(player.x, nz)) player.z = nz;
  const b = layout.bounds;
  player.x = clamp(player.x, b.minX, b.maxX);
  player.z = clamp(player.z, b.minZ, b.maxZ);
}

// ── 상호작용 대상 ────────────────────────────────────────────────────────────
let targets = [];
function buildInteractionTargets() {
  targets = [];
  for (const it of layout.interactables) targets.push({ ...it, type: it.kind, r: it.r || 2.6 });
  for (const st of layout.stations) {
    if (targets.some((t) => t.type === 'station' && t.station === st.station && Math.hypot(t.x - st.x, t.z - st.z) < 0.5)) continue;
    targets.push({ ...st, type: 'station', r: st.r || 2.6 });
  }
  for (const h of layout.hidden) targets.push({ type: 'hidden', id: h.id, x: h.x, z: h.z, r: h.r + 1.4, label: h.name, hidden: true });
  for (const b of layout.buildings) {
    for (const p of b.props) {
      if (p.type === 'chest') targets.push({ type: 'chest', x: p.x, z: p.z, r: 2.4, building: b.id, label: '낡은 상자' });
    }
  }
  // NPC 는 매 프레임 동적으로
}

function nearestInteraction() {
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  // 코앞에 있는 사람과의 대화가 우선이다
  let closeNpc = null, closeD = 2.6;
  if (npcRows.length) {
    for (const row of npcRows) {
      const [id, x, z, yaw, state, building] = row;
      if (building && (!currentBuilding() || currentBuilding().id !== building)) continue;
      const meta = npcMeta.get(id);
      if (!meta) continue;
      const d = Math.hypot(x - player.x, z - player.z);
      if (d < closeD) {
        const dot = ((x - player.x) * fx + (z - player.z) * fz) / Math.max(0.001, d);
        if (dot > 0.1 || d < 1.5) { closeD = d; closeNpc = { type: 'npc', id, x, z, r: 4.0, label: meta.name, meta, state }; }
      }
    }
  }
  if (closeNpc) return closeNpc;
  let best = null, bestScore = 1e9;
  const consider = (t, extra = 0) => {
    const d = Math.hypot(t.x - player.x, t.z - player.z);
    if (d > (t.r || 2.6)) return;
    const dot = ((t.x - player.x) * fx + (t.z - player.z) * fz) / Math.max(0.001, d);
    const score = d + (dot < 0 ? 1.8 : 0) + extra;
    if (score < bestScore) { bestScore = score; best = t; }
  };
  for (const t of targets) {
    if (t.type === 'hidden' && world && world.you.discovered.includes(t.id)) continue;
    consider(t);
  }
  if (npcRows.length) {
    for (const row of npcRows) {
      const [id, x, z, yaw, state, building] = row;
      if (building && (!currentBuilding() || currentBuilding().id !== building)) continue;
      const meta = npcMeta.get(id);
      if (!meta) continue;
      consider({ type: 'npc', id, x, z, r: 4.0, label: meta.name, meta, state }, 0.55);
    }
  }
  return best;
}

function promptFor(t) {
  if (!t) return null;
  if (t.type === 'npc') return { text: `${t.meta.name} 와(과) 이야기`, sub: t.meta.jobName, icon: '💬' };
  if (t.type === 'shop') return { text: `${t.label} 이용하기`, sub: '상점', icon: '🪙' };
  if (t.type === 'station') {
    const map = { field: '밭 일하기', mine: '광석 캐기', forest: '나무 베기', pond: '낚시하기', herb: '약초 캐기', anvil: '모루 작업', forge: '용광로', workbench: '작업대', kitchen: '주방', oven: '화덕', mill: '맷돌', alembic: '증류기', secret_anvil: '검은 모루', order: '여관 주문대', delivery: '배달 접수', patrol: '순찰 기록', well: '우물 살펴보기' };
    return { text: t.label || map[t.station] || '작업하기', sub: '', icon: '🔨' };
  }
  if (t.type === 'hidden') return { text: '살펴보기', sub: t.label, icon: '❔' };
  if (t.type === 'chest') return { text: '상자 살펴보기', sub: '', icon: '📦' };
  if (t.type === 'bed') return { text: '침대에서 쉬기', sub: '', icon: '🛏️' };
  if (t.type === 'exit') return { text: '밖으로 나가기', sub: '', icon: '🪜' };
  if (t.type === 'news') return { text: '마을 게시판 읽기', sub: 'E', icon: '📰' };
  if (t.type === 'jobs') return { text: '일자리 알아보기', sub: 'E', icon: '📋' };
  if (t.type === 'bank') return { text: '마을 금고 이용', sub: 'E', icon: '🏦' };
  return { text: t.label || '상호작용', sub: 'E' };
}

function interact() {
  if (ui.panel) return;
  if ($('chat-input-wrap').hidden === false) return;
  const t = nearestInteraction();
  if (!t) return;
  Sound.tone(420, 0.05, 0.05);
  switch (t.type) {
    case 'npc': sendAct({ kind: 'talk', id: t.id, topic: 'hello' }); vm.play('talk', 700); break;
    case 'shop': pendingIntent = null; sendAct({ kind: 'shop', shop: t.shop }); break;
    case 'station': {
      if (t.station === 'order') { pendingIntent = 'eat'; sendAct({ kind: 'shop', shop: 'tavern' }); return; }
      if (t.station === 'well') { openHidden('well_market'); return; }
      openStation(t);
      break;
    }
    case 'hidden': openHidden(t.id); break;
    case 'chest': ui.panelData = { building: t.building }; ui.open('chest'); break;
    case 'bed': sendAct({ kind: 'rest', building: t.building }); break;
    case 'exit': sendAct({ kind: 'exit', building: t.building }); break;
    case 'news': ui.open('news'); break;
    case 'jobs': ui.open('jobs'); break;
    case 'bank': ui.open('bank'); break;
    default: break;
  }
}

function openHidden(id) {
  const h = layout.hidden.find((x) => x.id === id);
  if (!h) return;
  ui.panelData = { ...h, canEnter: h.kind === 'enter' };
  ui.open('hidden');
}

function openStation(t) {
  const stationName = t.station;
  const gather = ['field', 'mine', 'forest', 'pond', 'herb', 'delivery', 'patrol'];
  const recipes = (defs.RECIPES || []).filter((r) => r.station === stationName);
  const hint = {
    field: '밀이 자라고 있다. 낫을 들고 거둬 보자.', mine: '암벽에 광석이 드러나 있다.', forest: '도끼로 나무를 베고 버섯을 줍는다.',
    pond: '낚싯대가 필요하다. 물결이 잔잔하다.', herb: '약초가 무성하다.', delivery: '창고 일을 돕는다.', patrol: '순찰 일지를 확인한다.',
  }[stationName] || '';
  ui.panelData = { station: { station: stationName, label: t.label || stationName }, recipes, canWork: gather.includes(stationName), workHint: hint };
  ui.open('station');
  vm.setTool(toolForStation(stationName));
}

function refreshStationPanel() {
  if (ui.panel === 'station' && ui.panelData) openStation({ ...ui.panelData.station });
}

function openEatFromShop(res) {
  const items = res.buy.filter((b) => ['food'].includes(defs.ITEMS[b.item].cat) || ['bread', 'meal', 'ale', 'mushroom_soup'].includes(b.item));
  ui.panelData = { shopId: 'tavern', shopName: res.shop.name, items };
  ui.open('eat');
}

function toolForStation(st) {
  return { field: 'hoe', mine: 'pickaxe', forest: 'axe', pond: 'rod', herb: 'knife', anvil: 'hammer', forge: 'hammer', workbench: 'hammer', kitchen: 'ladle', oven: 'ladle', mill: 'ladle', alembic: 'ladle', secret_anvil: 'hammer', delivery: 'bag', patrol: 'sword' }[st] || null;
}

let torchOn = false;
function toggleTorch() {
  if (!world || !world.you.inv.torch) { ui.toast({ icon: '🔥', title: '', text: '횃불이 없다.' }); return; }
  torchOn = !torchOn;
  vm.setTool(torchOn ? 'torch' : null);
  ui.toast({ icon: '🔥', title: '', text: torchOn ? '횃불을 들었다.' : '횃불을 내렸다.' });
}

// ── 액션 전송 ────────────────────────────────────────────────────────────────
let actSeq = 1;
function sendAct(msg) {
  if (!ws || ws.readyState !== 1) return;
  ws.send(JSON.stringify({ t: 'act', id: actSeq++, ...msg }));
  if (['work', 'craft', 'steal', 'eat'].includes(msg.kind)) {
    const st = msg.kind === 'work' ? msg.station : (msg.kind === 'craft' ? (defs.RECIPES.find((r) => r.id === msg.recipe) || {}).station : null);
    vm.setTool(st ? toolForStation(st) : vm.getTool());
    if (msg.kind === 'work') vm.play(st === 'pond' ? 'reach' : 'swing', 900);
    if (msg.kind === 'craft') vm.play('swing', 1000);
    if (msg.kind === 'steal') vm.play('steal', 900);
    if (msg.kind === 'eat') vm.play('eat', 900);
  }
  if (msg.kind === 'talk') vm.play('talk', 800);
  if (msg.kind === 'buy' || msg.kind === 'sell') Sound.coin();
}

// ── 메인 루프 ────────────────────────────────────────────────────────────────
let frame = 0;
function loop() {
  requestAnimationFrame(loop);
  const rawDt = clock.getDelta();
  const dt = Math.min(0.5, rawDt);
  const now = performance.now() / 1000;
  frame++;

  if (joined) {
    // 입력 → 이동
    let ix = 0, iz = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) iz += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) iz -= 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
    ix += touch.moveX; iz += touch.moveZ;
    const len = Math.hypot(ix, iz);
    if (len > 1) { ix /= len; iz /= len; }
    const mag = Math.min(1, Math.hypot(ix, iz));
    const sprint = keys.has('sprint') || touch.sprint;
    const speed = (sneaking ? 1.5 : sprint ? 5.5 : 3.2) * (world && world.you.hunger > 90 ? 0.7 : 1);
    const moving = mag > 0.04;

    /* 🚶 부드러운 가감속 — 배틀 아레나처럼 입력에 속도가 바로 붙지 않고
       짧게 차오르고(≈0.09초) 놓으면 살짝 잦아들며 선다(≈0.12초). */
    let tx = 0, tz = 0;
    strafeAmt = 0;
    if (moving) {
      const dl = Math.max(0.0001, len);
      const nx = ix / dl, nz = iz / dl;
      const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
      const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
      tx = (fx * nz + rx * nx) * speed * mag;
      tz = (fz * nz + rz * nx) * speed * mag;
      strafeAmt = nx * mag;                       // 좌우로 걸을 때 몸이 살짝 기운다
    }
    const tau = moving ? (sprint ? 0.075 : 0.095) : (sprint ? 0.15 : 0.12);
    const kAcc = 1 - Math.exp(-dt / tau);
    velWorld.x += (tx - velWorld.x) * kAcc;
    velWorld.z += (tz - velWorld.z) * kAcc;
    if (!moving && Math.hypot(velWorld.x, velWorld.z) < 0.02) { velWorld.x = 0; velWorld.z = 0; }

    const vx = velWorld.x, vz = velWorld.z;
    const hsp = Math.hypot(vx, vz);
    const travel = hsp * dt;
    if (travel > 0.0001) {
      const steps = Math.max(1, Math.ceil(travel / 0.08));   // 벽을 뚫지 않게 잘게 나눠 밀어 넣는다
      const sdt = dt / steps;
      for (let i = 0; i < steps; i++) tryMove(vx * sdt, vz * sdt);
    }
    player.speed = hsp;

    // 발소리 — 시간이 아니라 실제로 걸은 거리로 (발이 미끄러지지 않는다)
    stepDist += hsp * dt;
    const stride = sneaking ? 1.1 : sprint ? 2.1 : 1.55;
    if (stepDist >= stride) {
      stepDist = 0;
      if (!sneaking) Sound.step();
    }

    // 서버로 이동 전송
    if (Date.now() - lastMoveSent > 90) {
      lastMoveSent = Date.now();
      if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'move', x: player.x, z: player.z, yaw: player.yaw + Math.PI, pitch: player.pitch }));
    }

    /* 🎥 카메라 — 걸음 박자에 맞춘 상하 흔들림 + 좌우 흔들림 + 살짝 기울기.
       속도에서 바로 나오므로 출발·정지가 부드럽게 이어진다. */
    const sr = Math.min(1.5, hsp / 3.2);
    bobPhase += dt * (5.6 + hsp * 1.05) * (sprint ? 1.1 : 1);
    const bobY = Math.sin(bobPhase * 2) * 0.030 * sr;
    const bobX = Math.sin(bobPhase) * 0.020 * sr;
    const bobPitch = Math.cos(bobPhase * 2) * 0.0055 * sr;
    const roll = -strafeAmt * 0.020 + Math.sin(bobPhase) * 0.0045 * sr;
    const rvx = Math.cos(player.yaw), rvz = -Math.sin(player.yaw);   // 시선 기준 오른쪽
    camera.position.set(player.x + rvx * bobX * 0.6, 1.68 + bobY + Math.sin(now * 1.4) * 0.0035, player.z + rvz * bobX * 0.6);
    camera.rotation.set(player.pitch + bobPitch, player.yaw, roll);

    // 달리면 시야가 조금 넓어진다 (빠르게 걷는 느낌)
    const targetFov = 72 + (sprint && moving ? 5.5 : 0) + Math.min(2.4, hsp * 0.4);
    fovNow = lerp(fovNow, targetFov, 1 - Math.exp(-dt / 0.22));
    if (Math.abs(camera.fov - fovNow) > 0.02) { camera.fov = fovNow; camera.updateProjectionMatrix(); }

    // 시선 상호작용
    if (true) {
      currentInt = nearestInteraction();
      const p = promptFor(currentInt);
      ui.setPrompt(p ? p.text : null, p ? p.sub : '');
      const hudPlace = $('hud-place');
      if (hudPlace && frame % 30 === 0) hudPlace.textContent = ui.placeName();
    }

    // 가까운 작업대에 맞는 도구를 손에 쥔다
    if (!torchOn) {
      let want = currentInt && currentInt.type === 'station' ? toolForStation(currentInt.station) : null;
      if (!want) {
        const st = targets.filter((t) => t.type === 'station').map((t) => ({ t, d: Math.hypot(t.x - player.x, t.z - player.z) })).filter((o) => o.d < 5.5).sort((a, b) => a.d - b.d)[0];
        if (st) want = toolForStation(st.t.station);
      }
      if (want !== vm.getTool()) vm.setTool(want);
    }
    const insideB = currentBuilding();
    if (window.__handLight) window.__handLight.intensity = insideB ? 6.5 : 2.4;
    // 뷰모델
    vm.update(dt, player.speed, now, bobPhase);
    if (vm.getTool() === 'torch') vm.root.rotation.z += Math.sin(now * 7) * 0.006;   // 횃불이 살짝 흔들린다
  }

  // NPC 보간 · 애니메이션
  if (world) {
    for (const [id, c] of chars) {
      if (!c.group.visible) continue;
      const d = Math.hypot(c.group.position.x - c.tx, c.group.position.z - c.tz);
      if (d > 12) { c.group.position.set(c.tx, 0, c.tz); }
      else {
        c.group.position.x = lerp(c.group.position.x, c.tx, 0.18);
        c.group.position.z = lerp(c.group.position.z, c.tz, 0.18);
      }
      c.group.rotation.y = lerpAngle(c.group.rotation.y, c.tyaw, 0.2);
      const sp = d > 0.05 ? Math.min(2.6, d * 8) : 0;
      animateCharacter(c.group, dt, sp, c.working);
      const lying = c.sleeping && c.building && currentBuilding() && currentBuilding().id === c.building;
      c.group.rotation.x = lying ? -Math.PI / 2 + 0.12 : 0;
      c.group.position.y = lying ? 0.75 : 0;
    }
    for (const [id, c] of remotePlayers) {
      if (!c.group.visible) continue;
      c.group.position.x = lerp(c.group.position.x, c.tx, 0.2);
      c.group.position.z = lerp(c.group.position.z, c.tz, 0.2);
      c.group.rotation.y = lerpAngle(c.group.rotation.y, c.tyaw, 0.2);
      const d = Math.hypot(c.group.position.x - c.tx, c.group.position.z - c.tz);
      animateCharacter(c.group, dt, d > 0.03 ? 1.6 : 0, false);
    }
  }

  // 문 열림
  for (const d of doors) {
    const dx = player.x - d.pivot.getWorldPosition(new THREE.Vector3()).x;
    const dz = player.z - d.pivot.getWorldPosition(new THREE.Vector3()).z;
    const near = Math.hypot(dx, dz) < 3.4;
    d.t = lerp(d.t, near ? 1 : 0, Math.min(1, dt * 5));
    d.pivot.rotation.y = d.side * 1.35 * d.t;
  }

  // 물 · 불 · 연기
  for (const w of town.waters) {
    if (w.material.map) { w.material.map.offset.x += dt * 0.02; w.material.map.offset.y += dt * 0.008; }
  }
  if (town.relic) town.relic.rotation.y += dt * 0.8;
  for (const f of town.fires) { /* 점멸은 조명으로 */ }
  scene.traverse((o) => {
    if (o.isPointLight && o.userData.fire) o.intensity = 3 + Math.sin(now * 9 + o.position.x) * 0.8;
  });
  // 불빛 점멸
  for (const l of town.lights) {
    if (l.userData.interior) l.intensity *= 1;
  }

  env.update(dt, camera, player.x, player.z);
  renderer.render(scene, camera);
}

// ── 텔레포트 페이드 ──────────────────────────────────────────────────────────
function fadeTeleport(fn) {
  const f = $('fade');
  f.classList.add('on');
  setTimeout(() => { fn(); f.classList.remove('on'); }, 260);
}

// ── 디버그/검증 훅 ───────────────────────────────────────────────────────────
window.__lw = {
  get state() { return world; },
  get player() { return player; },
  get ui() { return ui; },
  get layout() { return layout; },
  act: (m) => sendAct(m),
  nearest: () => nearestInteraction(),
  setPos(x, z) {
    const steps = Math.ceil(Math.hypot(x - player.x, z - player.z) / 4.5);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const nx = lerp(player.x, x, t), nz = lerp(player.z, z, t);
      if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'move', x: nx, z: nz, yaw: player.yaw + Math.PI, pitch: 0 }));
    }
    player.x = x; player.z = z;
  },
  face(yaw) { player.yaw = yaw; },
  interact,
  openPanel: (name) => ui.open(name),
  get town() { return town; },
  get scene() { return scene; },
  get env() { return env; },
  get renderer() { return renderer; },
  get camera() { return camera; },
  get defs() { return defs; },
  get chars() { return chars; },
};

boot().catch((e) => {
  console.error(e);
  $('load-status').textContent = '불러오지 못했다: ' + e.message;
});
