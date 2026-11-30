'use strict';
/* 판매 완료 흐름 실증 — 한 계정이 장신구를 등록하고 다른 계정이 사면,
   판매자 화면에 '판매 완료' 배너·내역이 실제 데이터로 뜨는지 390×844로 캡처한다. */
const fs = require('fs');
const path = require('path');
const os = require('os');

let puppeteer;
try { puppeteer = require('puppeteer'); }
catch (e) { puppeteer = require('/workspace/.cache/uitest/node_modules/puppeteer'); }
const EXEC = process.env.CHROME_PATH ||
  '/workspace/.cache/puppeteer/chrome-headless-shell/linux-148.0.7778.97/chrome-headless-shell-linux64/chrome-headless-shell';
const ARGS = ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
  '--disable-gpu', '--font-render-hinting=none', '--no-proxy-server'];
process.env.LD_LIBRARY_PATH = ['/workspace/.cache/chromelibs/root/usr/lib/x86_64-linux-gnu', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');

const OUT = process.env.OUT || '/workspace/screenshots-aurelia-v2';
const PORT = Number(process.env.PORT || 3521);
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓', n); return true; } console.error('✗', n, x === undefined ? '' : JSON.stringify(x)); process.exitCode = 1; return false; };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurelia-sale-'));
  process.env.DATA_DIR = dataDir;
  process.env.PORT = String(PORT);
  const srv = require('../server.js');
  srv.world.advance = () => {}; // 결정적으로
  await sleep(500);

  const seller = 'h_sellertoken_1';
  const buyer = 'h_buyertoken_1';
  const st = await fetch(`${BASE}/api/state?token=${seller}`).then((r) => r.json());
  ok(!!st.me, '판매자 계정 생성', st.me && st.me.gold);
  await fetch(`${BASE}/api/state?token=${buyer}`);

  // 판매자: 재료 매수 → 반지 제작
  const ring = srv.world.constructor ? null : null;
  const C = require('../engine/config');
  const recipe = C.ITEM_TYPES.ring.recipe;
  const me = srv.world.createHuman(seller, '');
  for (const [k, q] of Object.entries(recipe)) me.inv[k] = (me.inv[k] || 0) + q;
  srv.world.dirty = true;
  const crafted = await fetch(`${BASE}/api/action`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: seller, action: 'craft', type: 'ring' }),
  }).then((r) => r.json());
  ok(crafted.ok, '반지 제작', crafted.item);

  const uid = crafted.item.uid;
  const listedPrice = 42000;
  const listed = await fetch(`${BASE}/api/action`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: seller, action: 'list', uid, price: listedPrice }),
  }).then((r) => r.json());
  ok(listed.ok, '오픈마켓 등록', listed.listing && listed.listing.id);

  const bought = await fetch(`${BASE}/api/action`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: buyer, action: 'buyListing', listingId: listed.listing.id }),
  }).then((r) => r.json());
  ok(bought.ok, '구매자 결제', bought.error);

  const after = await fetch(`${BASE}/api/state?token=${seller}`).then((r) => r.json());
  ok(after.me.sales.unseen === 1 && after.me.sales.history.length === 1, '판매자 스냅샷에 판매 완료 기록', after.me.sales);

  // 판매자 화면
  const browser = await puppeteer.launch({ headless: true, protocolTimeout: 120000, executablePath: EXEC, args: ARGS });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
  await page.evaluateOnNewDocument((tk) => { localStorage.setItem('aurelia_token_v1', tk); }, seller);
  await page.goto(BASE + '/', { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => { const g = document.querySelector('#gold'); return g && /[0-9]/.test(g.textContent); }, { timeout: 15000 });
  await sleep(2500);

  const banner = await page.evaluate(() => {
    const b = document.querySelector('#sale-banner');
    return { shown: b.classList.contains('show'), text: b.textContent.replace(/\s+/g, ' ').trim() };
  });
  ok(banner.shown && /부재중 판매 완료 1건/.test(banner.text), '부재중 판매 완료 배너(실데이터)', banner);
  await page.screenshot({ path: path.join(OUT, '30-local-sale-banner.png') });

  await page.click('.tabbar button[data-tab="market"]');
  await sleep(1200);
  // 배너를 닫고 판매 완료 내역 카드만 보이게 캡처
  await page.evaluate(() => { const b = document.querySelector('#sale-banner'); if (b) b.classList.add('hidden'); });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await sleep(800);
  const sold = await page.evaluate(() => ({
    count: (document.querySelector('#my-sold-count') || {}).textContent || '',
    rows: [...document.querySelectorAll('#my-sold .sold-row')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()),
  }));
  ok(sold.rows.length === 1 && /판매 완료/.test(sold.rows[0]) && /42,000G/.test(sold.rows[0]) && /구매자/.test(sold.rows[0]), '판매 완료 내역 행(판매가·구매자·실수령)', sold);
  await page.screenshot({ path: path.join(OUT, '31-local-sold-history.png') });

  await page.click('.tabbar button[data-tab="assets"]');
  await sleep(1000);
  const assetSales = await page.evaluate(() => (document.querySelector('#asset-sales') || {}).textContent.replace(/\s+/g, ' ').trim());
  ok(/판매 완료/.test(assetSales) && /실수령/.test(assetSales), '내 자산 탭 판매 현황', assetSales.slice(0, 90));
  await page.screenshot({ path: path.join(OUT, '32-local-assets-sales.png') });

  // 확인 처리 후 미확인 배지가 사라지는지
  const acked = await fetch(`${BASE}/api/state?token=${seller}`).then((r) => r.json());
  ok(acked.me.sales.unseen === 0, 'ackSales 후 미확인 0', acked.me.sales);
  ok(errors.length === 0, '콘솔 오류 0', errors.slice(0, 3));

  console.log(`\n${pass} checks passed`);
  await browser.close();
  process.exit(process.exitCode || 0);
})().catch((e) => { console.error(e); process.exit(1); });
