'use strict';
// ─────────────────────────────────────────────────────────────────────────────
// 아르벨 마을 — 3D 배치도. 서버(충돌·길찾기·상호작용)와 클라이언트(렌더링)가
// 같은 데이터를 쓰기 때문에 보이는 것과 실제로 막히는 것이 어긋나지 않는다.
// ─────────────────────────────────────────────────────────────────────────────

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PROP_SPECS = {
  counter:    { w: 6.0, d: 1.0, h: 1.05, solid: true },
  shelf:      { w: 3.0, d: 0.5, h: 2.30, solid: true },
  table:      { w: 2.2, d: 1.1, h: 0.80, solid: true },
  chair:      { w: 0.6, d: 0.6, h: 0.90, solid: false },
  bed:        { w: 1.4, d: 2.2, h: 0.60, solid: true },
  forge:      { w: 3.0, d: 2.0, h: 1.60, solid: true },
  anvil:      { w: 1.2, d: 0.8, h: 0.95, solid: true },
  oven:       { w: 2.0, d: 1.6, h: 1.85, solid: true },
  mill:       { w: 1.6, d: 1.6, h: 1.60, solid: true },
  workbench:  { w: 3.0, d: 1.2, h: 0.95, solid: true },
  loom:       { w: 1.8, d: 1.2, h: 1.45, solid: true },
  alembic:    { w: 1.4, d: 1.4, h: 1.45, solid: true },
  cauldron:   { w: 1.6, d: 1.6, h: 1.20, solid: true },
  barrel:     { w: 1.0, d: 1.0, h: 1.05, solid: true },
  crate:      { w: 1.2, d: 1.2, h: 1.00, solid: true },
  chest:      { w: 1.6, d: 0.9, h: 0.90, solid: true },
  noticeboard:{ w: 2.6, d: 0.3, h: 2.10, solid: true },
  desk:       { w: 3.0, d: 1.4, h: 0.95, solid: true },
  bench:      { w: 2.0, d: 0.7, h: 0.80, solid: true },
  hearth:     { w: 2.4, d: 0.8, h: 1.20, solid: true },
  weaponrack: { w: 1.6, d: 0.5, h: 1.60, solid: true },
  grain:      { w: 1.2, d: 1.2, h: 0.90, solid: true },
  hay:        { w: 1.6, d: 1.1, h: 1.00, solid: true },
  cart:       { w: 2.6, d: 1.4, h: 1.20, solid: true },
  well:       { w: 2.4, d: 2.4, h: 1.20, solid: true },
  statue:     { w: 1.6, d: 1.6, h: 2.40, solid: true },
  altar:      { w: 2.6, d: 1.2, h: 1.00, solid: true },
  ladder:     { w: 1.1, d: 1.1, h: 2.20, solid: false },
  campfire:   { w: 1.2, d: 1.2, h: 0.50, solid: false },
  rug:        { w: 2.6, d: 2.0, h: 0.02, solid: false },
  plant:      { w: 0.6, d: 0.6, h: 1.10, solid: false },
  sack:       { w: 0.8, d: 0.8, h: 0.90, solid: false },
  signpost:   { w: 0.4, d: 0.4, h: 2.00, solid: false },
  bookshelf:  { w: 2.4, d: 0.5, h: 2.20, solid: true },
  fishrack:   { w: 2.2, d: 0.7, h: 1.80, solid: true },
  boat:       { w: 3.4, d: 1.2, h: 0.55, solid: true },
  orevein:    { w: 1.8, d: 1.4, h: 1.30, solid: true },
};

function rectCollider(list, cx, cz, w, d, h, tag, y) {
  list.push({ x: +cx.toFixed(2), z: +cz.toFixed(2), w: +w.toFixed(2), d: +d.toFixed(2), h: h || 2.5, tag: tag || '', y: y || 0 });
}

const BUILDING_DEFS = [
  {
    id: 'townhall', name: '아르벨 시청', type: 'townhall', x: 0, z: -30, w: 18, d: 12, h: 7.2,
    wall: '#d9cbb0', roof: '#7a3b34', roofType: 'gable', sign: '시청 · 아르벨', door: 0,
    props: [
      { type: 'noticeboard', rx: 0, rz: -4.6, station: 'news', label: '마을 게시판' },
      { type: 'desk', rx: 4.8, rz: 1.6, station: 'bank', label: '마을 금고' },
      { type: 'desk', rx: -4.8, rz: 1.6, station: 'jobs', label: '직업 접수처' },
      { type: 'bench', rx: -4.2, rz: -2.4, rot: 0 }, { type: 'bench', rx: 4.2, rz: -2.4, rot: 0 },
      { type: 'bookshelf', rx: 7.2, rz: -4.4, rot: -Math.PI / 2 },
      { type: 'plant', rx: -7.2, rz: 3.4 }, { type: 'plant', rx: 7.2, rz: 3.4 },
      { type: 'rug', rx: 0, rz: -1.0 },
    ],
  },
  {
    id: 'general', name: '아르벨 잡화점', type: 'shop', shop: 'general', x: -24, z: -26.5, w: 13, d: 10, h: 6.0,
    wall: '#cfc0a3', roof: '#4e6b57', roofType: 'gable', sign: '잡화점', door: 0,
    props: [
      { type: 'counter', rx: 0, rz: 1.4 },
      { type: 'shelf', rx: -4.6, rz: -4.4 }, { type: 'shelf', rx: 0, rz: -4.4 }, { type: 'shelf', rx: 4.6, rz: -4.4 },
      { type: 'shelf', rx: -5.9, rz: -1.6, rot: Math.PI / 2 }, { type: 'shelf', rx: 5.9, rz: -1.6, rot: Math.PI / 2 },
      { type: 'crate', rx: -5.6, rz: 3.4 }, { type: 'barrel', rx: 4.8, rz: 3.2 },
      { type: 'rug', rx: 0, rz: 0.2 },
    ],
  },
  {
    id: 'blacksmith', name: '불꽃 대장간', type: 'smithy', shop: 'smithy', x: 24, z: -26.5, w: 13, d: 10, h: 6.2,
    wall: '#b9a894', roof: '#5a4a3f', roofType: 'gable', sign: '대장간', door: 0,
    props: [
      { type: 'forge', rx: -3.8, rz: -3.6, station: 'forge', label: '용광로' },
      { type: 'anvil', rx: -0.4, rz: -2.2, station: 'anvil', label: '모루' },
      { type: 'workbench', rx: 4.2, rz: -4.0, station: 'workbench', label: '작업대' },
      { type: 'weaponrack', rx: 5.9, rz: -1.2, rot: Math.PI / 2 },
      { type: 'barrel', rx: -5.6, rz: 1.2 }, { type: 'crate', rx: 5.6, rz: 3.2 },
    ],
  },
  {
    id: 'tavern', name: '은빛 사슴 여관', type: 'tavern', shop: 'tavern', x: 24, z: -9, w: 14, d: 11, h: 6.6,
    wall: '#c9b191', roof: '#6b3f2e', roofType: 'gable', sign: '은빛 사슴', door: 0,
    props: [
      { type: 'counter', rx: -1.4, rz: 1.2, station: 'order', label: '여관 주문대' },
      { type: 'hearth', rx: 5.6, rz: -4.4 },
      { type: 'cauldron', rx: 2.2, rz: -4.2, station: 'kitchen', label: '주방 솥' },
      { type: 'oven', rx: -4.8, rz: -4.4 },
      { type: 'table', rx: 4.4, rz: 1.6 }, { type: 'chair', rx: 4.4, rz: 2.6 }, { type: 'chair', rx: 4.4, rz: 0.6 },
      { type: 'table', rx: -5.0, rz: 2.2 }, { type: 'chair', rx: -5.0, rz: 3.2 }, { type: 'chair', rx: -5.0, rz: 1.2 },
      { type: 'barrel', rx: -6.0, rz: -1.6 }, { type: 'barrel', rx: -6.0, rz: -0.4 },
      { type: 'rug', rx: -1.4, rz: 2.8 },
      { type: 'bed', rx: 6.0, rz: 3.6 },
    ],
  },
  {
    id: 'bakery', name: '밀가루 빵집', type: 'bakery', shop: 'bakery', x: -26, z: -9, w: 11, d: 9, h: 5.4,
    wall: '#e0cfae', roof: '#8a5a34', roofType: 'gable', sign: '빵집', door: 0,
    props: [
      { type: 'counter', rx: 0, rz: 1.2 },
      { type: 'oven', rx: -3.4, rz: -2.8, station: 'oven', label: '화덕' },
      { type: 'mill', rx: 2.8, rz: -2.8, station: 'mill', label: '맷돌' },
      { type: 'table', rx: 3.6, rz: 1.8 }, { type: 'shelf', rx: -4.5, rz: -0.6, rot: Math.PI / 2 },
      { type: 'sack', rx: -2.2, rz: 3.2 }, { type: 'sack', rx: -1.4, rz: 3.3 },
    ],
  },
  {
    id: 'guardpost', name: '경비 초소', type: 'guardpost', x: -14, z: -13, w: 7, d: 6, h: 4.4,
    wall: '#b8b4a4', roof: '#3f4a52', roofType: 'flat', sign: '경비', door: 0,
    props: [
      { type: 'desk', rx: 0, rz: -1.8, station: 'patrol', label: '순찰 기록판' },
      { type: 'weaponrack', rx: -2.7, rz: -0.2, rot: Math.PI / 2 },
      { type: 'crate', rx: 2.4, rz: 1.6 },
    ],
  },
  {
    id: 'warehouse', name: '마을 창고', type: 'warehouse', x: 46, z: -9, w: 12, d: 10, h: 6.4,
    wall: '#a8a091', roof: '#4a4a4a', roofType: 'gable', sign: '창고', door: 0,
    props: [
      { type: 'crate', rx: -4.0, rz: -3.4 }, { type: 'crate', rx: -2.4, rz: -3.4 }, { type: 'crate', rx: -4.0, rz: -2.0 },
      { type: 'crate', rx: 4.2, rz: -3.6 }, { type: 'crate', rx: 4.2, rz: -2.2 }, { type: 'barrel', rx: 2.6, rz: -4.0 },
      { type: 'workbench', rx: 0, rz: -3.9, station: 'workbench', label: '수리 작업대' },
      { type: 'desk', rx: 3.6, rz: 2.2, station: 'delivery', label: '배달 접수대' },
      { type: 'cart', rx: -4.0, rz: 3.0 },
    ],
  },
  {
    id: 'house_a', name: '언덕 위 집', type: 'house', x: -42, z: 10, w: 10, d: 8, h: 5.0,
    wall: '#d5c4a4', roof: '#6a4a3a', roofType: 'gable', sign: '', door: 0,
    props: [
      { type: 'bed', rx: -3.2, rz: -2.2, home: true }, { type: 'bed', rx: -1.4, rz: -2.2, home: true },
      { type: 'table', rx: 2.4, rz: 0.2 }, { type: 'chair', rx: 2.4, rz: 1.2 }, { type: 'chair', rx: 3.6, rz: 0.2 },
      { type: 'hearth', rx: 3.9, rz: -3.0 }, { type: 'shelf', rx: -3.9, rz: 1.6, rot: Math.PI / 2 },
      { type: 'chest', rx: 0.4, rz: -3.2 }, { type: 'rug', rx: 0.6, rz: 0.4 },
    ],
  },
  {
    id: 'house_b', name: '광장 옆 집', type: 'house', x: 20, z: 24, w: 10, d: 8, h: 5.0,
    wall: '#d9c8ac', roof: '#4f5f6a', roofType: 'gable', sign: '', door: 0,
    props: [
      { type: 'bed', rx: -3.2, rz: -2.2, home: true }, { type: 'bed', rx: -1.4, rz: -2.2, home: true },
      { type: 'table', rx: 2.4, rz: 0.2 }, { type: 'chair', rx: 2.4, rz: 1.2 },
      { type: 'hearth', rx: 3.9, rz: -3.0 }, { type: 'shelf', rx: -3.9, rz: 1.6, rot: Math.PI / 2 },
      { type: 'chest', rx: 0.4, rz: -3.2 },
    ],
  },
  {
    id: 'house_c', name: '동쪽 집', type: 'house', x: 40, z: 26, w: 11, d: 8, h: 5.2,
    wall: '#cfc3ad', roof: '#5f3f35', roofType: 'gable', sign: '', door: 0,
    props: [
      { type: 'bed', rx: -3.8, rz: -2.2, home: true }, { type: 'bed', rx: -2.0, rz: -2.2, home: true },
      { type: 'bed', rx: 3.4, rz: 2.4, home: true },
      { type: 'table', rx: 1.4, rz: 0.4 }, { type: 'chair', rx: 1.4, rz: 1.4 },
      { type: 'hearth', rx: 4.2, rz: -3.0 }, { type: 'chest', rx: 0.0, rz: -3.2 },
    ],
  },
  {
    id: 'fishery', name: '물빛 오두막', type: 'fishery', x: -14, z: 38, w: 11, d: 8, h: 4.8,
    wall: '#c2b79f', roof: '#4a5a5f', roofType: 'gable', sign: '어부', door: 0,
    props: [
      { type: 'counter', rx: 0, rz: 1.2 },
      { type: 'fishrack', rx: -4.4, rz: -0.8, rot: Math.PI / 2 },
      { type: 'crate', rx: 4.2, rz: -2.8 }, { type: 'barrel', rx: 4.4, rz: 0.2 },
      { type: 'bed', rx: -3.4, rz: 2.8 },
    ],
  },
  {
    id: 'barn', name: '넓은 헛간', type: 'barn', shop: 'farmstall', x: -44, z: 26, w: 15, d: 10, h: 7.0,
    wall: '#a6784e', roof: '#5a4030', roofType: 'gable', sign: '농장', door: 0,
    props: [
      { type: 'counter', rx: 0, rz: 1.6 },
      { type: 'mill', rx: 4.6, rz: -3.4, station: 'mill', label: '탈곡기' },
      { type: 'workbench', rx: -4.8, rz: -3.8, station: 'workbench', label: '농기구 작업대' },
      { type: 'hay', rx: -5.6, rz: 3.4 }, { type: 'hay', rx: 5.6, rz: 3.4 },
      { type: 'grain', rx: 3.4, rz: -1.2 }, { type: 'grain', rx: -2.2, rz: -1.0 },
      { type: 'barrel', rx: 6.0, rz: -0.6 },
      { type: 'loom', rx: 2.2, rz: 3.2, station: 'loom', label: '베틀' },
    ],
  },
  {
    id: 'alchemist', name: '호숫가 오두막', type: 'alchemist', shop: 'alchemy', x: 34, z: 48, w: 9, d: 8, h: 4.6,
    wall: '#bfb79c', roof: '#3f5a4a', roofType: 'gable', sign: '연금', door: 0, secret: true,
    props: [
      { type: 'alembic', rx: -1.8, rz: -2.2, station: 'alembic', label: '증류기' },
      { type: 'cauldron', rx: 2.2, rz: -2.2 },
      { type: 'counter', rx: 0, rz: 1.2 },
      { type: 'bookshelf', rx: -3.6, rz: -0.2, rot: Math.PI / 2 },
      { type: 'shelf', rx: 3.4, rz: -2.6 }, { type: 'bed', rx: 3.2, rz: 2.4 },
      { type: 'plant', rx: -2.8, rz: 2.8 },
    ],
  },
];

// 특수 실내(텔레포트로만 들어간다) — 마을 밖 좌표에 따로 세워 둔다.
const ROOM_DEFS = [
  {
    id: 'underground', name: '우물 아래 암시장', type: 'underground', x: 120, z: 0, w: 22, d: 14, h: 5.0,
    sealed: true, dark: true, noRoof: true, wall: '#4a4038', roof: '#241d18', sign: '', door: 0,
    props: [
      { type: 'counter', rx: 0, rz: -2.4, station: 'order' },
      { type: 'table', rx: -5.6, rz: -0.2 }, { type: 'chair', rx: -5.6, rz: 0.9 }, { type: 'chair', rx: -6.8, rz: -0.2 },
      { type: 'table', rx: 5.8, rz: -0.4 }, { type: 'chair', rx: 5.8, rz: 0.7 },
      { type: 'crate', rx: -7.8, rz: 3.4 }, { type: 'crate', rx: -7.8, rz: 2.1 }, { type: 'crate', rx: 7.9, rz: 3.4 },
      { type: 'barrel', rx: 8.0, rz: 1.2 }, { type: 'barrel', rx: -8.4, rz: -1.2 },
      { type: 'chest', rx: -3.6, rz: -5.2 }, { type: 'chest', rx: 3.8, rz: -5.2 },
      { type: 'shelf', rx: -10.4, rz: -1.4, rot: Math.PI / 2 }, { type: 'shelf', rx: 10.4, rz: -1.4, rot: Math.PI / 2 },
      { type: 'sack', rx: 2.2, rz: 3.6 }, { type: 'sack', rx: -2.0, rz: 3.6 },
      { type: 'ladder', rx: 0, rz: 5.6, station: 'exit_well', label: '우물 사다리' },
      { type: 'rug', rx: 0, rz: 1.0 },
    ],
  },
  {
    id: 'secret_forge', name: '비밀 공방', type: 'secret_forge', x: 120, z: 34, w: 16, d: 12, h: 4.4,
    sealed: true, dark: true, noRoof: true, wall: '#5a4a3a', roof: '#2a211a', sign: '', door: 0,
    props: [
      { type: 'forge', rx: -4.0, rz: -3.6 },
      { type: 'anvil', rx: 0, rz: -2.6, station: 'secret_anvil', label: '검은 모루' },
      { type: 'workbench', rx: 4.6, rz: -4.0, station: 'workbench' },
      { type: 'weaponrack', rx: 6.8, rz: -0.6, rot: Math.PI / 2 },
      { type: 'chest', rx: -5.8, rz: 2.4 }, { type: 'chest', rx: 5.8, rz: 2.8 },
      { type: 'shelf', rx: -7.4, rz: -1.0, rot: Math.PI / 2 },
      { type: 'barrel', rx: 6.8, rz: -3.6 }, { type: 'crate', rx: -6.6, rz: 3.9 },
      { type: 'ladder', rx: 0, rz: 4.8, station: 'exit_forge', label: '위로 통하는 사다리' },
    ],
  },
];

function build() {
  const rng = mulberry32(20261205);
  const colliders = [];
  const props = [];
  const interactables = [];
  const buildings = [];
  const stations = [];
  const homes = [];

  const addProp = (p) => { props.push(p); };
  const addBuilding = (def) => {
    const b = {
      id: def.id, name: def.name, type: def.type, x: def.x, z: def.z, w: def.w, d: def.d, h: def.h,
      wall: def.wall, roof: def.roof, roofType: def.roofType, sign: def.sign || '', shop: def.shop || null,
      door: { x: def.x + (def.door || 0), z: def.z + def.d / 2, w: 2.8 },
      sealed: !!def.sealed, dark: !!def.dark, noRoof: !!def.noRoof, secret: !!def.secret,
      props: [],
    };
    const w2 = def.w / 2, d2 = def.d / 2, t = 0.45;
    const gapL = def.x + (def.door || 0) - 1.4;
    const gapR = def.x + (def.door || 0) + 1.4;
    // 북·동·서 벽
    rectCollider(colliders, def.x, def.z - d2, def.w, t, def.h, 'wall', 0);
    rectCollider(colliders, def.x - w2, def.z, t, def.d, def.h, 'wall', 0);
    rectCollider(colliders, def.x + w2, def.z, t, def.d, def.h, 'wall', 0);
    // 남쪽 벽 — 출입문 폭만큼 비운다 (문이 실제로 통과된다)
    if (def.sealed) {
      rectCollider(colliders, def.x, def.z + d2, def.w, t, def.h, 'wall', 0);
    } else {
      const lw = gapL - (def.x - w2);
      const rw = (def.x + w2) - gapR;
      if (lw > 0.1) rectCollider(colliders, (def.x - w2 + gapL) / 2, def.z + d2, lw, t, def.h, 'wall', 0);
      if (rw > 0.1) rectCollider(colliders, (gapR + def.x + w2) / 2, def.z + d2, rw, t, def.h, 'wall', 0);
    }
    // 실내 바닥/천장은 클라이언트가 그린다. 가구는 충돌체로 등록.
    for (const p of (def.props || [])) {
      const spec = PROP_SPECS[p.type] || { w: 1, d: 1, h: 1, solid: true };
      const abs = {
        type: p.type, x: +(def.x + p.rx).toFixed(2), z: +(def.z + p.rz).toFixed(2),
        w: spec.w, d: spec.d, h: spec.h, rot: p.rot || 0, building: def.id,
        station: p.station || null, label: p.label || null, home: !!p.home, out: !!p.outside,
        solid: spec.solid !== false,
      };
      if (p.outside) { abs.x = def.x + p.rx; abs.z = def.z + p.rz; addProp(abs); }
      else b.props.push(abs);
      if (spec.solid && !p.outside) {
        const rw = Math.abs(abs.w * Math.cos(abs.rot)) + Math.abs(abs.d * Math.sin(abs.rot));
        const rd = Math.abs(abs.w * Math.sin(abs.rot)) + Math.abs(abs.d * Math.cos(abs.rot));
        rectCollider(colliders, abs.x, abs.z, rw, rd, abs.h, 'prop');
      }
      if (abs.station) stations.push({ station: abs.station, label: abs.label || '', x: abs.x, z: abs.z, building: def.id, r: 2.3, prop: abs.type });
      if (abs.home) homes.push({ building: def.id, x: abs.x, z: abs.z });
    }
    buildings.push(b);
    return b;
  };

  for (const def of BUILDING_DEFS) addBuilding(def);
  for (const def of ROOM_DEFS) addBuilding(def);

  // ── 광산: 통로와 비밀방 (건물 대신 바위 덩어리) ───────────────────────────
  const mineWalls = [
    [44.8, -38.8, 19.2, 23.2, 10],   // 통로 왼쪽 바위 덩어리
    [59.2, -38.8, 9.6, 23.2, 10],    // 통로 오른쪽 바위 덩어리
    [45.8, -28.4, 7.6, 2.4, 10],     // 입구 정면 왼쪽
    [58.2, -28.4, 7.6, 2.4, 10],     // 입구 정면 오른쪽
    [50.4, -50.4, 11.2, 2.2, 10],    // 통로 끝 벽 (비밀방 입구 비움)
    [61.25, -50.4, 5.5, 2.2, 10],
    [54.4, -54.2, 1.2, 8.0, 10],     // 비밀방 서벽
    [66.0, -54.2, 1.2, 8.0, 10],     // 비밀방 동벽
    [60.2, -58.4, 11.8, 1.6, 10],    // 비밀방 북벽
  ];
  for (const [x, z, w, d, h] of mineWalls) rectCollider(colliders, x, z, w, d, h, 'rock', 0);
  // 광산 입구 문 — 실제로 걸어 들어간다
  addProp({ type: 'orevein', x: 47.6, z: -31.5, w: 1.8, d: 1.4, h: 1.3, station: 'mine', label: '철광석 맥', building: 'mine', rot: 0, solid: true });
  addProp({ type: 'orevein', x: 56.6, z: -37.5, w: 1.8, d: 1.4, h: 1.3, building: 'mine', rot: 0, solid: true });
  addProp({ type: 'cart', x: 52, z: -33.2, w: 2.6, d: 1.4, h: 1.2, building: 'mine', rot: 0, solid: true });
  addProp({ type: 'campfire', x: 53.6, z: -47, w: 1.2, d: 1.2, h: 0.5, building: 'mine', rot: 0, solid: false });
  addProp({ type: 'altar', x: 60.2, z: -54.4, w: 2.6, d: 1.2, h: 1.0, building: 'mine', rot: 0, solid: false });
  stations.push({ station: 'mine', label: '철광석 맥', x: 47.6, z: -31.5, building: 'mine', r: 2.4, prop: 'orevein' });
  buildings.push({
    id: 'mine', name: '폐광', type: 'mine', x: 52, z: -40, w: 30, d: 30, h: 9,
    wall: '#6a6560', roof: '#3a3632', roofType: 'rock', sign: '폐광', shop: null,
    door: { x: 52, z: -28.4, w: 4 }, props: [], sealed: false, dark: true, mine: true,
  });

  // ── 야외 소품 ────────────────────────────────────────────────────────────
  const outdoor = (type, x, z, rot, extra) => {
    const spec = PROP_SPECS[type] || { w: 1, d: 1, h: 1, solid: true };
    const p = { type, x, z, w: spec.w, d: spec.d, h: spec.h, rot: rot || 0, building: null, solid: spec.solid !== false, ...(extra || {}) };
    addProp(p);
    if (p.solid) rectCollider(colliders, x, z, spec.w, spec.d, spec.h, 'prop');
    return p;
  };

  // 광장 분수 · 우물 · 가로등 · 벤치
  outdoor('statue', 0, 0, 0, { kind: 'fountain' });
  outdoor('well', 8, 7, 0, { station: 'well', label: '오래된 우물' });
  stations.push({ station: 'well', label: '오래된 우물', x: 8, z: 7, building: null, r: 2.2, prop: 'well' });
  const lampSpots = [[14, 0], [-14, 0], [-7, 14], [7, -14], [18, -18], [-18, -18], [30, 8], [-30, 8], [-40, 18], [44, 0], [52, -24], [0, 34], [-10, 46]];
  for (const [x, z] of lampSpots) outdoor('signpost', x, z, 0, { kind: 'lamp', h: 4.2, w: 0.35, d: 0.35 });
  for (const [x, z, r] of [[6, 5, 0.4], [-6, -5, -0.3], [5, -6, 1.6], [-5, 6, 2.2], [11, -2, 0.9], [-11, 2, 0.2]]) {
    outdoor('bench', x, z, r);
  }
  // 광장 시장 노점
  for (const [x, z] of [[-11, 4], [11, 3.5]]) outdoor('cart', x, z, 0);
  // 사인포스트
  outdoor('signpost', 4, 10, 0.3, { kind: 'sign' });
  outdoor('signpost', -4, -10, 0, { kind: 'sign2' });

  // 가로수 · 숲
  const trees = [];
  const forestZones = [
    { x: -58, z: -34, r: 16, n: 22 }, { x: -52, z: 40, r: 12, n: 10 }, { x: 20, z: 44, r: 10, n: 7 },
    { x: 62, z: 24, r: 14, n: 10 }, { x: -66, z: 10, r: 10, n: 8 }, { x: 58, z: -60, r: 12, n: 6 },
  ];
  for (const fz of forestZones) {
    for (let i = 0; i < fz.n; i++) {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * fz.r;
      const x = +(fz.x + Math.cos(a) * r).toFixed(1), z = +(fz.z + Math.sin(a) * r).toFixed(1);
      if (Math.hypot(x, z) < 18) continue;
      if (x > 108) continue;
      if (HOME_CLEAR.some((h) => Math.abs(x - h.x) < h.r && Math.abs(z - h.z) < h.r)) continue;
      trees.push({ x, z, s: +(0.85 + rng() * 0.5).toFixed(2), kind: rng() < 0.28 ? 'pine' : 'oak' });
    }
  }
  // 마을 안 가로수 (길가)
  for (const [x, z] of [[-20, 3], [-32, 4], [16, 4], [34, 4], [-18, 16], [8, 16], [-6, 18], [24, 3], [-36, -14], [36, -14], [12, -18], [-12, -18], [-24, 16], [44, 16], [-48, 8], [12, 30], [24, 40], [-24, 34], [46, -16]]) {
    trees.push({ x, z, s: 0.9 + rng() * 0.3, kind: 'oak', town: true });
  }
  // 광장 밖 덤불·바위·꽃
  for (let i = 0; i < 70; i++) {
    const a = rng() * Math.PI * 2, r = 18 + rng() * 52;
    const x = +(Math.cos(a) * r).toFixed(1), z = +(Math.sin(a) * r * 0.9).toFixed(1);
    if (HOME_CLEAR.some((h) => Math.abs(x - h.x) < h.r && Math.abs(z - h.z) < h.r)) continue;
    if (Math.abs(x) < 6 || Math.abs(z) < 6) continue;
    if (x > 108) continue;
    const kind = rng() < 0.5 ? 'bush' : (rng() < 0.6 ? 'rock' : 'flowers');
    trees.push({ x, z, s: 0.7 + rng() * 0.5, kind, small: true });
  }
  for (const t of trees) {
    addProp({ type: 'tree', kind: t.kind, x: t.x, z: t.z, s: t.s, w: t.small ? 0.6 : 1.0, d: t.small ? 0.6 : 1.0, h: t.small ? 0.9 : 3.2, rot: 0, building: null, solid: !t.small });
    if (!t.small) rectCollider(colliders, t.x, t.z, 1.0, 1.0, 3.2, 'tree');
    else if (t.kind === 'rock') rectCollider(colliders, t.x, t.z, 1.1, 1.1, 0.9, 'rock');
  }

  // 밭 · 농장
  const fields = [];
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 4; col++) {
      const x = -56 + col * 5.2, z = 33 + row * 3.0;
      fields.push({ x, z, crop: (row + col) % 3 === 0 ? 'herb' : 'wheat' });
    }
  }
  // 연못
  const pond = { x: 0, z: 52, r: 13 };
  // 숲 제단 — 둘레에 나무를 세워 '숲속'이 되게
  outdoor('altar', -56, -38, 0.4, { kind: 'ancient', station: null });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    const r = 10 + (i % 3) * 2.2;
    trees.push({ x: +(-56 + Math.cos(a) * r).toFixed(1), z: +(-38 + Math.sin(a) * r).toFixed(1), s: 1.0 + (i % 4) * 0.12, kind: i % 2 ? 'pine' : 'oak' });
  }
  outdoor('campfire', -54, -36, 0, { kind: 'brazier' });
  for (const [x, z] of [[-59, -41], [-53, -41], [-59, -35], [-52, -33]]) outdoor('rock', x, z, rng() * 3, { kind: 'standing' });
  // 어부 의자 · 보트
  outdoor('boat', -6, 44, 0.5);
  outdoor('fishrack', 8, 44, 0.2);
  // 작업 지점
  stations.push({ station: 'field', label: '밀밭', x: -45.6, z: 36, building: null, r: 4.2, prop: 'field' });
  stations.push({ station: 'forest', label: '숲의 벌목터', x: -50, z: -30, building: null, r: 5.0, prop: 'forest' });
  stations.push({ station: 'pond', label: '연못 낚시터', x: 0, z: 39.5, building: null, r: 4.0, prop: 'pond' });
  stations.push({ station: 'herb', label: '약초 밭', x: -56, z: 33, building: null, r: 3.6, prop: 'herb' });

  // ── 상점 카운터 상호작용 ──────────────────────────────────────────────────
  for (const b of buildings) {
    if (!b.shop) continue;
    let counter = b.props.find((p) => p.type === 'counter');
    if (!counter) continue;
    interactables.push({
      kind: 'shop', shop: b.shop, label: SHOPS_NAME(b.shop), x: counter.x, z: counter.z + 1.2,
      r: 2.6, building: b.id,
    });
  }
  function SHOPS_NAME(id) {
    return ({ general: '잡화점', smithy: '대장간', tavern: '여관', bakery: '빵집', blackmarket: '암시장', alchemy: '연금 상점', farmstall: '농장 직판장' })[id] || id;
  }
  // 게시판·직업·금고 (시청)
  interactables.push({ kind: 'news', label: '마을 게시판', x: 0, z: -34.4, r: 2.6, building: 'townhall' });
  interactables.push({ kind: 'jobs', label: '직업 접수처', x: -4.8, z: -27.2, r: 2.4, building: 'townhall' });
  interactables.push({ kind: 'bank', label: '마을 금고', x: 4.8, z: -27.2, r: 2.4, building: 'townhall' });
  // 침대
  for (const b of buildings) for (const p of b.props) if (p.type === 'bed') interactables.push({ kind: 'bed', label: '침대', x: p.x, z: p.z, r: 1.9, building: b.id });
  // 출구 사다리
  for (const b of buildings) for (const p of b.props) if (p.station && p.station.startsWith('exit_')) interactables.push({ kind: 'exit', label: p.label, x: p.x, z: p.z, r: 2.0, building: b.id, to: p.station === 'exit_well' ? { x: 8, z: 10.5 } : { x: 24, z: -33.0 } });

  // ── 숨겨진 장소 ──────────────────────────────────────────────────────────
  const hidden = [
    {
      id: 'well_market', name: '우물 아래 암시장', x: 8, z: 7, r: 2.8, kind: 'enter',
      title: 'secret_envoy', job: 'black_broker', need: null,
      text: '우물 안쪽 돌 하나가 헐거워 보인다. 아래로 이어지는 사다리가 있다.',
      teleport: { x: 0, z: 3.6, building: 'underground', yaw: Math.PI }, building: 'underground',
    },
    {
      id: 'mine_room', name: '폐광의 비밀방', x: 60.2, z: -54.4, r: 5.0, kind: 'auto',
      title: 'deep_diver', job: 'relic_appraiser', need: null,
      text: '광산 깊은 곳, 무너진 벽 너머에서 푸른 빛이 새어 나온다.',
      reward: { relic: 2 }, building: 'mine',
    },
    {
      id: 'forest_altar', name: '숲속 고대 제단', x: -56, z: -38, r: 4.2, kind: 'auto',
      title: 'star_counter', job: null, need: null,
      text: '이끼 덮인 제단 위로 별빛이 내려앉는다. 오래된 이들이 이곳에 무언가를 두고 갔다.',
      reward: { relic: 1 }, building: null,
    },
    {
      id: 'secret_forge', name: '대장간 뒤 비밀 공방', x: 24, z: -33.2, r: 3.0, kind: 'enter',
      title: null, job: 'ghost_smith', need: null,
      text: '대장간 뒤편 벽에 낡은 문이 숨겨져 있다. 안쪽에서 잉걸불 냄새가 난다.',
      teleport: { x: 0, z: 5.4, building: 'secret_forge', yaw: Math.PI }, building: 'secret_forge',
    },
    {
      id: 'alchemist_hut', name: '호숫가의 오두막', x: 34, z: 52, r: 6.5, kind: 'auto',
      title: 'hermit', job: 'alchemist', need: null,
      text: '나무 사이로 연기가 피어오른다. 아무도 모르던 오두막이 숲에 숨어 있다.',
      building: 'alchemist',
    },
    {
      id: 'old_sewer', name: '잊힌 수로', x: -11.5, z: 7.5, r: 2.6, kind: 'enter',
      title: null, job: null, need: null,
      text: '광장 옆 쇠창살이 삐걱이며 열린다. 물소리 아래로 어둠이 이어진다.',
      teleport: { x: 0, z: 4.4, building: 'underground', yaw: Math.PI }, building: 'underground',
    },
  ];

  // ── 길 · 광장 ────────────────────────────────────────────────────────────
  const roads = [
    { x: 0, z: 0, w: 124, d: 7.0 },
    { x: 0, z: -6, w: 7.0, d: 76 },
    { x: 0, z: 24, w: 7.0, d: 36 },
    { x: 0, z: -19, w: 78, d: 4.5 },
    { x: 0, z: 17, w: 104, d: 4.5 },
    { x: -34, z: -1, w: 4.5, d: 36 },
    { x: 34, z: -1, w: 4.5, d: 36 },
    { x: 40, z: 20.5, w: 4.5, d: 7 },
    { x: -44, z: 18.5, w: 4.5, d: 5 },
    { x: -14, z: 25.5, w: 4.5, d: 17 },
    { x: 0, z: 40, w: 4.5, d: 12 },
    { x: 52, z: -23.5, w: 4.5, d: 11 },
    { x: 45, z: -19, w: 16, d: 4.5 },
    { x: 52, z: 26, w: 4.5, d: 20 },
  ];

  const homesByBuilding = {};
  for (const h of homes) (homesByBuilding[h.building] ||= []).push(h);

  return {
    id: 'arbel-1',
    name: '아르벨',
    size: 200,
    buildings, props, colliders, interactables, stations, hidden, roads,
    plazas: [{ x: 0, z: 0, r: 16 }, { x: 0, z: 52, r: 13, water: true }],
    fields, pond, homes, homesByBuilding,
    spawn: { x: 0, z: 21, yaw: Math.PI },
    bounds: { minX: -92, maxX: 140, minZ: -76, maxZ: 88 },
    mine: { x: 52, z: -40 },
  };
}

// 나무·바위가 집 안을 덮지 않도록 비워 두는 영역 (건물 중심 + 여유)
const HOME_CLEAR = [
  ...BUILDING_DEFS.map((b) => ({ x: b.x, z: b.z, r: Math.max(b.w, b.d) / 2 + 4 })),
  ...ROOM_DEFS.map((b) => ({ x: b.x, z: b.z, r: Math.max(b.w, b.d) / 2 + 4 })),
  { x: 52, z: -40, r: 18 }, { x: 0, z: 52, r: 15 }, { x: -56, z: -38, r: 8 },
];

module.exports = { build, PROP_SPECS, mulberry32 };
