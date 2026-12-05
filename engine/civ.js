'use strict';
// ─────────────────────────────────────────────────────────────────────────────
// 3D 문명 관찰자 시뮬레이션 — 세계 엔진
// 개척자들이 스스로 자원을 모으고, 집을 짓고, 가족을 이루며 문명을 키운다.
// 각 주민의 결정은 경량 신경망(engine/brain.js)이 내린다.
// ─────────────────────────────────────────────────────────────────────────────
const D = require('./civdefs');
const { Brain } = require('./brain');

const MIN = 1440;
const MAX_POP = 80;

function round1(v) { return Math.round(v * 10) / 10; }
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

class CivWorld {
  constructor(opts = {}) {
    this.version = D.VERSION;
    this.seed = opts.seed || 20260202;
    this._rngState = this.seed >>> 0;
    this.speed = 1;
    this.debug = !!opts.debug;
    this.layout = this.makeLayout();
    this.reset();
  }

  // ── 난수 ────────────────────────────────────────────────────────────────
  rand() {
    let t = (this._rngState = (this._rngState + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  rint(n) { return Math.floor(this.rand() * n); }
  chance(p) { return this.rand() < p; }
  pick(arr) { return arr[this.rint(arr.length)]; }
  range(a, b) { return a + this.rand() * (b - a); }

  // ── 지형 ────────────────────────────────────────────────────────────────
  makeLayout() {
    const L = {
      size: 190, plaza: 9, plots: [], fieldPlots: [],
      trees: [], rocks: [], ore: [], bushes: [], ruins: [],
      river: [], bridge: { x: 0, z: 0, angle: 0 },
    };
    for (let i = 0; i <= 14; i++) {
      const z = -105 + i * 15;
      L.river.push([34 + Math.sin(i * 0.62) * 5.0, z]);
    }
    for (const p of [[-26, -6], [-33, 8], [-22, 20], [-40, -18], [-44, 3], [-35, 26], [-50, -8], [-50, 16], [-56, -26], [-56, 28], [-60, -40], [-28, 40], [-62, 42], [-46, -42]]) {
      L.fieldPlots.push({ x: p[0], z: p[1], size: 6, rot: 1.35, used: null });
    }
    const nearField = (x, z, pad) => L.fieldPlots.some((p) => Math.hypot(p.x - x, p.z - z) < 7.5 + pad);
    const ring = (r, n, size, off) => {
      for (let i = 0; i < n; i++) {
        const ang = off + (i / n) * Math.PI * 2;
        const x = Math.sin(ang) * r, z = Math.cos(ang) * r;
        if (x > 24 || Math.hypot(x, z) < 11) continue;
        if (nearField(x, z, size)) continue;
        L.plots.push({ x: round1(x), z: round1(z), size, rot: ang + Math.PI, used: null });
      }
    };
    ring(14, 8, 2.8, 0.15);
    ring(23, 10, 3.2, 0.0);
    ring(34, 11, 3.8, 0.32);
    ring(47, 12, 4.4, 0.12);
    ring(60, 16, 5.0, 0.22);
    ring(72, 18, 5.4, 0.10);
    ring(84, 20, 6.0, 0.36);
    const nearPlot = (x, z, pad) => L.plots.concat(L.fieldPlots).some((p) => Math.hypot(p.x - x, p.z - z) < p.size + pad);
    const freeSpot = (minR, maxR, zmin, zmax, pad) => {
      for (let t = 0; t < 220; t++) {
        const x = this.range(-78, maxR);
        const z = this.range(zmin, zmax);
        if (Math.hypot(x, z) < minR) continue;
        if (x > 24) continue;
        if (nearPlot(x, z, pad)) continue;
        L.plots.forEach(() => {});
        return { x: round1(x), z: round1(z) };
      }
      return null;
    };
    let id = 1;
    for (let i = 0; i < 160; i++) {
      const p = freeSpot(17, 24, -88, 88, 1.2);
      if (p) L.trees.push({ id: id++, x: p.x, z: p.z, amt: 30, max: 30, kind: 'tree', scale: this.range(0.85, 1.45) });
    }
    for (let i = 0; i < 42; i++) {
      const p = freeSpot(22, 24, -78, -8, 1.6);
      if (p) L.rocks.push({ id: id++, x: p.x, z: p.z, amt: 40, max: 40, kind: 'rock', scale: this.range(0.8, 1.3) });
    }
    for (let i = 0; i < 28; i++) {
      const p = freeSpot(26, 24, -80, -10, 1.8);
      if (p) L.ore.push({ id: id++, x: p.x, z: p.z, amt: 90, max: 90, kind: 'ore', scale: this.range(0.9, 1.25) });
    }
    for (let i = 0; i < 32; i++) {
      const p = freeSpot(16, 24, -88, 88, 1.0);
      if (p) L.bushes.push({ id: id++, x: p.x, z: p.z, amt: 14, max: 14, kind: 'bush', scale: this.range(0.7, 1.1) });
    }
    L.ruins = [
      { id: 'ruin-1', x: -63, z: -54, discovered: false, name: '안개 숲의 석문' },
      { id: 'ruin-2', x: -67, z: 46, discovered: false, name: '마른 강바닥의 제단' },
      { id: 'ruin-3', x: 14, z: -76, discovered: false, name: '북쪽 언덕의 무덤' },
    ];
    L.bridge = { x: 34.5, z: 0, angle: 0.12 };
    return L;
  }

  // ── 초기화 ──────────────────────────────────────────────────────────────
  reset() {
    this.speed = 1;
    this.clockMin = 6 * 60;
    this.day = 1;
    this.age = 0;
    this.tech = 0;
    this.peakDev = 0;
    this.weather = 'clear';
    this.weatherAt = 0;
    this.agents = [];
    this.buildings = [];
    this.nodes = { tree: [], rock: [], ore: [], bush: [] };
    const src = { tree: 'trees', rock: 'rocks', ore: 'ore', bush: 'bushes' };
    for (const k of ['tree', 'rock', 'ore', 'bush']) this.nodes[k] = this.layout[src[k]].map((n) => ({ ...n }));
    this.ruins = this.layout.ruins.map((r) => ({ ...r }));
    this.store = { food: 150, wood: 95, stone: 55, ore: 14, gold: 30, tools: 5, goods: 6 };
    this.events = [];
    this.eventSeq = 0;
    this.nextId = 1;
    this.stats = { births: 0, deaths: 0, marriages: 0, thefts: 0, catches: 0, discoveries: 0, buildings: 0, promotions: 0 };
    this.graves = 0;
    this.relations = {}; // pair key → 호감도
    this.layout.plots.forEach((p) => { p.used = null; });
    this.layout.fieldPlots.forEach((p) => { p.used = null; });

    this.addBuilding('campfire', true, 0, 0);
    let placed = 0;
    for (const p of this.layout.plots) {
      if (placed >= 7) break;
      if (Math.hypot(p.x, p.z) <= 25 && p.size >= 2.8 && !p.used) { this.addBuilding('hut', true, p.x, p.z, p.rot, p); placed++; }
    }
    for (let i = 0; i < 22; i++) this.spawnAgent({ age: 19 + this.rint(23) });
    for (let i = 0; i < 3; i++) this.spawnAgent({ age: this.rint(12) });
    this.rebalanceJobs(true);
    this.pushEvent('founding', '스무 명 남짓한 개척자가 강가 언덕에 모닥불을 피웠다.', 0);
    this.lastDay = 1;
  }

  // ── 주민 ────────────────────────────────────────────────────────────────
  spawnAgent(opts = {}) {
    const sex = opts.sex || (this.chance(0.5) ? 'm' : 'f');
    const age = opts.age != null ? opts.age : 20;
    const pers = opts.pers || {
      dil: this.rand(), greed: this.rand(), soc: this.rand(), cur: this.rand(), brave: this.rand(),
    };
    const given = sex === 'm' ? this.pick(D.GIVEN_M) : this.pick(D.GIVEN_F);
    const a = {
      id: this.nextId++,
      name: this.pick(D.SURNAMES) + given,
      sex, age,
      bornDay: this.day - age,
      lifespan: 58 + this.rint(24),
      pers,
      look: {
        skin: this.pick(D.SKIN),
        hair: this.pick(D.HAIR),
        hairStyle: sex === 'f' ? this.pick(['long', 'bun', 'long', 'short']) : this.pick(['short', 'cap', 'short', 'bald']),
        shirt: this.pick(D.SHIRT),
        pants: this.pick(D.PANTS),
        height: sex === 'm' ? round1(this.range(1.66, 1.86)) : round1(this.range(1.54, 1.72)),
        build: this.pick(['slim', 'normal', 'normal', 'stout']),
      },
      brain: null,
      job: age < 16 ? 'child' : 'gatherer',
      workplace: null,
      skill: { gather: this.range(2, 12), farm: this.range(0, 8), build: this.range(0, 10), craft: this.range(0, 6), trade: this.range(0, 6), learn: this.range(0, 8), combat: this.range(0, 6) },
      money: Math.round(this.range(8, 40)),
      inv: { food: this.rint(2) },
      homeId: null,
      spouseId: null,
      parents: opts.parents || [],
      kids: [],
      rep: 50,
      wanted: false,
      jailUntil: 0,
      hunger: this.range(55, 85),
      energy: this.range(70, 100),
      social: this.range(50, 85),
      mood: 60,
      x: opts.x != null ? opts.x : round1(this.range(-6, 6)),
      z: opts.z != null ? opts.z : round1(this.range(-6, 6)),
      dir: this.range(0, 6.28),
      act: null,
      workLeft: 0,
      carry: null,
      target: null,
      memory: [],
      goal: this.pick(D.GOALS),
      alive: true,
      _reward: 0,
      _newLook: true,
    };
    if (age >= 16) a.brain = new Brain(() => this.rand(), pers);
    this.agents.push(a);
    return a;
  }

  aliveAgents() { return this.agents.filter((a) => a.alive); }
  adults() { return this.agents.filter((a) => a.alive && a.age >= 16 && a.age < 58); }
  population() { return this.agents.filter((a) => a.alive).length; }
  housingCap() {
    return this.buildings.reduce((s, b) => s + (b.built ? (D.BUILDING_DEFS[b.type].housing || 0) : 0), 0);
  }
  homeOf(a) { return a.homeId ? this.buildings.find((b) => b.id === a.homeId && b.built) : null; }
  storePos() {
    const s = this.buildings.find((b) => b.built && (b.type === 'storehouse' || b.type === 'market' || b.type === 'townhall'));
    return s ? { x: s.x, z: s.z } : this.buildings[0];
  }

  addBuilding(type, built, x, z, rot, plot) {
    const def = D.BUILDING_DEFS[type];
    const b = {
      id: this.nextId++, type, x: round1(x), z: round1(z), rot: rot ?? 0,
      built: !!built, progress: built ? 1 : 0,
      residents: [], workers: [], startedAt: this.clockMin,
    };
    if (plot) plot.used = b.id;
    this.buildings.push(b);
    if (type !== 'campfire') this.stats.buildings = this.buildings.filter((x2) => x2.built && x2.type !== 'campfire').length;
    return b;
  }

  // ── 시간 ────────────────────────────────────────────────────────────────
  tick(dtMs) {
    const speed = this.speed;
    if (!speed) return;
    const dt = Math.min(220, Math.max(0, dtMs));
    const clockMin = (dt / 1000) * 10 * speed; // 1×에서 1초 = 10분
    const step = (dt / 1000) * 2.2 * speed;    // 이동은 배속에 비례
    this.clockMin += clockMin;
    const newDay = Math.floor(this.clockMin / MIN);
    this.day = newDay + 1;
    for (const a of this.agents) {
      if (!a.alive) continue;
      try { this.updateAgent(a, clockMin, step); } catch (e) { if (this.debug) console.error('agent', a.id, e); }
    }
    if (this.day !== this.lastDay) { this.lastDay = this.day; try { this.newDay(); } catch (e) { if (this.debug) console.error('day', e); } }
    if (this.clockMin > this.weatherAt) this.changeWeather();
  }

  get hour() { return Math.floor((this.clockMin % MIN) / 60); }
  get minute() { return Math.floor(this.clockMin % 60); }
  isNight() { const h = this.hour; return h >= 21 || h < 6; }
  get season() { return D.SEASONS[(this.day - 1) % 4]; }

  changeWeather() {
    this.weatherAt = this.clockMin + 240;
    const r = this.rand();
    if (this.season === '겨울') this.weather = r < 0.42 ? 'snow' : r < 0.72 ? 'cloudy' : 'clear';
    else if (this.season === '여름') this.weather = r < 0.24 ? 'rain' : r < 0.44 ? 'cloudy' : 'clear';
    else this.weather = r < 0.2 ? 'rain' : r < 0.44 ? 'cloudy' : 'clear';
  }

  newDay() {
    // 나이
    const yearTick = this.day % 2 === 0;
    for (const a of this.agents) {
      if (!a.alive) continue;
      if (!yearTick) continue;
      a.age += 1;
      if (a.age === 16 && a.job === 'child') {
        a.brain = new Brain(() => this.rand(), a.pers);
        this.assignJob(a, 'gatherer');
        this.pushEvent('growth', `${a.name}이(가) 어른이 되었다.`, 0);
      }
      if (a.age >= 58 && a.job !== 'elder') this.assignJob(a, 'elder');
    }
    // 죽음
    for (const a of this.agents.slice()) {
      if (!a.alive) continue;
      let p = 0;
      if (a.age >= a.lifespan) p = 0.5;
      else if (a.age >= a.lifespan - 6) p = 0.02;
      else p = 0.0006;
      if (this.chance(p)) this.die(a, a.age >= a.lifespan ? '나이가 들었다' : '병을 앓았다');
    }
    // 출산
    for (const a of this.agents.slice()) {
      if (!a.alive || a.sex !== 'f' || !a.spouseId) continue;
      const pop = this.population();
      const fertileTo = pop < 30 ? 46 : 42;
      if (a.age < 18 || a.age > fertileTo) continue;
      if (pop >= Math.min(MAX_POP, this.housingCap() + 3)) continue;
      if (this.store.food < (pop < 30 ? 12 : 25)) continue;
      const sp = this.agents.find((x) => x.id === a.spouseId);
      if (!sp || !sp.alive) continue;
      if (this.chance(pop < 30 ? 0.42 : 0.3)) this.birth(a, sp);
    }
    // 탐욕스러운 주민은 가끔 유혹을 느낀다 (경제가 마르면 더 자주)
    for (const a of this.agents) {
      if (!a.alive || a.age < 16) continue;
      if (a.pers.greed < 0.7 || a.money > 70) continue;
      if (this.day - (a.lastTheft || -9) < 5) continue;
      if (this.store.food < 60 && this.store.gold < 60) continue;
      if (this.chance(0.12 + a.pers.greed * 0.1)) a._tempted = this.day;
    }
    // 관계·집 정리
    this.rebalanceJobs();
    this.checkAge();
    this.chooseBuild();
    // 자연 회복
    for (const n of this.nodes.bush) n.amt = Math.min(n.max, n.amt + 1.5);
    for (const n of this.nodes.tree) n.amt = Math.min(n.max, n.amt + 2.3);
    for (const n of this.nodes.ore) n.amt = Math.min(n.max, n.amt + 0.5);
    if (this.store.food > 260) this.store.food = 260 + (this.store.food - 260) * 0.88;
    const libs = this.buildings.filter((b) => b.built && (b.type === 'library' || b.type === 'townhall')).length;
    const shrines = this.buildings.filter((b) => b.built && b.type === 'shrine').length;
    this.tech += libs * 0.5 + shrines * 0.15;
    // 사건 정리
    if (this.events.length > 260) this.events.splice(0, this.events.length - 260);
  }

  // ── 주민 갱신 ───────────────────────────────────────────────────────────
  updateAgent(a, clockMin, step) {
    if (a.jailUntil > this.clockMin) {
      a.act = { kind: 'jail' };
      a.moving = false;
      return;
    }
    if (a.jailUntil) { a.jailUntil = 0; a.act = null; a.wanted = false; }
    const hours = clockMin / 60;
    if (a.act && a.act.kind === 'sleep') {
      if (a.act.type === 'move' && a.target) {
        if (this.moveTo(a, a.target.x, a.target.z, step)) { a.act = { kind: 'sleep' }; a.moving = false; }
        return;
      }
      a.moving = false;
      a.energy = Math.min(100, a.energy + 5.5 * hours);
      a.hunger = Math.max(0, a.hunger - 0.25 * hours);
      if (!this.isNight() && this.hour >= 6 && a.energy > 45) a.act = null;
      return;
    }
    a.hunger = Math.max(0, a.hunger - 0.9 * hours);
    a.energy = Math.max(0, a.energy - (a.act && a.act.kind === 'work' ? 1.35 : 0.75) * hours);
    a.social = Math.max(0, a.social - 0.32 * hours);
    a.mood = clamp(a.mood + (a.hunger < 25 || a.energy < 20 ? -0.02 * hours : 0.004 * hours), 0, 100);

    if (a.hunger < 36 && this.store.food >= 2) {
      this.store.food -= 2;
      a.hunger = Math.min(100, a.hunger + 44);
    }

    if (a.act && a.act.type === 'move' && a.target) {
      if (this.moveTo(a, a.target.x, a.target.z, step)) this.onArrive(a);
      return;
    }
    if (a.act && a.act.type === 'work') {
      a.moving = false;
      a.workLeft -= clockMin;
      if (a.workLeft <= 0) this.finishWork(a);
      return;
    }
    if (!a.act) this.decide(a);
  }

  moveTo(a, tx, tz, step) {
    const dx = tx - a.x, dz = tz - a.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.35) { a.moving = false; return true; }
    if (step <= 0) return false;
    const k = Math.min(1, step / d);
    a.x += dx * k;
    a.z += dz * k;
    a.dir = Math.atan2(dx, dz);
    a.moving = true;
    // 강 쪽으로는 들어가지 않는다
    if (a.x > 29) a.x = 29;
    if (a.x < -86) a.x = -86;
    if (a.z < -92) a.z = -92;
    if (a.z > 92) a.z = 92;
    return false;
  }

  // ── 의사결정 ────────────────────────────────────────────────────────────
  decide(a) {
    if (a.age < 16) return this.childDecide(a);
    if (a.job === 'guard' && this.chaseSuspect(a)) return;
    if (a._tempted === this.day) { a._tempted = 0; return this.startSteal(a); }
    if (a.energy < 14) return this.startRest(a);
    if (this.isNight() && a.job !== 'guard') return this.startSleep(a);
    if (a.job === 'elder') {
      if (this.chance(0.45)) return this.startChat(a);
      return this.startRest(a);
    }
    if (!a.brain) a.brain = new Brain(() => this.rand(), a.pers);
    const inputs = [
      clamp(a.hunger / 100, 0, 1),
      clamp(1 - a.energy / 100, 0, 1),
      a.pers.greed,
      this.dangerFor(a),
      a.pers.cur,
      clamp(a.pers.soc * 0.6 + (1 - a.social / 100) * 0.4, 0, 1),
      clamp(1 - a.money / 90, 0, 1),
    ];
    const canSteal = (this.store.food > 60 || this.store.gold > 60) && a.money < 90 && this.day - (a.lastTheft || -9) >= 4;
    const masks = {
      gather: 1,
      build: this.buildings.some((b) => !b.built) ? 1 : 0.04,
      trade: this.buildings.some((b) => b.built && b.type === 'market') ? 1 : 0.03,
      steal: canSteal ? 0.06 + a.pers.greed * 0.55 : 0.003,
      explore: this.age >= 1 && this.ruins.some((r) => !r.discovered) ? 0.85 : 0.01,
      chat: this.aliveAgents().length > 2 ? 0.8 + a.pers.soc * 0.2 : 0.1,
      rest: clamp(1.3 - a.energy / 100, 0.05, 1),
    };
    const res = a.brain.think(inputs, masks);
    a._lastBrain = res;
    this.startAction(a, res.action);
  }

  dangerFor(a) {
    if (a.wanted) return 0.8;
    const bad = this.events.slice(-6).filter((e) => e.kind === 'theft' || e.kind === 'raid').length;
    return clamp((this.isNight() ? 0.25 : 0.08) + bad * 0.06, 0, 1);
  }

  canAfford(def) {
    if (!def) return true;
    for (const [k, v] of Object.entries(def.cost || {})) if ((this.store[k] || 0) < v) return false;
    return true;
  }

  nearestNode(kind, a) {
    let best = null, bd = Infinity;
    for (const n of this.nodes[kind]) {
      if (n.amt <= 0.5) continue;
      const d = Math.hypot(n.x - a.x, n.z - a.z);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  nearestBuilding(type, a) {
    let best = null, bd = Infinity;
    for (const b of this.buildings) {
      if (!b.built || b.type !== type) continue;
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  startAction(a, action) {
    switch (action) {
      case 'build': {
        const site = this.nearestSite(a);
        if (site) {
          a.act = { kind: 'build', type: 'move', bid: site.id };
          a.target = { x: site.x + this.range(-1.2, 1.2), z: site.z + this.range(-1.2, 1.2) };
          return;
        }
        return this.startGather(a);
      }
      case 'trade': {
        const m = this.nearestBuilding('market', a);
        if (m) {
          a.act = { kind: 'trade', type: 'move', bid: m.id };
          a.target = { x: m.x + this.range(-2, 2), z: m.z + this.range(-2, 2) };
          return;
        }
        return this.startGather(a);
      }
      case 'steal': return this.startSteal(a);
      case 'explore': {
        if (this.age < 1) return this.startGather(a);
        const ruin = this.ruins.filter((r) => !r.discovered).sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z))[0];
        if (ruin) {
          a.act = { kind: 'explore', type: 'move', ruin: ruin.id };
          a.target = { x: ruin.x + this.range(-1.5, 1.5), z: ruin.z + this.range(-1.5, 1.5) };
          a.memory.unshift({ d: this.day, h: this.hour, t: `${ruin.name} 쪽으로 길을 나섰다` });
          this.trimMemory(a);
          return;
        }
        return this.startGather(a);
      }
      case 'chat': return this.startChat(a);
      case 'rest': return this.startRest(a);
      default: return this.startGather(a);
    }
  }

  startGather(a) {
    let kind;
    if (a.job === 'woodcutter') kind = 'tree';
    else if (a.job === 'miner') kind = (this.store.ore < 55 && this.nearestNode('ore', a)) ? 'ore' : 'rock';
    else if (a.job === 'farmer') {
      const f = this.nearestBuilding('farm', a);
      if (f) {
        a.act = { kind: 'farm', type: 'move', bid: f.id };
        a.target = { x: f.x + this.range(-2.5, 2.5), z: f.z + this.range(-2.5, 2.5) };
        return;
      }
    } else if (a.job === 'artisan') {
      const s = this.nearestBuilding('smithy', a);
      if (s) {
        a.act = { kind: 'forge', type: 'move', bid: s.id };
        a.target = { x: s.x + this.range(-1.4, 1.4), z: s.z + this.range(-1.4, 1.4) };
        return;
      }
    } else if (a.job === 'scholar') {
      const l = this.nearestBuilding('library', a);
      if (l) {
        a.act = { kind: 'study', type: 'move', bid: l.id };
        a.target = { x: l.x + this.range(-1.5, 1.5), z: l.z + this.range(-1.5, 1.5) };
        return;
      }
    } else if (a.job === 'innkeeper') {
      const inn = this.nearestBuilding('inn', a);
      if (inn) {
        a.act = { kind: 'inn', type: 'move', bid: inn.id };
        a.target = { x: inn.x + this.range(-1.5, 1.5), z: inn.z + this.range(-1.5, 1.5) };
        return;
      }
    }
    if (!kind) {
      const bush = this.nearestNode('bush', a);
      const tree = this.nearestNode('tree', a);
      const rock = this.nearestNode('rock', a);
      if (this.store.wood < 60 && tree) kind = 'tree';
      else if (this.store.food < 110 && bush) kind = 'bush';
      else if (this.store.wood < 140 && tree) kind = 'tree';
      else if (rock) kind = 'rock';
      else if (bush) kind = 'bush';
      else if (tree) kind = 'tree';
    }
    let node = kind ? this.nearestNode(kind, a) : null;
    if (!node) {
      for (const k of ['bush', 'tree', 'rock', 'ore']) { node = this.nearestNode(k, a); if (node) { kind = k; break; } }
    }
    if (!node) return this.startRest(a);
    a.act = { kind: 'gather', type: 'move', nodeKind: kind, nodeId: node.id };
    a.target = { x: node.x + this.range(-0.8, 0.8), z: node.z + this.range(-0.8, 0.8) };
  }

  startChat(a) {
    const others = this.aliveAgents().filter((o) => o.id !== a.id && !o.wanted && o.age >= 12);
    if (!others.length) return this.startRest(a);
    let best = null, bd = Infinity;
    for (const o of others) {
      const d = Math.hypot(o.x - a.x, o.z - a.z);
      if (d < bd) { bd = d; best = o; }
    }
    let dx = a.x - best.x, dz = a.z - best.z;
    const d = Math.hypot(dx, dz) || 1;
    a.act = { kind: 'chat', type: 'move', aid: best.id };
    a.target = { x: best.x + (dx / d) * 1.25, z: best.z + (dz / d) * 1.25 };
  }

  startRest(a) {
    const home = this.homeOf(a);
    const p = home || this.buildings[0];
    a.act = { kind: 'rest', type: 'move' };
    a.target = { x: p.x + this.range(-1.6, 1.6), z: p.z + this.range(-1.6, 1.6) };
  }

  startSleep(a) {
    const home = this.homeOf(a);
    const p = home || this.buildings[0];
    a.act = { kind: 'sleep', type: 'move' };
    a.target = { x: p.x + this.range(-1.0, 1.0), z: p.z + this.range(-1.0, 1.0) };
  }

  startSteal(a) {
    if (a.pers.greed < 0.35) return this.startGather(a);
    const sp = this.storePos();
    a.act = { kind: 'steal', type: 'move' };
    a.target = { x: sp.x + this.range(-1.2, 1.2), z: sp.z + this.range(-1.2, 1.2) };
  }

  childDecide(a) {
    if (this.isNight()) return this.startSleep(a);
    if (this.chance(0.55)) {
      const ang = this.rand() * Math.PI * 2, r = this.range(2, 9);
      a.act = { kind: 'play', type: 'move' };
      a.target = { x: Math.sin(ang) * r, z: Math.cos(ang) * r };
    } else if (this.chance(0.4)) {
      this.startChat(a);
    } else {
      this.startSleep(a);
    }
  }

  nearestSite(a) {
    let best = null, bd = Infinity;
    for (const b of this.buildings) {
      if (b.built) continue;
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  onArrive(a) {
    const act = a.act;
    if (!act) return;
    if (act.kind === 'gather') {
      const node = this.nodes[act.nodeKind].find((n) => n.id === act.nodeId);
      if (!node || node.amt <= 0.5) { a.act = null; return; }
      a.act = { kind: 'gather', type: 'work', nodeKind: act.nodeKind, nodeId: act.nodeId };
      a.workLeft = 100 + this.rint(70);
      return;
    }
    if (act.kind === 'deposit') {
      if (a.carry) {
        this.store[a.carry.kind] = (this.store[a.carry.kind] || 0) + a.carry.amt;
        a.money += 2;
        a.memory.unshift({ d: this.day, h: this.hour, t: `${this.nodeName(a.carry.kind)} ${a.carry.amt}개를 창고에 넣었다` });
        this.trimMemory(a);
        this.learn(a, 0.45);
        a.carry = null;
      }
      a.act = null;
      return;
    }
    if (act.kind === 'build') {
      const b = this.buildings.find((x) => x.id === act.bid);
      if (!b || b.built) { a.act = null; return; }
      a.act = { kind: 'build', type: 'work', bid: b.id };
      a.workLeft = 110;
      b.workers = b.workers.filter((id) => id !== a.id).concat(a.id).slice(-4);
      return;
    }
    if (act.kind === 'farm' || act.kind === 'forge' || act.kind === 'study' || act.kind === 'trade' || act.kind === 'inn') {
      a.act = { kind: act.kind, type: 'work', bid: act.bid };
      a.workLeft = act.kind === 'farm' ? 210 : act.kind === 'study' ? 220 : 150;
      return;
    }
    if (act.kind === 'explore') {
      a.act = { kind: 'explore', type: 'work', ruin: act.ruin };
      a.workLeft = 420;
      return;
    }
    if (act.kind === 'chat') {
      const o = this.agents.find((x) => x.id === act.aid);
      if (!o || !o.alive) { a.act = null; return; }
      a.act = { kind: 'chat', type: 'work', aid: o.id };
      a.workLeft = 55;
      a.target = null;
      return;
    }
    if (act.kind === 'steal') {
      a.act = { kind: 'steal', type: 'work' };
      a.workLeft = 30;
      return;
    }
    if (act.kind === 'rest') {
      a.act = { kind: 'rest', type: 'work' };
      a.workLeft = 140;
      return;
    }
    if (act.kind === 'sleep') {
      a.act = { kind: 'sleep' };
      return;
    }
    if (act.kind === 'chase') {
      const suspect = this.agents.find((x) => x.id === act.aid);
      if (suspect && suspect.alive && suspect.wanted && Math.hypot(suspect.x - a.x, suspect.z - a.z) < 4) {
        suspect.wanted = false;
        suspect.jailUntil = this.clockMin + 1440;
        suspect.act = { kind: 'jail' };
        suspect.rep = Math.max(0, suspect.rep - 8);
        this.pushEvent('arrest', `${a.name} 경비가 ${suspect.name}을(를) 붙잡아 갔다.`, suspect.x, suspect.z);
        a.rep = Math.min(100, a.rep + 8);
      }
      a.act = null;
      return;
    }
    if (act.kind === 'play') {
      a.act = { kind: 'play', type: 'work' };
      a.workLeft = 90 + this.rint(90);
      return;
    }
    a.act = null;
  }

  nodeName(kind) { return kind === 'tree' ? '나무' : kind === 'rock' ? '돌' : kind === 'ore' ? '광석' : '열매'; }

  finishWork(a) {
    const act = a.act;
    if (!act) return;
    const skillMax = (k) => a.skill[k] || 0;
    if (act.kind === 'gather') {
      const node = this.nodes[act.nodeKind].find((n) => n.id === act.nodeId);
      a.act = null;
      if (!node || node.amt <= 0.5) { a._reward = -0.1; return; }
      const base = node.kind === 'tree' ? 12 : node.kind === 'rock' ? 9 : node.kind === 'ore' ? 8 : 7;
      const mult = 1 + skillMax('gather') / 130 + this.age * 0.10;
      const take = Math.min(node.amt, Math.round(base * mult));
      node.amt -= take;
      a.carry = { kind: node.kind === 'bush' ? 'food' : node.kind === 'tree' ? 'wood' : node.kind === 'rock' ? 'stone' : 'ore', amt: take };
      a.skill.gather = Math.min(100, a.skill.gather + 0.45 * (1 + a.pers.dil));
      this.maybePromote(a, 'gather');
      const sp = this.storePos();
      a.act = { kind: 'deposit', type: 'move' };
      a.target = { x: sp.x + this.range(-1.5, 1.5), z: sp.z + this.range(-1.5, 1.5) };
      return;
    }
    if (act.kind === 'build') {
      const b = this.buildings.find((x) => x.id === act.bid);
      if (!b || b.built) { a.act = null; return; }
      const def = D.BUILDING_DEFS[b.type];
      const gain = (110 * (0.55 + skillMax('build') / 110)) / (def.time * 1.6);
      b.progress = Math.min(1, b.progress + gain);
      a.skill.build = Math.min(100, a.skill.build + 0.5 * (1 + a.pers.dil));
      this.maybePromote(a, 'build');
      a.money += 3;
      if (b.progress >= 1) this.completeBuilding(b, a);
      a.act = null;
      this.learn(a, 0.55);
      return;
    }
    if (act.kind === 'farm') {
      const f = this.buildings.find((x) => x.id === act.bid);
      if (!f || !f.built) { a.act = null; return; }
      const seasonMul = this.season === '여름' ? 1.25 : this.season === '가을' ? 1.45 : this.season === '겨울' ? 0.15 : 1.0;
      const weatherMul = this.weather === 'rain' ? 1.15 : this.weather === 'snow' ? 0.2 : 1;
      const amt = Math.round(5 * seasonMul * weatherMul * (1 + skillMax('farm') / 120 + this.age * 0.12));
      this.store.food += amt;
      a.skill.farm = Math.min(100, a.skill.farm + 0.55 * (1 + a.pers.dil));
      this.maybePromote(a, 'farm');
      a.money += 2;
      a.memory.unshift({ d: this.day, h: this.hour, t: `농장에서 곡식 ${amt}단을 거두었다` });
      this.trimMemory(a);
      this.learn(a, 0.5);
      a.act = null;
      return;
    }
    if (act.kind === 'forge') {
      if (this.store.tools < 55 && this.store.ore >= 1 && this.store.wood >= 1) {
        this.store.ore -= 1; this.store.wood -= 1;
        this.store.tools += 2; this.store.goods += 1;
        a.money += 5;
        a.skill.craft = Math.min(100, a.skill.craft + 0.6);
        this.maybePromote(a, 'craft');
        this.learn(a, 0.5);
      }
      a.act = null;
      return;
    }
    if (act.kind === 'study') {
      const gain = 2.4 * (1 + skillMax('learn') / 80) * (1 + this.age * 0.1);
      this.tech += gain;
      a.skill.learn = Math.min(100, a.skill.learn + 0.5);
      a.money += 3;
      this.maybePromote(a, 'learn');
      a.act = null;
      this.learn(a, 0.45);
      return;
    }
    if (act.kind === 'trade') {
      const sell = Math.min(this.store.goods, 2);
      if (sell > 0) {
        this.store.goods -= sell;
        this.store.gold += 9 * sell;
        a.money += 4;
        a.skill.trade = Math.min(100, a.skill.trade + 0.55);
        this.maybePromote(a, 'trade');
        this.learn(a, 0.5);
      }
      a.act = null;
      return;
    }
    if (act.kind === 'inn') {
      this.store.gold += 7;
      a.money += 3;
      a.act = null;
      return;
    }
    if (act.kind === 'explore') {
      const ruin = this.ruins.find((r) => r.id === act.ruin);
      a.act = null;
      if (!ruin || ruin.discovered) return;
      ruin.discovered = true;
      this.tech += 32;
      this.stats.discoveries += 1;
      a.rep = Math.min(100, a.rep + 18);
      a.skill.learn = Math.min(100, a.skill.learn + 4);
      a.memory.unshift({ d: this.day, h: this.hour, t: `${ruin.name}을(를) 발견했다!` });
      this.trimMemory(a);
      this.pushEvent('discovery', `${a.name}이(가) ${ruin.name}을(를) 발견해 고대의 지식을 얻었다.`, a.x, a.z);
      this.learn(a, 1);
      return;
    }
    if (act.kind === 'chat') {
      const o = this.agents.find((x) => x.id === act.aid);
      a.act = null;
      if (!o || !o.alive) return;
      a.social = Math.min(100, a.social + 22);
      o.social = Math.min(100, o.social + 18);
      a.mood = Math.min(100, a.mood + 2);
      const key = a.id < o.id ? `${a.id}-${o.id}` : `${o.id}-${a.id}`;
      this.relations[key] = (this.relations[key] || 0) + 1;
      const rel = this.relations[key];
      a.skill.trade = Math.min(100, a.skill.trade + 0.05);
      if (rel >= 5 && !a.spouseId && !o.spouseId && a.sex !== o.sex && a.age >= 18 && o.age >= 18 && a.age < 55 && o.age < 55) {
        if (this.chance(0.22)) this.marry(a, o);
      }
      if (this.chance(0.25)) {
        a.memory.unshift({ d: this.day, h: this.hour, t: `${o.name}와(과) 이야기를 나눴다` });
        this.trimMemory(a);
      }
      this.learn(a, 0.25);
      return;
    }
    if (act.kind === 'steal') {
      a.act = null;
      a.lastTheft = this.day;
      const takeGold = this.store.gold >= 12 && this.chance(0.6);
      const amt = takeGold ? 12 : Math.min(10, this.store.food);
      if (amt <= 0) return;
      if (takeGold) { this.store.gold -= amt; a.money += amt; }
      else { this.store.food -= amt; a.inv.food = (a.inv.food || 0) + 3; a.money += 3; }
      this.stats.thefts += 1;
      const witness = this.witnessTheft(a);
      if (witness) {
        a.rep = Math.max(0, a.rep - 28);
        a.wanted = true;
        this.stats.catches += 1;
        this.pushEvent('theft', `${a.name}이(가) 창고에서 ${takeGold ? '금화' : '식량'}을 훔치다 ${witness.name}에게 들켰다.`, a.x, a.z);
        a.memory.unshift({ d: this.day, h: this.hour, t: '도둑질이 들켰다' });
        this.trimMemory(a);
        this.learn(a, -1);
      } else {
        this.pushEvent('theft', `창고에서 ${takeGold ? '금화' : '식량'}이(가) 조금 사라졌다. 아무도 보지 못했다.`, a.x, a.z);
        this.learn(a, 0.3);
      }
      return;
    }
    if (act.kind === 'rest') {
      a.energy = Math.min(100, a.energy + 38);
      a.social = Math.min(100, a.social + 4);
      a.act = null;
      return;
    }
    if (act.kind === 'play') {
      a.social = Math.min(100, a.social + 10);
      a.mood = Math.min(100, a.mood + 3);
      a.act = null;
      return;
    }
    a.act = null;
  }

  learn(a, reward) {
    if (a.brain && a._lastBrain) a.brain.learn(a._lastBrain.index, a._lastBrain.hidden, reward);
    a._lastBrain = null;
  }

  trimMemory(a) { if (a.memory.length > 6) a.memory.length = 6; }

  witnessTheft(a) {
    const guards = this.aliveAgents().filter((o) => o.job === 'guard');
    for (const g of guards) if (Math.hypot(g.x - a.x, g.z - a.z) < 26 && this.chance(0.65)) return g;
    const near = this.aliveAgents().filter((o) => o.id !== a.id && !o.wanted && Math.hypot(o.x - a.x, o.z - a.z) < 9);
    if (near.length && this.chance(0.35)) return near[0];
    return null;
  }

  chaseSuspect(guard) {
    const suspects = this.aliveAgents().filter((o) => o.wanted);
    if (!suspects.length) return false;
    let best = null, bd = Infinity;
    for (const s of suspects) {
      const d = Math.hypot(s.x - guard.x, s.z - guard.z);
      if (d < bd) { bd = d; best = s; }
    }
    if (!best) return false;
    guard.act = { kind: 'chase', type: 'move', aid: best.id };
    guard.target = { x: best.x, z: best.z };
    return true;
  }

  completeBuilding(b, builder) {
    b.built = true;
    b.progress = 1;
    const def = D.BUILDING_DEFS[b.type];
    this.stats.buildings = this.buildings.filter((x) => x.built && x.type !== 'campfire').length;
    this.pushEvent('build', `${def.name}이(가) 완성되었다.`, b.x, b.z);
    if (builder) {
      builder.memory.unshift({ d: this.day, h: this.hour, t: `${def.name}을(를) 완성했다` });
      this.trimMemory(builder);
      builder.rep = Math.min(100, builder.rep + 6);
    }
    if (def.housing) this.assignHomes();
    this.rebalanceJobs(true);
    this.checkAge();
    this.chooseBuild();
  }

  // ── 건설 계획 ───────────────────────────────────────────────────────────
  chooseBuild() {
    if (this.buildings.some((b) => !b.built)) return;
    const needHouse = this.population() + 2 > this.housingCap();
    const farms = this.buildings.filter((b) => b.built && b.type === 'farm').length;
    const needFarm = farms * 2 < Math.max(2, this.adults().length * 0.25) && farms < 4;
    let candidates = [];
    if (needHouse) candidates.push(this.age >= 1 ? 'house' : 'hut');
    if (needFarm) candidates.push('farm');
    const unlocked = D.AGE_UNLOCK[D.AGE_DEFS[this.age].key] || [];
    const counts = {};
    for (const b of this.buildings) if (b.type !== 'campfire') counts[b.type] = (counts[b.type] || 0) + 1;
    const plan = ['well', 'storehouse', 'house', 'shrine', 'smithy', 'watchtower', 'inn', 'market', 'library', 'house', 'townhall', 'monument', 'house', 'house'];
    for (const t of plan) {
      if (!unlocked.includes(t)) continue;
      const cap = t === 'house' ? 20 : t === 'monument' ? 1 : 2;
      if ((counts[t] || 0) < cap) { candidates.push(t); break; }
    }
    if (!candidates.length) candidates.push('house');
    for (const t of candidates) {
      const def = D.BUILDING_DEFS[t];
      if (!this.canAfford(def)) continue;
      const pool = def.field ? this.layout.fieldPlots : this.layout.plots;
      const farms = this.buildings.filter((b) => b.type === 'farm');
      const spot = pool.filter((p) => !p.used && p.size >= def.radius + 0.4
        && (!def.field || farms.every((f) => Math.hypot(f.x - p.x, f.z - p.z) > 9.5))
        && this.buildings.every((b) => b.type === 'campfire' || Math.hypot(b.x - p.x, b.z - p.z) > 6.5))
        .sort((p, q) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z))[0];
      if (!spot) continue;
      for (const [k, v] of Object.entries(def.cost)) this.store[k] -= v;
      const b = this.addBuilding(t, false, spot.x, spot.z, spot.rot, spot);
      this.queuedType = t;
      this.pushEvent('plan', `${def.name} 공사를 시작했다.`, b.x, b.z);
      return b;
    }
    return null;
  }

  // ── 직업 ────────────────────────────────────────────────────────────────
  assignJob(a, job) {
    if (!D.JOB_DEFS[job]) return;
    a.job = job;
    a.workplace = null;
    if (job === 'farmer') { const f = this.buildings.find((b) => b.built && b.type === 'farm' && (b.workers || []).length < 3); if (f) { a.workplace = f.id; f.workers = (f.workers || []).concat(a.id); } }
    if (job === 'artisan') { const f = this.buildings.find((b) => b.built && b.type === 'smithy'); if (f) a.workplace = f.id; }
    if (job === 'scholar') { const f = this.buildings.find((b) => b.built && b.type === 'library'); if (f) a.workplace = f.id; }
    if (job === 'merchant') { const f = this.buildings.find((b) => b.built && b.type === 'market'); if (f) a.workplace = f.id; }
    if (job === 'guard') { const f = this.buildings.find((b) => b.built && b.type === 'watchtower'); if (f) a.workplace = f.id; }
    if (job === 'innkeeper') { const f = this.buildings.find((b) => b.built && b.type === 'inn'); if (f) a.workplace = f.id; }
  }

  rebalanceJobs(force) {
    const adults = this.aliveAgents().filter((a) => a.age >= 16 && a.age < 58 && !a.wanted);
    if (!adults.length) return;
    const built = (t) => this.buildings.filter((b) => b.built && b.type === t).length;
    const want = {
      farmer: Math.min(built('farm') * 2, Math.floor(adults.length * 0.45)),
      artisan: Math.min(built('smithy') * 2, 4),
      scholar: Math.min(built('library') * 2, 6),
      merchant: Math.min(built('market') * 2, 4),
      guard: Math.min(built('watchtower') * 1 + 1, 3),
      innkeeper: Math.min(built('inn'), 2),
      builder: Math.min(6, Math.max(2, Math.floor(adults.length * 0.2))),
      explorer: this.ruins.some((r) => !r.discovered) ? 1 : 0,
    };
    const jobs = { farmer: [], artisan: [], scholar: [], merchant: [], guard: [], innkeeper: [], builder: [], explorer: [], gatherer: [], woodcutter: [], miner: [] };
    for (const a of adults) {
      if (a.job === 'elder' || a.job === 'child') { if (a.age < 58) a.job = 'gatherer'; else continue; }
      if (jobs[a.job]) jobs[a.job].push(a);
    }
    const move = (from, to, n) => {
      for (let i = 0; i < n && jobs[from].length; i++) {
        const a = jobs[from].pop();
        this.assignJob(a, to);
        jobs[to].push(a);
      }
    };
    for (const job of ['farmer', 'artisan', 'scholar', 'merchant', 'guard', 'innkeeper', 'builder', 'explorer']) {
      if (jobs[job].length < want[job]) {
        // 남는 일반 노동자에서 충원
        while (jobs[job].length < want[job]) {
          const src = ['gatherer', 'woodcutter', 'miner', 'builder'].find((s) => s !== job && jobs[s] && jobs[s].length > (s === 'builder' ? 1 : 0));
          if (!src) break;
          const a = jobs[src].pop();
          this.assignJob(a, job);
          jobs[job].push(a);
        }
      } else if (jobs[job].length > want[job]) {
        move(job, 'gatherer', jobs[job].length - want[job]);
      }
    }
    // 남은 이들을 자원 사정에 맞게
    const rest = jobs.gatherer.concat(jobs.woodcutter, jobs.miner);
    const n = rest.length;
    const woodN = this.store.wood < 90 ? Math.ceil(n * 0.4) : Math.ceil(n * 0.2);
    const stoneN = this.store.stone < 80 ? Math.ceil(n * 0.3) : Math.ceil(n * 0.15);
    let i = 0;
    for (const a of rest) {
      const job = i < woodN ? 'woodcutter' : i < woodN + stoneN ? 'miner' : 'gatherer';
      if (a.job !== job) this.assignJob(a, job);
      i++;
    }
  }

  maybePromote(a, track) {
    const skill = a.skill[track] || 0;
    const job = a.job;
    if (!D.PROMOTIONS[job]) return;
    const lv = skill >= 62 ? 2 : skill >= 30 ? 1 : 0;
    const curLv = a.jobLevel || 0;
    if (lv > curLv) {
      a.jobLevel = lv;
      a.rep = Math.min(100, a.rep + 4);
      a.memory.unshift({ d: this.day, h: this.hour, t: `${D.PROMOTIONS[job][lv]}으로 인정받았다` });
      this.trimMemory(a);
      this.stats.promotions += 1;
      this.pushEvent('promotion', `${a.name}이(가) ${D.PROMOTIONS[job][lv]}이(가) 되었다.`, a.x, a.z);
    }
  }

  jobLabel(a) {
    if (!a) return '';
    const p = D.PROMOTIONS[a.job] || [D.JOB_DEFS[a.job]?.label || '주민'];
    const lv = a.jobLevel || 0;
    return p[Math.min(lv, p.length - 1)] || p[0];
  }

  // ── 가족 ────────────────────────────────────────────────────────────────
  assignHomes() {
    const slots = [];
    for (const b of this.buildings) {
      if (!b.built) continue;
      const cap = D.BUILDING_DEFS[b.type].housing || 0;
      for (let i = (b.residents || []).length; i < cap; i++) slots.push(b);
    }
    for (const a of this.aliveAgents()) {
      if (a.homeId) {
        const home = this.buildings.find((b) => b.id === a.homeId);
        if (!home || !home.built || !(home.residents || []).includes(a.id)) {
          if (home) home.residents = home.residents || [];
          a.homeId = null;
        } else continue;
      }
      if (!slots.length) continue;
      const home = slots.shift();
      a.homeId = home.id;
      home.residents = home.residents || [];
      home.residents.push(a.id);
    }
  }

  marry(a, b) {
    a.spouseId = b.id; b.spouseId = a.id;
    a.rep = Math.min(100, a.rep + 6); b.rep = Math.min(100, b.rep + 6);
    if (!a.homeId) a.homeId = b.homeId;
    if (!b.homeId) b.homeId = a.homeId;
    this.stats.marriages += 1;
    a.memory.unshift({ d: this.day, h: this.hour, t: `${b.name}와(과) 혼인했다` });
    b.memory.unshift({ d: this.day, h: this.hour, t: `${a.name}와(과) 혼인했다` });
    this.trimMemory(a); this.trimMemory(b);
    this.pushEvent('marriage', `${a.name}와(과) ${b.name}이(가) 부부가 되었다.`, a.x, a.z);
  }

  birth(mother, father) {
    if (this.population() >= MAX_POP) return null;
    const sex = this.chance(0.5) ? 'm' : 'f';
    const child = this.spawnAgent({
      age: 0, sex,
      parents: [mother.id, father.id],
      x: mother.x + this.range(-1, 1), z: mother.z + this.range(-1, 1),
      pers: { dil: this.rand(), greed: this.rand(), soc: this.rand(), cur: this.rand(), brave: this.rand() },
    });
    child.name = mother.name[0] + (sex === 'm' ? this.pick(D.GIVEN_M) : this.pick(D.GIVEN_F));
    child.homeId = mother.homeId;
    if (child.homeId) {
      const h = this.buildings.find((b) => b.id === child.homeId);
      if (h) { h.residents = h.residents || []; h.residents.push(child.id); }
    }
    mother.kids.push(child.id); father.kids.push(child.id);
    mother.memory.unshift({ d: this.day, h: this.hour, t: `${child.name}이(가) 태어났다` });
    father.memory.unshift({ d: this.day, h: this.hour, t: `${child.name}이(가) 태어났다` });
    this.trimMemory(mother); this.trimMemory(father);
    this.stats.births += 1;
    this.pushEvent('birth', `${mother.name}와(과) ${father.name} 사이에서 ${child.name}이(가) 태어났다.`, mother.x, mother.z);
    return child;
  }

  die(a, cause) {
    a.alive = false;
    this.graves += 1;
    this.stats.deaths += 1;
    this.pushEvent('death', `${a.name}이(가) ${cause} 세상을 떠났다. 향년 ${a.age}세.`, a.x, a.z);
    for (const id of [a.spouseId, ...(a.parents || []), ...(a.kids || [])]) {
      const o = this.agents.find((x) => x.id === id);
      if (o) o.memory.unshift({ d: this.day, h: this.hour, t: `${a.name}이(가) 세상을 떠났다` });
      if (o && o.spouseId === a.id) o.spouseId = null;
    }
    for (const b of this.buildings) {
      if (b.residents) b.residents = b.residents.filter((id) => id !== a.id);
      if (b.workers) b.workers = b.workers.filter((id) => id !== a.id);
    }
    a.spouseId = null;
  }

  // ── 발전도 ──────────────────────────────────────────────────────────────
  development() {
    const built = this.buildings.filter((b) => b.built && b.type !== 'campfire').length;
    const d = this.population() * 1.2 + built * 8 + this.tech * 0.8 + Math.min(70, this.store.gold / 25) + Math.min(40, this.store.goods * 0.3) + this.age * 30;
    return Math.round(d * 10) / 10;
  }

  checkAge() {
    const dev = this.development();
    if (dev > this.peakDev) this.peakDev = dev;
    while (this.age + 1 < D.AGE_DEFS.length && this.peakDev >= D.AGE_DEFS[this.age + 1].dev) {
      this.age += 1;
      const def = D.AGE_DEFS[this.age];
      this.pushEvent('age', `문명이 ${def.name}에 들어섰다. (${def.roman})`, 0, 0);
      this.refreshOutfits = (this.refreshOutfits || 0) + 1;
    }
  }

  pushEvent(kind, text, x, z) {
    this.eventSeq += 1;
    this.events.push({ seq: this.eventSeq, kind, text, day: this.day, hour: this.hour, x: x ?? null, z: z ?? null });
    if (this.events.length > 300) this.events.splice(0, this.events.length - 300);
  }

  // ── 네트워크 ────────────────────────────────────────────────────────────
  staticInfo() {
    return {
      version: this.version,
      seed: this.seed,
      layout: { size: this.layout.size, plaza: this.layout.plaza, river: this.layout.river, bridge: this.layout.bridge },
      plots: this.layout.plots,
      fieldPlots: this.layout.fieldPlots,
      nodes: {
        tree: this.nodes.tree.map((n) => ({ id: n.id, x: n.x, z: n.z, scale: n.scale, amt: n.amt, max: n.max, kind: n.kind })),
        rock: this.nodes.rock.map((n) => ({ id: n.id, x: n.x, z: n.z, scale: n.scale, amt: n.amt, max: n.max, kind: n.kind })),
        ore: this.nodes.ore.map((n) => ({ id: n.id, x: n.x, z: n.z, scale: n.scale, amt: n.amt, max: n.max, kind: n.kind })),
        bush: this.nodes.bush.map((n) => ({ id: n.id, x: n.x, z: n.z, scale: n.scale, amt: n.amt, max: n.max, kind: n.kind })),
      },
      ruins: this.ruins,
      age: this.age,
    };
  }

  snapshot(fromSeq = 0) {
    const agents = [];
    for (const a of this.agents) {
      if (!a.alive) continue;
      agents.push({
        id: a.id, n: a.name, s: a.sex, age: a.age, job: a.job, jl: this.jobLabel(a), lv: a.jobLevel || 0,
        money: Math.round(a.money), x: round1(a.x), z: round1(a.z), dir: round1(a.dir), mv: a.moving ? 1 : 0,
        act: this.actLabel(a), kind: a.act ? a.act.kind : 'idle',
        hunger: Math.round(a.hunger), energy: Math.round(a.energy), social: Math.round(a.social),
        rep: Math.round(a.rep), wanted: a.wanted ? 1 : 0,
        home: a.homeId, spouse: a.spouseId, kids: a.kids.slice(0, 6), parents: a.parents,
        carry: a.carry ? a.carry.amt : 0, look: a._newLook ? a.look : undefined,
        skills: { gather: Math.round(a.skill.gather), farm: Math.round(a.skill.farm), build: Math.round(a.skill.build), craft: Math.round(a.skill.craft), trade: Math.round(a.skill.trade), learn: Math.round(a.skill.learn), combat: Math.round(a.skill.combat) },
        pers: a.pers, goal: a.goal, mem: a.memory.slice(0, 4), inv: a.inv,
      });
      a._newLook = false;
    }
    return {
      t: 'snap',
      now: Date.now(),
      day: this.day, hour: this.hour, minute: this.minute, season: this.season, weather: this.weather,
      speed: this.speed, age: this.age, ageName: D.AGE_DEFS[this.age].name, ageRoman: D.AGE_DEFS[this.age].roman,
      nextDev: this.age + 1 < D.AGE_DEFS.length ? D.AGE_DEFS[this.age + 1].dev : null,
      dev: this.development(), peakDev: this.peakDev, tech: Math.round(this.tech),
      pop: this.population(), housing: this.housingCap(), graves: this.graves,
      store: { ...this.store }, stats: this.stats,
      buildings: this.buildings.map((b) => ({ id: b.id, type: b.type, x: b.x, z: b.z, rot: b.rot, built: b.built ? 1 : 0, p: Math.round(b.progress * 100) / 100, res: (b.residents || []).length })),
      agents,
      nodes: ['tree', 'rock', 'ore', 'bush'].map((k) => [k, this.nodes[k].map((n) => [n.id, Math.round(n.amt)])]),
      events: this.events.filter((e) => e.seq > fromSeq),
      seq: this.eventSeq,
      relations: Object.keys(this.relations).length,
    };
  }

  actLabel(a) {
    const act = a.act;
    if (!act) return '주변을 둘러보는 중';
    if (a.wanted) return '도망치는 중';
    switch (act.kind) {
      case 'gather': return act.type === 'move' ? '자원을 찾아가는 중' : '자원을 모으는 중';
      case 'deposit': return '창고로 나르는 중';
      case 'build': return act.type === 'move' ? '공사장으로 가는 중' : '건물을 짓는 중';
      case 'farm': return act.type === 'move' ? '농장으로 가는 중' : '농사짓는 중';
      case 'forge': return act.type === 'move' ? '대장간으로 가는 중' : '도구를 벼리는 중';
      case 'study': return act.type === 'move' ? '도서관으로 가는 중' : '학문을 연구하는 중';
      case 'trade': return act.type === 'move' ? '시장으로 가는 중' : '물건을 사고파는 중';
      case 'inn': return '여관을 돌보는 중';
      case 'explore': return act.type === 'move' ? '먼 곳을 향해 걷는 중' : '고대 유적을 탐사하는 중';
      case 'chat': return act.type === 'move' ? '누군가에게 다가가는 중' : '이야기를 나누는 중';
      case 'steal': return act.type === 'move' ? '창고 곁을 서성이는 중' : '남의 것을 챙기는 중';
      case 'rest': return '쉬는 중';
      case 'sleep': return '잠자는 중';
      case 'play': return '뛰어노는 중';
      case 'jail': return '붙잡혀 갇혀 있다';
      case 'chase': return '수상한 자를 쫓는 중';
      default: return '지내는 중';
    }
  }

  // ── 저장 ────────────────────────────────────────────────────────────────
  serialize() {
    const agents = this.agents.map((a) => ({
      ...a, brain: a.brain ? a.brain.serialize() : null, _lastBrain: undefined, _newLook: undefined,
    }));
    return {
      version: this.version, seed: this.seed, _rngState: this._rngState,
      clockMin: this.clockMin, day: this.day, age: this.age, tech: this.tech, peakDev: this.peakDev,
      speed: this.speed, weather: this.weather, weatherAt: this.weatherAt,
      store: this.store, nextId: this.nextId, stats: this.stats, graves: this.graves,
      events: this.events.slice(-200), eventSeq: this.eventSeq,
      agents, buildings: this.buildings, relations: this.relations,
      nodes: this.nodes, ruins: this.ruins, lastDay: this.lastDay, queuedType: this.queuedType,
    };
  }

  restore(data) {
    if (!data || data.version !== this.version) return false;
    try {
      this._rngState = data._rngState >>> 0;
      this.clockMin = data.clockMin; this.day = data.day; this.age = data.age;
      this.tech = data.tech || 0; this.peakDev = data.peakDev || 0; this.speed = data.speed || 1;
      this.weather = data.weather || 'clear'; this.weatherAt = data.weatherAt || 0;
      this.store = data.store; this.nextId = data.nextId;
      this.stats = data.stats; this.graves = data.graves || 0;
      this.events = data.events || []; this.eventSeq = data.eventSeq || 0;
      this.buildings = data.buildings; this.relations = data.relations || {};
      this.nodes = data.nodes; this.ruins = data.ruins || this.ruins;
      this.lastDay = data.day; this.queuedType = data.queuedType;
      this.agents = (data.agents || []).map((raw) => {
        const a = { ...raw };
        a.brain = raw.brain ? Brain.restore(raw.brain, () => this.rand(), a.pers) : (a.age >= 16 ? new Brain(() => this.rand(), a.pers) : null);
        a.act = raw.act || null;
        a.memory = raw.memory || [];
        a._newLook = true;
        return a;
      });
      // 점유된 택지 복원
      this.layout.plots.forEach((p) => { p.used = null; });
      this.layout.fieldPlots.forEach((p) => { p.used = null; });
      for (const b of this.buildings) {
        const pool = D.BUILDING_DEFS[b.type]?.field ? this.layout.fieldPlots : this.layout.plots;
        const p = pool.find((q) => !q.used && Math.abs(q.x - b.x) < 0.2 && Math.abs(q.z - b.z) < 0.2);
        if (p) p.used = b.id;
      }
      return true;
    } catch (e) {
      return false;
    }
  }
}

module.exports = { CivWorld, VERSION: D.VERSION };
