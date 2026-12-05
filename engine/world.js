'use strict';
// ─────────────────────────────────────────────────────────────────────────────
// World — 살아 있는 마을의 심장. 시간·날씨·경제·주민·범죄·직업·칭호·저장.
// 플레이어가 접속하지 않아도 이 tick 은 계속 돈다.
// ─────────────────────────────────────────────────────────────────────────────
const { build } = require('./layout');
const { NavGrid } = require('./nav');
const { Economy } = require('./economy');
const { Social } = require('./social');
const { PlayerManager } = require('./player');
const { createResidents, tickResidents, buildingAt, sellInventory } = require('./residents');
const D = require('./defs');
const { ITEMS, JOBS, HIDDEN_JOBS, TITLES, RECIPES } = D;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);
const rnd = Math.random;

const DAY_NAMES = ['월', '화', '수', '목', '금', '토', '일'];

class World {
  constructor(opts = {}) {
    this.version = 'living-4';
    this.layout = build();
    this.nav = new NavGrid(this.layout);
    this.gameMinMs = opts.gameMinMs || Number(process.env.GAME_MIN_MS || 1400);
    this.time = { day: 1, hour: 9, minute: 0 };
    this.timeTotalMin = 9 * 60;
    this.season = 'autumn';
    this.weather = 'clear';
    this.weatherUntil = 0;
    this.tick = 0;
    this.players = new Map();
    this.playerManager = new PlayerManager(this);
    this.economy = new Economy(this);
    this.social = new Social(this);
    this.shopKeepers = {};
    this._bedUse = {};
    this.npcs = [];
    this.news = [];
    this.says = [];
    this.logs = [];
    this.demand = {};
    this.stats = { trades: 0, thefts: 0, crimes: 0, catches: 0, discoveries: 0, crafts: 0, npcSells: 0 };
    this.eventSeq = 1;
    this.pending = new Map();
    this.lastTickMs = 0;
    this.dirty = false;
    this.createdAt = Date.now();
    this.npcs = createResidents(this);
    this.initNews();
    this.autoDiscoverCooldown = 0;
  }

  // ── 시간 ──────────────────────────────────────────────────────────────────
  get phase() {
    const h = this.time.hour;
    if (h >= 5 && h < 8) return 'dawn';
    if (h >= 8 && h < 17) return 'day';
    if (h >= 17 && h < 20) return 'dusk';
    return 'night';
  }
  get clockText() {
    return `${String(this.time.hour).padStart(2, '0')}:${String(this.time.minute).padStart(2, '0')}`;
  }

  advanceClock(dtMs) {
    this.timeAcc = (this.timeAcc || 0) + dtMs;
    let dmin = Math.floor(this.timeAcc / this.gameMinMs);
    if (dmin <= 0) return;
    this.timeAcc -= dmin * this.gameMinMs;
    this.timeTotalMin += dmin;
    dmin = Math.min(dmin, 120);
    for (let i = 0; i < dmin; i++) {
      this.time.minute++;
      if (this.time.minute >= 60) {
        this.time.minute = 0;
        this.time.hour++;
        if (this.time.hour >= 24) {
          this.time.hour = 0;
          this.time.day++;
          this.onNewDay();
        }
        this.onHour();
      }
      this.onMinute();
    }
  }

  onMinute() {
    this.economy.tickMinute();
    // 플레이어 욕구
    for (const p of this.players.values()) {
      if (!p.online) continue;
      p.hunger = clamp(p.hunger + 0.35, 0, 100);
      p.energy = clamp(p.energy - 0.22, 0, 100);
      p.stat.playedMin++;
      if (p.hunger >= 100 && this.time.minute % 10 === 0) p.energy = clamp(p.energy - 3, 0, 100);
      if (p.wanted > 0 && Date.now() > p.wantedUntil) {
        const guardNear = this.npcs.some((n) => n.job === 'guard' && n.chaseTarget === p.id);
        if (!guardNear) { p.wanted = Math.max(0, p.wanted - 1); p.wantedUntil = Date.now() + 90000; }
      }
      // 새벽 산책 칭호
      if (this.time.hour === 4 && !p.building) this.awardTitle(p, 'night_owl');
      if (this.time.minute % 5 === 0) this.checkAutoDiscover(p);
    }
  }

  onHour() {
    const h = this.time.hour;
    if (h % 3 === 0) this.rollWeather();
    if (h % 2 === 0) this.rollNews();
    // 하루 한 번 주민들이 모여 소문을 나눈다
    if (h === 20) this.eveningGossip();
    this.dispatchEvent({ type: 'hour', hour: h });
  }

  onNewDay() {
    this.demand = {};
    for (const n of this.npcs) {
      n.needs.hunger = clamp(n.needs.hunger - 20, 0, 100);
      n.money += 6;
      n._lunched = false;
    }
    this.news.unshift({ day: this.time.day, hour: 0, title: `${this.time.day}일차 아침`, text: '아르벨의 하루가 다시 시작된다. 광장에 사람들이 하나둘 나온다.' });
    this.trimNews();
  }

  rollWeather() {
    const r = rnd();
    if (this.season === 'winter') this.weather = r < 0.34 ? 'snow' : r < 0.55 ? 'cloudy' : r < 0.7 ? 'fog' : 'clear';
    else if (this.season === 'autumn') this.weather = r < 0.2 ? 'rain' : r < 0.42 ? 'cloudy' : r < 0.5 ? 'fog' : 'clear';
    else this.weather = r < 0.18 ? 'rain' : r < 0.4 ? 'cloudy' : 'clear';
    this.weatherUntil = this.timeTotalMin + 180;
  }

  demandFor(item) {
    return this.demand[item] || 1;
  }

  rollNews() {
    const pool = [
      { title: '밀 수확이 넉넉하다', text: '농장에서 밀가루가 쏟아져 나온다. 빵값이 조금 내렸다.', demand: { wheat: 0.88, flour: 0.86, bread: 0.9 } },
      { title: '광산에 새 광맥', text: '폐광에서 철광석이 많이 나온다. 대장간이 분주하다.', demand: { ore: 0.85, iron: 0.9 } },
      { title: '연못에 물고기가 늘었다', text: '어부들의 그물이 가득하다. 생선 값이 내렸다.', demand: { fish: 0.82 } },
      { title: '숲이 어수선하다', text: '밤사이 나무꾼들의 도끼가 사라졌다는 소문이 돈다.', demand: { wood: 1.14 } },
      { title: '여관에 손님이 몰린다', text: '은빛 사슴 여관이 북적인다. 스튜 냄새가 광장까지 퍼진다.', demand: { meal: 1.18, ale: 1.12 } },
      { title: '약초가 귀해졌다', text: '숲속 약초가 눈에 띄게 줄었다. 연금 재료가 오른다.', demand: { herb: 1.25, potion: 1.15 } },
      { title: '요즘 도둑이 걱정이다', text: '경비대가 순찰을 늘렸다. 밤에는 문단속을 하라고 한다.', demand: {} },
    ];
    const e = pool[Math.floor(rnd() * pool.length)];
    this.news.unshift({ day: this.time.day, hour: this.time.hour, title: e.title, text: e.text });
    for (const [k, v] of Object.entries(e.demand)) {
      this.demand[k] = Math.round(v * 100) / 100;
    }
    this.trimNews();
    this.dirty = true;
  }
  trimNews() { if (this.news.length > 14) this.news.length = 14; }

  // ── 주민 ──────────────────────────────────────────────────────────────────
  topUpResidents() {
    const keepers = {};
    for (const [sid, n] of Object.entries(this.shopKeepers)) keepers[sid] = n.id;
    this.shopKeepers = {};
    for (const n of this.npcs) {
      if (keepers[n.shopId] === n.id) this.shopKeepers[n.shopId] = n;
    }
  }

  // ── 이벤트/알림 ───────────────────────────────────────────────────────────
  dispatchEvent(evt) {
    for (const p of this.players.values()) if (p.online) this.notify(p, evt);
  }

  notify(player, evt) {
    if (!player._pending) player._pending = [];
    player._pending.push({ id: this.eventSeq++, t: Date.now(), ...evt });
    if (player._pending.length > 30) player._pending.shift();
    this.dirty = true;
  }

  say(evt) {
    const now = Date.now();
    if (this._lastSay && now - this._lastSay < 3600 && evt.kind !== 'shout' && evt.kind !== 'player') return;
    let near = false;
    for (const p of this.players.values()) {
      if (p.online && dist2(p.x, p.z, evt.x, evt.z) < 26 * 26) { near = true; break; }
    }
    if (!near && evt.kind !== 'shout' && evt.kind !== 'player') return;
    this._lastSay = now;
    this.says.push({ ...evt, t: now });
    if (this.says.length > 40) this.says.shift();
  }

  log(text) {
    this.logs.push({ t: Date.now(), text });
    if (this.logs.length > 40) this.logs.shift();
    this.dirty = true;
  }

  getPlayer(id) { return this.players.get(id); }

  findNpc(id) { return this.npcs.find((n) => n.id === id); }

  initNews() {
    this.news = [
      { day: 1, hour: 9, title: 'LIVING WORLD — 아르벨에 오신 것을 환영합니다', text: '시청 게시판에서 일자리를, 광장에서 사람들을 만나 보세요.' },
      { day: 1, hour: 8, title: '대장간에서 일손을 찾습니다', text: '불꽃 대장간의 주인이 광석을 구합니다. 광부들이 분주하다.' },
    ];
  }

  // ── 접속 ──────────────────────────────────────────────────────────────────
  addPlayer(token, name) {
    const p = this.playerManager.create(token, name);
    p.online = true;
    p.away = false;
    p.lastSeen = Date.now();
    const sp = this.layout.spawn;
    if (p.flags && p.flags.needsSpawn !== false && !p.flags.spawned) {
      p.x = sp.x; p.z = sp.z; p.yaw = sp.yaw;
      p.flags.spawned = true;
    }
    if (!p.titles.includes('first_steps')) this.awardTitle(p, 'first_steps');
    this.log(`${p.name} 님이 아르벨에 들어왔다.`);
    this.dirty = true;
    return p;
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    p.online = false;
    p.away = true;
    p.lastSeen = Date.now();
    this.log(`${p.name} 님이 마을을 떠났다.`);
    this.dirty = true;
  }

  // ── 탐험 ──────────────────────────────────────────────────────────────────
  hiddenById(id) { return this.layout.hidden.find((h) => h.id === id); }

  checkAutoDiscover(p) {
    for (const h of this.layout.hidden) {
      if (h.kind !== 'auto') continue;
      if (p.discovered.includes(h.id)) continue;
      if (dist2(p.x, p.z, h.x, h.z) > h.r * h.r) continue;
      this.discover(p, h.id);
    }
  }

  discover(p, id) {
    const h = this.hiddenById(id);
    if (!h) return { ok: false, msg: '알 수 없는 장소다.' };
    if (p.discovered.includes(id)) {
      if (h.teleport) return { ok: true, msg: `${h.name}(으)로 다시 내려간다.`, teleport: h.teleport, revisited: true };
      return { ok: false, msg: '이미 발견한 장소다.' };
    }
    if (dist2(p.x, p.z, h.x, h.z) > (h.r + 2.5) * (h.r + 2.5)) return { ok: false, msg: '너무 멀리 있다.' };
    p.discovered.push(id);
    p.stat.discoveries++;
    p.reputation = clamp(p.reputation + 3, 0, 100);
    this.stats.discoveries++;
    let rewardText = [];
    if (h.reward) {
      for (const [item, qty] of Object.entries(h.reward)) { p.addItem(item, qty); rewardText.push(`${ITEMS[item].name} ${qty}개`); }
    }
    if (h.job && !p.hiddenJobs.includes(h.job)) {
      p.hiddenJobs.push(h.job);
      rewardText.push(`히든 직업 '${HIDDEN_JOBS[h.job].name}' 해금`);
      this.notify(p, { type: 'hidden_job', title: '히든 직업 해금!', text: `${HIDDEN_JOBS[h.job].name} — ${HIDDEN_JOBS[h.job].buff}`, icon: HIDDEN_JOBS[h.job].icon });
    }
    if (h.title) this.awardTitle(p, h.title);
    this.news.unshift({ day: this.time.day, hour: this.time.hour, title: `${h.name} 발견`, text: `${p.name} 님이 ${h.name}을(를) 발견했다.` });
    this.trimNews();
    this.log(`${p.name} — 숨겨진 장소 발견: ${h.name}`);
    this.dirty = true;
    const all = this.layout.hidden.length;
    if (p.discovered.length >= all) this.awardTitle(p, 'deep_diver');
    return { ok: true, msg: `${h.name}을(를) 발견했다!${rewardText.length ? ' ' + rewardText.join(', ') : ''}`, hidden: h, teleport: h.teleport || null };
  }

  // ── 칭호 ──────────────────────────────────────────────────────────────────
  awardTitle(p, id) {
    if (!TITLES[id] || p.titles.includes(id)) return false;
    p.titles.push(id);
    p.title = TITLES[id].name;
    this.notify(p, { type: 'title', title: '히든 칭호 획득!', text: `'${TITLES[id].name}' — ${TITLES[id].hint}${TITLES[id].buff ? ` (${TITLES[id].buff.type} +${TITLES[id].buff.value})` : ''}`, icon: '🏅' });
    this.log(`${p.name} — 칭호 '${TITLES[id].name}' 획득`);
    this.dirty = true;
    return true;
  }

  checkTitles(p) {
    if (p.stealSuccess >= 1) this.awardTitle(p, 'shadow');
    if (p.harvest >= 15) this.awardTitle(p, 'earthborn');
    if (p.craftCount >= 30) this.awardTitle(p, 'golden_hand');
    if (p.fishCount >= 10) this.awardTitle(p, 'legend_angler');
    if ((p.stat.smith || 0) >= 20) this.awardTitle(p, 'apprentice');
    if ((p.stat.caught || 0) >= 3) this.awardTitle(p, 'wanted');
    if ((p.stat.crimesSeen || 0) >= 3) this.awardTitle(p, 'informant');
  }

  // ── 근접 검사 ─────────────────────────────────────────────────────────────
  near(p, x, z, r) { return dist2(p.x, p.z, x, z) <= r * r; }

  station(name) { return this.layout.stations.find((s) => s.station === name); }

  shopCounter(shopId) {
    const def = D.SHOPS[shopId];
    if (!def) return null;
    const b = this.layout.buildings.find((bb) => bb.id === def.building);
    if (!b) return null;
    const counter = b.props.find((q) => q.type === 'counter');
    if (!counter) return null;
    return { x: counter.x, z: counter.z + 1.6, building: b.id, name: def.name };
  }

  // ── 행동 처리 ─────────────────────────────────────────────────────────────
  act(p, msg) {
    if (!p || !p.online) return { ok: false, msg: '접속 상태가 아니다.' };
    p.lastAction = msg.kind;
    try {
      switch (msg.kind) {
        case 'buy': return this.actBuy(p, msg);
        case 'sell': return this.actSell(p, msg);
        case 'shop': return this.actShopList(p, msg);
        case 'work': return this.actWork(p, msg);
        case 'craft': return this.actCraft(p, msg);
        case 'steal': return this.actSteal(p, msg);
        case 'talk': return this.actTalk(p, msg);
        case 'gift': return this.actGift(p, msg);
        case 'eat': return this.actEat(p, msg);
        case 'rest': return this.actRest(p, msg);
        case 'job': return this.actJob(p, msg);
        case 'discover': return this.actDiscover(p, msg);
        case 'exit': return this.actExit(p, msg);
        case 'bank': return this.actBank(p, msg);
        case 'news': return { ok: true, news: this.news, jobs: JOBS };
        case 'use': return this.actUse(p, msg);
        default: return { ok: false, msg: '알 수 없는 행동이다.' };
      }
    } catch (e) {
      return { ok: false, msg: '행동 처리 중 문제가 생겼다.' };
    }
  }

  actShopList(p, msg) {
    const shopId = msg.shop;
    const def = D.SHOPS[shopId];
    if (!def) return { ok: false, msg: '그런 상점이 없다.' };
    const c = this.shopCounter(shopId);
    if (c && !this.near(p, c.x, c.z, 6.5)) return { ok: false, msg: '상점에서 너무 멀리 있다.' };
    const s = this.economy.shop(shopId);
    const buy = [...s.sells].map((item) => ({ item, name: ITEMS[item].name, price: this.economy.price(shopId, item), stock: s.stock[item] || 0, icon: ITEMS[item].icon }));
    const sell = [...s.buys].map((item) => ({ item, name: ITEMS[item].name, price: this.economy.sellPrice(shopId, item), have: p.inv[item] || 0, icon: ITEMS[item].icon }));
    return { ok: true, shop: { id: shopId, name: def.name, money: s.money, open: this.economy.isOpen(shopId) }, buy, sell };
  }

  actBuy(p, msg) {
    if (!p.ready('buy')) return { ok: false, msg: '조금만 기다려.' };
    const c = this.shopCounter(msg.shop);
    if (c && !this.near(p, c.x, c.z, 6.0)) return { ok: false, msg: '상점에서 너무 멀리 있다.' };
    const res = this.economy.buy(p, msg.shop, msg.item, msg.qty || 1);
    if (res.ok) {
      this.stats.trades++;
      p.setCooldown('buy', 250);
      this.checkTitles(p);
      return { ok: true, msg: res.msg, money: p.money, inv: p.inv, shop: this.actShopList(p, { shop: msg.shop }) };
    }
    return res;
  }

  actSell(p, msg) {
    if (!p.ready('sell')) return { ok: false, msg: '조금만 기다려.' };
    const c = this.shopCounter(msg.shop);
    if (c && !this.near(p, c.x, c.z, 6.0)) return { ok: false, msg: '상점에서 너무 멀리 있다.' };
    const res = this.economy.sell(p, msg.shop, msg.item, msg.qty || 1);
    if (res.ok) { p.setCooldown('sell', 250); this.stats.trades++; }
    return res;
  }

  actWork(p, msg) {
    const st = this.station(msg.station);
    if (!st) return { ok: false, msg: '여기서 할 수 있는 일이 없다.' };
    if (!this.near(p, st.x, st.z, 5.0)) return { ok: false, msg: '작업 지점에서 너무 멀리 있다.' };
    if (!p.ready('work')) return { ok: false, msg: '아직 숨이 차다.' };
    p.setCooldown('work', 1500);
    const jobMatch = p.job && JOBS[p.job] && JOBS[p.job].station === st.station;
    const bonus = jobMatch ? 1 : 0;
    const lvl = (sk) => p.skill(sk);
    const yieldRoll = (sk, baseChance = 0.35) => (rnd() < baseChance + lvl(sk) * 0.012 ? 1 : 0);
    let gained = [], skill = 'farming', xp = 1.2, wage = 0;
    switch (st.station) {
      case 'field': {
        skill = 'farming';
        const n = 1 + bonus + yieldRoll('farming');
        gained.push(['wheat', n]);
        if (rnd() < 0.35) gained.push(['seed_wheat', 1]);
        if (rnd() < 0.15 + lvl('farming') * 0.005) gained.push(['herb', 1]);
        wage = jobMatch ? 9 : 0;
        p.harvest++;
        break;
      }
      case 'herb': {
        skill = 'farming';
        const n = 1 + bonus + (rnd() < 0.3 ? 1 : 0);
        gained.push(['herb', n]);
        if (rnd() < 0.2) gained.push(['mushroom', 1]);
        wage = jobMatch ? 8 : 0;
        p.harvest++;
        break;
      }
      case 'mine': {
        skill = 'mining';
        const n = 1 + bonus + (rnd() < 0.3 ? 1 : 0);
        gained.push([rnd() < 0.3 ? 'stone' : 'ore', n]);
        if (rnd() < 0.1) gained.push(['relic', 1]);
        if (rnd() < 0.08) gained.push(['iron', 1]);
        wage = jobMatch ? 14 : 0;
        break;
      }
      case 'forest': {
        skill = 'woodcutting';
        const n = 1 + bonus + (rnd() < 0.35 ? 1 : 0);
        gained.push(['wood', n]);
        if (rnd() < 0.25) gained.push(['mushroom', 1]);
        if (rnd() < 0.08) gained.push(['herb', 1]);
        wage = jobMatch ? 9 : 0;
        break;
      }
      case 'pond': {
        skill = 'fishing';
        if (!p.inv.fishingrod) return { ok: false, msg: '낚싯대가 있어야 낚시를 할 수 있다. (잡화점에서 판다)' };
        if (rnd() < 0.55 + lvl('fishing') * 0.02 + bonus * 0.1) {
          const n = 1 + (rnd() < 0.2 ? 1 : 0);
          gained.push(['fish', n]);
          p.fishCount += n;
        } else {
          gained.push(['fish', 0]);
        }
        wage = jobMatch ? 8 : 0;
        break;
      }
      case 'delivery': case 'patrol': {
        skill = 'trading';
        wage = jobMatch ? 16 : 6;
        xp = 1.0;
        break;
      }
      default: return { ok: false, msg: '이 지점에서는 채집할 것이 없다. 제작대를 이용하자.' };
    }
    for (const [item, n] of gained) if (n > 0) p.addItem(item, n);
    p.addSkill(skill, xp);
    p.stat.worked++;
    if (wage) { p.money += wage; p.addSkill('trading', 0.4); }
    this.checkTitles(p);
    const names = gained.filter(([, n]) => n > 0).map(([k, n]) => `${ITEMS[k].name} ${n}`).join(', ');
    const msgText = names ? `${names} 획득${wage ? ` (+${wage}G)` : ''}` : (st.station === 'pond' ? '입질이 없다…' : '아무것도 얻지 못했다.');
    return { ok: true, msg: msgText, gained: gained.filter(([, n]) => n > 0), wage, xp: { skill, gain: xp }, money: p.money, inv: p.inv };
  }

  actCraft(p, msg) {
    const rec = RECIPES.find((r) => r.id === msg.recipe);
    if (!rec) return { ok: false, msg: '그런 제작법이 없다.' };
    const st = this.layout.stations.find((s) => s.station === rec.station);
    if (st && !this.near(p, st.x, st.z, 4.5)) return { ok: false, msg: `${rec.station} 작업대 근처에서만 만들 수 있다.` };
    if (!p.ready('craft')) return { ok: false, msg: '손이 아직 아프다.' };
    for (const [item, n] of Object.entries(rec.in)) {
      if ((p.inv[item] || 0) < n) return { ok: false, msg: `${ITEMS[item].name}이(가) ${n}개 필요하다.` };
    }
    for (const [item, n] of Object.entries(rec.in)) p.removeItem(item, n);
    let outQty = 1;
    const outItem = Object.keys(rec.out)[0];
    outQty = rec.out[outItem];
    const alch = p.hiddenJobs.includes('alchemist') && rec.station === 'alembic';
    if (alch && outItem === 'potion') outQty += 1;
    const ghost = p.hiddenJobs.includes('ghost_smith') && ['anvil', 'secret_anvil', 'forge'].includes(rec.station);
    if (ghost && rnd() < 0.18) outQty += 1;
    p.addItem(outItem, outQty);
    for (const [sk, v] of Object.entries(rec.xp)) p.addSkill(sk, v);
    p.craftCount += outQty;
    p.stat.crafts++;
    p.stat.crafted += outQty;
    if (rec.station === 'anvil' || rec.station === 'secret_anvil' || rec.station === 'forge') p.stat.smith = (p.stat.smith || 0) + 1;
    this.stats.crafts++;
    p.setCooldown('craft', 1200);
    this.checkTitles(p);
    return { ok: true, msg: `${ITEMS[outItem].name} ${outQty}개를 만들었다.`, out: { item: outItem, qty: outQty }, inv: p.inv, xp: rec.xp };
  }

  // ── 훔치기 — AI 와 플레이어가 똑같은 규칙을 쓴다 ─────────────────────────
  witnessesFor(actor, x, z, radius, excludeId) {
    const out = [];
    for (const n of this.npcs) {
      if (n.id === excludeId) continue;
      if (n.state === 'sleep') continue;
      const b = buildingAt(this, n.x, n.z);
      const inSameRoom = (b && b.id === actor.building) || (!b && !actor.building);
      if (!inSameRoom) continue;
      if (dist2(n.x, n.z, x, z) <= radius * radius) out.push(n);
    }
    return out;
  }

  recordCrime(actor, actorName, kind, x, z, item, opts = {}) {
    const witnesses = this.witnessesFor(actor, x, z, 9, opts.excludeNpcId);
    const wNames = [];
    for (const w of witnesses) {
      const rumor = {
        id: `theft-${this.time.day}-${this.eventSeq++}`,
        kind: 'theft', about: actorName, day: this.time.day,
        text: `${actorName}${kind === 'shop' ? '이 가게에서' : kind === 'npc' ? '이 누군가의 주머니에서' : '이 상자에서'} 물건을 훔치는 걸 봤어.`,
        severity: 2,
      };
      this.social.hearRumor(this, w, rumor);
      w.relations['p:' + actor.id] = clamp((w.relations['p:' + actor.id] || 0) - 35, -100, 100);
      w.relations['t:' + actorName] = clamp((w.relations['t:' + actorName] || 0) - 35, -100, 100);
      wNames.push(w.name);
    }
    this.stats.thefts++;
    this.stats.crimes++;
    if (witnesses.length) {
      this.news.unshift({ day: this.time.day, hour: this.time.hour, title: '마을에 도둑이 들었다', text: `${wNames.slice(0, 3).join(', ')} 등이 ${actorName}의 도둑질을 목격했다.` });
      this.trimNews();
    }
    return witnesses;
  }

  alertGuards(player, x, z) {
    let closest = null, best = 1e9;
    for (const n of this.npcs) {
      if (n.job !== 'guard') continue;
      const d = dist2(n.x, n.z, x, z);
      if (d < 40 * 40 && d < best) { best = d; closest = n; }
    }
    if (closest) {
      closest.chaseTarget = player.id;
      closest.rush = true;
      closest.path = this.nav.findPath(closest.x, closest.z, player.x, player.z) || [];
      closest.state = 'chase';
      closest.say = `거기 서!`;
      this.say({ npc: closest.id, name: closest.name, text: '거기 서! 도둑이야!', x: closest.x, z: closest.z, kind: 'shout' });
    }
    for (const n of this.npcs) {
      if (n.job !== 'guard' || n === closest) continue;
      if (dist2(n.x, n.z, x, z) < 70 * 70 && rnd() < 0.5) {
        n.chaseTarget = player.id;
        n.state = 'chase';
      }
    }
    return !!closest;
  }

  actSteal(p, msg) {
    if (!p.ready('steal')) return { ok: false, msg: '아직 숨을 고르는 중이다.' };
    const kind = msg.target;
    let item = null, qty = 1, x = p.x, z = p.z, label = '';
    if (kind === 'npc') {
      const npc = this.findNpc(msg.id);
      if (!npc) return { ok: false, msg: '그 사람이 없다.' };
      if (!this.near(p, npc.x, npc.z, 3.2)) return { ok: false, msg: '너무 멀리 있다.' };
      x = npc.x; z = npc.z;
      const keys = Object.keys(npc.inv).filter((k) => npc.inv[k] > 0);
      if (!keys.length) return { ok: false, msg: `${npc.name}의 주머니는 텅 비어 있다.` };
      item = keys[Math.floor(rnd() * keys.length)];
      label = npc.name;
    } else if (kind === 'shop') {
      const s = this.economy.shop(msg.shop);
      if (!s) return { ok: false, msg: '그런 가게가 없다.' };
      const c = this.shopCounter(msg.shop);
      if (!c || !this.near(p, c.x, c.z, 5)) return { ok: false, msg: '가게 진열대에서 너무 멀리 있다.' };
      x = c.x; z = c.z;
      const keys = Object.keys(s.stock).filter((k) => (s.stock[k] || 0) > 0);
      if (!keys.length) return { ok: false, msg: '진열대가 비어 있다.' };
      item = keys[Math.floor(rnd() * keys.length)];
      label = D.SHOPS[msg.shop].short;
    } else if (kind === 'chest') {
      const b = this.layout.buildings.find((bb) => bb.id === msg.building);
      if (!b) return { ok: false, msg: '상자가 없다.' };
      const chest = b.props.find((q) => q.type === 'chest');
      if (!chest || !this.near(p, chest.x, chest.z, 3.0)) return { ok: false, msg: '상자 근처에 있어야 한다.' };
      x = chest.x; z = chest.z;
      const loot = ['lockpick', 'relic', 'potion', 'ring', 'shadow_dagger', 'gold'];
      item = loot[Math.floor(rnd() * loot.length)];
      label = '낡은 상자';
    } else return { ok: false, msg: '훔칠 대상이 없다.' };

    p.setCooldown('steal', 2200);
    const witnesses = this.witnessesFor(p, x, z, 8.5, kind === 'npc' ? msg.id : undefined);
    const stealth = p.skill('stealth') + p.buffSum('stealth');
    let chance = 0.52 + stealth * 0.014 - witnesses.length * 0.16 - (kind === 'npc' ? 0.12 : 0);
    if (kind === 'chest') chance -= 0.1;
    if (p.inv.lockpick && kind !== 'npc') chance += 0.07;
    chance = clamp(chance, 0.08, 0.94);
    const success = rnd() < chance;
    const seen = witnesses.length > 0;

    if (success) {
      if (kind === 'shop') {
        const s = this.economy.shop(msg.shop);
        s.stock[item] = Math.max(0, (s.stock[item] || 0) - 1);
        s.money = Math.max(0, s.money - Math.round(ITEMS[item].base * 0.6));
      } else if (kind === 'npc') {
        const npc = this.findNpc(msg.id);
        npc.inv[item] -= 1;
        if (npc.inv[item] <= 0) delete npc.inv[item];
        this.social.remember(npc, { type: 'stolen', text: `${item}을(를) 도둑맞았다.`, about: p.name });
      }
      if (item === 'gold') { p.money += 40 + Math.floor(rnd() * 60); item = null; }
      else p.addItem(item, qty);
      p.addSkill('stealth', 2.2);
      if (!seen) p.stealSuccess++;
      this.checkTitles(p);
    } else {
      p.stat.stealFails++;
      p.addSkill('stealth', 1.0);
    }
    let wanted = false;
    if (seen) {
      this.recordCrime(p, p.name, kind, x, z, item);
      p.wanted = Math.min(5, p.wanted + 1);
      p.wantedUntil = Date.now() + 120000;
      p.reputation = clamp(p.reputation - 7, 0, 100);
      wanted = this.alertGuards(p, x, z);
      this.notify(p, { type: 'crime', title: '목격당했다!', text: `${witnesses.slice(0, 3).map((w) => w.name).join(', ')}이(가) 당신을 봤다. 경비가 온다.`, icon: '⚠️' });
    }
    if (success && !seen) {
      this.notify(p, { type: 'steal', title: '아무도 못 봤다', text: `${label}에서 ${ITEMS[item] ? ITEMS[item].name : '돈'}을(를) 챙겼다.`, icon: '🌒' });
    }
    if (!success) this.notify(p, { type: 'steal_fail', title: seen ? '손이 미끄러졌다' : '실패', text: seen ? '물건을 떨어뜨렸고, 누군가 봤다.' : '아무도 모르게 하려다 실패했다.', icon: '💢' });
    this.dirty = true;
    return {
      ok: true,
      success, seen, wanted,
      msg: success ? (seen ? `${ITEMS[item] ? ITEMS[item].name : '돈'}을(를) 훔쳤지만 누군가 보고 말았다!` : `${ITEMS[item] ? ITEMS[item].name : '돈'}을(를) 아무도 모르게 훔쳤다.`) : (seen ? '실패했고, 목격당했다!' : '훔치지 못했다.'),
      item: success ? item : null, witnesses: witnesses.map((w) => w.name),
      inv: p.inv, money: p.money, reputation: Math.round(p.reputation), wantedNow: p.wanted,
    };
  }

  npcAttemptSteal(npc) {
    const shops = ['general', 'bakery', 'tavern'];
    const sid = shops[Math.floor(rnd() * shops.length)];
    const s = this.economy.shop(sid);
    const keys = Object.keys(s.stock).filter((k) => (s.stock[k] || 0) > 0);
    if (!keys.length) return;
    const item = keys[Math.floor(rnd() * keys.length)];
    const c = this.shopCounter(sid);
    const witnesses = this.witnessesFor(npc, c.x, c.z, 8, npc.id);
    const success = rnd() < 0.5;
    npc.stat.crimes++;
    if (success) {
      s.stock[item] = Math.max(0, (s.stock[item] || 0) - 1);
      npc.inv[item] = (npc.inv[item] || 0) + 1;
    }
    if (witnesses.length) {
      const rumor = {
        id: `npc-theft-${this.time.day}-${this.eventSeq++}`, kind: 'theft', about: npc.name, day: this.time.day,
        text: `${npc.name}이(가) ${D.SHOPS[sid].short}에서 물건을 훔치는 걸 봤어.`, severity: 1,
      };
      for (const w of witnesses) this.social.hearRumor(this, w, rumor);
      // 플레이어가 목격하면 칭호·기록
      for (const p of this.players.values()) {
        if (p.online && dist2(p.x, p.z, c.x, c.z) < 9 * 9) {
          p.stat.crimesSeen++;
          this.notify(p, { type: 'witness', title: '도둑을 목격했다', text: `${npc.name}이(가) ${D.SHOPS[sid].short}에서 물건을 훔쳤다. 게시판에 알릴 수 있다.`, icon: '👁️' });
          this.checkTitles(p);
        }
      }
      this.news.unshift({ day: this.time.day, hour: this.time.hour, title: '가게에 도둑', text: `${npc.name}이(가) ${D.SHOPS[sid].short}에서 물건을 훔치다 목격됐다.` });
      this.trimNews();
      npc.reputation = clamp(npc.reputation - 10, 0, 100);
    }
    // 경비 추격 (주민 도둑)
    const guard = this.npcs.find((n) => n.job === 'guard' && !n.chaseTarget && dist2(n.x, n.z, c.x, c.z) < 40 * 40);
    if (guard) {
      guard.state = 'chase';
      guard.npcTarget = npc.id;
      guard.chaseTarget = null;
    }
    npc.fleeUntil = this.tick + 120;
  }

  guardCatch(guardNpc, player) {
    if (Date.now() < (player._lastCatch || 0)) return;
    player._lastCatch = Date.now() + 4000;
    const fine = Math.min(player.money, 20 + player.wanted * 25);
    player.money -= fine;
    player.wanted = 0;
    player.reputation = clamp(player.reputation - 4, 0, 100);
    player.stat.caught++;
    guardNpc.chaseTarget = null;
    guardNpc.state = 'patrol';
    guardNpc.rush = false;
    this.stats.catches++;
    this.notify(player, { type: 'caught', title: '경비에게 붙잡혔다', text: `벌금 ${fine}G를 냈다. 마을 평판이 조금 떨어졌다.`, icon: '🛡️' });
    this.say({ npc: guardNpc.id, name: guardNpc.name, text: '벌금이다. 다음엔 봐주지 않아.', x: guardNpc.x, z: guardNpc.z, kind: 'shout' });
    this.checkTitles(player);
    this.dirty = true;
  }

  // ── 대화 / 선물 ───────────────────────────────────────────────────────────
  actTalk(p, msg) {
    const npc = this.findNpc(msg.id);
    if (!npc) return { ok: false, msg: '그 사람이 없다.' };
    if (!this.near(p, npc.x, npc.z, 4.2)) return { ok: false, msg: '조금 더 가까이 가야 한다.' };
    if (npc.state === 'sleep') return { ok: false, msg: `${npc.name}은(는) 자고 있다.` };
    npc.yaw = Math.atan2(p.x - npc.x, p.z - npc.z);
    p.talkedNpc.add(npc.id);
    const res = this.social.talk(p, npc, msg.topic || 'hello');
    return { ...res, inv: p.inv };
  }

  actGift(p, msg) {
    const npc = this.findNpc(msg.id);
    if (!npc) return { ok: false, msg: '그 사람이 없다.' };
    if (!this.near(p, npc.x, npc.z, 4.2)) return { ok: false, msg: '조금 더 가까이 가야 한다.' };
    const res = this.social.gift(p, npc, msg.item);
    if (res.ok) this.dirty = true;
    return { ...res, inv: p.inv };
  }

  actEat(p, msg) {
    const shopId = msg.shop || 'tavern';
    const c = this.shopCounter(shopId);
    if (!c || !this.near(p, c.x, c.z, 6)) return { ok: false, msg: '식당 근처에서 먹을 수 있다.' };
    if (!p.ready('eat')) return { ok: false, msg: '아직 배부르다.' };
    const item = msg.item || 'meal';
    if (!(this.economy.shop(shopId).stock[item] > 0)) return { ok: false, msg: '그 음식이 다 떨어졌다.' };
    const res = this.economy.buy(p, shopId, item, 1);
    if (!res.ok) return res;
    const def = ITEMS[item];
    p.hunger = clamp(p.hunger - (def.hunger || 20), 0, 100);
    p.energy = clamp(p.energy + (def.energy || 0), 0, 100);
    p.setCooldown('eat', 400);
    if (this.time.hour >= 0 && this.time.hour < 4 && shopId === 'tavern') this.awardTitle(p, 'midnight_eater');
    this.dirty = true;
    return { ok: true, msg: `${def.name}을(를) 먹었다. 배고픔 -${def.hunger || 20}`, hunger: Math.round(p.hunger), money: p.money, inv: p.inv };
  }

  actRest(p, msg) {
    const b = this.layout.buildings.find((bb) => bb.id === msg.building);
    if (!b) return { ok: false, msg: '여기서는 쉴 수 없다.' };
    const bed = b.props.find((q) => q.type === 'bed');
    if (!bed || !this.near(p, bed.x, bed.z, 2.6)) return { ok: false, msg: '침대 가까이 가야 한다.' };
    if (!p.ready('rest')) return { ok: false, msg: '아직 졸리지 않다.' };
    const night = this.time.hour >= 21 || this.time.hour < 6;
    p.energy = clamp(p.energy + (night ? 85 : 35), 0, 100);
    p.hunger = clamp(p.hunger + 6, 0, 100);
    this.timeTotalMin += night ? 300 : 40;
    p.setCooldown('rest', 8000);
    this.dirty = true;
    return { ok: true, msg: night ? '푹 잤다. 기운이 가득하다.' : '잠깐 눈을 붙였다.', energy: Math.round(p.energy) };
  }

  actJob(p, msg) {
    const hall = this.layout.buildings.find((bb) => bb.id === 'townhall');
    const desk = hall && hall.props.find((q) => q.type === 'desk');
    if (desk && !this.near(p, desk.x, desk.z, 4.5)) return { ok: false, msg: '시청 직업 접수처에서만 일자리를 받을 수 있다.' };
    if (msg.job === null) { p.job = null; return { ok: true, msg: '일자리를 그만두었다.' }; }
    const job = JOBS[msg.job];
    if (!job) return { ok: false, msg: '그런 직업은 없다.' };
    if (job.name === '경비원' && p.reputation < 45) return { ok: false, msg: '경비로 일하려면 평판이 조금 더 필요하다.' };
    p.job = msg.job;
    this.notify(p, { type: 'job', title: '새 일자리', text: `${job.name} — ${job.desc}`, icon: job.icon });
    this.dirty = true;
    return { ok: true, msg: `${job.name}이(가) 되었다. ${job.desc}`, job: msg.job, jobName: job.name };
  }

  actDiscover(p, msg) {
    const h = this.hiddenById(msg.id);
    if (!h) return { ok: false, msg: '아무것도 없다.' };
    if (h.kind === 'auto') return this.discover(p, msg.id);
    if (dist2(p.x, p.z, h.x, h.z) > (h.r + 2) * (h.r + 2)) return { ok: false, msg: '아직 여기에 없다.' };
    const res = this.discover(p, msg.id);
    if (res.ok && res.teleport) {
      p.x = res.teleport.x; p.z = res.teleport.z;
      const b = this.layout.buildings.find((bb) => bb.id === res.teleport.building);
      if (b) { p.x = b.x + res.teleport.x; p.z = b.z + res.teleport.z; }
      if (typeof res.teleport.yaw === 'number') p.yaw = res.teleport.yaw;
      p.building = res.teleport.building;
      res.teleport = { x: p.x, z: p.z, building: res.teleport.building, yaw: p.yaw };
    }
    return res;
  }

  actExit(p, msg) {
    const b = this.layout.buildings.find((bb) => bb.id === msg.building);
    if (!b) return { ok: false, msg: '출구가 없다.' };
    const ladder = b.props.find((q) => q.station && q.station.startsWith('exit_'));
    if (!ladder || !this.near(p, ladder.x, ladder.z, 2.6)) return { ok: false, msg: '사다리 근처로 가야 한다.' };
    const outside = { underground: { x: 8, z: 10.5 }, secret_forge: { x: 24, z: -33 } };
    const dest = outside[b.id] || { x: this.layout.spawn.x, z: this.layout.spawn.z };
    p.x = dest.x; p.z = dest.z; p.yaw = Math.PI;
    return { ok: true, msg: '위로 올라왔다.', teleport: { x: p.x, z: p.z, yaw: p.yaw } };
  }

  actBank(p, msg) {
    const hall = this.layout.buildings.find((bb) => bb.id === 'townhall');
    const desks = hall ? hall.props.filter((q) => q.type === 'desk') : [];
    if (!desks.some((d) => this.near(p, d.x, d.z, 4.5))) return { ok: false, msg: '시청 금고 근처에서만 이용할 수 있다.' };
    const amt = Math.max(1, Math.min(100000, msg.amount | 0));
    if (msg.op === 'deposit') {
      if (p.money < amt) return { ok: false, msg: '돈이 부족하다.' };
      p.money -= amt; p.bank += amt;
    } else {
      if (p.bank < amt) return { ok: false, msg: '예금이 부족하다.' };
      p.bank -= amt; p.money += amt;
    }
    this.dirty = true;
    return { ok: true, msg: `${msg.op === 'deposit' ? '예금' : '출금'} ${amt}G`, money: p.money, bank: p.bank };
  }

  actUse(p, msg) {
    if (msg.item === 'bread' || msg.item === 'meal' || msg.item === 'ale' || msg.item === 'mushroom_soup') {
      if (!p.inv[msg.item]) return { ok: false, msg: '가지고 있지 않다.' };
      p.removeItem(msg.item, 1);
      const def = ITEMS[msg.item];
      p.hunger = clamp(p.hunger - (def.hunger || 15), 0, 100);
      p.energy = clamp(p.energy + (def.energy || 0), 0, 100);
      return { ok: true, msg: `${def.name}을(를) 먹었다.`, hunger: Math.round(p.hunger), inv: p.inv };
    }
    if (msg.item === 'potion' || msg.item === 'salve' || msg.item === 'elixir') {
      if (!p.inv[msg.item]) return { ok: false, msg: '가지고 있지 않다.' };
      p.removeItem(msg.item, 1);
      p.energy = clamp(p.energy + (msg.item === 'elixir' ? 70 : 35), 0, 100);
      return { ok: true, msg: '기운이 회복됐다.', energy: Math.round(p.energy), inv: p.inv };
    }
    if (msg.item === 'torch') {
      if (!p.inv.torch) return { ok: false, msg: '횃불이 없다.' };
      return { ok: true, msg: '횃불을 들었다.', holding: 'torch' };
    }
    return { ok: false, msg: '그 물건은 지금 쓸 수 없다.' };
  }

  // ── 저녁 소문 ─────────────────────────────────────────────────────────────
  eveningGossip() {
    const talkers = this.npcs.filter((n) => !n.indoor && (n.state === 'social' || n.state === 'idle'));
    for (let i = 0; i + 1 < talkers.length; i += 2) {
      this.social.transfer(talkers[i], talkers[i + 1]);
      this.social.transfer(talkers[i + 1], talkers[i]);
    }
  }

  // ── 이동 ──────────────────────────────────────────────────────────────────
  movePlayer(p, msg) {
    if (!p || !p.online) return;
    const maxStep = 0.9;
    const nx = Number(msg.x), nz = Number(msg.z);
    if (!Number.isFinite(nx) || !Number.isFinite(nz)) return;
    const d = Math.hypot(nx - p.x, nz - p.z);
    if (d > 6) return; // 순간이동 방지
    if (d > maxStep * 6) {
      // 너무 빠르면 비율을 줄여 따라간다
      const t = (maxStep * 6) / d;
      p.x = p.x + (nx - p.x) * t;
      p.z = p.z + (nz - p.z) * t;
    } else { p.x = nx; p.z = nz; }
    const b = this.layout.bounds;
    p.x = clamp(p.x, b.minX, b.maxX);
    p.z = clamp(p.z, b.minZ, b.maxZ);
    if (typeof msg.yaw === 'number') p.yaw = msg.yaw;
    if (typeof msg.pitch === 'number') p.pitch = clamp(msg.pitch, -1.2, 1.2);
    const bb = buildingAt(this, p.x, p.z);
    p.building = bb ? bb.id : null;
    p.lastSeen = Date.now();
  }

  // ── tick ──────────────────────────────────────────────────────────────────
  tickWorld(dtMs) {
    const t0 = Date.now();
    this.tick++;
    this.advanceClock(dtMs);
    if (this.tick % 2 === 0) tickResidents(this, dtMs);
    // 주민 도둑 추격 (경비 → 주민)
    for (const g of this.npcs) {
      if (g.job !== 'guard' || !g.npcTarget) continue;
      const n = this.findNpc(g.npcTarget);
      if (!n) { g.npcTarget = null; continue; }
      if (Math.hypot(n.x - g.x, n.z - g.z) < 1.6) {
        n.money = Math.max(0, n.money - 25);
        n.reputation = clamp(n.reputation - 5, 0, 100);
        g.npcTarget = null; g.state = 'patrol';
        this.stats.catches++;
        this.say({ npc: g.id, name: g.name, text: '잠깐만 따라와.', x: g.x, z: g.z, kind: 'shout' });
      } else if (this.tick % 8 === 0) {
        g.path = this.nav.findPath(g.x, g.z, n.x, n.z) || [];
      }
    }
    // 떠도는 소문 정리
    if (this.tick % 240 === 0) {
      for (const n of this.npcs) {
        for (const p of this.players.values()) {
          if ((n.relations['p:' + p.id] || 0) < 0 && rnd() < 0.02) n.relations['p:' + p.id] += 1;
        }
      }
    }
    // 잠든 주민 위치 정리
    if (this.tick % 60 === 0) {
      for (const n of this.npcs) {
        if (n.state === 'sleep' && n.path.length === 0) { n.x = n.bed.x; n.z = n.bed.z; }
      }
    }
    // 접속 끊긴 플레이어
    for (const p of this.players.values()) {
      if (p.online && Date.now() - p.lastSeen > 45000) { p.online = false; p.away = true; }
    }
    this.lastTickMs = Date.now() - t0;
    if (this.tick % 40 === 0) this.dirty = true;
  }

  // ── 스냅샷 ────────────────────────────────────────────────────────────────
  npcsMeta() {
    const APRON = { cook: '#e2dcc8', merchant: '#5a4a3a', blacksmith: '#4a3524', farmer: '#7a6a4a', butcher: '#8a4a4a' };
    return this.npcs.map((n) => ({
      id: n.id, name: n.name, job: n.job, jobName: n.jobName, shopId: n.shopId,
      look: { skin: n.skin, hair: n.hair, hairStyle: n.hairStyle, shirt: n.shirt, pants: n.pants, height: +n.height.toFixed(2), build: +n.build.toFixed(2), gender: n.gender, apron: n.job === 'cook' ? '#e2dcc8' : n.job === 'merchant' ? '#5a4a3a' : n.job === 'blacksmith' ? '#3a2a1e' : null },
    }));
  }

  snapshotFor(p) {
    const now = Date.now();
    const npcs = this.npcs.map((n) => [
      n.id, +n.x.toFixed(2), +n.z.toFixed(2), +n.yaw.toFixed(2), n.state,
      n.building || 0, n.state === 'sleep' ? 1 : 0,
    ]);
    const players = [];
    for (const q of this.players.values()) {
      if (q === p) continue;
      if (!q.online) continue;
      players.push([q.id, q.name, +q.x.toFixed(2), +q.z.toFixed(2), +q.yaw.toFixed(2)]);
    }
    const says = this.says.filter((s) => now - s.t < 7000);
    const pending = p._pending ? p._pending.splice(0, 8) : [];
    const out = {
      t: this.tick,
      time: { day: this.time.day, hour: this.time.hour, minute: this.time.minute, clock: this.clockText, phase: this.phase },
      weather: this.weather, season: this.season,
      you: p.snapshot(true),
      npcs, players, says, events: pending,
      news: this.news.slice(0, 3),
      logs: this.logs.slice(-5),
      shops: Object.fromEntries(Object.entries(this.economy.shops).map(([id, s]) => [id, { money: s.money, stock: s.stock }])),
      wanted: p.wanted,
      server: { tickMs: Math.round(this.lastTickMs * 10) / 10, npcs: this.npcs.length, humans: [...this.players.values()].filter((q) => q.online && q.kind === 'human').length },
    };
    return out;
  }

  welcomeFor(p) {
    return {
      ok: true,
      world: {
        id: this.layout.id, name: this.layout.name, season: this.season, weather: this.weather,
        time: { day: this.time.day, hour: this.time.hour, minute: this.time.minute, clock: this.clockText, phase: this.phase },
        news: this.news.slice(0, 6),
      },
      you: p.snapshot(true),
      npcs: this.npcsMeta(),
      players: [...this.players.values()].filter((q) => q.online && q !== p).map((q) => [q.id, q.name, +q.x.toFixed(2), +q.z.toFixed(2)]),
      shops: Object.keys(this.economy.shops),
    };
  }

  // ── 저장 ──────────────────────────────────────────────────────────────────
  serialize() {
    return {
      version: this.version,
      savedAt: Date.now(),
      time: { ...this.time },
      timeTotalMin: this.timeTotalMin,
      season: this.season, weather: this.weather,
      weatherUntil: this.weatherUntil,
      shopKeepers: Object.fromEntries(Object.entries(this.shopKeepers).map(([k, v]) => [k, v.id])),
      shops: this.economy.snapshot(),
      players: this.playerManager.serialize(),
      npcs: this.npcs.map((n) => ({
        id: n.id, x: +n.x.toFixed(2), z: +n.z.toFixed(2), yaw: +n.yaw.toFixed(2),
        state: n.state, money: n.money, inv: n.inv, needs: n.needs, job: n.job,
        home: n.home, bed: n.bed, memory: n.memory.slice(-8), relations: n.relations,
        known: n.known, skills: n.skills, stat: n.stat, reputation: n.reputation,
        trait: n.trait, name: n.name,
      })),
      news: this.news.slice(0, 10),
      demand: this.demand,
      stats: this.stats,
      logs: this.logs.slice(-12),
    };
  }

  restore(data) {
    if (!data || data.version !== this.version) return false;
    this.time = data.time || this.time;
    this.timeTotalMin = data.timeTotalMin || this.timeTotalMin;
    this.season = data.season || 'winter';
    this.weather = data.weather || 'clear';
    this.weatherUntil = data.weatherUntil || 0;
    this.economy.restore(data.shops);
    this.playerManager.restore(data.players);
    const byId = new Map((data.npcs || []).map((n) => [n.id, n]));
    for (const n of this.npcs) {
      const s = byId.get(n.id);
      if (!s) continue;
      n.x = Number.isFinite(s.x) ? s.x : n.x;
      n.z = Number.isFinite(s.z) ? s.z : n.z;
      n.yaw = Number.isFinite(s.yaw) ? s.yaw : n.yaw;
      n.money = Number.isFinite(s.money) ? s.money : 80;
      n.inv = {};
      for (const [k, v] of Object.entries(s.inv || {})) if (Number.isFinite(v) && v > 0) n.inv[k] = v;
      n.needs = s.needs || n.needs;
      for (const k of ['hunger', 'energy', 'social']) if (!Number.isFinite(n.needs[k])) n.needs[k] = 30;
      n.memory = s.memory || [];
      n.relations = s.relations || {};
      n.known = s.known || {};
      n.skills = s.skills || {};
      n.stat = s.stat || n.stat;
      n.reputation = s.reputation || 30;
      n.state = 'idle'; n.path = []; n.target = null;
    }
    this.news = data.news || this.news;
    this.demand = data.demand || {};
    this.stats = data.stats || this.stats;
    this.logs = data.logs || [];
    this.topUpResidents();
    for (const p of this.players.values()) {
      p.online = false; p.away = true;
    }
    // 접속 끊긴 플레이어는 모두 오프라인, 접속 시 살아난다
    this.dirty = false;
    return true;
  }
}

module.exports = { World };
