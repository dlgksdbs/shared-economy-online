'use strict';
/* AURELIA 1.8 라이브 화면 캡처 (390×844) — 초월 유물·전체 순위·T6 호가 */
const path = require('path');
let puppeteer;
try { puppeteer = require('puppeteer'); } catch (e) { puppeteer = require('/workspace/.cache/uitest/node_modules/puppeteer'); }
const EXEC = process.env.CHROME_PATH || '/workspace/.cache/puppeteer/chrome-headless-shell/linux-148.0.7778.97/chrome-headless-shell-linux64/chrome-headless-shell';
process.env.LD_LIBRARY_PATH = ['/workspace/.cache/chromelibs/root/usr/lib/x86_64-linux-gnu', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
const URL = process.env.URL || 'https://rpg-3d-online-production.up.railway.app/';
const OUT = '/workspace/screenshots-aurelia-v18-live';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  require('fs').mkdirSync(OUT, { recursive: true });
  const b = await puppeteer.launch({ executablePath: EXEC, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.evaluateOnNewDocument(() => {
    localStorage.setItem('aurelia_token_v1', 'h_livetest_aurelia_v2');
    localStorage.setItem('aurelia_name_v1', 'E2E');
  });
  await p.goto(URL, { waitUntil: 'networkidle2' });
  await sleep(2500);
  const tab = async (n) => { await p.evaluate((x) => { const b = [...document.querySelectorAll('.tabbar button, nav button')].find((e) => e.textContent.includes(x)); if (b) b.click(); }, n); await sleep(1000); };

  await tab('제작');
  await p.evaluate(() => { const c = [...document.querySelectorAll('#craft-filters .chip')].find((x) => x.textContent.includes('초월 유물')); if (c) c.click(); });
  await sleep(1500);
  await p.screenshot({ path: path.join(OUT, '11-live-transcend.png') });
  await p.evaluate(() => { const el = document.querySelector('#recipes'); if (el) el.scrollIntoView({ block: 'start' }); window.scrollBy(0, 330); });
  await sleep(600);
  await p.screenshot({ path: path.join(OUT, '12-live-transcend-relics.png') });

  await p.evaluate(() => { const c = [...document.querySelectorAll('#craft-filters .chip')].find((x) => x.textContent.trim() === '전체'); if (c) c.click(); });
  await sleep(1200);
  await p.evaluate(() => { const el = document.querySelector('#recipes'); if (el) el.scrollIntoView({ block: 'start' }); window.scrollBy(0, 2300); });
  await sleep(600);
  await p.screenshot({ path: path.join(OUT, '13-live-rank-all.png') });

  await tab('거래소');
  await sleep(900);
  await p.evaluate(() => { const el = document.querySelector('#symbol-bar'); if (el) el.click(); });
  await sleep(900);
  await p.evaluate(() => { const b = [...document.querySelectorAll('#sym-sheet [data-symbol], #sym-sheet .sym')].find((x) => x.textContent.includes('태고의 빛무리')); if (b) b.click(); });
  await sleep(1200);
  await p.screenshot({ path: path.join(OUT, '14-live-t6.png') });

  await p.evaluate(() => { const el = document.querySelector('#symbol-bar'); if (el) el.click(); });
  await sleep(700);
  await p.evaluate(() => { const b = [...document.querySelectorAll('#sym-sheet [data-symbol], #sym-sheet .sym')].find((x) => x.textContent.includes('품질 상향권')); if (b) b.click(); });
  await sleep(1000);
  await p.screenshot({ path: path.join(OUT, '15-live-ticket.png') });

  await tab('오픈마켓');
  await sleep(1200);
  await p.screenshot({ path: path.join(OUT, '16-live-market.png') });

  await b.close();
  console.log('done', OUT);
})().catch((e) => { console.error(e); process.exit(1); });
