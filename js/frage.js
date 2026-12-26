// Eine Frage mit Knöpfen als Fenster über der Seite. Bleibt nie hängen: Wird das Fenster ohne Wahl geschlossen (Escape,
// Zurück-Geste), kommt null zurück, und wer fragt, muss damit umgehen.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let nr = 0;
/**
 * @param o.title    Überschrift
 * @param o.text     Absätze (Text, wird maskiert); { html } für fertiges HTML
 * @param o.buttons  [{ value, label, kind: 'primary' | 'danger' | '' }]
 * @param o.signal   AbortSignal: Fenster schließen, die Frage hat sich erledigt
 * @returns gewählter value oder null
 */
export function ask({ title, text = [], buttons, signal, id = '' }) {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve(null);
    const dlg = document.createElement('dialog');
    dlg.className = 'cloud-dialog';
    if (id) dlg.id = id;
    const h = `frage-${++nr}`;
    dlg.setAttribute('aria-labelledby', h);
    dlg.innerHTML = `<div class="cloud-form">
        <h2 id="${h}" tabindex="-1">${esc(title)}</h2>
        ${[].concat(text).map((p) => (p.html ? p.html : `<p>${esc(p)}</p>`)).join('')}
        <div class="cloud-stack">${buttons.map((b, i) => `<button type="button" class="btn ${esc(b.kind || '')}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div>
      </div>`;
    let value = null;
    dlg.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => {
      value = buttons[b.dataset.i].value;
      dlg.close();
    }));
    signal?.addEventListener('abort', () => dlg.close(), { once: true });
    dlg.addEventListener('close', () => {
      dlg.remove();
      resolve(value);
    });
    document.body.append(dlg);
    dlg.showModal();
    dlg.querySelector('h2').focus(); // nicht gleich auf dem ersten Knopf stehen: Enter soll nichts auslösen
  });
}
