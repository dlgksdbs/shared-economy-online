'use strict';

const C = require('./config');
const U = require('./util');

function ready(w, agent, key, every) {
  agent.aiLast = agent.aiLast || {};
  const last = agent.aiLast[key];
  if (last != null && w.tick - last < every) return false;
  agent.aiLast[key] = w.tick;
  return true;
}

function itemDesc(w, item) {
  const def = C.ITEM_TYPES[item.type];
  const grade = U.gradeOf(item.quality);
  return `${grade.name} ${def.name} ${item.quality}%${item.enh ? ' +' + item.enh : ''}`;
}

function maybeLog(w, agent, text, chance = 0.35) {
  if (w.rng() < chance) w.log(text, 'ai', agent.name);
}

// ── 자재 확보 ────────────────────────────────────────────────
function ensureMaterials(w, agent, type, budgetRatio = 0.4) {
  const def = C.ITEM_TYPES[type];
  if (!def) return false;
  let ok = true;
  for (const [key, need] of Object.entries(def.recipe)) {
    const have = agent.inv[key] || 0;
    if (have >= need) continue;
    const missing = need - have;
    const mid = w.midPrice(key);
    const allowance = Math.max(0, agent.gold * budgetRatio);
    const canBuy = Math.min(missing, Math.floor(allowance / Math.max(1, mid)));
    if (canBuy > 0) {
      w.placeOrder(agent.id, { symbol: key, side: 'buy', type: 'market', qty: canBuy });
      maybeLog(w, agent, `${agent.name} 님이 ${C.MATERIALS[key].name} ${canBuy}개를 시장가로 매수`, 0.06);
    }
    if ((agent.inv[key] || 0) < need) {
      ok = false;
      // 낮은 지정가 매수 예약
      if (agent.orders.length < C.AI_ORDER_CAP) {
        const price = Math.max(1, Math.round(mid * 0.985));
        const qty = Math.max(1, Math.min(missing * 3, 4000));
        if (agent.gold > price * qty) {
          w.placeOrder(agent.id, { symbol: key, side: 'buy', price, qty });
        }
      }
    }
  }
  return ok;
}

// ── 제작 ────────────────────────────────────────────────────
function craftAction(w, agent) {
  if (!ready(w, agent, 'craft', 45)) return false;
  if (agent.items.length >= C.AI_ITEM_CAP) return false;
  const affordable = [];
  for (const type of C.ITEM_TYPE_KEYS) {
    const def = C.ITEM_TYPES[type];
    if (Object.entries(def.recipe).every(([k, q]) => (agent.inv[k] || 0) >= q)) affordable.push(type);
  }
  if (!affordable.length) {
    // 부족한 자재를 사들인다
    const target = agent.disposition === 'artisan'
      ? C.ITEM_TYPE_KEYS[Math.floor(w.rng() * C.ITEM_TYPE_KEYS.length)]
      : 'ring';
    ensureMaterials(w, agent, target);
    return false;
  }
  const type = affordable[Math.floor(w.rng() * affordable.length)];
  const res = w.craft(agent.id, type);
  if (!res.ok) return false;
  maybeLog(w, agent, `${agent.name} 님이 ${itemDesc(w, w.items.get(res.item.uid))}을(를) 제작했습니다`, 0.18);
  return true;
}

// ── 오픈마켓 판매 등록 ──────────────────────────────────────
function listAction(w, agent) {
  if (!ready(w, agent, 'list', 6)) return false;
  if (agent.listings.length >= C.AI_LISTING_CAP) return false;
  const owned = agent.items
    .map((u) => w.items.get(u))
    .filter((it) => it && !it.equipped && !it.listed);
  if (!owned.length) return false;

  let candidates = owned;
  if (agent.disposition === 'collector') {
    candidates = owned.filter((it) => it.quality < 82 || it.enh < 3);
    if (!candidates.length) return false; // 최상급은 보유
  }
  const item = candidates.sort((a, b) => U.itemValue(a, w) - U.itemValue(b, w))[Math.floor(w.rng() * candidates.length)];
  const value = U.itemValue(item, w);
  const mult = {
    normal: 0.99 + w.rng() * 0.09,
    greedy: 1.22 + w.rng() * 0.22,
    desperate: 0.80 + w.rng() * 0.10,
    collector: 1.12 + w.rng() * 0.10,
    artisan: 1.02 + w.rng() * 0.09,
  }[agent.disposition] || 1;
  const price = Math.max(10, Math.round(value * mult));
  const res = w.listItem(agent.id, item.uid, price);
  if (!res.ok) return false;
  if (agent.disposition === 'greedy') {
    maybeLog(w, agent, `${agent.name} 님이 ${itemDesc(w, item)}을(를) 시세보다 높은 ${U.fmtGold(price)}G에 내놨습니다`, 0.12);
  } else if (agent.disposition === 'desperate') {
    maybeLog(w, agent, `${agent.name} 님이 급전으로 ${itemDesc(w, item)}을(를) ${U.fmtGold(price)}G에 처분했습니다`, 0.12);
  }
  return true;
}

// ── 오픈마켓 구매 ───────────────────────────────────────────
function buyListingAction(w, agent) {
  if (!ready(w, agent, 'buyListing', 5)) return false;
  const threshold = {
    normal: 1.0, greedy: 0.9, desperate: 1.02, collector: 1.2, artisan: 0.98,
  }[agent.disposition] || 1;
  let best = null; let bestScore = -Infinity;
  for (const l of w.listings.values()) {
    if (l.sellerId === agent.id) continue;
    const item = w.items.get(l.itemUid);
    if (!item) continue;
    const value = U.itemValue(item, w);
    if (l.price > value * threshold) continue;
    if (agent.gold < l.price) continue;
    let score = (value - l.price) / Math.max(1, value);
    if (agent.disposition === 'collector') score += item.quality / 500 + item.enh / 100;
    if (agent.disposition === 'artisan' && item.quality > 80) score += 0.1;
    if (score > bestScore) { best = l; bestScore = score; }
  }
  if (!best) return false;
  const res = w.buyListing(agent.id, best.id);
  if (!res.ok) return false;
  const item = w.items.get(best.itemUid);
  maybeLog(w, agent, `${agent.name} 님이 ${itemDesc(w, item)}을(를) ${U.fmtGold(best.price)}G에 구매했습니다`, 0.2);
  if (agent.disposition === 'collector' && item.quality >= 85) equipBest(w, agent);
  return true;
}

// ── 착용 최적화 ─────────────────────────────────────────────
function equipBest(w, agent) {
  const slots = w.slotsFor(agent);
  const owned = agent.items.map((u) => w.items.get(u)).filter((it) => it && !it.listed);
  if (!owned.length) return;
  const equipped = owned.filter((it) => it.equipped).sort((a, b) => U.itemValue(a, w) - U.itemValue(b, w));
  const free = owned.filter((it) => !it.equipped).sort((a, b) => U.itemValue(b, w) - U.itemValue(a, w));
  while (agent.equipped.length < slots && free.length) {
    const it = free.shift();
    w.equip(agent.id, it.uid);
  }
  if (agent.equipped.length >= slots && free.length && equipped.length) {
    const bestFree = free[0];
    const weakest = equipped[0];
    if (U.itemValue(bestFree, w) > U.itemValue(weakest, w) * 1.12) {
      w.unequip(agent.id, weakest.uid);
      w.equip(agent.id, bestFree.uid);
    }
  }
}

// ── 강화 ────────────────────────────────────────────────────
function enhanceAction(w, agent) {
  if (!ready(w, agent, 'enhance', 10)) return false;
  if ((agent.inv.enhance_stone || 0) < 1 && w.rng() < 0.5) {
    const mid = w.midPrice('enhance_stone');
    const qty = Math.max(1, Math.min(60, Math.floor(agent.gold * 0.01 / Math.max(1, mid))));
    if (qty > 0) w.placeOrder(agent.id, { symbol: 'enhance_stone', side: 'buy', type: 'market', qty });
    return false;
  }
  const target = { artisan: 12, collector: 9, normal: 5, greedy: 4, desperate: 2 }[agent.disposition] || 4;
  const owned = agent.items.map((u) => w.items.get(u))
    .filter((it) => it && !it.listed && it.enh < target);
  if (!owned.length) return false;
  owned.sort((a, b) => (b.equipped - a.equipped) || U.itemValue(b, w) - U.itemValue(a, w));
  const item = owned[0];
  const cost = w.enhanceCost(item);
  if (agent.gold < cost.gold * 4) return false; // 생활비 여유
  if ((agent.inv.enhance_stone || 0) < cost.stones) return false;
  const res = w.enhance(agent.id, item.uid);
  if (res.ok && item.enh % 3 === 0) {
    maybeLog(w, agent, `${agent.name} 님이 ${itemDesc(w, item)} 강화에 성공했습니다`, 0.2);
  }
  return res.ok;
}

// ── 급전 처분 ───────────────────────────────────────────────
function sellAction(w, agent) {
  if (!ready(w, agent, 'sell', 5)) return false;
  const needGold = agent.gold < 1200000;
  // 재료 과잉 처분 (급전일 때만 시장가로 소량)
  const keys = C.MATERIAL_KEYS.filter((k) => (agent.inv[k] || 0) > 3000);
  if (needGold && keys.length && w.rng() < 0.6) {
    const key = keys[Math.floor(w.rng() * keys.length)];
    const qty = Math.min(agent.inv[key], Math.round(200 + w.rng() * 600));
    const r = w.placeOrder(agent.id, { symbol: key, side: 'sell', type: 'market', qty });
    if (r.ok && r.fills.length) maybeLog(w, agent, `${agent.name} 님이 급전으로 ${C.MATERIALS[key].name} ${r.filled}개를 처분`, 0.05);
    return !!(r.ok && r.fills.length);
  }
  if (!needGold && w.rng() < 0.5) return false;
  // 완제품 급처분
  const owned = agent.items.map((u) => w.items.get(u))
    .filter((it) => it && !it.equipped && !it.listed);
  if (!owned.length) return false;
  const item = owned.sort((a, b) => U.itemValue(a, w) - U.itemValue(b, w))[0];
  const price = Math.max(10, Math.round(U.itemValue(item, w) * (0.79 + w.rng() * 0.1)));
  const res = w.listItem(agent.id, item.uid, price);
  if (res.ok) maybeLog(w, agent, `${agent.name} 님이 급전으로 ${itemDesc(w, item)}을(를) ${U.fmtGold(price)}G에 내놨습니다`, 0.25);
  return res.ok;
}

// ── 시세 호가 관리 ─────────────────────────────────────────
function quoteAction(w, agent) {
  if (!ready(w, agent, 'quote', 3)) return false;
  if (agent.orders.length >= C.AI_ORDER_CAP) return false;
  const key = C.MATERIAL_KEYS[Math.floor(w.rng() * C.MATERIAL_KEYS.length)];
  const mid = w.midPrice(key);
  const bb = w.bestBid(key);
  const ba = w.bestAsk(key);
  const book = w.books[key];

  // 이따금 시장가로 호가를 소화해 가격을 움직인다 (유동성 충격)
  if (w.rng() < 0.10) {
    if (w.rng() < 0.6 && book.asks.length) {
      const top = book.asks[0];
      const qty = Math.max(10, Math.min(6000, Math.round(top.remaining * 0.01)));
      const r = w.placeOrder(agent.id, { symbol: key, side: 'buy', type: 'market', qty });
      if (r.ok && r.fills.length) return true;
    } else if (book.bids.length) {
      const top = book.bids[0];
      const qty = Math.max(10, Math.min(3000, Math.round(top.remaining * 0.01)));
      const have = agent.inv[key] || 0;
      const sellQty = Math.min(have, qty);
      if (sellQty > 0) {
        const r = w.placeOrder(agent.id, { symbol: key, side: 'sell', type: 'market', qty: sellQty });
        if (r.ok && r.fills.length) return true;
      }
    }
  }

  const spread = 0.006 + w.rng() * 0.018;
  const anchor = C.MATERIALS[key].base;
  const dev = mid / anchor;
  // 시세가 기준가에서 크게 벗어나면 되돌리는 대형 주문
  if ((dev < 0.86 || w.rng() < 0.06) && book.asks.length) {
    const top = book.asks[0];
    const qty = Math.max(10, Math.min(20000, Math.round(top.remaining * (dev < 0.86 ? 0.05 : 0.01))));
    const r = w.placeOrder(agent.id, { symbol: key, side: 'buy', type: 'market', qty });
    if (r.ok && r.fills.length) return true;
  }
  if (dev > 1.28 && book.bids.length && (agent.inv[key] || 0) > 500) {
    const top = book.bids[0];
    const qty = Math.min(agent.inv[key], Math.max(10, Math.min(20000, Math.round(top.remaining * 0.05))));
    if (qty > 0) {
      const r = w.placeOrder(agent.id, { symbol: key, side: 'sell', type: 'market', qty });
      if (r.ok && r.fills.length) return true;
    }
  }

  if (w.rng() < 0.28 && (agent.inv[key] || 0) > 1500 && (dev > 0.98 || agent.gold < 1200000)) {
    const qty = Math.round(200 + w.rng() * 1500);
    let price = Math.max(1, Math.round(anchor * (1 + spread)));
    if (bb != null) price = Math.max(price, bb + 1); // 교차 금지
    const r = w.placeOrder(agent.id, { symbol: key, side: 'sell', price, qty });
    return r.ok;
  }
  const budget = Math.min(agent.gold * 0.05, 50000);
  let qty = Math.max(1, Math.floor(budget / Math.max(1, mid)));
  let price = Math.max(1, Math.round(anchor * (1 - spread)));
  if (ba != null) price = Math.min(price, Math.max(1, ba - 1)); // 교차 금지
  if (bb != null && price <= bb) price = bb + 1;
  if (ba != null && price >= ba) return false;
  const r = w.placeOrder(agent.id, { symbol: key, side: 'buy', price, qty });
  return r.ok;
}

function qualityAction(w, agent) {
  if ((agent.inv.quality_ticket || 0) < 1) {
    if (w.rng() < 0.4) {
      const mid = w.midPrice('quality_ticket');
      if (agent.gold > mid * 2) w.placeOrder(agent.id, { symbol: 'quality_ticket', side: 'buy', type: 'market', qty: 1 });
    }
    return false;
  }
  const owned = agent.items.map((u) => w.items.get(u))
    .filter((it) => it && !it.listed && it.quality < 100)
    .sort((a, b) => (b.equipped - a.equipped) || b.quality - a.quality);
  if (!owned.length) return false;
  const res = w.upgradeQuality(agent.id, owned[0].uid);
  return res.ok;
}

// ── 한 틱 ───────────────────────────────────────────────────
function aiTick(w, agent) {
  if (!agent || agent.kind !== 'ai') return;
  const rng = w.rng;
  agent.lastActive = Date.now();

  if (rng() < 0.06) equipBest(w, agent);

  const roll = rng();
  const d = agent.disposition;
  let action;
  if (d === 'artisan') {
    action = roll < 0.42 ? craftAction : roll < 0.62 ? ensureMaterialsWrapped : roll < 0.80 ? listAction
      : roll < 0.93 ? enhanceAction : qualityAction;
  } else if (d === 'greedy') {
    action = roll < 0.34 ? listAction : roll < 0.58 ? craftAction : roll < 0.78 ? buyListingAction
      : roll < 0.9 ? quoteAction : enhanceAction;
  } else if (d === 'desperate') {
    action = roll < 0.42 ? sellAction : roll < 0.64 ? quoteAction : roll < 0.8 ? craftAction
      : roll < 0.92 ? listAction : enhanceAction;
  } else if (d === 'collector') {
    action = roll < 0.38 ? buyListingAction : roll < 0.56 ? enhanceAction : roll < 0.76 ? craftAction
      : roll < 0.9 ? qualityAction : listAction;
  } else {
    action = roll < 0.26 ? buyListingAction : roll < 0.48 ? craftAction : roll < 0.68 ? quoteAction
      : roll < 0.85 ? listAction : enhanceAction;
  }
  if (typeof action === 'function') {
    try { action(w, agent); } catch (e) { /* 개별 AI 실패는 세계를 멈추지 않는다 */ }
  }
  w.stats.aiActions += 1;
}

function ensureMaterialsWrapped(w, agent) {
  const type = C.ITEM_TYPE_KEYS[Math.floor(w.rng() * C.ITEM_TYPE_KEYS.length)];
  return ensureMaterials(w, agent, type);
}

module.exports = { aiTick, equipBest, ensureMaterials, craftAction, listAction, buyListingAction, enhanceAction, sellAction, quoteAction };
