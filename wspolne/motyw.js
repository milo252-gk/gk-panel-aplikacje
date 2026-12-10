/* Motyw: jak w telefonie / jasny / ciemny — jeden dla czterech aplikacji (jak Motyw w GK Trasy i GK Flota).

   Ładuje się w <head> PRZED arkuszami (<script src="../wspolne/motyw.js"></script> zaraz po
   <meta name="theme-color">). Inaczej pierwszy obraz jest zawsze jasny i ktoś, kto wybrał ciemny,
   dostaje w oczy białą kartkę przy każdym otwarciu.

   Wybór trzyma URZĄDZENIE, nie konto: ekran logowania rysuje się, zanim wiadomo, kto się loguje,
   a telefon bywa wspólny. Dlatego wylogowanie go nie kasuje.

   Klucz `gk.motyw` jest wspólny dla WSZYSTKICH programów GK (recenzja 2026-10-05, KONTRAKT §9): na GitHub Pages
   cztery aplikacje hali, GK Trasy i GK Flota leżą pod jednym adresem (milo252-gk.github.io), więc osoba z kilkoma
   programami ustawiała motyw trzy razy (`hala.motyw`, `gk-trasy.motyw`, `gk-flota.motyw`). Wartości jak w programach
   transportu: 'jasny' | 'ciemny'; „jak w telefonie” = BRAK klucza (nie zapisujemy 'auto').
   Migracja: przy pierwszym starcie po aktualizacji, gdy `gk.motyw` jeszcze nie ma, przejmujemy stary `hala.motyw`
   (a przed nim UR/KJ `hala.ur.motyw`, `hala.kj.motyw`) i stare klucze kasujemy. Kasujemy, a nie zapisujemy dalej w obu:
   gdy ktoś w GK Trasy wybierze „jak w telefonie” (usunie `gk.motyw`), zostawiony `hala.motyw` przywróciłby stary wybór.

   „Jak w telefonie” = brak atrybutu data-motyw; wtedy hala.css sam idzie za prefers-color-scheme,
   także gdy telefon przełączy się o zmierzchu przy otwartej aplikacji.

   PERSONALIZACJA (decyzje właściciela 2026-12-10, tylko Panel na komputerze): <script src="../wspolne/motyw.js"
   data-personalizacja="panel">, poprzedzony <script src="../wspolne/gk-motywy.js"> (jedno źródło motywów z Panelem SP), włącza
   „Motywy firmowe” (GK Factory — domyślny, Strefa Płyt, Firma Grześkowiak SP i GK), tryb (Jak w systemie — domyślny, Jasny, Ciemny)
   i wielkość tekstu. Motyw zmienia tylko barwy (gk-motywy.css); logo w aplikacji zostaje GK Factory. Wybór należy do KONTA (hub:
   /api/v1/konto/wyglad — zapisuje i pobiera konto.js); tu jest tylko ostatnie ustawienie na tym komputerze, pod NOWYM kluczem
   `hala.<app>.wyglad` ({motyw, tryb, tekst, kto, doWyslania}) — z niego pierwszy obraz po otwarciu (także bez sieci). Tryb idzie też
   do wspólnego `gk.motyw` (Jak w systemie = brak klucza), więc telefon i inne programy GK na tym komputerze widzą ten sam wybór;
   bez zapisu wyglądu tryb bierze się z `gk.motyw` (dzisiejszy wygląd). Telefon (≤ 820 px) personalizacji nie ma.
   Atrybuty na <html>: data-motyw (jasny/ciemny; brak = jak w systemie), data-gk-motyw (motyw inny niż GK Factory), data-tekst.

   Każdy dostęp do localStorage w try/catch: w Safari w trybie prywatnym sam dostęp rzuca wyjątkiem.

   API: HalaMotyw.odczytaj() → 'auto' | 'jasny' | 'ciemny'; HalaMotyw.ustaw(w) → true, gdy zapamiętane
   (false = tryb prywatny: działa do zamknięcia karty — aplikacja mówi to człowiekowi);
   HalaMotyw.zastosuj(); HalaMotyw.ciemny() → czy teraz widać ciemny.
   Personalizacja: HalaMotyw.personalizacja() → czy ten ekran ją ma (aplikacja z atrybutem, gk-motywy.js i szerokość komputera);
   wyglad() → {motyw, tryb, tekst}; ustawWyglad(w, {kto, doWyslania}) → true, gdy zapamiętane; pamiecWygladu() → zapis albo null;
   wyczyscWyglad(); MOTYWY, TRYBY, TEKSTY — dozwolone kody (z gk-motywy.js; te same w hubie: WYGLAD_MOTYWY…).              */

(function (global) {
  'use strict';

  var KLUCZ = 'gk.motyw';
  // Kolejność = pierwszeństwo przy migracji: wspólny klucz hali (D30), potem jeszcze starsze UR i KJ.
  var STARE_KLUCZE = ['hala.motyw', 'hala.ur.motyw', 'hala.kj.motyw'];
  // Kolor paska przeglądarki = --marka-tlo w danym motywie (hala.css). Tu na sztywno, bo arkusza jeszcze nie ma.
  var PASEK = { jasny: '#4E4E4E', ciemny: '#191817' };
  // Motywy z gk-motywy.js (ładuje go tylko Panel); bez niego — sam tryb, jak w GK Produkcja, UR i KJ.
  var GM = global.GKMotywy || null;
  var MOTYWY = GM ? GM.KODY_MOTYWOW : ['gk'];
  var TRYBY = GM ? GM.KODY_TRYBOW : ['system', 'jasny', 'ciemny'];
  var TEKSTY = GM ? GM.KODY_TEKSTOW : ['zwykly'];
  var DOMYSLNY = GM ? GM.DOMYSLNY : 'gk';
  var wybranyBezPamieci = null;   // tryb prywatny: wybór żyje do zamknięcia karty
  var wygladBezPamieci = null;

  // Personalizację włącza atrybut skryptu (tylko Panel) — czytany raz, przy ładowaniu.
  var skrypt = global.document && global.document.currentScript;
  var aplikacja = skrypt && skrypt.getAttribute ? skrypt.getAttribute('data-personalizacja') : null;
  // Klucz aplikacji hali (hala.<app>.…, KONTRAKT §9); personalizację ma dziś tylko Panel.
  var KLUCZ_WYGLADU = 'hala.panel.wyglad';
  var wlaczona = aplikacja === 'panel' && !!GM;

  function czytaj(k) { try { return global.localStorage.getItem(k); } catch (e) { return null; } }

  function przejmijStary() {
    try {
      if (global.localStorage.getItem(KLUCZ) === null) {
        for (var i = 0; i < STARE_KLUCZE.length; i++) {
          var w = global.localStorage.getItem(STARE_KLUCZE[i]);
          if (w === 'jasny' || w === 'ciemny') { global.localStorage.setItem(KLUCZ, w); break; }
        }
      }
      for (var j = 0; j < STARE_KLUCZE.length; j++) global.localStorage.removeItem(STARE_KLUCZE[j]);
    } catch (e) { /* tryb prywatny — zostaje „jak w telefonie” */ }
  }

  function systemCiemny() {
    try { return !!(global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches); } catch (e) { return false; }
  }

  function komputer() {
    try { return !!(global.matchMedia && global.matchMedia('(min-width: 821px)').matches); } catch (e) { return false; }
  }

  function jest(lista, w) { return lista.indexOf(w) >= 0; }

  // Tryb z gk.motyw (wspólny wybór programów GK): 'jasny' | 'ciemny' | 'system'.
  function trybUrzadzenia() { var w = M.odczytaj(); return w === 'auto' ? 'system' : w; }

  // Zapis wyglądu z pamięci tego komputera; złe albo obce wartości = brak (wygląd domyślny), nigdy wyjątek.
  function pamiec() {
    if (!wlaczona) return null;
    if (wygladBezPamieci) return wygladBezPamieci;
    var t = czytaj(KLUCZ_WYGLADU);
    if (!t) return null;
    try {
      var p = JSON.parse(t);
      if (!p || typeof p !== 'object') return null;
      return { motyw: jest(MOTYWY, p.motyw) ? p.motyw : DOMYSLNY, tryb: jest(TRYBY, p.tryb) ? p.tryb : trybUrzadzenia(),
               tekst: jest(TEKSTY, p.tekst) ? p.tekst : 'zwykly', kto: p.kto || null, doWyslania: !!p.doWyslania };
    } catch (e) { return null; }
  }

  // Tryb → wspólny klucz gk.motyw (Jak w systemie = bez klucza); false = tryb prywatny.
  function zapiszTryb(w) {
    wybranyBezPamieci = null;
    try {
      if (w === 'jasny' || w === 'ciemny') global.localStorage.setItem(KLUCZ, w); else global.localStorage.removeItem(KLUCZ);
      return true;
    } catch (e) {
      wybranyBezPamieci = (w === 'jasny' || w === 'ciemny') ? w : 'auto';
      return false;
    }
  }

  var M = {
    MOTYWY: MOTYWY, TRYBY: TRYBY, TEKSTY: TEKSTY, DOMYSLNY: DOMYSLNY,
    odczytaj: function () {
      var w = wybranyBezPamieci || czytaj(KLUCZ);
      return w === 'jasny' || w === 'ciemny' ? w : 'auto';
    },
    // Czy ten ekran pokazuje personalizację: aplikacja z atrybutem (Panel) i szerokość komputera.
    personalizacja: function () { return wlaczona && komputer(); },
    pamiecWygladu: pamiec,
    wyglad: function () {
      var p = M.personalizacja() ? pamiec() : null;
      // Nic nie wybrane → GK Factory w trybie z gk.motyw (dzisiejszy wygląd; zwykle Jak w systemie).
      return p ? { motyw: p.motyw, tryb: p.tryb, tekst: p.tekst } : { motyw: DOMYSLNY, tryb: trybUrzadzenia(), tekst: 'zwykly' };
    },
    ciemny: function () {
      var t = M.wyglad().tryb;
      return t === 'ciemny' || (t === 'system' && systemCiemny());
    },
    zastosuj: function () {
      var korzen = global.document.documentElement, wg = M.wyglad();
      var firmowy = M.personalizacja() && wg.motyw !== DOMYSLNY;
      // Motyw firmowy ma osobny blok jasny i ciemny (gk-motywy.css) — „Jak w systemie” rozstrzygamy tu (zmianę systemu łapie czujnik niżej).
      var tryb = firmowy && wg.tryb === 'system' ? (systemCiemny() ? 'ciemny' : 'jasny') : wg.tryb;
      if (tryb === 'jasny' || tryb === 'ciemny') korzen.setAttribute('data-motyw', tryb); else korzen.removeAttribute('data-motyw');
      if (firmowy) korzen.setAttribute('data-gk-motyw', wg.motyw); else korzen.removeAttribute('data-gk-motyw');
      if (M.personalizacja() && wg.tekst !== 'zwykly') korzen.setAttribute('data-tekst', wg.tekst); else korzen.removeAttribute('data-tekst');
      var pasek = global.document.querySelector('meta[name="theme-color"]');
      if (pasek) pasek.setAttribute('content', GM && M.personalizacja() ? GM.pasek(wg.motyw, M.ciemny()) : (M.ciemny() ? PASEK.ciemny : PASEK.jasny));
    },
    ustaw: function (w) {
      var tryb = (w === 'jasny' || w === 'ciemny') ? w : 'system';
      var zapamietane = zapiszTryb(tryb);
      // Panel na komputerze: zwykły przełącznik motywu zmienia też tryb zapisany dla konta (inaczej zapis wyglądu by go przykrył).
      var p = M.personalizacja() ? pamiec() : null;
      if (p) zapamietane = M.ustawWyglad({ tryb: tryb }, { kto: p.kto, doWyslania: true }) && zapamietane;
      M.zastosuj();
      return zapamietane;
    },
    // Zapis wyglądu (tylko aplikacja z personalizacją): łączy z bieżącym, zapamiętuje na komputerze i od razu rysuje.
    // Tryb idzie też do gk.motyw (wspólny wybór jasny/ciemny programów GK na tym komputerze).
    ustawWyglad: function (w, opcje) {
      if (!wlaczona) return false;
      w = w || {}; opcje = opcje || {};
      var stary = pamiec() || { motyw: DOMYSLNY, tryb: trybUrzadzenia(), tekst: 'zwykly' };
      var nowy = { motyw: jest(MOTYWY, w.motyw) ? w.motyw : stary.motyw, tryb: jest(TRYBY, w.tryb) ? w.tryb : stary.tryb,
                   tekst: jest(TEKSTY, w.tekst) ? w.tekst : stary.tekst,
                   kto: opcje.kto !== undefined ? opcje.kto : (stary.kto || null), doWyslania: !!opcje.doWyslania };
      var zapamietane = true;
      try { global.localStorage.setItem(KLUCZ_WYGLADU, JSON.stringify(nowy)); wygladBezPamieci = null; }
      catch (e) { zapamietane = false; wygladBezPamieci = nowy; }
      if (nowy.tryb !== trybUrzadzenia()) zapiszTryb(nowy.tryb);
      M.zastosuj();
      return zapamietane;
    },
    // Inna osoba bez zapisanego wyglądu na koncie: komputer wraca do wyglądu domyślnego (nie pokazuje cudzego).
    wyczyscWyglad: function () {
      if (!wlaczona) return;
      wygladBezPamieci = null;
      try { global.localStorage.removeItem(KLUCZ_WYGLADU); } catch (e) { /* tryb prywatny */ }
      M.zastosuj();
    },
  };

  global.HalaMotyw = M;
  przejmijStary();
  M.zastosuj();
  // Kolor paska przeglądarki ma nadążyć, gdy telefon sam zmieni motyw (tryb „jak w telefonie”).
  try {
    var czujnik = global.matchMedia('(prefers-color-scheme: dark)');
    if (czujnik.addEventListener) czujnik.addEventListener('change', M.zastosuj);
    else if (czujnik.addListener) czujnik.addListener(M.zastosuj);
    // Personalizacja tylko na szerokości komputera: zwężenie okna wraca do wyglądu telefonu i odwrotnie.
    if (wlaczona) {
      var szerokosc = global.matchMedia('(min-width: 821px)');
      if (szerokosc.addEventListener) szerokosc.addEventListener('change', M.zastosuj);
      else if (szerokosc.addListener) szerokosc.addListener(M.zastosuj);
    }
  } catch (e) { /* stara przeglądarka — pasek zostaje w kolorze z chwili otwarcia */ }
  // Motyw zmieniony w innym programie GK na tym samym adresie (druga karta: GK Trasy, GK Flota, inna aplikacja hali).
  try {
    global.addEventListener('storage', function (e) {
      if (e.key === KLUCZ || e.key === null || (wlaczona && e.key === KLUCZ_WYGLADU)) M.zastosuj();
    });
  } catch (e) { /* bez tego motyw zmieni się przy następnym otwarciu */ }
})(window);
