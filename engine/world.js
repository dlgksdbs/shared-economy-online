'use strict';

const C = require('./config');
const U = require('./util');

const now = () => Date.now();

// 기준가가 크게 바뀐 재료를 기존 세계에 한 번만 리베이스한다 (값 = 적용 단계).
// AURELIA 1.8 — T6 재료를 진짜 비싸게, 품질 상향권을 초고가로.
// AURELIA 1.10 — T4~T7 '품귀' 재료의 총수량을 크게 늘리고 기준가도 함께 올렸다.
//   품질 상향권은 180만 G → 90만 G로 인하(수량 30만 → 150만 장).
const MATERIAL_REBASE = {
  quality_ticket: 3,
  genesis_shard: 2, star_heart: 2, infinity_crystal: 2, genesis_ember: 2,
  mythic_fragment: 2, eternal_crownstone: 2, aurelia_crystal: 2, primordial_light: 2,
  star_forge_core: 2, eternal_mythril: 2, genesis_crown: 2, absolute_light: 2,
  dragon_scale: 1, spirit_essence: 1, void_essence: 1, titan_bone: 1, star_metal: 1,
  phoenix_feather: 1, abyss_core: 1, eternal_flame: 1, world_tree_seed: 1,
};

function emptyInv() {
  const o = {};
  for (const k of C.MATERIAL_KEYS) o[k] = 0;
  return o;
}

// 길드 금고 배분 가중치 — 단계가 높을수록 금고가 두껍다(1.00 → 2.98).
function guildTreasuryWeights(list) {
  return list.map((g, i) => 1 + 0.18 * i);
}

// 재료별 수요 파동을 하나 뽑는다 — 급등(1) · 투매(-1) · 잠잠(0)
function nextPulse(w, tick) {
  const r = w.rng();
  if (r < 0.44) {
    return { dir: 1, intensity: U.round(0.5 + w.rng() * 1.9, 2), until: tick + 25 + Math.floor(w.rng() * 85) };
  }
  if (r < 0.84) {
    return { dir: -1, intensity: U.round(0.45 + w.rng() * 1.7, 2), until: tick + 20 + Math.floor(w.rng() * 70) };
  }
  return { dir: 0, intensity: 0, until: tick + 12 + Math.floor(w.rng() * 30) };
}

class World {
  constructor(opts = {}) {
    this.seed = opts.seed != null ? opts.seed : 20261130;
    this.rng = U.mulberry32(this.seed);
    this.tick = 0;
    this.startedAt = now();

    this.players = new Map();     // id -> player
    this.items = new Map();       // uid -> item
    this.orders = new Map();      // orderId -> order
    this.listings = new Map();    // listingId -> listing
    this.trades = [];             // 거래소 체결 (최근)
    this.itemTrades = [];         // 오픈마켓 체결 (최근)
    this.books = {};
    this.supply = {};             // 남아 있는 세계 총량
    this.history = {};            // 가격 히스토리
    this.lastPrice = {};
    this.openPrice = {};
    this.volume24 = {};
    this.histVol = {};            // 5초 시세 구간별 체결 수량
    this.feePool = 0;
    this.feesCollected = 0;
    this.guilds = {};
    this.aiLog = [];
    this.recentSales = [];
    this.stats = {
      crafts: 0, enhances: 0, qualityUps: 0,
      exchangeTrades: 0, itemTrades: 0, aiActions: 0, consumed: {},
    };
    this.demandIndex = {};
    this.pulses = {};            // 재료별 수요 파동(급등/투매 사이클)
    this.matTiers = {};          // 재료 기준 개편 적용 표시 (예: quality_ticket 1 → 새 고가 기준)
    this.anchor = {};            // 재료별 시세 앵커 — 기준가 밴드 안에서만 움직인다(1.10)
    this.regenAt = {};           // T6·T7 세계 재생 시각
    this.priceTier = 0;          // 시세 정상화 마이그레이션 단계
    // AURELIA 1.13 — 새로 창세된 세계는 이미 10배 가격표를 쓰고 있으므로 적용 표시를 미리 달아 둔다.
    // (저장본에서 itemPriceTier 가 없으면 0 이므로 기존 세계만 한 번 리베이스된다)
    this.itemPriceTier = C.ITEM_PRICE_TIER;
    this.aiCursor = 0;
    this.aiCostMs = 0;           // AI 한 명 처리 실측 비용(ms, 지수이동평균)
    this.aiStats = null;         // 직전 틱의 AI 처리량·소요 시간(healthz 노출용)
    this.dirty = false;
    this.seq = 1;

    for (const k of C.MATERIAL_KEYS) {
      this.books[k] = { bids: [], asks: [] };
      this.supply[k] = C.MATERIALS[k].total;
      this.history[k] = [];
      this.lastPrice[k] = C.MATERIALS[k].base;
      this.openPrice[k] = C.MATERIALS[k].base;
      this.volume24[k] = { qty: 0, notional: 0, buckets: [] };
      this.histVol[k] = 0;              // 현재 5초 시세 구간의 체결 수량 (차트 거래량 막대)
      this.stats.consumed[k] = 0;
      this.anchor[k] = C.MATERIALS[k].base;
    }
    for (const t of C.ITEM_TYPE_KEYS) this.demandIndex[t] = 1;
    for (const k of C.MATERIAL_KEYS) this.pulses[k] = nextPulse(this, 0);
    for (const g of C.GUILDS) {
      this.guilds[g.id] = { treasury: emptyInv(), members: [], dividendsPaid: 0, blockOffers: [] };
    }

    if (opts.genesis !== false) this.genesis(opts);
  }

  // ── 기본 접근자 ────────────────────────────────────────────
  player(id) { return this.players.get(id); }
  item(uid) { return this.items.get(uid); }
  guildDef(id) { return C.GUILDS.find((g) => g.id === id) || null; }
  guildOf(p) { return p && p.guildId ? this.guildDef(p.guildId) : null; }
  slotsFor(p) { const g = this.guildOf(p); return g ? g.slots : C.BASE_SLOTS; }
  feeRate(p, base) {
    let red = 0;
    for (const uid of p.equipped) {
      const it = this.items.get(uid);
      if (it) red += U.itemFeeReduction(it);
    }
    return Math.max(0.002, base * (1 - Math.min(0.6, red)));
  }
  reputationOf(p) {
    let rep = 0;
    for (const uid of p.equipped) {
      const it = this.items.get(uid);
      if (it) rep += U.itemReputation(it);
    }
    return Math.round(rep);
  }
  // '수익 증폭'(harvest) — 장착한 장신구들의 증폭률을 합연산하고 상한을 씌운다 (3슬롯 +24~48%).
  harvestBonus(p) {
    let sum = 0;
    for (const uid of p.equipped) {
      const it = this.items.get(uid);
      if (it) sum += U.harvestRate(it);
    }
    return U.round(Math.min(C.HARVEST_CAP, sum), 4);
  }

  // 초당 골드 — 오직 '장착한' 장신구만 반영한다(AURELIA 1.3: 미착용 보유분 수익 폐지).
  // 보유만 한 장신구는 팔거나 장착하기 전까지 아무 수익도 내지 않는다.
  // '수익 증폭'은 설명대로 '모든 골드 수익'에 적용된다 — 기본 수당 + 장착 장신구 수입을
  // 길드 배율까지 곱한 뒤, 마지막에 (1 + 수익 증폭 합)을 곱한다.
  // 장착 목록을 직접 넘겨 계산한다 — 배지·자동 장착이 '실제로 갈아끼우면 어떻게 되는지'를
  // incomeOf 와 완전히 같은 식으로 미리 볼 수 있도록 하나로 모아 둔다.
  incomePartsFor(p, items) {
    let itemInc = 0;
    let harvest = 0;
    for (const it of items) {
      if (!it) continue;
      itemInc += U.itemIncome(it);
      harvest += U.harvestRate(it);
    }
    harvest = Math.min(C.HARVEST_CAP, harvest);
    const guildMul = (this.guildOf(p) || { passive: 1 }).passive;
    // AI는 성향별 수익 배율을 받는다 (인간은 1). 초고가 유물·T6 재료를 사고팔고
    // 상위 길드로 승급하는 순환이 돌 만큼의 경제력을 준다.
    const aiMul = p.kind === 'ai' ? (C.AI_INCOME_MUL[p.disposition] || 1) : 1;
    const beforeHarvest = (C.BASE_SALARY + itemInc) * guildMul * aiMul;
    return {
      base: C.BASE_SALARY, itemIncome: U.round(itemInc, 2), guildMul,
      aiMul, harvestBonus: U.round(harvest, 4), beforeHarvest: U.round(beforeHarvest, 2),
      total: U.round(beforeHarvest * (1 + harvest), 2),
    };
  }
  incomeParts(p) {
    const equipped = p.equipped.map((uid) => this.items.get(uid)).filter(Boolean);
    const parts = this.incomePartsFor(p, equipped);
    if (C.HOLD_RATIO <= 0) return parts;
    let hold = 0;
    for (const uid of p.items) {
      if (p.equipped.includes(uid)) continue;
      const it = this.items.get(uid);
      if (it) hold += U.itemIncome(it) * C.HOLD_RATIO;
    }
    if (!hold) return parts;
    const beforeHarvest = (C.BASE_SALARY + parts.itemIncome + hold) * parts.guildMul * parts.aiMul;
    return {
      ...parts, itemIncome: U.round(parts.itemIncome + hold, 2),
      beforeHarvest: U.round(beforeHarvest, 2),
      total: U.round(beforeHarvest * (1 + parts.harvestBonus), 2),
    };
  }
  incomeOf(p) {
    return this.incomeParts(p).total;
  }

  // 후보 장신구를 '지금 내 장착 상태'에 끼웠을 때 실제 전체 초당 수익(incomeOf)이 얼마나
  // 바뀌는지 미리 계산한다. 빈 슬롯이 있으면 그대로 추가하고, 꽉 차 있으면 자리마다 하나씩
  // 바꿔 보며 가장 이득인 자리를 고른다.
  // compareBadge(▲/▼) · autoEquipBest · 오픈마켓 '내 장비보다 좋은 매물' 필터가 모두 이
  // 함수 하나를 쓰므로, 화면에 뜨는 배지와 자동 장착의 판단이 서로 어긋나지 않는다.
  equipImpact(item, p) {
    if (!p || !item) return null;
    if (item.equipped || p.equipped.includes(item.uid)) {
      return { mode: 'equipped', delta: 0, slot: null, out: null, before: null, after: null };
    }
    const slots = this.slotsFor(p);
    const cur = p.equipped.map((uid) => this.items.get(uid)).filter(Boolean);
    const before = this.incomePartsFor(p, cur);
    if (cur.length < slots) {
      const after = this.incomePartsFor(p, [...cur, item]);
      return {
        mode: 'empty', slot: cur.length, out: null,
        delta: U.round(after.total - before.total, 2),
        before: before.total, after: after.total,
      };
    }
    let best = null;
    for (let i = 0; i < cur.length; i++) {
      const set = cur.slice();
      set[i] = item;
      const after = this.incomePartsFor(p, set);
      const delta = after.total - before.total;
      if (!best || delta > best.rawDelta) {
        best = {
          mode: 'swap', slot: i, rawDelta: delta,
          out: cur[i] ? cur[i].uid : null,
          delta: U.round(delta, 2), before: before.total, after: after.total,
        };
      }
    }
    if (best) delete best.rawDelta;
    return best;
  }

  // ── 플레이어 생성 ─────────────────────────────────────────
  createHuman(token, name) {
    const existing = [...this.players.values()].find((p) => p.kind === 'human' && p.token === token);
    if (existing) return existing;
    const id = 'p_' + U.uid('h').slice(-8);
    const p = {
      id, name: (name || '').slice(0, 12) || '모험가', kind: 'human', token,
      gold: C.START_GOLD, inv: emptyInv(), items: [], equipped: [], guildId: null,
      orders: [], listings: [], disposition: null, createdAt: now(), lastActive: now(),
      incomeCache: 0, totalEarned: 0, totalSpent: 0, sells: 0, buys: 0, inbound: [],
    };
    this.players.set(id, p);
    this.dirty = true;
    return p;
  }

  // ── 입고 추적 (매수 → 인벤토리) ───────────────────────────
  // 매수 체결로 인벤토리에 들어온 즉시 이벤트를 남긴다. 클라이언트는 이 이벤트로
  // "⏳ 입고 대기 → 숫자 상승 → ✅ 입고 완료"를 실시간으로 그린다.
  noteInbound(player, ev) {
    if (!player) return null;
    if (!Array.isArray(player.inbound)) player.inbound = [];
    const rec = { id: 'in_' + (this.seq++).toString(36), t: now(), ...ev };
    player.inbound.push(rec);
    if (player.inbound.length > 24) player.inbound.splice(0, player.inbound.length - 24);
    return rec;
  }

  // 아직 인벤에 들어오지 않은 내 매수 잔량 (기호별 묶음)
  pendingInbound(p) {
    if (!p) return [];
    const rows = new Map();
    for (const id of p.orders) {
      const o = this.orders.get(id);
      if (!o || o.status !== 'open' || o.side !== 'buy' || o.remaining <= 0) continue;
      const def = C.MATERIALS[o.symbol] || { name: o.symbol, icon: '📦' };
      let row = rows.get(o.symbol);
      if (!row) {
        row = {
          symbol: o.symbol, name: def.name, icon: def.icon,
          orderQty: 0, filled: 0, remaining: 0, locked: 0, orders: [],
        };
        rows.set(o.symbol, row);
      }
      row.orderQty += o.qty;
      row.filled += o.qty - o.remaining;
      row.remaining += o.remaining;
      row.locked += o.price * o.remaining;
      row.orders.push({
        id: o.id, price: o.price, qty: o.qty, remaining: o.remaining,
        filled: o.qty - o.remaining, t: o.createdAt,
      });
    }
    return [...rows.values()]
      .map((r) => ({
        ...r,
        locked: Math.round(r.locked),
        orders: r.orders.sort((a, b) => a.t - b.t),
        pct: r.orderQty ? Math.round((r.filled / r.orderQty) * 100) : 0,
      }))
      .sort((a, b) => (b.orders[0] ? b.orders[0].t : 0) - (a.orders[0] ? a.orders[0].t : 0));
  }

  // ── 호가창 다이어트 / 구버전 세계 이전 ──────────────────
  // 호가 한 단계가 너무 두꺼우면(과거 시드) 가격이 밀리지 않는다.
  // 초과 잔량은 주인에게 되돌려 세계 총수량을 건드리지 않는다.
  thinBooks() {
    let trimmed = 0;
    for (const key of C.MATERIAL_KEYS) {
      const book = this.books[key];
      if (!book) continue;
      const cap = this.bookLevelQty(key);
      for (const side of ['bids', 'asks']) {
        for (const o of book[side] || []) {
          if (!o || o.remaining <= cap) continue;
          const excess = o.remaining - cap;
          const p = this.players.get(o.ownerId);
          if (o.side === 'sell') {
            o.remaining = cap;
            if (p) p.inv[o.symbol] = (p.inv[o.symbol] || 0) + excess;
          } else {
            const refund = o.price * excess;
            o.remaining = cap;
            o.escrow = Math.max(0, (o.escrow || 0) - refund);
            if (p) { p.gold += refund; p.totalSpent -= refund; }
          }
          trimmed += excess;
        }
      }
    }
    if (trimmed > 0) this.dirty = true;
    return trimmed;
  }

  migrate() {
    this.pulses = this.pulses || {};
    this.matTiers = this.matTiers || {};
    this.anchor = this.anchor || {};
    this.ensureGuildStates();
    // 재료 기준가 개편(품질 상향권 인하·T4~T7 수량/가격 상향) — 기존 세계의 낡은 호가·시세를 새 기준으로 리베이스
    this.rebaseMaterials();
    // AURELIA 1.11 — 기준가를 티어별로 한 번 더 올린 만큼 시세·앵커·호가도 같은 배율로 끌어올린다(한 번만)
    this.rebasePriceBump();
    // AURELIA 1.12 — 모든 재료의 세계 총수량·기준가 2배 + 소진된 재료 재고 즉시 보충(한 번만)
    this.expandMaterials();
    // AURELIA 1.13 — 모든 완제품 가격 10배. 기존 오픈마켓 매물·최근 체결가·판매 기록을 같은 배율로(한 번만)
    this.rebaseItemPrices();
    // 1.9에서 폭등해 고착된 시세(석탄 900배 등)를 기준가 밴드로 정상화 — 골드·장비는 그대로
    this.normalizePrices();
    this.mm = this.players.get('mm_pool') || null;
    if (!this.mm) {
      this.mm = {
        id: 'mm_pool', name: '아우렐리아 유동성 풀', kind: 'mm', disposition: null,
        gold: C.MM_SEED_GOLD, fundTier: C.MM_FUND_TIER, inv: emptyInv(), items: [], equipped: [], guildId: null,
        orders: [], listings: [], createdAt: now(), lastActive: now(),
        incomeCache: 0, totalEarned: 0, totalSpent: 0, sells: 0, buys: 0,
      };
      this.players.set(this.mm.id, this.mm);
    }
    // 기존 세계의 유동성 풀 운영 자금을 한 번 크게 늘린다 — 깊은 매수 호가·잔량 보증으로
    // "재료가 바로바로 팔리는" 환경을 만든다(선수 자금이 1,200만G뿐이라 큰 매도가 막혔다).
    if ((this.mm.fundTier || 0) < C.MM_FUND_TIER) {
      this.mm.gold = Math.max(this.mm.gold, C.MM_GOLD_TARGET);
      this.mm.fundTier = C.MM_FUND_TIER;
      this.dirty = true;
    }
    for (const k of C.MATERIAL_KEYS) {
      if (!this.books[k]) this.books[k] = { bids: [], asks: [] };
      if (this.supply[k] == null) this.supply[k] = C.MATERIALS[k].total;
      if (!this.history[k]) this.history[k] = [];
      if (this.lastPrice[k] == null) this.lastPrice[k] = C.MATERIALS[k].base;
      if (this.openPrice[k] == null) this.openPrice[k] = C.MATERIALS[k].base;
      if (!this.volume24[k]) this.volume24[k] = { qty: 0, notional: 0, buckets: [] };
      if (this.volume24[k].events) {
        // 구버전(이벤트 하나하나 저장) → 분 단위 버킷으로 압축
        const byMinute = new Map();
        for (const e of this.volume24[k].events) {
          const bt = Math.floor((e.t || 0) / 60000) * 60000;
          const row = byMinute.get(bt) || { t: bt, qty: 0, notional: 0 };
          row.qty += e.qty || 0; row.notional += e.notional || 0;
          byMinute.set(bt, row);
        }
        this.volume24[k].buckets = [...byMinute.values()].sort((a, b) => a.t - b.t);
        delete this.volume24[k].events;
      }
      if (!Array.isArray(this.volume24[k].buckets)) this.volume24[k].buckets = [];
      if (this.histVol == null) this.histVol = {};
      if (this.histVol[k] == null) this.histVol[k] = 0;
      if (this.stats.consumed[k] == null) this.stats.consumed[k] = 0;
      if (!this.pulses[k]) this.pulses[k] = nextPulse(this, this.tick);
    }
    for (const t of C.ITEM_TYPE_KEYS) if (this.demandIndex[t] == null) this.demandIndex[t] = 1;
    this.seedMissingMaterials();
    this.thinBooks();
    this.restockPool(true);
    this.stabilizeBook();
    this.ensureAiRoster();
    this.ensureAiFunds();
    return this;
  }

  // ── 재료 기준가 인상(1.11) 마이그레이션 ────────────────────
  // 티어별 기준가를 올린 만큼 **기존 세계의 시세·앵커·차트·미체결 호가를 같은 배율로** 끌어올린다.
  // 기준가와의 간격(시세 밴드 위치)이 그대로 유지되어 거래가 끊기지 않고 자연스럽게 이어진다.
  // 골드·장비·재료 보유량은 건드리지 않는다(호가 에스크로만 주인에게 돌려준 뒤 새 가격으로 다시 깔린다).
  rebasePriceBump() {
    if ((this.matPriceTier || 0) >= C.MATERIAL_PRICE_TIER) return false;
    let orders = 0;
    for (const k of C.MATERIAL_KEYS) {
      const def = C.MATERIALS[k];
      if (!def) continue;
      const mul = (C.MATERIAL_PRICE_BUMP && C.MATERIAL_PRICE_BUMP[def.tier]) || 1;
      if (mul === 1) continue;
      // 1) 옛 가격으로 걸려 있던 호가 회수 — 매수 에스크로는 골드로 돌려준다
      const book = this.books[k] || (this.books[k] = { bids: [], asks: [] });
      for (const side of ['bids', 'asks']) {
        for (const o of [...(book[side] || [])]) {
          const owner = this.players.get(o.ownerId);
          if (owner) { if (this.cancelOrder(owner.id, o.id, true).ok) orders += 1; }
          else { book[side] = (book[side] || []).filter((x) => x.id !== o.id); this.orders.delete(o.id); }
        }
      }
      // 2) 시세·앵커·차트를 같은 배율로
      const scale = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v) * mul) : def.base);
      this.lastPrice[k] = scale(this.lastPrice[k]);
      this.openPrice[k] = scale(this.openPrice[k]);
      if (!this.anchor) this.anchor = {};
      this.anchor[k] = scale(this.anchor[k] || def.base);
      if (Array.isArray(this.history[k])) {
        this.history[k] = this.history[k].map((h) => ({ ...h, p: scale(h.p) }));
      }
      this.dirty = true;
    }
    this.matPriceTier = C.MATERIAL_PRICE_TIER;
    this.log(`재료 기준가가 새 경제 규모로 올라갔습니다 · 옛 호가 ${orders}건은 주인에게 돌려 재접수됩니다 (골드·장비·재료는 그대로)`, 'system');
    return true;
  }

  // ── 재료 총수량·기준가 2배 확장(1.12) 마이그레이션 ────────
  // 모든 재료(T1~T8)의 세계 총수량과 기준가를 2배로 올리고, 시세·앵커·차트도 같은 배율로 끌어올린다.
  // 이미 바닥나 supply 가 0 인 재료도 새 총수량의 MATERIAL_SUPPLY_FLOOR(60%) 만큼은 즉시 재고로 되살린다.
  // 플레이어 보유 골드·재료·장비는 건드리지 않는다(미체결 호가만 주인에게 돌려 새 가격으로 재접수).
  expandMaterials() {
    if ((this.matExpandTier || 0) >= C.MATERIAL_EXPAND_TIER) return false;
    const mul = C.MATERIAL_EXPAND_MUL || 2;
    const floor = C.MATERIAL_SUPPLY_FLOOR || 0.6;
    let orders = 0; let revived = 0;
    for (const k of C.MATERIAL_KEYS) {
      const def = C.MATERIALS[k];
      if (!def) continue;
      // 1) 반가격으로 걸린 옛 호가 회수 — 매수 에스크로는 골드로, 매도 수량은 인벤으로 돌려준다
      const book = this.books[k] || (this.books[k] = { bids: [], asks: [] });
      for (const side of ['bids', 'asks']) {
        for (const o of [...(book[side] || [])]) {
          const owner = this.players.get(o.ownerId);
          if (owner) { if (this.cancelOrder(owner.id, o.id, true).ok) orders += 1; }
          else { book[side] = (book[side] || []).filter((x) => x.id !== o.id); this.orders.delete(o.id); }
        }
      }
      // 2) 시세·앵커·차트를 같은 배율로
      const scale = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v) * mul) : def.base);
      this.lastPrice[k] = scale(this.lastPrice[k]);
      this.openPrice[k] = scale(this.openPrice[k]);
      if (!this.anchor) this.anchor = {};
      this.anchor[k] = scale(this.anchor[k] || def.base);
      if (Array.isArray(this.history[k])) this.history[k] = this.history[k].map((h) => ({ ...h, p: scale(h.p) }));
      // 3) 남은 재고 — 2배로 늘리되, 소진된 재료도 새 총수량의 60% 이상은 남게 한다
      const total = def.total;
      const before = Math.max(0, Math.round(this.supply[k] || 0));
      const target = Math.max(Math.round(before * mul), Math.round(total * floor));
      const supply = Math.min(total, Math.max(1, target));
      if (supply > before) revived += supply - before;
      this.supply[k] = supply;
      if (this.stats.consumed) this.stats.consumed[k] = Math.max(0, total - supply);
      this.matTotal = this.matTotal || {};
      this.matTotal[k] = total;
      this.dirty = true;
    }
    this.matExpandTier = C.MATERIAL_EXPAND_TIER;
    this.log(`모든 재료 ${C.MATERIAL_KEYS.length}종의 세계 총수량과 기준가가 2배로 늘었습니다 · 재고 ${revived.toLocaleString('ko-KR')}개 보충 · 옛 호가 ${orders}건 재접수`, 'system');
    return true;
  }

  // ── 완제품 가격 10배(1.13) 마이그레이션 — 사용자 지정: "모든 유물 가격 10배" ─────
  // ITEM_TYPES.base 가 10배가 되면 아이템 가치는 실시간으로 10배가 되지만(util.itemValue),
  // 이미 걸려 있는 오픈마켓 매물의 가격과 '최근 체결가'는 옛 단위로 남아 있다. 그대로 두면
  // AI가 1/10 값 매물을 몇 분 만에 싹쓸이해 사람 판매자만 손해를 본다. 그래서 한 번만:
  //   1) 살아 있는 오픈마켓 매물 가격을 같은 배율로
  //   2) 최근 체결(itemTrades·recentSales) 및 판매자 판매 완료 기록(soldHistory)의 금액을 같은 배율로
  // 3) 적용 표시(this.itemPriceTier)를 world.json 에 저장해 재시작해도 두 번 곱하지 않는다.
  // 재료 기준가·플레이어 골드·재료 보유·장신구 성능은 건드리지 않는다.
  rebaseItemPrices() {
    if ((this.itemPriceTier || 0) >= C.ITEM_PRICE_TIER) return false;
    const mul = C.ITEM_PRICE_MUL || 10;
    const scale = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v) * mul) : Math.round(Number(v) || 0));
    let listings = 0; let sales = 0;
    for (const l of this.listings.values()) {
      if (!l) continue;
      l.price = Math.min(scale(l.price), C.MAX_LIST_PRICE || scale(l.price));
      listings += 1;
    }
    for (const arr of [this.itemTrades, this.recentSales]) {
      if (!Array.isArray(arr)) continue;
      for (const t of arr) {
        if (!t) continue;
        t.price = scale(t.price);
        if (t.fee != null) t.fee = scale(t.fee);
        sales += 1;
      }
    }
    for (const p of this.players.values()) {
      if (!p) continue;
      if (Array.isArray(p.soldHistory)) {
        for (const s of p.soldHistory) {
          if (!s) continue;
          s.price = scale(s.price);
          if (s.fee != null) s.fee = scale(s.fee);
          if (s.net != null) s.net = scale(s.net);
        }
      }
      if (p.soldUnseenGold) p.soldUnseenGold = scale(p.soldUnseenGold);
      if (p.soldTotalGold) p.soldTotalGold = scale(p.soldTotalGold);
    }
    // 매물 감시 창(정렬 캐시)는 다음 틱에 새 가격으로 다시 만든다
    this._lw = this._lwRows = this._lwArr = this._lwTop = null;
    this.itemPriceTier = C.ITEM_PRICE_TIER;
    this.dirty = true;
    this.log(`모든 유물 가격이 10배가 되었습니다 · 오픈마켓 매물 ${listings.toLocaleString('ko-KR')}건·최근 체결 ${sales.toLocaleString('ko-KR')}건을 새 가격으로 맞췄습니다`, 'system');
    return true;
  }

  // ── 시세 정상화 (기존 world.json 1회 마이그레이션) ────────
  // 1.9의 유동성 풀이 마지막 체결가를 따라가며 시세가 복리로 폭등해(석탄 70G → 6만 G),
  // 기준가와 무관한 가격이 고착됐다. 불러올 때 한 번:
  //   1) 모든 재료의 앵커·마지막가·시가를 기준가로 되돌리고
  //   2) 기준가에서 ±30% 벗어난 미체결 주문을 전부 회수(에스크로 골드·수량은 주인에게 그대로 반환)
  //   3) 차트를 기준가에서 다시 시작한다
  // 플레이어의 골드·인벤·장신구·길드는 건드리지 않는다.
  normalizePrices() {
    if (!this.anchor) this.anchor = {};
    if (!this.history) this.history = {};
    if (!this.lastPrice) this.lastPrice = {};
    if (!this.openPrice) this.openPrice = {};
    if ((this.priceTier || 0) >= C.PRICE_ENGINE_TIER) {
      for (const k of C.MATERIAL_KEYS) {
        if (!Number.isFinite(Number(this.anchor[k])) || Number(this.anchor[k]) <= 0) this.anchor[k] = C.MATERIALS[k].base;
      }
      return false;
    }
    let cancelled = 0;
    const t = now();
    for (const k of C.MATERIAL_KEYS) {
      const def = C.MATERIALS[k];
      this.anchor[k] = def.base;
      const book = this.books[k] || (this.books[k] = { bids: [], asks: [] });
      for (const side of ['bids', 'asks']) {
        for (const o of [...(book[side] || [])]) {
          const far = o.price > def.base * (1 + C.ORDER_KEEP_BAND) || o.price < def.base * (1 - C.ORDER_KEEP_BAND);
          if (!far) continue;
          const owner = this.players.get(o.ownerId);
          if (owner) { if (this.cancelOrder(owner.id, o.id, true).ok) cancelled += 1; }
          else { book[side] = book[side].filter((x) => x.id !== o.id); this.orders.delete(o.id); }
        }
      }
      this.lastPrice[k] = def.base;
      this.openPrice[k] = def.base;
      this.history[k] = [{ t, p: def.base, v: 0 }];
      if (!this.volume24[k]) this.volume24[k] = { qty: 0, notional: 0, buckets: [] };
    }
    this.priceTier = C.PRICE_ENGINE_TIER;
    this.dirty = true;
    this.log(`시세가 기준가 밴드로 정상화되었습니다 · 이상 호가 ${cancelled}건 회수 (골드·장비는 그대로)`, 'system');
    return true;
  }

  // ── AI 로스터 동기화 (인원 보충 + 성향 변경 반영) ────────
  // 로스터에 새로 생긴 AI(부자형 30명 등)는 모자란 만큼 추가하고,
  // 기존 세계의 AI 성향은 로스터 정의를 따라간다(수집형 일부 → 전문 제작형 전환 등).
  // 기존 AI의 이름·골드·인벨·장바구니는 그대로 유지한다.
  ensureAiRoster(target = C.AI_TARGET_COUNT) {
    if (!Number.isFinite(target) || target <= 0) return 0;
    const roster = C.AI_ROSTER;
    const byName = new Map(roster.map(([n, d]) => [n, d]));
    // 1) 성향 동기화 — 로스터에서 성향이 바뀐 AI는 그대로 따라간다
    let synced = 0;
    for (const p of this.players.values()) {
      if (p.kind !== 'ai') continue;
      const want = byName.get(p.name);
      if (want && p.disposition !== want) { p.disposition = want; synced += 1; }
    }
    if (synced > 0) this.dirty = true;
    // 2) 부자형은 신규 합류 감액 없이 큰 자금을 들고 온다.
    //    부자형 50명 증원(AURELIA 1.6)에서 시작 자금이 1억~2억 5,000만G로 올라갔으므로,
    //    예전 5,000만G 설정으로 들어와 있던 부자형도 한 번만 새 하한까지 채워 준다.
    //    (재부팅마다 반복하지 않도록 richTier 로 표시 — richBooted 는 1.5 호환용)
    let topped = 0;
    const richLow = (C.AI_START_GOLD.rich || [100000000])[0];
    for (const p of this.players.values()) {
      if (p.kind !== 'ai' || p.disposition !== 'rich') continue;
      if ((p.richTier || 0) >= C.RICH_TOPUP_TIER) continue;
      if (p.gold < richLow) { p.gold = richLow; topped += 1; }
      p.richTier = C.RICH_TOPUP_TIER;
      p.richBooted = true;
    }
    if (topped > 0) {
      this.log(`${topped}명의 큰손이 자금을 더 끌어와 상단에 올랐습니다`, 'system');
      this.dirty = true;
    }
    // 3) 인원 보충 — 이미 있는 AI 이름은 건너뛰고 모자란 만큼만 새로 세운다
    const taken = new Set([...this.players.values()].filter((p) => p.kind === 'ai').map((p) => p.name));
    const ais = [...this.players.values()].filter((p) => p.kind === 'ai');
    let added = 0;
    for (const [name, disposition] of roster) {
      if (ais.length + added >= target) break;
      if (taken.has(name)) continue;
      const range = C.AI_START_GOLD[disposition] || C.AI_START_GOLD.normal;
      // 기존 세계에 새로 합류하는 AI는 시작 골드를 줄여 받는다 — 한꺼번에 여러 명이 들어와도
      // 시장에 풀리는 골드가 급증하지 않게 한다(창세기의 AI·부자형은 정상 범위).
      const freshGold = disposition === 'rich' ? 1 : C.AI_NEWCOMER_GOLD;
      const p = {
        id: 'ai_' + U.uid('a').slice(-8), name, kind: 'ai', disposition, richBooted: disposition === 'rich',
        richTier: disposition === 'rich' ? C.RICH_TOPUP_TIER : 0, aiFundTier: C.AI_FUND_TIER,
        gold: Math.round((range[0] + this.rng() * (range[1] - range[0])) * freshGold),
        inv: emptyInv(), items: [], equipped: [], guildId: null,
        orders: [], listings: [], createdAt: now(), lastActive: now(),
        incomeCache: 0, totalEarned: 0, totalSpent: 0, sells: 0, buys: 0,
      };
      this.players.set(p.id, p);
      taken.add(name);
      added += 1;
    }
    if (added > 0) {
      this.log(`${added}명의 새로운 상인이 아우렐리아에 들어왔습니다`, 'system');
      this.dirty = true;
    }
    return added;
  }

  // 구버전 호출부와의 호환 — 인원 보충만 하던 topUpAI
  topUpAI(target = C.AI_TARGET_COUNT) {
    return this.ensureAiRoster(target);
  }

  // 길드가 늘어난 뒤 예전 저장본을 처음 불러올 때, 없는 길드 금고를 만들어 준다.
  // 세계 재료 총량을 늘리지 않기 위해 기존 길드 금고에서 30%를 떼어 새 길드들에 고르게 나눈다.
  // (금고는 화면에 수치로 노출되지 않고, 블록딜 재고의 원천으로만 쓰인다)
  ensureGuildStates(takeRatio = 0.30) {
    this.guilds = this.guilds || {};
    const known = new Set(C.GUILDS.map((g) => g.id));
    const missing = C.GUILDS.filter((g) => !this.guilds[g.id]);
    if (!missing.length) return 0;
    const created = missing.map((g) => {
      const state = { treasury: emptyInv(), members: [], dividendsPaid: 0, blockOffers: [] };
      this.guilds[g.id] = state;
      return state;
    });
    const donors = Object.entries(this.guilds)
      .filter(([id, st]) => known.has(id) && !missing.some((g) => g.id === id) && st && st.treasury);
    if (donors.length) {
      const perGuild = takeRatio / created.length;
      for (const [, d] of donors) {
        for (const k of C.MATERIAL_KEYS) {
          const have = d.treasury[k] || 0;
          const give = Math.floor(have * perGuild);
          if (give <= 0) continue;
          d.treasury[k] = have - give;
          const each = Math.floor(give / created.length);
          for (const s of created) s.treasury[k] += each;
          const rest = give - each * created.length;
          if (rest > 0) created[0].treasury[k] += rest;
        }
      }
    }
    this.dirty = true;
    return created.length;
  }

  // ── 재료 기준가 개편 마이그레이션 ──────────────
  // 품질 상향권처럼 세계관이 바뀌며 기준가가 크게 오른 재료는, 기존 world.json의
  // 낡은 호가·시세를 그대로 두면 옛 가격에 싹쓸이된다. 그래서 한 번만:
  //   1) 해당 재료의 미체결 주문을 모두 회수(에스크로 골드·수량은 주인에게 그대로 반환)
  //   2) 보유 수량을 새 총량 비율만큼 축소 (가격이 크게 올라 가치는 오히려 상승)
  //   3) 공급·누적 소모·시세 앵커를 새 기준으로 재설정
  // 다른 재료·플레이어 골드·장신구는 건드리지 않는다.
  rebaseMaterials() {
    for (const [key, tier] of Object.entries(MATERIAL_REBASE)) {
      if ((this.matTiers[key] || 0) >= tier) continue;
      const def = C.MATERIALS[key];
      if (!def) continue;
      const consumedOld = (this.stats.consumed && this.stats.consumed[key]) || 0;
      const oldTotal = (this.supply[key] || 0) + consumedOld;
      const ratio = oldTotal > def.total ? def.total / oldTotal : 1;
      // 1) 낡은 호가 회수 — 매수 에스크로는 골드로, 매도 잔량은 수량으로 되돌아온다
      const book = this.books[key] || { bids: [], asks: [] };
      for (const side of ['bids', 'asks']) {
        for (const o of [...(book[side] || [])]) {
          const owner = this.players.get(o.ownerId);
          if (owner) this.cancelOrder(owner.id, o.id, true);
          else { book[side] = (book[side] || []).filter((x) => x.id !== o.id); this.orders.delete(o.id); }
        }
      }
      // 2) 보유 수량 비례 축소 — 1장이라도 있던 사람은 1장은 남긴다
      if (ratio < 1) {
        for (const p of this.players.values()) {
          const q = p.inv ? (p.inv[key] || 0) : 0;
          if (q > 0) p.inv[key] = Math.max(1, Math.round(q * ratio));
        }
        for (const g of Object.values(this.guilds)) {
          if (!g || !g.treasury) continue;
          const q = g.treasury[key] || 0;
          if (q > 0) g.treasury[key] = Math.max(1, Math.round(q * ratio));
        }
      }
      // 3) 공급·누적 소모·시세 앵커를 새 기준으로
      const consumedNew = Math.round(consumedOld * ratio);
      if (this.stats.consumed) this.stats.consumed[key] = consumedNew;
      this.supply[key] = Math.max(0, def.total - consumedNew);
      this.lastPrice[key] = def.base;
      this.openPrice[key] = def.base;
      this.history[key] = [];
      this.volume24[key] = { qty: 0, notional: 0, buckets: [] };
      this.histVol[key] = 0;
      this.pulses[key] = nextPulse(this, this.tick);
      this.matTiers[key] = tier;
      this.log(`${U.withIga(def.name)} 새 기준 ${def.base.toLocaleString('ko-KR')}G로 개편되었습니다`, 'system');
      this.dirty = true;
    }
  }

  // ── AI 자금 보충 (기존 world.json 마이그레이션) ────────
  // T6·초월 유물 가격이 수억~수십억 G로 오르면서, 예전에 쌓아 둔 AI 골드로는 거래가 막힌다.
  // 세계를 한 번만(aiFundTier) 성향별 최소 보유액까지 채워, 배포 직후부터 T6·초월 유물
  // 시장이 실제로 돌게 한다. 이미 그 이상 가진 AI는 건드리지 않는다.
  ensureAiFunds() {
    let topped = 0; let total = 0;
    for (const p of this.players.values()) {
      if (p.kind !== 'ai') continue;
      if ((p.aiFundTier || 0) >= C.AI_FUND_TIER) continue;
      const floor = (C.AI_FUND_MIN && C.AI_FUND_MIN[p.disposition])
        || (C.AI_START_GOLD[p.disposition] || C.AI_START_GOLD.normal)[0];
      if (p.gold < floor) { total += floor - p.gold; p.gold = floor; topped += 1; }
      p.aiFundTier = C.AI_FUND_TIER;
    }
    if (topped > 0) {
      this.log(`${topped}명의 상인이 새 경제 규모에 맞춰 자금을 보충받았습니다`, 'system');
      this.dirty = true;
    }
    return { topped, total: Math.round(total) };
  }

  // 구버전 세계(재료 6종 시절)를 불러올 때, 새로 추가된 재료를 창세기와 같은 비율로 배분한다
  seedMissingMaterials() {
    const ais = [...this.players.values()].filter((p) => p.kind === 'ai');
    const mm = this.mm;
    for (const k of C.MATERIAL_KEYS) {
      let held = 0;
      for (const p of this.players.values()) held += p.inv[k] || 0;
      for (const g of Object.values(this.guilds)) held += g.treasury[k] || 0;
      const total = C.MATERIALS[k].total;
      if (held > total * 0.5) continue;
      const rest = total - held;
      const aiShare = Math.floor(rest * 0.70);
      const bookShare = Math.floor(rest * 0.04);
      const guildShare = rest - aiShare - bookShare;
      let left = aiShare;
      for (let i = 0; i < ais.length; i++) {
        const take = i === ais.length - 1 ? left : Math.floor((aiShare / ais.length) * (0.7 + this.rng() * 0.6));
        const q = Math.max(0, Math.min(left, take));
        ais[i].inv[k] = (ais[i].inv[k] || 0) + q;
        left -= q;
      }
      if (left > 0 && ais[0]) ais[0].inv[k] += left;
      if (mm) {
        mm.inv[k] = (mm.inv[k] || 0) + bookShare;
        // 새로 들어온 재료의 호가를 깔 자본도 함께 준다(유동성 풀 = 시장의 바닥).
        // 기존 재료는 held > 50%라 여기에 오지 않으므로, 새 재료를 들일 때만 한 번 늘어난다.
        mm.gold += Math.min(15000000, Math.round(bookShare * C.MATERIALS[k].base * 0.2));
      }
      const gw = guildTreasuryWeights(C.GUILDS);
      const gwSum = gw.reduce((a, b) => a + b, 0);
      C.GUILDS.forEach((g, i) => {
        const q = Math.floor(guildShare * gw[i] / gwSum);
        if (this.guilds[g.id]) this.guilds[g.id].treasury[k] = (this.guilds[g.id].treasury[k] || 0) + q;
      });
      this.log(`${C.MATERIALS[k].name} 신규 재료가 세계에 공급되었습니다`, 'system');
    }
  }

  // ── 호가창 유동성 유지 (아우렐리아 유동성 풀) ─────────────────
  // AI 호가가 소진돼도 최소 몇 단계의 얇은 호가가 항상 남게 한다.
  // 풀은 세계 총량 4%(창세기 배정)에서만 덜어 쓰고, 새 재료를 만들지 않는다.
  stabilizeBook() {
    const mm = this.mm || this.players.get('mm_pool');
    if (!mm) return;
    this.mm = mm;
    const LADDER = C.MM_LADDER_LEVELS;
    // T6·T7은 1개가 수백만~수천만 G라 호가 단계를 줄이되, 총수량이 늘어 6단까지는 깔아 둔다
    const ladderFor = (key) => (C.MATERIALS[key].tier >= 6 ? Math.min(LADDER, 6) : LADDER);
    for (const key of C.MATERIAL_KEYS) {
      const book = this.books[key];
      if (!book) continue;
      const lvl = this.bookLevelQty(key);
      const LAD = ladderFor(key);
      const band = this.priceBand(key);
      const raw = Math.max(1, Math.round(this.bookMid(key)));
      // 유동성 풀은 '앵커 ±밴드' 안에서만 호가를 깔아 준다 — 폭등한 시세를 따라가지 않는다
      const mid = U.clamp(raw, band.floor, band.cap);
      const step = Math.max(1, Math.round(mid * 0.0025));
      // 유동성 풀은 최우선 호가보다 바깥(±0.6% 이상)에만 깔린다.
      const edge = C.MM_EDGE;

      // 시세에서 멀리 남은 내 호가 회수 (재중심)
      for (const side of ['bids', 'asks']) {
        for (const o of [...book[side]]) {
          if (o.ownerId !== mm.id) continue;
          const far = side === 'asks' ? o.price > mid * (1 + edge + C.MM_KEEP_BAND) : o.price < mid * (1 - edge - C.MM_KEEP_BAND);
          if (far) this.cancelOrder(mm.id, o.id, true);
        }
      }

      const haveAt = (side, price) => (book[side] || []).some((o) => o.price === price && o.remaining > 0);
      // 매도 호가가 비면 세계 재고에서 바로 채운다 — "재고가 있는데 못 산다"를 없앤다
      if (!haveAt('asks', Math.round(mid * (1 + edge)))) this.ensurePoolStock(key, 0);
      let askLv = 0;
      for (let i = 0; i < LAD + 2; i++) {
        const price = Math.round(mid * (1 + edge) + step * i);
        if (haveAt('asks', price)) { askLv++; continue; }
        if (askLv >= LAD) break;
        const qty = Math.max(1, Math.round(lvl * C.MM_LEVEL_MULT * (0.55 + this.rng() * 0.7)));
        if ((mm.inv[key] || 0) < qty) {
          if (this.ensurePoolStock(key, qty) < qty) break;
        }
        if (this.bestBid(key) != null && price <= this.bestBid(key)) continue;
        const r = this.placeOrder(mm.id, { symbol: key, side: 'sell', price, qty });
        if (r.ok) askLv++;
      }
      let bidLv = 0;
      for (let i = 0; i < LAD + 2; i++) {
        const price = Math.max(1, Math.round(mid * (1 - edge) - step * i));
        if (haveAt('bids', price)) { bidLv++; continue; }
        if (bidLv >= LAD) break;
        const qty = Math.max(1, Math.round(lvl * C.MM_LEVEL_MULT * (0.55 + this.rng() * 0.7)));
        if (mm.gold < price * qty) { this.fundPool(); if (mm.gold < price * qty) break; }
        if (this.bestAsk(key) != null && price >= this.bestAsk(key)) continue;
        const r = this.placeOrder(mm.id, { symbol: key, side: 'buy', price, qty });
        if (r.ok) bidLv++;
      }
    }
    this.dirty = true;
  }

  // 유동성 풀 재고 보충 — "돈만 있으면 언제든 살 수 있게"
  // 티어별 목표만큼 세계 잔여분에서 풀로 옮겨 둔다. T6·T7은 재고가 바닥나면 세계 재생으로
  // 1분에 한 번 소량을 되살린다. (1.9는 T6·T7만 보충해 품질 상향권·T4·T5 매도 호가가 비었다)
  restockPool(force = false) {
    const mm = this.mm || this.players.get('mm_pool');
    if (!mm) return 0;
    let moved = 0;
    for (const k of C.MATERIAL_KEYS) {
      const def = C.MATERIALS[k];
      if (!def) continue;
      const want = this.poolTarget(k);
      let have = Math.floor(mm.inv[k] || 0);
      if (have >= want) continue;
      let avail = Math.max(0, Math.floor((this.supply[k] || 0) - this.poolReserve(k)));
      let add = Math.min(want - have, avail);
      if (add <= 0 && def.tier >= 6) add = Math.min(want - have, this.regenSupply(k, want - have));
      if (add <= 0) continue;
      mm.inv[k] = have + add;
      this.supply[k] = Math.max(0, (this.supply[k] || 0) - add);
      moved += add;
    }
    if (moved > 0 || force) this.dirty = true;
    return moved;
  }

  // 유동성 풀 운영 자금 — 매수 호가가 바닥나 큰 매도가 막히면 바닥을 다시 깔아 준다.
  // (게임 안의 '세계 은행' 역할: 풀 자금이 4천만G 아래로 떨어질 때만 1억 6천만G까지 보충)
  fundPool() {
    const mm = this.mm || this.players.get('mm_pool');
    if (!mm) return false;
    if (mm.gold >= C.MM_GOLD_FLOOR) return false;
    const add = Math.max(0, Math.round(C.MM_GOLD_TARGET - mm.gold));
    if (add <= 0) return false;
    mm.gold += add;
    mm.fundedTotal = (mm.fundedTotal || 0) + add;
    this.dirty = true;
    return true;
  }

  // ── 주문/거래소 ───────────────────────────────────────────
  bestBid(symbol) { const b = this.books[symbol]; return b && b.bids[0] ? b.bids[0].price : null; }
  bestAsk(symbol) { const b = this.books[symbol]; return b && b.asks[0] ? b.asks[0].price : null; }

  // 호가 한 단계의 기준 수량 (가격이 높을수록 잔량은 적게 → 단계별 금액은 비슷)
  bookLevelQty(symbol) {
    const def = C.MATERIALS[symbol];
    if (!def) return C.BOOK_MIN_QTY;
    // T6 창세 재료는 세계 수량 자체가 몇천 개뿐이라 호가 한 단계도 1~2개로 얇게 둔다
    const minQ = def.tier >= 6 ? 1 : C.BOOK_MIN_QTY;
    return U.clamp(Math.round(C.BOOK_LEVEL_NOTIONAL / Math.max(1, def.base)), minQ, C.BOOK_MAX_QTY);
  }

  // 재료별 수요 파동 — AI 호가 공격 방향·강도를 결정한다
  pulseOf(symbol) {
    const p = this.pulses[symbol];
    if (!p || this.tick >= p.until) return { dir: 0, intensity: 0, until: this.tick };
    return p;
  }

  updatePulses() {
    for (const k of C.MATERIAL_KEYS) {
      const p = this.pulses[k];
      if (p && this.tick < p.until) continue;
      this.pulses[k] = nextPulse(this, this.tick);
    }
  }

  // 호가 단계를 가격별로 합산해 돌려준다 (같은 가격에 여러 주문이 쌓이는 것을 한 단계로 표시)
  bookSide(symbol, side, limit = 12) {
    const b = this.books[symbol];
    const arr = b ? b[side] : null;
    if (!arr || !arr.length) return [];
    const out = [];
    for (const o of arr) {
      if (!o || o.remaining <= 0) continue;
      const last = out[out.length - 1];
      if (last && last.price === o.price) { last.qty += o.remaining; continue; }
      if (out.length >= limit) break;
      out.push({ price: o.price, qty: o.remaining });
    }
    return out;
  }

  // ── 시세 앵커·밴드 (AURELIA 1.10) ───────────────────────
  // 1.9까지는 유동성 풀이 '마지막 체결가'를 따라가서 대량 매수 한 번에 시세가 복리로
  // 치솟았다(석탄 70G → 6만 G). 이제 재료마다 앵커가 있고, 앵커는 기준가의
  // 0.35~3.5배 안에서만 움직인다. 체결·호가·시세는 앵커 ±6%로 제한된다.
  priceAnchor(symbol) {
    const def = C.MATERIALS[symbol];
    if (!def) return 1;
    if (!this.anchor) this.anchor = {};
    let a = Number(this.anchor[symbol]);
    if (!Number.isFinite(a) || a <= 0) a = def.base;
    return U.clamp(a, def.base * C.ANCHOR_MIN, def.base * C.ANCHOR_MAX);
  }

  priceBand(symbol) {
    const a = this.priceAnchor(symbol);
    return {
      anchor: a,
      cap: Math.max(1, Math.round(a * (1 + C.PRICE_BAND))),
      floor: Math.max(1, Math.round(a * (1 - C.PRICE_BAND))),
    };
  }

  bookMid(symbol) {
    const bb = this.bestBid(symbol); const ba = this.bestAsk(symbol);
    if (bb != null && ba != null) return (bb + ba) / 2;
    if (bb != null) return bb; if (ba != null) return ba;
    return this.lastPrice[symbol] || C.MATERIALS[symbol].base;
  }

  midPrice(symbol) {
    const raw = this.bookMid(symbol);
    const a = this.priceAnchor(symbol);
    // 호가창에 남은 이상 호가가 시세를 끌고 가지 않게 앵커 주변으로 한 번 더 자른다 (1.12: 밴드와 동일하게 ±6%)
    return U.clamp(raw, a * (1 - C.PRICE_BAND), a * (1 + C.PRICE_BAND));
  }

  // 앵커는 1초마다: 시세를 위로는 천천히(0.35%/s), 아래로는 빠르게(1.2%/s) 따라가고,
  // 동시에 기준가 쪽으로 서서히 돌아간다(10분 반감기). 급등은 못 따라가고 고점은 가라앉는다.
  updateAnchors() {
    if (!this.anchor) this.anchor = {};
    const baseRate = 1 - Math.pow(0.5, 1 / Math.max(1, C.ANCHOR_BASE_HALF));
    for (const k of C.MATERIAL_KEYS) {
      const def = C.MATERIALS[k];
      const a0 = this.priceAnchor(k);
      // 1.12 — 호가창에 남은 밴드 밖 고가·저가 호가(사용자가 적은 그대로 접수된 지정가)는
      // 앵커를 끌고 가지 못하게 밴드 안으로 잘라서 본다.
      const rawMid = this.bookMid(k);
      const mid = U.clamp(rawMid, a0 * (1 - C.PRICE_BAND), a0 * (1 + C.PRICE_BAND));
      const follow = mid > a0 ? C.ANCHOR_UP_FOLLOW : C.ANCHOR_DOWN_FOLLOW;
      let a = a0 + (mid - a0) * follow;
      a += (def.base - a) * baseRate;
      this.anchor[k] = U.clamp(a, def.base * C.ANCHOR_MIN, def.base * C.ANCHOR_MAX);
    }
  }

  // ── 유동성 풀 재고 ("돈만 있으면 언제든 살 수 있게") ──────
  poolTarget(symbol) {
    const def = C.MATERIALS[symbol];
    if (!def) return 0;
    const ratio = C.POOL_STOCK_RATIO[def.tier] || 0.004;
    return Math.max(20, Math.round(def.total * ratio));
  }

  poolReserve(symbol) {
    const def = C.MATERIALS[symbol];
    return def ? Math.round(def.total * C.POOL_RESERVE_RATIO) : 0;
  }

  // T6·T7 재고가 바닥나면 1분에 한 번 세계 총량의 0.4%를 '세계 재생'으로 되살린다.
  // (1.9에서 T6 총수량이 레시피보다 적어 하루 만에 세계 재고가 0이 되고 매수가 막혔다)
  regenSupply(symbol, need) {
    const def = C.MATERIALS[symbol];
    if (!def || def.tier < 6) return 0;
    if ((this.supply[symbol] || 0) >= def.total * C.POOL_REGEN_FLOOR) return 0;
    if (!this.regenAt) this.regenAt = {};
    const t = now();
    if (t - (this.regenAt[symbol] || 0) < C.POOL_REGEN_EVERY * 1000) return 0;
    // 1.11 — 티어별 재생 비율(사용자: AI 유물 제작 4배 + T8 추가). 품리면 빠르게 채운다.
    const ratio = typeof C.POOL_REGEN_RATIO === 'object'
      ? (C.POOL_REGEN_RATIO[def.tier] || C.POOL_REGEN_RATIO[7] || 0.012)
      : C.POOL_REGEN_RATIO;
    const add = Math.max(1, Math.min(Math.max(1, need), Math.round(def.total * ratio)));
    this.supply[symbol] = (this.supply[symbol] || 0) + add;
    this.regenAt[symbol] = t;
    this.dirty = true;
    return add;
  }

  // 풀 재고를 세계 잔여분에서 채운다. need>0 이면 그만큼을 보장하려고 시도한다.
  // 반환값 = 현재 풀이 팔 수 있는 재고.
  ensurePoolStock(symbol, need = 0) {
    const mm = this.mm || this.players.get('mm_pool');
    const def = C.MATERIALS[symbol];
    if (!mm || !def) return 0;
    let have = Math.floor(mm.inv[symbol] || 0);
    const want = need > 0 ? Math.max(0, need - have) : Math.max(0, this.poolTarget(symbol) - have);
    if (want <= 0) return have;
    let avail = Math.max(0, Math.floor((this.supply[symbol] || 0) - this.poolReserve(symbol)));
    if (avail < want) avail += this.regenSupply(symbol, want - avail);
    const add = Math.min(want, avail);
    if (add > 0) {
      if (!mm.inv) mm.inv = {};
      mm.inv[symbol] = have + add;
      this.supply[symbol] = Math.max(0, (this.supply[symbol] || 0) - add);
      this.dirty = true;
      have += add;
    }
    return have;
  }

  // 지금 시장가 매수로 살 수 있는 수량 (호가 + 풀 재고 + 세계 잔여분)
  poolSellable(symbol) {
    const mm = this.mm || this.players.get('mm_pool');
    const have = mm ? Math.floor(mm.inv[symbol] || 0) : 0;
    const spare = Math.max(0, Math.floor((this.supply[symbol] || 0) - this.poolReserve(symbol)));
    return have + spare;
  }

  // ── T6·T7 AI 매수 속도 제한 (세계 전체 분당 한도) ─────────
  // AI 480명이 희귀 재료를 몇 분 만에 쓸어 담아 세계 재고가 0이 되는 것을 막는다.
  // 사람의 매수는 제한하지 않는다("돈만 있으면 언제든 살 수 있게").
  tierBudgetCap(symbol) {
    const def = C.MATERIALS[symbol];
    if (!def || def.tier < 6) return Infinity;
    if (def.tier >= 8) return C.AI_T8_BUY_PER_MIN;
    return def.tier >= 7 ? C.AI_T7_BUY_PER_MIN : C.AI_T6_BUY_PER_MIN;
  }

  refillTierBudget() {
    if (!this.tierBudget) this.tierBudget = {};
    for (const k of C.MATERIAL_KEYS) {
      const cap = this.tierBudgetCap(k);
      if (!Number.isFinite(cap)) continue;
      const cur = this.tierBudget[k] || 0;
      this.tierBudget[k] = Math.min(cap, cur + cap / 60);
    }
  }

  // AI가 지금 살 수 있는 수량 (남은 분당 한도). 0이면 다음 분에 다시 열린다.
  takeTierBudget(symbol, want) {
    const cap = this.tierBudgetCap(symbol);
    if (!Number.isFinite(cap)) return want;
    if (!this.tierBudget) this.tierBudget = {};
    const left = Math.floor(this.tierBudget[symbol] || 0);
    const take = Math.max(0, Math.min(want, left));
    if (take > 0) this.tierBudget[symbol] = (this.tierBudget[symbol] || 0) - take;
    return take;
  }

  placeOrder(playerId, spec) {
    const p = this.players.get(playerId);
    if (!p) return { ok: false, error: '플레이어를 찾을 수 없습니다' };
    const symbol = String(spec.symbol || '');
    const side = spec.side === 'sell' ? 'sell' : 'buy';
    const type = spec.type === 'market' ? 'market' : 'limit';
    if (!C.MATERIALS[symbol]) return { ok: false, error: '거래할 수 없는 품목입니다' };
    let qty = Math.floor(Number(spec.qty));
    if (!Number.isFinite(qty) || qty <= 0) return { ok: false, error: '수량을 확인해 주세요' };
    qty = Math.min(qty, 500000);

    if (type === 'market') return this.marketOrder(p, symbol, side, qty);

    let price = Math.round(Number(spec.price));
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: '가격을 확인해 주세요' };
    price = Math.min(price, 100000000000);
    // AURELIA 1.12 — 사용자가 적은 지정가는 **그대로** 접수된다(매도 호가와 매칭 · 지정가 대기).
    // 다만 시세 밴드를 벗어난 가격은 '시세(last)·앵커·유동성 풀 호가'에 반영하지 않는다.
    // (고가 지정가 하나로 시세가 폭등하는 것만 막고, 주문 금액 자체는 건드리지 않는다)
    let notice = null;
    const band = this.priceBand(symbol);
    if (side === 'buy' && price > band.cap) {
      notice = `지정가 그대로 접수됩니다 · 이 가격은 시세에 반영되지 않습니다 (시세 반영 ${band.floor.toLocaleString('ko-KR')}~${band.cap.toLocaleString('ko-KR')}G)`;
    } else if (side === 'sell' && price < band.floor) {
      notice = `지정가 그대로 접수됩니다 · 이 가격은 시세에 반영되지 않습니다 (시세 반영 ${band.floor.toLocaleString('ko-KR')}~${band.cap.toLocaleString('ko-KR')}G)`;
    }
    const cost = price * qty;

    if (side === 'buy') {
      if (p.gold < cost) return { ok: false, error: '골드가 부족합니다 (에스크로 잠금 실패)' };
      p.gold -= cost;
      p.totalSpent += cost;
    } else {
      if ((p.inv[symbol] || 0) < qty) return { ok: false, error: '보유 수량이 부족합니다' };
      p.inv[symbol] -= qty;
    }

    const order = {
      id: 'o_' + (this.seq++).toString(36) + Math.floor(this.rng() * 1e6).toString(36),
      symbol, side, price, qty, remaining: qty, ownerId: p.id, type: 'limit',
      escrow: side === 'buy' ? cost : 0, createdAt: now(), seq: this.seq, status: 'open',
    };
    this.orders.set(order.id, order);
    p.orders.push(order.id);
    const fills = this.match(order);
    if (order.remaining > 0) {
      this.insert(order);
    } else {
      order.status = 'filled';
      this.removeOpenOrder(p, order.id);
    }
    this.dirty = true;
    return { ok: true, order: this.orderView(order), fills, spent: side === 'buy' ? cost - order.escrow : 0, notice };
  }

  marketOrder(p, symbol, side, qty) {
    if (side === 'sell' && (p.inv[symbol] || 0) < qty) {
      return { ok: false, code: 'QTY', error: '보유 수량이 부족합니다' };
    }
    // [1.10] "재고가 있는데 안 사지는" 경우 차단 — 주문을 만들기 전에 살 수 있는 물량을 확인한다.
    if (side === 'buy') {
      // 호가·풀 재고가 모두 비었으면 세계 잔여분(필요하면 재생)에서 즉시 채워 본다
      if (this.maxBuyQty(symbol) <= 0) this.ensurePoolStock(symbol, Math.min(qty, Math.max(1, this.poolTarget(symbol))));
      if (this.maxBuyQty(symbol) <= 0) {
        return { ok: false, code: 'EMPTY_BOOK', error: '지금 살 수 있는 물량이 없습니다 · 잠시 후 다시 시도해 주세요' };
      }
      const px = this.bestAsk(symbol) || this.midPrice(symbol);
      if (p.gold < px) return { ok: false, code: 'GOLD', error: `골드가 부족합니다 · 1개 ${U.fmtGold(px)}G` };
    }
    if (side === 'sell') p.inv[symbol] -= qty;
    const taker = {
      id: 'm_' + (this.seq++).toString(36), symbol, side, qty, remaining: qty,
      ownerId: p.id, type: 'market', price: side === 'buy' ? Number.MAX_SAFE_INTEGER : 0, escrow: 0,
      createdAt: now(), seq: this.seq, status: 'open',
    };
    const fills = this.match(taker);
    // 호가를 다 훑고도 남은 수량은 유동성 풀이 바로 받아준다 — "바로바로 다 팔리고 다 들어오게".
    const poolFill = this.poolBackstop(p, taker, side, fills);
    if (side === 'sell' && taker.remaining > 0) {
      p.inv[symbol] = (p.inv[symbol] || 0) + taker.remaining;
    }
    const spent = fills.reduce((s, f) => s + f.price * f.qty, 0);
    const gotQty = fills.reduce((s, f) => s + f.qty, 0);
    taker.status = taker.remaining === 0 ? 'filled' : 'partial';
    this.dirty = true;
    if (gotQty <= 0) {
      // 한 개도 사지 못했다면 '있다는데 안 산다' 대신 정확한 이유를 돌려준다
      return {
        ok: false,
        code: side === 'buy' ? (p.gold < (this.bestAsk(symbol) || this.midPrice(symbol)) ? 'GOLD' : 'EMPTY_BOOK') : 'NO_BID',
        error: side === 'buy'
          ? (p.gold < (this.bestAsk(symbol) || this.midPrice(symbol)) ? '골드가 부족합니다' : '지금 살 수 있는 물량이 없습니다 · 잠시 후 다시 시도해 주세요')
          : '지금 팔 수 있는 매수 호가가 없습니다',
        fills, filled: 0, unfilled: taker.remaining, side, avgPrice: null, poolFill: null,
      };
    }
    return {
      ok: true, fills, filled: qty - taker.remaining, unfilled: taker.remaining,
      side, avgPrice: gotQty ? Math.round(spent / gotQty) : null,
      poolFill: poolFill || null,
      note: taker.remaining > 0 ? `${taker.remaining}개는 물량·골드가 모자라 채우지 못했습니다` : null,
    };
  }

  // 지금 시장가 매수로 받을 수 있는 최대 수량 (호가 + 유동성 풀 + 세계 잔여분)
  maxBuyQty(symbol) {
    const book = this.books[symbol];
    let asks = 0;
    if (book) for (const o of book.asks) asks += Math.max(0, o.remaining || 0);
    return asks + this.poolSellable(symbol);
  }


  // ── 유동성 풀 잔량 보증 ───────────────────────────────
  // 시장가 주문이 호가창을 다 먹고 남은 수량을 풀이 마지막 상대로 받아준다.
  //  · 매도 잔량 → 풀이 지금 시세에서 0.4% 낮은 가격에 전량 매수
  //  · 매수 잔량 → 풀이 보유 재료를 0.4% 높은 가격에 전량 매도(재료는 즉시 인벤 입고)
  // [1.10] 가격은 앵커 밴드(±6%) 안으로 제한하고, 풀 재고가 모자라면 세계 잔여분에서
  // 즉시 채워 '재고가 있는데 못 사는' 일이 없게 한다.
  poolBackstop(p, taker, side, fills) {
    const mm = this.mm || this.players.get('mm_pool');
    if (!mm || !taker || taker.remaining <= 0 || mm.id === p.id) return null;
    const symbol = taker.symbol;
    const band = this.priceBand(symbol);
    const last = fills.length ? fills[fills.length - 1].price : null;
    const cap = Math.max(1, Math.floor(C.MM_BACKSTOP_MAX_G));
    const t = now();

    if (side === 'sell') {
      this.fundPool();
      const ref = last || this.bestBid(symbol) || this.lastPrice[symbol] || C.MATERIALS[symbol].base;
      const price = U.clamp(Math.round(ref * (1 - C.MM_BACKSTOP_SLIP)), band.floor, band.cap);
      const qty = Math.min(taker.remaining, Math.floor(cap / price), Math.floor(mm.gold / price));
      if (qty <= 0) return null;
      const gross = price * qty;
      const fee = Math.max(0, Math.round(gross * C.EXCHANGE_FEE));
      mm.gold -= gross;
      mm.inv[symbol] = (mm.inv[symbol] || 0) + qty;
      mm.buys += 1;
      p.gold += gross - fee;
      p.totalEarned += gross - fee;
      p.sells += 1;
      this.feePool += fee;
      this.feesCollected += fee;
      taker.remaining -= qty;
      this.recordVolume(symbol, qty, gross, t);
      this.histVol[symbol] = (this.histVol[symbol] || 0) + qty;
      this.lastPrice[symbol] = U.clamp(price, band.floor, band.cap);
      this.trades.push({
        id: 'tr_' + (this.seq++).toString(36), symbol, price, qty, gross,
        buyerId: mm.id, sellerId: p.id, buyerName: mm.name, sellerName: p.name,
        side: 'sell', t: t, buyOrderId: null, sellOrderId: null, pool: true,
      });
      if (this.trades.length > 400) this.trades.shift();
      this.stats.exchangeTrades += 1;
      const rec = { price, qty, symbol, makerId: mm.id, pool: true };
      fills.push(rec);
      return rec;
    }

    const ref = last || this.bestAsk(symbol) || this.lastPrice[symbol] || C.MATERIALS[symbol].base;
    const price = U.clamp(Math.round(ref * (1 + C.MM_BACKSTOP_SLIP)), band.floor, band.cap);
    const need = Math.min(taker.remaining, Math.floor(cap / price));
    // 세계 잔여분에서 즉시 충당 — "재고가 있는데 매수 실패"의 핵심 수정
    const stock = this.ensurePoolStock(symbol, need);
    const qty = Math.min(need, stock, Math.floor(p.gold / price));
    if (qty <= 0) return null;
    const gross = price * qty;
    const fee = Math.max(0, Math.round(gross * C.EXCHANGE_FEE));
    mm.inv[symbol] = stock - qty;
    mm.gold += gross - fee;
    mm.totalEarned += gross - fee;
    mm.sells += 1;
    p.gold -= gross;
    p.totalSpent += gross;
    p.inv[symbol] = (p.inv[symbol] || 0) + qty;
    p.buys += 1;
    this.feePool += fee;
    this.feesCollected += fee;
    taker.remaining -= qty;
    const mdef = C.MATERIALS[symbol] || { name: symbol, icon: '📦' };
    this.noteInbound(p, {
      kind: 'instant',
      symbol, name: mdef.name, icon: mdef.icon, qty,
      orderQty: taker.qty, filled: taker.qty - taker.remaining, remaining: Math.max(0, taker.remaining),
      price,
    });
    this.recordVolume(symbol, qty, gross, t);
    this.histVol[symbol] = (this.histVol[symbol] || 0) + qty;
    this.lastPrice[symbol] = U.clamp(price, band.floor, band.cap);
    this.trades.push({
      id: 'tr_' + (this.seq++).toString(36), symbol, price, qty, gross,
      buyerId: p.id, sellerId: mm.id, buyerName: p.name, sellerName: mm.name,
      side: 'buy', t, buyOrderId: null, sellOrderId: null, pool: true,
    });
    if (this.trades.length > 400) this.trades.shift();
    this.stats.exchangeTrades += 1;
    const rec = { price, qty, symbol, makerId: mm.id, pool: true };
    fills.push(rec);
    return rec;
  }

  match(taker) {
    const book = this.books[taker.symbol];
    const opp = taker.side === 'buy' ? book.asks : book.bids;
    const fills = [];
    // [1.10] 체결도 앵커 밴드(±6%) 안에서만 — 호가창에 남은 이상 고가/저가와 만나도 시세를 끌고 가지 않는다.
    const band = this.priceBand(taker.symbol);

    while (taker.remaining > 0 && opp.length) {
      const maker = opp[0];
      if (maker.remaining <= 0) { opp.shift(); continue; }
      // AURELIA 1.12 — 시장가 주문은 밴드 밖 이상 호가를 뒤지지 않는다(예상 못한 고가 체결 방지).
      // 반면 **지정가**는 사용자가 적은 금액 그대로 체결된다(밴드 밖 체결은 시세에만 안 반영).
      if (taker.type !== 'limit') {
        if (taker.side === 'buy' && maker.price > band.cap) break;
        if (taker.side === 'sell' && maker.price < band.floor) break;
      }
      if (taker.type === 'limit') {
        if (taker.side === 'buy' && taker.price < maker.price) break;
        if (taker.side === 'sell' && taker.price > maker.price) break;
      }
      let q = Math.min(taker.remaining, maker.remaining);
      if (taker.type === 'market' && taker.side === 'buy') {
        const buyer = this.players.get(taker.ownerId);
        const afford = Math.floor(buyer.gold / maker.price);
        if (afford <= 0) break;
        q = Math.min(q, afford);
        if (q <= 0) break;
      }
      const price = maker.price;
      if (taker.side === 'buy') this.applyFill(taker, maker, price, q, 'buy');
      else this.applyFill(maker, taker, price, q, 'sell');
      fills.push({ price, qty: q, symbol: taker.symbol, makerId: maker.ownerId });
      if (maker.remaining <= 0) {
        maker.status = 'filled';
        this.removeOpenOrder(this.players.get(maker.ownerId), maker.id);
        const i = opp.indexOf(maker); if (i >= 0) opp.splice(i, 1);
      }
    }
    return fills;
  }

  applyFill(buyOrder, sellOrder, price, qty, takerSide = 'buy') {
    const buyer = this.players.get(buyOrder.ownerId);
    const seller = this.players.get(sellOrder.ownerId);
    const gross = price * qty;
    if (!buyer || !seller) return;
    if (buyOrder.type === 'market') {
      buyer.gold -= gross;
      buyer.totalSpent += gross;
    } else {
      buyOrder.escrow -= buyOrder.price * qty;
      if (buyOrder.price > price) {
        const refund = (buyOrder.price - price) * qty;
        buyer.gold += refund;
        buyer.totalSpent -= refund;
      }
    }
    const rate = this.feeRate(seller, C.EXCHANGE_FEE);
    const fee = Math.max(0, Math.round(gross * rate));
    seller.gold += gross - fee;
    seller.totalEarned += gross - fee;
    seller.sells += 1;
    this.feePool += fee;
    this.feesCollected += fee;

    const symbol = buyOrder.symbol;
    buyer.inv[symbol] = (buyer.inv[symbol] || 0) + qty;
    buyer.buys += 1;
    buyOrder.remaining -= qty;
    sellOrder.remaining -= qty;

    // 입고 이벤트: 부분 체결 'fill' · 전량 체결 'complete' · 시장가 'instant'
    const mdef = C.MATERIALS[symbol];
    const isLimit = buyOrder.type === 'limit';
    this.noteInbound(buyer, {
      kind: !isLimit ? 'instant' : (buyOrder.remaining <= 0 ? 'complete' : 'fill'),
      symbol,
      name: mdef ? mdef.name : symbol,
      icon: mdef ? mdef.icon : '📦',
      qty,
      orderQty: buyOrder.qty || qty,
      filled: isLimit ? buyOrder.qty - buyOrder.remaining : qty,
      remaining: Math.max(0, buyOrder.remaining),
      orderId: buyOrder.id,
      price,
    });

    this.recordVolume(symbol, qty, gross, now());
    this.histVol[symbol] = (this.histVol[symbol] || 0) + qty;
    const band = this.priceBand(symbol);
    this.lastPrice[symbol] = U.clamp(price, band.floor, band.cap);

    const trade = {
      id: 'tr_' + (this.seq++).toString(36), symbol, price, qty, gross,
      buyerId: buyer.id, sellerId: seller.id,
      buyerName: buyer.name, sellerName: seller.name,
      side: takerSide,
      t: now(), buyOrderId: buyOrder.id, sellOrderId: sellOrder.id,
    };
    this.trades.push(trade);
    if (this.trades.length > 400) this.trades.shift();
    this.stats.exchangeTrades += 1;
  }

  insert(order) {
    const b = this.books[order.symbol];
    const arr = order.side === 'buy' ? b.bids : b.asks;
    arr.push(order);
    arr.sort(order.side === 'buy'
      ? (a, z) => z.price - a.price || a.seq - z.seq
      : (a, z) => a.price - z.price || a.seq - z.seq);
  }

  removeOpenOrder(player, orderId) {
    if (player) player.orders = player.orders.filter((id) => id !== orderId);
    if (player) player.listings = player.listings;
  }

  cancelOrder(playerId, orderId, silent = false) {
    const p = this.players.get(playerId);
    const order = this.orders.get(orderId);
    if (!p || !order) return { ok: false, error: '주문을 찾을 수 없습니다' };
    if (order.ownerId !== p.id) return { ok: false, error: '내 주문이 아닙니다' };
    if (order.status !== 'open') return { ok: false, error: '이미 종료된 주문입니다' };
    const book = this.books[order.symbol];
    const arr = order.side === 'buy' ? book.bids : book.asks;
    const i = arr.findIndex((o) => o.id === order.id);
    if (i >= 0) arr.splice(i, 1);
    if (order.side === 'buy') {
      const refund = order.price * order.remaining;
      p.gold += refund;
      p.totalSpent -= refund;
      order.escrow = 0;
    } else {
      p.inv[order.symbol] = (p.inv[order.symbol] || 0) + order.remaining;
    }
    order.remaining = 0;
    order.status = 'canceled';
    p.orders = p.orders.filter((id) => id !== orderId);
    this.dirty = true;
    if (!silent) this.log(`${p.name} 님이 ${C.MATERIALS[order.symbol].name} ${order.side === 'buy' ? '매수' : '매도'} 주문을 취소했습니다`, 'human');
    return { ok: true };
  }

  orderView(o) {
    return {
      id: o.id, symbol: o.symbol, symbolName: C.MATERIALS[o.symbol] ? C.MATERIALS[o.symbol].name : o.symbol,
      side: o.side, price: o.price, qty: o.qty, remaining: o.remaining, status: o.status, t: o.createdAt,
    };
  }

  // ── 제작/강화/상향 ────────────────────────────────────────
  craft(playerId, type) {
    const p = this.players.get(playerId);
    const def = C.ITEM_TYPES[type];
    if (!p || !def) return { ok: false, error: '제작할 수 없는 아이템입니다' };
    for (const [k, q] of Object.entries(def.recipe)) {
      if ((p.inv[k] || 0) < q) return { ok: false, error: `${U.withIga(C.MATERIALS[k].name)} 부족합니다` };
    }
    for (const [k, q] of Object.entries(def.recipe)) {
      p.inv[k] -= q;
      this.consume(k, q);
    }
    const quality = Math.max(1, Math.min(100, Math.round(12 + 76 * Math.pow(this.rng(), 0.92) + (this.rng() < 0.06 ? 12 : 0))));
    const passive = { key: C.PASSIVE_KEYS[Math.floor(this.rng() * C.PASSIVE_KEYS.length)] };
    const item = {
      uid: 'it_' + (this.seq++).toString(36) + Math.floor(this.rng() * 1e6).toString(36),
      type, quality, enh: 0, passive, ownerId: p.id, equipped: false, listed: false,
      craftedBy: p.id, craftedAt: now(),
    };
    this.items.set(item.uid, item);
    p.items.push(item.uid);
    this.stats.crafts += 1;
    this.dirty = true;
    return { ok: true, item: this.viewItem(item, p) };
  }

  consume(symbol, qty) {
    this.supply[symbol] = Math.max(0, (this.supply[symbol] || 0) - qty);
    this.stats.consumed[symbol] = (this.stats.consumed[symbol] || 0) + qty;
  }

  // ── 부족 재료 일괄 매수 ("장비 재료 한 번에 사기") ────────
  // 거래소 매도 호가를 싼 순서대로 훑어 qty 개를 사는 데 드는 체결 수량·금액을 구한다.
  // (주문은 넣지 않는 견적 — 시장가 매수가 소비하는 순서와 같다)
  askQuote(symbol, qty) {
    const book = this.books[symbol];
    let left = Math.max(0, Math.floor(Number(qty) || 0));
    let got = 0; let cost = 0; let levels = 0; let top = null; let worst = null;
    if (book && left > 0) {
      for (const o of book.asks) {
        if (left <= 0) break;
        if (!o || o.remaining <= 0) continue;
        if (top == null) top = o.price;
        const q = Math.min(left, o.remaining);
        got += q; cost += q * o.price;
        left -= q; levels += 1; worst = o.price;
      }
    }
    // 호가가 모자라면 유동성 풀(세계 잔여분 포함) 잔량 보증까지 견적에 넣는다 — "바로바로 다 사진다"
    if (left > 0) {
      const band = this.priceBand(symbol);
      const price = U.clamp(Math.round(
        (this.bestAsk(symbol) || this.lastPrice[symbol] || C.MATERIALS[symbol].base) * (1 + C.MM_BACKSTOP_SLIP)),
      band.floor, band.cap);
      const q = Math.min(left, this.poolSellable(symbol));
      if (q > 0) {
        if (top == null) top = price;
        got += q; cost += q * price;
        left -= q; levels += 1; worst = price;
      }
    }
    return { qty: got, cost: Math.round(cost), levels, top, worst, avg: got ? Math.round(cost / got) : null };
  }

  // 완제품 하나를 만들기 위해 지금 부족한 재료만 추려서 견적을 낸다 (실행 없음)
  missingPlan(player, type) {
    const def = C.ITEM_TYPES[type];
    if (!player || !def) return null;
    const pending = new Map(this.pendingInbound(player).map((r) => [r.symbol, r.remaining]));
    const items = [];
    let cost = 0; let needQty = 0; let buyQty = 0; let shortQty = 0;
    for (const [symbol, qty] of Object.entries(def.recipe)) {
      const lack = qty - (player.inv[symbol] || 0);
      if (lack <= 0) continue;
      const quote = this.askQuote(symbol, lack);
      const mat = C.MATERIALS[symbol] || { name: symbol, icon: '📦', tier: 0, base: 1 };
      const short = Math.max(0, lack - quote.qty);
      items.push({
        key: symbol, name: mat.name, icon: mat.icon, tier: mat.tier,
        need: lack, avail: quote.qty, short, cost: quote.cost,
        avg: quote.avg, top: quote.top, worst: quote.worst,
        pending: pending.get(symbol) || 0,
        last: this.lastPrice[symbol] || mat.base,
      });
      cost += quote.cost; needQty += lack; buyQty += quote.qty; shortQty += short;
    }
    return {
      type, name: def.name, icon: def.icon, items,
      count: items.length, needQty, buyQty, shortQty,
      cost, gold: Math.round(player.gold),
      goldEnough: cost <= player.gold,
      short: Math.max(0, Math.round(cost - player.gold)),
      craftable: items.length === 0,
    };
  }

  // 부족분만 거래소에서 시장가로 한 번에 사들인다 — 견적·골드 확인·슬리피지 가드까지
  // 한 번의 호출 안에서 처리하므로(중간에 다른 주문이 끼어들 수 없다) 실제 지출은 견적과 같다.
  buyMissingMaterials(playerId, type, spec = {}) {
    const p = this.players.get(playerId);
    const def = C.ITEM_TYPES[type];
    if (!p || !def) return { ok: false, error: '제작할 수 없는 아이템입니다' };
    const plan = this.missingPlan(p, type);
    if (!plan.items.length) {
      return { ok: false, code: 'READY', error: `${def.name} 재료가 이미 충분합니다`, craftable: true, plan };
    }
    if (plan.buyQty <= 0) {
      return { ok: false, code: 'EMPTY_BOOK', error: '거래소에 매도 물량이 없습니다. 잠시 후 다시 시도해 주세요', plan };
    }
    if (plan.cost > p.gold) {
      return { ok: false, code: 'GOLD', error: `골드가 부족합니다 · ${U.fmtGold(plan.cost - p.gold)}G 더 필요`, plan };
    }
    // 예상가 대비 급등 안전장치 — 클라이언트가 본 금액에서 너무 올랐으면 멈추고 새 금액을 안내한다.
    const expected = Math.round(Number(spec.expected) || 0);
    const slipMax = Math.max(0, Math.min(0.5, Number(spec.slipMax != null ? spec.slipMax : C.MISSING_SLIP_MAX)));
    if (expected > 0 && plan.cost > expected * (1 + slipMax) + 1) {
      const over = Math.round((plan.cost / expected - 1) * 1000) / 10;
      return {
        ok: false, code: 'SLIPPAGE', plan, expected,
        error: `시세가 올라 예상 ${U.fmtGold(expected)}G보다 ${over}% 비쌉니다 · 새 금액 ${U.fmtGold(plan.cost)}G로 다시 확인해 주세요`,
      };
    }

    // 실행 — 재료마다 지금 호가로 부족분 시장가 매수 (수수료·길드 배당·입고 기록은 기존 규칙 그대로)
    const rows = [];
    let spent = 0; let bought = 0;
    for (const it of plan.items) {
      if (it.avail <= 0) {
        rows.push({ key: it.key, name: it.name, icon: it.icon, need: it.need, bought: 0, spent: 0, avg: null, short: it.need, pending: it.pending });
        continue;
      }
      if (p.gold <= 0) {
        // 앞 재료를 사다 골드가 바닥나면 남은 재료는 건너뛴다(사지 못한 수량을 그대로 알려 준다)
        rows.push({ key: it.key, name: it.name, icon: it.icon, need: it.need, bought: 0, spent: 0, avg: null, short: it.need, pending: it.pending, skipped: 'GOLD' });
        continue;
      }
      const before = p.gold;
      const out = this.marketOrder(p, it.key, 'buy', it.need);
      const qty = out && out.ok ? (out.filled || 0) : 0;
      const use = before - p.gold;
      rows.push({
        key: it.key, name: it.name, icon: it.icon, need: it.need,
        bought: qty, spent: Math.round(use),
        avg: out && out.ok ? out.avgPrice : null,
        short: Math.max(0, it.need - qty), pending: it.pending,
      });
      spent += use; bought += qty;
    }
    this.dirty = true;
    const after = this.missingPlan(p, type);
    const lines = rows.filter((r) => r.bought > 0).length;
    this.log(`${p.name} 님이 ${def.name} 부족 재료 ${lines}종 ${bought}개를 거래소에서 한 번에 매수 (${U.fmtGold(spent)}G)`, 'human');
    return {
      ok: true, type, name: def.name, icon: def.icon, rows,
      count: lines, bought, spent: Math.round(spent),
      expected: expected || plan.cost,
      shortQty: after.shortQty, craftable: after.craftable, plan: after,
    };
  }

  // ── 보유 재료 일괄 매도 ("매도도 한 번에") ─────────────
  // 거래소 매수 호가를 높은 가격부터 훑어 qty 개를 파는 데 받는 수량·금액을 구한다.
  bidQuote(symbol, qty) {
    const book = this.books[symbol];
    let left = Math.max(0, Math.floor(Number(qty) || 0));
    let got = 0; let cost = 0; let levels = 0; let worst = null;
    if (book && left > 0) {
      for (const o of book.bids) {
        if (left <= 0) break;
        if (!o || o.remaining <= 0) continue;
        const q = Math.min(left, o.remaining);
        got += q; cost += q * o.price;
        left -= q; levels += 1; worst = o.price;
      }
    }
    // 호가가 모자라면 유동성 풀이 받아 주는 몫까지 계산한다 — "바로바로 다 팔린다"
    if (left > 0) {
      const mm = this.mm || this.players.get('mm_pool');
      const band = this.priceBand(symbol);
      const price = U.clamp(Math.round(
        (this.bestBid(symbol) || this.lastPrice[symbol] || C.MATERIALS[symbol].base) * (1 - C.MM_BACKSTOP_SLIP)),
      band.floor, band.cap);
      const gold = mm ? Math.max(mm.gold, C.MM_GOLD_TARGET) : 0;   // 풀은 바닥나면 보충된다
      const q = Math.min(left, Math.floor(gold / price));
      if (q > 0) { got += q; cost += q * price; left -= q; levels += 1; worst = price; }
    }
    return { qty: got, cost: Math.round(cost), levels, worst, avg: got ? Math.round(cost / got) : null };
  }

  // 내가 가진 기초 재료를 지금 매수 호가로 한 번에 판다.
  // tier 를 주면 그 티어만(예: T1만), 0이면 전부. 강화석·품질 상향권은
  // 제작·강화에 쓰는 소모품이라 기본으로 빠진다(includeConsumables: true 면 포함).
  sellAllMaterials(playerId, spec = {}) {
    const p = this.players.get(playerId);
    if (!p) return { ok: false, error: '플레이어를 찾을 수 없습니다' };
    const tier = Math.floor(Number(spec.tier) || 0);
    const includeConsumables = !!spec.includeConsumables;
    const skip = includeConsumables ? new Set() : new Set(['enhance_stone', 'quality_ticket']);
    const rows = [];
    let gained = 0; let sold = 0; let remain = 0; let plan = 0;
    for (const key of C.MATERIAL_KEYS) {
      const have = Math.floor(p.inv[key] || 0);
      if (have <= 0 || skip.has(key)) continue;
      if (tier && C.MATERIALS[key].tier !== tier) continue;
      const mat = C.MATERIALS[key];
      const quote = this.bidQuote(key, have);
      plan += quote.cost;
      if (quote.qty <= 0) {
        rows.push({ key, name: mat.name, icon: mat.icon, tier: mat.tier, have, sold: 0, gained: 0, avg: null, left: have });
        remain += have;
        continue;
      }
      const before = p.gold;
      const out = this.marketOrder(p, key, 'sell', have);
      const got = p.gold - before;
      const qty = out && out.ok ? (out.filled || 0) : 0;
      rows.push({
        key, name: mat.name, icon: mat.icon, tier: mat.tier, have,
        sold: qty, gained: Math.round(got),
        avg: out && out.ok ? out.avgPrice : null,
        left: Math.max(0, have - qty),
      });
      gained += got; sold += qty;
      remain += Math.max(0, have - qty);
    }
    if (!rows.length) return { ok: false, error: '팔 수 있는 기초 재료가 없습니다', rows: [] };
    this.dirty = true;
    const lines = rows.filter((r) => r.sold > 0).length;
    if (sold > 0) this.log(`${p.name} 님이 보유 재료 ${lines}종 ${sold}개를 한 번에 매도 (${U.fmtGold(gained)}G)`, 'human');
    return {
      ok: true, rows, count: lines, sold, gained: Math.round(gained),
      remain, plan: Math.round(plan), tier,
    };
  }

  // ── 미체결 주문 일괄 취소 ───────────────────────────
  cancelAllOrders(playerId) {
    const p = this.players.get(playerId);
    if (!p) return { ok: false, error: '플레이어를 찾을 수 없습니다' };
    const open = p.orders.map((id) => this.orders.get(id)).filter((o) => o && o.status === 'open');
    if (!open.length) return { ok: false, error: '취소할 미체결 주문이 없습니다', count: 0 };
    let refund = 0; let count = 0; let backQty = 0; let backGold = 0;
    for (const o of open) {
      const goldBefore = p.gold;
      const invBefore = (p.inv[o.symbol] || 0);
      const r = this.cancelOrder(p.id, o.id, true);
      if (!r.ok) continue;
      count += 1;
      if (o.side === 'buy') { backGold += p.gold - goldBefore; refund += p.gold - goldBefore; }
      else backQty += (p.inv[o.symbol] || 0) - invBefore;
    }
    this.dirty = true;
    this.log(`${p.name} 님이 미체결 주문 ${count}건을 한 번에 취소했습니다`, 'human');
    return { ok: true, count, refund: Math.round(refund), backQty };
  }

  // 강화 비용 — 모든 유물이 동일한 공식(강화 단계에만 의존). 아이템 기본가·등급은 보지 않는다.
  enhanceCost(item) {
    return U.enhanceCost(item ? item.enh : 0);
  }

  enhance(playerId, uid) {
    const p = this.players.get(playerId);
    const item = this.items.get(uid);
    if (!p || !item) return { ok: false, error: '아이템을 찾을 수 없습니다' };
    if (item.ownerId !== p.id) return { ok: false, error: '내 아이템이 아닙니다' };
    if (item.listed) return { ok: false, error: '판매 등록 중인 아이템은 강화할 수 없습니다' };
    const cost = this.enhanceCost(item);
    if (p.gold < cost.gold) return { ok: false, error: '강화 골드가 부족합니다' };
    if ((p.inv.enhance_stone || 0) < cost.stones) return { ok: false, error: `강화석이 부족합니다 (${cost.stones}개 필요)` };
    const before = {
      reputation: this.reputationOf(p), income: this.incomeOf(p),
      itemRep: U.itemReputation(item), itemIncome: U.itemIncome(item),
    };
    p.gold -= cost.gold;
    p.inv.enhance_stone -= cost.stones;
    this.consume('enhance_stone', cost.stones);
    item.enh += 1;
    this.stats.enhances += 1;
    this.dirty = true;
    const after = {
      reputation: this.reputationOf(p), income: this.incomeOf(p),
      itemRep: U.itemReputation(item), itemIncome: U.itemIncome(item),
    };
    return {
      ok: true, item: this.viewItem(item, p), cost, next: this.enhanceCost(item),
      preview: { before, after },
    };
  }

  upgradeQuality(playerId, uid) {
    const p = this.players.get(playerId);
    const item = this.items.get(uid);
    if (!p || !item) return { ok: false, error: '아이템을 찾을 수 없습니다' };
    if (item.ownerId !== p.id) return { ok: false, error: '내 아이템이 아닙니다' };
    if (item.listed) return { ok: false, error: '판매 등록 중인 아이템은 상향할 수 없습니다' };
    if (item.quality >= 100) return { ok: false, error: '이미 최고 품질(100%)입니다' };
    if ((p.inv.quality_ticket || 0) < 1) return { ok: false, error: '품질 상향권이 필요합니다' };
    const before = { reputation: this.reputationOf(p), income: this.incomeOf(p), quality: item.quality };
    p.inv.quality_ticket -= 1;
    this.consume('quality_ticket', 1);
    const gain = 1; // 품질 상향권 1장 = 정확히 +1% (AURELIA 1.8 사용자 지정)
    item.quality = Math.min(100, item.quality + gain);
    this.stats.qualityUps += 1;
    this.dirty = true;
    return {
      ok: true, item: this.viewItem(item, p), gain,
      preview: { before, after: { reputation: this.reputationOf(p), income: this.incomeOf(p), quality: item.quality } },
    };
  }

  // ── 착용 ─────────────────────────────────────────────────
  equip(playerId, uid) {
    const p = this.players.get(playerId);
    const item = this.items.get(uid);
    if (!p || !item) return { ok: false, error: '아이템을 찾을 수 없습니다' };
    if (item.ownerId !== p.id) return { ok: false, error: '내 아이템이 아닙니다' };
    if (item.listed) return { ok: false, error: '판매 등록 중에는 착용할 수 없습니다' };
    if (item.equipped) return { ok: false, error: '이미 착용 중입니다' };
    if (p.equipped.length >= this.slotsFor(p)) return { ok: false, error: '슬롯이 가득 찼습니다. 먼저 해제하세요' };
    item.equipped = true;
    p.equipped.push(uid);
    this.dirty = true;
    return { ok: true, item: this.viewItem(item, p) };
  }

  unequip(playerId, uid) {
    const p = this.players.get(playerId);
    const item = this.items.get(uid);
    if (!p || !item || item.ownerId !== p.id) return { ok: false, error: '아이템을 찾을 수 없습니다' };
    if (!item.equipped) return { ok: false, error: '착용 중이 아닙니다' };
    item.equipped = false;
    p.equipped = p.equipped.filter((x) => x !== uid);
    this.dirty = true;
    return { ok: true };
  }

  // ── 최적 자동 장착 (“템 가장 좋은 걸로 바로 맞추기”) ──
  // 착용 중 + 인벤토리 전체를 종합 성능(카드의 ⚡ 파워 = itemPower) 순으로 정렬해
  // 허용 슬롯만큼 한 번에 갈아입힌다. 밀려난 장신구는 인벤토리로 내려간다.
  autoEquipBest(playerId) {
    const p = this.players.get(playerId);
    if (!p) return { ok: false, error: '플레이어를 찾을 수 없습니다' };
    const slots = this.slotsFor(p);
    const seen = new Set();
    const pool = [];
    for (const uid of [...p.equipped, ...p.items]) {
      if (seen.has(uid)) continue;
      seen.add(uid);
      const it = this.items.get(uid);
      if (!it || it.ownerId !== p.id || it.listed) continue;
      pool.push(it);
    }
    if (!pool.length) return { ok: false, error: '장착할 장신구가 없습니다', slots };
    // '수익 증폭'은 전체 수익에 곱해지므로 아이템 하나의 점수만으로는 비교할 수 없다.
    // 슬롯을 하나씩 채우며, 실제 incomeOf(장착 조합) 기준 전체 수익이 가장 높아지는 장신구를
    // 고른다. 수익이 같으면 종합 파워(명성·수수료)로 순서를 정해 명성·수수료 장신구도 살린다.
    // (compareBadge 가 보여 주는 ▲/▼ 도 같은 incomeOf 식을 쓴다 — 판단이 어긋나지 않는다.)
    const powerOfSet = (items) => {
      let mix = 0;
      for (const it of items) {
        mix += U.itemReputation(it) * C.POWER_WEIGHT.reputation
          + U.itemFeeReduction(it) * 100 * C.POWER_WEIGHT.fee;
      }
      return mix;
    };
    const chosen = [];
    const rest = pool.slice();
    while (chosen.length < slots && rest.length) {
      let bestIdx = 0; let bestInc = -Infinity; let bestMix = -Infinity;
      for (let i = 0; i < rest.length; i++) {
        const set = [...chosen, rest[i]];
        const inc = this.incomePartsFor(p, set).total;
        const mix = powerOfSet(set);
        if (inc > bestInc + 1e-9 || (Math.abs(inc - bestInc) <= 1e-9 && mix > bestMix)) {
          bestInc = inc; bestMix = mix; bestIdx = i;
        }
      }
      chosen.push(rest[bestIdx]);
      rest.splice(bestIdx, 1);
    }
    // 그리디로 채운 뒤 한 자리씩 교체해 보며 더 좋아지면 계속 바꾼다(지역 최적화).
    // 이래야 '자동 장착을 돌린 뒤에는 인벤에 ▲ 배지가 하나도 안 남는' 상태가 보장된다.
    for (let pass = 0; pass < 4; pass++) {
      let improved = false;
      for (let i = 0; i < chosen.length; i++) {
        const base = this.incomePartsFor(p, chosen).total;
        for (let j = 0; j < rest.length; j++) {
          const set = chosen.slice();
          set[i] = rest[j];
          if (this.incomePartsFor(p, set).total > base + 1e-9) {
            const out = chosen[i];
            chosen[i] = rest[j];
            rest[j] = out;
            improved = true;
            break;
          }
        }
      }
      if (!improved) break;
    }
    const best = chosen;
    const bestIds = new Set(best.map((it) => it.uid));
    const beforeIds = new Set(p.equipped);
    const changed = [...bestIds].filter((uid) => !beforeIds.has(uid)).length;
    const removed = [...beforeIds].filter((uid) => !bestIds.has(uid)).length;
    const before = { income: this.incomeOf(p), reputation: this.reputationOf(p) };
    if (!changed && !removed) {
      return {
        ok: true, changed: 0, removed: 0, slots, equipped: p.equipped.slice(),
        best: best.map((it) => this.viewItem(it, p)),
        before, after: before, delta: { income: 0, reputation: 0 },
        message: '이미 가장 좋은 장비로 장착되어 있습니다',
      };
    }
    for (const uid of p.equipped) {
      const it = this.items.get(uid);
      if (it) it.equipped = false;
    }
    p.equipped = [];
    for (const it of best) { it.equipped = true; p.equipped.push(it.uid); }
    this.dirty = true;
    const after = { income: this.incomeOf(p), reputation: this.reputationOf(p) };
    this.log(`${p.name} 님이 가장 좋은 장신구 ${best.length}개로 자동 장착했습니다`, 'human');
    return {
      ok: true, changed, removed, slots, equipped: p.equipped.slice(),
      best: best.map((it) => this.viewItem(it, p)),
      before, after,
      delta: { income: U.round(after.income - before.income, 2), reputation: after.reputation - before.reputation },
    };
  }

  // ── 오픈마켓 ──────────────────────────────────────────────
  listItem(playerId, uid, price, allowEquipped = false) {
    const p = this.players.get(playerId);
    const item = this.items.get(uid);
    if (!p || !item) return { ok: false, error: '아이템을 찾을 수 없습니다' };
    if (item.ownerId !== p.id) return { ok: false, error: '내 아이템이 아닙니다' };
    if (item.equipped && !allowEquipped) return { ok: false, error: '착용 중인 아이템은 등록할 수 없습니다' };
    if (item.listed) return { ok: false, error: '이미 등록된 아이템입니다' };
    let p2 = Math.round(Number(price));
    if (!Number.isFinite(p2) || p2 <= 0) return { ok: false, error: '가격을 확인해 주세요' };
    p2 = Math.min(p2, C.MAX_LIST_PRICE || 500000000000); // T8 절대의 근원(적정가 수조 G)까지 적정가 그대로 등록 (1.13)
    if (item.equipped) { item.equipped = false; p.equipped = p.equipped.filter((x) => x !== uid); }
    p.items = p.items.filter((x) => x !== uid);
    const listing = {
      id: 'l_' + (this.seq++).toString(36) + Math.floor(this.rng() * 1e6).toString(36),
      sellerId: p.id, itemUid: uid, price: p2, createdAt: now(), status: 'open',
    };
    item.listed = true;
    this.listings.set(listing.id, listing);
    p.listings.push(listing.id);
    this.dirty = true;
    return { ok: true, listing: this.listingView(listing) };
  }

  cancelListing(playerId, listingId) {
    const p = this.players.get(playerId);
    const l = this.listings.get(listingId);
    if (!p || !l) return { ok: false, error: '매물을 찾을 수 없습니다' };
    if (l.sellerId !== p.id) return { ok: false, error: '내 매물이 아닙니다' };
    const item = this.items.get(l.itemUid);
    l.status = 'canceled';
    this.listings.delete(listingId);
    p.listings = p.listings.filter((x) => x !== listingId);
    if (item) { item.listed = false; p.items.push(item.uid); }
    this.dirty = true;
    return { ok: true };
  }

  buyListing(playerId, listingId) {
    const p = this.players.get(playerId);
    const l = this.listings.get(listingId);
    if (!p || !l) return { ok: false, error: '이미 판매된 매물입니다' };
    if (l.sellerId === p.id) return { ok: false, error: '내 매물은 구매할 수 없습니다' };
    const item = this.items.get(l.itemUid);
    if (!item) { this.listings.delete(listingId); return { ok: false, error: '아이템을 찾을 수 없습니다' }; }
    if (p.gold < l.price) return { ok: false, error: '골드가 부족합니다' };
    const seller = this.players.get(l.sellerId);
    if (!seller) return { ok: false, error: '판매자를 찾을 수 없습니다' };

    // 원자적 교환: 골드 차감 → 수수료 → 소유권 이전 → 매물 제거
    p.gold -= l.price;
    p.totalSpent += l.price;
    const rate = this.feeRate(seller, C.MARKET_FEE);
    const fee = Math.max(0, Math.round(l.price * rate));
    seller.gold += l.price - fee;
    seller.totalEarned += l.price - fee;
    seller.sells += 1;
    this.feePool += fee;
    this.feesCollected += fee;

    item.ownerId = p.id;
    item.listed = false;
    p.items.push(item.uid);
    p.buys += 1;
    this.listings.delete(listingId);
    seller.listings = seller.listings.filter((x) => x !== listingId);
    l.status = 'sold';

    const rec = {
      id: 'mt_' + (this.seq++).toString(36), type: item.type, quality: item.quality, enh: item.enh,
      price: l.price, fee, buyerId: p.id, sellerId: seller.id,
      buyerName: p.name, sellerName: seller.name, t: now(),
    };
    this.itemTrades.push(rec);
    if (this.itemTrades.length > 300) this.itemTrades.shift();
    this.recentSales.push(rec);
    if (this.recentSales.length > 300) this.recentSales.shift();
    this.stats.itemTrades += 1;

    // 판매자 판매 완료 기록 — "내 물건이 팔렸는지"를 놓치지 않게
    this.recordSale(seller, {
      listingId: l.id, itemUid: item.uid, type: item.type, quality: item.quality, enh: item.enh,
      price: l.price, fee, net: l.price - fee, buyerId: p.id, buyerName: p.name, t: now(),
    });
    this.noteInbound(p, {
      kind: 'item', symbol: null,
      name: C.ITEM_TYPES[item.type] ? C.ITEM_TYPES[item.type].name : item.type,
      icon: C.ITEM_TYPES[item.type] ? C.ITEM_TYPES[item.type].icon : '💎',
      qty: 1, orderQty: 1, filled: 1, uid: item.uid,
      quality: item.quality, enh: item.enh,
    });
    this.dirty = true;
    return { ok: true, item: this.viewItem(item, p), price: l.price, fee };
  }

  // ── 판매 완료 기록 (오프라인 판매 알림용) ─────────────────
  // 플레이어별로 최근 판매 완료 내역과 '아직 확인하지 않은' 건수를 남긴다.
  recordSale(seller, rec) {
    if (!seller) return;
    if (!Array.isArray(seller.soldHistory)) seller.soldHistory = [];
    seller.soldHistory.push(rec);
    if (seller.soldHistory.length > 30) seller.soldHistory.splice(0, seller.soldHistory.length - 30);
    seller.soldUnseen = (seller.soldUnseen || 0) + 1;
    seller.soldUnseenGold = (seller.soldUnseenGold || 0) + (rec.net || 0);
    seller.soldTotal = (seller.soldTotal || 0) + 1;
    seller.soldTotalGold = (seller.soldTotalGold || 0) + (rec.net || 0);
    seller.lastSoldAt = rec.t;
  }

  // 플레이어가 판매 완료 알림을 확인함
  ackSales(playerId) {
    const p = this.players.get(playerId);
    if (!p) return { ok: false, error: '플레이어를 찾을 수 없습니다' };
    const cleared = p.soldUnseen || 0;
    p.soldUnseen = 0;
    p.soldUnseenGold = 0;
    this.dirty = true;
    return { ok: true, cleared };
  }

  // ── 오픈마켓 감시 목록(틱 캐시) ───────────────────────────
  // AI 300명이 매번 전체 매물의 가치를 다시 계산하면 틱이 무거워진다.
  // 1초에 한 번만 가치를 계산해 '가성비 순'으로 정렬해 두고, AI는 이 창(window)만 훑는다.
  // 사람이 올린 매물은 전부 창에 넣는다 — 적정가 근처면 AI가 바로 사가도록.
  listingWatch(limit = 120) {
    // 2초에 한 번만 다시 만든다 — 매 틱 정렬·재계산하면 300명 세계에서 GC 부담이 커진다.
    if (this._lw && this._lwLimit === limit && this._lwTick != null && this.tick - this._lwTick <= 1) return this._lw;
    const rowsMap = this._lwRows || (this._lwRows = new Map());
    if (rowsMap.size > this.listings.size * 2 + 64) rowsMap.clear(); // 오래된 행 정리
    const rows = this._lwArr || (this._lwArr = []);
    rows.length = 0;
    for (const l of this.listings.values()) {
      const item = this.items.get(l.itemUid);
      if (!item) continue;
      let row = rowsMap.get(l.id);
      if (!row) { row = { l: null, item: null, value: 0 }; rowsMap.set(l.id, row); }
      row.l = l; row.item = item; row.value = U.itemValue(item, this);
      rows.push(row);
    }
    rows.sort((a, b) => (a.l.price / Math.max(1, a.value)) - (b.l.price / Math.max(1, b.value)));
    const top = this._lwTop || (this._lwTop = []);
    top.length = 0;
    for (let i = 0; i < rows.length && i < limit; i++) top.push(rows[i]);
    for (let i = limit; i < rows.length; i++) {
      const s = this.players.get(rows[i].l.sellerId);
      if (s && s.kind === 'human') top.push(rows[i]);
    }
    // 부자형(큰손) AI가 비싸고 좋은 매물(고품질·고강화·신화급)을 볼 수 있게
    // 가성비 순 상위 창에 들지 못한 '고가 매물'도 일부 함께 넣는다.
    if (rows.length > limit) {
      const seen = new Set(top.map((r) => r.l.id));
      const byValue = rows.slice().sort((a, b) => b.value - a.value);
      for (let i = 0; i < byValue.length && i < 40; i++) {
        if (seen.has(byValue[i].l.id)) continue;
        top.push(byValue[i]);
      }
    }
    this._lwTick = this.tick;
    this._lwLimit = limit;
    this._lw = top;
    return top;
  }

  listingView(l, compact = false, viewer = null) {
    const item = this.items.get(l.itemUid);
    const seller = this.players.get(l.sellerId);
    const base = {
      id: l.id, price: l.price, createdAt: l.createdAt,
      sellerId: l.sellerId, seller: seller ? seller.name : '?',
      sellerKind: seller ? seller.kind : 'ai',
      sellerDisposition: seller && seller.disposition ? seller.disposition : null,
    };
    if (!item) return { ...base, item: null };
    if (!compact) return { ...base, item: this.viewItem(item, viewer) };
    // 스냅샷용 경량 표현 (카탈로그는 한 번만 전송)
    return {
      ...base,
      item: {
        uid: item.uid, type: item.type, quality: item.quality, enh: item.enh,
        passive: item.passive ? item.passive.key : null,
        value: U.itemValue(item, this),
        income: U.itemIncome(item),
        reputation: U.itemReputation(item),
        feeReduction: U.itemFeeReduction(item),
        power: U.itemPower(item),
        compare: this.compareView(item, viewer),
      },
    };
  }

  // ── 길드 ─────────────────────────────────────────────────
  joinGuild(playerId, guildId) {
    const p = this.players.get(playerId);
    const g = this.guildDef(guildId);
    if (!p || !g) return { ok: false, error: '길드를 찾을 수 없습니다' };
    if (p.guildId === guildId) return { ok: false, error: '이미 가입되어 있습니다' };
    const rep = this.reputationOf(p);
    if (rep < g.minRep) return { ok: false, error: `명성 ${g.minRep.toLocaleString('ko-KR')} 이상 필요 (현재 ${rep.toLocaleString('ko-KR')})` };
    // 이적은 '탈퇴'와 다르다 — 상위 길드는 슬롯이 더 넓으므로 착용 장비를 그대로 들고 옮긴다.
    if (p.guildId) {
      const old = this.guilds[p.guildId];
      if (old) old.members = old.members.filter((id) => id !== p.id);
    }
    p.guildId = guildId;
    this.guilds[guildId].members.push(p.id);
    // 슬롯 확장 시 초과 착용분 유지 불가 → 초과분 자동 해제
    while (p.equipped.length > this.slotsFor(p)) {
      const uid = p.equipped[p.equipped.length - 1];
      const it = this.items.get(uid);
      if (it) it.equipped = false;
      p.equipped.pop();
    }
    this.dirty = true;
    this.log(`${p.name} 님이 ${g.name}에 가입했습니다`, 'guild');
    return { ok: true, guild: g };
  }

  leaveGuild(playerId, silent = false) {
    const p = this.players.get(playerId);
    if (!p || !p.guildId) return { ok: false, error: '가입한 길드가 없습니다' };
    const gid = p.guildId;
    this.guilds[gid].members = this.guilds[gid].members.filter((id) => id !== p.id);
    p.guildId = null;
    while (p.equipped.length > this.slotsFor(p)) {
      const uid = p.equipped[p.equipped.length - 1];
      const it = this.items.get(uid);
      if (it) it.equipped = false;
      p.equipped.pop();
    }
    this.dirty = true;
    if (!silent) this.log(`${p.name} 님이 길드에서 탈퇴했습니다`, 'guild');
    return { ok: true };
  }

  refreshBlockOffers() {
    for (const g of C.GUILDS) {
      const state = this.guilds[g.id];
      // 이전 블록딜에서 팔리지 않은 아이템은 세계에서 회수한다(수만 개 유령 아이템 누적 방지)
      for (const o of state.blockOffers || []) {
        if (o && o.kind === 'item' && o.itemUid) {
          const it = this.items.get(o.itemUid);
          if (it && it.ownerId == null) this.items.delete(o.itemUid);
        }
      }
      const offers = [];
      const mats = C.MATERIAL_KEYS.filter((k) => (state.treasury[k] || 0) > 400);
      for (let i = 0; i < Math.min(2, mats.length); i++) {
        const k = mats[(i + Math.floor(this.rng() * mats.length)) % mats.length];
        const mid = this.midPrice(k);
        const maxLot = Math.floor((state.treasury[k] || 0) * 0.08);
        const targetValue = 180000 + this.rng() * 240000;
        const lot = Math.max(100, Math.min(maxLot, Math.round(targetValue / Math.max(1, mid))));
        if (lot < 10) continue;
        state.treasury[k] -= lot;
        const unit = Math.max(1, Math.round(mid * (0.86 + this.rng() * 0.06)));
        offers.push({
          id: 'bo_' + (this.seq++).toString(36), guildId: g.id, kind: 'material',
          symbol: k, qty: lot, unitPrice: unit, price: unit * lot, createdAt: now(),
        });
      }
      // 고급 완제품 1점
      if (this.rng() < 0.75) {
        const type = C.ITEM_TYPE_KEYS[Math.floor(this.rng() * C.ITEM_TYPE_KEYS.length)];
        const quality = 74 + Math.floor(this.rng() * 24);
        const enh = 2 + Math.floor(this.rng() * 7);
        const uid = 'gv_' + (this.seq++).toString(36);
        const item = {
          uid, type, quality: Math.min(100, quality), enh,
          passive: { key: C.PASSIVE_KEYS[Math.floor(this.rng() * C.PASSIVE_KEYS.length)] },
          ownerId: null, equipped: false, listed: false, guildVault: g.id, craftedAt: now(),
        };
        this.items.set(uid, item);
        offers.push({
          id: 'bo_' + (this.seq++).toString(36), guildId: g.id, kind: 'item',
          itemUid: uid, price: Math.round(U.itemValue(item, this) * (0.9 + this.rng() * 0.08)), createdAt: now(),
        });
      }
      state.blockOffers = offers;
    }
    this.dirty = true;
  }

  buyBlock(playerId, offerId) {
    const p = this.players.get(playerId);
    if (!p) return { ok: false, error: '플레이어를 찾을 수 없습니다' };
    if (!p.guildId) return { ok: false, error: '길드 전용 블록딜입니다. 길드에 가입하세요' };
    const g = this.guilds[p.guildId];
    const idx = g.blockOffers.findIndex((o) => o.id === offerId);
    if (idx < 0) return { ok: false, error: '이미 종료된 블록딜입니다' };
    const offer = g.blockOffers[idx];
    if (offer.guildId !== p.guildId) return { ok: false, error: '다른 길드의 매물입니다' };
    if (p.gold < offer.price) return { ok: false, error: '골드가 부족합니다' };
    p.gold -= offer.price;
    p.totalSpent += offer.price;
    if (offer.kind === 'material') {
      p.inv[offer.symbol] = (p.inv[offer.symbol] || 0) + offer.qty;
      const mdef = C.MATERIALS[offer.symbol] || { name: offer.symbol, icon: '📦' };
      this.noteInbound(p, {
        kind: 'instant', symbol: offer.symbol, name: mdef.name, icon: mdef.icon,
        qty: offer.qty, orderQty: offer.qty, filled: offer.qty, price: offer.unitPrice,
      });
    } else {
      const item = this.items.get(offer.itemUid);
      if (!item) { p.gold += offer.price; return { ok: false, error: '아이템을 찾을 수 없습니다' }; }
      item.ownerId = p.id;
      item.guildVault = null;
      p.items.push(item.uid);
      this.noteInbound(p, {
        kind: 'item', symbol: null,
        name: C.ITEM_TYPES[item.type] ? C.ITEM_TYPES[item.type].name : item.type,
        icon: C.ITEM_TYPES[item.type] ? C.ITEM_TYPES[item.type].icon : '💎',
        qty: 1, orderQty: 1, filled: 1, uid: item.uid,
        quality: item.quality, enh: item.enh,
      });
    }
    g.blockOffers.splice(idx, 1);
    this.stats.aiActions += 0;
    this.dirty = true;
    this.log(`${p.name} 님이 ${this.guildDef(p.guildId).name} 블록딜을 체결했습니다 (${offer.kind === 'material' ? C.MATERIALS[offer.symbol].name + ' ' + offer.qty + '개' : '고급 완제품'})`, 'guild');
    return { ok: true };
  }

  // ── 24시간 경제 루프 ─────────────────────────────────────
  advance(agentsModule) {
    this.tick += 1;
    const t = now();

    // 1) 지속 수입 (패시브)
    for (const p of this.players.values()) {
      const inc = this.incomeOf(p);
      p.incomeCache = inc;
      p.gold += inc;
      p.totalEarned += inc;
    }

    // 2) AI 활동 — AI 수에 비례해 라운드로빈으로 돌린다(300명도 무리 없이)
    //    목표 인원은 'AI 한 명이 약 3초마다 한 번' 행동하는 양이고,
    //    실측 비용이 시간 예산(AI_TICK_BUDGET_MS)을 넘으면 다음 틱부터 자동 감속한다.
    if (agentsModule) {
      const ais = [...this.players.values()].filter((p) => p.kind === 'ai');
      const total = ais.length;
      if (total) {
        const target = Math.min(C.AI_TICK_PER_SEC, Math.max(4, Math.ceil(total / 3)));
        // AI 활동량 조절기(AIMD) — 직전 틱의 AI 루프 시간만 보고 정한다.
        // 예산(C.AI_TICK_BUDGET_MS)을 넘으면 75%로 줄이고, 60% 아래로 가벼우면 2명씩 되돌린다.
        // (1.11 — 배치 제작으로 한 번 일이 무거워져 예산에 맞춰 조절 폭도 같이 움직인다)
        if (!Number.isFinite(this.aiSlow) || this.aiSlow <= 0) this.aiSlow = target;
        const perSec = Math.max(4, Math.min(target, Math.round(this.aiSlow)));
        const t0 = process.hrtime.bigint();
        for (let i = 0; i < perSec; i++) {
          const agent = ais[this.aiCursor % total];
          this.aiCursor += 1;
          try { agentsModule.aiTick(this, agent); } catch (e) { /* AI 격리 */ }
        }
        const ms = Number(process.hrtime.bigint() - t0) / 1e6;
        const perAction = ms / Math.max(1, perSec);
        this.aiCostMs = this.aiCostMs > 0 ? this.aiCostMs * 0.82 + perAction * 0.18 : perAction;
        const budget = C.AI_TICK_BUDGET_MS;
        if (ms > budget) this.aiSlow = Math.max(C.AI_MIN_TICK_PER_SEC, Math.floor(perSec * 0.75));
        else if (ms < budget * 0.6) this.aiSlow = Math.min(target, perSec + 2);
        this.aiStats = { perSec, target, lastMs: U.round(ms, 2), costMs: U.round(this.aiCostMs, 3) };
      }
    }

    // 3) 수요 파동 갱신 (재료별 급등/투매 사이클)
    this.updatePulses();
    // 3-1) 시세 앵커 갱신 — 기준가 밴드 안에서만 움직인다 (1.10)
    this.updateAnchors();
    // 3-2) T6·T7 AI 매수 한도 재충전
    this.refillTierBudget();

    // 4) 시세 샘플링 (5초 · 최근 10분)
    if (this.tick % C.HISTORY_EVERY === 0) {
      for (const k of C.MATERIAL_KEYS) {
        const p = this.lastPrice[k];
        this.history[k].push({ t, p, v: this.histVol[k] || 0 });
        this.histVol[k] = 0;
        if (this.history[k].length > C.HISTORY_POINTS) this.history[k].shift();
      }
    }
    // 5) 거래량 24시간 윈도우 정리 (분 단위 버킷)
    this.expireVolume(t);
    // 6) 수요 지수 갱신 (30초)
    if (this.tick % 30 === 0) {
      for (const type of C.ITEM_TYPE_KEYS) {
        const sales = this.recentSales.filter((s) => s.type === type && s.t > t - 600000).length;
        const listings = [...this.listings.values()].filter((l) => {
          const it = this.items.get(l.itemUid); return it && it.type === type;
        }).length;
        const idx = 1 + Math.min(0.3, sales * 0.012) - Math.min(0.18, listings * 0.006);
        this.demandIndex[type] = U.round(U.clamp(idx, 0.85, 1.3), 3);
      }
    }    // 7) 수수료 배당 (60초)
    if (this.tick % C.DIVIDEND_EVERY === 0) this.payDividends();
    // 8) 블록딜 재고 (120초)
    if (this.tick % C.BLOCK_REFRESH_EVERY === 0) this.refreshBlockOffers();
    // 9) 종료 주문 정리
    if (this.tick % C.PRUNE_EVERY === 0) this.prune();
    // 10) 호가창 유동성 유지 (2초 주기 — 얕아지면 바로 되채워 "바로 팔리게")
    if (this.tick % C.MM_REFRESH_EVERY === 0) this.stabilizeBook();
    // 11) 유동성 풀 운영 자금 보충 (30초) — 큰 매도도 받아줄 수 있게 바닥을 만든다
    if (this.tick % 15 === 0) { this.fundPool(); this.restockPool(); }
    this.dirty = true;
  }

  payDividends() {
    if (this.feePool <= 1) return;
    // 배당은 '가중치 비율'로 나눈다 — 길드가 늘어나도 위 단계 길드가 더 많이 받고,
    // 뒤에 계산되는 길드가 빈 풀을 받는 일이 없다(예전엔 남은 풀에서 차례로 %를 뺐다).
    const active = C.GUILDS
      .map((g) => ({ g, state: this.guilds[g.id] }))
      .filter(({ state }) => state && state.members.length);
    const totalWeight = active.reduce((a, { g }) => a + Math.max(0, g.dividend), 0);
    if (totalWeight <= 0) return;
    const pool = Math.floor(this.feePool);
    for (const { g, state } of active) {
      const share = Math.floor(pool * Math.max(0, g.dividend) / totalWeight);
      if (share <= 0) continue;
      const per = Math.floor(share / state.members.length);
      if (per <= 0) continue;
      for (const id of state.members) {
        const p = this.players.get(id);
        if (p) { p.gold += per; p.totalEarned += per; p.dividendEarned = (p.dividendEarned || 0) + per; }
      }
      this.feePool -= per * state.members.length;
      state.dividendsPaid += per * state.members.length;
      this.log(`${g.name} 수수료 배당 ${U.fmtGold(per * state.members.length)}G 지급 (멤버 ${state.members.length}명)`, 'guild');
    }
  }

  // 세계에 남은 '주인 없는' 아이템을 정리한다 — AI가 수천 개씩 만들어 저장 파일이 무거워지는 것을 막는다.
  sweepItems() {
    const keep = new Set();
    for (const p of this.players.values()) {
      if (p.items) for (const u of p.items) keep.add(u);
      if (p.equipped) for (const u of p.equipped) keep.add(u);
    }
    for (const l of this.listings.values()) if (l && l.itemUid) keep.add(l.itemUid);
    for (const g of Object.values(this.guilds)) {
      for (const o of (g && g.blockOffers) || []) if (o && o.itemUid) keep.add(o.itemUid);
    }
    let removed = 0;
    for (const uid of [...this.items.keys()]) {
      if (!keep.has(uid)) { this.items.delete(uid); removed += 1; }
    }
    if (removed > 0) { this.dirty = true; this.log(`유령 아이템 ${removed}개를 세계에서 정리했습니다`, 'system'); }
    return removed;
  }

  prune() {
    this.sweepItems();
    const open = new Set();
    for (const b of Object.values(this.books)) {
      for (const o of b.bids) open.add(o.id);
      for (const o of b.asks) open.add(o.id);
    }
    for (const [id, o] of this.orders) {
      if (o.status !== 'open' && !open.has(id)) this.orders.delete(id);
    }
    // 플레이어별 미체결 주문을 다시 모아 추적 목록을 맞춘다.
    // (호가창에 남은 옛 주문을 AI가 잊어버리면 300명 시대에 미체결 주문이 끝없이 쌓인다)
    const byOwner = new Map();
    for (const o of this.orders.values()) {
      if (o.status !== 'open') continue;
      let a = byOwner.get(o.ownerId);
      if (!a) { a = []; byOwner.set(o.ownerId, a); }
      a.push(o);
    }
    for (const p of this.players.values()) {
      const rows = byOwner.get(p.id);
      if (!rows) { p.orders = []; continue; }
      // AI 호가 상한 초과분은 오래된 것부터 회수한다(에스크로·수량은 취소로 반환).
      if (p.kind === 'ai' && rows.length > C.AI_ORDER_CAP) {
        rows.sort((a, b) => a.createdAt - b.createdAt);
        const excess = rows.length - C.AI_ORDER_CAP;
        for (let i = 0; i < excess; i++) this.cancelOrder(p.id, rows[i].id, true);
      }
      // 유동성 풀은 종목당 상한까지만 깔아 둔다 — 가격대가 움직이며 쌓인 옛 호가가 저장과 매칭을 무겁게 한다.
      // 시세에서 먼 호가부터 회수해 mid 근처의 촘촘한 사다리는 그대로 남긴다.
      if (p.kind === 'mm') {
        const bySymbol = new Map();
        for (const o of rows) {
          let a = bySymbol.get(o.symbol);
          if (!a) { a = []; bySymbol.set(o.symbol, a); }
          a.push(o);
        }
        for (const [symbol, list] of bySymbol) {
          if (list.length <= C.MM_ORDER_PER_SYMBOL) continue;
          const mid = Math.max(1, this.midPrice(symbol));
          list.sort((a, b) => Math.abs(b.price - mid) - Math.abs(a.price - mid));
          const excess = list.length - C.MM_ORDER_PER_SYMBOL;
          for (let i = 0; i < excess; i++) this.cancelOrder(p.id, list[i].id, true);
        }
      }
      p.orders = rows.filter((o) => o.status === 'open').map((o) => o.id);
    }
  }

  // ── 24시간 거래량 (분 단위 버킷) ──────────────────────────
  // 거래 이벤트를 하나하나 저장하면 저장 파일이 수십 MB로 불어난다(디스크 한도 위험).
  // 분 단위로 합산해 24시간 = 1,440개 버킷/재료로 묶는다.
  recordVolume(symbol, qty, notional, t = now()) {
    const v = this.volume24[symbol];
    if (!v) return;
    if (!Array.isArray(v.buckets)) v.buckets = [];
    v.qty += qty; v.notional += notional;
    const bucketT = Math.floor(t / 60000) * 60000;
    const last = v.buckets[v.buckets.length - 1];
    if (last && last.t === bucketT) { last.qty += qty; last.notional += notional; }
    else v.buckets.push({ t: bucketT, qty, notional });
  }

  // 24시간이 지난 버킷을 합계에서 빼고 버린다
  expireVolume(t = now()) {
    for (const k of C.MATERIAL_KEYS) {
      const v = this.volume24[k];
      if (!v) continue;
      if (!Array.isArray(v.buckets)) v.buckets = [];
      const cut = t - 86400000;
      let drop = 0;
      while (drop < v.buckets.length && v.buckets[drop].t < cut) {
        v.qty -= v.buckets[drop].qty;
        v.notional -= v.buckets[drop].notional;
        drop += 1;
      }
      if (drop) v.buckets.splice(0, drop);
      if (v.qty < 0) v.qty = 0;
      if (v.notional < 0) v.notional = 0;
    }
  }

  log(text, kind = 'ai', agent = null) {
    this.aiLog.push({ t: now(), text, kind, agent });
    if (this.aiLog.length > 120) this.aiLog.shift();
  }

  // 최근 체결가 — 종류별로 묶어 두고 틱마다 한 번만 만든다(AI 300명이 매번 300건을 훑지 않게).
  recentSalesByType() {
    if (this._rstTick === this.tick && this._rst) return this._rst;
    const m = new Map();
    for (const s of this.recentSales) {
      let a = m.get(s.type);
      if (!a) { a = []; m.set(s.type, a); }
      a.push(s);
    }
    this._rstTick = this.tick;
    this._rst = m;
    return m;
  }

  recentSalePrice(type, quality, enh) {
    const rows = this.recentSalesByType().get(type);
    if (!rows || rows.length < 2) return null;
    const prices = [];
    for (let i = 0; i < rows.length; i++) {
      const s = rows[i];
      if (Math.abs(s.quality - quality) <= 18 && Math.abs(s.enh - enh) <= 2) {
        prices.push(s.price);
        if (prices.length > 9) prices.shift();
      }
    }
    if (prices.length < 2) return null;
    return U.median(prices);
  }

  // ── 뷰 ───────────────────────────────────────────────────
  viewItem(item, viewer) {
    if (!item) return null;
    const def = C.ITEM_TYPES[item.type] || { name: item.type, icon: '❔', base: 0, rarity: 1 };
    const grade = U.gradeOf(item.quality);
    // 전체 장신구 서열 — 100% +0강 기준 파워 순위(1위가 가장 강함). 모든 아이템 카드에 배지로 보여준다.
    const preview = this.craftPreview();
    const rank = preview[item.type] ? preview[item.type].rank : null;
    const rankTotal = preview[item.type] ? preview[item.type].total : C.ITEM_TYPE_KEYS.length;
    return {
      uid: item.uid, type: item.type, typeName: def.name, icon: def.icon,
      quality: item.quality, grade: grade.name, gradeColor: grade.color,
      rank, rankTotal,
      enhanceNext: U.enhanceCost(item.enh),
      enh: item.enh, passive: {
        key: item.passive ? item.passive.key : null,
        name: item.passive ? C.PASSIVES[item.passive.key].name : '—',
        label: U.passiveLabel(item),
      },
      value: U.itemValue(item, this),
      income: U.itemIncome(item),
      reputation: U.itemReputation(item),
      feeReduction: U.itemFeeReduction(item),
      power: U.itemPower(item),
      equipped: !!item.equipped,
      listed: !!item.listed,
      ownerId: item.ownerId,
      mine: viewer ? item.ownerId === viewer.id : false,
      // 지금 내 장착 상태와 비교한 실제 전체 초당 수익 변화(▲/▼ 배지·오픈마켓 비교가 쓴다).
      compare: this.compareView(item, viewer),
    };
  }

  // 배지용 경량 비교값 — 아이템 카드 하나당 숫자만 보낸다(스냅샷 크기 유지).
  compareView(item, viewer) {
    const impact = this.equipImpact(item, viewer);
    if (!impact) return null;
    return { mode: impact.mode, delta: impact.delta };
  }

  symbolView(key) {
    const def = C.MATERIALS[key];
    const book = this.books[key];
    const hist = this.history[key];
    const last = this.lastPrice[key];
    const open = hist.length ? hist[0].p : this.openPrice[key];
    return {
      key, name: def.name, icon: def.icon, base: def.base, tier: def.tier,
      total: def.total, supply: this.supply[key], consumed: this.stats.consumed[key] || 0,
      last, open, changePct: open ? U.round(((last - open) / open) * 100, 2) : 0,
      bestBid: this.bestBid(key), bestAsk: this.bestAsk(key),
      // 시세 방어 밴드 — 이 종목에서 지금 주문·체결될 수 있는 가격 범위 (1.10)
      band: (() => { const b = this.priceBand(key); return { anchor: Math.round(b.anchor), cap: b.cap, floor: b.floor }; })(),
      volume24: this.volume24[key].qty, notional24: this.volume24[key].notional,
      history: hist.slice(-C.HISTORY_POINTS),
      asks: this.bookSide(key, 'asks', 12),
      bids: this.bookSide(key, 'bids', 12),
      pulse: (() => { const p = this.pulseOf(key); return p.dir ? { dir: p.dir, intensity: p.intensity } : null; })(),
      askDepth: book.asks.reduce((s, o) => s + o.remaining, 0),
      bidDepth: book.bids.reduce((s, o) => s + o.remaining, 0),
    };
  }

  // "제작 전에 어떤 게 제일 좋은지" — 100% +0강(제작 직후) 기준 최고 성능과 전체 순위(TOP)
  // 설정만으로 결정되므로 한 번 만들어 재사용한다.
  craftPreview() {
    if (this._craftPreview) return this._craftPreview;
    const rows = Object.entries(C.ITEM_TYPES).map(([key, def]) => {
      let best = null;
      for (const pk of C.PASSIVE_KEYS) {
        const it = { type: key, quality: 100, enh: 0, passive: { key: pk } };
        const power = U.itemPower(it);
        if (!best || power > best.power) {
          best = {
            passive: pk, power,
            income: U.itemIncome(it), reputation: U.itemReputation(it), fee: U.itemFeeReduction(it),
          };
        }
      }
      return {
        key, name: def.name,
        tier: Math.max(...Object.keys(def.recipe).map((mk) => C.MATERIALS[mk].tier)),
        ...best,
      };
    }).sort((a, b) => b.power - a.power);
    const out = {};
    rows.forEach((r, i) => {
      out[r.key] = {
        key: r.key, rank: i + 1, total: rows.length,
        top: i === 0 ? 1 : (i < 3 ? i + 1 : 0), // 1 = 최강, 2~3 = TOP 2·3
        income: Math.round(r.income * 100) / 100,
        reputation: r.reputation, fee: Math.round(r.fee * 10000) / 10000,
        power: r.power, passive: r.passive, tier: r.tier, quality: 100, enh: 0,
      };
    });
    this._craftPreview = out;
    return out;
  }

  snapshot(playerId) {
    const me = this.players.get(playerId);
    const t = now();
    const market = C.MATERIAL_KEYS.map((k) => this.symbolView(k));

    const myItems = me ? me.items.map((uid) => this.viewItem(this.items.get(uid), me)) : [];
    const equipped = me ? me.equipped.map((uid) => this.viewItem(this.items.get(uid), me)).filter(Boolean) : [];
    const myOrders = me ? me.orders.map((id) => this.orders.get(id)).filter((o) => o && o.status === 'open').map((o) => this.orderView(o)) : [];
    const myListings = me ? me.listings.map((id) => this.listings.get(id)).filter(Boolean).map((l) => this.listingView(l, false, me)) : [];

    const allListings = [...this.listings.values()];
    const ownListings = me ? allListings.filter((l) => l.sellerId === me.id) : [];
    const cheap = [...allListings].sort((a, b) => a.price - b.price).slice(0, 24);
    const lm = new Map();
    [...cheap, ...ownListings].forEach((l) => lm.set(l.id, l));
    const listings = [...lm.values()].sort((a, b) => a.price - b.price).map((l) => this.listingView(l, true, me));

    const rankings = [...this.players.values()]
      .filter((p) => p.kind !== 'mm')
      .sort((a, b) => b.gold - a.gold).slice(0, 12)
      .map((p, i) => ({
        rank: i + 1, id: p.id, name: p.name, kind: p.kind,
        disposition: p.disposition, gold: Math.round(p.gold),
        reputation: this.reputationOf(p), guildId: p.guildId,
        income: p.incomeCache || 0,
      }));

    const guilds = C.GUILDS.map((g) => ({
      id: g.id, tier: g.tier, name: g.name, short: g.short || g.name, minRep: g.minRep, slots: g.slots, passive: g.passive,
      dividend: g.dividend, color: g.color, motto: g.motto,
      memberCount: this.guilds[g.id].members.length,
      // 금고는 내 길드 것만 보낸다(길드 12곳 시대 — 매 1.5초 스냅샷을 가볍게 유지).
      treasury: me && me.guildId === g.id
        ? C.MATERIAL_KEYS.map((k) => ({ key: k, name: C.MATERIALS[k].name, qty: this.guilds[g.id].treasury[k] || 0 })).filter((x) => x.qty > 0)
        : [],
      dividendsPaid: this.guilds[g.id].dividendsPaid,
    }));

    const blocks = [];
    for (const g of C.GUILDS) {
      for (const o of this.guilds[g.id].blockOffers) {
        blocks.push({
          ...o,
          guildName: g.name, guildColor: g.color,
          iconKey: o.kind === 'material' ? o.symbol : (this.items.get(o.itemUid) ? this.items.get(o.itemUid).type : null),
          name: o.kind === 'material' ? C.MATERIALS[o.symbol].name : (this.items.get(o.itemUid) ? C.ITEM_TYPES[this.items.get(o.itemUid).type].name : '완제품'),
          item: o.kind === 'item' ? this.viewItem(this.items.get(o.itemUid), me) : null,
          available: me && me.guildId === g.id,
        });
      }
    }

    return {
      type: 'state', t, tick: this.tick, uptime: Math.floor((t - this.startedAt) / 1000),
      timers: {
        dividendIn: C.DIVIDEND_EVERY - (this.tick % C.DIVIDEND_EVERY),
        blockIn: C.BLOCK_REFRESH_EVERY - (this.tick % C.BLOCK_REFRESH_EVERY),
      },
      me: me ? {
        id: me.id, name: me.name, gold: Math.round(me.gold * 100) / 100,
        incomePerSec: this.incomeOf(me), baseIncome: C.BASE_SALARY,
        guildPassive: (this.guildOf(me) || { passive: 1 }).passive,
        harvestBonus: this.harvestBonus(me), harvestCap: C.HARVEST_CAP,
        incomeParts: this.incomeParts(me),
        reputation: this.reputationOf(me), guildId: me.guildId,
        slots: this.slotsFor(me), equipped, items: myItems,
        inv: { ...me.inv }, orders: myOrders, listings: myListings,
        pending: this.pendingInbound(me),
        inbound: (me.inbound || []).slice(-8),
        totalEarned: Math.round(me.totalEarned), totalSpent: Math.round(me.totalSpent),
        sells: me.sells, buys: me.buys,
        dividendEarned: Math.round(me.dividendEarned || 0),
        // 판매 완료 현황 — 오프라인에 팔렸어도 다음 접속에 바로 보이게 한다
        sales: {
          unseen: me.soldUnseen || 0,
          unseenGold: Math.round(me.soldUnseenGold || 0),
          total: me.soldTotal || 0,
          totalGold: Math.round(me.soldTotalGold || 0),
          lastSoldAt: me.lastSoldAt || null,
          history: (me.soldHistory || []).slice(-20).reverse().map((r) => ({
            ...r,
            typeName: C.ITEM_TYPES[r.type] ? C.ITEM_TYPES[r.type].name : r.type,
            icon: C.ITEM_TYPES[r.type] ? C.ITEM_TYPES[r.type].icon : '💎',
          })),
        },
      } : null,
      market,
      catalog: {
        types: Object.fromEntries(Object.entries(C.ITEM_TYPES).map(([k, v]) => [k, { name: v.name, icon: v.icon, base: v.base, rarity: v.rarity }])),
        passives: Object.fromEntries(Object.entries(C.PASSIVES).map(([k, v]) => [k, { name: v.name, unit: v.unit }])),
        grades: C.GRADES,
      },
      recipes: Object.fromEntries(Object.entries(C.ITEM_TYPES).map(([key, def]) => [key, {
        name: def.name, icon: def.icon, base: def.base,
        tier: Math.max(...Object.keys(def.recipe).map((mk) => C.MATERIALS[mk].tier)),
        recipe: Object.entries(def.recipe).map(([mk, qty]) => ({
          key: mk, name: C.MATERIALS[mk].name, icon: C.MATERIALS[mk].icon, qty,
        })),
      }])),
      // "장비 재료 한 번에 사기" — 완제품마다 지금 부족한 재료와 거래소 매도 호가 기준 예상 금액.
      // 화면은 이걸로 버튼·금액·골드 부족 여부를 바로 그리고, 실제 구매는 서버가 원자적으로 처리한다.
      craftPlans: me ? Object.fromEntries(Object.entries(C.ITEM_TYPES).map(([key]) => {
        const plan = this.missingPlan(me, key);
        return [key, {
          cost: plan.cost, count: plan.count, needQty: plan.needQty, buyQty: plan.buyQty,
          shortQty: plan.shortQty, goldEnough: plan.goldEnough, short: plan.short,
          craftable: plan.craftable,
          items: plan.items.map((i) => ({
            key: i.key, need: i.need, avail: i.avail, short: i.short,
            cost: i.cost, avg: i.avg, pending: i.pending,
          })),
        }];
      })) : null,
      // "100% +9강 기준" 성능 미리보기 + 최상위(TOP) 순위
      craftPreview: this.craftPreview(),
      // 보유 재료 일괄 매도 견적 (지금 매수 호가 기준 · 강화석·상향권 제외)
      sellPlan: me ? (() => {
        const all = { count: 0, qty: 0, gained: 0 };
        const tiers = {};
        for (const key of C.MATERIAL_KEYS) {
          if (key === 'enhance_stone' || key === 'quality_ticket') continue;
          const have = Math.floor(me.inv[key] || 0);
          if (have <= 0) continue;
          const q = this.bidQuote(key, have);
          if (q.qty <= 0) continue;
          const t = C.MATERIALS[key].tier;
          all.count += 1; all.qty += q.qty; all.gained += q.cost;
          const row = tiers[t] || (tiers[t] = { count: 0, qty: 0, gained: 0 });
          row.count += 1; row.qty += q.qty; row.gained += q.cost;
        }
        all.gained = Math.round(all.gained);
        for (const t of Object.keys(tiers)) tiers[t].gained = Math.round(tiers[t].gained);
        return { all, tiers };
      })() : null,
      listings,
      itemTrades: this.itemTrades.slice(-40).reverse().map((tr) => ({
        t: tr.t, price: tr.price, quality: tr.quality, enh: tr.enh, type: tr.type,
        typeName: C.ITEM_TYPES[tr.type] ? C.ITEM_TYPES[tr.type].name : tr.type,
      })),
      trades: this.trades.slice(-30).reverse().map((tr) => ({
        t: tr.t, price: tr.price, qty: tr.qty, side: tr.side || 'buy', symbol: tr.symbol,
        symbolName: C.MATERIALS[tr.symbol] ? C.MATERIALS[tr.symbol].name : tr.symbol,
      })),
      aiLog: this.aiLog.slice(-30).reverse(),
      rankings,
      guilds,
      blockOffers: blocks,
      economy: {
        feePool: Math.round(this.feePool), feesCollected: Math.round(this.feesCollected),
        supply: C.MATERIAL_KEYS.map((k) => ({ key: k, name: C.MATERIALS[k].name, tier: C.MATERIALS[k].tier, remaining: this.supply[k], total: C.MATERIALS[k].total, consumed: this.stats.consumed[k] || 0 })),
        stats: { ...this.stats }, demandIndex: { ...this.demandIndex },
        players: this.players.size, humans: [...this.players.values()].filter((p) => p.kind === 'human').length,
        listings: this.listings.size, openOrders: [...this.orders.values()].filter((o) => o.status === 'open').length,
      },
      dispositions: C.DISPOSITIONS,
    };
  }

  // ── 저장/복원 ────────────────────────────────────────────
  serialize() {
    return {
      version: 1, seed: this.seed, tick: this.tick, startedAt: this.startedAt, seq: this.seq,
      players: [...this.players.values()],
      items: [...this.items.values()],
      orders: [...this.orders.values()],
      listings: [...this.listings.values()],
      trades: this.trades.slice(-200), itemTrades: this.itemTrades.slice(-120),
      recentSales: this.recentSales.slice(-120),
      books: this.books, supply: this.supply, history: this.history, histVol: this.histVol,
      lastPrice: this.lastPrice, openPrice: this.openPrice, volume24: this.volume24,
      feePool: this.feePool, feesCollected: this.feesCollected,
      guilds: this.guilds, aiLog: this.aiLog.slice(-60), stats: this.stats,
      demandIndex: this.demandIndex, aiCursor: this.aiCursor, pulses: this.pulses, matTiers: this.matTiers,
      // 1.12 — 마이그레이션 단계·앵커를 같이 저장한다. 저장하지 않으면 재시작마다
      // 기준가 확장(2배·1.5~2.5배)이 다시 돌아 물가가 두 배씩 뛰고, 앵커도 매번 기준가로 초기화된다.
      anchor: this.anchor || {}, priceTier: this.priceTier || 0,
      matPriceTier: this.matPriceTier || 0, matExpandTier: this.matExpandTier || 0,
      itemPriceTier: this.itemPriceTier || 0,
      tierBudget: this.tierBudget || {}, regenAt: this.regenAt || {}, aiSlow: this.aiSlow || 0,
    };
  }

  save(file, fs, path) {
    const data = this.serialize();
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(data));
      fs.renameSync(tmp, file);
      this.dirty = false;
      return true;
    } catch (e) {
      return false;
    }
  }

  // 10초 주기 저장 — 파일 쓰기를 비동기로 넘겨 이벤트 루프를 멈추지 않는다(응답 지연 방지).
  // 직렬화(JSON.stringify)만 동기이고, 디스크 쓰기·교체는 콜백에서 끝난다.
  saveAsync(file, fs, path) {
    if (this._saving) return false;
    const data = this.serialize();
    let json;
    try { json = JSON.stringify(data); } catch (e) { return false; }
    this._saving = true;
    this.dirty = false;
    const tmp = file + '.tmp';
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); } catch (e) { /* ignore */ }
    fs.writeFile(tmp, json, (err) => {
      if (err) { this._saving = false; this.dirty = true; return; }
      fs.rename(tmp, file, (err2) => {
        this._saving = false;
        if (err2) this.dirty = true;
      });
    });
    return true;
  }

  static load(file, fs) {
    if (!fs.existsSync(file)) return null;
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      const w = Object.create(World.prototype);
      Object.assign(w, {
        seed: raw.seed, tick: raw.tick || 0, startedAt: raw.startedAt || now(), seq: raw.seq || 1,
        players: new Map(raw.players.map((p) => [p.id, p])),
        items: new Map(raw.items.map((i) => [i.uid, i])),
        orders: new Map(raw.orders.map((o) => [o.id, o])),
        listings: new Map(raw.listings.map((l) => [l.id, l])),
        trades: raw.trades || [], itemTrades: raw.itemTrades || [],
        recentSales: raw.recentSales || [],
        books: raw.books, supply: raw.supply, history: raw.history, histVol: raw.histVol || {},
        lastPrice: raw.lastPrice, openPrice: raw.openPrice || raw.lastPrice,
        volume24: raw.volume24, feePool: raw.feePool || 0, feesCollected: raw.feesCollected || 0,
        guilds: raw.guilds, aiLog: (raw.aiLog || []).filter((l) => l && !/\bAI\b|을\(를\)|이\(가\)/.test(String(l.text || ''))), stats: raw.stats,
        demandIndex: raw.demandIndex || {}, aiCursor: raw.aiCursor || 0,
        pulses: raw.pulses || {}, matTiers: raw.matTiers || {},
        anchor: raw.anchor || {}, priceTier: raw.priceTier || 0,
        matPriceTier: raw.matPriceTier || 0, matExpandTier: raw.matExpandTier || 0,
        itemPriceTier: raw.itemPriceTier || 0,
        tierBudget: raw.tierBudget || {}, regenAt: raw.regenAt || {}, aiSlow: raw.aiSlow || 0,
        rng: U.mulberry32((raw.seed || 1) + (raw.tick || 0)), dirty: false,
      });
      for (const k of C.MATERIAL_KEYS) if (!w.books[k]) w.books[k] = { bids: [], asks: [] };
      w.migrate();
      return w;
    } catch (e) {
      return null;
    }
  }

  // ── 창세기(제네시스): 초기 유동성 배치 ───────────────────
  genesis(opts = {}) {
    const roster = C.AI_ROSTER.slice(0, opts.aiCount || C.AI_ROSTER.length);
    const ais = [];
    for (const [name, disposition] of roster) {
      const range = C.AI_START_GOLD[disposition];
      const p = {
        id: 'ai_' + U.uid('a').slice(-8), name, kind: 'ai', disposition,
        richTier: disposition === 'rich' ? C.RICH_TOPUP_TIER : 0, richBooted: disposition === 'rich',
        gold: Math.round(range[0] + this.rng() * (range[1] - range[0])),
        inv: emptyInv(), items: [], equipped: [], guildId: null,
        orders: [], listings: [], createdAt: now(), lastActive: now(),
        incomeCache: 0, totalEarned: 0, totalSpent: 0, sells: 0, buys: 0,
      };
      this.players.set(p.id, p);
      ais.push(p);
    }

    // 호가창 유동성 풀 — 세계 재료 4%와 운영 골드를 보유한 마켓 메이커
    const mm = {
      id: 'mm_pool', name: '아우렐리아 유동성 풀', kind: 'mm', disposition: null,
      gold: C.MM_SEED_GOLD, fundTier: C.MM_FUND_TIER, inv: emptyInv(), items: [], equipped: [], guildId: null,
      orders: [], listings: [], createdAt: now(), lastActive: now(),
      incomeCache: 0, totalEarned: 0, totalSpent: 0, sells: 0, buys: 0,
    };
    this.players.set(mm.id, mm);
    this.mm = mm;

    // 재료 분배: AI 보유 70% / 호가창 유동성 풀 4% / 길드 금고 26%
    for (const key of C.MATERIAL_KEYS) {
      const total = C.MATERIALS[key].total;
      const aiShare = Math.floor(total * 0.70);
      const bookShare = Math.floor(total * 0.04);
      const guildShare = total - aiShare - bookShare;
      mm.inv[key] += bookShare;

      let left = aiShare;
      for (let i = 0; i < ais.length; i++) {
        const p = ais[i];
        const take = i === ais.length - 1 ? left : Math.floor(aiShare / ais.length * (0.7 + this.rng() * 0.6));
        const q = Math.max(0, Math.min(left, take));
        p.inv[key] += q; left -= q;
      }
      if (left > 0) ais[0].inv[key] += left;

      // 길드 금고 — 위 단계 길드일수록 두껍게
      const gw = guildTreasuryWeights(C.GUILDS);
      const gwSum = gw.reduce((a, b) => a + b, 0);
      C.GUILDS.forEach((g, i) => {
        const q = Math.floor(guildShare * gw[i] / gwSum);
        this.guilds[g.id].treasury[key] += q;
      });

      // 호가창 시드 — 얇게, 대신 단계는 촘촘하게(매도 10단계 / 매수 8단계).
      // 한 단계의 잔량을 bookLevelQty 수준으로 줄여 실제 체결이 호가를 밀 수 있게 한다.
      const base = C.MATERIALS[key].base;
      const tickSize = Math.max(1, Math.round(base * 0.012));
      const perLevel = this.bookLevelQty(key);
      const marketMakers = ais.filter((p) => p.disposition === 'normal' || p.disposition === 'artisan');
      for (let lvl = 0; lvl < C.BOOK_ASK_LEVELS; lvl++) {
        const price = base + tickSize * (lvl + 1);
        const qty = Math.max(1, Math.round(perLevel * (0.55 + this.rng() * 1.05)));
        const maker = marketMakers[(lvl + C.MATERIAL_KEYS.indexOf(key)) % marketMakers.length];
        const donor = (maker.inv[key] || 0) >= qty ? maker : ais.find((p) => (p.inv[key] || 0) >= qty);
        if (!donor) continue;
        this.placeOrder(donor.id, { symbol: key, side: 'sell', price, qty });
      }

      // 매수 시드 (소량, 얇게)
      const bidders = ais.filter((p) => p.disposition === 'normal' || p.disposition === 'greedy' || p.disposition === 'collector');
      for (let lvl = 0; lvl < C.BOOK_BID_LEVELS; lvl++) {
        const bidder = bidders[(lvl * 3 + 1) % bidders.length];
        const price = Math.max(1, base - tickSize * (lvl + 1));
        const valueBudget = 18000 + this.rng() * 26000;
        const qty = Math.max(1, Math.min(Math.round(perLevel * (0.4 + this.rng() * 0.8)), Math.floor(valueBudget / price)));
        if (bidder.gold < price * qty) continue;
        this.placeOrder(bidder.id, { symbol: key, side: 'buy', price, qty });
      }
    }

    // 완제품 시드: AI들이 제작한 장신구 + 오픈마켓 등록
    const seedCount = Math.max(48, Math.round(ais.length * 2.4));
    for (let i = 0; i < seedCount; i++) {
      const ai = ais[i % ais.length];
      const type = C.ITEM_TYPE_KEYS[i % C.ITEM_TYPE_KEYS.length];
      const quality = Math.max(8, Math.min(100, Math.round(22 + this.rng() * 68 + (ai.disposition === 'artisan' ? 14 : 0))));
      const enh = Math.floor(this.rng() * (ai.disposition === 'artisan' ? 7 : 4));
      const item = {
        uid: 'it_' + (this.seq++).toString(36) + i,
        type, quality: Math.min(100, quality), enh,
        passive: { key: C.PASSIVE_KEYS[Math.floor(this.rng() * C.PASSIVE_KEYS.length)] },
        ownerId: ai.id, equipped: false, listed: false, craftedAt: now(),
      };
      this.items.set(item.uid, item);
      ai.items.push(item.uid);
    }

    // AI 착용 (명성/길드 활성화)
    for (const ai of ais) {
      const sorted = ai.items.map((u) => this.items.get(u)).sort((a, b) => U.itemValue(b, this) - U.itemValue(a, this));
      const want = Math.min(this.slotsFor(ai), ai.disposition === 'collector' ? 3 : 1 + Math.floor(this.rng() * 2));
      for (const it of sorted.slice(0, want)) {
        it.equipped = true; ai.equipped.push(it.uid);
      }
    }
    // 일부 AI 길드 가입
    for (const ai of ais) {
      const rep = this.reputationOf(ai);
      const g = [...C.GUILDS].reverse().find((x) => rep >= x.minRep);
      if (g && this.rng() < 0.55) { ai.guildId = g.id; this.guilds[g.id].members.push(ai.id); }
    }

    // 상위 길드 엘리트 시드: 고명성 AI가 골든 로터스/아스트라에 소속되어 세계가 처음부터 굴러가게
    const elites = [ais[5], ais[10], ais[17], ais[23], ais[28]].filter(Boolean);
    elites.forEach((ai, idx) => {
      const top = idx < 2; // 상위 2명은 아스트라 연합 수준의 명성
      while (ai.equipped.length < this.slotsFor(ai)) {
        const quality = (top ? 96 : 88) + Math.floor(this.rng() * (top ? 5 : 13));
        const enh = (top ? 8 : 5) + Math.floor(this.rng() * (top ? 4 : 5));
        const item = {
          uid: 'it_e' + (this.seq++).toString(36) + Math.floor(this.rng() * 1e6).toString(36),
          type: 'relic', quality: Math.min(100, quality), enh,
          passive: { key: C.PASSIVE_KEYS[Math.floor(this.rng() * C.PASSIVE_KEYS.length)] },
          ownerId: ai.id, equipped: true, listed: false, craftedAt: now(),
        };
        this.items.set(item.uid, item);
        ai.items.push(item.uid);
        ai.equipped.push(item.uid);
      }
      if (ai.guildId) {
        const gi = this.guilds[ai.guildId];
        gi.members = gi.members.filter((id) => id !== ai.id);
      }
      const rep = this.reputationOf(ai);
      const g = [...C.GUILDS].reverse().find((x) => rep >= x.minRep);
      if (g) { ai.guildId = g.id; this.guilds[g.id].members.push(ai.id); }
    });

    // 오픈마켓 시드 매물: 전용 완제품을 만들어 즉시 등록
    let listed = 0;
    const marketSeed = 66;
    for (let i = 0; i < marketSeed; i++) {
      const ai = ais[i % ais.length];
      const type = C.ITEM_TYPE_KEYS[i % C.ITEM_TYPE_KEYS.length];
      const quality = Math.max(6, Math.min(100, Math.round(18 + this.rng() * 74 + (ai.disposition === 'artisan' ? 10 : 0))));
      const enh = Math.floor(this.rng() * (ai.disposition === 'artisan' ? 8 : 5));
      const item = {
        uid: 'it_m' + (this.seq++).toString(36) + i,
        type, quality: Math.min(100, quality), enh,
        passive: { key: C.PASSIVE_KEYS[Math.floor(this.rng() * C.PASSIVE_KEYS.length)] },
        ownerId: ai.id, equipped: false, listed: false, craftedAt: now(),
      };
      this.items.set(item.uid, item);
      ai.items.push(item.uid);
      const mult = ai.disposition === 'greedy' ? 1.28 : ai.disposition === 'desperate' ? 0.86
        : ai.disposition === 'collector' ? 1.18 : ai.disposition === 'artisan' ? 1.05 : 1.0;
      const price = Math.max(10, Math.round(U.itemValue(item, this) * mult * (0.92 + this.rng() * 0.14)));
      this.listItem(ai.id, item.uid, price);
      listed++;
    }

    // 과거 시세(차트용) 생성 — 5초 간격·10분 윈도우
    for (const key of C.MATERIAL_KEYS) {
      const base = C.MATERIALS[key].base;
      let price = base * (0.97 + this.rng() * 0.05);
      const pts = [];
      const v24 = Math.round(C.MATERIALS[key].total * 0.0004 * (0.6 + this.rng()));
      for (let i = C.HISTORY_POINTS; i >= 0; i--) {
        price = Math.max(1, price * (1 + (this.rng() - 0.5) * 0.016));
        pts.push({
          t: now() - i * C.HISTORY_EVERY * 1000,
          p: Math.round(price),
          v: Math.round((v24 / 120) * (0.15 + this.rng() * 2.6)),
        });
      }
      this.history[key] = pts.slice(-C.HISTORY_POINTS);
      this.lastPrice[key] = pts[pts.length - 1].p;
      this.openPrice[key] = pts[0].p;
      this.volume24[key].qty = v24;
      this.volume24[key].notional = this.volume24[key].qty * base;
    }

    // 블록딜 초기 재고
    for (const g of C.GUILDS) {
      const state = this.guilds[g.id];
      state.blockOffers = [];
    }
    this.refreshBlockOffers();
    this.stabilizeBook();

    // AI 활동 로그 시드
    const names = ais.map((p) => p.name);
    this.log(`세계가 열렸습니다 · 모험가 ${ais.length}명이 시장에 참여합니다`, 'system');
    this.log(`${names[0]} 님이 철광석 매수 호가를 올렸습니다`, 'ai', names[0]);
    this.log(`${names[2]} 님이 반지 제작 재료를 사들였습니다`, 'ai', names[2]);
    this.log(`${names[4]} 님이 급전을 위해 별빛 가루를 시세보다 낮게 내놓았습니다`, 'ai', names[4]);
    this.dirty = true;
    return this;
  }
}

module.exports = { World, emptyInv };
