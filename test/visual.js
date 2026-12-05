const puppeteer = require('/workspace/.cache/uitest/node_modules/puppeteer');
const fs = require('fs');
const OUT = '/workspace/screenshots-living-world-visual';
const PART = process.env.PART || '1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) {}

(async () => {
  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox','--disable-setuid-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl','--ignore-gpu-blocklist','--disable-gpu-sandbox','--disable-dev-shm-usage'],
    defaultViewport: { width: 1280, height: 800 },
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:8080/?auto=1&name=' + encodeURIComponent('이한윤'), { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.__lw && window.__lw.state && window.__lw.state.you, { timeout: 180000 });
  await sleep(6000);
  const shot = async (name) => { await sleep(1500); await page.screenshot({ path: `${OUT}/${name}.png` }); console.log('shot', name, Date.now()); };
  const go = (x, z, yaw) => page.evaluate((x, z, yaw) => { window.__lw.ui.close(); window.__lw.setPos(x, z); window.__lw.face(yaw); }, x, z, yaw);

  if (PART === '1') {
    await shot('01-spawn');
    await go(3, 5, 0.5); await shot('02-plaza');
    await go(-24, -22.6, 0); await shot('03-shop');
    await go(24, -22.6, 0); await shot('04-smithy');
    await go(24, -4.6, 0); await shot('05-tavern');
    await page.evaluate(() => fetch('/api/debug/time?hour=21&minute=20'));
    await sleep(1200);
    await go(0, 12, 0); await shot('06-night');
  } else if (PART === '2') {
    await go(-50, -32, -2.2); await shot('07-forest');
    await go(4, 36, 3.14); await shot('08-pond');
    await go(52, -33, 3.14); await shot('09-mine');
    await go(60, -51.5, 3.14); await shot('10-mine-secret');
    await page.evaluate(() => { window.__lw.ui.close(); window.__lw.setPos(8, 7); window.__lw.act({ kind: 'discover', id: 'well_market' }); });
    await sleep(1800);
    await go(120, 6, 3.14); await shot('11-blackmarket');
    await page.evaluate(() => { window.__lw.ui.close(); window.__lw.setPos(24, -33); window.__lw.act({ kind: 'discover', id: 'secret_forge' }); });
    await sleep(1800);
    await go(120, 38.5, 3.14); await shot('12-secret-forge');
    await page.evaluate(() => window.__lw.openPanel('journal'));
    await sleep(1200); await shot('13-journal');
    await page.evaluate(() => window.__lw.openPanel('map'));
    await sleep(1200); await shot('14-map');
    await page.evaluate(() => window.__lw.ui.close());
  } else if (PART === '3') {
    // 모바일 화면
    const mob = await browser.newPage();
    await mob.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await mob.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
    const e2 = [];
    mob.on('console', (m) => { if (m.type() === 'error') e2.push(m.text()); });
    mob.on('pageerror', (e) => e2.push(e.message));
    await mob.goto('http://127.0.0.1:8080/?auto=1&name=' + encodeURIComponent('모바일'), { waitUntil: 'domcontentloaded', timeout: 120000 });
    await mob.waitForFunction(() => window.__lw && window.__lw.state && window.__lw.state.you, { timeout: 180000 });
    await sleep(6000);
    await mob.screenshot({ path: `${OUT}/15-mobile.png` });
    await mob.evaluate(() => { window.__lw.setPos(-24, -22.8); window.__lw.face(0); });
    await sleep(3000);
    await mob.screenshot({ path: `${OUT}/16-mobile-shop.png` });
    console.log('MOBILE ERRORS', e2);
  }
  console.log('ERRORS', errors);
  await browser.close();
})();
