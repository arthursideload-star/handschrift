// Kontaktformular (kontakt.html): prüft die Eingaben und schickt sie an /api/kontakt (scripts/kontakt-handler.mjs).
// Speichert nichts im Browser (kein localStorage, keine Cookies).
const form = document.getElementById('kontakt-form');
if (form) {
  const $ = (id) => document.getElementById(id);
  const topic = $('k-topic'), email = $('k-email'), message = $('k-message'), send = $('k-send'), status = $('k-status');
  const countN = $('k-count-n');
  const openedAt = performance.now();
  const fallback = 'Schreib uns bitte direkt an kontakt@deinehandschrift.com.';

  // Thema aus der Adresse übernehmen, z. B. /kontakt.html?thema=konto (Link aus der Datenschutzerklärung)
  const wanted = new URLSearchParams(location.search).get('thema');
  if (wanted && [...topic.options].some((o) => o.value === wanted)) topic.value = wanted;

  const fieldErr = (input, text) => {
    const err = $(`${input.id}-err`);
    if (!err) return;
    err.hidden = !text;
    err.textContent = text || '';
    input.toggleAttribute('aria-invalid', !!text);
    if (!text) input.removeAttribute('aria-invalid');
  };
  const say = (text, kind) => {
    status.hidden = !text;
    status.textContent = text || '';
    status.className = `status${kind ? ` status-${kind}` : ''}`;
  };
  const check = () => {
    let first = null;
    const mail = email.value.trim();
    if (!mail) { fieldErr(email, 'Bitte gib deine E-Mail-Adresse an, damit wir dir antworten können.'); first ||= email; }
    else if (!email.checkValidity()) { fieldErr(email, 'Die E-Mail-Adresse sieht nicht richtig aus. Bitte prüfe sie.'); first ||= email; }
    else fieldErr(email, '');
    const text = message.value.trim();
    if (text.length < 10) { fieldErr(message, 'Bitte schreib uns ein paar Worte mehr (mindestens 10 Zeichen).'); first ||= message; }
    else fieldErr(message, '');
    return first;
  };

  message.addEventListener('input', () => { countN.textContent = String(message.value.length); if (message.hasAttribute('aria-invalid') && message.value.trim().length >= 10) fieldErr(message, ''); });
  email.addEventListener('input', () => { if (email.hasAttribute('aria-invalid') && email.checkValidity()) fieldErr(email, ''); });

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (send.disabled) return;
    say('');
    const bad = check();
    if (bad) { bad.focus(); return; }
    send.disabled = true;
    send.textContent = 'Wird gesendet …';
    try {
      // Auf der Ausweich-Adresse (GitHub Pages) gibt es keinen Server: Angaben gar nicht erst an GitHub schicken.
      const r = location.hostname.endsWith('.github.io') ? new Response(null, { status: 404 }) : await fetch('/api/kontakt', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          topic: topic.value,
          name: $('k-name').value,
          email: email.value.trim(),
          message: message.value,
          website: $('k-website').value,
          elapsed: Math.round(performance.now() - openedAt),
        }),
      });
      let data = {};
      try { data = await r.json(); } catch { /* keine JSON-Antwort, z. B. auf der Ausweich-Adresse ohne Server */ }
      if (r.ok && data.ok) {
        const to = email.value.trim();
        form.reset();
        countN.textContent = '0';
        say(`Danke! Deine Nachricht ist bei uns angekommen. Wir antworten dir per E-Mail an ${to}.`, 'ok');
        status.focus();
      } else if (data.error === 'email') { fieldErr(email, data.message); email.focus(); }
      else if (data.error === 'message') { fieldErr(message, data.message); message.focus(); }
      else { say(data.message || `Das hat gerade nicht geklappt. ${fallback}`, 'err'); status.focus(); }
    } catch {
      say(`Die Verbindung hat nicht geklappt. Bitte versuch es noch einmal. ${fallback}`, 'err');
      status.focus();
    } finally {
      send.disabled = false;
      send.textContent = 'Nachricht senden';
    }
  });
}
