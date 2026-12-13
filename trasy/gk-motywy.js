/* GK — wygląd aplikacji: JEDNO źródło dla aplikacji hali (hub), GK Trasy i GK Flota.

   Decyzja właściciela 2026-12-12: JEDEN motyw — GK Factory — w trybach Jak w systemie / Jasny / Ciemny / Wysoki kontrast, do tego
   Wielkość tekstu. Motywy firmowe z 10.12 (Strefa Płyt, Firma Grześkowiak SP i GK) zniknęły z wyboru; kolor przewodni zostaje
   pomarańczowy (bez wyboru akcentu). Wybór jest w Ustawieniach, w części „Wygląd” (nie ma już przycisku „Personalizacja” w nagłówku).

   Plik żyje w hubie (wspolne/klient/gk-motywy.js) razem z barwami (wspolne/klient/gk-motywy.css); GK Trasy i GK Flota mają kopie 1:1
   w web/ (pilnuje .github/spojnosc.py). Wygląd zapisuje się NA KONCIE — hub (/api/v1/konto/wyglad w hali, /api/v1/gk/wyglad dla
   GK Trasy i GK Floty: {motyw, tryb, tekst}). Kody API: motyw gk, tryb system | jasny | ciemny | kontrast, tekst mniejszy | zwykly |
   wiekszy (WYGLAD_* w hala.py, PERSONALIZACJA_WARTOSCI w trasex.py i flotex.py; test pilnuje).

   STARE ZAPISY: na kontach i w pamięci urządzeń zostały kody dawnych motywów (sp, grzeskowiak_sp, grzeskowiak_gk) — nikt ich nie
   przepisuje. Serwery dalej je przyjmują i oddają (DAWNE_MOTYWY), a aplikacja każdy traktuje jak GK Factory; tryb i wielkość tekstu
   z takiego zapisu działają bez zmian. Starsza kopia aplikacji (sprzed 12.12) nie zna trybu „kontrast” — pokazuje wtedy tryb urządzenia.

   Same dane i drobne funkcje (bez DOM) — ładowany w <head> przed motyw.js; działa też w Node (testy). */

(function (global) {
  'use strict';

  var MOTYWY = [
    { kod: 'gk', nazwa: 'GK Factory', pasek: { jasny: '#4E4E4E', ciemny: '#191817', kontrast: '#000000' } },
  ];
  // Kody motywów sprzed 12.12 — tylko do odczytu starych zapisów (każdy = GK Factory); nowego zapisu z takim kodem aplikacja nie robi.
  var DAWNE_MOTYWY = ['sp', 'grzeskowiak_sp', 'grzeskowiak_gk'];
  // „Jak w systemie” — domyślny: jasny albo ciemny wg systemu urządzenia. „Wysoki kontrast” — jasne tło, czarny tekst, wyraźne ramki.
  var TRYBY = [['system', 'Jak w systemie'], ['jasny', 'Jasny'], ['ciemny', 'Ciemny'], ['kontrast', 'Wysoki kontrast']];
  var TEKSTY = [['mniejszy', 'Mniejszy'], ['zwykly', 'Zwykły'], ['wiekszy', 'Większy']];
  var DOMYSLNY = 'gk';

  function kody(lista) { var w = []; for (var i = 0; i < lista.length; i++) w.push(lista[i].kod || lista[i][0]); return w; }

  var M = {
    MOTYWY: MOTYWY, DAWNE_MOTYWY: DAWNE_MOTYWY, TRYBY: TRYBY, TEKSTY: TEKSTY, DOMYSLNY: DOMYSLNY,
    // Kody w kolejności wyboru — te same co WYGLAD_MOTYWY / WYGLAD_TRYBY / WYGLAD_TEKSTY w hubie.
    KODY_MOTYWOW: kody(MOTYWY), KODY_TRYBOW: kody(TRYBY), KODY_TEKSTOW: kody(TEKSTY),
    motyw: function (kod) {
      for (var i = 0; i < MOTYWY.length; i++) if (MOTYWY[i].kod === kod) return MOTYWY[i];
      return null;
    },
    /* Tryb wybrany przez osobę → to, co trafia na <html>: { baza: 'jasny' | 'ciemny', kontrast: bool }. „Jak w systemie” rozstrzyga
       systemCiemny; wysoki kontrast stoi na jasnej bazie (jedna wersja: jasne tło, czarny tekst — właściciel 12.12). */
    rozwiaz: function (tryb, systemCiemny) {
      if (tryb === 'kontrast') return { baza: 'jasny', kontrast: true };
      if (tryb === 'ciemny' || (tryb !== 'jasny' && systemCiemny)) return { baza: 'ciemny', kontrast: false };
      return { baza: 'jasny', kontrast: false };
    },
    // Barwa paska przeglądarki (meta theme-color) = --marka-tlo; arkusza w chwili startu jeszcze nie ma, więc tu na sztywno.
    // Trzeci argument (kontrast) jest nowy — starsze wywołanie pasek(kod, ciemny) działa jak dotąd.
    pasek: function (kod, ciemny, kontrast) {
      var m = M.motyw(kod) || MOTYWY[0];
      return kontrast ? m.pasek.kontrast : (ciemny ? m.pasek.ciemny : m.pasek.jasny);
    },
  };

  global.GKMotywy = M;
  if (typeof module !== 'undefined' && module.exports) module.exports = M;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
