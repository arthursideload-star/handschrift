// Small banner "Neue Version verfügbar – Neu laden". The service worker (sw.js) posts a message
// after an update took over; we never reload the page on our own (the user may be drawing).
function show() {
  if (document.getElementById('update-banner')) return;
  const bar = document.createElement('div');
  bar.id = 'update-banner';
  bar.setAttribute('role', 'status');
  Object.assign(bar.style, {
    position: 'fixed', left: '50%', bottom: '16px', transform: 'translateX(-50%)', zIndex: '99999',
    display: 'flex', gap: '12px', alignItems: 'center', padding: '10px 14px', borderRadius: '12px',
    background: '#1f2937', color: '#fff', font: '15px system-ui, sans-serif', boxShadow: '0 4px 16px rgba(0,0,0,.3)',
    maxWidth: 'calc(100vw - 24px)',
  });
  const t = document.createElement('span');
  t.textContent = 'Neue Version verfügbar';
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = 'Neu laden';
  Object.assign(b.style, { padding: '6px 12px', borderRadius: '8px', border: '0', background: '#fff', color: '#1f2937', font: 'inherit', fontWeight: '600', cursor: 'pointer' });
  b.addEventListener('click', () => location.reload());
  const x = document.createElement('button');
  x.type = 'button';
  x.textContent = '×';
  x.setAttribute('aria-label', 'Später');
  Object.assign(x.style, { border: '0', background: 'transparent', color: '#fff', font: 'inherit', fontSize: '20px', cursor: 'pointer' });
  x.addEventListener('click', () => bar.remove());
  bar.append(t, b, x);
  document.body.appendChild(bar);
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'handschrift-update') show();
  });
}
