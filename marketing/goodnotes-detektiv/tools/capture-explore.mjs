// Übersichtsaufnahmen aller relevanten Reiter, um Bildausschnitte zu wählen.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { startApp, PROJ } from './capture-lib.mjs';

const out = process.argv[2] || join(PROJ, 'captures/explore');
mkdirSync(out, { recursive: true });
const vp = process.argv[3] === 'portrait' ? { width: 820, height: 1180 } : { width: 1180, height: 820 };
const { page, close } = await startApp({ viewport: vp, scale: 1 });
try {
  await page.click('[data-tab="write"]');
  await page.fill('#text', 'Fotosynthese: Pflanzen machen aus Licht, Wasser und Kohlendioxid Zucker und Sauerstoff.');
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(out, 'write.png') });
  await page.screenshot({ path: join(out, 'write-full.png'), fullPage: true });
  await page.click('[data-tab="mindmap"]');
  await page.fill('#mindmap-text', 'Fotosynthese\n- Licht\n  - Chlorophyll\n- Wasser\n- Kohlendioxid\n- Ergebnis\n  - Zucker\n  - Sauerstoff');
  await page.check('#mindmap-color');
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(out, 'mindmap.png') });
  await page.click('[data-tab="font"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, 'font.png') });
  console.log('ok', vp);
} finally {
  await close();
}
