'use strict';
/* 서버 영구 저장 검증 — DATA_DIR · world.json 재사용 · seed.json 일회성 복원
   Railway 볼륨(/app/data)을 붙였을 때 재배포 후에도 세계가 유지되는 경로를 확인한다. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
let pass = 0;
let fail = 0;
const ok = (cond, name, extra) => {
  if (cond) { pass++; console.log('✓', name); return true; }
  fail++; console.error('✗', name, extra === undefined ? '' : JSON.stringify(extra));
  process.exitCode = 1;
  return false;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function boot(dataDir, port) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['server.js'], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, SAVE_EVERY_MS: '300' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    const onData = (d) => {
      out += d.toString();
      if (/listening on/.test(out)) resolve({ child, log: () => out });
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    setTimeout(() => resolve({ child, log: () => out }), 8000);
  });
}

async function health(port) {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/healthz`);
      if (r.ok) return r.json();
    } catch (e) { /* 아직 안 떴다 */ }
    await sleep(200);
  }
  return null;
}

function stop(child) {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null) return resolve();
    child.on('exit', () => resolve());
    try { child.kill('SIGTERM'); } catch (e) { resolve(); }
    setTimeout(resolve, 4000);
  });
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurelia-persist-'));
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(dataDir, { recursive: true });

  // 1) 빈 볼륨 → 새 세계 생성 + world.json 저장
  let { child } = await boot(dataDir, 3411);
  let h = await health(3411);
  ok(!!h, '서버 기동', h);
  ok(h && h.dataDir === dataDir, 'DATA_DIR 환경변수 사용', h && h.dataDir);
  ok(h && h.players >= 100, `새 세계 AI ${h && h.players}명`, h && h.players);

  // 사람 계정 하나 + 상태 변경
  const token = 'persist_token_1';
  const st = await fetch(`http://127.0.0.1:3411/api/state?token=${token}&name=${encodeURIComponent('보존테스트')}`).then((r) => r.json());
  ok(!!st.me && st.me.gold > 0, '사람 계정 생성', st.me && st.me.gold);
  await fetch('http://127.0.0.1:3411/api/action', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, action: 'rename', name: '영구저장' }),
  });
  await sleep(1200); // SAVE_EVERY_MS 300 → 여러 번 저장
  ok(fs.existsSync(path.join(dataDir, 'world.json')), 'world.json 파일 생성', fs.readdirSync(dataDir));
  await stop(child);

  // 2) 같은 DATA_DIR로 재시작 → 세계·사람 계정 유지 (재배포 시뮬레이션)
  ({ child } = await boot(dataDir, 3412));
  h = await health(3412);
  ok(h && h.loadedFrom === 'world', 'world.json에서 복원', h && h.loadedFrom);
  ok(h && h.tick > 0, `틱 이어짐 (${h && h.tick})`, h && h.tick);
  const again = await fetch(`http://127.0.0.1:3412/api/state?token=${token}`).then((r) => r.json());
  ok(again.me && again.me.name === '영구저장', '사람 계정 이름 유지', again.me && again.me.name);
  await stop(child);

  // 3) seed.json 일회성 복원 — 이전 세계를 새 볼륨에 옮겨 넣는 경로
  const snap = JSON.parse(fs.readFileSync(path.join(dataDir, 'world.json'), 'utf8'));
  snap.tick = 424242;
  const human = snap.players.find((p) => p.kind === 'human' && p.token === token);
  if (human) human.gold = 9876543;
  const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'aurelia-seed-'));
  fs.writeFileSync(path.join(fresh, 'seed.json'), JSON.stringify(snap));

  ({ child } = await boot(fresh, 3413));
  h = await health(3413);
  ok(h && h.loadedFrom === 'seed', 'seed.json에서 복원', h && h.loadedFrom);
  const seeded = await fetch(`http://127.0.0.1:3413/api/state?token=${token}`).then((r) => r.json());
  ok(seeded.me && Math.round(seeded.me.gold) >= 9876543, '복원된 계정 골드 유지', seeded.me && seeded.me.gold);
  ok(!fs.existsSync(path.join(fresh, 'seed.json')), 'seed.json은 한 번만 사용됨', fs.readdirSync(fresh));
  ok(fs.readdirSync(fresh).some((f) => /^seed\.json\.restored-/.test(f)), 'seed 백업 이름 변경', fs.readdirSync(fresh));
  ok(fs.existsSync(path.join(fresh, 'world.json')), '복원 즉시 world.json 저장', fs.readdirSync(fresh));
  await stop(child);

  // 4) SIGTERM 저장 — 마지막 상태가 디스크에 남는다
  const after = JSON.parse(fs.readFileSync(path.join(fresh, 'world.json'), 'utf8'));
  ok(after.tick >= 424242, `저장된 틱 ${after.tick}`, after.tick);
  ok(after.players.some((p) => p.kind === 'human' && p.token === token), '사람 계정이 저장본에 존재');

  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(fresh, { recursive: true, force: true });

  console.log(`\n${pass} passed · ${fail} failed`);
})().catch((e) => { console.error(e); process.exit(1); });
