// 모바일 실제 터치 검증 — 버튼 탭 · 시점 드래그 감도 · 조이스틱 중심 · 이동 가감속
// 실행: (다른 터미널에서 `npm start` 후) node test/mobile-touch.js
const puppeteer = require('/workspace/.cache/uitest/node_modules/puppeteer');
const fs = require('fs');
const OUT = process.env.OUT || '/workspace/screenshots-living-world-mobile-touch';
const URL = process.env.URL || 'http://127.0.0.1:8080';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ARGS = ['--no-sandbox', '--disable-setuid-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-gpu-sandbox', '--disable-dev-shm-usage'];

let pass = 0, fail = 0;
function check(name, ok, extra) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : ''));
  ok ? pass++ : fail++;
}

(async () => {
  try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) { /* ignore */ }
  const browser = await puppeteer.launch({ headless: 'new', args: ARGS });
  const page = await browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('PAGE ' + e.message));
  await page.goto(URL + '/?auto=1&quality=low&name=' + encodeURIComponent('모바일검증'), { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.__lw && window.__lw.state && window.__lw.state.you, { timeout: 120000 });
  await sleep(2500);

  // 1) HUD 버튼이 어떤 판에도 덮이지 않는가 (예전 lookpad 판이 상단 버튼을 덮었다)
  const hit = await page.evaluate(() => [...document.querySelectorAll('.hud-buttons button')].map((b) => {
    const r = b.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { label: b.dataset.panel || b.id, ok: top === b || b.contains(top) };
  }));
  check('상단 HUD 버튼 5개가 터치를 받는다', hit.every((h) => h.ok), hit);

  const tapSel = async (sel) => {
    const r = await page.evaluate((s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, sel);
    await page.touchscreen.tap(r.x, r.y);
    await sleep(450);
  };
  const title = () => page.evaluate(() => (document.getElementById('panel').hidden ? null : document.getElementById('panel-title').textContent));
  const close = async () => { await page.evaluate(() => window.__lw.ui.close()); await sleep(280); };

  // 2) 상단 버튼 실제 손가락 탭
  for (const [sel, want] of [['.hud-buttons button[data-panel="bag"]', '가방'], ['.hud-buttons button[data-panel="journal"]', '일지'],
    ['.hud-buttons button[data-panel="map"]', '아르벨 지도'], ['.hud-buttons button[data-panel="help"]', '도움말']]) {
    await tapSel(sel);
    check('탭 → ' + want, (await title()) === want);
    await close();
  }
  // 3) 감도 슬라이더 (도움말 안)
  await tapSel('.hud-buttons button[data-panel="help"]');
  const sens = await page.evaluate(() => ({ has: !!document.getElementById('look-sens'), label: (document.getElementById('sens-val') || {}).textContent }));
  check('도움말에 화면 감도 슬라이더', sens.has && /×/.test(sens.label || ''), sens);
  await page.evaluate(() => { const s = document.getElementById('look-sens'); s.value = '1.6'; s.dispatchEvent(new Event('input', { bubbles: true })); });
  const saved = await page.evaluate(() => ({ label: document.getElementById('sens-val').textContent, stored: localStorage.getItem('lw-look-scale') }));
  check('감도 조절이 저장된다', saved.label.startsWith('1.6') && saved.stored === '1.6', saved);
  await page.evaluate(() => { const s = document.getElementById('look-sens'); s.value = '1'; s.dispatchEvent(new Event('input', { bubbles: true })); });
  await close();
  await page.screenshot({ path: OUT + '/mobile-hud.png' });

  // 4) 하단 버튼 (한 번 누르면 한 번만)
  await tapSel('#btn-bag'); check('탭 가방', (await title()) === '가방'); await close();
  await tapSel('#btn-sprint');
  const s1 = await page.evaluate(() => document.getElementById('btn-sprint').classList.contains('on'));
  await tapSel('#btn-sprint');
  const s2 = await page.evaluate(() => document.getElementById('btn-sprint').classList.contains('on'));
  check('달리기 토글이 한 번에 한 번', s1 === true && s2 === false);
  await tapSel('#btn-sneak');
  const sn = await page.evaluate(() => document.getElementById('btn-sneak').classList.contains('on'));
  await tapSel('#btn-sneak');
  check('은신 토글', sn === true);
  await tapSel('#btn-chat');
  check('탭 채팅 입력', await page.evaluate(() => !document.getElementById('chat-input-wrap').hidden));
  await page.evaluate(() => { document.getElementById('chat-input').blur(); document.getElementById('chat-input-wrap').hidden = true; document.getElementById('mobile').hidden = false; });

  // 5) 시점 감도 — 기본 0.0098 rad/px (배틀 아레나 0.0069 보다 빠름)
  const look = async (x0, y0, dx, dy) => {
    await page.evaluate(() => { window.__lw.player.yaw = 0; window.__lw.player.pitch = 0; });
    await page.touchscreen.touchStart(x0, y0);
    for (let i = 1; i <= 10; i++) await page.touchscreen.touchMove(x0 + (dx * i) / 10, y0 + (dy * i) / 10);
    await sleep(120);
    await page.touchscreen.touchEnd();
    return page.evaluate(() => ({ yaw: window.__lw.player.yaw, pitch: window.__lw.player.pitch }));
  };
  const l1 = await look(300, 450, 100, 0);
  check('100px 드래그 좌우 회전', Math.abs(-l1.yaw / 100 - 0.0098) < 0.0012, { radPerPx: (-l1.yaw / 100).toFixed(4) });
  const l2 = await look(300, 450, 0, 100);
  check('100px 드래그 상하 회전', Math.abs(-l2.pitch / 100 - 0.0070) < 0.001, { radPerPx: (-l2.pitch / 100).toFixed(4) });
  const l3 = await look(100, 420, 80, 0);
  check('화면 왼쪽 빈 곳 드래그도 시점', Math.abs(l3.yaw) > 0.4, { yaw: +l3.yaw.toFixed(2) });
  const l4 = await look(78, 736, 60, 0);
  check('조이스틱 위 드래그는 시점이 아니다', Math.abs(l4.yaw) < 0.01, { yaw: l4.yaw });

  // 6) 조이스틱 — 손잡이를 잡아도 중심이 맞는가
  const stick = async (sx, sy, tx, ty) => {
    await page.evaluate(() => { window.__lw.ui.close(); window.__lw.setPos(0, 18); window.__lw.face(0); });
    await sleep(600);
    const b = await page.evaluate(() => ({ x: window.__lw.player.x, z: window.__lw.player.z }));
    await page.touchscreen.touchStart(sx, sy);
    await page.touchscreen.touchMove(tx, ty);
    await sleep(700);
    const mid = await page.evaluate(() => ({ x: window.__lw.player.x, z: window.__lw.player.z, spd: window.__lw.player.speed }));
    await page.touchscreen.touchEnd();
    await sleep(500);
    return { b, mid };
  };
  const up = await stick(78, 736, 78, 700);
  check('손잡이 잡고 위로 → 앞으로 곧게', Math.abs(up.mid.x - up.b.x) < 0.45 && up.b.z - up.mid.z > 0.8, up);
  const right = await stick(78, 766, 112, 766);
  check('스틱 오른쪽 → 오른쪽으로', right.mid.x - right.b.x > 0.6 && Math.abs(right.mid.z - right.b.z) < 0.7, right);
  check('놓으면 속도가 잦아든다', up.mid.spd > 2 && (await page.evaluate(() => window.__lw.player.speed)) < 0.8, { held: +up.mid.spd.toFixed(2) });

  console.log('ERRORS', JSON.stringify([...new Set(errs)].slice(0, 10)));
  console.log('RESULT ' + pass + '/' + (pass + fail));
  await browser.close();
  process.exit(fail || errs.length ? 1 : 0);
})().catch((e) => { console.error('CRASH', e); process.exit(2); });
