'use strict';

const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { WebSocketServer } = require('ws');

const { World } = require('./engine/world');
const AI = require('./engine/ai');
const U = require('./engine/util');
const C = require('./engine/config');

const PORT = process.env.PORT || 8080;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const WORLD_FILE = path.join(DATA_DIR, 'world.json');
// 일회성 복원용 씨앗 파일 — 있으면 이것을 먼저 읽고, 읽은 뒤 이름을 바꿔 재사용되지 않게 한다.
// (Railway 볼륨을 막 붙였을 때 이전 세계를 옮겨 넣는 경로)
const SEED_FILE = path.join(DATA_DIR, 'seed.json');
const SAVE_EVERY_MS = Number(process.env.SAVE_EVERY_MS || 10000);

try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) { /* ignore */ }

let world = null;
let restoredFrom = null;
if (fs.existsSync(SEED_FILE)) {
  world = World.load(SEED_FILE, fs);
  if (world) {
    restoredFrom = 'seed';
    try { fs.renameSync(SEED_FILE, SEED_FILE + '.restored-' + Date.now()); } catch (e) { /* ignore */ }
    console.log('[aurelia] restored world from seed.json');
  }
}
if (!world) {
  world = World.load(WORLD_FILE, fs);
  if (world) restoredFrom = 'world';
}
if (!world || world === null) {
  console.log('[aurelia] no save found — generating a new world');
  world = new World({ seed: (Date.now() % 2147483647) });
}
console.log(`[aurelia] world ready: ${world.players.size} players · ${world.listings.size} listings · tick ${world.tick} · data ${DATA_DIR}`);
// 씨앗에서 복원했다면 곳바로 정식 저장 파일(world.json)로 내려 둔다 (다음 재시작부터 world.json 사용)
if (restoredFrom === 'seed') {
  world.dirty = true;
  const okSeed = world.save(WORLD_FILE, fs, path);
  console.log('[aurelia] seed → world.json', okSeed ? 'saved' : 'FAILED');
}

// ────────────────────────────────────────────────────────────────
// 캐시 무효화 — index.html / style.css / app.js 는 절대 브라우저에 저장되지 않는다.
// (이전 배포의 index.html 만 새로 받고 옛 css·js 를 캐시에서 쓰는 사고를 막는다)
// ────────────────────────────────────────────────────────────────
const NO_STORE = 'no-store, no-cache, must-revalidate, proxy-revalidate';
const PUBLIC_DIR = path.join(__dirname, 'public');
const INDEX_FILE = path.join(PUBLIC_DIR, 'index.html');

// 배포마다 바뀌는 에셋 버전: css·js 내용 해시 (내용이 그대로면 같은 값)
function computeAssetVersion() {
  const h = crypto.createHash('sha1');
  for (const f of ['style.css', 'app.js']) {
    h.update(f);
    try { h.update(fs.readFileSync(path.join(PUBLIC_DIR, f))); } catch (e) { h.update('missing'); }
  }
  return 'b' + h.digest('hex').slice(0, 12);
}
const ASSET_VERSION = process.env.ASSET_VERSION || computeAssetVersion();

function applyNoStore(res) {
  res.setHeader('Cache-Control', NO_STORE);
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
}

const app = express();
app.disable('etag');
// 모든 응답(HTML·CSS·JS·API·404 포함)에 캐시 금지 헤더를 강제한다.
app.use((req, res, next) => { applyNoStore(res); next(); });
app.use(express.json({ limit: '64kb' }));

// index.html 은 요청 시점에 에셋 버전을 주입해서 내려준다.
function sendHtml(req, res, file) {
  fs.readFile(file, 'utf8', (err, html) => {
    if (err) { res.status(404).type('text/plain').send('not found'); return; }
    applyNoStore(res);
    res.type('text/html; charset=utf-8');
    res.send(html.split('__ASSET_VERSION__').join(ASSET_VERSION));
  });
}
app.get(['/', '/index.html'], (req, res) => sendHtml(req, res, INDEX_FILE));
app.get(/\.html?$/, (req, res) => {
  const rel = decodeURIComponent(req.path).replace(/^\/+/, '');
  const file = path.join(PUBLIC_DIR, rel);
  if (!file.startsWith(PUBLIC_DIR)) { res.status(404).type('text/plain').send('not found'); return; }
  sendHtml(req, res, file);
});

// 이전 프로젝트가 남긴 Service Worker 대비: 스스로 캐시를 지우고 등록 해제하는 sw.js 를 내려준다.
app.get('/sw.js', (req, res) => {
  applyNoStore(res);
  res.type('application/javascript');
  res.send([
    "self.addEventListener('install', () => self.skipWaiting());",
    "self.addEventListener('activate', (e) => e.waitUntil((async () => {",
    "  try { const keys = await caches.keys(); await Promise.all(keys.map((k) => caches.delete(k))); } catch (err) {}",
    "  try { await self.registration.unregister(); } catch (err) {}",
    "})()));",
  ].join('\n'));
});

// 정적 파일(style.css · app.js 등)도 캐시 금지. etag/last-modified 도 끄고 항상 200 full body.
app.use(express.static(PUBLIC_DIR, {
  index: false,
  etag: false,
  lastModified: false,
  cacheControl: false,
  maxAge: 0,
  setHeaders: (res) => { applyNoStore(res); },
}));

app.get('/asset-version', (req, res) => {
  applyNoStore(res);
  res.json({ ok: true, assetVersion: ASSET_VERSION, noStore: NO_STORE });
});

app.get('/healthz', (req, res) => {
  const humans = [...world.players.values()].filter((p) => p.kind === 'human').length;
  const aisPlayers = [...world.players.values()].filter((p) => p.kind === 'ai');
  const ais = aisPlayers.length;
  // 성향별 인원 — 부자형(rich) 포함 로스터가 실제 세계에 반영됐는지 바로 확인한다
  const dispositions = {};
  for (const k of Object.keys(C.DISPOSITIONS)) dispositions[k] = 0;
  for (const p of aisPlayers) dispositions[p.disposition] = (dispositions[p.disposition] || 0) + 1;
  res.json({
    ok: true, name: 'aurelia-exchange', version: '1.13.0', assetVersion: ASSET_VERSION,
    uptime: Math.floor(process.uptime()), tick: world.tick,
    players: world.players.size, humans, ais,
    listings: world.listings.size, items: world.items.size,
    openOrders: [...world.orders.values()].filter((o) => o.status === 'open').length,
    trades: world.stats.exchangeTrades, itemTrades: world.stats.itemTrades,
    feePool: Math.round(world.feePool),
    // 성능 계측 — 1초 틱 소요, AI 라운드로빈 처리량, AI 한 명당 평균 비용(ms)
    tickMs: world.lastTickMs == null ? null : Math.round(world.lastTickMs * 10) / 10,
    // 시세 정상화·AI 자금 마이그레이션 적용 단계 (1.10)
    priceTier: world.priceTier || 0, aiFundTier: C.AI_FUND_TIER,
    // 1.13 — 유물 가격 10배 마이그레이션 적용 단계 (world.json 에 저장됨)
    itemPriceTier: world.itemPriceTier || 0, itemPriceMul: C.ITEM_PRICE_MUL,
    t6: (() => { const out = {}; for (const k of C.MATERIAL_KEYS) { const d = C.MATERIALS[k]; if (d.tier >= 6) out[k] = Math.round(world.supply[k] || 0); } return out; })(),
    ai: world.aiStats || null,
    aiCostMs: world.aiCostMs ? Math.round(world.aiCostMs * 1000) / 1000 : null,
    // 길드 단계별 멤버 수 — 상위 길드에 AI가 올라오는지 바로 확인한다
    guildMembers: C.GUILDS.map((g) => ({ tier: g.tier, id: g.id, members: (world.guilds[g.id] || { members: [] }).members.length })),
    dispositions,
    // AI 경제력 — 성향별 평균 초당 수익 (인간은 기본 20/s 그대로)
    aiIncome: (() => {
      const by = {};
      for (const d of Object.keys(C.DISPOSITIONS)) by[d] = { n: 0, sum: 0 };
      for (const p of aisPlayers) { const r = by[p.disposition] || (by[p.disposition] = { n: 0, sum: 0 }); r.n += 1; r.sum += world.incomeOf(p); }
      const out = {};
      for (const [d, r] of Object.entries(by)) out[d] = { n: r.n, avg: r.n ? Math.round((r.sum / r.n) * 10) / 10 : 0 };
      return out;
    })(),
    // 유동성 풀 상태 — 깊은 호가를 받쳐 줄 자금이 남아 있는지 바로 확인한다
    pool: world.mm ? {
      gold: Math.round(world.mm.gold),
      funded: Math.round(world.mm.fundedTotal || 0),
      openOrders: (world.mm.orders || []).length,
    } : null,
    dataDir: DATA_DIR, saved: fs.existsSync(WORLD_FILE), loadedFrom: restoredFrom,
  });
});

app.get('/api/state', (req, res) => {
  const token = String(req.query.token || '');
  let p = null;
  if (token) p = world.createHuman(token, String(req.query.name || ''));
  res.set('Cache-Control', 'no-store');
  res.json(world.snapshot(p ? p.id : null));
});

// 오픈마켓 전체 목록 페이지 (스냅샷은 최근/최저가 일부만 담는다)
app.get('/api/market', (req, res) => {
  const token = String(req.query.token || '');
  const p = token ? world.createHuman(token, String(req.query.name || '')) : null;
  const type = String(req.query.type || 'all');
  const wanted = type === 'all' ? null : new Set(type.split(',').map((s) => s.trim()).filter((k) => Object.prototype.hasOwnProperty.call(C.ITEM_TYPES, k)));
  const sort = String(req.query.sort || 'value');
  const onlyBetter = String(req.query.better || '') === '1';
  const page = Math.max(0, Math.min(200, parseInt(req.query.page || '0', 10) || 0));
  const size = 40;
  const val = (l) => {
    const it = world.items.get(l.itemUid);
    return it ? U.itemValue(it, world) : 0;
  };
  // 내 장비보다 좋은 매물만 — 빈 슬롯이 있으면 모든 매물이 장착 후보다.
  // '수익 증폭'처럼 자체 초당 골드는 낮아도 전체 수익을 올려 주는 장신구를 놓치지 않도록,
  // 배지·자동 장착과 같은 equipImpact(실제 전체 초당 수익 변화)로 판단한다.
  const betterThanMine = (it) => {
    if (!p) return true;
    const cmp = world.equipImpact(it, p);
    if (!cmp) return true;
    if (cmp.mode === 'empty') return true;
    return cmp.delta > 0.001;
  };
  const myFloor = (() => {
    if (!p) return null;
    const eq = p.equipped.map((uid) => world.items.get(uid)).filter(Boolean);
    if (eq.length < world.slotsFor(p)) return null; // 빈 슬롯 → 전부 후보
    return eq.reduce((lo, it) => Math.min(lo, U.itemIncome(it)), Infinity);
  })();
  let rows = [...world.listings.values()].filter((l) => {
    const it = world.items.get(l.itemUid);
    return it && (!wanted || wanted.has(it.type));
  });
  if (onlyBetter && p) {
    rows = rows.filter((l) => {
      const it = world.items.get(l.itemUid);
      if (!it) return false;
      return betterThanMine(it);
    });
  }
  const q = (l) => (world.items.get(l.itemUid) || {});
  const powerOf = (l) => {
    const it = world.items.get(l.itemUid);
    return it ? U.itemPower(it) : 0;
  };
  if (sort === 'priceAsc') rows.sort((a, b) => a.price - b.price);
  else if (sort === 'quality') rows.sort((a, b) => (q(b).quality || 0) - (q(a).quality || 0));
  else if (sort === 'enh') rows.sort((a, b) => (q(b).enh || 0) - (q(a).enh || 0));
  else if (sort === 'power') rows.sort((a, b) => powerOf(b) - powerOf(a));
  else if (sort === 'new') rows.sort((a, b) => b.createdAt - a.createdAt);
  else rows.sort((a, b) => (a.price / Math.max(1, val(a))) - (b.price / Math.max(1, val(b))));
  const total = rows.length;
  const listings = rows.slice(page * size, (page + 1) * size).map((l) => world.listingView(l, true, p));
  res.set('Cache-Control', 'no-store');
  res.json({ ok: true, total, page, size, myGold: p ? Math.round(p.gold) : 0, myFloor, better: onlyBetter, listings });
});

function doAction(player, action, payload) {
  switch (action) {
    case 'placeOrder': return world.placeOrder(player.id, payload);
    case 'cancelOrder': return world.cancelOrder(player.id, payload.orderId);
    case 'craft': return world.craft(player.id, payload.type);
    case 'enhance': return world.enhance(player.id, payload.uid);
    case 'upgrade': return world.upgradeQuality(player.id, payload.uid);
    case 'equip': return world.equip(player.id, payload.uid);
    case 'unequip': return world.unequip(player.id, payload.uid);
    case 'autoEquipBest': return world.autoEquipBest(player.id);
    case 'list': return world.listItem(player.id, payload.uid, payload.price);
    case 'cancelListing': return world.cancelListing(player.id, payload.listingId);
    case 'buyListing': return world.buyListing(player.id, payload.listingId);
    case 'ackSales': return world.ackSales(player.id);
    case 'joinGuild': return world.joinGuild(player.id, payload.guildId);
    case 'leaveGuild': return world.leaveGuild(player.id);
    case 'buyBlock': return world.buyBlock(player.id, payload.offerId);
    case 'buyMissing': return world.buyMissingMaterials(player.id, payload.type, payload);
    case 'sellAllMaterials': return world.sellAllMaterials(player.id, payload);
    case 'cancelAllOrders': return world.cancelAllOrders(player.id);
    case 'rename': {
      const name = String(payload.name || '').trim().slice(0, 12);
      if (!name) return { ok: false, error: '이름을 입력해 주세요' };
      player.name = name;
      world.dirty = true;
      return { ok: true, name };
    }
    default: return { ok: false, error: '알 수 없는 요청입니다' };
  }
}

app.post('/api/action', (req, res) => {
  const token = String(req.body && req.body.token || '');
  if (!token) return res.status(400).json({ ok: false, error: '토큰이 없습니다' });
  const player = world.createHuman(token, req.body.name);
  let out;
  try { out = doAction(player, req.body.action, req.body); }
  catch (e) { out = { ok: false, error: '처리 중 오류가 발생했습니다' }; }
  res.set('Cache-Control', 'no-store');
  res.json({ ...out, state: world.snapshot(player.id) });
});

const server = http.createServer(app);
const wss = new WebSocketServer({
  server, path: '/ws',
  perMessageDeflate: { threshold: 1024, zlibDeflateOptions: { level: 1 } },
});

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.playerId = null;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString().slice(0, 8192)); } catch (e) { return; }
    if (msg.type === 'hello') {
      const token = String(msg.token || '');
      if (!token) return ws.send(JSON.stringify({ type: 'error', error: '토큰이 없습니다' }));
      const p = world.createHuman(token, msg.name);
      ws.playerId = p.id;
      ws.send(JSON.stringify({ type: 'hello', playerId: p.id, state: world.snapshot(p.id) }));
      return;
    }
    if (msg.type === 'action') {
      if (!ws.playerId) return ws.send(JSON.stringify({ type: 'error', error: '먼저 접속하세요' }));
      const p = world.players.get(ws.playerId);
      if (!p) return;
      let out;
      try { out = doAction(p, msg.action, msg.payload || msg); }
      catch (e) { out = { ok: false, error: '처리 중 오류가 발생했습니다' }; }
      ws.send(JSON.stringify({ type: 'result', action: msg.action, result: out, state: world.snapshot(p.id) }));
      return;
    }
    if (msg.type === 'ping') ws.send(JSON.stringify({ type: 'pong', t: Date.now() }));
    if (msg.type === 'visibility') ws.hidden = !!msg.hidden;
  });
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch (e) { /* ignore */ }
  }
}, 30000);

// 24시간 경제 루프 (1초)
setInterval(() => {
  const t0 = process.hrtime.bigint();
  try { world.advance(AI); } catch (e) { console.error('[tick]', e); }
  world.lastTickMs = Number(process.hrtime.bigint() - t0) / 1e6;
}, C.TICK_MS);

// 접속자 상태 브로드캐스트 (1.5초)
let broadcasting = false;
setInterval(() => {
  if (broadcasting) return;
  broadcasting = true;
  try {
    const cache = new Map();
    for (const ws of wss.clients) {
      if (!ws.playerId || ws.readyState !== 1 || ws.hidden) continue;
      let snap = cache.get(ws.playerId);
      if (!snap) { snap = world.snapshot(ws.playerId); cache.set(ws.playerId, snap); }
      ws.send(JSON.stringify(snap));
    }
  } catch (e) { /* ignore */ }
  broadcasting = false;
}, 1500);

// 상태 영속 저장 — 파일 쓰기는 비동기라 10초마다 저장해도 응답이 멈추지 않는다
setInterval(() => {
  if (world.dirty && !world._saving) {
    const ok = world.saveAsync(WORLD_FILE, fs, path);
    if (!ok) console.error('[save] failed');
  }
}, SAVE_EVERY_MS);

function shutdown(code = 0) {
  try { world.save(WORLD_FILE, fs, path); } catch (e) { /* ignore */ }
  console.log('[aurelia] saved. bye');
  process.exit(code);
}
process.on('SIGTERM', () => shutdown(0));
process.on('SIGINT', () => shutdown(0));
process.on('uncaughtException', (e) => { console.error('[uncaught]', e); });

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[aurelia] listening on :${PORT}`);
});

module.exports = { app, server, world };
