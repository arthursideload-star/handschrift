// Ersatz für Wikimedia Commons und den Dateispeicher von ChatGPT in Tests (dev-server.mjs mit FAKE_BILDER=1).
import { readFileSync } from 'node:fs';

const file = (n) => readFileSync(new URL(`../${n}`, import.meta.url));
const T = 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab';
const page = (index, name, over = {}) => ({
  index, title: `File:${name}`,
  imageinfo: [{
    mime: 'image/png', width: 1600, height: 1200, thumburl: `${T}/${name}/960px-${name}?utm_source=x`,
    extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' }, Artist: { value: '<a href="//x">Mia &amp; Co</a>' } }, ...over,
  }],
});
export const COMMONS = { query: { pages: [
  page(3, 'Zweites.png'),
  page(1, 'Buch.pdf', { mime: 'application/pdf' }),
  page(2, 'Erstes.png'),
  page(4, 'Ohne_Lizenz.png', { extmetadata: {} }),
] } };

export const calls = [];
export async function fakeFetch(url) {
  const u = String(url);
  calls.push(u);
  if (u.startsWith('https://commons.wikimedia.org/w/api.php')) return Response.json(/nichts/.test(u) ? {} : COMMONS);
  if (u.startsWith(`${T}/`)) return new Response(file(u.includes('Zweites') ? 'icon-180.png' : 'icon-512.png'));
  const pdf = /^https:\/\/files\.oaiusercontent\.com\/blatt\/([\w-]+)$/.exec(u); // Arbeitsblätter: tests/chat-blatt.spec.mjs
  if (pdf) return new Response(file(`tests/arbeitsblatt-real/pdfs/${pdf[1]}.pdf`));
  const shot = /^https:\/\/files\.oaiusercontent\.com\/foto\/([\w-]+\.(?:png|jpg))$/.exec(u); // Screenshots, die der Test selbst macht
  if (shot) return new Response(readFileSync(`${process.env.FAKE_BILDER}/${shot[1]}`));
  if (u.startsWith('https://files.oaiusercontent.com/')) return new Response(u.endsWith('kein-bild') ? '<html>' : file('icon-512.png'));
  return new Response('', { status: 404 });
}
