'use strict';

const path = require('path');
const fs = require('fs');
const http = require('http');
const express = require('express');
const { WebSocketServer } = require('ws');

const { World } = require('./engine/world');
const AI = require('./engine/ai');
const U = require('./engine/util');
const C = require('./engine/config');

const PORT = process.env.PORT || 8080;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const WORLD_FILE = path.join(DATA_DIR, 'world.json');
const SAVE_EVERY_MS = 10000;

let world = World.load(WORLD_FILE, fs);
if (!world) {
  console.log('[aurelia] no save found — generating a new world');
  world = new World({ seed: (Date.now() % 2147483647) });
}
console.log(`[aurelia] world ready: ${world.players.size} players · ${world.listings.size} listings · tick ${world.tick}`);

const app = express();
app.use(express.json({ limit: '64kb' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h', etag: true }));

app.get('/healthz', (req, res) => {
  res.json({
    ok: true, name: 'aurelia-exchange', version: '1.0.0',
    uptime: Math.floor(process.uptime()), tick: world.tick,
    players: world.players.size, humans: [...world.players.values()].filter((p) => p.kind === 'human').length,
    listings: world.listings.size, items: world.items.size,
    openOrders: [...world.orders.values()].filter((o) => o.status === 'open').length,
    trades: world.stats.exchangeTrades, itemTrades: world.stats.itemTrades,
    feePool: Math.round(world.feePool),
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
  const page = Math.max(0, Math.min(200, parseInt(req.query.page || '0', 10) || 0));
  const size = 40;
  const val = (l) => {
    const it = world.items.get(l.itemUid);
    return it ? U.itemValue(it, world) : 0;
  };
  let rows = [...world.listings.values()].filter((l) => {
    const it = world.items.get(l.itemUid);
    return it && (!wanted || wanted.has(it.type));
  });
  const q = (l) => (world.items.get(l.itemUid) || {});
  if (sort === 'priceAsc') rows.sort((a, b) => a.price - b.price);
  else if (sort === 'quality') rows.sort((a, b) => (q(b).quality || 0) - (q(a).quality || 0));
  else if (sort === 'enh') rows.sort((a, b) => (q(b).enh || 0) - (q(a).enh || 0));
  else if (sort === 'new') rows.sort((a, b) => b.createdAt - a.createdAt);
  else rows.sort((a, b) => (a.price / Math.max(1, val(a))) - (b.price / Math.max(1, val(b))));
  const total = rows.length;
  const listings = rows.slice(page * size, (page + 1) * size).map((l) => world.listingView(l, true));
  res.set('Cache-Control', 'no-store');
  res.json({ ok: true, total, page, size, myGold: p ? Math.round(p.gold) : 0, listings });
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
    case 'list': return world.listItem(player.id, payload.uid, payload.price);
    case 'cancelListing': return world.cancelListing(player.id, payload.listingId);
    case 'buyListing': return world.buyListing(player.id, payload.listingId);
    case 'joinGuild': return world.joinGuild(player.id, payload.guildId);
    case 'leaveGuild': return world.leaveGuild(player.id);
    case 'buyBlock': return world.buyBlock(player.id, payload.offerId);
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
  try { world.advance(AI); } catch (e) { console.error('[tick]', e); }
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

// 상태 영속 저장
setInterval(() => {
  if (world.dirty) {
    const ok = world.save(WORLD_FILE, fs, path);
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
