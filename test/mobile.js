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

// 테스트 전용 보조 계정으로 서버에 직접 주문을 넣어 '체결'을 재현한다 (로컬/라이브 공통)
const apiPost = async (tk, action, payload = {}) => {
  const r = await fetch(URL.replace(/\/$/, '') + '/api/action', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: tk, name: 'E2E보조', action, ...payload }),
  });
  return r.json();
};
const parseNums = (text) => {
  const m = /(\d+) \/ (\d+)개 체결 · (\d+)개 대기/.exec(String(text || '').replace(/\s+/g, ' '));
  return m ? { filled: Number(m[1]), total: Number(m[2]), waiting: Number(m[3]) } : null;
};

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
    ok(/인벤토리 입고 완료/.test(toastText), '즉시 구매 → 인벤토리 입고 완료 토스트', toastText);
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

  // ── 7b. 지정가 매수 → ⏳ 인벤 입고 대기 → 부분 체결 실시간 → ✅ 입고 완료 ──
  await tab(page, 'exchange');
  await page.click('.chip[data-symbol="iron_ore"]');
  await sleep(700);
  const myId = await page.evaluate(() => window.__aurelia.data.me.id);
  const book0 = await page.evaluate(() => {
    const m = window.__aurelia.data.market.find((x) => x.key === 'iron_ore');
    return { bestBid: m.bestBid, bestAsk: m.bestAsk };
  });
  const bestAsk = book0.bestAsk;
  // 최우선 매수호가보다 2틱 아래 → 즉시 체결 없이 대기하고, AI 매도 한두 건에 휩쓸리지 않는다
  const bidPrice = Math.max(1, (book0.bestBid || bestAsk - 2) - 2);
  ok(bestAsk > 0, `철광석 최우선 매도 ${bestAsk}G · 입고 대기용 매수호가 ${bidPrice}G`);
  await page.$eval('#order-price', (el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }, bidPrice);
  await page.click('#order-qty');
  await page.type('#order-qty', '40');
  await page.click('#order-submit');
  await sleep(1500);

  let trk = await page.evaluate(() => {
    const el = document.querySelector('#inbound-tracker');
    return { hidden: el.classList.contains('hidden'), text: el.textContent.replace(/\s+/g, ' ').trim() };
  });
  ok(!trk.hidden && /인벤 입고 대기 중/.test(trk.text), '거래소 상단 ⏳ 인벤 입고 대기 배너', trk);
  let pn = parseNums(trk.text);
  ok(pn && pn.filled === 0 && pn.waiting === 40 && pn.total === 40, '대기 표시 0 / 40개 체결 · 40개 대기', trk.text);
  const bar0 = await page.$eval('#inbound-tracker .ib-bar i', (el) => el.style.width);
  ok(bar0 === '0%' || bar0 === '0.0%', '진행률 바 0%', bar0);
  const orderProg = await page.$eval('#my-orders .order-item .oi-sub', (el) => el.textContent.replace(/\s+/g, ' '));
  ok(/40개 입고 대기/.test(orderProg), '거래소 미체결 주문에도 입고 대기 표시', orderProg);
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(3400); // 토스트가 사라진 뒤 트래커만 깨끗하게 촬영
  const trkTop = await page.evaluate(() => document.querySelector('#inbound-tracker').getBoundingClientRect().top);
  ok(trkTop >= 0 && trkTop < 400, '입고 트래커가 화면 상단에 고정 표시', trkTop);
  await page.screenshot({ path: path.join(OUT, '06-inbound-pending.png') });

  // 내 자산 탭: 입고 대기 카드 + 보유 수량 옆 +N개 입고 대기 중
  await tab(page, 'assets');
  const assetsState = await page.evaluate(() => {
    const panel = document.querySelector('#inbound-panel');
    const mat = [...document.querySelectorAll('#materials .material')].find((m) => /철광석/.test(m.textContent));
    return {
      panel: panel ? panel.textContent.replace(/\s+/g, ' ').trim() : '',
      mat: mat ? mat.textContent.replace(/\s+/g, ' ').trim() : '',
    };
  });
  ok(/인벤 입고 대기 중/.test(assetsState.panel), '내 자산 탭 입고 대기 카드', assetsState.panel);
  ok(/\+40개 입고 대기 중/.test(assetsState.mat), '재료 보유 옆 +40개 입고 대기 중', assetsState.mat);
  const trkHiddenOnAssets = await page.$eval('#inbound-tracker', (el) => el.classList.contains('hidden'));
  ok(trkHiddenOnAssets, '내 자산 탭에서는 중복 배너 대신 입고 현황 카드만', trkHiddenOnAssets);
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(3400);
  await page.screenshot({ path: path.join(OUT, '07-assets-pending.png') });

  // 보조 계정으로 일부만 체결 → 숫자가 실시간으로 올라감
  // (지정가 호가에 앞선 대기 물량이 있을 수 있으므로 그만큼 먼저 소진시킨 뒤 내 주문을 채운다)
  const helper = 'e2e_helper_' + Date.now();
  const myToken = await page.evaluate(() => localStorage.getItem('aurelia_token_v1'));
  // 서버 상태를 직접 읽어 '내 주문보다 앞선 물량'을 정확히 구한다
  const bookAt = async (price) => {
    const j = await fetch(`${URL.replace(/\/$/, '')}/api/state?token=${encodeURIComponent(myToken)}`).then((r) => r.json());
    const m = j.market.find((x) => x.key === 'iron_ore');
    // 내 호가 가격 이상의 모든 매수 잔량(앞선 호가 포함) + 내 주문 잔량
    const at = m.bids.filter((b) => b.price >= price).reduce((a, b) => a + b.qty, 0);
    const mine = (j.me.orders || []).filter((o) => o.side === 'buy' && o.symbol === 'iron_ore' && o.price === price)
      .reduce((a, o) => a + o.remaining, 0);
    return { at, mine };
  };
  const b0 = await bookAt(bidPrice);
  const ahead0 = Math.max(0, b0.at - b0.mine);
  const hBuy = await apiPost(helper, 'placeOrder', { symbol: 'iron_ore', side: 'buy', type: 'market', qty: ahead0 + 40 });
  ok(hBuy.ok, `보조 계정 시장가 매수(매도용 재료 ${ahead0 + 40}개 확보)`, hBuy.error);
  let mineFilled = 0;
  const sweep = async (want) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const b = await bookAt(bidPrice);
      const qty = Math.max(want, (b.at - b.mine) + want);
      const r = await apiPost(helper, 'placeOrder', { symbol: 'iron_ore', side: 'sell', type: 'limit', price: bidPrice, qty });
      if (r.ok) {
        mineFilled += (r.fills || []).filter((f) => f.makerId === myId).reduce((s, f) => s + f.qty, 0);
        return true;
      }
      // 보조 계정 재료가 모자라면 조금 더 사서 재시도
      await apiPost(helper, 'placeOrder', { symbol: 'iron_ore', side: 'buy', type: 'market', qty: qty + 60 });
    }
    ok(false, '보조 계정 매도 실패', '재료 확보 후에도 주문 실패');
    return false;
  };
  for (let i = 0; i < 5 && mineFilled < 12; i++) await sweep(12 - mineFilled);
  ok(mineFilled >= 12, '보조 계정 매도분이 내 지정가 매수와 부분 체결', mineFilled);
  await sleep(2000);
  await tab(page, 'exchange');
  await sleep(600);
  trk = await page.evaluate(() => document.querySelector('#inbound-tracker').textContent.replace(/\s+/g, ' ').trim());
  pn = parseNums(trk);
  ok(pn && pn.filled >= 12 && pn.waiting >= 1 && pn.total === 40, `부분 체결 실시간 반영 ${pn && pn.filled} / 40개 체결 · ${pn && pn.waiting}개 대기`, trk);
  const bar30 = await page.$eval('#inbound-tracker .ib-bar i', (el) => el.style.width);
  const expectPct = pn ? (pn.filled / pn.total) * 100 : -1;
  ok(Math.abs(Number(parseFloat(bar30)) - expectPct) < 2 && Number(parseFloat(bar30)) > 0, '진행률 바가 체결 비율과 일치', { bar30, expectPct });
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(2000);
  await page.screenshot({ path: path.join(OUT, '08-inbound-partial.png') });

  // 잔량 전량 체결 → ✅ 입고 완료 + NEW 배지
  for (let i = 0; i < 6 && mineFilled < 40; i++) {
    await sweep(40 - mineFilled);
    await sleep(400);
  }
  ok(mineFilled >= 40, '잔량까지 전량 체결', mineFilled);
  let doneToast = '';
  try {
    await page.waitForFunction(() => /인벤토리 입고 완료/.test(document.querySelector('#toast').textContent), { timeout: 6000 });
    doneToast = await page.$eval('#toast', (e) => e.textContent);
  } catch (e) { doneToast = await page.$eval('#toast', (el) => el.textContent); }
  ok(/✅ \[철광석\] ×40 인벤토리 입고 완료/.test(doneToast), '전량 체결 → ✅ 인벤토리 입고 완료 토스트', doneToast);
  await sleep(900);
  trk = await page.evaluate(() => document.querySelector('#inbound-tracker').textContent.replace(/\s+/g, ' ').trim());
  ok(!/인벤 입고 대기 중/.test(trk) && /인벤토리 입고 완료/.test(trk), '입고 완료 후 대기 배너가 완료 알림으로 바뀜', trk);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(OUT, '09-inbound-done-banner.png') });
  await tab(page, 'assets');
  const matAfter = await page.evaluate(() => {
    const mat = [...document.querySelectorAll('#materials .material')].find((m) => /철광석/.test(m.textContent));
    return mat ? { text: mat.textContent.replace(/\s+/g, ' ').trim(), fresh: mat.classList.contains('fresh'), hasNew: !!mat.querySelector('.new-badge') } : null;
  });
  ok(matAfter && matAfter.hasNew && matAfter.fresh, '새로 입고된 재료에 NEW 배지', matAfter);
  await page.evaluate(() => { const el = document.querySelector('#materials'); if (el) el.scrollIntoView({ block: 'center' }); });
  await sleep(700);
  await page.screenshot({ path: path.join(OUT, '09-inbound-done.png') });
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(400);

  // ── 7c. 시장가 즉시 매수 → ✅ 토스트 + 내 자산 탭 카운터 뱃지 ──
  await tab(page, 'exchange');
  await page.click('#type-seg button[data-type="market"]');
  await sleep(400);
  await page.$eval('#order-qty', (el) => { el.value = ''; });
  await page.click('#order-qty');
  await page.type('#order-qty', '3');
  await page.click('#order-submit');
  await sleep(1200);
  const mktToast = await page.$eval('#toast', (e) => e.textContent);
  ok(/✅ \[철광석\] ×3 인벤토리 입고 완료/.test(mktToast), '시장가 즉시 매수 → 인벤토리 입고 완료 토스트', mktToast);
  const badge = await page.evaluate(() => {
    const el = document.querySelector('#asset-badge');
    return { hidden: el.classList.contains('hidden'), text: el.textContent };
  });
  ok(!badge.hidden && Number(badge.text) > 0, '내 자산 탭 입고 카운터 뱃지', badge);
  await page.screenshot({ path: path.join(OUT, '10-market-buy-toast.png') });
  await page.click('#type-seg button[data-type="limit"]');
  await sleep(300);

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
