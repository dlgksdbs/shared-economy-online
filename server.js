'use strict';
// ─────────────────────────────────────────────────────────────────────────────
// 문명 관찰자 — 서버 (Express + WebSocket)
// 주민들이 스스로 사는 세계는 여기서 돌아간다. 플레이어 입력은 배속뿐.
// ─────────────────────────────────────────────────────────────────────────────
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { WebSocketServer } = require('ws');
const { CivWorld } = require('./engine/civ');
const D = require('./engine/civdefs');

const PORT = process.env.PORT || 8080;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const SAVE_FILE = path.join(DATA_DIR, 'civilization.json');
const SAVE_EVERY_MS = Number(process.env.SAVE_EVERY_MS || 9000);
const TICK_MS = Number(process.env.TICK_MS || 50);
const SNAPSHOT_MS = Number(process.env.SNAPSHOT_MS || 110);

try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) { /* ignore */ }

let world = null;
let loadedFrom = null;
try {
  if (fs.existsSync(SAVE_FILE)) {
    const raw = fs.readFileSync(SAVE_FILE, 'utf8');
    const data = JSON.parse(raw);
    const w = new CivWorld({ seed: data.seed || 20260202 });
    if (w.restore(data)) { world = w; loadedFrom = 'civilization.json'; }
    else console.log('[civ] 저장 파일 버전이 달라 새 문명을 시작합니다.');
  }
} catch (e) {
  console.log('[civ] 저장 파일을 읽지 못했습니다:', e.message);
}
if (!world) {
  world = new CivWorld({ seed: Number(process.env.WORLD_SEED || 20260202) });
  loadedFrom = 'new';
}
world.speed = 1;
console.log(`[civ] 세계 준비 — ${world.day}년차 ${D.AGE_DEFS[world.age].name} · 주민 ${world.population()}명 · 저장 ${SAVE_FILE} (${loadedFrom})`);

// ── 정적 파일 ───────────────────────────────────────────────────────────────
const PUBLIC_DIR = path.join(__dirname, 'public');
const INDEX_FILE = path.join(PUBLIC_DIR, 'index.html');
const NO_STORE = 'no-store, no-cache, must-revalidate, proxy-revalidate';

function computeAssetVersion() {
  const h = crypto.createHash('sha1');
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir).sort()) {
      const p = path.join(dir, name);
      let st;
      try { st = fs.statSync(p); } catch (e) { continue; }
      if (st.isDirectory()) walk(p);
      else if (/\.(js|css|html)$/.test(name) && name !== 'vendor') {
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
app.use(express.json({ limit: '32kb' }));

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

app.get('/api/static', (req, res) => {
  res.json({ ok: true, static: world.staticInfo(), defs: D.BUILDING_DEFS, ages: D.AGE_DEFS, version: D.VERSION });
});

app.get('/healthz', (req, res) => {
  res.json({
    ok: true,
    name: 'civilization-observer',
    version: D.VERSION,
    assetVersion: ASSET_VERSION,
    uptime: Math.floor(process.uptime()),
    day: world.day,
    year: world.day,
    age: world.age,
    ageName: D.AGE_DEFS[world.age].name,
    population: world.population(),
    housing: world.housingCap(),
    development: world.development(),
    tech: Math.round(world.tech),
    buildings: world.buildings.filter((b) => b.built).length,
    constructing: world.buildings.filter((b) => !b.built).length,
    speed: world.speed,
    weather: world.weather,
    season: world.season,
    stats: world.stats,
    saveFile: SAVE_FILE,
    saved: fs.existsSync(SAVE_FILE),
    loadedFrom,
    watchers: wss.clients.size,
    paused: wss.clients.size === 0,
    tickMs: Math.round(world.lastTickMs * 100) / 100 || 0,
  });
});

// 검수용 시간 이동 — ALLOW_TIME_SET=1 인 로컬/검수 서버에서만 열린다.
app.get('/api/debug/advance', (req, res) => {
  if (process.env.ALLOW_TIME_SET !== '1') { res.status(404).end(); return; }
  const hours = Math.max(0, Math.min(24 * 200, Number(req.query.hours || 24)));
  const steps = Math.round((hours * 60) / 30);
  world.speed = 30;
  for (let i = 0; i < steps; i++) world.tick(100);
  world.speed = 1;
  res.json({ ok: true, day: world.day, age: world.age, population: world.population(), buildings: world.buildings.filter((b) => b.built).length, dev: world.development(), store: world.store });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 32 * 1024 });

function send(ws, obj) {
  if (ws.readyState === 1) {
    try { ws.send(JSON.stringify(obj)); } catch (e) { /* ignore */ }
  }
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  world.dirty = true;
  ws.lastSeq = Math.max(0, world.eventSeq - 40);
  ws.on('pong', () => { ws.isAlive = true; });
  send(ws, {
    t: 'hello',
    static: world.staticInfo(),
    defs: D.BUILDING_DEFS,
    ages: D.AGE_DEFS,
    state: world.snapshot(ws.lastSeq),
  });
  ws.lastSeq = world.eventSeq;
  ws.on('message', (buf) => {
    let msg;
    try { msg = JSON.parse(buf.toString()); } catch (e) { return; }
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'speed') {
      const v = Number(msg.v);
      if ([0, 1, 3, 10, 30].includes(v)) world.speed = v;
      send(ws, { t: 'speed', v: world.speed });
    }
    if (msg.t === 'ping') send(ws, { t: 'pong', at: Date.now() });
  });
  ws.on('close', () => {});
  ws.on('error', () => {});
});

const pingTimer = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { try { ws.terminate(); } catch (e) {} continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch (e) {}
  }
}, 30000);

// ── 세계 루프 ───────────────────────────────────────────────────────────────
let lastTick = Date.now();
let lastSnap = 0;
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(220, now - lastTick);
  lastTick = now;
  const t0 = process.hrtime.bigint();
  // 아무도 지켜보지 않을 때는 세계를 멈춰 둔다 — 돌아왔을 때 떠나기 전 그 자리에서 이어진다.
  const watching = wss.clients.size > 0;
  if (watching) {
    try { world.tick(dt); world.dirty = true; } catch (e) { console.log('[civ] tick 오류:', e && e.message); }
  }
  world.lastTickMs = Number(process.hrtime.bigint() - t0) / 1e6;
  if (now - lastSnap >= SNAPSHOT_MS) {
    lastSnap = now;
    for (const ws of wss.clients) {
      const snap = world.snapshot(ws.lastSeq);
      ws.lastSeq = snap.seq;
      send(ws, snap);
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
    if (reason) console.log(`[civ] 저장 (${reason}) — ${(fs.statSync(SAVE_FILE).size / 1024).toFixed(0)}KB · ${world.day}년차 · 주민 ${world.population()}`);
  } catch (e) {
    console.log('[civ] 저장 실패:', e.message);
  } finally {
    saving = false;
  }
}
setInterval(() => { if (world.dirty) saveWorld(null); }, SAVE_EVERY_MS);

process.on('SIGTERM', () => { saveWorld('SIGTERM'); process.exit(0); });
process.on('SIGINT', () => { saveWorld('SIGINT'); process.exit(0); });
process.on('uncaughtException', (e) => { console.log('[civ] uncaught:', e && e.stack ? e.stack.split('\n')[0] : e); try { saveWorld('crash'); } catch (err) {} });
process.on('unhandledRejection', (e) => { console.log('[civ] rejection:', e && e.message); });

server.listen(PORT, () => {
  console.log(`[civ] http://localhost:${PORT} — 자산 ${ASSET_VERSION}`);
});

module.exports = { app, server, world };
