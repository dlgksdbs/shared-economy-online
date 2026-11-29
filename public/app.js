'use strict';

// ─────────────────────────────────────────────────────────────
//  AURELIA — 클라이언트 (서버 권위 / WebSocket 실시간)
// ─────────────────────────────────────────────────────────────
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const state = {
  data: null,
  ws: null,
  tab: 'exchange',
  symbol: 'iron_ore',
  side: 'buy',
  type: 'limit',
  marketType: 'all',
  sort: 'value',
  modal: null,
  lastPrices: {},
  connected: false,
  toastTimer: null,
  renderTimer: null,
  marketRows: null,
  marketTotal: 0,
  marketPage: 0,
  // 입고 추적
  seenInbound: {},
  baseline: false,
  prevItems: new Set(),
  newMats: {},
  newItems: {},
  freshCount: 0,
};
const NEW_MS = 120000; // NEW / 방금 입고 배지 유지 시간

const TOKEN_KEY = 'aurelia_token_v1';
const NAME_KEY = 'aurelia_name_v1';
let token = localStorage.getItem(TOKEN_KEY);
if (!token) {
  token = 'h_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  localStorage.setItem(TOKEN_KEY, token);
}
const name = localStorage.getItem(NAME_KEY) || '';

// ── 숫자/시간 포맷 ───────────────────────────────────────────
const nf = new Intl.NumberFormat('ko-KR');
function num(n) {
  if (n == null || !Number.isFinite(n)) return '—';
  return nf.format(Math.round(n));
}
function compact(n) {
  if (n == null || !Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  if (a >= 1e8) return (n / 1e8).toFixed(2) + '억';
  if (a >= 1e4) {
    const man = n / 1e4;
    return (man >= 100 ? nf.format(Math.round(man)) : man.toFixed(1).replace(/\.0$/, '')) + '만';
  }
  return nf.format(Math.round(n));
}
function priceFmt(n) { return nf.format(Math.round(n)); }
function pct(n) {
  if (n == null || !Number.isFinite(n)) return '0%';
  return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
}
function chgClass(n) { return !n ? 'flat' : n > 0 ? 'up' : 'down'; }
function timeAgo(t) {
  const s = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (s < 5) return '방금';
  if (s < 60) return s + '초';
  if (s < 3600) return Math.floor(s / 60) + '분';
  return Math.floor(s / 3600) + '시간';
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function gradeStyle(color) { return `--grade:${color}`; }
function itemMeta(s, type) {
  return (s.catalog && s.catalog.types && s.catalog.types[type]) || { name: type, icon: '❔' };
}
function gradeInfo(s, q) {
  const grades = (s.catalog && s.catalog.grades) || [];
  return grades.find((g) => q >= g.min) || { name: '', color: '#9aa4b2' };
}
function passiveName(s, key) {
  return (s.catalog && s.catalog.passives && s.catalog.passives[key] ? s.catalog.passives[key].name : '—');
}

// ── 토스트 ───────────────────────────────────────────────────
function toast(msg, err = false, kind = null) {
  const el = $('#toast');
  el.textContent = msg;
  el.className = 'toast show' + (err ? ' err' : kind === 'ok' ? ' ok' : '');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { el.className = 'toast'; }, err ? 2600 : 3200);
}

// ── 서버 연결 ───────────────────────────────────────────────
function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  let ws;
  try { ws = new WebSocket(`${proto}://${location.host}/ws`); } catch (e) { setTimeout(connect, 1500); return; }
  state.ws = ws;
  ws.onopen = () => {
    state.connected = true;
    setLive(true);
    ws.send(JSON.stringify({ type: 'hello', token, name }));
  };
  ws.onmessage = (ev) => {
    let msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
    if (msg.type === 'hello') {
      if (msg.state) applyState(msg.state);
    } else if (msg.type === 'state') {
      applyState(msg); // 서버 브로드캐스트 스냅샷 (1.5초)
    } else if (msg.type === 'result') {
      const r = msg.result || {};
      if (r.ok) toast(resultMessage(msg.action, r));
      else toast(r.error || '처리할 수 없습니다', true);
      if (msg.state) applyState(msg.state);
      if (r.ok && ['buyListing', 'cancelListing', 'list'].includes(msg.action)) loadMarket(0);
    } else if (msg.type === 'error') {
      toast(msg.error || '오류', true);
    }
  };
  ws.onclose = () => {
    state.connected = false;
    setLive(false);
    setTimeout(connect, 2000);
  };
  ws.onerror = () => { try { ws.close(); } catch (e) { /* ignore */ } };
}

function setLive(on) {
  const el = $('#live');
  el.classList.toggle('off', !on);
  $('#live-text').textContent = on ? 'LIVE' : '재연결';
}

function sendAction(action, payload = {}) {
  if (state.ws && state.ws.readyState === 1) {
    state.ws.send(JSON.stringify({ type: 'action', action, payload }));
    return;
  }
  fetch('/api/action', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, action, ...payload }),
  }).then((r) => r.json()).then((r) => {
    if (r.ok) toast(resultMessage(action, r)); else toast(r.error || '오류', true);
    if (r.state) applyState(r.state);
  }).catch(() => toast('연결을 확인해 주세요', true));
}

function resultMessage(action, r) {
  switch (action) {
    case 'placeOrder': {
      const filled = (r.fills || []).reduce((s, f) => s + f.qty, 0);
      const side = r.order ? r.order.side : (r.filled != null ? 'buy' : 'buy');
      const rest = r.order ? r.order.remaining : (r.unfilled || 0);
      if (side === 'sell') return filled ? `매도 ${num(filled)}개 체결 · 주문 처리` : '매도 주문이 접수되었습니다';
      if (rest > 0) {
        return filled
          ? `${num(filled)}개 체결 · ${num(rest)}개 인벤 입고 대기 ⏳`
          : `⏳ ${num(rest)}개 인벤 입고 대기 주문 접수`;
      }
      return filled ? `✅ ${num(filled)}개 인벤토리 입고 완료!` : '주문이 접수되었습니다';
    }
    case 'cancelOrder': return '주문을 취소하고 잠금을 돌려받았습니다';
    case 'craft': return `${r.item.typeName} ${r.item.quality}% 제작 완료!`;
    case 'enhance': return `강화 성공 · +${r.item.enh}`;
    case 'upgrade': return `품질 +${r.gain}% → ${r.item.quality}%`;
    case 'equip': return '장착했습니다';
    case 'unequip': return '장착을 해제했습니다';
    case 'list': return '오픈마켓에 등록했습니다';
    case 'cancelListing': return '매물을 회수했습니다';
    case 'buyListing': return `✅ [${r.item.typeName}] 인벤토리 입고 완료!`;
    case 'joinGuild': return `${r.guild.name} 가입 완료`;
    case 'leaveGuild': return '길드에서 탈퇴했습니다';
    case 'buyBlock': return '✅ 블록딜 체결 · 인벤토리 입고 완료!';
    default: return '완료';
  }
}

function applyState(s) {
  state.data = s;
  window.__aurelia = state;
  // 가격 변동 화살표용 이전 값
  for (const m of s.market) state.lastPrices[m.key] = m.last;
  trackDeliveries(s);
  renderHeader();
  renderTicker();
  renderTracker();
  renderActive();
}

// ── 입고 추적 (매수 → 인벤토리) ─────────────────────────────
// 서버가 남긴 입고 이벤트 + 새 아이템/재료를 감지해 NEW 배지·토스트·탭 뱃지를 만든다.
function isFresh(map, key) {
  const e = map[key];
  if (!e) return false;
  const t = typeof e === 'number' ? e : e.t;
  return Date.now() - t < NEW_MS;
}

function inboundToast(ev) {
  if (ev.kind === 'item') {
    return `✅ [${ev.name}]${ev.enh ? ' +' + ev.enh : ''} 인벤토리 입고 완료!`;
  }
  if (ev.kind === 'complete') return `✅ [${ev.name}] ×${num(ev.orderQty)} 인벤토리 입고 완료!`;
  if (ev.kind === 'instant') return `✅ [${ev.name}] ×${num(ev.qty)} 인벤토리 입고 완료!`;
  return `📦 [${ev.name}] +${num(ev.qty)}개 입고 · ${num(ev.filled)} / ${num(ev.orderQty)}개 체결`;
}

function trackDeliveries(s) {
  const me = s && s.me;
  if (!me) return;
  const first = !state.baseline;
  const t = Date.now();

  // 아이템(장신구) 신규 입고: 제작·오픈마켓 구매·블록딜
  const uids = new Set([...(me.items || []), ...(me.equipped || [])].map((i) => i.uid));
  if (!first) {
    for (const u of uids) {
      if (!state.prevItems.has(u)) { state.newItems[u] = t; state.freshCount += 1; }
    }
  }
  state.prevItems = uids;

  // 서버 입고 이벤트 (재료 부분/전량 체결, 즉시 매수, 오픈마켓 구매)
  let last = null;
  for (const ev of me.inbound || []) {
    if (state.seenInbound[ev.id]) continue;
    state.seenInbound[ev.id] = 1;
    if (first) continue;
    if (ev.symbol) {
      const cur = state.newMats[ev.symbol];
      state.newMats[ev.symbol] = { qty: (cur ? cur.qty : 0) + ev.qty, t };
      state.freshCount += 1;
    }
    if (ev.uid) state.newItems[ev.uid] = t;
    last = ev;
  }
  state.baseline = true;
  if (last) toast(inboundToast(last), false, 'ok');
  renderAssetBadge();
}

function renderAssetBadge() {
  const el = $('#asset-badge');
  if (!el) return;
  const n = state.freshCount;
  el.textContent = n > 99 ? '99+' : String(n);
  el.classList.toggle('hidden', n <= 0);
}

function pendingCard(p) {
  const pctv = p.orderQty ? Math.min(100, (p.filled / p.orderQty) * 100) : 0;
  const unit = p.remaining ? Math.round(p.locked / Math.max(1, p.remaining)) : 0;
  const cancels = p.orders.slice(0, 3).map((o) =>
    `<button class="mini-btn danger" data-act="cancelOrder" data-id="${o.id}">${p.orders.length > 1 ? `취소 ${priceFmt(o.price)}G` : '주문 취소'}</button>`).join('');
  return `<div class="ib-card">
    <div class="ib-top">
      <span class="ib-name">${p.icon} ${esc(p.name)}</span>
      <span class="ib-tag">⏳ 인벤 입고 대기 중</span>
    </div>
    <div class="ib-nums"><b>${compact(p.filled)}</b> / ${compact(p.orderQty)}개 체결 · <span class="ib-wait">${compact(p.remaining)}개 대기</span></div>
    <div class="ib-bar"><i style="width:${pctv.toFixed(1)}%"></i></div>
    <div class="ib-foot"><span>지정가 ${priceFmt(unit)}G · 잠금 ${compact(p.locked)}G</span><span class="ib-cancels">${cancels}</span></div>
  </div>`;
}

function inboundLine(ev) {
  if (ev.kind === 'fill') return `📦 ${esc(ev.name)} +${num(ev.qty)}개 입고 (${num(ev.filled)} / ${num(ev.orderQty)})`;
  const qty = ev.kind === 'complete' ? ev.orderQty : ev.qty;
  return `✅ ${esc(ev.name)} ×${num(qty)} 인벤토리 입고 완료`;
}

function renderTracker() {
  const el = $('#inbound-tracker');
  if (!el) return;
  const me = state.data && state.data.me;
  // 내 자산 탭에서는 상단 배너 대신 '입고 현황' 카드가 같은 내용을 보여준다
  if (!me || state.tab === 'assets') {
    el.classList.add('hidden');
    el.innerHTML = '';
    return;
  }
  const pending = (me.pending || []).filter((p) => p.remaining > 0);
  const done = (me.inbound || [])
    .filter((e) => e.kind !== 'fill' && Date.now() - e.t < 45000)
    .slice(-3).reverse();
  if (!pending.length && !done.length) {
    el.classList.add('hidden');
    el.innerHTML = '';
    return;
  }
  el.className = 'tracker' + (pending.length ? '' : ' done-only');
  el.innerHTML = `
    ${pending.length ? `<div class="trk-head">
      <span class="trk-title">⏳ 인벤 입고 대기 중 <b>${pending.length}건</b></span>
      <span class="trk-sub">체결될 때마다 실시간 반영</span>
    </div>
    <div class="trk-body">${pending.map(pendingCard).join('')}</div>` : ''}
    ${done.length ? `<div class="trk-done">${done.map((e) => `<div class="trk-done-row"><span>${esc(inboundLine(e))}</span><span class="t">${timeAgo(e.t)}</span></div>`).join('')}</div>` : ''}`;
}

// ── 헤더 ─────────────────────────────────────────────────────
function renderHeader() {
  const s = state.data;
  if (!s || !s.me) return;
  $('#gold').innerHTML = `${num(s.me.gold)}<small> G</small>`;
  $('#income').textContent = '+' + (Math.round(s.me.incomePerSec * 10) / 10).toLocaleString('ko-KR');
  $('#rep-pill').textContent = `명성 ${num(s.me.reputation)}`;
  $('#rep-pill').classList.toggle('gold', s.me.reputation >= 120);
  const g = s.guilds.find((x) => x.id === s.me.guildId);
  $('#guild-pill').textContent = g ? g.name : '무소속';
  $('#guild-pill').classList.toggle('gold', !!g);
  $('#live-text').textContent = state.connected ? 'LIVE' : '재연결';
  if (state.connected) $('#live').classList.remove('off');
}

function renderTicker() {
  const s = state.data;
  if (!s) return;
  $('#ticker').innerHTML = s.market.map((m) => `
    <div class="tick-item">${m.icon} <span>${esc(m.name)}</span>
      <b>${priceFmt(m.last)}</b>
      <span class="chg ${chgClass(m.changePct)}">${pct(m.changePct)}</span>
    </div>`).join('');
}

// ── 탭 ──────────────────────────────────────────────────────
function renderActive() {
  if (state.renderTimer) return;
  state.renderTimer = requestAnimationFrame(() => {
    state.renderTimer = null;
    const s = state.data;
    if (!s) return;
    if (state.tab === 'exchange') renderExchange(s);
    else if (state.tab === 'market') renderMarket(s);
    else if (state.tab === 'craft') renderCraft(s);
    else if (state.tab === 'assets') renderAssets(s);
    else if (state.tab === 'guild') renderGuild(s);
  });
}

function switchTab(tab) {
  state.tab = tab;
  $$('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === 'panel-' + tab));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (tab === 'assets') { state.freshCount = 0; renderAssetBadge(); }
  if (tab === 'market') loadMarket(0);
  renderTracker();
  renderActive();
}

// ── 거래소 ───────────────────────────────────────────────────
function renderExchange(s) {
  const m = s.market.find((x) => x.key === state.symbol) || s.market[0];
  if (!m) return;
  state.symbol = m.key;

  $('#symbol-chips').innerHTML = s.market.map((x) => `
    <button class="chip ${x.key === m.key ? 'on' : ''}" data-symbol="${x.key}">
      <span>${x.icon}</span><span>${esc(x.name)}</span>
      <span class="cp">${priceFmt(x.last)}</span>
    </button>`).join('');

  $('#sym-name').textContent = m.name;
  $('#sym-sub').textContent = `기초 재료 · Tier ${m.tier} · 통합 거래소`;
  $('#sym-price').innerHTML = `${priceFmt(m.last)}<small> G</small>`;
  const chg = $('#sym-change');
  chg.textContent = pct(m.changePct);
  chg.className = 'chg ' + chgClass(m.changePct);
  $('#sym-volume').textContent = `24h 거래량 ${compact(m.volume24)}`;
  const pctLeft = m.total ? (m.supply / m.total) * 100 : 0;
  $('#sym-supply').textContent = `세계 잔여 ${compact(m.supply)} (${pctLeft.toFixed(1)}%)`;

  drawChart(m);

  const maxQty = Math.max(1, ...m.asks.map((a) => a.qty), ...m.bids.map((b) => b.qty));
  const asks = [...m.asks].reverse();
  $('#asks').innerHTML = asks.length ? asks.map((a) => `
    <div class="book-row ask"><span class="depth" style="width:${(a.qty / maxQty) * 100}%"></span>
      <span class="bp">${priceFmt(a.price)}</span><span class="bq">${compact(a.qty)}</span></div>`).join('')
    : '<div class="book-empty">매도 호가 없음</div>';
  $('#bids').innerHTML = m.bids.length ? m.bids.map((b) => `
    <div class="book-row bid"><span class="depth bid" style="width:${(b.qty / maxQty) * 100}%"></span>
      <span class="bq">${compact(b.qty)}</span><span class="bp">${priceFmt(b.price)}</span></div>`).join('')
    : '<div class="book-empty">매수 호가 없음</div>';
  const spread = (m.bestAsk && m.bestBid) ? m.bestAsk - m.bestBid : null;
  $('#book-spread').textContent = spread != null
    ? `스프레드 ${priceFmt(spread)}G (${((spread / m.bestAsk) * 100).toFixed(2)}%)`
    : '호가 대기';

  renderMyOrders(s);
  renderTradeFeed(s);
  updateOrderForm(m, s);
}

let chartPts = [];
function drawChart(m) {
  const cv = $('#chart');
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth || 340;
  const h = 132;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const pts = (m.history || []).slice(-120);
  chartPts = pts;
  if (pts.length < 2) return;
  const xs = pts.map((p) => p.p);
  let min = Math.min(...xs), max = Math.max(...xs);
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * 0.14;
  min -= pad; max += pad;
  const X = (i) => 4 + (i / (pts.length - 1)) * (w - 8);
  const Y = (v) => h - 12 - ((v - min) / (max - min)) * (h - 24);

  const up = pts[pts.length - 1].p >= pts[0].p;
  const color = up ? '#3ddc97' : '#ff5c6c';

  // grid
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 3; i++) {
    const y = 12 + ((h - 24) / 4) * i;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }

  // area
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, up ? 'rgba(61,220,151,0.22)' : 'rgba(255,92,108,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.beginPath();
  ctx.moveTo(X(0), h);
  pts.forEach((p, i) => ctx.lineTo(X(i), Y(p.p)));
  ctx.lineTo(X(pts.length - 1), h);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // line
  ctx.beginPath();
  pts.forEach((p, i) => { if (i === 0) ctx.moveTo(X(i), Y(p.p)); else ctx.lineTo(X(i), Y(p.p)); });
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // last dot
  const lx = X(pts.length - 1), ly = Y(pts[pts.length - 1].p);
  ctx.beginPath(); ctx.arc(lx, ly, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = color; ctx.fill();
  ctx.beginPath(); ctx.arc(lx, ly, 6.5, 0, Math.PI * 2);
  ctx.fillStyle = up ? 'rgba(61,220,151,0.2)' : 'rgba(255,92,108,0.2)'; ctx.fill();

  $('#chart-range').textContent = `${priceFmt(min + pad)} ~ ${priceFmt(max - pad)} G`;
}

function renderMyOrders(s) {
  const list = s.me.orders || [];
  const pending = s.me.pending || [];
  const hint = $('#pending-hint');
  if (hint) {
    hint.textContent = pending.length ? `⏳ 입고 대기 ${pending.length}건` : '';
    hint.classList.toggle('wait', pending.length > 0);
  }
  $('#my-orders').innerHTML = list.length ? list.slice(0, 8).map((o) => {
    const isBuy = o.side === 'buy';
    const filled = Math.max(0, (o.qty || 0) - (o.remaining || 0));
    const pctv = o.qty ? Math.min(100, (filled / o.qty) * 100) : 0;
    return `
    <div class="order-item">
      <div class="oi-main">
        <div class="oi-title">${isBuy ? '매수' : '매도'} · ${esc(o.symbolName)} <span class="${isBuy ? 'up' : 'down'}">${priceFmt(o.price)}G</span></div>
        <div class="oi-sub">${filled ? `체결 ${compact(filled)} / ${compact(o.qty)}` : `잔량 ${compact(o.remaining)} / ${compact(o.qty)}`}${isBuy ? ` · <span class="ib-wait">${compact(o.remaining)}개 입고 대기</span>` : ''}${isBuy ? ` · 잠금 ${compact(o.price * o.remaining)}G` : ''}</div>
        ${isBuy ? `<div class="ib-bar small"><i style="width:${pctv.toFixed(1)}%"></i></div>` : ''}
      </div>
      <button class="mini-btn danger" data-act="cancelOrder" data-id="${o.id}">취소</button>
    </div>`;
  }).join('') : '<div class="empty">미체결 주문이 없습니다</div>';
}

function renderTradeFeed(s) {
  const rows = (s.trades || []).slice(0, 14);
  $('#trade-feed').innerHTML = rows.length ? rows.map((t) => `
    <div class="feed-row">
      <span class="t">${timeAgo(t.t)}</span>
      <span>${esc(t.symbolName)} <b>${priceFmt(t.price)}G</b></span>
      <span class="amt">× ${compact(t.qty)}</span>
    </div>`).join('') : '<div class="empty">첫 거래를 기다리는 중</div>';
}

function updateOrderForm(m, s) {
  const priceInput = $('#order-price');
  const qtyInput = $('#order-qty');
  if (state.type === 'market') {
    priceInput.value = '';
    priceInput.disabled = true;
    priceInput.placeholder = state.side === 'buy' ? '시장 최우선 매도' : '시장 최우선 매수';
  } else {
    priceInput.disabled = false;
    if (!priceInput.value) priceInput.value = String(state.side === 'buy' ? (m.bestAsk || m.last) : (m.bestBid || m.last));
  }
  const qty = Number(qtyInput.value) || 0;
  let price = state.type === 'market'
    ? (state.side === 'buy' ? (m.bestAsk || m.last) : (m.bestBid || m.last))
    : (Number(priceInput.value) || 0);
  const total = price * qty;
  $('#order-total').textContent = num(total);
  $('#order-submit').textContent = `${state.side === 'buy' ? '매수' : '매도'} 주문`;
  $('#order-submit').classList.toggle('sell', state.side === 'sell');
  $('#order-note').textContent = qty ? `· ${state.side === 'buy' ? '골드' : '수량'} 잠금` : '';
  if (state.type === 'market' && qty) {
    $('#order-note').textContent = '· 체결 가능한 만큼 즉시 체결';
  }
}

function submitOrder() {
  const m = state.data.market.find((x) => x.key === state.symbol);
  if (!m) return;
  const qty = Math.floor(Number($('#order-qty').value));
  if (!qty || qty <= 0) return toast('수량을 입력해 주세요', true);
  if (state.type === 'market') {
    sendAction('placeOrder', { symbol: m.key, side: state.side, type: 'market', qty });
    return;
  }
  const price = Math.floor(Number($('#order-price').value));
  if (!price || price <= 0) return toast('가격을 입력해 주세요', true);
  sendAction('placeOrder', { symbol: m.key, side: state.side, type: 'limit', price, qty });
}

function fillQuickQty(pctv) {
  const s = state.data;
  const m = s.market.find((x) => x.key === state.symbol);
  if (!m) return;
  const pctn = pctv / 100;
  if (state.side === 'buy') {
    let price = state.type === 'market' ? (m.bestAsk || m.last) : Number($('#order-price').value) || m.last;
    const afford = Math.floor((s.me.gold * pctn) / Math.max(1, price));
    $('#order-qty').value = String(Math.max(0, afford));
  } else {
    const have = s.me.inv[state.symbol] || 0;
    $('#order-qty').value = String(Math.floor(have * pctn));
  }
  updateOrderForm(m, s);
}

// ── 오픈마켓 ─────────────────────────────────────────────────
const TYPE_FILTERS = [
  ['all', '전체'], ['ring', '반지'], ['necklace', '목걸이'], ['bracelet', '팔찌'], ['crown', '왕관'], ['relic', '유물'],
];

async function loadMarket(page = 0) {
  try {
    const qs = new URLSearchParams({ token, type: state.marketType, sort: state.sort, page: String(page) });
    const r = await fetch('/api/market?' + qs.toString());
    const j = await r.json();
    if (!j.ok) return;
    state.marketRows = page === 0 ? j.listings : (state.marketRows || []).concat(j.listings);
    state.marketPage = page;
    state.marketTotal = j.total;
    if (state.tab === 'market' && state.data) renderMarket(state.data);
  } catch (e) { /* 다음 폴링에서 재시도 */ }
}

function renderMarket(s) {
  const items = state.marketRows || s.listings || [];
  const totalValue = items.reduce((a, b) => a + (b.item ? b.item.value : 0), 0);
  const avg = items.length ? Math.round(items.reduce((a, b) => a + b.price, 0) / items.length) : 0;
  const recent = s.itemTrades || [];
  const avgRecent = recent.length ? Math.round(recent.reduce((a, b) => a + b.price, 0) / recent.length) : 0;

  const totalCount = state.marketRows ? state.marketTotal : items.length;
  $('#market-stats').innerHTML = `
    <div class="mstat"><div class="v">${totalCount}</div><div class="k">등록 매물</div></div>
    <div class="mstat"><div class="v">${compact(avg)}</div><div class="k">평균 호가 G</div></div>
    <div class="mstat"><div class="v">${compact(avgRecent || avg)}</div><div class="k">최근 체결 G</div></div>`;

  $('#market-filters').innerHTML = TYPE_FILTERS.map(([k, label]) => `
    <button class="chip ${state.marketType === k ? 'on' : ''}" data-mfilter="${k}">${label}</button>`).join('');

  let rows = items.filter((l) => l.item && (state.marketType === 'all' || l.item.type === state.marketType));
  const sort = state.sort;
  rows.sort((a, b) => {
    if (sort === 'priceAsc') return a.price - b.price;
    if (sort === 'quality') return b.item.quality - a.item.quality;
    if (sort === 'enh') return b.item.enh - a.item.enh;
    if (sort === 'new') return b.createdAt - a.createdAt;
    const av = a.item.value ? a.price / a.item.value : 9;
    const bv = b.item.value ? b.price / b.item.value : 9;
    return av - bv;
  });

  $('#market-list').innerHTML = rows.length ? rows.map((l) => listingCard(l, s)).join('')
    : '<div class="empty">조건에 맞는 매물이 없습니다</div>';
  const shown = (state.marketPage * 40) + rows.length;
  $('#market-more').classList.toggle('hidden', !state.marketRows || shown >= state.marketTotal);

  const mine = s.me.listings || [];
  $('#my-listing-count').textContent = mine.length ? `${mine.length}건` : '';
  $('#my-listings').innerHTML = mine.length ? mine.map((l) => {
    if (!l.item) return '';
    const def = itemMeta(s, l.item.type);
    const gr = gradeInfo(s, l.item.quality);
    return `
    <div class="item-row" style="${gradeStyle(gr.color)}">
      <div class="ico">${def.icon}</div>
      <div class="imain">
        <div class="iname">${esc(def.name)} <span class="grade-badge" style="color:${gr.color}">${gr.name}</span> ${l.item.quality}% <span class="enh">+${l.item.enh}</span></div>
        <div class="isub">${esc(passiveName(s, l.item.passive))} · ${priceFmt(l.price)}G</div>
      </div>
      <div class="item-actions"><button class="mini-btn danger" data-act="cancelListing" data-id="${l.id}">회수</button></div>
    </div>`;
  }).join('') : '<div class="empty">등록한 매물이 없습니다</div>';

  $('#item-trades').innerHTML = recent.length ? recent.map((t) => `
    <div class="feed-row">
      <span class="t">${timeAgo(t.t)}</span>
      <span>${esc(t.typeName || (s.market && t.type))} ${t.quality}% ${t.enh ? '+' + t.enh : ''}</span>
      <span class="amt"><b>${priceFmt(t.price)}G</b></span>
    </div>`).join('') : '<div class="empty">아직 완제품 거래가 없습니다</div>';
}

function listingCard(l, s) {
  const it = l.item;
  if (!it) return '';
  const def = itemMeta(s, it.type);
  const gr = gradeInfo(s, it.quality);
  const disp = s.dispositions && l.sellerDisposition ? s.dispositions[l.sellerDisposition] : null;
  const mineListing = l.sellerId === s.me.id;
  const afford = l.price <= s.me.gold;
  const ratio = it.value ? l.price / it.value : 1;
  const deal = ratio < 0.92 ? '급처' : ratio > 1.1 ? '프리미엄' : '';
  return `
  <div class="mcard" style="${gradeStyle(gr.color)}">
    <div class="ico">${def.icon}</div>
    <div class="mid">
      <div class="mname">${esc(def.name)}
        <span class="grade-badge" style="color:${gr.color}">${gr.name}</span>
        <span class="enh">+${it.enh}</span>
      </div>
      <div class="mmeta">
        <span>품질 <b style="color:${gr.color}">${it.quality}%</b></span>
        <span class="passive">${esc(passiveName(s, it.passive))}</span>
      </div>
      <div class="qbar" style="${gradeStyle(gr.color)}"><i style="width:${it.quality}%"></i></div>
      <div class="mmeta" style="margin-top:5px">
        <span class="seller">${disp ? `<span class="disp" style="background:${disp.color}">${disp.short}</span>` : ''}${esc(l.seller)}</span>
        <span class="value-tag">적정가 ${compact(it.value)}G ${deal ? '· ' + deal : ''}</span>
      </div>
    </div>
    <div class="right">
      <div class="price">${priceFmt(l.price)}<span style="font-size:9px;color:var(--dim)"> G</span></div>
      <button class="buy-btn" data-act="buyListing" data-id="${l.id}" ${mineListing || !afford ? 'disabled' : ''}>${mineListing ? '내 매물' : afford ? '즉시 구매' : '골드 부족'}</button>
    </div>
  </div>`;
}

// ── 제작・강화 ───────────────────────────────────────────────
function renderCraft(s) {
  $('#recipes').innerHTML = Object.entries(s.recipes || {}).map(([key, r]) => {
    const mats = r.recipe.map((m) => {
      const have = s.me.inv[m.key] || 0;
      return `<span class="mat-chip ${have >= m.qty ? 'ok' : 'lack'}">${m.icon} ${m.name} ${num(have)}/${num(m.qty)}</span>`;
    }).join('');
    const can = r.recipe.every((m) => (s.me.inv[m.key] || 0) >= m.qty);
    return `<div class="recipe">
      <div class="recipe-top">
        <div class="ico">${r.icon}</div>
        <div class="rname">${r.name}</div>
        <div class="rval">기본가 ${compact(r.base)}G</div>
      </div>
      <div class="mats">${mats}</div>
      <button class="btn ${can ? 'primary' : 'ghost'}" data-craft="${key}" ${can ? '' : 'disabled'}>즉시 제작</button>
    </div>`;
  }).join('');

  const items = [...(s.me.equipped || []), ...(s.me.items || []).filter((i) => !i.listed)]
    .sort((a, b) => b.value - a.value);
  $('#craft-items').innerHTML = items.length ? items.map((it) => itemRow(it, s, true)).join('')
    : '<div class="empty">장신구가 없습니다. 거래소에서 재료를 사서 제작해 보세요</div>';

  $('#supply-list').innerHTML = (s.economy.supply || []).map((x) => {
    const pctLeft = x.total ? (x.remaining / x.total) * 100 : 0;
    return `<div class="supply-row">
      <div class="top"><span><b>${esc(x.name)}</b></span>
        <span>잔여 ${compact(x.remaining)} / ${compact(x.total)} · <span class="consumed">소모 ${compact(x.consumed)}</span></span></div>
      <div class="supply-bar"><i style="width:${pctLeft}%"></i></div>
    </div>`;
  }).join('');
}

function itemRow(it, s, showCraft) {
  const isEquipped = it.equipped;
  const canEquip = !isEquipped && s.me.equipped.length < s.me.slots;
  const fresh = isFresh(state.newItems, it.uid);
  return `<div class="item-row${fresh ? ' fresh' : ''}" style="${gradeStyle(it.gradeColor)}">
    <div class="ico">${it.icon}</div>
    <div class="imain">
      <div class="iname">${esc(it.typeName)}
        <span class="grade-badge" style="color:${it.gradeColor}">${it.grade}</span>
        <span style="color:${it.gradeColor}">${it.quality}%</span>
        <span class="enh">+${it.enh}</span>
        ${fresh ? '<span class="new-badge">NEW</span>' : ''}
        ${isEquipped ? '<span class="kind-human">착용</span>' : ''}
      </div>
      <div class="isub">${esc(it.passive.label)} · 적정가 ${compact(it.value)}G · 명성 +${it.reputation}</div>
    </div>
    <div class="item-actions">
      ${isEquipped
        ? `<button class="mini-btn" data-act="unequip" data-uid="${it.uid}">해제</button>`
        : `<button class="mini-btn buy" data-act="equip" data-uid="${it.uid}" ${canEquip ? '' : 'disabled'}>장착</button>`}
      ${showCraft ? `<button class="mini-btn gold" data-act="enhance" data-uid="${it.uid}">강화</button>
      <button class="mini-btn gold" data-act="upgrade" data-uid="${it.uid}">상향</button>` : ''}
      ${isEquipped ? '' : `<button class="mini-btn" data-act="sellItem" data-uid="${it.uid}">판매</button>`}
    </div>
  </div>`;
}

// ── 내 자산 ─────────────────────────────────────────────────
function renderAssets(s) {
  const guild = s.guilds.find((g) => g.id === s.me.guildId);
  const equippedInc = (s.me.equipped || []).reduce((a, b) => a + b.income, 0);
  const heldInc = (s.me.items || []).filter((i) => !i.equipped).reduce((a, b) => a + b.income * 0.1, 0);
  const base = s.me.baseIncome || 20;
  const mul = s.me.guildPassive || (guild ? guild.passive : 1);
  $('#income-breakdown').innerHTML = `
    <div class="income-grid">
      <div class="ig"><div class="k">기본 급여</div><div class="v">${base * mul} /s</div></div>
      <div class="ig"><div class="k">착용 패시브 (${s.me.equipped.length}개)</div><div class="v up">+${(equippedInc * mul).toFixed(1)} /s</div></div>
      <div class="ig"><div class="k">보유 보너스 (10%)</div><div class="v up">+${(heldInc * mul).toFixed(1)} /s</div></div>
      <div class="ig"><div class="k">길드 배율</div><div class="v">×${mul.toFixed(2)}</div></div>
    </div>
    <div class="isub" style="margin-top:8px;font-size:9.5px;color:var(--dim)">아이템을 팔면 패시브는 즉시 새 소유자에게 넘어갑니다. 착용 중인 아이템은 판매 등록이 차단됩니다.</div>`;

  const slots = [];
  for (let i = 0; i < s.me.slots; i++) {
    const it = s.me.equipped[i];
    slots.push(it ? itemRow(it, s, false) : `<div class="slot-empty">빈 슬롯 ${i + 1} — 장신구를 장착하세요</div>`);
  }
  $('#slot-info').textContent = `${s.me.equipped.length} / ${s.me.slots} 슬롯${guild ? ` · ${guild.name}` : ''}`;
  $('#equipped').innerHTML = slots.join('');

  const inv = (s.me.items || []).filter((i) => !i.equipped && !i.listed);
  $('#inventory-count').textContent = inv.length ? `${inv.length}개` : '';
  $('#inventory').innerHTML = inv.length ? inv.sort((a, b) => b.value - a.value).map((it) => itemRow(it, s, false)).join('')
    : '<div class="empty">인벤토리가 비어 있습니다</div>';

  renderInboundPanel(s);

  const pendingBy = {};
  for (const p of s.me.pending || []) pendingBy[p.symbol] = (pendingBy[p.symbol] || 0) + p.remaining;

  $('#materials').innerHTML = s.market.map((m) => {
    const have = s.me.inv[m.key] || 0;
    const pend = pendingBy[m.key] || 0;
    const fresh = have > 0 && isFresh(state.newMats, m.key);
    return `<div class="material${fresh ? ' fresh' : ''}${pend ? ' waiting' : ''}">
      <div class="mn">${m.icon} ${esc(m.name)}${fresh ? ' <span class="new-badge">NEW</span>' : ''}</div>
      <div class="mv">${num(have)}</div>
      ${pend ? `<div class="mpend">+${num(pend)}개 입고 대기 중</div>` : ''}
      <div class="mval">≈ ${compact(have * m.last)} G</div>
    </div>`;
  }).join('');

  const rep = s.me.reputation;
  const next = s.guilds.filter((g) => rep < g.minRep).sort((a, b) => a.minRep - b.minRep)[0];
  const cur = guild || null;
  const progress = next ? Math.min(100, (rep / next.minRep) * 100) : 100;
  $('#rep-progress').innerHTML = `
    <div class="rep-line"><span>현재 명성</span><b>${num(rep)}</b></div>
    <div class="rep-bar"><i style="width:${progress}%"></i></div>
    <div class="rep-line"><span>${next ? `${next.name}까지` : '최상위 길드 달성'}</span>
      <b>${next ? num(next.minRep - rep) + ' 남음' : 'MAX'}</b></div>
    <div class="isub" style="font-size:9.5px;color:var(--dim);margin-top:6px">
      명성은 착용한 장신구의 품질·강화 수치로 올라갑니다. 슬롯을 채우고 강화하면 길드가 열립니다.
    </div>`;
}

// ── 내 자산 · 입고 현황 ─────────────────────────────────────
function renderInboundPanel(s) {
  const el = $('#inbound-panel');
  if (!el) return;
  const pending = (s.me.pending || []).filter((p) => p.remaining > 0);
  const recent = (s.me.inbound || []).slice(-6).reverse();
  const rows = recent.map((e) => `<div class="trk-done-row"><span>${esc(inboundLine(e))}</span><span class="t">${timeAgo(e.t)}</span></div>`).join('');
  el.innerHTML = `
    ${pending.length ? `<div class="trk-title">⏳ 인벤 입고 대기 중 ${pending.length}건</div>
      <div class="ib-list">${pending.map(pendingCard).join('')}</div>` : ''}
    ${recent.length ? `<div class="trk-sub" style="margin:${pending.length ? '10px' : '0'} 0 6px">최근 입고</div>
      <div class="trk-done-list">${rows}</div>` : ''}
    ${!pending.length && !recent.length ? '<div class="empty">거래소에서 매수하면 인벤에 들어오는 과정이 여기에 표시됩니다</div>' : ''}`;
}

// ── 길드 ────────────────────────────────────────────────────
function renderGuild(s) {
  const myGuild = s.guilds.find((g) => g.id === s.me.guildId);
  $('#my-guild').innerHTML = myGuild ? `
    <div class="card">
      <div class="card-title">내 길드</div>
      <div class="gcard mine" style="${gradeStyle(myGuild.color)}">
        <div class="gname"><span style="color:${myGuild.color}">◈</span> ${esc(myGuild.name)}</div>
        <div class="gmotto">${esc(myGuild.motto)}</div>
        <div class="gperks">
          <span class="gperk gold">수수료 배당 ${(myGuild.dividend * 100).toFixed(0)}%</span>
          <span class="gperk gold">패시브 ×${myGuild.passive.toFixed(2)}</span>
          <span class="gperk gold">슬롯 ${myGuild.slots}</span>
          <span class="gperk">멤버 ${myGuild.memberCount}명</span>
          <span class="gperk">누적 배당 ${compact(myGuild.dividendsPaid)}G</span>
        </div>
        <div class="gfoot">
          <span class="gmembers">가입 조건 명성 ${num(myGuild.minRep)}</span>
          <button class="mini-btn danger" data-act="leaveGuild">탈퇴</button>
        </div>
      </div>
    </div>` : '';

  $('#guild-list').innerHTML = s.guilds.map((g) => {
    const can = s.me.reputation >= g.minRep;
    const mine = g.id === s.me.guildId;
    return `<div class="gcard ${mine ? 'mine' : ''}" style="${gradeStyle(g.color)}">
      <div class="gname"><span style="color:${g.color}">◈</span> ${esc(g.name)}</div>
      <div class="gmotto">${esc(g.motto)}</div>
      <div class="gperks">
        <span class="gperk gold">슬롯 ${g.slots}</span>
        <span class="gperk gold">패시브 ×${g.passive.toFixed(2)}</span>
        <span class="gperk">배당 ${(g.dividend * 100).toFixed(0)}%</span>
        <span class="gperk">멤버 ${g.memberCount}</span>
      </div>
      <div class="gfoot">
        <span class="gmembers">명성 ${num(g.minRep)} 필요 ${can ? '· 충족' : `· ${num(g.minRep - s.me.reputation)} 부족`}</span>
        ${mine ? '<span class="mini-btn">가입됨</span>'
          : `<button class="mini-btn ${can ? 'gold' : ''}" data-act="joinGuild" data-id="${g.id}" ${can ? '' : 'disabled'}>${can ? '가입' : '명성 부족'}</button>`}
      </div>
    </div>`;
  }).join('');

  const blocks = s.blockOffers || [];
  $('#block-offers').innerHTML = blocks.length ? blocks.map((b) => `
    <div class="block-card">
      <div class="bmain">
        <div class="bt">${b.kind === 'material' ? `${b.name} ${num(b.qty)}개` : `${b.name}${b.item ? ` ${b.item.quality}% +${b.item.enh}` : ''}`}</div>
        <div class="bs">${esc(b.guildName)} 전용 · ${b.kind === 'material' ? `단가 ${priceFmt(b.unitPrice)}G` : '고급 완제품'} ${b.available ? '' : '· 가입 필요'}</div>
      </div>
      <div style="text-align:right">
        <div class="bprice">${compact(b.price)} G</div>
        <button class="mini-btn ${b.available ? 'gold' : ''}" data-act="buyBlock" data-id="${b.id}" ${b.available ? '' : 'disabled'}>${b.available ? '체결' : '잠김'}</button>
      </div>
    </div>`).join('') : '<div class="empty">블록딜 재고를 준비 중입니다</div>';

  $('#rankings').innerHTML = (s.rankings || []).map((r) => {
    const disp = s.dispositions[r.disposition];
    return `<div class="rank-row ${r.id === s.me.id ? 'me' : ''}">
      <span class="rk">${r.rank}</span>
      <span class="rn">
        <span class="kind-${r.kind}">${r.kind === 'ai' ? 'AI' : '나'}</span>
        ${esc(r.name)}
        ${disp ? `<span class="disp" style="background:${disp.color}">${disp.short}</span>` : ''}
      </span>
      <span class="rg">${compact(r.gold)} G</span>
      <span class="rr">명성 ${compact(r.reputation)}</span>
    </div>`;
  }).join('');

  const disps = s.dispositions || {};
  $('#ai-legend').innerHTML = Object.entries(disps).map(([key, d]) => `
    <div class="legend-row">
      <span class="disp" style="background:${d.color}">${d.short}</span>
      <b>${esc(d.name)}</b>
      <span>${esc(d.desc)}</span>
    </div>`).join('');

  $('#ai-log').innerHTML = (s.aiLog || []).slice(0, 24).map((l) => `
    <div class="feed-row"><span class="t">${timeAgo(l.t)}</span><span>${esc(l.text)}</span></div>`).join('');

  const e = s.economy;
  $('#world-stats').innerHTML = `
    <div class="ws"><div class="k">참가자</div><div class="v">${e.players}명 <span style="font-size:9px;color:var(--dim)">(사람 ${e.humans})</span></div></div>
    <div class="ws"><div class="k">총 체결</div><div class="v">${num(e.stats.exchangeTrades + e.stats.itemTrades)}건</div></div>
    <div class="ws"><div class="k">수수료 풀</div><div class="v">${compact(e.feePool)} G</div></div>
    <div class="ws"><div class="k">오픈마켓 매물</div><div class="v">${num(e.listings)}</div></div>
    <div class="ws"><div class="k">미체결 주문</div><div class="v">${num(e.openOrders)}</div></div>
    <div class="ws"><div class="k">제작 누계</div><div class="v">${num(e.stats.crafts)}</div></div>`;
}

// ── 이벤트 ──────────────────────────────────────────────────
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act], [data-symbol], [data-tab], [data-mfilter], [data-side], [data-type], [data-pct], [data-craft]');
  if (!t) return;

  if (t.dataset.tab) return switchTab(t.dataset.tab);
  if (t.dataset.symbol) {
    state.symbol = t.dataset.symbol;
    $('#order-price').value = '';
    $('#order-qty').value = '';
    return renderExchange(state.data);
  }
  if (t.dataset.mfilter) {
    state.marketType = t.dataset.mfilter;
    state.marketRows = null;
    loadMarket(0);
    return renderMarket(state.data);
  }
  if (t.dataset.side) {
    state.side = t.dataset.side;
    $$('#side-seg button').forEach((b) => b.classList.toggle('on', b.dataset.side === state.side));
    return updateOrderForm(state.data.market.find((x) => x.key === state.symbol), state.data);
  }
  if (t.dataset.type) {
    state.type = t.dataset.type;
    $$('#type-seg button').forEach((b) => b.classList.toggle('on', b.dataset.type === state.type));
    return updateOrderForm(state.data.market.find((x) => x.key === state.symbol), state.data);
  }
  if (t.dataset.pct) return fillQuickQty(Number(t.dataset.pct));

  const act = t.dataset.act;
  if (t.dataset.craft) return sendAction('craft', { type: t.dataset.craft });
  if (!act) return;
  if (act === 'cancelOrder') return sendAction('cancelOrder', { orderId: t.dataset.id });
  if (act === 'buyListing') return sendAction('buyListing', { listingId: t.dataset.id });
  if (act === 'cancelListing') return sendAction('cancelListing', { listingId: t.dataset.id });
  if (act === 'equip') return sendAction('equip', { uid: t.dataset.uid });
  if (act === 'unequip') return sendAction('unequip', { uid: t.dataset.uid });
  if (act === 'craft') return sendAction('craft', { type: t.dataset.type });
  if (act === 'enhance') return sendAction('enhance', { uid: t.dataset.uid });
  if (act === 'upgrade') return sendAction('upgrade', { uid: t.dataset.uid });
  if (act === 'joinGuild') return sendAction('joinGuild', { guildId: t.dataset.id });
  if (act === 'leaveGuild') return sendAction('leaveGuild');
  if (act === 'buyBlock') return sendAction('buyBlock', { offerId: t.dataset.id });
  if (act === 'sellItem') return openSellModal(t.dataset.uid);
});

$('#order-submit').addEventListener('click', submitOrder);
$('#order-qty').addEventListener('input', () => updateOrderForm(state.data.market.find((x) => x.key === state.symbol), state.data));
$('#order-price').addEventListener('input', () => updateOrderForm(state.data.market.find((x) => x.key === state.symbol), state.data));
$('#market-sort').addEventListener('change', (e) => { state.sort = e.target.value; state.marketRows = null; loadMarket(0); });

// ── 판매 모달 ───────────────────────────────────────────────
function openSellModal(uid) {
  const s = state.data;
  const item = [...(s.me.items || []), ...(s.me.equipped || [])].find((i) => i.uid === uid);
  if (!item) return;
  state.modal = { type: 'sell', uid };
  $('#modal-title').textContent = `${item.typeName} 판매 등록`;
  $('#modal-body').innerHTML = `
    <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px">
      <span style="font-size:22px">${item.icon}</span>
      <div><b style="color:${item.gradeColor}">${item.grade} ${item.quality}% +${item.enh}</b>
      <div style="font-size:10px;color:var(--dim)">${esc(item.passive.name)} · 적정가 ${priceFmt(item.value)}G</div></div>
    </div>
    <div>희망 판매가 (G)</div>
    <input id="sell-price" inputmode="numeric" value="${Math.round(item.value)}" />
    <div style="font-size:10px;color:var(--dim);margin-top:6px">등록 즉시 서버에 잠기며, 판매 전까지 패시브 효과가 사라집니다. 수수료 3%.</div>`;
  $('#modal').classList.remove('hidden');
  setTimeout(() => { const el = $('#sell-price'); if (el) el.select(); }, 60);
}

$('#market-more').addEventListener('click', () => loadClaimMore());

function loadClaimMore() { loadMarket(state.marketPage + 1); }

$('#modal-cancel').addEventListener('click', () => { state.modal = null; $('#modal').classList.add('hidden'); });
$('#modal-ok').addEventListener('click', () => {
  if (!state.modal) return;
  if (state.modal.type === 'sell') {
    const price = Math.floor(Number($('#sell-price').value));
    if (!price || price <= 0) return toast('가격을 입력해 주세요', true);
    sendAction('list', { uid: state.modal.uid, price });
  }
  state.modal = null;
  $('#modal').classList.add('hidden');
});
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') { state.modal = null; $('#modal').classList.add('hidden'); } });

// 이름 설정(선택) — 저장된 이름이 없으면 기본 '모험가'
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { state.modal = null; $('#modal').classList.add('hidden'); } });

// ── 시작 ────────────────────────────────────────────────────
document.addEventListener('visibilitychange', () => {
  if (state.ws && state.ws.readyState === 1) {
    state.ws.send(JSON.stringify({ type: 'visibility', hidden: document.hidden }));
  }
});

// 첫 방문 가이드
if (localStorage.getItem('aurelia_onboard') === 'done') $('#onboard').classList.add('hidden');
$('#onboard-close').addEventListener('click', () => {
  $('#onboard').classList.add('hidden');
  localStorage.setItem('aurelia_onboard', 'done');
});

connect();
setInterval(() => { if (state.connected && state.data) renderHeader(); }, 5000);
setInterval(() => { if (state.tab === 'market' && !document.hidden) loadMarket(0); }, 6000);
// NEW 배지 만료 · 입고 트래커 갱신
setInterval(() => {
  let changed = false;
  for (const [k, v] of Object.entries(state.newMats)) {
    if (Date.now() - v.t > NEW_MS) { delete state.newMats[k]; changed = true; }
  }
  for (const [k, v] of Object.entries(state.newItems)) {
    if (Date.now() - v > NEW_MS) { delete state.newItems[k]; changed = true; }
  }
  if (changed) renderActive();
  if (state.data) renderTracker();
}, 4000);
