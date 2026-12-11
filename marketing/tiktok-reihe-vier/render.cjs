// node render.cjs stills out_dir t1,t2,...   |   node render.cjs video out.mp4 [fps]
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs'); const path = require('path');
// Bilder werden aus scene.html berechnet und direkt an ffmpeg gegeben.
(async () => {
  const [mode, out, arg] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--font-render-hinting=none'] });
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file://' + path.join(__dirname, 'scene.html'));
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(300);
  if (errs.length) { console.error('ERR', errs); }
  if (mode === 'stills') {
    fs.mkdirSync(out, { recursive: true });
    for (const t of arg.split(',').map(Number)) {
      await p.evaluate((t) => render(t), t);
      await p.screenshot({ path: path.join(out, `s_${t.toFixed(2)}.png`) });
    }
  } else {
    const fps = Number(arg || 60); const dur = await p.evaluate(() => DUR); const n = Math.ceil(dur * fps);
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '12', '-pix_fmt', 'yuv420p', '-r', String(fps), out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const t0 = Date.now();
    for (let i = 0; i < n; i++) {
      await p.evaluate((t) => render(t), i / fps);
      const buf = await p.screenshot({ type: 'jpeg', quality: 94 });
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
      if (i % 300 === 0) console.log(`frame ${i}/${n} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    }
    ff.stdin.end(); await new Promise((r) => ff.on('close', r));
    console.log('done', n, 'frames', ((Date.now() - t0) / 1000).toFixed(0) + 's');
  }
  if (errs.length) console.error('ERRORS', errs);
  await b.close();
})();
