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
    // 희귀 재료(T6·T7)는 한 번에 몇 개만 — 큰손 한 명이 호가창을 통째로 쓸어 담지 않게 한다
    const lotCap = (C.MATERIALS[key] && C.MATERIALS[key].tier >= 6) ? 3 : Infinity;
    const canBuy = Math.min(missing, lotCap, Math.floor(allowance / Math.max(1, mid)));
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

// ── 제작 · 대상 선택 ───────────────────────────
// 레시피 원가(기준가 합) — 목표로 삼을 만한 완제품인지 판단한다.
// 초월 유물처럼 재료만 수억~수십억 G가 넘는 물건을 4백 명 AI가 한꺼번에 사재기하지 않도록,
// 자기 자금 대비 배율(성향별) 안에서 감당할 수 있는 대상만 노린다. 기존 물건은 영향 없음.
const AI_TARGET_FLOOR = 5000000; // 기존 상위 장신구(성유물·성좌의 왕관 등)는 예전처럼 계속 노린다
const RECIPE_COST = {};
function recipeCost(type) {
  if (RECIPE_COST[type] != null) return RECIPE_COST[type];
  const def = C.ITEM_TYPES[type];
  let sum = 0;
  for (const [k, q] of Object.entries(def.recipe)) sum += q * ((C.MATERIALS[k] && C.MATERIALS[k].base) || 0);
  RECIPE_COST[type] = sum;
  return sum;
}
function targetPool(agent) {
  // 성향별 장기 목표 배율 — 부자형·수집형·전문 제작형은 수억~수십억 G 초월 유물도
  // 당장 전액을 못 내더라도 재료를 오래 모아 완성한다(한 번에 쓰는 돈은 예산 비율로 제한).
  const mult = { rich: 2.5, collector: 1.5, artisan: 1.2 }[agent.disposition] || C.AI_CRAFT_COST_CAP;
  const cap = Math.max(agent.gold * mult, AI_TARGET_FLOOR);
  const pool = C.ITEM_TYPE_KEYS.filter((t) => recipeCost(t) <= cap);
  return pool.length ? pool : ['ring'];
}

// 상위 완제품 위주로 목표를 고른다 (bias가 클수록 기본가 높은 쪽)
function pickTargetType(w, agent, bias = 0.5, pool = null) {
  const keys = (pool && pool.length ? pool : C.ITEM_TYPE_KEYS)
    .slice().sort((a, b) => C.ITEM_TYPES[a].base - C.ITEM_TYPES[b].base);
  const f = Math.pow(w.rng(), 1 / Math.max(0.2, bias * 2));
  return keys[Math.min(keys.length - 1, Math.floor(f * keys.length))];
}

// ── 제작 ────────────────────────────────────────────────────
function craftAction(w, agent) {
  // 제작 빈도 — 만드는 게 본업인 전문 제작형이 가장 자주, 부자형·수집형도 자주 만든다.
  const craftEvery = agent.disposition === 'artisan' ? 8 : agent.disposition === 'rich' ? 14
    : agent.disposition === 'collector' ? 18 : 22;
  if (!ready(w, agent, 'craft', craftEvery)) return false;
  if (agent.items.length >= C.AI_ITEM_CAP) return false;
  const affordable = [];
  for (const type of C.ITEM_TYPE_KEYS) {
    const def = C.ITEM_TYPES[type];
    if (Object.entries(def.recipe).every(([k, q]) => (agent.inv[k] || 0) >= q)) affordable.push(type);
  }
  if (!affordable.length) {
    // 부족한 자재를 사들인다 (전문 제작형·부자형은 상위 완제품을 노린다)
    const target = agent.disposition === 'rich'
      ? pickTargetType(w, agent, 0.9, targetPool(agent))
      : agent.disposition === 'artisan'
        ? pickTargetType(w, agent, 0.6, targetPool(agent))
        : 'ring';
    ensureMaterials(w, agent, target, agent.disposition === 'rich' ? 0.25 : 0.4);
    return false;
  }
  const type = agent.disposition === 'rich'
    ? pickTargetType(w, agent, 0.9, affordable)
    : agent.disposition === 'artisan'
      ? pickTargetType(w, agent, 0.55, affordable)
      : affordable[Math.floor(w.rng() * affordable.length)];
  const res = w.craft(agent.id, type);
  if (!res.ok) return false;
  maybeLog(w, agent, `${agent.name} 님이 ${itemDesc(w, w.items.get(res.item.uid))}을(를) 제작했습니다`, 0.18);
  return true;
}

// ── 오픈마켓 판매 등록 ──────────────────────────────────────
function listAction(w, agent) {
  // 출품 빈도 — 모두 자주 내놓아 오픈마켓이 계속 돌아가게 (제작형·부자형은 더 자주)
  const listEvery = agent.disposition === 'artisan' ? 2 : agent.disposition === 'rich' ? 3 : 4;
  if (!ready(w, agent, 'list', listEvery)) return false;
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
    rich: 1.14 + w.rng() * 0.12,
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
// "바로바로 팔리게" — AI들은 2초마다 매물을 훑고, 성능 대비 적정가 매물은 바로 집어간다.
// 사람이 올린 매물은 점수에 가산해 먼저 눈에 들어오게 한다(값이 적정가 근처일 때만).
function buyListingAction(w, agent) {
  if (!ready(w, agent, 'buyListing', 2)) return false;
  const threshold = {
    normal: 1.12, greedy: 1.00, desperate: 1.12, collector: 1.35, artisan: 1.10, rich: 1.30,
  }[agent.disposition] || 1.08;
  // 전체 매물을 매번 다시 계산하지 않고, 틱마다 한 번 만든 '가성비 순' 창을 본다(사람 매물 포함).
  const watch = w.listingWatch();
  let bought = 0;
  const skip = new Set();
  // 부자형은 한 번에 여러 점을 크게 담는다 (자금이 넉넉하다)
  const passes = agent.disposition === 'rich' ? 6 : 3;
  for (let pass = 0; pass < passes; pass++) {
    let best = null; let bestScore = -Infinity;
    for (const row of watch) {
      const l = row.l;
      if (l.sellerId === agent.id || skip.has(l.id) || !w.listings.has(l.id)) continue;
      const item = row.item;
      const value = row.value;
      if (l.price > value * threshold) continue;
      if (agent.gold < l.price) continue;
      let score = (value - l.price) / Math.max(1, value);
      if (agent.disposition === 'collector') score += item.quality / 500 + item.enh / 100;
      if (agent.disposition === 'artisan' && item.quality > 80) score += 0.1;
      // 부자형은 '싸고 좋은 것'보다 '비싸고 최고인 것'에 돈을 쓴다
      if (agent.disposition === 'rich') score += Math.min(0.9, value / 4000000) + item.quality / 260 + item.enh / 80;
      const seller = w.players.get(l.sellerId);
      if (seller && seller.kind === 'human') score += 0.10;
      if (score > bestScore) { best = row; bestScore = score; }
    }
    if (!best) break;
    const bestItem = w.items.get(best.l.itemUid);
    if (!bestItem) { skip.add(best.l.id); continue; }
    const bestPrice = best.l.price;
    skip.add(best.l.id);
    const res = w.buyListing(agent.id, best.l.id);
    if (!res.ok) break;
    bought += 1;
    maybeLog(w, agent, `${agent.name} 님이 ${itemDesc(w, bestItem)}을(를) ${U.fmtGold(bestPrice)}G에 구매했습니다`, 0.2);
    if (agent.disposition === 'collector' && bestItem.quality >= 85) equipBest(w, agent);
    if (agent.disposition === 'rich' && (bestItem.quality >= 88 || bestItem.enh >= 6)) equipBest(w, agent);
  }
  return bought > 0;
}

// ── 길드 승급 이적 ───────────────────────────────────────────
// 장착한 장신구로 명성이 오르면 자기 명성에 맞는 가장 높은 길드로 옮긴다.
// 상위 길드는 슬롯이 넓어 더 많이 장착하고, 그게 다시 명성을 올리는 성장 고리가 된다.
function guildAction(w, agent) {
  if (!ready(w, agent, 'guild', 12)) return false;
  const cur = w.guildOf(agent);
  const rep = w.reputationOf(agent);
  const best = [...C.GUILDS].reverse().find((g) => rep >= g.minRep);
  if (!best) return false;
  if (cur && best.tier <= cur.tier) return false;
  const res = w.joinGuild(agent.id, best.id);
  if (!res.ok) return false;
  // 피드에는 상위 길드(Lv.4+) 승급만 남긴다 — 초기 길드 가입까지 쏟아지면 거래 피드가 밀린다.
  if (best.tier >= 4) w.log(`${agent.name} 님이 명성 ${rep.toLocaleString('ko-KR')}으로 ${best.name}(Lv.${best.tier})에 승급했습니다`, 'guild', agent.name);
  if (cur) equipBest(w, agent);
  return true;
}

// ── 착용 최적화 ─────────────────────────────────────────────
// 다음 길드까지 조금만 남았으면 명성 높은 장신구를 우선 착용한다(승급을 노리는 선택).
function equipBest(w, agent) {
  const slots = w.slotsFor(agent);
  const owned = agent.items.map((u) => w.items.get(u)).filter((it) => it && !it.listed);
  if (!owned.length) return;
  const cur = w.guildOf(agent);
  const next = C.GUILDS.find((g) => g.tier > (cur ? cur.tier : 0));
  const chasing = !!(next && w.reputationOf(agent) >= next.minRep * 0.65);
  // 명성 장신구를 항상 조금은 챙기고, 다음 길드가 가까우면 더 무겁게 본다.
  const repWeight = chasing ? 600 : 120;
  const scoreOf = (it) => U.itemValue(it, w) + U.itemReputation(it) * repWeight;
  const equipped = owned.filter((it) => it.equipped).sort((a, b) => scoreOf(a) - scoreOf(b));
  const free = owned.filter((it) => !it.equipped).sort((a, b) => scoreOf(b) - scoreOf(a));
  while (agent.equipped.length < slots && free.length) {
    const it = free.shift();
    w.equip(agent.id, it.uid);
  }
  if (agent.equipped.length >= slots && free.length && equipped.length) {
    const bestFree = free[0];
    const weakest = equipped[0];
    if (scoreOf(bestFree) > scoreOf(weakest) * 1.12) {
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
  const target = { artisan: 18, collector: 14, normal: 9, greedy: 8, desperate: 5, rich: 25 }[agent.disposition] || 6;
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
  // 재료 과잉 처분 (급전일 때만 시장가로 소량) — 수량이 아니라 금액 기준
  const keys = C.MATERIAL_KEYS.filter((k) => (agent.inv[k] || 0) > 0 && (agent.inv[k] || 0) * w.midPrice(k) > 180000);
  if (needGold && keys.length && w.rng() < 0.6) {
    const key = keys[Math.floor(w.rng() * keys.length)];
    const priced = Math.max(1, w.midPrice(key));
    const qty = Math.min(agent.inv[key], Math.max(1, Math.round((40000 + w.rng() * 160000) / priced)));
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

// ── 시장가 공격 ────────────────────────────────────────────
// 파동 방향으로 호가를 훑으며 실제 가격을 밀어낸다. 파동이 세면 여러 단계를 한 번에 뚫는다.
function attackOne(w, agent, key, dir, lvl) {
  const book = w.books[key];
  if (!book) return false;
  const side = dir > 0 ? 'buy' : dir < 0 ? 'sell' : (w.rng() < 0.5 ? 'buy' : 'sell');
  const opp = side === 'buy' ? book.asks : book.bids;
  if (!opp.length) return false;
  const strong = dir !== 0 && w.rng() < 0.5;
  const levels = strong ? 3 + Math.floor(w.rng() * 8) : 1;
  let avail = 0;
  for (let i = 0; i < Math.min(levels, opp.length); i++) avail += Math.max(0, opp[i].remaining);
  if (avail <= 0) return false;
  let qty = Math.max(1, Math.round(avail * (0.35 + w.rng() * 0.95)));
  if (side === 'buy') {
    const px = w.bestAsk(key) || w.midPrice(key);
    qty = Math.min(qty, Math.floor(agent.gold / Math.max(1, px)));
    if (qty < 1) return false;
    const r = w.placeOrder(agent.id, { symbol: key, side: 'buy', type: 'market', qty });
    if (r.ok && r.fills.length >= 3) {
      maybeLog(w, agent, `${agent.name} 님이 ${C.MATERIALS[key].name} ${r.fills.length}개 호가를 훑으며 ${r.filled}개를 담았습니다`, 0.1);
    }
    return !!(r.ok && r.fills.length);
  }
  qty = Math.min(qty, agent.inv[key] || 0);
  if (qty < 1) return false;
  const r = w.placeOrder(agent.id, { symbol: key, side: 'sell', type: 'market', qty });
  if (r.ok && r.fills.length >= 3) {
    maybeLog(w, agent, `${agent.name} 님이 ${C.MATERIALS[key].name} ${r.filled}개를 시장가로 덜어냈습니다`, 0.1);
  }
  return !!(r.ok && r.fills.length);
}

// ── 거래 대상 ─────────────────────────────────────────────
// AI마다 주로 담당하는 재료 2~3종을 정해 호가를 꾸준히 관리한다.
function focusSymbols(agent) {
  if (Array.isArray(agent.focus) && agent.focus.length) {
    const ok = agent.focus.filter((k) => C.MATERIALS[k]);
    if (ok.length) return ok;
  }
  const keys = C.MATERIAL_KEYS;
  let h = 0;
  for (const ch of String(agent.id)) h = (h * 31 + ch.charCodeAt(0)) % 99991;
  const out = [];
  for (let i = 0; i < 5; i++) out.push(keys[(h + i * 5) % keys.length]);
  agent.focus = [...new Set(out)];
  return agent.focus;
}

function pickSymbol(w, agent) {
  // 부자형은 비싼 상위 재료(T5·T6)를 주로 다룬다
  if (agent.disposition === 'rich' && w.rng() < 0.7) {
    const hi = C.MATERIAL_KEYS.filter((k) => C.MATERIALS[k].tier >= 5);
    if (hi.length) return hi[Math.floor(w.rng() * hi.length)];
  }
  const f = focusSymbols(agent);
  if (f.length && w.rng() < 0.8) return f[Math.floor(w.rng() * f.length)];
  return C.MATERIAL_KEYS[Math.floor(w.rng() * C.MATERIAL_KEYS.length)];
}

// 주문 상한에 닿았을 때 담당 종목에서 가장 오래된 호가를 회수한다
function ensureOrderRoom(w, agent, symbol) {
  if (agent.orders.length < C.AI_ORDER_CAP) return true;
  const open = agent.orders.map((id) => w.orders.get(id)).filter((o) => o && o.status === 'open');
  if (!open.length) { agent.orders = []; return true; }
  open.sort((a, b) => {
    const as = a.symbol === symbol ? 0 : 1;
    const bs = b.symbol === symbol ? 0 : 1;
    return as - bs || a.createdAt - b.createdAt;
  });
  w.cancelOrder(agent.id, open[0].id, true);
  return agent.orders.length < C.AI_ORDER_CAP;
}

function hasOwnOrder(w, agent, key, side, price) {
  for (const id of agent.orders) {
    const o = w.orders.get(id);
    if (o && o.status === 'open' && o.symbol === key && o.side === side && o.price === price) return true;
  }
  return false;
}

// ── 시세 호가 관리 ─────────────────────────────────────────
function quoteAction(w, agent) {
  if (!ready(w, agent, 'quote', 2)) return false;
  const key = pickSymbol(w, agent);
  const book = w.books[key];
  if (!book) return false;
  const def = C.MATERIALS[key];
  const lvl = w.bookLevelQty(key);
  const mid = w.midPrice(key);
  const bb = w.bestBid(key);
  const ba = w.bestAsk(key);
  const pulse = w.pulseOf(key);
  const pw = pulse.intensity || 0;
  const dir = pulse.dir || 0;
  const dev = mid / def.base;

  // 1) 파동 방향으로 시장가 공격 (파동이 셀수록 자주·크게)
  if (w.rng() < 0.22 + pw * 0.40) {
    if (attackOne(w, agent, key, dir, lvl)) return true;
  }

  // 2) 기준가에서 너무 벌어지면 되돌리는 대형 주문 (넓은 밴드 — 추세는 살린다)
  if (dev < 0.8 && book.asks.length) {
    let avail = 0;
    for (let i = 0; i < Math.min(5, book.asks.length); i++) avail += book.asks[i].remaining;
    let qty = Math.max(1, Math.round(avail * (0.2 + w.rng() * 0.4)));
    qty = Math.min(qty, Math.floor((agent.gold * 0.35) / Math.max(1, ba || mid)));
    if (qty > 0) {
      const r = w.placeOrder(agent.id, { symbol: key, side: 'buy', type: 'market', qty });
      if (r.ok && r.fills.length) return true;
    }
  }
  if (dev > 1.35 && book.bids.length && (agent.inv[key] || 0) > lvl) {
    let avail = 0;
    for (let i = 0; i < Math.min(5, book.bids.length); i++) avail += book.bids[i].remaining;
    let qty = Math.max(1, Math.round(avail * (0.2 + w.rng() * 0.45)));
    qty = Math.min(qty, agent.inv[key] || 0);
    if (qty > 0) {
      const r = w.placeOrder(agent.id, { symbol: key, side: 'sell', type: 'market', qty });
      if (r.ok && r.fills.length) return true;
    }
  }

  // 3) 좁은 스프레드의 지정가 래더 — 시세를 따라 촘촘하게 쌓는다
  const step = Math.max(1, Math.round(mid * 0.0022));
  const levels = 1 + (w.rng() < 0.45 ? 1 : 0);
  let placed = false;

  const wantBid = dir >= 0 ? w.rng() < 0.85 : w.rng() < 0.45;
  const budgetCap = agent.disposition === 'rich' ? 2000000 : 45000;
  if (wantBid) {
    const budget = Math.min(agent.gold * (agent.disposition === 'rich' ? 0.02 : 0.015), budgetCap);
    for (let i = 0; i < levels; i++) {
      if (budget < lvl) break;
      if (!ensureOrderRoom(w, agent, key)) break;
      let price = Math.round((bb != null ? bb : mid * 0.996) - i * step);
      price = Math.max(1, price);
      if (ba != null && price >= ba) price = Math.max(1, ba - 1);
      if (hasOwnOrder(w, agent, key, 'buy', price)) continue;
      const qty = Math.max(1, Math.round((lvl * (0.4 + w.rng() * 0.9)) * (0.7 + budget / budgetCap * 0.6)));
      if (agent.gold < price * qty) continue;
      const r = w.placeOrder(agent.id, { symbol: key, side: 'buy', price, qty });
      if (r.ok) placed = true;
    }
  }

  const wantAsk = dir <= 0 ? w.rng() < 0.85 : w.rng() < 0.45;
  if (wantAsk && (agent.inv[key] || 0) > 0) {
    for (let i = 0; i < levels; i++) {
      if (!ensureOrderRoom(w, agent, key)) break;
      let price = Math.round((ba != null ? ba : mid * 1.004) + i * step);
      if (bb != null && price <= bb) price = bb + 1;
      if (hasOwnOrder(w, agent, key, 'sell', price)) continue;
      // 시세가 폭락 중이면 던지지 않고 버틴다 (재고가 아주 많을 때만 소량)
      if (dev < 0.92 && (agent.inv[key] || 0) < lvl * 60) continue;
      const qty = Math.max(1, Math.round(lvl * (0.35 + w.rng() * 0.95)));
      if ((agent.inv[key] || 0) < qty) break;
      const r = w.placeOrder(agent.id, { symbol: key, side: 'sell', price, qty });
      if (r.ok) placed = true;
    }
  }
  return placed;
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

  if (rng() < 0.10) equipBest(w, agent);

  // 길드 승급 — 명성이 오르면 상위 길드(Lv.4~12)로 이적한다
  if (rng() < 0.12) {
    try { guildAction(w, agent); } catch (e) { /* 개별 AI 실패는 격리 */ }
  }

  // 모든 AI가 담당 재료의 호가를 꾸준히 관리한다 (얇은 호가창이 비지 않도록)
  if (rng() < 0.8) {
    try { quoteAction(w, agent); } catch (e) { /* 개별 AI 실패는 격리 */ }
  }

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
  } else if (d === 'rich') {
    // 부자형(큰손) — 비싼 매물·희귀 재료를 싹쓸이하고, 최상위 장신구 제작·고강화로 승급을 노린다
    action = roll < 0.30 ? buyListingAction : roll < 0.50 ? craftAction : roll < 0.68 ? ensureMaterialsWrapped
      : roll < 0.82 ? enhanceAction : roll < 0.93 ? qualityAction : quoteAction;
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
  const bias = agent.disposition === 'rich' ? 0.85 : agent.disposition === 'artisan' ? 0.55 : 0.35;
  const type = pickTargetType(w, agent, bias, targetPool(agent));
  return ensureMaterials(w, agent, type, agent.disposition === 'rich' ? 0.25 : 0.4);
}

module.exports = { aiTick, equipBest, ensureMaterials, craftAction, listAction, buyListingAction, enhanceAction, sellAction, quoteAction, guildAction };
