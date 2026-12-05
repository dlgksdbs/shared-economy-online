const puppeteer = require('/workspace/.cache/uitest/node_modules/puppeteer');
const fs = require('fs');
const OUT = '/workspace/screenshots-living-world-live';
const URL = 'https://rpg-3d-online-production.up.railway.app';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) {}
const ARGS = ['--no-sandbox','--disable-setuid-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl','--ignore-gpu-blocklist','--disable-gpu-sandbox','--disable-dev-shm-usage'];

(async () => {
  const browser = await puppeteer.launch({ headless: 'new', args: ARGS, defaultViewport: { width: 1280, height: 800 } });
  const errors = [];
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push('A ' + m.text()); });
  page.on('pageerror', (e) => errors.push('A ' + e.message));
  await page.goto(URL + '/?auto=1&name=' + encodeURIComponent('이한윤'), { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.__lw && window.__lw.state && window.__lw.state.you, { timeout: 180000 });
  await sleep(7000);
  const boot = await page.evaluate(() => ({
    name: __lw.state.you.name, npcs: __lw.state.npcs.length, time: __lw.state.time.clock,
    weather: __lw.state.weather, season: __lw.state.season,
    calls: __lw.renderer.info.render.calls, tris: __lw.renderer.info.render.triangles,
    scroll: [document.documentElement.scrollWidth, document.documentElement.clientWidth],
    hud: !document.getElementById('hud').hidden,
  }));
  console.log('BOOT', JSON.stringify(boot));
  await page.screenshot({ path: OUT + '/01-live-spawn.png' });

  // 두 번째 플레이어 접속 → 동기화·채팅
  const page2 = await browser.newPage();
  page2.on('pageerror', (e) => errors.push('B ' + e.message));
  await page2.goto(URL + '/?auto=1&name=' + encodeURIComponent('정원영'), { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page2.waitForFunction(() => window.__lw && window.__lw.state && window.__lw.state.you, { timeout: 180000 });
  await sleep(4000);
  const seen = await page.evaluate(() => (window.__lw.state.players || []).map((p) => p[1]));
  console.log('PLAYERS SEEN BY A', seen);
  const other = await page2.evaluate(() => {
    window.__lw.ui.close();
    window.__lw.setPos(0, 16); window.__lw.face(0);
    return true;
  });
  await sleep(2000);
  // 채팅
  await page.evaluate(() => { document.getElementById('chat-input-wrap').hidden = false; document.getElementById('chat-input').value = '안녕! 마을 사람들'; });
  await page.evaluate(() => {
    const i = document.getElementById('chat-input');
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  await sleep(1500);
  const chat = await page2.evaluate(() => [...document.querySelectorAll('#chat-feed .line')].map((x) => x.innerText).slice(-3));
  console.log('CHAT ON B', chat);
  await page.screenshot({ path: OUT + '/02-live-plaza.png' });

  // 상점 안
  await page.evaluate(() => { __lw.ui.close(); __lw.setPos(-24, -22.8); __lw.face(0); });
  await sleep(3000);
  await page.screenshot({ path: OUT + '/03-live-shop.png' });
  await page.keyboard.press('KeyE');
  await sleep(2000);
  const shopOpen = await page.evaluate(() => !document.getElementById('panel').hidden && document.getElementById('panel-title').textContent);
  console.log('SHOP PANEL', shopOpen);
  await page.screenshot({ path: OUT + '/04-live-shop-panel.png' });
  await page.evaluate(() => __lw.ui.close());

  // 밤 — 서버 시간을 기다리지 않고 클라이언트 하늘만으로 확인할 수는 없으므로 생략

  // 모바일
  const mob = await browser.newPage();
  await mob.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await mob.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
  mob.on('pageerror', (e) => errors.push('M ' + e.message));
  await mob.goto(URL + '/?auto=1&name=' + encodeURIComponent('모바일검수'), { waitUntil: 'domcontentloaded', timeout: 120000 });
  await mob.waitForFunction(() => window.__lw && window.__lw.state && window.__lw.state.you, { timeout: 180000 });
  await sleep(5000);
  const mi = await mob.evaluate(() => ({ scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth, mobile: !document.getElementById('mobile').hidden }));
  console.log('MOBILE', JSON.stringify(mi));
  await mob.screenshot({ path: OUT + '/05-live-mobile.png' });

  console.log('ERRORS', JSON.stringify([...new Set(errors)].slice(0, 20), null, 1));
  await browser.close();
})();
