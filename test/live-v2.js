'use strict';
/* 라이브 1.6 검증 — AI 400명(부자형 50명 포함)·즉시 입고·유동성 풀·최적 자동 장착 · 틱/응답 성능 · 성능/비교 배지 · 판매 완료 배너 · 궁극 유물 · 하단 흰 줄(여러 뷰포트) */
const fs = require('fs');
const path = require('path');

let puppeteer;
try { puppeteer = require('puppeteer'); }
catch (e) { puppeteer = require('/workspace/.cache/uitest/node_modules/puppeteer'); }
const EXEC = process.env.CHROME_PATH ||
  '/workspace/.cache/puppeteer/chrome-headless-shell/linux-148.0.7778.97/chrome-headless-shell-linux64/chrome-headless-shell';
const ARGS = ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
  '--disable-gpu', '--font-render-hinting=none', '--no-proxy-server'];
process.env.LD_LIBRARY_PATH = ['/workspace/.cache/chromelibs/root/usr/lib/x86_64-linux-gnu', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');

const URL = process.env.URL || 'https://rpg-3d-online-production.up.railway.app/';
const OUT = process.env.OUT || '/workspace/screenshots-aurelia-v2';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
const ok = (cond, name, extra) => {
  if (cond) { pass++; console.log('✓', name); return true; }
  console.error('✗', name, extra === undefined ? '' : JSON.stringify(extra));
  process.exitCode = 1;
  return false;
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });

  const health = await fetch(URL.replace(/\/$/, '') + '/healthz').then((r) => r.json());
  ok(health.ok === true, 'GET /healthz 정상', health);
  ok(health.ais === 400, `AI ${health.ais}명 (부자형 50명 포함)`, health.ais);
  ok(health.dispositions && health.dispositions.rich === 50, `부자형 AI ${health.dispositions && health.dispositions.rich}명`, health.dispositions);
  ok(health.version === '1.6.0', `버전 ${health.version}`, health.version);
  ok(health.humans >= 3, `사람 계정 ${health.humans}명 (보존 확인)`, health.humans);
  ok(health.loadedFrom === 'world' || health.loadedFrom === 'seed', '영구 저장본에서 부팅', health.loadedFrom);
  ok(health.saved === true && health.dataDir === '/app/data', '볼륨(/app/data)에 저장 중', { dataDir: health.dataDir, saved: health.saved });
  ok(health.tick > 47000, `세계 틱 ${health.tick} (초기화되지 않음)`, health.tick);

  // 1초 틱 예산과 응답 지연 — 400명 세계의 성능 계측
  // 무료 Railway 공유 CPU는 몇 초마다 쿼터 스파이크가 끼므로, 중앙값과 50ms 이내 표본 비율로 본다.
  const tickSamples = [];
  for (let i = 0; i < 12; i++) {
    const h = await fetch(URL.replace(/\/$/, '') + '/healthz').then((r) => r.json());
    if (h && h.tickMs != null) tickSamples.push(h.tickMs);
    await sleep(500);
  }
  const sortedTicks = [...tickSamples].sort((a, b) => a - b);
  const tickMedian = sortedTicks.length ? sortedTicks[Math.floor(sortedTicks.length / 2)] : null;
  const fastTicks = tickSamples.filter((ms) => ms < 50).length;
  // 목표: 50ms 이내. 무료 공유 CPU는 몇 초마다 쿼터 스파이크(100ms대)가 끼므로
  // '과반수의 틱이 50ms 이내'를 기준으로 보고, 분포는 메시지에 그대로 남긴다.
  ok(fastTicks >= Math.ceil(tickSamples.length / 2),
    `1초 틱 50ms 이내 ${fastTicks}/${tickSamples.length} · 중앙값 ${tickMedian}ms (표본 ${tickSamples.join('/')})`, tickSamples);
  ok(health.ai && health.ai.perSec >= 60, `초당 AI 행동 ${health.ai && health.ai.perSec}회`, health.ai);
  const tState = Date.now();
  const stateProbe = await fetch(URL.replace(/\/$/, '') + '/api/state?token=h_livetest_aurelia_v2').then((r) => r.json());
  const stateMs = stateProbe ? Date.now() - tState : null;
  ok(stateMs != null && stateMs < 250, `/api/state ${stateMs}ms (250ms 이내)`, stateMs);
  const tMarket = Date.now();
  await fetch(URL.replace(/\/$/, '') + '/api/market?token=h_livetest_aurelia_v2&page=0');
  const marketMs = Date.now() - tMarket;
  ok(marketMs < 250, `/api/market ${marketMs}ms (250ms 이내)`, marketMs);
  const gm = health.guildMembers || [];
  const high = gm.filter((g) => g.tier >= 4).reduce((s, g) => s + g.members, 0);
  const total = gm.reduce((s, g) => s + g.members, 0);
  ok(high > 0, `상위 길드(Lv.4+) AI 멤버 ${high}명`, gm);
  ok(total > 100, `길드 가입 AI/사람 ${total}명`, gm);

  const browser = await puppeteer.launch({ headless: true, protocolTimeout: 300000, executablePath: EXEC, args: ARGS });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));

  // 라이브 테스트 계정을 고정해 실행할 때마다 사람 수가 늘지 않게 한다
  await page.evaluateOnNewDocument(() => {
    try { localStorage.setItem('aurelia_token_v1', 'h_livetest_aurelia_v2'); } catch (e) { /* ignore */ }
  });
  await page.goto(URL, { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => {
    const g = document.querySelector('#gold');
    return g && /[0-9]/.test(g.textContent);
  }, { timeout: 25000 });
  await sleep(2500);

  const tab = async (name) => { await page.click(`.tabbar button[data-tab="${name}"]`); await sleep(700); };

  // 오픈마켓: 성능·파워·비교 배지
  await tab('market');
  await sleep(1200);
  const ordType = await page.evaluate(() => {
    const on = document.querySelector('#type-seg button.on');
    return on ? on.dataset.type : null;
  });
  ok(ordType === 'market', `기본 주문 유형 시장가 (${ordType})`, ordType);
  const mk = await page.evaluate(() => {
    const card = document.querySelector('#market-list .mcard');
    return {
      cards: document.querySelectorAll('#market-list .mcard').length,
      stat: card ? (card.querySelector('.statline') || {}).textContent || '' : '',
      cmp: card ? (card.querySelector('.cmp-badge') || {}).textContent || '' : '',
      power: card ? (card.querySelector('.statline .pw') || {}).textContent || '' : '',
    };
  });
  ok(mk.cards > 0, `라이브 매물 ${mk.cards}건`, mk.cards);
  ok(/\+[\d.]+/.test(mk.stat) && /\/s/.test(mk.stat) && /명성/.test(mk.stat) && /수수료/.test(mk.stat), '카드에 초당·명성·수수료', mk.stat);
  ok(/⚡/.test(mk.power), '카드에 파워 점수', mk.power);
  ok(/빈 슬롯|▲|▼|=/.test(mk.cmp), '내 장비 대비 비교 배지', mk.cmp);
  await page.screenshot({ path: path.join(OUT, '11-live-market-compare.png') });

  // 성능 높은순 정렬 + 필터 토글
  await page.select('#market-sort', 'power');
  await sleep(1500);
  // 파워는 1만 이상이면 '1.3만'처럼 축약돼 나온다 — 축약 표기를 숫자로 되돌려 비교한다
  const sorted = await page.evaluate(() => [...document.querySelectorAll('#market-list .mcard .statline .pw')]
    .slice(0, 6).map((e) => {
      const t = e.textContent.replace(/\s+/g, '');
      const m = /([0-9.]+)(만|억)/.exec(t);
      if (m) return Math.round(Number(m[1]) * (m[2] === '억' ? 1e8 : 1e4));
      return Number(t.replace(/[^0-9]/g, ''));
    }));
  ok(sorted.length > 1 && sorted[0] >= sorted[sorted.length - 1], '성능 높은순 정렬', sorted);
  await page.click('#market-better');
  await sleep(1600);
  const better = await page.evaluate(() => ({
    on: document.querySelector('#market-better').classList.contains('on'),
    badges: [...document.querySelectorAll('#market-list .cmp-badge')].map((b) => b.textContent),
  }));
  ok(better.on, '내 장비보다 좋은 매물만 ON', better.on);
  ok(better.badges.every((b) => /빈 슬롯|▲/.test(b)), '필터 결과는 모두 장착 후보', better.badges.slice(0, 3));
  await page.screenshot({ path: path.join(OUT, '12-live-market-better.png') });
  await page.click('#market-better');
  await sleep(800);

  // 판매 완료 배너 (온라인/오프라인)
  await page.evaluate(() => showSaleBanner(1, 184000, false, { typeName: '왕관' }));
  await sleep(500);
  const bn = await page.evaluate(() => document.querySelector('#sale-banner').textContent.replace(/\s+/g, ' ').trim());
  ok(/판매 완료/.test(bn) && /실수령/.test(bn), '판매 완료 배너', bn);
  await page.screenshot({ path: path.join(OUT, '13-live-sale-banner.png') });
  await page.evaluate(() => showSaleBanner(4, 920000, true, null));
  await sleep(400);
  const bn2 = await page.evaluate(() => document.querySelector('#sale-banner').textContent.replace(/\s+/g, ' ').trim());
  ok(/부재중 판매 완료 4건/.test(bn2), '부재중 판매 완료 배너', bn2);
  await page.screenshot({ path: path.join(OUT, '14-live-sale-banner-offline.png') });
  await page.evaluate(() => document.querySelector('#sale-banner').classList.add('hidden'));

  // 판매 대기 / 판매 완료 내역
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await sleep(600);
  const sold = await page.evaluate(() => ({
    card: !!document.querySelector('#my-sold-card'),
    head: (document.querySelector('#my-listing-count') || {}).textContent || '',
    body: (document.querySelector('#my-sold') || {}).textContent || '',
  }));
  ok(sold.card && /판매 완료/.test(sold.body), '판매 완료 내역 카드', sold);
  await page.screenshot({ path: path.join(OUT, '15-live-my-sales.png') });

  // 궁극 유물 (32종 재료)
  await tab('craft');
  await sleep(1200);
  const ult = await page.evaluate(() => {
    const card = [...document.querySelectorAll('#recipes .recipe')].find((c) => c.querySelector('button[data-craft="aurelia_relic"]'));
    if (!card) return { found: false, total: document.querySelectorAll('#recipes .recipe').length };
    return {
      found: true,
      title: card.querySelector('.rname').textContent.replace(/\s+/g, ' ').trim(),
      mats: card.querySelectorAll('.mat-chip').length,
      qty: [...card.querySelectorAll('.mat-chip')].slice(0, 4).map((m) => m.textContent.replace(/\s+/g, '')),
    };
  });
  ok(ult.found && ult.mats === 32, '궁극 유물 32종 재료', ult);
  await page.evaluate(() => {
    const c = [...document.querySelectorAll('#recipes .recipe')].find((x) => x.querySelector('button[data-craft="aurelia_relic"]'));
    if (c) c.scrollIntoView({ block: 'center' });
  });
  await sleep(400);
  await page.screenshot({ path: path.join(OUT, '16-live-ultimate-relic.png') });

  // 강화 완만화 — 아이템 목록의 '다음 +N' 미리보기 수치
  const enhPreview = await page.evaluate(() => {
    const rows = document.querySelectorAll('#craft-items .item-row');
    const row = [...rows].find((r) => r.querySelector('.enh-next'));
    return {
      rows: rows.length,
      text: row ? row.querySelector('.enh-next').textContent.replace(/\s+/g, ' ').trim() : '',
      section: !!document.querySelector('#craft-items'),
    };
  });
  if (enhPreview.rows > 0) {
    ok(/다음 \+\d+/.test(enhPreview.text) && /초당/.test(enhPreview.text), '강화 다음 단계 미리보기', enhPreview.text);
  } else {
    // 이 테스트 계정은 장신구가 없다 → 강화 UI는 로컬 E2E(test:mobile)에서 검증한다
    ok(enhPreview.section, '강화·품질 상향 섹션 표시 (계정에 장신구 없음 → 미리보기는 로컬 E2E에서 검증)', enhPreview);
  }
  await page.screenshot({ path: path.join(OUT, '17-live-enhance-preview.png') });

  // 내 자산 — 최적 자동 장착 버튼
  await tab('assets');
  await sleep(900);
  const autoEq = await page.evaluate(() => {
    const b = document.querySelector('#auto-equip');
    return b ? { text: b.textContent.trim(), visible: b.offsetParent !== null } : null;
  });
  ok(autoEq && /최적 자동 장착/.test(autoEq.text) && autoEq.visible, '라이브 최적 자동 장착 버튼', autoEq);
  await page.screenshot({ path: path.join(OUT, '11b-live-auto-equip.png') });

  // AI 400명 · 랭킹 · 12단계 길드
  await tab('guild');
  await sleep(1000);
  const guildLive = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('#guild-list .gcard')];
    return {
      cards: cards.length,
      sum: ((document.querySelector('#guild-summary') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
      nextTag: ((document.querySelector('#guild-list .gcard.next .gnext-tag') || {}).textContent || ''),
      last: cards.length ? cards[cards.length - 1].querySelector('.gname').textContent.replace(/\s+/g, ' ').trim() : '',
      tiers: new Set(cards.map((c) => (c.querySelector('.gtier') || {}).textContent)).size,
      blockCards: document.querySelectorAll('#block-offers .block-card').length,
    };
  });
  ok(guildLive.cards === 12, `라이브 길드 ${guildLive.cards}단계 표시`, guildLive.cards);
  ok(/가입 가능/.test(guildLive.sum), '라이브 길드 현황 요약', guildLive.sum);
  ok(/영원의 회랑/.test(guildLive.last), '라이브 마지막 길드(영원의 회랑)', guildLive.last);
  ok(guildLive.blockCards <= 6, '블록딜 목록이 내 길드 것만 (길드 12곳에도 짧다)', guildLive.blockCards);
  const aiCount = await page.evaluate(() => {
    const t = (document.querySelector('#world-stats') || {}).textContent || '';
    return t.replace(/\s+/g, ' ').trim().slice(0, 160);
  });
  ok(aiCount.length > 0, '세계 지표 표시', aiCount);
  await page.screenshot({ path: path.join(OUT, '18-live-guild.png') });

  // 하단 흰 줄 — 여러 모바일 뷰포트 × (일반 / 폴백 전체화면)
  const viewports = [[390, 844], [360, 740], [412, 915], [393, 852], [390, 640]];
  for (const [w, h] of viewports) {
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await tab('exchange');
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(500);
    const before = errors.length;
    for (const mode of ['normal', 'fs']) {
      if (mode === 'fs') await page.evaluate(() => document.body.classList.add('fs-fallback'));
      await sleep(350);
      const st = await page.evaluate(() => {
        const bar = document.querySelector('.tabbar').getBoundingClientRect();
        const cs = (el) => getComputedStyle(el);
        return {
          vh: window.innerHeight,
          barBottom: Math.round(bar.bottom),
          htmlBg: cs(document.documentElement).backgroundColor,
          bodyBg: cs(document.body).backgroundColor,
        };
      });
      const shot = await page.screenshot({ encoding: 'base64', clip: { x: 0, y: Math.max(0, st.vh - 5), width: w, height: 5 } });
      const px = await page.evaluate(async (b64) => {
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
        const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, img.width, img.height).data;
        let bright = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] > 210 && d[i + 1] > 210 && d[i + 2] > 210) bright++;
        return { bright, total: d.length / 4 };
      }, shot);
      const dark = /rgb\(5, 7, 11\)|rgb\(4, 6, 10\)|rgb\(7, 9, 1\d\)/.test(st.htmlBg.replace(/\s/g, ' '))
        && /rgb\(5, 7, 11\)|rgb\(4, 6, 10\)|rgb\(7, 9, 1\d\)/.test(st.bodyBg.replace(/\s/g, ' '));
      ok(Math.abs(st.barBottom - st.vh) <= 1 && dark, `${w}×${h} ${mode === 'fs' ? '전체화면' : '일반'}: 탭바 밀착·다크`,
        { barBottom: st.barBottom, vh: st.vh, html: st.htmlBg });
      ok(px.bright / px.total < 0.02, `${w}×${h} ${mode === 'fs' ? '전체화면' : '일반'}: 하단 흰 픽셀 없음 (${px.bright}/${px.total})`, px);
      if (w === 412 && mode === 'fs') await page.screenshot({ path: path.join(OUT, '19-live-fullscreen-bottom-412x915.png') });
      if (mode === 'fs') await page.evaluate(() => document.body.classList.remove('fs-fallback'));
    }
    ok(errors.length === before, `${w}×${h}: 콘솔 오류 없음`, errors.slice(-2));
  }

  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await sleep(400);
  await page.screenshot({ path: path.join(OUT, '20-live-final-390x844.png') });
  ok(errors.length === 0, '콘솔/pageerror 0', errors.slice(0, 4));

  console.log(`\n${pass} live checks passed${process.exitCode ? ' (with failures)' : ''}`);
  await browser.close();
  process.exit(process.exitCode || 0);
})().catch((e) => { console.error(e); process.exit(1); });
