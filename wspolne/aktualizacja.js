/* Nowa wersja aplikacji — jedna obsługa dla Panelu, Lidera, UR i KJ (jak w GK Trasy).

   Bez tego otwarta aplikacja nigdy nie bierze poprawki: service worker nowej wersji instaluje się
   w tle (sw.js: skipWaiting + clients.claim), przejmuje stronę i przeglądarka zgłasza
   controllerchange — ale na ekranie dalej chodzi stary kod, aż ktoś sam odświeży. Monitor w biurze
   (konto ekranu, sesja 90 dni) i telefon lidera otwarty całą zmianę nie odświeżają nigdy.

   Zasady:
   - przy PIERWSZEJ instalacji też pada controllerchange, choć nic się nie zmieniło — odświeżamy tylko,
     gdy stronę prowadził już jakiś worker (inaczej każde pierwsze wejście mignęłoby ekranem);
   - nie spod palca: przy otwartym oknie, skanerze, formularzu albo polu, w którym ktoś pisze, tylko
     mówimy „Jest nowa wersja — odświeży się, gdy skończysz…” i czekamy, aż się zwolni;
   - dokładnie raz (strażnik przeladowano) — żadnej pętli odświeżania;
   - sprawdzenie nowej wersji co godzinę i po powrocie na kartę (telefon wyjęty z kieszeni).

   Użycie (zamiast navigator.serviceWorker.register('sw.js')):
     HalaAktualizacja.pilnuj({ komunikat: (tekst, rodzaj) => …, zajety: () => czyAplikacjaMaCośOtwartego });
     HalaAktualizacja.wpiszWersje(element, 'ur');   // „wersja 1726f7030f5d”, w podpowiedzi (title) pełne
                                                     // „klient 0.5.0 · aplikacja ur-1726f7030f5d” dla serwisu  */

(function (global) {
  'use strict';

  const nav = global.navigator;
  const doc = global.document;
  const SPRAWDZ_CO_MS = 3600 * 1000;
  const CZEKAJ_CO_MS = 2000;
  const TEKST_CZEKA = 'Jest nowa wersja — odświeży się, gdy skończysz (zamkniesz okno albo wyślesz formularz)';

  /* Wspólne „zajęte” dla wszystkich aplikacji: okno modalne (<dialog> UR, KJ, Panelu), skaner
     (skaner.js), formularz zlecenia (zlecenia.js) i pole z wpisanym tekstem pod kursorem. Puste pole
     z fokusem (np. identyfikator na ekranie logowania monitora) nie blokuje — inaczej czekałoby wiecznie. */
  function zajetyWspolnie() {
    if (doc.querySelector('dialog[open], .hala-skaner, .hala-zlecenie-formularz')) return true;
    const a = doc.activeElement;
    if (!a || !/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return false;
    if (a.type === 'checkbox' || a.type === 'radio' || a.type === 'button' || a.type === 'submit') return false;
    return a.tagName === 'SELECT' || !!a.value;
  }

  /* Start po wydaniu (27.11.2026, Panel u właściciela): stary worker oddał część plików z kopii, część z sieci
     (sieć najpierw, ale z limitem 4 s) — mieszanka wersji wywróciła skrypt aplikacji i ekran został PUSTY, a po
     ręcznym odświeżeniu wszystko działało. Błąd skryptu w pierwszych 15 s od wejścia = raz prosimy workera
     o nową wersję i przeładowujemy stronę. Strażnik w sessionStorage: najwyżej jedno takie przeładowanie
     na kartę (zdejmowany po 30 s spokojnej pracy), więc stały błąd w kodzie nie zrobi pętli. */
  const KLUCZ_NAPRAWY = 'hala.aktualizacja.naprawaStartu';
  if (global.addEventListener && nav) {
    global.addEventListener('error', function naprawStart(e) {
      if (!e || !/\.js(\?|$)/.test(String(e.filename || ''))) return;
      if (!global.performance || global.performance.now() > 15000) return;
      try {
        if (global.sessionStorage.getItem(KLUCZ_NAPRAWY)) return;
        global.sessionStorage.setItem(KLUCZ_NAPRAWY, String(Date.now()));
      } catch (_) { return; }
      global.removeEventListener('error', naprawStart);
      const dalej = () => global.location.reload();
      const sw = nav.serviceWorker;
      if (sw && sw.getRegistration) {
        sw.getRegistration().then(r => r && r.update()).catch(() => {}).then(() => setTimeout(dalej, 1500));
      } else setTimeout(dalej, 500);
    });
    global.addEventListener('load', () => setTimeout(() => {
      try { global.sessionStorage.removeItem(KLUCZ_NAPRAWY); } catch (_) { /* brak pamięci karty — nic */ }
    }, 30000));
  }

  function pilnuj(opcje) {
    const o = opcje || {};
    if (!nav || !('serviceWorker' in nav)) return;
    const komunikat = typeof o.komunikat === 'function' ? o.komunikat : () => {};
    const zajety = () => {
      try { return zajetyWspolnie() || !!(o.zajety && o.zajety()); } catch (e) { return false; }
    };
    // Czy stronę prowadzi już jakiś worker. NIE stała z chwili startu: strona otwarta bez workera (pierwsze wejście,
    // Ctrl+Shift+R, wyczyszczone dane) dostaje go przy pierwszym controllerchange — od tej chwili każda następna
    // zmiana to już nowa wersja. Wcześniej flaga zostawała „false” na zawsze i taka karta (monitor w biurze, telefon
    // lidera) nie brała żadnej poprawki aż do ręcznego odświeżenia (przegląd 2026-10-06).
    let prowadzona = !!nav.serviceWorker.controller;
    let czeka = false, przeladowano = false;

    function przeladuj() {
      if (przeladowano) return;
      przeladowano = true;
      komunikat('Nowa wersja — odświeżam', 'ok');
      setTimeout(() => global.location.reload(), 600);
    }
    function sprobuj() {
      if (przeladowano) return;
      if (!zajety()) { przeladuj(); return; }
      // Czekamy nie tylko na okno: też na skaner, formularz zlecenia i wpisany tekst — mówimy więc „gdy skończysz”.
      if (!czeka) { czeka = true; komunikat(TEKST_CZEKA); }
      setTimeout(sprobuj, CZEKAJ_CO_MS);
    }

    nav.serviceWorker.addEventListener('controllerchange', () => {
      if (!prowadzona) { prowadzona = true; return; }      // pierwsza instalacja — nic się nie zmieniło
      if (czeka || przeladowano) return;
      sprobuj();
    });
    nav.serviceWorker.register(o.sw || 'sw.js').then(rejestracja => {
      const sprawdz = () => { rejestracja.update().catch(() => { /* bez sieci — spróbujemy później */ }); };
      setInterval(sprawdz, SPRAWDZ_CO_MS);
      doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'visible') sprawdz(); });
    }).catch(() => { /* http w sieci firmowej — aplikacja działa, tylko bez pracy offline */ });
  }

  /* Stempel service workera tej aplikacji — nazwa jego pamięci podręcznej (sw.js: caches.open(WERSJA)). */
  async function stempel(aplikacja) {
    try {
      if (global.caches) return (await global.caches.keys()).filter(k => k.startsWith(aplikacja + '-')).sort().pop() || '';
    } catch (e) { /* http — bez service workera nie ma stempla */ }
    return '';
  }

  /* Pełny opis wersji dla serwisu („jaką masz wersję?”): klient hala.js i stempel service workera. */
  async function opisWersji(aplikacja) {
    const klient = 'klient ' + ((global.Hala && global.Hala.WERSJA) || '?');
    const s = await stempel(aplikacja);
    return s ? `${klient} · aplikacja ${s}` : klient;
  }

  /* Stopka „Moje konto” (STYL-GK §3, §5): człowiek widzi krótkie „wersja X” — stempel bez przedrostka aplikacji
     (`panel-…`), a bez workera (http) wersję klienta. Pełny opis zostaje w podpowiedzi (title) — dla serwisu.
     Czysta funkcja — test: klient-testy.js. */
  /* 22.12.2026 (właściciel): data wydania serwera — „2026.12.22-1018” → „22.12.2026” (tak samo GK Strefa Płyt, app.js → dataWydania).
     Inny tekst → '' (stary hub bez pola `wydanie`, piaskownica, bez sieci). Czysta funkcja — test: klient-testy.js. */
  function dataWydania(w) {
    const m = /^(\d{4})\.(\d{2})\.(\d{2})-\d{4}$/.exec(String(w || ''));
    return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
  }

  /* wydanie (22.12) — wersja wydania serwera z GET /api/v1/info: jest → „wersja 22.12.2026” (w obu aplikacjach ten sam napis), a pełny kod
     (wydanie, klient, stempel) w podpowiedzi — do zgłaszania błędów. Brak → dawny napis (stempel albo wersja klienta). */
  function wersjaDlaLudzi(klient, stempelAplikacji, aplikacja, wydanie) {
    const s = String(stempelAplikacji || '');
    const k = klient || '?';
    const krotki = s && aplikacja && s.startsWith(aplikacja + '-') ? s.slice(aplikacja.length + 1) : s;
    const data = dataWydania(wydanie);
    const szczegoly = s ? `klient ${k} · aplikacja ${s}` : `klient ${k}`;
    return { tekst: 'wersja ' + (data || krotki || k), szczegoly: data ? `wydanie ${wydanie} · ${szczegoly}` : szczegoly };
  }

  /* Przegląd Panelu GK 15.12 (B5): stopka menu rysuje się przy starcie, zanim service worker zdąży założyć pamięć — wtedy stempla
     jeszcze nie ma i menu pokazywało „wersja 0.33.0” (klient), a „Więcej” otwarte chwilę później „wersja 4af2f0792953” (stempel). Bez
     stempla czekamy więc na gotowego workera (serviceWorker.ready) i wpisujemy stempel jeszcze raz — wszędzie ten sam tekst. Bez workera
     (http) ready nigdy nie przychodzi i zostaje wersja klienta, też jednakowa w obu miejscach. */
  /* hala (22.12, opcjonalnie) — instancja Hala.utworz: hala.wydanie() pyta hub o wersję wydania serwera (/api/v1/info); po odpowiedzi
     napis zmienia się na datę wydania. Bez hali, bez sieci albo bez pola — zostaje dawny napis. */
  function wpiszWersje(element, aplikacja, hala) {
    if (!element) return;
    const klient = (global.Hala && global.Hala.WERSJA) || '?';
    let ostatniStempel = '', wydanie = '';
    const wpisz = s => {
      if (s) ostatniStempel = s;
      const w = wersjaDlaLudzi(klient, ostatniStempel, aplikacja, wydanie);
      element.textContent = w.tekst; element.title = w.szczegoly;
    };
    wpisz('');
    stempel(aplikacja).then(s => {
      if (s) { wpisz(s); return; }
      const sw = nav && nav.serviceWorker;
      if (sw && sw.ready) sw.ready.then(() => stempel(aplikacja)).then(s2 => { if (s2) wpisz(s2); }, () => {});
    }, () => {});
    if (hala && typeof hala.wydanie === 'function') {
      Promise.resolve(hala.wydanie()).then(w => { if (w && dataWydania(w)) { wydanie = w; wpisz(''); } }, () => {});
    }
  }

  global.HalaAktualizacja = { pilnuj, opisWersji, wpiszWersje, wersjaDlaLudzi, dataWydania, zajetyWspolnie };
})(window);
