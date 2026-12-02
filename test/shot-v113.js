'use strict';
// 라이브 AURELIA 1.13 — 유물 가격 10배 화면 확인용 스크린샷 (제작·강화 / 오픈마켓)
const fs = require('fs'); const path = require('path');
let puppeteer; try { puppeteer = require('puppeteer'); } catch (e) { puppeteer = require('/workspace/.cache/uitest/node_modules/puppeteer'); }
const EXEC = '/workspace/.cache/puppeteer/chrome-headless-shell/linux-148.0.7778.97/chrome-headless-shell-linux64/chrome-headless-shell';
process.env.LD_LIBRARY_PATH = '/workspace/.cache/chromelibs/root/usr/lib/x86_64-linux-gnu';
const OUT = '/workspace/screenshots-aurelia-v113-live';
fs.mkdirSync(OUT, { recursive: true });
const URL = 'https://rpg-3d-online-production.up.railway.app/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: EXEC, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(URL, { waitUntil: 'networkidle2' });
  await sleep(3000);
  const tab = async (sel) => { await p.evaluate((s) => { const btn = document.querySelector(`.tabbar button[data-tab="${s}"]`); if (btn) btn.click(); }, sel); await sleep(1200); };

  // 1) 제작·강화 — 영겁 유물(T8) 기본가 10배
  await tab('craft');
  await p.evaluate(() => { const c = [...document.querySelectorAll('#craft-filters .chip')].find((x) => x.textContent.includes('영겁 유물')); if (c) c.click(); });
  await sleep(1200);
  await p.screenshot({ path: path.join(OUT, '01-craft-t8.png') });
  await p.evaluate(() => { const el = document.querySelector('#recipes'); if (el) el.scrollIntoView({ block: 'start' }); window.scrollBy(0, 260); });
  await sleep(600);
  await p.screenshot({ path: path.join(OUT, '02-craft-t8-card.png') });

  // 2) 오픈마켓 — 매물 가격(10배)과 적정가
  await tab('market');
  await sleep(1500);
  await p.screenshot({ path: path.join(OUT, '03-market.png') });
  await p.evaluate(() => { const sel = document.querySelector('#market-sort') || document.querySelector('.mkt-sort select'); if (sel) { sel.value = 'price_desc'; sel.dispatchEvent(new Event('change')); } else { const opt = [...document.querySelectorAll('#market .chip, #market-filters .chip')].find((x) => x.textContent.includes('비싼')); if (opt) opt.click(); } });
  await sleep(1500);
  await p.screenshot({ path: path.join(OUT, '04-market-expensive.png') });

  // 3) 거래소 — 재료 가격은 그대로(10배 아님)
  await tab('exchange');
  await sleep(1000);
  await p.screenshot({ path: path.join(OUT, '05-exchange.png') });

  await b.close();
  console.log('done');
})();
