// 하늘 · 태양 · 달 · 별 · 날씨 · 구름 — 시간이 흐르면 빛과 공기가 바뀐다.
import * as THREE from './vendor/three.module.js';

export class Environment {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.hour = 9;
    this.weather = 'clear';

    // 하늘 돔
    this.skyUniforms = {
      top: { value: new THREE.Color('#6f93b8') },
      bottom: { value: new THREE.Color('#cfd8d8') },
      sunDir: { value: new THREE.Vector3(0.4, 0.7, 0.2) },
      sunColor: { value: new THREE.Color('#fff0d0') },
      night: { value: 0 },
    };
    const skyGeo = new THREE.SphereGeometry(420, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 top; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunColor; uniform float night;
        float hash(vec3 p){ p=fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        void main(){
          vec3 d = normalize(vDir);
          float t = pow(max(d.y*0.5+0.5,0.0), 1.35);
          vec3 col = mix(bottom, top, t);
          float sd = max(dot(d, normalize(sunDir)), 0.0);
          col += sunColor * pow(sd, 220.0) * 1.4;
          col += sunColor * pow(sd, 12.0) * 0.12;
          // 별
          vec3 sp = floor(d*260.0);
          float h = hash(sp);
          float star = smoothstep(0.9975, 1.0, h) * smoothstep(0.02, 0.25, d.y);
          col += vec3(star) * night;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      vertexShader: `
        varying vec3 vDir;
        void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    });
    this.sky = new THREE.Mesh(skyGeo, skyMat);
    this.sky.frustumCulled = false;
    scene.add(this.sky);

    // 태양/달
    this.sun = new THREE.Mesh(new THREE.SphereGeometry(7, 16, 12), new THREE.MeshBasicMaterial({ color: '#fff2cc' }));
    this.sun.frustumCulled = false;
    scene.add(this.sun);
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(5, 16, 12), new THREE.MeshBasicMaterial({ color: '#dfe6f2' }));
    this.moon.frustumCulled = false;
    scene.add(this.moon);

    this.hemi = new THREE.HemisphereLight('#d6e6f4', '#4a4030', 0.95);
    scene.add(this.hemi);
    this.sunLight = new THREE.DirectionalLight('#fff0d8', 2.6);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const cam = this.sunLight.shadow.camera;
    cam.near = 1; cam.far = 220; cam.left = -70; cam.right = 70; cam.top = 70; cam.bottom = -70;
    this.sunLight.shadow.bias = -0.0006;
    this.sunLight.shadow.normalBias = 0.03;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.moonLight = new THREE.DirectionalLight('#93a9cc', 0.0);
    scene.add(this.moonLight);

    this.ambient = new THREE.AmbientLight('#9db0c4', 0.45);
    scene.add(this.ambient);

    // 구름
    this.clouds = [];
    const cloudTex = this.makeCloudTexture();
    for (let i = 0; i < 26; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.5, depthWrite: false }));
      const s = 26 + Math.random() * 46;
      sp.scale.set(s, s * 0.45, 1);
      sp.position.set((Math.random() - 0.5) * 320, 46 + Math.random() * 30, (Math.random() - 0.5) * 320);
      sp.userData.speed = 0.4 + Math.random() * 1.1;
      scene.add(sp);
      this.clouds.push(sp);
    }

    // 비·눈 파티클
    const mk = (count, color, size, opacity) => {
      const pos = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 60;
        pos[i * 3 + 1] = Math.random() * 30;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 60;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const m = new THREE.PointsMaterial({ color, size, transparent: true, opacity, depthWrite: false });
      const p = new THREE.Points(g, m);
      p.frustumCulled = false;
      p.visible = false;
      scene.add(p);
      return p;
    };
    this.rain = mk(2600, '#b9d5e8', 0.075, 0.55);
    this.snow = mk(1600, '#f4f8ff', 0.11, 0.85);

    // 새
    this.birds = [];
    const birdMat = new THREE.MeshBasicMaterial({ color: '#2b2a28', side: THREE.DoubleSide });
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Group();
      const wingGeo = new THREE.PlaneGeometry(0.9, 0.25);
      const l = new THREE.Mesh(wingGeo, birdMat); l.position.x = -0.42;
      const r = new THREE.Mesh(wingGeo, birdMat); r.position.x = 0.42;
      b.add(l, r);
      b.userData = { l, r, angle: Math.random() * 6.28, radius: 28 + Math.random() * 40, h: 18 + Math.random() * 16, speed: 0.06 + Math.random() * 0.08, phase: Math.random() * 6.28 };
      scene.add(b);
      this.birds.push(b);
    }

    this.fogDay = new THREE.Color('#c3d2da');
    this.fogNight = new THREE.Color('#0b1119');
    this.fogDusk = new THREE.Color('#d8a882');
    scene.fog = new THREE.FogExp2('#c3d2da', 0.0042);
  }

  makeCloudTexture() {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 34, 4, 64, 34, 60);
    grd.addColorStop(0, 'rgba(255,255,255,.9)');
    grd.addColorStop(0.5, 'rgba(255,255,255,.45)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath(); g.ellipse(64, 34, 62, 26, 0, 0, 7); g.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  setTime(hour, minute, weather, season) {
    this.hour = hour + (minute || 0) / 60;
    this.weather = weather;
    const h = this.hour;
    const dayT = Math.max(0, Math.sin(((h - 6) / 12) * Math.PI));
    const dusk = Math.max(0, 1 - Math.abs(h - 6.5) / 2.2) + Math.max(0, 1 - Math.abs(h - 18) / 2.2);
    const night = 1 - Math.min(1, dayT * 3.2);
    this.skyUniforms.night.value = Math.max(0, night - 0.15);

    const skyTop = new THREE.Color().lerpColors(new THREE.Color('#0a1524'), new THREE.Color('#5d87b4'), dayT);
    const skyBottom = new THREE.Color().lerpColors(new THREE.Color('#141b26'), new THREE.Color('#cbd8da'), dayT);
    if (dusk > 0.1) {
      skyTop.lerp(new THREE.Color('#5b4a6b'), dusk * 0.45);
      skyBottom.lerp(new THREE.Color('#e7a06b'), dusk * 0.7);
    }
    if (this.weather === 'cloudy' || this.weather === 'rain' || this.weather === 'snow') {
      skyTop.lerp(new THREE.Color('#6b7783'), 0.45);
      skyBottom.lerp(new THREE.Color('#9aa4ab'), 0.5);
    }
    this.skyUniforms.top.value.copy(skyTop);
    this.skyUniforms.bottom.value.copy(skyBottom);

    const ang = ((h - 6) / 12) * Math.PI;
    const sunPos = new THREE.Vector3(Math.cos(ang) * 160, Math.sin(ang) * 140, -50);
    this.sun.position.copy(sunPos);
    this.sun.visible = dayT > 0.01;
    this.moon.position.set(-Math.cos(ang) * 150, -Math.sin(ang) * 120 + 30, 60);
    this.moon.visible = dayT < 0.18;

    this.sunBase = sunPos.clone().normalize().multiplyScalar(80);
    this.sunBase.y = Math.max(30, this.sunBase.y);
    this.sunLight.position.copy(this.sunBase);
    this.sunLight.target.position.set(0, 0, 0);
    const warm = new THREE.Color('#ffd9a8');
    const noon = new THREE.Color('#fff6e6');
    this.sunLight.color.copy(noon).lerp(warm, Math.min(1, dusk));
    this.sunLight.intensity = dayT * (this.weather === 'rain' || this.weather === 'snow' ? 1.5 : 3.1);
    this.sunLight.castShadow = dayT > 0.08;

    this.moonLight.intensity = night * 1.15;
    this.hemi.intensity = 0.42 + dayT * 0.75;
    this.hemi.color.setHSL(0.58, 0.25, 0.55 + dayT * 0.25);
    this.ambient.intensity = 0.22 + dayT * 0.42;
    this.ambient.color.set(dayT > 0.2 ? '#a9bccb' : '#546a8a');
    this.skyUniforms.sunDir.value.copy(sunPos).normalize();
    this.skyUniforms.sunColor.value.copy(this.sunLight.color);

    const fogC = new THREE.Color().lerpColors(this.fogNight, this.fogDay, dayT);
    if (dusk > 0.15) fogC.lerp(this.fogDusk, dusk * 0.5);
    if (this.weather === 'rain') fogC.lerp(new THREE.Color('#7d8b95'), 0.45);
    if (this.weather === 'snow') fogC.lerp(new THREE.Color('#cfd9df'), 0.5);
    this.scene.fog.color.copy(fogC);
    this.scene.fog.density = (this.weather === 'fog' ? 0.02 : this.weather === 'rain' ? 0.008 : this.weather === 'snow' ? 0.009 : 0.0034) + night * 0.004;
    this.renderer.setClearColor(fogC);

    for (const c of this.clouds) {
      c.material.color.copy(new THREE.Color('#ffffff')).lerp(new THREE.Color('#5d6875'), night * 0.8);
      c.material.opacity = 0.18 + dayT * 0.42;
    }
    this.rain.visible = this.weather === 'rain';
    this.snow.visible = this.weather === 'snow';
    this.season = season || 'autumn';
  }

  update(dt, camera, px, pz) {
    // 구름 이동
    for (const c of this.clouds) {
      c.position.x += c.userData.speed * dt * 1.6;
      if (c.position.x > 190) c.position.x = -190;
    }
    // 새
    for (const b of this.birds) {
      const u = b.userData;
      u.angle += u.speed * dt;
      b.position.set(Math.cos(u.angle) * u.radius + px * 0.2, u.h + Math.sin(u.angle * 2.3) * 1.2, Math.sin(u.angle) * u.radius + pz * 0.2);
      b.rotation.y = -u.angle + Math.PI / 2;
      const flap = Math.sin(performance.now() * 0.008 + u.phase) * 0.5;
      u.l.rotation.z = flap; u.r.rotation.z = -flap;
    }
    // 파티클은 플레이어 주변으로 따라온다
    const follow = (pts, dy, spread, drift) => {
      const p = pts.geometry.attributes.position;
      const arr = p.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= dy * dt;
        arr[i] += drift * dt;
        if (arr[i + 1] < 0) { arr[i + 1] = 26 + Math.random() * 6; arr[i] = (Math.random() - 0.5) * spread; arr[i + 2] = (Math.random() - 0.5) * spread; }
        if (Math.abs(arr[i]) > spread / 2) arr[i] = (Math.random() - 0.5) * spread;
      }
      p.needsUpdate = true;
      pts.position.set(px, 0, pz);
    };
    if (this.rain.visible) follow(this.rain, 26, 60, 1.2);
    if (this.snow.visible) follow(this.snow, 3.2, 60, 0.5);
    this.sunLight.target.position.set(px, 0, pz);
    if (this.sunBase) this.sunLight.position.set(px + this.sunBase.x, this.sunBase.y, pz + this.sunBase.z);
  }
}
