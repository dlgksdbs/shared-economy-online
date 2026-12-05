'use strict';
// ─────────────────────────────────────────────────────────────────────────────
// 경량 신경망 뇌 — 감각과 성격이 행동을 고른다.
//    입력 7 → 은닉 6 → 출력 7 (채집·건설·거래·훔치기·탐험·대화·휴식)
//    성격과 경험이 가중치를 조금씩 바꿔, 같은 마을에서도 판단이 달라진다.
//    (화면에는 드러내지 않는다 — 관찰자는 결과만 본다.)
// ─────────────────────────────────────────────────────────────────────────────
const N_IN = 7;
const N_HID = 6;
const N_OUT = 7;
const OUTPUTS = ['gather', 'build', 'trade', 'steal', 'explore', 'chat', 'rest'];

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

class Brain {
  constructor(rand, pers = {}) {
    const r = (a, b) => a + rand() * (b - a);
    // 입력 가중치 — 성격이 초기 연결을 조금씩 비튼다
    this.w1 = [];
    for (let i = 0; i < N_HID; i++) {
      const row = [];
      for (let j = 0; j < N_IN; j++) row.push(r(-0.7, 0.7));
      this.w1.push(row);
    }
    this.b1 = new Array(N_HID).fill(0).map(() => r(-0.25, 0.25));

    // 출력 편향 — 타고난 성향
    const bias = {
      gather: 0.15 + (pers.dil || 0.5) * 0.5,
      build: -0.3 + (pers.dil || 0.5) * 0.8,
      trade: -0.2 + (pers.greed || 0.5) * 0.5 + (pers.soc || 0.5) * 0.25,
      steal: -1.1 + (pers.greed || 0.5) * 1.5,
      explore: -0.5 + (pers.cur || 0.5) * 1.5,
      chat: -0.4 + (pers.soc || 0.5) * 1.3,
      rest: 0.1 + (1 - (pers.dil || 0.5)) * 0.5,
    };
    this.w2 = [];
    this.b2 = [];
    for (let k = 0; k < N_OUT; k++) {
      const row = [];
      for (let i = 0; i < N_HID; i++) row.push(r(-0.55, 0.55));
      this.w2.push(row);
      this.b2.push(bias[OUTPUTS[k]] + r(-0.12, 0.12));
    }
    this.uses = new Array(N_OUT).fill(0);
  }

  think(inputs, mask = null) {
    const h = new Array(N_HID);
    for (let i = 0; i < N_HID; i++) {
      let s = this.b1[i];
      for (let j = 0; j < N_IN; j++) s += this.w1[i][j] * (inputs[j] || 0);
      h[i] = Math.tanh(s);
    }
    const out = new Array(N_OUT);
    let max = -Infinity;
    for (let k = 0; k < N_OUT; k++) {
      let s = this.b2[k];
      for (let i = 0; i < N_HID; i++) s += this.w2[k][i] * h[i];
      out[k] = s;
      if (s > max) max = s;
    }
    let best = 0, bestScore = -Infinity;
    for (let k = 0; k < N_OUT; k++) {
      const allowed = mask ? (mask[OUTPUTS[k]] ?? 1) : 1;
      const e = Math.exp(out[k] - max);
      const score = allowed > 0 ? e * (0.35 + allowed * 0.65) : 0;
      if (score > bestScore) { bestScore = score; best = k; }
    }
    return { action: OUTPUTS[best], index: best, hidden: h, logits: out };
  }

  // 경험 학습 — 결과가 좋았으면 그 판단의 연결을 조금 강화한다.
  learn(index, hidden, reward) {
    const lr = 0.012 * clamp(reward, -1, 1);
    if (!lr) return;
    for (let i = 0; i < N_HID; i++) {
      this.w2[index][i] = clamp(this.w2[index][i] + lr * hidden[i], -1.6, 1.6);
      for (let k = 0; k < N_OUT; k++) {
        if (k === index) continue;
        this.w2[k][i] = clamp(this.w2[k][i] - lr * 0.12 * hidden[i], -1.6, 1.6);
      }
    }
    this.b2[index] = clamp(this.b2[index] + lr * 0.35, -2, 2);
    this.uses[index] += 1;
  }

  serialize() {
    const r2 = (x) => Math.round(x * 1000) / 1000;
    return {
      w1: this.w1.map((row) => row.map(r2)),
      b1: this.b1.map(r2),
      w2: this.w2.map((row) => row.map(r2)),
      b2: this.b2.map(r2),
      uses: this.uses,
    };
  }

  static restore(data, rand, pers) {
    const b = new Brain(rand, pers);
    if (!data || !Array.isArray(data.w1)) return b;
    try {
      b.w1 = data.w1.map((row) => row.map(Number));
      b.b1 = data.b1.map(Number);
      b.w2 = data.w2.map((row) => row.map(Number));
      b.b2 = data.b2.map(Number);
      b.uses = (data.uses || b.uses).map(Number);
      if (b.w1.length !== N_HID || b.w1[0].length !== N_IN || b.w2.length !== N_OUT) return new Brain(rand, pers);
    } catch (e) {
      return new Brain(rand, pers);
    }
    return b;
  }
}

module.exports = { Brain, OUTPUTS, N_IN, N_HID, N_OUT };
