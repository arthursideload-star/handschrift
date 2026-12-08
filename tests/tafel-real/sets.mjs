// Bildsätze des Messstands echter Tafelfotos:
//   alt  = Entwicklungssatz (sources.json, 18 Fotos von Wikimedia Commons) – an ihm wurde die Erkennung abgestimmt
//   neu  = Kontrollsatz (sources-neu.json, 21 weitere Original-Kreidetafelfotos von Flickr und Wikimedia Commons, freie
//          Lizenzen) – erst nach der Abstimmung gemessen, damit sichtbar wird, ob die Verbesserungen verallgemeinern
//   alle = beide
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const FILES = { alt: ['sources.json'], neu: ['sources-neu.json'], alle: ['sources.json', 'sources-neu.json'] };

/** @param {'alt'|'neu'|'alle'} set */
export function loadSources(set = 'alt') {
  const files = FILES[set];
  if (!files) throw new Error(`unbekannter Bildsatz „${set}“ (alt | neu | alle)`);
  return files.flatMap((f) => JSON.parse(readFileSync(join(HERE, f), 'utf8')));
}
