/* Strażnik wejścia GK Produkcja (spec W5 §1.1) — PIERWSZY skrypt index.html w panel/, lider/, ur/ i kj/, synchronicznie, ES5.
   Osoba z kilkoma modułami (kierownik, Lider UR…) ma jedną aplikację: powloka.html z modułami w ramkach. Strażnik przenosi tam
   tylko pierwsze wejście; większość ludzi zostaje w trybie bezpośrednim (dzisiejszy index.html, ta sama baza, worker i push).
   Nic tu nie kasuje danych. Wyłącznik (plan B): WLACZONA = false — powłoka tylko z ?proba=1 albo hala.<E>.powloka-proba = '1'. */
(function (w) {
  'use strict';
  var WLACZONA = true;
  w.GK_POWLOKA_WLACZONA = WLACZONA;                           // haczyk sesji w hala.js działa tylko przy === true
  try {
    var l = w.location, q = l.search || '', cz = l.pathname.split('/'), E = cz[cz.length - 2];
    if (!/^(panel|lider|ur|kj)$/.test(E)) return;
    if (w.top !== w.self) {                                   // moduł w ramce powłoki
      if (/[?&]w=menu(&|$)/.test(q)) w.document.documentElement.className += ' gk-powloka-menu';
      return;
    }
    if (/[?&]sam=1(&|$)/.test(q)) return;                     // tryb bezpośredni na życzenie (testy, awaryjnie)
    var ls = w.localStorage, zapis = {};
    if (/[?&]proba=1(&|$)/.test(q)) ls.setItem('hala.' + E + '.powloka-proba', '1');
    if (/[?&]proba=0(&|$)/.test(q)) ls.removeItem('hala.' + E + '.powloka-proba');
    try { zapis = JSON.parse(ls.getItem('hala.' + E + '.powloka') || '{}') || {}; } catch (e) { zapis = {}; }
    if (zapis.sam === true) return;                           // ta osoba ma tylko ten moduł — dzisiejsza aplikacja
    if (ls.getItem('hala.' + E + '.powloka-proba') === '1') w.GK_POWLOKA_WLACZONA = true;   // próba przy wyłączniku
    if (!w.GK_POWLOKA_WLACZONA) return;
    // Bez sieci i bez śladu powłoki na tym telefonie (stara wersja w pamięci workera może nie mieć powloka.html) — zostajemy.
    if (w.navigator && w.navigator.onLine === false && !zapis.moduly) return;
    var skok = +(w.sessionStorage.getItem('hala.' + E + '.powloka-skok') || 0);
    if (Date.now() - skok < 3000) return;                     // przed chwilą stąd skakaliśmy — bez pętli (offline, zła kopia)
    w.sessionStorage.setItem('hala.' + E + '.powloka-skok', String(Date.now()));
    w.location.replace('powloka.html' + l.hash);                      // bez window.stop(): w Chromium przerywa też to przejście
  } catch (e) { /* brak pamięci przeglądarki — zostaje dzisiejsza aplikacja */ }
})(window);
