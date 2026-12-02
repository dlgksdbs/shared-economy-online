'use strict';
/* 1.11 라이브 확인 — 새 계정으로 접속해 거래소(T8)·제작(T8 유물)·오픈마켓 화면을 캡처한다. */
const fs = require('fs');
const path = require('path');
let puppeteer;
try { puppeteer = require('puppeteer'); } catch (e) { puppeteer = require('/workspace/.cache/uitest/node_modules/puppeteer'); }
const EXEC = '/workspace/.cache/puppeteer/chrome-headless-shell/linux-148.0.7778.97/chrome-headless-shell-linux64/chrome-headless-shell';
process.env.LD_LIBRARY_PATH = ['/workspace/.cache/chromelibs/root/usr/lib/x86_64-linux-gnu', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
const URL = process.env.URL || 'https://rpg-3d-online-production.up.railway.app/';
const OUT = process.env.OUT || '/workspace/screenshots-aurelia-v111-live';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({ headless: true, protocolTimeout: 300000, executablePath: EXEC,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--no-proxy-server'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
  const tk = 'h_v111_' + Date.now().toString(36);
  await page.evaluateOnNewDocument((t) => { localStorage.setItem('aurelia_token_v1', t); localStorage.removeItem('aurelia_name_v1'); }, tk);
  await page.goto(URL, { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => { const g = document.querySelector('#gold'); return g && /[0-9]/.test(g.textContent); }, { timeout: 30000 });
  await sleep(2500);
  await page.screenshot({ path: path.join(OUT, '01-home.png') });

  // 거래소 — T8 필터
  await page.evaluate(() => {
    const c = [...document.querySelectorAll('.chips .chip')].find((x) => (x.dataset.tier || '') === '8');
    if (c) { c.scrollIntoView({ block: 'nearest', inline: 'center' }); c.click(); }
  });
  await sleep(1400);
  const syms = await page.evaluate(() => [...document.querySelectorAll('#symbol-chips .sym-item')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()));
  console.log('[live] T8 종목:', JSON.stringify(syms));
  await page.screenshot({ path: path.join(OUT, '02-exchange-t8.png') });
  // 첫 T8 종목 열어 호가 확인
  await page.evaluate(() => { const b = document.querySelector('#symbol-chips .sym-item'); if (b) b.click(); });
  await sleep(1500);
  await page.screenshot({ path: path.join(OUT, '03-t8-book.png') });

  // 제작 — T8 유물 카드
  await page.evaluate(() => document.querySelector('nav button[data-tab="craft"]').click());
  await sleep(1500);
  await page.screenshot({ path: path.join(OUT, '04-craft-top.png') });
  const top = await page.evaluate(() => (document.querySelector('#craft-top') || {}).textContent.replace(/\s+/g, ' ').trim());
  console.log('[live] 제작 TOP:', top && top.slice(0, 160));
  await page.evaluate(() => {
    const b = document.querySelector('#recipes button[data-craft="absolute_origin"]');
    if (b) b.closest('.recipe').scrollIntoView({ block: 'center' });
  });
  await sleep(900);
  await page.screenshot({ path: path.join(OUT, '05-t8-relic-card.png') });

  // 오픈마켓 — 영겁 유물 그룹
  await page.evaluate(() => document.querySelector('nav button[data-tab="market"]').click());
  await sleep(1600);
  await page.screenshot({ path: path.join(OUT, '06-market.png') });
  console.log('[live] 콘솔 오류', errors.length, errors.slice(0, 3));
  await browser.close();
  process.exit(0);
})().catch((e) => { console.error('[live] FAILED', e); process.exit(1); });
