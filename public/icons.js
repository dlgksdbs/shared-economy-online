'use strict';
/* ─────────────────────────────────────────────────────────────
   AURELIA — 전용 SVG 아이콘 세트
   기초 재료 44종(T6·T7 재료 포함) · 완제품 34종 · UI 아이콘.
   각 아이콘은 다색 그라데이션 · 유리 광택 · 입체 음영 · 스페큘러 하이라이트로
   그려지고, 전설·신화급 완제품은 바깥 후광(aura)까지 포함한다.
   ───────────────────────────────────────────────────────────── */
(function () {
  const V = '0 0 48 48';

  const stops = (list) => list.map((s) =>
    `<stop offset="${s[0]}" stop-color="${s[1]}"${s[2] != null ? ` stop-opacity="${s[2]}"` : ''}/>`).join('');
  const L = (id, list, x1 = 0, y1 = 0, x2 = 0, y2 = 1) =>
    `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops(list)}</linearGradient>`;
  const R = (id, list, cx = 0.34, cy = 0.26, r = 0.8) =>
    `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stops(list)}</radialGradient>`;

  // 공통 조명 — 위에서 내려오는 하이라이트, 아래로 떨어지는 음영, 좌상단 광택
  const common = (k) => [
    R(`${k}-gloss`, [[0, '#ffffff', 0.92], [0.48, '#ffffff', 0.26], [1, '#ffffff', 0]]),
    L(`${k}-shade`, [[0, '#000000', 0.42], [0.6, '#000000', 0.1], [1, '#000000', 0]], 0, 0, 0, 1),
    L(`${k}-sheen`, [[0, '#ffffff', 0.62], [0.45, '#ffffff', 0.1], [1, '#ffffff', 0]], 0, 0, 1, 1),
    R(`${k}-aura`, [[0, '#ffffff', 0.4], [0.55, '#ffffff', 0.1], [1, '#ffffff', 0]]),
  ].join('');

  const svg = (k, defs, body) =>
    `<svg class="ico-svg" viewBox="${V}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">` +
    `<defs>${common(k)}${defs}</defs>${body}</svg>`;

  // 바닥 그림자
  const shadow = (rx = 12.5, cy = 41.5, op = 0.4) =>
    `<ellipse cx="24" cy="${cy}" rx="${rx}" ry="2.5" fill="#000" opacity="${op}"/>`;

  // 4방 별 반짝임
  const spark = (x, y, r, c = '#ffffff', o = 0.92) =>
    `<path d="M${x} ${y - r}L${x + r * 0.26} ${y - r * 0.26}L${x + r} ${y}L${x + r * 0.26} ${y + r * 0.26}` +
    `L${x} ${y + r}L${x - r * 0.26} ${y + r * 0.26}L${x - r} ${y}L${x - r * 0.26} ${y - r * 0.26}Z" fill="${c}" opacity="${o}"/>`;

  // 금속 그라데이션 프리셋
  const METAL = {
    gold: (id) => L(id, [[0, '#fff6d8'], [0.28, '#f7d98d'], [0.55, '#d9a93f'], [0.78, '#a97a1f'], [1, '#7a5310']], 0, 0, 1, 1),
    silver: (id) => L(id, [[0, '#ffffff'], [0.3, '#e3ecf6'], [0.6, '#9fb0c4'], [0.82, '#6d7c90'], [1, '#414c5c']], 0, 0, 1, 1),
    bronze: (id) => L(id, [[0, '#ffdcb0'], [0.3, '#d99a58'], [0.6, '#a8642c'], [0.85, '#6f3d17'], [1, '#43220c']], 0, 0, 1, 1),
    steel: (id) => L(id, [[0, '#f4f8ff'], [0.32, '#c2cddd'], [0.62, '#7d8b9f'], [1, '#38424f']], 0, 0, 1, 1),
  };

  const MAT = {};
  const ITEM = {};
  const UI = {};

  /* ══════════════════════════════════════════════════════════
     기초 재료 · Tier 1 — 입문 원광
     ══════════════════════════════════════════════════════════ */

  MAT.coal = (k) => svg(k, [
    L(`${k}-a`, [[0, '#59636f'], [0.4, '#333b46'], [1, '#12161c']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#7d8896'], [0.6, '#3d4652'], [1, '#222933']], 0, 0, 1, 1),
    L(`${k}-c`, [[0, '#262d38'], [0.5, '#0a0d12'], [1, '#1a2028']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#9ad9ff', 0.5], [1, '#9ad9ff', 0]]),
  ], `
    ${shadow()}
    <path d="M8.5 33.5 6 24 11.5 16.5 20 13.8 30 15.4 38.6 22 40 31.4 33 38.6 17.5 39Z" fill="url(#${k}-c)" stroke="rgba(0,0,0,.55)" stroke-width=".6"/>
    <path d="M11.5 16.5 20 13.8 30 15.4 24 21.6Z" fill="url(#${k}-b)"/>
    <path d="M24 21.6 30 15.4 38.6 22 40 31.4 30.5 29.8Z" fill="url(#${k}-a)"/>
    <path d="M8.5 33.5 24 21.6 30.5 29.8 33 38.6 17.5 39Z" fill="#0e1218" opacity=".5"/>
    <path d="M19 26 22.6 15.2 26.4 23.6 23 30.4Z" fill="url(#${k}-b)" opacity=".95"/>
    <path d="M22.6 15.2 24.6 18.6 23 30.4 21.4 24Z" fill="#aeb9c6" opacity=".45"/>
    <ellipse cx="15" cy="20.5" rx="5.4" ry="2.6" fill="url(#${k}-gloss)" opacity=".35" transform="rotate(-20 15 20.5)"/>
    <ellipse cx="17" cy="36.5" rx="9" ry="2.6" fill="url(#${k}-g)" opacity=".25"/>
    ${spark(34, 18, 2.6, '#cfe9ff', 0.55)}
  `);

  MAT.copper_ore = (k) => svg(k, [
    L(`${k}-a`, [[0, '#8b7a6c'], [0.35, '#5d4f45'], [1, '#2b241f']], 0, 0, 1, 1),
    L(`${k}-cu`, [[0, '#ffe0b8'], [0.25, '#f0a35c'], [0.55, '#c8702c'], [0.8, '#8f4415'], [1, '#5c2a0b']], 0, 0, 1, 1),
    L(`${k}-cu2`, [[0, '#ffbe86'], [0.5, '#cf7734'], [1, '#7d3d12']], 0, 0, 1, 1),
  ], `
    ${shadow()}
    <path d="M9 34.5 6.5 25 12 17 21 14.4 31.5 16 39 23 39.5 32 32 38.8 17 38.8Z" fill="url(#${k}-a)" stroke="rgba(0,0,0,.5)" stroke-width=".6"/>
    <path d="M12 17 21 14.4 31.5 16 24.5 22Z" fill="#a3927f" opacity=".85"/>
    <path d="M24.5 22 31.5 16 39 23 39.5 32 30 31Z" fill="#4b4038" opacity=".85"/>
    <path d="M9 34.5 24.5 22 30 31 32 38.8 17 38.8Z" fill="#241e1a" opacity=".55"/>
    <path d="M14 26.5 20 20.5 23.5 24 17.5 30Z" fill="url(#${k}-cu)" opacity=".95"/>
    <path d="M27 25 33.5 21.5 36.5 26 30 30Z" fill="url(#${k}-cu2)" opacity=".9"/>
    <path d="M18.5 33 22 27.5 25 31.5 22.5 36Z" fill="url(#${k}-cu)" opacity=".8"/>
    <ellipse cx="16" cy="21" rx="5.6" ry="2.4" fill="url(#${k}-gloss)" opacity=".4" transform="rotate(-24 16 21)"/>
    ${spark(35.5, 18.5, 2.4, '#ffd9ae', 0.7)}
  `);

  MAT.iron_ore = (k) => svg(k, [
    L(`${k}-a`, [[0, '#9aa6b6'], [0.35, '#68758a'], [1, '#2c3543']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#eef5ff'], [0.4, '#a9b8cc'], [1, '#5d6b7f']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#9fd8ff', 0.55], [1, '#9fd8ff', 0]]),
  ], `
    ${shadow()}
    <path d="M8.6 34 6.4 24.6 12.4 16.6 21.6 14 31.8 15.8 39 22.6 39.4 31.6 32 38.8 17.4 39Z" fill="#3a4453" stroke="rgba(0,0,0,.5)" stroke-width=".6"/>
    <path d="M12.4 16.6 21.6 14 31.8 15.8 24.6 22Z" fill="url(#${k}-a)"/>
    <path d="M24.6 22 31.8 15.8 39 22.6 39.4 31.6 30.4 30.6Z" fill="url(#${k}-a)" opacity=".85"/>
    <path d="M8.6 34 24.6 22 30.4 30.6 32 38.8 17.4 39Z" fill="#1f2630" opacity=".5"/>
    <path d="M18.6 29.6 20 18.4 25.6 17.6 24.4 30.4Z" fill="url(#${k}-b)"/>
    <path d="M20 18.4 25.6 17.6 23.2 21.4 21.2 22Z" fill="#ffffff" opacity=".55"/>
    <path d="M28 33.6 29.4 24 33.6 23.6 32.6 34Z" fill="url(#${k}-b)" opacity=".8"/>
    <ellipse cx="15" cy="20" rx="5.2" ry="2.3" fill="url(#${k}-gloss)" opacity=".4" transform="rotate(-22 15 20)"/>
    <ellipse cx="18" cy="36.4" rx="9.5" ry="2.4" fill="url(#${k}-g)" opacity=".3"/>
    ${spark(35, 18, 2.8, '#d8f0ff', 0.8)}
  `);

  MAT.tin_ore = (k) => svg(k, [
    L(`${k}-a`, [[0, '#8e949c'], [0.4, '#636b76'], [1, '#2b3138']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.35, '#dfe7f0'], [0.7, '#a2aeba'], [1, '#67717e']], 0, 0, 1, 1),
  ], `
    ${shadow()}
    <path d="M9 34.4 6.6 25.4 12.6 17.6 21.4 15.4 31.4 16.6 38.6 23.4 39 32 31.6 38.6 17.6 38.8Z" fill="#454d58" stroke="rgba(0,0,0,.45)" stroke-width=".6"/>
    <path d="M12.6 17.6 21.4 15.4 31.4 16.6 24.4 22.2Z" fill="url(#${k}-a)"/>
    <path d="M9 34.4 24.4 22.2 30.6 31 31.6 38.6 17.6 38.8Z" fill="#262c34" opacity=".5"/>
    <path d="M17.4 32.4c-2.4 0-4-1.6-4-3.6 0-2.6 2.6-4.6 6.2-4.6 3.2 0 5.4 1.4 5.4 3.8 0 1.6-1 3-2.6 3.6" fill="url(#${k}-b)"/>
    <path d="M19.6 27.4c2.4-.4 4.4.4 4.6 2 .2 1.6-1.6 2.8-3.8 2.8-1.8 0-3.2-.8-3.4-2 0-1 .8-2 2.6-2.8Z" fill="#ffffff" opacity=".5"/>
    <ellipse cx="16.5" cy="21" rx="5" ry="2.2" fill="url(#${k}-gloss)" opacity=".4" transform="rotate(-22 16.5 21)"/>
    ${spark(33, 20, 2.3, '#f2f8ff', 0.65)}
  `);

  MAT.silver_ore = (k) => svg(k, [
    L(`${k}-a`, [[0, '#7d8896'], [0.4, '#525c6a'], [1, '#252c36']], 0, 0, 1, 1),
    L(`${k}-s`, [[0, '#ffffff'], [0.26, '#eef4fb'], [0.55, '#c2cede'], [0.8, '#8d9aab'], [1, '#5a6574']], 0, 0, 1, 1),
    L(`${k}-s2`, [[0, '#f8fbff'], [0.5, '#c8d4e2'], [1, '#79879a']], 0, 0, 1, 1),
  ], `
    ${shadow()}
    <path d="M8.8 34 6.5 24.6 12.4 17 21.4 14.4 31.6 16.2 39 23 39.4 32 32 38.8 17.4 39Z" fill="url(#${k}-a)" stroke="rgba(0,0,0,.45)" stroke-width=".6"/>
    <path d="M12.4 17 21.4 14.4 31.6 16.2 24.4 22.2Z" fill="#9aa6b6" opacity=".9"/>
    <path d="M8.8 34 24.4 22.2 30.2 31.2 32 38.8 17.4 39Z" fill="#1d232b" opacity=".42"/>
    <path d="M14.4 33.6 20.6 21.4 25.8 22.4 19.6 34.6Z" fill="url(#${k}-s)"/>
    <path d="M20.6 21.4 25.8 22.4 23.4 25.2 19.2 24.2Z" fill="#ffffff" opacity=".8"/>
    <path d="M26.6 33.4 29.8 24.4 34.4 25.4 31.8 35.2Z" fill="url(#${k}-s2)"/>
    <path d="M17.8 20.4c.8-1.8 2.4-3 4.4-3.4" stroke="#ffffff" stroke-opacity=".55" stroke-width="1.2" fill="none" stroke-linecap="round"/>
    <ellipse cx="15.6" cy="20.4" rx="5.4" ry="2.2" fill="url(#${k}-gloss)" opacity=".42" transform="rotate(-22 15.6 20.4)"/>
    ${spark(34.5, 19.5, 2.8, '#eaf3ff', 0.9)}
    ${spark(21.4, 14.4, 1.8, '#ffffff', 0.6)}
  `);

  MAT.quartz = (k) => svg(k, [
    L(`${k}-a`, [[0, '#ffffff'], [0.3, '#f2f7ff'], [0.55, '#c9dcf2'], [0.8, '#93aed0'], [1, '#5b7597']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#e7f2ff'], [0.4, '#a9c8ea'], [0.75, '#6d90bb'], [1, '#3c5b82']], 0, 0, 1, 1),
    L(`${k}-c`, [[0, '#fbe9f2'], [0.5, '#dbb2cd'], [1, '#8d6284']], 0, 0, 1, 1),
  ], `
    ${shadow(11)}
    <path d="M13.4 36.4 11 24.6 15.6 14 20.4 22.6 18.6 36.6Z" fill="url(#${k}-b)"/>
    <path d="M23.6 36.8 20.4 13.6 26.6 8.6 30.8 21.4 28.6 36.6Z" fill="url(#${k}-a)"/>
    <path d="M26.6 8.6 30.8 21.4 28.8 24.4 24.6 15Z" fill="#ffffff" opacity=".6"/>
    <path d="M28.4 36.6 30.8 21.4 36.2 19 39 30.4 34.4 37Z" fill="url(#${k}-c)" opacity=".9"/>
    <path d="M15.6 14 20.4 22.6 18.6 25.4 13 19.4Z" fill="#dff0ff" opacity=".55"/>
    <path d="M33 20.4 36.2 19 39 30.4 36 32.6Z" fill="#ffffff" opacity=".28"/>
    <ellipse cx="22.6" cy="33.6" rx="11" ry="3" fill="#bcd6f2" opacity=".22"/>
    ${spark(33.4, 14.4, 2.6, '#ffffff', 0.85)}
    ${spark(19, 12.6, 1.8, '#cfe6ff', 0.7)}
  `);

  /* ══════════════════════════════════════════════════════════
     기초 재료 · Tier 2 — 마력·보석
     ══════════════════════════════════════════════════════════ */

  MAT.mana_stone = (k) => svg(k, [
    L(`${k}-a`, [[0, '#e5d1ff'], [0.28, '#b98cff'], [0.6, '#7b45d8'], [0.85, '#4a1f95'], [1, '#2a0f57']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.35, '#cfa8ff'], [0.7, '#8b4fe0'], [1, '#3d1479']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#c9a6ff', 0.65], [0.6, '#8b4fe0', 0.18], [1, '#8b4fe0', 0]]),
  ], `
    ${shadow(10.5)}
    <ellipse cx="24" cy="26" rx="18" ry="16" fill="url(#${k}-g)"/>
    <path d="M14 36.6 12 22.4 17.8 11.4 22.4 24 18.8 36.8Z" fill="url(#${k}-a)"/>
    <path d="M23.4 37 20.6 9.4 26.8 6 30.4 20.4 27.6 36.8Z" fill="url(#${k}-b)"/>
    <path d="M20.6 9.4 26.8 6 27.6 9.6 22.2 13Z" fill="#ffffff" opacity=".75"/>
    <path d="M27.6 36.8 30.4 20.4 36.4 18.4 38.4 29.6 33.6 37.2Z" fill="url(#${k}-a)" opacity=".92"/>
    <path d="M30.4 20.4 36.4 18.4 34.6 23.4 29.6 24.4Z" fill="#ffffff" opacity=".35"/>
    <path d="M22.2 13 26.8 6 28 12 24.4 18Z" fill="#efe0ff" opacity=".5"/>
    <ellipse cx="24" cy="36" rx="12" ry="2.8" fill="#a06cff" opacity=".35"/>
    ${spark(35.5, 13, 2.4, '#efe2ff', 0.9)}
  `);

  MAT.amber = (k) => svg(k, [
    L(`${k}-a`, [[0, '#ffe9b0'], [0.22, '#ffc04d'], [0.5, '#f08a1c'], [0.78, '#b8540c'], [1, '#6b2a05']], 0, 0, 1, 1),
    R(`${k}-b`, [[0, '#fff2c2', 0.9], [0.55, '#ffb443', 0.35], [1, '#c4570c', 0]], 0.3, 0.25, 0.8),
    R(`${k}-g`, [[0, '#ffb347', 0.5], [1, '#ff8a00', 0]]),
  ], `
    ${shadow(9)}
    <ellipse cx="24" cy="27" rx="16" ry="15" fill="url(#${k}-g)"/>
    <path d="M24 8.6c5.6 0 10.4 6.2 10.4 13.2 0 8.6-4.4 15.6-10.4 15.6S13.6 30.4 13.6 21.8C13.6 14.8 18.4 8.6 24 8.6Z" fill="url(#${k}-a)"/>
    <path d="M24 11.4c-3.8 1.4-6.6 5.8-6.6 10.8 0 6.6 2.6 11.6 6.4 12.6-4.8-.4-8.4-5.2-8.4-11.6 0-5.6 3.4-10.6 8.6-11.8Z" fill="#fff0c8" opacity=".35"/>
    <ellipse cx="20.6" cy="17.4" rx="4.2" ry="6.4" fill="url(#${k}-b)" opacity=".65" transform="rotate(-20 20.6 17.4)"/>
    <ellipse cx="29" cy="27" rx="2.4" ry="4.4" fill="#ffffff" opacity=".28" transform="rotate(24 29 27)"/>
    <path d="M22 30.6c.6-1.8 3.4-1.8 4 0 .4 1.4-.8 2.6-2 2.6s-2.4-1.2-2-2.6Z" fill="#5c2404" opacity=".5"/>
    ${spark(33.4, 13.4, 2.6, '#ffe9b8', 0.9)}
  `);

  MAT.sapphire = (k) => svg(k, [
    L(`${k}-a`, [[0, '#d8ecff'], [0.22, '#7cc0ff'], [0.5, '#2f7de0'], [0.78, '#16459b'], [1, '#08205c']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.4, '#a9d4ff'], [1, '#5b8fe0']], 0, 0, 1, 1),
    L(`${k}-c`, [[0, '#4f96ee'], [1, '#123a86']], 0, 0, 1, 1),
  ], `
    ${shadow(11)}
    <path d="M15 13.4 24 8.6 33 13.4 37.6 23 24 39.4 10.4 23Z" fill="url(#${k}-a)" stroke="rgba(4,20,60,.5)" stroke-width=".5"/>
    <path d="M15 13.4 24 8.6 33 13.4 28.6 20 19.4 20Z" fill="url(#${k}-b)" opacity=".9"/>
    <path d="M19.4 20 28.6 20 24 39.4Z" fill="#1c56ad" opacity=".55"/>
    <path d="M10.4 23 19.4 20 24 39.4Z" fill="#2d6fc9" opacity=".7"/>
    <path d="M37.6 23 28.6 20 24 39.4Z" fill="#0f3579" opacity=".75"/>
    <path d="M15 13.4 24 8.6 20.6 15.4 16 17.4Z" fill="#ffffff" opacity=".5"/>
    <path d="M19.4 20 24 10.4 28.6 20 24 30Z" fill="#ffffff" opacity=".16"/>
    ${spark(31.6, 15, 2.2, '#e8f4ff', 0.85)}
  `);

  MAT.ruby = (k) => svg(k, [
    L(`${k}-a`, [[0, '#ffd6de'], [0.2, '#ff6e88'], [0.48, '#e0173c'], [0.76, '#960a26'], [1, '#4c0313']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.4, '#ffb1c1'], [1, '#c0203f']], 0, 0, 1, 1),
    L(`${k}-c`, [[0, '#ff5470'], [1, '#8c0a23']], 0, 0, 1, 1),
  ], `
    ${shadow(11)}
    <path d="M14.4 12.4 33.6 12.4 38.4 21.6 24 39.6 9.6 21.6Z" fill="url(#${k}-a)" stroke="rgba(60,2,14,.55)" stroke-width=".5"/>
    <path d="M14.4 12.4 33.6 12.4 29.6 19.4 18.4 19.4Z" fill="url(#${k}-b)" opacity=".92"/>
    <path d="M18.4 19.4 29.6 19.4 24 39.6Z" fill="#a90f2c" opacity=".6"/>
    <path d="M9.6 21.6 18.4 19.4 24 39.6Z" fill="#d8193c" opacity=".75"/>
    <path d="M38.4 21.6 29.6 19.4 24 39.6Z" fill="#6f0518" opacity=".8"/>
    <path d="M14.4 12.4 24 12.4 21.6 16.6 16.4 16.6Z" fill="#ffffff" opacity=".45"/>
    <path d="M18.4 19.4 24 13.6 29.6 19.4 24 30Z" fill="#ffffff" opacity=".14"/>
    ${spark(32.4, 14.6, 2.2, '#ffe4ea', 0.8)}
  `);

  MAT.enhance_stone = (k) => svg(k, [
    L(`${k}-a`, [[0, '#e6fffb'], [0.25, '#8ff2e4'], [0.55, '#22c7b4'], [0.8, '#0b8a86'], [1, '#04555c']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.4, '#b9fff4'], [1, '#38d9c6']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#7dffe9', 0.6], [1, '#18c3b0', 0]]),
  ], `
    ${shadow(10.5)}
    <ellipse cx="24" cy="25" rx="17" ry="16" fill="url(#${k}-g)"/>
    <path d="M24 6.4 36.6 18.6 24 41.6 11.4 18.6Z" fill="url(#${k}-a)" stroke="rgba(0,50,50,.4)" stroke-width=".5"/>
    <path d="M24 6.4 36.6 18.6 24 24.4 11.4 18.6Z" fill="url(#${k}-b)" opacity=".85"/>
    <path d="M24 24.4 36.6 18.6 24 41.6Z" fill="#0a756f" opacity=".45"/>
    <path d="M11.4 18.6 24 24.4 24 41.6Z" fill="#19b9a8" opacity=".35"/>
    <path d="M24 12 24 30" stroke="#ffffff" stroke-opacity=".3" stroke-width="1.4"/>
    <path d="M17.6 19.6 30.4 19.6" stroke="#ffffff" stroke-opacity=".22" stroke-width="1.2"/>
    <path d="M24 11.6 27.4 15.4 24 19 20.6 15.4Z" fill="#ffffff" opacity=".7"/>
    ${spark(33.4, 12.6, 2.4, '#dcfffa', 0.85)}
  `);

  MAT.topaz = (k) => svg(k, [
    L(`${k}-a`, [[0, '#fff8cc'], [0.24, '#ffdc63'], [0.52, '#f0a81e'], [0.8, '#b96f06'], [1, '#6b3a02']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.45, '#ffe896'], [1, '#d18f10']], 0, 0, 1, 1),
  ], `
    ${shadow(11)}
    <path d="M24 7.6c8.4 0 14 5.2 14 12.8 0 10.6-8 20.4-14 20.4S10 31 10 20.4c0-7.6 5.6-12.8 14-12.8Z" fill="url(#${k}-a)" stroke="rgba(80,44,0,.4)" stroke-width=".5"/>
    <path d="M17.4 13.4C20 10.6 23.6 9.4 27 10c3 .6 5.4 2.6 6.6 5.4-2.4-1.4-5.2-1.8-8-.8-2.6 1-4.6 2.6-6 4.6-.6-2-.8-4.2-2.2-5.8Z" fill="url(#${k}-b)" opacity=".65"/>
    <path d="M15 22.6c1.4-3.2 4.2-5.4 7.6-6.2" stroke="#ffffff" stroke-opacity=".55" stroke-width="1.6" stroke-linecap="round" fill="none"/>
    <ellipse cx="30.6" cy="28" rx="3.4" ry="5.6" fill="#ffffff" opacity=".16" transform="rotate(22 30.6 28)"/>
    <path d="M24 12.4 25.6 21.4 24 30 22.4 21.4Z" fill="#ffffff" opacity=".22"/>
    ${spark(33.6, 14, 2.6, '#fff6c4', 0.9)}
  `);

  MAT.mythril_ore = (k) => svg(k, [
    L(`${k}-a`, [[0, '#ffffff'], [0.24, '#d8f2ff'], [0.5, '#8fd4f0'], [0.76, '#4a92b8'], [1, '#1e4d6b']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#eafcff'], [0.45, '#9fdcf4'], [1, '#3c7fa4']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#a8ecff', 0.55], [1, '#59b8dd', 0]]),
  ], `
    ${shadow(12)}
    <ellipse cx="24" cy="27" rx="17" ry="14" fill="url(#${k}-g)"/>
    <path d="M10.4 31.4 12.4 20.6 21 14.6 35.4 16.4 38.4 27.4 31.6 36.4 16.6 36.6Z" fill="#3f6f88" stroke="rgba(8,40,58,.5)" stroke-width=".5"/>
    <path d="M12.4 20.6 21 14.6 35.4 16.4 26.6 23.6Z" fill="url(#${k}-a)"/>
    <path d="M26.6 23.6 35.4 16.4 38.4 27.4 31.6 36.4 29.4 30Z" fill="url(#${k}-b)" opacity=".8"/>
    <path d="M10.4 31.4 26.6 23.6 29.4 30 31.6 36.4 16.6 36.6Z" fill="#1c455e" opacity=".55"/>
    <path d="M17.6 27.6 21 18.4 26 18.6 22.4 28.4Z" fill="url(#${k}-a)" opacity=".9"/>
    <path d="M21 18.4 26 18.6 24 21.4 19.8 21.2Z" fill="#ffffff" opacity=".7"/>
    <ellipse cx="16.6" cy="19.4" rx="5.6" ry="2.4" fill="url(#${k}-gloss)" opacity=".45" transform="rotate(-18 16.6 19.4)"/>
    ${spark(34, 19, 2.8, '#e8fbff', 0.9)}
  `);

  MAT.obsidian_shard = (k) => svg(k, [
    L(`${k}-a`, [[0, '#6d5b8f'], [0.28, '#3b2f57'], [0.6, '#191327'], [0.85, '#0a0812'], [1, '#050409']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#c8b6ff'], [0.5, '#5d4b86'], [1, '#1a1226']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#a98bff', 0.4], [1, '#7a5cff', 0]]),
  ], `
    ${shadow(10)}
    <ellipse cx="24" cy="28" rx="15" ry="14" fill="url(#${k}-g)"/>
    <path d="M22.4 5.6 32.6 19.4 36.4 36.4 22.6 40.8 13.6 30.6 14.8 18.6Z" fill="url(#${k}-a)" stroke="rgba(120,90,200,.25)" stroke-width=".5"/>
    <path d="M22.4 5.6 32.6 19.4 24.6 25.4 14.8 18.6Z" fill="url(#${k}-b)" opacity=".65"/>
    <path d="M32.6 19.4 36.4 36.4 22.6 40.8 24.6 25.4Z" fill="#0a0713" opacity=".7"/>
    <path d="M14.8 18.6 24.6 25.4 22.6 40.8 13.6 30.6Z" fill="#241b38" opacity=".8"/>
    <path d="M22.4 9.4 27.4 18.4 24.4 22 20 17.6Z" fill="#cbb9ff" opacity=".5"/>
    <path d="M25.4 27.4 30 24.6 32.4 33.6 27.4 35.4Z" fill="#8b6dff" opacity=".28"/>
    ${spark(30.6, 13.6, 2.2, '#d9caff', 0.75)}
  `);

  /* ══════════════════════════════════════════════════════════
     기초 재료 · Tier 3 — 정제·마법 재료
     ══════════════════════════════════════════════════════════ */

  MAT.starlight_dust = (k) => svg(k, [
    L(`${k}-a`, [[0, '#ffffff'], [0.3, '#fff3c4'], [0.62, '#f5cf76'], [1, '#b2832a']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#fff6d0', 0.7], [0.5, '#ffe9a8', 0.25], [1, '#ffdf8a', 0]]),
    L(`${k}-j`, [[0, 'rgba(200,235,255,.95)'], [0.5, 'rgba(140,205,255,.5)'], [1, 'rgba(90,160,255,.25)']], 0, 0, 1, 1),
  ], `
    ${shadow(9.5)}
    <ellipse cx="24" cy="24" rx="18" ry="16" fill="url(#${k}-g)"/>
    <path d="M19 12.6h10l1.6 4.6 -1.4 15.2c-.2 2.4-1.6 3.6-4.2 3.6h-2c-2.6 0-4-1.2-4.2-3.6L17.4 17.2Z" fill="url(#${k}-j)" stroke="rgba(160,210,255,.35)" stroke-width=".5"/>
    <path d="M19.6 20.6c2.4 1.4 6.4 1.6 9.2.2l.6 8.4c.2 1.8-1 2.8-3 2.8h-2.6c-2 0-3.2-1-3-2.8Z" fill="url(#${k}-a)" opacity=".95"/>
    <path d="M20 21.4c2.2 1 6.2 1.2 8.6.2" stroke="#fff8dc" stroke-width="1" opacity=".6" fill="none"/>
    <rect x="18.8" y="9.4" width="10.4" height="3.8" rx="1.6" fill="url(#${k}-a)"/>
    <path d="M15 33.6 21 24.6 24.6 31.4 29.4 22.6 33 32.6 30 38.4 17.4 38.4Z" fill="#8a6a2c" opacity=".18"/>
    ${spark(24, 26, 3.4, '#fffbe8', 0.95)}
    ${spark(31.4, 16.4, 2.6, '#ffeeb8', 0.85)}
    ${spark(16, 17.6, 2, '#ffe9a8', 0.7)}
    ${spark(30, 33, 1.8, '#fff4c8', 0.6)}
  `);

  MAT.frost_crystal = (k) => svg(k, [
    L(`${k}-a`, [[0, '#ffffff'], [0.28, '#dcf4ff'], [0.58, '#9fd8f5'], [0.82, '#5ba8d6'], [1, '#2a6a97']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff', 0.9], [0.6, '#cdeeff', 0.4], [1, '#7dc4e8', 0.1]], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#bdeaff', 0.5], [1, '#6fb8e6', 0]]),
  ], `
    ${shadow(8.5)}
    <ellipse cx="24" cy="24" rx="17" ry="17" fill="url(#${k}-g)"/>
    <g stroke="url(#${k}-a)" stroke-width="2.6" stroke-linecap="round">
      <path d="M24 6.4 24 41.6"/><path d="M9 15.4 39 32.6"/><path d="M39 15.4 9 32.6"/>
    </g>
    <g stroke="#ffffff" stroke-opacity=".55" stroke-width="1.1" stroke-linecap="round">
      <path d="M24 9 24 39"/><path d="M11 16.6 37 31.4"/><path d="M37 16.6 11 31.4"/>
    </g>
    <g stroke="url(#${k}-a)" stroke-width="1.9" stroke-linecap="round">
      <path d="M20.6 9.4 24 12.6 27.4 9.4"/><path d="M20.6 38.6 24 35.4 27.4 38.6"/>
      <path d="M10.4 19.2 14.6 21.6 12.2 25.8"/><path d="M37.6 22.2 35.4 26.2 39.6 28.2"/>
    </g>
    <circle cx="24" cy="24" r="4.2" fill="#ffffff" opacity=".75"/>
    <circle cx="24" cy="24" r="2.2" fill="#bfe9ff"/>
    ${spark(24, 24, 3.6, '#ffffff', 0.9)}
    ${spark(32.6, 12.4, 2, '#e8f8ff', 0.7)}
  `);

  MAT.cursed_coin = (k) => svg(k, [
    L(`${k}-a`, [[0, '#d6e6b0'], [0.28, '#93a86a'], [0.55, '#5d7040'], [0.8, '#33421f'], [1, '#1a2410']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#f4ffd8'], [0.4, '#b9d189'], [1, '#5d7540']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#b6e08a', 0.45], [1, '#7dbf54', 0]]),
  ], `
    ${shadow(10)}
    <ellipse cx="24" cy="26" rx="16" ry="15" fill="url(#${k}-g)"/>
    <circle cx="24" cy="23.4" r="14.4" fill="url(#${k}-a)" stroke="rgba(20,30,10,.6)" stroke-width=".8"/>
    <circle cx="24" cy="23.4" r="11" fill="none" stroke="url(#${k}-b)" stroke-width="1.4" opacity=".8"/>
    <circle cx="24" cy="23.4" r="8.6" fill="#2b3a1a" opacity=".55"/>
    <path d="M19.6 19.8c.4-2.2 2.2-3.6 4.4-3.6s4 1.4 4.4 3.6c.2 1-.2 1.8-1 2.2v3.2c0 .6-.4 1-1 1h-4.8c-.6 0-1-.4-1-1v-3.2c-.8-.4-1.2-1.2-1-2.2Z" fill="#d8e6bb" opacity=".85"/>
    <circle cx="21.8" cy="19.6" r="1.5" fill="#1a2410"/><circle cx="26.2" cy="19.6" r="1.5" fill="#1a2410"/>
    <path d="M22.6 23.4h2.8M24 23.4v2.2" stroke="#1a2410" stroke-width=".9" opacity=".7"/>
    <ellipse cx="17.6" cy="15" rx="4.6" ry="2.6" fill="url(#${k}-gloss)" opacity=".4" transform="rotate(-34 17.6 15)"/>
    ${spark(35, 16, 2.2, '#dcffb0', 0.65)}
  `);

  MAT.moonstone = (k) => svg(k, [
    L(`${k}-a`, [[0, '#ffffff'], [0.3, '#e6f2ff'], [0.6, '#b3cdf0'], [0.85, '#7a9cc9'], [1, '#4a6691']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.5, '#dce8ff'], [1, '#8ea9d4']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#d6e6ff', 0.55], [1, '#9ab4e0', 0]]),
  ], `
    ${shadow(9.5)}
    <ellipse cx="24" cy="25" rx="17" ry="16" fill="url(#${k}-g)"/>
    <path d="M28.6 8.6c-7 1.2-12.2 6.8-12.2 14 0 7.8 5.4 13.8 12.6 14.8-2 .8-4.2 1.2-6.4 1.2-9.2 0-16.4-7.2-16.4-16S13.4 6.6 22.6 6.6c2.2 0 4.2.6 6 1.6Z" fill="url(#${k}-a)" opacity=".35"/>
    <circle cx="25.6" cy="24.4" r="11.6" fill="url(#${k}-b)" stroke="rgba(120,150,200,.4)" stroke-width=".6"/>
    <path d="M25.6 12.8c5.4 0 9.6 4.2 9.6 9.6" stroke="#ffffff" stroke-opacity=".75" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <path d="M20.6 15.4c-2.6 1.6-4.4 4.6-4.4 8 0 4.4 2.8 8.2 6.6 9.6-4.8-.4-8.6-4.4-8.6-9.4 0-4.4 2.6-8 6.4-8.2Z" fill="#ffffff" opacity=".5"/>
    <path d="M21.4 22.4c1.4-2.4 4.6-3.4 7.2-2.2" stroke="#ffffff" stroke-opacity=".5" stroke-width="1.2" fill="none" stroke-linecap="round"/>
    ${spark(35.4, 13.4, 2.6, '#f2f8ff', 0.9)}
    ${spark(13.4, 31.4, 1.8, '#dfeaff', 0.6)}
  `);

  MAT.rune_stone = (k) => svg(k, [
    L(`${k}-a`, [[0, '#8d8f94'], [0.35, '#5f636b'], [0.7, '#3a3e46'], [1, '#1e2128']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#c9ced6'], [0.5, '#858b96'], [1, '#4b515b']], 0, 0, 1, 1),
    L(`${k}-r`, [[0, '#d8fffa'], [0.45, '#5be0d4'], [1, '#0f8f92']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#8cf7ee', 0.55], [1, '#20b8b0', 0]]),
  ], `
    ${shadow(11)}
    <ellipse cx="24" cy="26" rx="15" ry="16" fill="url(#${k}-g)" opacity=".6"/>
    <path d="M13.6 37.6 11.4 15.4 18.6 7.6 32.4 8.4 37 17.4 34.6 37.4 20 39.4Z" fill="url(#${k}-a)" stroke="rgba(0,0,0,.45)" stroke-width=".6"/>
    <path d="M18.6 7.6 32.4 8.4 30 13.6 16.4 13Z" fill="url(#${k}-b)" opacity=".8"/>
    <path d="M13.6 37.6 16.4 13 30 13.6 34.6 37.4 20 39.4Z" fill="#2a2e35" opacity=".4"/>
    <path d="M19.4 17.4 28.6 17.4 27.4 33.4 20.4 34.2Z" fill="none" stroke="url(#${k}-r)" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M24 18.4 24 32.6M20.6 24 27.4 24M21.4 19.4 26.6 30.6M26.6 19.4 21.4 30.6" stroke="url(#${k}-r)" stroke-width="1.1" stroke-linecap="round" opacity=".9"/>
    <path d="M18 15.4 30.6 16" stroke="#ffffff" stroke-opacity=".25" stroke-width="1.2"/>
    ${spark(24, 24, 3, '#e8fffd', 0.55)}
  `);

  MAT.vortex_shard = (k) => svg(k, [
    L(`${k}-a`, [[0, '#f0d6ff'], [0.25, '#c07bff'], [0.55, '#7b2fe0'], [0.8, '#43108f'], [1, '#1e0648']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.4, '#dcb8ff'], [1, '#8a3fe0']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#c99aff', 0.55], [1, '#7d2fe0', 0]]),
  ], `
    ${shadow(9.5)}
    <ellipse cx="24" cy="25" rx="17" ry="16" fill="url(#${k}-g)"/>
    <path d="M24 7.4 34.6 16.6 31.4 32.4 24 40.6 16.6 31.8 13.4 16.4Z" fill="url(#${k}-a)" stroke="rgba(50,8,110,.5)" stroke-width=".5"/>
    <path d="M24 7.4 34.6 16.6 24 24.6 13.4 16.4Z" fill="url(#${k}-b)" opacity=".5"/>
    <path d="M24 24.6 31.4 32.4 24 40.6 16.6 31.8Z" fill="#2a0a5e" opacity=".55"/>
    <path d="M24 11.4c4.6 3 7.4 7.6 7.4 12.6 0 3.6-1.4 6.6-3.8 8.6 1.2-2.6 1.4-5.4.4-8.2-1-2.8-3-5-5.4-6.4-2.4-1.4-3.4-2.6-3.4-4.2 0-1 .6-1.8 1.8-2.4Z" fill="#f4e6ff" opacity=".55"/>
    <path d="M21.4 30.4c-1.4-1.4-2.2-3.4-2.2-5.6 0-1.6.4-3.2 1.2-4.6-.2 2.8.8 4.8 2.6 6.4 1.8 1.6 2.4 3 1.8 4.2-.6 1.2-2 1.6-3.4-.4Z" fill="#c9a0ff" opacity=".5"/>
    ${spark(32.6, 12.6, 2.4, '#f0ddff', 0.85)}
  `);

  MAT.ember_core = (k) => svg(k, [
    L(`${k}-a`, [[0, '#5c4a42'], [0.4, '#3a2c26'], [0.75, '#221a16'], [1, '#120d0b']], 0, 0, 1, 1),
    R(`${k}-b`, [[0, '#fff3b0'], [0.28, '#ffb43c'], [0.6, '#f2610c'], [0.85, '#9e2606'], [1, '#5c1203']], 0.42, 0.42, 0.72),
    R(`${k}-g`, [[0, '#ff9a3c', 0.65], [0.55, '#ff5a10', 0.22], [1, '#ff4a00', 0]]),
  ], `
    ${shadow(10.5)}
    <ellipse cx="24" cy="26" rx="18" ry="17" fill="url(#${k}-g)"/>
    <path d="M10.6 33 8.4 22 15.6 13.4 25 11.6 34.6 14.6 39.4 24.4 36 34.6 26.6 39.6 16 38.4Z" fill="url(#${k}-a)" stroke="rgba(0,0,0,.5)" stroke-width=".6"/>
    <path d="M15.6 13.4 25 11.6 34.6 14.6 24 21.4Z" fill="#6a5448" opacity=".7"/>
    <path d="M10.6 33 24 21.4 36 34.6 26.6 39.6 16 38.4Z" fill="#1b1310" opacity=".6"/>
    <circle cx="24" cy="25.6" r="9.6" fill="url(#${k}-b)"/>
    <path d="M24 17.4c2.8 2.6 4 4.8 4 7.2 0 2.6-1.8 4.6-4 4.6s-4-2-4-4.6c0-2.4 1.2-4.6 4-7.2Z" fill="#fff0b0" opacity=".8"/>
    <circle cx="24" cy="25.6" r="11.4" fill="none" stroke="#ffb45c" stroke-opacity=".4" stroke-width="1.2"/>
    <ellipse cx="17" cy="16.6" rx="4.6" ry="2.2" fill="url(#${k}-gloss)" opacity=".35" transform="rotate(-28 17 16.6)"/>
    ${spark(31.4, 18.4, 2, '#ffd9a0', 0.8)}
  `);

  MAT.blessing_scroll = (k) => svg(k, [
    L(`${k}-a`, [[0, '#fffaf0'], [0.35, '#f4e6cb'], [0.7, '#dcc39c'], [1, '#a98a63']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#e8d3ae'], [0.5, '#c8ab80'], [1, '#8d6c45']], 0, 0, 1, 1),
    L(`${k}-g`, [[0, '#fff4c0'], [0.4, '#ffd472'], [0.75, '#e0a02c'], [1, '#9a6a10']], 0, 0, 1, 1),
    R(`${k}-h`, [[0, '#ffe9a8', 0.55], [1, '#ffd06a', 0]]),
  ], `
    ${shadow(11)}
    <ellipse cx="24" cy="26" rx="16" ry="15" fill="url(#${k}-h)" opacity=".7"/>
    <path d="M12.6 12.4h22.8v20.4c0 2-1.4 3.4-3.4 3.4H16c-2 0-3.4-1.4-3.4-3.4Z" fill="url(#${k}-a)" stroke="rgba(120,90,50,.45)" stroke-width=".6"/>
    <path d="M9.4 9.4h29.2c1.4 0 2.4 1 2.4 2.4s-1 2.4-2.4 2.4H9.4c-1.4 0-2.4-1-2.4-2.4S8 9.4 9.4 9.4Z" fill="url(#${k}-b)"/>
    <path d="M9.4 33.8h29.2c1.4 0 2.4 1 2.4 2.4s-1 2.4-2.4 2.4H9.4c-1.4 0-2.4-1-2.4-2.4s1-2.4 2.4-2.4Z" fill="url(#${k}-b)"/>
    <path d="M16 18.4h16M16 22.4h16M16 26.4h11" stroke="#a98a63" stroke-opacity=".55" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M30.6 24.4 32.6 29 37.4 29.6 33.8 32.8 34.8 37.4 30.6 35 26.4 37.4 27.4 32.8 23.8 29.6 28.6 29Z" fill="url(#${k}-g)" opacity=".95"/>
    <path d="M12.6 12.4h22.8v3.2H12.6Z" fill="#ffffff" opacity=".3"/>
    ${spark(34, 15.4, 2.2, '#fff3c8', 0.85)}
  `);

  MAT.quality_ticket = (k) => svg(k, [
    L(`${k}-a`, [[0, '#fff8d6'], [0.28, '#ffdf7c'], [0.6, '#e3ab2c'], [0.85, '#b57c11'], [1, '#7a4f05']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffe9a8'], [0.5, '#e7b93f'], [1, '#a8770e']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#ffeaa0', 0.5], [1, '#e8b53a', 0]]),
  ], `
    ${shadow(11)}
    <ellipse cx="24" cy="26" rx="17" ry="14" fill="url(#${k}-g)"/>
    <path d="M8.6 14.4h30.8v7.2c-2 0-3.2 1.6-3.2 3.6s1.2 3.6 3.2 3.6v7.2H8.6v-7.2c2 0 3.2-1.6 3.2-3.6s-1.2-3.6-3.2-3.6Z" fill="url(#${k}-a)" stroke="rgba(110,72,4,.5)" stroke-width=".6" transform="translate(0,-1.6)"/>
    <path d="M8.6 12.8h30.8v3.6H8.6Z" fill="url(#${k}-b)"/>
    <circle cx="24" cy="21.6" r="5.6" fill="#fff6cf" opacity=".55"/>
    <path d="M24 17.4 25.4 20.6 28.8 21 26.4 23.4 27 26.8 24 25.2 21 26.8 21.6 23.4 19.2 21 22.6 20.6Z" fill="#8a5f06" opacity=".85"/>
    <path d="M15.4 30.6h17.2" stroke="#8a5f06" stroke-opacity=".35" stroke-width="1.4" stroke-dasharray="2 2" stroke-linecap="round"/>
    <path d="M12.4 16.4h9" stroke="#ffffff" stroke-opacity=".6" stroke-width="1.4" stroke-linecap="round"/>
    ${spark(34.6, 15.6, 2.2, '#fffbe4', 0.9)}
  `);

  /* ══════════════════════════════════════════════════════════
     기초 재료 · Tier 4 — 고대·거인 재료
     ══════════════════════════════════════════════════════════ */

  MAT.dragon_scale = (k) => svg(k, [
    L(`${k}-a`, [[0, '#d8ffb0'], [0.24, '#7fdc5c'], [0.55, '#2f9a3c'], [0.8, '#14602a'], [1, '#07351a']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#f4ffd0'], [0.5, '#9ee878'], [1, '#3d8f38']], 0, 0, 1, 1),
    METAL.gold(`${k}-g`),
    R(`${k}-h`, [[0, '#b8ff8c', 0.5], [1, '#69d94a', 0]]),
  ], `
    ${shadow(10.5)}
    <ellipse cx="24" cy="26" rx="16" ry="15" fill="url(#${k}-h)"/>
    <path d="M24 6.6c7.4 4.4 12.6 12.2 12.6 20 0 8-5.6 13.6-12.6 13.6s-12.6-5.6-12.6-13.6c0-7.8 5.2-15.6 12.6-20Z" fill="url(#${k}-a)" stroke="rgba(6,44,20,.6)" stroke-width=".7"/>
    <path d="M24 6.6c7.4 4.4 12.6 12.2 12.6 20 0 8-5.6 13.6-12.6 13.6s-12.6-5.6-12.6-13.6c0-7.8 5.2-15.6 12.6-20Z" fill="none" stroke="url(#${k}-g)" stroke-width="1.2" opacity=".8"/>
    <path d="M24 12.4c4.4 3.2 7.6 8.6 7.6 14.2 0 5.2-3.2 9-7.6 9s-7.6-3.8-7.6-9c0-5.6 3.2-11 7.6-14.2Z" fill="url(#${k}-b)" opacity=".28"/>
    <path d="M24 12.4v23" stroke="#0d4a22" stroke-opacity=".35" stroke-width="1"/>
    <path d="M17.6 20.4c1.4-3 4-5.6 6.4-6.4" stroke="#ffffff" stroke-opacity=".5" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    <path d="M15.4 28.4c1 4 4 7.4 8.6 7.4" stroke="#0d4a22" stroke-opacity=".3" stroke-width="1.2" fill="none"/>
    ${spark(32.6, 15.4, 2.2, '#e4ffc8', 0.75)}
  `);

  MAT.spirit_essence = (k) => svg(k, [
    L(`${k}-a`, [[0, '#ffffff', 0.85], [0.45, '#c8f6ff', 0.5], [1, '#7fd6ea', 0.25]], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#d8fff2'], [0.3, '#6ff0c8'], [0.65, '#1fb894'], [1, '#066253']], 0, 0, 1, 1),
    METAL.gold(`${k}-g`),
    R(`${k}-h`, [[0, '#8dffe0', 0.5], [1, '#2fd6b0', 0]]),
  ], `
    ${shadow(9.5)}
    <ellipse cx="24" cy="27" rx="15" ry="14" fill="url(#${k}-h)"/>
    <path d="M19.4 8.4h9.2v3.2c3 1.4 5 4.4 5 8.4v12.4c0 2.6-2 4.6-4.6 4.6H19c-2.6 0-4.6-2-4.6-4.6V20c0-4 2-7 5-8.4Z" fill="url(#${k}-a)" stroke="rgba(120,210,230,.5)" stroke-width=".7"/>
    <path d="M16.4 24.4c0-3.4 1.6-6.2 4.2-7.6v14.6c0 2.4 1 4 2.6 5h-3.8c-1.8 0-3-1.4-3-3.2Z" fill="url(#${k}-b)" opacity=".9"/>
    <path d="M22.6 31.4c.6-1.8 2.6-2.6 4.2-1.6 2 1.2 2.4 3.6 1.2 5.4" stroke="#c8fff0" stroke-opacity=".8" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    <path d="M18.6 8.4h11v3.4h-11Z" fill="url(#${k}-g)"/>
    <path d="M18.6 8.4h11v1.6h-11Z" fill="#ffffff" opacity=".45"/>
    <ellipse cx="20.6" cy="21.4" rx="1.8" ry="6" fill="#ffffff" opacity=".4" transform="rotate(8 20.6 21.4)"/>
    <circle cx="26.6" cy="27.4" r="1.4" fill="#e6fff8" opacity=".8"/>
    <circle cx="24.4" cy="32.4" r="1" fill="#e6fff8" opacity=".7"/>
    ${spark(30.6, 14.4, 2.2, '#e0fff6', 0.8)}
  `);

  MAT.void_essence = (k) => svg(k, [
    R(`${k}-a`, [[0, '#7a5cff'], [0.32, '#3b2470'], [0.62, '#160c2c'], [1, '#05030b']], 0.4, 0.35, 0.85),
    L(`${k}-b`, [[0, '#d9c6ff'], [0.5, '#7b5cff'], [1, '#2a1466']], 0, 0, 1, 1),
    L(`${k}-r`, [[0, '#b58cff'], [0.5, '#6d3bff'], [1, '#2a0b6b']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#8a5cff', 0.6], [0.6, '#5a2bd0', 0.2], [1, '#3a1080', 0]]),
  ], `
    ${shadow(10)}
    <ellipse cx="24" cy="25" rx="17" ry="16" fill="url(#${k}-g)"/>
    <circle cx="24" cy="24" r="12.4" fill="url(#${k}-a)" stroke="url(#${k}-b)" stroke-width=".9"/>
    <ellipse cx="24" cy="24" rx="15.6" ry="5.8" fill="none" stroke="url(#${k}-r)" stroke-width="1.3" opacity=".8" transform="rotate(-18 24 24)"/>
    <path d="M24 11.6c6.8 0 12.4 5.6 12.4 12.4" stroke="#c6a8ff" stroke-opacity=".45" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    <circle cx="19.4" cy="19.4" r="1.2" fill="#e8dbff" opacity=".9"/>
    <circle cx="28.6" cy="17.6" r=".9" fill="#d8c6ff" opacity=".8"/>
    <circle cx="30.4" cy="27.6" r="1.1" fill="#e8dbff" opacity=".7"/>
    <circle cx="21.6" cy="29.4" r=".8" fill="#ffffff" opacity=".6"/>
    <circle cx="24" cy="24" r="4.6" fill="#0a0416"/>
    <circle cx="24" cy="24" r="4.6" fill="none" stroke="#a07bff" stroke-opacity=".5" stroke-width=".8"/>
    ${spark(34.4, 14.4, 2.4, '#ded0ff', 0.85)}
  `);

  MAT.titan_bone = (k) => svg(k, [
    L(`${k}-a`, [[0, '#fffdf2'], [0.28, '#f2e8d2'], [0.6, '#d6c4a4'], [0.85, '#a8906c'], [1, '#6f5a3e']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#fff8e8'], [0.5, '#e6d6b8'], [1, '#a08a66']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#fff2cc', 0.4], [1, '#e8cf9a', 0]]),
  ], `
    ${shadow(11)}
    <ellipse cx="24" cy="26" rx="16" ry="14" fill="url(#${k}-g)" opacity=".7"/>
    <path d="M14.6 12.4c3.4 0 5.6 2 6.6 4.4l4.6 1.6 2.2 9.6-2.6 3.2c-1.4 3.6-4.6 6.2-8.4 6.2-4.8 0-8.4-3.6-8.4-8.2 0-3.2 1.8-6 4.4-7.4-.4-4.4.6-9.4 1.6-9.4Z" fill="url(#${k}-a)" stroke="rgba(90,72,44,.4)" stroke-width=".6"/>
    <path d="M24.4 21.2 33 13c2-1.8 4.6-1.6 6.2.2 1.6 1.8 1.4 4.4-.6 6l-8.4 6.4-5.8-4.4Z" fill="url(#${k}-b)"/>
    <path d="M21.4 27.4 30.6 20.6 33.4 26.4 24.6 34.4Z" fill="url(#${k}-a)" opacity=".9"/>
    <path d="M12.4 22.4c2 0 3.6 1.4 3.6 3.4" stroke="#8f7a58" stroke-opacity=".5" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    <path d="M16.4 14.4c-1.6 2.6-2.2 6.4-2 9.4" stroke="#ffffff" stroke-opacity=".55" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    <path d="M27.6 12.4c2.6 1 4.4 3 5.6 5.4" stroke="#ffffff" stroke-opacity=".3" stroke-width="1.2" fill="none"/>
    ${spark(33, 21.4, 2, '#fff5dd', 0.6)}
  `);

  MAT.star_metal = (k) => svg(k, [
    L(`${k}-a`, [[0, '#e8f4ff'], [0.22, '#9fb8e0'], [0.5, '#5b6fae'], [0.75, '#3a2f78'], [1, '#150f3a']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.3, '#cfe0ff'], [0.65, '#7f7fc8'], [1, '#3a2a7a']], 0, 0, 1, 1),
    R(`${k}-n`, [[0, '#c9a6ff', 0.55], [0.6, '#5a7bff', 0.25], [1, '#2a1466', 0]]),
    R(`${k}-g`, [[0, '#9fb8ff', 0.45], [1, '#5b6fae', 0]]),
  ], `
    ${shadow(12)}
    <ellipse cx="24" cy="26" rx="18" ry="15" fill="url(#${k}-g)"/>
    <path d="M8.4 18.6 22.6 11.4 38.6 16.4 39.4 27.6 25 35.4 9.6 29.4Z" fill="url(#${k}-a)" stroke="rgba(10,10,40,.5)" stroke-width=".6"/>
    <path d="M8.4 18.6 22.6 11.4 38.6 16.4 25 22.4Z" fill="url(#${k}-b)" opacity=".85"/>
    <path d="M25 22.4 38.6 16.4 39.4 27.6 25 35.4Z" fill="#241a52" opacity=".55"/>
    <path d="M8.4 18.6 25 22.4 25 35.4 9.6 29.4Z" fill="#3a2f78" opacity=".6"/>
    <ellipse cx="24" cy="22.4" rx="11" ry="6" fill="url(#${k}-n)" opacity=".55" transform="rotate(-6 24 22.4)"/>
    ${spark(18.6, 21, 1.6, '#ffffff', 0.9)}
    ${spark(28.6, 19.4, 1.3, '#e0d4ff', 0.8)}
    ${spark(32.4, 25.4, 1.1, '#ffffff', 0.7)}
    ${spark(15.4, 26.4, 1, '#cfe0ff', 0.6)}
    <path d="M10.4 20.4 22.6 14" stroke="#ffffff" stroke-opacity=".5" stroke-width="1.2" stroke-linecap="round"/>
  `);

  /* ══════════════════════════════════════════════════════════
     기초 재료 · Tier 5 — 신화
     ══════════════════════════════════════════════════════════ */

  MAT.phoenix_feather = (k) => svg(k, [
    L(`${k}-a`, [[0, '#fff4c8'], [0.24, '#ffd05c'], [0.5, '#ff8a1e'], [0.76, '#e03f10'], [1, '#7a1204']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffe9a8'], [0.45, '#ffb03c'], [1, '#c93a08']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#ffb347', 0.55], [0.6, '#ff6a10', 0.2], [1, '#ff4a00', 0]]),
  ], `
    ${shadow(9)}
    <ellipse cx="25" cy="25" rx="17" ry="17" fill="url(#${k}-g)"/>
    <path d="M36.6 8.4c1.4 8.4-.6 17.6-5.6 24-3.6 4.6-8.6 7.6-13.6 8.6-1.4-6.2.4-13.4 4.4-19.4 3.4-5 8.8-9.4 14.8-13.2Z" fill="url(#${k}-a)" stroke="rgba(120,30,4,.35)" stroke-width=".5"/>
    <path d="M35.4 11.4c-3 6-7.6 12.4-12.6 18.6-2.6 3.2-5.4 6.4-8.4 9" stroke="#ffe9b0" stroke-opacity=".55" stroke-width="1.5" fill="none" stroke-linecap="round"/>
    <path d="M33.6 12.4c-2.6 3.6-6 7-9.4 10.4M35.4 18.4c-2.4 3.4-5.4 6.6-8.6 9.6M34.4 25.4c-2 2.6-4.4 5-7 7" stroke="#c9450c" stroke-opacity=".35" stroke-width="1" fill="none"/>
    <path d="M18.4 22.4c-2.6 3.6-4.4 8-4.6 12.4" stroke="#ffb867" stroke-opacity=".5" stroke-width="1" fill="none"/>
    <path d="M12.4 36.6 18.4 41.4" stroke="#a83a0c" stroke-width="1.6" stroke-linecap="round" opacity=".8"/>
    <path d="M31.6 10.4c1 3.4 1.4 7.4 1.2 10.6" stroke="#fffbe4" stroke-opacity=".6" stroke-width="1.2" fill="none"/>
    ${spark(30.4, 33.4, 2.2, '#ffd9a0', 0.85)}
    ${spark(14.4, 17.4, 1.6, '#ffc27a', 0.6)}
  `);

  MAT.abyss_core = (k) => svg(k, [
    R(`${k}-a`, [[0, '#9a6cff'], [0.28, '#4a248c'], [0.58, '#1b0c36'], [1, '#04020a']], 0.38, 0.32, 0.86),
    L(`${k}-b`, [[0, '#e2d0ff'], [0.4, '#8c5cff'], [1, '#34106e']], 0, 0, 1, 1),
    L(`${k}-c`, [[0, '#ff5c9a'], [0.5, '#a8246c'], [1, '#3c0a2a']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#8c4cff', 0.55], [0.6, '#5a1fb0', 0.2], [1, '#2a0a4a', 0]]),
  ], `
    ${shadow(10)}
    <ellipse cx="24" cy="25" rx="18" ry="17" fill="url(#${k}-g)"/>
    <circle cx="24" cy="24" r="12.6" fill="url(#${k}-a)" stroke="url(#${k}-b)" stroke-width="1"/>
    <ellipse cx="24" cy="24" rx="16.4" ry="6.2" fill="none" stroke="url(#${k}-c)" stroke-width="1.6" opacity=".75" transform="rotate(16 24 24)"/>
    <ellipse cx="24" cy="24" rx="16.4" ry="6.2" fill="none" stroke="url(#${k}-b)" stroke-width=".8" opacity=".55" transform="rotate(-24 24 24)"/>
    <path d="M24 11.4c7 0 12.6 5.6 12.6 12.6 0 3.6-1.4 6.8-3.8 9.2" stroke="#e0d0ff" stroke-opacity=".35" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    <ellipse cx="24" cy="24" rx="5.4" ry="3.4" fill="#ff5c9a" opacity=".18"/>
    <circle cx="24" cy="24" r="3.4" fill="#05020c"/>
    <circle cx="24" cy="24" r="1.4" fill="#ff9ac4" opacity=".9"/>
    <circle cx="18.4" cy="17.4" r="1" fill="#efe4ff" opacity=".9"/>
    <circle cx="30.4" cy="19.4" r=".9" fill="#efe4ff" opacity=".75"/>
    <circle cx="29.4" cy="30.4" r="1.1" fill="#ffc8dd" opacity=".7"/>
    ${spark(33.4, 13.4, 2.4, '#e4d4ff', 0.85)}
  `);

  MAT.eternal_flame = (k) => svg(k, [
    R(`${k}-a`, [[0, '#ffffff'], [0.24, '#ffe98a'], [0.48, '#ffb01e'], [0.74, '#f2600a'], [1, '#8c1c04']], 0.46, 0.42, 0.78),
    R(`${k}-b`, [[0, '#ffffff'], [0.35, '#ffdf6a'], [0.7, '#ff9a10'], [1, '#c93a04']], 0.5, 0.5, 0.62),
    R(`${k}-g`, [[0, '#ffc04a', 0.55], [0.55, '#ff7a0a', 0.2], [1, '#ff4a00', 0]]),
  ], `
    ${shadow(9)}
    <ellipse cx="24" cy="25" rx="18" ry="18" fill="url(#${k}-g)"/>
    <path d="M24 5.4c5.6 6.6 11.6 11.6 11.6 19.4 0 7.6-5 13.4-11.6 13.4S12.4 32.4 12.4 24.8c0-3.6 1.4-6.6 3.4-9.4.6 2.6 1.8 4.4 3.6 5.4-1.2-5.8.4-10.6 4.6-15.4Z" fill="url(#${k}-a)"/>
    <path d="M24 16.4c3 3.4 5.4 6.2 5.4 10 0 3.8-2.4 6.8-5.4 6.8s-5.4-3-5.4-6.8c0-2.4 1-4.4 2.4-6.2.2 1.6.8 2.8 1.8 3.6-.6-2.8.2-5 1.2-7.4Z" fill="url(#${k}-b)"/>
    <path d="M24 24.4c1.4 1.6 2.2 2.8 2.2 4.4 0 1.8-1 3-2.2 3s-2.2-1.2-2.2-3c0-1.2.6-2.4 2.2-4.4Z" fill="#fffbe0"/>
    <path d="M27.4 34.4c4-1 7-4.6 7-8.6" stroke="#ffd98a" stroke-opacity=".45" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    ${spark(33.4, 14.4, 2.4, '#fff3c8', 0.85)}
    ${spark(15.4, 20.4, 1.6, '#ffcf7a', 0.6)}
  `);

  MAT.world_tree_seed = (k) => svg(k, [
    L(`${k}-a`, [[0, '#f0ffd0'], [0.24, '#9ee86a'], [0.52, '#3fa63c'], [0.78, '#16602c'], [1, '#062a16']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#fff6d0'], [0.5, '#e8c878'], [1, '#8d6a2c']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#9dff9a', 0.55], [0.55, '#4ad86a', 0.2], [1, '#1a9a4a', 0]]),
    R(`${k}-s`, [[0, '#ffffff', 0.9], [0.6, '#d8ffc0', 0.25], [1, '#a8f090', 0]]),
  ], `
    ${shadow(9.5)}
    <ellipse cx="24" cy="25" rx="17" ry="17" fill="url(#${k}-g)"/>
    <path d="M24 10.4c6.4 2.6 10.6 8.6 10.6 15.4 0 7.6-4.8 12.6-10.6 12.6s-10.6-5-10.6-12.6c0-6.8 4.2-12.8 10.6-15.4Z" fill="url(#${k}-a)" stroke="rgba(6,50,24,.45)" stroke-width=".6"/>
    <path d="M24 13.4c-4.4 3.4-7.2 8-7.4 12.8" stroke="#ffffff" stroke-opacity=".45" stroke-width="1.5" fill="none" stroke-linecap="round"/>
    <path d="M24 16.4v18.4" stroke="#0c4a22" stroke-opacity=".45" stroke-width="1.2"/>
    <path d="M24 24.4c-3-1.6-4.6-4-4.6-6.4 2.8.2 4.6 1.8 5.6 4.2" fill="#d8ffb8" opacity=".8"/>
    <path d="M24 21.4c2.2-2.6 4.8-3.6 7.2-3.2-.4 2.8-2.2 4.6-5 5.2" fill="#eaffd8" opacity=".65"/>
    <ellipse cx="24" cy="26" rx="8.4" ry="9" fill="url(#${k}-s)" opacity=".35"/>
    <path d="M24 7.4c1.6 1 2.4 2.6 2.4 4.4" stroke="#b8ffb0" stroke-opacity=".6" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    ${spark(31.4, 14.4, 2.4, '#e8ffd0', 0.85)}
    ${spark(17.4, 31.4, 1.8, '#d0ffb0', 0.6)}
  `);

  /* ══════════════════════════════════════════════════════════
     완제품 22종 — 장신구 · 유물 · 신화급
     ══════════════════════════════════════════════════════════ */

  const auraGold = (k, o = 0.5) => `<radialGradient id="${k}-halo"><stop offset="0" stop-color="#ffe9a8" stop-opacity="${o}"/><stop offset="0.55" stop-color="#ffc95c" stop-opacity="${o * 0.28}"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>`;

  ITEM.ring = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-s`, [[0, '#ffffff'], [0.4, '#cfe6ff'], [1, '#6f9fd0']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#3ddcff'], [0.45, '#1f8fd8'], [1, '#0b3e73']], 0, 0, 1, 1),
  ], `
    ${shadow(9.5)}
    <ellipse cx="24" cy="26" rx="14" ry="13" fill="none" stroke="url(#${k}-g)" stroke-width="4.6"/>
    <ellipse cx="24" cy="26" rx="14" ry="13" fill="none" stroke="#fff6d0" stroke-opacity=".3" stroke-width="1.2"/>
    <path d="M13.4 17.6c2.6-2.6 6.4-4.4 10.6-4.8" stroke="#fffbe8" stroke-opacity=".85" stroke-width="1.8" fill="none" stroke-linecap="round"/>
    <path d="M24 7.6 29.4 12.4 24 17.6 18.6 12.4Z" fill="url(#${k}-s)"/>
    <path d="M24 7.6 29.4 12.4 24 14.6 18.6 12.4Z" fill="#ffffff" opacity=".55"/>
    <path d="M24 11 26.4 13.4 24 16.4 21.6 13.4Z" fill="url(#${k}-b)" opacity=".95"/>
    ${spark(31.4, 10.4, 2.2, '#e8f6ff', 0.9)}
  `);

  ITEM.charm = (k) => svg(k, [
    L(`${k}-a`, [[0, '#e8ffb0'], [0.24, '#8fe05c'], [0.55, '#3daa3c'], [0.8, '#16702c'], [1, '#073a16']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#f8ffd8'], [0.5, '#a8ee74'], [1, '#3f9a3a']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#b8ff8a', 0.45], [1, '#5ad44a', 0]]),
  ], `
    ${shadow(8.5)}
    <ellipse cx="24" cy="24" rx="17" ry="16" fill="url(#${k}-g)"/>
    <g stroke="rgba(8,50,18,.42)" stroke-width=".6">
      <path d="M23.6 23.4C19.4 22 16.6 18.8 16.6 15.4c0-2.6 2-4.6 4.6-4.6 2.4 0 4.2 1.6 4.8 3.8.6-2.2 2.4-3.8 4.8-3.8 2.6 0 4.6 2 4.6 4.6 0 3.4-2.8 6.6-7 8Z" fill="url(#${k}-a)"/>
      <path d="M23.6 24.4C19.4 25.8 16.6 29 16.6 32.4c0 2.6 2 4.6 4.6 4.6 2.4 0 4.2-1.6 4.8-3.8.6 2.2 2.4 3.8 4.8 3.8 2.6 0 4.6-2 4.6-4.6 0-3.4-2.8-6.6-7-8Z" fill="url(#${k}-b)"/>
      <path d="M22.6 23.4C21.2 19.4 18.4 16.6 15.4 16.6c-2.6 0-4.6 2-4.6 4.6 0 2.4 1.6 4.2 3.8 4.8-2.2.6-3.8 2.4-3.8 4.8 0 2.6 2 4.6 4.6 4.6 3 0 5.8-2.8 7.2-6.8Z" fill="url(#${k}-a)" opacity=".92"/>
      <path d="M25 23.4c1.4-4 4.2-6.8 7.2-6.8 2.6 0 4.6 2 4.6 4.6 0 2.4-1.6 4.2-3.8 4.8 2.2.6 3.8 2.4 3.8 4.8 0 2.6-2 4.6-4.6 4.6-3 0-5.8-2.8-7.2-6.8Z" fill="url(#${k}-b)" opacity=".92"/>
    </g>
    <path d="M19.4 12.4c1.4-.8 3-.6 4.2.4" stroke="#f0ffd0" stroke-opacity=".8" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    <path d="M24 23.4v18" stroke="url(#${k}-b)" stroke-width="2" stroke-linecap="round"/>
    <path d="M24 23.4c3.6 1.4 6 4.4 7 8" stroke="#f0ffd0" stroke-opacity=".5" stroke-width="1.2" fill="none" stroke-linecap="round"/>
    ${spark(32.6, 12.4, 2.4, '#e8ffd0', 0.9)}
    ${spark(14.4, 28.4, 1.8, '#d0ffb0', 0.6)}
  `);

  ITEM.earring = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-s`, [[0, '#e8ffff'], [0.35, '#7ce8e0'], [0.7, '#23a8b0'], [1, '#0b5566']], 0, 0, 1, 1),
  ], `
    ${shadow(8)}
    <path d="M18.6 8.4c6.6-1.6 12.4 2.6 12.4 8.6 0 3.4-2.4 6-6 6" stroke="url(#${k}-g)" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <circle cx="24" cy="23.4" r="3" fill="url(#${k}-g)"/>
    <circle cx="24" cy="23.4" r="1.4" fill="#fff6d0" opacity=".7"/>
    <path d="M24 26.4c4.2 2.2 6.4 6.2 6.4 10.2 0 2.8-2.6 5-6.4 5s-6.4-2.2-6.4-5c0-4 2.2-8 6.4-10.2Z" fill="url(#${k}-s)" stroke="rgba(6,60,70,.4)" stroke-width=".5"/>
    <path d="M24 31.4c2.4 1.6 3.6 4 3.6 6.2 0 1.6-1.6 3-3.6 3s-3.6-1.4-3.6-3c0-2.2 1.2-4.6 3.6-6.2Z" fill="#c8fffb" opacity=".45"/>
    <path d="M20.4 12.4c1-1.8 2.6-2.8 4.4-3" stroke="#fffbe8" stroke-opacity=".8" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    ${spark(30.6, 18.4, 2.2, '#d8fffb', 0.85)}
  `);

  ITEM.amulet = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-a`, [[0, '#8f7ad6'], [0.35, '#4b2f9c'], [0.7, '#251452'], [1, '#0e0726']], 0, 0, 1, 1),
    R(`${k}-e`, [[0, '#d8fff6'], [0.4, '#4fe0d0'], [1, '#0b6f7a']], 0.4, 0.35, 0.85),
  ], `
    ${shadow(9)}
    <path d="M12.6 8.4c1 6.4 5.4 11.4 11.4 11.4s10.4-5 11.4-11.4" stroke="url(#${k}-g)" stroke-width="1.4" fill="none" stroke-dasharray="2.4 2"/>
    <path d="M24 14.4c7 0 12.4 5.6 12.4 12.4S31 39.6 24 39.6 11.6 34 11.6 26.8 17 14.4 24 14.4Z" fill="url(#${k}-a)" stroke="url(#${k}-g)" stroke-width="1.6"/>
    <path d="M24 18.4c4.8 0 8.4 3.8 8.4 8.4 0 4.6-3.6 8.4-8.4 8.4" fill="none" stroke="#c8a8ff" stroke-opacity=".45" stroke-width="1"/>
    <ellipse cx="24" cy="26.4" rx="6.2" ry="4.4" fill="url(#${k}-e)"/>
    <circle cx="24" cy="26.4" r="2.2" fill="#06222a"/>
    <circle cx="24.8" cy="25.4" r=".9" fill="#e8fffb" opacity=".9"/>
    <path d="M24 14.4 24 18.4" stroke="url(#${k}-g)" stroke-width="2"/>
    <circle cx="24" cy="15.4" r="1.8" fill="url(#${k}-g)"/>
    ${spark(33.4, 18.4, 2.2, '#e0d4ff', 0.8)}
  `);

  ITEM.brooch = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-r`, [[0, '#ffd6e0'], [0.28, '#ff6a88'], [0.6, '#c8143c'], [1, '#5c0418']], 0, 0, 1, 1),
    L(`${k}-p`, [[0, '#ffffff'], [0.4, '#ffd8f0'], [1, '#c46ae0']], 0, 0, 1, 1),
  ], `
    ${shadow(9)}
    <path d="M24 12.4 29.6 8.4 32.6 14.4 39.4 15.4 36.4 21.6 39.4 27.8 32.6 28.8 29.6 34.8 24 30.8 18.4 34.8 15.4 28.8 8.6 27.8 11.6 21.6 8.6 15.4 15.4 14.4 18.4 8.4Z" fill="url(#${k}-g)" opacity=".95"/>
    <circle cx="24" cy="21.6" r="9.6" fill="url(#${k}-p)" opacity=".55"/>
    <path d="M24 12.6c5 0 9 4 9 9s-4 9-9 9-9-4-9-9 4-9 9-9Z" fill="url(#${k}-r)" stroke="rgba(90,4,24,.4)" stroke-width=".6"/>
    <path d="M24 12.6c5 0 9 4 9 9s-4 9-9 9" fill="#7c0a22" opacity=".35"/>
    <path d="M17.4 17.4c1.6-2.4 4-4 6.6-4.4" stroke="#ffffff" stroke-opacity=".55" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    <circle cx="24" cy="21.6" r="2.4" fill="#ffe9f2" opacity=".6"/>
    ${spark(32.4, 12.4, 2.4, '#fff0f6', 0.9)}
    ${spark(14.4, 27.4, 1.6, '#ffd0e0', 0.6)}
  `);

  ITEM.necklace = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    METAL.silver(`${k}-s`),
    L(`${k}-b`, [[0, '#d8e8ff'], [0.35, '#7fb0ff'], [0.7, '#2f66c8'], [1, '#0b2a63']], 0, 0, 1, 1),
  ], `
    ${shadow(9)}
    <path d="M10.4 8.4c0 12.4 6 20.4 13.6 20.4s13.6-8 13.6-20.4" fill="none" stroke="url(#${k}-g)" stroke-width="1.8" stroke-linecap="round"/>
    <g fill="url(#${k}-s)">
      <circle cx="11.6" cy="13.4" r="1.5"/><circle cx="14.4" cy="19.4" r="1.5"/><circle cx="18.6" cy="24.4" r="1.5"/>
      <circle cx="36.4" cy="13.4" r="1.5"/><circle cx="33.6" cy="19.4" r="1.5"/><circle cx="29.4" cy="24.4" r="1.5"/>
    </g>
    <path d="M24 26.4 30.4 30.6 27.6 38.4 24 41.4 20.4 38.4 17.6 30.6Z" fill="url(#${k}-b)" stroke="url(#${k}-g)" stroke-width="1"/>
    <path d="M24 26.4 30.4 30.6 24 33.4 17.6 30.6Z" fill="#c8e0ff" opacity=".6"/>
    <path d="M24 28.4 26.4 31.4 24 34.4 21.6 31.4Z" fill="#ffffff" opacity=".3"/>
    <circle cx="24" cy="26.4" r="1.8" fill="url(#${k}-g)"/>
    ${spark(31.4, 33.4, 2.2, '#e8f0ff', 0.85)}
  `);

  ITEM.seal = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-w`, [[0, '#ff8a9a'], [0.3, '#d8243c'], [0.65, '#8c0c1c'], [1, '#4a0410']], 0, 0, 1, 1),
    R(`${k}-h`, [[0, '#ffd0c0', 0.5], [1, '#c8102c', 0]]),
  ], `
    ${shadow(9)}
    <ellipse cx="24" cy="26" rx="15" ry="14" fill="url(#${k}-h)"/>
    <path d="M24 9.4c8.6 0 14.6 6 14.6 13.6 0 8-6.4 14.4-14.6 14.4S9.4 31 9.4 23C9.4 15.4 15.4 9.4 24 9.4Z" fill="url(#${k}-w)" stroke="rgba(74,4,16,.5)" stroke-width=".8"/>
    <path d="M24 9.4c-1.8 2.4-2.8 5-2.8 7.8 0 5 3 9 7.4 10.6-1.4 1.6-3.4 2.4-5.6 2.2-6-.6-10-5.8-9.4-11.6.6-5 4.6-8.8 10.4-9Z" fill="#ffffff" opacity=".18"/>
    <circle cx="24" cy="22.4" r="7.2" fill="#6b0a18" opacity=".45"/>
    <path d="M24 17.4 25.6 20.6 29.2 21 26.6 23.4 27.2 27 24 25.4 20.8 27 21.4 23.4 18.8 21 22.4 20.6Z" fill="url(#${k}-g)"/>
    <path d="M19.4 33.4c3 2.2 6.2 2.2 9.2 0" stroke="#4a0410" stroke-opacity=".4" stroke-width="1.2" fill="none"/>
    ${spark(32.4, 12.4, 2.4, '#ffd8dd', 0.85)}
  `);

  ITEM.anklet = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    METAL.silver(`${k}-s`),
    L(`${k}-j`, [[0, '#a8ffe4'], [0.5, '#2fb894'], [1, '#0b5e52']], 0, 0, 1, 1),
  ], `
    ${shadow(10)}
    <ellipse cx="24" cy="24.4" rx="15.6" ry="11.6" fill="none" stroke="url(#${k}-g)" stroke-width="2" stroke-dasharray="3 2.4"/>
    <ellipse cx="24" cy="24.4" rx="15.6" ry="11.6" fill="none" stroke="#fff6d0" stroke-opacity=".25" stroke-width=".8"/>
    <g fill="url(#${k}-s)">
      <circle cx="13.4" cy="19.4" r="2"/><circle cx="20.4" cy="14.4" r="1.6"/>
      <circle cx="29.4" cy="14.4" r="1.6"/><circle cx="36.4" cy="20.4" r="2"/>
    </g>
    <path d="M24 36.4c2.8-2.4 4.4-5.4 4.4-8.4 0-1.6-1.6-2.8-4.4-3.6-2.8.8-4.4 2-4.4 3.6 0 3 1.6 6 4.4 8.4Z" fill="url(#${k}-j)" stroke="url(#${k}-g)" stroke-width=".9"/>
    <ellipse cx="22.4" cy="29.4" rx="1.4" ry="2.4" fill="#e8fff8" opacity=".55" transform="rotate(-18 22.4 29.4)"/>
    <path d="M11.4 27.4c1 3.4 3.4 6.4 6.4 8.4" stroke="#fffbe8" stroke-opacity=".4" stroke-width="1.2" fill="none" stroke-linecap="round"/>
    ${spark(33.4, 30.4, 2, '#e8fff8', 0.8)}
  `);

  ITEM.bracelet = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-b`, [[0, '#c8f0ff'], [0.35, '#4fa8e8'], [0.7, '#1f5fa8'], [1, '#0a2a52']], 0, 0, 1, 1),
    L(`${k}-p`, [[0, '#f0e0ff'], [0.5, '#a87ce8'], [1, '#4a2088']], 0, 0, 1, 1),
    L(`${k}-t`, [[0, '#d8fff0'], [0.5, '#4ad8b0'], [1, '#0b6a52']], 0, 0, 1, 1),
  ], `
    ${shadow(10)}
    <ellipse cx="24" cy="24.4" rx="16" ry="12.4" fill="none" stroke="url(#${k}-g)" stroke-width="3.4"/>
    <ellipse cx="24" cy="24.4" rx="16" ry="12.4" fill="none" stroke="#fff6d0" stroke-opacity=".28" stroke-width="1"/>
    <g>
      <circle cx="10.4" cy="20.4" r="3.4" fill="url(#${k}-b)"/><circle cx="10.4" cy="28.4" r="3.4" fill="url(#${k}-p)"/>
      <circle cx="37.6" cy="20.4" r="3.4" fill="url(#${k}-t)"/><circle cx="37.6" cy="28.4" r="3.4" fill="url(#${k}-b)"/>
      <circle cx="17.4" cy="13.4" r="2.6" fill="url(#${k}-p)"/><circle cx="30.6" cy="13.4" r="2.6" fill="url(#${k}-t)"/>
    </g>
    <path d="M12.4 17.4 15.4 14" stroke="#ffffff" stroke-opacity=".5" stroke-width="1.2" stroke-linecap="round"/>
    <circle cx="10.4" cy="20.4" r="1.2" fill="#ffffff" opacity=".55"/>
    <circle cx="37.6" cy="28.4" r="1.2" fill="#ffffff" opacity=".4"/>
    ${spark(30.4, 33.4, 2.2, '#e0f6ff', 0.85)}
  `);

  ITEM.goblet = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-w`, [[0, '#ff8a9a'], [0.35, '#c81c3c'], [0.72, '#7a0a20'], [1, '#3c0410']], 0, 0, 1, 1),
    R(`${k}-h`, [[0, '#ffe9a8', 0.45], [1, '#c99a2f', 0]]),
  ], `
    ${shadow(11)}
    <ellipse cx="24" cy="25" rx="16" ry="15" fill="url(#${k}-h)"/>
    <path d="M10.4 9.4h27.2c0 9.4-4 15.6-9.4 17v5.2h5.4c1.2 0 2 .8 2 2s-.8 2-2 2H14.4c-1.2 0-2-.8-2-2s.8-2 2-2h5.4v-5.2c-5.4-1.4-9.4-7.6-9.4-17Z" fill="url(#${k}-g)" stroke="rgba(90,60,6,.4)" stroke-width=".7"/>
    <path d="M12.4 12.4h23.2c-.6 6.2-3.4 10.6-7.4 12.2-1.8.8-2.4 1.6-2.4 3.2v3.4h-3.6v-3.4c0-1.6-.6-2.4-2.4-3.2-4-1.6-6.8-6-7.4-12.2Z" fill="url(#${k}-w)"/>
    <path d="M12.4 13.4c.6 3.6 2 6.6 4 8.6" stroke="#ffb0bc" stroke-opacity=".55" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    <path d="M9.4 9.4h29.2c1.2 0 2 .8 2 1.8s-.8 1.8-2 1.8H9.4c-1.2 0-2-.8-2-1.8s.8-1.8 2-1.8Z" fill="#ffe9a8"/>
    <path d="M14.4 36.6h19.6c1.2 0 2 .8 2 1.8s-.8 1.8-2 1.8H14.4c-1.2 0-2-.8-2-1.8s.8-1.8 2-1.8Z" fill="url(#${k}-g)"/>
    <path d="M17.4 6.4h13.2c1 0 1.6.8 1.6 1.6s-.6 1.6-1.6 1.6H17.4c-1 0-1.6-.8-1.6-1.6s.6-1.6 1.6-1.6Z" fill="url(#${k}-g)" opacity=".8"/>
    ${spark(33.4, 13.4, 2.2, '#fff3c8', 0.85)}
  `);

  ITEM.mask = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-a`, [[0, '#ffffff'], [0.3, '#f6efe2'], [0.62, '#d8c9b2'], [1, '#a8967c']], 0, 0, 1, 1),
    L(`${k}-p`, [[0, '#3a2a6b'], [0.5, '#1b1038'], [1, '#08040f']], 0, 0, 1, 1),
    L(`${k}-r`, [[0, '#ff7d92'], [0.5, '#c8143c'], [1, '#5c0418']], 0, 0, 1, 1),
  ], `
    ${shadow(9.5)}
    <path d="M24 7.6c8.8 0 14.6 4.6 14.6 12 0 4.4-1.6 8.8-4.4 13-2.8 4.2-6.2 7-10.2 7s-7.4-2.8-10.2-7C11 28.4 9.4 24 9.4 19.6c0-7.4 5.8-12 14.6-12Z" fill="url(#${k}-a)" stroke="url(#${k}-g)" stroke-width="1.6"/>
    <path d="M24 7.6c-8.8 0-14.6 4.6-14.6 12 0 2 .3 4 .9 6h27.4c.6-2 .9-4 .9-6 0-7.4-5.8-12-14.6-12Z" fill="#ffffff" opacity=".18"/>
    <path d="M13.6 18.4c1.8-2.6 4.6-4 7.4-3.4 1.6.4 2.6 1.6 2.4 3-.2 2.4-3 4-6.2 3.6-2.6-.3-4.2-1.6-3.6-3.2Z" fill="url(#${k}-p)"/>
    <path d="M34.4 18.4c-1.8-2.6-4.6-4-7.4-3.4-1.6.4-2.6 1.6-2.4 3 .2 2.4 3 4 6.2 3.6 2.6-.3 4.2-1.6 3.6-3.2Z" fill="url(#${k}-p)"/>
    <path d="M14.4 17.4c1.6-1.6 3.6-2.2 5.4-1.8" stroke="#8f7cff" stroke-opacity=".75" stroke-width="1.2" fill="none" stroke-linecap="round"/>
    <path d="M33.6 17.4c-1.6-1.6-3.6-2.2-5.4-1.8" stroke="#8f7cff" stroke-opacity=".75" stroke-width="1.2" fill="none" stroke-linecap="round"/>
    <path d="M24 21.4c1.4 1.4 1.4 3 0 4.4-1.4-1.4-1.4-3 0-4.4Z" fill="#c9b69c"/>
    <path d="M18.4 29.4c2 2 4.4 3 7.2 3" stroke="url(#${k}-r)" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    <path d="M18.4 29.4c2 2 4.4 3 7.2 3" stroke="#ffb3c0" stroke-opacity=".5" stroke-width="1" fill="none" stroke-linecap="round"/>
    <path d="M12.4 22.4c-1.4 2.6-1 5.4 1.2 7.2M35.6 22.4c1.4 2.6 1 5.4-1.2 7.2" stroke="url(#${k}-g)" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <path d="M24 7.6c-6 0-10.6 2.2-12.8 6" stroke="url(#${k}-g)" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M11.4 13.4c1.8-2.8 4.8-4.6 8.2-5" stroke="#ffffff" stroke-opacity=".6" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    ${spark(34.4, 11.4, 2.2, '#fff0d8', 0.85)}
    ${spark(14.4, 24.4, 1.6, '#fff4e0', 0.5)}
  `);

  ITEM.compass = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-f`, [[0, '#e8f4ff'], [0.4, '#8fb8e0'], [1, '#2a4a74']], 0, 0, 1, 1),
    L(`${k}-n`, [[0, '#ff8a9a'], [0.5, '#d8243c'], [1, '#7a0a1c']], 0, 0, 1, 1),
  ], `
    ${shadow(9.5)}
    <circle cx="24" cy="24" r="16.4" fill="url(#${k}-g)" stroke="rgba(90,60,6,.5)" stroke-width=".8"/>
    <circle cx="24" cy="24" r="13" fill="url(#${k}-f)" stroke="#fff6d0" stroke-opacity=".5" stroke-width=".8"/>
    <circle cx="24" cy="24" r="13" fill="url(#${k}-gloss)" opacity=".35"/>
    <g stroke="#0e2440" stroke-opacity=".5" stroke-width="1">
      <path d="M24 11v3.4M24 33.6V37M11 24h3.4M33.6 24H37"/>
    </g>
    <path d="M31.4 16.6 25.8 25.4 24 31.4 22.2 25.4 16.6 16.6 24 20.6Z" fill="#2a4a74" opacity=".35"/>
    <path d="M24 13.4 27.4 24 24 22 20.6 24Z" fill="url(#${k}-n)"/>
    <path d="M24 34.6 20.6 24 24 26 27.4 24Z" fill="#e8f4ff" opacity=".9"/>
    <circle cx="24" cy="24" r="1.8" fill="url(#${k}-g)"/>
    <circle cx="24" cy="9.4" r="1.8" fill="url(#${k}-g)"/>
    <path d="M15.4 15.4c1.4-1.4 3-2.4 4.8-3" stroke="#ffffff" stroke-opacity=".6" stroke-width="1.2" fill="none" stroke-linecap="round"/>
    ${spark(33.4, 14.4, 2.2, '#fff3c8', 0.85)}
  `);

  ITEM.crown = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-r`, [[0, '#ffd0dc'], [0.35, '#ff4d6d'], [0.7, '#a00c28'], [1, '#4a0410']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#d8f0ff'], [0.4, '#5aa9ff'], [1, '#123a86']], 0, 0, 1, 1),
    auraGold(k, 0.45),
  ], `
    ${shadow(11)}
    <ellipse cx="24" cy="24" rx="19" ry="18" fill="url(#${k}-halo)"/>
    <path d="M8.4 17.4 14.6 24.6 18.4 11.4 24 24.4 29.6 11.4 33.4 24.6 39.6 17.4 37.4 34.4 10.6 34.4Z" fill="url(#${k}-g)" stroke="rgba(90,60,6,.45)" stroke-width=".8"/>
    <path d="M8.4 17.4 14.6 24.6 18.4 11.4 21.6 24.6Z" fill="#fff6d0" opacity=".3"/>
    <path d="M10.6 31.4 37.4 31.4 37.4 35.4c0 1.2-.8 2-2 2H12.6c-1.2 0-2-.8-2-2Z" fill="url(#${k}-g)" stroke="rgba(90,60,6,.4)" stroke-width=".6"/>
    <circle cx="18.4" cy="11.4" r="2.6" fill="url(#${k}-r)"/>
    <circle cx="29.6" cy="11.4" r="2.6" fill="url(#${k}-b)"/>
    <circle cx="24" cy="26.4" r="3.2" fill="url(#${k}-r)"/>
    <circle cx="24" cy="26.4" r="1.2" fill="#ffe0e6" opacity=".75"/>
    <path d="M12.6 27.4h4.4M31 27.4h4.4" stroke="#fff6d0" stroke-opacity=".45" stroke-width="1.2" stroke-linecap="round"/>
    <path d="M11.4 29.4h25.2" stroke="#8a6010" stroke-opacity=".35" stroke-width=".8"/>
    ${spark(34.4, 15.4, 2.6, '#fff3c8', 0.9)}
    ${spark(13.4, 22.4, 1.8, '#ffe9a8', 0.65)}
  `);

  ITEM.hourglass = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-s`, [[0, '#ffd98a'], [0.45, '#e8a03c'], [1, '#8a5210']], 0, 0, 1, 1),
    L(`${k}-g2`, [[0, '#ffffff', 0.55], [0.5, '#cdeeff', 0.22], [1, '#8fd0f0', 0.12]], 0, 0, 1, 1),
  ], `
    ${shadow(9.5)}
    <path d="M14.4 7.4h19.2v3.2c0 5-3.6 9.6-7.2 13.4 3.6 3.8 7.2 8.4 7.2 13.4v3.2H14.4v-3.2c0-5 3.6-9.6 7.2-13.4-3.6-3.8-7.2-8.4-7.2-13.4Z" fill="url(#${k}-g2)" stroke="rgba(160,210,240,.5)" stroke-width=".8"/>
    <path d="M18.4 14.4c1.4 3 3.6 5.6 5.6 7.6-2 2-4.2 4.6-5.6 7.6Z" fill="url(#${k}-s)"/>
    <path d="M24 25.4c2.6 2.4 4.6 4.8 5.6 7.6H18.4c1-2.8 3-5.2 5.6-7.6Z" fill="url(#${k}-s)" opacity=".85"/>
    <path d="M22.4 17.4h3.2l-1.6 4Z" fill="url(#${k}-s)" opacity=".8"/>
    <path d="M13.4 6.4h21.2c1 0 1.8.8 1.8 1.8s-.8 1.8-1.8 1.8H13.4c-1 0-1.8-.8-1.8-1.8s.8-1.8 1.8-1.8Z" fill="url(#${k}-g)"/>
    <path d="M13.4 38.4h21.2c1 0 1.8.8 1.8 1.8s-.8 1.8-1.8 1.8H13.4c-1 0-1.8-.8-1.8-1.8s.8-1.8 1.8-1.8Z" fill="url(#${k}-g)"/>
    <path d="M17.4 10.4c.4 3.4 2.4 6.4 4.6 8.6" stroke="#ffffff" stroke-opacity=".55" stroke-width="1.2" fill="none" stroke-linecap="round"/>
    ${spark(32.4, 13.4, 2, '#fff3c8', 0.8)}
  `);

  ITEM.rune_tablet = (k) => svg(k, [
    L(`${k}-a`, [[0, '#9aa0a8'], [0.35, '#666d78'], [0.7, '#3a4049'], [1, '#1a1e24']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#c8ced8'], [0.5, '#7a828e'], [1, '#3c424b']], 0, 0, 1, 1),
    L(`${k}-r`, [[0, '#e8fffb'], [0.4, '#5be0d4'], [1, '#0f8f92']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#7cf0e6', 0.5], [1, '#18b0a8', 0]]),
  ], `
    ${shadow(11)}
    <ellipse cx="24" cy="25" rx="15" ry="16" fill="url(#${k}-g)"/>
    <path d="M14.4 38.4 12.4 14.4 18.6 6.4 31.4 7.4 35.6 15.4 33.4 38.4 20.4 40.4Z" fill="url(#${k}-a)" stroke="rgba(0,0,0,.45)" stroke-width=".6"/>
    <path d="M18.6 6.4 31.4 7.4 29.4 12.4 17.4 11.6Z" fill="url(#${k}-b)" opacity=".85"/>
    <path d="M14.4 38.4 17.4 11.6 29.4 12.4 33.4 38.4 20.4 40.4Z" fill="#2b3038" opacity=".35"/>
    <path d="M20.4 14.4h7.2v16.4c0 2.6-1.4 4.2-3.6 4.2s-3.6-1.6-3.6-4.2Z" fill="none" stroke="url(#${k}-r)" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M24 15.4v17M21.4 20.4h5.2M22.4 16.4 25.6 26.4" stroke="url(#${k}-r)" stroke-width="1.1" stroke-linecap="round"/>
    <path d="M17.4 33.4 24 36 30.4 33.4" stroke="#8ff0e8" stroke-opacity=".5" stroke-width="1.1" fill="none"/>
    ${spark(24, 24, 3, '#e8fffd', 0.5)}
  `);

  ITEM.lantern = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-b`, [[0, '#fff3c4'], [0.4, '#ffce5c'], [1, '#c47a10']], 0, 0, 1, 1),
    R(`${k}-h`, [[0, '#ffd88a', 0.6], [0.55, '#ffb347', 0.22], [1, '#ff8a00', 0]]),
  ], `
    ${shadow(9)}
    <ellipse cx="24" cy="25" rx="18" ry="17" fill="url(#${k}-h)"/>
    <path d="M24 5.4c-1.4 0-2.4 1-2.4 2.4v1.6h4.8V7.8c0-1.4-1-2.4-2.4-2.4Z" fill="url(#${k}-g)" stroke="rgba(90,60,6,.4)" stroke-width=".5"/>
    <path d="M14.4 12.4h19.2l2.4 4.4H12Z" fill="url(#${k}-g)"/>
    <path d="M16.4 17.4h15.2v15.4c0 1.4-1 2.4-2.4 2.4H18.8c-1.4 0-2.4-1-2.4-2.4Z" fill="url(#${k}-b)" opacity=".9"/>
    <path d="M18.4 19.4h11.2v11.4H18.4Z" fill="#3c1c04" opacity=".35"/>
    <path d="M24 20.4c1.8 2 2.8 3.6 2.8 5.4 0 1.8-1.2 3-2.8 3s-2.8-1.2-2.8-3c0-1.8 1-3.4 2.8-5.4Z" fill="#fffbe0"/>
    <g stroke="url(#${k}-g)" stroke-width="1.8" fill="none">
      <path d="M16.4 17.4v15.4M31.6 17.4v15.4M14 17.4h20"/>
    </g>
    <path d="M13.4 35.4h21.2c1 0 1.8.8 1.8 1.8s-.8 1.8-1.8 1.8H13.4c-1 0-1.8-.8-1.8-1.8s.8-1.8 1.8-1.8Z" fill="url(#${k}-g)"/>
    ${spark(32.4, 12.4, 2.2, '#fff3c8', 0.85)}
  `);

  ITEM.relic = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-a`, [[0, '#f6e6c8'], [0.28, '#d8b784'], [0.6, '#a87c4a'], [1, '#573818']], 0, 0, 1, 1),
    L(`${k}-p`, [[0, '#9fe4ff'], [0.45, '#2f7fc8'], [1, '#0b2f5e']], 0, 0, 1, 1),
    R(`${k}-h`, [[0, '#ffe9b8', 0.4], [1, '#c99a4f', 0]]),
  ], `
    ${shadow(11)}
    <ellipse cx="24" cy="25" rx="16" ry="15" fill="url(#${k}-h)"/>
    <path d="M19.4 5.4h9.2l1.2 7.2c4.4 1.4 7.4 5.4 7.4 10 0 3-1.2 5.6-3.2 7.4 1.8 2.8 2.8 6 2.8 9.2H13.2c0-3.2 1-6.4 2.8-9.2-2-1.8-3.2-4.4-3.2-7.4 0-4.6 3-8.6 7.4-10Z" fill="url(#${k}-a)" stroke="rgba(70,44,16,.5)" stroke-width=".7"/>
    <path d="M18.4 5.4h11.2c1 0 1.6.8 1.6 1.6s-.6 1.6-1.6 1.6H18.4c-1 0-1.6-.8-1.6-1.6s.6-1.6 1.6-1.6Z" fill="url(#${k}-g)"/>
    <path d="M17.4 8.4h13.2l-1 3.2H18.4Z" fill="#c99a4f" opacity=".55"/>
    <path d="M12.4 20.4c-2.4 0-4.4 1.8-4.4 4 0 2 1.6 3.6 3.6 4M35.6 20.4c2.4 0 4.4 1.8 4.4 4 0 2-1.6 3.6-3.6 4" stroke="url(#${k}-g)" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M24 6.4c4.4 1.4 7.4 5.4 7.4 10 0 3-1.2 5.6-3.2 7.4-1.4 2.2-2.2 4.4-2.4 6.8H21.8c-.2-2.4-1-4.6-2.4-6.8-2-1.8-3.2-4.4-3.2-7.4 0-4.6 3-8.6 7.4-10Z" fill="#ffffff" opacity=".12"/>
    <path d="M12.4 24.4h23.2v3.6H12.4Z" fill="url(#${k}-g)"/>
    <path d="M12.4 24.4h23.2v1.4H12.4Z" fill="#fff6d8" opacity=".55"/>
    <path d="M14.4 32.4h19.2l.6 3.2H13.8Z" fill="url(#${k}-g)" opacity=".85"/>
    <path d="M24 13.4c3 2.4 4.6 5 4.6 7.8 0 2.8-2 4.8-4.6 4.8s-4.6-2-4.6-4.8c0-2.8 1.6-5.4 4.6-7.8Z" fill="url(#${k}-p)" opacity=".55"/>
    <circle cx="24" cy="19.4" r="2.6" fill="#dff4ff" opacity=".55"/>
    <path d="M17.4 20.4c.6-2.6 2.6-4.8 5.2-5.8" stroke="#fff6e0" stroke-opacity=".55" stroke-width="1.2" fill="none" stroke-linecap="round"/>
    <path d="M17.4 31.4c-1.6 2.2-2.4 4.8-2.4 7.4M30.6 31.4c1.6 2.2 2.4 4.8 2.4 7.4" stroke="rgba(80,52,20,.35)" stroke-width="1.1" fill="none"/>
    ${spark(32.4, 12.4, 2.2, '#fff0d4', 0.85)}
  `);

  ITEM.undying_heart = (k) => svg(k, [
    L(`${k}-a`, [[0, '#ffe0e6'], [0.2, '#ff5c7a'], [0.5, '#d8102f'], [0.78, '#8c0620'], [1, '#4a0210']], 0, 0, 1, 1),
    METAL.gold(`${k}-g`),
    L(`${k}-f`, [[0, '#fff3b0'], [0.4, '#ffb347'], [0.75, '#ff6a10'], [1, '#a82404']], 0, 0, 1, 1),
    R(`${k}-h`, [[0, '#ff5c7a', 0.55], [0.6, '#ff3a5c', 0.2], [1, '#ff2050', 0]]),
    auraGold(k, 0.4),
  ], `
    ${shadow(10)}
    <ellipse cx="24" cy="25" rx="19" ry="18" fill="url(#${k}-halo)"/>
    <ellipse cx="24" cy="26" rx="15" ry="14" fill="url(#${k}-h)"/>
    <path d="M24 38.4c-9.4-5.4-15.4-11.4-15.4-18.4 0-4.6 3.2-8 7.6-8 3 0 5.8 1.6 7.8 4 2-2.4 4.8-4 7.8-4 4.4 0 7.6 3.4 7.6 8 0 7-6 13-15.4 18.4Z" fill="url(#${k}-a)" stroke="url(#${k}-g)" stroke-width="1"/>
    <path d="M24 34.4c-6.6-4-11.4-8.6-11.4-14 0-3 2-5.4 5-5.4 2.4 0 4.6 1.6 6.4 4" fill="#ffffff" opacity=".16"/>
    <path d="M24 32.4c-.8-4.6.6-8.4 3.6-11.4-1 3.4-.4 6 1.6 7.8 1.6 1.4 2 2.8 1.2 4.2-.8 1.4-2.6 2-4.4 1.6" fill="url(#${k}-f)" opacity=".9"/>
    <path d="M24 30.4c-1.4-2.4-1-4.4.8-6.2-.4 1.8.2 3 1.2 3.8" fill="#fffbe0" opacity=".7"/>
    <path d="M34.4 9.4c1 1.6 1 3.6 0 5.2" stroke="#ffe9a8" stroke-opacity=".6" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    ${spark(33.4, 14.4, 2.6, '#ffe0e6', 0.9)}
  `);

  ITEM.obelisk = (k) => svg(k, [
    L(`${k}-a`, [[0, '#5a5478'], [0.28, '#332c4e'], [0.6, '#1b1430'], [1, '#0a0714']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#8f7ad6'], [0.5, '#5a3fb0'], [1, '#2a1466']], 0, 0, 1, 1),
    L(`${k}-r`, [[0, '#f0d6ff'], [0.4, '#c07bff'], [1, '#5a1fb0']], 0, 0, 1, 1),
    R(`${k}-h`, [[0, '#a87cff', 0.5], [0.6, '#7a3fe0', 0.18], [1, '#4a1080', 0]]),
  ], `
    ${shadow(11)}
    <ellipse cx="24" cy="26" rx="17" ry="18" fill="url(#${k}-h)"/>
    <path d="M24 3.6 29.4 9.4 31.4 35.4 16.6 35.4 18.6 9.4Z" fill="url(#${k}-a)" stroke="rgba(130,100,220,.3)" stroke-width=".6"/>
    <path d="M24 3.6 29.4 9.4 24 12.4 18.6 9.4Z" fill="url(#${k}-b)" opacity=".75"/>
    <path d="M24 5.6 27.4 9.2 24 10.6 20.6 9.2Z" fill="#e0c8ff" opacity=".6"/>
    <path d="M19.4 14.4h9.2v1.4h-9.2ZM20.4 20.4h7.2v1.4h-7.2ZM21.4 26.4h5.2v1.4h-5.2Z" fill="url(#${k}-r)" opacity=".9"/>
    <path d="M24 15.4v16" stroke="url(#${k}-r)" stroke-width="1.2" opacity=".8"/>
    <path d="M18.6 11.4 24 14.4 29.4 11.4" stroke="url(#${k}-r)" stroke-width="1" fill="none" opacity=".6"/>
    <path d="M14.4 35.4h19.2l2.4 4.2H12Z" fill="url(#${k}-b)" stroke="rgba(120,90,200,.3)" stroke-width=".5"/>
    <path d="M14.4 35.4h19.2l1 1.8H13.4Z" fill="#c8a8ff" opacity=".3"/>
    <path d="M20.4 8.4 24 5.4 27.6 8.4" stroke="#f0d6ff" stroke-opacity=".5" stroke-width="1" fill="none"/>
    ${spark(32.4, 22.4, 2.4, '#efe0ff', 0.85)}
    ${spark(15.4, 28.4, 1.6, '#d8c0ff', 0.6)}
  `);

  ITEM.celestial_scepter = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-p`, [[0, '#e8d0ff'], [0.35, '#a87cff'], [0.7, '#5a1fb0'], [1, '#22064a']], 0, 0, 1, 1),
    L(`${k}-s`, [[0, '#ffffff'], [0.4, '#ffe9a8'], [1, '#e0a83c']], 0, 0, 1, 1),
    auraGold(k, 0.42),
  ], `
    ${shadow(9)}
    <ellipse cx="24" cy="25" rx="19" ry="18" fill="url(#${k}-halo)"/>
    <path d="M24 17.4v26.4" stroke="url(#${k}-g)" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M23.4 20.4v22" stroke="#fff6d0" stroke-opacity=".35" stroke-width=".9"/>
    <path d="M24 4.4 26.8 14 36.6 14 28.6 20 31.6 29.6 24 23.6 16.4 29.6 19.4 20 11.4 14 21.2 14Z" fill="url(#${k}-s)" stroke="rgba(120,80,10,.4)" stroke-width=".5"/>
    <path d="M24 8.4 25.8 14.4 30.4 14.4 26.4 17.6 28.4 22.4 24 19.4 19.6 22.4 21.6 17.6 17.6 14.4 22.2 14.4Z" fill="url(#${k}-p)" opacity=".9"/>
    <circle cx="24" cy="13.4" r="2.4" fill="#ffffff" opacity=".8"/>
    <path d="M24 14.4 24 23.4" stroke="#ffffff" stroke-opacity=".45" stroke-width="1"/>
    <circle cx="24" cy="38.4" r="2.4" fill="url(#${k}-p)"/>
    <circle cx="24" cy="38.4" r="1" fill="#ffffff" opacity=".75"/>
    <path d="M19.4 30.4h9.2" stroke="url(#${k}-g)" stroke-width="1.6" stroke-linecap="round"/>
    ${spark(33.4, 20.4, 2.4, '#fff3c8', 0.9)}
    ${spark(14.4, 22.4, 1.8, '#e8d0ff', 0.7)}
  `);

  ITEM.seraph_wings = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-w`, [[0, '#ffffff'], [0.3, '#f4f9ff'], [0.65, '#d6e6fa'], [1, '#a6c0dc']], 0, 0, 1, 1),
    L(`${k}-w2`, [[0, '#ffffff'], [0.5, '#e4eeff'], [1, '#b6cce6']], 0, 0, 1, 1),
    R(`${k}-h`, [[0, '#ffffff', 0.9], [0.5, '#e0f0ff', 0.32], [1, '#a0ccff', 0]]),
    auraGold(k, 0.4),
  ], `
    ${shadow(11)}
    <ellipse cx="24" cy="24" rx="20" ry="19" fill="url(#${k}-halo)"/>
    <ellipse cx="24" cy="20" rx="7.6" ry="12" fill="url(#${k}-h)" opacity=".9"/>
    <g fill="url(#${k}-w)" stroke="rgba(150,180,215,.55)" stroke-width=".5">
      <path d="M21 15.4C16.4 11 10.4 8.6 4.6 9.4c.8 5.2 3.6 9.8 8 12.8 2.6 1.8 5.4 2.6 8 2.6Z"/>
      <path d="M27 15.4C31.6 11 37.6 8.6 43.4 9.4c-.8 5.2-3.6 9.8-8 12.8-2.6 1.8-5.4 2.6-8 2.6Z"/>
    </g>
    <g fill="url(#${k}-w2)" stroke="rgba(150,180,215,.45)" stroke-width=".5" opacity=".95">
      <path d="M20.6 22.4c-4-2.6-9.2-3.6-14.4-2.6 1.6 4.4 5 8 9.4 9.8 2 .8 3.8 1 5.4.8Z"/>
      <path d="M27.4 22.4c4-2.6 9.2-3.6 14.4-2.6-1.6 4.4-5 8-9.4 9.8-2 .8-3.8 1-5.4.8Z"/>
      <path d="M21.4 27.4c-3 3.2-7.4 5.2-12 5 1.2 3.4 4 6 7.6 6.6 2.6.4 4.6-.4 6-1.8Z"/>
      <path d="M26.6 27.4c3 3.2 7.4 5.2 12 5-1.2 3.4-4 6-7.6 6.6-2.6.4-4.6-.4-6-1.8Z"/>
    </g>
    <g stroke="#ffffff" stroke-opacity=".5" stroke-width=".9" fill="none">
      <path d="M20.4 17.4c-4-3.4-8.6-5.6-13.4-6.4M27.6 17.4c4-3.4 8.6-5.6 13.4-6.4"/>
      <path d="M20.4 23.4c-3.6-2-7.6-3-11.6-2.6M27.6 23.4c3.6-2 7.6-3 11.6-2.6"/>
    </g>
    <path d="M24 8.4v23.4" stroke="url(#${k}-g)" stroke-width="1.8" stroke-linecap="round"/>
    <circle cx="24" cy="7.4" r="2.6" fill="url(#${k}-g)"/>
    <path d="M20.4 32.4h7.2l1 4.6H19.4Z" fill="url(#${k}-g)"/>
    <path d="M20.4 32.4h7.2l.3 1.4h-7.8Z" fill="#fff6d8" opacity=".6"/>
    ${spark(34.4, 13.4, 2.6, '#ffffff', 0.9)}
    ${spark(13.4, 16.4, 2, '#e8f4ff', 0.75)}
  `);

  ITEM.world_seed = (k) => svg(k, [
    L(`${k}-a`, [[0, '#f0ffd0'], [0.24, '#9ee86a'], [0.52, '#3fa63c'], [0.78, '#16602c'], [1, '#062a16']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#fff6d0'], [0.45, '#e8c878'], [1, '#8d6a2c']], 0, 0, 1, 1),
    R(`${k}-h`, [[0, '#c8ffa8', 0.6], [0.5, '#5ae07a', 0.25], [1, '#1a9a4a', 0]]),
    R(`${k}-s`, [[0, '#ffffff', 0.9], [0.6, '#d8ffc0', 0.2], [1, '#a8f090', 0]]),
    auraGold(k, 0.36),
  ], `
    ${shadow(10)}
    <ellipse cx="24" cy="25" rx="20" ry="19" fill="url(#${k}-h)"/>
    <ellipse cx="24" cy="25" rx="18" ry="17" fill="url(#${k}-halo)" opacity=".7"/>
    <circle cx="24" cy="27.4" r="11.4" fill="url(#${k}-a)" stroke="rgba(6,50,24,.4)" stroke-width=".6"/>
    <ellipse cx="24" cy="27.4" rx="11.4" ry="11.4" fill="url(#${k}-s)" opacity=".3"/>
    <path d="M24 16.4c-1 3.6-4.4 5.6-8 5.4 1 4 4.4 6.6 8 6.6 3.6 0 7-2.6 8-6.6-3.6.2-7-1.8-8-5.4Z" fill="#eaffd8" opacity=".55"/>
    <path d="M24 16.4c-1.6 4.6-1.6 12.4 0 22" stroke="#0c4a22" stroke-opacity=".4" stroke-width="1.2"/>
    <path d="M24 22.4c-3.4-2.2-4.8-5-4.4-8.2 3.4.4 5.4 2.6 6.2 6" fill="#b8ff9a" opacity=".9"/>
    <path d="M24 20.4c2.6-3.4 5.8-4.6 9-3.8-.6 3.6-3 5.6-6.4 6" fill="#d8ffc0" opacity=".8"/>
    <path d="M24 12.4c1.8 1 2.6 2.8 2.4 4.6" stroke="#b8ffb0" stroke-opacity=".6" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    <ellipse cx="28" cy="32.4" rx="3.4" ry="2" fill="#ffffff" opacity=".16" transform="rotate(24 28 32.4)"/>
    ${spark(33.4, 15.4, 2.6, '#e8ffd0', 0.9)}
    ${spark(15.4, 30.4, 2, '#d0ffb0', 0.7)}
  `);

  ITEM.aurelia_relic = (k) => svg(k, [
    L(`${k}-a`, [[0, '#fff2c4'], [0.22, '#f0c96b'], [0.48, '#c98a2e'], [0.74, '#7b4bb8'], [1, '#2a1050']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#e8f4ff'], [0.35, '#8ec8ff'], [0.7, '#5a6cff'], [1, '#241a6a']], 0, 0, 1, 1),
    L(`${k}-c`, [[0, '#ffffff'], [0.5, '#d8b8ff'], [1, '#6a3fd0']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 0.95], [0.3, '#ffe9a8', 0.7], [0.7, '#b47cff', 0.35], [1, '#4a1f8a', 0]]),
    R(`${k}-pulse`, [[0, '#ffe9a8', 0.55], [0.55, '#b47cff', 0.18], [1, '#5aa9ff', 0]]),
    auraGold(k, 0.55),
  ], `
    ${shadow(11.5)}
    <ellipse cx="24" cy="24" rx="21.5" ry="21.5" fill="url(#${k}-pulse)"/>
    <ellipse cx="24" cy="24" rx="17.5" ry="17.5" fill="url(#${k}-halo)" opacity=".8"/>
    <path d="M24 5.5 26.9 17.4 38.5 20.3 26.9 23.4 24 35.4 21.1 23.4 9.5 20.3 21.1 17.4Z" fill="url(#${k}-a)" stroke="rgba(60,30,10,.35)" stroke-width=".5"/>
    <path d="M24 8.4 26.2 17.8 35.4 20.3 26.2 22.9 24 32.4 21.8 22.9 12.6 20.3 21.8 17.8Z" fill="#fff6d8" opacity=".55"/>
    <circle cx="24" cy="20.4" r="5.4" fill="url(#${k}-core)"/>
    <circle cx="24" cy="20.4" r="3.1" fill="#ffffff" opacity=".92"/>
    <path d="M9.5 30.4c3.4 4.6 8 7.2 14.5 7.6 6.5-.4 11.1-3 14.5-7.6-4.4 2.2-9.2 3.4-14.5 3.4s-10.1-1.2-14.5-3.4Z" fill="url(#${k}-b)" opacity=".85"/>
    <path d="M12.5 32.6c3.6 2.6 7.4 3.9 11.5 3.9s7.9-1.3 11.5-3.9c-3.4 1.2-7.2 1.8-11.5 1.8s-8.1-.6-11.5-1.8Z" fill="#ffffff" opacity=".22"/>
    <path d="M24 37.4v4.2" stroke="url(#${k}-c)" stroke-width="2" stroke-linecap="round"/>
    <ellipse cx="24" cy="42.2" rx="5.2" ry="1.6" fill="url(#${k}-c)" opacity=".65"/>
    ${spark(35.4, 12.4, 3, '#fff6d8', 0.95)}
    ${spark(12.4, 15.4, 2.2, '#e8f0ff', 0.8)}
    ${spark(33.4, 30.4, 1.8, '#d8b8ff', 0.7)}
  `);

  /* ══════════════════════════════════════════════════════════
     기초 재료 ·Tier 6 — 창세(초희귀)
     세계에 몇천 개뿐인 재료. 금빛 후광과 깊은 우주색으로 구분한다.
     ══════════════════════════════════════════════════════════ */

  MAT.genesis_shard = (k) => svg(k, [
    L(`${k}-a`, [[0, '#f4e6ff'], [0.24, '#c8a2ff'], [0.52, '#7b4bd8'], [0.78, '#3a1a6e'], [1, '#160a2e']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#fff6d8'], [0.5, '#ffd97a'], [1, '#a9761f']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#d8b8ff', 0.6], [0.5, '#7b4bd8', 0.2], [1, '#2a1050', 0]]),
  ], `
    ${shadow(9.5)}
    <ellipse cx="24" cy="24" rx="16.5" ry="16.5" fill="url(#${k}-g)"/>
    <path d="M24 5.6 33.8 13.4 31.2 27.4 24 42.4 16.8 27.4 14.2 13.4Z" fill="url(#${k}-a)" stroke="rgba(20,8,40,.45)" stroke-width=".6"/>
    <path d="M24 9.4 30.6 14.6 28.8 24.4 24 35.4 19.2 24.4 17.4 14.6Z" fill="#ffffff" opacity=".28"/>
    <path d="M24 5.6 24 42.4" stroke="#f4e6ff" stroke-opacity=".35" stroke-width=".9"/>
    <path d="M14.2 13.4 33.8 13.4" stroke="#f4e6ff" stroke-opacity=".25" stroke-width=".9"/>
    <path d="M18.6 26.4 24 16.4 29.4 26.4 24 32.4Z" fill="url(#${k}-b)" opacity=".85"/>
    ${spark(33.4, 11.4, 3, '#fff6d8', 0.95)}
    ${spark(14.4, 31.4, 2, '#e8d8ff', 0.75)}
  `);

  MAT.star_heart = (k) => svg(k, [
    L(`${k}-a`, [[0, '#fffbe0'], [0.22, '#ffe27a'], [0.5, '#ffb347'], [0.78, '#d65a8a'], [1, '#5a1030']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 0.98], [0.34, '#fff0b0', 0.8], [0.72, '#ff9ad0', 0.35], [1, '#8a1a52', 0]]),
    R(`${k}-g`, [[0, '#ffd97a', 0.55], [0.55, '#ff8ab8', 0.18], [1, '#5a1030', 0]]),
  ], `
    ${shadow(9.5)}
    <ellipse cx="24" cy="24" rx="17.5" ry="17.5" fill="url(#${k}-g)"/>
    <path d="M24 39.4c-8.6-6-13.4-11-13.4-16.6 0-4.4 3.2-7.6 7.2-7.6 2.8 0 5 1.6 6.2 3.8 1.2-2.2 3.4-3.8 6.2-3.8 4 0 7.2 3.2 7.2 7.6 0 5.6-4.8 10.6-13.4 16.6Z" fill="url(#${k}-a)" stroke="rgba(60,10,30,.35)" stroke-width=".6"/>
    <path d="M24 34.4c-5.6-4.2-9-7.6-9-11.6 0-2.6 1.8-4.6 4.2-4.6 2 0 3.6 1.4 4.8 3.4 1.2-2 2.8-3.4 4.8-3.4 2.4 0 4.2 2 4.2 4.6 0 4-3.4 7.4-9 11.6Z" fill="#ffffff" opacity=".35"/>
    <circle cx="24" cy="21.4" r="4.2" fill="url(#${k}-core)"/>
    <circle cx="24" cy="21.4" r="2.1" fill="#ffffff"/>
    ${spark(34.4, 12.4, 3.2, '#fffbe0', 0.95)}
    ${spark(13.4, 16.4, 2.2, '#ffe0f0', 0.8)}
    ${spark(31.4, 31.4, 1.8, '#ffd97a', 0.7)}
  `);

  MAT.infinity_crystal = (k) => svg(k, [
    L(`${k}-a`, [[0, '#eaffff'], [0.22, '#7ff0ff'], [0.5, '#2ab8e8'], [0.78, '#1b5a9e'], [1, '#08203e']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.45, '#c8f6ff'], [1, '#4aa8d8']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#a8f4ff', 0.6], [0.5, '#2ab8e8', 0.2], [1, '#08203e', 0]]),
  ], `
    ${shadow(9.5)}
    <ellipse cx="24" cy="24" rx="17" ry="17" fill="url(#${k}-g)"/>
    <path d="M24 4.6 37.4 15.4 32.4 36.4 24 43.4 15.6 36.4 10.6 15.4Z" fill="url(#${k}-a)" stroke="rgba(4,30,54,.45)" stroke-width=".6"/>
    <path d="M24 4.6 30.6 15.4 24 30.4 17.4 15.4Z" fill="#ffffff" opacity=".38"/>
    <path d="M10.6 15.4 17.4 15.4 24 30.4 15.6 36.4Z" fill="#08203e" opacity=".22"/>
    <path d="M37.4 15.4 30.6 15.4 24 30.4 32.4 36.4Z" fill="#ffffff" opacity=".16"/>
    <path d="M24 16.4c2.6 2 4 4.4 4 7s-1.4 5-4 7c-2.6-2-4-4.4-4-7s1.4-5 4-7Z" fill="url(#${k}-b)"/>
    ${spark(34.4, 10.4, 2.8, '#eaffff', 0.9)}
    ${spark(14.4, 26.4, 2, '#c8f6ff', 0.75)}
  `);

  MAT.genesis_ember = (k) => svg(k, [
    L(`${k}-a`, [[0, '#fffdf0'], [0.2, '#ffe27a'], [0.45, '#ff9a3c'], [0.72, '#e0342a'], [1, '#4a0810']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.4, '#ffe9a8'], [1, '#ff9a3c']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#ffd97a', 0.7], [0.45, '#ff6a2a', 0.25], [1, '#4a0810', 0]]),
  ], `
    ${shadow(8.5)}
    <ellipse cx="24" cy="24" rx="18" ry="18" fill="url(#${k}-g)"/>
    <path d="M24 3.6c5.6 7 10.6 12.4 10.6 19.6 0 7.6-4.8 12.4-10.6 12.4s-10.6-4.8-10.6-12.4C13.4 16 18.4 10.6 24 3.6Z" fill="url(#${k}-a)" stroke="rgba(60,6,10,.3)" stroke-width=".6"/>
    <path d="M24 14.4c3.2 4 5.6 6.8 5.6 10.4 0 4.2-2.6 6.8-5.6 6.8s-5.6-2.6-5.6-6.8c0-3.6 2.4-6.4 5.6-10.4Z" fill="url(#${k}-b)" opacity=".9"/>
    <path d="M24 22.4c1.4 1.8 2.2 3 2.2 4.4 0 1.8-1 3-2.2 3s-2.2-1.2-2.2-3c0-1.4.8-2.6 2.2-4.4Z" fill="#ffffff" opacity=".85"/>
    <path d="M24 10.4v-5" stroke="#ffe9a8" stroke-opacity=".55" stroke-width="1.4" stroke-linecap="round"/>
    ${spark(33.4, 13.4, 3, '#fff6d8', 0.95)}
    ${spark(14.4, 30.4, 2, '#ffd0a8', 0.7)}
  `);

  /* ══════════════════════════════════════════════════════════
     완제품 — 창세 등급 (T6 재료 장신구)
     ══════════════════════════════════════════════════════════ */

  ITEM.star_crown = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-a`, [[0, '#fffbe0'], [0.28, '#ffd97a'], [0.6, '#f0a93f'], [1, '#8a5010']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#eaffff'], [0.35, '#9adfff'], [0.72, '#4a7ae8'], [1, '#1a2a6a']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 0.98], [0.34, '#c8f0ff', 0.7], [1, '#4a7ae8', 0]]),
    auraGold(k, 0.6),
  ], `
    ${shadow(11.5)}
    <ellipse cx="24" cy="23" rx="20" ry="20" fill="url(#${k}-halo)" opacity=".85"/>
    <path d="M10.4 33.4 11.6 16.4 18.6 23.4 24 11.4 29.4 23.4 36.4 16.4 37.6 33.4Z" fill="url(#${k}-a)" stroke="rgba(60,30,6,.35)" stroke-width=".6"/>
    <path d="M13.4 30.4 14.2 19.4 19.4 24.4 24 15.4 28.6 24.4 33.8 19.4 34.6 30.4Z" fill="#fff6d8" opacity=".45"/>
    <path d="M10.4 33.4h27.2l-1.4 4.6c-.4 1.4-1.6 2.4-3 2.4H14.8c-1.4 0-2.6-1-3-2.4Z" fill="url(#${k}-g)"/>
    <circle cx="11.6" cy="15.4" r="2.6" fill="url(#${k}-b)"/>
    <circle cx="36.4" cy="15.4" r="2.6" fill="url(#${k}-b)"/>
    <circle cx="24" cy="10.4" r="3" fill="url(#${k}-b)"/>
    <circle cx="24" cy="10.4" r="1.5" fill="url(#${k}-core)"/>
    ${spark(35.4, 26.4, 3.2, '#fffbe0', 0.95)}
    ${spark(13.4, 25.4, 2.2, '#eaffff', 0.8)}
    ${spark(27.4, 7.4, 2.4, '#ffffff', 0.85)}
  `);

  ITEM.worldheart = (k) => svg(k, [
    L(`${k}-a`, [[0, '#fff0f4'], [0.22, '#ff9ab8'], [0.5, '#e0346a'], [0.78, '#7a0a3a'], [1, '#2a0216']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#eaffff'], [0.4, '#9adfff'], [1, '#3a6ae8']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 0.98], [0.3, '#ffe9a8', 0.8], [0.7, '#ff8ab8', 0.4], [1, '#7a0a3a', 0]]),
    R(`${k}-g`, [[0, '#ffd97a', 0.55], [0.5, '#ff6a9a', 0.2], [1, '#2a0216', 0]]),
    auraGold(k, 0.5),
  ], `
    ${shadow(11.5)}
    <ellipse cx="24" cy="24" rx="21" ry="21" fill="url(#${k}-g)"/>
    <ellipse cx="24" cy="24" rx="17" ry="17" fill="url(#${k}-halo)" opacity=".75"/>
    <path d="M24 41.4c-9.6-6.6-15-12.2-15-18.4 0-4.8 3.6-8.4 8-8.4 3 0 5.6 1.8 7 4.2 1.4-2.4 4-4.2 7-4.2 4.4 0 8 3.6 8 8.4 0 6.2-5.4 11.8-15 18.4Z" fill="url(#${k}-a)" stroke="rgba(50,4,22,.4)" stroke-width=".7"/>
    <path d="M24 36.4c-6.4-4.6-10.2-8.6-10.2-13 0-3 2-5.2 4.8-5.2 2.2 0 4 1.6 5.4 3.8 1.4-2.2 3.2-3.8 5.4-3.8 2.8 0 4.8 2.2 4.8 5.2 0 4.4-3.8 8.4-10.2 13Z" fill="#ffffff" opacity=".3"/>
    <circle cx="24" cy="23.4" r="5.4" fill="url(#${k}-core)"/>
    <circle cx="24" cy="23.4" r="2.6" fill="#ffffff"/>
    <path d="M11.4 22.4c-3 1-5 3.2-5 6 0 3.4 3 6 6.6 6" stroke="url(#${k}-b)" stroke-width="1.6" fill="none" stroke-opacity=".7" stroke-linecap="round"/>
    <path d="M36.6 22.4c3 1 5 3.2 5 6 0 3.4-3 6-6.6 6" stroke="url(#${k}-b)" stroke-width="1.6" fill="none" stroke-opacity=".7" stroke-linecap="round"/>
    ${spark(34.4, 12.4, 3.4, '#fff0f4', 0.95)}
    ${spark(13.4, 15.4, 2.2, '#ffe9a8', 0.8)}
    ${spark(30.4, 33.4, 1.8, '#9adfff', 0.7)}
  `);

  /* ══════════════════════════════════════════════════════════
     기초 재료 · Tier 6 — 초월(최상위 극희귀)
     AURELIA 1.8에서 추가된 네 가지. 세계에 수천 개뿐인 재료로,
     유리 결정의 깊은 광채와 금빛 후광으로 창세 재료보다 한 단계 위를 표현한다.
     ══════════════════════════════════════════════════════════ */

  MAT.mythic_fragment = (k) => svg(k, [
    L(`${k}-a`, [[0, '#fff4ff'], [0.2, '#e6bcff'], [0.46, '#a45cf0'], [0.74, '#4e1a92'], [1, '#180632']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#fffbe6'], [0.42, '#ffd97a'], [1, '#a9761f']], 0, 0, 1, 1),
    L(`${k}-c`, [[0, '#ffffff'], [0.6, '#c9a8ff'], [1, '#6a2fc0']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#d0a0ff', 0.62], [0.5, '#7b3bd8', 0.2], [1, '#1a0632', 0]]),
  ], `
    ${shadow(9.5)}
    <ellipse cx="24" cy="24" rx="17.5" ry="17.5" fill="url(#${k}-g)"/>
    <path d="M24 4.4 33.6 12.6 31.2 26.4 24 43.4 16.8 26.4 14.4 12.6Z" fill="url(#${k}-a)" stroke="rgba(24,6,50,.5)" stroke-width=".6"/>
    <path d="M24 4.4 27.6 12.6 24 30.4 20.4 12.6Z" fill="#ffffff" opacity=".34"/>
    <path d="M33.6 12.6 31.2 26.4 24 43.4 26.2 24.4Z" fill="#2a0a56" opacity=".28"/>
    <path d="M14.4 12.6 16.8 26.4 24 43.4 21.8 24.4Z" fill="#ffffff" opacity=".12"/>
    <path d="M17.6 16.4 24 25.4 30.4 16.4 24 10.4Z" fill="url(#${k}-b)" opacity=".9"/>
    <path d="M20.6 17.4 24 21.4 27.4 17.4 24 14.4Z" fill="#fffbe6" opacity=".8"/>
    <path d="M24 28.4 26.6 33.4 24 39.4 21.4 33.4Z" fill="url(#${k}-c)" opacity=".85"/>
    ${spark(34.4, 10.4, 3, '#fff4ff', 0.95)}
    ${spark(14.4, 30.4, 2.2, '#e6bcff', 0.75)}
    ${spark(31.4, 30.4, 1.6, '#ffd97a', 0.65)}
  `);

  MAT.eternal_crownstone = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-a`, [[0, '#ffffff'], [0.18, '#d8fbff'], [0.42, '#6fe6ff'], [0.68, '#2a86d8'], [1, '#123a7a']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#fffbe6'], [0.45, '#ffe27a'], [1, '#c98a2e']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 0.98], [0.35, '#d8fbff', 0.8], [0.75, '#4ab8ff', 0.35], [1, '#123a7a', 0]]),
    R(`${k}-h`, [[0, '#ffe9a8', 0.5], [0.55, '#ffc95c', 0.16], [1, '#8a5010', 0]]),
  ], `
    ${shadow(10.5)}
    <ellipse cx="24" cy="24" rx="18" ry="18" fill="url(#${k}-h)"/>
    <path d="M24 4.4 34.4 10.4 37.4 23.4 24 43.4 10.6 23.4 13.6 10.4Z" fill="url(#${k}-a)" stroke="rgba(8,30,64,.5)" stroke-width=".7"/>
    <path d="M24 4.4 28.6 10.4 24 24.4 19.4 10.4Z" fill="#ffffff" opacity=".4"/>
    <path d="M34.4 10.4 37.4 23.4 24 43.4 27.4 22.4Z" fill="#0a2a58" opacity=".24"/>
    <path d="M13.6 10.4 10.6 23.4 24 43.4 20.6 22.4Z" fill="#ffffff" opacity=".14"/>
    <circle cx="24" cy="21.4" r="6.4" fill="url(#${k}-core)"/>
    <circle cx="24" cy="21.4" r="3.2" fill="#ffffff" opacity=".92"/>
    <path d="M11.4 25.4 13.4 11.4 18.4 16.4 24 8.4 29.6 16.4 34.6 11.4 36.6 25.4Z" fill="none" stroke="url(#${k}-g)" stroke-width="2.2" stroke-linejoin="round"/>
    <circle cx="13.4" cy="10.4" r="2" fill="url(#${k}-b)"/>
    <circle cx="34.6" cy="10.4" r="2" fill="url(#${k}-b)"/>
    <circle cx="24" cy="7.6" r="2.4" fill="url(#${k}-b)"/>
    ${spark(35.4, 28.4, 2.8, '#eaffff', 0.9)}
    ${spark(13.4, 17.4, 2, '#fffbe6', 0.75)}
  `);

  MAT.aurelia_crystal = (k) => svg(k, [
    L(`${k}-a`, [[0, '#ffffff'], [0.16, '#ffe9a8'], [0.38, '#ff9ad0'], [0.6, '#a86bff'], [0.82, '#2ab8e8'], [1, '#0a1c3e']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.4, '#ffe9a8'], [1, '#e0a040']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 0.98], [0.3, '#fff0b0', 0.85], [0.65, '#ff9ad0', 0.4], [1, '#5a1060', 0]]),
    R(`${k}-g`, [[0, '#ffd0f0', 0.55], [0.45, '#a86bff', 0.22], [1, '#0a1c3e', 0]]),
  ], `
    ${shadow(9.5)}
    <ellipse cx="24" cy="24" rx="18" ry="18" fill="url(#${k}-g)"/>
    <path d="M24 3.4 36.4 14.4 33.4 33.4 24 44.4 14.6 33.4 11.6 14.4Z" fill="url(#${k}-a)" stroke="rgba(10,20,50,.45)" stroke-width=".6"/>
    <path d="M24 3.4 30.4 14.4 24 28.4 17.6 14.4Z" fill="#ffffff" opacity=".36"/>
    <path d="M36.4 14.4 33.4 33.4 24 44.4 27.4 28.4Z" fill="#0a1c3e" opacity=".26"/>
    <path d="M11.6 14.4 14.6 33.4 24 44.4 20.6 28.4Z" fill="#ffffff" opacity=".15"/>
    <path d="M24 16.4 28.4 24.4 24 34.4 19.6 24.4Z" fill="url(#${k}-core)"/>
    <path d="M24 20.4 26.2 24.4 24 29.4 21.8 24.4Z" fill="#ffffff" opacity=".9"/>
    <path d="M24 3.4 24 16.4M11.6 14.4 19.6 22.4M36.4 14.4 28.4 22.4" stroke="#ffffff" stroke-opacity=".35" stroke-width=".9"/>
    ${spark(34.4, 9.4, 3.2, '#ffffff', 0.95)}
    ${spark(13.4, 27.4, 2.2, '#ffe9a8', 0.8)}
    ${spark(31.4, 34.4, 1.8, '#ff9ad0', 0.7)}
  `);

  MAT.primordial_light = (k) => svg(k, [
    L(`${k}-a`, [[0, '#ffffff'], [0.22, '#fff6d0'], [0.5, '#ffd97a'], [0.76, '#ff9a3c'], [1, '#8a2a10']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 0.98], [0.28, '#fff6d0', 0.9], [0.6, '#ffcf5c', 0.5], [1, '#ff6a2a', 0]]),
    R(`${k}-g`, [[0, '#fff0b0', 0.7], [0.45, '#ffb347', 0.28], [1, '#7a1a08', 0]]),
  ], `
    ${shadow(8.5)}
    <ellipse cx="24" cy="24" rx="19" ry="19" fill="url(#${k}-g)"/>
    <g stroke="url(#${k}-a)" stroke-linecap="round" fill="none">
      <path d="M24 2.4 24 10.4" stroke-width="2.2" opacity=".9"/>
      <path d="M24 37.4 24 45.6" stroke-width="2.2" opacity=".9"/>
      <path d="M2.4 24 10.4 24" stroke-width="2.2" opacity=".9"/>
      <path d="M37.4 24 45.6 24" stroke-width="2.2" opacity=".9"/>
      <path d="M8.6 8.6 14.4 14.4M39.4 39.4 33.6 33.6M39.4 8.6 33.6 14.4M8.6 39.4 14.4 33.6" stroke-width="1.7" opacity=".72"/>
    </g>
    <circle cx="24" cy="24" r="11.4" fill="url(#${k}-core)"/>
    <circle cx="24" cy="24" r="7.4" fill="url(#${k}-a)" opacity=".85"/>
    <circle cx="24" cy="24" r="4.4" fill="#ffffff" opacity=".95"/>
    <ellipse cx="24" cy="24" rx="15.4" ry="6.4" fill="none" stroke="#fff6d0" stroke-opacity=".5" stroke-width=".9" transform="rotate(-24 24 24)"/>
    <ellipse cx="24" cy="24" rx="15.4" ry="6.4" fill="none" stroke="#ffd97a" stroke-opacity=".38" stroke-width=".9" transform="rotate(32 24 24)"/>
    ${spark(35.4, 12.4, 3, '#ffffff', 0.95)}
    ${spark(12.4, 33.4, 2.2, '#fff6d0', 0.8)}
  `);

  /* ══════════════════════════════════════════════════════════
     완제품 — 초월 유물 5종 (AURELIA 1.8 엔드게임)
     가격만이 아니라 성능도 종결급 — 금빛 후광 위에 세계관 최상위 장신구를 그린다.
     ══════════════════════════════════════════════════════════ */

  ITEM.sky_ark = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-a`, [[0, '#fffbe6'], [0.24, '#ffe27a'], [0.56, '#e0b04c'], [0.82, '#9a6a1e'], [1, '#4a2c06']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.3, '#c8f0ff'], [0.66, '#6ab8f0'], [1, '#1a3a72']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 0.98], [0.32, '#fff6d0', 0.85], [0.7, '#9adfff', 0.35], [1, '#1a3a72', 0]]),
    R(`${k}-h`, [[0, '#ffe9a8', 0.62], [0.55, '#ffc95c', 0.2], [1, '#5a3a08', 0]]),
  ], `
    ${shadow(12.5)}
    <ellipse cx="24" cy="23" rx="21" ry="21" fill="url(#${k}-h)"/>
    <ellipse cx="24" cy="23" rx="16.5" ry="16.5" fill="url(#${k}-halo)" opacity=".7"/>
    <path d="M9.4 20.4c-3.4-2.6-5.4-6-5.4-9.4 3.4.6 6.4 2.6 8.6 5.4Z" fill="url(#${k}-b)" opacity=".85"/>
    <path d="M38.6 20.4c3.4-2.6 5.4-6 5.4-9.4-3.4.6-6.4 2.6-8.6 5.4Z" fill="url(#${k}-b)" opacity=".85"/>
    <path d="M10.4 22.4h27.2l-1.6 15.4c-.2 1.8-1.7 3.2-3.6 3.2H15.6c-1.9 0-3.4-1.4-3.6-3.2Z" fill="url(#${k}-a)" stroke="rgba(50,30,4,.45)" stroke-width=".7"/>
    <path d="M10.4 22.4h27.2l-.5 4.6H10.9Z" fill="url(#${k}-g)"/>
    <path d="M12.4 15.4c2.6-3.4 6.4-5.4 11.6-5.4s9 2 11.6 5.4c-3.6 2-7.4 3-11.6 3s-8-1-11.6-3Z" fill="url(#${k}-a)" stroke="rgba(50,30,4,.4)" stroke-width=".6"/>
    <path d="M14.4 15.4c2.2-2.2 5.4-3.4 9.6-3.4s7.4 1.2 9.6 3.4c-3 1.2-6.2 1.8-9.6 1.8s-6.6-.6-9.6-1.8Z" fill="#fff6d8" opacity=".55"/>
    <path d="M24 27.4v9.4" stroke="url(#${k}-b)" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="24" cy="24.6" r="4.4" fill="url(#${k}-core)"/>
    <circle cx="24" cy="24.6" r="2.2" fill="#ffffff"/>
    <circle cx="14.4" cy="30.4" r="1.7" fill="url(#${k}-b)"/>
    <circle cx="33.6" cy="30.4" r="1.7" fill="url(#${k}-b)"/>
    <path d="M13.4 36.4h21.2l-1.4 5.4H14.8Z" fill="url(#${k}-g)" opacity=".85"/>
    ${spark(36.4, 10.4, 3.2, '#fffbe6', 0.95)}
    ${spark(11.4, 16.4, 2.2, '#d8f4ff', 0.8)}
    ${spark(31.4, 38.4, 1.8, '#fff6d0', 0.65)}
  `);

  ITEM.primordial_heart = (k) => svg(k, [
    L(`${k}-a`, [[0, '#fff0f6'], [0.2, '#ffb0d0'], [0.48, '#e0346a'], [0.72, '#8a0a48'], [1, '#2a0218']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#fffbe6'], [0.35, '#ffd97a'], [0.7, '#ff9a3c'], [1, '#8a2a10']], 0, 0, 1, 1),
    L(`${k}-c`, [[0, '#eaffff'], [0.5, '#9adfff'], [1, '#3a6ae8']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 0.98], [0.28, '#fff6d0', 0.9], [0.66, '#ff8ab8', 0.45], [1, '#7a0a3a', 0]]),
    R(`${k}-h`, [[0, '#ffd0e0', 0.62], [0.5, '#ff6a9a', 0.22], [1, '#2a0218', 0]]),
  ], `
    ${shadow(12.5)}
    <ellipse cx="24" cy="23.4" rx="21" ry="21" fill="url(#${k}-h)"/>
    <ellipse cx="24" cy="23.4" rx="16.5" ry="16.5" fill="url(#${k}-halo)" opacity=".7"/>
    <path d="M24 42.4c-10-6.8-15.6-12.6-15.6-19 0-5 3.8-8.8 8.4-8.8 3.1 0 5.8 1.9 7.2 4.4 1.4-2.5 4.1-4.4 7.2-4.4 4.6 0 8.4 3.8 8.4 8.8 0 6.4-5.6 12.2-15.6 19Z" fill="url(#${k}-a)" stroke="rgba(50,2,24,.45)" stroke-width=".8"/>
    <path d="M24 37.4c-7.4-5.2-11.6-9.6-11.6-14 0-3.2 2.2-5.6 5.2-5.6 2.4 0 4.2 1.6 5.4 3.8 1.2-2.2 3-3.8 5.4-3.8 3 0 5.2 2.4 5.2 5.6 0 4.4-4.2 8.8-11.6 14Z" fill="#ffffff" opacity=".22"/>
    <circle cx="24" cy="24.4" r="7.4" fill="url(#${k}-core)"/>
    <circle cx="24" cy="24.4" r="3.4" fill="#ffffff" opacity=".95"/>
    <g stroke="url(#${k}-b)" stroke-width="1.5" fill="none" stroke-linecap="round" opacity=".9">
      <path d="M16.4 24.4 10.4 22.4M31.6 24.4 37.6 26.4"/>
    </g>
    <path d="M9.4 24.4c-2.6.8-4.4 2.6-4.4 5 0 3 2.8 5.4 6.2 5.4" stroke="url(#${k}-c)" stroke-width="1.6" fill="none" opacity=".75" stroke-linecap="round"/>
    <path d="M38.6 24.4c2.6.8 4.4 2.6 4.4 5 0 3-2.8 5.4-6.2 5.4" stroke="url(#${k}-c)" stroke-width="1.6" fill="none" opacity=".75" stroke-linecap="round"/>
    ${spark(35.4, 11.4, 3.4, '#fff0f6', 0.95)}
    ${spark(12.4, 17.4, 2.2, '#fff6d0', 0.8)}
    ${spark(30.4, 34.4, 1.8, '#9adfff', 0.7)}
  `);

  ITEM.dimensional_throne = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-a`, [[0, '#fff0ff'], [0.22, '#c8a8ff'], [0.5, '#7b4bd8'], [0.76, '#3a1a78'], [1, '#12042a']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.35, '#c8f0ff'], [0.72, '#5a9aff'], [1, '#1a2a6a']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 0.98], [0.3, '#e0d0ff', 0.85], [0.66, '#7b4bd8', 0.45], [1, '#12042a', 0]]),
    R(`${k}-h`, [[0, '#e0c8ff', 0.55], [0.52, '#a86bff', 0.2], [1, '#12042a', 0]]),
  ], `
    ${shadow(12.5)}
    <ellipse cx="24" cy="24" rx="21" ry="21" fill="url(#${k}-h)"/>
    <ellipse cx="24" cy="21.4" rx="14.4" ry="14.4" fill="url(#${k}-core)" opacity=".55"/>
    <path d="M24 6.4c7 0 12.4 5.4 12.4 12.4 0 4.4-2.2 8.2-5.6 10.4v4.4h-13.6v-4.4c-3.4-2.2-5.6-6-5.6-10.4C11.6 11.8 17 6.4 24 6.4Z" fill="url(#${k}-a)" stroke="rgba(18,4,42,.5)" stroke-width=".7" opacity=".95"/>
    <ellipse cx="24" cy="18.4" rx="8.4" ry="8.4" fill="none" stroke="#c8f0ff" stroke-opacity=".75" stroke-width="1.2"/>
    <ellipse cx="24" cy="18.4" rx="5.4" ry="5.4" fill="none" stroke="#ffffff" stroke-opacity=".6" stroke-width=".9"/>
    <circle cx="24" cy="18.4" r="2.6" fill="#ffffff" opacity=".95"/>
    <path d="M8.4 35.4h31.2l-1.4 6.4c-.3 1.4-1.5 2.4-3 2.4H12.8c-1.5 0-2.7-1-3-2.4Z" fill="url(#${k}-g)"/>
    <path d="M8.4 35.4h31.2l-.4 1.8H8.8Z" fill="#fff2c4" opacity=".55"/>
    <path d="M10.4 31.4h27.2v4H10.4Z" fill="url(#${k}-b)" opacity=".55"/>
    <path d="M12.4 27.4 6.4 22.4M35.6 27.4 41.6 22.4" stroke="url(#${k}-g)" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="24" cy="9.4" r="2.6" fill="url(#${k}-b)"/>
    <circle cx="24" cy="9.4" r="1.3" fill="#ffffff"/>
    ${spark(36.4, 13.4, 3, '#fff0ff', 0.9)}
    ${spark(11.4, 19.4, 2.2, '#c8f0ff', 0.75)}
    ${spark(30.4, 30.4, 1.6, '#ffe9a8', 0.6)}
  `);

  ITEM.eternal_grail = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-a`, [[0, '#fffbe6'], [0.22, '#ffe27a'], [0.5, '#e0a840'], [0.76, '#a06a18'], [1, '#4a2a04']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.32, '#e8f4ff'], [0.7, '#9adfff'], [1, '#2a6ac0']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 0.98], [0.32, '#fff6d0', 0.85], [0.68, '#9adfff', 0.4], [1, '#2a3a72', 0]]),
    R(`${k}-h`, [[0, '#ffe9a8', 0.62], [0.55, '#ffc95c', 0.2], [1, '#4a2a04', 0]]),
  ], `
    ${shadow(11.5)}
    <ellipse cx="24" cy="23.4" rx="21" ry="21" fill="url(#${k}-h)"/>
    <ellipse cx="24" cy="23.4" rx="16.4" ry="16.4" fill="url(#${k}-halo)" opacity=".7"/>
    <path d="M11.4 10.4h25.2c0 8.4-2.4 14.4-6.6 17.6-2.2 1.7-3.9 2.6-6 2.6s-3.8-.9-6-2.6c-4.2-3.2-6.6-9.2-6.6-17.6Z" fill="url(#${k}-a)" stroke="rgba(50,28,4,.45)" stroke-width=".7"/>
    <path d="M14.4 12.4h19.2c-.3 6.4-2.2 11-5.4 13.6-1.8 1.4-3 2-3.6 2-.7 0-1.9-.6-3.7-2-3.2-2.6-5-7.2-5.5-13.6Z" fill="#ffffff" opacity=".2"/>
    <ellipse cx="24" cy="10.4" rx="12.6" ry="3.4" fill="url(#${k}-g)"/>
    <ellipse cx="24" cy="10.4" rx="10.4" ry="2.4" fill="#4a2a04" opacity=".55"/>
    <ellipse cx="24" cy="10.6" rx="10.4" ry="2.4" fill="url(#${k}-b)" opacity=".9"/>
    <circle cx="24" cy="10.6" r="3.2" fill="url(#${k}-core)"/>
    <circle cx="24" cy="10.6" r="1.5" fill="#ffffff"/>
    <path d="M24 31.4v5.4" stroke="url(#${k}-g)" stroke-width="3" stroke-linecap="round"/>
    <path d="M16.4 40.4h15.2l-1 3.2c-.3 1-1.2 1.6-2.2 1.6H19.6c-1 0-1.9-.6-2.2-1.6Z" fill="url(#${k}-g)"/>
    <path d="M24 16.4c2.6 2 4 4.4 4 7s-1.4 5-4 7c-2.6-2-4-4.4-4-7s1.4-5 4-7Z" fill="url(#${k}-b)" opacity=".55"/>
    <path d="M10.4 13.9c1.6 4 4.4 6.8 8.4 8.4M37.6 13.9c-1.6 4-4.4 6.8-8.4 8.4" stroke="url(#${k}-b)" stroke-width="1.6" fill="none" opacity=".6" stroke-linecap="round"/>
    ${spark(35.4, 12.4, 3.2, '#fffbe6', 0.95)}
    ${spark(12.4, 22.4, 2.2, '#e8f4ff', 0.75)}
    ${spark(30.4, 37.4, 1.8, '#fff6d0', 0.65)}
  `);

  ITEM.infinity_laurel = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-a`, [[0, '#fffbe6'], [0.22, '#ffe27a'], [0.52, '#d9a93f'], [0.8, '#8a5e14'], [1, '#3a2404']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.3, '#e8d0ff'], [0.7, '#a86bff'], [1, '#4a1a8a']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 0.98], [0.3, '#fff6d0', 0.85], [0.68, '#e8c8ff', 0.45], [1, '#4a1a8a', 0]]),
    R(`${k}-h`, [[0, '#ffe9a8', 0.62], [0.55, '#ffc95c', 0.2], [1, '#3a2404', 0]]),
  ], `
    ${shadow(12)}
    <ellipse cx="24" cy="24" rx="21" ry="21" fill="url(#${k}-h)"/>
    <ellipse cx="24" cy="24" rx="16.4" ry="16.4" fill="url(#${k}-halo)" opacity=".65"/>
    <path d="M24 6.4c9.6 0 17.4 7.8 17.4 17.4S33.6 41.2 24 41.2 6.6 33.4 6.6 23.8" fill="none" stroke="url(#${k}-a)" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M24 6.4c-6.2 0-11.4 3.2-14.4 8" fill="none" stroke="url(#${k}-a)" stroke-width="2.6" stroke-linecap="round"/>
    <g fill="url(#${k}-a)">
      <path d="M11.4 11.4c3.2-.6 5.6.6 7 3.2-3 1-5.6.2-7-3.2Z"/>
      <path d="M8.6 17.4c3.2.2 5.4 1.8 6.2 4.6-3.2.4-5.4-.8-6.2-4.6Z"/>
      <path d="M7.4 24.4c3.2.8 5.2 2.8 5.6 5.6-3.2 0-5.2-1.6-5.6-5.6Z"/>
      <path d="M36.6 11.4c-3.2-.6-5.6.6-7 3.2 3 1 5.6.2 7-3.2Z"/>
      <path d="M39.4 17.4c-3.2.2-5.4 1.8-6.2 4.6 3.2.4 5.4-.8 6.2-4.6Z"/>
      <path d="M40.6 24.4c-3.2.8-5.2 2.8-5.6 5.6 3.2 0 5.2-1.6 5.6-5.6Z"/>
      <path d="M37.6 32.4c-3.2-.8-5.8-.2-7.6 2 2.8 1.6 5.6 1 7.6-2Z"/>
      <path d="M10.4 32.4c3.2-.8 5.8-.2 7.6 2-2.8 1.6-5.6 1-7.6-2Z"/>
    </g>
    <path d="M18.4 25.4c-2-2.6-4.4-3.6-6.4-2.8-2 .8-2.6 3.4-1.2 5.4 1.4 2 4 2.4 6.4 1.2l6.8-3.8c2.4-1.2 5-0.8 6.4 1.2 1.4 2 .8 4.6-1.2 5.4-2 .8-4.4-.2-6.4-2.8" fill="none" stroke="url(#${k}-b)" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="24" cy="24" r="3.4" fill="url(#${k}-core)"/>
    <circle cx="24" cy="24" r="1.6" fill="#ffffff"/>
    ${spark(35.4, 10.4, 3.2, '#fffbe6', 0.95)}
    ${spark(12.4, 34.4, 2.2, '#e8d0ff', 0.75)}
    ${spark(31.4, 37.4, 1.6, '#fff6d0', 0.6)}
  `);

  /* ══════════════════════════════════════════════════════════
     기초 재료 · Tier 7 — 절대(세계의 끝)
     AURELIA 1.9 — T6보다 한 단계 위. 백금빛과 순백 광휘로 '절대'를 표현한다.
     ══════════════════════════════════════════════════════════ */

  MAT.star_forge_core = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-a`, [[0, '#ffffff'], [0.2, '#fff0b8'], [0.45, '#ffb347'], [0.7, '#e0442a'], [1, '#5a0a08']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.4, '#c8f0ff'], [1, '#3a6ae8']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 0.98], [0.3, '#fff6d0', 0.9], [0.7, '#ff9a3c', 0.45], [1, '#5a0a08', 0]]),
    R(`${k}-h`, [[0, '#fff2c4', 0.7], [0.5, '#ffb347', 0.26], [1, '#5a0a08', 0]]),
  ], `
    ${shadow(9.5)}
    <ellipse cx="24" cy="24" rx="19" ry="19" fill="url(#${k}-h)"/>
    <ellipse cx="24" cy="24" rx="15" ry="7" fill="none" stroke="url(#${k}-g)" stroke-width="2" transform="rotate(-20 24 24)"/>
    <ellipse cx="24" cy="24" rx="15" ry="7" fill="none" stroke="url(#${k}-g)" stroke-width="1.4" opacity=".8" transform="rotate(34 24 24)"/>
    <circle cx="24" cy="24" r="10.4" fill="url(#${k}-core)"/>
    <circle cx="24" cy="24" r="6.6" fill="url(#${k}-a)"/>
    <circle cx="24" cy="24" r="3.6" fill="#ffffff" opacity=".95"/>
    <path d="M24 6.4 26.4 15.4 35.4 17.8 26.4 20.2 24 29.2 21.6 20.2 12.6 17.8 21.6 15.4Z" fill="#ffffff" opacity=".22"/>
    <circle cx="38.4" cy="12.4" r="2.4" fill="url(#${k}-b)"/>
    <circle cx="10.4" cy="33.4" r="1.8" fill="url(#${k}-b)" opacity=".8"/>
    ${spark(35.4, 33.4, 3, '#ffffff', 0.95)}
    ${spark(12.4, 12.4, 2.4, '#fff6d0', 0.85)}
  `);

  MAT.eternal_mythril = (k) => svg(k, [
    L(`${k}-a`, [[0, '#ffffff'], [0.18, '#eaf6ff'], [0.42, '#a8d8ff'], [0.66, '#5a8ad8'], [0.85, '#2a4a9a'], [1, '#101a44']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.5, '#d8f0ff'], [1, '#7aa8e0']], 0, 0, 1, 1),
    R(`${k}-g`, [[0, '#d8f0ff', 0.55], [0.5, '#5a8ad8', 0.2], [1, '#101a44', 0]]),
    R(`${k}-core`, [[0, '#ffffff', 0.95], [0.4, '#eaf6ff', 0.6], [1, '#5a8ad8', 0]]),
  ], `
    ${shadow(10)}
    <ellipse cx="24" cy="24" rx="18" ry="18" fill="url(#${k}-g)"/>
    <path d="M24 6.4 33.4 12.4 31.4 30.4 24 42.4 16.6 30.4 14.6 12.4Z" fill="url(#${k}-a)" stroke="rgba(10,24,60,.45)" stroke-width=".6"/>
    <path d="M24 6.4 28.4 12.4 24 26.4 19.6 12.4Z" fill="#ffffff" opacity=".45"/>
    <path d="M33.4 12.4 31.4 30.4 24 42.4 26.6 26.4Z" fill="#0a1a44" opacity=".28"/>
    <path d="M14.6 12.4 16.6 30.4 24 42.4 21.4 26.4Z" fill="#ffffff" opacity=".16"/>
    <path d="M24 15.4 27.4 23.4 24 31.4 20.6 23.4Z" fill="url(#${k}-core)"/>
    <path d="M24 18.4 25.6 23.4 24 28.4 22.4 23.4Z" fill="#ffffff" opacity=".9"/>
    <path d="M12.4 11.4c4.8-2.6 8.4-3.6 11.6-3.6s6.8 1 11.6 3.6" stroke="url(#${k}-b)" stroke-width="1.8" fill="none" stroke-linecap="round" opacity=".85"/>
    ${spark(34.4, 9.4, 3.2, '#ffffff', 0.95)}
    ${spark(13.4, 28.4, 2.2, '#d8f0ff', 0.8)}
  `);

  MAT.genesis_crown = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-a`, [[0, '#ffffff'], [0.2, '#ffe9a8'], [0.48, '#f0c96b'], [0.74, '#b47cff'], [1, '#3a1a78']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.35, '#e8d8ff'], [0.75, '#a86bff'], [1, '#4a1a8a']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 0.98], [0.3, '#fff6d0', 0.85], [0.7, '#b47cff', 0.4], [1, '#3a1a78', 0]]),
    R(`${k}-h`, [[0, '#fff2c4', 0.68], [0.5, '#ffcf5c', 0.24], [1, '#3a1a78', 0]]),
  ], `
    ${shadow(10.5)}
    <ellipse cx="24" cy="24" rx="19" ry="19" fill="url(#${k}-h)"/>
    <path d="M8.4 32.4 10.4 14.4 17.4 22.4 24 8.4 30.6 22.4 37.6 14.4 39.6 32.4Z" fill="url(#${k}-a)" stroke="rgba(50,26,4,.4)" stroke-width=".7"/>
    <path d="M11.4 29.4 12.8 17.4 18.4 23.4 24 12.4 29.6 23.4 35.2 17.4 36.6 29.4Z" fill="#fff6d8" opacity=".4"/>
    <path d="M8.4 32.4h31.2l-1.6 5.2c-.4 1.3-1.6 2.2-3 2.2H13c-1.4 0-2.6-.9-3-2.2Z" fill="url(#${k}-g)"/>
    <circle cx="10.4" cy="13.4" r="2.6" fill="url(#${k}-b)"/>
    <circle cx="37.6" cy="13.4" r="2.6" fill="url(#${k}-b)"/>
    <circle cx="24" cy="7.4" r="3" fill="url(#${k}-core)"/>
    <circle cx="24" cy="7.4" r="1.5" fill="#ffffff"/>
    <circle cx="24" cy="22.4" r="3.6" fill="url(#${k}-core)"/>
    <circle cx="24" cy="22.4" r="1.8" fill="#ffffff"/>
    ${spark(35.4, 26.4, 3.2, '#fff2c4', 0.95)}
    ${spark(12.4, 25.4, 2.2, '#e8d8ff', 0.8)}
  `);

  MAT.absolute_light = (k) => svg(k, [
    L(`${k}-a`, [[0, '#ffffff'], [0.3, '#fffdf0'], [0.62, '#ffe9a8'], [1, '#ffb347']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 1], [0.35, '#fffdf0', 0.95], [0.68, '#ffe9a8', 0.55], [1, '#ffb347', 0]]),
    R(`${k}-h`, [[0, '#ffffff', 0.8], [0.4, '#fff2c4', 0.34], [1, '#ffb347', 0]]),
  ], `
    ${shadow(8)}
    <ellipse cx="24" cy="24" rx="20" ry="20" fill="url(#${k}-h)"/>
    <g stroke="url(#${k}-a)" stroke-linecap="round" fill="none">
      <path d="M24 1.4 24 9.4M24 38.6 24 46.6M1.4 24 9.4 24M38.6 24 46.6 24" stroke-width="2.4" opacity=".95"/>
      <path d="M7.4 7.4 13.4 13.4M40.6 40.6 34.6 34.6M40.6 7.4 34.6 13.4M7.4 40.6 13.4 34.6" stroke-width="1.9" opacity=".8"/>
      <path d="M24 5.4 26.2 21.8 42.6 24 26.2 26.2 24 42.6 21.8 26.2 5.4 24 21.8 21.8Z" stroke-width="1.2" opacity=".5"/>
    </g>
    <circle cx="24" cy="24" r="12.4" fill="url(#${k}-core)"/>
    <circle cx="24" cy="24" r="8" fill="url(#${k}-a)" opacity=".9"/>
    <circle cx="24" cy="24" r="4.6" fill="#ffffff"/>
    <ellipse cx="24" cy="24" rx="16" ry="6.4" fill="none" stroke="#ffffff" stroke-opacity=".55" stroke-width="1" transform="rotate(-28 24 24)"/>
    ${spark(35.4, 11.4, 3.4, '#ffffff', 1)}
    ${spark(11.4, 35.4, 2.4, '#fffdf0', 0.85)}
  `);

  /* ══════════════════════════════════════════════════════════
     완제품 — 절대 유물 4종 (AURELIA 1.9 최상위)
     ══════════════════════════════════════════════════════════ */

  ITEM.star_forge = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-a`, [[0, '#fff6d8'], [0.24, '#ffd97a'], [0.56, '#e08a2e'], [0.82, '#8a3a10'], [1, '#3a1204']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.32, '#c8f0ff'], [0.7, '#5a9aff'], [1, '#1a2a6a']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 1], [0.3, '#fff6d0', 0.9], [0.66, '#ff9a3c', 0.5], [1, '#5a0a08', 0]]),
    R(`${k}-h`, [[0, '#fff2c4', 0.7], [0.52, '#ffb347', 0.26], [1, '#3a1204', 0]]),
  ], `
    ${shadow(12.5)}
    <ellipse cx="24" cy="23" rx="21" ry="21" fill="url(#${k}-h)"/>
    <ellipse cx="24" cy="22" rx="16" ry="16" fill="url(#${k}-halo)" opacity=".7"/>
    <path d="M24 4.4 27.6 15.4 38.6 18.4 27.6 21.6 24 32.6 20.4 21.6 9.4 18.4 20.4 15.4Z" fill="url(#${k}-a)" stroke="rgba(60,20,4,.4)" stroke-width=".6" opacity=".95"/>
    <circle cx="24" cy="18.4" r="6.2" fill="url(#${k}-core)"/>
    <circle cx="24" cy="18.4" r="3" fill="#ffffff"/>
    <path d="M9.4 33.4h29.2l-2.4 5.6c-.5 1.2-1.7 2-3 2H14.8c-1.3 0-2.5-.8-3-2Z" fill="url(#${k}-g)"/>
    <path d="M9.4 33.4h29.2l-.6 1.6H10Z" fill="#fff2c4" opacity=".6"/>
    <path d="M13.4 30.4 24 26.4 34.6 30.4" stroke="url(#${k}-b)" stroke-width="1.6" fill="none" opacity=".8"/>
    <path d="M24 32.4v5.4" stroke="url(#${k}-b)" stroke-width="2.2" stroke-linecap="round" opacity=".9"/>
    ${spark(36.4, 10.4, 3.4, '#ffffff', 0.98)}
    ${spark(11.4, 15.4, 2.2, '#fff6d0', 0.8)}
    ${spark(31.4, 39.4, 1.8, '#c8f0ff', 0.7)}
  `);

  ITEM.mythril_diadem = (k) => svg(k, [
    METAL.silver(`${k}-g`),
    L(`${k}-a`, [[0, '#ffffff'], [0.2, '#eaf6ff'], [0.46, '#a8d8ff'], [0.72, '#5a8ad8'], [1, '#101a44']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.4, '#e8d8ff'], [0.78, '#a86bff'], [1, '#4a1a8a']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 1], [0.3, '#eaf6ff', 0.9], [0.7, '#8ec8ff', 0.45], [1, '#101a44', 0]]),
    R(`${k}-h`, [[0, '#eaf6ff', 0.6], [0.5, '#8ec8ff', 0.22], [1, '#101a44', 0]]),
  ], `
    ${shadow(11.5)}
    <ellipse cx="24" cy="23.4" rx="21" ry="21" fill="url(#${k}-h)"/>
    <path d="M8.4 31.4 10.4 15.4 17.4 22.4 24 9.4 30.6 22.4 37.6 15.4 39.6 31.4Z" fill="url(#${k}-a)" stroke="rgba(10,24,60,.45)" stroke-width=".7"/>
    <path d="M11.4 28.4 12.8 18.4 18.4 24.4 24 13.4 29.6 24.4 35.2 18.4 36.6 28.4Z" fill="#ffffff" opacity=".35"/>
    <path d="M8.4 31.4h31.2l-1.4 5c-.3 1.2-1.5 2.1-2.8 2.1H12.6c-1.3 0-2.5-.9-2.8-2.1Z" fill="url(#${k}-g)"/>
    <circle cx="10.4" cy="14.4" r="2.4" fill="url(#${k}-core)"/>
    <circle cx="37.6" cy="14.4" r="2.4" fill="url(#${k}-core)"/>
    <circle cx="24" cy="8.4" r="2.8" fill="url(#${k}-core)"/>
    <circle cx="24" cy="8.4" r="1.4" fill="#ffffff"/>
    <circle cx="24" cy="21.4" r="4.4" fill="url(#${k}-b)"/>
    <circle cx="24" cy="21.4" r="2.2" fill="#ffffff" opacity=".95"/>
    <path d="M14.4 36.4h19.2" stroke="#ffffff" stroke-opacity=".45" stroke-width="1.2" stroke-linecap="round"/>
    ${spark(35.4, 26.4, 3.2, '#ffffff', 0.95)}
    ${spark(12.4, 24.4, 2.2, '#eaf6ff', 0.85)}
    ${spark(30.4, 6.4, 2, '#e8d8ff', 0.75)}
  `);

  ITEM.genesis_apex = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-a`, [[0, '#fffbe6'], [0.22, '#ffe27a'], [0.5, '#d9a93f'], [0.74, '#7b4bd8'], [1, '#241056']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.35, '#e8d8ff'], [0.75, '#a86bff'], [1, '#3a1a78']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 1], [0.3, '#fff6d0', 0.9], [0.68, '#b47cff', 0.45], [1, '#241056', 0]]),
    R(`${k}-h`, [[0, '#fff2c4', 0.66], [0.5, '#c8a2ff', 0.24], [1, '#241056', 0]]),
  ], `
    ${shadow(12.5)}
    <ellipse cx="24" cy="24" rx="21" ry="21" fill="url(#${k}-h)"/>
    <path d="M24 4.4 40.4 38.4 24 43.4 7.6 38.4Z" fill="url(#${k}-a)" stroke="rgba(30,10,60,.5)" stroke-width=".7"/>
    <path d="M24 4.4 24 43.4 7.6 38.4Z" fill="#ffffff" opacity=".16"/>
    <path d="M24 4.4 40.4 38.4 24 43.4Z" fill="#1a0838" opacity=".26"/>
    <path d="M24 12.4 33.4 34.4 24 37.4 14.6 34.4Z" fill="url(#${k}-b)" opacity=".55"/>
    <circle cx="24" cy="26.4" r="6.4" fill="url(#${k}-core)"/>
    <circle cx="24" cy="26.4" r="3" fill="#ffffff"/>
    <path d="M24 4.4 24 12.4" stroke="#fff2c4" stroke-width="1.6" stroke-linecap="round" opacity=".9"/>
    <path d="M7.6 38.4h32.8l-.8 3.4c-.3 1.2-1.4 2-2.6 2H11c-1.2 0-2.3-.8-2.6-2Z" fill="url(#${k}-g)"/>
    ${spark(35.4, 11.4, 3.4, '#ffffff', 0.98)}
    ${spark(11.4, 30.4, 2.2, '#fff2c4', 0.8)}
    ${spark(30.4, 38.4, 1.8, '#e8d8ff', 0.7)}
  `);

  ITEM.absolute_grail = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-a`, [[0, '#ffffff'], [0.2, '#fffdf0'], [0.46, '#ffe9a8'], [0.72, '#e0a840'], [1, '#5a3208']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.35, '#eaf6ff'], [0.75, '#8ec8ff'], [1, '#2a4a9a']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 1], [0.3, '#fffdf0', 0.95], [0.68, '#ffe9a8', 0.5], [1, '#5a3208', 0]]),
    R(`${k}-h`, [[0, '#ffffff', 0.75], [0.45, '#fff2c4', 0.32], [1, '#5a3208', 0]]),
  ], `
    ${shadow(11.5)}
    <ellipse cx="24" cy="23.4" rx="21.5" ry="21.5" fill="url(#${k}-h)"/>
    <ellipse cx="24" cy="23.4" rx="16" ry="16" fill="url(#${k}-halo)" opacity=".8"/>
    <path d="M10.4 9.4h27.2c0 9.4-2.6 16-7.2 19.6-2.4 1.9-4.3 2.9-6.4 2.9s-4-1-6.4-2.9C13 25.4 10.4 18.8 10.4 9.4Z" fill="url(#${k}-a)" stroke="rgba(50,30,4,.45)" stroke-width=".7"/>
    <path d="M13.4 11.4h21.2c-.3 7.2-2.4 12.4-6 15.4-2 1.6-3.4 2.3-4.6 2.3s-2.6-.7-4.6-2.3c-3.6-3-5.7-8.2-6-15.4Z" fill="#ffffff" opacity=".22"/>
    <ellipse cx="24" cy="9.4" rx="13.8" ry="3.6" fill="url(#${k}-g)"/>
    <ellipse cx="24" cy="9.6" rx="11.4" ry="2.6" fill="url(#${k}-core)"/>
    <circle cx="24" cy="9.6" r="3.4" fill="#ffffff" opacity=".95"/>
    <path d="M24 31.4v5.4" stroke="url(#${k}-g)" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M15.4 40.4h17.2l-1.2 3.4c-.3 1-1.3 1.7-2.3 1.7H18.9c-1 0-2-.7-2.3-1.7Z" fill="url(#${k}-g)"/>
    <path d="M24 15.4c3 2.4 4.6 5 4.6 8s-1.6 5.6-4.6 8c-3-2.4-4.6-5-4.6-8s1.6-5.6 4.6-8Z" fill="url(#${k}-b)" opacity=".6"/>
    <path d="M9.4 13.4c1.8 4.6 4.8 7.8 9.2 9.6M38.6 13.4c-1.8 4.6-4.8 7.8-9.2 9.6" stroke="url(#${k}-b)" stroke-width="1.7" fill="none" opacity=".7" stroke-linecap="round"/>
    ${spark(35.4, 11.4, 3.6, '#ffffff', 1)}
    ${spark(11.4, 22.4, 2.4, '#fffdf0', 0.85)}
    ${spark(30.4, 37.4, 2, '#eaf6ff', 0.75)}
  `);

  /* ══════════════════════════════════════════════════════════
     AURELIA 1.11 — T8 영겁 재료 4종 + 영겁 유물 4종
     흑금·홍동·청람의 대비와 이중 후광으로 '세계 너머'를 표현한다.
     ══════════════════════════════════════════════════════════ */

  MAT.eternity_core = (k) => svg(k, [
    METAL.steel(`${k}-m`),
    L(`${k}-a`, [[0, '#ffffff'], [0.18, '#e6f0ff'], [0.45, '#a9b8ff'], [0.72, '#5a5ad8'], [1, '#181a4a']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.4, '#d8faff'], [1, '#3a8ad8']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 1], [0.32, '#eef4ff', 0.9], [0.7, '#8a8cff', 0.42], [1, '#181a4a', 0]]),
    R(`${k}-h`, [[0, '#d8e4ff', 0.6], [0.55, '#5a5ad8', 0.22], [1, '#101030', 0]]),
  ], `
    ${shadow(9.5)}
    <ellipse cx="24" cy="24" rx="19.5" ry="19.5" fill="url(#${k}-h)"/>
    <ellipse cx="24" cy="24" rx="15.4" ry="15.4" fill="none" stroke="url(#${k}-a)" stroke-width="2.2"/>
    <ellipse cx="24" cy="24" rx="15.4" ry="6.2" fill="none" stroke="url(#${k}-m)" stroke-width="1.6" transform="rotate(-26 24 24)"/>
    <ellipse cx="24" cy="24" rx="15.4" ry="6.2" fill="none" stroke="url(#${k}-m)" stroke-width="1.2" opacity=".8" transform="rotate(38 24 24)"/>
    <circle cx="24" cy="24" r="9.4" fill="url(#${k}-core)"/>
    <path d="M24 12.4c4 3.4 4 8.4 0 11.8-4-3.4-4-8.4 0-11.8Z" fill="url(#${k}-b)" opacity=".95"/>
    <path d="M36 24c-3.4 4-8.4 4-11.8 0 3.4-4 8.4-4 11.8 0Z" fill="url(#${k}-b)" opacity=".6"/>
    <circle cx="24" cy="24" r="3.2" fill="#ffffff"/>
    ${spark(36.4, 11.4, 3.2, '#ffffff', 0.95)}
    ${spark(11.4, 33.4, 2.2, '#d8e4ff', 0.85)}
  `);

  MAT.cosmos_shard = (k) => svg(k, [
    L(`${k}-a`, [[0, '#ffffff'], [0.16, '#d8e0ff'], [0.42, '#7a86ff'], [0.68, '#4a2a9a'], [1, '#12061f']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.45, '#ffd8f0'], [1, '#a03acf']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 0.98], [0.35, '#e8e0ff', 0.8], [0.72, '#7a3acf', 0.4], [1, '#12061f', 0]]),
    R(`${k}-h`, [[0, '#b8a8ff', 0.55], [0.5, '#5a2a9a', 0.22], [1, '#0a0418', 0]]),
  ], `
    ${shadow(10)}
    <ellipse cx="24" cy="24" rx="19" ry="19" fill="url(#${k}-h)"/>
    <path d="M17.4 5.4 31.4 15.4 27.4 33.4 12.4 27.4Z" fill="url(#${k}-a)" stroke="rgba(12,4,28,.5)" stroke-width=".6"/>
    <path d="M17.4 5.4 31.4 15.4 24 19.4 12.4 27.4Z" fill="#ffffff" opacity=".38"/>
    <path d="M31.4 15.4 27.4 33.4 24 19.4Z" fill="#0a0420" opacity=".38"/>
    <path d="M12.4 27.4 24 19.4 27.4 33.4Z" fill="url(#${k}-core)" opacity=".85"/>
    <path d="M36.4 8.4 29.4 30.4 22.4 36.4" fill="none" stroke="url(#${k}-b)" stroke-width="1.4" opacity=".75"/>
    <circle cx="36.4" cy="8.4" r="2.4" fill="url(#${k}-b)"/>
    <circle cx="22.4" cy="36.4" r="1.8" fill="url(#${k}-b)" opacity=".8"/>
    ${spark(27.4, 15.4, 3, '#ffffff', 0.95)}
    ${spark(14.4, 12.4, 2, '#e8e0ff', 0.8)}
  `);

  MAT.divine_essence = (k) => svg(k, [
    L(`${k}-a`, [[0, '#ffffff'], [0.2, '#fffdf0'], [0.5, '#ffe9a8'], [0.78, '#f0c96b'], [1, '#8a6a18']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.4, '#eaf8ff'], [1, '#5ab0d8']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 1], [0.3, '#fffdf0', 0.95], [0.7, '#ffe9a8', 0.5], [1, '#8a6a18', 0]]),
    R(`${k}-h`, [[0, '#fff6d8', 0.6], [0.5, '#f0c96b', 0.24], [1, '#5a4208', 0]]),
  ], `
    ${shadow(8.5)}
    <ellipse cx="24" cy="24" rx="19" ry="19" fill="url(#${k}-h)"/>
    <path d="M24 5.4c4.6 6.4 7.4 11.4 7.4 16.4 0 5-3.4 8.6-7.4 8.6s-7.4-3.6-7.4-8.6c0-5 2.8-10 7.4-16.4Z" fill="url(#${k}-a)" stroke="rgba(80,60,10,.35)" stroke-width=".6"/>
    <path d="M24 10.4c2.8 4.2 4.4 7.4 4.4 10.6 0 3-2 5.4-4.4 5.4s-4.4-2.4-4.4-5.4c0-3.2 1.6-6.4 4.4-10.6Z" fill="url(#${k}-core)"/>
    <ellipse cx="24" cy="34.4" rx="11.4" ry="3.4" fill="url(#${k}-a)" opacity=".75"/>
    <ellipse cx="24" cy="34.4" rx="7.4" ry="2" fill="#ffffff" opacity=".5"/>
    <path d="M13.4 29.4c-2.6 2.6-3.6 4.6-3.6 6.6M34.6 29.4c2.6 2.6 3.6 4.6 3.6 6.6" stroke="url(#${k}-b)" stroke-width="1.6" fill="none" opacity=".7" stroke-linecap="round"/>
    ${spark(33.4, 12.4, 3.2, '#ffffff', 0.98)}
    ${spark(13.4, 18.4, 2.2, '#fffdf0', 0.85)}
  `);

  MAT.origin_flame = (k) => svg(k, [
    L(`${k}-a`, [[0, '#ffffff'], [0.22, '#fff2c4'], [0.48, '#ffb347'], [0.72, '#e0442a'], [1, '#4a0a04']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.45, '#ffe9a8'], [1, '#ff7a2a']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 1], [0.3, '#fff6d0', 0.95], [0.68, '#ff9a3c', 0.5], [1, '#4a0a04', 0]]),
    R(`${k}-h`, [[0, '#fff2c4', 0.68], [0.5, '#ff9a3c', 0.26], [1, '#4a0a04', 0]]),
  ], `
    ${shadow(8)}
    <ellipse cx="24" cy="25" rx="19.5" ry="19.5" fill="url(#${k}-h)"/>
    <path d="M24 4.4c5.4 6.6 9.4 12.4 9.4 18.4 0 6.6-4.2 11.4-9.4 11.4S14.6 29.4 14.6 22.8c0-6 4-11.8 9.4-18.4Z" fill="url(#${k}-a)" opacity=".95"/>
    <path d="M24 14.4c2.8 4 4.6 7.4 4.6 10.4 0 3.4-2.1 5.9-4.6 5.9s-4.6-2.5-4.6-5.9c0-3 1.8-6.4 4.6-10.4Z" fill="url(#${k}-core)"/>
    <path d="M24 21.4c1.2 1.6 1.8 3 1.8 4.2 0 1.6-.8 2.6-1.8 2.6s-1.8-1-1.8-2.6c0-1.2.6-2.6 1.8-4.2Z" fill="#ffffff" opacity=".95"/>
    <ellipse cx="24" cy="38.4" rx="13" ry="2.6" fill="url(#${k}-b)" opacity=".4"/>
    <ellipse cx="24" cy="36.4" rx="8" ry="1.8" fill="#ffffff" opacity=".25"/>
    ${spark(35.4, 13.4, 3.4, '#fff6d0', 0.98)}
    ${spark(12.4, 28.4, 2.4, '#ffd8a8', 0.85)}
  `);

  ITEM.eternity_throne = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-a`, [[0, '#ffffff'], [0.2, '#e6f0ff'], [0.46, '#a9b8ff'], [0.74, '#4a3a9a'], [1, '#120a2a']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.35, '#ffe9a8'], [1, '#a97a1f']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 1], [0.32, '#eef4ff', 0.85], [0.7, '#8a8cff', 0.45], [1, '#120a2a', 0]]),
    R(`${k}-h`, [[0, '#d8e4ff', 0.7], [0.5, '#6a6ae0', 0.26], [1, '#0a0820', 0]]),
  ], `
    ${shadow(12.5)}
    <ellipse cx="24" cy="23" rx="21.5" ry="21.5" fill="url(#${k}-h)"/>
    <ellipse cx="24" cy="22" rx="16.4" ry="16.4" fill="url(#${k}-halo)" opacity=".75"/>
    <path d="M15.4 13.4h17.2c1.6 0 2.8 1.2 2.8 2.8v11.2H12.6V16.2c0-1.6 1.2-2.8 2.8-2.8Z" fill="url(#${k}-a)" stroke="rgba(16,10,40,.45)" stroke-width=".6"/>
    <path d="M18.4 16.4h11.2v8.4H18.4Z" fill="url(#${k}-core)" opacity=".85"/>
    <path d="M15.4 13.4h4.4v11.4h-4.4Z" fill="#ffffff" opacity=".18"/>
    <path d="M12.6 26.4h22.8v4.4H12.6Z" fill="url(#${k}-g)"/>
    <path d="M14.4 30.8h3.6v9.2h-3.6ZM30 30.8h3.6v9.2H30Z" fill="url(#${k}-g)" opacity=".9"/>
    <path d="M9.4 12.4 12.8 4.4 17.4 10.4 24 2.4 30.6 10.4 35.2 4.4 38.6 12.4Z" fill="url(#${k}-a)" opacity=".9"/>
    <circle cx="24" cy="8.4" r="2.6" fill="url(#${k}-b)"/>
    <path d="M24 19.4c2.2 1.8 3.2 3.8 3.2 5.8s-1.4 3.6-3.2 4.4c-1.8-.8-3.2-2.4-3.2-4.4s1-4 3.2-5.8Z" fill="#ffffff" opacity=".55"/>
    ${spark(36.4, 16.4, 3.4, '#ffffff', 0.98)}
    ${spark(11.4, 25.4, 2.4, '#e6f0ff', 0.85)}
  `);

  ITEM.cosmic_grail = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-a`, [[0, '#ffffff'], [0.18, '#e8e0ff'], [0.44, '#9a7aff'], [0.72, '#3a2a9a'], [1, '#0e0620']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.4, '#d8faff'], [1, '#3a8ad8']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 1], [0.3, '#f0e8ff', 0.9], [0.7, '#8a5aff', 0.45], [1, '#0e0620', 0]]),
    R(`${k}-h`, [[0, '#e0d8ff', 0.7], [0.5, '#6a4acf', 0.26], [1, '#0a0418', 0]]),
  ], `
    ${shadow(11.5)}
    <ellipse cx="24" cy="23.4" rx="21.5" ry="21.5" fill="url(#${k}-h)"/>
    <ellipse cx="24" cy="23.4" rx="16" ry="16" fill="url(#${k}-halo)" opacity=".8"/>
    <path d="M10.4 9.4h27.2c0 9.4-2.6 16-7.2 19.6-2.4 1.9-4.3 2.9-6.4 2.9s-4-1-6.4-2.9C13 25.4 10.4 18.8 10.4 9.4Z" fill="url(#${k}-a)" stroke="rgba(20,10,50,.5)" stroke-width=".7"/>
    <path d="M13.4 11.4h21.2c-.3 7.2-2.4 12.4-6 15.4-2 1.6-3.4 2.3-4.6 2.3s-2.6-.7-4.6-2.3c-3.6-3-5.7-8.2-6-15.4Z" fill="#ffffff" opacity=".18"/>
    <ellipse cx="24" cy="9.4" rx="13.8" ry="3.6" fill="url(#${k}-g)"/>
    <ellipse cx="24" cy="9.6" rx="11.4" ry="2.6" fill="url(#${k}-core)"/>
    <path d="M24 31.4v5.4" stroke="url(#${k}-g)" stroke-width="3" stroke-linecap="round"/>
    <path d="M15.4 40.4h17.2l-1.2 3.4c-.3 1-1.3 1.7-2.3 1.7H18.9c-1 0-2-.7-2.3-1.7Z" fill="url(#${k}-g)"/>
    <g opacity=".9">
      <circle cx="18.4" cy="17.4" r="1.4" fill="#ffffff"/><circle cx="24" cy="14.4" r="1.8" fill="#ffffff" opacity=".9"/>
      <circle cx="29.4" cy="19.4" r="1.2" fill="#ffffff" opacity=".8"/><circle cx="21.4" cy="22.4" r="1" fill="#ffffff" opacity=".7"/>
      <circle cx="27.4" cy="24.4" r="1.4" fill="#ffffff" opacity=".75"/>
    </g>
    <ellipse cx="24" cy="22.4" rx="10.4" ry="4" fill="none" stroke="url(#${k}-b)" stroke-width="1.2" opacity=".8" transform="rotate(-18 24 22)"/>
    ${spark(35.4, 11.4, 3.6, '#ffffff', 1)}
    ${spark(11.4, 22.4, 2.4, '#e8e0ff', 0.85)}
    ${spark(30.4, 37.4, 2, '#d8faff', 0.75)}
  `);

  ITEM.origin_diadem = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-a`, [[0, '#ffffff'], [0.18, '#fff6d8'], [0.44, '#ffc36b'], [0.72, '#c86a1a'], [1, '#3a1404']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.35, '#d8f0ff'], [0.75, '#5a9aff'], [1, '#12245a']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 1], [0.3, '#fffdf0', 0.95], [0.68, '#ffb347', 0.5], [1, '#3a1404', 0]]),
    R(`${k}-h`, [[0, '#fff2c4', 0.72], [0.52, '#ff9a3c', 0.28], [1, '#3a1404', 0]]),
  ], `
    ${shadow(11)}
    <ellipse cx="24" cy="24" rx="21" ry="21" fill="url(#${k}-h)"/>
    <ellipse cx="24" cy="23" rx="15.4" ry="15.4" fill="url(#${k}-halo)" opacity=".7"/>
    <path d="M7.4 31.4 9.4 12.4 17.4 21.4 24 5.4 30.6 21.4 38.6 12.4 40.6 31.4Z" fill="url(#${k}-a)" stroke="rgba(60,24,4,.45)" stroke-width=".7"/>
    <path d="M10.4 28.4 12.4 15.4 18.4 22.4 24 9.4 29.6 22.4 35.6 15.4 37.6 28.4Z" fill="#fff6d8" opacity=".38"/>
    <path d="M7.4 31.4h33.2l-1.6 5.6c-.4 1.3-1.6 2.2-3 2.2H12c-1.4 0-2.6-.9-3-2.2Z" fill="url(#${k}-g)"/>
    <circle cx="9.4" cy="11.4" r="2.8" fill="url(#${k}-b)"/>
    <circle cx="38.6" cy="11.4" r="2.8" fill="url(#${k}-b)"/>
    <circle cx="24" cy="4.4" r="3.4" fill="url(#${k}-core)"/>
    <circle cx="24" cy="4.4" r="1.7" fill="#ffffff"/>
    <circle cx="24" cy="21.4" r="3.8" fill="url(#${k}-core)"/>
    <circle cx="24" cy="21.4" r="1.9" fill="#ffffff"/>
    <path d="M17.4 34.4h13.2v3.4H17.4Z" fill="#ffffff" opacity=".22"/>
    ${spark(34.4, 25.4, 3.4, '#fff2c4', 0.98)}
    ${spark(12.4, 24.4, 2.4, '#ffe9a8', 0.85)}
  `);

  ITEM.absolute_origin = (k) => svg(k, [
    METAL.gold(`${k}-g`),
    L(`${k}-a`, [[0, '#ffffff'], [0.2, '#fffdf0'], [0.48, '#ffe9a8'], [0.74, '#e08a2e'], [1, '#3a1204']], 0, 0, 1, 1),
    L(`${k}-b`, [[0, '#ffffff'], [0.32, '#e8f4ff'], [0.72, '#7ab4ff'], [1, '#1a2a6a']], 0, 0, 1, 1),
    R(`${k}-core`, [[0, '#ffffff', 1], [0.28, '#ffffff', 0.98], [0.62, '#ffe9a8', 0.55], [1, '#3a1204', 0]]),
    R(`${k}-h`, [[0, '#ffffff', 0.8], [0.45, '#fff2c4', 0.34], [1, '#3a1204', 0]]),
  ], `
    ${shadow(11)}
    <ellipse cx="24" cy="24" rx="22" ry="22" fill="url(#${k}-h)"/>
    <ellipse cx="24" cy="24" rx="17" ry="17" fill="url(#${k}-halo)" opacity=".85"/>
    <g fill="none" stroke="url(#${k}-g)" stroke-linecap="round">
      <circle cx="24" cy="24" r="14.4" stroke-width="1.8" opacity=".95"/>
      <circle cx="24" cy="24" r="10.8" stroke-width="1.2" opacity=".7"/>
      <path d="M24 4.4v5.4M24 38.2v5.4M4.4 24h5.4M38.2 24h5.4" stroke-width="2"/>
    </g>
    <path d="M24 8.4 27.4 18.4 37.4 21.4 27.4 24.6 24 34.4 20.6 24.6 10.6 21.4 20.6 18.4Z" fill="url(#${k}-a)" stroke="rgba(60,24,4,.4)" stroke-width=".6"/>
    <path d="M24 13.4 25.8 20.6 33.4 22.4 25.8 24.4 24 31.4 22.2 24.4 14.6 22.4 22.2 20.6Z" fill="#ffffff" opacity=".45"/>
    <circle cx="24" cy="22.4" r="6.4" fill="url(#${k}-core)"/>
    <circle cx="24" cy="22.4" r="3.4" fill="#ffffff"/>
    <path d="M24 28.8v8.8" stroke="url(#${k}-g)" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M17.4 40.4h13.2l-1.2 3.4c-.3 1-1.3 1.6-2.3 1.6H20.9c-1 0-2-.6-2.3-1.6Z" fill="url(#${k}-g)"/>
    <ellipse cx="24" cy="22.4" rx="12.4" ry="4.4" fill="none" stroke="url(#${k}-b)" stroke-width="1.2" opacity=".7" transform="rotate(-24 24 22)"/>
    ${spark(36.4, 10.4, 3.6, '#ffffff', 1)}
    ${spark(11.4, 36.4, 2.6, '#fffdf0', 0.9)}
    ${spark(38.4, 34.4, 2, '#e8f4ff', 0.8)}
  `);

  /* ══════════════════════════════════════════════════════════
     UI 아이콘 — 탭바 · 헤더 · 컨트롤
     ══════════════════════════════════════════════════════════ */

  const UIG = 'ui-grad';
  const uiDefs = (k) => [
    L(`${k}-a`, [[0, '#ffe9a8'], [0.45, '#f0c96b'], [1, '#b8873a']], 0, 0, 1, 1),
  ].join('');

  const uiSvg = (k, body, gold) =>
    `<svg class="ui-svg${gold ? ' gold' : ''}" viewBox="${V}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">` +
    `<defs>${uiDefs(k)}</defs>${body}</svg>`;

  UI.exchange = (k) => uiSvg(k, `
    <rect x="7.4" y="27.4" width="6" height="12" rx="2" fill="currentColor" opacity=".55"/>
    <rect x="16.4" y="21.4" width="6" height="18" rx="2" fill="currentColor"/>
    <rect x="25.4" y="15.4" width="6" height="24" rx="2" fill="currentColor" opacity=".75"/>
    <rect x="34.4" y="10.4" width="6" height="29" rx="2" fill="currentColor" opacity=".45"/>
    <path d="M10.4 20.4 19.4 13.4 28.4 16.4 38.4 7.4" fill="none" stroke="url(#${k}-a)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="38.4" cy="7.4" r="2.4" fill="url(#${k}-a)"/>
  `, true);

  UI.market = (k) => uiSvg(k, `
    <path d="M9.4 21.4h29.2l-2.4 18.2c-.3 2-2 3.4-4 3.4H15.8c-2 0-3.7-1.4-4-3.4Z" fill="currentColor" opacity=".38"/>
    <path d="M9.4 21.4h29.2l-.9 6H10.3Z" fill="url(#${k}-a)"/>
    <path d="M9.4 21.4h29.2l-.2 1.8H9.6Z" fill="#ffffff" opacity=".45"/>
    <path d="M14.6 21.4v-3c0-4 3.4-7.2 7.4-7.2s7.4 3.2 7.4 7.2v3" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" opacity=".95"/>
    <path d="M24 27.4 25.4 31.6 29.8 32 26.4 34.8 27.2 39.2 24 36.8 20.8 39.2 21.6 34.8 18.2 32 22.6 31.6Z" fill="#ffffff" opacity=".5"/>
    <path d="M14.4 32.4v6M33.6 32.4v6" stroke="currentColor" stroke-opacity=".25" stroke-width="1.2"/>
  `, true);

  UI.craft = (k) => uiSvg(k, `
    <path d="M9.4 10.4h17.2c1.2 0 2 .8 2 2v3.6c0 1.2-.8 2-2 2H9.4c-1.2 0-2-.8-2-2v-3.6c0-1.2.8-2 2-2Z" fill="currentColor" opacity=".85"/>
    <path d="M9.4 10.4h17.2c1.2 0 2 .8 2 2v1.2H7.4v-1.2c0-1.2.8-2 2-2Z" fill="url(#${k}-a)"/>
    <path d="M22.4 12.4h4.2c1 0 1.8.8 1.8 1.8v1.2c0 1-.8 1.8-1.8 1.8h-4.2Z" fill="currentColor" opacity=".55"/>
    <path d="M16.6 18.4h3.2l1 21.2c0 1-.6 1.8-1.6 1.8h-2c-1 0-1.6-.8-1.6-1.8Z" fill="currentColor" opacity=".7"/>
    <path d="M16.6 18.4h1.4v20.2h-1.4c-1 0-1.6-.8-1.6-1.8Z" fill="url(#${k}-a)" opacity=".55"/>
    <path d="M12.4 12.4h8.4" stroke="#ffffff" stroke-opacity=".45" stroke-width="1.4" stroke-linecap="round"/>
  `, true);

  UI.assets = (k) => uiSvg(k, `
    <path d="M15.4 20.4 24 8.4 32.6 20.4 24 39.4Z" fill="currentColor" opacity=".35"/>
    <path d="M13.4 20.4h21.2L24 40.4Z" fill="url(#${k}-a)" opacity=".9"/>
    <path d="M13.4 20.4 24 8.4 34.6 20.4 24 24.4Z" fill="currentColor" opacity=".7"/>
    <path d="M17.4 18.4 24 10.4 30.6 18.4Z" fill="#ffffff" opacity=".28"/>
    <path d="M20.4 20.4 24 26.4 27.6 20.4Z" fill="#ffffff" opacity=".2"/>
  `, true);

  UI.guild = (k) => uiSvg(k, `
    <path d="M8.4 16.4 24 7.4 39.6 16.4Z" fill="url(#${k}-a)"/>
    <path d="M11.4 19.4h25.2v3.2H11.4Z" fill="currentColor" opacity=".6"/>
    <g fill="currentColor" opacity=".45">
      <rect x="13.4" y="23.4" width="4.4" height="13"/><rect x="21.8" y="23.4" width="4.4" height="13"/><rect x="30.2" y="23.4" width="4.4" height="13"/>
    </g>
    <path d="M9.4 38.4h29.2v3.6H9.4Z" fill="currentColor" opacity=".6"/>
    <path d="M24 10.4 24 16.4" stroke="#ffffff" stroke-opacity=".4" stroke-width="1.4"/>
  `, true);

  UI.search = (k) => uiSvg(k, `
    <circle cx="21.4" cy="21.4" r="11" fill="none" stroke="currentColor" stroke-width="2.8"/>
    <path d="M29.4 29.4 38.4 38.4" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>
    <circle cx="21.4" cy="21.4" r="11" fill="none" stroke="url(#${k}-a)" stroke-width="1" opacity=".6"/>
  `, false);

  UI.soundOn = (k) => uiSvg(k, `
    <path d="M9.4 19.4h6l8-6.6v22.4l-8-6.6h-6Z" fill="currentColor"/>
    <path d="M29.4 17.4c3.6 3.6 3.6 9.6 0 13.2M33.4 13.4c6.4 6.4 6.4 16.8 0 23.2" fill="none" stroke="url(#${k}-a)" stroke-width="2.2" stroke-linecap="round"/>
  `, true);

  UI.soundOff = (k) => uiSvg(k, `
    <path d="M9.4 19.4h6l8-6.6v22.4l-8-6.6h-6Z" fill="currentColor" opacity=".6"/>
    <path d="M30.4 19.4 38.4 28.4M38.4 19.4 30.4 28.4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" opacity=".7"/>
  `, false);

  UI.chartBar = (k) => uiSvg(k, `
    <rect x="10.4" y="22.4" width="6" height="16" rx="1.6" fill="currentColor" opacity=".5"/>
    <rect x="21.4" y="14.4" width="6" height="24" rx="1.6" fill="currentColor" opacity=".75"/>
    <rect x="32.4" y="18.4" width="6" height="20" rx="1.6" fill="url(#${k}-a)"/>
  `, true);

  UI.sparkle = (k) => uiSvg(k, `
    <path d="M24 6.4 27.4 19 40 24 27.4 29 24 41.6 20.6 29 8 24 20.6 19Z" fill="url(#${k}-a)"/>
    <path d="M24 12.4 25.6 21.4 34.4 24 25.6 26.6 24 35.6 22.4 26.6 13.6 24 22.4 21.4Z" fill="#ffffff" opacity=".6"/>
  `, true);

  UI.sparkle = (k) => uiSvg(k, `
    <path d="M24 6.4 27.4 19 40 24 27.4 29 24 41.6 20.6 29 8 24 20.6 19Z" fill="url(#${k}-a)"/>
    <path d="M24 12.4 25.6 21.4 34.4 24 25.6 26.6 24 35.6 22.4 26.6 13.6 24 22.4 21.4Z" fill="#ffffff" opacity=".6"/>
  `, true);

  function pick(map, key) {
    const f = map[key];
    return typeof f === 'function' ? f('ico-' + key) : null;
  }

  window.AURELIA_ICONS = {
    mat(key) { return pick(MAT, key) || ''; },
    item(key) { return pick(ITEM, key) || ''; },
    any(key) { return pick(ITEM, key) || pick(MAT, key) || ''; },
    ui(key) { const f = UI[key]; return typeof f === 'function' ? f('ui-' + key) : ''; },
    has(key) { return !!(ITEM[key] || MAT[key]); },
  };
})();
