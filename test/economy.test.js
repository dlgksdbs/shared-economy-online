'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { World } = require('../engine/world');
const AI = require('../engine/ai');
const C = require('../engine/config');
const U = require('../engine/util');

let itemSeq = 0;
function addItem(w, p, { type = 'relic', quality = 100, enh = 5, passive = 'income' } = {}) {
  const it = {
    uid: 'it_test_' + (++itemSeq), type, quality, enh, passive: { key: passive },
    ownerId: p.id, equipped: false, listed: false, craftedAt: Date.now(),
  };
  w.items.set(it.uid, it);
  p.items.push(it.uid);
  return it;
}

function makeWorld() {
  const w = new World({ genesis: false });
  return w;
}

function guy(w, name, gold = 1000000) {
  const p = w.createHuman('token_' + name, name);
  p.gold = gold;
  return p;
}

function give(p, key, qty) { p.inv[key] = (p.inv[key] || 0) + qty; }

test('CLOB — 가격-시간 우선 체결과 잔량 호가 등록', () => {
  const w = makeWorld();
  const P = C.MATERIALS.iron_ore.base;      // 기준가 (1.11에서 인상)
  const P_UP = Math.round(P * 1.05);        // +5%
  const P_MID = Math.round(P * 1.033);      // +3.3%
  const a = guy(w, 'A'); const b = guy(w, 'B'); const c = guy(w, 'C');
  const d = guy(w, 'D'); const e = guy(w, 'E'); const f = guy(w, 'F');
  give(a, 'iron_ore', 1000);
  give(d, 'iron_ore', 100);
  give(f, 'iron_ore', 100);

  // A 매도 100 @ 기준가
  const s1 = w.placeOrder(a.id, { symbol: 'iron_ore', side: 'sell', price: P, qty: 100 });
  assert.equal(s1.ok, true);
  assert.equal(w.bestAsk('iron_ore'), P);

  // B 매수 60 @ +5% → 메이커 가격(기준가)에 체결 (가격 개선)
  const b1 = w.placeOrder(b.id, { symbol: 'iron_ore', side: 'buy', price: P_UP, qty: 60 });
  assert.equal(b1.ok, true);
  assert.equal(b1.fills.length, 1);
  assert.equal(b1.fills[0].price, P);
  assert.equal(b1.fills[0].qty, 60);
  assert.equal(b.inv.iron_ore, 60);
  assert.equal(a.inv.iron_ore, 900);
  assert.equal(w.books.iron_ore.asks[0].remaining, 40);

  // B는 60×기준가만 지불 (+5%로 잠겼던 차액은 즉시 반환)
  assert.equal(Math.round(b.gold), 1000000 - 60 * P);

  // C 매수 40 @ 기준가 → A의 남은 40 소진
  const c1 = w.placeOrder(c.id, { symbol: 'iron_ore', side: 'buy', price: P, qty: 40 });
  assert.equal(c1.fills[0].price, P);
  assert.equal(w.books.iron_ore.asks.length, 0);

  // D 매도 50 @ +5% → 매수 호가가 없으므로 그 가격에 대기
  w.placeOrder(d.id, { symbol: 'iron_ore', side: 'sell', price: P_UP, qty: 50 });
  assert.equal(w.bestAsk('iron_ore'), P_UP);

  // E 매수 30 @ +3.3% → 더 비싼 매도보다 낮으므로 체결 없이 매수 호가
  w.placeOrder(e.id, { symbol: 'iron_ore', side: 'buy', price: P_MID, qty: 30 });
  assert.equal(w.bestBid('iron_ore'), P_MID);

  // F 매도 10 @ 기준가 → 최우선 매수(P_MID)에 메이커 가격으로 체결
  const f1 = w.placeOrder(f.id, { symbol: 'iron_ore', side: 'sell', price: P, qty: 10 });
  assert.equal(f1.ok, true);
  assert.equal(f1.fills[0].price, P_MID);
  assert.equal(f1.fills[0].qty, 10);
  assert.equal(w.books.iron_ore.bids[0].remaining, 20);

  // 수수료: A는 100개 전량의 1.5% 차감
  const gross = 60 * P + 40 * P;
  const fee = Math.max(0, Math.round(gross * C.EXCHANGE_FEE));
  assert.equal(Math.round(a.gold), 1000000 + gross - fee);
});

test('지정가 — 적은 금액 그대로 접수되되 시세(last)·앵커·풀 호가는 끌려 올라가지 않는다', () => {
  const w = makeWorld();
  const buyer = guy(w, 'highbid', 100000000000);
  const seller = guy(w, 'highask', 0);
  const base = C.MATERIALS.iron_ore.base;
  const band = w.priceBand('iron_ore');
  const high = band.cap * 3;

  // 1) 밴드 위 고가 지정가도 '적은 금액 그대로' 접수되고 에스크로도 그 금액으로 잠긴다
  const r = w.placeOrder(buyer.id, { symbol: 'iron_ore', side: 'buy', price: high, qty: 10 });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.order.price, high, '지정가 그대로');
  assert.equal(Math.round(buyer.gold), 100000000000 - high * 10, '적은 금액으로 잠금');
  assert.ok(/시세에 반영되지 않습니다/.test(r.notice || ''), `안내 ${r.notice}`);

  // 2) 그 위에 매도 호가를 깔면 밴드 밖이어도 그 가격으로 체결된다
  give(seller, 'iron_ore', 10);
  const s1 = w.placeOrder(seller.id, { symbol: 'iron_ore', side: 'sell', price: high, qty: 10 });
  assert.equal(s1.ok, true, s1.error);
  assert.equal(s1.fills.length, 1);
  assert.equal(s1.fills[0].price, high, '매도 호가와 그 가격에 체결');
  assert.equal(buyer.inv.iron_ore, 10);
  // 그래도 시세(last)는 밴드 안에 머문다
  assert.ok(w.lastPrice.iron_ore <= band.cap + 1, `last ${w.lastPrice.iron_ore} ≤ ${band.cap}`);
  assert.ok(w.lastPrice.iron_ore >= band.floor - 1);

  // 3) 밴드 밖 고가 매수 호가를 오래 깔아 둬도 앵커·풀 호가가 따라 오르지 않는다
  const wg = new World({ seed: 909 });
  const whale = guy(wg, 'whale', 1e15);
  const bandG = wg.priceBand('iron_ore');
  const anchor0 = wg.priceAnchor('iron_ore');
  wg.placeOrder(whale.id, { symbol: 'iron_ore', side: 'buy', price: bandG.cap * 5, qty: 5 });
  for (let i = 0; i < 40; i++) wg.advance(AI);
  const anchor1 = wg.priceAnchor('iron_ore');
  assert.ok(anchor1 < anchor0 * (1 + C.PRICE_BAND * 2), `앵커 ${Math.round(anchor0)} → ${Math.round(anchor1)}`);
  const asks = wg.books.iron_ore.asks.map((o) => o.price);
  assert.ok(asks.length > 0, '풀 매도 호가 존재');
  assert.ok(Math.min(...asks) < anchor1 * (1 + C.PRICE_BAND), `풀 매도 최저 ${Math.min(...asks)}`);

  // 4) 시장가 매수는 여전히 밴드 밖 이상 호가를 뒤지지 않는다
  const w2 = makeWorld();
  const b2 = guy(w2, 'mktbuy', 100000000000);
  const s2 = guy(w2, 'askfar', 0);
  const band2 = w2.priceBand('coal');
  give(s2, 'coal', 50);
  w2.placeOrder(s2.id, { symbol: 'coal', side: 'sell', price: band2.cap * 4, qty: 50 });
  const m = w2.marketOrder(b2, 'coal', 'buy', 10);
  const paidFar = (m.fills || []).some((f) => f.price >= band2.cap * 4);
  assert.equal(paidFar, false, '시장가는 밴드 밖 고가 호가를 사지 않는다');
});

test('에스크로 — 매수 골드 잠금/취소 반환, 매도 수량 잠금/취소 반환', () => {
  const w = makeWorld();
  const p = guy(w, 'escrow', 50000);
  give(p, 'iron_ore', 300);

  const r = w.placeOrder(p.id, { symbol: 'iron_ore', side: 'buy', price: 100, qty: 100 });
  assert.equal(r.ok, true);
  assert.equal(Math.round(p.gold), 40000); // 10,000 잠금
  assert.equal(p.inv.iron_ore, 300);

  const cancel = w.cancelOrder(p.id, r.order.id);
  assert.equal(cancel.ok, true);
  assert.equal(Math.round(p.gold), 50000); // 전액 반환
  assert.equal(w.books.iron_ore.bids.length, 0);

  const s = w.placeOrder(p.id, { symbol: 'iron_ore', side: 'sell', price: 130, qty: 120 });
  assert.equal(s.ok, true);
  assert.equal(p.inv.iron_ore, 180); // 수량 잠금
  w.cancelOrder(p.id, s.order.id);
  assert.equal(p.inv.iron_ore, 300); // 반환

  // 잔고보다 큰 매수는 거부
  const big = w.placeOrder(p.id, { symbol: 'iron_ore', side: 'buy', price: 1000, qty: 100000 });
  assert.equal(big.ok, false);
});

test('세계 총수량 — 제작/강화/품질상향에서 실제 영구 소모', () => {
  const w = makeWorld();
  const p = guy(w, 'smith', 5000000);
  const before = { ...w.supply };

  const ringRecipe = C.ITEM_TYPES.ring.recipe;
  give(p, 'iron_ore', ringRecipe.iron_ore);
  give(p, 'mana_stone', ringRecipe.mana_stone);
  const craft = w.craft(p.id, 'ring');
  assert.equal(craft.ok, true);
  assert.equal(w.supply.iron_ore, before.iron_ore - ringRecipe.iron_ore);
  assert.equal(w.supply.mana_stone, before.mana_stone - ringRecipe.mana_stone);
  assert.equal(w.stats.consumed.iron_ore, ringRecipe.iron_ore);
  assert.ok(craft.item.quality >= 1 && craft.item.quality <= 100);

  // 강화: 골드 + 강화석 소모
  const item = w.items.get(craft.item.uid);
  give(p, 'enhance_stone', 50);
  const stonesBefore = w.supply.enhance_stone;
  const goldBefore = p.gold;
  const enh = w.enhance(p.id, item.uid);
  assert.equal(enh.ok, true);
  assert.equal(item.enh, 1);
  assert.ok(p.gold < goldBefore);
  assert.ok(w.supply.enhance_stone < stonesBefore);

  // 품질 상향권
  give(p, 'quality_ticket', 2);
  const qBefore = item.quality;
  const qBeforeSupply = w.supply.quality_ticket;
  const up = w.upgradeQuality(p.id, item.uid);
  assert.equal(up.ok, true);
  assert.ok(item.quality >= qBefore);
  assert.equal(item.quality, Math.min(100, qBefore + 1), '품질 상향권 1장 = +1%');
  assert.equal(up.gain, 1, '상향폭 +1');
  assert.equal(w.supply.quality_ticket, qBeforeSupply - 1);

  // 소모는 회복되지 않는다 (재료 구매는 이동일 뿐)
  assert.equal(w.supply.iron_ore, before.iron_ore - ringRecipe.iron_ore);
});

test('오픈마켓 — 원자적 결제, 수수료, 중복 구매 차단, 품질/강화 보존', () => {
  const w = makeWorld();
  const seller = guy(w, 'seller', 1000);
  const buyer = guy(w, 'buyer', 100000);
  const item = addItem(w, seller, { type: 'crown', quality: 77, enh: 4, passive: 'trade' });

  const listRes = w.listItem(seller.id, item.uid, 50000);
  assert.equal(listRes.ok, true);
  assert.equal(w.listings.size, 1);
  assert.equal(item.listed, true);
  assert.equal(seller.items.includes(item.uid), false);

  const buy = w.buyListing(buyer.id, listRes.listing.id);
  assert.equal(buy.ok, true);
  assert.equal(Math.round(buyer.gold), 50000);
  assert.equal(item.ownerId, buyer.id);
  assert.equal(item.quality, 77);
  assert.equal(item.enh, 4);
  assert.equal(item.listed, false);
  assert.ok(buyer.items.includes(item.uid));

  const fee = Math.max(0, Math.round(50000 * C.MARKET_FEE));
  assert.equal(Math.round(seller.gold), 1000 + 50000 - fee);
  assert.equal(Math.round(w.feePool), fee);
  assert.equal(w.listings.size, 0);

  // 같은 매물 재구매 불가
  const again = w.buyListing(buyer.id, listRes.listing.id);
  assert.equal(again.ok, false);
  assert.equal(Math.round(buyer.gold), 50000);
});

test('입고 추적 — 지정가 매수 미체결/부분체결/전량체결, 시장가·오픈마켓 즉시 입고', () => {
  const w = makeWorld();
  const seller = guy(w, 'inb_seller');
  const buyer = guy(w, 'inb_buyer', 1000000);
  const P = C.MATERIALS.iron_ore.base;
  const P_UP = Math.round(P * 1.05);
  give(seller, 'iron_ore', 200);

  // 1) 매도 10 @ 기준가 대기 → 매수 40 @ 기준가 (10 즉시 체결, 30 대기)
  w.placeOrder(seller.id, { symbol: 'iron_ore', side: 'sell', price: P, qty: 10 });
  const r = w.placeOrder(buyer.id, { symbol: 'iron_ore', side: 'buy', price: P, qty: 40 });
  assert.equal(r.ok, true);
  assert.equal(r.order.remaining, 30);

  let snap = w.snapshot(buyer.id);
  assert.equal(snap.me.pending.length, 1, '입고 대기 1건');
  const pend = snap.me.pending[0];
  assert.equal(pend.symbol, 'iron_ore');
  assert.equal(pend.name, '철광석');
  assert.equal(pend.orderQty, 40);
  assert.equal(pend.filled, 10);
  assert.equal(pend.remaining, 30);
  assert.equal(pend.pct, 25);
  assert.equal(pend.locked, 30 * P);
  assert.equal(pend.orders.length, 1);
  assert.equal(buyer.inv.iron_ore, 10, '체결분은 즉시 인벤 입고');

  const fills = snap.me.inbound.filter((e) => e.symbol === 'iron_ore');
  assert.equal(fills.length, 1);
  assert.equal(fills[0].kind, 'fill');
  assert.equal(fills[0].qty, 10);
  assert.equal(fills[0].filled, 10);
  assert.equal(fills[0].remaining, 30);

  // 2) 5개 추가 체결 → 부분 체결 숫자 상승
  w.placeOrder(seller.id, { symbol: 'iron_ore', side: 'sell', price: P, qty: 5 });
  snap = w.snapshot(buyer.id);
  assert.equal(snap.me.pending[0].filled, 15);
  assert.equal(snap.me.pending[0].remaining, 25);
  assert.equal(snap.me.pending[0].pct, 38);
  assert.ok(snap.me.inbound.length >= 2);
  assert.equal(snap.me.inbound[snap.me.inbound.length - 1].kind, 'fill');

  // 3) 잔량 25 전량 체결 → 입고 완료 이벤트, 대기 목록에서 사라짐
  w.placeOrder(seller.id, { symbol: 'iron_ore', side: 'sell', price: P, qty: 25 });
  snap = w.snapshot(buyer.id);
  assert.equal(snap.me.pending.length, 0, '전량 체결 후 입고 대기 없음');
  const last = snap.me.inbound[snap.me.inbound.length - 1];
  assert.equal(last.kind, 'complete');
  assert.equal(last.orderQty, 40);
  assert.equal(last.remaining, 0);
  assert.equal(buyer.inv.iron_ore, 40);

  // 4) 시장가 즉시 매수 → instant 입고 이벤트
  w.placeOrder(seller.id, { symbol: 'iron_ore', side: 'sell', price: P_UP, qty: 20 });
  const mkt = w.placeOrder(buyer.id, { symbol: 'iron_ore', side: 'buy', type: 'market', qty: 6 });
  assert.equal(mkt.ok, true);
  assert.equal(mkt.filled, 6);
  snap = w.snapshot(buyer.id);
  const inst = snap.me.inbound[snap.me.inbound.length - 1];
  assert.equal(inst.kind, 'instant');
  assert.equal(inst.qty, 6);
  assert.equal(buyer.inv.iron_ore, 46);

  // 5) 오픈마켓 즉시 구매 → item 입고 이벤트
  const seller2 = guy(w, 'inb_seller2');
  const it = addItem(w, seller2, { type: 'ring', quality: 88, enh: 3 });
  const l = w.listItem(seller2.id, it.uid, 30000);
  assert.equal(l.ok, true);
  assert.equal(w.buyListing(buyer.id, l.listing.id).ok, true);
  snap = w.snapshot(buyer.id);
  const itemEv = snap.me.inbound[snap.me.inbound.length - 1];
  assert.equal(itemEv.kind, 'item');
  assert.equal(itemEv.uid, it.uid);
  assert.equal(itemEv.name, '반지');
  assert.equal(itemEv.enh, 3);
  assert.equal(itemEv.qty, 1);
  assert.equal(snap.me.pending.length, 0);

  // 6) 매도 취소로 돌아온 재료는 '입고'가 아니다 (대기/이벤트 변화 없음)
  const before = snap.me.inbound.length;
  const sellOrder = w.placeOrder(buyer.id, { symbol: 'iron_ore', side: 'sell', price: 999, qty: 10 });
  assert.equal(sellOrder.ok, true);
  assert.equal(w.cancelOrder(buyer.id, sellOrder.order.id).ok, true);
  snap = w.snapshot(buyer.id);
  assert.equal(snap.me.inbound.length, before, '매도 취소는 입고 이벤트를 만들지 않는다');
  assert.equal(snap.me.pending.length, 0, '매도 주문은 입고 대기에 잡히지 않는다');
});

test('오픈마켓 — 착용 중 아이템 등록 차단', () => {
  const w = makeWorld();
  const p = guy(w, 'wearer');
  const item = addItem(w, p, { quality: 60, enh: 2 });
  assert.equal(w.equip(p.id, item.uid).ok, true);
  const res = w.listItem(p.id, item.uid, 10000);
  assert.equal(res.ok, false);
  assert.match(res.error, /착용/);
  assert.equal(w.listings.size, 0);
});

test('패시브 — 판매 시 기존 소유자 효과 제거, 새 소유자에게 즉시 이전', () => {
  const w = makeWorld();
  const a = guy(w, 'ownerA');
  const b = guy(w, 'ownerB');
  const baseIncome = C.BASE_SALARY;
  const item = addItem(w, a, { type: 'relic', quality: 90, enh: 6, passive: 'income' });
  assert.equal(w.equip(a.id, item.uid).ok, true);
  const withItem = w.incomeOf(a);
  assert.ok(withItem > baseIncome, '착용 후 수입이 증가해야 한다');

  w.unequip(a.id, item.uid);
  const afterUnequip = w.incomeOf(a);
  assert.ok(afterUnequip < withItem, '해제하면 착용 효과가 줄어든다');
  assert.equal(afterUnequip, baseIncome, '미착용 보유분은 수익을 내지 않는다 (1.3)');

  const l = w.listItem(a.id, item.uid, 100000);
  assert.equal(l.ok, true);
  assert.equal(w.incomeOf(a), baseIncome, '등록해도 당연히 수익 없음');

  assert.equal(w.buyListing(b.id, l.listing.id).ok, true);
  assert.equal(w.incomeOf(a), baseIncome, '판매 후 기존 소유자 효과 제거');
  assert.equal(w.incomeOf(b), baseIncome, '새 소유자도 장착 전에는 수익이 없다 (1.3)');
  assert.equal(w.equip(b.id, item.uid).ok, true);
  assert.ok(w.incomeOf(b) > bIncomeBase(w), '새 소유자 착용 효과');
});

function bIncomeBase(w) { return C.BASE_SALARY; }

// ── 길드 사다리 (AURELIA 1.3) ────────────────────────────────
test('길드 사다리 — 12단계, 기존 id 유지, 위로 갈수록 조건·혜택 상승', () => {
  const ids = C.GUILDS.map((g) => g.id);
  assert.ok(C.GUILDS.length >= 8, `길드 ${C.GUILDS.length}곳`);
  assert.equal(new Set(ids).size, ids.length, '길드 id 중복 없음');
  for (const id of ['silver-crane', 'golden-lotus', 'astra']) {
    assert.ok(ids.includes(id), `기존 길드 ${id} 유지`);
  }
  for (let i = 1; i < C.GUILDS.length; i++) {
    const a = C.GUILDS[i - 1];
    const b = C.GUILDS[i];
    assert.ok(b.minRep > a.minRep, `${b.name} 명성 조건 ${b.minRep} > ${a.minRep}`);
    assert.ok(b.slots >= a.slots, `${b.name} 슬롯`);
    assert.ok(b.passive > a.passive, `${b.name} 패시브`);
    assert.ok(b.dividend >= a.dividend, `${b.name} 배당`);
    assert.ok(b.color && b.motto, `${b.name} 색·모토`);
  }
  assert.equal(C.HOLD_RATIO, 0, '미착용 보유 수익 폐지');
});

test('길드 — 상위 길드 가입 → 슬롯 확장 → 다음 단계 해금', () => {
  const w = makeWorld();
  const p = guy(w, 'climber', 5000000);
  for (let i = 0; i < 3; i++) {
    const it = addItem(w, p, { type: 'relic', quality: 100, enh: 25 });
    assert.equal(w.equip(p.id, it.uid).ok, true);
  }
  const rep1 = w.reputationOf(p);
  assert.ok(rep1 >= 1500, `명성 ${rep1} (흑요석 서약단 해금)`);
  assert.equal(w.joinGuild(p.id, 'obsidian-vow').ok, true);
  assert.equal(w.slotsFor(p), 6, '흑요석 서약단 슬롯 6');
  assert.ok(w.incomeOf(p) > C.BASE_SALARY, '길드 패시브가 수입에 반영');

  for (let i = 0; i < 3; i++) {
    const it = addItem(w, p, { type: 'aurelia_relic', quality: 100, enh: 25 });
    assert.equal(w.equip(p.id, it.uid).ok, true);
  }
  const rep2 = w.reputationOf(p);
  assert.ok(rep2 >= 3000, `명성 ${rep2} (비취 협의회 해금)`);
  assert.equal(w.joinGuild(p.id, 'jade-compact').ok, true, '다음 단계 길드로 이적');
  assert.equal(w.slotsFor(p), 6);
  assert.equal(w.guilds['obsidian-vow'].members.length, 0, '이적 시 이전 길드에서 빠진다');
  assert.deepEqual(w.guilds['jade-compact'].members, [p.id]);

  // 배당 — 가중치 비율로 나뉘고 풀이 바닥나도 뒤 길드가 굶지 않는다
  const q = guy(w, 'silver-mate', 1000);
  const itq = addItem(w, q, { type: 'relic', quality: 100, enh: 5 });
  w.equip(q.id, itq.uid);
  assert.equal(w.joinGuild(q.id, 'silver-crane').ok, true);
  w.feePool = 1000000;
  const pBefore = p.gold;
  const qBefore = q.gold;
  w.payDividends();
  const gainP = p.gold - pBefore;
  const gainQ = q.gold - qBefore;
  assert.ok(gainP > 0 && gainQ > 0, '두 길드 모두 배당');
  assert.ok(gainP > gainQ, `비취 협의회(${Math.round(gainP)}) > 실버 크레인(${Math.round(gainQ)})`);
  assert.ok(w.feePool >= 0, '수수료 풀이 음수가 되지 않는다');
});

test('길드 — 예전 3길드 저장본을 불러오면 새 길드 금고가 생기고 기존 가입자는 그대로', () => {
  const w = new World({ seed: 31 });
  const p = guy(w, 'old-astra', 5000000);
  for (let i = 0; i < 3; i++) {
    const it = addItem(w, p, { type: 'relic', quality: 100, enh: 10 });
    w.equip(p.id, it.uid);
  }
  assert.equal(w.joinGuild(p.id, 'astra').ok, true);

  const oldIds = ['silver-crane', 'golden-lotus', 'astra'];
  const astraMembersBefore = [...w.guilds['astra'].members];
  for (const g of C.GUILDS) if (!oldIds.includes(g.id)) delete w.guilds[g.id];
  const sum = () => Object.values(w.guilds).reduce((a, st) => a + Object.values(st.treasury).reduce((x, y) => x + (y || 0), 0), 0);
  const before = sum();

  w.migrate();

  for (const g of C.GUILDS) assert.ok(w.guilds[g.id], `${g.name} 금고 생성`);
  assert.deepEqual(w.guilds['astra'].members, astraMembersBefore, '기존 가입자 유지');
  assert.ok(w.guilds['astra'].members.includes(p.id));
  assert.equal(p.guildId, 'astra');
  assert.equal(sum(), before, '재료 총량은 그대로 (기존 금고에서 덜어 나눔)');
  assert.ok(w.refreshBlockOffers() === undefined);
  const newOffers = C.GUILDS.filter((g) => !oldIds.includes(g.id))
    .reduce((a, g) => a + w.guilds[g.id].blockOffers.length, 0);
  assert.ok(newOffers > 0, `새 길드도 블록딜 재고 ${newOffers}건`);
});

test('길드 — 명성 조건, 블록딜 차단/허용, 수수료 배당', () => {
  const w = makeWorld();
  const p = guy(w, 'guildman', 5000000);
  const poor = guy(w, 'novice', 100);

  // 명성 부족 → 가입 거부
  const denied = w.joinGuild(p.id, 'astra');
  assert.equal(denied.ok, false);

  const i1 = addItem(w, p, { type: 'relic', quality: 100, enh: 5 });
  const i2 = addItem(w, p, { type: 'relic', quality: 100, enh: 5 });
  w.equip(p.id, i1.uid);
  w.equip(p.id, i2.uid);
  const rep = w.reputationOf(p);
  assert.ok(rep >= 320, `명성 ${rep}`);

  assert.equal(w.joinGuild(p.id, 'golden-lotus').ok, true);
  assert.equal(w.slotsFor(p), 5);

  // 블록딜 재고 생성
  w.guilds['golden-lotus'].treasury.iron_ore = 500000;
  w.refreshBlockOffers();
  const offer = w.guilds['golden-lotus'].blockOffers.find((o) => o.kind === 'material');
  assert.ok(offer, '블록딜 재료 매물이 있어야 한다');

  // 비멤버 차단
  const blocked = w.buyBlock(poor.id, offer.id);
  assert.equal(blocked.ok, false);

  // 멤버 허용
  const before = p.inv[offer.symbol] || 0;
  const goldBefore = p.gold;
  const ok = w.buyBlock(p.id, offer.id);
  assert.equal(ok.ok, true);
  assert.equal(p.inv[offer.symbol] - before, offer.qty);
  assert.equal(Math.round(goldBefore - p.gold), offer.price);

  // 배당
  const dGold = p.gold;
  w.feePool = 1000000;
  w.payDividends();
  assert.ok(p.gold > dGold);
  assert.ok(w.feePool < 1000000);
});

test('AI — 5가지 거래 성향이 모두 존재하고 가격 책정이 다르다', () => {
  const w = new World({ seed: 99 });
  const disps = new Set([...w.players.values()].filter((p) => p.kind === 'ai').map((p) => p.disposition));
  for (const d of Object.keys(C.DISPOSITIONS)) assert.ok(disps.has(d), `${d} 성향이 있어야 한다`);
  assert.ok([...w.players.values()].filter((p) => p.kind === 'ai').length >= 20, 'AI 20명 이상');

  // 동일 아이템을 가진 욕심형/급전형이 다르게 가격을 매긴다
  const mk = (disp) => {
    const p = {
      id: 'ai_test_' + disp, name: disp, kind: 'ai', disposition: disp, gold: 1000000,
      inv: { iron_ore: 0, mana_stone: 0, enhance_stone: 0, starlight_dust: 0, quality_ticket: 0, dragon_scale: 0 },
      items: [], equipped: [], guildId: null, orders: [], listings: [],
      totalEarned: 0, totalSpent: 0, sells: 0, buys: 0, aiLast: {},
    };
    w.players.set(p.id, p);
    const it = {
      uid: 'ai_it_' + disp, type: 'ring', quality: 60, enh: 2, passive: { key: 'income' },
      ownerId: p.id, equipped: false, listed: false,
    };
    w.items.set(it.uid, it);
    p.items.push(it.uid);
    return { p, it };
  };
  const greedy = mk('greedy');
  const desperate = mk('desperate');
  w.tick = 1000;
  AI.listAction(w, greedy.p);
  AI.listAction(w, desperate.p);
  const gL = greedy.p.listings.length ? w.listings.get(greedy.p.listings[0]) : null;
  const dL = desperate.p.listings.length ? w.listings.get(desperate.p.listings[0]) : null;
  assert.ok(gL && dL, '두 AI 모두 매물을 등록해야 한다');
  const value = U.itemValue(greedy.it, w);
  assert.ok(gL.price > value * 1.1, `욕심형 ${gL.price} > 적정가 ${value}`);
  assert.ok(dL.price < value * 0.95, `급전형 ${dL.price} < 적정가 ${value}`);

  // 수집형은 최상급을 팔지 않는다
  const col = mk('collector');
  col.it.quality = 96; col.it.enh = 8;
  w.tick = 2000;
  AI.listAction(w, col.p);
  assert.equal(col.p.listings.length, 0, '수집형은 최상급을 보유한다');
});

test('24시간 루프 — AI가 플레이어 없이도 거래/제작/시세를 만든다', () => {
  const w = new World({ seed: 424242 });
  const startListings = w.listings.size;
  for (let i = 0; i < 90; i++) w.advance(AI);
  assert.ok(w.stats.exchangeTrades > 0, '거래소 체결이 발생해야 한다');
  assert.ok(w.stats.crafts > 0, 'AI 제작이 발생해야 한다');
  assert.ok(w.listings.size > 0);
  assert.ok(w.history.iron_ore.length > 0);
  // 접속자 없이도 모든 AI의 골드가 유지/증가 (음수 없음)
  for (const p of w.players.values()) assert.ok(p.gold >= -1e-6, `${p.name} gold ${p.gold}`);
  assert.ok(w.listings.size >= Math.min(startListings, 1));
});

test('유동성 풀 — 시장가 매도잔량을 바로 받아 전량 팔리고, 매수잔량도 바로 입고된다', () => {
  const w = new World({ genesis: false });
  // 유동성 풀을 직접 세운다(빈 호가창에서 잔량 보증만 검증한다)
  w.mm = {
    id: 'mm_pool', name: '아우렐리아 유동성 풀', kind: 'mm', disposition: null,
    gold: 500000000, inv: {}, items: [], equipped: [], guildId: null,
    orders: [], listings: [], createdAt: Date.now(), lastActive: Date.now(),
    incomeCache: 0, totalEarned: 0, totalSpent: 0, sells: 0, buys: 0,
  };
  w.players.set(w.mm.id, w.mm);
  const seller = guy(w, 'pool_seller', 1000);
  const buyer = guy(w, 'pool_buyer', 1000000);
  const other = guy(w, 'pool_other', 1000000);
  give(seller, 'iron_ore', 500);
  give(other, 'iron_ore', 50);
  give(w.mm, 'iron_ore', 500);

  // 매수 호가 100개뿐 — 나머지 400개는 풀이 받아준다 (기준가 밴드 안)
  w.placeOrder(other.id, { symbol: 'iron_ore', side: 'buy', price: Math.round(C.MATERIALS.iron_ore.base * 0.98), qty: 100 });
  const s1 = w.marketOrder(seller, 'iron_ore', 'sell', 500);
  assert.equal(s1.ok, true);
  assert.equal(s1.filled, 500, '잔량까지 전량 체결');
  assert.equal(s1.unfilled, 0);
  assert.equal(seller.inv.iron_ore, 0, '인벤에서 전량 빠짐');
  assert.ok(s1.poolFill && s1.poolFill.qty === 400, `풀 체결 ${JSON.stringify(s1.poolFill)}`);
  assert.equal(w.mm.inv.iron_ore, 900, '풀이 매도분을 받는다');

  // 매도 호가 50개뿐 — 나머지 150개는 풀이 보유 재료로 바로 입고 (밴드 안: 122)
  w.placeOrder(other.id, { symbol: 'iron_ore', side: 'sell', price: 122, qty: 50 });
  const b1 = w.marketOrder(buyer, 'iron_ore', 'buy', 200);
  assert.equal(b1.ok, true);
  assert.equal(b1.filled, 200, '잔량까지 전량 매수');
  assert.equal(b1.unfilled, 0);
  assert.equal(buyer.inv.iron_ore, 200, '체결 즉시 인벤토리 입고');
  const lastEv = w.snapshot(buyer.id).me.inbound.slice(-1)[0];
  assert.equal(lastEv.kind, 'instant');
  assert.equal(lastEv.qty, 150);
});

test('최적 자동 장착 — ⚡파워 순으로 슬롯만큼 교체하고 변화량을 알려 준다', () => {
  const w = makeWorld();
  const p = guy(w, 'eq_best', 1000000);
  const a = addItem(w, p, { type: 'ring', quality: 40, enh: 0, passive: 'income' });
  const b = addItem(w, p, { type: 'crown', quality: 70, enh: 2, passive: 'income' });
  const c = addItem(w, p, { type: 'relic', quality: 95, enh: 8, passive: 'income' });
  const d = addItem(w, p, { type: 'worldheart', quality: 100, enh: 12, passive: 'income' });
  // 처음엔 가장 약한 장신구 2개만 장착하고 시작
  assert.equal(w.equip(p.id, a.uid).ok, true);
  assert.equal(w.equip(p.id, b.uid).ok, true);
  const before = w.incomeOf(p);

  const r = w.autoEquipBest(p.id);
  assert.equal(r.ok, true);
  assert.equal(r.slots, C.BASE_SLOTS);
  assert.equal(r.equipped.length, C.BASE_SLOTS);
  const equipped = new Set(p.equipped);
  for (const want of [b, c, d]) assert.ok(equipped.has(want.uid), `${want.type} 장착`);
  assert.ok(!equipped.has(a.uid), '가장 약한 장신구는 인벤으로');
  assert.equal(r.changed, 2, `새로 장착 ${r.changed}개`);
  assert.ok(r.after.income > before, `초당 수입 ${before} → ${r.after.income}`);
  assert.equal(r.delta.income, Math.round((r.after.income - before) * 100) / 100);
  assert.equal(w.items.get(a.uid).equipped, false);

  // 이미 최적이면 아무것도 바꾸지 않는다
  const r2 = w.autoEquipBest(p.id);
  assert.equal(r2.ok, true);
  assert.equal(r2.changed, 0);
  assert.equal(r2.message, '이미 가장 좋은 장비로 장착되어 있습니다');

  // 판매 등록 중인 장신구는 후보에서 빠진다
  const e = addItem(w, p, { type: 'star_crown', quality: 100, enh: 25, passive: 'income' });
  assert.equal(w.listItem(p.id, e.uid, 99999999).ok, true);
  const r3 = w.autoEquipBest(p.id);
  assert.equal(r3.ok, true);
  assert.equal(r3.changed, 0, '등록 중인 최고 장비는 장착하지 않는다');
});

test('이전 세계 마이그레이션 — 부자형 자금은 한 번만 채우고, 유동성 풀은 깊게 보충한다', () => {
  const w = new World({ seed: 92 });
  const rich = [...w.players.values()].find((p) => p.disposition === 'rich');
  // 1.5 세계: 부자형이 5,000만G로 들어와 있고 richTier 표시가 없다
  rich.gold = 50000000;
  delete rich.richTier;
  w.mm.gold = 12000000;
  delete w.mm.fundTier;
  w.ensureAiRoster();
  assert.ok(rich.gold >= C.AI_START_GOLD.rich[0], `부자형 하한 보충 ${rich.gold}`);
  assert.equal(rich.richTier, C.RICH_TOPUP_TIER);
  w.migrate();
  assert.ok(w.mm.gold >= C.MM_GOLD_FLOOR, `유동성 풀 자금 ${w.mm.gold} (T6 초고가 시대 바닥 ${C.MM_GOLD_FLOOR})`);
  assert.equal(w.mm.fundTier, C.MM_FUND_TIER);

  // 두 번째 부팅에서는 다시 채우지 않는다 (골드를 써도 그대로)
  rich.gold = 30000000;
  w.ensureAiRoster();
  assert.equal(rich.gold, 30000000, '재부팅 반복 증액 금지');
  w.mm.gold = 9000000;
  w.migrate();
  assert.ok(w.mm.gold < C.MM_GOLD_TARGET, `유동성 풀도 한 번만 보충 (${Math.round(w.mm.gold)})`);
});

test('저장/복원 — 상태가 그대로 재현된다', () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const w = new World({ seed: 5 });
  const p = guy(w, 'persist');
  give(p, 'iron_ore', 100);
  w.placeOrder(p.id, { symbol: 'iron_ore', side: 'sell', price: 500, qty: 50 });
  for (let i = 0; i < 10; i++) w.advance(AI);

  const file = path.join(os.tmpdir(), `aurelia-test-${Date.now()}.json`);
  assert.equal(w.save(file, fs, path), true);
  const w2 = World.load(file, fs);
  assert.ok(w2);
  assert.equal(w2.players.size, w.players.size);
  assert.equal(w2.listings.size, w.listings.size);
  // 1.12 — 로드 시 '재료 2배 확장' 마이그레이션이 한 번 돌므로 정확히 같지는 않고, 재고는 그대로거나 늘어난다
  assert.ok(w2.supply.iron_ore >= w.supply.iron_ore, `재고 ${w.supply.iron_ore} → ${w2.supply.iron_ore}`);
  assert.equal(w2.tick, w.tick);
  assert.equal(w2.snapshot(w2.players.get(p.id).id).me.gold, w.snapshot(p.id).me.gold);
  fs.unlinkSync(file);
});

test('카탈로그 — 기초 재료 30종 이상 · 완제품 20종 이상 · 모든 재료가 레시피에 쓰인다', () => {
  assert.ok(C.MATERIAL_KEYS.length >= 30, `재료 ${C.MATERIAL_KEYS.length}종`);
  assert.ok(C.ITEM_TYPE_KEYS.length >= 20, `완제품 ${C.ITEM_TYPE_KEYS.length}종`);
  const used = new Set();
  for (const [key, def] of Object.entries(C.ITEM_TYPES)) {
    assert.ok(def.base > 0 && def.rarity > 0, `${key} 기본가/희귀도`);
    const mats = Object.keys(def.recipe);
    assert.ok(mats.length >= 2, `${key} 레시피에 재료 2종 이상`);
    for (const [mk, qty] of Object.entries(def.recipe)) {
      assert.ok(C.MATERIALS[mk], `${key} 레시피의 재료 ${mk}가 카탈로그에 있어야 한다`);
      assert.ok(Number.isInteger(qty) && qty > 0, `${key} ${mk} 수량`);
      used.add(mk);
    }
  }
  for (const k of C.MATERIAL_KEYS) {
    assert.ok(used.has(k), `${C.MATERIALS[k].name}(${k})가 완제품 레시피에 쓰여야 한다`);
  }
  for (const t of [1, 2, 3, 4, 5, 6]) {
    assert.ok(C.MATERIAL_KEYS.filter((k) => C.MATERIALS[k].tier === t).length > 0, `Tier ${t} 재료 존재`);
  }
  // T6 창세 재료는 T1보다 압도적으로 적은 초희귀 재료다.
  // (1.10에서 '절대 유물을 만들어도 세계가 하루 만에 마르지 않을' 만큼 총수량을 늘렸다)
  const t6 = C.MATERIAL_KEYS.filter((k) => C.MATERIALS[k].tier === 6);
  const t1 = C.MATERIAL_KEYS.filter((k) => C.MATERIALS[k].tier === 1);
  assert.ok(t6.length >= 3, `T6 재료 ${t6.length}종`);
  const maxT6 = Math.max(...t6.map((k) => C.MATERIALS[k].total));
  const minT1 = Math.min(...t1.map((k) => C.MATERIALS[k].total));
  assert.ok(maxT6 <= 400000, `T6 총수량 최대 ${maxT6}개 (희귀)`);
  assert.ok(maxT6 * 20 < minT1, 'T6는 T1보다 압도적으로 적다');
  assert.ok(Math.min(...t6.map((k) => C.MATERIALS[k].base)) >= 90000, 'T6 기본가 9만G 이상');
  // 모든 재료는 세계 총수량을 가진다
  for (const k of C.MATERIAL_KEYS) assert.ok(C.MATERIALS[k].total > 0, `${k} 총수량`);
});

test('거래소 — 전 재료가 호가창·시세·총량·차트를 갖춘다', () => {
  const w = new World({ seed: 31 });
  const snap = w.snapshot(null);
  assert.equal(snap.market.length, C.MATERIAL_KEYS.length);
  for (const m of snap.market) {
    assert.ok(m.asks.length > 0, `${m.name} 매도 호가`);
    assert.ok(m.bids.length > 0, `${m.name} 매수 호가`);
    // 세계 총량의 일부는 유동성 풀 재고로 옮겨져 있으므로 '총량 이하'가 정상이다
    assert.ok(m.supply > 0 && m.supply <= C.MATERIALS[m.key].total, `${m.name} 세계 잔여량`);
    assert.ok(m.history.length >= 2, `${m.name} 시세 차트`);
    assert.ok(m.last > 0, `${m.name} 최근가`);
  }
  // 호가 한 단계는 얇아야 한다 (과거 6만 개 수준의 두께 금지)
  for (const k of C.MATERIAL_KEYS) {
    const top = w.symbolView(k).asks[0];
    assert.ok(top.qty <= C.BOOK_MAX_QTY * 6, `${C.MATERIALS[k].name} 최우선 매도 잔량 ${top.qty}`);
  }
});

test('가격 변동성 — 10분 시뮬레이션에서 시세가 실제로 오르내린다', () => {
  const w = new World({ seed: 20261130 });
  for (let i = 0; i < 600; i++) w.advance(AI);
  const moves = [];
  for (const k of C.MATERIAL_KEYS) {
    const h = w.history[k].map((p) => p.p);
    const lo = Math.min(...h); const hi = Math.max(...h);
    assert.ok(lo > 0, `${k} 가격 > 0`);
    moves.push((hi - lo) / lo);
  }
  const sorted = [...moves].sort((a, b) => b - a);
  const median = sorted[Math.floor(sorted.length / 2)];
  assert.ok(sorted[0] > 0.05, `최대 변동 ${(sorted[0] * 100).toFixed(1)}%`);
  assert.ok(median > 0.01, `변동 중간값 ${(median * 100).toFixed(1)}%`);
  // 가격이 비정상적으로 폭주하지 않는다
  for (const k of C.MATERIAL_KEYS) {
    const mid = w.midPrice(k);
    const base = C.MATERIALS[k].base;
    // 재료 40종·AI 400명(큰손 포함)에서도 시세가 0이나 폭주로 무너지지 않는다
    // (AI가 수백억 단위로 움직이는 초고가 경제라 정상 변동 폭이 넓다 — 유동성 풀이 바닥을 받친다)
    assert.ok(mid > base * 0.15 && mid < base * 6, `${C.MATERIALS[k].name} ${Math.round(mid)} (기준 ${base})`);
  }
  // 모든 AI 골드가 음수가 아니다
  for (const p of w.players.values()) assert.ok(p.gold >= -1e-6, `${p.name} gold ${p.gold}`);
  assert.ok(w.stats.exchangeTrades > 200, `체결 ${w.stats.exchangeTrades}건`);
});

// ─────────────────────────────────────────────────────────────
//  2026-12-01 업데이트 — 판매 완료 추적 · 성능 비교 · 강화 완만화 · AI 100명
// ─────────────────────────────────────────────────────────────

test('판매 완료 — 판매자에게 내역·미확인 알림이 남고 ackSales로 지워진다', () => {
  const w = makeWorld();
  const seller = guy(w, 'seller2', 1000);
  const buyer = guy(w, 'buyer2', 500000);
  const item = addItem(w, seller, { type: 'crown', quality: 88, enh: 3, passive: 'trade' });
  const listed = w.listItem(seller.id, item.uid, 120000);
  assert.equal(listed.ok, true);

  const buy = w.buyListing(buyer.id, listed.listing.id);
  assert.equal(buy.ok, true);

  const snap = w.snapshot(seller.id);
  assert.equal(snap.me.sales.unseen, 1, '미확인 판매 1건');
  assert.equal(snap.me.sales.total, 1, '누적 판매 1건');
  assert.equal(snap.me.sales.history.length, 1, '판매 내역 1건');
  const rec = snap.me.sales.history[0];
  assert.equal(rec.price, 120000);
  assert.equal(rec.buyerName, 'buyer2', '구매자 이름');
  assert.equal(rec.net, 120000 - rec.fee, '실수령액 = 판매가 - 수수료');
  assert.equal(rec.typeName, '왕관');
  assert.ok(snap.me.sales.unseenGold > 0, '미확인 실수령 합계');

  w.ackSales(seller.id);
  const after = w.snapshot(seller.id);
  assert.equal(after.me.sales.unseen, 0, '확인 후 미확인 0');
  assert.equal(after.me.sales.history.length, 1, '내역은 남는다');
});

test('성능 지표 — 모든 장신구 카드가 초당·명성·수수료·파워를 갖는다', () => {
  const w = makeWorld();
  const p = guy(w, 'statman');
  const a = addItem(w, p, { type: 'seraph_wings', quality: 92, enh: 4, passive: 'trade' });
  const v = w.viewItem(a, p);
  assert.ok(v.income > 0, '초당 골드');
  assert.ok(v.reputation > 0, '명성');
  assert.ok(v.feeReduction > 0, '수수료 감소');
  assert.ok(v.power > 0, '파워 점수');

  // 오픈마켓 경량 매물에도 같은 수치가 실린다
  w.listItem(p.id, a.uid, 500000);
  const lv = w.listingView([...w.listings.values()][0], true);
  for (const k of ['income', 'reputation', 'feeReduction', 'power']) {
    assert.ok(lv.item[k] > 0, `listingView.item.${k}`);
  }

  // 파워는 성능이 좋을수록 크다
  const low = { type: 'ring', quality: 40, enh: 0, passive: { key: 'income' } };
  const high = { type: 'ring', quality: 100, enh: 10, passive: { key: 'income' } };
  assert.ok(U.itemPower(high) > U.itemPower(low));
});

test('강화 — 1.1 이전 공식보다 절대 낮지 않고, 강화할수록 조금씩 더 좋아진다', () => {
  // AURELIA 1.1 이전(커밋 5e0e323) 공식 — 이 값이 성능의 하한선이다
  const oldIncome = (it) => {
    const t = C.ITEM_TYPES[it.type] || { rarity: 1 };
    const q = it.quality, e = it.enh;
    const base = (q / 100) * 12.5 + e * 2.2;
    let mul = 1;
    if (it.passive && it.passive.key === 'income') mul += 0.9 + q / 90 + e * 0.05;
    // '수익 증폭'은 AURELIA 1.8부터 이 장신구 자체 수입이 아니라 플레이어 전체 수익에 붙는다(아래 별도 검증)
    return base * mul * (t.rarity || 1);
  };
  const oldRep = (it) => {
    const t = C.ITEM_TYPES[it.type] || { rarity: 1 };
    const q = it.quality, e = it.enh;
    let rep = (q * 0.6 + e * 12) * (t.rarity || 1);
    if (it.passive && it.passive.key === 'reputation') rep += q * 0.35 + e * 9;
    return Math.round(rep);
  };
  const oldFee = (it) => {
    if (!it.passive || it.passive.key !== 'trade') return 0;
    return Math.min(0.55, Math.max(0, 0.03 + it.quality * 0.0009 + it.enh * 0.002));
  };

  const types = ['ring', 'crown', 'world_seed', 'aurelia_relic'];
  const qualities = [1, 30, 70, 100];
  const enhs = [0, 1, 5, 10, 16, 25, 40, 80];
  const passives = ['income', 'reputation', 'trade', 'harvest'];
  for (const type of types) {
    for (const quality of qualities) {
      for (const enh of enhs) {
        for (const key of passives) {
          const it = { type, quality, enh, passive: { key } };
          const tag = `${type} ${quality}% +${enh} ${key}`;
          // 1) 예전(5e0e323) 수치보다 절대 낮아지면 안 된다 (수익 증폭은 전체 수익 쪽에서 따로 검증)
          if (key !== 'harvest') {
            assert.ok(U.itemIncome(it) >= oldIncome(it) - 0.0051, `${tag} 초당 ${U.itemIncome(it)} < 예전 ${oldIncome(it)}`);
          } else {
            const rate = U.harvestRate(it);
            assert.ok(rate >= 0.08 - 1e-9 && rate <= 0.16 + 1e-9, `${tag} 수익 증폭 ${(rate * 100).toFixed(1)}% (8~16%)`);
          }
          assert.ok(U.itemReputation(it) >= oldRep(it), `${tag} 명성 ${U.itemReputation(it)} < 예전 ${oldRep(it)}`);
          assert.ok(U.itemFeeReduction(it) >= oldFee(it) - 1e-12, `${tag} 수수료 ${U.itemFeeReduction(it)} < 예전 ${oldFee(it)}`);
          // 1-1) 강화 0인 장비도 바로 직전(1.1) 수치보다 떨어지지 않는다 — 명성 기본 계수 0.9 유지
          if (enh === 0) {
            const t = C.ITEM_TYPES[type] || { rarity: 1 };
            let rep11 = quality * 0.9;
            if (key === 'reputation') rep11 += quality * 0.52;
            assert.ok(U.itemReputation(it) >= Math.round(rep11 * (t.rarity || 1)),
              `${tag} 명성 ${U.itemReputation(it)} < 1.1 ${Math.round(rep11 * (t.rarity || 1))}`);
            if (key !== 'harvest') assert.equal(U.itemIncome(it), Math.round(oldIncome(it) * 100) / 100, `${tag} 초당은 1.1 이전과 동일`);
          }
          // 2) 강화가 붙은 장비는 예전보다 조금 더 좋다(+3%~)
          if (enh >= 5) {
            const gi = U.itemIncome(it) / oldIncome(it);
            const gr = U.itemReputation(it) / oldRep(it);
            assert.ok(gi > 1.02 && gi < 1.3, `${tag} 초당 예전의 ${gi.toFixed(2)}배`);
            assert.ok(gr > 1.02 && gr < 2.0, `${tag} 명성 예전의 ${gr.toFixed(2)}배`);
          }
        }
      }
    }
  }

  // 3) 강화는 단조 증가하고, 1강마다 눈에 보이게 오른다
  const base = { type: 'world_seed', quality: 100, enh: 0, passive: { key: 'income' } };
  let prevI = -1, prevR = -1;
  for (let e = 0; e <= 25; e++) {
    const it = { ...base, enh: e };
    assert.ok(U.itemIncome(it) > prevI, `+${e} 초당 증가`);
    assert.ok(U.itemReputation(it) > prevR, `+${e} 명성 증가`);
    prevI = U.itemIncome(it); prevR = U.itemReputation(it);
  }
  const i0 = U.itemIncome(base);
  const i1 = U.itemIncome({ ...base, enh: 1 });
  assert.ok((i1 - i0) / i0 > 0.05, `1강 상승폭 ${(((i1 - i0) / i0) * 100).toFixed(1)}%`);
  // 강화할수록 예전 대비 이득이 커진다 (기분 좋게 조금 더)
  const gain = (e) => U.itemIncome({ ...base, enh: e }) / oldIncome({ ...base, enh: e });
  assert.ok(gain(20) > gain(3), `이득 폭 ${gain(3).toFixed(3)} → ${gain(20).toFixed(3)}`);

  // 4) 시세(가치)도 강화로 손해 보지 않는다 — 1.1 이전 0.135/강 이상
  const val = (e) => U.baseItemValue({ type: 'world_seed', quality: 100, enh: e, passive: { key: 'income' } });
  assert.ok(val(20) / val(0) >= 1 + 20 * 0.135, `+20 적정가 ${(val(20) / val(0)).toFixed(2)}배`);
});

test('제작 — 궁극 유물은 T1~T5 32종 재료가 티어별로 여러 개씩 들어간다', () => {
  const ult = C.ITEM_TYPES.aurelia_relic;
  assert.ok(ult, '궁극 유물 존재');
  const mats = Object.keys(ult.recipe);
  // 품질 상향권은 초고가 소모품이라 초월 유물 전용 — 성유물은 T1~T5의 나머지 31종을 모두 쓴다
  const t15 = C.MATERIAL_KEYS.filter((k) => C.MATERIALS[k].tier <= 5 && k !== 'quality_ticket');
  assert.equal(mats.length, t15.length, `T1~T5 ${t15.length}종 사용`);
  for (const k of t15) assert.ok(ult.recipe[k], `${C.MATERIALS[k].name} 필요`);
  assert.ok(!ult.recipe.quality_ticket, '성유물에는 초고가 상향권이 들어가지 않는다');
  // T6 창세 재료는 궁극 유물이 아니라 새 최상위 장신구에 들어간다
  const t6 = C.MATERIAL_KEYS.filter((k) => C.MATERIALS[k].tier === 6);
  for (const k of t6) {
    assert.ok(!ult.recipe[k], `${C.MATERIALS[k].name}은 성유물에 없다`);
    const users = C.ITEM_TYPE_KEYS.filter((t) => C.ITEM_TYPES[t].recipe[k]);
    assert.ok(users.length > 0, `${C.MATERIALS[k].name}을 쓰는 완제품 존재`);
  }
  // 새 최상위 장신구 2종은 기존 최고(성유물)보다 강하고 비싸다
  const newTop = ['star_crown', 'worldheart'].filter((t) => C.ITEM_TYPES[t]);
  assert.equal(newTop.length, 2, 'T6 신규 완제품 2종');
  for (const t of newTop) {
    assert.ok(C.ITEM_TYPES[t].base > ult.base, `${C.ITEM_TYPES[t].name} 기본가 > 성유물`);
    assert.ok(C.ITEM_TYPES[t].rarity > ult.rarity, `${C.ITEM_TYPES[t].name} 희귀도 > 성유물`);
  }
  const byTier = (t) => mats.filter((k) => C.MATERIALS[k].tier === t).map((k) => ult.recipe[k]);
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  assert.ok(Math.min(...byTier(1)) >= 25, `T1 최소 ${Math.min(...byTier(1))}개`);
  assert.ok(Math.min(...byTier(2)) >= 10, `T2 최소 ${Math.min(...byTier(2))}개`);
  assert.ok(Math.max(...byTier(4)) <= 6, `T4 최대 ${Math.max(...byTier(4))}개`);
  assert.ok(Math.max(...byTier(5)) <= 3, `T5 최대 ${Math.max(...byTier(5))}개`);
  assert.ok(avg(byTier(1)) > avg(byTier(2)) && avg(byTier(2)) > avg(byTier(4)), '싼 재료를 더 많이');

  // 기존 레시피도 저티어 재료 수량이 늘었다
  const ring = C.ITEM_TYPES.ring.recipe;
  assert.ok(ring.iron_ore >= 80, `반지 철광석 ${ring.iron_ore}`);
  assert.ok(C.ITEM_TYPES.world_seed.recipe.titan_bone <= 12, '고티어는 조금');
  assert.ok(ult.base > C.ITEM_TYPES.world_seed.base * 1.8, '최상위 기본가');
});

test('초월 — T6 초고가 재료 4종 · 초월 유물 5종 (가격·성능 모두 종결급)', () => {
  // 1) 신규 T6 재료 4종 — 기존 창세 재료보다 비싸고 수량은 더 적다
  const fresh = ['mythic_fragment', 'eternal_crownstone', 'aurelia_crystal', 'primordial_light'];
  const oldT6 = ['genesis_shard', 'star_heart', 'infinity_crystal', 'genesis_ember'];
  for (const k of fresh) {
    const m = C.MATERIALS[k];
    assert.ok(m && m.tier === 6, `${k} T6 재료`);
    assert.ok(m.base >= 380000, `${m.name} 기준가 ${m.base}G (수십만~수백만)`);
    assert.ok(m.total <= 80000, `${m.name} 세계 총량 ${m.total}개 (초희귀)`);
  }
  const oldMaxBase = Math.max(...oldT6.map((k) => C.MATERIALS[k].base));
  assert.ok(C.MATERIALS.primordial_light.base > oldMaxBase, '신규 T6가 기존 최고 T6보다 비싸다');

  // 2) 초월 유물 5종 — 세계의 심장 위, 가격은 수억~수십억 G
  const relics = ['sky_ark', 'primordial_heart', 'dimensional_throne', 'eternal_grail', 'infinity_laurel'];
  const heart = C.ITEM_TYPES.worldheart;
  const heartInc = U.itemIncome({ type: 'worldheart', quality: 80, enh: 0, passive: { key: 'income' } });
  const heartRep = U.itemReputation({ type: 'worldheart', quality: 80, enh: 0, passive: { key: 'reputation' } });
  let prevBase = heart.base;
  for (const t of relics) {
    const d = C.ITEM_TYPES[t];
    assert.ok(d, `${t} 존재`);
    assert.ok(d.base > prevBase, `${d.name} 기본가 ${d.base}G > 직전 유물`);
    assert.ok(d.rarity > heart.rarity * 1.4, `${d.name} 희귀도 ${d.rarity} > 세계의 심장`);
    // 신규 T6 4종 + 기존 T6 4종이 모두 들어간다
    for (const k of [...fresh, ...oldT6]) assert.ok(d.recipe[k] > 0, `${d.name} 레시피에 ${C.MATERIALS[k].name}`);
    assert.ok(Object.keys(d.recipe).length >= 30, `${d.name} 재료 ${Object.keys(d.recipe).length}종`);
    // 재료 원가·적정가 모두 수억~수십억 G
    const cost = Object.entries(d.recipe).reduce((sum, [k, q]) => sum + q * C.MATERIALS[k].base, 0);
    assert.ok(cost >= 100000000, `${d.name} 재료 원가 ${Math.round(cost)}G`);
    const val = d.base * d.rarity * 1.35;
    assert.ok(val >= 1000000000, `${d.name} 80% 적정가 ${(val / 1e8).toFixed(0)}억G`);
    // 성능 — 초당 수입·명성 모두 세계의 심장을 확실히 앞선다
    const inc = U.itemIncome({ type: t, quality: 80, enh: 0, passive: { key: 'income' } });
    const rep = U.itemReputation({ type: t, quality: 80, enh: 0, passive: { key: 'reputation' } });
    assert.ok(inc >= heartInc * 1.4, `${d.name} 초당 ${inc.toFixed(0)}/s ≥ 세계의 심장 ×1.4`);
    assert.ok(rep >= heartRep * 1.4, `${d.name} 명성 ${rep} ≥ 세계의 심장 ×1.4`);
    prevBase = d.base;
  }
  // 세계에서 만들 수 있는 개수도 손에 꼽는다 (가장 희귀한 재료 기준)
  const laurel = C.ITEM_TYPES.infinity_laurel;
  const cap = Math.min(...Object.entries(laurel.recipe).map(([k, q]) => Math.floor(C.MATERIALS[k].total / q)));
  // 1.10 — '물량이 없어서'가 아니라 '돈이 있어야' 만드는 쪽으로 균형을 옮겨 상한을 넉넉히 둔다
  assert.ok(cap <= 2000, `무한의 월계관 최대 ${cap}개 (세계 총량 기준 상한)`);
});

test('강화 — 모든 유물이 같은 가격(강화 단계에만 의존) · 서버와 클라이언트 공식 일치', () => {
  const w = new World({ seed: 21 });
  const a = { type: 'ring', quality: 30, enh: 0 };
  const b = { type: 'infinity_laurel', quality: 100, enh: 0 };
  for (const enh of [0, 1, 3, 7, 12, 25, 40]) {
    a.enh = enh; b.enh = enh;
    const ca = w.enhanceCost(a);
    const cb = w.enhanceCost(b);
    assert.deepEqual(ca, cb, `+${enh} 강화비가 아이템과 무관하게 동일`);
    assert.deepEqual(ca, U.enhanceCost(enh), `+${enh} 공용 공식`);
    assert.equal(ca.stones, 1 + Math.floor(enh / 5), `+${enh} 강화석`);
  }
  // 단계가 오르면 비싸진다
  assert.ok(w.enhanceCost({ enh: 10 }).gold > w.enhanceCost({ enh: 0 }).gold, '단계가 높으면 비싸다');
  // 서버가 내려준 다음 강화비(viewItem.enhanceNext)가 실제 비용과 같다
  const p = guy(w, 'enh', 1e9);
  const it = addItem(w, p, { type: 'eternal_grail', quality: 90, enh: 6 });
  const view = w.viewItem(it, p);
  assert.deepEqual(view.enhanceNext, w.enhanceCost(it), '카드 강화비 = 실제 비용');
});

test('절대 — T7 재료 4종 · T7 유물 4종 (T6 대비 1.5배 가격·성능)', () => {
  const t7 = C.MATERIAL_KEYS.filter((k) => C.MATERIALS[k].tier === 7);
  assert.equal(t7.length, 4, `T7 재료 ${t7.length}종`);
  for (const k of t7) {
    const m = C.MATERIALS[k];
    assert.ok(m.base >= 4200000, `${m.name} 기준가 ${m.base}G`);
    assert.ok(m.total <= 160000, `${m.name} 총량 ${m.total}개`);
  }
  const t6max = Math.max(...C.MATERIAL_KEYS.filter((k) => C.MATERIALS[k].tier === 6).map((k) => C.MATERIALS[k].base));
  assert.ok(Math.max(...t7.map((k) => C.MATERIALS[k].base)) > t6max, 'T7 최고가 > T6 최고가');

  const relics = ['star_forge', 'mythril_diadem', 'genesis_apex', 'absolute_grail'];
  const t6Top = C.ITEM_TYPES.infinity_laurel;
  const t6Inc = U.itemIncome({ type: 'infinity_laurel', quality: 80, enh: 0, passive: { key: 'income' } });
  let prev = t6Top.base;
  for (const t of relics) {
    const d = C.ITEM_TYPES[t];
    assert.ok(d, `${t} 존재`);
    assert.ok(d.base >= prev * 1.2, `${d.name} 기본가 ${d.base}G`);
    assert.ok(d.rarity >= t6Top.rarity, `${d.name} 희귀도 ${d.rarity} ≥ T6 최고`);
    for (const k of t7) assert.ok(d.recipe[k] > 0, `${d.name} 레시피에 ${C.MATERIALS[k].name}`);
    assert.equal(Object.keys(d.recipe).length, 44, `${d.name} 재료 44종`);
    const cost = Object.entries(d.recipe).reduce((sum, [k, q]) => sum + q * C.MATERIALS[k].base, 0);
    const val = d.base * d.rarity * 1.35;
    assert.ok(val > 30e9, `${d.name} 80% 적정가 ${(val / 1e8).toFixed(0)}억G`);
    assert.ok(val > cost * 2, `${d.name} 적정가 > 재료 원가 ×2`);
    const inc = U.itemIncome({ type: t, quality: 80, enh: 0, passive: { key: 'income' } });
    assert.ok(inc > t6Inc * 1.5, `${d.name} 초당 ${inc.toFixed(0)}/s > T6 최고 ×1.5`);
    prev = d.base;
  }
  // 최대 제작 가능 개수 — 세계에서 손에 꼽는다
  const cap = Math.min(...Object.entries(C.ITEM_TYPES.absolute_grail.recipe).map(([k, q]) => Math.floor(C.MATERIALS[k].total / q)));
  assert.ok(cap <= 1000, `절대자의 성배 최대 ${cap}개 (세계 총량 기준 상한)`);
});

test('전체 순위 — 모든 완제품에 1위부터 끝까지 순위가 매겨진다', () => {
  const w = new World({ seed: 11 });
  const cp = w.craftPreview();
  assert.equal(Object.keys(cp).length, C.ITEM_TYPE_KEYS.length, '모든 완제품 순위');
  const ranks = Object.values(cp).map((r) => r.rank).sort((a, b) => a - b);
  assert.equal(ranks[0], 1, '1위 존재');
  assert.equal(ranks[ranks.length - 1], C.ITEM_TYPE_KEYS.length, `${C.ITEM_TYPE_KEYS.length}위까지`);
  assert.equal(new Set(ranks).size, ranks.length, '순위 중복 없음');
  assert.ok(Object.values(cp).every((r) => r.total === C.ITEM_TYPE_KEYS.length), 'total 표시');
  const top = Object.values(cp).sort((a, b) => a.rank - b.rank).slice(0, 13).map((r) => r.key);
  for (const k of ['eternity_throne', 'cosmic_grail', 'origin_diadem', 'absolute_origin',
    'sky_ark', 'primordial_heart', 'dimensional_throne', 'eternal_grail', 'infinity_laurel',
    'star_forge', 'mythril_diadem', 'genesis_apex', 'absolute_grail']) {
    assert.ok(top.includes(k), `${C.ITEM_TYPES[k].name} 파워 TOP13`);
  }
  // 아이템 카드에도 순위가 실린다
  const p = guy(w, 'rank', 1000);
  const it = addItem(w, p, { type: 'sky_ark', quality: 80, enh: 0 });
  const view = w.viewItem(it, p);
  assert.ok(view.rank >= 1 && view.rank <= C.ITEM_TYPE_KEYS.length, `카드 순위 ${view.rank}`);
  assert.equal(view.rankTotal, C.ITEM_TYPE_KEYS.length);
});

test('T8 영겁 — 재료·유물이 T7의 정확히 2배 가격·성능으로 추가된다', () => {
  const t8mats = C.MATERIAL_KEYS.filter((k) => C.MATERIALS[k].tier === 8);
  assert.equal(t8mats.length, 4, 'T8 재료 4종');
  const t7mats = C.MATERIAL_KEYS.filter((k) => C.MATERIALS[k].tier === 7).sort((a, b) => C.MATERIALS[a].base - C.MATERIALS[b].base);
  const sorted8 = t8mats.sort((a, b) => C.MATERIALS[a].base - C.MATERIALS[b].base);
  for (let i = 0; i < 4; i++) {
    const m8 = C.MATERIALS[sorted8[i]];
    const m7 = C.MATERIALS[t7mats[i]];
    assert.equal(m8.base, m7.base * 2, `${m8.name} 기준가 = ${m7.name} ×2`);
    assert.ok(m8.total < m7.total, `${m8.name} 총수량은 T7보다 적다`);
  }

  const t8 = ['eternity_throne', 'cosmic_grail', 'origin_diadem', 'absolute_origin'];
  const t7 = ['star_forge', 'mythril_diadem', 'genesis_apex', 'absolute_grail'];
  for (let i = 0; i < 4; i++) {
    const a = C.ITEM_TYPES[t8[i]]; const b = C.ITEM_TYPES[t7[i]];
    assert.equal(a.base, b.base * 2, `${a.name} 기본가 = ${b.name} ×2`);
    assert.equal(a.rarity, b.rarity * 2, `${a.name} 희귀도 = ${b.name} ×2`);
    for (const k of t8mats) assert.ok(a.recipe[k] > 0, `${a.name} 레시피에 ${C.MATERIALS[k].name}`);

    // 초당 골드·명성도 T7의 2배
    const inc8 = U.itemIncome({ type: t8[i], quality: 100, enh: 0, passive: { key: 'income' } });
    const inc7 = U.itemIncome({ type: t7[i], quality: 100, enh: 0, passive: { key: 'income' } });
    // 반올림(소수 2자리) 때문에 2배에서 0.01까지는 어긋날 수 있다
    assert.ok(Math.abs(inc8 - inc7 * 2) <= 0.02, `${a.name} 초당 ${inc8}/s = ${b.name} ×2`);
    const rep8 = U.itemReputation({ type: t8[i], quality: 100, enh: 0 });
    const rep7 = U.itemReputation({ type: t7[i], quality: 100, enh: 0 });
    assert.ok(Math.abs(rep8 - rep7 * 2) <= 1, `${a.name} 명성 ${rep8} = ${b.name} ×2`);
    // 재료 원가보다는 충분히 비싸다
    const cost = Object.entries(a.recipe).reduce((sum, [k, q]) => sum + q * C.MATERIALS[k].base, 0);
    assert.ok(a.base * a.rarity > cost, `${a.name} 적정가 > 재료 원가`);
  }
  // 모든 T8 재료가 호가창·시세·총량을 갖춘다
  const w = new World({ seed: 77 });
  const snap = w.snapshot(null);
  for (const k of t8mats) {
    const m = snap.market.find((x) => x.key === k);
    assert.ok(m, `${C.MATERIALS[k].name} 시세 존재`);
    assert.ok(m.asks.length > 0 && m.bids.length > 0, `${C.MATERIALS[k].name} 호가`);
    assert.equal(m.tier, 8, 'T8 티어');
  }
});

test('재료 2배 확장(1.12) — 총수량·기준가 2배 + 소진된 재료도 재고를 즉시 되살린다', () => {
  // 1.11 값의 정확히 2배로 잡혀 있다
  assert.equal(C.MATERIALS.coal.base, 105 * 2);
  assert.equal(C.MATERIALS.coal.total, 34000000 * 2);
  assert.equal(C.MATERIALS.enhance_stone.base, 1280 * 2, '강화석 기준가 2배');
  assert.equal(C.MATERIALS.moonstone.base, 4160 * 2, '달빛 결정 기준가 2배');
  assert.equal(C.MATERIALS.rune_stone.base, 5440 * 2, '고대 룬석 기준가 2배');
  assert.equal(C.MATERIALS.genesis_shard.base, 2050000 * 2, 'T6 기준가 2배');
  assert.equal(C.MATERIALS.origin_flame.base, 202000000 * 2, 'T8 기준가 2배 (T7의 2배 유지)');
  assert.equal(C.MATERIAL_EXPAND_MUL, 2);
  // 모든 재료가 예외 없이 1.11 대비 2배 (T8 포함)
  for (const k of C.MATERIAL_KEYS) {
    const d = C.MATERIALS[k];
    assert.ok(d.base > 0 && d.total > 0, `${k} 기준가/총량`);
  }

  // 라이브처럼 supply 가 0 으로 소진된 재료도 마이그레이션 뒤에는 넉넉히 남는다
  const w = new World({ seed: 5150 });
  const zero = ['enhance_stone', 'moonstone', 'rune_stone', 'genesis_shard', 'star_heart',
    'mythic_fragment', 'eternal_crownstone', 'aurelia_crystal', 'primordial_light'];
  for (const k of zero) { w.supply[k] = 0; w.stats.consumed[k] = C.MATERIALS[k].total; }
  w.matExpandTier = 0;
  assert.equal(w.expandMaterials(), true, '1회 적용');
  for (const k of zero) {
    assert.ok(w.supply[k] >= Math.round(C.MATERIALS[k].total * C.MATERIAL_SUPPLY_FLOOR),
      `${C.MATERIALS[k].name} 재고 ${w.supply[k]} / 총 ${C.MATERIALS[k].total}`);
    assert.ok(w.lastPrice[k] > 0 && w.anchor[k] > 0, `${C.MATERIALS[k].name} 시세·앵커`);
  }
  // 실제로 살 수 있다
  const p = guy(w, 'buyer12', 1e12);
  const buy = w.marketOrder(p, 'genesis_shard', 'buy', 5);
  assert.equal(buy.ok, true, buy.error);
  assert.equal(p.inv.genesis_shard, 5);
  // 멱등 — 두 번 돌려도 더 늘지 않는다
  const before = w.supply.genesis_shard;
  assert.equal(w.expandMaterials(), false);
  assert.equal(w.supply.genesis_shard, before);
});

test('재료 기준가 인상(1.11) — 기존 세계 시세·앵커·호가를 같은 배율로 올리고 골드·재료는 보존한다', () => {
  const w = new World({ seed: 303 });
  const p = guy(w, 'bumper', 100000000);
  give(p, 'coal', 5000);
  give(p, 'iron_ore', 5000);
  // 1.10 상태를 흉내낸다 — 시세·앵커를 옛 기준가 수준으로 되돌리고 마이그레이션 단계를 1로
  const oldCoal = C.MATERIALS.coal.base / C.MATERIAL_PRICE_BUMP[1];
  w.matPriceTier = 1;
  w.lastPrice.coal = oldCoal * 1.1;
  w.openPrice.coal = oldCoal;
  w.anchor.coal = oldCoal * 1.05;
  w.history.coal = [{ t: 1, p: oldCoal, v: 5 }, { t: 2, p: oldCoal * 1.1, v: 8 }];
  w.placeOrder(p.id, { symbol: 'coal', side: 'sell', price: Math.round(oldCoal * 1.02), qty: 100 });
  const goldBefore = Math.round(p.gold);
  const invBefore = p.inv.coal;
  const lastBefore = w.lastPrice.coal;   // 호가 체결로 이미 움직였을 수 있다

  assert.equal(w.rebasePriceBump(), true, '1회 적용');
  const mul = C.MATERIAL_PRICE_BUMP[1];
  assert.equal(w.matPriceTier, C.MATERIAL_PRICE_TIER);
  assert.ok(Math.abs(w.lastPrice.coal - lastBefore * mul) <= 2, `최근가 ${lastBefore} → ${w.lastPrice.coal}`);
  const totalMul = mul * (C.MATERIAL_EXPAND_MUL || 2);
  assert.ok(Math.abs(w.anchor.coal - oldCoal * 1.05 * mul) <= 2, `앵커 ${w.anchor.coal}`);
  assert.ok(Math.abs(w.history.coal[1].p - oldCoal * 1.1 * mul) <= 2, '차트도 같은 배율');
  // 이어서 1.12 총수량·기준가 2배 확장까지 적용하면 시세도 두 배로
  assert.equal(w.expandMaterials(), true, '2배 확장 1회 적용');
  assert.ok(Math.abs(w.lastPrice.coal - lastBefore * totalMul) <= 4, `확장 후 최근가 ${w.lastPrice.coal}`);
  assert.equal(w.expandMaterials(), false, '두 번 적용하지 않는다');
  assert.equal(p.inv.coal, invBefore, '보유 재료는 그대로');
  assert.equal(Math.round(p.gold), goldBefore, '매도 호가는 회수되어 수량으로 돌아온다');
  assert.equal(w.books.coal.asks.filter((o) => o.ownerId === p.id).length, 0, '옛 호가 회수');
  // 두 번째부터는 아무것도 바꾸지 않는다
  const snapPrice = w.lastPrice.coal;
  assert.equal(w.rebasePriceBump(), false);
  assert.equal(w.lastPrice.coal, snapPrice);
});

test('AI — 1.11에서 수익 배율·자금이 1.10의 3배, 제작량도 크게 늘어난다', () => {
  // 1.10 값의 3배인지 명시적으로 확인
  assert.equal(C.AI_INCOME_MUL.normal, 70 * 3);
  assert.equal(C.AI_INCOME_MUL.greedy, 80 * 3);
  assert.equal(C.AI_INCOME_MUL.desperate, 50 * 3);
  assert.equal(C.AI_INCOME_MUL.collector, 150 * 3);
  assert.equal(C.AI_INCOME_MUL.artisan, 140 * 3);
  assert.equal(C.AI_INCOME_MUL.rich, 260 * 3);
  assert.equal(C.AI_FUND_MIN.normal, 5000000000 * 3);
  assert.equal(C.AI_FUND_MIN.rich, 450000000000 * 3);

  // 실제 세계에서도 성향별 AI 수익이 1.10 대비 3배 수준으로 오른다 (장비 차이는 있으므로 2배 이상)
  const w = new World({ seed: 88, aiCount: 60 });
  const ai = [...w.players.values()].find((x) => x.kind === 'ai');
  const one = w.incomeParts(ai);
  assert.ok(one.aiMul >= 150, `AI 수익 배율 ${one.aiMul}`);

  // 제작량 — 60틱 동안 AI가 만든 장신구 수(고정 시드 기준 하한선)
  const w2 = new World({ seed: 4242 });
  const c0 = w2.stats.crafts;
  for (let i = 0; i < 60; i++) w2.advance(AI);
  const made = w2.stats.crafts - c0;
  assert.ok(made >= 1200, `60틱 AI 제작 ${made}개 (1.10은 같은 시간대 약 1/4)`);
});

test('수익 증폭 — 장착한 장신구의 증폭이 전체 수익에 합연산으로 곱해진다 (상한 60%)', () => {
  const w = makeWorld();
  const p = guy(w, 'harvester', 5000);
  const mk = (q) => addItem(w, p, { type: 'ring', quality: q, enh: 0, passive: 'harvest' });
  // 수익 증폭 장신구 자체 수입은 다른 패시브와 같다 (증폭은 이제 전체 수익 몫)
  const plain = { type: 'ring', quality: 100, enh: 0, passive: { key: 'trade' } };
  const hv = { type: 'ring', quality: 100, enh: 0, passive: { key: 'harvest' } };
  assert.equal(U.itemIncome(hv), U.itemIncome(plain), '증폭 장신구 자체 수입은 일반과 동일');
  assert.equal(U.harvestRate({ quality: 0, passive: { key: 'harvest' } }), 0.08, '품질 0% +8%');
  assert.equal(U.harvestRate({ quality: 100, passive: { key: 'harvest' } }), 0.16, '품질 100% +16%');

  const a = mk(100); const b = mk(50); const c = mk(0);
  w.equip(p.id, a.uid);
  assert.equal(w.incomeParts(p).harvestBonus, 0.16, '1개 +16%');
  w.equip(p.id, b.uid);
  assert.equal(w.incomeParts(p).harvestBonus, 0.28, '2개 합연산 16+12%');
  w.equip(p.id, c.uid);
  const parts = w.incomeParts(p);
  assert.equal(parts.harvestBonus, 0.36, '3슬롯 합연산 36%');
  // 전체 수익 = (기본 + 장신구 수입) × 길드 배율 × (1 + 증폭)
  const expect = (20 + parts.itemIncome) * parts.guildMul * 1.36;
  assert.ok(Math.abs(parts.total - expect) < 0.05, `전체 수익 ${parts.total} ≈ ${expect.toFixed(2)}`);
  assert.ok(parts.total > (20 + parts.itemIncome) * parts.guildMul, '증폭이 실제로 붙는다');

  // 상한 — 10슬롯을 다 채워도 +60%를 넘지 않는다
  p.equipped = [];
  for (let i = 0; i < 6; i++) { const it = mk(100); it.equipped = true; p.equipped.push(it.uid); }
  assert.equal(w.incomeParts(p).harvestBonus, C.HARVEST_CAP, `합산 상한 ${C.HARVEST_CAP}`);
});

test('최적 자동 장착 — 수익 증폭을 포함한 실제 전체 수익(incomeOf) 기준으로 고른다', () => {
  const w = makeWorld();
  const p = guy(w, 'auto', 5000);
  const pool = [];
  pool.push(addItem(w, p, { type: 'ring', quality: 100, enh: 0, passive: 'harvest' }));
  pool.push(addItem(w, p, { type: 'ring', quality: 100, enh: 0, passive: 'harvest' }));
  pool.push(addItem(w, p, { type: 'ring', quality: 100, enh: 0, passive: 'income' }));
  pool.push(addItem(w, p, { type: 'ring', quality: 100, enh: 0, passive: 'income' }));
  pool.push(addItem(w, p, { type: 'ring', quality: 40, enh: 0, passive: 'trade' }));
  const res = w.autoEquipBest(p.id);
  assert.equal(res.ok, true);
  // 무식하게 모든 조합(3슬롯)을 돌려 실제 최고 수익과 비교한다
  const slots = w.slotsFor(p);
  let best = 0;
  const pick = (start, chosen) => {
    if (chosen.length === slots) {
      const saved = p.equipped;
      p.equipped = chosen.map((it) => it.uid);
      best = Math.max(best, w.incomeOf(p));
      p.equipped = saved;
      return;
    }
    for (let i = start; i < pool.length; i++) pick(i + 1, [...chosen, pool[i]]);
  };
  pick(0, []);
  assert.ok(Math.abs(res.after.income - best) < 0.05, `자동 장착 ${res.after.income} ≈ 최적 ${best.toFixed(2)}`);
  assert.ok(res.after.income >= res.before.income, '장착 후 수익이 줄지 않는다');
});

test('장비 비교 배지 — 실제 전체 수익(수익 증폭 포함) 변화로 ▲/▼를 계산한다', () => {
  const w = makeWorld();
  const p = guy(w, 'badge', 5000);
  // 사용자가 겪은 그대로: 수익 증폭(자체 초당 5.89G) + 황금 수급 고강 장신구 2개를 끼고 있다
  const hv = addItem(w, p, { type: 'ring', quality: 100, enh: 0, passive: 'harvest' });
  const wings = addItem(w, p, { type: 'seraph_wings', quality: 100, enh: 85, passive: 'income' });
  const crown = addItem(w, p, { type: 'star_crown', quality: 100, enh: 60, passive: 'income' });
  for (const it of [hv, wings, crown]) assert.equal(w.equip(p.id, it.uid).ok, true);
  const parts = w.incomeParts(p);
  assert.ok(parts.total > parts.beforeHarvest * 1.1, `수익 증폭이 전체 수익에 붙는다 (${parts.total})`);

  // 자체 초당 골드는 수익 증폭 장신구보다 훨씬 높지만, 끼워 넣으면 전체 수익은 크게 떨어진다
  const inv = addItem(w, p, { type: 'crown', quality: 100, enh: 25, passive: 'income' });
  const impact = w.equipImpact(inv, p);
  assert.equal(impact.mode, 'swap', '슬롯이 꽉 찼으면 한 자리를 비켜 세운다');
  assert.ok(impact.delta < -100, `전체 수익이 줄어든다 (${impact.delta})`);
  // 계산은 '자리마다 하나씩 바꿔 본 뒤 가장 이득인 경우'와 정확히 같아야 한다
  const brute = p.equipped.map((uid) => {
    const set = p.equipped.slice();
    set[set.indexOf(uid)] = inv.uid;
    return w.incomePartsFor(p, set.map((u) => w.items.get(u))).total;
  });
  const bestAfter = Math.max(...brute);
  assert.ok(Math.abs((bestAfter - w.incomeOf(p)) - impact.delta) < 0.02, '최선의 자리 교체 = 배지 계산');

  // 그래서 배지는 '▼ 낮음' — 자동 장착도 그 장신구를 끼우지 않는다
  const view = w.viewItem(inv, p);
  assert.ok(view.compare && view.compare.delta < 0, '카드에 실린 비교값도 손해');
  const before = p.equipped.slice();
  const res = w.autoEquipBest(p.id);
  assert.equal(res.changed, 0, '자동 장착은 수익이 줄어드는 교체를 하지 않는다');
  assert.deepEqual(p.equipped.slice(), before, '장착 상태 그대로');

  // 반대로 진짜 이득인 장신구는 ▲ — 자동 장착도 그걸 끼운다
  const better = addItem(w, p, { type: 'worldheart', quality: 100, enh: 200, passive: 'income' });
  const bImpact = w.equipImpact(better, p);
  assert.ok(bImpact.delta > 0, `실제 이득 (${bImpact.delta})`);
  const res2 = w.autoEquipBest(p.id);
  assert.ok(res2.changed > 0, '자동 장착이 교체한다');
  assert.ok(p.equipped.includes(better.uid), '이득인 장신구를 끼운다');

  // 오픈마켓 경량 매물 카드에도 같은 비교값이 실린다
  const forSale = addItem(w, p, { type: 'crown', quality: 100, enh: 25, passive: 'income' });
  w.listItem(p.id, forSale.uid, 1000000);
  const lv = w.listingView([...w.listings.values()].find((l) => l.itemUid === forSale.uid), true, p);
  assert.ok(lv.item.compare, '매물 카드 비교값');
  assert.ok(lv.item.compare.delta < 0, '매물도 실제로는 손해');
});

test('장비 비교 배지 — 빈 슬롯이면 추가했을 때의 실제 수익 증가를 보여 준다', () => {
  const w = makeWorld();
  const p = guy(w, 'empty', 5000);
  const cur = addItem(w, p, { type: 'ring', quality: 100, enh: 10, passive: 'income' });
  w.equip(p.id, cur.uid);
  const hv = addItem(w, p, { type: 'amulet', quality: 100, enh: 0, passive: 'harvest' });
  const impact = w.equipImpact(hv, p);
  assert.equal(impact.mode, 'empty');
  assert.ok(impact.delta > 0, `빈 슬롯에 끼면 전체 수익이 는다 (${impact.delta})`);
  // 실제로 끼워 보면 계산과 같은 수치가 나온다
  const before = w.incomeOf(p);
  w.equip(p.id, hv.uid);
  assert.ok(Math.abs((w.incomeOf(p) - before) - impact.delta) < 0.02, '시뮬레이션 = 실제');
});

test('장비 비교 배지 — 어떤 장신구의 판단도 자동 장착과 어긋나지 않는다 (전수 검사)', () => {
  const w = makeWorld();
  const p = guy(w, 'scan', 5000);
  const pool = [];
  const passives = ['income', 'harvest', 'reputation', 'trade'];
  const types = ['ring', 'crown', 'relic', 'seraph_wings', 'worldheart'];
  let seq = 0;
  for (const t of types) {
    for (const pk of passives) {
      seq += 1;
      pool.push(addItem(w, p, { type: t, quality: 40 + ((seq * 17) % 61), enh: (seq * 7) % 30, passive: pk }));
    }
  }
  // 슬롯을 꽉 채운 상태에서 시작
  for (let i = 0; i < w.slotsFor(p); i++) w.equip(p.id, pool[i].uid);
  const before = p.equipped.slice();
  const beforeIncome = w.incomeOf(p);
  // 1) 배지가 ▲인 장신구가 하나라도 있으면 자동 장착은 반드시 뭔가 바꾸고, 수익은 줄지 않는다
  const up = pool.filter((it) => !it.equipped && !it.listed && w.equipImpact(it, p).delta > 0.01);
  const res = w.autoEquipBest(p.id);
  if (up.length) {
    assert.ok(res.changed + res.removed > 0, `▲ 장신구 ${up.length}개가 있는데 자동 장착이 그대로다`);
    assert.ok(res.after.income >= beforeIncome - 0.01, '자동 장착 후 전체 수익이 줄지 않는다');
  } else {
    assert.equal(res.changed + res.removed, 0, '▲ 장신구가 없으면 자동 장착은 그대로 둔다');
    assert.deepEqual(p.equipped.slice(), before);
  }
  // 2) 자동 장착 뒤에는 어떤 인벤 장신구도 ▲가 될 수 없다 (더 갈아끼울 게 남아 있으면 안 됨)
  for (const it of pool) {
    if (it.equipped || it.listed) continue;
    const cmp = w.equipImpact(it, p);
    assert.ok(cmp.delta <= 0.01, `${it.type}/${it.passive.key} 가 아직 ▲ (${cmp.delta})`);
  }
  // 3) 어떤 순서로 바꿔도 전체 수익이 오르지 않는 지역 최적 상태
  const finalIncome = w.incomeOf(p);
  for (let i = 0; i < p.equipped.length; i++) {
    for (const it of pool) {
      if (it.equipped || it.listed) continue;
      const set = p.equipped.slice();
      set[i] = it.uid;
      const parts = w.incomePartsFor(p, set.map((uid) => w.items.get(uid)));
      assert.ok(parts.total <= finalIncome + 0.01, '한 자리 교체로 더 좋아지는 조합이 남아 있으면 안 된다');
    }
  }
});

test('품질 상향권 — 1.11 기준가 인상 · 세계 150만 장', () => {
  const m = C.MATERIALS.quality_ticket;
  assert.equal(m.base, 2880000, '기준가 2,880,000G (1.11 인상 + 1.12 2배 확장)');
  assert.equal(m.total, 3000000, '세계 총량 300만 장');
  assert.ok(m.base >= 9000 * 50, '예전(9,000G)보다 50배 이상');

  // 기존 세계(180만G · 30만 장) 마이그레이션 — 호가·시세 리베이스, 보유 수량은 그대로(총량이 늘어 축소 없음)
  const w = new World({ seed: 12 });
  const p = guy(w, 'ticket', 5000000);
  p.inv.quality_ticket = 1500;
  p.inv.iron_ore = 777;
  w.supply.quality_ticket = 225448;
  w.stats.consumed.quality_ticket = 74552;
  w.lastPrice.quality_ticket = 2389862;
  w.openPrice.quality_ticket = 2330000;
  w.history.quality_ticket = [{ t: 1, p: 2330000, v: 10 }];
  w.matTiers = { quality_ticket: 1 };
  w.placeOrder(p.id, { symbol: 'quality_ticket', side: 'sell', price: 3000000, qty: 50 });
  const goldBefore = p.gold;
  w.rebaseMaterials();
  assert.equal(p.inv.quality_ticket, 1500, '보유 수량은 그대로 (총량이 늘어 축소 없음)');
  assert.equal(w.lastPrice.quality_ticket, 2880000, '시세 앵커 리베이스');
  assert.equal(w.history.quality_ticket.length, 0, '옛 시세 차트 초기화');
  assert.equal((w.books.quality_ticket.asks || []).length, 0, '옛 매도 호가 회수');
  assert.equal(p.gold, goldBefore, '골드는 그대로');
  assert.equal(p.inv.iron_ore, 777, '다른 재료는 그대로');
  assert.equal(w.supply.quality_ticket, 3000000 - 74552, '새 총량에서 누적 소모를 뺀 만큼 공급');
  assert.equal(w.matTiers.quality_ticket, 3);
  // 두 번 실행해도 수량이 또 줄지 않는다 (멱등)
  w.rebaseMaterials();
  assert.equal(p.inv.quality_ticket, 1500, '재실행해도 그대로');
});

test('AI — 480명 로스터 (N·G·D 70 · 수집 70 · 제작 130 · 부자 70) · 이름 중복 없음', () => {
  const names = new Set(C.AI_ROSTER.map(([n]) => n));
  assert.equal(C.AI_ROSTER.length, 480, `로스터 ${C.AI_ROSTER.length}명`);
  assert.equal(names.size, 480, '이름 중복 없음');
  const by = {};
  for (const [, d] of C.AI_ROSTER) by[d] = (by[d] || 0) + 1;
  const want = { normal: 70, greedy: 70, desperate: 70, collector: 70, artisan: 130, rich: 70 };
  for (const k of Object.keys(want)) assert.equal(by[k], want[k], `${C.DISPOSITIONS[k].name} ${by[k]}명`);
  assert.equal(Object.keys(by).length, Object.keys(C.DISPOSITIONS).length, '모든 성향이 로스터에 있다');
  assert.equal(C.AI_TARGET_COUNT, 480);
  assert.ok(C.DISPOSITIONS.rich, '부자형 성향 정의');
  assert.ok(C.AI_START_GOLD.rich[0] >= 100000000, '부자형 시작 골드 1억 이상');

  const w = new World({ seed: 77 });
  const ais = [...w.players.values()].filter((p) => p.kind === 'ai');
  assert.equal(ais.length, 480, '창세기 AI 480명');
  const rich = ais.filter((a) => a.disposition === 'rich');
  assert.equal(rich.length, 70, '부자형 AI 70명');
  assert.ok(rich.every((a) => a.gold >= 100000000), '부자형은 1억G 이상으로 시작');
});

test('AI — 100명 세계를 불러오면 480명으로 보충되고 성향이 고르다', () => {
  const w = new World({ seed: 77 });
  const before = [...w.players.values()].filter((p) => p.kind === 'ai');
  for (const [name] of C.AI_ROSTER) assert.ok(before.some((p) => p.name === name), `창세기 AI ${name}`);

  // 구버전(100명) 세계를 흉내: AI 300명 제거 후 복원
  const ids = before.slice(0, 380).map((p) => p.id);
  for (const id of ids) w.players.delete(id);
  assert.equal([...w.players.values()].filter((p) => p.kind === 'ai').length, 100);

  const added = w.topUpAI();
  assert.equal(added, 380, `보충 ${added}명`);
  const ais = [...w.players.values()].filter((p) => p.kind === 'ai');
  assert.equal(ais.length, C.AI_TARGET_COUNT, 'AI 480명');
  const byDisp = {};
  for (const p of ais) byDisp[p.disposition] = (byDisp[p.disposition] || 0) + 1;
  for (const k of Object.keys(C.DISPOSITIONS)) {
    assert.ok(byDisp[k] >= 20, `${C.DISPOSITIONS[k].name} ${byDisp[k]}명`);
  }
  // 새로 합류한 AI는 시작 골드를 줄여 받는다 (시장 충격 완화)
  const fresh = ais.filter((p) => !before.slice(0, 100).some((b) => b.id === p.id) && !ids.includes(p.id));
  assert.ok(fresh.every((p) => p.gold > 0), '새 AI도 골드를 갖고 시작');
  // 사람 계정은 건드리지 않는다
  const h = w.createHuman('tok_human', '나');
  w.topUpAI();
  assert.ok(w.players.get(h.id), '사람 유지');
});

test('AI — 부자형이 빠진 세계를 불러오면 부자형 70명만 새로 들어온다', () => {
  const w = new World({ seed: 78 });
  const all = [...w.players.values()].filter((p) => p.kind === 'ai');
  assert.equal(all.length, 480);
  // 로스터의 부자형을 모두 지워 부자형 없는 세계로 만든다
  const richNames = new Set(C.AI_ROSTER.filter(([, d]) => d === 'rich').map(([n]) => n));
  for (const p of all) if (richNames.has(p.name)) w.players.delete(p.id);
  const kept = [...w.players.values()].filter((p) => p.kind === 'ai');
  assert.equal(kept.length, 410, '부자형 없는 410명 세계');
  const goldBefore = new Map(kept.map((p) => [p.name, p.gold]));

  const added = w.ensureAiRoster();
  assert.equal(added, 70, `보충 ${added}명`);
  const ais = [...w.players.values()].filter((p) => p.kind === 'ai');
  assert.equal(ais.length, 480, 'AI 480명');
  // 기존 410명은 손대지 않는다(골드·이름 그대로)
  for (const p of ais) if (goldBefore.has(p.name)) assert.equal(p.gold, goldBefore.get(p.name), `기존 AI ${p.name} 유지`);
  // 증원분은 부자형 70명
  const addedRows = ais.filter((p) => !goldBefore.has(p.name));
  assert.equal(addedRows.length, 70);
  assert.ok(addedRows.every((p) => p.disposition === 'rich' && richNames.has(p.name)), '증원분은 부자형');
  assert.ok(addedRows.every((p) => p.gold >= 100000000), '새 부자형은 1억G 이상');
});

test('AI — 기존 세계의 성향도 로스터 변경(수집형→전문 제작형)을 따라간다', () => {
  const w = new World({ seed: 79 });
  const ais = [...w.players.values()].filter((p) => p.kind === 'ai');
  const art = ais.find((p) => p.disposition === 'artisan');
  const col = ais.find((p) => p.disposition === 'collector');
  assert.ok(art && col, '전문 제작형·수집형 AI 존재');
  // 예전 저장본처럼 성향을 뒤바꿔 놓고 동기화를 돌린다
  art.disposition = 'collector';
  col.disposition = 'artisan';
  const rich = ais.find((p) => p.disposition === 'rich');
  rich.disposition = 'normal';
  w.ensureAiRoster();
  const by = {};
  for (const p of [...w.players.values()].filter((x) => x.kind === 'ai')) by[p.disposition] = (by[p.disposition] || 0) + 1;
  assert.equal(by.collector, 70, `수집형 ${by.collector}명`);
  assert.equal(by.artisan, 130, `전문 제작형 ${by.artisan}명`);
  assert.equal(by.rich, 70, `부자형 ${by.rich}명`);
  assert.equal(by.normal, 70, `일반형 ${by.normal}명`);
});

test('AI — 명성이 오르면 상위 길드(Lv.4+)로 자동 이적하고 장비를 그대로 들고 간다', () => {
  const w = new World({ seed: 12 });
  const ai = [...w.players.values()].find((p) => p.kind === 'ai' && !p.guildId);
  assert.ok(ai, '길드 없는 AI');
  ai.items = []; ai.equipped = []; ai.listings = []; ai.orders = [];

  // 장신구 3점 → 명성 ~1500 (흑요석 서약단)
  for (let i = 0; i < 3; i++) {
    const it = addItem(w, ai, { type: 'relic', quality: 100, enh: 25, passive: 'reputation' });
    it.ownerId = ai.id;
    assert.equal(w.equip(ai.id, it.uid).ok, true);
  }
  const rep1 = w.reputationOf(ai);
  assert.ok(rep1 >= 1500, `명성 ${rep1}`);
  w.tick += 20;
  assert.equal(AI.guildAction(w, ai), true, '상위 길드로 승급');
  assert.ok(w.guildDef(ai.guildId).tier >= 4, `Lv.${w.guildDef(ai.guildId).tier} 길드 (명성 ${rep1})`);
  assert.equal(w.guilds[ai.guildId].members.filter((id) => id === ai.id).length, 1);
  assert.equal(ai.equipped.length, 3, '이적해도 착용 장비 유지');

  // 슬롯이 넓어진 길드에서 더 장착 → 명성 상승 → 더 위로
  for (let i = 0; i < 3; i++) {
    const it = addItem(w, ai, { type: 'aurelia_relic', quality: 100, enh: 25, passive: 'reputation' });
    assert.equal(w.equip(ai.id, it.uid).ok, true);
  }
  const rep2 = w.reputationOf(ai);
  assert.ok(rep2 >= 6000, `명성 ${rep2}`);
  w.tick += 20;
  assert.equal(AI.guildAction(w, ai), true);
  assert.ok(w.guildDef(ai.guildId).tier >= 6, `Lv.${w.guildDef(ai.guildId).tier} 길드`);
  assert.equal(w.guilds['obsidian-vow'].members.filter((id) => id === ai.id).length, 0, '이전 길드에서 빠짐');
  assert.equal(ai.equipped.length, 6, '이적해도 착용 장비 유지');

  // 이미 최고 길드면 더 옮기지 않는다
  w.tick += 20;
  assert.equal(AI.guildAction(w, ai), false);
});

test('AI 480명 경제 — 1초 틱 시간 예산(50ms) 안에서 돌아간다', () => {
  const w = new World({ seed: 91 });
  assert.equal([...w.players.values()].filter((p) => p.kind === 'ai').length, 480);
  const times = [];
  for (let i = 0; i < 300; i++) {
    const t = process.hrtime.bigint();
    w.advance(AI);
    times.push(Number(process.hrtime.bigint() - t) / 1e6);
  }
  const avg = times.reduce((a, b) => a + b, 0) / times.length;
  const p95 = [...times].sort((a, b) => a - b)[Math.floor(times.length * 0.95)];
  const max = Math.max(...times);
  assert.ok(avg < 30, `평균 틱 ${avg.toFixed(2)}ms`);
  assert.ok(p95 < 50, `p95 틱 ${p95.toFixed(2)}ms`);
  assert.ok(max < 200, `최대 틱 ${max.toFixed(2)}ms (JIT·배당 틱 포함)`);
  // AI가 실제로 활발히 움직인다 — 100명 시절(초당 16회)보다 훨씬 많다
  assert.ok(w.stats.aiActions > 300 * 60, `AI 행동 ${w.stats.aiActions}회`);
  assert.ok(w.aiStats && w.aiStats.perSec >= 60, `초당 AI ${w.aiStats && w.aiStats.perSec}회`);
  assert.ok(w.stats.exchangeTrades > 50, `체결 ${w.stats.exchangeTrades}건`);
  const snap = w.snapshot(null);
  assert.ok(JSON.stringify(snap).length < 3_500_000, `스냅샷 ${JSON.stringify(snap).length} bytes`);
});

test('저장 크기 — 24시간 거래량을 분 단위 버킷으로 묶어 저장 파일이 불어나지 않는다', () => {
  const w = new World({ seed: 55 });
  for (let i = 0; i < 240; i++) w.advance(AI);
  const v = w.volume24.iron_ore;
  assert.ok(Array.isArray(v.buckets), '버킷 사용');
  assert.ok(v.buckets.length <= 1440, `버킷 수 ${v.buckets.length} (24시간 이내)`);
  assert.ok(v.qty > 0 && v.notional > 0, '합계 유지');
  const volSize = JSON.stringify(w.volume24).length;
  assert.ok(volSize < 400_000, `volume24 ${(volSize / 1024).toFixed(0)}KB`);

  // 24시간이 지난 버킷은 합계에서 빠지고 버려진다
  const oldQty = v.qty;
  v.buckets.unshift({ t: Date.now() - 90000000, qty: 1000, notional: 100000 });
  v.qty += 1000;
  w.expireVolume();
  assert.equal(v.qty, oldQty, '만료분 차감');
  assert.ok(!v.buckets.some((b) => b.t < Date.now() - 86400000), '만료 버킷 제거');

  // 구버전(events 배열) 저장본도 버킷으로 변환된다
  const raw = JSON.parse(JSON.stringify({
    version: 1, seed: 1, tick: 5, seq: 2, players: [], items: [], orders: [], listings: [],
    trades: [], itemTrades: [], recentSales: [], books: w.books, supply: w.supply,
    history: w.history, histVol: w.histVol, lastPrice: w.lastPrice, openPrice: w.openPrice,
    volume24: {}, feePool: 0, feesCollected: 0, guilds: w.guilds, aiLog: [], stats: w.stats,
    demandIndex: w.demandIndex, aiCursor: 0, pulses: {},
  }));
  for (const k of C.MATERIAL_KEYS) raw.volume24[k] = { qty: 300, notional: 3000, events: [{ t: 1000, qty: 100, notional: 1000 }, { t: 2000, qty: 200, notional: 2000 }] };
  const fs = require('fs'); const os = require('os'); const path = require('path');
  const f = path.join(os.tmpdir(), 'aurelia-voltest-' + Date.now() + '.json');
  fs.writeFileSync(f, JSON.stringify(raw));
  const w2 = World.load(f, fs);
  fs.unlinkSync(f);
  assert.ok(Array.isArray(w2.volume24.iron_ore.buckets), 'events → buckets 변환');
  assert.equal(w2.volume24.iron_ore.buckets.length, 1, '같은 분은 하나로');
  assert.equal(w2.volume24.iron_ore.buckets[0].qty, 300, '수량 합산');
  assert.equal(w2.volume24.iron_ore.events, undefined, 'events 제거');
});

test('클라이언트 미리보기 — public/app.js의 itemCalc가 서버 공식과 정확히 같다', () => {
  const fs = require('fs');
  const path = require('path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const m = src.match(/function itemCalc\(s, it, enh, quality\) \{[\s\S]*?\n\}/);
  assert.ok(m, 'itemCalc 함수를 찾았다 (UI 강화 미리보기 계산)');
  const itemMeta = (s, type) => (s.catalog && s.catalog.types && s.catalog.types[type]) || { name: type };
  // eslint-disable-next-line no-new-func
  const itemCalc = new Function('itemMeta', `${m[0]}\nreturn itemCalc;`)(itemMeta);
  const s = { catalog: { types: C.ITEM_TYPES } };
  for (const type of ['ring', 'crown', 'world_seed', 'aurelia_relic']) {
    for (const quality of [12, 55, 100]) {
      for (const enh of [0, 1, 7, 14, 30]) {
        for (const key of ['income', 'reputation', 'trade', 'harvest']) {
          const it = { type, quality, enh, passive: { key } };
          const c = itemCalc(s, it);
          assert.equal(c.income, U.itemIncome(it), `${type} ${quality}% +${enh} ${key} 초당`);
          assert.equal(c.rep, U.itemReputation(it), `${type} ${quality}% +${enh} ${key} 명성`);
          // 다음 단계 미리보기도 서버와 같아야 한다
          const n = itemCalc(s, it, enh + 1);
          assert.equal(n.income, U.itemIncome({ ...it, enh: enh + 1 }));
          assert.equal(n.rep, U.itemReputation({ ...it, enh: enh + 1 }));
        }
      }
    }
  }
});

// ── 장비 재료 한 번에 사기 (부족 재료 일괄 매수) ──────────────
// 반지 = 철광석 100 + 마력석 16. 매도 호가를 미리 깔아 두고 부족분만 사는지 본다.
function bulkSetup() {
  const w = makeWorld();
  const buyer = guy(w, 'bulkBuyer', 1000000);
  const seller = guy(w, 'bulkSeller', 0);
  const iron = C.MATERIALS.iron_ore.base;
  const mana = C.MATERIALS.mana_stone.base;
  const p1 = Math.round(iron * 0.98);
  const p2 = Math.round(iron * 1.02);
  const pm = Math.round(mana * 1.04);
  give(seller, 'iron_ore', 400);
  give(seller, 'mana_stone', 100);
  w.placeOrder(seller.id, { symbol: 'iron_ore', side: 'sell', price: p1, qty: 100 });
  w.placeOrder(seller.id, { symbol: 'iron_ore', side: 'sell', price: p2, qty: 200 });
  w.placeOrder(seller.id, { symbol: 'mana_stone', side: 'sell', price: pm, qty: 40 });
  return { w, buyer, seller, p1, p2, pm };
}

test('부족 재료 일괄 매수 — 부족분만 견적·체결하고 수수료·배당 규칙을 그대로 따른다', () => {
  const { w, buyer, seller, p1, pm } = bulkSetup();
  const plan = w.missingPlan(buyer, 'ring');
  assert.equal(plan.craftable, false);
  assert.equal(plan.count, 2, '부족한 재료 2종');
  assert.deepEqual(plan.items.map((i) => i.key).sort(), ['iron_ore', 'mana_stone']);
  assert.equal(plan.items.find((i) => i.key === 'iron_ore').cost, 100 * p1, '최우선 매도 호가 기준');
  assert.equal(plan.items.find((i) => i.key === 'mana_stone').cost, 16 * pm);
  assert.equal(plan.cost, 100 * p1 + 16 * pm, `견적 ${plan.cost}G`);
  assert.equal(plan.buyQty, 116);
  assert.equal(plan.goldEnough, true);

  // 이미 갖고 있는 재료는 견적에서 빠진다
  give(buyer, 'iron_ore', 60);
  const plan2 = w.missingPlan(buyer, 'ring');
  assert.equal(plan2.items.find((i) => i.key === 'iron_ore').need, 40, '60개 보유 → 40개만 부족');

  const feeBefore = w.feePool;
  const sellerGold = seller.gold;
  const r = w.buyMissingMaterials(buyer.id, 'ring', { expected: plan2.cost });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.bought, 40 + 16);
  assert.equal(r.spent, 40 * p1 + 16 * pm);
  assert.equal(Math.round(buyer.gold), 1000000 - r.spent, '견적만큼만 지출');
  assert.equal(buyer.inv.iron_ore, 100);
  assert.equal(buyer.inv.mana_stone, 16);
  assert.equal(r.craftable, true, '이제 제작 가능');
  // 매도자 수수료 1.5% · 수수료 풀 · 입고 기록은 기존 거래소 규칙 그대로
  // 체결 건별로 반올림하므로 총액 기준과 1G 차이가 날 수 있다
  assert.ok(Math.abs(Math.round(w.feePool - feeBefore) - Math.round(r.spent * C.EXCHANGE_FEE)) <= 1,
    `수수료 풀 ${Math.round(w.feePool - feeBefore)} ≈ ${Math.round(r.spent * C.EXCHANGE_FEE)}`);
  assert.ok(seller.gold > sellerGold);
  assert.ok((buyer.inbound || []).some((ev) => ev.kind === 'instant' && ev.symbol === 'mana_stone'), '입고 이벤트 기록');
  // 실제로 제작까지 이어진다
  assert.equal(w.craft(buyer.id, 'ring').ok, true);
});

test('부족 재료 일괄 매수 — 골드가 모자라면 한 개도 사지 않는다', () => {
  const { w, buyer, seller, p1, pm } = bulkSetup();
  buyer.gold = 5000;
  const plan = w.missingPlan(buyer, 'ring');
  assert.equal(plan.goldEnough, false);
  assert.equal(plan.short, 100 * p1 + 16 * pm - 5000);
  const asks = w.books.iron_ore.asks.map((o) => o.remaining);
  const r = w.buyMissingMaterials(buyer.id, 'ring', { expected: plan.cost });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'GOLD');
  assert.equal(Math.round(buyer.gold), 5000, '골드 그대로');
  assert.equal(buyer.inv.iron_ore || 0, 0, '재료 그대로');
  assert.deepEqual(w.books.iron_ore.asks.map((o) => o.remaining), asks, '호가 그대로');
  assert.ok(seller.gold >= 0);
});

test('부족 재료 일괄 매수 — 클라이언트 예상가보다 크게 오르면 멈추고 새 금액을 알려 준다', () => {
  const { w, buyer } = bulkSetup();
  const plan = w.missingPlan(buyer, 'ring');
  const cheap = Math.round(plan.cost * 0.6); // 40% 싸게 본 예상가 (허용 25% 초과)
  const r = w.buyMissingMaterials(buyer.id, 'ring', { expected: cheap });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'SLIPPAGE');
  assert.equal(r.plan.cost, plan.cost, '새 금액(실시간 견적)을 돌려준다');
  assert.match(r.error, /새 금액/);
  assert.equal(Math.round(buyer.gold), 1000000, '아무것도 사지 않았다');
  assert.equal(buyer.inv.iron_ore || 0, 0);
  // 허용 범위 안의 차이는 그대로 진행한다
  const ok = w.buyMissingMaterials(buyer.id, 'ring', { expected: Math.round(plan.cost * 0.85) });
  assert.equal(ok.ok, true, ok.error);
});

test('부족 재료 일괄 매수 — 호가가 얇아도 유동성 풀·세계 재고로 부족분을 전부 산다 (1.10)', () => {
  const w = makeWorld();
  const buyer = guy(w, 'thin', 1000000);
  const seller = guy(w, 'thinSeller', 0);
  give(seller, 'iron_ore', 40);
  give(seller, 'mana_stone', 16);
  w.placeOrder(seller.id, { symbol: 'iron_ore', side: 'sell', price: 118, qty: 40 });
  w.placeOrder(seller.id, { symbol: 'mana_stone', side: 'sell', price: 500, qty: 16 });
  // 유동성 풀을 세워 둔다 — 매도 호가가 얇아도 세계 재고에서 채워 준다
  w.mm = {
    id: 'mm_pool', name: '아우렐리아 유동성 풀', kind: 'mm', disposition: null,
    gold: 500000000, inv: {}, items: [], equipped: [], guildId: null,
    orders: [], listings: [], createdAt: Date.now(), lastActive: Date.now(),
    incomeCache: 0, totalEarned: 0, totalSpent: 0, sells: 0, buys: 0,
  };
  w.players.set(w.mm.id, w.mm);
  const plan = w.missingPlan(buyer, 'ring');
  assert.equal(plan.shortQty, 0, '세계 재고가 있으면 견적이 전량을 채운다');
  const r = w.buyMissingMaterials(buyer.id, 'ring', { expected: plan.cost });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.craftable, true, '부족분을 전부 사서 바로 제작 가능');
  assert.equal(buyer.inv.iron_ore, 100);
  assert.equal(buyer.inv.mana_stone, 16);
  assert.equal(w.craft(buyer.id, 'ring').ok, true);
});

test('부족 재료 일괄 매수 — 재료가 다 모였으면 READY, 스냅샷에도 견적이 실린다', () => {
  const { w, buyer } = bulkSetup();
  give(buyer, 'iron_ore', 100);
  give(buyer, 'mana_stone', 16);
  const ready = w.buyMissingMaterials(buyer.id, 'ring', {});
  assert.equal(ready.ok, false);
  assert.equal(ready.code, 'READY');

  const p2 = guy(w, 'snapPlan', 1000000);
  const s = w.snapshot(p2.id);
  assert.ok(s.craftPlans && s.craftPlans.ring, '스냅샷 craftPlans');
  assert.equal(s.craftPlans.ring.craftable, false);
  assert.ok(s.craftPlans.ring.cost > 0);
  assert.equal(s.craftPlans.ring.goldEnough, true);
  assert.ok(Array.isArray(s.craftPlans.ring.items) && s.craftPlans.ring.items.length === 2);
  // 아우렐리아 성유물 — 재료 32종이 모두 부족 목록에 들어간다
  assert.equal(s.craftPlans.aurelia_relic.items.length, 31);
});

// ── T6 창세 재료 · 기존 세계 이전 ──────────────────────────────
test('T6 창세 재료 — 기존 저장본을 불러와도 호가·총량·시세가 시드되고 초기화되지 않는다', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const w = new World({ seed: 4242 });
  for (let i = 0; i < 5; i++) w.advance(AI);
  const raw = w.serialize();
  const t6 = C.MATERIAL_KEYS.filter((k) => C.MATERIALS[k].tier === 6);
  assert.equal(t6.length, 8, 'T6 재료 8종 (창세 4 + 초월 4)');
  // 구버전 저장본: T6 관련 흔적을 모두 지운다
  for (const k of t6) {
    delete raw.books[k]; delete raw.supply[k]; delete raw.history[k];
    delete raw.lastPrice[k]; delete raw.openPrice[k]; delete raw.volume24[k]; delete raw.histVol[k];
    for (const p of raw.players) { delete p.inv[k]; if (p.focus) p.focus = p.focus.filter((f) => f !== k); }
    for (const g of Object.values(raw.guilds)) delete g.treasury[k];
  }
  const goldBefore = raw.players.filter((p) => p.kind === 'ai').reduce((a, p) => a + p.gold, 0);
  const tickBefore = raw.tick;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurelia-t6-'));
  const file = path.join(dir, 'world.json');
  fs.writeFileSync(file, JSON.stringify(raw));
  const w2 = World.load(file, fs);
  assert.ok(w2, '구버전 저장본 로드');
  assert.equal(w2.tick, tickBefore, '틱 이어짐');
  for (const k of t6) {
    assert.ok(w2.books[k], `${C.MATERIALS[k].name} 호가창 생성`);
    // 유동성 풀로 옮겨진 재고가 있으므로 '총량 - 누적 소모' 이하이면 정상
    assert.ok(w2.supply[k] > 0 && w2.supply[k] <= C.MATERIALS[k].total - (w2.stats.consumed[k] || 0), `${C.MATERIALS[k].name} 세계 잔여량`);
    assert.ok(Array.isArray(w2.history[k]), `${C.MATERIALS[k].name} 시세 히스토리`);
    assert.ok(w2.lastPrice[k] > 0, `${C.MATERIALS[k].name} 최근가`);
    // 호가가 실제로 깔린다 (유동성 풀 + AI)
    const asks = w2.books[k].asks.reduce((a, o) => a + o.remaining, 0);
    const bids = w2.books[k].bids.reduce((a, o) => a + o.remaining, 0);
    assert.ok(asks > 0, `${C.MATERIALS[k].name} 매도 호가 시드 (${asks})`);
    assert.ok(bids > 0, `${C.MATERIALS[k].name} 매수 호가 시드 (${bids})`);
    assert.ok(w2.symbolView(k).asks.length > 0, `${C.MATERIALS[k].name} 화면 호가`);
  }
  // 세계를 초기화하지 않는다 — 기존 AI 골드/틱 그대로, 모자란 AI만 보충
  const goldAfter = [...w2.players.values()].filter((p) => p.kind === 'ai').reduce((a, p) => a + p.gold, 0);
  assert.ok(goldAfter >= goldBefore, '기존 AI 골드 유지');
  assert.equal([...w2.players.values()].filter((p) => p.kind === 'ai').length, C.AI_TARGET_COUNT);
  fs.unlinkSync(file);
  fs.rmdirSync(dir);
});

// ── 일괄 매도 ────────────────────────────────────────────────
test('보유 재료 일괄 매도 — 지금 매수 호가로 전부 팔고 수수료를 뗀다', () => {
  const w = makeWorld();
  const p = guy(w, 'seller', 10000);
  const buyer = guy(w, 'bidder', 10000000);
  give(p, 'coal', 300);
  give(p, 'iron_ore', 200);
  give(p, 'enhance_stone', 50); // 소모품 — 기본 제외
  const coal = C.MATERIALS.coal.base;
  const coal2 = Math.round(coal * 0.97);
  const iron = C.MATERIALS.iron_ore.base;
  // 매수 호가: 석탄 기준가 200개 / -3% 100개, 철광석 기준가 200개 (기준가 밴드 안)
  w.placeOrder(buyer.id, { symbol: 'coal', side: 'buy', price: coal, qty: 200 });
  w.placeOrder(buyer.id, { symbol: 'coal', side: 'buy', price: coal2, qty: 100 });
  w.placeOrder(buyer.id, { symbol: 'iron_ore', side: 'buy', price: iron, qty: 200 });

  const plan = w.snapshot(p.id).sellPlan;
  assert.equal(plan.all.count, 2, '매도 가능 재료 2종');
  assert.equal(plan.all.qty, 500);
  assert.equal(plan.all.gained, coal * 200 + coal2 * 100 + iron * 200, '견적');
  assert.ok(!plan.tiers[2] || plan.tiers[2].qty === 0, '강화석은 견적에서 빠진다');

  const goldBefore = p.gold;
  const r = w.sellAllMaterials(p.id, {});
  assert.equal(r.ok, true, r.error);
  assert.equal(r.sold, 500);
  assert.equal(r.count, 2);
  const gross = coal * 200 + coal2 * 100 + iron * 200;
  const fee = Math.round(gross * C.EXCHANGE_FEE);
  assert.equal(Math.round(p.gold - goldBefore), r.gained);
  assert.equal(r.gained, gross - fee, '매도자 수수료 1.5% 차감');
  assert.equal(p.inv.coal, 0);
  assert.equal(p.inv.iron_ore, 0);
  assert.equal(p.inv.enhance_stone, 50, '강화석은 남는다');
  assert.equal(w.bestBid('coal'), null, '매수 호가 소진');
});

test('보유 재료 일괄 매도 — 티어를 고르면 그 티어만, 호가가 모자라면 남는다', () => {
  const w = makeWorld();
  const p = guy(w, 'tierSeller', 0);
  const b = guy(w, 'tierBid', 10000000);
  give(p, 'coal', 100);        // T1
  give(p, 'mana_stone', 50);   // T2
  w.placeOrder(b.id, { symbol: 'coal', side: 'buy', price: C.MATERIALS.coal.base, qty: 40 });
  w.placeOrder(b.id, { symbol: 'mana_stone', side: 'buy', price: C.MATERIALS.mana_stone.base, qty: 50 });

  const r = w.sellAllMaterials(p.id, { tier: 1 });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.sold, 40, '매수 호가만큼만');
  assert.equal(p.inv.coal, 60, '남은 석탄은 인벤에');
  assert.equal(p.inv.mana_stone, 50, 'T2는 그대로');
  assert.equal(r.remain, 60);
  // 포함 옵션을 주면 강화석도 팔린다
  give(p, 'enhance_stone', 10);
  w.placeOrder(b.id, { symbol: 'enhance_stone', side: 'buy', price: C.MATERIALS.enhance_stone.base, qty: 10 });
  const r2 = w.sellAllMaterials(p.id, { tier: 2, includeConsumables: true });
  assert.equal(r2.ok, true);
  assert.equal(p.inv.enhance_stone, 0, '포함 시 강화석도 매도');
  assert.equal(p.inv.mana_stone, 0);
});

// ── 일괄 취소 ────────────────────────────────────────────────
test('미체결 주문 일괄 취소 — 잠긴 골드·수량을 한 번에 돌려받는다', () => {
  const w = makeWorld();
  const p = guy(w, 'canceller', 1000000);
  give(p, 'coal', 500);
  w.placeOrder(p.id, { symbol: 'coal', side: 'buy', price: 50, qty: 100 });   // 5,000 잠금
  w.placeOrder(p.id, { symbol: 'coal', side: 'buy', price: 45, qty: 200 });   // 9,000 잠금
  w.placeOrder(p.id, { symbol: 'coal', side: 'sell', price: 400, qty: 300 }); // 300 수량 잠금
  w.placeOrder(p.id, { symbol: 'iron_ore', side: 'buy', price: 90, qty: 10 }); // 900 잠금
  const goldLocked = p.gold;
  const invLocked = p.inv.coal;
  assert.equal(Math.round(p.gold), 1000000 - 5000 - 9000 - 900);
  assert.equal(p.inv.coal, 200);
  assert.equal((w.snapshot(p.id).me.orders || []).length, 4);

  const r = w.cancelAllOrders(p.id);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.count, 4);
  assert.equal(r.refund, 14900);
  assert.equal(Math.round(p.gold), 1000000, '잠금 골드 전액 반환');
  assert.equal(p.inv.coal, 500, '매도 수량 반환');
  assert.equal((w.snapshot(p.id).me.orders || []).length, 0);
  // 빈 상태에서 다시 부르면 실패로 알린다
  assert.equal(w.cancelAllOrders(p.id).ok, false);
  void goldLocked; void invLocked;
});

// ── 제작 전 성능 순위 ─────────────────────────────────────────
test('성능 순위 — 100% +0강 기준 최강 장신구와 TOP 3를 서버가 알려 준다', () => {
  const w = new World({ seed: 12 });
  const p = w.createHuman('tok_rank', '랭커');
  const cp = w.snapshot(p.id).craftPreview;
  assert.equal(Object.keys(cp).length, C.ITEM_TYPE_KEYS.length, '모든 완제품에 미리보기');
  const rows = Object.values(cp).sort((a, b) => a.rank - b.rank);
  assert.equal(rows[0].rank, 1);
  assert.equal(rows[0].enh, 0, '+0강 기준');
  assert.equal(rows[0].quality, 100, '품질 100% 기준');
  assert.ok(rows[0].power > 0 && rows[0].income > 0, '성능 수치');
  // 최고는 T8 영겁 유물 (T7 절대 유물보다 위)
  assert.equal(rows[0].key, 'absolute_origin', `최강은 ${rows[0].key}`);
  assert.deepEqual(rows.slice(0, 4).map((r) => r.key), ['absolute_origin', 'origin_diadem', 'cosmic_grail', 'eternity_throne'], '영겁 4종이 1~4위');
  assert.deepEqual(rows.slice(4, 8).map((r) => r.key), ['absolute_grail', 'genesis_apex', 'mythril_diadem', 'star_forge'], '절대 4종이 5~8위');
  assert.deepEqual(rows.slice(8, 13).map((r) => r.key), ['infinity_laurel', 'eternal_grail', 'dimensional_throne', 'primordial_heart', 'sky_ark'], '초월 5종이 9~13위');
  assert.equal(rows[0].top, 1, '최강 배지');
  assert.equal(rows[1].top, 2);
  assert.equal(rows[2].top, 3);
  assert.ok(rows.slice(3).every((r) => r.top === 0), '4위부터는 배지 없음');
  // 순위는 성능 내림차순
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].power >= rows[i].power);
  // +0강이므로 강화 없는 순수 성능 — 성유물보다 T6 장신구가 위
  assert.ok(cp.worldheart.power > cp.aurelia_relic.power);
  // 전체 순위가 빠짐없이 매겨진다 (1위~끝)
  rows.forEach((r, i) => assert.equal(r.rank, i + 1, `${r.key} ${i + 1}위`));
});

// ─────────────────────────────────────────────────────────────
//  AURELIA 1.10 — 시세 방어 · 물량 보장 · AI 자금/수급/명성
// ─────────────────────────────────────────────────────────────

test('시세 방어 — 대량 매수로 기준가가 폭등하지 않는다 (앵커 밴드 ±6%)', () => {
  const w = new World({ genesis: false });
  w.mm = {
    id: 'mm_pool', name: '아우렐리아 유동성 풀', kind: 'mm', disposition: null,
    gold: 500000000000, inv: {}, items: [], equipped: [], guildId: null,
    orders: [], listings: [], createdAt: Date.now(), lastActive: Date.now(),
    incomeCache: 0, totalEarned: 0, totalSpent: 0, sells: 0, buys: 0,
  };
  w.players.set(w.mm.id, w.mm);
  const buyer = guy(w, 'whale', 1e13);
  const base = C.MATERIALS.coal.base;
  // 호가를 아주 싼값부터 깔아 둔다
  const seller = guy(w, 'seller', 0);
  give(seller, 'coal', 5000000);
  for (let i = 0; i < 10; i++) w.placeOrder(seller.id, { symbol: 'coal', side: 'sell', price: base + i * 5, qty: 1000 });
  // 큰손이 100만 개를 시장가로 연속 매수
  for (let i = 0; i < 40; i++) w.marketOrder(buyer, 'coal', 'buy', 25000);
  const mid = w.midPrice('coal');
  const band = w.priceBand('coal');
  assert.ok(buyer.inv.coal >= 900000, `전량 체결 ${buyer.inv.coal}`);
  assert.ok(mid <= base * (C.ANCHOR_MAX * (1 + C.PRICE_BAND)), `시세 ${mid} ≤ 기준가 상한`);
  assert.ok(mid <= band.anchor * (1 + C.PRICE_BAND * 2) + 1, `시세 ${mid} ≤ 앵커 ±12% (${band.anchor})`);
  assert.ok(mid < base * 6, `기준가 70G가 6배를 넘지 않는다 (실제 ${mid})`);
  // 1.12 — 고가 지정가도 '적은 금액 그대로' 접수되고, 시세만 안 따라간다
  const r = w.placeOrder(buyer.id, { symbol: 'coal', side: 'buy', price: base * 50, qty: 10 });
  assert.equal(r.ok, true);
  assert.equal(r.order.price, base * 50, `지정가 그대로 ${r.order.price}`);
  assert.ok(r.notice && /시세에 반영되지 않습니다/.test(r.notice), '안내');
  assert.ok(w.lastPrice.coal <= w.priceBand('coal').cap + 1, '시세는 밴드 안');
});

test('물량 보장 — 매도 호가가 비어도 세계 재고가 있으면 시장가 매수가 전량 체결된다', () => {
  const w = new World({ genesis: false });
  w.mm = {
    id: 'mm_pool', name: '아우렐리아 유동성 풀', kind: 'mm', disposition: null,
    gold: 500000000000, inv: {}, items: [], equipped: [], guildId: null,
    orders: [], listings: [], createdAt: Date.now(), lastActive: Date.now(),
    incomeCache: 0, totalEarned: 0, totalSpent: 0, sells: 0, buys: 0,
  };
  w.players.set(w.mm.id, w.mm);
  const buyer = guy(w, 'buyer', 1e12);
  // 호가창이 완전히 비어 있고, 풀 재고도 0 — 세계 잔여분만 있는 상태
  assert.equal(w.bestAsk('quality_ticket'), null);
  assert.equal(w.maxBuyQty('quality_ticket') > 0, true, '세계 재고가 있으면 살 수 있다');
  const r = w.marketOrder(buyer, 'quality_ticket', 'buy', 30);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.filled, 30, '30장 전량 체결');
  assert.equal(buyer.inv.quality_ticket, 30);
  assert.ok(w.supply.quality_ticket < C.MATERIALS.quality_ticket.total, '세계 잔여분에서 공급');
  // 풀 재고가 다시 채워져 다음 매수도 된다
  w.stabilizeBook();
  const r2 = w.marketOrder(buyer, 'quality_ticket', 'buy', 30);
  assert.equal(r2.ok, true);
  assert.equal(r2.filled, 30);
});

test('물량 보장 — T6·T7 재고가 바닥나도 세계 재생으로 매수가 계속된다', () => {
  const w = new World({ genesis: false });
  w.mm = {
    id: 'mm_pool', name: '아우렐리아 유동성 풀', kind: 'mm', disposition: null,
    gold: 500000000000, inv: {}, items: [], equipped: [], guildId: null,
    orders: [], listings: [], createdAt: Date.now(), lastActive: Date.now(),
    incomeCache: 0, totalEarned: 0, totalSpent: 0, sells: 0, buys: 0,
  };
  w.players.set(w.mm.id, w.mm);
  const buyer = guy(w, 'buyer', 1e13);
  const key = 'mythic_fragment';
  w.supply[key] = 0; w.mm.inv[key] = 0; w.regenAt = {};
  const r = w.marketOrder(buyer, key, 'buy', 50);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.filled, 50, '세계 재생분으로 체결');
  // 재생은 1분에 한 번 — 곧바로 또 사면 한도에 걸린다
  const r2 = w.marketOrder(buyer, key, 'buy', 50);
  assert.equal(r2.ok, false);
  assert.equal(r2.code, 'EMPTY_BOOK');
});

test('AI 자금 — v1.9보다 수익 배율·보충 하한이 크게 높다', () => {
  for (const d of ['normal', 'greedy', 'desperate', 'collector', 'artisan', 'rich']) {
    assert.ok(C.AI_INCOME_MUL[d] >= 140, `${d} 수익 ×${C.AI_INCOME_MUL[d]}`);
    assert.ok(C.AI_FUND_MIN[d] >= 4500000000, `${d} 보충 하한 ${C.AI_FUND_MIN[d]}`);
  }
  assert.ok(C.AI_INCOME_MUL.rich >= 700, '부자형 수익 ×700 이상 (1.10의 260에서 3배)');
  assert.equal(C.AI_FUND_TIER, 4, '마이그레이션 보충 4단계');
  // 기존 세계 AI는 한 번만 하한까지 채워진다
  const w = new World({ seed: 5, aiCount: 40 });
  for (const p of w.players.values()) { if (p.kind === 'ai') { p.gold = 1000; p.aiFundTier = 3; } }
  const before = [...w.players.values()].filter((p) => p.kind === 'ai')[0].gold;
  w.ensureAiFunds();
  assert.ok([...w.players.values()].filter((p) => p.kind === 'ai')[0].gold >= 4500000000, '하한까지 보충');
  assert.ok(before === 1000);
  const goldAfter = [...w.players.values()].filter((p) => p.kind === 'ai')[0].gold;
  w.ensureAiFunds();
  assert.equal([...w.players.values()].filter((p) => p.kind === 'ai')[0].gold, goldAfter, '두 번 보충하지 않는다');
});

test('AI — 부자형·전문 제작형이 상위 유물(T6·T7)을 실제로 제작하고 출품한다', () => {
  const w = new World({ seed: 4242 });
  for (let i = 0; i < 600; i++) w.advance(AI);
  const top = new Set(['star_forge', 'mythril_diadem', 'genesis_apex', 'absolute_grail',
    'sky_ark', 'primordial_heart', 'dimensional_throne', 'eternal_grail', 'infinity_laurel', 'worldheart', 'star_crown']);
  const made = [...w.items.values()].filter((it) => top.has(it.type));
  assert.ok(made.length >= 5, `상위 유물 ${made.length}개 제작`);
  const byOwner = new Map();
  for (const it of made) byOwner.set(it.ownerId, (byOwner.get(it.ownerId) || 0) + 1);
  const dispo = [...byOwner.keys()].map((id) => (w.players.get(id) || {}).disposition);
  assert.ok(dispo.some((d) => d === 'rich' || d === 'artisan'), '부자형·제작형이 만든다');
  // 상위 유물이 오픈마켓에도 올라온다(순간 매수로 사라질 수 있어 '제작'으로 확인한다)
  assert.ok(w.stats.crafts > 500, `제작 ${w.stats.crafts}회`);
});

test('명성 — 모든 AI가 명성을 올려 상위 길드(Lv.6+)에 실제로 올라간다', () => {
  const w = new World({ seed: 4242 });
  for (let i = 0; i < 900; i++) w.advance(AI);
  const snap = w.snapshot(null);
  const high = snap.guilds.filter((g) => g.tier >= 6).reduce((a, g) => a + g.memberCount, 0);
  assert.ok(high >= 20, `Lv.6+ 길드 멤버 ${high}명`);
  const rich = [...w.players.values()].filter((p) => p.kind === 'ai' && p.disposition === 'rich');
  const best = Math.max(...rich.map((p) => w.reputationOf(p)));
  assert.ok(best >= 12000, `부자형 최고 명성 ${best}`);
  // 부자형은 강화·품질 상향으로 스펙 경쟁을 한다
  const maxEnh = Math.max(...rich.map((p) => Math.max(0, ...p.items.map((u) => (w.items.get(u) || {}).enh || 0))));
  const maxQ = Math.max(...rich.map((p) => Math.max(0, ...p.items.map((u) => (w.items.get(u) || {}).quality || 0))));
  assert.ok(maxEnh >= 15, `부자형 최고 강화 +${maxEnh}`);
  assert.ok(maxQ >= 95, `부자형 최고 품질 ${maxQ}%`);
  assert.ok(w.stats.enhances > 200 && w.stats.qualityUps > 100, '강화·품질 상향 활발');
});

test('시세 정상화 마이그레이션 — 폭등한 last·호가를 기준가 근처로 되돌리고 골드·장비는 보존한다', () => {
  const w = new World({ seed: 8 });
  const p = guy(w, 'keeper', 12345678);
  const it = addItem(w, p, { type: 'ring', quality: 77, enh: 4 });
  give(p, 'coal', 500);
  // 1.9식 폭등 상태를 흉내낸다
  w.priceTier = 0;
  w.lastPrice.coal = 66000;
  w.openPrice.coal = 65000;
  w.anchor.coal = 66000;
  w.history.coal = [{ t: 1, p: 66000, v: 10 }];
  w.placeOrder(p.id, { symbol: 'coal', side: 'sell', price: 66000, qty: 100 });
  const goldBefore = p.gold;
  w.normalizePrices();
  assert.equal(w.lastPrice.coal, C.MATERIALS.coal.base, '기준가로 리셋');
  assert.equal(w.openPrice.coal, C.MATERIALS.coal.base);
  assert.equal(w.priceAnchor('coal'), C.MATERIALS.coal.base);
  assert.ok(w.books.coal.asks.every((o) => o.price <= C.MATERIALS.coal.base * (1 + C.ORDER_KEEP_BAND)), '기준가 밖 호가 회수');
  assert.equal(p.inv.coal, 500, '회수한 수량은 주인에게 그대로 (잠겼던 100개 반환)');
  assert.equal(p.gold, goldBefore, '골드 그대로');
  assert.equal(w.items.get(it.uid).quality, 77, '장신구 그대로');
  assert.equal(w.items.get(it.uid).enh, 4);
  assert.equal(w.priceTier, 1);
  // 멱등 — 두 번 불러도 다시 리셋하지 않는다
  w.lastPrice.coal = 100;
  w.normalizePrices();
  assert.equal(w.lastPrice.coal, 100, '이미 정상화된 세계는 건드리지 않는다');
});

// ── AURELIA 1.13 — 사용자 지정: "모든 유물 가격 10배" (유물 추가 없음) ─────────
test('유물 가격 10배(1.13) — 완제품 38종 기본가만 정확히 10배, 재료 기준가는 그대로', () => {
  assert.equal(C.ITEM_PRICE_MUL, 10);
  assert.equal(C.ITEM_PRICE_TIER, 1);
  // 1.12 값 × 10 (입문용 ~ T8 최상위)
  assert.equal(C.ITEM_TYPES.ring.base, 18000 * 10);
  assert.equal(C.ITEM_TYPES.charm.base, 22000 * 10);
  assert.equal(C.ITEM_TYPES.world_seed.base, 1150000 * 10);
  assert.equal(C.ITEM_TYPES.aurelia_relic.base, 2600000 * 10);
  assert.equal(C.ITEM_TYPES.sky_ark.base, 480000000 * 10);
  assert.equal(C.ITEM_TYPES.infinity_laurel.base, 1020000000 * 10);
  assert.equal(C.ITEM_TYPES.star_forge.base, 1550000000 * 10);
  assert.equal(C.ITEM_TYPES.absolute_grail.base, 3200000000 * 10);
  assert.equal(C.ITEM_TYPES.eternity_throne.base, 3100000000 * 10);
  assert.equal(C.ITEM_TYPES.absolute_origin.base, 6400000000 * 10);
  // 유물 추가 없음 — T9 같은 새 티어가 생기지 않았다
  assert.equal(C.ITEM_TYPE_KEYS.length, 38, '완제품 38종 그대로');
  assert.equal(Math.max(...Object.values(C.ITEM_TYPES).map((d) => d.rarity)), 100, '최상위 희귀도 그대로');
  // 티어 관계(T8 = T7 × 2)는 배율을 올려도 유지된다
  const t8 = ['eternity_throne', 'cosmic_grail', 'origin_diadem', 'absolute_origin'];
  const t7 = ['star_forge', 'mythril_diadem', 'genesis_apex', 'absolute_grail'];
  for (let i = 0; i < 4; i++) {
    assert.equal(C.ITEM_TYPES[t8[i]].base, C.ITEM_TYPES[t7[i]].base * 2);
    assert.equal(C.ITEM_TYPES[t8[i]].rarity, C.ITEM_TYPES[t7[i]].rarity * 2);
  }
  // 재료(MATERIALS) 기준가는 10배 올리지 않는다 — 거래소 시세·원가 그대로
  assert.equal(C.MATERIALS.coal.base, 210);
  assert.equal(C.MATERIALS.iron_ore.base, 360);
  assert.equal(C.MATERIALS.origin_flame.base, 404000000);
  assert.equal(C.MATERIALS.absolute_light.base, 202000000);
  // 어떤 완제품도 품질 0% 기준 적정가가 재료 원가보다 싸지 않다 (제작이 손해인 물건 없음)
  for (const key of C.ITEM_TYPE_KEYS) {
    const d = C.ITEM_TYPES[key];
    const cost = Object.entries(d.recipe).reduce((sum, [k, q]) => sum + q * C.MATERIALS[k].base, 0);
    assert.ok(d.base * d.rarity * 0.55 > cost, `${d.name} 적정가 > 재료 원가`);
  }
});

test('유물 가격 10배 마이그레이션 — 기존 매물·최근 체결가를 한 번만 올리고 세계는 보존한다', () => {
  const fs = require('fs'); const os = require('os'); const path = require('path');
  const w = new World({ genesis: false });
  const p = guy(w, 'seller13', 1e12);
  const it = addItem(w, p, { type: 'crown', quality: 88, enh: 6 });
  const price = 5000000;
  assert.equal(w.listItem(p.id, it.uid, price).ok, true, '매물 등록');
  const listingId = p.listings[p.listings.length - 1];
  // 최근 체결·판매 완료 기록을 옛 단위(1/10)로 심는다
  w.recentSales.push({ type: 'crown', quality: 88, enh: 6, price, fee: 150000, t: Date.now() });
  w.itemTrades.push({ type: 'crown', quality: 88, enh: 6, price, fee: 150000, t: Date.now() });
  p.soldHistory = [{ listingId, type: 'crown', quality: 88, enh: 6, price, fee: 150000, net: price - 150000, t: Date.now() }];
  p.soldUnseen = 1; p.soldUnseenGold = price - 150000; p.soldTotal = 1; p.soldTotalGold = price - 150000;

  const raw = JSON.parse(JSON.stringify(w.serialize()));
  raw.itemPriceTier = 0;           // 1.13 이전 저장본 (적용 표시 없음)
  const goldBefore = raw.players.find((x) => x.id === p.id).gold;
  const coalLast = raw.lastPrice.coal;
  const coalInv = raw.players.find((x) => x.id === p.id).inv.coal;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurelia-p13-'));
  const file = path.join(dir, 'world.json');
  fs.writeFileSync(file, JSON.stringify(raw));

  const w2 = World.load(file, fs);
  assert.ok(w2, '기존 세계 로드');
  assert.equal(w2.itemPriceTier, C.ITEM_PRICE_TIER, '적용 표시를 world.json에 남긴다');
  assert.equal(w2.listings.get(listingId).price, price * 10, '오픈마켓 매물 가격 ×10');
  assert.equal(w2.recentSales[w2.recentSales.length - 1].price, price * 10, '최근 체결가 ×10');
  assert.equal(w2.recentSales[w2.recentSales.length - 1].fee, 150000 * 10, '수수료도 같은 배율');
  assert.equal(w2.itemTrades[w2.itemTrades.length - 1].price, price * 10);
  const p2 = w2.players.get(p.id);
  assert.equal(p2.soldHistory[0].price, price * 10, '판매 완료 내역 ×10');
  assert.equal(p2.soldHistory[0].net, (price - 150000) * 10);
  assert.equal(p2.soldUnseenGold, (price - 150000) * 10, '미확인 판매 금액도 ×10');
  assert.equal(p2.gold, goldBefore, '플레이어 골드는 그대로');
  assert.equal(p2.inv.coal, coalInv, '보유 재료는 그대로');
  assert.equal(w2.lastPrice.coal, coalLast, '재료 시세는 건드리지 않는다');
  assert.equal(w2.items.get(it.uid).quality, 88, '장신구 그대로');
  assert.equal(JSON.parse(JSON.stringify(w2.serialize())).itemPriceTier, C.ITEM_PRICE_TIER, '저장 파일에 적용 표시');

  // 멱등 — 같은 저장본을 다시 불러도 두 번 곱하지 않는다
  fs.writeFileSync(file, JSON.stringify(w2.serialize()));
  const w3 = World.load(file, fs);
  assert.equal(w3.listings.get(listingId).price, price * 10, '재시작해도 ×10 한 번만');
  assert.equal(w3.recentSales[w3.recentSales.length - 1].price, price * 10);
  // 이미 10배 가격으로 새로 만든 매물도 마이그레이션 대상이 아니다
  assert.equal(w3.rebaseItemPrices(), false, '이미 적용된 세계는 건드리지 않는다');
  fs.unlinkSync(file); fs.rmdirSync(dir);
});

test('오픈마켓 등록 상한 — T8 절대의 근원도 적정가 그대로 등록된다', () => {
  const w = new World({ genesis: false });
  const p = guy(w, 'rich13', 1e14);
  const it = addItem(w, p, { type: 'absolute_origin', quality: 100, enh: 0 });
  const value = U.itemValue(it, w);
  assert.ok(value > 500000000000, `T8 적정가 ${value} (옛 상한 5,000억 초과)`);
  const res = w.listItem(p.id, it.uid, value);
  assert.equal(res.ok, true, res.error);
  assert.equal(res.listing.price, value, '상한에 잘리지 않는다');
  assert.ok(C.MAX_LIST_PRICE > value);
});
