// 관찰자 HUD — 시대·시간·인구·배속, 주민 카드, 마을 연대기, 기술·건물.
const $ = (id) => document.getElementById(id);
const WEATHER = { clear: '☀ 맑음', cloudy: '☁ 흐림', rain: '🌧 비', snow: '❄ 눈' };
const KIND_ICON = {
  age: '✦', build: '🏗', birth: '🌱', death: '🕯', marriage: '💞', theft: '🗝', arrest: '⛓',
  discovery: '🗿', promotion: '⬆', plan: '📐', founding: '🔥', growth: '🌿', raid: '⚔',
};
const BUILD_DESC = {
  campfire: '개척자들이 처음 불을 피운 자리', hut: '짚과 나무로 엮은 첫 집', farm: '곡식을 기르는 밭',
  house: '기둥과 지붕을 세운 목조 주택', storehouse: '마을의 식량과 자재를 모아 두는 창고', well: '마을 공동 우물',
  smithy: '광석을 도구와 연장으로 바꾸는 대장간', watchtower: '마을을 지키는 망루', inn: '나그네가 묵는 여관',
  market: '물건이 오가는 시장', shrine: '풍요를 비는 신전', library: '지식이 쌓이는 도서관',
  townhall: '마을의 결정이 내려지는 시청', monument: '문명의 황금기를 기념하는 비',
};
const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
const pad = (n) => String(n).padStart(2, '0');

export class UI {
  constructor(opts = {}) {
    this.onSpeed = opts.onSpeed || (() => {});
    this.onResetCamera = opts.onResetCamera || (() => {});
    this.onCloseCard = opts.onCloseCard || (() => {});
    this.speed = 1;
    this.events = [];
    this.snap = null;
    this.agentsById = new Map();
    this.buildingsById = new Map();
    this.defs = {};
    this.cardAgentId = null;
    this.cardBuildingId = null;
    this.panelKind = null;
    this.lastCardRender = 0;
    this.tickerTimer = null;
    this.hintTimer = setTimeout(() => $('hint') && $('hint').classList.add('fade'), 9000);

    const speed = $('speed');
    speed.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-speed]');
      if (!btn) return;
      this.setSpeed(Number(btn.dataset.speed));
    });
    $('resetCam').addEventListener('click', () => { this.closeCard(); this.closePanel(); this.onResetCamera(); });
    $('helpBtn').addEventListener('click', () => $('help').classList.toggle('hidden', false));
    $('helpClose').addEventListener('click', () => $('help').classList.add('hidden'));
    $('help').addEventListener('click', (e) => { if (e.target.id === 'help') $('help').classList.add('hidden'); });
    document.querySelectorAll('#dock button[data-panel]').forEach((b) => {
      b.addEventListener('click', () => this.togglePanel(b.dataset.panel));
    });
    document.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && !e.target.closest('input,textarea')) {
        e.preventDefault();
        this.setSpeed(this.speed === 0 ? 1 : 0);
      }
      if (e.key === 'Escape') { this.closePanel(); this.closeCard(); this.onResetCamera(); }
    });
  }

  setSpeed(v) {
    this.speed = v;
    document.querySelectorAll('#speed button').forEach((b) => b.classList.toggle('on', Number(b.dataset.speed) === v));
    this.onSpeed(v);
  }

  setDefs(defs) { this.defs = defs || {}; }

  setConnected(ok) { $('offline').classList.toggle('hidden', ok); }

  setMeta(s) {
    this.snap = s;
    this.agentsById = new Map(s.agents.map((a) => [a.id, a]));
    this.buildingsById = new Map(s.buildings.map((b) => [b.id, b]));
    const hour = s.hour + s.minute / 60;
    const ampm = s.hour < 12 ? '오전' : '오후';
    $('eraRoman').textContent = s.ageRoman || ['I', 'II', 'III', 'IV', 'V'][s.age] || 'I';
    $('eraName').textContent = s.ageName || '';
    $('dateText').textContent = `${s.day}년차 · ${s.season} · ${ampm} ${pad(s.hour)}:${pad(s.minute)}`;
    $('weatherChip').textContent = WEATHER[s.weather] || '☀ 맑음';
    $('popChip').textContent = `주민 ${s.pop}`;
    $('devChip').textContent = `발전 ${fmt(s.dev)}`;
    const prev = s.age > 0 ? [0, 110, 280, 520, 820][s.age] : 0;
    const next = s.nextDev;
    const pct = next == null ? 100 : Math.max(0, Math.min(100, ((s.dev - prev) / (next - prev)) * 100));
    $('devBar').style.width = pct + '%';
    if (this.speed !== s.speed && document.querySelector('#speed button.on')?.dataset.speed !== String(s.speed)) {
      // 서버가 배속을 확정하면 UI도 맞춘다 (다른 창에서 바꾼 경우)
      if (document.querySelector('#speed button.on')?.dataset.speed !== String(this.speed)) {
        this.speed = s.speed;
        document.querySelectorAll('#speed button').forEach((b) => b.classList.toggle('on', Number(b.dataset.speed) === s.speed));
      }
    }
    // 새 사건
    if (s.events && s.events.length) {
      for (const ev of s.events) {
        if (this.events.some((x) => x.seq === ev.seq)) continue;
        this.events.unshift(ev);
      }
      if (this.events.length > 80) this.events.length = 80;
      const last = s.events[s.events.length - 1];
      const quiet = ['plan', 'promotion', 'growth'];
      if (last && !quiet.includes(last.kind)) this.showTicker(last);
      if (this.panelKind === 'village') this.renderPanelMetaOnly();
    }
    if (this.cardAgentId != null) {
      const now = performance.now();
      if (now - this.lastCardRender > 280) this.renderAgentCard();
    }
    if (this.cardBuildingId != null) {
      const now = performance.now();
      if (now - this.lastCardRender > 400) this.renderBuildingCard();
    }
    if (this.panelKind === 'tech') this.renderPanelMetaOnly();
  }

  showTicker(ev) {
    const el = $('ticker');
    el.querySelector('.t-day').textContent = `${ev.day}년`;
    el.querySelector('.t-text').textContent = ev.text;
    el.classList.remove('hidden');
    requestAnimationFrame(() => el.classList.add('show'));
    clearTimeout(this.tickerTimer);
    this.tickerTimer = setTimeout(() => { el.classList.remove('show'); }, 5200);
  }

  // ── 카드 ────────────────────────────────────────────────────────────────
  showAgent(id, snap) {
    this.cardAgentId = id;
    this.cardBuildingId = null;
    if (snap) { this.snap = snap; this.agentsById = new Map(snap.agents.map((a) => [a.id, a])); }
    const el = $('card');
    el.classList.remove('hidden');
    this.renderAgentCard(true);
    $('panel').classList.add('hidden');
    this.panelKind = null;
  }

  showBuilding(id, snap) {
    this.cardBuildingId = id;
    this.cardAgentId = null;
    this.snap = snap || this.snap;
    $('card').classList.remove('hidden');
    this.renderBuildingCard();
  }

  closeCard() {
    this.cardAgentId = null;
    this.cardBuildingId = null;
    $('card').classList.add('hidden');
    this.onCloseCard();
  }

  renderAgentCard(force) {
    if (this.cardAgentId == null || !this.snap) return;
    const a = this.agentsById.get(this.cardAgentId);
    if (!a) { this.closeCard(); return; }
    const el = $('card');
    const scroll = el.scrollTop;
    const pers = a.pers || {};
    const top = Object.entries(pers).sort((p, q) => q[1] - p[1])[0];
    const persLabel = { dil: '근면한', greed: '탐욕스러운', soc: '사교적인', cur: '호기심 많은', brave: '용감한', calm: '차분한' }[top ? top[0] : 'calm'];
    const sex = a.s === 'm' ? '남' : '여';
    const spouse = a.spouse ? this.agentsById.get(a.spouse) : null;
    const home = a.home ? this.buildingsById.get(a.home) : null;
    const homeName = home ? (this.defs[home.type]?.name || '집') : '없음';
    const kids = (a.kids || []).map((id) => this.agentsById.get(id)).filter(Boolean);
    const need = (label, v, color) => `<div class="need"><span class="n">${label}</span><div class="bar"><i style="width:${Math.max(2, v)}%;--c:${color}"></i></div><span class="num">${Math.round(v)}</span></div>`;
    const skillLabel = { gather: '채집', farm: '농사', build: '건축', craft: '제작', trade: '교역', learn: '학문', combat: '전투' };
    const skills = Object.entries(a.skills || {}).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]).slice(0, 3)
      .map(([k, v]) => `<span>${skillLabel[k] || k} <b>${v}</b></span>`).join('');
    el.innerHTML = `
      <div class="card-head">
        <div class="avatar" style="--av:${a.look?.shirt || '#7a4f3a'};--skin:${a.look?.skin || '#f2c9a8'}"></div>
        <div>
          <div class="card-name">${a.n} <span class="tag">${persLabel}</span></div>
          <div class="card-sub">${a.age}세 ${sex} · ${a.jl}${a.lv ? ` Lv.${a.lv + 1}` : ''}</div>
        </div>
        <button class="icon-x" id="cardClose" aria-label="닫기">✕</button>
      </div>
      <div class="card-act">${a.kind === 'sleep' ? '🌙 ' : a.kind === 'work' ? '⚒ ' : '· '}${a.act}${a.wanted ? ' · <span style="color:#e29a8a">수배 중</span>' : ''}</div>
      <div class="card-grid">
        <span class="k">재산</span><span class="v">${fmt(a.money)} 금</span>
        <span class="k">집</span><span class="v">${homeName}</span>
        <span class="k">가족</span><span class="v">${spouse ? spouse.n : '혼자'}${kids.length ? ` · 자녀 ${kids.length}` : ''}</span>
        <span class="k">평판</span><span class="v">${a.rep}</span>
        <span class="k">나르는 것</span><span class="v">${a.carry ? `${a.carry}개` : '—'}</span>
        <span class="k">소지품</span><span class="v">식량 ${a.inv?.food || 0}</span>
      </div>
      <div class="needs">
        ${need('배고픔', a.hunger, 'linear-gradient(90deg,#b98a4a,#e6c67e)')}
        ${need('기력', a.energy, 'linear-gradient(90deg,#4e7a8f,#83b6d8)')}
        ${need('사교', a.social, 'linear-gradient(90deg,#6a7a4a,#a8c47a)')}
      </div>
      ${skills ? `<div class="card-sec"><div class="lbl">숙련</div><div class="skills">${skills}</div></div>` : ''}
      <div class="card-sec"><div class="lbl">최근 기억</div>
        <ul>${(a.mem || []).slice(0, 4).map((m) => `<li>${m.t}</li>`).join('') || '<li>아직 남길 만한 일이 없다</li>'}</ul>
      </div>
      <div class="card-sec"><div class="lbl">바라는 것</div>${a.goal}</div>
    `;
    el.scrollTop = scroll;
    const close = $('cardClose');
    if (close) close.onclick = () => this.closeCard();
    this.lastCardRender = performance.now();
  }

  renderBuildingCard() {
    if (this.cardBuildingId == null || !this.snap) return;
    const b = this.buildingsById.get(this.cardBuildingId);
    if (!b) { this.closeCard(); return; }
    const def = this.defs[b.type] || {};
    const el = $('card');
    const scroll = el.scrollTop;
    const workers = b.res || 0;
    el.innerHTML = `
      <div class="card-head">
        <div class="avatar" style="--av:#8a6a3c;--skin:#c8b48c"></div>
        <div>
          <div class="card-name">${def.name || b.type}</div>
          <div class="card-sub">${b.built ? '완공' : `공사 중 ${Math.round(b.p * 100)}%`}${workers ? ` · 거주 ${workers}명` : ''}</div>
        </div>
        <button class="icon-x" id="cardClose" aria-label="닫기">✕</button>
      </div>
      <div class="card-act">${b.built ? (BUILD_DESC[b.type] || '마을의 건물') : `건설공들이 ${Math.round(b.p * 100)}%까지 세웠다`}</div>
      <div class="card-grid">
        <span class="k">위치</span><span class="v">${b.x.toFixed(0)}, ${b.z.toFixed(0)}</span>
        <span class="k">수용</span><span class="v">${def.housing || 0}명</span>
        <span class="k">일자리</span><span class="v">${Object.keys(def.jobs || {}).length ? Object.keys(def.jobs).join(', ') : '—'}</span>
      </div>
    `;
    el.scrollTop = scroll;
    const close = $('cardClose');
    if (close) close.onclick = () => this.closeCard();
    this.lastCardRender = performance.now();
  }

  // ── 패널 ────────────────────────────────────────────────────────────────
  togglePanel(kind) {
    if (this.panelKind === kind) return this.closePanel();
    this.panelKind = kind;
    this.closeCardOnly();
    $('panel').classList.remove('hidden');
    this.renderPanel();
  }

  closeCardOnly() {
    this.cardAgentId = null;
    this.cardBuildingId = null;
    $('card').classList.add('hidden');
    this.onCloseCard();
  }

  closePanel() {
    this.panelKind = null;
    $('panel').classList.add('hidden');
  }

  renderPanelMetaOnly() {
    if (!this.panelKind) return;
    const now = performance.now();
    if (now - (this._lastPanel || 0) < 900) return;
    this.renderPanel();
  }

  renderPanel() {
    if (!this.snap) return;
    this._lastPanel = performance.now();
    if (this.panelKind === 'village') this.renderVillage();
    else if (this.panelKind === 'tech') this.renderTech();
  }

  renderVillage() {
    const s = this.snap;
    const el = $('panel');
    const scroll = el.scrollTop;
    const stat = (k, v, unit = '') => `<div class="stat"><div class="s-k">${k}</div><div class="s-v">${v}${unit ? `<small>${unit}</small>` : ''}</div></div>`;
    const items = this.events.slice(0, 40).map((e) => `
      <li class="${e.kind}"><span class="c-day">${e.day}년</span><span class="c-kind">${KIND_ICON[e.kind] || '·'}</span><span>${e.text}</span></li>`).join('');
    el.innerHTML = `
      <div class="panel-head"><h2>마을 현황</h2><button class="icon-x" data-close>✕</button></div>
      <div class="stat-grid">
        ${stat('주민', s.pop, '명')}
        ${stat('주택', s.housing, '자리')}
        ${stat('발전', fmt(s.dev))}
        ${stat('식량', fmt(s.store.food))}
        ${stat('목재', fmt(s.store.wood))}
        ${stat('석재', fmt(s.store.stone))}
        ${stat('광석', fmt(s.store.ore))}
        ${stat('금화', fmt(s.store.gold))}
        ${stat('무덤', s.graves || 0, '기')}
      </div>
      <div class="age-line">지금은 <b>${s.ageName}</b> · 기술 ${fmt(s.tech)}${s.nextDev ? ` · 다음 시대까지 ${fmt(Math.max(0, s.nextDev - s.dev))}` : ' · 문명의 정점'}</div>
      <div class="sec-title">연대기</div>
      <ul class="chron">${items || '<li><span class="c-day">—</span><span>아직 기록이 없다.</span></li>'}</ul>
    `;
    el.scrollTop = scroll;
    el.querySelector('[data-close]').onclick = () => this.closePanel();
  }

  renderTech() {
    const s = this.snap;
    const el = $('panel');
    const scroll = el.scrollTop;
    const counts = {};
    for (const b of s.buildings) if (b.built) counts[b.type] = (counts[b.type] || 0) + 1;
    const ageKeys = ['stone', 'farm', 'craft', 'trade', 'golden'];
    const rows = Object.entries(this.defs).filter(([k]) => k !== 'campfire').map(([k, d]) => {
      const locked = (d.age || 0) > s.age;
      const cnt = counts[k] || 0;
      const cost = Object.entries(d.cost || {}).map(([r, v]) => `${({ wood: '목', stone: '석', ore: '광', gold: '금', goods: '물' })[r] || r}${v}`).join(' ');
      return `<div class="brow ${locked ? 'locked' : ''}">
        <span class="b-name">${d.name}${locked ? ' <span class="b-cost">· 잠김</span>' : ''}</span>
        ${cnt ? `<span class="b-cnt">${cnt}</span>` : ''}
        <span class="b-cost">${cost || '—'}</span>
      </div>`;
    }).join('');
    const nextAge = s.age + 1 < 5 ? ['원시 정착기', '농경 마을', '수공업 촌락', '상업 도시', '황금기'][s.age + 1] : null;
    el.innerHTML = `
      <div class="panel-head"><h2>기술 · 건물</h2><button class="icon-x" data-close>✕</button></div>
      <div class="age-line">${s.ageName} — 기술 <b>${fmt(s.tech)}</b>${s.nextDev ? ` · <b>${nextAge}</b>까지 ${fmt(Math.max(0, s.nextDev - s.dev))}` : ' · 황금기'}</div>
      <div class="sec-title">세운 것들</div>
      <div class="build-list">${rows}</div>
      <div class="progress-note">건물은 주민들이 스스로 자재를 모아 짓습니다. 시대가 오르면 새 건물과 직업이 열립니다.</div>
    `;
    el.scrollTop = scroll;
    el.querySelector('[data-close]').onclick = () => this.closePanel();
  }
}
