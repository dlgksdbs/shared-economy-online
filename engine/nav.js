'use strict';
// 격자 A* 길찾기 — 주민이 벽을 뚫지 않고 건물 안까지 걸어간다.
class NavGrid {
  constructor(layout, cell = 1.0) {
    this.cell = cell;
    this.minX = -100; this.minZ = -100;
    this.w = 200; this.h = 200;
    this.blocked = new Uint8Array(this.w * this.h);
    this.buildFrom(layout.colliders);
  }

  idx(cx, cz) { return cz * this.w + cx; }
  toCell(x, z) {
    return [Math.floor((x - this.minX) / this.cell), Math.floor((z - this.minZ) / this.cell)];
  }
  toWorld(cx, cz) {
    return [this.minX + (cx + 0.5) * this.cell, this.minZ + (cz + 0.5) * this.cell];
  }
  inside(cx, cz) { return cx >= 0 && cz >= 0 && cx < this.w && cz < this.h; }
  isBlockedWorld(x, z) {
    const [cx, cz] = this.toCell(x, z);
    if (!this.inside(cx, cz)) return true;
    return this.blocked[this.idx(cx, cz)] === 1;
  }

  buildFrom(colliders) {
    const pad = 0.45;
    for (const c of colliders) {
      const x0 = c.x - c.w / 2 - pad, x1 = c.x + c.w / 2 + pad;
      const z0 = c.z - c.d / 2 - pad, z1 = c.z + c.d / 2 + pad;
      const [cx0, cz0] = this.toCell(x0, z0);
      const [cx1, cz1] = this.toCell(x1, z1);
      for (let cz = Math.max(0, cz0); cz <= Math.min(this.h - 1, cz1); cz++) {
        for (let cx = Math.max(0, cx0); cx <= Math.min(this.w - 1, cx1); cx++) {
          // 셀의 중심이 실제로 막힌 영역 안에 있을 때만 막는다 (문틈이 1칸은 남는다)
          const wx = this.minX + (cx + 0.5) * this.cell;
          const wz = this.minZ + (cz + 0.5) * this.cell;
          if (wx > x0 && wx < x1 && wz > z0 && wz < z1) this.blocked[this.idx(cx, cz)] = 1;
        }
      }
    }
    // 마을 경계 밖은 막는다
    for (let cz = 0; cz < this.h; cz++) {
      for (let cx = 0; cx < this.w; cx++) {
        const x = this.minX + cx, z = this.minZ + cz;
        if (x < -86 || x > 86 || z < -70 || z > 82) this.blocked[this.idx(cx, cz)] = 1;
      }
    }
  }

  nearestFree(cx, cz, maxR = 8) {
    if (this.inside(cx, cz) && !this.blocked[this.idx(cx, cz)]) return [cx, cz];
    for (let r = 1; r <= maxR; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const nx = cx + dx, nz = cz + dz;
          if (this.inside(nx, nz) && !this.blocked[this.idx(nx, nz)]) return [nx, nz];
        }
      }
    }
    return null;
  }

  findPath(x0, z0, x1, z1) {
    let [sx, sz] = this.toCell(x0, z0);
    let [gx, gz] = this.toCell(x1, z1);
    const s = this.nearestFree(sx, sz, 10), g = this.nearestFree(gx, gz, 14);
    if (!s || !g) return null;
    [sx, sz] = s; [gx, gz] = g;
    const W = this.w, H = this.h, blocked = this.blocked;
    const start = sz * W + sx, goal = gz * W + gx;
    if (start === goal) return [{ x: +x1.toFixed(2), z: +z1.toFixed(2) }];
    const open = [start];
    const openSet = new Set([start]);
    const came = new Map();
    const gScore = new Map([[start, 0]]);
    const hScore = (i) => {
      const cx = i % W, cz = (i / W) | 0;
      return (Math.abs(cx - gx) + Math.abs(cz - gz)) * 1.0;
    };
    const fScore = new Map([[start, hScore(start)]]);
    let guard = 0;
    while (open.length && guard++ < 60000) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if ((fScore.get(open[i]) || 1e9) < (fScore.get(open[bi]) || 1e9)) bi = i;
      const cur = open.splice(bi, 1)[0];
      openSet.delete(cur);
      if (cur === goal) {
        const out = [];
        let n = cur;
        while (n !== start) {
          const cx = n % W, cz = (n / W) | 0;
          const [wx, wz] = this.toWorld(cx, cz);
          out.push({ x: wx, z: wz });
          n = came.get(n);
          if (n == null) break;
        }
        out.reverse();
        // 마지막 목표는 실제 좌표로 보정
        out.push({ x: +x1.toFixed(2), z: +z1.toFixed(2) });
        return this.smooth(out, x0, z0);
      }
      const cx = cur % W, cz = (cur / W) | 0;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const nx = cx + dx, nz = cz + dz;
          if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
          const ni = nz * W + nx;
          if (blocked[ni]) continue;
          if (dx && dz) { // 대각선은 모서리 통과 금지
            if (blocked[cz * W + nx] || blocked[nz * W + cx]) continue;
          }
          const step = (dx && dz) ? 1.4142 : 1.0;
          const ng = (gScore.get(cur) || 0) + step;
          if (ng < (gScore.get(ni) ?? 1e9)) {
            came.set(ni, cur);
            gScore.set(ni, ng);
            fScore.set(ni, ng + hScore(ni));
            if (!openSet.has(ni)) { open.push(ni); openSet.add(ni); }
          }
        }
      }
    }
    return null;
  }

  // 시야가 트인 지점은 건너뛰어 경로를 부드럽게 만든다.
  smooth(path, x0, z0) {
    if (path.length < 3) return path;
    const out = [];
    let px = x0, pz = z0, i = 0;
    while (i < path.length) {
      let j = path.length - 1;
      for (; j > i; j--) {
        if (this.lineFree(px, pz, path[j].x, path[j].z)) break;
      }
      out.push(path[j]);
      px = path[j].x; pz = path[j].z;
      i = j + 1;
    }
    return out;
  }

  lineFree(x0, z0, x1, z1) {
    const dx = x1 - x0, dz = z1 - z0;
    const dist = Math.hypot(dx, dz);
    const steps = Math.ceil(dist / 0.35);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.isBlockedWorld(x0 + dx * t, z0 + dz * t)) return false;
    }
    return true;
  }
}

module.exports = { NavGrid };
