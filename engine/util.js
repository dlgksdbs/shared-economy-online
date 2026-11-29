'use strict';

const { GRADES, ITEM_TYPES, PASSIVES, MATERIALS } = require('./config');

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

// 완제품의 초당 패시브 수입 (착용 시 100%, 보유 시 HOLD_RATIO)
function itemIncome(item) {
  const t = ITEM_TYPES[item.type];
  if (!t) return 0;
  const base = (item.quality / 100) * 12.5 + item.enh * 2.2;
  let mul = 1;
  if (item.passive && item.passive.key === 'income') mul += 0.9 + item.quality / 90 + item.enh * 0.05;
  if (item.passive && item.passive.key === 'harvest') mul += 0.10 + item.quality / 700;
  return round(base * mul * (t.rarity || 1), 2);
}

function itemReputation(item) {
  const t = ITEM_TYPES[item.type] || { rarity: 1 };
  let rep = (item.quality * 0.6 + item.enh * 12) * (t.rarity || 1);
  if (item.passive && item.passive.key === 'reputation') {
    rep += item.quality * 0.35 + item.enh * 9;
  }
  return Math.round(rep);
}

function itemFeeReduction(item) {
  if (!item.passive || item.passive.key !== 'trade') return 0;
  return clamp(0.03 + item.quality * 0.0009 + item.enh * 0.002, 0, 0.55);
}

function passiveLabel(item) {
  if (!item.passive) return '—';
  const p = item.passive;
  const def = PASSIVES[p.key] || { name: p.key, unit: '' };
  switch (p.key) {
    case 'income': return `${def.name} +${itemIncome(item).toFixed(2)}/s`;
    case 'trade': return `${def.name} ${(itemFeeReduction(item) * 100).toFixed(1)}%`;
    case 'reputation': return `${def.name} +${Math.round(itemReputation(item))}`;
    case 'harvest': return `${def.name} +${(10 + item.quality / 7).toFixed(0)}%`;
    default: return def.name;
  }
}

// 기본 가치: 종류·품질·강화·패시브·희귀도
function baseItemValue(item) {
  const t = ITEM_TYPES[item.type];
  if (!t) return 0;
  const q = 0.55 + item.quality / 100;
  const e = 1 + item.enh * 0.135;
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

function materialName(key) {
  return (MATERIALS[key] && MATERIALS[key].name) || key;
}

function fmtGold(n) {
  const v = Math.round(n || 0);
  if (Math.abs(v) >= 1e8) return (v / 1e8).toFixed(2) + '억';
  if (Math.abs(v) >= 1e4) return (v / 1e4).toFixed(1) + '만';
  return String(v);
}

module.exports = {
  mulberry32, uid, clamp, round, randInt, pick, median, mean,
  gradeOf, qualityLabel, itemIncome, itemReputation, itemFeeReduction,
  passiveLabel, baseItemValue, itemValue, materialName, fmtGold,
};
