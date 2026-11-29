'use strict';
/* AURELIA — 390×844 실브라우저 E2E
   거래소 매수 → 제작 → 착용(패시브) → 오픈마켓 판매 → 구매 → 지정가 취소 → 길드/블록딜 확인 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'aurelia-e2e-'));
process.env.DATA_DIR = DATA_DIR;
process.env.PORT = process.env.PORT || '3124';

let puppeteer;
try { puppeteer = require('puppeteer'); }
catch (e) { puppeteer = require('/workspace/.cache/uitest/node_modules/puppeteer'); }
const EXEC = process.env.CHROME_PATH ||
  '/workspace/.cache/puppeteer/chrome-headless-shell/linux-148.0.7778.97/chrome-headless-shell-linux64/chrome-headless-shell';
const ARGS = ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
  '--disable-gpu', '--font-render-hinting=none', '--no-proxy-server'];
process.env.LD_LIBRARY_PATH = ['/workspace/.cache/chromelibs/root/usr/lib/x86_64-linux-gnu', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');

const URL = process.env.URL || `http://127.0.0.1:${process.env.PORT}/`;
const OUT = process.env.OUT || path.join('/workspace', 'screenshots-aurelia-e2e');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
const ok = (cond, name, extra) => {
  if (cond) { pass++; console.log('✓', name); return true; }
  console.error('✗', name, extra === undefined ? '' : JSON.stringify(extra));
  process.exitCode = 1;
  return false;
};

async function launch(tries = 5) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      return await puppeteer.launch({ headless: true, protocolTimeout: 300000, executablePath: EXEC, args: ARGS });
    } catch (e) { last = e; await sleep(700); }
  }
  throw last;
}

const goldOf = (page) => page.evaluate(() => {
  const t = document.querySelector('#gold').textContent.replace(/[^0-9]/g, '');
  return Number(t || 0);
});

async function tab(page, name) {
  await page.click(`.tabbar button[data-tab="${name}"]`);
  await sleep(550);
}

(async () => {
  if (!process.env.URL) require('../server.js');
  await sleep(600);
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await launch();
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));

  await page.goto(URL, { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => {
    const g = document.querySelector('#gold');
    return g && /[0-9]/.test(g.textContent);
  }, { timeout: 15000 });
  await sleep(1200);

  const startGold = await goldOf(page);
  ok(startGold >= 300000, '초기 골드 300,000 지급', startGold);
  ok(await page.$eval('#live-text', (e) => e.textContent) === 'LIVE', 'WebSocket LIVE 표시');

  // ── 1. 거래소: 철광석 40 지정가 매수 (최우선 매도에 즉시 체결) ──
  await page.click('#order-qty');
  await page.type('#order-qty', '40');
  const ask = await page.$eval('#order-price', (e) => Number(e.value));
  ok(ask > 0, `철광석 최우선 매도가 ${ask}G`);
  await page.click('#order-submit');
  await sleep(900);
  const afterBuy = await goldOf(page);
  ok(afterBuy < startGold && afterBuy > startGold - 40 * ask * 2, '철광석 40개 매수 체결·골드 차감', { before: startGold, after: afterBuy, ask });

  // ── 2. 마력석 8개 매수 ──
  await page.click('.chip[data-symbol="mana_stone"]');
  await sleep(500);
  await page.click('#order-qty');
  await page.type('#order-qty', '8');
  await page.click('#order-submit');
  await sleep(800);

  // 재료 보유 확인
  await tab(page, 'assets');
  const inv = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#materials .material')];
    const out = {};
    for (const r of rows) {
      const name = r.querySelector('.mn').textContent.replace(/[^가-힣]/g, '');
      const v = Number(r.querySelector('.mv').textContent.replace(/[^0-9]/g, ''));
      out[name] = v;
    }
    return out;
  });
  ok((inv['철광석'] || 0) >= 40, '철광석 40개 보유', inv);
  ok((inv['마력석'] || 0) >= 8, '마력석 8개 보유', inv);

  // ── 3. 제작 ──
  await tab(page, 'craft');
  const canCraft = await page.$eval('.recipe button[data-craft="ring"]', (b) => !b.disabled);
  ok(canCraft, '반지 제작 버튼 활성화 (재료 충족)');
  await page.click('.recipe button[data-craft="ring"]');
  await sleep(900);
  const crafted = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#craft-items .item-row')];
    return rows.length > 0;
  });
  ok(crafted, '제작된 반지가 장신구 목록에 표시');
  await page.screenshot({ path: path.join(OUT, '03-craft-after.png') });

  // ── 4. 착용 → 패시브 수입 상승 ──
  const incomeBefore = await page.$eval('#income', (e) => Number(e.textContent.replace(/[^0-9.]/g, '')));
  await tab(page, 'assets');
  await page.click('#inventory .item-row .mini-btn.buy');
  await sleep(900);
  const incomeAfter = await page.$eval('#income', (e) => Number(e.textContent.replace(/[^0-9.]/g, '')));
  ok(incomeAfter > incomeBefore, `착용 후 초당 수입 상승 ${incomeBefore} → ${incomeAfter}`);
  const equipped = await page.$eval('#slot-info', (e) => e.textContent);
  ok(/1 \/ 3/.test(equipped), '착용 슬롯 1/3 표시', equipped);
  await page.screenshot({ path: path.join(OUT, '04-assets-equipped.png') });

  // ── 5. 오픈마켓 판매 등록 ──
  await tab(page, 'craft');
  await page.click('#craft-items .item-row .mini-btn[data-act="unequip"]');
  await sleep(700);
  await tab(page, 'assets');
  await page.click('#inventory .item-row .mini-btn[data-act="sellItem"]');
  await sleep(500);
  await page.$eval('#sell-price', (el) => { el.value = '21000'; });
  await page.click('#modal-ok');
  await sleep(1000);
  await tab(page, 'market');
  const myListings = await page.$$eval('#my-listings .item-row', (r) => r.length);
  ok(myListings >= 1, '내 매물 1건 등록', myListings);
  await page.screenshot({ path: path.join(OUT, '02-market-sell.png') });

  // ── 6. 오픈마켓 구매 (가장 싼 남의 매물) ──
  const goldPreBuy = await goldOf(page);
  const buyInfo = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('#market-list .mcard')];
    for (const c of cards) {
      const btn = c.querySelector('.buy-btn');
      const price = Number(c.querySelector('.price').textContent.replace(/[^0-9]/g, ''));
      if (btn && !btn.disabled && price > 0) return { price, text: c.querySelector('.mname').textContent.trim() };
    }
    return null;
  });
  ok(!!buyInfo, '구매 가능한 매물 존재', buyInfo);
  if (buyInfo) {
    await tab(page, 'assets');
    const invBefore = await page.$$eval('#inventory .item-row', (r) => r.length);
    await tab(page, 'market');
    await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#market-list .mcard')];
      const card = cards.find((c) => { const b = c.querySelector('.buy-btn'); return b && !b.disabled; });
      card.querySelector('.buy-btn').click();
    });
    await sleep(1100);
    const toastText = await page.$eval('#toast', (e) => e.textContent);
    ok(/구매 완료/.test(toastText), '즉시 구매 완료 응답', toastText);
    await tab(page, 'assets');
    const invAfter = await page.$$eval('#inventory .item-row', (r) => r.length);
    ok(invAfter > invBefore, '구매한 장신구가 인벤토리에 들어옴', { invBefore, invAfter });
  }

  // ── 7. 지정가 주문 후 취소 (에스크로 반환) ──
  await tab(page, 'exchange');
  await page.click('.chip[data-symbol="iron_ore"]');
  await sleep(400);
  const goldPreOrder = await goldOf(page);
  await page.$eval('#order-price', (el) => { el.value = '100'; });
  await page.click('#order-qty');
  await page.type('#order-qty', '5');
  await page.click('#order-submit');
  await sleep(900);
  const goldLocked = await goldOf(page);
  ok(goldLocked <= goldPreOrder - 400, '지정가 매수 시 골드 잠금(에스크로)', { before: goldPreOrder, after: goldLocked });
  const orderRows = await page.$$eval('#my-orders .order-item', (r) => r.length);
  ok(orderRows >= 1, '미체결 주문 목록 표시', orderRows);
  await page.click('#my-orders .order-item .mini-btn.danger');
  await sleep(900);
  const goldRefunded = await goldOf(page);
  const orderRowsAfter = await page.$$eval('#my-orders .order-item', (r) => r.length);
  ok(goldRefunded >= goldLocked + 400 && orderRowsAfter === 0, '취소 시 잠금 골드 전액 반환', { locked: goldLocked, refunded: goldRefunded, orderRowsAfter });

  // ── 8. 길드/블록딜 화면 ──
  await tab(page, 'guild');
  const guildCards = await page.$$eval('#guild-list .gcard', (r) => r.length);
  ok(guildCards === 3, '길드 3곳 표시', guildCards);
  const blocked = await page.$$eval('#block-offers .mini-btn', (bs) => bs.filter((b) => b.disabled).length);
  ok(blocked > 0, '비길드원 블록딜 잠김 표시', blocked);
  const rankRows = await page.$$eval('#rankings .rank-row', (r) => r.length);
  ok(rankRows >= 10, '랭킹 표시', rankRows);
  const logRows = await page.$$eval('#ai-log .feed-row', (r) => r.length);
  ok(logRows > 0, 'AI 동향 피드 표시', logRows);
  await page.screenshot({ path: path.join(OUT, '05-guild.png') });

  // ── 9. 레이아웃/오류 ──
  const layout = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
    tabs: getComputedStyle(document.querySelector('.tabbar')).position,
  }));
  ok(layout.scrollW <= layout.innerW + 1, '가로 스크롤 없음 (390px)', layout);
  ok(errors.length === 0, '콘솔/pageerror 0', errors.slice(0, 5));

  // 스크린샷 (거래소/마켓/제작/자산)
  await tab(page, 'exchange');
  await page.screenshot({ path: path.join(OUT, '01-exchange.png') });
  await tab(page, 'market');
  await page.screenshot({ path: path.join(OUT, '02-market.png') });
  await tab(page, 'craft');
  await page.screenshot({ path: path.join(OUT, '03-craft.png') });
  await tab(page, 'assets');
  await page.screenshot({ path: path.join(OUT, '04-assets.png') });

  console.log(`\n${pass} checks passed${process.exitCode ? ' (with failures)' : ''}`);
  await browser.close();
  process.exit(process.exitCode || 0);
})().catch((e) => { console.error(e); process.exit(1); });
