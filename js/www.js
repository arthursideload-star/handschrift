// www.deinehandschrift.com → deinehandschrift.com. Beides ist dieselbe Seite, aber für den Browser sind es zwei getrennte
// Speicher: Wer mal hier und mal dort landet, muss sich zweimal anmelden und sieht seine Texte nicht.
// Umgeleitet wird nur, wenn unter www noch gar nichts liegt. Wer hier schon arbeitet, bleibt mit seinen Daten hier.
// Klassisches Skript ganz oben im head von index.html, damit nichts aufblitzt.
(function () {
  if (location.hostname !== 'www.deinehandschrift.com') return;
  var target = 'https://deinehandschrift.com' + location.pathname + location.search + location.hash;
  try {
    // irgendetwas gespeichert, oder gerade von hier aus zu Google geschickt
    if (localStorage.length || sessionStorage.getItem('handschrift.google')) return;
  } catch (e) {
    return;
  }
  var page = document.documentElement;
  var done = false;
  function stay() {
    if (done) return;
    done = true;
    page.style.visibility = '';
  }
  function go() {
    if (done) return;
    done = true;
    location.replace(target);
  }
  page.style.visibility = 'hidden';
  setTimeout(stay, 1000); // der Speicher antwortet nicht: lieber hier bleiben
  try {
    var fresh = false;
    var open = indexedDB.open('handschrift', 1); // js/store.js
    open.onupgradeneeded = function () {
      fresh = true;
      open.transaction.abort(); // gab es noch nicht, soll es auch nicht geben
    };
    open.onerror = function () {
      fresh ? go() : stay();
    };
    open.onsuccess = function () {
      var db = open.result;
      try {
        var count = db.transaction('kv', 'readonly').objectStore('kv').count();
        count.onerror = stay;
        count.onsuccess = function () {
          db.close();
          count.result ? stay() : go();
        };
      } catch (e) {
        stay();
      }
    };
  } catch (e) {
    stay();
  }
})();
