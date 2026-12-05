// 주민 3D 모델 — 자연스러운 비율, 얼굴, 머리·모자·복장, 직업 도구, 시대별 옷차림.
// 걷기·뛰기·베기·채광·망치질·나르기·대화·쉼 모션을 부드럽게 이어 붙인다.
import * as THREE from './vendor/three.module.js';

const MAT = new Map();
function mat(color, rough = 0.82, opts = {}) {
  const key = color + rough + (opts.metal || 0) + (opts.emissive || '');
  if (MAT.has(key)) return MAT.get(key);
  const m = new THREE.MeshStandardMaterial({
    color, roughness: rough, metalness: opts.metal || 0,
    emissive: opts.emissive || '#000000', emissiveIntensity: opts.emi || 0,
  });
  MAT.set(key, m);
  return m;
}
function box(w, h, d, material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.castShadow = true; m.receiveShadow = true; return m;
}
function capsule(r, len, material, seg = 6) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.01, len - r * 2), 3, seg), material);
  m.castShadow = true; return m;
}
function sphere(r, material, seg = 10) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2)), material);
  m.castShadow = true; return m;
}

// 시대별 옷 색 보정 — 발전할수록 옷감이 짙고 가지런해진다.
function eraCloth(hex, era) {
  const c = new THREE.Color(hex);
  const hsl = {}; c.getHSL(hsl);
  if (era <= 0) { hsl.s *= 0.55; hsl.l = hsl.l * 0.72 + 0.06; }
  else if (era === 1) { hsl.s *= 0.8; hsl.l = Math.min(0.72, hsl.l * 0.95 + 0.05); }
  else if (era === 2) { hsl.s = Math.min(0.7, hsl.s * 1.12); }
  else if (era === 3) { hsl.s = Math.min(0.62, hsl.s * 0.95); hsl.l = Math.max(0.18, hsl.l * 0.72); }
  else { hsl.s = Math.min(0.6, hsl.s * 0.9); hsl.l = Math.max(0.16, hsl.l * 0.62); }
  c.setHSL(hsl.h, hsl.s, hsl.l);
  return '#' + c.getHexString();
}

const FACE_CACHE = new Map();
function faceTexture(skinHex) {
  if (FACE_CACHE.has(skinHex)) return FACE_CACHE.get(skinHex);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = skinHex;
  g.fillRect(0, 0, 256, 128);
  // 얼굴은 u=0.25 (정면) 근처에 그린다
  const cx = 64, cy = 66;
  // 볼의 붉은 기
  const blush = g.createRadialGradient(cx - 16, cy + 12, 2, cx - 16, cy + 12, 12);
  blush.addColorStop(0, 'rgba(190,110,90,0.22)'); blush.addColorStop(1, 'rgba(190,110,90,0)');
  g.fillStyle = blush; g.beginPath(); g.arc(cx - 16, cy + 12, 12, 0, 7); g.fill();
  const blush2 = g.createRadialGradient(cx + 16, cy + 12, 2, cx + 16, cy + 12, 12);
  blush2.addColorStop(0, 'rgba(190,110,90,0.22)'); blush2.addColorStop(1, 'rgba(190,110,90,0)');
  g.fillStyle = blush2; g.beginPath(); g.arc(cx + 16, cy + 12, 12, 0, 7); g.fill();
  // 눈
  for (const sx of [-1, 1]) {
    g.fillStyle = '#f6f1e8';
    g.beginPath(); g.ellipse(cx + sx * 13, cy, 7.2, 5.2, 0, 0, 7); g.fill();
    g.fillStyle = '#2a2018';
    g.beginPath(); g.arc(cx + sx * 13, cy + 0.5, 3.1, 0, 7); g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(cx + sx * 13 - 1, cy - 1.2, 0.9, 0, 7); g.fill();
    // 눈썹
    g.strokeStyle = '#2c211a'; g.lineWidth = 2.4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(cx + sx * 18, cy - 10); g.quadraticCurveTo(cx + sx * 12, cy - 13, cx + sx * 7, cy - 9); g.stroke();
  }
  // 코
  g.strokeStyle = 'rgba(120,70,50,0.5)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(cx, cy + 6); g.quadraticCurveTo(cx + 3, cy + 15, cx - 2, cy + 16); g.stroke();
  // 입
  g.strokeStyle = '#8a4a3c'; g.lineWidth = 2.6;
  g.beginPath(); g.moveTo(cx - 7, cy + 25); g.quadraticCurveTo(cx, cy + 30, cx + 7, cy + 25); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  FACE_CACHE.set(skinHex, t);
  return t;
}

const TOOLS = {
  axe: () => {
    const g = new THREE.Group();
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.6, 5), mat('#6b4a2f', 0.9));
    h.position.y = 0.06; g.add(h);
    const head = box(0.045, 0.16, 0.2, mat('#b9c0c9', 0.35, { metal: 0.7 }));
    head.position.set(0, 0.36, 0.03); g.add(head);
    const blade = box(0.012, 0.16, 0.07, mat('#e3e9f0', 0.25, { metal: 0.8 }));
    blade.position.set(0, 0.36, 0.15); g.add(blade);
    return g;
  },
  pickaxe: () => {
    const g = new THREE.Group();
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.66, 5), mat('#6b4a2f', 0.9));
    h.position.y = 0.06; g.add(h);
    const head = box(0.5, 0.05, 0.05, mat('#c3cad3', 0.3, { metal: 0.8 }));
    head.position.y = 0.38; g.add(head);
    const t1 = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 4), mat('#e6ecf2', 0.25, { metal: 0.85 }));
    t1.position.set(0.26, 0.38, 0); t1.rotation.z = -Math.PI / 2; g.add(t1);
    const t2 = t1.clone(); t2.position.x = -0.26; t2.rotation.z = Math.PI / 2; g.add(t2);
    return g;
  },
  hoe: () => {
    const g = new THREE.Group();
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.027, 0.72, 5), mat('#7a5738', 0.9));
    h.position.y = 0.05; g.add(h);
    const head = box(0.16, 0.13, 0.02, mat('#a8adb4', 0.5, { metal: 0.4 }));
    head.position.set(0.05, 0.38, 0); head.rotation.z = 0.35; g.add(head);
    return g;
  },
  hammer: () => {
    const g = new THREE.Group();
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.44, 5), mat('#8a6a48', 0.9));
    h.position.y = 0.05; g.add(h);
    const head = box(0.09, 0.1, 0.24, mat('#7d838c', 0.5, { metal: 0.5 }));
    head.position.y = 0.28; g.add(head);
    return g;
  },
  sword: () => {
    const g = new THREE.Group();
    const blade = box(0.05, 0.62, 0.014, mat('#dfe7f0', 0.2, { metal: 0.9 }));
    blade.position.y = 0.4; g.add(blade);
    const guard = box(0.2, 0.035, 0.05, mat('#8a6a30', 0.4, { metal: 0.7 }));
    guard.position.y = 0.11; g.add(guard);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.18, 6), mat('#4a3524', 0.9));
    grip.position.y = 0.02; g.add(grip);
    return g;
  },
  spear: () => {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 1.5, 5), mat('#6b4a2f', 0.9));
    shaft.position.y = 0.45; g.add(shaft);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 5), mat('#dfe7f0', 0.2, { metal: 0.9 }));
    tip.position.y = 1.28; g.add(tip);
    return g;
  },
  book: () => {
    const g = new THREE.Group();
    const cover = box(0.2, 0.05, 0.26, mat('#6b2f2f', 0.8));
    const pages = box(0.18, 0.03, 0.24, mat('#efe6cf', 0.9));
    pages.position.y = 0.01;
    g.add(cover, pages); g.position.y = 0.06;
    return g;
  },
  staff: () => {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.45, 5), mat('#7a5a36', 0.95));
    shaft.position.y = 0.4; g.add(shaft);
    const knob = sphere(0.055, mat('#c9a24a', 0.4, { metal: 0.5 }), 8);
    knob.position.y = 1.12; g.add(knob);
    return g;
  },
  basket: () => {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.16, 8), mat('#a5824e', 0.95));
    b.position.y = 0.1; g.add(b);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.012, 4, 10, Math.PI), mat('#8a6a3c', 0.9));
    handle.position.y = 0.19; handle.rotation.z = 0; g.add(handle);
    return g;
  },
};

export const JOB_TOOL = {
  woodcutter: 'axe', miner: 'pickaxe', farmer: 'hoe', builder: 'hammer',
  guard: 'spear', scholar: 'book', elder: 'staff', gatherer: 'basket', child: null,
  artisan: 'hammer', merchant: 'book', explorer: 'staff', innkeeper: 'basket',
};

const HATS = ['none', 'none', 'straw', 'cap', 'hood'];

export class Villager {
  constructor(look, opts = {}) {
    this.look = look || {};
    this.group = new THREE.Group();
    this.group.userData.villager = this;
    this.era = opts.era || 0;
    this.job = opts.job || 'gatherer';
    this.state = 'idle';
    this.mv = 0;
    this.phase = Math.random() * 6.28;
    this.walkBlend = 0;
    this.workBlend = 0;
    this.talkBlend = 0;
    this.carryBlend = 0;
    this.sitBlend = 0;
    this.targetDir = 0;
    this.curDir = 0;
    this.x = 0; this.z = 0;
    this.selected = false;
    this.build();
    this.setJob(this.job, true);
  }

  build() {
    const L = this.look;
    const g = this.group;
    const skin = mat(L.skin || '#f2c9a8', 0.72);
    const shirtC = eraCloth(L.shirt || '#7a4f3a', this.era);
    const pantsC = eraCloth(L.pants || '#3a3a42', this.era);
    const hairC = mat(L.hair || '#2b2320', 0.95);
    this.skinMat = skin;
    this.shirtMat = mat(shirtC, 0.9);
    this.pantsMat = mat(pantsC, 0.92);
    this.hairMat = hairC;
    const build = L.build || 'normal';
    const width = build === 'stout' ? 1.16 : build === 'slim' ? 0.9 : 1;

    const hips = new THREE.Group();
    hips.position.y = 0.9;
    g.add(hips);
    this.hips = hips;

    const pelvis = box(0.31 * width, 0.2, 0.22, this.pantsMat);
    pelvis.position.y = 0.0;
    const torso = capsule(0.175 * width, 0.58, this.shirtMat, 10);
    torso.position.y = 0.34; torso.scale.z = 0.78;
    const chest = capsule(0.135 * width, 0.3, this.shirtMat, 8);
    chest.position.y = 0.48; chest.scale.set(1.28, 1, 0.92);
    const belt = box(0.33 * width, 0.055, 0.22, mat('#3a2b1e', 0.95));
    belt.position.y = 0.08;
    hips.add(pelvis, torso, chest, belt);
    this.belt = belt;
    this.pelvisMesh = pelvis;
    pelvis.castShadow = false; chest.castShadow = false;

    // 어깨
    this.shoulders = [];
    for (const s of [-1, 1]) {
      const sh = sphere(0.075 * width, this.shirtMat, 8);
      sh.position.set(s * 0.19 * width, 0.5, 0);
      sh.castShadow = false;
      hips.add(sh);
      this.shoulders.push(sh);
    }

    const neck = capsule(0.047, 0.09, skin, 6);
    neck.position.y = 0.62;

    const head = new THREE.Group();
    head.position.y = 0.68;
    this.head = head;
    const faceTex = faceTexture(L.skin || '#f2c9a8');
    const skullMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, map: faceTex });
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.108, 18, 14), skullMat);
    skull.scale.set(1, 1.1, 1);
    skull.rotation.y = -Math.PI / 2;
    skull.castShadow = true;
    head.add(skull);
    const hs = L.hairStyle || 'short';
    if (hs !== 'bald') {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.122, 12, 9, 0, Math.PI * 2, 0, Math.PI * 0.62), hairC);
      cap.position.y = 0.012; cap.scale.set(1.02, 1.05, 1.02);
      head.add(cap);
      if (hs === 'bun') {
        const bun = sphere(0.05, hairC, 8); bun.position.set(0, 0.1, -0.09); head.add(bun);
      }
      if (hs === 'long') {
        const lo = box(0.22, 0.32, 0.1, hairC);
        lo.position.set(0, -0.12, -0.075); head.add(lo);
      }
    }
    neck.position.set(0, -0.06, 0);
    neck.castShadow = false;
    this.neck = neck;
    head.add(neck);
    hips.add(head);

    const makeArm = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.195 * width, 0.5, 0);
      const upper = capsule(0.055, 0.34, this.shirtMat, 7);
      upper.castShadow = false;
      upper.position.y = -0.16;
      const lower = capsule(0.045, 0.3, skin, 7);
      lower.castShadow = false;
      lower.position.y = -0.43;
      const hand = new THREE.Group();
      hand.position.y = -0.58;
      const palm = box(0.07, 0.09, 0.05, skin);
      hand.add(palm);
      pivot.add(upper, lower, hand);
      pivot.userData.hand = hand;
      pivot.userData.handMesh = hand;
      return pivot;
    };
    this.armL = makeArm(-1); this.armR = makeArm(1);
    hips.add(this.armL, this.armR);

    const makeLeg = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.095 * width, 0.9, 0);
      const thigh = capsule(0.075, 0.5, this.pantsMat, 7);
      thigh.castShadow = false;
      thigh.position.y = -0.25;
      const shin = capsule(0.062, 0.38, this.pantsMat, 7);
      shin.castShadow = false;
      shin.position.y = -0.61;
      const shoe = box(0.115, 0.07, 0.22, mat('#2f2620', 0.9));
      shoe.castShadow = false;
      shoe.position.set(0, -0.8, 0.03);
      pivot.add(thigh, shin, shoe);
      return pivot;
    };
    this.legL = makeLeg(-1); this.legR = makeLeg(1);
    g.add(this.legL, this.legR);

    // 시대·직업 복식
    this.apron = box(0.3 * width, 0.48, 0.03, mat('#b48a5e', 0.95));
    this.apron.position.set(0, 0.22, 0.135);
    this.apron.visible = false;
    hips.add(this.apron);

    this.cloak = new THREE.Group();
    const cloakMesh = box(0.42 * width, 0.72, 0.05, mat('#3d4a63', 0.95));
    cloakMesh.position.set(0, 0.28, -0.14);
    cloakMesh.rotation.x = -0.06;
    this.cloak.add(cloakMesh);
    this.cloak.visible = false;
    hips.add(this.cloak);

    this.armor = new THREE.Group();
    const plate = box(0.34 * width, 0.34, 0.1, mat('#8794a2', 0.4, { metal: 0.7 }));
    plate.position.set(0, 0.42, 0.09);
    this.armor.add(plate);
    for (const s of [-1, 1]) {
      const pad = box(0.14, 0.09, 0.18, mat('#9aa7b5', 0.4, { metal: 0.7 }));
      pad.position.set(s * 0.2 * width, 0.55, 0);
      this.armor.add(pad);
    }
    this.armor.visible = false;
    hips.add(this.armor);

    // 모자
    this.hats = {};
    const straw = new THREE.Group();
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.02, 14), mat('#c9a24a', 0.95));
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.09, 10), mat('#c9a24a', 0.95));
    top.position.y = 0.055; straw.add(brim, top);
    straw.position.y = 0.058;
    this.hats.straw = straw;
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), mat('#42506b', 0.95));
    hood.position.y = 0.02; this.hats.hood = hood;
    const cap = new THREE.Group();
    const cb = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.012, 12), mat('#4a3a2a', 0.9));
    cb.position.set(0, 0.03, 0.05);
    const ct = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.09, 10), mat('#4a3a2a', 0.9));
    ct.position.y = 0.078;
    cap.add(cb, ct); this.hats.cap = cap;
    head.add(straw, hood, cap);

    // 재산의 흔적 — 목걸이와 허리 주머니
    this.medal = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), mat('#e8c67e', 0.35, { metal: 0.7, emissive: '#c9a24a', emi: 0.25 }));
    this.medal.position.set(0, 0.5, 0.14);
    this.medal.visible = false;
    hips.add(this.medal);
    this.pouch = box(0.11, 0.13, 0.06, mat('#7a5a38', 0.95));
    this.pouch.position.set(0.16 * width, 0.06, 0.1);
    this.pouch.visible = false;
    hips.add(this.pouch);
    this.wealth = 0;

    // 손에 드는 도구
    this.toolGroup = null;

    // 선택 표시
    const ringGeo = new THREE.RingGeometry(0.42, 0.55, 28);
    const ringMat = new THREE.MeshBasicMaterial({ color: '#f4d38a', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
    this.ring = new THREE.Mesh(ringGeo, ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.03;
    this.ring.visible = false;
    g.add(this.ring);
  }

  setEra(era) {
    if (era === this.era) return;
    this.era = era;
    this.shirtMat.color.set(eraCloth(this.look.shirt || '#7a4f3a', era));
    this.pantsMat.color.set(eraCloth(this.look.pants || '#3a3a42', era));
    this.applyDress();
  }

  setJob(job, force) {
    if (!force && job === this.job) return;
    this.job = job;
    this.applyDress();
  }

  applyDress() {
    const job = this.job, era = this.era;
    // 모자
    for (const k of Object.keys(this.hats)) this.hats[k].visible = false;
    if (job === 'guard') { /* 투구 대신 단단한 모자 */ }
    else if (job === 'scholar' || job === 'explorer') this.hats.hood.visible = true;
    else if (job === 'merchant') this.hats.cap.visible = true;
    else if (job === 'farmer' && era >= 1) this.hats.straw.visible = true;
    else if (this.look.hairStyle === 'cap' && job !== 'child') this.hats.cap.visible = true;

    this.apron.visible = ['farmer', 'artisan', 'innkeeper', 'gatherer'].includes(job) && era >= 1;
    this.cloak.visible = (job === 'merchant' || job === 'scholar' || era >= 3 && job !== 'child') && job !== 'guard';
    this.armor.visible = job === 'guard' || (era >= 2 && job === 'builder');
    this.pouch.visible = era >= 2 && this.wealth >= 40;
    this.medal.visible = this.wealth >= 120;

    // 도구
    if (this.toolGroup) { this.armR.userData.hand.remove(this.toolGroup); this.toolGroup = null; }
    const toolKey = JOB_TOOL[job];
    if (toolKey && TOOLS[toolKey]) {
      const t = TOOLS[toolKey]();
      t.scale.setScalar(0.9);
      t.position.set(0, -0.62, 0.04);
      t.rotation.x = -0.25;
      this.armR.userData.hand.add(t);
      this.toolGroup = t;
    }
    // 시대별 장식 — 황금기에는 옷깃에 금실
    if (this.trim) { this.hips.remove(this.trim); this.trim = null; }
    if (era >= 3) {
      const c = era >= 4 ? '#d9b45c' : '#c9b48a';
      this.trim = box(0.26, 0.035, 0.03, mat(c, 0.5, { metal: 0.4, emissive: era >= 4 ? c : '#000000', emi: era >= 4 ? 0.25 : 0 }));
      this.trim.position.set(0, 0.58, 0.145);
      this.hips.add(this.trim);
    }
  }

  setWealth(money) {
    const w = money || 0;
    if (Math.abs(w - this.wealth) < 15) return;
    this.wealth = w;
    this.applyDress();
  }

  setLOD(level) {
    if (this._lod === level) return;
    this._lod = level;
    const hide = level > 0;
    this.apron.visible = hide ? false : this.apron.visible;
    this.cloak.visible = hide ? false : this.cloak.visible;
    this.armor.visible = hide ? false : this.armor.visible;
    this.belt.visible = !hide;
    if (this.neck) this.neck.visible = !hide;
    if (this.shoulders) for (const s of this.shoulders) s.visible = !hide;
    for (const k of Object.keys(this.hats)) this.hats[k].visible = hide ? false : this.hats[k].visible;
    if (this.pouch) this.pouch.visible = hide ? false : this.pouch.visible;
    if (this.medal) this.medal.visible = hide ? false : this.medal.visible;
    if (this.toolGroup) this.toolGroup.visible = !hide;
    for (const g of [this.armL, this.armR]) {
      const hand = g.userData.handMesh;
      if (hand) hand.visible = !hide;
    }
    if (!hide) this.applyDress();
  }

  setSelected(on) {
    this.selected = on;
    this.ring.visible = on;
  }

  // 상태(kind)와 이동 여부로 목표 포즈를 정한다.
  update(dt, state, moving, speed) {
    this.state = state;
    this.mv = moving ? 1 : 0;
    const target = state === 'work' || ['gather', 'build', 'farm', 'forge', 'explore', 'steal'].includes(state) ? 1 : 0;
    this.walkBlend += ((moving ? 1 : 0) - this.walkBlend) * Math.min(1, dt * 8);
    this.workBlend += (target - this.workBlend) * Math.min(1, dt * 6);
    const talking = state === 'chat';
    this.talkBlend += ((talking ? 1 : 0) - this.talkBlend) * Math.min(1, dt * 5);
    const carrying = state === 'deposit';
    this.carryBlend += ((carrying ? 1 : 0) - this.carryBlend) * Math.min(1, dt * 6);
    const sitting = state === 'sleep' || state === 'rest';
    this.sitBlend += ((sitting ? 1 : 0) - this.sitBlend) * Math.min(1, dt * 4);

    const sp = Math.max(0.4, speed || 1);
    this.phase += dt * (moving ? (4.6 + Math.min(9, sp)) : 1.4);
    const swing = Math.sin(this.phase) * 0.62 * this.walkBlend;
    const bob = Math.abs(Math.sin(this.phase)) * 0.035 * this.walkBlend;

    const breath = Math.sin(this.phase * 0.8) * 0.01;
    this.hips.position.y = (0.9 + bob + breath) * (1 - this.sitBlend * 0.42);
    if (this.sitBlend > 0.02) {
      this.legL.rotation.x = -1.35 * this.sitBlend;
      this.legR.rotation.x = -1.25 * this.sitBlend;
      this.legL.rotation.z = -0.12 * this.sitBlend;
      this.legR.rotation.z = 0.12 * this.sitBlend;
      this.armL.rotation.x += (0.55 - this.armL.rotation.x) * this.sitBlend;
      this.armR.rotation.x += (0.55 - this.armR.rotation.x) * this.sitBlend;
      this.head.rotation.x += (0.28 - this.head.rotation.x) * this.sitBlend;
    }
    this.hips.rotation.z = Math.sin(this.phase) * 0.03 * this.walkBlend;

    // 팔
    const w = this.workBlend;
    const workType = this.workKind();
    let armLx = -swing * 0.75, armRx = swing * 0.75;
    let armLz = -0.06, armRz = 0.06;
    if (w > 0.05) {
      const beat = Math.sin(this.phase * 2.4);
      if (workType === 'chop' || workType === 'hammer') {
        armRx = -1.25 + beat * 1.25 * w; armLx = -0.25 + beat * 0.35 * w;
        armRz = 0.15; armLz = -0.12;
      } else if (workType === 'mine') {
        armRx = -0.9 + Math.sin(this.phase * 2.1) * 0.95 * w;
        armLx = -0.35 + Math.sin(this.phase * 2.1) * 0.3 * w;
      } else if (workType === 'farm') {
        this.hips.rotation.x = 0.12 * w;
        armRx = -0.55 + Math.sin(this.phase * 1.6) * 0.4 * w;
        armLx = -0.45 + Math.sin(this.phase * 1.6 + 1) * 0.25 * w;
      } else if (workType === 'write') {
        armRx = -0.5; armLx = -0.48; armRz = 0.2;
      } else if (workType === 'steal') {
        armRx = -0.9; armLx = -0.8;
      } else {
        armRx = -0.7 + beat * 0.5 * w;
      }
    } else {
      this.hips.rotation.x = (this.hips.rotation.x || 0) * (1 - Math.min(1, dt * 6));
    }
    if (this.talkBlend > 0.02) {
      const t = this.talkBlend;
      armRx += (Math.sin(this.phase * 1.9) * 0.35 - 0.2) * t;
      armLx += (Math.sin(this.phase * 1.5 + 1.2) * 0.22 - 0.1) * t;
      this.head.rotation.y = Math.sin(this.phase * 0.7) * 0.22 * t;
    } else {
      this.head.rotation.y *= 1 - Math.min(1, dt * 4);
    }
    if (this.carryBlend > 0.02) {
      const t = this.carryBlend;
      armRx += (-0.95 - armRx) * t;
      armLx += (-0.95 - armLx) * t;
      armRz += (-0.24 - armRz) * t;
      armLz += (0.24 - armLz) * t;
    }
    this.armL.rotation.x = armLx; this.armR.rotation.x = armRx;
    this.armL.rotation.z = armLz; this.armR.rotation.z = armRz;

    // 다리
    this.legL.rotation.x = swing;
    this.legR.rotation.x = -swing;
    this.head.rotation.x = Math.sin(this.phase * 0.5) * 0.03;

    // 방향 보간
    let diff = this.targetDir - this.curDir;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.curDir += diff * Math.min(1, dt * 7);
    this.group.rotation.y = this.curDir;

    // 선택 링 살짝 맥동
    if (this.selected) {
      const s = 1 + Math.sin(this.phase * 0.9) * 0.03;
      this.ring.scale.set(s, s, 1);
    }
  }

  workKind() {
    if (this.job === 'guard') return 'none';
    if (this.job === 'woodcutter') return 'chop';
    if (this.job === 'miner') return 'mine';
    if (this.job === 'farmer') return 'farm';
    if (this.job === 'builder' || this.job === 'artisan') return 'hammer';
    if (this.job === 'scholar' || this.job === 'merchant' || this.job === 'explorer') return 'write';
    if (this.state === 'steal') return 'steal';
    return 'chop';
  }

  dispose() {
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }
}

export function makeVillager(look, opts) { return new Villager(look, opts); }
