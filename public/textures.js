// 절차적 텍스처 — 외부 이미지 없이도 나무·돌·기와·물이 제 질감을 갖게 한다.
import * as THREE from './vendor/three.module.js';

const cache = new Map();
const canvasTex = (key, w, h, draw, repeat = [1, 1]) => {
  const ck = key + '|' + repeat.join('x');
  if (cache.has(ck)) return cache.get(ck);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache.set(ck, t);
  return t;
};

const noise = (g, w, h, n, alpha, colors) => {
  for (let i = 0; i < n; i++) {
    g.globalAlpha = alpha * (0.4 + Math.random() * 0.6);
    g.fillStyle = colors[(Math.random() * colors.length) | 0];
    const r = 0.6 + Math.random() * 2.4;
    g.fillRect(Math.random() * w, Math.random() * h, r, r);
  }
  g.globalAlpha = 1;
};

export const textures = {
  grass: (rep = 32) => canvasTex('grass', 256, 256, (g, w, h) => {
    g.fillStyle = '#4d6b3c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      g.strokeStyle = ['#5d7f45', '#415d33', '#6b8e4e', '#37502a', '#74954f'][(Math.random() * 5) | 0];
      g.lineWidth = 1;
      const x = Math.random() * w, y = Math.random() * h;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 3, y - 2 - Math.random() * 4); g.stroke();
    }
    for (let i = 0; i < 24; i++) {
      g.fillStyle = ['#587a42', '#6d8a50', '#3f5a31'][(Math.random() * 3) | 0];
      g.globalAlpha = 0.25;
      g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 12 + Math.random() * 26, 8 + Math.random() * 18, Math.random() * 3, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }, [rep, rep]),

  snow: (rep = 24) => canvasTex('snow', 256, 256, (g, w, h) => {
    g.fillStyle = '#dfe6e6'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 700, 0.35, ['#eef4f4', '#cbd6d8', '#ffffff']);
  }, [rep, rep]),

  cobble: (rep = [1, 1]) => canvasTex('cobble', 512, 512, (g, w, h) => {
    g.fillStyle = '#5b5a55'; g.fillRect(0, 0, w, h);
    const cell = 42;
    for (let y = -cell; y < h + cell; y += cell) {
      for (let x = -cell; x < w + cell; x += cell) {
        const ox = (Math.random() - 0.5) * 8, oy = (Math.random() - 0.5) * 8;
        const rw = cell * (0.72 + Math.random() * 0.2), rh = cell * (0.62 + Math.random() * 0.2);
        g.fillStyle = ['#7b7871', '#8a877e', '#6e6b64', '#949087', '#75726a'][(Math.random() * 5) | 0];
        g.beginPath();
        const cx = x + ox, cy = y + oy;
        g.roundRect(cx, cy, rw, rh, 6);
        g.fill();
        g.fillStyle = '#00000018'; g.beginPath(); g.roundRect(cx + 2, cy + rh - 3, rw - 4, 3, 2); g.fill();
        g.fillStyle = '#ffffff18'; g.beginPath(); g.roundRect(cx + 2, cy + 1, rw - 6, 3, 2); g.fill();
      }
    }
    noise(g, w, h, 1200, 0.25, ['#5f5c55', '#8f8c84', '#4d4a45']);
  }, rep),

  dirt: (rep = [1, 1]) => canvasTex('dirt', 256, 256, (g, w, h) => {
    g.fillStyle = '#7a6547'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 900, 0.4, ['#6b5639', '#8a7552', '#5f4a30', '#967f5c']);
  }, rep),

  wood: (rep = [1, 1]) => canvasTex('wood', 256, 256, (g, w, h) => {
    g.fillStyle = '#7a5233'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) {
      g.fillStyle = ['#845a39', '#6f4a2c', '#8d613d', '#7b5333'][(Math.random() * 4) | 0];
      g.fillRect(x, 0, 31, h);
      g.fillStyle = '#00000030'; g.fillRect(x + 30, 0, 2, h);
      g.fillStyle = '#ffffff12'; g.fillRect(x + 2, 0, 1, h);
    }
    for (let i = 0; i < 90; i++) {
      g.strokeStyle = '#00000018'; g.lineWidth = 1;
      const x = Math.random() * w, y = Math.random() * h;
      g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 3, y + 8, x - 3, y + 18, x + 1, y + 26); g.stroke();
    }
    noise(g, w, h, 300, 0.15, ['#5d3e25', '#96704b']);
  }, rep),

  plank: (rep = [1, 1]) => canvasTex('plank', 256, 256, (g, w, h) => {
    g.fillStyle = '#a5794a'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      g.fillStyle = ['#b08452', '#9b6f42', '#a97b4a', '#c0925c'][(Math.random() * 4) | 0];
      g.fillRect(0, y, w, 31);
      g.fillStyle = '#0000002a'; g.fillRect(0, y + 30, w, 2);
    }
    for (let i = 0; i < 120; i++) {
      g.strokeStyle = '#00000012'; g.lineWidth = 1;
      const y = Math.random() * h, x = Math.random() * w;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 10 + Math.random() * 30, y + (Math.random() - 0.5) * 2); g.stroke();
    }
  }, rep),

  plaster: (rep = [1, 1]) => canvasTex('plaster', 256, 256, (g, w, h) => {
    g.fillStyle = '#d6c9b1'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 1300, 0.18, ['#c8b99f', '#e2d6c0', '#bdae95', '#eee4d2']);
    for (let i = 0; i < 8; i++) {
      g.globalAlpha = 0.08; g.fillStyle = '#6a5d49';
      g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 14 + Math.random() * 30, 10 + Math.random() * 22, Math.random() * 3, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }, rep),

  stone: (rep = [1, 1]) => canvasTex('stone', 256, 256, (g, w, h) => {
    g.fillStyle = '#6f6a60'; g.fillRect(0, 0, w, h);
    const bh = 32, bw = 64;
    for (let y = 0; y < h; y += bh) {
      const off = (y / bh) % 2 ? bw / 2 : 0;
      for (let x = -bw; x < w + bw; x += bw) {
        const c = ['#8b8578', '#79746a', '#958e80', '#6d685f', '#827c70'][(Math.random() * 5) | 0];
        g.fillStyle = c;
        g.fillRect(x + off + 2, y + 2, bw - 4, bh - 4);
        g.fillStyle = '#ffffff10'; g.fillRect(x + off + 3, y + 3, bw - 6, 2);
        g.fillStyle = '#00000022'; g.fillRect(x + off + 3, y + bh - 5, bw - 6, 2);
      }
    }
    noise(g, w, h, 700, 0.2, ['#5d5950', '#9a9487']);
  }, rep),

  roof: (color = '#7a3b34', rep = [1, 1]) => canvasTex('roof' + color, 256, 256, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    const rowH = 26;
    for (let y = 0; y < h + rowH; y += rowH) {
      const off = (y / rowH) % 2 ? 12 : 0;
      for (let x = -24; x < w + 24; x += 24) {
        g.fillStyle = 'rgba(0,0,0,.20)';
        g.beginPath(); g.roundRect(x + off, y, 22, rowH - 2, 5); g.fill();
        g.fillStyle = 'rgba(255,255,255,.07)';
        g.beginPath(); g.roundRect(x + off + 1, y + 1, 20, rowH - 6, 5); g.fill();
      }
      g.fillStyle = 'rgba(0,0,0,.30)'; g.fillRect(0, y + rowH - 3, w, 3);
    }
    noise(g, w, h, 500, 0.15, ['#00000040', '#ffffff18']);
  }, rep),

  thatch: (rep = [1, 1]) => canvasTex('thatch', 256, 256, (g, w, h) => {
    g.fillStyle = '#9b7a43'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2400; i++) {
      g.strokeStyle = ['#b08b4d', '#84652f', '#c3a063', '#72562a'][(Math.random() * 4) | 0];
      g.lineWidth = 1;
      const x = Math.random() * w, y = Math.random() * h;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 4, y + 3 + Math.random() * 6); g.stroke();
    }
  }, rep),

  water: () => canvasTex('water', 256, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#3f6d7d'); grd.addColorStop(0.5, '#4f8496'); grd.addColorStop(1, '#37616f');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      g.strokeStyle = `rgba(200,235,240,${0.05 + Math.random() * 0.1})`;
      g.lineWidth = 1 + Math.random();
      const y = Math.random() * h;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * 0.05 + i) * 2);
      g.stroke();
    }
  }),

  cloth: (c1 = '#8c3f3a', c2 = '#e6dcc8') => canvasTex('cloth' + c1 + c2, 128, 128, (g, w, h) => {
    g.fillStyle = c2; g.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 32) { g.fillStyle = c1; g.fillRect(i, 0, 16, h); }
    g.fillStyle = '#00000015';
    for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
  }, [2, 1]),

  paper: () => canvasTex('paper', 256, 256, (g, w, h) => {
    g.fillStyle = '#e8dfc8'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 500, 0.12, ['#d8cdb2', '#f2ead6', '#c9bfa6']);
    g.strokeStyle = '#8a7c62'; g.lineWidth = 1;
    for (let i = 0; i < 14; i++) { g.beginPath(); g.moveTo(20, 30 + i * 15); g.lineTo(w - 20, 30 + i * 15); g.globalAlpha = 0.25; g.stroke(); }
    g.globalAlpha = 1;
  }),

  metal: () => canvasTex('metal', 128, 128, (g, w, h) => {
    g.fillStyle = '#8b919a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 220; i++) {
      g.strokeStyle = Math.random() < 0.5 ? '#ffffff18' : '#00000020';
      const y = Math.random() * h;
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + (Math.random() - 0.5) * 4); g.stroke();
    }
  }),

  leaves: () => canvasTex('leaves', 128, 128, (g, w, h) => {
    g.fillStyle = '#3f6a34'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = ['#4c7d3c', '#35592c', '#5d8f47', '#2c4a25'][(Math.random() * 4) | 0];
      g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 2 + Math.random() * 5, 0, 7); g.fill();
    }
  }),
};

// 간판·게시판 글자는 캔버스에 직접 쓴다.
export function textTexture(text, opts = {}) {
  const w = opts.w || 512, h = opts.h || 128;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = opts.bg || '#3a2a1c';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = opts.border || '#c9a86a';
  g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
  g.fillStyle = opts.color || '#f0dfb8';
  g.font = `${opts.weight || 600} ${opts.size || 56}px "Noto Sans CJK KR", "Malgun Gothic", sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function paperTexture(title, lines) {
  const w = 512, h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#e9e0c8'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#c9bda0'; g.lineWidth = 2; g.strokeRect(14, 14, w - 28, h - 28);
  g.fillStyle = '#3a3020';
  g.font = '700 44px "Noto Sans CJK KR", sans-serif';
  g.textAlign = 'center';
  g.fillText(title, w / 2, 80);
  g.strokeStyle = '#8a7a5a'; g.beginPath(); g.moveTo(60, 104); g.lineTo(w - 60, 104); g.stroke();
  g.textAlign = 'left'; g.font = '28px "Noto Sans CJK KR", sans-serif'; g.fillStyle = '#4a3f2c';
  lines.forEach((ln, i) => g.fillText(ln, 54, 160 + i * 42));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
