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

   PERSONALIZACJA (decyzje właściciela 2026-12-10; od 2026-12-11 na KAŻDYM urządzeniu i we wszystkich czterech aplikacjach hali —
   „Personalizacja na telefonie = wszystko jak na komputerze”): <script src="../wspolne/motyw.js" data-personalizacja="<app>"> (panel, lider,
   ur, kj), poprzedzony <script src="../wspolne/gk-motywy.js"> (jedno źródło motywów z Panelem SP), włącza
   „Motywy firmowe” (GK Factory — domyślny, Strefa Płyt, Firma Grześkowiak SP i GK), tryb (Jak w systemie — domyślny, Jasny, Ciemny)
   i wielkość tekstu. Motyw zmienia tylko barwy (gk-motywy.css); logo w aplikacji zostaje GK Factory. Wybór należy do KONTA (hub:
   /api/v1/konto/wyglad — zapisuje i pobiera konto.js); tu jest tylko ostatnie ustawienie na tym urządzeniu, pod NOWYM kluczem
   `hala.<app>.wyglad` ({motyw, tryb, tekst, kto, doWyslania}) — z niego pierwszy obraz po otwarciu (także bez sieci). Wybór z konta NIE
   pisze do wspólnego `gk.motyw` (recenzja 11.12, R2: na wspólnym telefonie tryb osoby A przechodził na osobę B i na GK Trasy/GK Flotę) —
   `gk.motyw` to tryb URZĄDZENIA: zmienia go tylko okno bez konta (konto ekranu, strona bez personalizacji). Wygląd urządzenia (GK Factory,
   tryb z `gk.motyw`, zwykły tekst) obowiązuje bez zapisu wyglądu, po wylogowaniu, na koncie ekranu i u innej osoby niż ta z zapisu —
   konto.js woła wtedy bezKonta() (zapis osoby zostaje w pamięci do jej powrotu), a zKontem() przy jej zalogowaniu. Który z nich był
   ostatni, pamięta znacznik `hala.<app>.wygladUrzadzenia` — z niego pierwszy obraz po odświeżeniu (ekran logowania bez wyglądu ostatniej osoby).
   Klucz Panelu `hala.panel.wyglad` bez zmian; GK Produkcja, UR i KJ
   dostały własne (nowe) `hala.lider.wyglad`, `hala.ur.wyglad`, `hala.kj.wyglad` — zapis na koncie jest jeden, więc po zalogowaniu
   wszystkie pokazują ten sam wybór.
   Atrybuty na <html>: data-motyw (jasny/ciemny; brak = jak w systemie), data-gk-motyw (motyw inny niż GK Factory), data-tekst.

   Każdy dostęp do localStorage w try/catch: w Safari w trybie prywatnym sam dostęp rzuca wyjątkiem.

   API: HalaMotyw.odczytaj() → 'auto' | 'jasny' | 'ciemny'; HalaMotyw.ustaw(w) → true, gdy zapamiętane
   (false = tryb prywatny: działa do zamknięcia karty — aplikacja mówi to człowiekowi);
   HalaMotyw.zastosuj(); HalaMotyw.ciemny() → czy teraz widać ciemny.
   Personalizacja: HalaMotyw.personalizacja() → czy ta strona ją ma (aplikacja z atrybutem i gk-motywy.js);
   wyglad() → {motyw, tryb, tekst}; ustawWyglad(w, {kto, doWyslania}) → true, gdy zapamiętane; pamiecWygladu() → zapis albo null;
   wyczyscWyglad(); bezKonta() / zKontem() — wygląd urządzenia / zapisany wygląd osoby; MOTYWY, TRYBY, TEKSTY — dozwolone kody
   (z gk-motywy.js; te same w hubie: WYGLAD_MOTYWY…).              */

(function (global) {
  'use strict';

  var KLUCZ = 'gk.motyw';
  // Kolejność = pierwszeństwo przy migracji: wspólny klucz hali (D30), potem jeszcze starsze UR i KJ.
  var STARE_KLUCZE = ['hala.motyw', 'hala.ur.motyw', 'hala.kj.motyw'];
  // Kolor paska przeglądarki = --marka-tlo w danym motywie (hala.css). Tu na sztywno, bo arkusza jeszcze nie ma.
  var PASEK = { jasny: '#4E4E4E', ciemny: '#191817' };
  // Motywy z gk-motywy.js (ładują go strony aplikacji hali); bez niego — sam tryb (instrukcja.html, stara kopia strony z pamięci telefonu).
  var GM = global.GKMotywy || null;
  var MOTYWY = GM ? GM.KODY_MOTYWOW : ['gk'];
  var TRYBY = GM ? GM.KODY_TRYBOW : ['system', 'jasny', 'ciemny'];
  var TEKSTY = GM ? GM.KODY_TEKSTOW : ['zwykly'];
  var DOMYSLNY = GM ? GM.DOMYSLNY : 'gk';
  var wybranyBezPamieci = null;   // tryb prywatny: wybór żyje do zamknięcia karty
  var wygladBezPamieci = null;

  // Personalizację włącza atrybut skryptu (data-personalizacja="<app>") — czytany raz, przy ładowaniu.
  var skrypt = global.document && global.document.currentScript;
  var aplikacja = skrypt && skrypt.getAttribute ? skrypt.getAttribute('data-personalizacja') : null;
  var APLIKACJE = ['panel', 'lider', 'ur', 'kj'];
  var wlaczona = APLIKACJE.indexOf(aplikacja) >= 0 && !!GM;
  // Klucz aplikacji hali (hala.<app>.…, KONTRAKT §9); Panel jak dotąd hala.panel.wyglad.
  var KLUCZ_WYGLADU = 'hala.' + (wlaczona ? aplikacja : 'panel') + '.wyglad';
  // Znacznik „strona skończyła w wyglądzie urządzenia” (nikt nie zalogowany, konto ekranu, inna osoba niż ta z zapisu) — nowy klucz,
  // '1' albo brak. Sesja leży w IndexedDB, której ten skrypt w <head> nie przeczyta od razu; bez znacznika ekran logowania po
  // odświeżeniu miał przez pierwszą klatkę wygląd ostatniej osoby (11.12). Zalogowana osoba znacznika nie ma — jej pierwszy obraz też bez mignięcia.
  var KLUCZ_BEZ_KONTA = 'hala.' + (wlaczona ? aplikacja : 'panel') + '.wygladUrzadzenia';

  function czytaj(k) { try { return global.localStorage.getItem(k); } catch (e) { return null; } }

  // Czy pokazywać zapisany wygląd osoby (hala.<app>.wyglad): tak, chyba że strona skończyła w wyglądzie urządzenia. Dalej decyduje
  // konto.js (synchronizujWyglad) po starcie — bezKonta() / zKontem().
  var zKonta = !(wlaczona && czytaj(KLUCZ_BEZ_KONTA) === '1');
  function zapamietajZKonta(tak) {
    if (!wlaczona) return;
    try { if (tak) global.localStorage.removeItem(KLUCZ_BEZ_KONTA); else global.localStorage.setItem(KLUCZ_BEZ_KONTA, '1'); }
    catch (e) { /* tryb prywatny — mignięcie zostaje, nic więcej */ }
  }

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

  function jest(lista, w) { return lista.indexOf(w) >= 0; }

  // Tryb z gk.motyw (wspólny wybór programów GK): 'jasny' | 'ciemny' | 'system'.
  function trybUrzadzenia() { var w = M.odczytaj(); return w === 'auto' ? 'system' : w; }

  // Zapis wyglądu z pamięci tego urządzenia; złe albo obce wartości = brak (wygląd domyślny), nigdy wyjątek.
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
    // Czy ta strona ma personalizację (aplikacja hali z atrybutem i gk-motywy.js) — na telefonie i na komputerze tak samo.
    personalizacja: function () { return wlaczona; },
    pamiecWygladu: pamiec,
    wyglad: function () {
      var p = M.personalizacja() && zKonta ? pamiec() : null;
      // Nic nie wybrane (albo nie ta osoba) → GK Factory w trybie z gk.motyw (wygląd urządzenia; zwykle Jak w systemie).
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
      // Gdy widać wygląd osoby, przełącznik zmienia jej tryb (inaczej zapis wyglądu by go przykrył) — bez gk.motyw; bez niego: tryb urządzenia.
      var p = M.personalizacja() && zKonta ? pamiec() : null;
      var zapamietane = p ? M.ustawWyglad({ tryb: tryb }, { kto: p.kto, doWyslania: true }) : zapiszTryb(tryb);
      M.zastosuj();
      return zapamietane;
    },
    // Zapis wyglądu osoby (tylko aplikacja z personalizacją): łączy z bieżącym, zapamiętuje na urządzeniu i od razu rysuje. Nie pisze gk.motyw.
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
      // zKonta zostaje, jak jest: odpowiedź huba spóźniona po wylogowaniu (wyslijWyglad) nie może przywrócić wyglądu osoby.
      M.zastosuj();
      return zapamietane;
    },
    // Inna osoba bez zapisanego wyglądu na koncie: urządzenie wraca do wyglądu domyślnego (nie pokazuje cudzego).
    wyczyscWyglad: function () {
      if (!wlaczona) return;
      wygladBezPamieci = null;
      zKonta = true;   // nic zapisanego — i tak wygląd urządzenia; następny wybór tej osoby od razu widać
      zapamietajZKonta(true);
      try { global.localStorage.removeItem(KLUCZ_WYGLADU); } catch (e) { /* tryb prywatny */ }
      M.zastosuj();
    },
    // Wylogowanie, konto ekranu, inna osoba: wygląd urządzenia; zapis zostaje (wróci zKontem() przy logowaniu tej samej osoby).
    bezKonta: function () { if (zKonta) { zKonta = false; zapamietajZKonta(false); M.zastosuj(); } },
    zKontem: function () { if (!zKonta) { zKonta = true; zapamietajZKonta(true); M.zastosuj(); } },
  };

  /* „Większy” tekst to zoom na body (gk-motywy.css), a wysokości okien liczone od ekranu (dvh/vh) hala.css dzieli przez --gk-zoom —
     w Chromium i Firefoksie (zoom wg standardu) jednostki ekranu w powiększonym body rosną razem z zoomem. Safari (dawny zoom) ich nie
     skaluje: tam podział dawał okna o ~11 % niższe, niż mieści ekran. Pomiar raz po wczytaniu strony: w elemencie z zoom: 2 porównujemy
     100vw ze 100px (stosunek nie zależy od tego, w jakich jednostkach przeglądarka podaje wymiary); gdy vw nie rośnie razem z px albo
     przeglądarka nie zna zoomu — --gk-zoom = 1 w stylu <html> (nadpisuje gk-motywy.css). Bez zmian w Chromium (tam wynik to „skaluje”).
     zoomSkalujeEkran({ vw, px, okno }) — czysty rachunek (testy): vw, px — zmierzone szerokości, okno — innerWidth. */
  M.zoomSkalujeEkran = function (p) {
    if (!p || !(p.px > 0) || !(p.okno > 0)) return true;
    return (p.vw / p.px) * 100 / p.okno > 0.75;   // skaluje: ≈ 1; nie skaluje: ≈ 1 / (2 × zoom body) ≤ 0,5
  };
  function zmierzZoom() {
    var d = global.document, b = d && d.body;
    if (!b || !d.createElement) return;
    var zna = !(global.CSS && global.CSS.supports) || global.CSS.supports('zoom', '2');
    var skaluje = false;
    if (zna) {
      var s = d.createElement('div');
      s.setAttribute('aria-hidden', 'true');
      s.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;zoom:2;width:0;height:0;overflow:hidden';
      s.innerHTML = '<div style="width:100vw;height:1px"></div><div style="width:100px;height:1px"></div>';
      b.appendChild(s);
      var vw = s.firstChild.getBoundingClientRect().width, px = s.lastChild.getBoundingClientRect().width;
      b.removeChild(s);
      skaluje = M.zoomSkalujeEkran({ vw: vw, px: px, okno: global.innerWidth });
    }
    if (!skaluje) d.documentElement.style.setProperty('--gk-zoom', '1');
  }

  global.HalaMotyw = M;
  przejmijStary();
  M.zastosuj();
  if (wlaczona && global.document) {
    if (global.document.readyState === 'loading') global.document.addEventListener('DOMContentLoaded', zmierzZoom);
    else zmierzZoom();
  }
  // Kolor paska przeglądarki ma nadążyć, gdy telefon sam zmieni motyw (tryb „jak w telefonie”).
  try {
    var czujnik = global.matchMedia('(prefers-color-scheme: dark)');
    if (czujnik.addEventListener) czujnik.addEventListener('change', M.zastosuj);
    else if (czujnik.addListener) czujnik.addListener(M.zastosuj);
  } catch (e) { /* stara przeglądarka — pasek zostaje w kolorze z chwili otwarcia */ }
  // Motyw zmieniony w innym programie GK na tym samym adresie (druga karta: GK Trasy, GK Flota, inna aplikacja hali).
  try {
    global.addEventListener('storage', function (e) {
      if (e.key === KLUCZ || e.key === null || (wlaczona && e.key === KLUCZ_WYGLADU)) M.zastosuj();
    });
  } catch (e) { /* bez tego motyw zmieni się przy następnym otwarciu */ }
})(window);
