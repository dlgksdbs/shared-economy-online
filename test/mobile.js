'use strict';
/* AURELIA — 390×844 실브라우저 E2E
   거래소 매수 → 제작 → 착용(패시브) → 오픈마켓 판매 → 구매 → 지정가 취소 → 길드/블록딜 확인 */
const fs = require('fs');
const os = require('os');
const path = require('path');

// MOBILE_DATA 를 주면 그 세계를 이어서 쓴다 (앞/뒤 두 토막으로 나눠 돌릴 때)
const DATA_DIR = process.env.MOBILE_DATA || fs.mkdtempSync(path.join(os.tmpdir(), 'aurelia-e2e-'));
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
// MOBILE_SPEED 로 대기 시간을 줄일 수 있다 (기본 1 = 원래 속도)
const SPEED = Math.max(0.2, Math.min(1, Number(process.env.MOBILE_SPEED || 1)));
const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(60, ms * SPEED)));

// 테스트 전용 보조 계정으로 서버에 직접 주문을 넣어 '체결'을 재현한다 (로컬/라이브 공통)
const apiPost = async (tk, action, payload = {}) => {
  const r = await fetch(URL.replace(/\/$/, '') + '/api/action', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: tk, name: 'E2E보조', action, ...payload }),
  });
  return r.json();
};
const parseNums = (text) => {
  const m = /(\d+) \/ (\d+)개 체결 · (\d+)개 (?:대기|미체결)/.exec(String(text || '').replace(/\s+/g, ' '));
  return m ? { filled: Number(m[1]), total: Number(m[2]), waiting: Number(m[3]) } : null;
};

let pass = 0;
const num2 = (n) => Number(Math.round(n || 0)).toLocaleString('ko-KR');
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

// 스크린샷은 진단용 — 일시적인 캡처 실패로 테스트가 죽지 않게 한다
const shot = async (page, file, tries = 3) => {
  for (let i = 0; i < tries; i++) {
    try { await page.screenshot({ path: file }); return true; }
    catch (e) { await sleep(250); }
  }
  return false;
};

const goldOf = (page) => page.evaluate(() => {
  const t = document.querySelector('#gold').textContent.replace(/[^0-9]/g, '');
  return Number(t || 0);
});

async function tab(page, name) {
  // 모달이 늦게 떠 있으면 탭 클릭이 가려진다 — 먼저 닫는다
  await page.evaluate(() => {
    const m = document.querySelector('#modal');
    if (m && !m.classList.contains('hidden')) {
      const b = document.querySelector('#modal-cancel') || document.querySelector('#modal-ok');
      if (b) b.click();
    }
  });
  await sleep(150);
  await page.click(`.tabbar button[data-tab="${name}"]`);
  await sleep(550);
}

// 고정 탭바에 가리지 않도록 중앙으로 스크롤한 뒤 탭
async function tap(page, sel) {
  await page.evaluate((s) => { const el = document.querySelector(s); if (el) el.scrollIntoView({ block: 'center' }); }, sel);
  await sleep(180);
  await page.click(sel);
}

// 주문 유형 전환 (기본은 시장가 — 지정가 검증 전에 명시적으로 바꾼다)
async function setType(page, type) {
  const on = await page.evaluate(() => {
    const b = document.querySelector('#type-seg button.on');
    return b ? b.dataset.type : null;
  });
  if (on !== type) {
    await page.evaluate((t) => {
      const b = document.querySelector(`#type-seg button[data-type="${t}"]`);
      if (b) b.click();
    }, type);
    await sleep(250);
  }
}

// 종목 선택 바 → 바텀시트에서 재료 선택 (슬림 UI)
async function pickSymbol(page, key) {
  await page.evaluate(() => { const el = document.querySelector('#symbol-bar'); if (el) el.scrollIntoView({ block: 'center' }); });
  await sleep(160);
  await page.click('#symbol-bar');
  await page.waitForFunction(() => !document.querySelector('#sym-sheet').classList.contains('hidden'), { timeout: 4000 });
  const sel = `#symbol-chips .sym-item[data-symbol="${key}"]`;
  await page.waitForSelector(sel, { timeout: 4000 });
  await page.click(sel);
  await sleep(450);
  const closed = await page.$eval('#sym-sheet', (el) => el.classList.contains('hidden'));
  ok(closed, `종목 시트 선택 후 닫힘 (${key})`);
}

(async () => {
  // 로컬 E2E는 AI 경제 루프를 멈춰 결정적으로 만든다 (라이브 URL 모드에서는 그대로 둔다)
  let srv = null;
  if (!process.env.URL) {
    srv = require('../server.js');
    if (srv.world) srv.world.advance = () => {};
  }
  await sleep(600);
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await launch();
  const page = await browser.newPage();
  // 390×844 CSS 픽셀. 기본 DPR 1 (메모리 2GB 컨테이너에서 DPR 2 는 렌더러가 죽는다).
  // 레티나 렌더링까지 보려면 MOBILE_DPR=2 로 올린다.
  const DPR = Number(process.env.MOBILE_DPR || 1);
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: DPR, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
  // 진단: 탭이 새로 로드되거나 렌더러가 죽으면 바로 보이게 한다
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) console.log('[nav]', f.url()); });
  page.on('error', (e) => console.log('[crash]', e.message));

  // 토큰을 고정하면 앞 토막에서 만든 '내 계정'으로 이어서 검증할 수 있다
  if (process.env.MOBILE_TOKEN) {
    await page.evaluateOnNewDocument((tk) => {
      localStorage.setItem('aurelia_token_v1', tk);
      localStorage.removeItem('aurelia_name_v1');
    }, process.env.MOBILE_TOKEN);
  }
  await page.goto(URL, { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => {
    const g = document.querySelector('#gold');
    return g && /[0-9]/.test(g.textContent);
  }, { timeout: 15000 });
  await sleep(1200);

  // 이어 돌리기(b)일 때는 앞 단계(매수·제작·판매·입고)를 건너뛴다
  const PART_B = process.env.MOBILE_HALF === 'b';
  if (!PART_B) {
  const startGold = await goldOf(page);
  ok(startGold >= 300000, '초기 골드 300,000 지급', startGold);
  ok(await page.$eval('#live-text', (e) => e.textContent) === 'LIVE', 'WebSocket LIVE 표시');

  // 반지 레시피 수량은 서버 카탈로그에서 읽는다 (레시피가 바뀌어도 테스트가 따라간다)
  const need = { iron_ore: 100, mana_stone: 16 };
  try {
    const rc = await page.evaluate(() => (window.__aurelia && window.__aurelia.data
      ? window.__aurelia.data.recipes.ring.recipe : null));
    if (rc) for (const m of rc) need[m.key] = m.qty;
  } catch (e) { /* fallback */ }
  const IRON_QTY = need.iron_ore;
  const MANA_QTY = need.mana_stone;

  // ── 1. 거래소: 철광석 레시피 수량만큼 지정가 매수 (최우선 매도에 즉시 체결) ──
  await page.click('#order-qty');
  await page.type('#order-qty', String(IRON_QTY));
  const ask = await page.evaluate(() => {
    const m = (window.__aurelia.data.market || []).find((x) => x.key === 'iron_ore');
    return m ? (m.bestAsk || m.last || 0) : 0;
  });
  ok(ask > 0, `철광석 최우선 매도가 ${ask}G`);
  await tap(page, '#order-submit');
  await sleep(900);
  const afterBuy = await goldOf(page);
  ok(afterBuy < startGold && afterBuy > startGold - IRON_QTY * ask * 2, `철광석 ${IRON_QTY}개 매수 체결·골드 차감`, { before: startGold, after: afterBuy, ask, IRON_QTY });

  // ── 2. 마력석 레시피 수량만큼 매수 ──
  await pickSymbol(page, 'mana_stone');
  await sleep(500);
  await page.click('#order-qty');
  await page.type('#order-qty', String(MANA_QTY));
  await tap(page, '#order-submit');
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
  ok((inv['철광석'] || 0) >= IRON_QTY, `철광석 ${IRON_QTY}개 보유`, inv);
  ok((inv['마력석'] || 0) >= MANA_QTY, `마력석 ${MANA_QTY}개 보유`, inv);

  // ── 3. 제작 ──
  await tab(page, 'craft');
  const canCraft = await page.$eval('.recipe button[data-craft="ring"]', (b) => !b.disabled);
  ok(canCraft, '반지 제작 버튼 활성화 (재료 충족)');
  // 재료가 다 모인 카드는 일괄 구매 버튼 대신 '재료 충분' 상태로 보인다
  const readyRow = await page.evaluate(() => {
    const card = [...document.querySelectorAll('#recipes .recipe')].find((c) => c.querySelector('button[data-craft="ring"]'));
    const row = card && card.querySelector('.bulk-row');
    return row ? { cls: row.className, text: row.textContent.replace(/\s+/g, ' ').trim(), hasBtn: !!row.querySelector('[data-bulk]') } : null;
  });
  ok(readyRow && /ready/.test(readyRow.cls) && /재료 충분/.test(readyRow.text) && !readyRow.hasBtn,
    '재료 충분 카드 — 일괄 구매 버튼 숨기고 상태 표시', readyRow);
  await page.click('.recipe button[data-craft="ring"]');
  await sleep(900);
  const craftModal = await page.evaluate(() => {
    const m = document.querySelector('#modal');
    return {
      open: !m.classList.contains('hidden'),
      title: document.querySelector('#modal-title').textContent,
      body: document.querySelector('#modal-body').textContent.replace(/\s+/g, ' ').trim(),
    };
  });
  ok(craftModal.open && craftModal.title === '제작 완료', '제작 결과 모달', craftModal.title);
  ok(/품질 \d+%/.test(craftModal.body) && /패시브/.test(craftModal.body) && /예상 시세/.test(craftModal.body),
    '제작 결과: 품질·등급·패시브·예상 시세', craftModal.body);
  await shot(page, path.join(OUT, '03-craft-result.png'));
  await page.click('#modal-cancel');
  await sleep(350);
  const crafted = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#craft-items .item-row')];
    return rows.length > 0;
  });
  ok(crafted, '제작된 반지가 장신구 목록에 표시');
  await shot(page, path.join(OUT, '03-craft-after.png'));

  // ── 4. 착용 → 패시브 수입 상승 ──
  const incomeBefore = await page.$eval('#income', (e) => Number(e.textContent.replace(/[^0-9.]/g, '')));
  await tab(page, 'assets');
  await page.click('#inventory .item-row .mini-btn.buy');
  await sleep(900);
  const incomeAfter = await page.$eval('#income', (e) => Number(e.textContent.replace(/[^0-9.]/g, '')));
  ok(incomeAfter > incomeBefore, `착용 후 초당 수입 상승 ${incomeBefore} → ${incomeAfter}`);
  const equipped = await page.$eval('#slot-info', (e) => e.textContent);
  ok(/1 \/ 3/.test(equipped), '착용 슬롯 1/3 표시', equipped);
  await shot(page, path.join(OUT, '04-assets-equipped.png'));

  // 4b) 최적 자동 장착 — ⚡파워 순 자동 교체 버튼
  const autoBtn = await page.evaluate(() => {
    const b = document.querySelector('#auto-equip');
    return b ? { text: b.textContent.trim(), visible: b.offsetParent !== null } : null;
  });
  ok(autoBtn && /최적 자동 장착/.test(autoBtn.text) && autoBtn.visible, '내 자산 탭 최적 자동 장착 버튼', autoBtn);
  await page.click('#auto-equip');
  await sleep(1100);
  const autoToast = await page.$eval('#toast', (e) => e.textContent);
  ok(/이미 가장 좋은 장비로 장착되어 있습니다|가장 좋은 장신구/.test(autoToast), '최적 자동 장착 결과 안내', autoToast);
  await shot(page, path.join(OUT, '04b-auto-equip.png'));

  // ── 5. 오픈마켓 판매 등록 ──
  await tab(page, 'craft');
  await page.click('#craft-items .item-row .mini-btn[data-act="unequip"]');
  await sleep(700);
  await tab(page, 'assets');
  await page.click('#inventory .item-row .mini-btn[data-act="sellItem"]');
  await sleep(500);
  await page.$eval('#sell-price', (el) => { el.value = '21000'; });
  await page.click('#modal-ok');
  await sleep(1100);
  const sellToast = await page.$eval('#toast', (e) => e.textContent);
  const sellState = await page.evaluate(() => ({ list: window.__aurelia.data.me.listings.length, sells: window.__aurelia.data.me.sells }));
  await tab(page, 'market');
  const myListings = await page.$$eval('#my-listings .item-row', (r) => r.length);
  // AI가 곧바로 사갈 수 있으므로 '등록됐다' 또는 '등록 직후 판매' 둘 다 정상
  ok(/등록/.test(sellToast) && (sellState.list >= 1 || sellState.sells >= 1), '내 매물 1건 등록(즉시 판매 포함)', { myListings, ...sellState, toast: sellToast });
  await shot(page, path.join(OUT, '02-market-sell.png'));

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
    let toastText = '';
    for (let i = 0; i < 4; i++) {
      await page.evaluate(() => {
        const cards = [...document.querySelectorAll('#market-list .mcard')];
        const card = cards.find((c) => { const b = c.querySelector('.buy-btn'); return b && !b.disabled; });
        if (card) card.querySelector('.buy-btn').click();
      });
      await sleep(1300);
      toastText = await page.$eval('#toast', (e) => e.textContent);
      if (/입고 완료/.test(toastText)) break;
      // 다른 유저/AI가 먼저 사간 매물이면 목록을 새로 받아 재시도
      await tab(page, 'assets');
      await tab(page, 'market');
      await sleep(700);
    }
    ok(/인벤토리 입고 완료/.test(toastText), '즉시 구매 → 인벤토리 입고 완료 토스트', toastText);
    await tab(page, 'assets');
    const invAfter = await page.$$eval('#inventory .item-row', (r) => r.length);
    ok(invAfter > invBefore, '구매한 장신구가 인벤토리에 들어옴', { invBefore, invAfter });
  }

  // ── 7. 지정가 주문 후 취소 (에스크로 반환) ──
  await tab(page, 'exchange');
  await pickSymbol(page, 'iron_ore');
  await sleep(400);
  const goldPreOrder = await goldOf(page);
  await setType(page, 'limit');
  await page.$eval('#order-price', (el) => { el.value = '100'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#order-qty');
  await page.type('#order-qty', '5');
  await tap(page, '#order-submit');
  await sleep(900);
  const goldLocked = await goldOf(page);
  const lockedOrder = await page.evaluate(() => {
    const o = (window.__aurelia.data.me.orders || []).find((x) => x.side === 'buy');
    return o ? { price: o.price, qty: o.qty, remaining: o.remaining } : null;
  });
  ok(lockedOrder && lockedOrder.price === 100 && lockedOrder.remaining === 5, '지정가 매수 시 골드 잠금(에스크로)', { lockedOrder, before: goldPreOrder, after: goldLocked });
  const orderRows = await page.$$eval('#my-orders .order-item', (r) => r.length);
  ok(orderRows >= 1, '미체결 주문 목록 표시', orderRows);
  await tap(page, '#my-orders .order-item .mini-btn.danger');
  await sleep(900);
  const goldRefunded = await goldOf(page);
  const orderRowsAfter = await page.$$eval('#my-orders .order-item', (r) => r.length);
  ok(goldRefunded >= goldLocked + 400 && orderRowsAfter === 0, '취소 시 잠금 골드 전액 반환', { locked: goldLocked, refunded: goldRefunded, orderRowsAfter });

  // ── 7b. 지정가 매수 → ⏳ 미체결 매수 주문 → 부분 체결 실시간 → ✅ 입고 완료 ──
  // AI 매도에 휩쓸리지 않도록 시세보다 훨씬 아래(55%)에 매수 호가를 깔아 대기 상태를 재현한다
  const SYM = 'iron_ore';
  const NAME = '철광석';
  const QTY = 40;
  const PART = 12;
  await tab(page, 'exchange');
  await pickSymbol(page, SYM);
  await sleep(700);
  const myId = await page.evaluate(() => window.__aurelia.data.me.id);
  const myToken = await page.evaluate(() => localStorage.getItem('aurelia_token_v1'));
  const book0 = await page.evaluate((sym) => {
    const m = window.__aurelia.data.market.find((x) => x.key === sym);
    return { bestBid: m.bestBid, bestAsk: m.bestAsk };
  }, SYM);
  const bestAsk = book0.bestAsk;
  // 서버 상태를 직접 읽어 '내 주문보다 앞선 물량'을 정확히 구한다
  const bookAt = async (price) => {
    const j = await fetch(`${URL.replace(/\/$/, '')}/api/state?token=${encodeURIComponent(myToken)}`).then((r) => r.json());
    const m = j.market.find((x) => x.key === SYM);
    const at = m.bids.filter((b) => b.price >= price).reduce((a, b) => a + b.qty, 0);
    const mine = (j.me.orders || []).filter((o) => o.side === 'buy' && o.symbol === SYM && o.price === price)
      .reduce((a, o) => a + o.remaining, 0);
    return { at, mine };
  };
  const bidPrice = Math.max(1, (book0.bestBid || bestAsk) - 1);
  const pre = await bookAt(bidPrice);
  ok(bestAsk > 0, `${NAME} 최우선 매도 ${bestAsk}G · 입고 대기용 매수호가 ${bidPrice}G (앞선 대기 ${pre.at}개)`);
  await setType(page, 'limit');
  await page.$eval('#order-price', (el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }, bidPrice);
  await page.click('#order-qty');
  await page.type('#order-qty', String(QTY));
  await tap(page, '#order-submit');
  await sleep(1400);

  let trk = await page.evaluate(() => {
    const el = document.querySelector('#inbound-tracker');
    return { hidden: el.classList.contains('hidden'), text: el.textContent.replace(/\s+/g, ' ').trim() };
  });
  ok(!trk.hidden && /미체결 매수 주문/.test(trk.text), '거래소 상단 ⏳ 미체결 매수 주문 배너', trk);
  let pn = parseNums(trk.text);
  ok(pn && pn.filled === 0 && pn.waiting === QTY && pn.total === QTY, `대기 표시 0 / ${QTY}개 체결 · ${QTY}개 미체결`, trk.text);
  const bar0 = await page.$eval('#inbound-tracker .ib-bar i', (el) => el.style.width);
  ok(bar0 === '0%' || bar0 === '0.0%', '진행률 바 0%', bar0);
  const orderProg = await page.$eval('#my-orders .order-item .oi-sub', (el) => el.textContent.replace(/\s+/g, ' '));
  ok(new RegExp(`${QTY}개 미체결`).test(orderProg), '거래소 미체결 주문 잔량 표시', orderProg);
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(2600);
  const trkTop = await page.evaluate(() => document.querySelector('#inbound-tracker').getBoundingClientRect().top);
  ok(trkTop >= 0 && trkTop < 400, '입고 트래커가 화면 상단에 고정 표시', trkTop);
  await shot(page, path.join(OUT, '06-inbound-pending.png'));

  // 내 자산 탭: 미체결 주문 카드 + 보유 수량 옆 +N개 미체결
  await tab(page, 'assets');
  const assetsState = await page.evaluate((nm) => {
    const panel = document.querySelector('#inbound-panel');
    const mat = [...document.querySelectorAll('#materials .material')].find((m) => m.textContent.includes(nm));
    return {
      panel: panel ? panel.textContent.replace(/\s+/g, ' ').trim() : '',
      mat: mat ? mat.textContent.replace(/\s+/g, ' ').trim() : '',
    };
  }, NAME);
  ok(/미체결 매수 주문/.test(assetsState.panel), '내 자산 탭 미체결 주문 카드', assetsState.panel);

  // 수익 구조 카드 — 미착용 보유 항목이 사라지고 3칸만 남는지
  const incCard = await page.evaluate(() => ({
    tiles: [...document.querySelectorAll('#income-breakdown .income-grid .ig .k')].map((e) => e.textContent.trim()),
    note: ((document.querySelector('#income-breakdown .income-note') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
  }));
  ok(incCard.tiles.length >= 4 && incCard.tiles.includes('수익 증폭') && !incCard.tiles.some((t) => /보유/.test(t)), '수익 카드 — 수익 증폭 포함 · 미착용 보유 항목 제거', incCard.tiles);
  ok(/미착용/.test(incCard.note), '미착용 보유분은 수익 없음 안내', incCard.note);
  ok(new RegExp(`\\+${QTY}개 미체결`).test(assetsState.mat), `재료 보유 옆 +${QTY}개 미체결`, assetsState.mat);
  const trkHiddenOnAssets = await page.$eval('#inbound-tracker', (el) => el.classList.contains('hidden'));
  ok(trkHiddenOnAssets, '내 자산 탭에서는 중복 배너 대신 입고 현황 카드만', trkHiddenOnAssets);
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(600);
  await shot(page, path.join(OUT, '07-assets-pending.png'));

  // 보조 계정으로 일부만 체결 → 숫자가 실시간으로 올라감
  const helper = 'e2e_helper_' + Date.now();
  const b0 = await bookAt(bidPrice);
  const ahead0 = Math.max(0, b0.at - b0.mine);
  const hBuy = await apiPost(helper, 'placeOrder', { symbol: SYM, side: 'buy', type: 'market', qty: ahead0 + 20 });
  ok(hBuy.ok, `보조 계정 시장가 매수(매도용 재료 ${ahead0 + 20}개 확보)`, hBuy.error);
  let mineFilled = 0;
  const helperInv = async () => {
    const j = await fetch(`${URL.replace(/\/$/, '')}/api/state?token=${encodeURIComponent(helper)}`).then((r) => r.json());
    return (j.me && j.me.inv[SYM]) || 0;
  };
  const sweep = async (want) => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const b = await bookAt(bidPrice);
      let need = Math.max(want, (b.at - b.mine) + want);
      let inv = await helperInv();
      if (inv < need) {
        await apiPost(helper, 'placeOrder', { symbol: SYM, side: 'buy', type: 'market', qty: need - inv });
        inv = await helperInv();
      }
      need = Math.min(need, inv);
      if (need <= 0) return false;
      const r = await apiPost(helper, 'placeOrder', { symbol: SYM, side: 'sell', type: 'limit', price: bidPrice, qty: need });
      if (r.ok) {
        const got = (r.fills || []).filter((f) => f.makerId === myId).reduce((s, f) => s + f.qty, 0);
        mineFilled += got;
        return true;
      }
    }
    ok(false, '보조 계정 매도 실패', '재료 확보 후에도 주문 실패');
    return false;
  };
  for (let i = 0; i < 5 && mineFilled < PART; i++) await sweep(PART - mineFilled);
  ok(mineFilled >= PART, '보조 계정 매도분이 내 지정가 매수와 부분 체결', mineFilled);
  await tab(page, 'exchange');
  // 다음 상태 브로드캐스트(1.5초)에 부분 체결이 그려지는지 빠르게 확인
  trk = '';
  for (let i = 0; i < 24; i++) {
    const txt = await page.evaluate(() => (document.querySelector('#inbound-tracker') || { textContent: '' }).textContent.replace(/\s+/g, ' ').trim());
    const p0 = parseNums(txt);
    if (p0 && p0.filled >= PART && p0.waiting >= 1) { trk = txt; break; }
    await sleep(150);
  }
  pn = parseNums(trk);
  ok(pn && pn.filled >= PART && pn.waiting >= 1 && pn.total === QTY, `부분 체결 실시간 반영 ${pn && pn.filled} / ${QTY}개 체결 · ${pn && pn.waiting}개 미체결`, trk);
  const bar30 = await page.$eval('#inbound-tracker .ib-bar i', (el) => el.style.width);
  const expectPct = pn ? (pn.filled / pn.total) * 100 : -1;
  ok(Math.abs(Number(parseFloat(bar30)) - expectPct) < 2 && Number(parseFloat(bar30)) > 0, '진행률 바가 체결 비율과 일치', { bar30, expectPct });
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(2000);
  await shot(page, path.join(OUT, '08-inbound-partial.png'));

  // 잔량 전량 체결 → ✅ 입고 완료 + NEW 배지
  for (let i = 0; i < 6 && mineFilled < QTY; i++) {
    await sweep(QTY - mineFilled);
    await sleep(400);
  }
  ok(mineFilled >= QTY, '잔량까지 전량 체결', mineFilled);
  let doneToast = '';
  try {
    await page.waitForFunction(() => /인벤토리 입고 완료/.test(document.querySelector('#toast').textContent), { timeout: 6000 });
    doneToast = await page.$eval('#toast', (e) => e.textContent);
  } catch (e) { doneToast = await page.$eval('#toast', (el) => el.textContent); }
  ok(new RegExp(`✅ \\[${NAME}\\] ×${QTY} 인벤토리 입고 완료`).test(doneToast), '전량 체결 → ✅ 인벤토리 입고 완료 토스트', doneToast);
  await sleep(900);
  trk = await page.evaluate(() => document.querySelector('#inbound-tracker').textContent.replace(/\s+/g, ' ').trim());
  ok(!/미체결 매수 주문/.test(trk) && /인벤토리 입고 완료/.test(trk), '입고 완료 후 대기 배너가 완료 알림으로 바뀜', trk);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, path.join(OUT, '09-inbound-done-banner.png'));
  await tab(page, 'assets');
  const matAfter = await page.evaluate((nm) => {
    const mat = [...document.querySelectorAll('#materials .material')].find((m) => m.textContent.includes(nm));
    return mat ? { text: mat.textContent.replace(/\s+/g, ' ').trim(), fresh: mat.classList.contains('fresh'), hasNew: !!mat.querySelector('.new-badge') } : null;
  }, NAME);
  ok(matAfter && matAfter.hasNew && matAfter.fresh, '새로 입고된 재료에 NEW 배지', matAfter);
  await page.evaluate(() => { const el = document.querySelector('#materials'); if (el) el.scrollIntoView({ block: 'center' }); });
  await sleep(700);
  await shot(page, path.join(OUT, '09-inbound-done.png'));
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(400);

  // ── 7c. 시장가 즉시 매수 → ✅ 토스트 + 내 자산 탭 카운터 뱃지 ──
  await tab(page, 'exchange');
  await page.click('#type-seg button[data-type="market"]');
  await sleep(400);
  await page.$eval('#order-qty', (el) => { el.value = ''; });
  await page.click('#order-qty');
  await page.type('#order-qty', '3');
  await tap(page, '#order-submit');
  await sleep(1200);
  const mktToast = await page.$eval('#toast', (e) => e.textContent);
  const mktN = Number((mktToast.match(/×([\d,]+) 인벤토리 입고 완료/) || [])[1] || '0');
  ok(/✅ \[.+\] ×[\d,]+ 인벤토리 입고 완료/.test(mktToast) && mktN >= 1, '시장가 즉시 매수 → 인벤토리 입고 완료 토스트', mktToast);
  const badge = await page.evaluate(() => {
    const el = document.querySelector('#asset-badge');
    return { hidden: el.classList.contains('hidden'), text: el.textContent };
  });
  ok(!badge.hidden && Number(badge.text) > 0, '내 자산 탭 입고 카운터 뱃지', badge);
  await shot(page, path.join(OUT, '10-market-buy-toast.png'));
  await page.click('#type-seg button[data-type="limit"]');
  await sleep(300);

  // ── 7d. 거래소·마켓·제작 디테일 ──
  await tab(page, 'exchange');
  await pickSymbol(page, 'mana_stone');
  await sleep(700);
  const askPrice = await page.$eval('#asks .book-row:last-child', (el) => Number(el.dataset.price));
  // 호가 ↔ 최근 체결 세그먼트 전환 (화면 길이 반감)
  await page.click('#book-tabs button[data-bk="trades"]');
  await sleep(350);
  const seg = await page.evaluate(() => ({
    tradesVisible: !document.querySelector('#trades-view').classList.contains('hidden'),
    bookHidden: document.querySelector('#book-view').classList.contains('hidden'),
  }));
  ok(seg.tradesVisible && seg.bookHidden, '호가 ↔ 최근 체결 세그먼트 전환', seg);
  await page.click('#book-tabs button[data-bk="book"]');
  await sleep(350);
  ok(await page.$eval('#book-view', (el) => !el.classList.contains('hidden')), '호가 세그먼트로 복귀');
  await page.click('#asks .book-row:last-child');
  await sleep(500);
  const picked = await page.evaluate(() => ({
    price: Number(document.querySelector('#order-price').value),
    side: document.querySelector('#side-seg button.on').dataset.side,
    type: document.querySelector('#type-seg button.on').dataset.type,
    hint: (document.querySelector('#quick-hint') || {}).textContent || '',
  }));
  ok(picked.price === askPrice && picked.side === 'buy' && picked.type === 'limit', '호가창 터치 → 지정가 자동 세팅', picked);
  ok(/최대/.test(picked.hint), '보유 골드 대비 최대 수량 힌트', picked.hint);
  const ext = await page.$eval('#chart-extremes', (el) => el.textContent.replace(/\s+/g, ' ').trim());
  ok(/고 \d/.test(ext) && /저 \d/.test(ext), '차트 고가/저가/변동률', ext);
  // 차트 터치 툴팁(십자선) — 상단으로 올려 차트가 보이게 한 뒤 촬영
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(3400);
  const chartBox = await page.$eval('#chart', (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await page.mouse.click(chartBox.x + chartBox.w * 0.55, chartBox.y + chartBox.h * 0.5); // 탭 → 십자선 고정
  await sleep(500);
  const cross = await page.evaluate(() => {
    const c = document.querySelector('#chart');
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, Math.min(60, c.height)).data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] > 200 && d[i + 1] > 160 && d[i + 2] < 170 && d[i + 3] > 60) return true;
    }
    return false;
  });
  ok(cross, '차트 십자선·시세 툴팁 렌더링', cross);
  await shot(page, path.join(OUT, '11-chart-tooltip.png'));
  const chartEl2 = await page.$('#chart');
  if (chartEl2) await chartEl2.screenshot({ path: path.join(OUT, '11b-chart-only.png') });

  const feedRows = await page.$$eval('#trade-feed .trade-row', (r) => r.length);
  ok(feedRows > 0, '거래소 실시간 체결 피드', feedRows);

  await tab(page, 'market');
  const deals = await page.$$eval('#market-list .deal-tag', (els) => els.map((e) => e.textContent.trim()));
  ok(deals.length > 0 && deals.every((d) => /급매|고가|적정/.test(d)), '적정가 대비 할인/프리미엄 배지', deals.slice(0, 3));
  ok(deals.some((d) => /급매|고가/.test(d)), 'AI 성향별 가격 차이가 배지로 드러남', deals);
  await page.click('#open-price-drawer');
  await sleep(700);
  const drawer = await page.evaluate(() => ({
    open: !document.querySelector('#modal').classList.contains('hidden'),
    hasChart: !!document.querySelector('#drawer-chart'),
    rows: document.querySelectorAll('#modal-body .drawer-list .feed-row').length,
  }));
  ok(drawer.open && drawer.hasChart, '완제품 시세 드로어', drawer);
  await shot(page, path.join(OUT, '12-market-drawer.png'));
  await page.click('#modal-ok');
  await sleep(300);
  ok(await page.$eval('#modal', (el) => el.classList.contains('hidden')), '시세 드로어 닫기');

  // 강화석 확보 → 강화 결과 모달 + 전/후 스탯
  await tab(page, 'exchange');
  await pickSymbol(page, 'enhance_stone');
  await sleep(600);
  await page.click('#type-seg button[data-type="market"]');
  await page.$eval('#order-qty', (el) => { el.value = ''; });
  await page.click('#order-qty');
  await page.type('#order-qty', '6');
  await tap(page, '#order-submit');
  await sleep(1200);
  await page.click('#type-seg button[data-type="limit"]');
  await tab(page, 'craft');
  const craftRows = await page.$$eval('#craft-items .item-row', (rows) => rows.map((r) => r.textContent.replace(/\s+/g, ' ').trim()));
  ok(new Set(craftRows).size === craftRows.length, '제작·강화 목록에 착용 장비 중복 표시 없음', craftRows.length);
  const enhNext = await page.$$eval('.enh-next', (r) => r.length);
  ok(enhNext > 0, '강화 다음 단계 비용·스탯 미리보기', enhNext);
  // 가장 낮은 강화 단계(+0)부터 강화한다 — 비싼 강화 비용으로 실패하지 않도록
  const enhPicked = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#craft-items .item-row')];
    let best = null; let bestN = Infinity;
    for (const r of rows) {
      const t = (r.querySelector('.enh-next') || {}).textContent || '';
      const m = t.match(/다음 \+(\d+)/);
      if (!m) continue;
      const n = Number(m[1]);
      if (n < bestN) { bestN = n; best = r; }
    }
    const btn = best && best.querySelector('.mini-btn[data-act="enhance"]');
    if (!btn) return null;
    btn.click();
    return bestN;
  });
  ok(enhPicked != null, '강화할 장신구 선택', enhPicked);
  await sleep(1000);
  const enhModal = await page.evaluate(() => ({
    open: !document.querySelector('#modal').classList.contains('hidden'),
    title: document.querySelector('#modal-title').textContent,
    body: document.querySelector('#modal-body').textContent.replace(/\s+/g, ' ').trim(),
  }));
  ok(enhModal.open && enhModal.title === '강화 성공', '강화 성공 모달', enhModal.title);
  ok(/명성/.test(enhModal.body) && /초당/.test(enhModal.body) && /→/.test(enhModal.body), '강화 전/후 명성·초당 골드 표시', enhModal.body.slice(0, 140));
  const enhRepeat = await page.evaluate(() => ({
    ok: document.querySelector('#modal-ok').textContent.trim(),
    cancel: document.querySelector('#modal-cancel').textContent.trim(),
    stock: (document.querySelector('.rc-stock') || {}).textContent || '',
    next: (document.querySelector('.rc-next') || {}).textContent || '',
  }));
  ok(/(한 번 더 강화|강화석 부족|골드 부족)/.test(enhRepeat.ok) && enhRepeat.cancel === '닫기', '강화 모달에서 연속 강화·닫기 버튼', enhRepeat);
  ok(/보유 골드/.test(enhRepeat.stock) && /강화석/.test(enhRepeat.stock), '강화 모달 잔량 표시', enhRepeat.stock.slice(0, 60));
  ok(/다음 \+/.test(enhRepeat.next) && /강화석/.test(enhRepeat.next), '강화 모달 다음 단계 비용', enhRepeat.next.slice(0, 60));
  await shot(page, path.join(OUT, '13-enhance-result.png'));
  await page.click('#modal-cancel');
  await sleep(300);

  // 빈 슬롯 터치 → 장착 목록
  await tab(page, 'assets');
  // 앞 단계 모달이 늦게 떠 있으면 먼저 닫는다 (느린 기기 대비)
  await page.evaluate(() => {
    const m = document.querySelector('#modal');
    if (m && !m.classList.contains('hidden')) (document.querySelector('#modal-cancel') || document.querySelector('#modal-ok')).click();
  });
  await sleep(250);
  await tap(page, '#equipped .slot-empty');
  await sleep(600);
  const picker = await page.evaluate(() => ({
    open: !document.querySelector('#modal').classList.contains('hidden'),
    title: document.querySelector('#modal-title').textContent,
    items: document.querySelectorAll('#modal-body .item-row').length,
  }));
  ok(picker.open && /빈 슬롯/.test(picker.title), '빈 슬롯 터치 → 장착할 장신구 목록', picker);
  await shot(page, path.join(OUT, '14-slot-picker.png'));
  await page.click('#modal-ok');
  await sleep(300);

  // 길드/블록딜 화면 — 12단계 길드 사다리
  await tab(page, 'guild');
  const guildCards = await page.$$eval('#guild-list .gcard', (r) => r.length);
  ok(guildCards === 12, `길드 ${guildCards}곳 표시`, guildCards);
  const guildUi = await page.evaluate(() => ({
    next: document.querySelectorAll('#guild-list .gcard.next').length,
    tag: (document.querySelector('#guild-list .gcard.next .gnext-tag') || {}).textContent || '',
    sum: ((document.querySelector('#guild-summary') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    last: (document.querySelectorAll('#guild-list .gcard .gname') || []).length
      ? document.querySelectorAll('#guild-list .gcard .gname')[11].textContent.replace(/\s+/g, ' ').trim() : '',
  }));
  ok(guildUi.next === 1 && /다음 목표/.test(guildUi.tag), '다음에 가입할 길드 1곳 강조', guildUi.next);
  ok(/가입 가능/.test(guildUi.sum) && /명성/.test(guildUi.sum), '길드 현황 요약(가입 가능·다음 길드·필요 명성)', guildUi.sum);
  ok(/영원의 회랑/.test(guildUi.last), '마지막 단계 길드(영원의 회랑)까지 표시', guildUi.last);
  const blocked = await page.$$eval('#block-offers .mini-btn', (bs) => bs.filter((b) => b.disabled).length);
  ok(blocked > 0, '비길드원 블록딜 잠김 표시', blocked);
  const rankRows = await page.$$eval('#rankings .rank-row', (r) => r.length);
  ok(rankRows >= 10, '랭킹 표시', rankRows);
  const logRows = await page.$$eval('#ai-log .feed-row', (r) => r.length);
  ok(logRows > 0, 'AI 동향 피드 표시', logRows);
  await shot(page, path.join(OUT, '05-guild.png'));

  }
  if (process.env.MOBILE_HALF === 'a') {
    console.log(`\n${pass} checks passed (part a)`);
    await browser.close();
    process.exit(process.exitCode || 0);
  }

  // ── 9. 레이아웃/오류 ──
  const layout = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
    tabs: getComputedStyle(document.querySelector('.tabbar')).position,
  }));
  ok(layout.scrollW <= layout.innerW + 1, '가로 스크롤 없음 (390px)', layout);
  ok(errors.length === 0, '콘솔/pageerror 0', errors.slice(0, 5));

  // ── 10. 전체화면 토글 ⛶ (Fullscreen API 또는 iOS 폴백) ──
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
  await shot(page, path.join(OUT, '15-fullscreen.png'));
  await page.click('#fs-btn');
  await sleep(700);
  const fsOff = await page.evaluate(() => ({
    api: !!document.fullscreenElement,
    cls: document.body.classList.contains('fs-fallback'),
    on: document.querySelector('#fs-btn').classList.contains('on'),
    icon: document.querySelector('#fs-btn').textContent.trim(),
  }));
  ok(!fsOff.api && !fsOff.cls && !fsOff.on && fsOff.icon === '⛶', '전체화면 버튼 OFF', fsOff);

  // Fullscreen API 미지원 환경(아이폰 사파리 등) → 폴백 모드 클래스·상태 표시
  await page.evaluate(() => {
    window.__fsBak = Element.prototype.requestFullscreen;
    window.__fsBakWk = Element.prototype.webkitRequestFullscreen;
    Element.prototype.requestFullscreen = undefined;
    Element.prototype.webkitRequestFullscreen = undefined;
  });
  await page.click('#fs-btn');
  await sleep(500);
  const fsFb = await page.evaluate(() => ({
    api: !!document.fullscreenElement,
    cls: document.body.classList.contains('fs-fallback'),
    on: document.querySelector('#fs-btn').classList.contains('on'),
    icon: document.querySelector('#fs-btn').textContent.trim(),
  }));
  ok(!fsFb.api && fsFb.cls && fsFb.on && fsFb.icon === '⤢', '전체화면 미지원 → 폴백 모드(fs-fallback) 동작', fsFb);
  await shot(page, path.join(OUT, '15b-fullscreen-fallback.png'));
  await page.click('#fs-btn');
  await sleep(400);
  const fsFbOff = await page.evaluate(() => ({
    cls: document.body.classList.contains('fs-fallback'),
    on: document.querySelector('#fs-btn').classList.contains('on'),
    icon: document.querySelector('#fs-btn').textContent.trim(),
  }));
  ok(!fsFbOff.cls && !fsFbOff.on && fsFbOff.icon === '⛶', '폴백 전체화면 다시 누르면 해제', fsFbOff);
  await page.evaluate(() => { Element.prototype.requestFullscreen = window.__fsBak; Element.prototype.webkitRequestFullscreen = window.__fsBakWk; });
  ok(errors.length === 0, '전체화면 토글 뒤에도 콘솔 오류 0', errors.slice(0, 5));
  await shot(page, path.join(OUT, '16-after-fullscreen.png'));

  // 스크린샷 (거래소/마켓/제작/자산)
  await tab(page, 'exchange');
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(500);
  await shot(page, path.join(OUT, '01-exchange.png'));
  // 첫 화면에 차트·주문 카드까지 들어오는지 (슬림 UI 핵심 목표)
  const fold = await page.evaluate(() => {
    const r = (sel) => document.querySelector(sel).getBoundingClientRect();
    return {
      topbar: Math.round(r('#topbar').height),
      tracker: !document.querySelector('#inbound-tracker').classList.contains('hidden'),
      barBottom: Math.round(r('.sym-bar').bottom),
      chartBottom: Math.round(r('#chart').bottom),
      orderTop: Math.round(r('.order-card').top),
      orderBottom: Math.round(r('#order-submit').bottom),
      vh: window.innerHeight,
    };
  });
  ok(fold.topbar <= 110, '상단 바 110px 이하 컴팩트', fold);
  ok(fold.barBottom <= (fold.tracker ? 250 : 190), '종목 선택 바가 첫 화면 상단(입고 바 포함 250px 이내)', fold);
  ok(fold.chartBottom <= 520, '가격 차트가 첫 화면(520px 이내)', fold);
  ok(fold.orderBottom <= fold.vh, '매수/매도 주문 카드가 스크롤 없이 보임', fold);
  await tab(page, 'market');
  await shot(page, path.join(OUT, '02-market.png'));
  await tab(page, 'craft');
  await shot(page, path.join(OUT, '03-craft.png'));
  await tab(page, 'assets');
  await shot(page, path.join(OUT, '04-assets.png'));

  // ── 2026-12-01 업데이트 검증 ──────────────────────────────
  // 17) 성능·비교 표시 (오픈마켓 카드)
  await tab(page, 'market');
  await sleep(700);
  const stats = await page.evaluate(() => {
    const card = document.querySelector('#market-list .mcard');
    return {
      cards: document.querySelectorAll('#market-list .mcard').length,
      stat: card ? (card.querySelector('.statline') || {}).textContent || '' : '',
      cmp: card ? (card.querySelector('.cmp-badge') || {}).textContent || '' : '',
      power: card ? (card.querySelector('.statline .pw') || {}).textContent || '' : '',
      better: !!document.querySelector('#market-better'),
      sortVals: [...document.querySelectorAll('#market-sort option')].map((o) => o.value),
    };
  });
  ok(/\+\d/.test(stats.stat) && /\/s/.test(stats.stat), '매물 카드에 초당 골드 표시', stats.stat);
  ok(/명성/.test(stats.stat) && /수수료/.test(stats.stat), '매물 카드에 명성·수수료 표시', stats.stat);
  ok(/⚡/.test(stats.power), '매물 카드에 파워 점수', stats.power);
  ok(/빈 슬롯|▲|▼|=/.test(stats.cmp), '내 장비 대비 비교 배지', stats.cmp);
  ok(stats.better, '내 장비보다 좋은 매물만 토글');
  ok(stats.sortVals.includes('power') && stats.sortVals.includes('value') && stats.sortVals.includes('new'), '정렬: 성능·가성비·최신', stats.sortVals);
  await shot(page, path.join(OUT, '17-market-compare.png'));

  // 필터 토글 동작
  await page.click('#market-better');
  await sleep(900);
  const betterOn = await page.evaluate(() => ({
    on: document.querySelector('#market-better').classList.contains('on'),
    cards: document.querySelectorAll('#market-list .mcard').length,
    empty: (document.querySelector('#market-list .empty') || {}).textContent || '',
  }));
  ok(betterOn.on, '필터 토글 ON 상태 표시', betterOn);
  await page.click('#market-better');
  await sleep(700);

  // 18) 판매 대기 / 판매 완료 내역 분리
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await sleep(400);
  const soldSection = await page.evaluate(() => ({
    pendingTitle: document.querySelector('#my-listing-count').textContent,
    soldCard: !!document.querySelector('#my-sold-card'),
    soldText: (document.querySelector('#my-sold') || {}).textContent || '',
  }));
  ok(soldSection.soldCard, '판매 완료 내역 카드 존재', soldSection);
  ok(/판매 완료|cancel|회수|없습니다/.test(soldSection.soldText), '판매 완료 내역이 비어있지 않거나 안내 표시', soldSection.soldText.slice(0, 60));

  // 19) 판매 완료 배너 (온라인 판매 알림)
  await page.evaluate(() => showSaleBanner(2, 240000, false, { typeName: '왕관' }));
  await sleep(500);
  const banner = await page.evaluate(() => {
    const b = document.querySelector('#sale-banner');
    return { shown: b.classList.contains('show'), text: b.textContent.replace(/\s+/g, ' ').trim() };
  });
  ok(banner.shown && /판매 완료/.test(banner.text) && /실수령/.test(banner.text), '판매 완료 배너 표시', banner);
  await shot(page, path.join(OUT, '18-sale-banner.png'));
  await page.evaluate(() => showSaleBanner(3, 500000, true, null));
  await sleep(400);
  const offlineBanner = await page.evaluate(() => document.querySelector('#sale-banner').textContent.replace(/\s+/g, ' ').trim());
  ok(/부재중 판매 완료/.test(offlineBanner), '오프라인 판매 완료 배너 문구', offlineBanner);
  await shot(page, path.join(OUT, '18b-sale-banner-offline.png'));
  await page.evaluate(() => document.querySelector('#sale-banner').classList.add('hidden'));

  // 20) 내 자산 판매 현황 카드
  await tab(page, 'assets');
  await sleep(500);
  const assetSales = await page.evaluate(() => (document.querySelector('#asset-sales') || {}).textContent || '');
  ok(/판매 대기/.test(assetSales) && /판매 완료/.test(assetSales), '내 자산 탭 판매 현황', assetSales.slice(0, 80));
  const invText = await page.evaluate(() => document.querySelector('#inventory') ? document.querySelector('#inventory').textContent.replace(/\s+/g, ' ').trim() : '');
  ok(/빈 슬롯|▲|▼|=/.test(invText) || /비어 있습니다/.test(invText), '인벤토리 카드 비교 배지(비어 있으면 안내)', invText.slice(0, 60));
  await shot(page, path.join(OUT, '19-assets-sales.png'));

  // 21) 궁극 유물 레시피 (모든 재료 32종)
  await tab(page, 'craft');
  await sleep(600);
  const ult = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('#recipes .recipe')];
    const card = cards.find((c) => c.querySelector('button[data-craft="aurelia_relic"]'));
    if (!card) return { found: false };
    return {
      found: true,
      title: card.querySelector('.rname').textContent.replace(/\s+/g, ' ').trim(),
      mats: card.querySelectorAll('.mat-chip').length,
      ultClass: card.classList.contains('ultimate'),
      firstMats: [...card.querySelectorAll('.mat-chip')].slice(0, 7).map((m) => m.textContent.replace(/\s+/g, '')),
    };
  });
  ok(ult.found, '궁극 유물 레시피 카드 표시', ult);
  ok(ult.mats === 31, `궁극 유물 재료 31종 (${ult.mats})`, ult.firstMats);
  ok(ult.ultClass && /아우렐리아 성유물/.test(ult.title), '궁극 유물 이름·스타일', ult.title);
  await page.evaluate(() => {
    const card = [...document.querySelectorAll('#recipes .recipe')].find((c) => c.querySelector('button[data-craft="aurelia_relic"]'));
    if (card) card.scrollIntoView({ block: 'center' });
  });
  await sleep(350);
  await shot(page, path.join(OUT, '20-ultimate-relic.png'));

  // 22) AI 400명 표시 (부자형 50명 포함)
  const ais = await page.evaluate(async () => {
    const r = await fetch('/healthz').then((x) => x.json());
    return r;
  });
  ok(ais.ais >= 480, `AI ${ais.ais}명 활동`, { ais: ais.ais, players: ais.players });
  ok(ais.dispositions && ais.dispositions.rich === 70, `부자형 AI ${ais.dispositions && ais.dispositions.rich}명`, ais.dispositions);
  ok(ais.tickMs == null || ais.tickMs < 50, `1초 틱 ${ais.tickMs}ms (50ms 이내)`, ais);
  const aiDisp = await page.evaluate(() => {
    const by = {};
    for (const p of (window.__aurelia.data.rankings || [])) by[p.disposition] = (by[p.disposition] || 0) + 1;
    return by;
  });
  ok(Object.keys(aiDisp).length > 0, 'AI 성향 분포 표시', aiDisp);
  await tab(page, 'guild');
  await sleep(600);
  await shot(page, path.join(OUT, '21-guild-ai.png'));

  // 22b) 부족 재료 한 번에 사기 — 카드 버튼 → 확인 모달 → 실제 구매 → 제작 가능 전환 → 제작
  await tab(page, 'craft');
  await sleep(700);
  const pick = await page.evaluate(() => {
    const s = window.__aurelia.data;
    const gold = s.me.gold;
    const rows = Object.entries(s.craftPlans || {})
      .map(([key, p]) => ({ key, ...p }))
      .filter((p) => p && !p.craftable && p.count > 0)
      .sort((a, b) => a.cost - b.cost);
    const affordable = rows.find((p) => p.goldEnough && p.buyQty > 0 && p.cost < gold * 0.6);
    const t = affordable || rows[0] || null;
    return t ? { key: t.key, cost: t.cost, count: t.count, needQty: t.needQty, shortQty: t.shortQty, goldEnough: t.goldEnough, buyQty: t.buyQty, gold } : null;
  });
  ok(!!pick, '부족 재료가 있는 레시피 존재', pick);
  if (pick) {
    const card = await page.evaluate((key) => {
      const c = [...document.querySelectorAll('#recipes .recipe')].find((x) => x.querySelector(`button[data-craft="${key}"]`));
      if (!c) return null;
      const btn = c.querySelector('[data-bulk]');
      return {
        info: (c.querySelector('.bulk-info') || {}).textContent || '',
        btnText: btn ? btn.textContent.replace(/\s+/g, ' ').trim() : null,
        disabled: btn ? btn.disabled : null,
      };
    }, pick.key);
    ok(card && /부족 \d+종/.test(card.info), `카드에 부족 재료 수 표시 (${pick.key})`, card);
    ok(card && (/한 번에 사기/.test(card.btnText || '') || /골드 부족/.test(card.btnText || '')), '카드에 일괄 구매 버튼', card);
    if (card && /골드 부족/.test(card.btnText || '')) {
      ok(card.disabled === true, '골드 부족이면 버튼 비활성화 + 필요 금액 안내', card);
    } else {
      ok(/한 번에 사기/.test(card.btnText) && /G/.test(card.btnText) && card.disabled === false, '버튼에 예상 금액 표시·활성', card.btnText);
      const goldBefore = await goldOf(page);
      await page.evaluate((key) => { const b = document.querySelector(`#recipes button[data-bulk="${key}"]`); if (b) b.scrollIntoView({ block: 'center' }); }, pick.key);
      await sleep(200);
      await page.click(`#recipes button[data-bulk="${pick.key}"]`);
      await sleep(700);
      const modal = await page.evaluate(() => ({
        open: !document.querySelector('#modal').classList.contains('hidden'),
        title: document.querySelector('#modal-title').textContent,
        body: document.querySelector('#modal-body').textContent.replace(/\s+/g, ' ').trim(),
        rows: document.querySelectorAll('#modal-body .bm-row').length,
        ok: document.querySelector('#modal-ok').textContent,
      }));
      ok(modal.open && /부족 재료 일괄 구매/.test(modal.title), '일괄 구매 확인 모달', modal.title);
      ok(modal.rows === pick.count, `모달에 부족 재료 ${pick.count}종 나열`, { rows: modal.rows, count: pick.count });
      ok(/예상 총액/.test(modal.body) && /G/.test(modal.body), '모달에 예상 총액 표시', modal.body.slice(0, 90));
      ok(/\d+%/.test(modal.body), '시세 급등 안전장치 안내', modal.body.slice(-90));
      ok(/G에 구매/.test(modal.ok), '확인 버튼에 금액', modal.ok);
      await shot(page, path.join(OUT, '22-bulk-buy-modal.png'));

      // 시세가 움직여 '새 금액으로 다시 확인' 모달이 뜨면 한 번 더 누른다 (최대 3회)
      for (let attempt = 0; attempt < 3; attempt++) {
        await page.click('#modal-ok');
        await sleep(1600);
        const t = await page.evaluate(() => document.querySelector('#modal-title').textContent);
        if (!/부족 재료 일괄 구매/.test(t)) break;
      }
      const res = await page.evaluate((key) => {
        const s = window.__aurelia.data;
        const plan = (s.craftPlans || {})[key];
        return {
          open: !document.querySelector('#modal').classList.contains('hidden'),
          body: document.querySelector('#modal-body').textContent.replace(/\s+/g, ' ').trim(),
          title: document.querySelector('#modal-title').textContent,
          ok: document.querySelector('#modal-ok').textContent,
          craftable: plan ? plan.craftable : null,
          rows: document.querySelectorAll('#modal-body .bm-row').length,
        };
      }, pick.key);
      ok(res.open && /매수 완료/.test(res.body), '일괄 구매 결과 모달', res.body.slice(0, 80));
      ok(res.craftable === true, '구매 후 그 완제품이 제작 가능 상태로 전환', res.craftable);
      const goldAfter = await goldOf(page);
      const spent = goldBefore - goldAfter;
      ok(spent > 0 && spent <= pick.cost * 1.07 + 5, `실제 지출 ${num2(spent)}G (예상 ${num2(pick.cost)}G)`, { spent, cost: pick.cost });
      await shot(page, path.join(OUT, '22-bulk-buy-result.png'));

      // 모달을 닫고 카드가 '재료 충분 · 바로 제작 가능'으로 바뀌었는지
      await page.click('#modal-cancel');
      await sleep(600);
      const after = await page.evaluate((key) => {
        const c = [...document.querySelectorAll('#recipes .recipe')].find((x) => x.querySelector(`button[data-craft="${key}"]`));
        const row = c && c.querySelector('.bulk-row');
        return {
          row: row ? row.className : '',
          text: row ? row.textContent.replace(/\s+/g, ' ').trim() : '',
          craftOn: c ? !c.querySelector('button[data-craft]').disabled : false,
          lack: c ? c.querySelectorAll('.mat-chip.lack').length : -1,
        };
      }, pick.key);
      ok(/ready/.test(after.row) && /재료 충분/.test(after.text) && after.craftOn && after.lack === 0,
        '카드가 재료 충분 · 제작 가능으로 표시', after);

      // 실제로 제작까지 — 산 재료로 완제품이 나온다
      await page.evaluate((key) => { const b = document.querySelector(`#recipes button[data-craft="${key}"]`); if (b) b.scrollIntoView({ block: 'center' }); }, pick.key);
      await sleep(200);
      await page.click(`#recipes button[data-craft="${pick.key}"]`);
      await sleep(1200);
      const craftedModal = await page.evaluate(() => ({
        open: !document.querySelector('#modal').classList.contains('hidden'),
        title: document.querySelector('#modal-title').textContent,
        body: document.querySelector('#modal-body').textContent.replace(/\s+/g, ' ').trim(),
      }));
      ok(craftedModal.open && /제작 완료/.test(craftedModal.title) && /품질 \d+%/.test(craftedModal.body),
        '일괄 구매한 재료로 실제 제작 완료', craftedModal.title);
      await page.click('#modal-cancel');
      await sleep(400);
    }
  }

  // 22c) 화면 확대 방지 — 뷰포트·터치·입력 폰트
  const zoom = await page.evaluate(() => {
    const meta = document.querySelector('meta[name="viewport"]').content;
    const cs = getComputedStyle(document.body);
    const fonts = [...document.querySelectorAll('input, select, textarea')].map((e) => parseFloat(getComputedStyle(e).fontSize));
    return { meta, touch: cs.touchAction, minInput: fonts.length ? Math.min(...fonts) : 99 };
  });
  ok(/maximum-scale=1/.test(zoom.meta) && /user-scalable=no/.test(zoom.meta), '뷰포트: 확대 금지', zoom.meta);
  ok(zoom.touch === 'manipulation', '터치 시 확대 방지 (touch-action: manipulation)', zoom.touch);
  ok(zoom.minInput >= 16, `모든 입력 폰트 16px 이상 (${zoom.minInput}px)`, zoom.minInput);

  // 22d) T6 창세 재료 — 극희귀 잔여 수량 표시 · 필터 탭
  await tab(page, 'exchange');
  await page.evaluate(() => { const el = document.querySelector('#symbol-bar'); if (el) el.scrollIntoView({ block: 'center' }); });
  await sleep(200);
  await page.click('#symbol-bar');
  await page.waitForFunction(() => !document.querySelector('#sym-sheet').classList.contains('hidden'), { timeout: 4000 });
  await sleep(300);
  const tierTabs = await page.$$eval('#tier-filters .chip', (els) => els.map((e) => e.textContent.trim()));
  ok(tierTabs.includes('T6'), '거래소 티어 필터에 T6 탭', tierTabs);
  await page.evaluate(() => { const b = document.querySelector('#tier-filters .chip[data-tier="6"]'); if (b) b.click(); });
  await sleep(500);
  const t6chips = await page.$$eval('#symbol-chips .sym-item', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
  ok(t6chips.length >= 3 && t6chips.every((t) => /T6/.test(t)), `T6 재료 ${t6chips.length}종만 표시`, t6chips);
  ok(t6chips.every((t) => /극희귀/.test(t)), 'T6 재료에 극희귀 표시', t6chips);
  await page.evaluate(() => { const b = document.querySelector('#symbol-chips .sym-item[data-symbol="genesis_shard"]'); if (b) b.click(); });
  await sleep(900);
  const t6view = await page.evaluate(() => ({
    sub: document.querySelector('#sym-sub').textContent.replace(/\s+/g, ' ').trim(),
    sup: document.querySelector('#sym-supply').textContent.replace(/\s+/g, ' ').trim(),
    asks: document.querySelectorAll('#asks .book-row, #asks > *').length,
    total: (window.__aurelia.data.market.find((m) => m.key === 'genesis_shard') || {}).total,
  }));
  ok(/극희귀/.test(t6view.sub) && /세계/.test(t6view.sub), '종목 바에 극희귀 · 세계 한정 표시', t6view.sub);
  ok(/\//.test(t6view.sup) && /개/.test(t6view.sup), '잔여/총수량 표시', t6view.sup);
  ok(t6view.total <= 200000, `T6 총수량 희귀 (${t6view.total}개)`, t6view.total);
  await shot(page, path.join(OUT, '23-t6-scarce.png'));

  // 22e) 제작 탭 — 최강·TOP 배지 + 100% +0강 기준 미리보기
  await tab(page, 'craft');
  await sleep(800);
  const craftUi = await page.evaluate(() => ({
    top: (document.querySelector('#craft-top') || {}).textContent || '',
    p9: document.querySelectorAll('#recipes .p9').length,
    badges: [...document.querySelectorAll('#recipes .rank-badge')].map((b) => b.textContent.trim()),
    firstP9: (document.querySelector('#recipes .p9') || {}).textContent.replace(/\s+/g, ' ').trim(),
    hasWorldheart: !!document.querySelector('#recipes button[data-craft="worldheart"]'),
    recCount: document.querySelectorAll('#recipes .recipe').length,
  }));
  ok(/최강 장신구/.test(craftUi.top), '제작 탭 상단 최강 장신구 요약', craftUi.top.slice(0, 60));
  ok(/절대의 근원|태원의 관|우주의 성배|영겁의 옥좌|절대자의 성배|창세의 정점/.test(craftUi.top), '최상위 유물이 TOP에 표시', craftUi.top.slice(0, 60));
  ok(craftUi.p9 >= 20 && craftUi.p9 === craftUi.recCount, `모든 카드에 +0강 기준 미리보기 (${craftUi.p9}/${craftUi.recCount})`);
  ok(/100% \+0강 기준/.test(craftUi.firstP9) && /명성 \+/.test(craftUi.firstP9) && /⚡/.test(craftUi.firstP9), '+0강 기준 수치', craftUi.firstP9);
  ok(craftUi.badges.some((b) => /1위/.test(b)) && craftUi.badges.some((b) => /\d+위/.test(b)), '전체 순위 배지 (1위~)', craftUi.badges);
  ok(craftUi.hasWorldheart, 'T6 신규 완제품(세계의 심장) 카드');
  await shot(page, path.join(OUT, '24-craft-top9.png'));

  // 22f) 보유 재료 일괄 매도 — 자산 탭 버튼 · 확인 모달 · 결과
  await tab(page, 'exchange');
  // 위(T6)에서 고른 티어 필터를 전체로 되돌린 뒤 석탄을 고른다
  await page.evaluate(() => { const el = document.querySelector('#symbol-bar'); if (el) el.scrollIntoView({ block: 'center' }); });
  await page.click('#symbol-bar');
  await page.waitForFunction(() => !document.querySelector('#sym-sheet').classList.contains('hidden'), { timeout: 4000 });
  await page.evaluate(() => { const b = document.querySelector('#tier-filters .chip[data-tier="0"]'); if (b) b.click(); });
  await sleep(400);
  await page.evaluate(() => { const b = document.querySelector('#symbol-chips .sym-item[data-symbol="coal"]'); if (b) b.click(); });
  await sleep(700);
  await sleep(400);
  await page.evaluate(() => { const b = document.querySelector('#type-seg button[data-type="market"]'); if (b) b.click(); });
  await sleep(200);
  await page.click('#order-qty');
  await page.type('#order-qty', '30');
  await tap(page, '#order-submit');
  await sleep(1200);
  await tab(page, 'assets');
  await sleep(800);
  const sellBtn = await page.$eval('#sell-all-mats', (e) => ({ text: e.textContent.trim(), disabled: e.disabled }));
  ok(!sellBtn.disabled && /일괄 매도/.test(sellBtn.text) && /G/.test(sellBtn.text), `보유 재료 일괄 매도 버튼 (${sellBtn.text})`, sellBtn);
  const goldPreSell = await goldOf(page);
  await page.evaluate(() => { const b = document.querySelector('#sell-all-mats'); if (b) b.scrollIntoView({ block: 'center' }); });
  await sleep(200);
  await page.click('#sell-all-mats');
  await sleep(600);
  const sellModal = await page.evaluate(() => ({
    open: !document.querySelector('#modal').classList.contains('hidden'),
    title: document.querySelector('#modal-title').textContent,
    body: document.querySelector('#modal-body').textContent.replace(/\s+/g, ' ').trim(),
    ok: document.querySelector('#modal-ok').textContent,
  }));
  ok(sellModal.open && /일괄 매도/.test(sellModal.title), '일괄 매도 확인 모달', sellModal.title);
  ok(/예상 수령액/.test(sellModal.body) && /강화석/.test(sellModal.body), '견적·제외 안내', sellModal.body.slice(0, 100));
  await shot(page, path.join(OUT, '25-sell-all-modal.png'));
  await page.click('#modal-ok');
  await sleep(1500);
  const sellRes = await page.evaluate(() => ({
    open: !document.querySelector('#modal').classList.contains('hidden'),
    title: document.querySelector('#modal-title').textContent,
    body: document.querySelector('#modal-body').textContent.replace(/\s+/g, ' ').trim(),
    coal: (window.__aurelia.data.me.inv.coal || 0),
  }));
  ok(sellRes.open && /매도 완료/.test(sellRes.body), '일괄 매도 결과 모달', sellRes.body.slice(0, 80));
  ok(sellRes.coal === 0, '보유 석탄 전량 매도', sellRes.coal);
  const goldPostSell = await goldOf(page);
  ok(goldPostSell > goldPreSell, `매도 후 골드 증가 ${goldPreSell} → ${goldPostSell}`);
  await shot(page, path.join(OUT, '26-sell-all-result.png'));
  await page.click('#modal-ok');
  await sleep(400);

  // 22g) 미체결 주문 일괄 취소 — 거래소 탭 버튼
  await tab(page, 'exchange');
  await pickSymbol(page, 'iron_ore');
  await sleep(400);
  await page.evaluate(() => { const b = document.querySelector('#type-seg button[data-type="limit"]'); if (b) b.click(); });
  await sleep(200);
  const goldPreOrders = await goldOf(page);
  for (const [price, qty] of [[2, 3], [3, 4]]) {
    await page.$eval('#order-price', (el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }, price);
    await page.$eval('#order-qty', (el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }, qty);
    await tap(page, '#order-submit');
    await sleep(900);
  }
  const ordersNow = await page.evaluate(() => (window.__aurelia.data.me.orders || []).length);
  ok(ordersNow >= 2, `미체결 주문 ${ordersNow}건 생성`, ordersNow);
  const cancelBtn = await page.$eval('#cancel-all-orders', (e) => ({ text: e.textContent.trim(), visible: !!e.offsetParent }));
  ok(cancelBtn.visible && /전체 취소/.test(cancelBtn.text), '미체결 주문 전체 취소 버튼', cancelBtn);
  await page.evaluate(() => { const b = document.querySelector('#cancel-all-orders'); if (b) b.scrollIntoView({ block: 'center' }); });
  await sleep(200);
  await page.click('#cancel-all-orders');
  await sleep(600);
  const cancelModal = await page.evaluate(() => ({
    open: !document.querySelector('#modal').classList.contains('hidden'),
    title: document.querySelector('#modal-title').textContent,
    body: document.querySelector('#modal-body').textContent.replace(/\s+/g, ' ').trim(),
  }));
  ok(cancelModal.open && /전체 취소/.test(cancelModal.title) && /돌려받/.test(cancelModal.body), '일괄 취소 확인 모달', cancelModal.body.slice(0, 80));
  await page.click('#modal-ok');
  await sleep(1200);
  const afterCancel = await page.evaluate(() => (window.__aurelia.data.me.orders || []).length);
  const goldAfterCancel = await goldOf(page);
  ok(afterCancel === 0, '모든 미체결 주문 취소', afterCancel);
  ok(goldAfterCancel >= goldPreOrders, `잠금 골드 반환 (${goldPreOrders} → ${goldAfterCancel})`);
  await shot(page, path.join(OUT, '27-cancel-all.png'));

  // 23) 화면 맨 아래 흰 줄 없음 (일반 + 폴백 전체화면)
  async function bottomCheck(label) {
    const st = await page.evaluate(() => {
      const bar = document.querySelector('.tabbar').getBoundingClientRect();
      const cs = (el) => getComputedStyle(el);
      return {
        vh: window.innerHeight,
        barBottom: Math.round(bar.bottom),
        barTop: Math.round(bar.top),
        htmlBg: cs(document.documentElement).backgroundColor,
        bodyBg: cs(document.body).backgroundColor,
        appBg: cs(document.querySelector('#app')).backgroundColor,
        bodyH: Math.round(document.body.getBoundingClientRect().height),
        scrollH: document.documentElement.scrollHeight,
      };
    });
    const dark = (c) => /rgb\(5, 7, 11\)|rgb\(4, 6, 10\)|rgba\(0, 0, 0, 0\)|rgb\(7, 9, 1[0-9]\)/.test(c.replace(/\s/g, ' '));
    ok(st.barBottom >= st.vh - 1 && st.barBottom <= st.vh + 1, `${label}: 탭바가 화면 맨 아래에 밀착`, st);
    ok(dark(st.htmlBg) && dark(st.bodyBg), `${label}: html/body 배경이 다크`, { html: st.htmlBg, body: st.bodyBg });
    const shot = await page.screenshot({ encoding: 'base64', clip: { x: 0, y: Math.max(0, st.vh - 6), width: 390, height: 6 } });
    const px = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + b64;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, img.width, img.height).data;
      let bright = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] > 200 && d[i + 2] > 200) bright++;
      return { bright, total: d.length / 4 };
    }, shot);
    ok(px.bright / px.total < 0.02, `${label}: 하단 6px에 흰 픽셀 없음 (${px.bright}/${px.total})`, px);
  }
  await tab(page, 'exchange');
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(400);
  await bottomCheck('일반');
  await page.evaluate(() => document.body.classList.add('fs-fallback'));
  await sleep(400);
  await bottomCheck('폴백 전체화면');
  await shot(page, path.join(OUT, '22-fullscreen-bottom.png'));
  await page.evaluate(() => document.body.classList.remove('fs-fallback'));

  console.log(`\n${pass} checks passed${process.exitCode ? ' (with failures)' : ''}`);
  await browser.close();
  process.exit(process.exitCode || 0);
})().catch((e) => { console.error(e); process.exit(1); });
