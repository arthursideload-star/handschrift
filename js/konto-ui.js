// Fragen rund um das Konto: Abmelden, Daten herunterladen, Konto löschen. Geöffnet aus dem Konto-Dialog in js/cloud.js,
// das die nötigen Funktionen mitgibt. Jede Funktion gibt true zurück, wenn der Konto-Dialog danach zugehen soll.
import { proAn } from './pro-schalter.js';
import * as store from './store.js';
import { ask } from './frage.js';
import { TEXT_KEYS } from './geraet.js';
import { templatesToColumn } from './templates.js';
import { deliverFiles, toast } from './util.js';

const NOT_SAFE = 'Noch nicht alles von diesem Gerät ist in deinem Konto gesichert, zum Beispiel weil das Internet fehlt.';

export async function signOutDialog({ me, flush, signOut, wipe }) {
  const safe = await flush(5000);
  const how = await ask({
    id: 'signout-dialog',
    title: 'Abmelden?',
    text: safe
      ? ['Deine Schrift ist in deinem Konto gesichert.', 'Deine Texte liegen nur auf diesem Gerät. Bleiben sie hier, sieht sie nur, wer sich mit deinem Konto anmeldet.']
      : [NOT_SAFE, 'Meldest du dich nur ab, bleibt alles hier und wird gesichert, wenn du dich auf diesem Gerät wieder anmeldest.'],
    buttons: [
      { value: 'aus', label: 'Abmelden', kind: 'primary' },
      { value: 'weg', label: 'Abmelden und Daten von diesem Gerät löschen', kind: 'danger' },
      { value: null, label: 'Abbrechen' },
    ],
  });
  if (!how) return false;
  if (how === 'aus') {
    await signOut();
    toast('Abgemeldet. Deine Schrift bleibt auf diesem Gerät.');
    return true;
  }
  const sure = await ask({
    id: 'wipe-dialog',
    title: 'Daten von diesem Gerät löschen?',
    text: safe
      ? ['Deine Schrift bleibt in deinem Konto. Deine Texte gibt es nur hier, sie sind dann weg.']
      : [NOT_SAFE, 'Was noch nicht gesichert ist, geht verloren. Deine Texte gibt es nur hier, sie sind dann auch weg.'],
    buttons: [
      { value: true, label: 'Löschen und abmelden', kind: 'danger' },
      { value: false, label: 'Abbrechen' },
    ],
  });
  if (!sure) return false;
  if (!me) throw new Error('Das hat nicht geklappt. Lade die Seite neu.');
  await wipe();
  location.reload(); // die App hat alles noch im Arbeitsspeicher
  return true;
}

/** Alles, was die App über dieses Konto weiß, als lesbare Datei */
export async function exportData({ me, flush, close }) {
  await flush(3000);
  const vorlagen = templatesToColumn(await store.get('gnTemplate'));
  const texts = {};
  for (const k of TEXT_KEYS) {
    const v = localStorage.getItem(k);
    if (v != null && k !== 'handschrift.chat') texts[k.replace('handschrift.', '')] = v;
  }
  const data = {
    konto: { id: me?.id || null, email: me?.email || null, angelegt: me?.created_at || null },
    stand: new Date().toISOString(),
    schrift: (await store.get('font')) || null,
    einstellungen: (await store.get('settings')) || null,
    vorlagen: vorlagen?.items || [],
    texte: texts,
  };
  close(); // die Leiste „Teilen“ (js/util.js) läge sonst hinter dem Fenster
  const day = data.stand.slice(0, 10);
  await deliverFiles([new File([JSON.stringify(data, null, 1)], `meine-daten-${day}.json`, { type: 'application/json' })], { written: false });
  return true;
}

export async function deleteDialog({ me, deleteAccount }) {
  const first = await ask({
    id: 'delete-dialog',
    title: 'Konto löschen?',
    text: [
      `Gelöscht werden das Konto ${me?.email || ''} mit deiner Schrift, deinen Einstellungen und Vorlagen, die Kopie für ChatGPT und Claude und alles auf diesem Gerät.`,
      'Willst du etwas behalten, lade vorher deine Daten herunter.',
    ],
    buttons: [
      { value: true, label: 'Weiter', kind: 'danger' },
      { value: false, label: 'Abbrechen', kind: 'primary' },
    ],
  });
  if (!first) return false;
  const sure = await ask({
    id: 'delete-sure-dialog',
    title: 'Wirklich alles löschen?',
    text: ['Das lässt sich nicht rückgängig machen. Deine Buchstaben müsstest du neu zeichnen.'],
    buttons: [
      { value: true, label: 'Konto endgültig löschen', kind: 'danger' },
      { value: false, label: 'Abbrechen', kind: 'primary' },
    ],
  });
  if (!sure) return false;
  const { deleteChat } = await import('./chat-verbinden.js');
  const { gone } = await deleteAccount(async () => {
    // Zuerst Pro: Scheitert das, bleibt das Konto, sonst würde eine Testwoche ohne Konto weiterlaufen und abbuchen
    if (proAn()) await (await import('./pro-stand.js')).kasse.loeschen().catch((err) => { if (err.status !== 404) throw err; });
    await deleteChat();
  });
  await ask(
    gone
      ? { id: 'deleted-dialog', title: 'Dein Konto ist gelöscht', text: ['Deine Schrift und deine Daten sind weg. Danke, dass du dabei warst.'], buttons: [{ value: 1, label: 'Fertig', kind: 'primary' }] }
      : {
          id: 'deleted-dialog',
          title: 'Deine Daten sind gelöscht',
          text: [
            'Schrift, Einstellungen, Vorlagen und die Kopie für den Chat sind weg.',
            { html: '<p>Dein Login (E-Mail und Passwort) ist noch da, das können wir gerade nur von Hand löschen. Schreib uns dafür kurz über das <a href="./kontakt.html" target="_blank" rel="noopener">Kontaktformular</a>.</p>' },
          ],
          buttons: [{ value: 1, label: 'Fertig', kind: 'primary' }],
        },
  );
  location.reload();
  return true;
}
