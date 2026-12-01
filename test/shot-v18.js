'use strict';
/* AURELIA 1.8 — 새 T6 재료·초월 유물·전체 순위 배지 화면 캡처 (390×844) */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const DATA_DIR = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'aurelia-shot18-'));
const PORT = process.env.PORT || '3138';
const OUT = process.env.OUT || path.join('/workspace', 'screenshots-aurelia-v18');
fs.mkdirSync(OUT, { recursive: true });

let puppeteer;
try { puppeteer = require('puppeteer'); }
catch (e) { puppeteer = require('/workspace/.cache/uitest/node_modules/puppeteer'); }
const EXEC = process.env.CHROME_PATH ||
  '/workspace/.cache/puppeteer/chrome-headless-shell/linux-148.0.7778.97/chrome-headless-shell-linux64/chrome-headless-shell';
process.env.LD_LIBRARY_PATH = ['/workspace/.cache/chromelibs/root/usr/lib/x86_64-linux-gnu', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT, DATA_DIR, SAVE_EVERY_MS: '5000' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', () => {});
  child.stderr.on('data', (d) => process.stderr.write(d));
  await sleep(2500);

  const browser = await puppeteer.launch({ executablePath: EXEC, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto(`http://127.0.0.1:${PORT}/?token=shot18&name=한윤`, { waitUntil: 'networkidle2' });
  await sleep(2000);

  const tab = async (name) => {
    await page.evaluate((n) => {
      const b = [...document.querySelectorAll('.tabbar button, nav button, .tabs button')].find((x) => x.textContent.includes(n));
      if (b) b.click();
    }, name);
    await sleep(900);
  };

  await tab('제작');
  await page.evaluate(() => {
    const c = [...document.querySelectorAll('#craft-filters .chip')].find((x) => x.textContent.includes('초월 유물'));
    if (c) c.click();
  });
  await sleep(1200);
  await page.screenshot({ path: path.join(OUT, '01-transcend-top.png') });
  await page.evaluate(() => { const el = document.querySelector('#recipes'); if (el) el.scrollIntoView({ block: 'start' }); window.scrollBy(0, 380); });
  await sleep(600);
  await page.screenshot({ path: path.join(OUT, '02-transcend-relics.png') });

  await page.evaluate(() => {
    const c = [...document.querySelectorAll('#craft-filters .chip')].find((x) => x.textContent.trim() === '전체');
    if (c) c.click();
  });
  await sleep(1000);
  const ranks = await page.evaluate(() => [...document.querySelectorAll('#recipes .recipe')].map((c) => ({
    name: (c.querySelector('.rname') || {}).textContent.replace(/\s+/g, ' ').trim(),
    rank: (c.querySelector('.rank-badge') || {}).textContent || null,
  })));
  console.log(JSON.stringify(ranks));
  await page.evaluate(() => { const el = document.querySelector('#recipes'); if (el) el.scrollIntoView({ block: 'start' }); window.scrollBy(0, 2000); });
  await sleep(500);
  await page.screenshot({ path: path.join(OUT, '03-rank-list.png') });

  await tab('거래소');
  await sleep(700);
  await page.evaluate(() => { const el = document.querySelector('#symbol-bar'); if (el) el.click(); });
  await sleep(800);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('#sym-sheet [data-symbol], #sym-sheet .sym')].find((x) => x.textContent.includes('태고의 빛무리'));
    if (b) b.click();
  });
  await sleep(900);
  await page.screenshot({ path: path.join(OUT, '04-t6-primordial.png') });

  await tab('내 자산');
  await sleep(900);
  await page.evaluate(() => { const el = document.querySelector('#income-breakdown'); if (el) el.scrollIntoView({ block: 'center' }); });
  await sleep(400);
  await page.screenshot({ path: path.join(OUT, '05-income-card.png') });

  await browser.close();
  child.kill('SIGTERM');
  console.log('done', OUT);
})().catch((e) => { console.error(e); process.exit(1); });
