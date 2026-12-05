'use strict';
// 실제 브라우저 검증 — PC 1280×800 과 모바일 390×844(터치).
// 카메라·배속·HUD 버튼·주민 추적 카드·패널·가로 스크롤·콘솔 오류를 전부 확인한다.
const puppeteer = require('/workspace/.cache/uitest/node_modules/puppeteer');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = Number(process.env.E2E_PORT || 8190);
const OUT = process.env.OUT || '/workspace/screenshots-civ-2026-12-05';
const ROOT = path.join(__dirname, '..');
const DATA = path.join(os.tmpdir(), 'civ-e2e-data-' + Date.now());
const CHROME = '/workspace/.cache/puppeteer/chrome/linux-148.0.7778.97/chrome-linux64/chrome';
const ARGS = ['--no-sandbox', '--disable-setuid-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-gpu-sandbox', '--disable-dev-shm-usage'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const errors = [];
function check(name, ok, extra) {
  results.push({ name, ok: !!ok, extra });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : ''));
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(DATA, { recursive: true });
  const srv = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  srv.stdout.on('data', () => {});
  srv.stderr.on('data', (d) => console.log('[srv] ' + String(d).trim()));
  let up = false;
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/healthz`); if (r.ok) { up = true; break; } } catch (e) { /* retry */ }
    await sleep(250);
  }
  if (!up) throw new Error('서버가 뜨지 않았다');

  const browser = await puppeteer.launch({
    headless: 'new', protocolTimeout: 300000, executablePath: CHROME, args: ARGS,
    defaultViewport: { width: 1280, height: 800 },
  });

  // ── PC ────────────────────────────────────────────────────────────────
  const page = await browser.newPage();
  const pcErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') pcErrors.push(m.text()); });
  page.on('pageerror', (e) => pcErrors.push(e.message));
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.__civ && window.__civ.state && window.__civ.state.agents.length > 0, { timeout: 90000 });
  await sleep(2500);

  const boot = await page.evaluate(() => ({ bootGone: !document.getElementById('boot'), hud: !!document.getElementById('hud') }));
  check('PC — 세계 접속·HUD 표시', boot.bootGone && boot.hud, boot);

  const start = await page.evaluate(() => ({ day: __civ.state.day, pop: __civ.state.pop, age: __civ.state.age, calls: __civ.counts().drawCalls }));
  check('PC — 주민 20명 이상 렌더링', start.pop >= 20 && start.calls > 100, start);

  const layout = await page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); const q = e.getBoundingClientRect(); return { l: q.left, t: q.top, r: q.right, b: q.bottom }; };
    return { W: innerWidth, H: innerHeight, top: r('#topbar'), dock: r('#dock'), scrollW: document.documentElement.scrollWidth };
  });
  check('PC — HUD가 화면 안에 있고 겹치지 않음', layout.top.t >= 0 && layout.dock.b <= layout.H && layout.dock.t > layout.top.b, layout);
  await page.screenshot({ path: path.join(OUT, 'pc-01-overview.png') });

  // 카메라 회전
  const cam0 = await page.evaluate(() => __civ.cameraState());
  await page.mouse.move(640, 420);
  await page.mouse.down();
  await page.mouse.move(820, 380, { steps: 12 });
  await page.mouse.up();
  await sleep(400);
  const cam1 = await page.evaluate(() => __civ.cameraState());
  check('PC — 드래그로 카메라 회전', Math.abs(cam1.theta - cam0.theta) > 0.1, { before: cam0.theta.toFixed(2), after: cam1.theta.toFixed(2) });

  // 휠 줌
  await page.mouse.move(640, 420);
  await page.mouse.wheel({ deltaY: -600 });
  await sleep(400);
  const cam2 = await page.evaluate(() => __civ.cameraState());
  check('PC — 휠로 확대', cam2.dist < cam1.dist - 3, { before: cam1.dist.toFixed(1), after: cam2.dist.toFixed(1) });

  // 배속 30× + 실제로 움직이고 공사가 시작되는가
  const before = await page.evaluate(() => ({ pos: __civ.state.agents.map((a) => [a.id, a.x, a.z]), built: __civ.state.buildings.length }));
  await page.click('#speed button[data-speed="30"]');
  await sleep(700);
  const speedNow = await page.evaluate(() => __civ.state.speed);
  check('PC — 30× 배속 전환', speedNow === 30, speedNow);
  await sleep(2600);
  const moved = await page.evaluate((before) => {
    let sum = 0;
    for (const [id, x, z] of before.pos) {
      const a = __civ.state.agents.find((v) => v.id === id);
      if (a) sum += Math.hypot(a.x - x, a.z - z);
    }
    return sum;
  }, before);
  check('PC — 30×에서 주민이 실제로 움직임', moved > 2, moved.toFixed(1));
  let construction = false, builtCount = before.built;
  for (let i = 0; i < 40; i++) {
    const b = await page.evaluate(() => ({ sites: __civ.state.buildings.filter((x) => !x.built).length, total: __civ.state.buildings.length, p: Math.max(0, ...__civ.state.buildings.map((x) => x.p || 0)) }));
    if (b.sites > 0 || b.total > builtCount) { construction = true; builtCount = b.total; break; }
    await sleep(750);
  }
  check('PC — 주민들이 새 건물을 짓기 시작함', construction, { built: builtCount });
  await page.click('#speed button[data-speed="3"]');

  // 주민 클릭 → 따라가기 카드
  let selected = false, cardText = '';
  for (let attempt = 0; attempt < 4 && !selected; attempt++) {
    const target = await page.evaluate(() => {
      const a = __civ.state.agents.find((x) => x.kind !== 'sleep') || __civ.state.agents[0];
      return { id: a.id, name: a.n, pt: __civ.screenOf(a.id) };
    });
    if (!target.pt) { await sleep(400); continue; }
    await page.mouse.click(target.pt.x, target.pt.y);
    await sleep(800);
    const res = await page.evaluate(() => ({ hidden: document.getElementById('card').classList.contains('hidden'), text: document.getElementById('card').innerText, cam: __civ.cameraState() }));
    if (!res.hidden && res.text.includes('재산')) { selected = true; cardText = res.text; }
  }
  check('PC — 주민 클릭 → 정보 카드', selected, cardText.split('\n').slice(0, 3).join(' / '));
  await sleep(2200);
  const follow = await page.evaluate(() => {
    const id = [...document.querySelectorAll('#card')].length ? __civ.state.agents.find((a) => a.selected)?.id : null;
    const s = __civ.state.agents.find((a) => a.selected);
    const c = __civ.cameraState();
    return s ? { id: s.id, dist: Math.hypot(c.target[0] - s.x, c.target[2] - s.z), follow: c.follow } : null;
  });
  check('PC — 카메라가 주민을 따라감', follow && follow.dist < 8 && follow.follow, follow);
  await page.screenshot({ path: path.join(OUT, 'pc-02-agent-card.png') });

  // 패널
  await page.click('#dock button[data-panel="village"]');
  await sleep(700);
  const village = await page.evaluate(() => ({ hidden: document.getElementById('panel').classList.contains('hidden'), text: document.getElementById('panel').innerText }));
  check('PC — 마을 현황 패널', !village.hidden && village.text.includes('연대기') && village.text.includes('주민'), village.text.slice(0, 50));
  await page.screenshot({ path: path.join(OUT, 'pc-03-chronicle.png') });
  await page.evaluate(() => document.querySelector('#panel .icon-x').click());
  await sleep(300);
  await page.click('#dock button[data-panel="tech"]');
  await sleep(700);
  const tech = await page.evaluate(() => ({ hidden: document.getElementById('panel').classList.contains('hidden'), text: document.getElementById('panel').innerText }));
  check('PC — 기술·건물 패널', !tech.hidden && tech.text.includes('기술') && tech.text.includes('농경'), tech.text.slice(0, 60));
  await page.screenshot({ path: path.join(OUT, 'pc-04-tech.png') });
  await page.evaluate(() => document.querySelector('#panel .icon-x').click());

  // 시점 초기화
  await page.click('#resetCam');
  await sleep(500);
  const camReset = await page.evaluate(() => __civ.cameraState());
  check('PC — 시점 초기화', camReset.dist > 40, { dist: camReset.dist.toFixed(1) });
  check('PC — 콘솔·페이지 오류 0', pcErrors.length === 0, pcErrors.slice(0, 4));

  // ── 모바일 ────────────────────────────────────────────────────────────
  const m = await browser.newPage();
  const mErrors = [];
  m.on('console', (x) => { if (x.type() === 'error') mErrors.push(x.text()); });
  m.on('pageerror', (e) => mErrors.push(e.message));
  await m.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await m.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await m.waitForFunction(() => window.__civ && window.__civ.state && window.__civ.state.agents.length > 0, { timeout: 90000 });
  await sleep(2500);
  const mbox = await m.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const q = e.getBoundingClientRect(); return { l: +q.left.toFixed(1), t: +q.top.toFixed(1), r: +q.right.toFixed(1), b: +q.bottom.toFixed(1), w: +q.width.toFixed(1), h: +q.height.toFixed(1) }; };
    return {
      W: innerWidth, H: innerHeight, scrollW: document.documentElement.scrollWidth, bodyScrollW: document.body.scrollWidth,
      top: r('#topbar'), dock: r('#dock'), buttons: [...document.querySelectorAll('#dock button')].map((e) => { const q = e.getBoundingClientRect(); return { t: e.textContent.trim(), l: q.left, r: q.right, w: q.width, h: q.height }; }),
    };
  });
  check('모바일 — 가로 스크롤 없음', mbox.scrollW <= mbox.W && mbox.bodyScrollW <= mbox.W, { scrollW: mbox.scrollW, W: mbox.W });
  check('모바일 — 독 버튼 4개 모두 화면 안', mbox.buttons.length >= 4 && mbox.buttons.every((b) => b.l >= 0 && b.r <= mbox.W + 0.5 && b.h >= 36), mbox.buttons);
  check('모바일 — 상단바와 독이 겹치지 않음', mbox.top.b < mbox.dock.t, { topB: mbox.top.b, dockT: mbox.dock.t });
  await m.screenshot({ path: path.join(OUT, 'mo-01-overview.png') });

  // 배속 터치
  await m.tap('#speed button[data-speed="30"]');
  await sleep(700);
  check('모바일 — 30× 터치 전환', (await m.evaluate(() => __civ.state.speed)) === 30);
  await sleep(1500);
  await m.tap('#speed button[data-speed="1"]');
  await sleep(500);

  // 주민 터치
  let mSelected = false, mCard = null;
  for (let attempt = 0; attempt < 4 && !mSelected; attempt++) {
    const t = await m.evaluate(() => {
      const cands = __civ.state.agents.map((a) => ({ a, pt: __civ.screenOf(a.id) }))
        .filter((x) => x.pt && x.pt.x > 30 && x.pt.x < 360 && x.pt.y > 120 && x.pt.y < 620 && x.a.kind !== 'sleep');
      const pick = cands[0] || { a: __civ.state.agents[0], pt: __civ.screenOf(__civ.state.agents[0].id) };
      return { id: pick.a.id, pt: pick.pt };
    });
    if (!t.pt) { await sleep(400); continue; }
    await m.touchscreen.tap(t.pt.x, t.pt.y);
    await sleep(900);
    const res = await m.evaluate(() => {
      const c = document.getElementById('card');
      const q = c.getBoundingClientRect();
      const dock = document.getElementById('dock').getBoundingClientRect();
      return { hidden: c.classList.contains('hidden'), text: c.innerText, box: { l: q.left, r: q.right, t: q.top, b: q.bottom }, dockTop: dock.top };
    });
    if (!res.hidden && res.text.includes('재산')) { mSelected = true; mCard = res; }
  }
  check('모바일 — 주민 터치 → 카드', mSelected, mCard ? mCard.text.split('\n').slice(0, 2).join(' / ') : null);
  if (mCard) check('모바일 — 카드가 화면 안·독과 안 겹침', mCard.box.l >= 0 && mCard.box.r <= 390 && mCard.box.b <= mCard.dockTop + 1, mCard.box);
  await m.screenshot({ path: path.join(OUT, 'mo-02-agent-card.png') });

  // 패널 터치
  await m.tap('#dock button[data-panel="village"]');
  await sleep(700);
  const mPanel = await m.evaluate(() => { const p = document.getElementById('panel'); const q = p.getBoundingClientRect(); return { hidden: p.classList.contains('hidden'), box: { l: q.left, r: q.right, t: q.top, b: q.bottom }, text: p.innerText }; });
  check('모바일 — 마을 현황 패널', !mPanel.hidden && mPanel.text.includes('연대기') && mPanel.box.l >= 0 && mPanel.box.r <= 390, mPanel.box);
  await m.screenshot({ path: path.join(OUT, 'mo-03-chronicle.png') });
  await m.tap('#panel .icon-x');
  await sleep(400);
  check('모바일 — 콘솔·페이지 오류 0', mErrors.length === 0, mErrors.slice(0, 4));

  // 사건·성장 스크린샷 한 장 더 (조금 더 자란 마을)
  await m.tap('#speed button[data-speed="30"]');
  await sleep(12000);
  await m.tap('#speed button[data-speed="1"]');
  await sleep(600);
  await m.screenshot({ path: path.join(OUT, 'mo-04-grown.png') });
  const grown = await m.evaluate(() => ({ day: __civ.state.day, pop: __civ.state.pop, age: __civ.state.age, buildings: __civ.state.buildings.filter((b) => b.built).length, dev: __civ.state.dev }));
  check('모바일 — 시간이 흐르며 마을이 자람', grown.day > 2 && grown.buildings > 6, grown);

  await browser.close();
  srv.kill('SIGKILL');

  const failed = results.filter((r) => !r.ok);
  console.log(`\n=== ${results.length - failed.length}/${results.length} 통과 ===`);
  if (failed.length) {
    console.log('FAILED: ' + failed.map((f) => f.name).join(' | '));
    process.exit(1);
  }
  console.log('스크린샷: ' + OUT);
})().catch((e) => { console.error('E2E FAIL', e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n') : e); process.exit(1); });
