'use strict';
// ─────────────────────────────────────────────────────────────────────────────
// 문명 시뮬레이션 정의 — 시대·건물·직업·이름·지형
// ─────────────────────────────────────────────────────────────────────────────

const VERSION = 'civ-1.0.0';

const AGE_DEFS = [
  { key: 'stone', name: '원시 정착기', roman: 'I', dev: 0 },
  { key: 'farm', name: '농경 마을', roman: 'II', dev: 110 },
  { key: 'craft', name: '수공업 촌락', roman: 'III', dev: 280 },
  { key: 'trade', name: '상업 도시', roman: 'IV', dev: 520 },
  { key: 'golden', name: '황금기', roman: 'V', dev: 820 },
];

// cost: 마을 공용 창고에서 소모. time: 건설에 필요한 작업 시간(게임 분).
const BUILDING_DEFS = {
  campfire: { name: '모닥불', cost: {}, age: 0, radius: 1.1, housing: 0, jobs: {}, time: 0, dev: 0 },
  hut: { name: '움막', cost: { wood: 12, stone: 2 }, age: 0, radius: 2.0, housing: 3, jobs: {}, time: 150, dev: 4 },
  farm: { name: '농장', cost: { wood: 18, stone: 4 }, age: 0, radius: 5.0, housing: 0, jobs: { farmer: 2 }, time: 240, dev: 8, field: true },
  house: { name: '목조 주택', cost: { wood: 34, stone: 10 }, age: 1, radius: 2.5, housing: 4, jobs: {}, time: 260, dev: 7 },
  storehouse: { name: '창고', cost: { wood: 30, stone: 12 }, age: 1, radius: 2.6, housing: 0, jobs: {}, time: 220, dev: 9 },
  well: { name: '우물', cost: { wood: 8, stone: 26 }, age: 1, radius: 1.7, housing: 0, jobs: {}, time: 200, dev: 6 },
  smithy: { name: '대장간', cost: { wood: 40, stone: 35, ore: 15 }, age: 2, radius: 2.8, housing: 0, jobs: { artisan: 2 }, time: 320, dev: 14 },
  watchtower: { name: '망루', cost: { wood: 30, stone: 45 }, age: 2, radius: 1.9, housing: 0, jobs: { guard: 1 }, time: 280, dev: 12 },
  inn: { name: '여관', cost: { wood: 70, stone: 35 }, age: 2, radius: 3.4, housing: 3, jobs: { innkeeper: 1 }, time: 360, dev: 16 },
  market: { name: '시장', cost: { wood: 55, stone: 30, goods: 5 }, age: 3, radius: 3.4, housing: 0, jobs: { merchant: 2 }, time: 340, dev: 18 },
  shrine: { name: '신전', cost: { wood: 25, stone: 35 }, age: 2, radius: 2.2, housing: 0, jobs: {}, time: 300, dev: 12 },
  library: { name: '도서관', cost: { wood: 80, stone: 70 }, age: 3, radius: 3.2, housing: 0, jobs: { scholar: 2 }, time: 400, dev: 22 },
  townhall: { name: '시청', cost: { wood: 110, stone: 95, gold: 40 }, age: 3, radius: 3.8, housing: 0, jobs: {}, time: 460, dev: 28 },
  monument: { name: '기념비', cost: { stone: 150, ore: 40, gold: 120 }, age: 4, radius: 2.4, housing: 0, jobs: {}, time: 520, dev: 40 },
};

const AGE_UNLOCK = {
  stone: ['hut', 'farm'],
  farm: ['house', 'storehouse', 'well'],
  craft: ['smithy', 'watchtower', 'inn', 'shrine'],
  trade: ['market', 'library', 'townhall'],
  golden: ['monument'],
};

const JOB_DEFS = {
  child: { label: '아이', track: null },
  gatherer: { label: '채집가', track: 'gather' },
  woodcutter: { label: '나무꾼', track: 'gather' },
  miner: { label: '광부', track: 'gather' },
  farmer: { label: '농부', track: 'farm' },
  builder: { label: '건설공', track: 'build' },
  artisan: { label: '장인', track: 'craft' },
  merchant: { label: '상인', track: 'trade' },
  scholar: { label: '학자', track: 'learn' },
  guard: { label: '경비', track: 'combat' },
  explorer: { label: '탐험가', track: 'learn' },
  innkeeper: { label: '여관지기', track: 'trade' },
  elder: { label: '원로', track: null },
};

const PROMOTIONS = {
  gatherer: ['채집가', '숙련 채집가', '장인'],
  woodcutter: ['나무꾼', '숙련 벌목꾼', '벌목 대장'],
  miner: ['광부', '숙련 광부', '광산 대장'],
  farmer: ['농부', '농사꾼', '농장주'],
  builder: ['건설공', '목수', '건축가'],
  artisan: ['장인', '대장장이', '명장'],
  merchant: ['상인', '교역상', '대상인'],
  scholar: ['학자', '연구원', '현자'],
  guard: ['경비', '경비병', '경비대장'],
  explorer: ['탐험가', '숙련 탐험가', '위대한 탐험가'],
  innkeeper: ['여관지기', '여관 주인', '여관 주인'],
  elder: ['원로', '원로', '원로'],
  child: ['아이', '아이', '아이'],
};

const SURNAMES = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신', '권', '황', '안', '송', '전', '홍', '유', '고', '문', '손', '배', '백', '허', '심', '남', '노'];
const GIVEN_M = ['민준', '서준', '도윤', '예준', '시우', '하준', '지호', '준우', '준서', '도현', '건우', '현우', '우진', '선우', '서진', '연우', '유준', '정우', '승우', '승현', '시윤', '준혁', '은우', '지환', '승민', '지훈', '태윤', '민재', '재윤', '정민', '동현', '영수', '상철', '성호'];
const GIVEN_F = ['서연', '서윤', '지우', '하윤', '민서', '하은', '윤서', '채원', '지유', '지민', '수아', '예은', '다은', '예린', '소율', '시은', '유나', '예진', '나은', '가은', '서아', '아린', '하린', '지아', '은서', '수빈', '채은', '윤아', '다인', '연서', '미숙', '정순', '영희', '명자'];

const SKIN = ['#f2c9a8', '#e8bb95', '#dcab84', '#f6d3b4', '#e3b18c'];
const HAIR = ['#2b2320', '#3b2b22', '#241c18', '#4a3527', '#1d1815', '#5a4633'];
const SHIRT = ['#7a4f3a', '#496b6a', '#6d5a8c', '#8c6244', '#57708a', '#8a5f5f', '#6e7a4a', '#7d6a52', '#5c6e85', '#8a6f8c', '#4f6b56', '#96694f'];
const PANTS = ['#3a3a42', '#4a4038', '#2f3a45', '#454036', '#3d3230'];

const PERSONALITIES = [
  { key: 'diligent', label: '근면한', desc: '일을 손에서 놓지 않는다' },
  { key: 'greedy', label: '탐욕스러운', desc: '돈과 재물을 밝힌다' },
  { key: 'social', label: '사교적인', desc: '사람들과 어울리기를 좋아한다' },
  { key: 'curious', label: '호기심 많은', desc: '모르는 것을 보면 견디지 못한다' },
  { key: 'brave', label: '용감한', desc: '위험 앞에서도 물러서지 않는다' },
  { key: 'calm', label: '차분한', desc: '무리하지 않고 자기 페이스로 산다' },
];

const GOALS = [
  '좋은 집을 짓고 가족을 이루고 싶다',
  '마을에서 가장 부자가 되고 싶다',
  '아무도 모르는 땅을 찾아내고 싶다',
  '마을을 이끄는 사람이 되고 싶다',
  '아이들을 가르치는 학자가 되고 싶다',
  '평범하게 오래오래 살고 싶다',
  '손에 익은 솜씨로 장인이 되고 싶다',
  '전쟁이 나도 마을을 지키고 싶다',
];

const SEASONS = ['봄', '여름', '가을', '겨울'];

module.exports = {
  VERSION, AGE_DEFS, BUILDING_DEFS, AGE_UNLOCK, JOB_DEFS, PROMOTIONS,
  SURNAMES, GIVEN_M, GIVEN_F, SKIN, HAIR, SHIRT, PANTS, PERSONALITIES, GOALS, SEASONS,
};
