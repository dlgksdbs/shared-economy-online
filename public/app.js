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
  tier: 0,            // 거래소 티어 필터 (0 = 전체)
  assetTier: 0,       // 내 자산 재료 티어 필터
  craftGroup: 'all',  // 제작 카테고리
  symQuery: '',
  modal: null,
  lastPrices: {},
  connected: false,
  toastTimer: null,
  renderTimer: null,
  marketRows: null,
  marketTotal: 0,
  marketPage: 0,
  bookView: 'book',   // 호가 / 최근 체결 세그먼트
  sheetOpen: false,   // 종목 선택 바텀시트
  trkOpen: false,     // 입고 트래커 상세 펼침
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
      if (r.ok) {
        toast(resultMessage(msg.action, r));
        if (msg.action === 'craft') openCraftResult(r.item);
        else if (msg.action === 'enhance') openEnhanceResult(r);
        else if (msg.action === 'upgrade') openUpgradeResult(r);
      } else toast(r.error || '처리할 수 없습니다', true);
      if (!r.ok && /이미 살아|이미 판매|찾을 수 없/.test(r.error || '') && ['buyListing', 'cancelListing', 'buyBlock'].includes(msg.action)) {
        // 다른 유저가 먼저 가져간 매물 → 목록·상태 즉시 새로고침
        loadMarket(0);
      }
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

// 입고 트래커: 대기 중일 때만 한 줄 컴팩트 바. 탭하면 상세(카드·취소) 펼침.
function renderTracker() {
  const el = $('#inbound-tracker');
  if (!el) return;
  const me = state.data && state.data.me;
  // 내 자산 탭에서는 '입고 현황' 카드가 같은 내용을 보여준다
  if (!me || state.tab === 'assets') {
    el.classList.add('hidden');
    el.innerHTML = '';
    return;
  }
  const pending = (me.pending || []).filter((p) => p.remaining > 0);
  const done = (me.inbound || [])
    .filter((e) => e.kind !== 'fill' && Date.now() - e.t < 45000)
    .slice(-2).reverse();
  if (!pending.length && !done.length) {
    el.classList.add('hidden');
    el.innerHTML = '';
    return;
  }
  el.className = 'tracker' + (pending.length ? '' : ' done-only');
  if (!pending.length) {
    const last = done[0];
    el.innerHTML = `<div class="trk-line static"><span>${esc(inboundLine(last))}${done.length > 1 ? ` 외 ${done.length - 1}건` : ''}</span><span class="t">${timeAgo(last.t)}</span></div>`;
    return;
  }
  const filled = pending.reduce((a, p) => a + p.filled, 0);
  const total = pending.reduce((a, p) => a + p.orderQty, 0);
  const waiting = pending.reduce((a, p) => a + p.remaining, 0);
  const pctv = total ? Math.min(100, (filled / total) * 100) : 0;
  el.innerHTML = `
    <button class="trk-line" data-trk-toggle aria-expanded="${state.trkOpen ? 'true' : 'false'}">
      <span class="trk-title">⏳ 인벤 입고 대기 중</span>
      <span class="trk-nums"><b>${compact(filled)}</b> / ${compact(total)}개 체결 · <span class="ib-wait">${compact(waiting)}개 대기</span></span>
      <span class="trk-caret">${state.trkOpen ? '▴' : '▾'}</span>
    </button>
    <div class="ib-bar"><i style="width:${pctv.toFixed(1)}%"></i></div>
    <div class="trk-body${state.trkOpen ? '' : ' hidden'}">${pending.map(pendingCard).join('')}</div>`;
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
  closeSymbolSheet();
  $$('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === 'panel-' + tab));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (tab === 'assets') { state.freshCount = 0; renderAssetBadge(); }
  if (tab === 'market') loadMarket(0);
  renderTracker();
  renderActive();
}

// ── 거래소 ───────────────────────────────────────────────────
const TIERS = [0, 1, 2, 3, 4, 5];

function tierChipHtml(cur, attr) {
  return TIERS.map((t) => `<button class="chip ${cur === t ? 'on' : ''}" data-${attr}="${t}">${t ? 'T' + t : '전체'}</button>`).join('');
}

function visibleSymbols(s) {
  const q = state.symQuery.trim().toLowerCase();
  return s.market.filter((m) => {
    if (state.tier && m.tier !== state.tier) return false;
    if (q && !(m.name + ' ' + m.key).toLowerCase().includes(q)) return false;
    return true;
  });
}

function renderExchange(s) {
  const m = s.market.find((x) => x.key === state.symbol) || s.market[0];
  if (!m) return;
  state.symbol = m.key;

  // 종목 선택 바 (탭하면 바텀시트)
  $('#sb-ico').textContent = m.icon;
  $('#sym-name').textContent = m.name;
  $('#sym-price').innerHTML = `${priceFmt(m.last)}<small> G</small>`;
  const barChg = $('#sym-change');
  barChg.textContent = pct(m.changePct);
  barChg.className = 'sb-chg chg ' + chgClass(m.changePct);

  const pulse = m.pulse;
  $('#sym-sub').innerHTML = `T${m.tier} · 기초 재료${pulse ? ` · <span class="${pulse.dir > 0 ? 'up' : 'down'}">${pulse.dir > 0 ? '🔥 수요 급증' : '🧊 투매세'}</span>` : ''}`;
  $('#sym-volume').textContent = `24h 거래량 ${compact(m.volume24)}`;
  const pctLeft = m.total ? (m.supply / m.total) * 100 : 0;
  $('#sym-supply').textContent = `세계 잔여 ${compact(m.supply)} (${pctLeft.toFixed(1)}%)`;

  if (state.sheetOpen) renderSymbolSheet(s);

  drawChart(m);
  renderBook(m);
  renderBookView();
  renderMyOrders(s);
  renderTradeFeed(s);
  updateOrderForm(m, s);
}

// 종목 선택 바텀시트 내용 — 티어 + 검색 + 32종 목록
function renderSymbolSheet(s) {
  const tf = $('#tier-filters');
  if (tf) tf.innerHTML = tierChipHtml(state.tier, 'tier');
  const list = visibleSymbols(s);
  $('#symbol-chips').innerHTML = list.length ? list.map((x) => `
    <button class="sym-item ${x.key === state.symbol ? 'on' : ''}" data-symbol="${x.key}">
      <span class="si-ico">${x.icon}</span>
      <span class="si-main"><span class="si-name">${esc(x.name)}</span><span class="si-sub">T${x.tier}</span></span>
      <span class="si-right"><b>${priceFmt(x.last)}</b><span class="chg ${chgClass(x.changePct)}">${pct(x.changePct)}</span></span>
    </button>`).join('') : '<div class="sym-empty">해당 티어·검색어에 맞는 재료가 없습니다</div>';
}

function openSymbolSheet() {
  state.sheetOpen = true;
  $('#sym-sheet').classList.remove('hidden');
  if (state.data) renderSymbolSheet(state.data);
}

function closeSymbolSheet() {
  state.sheetOpen = false;
  $('#sym-sheet').classList.add('hidden');
}

function renderBook(m) {
  const maxQty = Math.max(1, ...m.asks.map((a) => a.qty), ...m.bids.map((b) => b.qty));
  const asks = m.asks.slice(0, 6).reverse();
  $('#asks').innerHTML = asks.length ? asks.map((a) => `
    <div class="book-row ask" data-price="${a.price}" data-book="ask"><span class="depth" style="width:${(a.qty / maxQty) * 100}%"></span>
      <span class="bp">${priceFmt(a.price)}</span><span class="bq">${compact(a.qty)}</span></div>`).join('')
    : '<div class="book-empty">매도 호가 없음</div>';
  $('#bids').innerHTML = m.bids.length ? m.bids.slice(0, 6).map((b) => `
    <div class="book-row bid" data-price="${b.price}" data-book="bid"><span class="depth bid" style="width:${(b.qty / maxQty) * 100}%"></span>
      <span class="bq">${compact(b.qty)}</span><span class="bp">${priceFmt(b.price)}</span></div>`).join('')
    : '<div class="book-empty">매수 호가 없음</div>';
  const spread = (m.bestAsk && m.bestBid) ? m.bestAsk - m.bestBid : null;
  $('#book-spread').textContent = spread != null
    ? `스프레드 ${priceFmt(spread)}G (${((spread / m.bestAsk) * 100).toFixed(2)}%)`
    : '호가 대기';
}

function renderBookView() {
  const book = state.bookView === 'book';
  $('#book-view').classList.toggle('hidden', !book);
  $('#trades-view').classList.toggle('hidden', book);
  $$('#book-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.bk === state.bookView));
  $('#book-spread').style.visibility = book ? '' : 'hidden';
}

let chartPts = [];
let chartGeom = null;
let chartHover = null;
let chartPinned = false;
function drawChart(m) {
  const cv = $('#chart');
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth || 340;
  const h = 112;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const pts = (m.history || []).slice(-120);
  chartPts = pts;
  chartGeom = null;
  if (pts.length < 2) return;
  const xs = pts.map((p) => p.p);
  const hi = Math.max(...xs), lo = Math.min(...xs);
  let min = lo, max = hi;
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

  chartGeom = { pts, X, Y, w, h, min: lo, max: hi };

  // 고가/저가 기준선
  ctx.setLineDash([3, 4]);
  ctx.lineWidth = 1;
  for (const [v, label] of [[hi, '고 ' + priceFmt(hi)], [lo, '저 ' + priceFmt(lo)]]) {
    const y = Y(v);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }
  ctx.setLineDash([]);

  // 터치/호버 십자선 + 시세 툴팁
  if (chartHover != null && chartGeom) {
    const i = Math.max(0, Math.min(pts.length - 1, chartHover));
    const px = X(i), py = Y(pts[i].p);
    ctx.strokeStyle = 'rgba(240,201,107,0.85)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(px, 6); ctx.lineTo(px, h - 6); ctx.stroke();
    ctx.beginPath(); ctx.arc(px, py, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#f0c96b'; ctx.fill();
    const label = `${priceFmt(pts[i].p)}G`;
    ctx.font = '800 11px -apple-system, sans-serif';
    const tw = ctx.measureText(label).width + 12;
    const bx = Math.min(Math.max(2, px - tw / 2), w - tw - 2);
    const by = Math.max(2, py - 24);
    ctx.fillStyle = '#0b0f16';
    ctx.strokeStyle = 'rgba(240,201,107,0.85)';
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(bx, by, tw, 19, 5) : ctx.rect(bx, by, tw, 19);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffe7ae';
    ctx.fillText(label, bx + 6, by + 13);
  }

  const ext = $('#chart-extremes');
  if (ext) ext.innerHTML = `<span class="up">고 ${priceFmt(hi)}</span> · <span class="down">저 ${priceFmt(lo)}</span> · 변동 <b class="${chgClass(m.changePct)}">${pct(m.changePct)}</b>`;
  $('#chart-range').textContent = `${priceFmt(min + pad)} ~ ${priceFmt(max - pad)} G`;
}

function renderMyOrders(s) {
  const list = s.me.orders || [];
  const pending = s.me.pending || [];
  const cardEl = $('#my-orders-card');
  if (cardEl) cardEl.classList.toggle('hidden', !list.length);
  const hint = $('#pending-hint');
  if (hint) {
    hint.textContent = pending.length ? `⏳ 입고 대기 ${pending.length}건` : '';
    hint.classList.toggle('wait', pending.length > 0);
  }
  if (!list.length) { $('#my-orders').innerHTML = ''; return; }
  $('#my-orders').innerHTML = list.slice(0, 6).map((o) => {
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
  }).join('');
}

function renderTradeFeed(s) {
  const rows = (s.trades || []).slice(0, 16);
  $('#trade-feed').innerHTML = rows.length ? `
    <div class="feed-head"><span>시간</span><span>종목</span><span style="text-align:right">체결가</span><span style="text-align:right">수량</span></div>
    ${rows.map((t) => `
    <div class="feed-row trade-row">
      <span class="t">${timeAgo(t.t)}</span>
      <span class="sym">${esc(t.symbolName)}</span>
      <span class="tp ${t.side === 'sell' ? 'down' : 'up'}">${priceFmt(t.price)}G</span>
      <span class="amt">× ${compact(t.qty)}</span>
    </div>`).join('')}` : '<div class="empty">첫 거래를 기다리는 중</div>';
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
  const hint = $('#quick-hint');
  if (hint) {
    if (state.side === 'buy') {
      const maxBuy = Math.floor(s.me.gold / Math.max(1, price || m.last));
      hint.textContent = `보유 ${compact(s.me.gold)}G로 최대 ${compact(maxBuy)}개`;
    } else {
      hint.textContent = `보유 ${compact(s.me.inv[m.key] || 0)}개`;
    }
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

function syncSegs() {
  $$('#side-seg button').forEach((b) => b.classList.toggle('on', b.dataset.side === state.side));
  $$('#type-seg button').forEach((b) => b.classList.toggle('on', b.dataset.type === state.type));
}

// 호가창 행을 터치하면 그 가격으로 지정가 입력 (매도호가 → 매수, 매수호가 → 매도)
function pickBookPrice(price, book) {
  const s = state.data;
  if (!s || !price) return;
  state.type = 'limit';
  state.side = book === 'ask' ? 'buy' : 'sell';
  syncSegs();
  $('#order-price').value = String(price);
  updateOrderForm(s.market.find((x) => x.key === state.symbol), s);
  const card = document.querySelector('.order-card');
  if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  toast(`${book === 'ask' ? '매수' : '매도'} 지정가 ${priceFmt(price)}G 입력`, false, 'ok');
}

function chartPointerIndex(e) {
  const cv = $('#chart');
  const g = chartGeom;
  if (!cv || !g) return null;
  const rect = cv.getBoundingClientRect();
  const x = (e.clientX - rect.left) * (g.w / Math.max(1, rect.width));
  const i = Math.round(((x - 4) / Math.max(1, g.w - 8)) * (g.pts.length - 1));
  return Math.max(0, Math.min(g.pts.length - 1, i));
}

function redrawChart() {
  const m = state.data && state.data.market.find((x) => x.key === state.symbol);
  if (m) drawChart(m);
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
// 완제품 22종을 한 눈에 묶는 카테고리 (모바일에서 가로 스크롤 없이 줄바꿈)
const TYPE_GROUPS = [
  { key: 'all', label: '전체', types: null },
  { key: 'ring', label: '반지·귀걸이', types: ['ring', 'earring'] },
  { key: 'neck', label: '목걸이·부적', types: ['necklace', 'amulet', 'charm'] },
  { key: 'arm', label: '팔찌·발찌·인장', types: ['bracelet', 'anklet', 'seal'] },
  { key: 'face', label: '브로치·가면', types: ['brooch', 'mask'] },
  { key: 'royal', label: '왕관·성배·모래시계', types: ['crown', 'goblet', 'hourglass'] },
  { key: 'relic', label: '유물·석판·등불', types: ['relic', 'rune_tablet', 'lantern', 'obelisk'] },
  { key: 'myth', label: '신화·최상급', types: ['compass', 'undying_heart', 'celestial_scepter', 'seraph_wings', 'world_seed'] },
];
function groupOf(key) { return TYPE_GROUPS.find((g) => g.key === key) || TYPE_GROUPS[0]; }
function marketTypesFor(key) { return groupOf(key).types; }
function groupChips(cur, attr) {
  return TYPE_GROUPS.map((g) => `<button class="chip ${cur === g.key ? 'on' : ''}" data-${attr}="${g.key}">${g.label}</button>`).join('');
}

async function loadMarket(page = 0) {
  try {
    const types = marketTypesFor(state.marketType);
    const qs = new URLSearchParams({
      token, type: types ? types.join(',') : 'all', sort: state.sort, page: String(page),
    });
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
  const avg = items.length ? Math.round(items.reduce((a, b) => a + b.price, 0) / items.length) : 0;
  const recent = s.itemTrades || [];
  const avgRecent = recent.length ? Math.round(recent.reduce((a, b) => a + b.price, 0) / recent.length) : 0;

  const totalCount = state.marketRows ? state.marketTotal : items.length;
  $('#market-stats').innerHTML = `
    <span><b>${compact(totalCount)}</b>건 등록</span>
    <span><b>${compact(avg)}</b>G 평균</span>
    <span><b>${compact(avgRecent || avg)}</b>G 체결</span>`;

  $('#market-filters').innerHTML = groupChips(state.marketType, 'mfilter');

  const types = marketTypesFor(state.marketType);
  let rows = items.filter((l) => l.item && (!types || types.includes(l.item.type)));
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
        <div class="iname">${esc(def.name)} <span class="grade-badge" style="color:${gr.color}">${gr.name}</span> ${l.item.quality}% <span class="enh">+${l.item.enh}</span> <span class="listing-state">판매중</span></div>
        <div class="isub">${esc(passiveName(s, l.item.passive))} · ${priceFmt(l.price)}G · 등록 ${timeAgo(l.createdAt)}</div>
      </div>
      <div class="item-actions"><button class="mini-btn danger" data-act="cancelListing" data-id="${l.id}">회수</button></div>
    </div>`;
  }).join('') : '<div class="empty">등록한 매물이 없습니다</div>';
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
  const diff = Math.round((ratio - 1) * 100);
  const deal = diff <= -8 ? { cls: 'deal-low', text: `🔥 급매 ${diff}%` }
    : diff >= 8 ? { cls: 'deal-high', text: `💎 고가 +${diff}%` }
      : { cls: 'deal-fair', text: '시세 적정' };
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
      <div class="mmeta">
        <span class="deal-tag ${deal.cls}">${deal.text}</span>
        <span class="value-tag">적정 ${compact(it.value)}G</span>
        <span class="seller">${disp ? `<span class="disp" style="background:${disp.color}">${disp.short}</span>` : ''}${esc(l.seller)}</span>
      </div>
    </div>
    <div class="right">
      <div class="price">${priceFmt(l.price)}<span style="font-size:9px;color:var(--dim)"> G</span></div>
      <button class="buy-btn" data-act="buyListing" data-id="${l.id}" ${mineListing || !afford ? 'disabled' : ''}>${mineListing ? '내 매물' : afford ? '구매' : '골드 부족'}</button>
    </div>
  </div>`;
}

// ── 완제품 시세 드로어 ──────────────────────────────────────
function drawerTrades(type) {
  const rows = (state.data && state.data.itemTrades) || [];
  const types = marketTypesFor(type);
  return rows.filter((t) => !types || types.includes(t.type));
}

function marketDrawerHtml() {
  const type = state.drawerType || 'all';
  const rows = drawerTrades(type);
  const prices = rows.map((r) => r.price);
  const avg = prices.length ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) : 0;
  const hi = prices.length ? Math.max(...prices) : 0;
  const lo = prices.length ? Math.min(...prices) : 0;
  const types = TYPE_GROUPS;
  return `
    <div class="drawer-chips">${types.map((g) => `<button class="chip ${type === g.key ? 'on' : ''}" data-mtype="${g.key}">${g.label}</button>`).join('')}</div>
    <div class="drawer-stats">
      <div><span class="k">평균 체결</span><b>${compact(avg)}G</b></div>
      <div><span class="k">최고</span><b class="up">${compact(hi)}G</b></div>
      <div><span class="k">최저</span><b class="down">${compact(lo)}G</b></div>
      <div><span class="k">체결</span><b>${rows.length}건</b></div>
    </div>
    <canvas id="drawer-chart" class="drawer-chart"></canvas>
    <div class="drawer-list">
      ${rows.length ? rows.slice(0, 14).map((t) => `
        <div class="feed-row"><span class="t">${timeAgo(t.t)}</span><span>${esc(t.typeName)} ${t.quality}%${t.enh ? ' +' + t.enh : ''}</span><span class="amt"><b>${priceFmt(t.price)}G</b></span></div>`).join('')
        : '<div class="empty">해당 종류의 완제품 거래가 아직 없습니다</div>'}
    </div>`;
}

function drawDrawerChart() {
  const cv = $('#drawer-chart');
  if (!cv) return;
  const rows = drawerTrades(state.drawerType || 'all').slice(0, 40).reverse();
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth || 300;
  const h = 96;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (rows.length < 2) {
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.font = '11px sans-serif';
    ctx.fillText('체결 데이터가 2건 이상 필요합니다', 8, h / 2);
    return;
  }
  const ps = rows.map((r) => r.price);
  let lo = Math.min(...ps), hi = Math.max(...ps);
  if (lo === hi) { lo *= 0.98; hi *= 1.02; }
  const X = (i) => 6 + (i / (rows.length - 1)) * (w - 12);
  const Y = (v) => h - 8 - ((v - lo) / (hi - lo)) * (h - 16);
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  for (let i = 0; i < 3; i++) { const y = 8 + ((h - 16) / 3) * i; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  ctx.beginPath();
  ctx.moveTo(X(0), h);
  rows.forEach((r, i) => ctx.lineTo(X(i), Y(r.price)));
  ctx.lineTo(X(rows.length - 1), h);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(240,201,107,0.22)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad; ctx.fill();
  ctx.beginPath();
  rows.forEach((r, i) => { if (i === 0) ctx.moveTo(X(i), Y(r.price)); else ctx.lineTo(X(i), Y(r.price)); });
  ctx.strokeStyle = '#f0c96b'; ctx.lineWidth = 1.6; ctx.stroke();
}

function openMarketDrawer(type) {
  state.drawerType = type || 'all';
  openModal({ title: '완제품 시세 · 실거래', html: marketDrawerHtml(), okText: '닫기', hideCancel: true });
  requestAnimationFrame(drawDrawerChart);
}

// ── 제작・강화 ───────────────────────────────────────────────
function renderCraft(s) {
  $('#craft-filters').innerHTML = groupChips(state.craftGroup, 'cgroup');
  const allRecipes = Object.entries(s.recipes || {}).sort((a, b) => a[1].base - b[1].base);
  const types = marketTypesFor(state.craftGroup);
  const recipes = allRecipes.filter(([key]) => !types || types.includes(key));
  const cnt = $('#recipe-count');
  if (cnt) cnt.textContent = `${recipes.length} / ${allRecipes.length}종`;
  $('#recipes').innerHTML = recipes.map(([key, r]) => {
    const mats = r.recipe.map((m) => {
      const have = s.me.inv[m.key] || 0;
      return `<span class="mat-chip ${have >= m.qty ? 'ok' : 'lack'}">${m.icon} ${m.name} ${num(have)}/${num(m.qty)}</span>`;
    }).join('');
    const can = r.recipe.every((m) => (s.me.inv[m.key] || 0) >= m.qty);
    return `<div class="recipe${can ? ' can' : ''}">
      <div class="recipe-top">
        <span class="ico">${r.icon}</span>
        <span class="rname">${r.name}${r.tier ? `<span class="rtier">T${r.tier}</span>` : ''}</span>
        <span class="rval">${compact(r.base)}G</span>
        <button class="mini-btn ${can ? 'buy' : ''}" data-craft="${key}" ${can ? '' : 'disabled'}>제작</button>
      </div>
      <div class="mats">${mats}</div>
    </div>`;
  }).join('');

  const items = [...(s.me.equipped || []), ...(s.me.items || []).filter((i) => !i.listed)]
    .sort((a, b) => b.value - a.value);
  $('#craft-items').innerHTML = items.length ? items.map((it) => itemRow(it, s, true)).join('')
    : '<div class="empty">장신구가 없습니다. 거래소에서 재료를 사서 제작해 보세요</div>';
  const qhint = $('#ticket-hint');
  if (qhint) qhint.textContent = `상향권 ${compact(s.me.inv.quality_ticket || 0)} · 강화석 ${compact(s.me.inv.enhance_stone || 0)}`;

  $('#supply-list').innerHTML = (s.economy.supply || []).map((x) => {
    const pctLeft = x.total ? (x.remaining / x.total) * 100 : 0;
    return `<div class="supply-row">
      <div class="top"><span><b>${esc(x.name)}</b></span>
        <span>잔여 ${compact(x.remaining)} / ${compact(x.total)} · <span class="consumed">소모 ${compact(x.consumed)}</span></span></div>
      <div class="supply-bar"><i style="width:${pctLeft}%"></i></div>
    </div>`;
  }).join('');
}

function itemCalc(s, it, enh, quality) {
  const def = itemMeta(s, it.type) || {};
  const rar = def.rarity || 1;
  const e = enh == null ? it.enh : enh;
  const q = quality == null ? it.quality : quality;
  const base = (q / 100) * 12.5 + e * 2.2;
  const pk = it.passive && it.passive.key;
  let mul = 1;
  if (pk === 'income') mul += 0.9 + q / 90 + e * 0.05;
  if (pk === 'harvest') mul += 0.10 + q / 700;
  const income = Math.round(base * mul * rar * 100) / 100;
  let rep = (q * 0.6 + e * 12) * rar;
  if (pk === 'reputation') rep += q * 0.35 + e * 9;
  return { income, rep: Math.round(rep) };
}

function enhanceCostOf(s, it) {
  const def = itemMeta(s, it.type) || {};
  return {
    gold: Math.max(40, Math.round((def.base || 0) * 0.045 * Math.pow(it.enh + 1, 1.52))),
    stones: 1 + Math.floor(it.enh / 4),
  };
}

function itemRow(it, s, showCraft) {
  const isEquipped = it.equipped;
  const canEquip = !isEquipped && s.me.equipped.length < s.me.slots;
  const fresh = isFresh(state.newItems, it.uid);
  const cost = enhanceCostOf(s, it);
  const now = itemCalc(s, it);
  const nxt = itemCalc(s, it, it.enh + 1);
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
      ${showCraft ? `<div class="enh-next">다음 +${it.enh + 1} <b>${compact(cost.gold)}G</b> · 강화석 ${cost.stones}개 · 명성 +${now.rep}→+${nxt.rep} · 초당 ${now.income}→${nxt.income}</div>` : ''}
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
      <div class="ig"><div class="k">기본</div><div class="v">${base * mul} /s</div></div>
      <div class="ig"><div class="k">착용 ${s.me.equipped.length}개</div><div class="v up">+${(equippedInc * mul).toFixed(1)}</div></div>
      <div class="ig"><div class="k">보유 10%</div><div class="v up">+${(heldInc * mul).toFixed(1)}</div></div>
      <div class="ig"><div class="k">길드 배율</div><div class="v">×${mul.toFixed(2)}</div></div>
    </div>
    <details class="fold inline"><summary>ℹ️ 수익 계산 방식</summary>
      <div class="fold-note">아이템을 팔면 패시브는 즉시 새 소유자에게 넘어갑니다. 착용 중인 아이템은 판매 등록이 차단됩니다.</div>
    </details>`;

  const slots = [];
  for (let i = 0; i < s.me.slots; i++) {
    const it = s.me.equipped[i];
    slots.push(it ? itemRow(it, s, false) : `<div class="slot-empty" data-slot="${i}">빈 슬롯 ${i + 1} — 터치해서 장착</div>`);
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

  const atf = $('#asset-tier-filters');
  if (atf) atf.innerHTML = tierChipHtml(state.assetTier, 'atier');
  const shown = s.market.filter((m) => !state.assetTier || m.tier === state.assetTier);
  const mc = $('#mat-count');
  if (mc) mc.textContent = `${shown.length} / ${s.market.length}종`;

  $('#materials').innerHTML = shown.map((m) => {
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
      <b>${next ? num(next.minRep - rep) + ' 남음' : 'MAX'}</b></div>`;
}

// ── 내 자산 · 입고 현황 ─────────────────────────────────────
function renderInboundPanel(s) {
  const el = $('#inbound-panel');
  if (!el) return;
  const pending = (s.me.pending || []).filter((p) => p.remaining > 0);
  const recent = (s.me.inbound || []).slice(-4).reverse();
  const rows = recent.map((e) => `<div class="trk-done-row"><span>${esc(inboundLine(e))}</span><span class="t">${timeAgo(e.t)}</span></div>`).join('');
  const cardEl = $('#inbound-card');
  if (cardEl) cardEl.classList.toggle('hidden', !pending.length && !recent.length);
  el.innerHTML = `
    ${pending.length ? `<div class="trk-title">⏳ 인벤 입고 대기 중 ${pending.length}건</div>
      <div class="ib-list">${pending.map(pendingCard).join('')}</div>` : ''}
    ${recent.length ? `<div class="trk-sub" style="margin:${pending.length ? '10px' : '0'} 0 6px">최근 입고</div>
      <div class="trk-done-list">${rows}</div>` : ''}
    ${!pending.length && !recent.length ? '<div class="empty">거래소에서 매수하면 인벤에 들어오는 과정이 여기에 표시됩니다</div>' : ''}`;
}

// ── 길드 ────────────────────────────────────────────────────
function logIcon(text) {
  if (/제작/.test(text)) return '⚒️';
  if (/강화/.test(text)) return '✨';
  if (/구매|매수|사들/.test(text)) return '🛒';
  if (/처분|매도|내놓/.test(text)) return '💸';
  if (/가입|탈퇴/.test(text)) return '🏛️';
  if (/배당/.test(text)) return '💰';
  if (/블록딜/.test(text)) return '📦';
  if (/세계가 열렸/.test(text)) return '🌅';
  return '•';
}

function renderGuild(s) {
  const myGuild = s.guilds.find((g) => g.id === s.me.guildId);
  const timers = s.timers || { dividendIn: 0, blockIn: 0 };
  $('#my-guild').innerHTML = myGuild ? `
    <div class="card">
      <div class="card-title">내 길드 <span class="hint">다음 배당 ${timers.dividendIn}초</span></div>
      <div class="gcard mine" style="${gradeStyle(myGuild.color)}">
        <div class="gname"><span style="color:${myGuild.color}">◈</span> ${esc(myGuild.name)}<span class="gmember-count">멤버 ${myGuild.memberCount}</span></div>
        <div class="gperk-line">배당 ${(myGuild.dividend * 100).toFixed(0)}% · 패시브 ×${myGuild.passive.toFixed(2)} · 슬롯 ${myGuild.slots}</div>
        <div class="gstats">
          <div><span class="k">내 누적 배당</span><b class="gold">${compact(s.me.dividendEarned || 0)}G</b></div>
          <div><span class="k">길드 누적 배당</span><b>${compact(myGuild.dividendsPaid)}G</b></div>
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
    const pctv = Math.min(100, (s.me.reputation / Math.max(1, g.minRep)) * 100);
    return `<div class="gcard ${mine ? 'mine' : ''}" style="${gradeStyle(g.color)}">
      <div class="gname"><span style="color:${g.color}">◈</span> ${esc(g.name)}<span class="gmember-count">멤버 ${g.memberCount}</span></div>
      <div class="gperk-line">슬롯 ${g.slots} · 패시브 ×${g.passive.toFixed(2)} · 배당 ${(g.dividend * 100).toFixed(0)}%</div>
      <div class="rep-mini"><i style="width:${pctv.toFixed(1)}%;background:${g.color}"></i></div>
      <div class="gfoot">
        <span class="gmembers">명성 ${num(s.me.reputation)} / ${num(g.minRep)} ${can ? '· 충족' : `· ${num(g.minRep - s.me.reputation)} 부족`}</span>
        ${mine ? '<span class="mini-btn">가입됨</span>'
          : `<button class="mini-btn ${can ? 'gold' : ''}" data-act="joinGuild" data-id="${g.id}" ${can ? '' : 'disabled'}>${can ? '가입' : '명성 부족'}</button>`}
      </div>
    </div>`;
  }).join('');

  const bt = $('#block-timer');
  if (bt) bt.textContent = `새 재고 ${timers.blockIn}초 후`;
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

  $('#ai-log').innerHTML = (s.aiLog || []).slice(0, 10).map((l) => `
    <div class="feed-row log-row"><span class="t">${timeAgo(l.t)}</span><span class="log-ico">${logIcon(l.text)}</span><span>${esc(l.text)}</span></div>`).join('');

  const e = s.economy;
  $('#world-stats').innerHTML = `
    <div class="ws"><div class="k">참가자</div><div class="v">${e.players}<span class="u">명</span></div></div>
    <div class="ws"><div class="k">총 체결</div><div class="v">${num(e.stats.exchangeTrades + e.stats.itemTrades)}</div></div>
    <div class="ws"><div class="k">수수료 풀</div><div class="v">${compact(e.feePool)}</div></div>
    <div class="ws"><div class="k">오픈마켓</div><div class="v">${num(e.listings)}</div></div>
    <div class="ws"><div class="k">미체결</div><div class="v">${num(e.openOrders)}</div></div>
    <div class="ws"><div class="k">제작 누계</div><div class="v">${num(e.stats.crafts)}</div></div>`;
}

// ── 이벤트 ──────────────────────────────────────────────────
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-sheet-close]')) return closeSymbolSheet();
  const t = e.target.closest('[data-act], [data-symbol], [data-tab], [data-mfilter], [data-side], [data-type], [data-pct], [data-craft], [data-price], [data-slot], [data-mtype], [data-tier], [data-atier], [data-cgroup], [data-bk], [data-trk-toggle]');
  if (!t) return;

  if (t.dataset.trkToggle != null) {
    state.trkOpen = !state.trkOpen;
    return renderTracker();
  }
  if (t.dataset.bk) {
    state.bookView = t.dataset.bk;
    return renderBookView();
  }
  if (t.dataset.tab) return switchTab(t.dataset.tab);
  if (t.dataset.price) return pickBookPrice(Number(t.dataset.price), t.dataset.book);
  if (t.dataset.slot != null) return openEquipPicker(Number(t.dataset.slot));
  if (t.dataset.tier != null && t.dataset.tier !== '') {
    state.tier = Number(t.dataset.tier);
    return renderSymbolSheet(state.data);
  }
  if (t.dataset.atier != null && t.dataset.atier !== '') {
    state.assetTier = Number(t.dataset.atier);
    return renderAssets(state.data);
  }
  if (t.dataset.cgroup) {
    state.craftGroup = t.dataset.cgroup;
    return renderCraft(state.data);
  }
  if (t.dataset.mtype) {
    state.drawerType = t.dataset.mtype;
    $('#modal-body').innerHTML = marketDrawerHtml();
    requestAnimationFrame(drawDrawerChart);
    return;
  }
  if (t.dataset.symbol) {
    state.symbol = t.dataset.symbol;
    $('#order-price').value = '';
    $('#order-qty').value = '';
    closeSymbolSheet();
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
  if (act === 'equip') { closeModal(); return sendAction('equip', { uid: t.dataset.uid }); }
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
$('#sym-search').addEventListener('input', (e) => { state.symQuery = e.target.value || ''; renderSymbolSheet(state.data); });
$('#symbol-bar').addEventListener('click', openSymbolSheet);

// 차트 터치/호버 → 십자선 + 시세 툴팁 (터치로 고정, 다른 곳을 누르면 해제)
const chartEl = $('#chart');
const hoverChart = (e) => {
  const i = chartPointerIndex(e);
  if (i == null) return;
  chartHover = i;
  redrawChart();
};
chartEl.addEventListener('pointerdown', hoverChart);
chartEl.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse' || e.pressure > 0) { chartPinned = false; hoverChart(e); }
});
chartEl.addEventListener('pointerup', (e) => { hoverChart(e); chartPinned = true; });
chartEl.addEventListener('pointerleave', () => { if (!chartPinned) { chartHover = null; redrawChart(); } });
document.addEventListener('pointerdown', (e) => {
  if (chartPinned && !e.target.closest('#chart')) { chartPinned = false; chartHover = null; redrawChart(); }
}, true);
$('#open-price-drawer').addEventListener('click', () => openMarketDrawer('all'));

// ── 모달 ────────────────────────────────────────────────────
function openModal({ title, html, okText = '확인', cancelText = '취소', onOk = null, hideCancel = false }) {
  state.modal = { onOk };
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = html;
  $('#modal-ok').textContent = okText;
  $('#modal-cancel').textContent = cancelText;
  $('#modal-cancel').classList.toggle('hidden', hideCancel);
  $('#modal').classList.remove('hidden');
}

function closeModal() {
  state.modal = null;
  $('#modal').classList.add('hidden');
}

function openSellModal(uid) {
  const s = state.data;
  const item = [...(s.me.items || []), ...(s.me.equipped || [])].find((i) => i.uid === uid);
  if (!item) return;
  openModal({
    title: `${item.typeName} 판매 등록`,
    html: `
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px">
        <span style="font-size:22px">${item.icon}</span>
        <div><b style="color:${item.gradeColor}">${item.grade} ${item.quality}% +${item.enh}</b>
        <div style="font-size:10px;color:var(--dim)">${esc(item.passive.name)} · 적정가 ${priceFmt(item.value)}G</div></div>
      </div>
      <div>희망 판매가 (G)</div>
      <input id="sell-price" inputmode="numeric" value="${Math.round(item.value)}" />
      <div style="font-size:10px;color:var(--dim);margin-top:6px">등록 즉시 서버에 잠기며, 판매 전까지 패시브 효과가 사라집니다. 수수료 3%.</div>`,
    okText: '등록',
    onOk: () => {
      const price = Math.floor(Number($('#sell-price').value));
      if (!price || price <= 0) { toast('가격을 입력해 주세요', true); return false; }
      sendAction('list', { uid, price });
    },
  });
  setTimeout(() => { const el = $('#sell-price'); if (el) el.select(); }, 60);
}

function openEquipPicker(slotIndex) {
  const s = state.data;
  const cands = (s.me.items || []).filter((i) => !i.equipped && !i.listed).sort((a, b) => b.value - a.value);
  const html = cands.length ? `<div class="pick-list">${cands.slice(0, 12).map((it) => `
    <div class="item-row" style="${gradeStyle(it.gradeColor)}">
      <div class="ico">${it.icon}</div>
      <div class="imain"><div class="iname">${esc(it.typeName)} <span class="grade-badge" style="color:${it.gradeColor}">${it.grade}</span> ${it.quality}% <span class="enh">+${it.enh}</span></div>
      <div class="isub">${esc(it.passive.label)} · 명성 +${it.reputation} · ${compact(it.value)}G</div></div>
      <button class="mini-btn buy" data-act="equip" data-uid="${it.uid}">장착</button>
    </div>`).join('')}</div>` : '<div class="empty">장착할 장신구를 보유하고 있지 않습니다. 오픈마켓에서 구매하거나 제작하세요</div>';
  openModal({ title: `빈 슬롯 ${slotIndex + 1} — 장착할 장신구`, html, okText: '닫기', hideCancel: true });
}

function openCraftResult(it) {
  if (!it) return;
  const s = state.data;
  openModal({
    title: '제작 완료',
    html: `<div class="result-card" style="${gradeStyle(it.gradeColor)}">
      <div class="rc-ico">${it.icon}</div>
      <div class="rc-name">${esc(it.typeName)} <span class="grade-badge" style="color:${it.gradeColor}">${it.grade}</span></div>
      <div class="qbar big" style="${gradeStyle(it.gradeColor)}"><i style="width:${it.quality}%"></i></div>
      <div class="rc-quality" style="color:${it.gradeColor}">품질 ${it.quality}%</div>
      <div class="rc-rows">
        <div><span>패시브</span><b>${esc(it.passive.name)}</b></div>
        <div><span>효과</span><b>${esc(it.passive.label)}</b></div>
        <div><span>명성</span><b>+${num(it.reputation)}</b></div>
        <div><span>예상 시세</span><b class="gold">${compact(it.value)}G</b></div>
      </div>
    </div>`,
    okText: '바로 장착하고 닫기',
    cancelText: '닫기',
    onOk: () => sendAction('equip', { uid: it.uid }),
  });
}

function previewRows(before, after, mode) {
  const rows = [];
  if (mode === 'item') {
    rows.push(['아이템 명성', before.itemRep, after.itemRep, '']);
    rows.push(['아이템 초당', before.itemIncome, after.itemIncome, '/s']);
  } else {
    rows.push(['내 명성', before.reputation, after.reputation, '']);
    rows.push(['초당 골드', before.income, after.income, '/s']);
  }
  return rows.map(([k, b, a, u]) => {
    const d = Math.round((a - b) * 100) / 100;
    return `<div><span>${k}</span><b>${num(b)} → <span class="up">${num(a)}${u}</span> <i class="delta">${d >= 0 ? '+' : ''}${num(d)}</i></b></div>`;
  }).join('');
}

function openEnhanceResult(r) {
  const it = r.item;
  if (!it) return;
  const pv = r.preview;
  const cost = r.next || {};
  const eq = !!it.equipped;
  openModal({
    title: '강화 성공',
    html: `<div class="result-card" style="${gradeStyle(it.gradeColor)}">
      <div class="rc-ico">${it.icon}</div>
      <div class="rc-name">${esc(it.typeName)} <span class="enh big pop">+${it.enh}</span></div>
      <div class="qbar big" style="${gradeStyle(it.gradeColor)}"><i style="width:${it.quality}%"></i></div>
      <div class="rc-quality" style="color:${it.gradeColor}">${it.grade} ${it.quality}% · ${esc(it.passive.name)}</div>
      <div class="rc-rows">${pv ? previewRows(pv.before, pv.after, eq ? 'player' : 'item') : ''}
        <div><span>적정가</span><b class="gold">${compact(it.value)}G</b></div>
        <div><span>다음 강화</span><b>${compact(cost.gold || 0)}G · 강화석 ${cost.stones || 0}개</b></div>
      </div>
      ${eq ? '' : '<div class="rc-note">미착용 상태 — 장착하면 위 수치가 내 능력치에 반영됩니다</div>'}
    </div>`,
    okText: '닫기', hideCancel: true,
  });
}

function openUpgradeResult(r) {
  const it = r.item;
  if (!it) return;
  const pv = r.preview;
  const eq = !!it.equipped;
  openModal({
    title: '품질 상향 성공',
    html: `<div class="result-card" style="${gradeStyle(it.gradeColor)}">
      <div class="rc-ico">${it.icon}</div>
      <div class="rc-name">${esc(it.typeName)} <span class="grade-badge" style="color:${it.gradeColor}">${it.grade}</span></div>
      <div class="qbar big" style="${gradeStyle(it.gradeColor)}"><i style="width:${it.quality}%"></i></div>
      <div class="rc-quality pop" style="color:${it.gradeColor}">품질 ${pv ? pv.before.quality : it.quality}% → ${it.quality}% (+${r.gain})</div>
      <div class="rc-rows">${pv && eq ? previewRows(pv.before, pv.after, 'player') : ''}
        <div><span>적정가</span><b class="gold">${compact(it.value)}G</b></div>
      </div>
      ${eq ? '' : '<div class="rc-note">미착용 상태 — 장착하면 위 수치가 내 능력치에 반영됩니다</div>'}
    </div>`,
    okText: '닫기', hideCancel: true,
  });
}

$('#market-more').addEventListener('click', () => loadClaimMore());

function loadClaimMore() { loadMarket(state.marketPage + 1); }

$('#modal-cancel').addEventListener('click', () => closeModal());
$('#modal-ok').addEventListener('click', () => {
  const m = state.modal;
  const keep = m && typeof m.onOk === 'function' ? m.onOk() : undefined;
  if (keep === false) return;
  closeModal();
});
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });

// 이름 설정(선택) — 저장된 이름이 없으면 기본 '모험가'
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

// ── 시작 ────────────────────────────────────────────────────
document.addEventListener('visibilitychange', () => {
  if (state.ws && state.ws.readyState === 1) {
    state.ws.send(JSON.stringify({ type: 'visibility', hidden: document.hidden }));
  }
});

// ── 전체화면 토글 ⛶ ────────────────────────────────────────
// 안드로이드 크롬/데스크톱은 표준 Fullscreen API, 미지원(iOS 사파리 등)은
// 주소창 최소화 + 전체화면 모드 클래스(100dvh, 상단 여백 최적화)로 대체한다.
function fsActive() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}
function fsFallback() {
  return document.body.classList.contains('fs-fallback');
}
function syncFsBtn() {
  const btn = $('#fs-btn');
  if (!btn) return;
  const on = fsActive() || fsFallback();
  btn.classList.toggle('on', on);
  btn.textContent = on ? '⤢' : '⛶';
  btn.setAttribute('aria-label', on ? '전체화면 끄기' : '전체화면');
}
async function toggleFullscreen() {
  const el = document.documentElement;
  if (fsActive()) {
    try {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    } catch (e) { /* 무시 */ }
    document.body.classList.remove('fs-fallback');
    syncFsBtn();
    return;
  }
  if (fsFallback()) {
    document.body.classList.remove('fs-fallback');
    syncFsBtn();
    return;
  }
  try {
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    else throw new Error('unsupported');
    if (!fsActive()) throw new Error('rejected');
  } catch (e) {
    // 미지원/거부 → 화면 모드 클래스로 대체
    document.body.classList.add('fs-fallback');
  }
  // iOS 주소창 접기 시도
  if (!fsActive()) setTimeout(() => window.scrollTo(0, 1), 40);
  syncFsBtn();
}
$('#fs-btn').addEventListener('click', toggleFullscreen);
syncFsBtn();
['fullscreenchange', 'webkitfullscreenchange'].forEach((ev) =>
  document.addEventListener(ev, () => {
    if (!fsActive()) document.body.classList.remove('fs-fallback');
    syncFsBtn();
  }));

// 첫 방문 가이드(폐기) — 앱은 안내 문구 없이 바로 쓰도록 구성됨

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
