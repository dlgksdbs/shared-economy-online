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

const MATERIALS = {
  iron_ore:       { name: '철광석',      icon: '⛏️', base: 120,  total: 27000000, tier: 1 },
  mana_stone:     { name: '마력석',      icon: '🔮', base: 480,  total: 12600000, tier: 2 },
  enhance_stone:  { name: '강화석',      icon: '💠', base: 850,  total: 9000000,  tier: 2 },
  starlight_dust: { name: '별빛 가루',   icon: '✨', base: 1650, total: 5400000,  tier: 3 },
  quality_ticket: { name: '품질 상향권', icon: '🎫', base: 9000, total: 1350000, tier: 3 },
  dragon_scale:   { name: '용비늘 파편', icon: '🐉', base: 6200, total: 1800000, tier: 4 },
};

const MATERIAL_KEYS = Object.keys(MATERIALS);

const ITEM_TYPES = {
  ring:     { name: '반지',  icon: '💍', base: 18000,  rarity: 1.0,  recipe: { iron_ore: 40, mana_stone: 8 } },
  necklace: { name: '목걸이', icon: '📿', base: 42000,  rarity: 1.12, recipe: { iron_ore: 55, mana_stone: 18, starlight_dust: 4 } },
  bracelet: { name: '팔찌',  icon: '🧿', base: 70000,  rarity: 1.24, recipe: { mana_stone: 30, starlight_dust: 8, enhance_stone: 6 } },
  crown:    { name: '왕관',  icon: '👑', base: 160000, rarity: 1.47, recipe: { starlight_dust: 20, dragon_scale: 5, quality_ticket: 1 } },
  relic:    { name: '유물',  icon: '🏺', base: 320000, rarity: 1.78, recipe: { dragon_scale: 14, starlight_dust: 26, quality_ticket: 2 } },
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
];

// AI 초기 자금 (성향별)
const AI_START_GOLD = {
  normal: [2600000, 6200000],
  greedy: [4200000, 9000000],
  desperate: [400000, 950000],
  collector: [6000000, 14000000],
  artisan: [2800000, 7000000],
};

const AI_ITEM_CAP = 42;
const AI_ORDER_CAP = 6;
const AI_LISTING_CAP = 7;
const AI_CRAFT_COST_CAP = 0.55; // 보유 골드 대비 제작 허용치

module.exports = {
  TICK_MS, START_GOLD, BASE_SALARY, HOLD_RATIO, EXCHANGE_FEE, MARKET_FEE,
  BASE_SLOTS, DIVIDEND_EVERY, BLOCK_REFRESH_EVERY,
  MATERIALS, MATERIAL_KEYS, ITEM_TYPES, ITEM_TYPE_KEYS, PASSIVES, PASSIVE_KEYS,
  GRADES, GUILDS, DISPOSITIONS, AI_ROSTER, AI_START_GOLD,
  AI_ITEM_CAP, AI_ORDER_CAP, AI_LISTING_CAP, AI_CRAFT_COST_CAP,
};
