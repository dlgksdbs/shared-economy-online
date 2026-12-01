'use strict';
const fs = require('fs'); const path = require('path');
let puppeteer;
try { puppeteer = require('puppeteer'); } catch (e) { puppeteer = require('/workspace/.cache/uitest/node_modules/puppeteer'); }
const EXEC = process.env.CHROME_PATH || '/workspace/.cache/puppeteer/chrome-headless-shell/linux-148.0.7778.97/chrome-headless-shell-linux64/chrome-headless-shell';
process.env.LD_LIBRARY_PATH = ['/workspace/.cache/chromelibs/root/usr/lib/x86_64-linux-gnu', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
(async () => {
  const items = process.env.ICON_SET === 't6'
    ? [['mat','mythic_fragment','신화의 파편'],['mat','eternal_crownstone','영원의 왕관석'],['mat','aurelia_crystal','아우렐리아 결정'],['mat','primordial_light','태고의 빛무리'],['item','sky_ark','천공의 성궤'],['item','primordial_heart','태초의 심장'],['item','dimensional_throne','차원 지배자의 옥좌'],['item','eternal_grail','영원불멸의 성배'],['item','infinity_laurel','무한의 월계관']]
    : [['mat','star_forge_core','별의 용광로 핵'],['mat','eternal_mythril','영원의 신금'],['mat','genesis_crown','창세의 왕관'],['mat','absolute_light','절대의 빛'],['item','star_forge','별의 용광로'],['item','mythril_diadem','영원신금의 관'],['item','genesis_apex','창세의 정점'],['item','absolute_grail','절대자의 성배']];
  const html = `<!doctype html><meta charset="utf-8"><style>
  body{background:#0b1018;color:#cfe0f5;font-family:sans-serif;margin:0;padding:14px}
  .g{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
  .c{background:#141b26;border:1px solid #22303f;border-radius:12px;padding:8px;text-align:center}
  .i{width:110px;height:110px;margin:0 auto}.i svg{width:110px;height:110px}
  .n{font-size:10px;margin-top:4px;color:#9fb3c8}
  </style><div class="g" id="g"></div>
  <script src="/public/icons.js"></script><script>
  const items=${JSON.stringify(items)};
  document.getElementById('g').innerHTML=items.map(([k,key,n])=>'<div class="c"><div class="i">'+window.AURELIA_ICONS[k](key)+'</div><div class="n">'+n+'</div></div>').join('');
  </script>`;
  const out = process.env.OUT || '/workspace/screenshots-aurelia-v18/00-icons-t7.png';
  fs.writeFileSync(path.join(__dirname, 'icons-preview.html'), html);
  const b = await puppeteer.launch({ executablePath: EXEC, args: ['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'] });
  const p = await b.newPage();
  await p.setViewport({ width: 620, height: 380, deviceScaleFactor: 2 });
  await p.goto('http://127.0.0.1:3139/test/icons-preview.html', { waitUntil: 'networkidle2' });
  await p.screenshot({ path: out });
  await b.close();
  console.log('shot', out);
})();
