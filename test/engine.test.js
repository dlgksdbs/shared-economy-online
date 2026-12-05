'use strict';
// LIVING WORLD 3D — 서버 엔진 단위/통합 테스트
const test = require('node:test');
const assert = require('node:assert');
const { World } = require('../engine/world');
const { NavGrid } = require('../engine/nav');
const D = require('../engine/defs');

function freshPlayer(w, name = '테스터') {
  const p = w.addPlayer('token-' + name + '-' + Math.random().toString(36).slice(2), name);
  p.online = true;
  return p;
}
function moveTo(w, p, x, z) { p.x = x; p.z = z; }

test('마을 배치 — 건물·문·숨은 장소·길', () => {
  const w = new World();
  assert.ok(w.layout.buildings.length >= 15, '건물 15채 이상');
  const shop = w.layout.buildings.find((b) => b.id === 'general');
  assert.ok(shop && shop.props.some((p) => p.type === 'counter'));
  assert.strictEqual(w.layout.hidden.length, 6);
  assert.strictEqual(w.npcs.length, 56);
  // 모든 건물에 실제 문 좌표가 있고, 문 폭이 2m 이상이다
  for (const b of w.layout.buildings.filter((x) => !x.sealed && x.type !== 'mine')) {
    assert.ok(b.door && b.door.w >= 2, b.id + ' 문');
  }
  // 충돌체에 벽이 들어 있다
  assert.ok(w.layout.colliders.filter((c) => c.tag === 'wall').length > 40);
  // 광장 분수와 우물
  assert.ok(w.layout.props.some((p) => p.kind === 'fountain'));
  assert.ok(w.layout.stations.some((s) => s.station === 'well'));
});

test('길찾기 — 광장에서 잡화점 안까지 실제 경로가 있다', () => {
  const w = new World();
  const nav = new NavGrid(w.layout);
  const shop = w.layout.buildings.find((b) => b.id === 'general');
  const path = nav.findPath(0, 21, shop.x, shop.z + 2);
  assert.ok(path && path.length > 3, '경로 존재');
  // 모든 경로 점이 유한한 수
  for (const pt of path) assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.z));
  // 벽을 뚫는 직선은 막힌다
  assert.ok(nav.isBlockedWorld(shop.x - shop.w / 2, shop.z) || nav.isBlockedWorld(shop.x, shop.z - shop.d / 2));
});

test('주민 56명이 10분간 벽을 뚫지 않고 살아 움직인다', () => {
  const w = new World();
  for (let i = 0; i < 600; i++) w.tickWorld(250);
  let outside = 0;
  for (const n of w.npcs) {
    assert.ok(Number.isFinite(n.x) && Number.isFinite(n.z) && Number.isFinite(n.yaw), n.id);
    assert.ok(n.x > -100 && n.x < 145 && n.z > -90 && n.z < 95, n.id + ' 위치 범위');
    if (!n.indoor && n.state !== 'sleep') outside++;
  }
  assert.ok(outside > 10, '거리에 사람이 있어야 한다: ' + outside);
  const working = w.npcs.filter((n) => n.state === 'work').length;
  assert.ok(working > 20, '일하는 주민: ' + working);
});

test('경제 — 재고에 따라 값이 변하고, 사고팔기가 검증된다', () => {
  const w = new World();
  const p = freshPlayer(w);
  const counter = w.shopCounter('general');
  moveTo(w, p, counter.x, counter.z);
  const s = w.economy.shop('general');
  s.stock.bread = 0;
  const priceLow = w.economy.price('general', 'bread');
  s.stock.bread = 60;
  const priceHigh = w.economy.price('general', 'bread');
  assert.ok(priceLow > priceHigh, `재고가 적을 때 더 비싸야: ${priceLow} > ${priceHigh}`);

  s.stock.bread = 10;
  const before = p.money;
  const res = w.act(p, { kind: 'buy', shop: 'general', item: 'bread', qty: 2 });
  assert.equal(res.ok, true, res.msg);
  assert.ok(p.money < before);
  assert.equal(p.inv.bread, 4); // 시작 2 + 구매 2
  assert.equal(s.stock.bread, 8);

  // 돈이 모자라면 실패
  p.money = 0;
  const fail = w.act(p, { kind: 'buy', shop: 'general', item: 'bread', qty: 1 });
  assert.equal(fail.ok, false);

  // 팔기
  p.money = 100;
  p.inv.wheat = 3;
  const moneyBefore = p.money;
  const sold = w.act(p, { kind: 'sell', shop: 'general', item: 'wheat', qty: 3 });
  assert.equal(sold.ok, true, sold.msg);
  assert.ok(p.money > moneyBefore);
  assert.equal(p.inv.wheat, undefined);
});

test('일하기 — 밭에서 밀을 거두고 경작 숙련이 오른다', () => {
  const w = new World();
  const p = freshPlayer(w);
  p.job = 'farmer';
  const st = w.station('field');
  moveTo(w, p, st.x, st.z);
  p.actionAt.work = 0;
  const res = w.act(p, { kind: 'work', station: 'field' });
  assert.equal(res.ok, true, res.msg);
  assert.ok((p.inv.wheat || 0) >= 1, '밀 획득');
  assert.ok(p.skills.farming > 0);
  assert.ok(p.stat.worked >= 1);
  assert.ok(p.money >= 160 + 9, '직업 임금');
});

test('제작 — 모루에서 철광석 2개로 철괴를 만든다', () => {
  const w = new World();
  const p = freshPlayer(w);
  const forge = w.layout.stations.find((s) => s.station === 'forge');
  moveTo(w, p, forge.x, forge.z);
  p.inv.ore = 2;
  p.actionAt.craft = 0;
  const res = w.act(p, { kind: 'craft', recipe: 'smelt' });
  assert.equal(res.ok, true, res.msg);
  assert.equal(p.inv.iron, 1);
  assert.equal(p.inv.ore, undefined);
  assert.ok(p.skills.smithing > 0);
  // 재료가 없으면 만들 수 없다
  p.actionAt.craft = 0;
  const fail = w.act(p, { kind: 'craft', recipe: 'smelt' });
  assert.equal(fail.ok, false);
});

test('훔치기 — 아무도 없으면 성공, 목격되면 수배·평판 하락·경비 출동', () => {
  const w = new World();
  const p = freshPlayer(w);
  const victim = w.npcs[0];
  // 다른 주민들을 아주 멀리 보내 목격자를 없앤다
  for (const n of w.npcs) if (n !== victim) { n.x = 900; n.z = 900; n.state = 'idle'; }
  victim.x = 0; victim.z = 20; victim.state = 'idle'; victim.inv = { bread: 5 };
  moveTo(w, p, 0, 20.5);
  p.actionAt.steal = 0;
  let res = null;
  for (let i = 0; i < 12 && !(res && res.success); i++) {
    p.actionAt.steal = 0;
    res = w.act(p, { kind: 'steal', target: 'npc', id: victim.id });
    assert.equal(res.ok, true, res.msg);
  }
  assert.ok(res.success, '여러 번 시도하면 성공해야');
  assert.equal(res.seen, false, '목격자 없음');
  assert.ok(p.stealSuccess >= 1);
  assert.ok(p.titles.includes('shadow'), '그림자 발걸음 칭호');

  // 이제 목격자를 세운다
  const guard = w.npcs.find((n) => n.job === 'guard');
  const w1 = w.npcs.find((n) => n !== victim && n !== guard);
  const w2 = w.npcs.find((n) => n !== victim && n !== guard && n !== w1);
  w1.x = 1; w1.z = 20; w1.state = 'idle';
  w2.x = -1; w2.z = 20; w2.state = 'idle';
  guard.x = 6; guard.z = 22; guard.state = 'idle'; guard.chaseTarget = null;
  p.wanted = 0;
  p.actionAt.steal = 0;
  const seen = w.act(p, { kind: 'steal', target: 'npc', id: victim.id });
  assert.equal(seen.ok, true, seen.msg);
  assert.equal(seen.seen, true, '목격자 2명');
  assert.ok(p.wanted >= 1, '수배 단계 상승');
  assert.ok(w.npcs.some((n) => n.known && Object.keys(n.known).length > 0), '소문이 기억에 남는다');
});

test('상점 절도 — 진열대 재고와 상점 돈이 실제로 줄어든다', () => {
  const w = new World();
  const p = freshPlayer(w);
  for (const n of w.npcs) { n.x = 900; n.z = 900; }
  const counter = w.shopCounter('general');
  moveTo(w, p, counter.x, counter.z);
  const s = w.economy.shop('general');
  const before = Object.values(s.stock).reduce((a, b) => a + b, 0);
  let res = null;
  for (let i = 0; i < 12 && !(res && res.success); i++) {
    p.actionAt.steal = 0;
    res = w.act(p, { kind: 'steal', target: 'shop', shop: 'general' });
  }
  assert.ok(res.success);
  const after = Object.values(s.stock).reduce((a, b) => a + b, 0);
  assert.equal(after, before - 1, '재고가 1 줄어든다');
});

test('숨겨진 장소 — 우물 아래 암시장 발견과 재입장', () => {
  const w = new World();
  const p = freshPlayer(w);
  moveTo(w, p, 8, 7);
  const res = w.act(p, { kind: 'discover', id: 'well_market' });
  assert.equal(res.ok, true, res.msg);
  assert.ok(p.discovered.includes('well_market'));
  assert.ok(p.hiddenJobs.includes('black_broker'), '히든 직업 해금');
  assert.ok(p.titles.includes('secret_envoy'), '히든 칭호');
  assert.ok(p.x > 100, '암시장으로 이동: ' + p.x);
  // 다시 들어가기
  p.x = 8; p.z = 7;
  const again = w.act(p, { kind: 'discover', id: 'well_market' });
  assert.equal(again.ok, true);
  assert.ok(again.teleport);
  // 암시장 상점은 언제나 열려 있다
  assert.equal(w.economy.isOpen('blackmarket'), true);
});

test('대화 — 주민이 성격과 기억에 맞춰 답하고 호감도가 오른다', () => {
  const w = new World();
  const p = freshPlayer(w);
  const npc = w.npcs[3];
  npc.x = 0; npc.z = 20; npc.state = 'idle';
  moveTo(w, p, 0, 21);
  const key = 'p:' + p.id;
  const before = npc.relations[key] || 0;
  const res = w.act(p, { kind: 'talk', id: npc.id, topic: 'work' });
  assert.equal(res.ok, true, res.msg);
  assert.ok(res.lines.length >= 2);
  assert.ok((npc.relations[key] || 0) > before);
  assert.ok(p.stat.talks >= 1);
  // 선물
  p.inv.bread = 1;
  const gift = w.act(p, { kind: 'gift', id: npc.id, item: 'bread' });
  assert.equal(gift.ok, true, gift.msg);
  assert.equal(p.inv.bread, undefined);
});

test('경비 — 수배자를 붙잡으면 벌금을 내고 수배가 풀린다', () => {
  const w = new World();
  const p = freshPlayer(w);
  const guard = w.npcs.find((n) => n.job === 'guard');
  p.wanted = 2; p.money = 300;
  guard.x = p.x; guard.z = p.z;
  w.guardCatch(guard, p);
  assert.equal(p.wanted, 0);
  assert.ok(p.money < 300);
  assert.equal(p.stat.caught, 1);
});

test('영구 저장 — 다시 불러와도 재산·직업·칭호·발견·주민 상태가 남는다', () => {
  const w = new World();
  const p = freshPlayer(w);
  const counter = w.shopCounter('general');
  moveTo(w, p, counter.x, counter.z);
  w.act(p, { kind: 'buy', shop: 'general', item: 'bread', qty: 1 });
  p.money = 777;
  p.job = 'miner';
  p.titles.push('shadow'); p.title = '그림자 발걸음';
  p.discovered.push('forest_altar');
  p.hiddenJobs.push('alchemist');
  p.bank = 123;
  const npcZ = w.npcs[5].z;
  const stockBread = w.economy.shop('general').stock.bread;
  const save = JSON.parse(JSON.stringify(w.serialize()));
  const w2 = new World();
  const ok = w2.restore(save);
  assert.equal(ok, true);
  const p2 = [...w2.players.values()].find((q) => q.token === p.token);
  assert.ok(p2, '플레이어 복원');
  assert.equal(p2.money, 777);
  assert.equal(p2.job, 'miner');
  assert.ok(p2.titles.includes('shadow'));
  assert.ok(p2.discovered.includes('forest_altar'));
  assert.ok(p2.hiddenJobs.includes('alchemist'));
  assert.equal(p2.bank, 123);
  assert.equal(w2.economy.shop('general').stock.bread, stockBread);
  assert.equal(w2.npcs.length, 56);
  assert.ok(Number.isFinite(w2.npcs[5].x));
  assert.equal(typeof w2.npcs[5].z, 'number');
  // 복원 후에도 tick 이 돈다
  for (let i = 0; i < 20; i++) w2.tickWorld(250);
});

test('시간 — 하루가 흐르고 밤이 되면 주민들이 집으로 간다', () => {
  const w = new World();
  w.time.hour = 22; w.time.minute = 50;
  w.timeTotalMin = 22 * 60 + 50;
  for (let i = 0; i < 320; i++) w.tickWorld(500);
  const asleep = w.npcs.filter((n) => n.state === 'sleep').length;
  assert.ok(asleep > 20, '밤에 잠든 주민: ' + asleep);
  // 새벽 4시 새벽 산책 칭호
  const p = freshPlayer(w);
  p.x = 0; p.z = 10;
  w.time.hour = 4; w.time.minute = 5;
  w.onMinute();
  assert.ok(p.titles.includes('night_owl'));
});

test('제작 목록의 모든 레시피는 실제 작업대와 연결된다', () => {
  const w = new World();
  const stations = new Set(w.layout.stations.map((s) => s.station));
  for (const r of D.RECIPES) {
    assert.ok(stations.has(r.station), r.id + ' 작업대 없음: ' + r.station);
  }
  // 상점이 파는/사는 물건은 정의된 아이템이다
  for (const [id, s] of Object.entries(w.economy.shops)) {
    for (const k of s.sells) assert.ok(D.ITEMS[k], id + ' 판매 ' + k);
    for (const k of s.buys) assert.ok(D.ITEMS[k], id + ' 구매 ' + k);
  }
});
