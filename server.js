'use strict';
// ─────────────────────────────────────────────────────────────────────────────
// LIVING WORLD 3D — 서버 (Express + WebSocket)
// 살아 있는 마을은 여기서 돈다: 시간·주민·경제·범죄·직업·칭호·영구 저장.
// ─────────────────────────────────────────────────────────────────────────────
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { WebSocketServer } = require('ws');
const { World } = require('./engine/world');
const D = require('./engine/defs');

const PORT = process.env.PORT || 8080;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const SAVE_FILE = path.join(DATA_DIR, 'living-world.json');
const SAVE_EVERY_MS = Number(process.env.SAVE_EVERY_MS || 8000);
const TICK_MS = Number(process.env.TICK_MS || 100);
const SNAPSHOT_MS = Number(process.env.SNAPSHOT_MS || 200);

try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) { /* ignore */ }

// ── 세계 불러오기 ────────────────────────────────────────────────────────────
let world = null;
let loadedFrom = null;
try {
  if (fs.existsSync(SAVE_FILE)) {
    const raw = fs.readFileSync(SAVE_FILE, 'utf8');
    const data = JSON.parse(raw);
    const w = new World();
    if (w.restore(data)) { world = w; loadedFrom = 'living-world.json'; }
    else console.log('[living-world] 기존 저장 파일의 버전이 달라 새 세계를 만듭니다.');
  }
} catch (e) {
  console.log('[living-world] 저장 파일을 읽지 못했습니다:', e.message);
}
if (!world) {
  world = new World();
  loadedFrom = 'new';
}
console.log(`[living-world] 세계 준비 완료 — 주민 ${world.npcs.length}명 · 저장 ${SAVE_FILE} (${loadedFrom})`);

// ── 정적 파일: 어떤 경로로 들어와도 새 빌드를 받게 한다 ─────────────────────
const PUBLIC_DIR = path.join(__dirname, 'public');
const INDEX_FILE = path.join(PUBLIC_DIR, 'index.html');
const NO_STORE = 'no-store, no-cache, must-revalidate, proxy-revalidate';

function computeAssetVersion() {
  // public 아래의 모든 js·css·html 을 해시한다 — 화면 모듈(ui.js·models.js 등)만 고쳐도
  // 폰이 예전 파일을 물고 있지 않게 주소(?v=)가 반드시 바뀐다.
  const h = crypto.createHash('sha1');
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir).sort()) {
      const p = path.join(dir, name);
      let st;
      try { st = fs.statSync(p); } catch (e) { continue; }
      if (st.isDirectory()) walk(p);
      else if (/\.(js|css|html)$/.test(name)) {
        h.update(path.relative(PUBLIC_DIR, p));
        try { h.update(fs.readFileSync(p)); } catch (e) { h.update('x'); }
      }
    }
  };
  try { walk(PUBLIC_DIR); } catch (e) { h.update('x'); }
  return 'v' + h.digest('hex').slice(0, 10);
}
const ASSET_VERSION = process.env.ASSET_VERSION || computeAssetVersion();

const app = express();
app.disable('etag');
app.use((req, res, next) => {
  res.setHeader('Cache-Control', NO_STORE);
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});
app.use(express.json({ limit: '64kb' }));

function sendHtml(res, file) {
  fs.readFile(file, 'utf8', (err, html) => {
    if (err) { res.status(404).type('text/plain').send('not found'); return; }
    res.type('text/html; charset=utf-8').send(html.split('__ASSET_VERSION__').join(ASSET_VERSION));
  });
}
app.get(['/', '/index.html'], (req, res) => sendHtml(res, INDEX_FILE));
app.get(/\.html?$/, (req, res) => {
  const rel = decodeURIComponent(req.path).replace(/^\/+/, '');
  const file = path.join(PUBLIC_DIR, rel);
  if (!file.startsWith(PUBLIC_DIR)) { res.status(404).type('text/plain').send('not found'); return; }
  sendHtml(res, file);
});

app.get('/sw.js', (req, res) => {
  res.type('application/javascript');
  res.send([
    "self.addEventListener('install', () => self.skipWaiting());",
    "self.addEventListener('activate', (e) => e.waitUntil((async () => {",
    "  try { const keys = await caches.keys(); await Promise.all(keys.map((k) => caches.delete(k))); } catch (err) {}",
    "  try { await self.registration.unregister(); } catch (err) {}",
    "})()));",
  ].join('\n'));
});

app.use(express.static(PUBLIC_DIR, {
  index: false, etag: false, lastModified: false, cacheControl: false, maxAge: 0,
  setHeaders: (res) => res.setHeader('Cache-Control', NO_STORE),
}));

app.get('/asset-version', (req, res) => res.json({ ok: true, assetVersion: ASSET_VERSION }));
app.get('/api/layout', (req, res) => res.json(world.layout));
app.get('/api/defs', (req, res) => res.json({
  ITEMS: D.ITEMS, SHOPS: Object.fromEntries(Object.entries(D.SHOPS).map(([k, v]) => [k, { name: v.name, short: v.short, building: v.building }])),
  RECIPES: D.RECIPES, JOBS: D.JOBS, HIDDEN_JOBS: D.HIDDEN_JOBS, TITLES: D.TITLES,
  SKILLS: D.JOB_SKILL_NAMES,
}));

// 검수용 시간 이동 — ALLOW_TIME_SET=1 인 로컬/검수 서버에서만 열린다.
app.get('/api/debug/time', (req, res) => {
  if (process.env.ALLOW_TIME_SET !== '1') { res.status(404).end(); return; }
  const h = Math.max(0, Math.min(23, parseInt(req.query.hour || '9', 10)));
  const m = Math.max(0, Math.min(59, parseInt(req.query.minute || '0', 10)));
  world.time.hour = h; world.time.minute = m;
  world.timeTotalMin = (world.time.day - 1) * 1440 + h * 60 + m;
  world.timeAcc = 0;
  res.json({ ok: true, time: world.time });
});

app.get('/healthz', (req, res) => {
  const online = [...world.players.values()].filter((p) => p.online);
  res.json({
    ok: true, name: 'living-world-3d', version: world.version, assetVersion: ASSET_VERSION,
    uptime: Math.floor(process.uptime()), tick: world.tick,
    time: `${world.time.day}일 ${world.clockText}`, weather: world.weather, season: world.season,
    npcs: world.npcs.length, players: online.length, npcsAwake: world.npcs.filter((n) => n.state !== 'sleep').length,
    shops: Object.fromEntries(Object.entries(world.economy.shops).map(([k, s]) => [k, { money: s.money, stock: Object.values(s.stock).reduce((a, b) => a + b, 0) }])),
    stats: world.stats,
    tickMs: Math.round(world.lastTickMs * 100) / 100,
    dataDir: DATA_DIR, saved: fs.existsSync(SAVE_FILE), loadedFrom,
    gameMinMs: world.gameMinMs,
  });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });

const clients = new Map(); // ws → player

function send(ws, obj) {
  if (ws.readyState === 1) {
    try { ws.send(JSON.stringify(obj)); } catch (e) { /* ignore */ }
  }
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  let player = null;

  ws.on('message', (buf) => {
    let msg;
    try { msg = JSON.parse(buf.toString()); } catch (e) { return; }
    if (!msg || typeof msg !== 'object') return;
    const t = msg.t;

    if (t === 'join') {
      const token = String(msg.token || '').slice(0, 64) || crypto.randomBytes(12).toString('hex');
      const name = String(msg.name || '').replace(/[^\sㄱ-ㅎ가-힣A-Za-z0-9_.-]/g, '').trim().slice(0, 12) || '나그네';
      player = world.addPlayer(token, name);
      ws.token = token;
      ws.playerId = player.id;
      clients.set(ws, player);
      send(ws, { t: 'welcome', token, ...world.welcomeFor(player) });
      world.log(`${player.name} 님이 접속했다.`);
      return;
    }

    if (!player) return;
    player.lastSeen = Date.now();

    if (t === 'move') {
      if (typeof msg.x === 'number' && typeof msg.z === 'number') {
        world.movePlayer(player, msg);
      }
      return;
    }
    if (t === 'act') {
      const res = world.act(player, msg);
      send(ws, { t: 'ack', id: msg.id, kind: msg.kind, ...res });
      return;
    }
    if (t === 'chat') {
      const text = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 160);
      if (!text) return;
      const payload = { t: 'chat', name: player.name, id: player.id, text, at: Date.now() };
      for (const [ws2, p2] of clients) if (p2.online) send(ws2, payload);
      world.say({ npc: player.id, name: player.name, text, x: player.x, z: player.z, kind: 'player' });
      return;
    }
    if (t === 'ping') { send(ws, { t: 'pong', at: Date.now(), server: Date.now() }); return; }
    if (t === 'respawn') {
      player.x = world.layout.spawn.x; player.z = world.layout.spawn.z;
      player.wanted = 0;
      send(ws, { t: 'ack', kind: 'respawn', ok: true, msg: '광장으로 돌아왔다.', teleport: { x: player.x, z: player.z } });
      return;
    }
  });

  ws.on('close', () => {
    clients.delete(ws);
    if (player) world.removePlayer(player.id);
  });
  ws.on('error', () => { /* ignore */ });
});

// ── 게임 루프 ────────────────────────────────────────────────────────────────
let lastTick = Date.now();
let lastSnap = 0;
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(1000, now - lastTick);
  lastTick = now;
  try {
    world.tickWorld(dt);
  } catch (e) {
    console.log('[living-world] tick 오류:', e && e.message);
  }
  if (now - lastSnap >= SNAPSHOT_MS) {
    lastSnap = now;
    for (const [ws, p] of clients) {
      if (!p.online) continue;
      send(ws, { ...world.snapshotFor(p), t: 'state' });
    }
  }
}, TICK_MS);

// ── 저장 ────────────────────────────────────────────────────────────────────
let saving = false;
function saveWorld(reason) {
  if (saving) return;
  saving = true;
  try {
    const data = world.serialize();
    const tmp = SAVE_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, SAVE_FILE);
    world.dirty = false;
    if (reason) console.log(`[living-world] 저장 완료 (${reason}) — ${(JSON.stringify(data).length / 1024).toFixed(0)}KB`);
  } catch (e) {
    console.log('[living-world] 저장 실패:', e.message);
  } finally {
    saving = false;
  }
}
setInterval(() => {
  if (world.dirty) saveWorld('auto');
}, SAVE_EVERY_MS);

process.on('SIGTERM', () => { saveWorld('SIGTERM'); process.exit(0); });
process.on('SIGINT', () => { saveWorld('SIGINT'); process.exit(0); });
process.on('uncaughtException', (e) => { console.log('[living-world] uncaught:', e && e.message); try { saveWorld('crash'); } catch (err) {} });

server.listen(PORT, () => {
  console.log(`[living-world] http://localhost:${PORT} — 자산 ${ASSET_VERSION}`);
});

module.exports = { app, server, world };
