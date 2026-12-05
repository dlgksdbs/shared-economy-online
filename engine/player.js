'use strict';
const { TITLES, JOBS, HIDDEN_JOBS, ITEMS } = require('./defs');

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

class Player {
  constructor(world, opts) {
    this.world = world;
    this.id = opts.id;
    this.token = opts.token;
    this.name = (opts.name || '나그네').slice(0, 12);
    this.kind = opts.kind || 'human';
    this.online = true;
    this.createdAt = Date.now();
    this.lastSeen = Date.now();
    const sp = world.layout.spawn;
    this.x = opts.x ?? sp.x;
    this.z = opts.z ?? sp.z;
    this.yaw = opts.yaw ?? sp.yaw;
    this.pitch = 0;
    this.money = opts.money ?? 160;
    this.bank = opts.bank ?? 0;
    this.hunger = opts.hunger ?? 10;
    this.energy = opts.energy ?? 90;
    this.reputation = opts.reputation ?? 50;
    this.wanted = opts.wanted ?? 0;
    this.wantedUntil = 0;
    this.inv = opts.inv || { bread: 2, torch: 2, fishingrod: 1, lockpick: 1 };
    this.skills = opts.skills || { farming: 0, mining: 0, woodcutting: 0, fishing: 0, smithing: 0, cooking: 0, trading: 0, carpentry: 0, alchemy: 0, speech: 0, stealth: 0 };
    this.stat = opts.stat || { buys: 0, sells: 0, crafts: 0, harvest: 0, steals: 0, stealFails: 0, fishes: 0, talks: 0, gifts: 0, crimesSeen: 0, caught: 0, worked: 0, discoveries: 0, crafted: 0, playedMin: 0 };
    this.job = opts.job || null;
    this.title = opts.title || null;
    this.titles = opts.titles || [];
    this.hiddenJobs = opts.hiddenJobs || [];
    this.discovered = opts.discovered || [];
    this.harvest = opts.harvest || 0;
    this.craftCount = opts.craftCount || 0;
    this.stealSuccess = opts.stealSuccess || 0;
    this.fishCount = opts.fishCount || 0;
    this.talkedNpc = new Set(opts.talkedNpc || []);
    this.building = null;
    this.actionAt = {};
    this.lastAction = null;
    this.away = false;
    this.flags = opts.flags || {};
    this.rev = 0;
  }

  addItem(item, qty = 1) {
    this.inv[item] = (this.inv[item] || 0) + qty;
  }
  removeItem(item, qty = 1) {
    if (!this.inv[item]) return false;
    this.inv[item] -= qty;
    if (this.inv[item] <= 0) delete this.inv[item];
    return true;
  }
  itemCount(item) { return this.inv[item] || 0; }
  totalItems() { return Object.values(this.inv).reduce((a, b) => a + b, 0); }

  buffSum(type) {
    let s = 0;
    for (const id of this.titles) {
      const t = TITLES[id];
      if (t && t.buff && t.buff.type === type) s += t.buff.value;
    }
    return s;
  }

  skill(name) { return this.skills[name] || 0; }
  addSkill(name, v) { this.skills[name] = Math.round(((this.skills[name] || 0) + v) * 10) / 10; }

  cooldown(key) { return this.actionAt[key] || 0; }
  setCooldown(key, ms) { this.actionAt[key] = Date.now() + ms; }
  ready(key) { return Date.now() >= this.cooldown(key); }

  addReputation(v) {
    this.reputation = clamp(this.reputation + v, 0, 100);
  }

  serial() {
    return {
      id: this.id, token: this.token, name: this.name, x: this.x, z: this.z, yaw: this.yaw,
      money: this.money, bank: this.bank, hunger: this.hunger, energy: this.energy,
      reputation: this.reputation, wanted: this.wanted, inv: this.inv, skills: this.skills,
      stat: this.stat, job: this.job, title: this.title, titles: this.titles,
      hiddenJobs: this.hiddenJobs, discovered: this.discovered, harvest: this.harvest,
      craftCount: this.craftCount, stealSuccess: this.stealSuccess, fishCount: this.fishCount,
      talkedNpc: [...this.talkedNpc], flags: this.flags, createdAt: this.createdAt,
    };
  }

  snapshot(you) {
    const o = {
      id: this.id, name: this.name, x: +this.x.toFixed(2), z: +this.z.toFixed(2),
      yaw: +this.yaw.toFixed(3), money: this.money, hunger: Math.round(this.hunger),
      energy: Math.round(this.energy), wanted: this.wanted, job: this.job,
      jobName: this.job ? (JOBS[this.job] ? JOBS[this.job].name : this.job) : null,
      title: this.title, titles: this.titles, reputation: Math.round(this.reputation),
      kind: this.kind, online: this.online,
    };
    if (you) {
      Object.assign(o, {
        inv: this.inv, skills: this.skills, stat: this.stat, hiddenJobs: this.hiddenJobs,
        discovered: this.discovered, bank: this.bank, pitch: this.pitch, building: this.building,
        xp: { next: this.nextSkillXp ? this.nextSkillXp() : null },
      });
    }
    return o;
  }
}

class PlayerManager {
  constructor(world) {
    this.world = world;
    this.byToken = new Map();
    this.byId = new Map();
    this.seq = 1;
  }
  get(id) { return this.byId.get(id); }
  getByToken(token) { return this.byToken.get(token); }
  create(token, name) {
    let p = this.byToken.get(token);
    if (p) {
      p.online = true; p.away = false; p.lastSeen = Date.now();
      if (name) p.name = name.slice(0, 12);
      return p;
    }
    const id = 'p' + (this.seq++);
    p = new Player(this.world, { id, token, name });
    this.byToken.set(token, p);
    this.byId.set(id, p);
    this.world.players.set(id, p);
    return p;
  }
  restore(list) {
    for (const d of list || []) {
      const p = new Player(this.world, { ...d, online: false });
      p.away = true;
      this.byToken.set(p.token, p);
      this.byId.set(p.id, p);
      this.world.players.set(p.id, p);
      const n = parseInt(String(p.id).replace(/\D/g, ''), 10);
      if (n >= this.seq) this.seq = n + 1;
    }
  }
  serialize() {
    return [...this.byId.values()].map((p) => p.serial());
  }
}

module.exports = { Player, PlayerManager };
