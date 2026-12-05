// 마을 전체를 실제 3D 로 세운다 — 지붕·창문·문·간판·내부 가구·숨은 장소까지.
import * as THREE from './vendor/three.module.js';
import { textures, textTexture, paperTexture } from './textures.js';

const MAT = new Map();
function mat(key, color, opts = {}) {
  const k = key + color + JSON.stringify(opts);
  if (MAT.has(k)) return MAT.get(k);
  const m = new THREE.MeshStandardMaterial({ color, roughness: opts.rough ?? 0.85, metalness: opts.metal ?? 0, map: opts.map || null, emissive: opts.em || '#000000', emissiveIntensity: opts.emi ?? 0, transparent: !!opts.transparent, opacity: opts.opacity ?? 1, side: opts.side || THREE.FrontSide });
  MAT.set(k, m);
  return m;
}
function box(w, h, d, m, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
function cyl(rt, rb, h, seg, m, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

export function buildTown(scene, layout) {
  const town = {
    group: new THREE.Group(), doors: [], lamps: [], fires: [], waters: [], smokes: [], lights: [], interactMeshes: [],
  };
  scene.add(town.group);

  const grassMat = new THREE.MeshStandardMaterial({ map: textures.grass(46), roughness: 1, color: '#93a68a' });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), grassMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  town.group.add(ground);
  // 마을 밖으로 갈수록 어두운 대지
  const outer = new THREE.Mesh(new THREE.RingGeometry(86, 210, 48), new THREE.MeshStandardMaterial({ color: '#5d7250', roughness: 1 }));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.02;
  town.group.add(outer);

  // ── 길 ────────────────────────────────────────────────────────────
  const cobble = textures.cobble([1, 1]);
  for (const rd of layout.roads) {
    const t = cobble.clone();
    t.needsUpdate = true;
    t.repeat.set(Math.max(1, rd.w / 4), Math.max(1, rd.d / 4));
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, color: '#b9b4a8' });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(rd.w, rd.d), m);
    mesh.rotation.x = -Math.PI / 2;
    // 긴 축에 맞춰 회전
    if (rd.d > rd.w) mesh.rotation.z = Math.PI / 2;
    mesh.position.set(rd.x, 0.012, rd.z);
    mesh.receiveShadow = true;
    town.group.add(mesh);
  }
  for (const pl of layout.plazas) {
    if (pl.water) continue;
    const t = cobble.clone(); t.repeat.set(pl.r / 2, pl.r / 2);
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, color: '#c8c2b4' });
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(pl.r, 48), m);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pl.x, 0.02, pl.z);
    mesh.receiveShadow = true;
    town.group.add(mesh);
  }

  // ── 건물 ──────────────────────────────────────────────────────────
  for (const b of layout.buildings) {
    if (b.type === 'mine') continue;
    buildBuilding(town, b);
  }
  buildMine(town, layout);

  // ── 야외 소품 · 나무 ───────────────────────────────────────────────
  buildTrees(town, layout);
  for (const p of layout.props) {
    if (p.building && p.building !== 'mine') continue;
    if (p.type === 'tree') continue;
    buildOutdoorProp(town, p);
  }

  // ── 밭 · 연못 · 원경 ───────────────────────────────────────────────
  buildFields(town, layout);
  buildPond(town, layout);
  buildHills(town);
  buildExtraDetail(town, layout);

  return town;
}

// ── 건물 한 채 ─────────────────────────────────────────────────────────────
function buildBuilding(town, b) {
  const g = new THREE.Group();
  g.position.set(b.x, 0, b.z);
  town.group.add(g);
  const wallColor = b.wall || '#d6c9b1';
  const roofColor = b.roof || '#7a3b34';
  const wallMat = new THREE.MeshStandardMaterial({ map: textures.plaster(), color: wallColor, roughness: 0.95, side: THREE.DoubleSide });
  const innerWall = new THREE.MeshStandardMaterial({ map: textures.plaster(), color: new THREE.Color(wallColor).offsetHSL(0, -0.05, -0.06), roughness: 0.95, side: THREE.DoubleSide });
  const trim = new THREE.MeshStandardMaterial({ map: textures.wood(), color: '#5a3d28', roughness: 0.9 });
  const w = b.w, d = b.d, h = b.h, t = 0.45;

  // 바닥
  const floorTex = b.type === 'warehouse' || b.type === 'barn' ? textures.plank([3, 3]) : b.type === 'underground' ? textures.stone([3, 3]) : textures.plank([3, 3]);
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.9, color: b.type === 'underground' ? '#8a8178' : '#c9b18e' });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w - 0.6, 0.12, d - 0.6), floorMat);
  floor.position.y = 0.06; floor.receiveShadow = true;
  g.add(floor);
  // 바닥 밑 돌 기초
  g.add(box(w + 0.2, 0.18, d + 0.2, mat('found', '#77726a', { rough: 1 }), 0, 0.09, 0));

  // 벽 — 남쪽(+z)은 출입문 폭만큼 비운다
  const wallH = h;
  const doorLocal = (b.door ? b.door.x - b.x : 0);
  const gapL = doorLocal - 1.4, gapR = doorLocal + 1.4;
  const frontZ = d / 2;
  g.add(box(w, wallH, t, wallMat, 0, wallH / 2, -d / 2));
  g.add(box(t, wallH, d, wallMat, -w / 2, wallH / 2, 0));
  g.add(box(t, wallH, d, wallMat, w / 2, wallH / 2, 0));
  if (b.sealed) g.add(box(w, wallH, t, wallMat, 0, wallH / 2, frontZ));
  else {
    const lw = gapL - (-w / 2), rw = w / 2 - gapR;
    if (lw > 0.05) g.add(box(lw, wallH, t, wallMat, -w / 2 + lw / 2, wallH / 2, frontZ));
    if (rw > 0.05) g.add(box(rw, wallH, t, wallMat, gapR + rw / 2, wallH / 2, frontZ));
    // 문 위 상인방
    g.add(box(2.8, wallH - 2.35, t, wallMat, doorLocal, 2.35 + (wallH - 2.35) / 2, frontZ));
  }
  // 내벽 마감(방 안에서도 벽으로 보이게)
  g.add(box(w - 0.02, wallH - 0.1, 0.06, innerWall, 0, wallH / 2, -d / 2 + t / 2 + 0.02));
  g.add(box(0.06, wallH - 0.1, d - 0.02, innerWall, -w / 2 + t / 2 + 0.02, wallH / 2, 0));
  g.add(box(0.06, wallH - 0.1, d - 0.02, innerWall, w / 2 - t / 2 - 0.02, wallH / 2, 0));

  // 목조 기둥 · 들보
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(box(0.28, wallH + 0.2, 0.28, trim, sx * (w / 2), (wallH + 0.2) / 2, sz * (d / 2)));
  }
  for (const sz of [-1, 1]) g.add(box(w + 0.3, 0.16, 0.18, trim, 0, wallH - 0.15, sz * (d / 2)));
  for (const sx of [-1, 1]) g.add(box(0.18, 0.16, d + 0.3, trim, sx * (w / 2), wallH - 0.15, 0));

  // 창문
  if (!b.sealed) {
    const winMat = new THREE.MeshStandardMaterial({ color: '#a9c8d8', emissive: '#ffb46a', emissiveIntensity: 0.0, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.7 });
    town.windows ||= [];
    const addWindow = (x, y, z, ry, ww = 1.3, wh = 1.2) => {
      const f = new THREE.Group();
      f.position.set(x, y, z); f.rotation.y = ry;
      const frame = box(ww + 0.18, wh + 0.18, 0.1, trim);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), winMat);
      glass.position.z = 0.06;
      const barV = box(0.05, wh, 0.06, trim); barV.position.z = 0.08;
      const barH = box(ww, 0.05, 0.06, trim); barH.position.z = 0.08;
      f.add(frame, glass, barV, barH);
      g.add(f);
      town.windows.push(glass);
    };
    addWindow(-w * 0.32, 2.5, frontZ + 0.02, 0);
    addWindow(w * 0.32, 2.5, frontZ + 0.02, 0);
    addWindow(-w / 2 - 0.02, 2.5, 0, Math.PI / 2, 1.5, 1.2);
    addWindow(w / 2 + 0.02, 2.5, 0, Math.PI / 2, 1.5, 1.2);
    if (b.type === 'house' || b.type === 'tavern') addWindow(0, 2.6, -d / 2 - 0.02, Math.PI);
  }

  // 문 — 두 짝 여닫이
  if (!b.sealed) {
    const frameMat = trim;
    g.add(box(0.18, 2.45, 0.32, frameMat, gapL - 0.05, 1.22, frontZ));
    g.add(box(0.18, 2.45, 0.32, frameMat, gapR + 0.05, 1.22, frontZ));
    g.add(box(2.9, 0.18, 0.32, frameMat, doorLocal, 2.42, frontZ));
    const doorMat = new THREE.MeshStandardMaterial({ map: textures.wood(), color: '#6a4a30', roughness: 0.85 });
    const iron = mat('iron', '#3d3a36', { metal: 0.7, rough: 0.5 });
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(doorLocal + side * 1.36, 1.18, frontZ);
      const leaf = box(1.36, 2.3, 0.08, doorMat, -side * 0.68, 0, 0);
      leaf.castShadow = true;
      const band1 = box(1.3, 0.1, 0.1, iron, -side * 0.68, 0.5, 0.02);
      const band2 = box(1.3, 0.1, 0.1, iron, -side * 0.68, -0.55, 0.02);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), mat('brass', '#c9a86a', { metal: 0.8, rough: 0.3 }));
      knob.position.set(-side * 1.16, -0.1, 0.08);
      const handle = box(0.12, 0.05, 0.05, mat('brass', '#c9a86a', { metal: 0.8, rough: 0.3 }), -side * 1.05, -0.1, 0.09);
      pivot.add(leaf, band1, band2, knob, handle);
      g.add(pivot);
      town.doors.push({ pivot, side, building: b.id, base: 0, open: side * 1.35, t: 0 });
    }
    // 문 앞 계단
    g.add(box(3.6, 0.16, 1.1, mat('step', '#8a8276', { rough: 0.95 }), doorLocal, 0.08, frontZ + 0.7));
    g.add(box(4.0, 0.1, 1.5, mat('step2', '#7b746a', { rough: 1 }), doorLocal, 0.04, frontZ + 1.0));
  }

  // 지붕
  if (b.roofType === 'gable') buildGableRoof(g, b, w, d, h, roofColor);
  else if (b.roofType === 'flat') {
    g.add(box(w + 0.9, 0.3, d + 0.9, mat('flatroof', '#4a4f55', { rough: 0.9 }), 0, h + 0.15, 0));
    // 난간
    for (const sz of [-1, 1]) g.add(box(w + 0.9, 0.5, 0.1, mat('rail', '#6a6a66'), 0, h + 0.5, sz * (d / 2 + 0.4)));
  }
  // 굴뚝
  {
    if (b.type === 'house' || b.type === 'tavern' || b.type === 'bakery' || b.type === 'smithy') {
      const ch = new THREE.Group();
      ch.position.set(w * 0.28, h + 0.6, -d * 0.15);
      ch.add(box(0.75, 2.2, 0.75, mat('chim', '#8a7f6d', { rough: 1 }), 0, 0.6, 0));
      ch.add(box(0.9, 0.16, 0.9, mat('chimcap', '#5c5346'), 0, 1.74, 0));
      g.add(ch);
      town.smokes.push({ x: b.x + w * 0.28, y: h + 2.3, z: b.z - d * 0.15, t: Math.random() * 4 });
    }
  }
  // 간판
  if (b.sign) {
    const signW = Math.min(4.2, Math.max(2.2, b.sign.length * 0.8));
    const signTex = textTexture(b.sign, { w: 512, h: 128, bg: '#2f2118', border: '#c9a86a' });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(signW, signW * 0.25), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7 }));
    const y = Math.min(h - 0.6, 4.6);
    board.position.set(doorLocal, y, d / 2 + 0.34);
    g.add(board);
    g.add(box(signW + 0.12, signW * 0.25 + 0.1, 0.08, trim, doorLocal, y, d / 2 + 0.29));
    // 매다는 사슬
    for (const s of [-1, 1]) g.add(box(0.03, 0.5, 0.03, mat('chain', '#3d3a36', { metal: 0.8 }), doorLocal + s * signW * 0.42, y + signW * 0.25 / 2 + 0.22, d / 2 + 0.3));
  }

  // 차양 (상점)
  if (b.shop && b.type !== 'underground') {
    const awningTex = textures.cloth(b.type === 'bakery' ? '#a4562f' : b.type === 'tavern' ? '#7a3030' : '#3f6b63', '#e8dfc8');
    const aw = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.9), new THREE.MeshStandardMaterial({ map: awningTex, side: THREE.DoubleSide, roughness: 0.9 }));
    aw.position.set(doorLocal, 3.45, d / 2 + 0.95);
    aw.rotation.x = -0.55;
    g.add(aw);
  }

  // 내부 천장
  if (!b.noRoof || b.dark) {
    g.add(box(w - 0.4, 0.12, d - 0.4, mat('ceil', b.dark ? '#2a241d' : '#6b5a44', { rough: 1 }), 0, h - 0.12, 0));
  }

  // 실내 조명 · 등
  const lightCount = b.type === 'tavern' || b.type === 'townhall' || b.type === 'underground' ? 3 : 2;
  // 방 전체를 받쳐 주는 은은한 실내광
  const fill = new THREE.PointLight('#ffe6c4', b.dark ? 4 : 6, Math.max(w, d) * 1.6, 1.0);
  fill.position.set(0, h * 0.55, 0);
  g.add(fill);
  for (let i = 0; i < lightCount; i++) {
    const lx = (i - (lightCount - 1) / 2) * (w * 0.45);
    const lampMesh = new THREE.Group();
    lampMesh.position.set(lx, h - 0.75, 0);
    const rod = box(0.04, 0.5, 0.04, mat('chain2', '#2f2a24', { metal: 0.6 }));
    rod.position.y = 0.3;
    const shade = cyl(0.26, 0.38, 0.28, 10, mat('shade', '#3a3229', { rough: 0.8 }), 0, 0.02, 0);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), new THREE.MeshBasicMaterial({ color: '#ffd9a0' }));
    bulb.position.y = -0.12;
    lampMesh.add(rod, shade, bulb);
    g.add(lampMesh);
    const pl = new THREE.PointLight('#ffd9ae', b.dark ? 7 : 9, Math.max(w, d) * 1.8, 1.0);
    pl.position.set(lx, h - 0.95, 0);
    pl.userData.interior = true;
    g.add(pl);
    town.lights.push(pl);
  }

  // 가구
  for (const p of b.props) buildProp(town, g, p, b);

  // 지하 방의 벽 등불 · 중앙 조명
  if (b.dark) {
    const runeColor = b.type === 'underground' ? '#8f6ad8' : '#ff8a3a';
    for (let i = 0; i < 4; i++) {
      const rz = -d / 2 + 2.5 + i * 2.2;
      const rune = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), new THREE.MeshBasicMaterial({ color: runeColor, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
      rune.position.set(w / 2 - 0.26, 2.4, rz); rune.rotation.y = -Math.PI / 2;
      g.add(rune);
      const rune2 = rune.clone(); rune2.position.x = -w / 2 + 0.26; rune2.rotation.y = Math.PI / 2;
      g.add(rune2);
    }
    // 중앙 샹들리에
    const chain = box(0.05, 1.0, 0.05, mat('chain3', '#2a241e', { metal: 0.6 }), 0, h - 0.6, 0);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 6, 14), mat('chand', '#3a3026', { metal: 0.5 }));
    ring.position.set(0, h - 1.15, 0); ring.rotation.x = Math.PI / 2;
    g.add(chain, ring);
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2;
      const fl = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), new THREE.MeshBasicMaterial({ color: '#ffd9a0' }));
      fl.position.set(Math.cos(a) * 0.55, h - 1.0, Math.sin(a) * 0.55);
      g.add(fl);
    }
    const chLight = new THREE.PointLight('#ffd09a', 7, 12, 1.1);
    chLight.position.set(0, h - 1.3, 0); g.add(chLight);
    for (const [lx, lz] of [[0, 3.5], [0, -4.5], [w * 0.3, 0], [-w * 0.3, 0]]) {
      const cl = new THREE.PointLight('#ffbf7a', 4.5, Math.max(w, d) * 0.9, 1.0);
      cl.position.set(lx, 3.0, lz);
      g.add(cl);
    }
    for (const sx of [-1, 1]) {
      const lantern = new THREE.Group();
      lantern.position.set(sx * (w / 2 - 0.5), 2.6, 0);
      const box1 = box(0.26, 0.4, 0.26, mat('bmframe', '#2a241e', { metal: 0.5 }), 0, 0, 0);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 0.2), new THREE.MeshBasicMaterial({ color: '#ffca86' }));
      lantern.add(box1, glass);
      g.add(lantern);
      const pl = new THREE.PointLight('#ffb86a', 3.2, 7, 1.2);
      pl.position.copy(lantern.position);
      g.add(pl);
    }
  }

  // 벽난로 연기(실내)
  if (b.type === 'tavern' || b.type === 'smithy') town.fires.push({ x: b.x, y: 1.2, z: b.z - 2, indoor: true });
}

// 박공지붕
function buildGableRoof(g, b, w, d, h, color) {
  const half = d / 2 + 0.85;
  const rise = d * 0.3 + 0.6;
  const slope = Math.hypot(half, rise);
  const angle = Math.atan2(rise, half);
  const tile = textures.roof(color, [Math.max(2, Math.round((w + 1.4) / 2.2)), Math.max(1, Math.round(slope / 2.4))]);
  const roofMat = new THREE.MeshStandardMaterial({ map: tile, roughness: 0.85, color: '#ffffff' });
  for (const side of [-1, 1]) {
    const panel = box(w + 1.5, 0.16, slope, roofMat, 0, h + rise / 2 - 0.02, side * half / 2);
    panel.rotation.x = side * angle;
    g.add(panel);
  }
  // 용마루
  g.add(box(w + 1.6, 0.22, 0.34, mat('ridge', '#3a2c24', { rough: 0.9 }), 0, h + rise + 0.02, 0));
  // 박공 삼각형
  const shape = new THREE.Shape();
  shape.moveTo(-d / 2, 0); shape.lineTo(d / 2, 0); shape.lineTo(0, rise); shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  for (const sx of [-1, 1]) {
    const tri = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: textures.plaster(), color: b.wall, roughness: 0.95, side: THREE.DoubleSide }));
    tri.rotation.y = Math.PI / 2;
    tri.position.set(sx * (w / 2 + 0.02), h, 0);
    tri.castShadow = true;
    g.add(tri);
    // 박공 목재 장식
    g.add(box(0.14, rise, 0.14, mat('barge', '#4a3324'), sx * (w / 2 + 0.08), h + rise / 2, 0));
  }
  // 처마 밑 그림자판
  for (const side of [-1, 1]) {
    g.add(box(w + 1.5, 0.18, 0.5, mat('eave', '#3a2c22', { rough: 1 }), 0, h + 0.02, side * (d / 2 + 0.62)));
  }
}

// ── 실내 가구 ───────────────────────────────────────────────────────────────
function buildProp(town, g, p, b) {
  const x = p.x - b.x, z = p.z - b.z, rot = p.rot || 0;
  const grp = new THREE.Group();
  grp.position.set(x, 0, z);
  grp.rotation.y = rot;

  const wood = new THREE.MeshStandardMaterial({ map: textures.wood(), color: '#8a5e38', roughness: 0.9 });
  const woodLight = new THREE.MeshStandardMaterial({ map: textures.plank(), color: '#c39a68', roughness: 0.9 });
  const darkWood = new THREE.MeshStandardMaterial({ map: textures.wood(), color: '#5a3d28', roughness: 0.9 });
  const stone = new THREE.MeshStandardMaterial({ map: textures.stone(), color: '#9a958a', roughness: 1 });
  const iron = mat('iron2', '#5f646c', { metal: 0.7, rough: 0.45 });
  const clothR = new THREE.MeshStandardMaterial({ color: '#8a3f3a', roughness: 1 });
  const clothB = new THREE.MeshStandardMaterial({ color: '#3f5a7a', roughness: 1 });

  switch (p.type) {
    case 'counter':
      grp.add(box(6.0, 0.14, 1.0, woodLight, 0, 0.94, 0));
      grp.add(box(5.9, 0.9, 0.88, wood, 0, 0.45, 0));
      grp.add(box(6.1, 0.06, 1.05, darkWood, 0, 0.99, 0));
      for (let i = -2; i <= 2; i++) grp.add(box(0.06, 0.8, 0.92, darkWood, i * 1.15, 0.45, 0));
      break;
    case 'shelf': {
      grp.add(box(3.0, 2.3, 0.12, darkWood, 0, 1.15, -0.2));
      for (let i = 0; i < 3; i++) {
        grp.add(box(2.9, 0.1, 0.5, wood, 0, 0.55 + i * 0.65, 0.02));
        for (let j = 0; j < 5; j++) {
          const c = ['#b05a4a', '#4a7a8a', '#8a7a3a', '#5a8a4a', '#8a5a8a'][(i + j) % 5];
          const s = 0.18 + ((i * 5 + j) % 3) * 0.06;
          grp.add(box(s, s * 1.5, 0.28, mat('goods' + c, c, { rough: 0.8 }), -1.1 + j * 0.55, 0.55 + i * 0.65 + 0.18, 0.05));
        }
      }
      break;
    }
    case 'table':
      grp.add(box(2.2, 0.1, 1.1, woodLight, 0, 0.78, 0));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) grp.add(box(0.1, 0.74, 0.1, darkWood, sx * 0.95, 0.37, sz * 0.45));
      if (Math.random() < 0.5) grp.add(cyl(0.12, 0.1, 0.2, 8, mat('mug', '#c9b48a', { rough: 0.5 }), 0.4, 0.92, 0));
      break;
    case 'chair':
      grp.add(box(0.55, 0.08, 0.55, wood, 0, 0.45, 0));
      grp.add(box(0.55, 0.7, 0.08, wood, 0, 0.8, -0.24));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) grp.add(box(0.07, 0.45, 0.07, darkWood, sx * 0.22, 0.22, sz * 0.22));
      break;
    case 'bed':
      grp.add(box(1.4, 0.35, 2.2, wood, 0, 0.2, 0));
      grp.add(box(1.3, 0.22, 2.0, mat('mattress', '#ded4bd', { rough: 1 }), 0, 0.48, 0));
      grp.add(box(1.32, 0.14, 1.2, clothB, 0, 0.58, 0.35));
      grp.add(box(1.0, 0.16, 0.4, mat('pillow', '#efe9dc', { rough: 1 }), 0, 0.6, -0.8));
      grp.add(box(1.44, 0.55, 0.09, wood, 0, 0.55, -1.1));
      break;
    case 'forge': {
      grp.add(box(3.0, 0.9, 2.0, stone, 0, 0.45, 0));
      grp.add(box(2.2, 0.8, 1.2, stone, 0, 1.25, 0));
      grp.add(box(2.4, 0.2, 1.4, mat('coals', '#2a2420'), 0, 1.62, 0));
      const fire = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.2, 0.8), new THREE.MeshBasicMaterial({ color: '#ff7a2a' }));
      fire.position.y = 1.7;
      grp.add(fire);
      const fl = new THREE.PointLight('#ff8a3c', 6, 7, 2); fl.position.set(0, 1.9, 0); grp.add(fl);
      town.fires.push({ x: p.x, y: 1.6, z: p.z, indoor: true });
      // 굴뚝
      grp.add(box(0.8, 1.2, 0.8, stone, 0, 2.6, -1.4));
      grp.add(cyl(0.28, 0.32, 0.9, 8, iron, 1.5, 1.2, 0.7));
      break;
    }
    case 'anvil': {
      grp.add(box(0.6, 0.55, 0.6, wood, 0, 0.28, 0));
      grp.add(box(0.9, 0.25, 0.4, iron, 0, 0.68, 0));
      grp.add(box(0.5, 0.22, 0.4, iron, 0, 0.9, 0));
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.4, 6), iron);
      horn.rotation.z = Math.PI / 2; horn.position.set(0.62, 0.9, 0);
      grp.add(horn);
      break;
    }
    case 'oven': {
      grp.add(box(2.0, 1.8, 1.6, stone, 0, 0.9, 0));
      grp.add(box(1.5, 0.9, 0.1, mat('ovenmouth', '#241d18'), 0, 0.9, 0.82));
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.6), new THREE.MeshBasicMaterial({ color: '#ff8a3a' }));
      glow.position.set(0, 0.85, 0.78); grp.add(glow);
      grp.add(box(2.2, 0.2, 1.8, stone, 0, 1.9, 0));
      grp.add(cyl(0.2, 0.22, 1.0, 8, stone, 0.6, 2.4, -0.4));
      const l = new THREE.PointLight('#ff9a4a', 4, 6, 2); l.position.set(0, 1.0, 1.1); grp.add(l);
      break;
    }
    case 'mill': {
      grp.add(cyl(0.7, 0.8, 0.5, 12, stone, 0, 0.25, 0));
      grp.add(cyl(0.55, 0.6, 0.5, 12, stone, 0, 0.72, 0));
      grp.add(cyl(0.12, 0.12, 0.6, 6, darkWood, 0, 1.15, 0));
      grp.add(box(1.4, 0.08, 0.08, darkWood, 0.5, 1.3, 0));
      break;
    }
    case 'workbench': {
      grp.add(box(3.0, 0.12, 1.2, woodLight, 0, 0.9, 0));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) grp.add(box(0.1, 0.86, 0.1, darkWood, sx * 1.35, 0.45, sz * 0.5));
      grp.add(box(1.0, 0.12, 0.5, darkWood, 0.6, 1.0, 0));
      grp.add(box(0.3, 0.3, 0.2, iron, -0.8, 1.05, 0));
      grp.add(box(0.06, 0.5, 0.06, wood, 0.2, 1.2, -0.2));
      break;
    }
    case 'loom': {
      grp.add(box(1.8, 0.1, 1.0, wood, 0, 0.9, 0));
      grp.add(box(0.12, 1.6, 0.12, darkWood, -0.8, 0.8, -0.4));
      grp.add(box(0.12, 1.6, 0.12, darkWood, 0.8, 0.8, -0.4));
      grp.add(box(1.7, 0.12, 0.1, darkWood, 0, 1.55, -0.4));
      for (let i = 0; i < 8; i++) grp.add(box(0.02, 0.9, 0.02, mat('thread', '#e8e0cc'), -0.7 + i * 0.2, 1.1, -0.1));
      break;
    }
    case 'alembic': {
      grp.add(box(1.4, 0.9, 1.4, stone, 0, 0.45, 0));
      grp.add(cyl(0.4, 0.45, 0.2, 10, iron, 0, 1.0, 0));
      const flask = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), new THREE.MeshStandardMaterial({ color: '#7ad0c0', transparent: true, opacity: 0.65, roughness: 0.1, metalness: 0.2 }));
      flask.position.set(0, 1.35, 0); grp.add(flask);
      grp.add(cyl(0.06, 0.06, 0.5, 6, mat('glass', '#9ad8cc', { transparent: true, opacity: 0.6 }), 0.38, 1.25, 0));
      const l = new THREE.PointLight('#6ad8c0', 2.5, 4, 2); l.position.set(0, 1.4, 0); grp.add(l);
      break;
    }
    case 'cauldron': {
      grp.add(cyl(0.75, 0.55, 0.8, 14, mat('cauldron', '#2f2f33', { metal: 0.6, rough: 0.6 }), 0, 0.5, 0));
      grp.add(cyl(0.72, 0.72, 0.05, 14, mat('soup', '#8a5a2a'), 0, 0.88, 0));
      grp.add(box(1.4, 0.12, 0.12, iron, 0, 0.15, 0));
      for (let i = 0; i < 3; i++) {
        const leg = box(0.1, 0.4, 0.1, iron, Math.cos(i * 2.1) * 0.6, 0.2, Math.sin(i * 2.1) * 0.6);
        grp.add(leg);
      }
      town.fires.push({ x: p.x, y: 0.7, z: p.z, indoor: true });
      break;
    }
    case 'barrel': {
      grp.add(cyl(0.48, 0.42, 1.05, 12, wood, 0, 0.53, 0));
      grp.add(cyl(0.5, 0.5, 0.07, 12, iron, 0, 0.25, 0));
      grp.add(cyl(0.5, 0.5, 0.07, 12, iron, 0, 0.82, 0));
      break;
    }
    case 'crate': {
      grp.add(box(1.2, 1.0, 1.2, woodLight, 0, 0.5, 0));
      grp.add(box(1.24, 0.08, 0.1, darkWood, 0, 0.9, 0.56));
      grp.add(box(1.24, 0.08, 0.1, darkWood, 0, 0.1, 0.56));
      grp.add(box(0.1, 0.08, 1.24, darkWood, 0, 0.9, 0));
      break;
    }
    case 'chest': {
      grp.add(box(1.5, 0.7, 0.85, wood, 0, 0.35, 0));
      grp.add(box(1.52, 0.22, 0.87, darkWood, 0, 0.8, 0));
      grp.add(box(0.18, 0.18, 0.1, mat('brass2', '#c9a86a', { metal: 0.8, rough: 0.3 }), 0, 0.55, 0.45));
      for (const sx of [-1, 1]) grp.add(box(0.08, 0.72, 0.9, iron, sx * 0.55, 0.36, 0));
      break;
    }
    case 'noticeboard': {
      grp.add(box(2.6, 2.1, 0.12, darkWood, 0, 1.05, 0));
      grp.add(box(2.9, 0.14, 0.2, wood, 0, 2.15, 0));
      const pTex = paperTexture('아르벨 소식', ['· 대장간에서 일손을 찾습니다', '· 오늘 밤 여관에 불이 켜집니다', '· 우물가에서 누군가를 보면 조심하세요']);
      const paper = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.8), new THREE.MeshStandardMaterial({ map: pTex, roughness: 0.95 }));
      paper.position.set(0, 1.1, 0.08);
      grp.add(paper);
      grp.add(box(0.5, 0.5, 0.02, mat('note', '#efe4c8'), -0.9, 1.7, 0.1));
      break;
    }
    case 'desk': {
      grp.add(box(3.0, 0.12, 1.4, woodLight, 0, 0.9, 0));
      grp.add(box(2.9, 0.8, 1.3, wood, 0, 0.45, 0));
      grp.add(box(1.2, 0.06, 0.5, mat('paper2', '#e8dfc4'), 0.4, 0.99, 0.1));
      grp.add(cyl(0.03, 0.03, 0.25, 5, mat('ink', '#2a2a2a'), 0.9, 1.08, 0.3));
      break;
    }
    case 'bench':
      grp.add(box(2.0, 0.1, 0.6, wood, 0, 0.48, 0));
      grp.add(box(2.0, 0.5, 0.08, wood, 0, 0.75, -0.26));
      for (const sx of [-1, 1]) grp.add(box(0.1, 0.48, 0.5, darkWood, sx * 0.85, 0.24, 0));
      break;
    case 'hearth': {
      grp.add(box(2.4, 1.2, 0.8, stone, 0, 0.6, 0));
      grp.add(box(1.6, 0.8, 0.1, mat('hearthmouth', '#211a15'), 0, 0.5, 0.42));
      const fire = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.5), new THREE.MeshBasicMaterial({ color: '#ff9a3a' }));
      fire.position.set(0, 0.45, 0.4); grp.add(fire);
      const l = new THREE.PointLight('#ff9a4a', 5, 6, 2); l.position.set(0, 0.6, 0.8); grp.add(l);
      town.fires.push({ x: p.x, y: 0.8, z: p.z + 0.3, indoor: true });
      break;
    }
    case 'weaponrack': {
      grp.add(box(1.6, 1.6, 0.5, darkWood, 0, 0.8, 0));
      for (let i = 0; i < 3; i++) {
        grp.add(box(0.05, 1.2, 0.05, mat('blade', '#c8ced6', { metal: 0.9, rough: 0.2 }), -0.5 + i * 0.5, 0.9, 0.3));
        grp.add(box(0.18, 0.05, 0.08, mat('guard', '#b08a4a', { metal: 0.8 }), -0.5 + i * 0.5, 0.45, 0.3));
      }
      break;
    }
    case 'grain': {
      grp.add(cyl(0.5, 0.6, 0.9, 10, mat('sackmat', '#b9a074', { rough: 1 }), 0, 0.45, 0));
      grp.add(cyl(0.2, 0.35, 0.2, 8, mat('sacktop', '#a8905f'), 0, 0.95, 0));
      break;
    }
    case 'hay': {
      grp.add(box(1.6, 0.9, 1.0, mat('haymat', '#c8a44e', { rough: 1 }), 0, 0.45, 0));
      for (let i = 0; i < 8; i++) grp.add(box(0.9, 0.03, 0.03, mat('hay2', '#d8b868'), (Math.random() - 0.5) * 1.2, 0.9, (Math.random() - 0.5) * 0.8));
      break;
    }
    case 'sack':
      grp.add(cyl(0.34, 0.42, 0.8, 9, mat('sackmat2', '#c0a878', { rough: 1 }), 0, 0.4, 0));
      break;
    case 'cart': {
      grp.add(box(2.6, 0.16, 1.4, wood, 0, 0.72, 0));
      for (const sz of [-1, 1]) grp.add(box(2.6, 0.5, 0.1, wood, 0, 0.98, sz * 0.65));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const wheel = cyl(0.36, 0.36, 0.12, 12, darkWood, sx * 1.0, 0.38, sz * 0.72);
        wheel.rotation.x = Math.PI / 2;
        grp.add(wheel);
      }
      grp.add(box(0.1, 0.1, 1.6, darkWood, 1.3, 0.85, 0));
      break;
    }
    case 'well': {
      grp.add(cyl(1.2, 1.25, 0.9, 16, stone, 0, 0.45, 0));
      grp.add(cyl(1.05, 1.05, 0.3, 16, mat('wellwater', '#2a4a58', { rough: 0.2 }), 0, 0.82, 0));
      for (const sx of [-1, 1]) grp.add(box(0.14, 2.2, 0.14, darkWood, sx * 0.95, 1.4, 0));
      grp.add(box(2.2, 0.12, 0.12, darkWood, 0, 2.4, 0));
      const roof = box(2.6, 0.12, 1.4, mat('wellroof', '#5a4a3a'), 0, 2.55, 0);
      roof.rotation.x = 0.18; grp.add(roof);
      grp.add(cyl(0.03, 0.03, 0.9, 4, mat('rope', '#b9a074'), 0.0, 1.9, 0));
      grp.add(cyl(0.18, 0.2, 0.24, 8, wood, 0, 1.4, 0));
      break;
    }
    case 'statue': {
      grp.add(cyl(1.5, 1.7, 0.5, 20, stone, 0, 0.25, 0));
      grp.add(cyl(0.9, 1.1, 0.4, 16, stone, 0, 0.7, 0));
      grp.add(cyl(0.35, 0.45, 1.6, 10, mat('statue', '#8d8a7e', { rough: 0.9 }), 0, 1.7, 0));
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), mat('statue2', '#9a978a'));
      head.position.y = 2.65; grp.add(head);
      grp.add(box(0.7, 0.16, 0.16, mat('statue3', '#9a978a'), 0.25, 2.2, 0));
      break;
    }
    case 'altar': {
      grp.add(box(2.6, 0.25, 1.2, stone, 0, 1.0, 0));
      grp.add(box(2.0, 0.75, 0.9, stone, 0, 0.45, 0));
      const rune = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.4), new THREE.MeshBasicMaterial({ color: '#7fd0ff', transparent: true, opacity: 0.8 }));
      rune.position.set(0, 1.15, 0); rune.rotation.x = -Math.PI / 2;
      grp.add(rune);
      const l = new THREE.PointLight('#7fd0ff', 3, 6, 2); l.position.set(0, 1.4, 0); grp.add(l);
      break;
    }
    case 'ladder': {
      for (const sx of [-1, 1]) grp.add(box(0.08, 2.4, 0.08, darkWood, sx * 0.4, 1.2, 0));
      for (let i = 0; i < 7; i++) grp.add(box(0.86, 0.06, 0.06, wood, 0, 0.3 + i * 0.32, 0));
      break;
    }
    case 'campfire': {
      for (let i = 0; i < 5; i++) {
        const log = cyl(0.07, 0.08, 0.7, 5, mat('log', '#4a3524'));
        log.rotation.z = Math.PI / 2; log.rotation.y = i * 1.2;
        log.position.y = 0.12; grp.add(log);
      }
      const fire = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.6, 6), new THREE.MeshBasicMaterial({ color: '#ff9a3a' }));
      fire.position.y = 0.4; grp.add(fire);
      const l = new THREE.PointLight('#ff8a3a', 4, 9, 2); l.position.set(0, 0.8, 0); grp.add(l);
      town.fires.push({ x: p.x, y: 0.7, z: p.z });
      break;
    }
    case 'rug': {
      const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.0), new THREE.MeshStandardMaterial({ color: '#6a3a3a', roughness: 1 }));
      rug.rotation.x = -Math.PI / 2; rug.position.y = 0.13; grp.add(rug);
      const border = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 4), new THREE.MeshStandardMaterial({ color: '#c9a86a', roughness: 1, side: THREE.DoubleSide }));
      border.rotation.x = -Math.PI / 2; border.position.y = 0.14; border.rotation.z = Math.PI / 4; grp.add(border);
      break;
    }
    case 'plant': {
      grp.add(cyl(0.22, 0.16, 0.3, 8, mat('pot', '#8a5a3a', { rough: 0.9 }), 0, 0.15, 0));
      for (let i = 0; i < 5; i++) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5), mat('leaf', '#4f7a3f', { rough: 1 }));
        leaf.position.set((Math.random() - 0.5) * 0.25, 0.45 + Math.random() * 0.3, (Math.random() - 0.5) * 0.25);
        leaf.scale.set(1, 1.4, 0.6);
        grp.add(leaf);
      }
      break;
    }
    case 'signpost': {
      grp.add(box(0.14, 2.4, 0.14, darkWood, 0, 1.2, 0));
      grp.add(box(1.2, 0.3, 0.08, wood, 0.4, 2.1, 0));
      grp.add(box(1.0, 0.3, 0.08, wood, -0.3, 1.7, 0));
      break;
    }
    case 'bookshelf': {
      grp.add(box(2.4, 2.2, 0.5, darkWood, 0, 1.1, 0));
      for (let i = 0; i < 4; i++) {
        grp.add(box(2.2, 0.08, 0.44, wood, 0, 0.35 + i * 0.5, 0.04));
        for (let j = 0; j < 8; j++) {
          const c = ['#7a3a3a', '#3a5a7a', '#4a6a3a', '#8a7a3a', '#5a3a7a'][(i + j) % 5];
          grp.add(box(0.16, 0.38, 0.3, mat('book' + c, c), -0.95 + j * 0.27, 0.58 + i * 0.5, 0.06));
        }
      }
      break;
    }
    case 'fishrack': {
      for (const sx of [-1, 1]) grp.add(box(0.1, 1.9, 0.1, darkWood, sx * 1.0, 0.95, 0));
      grp.add(box(2.1, 0.08, 0.08, darkWood, 0, 1.85, 0));
      for (let i = 0; i < 3; i++) {
        const f = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 5), mat('fish', '#9ab8c8', { rough: 0.4 }));
        f.scale.set(2.2, 0.7, 0.4);
        f.position.set(-0.6 + i * 0.6, 1.3, 0); grp.add(f);
      }
      break;
    }
    case 'boat': {
      const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.5, 3.2, 8, 1, false, 0, Math.PI), wood);
      hull.rotation.z = Math.PI / 2; hull.rotation.y = Math.PI / 2;
      hull.scale.set(1, 1, 0.6);
      hull.position.y = 0.4; grp.add(hull);
      grp.add(box(3.0, 0.08, 1.0, woodLight, 0, 0.55, 0));
      break;
    }
    case 'orevein': {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 0), mat('ore', '#5f5a52', { rough: 1 }));
      rock.scale.set(1.3, 0.9, 1.0); rock.position.y = 0.6; grp.add(rock);
      for (let i = 0; i < 5; i++) {
        const cr = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.35, 5), new THREE.MeshStandardMaterial({ color: '#b08a4a', metalness: 0.5, roughness: 0.4, emissive: '#3a2a10', emissiveIntensity: 0.5 }));
        cr.position.set((Math.random() - 0.5) * 1.4, 0.8 + Math.random() * 0.4, (Math.random() - 0.5) * 1.0);
        cr.rotation.z = (Math.random() - 0.5) * 1.2;
        grp.add(cr);
      }
      break;
    }
    default: break;
  }
  g.add(grp);
}

// ── 광산 ────────────────────────────────────────────────────────────────────
function buildMine(town, layout) {
  const g = new THREE.Group();
  town.group.add(g);
  const rockMat = new THREE.MeshStandardMaterial({ map: textures.stone([4, 4]), color: '#6a6660', roughness: 1 });
  const darkRock = new THREE.MeshStandardMaterial({ map: textures.stone([3, 3]), color: '#4a4742', roughness: 1 });
  for (const c of layout.colliders.filter((c) => c.tag === 'rock')) {
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const m = new THREE.Mesh(geo, Math.random() < 0.5 ? rockMat : darkRock);
    m.scale.set(c.w * 0.6, c.h * 0.55, c.d * 0.6);
    m.position.set(c.x, c.h * 0.45, c.z);
    m.rotation.set(Math.random() * 0.2, Math.random() * 3, Math.random() * 0.2);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  }
  // 입구 목조 지지대
  const wood = new THREE.MeshStandardMaterial({ map: textures.wood(), color: '#6a4a30' });
  for (const sx of [-1, 1]) {
    g.add(box(0.35, 5.0, 0.35, wood, 52 + sx * 2.6, 2.5, -28.6));
    g.add(box(0.25, 0.25, 4.0, wood, 52 + sx * 2.6, 4.6, -30.4));
  }
  g.add(box(6.0, 0.4, 0.4, wood, 52, 4.9, -28.6));
  // 통로 바닥
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 22), new THREE.MeshStandardMaterial({ map: textures.dirt([2, 8]), color: '#8a7a64', roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(52, 0.03, -39.5); floor.receiveShadow = true; g.add(floor);
  const roomFloor = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 7.8), new THREE.MeshStandardMaterial({ map: textures.stone([3, 3]), color: '#5f5a52', roughness: 1 }));
  roomFloor.rotation.x = -Math.PI / 2; roomFloor.position.set(60, 0.03, -54); g.add(roomFloor);
  // 통로 등불
  for (const z of [-33, -39, -45]) {
    const l = new THREE.PointLight('#ffb45a', 4.2, 11, 2);
    l.position.set(52, 2.6, z); g.add(l);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), new THREE.MeshBasicMaterial({ color: '#ffcf8a' }));
    lamp.position.set(53.2, 2.6, z); g.add(lamp);
  }
  const roomLight = new THREE.PointLight('#7fd0ff', 5, 12, 2);
  roomLight.position.set(60, 2.6, -54); g.add(roomLight);
  // 비밀방의 유물
  const relic = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 0), new THREE.MeshStandardMaterial({ color: '#d8b05a', metalness: 0.6, roughness: 0.3, emissive: '#4a3410', emissiveIntensity: 0.6 }));
  relic.position.set(60.2, 1.5, -54.4);
  relic.userData.spin = true;
  g.add(relic);
  town.relic = relic;
  // 광차 · 공구
  g.add(box(2.0, 0.8, 1.0, darkRock, 55.5, 0.5, -35));
}

// ── 야외 소품 ───────────────────────────────────────────────────────────────
function buildOutdoorProp(town, p) {
  const g = new THREE.Group();
  g.position.set(p.x, 0, p.z);
  g.rotation.y = p.rot || 0;
  const wood = new THREE.MeshStandardMaterial({ map: textures.wood(), color: '#7a5233', roughness: 0.9 });
  const stoneM = new THREE.MeshStandardMaterial({ map: textures.stone(), color: '#8a857a', roughness: 1 });
  switch (p.type) {
    case 'signpost':
      if (p.kind === 'lamp') {
        g.add(cyl(0.08, 0.12, 4.2, 8, mat('lamppost', '#2f2f33', { metal: 0.6, rough: 0.6 }), 0, 2.1, 0));
        g.add(box(0.7, 0.12, 0.12, mat('lamparm', '#2f2f33', { metal: 0.6 }), 0.35, 4.1, 0));
        const lantern = new THREE.Group();
        lantern.position.set(0.68, 3.85, 0);
        lantern.add(box(0.34, 0.5, 0.34, mat('lanternframe', '#3a3a3e', { metal: 0.7 }), 0, 0, 0));
        const glass = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.4, 0.28), new THREE.MeshBasicMaterial({ color: '#ffd9a0' }));
        lantern.add(glass);
        g.add(lantern);
        const pl = new THREE.PointLight('#ffc078', 0, 16, 2);
        pl.position.set(0.68, 3.8, 0);
        g.add(pl);
        town.lamps.push(pl);
        g.userData.lampGlass = glass;
      } else {
        g.add(box(0.14, 2.2, 0.14, wood, 0, 1.1, 0));
        const board = box(1.3, 0.32, 0.08, wood, 0.45, 1.9, 0);
        g.add(board);
        const board2 = box(1.1, 0.3, 0.08, wood, -0.35, 1.5, 0);
        g.add(board2);
      }
      break;
    case 'bench':
      g.add(box(2.0, 0.1, 0.6, wood, 0, 0.48, 0));
      g.add(box(2.0, 0.5, 0.08, wood, 0, 0.75, -0.26));
      for (const sx of [-1, 1]) g.add(box(0.1, 0.48, 0.5, mat('benchleg', '#4a3a2a'), sx * 0.85, 0.24, 0));
      break;
    case 'cart':
      g.add(box(2.6, 0.16, 1.4, new THREE.MeshStandardMaterial({ map: textures.plank(), color: '#b98a56', roughness: 0.9 }), 0, 0.72, 0));
      for (const sz of [-1, 1]) g.add(box(2.6, 0.5, 0.1, new THREE.MeshStandardMaterial({ map: textures.plank(), color: '#b98a56', roughness: 0.9 }), 0, 0.98, sz * 0.65));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const wheel = cyl(0.36, 0.36, 0.12, 12, mat('wheel', '#4a3524'), sx * 1.0, 0.38, sz * 0.72);
        wheel.rotation.x = Math.PI / 2; g.add(wheel);
      }
      g.add(box(0.1, 0.1, 1.6, mat('cartarm', '#4a3524'), 1.3, 0.85, 0));
      break;
    case 'well':
      g.add(cyl(1.2, 1.3, 0.95, 16, stoneM, 0, 0.48, 0));
      g.add(cyl(1.05, 1.05, 0.25, 16, mat('wellwater2', '#22404a', { rough: 0.15 }), 0, 0.85, 0));
      for (const sx of [-1, 1]) g.add(box(0.14, 2.3, 0.14, mat('wellpost', '#4a3524'), sx * 1.0, 1.5, 0));
      g.add(box(2.3, 0.12, 0.12, mat('wellbeam', '#4a3524'), 0, 2.55, 0));
      g.add(box(2.7, 0.1, 1.6, mat('wellroof2', '#4a3a2a'), 0, 2.75, 0));
      g.add(cyl(0.03, 0.03, 1.0, 4, mat('rope2', '#b9a074'), 0, 1.9, 0));
      g.add(cyl(0.2, 0.22, 0.26, 8, wood, 0, 1.35, 0));
      break;
    case 'statue':
      // 광장 분수
      g.add(cyl(3.6, 3.8, 0.45, 24, stoneM, 0, 0.22, 0));
      g.add(cyl(3.4, 3.4, 0.25, 24, mat('fountainrim', '#9a958a'), 0, 0.55, 0));
      const water = new THREE.Mesh(new THREE.CircleGeometry(3.15, 32), new THREE.MeshStandardMaterial({ map: textures.water(), color: '#7fb4c4', transparent: true, opacity: 0.85, roughness: 0.15, metalness: 0.1 }));
      water.rotation.x = -Math.PI / 2; water.position.y = 0.62; g.add(water);
      town.waters.push(water);
      g.add(cyl(0.55, 0.8, 1.2, 10, stoneM, 0, 1.2, 0));
      g.add(cyl(0.85, 0.55, 0.25, 12, stoneM, 0, 0.95, 0));
      g.add(cyl(0.3, 0.42, 1.5, 10, mat('fountainfig', '#8d8a7e'), 0, 2.2, 0));
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), mat('fountainhead', '#9a978a'));
      head.position.y = 3.1; g.add(head);
      // 물줄기
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.04, 0.9, 5), new THREE.MeshStandardMaterial({ color: '#bfe0ea', transparent: true, opacity: 0.5 }));
        jet.position.set(Math.cos(a) * 0.8, 1.6, Math.sin(a) * 0.8);
        jet.rotation.z = 0.55; jet.rotation.y = -a;
        g.add(jet);
      }
      break;
    case 'altar':
      g.add(box(2.6, 0.25, 1.2, stoneM, 0, 1.0, 0));
      g.add(box(2.0, 0.75, 0.9, stoneM, 0, 0.45, 0));
      const rune = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.4), new THREE.MeshBasicMaterial({ color: '#7fd0ff', transparent: true, opacity: 0.8 }));
      rune.position.set(0, 1.15, 0); rune.rotation.x = -Math.PI / 2; g.add(rune);
      const l = new THREE.PointLight('#7fd0ff', 2.4, 7, 2); l.position.set(0, 1.5, 0); g.add(l);
      break;
    case 'campfire':
      for (let i = 0; i < 5; i++) {
        const log = cyl(0.07, 0.08, 0.7, 5, mat('log2', '#4a3524'));
        log.rotation.z = Math.PI / 2; log.rotation.y = i * 1.2; log.position.y = 0.12; g.add(log);
      }
      const fire = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.6, 6), new THREE.MeshBasicMaterial({ color: '#ff9a3a' }));
      fire.position.y = 0.4; g.add(fire);
      const fl = new THREE.PointLight('#ff8a3a', 3, 9, 2); fl.position.set(0, 0.8, 0); g.add(fl);
      town.fires.push({ x: p.x, y: 0.6, z: p.z });
      break;
    case 'boat': {
      const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.55, 3.4, 8, 1, false, 0, Math.PI), wood);
      hull.rotation.z = Math.PI / 2; hull.rotation.y = Math.PI / 2; hull.scale.set(1, 1, 0.55);
      hull.position.y = 0.4; g.add(hull);
      g.add(box(3.2, 0.08, 1.0, wood, 0, 0.55, 0));
      break;
    }
    case 'fishrack':
      for (const sx of [-1, 1]) g.add(box(0.1, 1.9, 0.1, wood, sx * 1.0, 0.95, 0));
      g.add(box(2.1, 0.08, 0.08, wood, 0, 1.85, 0));
      break;
    case 'rock': {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.9, 0), stoneM);
      r.scale.set(1.2, 0.8, 1.0); r.position.y = 0.5; g.add(r);
      break;
    }
    default: break;
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  town.group.add(g);
}

// ── 나무 숲 (인스턴싱) ──────────────────────────────────────────────────────
function buildTrees(town, layout) {
  const trees = layout.props.filter((p) => p.type === 'tree');
  const oaks = trees.filter((t) => t.kind === 'oak' && !t.small);
  const pines = trees.filter((t) => t.kind === 'pine');
  const bushes = trees.filter((t) => t.small && t.kind === 'bush');
  const rocks = trees.filter((t) => t.small && t.kind === 'rock');

  const dummy = new THREE.Object3D();
  const trunkMat = new THREE.MeshStandardMaterial({ map: textures.wood(), color: '#6a4e34', roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ map: textures.leaves(), color: '#7f9a6a', roughness: 1 });
  const pineMat = new THREE.MeshStandardMaterial({ map: textures.leaves(), color: '#4a6b52', roughness: 1 });

  if (oaks.length) {
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.24, 2.6, 7), trunkMat, oaks.length);
    trunk.castShadow = true; trunk.receiveShadow = true;
    oaks.forEach((t, i) => {
      dummy.position.set(t.x, 1.3 * t.s, t.z);
      dummy.scale.setScalar(t.s);
      dummy.rotation.set(0, Math.random() * 6, 0);
      dummy.updateMatrix();
      trunk.setMatrixAt(i, dummy.matrix);
    });
    town.group.add(trunk);
    const clumps = [];
    for (const t of oaks) {
      const n = 3;
      for (let k = 0; k < n; k++) {
        clumps.push({
          x: t.x + (Math.random() - 0.5) * 1.4 * t.s,
          y: (2.6 + Math.random() * 1.3) * t.s,
          z: t.z + (Math.random() - 0.5) * 1.4 * t.s,
          s: (1.0 + Math.random() * 0.7) * t.s,
          c: [0.85 + Math.random() * 0.2, 1.0, 0.85][0],
        });
      }
    }
    const leaf = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), leafMat, clumps.length);
    leaf.castShadow = true;
    const col = new THREE.Color();
    clumps.forEach((c, i) => {
      dummy.position.set(c.x, c.y, c.z);
      dummy.scale.set(c.s, c.s * 0.9, c.s);
      dummy.rotation.set(Math.random(), Math.random() * 6, Math.random());
      dummy.updateMatrix();
      leaf.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.24 + Math.random() * 0.06, 0.3 + Math.random() * 0.2, 0.38 + Math.random() * 0.14);
      leaf.setColorAt(i, col);
    });
    town.group.add(leaf);
  }
  if (pines.length) {
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.2, 2.2, 6), trunkMat, pines.length);
    trunk.castShadow = true;
    pines.forEach((t, i) => {
      dummy.position.set(t.x, 1.1 * t.s, t.z); dummy.scale.setScalar(t.s); dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
      trunk.setMatrixAt(i, dummy.matrix);
    });
    town.group.add(trunk);
    const layers = 3;
    const cone = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1.5, 8), pineMat, pines.length * layers);
    cone.castShadow = true;
    let idx = 0;
    const col = new THREE.Color();
    for (const t of pines) {
      for (let k = 0; k < layers; k++) {
        const s = (1.0 - k * 0.22) * t.s;
        dummy.position.set(t.x, (2.0 + k * 1.1) * t.s, t.z);
        dummy.scale.set(s * 1.5, s * 1.4, s * 1.5);
        dummy.rotation.set(0, Math.random() * 6, 0);
        dummy.updateMatrix();
        cone.setMatrixAt(idx, dummy.matrix);
        col.setHSL(0.32, 0.25 + Math.random() * 0.1, 0.22 + Math.random() * 0.08);
        cone.setColorAt(idx, col);
        idx++;
      }
    }
    town.group.add(cone);
  }
  if (bushes.length) {
    const b = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), leafMat, bushes.length);
    b.castShadow = true;
    const col = new THREE.Color();
    bushes.forEach((t, i) => {
      dummy.position.set(t.x, 0.4 * t.s, t.z);
      dummy.scale.set(0.9 * t.s, 0.65 * t.s, 0.9 * t.s);
      dummy.rotation.set(0, Math.random() * 6, 0);
      dummy.updateMatrix();
      b.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.26 + Math.random() * 0.05, 0.3, 0.28 + Math.random() * 0.1);
      b.setColorAt(i, col);
    });
    town.group.add(b);
  }
  if (rocks.length) {
    const r = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.8, 0), new THREE.MeshStandardMaterial({ map: textures.stone(), color: '#8a857a', roughness: 1 }), rocks.length);
    r.castShadow = true; r.receiveShadow = true;
    rocks.forEach((t, i) => {
      dummy.position.set(t.x, 0.35 * t.s, t.z);
      dummy.scale.set(t.s, t.s * 0.7, t.s);
      dummy.rotation.set(Math.random(), Math.random() * 6, Math.random());
      dummy.updateMatrix();
      r.setMatrixAt(i, dummy.matrix);
    });
    town.group.add(r);
  }
}

// ── 밭 ──────────────────────────────────────────────────────────────────────
function buildFields(town, layout) {
  const soil = new THREE.MeshStandardMaterial({ color: '#5a4430', roughness: 1 });
  const crop = new THREE.MeshStandardMaterial({ color: '#c9a44e', roughness: 1 });
  const herb = new THREE.MeshStandardMaterial({ color: '#5f8a4a', roughness: 1 });
  const dummy = new THREE.Object3D();
  const rows = layout.fields;
  for (const f of rows) {
    const plot = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.16, 2.4), soil);
    plot.position.set(f.x, 0.08, f.z);
    plot.receiveShadow = true;
    town.group.add(plot);
  }
  const stalks = [];
  for (const f of rows) {
    for (let i = 0; i < 7; i++) {
      for (let j = 0; j < 4; j++) {
        stalks.push({ x: f.x - 1.9 + i * 0.63, z: f.z - 0.85 + j * 0.56, crop: f.crop, h: 0.6 + Math.random() * 0.35 });
      }
    }
  }
  const wheats = stalks.filter((s) => s.crop !== 'herb');
  const herbs = stalks.filter((s) => s.crop === 'herb');
  const wm = new THREE.InstancedMesh(new THREE.ConeGeometry(0.06, 1, 4), crop, wheats.length);
  wm.castShadow = true;
  wheats.forEach((s, i) => {
    dummy.position.set(s.x, s.h / 2, s.z); dummy.scale.set(1, s.h, 1); dummy.rotation.set(0, Math.random() * 3, (Math.random() - 0.5) * 0.15); dummy.updateMatrix();
    wm.setMatrixAt(i, dummy.matrix);
  });
  town.group.add(wm);
  const hm = new THREE.InstancedMesh(new THREE.ConeGeometry(0.14, 0.5, 5), herb, herbs.length);
  herbs.forEach((s, i) => {
    dummy.position.set(s.x, 0.25, s.z); dummy.scale.set(1, 1, 1); dummy.rotation.set(0, Math.random() * 3, 0); dummy.updateMatrix();
    hm.setMatrixAt(i, dummy.matrix);
  });
  town.group.add(hm);
  // 울타리
  const fenceMat = new THREE.MeshStandardMaterial({ map: textures.wood(), color: '#7a5c3c', roughness: 1 });
  const fence = new THREE.Group();
  const fw = 30, fz = 16;
  for (let i = 0; i <= 20; i++) {
    const x = -58 + (i / 20) * fw, z = 30.6;
    fence.add(box(0.12, 1.1, 0.12, fenceMat, x, 0.55, z));
    if (i < 20) fence.add(box(fw / 20, 0.1, 0.08, fenceMat, x + fw / 40, 0.8, z));
  }
  for (let i = 0; i <= 12; i++) {
    const z = 30.6 + (i / 12) * fz;
    fence.add(box(0.12, 1.1, 0.12, fenceMat, -58, 0.55, z));
    fence.add(box(0.12, 1.1, 0.12, fenceMat, -28, 0.55, z));
    if (i < 12) {
      fence.add(box(0.08, 0.1, fz / 12, fenceMat, -58, 0.8, z + fz / 24));
      fence.add(box(0.08, 0.1, fz / 12, fenceMat, -28, 0.8, z + fz / 24));
    }
  }
  town.group.add(fence);
}

// ── 연못 ────────────────────────────────────────────────────────────────────
function buildPond(town, layout) {
  const { pond } = layout;
  const bank = new THREE.Mesh(new THREE.RingGeometry(pond.r - 0.6, pond.r + 2.2, 48), new THREE.MeshStandardMaterial({ color: '#8a7a5e', roughness: 1 }));
  bank.rotation.x = -Math.PI / 2; bank.position.set(pond.x, 0.04, pond.z); bank.receiveShadow = true;
  town.group.add(bank);
  const water = new THREE.Mesh(new THREE.CircleGeometry(pond.r, 64), new THREE.MeshStandardMaterial({ map: textures.water(), color: '#6fa4b6', transparent: true, opacity: 0.9, roughness: 0.12, metalness: 0.15 }));
  water.rotation.x = -Math.PI / 2; water.position.set(pond.x, 0.06, pond.z);
  town.group.add(water);
  town.waters.push(water);
  // 갈대
  const reedMat = new THREE.MeshStandardMaterial({ color: '#7a8a4a', roughness: 1 });
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = pond.r - 1 + Math.random() * 2;
    const reed = cyl(0.012, 0.02, 1 + Math.random() * 0.8, 4, reedMat, pond.x + Math.cos(a) * r, 0.5, pond.z + Math.sin(a) * r);
    reed.rotation.z = (Math.random() - 0.5) * 0.2;
    town.group.add(reed);
  }
  // 작은 부두
  const wood = new THREE.MeshStandardMaterial({ map: textures.plank(), color: '#a07a4a', roughness: 1 });
  const dock = new THREE.Group();
  dock.position.set(pond.x + 13, 0, pond.z - 4);
  dock.add(box(1.6, 0.15, 5.0, wood, 0, 0.35, 0));
  for (let i = 0; i < 4; i++) dock.add(box(0.14, 1.2, 0.14, wood, -0.6 + (i % 2) * 1.2, 0.6, -2 + Math.floor(i / 2) * 4));
  town.group.add(dock);
  // 물 위 연꽃
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * (pond.r - 2);
    const pad = new THREE.Mesh(new THREE.CircleGeometry(0.35, 8), new THREE.MeshStandardMaterial({ color: '#4a7a4a', roughness: 1 }));
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(pond.x + Math.cos(a) * r, 0.09, pond.z + Math.sin(a) * r);
    town.group.add(pad);
  }
  // 개울 소리 대신 물빛 반짝임은 client loop 에서 텍스처 오프셋으로
}

function buildHills(town) {
  const hillMat = new THREE.MeshStandardMaterial({ color: '#5f7455', roughness: 1 });
  const hillMat2 = new THREE.MeshStandardMaterial({ color: '#4e6350', roughness: 1 });
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + Math.random() * 0.2;
    const r = 150 + Math.random() * 80;
    const h = 18 + Math.random() * 34;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    // 숨겨진 방(120,0)·(120,34)을 덮지 않게
    if (Math.abs(x - 120) < 70 && Math.abs(z) < 70) continue;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(30 + Math.random() * 30, h, 7), Math.random() < 0.5 ? hillMat : hillMat2);
    cone.position.set(x, h / 2 - 4, z);
    cone.rotation.y = Math.random() * 3;
    town.group.add(cone);
  }
}

function buildExtraDetail(town, layout) {
  // 마을에 흩어진 꽃 — 건물 안에는 놓지 않는다
  const dummy = new THREE.Object3D();
  const indoor = (x, z) => layout.buildings.some((b) => Math.abs(x - b.x) < b.w / 2 + 1.5 && Math.abs(z - b.z) < b.d / 2 + 1.5);
  const flowerColors = ['#d9c26a', '#c96a8a', '#e8e0d0', '#9a7ac9'];
  for (const col of flowerColors) {
    const n = 55;
    const fl = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 4, 4), new THREE.MeshStandardMaterial({ color: col, roughness: 0.8, emissive: col, emissiveIntensity: 0.05 }), n);
    for (let i = 0; i < n; i++) {
      let x, z, guard = 0;
      do { x = (Math.random() - 0.5) * 100; z = (Math.random() - 0.5) * 90; guard++; } while ((indoor(x, z) || (Math.abs(x) < 18 && Math.abs(z) < 18)) && guard < 40);
      dummy.position.set(x, 0.16, z);
      dummy.scale.setScalar(0.7 + Math.random() * 0.8);
      dummy.updateMatrix();
      fl.setMatrixAt(i, dummy.matrix);
    }
    town.group.add(fl);
  }
  // 길가 작은 돌
  const pebbles = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.12, 0), new THREE.MeshStandardMaterial({ color: '#8a857a', roughness: 1 }), 110);
  for (let i = 0; i < 110; i++) {
    let x, z, guard = 0;
    do { x = (Math.random() - 0.5) * 110; z = (Math.random() - 0.5) * 95; guard++; } while (indoor(x, z) && guard < 40);
    dummy.position.set(x, 0.06, z);
    dummy.scale.setScalar(0.5 + Math.random());
    dummy.rotation.set(Math.random(), Math.random(), Math.random());
    dummy.updateMatrix();
    pebbles.setMatrixAt(i, dummy.matrix);
  }
  town.group.add(pebbles);
}
