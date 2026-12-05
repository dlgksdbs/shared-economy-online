// 3D 디오라마 — 지형·강·숲·광산·건물·주민·낮밤·날씨.
import * as THREE from './vendor/three.module.js';
import { textures } from './textures.js';
import { Villager } from './villager.js';

const lam = (opts = {}) => new THREE.MeshStandardMaterial({
  color: opts.color || '#ffffff', roughness: opts.rough ?? 0.85, metalness: opts.metal ?? 0,
  map: opts.map || null, emissive: opts.emissive || '#000000', emissiveIntensity: opts.emi ?? 0,
  transparent: !!opts.transparent, opacity: opts.opacity ?? 1, side: opts.side || THREE.FrontSide,
});
const box = (w, h, d, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.castShadow = true; o.receiveShadow = true; return o; };
const cyl = (rt, rb, h, seg, m) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); o.castShadow = true; o.receiveShadow = true; return o; };
const cone = (r, h, seg, m) => { const o = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), m); o.castShadow = true; o.receiveShadow = true; return o; };
const sph = (r, m, seg = 10) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2)), m); o.castShadow = true; return o; };
function addBox(g, w, h, d, m, x, y, z, ry = 0, rx = 0) { const o = box(w, h, d, m); o.position.set(x, y, z); o.rotation.y = ry; o.rotation.x = rx; g.add(o); return o; }

const ERA_ROOF = ['#6f5a3d', '#8a5a3c', '#9c4f38', '#4f5f70', '#5c4a68'];
let STRAW_TEX = null;
function strawTexture() {
  if (STRAW_TEX) return STRAW_TEX;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#b48f4e'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 520; i++) {
    const x = Math.random() * 128, y = Math.random() * 128;
    g.strokeStyle = ['#a07c3e', '#c9a75c', '#8f6c34', '#d4b46c'][(Math.random() * 4) | 0];
    g.lineWidth = 1 + Math.random() * 1.4;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 6, y + 6 + Math.random() * 10); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 2);
  STRAW_TEX = t;
  return t;
}
const WOOD = ['#6d4b2f', '#7a5536', '#845c3a', '#6a4a30'];
const WALL = ['#c8b48c', '#d3c3a0', '#c0a983', '#d8cbb0'];

export class WorldScene {
  constructor(scene, quality = 'high') {
    this.scene = scene;
    this.quality = quality;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.agents = new Map();
    this.buildings = new Map();
    this.nodeMeshes = null;
    this.nodeData = { tree: [], rock: [], ore: [], bush: [] };
    this.clouds = [];
    this.time = 0;
    this.era = 0;
    this.sunAngle = 0;
    this.windowMats = [];
    this.fireflies = null;
    this.rain = null;
    this.snow = null;
    this.sun = null; this.moon = null; this.sky = null;
    this.temp = new THREE.Vector3();
    this.initEnv();
  }

  // ── 기본 환경 ──────────────────────────────────────────────────────────
  initEnv() {
    const s = this.scene;
    s.fog = new THREE.FogExp2('#b6c9cf', 0.0034);

    // 하늘 돔
    const skyGeo = new THREE.SphereGeometry(260, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color('#5d86ab') },
        bottom: { value: new THREE.Color('#d6dfd8') },
        sunDir: { value: new THREE.Vector3(0.4, 0.7, 0.2) },
        sunCol: { value: new THREE.Color('#ffe8bd') },
        night: { value: 0 },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        varying vec3 vDir; uniform vec3 top; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunCol; uniform float night;
        float hash(vec3 p){ p=fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        void main(){
          vec3 d = normalize(vDir);
          float t = pow(max(d.y*0.5+0.5,0.0), 1.3);
          vec3 col = mix(bottom, top, t);
          float sd = max(dot(d, normalize(sunDir)), 0.0);
          col += sunCol * pow(sd, 260.0) * 1.6;
          col += sunCol * pow(sd, 10.0) * 0.10;
          vec3 sp = floor(d*320.0);
          float star = smoothstep(0.9972, 1.0, hash(sp)) * smoothstep(0.02, 0.3, d.y);
          col += vec3(0.9,0.95,1.0) * star * night;
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(skyGeo, skyMat);
    this.sky.frustumCulled = false;
    s.add(this.sky);

    this.sun = new THREE.Mesh(new THREE.SphereGeometry(5.2, 16, 12), new THREE.MeshBasicMaterial({ color: '#fff3d0' }));
    this.sun.frustumCulled = false; s.add(this.sun);
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(3.4, 16, 12), new THREE.MeshBasicMaterial({ color: '#e6ecf7' }));
    this.moon.frustumCulled = false; s.add(this.moon);

    this.hemi = new THREE.HemisphereLight('#e2f0fb', '#5c5642', 1.1);
    s.add(this.hemi);
    this.sunLight = new THREE.DirectionalLight('#fff2da', 2.7);
    this.sunLight.castShadow = true;
    const sm = this.quality === 'low' ? 1024 : 2048;
    this.sunLight.shadow.mapSize.set(sm, sm);
    const c = this.sunLight.shadow.camera;
    c.near = 1; c.far = 260; c.left = -70; c.right = 70; c.top = 70; c.bottom = -70;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.035;
    s.add(this.sunLight, this.sunLight.target);
    this.ambient = new THREE.AmbientLight('#9fb3c4', 0.45);
    s.add(this.ambient);

    // 구름
    const cloudTex = this.makeCloudTexture();
    for (let i = 0; i < 14; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.34, depthWrite: false, fog: false }));
      const size = 26 + Math.random() * 40;
      sp.scale.set(size, size * 0.42, 1);
      sp.position.set((Math.random() - 0.5) * 260, 52 + Math.random() * 26, (Math.random() - 0.5) * 260);
      sp.userData.speed = 0.3 + Math.random() * 0.7;
      s.add(sp);
      this.clouds.push(sp);
    }
  }

  makeCloudTexture() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const g = c.getContext('2d');
    for (let i = 0; i < 14; i++) {
      const x = 40 + Math.random() * 176, y = 50 + Math.random() * 40, r = 18 + Math.random() * 34;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(255,255,255,0.85)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  // ── 지형 ────────────────────────────────────────────────────────────────
  buildTerrain(L) {
    const groundTex = textures.grass(54);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200, 1, 1), lam({ map: groundTex, color: '#a3b391', roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.root.add(ground);
    this.ground = ground;

    const outer = new THREE.Mesh(new THREE.RingGeometry(92, 170, 48), lam({ color: '#5b6f4d', roughness: 1 }));
    outer.rotation.x = -Math.PI / 2; outer.position.y = -0.03;
    this.root.add(outer);

    // 강
    const pts = L.river;
    const ribbon = (width, color, y, opacity, map) => {
      const positions = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
        const dx = next[0] - prev[0], dz = next[1] - prev[1];
        const len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len, nz = dx / len;
        positions.push(p[0] + nx * width / 2, y, p[1] + nz * width / 2);
        positions.push(p[0] - nx * width / 2, y, p[1] - nz * width / 2);
      }
      const idx = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = i * 2, b = i * 2 + 1, c2 = i * 2 + 2, d = i * 2 + 3;
        idx.push(a, c2, b, b, c2, d);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const m = lam({ color, roughness: 0.35, map: map || null, transparent: opacity < 1, opacity });
      if (map) { map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(1, 6); }
      const mesh = new THREE.Mesh(geo, m);
      mesh.receiveShadow = true;
      this.root.add(mesh);
      return mesh;
    };
    ribbon(12, '#7d7a63', 0.015, 1);
    this.water = ribbon(9.4, '#3f7c9a', 0.03, 0.92, textures.water());
    this.water.material.emissive = new THREE.Color('#0c2634');
    this.water.material.emissiveIntensity = 0.35;

    // 다리
    const bridge = new THREE.Group();
    const bw = 13;
    for (let i = 0; i < 10; i++) {
      const plank = box(1.3, 0.12, 3.2, lam({ color: i % 2 ? '#7d5b3c' : '#8a6544', roughness: 0.95 }));
      plank.position.set(-bw / 2 + 0.9 + i * 1.3, 0.34 + Math.sin((i / 9) * Math.PI) * 0.16, 0);
      bridge.add(plank);
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const post = box(0.14, 0.85, 0.14, lam({ color: '#6c4d31', roughness: 1 }));
        post.position.set(-bw / 2 + 0.9 + i * 2.9, 0.62, s * 1.5);
        bridge.add(post);
      }
      const rail = box(bw, 0.09, 0.09, lam({ color: '#7d5b3c', roughness: 1 }));
      rail.position.set(0, 1.02, s * 1.5);
      bridge.add(rail);
    }
    for (const px of [-4.5, 0, 4.5]) {
      for (const s of [-1, 1]) {
        const pile = cyl(0.16, 0.2, 2.6, 5, lam({ color: '#5a3f28', roughness: 1 }));
        pile.position.set(px, -1.0, s * 3.6);
        bridge.add(pile);
      }
    }
    bridge.position.set(L.bridge.x, 0.02, L.bridge.z);
    this.root.add(bridge);

    // 길 — 광장 테두리와 방사로
    const dirt = textures.dirt([2, 2]);
    const roadMat = lam({ map: dirt, color: '#cdbb9a', roughness: 1, transparent: true, opacity: 0.55 });
    const ring = new THREE.Mesh(new THREE.RingGeometry(10.7, 12.3, 64), roadMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.012; ring.receiveShadow = true;
    this.root.add(ring);
    // 광장에서 가까운 집들로 이어지는 짧은 길
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.5;
      const road = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.5), roadMat);
      road.rotation.x = -Math.PI / 2;
      road.rotation.z = -ang;
      road.position.set(Math.sin(ang + Math.PI / 2) * 16, 0.011, Math.cos(ang + Math.PI / 2) * 16);
      road.receiveShadow = true;
      this.root.add(road);
    }
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(10.6, 56), lam({ map: textures.cobble([6, 6]), color: '#ded3bd', roughness: 1 }));
    plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.014; plaza.receiveShadow = true;
    this.root.add(plaza);
    const plazaEdge = new THREE.Mesh(new THREE.RingGeometry(10.4, 10.9, 56), lam({ color: '#a89a80', roughness: 1 }));
    plazaEdge.rotation.x = -Math.PI / 2; plazaEdge.position.y = 0.016; plazaEdge.receiveShadow = true;
    this.root.add(plazaEdge);

    // 풀밭 색 변화와 들꽃
    const patchGeo = new THREE.CircleGeometry(1, 12);
    for (let i = 0; i < 42; i++) {
      const ang = Math.random() * 6.28, r = 14 + Math.random() * 72;
      const col = ['#9cad86', '#8fa17b', '#aebc96', '#87996f'][i % 4];
      const patch = new THREE.Mesh(patchGeo, new THREE.MeshStandardMaterial({ color: col, transparent: true, opacity: 0.32, depthWrite: false, roughness: 1 }));
      patch.rotation.x = -Math.PI / 2;
      patch.scale.setScalar(2.5 + Math.random() * 6);
      patch.position.set(Math.sin(ang) * r, 0.006, Math.cos(ang) * r);
      patch.receiveShadow = true;
      this.root.add(patch);
    }
    const flower = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 5, 4), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), 260);
    const m4 = new THREE.Matrix4();
    const cols = [new THREE.Color('#f2e6b8'), new THREE.Color('#e7b7c4'), new THREE.Color('#cfd7ef'), new THREE.Color('#efe0a0')];
    for (let i = 0; i < 260; i++) {
      const ang = Math.random() * 6.28, r = 12 + Math.random() * 60;
      m4.makeTranslation(Math.sin(ang) * r, 0.1 + Math.random() * 0.05, Math.cos(ang) * r);
      flower.setMatrixAt(i, m4);
      flower.setColorAt(i, cols[i % cols.length]);
    }
    flower.instanceMatrix.needsUpdate = true;
    flower.castShadow = false;
    this.root.add(flower);

    // 언덕과 바깥 숲 실루엣
    for (let i = 0; i < 26; i++) {
      const ang = (i / 26) * Math.PI * 2 + Math.random() * 0.2;
      const r = 88 + Math.random() * 34;
      const h = 7 + Math.random() * 16;
      const hill = cone(8 + Math.random() * 12, h, 7, lam({ color: ['#4b6240', '#556b45', '#425838'][i % 3], roughness: 1 }));
      hill.position.set(Math.sin(ang) * r, h / 2 - 1.5, Math.cos(ang) * r);
      hill.rotation.y = Math.random() * 3;
      this.root.add(hill);
    }
    // 바위 지대
    for (let i = 0; i < 22; i++) {
      const ang = Math.PI * (1.05 + Math.random() * 0.5);
      const r = 34 + Math.random() * 40;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1 + Math.random() * 2.4, 0), lam({ color: '#7c7a70', roughness: 1 }));
      rock.position.set(Math.sin(ang) * r, 0.3, Math.cos(ang) * r);
      rock.rotation.set(Math.random(), Math.random(), Math.random());
      rock.castShadow = rock.receiveShadow = true;
      this.root.add(rock);
    }
  }

  buildResources(L) {
    const mk = (geo, mat, list, calc) => {
      const inst = new THREE.InstancedMesh(geo, mat, list.length);
      inst.castShadow = true; inst.receiveShadow = true;
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(inst);
      return inst;
    };
    const trees = L.nodes.tree;
    const trunk = mk(new THREE.CylinderGeometry(0.16, 0.24, 2.0, 6), lam({ color: '#5d4229', roughness: 1 }), trees);
    const leaf1 = mk(new THREE.ConeGeometry(1.5, 2.6, 7), lam({ color: '#3f6a3a', roughness: 0.95 }), trees);
    const leaf2 = mk(new THREE.ConeGeometry(1.1, 2.1, 7), lam({ color: '#4b7a42', roughness: 0.95 }), trees);
    this.treeMeshes = { trunk, leaf1, leaf2 };
    this.treeList = trees;
    const shades = [new THREE.Color('#4b7a42'), new THREE.Color('#3f6a3a'), new THREE.Color('#5d8a4a'), new THREE.Color('#365c34'), new THREE.Color('#6b9450')];
    for (let i = 0; i < trees.length; i++) {
      const c1 = shades[i % shades.length];
      const c2 = shades[(i + 2) % shades.length];
      leaf1.setColorAt(i, c1);
      leaf2.setColorAt(i, c2);
      trunk.setColorAt(i, new THREE.Color(i % 3 === 0 ? '#5d4229' : '#4e3722'));
    }
    if (leaf1.instanceColor) leaf1.instanceColor.needsUpdate = true;
    if (leaf2.instanceColor) leaf2.instanceColor.needsUpdate = true;
    if (trunk.instanceColor) trunk.instanceColor.needsUpdate = true;

    const rocks = L.nodes.rock;
    this.rockMesh = mk(new THREE.DodecahedronGeometry(0.9, 0), lam({ color: '#8b887c', roughness: 1 }), rocks);
    const ores = L.nodes.ore;
    this.oreMesh = mk(new THREE.DodecahedronGeometry(0.85, 0), lam({ color: '#6f6152', roughness: 0.9, emissive: '#3a2410', emi: 0.3 }), ores);
    const bushes = L.nodes.bush;
    this.bushMesh = mk(new THREE.IcosahedronGeometry(0.85, 0), lam({ color: '#557a3e', roughness: 1 }), bushes);
    this.nodeLists = { tree: trees, rock: rocks, ore: ores, bush: bushes };

    // 고대 유적
    this.ruinGroups = {};
    for (const r of L.ruins) {
      const g = new THREE.Group();
      const stone = lam({ color: '#8a8b82', roughness: 1 });
      const base = cyl(4.2, 4.6, 0.5, 10, stone); base.position.y = 0.25; g.add(base);
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const h = i % 2 ? 3.2 : 1.4;
        const p = cyl(0.4, 0.5, h, 6, stone);
        p.position.set(Math.sin(ang) * 3, 0.5 + h / 2, Math.cos(ang) * 3);
        p.rotation.z = i % 2 ? 0.06 : 0;
        g.add(p);
      }
      const altar = box(1.6, 0.8, 1.2, lam({ color: '#7a7c74', roughness: 1 }));
      altar.position.y = 0.9; g.add(altar);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), new THREE.MeshBasicMaterial({ color: '#7fe2d0', transparent: true, opacity: 0.8 }));
      glow.position.y = 1.6; g.add(glow);
      g.userData.glow = glow;
      g.position.set(r.x, 0, r.z);
      this.root.add(g);
      this.ruinGroups[r.id] = g;
    }
  }

  updateNodes(nodes) {
    // nodes: [[kind, [[id, amt], ...]], ...]
    for (const [kind, list] of nodes) {
      const nodesList = this.nodeLists[kind];
      if (!nodesList) continue;
      const mesh = kind === 'tree' ? null : (kind === 'rock' ? this.rockMesh : kind === 'ore' ? this.oreMesh : this.bushMesh);
      const amtMap = new Map(list);
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const scale = new THREE.Vector3();
      const pos = new THREE.Vector3();
      for (let i = 0; i < nodesList.length; i++) {
        const n = nodesList[i];
        const amt = amtMap.has(n.id) ? amtMap.get(n.id) : n.amt;
        const ratio = Math.max(0, Math.min(1, amt / (n.max || 20)));
        n.cur = amt;
        if (kind === 'tree') {
          const s = n.scale * (0.22 + ratio * 0.78);
          const trunkH = 2.0 * s;
          pos.set(n.x, trunkH / 2, n.z); scale.set(s, s, s); q.identity();
          m4.compose(pos, q, scale); this.treeMeshes.trunk.setMatrixAt(i, m4);
          pos.set(n.x, trunkH + 1.3 * s, n.z);
          m4.compose(pos, q, scale); this.treeMeshes.leaf1.setMatrixAt(i, m4);
          pos.set(n.x, trunkH + 2.6 * s, n.z);
          m4.compose(pos, q, scale); this.treeMeshes.leaf2.setMatrixAt(i, m4);
        } else {
          const s = (n.scale || 1) * (0.45 + ratio * 0.55);
          pos.set(n.x, (kind === 'bush' ? 0.55 : 0.5) * s, n.z);
          scale.set(s, s * (kind === 'bush' ? 0.85 : 1), s);
          q.setFromEuler(new THREE.Euler(0, (n.id * 1.7) % 6.28, 0));
          m4.compose(pos, q, scale);
          mesh.setMatrixAt(i, m4);
        }
      }
      if (kind === 'tree') { this.treeMeshes.trunk.instanceMatrix.needsUpdate = true; this.treeMeshes.leaf1.instanceMatrix.needsUpdate = true; this.treeMeshes.leaf2.instanceMatrix.needsUpdate = true; }
      else if (mesh) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // ── 건물 ────────────────────────────────────────────────────────────────
  buildingModel(type, era) {
    const g = new THREE.Group();
    const wood = lam({ color: WOOD[Math.min(era, 3)], roughness: 0.92 });
    const woodDark = lam({ color: '#54381f', roughness: 0.95 });
    const wall = lam({ color: WALL[Math.min(era, 3)], roughness: 0.95 });
    const stone = lam({ color: '#8f8d81', roughness: 1 });
    const roof = lam({ color: ERA_ROOF[Math.min(era, 4)], roughness: 0.95 });
    const thatch = lam({ color: era >= 2 ? '#b58c46' : '#a3834c', roughness: 1, map: strawTexture() });
    const glow = lam({ color: '#ffcf7a', emissive: '#ffb347', emi: 0 });
    glow.userData.glow = true;
    this.windowMats.push(glow);
    const metal = lam({ color: '#8c8f95', roughness: 0.4, metal: 0.55 });

    switch (type) {
      case 'campfire': {
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2;
          const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), stone);
          st.position.set(Math.sin(ang) * 0.95, 0.12, Math.cos(ang) * 0.95);
          g.add(st);
        }
        for (let i = 0; i < 4; i++) {
          const log = cyl(0.11, 0.13, 1.2, 5, woodDark);
          log.rotation.z = Math.PI / 2; log.rotation.y = (i / 4) * Math.PI;
          log.position.y = 0.2; g.add(log);
        }
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.0, 7), new THREE.MeshBasicMaterial({ color: '#ff9c3c', transparent: true, opacity: 0.9 }));
        flame.position.y = 0.65; g.add(flame);
        const flame2 = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.7, 6), new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 0.95 }));
        flame2.position.y = 0.5; g.add(flame2);
        g.userData.flame = flame; g.userData.flame2 = flame2;
        const light = new THREE.PointLight('#ff9a44', 1.6, 16, 1.8);
        light.position.y = 1.2; g.add(light); g.userData.fireLight = light;
        this.campfire = g;
        break;
      }
      case 'hut': {
        const base = cyl(1.9, 2.05, 2.0, 10, lam({ color: '#cbb894', roughness: 1 })); base.position.y = 1.0; g.add(base);
        const band = cyl(1.94, 1.97, 0.22, 10, woodDark); band.position.y = 0.55; g.add(band);
        const r = cone(2.55, 1.9, 10, thatch); r.position.y = 2.85; g.add(r);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.09, 4, 14), lam({ color: '#8a6a3c', roughness: 1 }));
        rim.position.y = 2.05; rim.rotation.x = Math.PI / 2; g.add(rim);
        const door = box(0.7, 1.35, 0.12, woodDark); door.position.set(0, 0.68, 2.02); g.add(door);
        const frame = box(0.86, 1.5, 0.06, lam({ color: '#5a3d22', roughness: 1 })); frame.position.set(0, 0.75, 1.97); g.add(frame);
        const win = box(0.38, 0.32, 0.1, lam({ color: '#e8b96a', emissive: '#ffb347', emissiveIntensity: 0.0 })); win.userData.glow = true; this.windowMats.push(win.material);
        win.position.set(1.16, 1.34, 1.47); win.rotation.y = 0.66; g.add(win);
        const pole = cyl(0.04, 0.04, 1.2, 4, woodDark); pole.position.set(-1.5, 2.6, 0.8); g.add(pole);
        break;
      }
      case 'house': {
        addBox(g, 3.2, 2.6, 2.9, wall, 0, 1.3, 0);
        // 목조 골조
        for (const x of [-1.5, 1.5]) for (const z of [-1.35, 1.35]) addBox(g, 0.16, 2.7, 0.16, woodDark, x, 1.35, z);
        addBox(g, 3.4, 0.16, 3.1, woodDark, 0, 2.62, 0);
        // 지붕
        const roofG = new THREE.Group();
        const r1 = box(3.9, 0.16, 2.1, roof); r1.position.set(0, 0.5, -1.0); r1.rotation.x = -0.62;
        const r2 = box(3.9, 0.16, 2.1, roof); r2.position.set(0, 0.5, 1.0); r2.rotation.x = 0.62;
        roofG.add(r1, r2); roofG.position.y = 2.6; g.add(roofG);
        const door = box(0.8, 1.5, 0.12, woodDark); door.position.set(0, 0.75, 1.48); g.add(door);
        for (const x of [-1.0, 1.0]) { const w = box(0.6, 0.55, 0.08, glow); w.position.set(x, 1.6, 1.47); g.add(w); }
        const chim = box(0.4, 1.1, 0.4, stone); chim.position.set(1.1, 3.1, -0.8); g.add(chim);
        if (era >= 3) { const trim = box(3.4, 0.12, 3.1, lam({ color: '#c7ab6b', metal: 0.3 })); trim.position.y = 2.5; g.add(trim); }
        break;
      }
      case 'farm': {
        const soil = box(9, 0.12, 8, lam({ map: textures.dirt([2, 2]), color: '#8a7350', roughness: 1 }));
        soil.position.y = 0.06; g.add(soil);
        for (let i = 0; i < 7; i++) {
          const row = box(7.6, 0.26, 0.5, lam({ color: '#5d8a3f', roughness: 1 }));
          row.position.set(0, 0.2, -3.2 + i * 1.05); g.add(row);
        }
        for (let i = 0; i < 10; i++) {
          const ang = (i / 10) * Math.PI * 2;
          const post = box(0.1, 0.9, 0.1, wood); post.position.set(Math.sin(ang) * 4.5, 0.45, Math.cos(ang) * 4.2); g.add(post);
        }
        const scare = new THREE.Group();
        const pole = box(0.1, 1.9, 0.1, woodDark); pole.position.y = 0.95;
        const arms = box(1.2, 0.08, 0.08, woodDark); arms.position.y = 1.5;
        const head = sph(0.22, lam({ color: '#c9b183', roughness: 1 }), 8); head.position.y = 1.9;
        const hat = cone(0.36, 0.28, 8, thatch); hat.position.y = 2.1;
        scare.add(pole, arms, head, hat); scare.position.set(2.6, 0, -1.4); g.add(scare);
        if (era >= 2) {
          for (let i = 0; i < 3; i++) {
            const basket = box(0.5, 0.4, 0.5, lam({ color: '#a5824e' })); basket.position.set(-3 + i, 0.3, 3.1); g.add(basket);
          }
        }
        break;
      }
      case 'storehouse': {
        addBox(g, 3.0, 0.5, 2.6, stone, 0, 0.25, 0);
        for (const x of [-1.2, 1.2]) for (const z of [-1, 1]) addBox(g, 0.22, 0.9, 0.22, woodDark, x, 0.7, z);
        addBox(g, 2.9, 2.0, 2.4, wood, 0, 1.9, 0);
        const r1 = box(3.4, 0.14, 1.9, roof); r1.position.set(0, 2.95, -0.8); r1.rotation.x = -0.5;
        const r2 = box(3.4, 0.14, 1.9, roof); r2.position.set(0, 2.95, 0.8); r2.rotation.x = 0.5;
        g.add(r1, r2);
        addBox(g, 0.8, 1.3, 0.1, woodDark, 0, 1.6, 1.22);
        for (let i = 0; i < 3; i++) { const crate = box(0.55, 0.55, 0.55, lam({ color: '#9a7444' })); crate.position.set(-1 + i * 0.65, 0.4, 1.9); g.add(crate); }
        break;
      }
      case 'well': {
        const ring = cyl(1.1, 1.2, 0.7, 12, stone); ring.position.y = 0.35; g.add(ring);
        const water = cyl(0.85, 0.85, 0.1, 12, lam({ color: '#3c7d99', emissive: '#123b4a', emi: 0.4 })); water.position.y = 0.55; g.add(water);
        for (const s of [-1, 1]) addBox(g, 0.16, 1.9, 0.16, woodDark, s * 0.95, 1.3, 0);
        const rr = cone(1.5, 0.7, 8, thatch); rr.position.y = 2.5; g.add(rr);
        const bucket = box(0.3, 0.3, 0.3, wood); bucket.position.set(0, 1.7, 0); g.add(bucket);
        break;
      }
      case 'smithy': {
        addBox(g, 3.4, 0.2, 3.0, stone, 0, 0.1, 0);
        for (const x of [-1.5, 1.5]) for (const z of [-1.3, 1.3]) addBox(g, 0.2, 2.4, 0.2, woodDark, x, 1.2, z);
        const roof1 = box(4.2, 0.16, 2.0, roof); roof1.position.set(0, 2.5, -0.9); roof1.rotation.x = -0.42;
        const roof2 = box(4.2, 0.16, 2.0, roof); roof2.position.set(0, 2.5, 0.9); roof2.rotation.x = 0.42;
        g.add(roof1, roof2);
        const forge = box(1.1, 1.0, 0.9, stone); forge.position.set(-0.8, 0.7, -0.6); g.add(forge);
        const fire = box(0.55, 0.4, 0.02, lam({ color: '#ff8a3c', emissive: '#ff6a1e', emi: 1.2 })); fire.position.set(-0.8, 0.72, -1.06); g.add(fire);
        const anvil = box(0.7, 0.32, 0.32, metal); anvil.position.set(1.2, 0.65, 0.4); g.add(anvil);
        const base = box(0.4, 0.5, 0.4, woodDark); base.position.set(1.2, 0.32, 0.4); g.add(base);
        const chim = cyl(0.25, 0.32, 2.4, 8, stone); chim.position.set(-1.6, 2.4, -0.9); g.add(chim);
        g.userData.smoke = new THREE.Vector3(-1.6, 4.4, -0.9);
        break;
      }
      case 'watchtower': {
        for (const x of [-1.1, 1.1]) for (const z of [-1.1, 1.1]) {
          const leg = cyl(0.13, 0.18, 5.2, 5, woodDark); leg.position.set(x * 1.1, 2.6, z * 1.1); leg.rotation.z = x * 0.04; leg.rotation.x = -z * 0.04; g.add(leg);
        }
        addBox(g, 2.9, 0.22, 2.9, wood, 0, 4.4, 0);
        addBox(g, 2.9, 0.7, 0.16, wood, 0, 4.9, -1.4);
        addBox(g, 2.9, 0.7, 0.16, wood, 0, 4.9, 1.4);
        addBox(g, 0.16, 0.7, 2.9, wood, -1.4, 4.9, 0);
        addBox(g, 0.16, 0.7, 2.9, wood, 1.4, 4.9, 0);
        const tr = cone(2.4, 1.5, 4, thatch); tr.position.y = 6.1; tr.rotation.y = Math.PI / 4; g.add(tr);
        break;
      }
      case 'inn': {
        addBox(g, 4.0, 2.6, 3.4, wall, 0, 1.3, 0);
        addBox(g, 3.6, 2.2, 2.8, wall, 0, 3.7, -0.2);
        for (const x of [-1.9, 1.9]) for (const z of [-1.6, 1.6]) addBox(g, 0.18, 2.7, 0.18, woodDark, x, 1.35, z);
        const r1 = box(4.6, 0.16, 2.3, roof); r1.position.set(0, 3.2, -1.1); r1.rotation.x = -0.55;
        const r2 = box(4.6, 0.16, 2.3, roof); r2.position.set(0, 3.2, 1.1); r2.rotation.x = 0.55;
        g.add(r1, r2);
        const r3 = cone(2.6, 1.4, 4, roof); r3.position.y = 5.4; r3.rotation.y = Math.PI / 4; g.add(r3);
        for (const y of [1.5, 3.8]) { const w = box(1.0, 0.5, 0.08, glow); w.position.set(0, y, 1.72); g.add(w); }
        const sign = box(1.2, 0.6, 0.1, lam({ color: '#7a4a2a' })); sign.position.set(0, 2.9, 1.9); g.add(sign);
        const pole = cyl(0.04, 0.04, 1.6, 5, woodDark); pole.position.set(0, 2.0, 1.95); g.add(pole);
        break;
      }
      case 'market': {
        const stalls = [[-2.4, 0], [2.4, 0], [0, -2.4]];
        for (const [sx, sz] of stalls) {
          const sg = new THREE.Group();
          addBox(sg, 2.2, 0.9, 1.1, wood, 0, 0.55, 0);
          for (const x of [-1.0, 1.0]) { const p = cyl(0.06, 0.06, 2.3, 5, woodDark); p.position.set(x, 1.4, -0.45); sg.add(p); }
          const awning = box(2.5, 0.08, 1.5, lam({ color: sx < 0 ? '#b45c4a' : sx > 0 ? '#4a6fa0' : '#9a8a3c', roughness: 1 }));
          awning.position.set(0, 2.35, -0.1); awning.rotation.x = -0.16; sg.add(awning);
          for (let i = 0; i < 3; i++) { const fruit = sph(0.1, lam({ color: ['#d4713c', '#c9b04a', '#7a9a4a'][i] }), 6); fruit.position.set(-0.6 + i * 0.6, 1.05, 0.2); sg.add(fruit); }
          sg.position.set(sx, 0, sz); g.add(sg);
        }
        const flag = box(0.06, 2.6, 0.06, woodDark); flag.position.set(0, 1.3, 1.6); g.add(flag);
        const cloth = box(0.9, 0.6, 0.04, lam({ color: '#c9a24a' })); cloth.position.set(0.45, 2.2, 1.6); g.add(cloth);
        break;
      }
      case 'shrine': {
        addBox(g, 3.4, 0.35, 3.4, stone, 0, 0.18, 0);
        for (const [x, z] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) {
          addBox(g, 0.3, 2.4, 0.3, stone, x, 1.5, z);
        }
        addBox(g, 3.6, 0.28, 3.6, stone, 0, 2.85, 0);
        const roofS = cone(2.7, 1.3, 4, roof); roofS.position.y = 3.6; roofS.rotation.y = Math.PI / 4; g.add(roofS);
        const idol = sph(0.3, lam({ color: '#c9a24a', metal: 0.4, emissive: '#c9a24a', emi: 0.35 }), 8); idol.position.y = 1.0; g.add(idol);
        break;
      }
      case 'library': {
        addBox(g, 4.6, 0.4, 4.0, stone, 0, 0.2, 0);
        addBox(g, 4.2, 3.0, 3.6, wall, 0, 1.9, 0);
        for (const x of [-1.8, -0.6, 0.6, 1.8]) addBox(g, 0.26, 2.8, 0.26, stone, x, 1.9, 1.9);
        addBox(g, 4.8, 0.3, 4.0, stone, 0, 3.5, 0);
        const lr = box(4.9, 0.2, 2.2, roof); lr.position.set(0, 3.85, -1.0); lr.rotation.x = -0.5;
        const lr2 = box(4.9, 0.2, 2.2, roof); lr2.position.set(0, 3.85, 1.0); lr2.rotation.x = 0.5;
        g.add(lr, lr2);
        const dw = box(1.0, 1.8, 0.12, woodDark); dw.position.set(0, 1.2, 1.82); g.add(dw);
        for (const x of [-1.5, 1.5]) { const w = box(0.7, 0.9, 0.08, glow); w.position.set(x, 2.1, 1.81); g.add(w); }
        break;
      }
      case 'townhall': {
        addBox(g, 6.0, 0.5, 4.8, stone, 0, 0.25, 0);
        addBox(g, 5.6, 3.4, 4.2, wall, 0, 2.2, 0);
        for (const x of [-2.4, -1.2, 0, 1.2, 2.4]) addBox(g, 0.32, 3.3, 0.32, stone, x, 2.2, 2.15);
        addBox(g, 6.2, 0.35, 4.8, stone, 0, 4.05, 0);
        const tr = cone(3.4, 2.0, 4, roof); tr.position.y = 5.1; tr.rotation.y = Math.PI / 4; g.add(tr);
        const spire = cyl(0.07, 0.07, 1.8, 6, metal); spire.position.y = 6.8; g.add(spire);
        const flag = box(1.1, 0.7, 0.04, lam({ color: '#b0453c' })); flag.position.set(0.55, 7.4, 0); g.add(flag);
        const dw = box(1.2, 2.2, 0.12, woodDark); dw.position.set(0, 1.5, 2.12); g.add(dw);
        for (const x of [-1.8, 1.8]) { const w = box(0.8, 1.1, 0.08, glow); w.position.set(x, 2.6, 2.11); g.add(w); }
        const steps = box(3.0, 0.25, 0.8, stone); steps.position.set(0, 0.125, 2.6); g.add(steps);
        break;
      }
      case 'monument': {
        addBox(g, 2.6, 0.5, 2.6, stone, 0, 0.25, 0);
        const ob = cyl(0.35, 0.75, 5.2, 4, lam({ color: '#d8d4c4', roughness: 0.7 }));
        ob.position.y = 3.1; ob.rotation.y = Math.PI / 4; g.add(ob);
        const tip = cone(0.5, 0.9, 4, lam({ color: '#f0d48a', metal: 0.7, emissive: '#c9a24a', emi: 0.4 }));
        tip.position.y = 6.1; tip.rotation.y = Math.PI / 4; g.add(tip);
        const gold = new THREE.PointLight('#ffd98a', 0.8, 16, 2); gold.position.y = 5.8; g.add(gold);
        break;
      }
      default: {
        addBox(g, 2.4, 2.0, 2.2, wall, 0, 1.0, 0);
      }
    }
    return g;
  }

  buildingGroup(b, era) {
    const def = this.defs[b.type] || {};
    const g = this.buildingModel(b.type, b.era != null ? b.era : era);
    if (b.type !== 'farm' && b.type !== 'campfire') {
      const rr = (def.radius || 2.5) + 0.7;
      const pad = new THREE.Mesh(new THREE.CircleGeometry(rr, 20), lam({ map: textures.dirt([1, 1]), color: '#b9a582', roughness: 1, transparent: true, opacity: 0.55 }));
      pad.rotation.x = -Math.PI / 2; pad.position.y = 0.018; pad.receiveShadow = true;
      g.add(pad);
    }
    g.position.set(b.x, 0, b.z);
    g.rotation.y = Math.atan2(-b.x, -b.z);
    g.userData = Object.assign(g.userData || {}, { type: b.type, id: b.id, radius: def.radius || 2.5 });
    this.root.add(g);
    return g;
  }

  constructionGroup(b) {
    const g = new THREE.Group();
    const def = this.defs[b.type] || { radius: 2.5 };
    const r = def.radius || 2.5;
    const stone = lam({ color: '#8f8d81', roughness: 1 });
    const wood = lam({ color: '#6d4b2f', roughness: 0.95 });
    const base = cyl(r * 0.9, r * 0.95, 0.25, 12, lam({ color: '#8a7350', roughness: 1 }));
    base.position.y = 0.12; g.add(base);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const post = box(0.12, 2.6, 0.12, wood);
      post.position.set(Math.sin(ang) * r * 0.75, 1.3, Math.cos(ang) * r * 0.75);
      g.add(post);
    }
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + 0.5;
      const plank = box(0.1, 2.2, r * 1.5, wood);
      plank.position.set(Math.sin(ang) * r * 0.75, 1.5, Math.cos(ang) * r * 0.75);
      plank.rotation.y = ang + Math.PI / 2;
      g.add(plank);
    }
    const wall = box(r * 1.5, 1, r * 1.5, lam({ color: '#b3a07c', roughness: 1 }));
    wall.scale.y = Math.max(0.05, b.p * 2.2);
    wall.position.y = 0.25 + wall.scale.y / 2;
    g.add(wall);
    const pile = box(0.9, 0.5, 0.9, lam({ color: '#9a7444' })); pile.position.set(r * 0.9, 0.25, r * 0.7); g.add(pile);
    g.position.set(b.x, 0, b.z);
    g.rotation.y = Math.atan2(-b.x, -b.z);
    g.userData.wall = wall;
    this.root.add(g);
    return g;
  }

  setDefs(defs) { this.defs = defs || {}; }

  syncBuildings(list, era) {
    const seen = new Set();
    for (const b of list) {
      seen.add(b.id);
      let entry = this.buildings.get(b.id);
      const built = !!b.built;
      if (!entry) {
        const g = built ? this.buildingGroup(b, era) : this.constructionGroup(b);
        entry = { group: g, built, p: b.p, x: b.x, z: b.z, type: b.type, radius: (this.defs[b.type] || {}).radius || 2.5 };
        this.buildings.set(b.id, entry);
        if (built) this.popIn(g);
      } else {
        if (built && !entry.built) {
          this.root.remove(entry.group);
          disposeTree(entry.group);
          const g = this.buildingGroup(b, era);
          entry.group = g; entry.built = true;
          this.popIn(g);
        } else if (!built && entry.built) {
          // (되돌릴 일은 없지만) 공사 상태로
          this.root.remove(entry.group); disposeTree(entry.group);
          entry.group = this.constructionGroup(b); entry.built = false;
        }
        if (!built && entry.group.userData.wall) {
          const p = Math.max(0.04, b.p);
          entry.group.userData.wall.scale.y = p * 2.2;
          entry.group.userData.wall.position.y = 0.25 + (p * 2.2) / 2;
        }
        entry.p = b.p;
      }
    }
    for (const [id, entry] of this.buildings) {
      if (!seen.has(id)) { this.root.remove(entry.group); disposeTree(entry.group); this.buildings.delete(id); }
    }
  }

  popIn(g) {
    g.userData.pop = 0;
    g.scale.set(0.86, 0.86, 0.86);
  }

  // ── 주민 ────────────────────────────────────────────────────────────────
  syncAgents(list, era) {
    const seen = new Set();
    for (const a of list) {
      seen.add(a.id);
      let v = this.agents.get(a.id);
      if (!v) {
        const villager = new Villager(a.look || {}, { era, job: a.job });
        villager.group.userData.agentId = a.id;
        villager.tx = a.x; villager.tz = a.z;
        villager.group.position.set(a.x, 0, a.z);
        villager.dir = a.dir || 0;
        villager.targetDir = a.dir || 0;
        villager.curDir = a.dir || 0;
        if (a.age < 16) villager.group.scale.setScalar(Math.max(0.42, 0.5 + a.age * 0.028));
        this.root.add(villager.group);
        this.agents.set(a.id, villager);
        v = villager;
      }
      v.tx = a.x; v.tz = a.z;
      v.targetDir = a.dir || 0;
      v.data = a;
      v.setEra(era);
      v.setJob(a.job);
      v.setWealth(a.money);
      const s = a.age < 16 ? Math.max(0.42, 0.5 + a.age * 0.028) : 1;
      v.group.scale.setScalar(s);
      v.setSelected(!!a.selected);
    }
    for (const [id, v] of this.agents) {
      if (!seen.has(id)) { this.root.remove(v.group); v.dispose(); this.agents.delete(id); }
    }
  }

  selectedAgentPos(id) {
    const v = this.agents.get(id);
    return v ? new THREE.Vector3(v.group.position.x, 1.4 * (v.group.scale.x || 1), v.group.position.z) : null;
  }

  agentScreenPositions(camera, width, height) {
    const out = [];
    for (const [id, v] of this.agents) {
      const p = v.group.position;
      this.temp.set(p.x, p.y + 1.0 * (v.group.scale.x || 1), p.z).project(camera);
      if (this.temp.z > 1) continue;
      out.push({ id, x: (this.temp.x * 0.5 + 0.5) * width, y: (-this.temp.y * 0.5 + 0.5) * height });
    }
    return out;
  }

  // ── 날씨·낮밤 ───────────────────────────────────────────────────────────
  initWeather() {
    const mk = (count, color, size, opacity) => {
      const pos = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 120;
        pos[i * 3 + 1] = Math.random() * 50;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 120;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const p = new THREE.Points(geo, new THREE.PointsMaterial({ color, size, transparent: true, opacity, depthWrite: false }));
      p.frustumCulled = false; p.visible = false;
      this.scene.add(p);
      return p;
    };
    const count = this.quality === 'low' ? 1200 : 2200;
    this.rain = mk(count, '#b9d5e8', 0.08, 0.5);
    this.snow = mk(Math.round(count * 0.7), '#f4f8ff', 0.13, 0.85);

    // 반딧불
    const n = 40;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * 6.28, r = 8 + Math.random() * 40;
      pos[i * 3] = Math.sin(ang) * r; pos[i * 3 + 1] = 0.8 + Math.random() * 2.2; pos[i * 3 + 2] = Math.cos(ang) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.fireflies = new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffe9a3', size: 0.22, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.fireflies.frustumCulled = false;
    this.scene.add(this.fireflies);
  }

  setWeather(w) {
    this.weather = w;
    if (this.rain) this.rain.visible = w === 'rain';
    if (this.snow) this.snow.visible = w === 'snow';
  }

  applyDayNight(hour, dt) {
    const t = ((hour % 24) + 24) % 24;
    const day = t >= 6 && t < 18.5;
    const sunT = Math.min(1, Math.max(0, (t - 6) / 12.5));
    const angle = Math.PI * 0.15 + sunT * Math.PI * 0.7;
    const sunX = Math.cos(angle) * 120;
    const sunY = Math.sin(angle) * 95;
    const sunZ = 55;
    this.sunLight.position.set(sunX, Math.max(4, sunY), sunZ);
    this.sunLight.target.position.set(0, 0, 0);
    this.sun.position.set(sunX, Math.max(-30, sunY), sunZ);
    this.moon.position.set(-sunX * 0.9, Math.max(10, -sunY * 0.8 + 30), -sunZ);
    this.sun.visible = sunY > -10;
    this.moon.visible = !day;

    // 낮/밤 보간
    let night = 0;
    if (t < 5.5 || t > 20.5) night = 1;
    else if (t < 7) night = 1 - (t - 5.5) / 1.5;
    else if (t > 18.5) night = (t - 18.5) / 2;
    this.night = night;

    const topDay = new THREE.Color('#5d86ab'), topNight = new THREE.Color('#0b1526');
    const botDay = new THREE.Color('#d6dfd8'), botNight = new THREE.Color('#1c2a3a');
    const top = topDay.clone().lerp(topNight, night);
    const bot = botDay.clone().lerp(botNight, night);
    const dusk = Math.max(0, 1 - Math.abs(t - 18.7) / 1.6) + Math.max(0, 1 - Math.abs(t - 6.1) / 1.4);
    top.lerp(new THREE.Color('#b86a4a'), Math.min(0.5, dusk * 0.5));
    bot.lerp(new THREE.Color('#e0a070'), Math.min(0.55, dusk * 0.55));
    this.sky.material.uniforms.top.value.copy(top);
    this.sky.material.uniforms.bottom.value.copy(bot);
    this.sky.material.uniforms.night.value = night;
    this.sky.material.uniforms.sunDir.value.set(sunX, sunY, sunZ).normalize();

    this.scene.fog.color.copy(bot).multiplyScalar(0.92);
    this.sunLight.intensity = (day ? 2.5 : 0.05) * (1 - night * 0.92);
    this.hemi.intensity = 0.9 - night * 0.62;
    this.ambient.intensity = 0.45 - night * 0.22;
    const wc = this.windowMats;
    const glow = night * 1.35;
    for (const m of wc) m.emissiveIntensity = glow;
    if (this.fireflies) this.fireflies.material.opacity = night * 0.9;

    // 구름 이동
    for (const c of this.clouds) {
      c.position.x += dt * c.userData.speed;
      if (c.position.x > 160) c.position.x = -160;
    }
    // 물결
    if (this.water) this.water.material.map.offset.y = (this.water.material.map.offset.y + dt * 0.01) % 1;
    if (this.campfire && this.campfire.userData.flame) {
      const f = this.campfire.userData.flame, f2 = this.campfire.userData.flame2;
      const s = 1 + Math.sin(this.time * 9) * 0.12 + Math.sin(this.time * 17) * 0.06;
      f.scale.set(s, 1 + Math.sin(this.time * 12) * 0.2, s);
      f2.scale.set(1 + Math.sin(this.time * 15 + 1) * 0.15, 1, 1);
      if (this.campfire.userData.fireLight) this.campfire.userData.fireLight.intensity = 1.2 + Math.sin(this.time * 11) * 0.35;
    }
  }

  tickVisual(dt, meta) {
    this.time += dt;
    this.era = meta.era;
    this.applyDayNight(meta.hour, dt);
    this.setWeather(meta.weather);

    // 주민 보간
    for (const [, v] of this.agents) {
      const dx = v.tx - v.group.position.x;
      const dz = v.tz - v.group.position.z;
      const dist = Math.hypot(dx, dz);
      const moving = dist > 0.02;
      const k = Math.min(1, dt * 9);
      v.group.position.x += dx * k;
      v.group.position.z += dz * k;
      const d = v.group.position;
      // 땅 높이 보정 없음 — 디오라마는 평지
      if (moving && dist > 0.6) v.targetDir = Math.atan2(dx, dz);
      const state = v.data ? v.data.kind : 'idle';
      const camD = Math.hypot(v.group.position.x - this.camTarget.x, v.group.position.z - this.camTarget.z);
      v.setLOD(camD > 30 ? 1 : 0);
      v.update(dt, state, moving && dist > 0.05, Math.min(24, dist / Math.max(0.001, dt)));
      // 걷기 속도에 맞춘 발놀림
      if (moving) v.phase += Math.min(20, dist * 6) * dt;
    }

    // 건물 등장 애니메이션
    for (const [, b] of this.buildings) {
      if (b.group.userData.pop != null && b.group.userData.pop < 1) {
        b.group.userData.pop = Math.min(1, b.group.userData.pop + dt * 2.4);
        const p = b.group.userData.pop;
        const e = 1 - Math.pow(1 - p, 3);
        b.group.scale.setScalar(0.86 + 0.14 * e);
        if (p >= 1) b.group.scale.setScalar(1);
      }
    }

    // 파티클
    if (this.weather === 'rain' && this.rain) {
      const pos = this.rain.geometry.attributes.position;
      const arr = pos.array;
      const cx = this.camTarget ? this.camTarget.x : 0, cz = this.camTarget ? this.camTarget.z : 0;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= dt * 26;
        arr[i] += dt * 3;
        if (arr[i + 1] < 0) {
          arr[i + 1] = 40;
          arr[i] = cx + (Math.random() - 0.5) * 90;
          arr[i + 2] = cz + (Math.random() - 0.5) * 90;
        }
      }
      pos.needsUpdate = true;
    }
    if (this.weather === 'snow' && this.snow) {
      const pos = this.snow.geometry.attributes.position;
      const arr = pos.array;
      const cx = this.camTarget ? this.camTarget.x : 0, cz = this.camTarget ? this.camTarget.z : 0;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= dt * 2.2;
        arr[i] += Math.sin(this.time + i) * dt * 0.6;
        if (arr[i + 1] < 0) { arr[i + 1] = 36; arr[i] = cx + (Math.random() - 0.5) * 90; arr[i + 2] = cz + (Math.random() - 0.5) * 90; }
      }
      pos.needsUpdate = true;
    }
    if (this.fireflies) this.fireflies.rotation.y += dt * 0.03;

    // 유적 빛
    for (const id in this.ruinGroups) {
      const g = this.ruinGroups[id];
      if (g.userData.glow) g.userData.glow.material.opacity = 0.5 + Math.sin(this.time * 2 + Number(id.slice(-1))) * 0.3;
    }
  }
}

function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
  });
}
