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

// 완제품 23종 — 입문용(반지·행운의 부적)부터 신화급(세계수의 씨앗), 그리고 32종 재료가
// 모두 들어가는 궁극 유물(아우렐리아 성유물)까지.
// 레시피는 위 32종 재료를 빠짐없이 고루 사용한다.
// 수량 원칙: 싼 저티어는 넉넉하게, 비싼 고티어는 조금씩 —
//   T1 ×2.5~3 / T2 ×2 / T3 ×1.4 / T4 ×1.15 / T5 ×1.0 수준.
const ITEM_TYPES = {
  ring:     { name: '반지',  icon: '💍', base: 18000,  rarity: 1.0,  recipe: { iron_ore: 100, mana_stone: 16 } },
  charm:    { name: '행운의 부적', icon: '🍀', base: 22000, rarity: 1.03, recipe: { coal: 80, copper_ore: 115, quartz: 20, iron_ore: 40 } },
  earring:  { name: '귀걸이', icon: '💫', base: 26000,  rarity: 1.05, recipe: { silver_ore: 55, mana_stone: 16, iron_ore: 80 } },
  amulet:   { name: '부적',  icon: '🪬', base: 30000,  rarity: 1.08, recipe: { silver_ore: 65, obsidian_shard: 9, mana_stone: 12 } },
  brooch:   { name: '브로치', icon: '🎀', base: 38000,  rarity: 1.16, recipe: { silver_ore: 75, mythril_ore: 12, enhance_stone: 10 } },
  necklace: { name: '목걸이', icon: '📿', base: 42000,  rarity: 1.12, recipe: { iron_ore: 140, mana_stone: 36, starlight_dust: 6 } },
  seal:     { name: '인장',  icon: '🔏', base: 52000,  rarity: 1.28, recipe: { mythril_ore: 16, obsidian_shard: 10, rune_stone: 2, topaz: 16 } },
  anklet:   { name: '발찌',  icon: '⛓️', base: 60000,  rarity: 1.22, recipe: { tin_ore: 100, silver_ore: 110, amber: 24, enhance_stone: 10 } },
  bracelet: { name: '팔찌',  icon: '🧿', base: 70000,  rarity: 1.24, recipe: { mana_stone: 60, starlight_dust: 12, enhance_stone: 12 } },
  goblet:   { name: '성배',  icon: '🏆', base: 95000,  rarity: 1.42, recipe: { mythril_ore: 28, moonstone: 9, starlight_dust: 9, rune_stone: 2, sapphire: 12 } },
  mask:     { name: '가면',  icon: '🎭', base: 112000, rarity: 1.35, recipe: { obsidian_shard: 36, cursed_coin: 12, ruby: 12, silver_ore: 40 } },
  compass:  { name: '별의 나침반', icon: '🧭', base: 140000, rarity: 1.55, recipe: { rune_stone: 12, moonstone: 12, spirit_essence: 4, enhance_stone: 14 } },
  crown:    { name: '왕관',  icon: '👑', base: 160000, rarity: 1.47, recipe: { starlight_dust: 28, dragon_scale: 6, quality_ticket: 2 } },
  hourglass:{ name: '시간의 모래시계', icon: '⏳', base: 185000, rarity: 1.5, recipe: { quartz: 50, frost_crystal: 20, cursed_coin: 14, blessing_scroll: 6, mana_stone: 20, vortex_shard: 4 } },
  rune_tablet: { name: '룬 석판', icon: '🗿', base: 210000, rarity: 1.68, recipe: { rune_stone: 20, spirit_essence: 7, obsidian_shard: 20, quality_ticket: 2 } },
  lantern:  { name: '영혼의 등불', icon: '🏮', base: 260000, rarity: 1.62, recipe: { ember_core: 14, frost_crystal: 17, spirit_essence: 7, void_essence: 2 } },
  relic:    { name: '유물',  icon: '🏺', base: 320000, rarity: 1.78, recipe: { dragon_scale: 16, starlight_dust: 38, quality_ticket: 3 } },
  undying_heart: { name: '불멸의 심장', icon: '❤‍🔥', base: 380000, rarity: 1.95, recipe: { phoenix_feather: 7, spirit_essence: 14, abyss_core: 3, dragon_scale: 3 } },
  obelisk:  { name: '심연의 오벨리스크', icon: '🗼', base: 460000, rarity: 1.85, recipe: { void_essence: 9, titan_bone: 7, abyss_core: 3, cursed_coin: 14 } },
  celestial_scepter: { name: '천공의 왕홀', icon: '🔱', base: 620000, rarity: 2.2, recipe: { abyss_core: 6, phoenix_feather: 9, rune_stone: 17, moonstone: 14 } },
  seraph_wings: { name: '천사의 날개', icon: '🕊️', base: 820000, rarity: 2.05, recipe: { phoenix_feather: 11, eternal_flame: 3, star_metal: 7, spirit_essence: 14 } },
  world_seed: { name: '세계수의 씨앗', icon: '🌱', base: 1150000, rarity: 2.4, recipe: { world_tree_seed: 3, eternal_flame: 5, star_metal: 9, titan_bone: 10 } },
  // 궁극 유물 — 기초 재료 32종이 티어별로 여러 개씩 들어가는 최상위 신화 장신구.
  // (싼 T1·T2는 수십 개씩, 비싼 T4·T5는 2~5개씩)
  aurelia_relic: {
    name: '아우렐리아 성유물', icon: '🌌', base: 2600000, rarity: 3.0,
    recipe: {
      coal: 120, copper_ore: 110, iron_ore: 130, tin_ore: 100, silver_ore: 120, quartz: 90,
      mana_stone: 60, amber: 45, sapphire: 40, ruby: 35, enhance_stone: 55, topaz: 30, mythril_ore: 40, obsidian_shard: 25,
      starlight_dust: 20, frost_crystal: 18, cursed_coin: 14, moonstone: 12, rune_stone: 10, vortex_shard: 9, ember_core: 8, blessing_scroll: 7, quality_ticket: 4,
      dragon_scale: 5, spirit_essence: 5, void_essence: 4, titan_bone: 3, star_metal: 3,
      phoenix_feather: 3, abyss_core: 2, eternal_flame: 2, world_tree_seed: 2,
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
const AI_TARGET_COUNT = 100;      // 세계를 굴리는 AI 수 (성향 5종 × 20명)
const AI_TICK_PER_SEC = 16;       // 1초에 활동하는 AI 수 상한 (라운드로빈)

// 종합 성능 점수(Power Score) 가중치
const POWER_WEIGHT = { income: 40, reputation: 1.2, fee: 110 };

module.exports = {
  TICK_MS, START_GOLD, BASE_SALARY, HOLD_RATIO, EXCHANGE_FEE, MARKET_FEE,
  BASE_SLOTS, DIVIDEND_EVERY, BLOCK_REFRESH_EVERY,
  MATERIALS, MATERIAL_KEYS, ITEM_TYPES, ITEM_TYPE_KEYS, PASSIVES, PASSIVE_KEYS,
  GRADES, GUILDS, DISPOSITIONS, AI_ROSTER, AI_START_GOLD,
  AI_ITEM_CAP, AI_ORDER_CAP, AI_LISTING_CAP, AI_CRAFT_COST_CAP,
  ENH_INCOME, ENH_INCOME_PASSIVE, ENH_REP, ENH_REP_PASSIVE, ENH_BONUS, ENH_BONUS_CAP, ENH_FEE, ENH_STEP, ENH_VALUE_STEP,
  AI_TARGET_COUNT, AI_TICK_PER_SEC, POWER_WEIGHT,
  BOOK_LEVEL_NOTIONAL, BOOK_MIN_QTY, BOOK_MAX_QTY, BOOK_ASK_LEVELS, BOOK_BID_LEVELS,
  HISTORY_EVERY, HISTORY_POINTS,
};
