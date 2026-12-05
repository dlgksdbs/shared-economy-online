// 실제 브라우저 검증 — PC 조작·상점·훔치기·숨은 장소·모바일
const puppeteer = require('/workspace/.cache/uitest/node_modules/puppeteer');
const fs = require('fs');
const OUT = process.env.OUT || '/workspace/screenshots-living-world-e2e';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ARGS = ['--no-sandbox','--disable-setuid-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl','--ignore-gpu-blocklist','--disable-gpu-sandbox','--disable-dev-shm-usage'];
const results = [];
const errors = [];
function check(name, ok, extra) { results.push({ name, ok, extra }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + JSON.stringify(extra) : '')); }

(async () => {
  try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) {}
  const browser = await puppeteer.launch({ headless: 'new', args: ARGS, defaultViewport: { width: 1024, height: 640 } });
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push('PC ' + m.text()); });
  page.on('pageerror', (e) => errors.push('PC ' + e.message));
  await page.goto('http://127.0.0.1:8080/?auto=1&quality=low&name=' + encodeURIComponent('검증'), { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.__lw && window.__lw.state && window.__lw.state.you, { timeout: 120000 });
  await sleep(2500);

  const start = await page.evaluate(() => ({ x: __lw.player.x, z: __lw.player.z, npcs: __lw.state.npcs.length, time: __lw.state.time.clock, calls: __lw.renderer.info.render.calls }));
  check('세계 접속 · 주민 56명 · 렌더링', start.npcs === 56 && start.calls > 100, start);
  check('첫 화면 HUD 표시', await page.evaluate(() => !document.getElementById('hud').hidden && document.getElementById('loading').hidden));

  // 1인칭 이동 (소프트웨어 렌더러에서 프레임이 느릴 수 있어 재시도)
  await page.mouse.click(512, 320);
  const holdW = async (ms) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const a = await page.evaluate(() => ({ x: __lw.player.x, z: __lw.player.z }));
      await page.keyboard.down('KeyW');
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(1))));
      await sleep(ms);
      await page.keyboard.up('KeyW');
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(1))));
      await sleep(200);
      const b = await page.evaluate(() => ({ x: __lw.player.x, z: __lw.player.z }));
      if (Math.hypot(b.x - a.x, b.z - a.z) > 0.5) return b;
      await sleep(600);
    }
    return page.evaluate(() => ({ x: __lw.player.x, z: __lw.player.z }));
  };
  const moved = await holdW(2600);
  check('W 키로 실제 이동', Math.abs(moved.z - start.z) > 1.5, { from: start.z, to: moved.z });

  // 마우스 시점 회전
  const yaw0 = await page.evaluate(() => __lw.player.yaw);
  await page.mouse.move(600, 320); await page.mouse.move(700, 320, { steps: 5 });
  const yaw1 = await page.evaluate(() => __lw.player.yaw);
  check('마우스로 시점 회전', Math.abs(yaw1 - yaw0) > 0.01, { yaw0, yaw1 });

  // 벽 충돌
  await page.evaluate(() => { __lw.setPos(-28, -20.2); __lw.face(0); });
  await holdW(1800);
  const wall = await page.evaluate(() => ({ x: __lw.player.x, z: __lw.player.z }));
  check('벽을 뚫지 않는다', wall.z > -22.0, wall);

  // 건물 안으로 걸어 들어가기 (문 통과)
  await page.evaluate(() => { __lw.setPos(-24, -20.3); __lw.face(0); });
  await holdW(3200);
  const inside = await page.evaluate(() => ({ x: __lw.player.x, z: __lw.player.z, prompt: document.getElementById('prompt-text').textContent }));
  check('문을 지나 잡화점 안으로 입장', inside.z < -21.7, inside);

  // 상점 상호작용 → 실제 구매
  await page.evaluate(() => { __lw.ui.close(); __lw.setPos(-24, -23.4); __lw.face(0); });
  await sleep(900);
  const prompt = await page.evaluate(() => document.getElementById('prompt').hidden ? null : document.getElementById('prompt-text').textContent);
  check('상점 상호작용 안내 표시', !!prompt && prompt.includes('잡화점'), { prompt });
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => !document.getElementById('panel').hidden && document.getElementById('panel-title').textContent.includes('잡화점'), { timeout: 8000 });
  const money0 = await page.evaluate(() => __lw.state.you.money);
  const inv0 = await page.evaluate(() => ({ ...__lw.state.you.inv }));
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('#panel-body [data-msg]')].find((x) => x.dataset.msg.includes('"kind":"buy"') && x.dataset.msg.includes('bread'));
    if (b) b.click();
  });
  await sleep(900);
  const after = await page.evaluate(() => ({ money: __lw.state.you.money, inv: { ...__lw.state.you.inv }, panel: document.getElementById('panel-title').textContent }));
  check('빵 구매 — 돈이 줄고 소지품이 늘었다', after.money < money0 && (after.inv.bread || 0) > (inv0.bread || 0), { money0, money: after.money, inv0: inv0.bread, inv: after.inv.bread });

  // 대화
  await page.evaluate(() => { __lw.ui.close(); const lw = __lw; const n = lw.state.npcs.filter(r => !r[5]).sort((a, b) => Math.hypot(a[1]-lw.player.x,a[2]-lw.player.z) - Math.hypot(b[1]-lw.player.x,b[2]-lw.player.z))[0]; if (n) { lw.setPos(n[1] + 1.2, n[2] + 1.2); lw.face(Math.atan2(-(n[1]-lw.player.x), -(n[2]-lw.player.z))); } });
  await sleep(1400);
  await page.keyboard.press('KeyE');
  await sleep(1600);
  const talk = await page.evaluate(() => ({ title: document.getElementById('panel-title').textContent, lines: document.querySelectorAll('.talk-line').length, panel: !document.getElementById('panel').hidden }));
  check('주민과 대화 — 대사 표시', talk.panel && talk.lines > 0, talk);

  // 훔치기 (대화 패널 안 버튼)
  const invBefore = await page.evaluate(() => ({ ...__lw.state.you.inv }));
  await page.evaluate(() => { const b = [...document.querySelectorAll('#panel-body [data-msg]')].find((x) => x.dataset.msg.includes('"kind":"steal"')); if (b) b.click(); });
  await sleep(1400);
  const steal = await page.evaluate(() => {
    const toast = [...document.querySelectorAll('.toast')].map((t) => t.innerText).join(' | ');
    return { toast, wanted: __lw.state.you.wanted, panel: !document.getElementById('panel').hidden, inv: { ...__lw.state.you.inv } };
  });
  check('훔치기 실행 — 결과/목격 판정', steal.toast.length > 0, steal);

  // 숨겨진 장소 — 우물
  await page.evaluate(() => { __lw.ui.close(); __lw.setPos(8, 9.4); __lw.face(0); });
  await sleep(800);
  await page.keyboard.press('KeyE');
  await sleep(600);
  let hiddenPanel = await page.evaluate(() => ({ open: !document.getElementById('panel').hidden, title: document.getElementById('panel-title').textContent, body: document.getElementById('panel-body').innerText.slice(0, 80) }));
  if (hiddenPanel.open) {
    await page.evaluate(() => { const b = [...document.querySelectorAll('#panel-body [data-msg]')].find((x) => x.dataset.msg.includes('discover')); if (b) b.click(); });
    await sleep(1400);
  }
  const disc = await page.evaluate(() => ({ x: __lw.player.x, z: __lw.player.z, discovered: __lw.state.you.discovered, jobs: __lw.state.you.hiddenJobs, titles: __lw.state.you.titles, panelTitle: document.getElementById('panel-title').textContent }));
  check('우물 → 지하 암시장 발견·이동', disc.x > 100 && disc.discovered.includes('well_market') && disc.jobs.includes('black_broker'), disc);
  await page.screenshot({ path: OUT + '/pc-blackmarket.png' });

  // 지도 · 일지 패널
  await page.evaluate(() => __lw.openPanel('map'));
  await sleep(500);
  const mapOk = await page.evaluate(() => !!document.querySelector('.map-wrap canvas'));
  check('지도 패널 캔버스', mapOk);
  await page.evaluate(() => __lw.openPanel('journal'));
  await sleep(400);
  await page.screenshot({ path: OUT + '/pc-journal.png' });
  await page.evaluate(() => __lw.ui.close());

  // 깔끔한 상태 스크린샷
  await page.evaluate(() => { __lw.setPos(0, 18); __lw.face(0); });
  await sleep(1500);
  await page.screenshot({ path: OUT + '/pc-plaza.png' });

  const scroll = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
  check('PC 가로 스크롤 없음', scroll.w <= scroll.c + 1, scroll);

  // ── 모바일 390x844 ──────────────────────────────────────────────
  const mob = await browser.newPage();
  await mob.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
  await mob.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  mob.on('console', (m) => { if (m.type() === 'error') errors.push('MOB ' + m.text()); });
  mob.on('pageerror', (e) => errors.push('MOB ' + e.message));
  await mob.goto('http://127.0.0.1:8080/?auto=1&quality=low&name=' + encodeURIComponent('모바일'), { waitUntil: 'domcontentloaded', timeout: 90000 });
  await mob.waitForFunction(() => window.__lw && window.__lw.state && window.__lw.state.you, { timeout: 120000 });
  await sleep(2500);
  const m = await mob.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth,
    mobile: !document.getElementById('mobile').hidden,
    stick: !!document.getElementById('stick'),
    yaw: __lw.player.yaw,
  }));
  check('모바일 가로 스크롤 없음', m.scrollW <= m.clientW + 1, m);
  check('모바일 조이스틱·버튼 표시', m.mobile && m.stick, m);
  await mob.screenshot({ path: OUT + '/mobile-1.png' });
  // 조이스틱 터치로 이동
  const p0 = await mob.evaluate(() => ({ x: __lw.player.x, z: __lw.player.z }));
  await mob.touchscreen.touchStart(80, 760);
  await mob.touchscreen.touchMove(80, 700);
  await sleep(2200);
  await mob.touchscreen.touchEnd();
  await sleep(400);
  const p1 = await mob.evaluate(() => ({ x: __lw.player.x, z: __lw.player.z }));
  check('모바일 조이스틱으로 이동', Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.8, { p0, p1 });
  // 가방 버튼
  await mob.evaluate(() => document.getElementById('btn-bag').click());
  await sleep(500);
  const bag = await mob.evaluate(() => ({ open: !document.getElementById('panel').hidden, title: document.getElementById('panel-title').textContent, scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth }));
  check('모바일 가방 패널', bag.open && bag.title === '가방', bag);
  await mob.screenshot({ path: OUT + '/mobile-2-bag.png' });
  await mob.evaluate(() => __lw.ui.close());

  console.log('ERRORS', JSON.stringify([...new Set(errors)].slice(0, 20), null, 1));
  const failed = results.filter((r) => !r.ok);
  console.log(`RESULT ${results.length - failed.length}/${results.length} passed`);
  await browser.close();
  process.exit(failed.length || errors.length ? 1 : 0);
})().catch((e) => { console.error('E2E CRASH', e); process.exit(2); });
