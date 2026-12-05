// HUD · 패널 · 지도 — 게임의 모든 화면
export class UI {
  constructor({ defs, layout, onAct, onClose, look }) {
    this.defs = defs;
    this.layout = layout;
    this.onAct = onAct;
    this.onClose = onClose;
    this.look = look || null;      // 화면 감도 설정 { get, set }
    this.state = null;
    this.panel = null;
    this.panelData = null;
    this.tab = 'job';
    this.promptKey = null;
    this.$ = (id) => document.getElementById(id);

    this.$('panel-close').addEventListener('click', () => this.close());
    this.$('panel').addEventListener('click', (e) => { if (e.target.id === 'panel') this.close(); });
    this.$('panel-body').addEventListener('click', (e) => {
      const b = e.target.closest('[data-msg]');
      if (b) {
        try { this.onAct(JSON.parse(b.dataset.msg)); } catch (err) { /* ignore */ }
        return;
      }
      const t = e.target.closest('[data-tab]');
      if (t) { this.tab = t.dataset.tab; this.renderJournal(); }
      const use = e.target.closest('[data-use]');
      if (use) this.onAct({ kind: 'use', item: use.dataset.use });
      const close = e.target.closest('[data-close]');
      if (close) this.close();
    });
    document.querySelectorAll('[data-panel]').forEach((b) => b.addEventListener('click', () => this.open(b.dataset.panel)));
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.panel) this.close();
    });
  }

  setState(s) {
    this.state = s;
    const you = s.you;
    this.$('hud-name').textContent = you.name;
    this.$('hud-title').textContent = you.title ? `「${you.title}」` : '';
    this.$('hud-job').textContent = you.jobName || '무직';
    this.$('hud-money').textContent = you.money.toLocaleString();
    this.$('hud-rep').textContent = you.reputation;
    this.$('hud-rep-bar').firstElementChild.style.width = you.reputation + '%';
    this.$('bar-hunger').style.width = you.hunger + '%';
    this.$('bar-energy').style.width = you.energy + '%';
    const mobileNow = window.innerWidth <= 720;
    this.$('hud-day').textContent = mobileNow ? `${s.time.day}일차 · ${s.time.clock}` : `${s.time.day}일차`;
    this.$('hud-clock').textContent = s.time.clock;
    this.$('hud-phase').textContent = { dawn: '새벽', day: '낮', dusk: '저녁', night: '밤' }[s.time.phase] || '';
    this.$('hud-weather').textContent = { clear: '맑음', cloudy: '흐림', rain: '비', snow: '눈', fog: '안개', wind: '바람' }[s.weather] || '';
    this.$('hud-season').textContent = { spring: '봄', summer: '여름', autumn: '가을', winter: '겨울' }[s.season] || '';
    this.$('hud-wanted').textContent = you.wanted > 0 ? '수배 '.repeat(Math.min(5, you.wanted)) + '— 경비가 쫓고 있다' : '';
    this.$('vignette').classList.toggle('wanted', you.wanted > 0);
    this.$('hud-place').textContent = this.placeName();
    if (this.panel === 'bag') this.renderBag();
    if (this.panel === 'journal') this.renderJournal();
  }

  placeName() {
    const s = this.state;
    if (!s) return '';
    const b = this.layout.buildings.find((bb) => Math.abs(s.you.x - bb.x) <= bb.w / 2 && Math.abs(s.you.z - bb.z) <= bb.d / 2);
    if (b) return b.name;
    const x = s.you.x, z = s.you.z;
    if (Math.hypot(x, z) < 16) return '아르벨 광장';
    if (Math.hypot(x - 52, z + 40) < 20) return '폐광';
    if (Math.hypot(x - 0, z - 52) < 18) return '연못';
    if (x < -33 && z < -18) return '아르벨 숲';
    if (x < -34 && z > 28) return '농장';
    if (x > 70) return '어둠 속';
    return '아르벨 외곽';
  }

  setPrompt(text, sub) {
    const el = this.$('prompt');
    if (!text) { el.hidden = true; this.promptKey = null; this.$('crosshair').classList.remove('active'); return; }
    el.hidden = false;
    this.$('prompt-text').textContent = text;
    this.$('prompt-sub').textContent = sub || '';
    this.$('crosshair').classList.add('active');
    this.promptKey = text;
  }

  toast(evt) {
    const box = this.$('toasts');
    const d = document.createElement('div');
    d.className = 'toast ' + (evt.type || '');
    d.innerHTML = `<div class="t">${evt.icon || '✦'} ${evt.title || ''}</div><div>${evt.text || ''}</div>`;
    box.appendChild(d);
    while (box.children.length > 4) box.firstElementChild.remove();
    setTimeout(() => { d.style.opacity = '0'; d.style.transition = 'opacity .5s'; setTimeout(() => d.remove(), 500); }, 5200);
  }

  chat(name, text, cls = '') {
    const feed = this.$('chat-feed');
    const line = document.createElement('div');
    line.className = 'line ' + cls;
    line.innerHTML = `<b>${escapeHtml(name)}</b>${escapeHtml(text)}`;
    feed.appendChild(line);
    while (feed.children.length > 7) feed.firstElementChild.remove();
    setTimeout(() => { if (line.parentNode) line.remove(); }, 22000);
  }

  open(name) {
    this.panel = name;
    this.$('panel').hidden = false;
    this.onClose && this.onClose(true);
    const titles = { bag: '가방', journal: '일지', map: '아르벨 지도', jobs: '일자리', news: '마을 소식', bank: '마을 금고', help: '도움말', shop: '상점', station: '작업', talk: '대화', steal: '훔치기', eat: '식사', hidden: '숨겨진 곳', chest: '상자', craft: '제작' };
    this.$('panel-title').textContent = titles[name] || name;
    this.$('panel-tabs').innerHTML = '';
    this.$('panel-body').innerHTML = '<div class="empty">불러오는 중…</div>';
    if (name === 'bag') this.renderBag();
    else if (name === 'journal') this.renderJournal();
    else if (name === 'map') this.renderMap();
    else if (name === 'jobs') this.renderJobs();
    else if (name === 'news') this.renderNews();
    else if (name === 'bank') this.renderBank();
    else if (name === 'help') this.renderHelp();
    else if (name === 'shop') this.renderShop();
    else if (name === 'station') this.renderStation();
    else if (name === 'talk') this.renderTalk();
    else if (name === 'steal') this.renderSteal();
    else if (name === 'eat') this.renderEat();
    else if (name === 'hidden') this.renderHidden();
    else if (name === 'chest') this.renderChest();
  }

  close() {
    this.panel = null;
    this.$('panel').hidden = true;
    this.onClose && this.onClose(false);
  }

  money() { return this.state ? this.state.you.money : 0; }

  // ── 가방 ─────────────────────────────────────────────────────────────────
  renderBag() {
    const you = this.state.you;
    const items = Object.entries(you.inv || {});
    let html = '<div class="section-title">소지품</div>';
    if (!items.length) html += '<div class="empty">가방이 비어 있다. 마을에서 물건을 사거나 만들어 보자.</div>';
    else {
      html += '<div class="grid items">';
      for (const [k, n] of items) {
        const it = this.defs.ITEMS[k];
        if (!it) continue;
        const usable = ['bread', 'meal', 'ale', 'mushroom_soup', 'potion', 'salve', 'elixir'].includes(k);
        html += `<div class="item"><span class="ico">${it.icon}</span><div><div class="nm">${it.name} <span class="meta">×${n}</span></div><div class="meta">${it.desc || ''}</div></div><div class="act">${usable ? `<button data-use="${k}">사용</button>` : ''}</div></div>`;
      }
      html += '</div>';
    }
    html += '<div class="section-title">기술</div>';
    html += '<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(220px,1fr))">';
    for (const [k, v] of Object.entries(you.skills || {})) {
      const nm = this.defs.SKILLS[k] || k;
      const pct = Math.min(100, (v / 30) * 100);
      html += `<div class="skill-row"><span>${nm}</span><span class="track"><i style="width:${pct}%"></i></span><b>${v.toFixed(1)}</b></div>`;
    }
    html += '</div>';
    html += `<div class="section-title">상태</div><div class="stats">
      <div class="stat"><b>${you.stat.worked || 0}</b><span>일한 횟수</span></div>
      <div class="stat"><b>${you.stat.crafts || 0}</b><span>제작한 횟수</span></div>
      <div class="stat"><b>${you.stat.steals || 0}</b><span>훔친 횟수</span></div>
      <div class="stat"><b>${(you.stat.talks || 0)}</b><span>나눈 대화</span></div>
      <div class="stat"><b>${you.reputation}</b><span>마을 평판</span></div>
      <div class="stat"><b>${you.bank || 0}G</b><span>예금</span></div>
    </div>`;
    this.$('panel-body').innerHTML = html;
    this.$('panel-foot').innerHTML = '<span>아이템을 사용하면 배고픔·기력이 회복된다.</span><span>I 키로 닫기</span>';
  }

  // ── 일지 ─────────────────────────────────────────────────────────────────
  renderJournal() {
    const you = this.state.you;
    const tabs = [['job', '직업'], ['titles', '칭호'], ['places', '발견'], ['skills', '기록']];
    this.$('panel-tabs').innerHTML = tabs.map(([k, n]) => `<button data-tab="${k}" class="${this.tab === k ? 'on' : ''}">${n}</button>`).join('');
    let html = '';
    if (this.tab === 'job') {
      html += `<div class="row"><div class="grow"><div class="name">${you.job ? this.defs.JOBS[you.job].icon + ' ' + this.defs.JOBS[you.job].name : '무직'}</div><div class="sub">${you.job ? this.defs.JOBS[you.job].desc : '시청 게시판에서 일자리를 받을 수 있다. 일자리가 있으면 같은 작업에서 임금을 더 받는다.'}</div></div>${you.job ? '<button data-msg=\'{"kind":"job","job":null}\'>그만두기</button>' : '<button data-close="1">닫기</button>'}</div>`;
      html += '<div class="section-title">히든 직업</div>';
      const hj = Object.entries(this.defs.HIDDEN_JOBS);
      if (!you.hiddenJobs.length) html += '<div class="empty">아직 아무것도 모른다. 숨겨진 장소를 찾으면 새로운 길이 열린다.</div>';
      else html += '<div class="chips">' + you.hiddenJobs.map((j) => `<span class="chip hidden">${this.defs.HIDDEN_JOBS[j].icon} ${this.defs.HIDDEN_JOBS[j].name} — ${this.defs.HIDDEN_JOBS[j].buff}</span>`).join('') + '</div>';
      if (you.hiddenJobs.length < hj.length) {
        const unknown = hj.filter(([k]) => !you.hiddenJobs.includes(k));
        html += '<div class="section-title">아직 모르는 길</div><div class="chips">' + unknown.slice(0, 3).map(([k, v]) => `<span class="chip">??? — ${v.hint}</span>`).join('') + '</div>';
      }
    } else if (this.tab === 'titles') {
      html += '<div class="section-title">가진 칭호</div>';
      if (!you.titles.length) html += '<div class="empty">아직 칭호가 없다.</div>';
      else html += you.titles.map((id) => {
        const t = this.defs.TITLES[id];
        return `<div class="row"><div class="grow"><div class="name">🏅 ${t.name}</div><div class="sub">${t.hint}${t.buff ? ` · ${t.buff.type} +${t.buff.value}` : ''}</div></div></div>`;
      }).join('');
      const locked = Object.entries(this.defs.TITLES).filter(([k]) => !you.titles.includes(k));
      html += '<div class="section-title">숨겨진 칭호</div><div class="chips">' + locked.map(([k, t]) => `<span class="chip">??? — ${t.hint}</span>`).join('') + '</div>';
    } else if (this.tab === 'places') {
      const all = this.layout.hidden;
      html += `<div class="section-title">발견한 곳 ${you.discovered.length} / ${all.length}</div>`;
      html += all.map((h) => {
        const found = you.discovered.includes(h.id);
        return `<div class="row"><div class="grow"><div class="name">${found ? '⭐ ' + h.name : '❔ 아직 모르는 곳'}</div><div class="sub">${found ? h.text : '마을 어딘가에 숨어 있다. 가까이 가면 알 수 있을지도.'}</div></div></div>`;
      }).join('');
    } else {
      html += `<div class="stats">
        <div class="stat"><b>${you.stat.harvest || 0}</b><span>수확</span></div>
        <div class="stat"><b>${you.stat.crafted || 0}</b><span>제작한 물건</span></div>
        <div class="stat"><b>${you.stealSuccess || 0}</b><span>들키지 않은 도둑질</span></div>
        <div class="stat"><b>${you.stat.caught || 0}</b><span>경비에 붙잡힌 횟수</span></div>
        <div class="stat"><b>${you.stat.crimesSeen || 0}</b><span>목격한 사건</span></div>
        <div class="stat"><b>${you.stat.discoveries || 0}</b><span>발견한 장소</span></div>
      </div>`;
      html += '<div class="section-title">평판</div><div class="row"><div class="grow"><div class="sub">' + (you.reputation > 75 ? '마을 사람들이 당신을 믿는다.' : you.reputation > 45 ? '평범한 이웃으로 받아들여진다.' : '사람들이 조금씩 경계한다.') + '</div></div></div>';
    }
    this.$('panel-body').innerHTML = html;
    this.$('panel-foot').innerHTML = '<span>J 키로 닫기</span>';
  }

  // ── 지도 ─────────────────────────────────────────────────────────────────
  renderMap() {
    const wrap = document.createElement('div');
    wrap.className = 'map-wrap';
    const c = document.createElement('canvas');
    c.width = 900; c.height = 900;
    wrap.appendChild(c);
    this.$('panel-body').innerHTML = '';
    this.$('panel-body').appendChild(wrap);
    const lg = document.createElement('div');
    lg.className = 'map-legend';
    lg.innerHTML = '<span><i style="background:#e8c47a"></i>나</span><span><i style="background:#6fb4d8"></i>주민</span><span><i style="background:#d8a0a0"></i>건물</span><span><i style="background:#9a7ad9"></i>발견한 곳</span>';
    this.$('panel-body').appendChild(lg);
    this.drawMap(c);
    this.$('panel-foot').innerHTML = '<span>M 키로 닫기</span><span>안개 너머는 아직 지도에 없다.</span>';
  }

  drawMap(c) {
    const g = c.getContext('2d');
    const W = c.width, H = c.height;
    const toUI = (x, z) => [((x + 90) / 180) * W, ((z + 75) / 165) * H];
    g.fillStyle = '#101a1c'; g.fillRect(0, 0, W, H);
    // 풀
    g.fillStyle = '#22301f'; g.fillRect(0, 0, W, H);
    // 길
    for (const rd of this.layout.roads) {
      const [x, y] = toUI(rd.x - rd.w / 2, rd.z - rd.d / 2);
      g.fillStyle = '#5a564c';
      g.fillRect(x, y, (rd.w / 180) * W, (rd.d / 165) * H);
    }
    // 광장
    const [px, py] = toUI(0, 0);
    g.fillStyle = '#6a6458'; g.beginPath(); g.arc(px, py, (16 / 180) * W, 0, 7); g.fill();
    // 연못
    const [wx, wy] = toUI(this.layout.pond.x, this.layout.pond.z);
    g.fillStyle = '#2f5566'; g.beginPath(); g.arc(wx, wy, (this.layout.pond.r / 180) * W, 0, 7); g.fill();
    // 건물
    const names = { townhall: '시청', general: '잡화점', blacksmith: '대장간', tavern: '여관', bakery: '빵집', guardpost: '경비', warehouse: '창고', house_a: '집', house_b: '집', house_c: '집', fishery: '어부', barn: '농장', alchemist: '오두막', mine: '폐광' };
    for (const b of this.layout.buildings) {
      if (b.type === 'mine') continue;
      if (b.sealed) continue;
      const [x, y] = toUI(b.x - b.w / 2, b.z - b.d / 2);
      const w = (b.w / 180) * W, h = (b.d / 165) * H;
      g.fillStyle = b.secret ? '#4a3a5a' : '#7a4a42';
      g.fillRect(x, y, w, h);
      g.strokeStyle = '#2a1e18'; g.lineWidth = 2; g.strokeRect(x, y, w, h);
      g.fillStyle = '#e8dcc0';
      g.font = '600 17px "Noto Sans CJK KR", sans-serif';
      g.textAlign = 'center';
      g.fillText(names[b.type] || b.name.slice(0, 4), x + w / 2, y + h / 2 + 5);
    }
    // 발견한 숨은 곳
    for (const h of this.layout.hidden) {
      if (!this.state.you.discovered.includes(h.id)) continue;
      const [x, y] = toUI(h.x, h.z);
      g.fillStyle = '#b08ae8'; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill();
      g.strokeStyle = '#e8d8ff'; g.lineWidth = 2; g.stroke();
    }
    // 주민
    for (const n of this.state.npcs) {
      const [x, y] = toUI(n[1], n[2]);
      if (x < 0 || y < 0 || x > W || y > H) continue;
      g.fillStyle = '#6fb4d8'; g.beginPath(); g.arc(x, y, 3.2, 0, 7); g.fill();
    }
    // 나
    const [mx, my] = toUI(this.state.you.x, this.state.you.z);
    g.save();
    g.translate(mx, my);
    g.rotate(-(this.state.you.yaw || 0));
    g.fillStyle = '#f0cf88';
    g.beginPath(); g.moveTo(0, -12); g.lineTo(8, 9); g.lineTo(0, 4); g.lineTo(-8, 9); g.closePath(); g.fill();
    g.restore();
    g.strokeStyle = '#f0cf88'; g.lineWidth = 2; g.beginPath(); g.arc(mx, my, 15, 0, 7); g.stroke();
  }

  // ── 상점 ─────────────────────────────────────────────────────────────────
  renderShop() {
    const d = this.panelData;
    if (!d) { this.$('panel-body').innerHTML = '<div class="empty">상점을 불러오는 중…</div>'; return; }
    const shop = d.shop;
    this.$('panel-title').textContent = shop.name + (shop.open ? '' : ' (문 닫힘)');
    let html = '';
    if (!shop.open) html += '<div class="empty">주인이 없다. 낮에 다시 오자.</div>';
    html += '<div class="section-title">사기</div>';
    html += d.buy.length ? d.buy.map((it) => `<div class="row"><span style="font-size:18px">${it.icon || '•'}</span><div class="grow"><div class="name">${it.name}</div><div class="sub">재고 ${it.stock}</div></div><span class="price">${it.price}G</span><div style="display:flex;gap:4px">${(this.defs.ITEMS[it.item] && this.defs.ITEMS[it.item].cat === 'food') ? `<button data-msg='${JSON.stringify({ kind: 'eat', shop: shop.id, item: it.item })}'>먹기</button>` : ''}<button data-msg='${JSON.stringify({ kind: 'buy', shop: shop.id, item: it.item, qty: 1 })}'>1</button><button data-msg='${JSON.stringify({ kind: 'buy', shop: shop.id, item: it.item, qty: 5 })}'>5</button></div></div>`).join('') : '<div class="empty">파는 물건이 없다.</div>';
    html += '<div class="section-title">팔기 — 상점이 사는 물건</div>';
    html += d.sell.length ? d.sell.map((it) => `<div class="row"><span style="font-size:18px">${it.icon || '•'}</span><div class="grow"><div class="name">${it.name}</div><div class="sub">가지고 있음 ${it.have}</div></div><span class="price">${it.price}G</span><div style="display:flex;gap:4px"><button ${it.have ? '' : 'disabled'} data-msg='${JSON.stringify({ kind: 'sell', shop: shop.id, item: it.item, qty: 1 })}'>1</button><button ${it.have >= 5 ? '' : 'disabled'} data-msg='${JSON.stringify({ kind: 'sell', shop: shop.id, item: it.item, qty: 5 })}'>5</button></div></div>`).join('') : '<div class="empty">이 가게가 사는 물건이 없다.</div>';
    this.$('panel-body').innerHTML = html;
    this.$('panel-foot').innerHTML = `<span>가게 자금 ${shop.money}G</span><span>내 돈 ${this.money()}G</span>`;
  }

  // ── 작업 · 제작 ───────────────────────────────────────────────────────────
  renderStation() {
    const d = this.panelData;
    if (!d) { this.$('panel-body').innerHTML = '<div class="empty">작업대를 불러오는 중…</div>'; return; }
    const st = d.station;
    let html = `<div class="section-title">${st.label}</div>`;
    if (d.canWork) {
      html += `<div class="row"><div class="grow"><div class="name">직접 일하기</div><div class="sub">${d.workHint || ''}</div></div><button class="btn gold" data-msg='${JSON.stringify({ kind: 'work', station: st.station })}'>일하기</button></div>`;
    }
    const recs = d.recipes || [];
    if (recs.length) {
      html += '<div class="section-title">제작</div>';
      for (const r of recs) {
        const need = Object.entries(r.in).map(([k, n]) => `${this.defs.ITEMS[k].icon}${this.defs.ITEMS[k].name}×${n}`).join(' ');
        const out = Object.entries(r.out).map(([k, n]) => `${this.defs.ITEMS[k].icon}${this.defs.ITEMS[k].name}×${n}`).join(' ');
        const can = Object.entries(r.in).every(([k, n]) => (this.state.you.inv[k] || 0) >= n);
        html += `<div class="row"><div class="grow"><div class="name">${out}</div><div class="sub">${need}${can ? '' : ' · 재료 부족'}</div></div><button ${can ? '' : 'disabled'} class="btn ${can ? 'gold' : ''}" data-msg='${JSON.stringify({ kind: 'craft', recipe: r.id })}'>제작</button></div>`;
      }
    }
    if (!recs.length && !d.canWork) html += '<div class="empty">여기서 할 수 있는 일이 없다.</div>';
    this.$('panel-body').innerHTML = html;
    const inv = this.state.you.inv;
    this.$('panel-foot').innerHTML = '<span>가진 재료: ' + (Object.keys(inv).length ? Object.entries(inv).slice(0, 6).map(([k, n]) => `${this.defs.ITEMS[k].icon}${n}`).join(' ') : '없음') + '</span>';
  }

  // ── 대화 ─────────────────────────────────────────────────────────────────
  renderTalk() {
    const d = this.panelData;
    if (!d) return;
    const npc = d.npc;
    this.$('panel-title').textContent = `${npc.name} — ${npc.jobName || '주민'}`;
    let html = '<div class="talk-lines">';
    for (const line of d.lines) html += `<div class="talk-line"><div class="talk-who">${npc.name}</div>${escapeHtml(line)}</div>`;
    html += '</div>';
    html += '<div class="talk-actions">';
    html += `<button data-msg='${JSON.stringify({ kind: 'talk', id: npc.id, topic: 'hello' })}'>인사</button>`;
    html += `<button data-msg='${JSON.stringify({ kind: 'talk', id: npc.id, topic: 'work' })}'>일 이야기</button>`;
    html += `<button data-msg='${JSON.stringify({ kind: 'talk', id: npc.id, topic: 'rumor' })}'>소문</button>`;
    html += `<button data-msg='${JSON.stringify({ kind: 'talk', id: npc.id, topic: 'town' })}'>마을 소식</button>`;
    html += `<button data-msg='${JSON.stringify({ kind: 'talk', id: npc.id, topic: 'help' })}'>도움 청하기</button>`;
    html += `<button data-close="1">그만 이야기하기</button>`;
    html += '</div>';
    html += '<div class="section-title">할 수 있는 일</div><div class="talk-actions">';
    html += `<button data-msg='${JSON.stringify({ kind: 'steal', target: 'npc', id: npc.id })}'>👤 주머니 훔치기 (위험)</button>`;
    html += `<button data-close="1">선물 고르기</button>`;
    html += '</div>';
    if (d.relation != null) html += `<div class="section-title">관계</div><div class="row"><div class="grow"><div class="sub">호감도 ${d.relation}</div></div></div>`;
    this.$('panel-body').innerHTML = html;
    this.$('panel-foot').innerHTML = '<span>주민은 당신이 실제로 한 일을 기억한다.</span>';
  }

  // ── 훔치기 ───────────────────────────────────────────────────────────────
  renderSteal() {
    const d = this.panelData;
    if (!d) return;
    this.$('panel-title').textContent = '훔치기 — ' + d.label;
    const risk = d.witnesses > 0 ? 'high' : d.risk;
    const texts = { low: '주변에 아무도 없다. 조용히 손을 뻗어 보자.', mid: '누군가 가까이 있다. 들킬 수 있다.', high: '여럿이 보고 있다. 거의 확실히 들킨다.' };
    let html = `<div class="risk ${risk}"><span class="dot"></span>${texts[risk] || texts.mid}</div>`;
    html += `<div class="row"><div class="grow"><div class="name">${d.targetName}</div><div class="sub">${d.desc || ''}</div></div><span class="price">${d.value ? d.value + 'G 상당' : ''}</span></div>`;
    html += '<div class="talk-actions" style="margin-top:14px">';
    html += `<button class="btn gold" data-msg='${JSON.stringify(d.msg)}'>훔치기</button>`;
    html += `<button data-close="1">그만두기</button>`;
    html += '</div>';
    html += '<div class="section-title">규칙</div><div class="row"><div class="grow"><div class="sub">들키면 경비가 쫓아오고 벌금을 낸다. 아무도 못 보면 아무도 모른다. — 주민들도 같은 규칙으로 훔친다.</div></div></div>';
    this.$('panel-body').innerHTML = html;
    this.$('panel-foot').innerHTML = `<span>은신 ${this.state.you.skills.stealth.toFixed(1)}</span><span>목격자 ${d.witnesses}명</span>`;
  }

  // ── 식사 ─────────────────────────────────────────────────────────────────
  renderEat() {
    const d = this.panelData;
    if (!d) return;
    this.$('panel-title').textContent = '식사 — ' + d.shopName;
    let html = '<div class="section-title">메뉴</div>';
    for (const it of d.items) {
      const def = this.defs.ITEMS[it.item];
      html += `<div class="row"><span style="font-size:18px">${def.icon}</span><div class="grow"><div class="name">${def.name}</div><div class="sub">배고픔 -${def.hunger || 20}${def.energy ? ` · 기력 +${def.energy}` : ''} · 재고 ${it.stock}</div></div><span class="price">${it.price}G</span><button ${it.stock ? '' : 'disabled'} data-msg='${JSON.stringify({ kind: 'eat', shop: d.shopId, item: it.item })}'>먹기</button></div>`;
    }
    this.$('panel-body').innerHTML = html;
    this.$('panel-foot').innerHTML = `<span>배고픔 ${this.state.you.hunger}</span><span>내 돈 ${this.money()}G</span>`;
  }

  // ── 직업 ─────────────────────────────────────────────────────────────────
  renderJobs() {
    const you = this.state.you;
    let html = '<div class="section-title">일자리</div>';
    for (const [k, j] of Object.entries(this.defs.JOBS)) {
      const on = you.job === k;
      html += `<div class="row"><span style="font-size:18px">${j.icon}</span><div class="grow"><div class="name">${j.name}</div><div class="sub">${j.desc} · 하루 임금 ${j.wage}G</div></div><button ${on ? 'disabled' : ''} class="btn ${on ? '' : 'gold'}" data-msg='${JSON.stringify({ kind: 'job', job: k })}'>${on ? '현재 직업' : '맡기'}</button></div>`;
    }
    this.$('panel-body').innerHTML = html;
    this.$('panel-foot').innerHTML = '<span>일자리는 하나만 가질 수 있다. 작업 자체는 누구나 할 수 있다.</span>';
  }

  renderNews() {
    const news = (this.state.news || []);
    let html = '<div class="section-title">마을 게시판</div>';
    html += news.length ? news.map((n) => `<div class="row"><div class="grow"><div class="name">${escapeHtml(n.title)}</div><div class="sub">${escapeHtml(n.text)} · ${n.day}일차 ${String(n.hour).padStart(2, '0')}시</div></div></div>`).join('') : '<div class="empty">아직 소식이 없다.</div>';
    this.$('panel-body').innerHTML = html;
  }

  renderBank() {
    const you = this.state.you;
    this.$('panel-body').innerHTML = `
      <div class="stats"><div class="stat"><b>${you.money}G</b><span>소지금</span></div><div class="stat"><b>${you.bank || 0}G</b><span>예금</span></div></div>
      <div class="section-title">예금 · 출금</div>
      <div class="talk-actions">
        <button data-msg='{"kind":"bank","op":"deposit","amount":50}'>50G 예금</button>
        <button data-msg='{"kind":"bank","op":"deposit","amount":200}'>200G 예금</button>
        <button data-msg='{"kind":"bank","op":"withdraw","amount":50}'>50G 출금</button>
        <button data-msg='{"kind":"bank","op":"withdraw","amount":200}'>200G 출금</button>
      </div>`;
    this.$('panel-foot').innerHTML = '<span>예금은 경비에게 벌금을 낼 때도 지켜진다.</span>';
  }

  renderHelp() {
    const sens = this.look ? this.look.get() : 1;
    this.$('panel-body').innerHTML = `
      <div class="section-title">조작</div>
      <div class="row"><div class="grow"><div class="name">PC</div><div class="sub">WASD 이동 · 마우스 시점 · E 상호작용 · Shift 달리기 · Ctrl 몸 낮추기 · I 가방 · J 일지 · M 지도 · T 대화 · F 횃불 · Esc 닫기</div></div></div>
      <div class="row"><div class="grow"><div class="name">모바일</div><div class="sub">왼쪽 조이스틱 이동 · 화면을 어디든 밀면 시점 회전(버튼 위 제외) · E 상호작용 · 나머지 버튼은 오른쪽 아래</div></div></div>
      <div class="section-title">화면 감도</div>
      <div class="row sens-row">
        <div class="grow"><div class="name">시점 회전</div><div class="sub" id="sens-val">${sensLabel(sens)}</div></div>
        <input id="look-sens" type="range" min="0.4" max="2.4" step="0.05" value="${sens}" aria-label="화면 감도">
        <button data-sens-reset="1">기본</button>
      </div>
      <div class="row"><div class="grow"><div class="sub">오른쪽으로 갈수록 손을 조금만 밀어도 시야가 빨리 돈다. 폰에 저장되어 다음에도 그대로 적용된다.</div></div></div>
      <div class="section-title">살아 있는 마을</div>
      <div class="row"><div class="grow"><div class="sub">주민들은 각자 집과 직업이 있고, 아침에 일하러 나가고 밤에 돌아간다. 물건을 사고팔며, 배고프면 여관에서 먹는다. 남의 물건을 훔치면 목격자 기억에 남고 경비가 쫓아온다.</div></div></div>
      <div class="section-title">숨겨진 것</div>
      <div class="row"><div class="grow"><div class="sub">마을에는 지도에 없는 장소가 여섯 곳 있다. 우물, 폐광, 숲, 대장간 뒤, 호숫가, 그리고 낡은 수로. 발견하면 히든 직업과 칭호가 열린다.</div></div></div>
      <div class="section-title">경제</div>
      <div class="row"><div class="grow"><div class="sub">원재료 → 가공 → 상점 진열로 이어진다. 재고가 적으면 값이 오르고 넘치면 내린다. 주민들도 같은 가격에 사고판다.</div></div></div>`;
    this.bindSens();
  }

  /* 화면 감도 슬라이더 — 패널을 다시 그릴 때마다 새로 묶는다 */
  bindSens() {
    const slider = this.$('look-sens');
    if (!slider || !this.look) return;
    slider.value = this.look.get();
    slider.addEventListener('input', () => {
      const v = this.look.set(slider.value);
      const label = this.$('sens-val');
      if (label) label.textContent = sensLabel(v);
    });
    const reset = this.$('panel-body').querySelector('[data-sens-reset]');
    if (reset) reset.addEventListener('click', () => {
      const v = this.look.set(1);
      slider.value = v;
      this.$('sens-val').textContent = sensLabel(v);
    });
  }

  refreshSensLabel() {
    const label = this.$('sens-val');
    const slider = this.$('look-sens');
    if (!this.look) return;
    if (slider) slider.value = this.look.get();
    if (label) label.textContent = sensLabel(this.look.get());
  }

  // ── 숨은 곳 / 상자 ────────────────────────────────────────────────────────
  renderHidden() {
    const d = this.panelData;
    if (!d) return;
    this.$('panel-title').textContent = d.name;
    this.$('panel-body').innerHTML = `
      <div class="talk-lines"><div class="talk-line">${escapeHtml(d.text)}</div></div>
      <div class="talk-actions">
        ${d.canEnter ? `<button class="btn gold" data-msg='${JSON.stringify({ kind: 'discover', id: d.id })}'>들어가 본다</button>` : ''}
        <button data-close="1">물러난다</button>
      </div>`;
    this.$('panel-foot').innerHTML = '<span>발견하면 히든 직업 · 칭호 · 특별한 거래가 열린다.</span>';
  }

  renderChest() {
    const d = this.panelData;
    if (!d) return;
    this.$('panel-title').textContent = '낡은 상자';
    this.$('panel-body').innerHTML = `
      <div class="risk mid"><span class="dot"></span>상자는 잠겨 있다. 누가 보고 있을지 모른다.</div>
      <div class="talk-actions"><button class="btn gold" data-msg='${JSON.stringify({ kind: 'steal', target: 'chest', building: d.building })}'>열어 본다</button><button data-close="1">그만둔다</button></div>`;
  }

  // ── 서버 응답 ─────────────────────────────────────────────────────────────
  onAck(res) {
    if (res.kind === 'shop' && res.shop) { this.panelData = { shop: res.shop, buy: res.buy, sell: res.sell }; this.open('shop'); }
    if (res.kind === 'buy' || res.kind === 'sell') {
      if (res.shop) this.panelData = { shop: res.shop.shop, buy: res.shop.buy, sell: res.shop.sell };
      if (this.panel === 'shop') this.renderShop();
    }
    if (res.kind === 'talk' && res.ok) { this.panelData = { npc: res.npc, lines: res.lines, relation: res.relation }; this.open('talk'); }
    if (res.kind === 'steal') {
      this.close();
    }
    if (res.kind === 'discover' && res.ok) this.close();
    if (res.msg && (res.kind === 'buy' || res.kind === 'sell' || res.kind === 'work' || res.kind === 'craft' || res.kind === 'eat' || res.kind === 'bank')) {
      // 결과는 토스트로도 보여 준다
      this.toast({ type: res.ok ? '' : 'crime', icon: res.ok ? '✓' : '✕', title: res.ok ? '완료' : '실패', text: res.msg });
    }
  }
}

function sensLabel(v) {
  const n = Math.round((Number(v) || 1) * 100) / 100;
  const mark = n < 0.75 ? '느리게' : n < 1.25 ? '기본' : n < 1.75 ? '빠르게' : '아주 빠르게';
  return `${n.toFixed(2)}× · ${mark}`;
}

export function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
