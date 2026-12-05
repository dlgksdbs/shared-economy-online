'use strict';
// 경제 — 상점 재고·가격·거래. 플레이어와 주민이 똑같은 함수를 쓴다.
const { SHOPS, ITEMS } = require('./defs');

class Economy {
  constructor(world) {
    this.world = world;
    this.shops = {};
    for (const [id, def] of Object.entries(SHOPS)) {
      this.shops[id] = {
        id, name: def.name, def,
        money: def.money,
        stock: { ...def.stock },
        target: { ...def.target },
        buys: new Set(def.buys),
        sells: new Set(def.sells),
        margins: {},
        lastTrade: 0,
      };
    }
  }

  shop(id) { return this.shops[id]; }

  isOpen(id) {
    const s = this.shops[id];
    if (!s) return false;
    if (id === 'blackmarket') return true; // 암시장은 언제나
    const w = this.world;
    const h = w.time.hour;
    if (h < 6 || h >= 23) return false;
    const keepers = w.npcs.filter((n) => n.shopId === id);
    if (!keepers.length) return true;
    return keepers.some((n) => n.state !== 'sleep' && !n.away);
  }

  // 재고가 적으면 비싸고, 넘치면 싸다. 기준가의 0.65~2.1배.
  price(id, item) {
    const s = this.shops[id];
    const base = (ITEMS[item] && ITEMS[item].base) || 10;
    if (!s) return base;
    const stock = s.stock[item] || 0;
    const target = s.target[item] || 1;
    const ratio = Math.min(2.2, stock / Math.max(1, target));
    const scarcity = Math.max(-0.35, Math.min(0.9, (1 - ratio) * 0.8));
    const demand = this.world.demandFor(item);
    const p = base * (1 + scarcity) * demand;
    return Math.max(Math.round(base * 0.6), Math.round(p));
  }

  sellPrice(id, item) {
    const s = this.shops[id];
    const base = (ITEMS[item] && ITEMS[item].base) || 10;
    if (!s || !s.buys.has(item)) return 0;
    const price = Math.round(base * 0.58);
    return Math.max(1, price);
  }

  buy(player, shopId, item, qty, opts = {}) {
    const s = this.shops[shopId];
    if (!s) return { ok: false, msg: '그런 상점이 없다.' };
    if (!ITEMS[item]) return { ok: false, msg: '그런 물건은 없다.' };
    qty = Math.max(1, Math.min(20, qty | 0));
    if (!this.isOpen(shopId)) return { ok: false, msg: '가게 문이 닫혀 있다. 주인이 있을 때 다시 오자.' };
    const stock = s.stock[item] || 0;
    if (stock <= 0) return { ok: false, msg: `${ITEMS[item].name} 재고가 없다.` };
    qty = Math.min(qty, stock);
    const unit = this.price(shopId, item);
    let total = unit * qty;
    // 거래 숙련·칭호 할인
    const disc = Math.min(0.12, (player.skills.trading || 0) * 0.004 + (player.buffSum('trading') || 0) * 0.005);
    total = Math.max(1, Math.round(total * (1 - disc)));
    if (player.money < total) return { ok: false, msg: `돈이 부족하다. (${total}G 필요)` };
    player.money -= total;
    s.money += total;
    s.stock[item] = stock - qty;
    player.addItem(item, qty);
    player.stat.buys += qty;
    if (player.stat.buys > 0 && !player.titles.includes('first_customer')) this.world.awardTitle(player, 'first_customer');
    this.world.log(`${player.name} → ${s.def.short} ${ITEMS[item].name} ${qty}개 (${total}G)`, player);
    return { ok: true, msg: `${ITEMS[item].name} ${qty}개를 ${total}G에 샀다.`, total, unit, qty };
  }

  sell(player, shopId, item, qty) {
    const s = this.shops[shopId];
    if (!s) return { ok: false, msg: '그런 상점이 없다.' };
    qty = Math.max(1, Math.min(30, qty | 0));
    qty = Math.min(qty, player.inv[item] || 0);
    if (qty <= 0) return { ok: false, msg: '가지고 있지 않다.' };
    if (!s.buys.has(item)) return { ok: false, msg: `${s.def.short}에서는 ${ITEMS[item].name}을(를) 사지 않는다.` };
    if (!this.isOpen(shopId)) return { ok: false, msg: '가게 문이 닫혀 있다.' };
    let unit = this.sellPrice(shopId, item);
    if (player.buffSum('trading')) unit = Math.round(unit * (1 + Math.min(0.15, player.buffSum('trading') * 0.01)));
    const total = unit * qty;
    if (s.money < total) return { ok: false, msg: `상점에 돈이 부족하다. (${s.def.short})` };
    player.removeItem(item, qty);
    player.money += total;
    s.money -= total;
    s.stock[item] = (s.stock[item] || 0) + qty;
    player.stat.sells += qty;
    this.world.log(`${player.name} → ${s.def.short} ${ITEMS[item].name} ${qty}개 판매 (+${total}G)`, player);
    return { ok: true, msg: `${ITEMS[item].name} ${qty}개를 ${total}G에 팔았다.`, total, qty };
  }

  // NPC — 주민의 생산품을 상점에 팔고, 음식·물건을 산다.
  npcSell(npc, shopId, item, qty) {
    const s = this.shops[shopId];
    if (!s || !s.buys.has(item)) return false;
    const have = Number.isFinite(npc.inv[item]) ? npc.inv[item] : 0;
    qty = Math.floor(Number.isFinite(qty) ? qty : 0);
    qty = Math.min(qty, have);
    if (!Number.isFinite(qty) || qty <= 0) return false;
    // 진열대가 넘치면 더 사지 않는다 (재고 2.5배까지)
    const target = s.target[item] || 1;
    if ((s.stock[item] || 0) >= target * 2.5) return false;
    const unit = this.sellPrice(shopId, item);
    const total = unit * qty;
    // 가게가 파산하지 않도록 남은 자금의 1/3까지만 산다
    if (!Number.isFinite(s.money) || s.money < total * 3) return false;
    npc.inv[item] -= qty; if (npc.inv[item] <= 0) delete npc.inv[item];
    npc.money += total;
    s.money -= total;
    s.stock[item] = (s.stock[item] || 0) + qty;
    npc.stat.sells += qty;
    return true;
  }

  npcBuy(npc, shopId, item, qty) {
    const s = this.shops[shopId];
    if (!s) return false;
    qty = Math.max(1, Math.floor(Number.isFinite(qty) ? qty : 1));
    const stock = s.stock[item] || 0;
    if (stock < qty) return false;
    const total = this.price(shopId, item) * qty;
    if (!Number.isFinite(total) || !Number.isFinite(npc.money) || npc.money < total) return false;
    npc.money -= total;
    s.money += total;
    s.stock[item] = stock - qty;
    npc.inv[item] = (npc.inv[item] || 0) + qty;
    return true;
  }

  restockNpcDelivery() {
    // 일부 필수품은 주민 배달로 최소 재고를 유지한다 (세계가 멈추지 않게)
    for (const [id, s] of Object.entries(this.shops)) {
      if (id === 'blackmarket' || id === 'alchemy') continue;
      for (const item of s.sells) {
        const stock = s.stock[item] || 0;
        const target = s.target[item] || 0;
        if (stock < Math.floor(target * 0.25) && Math.random() < 0.22) {
          s.stock[item] = stock + 1;
        }
      }
    }
  }

  tickMinute() {
    const w = this.world;
    for (const [id, s] of Object.entries(this.shops)) {
      for (const item of s.sells) {
        if (Math.random() < 0.05) {
          const base = (ITEMS[item] && ITEMS[item].base) || 10;
          const target = s.target[item] || 1;
          const stock = s.stock[item] || 0;
          if (stock > target * 2) s.stock[item] = stock - 1;
          else if (stock < 1 && base < 60) s.stock[item] = 1;
        }
      }
      // 마을 상권 — 순환하는 돈 (세금·외부 장사·주민 소비)
      if (id !== 'blackmarket') {
        const add = id === 'general' ? 9 : 6;
        if (Number.isFinite(s.money)) s.money = Math.min(20000, s.money + add);
      }
    }
    // 30분마다 시장 동향 뉴스
    if (w.time.minute % 30 === 0) this.restockNpcDelivery();
  }

  snapshot() {
    const out = {};
    for (const [id, s] of Object.entries(this.shops)) {
      out[id] = { money: s.money, stock: s.stock };
    }
    return out;
  }

  restore(data) {
    for (const [id, d] of Object.entries(data || {})) {
      const s = this.shops[id];
      if (!s) continue;
      s.money = Number.isFinite(d.money) ? d.money : s.def.money;
      const stock = { ...s.stock };
      for (const [k, v] of Object.entries(d.stock || {})) if (Number.isFinite(v) && v >= 0) stock[k] = v;
      s.stock = stock;
    }
  }
}

module.exports = { Economy };
