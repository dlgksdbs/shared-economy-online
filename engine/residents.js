'use strict';
// AI 주민 — 각자 성격·직업·욕구·일정·기억을 가진 56명이 실제로 마을을 걷고 일한다.
const D = require('./defs');
const { SHOPS, JOBS } = require('./defs');

const ROSTER = [
  ['farmer', 6], ['miner', 5], ['woodcutter', 4], ['fisher', 3], ['blacksmith', 2],
  ['cook', 3], ['merchant', 3], ['courier', 3], ['repairman', 2], ['guard', 5],
  ['herbalist', 3], ['carpenter', 3], ['alchemist', 1], ['black_broker', 1],
  ['idle', 12],
];

const SAY = {
  work: ['오늘은 손이 잘 붙네.', '허리 좀 펴야겠다.', '이 정도면 저녁값은 나오겠어.', '요즘 장사가 어때?'],
  social: ['좋은 저녁이야.', '요즘 마을이 조용해서 좋아.', '혹시 그 얘기 들었어?', '밤에 우물 쪽은 가지 마.', '새로 온 사람 봤어?'],
  eat: ['스튜가 진하네.', '여기 빵 진짜 맛있어.', '한 잔 더 할까?'],
  morning: ['좋은 아침이야.', '밤새 바람이 세더라.', '오늘은 일이 많아.'],
  night: ['이제 들어가야지.', '별이 참 많네.', '문 잘 잠그고 자.'],
};

let rnd = Math.random;
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function shopFor(job) {
  const map = { merchant: 'general', blacksmith: 'smithy', cook: 'tavern', farmer: 'farmstall', alchemist: 'alchemy', black_broker: 'blackmarket' };
  return map[job] || null;
}

function stationFor(world, job) {
  const s = world.layout.stations;
  const find = (name) => s.find((x) => x.station === name);
  switch (job) {
    case 'farmer': return find('field');
    case 'miner': return find('mine');
    case 'woodcutter': return find('forest');
    case 'fisher': return find('pond');
    case 'blacksmith': return find('anvil');
    case 'cook': return world.shopKeepers.tavern?.station || find('kitchen');
    case 'merchant': return find('order') || { x: 0, z: 0 };
    case 'courier': return find('delivery');
    case 'repairman': return find('workbench');
    case 'herbalist': return find('herb');
    case 'carpenter': return find('workbench');
    case 'alchemist': return find('alembic');
    case 'black_broker': return world.layout.stations.find((x) => x.building === 'underground' && x.prop === 'counter') || { x: 0, z: 0 };
    default: return null;
  }
}

function createResidents(world) {
  const layout = world.layout;
  const houseIds = ['house_a', 'house_b', 'house_c', 'fishery', 'tavern', 'barn', 'alchemist'];
  const names = D.NPC_NAMES.slice();
  // 이름 섞기 (시드 고정)
  const seed = 20261205;
  let rs = seed;
  const srnd = () => { rs = (rs * 1103515245 + 12345) & 0x7fffffff; return rs / 0x7fffffff; };
  for (let i = names.length - 1; i > 0; i--) {
    const j = Math.floor(srnd() * (i + 1));
    [names[i], names[j]] = [names[j], names[i]];
  }
  const roster = [];
  for (const [job, n] of ROSTER) for (let i = 0; i < n; i++) roster.push(job);

  const npcs = [];
  let idx = 0;
  for (const job of roster) {
    const id = 'n' + (idx + 1);
    const name = names[idx % names.length];
    const trait = D.TRAITS[Math.floor(srnd() * D.TRAITS.length)];
    const npc = {
      id, name, index: idx,
      age: 19 + Math.floor(srnd() * 45),
      gender: srnd() < 0.5 ? 'f' : 'm',
      skin: D.SKIN_TONES[Math.floor(srnd() * D.SKIN_TONES.length)],
      hair: D.HAIR_COLORS[Math.floor(srnd() * D.HAIR_COLORS.length)],
      hairStyle: D.HAIR_STYLES[Math.floor(srnd() * D.HAIR_STYLES.length)],
      shirt: D.CLOTH_COLORS[Math.floor(srnd() * D.CLOTH_COLORS.length)],
      pants: D.PANTS_COLORS[Math.floor(srnd() * D.PANTS_COLORS.length)],
      height: 1.62 + srnd() * 0.24,
      build: 0.92 + srnd() * 0.2,
      traits: {
        kind: trait === 'kind' ? 0.9 : 0.35 + srnd() * 0.5,
        greedy: trait === 'greedy' ? 0.9 : srnd() * 0.5,
        diligence: trait === 'diligent' ? 0.9 : 0.3 + srnd() * 0.6,
        curiosity: trait === 'curious' ? 0.9 : srnd() * 0.7,
        sociability: trait === 'social' ? 0.9 : 0.25 + srnd() * 0.7,
        caution: trait === 'cautious' ? 0.9 : 0.2 + srnd() * 0.7,
      },
      trait,
      job, jobName: job === 'idle' ? '무직' : (JOBS[job] ? JOBS[job].name : '무직'),
      shopId: null,
      home: houseIds[idx % houseIds.length],
      bed: null,
      workBuilding: null,
      station: null,
      x: 0, z: 0, yaw: 0,
      path: [], target: null, state: 'idle', stateSince: world.tick,
      indoor: false, building: null,
      speed: 1.18 + srnd() * 0.25,
      money: 60 + Math.floor(srnd() * 160),
      inv: {},
      needs: { hunger: 15 + srnd() * 30, energy: 60 + srnd() * 30, social: 40 + srnd() * 30 },
      memory: [],
      relations: {},
      known: {},
      skills: {},
      workProgress: 0,
      idleUntil: 0,
      lastSaid: 0,
      talkingTo: null,
      chaseTarget: null,
      shopId: shopFor(job),
      stat: { made: 0, sold: 0, talks: 0, crimes: 0, caught: 0 },
      alive: true,
    };
    // 한 가게에 주인은 한 명. 두 번째 요리사는 빵집으로, 남는 상인은 창고로.
    if (npc.shopId && world.shopKeepers[npc.shopId]) {
      if (npc.job === 'cook' && !world.shopKeepers.bakery) npc.shopId = 'bakery';
      else npc.shopId = null;
    }
    // 상점 주인은 그 가게 카운터 뒤에서 일한다
    if (npc.shopId) {
      const shopDef = SHOPS[npc.shopId];
      const b = layout.buildings.find((bb) => bb.id === shopDef.building);
      if (b) {
        const counter = b.props.find((p) => p.type === 'counter');
        npc.station = counter ? { x: counter.x, z: counter.z - 1.95, building: b.id } : { x: b.x, z: b.z, building: b.id };
        npc.workBuilding = b.id;
      }
    }
    if (!npc.station) {
      const st = stationFor(world, job);
      if (st) npc.station = { x: st.x, z: st.z, building: st.building };
    }
    // 상점 주인 배정 (가게마다 한 명)
    if (npc.shopId && !world.shopKeepers[npc.shopId]) world.shopKeepers[npc.shopId] = npc;
    if (npc.job === 'merchant' && !npc.shopId) {
      const wb = world.layout.stations.find((x) => x.station === 'workbench' && x.building === 'warehouse');
      if (wb) npc.station = { x: wb.x, z: wb.z, building: 'warehouse' };
      npc.workBuilding = 'warehouse';
    }
    // 집 배정
    const hb = layout.buildings.find((b) => b.id === npc.home);
    if (hb) {
      const beds = hb.props.filter((p) => p.type === 'bed');
      const used = world._bedUse[npc.home] || 0;
      if (beds[used]) { npc.bed = { x: beds[used].x, z: beds[used].z }; }
      world._bedUse[npc.home] = used + 1;
    }
    if (!npc.bed) {
      const hb2 = layout.buildings.find((b) => b.id === npc.home);
      npc.bed = hb2 ? { x: hb2.x + (srnd() - 0.5) * 2, z: hb2.z - 1 } : { x: 0, z: 0 };
    }
    // 시작 위치 — 낮이면 일터, 밤이면 집. 마을이 처음부터 살아 있게.
    const home = layout.buildings.find((b) => b.id === npc.home);
    const h0 = world.time.hour;
    if (npc.job === 'guard') {
      const pt = PATROL[Math.floor(srnd() * PATROL.length)];
      npc.x = pt.x; npc.z = pt.z;
    } else if (npc.job === 'idle') {
      npc.x = -6 + srnd() * 12; npc.z = 2 + srnd() * 10;
    } else if (npc.station && h0 >= 7 && h0 < 20) {
      npc.x = npc.station.x + (srnd() - 0.5) * 0.9;
      npc.z = npc.station.z + (srnd() - 0.5) * 0.9;
      if (npc.shopId) npc.yaw = 0;
    } else {
      npc.x = home ? home.x + (srnd() - 0.5) * 4 : (srnd() - 0.5) * 10;
      npc.z = home ? home.z + home.d / 2 + 1.2 + srnd() * 2 : 10 + srnd() * 6;
    }
    npc.yaw = srnd() * Math.PI * 2;
    // 성격에 따른 관계 초기값
    npcs.push(npc);
    idx++;
  }

  // 창고지기·경비 초소 등 특수 위치
  for (const npc of npcs) {
    if (npc.job === 'guard') { npc.workBuilding = 'guardpost'; npc.station = null; }
    if (npc.job === 'courier') { npc.workBuilding = 'warehouse'; }
    if (npc.job === 'idle') { npc.station = { x: 0, z: 0, building: null }; }
  }
  return npcs;
}

function assign(world, npc, x, z, state) {
  // 같은 일터에 여러 명이 서도 겹치지 않게 자리마다 조금씩 흩어 놓는다.
  if (state === 'work' && !npc.shopId) {
    const ang = npc.index * 2.399;
    const rad = 1.0 + (npc.index % 3) * 0.85;
    x += Math.cos(ang) * rad;
    z += Math.sin(ang) * rad;
  }
  npc.target = { x, z };
  npc.state = state;
  npc.stateSince = world.tick;
  npc.path = world.nav.findPath(npc.x, npc.z, x, z) || [];
  npc.indoor = false;
}

function buildingAt(world, x, z) {
  for (const b of world.layout.buildings) {
    if (Math.abs(x - b.x) <= b.w / 2 - 0.15 && Math.abs(z - b.z) <= b.d / 2 - 0.15) return b;
  }
  return null;
}

function walk(world, npc, dtMs) {
  if (!npc.path.length) return true;
  const step = npc.speed * (dtMs / 1000) * (npc.rush ? 1.55 : 1);
  let remain = step;
  while (remain > 0 && npc.path.length) {
    const wp = npc.path[0];
    const dx = wp.x - npc.x, dz = wp.z - npc.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.08) { npc.path.shift(); continue; }
    const take = Math.min(dist, remain);
    npc.x += (dx / dist) * take;
    npc.z += (dz / dist) * take;
    npc.yaw = Math.atan2(dx, dz);
    remain -= take;
    if (take >= dist - 1e-6) npc.path.shift();
  }
  return npc.path.length === 0;
}

function faceTo(npc, x, z) {
  npc.yaw = Math.atan2(x - npc.x, z - npc.z);
}

function say(world, npc, text, kind) {
  const now = world.tick;
  if (now - npc.lastSaid < 110) return;
  npc.lastSaid = now;
  world.say({ npc: npc.id, name: npc.name, text, x: npc.x, z: npc.z, kind: kind || 'talk' });
}

function lerpYaw(a, b, t) { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; }

function relation(npc, otherId) {
  return npc.relations[otherId] || 0;
}
function addRelation(npc, otherId, v) {
  npc.relations[otherId] = clamp(relation(npc, otherId) + v, -100, 100);
}

function startSleep(world, npc) {
  if (npc.state === 'sleep') return;
  const bed = npc.bed;
  assign(world, npc, bed.x, bed.z, 'sleep');
  npc.sleepTarget = bed;
}

function goEat(world, npc) {
  if (npc.state === 'eat') return;
  const tavern = world.layout.buildings.find((b) => b.id === 'tavern');
  const counter = tavern.props.find((p) => p.type === 'counter');
  const spot = { x: counter.x + 2.6, z: counter.z + 2.2 };
  assign(world, npc, spot.x, spot.z, 'eat');
  npc.eatAt = 'tavern';
}

function chooseWander(world, npc) {
  const hour = world.time.hour;
  let spots;
  if (hour >= 18 && hour < 23) {
    spots = [world.layout.buildings.find((b) => b.id === 'tavern')].filter(Boolean).map((b) => ({ x: b.x + (rnd() - 0.5) * 3, z: b.z + b.d / 2 - 1 }));
  } else {
    spots = [
      { x: (rnd() - 0.5) * 26, z: (rnd() - 0.5) * 22 },
      { x: -50 + rnd() * 4, z: 36 + rnd() * 6 },
      { x: 4 + rnd() * 4, z: 42 + rnd() * 6 },
      { x: -46 + rnd() * 6, z: -30 + rnd() * 4 },
      { x: 14 + rnd() * 8, z: 2 + rnd() * 8 },
      { x: -20 + rnd() * 8, z: 8 + rnd() * 4 },
    ];
  }
  const s = pick(spots);
  assign(world, npc, s.x, s.z, 'social');
}

const PATROL = [
  { x: -20, z: -18 }, { x: 20, z: -18 }, { x: 0, z: 22 }, { x: -30, z: 14 }, { x: 30, z: 14 }, { x: 0, z: 0 }, { x: 40, z: -14 },
];

function produce(world, npc) {
  const job = npc.job;
  const add = (k, n) => {
    const safe = Number.isFinite(n) ? n : 1;
    npc.inv[k] = (Number.isFinite(npc.inv[k]) ? npc.inv[k] : 0) + safe;
    npc.stat.made += safe;
  };
  switch (job) {
    case 'farmer': add(rnd() < 0.35 ? 'herb' : 'wheat', 1); break;
    case 'miner': add(rnd() < 0.25 ? 'stone' : 'ore', 1); break;
    case 'woodcutter': add(rnd() < 0.3 ? 'mushroom' : 'wood', 1); break;
    case 'fisher': add('fish', 1); break;
    case 'herbalist': add('herb', 1); break;
    case 'blacksmith': add(rnd() < 0.5 ? 'iron' : (rnd() < 0.5 ? 'tool' : 'lockpick'), 1); break;
    case 'cook': add(rnd() < 0.4 ? 'bread' : 'meal', 1); break;
    case 'merchant': add(rnd() < 0.5 ? 'bread' : 'torch', 1); break;
    case 'carpenter': add(rnd() < 0.5 ? 'plank' : 'furniture', 1); break;
    case 'repairman': add('tool', 1); break;
    case 'alchemist': add(rnd() < 0.5 ? 'salve' : 'potion', 1); break;
    default: break;
  }
  if (npc.job !== 'idle' && npc.job !== 'guard' && npc.job !== 'courier') {
    const skill = JOBS[job] && JOBS[job].skill;
    if (skill) npc.skills[skill] = (npc.skills[skill] || 0) + 0.4;
  }
}

function sellInventory(world, npc) {
  const shops = ['general', 'smithy', 'tavern', 'bakery', 'farmstall', 'alchemy'];
  for (const sid of shops) {
    if (!world.economy.isOpen(sid)) continue;
    const s = world.economy.shop(sid);
    for (const [item, qty] of Object.entries(npc.inv)) {
      if (!s.buys.has(item)) continue;
      const give = Math.min(qty, 2);
      world.economy.npcSell(npc, sid, item, give);
      if (!Number.isFinite(npc.inv[item]) || npc.inv[item] <= 0) delete npc.inv[item];
    }
  }
}

function countItems(npc) {
  return Object.values(npc.inv).reduce((a, b) => a + b, 0);
}

function tickResidents(world, dtMs) {
  const mins = dtMs / world.gameMinMs;
  const hour = world.time.hour;
  for (const npc of world.npcs) {
    if (!npc.alive) continue;
    // ── 욕구 ──────────────────────────────────────────────────────────────
    if (npc.state !== 'sleep') {
      npc.needs.hunger = clamp(npc.needs.hunger + 0.26 * mins, 0, 100);
      npc.needs.energy = clamp(npc.needs.energy - 0.2 * mins, 0, 100);
      npc.needs.social = clamp(npc.needs.social + 0.12 * mins, 0, 100);
    }
    const arrived = walk(world, npc, dtMs);
    // 암시장 브로커는 지하 상점을 지킨다 (마을 길찾기 밖)
    if (npc.job === 'black_broker') {
      npc.x = npc.station.x; npc.z = npc.station.z;
      npc.state = 'work'; npc.indoor = true; npc.building = 'underground';
      npc.yaw = Math.PI;
      continue;
    }
    const b = buildingAt(world, npc.x, npc.z);
    npc.building = b ? b.id : null;
    npc.indoor = !!b;

    // 경비의 추격은 모든 일정보다 우선
    if (npc.job === 'guard' && npc.chaseTarget) {
      const target = world.getPlayer(npc.chaseTarget);
      if (!target || !target.online || target.wanted <= 0) { npc.chaseTarget = null; npc.state = 'patrol'; }
      else {
        const d = Math.hypot(target.x - npc.x, target.z - npc.z);
        npc.rush = true;
        if (d > 1.6) {
          if (!npc.path.length || world.tick % 8 === 0) {
            npc.path = world.nav.findPath(npc.x, npc.z, target.x, target.z) || [];
            npc.target = { x: target.x, z: target.z };
          }
          npc.state = 'chase';
        } else {
          npc.state = 'chase';
          world.guardCatch(npc, target);
        }
        continue;
      }
    }

    switch (npc.state) {
      case 'sleep': {
        npc.needs.energy = clamp(npc.needs.energy + 1.1 * mins, 0, 100);
        npc.needs.hunger = clamp(npc.needs.hunger + 0.04 * mins, 0, 100);
        const bedDist = Math.hypot(npc.x - npc.bed.x, npc.z - npc.bed.z);
        if (!npc.path.length && bedDist < 2.2) { npc.x = npc.bed.x; npc.z = npc.bed.z; }
        else if (!npc.path.length && bedDist >= 2.2 && world.tick - npc.stateSince > 40) {
          npc.x = npc.bed.x; npc.z = npc.bed.z;
        }
        const wakeTime = 6;
        if (hour >= wakeTime && hour < 22 && npc.needs.energy > 70) {
          npc.state = 'idle'; npc.stateSince = world.tick;
          npc.path = world.nav.findPath(npc.x, npc.z, npc.bed.x, npc.bed.z + 2.4) || [];
        }
        break;
      }
      case 'work': {
        const nearStation = !npc.station || Math.hypot(npc.x - npc.station.x, npc.z - npc.station.z) < 3.0;
        if ((arrived || !npc.path.length) && nearStation) {
          // 가까이 온 손님(플레이어)을 바라본다
          let faceP = null, fd = 7;
          for (const p of world.players.values()) {
            if (!p.online || p.building !== npc.building) continue;
            const d = Math.hypot(p.x - npc.x, p.z - npc.z);
            if (d < fd) { fd = d; faceP = p; }
          }
          if (faceP) npc.yaw = lerpYaw(npc.yaw, Math.atan2(faceP.x - npc.x, faceP.z - npc.z), 0.15);
          else if (npc.building) npc.yaw = lerpYaw(npc.yaw, 0, 0.06);
          npc.workProgress += mins;
          if (npc.job === 'courier') {
            npc.workProgress += mins;
            npc.needs.energy = clamp(npc.needs.energy - 0.05 * mins, 0, 100);
            if (npc.workProgress > 8) { npc.workProgress = 0; npc.money += 8; addRelation(npc, 'village', 0.1); }
          } else if (npc.job !== 'guard' && npc.workProgress > 4.2) {
            npc.workProgress = 0;
            produce(world, npc);
            npc.needs.energy = clamp(npc.needs.energy - 0.6, 0, 100);
          }
          if (countItems(npc) >= 6) { sellInventory(world, npc); }
          if (rnd() < 0.0022) say(world, npc, pick(SAY.work), 'work');
        }
        // 점심·저녁·귀가
        if (npc.needs.hunger > 72) { goEat(world, npc); break; }
        if (npc.needs.energy < 16) { startSleep(world, npc); break; }
        if (hour >= 18) { chooseWander(world, npc); break; }
        if (hour >= 12 && hour < 13 && !npc._lunched) { npc._lunched = true; goEat(world, npc); break; }
        if (hour >= 13) npc._lunched = false;
        break;
      }
      case 'eat': {
        if (arrived || !npc.path.length) {
          faceTo(npc, npc.x + 1, npc.z);
          const price = world.economy.price('tavern', 'meal');
          if (npc.money >= price && (world.economy.shop('tavern').stock.meal || 0) > 0) {
            if (world.economy.npcBuy(npc, 'tavern', 'meal', 1)) {
              npc.needs.hunger = clamp(npc.needs.hunger - 62, 0, 100);
              npc.inv.meal = npc.inv.meal || 1;
              if (rnd() < 0.3) npc.money += 0;
              if (rnd() < 0.08) say(world, npc, pick(SAY.eat), 'eat');
            }
          } else {
            npc.needs.hunger = clamp(npc.needs.hunger - 25, 0, 100);
          }
          npc.state = 'idle';
          npc.stateSince = world.tick;
          npc.idleUntil = world.tick + 18 + Math.floor(rnd() * 20);
        }
        break;
      }
      case 'social': {
        if (arrived || !npc.path.length) {
          // 가까운 주민과 대화
          let other = null, best = 6;
          for (const o of world.npcs) {
            if (o === npc || o.state === 'sleep' || o.indoor !== npc.indoor) continue;
            const d = Math.hypot(o.x - npc.x, o.z - npc.z);
            if (d < best) { best = d; other = o; }
          }
          if (other) {
            faceTo(npc, other.x, other.z);
            npc.needs.social = clamp(npc.needs.social - 18, 0, 100);
            other.needs.social = clamp(other.needs.social - 18, 0, 100);
            addRelation(npc, other.id, 1.2);
            addRelation(other, npc.id, 1.2);
            npc.stat.talks++; other.stat.talks++;
            world.social.transfer(npc, other);
            if (rnd() < 0.22) say(world, npc, pick(SAY.social), 'social');
            if (rnd() < 0.08) say(world, other, pick(SAY.social), 'social');
          }
          npc.idleUntil = world.tick + 60 + Math.floor(rnd() * 80);
          npc.state = 'idle';
        }
        break;
      }
      case 'patrol': {
        if (arrived || !npc.path.length) {
          const spot = PATROL[Math.floor(rnd() * PATROL.length)];
          assign(world, npc, spot.x, spot.z, 'patrol');
          npc.idleUntil = world.tick + 200;
        }
        break;
      }
      case 'chase': break;
      case 'idle':
      default: {
        // 주민도 가게에서 소비한다 — 경제가 순환하도록
        if (rnd() < 0.03 && npc.money > 60 && hour >= 7 && hour < 22) {
          const sid = rnd() < 0.5 ? 'tavern' : 'general';
          const item = sid === 'tavern' ? (rnd() < 0.6 ? 'meal' : 'ale') : (rnd() < 0.7 ? 'bread' : 'torch');
          if (world.economy.npcBuy(npc, sid, item, 1)) {
            if (item === 'meal' || item === 'bread') npc.needs.hunger = Math.max(0, npc.needs.hunger - 25);
          }
        }
        if (world.tick < npc.idleUntil) {
          npc.needs.energy = clamp(npc.needs.energy - 0.05 * mins, 0, 100);
          if (rnd() < 0.001) say(world, npc, pick(hour < 10 ? SAY.morning : hour >= 20 ? SAY.night : SAY.social), 'idle');
          break;
        }
        // 일정 결정
        if (hour >= 23 || hour < 6) {
          startSleep(world, npc);
        } else if (npc.needs.hunger > 70) {
          goEat(world, npc);
        } else if (npc.needs.energy < 14) {
          startSleep(world, npc);
        } else if (npc.job === 'guard' && hour >= 6 && hour < 22) {
          const spot = PATROL[Math.floor(rnd() * PATROL.length)];
          assign(world, npc, spot.x, spot.z, 'patrol');
        } else if (npc.job === 'black_broker') {
          assign(world, npc, npc.station.x, npc.station.z, 'work');
        } else if (npc.job === 'courier' && hour >= 7 && hour < 20) {
          const spots = [[-24, -20], [24, -20], [46, -4], [-26, -4], [24, -3], [-44, 30]];
          const s = spots[Math.floor(rnd() * spots.length)];
          assign(world, npc, s[0], s[1], 'work');
        } else if (npc.job !== 'idle' && npc.station && hour >= 7 && hour < 18) {
          assign(world, npc, npc.station.x, npc.station.z, 'work');
        } else if (hour >= 18 || (hour >= 6 && hour < 7)) {
          chooseWander(world, npc);
        } else {
          assign(world, npc, npc.station ? npc.station.x : 0, npc.station ? npc.station.z : 5, 'work');
        }
        npc.idleUntil = world.tick + 120;
      }
    }
    // 가끔 주민도 훔친다 — 같은 규칙(목격·소문·경비)
    if (world.tick % 400 === 0 && npc.job === 'idle' && npc.traits.greedy > 0.75 && npc.money < 40 && !npc.indoor && hour > 8 && hour < 20 && rnd() < 0.25) {
      world.npcAttemptSteal(npc);
    }
  }
}

module.exports = { createResidents, tickResidents, buildingAt, sellInventory, say, addRelation, faceTo };
