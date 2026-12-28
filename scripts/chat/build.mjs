// Baut die Ansicht für den Chat zu EINER HTML-Datei zusammen (im iframe des Chats darf nichts nachgeladen werden).
// Kleiner Bündler statt Abhängigkeit: Die Module der App benutzen nur „import { a, b as c } from './x.js'“ und
// „export const/let/function/class“. Alles andere bricht hier mit einer Meldung ab. Test: tests/chat.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, relative } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const IMPORT = /^import\s*\{([^}]*)\}\s*from\s*'([^']+)';?[^\n]*$/gm;

export function bundle(entry) {
  const order = [];
  const seen = new Map(); // Datei → 'offen' | Nummer
  const visit = (file) => {
    if (seen.get(file) === 'offen') throw new Error(`Kreis bei ${file}`);
    if (seen.has(file)) return seen.get(file);
    seen.set(file, 'offen');
    let src = readFileSync(file, 'utf8');
    src = src.replace(IMPORT, (_, names, from) => {
      const id = visit(resolve(dirname(file), from));
      return `const {${names.replace(/\s+as\s+/g, ': ').replace(/\s+/g, ' ')}} = ${id};`;
    });
    const names = [];
    src = src.replace(/^export\s+((?:async\s+)?function\*?|const|let|class)\s+([\w$]+)([^\n]*)/gm, (all, kind, name, rest) => {
      names.push(name);
      if (kind === 'const') for (const m of rest.matchAll(/,\s*([A-Za-z_$][\w$]*)\s*=\s*(?=[\w'"])/g)) if (/^\s*=\s*[\w'"]+\s*,/.test(rest)) names.push(m[1]);
      return `${kind} ${name}${rest}`;
    });
    src = src.replace(/^export\s*\{([^}]*)\};?[ \t]*$/gm, (_, list) => {
      for (const x of list.split(',').map((v) => v.trim()).filter(Boolean)) names.push(x.replace(/^([\w$]+)\s+as\s+([\w$]+)$/, '$2: $1'));
      return '';
    });
    const left = /^\s*(?:import\b[^(.]|export\b).*$/m.exec(src);
    if (left) throw new Error(`${relative(process.cwd(), file)}: kann „${left[0].trim().slice(0, 80)}“ nicht bündeln`);
    const id = `m${order.length + 1}`;
    order.push(`const ${id} = (() => {\n${src}\nreturn {${names.join(', ')}};\n})();`);
    seen.set(file, id);
    return id;
  };
  visit(resolve(entry));
  return `'use strict';\n${order.join('\n')}`;
}

const script = (entry) => bundle(resolve(HERE, entry)).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');

/** Karte für Arbeitsblätter: nur die Hülle, das Programm lädt sie von unserer Seite (js/chat-arbeitsblatt.js) */
export const sheetHtml = () => readFileSync(resolve(HERE, 'blatt.html'), 'utf8').replace('%SKRIPT%', () => script('blatt.js'));

export function widgetHtml() {
  const js = script('widget.js');
  const font = readFileSync(resolve(HERE, '../../js/beispielschrift.json'), 'utf8').trim().replace(/</g, '\\u003c');
  return readFileSync(resolve(HERE, 'widget.html'), 'utf8').replace('%SCHRIFT%', () => font).replace('%VORLAGE%', () => readFileSync(resolve(HERE, '../../templates/standard.goodnotes')).toString('base64')).replace('%SKRIPT%', () => js);
}
