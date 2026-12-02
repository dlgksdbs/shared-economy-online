'use strict';

// ─────────────────────────────────────────────────────────────
//  AURELIA — 세계 설정 (세계관 상수)
//  재료는 오직 거래소 매수로만 얻고, 제작하면 영구 소모된다.
// ─────────────────────────────────────────────────────────────

const TICK_MS = 1000;
const START_GOLD = 300000;
const BASE_SALARY = 20;           // 초당 기본 수입(골드)
const HOLD_RATIO = 0;             // 미착용 보유 아이템의 패시브 비율 — AURELIA 1.3에서 0. 장착한 장신구만 수익을 낸다
const EXCHANGE_FEE = 0.015;       // 통합 거래소 수수료(매도자)
const MARKET_FEE = 0.03;          // 오픈마켓 수수료(판매자)
const BASE_SLOTS = 3;             // 기본 장신구 슬롯
const DIVIDEND_EVERY = 60;        // 초 단위 수수료 배당 주기
const BLOCK_REFRESH_EVERY = 120;  // 초 단위 길드 블록딜 재고 갱신

// 기초 재료 40종 — Tier 1(입문 원광) ~ Tier 5(신화 재료) · Tier 6(창세·초월 재료). 광물·보석·정수·마법재료·
// 강화/상향 소모품을 고루 섞었다. 모든 재료는 세계 총수량이 고정되고,
// 제작·강화·품질 상향에 쓰이면 영구 소모된다.
const MATERIALS = {
  // ── Tier 1 · 입문 원광 ──
  coal:           { name: '석탄',        icon: '🟫', base: 210,    total: 68000000, tier: 1 },
  copper_ore:     { name: '구리 광석',   icon: '🥉', base: 286,    total: 64000000, tier: 1 },
  iron_ore:       { name: '철광석',      icon: '⛏️', base: 360,   total: 54000000, tier: 1 },
  tin_ore:        { name: '주석 광석',   icon: '⚙️', base: 496,   total: 48000000, tier: 1 },
  silver_ore:     { name: '은광석',      icon: '🥈', base: 690,   total: 60000000, tier: 1 },
  quartz:         { name: '수정 원석',   icon: '💎', base: 900,   total: 32000000, tier: 1 },
  // ── Tier 2 · 마력·보석 ──
  mana_stone:     { name: '마력석',      icon: '🔮', base: 1440,   total: 25200000, tier: 2 },
  amber:          { name: '호박석',      icon: '🟧', base: 1680,   total: 22000000, tier: 2 },
  sapphire:       { name: '사파이어',    icon: '🔹', base: 1860,   total: 19000000,  tier: 2 },
  ruby:           { name: '루비',        icon: '♦️', base: 2340,   total: 16400000,  tier: 2 },
  enhance_stone:  { name: '강화석',      icon: '💠', base: 2560,   total: 18000000,  tier: 2 },
  topaz:          { name: '토파즈',      icon: '🟨', base: 3060,  total: 15200000,  tier: 2 },
  mythril_ore:    { name: '미스릴 원석', icon: '🔷', base: 3460,  total: 14000000,  tier: 2 },
  obsidian_shard: { name: '흑요석 파편', icon: '⬛', base: 4360,  total: 11000000,  tier: 2 },
  // ── Tier 3 · 정제·마법 재료 ──
  starlight_dust: { name: '별빛 가루',   icon: '✨', base: 5280,  total: 10800000,  tier: 3 },
  frost_crystal:  { name: '서리 결정',   icon: '❄️', base: 6240,  total: 9600000,  tier: 3 },
  cursed_coin:    { name: '저주받은 주화', icon: '🪙', base: 7360,  total: 8400000,  tier: 3 },
  moonstone:      { name: '달빛 결정',   icon: '🌙', base: 8320,  total: 6000000,  tier: 3 },
  rune_stone:     { name: '고대 룬석',   icon: '🪨', base: 10880,  total: 4800000,  tier: 3 },
  vortex_shard:   { name: '소용돌이 파편', icon: '🌀', base: 12480,  total: 4200000,  tier: 3 },
  ember_core:     { name: '잔불의 핵',   icon: '🔥', base: 14720,  total: 3600000,  tier: 3 },
  blessing_scroll:{ name: '축복의 두루마리', icon: '📜', base: 17280, total: 3000000, tier: 3 },
  quality_ticket: { name: '품질 상향권', icon: '🎫', base: 2880000, total: 3000000, tier: 3 }, // AURELIA 1.10 — 1장 = +1% · 90만 G (1.9의 180만 G에서 인하) · 세계 150만 장
  // ── Tier 4 · 고대·거인 재료 ──
  // AURELIA 1.10 — T4~T7 '품귀' 재료는 세계 총수량을 넉넉히 늘리고 기준가도 함께 올렸다.
  // "물건이 없어서 못 사는" 대신 "돈만 있으면 언제든 살 수 있는" 쪽으로 균형을 옮긴다.
  dragon_scale:   { name: '용비늘 파편', icon: '🐉', base: 32600,  total: 7200000,  tier: 4 },
  spirit_essence: { name: '정령의 정수', icon: '🧪', base: 34200,  total: 6400000,  tier: 4 },
  void_essence:   { name: '공허의 정수', icon: '🕳️', base: 44200, total: 4800000,  tier: 4 },
  titan_bone:     { name: '티탄의 뼈',   icon: '🦴', base: 57800, total: 3600000,  tier: 4 },
  star_metal:     { name: '성운 금속',   icon: '🌌', base: 78800, total: 2800000,  tier: 4 },
  // ── Tier 5 · 신화 ──
  phoenix_feather:{ name: '불사조 깃털', icon: '🪶', base: 95000, total: 3840000,  tier: 5 },
  abyss_core:     { name: '심연의 핵',   icon: '🌑', base: 159600, total: 2280000,  tier: 5 },
  eternal_flame:  { name: '영원의 불꽃', icon: '🔆', base: 244000, total: 1560000,   tier: 5 },
  world_tree_seed:{ name: '세계수의 씨앗', icon: '🌰', base: 418000, total: 900000, tier: 5 },
  // ── Tier 6 · 창세(초희귀) ──
  // 세계 총수량이 몇천 개뿐인 극히 희귀한 재료. T1(3,400만 개)과 비교하면 수량이 거의 없다.
  // AURELIA 1.10 — 세계 총수량을 크게 늘렸다. 1.9의 수량(1,100~15,000개)은
  // 절대 유물 한 세트를 만드는 데도 모자라 하루 만에 세계 재고가 0이 되었다(사기 안 됨의 원인).
  genesis_shard:  { name: '창세의 파편',   icon: '🪐', base: 4100000,  total: 300000, tier: 6 },
  star_heart:     { name: '별의 심장',     icon: '🌟', base: 6280000, total: 180000,  tier: 6 },
  infinity_crystal:{ name: '무한의 결정',  icon: '❇️', base: 10560000, total: 120000,  tier: 6 },
  genesis_ember:  { name: '태초의 불씨',   icon: '🌠', base: 15840000, total: 80000,  tier: 6 },
  // ── Tier 6 · 초월(최상위 극희귀) ──
  // AURELIA 1.8에서 추가된 '진짜 개비싼' T6. 위 창세 재료보다 수배 비싸고,
  // 세계 총수량은 1,100~3,000개뿐이고 1개 기준가가 280만~1,800만 G라, 몇 번 쓰면 세계에서 사라진다.
  mythic_fragment:    { name: '신화의 파편',   icon: '🔯', base: 18480000,  total: 72000, tier: 6 },
  eternal_crownstone: { name: '영원의 왕관석', icon: '👑', base: 34400000,  total: 52800, tier: 6 },
  aurelia_crystal:    { name: '아우렐리아 결정', icon: '🪩', base: 62800000, total: 38400, tier: 6 },
  primordial_light:   { name: '태고의 빛무리', icon: '💫', base: 118800000, total: 26400, tier: 6 },

  // ── Tier 7 · 절대(세계의 끝) ──
  // AURELIA 1.9 — T6의 1.5배 가격, 총수량은 더 적다. 세계에서 손에 꼽는 재료.
  star_forge_core:  { name: '별의 용광로 핵', icon: '⚛️', base: 31600000,  total: 128000, tier: 7 },
  eternal_mythril:  { name: '영원의 신금',   icon: '🔱', base: 58600000, total: 96000, tier: 7 },
  genesis_crown:    { name: '창세의 왕관',   icon: '♛',  base: 106800000, total: 64000, tier: 7 },
  absolute_light:   { name: '절대의 빛',     icon: '🌞', base: 202000000, total: 40000, tier: 7 },

  // ── Tier 8 · 영겁(세계 너머) — AURELIA 1.11 ──
  // 사용자 지정: T8은 T7(1.11 개편 기준가)의 **정확히 2배** 가격. 세계 총수량은 T7의 1/5 수준이라
  // 한 세트를 만드는 데도 세계 재고가 눈에 보이게 지워진다.
  eternity_core:    { name: '영겁의 핵',     icon: '♾️', base: 63200000,  total: 24000, tier: 8 },
  cosmos_shard:     { name: '우주의 파편',   icon: '🌠', base: 117200000,  total: 18000,  tier: 8 },
  divine_essence:   { name: '신성의 정수',   icon: '🧬', base: 213600000, total: 12000,  tier: 8 },
  origin_flame:     { name: '태원의 성화',   icon: '🔆', base: 404000000, total: 7200,  tier: 8 },
};

const MATERIAL_KEYS = Object.keys(MATERIALS);

// 완제품 30종 — 입문용(반지·행운의 부적)부터 신화급(세계수의 씨앗), 32종 재료가 모두
// 들어가는 궁극 유물(아우렐리아 성유물), 그리고 초월 T6 재료로 만드는 엔드게임 유물까지.
// 레시피는 위 32종 재료를 빠짐없이 고루 사용한다.
// 수량 원칙: 싼 저티어는 넉넉하게, 비싼 고티어는 조금씩 —
//   T1 ×2.5~3 / T2 ×2 / T3 ×1.4 / T4 ×1.15 / T5 ×1.0 수준.
//
// AURELIA 1.13 — 사용자 지정: "모든 유물 가격 10배".
//   완제품 38종의 base(기본가)만 정확히 10배로 올렸다. 재료(MATERIALS) 기준가는 그대로다.
//   기존 세계는 world.rebaseItemPrices() 가 오픈마켓 매물·최근 체결가를 같은 배율로 한 번만
//   끌어올리므로(ITEM_PRICE_TIER), 다시 배포해도 두 번 곱해지지 않는다.
const ITEM_TYPES = {
  ring:     { name: '반지',  icon: '💍', base: 180000,  rarity: 1.0,  recipe: { iron_ore: 100, mana_stone: 16 } },
  charm:    { name: '행운의 부적', icon: '🍀', base: 220000, rarity: 1.03, recipe: { coal: 80, copper_ore: 115, quartz: 20, iron_ore: 40 } },
  earring:  { name: '귀걸이', icon: '💫', base: 260000,  rarity: 1.05, recipe: { silver_ore: 55, mana_stone: 16, iron_ore: 80 } },
  amulet:   { name: '부적',  icon: '🪬', base: 300000,  rarity: 1.08, recipe: { silver_ore: 65, obsidian_shard: 9, mana_stone: 12 } },
  brooch:   { name: '브로치', icon: '🎀', base: 380000,  rarity: 1.16, recipe: { silver_ore: 75, mythril_ore: 12, enhance_stone: 10 } },
  necklace: { name: '목걸이', icon: '📿', base: 420000,  rarity: 1.12, recipe: { iron_ore: 140, mana_stone: 36, starlight_dust: 6 } },
  seal:     { name: '인장',  icon: '🔏', base: 520000,  rarity: 1.28, recipe: { mythril_ore: 16, obsidian_shard: 10, rune_stone: 2, topaz: 16 } },
  anklet:   { name: '발찌',  icon: '⛓️', base: 600000,  rarity: 1.22, recipe: { tin_ore: 100, silver_ore: 110, amber: 24, enhance_stone: 10 } },
  bracelet: { name: '팔찌',  icon: '🧿', base: 700000,  rarity: 1.24, recipe: { mana_stone: 60, starlight_dust: 12, enhance_stone: 12 } },
  goblet:   { name: '성배',  icon: '🏆', base: 950000,  rarity: 1.42, recipe: { mythril_ore: 28, moonstone: 9, starlight_dust: 9, rune_stone: 2, sapphire: 12 } },
  mask:     { name: '가면',  icon: '🎭', base: 1120000, rarity: 1.35, recipe: { obsidian_shard: 36, cursed_coin: 12, ruby: 12, silver_ore: 40 } },
  compass:  { name: '별의 나침반', icon: '🧭', base: 1400000, rarity: 1.55, recipe: { rune_stone: 12, moonstone: 12, spirit_essence: 4, enhance_stone: 14 } },
  crown:    { name: '왕관',  icon: '👑', base: 1600000, rarity: 1.47, recipe: { starlight_dust: 28, dragon_scale: 6, frost_crystal: 20 } },
  hourglass:{ name: '시간의 모래시계', icon: '⏳', base: 1850000, rarity: 1.5, recipe: { quartz: 50, frost_crystal: 20, cursed_coin: 14, blessing_scroll: 6, mana_stone: 20, vortex_shard: 4 } },
  rune_tablet: { name: '룬 석판', icon: '🗿', base: 2100000, rarity: 1.68, recipe: { rune_stone: 20, spirit_essence: 7, obsidian_shard: 20, vortex_shard: 6 } },
  lantern:  { name: '영혼의 등불', icon: '🏮', base: 2600000, rarity: 1.62, recipe: { ember_core: 14, frost_crystal: 17, spirit_essence: 7, void_essence: 2 } },
  relic:    { name: '유물',  icon: '🏺', base: 3200000, rarity: 1.78, recipe: { dragon_scale: 16, starlight_dust: 38, moonstone: 10 } },
  undying_heart: { name: '불멸의 심장', icon: '❤‍🔥', base: 3800000, rarity: 1.95, recipe: { phoenix_feather: 7, spirit_essence: 14, abyss_core: 3, dragon_scale: 3 } },
  obelisk:  { name: '심연의 오벨리스크', icon: '🗼', base: 4600000, rarity: 1.85, recipe: { void_essence: 9, titan_bone: 7, abyss_core: 3, cursed_coin: 14 } },
  celestial_scepter: { name: '천공의 왕홀', icon: '🔱', base: 6200000, rarity: 2.2, recipe: { abyss_core: 6, phoenix_feather: 9, rune_stone: 17, moonstone: 14 } },
  seraph_wings: { name: '천사의 날개', icon: '🕊️', base: 8200000, rarity: 2.05, recipe: { phoenix_feather: 11, eternal_flame: 3, star_metal: 7, spirit_essence: 14 } },
  world_seed: { name: '세계수의 씨앗', icon: '🌱', base: 11500000, rarity: 2.4, recipe: { world_tree_seed: 3, eternal_flame: 5, star_metal: 9, titan_bone: 10 } },
  // 궁극 유물 — 기초 재료 32종이 티어별로 여러 개씩 들어가는 최상위 신화 장신구.
  // (싼 T1·T2는 수십 개씩, 비싼 T4·T5는 2~5개씩)
  aurelia_relic: {
    name: '아우렐리아 성유물', icon: '🌌', base: 26000000, rarity: 3.0,
    recipe: {
      coal: 120, copper_ore: 110, iron_ore: 130, tin_ore: 100, silver_ore: 120, quartz: 90,
      mana_stone: 60, amber: 45, sapphire: 40, ruby: 35, enhance_stone: 55, topaz: 30, mythril_ore: 40, obsidian_shard: 25,
      starlight_dust: 20, frost_crystal: 18, cursed_coin: 14, moonstone: 12, rune_stone: 10, vortex_shard: 9, ember_core: 8, blessing_scroll: 7,
      dragon_scale: 5, spirit_essence: 5, void_essence: 4, titan_bone: 3, star_metal: 3,
      phoenix_feather: 3, abyss_core: 2, eternal_flame: 2, world_tree_seed: 2,
    },
  },
  // 창세 등급 — T6 초희귀 재료가 들어가는 새 최상위 장신구 2종.
  // 세계에 몇천 개뿐인 T6 재료를 쓰기 때문에 지금까지 나온 어떤 장신구보다 강하다.
  star_crown: {
    name: '성좌의 왕관', icon: '⭐', base: 62000000, rarity: 3.4,
    recipe: {
      genesis_shard: 6, star_heart: 4, infinity_crystal: 2,
      world_tree_seed: 5, eternal_flame: 8, star_metal: 12, moonstone: 20,
    },
  },
  worldheart: {
    name: '세계의 심장', icon: '🫀', base: 115000000, rarity: 3.9,
    recipe: {
      genesis_shard: 10, star_heart: 8, infinity_crystal: 5, genesis_ember: 4,
      abyss_core: 6, titan_bone: 8, spirit_essence: 10,
    },
  },

  // ══ 초월 유물 — AURELIA 1.8의 엔드게임 종결 장신구 5종 ══════════════
  // 신규 초월 T6 4종 + 기존 T6 4종 + T1~T5를 넉넉하게 넣는다. 재료를 모으는 데만
  // 수억~수십억 G가 들고, 세계에서 만들 수 있는 개수도 손에 꼽는다.
  // 희귀도(rarity)를 6.0~17까지 크게 올려 초당 수입·명성·패시브가 성유물(3.0)은 물론
  // 세계의 심장(3.9)·성좌의 왕관(3.4)과 비교가 안 될 만큼 강하다 — 가격만 비싼 장식이 아니다.
  sky_ark: {
    name: '천공의 성궤', icon: '🕋', base: 4800000000, rarity: 6.0,
    recipe: {
      coal: 600, copper_ore: 560, iron_ore: 640, tin_ore: 520, silver_ore: 560, quartz: 480,
      mana_stone: 320, amber: 260, sapphire: 230, ruby: 200, enhance_stone: 300, topaz: 180, mythril_ore: 220, obsidian_shard: 150,
      starlight_dust: 120, frost_crystal: 110, cursed_coin: 90, moonstone: 80, rune_stone: 70, vortex_shard: 60, ember_core: 55, blessing_scroll: 45, quality_ticket: 30,
      dragon_scale: 60, spirit_essence: 55, void_essence: 45, titan_bone: 40, star_metal: 35,
      phoenix_feather: 35, abyss_core: 30, eternal_flame: 28, world_tree_seed: 22,
      genesis_shard: 8, star_heart: 6, infinity_crystal: 4, genesis_ember: 3,
      mythic_fragment: 12, eternal_crownstone: 9, aurelia_crystal: 5, primordial_light: 2,
    },
  },
  primordial_heart: {
    name: '태초의 심장', icon: '💗', base: 6200000000, rarity: 8.0,
    recipe: {
      coal: 960, copper_ore: 900, iron_ore: 1020, tin_ore: 830, silver_ore: 900, quartz: 770,
      mana_stone: 520, amber: 420, sapphire: 370, ruby: 320, enhance_stone: 480, topaz: 290, mythril_ore: 350, obsidian_shard: 240,
      starlight_dust: 190, frost_crystal: 175, cursed_coin: 145, moonstone: 130, rune_stone: 110, vortex_shard: 95, ember_core: 90, blessing_scroll: 70, quality_ticket: 48,
      dragon_scale: 95, spirit_essence: 90, void_essence: 72, titan_bone: 64, star_metal: 56,
      phoenix_feather: 56, abyss_core: 48, eternal_flame: 45, world_tree_seed: 35,
      genesis_shard: 14, star_heart: 11, infinity_crystal: 8, genesis_ember: 6,
      mythic_fragment: 20, eternal_crownstone: 15, aurelia_crystal: 8, primordial_light: 4,
    },
  },
  dimensional_throne: {
    name: '차원 지배자의 옥좌', icon: '🪑', base: 7600000000, rarity: 10.5,
    recipe: {
      coal: 1500, copper_ore: 1400, iron_ore: 1600, tin_ore: 1300, silver_ore: 1400, quartz: 1200,
      mana_stone: 820, amber: 660, sapphire: 580, ruby: 500, enhance_stone: 760, topaz: 450, mythril_ore: 550, obsidian_shard: 380,
      starlight_dust: 300, frost_crystal: 275, cursed_coin: 230, moonstone: 205, rune_stone: 175, vortex_shard: 150, ember_core: 140, blessing_scroll: 110, quality_ticket: 75,
      dragon_scale: 150, spirit_essence: 140, void_essence: 115, titan_bone: 100, star_metal: 88,
      phoenix_feather: 88, abyss_core: 75, eternal_flame: 70, world_tree_seed: 55,
      genesis_shard: 22, star_heart: 18, infinity_crystal: 12, genesis_ember: 9,
      mythic_fragment: 32, eternal_crownstone: 24, aurelia_crystal: 14, primordial_light: 7,
    },
  },
  eternal_grail: {
    name: '영원불멸의 성배', icon: '🥇', base: 8800000000, rarity: 13.5,
    recipe: {
      coal: 2300, copper_ore: 2150, iron_ore: 2450, tin_ore: 2000, silver_ore: 2150, quartz: 1850,
      mana_stone: 1250, amber: 1000, sapphire: 890, ruby: 770, enhance_stone: 1160, topaz: 690, mythril_ore: 840, obsidian_shard: 580,
      starlight_dust: 460, frost_crystal: 420, cursed_coin: 350, moonstone: 310, rune_stone: 270, vortex_shard: 230, ember_core: 215, blessing_scroll: 170, quality_ticket: 115,
      dragon_scale: 230, spirit_essence: 215, void_essence: 175, titan_bone: 155, star_metal: 135,
      phoenix_feather: 135, abyss_core: 115, eternal_flame: 110, world_tree_seed: 85,
      genesis_shard: 32, star_heart: 28, infinity_crystal: 19, genesis_ember: 13,
      mythic_fragment: 50, eternal_crownstone: 38, aurelia_crystal: 21, primordial_light: 10,
    },
  },
  infinity_laurel: {
    name: '무한의 월계관', icon: '🏵️', base: 10200000000, rarity: 17,
    recipe: {
      coal: 3400, copper_ore: 3200, iron_ore: 3600, tin_ore: 2950, silver_ore: 3200, quartz: 2750,
      mana_stone: 1850, amber: 1500, sapphire: 1320, ruby: 1150, enhance_stone: 1720, topaz: 1030, mythril_ore: 1250, obsidian_shard: 860,
      starlight_dust: 680, frost_crystal: 620, cursed_coin: 520, moonstone: 460, rune_stone: 400, vortex_shard: 340, ember_core: 320, blessing_scroll: 250, quality_ticket: 170,
      dragon_scale: 340, spirit_essence: 320, void_essence: 260, titan_bone: 230, star_metal: 200,
      phoenix_feather: 200, abyss_core: 170, eternal_flame: 160, world_tree_seed: 125,
      genesis_shard: 48, star_heart: 41, infinity_crystal: 28, genesis_ember: 19,
      mythic_fragment: 80, eternal_crownstone: 60, aurelia_crystal: 34, primordial_light: 16,
    },
  },

  // ══ 절대 유물 — AURELIA 1.9의 T7 엔드게임 4종 ══════════════════════
  // T7 재료 4종 + T6 8종 + T1~T5. 기본가·희귀도 모두 직전 T6 유물의 1.5배 이상.
  star_forge: {
    name: '별의 용광로', icon: '🌠', base: 15500000000, rarity: 26,
    recipe: {
      coal: 4200, copper_ore: 4000, iron_ore: 4400, tin_ore: 3700, silver_ore: 4000, quartz: 3500,
      mana_stone: 2300, amber: 1900, sapphire: 1650, ruby: 1450, enhance_stone: 2150, topaz: 1300, mythril_ore: 1550, obsidian_shard: 1080,
      starlight_dust: 850, frost_crystal: 780, cursed_coin: 650, moonstone: 580, rune_stone: 500, vortex_shard: 430, ember_core: 400, blessing_scroll: 310, quality_ticket: 210,
      dragon_scale: 420, spirit_essence: 400, void_essence: 325, titan_bone: 290, star_metal: 250,
      phoenix_feather: 250, abyss_core: 210, eternal_flame: 200, world_tree_seed: 155,
      genesis_shard: 60, star_heart: 51, infinity_crystal: 35, genesis_ember: 24,
      mythic_fragment: 100, eternal_crownstone: 76, aurelia_crystal: 43, primordial_light: 20,
      star_forge_core: 8, eternal_mythril: 6, genesis_crown: 4, absolute_light: 2,
    },
  },
  mythril_diadem: {
    name: '영원신금의 관', icon: '👸', base: 19500000000, rarity: 32,
    recipe: {
      coal: 5200, copper_ore: 5000, iron_ore: 5500, tin_ore: 4600, silver_ore: 5000, quartz: 4400,
      mana_stone: 2900, amber: 2400, sapphire: 2050, ruby: 1800, enhance_stone: 2700, topaz: 1600, mythril_ore: 1950, obsidian_shard: 1350,
      starlight_dust: 1060, frost_crystal: 970, cursed_coin: 810, moonstone: 720, rune_stone: 620, vortex_shard: 540, ember_core: 500, blessing_scroll: 390, quality_ticket: 260,
      dragon_scale: 530, spirit_essence: 500, void_essence: 405, titan_bone: 360, star_metal: 310,
      phoenix_feather: 310, abyss_core: 260, eternal_flame: 250, world_tree_seed: 195,
      genesis_shard: 75, star_heart: 64, infinity_crystal: 44, genesis_ember: 30,
      mythic_fragment: 125, eternal_crownstone: 95, aurelia_crystal: 54, primordial_light: 25,
      star_forge_core: 10, eternal_mythril: 8, genesis_crown: 5, absolute_light: 3,
    },
  },
  genesis_apex: {
    name: '창세의 정점', icon: '🔺', base: 25000000000, rarity: 40,
    recipe: {
      coal: 6400, copper_ore: 6200, iron_ore: 6800, tin_ore: 5700, silver_ore: 6200, quartz: 5400,
      mana_stone: 3600, amber: 2950, sapphire: 2550, ruby: 2200, enhance_stone: 3300, topaz: 1950, mythril_ore: 2400, obsidian_shard: 1650,
      starlight_dust: 1300, frost_crystal: 1200, cursed_coin: 1000, moonstone: 890, rune_stone: 770, vortex_shard: 660, ember_core: 620, blessing_scroll: 480, quality_ticket: 320,
      dragon_scale: 650, spirit_essence: 620, void_essence: 500, titan_bone: 440, star_metal: 380,
      phoenix_feather: 380, abyss_core: 320, eternal_flame: 310, world_tree_seed: 240,
      genesis_shard: 92, star_heart: 78, infinity_crystal: 54, genesis_ember: 37,
      mythic_fragment: 154, eternal_crownstone: 116, aurelia_crystal: 66, primordial_light: 31,
      star_forge_core: 12, eternal_mythril: 9, genesis_crown: 6, absolute_light: 3,
    },
  },
  absolute_grail: {
    name: '절대자의 성배', icon: '🏆', base: 32000000000, rarity: 50,
    recipe: {
      coal: 7800, copper_ore: 7500, iron_ore: 8200, tin_ore: 6900, silver_ore: 7500, quartz: 6500,
      mana_stone: 4400, amber: 3600, sapphire: 3100, ruby: 2700, enhance_stone: 4000, topaz: 2400, mythril_ore: 2900, obsidian_shard: 2000,
      starlight_dust: 1600, frost_crystal: 1450, cursed_coin: 1220, moonstone: 1080, rune_stone: 940, vortex_shard: 800, ember_core: 750, blessing_scroll: 590, quality_ticket: 390,
      dragon_scale: 790, spirit_essence: 750, void_essence: 610, titan_bone: 540, star_metal: 460,
      phoenix_feather: 460, abyss_core: 390, eternal_flame: 380, world_tree_seed: 290,
      genesis_shard: 112, star_heart: 95, infinity_crystal: 66, genesis_ember: 45,
      mythic_fragment: 188, eternal_crownstone: 142, aurelia_crystal: 80, primordial_light: 38,
      star_forge_core: 15, eternal_mythril: 11, genesis_crown: 7, absolute_light: 4,
    },
  },

  // ══ 영겁 유물 — AURELIA 1.11의 T8 종결 장신구 4종 ══════════════════
  // 기본가·희귀도 모두 **직전 T7 절대 유물의 정확히 2배** (사용자 지정: "8은 2배로").
  // T8 재료 4종 + T7 4종 + T6 8종 + T1~T5. 세계에서 만들 수 있는 개체 수는 T7보다도 훨씬 적다.
  eternity_throne: {
    name: '영겁의 옥좌', icon: '♾️', base: 31000000000, rarity: 52,
    recipe: {
      coal: 5250, copper_ore: 5000, iron_ore: 5500, tin_ore: 4625, silver_ore: 5000, quartz: 4375,
      mana_stone: 2875, amber: 2375, sapphire: 2063, ruby: 1813, enhance_stone: 2688, topaz: 1625, mythril_ore: 1938, obsidian_shard: 1350,
      starlight_dust: 1063, frost_crystal: 975, cursed_coin: 813, moonstone: 725, rune_stone: 625, vortex_shard: 538, ember_core: 500, blessing_scroll: 388, quality_ticket: 263,
      dragon_scale: 525, spirit_essence: 500, void_essence: 406, titan_bone: 363, star_metal: 313,
      phoenix_feather: 313, abyss_core: 263, eternal_flame: 250, world_tree_seed: 194,
      genesis_shard: 25, star_heart: 21, infinity_crystal: 15, genesis_ember: 10,
      mythic_fragment: 42, eternal_crownstone: 32, aurelia_crystal: 18, primordial_light: 8,
      star_forge_core: 10, eternal_mythril: 8, genesis_crown: 5, absolute_light: 3,
      eternity_core: 6, cosmos_shard: 4, divine_essence: 2, origin_flame: 1,
    },
  },
  cosmic_grail: {
    name: '우주의 성배', icon: '🌌', base: 39000000000, rarity: 64,
    recipe: {
      coal: 6760, copper_ore: 6500, iron_ore: 7150, tin_ore: 5980, silver_ore: 6500, quartz: 5720,
      mana_stone: 3770, amber: 3120, sapphire: 2665, ruby: 2340, enhance_stone: 3510, topaz: 2080, mythril_ore: 2535, obsidian_shard: 1755,
      starlight_dust: 1378, frost_crystal: 1261, cursed_coin: 1053, moonstone: 936, rune_stone: 806, vortex_shard: 702, ember_core: 650, blessing_scroll: 507, quality_ticket: 338,
      dragon_scale: 689, spirit_essence: 650, void_essence: 527, titan_bone: 468, star_metal: 403,
      phoenix_feather: 403, abyss_core: 338, eternal_flame: 325, world_tree_seed: 254,
      genesis_shard: 33, star_heart: 28, infinity_crystal: 19, genesis_ember: 13,
      mythic_fragment: 54, eternal_crownstone: 41, aurelia_crystal: 23, primordial_light: 11,
      star_forge_core: 13, eternal_mythril: 10, genesis_crown: 7, absolute_light: 4,
      eternity_core: 8, cosmos_shard: 6, divine_essence: 3, origin_flame: 2,
    },
  },
  origin_diadem: {
    name: '태원의 관', icon: '🜲', base: 50000000000, rarity: 80,
    recipe: {
      coal: 8640, copper_ore: 8370, iron_ore: 9180, tin_ore: 7695, silver_ore: 8370, quartz: 7290,
      mana_stone: 4860, amber: 3983, sapphire: 3443, ruby: 2970, enhance_stone: 4455, topaz: 2633, mythril_ore: 3240, obsidian_shard: 2228,
      starlight_dust: 1755, frost_crystal: 1620, cursed_coin: 1350, moonstone: 1202, rune_stone: 1040, vortex_shard: 891, ember_core: 837, blessing_scroll: 648, quality_ticket: 432,
      dragon_scale: 878, spirit_essence: 837, void_essence: 675, titan_bone: 594, star_metal: 513,
      phoenix_feather: 513, abyss_core: 432, eternal_flame: 419, world_tree_seed: 324,
      genesis_shard: 41, star_heart: 35, infinity_crystal: 24, genesis_ember: 17,
      mythic_fragment: 69, eternal_crownstone: 52, aurelia_crystal: 30, primordial_light: 14,
      star_forge_core: 16, eternal_mythril: 12, genesis_crown: 8, absolute_light: 4,
      eternity_core: 11, cosmos_shard: 8, divine_essence: 5, origin_flame: 3,
    },
  },
  absolute_origin: {
    name: '절대의 근원', icon: '✨', base: 64000000000, rarity: 100,
    recipe: {
      coal: 10920, copper_ore: 10500, iron_ore: 11480, tin_ore: 9660, silver_ore: 10500, quartz: 9100,
      mana_stone: 6160, amber: 5040, sapphire: 4340, ruby: 3780, enhance_stone: 5600, topaz: 3360, mythril_ore: 4060, obsidian_shard: 2800,
      starlight_dust: 2240, frost_crystal: 2030, cursed_coin: 1708, moonstone: 1512, rune_stone: 1316, vortex_shard: 1120, ember_core: 1050, blessing_scroll: 826, quality_ticket: 546,
      dragon_scale: 1106, spirit_essence: 1050, void_essence: 854, titan_bone: 756, star_metal: 644,
      phoenix_feather: 644, abyss_core: 546, eternal_flame: 532, world_tree_seed: 406,
      genesis_shard: 52, star_heart: 44, infinity_crystal: 31, genesis_ember: 21,
      mythic_fragment: 88, eternal_crownstone: 66, aurelia_crystal: 37, primordial_light: 18,
      star_forge_core: 21, eternal_mythril: 15, genesis_crown: 10, absolute_light: 6,
      eternity_core: 15, cosmos_shard: 11, divine_essence: 7, origin_flame: 4,
    },
  },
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

// 길드 12곳 — 명성 120(실버 크레인)부터 명성 50만(영원의 회랑)까지 한 단계씩 쌓아 올린다.
// 아래 세 곳(silver-crane·golden-lotus·astra)의 id·조건은 기존 가입자 데이터를 깨지 않도록 그대로 둔다.
// dividend 는 '수수료 풀 배분 가중치'다 — 멤버가 있는 길드들의 가중치 합으로 나눠 배분한다(engine/world.js payDividends).
const GUILDS = [
  {
    id: 'silver-crane', tier: 1, name: '실버 크레인 상단', short: '실버 크레인', minRep: 120, slots: 4,
    passive: 1.15, dividend: 0.20, color: '#c9d6e5',
    motto: '정직한 시세, 안정적인 유통',
  },
  {
    id: 'golden-lotus', tier: 2, name: '골든 로터스', short: '골든 로터스', minRep: 320, slots: 5,
    passive: 1.32, dividend: 0.35, color: '#f0c96b',
    motto: '황금은 흐르는 자에게 머문다',
  },
  {
    id: 'astra', tier: 3, name: '아스트라 연합', short: '아스트라', minRep: 700, slots: 5,
    passive: 1.55, dividend: 0.50, color: '#b47cff',
    motto: '세계의 모든 거래는 우리를 거쳐 간다',
  },
  {
    id: 'obsidian-vow', tier: 4, name: '흑요석 서약단', short: '흑요석', minRep: 1500, slots: 6,
    passive: 1.75, dividend: 0.58, color: '#8b9bb4',
    motto: '침묵은 가장 값비싼 계약이다',
  },
  {
    id: 'jade-compact', tier: 5, name: '비취 협의회', short: '비취', minRep: 3000, slots: 6,
    passive: 2.00, dividend: 0.64, color: '#3ddc97',
    motto: '초록빛 저울은 흔들리지 않는다',
  },
  {
    id: 'sapphire-dominion', tier: 6, name: '사파이어 지배령', short: '사파이어', minRep: 6000, slots: 7,
    passive: 2.30, dividend: 0.70, color: '#5aa9ff',
    motto: '모든 항로의 값은 바다가 정한다',
  },
  {
    id: 'eclipse-syndicate', tier: 7, name: '일식 신디케이트', short: '일식', minRep: 12000, slots: 7,
    passive: 2.65, dividend: 0.76, color: '#ff5c6c',
    motto: '해가 가려질 때 진짜 시세가 드러난다',
  },
  {
    id: 'stellar-ascendancy', tier: 8, name: '성좌 승천회', short: '성좌', minRep: 25000, slots: 8,
    passive: 3.00, dividend: 0.82, color: '#7fe7ff',
    motto: '우리는 별의 궤도로 시세를 읽는다',
  },
  {
    id: 'dragonhoard-covenant', tier: 9, name: '용의 금고 성약', short: '용의 금고', minRep: 50000, slots: 8,
    passive: 3.50, dividend: 0.88, color: '#ffb347',
    motto: '용은 금을 세지 않고 잠근다',
  },
  {
    id: 'aurelian-apex', tier: 10, name: '아우렐리아 정점', short: '아우렐리아', minRep: 100000, slots: 9,
    passive: 4.00, dividend: 0.94, color: '#ffe066',
    motto: '세계의 이름은 우리 이름에서 시작된다',
  },
  {
    id: 'mythic-zenith', tier: 11, name: '신화의 정점', short: '신화', minRep: 250000, slots: 10,
    passive: 4.60, dividend: 1.00, color: '#ff4d6d',
    motto: '신화는 기록되지 않고 인용된다',
  },
  {
    id: 'eternum-conclave', tier: 12, name: '영원의 회랑', short: '영원', minRep: 500000, slots: 10,
    passive: 5.20, dividend: 1.06, color: '#d8b4ff',
    motto: '영원은 우리가 정한 단위다',
  },
];

const DISPOSITIONS = {
  normal:    { name: '일반형',     short: 'N', color: '#5aa9ff', desc: '시세에 맞춰 합리적으로 판매·구매' },
  greedy:    { name: '욕심형',     short: 'G', color: '#ffb347', desc: '시세보다 높은 가격으로 고수익 추구' },
  desperate: { name: '급전형',     short: 'D', color: '#ff5c6c', desc: '자금이 급하면 낮은 가격에 빠른 처분' },
  collector: { name: '수집형',     short: 'C', color: '#b47cff', desc: '최상급은 팔지 않고 직접 보유·착용' },
  artisan:   { name: '전문 제작형', short: 'A', color: '#3ddc97', desc: '고품질·고강화를 전문 제작해 공급' },
  rich:      { name: '부자형',     short: 'R', color: '#f0c96b', desc: '거대한 자금으로 희귀 재료·최상급 장신구를 싹쓸이' },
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
  // ── 100명 확장분(성향별 20명 균등) ──
  ['라엘', 'normal'], ['코르빈', 'normal'], ['아델', 'normal'], ['유안', 'normal'],
  ['세인', 'normal'], ['하루', 'normal'], ['노엘', 'normal'], ['리안', 'normal'], ['진우', 'normal'],
  ['발도르', 'greedy'], ['쿠르트', 'greedy'], ['이그니스', 'greedy'], ['데릭', 'greedy'],
  ['카사르', 'greedy'], ['오스틴', 'greedy'], ['벨라트', 'greedy'], ['라스칼', 'greedy'],
  ['토르벤', 'greedy'], ['웨인', 'greedy'], ['샤를', 'greedy'], ['그레고르', 'greedy'],
  ['메이린', 'artisan'], ['도현', 'artisan'], ['이자벨', 'artisan'], ['프레이', 'artisan'],
  ['아냐', 'artisan'], ['리버', 'artisan'], ['세피아', 'artisan'], ['카일', 'artisan'],
  ['뮤엘', 'artisan'], ['하나', 'artisan'], ['오베론', 'artisan'], ['티파', 'artisan'],
  ['루시안', 'desperate'], ['카밀', 'desperate'], ['제이드', 'desperate'], ['펠릭스', 'desperate'],
  ['시온', 'desperate'], ['미아', 'desperate'], ['로한', 'desperate'], ['에반', 'desperate'],
  ['니아', 'desperate'], ['도리안', 'desperate'], ['세르히오', 'desperate'], ['류', 'desperate'],
  ['베로니카', 'desperate'],
  ['아스텔', 'collector'], ['클라라', 'collector'], ['루미', 'collector'], ['제르', 'collector'],
  ['오필리아', 'collector'], ['이든', 'collector'], ['사하', 'collector'], ['베른', 'collector'],
  ['리디아', 'collector'], ['모르간', 'collector'], ['유리', 'collector'], ['세라', 'collector'],
  ['카이', 'collector'], ['아마라', 'collector'],
  // ── 300명 확장분(성향별 60명) ──
  ['아르텐', 'normal'], ['벨리안', 'normal'], ['세오', 'normal'], ['하린', 'normal'],
  ['도안', 'normal'], ['리브', 'normal'], ['카스텔', 'normal'], ['유하', 'normal'],
  ['노아르', 'normal'], ['시안', 'normal'], ['테리안', 'normal'], ['미르', 'normal'],
  ['로안', 'normal'], ['세븐', 'normal'], ['아인', 'normal'], ['카이로', 'normal'],
  ['델핀', 'normal'], ['하웅', 'normal'], ['벨루', 'normal'], ['온유', 'normal'],
  ['가온', 'normal'], ['서한', 'normal'], ['지오', 'normal'], ['태린', 'normal'],
  ['민혁', 'normal'], ['우진', 'normal'], ['승호', 'normal'], ['준서', 'normal'],
  ['예준', 'normal'], ['도윤', 'normal'], ['시우', 'normal'], ['하준', 'normal'],
  ['은호', 'normal'], ['정우', 'normal'], ['현우', 'normal'], ['건우', 'normal'],
  ['우빈', 'normal'], ['선우', 'normal'], ['지호', 'normal'], ['연우', 'normal'],
  ['골디안', 'greedy'], ['바렌', 'greedy'], ['데스먼트', 'greedy'], ['카를로', 'greedy'],
  ['루벤', 'greedy'], ['셰인', 'greedy'], ['오르카', 'greedy'], ['탈론', 'greedy'],
  ['브릭스', 'greedy'], ['그리핀', 'greedy'], ['재커리', 'greedy'], ['모건', 'greedy'],
  ['리처드', 'greedy'], ['빅터', 'greedy'], ['세바스', 'greedy'], ['안토니오', 'greedy'],
  ['로렌조', 'greedy'], ['마르셀', 'greedy'], ['에드먼드', 'greedy'], ['크리스토프', 'greedy'],
  ['발타자르', 'greedy'], ['카시우스', 'greedy'], ['도미닉', 'greedy'], ['라울', 'greedy'],
  ['산티아고', 'greedy'], ['하비에르', 'greedy'], ['로드리고', 'greedy'], ['알론소', 'greedy'],
  ['페르난도', 'greedy'], ['세바스찬', 'greedy'], ['줄리안', 'greedy'], ['막시무스', 'greedy'],
  ['아우구스투스', 'greedy'], ['발렌틴', 'greedy'], ['그웬돌린', 'greedy'], ['이졸데', 'greedy'],
  ['모르간트', 'greedy'], ['라일라', 'greedy'], ['비비안', 'greedy'], ['세레나', 'greedy'],
  ['다비드', 'artisan'], ['에밀', 'artisan'], ['아르망', 'artisan'], ['루소', 'artisan'],
  ['리옹', 'artisan'], ['베르나르', 'artisan'], ['클로드', 'artisan'], ['마티스', 'artisan'],
  ['고야', 'artisan'], ['렘브란트', 'artisan'], ['뮈샤', 'artisan'], ['두에', 'artisan'],
  ['아틀리에', 'artisan'], ['쿠로', 'artisan'], ['단테', 'artisan'], ['라파엘', 'artisan'],
  ['미켈', 'artisan'], ['티치아노', 'artisan'], ['보티첼리', 'artisan'], ['젠틸레', 'artisan'],
  ['카라바조', 'artisan'], ['베르메르', 'artisan'], ['루벤스', 'artisan'], ['브뤼헐', 'artisan'],
  ['하르멘', 'artisan'], ['안토넬로', 'artisan'], ['페루지노', 'artisan'], ['조토', 'artisan'],
  ['마사초', 'artisan'], ['도나텔로', 'artisan'], ['브루넬레스키', 'artisan'], ['첼리니', 'artisan'],
  ['무라노', 'artisan'], ['리모주', 'artisan'], ['델프트', 'artisan'], ['세브르', 'artisan'],
  ['마이센', 'artisan'], ['벤베누토', 'artisan'], ['발다사레', 'artisan'], ['오르페오', 'artisan'],
  ['로크', 'desperate'], ['스컬', 'desperate'], ['재버', 'desperate'], ['잭스', 'desperate'],
  ['코빈', 'desperate'], ['딜런', 'desperate'], ['모르스', 'desperate'], ['바스코', 'desperate'],
  ['헥터', 'desperate'], ['베일', 'desperate'], ['크로우', 'desperate'], ['날', 'desperate'],
  ['빈센트', 'desperate'], ['조니', 'desperate'], ['리코', 'desperate'], ['산초', 'desperate'],
  ['타비', 'desperate'], ['우르스', 'desperate'], ['코조', 'desperate'], ['반도', 'desperate'],
  ['쿠마', 'desperate'], ['지로', 'desperate'], ['토비', 'desperate'], ['브루노', 'desperate'],
  ['카르멘', 'desperate'], ['에스텔', 'desperate'], ['로사', 'desperate'], ['루치아', 'desperate'],
  ['페파', 'desperate'], ['마리솔', 'desperate'], ['아구스틴', 'desperate'], ['엔리케', 'desperate'],
  ['파블로', 'desperate'], ['세르반테스', 'desperate'], ['데메트리오', 'desperate'], ['아르투로', 'desperate'],
  ['베니토', 'desperate'], ['카밀로', 'desperate'], ['파스쿠알', 'desperate'], ['산타나', 'desperate'],
  ['아우렐리오', 'collector'], ['세실리아', 'collector'], ['마그누스', 'collector'], ['아델라이드', 'collector'],
  ['오틸리아', 'collector'], ['발레리아', 'collector'], ['코르넬리아', 'collector'], ['루크레티아', 'collector'],
  ['아그네스', 'collector'], ['베아트리스', 'collector'], ['클레멘스', 'collector'], ['도로테아', 'collector'],
  ['엘레오노라', 'collector'], ['플로렌시아', 'collector'], ['그레타', 'collector'], ['헨리에타', 'collector'],
  ['이자도라', 'collector'], ['주스티나', 'collector'], ['콘스탄체', 'collector'], ['레오노르', 'collector'],
  ['마틸다', 'artisan'], ['노르마', 'artisan'], ['올가', 'artisan'], ['파트리시아', 'artisan'],
  ['퀸틸리아', 'artisan'], ['로잘린드', 'artisan'], ['수잔나', 'artisan'], ['테레사', 'artisan'],
  ['우르술라', 'artisan'], ['비올라', 'artisan'], ['위니프레드', 'artisan'], ['크산테', 'artisan'],
  ['이본느', 'artisan'], ['젤다', 'artisan'], ['아델하이트', 'artisan'], ['브리기테', 'artisan'],
  ['카타리나', 'artisan'], ['도로시', 'artisan'], ['엘제', 'artisan'], ['프리다', 'artisan'],
  // ── 350명 확장분(성향별 70명 · 각 10명씩 추가) ──
  ['도겸', 'normal'], ['상우', 'normal'], ['민재', 'normal'], ['태오', 'normal'], ['재윤', 'normal'],
  ['하율', 'normal'], ['은찬', 'normal'], ['로건', 'normal'], ['마루', 'normal'], ['시현', 'normal'],
  ['크라우스', 'greedy'], ['아르카디', 'greedy'], ['발데마르', 'greedy'], ['고트프리트', 'greedy'], ['은후', 'greedy'],
  ['콘라드', 'greedy'], ['후고', 'greedy'], ['리오넬', 'greedy'], ['앙리', 'greedy'], ['마르쿠스', 'greedy'],
  ['티에폴로', 'artisan'], ['베로네제', 'artisan'], ['리피', 'artisan'], ['마네', 'artisan'], ['쿠르베', 'artisan'],
  ['클림트', 'artisan'], ['무어', 'artisan'], ['앵그르', 'artisan'], ['세잔', 'artisan'], ['들라크루아', 'artisan'],
  ['다고', 'desperate'], ['웬델', 'desperate'], ['팔코', 'desperate'], ['레니', 'desperate'], ['오스카', 'desperate'],
  ['루이지', 'desperate'], ['니코', 'desperate'], ['보비', 'desperate'], ['세드릭', 'desperate'], ['마누엘', 'desperate'],
  ['힐다', 'artisan'], ['로웨나', 'artisan'], ['미라벨', 'artisan'], ['세실', 'artisan'], ['아델린', 'artisan'],
  ['브리짓', 'artisan'], ['코디', 'artisan'], ['이네스', 'artisan'], ['유디트', 'artisan'], ['타마라', 'artisan'],
  // ── 370명 확장분 · 부자형(큰손) 20명 ──
  ['아우렐리오스', 'rich'], ['카이사르', 'rich'], ['솔로몬', 'rich'], ['미다스', 'rich'], ['크레수스', 'rich'],
  ['레오폴드', 'rich'], ['발렌시아', 'rich'], ['아스테르', 'rich'], ['로스차일드', 'rich'], ['모르가나', 'rich'],
  ['세레스틴', 'rich'], ['오벨리아', 'rich'], ['하이델', 'rich'], ['골든레이', 'rich'], ['실버문', 'rich'],
  ['아르젠트', 'rich'], ['다이아나', 'rich'], ['플래티나', 'rich'], ['엘도라도', 'rich'], ['판도라', 'rich'],
  // ── 400명 확장분 · 부자형(큰손) 30명 추가 (부자형 20명 → 50명) ──
  ['크로이소스', 'rich'], ['아우룸', 'rich'], ['데나리우스', 'rich'], ['세스테르티우스', 'rich'], ['아르기로스', 'rich'],
  ['오리할콤', 'rich'], ['엘렉트룸', 'rich'], ['아다만트', 'rich'], ['오팔리아', 'rich'], ['루비나', 'rich'],
  ['사파이리나', 'rich'], ['에메랄드', 'rich'], ['토파지아', 'rich'], ['제이드리아', 'rich'], ['펄문', 'rich'],
  ['문스톤', 'rich'], ['아메티스타', 'rich'], ['시트린', 'rich'], ['온익스', 'rich'], ['바론', 'rich'],
  ['마르퀴스', 'rich'], ['듀크', 'rich'], ['아치듀크', 'rich'], ['콘테사', 'rich'], ['임페리알', 'rich'],
  ['소브린', 'rich'], ['리젠트', 'rich'], ['마그나트', 'rich'], ['타이쿤', 'rich'], ['골드만', 'rich'],
  // ── 480명 확장분 · rich +20명 ──
  ['아우구스투스2세', 'rich'], ['황금황제', 'rich'], ['골드리온', 'rich'], ['테산트', 'rich'], ['리치몬드', 'rich'],
  ['바론네', 'rich'], ['킹메이커', 'rich'], ['골드러시', 'rich'], ['플루토스', 'rich'], ['크레오', 'rich'],
  ['미다스2세', 'rich'], ['엘도라도2세', 'rich'], ['아틀란티스', 'rich'], ['오르곤', 'rich'], ['페트로', 'rich'],
  ['다이아몬드', 'rich'], ['루비안', 'rich'], ['제미니', 'rich'], ['코러스', 'rich'], ['솔라리스', 'rich'],
  // ── 480명 확장분 · artisan +30명 ──
  ['장인왕', 'artisan'], ['비르투스', 'artisan'], ['마이스터', 'artisan'], ['코그니', 'artisan'], ['아르스', 'artisan'],
  ['파브리카', 'artisan'], ['포르자', 'artisan'], ['테크네', 'artisan'], ['오푸스', 'artisan'], ['스킬라', 'artisan'],
  ['아틀리에2', 'artisan'], ['무라노2', 'artisan'], ['기법가', 'artisan'], ['연마공', 'artisan'], ['제작왕', 'artisan'],
  ['공방주', 'artisan'], ['명장', 'artisan'], ['달인', 'artisan'], ['금속공', 'artisan'], ['보석공', 'artisan'],
  ['직조공', 'artisan'], ['도예가', 'artisan'], ['각인사', 'artisan'], ['주조장', 'artisan'], ['세공왕', 'artisan'],
  ['대장장이', 'artisan'], ['용광로지기', 'artisan'], ['불꽃장인', 'artisan'], ['쇠북장인', 'artisan'], ['은빛장인', 'artisan'],
  // ── 480명 확장분 · collector +30명 ──
  ['수집왕', 'collector'], ['큐레이터', 'collector'], ['아카이브', 'collector'], ['뮤지엄', 'collector'], ['콜렉트', 'collector'],
  ['보관자', 'collector'], ['기록자', 'collector'], ['유물지기', 'collector'], ['고고학자', 'collector'], ['탐험가', 'collector'],
  ['발굴자', 'collector'], ['전시관', 'collector'], ['진열자', 'collector'], ['소장가', 'collector'], ['보물지기', 'collector'],
  ['수호자', 'collector'], ['박물관장', 'collector'], ['유산지기', 'collector'], ['연대기', 'collector'], ['사료지기', 'collector'],
  ['장서가', 'collector'], ['골동품상', 'collector'], ['명품상', 'collector'], ['감정사', 'collector'], ['보석감정', 'collector'],
  ['예술품상', 'collector'], ['희귀품상', 'collector'], ['진품상', 'collector'], ['유물상', 'collector'], ['골동수집', 'collector'],
];

// AI 초기 자금 (성향별) — AURELIA 1.10에서 T4~T7 재료·유물 가격이 오른 만큼
// 모든 성향의 자금을 크게 올렸다. 부자형은 절대 유물을 거침없이 사 모을 수준.
const AI_START_GOLD = {
  normal: [18000000000, 48000000000],
  greedy: [30000000000, 72000000000],
  desperate: [9000000000, 18000000000],
  collector: [120000000000, 300000000000],
  artisan: [96000000000, 240000000000],
  // 부자형(큰손) — T8 영겁 유물(수백억~수천억G)을 거침없이 사 모을 자금
  rich: [1200000000000, 3000000000000],
};
// 기존 world.json AI 보유 골드 보충 (배포 직후 한 번) — 성향별 최소 보유액.
// 1.11은 AI_FUND_TIER 4 — 기존 세계의 AI 자금을 한 번 더 3배 수준으로 채운다.
const AI_FUND_TIER = 4;
const AI_FUND_MIN = {
  normal: 15000000000, greedy: 24000000000, desperate: 4500000000,
  collector: 135000000000, artisan: 105000000000, rich: 1350000000000,
};

// ── 거래소 호가창·시세 변동성 ──────────────────────────────
// 호가 한 단계의 목표 금액(G)과 최소/최대 수량. 얇은 호가창 + 촘촘한 호가 단계가
// 실제 체결로 가격이 시원하게 밀리게 만든다.
const BOOK_LEVEL_NOTIONAL = 70000;
const BOOK_MIN_QTY = 4;
const BOOK_MAX_QTY = 900;
const BOOK_ASK_LEVELS = 10;        // 창세기 매도 시드 단계 수
// 부족 재료 일괄 매수 — 클라이언트가 본 예상가보다 이만큼 넘게 오르면 실행을 멈추고 새 금액을 안내한다.
const MISSING_SLIP_MAX = 0.25;
const BOOK_BID_LEVELS = 8;         // 창세기 매수 시드 단계 수

// ── 유동성 풀(아우렐리아 유동성 풀) — "재료가 바로바로 사지고 팔리도록" ──
// 양쪽 호가를 깊게 유지하고, 그래도 모자라는 시장가 잔량은 풀이 마지막 상대로 받아준다.
const MM_LADDER_LEVELS = 9;          // 호가창 양쪽에 유지하는 호가 단계 수
const MM_LEVEL_MULT = 2.1;          // 한 단계 잔량 배율(기본 bookLevelQty 의 2.1배)
const MM_EDGE = 0.006;              // 최우선 호가에서 바깥으로 띄우는 간격
const MM_REFRESH_EVERY = 2;          // 초 단위 호가 재보충 주기(얇아지면 1초마다)
const MM_SEED_GOLD = 300000000000;   // 새 세계 유동성 풀 운영 자금 (초고가 시대)
const MM_GOLD_FLOOR = 30000000000;    // 풀 자금이 이 아래로 떨어지면
const MM_GOLD_TARGET = 200000000000;  // 이만큼 보충해 깊은 매수 호가를 계속 유지한다
const MM_FUND_TIER = 3;              // player.fundTier — 기존 세계 한 번 자금 보충 표시
const MM_BACKSTOP_MAX_G = 500000000000; // 시장가 잔량을 풀이 즉시 받아주는 주문당 상한 (대량 주문도 세계 재고까지 전량 체결)
const MM_BACKSTOP_SLIP = 0.004;      // 잔량 체결 가격 슬리피지(±0.4%)
const PRUNE_EVERY = 180;             // 종료 주문 정리 주기(초) — 오래된 호가 회수의 안전망
const MM_KEEP_BAND = 0.010;          // 시세에서 이만큼(±1%) 벗어난 풀 호가는 회수(호가 적체·prune 부담 방지)

// ── 시세 밴드(기준가 방어) — AURELIA 1.10 ──────────────────
// 1.9까지는 유동성 풀이 '마지막 체결가'를 따라 호가를 깔아, 큰 매수 한 번에 시세가
// 복리로 치솟아 석탄이 기준가 70G → 6만 G(900배)까지 폭등해 고착됐다.
// 이제 모든 재료는 '앵커'를 가지며, 앵커는 기준가의 0.35~3.5배 안에서만 움직인다.
// 실제 체결·호가·시세는 앵커 ±6% 안으로 제한되고, 앵커는 기준가 쪽으로 서서히 돌아간다.
const PRICE_BAND = 0.06;             // 한 체결이 앵커에서 벗어날 수 있는 폭(±6%)
const ANCHOR_MIN = 0.35;             // 앵커 하한 (기준가 대비)
const ANCHOR_MAX = 3.5;              // 앵커 상한 (기준가 대비)
const ANCHOR_UP_FOLLOW = 0.0035;     // 앵커가 시세를 따라 올라가는 속도(초당) — 급등은 못 따라간다
const ANCHOR_DOWN_FOLLOW = 0.012;    // 앵커가 내려가는 속도(초당)
const ANCHOR_BASE_HALF = 600;        // 기준가 회귀 반감기(초) — 10분마다 기준가와의 간격이 절반
const ORDER_KEEP_BAND = 0.30;        // 앵커에서 ±30% 벗어난 미체결 주문은 회수(정리)
const PRICE_ENGINE_TIER = 1;         // 기존 세계 시세 정상화 마이그레이션 적용 단계
const MATERIAL_TOTAL_TIER = 1;       // T4~T7 총수량·기준가 개편 적용 단계
// AURELIA 1.11 — 재료 기준가를 티어별로 한 번 더 올린다(석탄 70→105, T7 4종 2.5배 등).
// 기존 세계는 시세·앵커·호가를 **같은 배율로 함께 올려** 기준가와의 간격이 그대로 이어지게 한다.
// (한 번만 적용: world.matPriceTier 가 이 값이 되면 다시 안 한다)
const MATERIAL_PRICE_TIER = 2;
const MATERIAL_PRICE_BUMP = { 1: 1.5, 2: 1.5, 3: 1.6, 4: 1.75, 5: 1.9, 6: 2.2, 7: 2.5, 8: 1 };
// AURELIA 1.12 — 사용자 지정: '모든 재료(T1~T8)'의 세계 총수량·기준가를 한 번 더 2배로.
// 이미 소진돼 supply 가 0 인 재료도 마이그레이션에서 새 총수량의 MATERIAL_SUPPLY_FLOOR 만큼은
// 즉시 재고로 돌려놓는다 (라이브에 '재고 0'인 재료가 남지 않게).
const MATERIAL_EXPAND_TIER = 1;
const MATERIAL_EXPAND_MUL = 2;       // 총수량·기준가·시세·앵커를 같은 배율로
const MATERIAL_SUPPLY_FLOOR = 0.6;   // 새 총수량의 최소 60%는 남은 재고로 보장

// ── 완제품 가격 10배(1.13) — 사용자 지정: "모든 유물 가격 10배" ─────────────
// ITEM_TYPES의 base 가 이미 10배로 적혀 있고, 기존 world.json 의 오픈마켓 매물·최근 체결가·
// 판매 완료 기록을 이 배율로 **한 번만** 끌어올린다(world.itemPriceTier 가 적용 표시를 저장).
// 재료 기준가는 건드리지 않으므로 거래소 시세·호가·앵커·재고는 그대로 이어진다.
const ITEM_PRICE_MUL = 10;
const ITEM_PRICE_TIER = 1;
// 오픈마켓 등록 상한 — T8 절대의 근원(기본가 640억 × 희귀도 100)도 적정가 그대로 올릴 수 있게.
const MAX_LIST_PRICE = 100000000000000; // 100조 G

// 유동성 풀 재고 목표 — 티어별로 세계 총량의 이만큼을 항상 풀에 채워 둔다.
// "돈만 있으면 언제든 살 수 있게" — 매도 호가가 비는 순간이 없도록.
const POOL_STOCK_RATIO = { 1: 0.004, 2: 0.005, 3: 0.006, 4: 0.010, 5: 0.015, 6: 0.060, 7: 0.080, 8: 0.100 };
const POOL_RESERVE_RATIO = 0.03;     // 세계 잔여 재고에서 풀로 옮기지 않고 남겨 두는 비율
// AURELIA 1.11 — AI 제작량을 4배로 늘리면서 T6~T8 희귀 재료가 마르지 않게 재생을 티어별로 키웠다.
const POOL_REGEN_RATIO = { 6: 0.16, 7: 0.10, 8: 0.06 };
const POOL_REGEN_EVERY = 60;         // 초 — 세계 재생 주기
const POOL_REGEN_FLOOR = 0.05;       // 세계 잔여분이 총량의 5% 아래로 떨어질 때만 재생

// AI의 T6·T7·T8 매수 속도 제한 — 세계 전체가 1분에 살 수 있는 수량(종목별).
// 480명 AI가 한꺼번에 싹쓸이해 세계 재고가 몇 분 만에 0이 되는 것을 막는다(사람은 제한 없음).
// 1.11 — AI 유물 제작량 4배에 맞춰 상위 재료를 모으는 속도도 함께 올렸다.
const AI_T6_BUY_PER_MIN = 1200;
const AI_T7_BUY_PER_MIN = 500;
const AI_T8_BUY_PER_MIN = 200;
const HISTORY_EVERY = 5;           // 초 단위 시세 샘플링 주기 (차트)
const HISTORY_POINTS = 72;         // 보관·전송하는 시세 포인트 수 (5초 × 72 = 6분)

const AI_ITEM_CAP = 60;
const AI_ORDER_CAP = 26;
const AI_LISTING_CAP = 22;
const AI_CRAFT_COST_CAP = 0.75; // 보유 골드 대비 제작 허용치

// ── 장신구 성능 지표 ──────────────────────────────────────
// 강화 성능은 AURELIA 1.1 이전(커밋 5e0e323) 공식을 그대로 복구한다 —
//   강화 +1당 초당 골드 +2.2 · 황금 수급 +0.05 · 명성 +12 · 명성 패시브 +9.
// 그 위에 강화 1단계마다 0.6%씩 보너스를 더 얹어 예전보다 조금씩 더 좋아지게 한다.
// (1.1에서 이 상승폭을 '기본 성능의 6%' 배수로 바꿔 +10강 성능이 예전의 0.58배까지 떨어졌던 것을 되돌림)
const ENH_INCOME = 2.2;           // 강화 +1당 초당 골드 (1.1 이전과 동일)
const ENH_INCOME_PASSIVE = 0.05;  // '황금 수급' 패시브의 강화 가산 (1.1 이전과 동일)
const ENH_REP = 12;               // 강화 +1당 명성 (1.1 이전과 동일)
const ENH_REP_PASSIVE = 9;        // '명성' 패시브의 강화 가산 (1.1 이전과 동일)
const ENH_BONUS = 0.006;          // 강화 +1당 추가 성능 보너스 (+0.6%씩, 예전보다 조금 더)
const ENH_BONUS_CAP = 25;         // 보너스가 붙는 강화 단계 상한 (최대 +15%에서 유지)
const ENH_FEE = 0.002;            // 수수료 감소 — 강화 +1당 +0.2%p (1.1 이전과 동일)
const ENH_STEP = 0.06;            // 수수료 감소 — 강화 +1당 기본 성능의 6% (1.1에서도 예전보다 높았다)
const ENH_VALUE_STEP = 0.14;      // 시세(가치)에 반영되는 강화 배율 (1.1 이전 0.135)
// 강화 비용은 '모든 유물 공통' — 아이템 기본가·등급과 무관하게 강화 단계에만 따른다 (AURELIA 1.8).
const ENHANCE_GOLD_BASE = 4000;   // +0 → +1 강화 골드
const ENHANCE_GOLD_POW = 1.6;     // 단계가 오를수록 비싸지는 지수
// ── AI 성향별 초당 수익 배율 (AURELIA 1.10) ──────────────────
// 1.9(18~60배)에서 다시 크게 올렸다 — 모든 AI가 돈 부족 없이 활발히 움직이고,
// 부자형은 절대 유물·+25강·품질 100% 경쟁을 할 수 있어야 한다.
const AI_INCOME_MUL = {
  normal: 210, greedy: 240, desperate: 150, collector: 450, artisan: 420, rich: 780,
};
// 성향별 보유 장신구 한도 — 부자형·수집형은 많이 모은다
const AI_ITEM_CAP_BY_DISPO = { normal: 70, greedy: 70, desperate: 56, collector: 110, artisan: 90, rich: 140 };
const AI_TARGET_COUNT = 480;      // 세계를 굴리는 AI 수 (N·G·D 각 70 · 수집형 70 · 전문 제작형 130 · 부자형 70)
const AI_TICK_PER_SEC = 100;      // 1초에 활동하는 AI 수 상한 (라운드로빈) — 한 번에 하는 일을 늘려 체감 속도를 올렸다
// 부자형이 기존 세계(5,000만 설정 시절)에 감액 없이 들어와 있던 경우, 새 하한까지 한 번만 채워 준다.
const RICH_TOPUP_TIER = 4;        // player.richTier 가 이 값이면 이미 증액 완료 (1.11에서 4로)
// 틱(1초) 안에서 AI 활동에 쓸 시간 예산(ms). 실측 비용이 이 값을 넘으면 다음 틱부터
// 라운드로빈 인원을 자동으로 줄여 1초 틱이 50ms를 넘지 않게 한다(engine/world.js advance).
const AI_TICK_BUDGET_MS = 110;   // 1.11 — 제작량 4배(배치 제작)로 AI 한 번 일이 무거워져 예산을 올렸다(1초 틱의 1/10 이하)
const AI_MIN_TICK_PER_SEC = 70;   // 자동 감속 시에도 보장하는 초당 AI 행동 수
const AI_NEWCOMER_GOLD = 0.5;     // 기존 세계에 새로 합류하는 AI의 시작 골드 배율(시장 충격 완화)
const MM_ORDER_PER_SYMBOL = 24;   // 유동성 풀이 종목당 유지하는 최대 미체결 주문 수

// 종합 성능 점수(Power Score) 가중치
const POWER_WEIGHT = { income: 40, reputation: 1.2, fee: 110 };

// ── '수익 증폭'(harvest) 패시브 — AURELIA 1.8 ──────────────
// 설명대로 '모든 골드 수익'에 적용된다. 장신구 1개당 품질에 따라 +8%~+16%,
// 여러 개 끼면 합연산하되 합산 상한(HARVEST_CAP)을 둬서 3슬롯을 다 채워도 무너지지 않게 한다.
// 길드 배율이 적용된 전체 수익에 곱해진다(engine/world.js incomeOf).
const HARVEST_RATE_BASE = 0.08;      // 품질 0% 기준 +8%
const HARVEST_RATE_QUALITY = 0.0008; // 품질 1%당 +0.08%p → 품질 100%에서 +16%
const HARVEST_CAP = 0.60;            // 여러 개 합산 상한 +60%

module.exports = {
  TICK_MS, START_GOLD, BASE_SALARY, HOLD_RATIO, EXCHANGE_FEE, MARKET_FEE,
  BASE_SLOTS, DIVIDEND_EVERY, BLOCK_REFRESH_EVERY,
  MATERIALS, MATERIAL_KEYS, ITEM_TYPES, ITEM_TYPE_KEYS, PASSIVES, PASSIVE_KEYS,
  GRADES, GUILDS, DISPOSITIONS, AI_ROSTER, AI_START_GOLD,
  AI_ITEM_CAP, AI_ORDER_CAP, AI_LISTING_CAP, AI_CRAFT_COST_CAP,
  ENHANCE_GOLD_BASE, ENHANCE_GOLD_POW,
  ENH_INCOME, ENH_INCOME_PASSIVE, ENH_REP, ENH_REP_PASSIVE, ENH_BONUS, ENH_BONUS_CAP, ENH_FEE, ENH_STEP, ENH_VALUE_STEP,
  AI_INCOME_MUL, AI_ITEM_CAP_BY_DISPO, AI_FUND_TIER, AI_FUND_MIN,
  AI_TARGET_COUNT, AI_TICK_PER_SEC, AI_TICK_BUDGET_MS, AI_MIN_TICK_PER_SEC, AI_NEWCOMER_GOLD, MM_ORDER_PER_SYMBOL, POWER_WEIGHT,
  HARVEST_RATE_BASE, HARVEST_RATE_QUALITY, HARVEST_CAP,
  MM_LADDER_LEVELS, MM_LEVEL_MULT, MM_EDGE, MM_REFRESH_EVERY, MM_SEED_GOLD, MM_GOLD_FLOOR, MM_GOLD_TARGET, MM_FUND_TIER, MM_BACKSTOP_MAX_G, MM_BACKSTOP_SLIP, RICH_TOPUP_TIER, PRUNE_EVERY, MM_KEEP_BAND,
  PRICE_BAND, ANCHOR_MIN, ANCHOR_MAX, ANCHOR_UP_FOLLOW, ANCHOR_DOWN_FOLLOW, ANCHOR_BASE_HALF, ORDER_KEEP_BAND, PRICE_ENGINE_TIER, MATERIAL_TOTAL_TIER,
  MATERIAL_PRICE_TIER, MATERIAL_PRICE_BUMP, MATERIAL_EXPAND_TIER, MATERIAL_EXPAND_MUL, MATERIAL_SUPPLY_FLOOR,
  ITEM_PRICE_MUL, ITEM_PRICE_TIER, MAX_LIST_PRICE,
  POOL_STOCK_RATIO, POOL_RESERVE_RATIO, POOL_REGEN_RATIO, POOL_REGEN_EVERY, POOL_REGEN_FLOOR, AI_T6_BUY_PER_MIN, AI_T7_BUY_PER_MIN, AI_T8_BUY_PER_MIN,
  BOOK_LEVEL_NOTIONAL, BOOK_MIN_QTY, BOOK_MAX_QTY, BOOK_ASK_LEVELS, BOOK_BID_LEVELS, MISSING_SLIP_MAX,
  HISTORY_EVERY, HISTORY_POINTS,
};
