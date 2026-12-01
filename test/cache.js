'use strict';
/* AURELIA — 캐시 무효화 회귀 테스트
   "index.html 만 새로 받고 css·js 는 옛 캐시를 쓰는" 사고를 막는다.
   1) 서버 응답 헤더: html/css/js 전부 no-store
   2) index.html 이 참조하는 에셋 URL 에 unpkg 고유 버전(?v=...)이 붙는지
   3) 옛 캐시를 데운 브라우저로 열어도 새 버전을 200 으로 받고, 세그먼트·바텀시트·차트가 정상인지 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'aurelia-cache-'));
process.env.DATA_DIR = DATA_DIR;
process.env.PORT = process.env.PORT || '3131';

let puppeteer;
try { puppeteer = require('puppeteer'); }
catch (e) { puppeteer = require('/workspace/.cache/uitest/node_modules/puppeteer'); }
const EXEC = process.env.CHROME_PATH ||
  '/workspace/.cache/puppeteer/chrome-headless-shell/linux-148.0.7778.97/chrome-headless-shell-linux64/chrome-headless-shell';
const ARGS = ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
  '--disable-gpu', '--font-render-hinting=none', '--no-proxy-server'];
process.env.LD_LIBRARY_PATH = ['/workspace/.cache/chromelibs/root/usr/lib/x86_64-linux-gnu', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');

const BASE = `http://127.0.0.1:${process.env.PORT}`;
const OUT = process.env.OUT || '/workspace/screenshots-aurelia-cache-2026-11-30';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
let failed = 0;
const ok = (cond, name, extra) => {
  if (cond) { pass++; console.log('✓', name); return true; }
  failed++;
  console.error('✗', name, extra === undefined ? '' : JSON.stringify(extra));
  return false;
};

(async () => {
  const srv = require('../server.js');
  if (srv.world) srv.world.advance = () => {};
  await sleep(600);
  fs.mkdirSync(OUT, { recursive: true });

  const noStore = (h) => {
    const cc = String(h.get('cache-control') || '').toLowerCase();
    return ['no-store', 'no-cache', 'must-revalidate', 'proxy-revalidate'].every((t) => cc.includes(t));
  };

  // ── 1. index.html 헤더·에셋 버전 ──
  const root = await fetch(`${BASE}/`);
  const html = await root.text();
  ok(root.status === 200, 'GET / 200', root.status);
  ok(noStore(root.headers), 'GET / cache-control: no-store 계열', root.headers.get('cache-control'));
  ok(String(root.headers.get('pragma') || '').toLowerCase() === 'no-cache', 'GET / Pragma: no-cache', root.headers.get('pragma'));
  ok(String(root.headers.get('expires')) === '0', 'GET / Expires: 0', root.headers.get('expires'));
  ok(!html.includes('__ASSET_VERSION__'), 'index.html 에 버전 placeholder 잔여 없음');

  const cssUrl = (html.match(/href="(style\.css\?v=[^"]+)"/) || [])[1];
  const jsUrl = (html.match(/src="(app\.js\?v=[^"]+)"/) || [])[1];
  ok(!!cssUrl && /^style\.css\?v=[^&]+$/.test(cssUrl), 'style.css 에 버전 쿼리', cssUrl);
  ok(!!jsUrl, 'app.js 에 버전 쿼리', jsUrl);
  const vCss = (cssUrl || '').split('?v=')[1];
  const vJs = (jsUrl || '').split('?v=')[1];
  ok(!!vCss && vCss === vJs && /^b[0-9a-f]{12}$/.test(vCss), 'css·js 동일한 고유 버전', { vCss, vJs });

  // ── 2. 버전 붙은 정적 파일·원본 경로 모두 no-store 200 ──
  for (const [label, url] of [['style.css?v=', cssUrl], ['app.js?v=', jsUrl], ['style.css', 'style.css'], ['app.js', 'app.js']]) {
    const r = await fetch(`${BASE}/${url}`);
    const body = await r.text();
    ok(r.status === 200 && body.length > 1000, `GET /${label} 200 (본문 ${body.length}B)`, r.status);
    ok(noStore(r.headers), `GET /${label} no-store`, r.headers.get('cache-control'));
    ok(!r.headers.get('etag'), `GET /${label} etag 없음(304 방지)`, r.headers.get('etag'));
  }

  const av = await fetch(`${BASE}/asset-version`).then((r) => r.json());
  ok(av.ok && av.assetVersion === vCss, '/asset-version 버전 일치', av);
  const health = await fetch(`${BASE}/healthz`).then((r) => r.json());
  ok(health.assetVersion === vCss, '/healthz 에 assetVersion 노출', health.assetVersion);

  // ── 3. 옛 캐시 흉내: 조건부 요청(If-None-Match/If-Modified-Since)에도 304 를 주지 않는다 ──
  for (const target of ['', 'style.css', 'app.js', cssUrl, jsUrl]) {
    const r = await fetch(`${BASE}/${target}`, {
      headers: { 'If-None-Match': 'W/"914e-1a22af50370"', 'If-Modified-Since': 'Mon, 30 Nov 2026 05:37:10 GMT' },
    });
    ok(r.status === 200, `조건부 요청 /${target} → 200 (304 아님)`, r.status);
    await r.text();
  }

  // ── 4. 남은 Service Worker 청소용 sw.js ──
  const sw = await fetch(`${BASE}/sw.js`);
  const swBody = await sw.text();
  ok(sw.status === 200 && /unregister/.test(swBody) && /caches\.keys/.test(swBody), 'sw.js 자기해제 스크립트', sw.status);
  ok(noStore(sw.headers), 'sw.js no-store', sw.headers.get('cache-control'));

  const nf = await fetch(`${BASE}/nope.css`);
  ok(nf.status === 404 && noStore(nf.headers), '404 에도 no-store', nf.status);
  await nf.text();

  // ── 5. 옛 캐시를 데운 브라우저(폰 412×915)로 실제 렌더 확인 ──
  const browser = await puppeteer.launch({ headless: true, protocolTimeout: 300000, executablePath: EXEC, args: ARGS });
  const page = await browser.newPage();
  await page.setViewport({ width: 412, height: 915, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
  const assetReqs = [];
  page.on('request', (r) => {
    const u = r.url();
    if (/\.(css|js)(\?|$)/.test(u) && !/\/api\//.test(u)) assetReqs.push(u.replace(BASE, ''));
  });
  const assetRes = [];
  page.on('response', (r) => {
    const u = r.url();
    if (/\.(css|js)(\?|$)/.test(u) && !/\/api\//.test(u)) assetRes.push({ url: u.replace(BASE, ''), status: r.status(), cc: r.headers()['cache-control'] || '' });
  });

  // 옛 배포처럼 캐시 없는 URL 로 먼저 받아 브라우저 캐시를 데운다
  await page.goto(`${BASE}/style.css`, { waitUntil: 'load' });
  await page.goto(`${BASE}/app.js`, { waitUntil: 'load' });

  await page.goto(`${BASE}/`, { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => {
    const g = document.querySelector('#gold');
    return g && /[0-9]/.test(g.textContent);
  }, { timeout: 20000 });
  await sleep(2200);

  ok(assetReqs.some((u) => /^\/?style\.css\?v=/.test(u)) && assetReqs.some((u) => /^\/?app\.js\?v=/.test(u)),
    '페이지가 버전 쿼리로 css·js 요청', assetReqs);
  const versioned = assetRes.filter((a) => /\?v=/.test(a.url));
  ok(versioned.length >= 2 && versioned.every((a) => a.status === 200), '버전 쿼리 에셋 모두 200', versioned);
  ok(versioned.every((a) => /no-store/.test(a.cc)), '버전 쿼리 에셋 응답도 no-store', versioned.map((a) => a.cc));

  const ui = await page.evaluate(() => {
    const seg = document.querySelector('.seg-tabs button');
    const sheet = document.querySelector('#sym-sheet');
    const chart = document.querySelector('#chart');
    const price = document.querySelector('#order-price');
    return {
      live: document.querySelector('#live-text').textContent,
      gold: document.querySelector('#gold').textContent,
      segBg: seg ? getComputedStyle(seg).backgroundColor : null,
      segColor: seg ? getComputedStyle(seg).color : null,
      segHeight: seg ? Math.round(seg.getBoundingClientRect().height) : 0,
      sheetPosition: sheet ? getComputedStyle(sheet).position : null,
      sheetHidden: sheet ? sheet.classList.contains('hidden') : null,
      sheetTop: sheet ? Math.round(sheet.getBoundingClientRect().top) : null,
      chartW: chart ? chart.width : 0,
      chartH: chart ? chart.height : 0,
      asks: document.querySelectorAll('#asks .book-row').length,
      bids: document.querySelectorAll('#bids .book-row').length,
      feed: document.querySelectorAll('#trade-feed .feed-row').length,
      price: price ? Number(price.value) : 0,
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    };
  });
  ok(ui.live === 'LIVE', 'WebSocket LIVE', ui.live);
  ok(/[1-9]/.test(ui.gold), '골드 표시(0 아님)', ui.gold);
  // 브라우저 기본 흰 버튼이면 background-color 가 rgb(239,239,239)/rgb(255,255,255) 이 된다
  ok(!/rgb\((255, 255, 255|239, 239, 239)\)/.test(String(ui.segBg)) && ui.segHeight > 0,
    '세그먼트 버튼이 앱 스타일(흰 기본버튼 아님)', { bg: ui.segBg, color: ui.segColor, h: ui.segHeight });
  ok(ui.sheetPosition === 'fixed' && ui.sheetHidden === true, '종목 바텀시트 fixed·기본 숨김', { pos: ui.sheetPosition, hidden: ui.sheetHidden });
  ok(ui.chartW > 0 && ui.chartH > 0, '차트 캔버스 크기 확보', { w: ui.chartW, h: ui.chartH });
  ok(ui.asks > 0 && ui.bids > 0, '호가창 표시(빈 칸 아님)', { asks: ui.asks, bids: ui.bids });
  // 최근 체결 탭으로 전환했을 때 피드가 채워지는지 (기본 탭은 호가)
  await page.evaluate(() => document.querySelector('#book-tabs [data-bk="trades"]').click());
  await sleep(600);
  const tradesView = await page.evaluate(() => {
    const v = document.querySelector('#trades-view');
    return { visible: v ? !v.classList.contains('hidden') : false, text: (v ? v.textContent : '').trim().slice(0, 40) };
  });
  const feedRows = await page.$$eval('#trade-feed .feed-row', (r) => r.length).catch(() => 0);
  // 로컬 새 세계는 거래가 없을 수 있다 — 그때는 빈 상태 안내가 뜨는지로 확인
  ok(tradesView.visible && (feedRows > 0 || /첫 거래/.test(tradesView.text)), '최근 체결 탭 렌더(행 또는 빈 상태)', { feedRows, tradesView });
  await page.evaluate(() => document.querySelector('#book-tabs [data-bk="book"]').click());
  await sleep(400);
  const typeOn = await page.evaluate(() => {
    const b = document.querySelector('#type-seg button.on');
    return b ? b.dataset.type : null;
  });
  ok(typeOn === 'market', '기본 주문 유형은 시장가(바로 체결)', typeOn);
  await page.evaluate(() => document.querySelector('#type-seg button[data-type="limit"]').click());
  await sleep(400);
  const limitPrice = await page.evaluate(() => Number((document.querySelector('#order-price') || {}).value || 0));
  ok(limitPrice > 0, '지정가 전환 시 기본 가격 채워짐(0 아님)', limitPrice);
  ok(ui.scrollW <= ui.innerW + 1, '가로 스크롤 없음', { sw: ui.scrollW, iw: ui.innerW });

  await page.screenshot({ path: path.join(OUT, '01-cache-fixed-top.png') });
  // 종목 바텀시트 열어 위치 확인
  await page.evaluate(() => document.querySelector('#symbol-bar').click());
  await sleep(500);
  const sheetOpen = await page.evaluate(() => {
    const s = document.querySelector('#sym-sheet');
    const card = s.querySelector('.sheet-card');
    const r = card.getBoundingClientRect();
    return { hidden: s.classList.contains('hidden'), pos: getComputedStyle(s).position, top: Math.round(r.top), bottom: Math.round(r.bottom), h: window.innerHeight };
  });
  ok(!sheetOpen.hidden && sheetOpen.pos === 'fixed' && sheetOpen.bottom <= sheetOpen.h + 2 && sheetOpen.top > sheetOpen.h * 0.1,
    '종목 시트 카드가 화면 하단에서 열림(페이지 바닥 아님)', sheetOpen);
  await page.screenshot({ path: path.join(OUT, '02-cache-sheet.png') });
  await page.keyboard.press('Escape').catch(() => {});

  ok(errors.length === 0, '콘솔 오류 0', errors.slice(0, 5));

  await browser.close();
  console.log(`\n${pass} cache checks passed${failed ? `, ${failed} failed` : ''}`);
  try { srv.server.close(); } catch (e) { /* ignore */ }
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
