// Kontaktformular (kontakt.html): prüft die Eingaben und schickt sie an /api/kontakt (scripts/kontakt-handler.mjs).
// Speichert nichts im Browser (kein localStorage, keine Cookies).
// Englisch: en/contact.html benutzt dasselbe Formular (<html lang="en">).
const EN = document.documentElement.lang === 'en';
const L = (de, en) => (EN ? en : de);
const form = document.getElementById('kontakt-form');
if (form) {
  const $ = (id) => document.getElementById(id);
  const topic = $('k-topic'), email = $('k-email'), message = $('k-message'), send = $('k-send'), status = $('k-status');
  const countN = $('k-count-n');
  const openedAt = performance.now();
  const fallback = L('Schreib uns bitte direkt an kontakt@deinehandschrift.com.', 'Please write to kontakt@deinehandschrift.com instead.');
  // Der Server antwortet auf Deutsch (scripts/kontakt-handler.mjs), hier die englische Fassung je Fehlerart
  const problem = (data) => {
    if (!EN) return data.message;
    return { email: 'This email address does not look right. Please check it.', message: 'Your message is too short or too long (10 to 4000 characters).', rate_limited: 'You have just sent several messages. Please try again in a few minutes.' }[data.error];
  };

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
    if (!mail) { fieldErr(email, L('Bitte gib deine E-Mail-Adresse an, damit wir dir antworten können.', 'Please enter your email address so that we can reply.')); first ||= email; }
    else if (!email.checkValidity()) { fieldErr(email, L('Die E-Mail-Adresse sieht nicht richtig aus. Bitte prüfe sie.', 'This email address does not look right. Please check it.')); first ||= email; }
    else fieldErr(email, '');
    const text = message.value.trim();
    if (text.length < 10) { fieldErr(message, L('Bitte schreib uns ein paar Worte mehr (mindestens 10 Zeichen).', 'Please write a few more words (at least 10 characters).')); first ||= message; }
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
    send.textContent = L('Wird gesendet …', 'Sending …');
    try {
      const r = await fetch('/api/kontakt', {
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
        say(L(`Danke! Deine Nachricht ist bei uns angekommen. Wir antworten dir per E-Mail an ${to}.`, `Thank you! Your message has arrived. We will reply by email to ${to}.`), 'ok');
        status.focus();
      } else if (data.error === 'email') { fieldErr(email, problem(data)); email.focus(); }
      else if (data.error === 'message') { fieldErr(message, problem(data)); message.focus(); }
      else { say(problem(data) || `${L('Das hat gerade nicht geklappt.', 'That did not work.')} ${fallback}`, 'err'); status.focus(); }
    } catch {
      say(`${L('Die Verbindung hat nicht geklappt. Bitte versuch es noch einmal.', 'The connection failed. Please try again.')} ${fallback}`, 'err');
      status.focus();
    } finally {
      send.disabled = false;
      send.textContent = L('Nachricht senden', 'Send message');
    }
  });
}
