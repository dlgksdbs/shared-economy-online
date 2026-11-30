'use strict';

// ─────────────────────────────────────────────────────────────
//  AURELIA — 세계 설정 (세계관 상수)
//  재료는 오직 거래소 매수로만 얻고, 제작하면 영구 소모된다.
// ─────────────────────────────────────────────────────────────

const TICK_MS = 1000;
const START_GOLD = 300000;
const BASE_SALARY = 20;           // 초당 기본 수입(골드)
const HOLD_RATIO = 0.1;           // 미착용 보유 아이템의 패시브 비율
const EXCHANGE_FEE = 0.015;       // 통합 거래소 수수료(매도자)
const MARKET_FEE = 0.03;          // 오픈마켓 수수료(판매자)
const BASE_SLOTS = 3;             // 기본 장신구 슬롯
const DIVIDEND_EVERY = 60;        // 초 단위 수수료 배당 주기
const BLOCK_REFRESH_EVERY = 120;  // 초 단위 길드 블록딜 재고 갱신

// 기초 재료 32종 — Tier 1(입문 원광) ~ Tier 5(신화 재료). 광물·보석·정수·마법재료·
// 강화/상향 소모품을 고루 섞었다. 모든 재료는 세계 총수량이 고정되고,
// 제작·강화·품질 상향에 쓰이면 영구 소모된다.
const MATERIALS = {
  // ── Tier 1 · 입문 원광 ──
  coal:           { name: '석탄',        icon: '🟫', base: 70,    total: 34000000, tier: 1 },
  copper_ore:     { name: '구리 광석',   icon: '🥉', base: 95,    total: 32000000, tier: 1 },
  iron_ore:       { name: '철광석',      icon: '⛏️', base: 120,   total: 27000000, tier: 1 },
  tin_ore:        { name: '주석 광석',   icon: '⚙️', base: 165,   total: 24000000, tier: 1 },
  silver_ore:     { name: '은광석',      icon: '🥈', base: 230,   total: 30000000, tier: 1 },
  quartz:         { name: '수정 원석',   icon: '💎', base: 300,   total: 16000000, tier: 1 },
  // ── Tier 2 · 마력·보석 ──
  mana_stone:     { name: '마력석',      icon: '🔮', base: 480,   total: 12600000, tier: 2 },
  amber:          { name: '호박석',      icon: '🟧', base: 560,   total: 11000000, tier: 2 },
  sapphire:       { name: '사파이어',    icon: '🔹', base: 620,   total: 9500000,  tier: 2 },
  ruby:           { name: '루비',        icon: '♦️', base: 780,   total: 8200000,  tier: 2 },
  enhance_stone:  { name: '강화석',      icon: '💠', base: 850,   total: 9000000,  tier: 2 },
  topaz:          { name: '토파즈',      icon: '🟨', base: 1020,  total: 7600000,  tier: 2 },
  mythril_ore:    { name: '미스릴 원석', icon: '🔷', base: 1150,  total: 7000000,  tier: 2 },
  obsidian_shard: { name: '흑요석 파편', icon: '⬛', base: 1450,  total: 5500000,  tier: 2 },
  // ── Tier 3 · 정제·마법 재료 ──
  starlight_dust: { name: '별빛 가루',   icon: '✨', base: 1650,  total: 5400000,  tier: 3 },
  frost_crystal:  { name: '서리 결정',   icon: '❄️', base: 1950,  total: 4800000,  tier: 3 },
  cursed_coin:    { name: '저주받은 주화', icon: '🪙', base: 2300,  total: 4200000,  tier: 3 },
  moonstone:      { name: '달빛 결정',   icon: '🌙', base: 2600,  total: 3000000,  tier: 3 },
  rune_stone:     { name: '고대 룬석',   icon: '🪨', base: 3400,  total: 2400000,  tier: 3 },
  vortex_shard:   { name: '소용돌이 파편', icon: '🌀', base: 3900,  total: 2100000,  tier: 3 },
  ember_core:     { name: '잔불의 핵',   icon: '🔥', base: 4600,  total: 1800000,  tier: 3 },
  blessing_scroll:{ name: '축복의 두루마리', icon: '📜', base: 5400, total: 1500000, tier: 3 },
  quality_ticket: { name: '품질 상향권', icon: '🎫', base: 9000,  total: 1350000,  tier: 3 },
  // ── Tier 4 · 고대·거인 재료 ──
  dragon_scale:   { name: '용비늘 파편', icon: '🐉', base: 6200,  total: 1800000,  tier: 4 },
  spirit_essence: { name: '정령의 정수', icon: '🧪', base: 6500,  total: 1600000,  tier: 4 },
  void_essence:   { name: '공허의 정수', icon: '🕳️', base: 8400,  total: 1200000,  tier: 4 },
  titan_bone:     { name: '티탄의 뼈',   icon: '🦴', base: 11000, total: 900000,   tier: 4 },
  star_metal:     { name: '성운 금속',   icon: '🌌', base: 15000, total: 700000,   tier: 4 },
  // ── Tier 5 · 신화 ──
  phoenix_feather:{ name: '불사조 깃털', icon: '🪶', base: 12500, total: 640000,   tier: 5 },
  abyss_core:     { name: '심연의 핵',   icon: '🌑', base: 21000, total: 380000,   tier: 5 },
  eternal_flame:  { name: '영원의 불꽃', icon: '🔆', base: 32000, total: 260000,   tier: 5 },
  world_tree_seed:{ name: '세계수의 씨앗', icon: '🌰', base: 55000, total: 150000,  tier: 5 },
};

const MATERIAL_KEYS = Object.keys(MATERIALS);

// 완제품 22종 — 입문용(반지·행운의 부적)부터 신화급(세계수의 씨앗)까지.
// 레시피는 위 32종 재료를 빠짐없이 고루 사용한다. (재료 원가 대비 기본가 ≈ 2.1배)
const ITEM_TYPES = {
  ring:     { name: '반지',  icon: '💍', base: 18000,  rarity: 1.0,  recipe: { iron_ore: 40, mana_stone: 8 } },
  charm:    { name: '행운의 부적', icon: '🍀', base: 22000, rarity: 1.03, recipe: { coal: 30, copper_ore: 45, quartz: 8, iron_ore: 15 } },
  earring:  { name: '귀걸이', icon: '💫', base: 26000,  rarity: 1.05, recipe: { silver_ore: 20, mana_stone: 8, iron_ore: 30 } },
  amulet:   { name: '부적',  icon: '🪬', base: 30000,  rarity: 1.08, recipe: { silver_ore: 25, obsidian_shard: 4, mana_stone: 6 } },
  brooch:   { name: '브로치', icon: '🎀', base: 38000,  rarity: 1.16, recipe: { silver_ore: 30, mythril_ore: 6, enhance_stone: 5 } },
  necklace: { name: '목걸이', icon: '📿', base: 42000,  rarity: 1.12, recipe: { iron_ore: 55, mana_stone: 18, starlight_dust: 4 } },
  seal:     { name: '인장',  icon: '🔏', base: 52000,  rarity: 1.28, recipe: { mythril_ore: 8, obsidian_shard: 5, rune_stone: 1, topaz: 8 } },
  anklet:   { name: '발찌',  icon: '⛓️', base: 60000,  rarity: 1.22, recipe: { tin_ore: 40, silver_ore: 45, amber: 12, enhance_stone: 5 } },
  bracelet: { name: '팔찌',  icon: '🧿', base: 70000,  rarity: 1.24, recipe: { mana_stone: 30, starlight_dust: 8, enhance_stone: 6 } },
  goblet:   { name: '성배',  icon: '🏆', base: 95000,  rarity: 1.42, recipe: { mythril_ore: 14, moonstone: 6, starlight_dust: 6, rune_stone: 1, sapphire: 6 } },
  mask:     { name: '가면',  icon: '🎭', base: 112000, rarity: 1.35, recipe: { obsidian_shard: 18, cursed_coin: 8, ruby: 6, silver_ore: 15 } },
  compass:  { name: '별의 나침반', icon: '🧭', base: 140000, rarity: 1.55, recipe: { rune_stone: 8, moonstone: 8, spirit_essence: 3, enhance_stone: 7 } },
  crown:    { name: '왕관',  icon: '👑', base: 160000, rarity: 1.47, recipe: { starlight_dust: 20, dragon_scale: 5, quality_ticket: 1 } },
  hourglass:{ name: '시간의 모래시계', icon: '⏳', base: 185000, rarity: 1.5, recipe: { quartz: 20, frost_crystal: 14, cursed_coin: 10, blessing_scroll: 4, mana_stone: 10, vortex_shard: 3 } },
  rune_tablet: { name: '룬 석판', icon: '🗿', base: 210000, rarity: 1.68, recipe: { rune_stone: 14, spirit_essence: 6, obsidian_shard: 10, quality_ticket: 1 } },
  lantern:  { name: '영혼의 등불', icon: '🏮', base: 260000, rarity: 1.62, recipe: { ember_core: 10, frost_crystal: 12, spirit_essence: 6, void_essence: 1 } },
  relic:    { name: '유물',  icon: '🏺', base: 320000, rarity: 1.78, recipe: { dragon_scale: 14, starlight_dust: 26, quality_ticket: 2 } },
  undying_heart: { name: '불멸의 심장', icon: '❤‍🔥', base: 380000, rarity: 1.95, recipe: { phoenix_feather: 6, spirit_essence: 12, abyss_core: 2, dragon_scale: 2 } },
  obelisk:  { name: '심연의 오벨리스크', icon: '🗼', base: 460000, rarity: 1.85, recipe: { void_essence: 8, titan_bone: 6, abyss_core: 3, cursed_coin: 10 } },
  celestial_scepter: { name: '천공의 왕홀', icon: '🔱', base: 620000, rarity: 2.2, recipe: { abyss_core: 6, phoenix_feather: 8, rune_stone: 12, moonstone: 10 } },
  seraph_wings: { name: '천사의 날개', icon: '🕊️', base: 820000, rarity: 2.05, recipe: { phoenix_feather: 10, eternal_flame: 3, star_metal: 6, spirit_essence: 12 } },
  world_seed: { name: '세계수의 씨앗', icon: '🌱', base: 1150000, rarity: 2.4, recipe: { world_tree_seed: 3, eternal_flame: 5, star_metal: 8, titan_bone: 9 } },
};

const ITEM_TYPE_KEYS = Object.keys(ITEM_TYPES);

const PASSIVES = {
  income:     { name: '황금 수급',  unit: '/s', desc: '초당 골드 수입' },
  trade:      { name: '거래 수수료 감소', unit: '%', desc: '거래소·마켓 수수료 감소' },
  reputation: { name: '명성',      unit: '',   desc: '명성 추가 획득' },
  harvest:    { name: '수익 증폭',  unit: '%', desc: '모든 골드 수익 증가' },
};
const PASSIVE_KEYS = Object.keys(PASSIVES);

const GRADES = [
  { min: 95, name: '신화', color: '#ff4d6d' },
  { min: 85, name: '전설', color: '#ffb347' },
  { min: 70, name: '영웅', color: '#b47cff' },
  { min: 50, name: '희귀', color: '#5aa9ff' },
  { min: 30, name: '고급', color: '#3ddc97' },
  { min: 0,  name: '일반', color: '#9aa4b2' },
];

const GUILDS = [
  {
    id: 'silver-crane', name: '실버 크레인 상단', minRep: 120, slots: 4,
    passive: 1.15, dividend: 0.20, color: '#c9d6e5',
    motto: '정직한 시세, 안정적인 유통',
  },
  {
    id: 'golden-lotus', name: '골든 로터스', minRep: 320, slots: 5,
    passive: 1.32, dividend: 0.35, color: '#f0c96b',
    motto: '황금은 흐르는 자에게 머문다',
  },
  {
    id: 'astra', name: '아스트라 연합', minRep: 700, slots: 5,
    passive: 1.55, dividend: 0.50, color: '#b47cff',
    motto: '세계의 모든 거래는 우리를 거쳐 간다',
  },
];

const DISPOSITIONS = {
  normal:    { name: '일반형',     short: 'N', color: '#5aa9ff', desc: '시세에 맞춰 합리적으로 판매·구매' },
  greedy:    { name: '욕심형',     short: 'G', color: '#ffb347', desc: '시세보다 높은 가격으로 고수익 추구' },
  desperate: { name: '급전형',     short: 'D', color: '#ff5c6c', desc: '자금이 급하면 낮은 가격에 빠른 처분' },
  collector: { name: '수집형',     short: 'C', color: '#b47cff', desc: '최상급은 팔지 않고 직접 보유·착용' },
  artisan:   { name: '전문 제작형', short: 'A', color: '#3ddc97', desc: '고품질·고강화를 전문 제작해 공급' },
};

const AI_ROSTER = [
  ['카이렌', 'normal'], ['도른발트', 'greedy'], ['실비아', 'artisan'], ['루카스', 'normal'],
  ['미렌', 'desperate'], ['하르트', 'collector'], ['세리아', 'artisan'], ['발렌', 'greedy'],
  ['노아', 'normal'], ['그레이', 'desperate'], ['아이린', 'collector'], ['테온', 'normal'],
  ['에스더', 'artisan'], ['카인', 'greedy'], ['리아', 'normal'], ['오르한', 'desperate'],
  ['베가', 'collector'], ['시리우스', 'normal'], ['루엔', 'artisan'], ['다프네', 'greedy'],
  ['헬가', 'desperate'], ['마르코', 'normal'], ['유진', 'collector'], ['소렐', 'artisan'],
  ['아리안', 'greedy'], ['네로', 'normal'], ['페트라', 'desperate'], ['로웬', 'collector'],
  ['미카', 'artisan'], ['젠', 'greedy'], ['아셀', 'normal'], ['클로이', 'desperate'],
  ['세라핌', 'artisan'], ['호크', 'greedy'], ['린', 'normal'], ['발트', 'desperate'],
  ['이오', 'collector'], ['나유', 'normal'], ['그리프', 'greedy'], ['아린', 'artisan'],
];

// AI 초기 자금 (성향별)
const AI_START_GOLD = {
  normal: [2600000, 6200000],
  greedy: [4200000, 9000000],
  desperate: [400000, 950000],
  collector: [6000000, 14000000],
  artisan: [2800000, 7000000],
};

// ── 거래소 호가창·시세 변동성 ──────────────────────────────
// 호가 한 단계의 목표 금액(G)과 최소/최대 수량. 얇은 호가창 + 촘촘한 호가 단계가
// 실제 체결로 가격이 시원하게 밀리게 만든다.
const BOOK_LEVEL_NOTIONAL = 70000;
const BOOK_MIN_QTY = 4;
const BOOK_MAX_QTY = 900;
const BOOK_ASK_LEVELS = 10;        // 창세기 매도 시드 단계 수
const BOOK_BID_LEVELS = 8;         // 창세기 매수 시드 단계 수
const HISTORY_EVERY = 5;           // 초 단위 시세 샘플링 주기 (차트)
const HISTORY_POINTS = 72;         // 보관·전송하는 시세 포인트 수 (5초 × 72 = 6분)

const AI_ITEM_CAP = 48;
const AI_ORDER_CAP = 18;
const AI_LISTING_CAP = 9;
const AI_CRAFT_COST_CAP = 0.55; // 보유 골드 대비 제작 허용치

module.exports = {
  TICK_MS, START_GOLD, BASE_SALARY, HOLD_RATIO, EXCHANGE_FEE, MARKET_FEE,
  BASE_SLOTS, DIVIDEND_EVERY, BLOCK_REFRESH_EVERY,
  MATERIALS, MATERIAL_KEYS, ITEM_TYPES, ITEM_TYPE_KEYS, PASSIVES, PASSIVE_KEYS,
  GRADES, GUILDS, DISPOSITIONS, AI_ROSTER, AI_START_GOLD,
  AI_ITEM_CAP, AI_ORDER_CAP, AI_LISTING_CAP, AI_CRAFT_COST_CAP,
  BOOK_LEVEL_NOTIONAL, BOOK_MIN_QTY, BOOK_MAX_QTY, BOOK_ASK_LEVELS, BOOK_BID_LEVELS,
  HISTORY_EVERY, HISTORY_POINTS,
};
