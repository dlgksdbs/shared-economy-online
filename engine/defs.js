'use strict';
// ─────────────────────────────────────────────────────────────────────────────
// LIVING WORLD 3D — 세계 정의 (아이템 · 상점 · 레시피 · 직업 · 칭호 · 주민)
// 서버와 클라이언트가 같은 정의를 본다. 클라이언트는 /api/defs 로 받아 간다.
// ─────────────────────────────────────────────────────────────────────────────

const ITEMS = {
  // 원재료
  wood:      { name: '목재',      base: 6,   cat: 'raw',      icon: '🪵', color: '#8a5a32', desc: '숲에서 베어 온 단단한 목재.' },
  ore:       { name: '철광석',    base: 10,  cat: 'raw',      icon: '⛏️', color: '#7c7f86', desc: '광산에서 캐낸 광석.' },
  stone:     { name: '돌',        base: 3,   cat: 'raw',      icon: '🪨', color: '#9a9a92', desc: '건축에 쓰이는 돌덩이.' },
  herb:      { name: '약초',      base: 8,   cat: 'raw',      icon: '🌿', color: '#5f9e52', desc: '숲과 들판에서 나는 약초.' },
  fish:      { name: '생선',      base: 9,   cat: 'raw',      icon: '🐟', color: '#7fb4c9', desc: '연못에서 잡은 싱싱한 생선.' },
  wheat:     { name: '밀',        base: 5,   cat: 'raw',      icon: '🌾', color: '#d8b459', desc: '농장에서 거둔 밀.' },
  wool:      { name: '양털',      base: 7,   cat: 'raw',      icon: '🧶', color: '#e6e0d2', desc: '부드러운 양털.' },
  mushroom:  { name: '버섯',      base: 7,   cat: 'raw',      icon: '🍄', color: '#b06a52', desc: '숲 그늘에서 자란 버섯.' },
  // 가공재
  iron:      { name: '철괴',      base: 28,  cat: 'material', icon: '🔩', color: '#8e939b', desc: '대장간에서 정련한 철괴.' },
  plank:     { name: '가공 목재', base: 18,  cat: 'material', icon: '🪚', color: '#a06e3c', desc: '곱게 다듬은 목재.' },
  flour:     { name: '밀가루',    base: 14,  cat: 'material', icon: '🥣', color: '#e8ddc4', desc: '곱게 간 밀가루.' },
  cloth:     { name: '천',        base: 20,  cat: 'material', icon: '🧵', color: '#cbb8a0', desc: '양털로 짠 천.' },
  // 음식
  bread:     { name: '빵',        base: 22,  cat: 'food', hunger: 35, icon: '🍞', color: '#c58a44', desc: '따끈한 빵 한 덩이.' },
  meal:      { name: '스튜',      base: 34,  cat: 'food', hunger: 60, icon: '🍲', color: '#a9633a', desc: '여관의 진한 스튜.' },
  ale:       { name: '에일',      base: 18,  cat: 'food', hunger: 10, energy: 15, icon: '🍺', color: '#b07c30', desc: '시원한 맥주.' },
  mushroom_soup: { name: '버섯 수프', base: 30, cat: 'food', hunger: 45, energy: 10, icon: '🥘', color: '#9c7045', desc: '향긋한 버섯 수프.' },
  // 도구 · 장비
  torch:     { name: '횃불',      base: 12,  cat: 'tool', icon: '🔥', color: '#c98a3c', desc: '어두운 곳을 밝혀 준다.' },
  lockpick:  { name: '만능 열쇠', base: 45,  cat: 'tool', icon: '🗝️', color: '#b9a45c', desc: '남의 자물쇠에 쓰기 좋은 도구.' },
  tool:      { name: '연장',      base: 72,  cat: 'tool', icon: '🔧', color: '#8c8f96', desc: '수리와 제작에 쓰는 연장.' },
  dagger:    { name: '단검',      base: 96,  cat: 'tool', icon: '🗡️', color: '#aeb6c2', desc: '호신용 단검.' },
  fishingrod:{ name: '낚싯대',    base: 38,  cat: 'tool', icon: '🎣', color: '#8a6a3a', desc: '연못에서 낚시할 수 있다.' },
  // 완제품 · 귀중품
  furniture: { name: '가구',      base: 120, cat: 'goods', icon: '🪑', color: '#9a6b3c', desc: '목수가 만든 고급 가구.' },
  coat:      { name: '외투',      base: 92,  cat: 'goods', icon: '🧥', color: '#5a5f75', desc: '추운 밤을 견디는 외투.' },
  salve:     { name: '약고',      base: 46,  cat: 'potion', icon: '🧴', color: '#6fae76', desc: '상처에 바르는 약.' },
  potion:    { name: '회복 물약', base: 70,  cat: 'potion', icon: '🧪', color: '#c34a4a', desc: '기력을 되찾는 물약.' },
  elixir:    { name: '비약',      base: 180, cat: 'potion', icon: '⚗️', color: '#7f5ac3', desc: '연금술의 결정체.' },
  relic:     { name: '고대 유물', base: 240, cat: 'treasure', icon: '🏺', color: '#c8a95a', desc: '오래된 가치를 지닌 유물.' },
  ring:      { name: '은반지',    base: 150, cat: 'goods', icon: '💍', color: '#cdd3dc', desc: '정교하게 세공된 반지.' },
  shadow_dagger: { name: '그림자 단검', base: 420, cat: 'treasure', icon: '🗡️', color: '#5e4a80', desc: '암시장에서만 구할 수 있는 검은 단검.' },
  smuggled_goods: { name: '밀수품 꾸러미', base: 160, cat: 'treasure', icon: '📦', color: '#6e5a4a', desc: '출처를 밝히기 어려운 꾸러미.' },
  // 농사
  seed_wheat: { name: '밀 씨앗', base: 4, cat: 'seed', icon: '🌱', color: '#b9a45c', desc: '밭에 심는 밀 씨앗.' },
  seed_herb:  { name: '약초 씨앗', base: 6, cat: 'seed', icon: '🌱', color: '#6fae76', desc: '밭에 심는 약초 씨앗.' },
};

const ITEM_KEYS = Object.keys(ITEMS);

const SHOPS = {
  general: {
    name: '아르벨 잡화점', short: '잡화점', building: 'general', keeperJob: 'merchant', money: 4200,
    buys: ['wood', 'stone', 'herb', 'fish', 'mushroom', 'wheat', 'torch', 'bread', 'meal', 'iron', 'plank'],
    sells: ['bread', 'torch', 'lockpick', 'fishingrod', 'seed_wheat', 'seed_herb', 'tool', 'salve', 'potion'],
    stock: { bread: 14, torch: 12, lockpick: 3, fishingrod: 2, seed_wheat: 20, seed_herb: 12, tool: 2, salve: 4, potion: 2 },
    target: { bread: 16, torch: 12, lockpick: 4, fishingrod: 2, seed_wheat: 24, seed_herb: 14, tool: 3, salve: 5, potion: 3 },
  },
  smithy: {
    name: '불꽃 대장간', short: '대장간', building: 'blacksmith', keeperJob: 'blacksmith', money: 2600,
    buys: ['ore', 'iron', 'stone', 'wood'],
    sells: ['tool', 'dagger', 'lockpick', 'iron', 'furniture'],
    stock: { tool: 3, dagger: 3, lockpick: 2, iron: 6, furniture: 2 },
    target: { tool: 4, dagger: 4, lockpick: 3, iron: 8, furniture: 3 },
  },
  tavern: {
    name: '은빛 사슴 여관', short: '여관', building: 'tavern', keeperJob: 'cook', money: 3000,
    buys: ['fish', 'wheat', 'mushroom', 'bread', 'ale'],
    sells: ['meal', 'ale', 'mushroom_soup', 'bread'],
    stock: { meal: 10, ale: 16, mushroom_soup: 6, bread: 6 },
    target: { meal: 12, ale: 18, mushroom_soup: 8, bread: 8 },
  },
  bakery: {
    name: '밀가루 빵집', short: '빵집', building: 'bakery', keeperJob: 'cook', money: 1500,
    buys: ['wheat', 'flour', 'herb'],
    sells: ['bread', 'flour', 'coat'],
    stock: { bread: 12, flour: 8, coat: 2 },
    target: { bread: 14, flour: 10, coat: 3 },
  },
  blackmarket: {
    name: '우물 아래 암시장', short: '암시장', building: 'underground', keeperJob: 'black_broker', money: 9000,
    buys: ['relic', 'shadow_dagger', 'smuggled_goods', 'ring', 'lockpick', 'potion'],
    sells: ['shadow_dagger', 'elixir', 'lockpick', 'relic', 'smuggled_goods'],
    stock: { shadow_dagger: 2, elixir: 4, lockpick: 6, relic: 2, smuggled_goods: 3 },
    target: { shadow_dagger: 3, elixir: 5, lockpick: 8, relic: 3, smuggled_goods: 4 },
    hidden: true,
  },
  alchemy: {
    name: '호숫가 연금 상점', short: '연금점', building: 'alchemist', keeperJob: 'alchemist', money: 1800,
    buys: ['herb', 'mushroom', 'salve', 'potion', 'relic'],
    sells: ['potion', 'elixir', 'salve', 'herb'],
    stock: { potion: 6, elixir: 2, salve: 6, herb: 10 },
    target: { potion: 8, elixir: 3, salve: 8, herb: 12 },
    hidden: true,
  },
  farmstall: {
    name: '농장 직판장', short: '직판장', building: 'barn', keeperJob: 'farmer', money: 900,
    buys: ['wheat', 'herb', 'wool', 'mushroom'],
    sells: ['wheat', 'seed_wheat', 'seed_herb', 'wool', 'flour'],
    stock: { wheat: 18, seed_wheat: 12, seed_herb: 6, wool: 8, flour: 4 },
    target: { wheat: 22, seed_wheat: 14, seed_herb: 8, wool: 10, flour: 6 },
  },
};

// ── 생산 레시피 ──────────────────────────────────────────────────────────────
// station: 작업대 종류 (클라이언트가 건물 안에서 찾는 지점)
const RECIPES = [
  { id: 'smelt',   name: '철괴 정련',   station: 'forge',    in: { ore: 2 },                 out: { iron: 1 },           xp: { smithing: 6 },  time: 2.2 },
  { id: 'saw',     name: '목재 가공',   station: 'workbench',in: { wood: 2 },                out: { plank: 1 },          xp: { carpentry: 5 }, time: 1.8 },
  { id: 'mill',    name: '밀가루 제분', station: 'mill',     in: { wheat: 2 },               out: { flour: 1 },          xp: { cooking: 4 },   time: 1.6 },
  { id: 'bake',    name: '빵 굽기',     station: 'oven',     in: { flour: 2 },               out: { bread: 2 },          xp: { cooking: 6 },   time: 2.4 },
  { id: 'stew',    name: '스튜 조리',   station: 'kitchen',  in: { fish: 1, herb: 1 },       out: { meal: 2 },           xp: { cooking: 8 },   time: 2.6 },
  { id: 'brew',    name: '에일 양조',   station: 'kitchen',  in: { wheat: 2 },               out: { ale: 2 },            xp: { cooking: 5 },   time: 2.2 },
  { id: 'soup',    name: '버섯 수프',   station: 'kitchen',  in: { mushroom: 2, herb: 1 },   out: { mushroom_soup: 2 },  xp: { cooking: 7 },   time: 2.4 },
  { id: 'tool',    name: '연장 제작',   station: 'anvil',    in: { iron: 2, plank: 1 },      out: { tool: 1 },           xp: { smithing: 10 }, time: 3.0 },
  { id: 'dagger',  name: '단검 제작',   station: 'anvil',    in: { iron: 2 },                out: { dagger: 1 },         xp: { smithing: 9 },  time: 2.8 },
  { id: 'picks',   name: '만능 열쇠 제작', station: 'anvil', in: { iron: 1 },                out: { lockpick: 2 },       xp: { smithing: 4, stealth: 1 }, time: 1.6 },
  { id: 'furn',    name: '가구 제작',   station: 'workbench',in: { plank: 3 },               out: { furniture: 1 },      xp: { carpentry: 10 }, time: 3.2 },
  { id: 'cloth',   name: '천 짜기',     station: 'loom',     in: { wool: 3 },                out: { cloth: 2 },          xp: { carpentry: 4 }, time: 2.0 },
  { id: 'coat',    name: '외투 제작',   station: 'loom',     in: { cloth: 2 },               out: { coat: 1 },           xp: { carpentry: 8 }, time: 2.8 },
  { id: 'salve',   name: '약고 만들기', station: 'alembic',  in: { herb: 2 },                out: { salve: 1 },          xp: { alchemy: 5 },   time: 2.0 },
  { id: 'potion',  name: '물약 양조',   station: 'alembic',  in: { herb: 2, mushroom: 1 },   out: { potion: 1 },         xp: { alchemy: 8 },   time: 2.6 },
  { id: 'elixir',  name: '비약 양조',   station: 'alembic',  in: { potion: 1, relic: 1 },    out: { elixir: 1 },         xp: { alchemy: 14 },  time: 3.2 },
  { id: 'ring',    name: '은반지 세공', station: 'anvil',    in: { iron: 1, relic: 1 },      out: { ring: 1 },           xp: { smithing: 12 }, time: 3.0 },
  { id: 'shadow',  name: '그림자 단검', station: 'secret_anvil', in: { dagger: 1, relic: 1 }, out: { shadow_dagger: 1 }, xp: { smithing: 18, stealth: 4 }, time: 3.6 },
];

// ── 일반 직업 ────────────────────────────────────────────────────────────────
const JOBS = {
  farmer:     { name: '농부',     icon: '🌾', skill: 'farming',   building: 'barn',      station: 'field',     wage: 34, desc: '밭을 갈고 밀과 약초를 수확한다.' },
  miner:      { name: '광부',     icon: '⛏️', skill: 'mining',    building: 'mine',      station: 'mine',      wage: 42, desc: '폐광에서 철광석과 돌을 캔다.' },
  woodcutter: { name: '나무꾼',   icon: '🪓', skill: 'woodcutting', building: 'barn',    station: 'forest',    wage: 32, desc: '숲에서 목재를 베고 버섯을 줍는다.' },
  fisher:     { name: '어부',     icon: '🎣', skill: 'fishing',   building: 'fishery',   station: 'pond',      wage: 30, desc: '연못에서 생선을 잡는다.' },
  blacksmith: { name: '대장장이', icon: '🔨', skill: 'smithing',  building: 'blacksmith',station: 'anvil',     wage: 46, desc: '철괴를 두들겨 도구와 무기를 만든다.' },
  cook:       { name: '요리사',   icon: '🍳', skill: 'cooking',   building: 'tavern',    station: 'kitchen',   wage: 36, desc: '여관에서 스튜와 에일을 만든다.' },
  merchant:   { name: '상인',     icon: '🪙', skill: 'trading',   building: 'general',   station: 'counter',   wage: 40, desc: '잡화점에서 물건을 사고 판다.' },
  courier:    { name: '배달원',   icon: '📦', skill: 'trading',   building: 'warehouse', station: 'delivery',  wage: 38, desc: '상점과 창고 사이에서 짐을 나른다.' },
  repairman:  { name: '수리공',   icon: '🔧', skill: 'carpentry', building: 'warehouse', station: 'workbench', wage: 35, desc: '가구와 연장을 고친다.' },
  guard:      { name: '경비원',   icon: '🛡️', skill: 'speech',    building: 'guardpost', station: 'patrol',    wage: 44, desc: '마을을 순찰하고 도둑을 쫓는다.' },
  herbalist:  { name: '약초꾼',   icon: '🌿', skill: 'alchemy',   building: 'bakery',    station: 'herb',      wage: 30, desc: '들판과 숲에서 약초를 캔다.' },
  carpenter:  { name: '목수',     icon: '🪚', skill: 'carpentry', building: 'barn',      station: 'workbench', wage: 38, desc: '목재를 다듬어 가구를 만든다.' },
};
const JOB_KEYS = Object.keys(JOBS);

// ── 히든 직업 ────────────────────────────────────────────────────────────────
const HIDDEN_JOBS = {
  shadow_thief:  { name: '그림자 도적', icon: '🌒', hint: '남의 물건을 들키지 않고 다섯 번 빼내면…', buff: '훔치기 성공률 +12%' },
  black_broker:  { name: '암시장 브로커', icon: '🕶️', hint: '우물 아래에서 무언가를 발견하면…', buff: '암시장 판매가 +15%' },
  alchemist:     { name: '연금술사', icon: '⚗️', hint: '호숫가 오두막의 주인을 만나면…', buff: '물약 제작 +1개' },
  relic_appraiser:{ name: '고대 유물 감정사', icon: '🏺', hint: '폐광 깊은 곳의 빛을 찾으면…', buff: '유물 판매가 +25%' },
  ghost_smith:   { name: '비밀 공방의 대장장이', icon: '🔮', hint: '대장간 뒤편의 좁은 틈을 살피면…', buff: '제작 성공·품질 +10%' },
  night_watch:   { name: '밤의 파수꾼', icon: '🌙', hint: '모두 잠든 새벽의 광장에 서 있으면…', buff: '야간 시야 확장' },
};

// ── 히든 칭호 (조건은 world.js 에서 판정) ───────────────────────────────────
const TITLES = {
  first_steps:   { name: '아르벨의 새 이웃', hint: '마을에 첫 발을 들이다', buff: { type: 'speech', value: 2 } },
  shadow:        { name: '그림자 발걸음', hint: '아무도 못 본 도둑질에 성공하다', buff: { type: 'stealth', value: 8 } },
  everyone_friend:{ name: '모두의 친구', hint: '다섯 주민과 깊은 친분을 쌓다', buff: { type: 'speech', value: 10 } },
  wanted:        { name: '마을의 골칫거리', hint: '경비에게 세 번 쫓기다', buff: { type: 'stealth', value: 5 } },
  golden_hand:   { name: '황금 손', hint: '물건을 서른 번 손수 만들다', buff: { type: 'craft', value: 8 } },
  earthborn:     { name: '땅의 아들', hint: '밭에서 열다섯 번 수확하다', buff: { type: 'work', value: 6 } },
  deep_diver:    { name: '심연의 발견자', hint: '숨겨진 장소를 모두 찾다', buff: { type: 'luck', value: 10 } },
  night_owl:     { name: '새벽의 산책자', hint: '새벽 네 시의 마을을 걷다', buff: { type: 'energy', value: 8 } },
  first_customer:{ name: '첫 번째 손님', hint: '마을에서 처음으로 물건을 사다', buff: { type: 'trading', value: 3 } },
  apprentice:    { name: '대장장이의 후계자', hint: '모루 앞에서 스무 번 망치를 두들기다', buff: { type: 'smithing', value: 10 } },
  midnight_eater:{ name: '밤의 미식가', hint: '자정이 지난 여관에서 식사하다', buff: { type: 'energy', value: 5 } },
  storyteller:   { name: '이야기꾼', hint: '스무 명의 주민과 이야기를 나누다', buff: { type: 'speech', value: 8 } },
  legend_angler: { name: '전설의 낚시꾼', hint: '연못에서 생선 열 마리를 낚다', buff: { type: 'fishing', value: 10 } },
  secret_envoy:  { name: '수상한 밀사', hint: '우물 아래 암시장에 발을 들이다', buff: { type: 'stealth', value: 6 } },
  nameless_giver:{ name: '무명의 은인', hint: '다섯 번의 선물을 건네다', buff: { type: 'speech', value: 6 } },
  star_counter:  { name: '별을 세는 자', hint: '고대 제단에 서다', buff: { type: 'luck', value: 12 } },
  hermit:        { name: '호숫가의 손님', hint: '숨겨진 오두막을 찾아가다', buff: { type: 'alchemy', value: 10 } },
  informant:     { name: '소문의 중심', hint: '남의 도둑질을 세 번 목격하다', buff: { type: 'speech', value: 7 } },
};

// ── 주민 이름과 성격 ─────────────────────────────────────────────────────────
const NPC_NAMES = [
  '강도윤', '고은채', '곽민석', '구하람', '권소미', '금태오', '길나연', '김서진',
  '나윤호', '남지우', '노다은', '단유진', '도민재', '류세아', '마준혁', '문가온',
  '박시온', '배하린', '백건우', '서지안', '석이슬', '선우진', '성예린', '손태양',
  '송하윤', '신도현', '심유라', '안서우', '양미르', '어지혜', '엄태건', '여은솔',
  '오승찬', '우다인', '원지훈', '위서아', '유건호', '윤채원', '은도경', '이한별',
  '임소율', '장세현', '전미르', '정하람', '조은결', '주시우', '차예린', '천강민',
  '최다온', '추서윤', '하준서', '한여름', '허도담', '현지완', '홍시온', '황유진',
  '고만석', '라온', '모하늘', '빈서하',
];

const SKIN_TONES = ['#f2c9a8', '#e8b891', '#d8a37c', '#c78f68', '#f5d3b5'];
const HAIR_COLORS = ['#2b2320', '#4a3527', '#6b4b2f', '#8a6a45', '#1d1a18', '#b9a48b', '#5a3b2e'];
const CLOTH_COLORS = ['#7a4f3a', '#3f5f6b', '#6b5a7a', '#4f6b4a', '#8a6b3f', '#5b5f6b', '#8c4a4a', '#3f6b63', '#7a6b52', '#4a5a7a', '#9a7a4a'];
const PANTS_COLORS = ['#3a3a42', '#4a4038', '#2f3a44', '#5a4a3a', '#3d4a3a'];
const HAIR_STYLES = ['short', 'short', 'short', 'bun', 'long', 'bald', 'cap'];

const TRAITS = ['kind', 'greedy', 'diligent', 'curious', 'social', 'cautious'];
const TRAIT_NAMES = { kind: '친절함', greedy: '욕심', diligent: '성실함', curious: '호기심', social: '사교성', cautious: '신중함' };

const JOB_SKILL_NAMES = {
  farming: '농사', mining: '채광', woodcutting: '벌목', fishing: '낚시', smithing: '제련',
  cooking: '요리', trading: '거래', carpentry: '목공', alchemy: '연금', speech: '화술', stealth: '은신',
};

module.exports = {
  ITEMS, ITEM_KEYS, SHOPS, RECIPES, JOBS, JOB_KEYS, HIDDEN_JOBS, TITLES,
  NPC_NAMES, SKIN_TONES, HAIR_COLORS, CLOTH_COLORS, PANTS_COLORS, HAIR_STYLES,
  TRAITS, TRAIT_NAMES, JOB_SKILL_NAMES,
};
