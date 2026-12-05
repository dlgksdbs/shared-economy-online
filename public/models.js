// 캐릭터 · 1인칭 팔 · 도구 모델. 모든 것은 코드로 만든 실제 3D 메시다.
import * as THREE from './vendor/three.module.js';

const mat = (color, rough = 0.8, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });

function capsule(r, len, color, rough = 0.85) {
  const g = new THREE.CapsuleGeometry(r, Math.max(0.01, len - r * 2), 4, 8);
  const m = new THREE.Mesh(g, mat(color, rough));
  m.castShadow = true;
  return m;
}
function box(w, h, d, color, rough = 0.8, metal = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, rough, metal));
  m.castShadow = true;
  return m;
}

const TOOL_BUILDERS = {
  axe: () => {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.72, 6), mat('#6b4a2f', 0.9));
    handle.position.y = -0.22; handle.rotation.z = 0.06;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, 0.2), mat('#9aa0a8', 0.35, 0.85));
    head.position.set(0, 0.12, 0.06);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.17, 0.06), mat('#c8ced6', 0.25, 0.9));
    blade.position.set(0, 0.12, 0.17);
    g.add(handle, head, blade);
    return g;
  },
  pickaxe: () => {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.78, 6), mat('#6b4a2f', 0.9));
    handle.position.y = -0.24;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.05), mat('#9aa0a8', 0.3, 0.9));
    head.position.y = 0.15; head.rotation.z = 0.06;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 5), mat('#c8ced6', 0.25, 0.9));
    tip.position.set(0.28, 0.15, 0); tip.rotation.z = -Math.PI / 2;
    g.add(handle, head, tip);
    return g;
  },
  hoe: () => {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.8, 6), mat('#6b4a2f', 0.9));
    handle.position.y = -0.25;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.22), mat('#a8adb4', 0.35, 0.8));
    blade.position.set(0.07, 0.16, 0.06); blade.rotation.x = 0.5;
    g.add(handle, blade);
    return g;
  },
  hammer: () => {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.028, 0.55, 6), mat('#6b4a2f', 0.9));
    handle.position.y = -0.16;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.1), mat('#8e939b', 0.35, 0.9));
    head.position.y = 0.12;
    g.add(handle, head);
    return g;
  },
  rod: () => {
    const g = new THREE.Group();
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.016, 1.5, 5), mat('#8a6a3a', 0.7));
    rod.position.set(0, 0.2, -0.3); rod.rotation.x = 0.9;
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.9, 3), mat('#e8e8e8', 0.5));
    line.position.set(0, 0.5, -0.9);
    g.add(rod, line);
    return g;
  },
  knife: () => {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.14, 5), mat('#3a2a1c', 0.9));
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.26, 0.012), mat('#cfd6de', 0.2, 0.9));
    blade.position.y = 0.2;
    g.add(handle, blade);
    return g;
  },
  ladle: () => {
    const g = new THREE.Group();
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.4, 5), mat('#8a8f96', 0.4, 0.8));
    h.position.y = -0.1;
    const cup = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6, 0, 6.3, 0, 1.7), mat('#a8adb4', 0.35, 0.85));
    cup.position.y = 0.12; cup.rotation.x = Math.PI;
    g.add(h, cup);
    return g;
  },
  torch: () => {
    const g = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.5, 6), mat('#6b4a2f', 0.95));
    stick.position.y = -0.1;
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 7), new THREE.MeshBasicMaterial({ color: '#ffb35c', transparent: true, opacity: 0.95 }));
    flame.position.y = 0.2;
    const glow = new THREE.PointLight('#ff9a3c', 4, 8, 2);
    glow.position.y = 0.24;
    g.add(stick, flame, glow);
    return g;
  },
  sword: () => {
    const g = new THREE.Group();
    const grip = handle(0.03, 0.16, '#3a2a1c');
    const guard = box(0.16, 0.02, 0.04, '#c9a86a', 0.4, 0.8);
    guard.position.y = 0.09;
    const blade = box(0.045, 0.7, 0.012, '#cfd6de', 0.2, 0.9);
    blade.position.y = 0.45;
    g.add(grip, guard, blade);
    return g;
  },
  bag: () => {
    const g = new THREE.Group();
    const b = box(0.22, 0.26, 0.14, '#7a5c3c', 0.95);
    g.add(b);
    return g;
  },
};
function handle(r, len, color) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), mat(color, 0.9));
  return m;
}
export function buildTool(kind) {
  const b = TOOL_BUILDERS[kind];
  return b ? b() : null;
}

export function buildCharacter(look = {}) {
  const g = new THREE.Group();
  const skin = look.skin || '#f2c9a8';
  const shirt = look.shirt || '#7a4f3a';
  const pants = look.pants || '#3a3a42';
  const hair = look.hair || '#2b2320';
  const scale = (look.height || 1.72) / 1.72;
  g.scale.setScalar(scale);

  const hips = new THREE.Group();
  hips.position.y = 0.88;
  g.add(hips);

  const pelvis = box(0.3, 0.2, 0.22, pants, 0.9);
  const torso = capsule(0.15, 0.62, shirt, 0.92);
  torso.position.y = 0.34; torso.scale.set(1, 1, 0.66);
  const chest = capsule(0.12, 0.3, shirt, 0.9);
  chest.position.y = 0.48; chest.scale.set(1.28, 1, 0.85);
  const belt = box(0.32, 0.06, 0.24, '#3a2b1e', 0.95);
  belt.position.y = 0.06;
  hips.add(pelvis, torso, chest, belt);

  // 어깨 — 팔이 몸에서 떨어져 보이지 않게
  for (const side of [-1, 1]) {
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), mat(shirt, 0.92));
    sh.position.set(side * 0.185, 0.49, 0);
    sh.castShadow = true;
    hips.add(sh);
  }

  const neck = capsule(0.038, 0.07, skin, 0.7);
  neck.position.y = 0.61;

  const head = new THREE.Group();
  head.position.y = 0.665;
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.103, 16, 14), mat(skin, 0.65));
  skull.scale.set(1, 1.1, 1.0);
  skull.castShadow = true;
  head.add(skull);
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#241c16' });
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 6, 6), eyeMat);
    eye.position.set(s * 0.035, 0.012, 0.102);
    head.add(eye);
    const brow = box(0.036, 0.008, 0.01, hair, 0.95);
    brow.position.set(s * 0.036, 0.045, 0.1); brow.rotation.z = s * 0.12;
    head.add(brow);
  }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.035, 5), mat(skin, 0.7));
  nose.position.set(0, -0.012, 0.108); nose.rotation.x = Math.PI / 2;
  head.add(nose);
  const mouth = box(0.034, 0.006, 0.006, '#8a5a4a', 0.9);
  mouth.position.set(0, -0.05, 0.102);
  head.add(mouth);
  const hs = look.hairStyle || 'short';
  if (hs !== 'bald') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.118, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), mat(hair, 0.95));
    cap.position.y = 0.014; cap.scale.set(1.02, 1.06, 1.02);
    head.add(cap);
    if (hs === 'bun') {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), mat(hair, 0.95));
      bun.position.set(0, 0.085, -0.1); head.add(bun);
    }
    if (hs === 'long') {
      const lo = box(0.21, 0.3, 0.09, hair, 0.95);
      lo.position.set(0, -0.12, -0.07); head.add(lo);
    }
    if (hs === 'cap') {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.012, 12), mat('#4a3a2a', 0.9));
      brim.position.set(0, 0.03, 0.05);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.108, 0.09, 10), mat('#4a3a2a', 0.9));
      top.position.y = 0.078;
      head.add(brim, top);
    }
  }
  head.add(neck);
  neck.position.y = -0.06;
  hips.add(head);

  const makeArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.19, 0.49, 0);
    const upper = capsule(0.042, 0.32, shirt, 0.9);
    upper.position.y = -0.15;
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.04, 0.05, 8), mat(shirt, 0.9));
    cuff.position.y = -0.3;
    const lower = capsule(0.034, 0.28, skin, 0.75);
    lower.position.y = -0.43;
    const hand = new THREE.Group();
    hand.position.y = -0.57;
    const palm = box(0.052, 0.075, 0.034, skin, 0.65);
    hand.add(palm);
    for (let i = 0; i < 3; i++) {
      const f = box(0.013, 0.038, 0.022, skin, 0.65);
      f.position.set((i - 1) * 0.016, -0.052, 0.004);
      hand.add(f);
    }
    const thumb = box(0.016, 0.04, 0.024, skin, 0.65);
    thumb.position.set(side * -0.034, -0.018, 0.008); thumb.rotation.z = side * 0.5;
    hand.add(thumb);
    pivot.add(upper, cuff, lower, hand);
    pivot.userData.hand = hand;
    return pivot;
  };
  const armL = makeArm(-1), armR = makeArm(1);
  hips.add(armL, armR);

  const makeLeg = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.093, 0.88, 0);
    const thigh = capsule(0.056, 0.48, pants, 0.9);
    thigh.position.y = -0.23;
    const shin = capsule(0.045, 0.36, pants, 0.9);
    shin.position.y = -0.58;
    const shoe = box(0.1, 0.06, 0.19, '#2f2620', 0.9);
    shoe.position.set(0, -0.79, 0.03);
    pivot.add(thigh, shin, shoe);
    return pivot;
  };
  const legL = makeLeg(-1), legR = makeLeg(1);
  g.add(legL, legR);

  // 요리사·상인·대장장이 앞치마
  if (look.apron) {
    const ap = box(0.34, 0.52, 0.03, look.apron, 0.95);
    ap.position.set(0, 0.18, 0.135);
    hips.add(ap);
  }

  g.userData = { hips, head, armL, armR, legL, legR, hand: armR.userData.hand, phase: Math.random() * 6.28, scale };
  return g;
}

export function attachTool(char, kind) {
  const hand = char.userData.hand;
  if (!hand) return;
  if (hand.userData.tool) { hand.remove(hand.userData.tool); hand.userData.tool = null; }
  if (!kind) return;
  const t = buildTool(kind);
  if (!t) return;
  t.scale.setScalar(0.82);
  t.position.set(0, -0.09, 0.02);
  t.rotation.x = -0.4;
  hand.add(t);
  hand.userData.tool = t;
}

// 걷기·호흡·작업 애니메이션
export function animateCharacter(char, dt, speed, working = false) {
  const u = char.userData;
  u.phase += dt * (6 + speed * 2.2) * (speed > 0.05 ? 1 : 0.45);
  const sw = Math.min(1.25, speed / 2.2);
  const swing = Math.sin(u.phase) * 0.7 * sw;
  u.legL.rotation.x = swing;
  u.legR.rotation.x = -swing;
  u.armL.rotation.x = -swing * 0.8;
  u.armR.rotation.x = swing * 0.7 - (working ? 0.4 : 0);
  u.armL.rotation.z = -0.08;
  u.armR.rotation.z = 0.08;
  if (working) {
    u.armR.rotation.x = Math.sin(u.phase * 2.2) * 0.85 - 0.25;
    u.armL.rotation.x = Math.sin(u.phase * 2.2 + 1) * 0.16;
  }
  const breathe = Math.sin(u.phase * 0.8) * 0.012;
  u.hips.position.y = 0.92 + breathe * 0.4 + Math.abs(Math.sin(u.phase)) * 0.018 * sw;
  u.hips.rotation.z = Math.sin(u.phase) * 0.02 * sw;
  u.head.rotation.y = Math.sin(u.phase * 0.35) * 0.18 * (1 - sw);
  u.head.rotation.x = Math.sin(u.phase * 0.5) * 0.04;
}

export function nameTag(name, sub) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 64);
  g.fillStyle = 'rgba(8,11,15,.42)';
  g.beginPath(); g.roundRect(30, 10, 196, 44, 12); g.fill();
  g.fillStyle = '#f6ecd6';
  g.font = '600 28px "Noto Sans CJK KR", "Malgun Gothic", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(name, 128, 33);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.95 }));
  sp.scale.set(0.8, 0.2, 1);
  return sp;
}

// ── 1인칭 팔·도구 ────────────────────────────────────────────────────────────
export function buildViewmodel() {
  const root = new THREE.Group();
  const skin = '#e9b891';
  const sleeve = '#4f6470';

  const makeArm = (side) => {
    const pivot = new THREE.Group();
    const upper = capsule(0.058, 0.42, sleeve, 0.9);
    upper.position.set(side * 0.3, -0.46, -0.14);
    upper.rotation.x = -1.05; upper.rotation.z = side * -0.12;
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.055, 0.08, 10), mat('#3f535e', 0.9));
    cuff.position.set(side * 0.27, -0.42, -0.34); cuff.rotation.x = -1.2;
    const forearm = capsule(0.043, 0.36, skin, 0.65);
    forearm.position.set(side * 0.25, -0.38, -0.5); forearm.rotation.x = -1.32;
    const bracer = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.11, 10), mat('#3a2c22', 0.95));
    bracer.position.set(side * 0.255, -0.36, -0.42); bracer.rotation.x = -1.32;
    pivot.add(bracer);
    const hand = new THREE.Group();
    hand.position.set(side * 0.245, -0.42, -0.6);
    const palm = box(0.066, 0.05, 0.1, skin, 0.6);
    palm.position.set(0, 0, -0.02);
    hand.add(palm);
    for (let i = 0; i < 4; i++) {
      const f = box(0.015, 0.03, 0.075, skin, 0.6);
      f.position.set((i - 1.5) * 0.019, 0.0, -0.105);
      f.rotation.x = -0.22;
      hand.add(f);
    }
    const thumb = box(0.018, 0.03, 0.055, skin, 0.6);
    thumb.position.set(side * -0.05, 0.005, -0.035); thumb.rotation.z = side * 0.5;
    hand.add(thumb);
    pivot.add(upper, cuff, forearm, hand);
    pivot.userData.hand = hand;
    root.add(pivot);
    return pivot;
  };
  const armR = makeArm(1);
  const armL = makeArm(-1);
  armL.visible = false;
  root.scale.setScalar(0.6);
  root.position.set(0.22, -0.22, 0);
  root.rotation.y = 0.18;

  const tools = {};
  for (const k of ['axe', 'pickaxe', 'hoe', 'hammer', 'rod', 'knife', 'ladle', 'torch', 'sword']) {
    const t = buildTool(k);
    if (t) { t.visible = false; armR.userData.hand.add(t); tools[k] = t; }
  }
  let current = null;
  const vm = {
    root, armR, armL, tools,
    setTool(kind) {
      if (current && tools[current]) tools[current].visible = false;
      current = kind;
      if (kind && tools[kind]) {
        tools[kind].visible = true;
        tools[kind].position.set(0, -0.02, -0.14);
        tools[kind].rotation.set(-1.18, 0.15, 0.08);
        tools[kind].scale.setScalar(0.55);
      }
      armL.visible = !!kind && (kind === 'rod' || kind === 'ladle');
    },
    getTool() { return current; },
    action: null,
    play(type, dur = 900) { vm.action = { type, start: performance.now(), dur }; },
    update(dt, speed, t, phase) {
      /* 카메라와 같은 걸음 박자(phase)를 쓰고, 속도에 따라 폭이 커진다.
         예전엔 고정 7rad/s 라 걸음과 손이 따로 놀아 어색했다. */
      const p = (typeof phase === 'number' ? phase : t * 7);
      const amt = Math.min(1.35, Math.max(0, speed) / 3.2);
      const bob = Math.sin(p * 2) * 0.022 * amt;
      const sway = Math.sin(p) * 0.02 * amt + Math.cos(t * 1.7) * 0.004;
      let ay = bob + Math.sin(t * 1.4) * 0.004;
      // 기준 자세(화면 비율에 맞춰 app.js 가 잡아 준 위치)에 흔들림만 더한다
      if (!root.userData.base) root.userData.base = { x: root.position.x, y: root.position.y };
      const base = root.userData.base;
      root.position.set(base.x + sway, base.y + ay, root.position.z);
      root.rotation.z = -Math.sin(p) * 0.02 * amt + Math.sin(t * 1.1) * 0.006;
      // 기본 자세
      armR.rotation.set(0, 0, 0);
      armL.rotation.set(0, 0, 0);
      armR.position.y = 0;
      let actX = 0, actZ = 0, actY = 0;
      if (vm.action) {
        const k = (performance.now() - vm.action.start) / vm.action.dur;
        if (k >= 1) vm.action = null;
        else {
          const s = Math.sin(k * Math.PI);
          const type = vm.action.type;
          if (type === 'swing') { actX = -s * 1.7; actZ = s * 0.25; }
          else if (type === 'reach') { actX = -s * 0.9; actY = s * 0.05; }
          else if (type === 'talk') { actX = -s * 0.35; actZ = Math.sin(k * Math.PI * 4) * 0.12; }
          else if (type === 'eat') { actX = -s * 1.25; actY = s * 0.22; }
          else if (type === 'steal') { actX = -s * 1.1; actZ = -s * 0.4; }
          else if (type === 'pick') { actX = -s * 0.5; }
        }
      }
      armR.rotation.x += actX + Math.sin(p * 2) * 0.05 * amt;
      armR.rotation.z += actZ - Math.sin(p) * 0.05 * amt;
      armR.rotation.y += sway * 2;
      if (armL.visible) { armL.rotation.x = -0.9; armL.rotation.z = 0.25; }
    },
  };
  return vm;
}
