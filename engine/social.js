'use strict';
// 사회 — 기억 · 소문 · 관계 · 대화. 주민은 자기가 실제로 본 것만 말한다.
const { JOBS, ITEMS } = require('./defs');

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

class Social {
  constructor(world) { this.world = world; }

  remember(npc, mem) {
    npc.memory.push({ day: this.world.time.day, hour: this.world.time.hour, ...mem });
    if (npc.memory.length > 18) npc.memory.shift();
  }

  // 목격자가 다른 주민에게 소문을 옮긴다.
  transfer(from, to) {
    if (!from.known || !Object.keys(from.known).length) return;
    const chance = 0.35 + from.traits.sociability * 0.45;
    for (const [id, r] of Object.entries(from.known)) {
      if (to.known[id]) continue;
      if (Math.random() > chance) continue;
      to.known[id] = { ...r, learnedDay: this.world.time.day, from: from.name };
      this.remember(to, { type: 'rumor', text: r.text, about: r.about });
      break;
    }
  }

  hearRumor(world, npc, rumor) {
    npc.known[rumor.id] = rumor;
    this.remember(npc, { type: 'rumor', text: rumor.text, about: rumor.about });
  }

  // 플레이어와의 대화
  talk(player, npc, topic) {
    const world = this.world;
    const key = 'p:' + player.id;
    let rel = npc.relations[key] || 0;
    const hour = world.time.hour;
    const lines = [];
    const name = player.name;

    const greeting = (() => {
      if (rel > 50) return [`${name}, 또 봤네!`, `어서 와, ${name}.`];
      if (rel < -25) return [`...뭐야, 너였어.`, `할 말 있으면 빨리 해.`];
      if (hour < 11) return ['좋은 아침이야.', '일찍부터 다니네?'];
      if (hour >= 21) return ['밤늦게 무슨 일이야?', '이 시간엔 다들 들어갔어.'];
      return ['안녕, 무슨 일이야?', '어, 반가워.', '새로 온 사람이지?'];
    })();
    lines.push(greeting[Math.floor(Math.random() * greeting.length)]);

    if (topic === 'work' && npc.job !== 'idle') {
      const job = JOBS[npc.job];
      const skill = npc.skills[job.skill] || 0;
      const workLine = [
        `난 ${job.name}야. ${job.desc}`,
        `${job.name} 일은 ${skill > 4 ? '이제 제법 손에 익었어' : '아직 배우는 중이야'}.`,
        `요즘 ${job.name} 일이 ${hour < 12 ? '바빠' : '좀 한산해'}.`,
      ];
      lines.push(workLine[Math.floor(Math.random() * workLine.length)]);
      if (npc.shopId) lines.push(`물건 필요하면 우리 가게로 와.`);
    } else if (topic === 'rumor') {
      const known = Object.values(npc.known || {}).filter((r) => r.kind === 'theft');
      if (known.length) {
        const r = known[known.length - 1];
        lines.push(r.about === player.name ? `...요즘 네 소문이 좀 돌아. 조심하는 게 좋아.` : `${r.text}`);
      } else {
        lines.push(['소문? 글쎄, 요즘 별일 없었는데.', '아무 말도 못 들었어. 왜, 무슨 일 있어?', '우물가 얘기 말이야? 아니면... 그 얘기?'][Math.floor(Math.random() * 3)]);
      }
    } else if (topic === 'town') {
      const news = world.news[0];
      if (news) lines.push(`${news.title} — ${news.text}`);
      else lines.push('마을은 조용해. 지금은 별일 없어.');
      if (world.weather !== 'clear') lines.push(`오늘 ${world.weather === 'rain' ? '비가 와서' : world.weather === 'snow' ? '눈이 와서' : '구름이 많아서'} 일하기가 그래.`);
    } else if (topic === 'help') {
      lines.push('일자리는 시청 게시판에 붙어 있어.');
      if (npc.job === 'guard') lines.push('칼 들고 다니는 사람 조심하고. 요즘 순찰 늘렸어.');
    }

    // 플레이어가 쫓기는 중이면 반응
    if (player.wanted > 0 && npc.traits.caution > 0.4) {
      lines.push('...경비들이 널 찾던데. 나한테 말 걸지 마.');
      rel -= 4;
    }
    if (player.titles.length && rel > 30) {
      lines.push(`소문 들었어. ${player.title ? `'${player.title}'` : '요즘 유명한 사람'}이라며?`);
    }
    if (npc.memory.length && Math.random() < 0.3) {
      const m = npc.memory[npc.memory.length - 1];
      if (m.type === 'gift') lines.push(`전에 준 ${m.text} 잘 쓰고 있어. 고마워.`);
    }

    rel = clamp(rel + 2 + Math.round((npc.traits.sociability || 0) * 2), -100, 100);
    npc.relations[key] = rel;
    player.stat.talks++;
    npc.stat.talks++;
    player.skills.speech = (player.skills.speech || 0) + 0.35;
    npc.needs.social = clamp(npc.needs.social - 15, 0, 100);
    this.remember(npc, { type: 'talk', text: `${name}와 이야기했다.`, about: name });
    if (player.stat.talks === 20) world.awardTitle(player, 'storyteller');
    if (rel >= 60) this.checkFriendTitle(player, npc);
    if (Math.random() < 0.35) {
      world.say({ npc: npc.id, name: npc.name, text: lines[lines.length - 1], x: npc.x, z: npc.z, kind: 'talk' });
    }
    return { ok: true, lines, relation: rel, npc: { id: npc.id, name: npc.name, jobName: npc.jobName } };
  }

  checkFriendTitle(player, npc) {
    const friends = (this.world.npcs || []).filter((n) => (n.relations['p:' + player.id] || 0) >= 60).length;
    if (friends >= 5) this.world.awardTitle(player, 'everyone_friend');
  }

  gift(player, npc, item) {
    if (!player.inv[item]) return { ok: false, msg: '그런 물건이 없다.' };
    const value = (ITEMS[item] && ITEMS[item].base) || 10;
    player.removeItem(item, 1);
    const key = 'p:' + player.id;
    npc.relations[key] = clamp((npc.relations[key] || 0) + 6 + Math.min(14, value / 12), -100, 100);
    npc.needs.social = clamp(npc.needs.social - 20, 0, 100);
    player.stat.gifts++;
    this.remember(npc, { type: 'gift', text: ITEMS[item].name, about: player.name });
    if (player.stat.gifts >= 5) this.world.awardTitle(player, 'nameless_giver');
    const thanks = value > 80
      ? '이런 걸 나한테 줘도 돼? 고맙다, 진짜로.'
      : value > 30 ? '고마워. 잘 쓸게.' : '어? 고마워.';
    return { ok: true, msg: `${npc.name}에게 ${ITEMS[item].name}을(를) 주었다. ${thanks}`, lines: [thanks] };
  }
}

module.exports = { Social };
