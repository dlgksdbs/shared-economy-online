'use strict';
/* 강화·품질 상향 연타 모달 E2E — 결과 모달에서 '한 번 더' 버튼으로 연속 실행 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { World } = require('../engine/world');

let puppeteer;
try { puppeteer = require('puppeteer'); } catch (e) { puppeteer = require('/workspace/.cache/uitest/node_modules/puppeteer'); }
const EXEC = process.env.CHROME_PATH || '/workspace/.cache/puppeteer/chrome-headless-shell/linux-148.0.7778.97/chrome-headless-shell-linux64/chrome-headless-shell';
process.env.LD_LIBRARY_PATH = ['/workspace/.cache/chromelibs/root/usr/lib/x86_64-linux-gnu', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓', n); } else { fail++; console.error('✗', n, x === undefined ? '' : JSON.stringify(x)); } };

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurelia-enh-'));
  const dataDir = path.join(tmp, 'data'); fs.mkdirSync(dataDir, { recursive: true });
  const w = new World({ seed: 7 });
  const p = w.createHuman('h_enh', '강화테스트');
  p.gold = 5e9;
  p.inv.enhance_stone = 500; p.inv.quality_ticket = 50;
  const mk = (type, q) => {
    const uid = 'it_test' + type + q;
    const it = { uid, type, quality: q, enh: 0, passive: { key: 'income' }, ownerId: p.id, equipped: false, listed: false, craftedBy: 't', craftedAt: Date.now() };
    w.items.set(uid, it); p.items.push(uid); return it;
  };
  mk('sky_ark', 40); mk('ring', 60);
  w.save(path.join(dataDir, 'world.json'), fs, path);

  const PORT = '3144';
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, DATA_DIR: dataDir, SAVE_EVERY_MS: '2000' }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stderr.on('data', (d) => process.stderr.write(d));
  await sleep(2600);

  const b = await puppeteer.launch({ executablePath: EXEC, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const page = await b.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('aurelia_token_v1', 'h_enh');
    localStorage.setItem('aurelia_name_v1', '강화테스트');
  });
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle2' });
  await sleep(2200);
  await page.click('.tabbar button[data-tab="craft"]');
  await sleep(900);

  // 초월 유물 sky_ark 행의 강화 버튼
  const dbg = await page.evaluate(() => ({
    tab: (document.querySelector('.tabbar button.on') || {}).dataset ? (document.querySelector('.tabbar button.on') || {}).dataset.tab : null,
    me: window.__aurelia && window.__aurelia.data && window.__aurelia.data.me
      ? { name: window.__aurelia.data.me.name, items: (window.__aurelia.data.me.items || []).length, eq: (window.__aurelia.data.me.equipped || []).length, gold: window.__aurelia.data.me.gold }
      : null,
    rows: document.querySelectorAll('#craft-items .item-row').length,
  }));
  console.log('DBG', JSON.stringify(dbg));
  await page.screenshot({ path: '/workspace/screenshots-aurelia-v18/dbg-craft.png' });
  const uid = await page.evaluate(() => {
    const row = [...document.querySelectorAll('#craft-items .item-row')].find((r) => r.querySelector('[data-act="enhance"]'));
    return row ? row.querySelector('[data-act="enhance"]').dataset.uid : null;
  });
  ok(!!uid, '강화 버튼 있는 아이템 행', uid);
  if (!uid) { await b.close(); child.kill('SIGTERM'); process.exit(1); }
  await page.evaluate((u) => { const btn = document.querySelector(`[data-act="enhance"][data-uid="${u}"]`); if (btn) btn.scrollIntoView({ block: 'center' }); }, uid);
  await sleep(200);
  await page.click(`[data-act="enhance"][data-uid="${uid}"]`);
  await sleep(1100);

  const modal1 = await page.evaluate(() => ({
    open: !document.querySelector('#modal').classList.contains('hidden'),
    title: document.querySelector('#modal-title').textContent,
    ok: document.querySelector('#modal-ok').textContent.trim(),
    cancel: document.querySelector('#modal-cancel').textContent.trim(),
    cancelHidden: document.querySelector('#modal-cancel').classList.contains('hidden'),
    stock: (document.querySelector('.rc-stock') || {}).textContent || '',
    next: (document.querySelector('.rc-next') || {}).textContent || '',
  }));
  ok(modal1.open && /강화 성공/.test(modal1.title), '강화 결과 모달', modal1.title);
  ok(/한 번 더 강화/.test(modal1.ok), '모달에 한 번 더 강화 버튼', modal1.ok);
  ok(!modal1.cancelHidden && modal1.cancel === '닫기', '하단 닫기 버튼', modal1.cancel);
  ok(/보유 골드/.test(modal1.stock) && /강화석/.test(modal1.stock), '잔량 표시(골드·강화석)', modal1.stock);
  ok(/다음 \+\d/.test(modal1.next) && /초당/.test(modal1.next) && /강화석/.test(modal1.next), '다음 단계 비용·예상 스펙', modal1.next);
  await page.screenshot({ path: '/workspace/screenshots-aurelia-v18/06-enhance-modal.png' });

  // 한 번 더 ×3
  for (let i = 0; i < 3; i++) {
    await page.click('#modal-ok');
    await sleep(1000);
  }
  const after3 = await page.evaluate((u) => {
    const row = document.querySelector(`[data-act="enhance"][data-uid="${u}"]`);
    const item = row ? row.closest('.item-row') : null;
    return {
      enh: item ? (item.querySelector('.enh') || {}).textContent : null,
      ok: document.querySelector('#modal-ok').textContent.trim(),
      next: (document.querySelector('.rc-next') || {}).textContent || '',
      open: !document.querySelector('#modal').classList.contains('hidden'),
    };
  }, uid);
  ok(after3.open && /\+4/.test(after3.enh || ''), '모달 유지 + 연속 강화 4단계', after3);
  ok(/다음 \+5/.test(after3.next), '다음 단계가 갱신된다', after3.next);
  await page.screenshot({ path: '/workspace/screenshots-aurelia-v18/07-enhance-repeat.png' });
  await page.click('#modal-cancel');
  await sleep(400);

  // 품질 상향 연타
  await page.evaluate((u) => { const btn = document.querySelector(`[data-act="upgrade"][data-uid="${u}"]`); if (btn) btn.scrollIntoView({ block: 'center' }); }, uid);
  await sleep(200);
  await page.click(`[data-act="upgrade"][data-uid="${uid}"]`);
  await sleep(1100);
  const up1 = await page.evaluate(() => ({
    title: document.querySelector('#modal-title').textContent,
    ok: document.querySelector('#modal-ok').textContent.trim(),
    stock: (document.querySelector('.rc-stock') || {}).textContent || '',
    next: (document.querySelector('.rc-next') || {}).textContent || '',
    quality: (document.querySelector('.rc-quality') || {}).textContent || '',
  }));
  ok(/품질 상향 성공/.test(up1.title), '품질 상향 결과 모달', up1.title);
  ok(/한 번 더 상향/.test(up1.ok), '한 번 더 상향 (+1%) 버튼', up1.ok);
  ok(/상향권/.test(up1.stock), '상향권 잔량 표시', up1.stock);
  ok(/\+1%/.test(up1.next) && /품질/.test(up1.next), '다음 상향 예상', up1.next);
  await page.screenshot({ path: '/workspace/screenshots-aurelia-v18/08-upgrade-modal.png' });
  for (let i = 0; i < 2; i++) { await page.click('#modal-ok'); await sleep(950); }
  const up3 = await page.evaluate(() => ({
    quality: (document.querySelector('.rc-quality') || {}).textContent || '',
    ok: document.querySelector('#modal-ok').textContent.trim(),
    next: (document.querySelector('.rc-next') || {}).textContent || '',
  }));
  ok(/\(\+1\)/.test(up3.quality), '연속 상향 3회 (+1씩)', up3.quality);
  ok(/\+1%/.test(up3.next), '다음 상향 미리보기 유지', up3.next);
  await page.screenshot({ path: '/workspace/screenshots-aurelia-v18/09-upgrade-repeat.png' });

  await b.close();
  child.kill('SIGTERM');
  console.log(`\n${pass} passed · ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
