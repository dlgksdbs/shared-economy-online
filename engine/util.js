'use strict';

const {
  GRADES, ITEM_TYPES, PASSIVES, MATERIALS,
  ENH_INCOME, ENH_INCOME_PASSIVE, ENH_REP, ENH_REP_PASSIVE, ENH_BONUS, ENH_BONUS_CAP, ENH_FEE, ENH_STEP, ENH_VALUE_STEP,
  POWER_WEIGHT, BASE_SALARY, HARVEST_RATE_BASE, HARVEST_RATE_QUALITY, HARVEST_CAP,
  ENHANCE_GOLD_BASE, ENHANCE_GOLD_POW,
} = require('./config');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let counter = 0;
function uid(prefix = 'id') {
  counter = (counter + 1) % 1e9;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round = (v, p = 0) => {
  const f = Math.pow(10, p);
  return Math.round(v * f) / f;
};
const randInt = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const median = (arr) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (arr) => (arr.length ? arr.reduce((x, y) => x + y, 0) / arr.length : 0);

function gradeOf(quality) {
  return GRADES.find((g) => quality >= g.min) || GRADES[GRADES.length - 1];
}

function qualityLabel(quality) {
  const g = gradeOf(quality);
  return `${g.name} ${quality}%`;
}

// 강화 추가 보너스 — 강화 1단계마다 +0.6%씩(최대 +25강 = +15%). 예전 공식에 얹혀서 강화할수록 조금씩 더 강해진다.
function enhBonus(enh) {
  const e = Math.max(0, Number(enh) || 0);
  return 1 + ENH_BONUS * Math.min(e, ENH_BONUS_CAP);
}

// 수수료 감소용 강화 배율 — 기본 성능의 6%씩 (1.1에서도 예전보다 높았다)
function enhFeeMul(enh) {
  const e = Math.max(0, Number(enh) || 0);
  return 1 + ENH_STEP * e;
}

// '수익 증폭'(harvest) — 장신구 1개가 플레이어 전체 수익에 더하는 비율(+8%~+16%).
// 실제 적용은 world.incomeOf 가 장착분을 모두 더해(상한 HARVEST_CAP) 길드 배율 뒤에 곱한다.
function harvestRate(item) {
  if (!item || !item.passive || item.passive.key !== 'harvest') return 0;
  const q = Math.max(0, Math.min(100, Number(item.quality) || 0));
  return round(Math.min(HARVEST_CAP, HARVEST_RATE_BASE + q * HARVEST_RATE_QUALITY), 4);
}

// 완제품의 초당 패시브 수입 (장착했을 때만 반영 — 미착용 보유분 수익은 AURELIA 1.3에서 폐지)
// 기본치는 품질 비례, 강화는 1.1 이전처럼 +1당 +2.2 (황금 수급은 +0.05 추가) + 단계 보너스.
function itemIncome(item) {
  const t = ITEM_TYPES[item.type];
  if (!t) return 0;
  const e = Math.max(0, Number(item.enh) || 0);
  const base = (item.quality / 100) * 12.5 + e * ENH_INCOME;
  let mul = 1;
  if (item.passive && item.passive.key === 'income') mul += 0.9 + item.quality / 90 + e * ENH_INCOME_PASSIVE;
  return round(base * mul * enhBonus(e) * (t.rarity || 1), 2);
}

function itemReputation(item) {
  const t = ITEM_TYPES[item.type] || { rarity: 1 };
  const e = Math.max(0, Number(item.enh) || 0);
  let rep = item.quality * 0.9 + e * ENH_REP;
  if (item.passive && item.passive.key === 'reputation') {
    rep += item.quality * 0.52 + e * ENH_REP_PASSIVE;
  }
  return Math.round(rep * (t.rarity || 1) * enhBonus(e));
}

// 수수료 감소 — 1.1 이전의 +0.2%p/강 위에 기본 성능 6%씩 배수를 얹어 예전보다도 지금보다도 낮지 않다.
function itemFeeReduction(item) {
  if (!item.passive || item.passive.key !== 'trade') return 0;
  const e = Math.max(0, Number(item.enh) || 0);
  return clamp((0.03 + item.quality * 0.0009) * enhFeeMul(e) + ENH_FEE * e, 0, 0.55);
}

// 종합 성능 점수 — 카드마다 비교할 수 있는 하나의 숫자
// contextIncome: 이 장신구를 끼는 플레이어의 (수익 증폭 전) 초당 수익.
// '수익 증폭'은 전체 수익에 곱해지는 패시브라, 그 플레이어의 수익이 클수록 가치도 커진다.
function itemPower(item, contextIncome = BASE_SALARY) {
  if (!item) return 0;
  const inc = itemIncome(item);
  const rep = itemReputation(item);
  const fee = itemFeeReduction(item) * 100;
  const harvest = harvestRate(item) * Math.max(0, contextIncome) * POWER_WEIGHT.income;
  return Math.round(inc * POWER_WEIGHT.income + rep * POWER_WEIGHT.reputation + fee * POWER_WEIGHT.fee + harvest);
}

function passiveLabel(item) {
  if (!item.passive) return '—';
  const p = item.passive;
  const def = PASSIVES[p.key] || { name: p.key, unit: '' };
  switch (p.key) {
    case 'income': return `${def.name} +${itemIncome(item).toFixed(2)}/s`;
    case 'trade': return `${def.name} ${(itemFeeReduction(item) * 100).toFixed(1)}%`;
    case 'reputation': return `${def.name} +${Math.round(itemReputation(item))}`;
    case 'harvest': return `${def.name} +${Math.round(harvestRate(item) * 100)}% (전체 수익)`;
    default: return def.name;
  }
}

// 기본 가치: 종류·품질·강화·패시브·희귀도
function baseItemValue(item) {
  const t = ITEM_TYPES[item.type];
  if (!t) return 0;
  const q = 0.55 + item.quality / 100;
  const e = 1 + Math.max(0, Number(item.enh) || 0) * ENH_VALUE_STEP;
  let passive = 1;
  if (item.passive) {
    if (item.passive.key === 'income') passive = 1.10;
    else if (item.passive.key === 'trade') passive = 1.07;
    else if (item.passive.key === 'reputation') passive = 1.06;
    else if (item.passive.key === 'harvest') passive = 1.12;
  }
  return t.base * (t.rarity || 1) * q * e * passive;
}

function itemValue(item, world) {
  let v = baseItemValue(item);
  if (world) {
    if (world.demandIndex) v *= world.demandIndex[item.type] || 1;
    const recent = world.recentSalePrice ? world.recentSalePrice(item.type, item.quality, item.enh) : null;
    if (recent) v = v * 0.72 + recent * 0.28;
  }
  return Math.round(v);
}

// 강화 비용 — 모든 유물 공통. 아이템 종류·기본가와 무관하게 '강화 단계'에만 따른다.
function enhanceCost(enh) {
  const e = Math.max(0, Math.floor(Number(enh) || 0));
  return {
    gold: Math.max(40, Math.round(ENHANCE_GOLD_BASE * Math.pow(e + 1, ENHANCE_GOLD_POW))),
    stones: 1 + Math.floor(e / 5),
  };
}

function materialName(key) {
  return (MATERIALS[key] && MATERIALS[key].name) || key;
}

function fmtGold(n) {
  const v = Math.round(n || 0);
  if (Math.abs(v) >= 1e16) return (v / 1e16).toFixed(2) + '경';
  if (Math.abs(v) >= 1e12) return (v / 1e12).toFixed(2) + '조';
  if (Math.abs(v) >= 1e8) return (v / 1e8).toFixed(2) + '억';
  if (Math.abs(v) >= 1e4) return (v / 1e4).toFixed(1) + '만';
  return String(v);
}

// 받침 있는 숫자 읽기 — 영·일·삼·육·칠·팔
const BATCHIM_DIGITS = new Set(['0', '1', '3', '6', '7', '8']);

// 조사 앞말이 받침으로 끝나는지 — 로그가 '을(를)' 같은 기계식 표기 없이 읽히도록.
function hasBatchim(word) {
  const s = String(word == null ? '' : word).trim();
  if (!s) return false;
  const ch = s.slice(-1);
  const code = ch.charCodeAt(0);
  if (code >= 0xAC00 && code <= 0xD7A3) return (code - 0xAC00) % 28 !== 0;
  if (ch >= '0' && ch <= '9') return BATCHIM_DIGITS.has(ch);
  return false;
}

function withEul(word) { return `${word}${hasBatchim(word) ? '을' : '를'}`; }
function withIga(word) { return `${word}${hasBatchim(word) ? '이' : '가'}`; }

module.exports = {
  mulberry32, uid, clamp, round, randInt, pick, median, mean,
  gradeOf, qualityLabel, itemIncome, itemReputation, itemFeeReduction, itemPower, harvestRate,
  passiveLabel, baseItemValue, itemValue, materialName, fmtGold, enhanceCost,
  hasBatchim, withEul, withIga,
};
