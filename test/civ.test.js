'use strict';
// 문명 엔진 검증 — 오래 돌려도 무너지지 않고, 스스로 자라고, 저장이 이어지는가.
const test = require('node:test');
const assert = require('node:assert');
const { CivWorld } = require('../engine/civ');
const D = require('../engine/civdefs');
const { Brain } = require('../engine/brain');

const TICKS_PER_DAY = 48; // 30×에서 100ms 틱 48번 = 하루

function runDays(w, days) {
  w.speed = 30;
  for (let d = 0; d < days; d++) for (let i = 0; i < TICKS_PER_DAY; i++) w.tick(100);
}

test('처음 세계 — 개척자와 모닥불, 넉넉한 씨앗', () => {
  const w = new CivWorld({ seed: 1 });
  assert.ok(w.population() >= 20 && w.population() <= 30, `인구 ${w.population()}`);
  assert.ok(w.buildings.filter((b) => b.built).length >= 6);
  assert.strictEqual(w.buildings[0].type, 'campfire');
  assert.ok(w.store.food > 50 && w.store.wood > 30);
  assert.strictEqual(w.age, 0);
  const names = new Set(w.agents.map((a) => a.name));
  assert.ok(names.size >= w.agents.length * 0.9, '이름이 겹치지 않게');
});

test('AI 뇌 — 성격이 다르면 판단도 다르고, 경험으로 조금씩 변한다', () => {
  const w = new CivWorld({ seed: 7 });
  const a = w.agents[0], b = w.agents[1];
  const inputs = [0.5, 0.4, 0.5, 0.1, 0.5, 0.5, 0.5];
  const ra = a.brain.think(inputs);
  const rb = b.brain.think(inputs);
  assert.ok(ra.hidden.length === 6 && ra.logits.length === 7);
  assert.ok(['gather', 'build', 'trade', 'steal', 'explore', 'chat', 'rest'].includes(ra.action));
  const before = JSON.stringify(a.brain.w2);
  a.brain.learn(ra.index, ra.hidden, 1);
  assert.notStrictEqual(JSON.stringify(a.brain.w2), before, '보상으로 가중치가 바뀐다');
  // 복원 왕복
  const restored = Brain.restore(JSON.parse(JSON.stringify(b.brain.serialize())), () => 0.5, b.pers);
  assert.deepStrictEqual(restored.w2, b.brain.w2.map((r) => r.map((x) => Math.round(x * 1000) / 1000)));
  assert.ok(ra.action !== undefined && rb.action !== undefined);
});

test('30×로 120일 — NaN 없이 자라고, 집과 시대가 늘어난다', () => {
  const w = new CivWorld({ seed: 20261205 });
  const startBuilt = w.buildings.filter((b) => b.built).length;
  const startPop = w.population();
  const t0 = Date.now();
  runDays(w, 120);
  const elapsed = Date.now() - t0;
  assert.ok(elapsed < 60000, `120일 시뮬레이션 ${elapsed}ms`);
  for (const a of w.agents) {
    assert.ok(Number.isFinite(a.x) && Number.isFinite(a.z), `좌표 NaN: ${a.name}`);
    assert.ok(a.x >= -90 && a.x <= 40 && a.z >= -95 && a.z <= 95);
    assert.ok(Number.isFinite(a.hunger) && a.hunger >= 0 && a.hunger <= 100);
    assert.ok(Number.isFinite(a.money));
  }
  assert.ok(w.population() >= startPop * 0.8, `인구 ${startPop} → ${w.population()}`);
  const built = w.buildings.filter((b) => b.built).length;
  assert.ok(built >= startBuilt + 8, `건물 ${startBuilt} → ${built}`);
  assert.ok(w.age >= 2, `시대 ${w.age}`);
  assert.ok(w.stats.births > 0, '출산이 있었다');
  assert.ok(w.stats.buildings >= startBuilt);
  assert.ok(w.tech > 30, `기술 ${w.tech}`);
  assert.ok(w.events.some((e) => e.kind === 'build'), '완공 기록');
  assert.ok(w.events.some((e) => e.kind === 'age'), '시대 상승 기록');
  assert.ok(w.events.length <= 320);
  // 자원이 음수로 새지 않는다
  for (const k of ['food', 'wood', 'stone', 'ore']) assert.ok(w.store[k] >= 0, `${k}=${w.store[k]}`);
});

test('문명의 사건들 — 건설·승급·혼인·출산·훔치기·유적 탐험', () => {
  const w = new CivWorld({ seed: 424242 });
  runDays(w, 160);
  assert.ok(w.stats.buildings >= 10, '건물');
  assert.ok(w.stats.promotions > 0, '승급');
  assert.ok(w.stats.marriages > 0, '혼인');
  assert.ok(w.stats.births > 0, '출산');
  assert.ok(w.stats.deaths > 0, '죽음(세대교체)');
  assert.ok(w.stats.thefts > 0, '훔치기');
  assert.ok(w.ruins.every((r) => r.discovered), '유적 탐험');
  assert.ok(w.stats.discoveries === 3);
  const family = w.agents.find((a) => a.spouseId && a.kids.length);
  if (family) {
    const spouse = w.agents.find((x) => x.id === family.spouseId);
    assert.ok(spouse, '배우자가 실제로 있다');
    assert.ok(family.kids.every((id) => w.agents.some((x) => x.id === id)));
  }
});

test('영구 저장 — 저장한 문명이 그대로 이어지고 계속 산다', () => {
  const w = new CivWorld({ seed: 9090 });
  runDays(w, 40);
  const data = JSON.parse(JSON.stringify(w.serialize()));
  const w2 = new CivWorld({ seed: 1 });
  assert.strictEqual(w2.restore(data), true);
  assert.strictEqual(w2.day, w.day);
  assert.strictEqual(w2.population(), w.population());
  assert.strictEqual(w2.buildings.length, w.buildings.length);
  assert.strictEqual(w2.age, w.age);
  assert.ok(w2.agents.some((a) => a.brain));
  runDays(w2, 10);
  assert.strictEqual(w2.day, w.day + 10);
  assert.ok(w2.population() > 0);
  assert.ok(w2.agents.every((a) => Number.isFinite(a.x)));
  // 잘못된 저장은 거부
  const w3 = new CivWorld({ seed: 2 });
  assert.strictEqual(w3.restore({ version: 'nope' }), false);
});

test('배속 0은 세계를 멈춘다', () => {
  const w = new CivWorld({ seed: 3 });
  const day = w.day, clock = w.clockMin;
  w.speed = 0;
  for (let i = 0; i < 100; i++) w.tick(100);
  assert.strictEqual(w.day, day);
  assert.strictEqual(w.clockMin, clock);
  w.speed = 1;
  w.tick(5000);
  assert.ok(w.clockMin > clock);
});
