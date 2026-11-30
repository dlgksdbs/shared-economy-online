'use strict';
/* 라이브 배포 검증 — /healthz · 390×844 실브라우저 · 실제 매수/제작 화면 */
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
const OUT = process.env.OUT || '/workspace/screenshots-aurelia-live';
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

  // 1) health
  const health = await fetch(URL.replace(/\/$/, '') + '/healthz').then((r) => r.json());
  ok(health.ok === true && health.name === 'aurelia-exchange', 'GET /healthz 정상', health);
  ok(health.players >= 30, 'AI 참가자 30명 이상', health.players);
  ok(health.tick > 0, '서버 경제 루프 가동', health.tick);
  ok(health.listings > 0 && health.openOrders > 0, '오픈마켓/호가창 데이터 존재', { listings: health.listings, openOrders: health.openOrders });

  const browser = await puppeteer.launch({ headless: true, protocolTimeout: 300000, executablePath: EXEC, args: ARGS });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));

  await page.evaluateOnNewDocument(() => {
    try { localStorage.setItem('aurelia_token_v1', 'h_livetest_aurelia_smoke'); } catch (e) { /* ignore */ }
  });
  await page.goto(URL, { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => {
    const g = document.querySelector('#gold');
    return g && /[0-9]/.test(g.textContent);
  }, { timeout: 20000 });
  await sleep(2500);

  ok(await page.$eval('#live-text', (e) => e.textContent) === 'LIVE', 'WebSocket LIVE 연결');
  const gold = Number((await page.$eval('#gold', (e) => e.textContent)).replace(/[^0-9]/g, ''));
  ok(gold >= 300000, '초기 골드 300,000', gold);

  // 실시간 체결/호가 확인
  const marketState = await page.evaluate(() => ({
    asks: document.querySelectorAll('#asks .book-row').length,
    bids: document.querySelectorAll('#bids .book-row').length,
    feed: document.querySelectorAll('#trade-feed .feed-row').length,
    chartPixels: (() => { const c = document.querySelector('#chart'); return c ? c.width : 0; })(),
  }));
  ok(marketState.asks > 0 && marketState.bids > 0, '공유 호가창 표시', marketState);
  ok(marketState.feed > 0, '실시간 체결 피드 표시', marketState.feed);

  await page.screenshot({ path: path.join(OUT, '01-live-exchange.png') });

  // 실제 매수 1건
  await page.click('#order-qty');
  await page.type('#order-qty', '40');
  await page.evaluate(() => document.querySelector('#order-submit').scrollIntoView({ block: 'center' }));
  await sleep(200);
  await page.click('#order-submit');
  await sleep(1500);
  const toast = await page.$eval('#toast', (e) => e.textContent);
  ok(/체결|접수|입고 완료/.test(toast), '라이브 매수 주문 처리', toast);

  // 마켓/제작/자산/길드 스크린샷
  for (const [i, t] of ['market', 'craft', 'assets', 'guild'].entries()) {
    await page.click(`.tabbar button[data-tab="${t}"]`);
    await sleep(900);
    await page.screenshot({ path: path.join(OUT, `0${i + 2}-live-${t}.png`) });
  }

  const listingCount = await page.$$eval('#market-list .mcard', (r) => r.length);
  ok(listingCount > 0, '오픈마켓 매물 표시', listingCount);
  const rankRows = await page.$$eval('#rankings .rank-row', (r) => r.length);
  ok(rankRows >= 8, 'AI 랭킹 표시', rankRows);
  const aiLog = await page.$$eval('#ai-log .feed-row', (r) => r.length);
  ok(aiLog > 0, 'AI 동향 표시', aiLog);

  const layout = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  ok(layout.sw <= layout.iw + 1, '390px 가로 스크롤 없음', layout);

  // 전체화면 토글 ⛶
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(300);
  await page.click('#fs-btn');
  await sleep(700);
  const fsOn = await page.evaluate(() => ({
    api: !!document.fullscreenElement,
    cls: document.body.classList.contains('fs-fallback'),
    on: document.querySelector('#fs-btn').classList.contains('on'),
    icon: document.querySelector('#fs-btn').textContent.trim(),
  }));
  ok((fsOn.api || fsOn.cls) && fsOn.on && fsOn.icon === '⤢', '전체화면 버튼 ON (API 또는 폴백)', fsOn);
  await page.click('#fs-btn');
  await sleep(700);
  const fsOff = await page.evaluate(() => ({
    api: !!document.fullscreenElement,
    cls: document.body.classList.contains('fs-fallback'),
    on: document.querySelector('#fs-btn').classList.contains('on'),
    icon: document.querySelector('#fs-btn').textContent.trim(),
  }));
  ok(!fsOff.api && !fsOff.cls && !fsOff.on && fsOff.icon === '⛶', '전체화면 버튼 OFF', fsOff);

  ok(errors.length === 0, '콘솔 오류 0', errors.slice(0, 5));

  console.log(`\n${pass} live checks passed${process.exitCode ? ' (with failures)' : ''}`);
  await browser.close();
  process.exit(process.exitCode || 0);
})().catch((e) => { console.error(e); process.exit(1); });
