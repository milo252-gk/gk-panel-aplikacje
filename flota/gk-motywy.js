/* GK — motywy wyglądu: JEDNO źródło dla aplikacji hali (hub), GK Trasy i GK Flota — decyzje właściciela 2026-12-10.

   Plik żyje w hubie (wspolne/klient/gk-motywy.js) razem z barwami (wspolne/klient/gk-motywy.css) i miniaturami logo
   (wspolne/klient/logo-strefa.svg, logo-grzeskowiak-sp.svg, logo-grzeskowiak-gk.svg; GK Factory — logo-gkf.png); GK Trasy i GK Flota
   mają kopie 1:1 w web/ (pilnuje .github/spojnosc.py). Personalizacja jest na każdym urządzeniu i zapisuje się NA KONCIE — hub
   (/api/v1/konto/wyglad w hali, /api/v1/gk/wyglad dla GK Trasy i GK Floty: {motyw, tryb, tekst}) przyjmuje wyłącznie kody z tej listy
   (WYGLAD_* w hala.py; test pilnuje).

   Okno „Personalizacja”: karty „Motywy firmowe” (miniatura logo, nazwa, plakietka „aktualny” / „historyczny”), pod nimi przełącznik
   Jak w systemie (domyślnie) / Jasny / Ciemny i Wielkość tekstu. Motyw zmienia TYLKO barwy (tło, powierzchnie, tekst, akcent — z kolorów logo firmy); logo
   w aplikacji zostaje GK Factory, miniatura logo jest wyłącznie na karcie wyboru. Domyślnie (osoba nic nie wybrała) — GK Factory,
   Jak w systemie (albo wspólny wybór gk.motyw z tego komputera), czyli dzisiejszy wygląd. Kody API: motyw gk | sp | grzeskowiak_sp |
   grzeskowiak_gk, tryb system | jasny | ciemny, tekst mniejszy | zwykly | wiekszy.

   NOWY MOTYW FIRMOWY = trzy dopiski (test wspolne/testy/t_konto_wyglad.py pilnuje, żeby żadnego nie zabrakło):
     1) wpis w MOTYWY niżej: kod (małe litery, cyfry, „_”), nazwa na karcie, stan ('aktualny' | 'historyczny'), miniatura logo (plik
        obok tego), barwa płytki pod miniaturą, barwy paska przeglądarki dla trybu jasnego i ciemnego (= --marka-tlo z gk-motywy.css);
     2) dwa bloki barw w gk-motywy.css: :root[data-gk-motyw="<kod>"] (jasny) i :root[data-gk-motyw="<kod>"][data-motyw="ciemny"]
        — w nich też akcent motywu; kontrast ≥ 4,5:1 liczy test sam (8 kombinacji i każda nowa);
     3) kod w WYGLAD_MOTYWY w hubie (hala.py) i w PERSONALIZACJA_WARTOSCI w GK Trasy (trasex.py) i GK Flocie (flotex.py);
   potem skopiuj gk-motywy.js, gk-motywy.css i miniaturę logo do GK Trasy i GK Floty (web/) i dopisz miniaturę do list service workerów
   (panel/web/sw.js i sw.js aplikacji hali, sw.js GK Trasy i GK Floty).

   Same dane i drobne funkcje (bez DOM) — ładowany w <head> przed motyw.js; działa też w Node (testy). */

(function (global) {
  'use strict';

  var MOTYWY = [
    { kod: 'gk', nazwa: 'GK Factory', stan: 'aktualny', logo: 'logo-gkf.png', plytka: '#FFFFFF',
      pasek: { jasny: '#4E4E4E', ciemny: '#191817' } },
    { kod: 'sp', nazwa: 'Strefa Płyt', stan: 'aktualny', logo: 'logo-strefa.svg', plytka: '#FFFFFF',
      pasek: { jasny: '#BB212D', ciemny: '#8E1822' } },
    { kod: 'grzeskowiak_sp', nazwa: 'Firma Grześkowiak (SP)', stan: 'historyczny', logo: 'logo-grzeskowiak-sp.svg', plytka: '#FFFFFF',
      pasek: { jasny: '#1E1916', ciemny: '#0F0C0B' } },
    // Miniatura i barwy odwzorowane ze zdjęcia elewacji (złote godło na grafitowej ścianie) — właściciel może później dać wektor.
    { kod: 'grzeskowiak_gk', nazwa: 'Firma Grześkowiak (GK)', stan: 'historyczny', logo: 'logo-grzeskowiak-gk.svg', plytka: '#4A4B4E',
      pasek: { jasny: '#4A4B4E', ciemny: '#4A4B4E' } },
  ];
  // „Jak w systemie” — domyślny: jasny albo ciemny wg systemu komputera (wspólny klucz gk.motyw bez wartości).
  var TRYBY = [['system', 'Jak w systemie'], ['jasny', 'Jasny'], ['ciemny', 'Ciemny']];
  var TEKSTY = [['mniejszy', 'Mniejszy'], ['zwykly', 'Zwykły'], ['wiekszy', 'Większy']];
  var DOMYSLNY = 'gk';

  function kody(lista) { var w = []; for (var i = 0; i < lista.length; i++) w.push(lista[i].kod || lista[i][0]); return w; }

  var M = {
    MOTYWY: MOTYWY, TRYBY: TRYBY, TEKSTY: TEKSTY, DOMYSLNY: DOMYSLNY,
    // Kody w kolejności kart — te same co WYGLAD_MOTYWY / WYGLAD_TRYBY / WYGLAD_TEKSTY w hubie.
    KODY_MOTYWOW: kody(MOTYWY), KODY_TRYBOW: kody(TRYBY), KODY_TEKSTOW: kody(TEKSTY),
    motyw: function (kod) {
      for (var i = 0; i < MOTYWY.length; i++) if (MOTYWY[i].kod === kod) return MOTYWY[i];
      return null;
    },
    // Barwa paska przeglądarki (meta theme-color) = --marka-tlo; arkusza w chwili startu jeszcze nie ma, więc tu na sztywno.
    pasek: function (kod, ciemny) {
      var m = M.motyw(kod) || MOTYWY[0];
      return ciemny ? m.pasek.ciemny : m.pasek.jasny;
    },
  };

  global.GKMotywy = M;
  if (typeof module !== 'undefined' && module.exports) module.exports = M;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
