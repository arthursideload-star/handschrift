const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  await p.goto('file://' + path.join(__dirname, 'scene.html'));
  const ev = await p.evaluate(() => ({ scenes: SCENES, collect: COLLECT, tl: TL }));
  fs.writeFileSync('events.json', JSON.stringify(ev)); console.log(ev.scenes.map(s => s[0] + '@' + s[1].toFixed(2)).join(' '), 'collect', ev.collect.length);
  await b.close(); })();
