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
  type: 'market',
  marketType: 'all',
  sort: 'power',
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
  marketBetter: false, // 내 장비보다 좋은 매물만
  salesSeen: {},      // 이미 알린 판매 완료 기록
  salesBaseline: false,
  salesAcked: 0,      // 서버에 확인 처리한 판매 건수
  bookView: 'book',   // 호가 / 최근 체결 세그먼트
  sheetOpen: false,   // 종목 선택 바텀시트
  trkOpen: false,     // 입고 트래커 상세 펼침
  // 입고 추적
  seenInbound: {},
  baseline: false,
  prevItems: new Set(),
  bookPrev: {},
  tradeSeen: {},
  tradeBase: false,
  chartSym: null,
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
  if (a >= 1e16) return (n / 1e16).toFixed(2) + '경';
  if (a >= 1e12) return (n / 1e12).toFixed(2) + '조';
  if (a >= 1e8) return (n / 1e8).toFixed(2) + '억';
  if (a >= 1e4) {
    const man = n / 1e4;
    return (man >= 100 ? nf.format(Math.round(man)) : man.toFixed(1).replace(/\.0$/, '')) + '만';
  }
  return nf.format(Math.round(n));
}
function priceFmt(n) { return nf.format(Math.round(n)); }
// 전체 장신구 서열 배지 — 100% +0강 기준 파워 순위(1위~전체 끝까지)를 모든 카드에 붙인다.
function rankBadge(rank, total) {
  if (!rank) return '';
  const cls = rank === 1 ? 'r1' : rank === 2 ? 'r2' : rank === 3 ? 'r3' : 'rn';
  const medal = rank === 1 ? '🏆 ' : '';
  return `<span class="rank-badge ${cls}" title="전체 ${total || 34}종 중 ${rank}위 (100% +0강 기준)">${medal}${rank}위</span>`;
}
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

// ── 장신구 성능 표시 · 비교 ─────────────────────────────────
// 아이템 카드에는 항상 '초당 골드 · 명성 · 수수료' 세 줄과 종합 파워를 같이 보여준다.
function incomeTxt(v) { return (Math.round((v || 0) * 100) / 100).toFixed(2); }
function feeTxt(it) {
  const f = (it && it.feeReduction) || 0;
  return f > 0 ? `-${(f * 100).toFixed(1)}%` : '—';
}
function powerOf(it) {
  if (!it) return 0;
  if (it.power != null) return it.power;
  return Math.round((it.income || 0) * 40 + (it.reputation || 0) * 1.2 + ((it.feeReduction || 0) * 100) * 110);
}
// 내 장착 상태와 비교한 배지 — 서버가 '실제로 갈아끼웠을 때의 전체 초당 수익(수익 증폭 포함)'
// 변화로 계산해 내려준 it.compare 를 그대로 보여 준다. 배지·⚡ 최적 자동 장착·오픈마켓
// '내 장비보다 좋은 매물' 필터가 모두 같은 계산(engine/world.js equipImpact)을 쓴다.
function deltaTxt(v) {
  const a = Math.abs(v || 0);
  return a >= 10000 ? compact(v) : incomeTxt(v);
}
function compareBadge(it, s) {
  if (!s || !s.me) return '';
  if (it.equipped) return '';
  const c = it.compare;
  if (!c) return '';
  if (c.mode === 'equipped' || c.mode === 'listed') return '';
  const d = c.delta || 0;
  if (c.mode === 'empty') {
    return `<span class="cmp-badge cmp-empty">★ 빈 슬롯 장착 가능${Math.abs(d) >= 0.01 ? ` · +${deltaTxt(d)}/s` : ''}</span>`;
  }
  if (Math.abs(d) < 0.01) return '<span class="cmp-badge cmp-eq">= 동일 (전체 수익 변화 없음)</span>';
  if (d > 0) return `<span class="cmp-badge cmp-up">▲ +${deltaTxt(d)}/s 더 좋음</span>`;
  return `<span class="cmp-badge cmp-down">▼ ${deltaTxt(Math.abs(d))}/s 낮음</span>`;
}
// '수익 증폭' 한 개가 지금 내 전체 수익에 실제로 더해 주는 초당 골드 (서버 incomeOf 기준)
function harvestGold(it) {
  const s = state.data;
  const me = s && s.me;
  const pct = harvestPct(it);
  if (!me || !pct) return 0;
  const parts = me.incomeParts || {};
  const before = parts.beforeHarvest != null ? parts.beforeHarvest : (me.incomePerSec || 0);
  return (pct / 100) * before;
}
// 카드 공통 성능 줄
function harvestPct(it) {
  if (!it || !it.passive || it.passive.key !== 'harvest') return 0;
  return Math.round(Math.min(16, 8 + (it.quality || 0) * 0.08));
}
function statLine(it, cls = 'statline') {
  const fee = (it.feeReduction || 0) > 0;
  const hv = harvestPct(it);
  const hg = hv ? harvestGold(it) : 0;
  return `<div class="${cls}">
    <span class="st inc">+${incomeTxt(it.income)}/s</span>
    <span class="st rep">명성 +${num(it.reputation || 0)}</span>
    <span class="st fee ${fee ? 'on' : ''}">수수료 ${feeTxt(it)}</span>
    ${hv ? `<span class="st hv on">전체 수익 +${hv}%${hg >= 0.01 ? ` · 약 +${deltaTxt(hg)}/s` : ''}</span>` : ''}
    <span class="st pw">⚡ ${compact(powerOf(it))}</span>
  </div>`;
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
        const m = resultMessage(msg.action, r);
        if (m) toast(m);
        if (msg.action === 'craft') openCraftResult(r.item);
        else if (msg.action === 'enhance') openEnhanceResult(r);
        else if (msg.action === 'buyMissing') openBulkBuyResult(r);
        else if (msg.action === 'sellAllMaterials') openSellAllResult(r);
        else if (msg.action === 'upgrade') openUpgradeResult(r);
        else if (msg.action === 'buyListing' || msg.action === 'buyBlock') {
          SFX.play('buy');
          FX.init();
          celebrate('normal', document.querySelector('#toast'));
        } else if (msg.action === 'placeOrder') {
          if (r.notice) setTimeout(() => toast(r.notice), 60);
          const filled = (r.fills || []).reduce((a, f) => a + f.qty, 0);
          if (filled) { SFX.play(r.order && r.order.side === 'sell' ? 'sell' : 'buy'); FX.init(); FX.burst(document.querySelector('#order-submit'), { n: 18, speed: 2.4 }); }
        } else if (msg.action === 'list') {
          SFX.play('sell');
        }
      } else { toast(r.error || '처리할 수 없습니다', true); SFX.play('error');
        // 시세가 예상보다 올라 그냥 사 버리지 않고 멈췄다 → 새 금액으로 다시 확인받는다
        if (r.code === 'SLIPPAGE' && msg.action === 'buyMissing' && r.plan) {
          openBulkBuyModal(r.plan.type, { plan: r.plan, notice: r.error });
          return;
        }
      }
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
    if (r.ok) {
      const m = resultMessage(action, r);
      if (m) toast(m);
      if (r.notice) setTimeout(() => toast(r.notice), 60);
      if (action === 'buyMissing') openBulkBuyResult(r);
      if (action === 'sellAllMaterials') openSellAllResult(r);
    } else {
      toast(r.error || '오류', true);
      if (action === 'buyMissing' && r.code === 'SLIPPAGE' && r.plan) openBulkBuyModal(r.plan.type, { plan: r.plan, notice: r.error });
    }
    if (r.state) applyState(r.state);
  }).catch(() => toast('연결을 확인해 주세요', true));
}

function resultMessage(action, r) {
  switch (action) {
    case 'placeOrder': {
      const filled = (r.fills || []).reduce((s, f) => s + f.qty, 0);
      const side = r.order ? r.order.side : (r.side || 'buy');
      const rest = r.order ? r.order.remaining : (r.unfilled || 0);
      if (side === 'sell') {
        const gross = (r.fills || []).reduce((s, f) => s + f.price * f.qty, 0);
        return filled ? `매도 ${num(filled)}개 체결 · ${compact(gross)}G` : '매도 주문이 접수되었습니다';
      }
      if (!r.order) {
        // 시장가 — 남은 수량은 호가가 없어 체결되지 못한 것(대기 주문이 아니다)
        if (rest > 0) return `${num(filled)}개 체결 · ${num(rest)}개는 지금 물량이 모자라 못 샀습니다`;
        return filled ? `✅ ${num(filled)}개 인벤토리 입고 완료!` : '주문이 접수되었습니다';
      }
      if (rest > 0) {
        return filled
          ? `${num(filled)}개 체결 · ${num(rest)}개 미체결 주문`
          : `${num(rest)}개 미체결 매수 주문 접수`;
      }
      return filled ? `✅ ${num(filled)}개 인벤토리 입고 완료!` : '주문이 접수되었습니다';
    }
    case 'autoEquipBest': {
      if (!r.changed && !r.removed) return '이미 가장 좋은 장비로 장착되어 있습니다';
      const d = r.delta || {};
      const inc = d.income ? `${d.income > 0 ? '+' : ''}${(Math.round(d.income * 100) / 100)}/s` : '변동 없음';
      const rep = d.reputation ? ` · 명성 ${d.reputation > 0 ? '+' : ''}${d.reputation}` : '';
      return `⚡ 가장 좋은 장신구 ${r.equipped ? r.equipped.length : 0}개로 교체 · ${inc}${rep}`;
    }
    case 'cancelOrder': return '주문을 취소하고 잠금을 돌려받았습니다';
    case 'craft': return `${r.item.typeName} ${r.item.quality}% 제작 완료!`;
    case 'enhance': return `강화 성공 · +${r.item.enh} (초당 +${(r.preview ? Math.round((r.preview.after.itemIncome - r.preview.before.itemIncome) * 100) / 100 : 0)}/s)`;
    case 'buyMissing': return `✅ 부족 재료 ${num(r.count)}종 · ${num(r.bought)}개 매수 (${compact(r.spent)}G)`;
    case 'sellAllMaterials': return `✅ ${num(r.count)}종 ${num(r.sold)}개 매도 · +${compact(r.gained)}G`;
    case 'cancelAllOrders': return `미체결 주문 ${num(r.count)}건 취소 · ${compact(r.refund)}G 반환`;
    case 'ackSales': return '';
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
  trackSales(s);
  renderHeader();
  renderTracker();
  renderActive();
  if (state.tab === 'assets') updateSellAllLabel(s);
  refreshResultModal();
}

// ── 판매 완료 알림 ──────────────────────────────────
// 내 물건이 팔리면 접속 중에는 토스트+골드 스파크+효과음, 오프라인이었으면
// 다음 접속에 "부재중 판매 완료 N건 (+OOO G)" 배너를 띄운다.
function showSaleBanner(count, gold, offline, last) {
  const el = $('#sale-banner');
  if (!el) return;
  const title = offline ? `부재중 판매 완료 ${num(count)}건` : `판매 완료! ${num(count)}건`;
  el.innerHTML = `<span class="sb-spark">💎</span>
    <span class="sb-main"><b>${title}</b><span class="sb-sub">+${compact(gold)}G 실수령${last ? ` · ${esc(last.typeName)}` : ''}</span></span>
    <button class="sb-x" data-sale-close aria-label="닫기">✕</button>`;
  el.classList.remove('hidden');
  el.classList.add('show');
  clearTimeout(state.saleBannerTimer);
  state.saleBannerTimer = setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.classList.add('hidden'), 260); }, offline ? 12000 : 8000);
}

function trackSales(s) {
  const sales = s.me && s.me.sales;
  if (!sales) return;
  const seen = state.salesSeen;
  const hist = sales.history || [];
  if (!state.salesBaseline) {
    state.salesBaseline = true;
    for (const h of hist) seen[h.listingId] = true;
    if (sales.unseen > 0) {
      showSaleBanner(sales.unseen, sales.unseenGold, true, hist[0]);
      toast(`부재중 판매 완료 ${num(sales.unseen)}건 · +${compact(sales.unseenGold)}G`, false, 'ok');
      SFX.play('sell');
      ackSales(sales.unseen);
    }
    return;
  }
  const fresh = hist.filter((h) => !seen[h.listingId]);
  for (const h of fresh) seen[h.listingId] = true;
  if (!fresh.length) return;
  const gain = fresh.reduce((a, b) => a + (b.net || 0), 0);
  showSaleBanner(fresh.length, gain, false, fresh[0]);
  toast(`💎 판매 완료 · ${esc(fresh[0].typeName)} +${compact(gain)}G`, false, 'ok');
  SFX.play('sell');
  FX.init();
  celebrate('normal', document.querySelector('#sale-banner'));
  ackSales(sales.unseen);
}

function ackSales(unseen) {
  if (!unseen || state.salesAcked === unseen) return;
  state.salesAcked = unseen;
  sendAction('ackSales');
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
      <span class="ib-tag">⏳ 미체결 매수 주문</span>
    </div>
    <div class="ib-nums"><b>${compact(p.filled)}</b> / ${compact(p.orderQty)}개 체결 · <span class="ib-wait">${compact(p.remaining)}개 미체결</span></div>
    <div class="ib-bar"><i style="width:${pctv.toFixed(1)}%"></i></div>
    <div class="ib-foot"><span>지정가 ${priceFmt(unit)}G · 잠금 ${compact(p.locked)}G</span><span class="ib-cancels">${cancels}</span></div>
  </div>`;
}

function inboundLine(ev) {
  if (ev.kind === 'fill') return `📦 ${esc(ev.name)} +${num(ev.qty)}개 입고 (${num(ev.filled)} / ${num(ev.orderQty)})`;
  const qty = ev.kind === 'complete' ? ev.orderQty : ev.qty;
  return `✅ ${esc(ev.name)} ×${num(qty)} 인벤토리 입고 완료`;
}

// 미체결 주문 트래커: 지정가 잔량이 있을 때만 한 줄 컴팩트 바. 탭하면 상세(카드·취소) 펼침.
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
      <span class="trk-title">⏳ 미체결 매수 주문</span>
      <span class="trk-nums"><b>${compact(filled)}</b> / ${compact(total)}개 체결 · <span class="ib-wait">${compact(waiting)}개 미체결</span></span>
      <span class="trk-caret">${state.trkOpen ? '▴' : '▾'}</span>
    </button>
    <div class="ib-bar"><i style="width:${pctv.toFixed(1)}%"></i></div>
    <div class="trk-body${state.trkOpen ? '' : ' hidden'}">${pending.map(pendingCard).join('')}</div>`;
}

// ── 헤더 ─────────────────────────────────────────────────────
function renderHeader() {
  const s = state.data;
  if (!s || !s.me) return;
  rollGold(s.me.gold);
  $('#income').textContent = '+' + (Math.round(s.me.incomePerSec * 10) / 10).toLocaleString('ko-KR');
  $('#rep-pill').textContent = `명성 ${num(s.me.reputation)}`;
  $('#rep-pill').classList.toggle('gold', s.me.reputation >= 120);
  const g = s.guilds.find((x) => x.id === s.me.guildId);
  $('#guild-pill').textContent = g ? (g.short || g.name) : '무소속';
  $('#guild-pill').title = g ? g.name : '무소속';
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
const TIERS = [0, 1, 2, 3, 4, 5, 6, 7, 8];

function tierChipHtml(cur, attr) {
  return TIERS.map((t) => `<button class="chip ${cur === t ? 'on' : ''}" data-${attr}="${t}">${t ? 'T' + t : '전체'}</button>`).join('');
}

// ── 희소성 표시 (T6 초희귀 재료) ─────────────────┐
function scarcityBadge(m) {
  if (!m || m.tier < 6) return '';
  if (m.tier >= 8) return `<span class="scarce-badge t8">영겁 · 세계 ${compact(m.total)}개</span>`;
  return `<span class="scarce-badge">극희귀 · 세계 ${compact(m.total)}개</span>`;
}
function remainPct(m) {
  if (!m || !m.total) return 0;
  return Math.max(0, Math.min(100, ((m.supply || 0) / m.total) * 100));
}
function tierLabel(m) {
  if (!m) return '';
  if (m.tier >= 8) return '영겁 재료';
  if (m.tier === 7) return '절대 재료';
  if (m.tier === 6) return '창세 재료';
  if (m.tier === 5) return '신화 재료';
  return '기초 재료';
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
  $('#sb-ico').innerHTML = ico('mat', m.key, m.icon);
  $('#sym-name').textContent = m.name;
  $('#sym-price').innerHTML = `${priceFmt(m.last)}<small> G</small>`;
  const barChg = $('#sym-change');
  barChg.textContent = pct(m.changePct);
  barChg.className = 'sb-chg chg ' + chgClass(m.changePct);

  const pulse = m.pulse;
  $('#sym-sub').innerHTML = `T${m.tier}${m.tier >= 6 ? ' · ' + tierLabel(m) + scarcityBadge(m) : ' · ' + tierLabel(m)}${pulse ? ` · <span class="pulse-tag ${pulse.dir > 0 ? 'up' : 'down'}">${pulse.dir > 0 ? '▲ 수요 급증' : '▼ 투매세'}</span>` : ''}`;
  $('#sym-volume').textContent = `24h 거래량 ${compact(m.volume24)}`;
  const pctLeft = remainPct(m);
  $('#sym-supply').innerHTML = m.tier >= 6
    ? `잔여 ${num(m.supply)} / ${num(m.total)}개 (${pctLeft.toFixed(1)}%)`
    : `잔여 ${compact(m.supply)} (${pctLeft.toFixed(1)}%)`;

  if (state.sheetOpen) renderSymbolSheet(s);

  drawChart(m);
  wakeChart();
  renderBook(m);
  renderBookView();
  renderMyOrders(s);
  renderTradeFeed(s);
  updateOrderForm(m, s);
}

// 종목 선택 바텀시트 내용 — 티어 + 검색 + 36종 목록
// (1.5초 스냅샷마다 통째로 다시 그리면 열린 시트의 항목이 손가락 밑에서 교체되므로,
//  내용이 실제로 바뀐 때만 다시 그린다)
function renderSymbolSheet(s) {
  const tf = $('#tier-filters');
  const tierHtml = tierChipHtml(state.tier, 'tier');
  if (tf && tf.dataset.sig !== tierHtml) { tf.innerHTML = tierHtml; tf.dataset.sig = tierHtml; }
  const list = visibleSymbols(s);
  const html = list.length ? list.map((x) => `
    <button class="sym-item ${x.key === state.symbol ? 'on' : ''}" data-symbol="${x.key}">
      <span class="si-ico">${ico('mat', x.key, x.icon)}</span>
      <span class="si-main"><span class="si-name">${esc(x.name)}</span><span class="si-sub">T${x.tier}${x.tier >= 8 ? ' · <i class="si-scarce t8">영겁</i>' : x.tier >= 6 ? ' · <i class="si-scarce">극희귀</i>' : ''}</span></span>
      <span class="si-right"><b>${priceFmt(x.last)}</b><span class="chg ${chgClass(x.changePct)}">${pct(x.changePct)}</span></span>
    </button>`).join('') : '<div class="sym-empty">해당 티어·검색어에 맞는 재료가 없습니다</div>';
  const chips = $('#symbol-chips');
  if (chips && chips.dataset.sig !== html) { chips.innerHTML = html; chips.dataset.sig = html; }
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

function bookFlash(side, price, qty) {
  const key = side + ':' + price;
  const before = state.bookPrev[key];
  state.bookPrev[key] = qty;
  if (before == null || Math.abs(qty - before) < 0.5) return '';
  return (qty > before ? ' fl-add' : ' fl-hit') + (side === 'ask' ? ' fl-ask' : ' fl-bid');
}
const SIG = {};
function unchanged(key, sig) {
  if (SIG[key] === sig) return true;
  SIG[key] = sig;
  return false;
}

function renderBook(m) {
  const bsig = m.key + ':' + m.asks.map((a) => a.price + 'x' + a.qty).join(',') + '|' + m.bids.map((b) => b.price + 'x' + b.qty).join(',');
  if (unchanged('book', bsig)) return;
  if (state.chartSym !== m.key) { state.bookPrev = {}; state.chartSym = m.key; }
  const maxQty = Math.max(1, ...m.asks.map((a) => a.qty), ...m.bids.map((b) => b.qty));
  const asks = m.asks.slice(0, 6).reverse();
  $('#asks').innerHTML = asks.length ? asks.map((a) => `
    <div class="book-row ask${bookFlash('ask', a.price, a.qty)}" data-price="${a.price}" data-book="ask"><span class="depth" style="width:${(a.qty / maxQty) * 100}%"></span>
      <span class="bp">${priceFmt(a.price)}</span><span class="bq">${compact(a.qty)}</span></div>`).join('')
    : '<div class="book-empty">매도 호가 없음</div>';
  $('#bids').innerHTML = m.bids.length ? m.bids.slice(0, 6).map((b) => `
    <div class="book-row bid${bookFlash('bid', b.price, b.qty)}" data-price="${b.price}" data-book="bid"><span class="depth bid" style="width:${(b.qty / maxQty) * 100}%"></span>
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

// ── 아이콘 · 연출 · 사운드 ───────────────────────────────────
function ico(kind, key, fallback) {
  const A = window.AURELIA_ICONS;
  if (A) {
    const svgStr = kind === 'item' ? A.item(key) : kind === 'mat' ? A.mat(key) : A.any(key);
    if (svgStr) return svgStr;
  }
  const emo = fallback || '◆';
  return `<span class="ico-emoji">${emo}</span>`;
}
function uiIco(name) {
  const A = window.AURELIA_ICONS;
  return A ? A.ui(name) : '';
}
const GRADE_CLASS = { '신화': 'g-myth', '전설': 'g-legend', '영웅': 'g-hero', '희귀': 'g-rare', '고급': 'g-uncommon', '일반': 'g-common' };
function gradeCls(name) { return GRADE_CLASS[name] || 'g-common'; }

// ── Web Audio 효과음 (사용자 제스처 이후에만 생성) ────────────
const SFX = {
  ctx: null,
  muted: localStorage.getItem('aurelia_muted') === '1',
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { this.ctx = new AC(); } catch (e) { return null; }
    }
    if (this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) { /* ignore */ } }
    return this.ctx;
  },
  note(freq, at, dur, type = 'sine', vol = 0.06, slide = null) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  },
  noise(at, dur, vol = 0.03, hp = 2400) {
    const ctx = this.ctx;
    if (!ctx) return;
    const n = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass'; f.frequency.value = hp;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(ctx.destination);
    src.start(ctx.currentTime + at);
  },
  play(kind) {
    if (this.muted) return;
    if (!this.ensure()) return;
    switch (kind) {
      case 'buy':
        [0, 0.07, 0.14].forEach((t, i) => this.note([784, 988, 1319][i], t, 0.22, 'triangle', 0.055));
        this.note(2637, 0.14, 0.4, 'sine', 0.018);
        break;
      case 'sell':
        [0, 0.08].forEach((t, i) => this.note([880, 660][i], t, 0.2, 'triangle', 0.05));
        break;
      case 'craft':
        [523, 659, 784, 1047, 1319].forEach((f, i) => this.note(f, i * 0.065, 0.34, 'triangle', 0.05));
        this.noise(0.05, 0.28, 0.02, 3200);
        break;
      case 'enhance':
        [440, 554, 659, 880, 1109, 1319].forEach((f, i) => this.note(f, i * 0.05, 0.3, 'square', 0.026));
        this.note(1760, 0.3, 0.5, 'sine', 0.03);
        break;
      case 'upgrade':
        [659, 880, 1175].forEach((f, i) => this.note(f, i * 0.08, 0.3, 'sine', 0.045));
        break;
      case 'error':
        this.note(180, 0, 0.18, 'sawtooth', 0.03, 90);
        break;
      case 'tick':
        this.note(1600, 0, 0.05, 'sine', 0.012);
        break;
      default: break;
    }
  },
};
function syncSoundBtn() {
  const b = $('#sound-btn');
  if (!b) return;
  b.innerHTML = uiIco(SFX.muted ? 'soundOff' : 'soundOn');
  b.classList.toggle('off', SFX.muted);
  b.setAttribute('aria-label', SFX.muted ? '효과음 켜기' : '효과음 끄기');
}

// ── 캔버스 파티클 (골드 스파크 · 링 쇼크) ────────────────────
const FX = {
  cv: null, ctx: null, parts: [], raf: 0, w: 0, h: 0, last: 0,
  init() {
    if (this.cv) return this.cv;
    const cv = document.createElement('canvas');
    cv.id = 'fx-canvas';
    cv.setAttribute('aria-hidden', 'true');
    document.body.appendChild(cv);
    this.cv = cv; this.ctx = cv.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());
    return cv;
  },
  resize() {
    if (!this.cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = window.innerWidth; this.h = window.innerHeight;
    this.cv.width = Math.round(this.w * dpr);
    this.cv.height = Math.round(this.h * dpr);
    this.cv.style.width = this.w + 'px';
    this.cv.style.height = this.h + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  },
  spawn(x, y, n, opts = {}) {
    const colors = opts.colors || ['#ffe9a8', '#f0c96b', '#fff6d8', '#ffb347'];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (opts.speed || 2.6) * (0.35 + Math.random());
      this.parts.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - (opts.lift || 1.2),
        g: opts.g !== undefined ? opts.g : 0.055,
        life: 0, max: (opts.life || 900) * (0.55 + Math.random() * 0.7),
        size: (opts.size || 3) * (0.5 + Math.random()),
        color: colors[(Math.random() * colors.length) | 0],
        spin: Math.random() * Math.PI, kind: opts.kind || 'spark',
      });
    }
    this.start();
  },
  burst(el, opts = {}) {
    if (!el) return;
    const r = el.getBoundingClientRect();
    this.spawn(r.left + r.width / 2, r.top + Math.min(r.height / 2, 90), opts.n || 34, opts);
    if (opts.ring !== false) {
      this.parts.push({ x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 90), r: 3, vr: 3.2, life: 0, max: 460, kind: 'ring', color: opts.ringColor || 'rgba(255,228,150,0.55)' });
      this.start();
    }
  },
  start() {
    if (this.raf) return;
    this.last = performance.now();
    const step = (now) => {
      // rAF 타임스탬프가 performance.now()보다 작을 수 있다 → 음수 dt를 0으로 막는다
      // (그대로 두면 링 반지름이 줄어들어 canvas arc가 IndexSizeError로 터짐)
      const dt = Math.max(0, Math.min(34, now - this.last)); this.last = now;
      this.tick(dt);
      if (this.parts.length) this.raf = requestAnimationFrame(step);
      else { this.raf = 0; this.ctx.clearRect(0, 0, this.w, this.h); }
    };
    this.raf = requestAnimationFrame(step);
  },
  tick(dt) {
    const ctx = this.ctx;
    if (!ctx) return;
    const k = dt / 16.67;
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.globalCompositeOperation = 'lighter';
    this.parts = this.parts.filter((p) => {
      p.life += dt;
      const t = p.life / p.max;
      if (t >= 1) return false;
      if (p.kind === 'ring') {
        p.r = Math.max(0.5, p.r + p.vr * k);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = (1 - t) * 0.85;
        ctx.lineWidth = 2.4 * (1 - t) + 0.4;
        ctx.stroke();
        ctx.globalAlpha = 1;
        return true;
      }
      p.x += p.vx * k; p.y += p.vy * k;
      p.vy += p.g * k; p.vx *= 0.99;
      const alpha = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
      ctx.globalAlpha = Math.max(0, alpha);
      if (p.kind === 'star') {
        const s = p.size * (1 - t * 0.5);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          const a = (Math.PI / 2) * i + p.spin;
          ctx.lineTo(p.x + Math.cos(a) * s * 1.5, p.y + Math.sin(a) * s * 1.5);
          ctx.lineTo(p.x + Math.cos(a + Math.PI / 4) * s * 0.6, p.y + Math.sin(a + Math.PI / 4) * s * 0.6);
        }
        ctx.closePath(); ctx.fill();
      } else {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 2.4);
        g.addColorStop(0, p.color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 2.4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      return true;
    });
    ctx.globalCompositeOperation = 'source-over';
  },
};
function celebrate(kind, el) {
  if (!el) return;
  if (kind === 'myth') {
    FX.burst(el, { n: 38, speed: 2.8, size: 2.4, life: 760, ringColor: 'rgba(255,120,170,0.55)', lift: 1.1 });
    FX.spawn(window.innerWidth / 2, window.innerHeight * 0.4, 14, { colors: ['#ff4d6d', '#ffb347', '#fff3c8', '#c07bff'], kind: 'star', size: 2.4, life: 900, speed: 2.4 });
  } else {
    FX.burst(el, { n: 22, speed: 2.4, size: 2.1, life: 680, ringColor: 'rgba(255,228,150,0.5)' });
  }
}

// ── 골드 롤링 숫자 ───────────────────────────────────────────
const roll = { gold: 0, raf: 0, target: 0 };
function rollGold(to) {
  const el = $('#gold');
  if (!el) return;
  roll.target = to;
  if (!roll.gold) {
    roll.gold = to;
    el.innerHTML = `${num(to)}<small> G</small>`;
    fitGold(el);
    return;
  }
  if (Math.abs(to - roll.gold) < 1) {
    roll.gold = to;
    el.innerHTML = `${num(to)}<small> G</small>`;
    fitGold(el);
    return;
  }
  if (roll.raf) return;
  const from = roll.gold;
  const t0 = performance.now();
  const dur = 520;
  const step = (now) => {
    const t = Math.min(1, (now - t0) / dur);
    const e = 1 - Math.pow(1 - t, 3);
    const v = from + (roll.target - from) * e;
    roll.gold = v;
    el.innerHTML = `${num(v)}<small> G</small>`;
    if (t < 1 && Math.abs(roll.target - from) > 0.5) roll.raf = requestAnimationFrame(step);
    else { roll.gold = roll.target; roll.raf = 0; el.innerHTML = `${num(roll.target)}<small> G</small>`; fitGold(el); }
  };
  roll.raf = requestAnimationFrame(step);
}

// 골드가 커지면 상단 바가 넘치지 않게 글자를 한 단계 줄인다(자릿수 기준).
function fitGold(el) {
  const len = (el.textContent || '').replace(/[^0-9]/g, '').length;
  el.classList.toggle('sm', len >= 8);
  el.classList.toggle('xs', len >= 10);
}

// ── 차트 엔진 ────────────────────────────────────────────────
const CHART = {
  mode: localStorage.getItem('aurelia_chart_mode') || 'line',
  inds: { ma: true, boll: false, vol: true },
  pulse: 0,
};
try {
  const saved = JSON.parse(localStorage.getItem('aurelia_chart_inds') || 'null');
  if (saved && typeof saved === 'object') CHART.inds = Object.assign(CHART.inds, saved);
} catch (e) { /* ignore */ }

let chartPts = [];
let chartGeom = null;
let chartHover = null;
let chartPinned = false;
let chartRaf = 0;

let chartWake = 0;
// 지속 rAF 루프는 두지 않는다 — 끝점 펄스는 CSS로, 차트는 데이터가 올 때 한 번만 다시 그린다.
function wakeChart() {
  if (chartWake) return;
  chartWake = requestAnimationFrame(() => {
    chartWake = 0;
    const m = state.data && state.data.market.find((x) => x.key === state.symbol);
    if (m) drawChart(m);
  });
}

function chartSeries(m) {
  const pts = (m.history || []).slice(-72).map((p) => ({ t: p.t, p: p.p, v: p.v || 0 }));
  const now = Date.now();
  if (pts.length && now - pts[pts.length - 1].t > 2600) pts.push({ t: now, p: m.last, v: 0, live: true });
  if (!pts.length) pts.push({ t: now, p: m.last, v: 0, live: true });
  return pts;
}
function maAt(vals, n, i) {
  if (i < n - 1) return null;
  let s = 0;
  for (let j = i - n + 1; j <= i; j++) s += vals[j];
  return s / n;
}
function sdAt(vals, n, i) {
  if (i < n - 1) return null;
  const m = maAt(vals, n, i);
  let s = 0;
  for (let j = i - n + 1; j <= i; j++) s += (vals[j] - m) * (vals[j] - m);
  return Math.sqrt(s / n);
}
function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, h / 2, w / 2);
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, rr);
  else {
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr); ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr); ctx.quadraticCurveTo(x, y, x + rr, y);
  }
  ctx.closePath();
}
function smoothLine(ctx, xs, ys) {
  ctx.beginPath();
  ctx.moveTo(xs[0], ys[0]);
  for (let i = 1; i < xs.length; i++) {
    const x0 = xs[i - 1], y0 = ys[i - 1], x1 = xs[i], y1 = ys[i];
    const cx = (x0 + x1) / 2;
    ctx.bezierCurveTo(cx, y0, cx, y1, x1, y1);
  }
}

function drawChart(m) {
  const cv = $('#chart');
  if (!cv) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = cv.clientWidth || 340;
  const h = cv.clientHeight || 132;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const pts = chartSeries(m);
  chartPts = pts;
  chartGeom = null;
  const pulseEl = document.getElementById('chart-pulse');
  if (pulseEl && pts.length < 2) pulseEl.style.display = 'none';
  const vals = pts.map((p) => p.p);
  const candle = CHART.mode === 'candle';
  const volOn = CHART.inds.vol;
  const axisW = 44;
  const padTop = 12;
  const padBot = volOn ? 30 : 14;
  const plotR = w - axisW;
  const plotB = h - padBot;

  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (CHART.inds.boll) {
    for (let i = 0; i < vals.length; i++) {
      const sd = sdAt(vals, 20, i);
      const mid = maAt(vals, 20, i);
      if (sd != null) { lo = Math.min(lo, mid - 2 * sd); hi = Math.max(hi, mid + 2 * sd); }
    }
  }
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.12;
  let min = lo - pad, max = hi + pad;
  if (candle) {
    for (const c of [] /* placeholder */) {}
  }
  const X = (i) => 2 + (pts.length <= 1 ? 0.5 : i / (pts.length - 1)) * (plotR - 4);
  const Y = (v) => plotB - ((v - min) / (max - min)) * (plotB - padTop);
  chartGeom = { pts, X, Y, w, h, min: lo, max: hi };

  // ── 그리드 + 우측 가격 눈금 (현재가 배지와 겹치는 눈금은 생략) ──
  const lastP0 = pts[pts.length - 1].p;
  const yLast0 = Y(lastP0);
  ctx.font = '600 8.5px -apple-system, "Noto Sans KR", sans-serif';
  ctx.textBaseline = 'middle';
  const rows = 4;
  for (let i = 0; i <= rows; i++) {
    const v = min + ((max - min) / rows) * i;
    const y = Y(v);
    ctx.strokeStyle = i === 0 || i === rows ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(plotR, y + 0.5); ctx.stroke();
    if (Math.abs(y - yLast0) < 11) continue;
    ctx.fillStyle = 'rgba(139,151,171,0.72)';
    ctx.textAlign = 'left';
    ctx.fillText(priceFmt(v), plotR + 5, y);
  }

  const up = pts[pts.length - 1].p >= pts[0].p;
  const color = up ? '#3ddc97' : '#ff5c6c';
  const colorSoft = up ? 'rgba(61,220,151,' : 'rgba(255,92,108,';

  // ── 볼린저 밴드 ──
  if (CHART.inds.boll) {
    const upper = [], lower = [], midl = [];
    for (let i = 0; i < vals.length; i++) {
      const sd = sdAt(vals, 20, i);
      const mid = maAt(vals, 20, i);
      upper.push(sd == null ? null : mid + 2 * sd);
      lower.push(sd == null ? null : mid - 2 * sd);
      midl.push(mid);
    }
    const first = upper.findIndex((v) => v != null);
    if (first >= 0) {
      ctx.beginPath();
      for (let i = first; i < vals.length; i++) { const y = Y(upper[i]); i === first ? ctx.moveTo(X(i), y) : ctx.lineTo(X(i), y); }
      for (let i = vals.length - 1; i >= first; i--) ctx.lineTo(X(i), Y(lower[i]));
      ctx.closePath();
      const bg = ctx.createLinearGradient(0, padTop, 0, plotB);
      bg.addColorStop(0, 'rgba(120,140,255,0.14)');
      bg.addColorStop(1, 'rgba(120,140,255,0.03)');
      ctx.fillStyle = bg; ctx.fill();
      ctx.strokeStyle = 'rgba(150,170,255,0.35)';
      ctx.lineWidth = 1;
      for (const arr of [upper, lower]) {
        ctx.beginPath();
        for (let i = first; i < vals.length; i++) { const y = Y(arr[i]); i === first ? ctx.moveTo(X(i), y) : ctx.lineTo(X(i), y); }
        ctx.stroke();
      }
      ctx.beginPath();
      for (let i = first; i < vals.length; i++) { const y = Y(midl[i]); i === first ? ctx.moveTo(X(i), y) : ctx.lineTo(X(i), y); }
      ctx.strokeStyle = 'rgba(150,170,255,0.55)';
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  if (!candle) {
    // ── 영역 그라데이션 ──
    const xs = pts.map((_, i) => X(i));
    const ys = pts.map((p) => Y(p.p));
    ctx.beginPath();
    smoothLine(ctx, xs, ys);
    ctx.lineTo(xs[xs.length - 1], plotB);
    ctx.lineTo(xs[0], plotB);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, padTop, 0, plotB);
    g.addColorStop(0, colorSoft + '0.30)');
    g.addColorStop(0.45, colorSoft + '0.10)');
    g.addColorStop(1, colorSoft + '0)');
    ctx.fillStyle = g;
    ctx.fill();

    // ── 메인 라인 (글로우 + 이중 스트로크) ──
    ctx.save();
    ctx.shadowColor = colorSoft + '0.45)';
    ctx.shadowBlur = 9;
    ctx.beginPath();
    smoothLine(ctx, xs, ys);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.9;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
    ctx.beginPath();
    smoothLine(ctx, xs, ys);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  } else {
    // ── 캔들스틱 ──
    const group = Math.max(2, Math.round(pts.length / 26));
    const candles = [];
    for (let i = 0; i < pts.length; i += group) {
      const chunk = pts.slice(i, i + group);
      if (!chunk.length) continue;
      const ps = chunk.map((c) => c.p);
      candles.push({
        i0: i, i1: i + chunk.length - 1,
        o: chunk[0].p, c: chunk[chunk.length - 1].p,
        h: Math.max(...ps), l: Math.min(...ps),
      });
    }
    const bw = Math.max(3.2, (plotR / candles.length) * 0.62);
    for (const cd of candles) {
      const cx = (X(cd.i0) + X(cd.i1)) / 2;
      const rise = cd.c >= cd.o;
      const cc = rise ? '#3ddc97' : '#ff5c6c';
      ctx.strokeStyle = rise ? 'rgba(61,220,151,0.75)' : 'rgba(255,92,108,0.75)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx, Y(cd.h)); ctx.lineTo(cx, Y(cd.l)); ctx.stroke();
      const yO = Y(cd.o), yC = Y(cd.c);
      const top = Math.min(yO, yC);
      const bh = Math.max(1.5, Math.abs(yC - yO));
      const grad = ctx.createLinearGradient(0, top, 0, top + bh);
      grad.addColorStop(0, rise ? 'rgba(61,220,151,0.95)' : 'rgba(255,92,108,0.95)');
      grad.addColorStop(1, rise ? 'rgba(28,150,100,0.85)' : 'rgba(180,40,60,0.85)');
      ctx.fillStyle = grad;
      roundRectPath(ctx, cx - bw / 2, top, bw, bh, 1.4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
    const lastCd = candles[candles.length - 1];
    if (lastCd) {
      const cx = (X(lastCd.i0) + X(lastCd.i1)) / 2;
      const rise = lastCd.c >= lastCd.o;
      ctx.save();
      ctx.shadowColor = rise ? 'rgba(61,220,151,0.8)' : 'rgba(255,92,108,0.8)';
      ctx.shadowBlur = 12;
      ctx.fillStyle = rise ? '#8dffcb' : '#ff9aa6';
      ctx.beginPath(); ctx.arc(cx, Y(lastCd.c), 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  // ── 이동평균선 ──
  if (CHART.inds.ma) {
    const sets = [
      { n: 7, color: 'rgba(240,201,107,0.75)' },
      { n: 21, color: 'rgba(110,170,245,0.72)' },
    ];
    for (const st of sets) {
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < vals.length; i++) {
        const v = maAt(vals, st.n, i);
        if (v == null) continue;
        const x = X(i), y = Y(v);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      if (started) {
        ctx.strokeStyle = st.color;
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }
  }

  // ── 거래량 미니 히스토그램 ──
  if (volOn) {
    const nz = pts.map((p) => p.v || 0).filter((v) => v > 0).sort((a, b) => a - b);
    const p90 = nz.length ? nz[Math.min(nz.length - 1, Math.floor(nz.length * 0.9))] : 1;
    const vmax = Math.max(0.001, p90);
    const baseY = h - 3;
    const volTop = plotB + 7;
    const group = Math.max(2, Math.round(pts.length / 30));
    const bars = [];
    for (let i = 0; i < pts.length; i += group) {
      const chunk = pts.slice(i, i + group);
      bars.push({ v: chunk.reduce((a, c) => a + (c.v || 0), 0), rise: chunk[chunk.length - 1].p >= chunk[0].p, i, n: chunk.length });
    }
    const bw = Math.max(1.6, (plotR / Math.max(1, bars.length)) * 0.44);
    for (const b of bars) {
      if (!b.v) continue;
      const norm = Math.min(1, Math.sqrt(b.v / vmax));
      const bhh = Math.max(1.4, norm * (baseY - volTop));
      const x0 = (X(b.i) + X(Math.min(pts.length - 1, b.i + b.n - 1))) / 2;
      const gr = ctx.createLinearGradient(0, baseY - bhh, 0, baseY);
      if (b.rise) { gr.addColorStop(0, 'rgba(61,220,151,0.48)'); gr.addColorStop(1, 'rgba(61,220,151,0.10)'); }
      else { gr.addColorStop(0, 'rgba(255,92,108,0.44)'); gr.addColorStop(1, 'rgba(255,92,108,0.09)'); }
      ctx.fillStyle = gr;
      ctx.fillRect(x0 - bw / 2, baseY - bhh, bw, bhh);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.055)';
    ctx.beginPath(); ctx.moveTo(0, volTop - 2.5); ctx.lineTo(plotR, volTop - 2.5); ctx.stroke();
  }

  // ── 현재가 점선 + 우측 플로팅 가격 배지 ──
  const lastP = pts[pts.length - 1].p;
  const yLast = Y(lastP);
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = colorSoft + '0.38)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, yLast); ctx.lineTo(plotR, yLast); ctx.stroke();
  ctx.restore();
  const badgeTxt = priceFmt(lastP);
  ctx.font = '800 9.5px -apple-system, "Noto Sans KR", sans-serif';
  const btw = ctx.measureText(badgeTxt).width + 14;
  const bx = w - btw - 1;
  const by = Math.max(1, Math.min(h - 17, yLast - 8.5));
  ctx.save();
  ctx.fillStyle = up ? 'rgba(38,70,58,0.92)' : 'rgba(74,32,40,0.92)';
  roundRectPath(ctx, bx, by, btw, 16, 5);
  ctx.fill();
  ctx.strokeStyle = colorSoft + '0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = up ? '#8df4c2' : '#ffa8b2';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeTxt, bx + btw / 2, by + 8.5);

  // ── 끝점 (정적 발광 + CSS 펄스 마커) ──
  const lx = X(pts.length - 1), ly = Y(lastP);
  ctx.beginPath(); ctx.arc(lx, ly, 7.5, 0, Math.PI * 2);
  ctx.fillStyle = colorSoft + '0.16)'; ctx.fill();
  ctx.beginPath(); ctx.arc(lx, ly, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = color; ctx.fill();
  ctx.beginPath(); ctx.arc(lx, ly, 1.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff'; ctx.fill();
  const pEl = document.getElementById('chart-pulse');
  if (pEl) {
    pEl.style.left = lx + 'px';
    pEl.style.top = (cv.offsetTop + ly) + 'px';
    pEl.style.color = color;
    pEl.style.display = 'block';
  }

  // ── 고가/저가 기준선 ──
  ctx.save();
  ctx.setLineDash([1, 4]);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  for (const v of [hi, lo]) {
    const y = Y(v);
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(plotR, y); ctx.stroke();
  }
  ctx.restore();

  // ── 십자선 + 시세 툴팁 ──
  if (chartHover != null) {
    const i = Math.max(0, Math.min(pts.length - 1, chartHover));
    const px = X(i), py = Y(pts[i].p);
    ctx.save();
    ctx.strokeStyle = 'rgba(240,201,107,0.7)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(px, padTop - 4); ctx.lineTo(px, h - 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(plotR, py); ctx.stroke();
    ctx.restore();
    ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#f0c96b'; ctx.fill();
    ctx.beginPath(); ctx.arc(px, py, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(240,201,107,0.18)'; ctx.fill();
    // 우측 현재가 태그
    const tagW = 44;
    const ty = Math.max(1, Math.min(h - 15, py - 7));
    ctx.fillStyle = 'rgba(240,201,107,0.16)';
    roundRectPath(ctx, w - tagW - 1, ty, tagW, 15, 3.5); ctx.fill();
    ctx.strokeStyle = 'rgba(240,201,107,0.6)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#ffe7ae';
    ctx.font = '700 8.5px -apple-system, "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(priceFmt(pts[i].p), w - tagW / 2 - 1, ty + 8);

    // 툴팁 박스
    const t = new Date(pts[i].t);
    const hh = String(t.getHours()).padStart(2, '0');
    const mm = String(t.getMinutes()).padStart(2, '0');
    const ss = String(t.getSeconds()).padStart(2, '0');
    const diff = pts[i].p - vals[0];
    const pctv = vals[0] ? (diff / vals[0]) * 100 : 0;
    const l1 = `${priceFmt(pts[i].p)} G`;
    const l2 = `${hh}:${mm}:${ss} · ${pctv >= 0 ? '+' : ''}${pctv.toFixed(2)}%`;
    const volTxt = pts[i].v ? ` · ${compact(pts[i].v)}개` : '';
    ctx.font = '800 10px -apple-system, "Noto Sans KR", sans-serif';
    const t1 = ctx.measureText(l1).width;
    ctx.font = '600 8px -apple-system, "Noto Sans KR", sans-serif';
    const t2 = ctx.measureText(l2 + volTxt).width;
    const boxW = Math.max(t1, t2) + 16;
    const boxH = 30;
    const boxX = Math.min(Math.max(2, px + 10), plotR - boxW - 2);
    const boxY = Math.max(2, Math.min(plotB - boxH - 2, py - boxH - 12));
    ctx.fillStyle = 'rgba(10,14,21,0.94)';
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(240,201,107,0.55)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffe7ae';
    ctx.font = '800 10px -apple-system, "Noto Sans KR", sans-serif';
    ctx.fillText(l1, boxX + 8, boxY + 11);
    ctx.fillStyle = 'rgba(180,192,212,0.85)';
    ctx.font = '600 8px -apple-system, "Noto Sans KR", sans-serif';
    ctx.fillText(l2 + volTxt, boxX + 8, boxY + 23);
  }

  const ext = $('#chart-extremes');
  if (ext) ext.innerHTML = `<span class="up">고 ${priceFmt(hi)}</span> · <span class="down">저 ${priceFmt(lo)}</span> · 변동 <b class="${chgClass(m.changePct)}">${pct(m.changePct)}</b>`;
  const rng = $('#chart-range');
  if (rng) rng.textContent = `${priceFmt(min)} ~ ${priceFmt(max)} G`;
}

function chartPointerIndex(e) {
  const cv = $('#chart');
  const g = chartGeom;
  if (!cv || !g) return null;
  const rect = cv.getBoundingClientRect();
  const x = (e.clientX - rect.left) * (g.w / Math.max(1, rect.width));
  const plotR = g.w - 44;
  const i = Math.round((x / Math.max(1, plotR)) * (g.pts.length - 1));
  return Math.max(0, Math.min(g.pts.length - 1, i));
}

function redrawChart() {
  const m = state.data && state.data.market.find((x) => x.key === state.symbol);
  if (m) drawChart(m);
}

function renderMyOrders(s) {
  const list = s.me.orders || [];
  const pending = s.me.pending || [];
  const cardEl = $('#my-orders-card');
  if (cardEl) cardEl.classList.toggle('hidden', !list.length);
  const hint = $('#pending-hint');
  if (hint) {
    hint.textContent = pending.length ? `⏳ 미체결 주문 ${pending.length}건` : '';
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
        <div class="oi-sub">${filled ? `체결 ${compact(filled)} / ${compact(o.qty)}` : `잔량 ${compact(o.remaining)} / ${compact(o.qty)}`}${isBuy ? ` · <span class="ib-wait">${compact(o.remaining)}개 미체결</span>` : ''}${isBuy ? ` · 잠금 ${compact(o.price * o.remaining)}G` : ''}</div>
        ${isBuy ? `<div class="ib-bar small"><i style="width:${pctv.toFixed(1)}%"></i></div>` : ''}
      </div>
      <button class="mini-btn danger" data-act="cancelOrder" data-id="${o.id}">취소</button>
    </div>`;
  }).join('');
}

function renderTradeFeed(s) {
  const rows = (s.trades || []).slice(0, 16);
  const tsig = rows.map((t) => t.t + ':' + t.price + ':' + t.qty + ':' + t.symbol).join(',');
  if (unchanged('feed', tsig)) return;
  let shown = rows.map((t) => {
    const key = `${t.t}:${t.price}:${t.qty}:${t.symbol}`;
    const fresh = state.tradeBase && !state.tradeSeen[key];
    state.tradeSeen[key] = 1;
    return `
    <div class="feed-row trade-row${fresh ? ' fresh' : ''}">
      <span class="t">${timeAgo(t.t)}</span>
      <span class="sym"><span class="tf-ico">${ico('mat', t.symbol, '')}</span>${esc(t.symbolName)}</span>
      <span class="tp ${t.side === 'sell' ? 'down' : 'up'}">${priceFmt(t.price)}G</span>
      <span class="amt">× ${compact(t.qty)}</span>
    </div>`;
  }).join('');
  state.tradeBase = true;
  if (Object.keys(state.tradeSeen).length > 400) state.tradeSeen = {};
  $('#trade-feed').innerHTML = rows.length ? `
    <div class="feed-head"><span>시간</span><span>종목</span><span style="text-align:right">체결가</span><span style="text-align:right">수량</span></div>${shown}`
    : '<div class="empty">첫 거래를 기다리는 중</div>';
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
    $('#order-note').textContent = '· 지금 바로 체결 · 모자란 잔량은 유동성 풀이 받아줌';
  }
  // 시세 방어 밴드 — 기준가와 '시세에 반영되는' 가격 범위를 보여 준다.
  // 지정가는 적은 그대로 접수되고, 이 범위를 벗어난 체결은 시세(last)·앵커만 움직이지 않는다.
  const bandEl = $('#order-band');
  if (bandEl && m.band) {
    bandEl.textContent = `기준 ${priceFmt(m.base)}G · 시세 반영 ${priceFmt(m.band.floor)} ~ ${priceFmt(m.band.cap)}G (밖의 가격도 그대로 주문)`;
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
  { key: 'ultimate', label: '궁극 유물', types: ['aurelia_relic', 'star_crown', 'worldheart'] },
  { key: 'transcend', label: '초월 유물', types: ['sky_ark', 'primordial_heart', 'dimensional_throne', 'eternal_grail', 'infinity_laurel'] },
  { key: 'absolute', label: '절대 유물', types: ['star_forge', 'mythril_diadem', 'genesis_apex', 'absolute_grail'] },
  { key: 'eternal', label: '영겁 유물', types: ['eternity_throne', 'cosmic_grail', 'origin_diadem', 'absolute_origin'] },
];
// 초월 유물 — 제작 카드에 금빛 테두리·'초월 유물' 라벨을 준다
const ULTIMATE_TYPES = ['sky_ark', 'primordial_heart', 'dimensional_throne', 'eternal_grail', 'infinity_laurel',
  'star_forge', 'mythril_diadem', 'genesis_apex', 'absolute_grail',
  'eternity_throne', 'cosmic_grail', 'origin_diadem', 'absolute_origin'];
const ETERNAL_TYPES = ['eternity_throne', 'cosmic_grail', 'origin_diadem', 'absolute_origin'];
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
      better: state.marketBetter ? '1' : '0',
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
  const sales = s.me.sales || { history: [], unseen: 0 };
  const msig = (state.marketRows ? 'R' : 'S') + items.length + ':' + items.slice(0, 40).map((l) => l.id + '/' + l.price + '/' + (l.item ? l.item.quality + '.' + l.item.enh + '.' + (l.item.power || 0) : '')).join(',')
    + '|' + (s.me.listings || []).map((l) => l.id + '/' + l.price).join(',')
    + '|' + sales.history.map((h) => h.listingId).join(',')
    + '|' + state.marketType + state.sort + state.marketTotal + (state.marketBetter ? 'B' : '') + '|' + Math.floor(s.me.gold / 8000)
    + '|' + (s.me.equipped || []).map((i) => i.uid + i.income).join(',');
  if (unchanged('market', msig)) return;
  const avg = items.length ? Math.round(items.reduce((a, b) => a + b.price, 0) / items.length) : 0;
  const recent = s.itemTrades || [];
  const avgRecent = recent.length ? Math.round(recent.reduce((a, b) => a + b.price, 0) / recent.length) : 0;

  const totalCount = state.marketRows ? state.marketTotal : items.length;
  $('#market-stats').innerHTML = `
    <span><b>${compact(totalCount)}</b>건 등록</span>
    <span><b>${compact(avg)}</b>G 평균</span>
    <span><b>${compact(avgRecent || avg)}</b>G 체결</span>`;

  $('#market-filters').innerHTML = groupChips(state.marketType, 'mfilter');
  const selSort = $('#market-sort');
  if (selSort && selSort.value !== state.sort) selSort.value = state.sort;

  const types = marketTypesFor(state.marketType);
  let rows = items.filter((l) => l.item && (!types || types.includes(l.item.type)));
  const sort = state.sort;
  rows.sort((a, b) => {
    if (sort === 'priceAsc') return a.price - b.price;
    if (sort === 'quality') return b.item.quality - a.item.quality;
    if (sort === 'enh') return b.item.enh - a.item.enh;
    if (sort === 'power') return powerOf(b.item) - powerOf(a.item);
    if (sort === 'new') return b.createdAt - a.createdAt;
    const av = a.item.value ? a.price / a.item.value : 9;
    const bv = b.item.value ? b.price / b.item.value : 9;
    return av - bv;
  });

  $('#market-list').innerHTML = rows.length ? rows.map((l) => listingCard(l, s)).join('')
    : `<div class="empty">${state.marketBetter ? '내 장비보다 좋은 매물이 없습니다' : '조건에 맞는 매물이 없습니다'}</div>`;
  const shown = (state.marketPage * 40) + rows.length;
  $('#market-more').classList.toggle('hidden', !state.marketRows || shown >= state.marketTotal);
  const bt = $('#market-better');
  if (bt) bt.classList.toggle('on', !!state.marketBetter);

  // ── 내 매물: 판매 대기 중 / 판매 완료 내역을 나눠 보여준다 ──
  const mine = s.me.listings || [];
  $('#my-listing-count').textContent = mine.length ? `${mine.length}건 판매 대기` : '';
  $('#my-listings').innerHTML = mine.length ? mine.map((l) => {
    if (!l.item) return '';
    const def = itemMeta(s, l.item.type);
    const gr = gradeInfo(s, l.item.quality);
    return `
    <div class="item-row ${gradeCls(gr.name)}" data-grade="${gr.name}" style="${gradeStyle(gr.color)}">
      <div class="ico">${ico('item', l.item.type, def.icon)}</div>
      <div class="imain">
        <div class="iname">${esc(def.name)} ${rankBadge(l.item.rank, l.item.rankTotal)} <span class="grade-badge" style="color:${gr.color}">${gr.name}</span> ${l.item.quality}% <span class="enh">+${l.item.enh}</span> <span class="listing-state wait">판매 대기 중</span></div>
        <div class="isub">${esc(passiveName(s, l.item.passive))} · 희망가 ${priceFmt(l.price)}G · ${timeAgo(l.createdAt)} 등록</div>
        ${statLine(l.item)}
      </div>
      <div class="item-actions"><button class="mini-btn danger" data-act="cancelListing" data-id="${l.id}">회수</button></div>
    </div>`;
  }).join('') : '<div class="empty">판매 대기 중인 매물이 없습니다</div>';

  const hist = sales.history || [];
  const soldBox = $('#my-sold');
  if (soldBox) {
    $('#my-sold-count').textContent = sales.total ? `누적 ${num(sales.total)}건 · ${compact(sales.totalGold)}G` : '';
    soldBox.innerHTML = hist.length ? hist.map((h) => `
      <div class="sold-row">
        <div class="sold-badge">판매 완료</div>
        <div class="sold-main">
          <div class="sold-name">${esc(h.typeName)} <span class="enh">+${h.enh}</span> <span class="qhint">${h.quality}%</span></div>
          <div class="sold-sub">구매자 ${esc(h.buyerName)} · ${timeAgo(h.t)}</div>
        </div>
        <div class="sold-right">
          <div class="sold-price">${priceFmt(h.price)}G</div>
          <div class="sold-net">실수령 ${compact(h.net)}G</div>
        </div>
      </div>`).join('')
      : '<div class="empty">아직 판매 완료 내역이 없습니다</div>';
  }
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
  const deal = diff <= -8 ? { cls: 'deal-low', text: `▼ 급매 ${diff}%` }
    : diff >= 8 ? { cls: 'deal-high', text: `▲ 고가 +${diff}%` }
      : { cls: 'deal-fair', text: '· 시세 적정' };
  return `
  <div class="mcard ${gradeCls(gr.name)}" data-grade="${gr.name}" style="${gradeStyle(gr.color)}">
    <div class="ico">${ico('item', it.type, def.icon)}</div>
    <div class="mid">
      <div class="mname">${esc(def.name)}
        ${rankBadge(it.rank, it.rankTotal)}
        <span class="grade-badge ${gradeCls(gr.name)}" style="color:${gr.color}">${gr.name}</span>
        <span class="enh">+${it.enh}</span>
      </div>
      <div class="mmeta">
        <span>품질 <b style="color:${gr.color}">${it.quality}%</b></span>
        <span class="passive">${esc(passiveName(s, it.passive))}</span>
      </div>
      ${statLine(it)}
      ${compareBadge(it, s)}
      <div class="mmeta">
        <span class="deal-tag ${deal.cls}">${deal.text}</span>
        <span class="value-tag">기준 ${compact(it.value)}G</span>
        <span class="seller">${disp ? `<span class="disp" style="--dc:${disp.color}">${disp.short}</span>` : ''}${esc(l.seller)}</span>
      </div>
    </div>
    <div class="right">
      <div class="price">${priceFmt(l.price)}<span class="pu">G</span></div>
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
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = cv.clientWidth || 300;
  const h = 104;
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
  const pad = (hi - lo) * 0.16;
  lo -= pad; hi += pad;
  const X = (i) => 6 + (i / (rows.length - 1)) * (w - 12);
  const Y = (v) => h - 10 - ((v - lo) / (hi - lo)) * (h - 20);
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  for (let i = 0; i <= 3; i++) { const y = 8 + ((h - 20) / 3) * i; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  const xs = rows.map((_, i) => X(i));
  const ys = rows.map((r) => Y(r.price));
  ctx.beginPath();
  smoothLine(ctx, xs, ys);
  ctx.lineTo(xs[xs.length - 1], h);
  ctx.lineTo(xs[0], h);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(240,201,107,0.30)');
  grad.addColorStop(0.6, 'rgba(240,201,107,0.08)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad; ctx.fill();
  ctx.save();
  ctx.shadowColor = 'rgba(240,201,107,0.55)';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  smoothLine(ctx, xs, ys);
  ctx.strokeStyle = '#f0c96b'; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.restore();
  const lx = xs[xs.length - 1], ly = ys[ys.length - 1];
  ctx.beginPath(); ctx.arc(lx, ly, 3.2, 0, Math.PI * 2); ctx.fillStyle = '#ffd98a'; ctx.fill();
  ctx.beginPath(); ctx.arc(lx, ly, 7, 0, Math.PI * 2); ctx.fillStyle = 'rgba(240,201,107,0.18)'; ctx.fill();
}

function openMarketDrawer(type) {
  state.drawerType = type || 'all';
  openModal({ title: '완제품 시세 · 실거래', html: marketDrawerHtml(), okText: '닫기', hideCancel: true });
  requestAnimationFrame(drawDrawerChart);
}

// ── 제작・강화 ───────────────────────────────────────────────
// 부족 재료 일괄 구매 — 재료 이름·아이콘은 거래소 스냅샷에서 찾는다
function matMeta(s, key) {
  const m = ((s && s.market) || []).find((x) => x.key === key);
  return m || { key, name: key, icon: '◈' };
}
const SLIP_MAX_PCT = 25;

function bulkInfoHtml(plan) {
  return `부족 ${num(plan.count)}종 · ${num(plan.needQty)}개`
    + (plan.shortQty > 0 ? ` <i class="bulk-warn">호가 부족 ${num(plan.shortQty)}개</i>` : '');
}

function bulkBtnHtml(plan) {
  if (plan.buyQty <= 0) return '매도 물량 없음';
  return plan.goldEnough
    ? `한 번에 사기 <b>약 ${compact(plan.cost)}G</b>`
    : `골드 부족 <b>+${compact(plan.short)}G</b>`;
}

// 카드 아래 한 줄 — '재료 충분'이면 상태만, 부족하면 금액이 적힌 일괄 구매 버튼
function bulkRowHtml(s, key, plan) {
  if (!plan) return '';
  if (plan.craftable || !plan.count) {
    return `<div class="bulk-row ready" data-plan="${key}"><span class="ready-ico">✔</span>재료 충분 · 바로 제작 가능</div>`;
  }
  return `<div class="bulk-row" data-plan="${key}">
    <span class="bulk-info" data-sig="${plan.count}|${plan.needQty}|${plan.shortQty}">${bulkInfoHtml(plan)}</span>
    <button class="mini-btn bulk" data-bulk="${key}" data-sig="${plan.goldEnough}|${plan.cost}|${plan.short}|${plan.buyQty}" ${plan.goldEnough && plan.buyQty > 0 ? '' : 'disabled'}>${bulkBtnHtml(plan)}</button>
  </div>`;
}

// 화면을 다시 그리지 않고 금액·골드 부족 표시만 따라가게 한다 (1.5초마다 시세가 움직여도 구조는 그대로)
function updateCraftPrices(s) {
  if (!s || !s.craftPlans) return;
  for (const row of $$('#recipes .bulk-row')) {
    const plan = s.craftPlans[row.dataset.plan];
    if (!plan || row.classList.contains('ready')) continue;
    const info = row.querySelector('.bulk-info');
    if (info) {
      const sig = `${plan.count}|${plan.needQty}|${plan.shortQty}`;
      if (info.dataset.sig !== sig) { info.innerHTML = bulkInfoHtml(plan); info.dataset.sig = sig; }
    }
    const btn = row.querySelector('[data-bulk]');
    if (!btn) continue;
    const sig = `${plan.goldEnough}|${plan.cost}|${plan.short}|${plan.buyQty}`;
    if (btn.dataset.sig === sig) continue;
    btn.dataset.sig = sig;
    btn.disabled = !plan.goldEnough || plan.buyQty <= 0;
    btn.innerHTML = bulkBtnHtml(plan);
  }
}

function renderCraft(s) {
  const csig = state.craftGroup + '|' + Object.entries(s.me.inv).map(([k, v]) => k + ':' + v).join(',')
    + '|' + (s.me.items || []).map((i) => i.uid + i.quality + '.' + i.enh + (i.listed ? 'L' : '')).join(',')
    + '|' + (s.me.equipped || []).map((i) => i.uid + i.quality + '.' + i.enh).join(',');
  if (unchanged('craft', csig)) { updateCraftPrices(s); return; }
  $('#craft-filters').innerHTML = groupChips(state.craftGroup, 'cgroup');
  const allRecipes = Object.entries(s.recipes || {}).sort((a, b) => a[1].base - b[1].base);
  const types = marketTypesFor(state.craftGroup);
  const recipes = allRecipes.filter(([key]) => !types || types.includes(key));
  const cnt = $('#recipe-count');
  if (cnt) cnt.textContent = `${recipes.length} / ${allRecipes.length}종`;
  $('#recipes').innerHTML = recipes.map(([key, r]) => {
    const mats = r.recipe.map((m) => {
      const have = s.me.inv[m.key] || 0;
      return `<span class="mat-chip ${have >= m.qty ? 'ok' : 'lack'}"><span class="mc-ico">${ico('mat', m.key, m.icon)}</span><span class="mc-name">${m.name}</span><span class="mc-n"><b>${num(have)}</b>/${num(m.qty)}</span></span>`;
    }).join('');
    const can = r.recipe.every((m) => (s.me.inv[m.key] || 0) >= m.qty);
    const ult = key === 'aurelia_relic' || ULTIMATE_TYPES.includes(key);
    const pv = (s.craftPreview || {})[key];
    const topBadge = pv ? rankBadge(pv.rank, pv.total) : '';
    const p9 = pv
      ? `<div class="p9">100% <b>+0강</b> 기준 <span class="p9-inc">+${incomeTxt(pv.income)}/s</span> · 명성 +${num(pv.reputation)} · ⚡${compact(pv.power)} <i>${passiveName(s, pv.passive)}</i></div>`
      : '';
    return `<div class="recipe${can ? ' can' : ''}${ult ? ' ultimate' : ''}">
      <div class="recipe-top">
        <span class="ico">${ico('item', key, r.icon)}</span>
        <span class="rname">${r.name}${r.tier ? `<span class="rtier">T${r.tier}</span>` : ''}${ult ? `<span class="rtier" style="color:var(--gold)">${key === 'aurelia_relic' ? `재료 ${r.recipe.length}종` : (ETERNAL_TYPES.includes(key) ? '영겁 유물' : ULTIMATE_TYPES.indexOf(key) >= 5 ? '절대 유물' : '초월 유물')}</span>` : ''}${topBadge}</span>
        <span class="rval">${compact(r.base)}G</span>
        <button class="mini-btn ${can ? 'buy' : ''}" data-craft="${key}" ${can ? '' : 'disabled'}>제작</button>
      </div>
      <div class="mats">${mats}</div>
      ${p9}
      ${bulkRowHtml(s, key, (s.craftPlans || {})[key])}
    </div>`;
  }).join('');

  // 어떤 게 제일 좋은지 — 상단에 100% +9강 기준 TOP 3 요약
  const topEl = $('#craft-top');
  if (topEl) {
    const ranked = Object.entries(s.craftPreview || {})
      .map(([key, v]) => ({ key, ...v }))
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 3);
    const meta = (k) => (s.recipes || {})[k] || { name: k, icon: '💎' };
    topEl.innerHTML = ranked.length ? `<div class="ct-title">100% +0강 기준 최강 장신구</div>` + ranked.map((v) => {
      const m = meta(v.key);
      return `<button class="ct-row ${v.rank === 1 ? 'on' : ''}" data-craft-jump="${v.key}">
        <span class="ct-rank">${v.rank === 1 ? '1' : v.rank}</span>
        <span class="ct-ico">${ico('item', v.key, m.icon)}</span>
        <span class="ct-name">${esc(m.name)}</span>
        <span class="ct-pw">⚡ ${compact(v.power)}</span>
        <span class="ct-inc">+${incomeTxt(v.income)}/s</span>
      </button>`;
    }).join('') : '';
  }

  const items = [...(s.me.equipped || []), ...(s.me.items || []).filter((i) => !i.listed && !i.equipped)]
    .sort((a, b) => b.value - a.value);
  $('#craft-items').innerHTML = items.length ? items.map((it) => itemRow(it, s, true)).join('')
    : '<div class="empty">장신구가 없습니다. 거래소에서 재료를 사서 제작해 보세요</div>';
  const qhint = $('#ticket-hint');
  if (qhint) qhint.textContent = `상향권 ${compact(s.me.inv.quality_ticket || 0)} · 강화석 ${compact(s.me.inv.enhance_stone || 0)}`;

  $('#supply-list').innerHTML = (s.economy.supply || []).map((x) => {
    const pctLeft = x.total ? (x.remaining / x.total) * 100 : 0;
    const tier = x.tier != null ? x.tier : ((s.market || []).find((m) => m.key === x.key) || {}).tier;
    const scarce = tier >= 6
      ? ` <span class="scarce-badge">극희귀 · 세계 ${num(x.total)}개</span>`
      : '';
    return `<div class="supply-row${tier >= 6 ? ' scarce' : ''}">
      <div class="top"><span><span class="sup-ico">${ico('mat', x.key, '◈')}</span><b>${esc(x.name)}</b>${scarce}</span>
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
  const pk = it.passive && it.passive.key;
  let mul = 1;
  if (pk === 'income') mul += 0.9 + q / 90 + e * 0.05;
  const bonus = 1 + 0.006 * Math.min(e, 25); // 강화 1단계마다 +0.6% (최대 +15%, 서버 engine/util.js와 동일)
  const income = Math.round(((q / 100) * 12.5 + e * 2.2) * mul * bonus * rar * 100) / 100;
  let rep = q * 0.9 + e * 12;
  if (pk === 'reputation') rep += q * 0.52 + e * 9;
  // 수익 증폭은 이 장신구 자체가 아니라 '플레이어 전체 수익'에 곱해진다 (서버 incomeOf와 동일)
  const harvest = pk === 'harvest' ? Math.min(16, 8 + q * 0.08) : 0;
  return { income, rep: Math.round(rep * rar * bonus), harvest };
}

// 강화 비용 — 모든 유물 공통(강화 단계에만 의존). 서버가 내려준 enhanceNext와 100% 동일해야 한다.
const ENHANCE_GOLD_BASE = 4000;
const ENHANCE_GOLD_POW = 1.6;
function enhanceCostOf(s, it) {
  if (it && it.enhanceNext) return it.enhanceNext;
  const e = Math.max(0, Math.floor(it ? it.enh : 0));
  return {
    gold: Math.max(40, Math.round(ENHANCE_GOLD_BASE * Math.pow(e + 1, ENHANCE_GOLD_POW))),
    stones: 1 + Math.floor(e / 5),
  };
}

function itemRow(it, s, showCraft) {
  const isEquipped = it.equipped;
  const canEquip = !isEquipped && s.me.equipped.length < s.me.slots;
  const fresh = isFresh(state.newItems, it.uid);
  const cost = enhanceCostOf(s, it);
  const now = itemCalc(s, it);
  const nxt = itemCalc(s, it, it.enh + 1);
  return `<div class="item-row${fresh ? ' fresh' : ''} ${gradeCls(it.grade)}" data-grade="${it.grade}" style="${gradeStyle(it.gradeColor)}">
    <div class="ico">${ico('item', it.type, it.icon)}</div>
    <div class="imain">
      <div class="iname">${esc(it.typeName)}
        ${rankBadge(it.rank, it.rankTotal)}
        <span class="grade-badge" style="color:${it.gradeColor}">${it.grade}</span>
        <span style="color:${it.gradeColor}">${it.quality}%</span>
        <span class="enh">+${it.enh}</span>
        ${fresh ? '<span class="new-badge">NEW</span>' : ''}
        ${isEquipped ? '<span class="kind-human">착용</span>' : ''}
      </div>
      <div class="isub">${esc(it.passive.label)} · 적정가 ${compact(it.value)}G · 명성 +${it.reputation}</div>
      ${statLine(it)}
      ${compareBadge(it, s)}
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
  const asig = Object.entries(s.me.inv).map(([k, v]) => k + ':' + v).join(',')
    + '|' + (s.me.items || []).map((i) => i.uid + i.quality + '.' + i.enh + (i.listed ? 'L' : '')).join(',')
    + '|' + (s.me.equipped || []).map((i) => i.uid).join(',')
    + '|' + (s.me.pending || []).map((p) => p.symbol + p.filled + '/' + p.remaining).join(',')
    + '|' + state.assetTier + '|' + s.me.reputation + '|' + s.me.slots + '|' + s.me.guildId
    + '|' + (s.me.inbound || []).length
    + '|' + ((s.me.sales && s.me.sales.history) || []).map((h) => h.listingId).join(',')
    + '|' + ((s.me.sales && s.me.sales.unseen) || 0);
  if (unchanged('assets', asig)) return;
  const guild = s.guilds.find((g) => g.id === s.me.guildId);
  const equippedInc = (s.me.equipped || []).reduce((a, b) => a + b.income, 0);
  const base = s.me.baseIncome || 20;
  const mul = s.me.guildPassive || (guild ? guild.passive : 1);
  const hb = s.me.harvestBonus || 0;
  $('#income-breakdown').innerHTML = `
    <div class="income-grid">
      <div class="ig"><div class="k">기본</div><div class="v">${(base * mul).toFixed(1)} /s</div></div>
      <div class="ig"><div class="k">착용 ${s.me.equipped.length}개</div><div class="v up">+${(equippedInc * mul).toFixed(1)}</div></div>
      <div class="ig"><div class="k">수익 증폭</div><div class="v ${hb > 0 ? 'up' : ''}">${hb > 0 ? `+${(hb * 100).toFixed(0)}%` : '—'}</div></div>
      <div class="ig"><div class="k">길드 배율</div><div class="v">×${mul.toFixed(2)}</div></div>
      <div class="ig total"><div class="k">합계</div><div class="v up">${(s.me.incomePerSec || 0).toFixed(1)} /s</div></div>
    </div>
    <div class="income-note">미착용 보유 장신구는 수익이 없습니다 — <b>착용한 장신구만</b> 초당 골드에 반영됩니다. <b>수익 증폭</b>은 기본 수당·장신구 수입·길드 배율까지 계산한 <b>전체 수익</b>에 곱해집니다(합산 상한 +60%).</div>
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
  renderAssetSales(s);
  updateSellAllLabel(s);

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
    return `<div class="material${have ? '' : ' zero'}${fresh ? ' fresh' : ''}${pend ? ' waiting' : ''}">
      <div class="mtop"><span class="mic">${ico('mat', m.key, m.icon)}</span><span class="mn">${esc(m.name)}${fresh ? ' <span class="new-badge">NEW</span>' : ''}</span></div>
      <div class="mrow"><span class="mv">${num(have)}</span>${have ? `<span class="mval">≈ ${compact(have * m.last)} G</span>` : ''}</div>
      ${pend ? `<div class="mpend">+${num(pend)}개 미체결</div>` : ''}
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

// ── 내 자산 · 판매 완료 현황 ──────────────────────
function renderAssetSales(s) {
  const box = $('#asset-sales');
  if (!box) return;
  const sales = s.me.sales || { history: [], unseen: 0, unseenGold: 0 };
  const hist = (sales.history || []).slice(0, 4);
  const pending = (s.me.listings || []).length;
  box.innerHTML = `
    <div class="asset-sales-head">
      <span class="as-pending">판매 대기 <b>${num(pending)}</b>건</span>
      <span class="as-sold">판매 완료 <b>${num(sales.total || 0)}</b>건</span>
      ${sales.unseen ? `<span class="as-unseen">미확인 ${num(sales.unseen)}건 +${compact(sales.unseenGold)}G</span>` : ''}
    </div>
    ${hist.length ? `<div class="sold-list">${hist.map((h) => `<div class="sold-row compact">
      <div class="sold-badge">판매 완료</div>
      <div class="sold-main"><div class="sold-name">${esc(h.typeName)} <span class="enh">+${h.enh}</span></div>
        <div class="sold-sub">구매자 ${esc(h.buyerName)} · ${timeAgo(h.t)}</div></div>
      <div class="sold-right"><div class="sold-price">${priceFmt(h.price)}G</div><div class="sold-net">실수령 ${compact(h.net)}G</div></div>
    </div>`).join('')}</div>` : '<div class="empty small">아직 판매 완료 내역이 없습니다</div>'}`;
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
    ${pending.length ? `<div class="trk-title">⏳ 미체결 매수 주문 ${pending.length}건</div>
      <div class="ib-list">${pending.map(pendingCard).join('')}</div>` : ''}
    ${recent.length ? `<div class="trk-sub" style="margin:${pending.length ? '10px' : '0'} 0 6px">최근 입고</div>
      <div class="trk-done-list">${rows}</div>` : ''}
    ${!pending.length && !recent.length ? '<div class="empty">거래소에서 매수하면 인벤에 들어오는 과정이 여기에 표시됩니다</div>' : ''}`;
}

// ── 길드 ────────────────────────────────────────────────────
function logKind(text) {
  if (/제작/.test(text)) return 'craft';
  if (/강화|상향/.test(text)) return 'enh';
  if (/구매|매수|사들/.test(text)) return 'buy';
  if (/처분|매도|내놓/.test(text)) return 'sell';
  if (/가입|탈퇴/.test(text)) return 'guild';
  if (/배당/.test(text)) return 'div';
  if (/블록딜/.test(text)) return 'block';
  return 'etc';
}

function renderGuild(s) {
  const myGuild = s.guilds.find((g) => g.id === s.me.guildId);
  const rep = s.me.reputation;
  const joinable = s.guilds.filter((g) => rep >= g.minRep);
  const next = s.guilds.filter((g) => rep < g.minRep).sort((a, b) => a.minRep - b.minRep)[0];
  const timers = s.timers || { dividendIn: 0, blockIn: 0 };

  // 길드 12곳 현황 — 지금 어느 단계까지 왔는지 한 줄로
  const sumEl = $('#guild-summary');
  if (sumEl) {
    sumEl.innerHTML = `
      <div class="guild-sum">
        <div class="gs-item"><span class="k">가입 가능</span><b>${joinable.length} <i>/ ${s.guilds.length}곳</i></b></div>
        <div class="gs-item"><span class="k">${next ? '다음 길드' : '최상위 길드'}</span><b style="color:${next ? next.color : '#f0c96b'}">${next ? esc(next.name) : '도달'}</b></div>
        <div class="gs-item"><span class="k">${next ? '필요 명성' : '명성'}</span><b>${next ? num(next.minRep - rep) + ' 남음' : num(rep)}</b></div>
      </div>
      ${next ? `<div class="rep-bar guild-rep"><i style="width:${Math.min(100, (rep / next.minRep) * 100).toFixed(1)}%"></i></div>` : ''}`;
  }

  $('#my-guild').innerHTML = myGuild ? `
    <div class="card">
      <div class="card-title">내 길드 <span class="hint">다음 배당 ${timers.dividendIn}초</span></div>
      <div class="gcard mine" style="${gradeStyle(myGuild.color)}">
        <div class="gname"><span class="gtier">Lv.${myGuild.tier}</span><span style="color:${myGuild.color}">◈</span> ${esc(myGuild.name)}<span class="gmember-count">멤버 ${myGuild.memberCount}</span></div>
        <div class="gperk-line">배당 ${(myGuild.dividend * 100).toFixed(0)}% · 패시브 ×${myGuild.passive.toFixed(2)} · 슬롯 ${myGuild.slots}</div>
        <div class="gmotto">${esc(myGuild.motto || '')}</div>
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
    const can = rep >= g.minRep;
    const mine = g.id === s.me.guildId;
    const isNext = !!next && g.id === next.id;
    const pctv = Math.min(100, (rep / Math.max(1, g.minRep)) * 100);
    return `<div class="gcard ${mine ? 'mine' : ''}${isNext ? ' next' : ''}${can ? '' : ' locked'}" style="${gradeStyle(g.color)}">
      <div class="gname"><span class="gtier">Lv.${g.tier}</span><span style="color:${g.color}">◈</span> ${esc(g.name)}${isNext ? '<span class="gnext-tag">다음 목표</span>' : ''}<span class="gmember-count">멤버 ${g.memberCount}</span></div>
      <div class="gperk-line">슬롯 ${g.slots} · 패시브 ×${g.passive.toFixed(2)} · 배당 ${(g.dividend * 100).toFixed(0)}%</div>
      <div class="gmotto">${esc(g.motto || '')}</div>
      <div class="rep-mini"><i style="width:${pctv.toFixed(1)}%;background:${g.color}"></i></div>
      <div class="gfoot">
        <span class="gmembers">명성 ${num(rep)} / ${num(g.minRep)} ${can ? '· 충족' : `· ${num(g.minRep - rep)} 부족`}</span>
        ${mine ? '<span class="mini-btn">가입됨</span>'
          : `<button class="mini-btn ${can ? 'gold' : ''}" data-act="joinGuild" data-id="${g.id}" ${can ? '' : 'disabled'}>${can ? '가입' : '명성 부족'}</button>`}
      </div>
    </div>`;
  }).join('');

  const bt = $('#block-timer');
  if (bt) bt.textContent = `새 재고 ${timers.blockIn}초 후`;
  const blocks = s.blockOffers || [];
  const mineBlocks = blocks.filter((b) => b.available);
  // 내 길드 매물만 보여 준다. 무소속이면 다음에 가입할 길드 매물을 미리 보여 준다.
  const shownBlocks = mineBlocks.length ? mineBlocks
    : blocks.filter((b) => next && b.guildId === next.id).slice(0, 4);
  const blockNote = mineBlocks.length || !shownBlocks.length ? ''
    : `<div class="block-note">${esc(next.name)}에 가입하면 바로 체결할 수 있습니다</div>`;
  $('#block-offers').innerHTML = shownBlocks.length ? blockNote + shownBlocks.map((b) => `
    <div class="block-card">
      <span class="block-ico">${b.iconKey ? ico(b.kind === 'material' ? 'mat' : 'item', b.iconKey, '') : ''}</span>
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
        ${r.id === s.me.id ? '<span class="kind-human">나</span>' : ''}
        ${esc(r.name)}
        ${disp ? `<span class="disp" style="--dc:${disp.color}">${disp.short}</span>` : ''}
      </span>
      <span class="rg">${compact(r.gold)} G</span>
      <span class="rr">명성 ${compact(r.reputation)}</span>
    </div>`;
  }).join('');

  const disps = s.dispositions || {};
  $('#ai-legend').innerHTML = Object.entries(disps).map(([key, d]) => `
    <div class="legend-row">
      <span class="disp" style="--dc:${d.color}">${d.short}</span>
      <b>${esc(d.name)}</b>
      <span>${esc(d.desc)}</span>
    </div>`).join('');

  $('#ai-log').innerHTML = (s.aiLog || []).slice(0, 10).map((l) => `
    <div class="feed-row log-row"><span class="t">${timeAgo(l.t)}</span><span class="log-ico log-${logKind(l.text)}"></span><span>${esc(l.text)}</span></div>`).join('');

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
  if (e.target.closest('[data-sale-close]')) { $('#sale-banner').classList.add('hidden'); return; }
  if (e.target.closest('#market-better')) {
    state.marketBetter = !state.marketBetter;
    state.marketRows = null;
    loadMarket(0);
    return renderMarket(state.data);
  }
  const t = e.target.closest('[data-act], [data-symbol], [data-tab], [data-mfilter], [data-side], [data-type], [data-pct], [data-craft], [data-craft-jump], [data-bulk], [data-price], [data-slot], [data-mtype], [data-tier], [data-atier], [data-cgroup], [data-bk], [data-trk-toggle]');
  if (!t) return;

  if (t.dataset.craftJump) {
    const card = [...document.querySelectorAll('#recipes .recipe')].find((c) => c.querySelector(`button[data-craft="${t.dataset.craftJump}"]`));
    if (card) card.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return;
  }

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
  if (t.dataset.bulk) return openBulkBuyModal(t.dataset.bulk);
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
  if (act === 'autoEquipBest') return sendAction('autoEquipBest');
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
$('#cancel-all-orders').addEventListener('click', openCancelAllOrdersModal);
$('#sell-all-mats').addEventListener('click', openSellAllModal);

// ── 모달 ────────────────────────────────────────────────────
function openModal({ title, html, okText = '확인', cancelText = '취소', onOk = null, hideCancel = false }) {
  state.modal = { onOk };
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = html;
  $('#modal-ok').textContent = okText;
  // 닫기 전용 확인 버튼은 골드 강조 대신 차분한 마감으로 (실제 실행 버튼만 골드)
  $('#modal-ok').classList.toggle('soft', !!hideCancel && okText === '닫기');
  $('#modal-cancel').textContent = cancelText;
  $('#modal-cancel').classList.toggle('hidden', hideCancel);
  $('#modal').classList.remove('hidden');
}

function closeModal() {
  state.modal = null;
  state.modalMeta = null;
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
        <span class="modal-ico">${ico('item', item.type, item.icon)}</span>
        <div><b style="color:${item.gradeColor}">${item.grade} ${item.quality}% +${item.enh}</b>
        <div style="font-size:10px;color:var(--dim)">${esc(item.passive.name)} · 적정가 ${priceFmt(item.value)}G</div></div>
      </div>
      ${statLine(item)}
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
      <div class="ico">${ico('item', it.type, it.icon)}</div>
      <div class="imain"><div class="iname">${esc(it.typeName)} <span class="grade-badge ${gradeCls(it.grade)}" style="color:${it.gradeColor}">${it.grade}</span> ${it.quality}% <span class="enh">+${it.enh}</span></div>
      <div class="isub">${esc(it.passive.label)} · 적정 ${compact(it.value)}G</div>
      ${statLine(it)}
      ${compareBadge(it, s)}</div>
      <button class="mini-btn buy" data-act="equip" data-uid="${it.uid}">장착</button>
    </div>`).join('')}</div>` : '<div class="empty">장착할 장신구를 보유하고 있지 않습니다. 오픈마켓에서 구매하거나 제작하세요</div>';
  openModal({ title: `빈 슬롯 ${slotIndex + 1} — 장착할 장신구`, html, okText: '닫기', hideCancel: true });
}

// ── 부족 재료 일괄 구매 모달 ────────────────────────────────
function openBulkBuyModal(type, opts = {}) {
  const s = state.data;
  if (!s || !s.me) return;
  const plan = opts.plan || (s.craftPlans || {})[type];
  if (!plan) { toast('부족한 재료 정보를 불러오지 못했습니다', true); return; }
  if (plan.craftable || !plan.count) { toast('재료가 이미 충분합니다', false, 'ok'); return; }
  const meta = (s.recipes || {})[type] || { name: type, icon: '💎' };
  const rows = (plan.items || []).map((it) => {
    const m = matMeta(s, it.key);
    return `<div class="bm-row">
      <span class="bm-mat">${ico('mat', it.key, m.icon)}<b>${esc(m.name)}</b>${it.pending > 0 ? `<i class="bm-pend">미체결 ${num(it.pending)}</i>` : ''}</span>
      <span class="bm-qty">${num(it.need)}개 필요${it.avail < it.need ? ` <i class="bm-short">호가 ${num(it.avail)}</i>` : ` <i>${it.avg ? priceFmt(it.avg) + 'G' : '—'}</i>`}</span>
      <span class="bm-cost">${it.avg ? priceFmt(it.cost) + 'G' : '—'}</span>
    </div>`;
  }).join('');
  const after = Math.max(0, Math.round((s.me.gold || 0) - plan.cost));
  const html = `<div class="bulk-modal">
      ${opts.notice ? `<div class="bm-notice">${esc(opts.notice)}</div>` : ''}
      <div class="bm-head"><span class="bm-ico">${ico('item', type, meta.icon)}</span>
        <div><b>${esc(meta.name)}</b><span>부족한 재료 ${num(plan.count)}종 · ${num(plan.buyQty)}개를 거래소에서 바로 삼니다</span></div>
      </div>
      <div class="bm-rows">${rows}</div>
      <div class="bm-total"><span>예상 총액</span><b>${priceFmt(plan.cost)}G</b></div>
      <div class="bm-after">보유 ${priceFmt(s.me.gold)}G → <b>${priceFmt(after)}G</b></div>
      ${plan.shortQty > 0 ? `<div class="bm-warn">호가가 모자란 ${num(plan.shortQty)}개는 사지 못합니다 (살 수 있는 만큼만 매수)</div>` : ''}
      ${plan.goldEnough ? '' : `<div class="bm-warn bad">골드가 ${priceFmt(plan.short)}G 부족합니다</div>`}
      <div class="bm-note">거래소 매도 호가를 산 순서대로 채우는 예상 금액입니다. 누르는 순간 시세가 ${SLIP_MAX_PCT}% 넘게 오르면 자동으로 멈추고 새 금액을 알려 줍니다. 수수료·길드 배당·입고 기록은 기존 규칙 그대로입니다.</div>
    </div>`;
  openModal({
    title: `부족 재료 일괄 구매 — ${meta.name}`,
    html,
    okText: plan.goldEnough ? `${compact(plan.cost)}G에 구매` : '골드 부족',
    onOk: () => {
      if (!plan.goldEnough) { toast(`골드가 ${compact(plan.short)}G 부족합니다`, true); return false; }
      sendAction('buyMissing', { type, expected: plan.cost });
    },
  });
}

function openBulkBuyResult(r) {
  if (!r || !r.ok) return;
  const got = (r.rows || []).filter((x) => x.bought > 0);
  const html = `<div class="bulk-modal">
      <div class="br-hero"><span class="br-big">✅ 부족 재료 ${num(r.count)}종 · ${num(r.bought)}개 매수 완료</span>
        <span class="br-sub">${priceFmt(r.spent)}G 지출${r.expected && Math.round(r.spent) !== Math.round(r.expected) ? ` (예상 ${priceFmt(r.expected)}G)` : ''} · 인벤토리에 바로 입고</span></div>
      <div class="bm-rows">${got.map((x) => `<div class="bm-row">
        <span class="bm-mat">${ico('mat', x.key, x.icon)}<b>${esc(x.name)}</b></span>
        <span class="bm-qty">${num(x.bought)} / ${num(x.need)}개${x.avg ? ` <i>${priceFmt(x.avg)}G</i>` : ''}</span>
        <span class="bm-cost">${priceFmt(x.spent)}G</span></div>`).join('')}</div>
      ${r.shortQty > 0 ? `<div class="bm-warn">호가가 모자라 ${num(r.shortQty)}개는 아직 부족합니다 · 잠시 뒤 다시 시도해 보세요</div>` : ''}
      ${r.craftable ? '<div class="br-ready">🎉 재료 완성! 바로 제작할 수 있습니다</div>' : ''}
    </div>`;
  if (r.craftable) {
    openModal({
      title: `${r.name} 재료 준비 완료`, html,
      okText: '바로 제작', cancelText: '닫기',
      onOk: () => { sendAction('craft', { type: r.type }); },
    });
  } else {
    openModal({ title: `${r.name} 일괄 구매 결과`, html, okText: '닫기', hideCancel: true });
  }
  SFX.play('buy');
  FX.init();
  celebrate('normal', document.querySelector('#toast'));
}

// ── 일괄 매도 / 일괄 취소 모달 ──────────────────────
function sellPlanOf(s, tier) {
  const plan = s && s.sellPlan;
  if (!plan) return { count: 0, qty: 0, gained: 0 };
  if (!tier) return plan.all || { count: 0, qty: 0, gained: 0 };
  return plan.tiers && plan.tiers[tier] ? plan.tiers[tier] : { count: 0, qty: 0, gained: 0 };
}

// 내 자산 탭 '일괄 매도' 버튼 라벨 갱신
function updateSellAllLabel(s) {
  const btn = $('#sell-all-mats');
  if (!btn || !s || !s.me) return;
  const p = sellPlanOf(s, state.assetTier);
  const scope = state.assetTier ? `T${state.assetTier}` : '전체';
  if (!p.qty) { btn.disabled = true; btn.textContent = '매도할 재료 없음'; return; }
  btn.disabled = false;
  btn.textContent = `${scope} 일괄 매도 · +${compact(p.gained)}G`;
}

function openSellAllModal() {
  const s = state.data;
  if (!s || !s.me) return;
  const p = sellPlanOf(s, state.assetTier);
  if (!p.qty) { toast('매도할 기초 재료가 없습니다', true); return; }
  const scope = state.assetTier ? `T${state.assetTier} 재료` : '보유 기초 재료 전체';
  openModal({
    title: `${scope} 일괄 매도`,
    html: `<div class="bulk-modal">
      <div class="br-hero"><span class="br-big">${scope}</span>
        <span class="br-sub">${num(p.count)}종 · ${num(p.qty)}개를 거래소 매수 호가로 바로 팝니다</span></div>
      <div class="bm-total"><span>예상 수령액</span><b>+${priceFmt(p.gained)}G</b></div>
      <div class="bm-after">보유 ${priceFmt(s.me.gold)}G → <b>${priceFmt((s.me.gold || 0) + p.gained)}G</b> (수수료 1.5% 반영 전)</div>
      <div class="bm-warn">강화석 · 품질 상향권은 제작·강화에 쓰는 소모품이라 빼고 팝니다. 매수 호가가 모자란 수량은 그대로 남습니다.</div>
    </div>`,
    okText: `+${compact(p.gained)}G에 매도`,
    onOk: () => {
      if (state.assetTier) sendAction('sellAllMaterials', { tier: state.assetTier });
      else sendAction('sellAllMaterials', {});
    },
  });
}

function openSellAllResult(r) {
  if (!r || !r.ok) return;
  const rows = (r.rows || []).filter((x) => x.sold > 0);
  const html = `<div class="bulk-modal">
      <div class="br-hero"><span class="br-big">✅ ${num(r.count)}종 · ${num(r.sold)}개 매도 완료</span>
        <span class="br-sub">+${priceFmt(r.gained)}G 수령 · 골드에 바로 반영</span></div>
      <div class="bm-rows">${rows.map((x) => `<div class="bm-row">
        <span class="bm-mat">${ico('mat', x.key, x.icon)}<b>${esc(x.name)}</b></span>
        <span class="bm-qty">${num(x.sold)} / ${num(x.have)}개${x.avg ? ` <i>${priceFmt(x.avg)}G</i>` : ''}</span>
        <span class="bm-cost">+${priceFmt(x.gained)}G</span></div>`).join('')}</div>
      ${r.remain > 0 ? `<div class="bm-warn">매수 호가가 모자라 ${num(r.remain)}개는 남았습니다 (매물 그대로 보입니다)</div>` : ''}
    </div>`;
  openModal({ title: '일괄 매도 결과', html, okText: '닫기', hideCancel: true });
  SFX.play('sell');
}

function openCancelAllOrdersModal() {
  const s = state.data;
  if (!s || !s.me) return;
  const list = (s.me.orders || []);
  if (!list.length) { toast('취소할 미체결 주문이 없습니다', true); return; }
  const locked = list.filter((o) => o.side === 'buy').reduce((a, o) => a + o.price * o.remaining, 0);
  const sells = list.filter((o) => o.side === 'sell').reduce((a, o) => a + o.remaining, 0);
  openModal({
    title: '미체결 주문 전체 취소',
    html: `<div class="bulk-modal">
      <div class="br-hero"><span class="br-big">주문 ${num(list.length)}건 전부 취소</span>
        <span class="br-sub">잠긴 골드·수량이 그대로 돌아옵니다</span></div>
      <div class="bm-total"><span>돌려받는 잠금 골드</span><b>${priceFmt(locked)}G</b></div>
      ${sells > 0 ? `<div class="bm-after">매도 잔량 ${num(sells)}개도 인벤토리로 돌아옵니다</div>` : ''}
      <div class="bm-note">미체결 주문 잔량도 같이 정리됩니다. 이미 입고된 물량은 그대로입니다.</div>
    </div>`,
    okText: '전체 취소',
    onOk: () => sendAction('cancelAllOrders', {}),
  });
}

function openCraftResult(it) {
  if (!it) return;
  const s = state.data;
  openModal({
    title: '제작 완료',
    html: `<div class="result-card ${gradeCls(it.grade)}" style="${gradeStyle(it.gradeColor)}">
      <div class="rc-glow"></div>
      <div class="rc-ico">${ico('item', it.type, it.icon)}</div>
      <div class="rc-name">${esc(it.typeName)} <span class="grade-badge" style="color:${it.gradeColor}">${it.grade}</span></div>
      <div class="qbar big" style="${gradeStyle(it.gradeColor)}"><i style="width:${it.quality}%"></i></div>
      <div class="rc-quality" style="color:${it.gradeColor}">품질 ${it.quality}%</div>
      <div class="rc-rows">
        <div><span>패시브</span><b>${esc(it.passive.name)}</b></div>
        <div><span>효과</span><b>${esc(it.passive.label)}</b></div>
        <div><span>명성</span><b>+${num(it.reputation)}</b></div>
        <div><span>초당 골드</span><b class="up">+${incomeTxt(it.income)}/s</b></div>
        <div><span>종합 파워</span><b class="gold">⚡ ${compact(powerOf(it))}</b></div>
        <div><span>예상 시세</span><b class="gold">${compact(it.value)}G</b></div>
      </div>
    </div>`,
    okText: '바로 장착하고 닫기',
    cancelText: '닫기',
    onOk: () => sendAction('equip', { uid: it.uid }),
  });
  resultFx(it, 'craft');
}

function resultFx(it, kind) {
  requestAnimationFrame(() => {
    SFX.play(kind);
    const icoEl = document.querySelector('#modal-body .rc-ico') || document.querySelector('#modal-body');
    if (!icoEl) return;
    FX.init();
    const rare = it && (it.grade === '전설' || it.grade === '신화');
    celebrate(rare ? 'myth' : 'normal', icoEl);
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

// 강화/상향 결과 모달 — 닫지 않고 '한 번 더' 연타할 수 있게 잔량·다음 비용을 그 자리에서 보여준다.
function myItemByUid(uid) {
  const s = state.data;
  if (!s || !s.me || !uid) return null;
  return [...(s.me.equipped || []), ...(s.me.items || [])].find((i) => i.uid === uid) || null;
}
function stockBar(kind) {
  const s = state.data;
  const me = (s && s.me) || { gold: 0, inv: {} };
  const gold = Math.round(me.gold || 0);
  const stones = (me.inv && me.inv.enhance_stone) || 0;
  const tickets = (me.inv && me.inv.quality_ticket) || 0;
  return `<div class="rc-stock">
    <span class="rs-item"><i>보유 골드</i><b>${compact(gold)}G</b></span>
    ${kind === 'enhance'
      ? `<span class="rs-item"><i>강화석</i><b>${num(stones)}개</b></span>`
      : `<span class="rs-item"><i>상향권</i><b>${num(tickets)}장</b></span>`}
  </div>`;
}
function nextEnhanceLine(it) {
  if (!it) return '';
  const cost = it.enhanceNext || enhanceCostOf(state.data, it);
  const now = itemCalc(state.data, it);
  const next = itemCalc(state.data, it, it.enh + 1);
  const s = state.data;
  const gold = (s && s.me && s.me.gold) || 0;
  const stones = (s && s.me && s.me.inv && s.me.inv.enhance_stone) || 0;
  const lack = gold < cost.gold || stones < cost.stones;
  return `<div class="rc-next${lack ? ' lack' : ''}">
    <span>다음 +${it.enh + 1}</span>
    <b>${compact(cost.gold)}G · 강화석 ${num(cost.stones)}개</b>
    <i>초당 ${now.income} → <b class="up">${next.income}</b> · 명성 +${now.rep} → <b class="up">+${next.rep}</b></i>
  </div>`;
}
function nextUpgradeLine(it) {
  if (!it) return '';
  const s = state.data;
  const tickets = (s && s.me && s.me.inv && s.me.inv.quality_ticket) || 0;
  if (it.quality >= 100) return '<div class="rc-next lack"><span>품질 100%</span><b>이미 최고 품질입니다</b></div>';
  const now = itemCalc(state.data, it);
  const next = itemCalc(state.data, it, it.enh, Math.min(100, it.quality + 1));
  return `<div class="rc-next${tickets < 1 ? ' lack' : ''}">
    <span>다음 상향 (+1%)</span>
    <b>품질 상향권 1장</b>
    <i>품질 ${it.quality}% → <b class="up">${Math.min(100, it.quality + 1)}%</b> · 초당 ${now.income} → <b class="up">${next.income}</b></i>
  </div>`;
}
function refreshResultModal() {
  const meta = state.modalMeta;
  if (!meta) return;
  const it = myItemByUid(meta.uid);
  if (!it) return;
  const stock = document.querySelector('#modal-body .rc-stock');
  if (stock) stock.outerHTML = stockBar(meta.kind);
  const next = document.querySelector('#modal-body .rc-next');
  if (next) next.outerHTML = (meta.kind === 'enhance' ? nextEnhanceLine(it) : nextUpgradeLine(it));
  syncRepeatBtn(meta.kind, it);
}
function syncRepeatBtn(kind, it) {
  const b = $('#modal-ok');
  if (!b) return;
  const s = state.data;
  const me = (s && s.me) || { gold: 0, inv: {} };
  if (kind === 'enhance') {
    const cost = it.enhanceNext || enhanceCostOf(s, it);
    const ok = me.gold >= cost.gold && ((me.inv && me.inv.enhance_stone) || 0) >= cost.stones;
    b.disabled = !ok;
    b.textContent = ok ? `한 번 더 강화 +${it.enh + 1}` : (me.gold < cost.gold ? '골드 부족' : '강화석 부족');
  } else {
    const maxed = it.quality >= 100;
    const ok = !maxed && ((me.inv && me.inv.quality_ticket) || 0) >= 1;
    b.disabled = !ok;
    b.textContent = maxed ? '품질 100%' : ok ? '한 번 더 상향 (+1%)' : '상향권 부족';
  }
}

function openEnhanceResult(r) {
  const it = r.item;
  if (!it) return;
  const pv = r.preview;
  const eq = !!it.equipped;
  state.modalMeta = { kind: 'enhance', uid: it.uid };
  const cur = myItemByUid(it.uid) || it;
  openModal({
    title: '강화 성공',
    html: `<div class="result-card ${gradeCls(it.grade)}" style="${gradeStyle(it.gradeColor)}">
      <div class="rc-glow"></div>
      <div class="rc-ico">${ico('item', it.type, it.icon)}</div>
      <div class="rc-name">${esc(it.typeName)} <span class="enh big pop">+${it.enh}</span></div>
      <div class="qbar big" style="${gradeStyle(it.gradeColor)}"><i style="width:${it.quality}%"></i></div>
      <div class="rc-quality" style="color:${it.gradeColor}">${it.grade} ${it.quality}% · ${esc(it.passive.name)}</div>
      ${stockBar('enhance')}
      <div class="rc-rows">${pv ? previewRows(pv.before, pv.after, eq ? 'player' : 'item') : ''}
        <div><span>적정가</span><b class="gold">${compact(it.value)}G</b></div>
      </div>
      ${nextEnhanceLine(cur)}
      ${eq ? '' : '<div class="rc-note">미착용 상태 — 장착하면 위 수치가 내 능력치에 반영됩니다</div>'}
    </div>`,
    okText: '한 번 더 강화', cancelText: '닫기',
    onOk: () => { sendAction('enhance', { uid: it.uid }); return false; },
  });
  syncRepeatBtn('enhance', cur);
  resultFx(it, 'enhance');
}

function openUpgradeResult(r) {
  const it = r.item;
  if (!it) return;
  const pv = r.preview;
  const eq = !!it.equipped;
  state.modalMeta = { kind: 'upgrade', uid: it.uid };
  const cur = myItemByUid(it.uid) || it;
  openModal({
    title: '품질 상향 성공',
    html: `<div class="result-card ${gradeCls(it.grade)}" style="${gradeStyle(it.gradeColor)}">
      <div class="rc-glow"></div>
      <div class="rc-ico">${ico('item', it.type, it.icon)}</div>
      <div class="rc-name">${esc(it.typeName)} <span class="grade-badge ${gradeCls(it.grade)}" style="color:${it.gradeColor}">${it.grade}</span></div>
      <div class="qbar big" style="${gradeStyle(it.gradeColor)}"><i style="width:${it.quality}%"></i></div>
      <div class="rc-quality pop" style="color:${it.gradeColor}">품질 ${pv ? pv.before.quality : it.quality}% → ${it.quality}% (+${r.gain})</div>
      ${stockBar('upgrade')}
      <div class="rc-rows">${pv && eq ? previewRows(pv.before, pv.after, 'player') : ''}
        <div><span>적정가</span><b class="gold">${compact(it.value)}G</b></div>
      </div>
      ${nextUpgradeLine(cur)}
      ${eq ? '' : '<div class="rc-note">미착용 상태 — 장착하면 위 수치가 내 능력치에 반영된다</div>'}
    </div>`,
    okText: '한 번 더 상향 (+1%)', cancelText: '닫기',
    onOk: () => { sendAction('upgrade', { uid: it.uid }); return false; },
  });
  syncRepeatBtn('upgrade', cur);
  resultFx(it, 'upgrade');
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

// ── 화면 확대 방지 ────────────────────────────────
// 모바일에서 화면이 커져 버리면 탭바·입력폼 레이아웃이 함께 망가진다.
// 핀치 제스처(iOS gesturestart)와 더블탭 확대를 막고 고정 배율로만 보여준다.
(function lockZoom() {
  const block = (e) => { if (e.cancelable) e.preventDefault(); };
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((ev) =>
    document.addEventListener(ev, block, { passive: false }));
  document.addEventListener('dblclick', block, { passive: false });
  // 같은 자리 빠른 두 번 탭(더블탭 줌)만 막고, 일반 탭은 그대로 통과시킨다
  let lastTap = 0; let lastX = 0; let lastY = 0;
  document.addEventListener('touchend', (e) => {
    const t = e.changedTouches && e.changedTouches[0];
    if (!t) return;
    const tNow = Date.now();
    const near = Math.abs(t.clientX - lastX) < 30 && Math.abs(t.clientY - lastY) < 30;
    if (tNow - lastTap < 320 && near && e.cancelable) e.preventDefault();
    lastTap = tNow; lastX = t.clientX; lastY = t.clientY;
  }, { passive: false });
})();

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

// ── 차트 컨트롤 · 아이콘 주입 · 사운드 토글 ─────────────────
function syncChartBtns() {
  $$('#chart-mode button').forEach((b) => b.classList.toggle('on', b.dataset.cmode === CHART.mode));
  $$('#chart-ind button').forEach((b) => b.classList.toggle('on', !!CHART.inds[b.dataset.ind]));
}
const chartModeEl = $('#chart-mode');
if (chartModeEl) {
  chartModeEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cmode]');
    if (!b || b.dataset.cmode === CHART.mode) return;
    CHART.mode = b.dataset.cmode;
    localStorage.setItem('aurelia_chart_mode', CHART.mode);
    syncChartBtns();
    SFX.play('tick');
    redrawChart();
  });
}
const chartIndEl = $('#chart-ind');
if (chartIndEl) {
  chartIndEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ind]');
    if (!b) return;
    CHART.inds[b.dataset.ind] = !CHART.inds[b.dataset.ind];
    localStorage.setItem('aurelia_chart_inds', JSON.stringify(CHART.inds));
    syncChartBtns();
    SFX.play('tick');
    redrawChart();
  });
}
syncChartBtns();

$$('.tabbar .tab-ico[data-ico]').forEach((el) => { el.innerHTML = uiIco(el.dataset.ico); });
$$('[data-ui]').forEach((el) => { const svgStr = uiIco(el.dataset.ui); if (svgStr) el.innerHTML = svgStr; });
syncSoundBtn();
const soundBtn = $('#sound-btn');
if (soundBtn) {
  soundBtn.addEventListener('click', () => {
    SFX.muted = !SFX.muted;
    localStorage.setItem('aurelia_muted', SFX.muted ? '1' : '0');
    syncSoundBtn();
    if (!SFX.muted) SFX.play('buy');
    toast(SFX.muted ? '효과음을 껐습니다' : '효과음을 켰습니다', false, 'ok');
  });
}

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
