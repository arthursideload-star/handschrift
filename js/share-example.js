// Fills the example share link in the help text (was an inline script; the CSP allows no inline scripts).
const el = document.getElementById('share-link-example');
if (el) el.textContent = location.origin + location.pathname + '#text=Dein%20Text';
