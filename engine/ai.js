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
// "AI의 물건 구하는 속도를 빠르게" — 성향별로 한 번에 담는 양을 크게 올렸다.
// 특히 부자형·제작형은 T6·T7 재료도 수십 개씩 한 번에 사서, 상위 유물을 실제로 완성한다.
const TIER6_LOT = { rich: 60, artisan: 24, collector: 16, greedy: 8, normal: 6, desperate: 4 };
function ensureMaterials(w, agent, type, budgetRatio = 0.4) {
  const def = C.ITEM_TYPES[type];
  if (!def) return false;
  let ok = true;
  const d = agent.disposition;
  // 한 번에 너무 많은 종목을 주문하지 않는다 — 44종 레시피를 매번 전부 주문하면 1초 틱이 무거워진다.
  // (높은 티어부터 채워, 상위 유물에 필요한 희귀 재료가 먼저 모이게 한다)
  const missingRows = Object.entries(def.recipe)
    .filter(([key, need]) => (agent.inv[key] || 0) < need)
    .sort((a, b) => ((C.MATERIALS[b[0]] || {}).tier || 0) - ((C.MATERIALS[a[0]] || {}).tier || 0))
    .slice(0, 20);
  for (const [key, need] of missingRows) {
    const have = agent.inv[key] || 0;
    if (have >= need) continue;
    const missing = need - have;
    const mid = w.midPrice(key);
    const allowance = Math.max(0, agent.gold * budgetRatio);
    // 희귀 재료(T6·T7)도 성향별 한도만큼 한 번에 산다 — 큰손 한 명이 호가창을 통째로 쓸지 않게 상한은 둔다
    const tier = (C.MATERIALS[key] && C.MATERIALS[key].tier) || 0;
    const lotCap = tier >= 6 ? (TIER6_LOT[d] || 6) : Infinity;
    let canBuy = Math.min(missing, lotCap, Math.floor(allowance / Math.max(1, mid)));
    // T6·T7은 세계 전체 분당 한도 안에서만 산다 (한 명이 세계 재고를 쓸어 담지 않게)
    if (tier >= 6 && canBuy > 0) canBuy = w.takeTierBudget(key, canBuy);
    if (canBuy > 0) {
      w.placeOrder(agent.id, { symbol: key, side: 'buy', type: 'market', qty: canBuy });
      maybeLog(w, agent, `${agent.name} 님이 ${C.MATERIALS[key].name} ${canBuy}개를 시장가로 매수했습니다`, 0.04);
    }
    if ((agent.inv[key] || 0) < need) {
      ok = false;
      // 남은 물량은 낮은 지정가로 예약해 둔다
      if (agent.orders.length < C.AI_ORDER_CAP) {
        const price = Math.max(1, Math.round(mid * 0.985));
        const qty = Math.max(1, Math.min(missing * 3, tier >= 6 ? lotCap * 4 : 4000));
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
const RECIPE_ENTRIES = {};
function recipeEntries(type) {
  let e = RECIPE_ENTRIES[type];
  if (!e) { e = Object.entries(C.ITEM_TYPES[type].recipe); RECIPE_ENTRIES[type] = e; }
  return e;
}
function recipeCost(type) {
  if (RECIPE_COST[type] != null) return RECIPE_COST[type];
  const def = C.ITEM_TYPES[type];
  let sum = 0;
  for (const [k, q] of Object.entries(def.recipe)) sum += q * ((C.MATERIALS[k] && C.MATERIALS[k].base) || 0);
  RECIPE_COST[type] = sum;
  return sum;
}
function targetPool(agent) {
  // 골드가 ±8% 안에서 움직이는 동안은 같은 목표 풀을 재사용한다 (42종 원가 비교를 매번 반복하지 않게).
  // 배치 제작으로 한 번에 여러 번 부르므로 캐시가 없으면 1초 틱이 무거워진다.
  const g = agent.gold || 0;
  if (agent._poolCache && agent._poolGold && g >= agent._poolGold * 0.92 && g <= agent._poolGold * 1.08) return agent._poolCache;
  const pool = buildTargetPool(agent);
  agent._poolGold = Math.max(1, g);
  agent._poolCache = pool;
  return pool;
}
function buildTargetPool(agent) {
  // 성향별 장기 목표 배율 — 부자형·수집형·전문 제작형은 수십억~수천억 G 절대 유물도
  // 당장 전액을 못 내더라도 재료를 오래 모아 완성한다(한 번에 쓰는 돈은 예산 비율로 제한).
  const mult = { rich: 14, artisan: 9, collector: 7, greedy: 3.2, normal: 2.6, desperate: 1.8 }[agent.disposition] || C.AI_CRAFT_COST_CAP;
  const cap = Math.max(agent.gold * mult, AI_TARGET_FLOOR);
  const pool = C.ITEM_TYPE_KEYS.filter((t) => recipeCost(t) <= cap);
  // 부자형·전문 제작형은 자금이 모자라도 최상위 유물(절대 유물 4종)을 항상 목표에 넣는다.
  // "모든 AI가 좋은 유물을 만들게, 특히 부자와 제작자" — 재료를 오래 모아 완성한다.
  if (agent.disposition === 'rich' || agent.disposition === 'artisan') {
    const top = C.ITEM_TYPE_KEYS.slice().sort((a, b) => recipeCost(b) - recipeCost(a)).slice(0, 4);
    for (const t of top) if (!pool.includes(t)) pool.push(t);
  } else if (agent.disposition === 'collector') {
    const top = C.ITEM_TYPE_KEYS.slice().sort((a, b) => recipeCost(b) - recipeCost(a)).slice(0, 8);
    if (!pool.some((t) => top.includes(t))) pool.push(top[top.length - 1]);
  }
  return pool.length ? pool : ['ring'];
}

// 상위 완제품 위주로 목표를 고른다 (bias가 클수록 기본가 높은 쪽)
function pickTargetType(w, agent, bias = 0.5, pool = null) {
  const keys = (pool && pool.length ? pool : C.ITEM_TYPE_KEYS)
    .slice().sort((a, b) => C.ITEM_TYPES[a].base - C.ITEM_TYPES[b].base);
  const f = Math.pow(w.rng(), 1 / Math.max(0.2, bias * 2));
  return keys[Math.min(keys.length - 1, Math.floor(f * keys.length))];
}

// 목표 고정 — 매번 다른 유물을 노리면 재료가 흩어져 아무것도 못 만든다.
// 한 번 정한 목표를 계속 파고들어(85%) 실제로 완성하게 한다.
function pickGoal(w, agent, bias, pool) {
  const p = pool || targetPool(agent);
  if (agent.craftGoal && p.includes(agent.craftGoal) && w.rng() < 0.85) return agent.craftGoal;
  agent.craftGoal = pickTargetType(w, agent, bias, p);
  return agent.craftGoal;
}

// ── 제작 ────────────────────────────────────────────────────
function craftAction(w, agent) {
  // 제작 빈도 — 만드는 게 본업인 전문 제작형이 가장 자주, 부자형도 크게 올렸다.
  // "AI의 돈이랑 물건 구하는 속도를 빠르게, 특히 물건 만들고 파는 애"
  // AURELIA 1.11 — 사용자 지정: 모든 AI의 유물 제작량을 4배로. 쿨다운을 1/4로 줄이고
  // 한 번에 여러 개를 만드는 배치 제작을 더했다(craftBatch).
  const craftEvery = agent.disposition === 'artisan' ? 1 : agent.disposition === 'rich' ? 1
    : agent.disposition === 'collector' ? 2 : agent.disposition === 'greedy' ? 2
      : agent.disposition === 'desperate' ? 3 : 3;
  const craftBatch = agent.disposition === 'artisan' || agent.disposition === 'rich' ? 5
    : agent.disposition === 'collector' ? 3 : 3;
  if (!ready(w, agent, 'craft', craftEvery)) return false;
  if (agent.items.length >= C.AI_ITEM_CAP) {
    // 보유 한도가 꽉 찼으면 가치가 낮은 장신구를 세계에서 정리하고 계속 만든다
    trimInventory(w, agent);
    return false;
  }
  const d = agent.disposition;
  const bias = d === 'rich' ? 1.0 : d === 'artisan' ? 0.9 : d === 'collector' ? 0.7 : 0.55;
  const ratio = d === 'rich' ? 0.4 : d === 'artisan' ? 0.35 : 0.4;
  let made = 0;
  for (let n = 0; n < craftBatch; n++) {
    if (agent.items.length >= C.AI_ITEM_CAP) { trimInventory(w, agent); break; }
    // 1) 성향별 '목표 유물'을 먼저 정한다 (부자형·제작형은 절대·영겁 유물까지)
    const target = pickGoal(w, agent, bias, targetPool(agent));
    if (!hasRecipe(agent, target)) {
      if (n > 0) break; // 두 번째부터는 재료가 딸리면 그만 만든다
      // 목표가 아직 안 되면 재료를 모은다. 가끔(25%)은 지금 만들 수 있는 것으로 현금을 만든다.
      if (w.rng() < 0.35) { ensureMaterials(w, agent, target, ratio); return false; }
      const cheap = affordableOf(agent);
      if (!cheap.length) { ensureMaterials(w, agent, target, ratio); return false; }
      const type = pickTargetType(w, agent, bias * 0.8, cheap);
      const res = w.craft(agent.id, type);
      if (!res.ok) return made > 0;
      made += 1;
      maybeLog(w, agent, `${agent.name} 님이 ${U.withEul(itemDesc(w, w.items.get(res.item.uid)))} 제작했습니다`, 0.06);
      continue;
    }
    // 2) 목표 유물 제작
    const res = w.craft(agent.id, target);
    if (!res.ok) break;
    made += 1;
    const def = C.ITEM_TYPES[target];
    maybeLog(w, agent, `${agent.name} 님이 ${U.withEul(itemDesc(w, w.items.get(res.item.uid)))} 제작했습니다`, def.rarity >= 6 ? 0.6 : 0.08);
    if (!hasRecipe(agent, target)) break;
  }
  return made > 0;
}

function hasRecipe(agent, type) {
  for (const [k, q] of recipeEntries(type)) if ((agent.inv[k] || 0) < q) return false;
  return true;
}

function affordableOf(agent) {
  const out = [];
  for (const type of C.ITEM_TYPE_KEYS) {
    let can = true;
    for (const [k, q] of recipeEntries(type)) {
      if ((agent.inv[k] || 0) < q) { can = false; break; }
    }
    if (can) out.push(type);
  }
  return out;
}

// 보유 한도가 찼을 때: 가치가 낮은 장신구(착용·등록 제외)를 정리해 자리를 만든다.
// AI가 만든 잡템이 세계에 영원히 쌓여 상위 유물 제작을 막는 것을 방지한다.
function trimInventory(w, agent) {
  const cap = C.AI_ITEM_CAP_BY_DISPO[agent.disposition] || C.AI_ITEM_CAP;
  const rows = agent.items.map((u) => w.items.get(u)).filter((it) => it && !it.equipped && !it.listed);
  if (!rows.length) return 0;
  rows.sort((a, b) => U.itemValue(a, w) - U.itemValue(b, w));
  const excess = agent.items.length - Math.floor(cap * 0.65);
  let dropped = 0;
  for (let i = 0; i < rows.length && dropped < excess; i++) {
    const it = rows[i];
    w.items.delete(it.uid);
    agent.items = agent.items.filter((u) => u !== it.uid);
    dropped += 1;
  }
  if (dropped > 0) w.dirty = true;
  return dropped;
}

// ── 오픈마켓 판매 등록 ──────────────────────────────────────
function listAction(w, agent) {
  // 출품 빈도 — 모두 자주 내놓아 오픈마켓이 계속 돌아가게 (제작형·부자형은 거의 매번)
  const listEvery = agent.disposition === 'artisan' ? 1 : agent.disposition === 'rich' ? 2 : 3;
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
  // 최근에 만든 것 위주로 최대 60개만 본다 (수백 개 정렬로 틱이 무거워지지 않게).
  // 부자형·제작형은 그중 가장 값진 유물을 우선 출품해 상위 유물 거래가 활발해진다.
  let pool = candidates;
  if (pool.length > 60) pool = candidates.slice(-60);
  pool = pool.slice().sort((a, b) => U.itemValue(b, w) - U.itemValue(a, w));
  const luxury = agent.disposition === 'rich' || agent.disposition === 'artisan';
  const pickIdx = luxury
    ? (w.rng() < 0.6 ? 0 : Math.floor(w.rng() * Math.min(pool.length, 5)))
    : Math.floor(w.rng() * pool.length);
  const item = pool[pickIdx];
  const value = U.itemValue(item, w);
  const mult = {
    normal: 0.99 + w.rng() * 0.09,
    greedy: 1.22 + w.rng() * 0.22,
    desperate: 0.80 + w.rng() * 0.10,
    collector: 1.12 + w.rng() * 0.10,
    artisan: 1.08 + w.rng() * 0.12,
    rich: 1.20 + w.rng() * 0.16,
  }[agent.disposition] || 1;
  const price = Math.max(10, Math.round(value * mult));
  const res = w.listItem(agent.id, item.uid, price);
  if (!res.ok) return false;
  if (agent.disposition === 'greedy') {
    maybeLog(w, agent, `${agent.name} 님이 ${U.withEul(itemDesc(w, item))} 시세보다 높은 ${U.fmtGold(price)}G에 내놓았습니다`, 0.08);
  } else if (agent.disposition === 'desperate') {
    maybeLog(w, agent, `${agent.name} 님이 급한 자금 때문에 ${U.withEul(itemDesc(w, item))} ${U.fmtGold(price)}G에 내놨습니다`, 0.08);
  } else if (agent.disposition === 'rich' && value > 10000000000) {
    maybeLog(w, agent, `${agent.name} 님이 ${U.withEul(itemDesc(w, item))} ${U.fmtGold(price)}G에 내놓았습니다`, 0.3);
  }
  return true;
}

// ── 오픈마켓 구매 ───────────────────────────────────────────
// "바로바로 팔리게" — AI들은 거의 매초 매물을 훑고, 성능 대비 적정가 매물은 바로 집어간다.
// 부자형은 비싸고 좋은 최상위 유물을 사 모으는 데 돈을 쓴다(AURELIA 1.10).
function buyListingAction(w, agent) {
  const every = (agent.disposition === 'rich' || agent.disposition === 'artisan') ? 1 : 2;
  if (!ready(w, agent, 'buyListing', every)) return false;
  // 매물을 남겨 두는 쪽으로 조정 — 사고 싶은 것만 사서 오픈마켓이 늘 비어 보이지 않게(1.10)
  const baseThreshold = {
    normal: 1.10, greedy: 1.02, desperate: 1.08, collector: 1.30, artisan: 1.18, rich: 1.35,
  }[agent.disposition] || 1.08;
  // 전체 매물을 매번 다시 계산하지 않고, 틱마다 한 번 만든 '가성비 순' 창을 본다(사람 매물 포함).
  const watch = w.listingWatch();
  let bought = 0;
  const skip = new Set();
  // 부자형은 한 번에 여러 점을 크게 담는다 (자금이 넉넉하다)
  const passes = agent.disposition === 'rich' ? 5 : agent.disposition === 'collector' ? 5
    : agent.disposition === 'artisan' ? 4 : 3;
  for (let pass = 0; pass < passes; pass++) {
    let best = null; let bestScore = -Infinity;
    for (const row of watch) {
      const l = row.l;
      if (l.sellerId === agent.id || skip.has(l.id) || !w.listings.has(l.id)) continue;
      const item = row.item;
      const value = row.value;
      // 아주 비싼 유물(500억G 이상)은 살 때도 신중하게 — 매물이 생기자마자 사라지지 않게
      // (1.13 — 유물 가격 10배에 맞춰 기준도 10배로: 5,000억G 이상)
      const threshold = value > 50000000000 ? Math.min(baseThreshold, 1.10) : baseThreshold;
      if (l.price > value * threshold) continue;
      if (agent.gold < l.price) continue;
      let score = (value - l.price) / Math.max(1, value);
      if (agent.disposition === 'collector') score += item.quality / 500 + item.enh / 100;
      if (agent.disposition === 'artisan' && item.quality > 80) score += 0.1;
      // 부자형은 '싸고 좋은 것'보다 '비싸고 최고인 것'에 돈을 쓴다
      if (agent.disposition === 'rich') score += Math.min(0.9, value / 400000000) + item.quality / 260 + item.enh / 80;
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
    maybeLog(w, agent, `${agent.name} 님이 ${U.withEul(itemDesc(w, bestItem))} ${U.fmtGold(bestPrice)}G에 구매했습니다`, 0.06);
    if (agent.disposition === 'collector' && bestItem.quality >= 80) equipBest(w, agent);
    if (agent.disposition === 'rich' && (bestItem.quality >= 80 || bestItem.enh >= 5)) equipBest(w, agent);
    if (agent.disposition === 'artisan' && bestItem.quality >= 90) equipBest(w, agent);
  }
  return bought > 0;
}

// ── 길드 승급 이적 ───────────────────────────────────────────
// 장착한 장신구로 명성이 오르면 자기 명성에 맞는 가장 높은 길드로 옮긴다.
// 상위 길드는 슬롯이 넓어 더 많이 장착하고, 그게 다시 명성을 올리는 성장 고리가 된다.
function guildAction(w, agent) {
  if (!ready(w, agent, 'guild', 4)) return false;
  return promote(w, agent);
}

// 명성 조건을 채우면 즉시 상위 길드로 — 착용/강화/품질 상향 직후에도 호출된다.
function promote(w, agent) {
  const cur = w.guildOf(agent);
  const curTier = cur ? cur.tier : 0;
  if (curTier >= C.GUILDS.length) return false;
  const rep = w.reputationOf(agent);
  const best = [...C.GUILDS].reverse().find((g) => rep >= g.minRep);
  if (!best) return false;
  if (best.tier <= curTier) return false;
  const res = w.joinGuild(agent.id, best.id);
  if (!res.ok) return false;
  // 피드에는 상위 길드(Lv.4+) 승급만 남긴다 — 초기 길드 가입까지 쏟아지면 거래 피드가 밀린다.
  if (best.tier >= 4) w.log(`${agent.name} 님이 명성 ${rep.toLocaleString('ko-KR')}으로 ${best.name}(Lv.${best.tier})에 승급했습니다`, 'guild', agent.name);
  equipBest(w, agent);
  return true;
}

// ── 착용 최적화 ─────────────────────────────────────────────
// 다음 길드까지 조금만 남았으면 명성 높은 장신구를 우선 착용한다(승급을 노리는 선택).
// AURELIA 1.10 — 모든 AI가 명성에 집중한다. 부자형은 최고가 유물 + 고강화로 명성을 밀어 올린다.
function equipBest(w, agent) {
  const slots = w.slotsFor(agent);
  const owned = agent.items.map((u) => w.items.get(u)).filter((it) => it && !it.listed);
  if (!owned.length) return;
  const cur = w.guildOf(agent);
  const next = C.GUILDS.find((g) => g.tier > (cur ? cur.tier : 0));
  const rep = w.reputationOf(agent);
  const chasing = !!(next && rep >= next.minRep * 0.55);
  // 명성 장신구를 항상 조금은 챙기고, 다음 길드가 가까우면 더 무겁게 본다.
  const repWeight = chasing ? 2000 : 400;
  const scoreOf = (it) => U.itemValue(it, w) + U.itemReputation(it) * repWeight;
  const equipped = owned.filter((it) => it.equipped).sort((a, b) => scoreOf(a) - scoreOf(b));
  const free = owned.filter((it) => !it.equipped).sort((a, b) => scoreOf(b) - scoreOf(a));
  let changed = false;
  while (agent.equipped.length < slots && free.length) {
    const it = free.shift();
    if (w.equip(agent.id, it.uid).ok) changed = true;
  }
  if (agent.equipped.length >= slots && free.length && equipped.length) {
    const bestFree = free[0];
    const weakest = equipped[0];
    if (scoreOf(bestFree) > scoreOf(weakest) * 1.12) {
      w.unequip(agent.id, weakest.uid);
      if (w.equip(agent.id, bestFree.uid).ok) changed = true;
    }
  }
  if (changed) promote(w, agent);
}

// ── 강화 ────────────────────────────────────────────────────
// "부자들은 이런 걸로 경쟁시키기 — 강화랑 좋은 템 품질" (AURELIA 1.10)
// 부자형은 +25강, 전문 제작형 +22강, 수집형 +18강을 목표로 계속 올린다.
function enhanceAction(w, agent) {
  const every = (agent.disposition === 'rich' || agent.disposition === 'artisan') ? 2 : 6;
  if (!ready(w, agent, 'enhance', every)) return false;
  const needStones = agent.disposition === 'rich' ? 240 : agent.disposition === 'artisan' ? 90 : 24;
  if ((agent.inv.enhance_stone || 0) < 2) {
    const mid = w.midPrice('enhance_stone');
    const qty = Math.max(1, Math.min(needStones, Math.floor(agent.gold * 0.01 / Math.max(1, mid))));
    if (qty > 0) w.placeOrder(agent.id, { symbol: 'enhance_stone', side: 'buy', type: 'market', qty });
    return false;
  }
  const target = { rich: 25, artisan: 22, collector: 18, normal: 12, greedy: 10, desperate: 6 }[agent.disposition] || 10;
  // 강화 대상 — 착용 중인 것을 먼저, 없으면 가치가 높은 것 (최대 30개만 본다)
  let item = null; let bestScore = -Infinity;
  let seen = 0;
  for (const u of agent.equipped) {
    const it = w.items.get(u);
    if (!it || it.listed || it.enh >= target) continue;
    const sc = 1e15 + U.itemValue(it, w);
    if (sc > bestScore) { bestScore = sc; item = it; }
  }
  if (!item) {
    for (const u of agent.items) {
      if (++seen > 60) break;
      const it = w.items.get(u);
      if (!it || it.equipped || it.listed || it.enh >= target) continue;
      const sc = U.itemValue(it, w);
      if (sc > bestScore) { bestScore = sc; item = it; }
    }
  }
  if (!item) return false;
  const cost = w.enhanceCost(item);
  if (agent.gold < cost.gold * 3) return false; // 생활비 여유
  let guard = 0;
  let ok = false;
  // 한 번에 여러 단계 — 부자형·제작형은 +25까지 빠르게 올라간다
  const steps = agent.disposition === 'rich' ? 4 : agent.disposition === 'artisan' ? 3 : 1;
  for (let i = 0; i < steps && guard++ < 8; i++) {
    if ((agent.inv.enhance_stone || 0) < w.enhanceCost(item).stones) break;
    const r = w.enhance(agent.id, item.uid);
    if (!r.ok) break;
    ok = true;
    if (item.enh >= target) break;
  }
  if (ok && item.enh % 3 === 0) {
    maybeLog(w, agent, `${agent.name} 님이 ${itemDesc(w, item)} 강화에 성공했습니다`, 0.12);
  }
  if (ok) promote(w, agent);
  return ok;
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
    if (r.ok && r.fills.length) maybeLog(w, agent, `${agent.name} 님이 급한 자금 때문에 ${C.MATERIALS[key].name} ${r.filled}개를 팔았습니다`, 0.05);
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
  if (res.ok) maybeLog(w, agent, `${agent.name} 님이 자금이 급해 ${U.withEul(itemDesc(w, item))} ${U.fmtGold(price)}G에 낮춰 내놨습니다`, 0.25);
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
  // 품질 상향권 — 부자형은 95~100% 품질 경쟁을 위해 대량으로 사서 쓴다.
  const d = agent.disposition;
  const want = { rich: 100, artisan: 97, collector: 95, greedy: 94, normal: 92, desperate: 90 }[d] || 90;
  const stock = (agent.inv.quality_ticket || 0);
  const batch = { rich: 160, artisan: 70, collector: 55, greedy: 24, normal: 20, desperate: 10 }[d] || 10;
  if (stock < (d === 'rich' ? 20 : 3)) {
    const mid = w.midPrice('quality_ticket');
    const qty = Math.max(0, Math.min(batch, Math.floor(agent.gold * 0.015 / Math.max(1, mid))));
    if (qty > 0) w.placeOrder(agent.id, { symbol: 'quality_ticket', side: 'buy', type: 'market', qty });
    if (stock < 1) return false;
  }
  const owned = agent.items.map((u) => w.items.get(u))
    .filter((it) => it && !it.listed && it.quality < want)
    .sort((a, b) => (b.equipped - a.equipped) || U.itemValue(b, w) - U.itemValue(a, w));
  if (!owned.length) return false;
  const item = owned[0];
  let ok = false;
  const steps = d === 'rich' ? 5 : d === 'artisan' ? 3 : 1;
  for (let i = 0; i < steps; i++) {
    if ((agent.inv.quality_ticket || 0) < 1) break;
    const r = w.upgradeQuality(agent.id, item.uid);
    if (!r.ok) break;
    ok = true;
    if (item.quality >= want) break;
  }
  if (ok) {
    if (item.quality >= 95) maybeLog(w, agent, `${agent.name} 님이 ${itemDesc(w, item)} 품질을 ${item.quality}%까지 올렸습니다`, 0.06);
    promote(w, agent);
  }
  return ok;
}

// ── 한 틱 ───────────────────────────────────────────────────
function aiTick(w, agent) {
  if (!agent || agent.kind !== 'ai') return;
  const rng = w.rng;
  agent.lastActive = Date.now();

  if (rng() < 0.16) equipBest(w, agent);

  // 길드 승급 — 명성이 오르면 상위 길드(Lv.4~12)로 즉시 이적한다
  if (rng() < 0.2) {
    try { guildAction(w, agent); } catch (e) { /* 개별 AI 실패는 격리 */ }
  }

  // 모든 AI가 담당 재료의 호가를 꾸준히 관리한다 (얇은 호가창이 비지 않도록)
  if (rng() < 0.55) {
    try { quoteAction(w, agent); } catch (e) { /* 개별 AI 실패는 격리 */ }
  }

  const roll = rng();
  const d = agent.disposition;
  let action;
  if (d === 'artisan') {
    // 전문 제작형 — 만들고 내놓는 게 본업. 상위 유물 제작 비중을 최우선으로.
    action = roll < 0.64 ? craftAction : roll < 0.76 ? ensureMaterialsWrapped : roll < 0.88 ? listAction
      : roll < 0.94 ? enhanceAction : roll < 0.97 ? qualityAction : buyListingAction;
  } else if (d === 'rich') {
    // 부자형(큰손) — 최상위 유물 확보 + +25강 + 품질 100% 경쟁
    action = roll < 0.16 ? buyListingAction : roll < 0.62 ? craftAction : roll < 0.74 ? ensureMaterialsWrapped
      : roll < 0.86 ? enhanceAction : roll < 0.94 ? qualityAction : listAction;
  } else if (d === 'greedy') {
    action = roll < 0.20 ? listAction : roll < 0.64 ? craftAction : roll < 0.76 ? buyListingAction
      : roll < 0.85 ? quoteAction : roll < 0.92 ? enhanceAction : ensureMaterialsWrapped;
  } else if (d === 'desperate') {
    action = roll < 0.24 ? sellAction : roll < 0.36 ? quoteAction : roll < 0.68 ? craftAction
      : roll < 0.82 ? listAction : roll < 0.94 ? ensureMaterialsWrapped : enhanceAction;
  } else if (d === 'collector') {
    action = roll < 0.22 ? buyListingAction : roll < 0.33 ? enhanceAction : roll < 0.66 ? craftAction
      : roll < 0.77 ? qualityAction : roll < 0.89 ? ensureMaterialsWrapped : listAction;
  } else {
    action = roll < 0.16 ? buyListingAction : roll < 0.60 ? craftAction : roll < 0.68 ? ensureMaterialsWrapped
      : roll < 0.78 ? quoteAction : roll < 0.89 ? listAction : enhanceAction;
  }
  if (typeof action === 'function') {
    try { action(w, agent); } catch (e) { /* 개별 AI 실패는 세계를 멈추지 않는다 */ }
  }
  w.stats.aiActions += 1;
}

function ensureMaterialsWrapped(w, agent) {
  const d = agent.disposition;
  const bias = d === 'rich' ? 0.95 : d === 'artisan' ? 0.85 : d === 'collector' ? 0.7 : 0.5;
  const type = pickGoal(w, agent, bias, targetPool(agent));
  const ratio = d === 'rich' ? 0.35 : d === 'artisan' ? 0.3 : 0.4;
  return ensureMaterials(w, agent, type, ratio);
}

module.exports = { aiTick, equipBest, ensureMaterials, craftAction, listAction, buyListingAction, enhanceAction, sellAction, quoteAction, guildAction, promote, qualityAction };
