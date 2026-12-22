/* Panel Zarządczy GK — wspólne okna konta: „Zmień hasło”, „Ustaw hasło” po pierwszym logowaniu i pole hasła na ekranie
   logowania (D32: jedno konto we wszystkich aplikacjach GK; D43: hasło raz na 16 godzin na urządzeniu). Od 2026-11-26
   (właściciel: „całkowicie usunąć PIN z logowania — nikt z PIN-ów nie korzysta, hasła są bezpieczniejsze”, kontrakt 1.45.0)
   PIN-ów nie ma: bez okna „Zmień PIN”, bez pól PIN-u i bez przełącznika „Zaloguj PIN-em”.

   Jedno źródło dla Panelu, Lidera, UR i KJ: od 2026-12-11 w nagłówku „Personalizacja” (ikona palety; niżej przyciskPersonalizacji),
   a konto (Zmień hasło, Wyloguj, zapisy czekające) w Ustawienia → „Moje konto” (sekcjaKonta, ekranUstawien); do tego okno dzwonka
   „Powiadomienia”, żółty pasek „Czeka na wysłanie” oraz Instrukcja, Wyloguj i wersja na dole menu — ten sam wygląd i te same
   słowa, jak Wygląd (motyw.js). Aplikacja woła:
       HalaKonto.zaloguj(hala, { identyfikator, pin }, { komunikat })   // jak hala.zaloguj („pin” = hasło); hasło startowe → okno „Ustaw hasło”
       HalaKonto.poleLogowania({ hala, ident, sekret, etykieta })   // zawsze „Hasło”
       HalaKonto.zmienHaslo(hala, { komunikat })   // true = zmienione, false = anulowano
   albo dorysowuje przycisk:  HalaKonto.przycisk(el, hala, { komunikat })   // „Zmień hasło”

   Reguły (te same co w hubie — hala.py → blad_hasla): hasło min. 8 znaków (najwyżej 128), byle nie hasło startowe
   haslo123 — oczywiste wolno (D46). Hub i tak sprawdza wszystko jeszcze raz; tu tylko podpowiadamy od razu.
   Okna to <dialog> w warstwie górnej — działają nad każdym ekranem aplikacji (także nad oknem menu Lidera).
   Wygląd: hala.css → .hala-okno. Bez sieci zmiany nie ma (hub musi sprawdzić obecny sekret) — mówimy to wprost. */

(function (global) {
  'use strict';

  const HASLO_STARTOWE = 'haslo123';

  const ekran = pracownik => !!pracownik && (pracownik.role || []).length === 1 && pracownik.role[0] === 'ekran';

  /* Błędy nowego hasła po polsku (pusta lista = można wysłać). Czysta funkcja — testy: reduktor-testy.js.
     { stare (gdy wymagane), nowe, powtorz, nazwa (imię i nazwisko osoby), wymagajStarego } */
  function bledyHasla({ stare, nowe, powtorz, nazwa, wymagajStarego }) {
    const b = [];
    stare = String(stare || '').trim(); nowe = String(nowe || '').trim(); powtorz = String(powtorz || '').trim();
    if (wymagajStarego && !stare) b.push('Wpisz obecne hasło.');
    // D46: oczywiste hasło, jeden powtórzony znak, imię i nazwisko wolno — tylko długość i nie hasło startowe.
    if (nowe.length < 8) b.push('Nowe hasło: min. 8 znaków (litery, cyfry, znaki).');
    else if (nowe.length > 128) b.push('Hasło może mieć najwyżej 128 znaków.');
    else if (nowe.toLowerCase() === HASLO_STARTOWE) b.push(`„${HASLO_STARTOWE}” to hasło startowe — wpisz nowe.`);
    if (nowe && stare && nowe === stare) b.push('Nowe hasło musi być inne niż obecne.');
    if (nowe && powtorz !== nowe) b.push('Powtórzone hasło nie zgadza się z nowym.');
    return b;
  }

  const esc = s => String(s === null || s === undefined ? '' : s)
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Ikona liniowa z gk-ikony.js zamiast emoji (STYL-GK §8); bez załadowanego pliku nic — napis obok mówi to samo.
  const ikonaKonta = (nazwa, rozmiar) => (global.GKIkony && global.GKIkony.html(nazwa, rozmiar || 16)
    ? `<span class="ik">${global.GKIkony.html(nazwa, rozmiar || 16)}</span>` : '');

  function okno(id) {
    let o = document.getElementById(id);
    if (o) return o;
    o = document.createElement('dialog');
    o.id = id;
    o.className = 'hala-okno';
    o.setAttribute('aria-labelledby', id + '-tytul');
    document.body.appendChild(o);
    return o;
  }

  /* Brak połączenia z hubem: fetch bez odpowiedzi albo odpowiedź, która nie przyszła od huba (e.odHuba === false —
     Cloudflare 530 przy zgaszonym tunelu, 502 bramy). Wcześniej człowiek widział wtedy samo „HTTP 530”. */
  const bezSieci = e => !e || e instanceof TypeError || !e.kod || e.odHuba === false;

  /* Wspólny przebieg okna: formularz → sprawdzenie → zapytanie do huba → komunikat. wyslij(f) zwraca obietnicę;
     bledy(f) — lista błędów formularza. Obietnica okna: true = zrobione, false = anulowano. */
  function prowadzOkno(d, { bledy, wyslij, poBledzie, komunikatOk, komunikat, bezSieciTekst }) {
    const f = d.querySelector('form');
    const blad = d.querySelector('.hala-okno-blad');
    const pokaz = t => { blad.textContent = t; blad.hidden = !t; };
    return new Promise(gotowe => {
      let zrobione = false;
      d.querySelector('[data-anuluj]').addEventListener('click', () => d.close());
      d.addEventListener('close', () => { f.reset(); gotowe(zrobione); }, { once: true });
      f.addEventListener('submit', async ev => {
        ev.preventDefault();
        const b = bledy(f);
        if (b.length) { pokaz(b.join(' ')); return; }
        const przycisk = f.querySelector('button[type=submit]');
        przycisk.disabled = true;
        try {
          await wyslij(f);
          zrobione = true;
          d.close();
          if (komunikat && komunikatOk) komunikat(komunikatOk, 'ok');
        } catch (e) {
          pokaz(bezSieci(e) ? bezSieciTekst : e.message);
          if (poBledzie) poBledzie(e, f);
        } finally {
          przycisk.disabled = false;
        }
      });
      d.showModal();
      const pierwsze = f.querySelector('input');
      if (pierwsze) pierwsze.focus();
    });
  }

  /* Moje konto → „Zmień hasło” (D43 §4): obecne hasło + nowe ×2. To urządzenie dostaje nowy znacznik (hala.zmienHaslo). */
  function zmienHaslo(hala, opcje) {
    const o = Object.assign({ komunikat: null }, opcje || {});
    const p = hala.pracownik || {};
    const d = okno('hala-okno-hasla');
    d.innerHTML = `
      <form method="dialog" autocomplete="off">
        <h2 id="hala-okno-hasla-tytul">Zmień hasło</h2>
        <p class="hala-okno-opis">${esc(p.nazwa || '')} · To hasło działa we wszystkich aplikacjach GK. Wpisujesz je raz na 16 godzin
          na urządzeniu. Min. 8 znaków. Inne urządzenia poproszą o nowe hasło.</p>
        <label>Obecne hasło<input name="stare" type="password" autocomplete="current-password" maxlength="128"></label>
        <label>Nowe hasło (min. 8 znaków)<input name="nowe" type="password" autocomplete="new-password" maxlength="128"></label>
        <label>Powtórz nowe hasło<input name="powtorz" type="password" autocomplete="new-password" maxlength="128"></label>
        <p class="hala-okno-blad" role="alert" hidden></p>
        <div class="hala-okno-przyciski"><button type="button" data-anuluj>Anuluj</button><button class="glowny" type="submit">Zmień hasło</button></div>
      </form>`;
    return prowadzOkno(d, {
      bledy: f => bledyHasla({ stare: f.stare.value, nowe: f.nowe.value, powtorz: f.powtorz.value, nazwa: p.nazwa, wymagajStarego: true }),
      wyslij: f => hala.zmienHaslo(f.stare.value.trim(), f.nowe.value.trim()),
      poBledzie: (e, f) => { if (e && e.kod === 403) { f.stare.value = ''; f.stare.focus(); } },
      komunikatOk: 'Hasło zmienione — działa we wszystkich aplikacjach GK.', komunikat: o.komunikat,
      bezSieciTekst: 'Zmiana hasła wymaga połączenia z serwerem. Sprawdź sieć i spróbuj jeszcze raz.',
    });
  }

  /* Treść okna „Ustaw hasło” (D43 §3a) — czysta funkcja, testy: reduktor-testy.js. Od 2026-11-26 zawsze samo nowe hasło ×2
     (dawne ['pin'] w doUstawienia nie zdarza się już — hub go nie wysyła; okno i tak pyta tylko o hasło). */
  function trescUstawienia({ nazwa }) {
    return `<form method="dialog" autocomplete="off">
        <h2 id="hala-okno-ustaw-tytul">Ustaw nowe hasło</h2>
        <p class="hala-okno-opis">${esc(nazwa || '')} · Hasło startowe działa tylko przy pierwszym logowaniu. Nowe hasło
          wpiszesz raz na 16 godzin na tym urządzeniu — działa we wszystkich aplikacjach GK.</p>
        <label>Nowe hasło (min. 8 znaków)<input name="haslo" type="password" autocomplete="new-password" maxlength="128"></label>
        <label>Powtórz nowe hasło<input name="haslo2" type="password" autocomplete="new-password" maxlength="128"></label>
        <p class="hala-okno-blad" role="alert" hidden></p>
        <div class="hala-okno-przyciski"><button type="button" data-anuluj>Anuluj</button><button class="glowny" type="submit">Zapisz i wejdź</button></div>
      </form>`;
  }

  /* Okno „Ustaw hasło” po logowaniu hasłem startowym. Obietnica: pracownik (zalogowany),
     false — anulowano. Błąd „brak dostępu” (konto bez roli tej aplikacji) — odrzucenie z tekstem huba. */
  function ustawKonto(hala, opcje) {
    const o = Object.assign({ komunikat: null }, opcje || {});
    const schowek = o._schowek && typeof o._schowek === 'object' ? o._schowek : null;   // W5: tylko zaloguj → powłoka (zmienna, nie pamięć)
    const u = hala.ustawienieKonta ? hala.ustawienieKonta() : null;
    if (!u) return Promise.resolve(false);
    const d = okno('hala-okno-ustaw');
    d.innerHTML = trescUstawienia({ nazwa: u.pracownik && u.pracownik.nazwa, doUstawienia: u.doUstawienia });
    let wynik = false, bladDostepu = null;
    const nazwa = u.pracownik && u.pracownik.nazwa;
    return prowadzOkno(d, {
      bledy: f => bledyHasla({ nowe: f.haslo.value, powtorz: f.haslo2.value, nazwa }),
      wyslij: async f => {
        try {
          wynik = await hala.ustawKonto({ haslo: f.haslo.value.trim() });
          if (schowek) schowek.haslo = f.haslo.value.trim();
        } catch (e) {
          if (e && e.ustawione) {                                 // hasło zapisane — tylko ta aplikacja nie dla tej osoby
            // Akt. 3: hub wskazał wejście, które osobę wpuszcza — zaloguj przeniesie logowanie tam nowym hasłem (tylko zmienna).
            if (schowek && e.powod === 'inne_wejscie') schowek.haslo = f.haslo.value.trim();
            bladDostepu = e; return;
          }
          throw e;
        }
      },
      komunikatOk: null, komunikat: o.komunikat,
      bezSieciTekst: 'Ustawienie hasła wymaga połączenia z serwerem. Sprawdź sieć i spróbuj jeszcze raz.',
    }).then(zrobione => {
      if (!zrobione && hala.anulujUstawienie) hala.anulujUstawienie();
      if (bladDostepu) throw bladDostepu;
      if (zrobione && o.komunikat) o.komunikat('Hasło ustawione — działa we wszystkich aplikacjach GK.', 'ok');
      return zrobione ? wynik : false;
    });
  }

  /* Logowanie z oknem pierwszego logowania (D43): jak hala.zaloguj, ale hasło startowe otwiera okno „Ustaw hasło”;
     po zapisie osoba jest zalogowana. Anulowane okno → błąd „Ustaw nowe hasło, żeby wejść.”
     W5 (jedna aplikacja „GK Produkcja”): w ramce powłoki po udanym logowaniu powłoka dostaje dane do zalogowania tej osoby
     w pozostałych jej modułach — GKPowloka.poZalogowaniu({ identyfikator, haslo, pracownik, aplikacja }); po pierwszym logowaniu
     haslo = nowe hasło z okna „Ustaw nowe hasło”. Hasło idzie tylko jako argument (nigdy do localStorage, sessionStorage ani
     logów). opcje.bezPowloki === true — logowanie zlecone przez samą powłokę (rozesłanie): bez ponownego zgłoszenia. */
  async function zaloguj(hala, dane, opcje) {
    const schowek = { haslo: null };
    let p;
    try {
      p = await hala.zaloguj(dane);
    } catch (e) {
      if (e && e.kod === 403 && e.powod === 'inne_wejscie') return przejdzDoWejscia(hala, dane, e);
      if (!e || e.kod !== 'do_ustawienia') throw e;
      try {
        p = await ustawKonto(hala, Object.assign({}, opcje || {}, { _schowek: schowek }));
      } catch (x) {
        // Akt. 3 (18.12): pierwsze logowanie Prezesa / konta Zakładu przez /lider/ — hasło już ustawione, a hub wskazał wejście,
        // które osobę wpuszcza: to samo przejście co przy 403 „inne_wejscie”, z NOWYM hasłem (zmienna, nie pamięć — W5).
        const haslo = schowek.haslo;
        schowek.haslo = null;
        if (x && x.ustawione && x.powod === 'inne_wejscie' && haslo) {
          return przejdzDoWejscia(hala, { identyfikator: (dane && dane.identyfikator) || '', pin: haslo }, x);
        }
        throw x;
      }
      if (!p) { const b = new Error('Ustaw nowe hasło, żeby wejść.'); b.kod = 400; throw b; }
    }
    zglosPowloce(hala, dane, schowek.haslo, opcje);
    return p;
  }
  /* Audyt 0529: Prezes i konto ekranu logują się do GK Produkcja tylko przez wejście Zakładu (/panel/), a /lider/ to ikona
     GK Produkcja na stronie głównej i w kodach QR. Hub odmawia (403, kod „inne_wejscie”, pole „wejscie”) — zamiast „brak dostępu”:
     w powłoce to samo logowanie przechodzi do modułu tego wejścia (hasło tylko w zmiennej powłoki, jak przy rozesłaniu);
     bez powłoki przechodzimy na adres wejścia, a ono pokaże zdanie „Zaloguj się — to konto pracuje w module …”
     (sessionStorage hala.<wejście>.wejscie-komunikat, tylko tekst, bez hasła). Zawsze kończy się błędem z tym zdaniem —
     ekran logowania tego wejścia pokazuje je do chwili przejścia. */
  const MODULY_WEJSC = { lider: 'Produkcja', ur: 'Utrzymanie Ruchu', kj: 'Kontrola Jakości', panel: 'Zakład' };
  function zdanieWejscia(wejscie) { return 'Zaloguj się — to konto pracuje w module ' + MODULY_WEJSC[wejscie] + '.'; }
  async function przejdzDoWejscia(hala, dane, e) {
    const w = Object.prototype.hasOwnProperty.call(MODULY_WEJSC, e.wejscie) && e.wejscie !== hala.aplikacja ? e.wejscie : null;
    if (!w) throw e;
    const blad = tekst => { const b = new Error(tekst); b.kod = 403; b.powod = 'inne_wejscie'; b.wejscie = w; return b; };
    const P = (global.Hala && typeof global.Hala.wPowloce === 'function' && global.Hala.wPowloce()) ? global.parent.GKPowloka : null;
    if (P && typeof P.przeniesLogowanie === 'function') {
      let ok = false;
      try { ok = await P.przeniesLogowanie({ identyfikator: (dane && dane.identyfikator) || '', haslo: (dane && dane.pin) || '', wejscie: w }); }
      catch (x) { ok = false; }
      if (ok) throw blad('To konto pracuje w module ' + MODULY_WEJSC[w] + ' — otwieram go.');
    } else {
      const adres = await zalogujWRamce(w, dane);
      if (adres) {
        try { global.top.location.assign(adres); } catch (x) { /* zostaje zdanie niżej */ }
        throw blad('To konto pracuje w module ' + MODULY_WEJSC[w] + ' — otwieram go.');
      }
    }
    try { global.sessionStorage.setItem('hala.' + w + '.wejscie-komunikat', zdanieWejscia(w)); } catch (x) { /* bez pamięci — samo przejście */ }
    try { global.top.location.assign(new URL('../' + w + '/', global.location.href).href); } catch (x) { /* zostaje zdanie niżej */ }
    throw blad(zdanieWejscia(w));
  }
  /* Akt. 3 (18.12): wejście otwarte samo, bez powłoki (/lider/?sam=1 — jedna aplikacja na wspólnym telefonie, albo powłoka wyłączona).
     Hasła nie da się przenieść na inny adres bez zapisu w pamięci przeglądarki (W5), więc nie przenosimy hasła, tylko logowanie:
     moduł `w` wczytuje się w ukrytej ramce tej strony (to samo źródło, ta sama baza hala-<w> co jego strona), loguje tę osobę
     wpisanym hasłem (tylko argument) i zapisuje SWOJĄ sesję jak przy zwykłym logowaniu na jego stronie. Dopiero potem przechodzimy
     na adres modułu (z ?sam=1, gdy było) — jego strona odtwarza sesję z własnej pamięci, bez drugiego logowania. Role sprawdza hub
     przy logowaniu w module, jak zawsze. Zwraca adres do przejścia albo null (nie wyszło — zostaje zdanie i drugie logowanie). */
  const LIMIT_RAMKI_MS = 15000;
  async function zalogujWRamce(w, dane) {
    const ident = String((dane && dane.identyfikator) || '').trim(), haslo = String((dane && dane.pin) || '');
    let ramka = null;
    try {
      if (!ident || !haslo || global.top !== global.self || !global.document || !global.document.body) return null;
      const sam = new URLSearchParams(global.location.search || '').get('sam') === '1';
      ramka = global.document.createElement('iframe');
      ramka.hidden = true;
      ramka.setAttribute('aria-hidden', 'true');
      ramka.tabIndex = -1;
      ramka.src = new URL('../' + w + '/index.html', global.location.href).href;
      global.document.body.appendChild(ramka);
      const h = await new Promise(ok => {
        const koniec = Date.now() + LIMIT_RAMKI_MS;
        const sprawdz = () => {
          let x = null;
          try { x = ramka.contentWindow && ramka.contentWindow.Hala && ramka.contentWindow.Hala.ostatnia; } catch (e) { x = null; }
          if (x && x.wystartowal) return ok(x);
          if (Date.now() > koniec) return ok(null);
          setTimeout(sprawdz, 100);
        };
        sprawdz();
      });
      if (!h || typeof h.zaloguj !== 'function') { ramka.remove(); return null; }
      if (h.zalogowany()) await h.wyloguj();   // moduł zalogowany na kogoś innego (wspólny telefon) — jak w powłoce; kolejka zostaje
      await h.zaloguj({ identyfikator: ident, pin: haslo });
      if (!h.zalogowany()) { ramka.remove(); return null; }
      return new URL('../' + w + '/' + (sam ? '?sam=1' : ''), global.location.href).href;
    } catch (e) {
      try { if (ramka) ramka.remove(); } catch (x) { /* ramka już zamknięta */ }
      return null;
    }
  }
  /* Zdanie z przejścia (wyżej) dla ekranu logowania wejścia `app` — jednorazowe (odczyt je usuwa). */
  function komunikatWejscia(app) {
    try {
      // Klucz wpisany wprost (t_dostep: każdy klucz sessionStorage zaczyna się od „hala.”).
      const t = global.sessionStorage.getItem('hala.' + app + '.wejscie-komunikat');
      if (t) global.sessionStorage.removeItem('hala.' + app + '.wejscie-komunikat');
      return t || '';
    } catch (x) { return ''; }
  }
  function zglosPowloce(hala, dane, noweHaslo, opcje) {
    if ((opcje && opcje.bezPowloki === true) || !global.Hala || typeof global.Hala.wPowloce !== 'function' || !global.Hala.wPowloce()) return;
    try {
      global.parent.GKPowloka.poZalogowaniu({ identyfikator: (dane && dane.identyfikator) || '', haslo: noweHaslo || (dane && dane.pin) || '',
                                              pracownik: hala.pracownik, aplikacja: hala.aplikacja });
    } catch (e) { /* powłoka bez rozesłania — pozostałe moduły pokażą swoje logowanie */ }
  }

  /* Pole sekretu na ekranie logowania (D43, STYL-GK §2). Od 2026-11-26 zawsze „Hasło” z pełną klawiaturą (do 128 znaków) —
     PIN-ów nie ma (bez przełącznika „Zaloguj PIN-em”). Zwraca { tryb(), odswiez(), haslo() } jak dotąd — ekrany aplikacji wołają
     odswiez() po wyczyszczeniu formularza, a haslo() po błędzie „wymagane_haslo” (dziś to samo). */
  const ETYKIETY = { haslo: 'Hasło' };
  function poleLogowania({ hala, ident, sekret, etykieta }) {
    function rysuj() {
      if (etykieta) etykieta.textContent = ETYKIETY.haslo;
      sekret.inputMode = 'text';
      sekret.maxLength = 128;
      sekret.autocomplete = 'current-password';
      sekret.dataset.tryb = 'haslo';
      return 'haslo';
    }
    /* D78: tryb bez sieci właśnie się skończył (sieć wróciła po przeładowaniu strony) — ekran logowania wpisuje tę samą
       osobę: zostaje wpisać hasło, a jej zapisy z kolejki wyjdą JEJ sesją. */
    const wpiszPodpowiedz = () => {
      const p = hala.podpowiedzLoginu ? hala.podpowiedzLoginu() : '';
      if (p && !ident.value) { ident.value = p; rysuj(); }
    };
    if (hala.na) hala.na('sesja', s => { if (s && !s.zalogowany && s.powod) setTimeout(wpiszPodpowiedz, 0); });
    /* D113: hub zakończył sesję z końcem zmiany Magazynu — ten sam tekst co przy odmowie logowania, na ekranie logowania (po przerysowaniu
       ekranu przez aplikację, stąd setTimeout). Zapisy z kolejki zostają w telefonie. */
    if (hala.na) hala.na('sesja', s => {
      if (!s || s.zalogowany || !s.komunikat) return;
      setTimeout(() => {
        const pole = global.document && global.document.getElementById('blad-logowania');
        if (!pole || (hala.zalogowany && hala.zalogowany())) return;
        pole.classList.remove('hala-wskazowka-wejscia');
        pole.textContent = s.komunikat; pole.hidden = false;
      }, 0);
    });
    pilnujWejscia(hala);
    rysuj();
    // Przejście z innego wejścia GK Produkcja (przejdzDoWejscia): zdanie nad formularzem tego wejścia, jednorazowo.
    const zWejscia = komunikatWejscia(hala && hala.aplikacja);
    const pole = zWejscia && global.document && global.document.getElementById('blad-logowania');
    // Audyt końcowy 18.12: to informacja (gdzie się zalogować), nie błąd — kolor informacji (.hala-wskazowka-wejscia, hala.css) do pierwszego
    // wpisania hasła; prawdziwy błąd logowania pisze w to samo pole już na czerwono. Zdanie widać tylko wtedy, gdy przeniesienie logowania
    // się nie udało (zalogujWRamce: bez sieci, moduł nie wystartował) — hasła nie przenosimy na inny adres przez pamięć przeglądarki (W5).
    if (pole) {
      pole.textContent = zWejscia; pole.hidden = false;
      pole.classList.add('hala-wskazowka-wejscia');
      const zwykly = () => pole.classList.remove('hala-wskazowka-wejscia');
      if (sekret && sekret.addEventListener) sekret.addEventListener('input', zwykly, { once: true });
    }
    return { tryb: () => sekret.dataset.tryb, odswiez: rysuj, haslo: rysuj };
  }

  /* E2 (kontrakt 1.50.0, właściciel 2026-12-17): każda z czterech ikon GK Produkcja (/lider/, /ur/, /kj/, /panel/) wpuszcza role
     całej grupy, ale do wspólnej powłoki (E4) każda pokazuje tylko ekrany swojego działu. Osoba bez roli tej ikony (np. mechanik
     zalogowany przez /lider/) zamiast ekranów, które i tak by jej odmówiły, widzi jedno okno: gdzie są jej ekrany (Hala.wejscieOsoby)
     i przycisk do tej aplikacji albo „Wyloguj”. Okna nie da się zamknąć klawiszem Esc. Rejestruje je poleLogowania — wołają je
     wszystkie cztery aplikacje; sprawdzenie po starcie (z pamięci telefonu) i po każdym logowaniu. */
  function pilnujWejscia(hala) {
    if (!hala || typeof hala.na !== 'function' || typeof hala.zalogowany !== 'function' || hala._pilnujWejscia
        || typeof document === 'undefined' || !document.body) return;
    // W5: w ramce powłoki moduły osoby wybiera powłoka (menu z grupami) — okno „Otwórz …” tylko poza nią (zapas: powłoka wyłączona).
    if (global.Hala && typeof global.Hala.wPowloce === 'function' && global.Hala.wPowloce()) return;
    hala._pilnujWejscia = true;
    const sprawdz = () => {
      const istnieje = document.getElementById('hala-okno-wejscia');
      const w = hala.zalogowany() && global.Hala && global.Hala.wejscieOsoby
        ? global.Hala.wejscieOsoby(hala.pracownik, hala.aplikacja, hala.kontrakt) : { wlasne: true };
      if (w.wlasne) { if (istnieje && istnieje.open) istnieje.close(); return; }
      const d = okno('hala-okno-wejscia');
      const apl = (hala.kontrakt && hala.kontrakt.aplikacje) || {};
      const tu = (apl[hala.aplikacja] || {}).nazwa || 'Ta aplikacja';
      d.innerHTML = `
        <form method="dialog">
          <h2 id="hala-okno-wejscia-tytul">${w.cel ? `Otwórz ${esc(w.cel.nazwa)}` : 'Brak ekranów dla Twojej funkcji'}</h2>
          <p class="hala-okno-opis">${esc((hala.pracownik || {}).nazwa || '')} · ${w.cel
            ? `Twoje ekrany są w aplikacji ${esc(w.cel.nazwa)}. ${esc(tu)} pokazuje na razie tylko ekrany swojego działu.`
            : `${esc(tu)} nie ma ekranów dla Twojej funkcji. Zaloguj się w swojej aplikacji GK.`}</p>
          <div class="hala-okno-przyciski"><button type="button" data-wyloguj>Wyloguj</button>${w.cel
            ? `<button class="glowny" type="button" data-otworz>Otwórz ${esc(w.cel.nazwa)}</button>` : ''}</div>
        </form>`;
      d.querySelector('[data-wyloguj]').addEventListener('click', () => { d.close(); hala.wyloguj(); });
      const otworz = d.querySelector('[data-otworz]');
      // Adres względny jak skrotyDoPanelu: na Pages i na hubie wejścia leżą obok siebie (/<repo>/lider/ → /<repo>/ur/).
      if (otworz) otworz.addEventListener('click', () => { global.location.href = `../${w.cel.kod}/`; });
      d.classList.add('hala-okno-bez-x');                // okna-x.js nie dokłada X — wybór tylko przyciskami
      if (!d.dataset.bezEsc) {
        d.dataset.bezEsc = '1';
        d.addEventListener('cancel', ev => ev.preventDefault());
        // Przeglądarka, która mimo to zamknie okno (stara, bez blokady Esc): wraca, dopóki osoba jest zalogowana w cudzej ikonie.
        d.addEventListener('close', () => setTimeout(sprawdz, 0));
      }
      if (!d.open) d.showModal();
    };
    hala.na('start', () => setTimeout(sprawdz, 0));
    hala.na('sesja', () => setTimeout(sprawdz, 0));
    hala.na('inne_konto', komunikatInnegoKonta);
  }

  /* 1.50.0 (dopisek, właściciel 17.12): hub odrzucił zadanie zmianowe innej zmiany na tym koncie (kod inna_zmiana_to_samo_konto) —
     hala.js wylogowuje, a tu jedno okno z komunikatem „Zaloguj się na swoje konto.” (zostaje nad ekranem logowania). */
  function komunikatInnegoKonta(e) {
    const d = okno('hala-okno-inne-konto');
    const tekst = (e && e.komunikat) || 'Zaloguj się na swoje konto.';
    d.innerHTML = `
      <form method="dialog">
        <h2 id="hala-okno-inne-konto-tytul">${esc(tekst)}</h2>
        <p class="hala-okno-opis">${esc(((e && e.pracownik) || {}).nazwa || 'To konto')} ma już dziś zadania cykliczne innej zmiany. Zapis nie wszedł — jest w „Odrzuconych”.</p>
        <div class="hala-okno-przyciski"><button class="glowny" type="submit">OK</button></div>
      </form>`;
    if (!d.open) d.showModal();
  }

  /* Przycisk „Zmień hasło” (D43 §4) do wstawienia w dowolnym miejscu (Moje konto rysuje własny — sekcjaKonta). Konto ekranu go nie dostaje — hasło monitora zmienia
     Menedżer. Od 2026-11-26 bez „Zmień PIN”. */
  function przycisk(el, hala, opcje) {
    if (!el) return null;
    const p = hala.pracownik;
    if (!p || ekran(p)) { el.innerHTML = ''; return null; }
    el.innerHTML = '<button type="button" class="hala-zmien-haslo">Zmień hasło</button>';
    const b = el.querySelector('.hala-zmien-haslo');
    b.addEventListener('click', () => zmienHaslo(hala, opcje));
    return b;
  }

  /* Wzorcowa ikona osoby (STYL-GK §3; do 10.12 na przycisku konta w nagłówku) — pilnują jej testy kopii w innych programach GK. */
  const IKONA_KONTA = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="currentColor"/><path d="M4 20c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" fill="currentColor"/></svg>';

  /* ---------------------------------------------------------------- Wygląd i Moje konto (STYL-GK §3)

     Właściciel 12.12.2026: personalizacja jest w USTAWIENIACH — część „Wygląd” karty „Moje konto” (Tryb: Jak w systemie / Jasny / Ciemny /
     Wysoki kontrast, Wielkość tekstu; zapis na koncie, hub /api/v1/konto/wyglad). Przycisku „Personalizacja” w nagłówku osoba już nie ma;
     motywów firmowych i wyboru koloru też nie. Konto (kto, rola, Zmień hasło, Wyloguj) jest w tej samej karcie; zapisy czekające pokazuje
     żółty pasek, więc Moje konto ich nie powtarza.
       HalaKonto.przyciskPersonalizacji(b, hala, { aplikacja, komunikat, wyloguj })   // przycisk w nagłówku — widoczny TYLKO na koncie ekranu
       HalaKonto.personalizacja(hala, { aplikacja, komunikat })                       // okno „Personalizacja” (konto ekranu; zgodność)
       HalaKonto.sekcjaKonta(el, hala, { aplikacja, komunikat, wyloguj, odrzucone })   // „Moje konto” z „Wyglądem” w Ustawieniach (konto ekranu — nic)
       HalaKonto.ekranUstawien(el, hala, { aplikacja, komunikat, wyloguj, grupy, konto })   // ekran „Ustawienia” Lidera, UR i KJ (konto: wiersz „Moje konto” ze strzałką)
       HalaKonto.ekranKonta(el, hala, { aplikacja, komunikat, wyloguj })                // osobny ekran „Moje konto” (wejście z wiersza w Ustawieniach)
       HalaKonto.mojeKonto(hala, opcje)   // zgodność ze starym kodem: otwiera Personalizację
     Konto ekranu: okno ma tylko tryb urządzenia (gk.motyw) i „Wyloguj” — konta ekranu nie ma gdzie zapisać wyglądu, a menu monitora nie
     ma Ustawień. Wygląd konta obowiązuje tylko zalogowaną osobę (HalaMotyw.bezKonta — dlaczego, w motyw.js). Bez gk-motywy.js (stara
     kopia strony w pamięci telefonu) okno ma sam tryb urządzenia. */

  function naKomputerze() {
    return typeof global.matchMedia === 'function' && global.matchMedia('(min-width:821px)').matches;
  }
  // Imię i nazwisko / rola / nazwa aplikacji — te same trzy linie co w nagłówku menu na komputerze (2026-11-24; stała nazwa programu).
  // W5 (właściciel 17.12): cztery wejścia to jedna aplikacja „GK Produkcja” — ta sama nazwa programu w każdym module.
  const NAZWY_PROGRAMOW = { panel: 'GK Produkcja', lider: 'GK Produkcja', ur: 'GK Produkcja', kj: 'GK Produkcja' };
  // Tryb urządzenia (bez personalizacji): jedna etykieta „Jak w systemie” na telefonie i na komputerze (audyt 2026-11-21).
  const WYGLADY = [['auto', 'Jak w systemie'], ['jasny', 'Jasny'], ['ciemny', 'Ciemny']];
  const motywy = () => global.GKMotywy || { MOTYWY: [], TRYBY: [], TEKSTY: [] };

  /* „Ostatnio odświeżone” (do 2026-12-10 „Ostatnia synchronizacja” — żargon, P26): dziś „15:38”, inny dzień „4.12 15:38”, jeszcze nigdy —
     „—”. Czas zakładu (Hala.lokalny), jak reszta godzin w aplikacjach. W żółtym pasku „Czeka na wysłanie” i w Moje konto. */
  function opisSynchronizacji(iso, teraz) {
    const ms = typeof iso === 'number' ? iso : Date.parse(iso || '');
    if (!isFinite(ms)) return '—';
    const H = global.Hala;
    const l = H && H.lokalny ? H.lokalny(ms) : null, t = H && H.lokalny ? H.lokalny(typeof teraz === 'number' ? teraz : Date.now()) : null;
    if (!l) return '—';
    const g = `${String(l.godz).padStart(2, '0')}:${String(l.min).padStart(2, '0')}`;
    return t && l.rok === t.rok && l.miesiac === t.miesiac && l.dzien === t.dzien ? g : `${l.dzien}.${String(l.miesiac).padStart(2, '0')} ${g}`;
  }

  /* D78 (właściciel 2026-10-19: „po odzyskaniu internetu dane trafiają w docelowe miejsca”): zapisy innych osób, które
     zostały na wspólnym telefonie (ta osoba się nie loguje). „Wyślij” — tylko gdy zalogowana osoba może je przekazać
     (kierownik zakładu, administrator, kierownik działu tej osoby — hala.cudzeZapisy → mozna; decyduje hub). Czysta
     funkcja (testy: reduktor-testy.js). lista: [{autor, nazwa, ile, mozna}]. W żółtym pasku i w Moje konto. */
  function trescCudzych(lista, komputer) {
    const l = (lista || []).filter(c => c && c.ile > 0);
    if (!l.length) return '';
    return `<span class="hala-czeka-cudze" data-cudze>Zapisy innych osób na tym ${komputer ? 'urządzeniu' : 'telefonie'}:
        ${l.map(c => `<span class="hala-czeka-cudzy">${esc(c.nazwa || c.autor)}: ${Number(c.ile)}${c.mozna
          ? ` <button type="button" class="maly" data-wyslij-cudze="${esc(c.autor)}">Wyślij</button>` : ''}</span>`).join(' ')}
        ${l.some(c => !c.mozna) ? '<span class="hala-czeka-drobne">— wyślą się, gdy ta osoba zaloguje się tutaj (albo wyśle je kierownik jej działu lub Menedżer).</span>' : ''}
      </span>`;
  }

  /* Zdanie pod wyborami „Wyglądu” — jedno w całej rodzinie GK (GK Trasy i GK Flota mają ten sam tekst).
     Konto ekranu ma zamiast niego „Dotyczy tego urządzenia.”. */
  const ZDANIE_PERSONALIZACJI = 'Zapisane na Twoim koncie — to samo na każdym urządzeniu.';

  /* Wybory „Wyglądu” (czysta funkcja — testy: reduktor-testy.js): Tryb i Wielkość tekstu, bez nagłówka. Ta sama treść stoi w karcie
     „Moje konto” w Ustawieniach (sekcjaKonta) i w oknie konta ekranu. dane: {personalizacja: {tryb, tekst} albo nic, wyglad:
     'auto'|'jasny'|'ciemny' (tryb urządzenia — tylko bez personalizacji), telefon, id} → HTML. Motywów firmowych nie ma (12.12.2026).
     dane.telefon — bez „Mniejszy”: na telefonie nie działa (gk-motywy.css, STYL-GK §1a), więc zapis „mniejszy” z komputera widać tu
     jako „Zwykły”. dane.id — przedrostek identyfikatorów podpisów (okno i karta mogą stać na stronie naraz). */
  function trescWygladu(dane) {
    const d = dane || {};
    const p = d.personalizacja;
    const GM = motywy();
    const id = d.id || 'hala-wyglad';
    const pigulki = (atr, lista, wybrany) => lista.map(([k, n]) => `<button type="button" data-${atr}="${k}" aria-pressed="${wybrany === k}">${n}</button>`).join('');
    return p
      ? `<p class="hala-wyglad-podpis" id="${id}-tryb">Tryb</p>
          <div class="hala-wybor" role="group" aria-labelledby="${id}-tryb">${pigulki('tryb', GM.TRYBY, p.tryb)}</div>
          <p class="hala-wyglad-podpis" id="${id}-tekst">Wielkość tekstu</p>
          <div class="hala-wybor" role="group" aria-labelledby="${id}-tekst">${d.telefon
            ? pigulki('tekst', GM.TEKSTY.filter(([k]) => k !== 'mniejszy'), p.tekst === 'mniejszy' ? 'zwykly' : p.tekst)
            : pigulki('tekst', GM.TEKSTY, p.tekst)}</div>
          <p class="hala-konto-drobne">${ZDANIE_PERSONALIZACJI}</p>`
      : `<p class="hala-wyglad-podpis" id="${id}-tryb">Tryb</p>
          <div class="hala-wybor" role="group" aria-labelledby="${id}-tryb">${WYGLADY.map(([k, n]) =>
            `<button type="button" data-wyglad="${k}" aria-pressed="${d.wyglad === k}">${n}</button>`).join('')}</div>
          <p class="hala-konto-drobne">Dotyczy tego urządzenia.</p>`;
  }

  /* Treść okna „Personalizacja” (czysta funkcja — testy: reduktor-testy.js): wybory „Wyglądu” w oknie. Od 12.12.2026 okno otwiera
     tylko konto ekranu (monitor nie ma Ustawień) — dane.wyloguj dokłada mu „Wyloguj”; osoba ma „Wygląd” w Ustawieniach. */
  function trescPersonalizacji(dane) {
    const d = dane || {};
    return `<form method="dialog" autocomplete="off">
        <h2 id="hala-okno-personalizacji-tytul">Personalizacja</h2>
        <div class="hala-konto-wyglad">${trescWygladu(d)}</div>
        <div class="hala-okno-przyciski">${d.wyloguj ? '<button type="button" data-wyloguj>Wyloguj</button>' : ''}<button type="button" data-zamknij>Zamknij</button></div>
      </form>`;
  }

  /* Wygląd przyszedł z konta (wybór z innego urządzenia albo aplikacji GK), a karta „Moje konto” jest właśnie otwarta: zaznaczenie
     pigułek idzie za nowym wyglądem — karta nie rysuje się od nowa (fokus i formularz hasła zostają). */
  function odswiezWybory() {
    const M = global.HalaMotyw;
    if (!M || !M.wyglad || typeof document === 'undefined' || !document.querySelectorAll) return;
    const w = M.wyglad();
    for (const x of document.querySelectorAll('[data-wyglad-konta] [data-tryb]')) x.setAttribute('aria-pressed', String(x.dataset.tryb === w.tryb));
    // Na telefonie nie ma pigułki „Mniejszy” — zapis „mniejszy” świeci tam jako „Zwykły” (jak w trescWygladu).
    const maMniejszy = !!document.querySelector('[data-wyglad-konta] [data-tekst="mniejszy"]');
    const tekst = w.tekst === 'mniejszy' && !maMniejszy ? 'zwykly' : w.tekst;
    for (const x of document.querySelectorAll('[data-wyglad-konta] [data-tekst]')) x.setAttribute('aria-pressed', String(x.dataset.tekst === tekst));
  }

  /* Kliknięcia wyborów „Wyglądu” w kontenerze (okno albo karta „Moje konto”): tryb urządzenia (data-wyglad — konto ekranu, strona bez
     personalizacji) albo wygląd konta (data-tryb, data-tekst): najpierw rysujemy i zapamiętujemy na urządzeniu, potem wysyłamy na konto
     (bez sieci — później). Wybór osoby widać od razu. */
  function podlaczWyglad(kontener, hala, o) {
    const motyw = global.HalaMotyw;
    const prywatny = () => { if (o.komunikat) o.komunikat('Urządzenie nie zapamięta wyboru (tryb prywatny?) — działa do zamknięcia karty.', 'uwaga'); };
    kontener.addEventListener('click', ev => {
      const b = ev.target.closest('[data-wyglad], [data-tryb], [data-tekst]');
      if (!b || !motyw || !kontener.contains(b)) return;
      const pole = ['wyglad', 'tryb', 'tekst'].find(k => b.hasAttribute('data-' + k));
      if (pole === 'wyglad') {
        if (!motyw.ustaw(b.dataset.wyglad)) prywatny();
      } else {
        const p = hala.pracownik || {};
        if (motyw.zKontem) motyw.zKontem();
        if (!motyw.ustawWyglad({ [pole]: b.dataset[pole] }, { kto: p.id || null, doWyslania: true })) prywatny();
        wyslijWyglad(hala);
      }
      for (const x of kontener.querySelectorAll(`[data-${pole}]`)) x.setAttribute('aria-pressed', String(x === b));
    });
  }

  /* Wysyła wygląd z pamięci urządzenia na konto, gdy czeka (doWyslania) i należy do zalogowanej osoby. Bez sieci zostaje
     w pamięci z doWyslania — pilnujWygladu wyśle go po powrocie połączenia. Zwraca true, gdy serwer przyjął. */
  /* Jeden zapis naraz (jak gk-personalizacja.js w Trasach i Flocie): dwa równoległe PUT-y mogły dojść w odwrotnej kolejności i na
     koncie zostawał starszy wybór. Kliknięcia w trakcie wysyłki zostają w pamięci z doWyslania — po udanym zapisie wysyłamy jeszcze raz
     (najwyżej kilka razy, żeby nie krążyć bez końca). */
  let wysylkaWygladu = null;
  function wyslijWyglad(hala) {
    if (wysylkaWygladu) return wysylkaWygladu;
    wysylkaWygladu = (async () => {
      let ok = false;
      for (let i = 0; i < 4; i++) {
        ok = await wyslijWygladRaz(hala);
        const M = global.HalaMotyw, p = M && M.pamiecWygladu ? M.pamiecWygladu() : null;
        if (!ok || !p || !p.doWyslania) break;
      }
      return ok;
    })();
    const ta = wysylkaWygladu;
    ta.then(() => { if (wysylkaWygladu === ta) wysylkaWygladu = null; }, () => { if (wysylkaWygladu === ta) wysylkaWygladu = null; });
    return ta;
  }
  async function wyslijWygladRaz(hala) {
    const M = global.HalaMotyw, ja = hala && hala.pracownik && hala.pracownik.id;
    const p = M && M.pamiecWygladu ? M.pamiecWygladu() : null;
    if (!p || !p.doWyslania || !ja || p.kto !== ja || !hala.zapiszWygladKonta) return false;
    try { await hala.zapiszWygladKonta(p); } catch (e) { return false; }
    const teraz = M.pamiecWygladu();
    // W trakcie wysyłki ktoś mógł kliknąć coś innego — wtedy zostaje „do wysłania” i pójdzie następnym razem.
    if (teraz && teraz.kto === ja && teraz.motyw === p.motyw && teraz.tryb === p.tryb && teraz.tekst === p.tekst) {
      M.ustawWyglad({}, { kto: ja, doWyslania: false });
    }
    return true;
  }

  // Ostatni odczyt wyglądu z konta (pilnujWygladu: powrót do karty najwyżej co 30 s).
  const ODSTEP_WYGLADU_MS = 30000;
  let ostatniOdczytWygladu = 0;

  /* Wygląd po zmianie sesji (i po starcie aplikacji — także bez zalogowania). Bez zalogowanej osoby i na koncie ekranu: wygląd urządzenia
     (GK Factory, tryb z gk.motyw, zwykły tekst — HalaMotyw.bezKonta; zapis osoby zostaje w pamięci do jej powrotu). Po zalogowaniu:
     wygląd z konta wygrywa z pamięcią urządzenia; własny niewysłany wybór idzie na konto; wygląd innej osoby nie pokazuje się nawet
     bez sieci (recenzja 11.12, R2), a gdy ta osoba nie ma zapisu na koncie — znika z urządzenia. */
  async function synchronizujWyglad(hala) {
    const M = global.HalaMotyw, p = hala && hala.zalogowany && hala.zalogowany() ? hala.pracownik : null, ja = p && p.id;
    if (!M || !M.ustawWyglad || !M.personalizacja || !M.personalizacja()) return;
    if (!ja || ekran(p)) { if (M.bezKonta) M.bezKonta(); return; }
    if (!hala.wygladKonta) return;
    const lok = M.pamiecWygladu();
    if (lok && lok.kto !== ja && M.bezKonta) M.bezKonta();
    else if (lok && M.zKontem) M.zKontem();
    if (lok && lok.kto === ja && lok.doWyslania) { await wyslijWyglad(hala); return; }
    let w;
    ostatniOdczytWygladu = Date.now();
    try { w = await hala.wygladKonta(); } catch (e) { return; }
    // Odpowiedź po wylogowaniu albo po zmianie osoby — już nie jej wygląd (inaczej wróciłby nad ekran logowania).
    if (!(hala.zalogowany && hala.zalogowany() && hala.pracownik && hala.pracownik.id === ja)) return;
    const teraz = M.pamiecWygladu();
    // W trakcie odczytu osoba coś wybrała w Personalizacji — jej nowszy wybór idzie na konto, odczyt go nie cofa.
    if (teraz && teraz.kto === ja && teraz.doWyslania) return;
    if (w) {
      // To samo co na urządzeniu (zwykły powrót do karty) — bez zapisu i przerysowania. Motywu nie porównujemy: jest jeden (12.12),
      // a konto może jeszcze trzymać kod dawnego motywu firmowego — inaczej każdy powrót do karty zapisywałby pamięć od nowa.
      const bezZmian = teraz && teraz.kto === ja && teraz.tryb === w.tryb && teraz.tekst === w.tekst;
      if (!bezZmian) { M.ustawWyglad(w, { kto: ja, doWyslania: false }); odswiezWybory(); }
      if (M.zKontem) M.zKontem();
    } else if (lok && lok.kto !== ja) M.wyczyscWyglad();
  }

  /* Wygląd konta po każdym zalogowaniu i dosłanie niewysłanego po powrocie sieci (wszystkie cztery aplikacje; sesję przywróconą
     z pamięci aplikacja synchronizuje sama po hala.start — wtedy zdarzenia „sesja” nie ma). Po powrocie do karty albo okna — odczyt
     z konta jeszcze raz (nie częściej niż co ODSTEP_WYGLADU_MS): wybór z innej aplikacji GK (Trasy, Flota, druga aplikacja hali zapisują
     do tej samej tabeli konta) pojawia się bez ponownego logowania. opcje.dokument, opcje.okno — dla testów. */
  function pilnujWygladu(hala, opcje) {
    if (!hala || !hala.na) return;
    hala.na('sesja', () => synchronizujWyglad(hala));
    hala.na('polaczenie', p => { if (p && p.online && hala.zalogowany && hala.zalogowany()) wyslijWyglad(hala); });
    const o = opcje || {};
    const dok = o.dokument || (typeof document !== 'undefined' ? document : null);
    const okno = o.okno || (typeof global.addEventListener === 'function' ? global : null);
    const powrot = () => {
      if (dok && dok.visibilityState === 'hidden') return;
      if (!(hala.zalogowany && hala.zalogowany()) || Date.now() - ostatniOdczytWygladu < ODSTEP_WYGLADU_MS) return;
      synchronizujWyglad(hala);
    };
    if (dok && dok.addEventListener) dok.addEventListener('visibilitychange', powrot);
    if (okno) okno.addEventListener('focus', powrot);
  }

  function dialog(id, klasa) {
    let d = document.getElementById(id);
    if (!d) {
      d = document.createElement('dialog');
      d.id = id;
      d.className = klasa;
      d.setAttribute('aria-labelledby', id + '-tytul');
      document.body.appendChild(d);
    }
    return d;
  }

  /* Okno „Personalizacja”. Konto ekranu: sam tryb urządzenia i „Wyloguj” (opcje.wyloguj). */
  function personalizacja(hala, opcje) {
    const o = Object.assign({ aplikacja: hala.aplikacja, komunikat: null, wyloguj: null }, opcje || {});
    const p = hala.pracownik || {};
    const monitor = ekran(p);
    const d = dialog('hala-okno-personalizacji', 'hala-okno hala-moje-konto hala-okno-personalizacji');
    const motyw = global.HalaMotyw;
    const zKontem = !monitor && !!(motyw && motyw.personalizacja && motyw.personalizacja());
    d.innerHTML = trescPersonalizacji({ wyglad: motyw ? motyw.odczytaj() : 'auto', personalizacja: zKontem ? motyw.wyglad() : null,
                                        wyloguj: monitor && typeof o.wyloguj === 'function', telefon: !naKomputerze() });
    // innerHTML wyżej daje nowy kontener przy każdym otwarciu — słuchacz nie dubluje się.
    podlaczWyglad(d.querySelector('.hala-konto-wyglad'), hala, o);
    d.querySelector('[data-zamknij]').addEventListener('click', () => d.close());
    const wyl = d.querySelector('[data-wyloguj]');
    if (wyl) wyl.addEventListener('click', () => o.wyloguj());   // pytanie „Wylogować ekran?” zadaje aplikacja; okno zamyka jej wyloguj
    if (!d.open) d.showModal();
    return d;
  }

  /* Zgodność: dawne „Konto i personalizacja” (do 2026-12-10 „Moje konto”) — dziś to samo co Personalizacja; konto jest w Ustawieniach. */
  function mojeKonto(hala, opcje) { return personalizacja(hala, opcje); }

  /* Przycisk w nagłówku (STYL-GK §3): od 12.12.2026 (właściciel: „przenieśmy personalizację do ustawień”) widać go TYLKO na koncie
     ekranu — monitor nie ma Ustawień ani stopki menu, więc okno z trybem urządzenia i „Wyloguj” zostaje jego jedynym dojściem. Osoba ma
     „Wygląd” w Ustawieniach → Moje konto, a przycisk jest ukryty (atrybut hidden; aplikacja dalej ma go w index.html — bez zmian w jej
     plikach). Tu: widoczność, kliknięcie i zamknięcie okna przy zmianie sesji (okno poprzedniej osoby nie zostaje nad logowaniem). */
  function przyciskPersonalizacji(b, hala, opcje) {
    if (!b) return null;
    const o = Object.assign({ aplikacja: hala.aplikacja, komunikat: null, wyloguj: null }, opcje || {});
    const rysuj = () => { const monitor = ekran(hala.pracownik); b.dataset.tryb = monitor ? 'ekran' : 'osoba'; b.hidden = !monitor; };
    b.addEventListener('click', () => personalizacja(hala, o));
    if (hala.na) {
      hala.na('sesja', () => {
        rysuj();
        const d = document.getElementById('hala-okno-personalizacji');
        if (d && d.open) d.close();
      });
      // Sesja przywrócona z pamięci nie wysyła „sesja” — pierwsze „połączenie” po starcie i tak przychodzi.
      hala.na('polaczenie', rysuj);
    }
    rysuj();
    return { odswiez: rysuj };
  }

  /* Karta „Moje konto” — standard rodziny GK (STYL-GK §3; GK Trasy i GK Flota rysują to samo). Czysta funkcja, testy: reduktor-testy.js.
     dane: {nazwa, role: [nazwy], program, dodatki: [{tekst, ikona, plakietka, tylkoKomputer, kod, odrzucone}]}.
     Kolejność: kto (imię i nazwisko, rola, program) → miejsce na zapisy czekające (data-czeka; sekcjaKonta zdejmuje je, gdy strona ma
     żółty pasek) → dodatki pełnej szerokości z ikoną (`tylkoKomputer` znika na telefonie, `kod` → data-kod, `odrzucone` = „Nie wysłane”,
     ukryte, dopóki nic nie odrzucono) → „Wygląd” (dane.wyglad — gotowy HTML z trescWygladu; pusty = bez tej części) → [Zmień hasło |
     Wyloguj], równe, na ≤ 340 px jeden pod drugim. */
  /* Wydanie 6 (właściciel 17.12: „Role — kto ma do czego dostęp”): „Moja rola” w karcie Moje konto — każda rola osoby z jednym
     zdaniem, kto to i co robi, i z aplikacjami GK, w których pracuje. role: [{nazwa, opis, aplikacje}] (hub: GET /api/v1/role/moja;
     bez huba — opisy z kontraktu, bez aplikacji). Pełna tabela ról jest tylko dla Menedżera, Prezesa i Kierownika zakładu. */
  function trescRoliKonta(role) {
    const r = (role || []).filter(x => x && x.nazwa);
    if (!r.length) return '';
    return `<h3>${r.length > 1 ? 'Moje role' : 'Moja rola'}</h3>${r.map(x => `<div class="hala-konto-rola-poz"><b>${esc(x.nazwa)}</b>${
      x.opis ? `<span>${esc(x.opis)}</span>` : ''}${(x.aplikacje || []).length ? `<span class="hala-konto-drobne">Aplikacje: ${esc(x.aplikacje.join(', '))}</span>` : ''}</div>`).join('')}`;
  }

  // Opisy ról z kontraktu („Nazwa: opis”) — zapas, gdy hub nie odpowiada na /api/v1/role/moja (stara wersja huba, brak sieci).
  function roleKontaZKontraktu(kontrakt, role) {
    const st = (kontrakt && kontrakt.stale) || {};
    const opisy = (st.uprawnienia && st.uprawnienia.opisy_rol) || {}, nazwy = st.role || {};
    return (role || []).map(kod => {
      const nazwa = String(nazwy[kod] || kod).split(' (')[0];
      let opis = String(opisy[kod] || '');
      if (opis.startsWith(nazwa + ':')) opis = opis.slice(nazwa.length + 1).trim();
      opis = opis.charAt(0).toUpperCase() + opis.slice(1);
      return { kod, nazwa, opis, aplikacje: [] };
    });
  }

  function trescSekcjiKonta(dane) {
    const d = dane || {};
    const dodatki = (d.dodatki || []).map((x, i) => `<button type="button" class="hala-konto-dodatek${x.tylkoKomputer ? ' tylko-komputer' : ''}" data-dodatek="${i}"${
      x.kod ? ` data-kod="${esc(x.kod)}"` : ''}${
      x.odrzucone ? ' data-odrzucone-konto hidden' : ''}>${ikonaKonta(x.ikona || 'wiecej', 20)}<span class="hala-konto-dodatek-napis">${esc(x.tekst)}</span>${
      x.odrzucone || x.plakietka ? `<span class="hala-konto-plakietka">${x.plakietka ? esc(String(x.plakietka)) : ''}</span>` : ''}</button>`).join('');
    return `<p class="hala-konto-kto"><b>${esc(d.nazwa || '—')}</b>${(d.role || []).length ? `<span>${esc(d.role.join(', '))}</span>` : ''}${d.program ? `<span class="hala-konto-program">${esc(d.program)}</span>` : ''}</p>
      <div class="hala-konto-czeka" data-czeka role="status" hidden></div>
      ${d.zRola ? `<section class="hala-konto-rola" data-rola-konta aria-live="polite">${trescRoliKonta(d.rola)}</section>` : ''}
      ${dodatki ? `<div class="hala-konto-dodatki">${dodatki}</div>` : ''}
      ${d.wyglad ? `<section class="hala-konto-wyglad hala-konto-wyglad-karta" data-wyglad-konta aria-labelledby="hala-konto-wyglad-tytul"><h3 id="hala-konto-wyglad-tytul">Wygląd</h3>${d.wyglad}</section>` : ''}
      <div class="hala-konto-akcje"><button type="button" class="hala-zmien-haslo">Zmień hasło</button><button type="button" data-wyloguj>${ikonaKonta('wyloguj', 18)}Wyloguj</button></div>`;   // 12.12 (P3): zwykły, jak „Zmień hasło” — wylogowanie nie jest główną czynnością
  }

  /* Rysuje „Moje konto” w el. Konto ekranu (i brak zalogowanej osoby) — nic (el pusty, wynik null). Stare podpięcia zdarzeń odpadają
     przy następnym wywołaniu na tym samym el albo gdy element zniknie ze strony. „Czeka na wysłanie” tylko na stronie bez żółtego
     paska (#hala-czeka, pasekCzeka) — cztery aplikacje hali go mają, więc w Ustawieniach ta treść nie stoi dwa razy (recenzja 11.12, D1:
     dwa „Wyślij”, dwa komunikaty dla czytnika ekranu). */
  function sekcjaKonta(el, hala, opcje) {
    if (!el) return null;
    const o = Object.assign({ aplikacja: hala.aplikacja, komunikat: null, wyloguj: null, odrzucone: null, dodatki: [] }, opcje || {});
    if (el.halaOdepnij) el.halaOdepnij();
    const p = hala.pracownik;
    if (!p || ekran(p)) { el.innerHTML = ''; el.halaOdepnij = null; return null; }
    const nazwyRol = ((hala.kontrakt && hala.kontrakt.stale && hala.kontrakt.stale.role) || {});
    const dodatki = (o.dodatki || []).filter(x => x && x.tekst && typeof x.akcja === 'function');
    // „Nie wysłane” stoi w jednym miejscu (recenzja 11.12, D6): na stronie z żółtym paskiem (#hala-czeka — cztery aplikacje hali) jest
    // jego przyciskiem „Nie wysłane: N”, więc karta go nie powtarza; bez paska (GK Trasy, GK Flota) — dodatek karty z plakietką.
    const zPaskiem = !!document.getElementById('hala-czeka');
    // Właściciel 2026-12-14: odrzuconych zapisów nie pokazujemy nigdzie — dodatku „Nie wysłane” już nie ma (opcja `odrzucone` jest
    // przyjmowana i pomijana, żeby aplikacje nie musiały zmieniać wywołań; dane w urządzeniu bez zmian).
    el.classList.add('hala-sekcja-konta');
    // „Wygląd” (12.12.2026): Tryb i Wielkość tekstu w karcie konta — tylko na stronie z personalizacją (motyw.js z atrybutem i gk-motywy.js).
    const motyw = global.HalaMotyw;
    const zWygladem = !!(motyw && motyw.personalizacja && motyw.personalizacja());
    el.innerHTML = trescSekcjiKonta({ nazwa: p.nazwa, program: NAZWY_PROGRAMOW[o.aplikacja] || '', dodatki,
                                      role: (p.role || []).map(r => String(nazwyRol[r] || r).split(' (')[0]),   /* H29 (27.11): bez nawiasu z kontraktu, jak menu */
                                      zRola: true, rola: roleKontaZKontraktu(hala.kontrakt, p.role),
                                      wyglad: zWygladem ? trescWygladu({ personalizacja: motyw.wyglad(), telefon: !naKomputerze(), id: 'hala-konto-wyglad' }) : '' });
    const wyglad = el.querySelector('[data-wyglad-konta]');
    if (wyglad) podlaczWyglad(wyglad, hala, o);
    // „Moja rola”: od razu opis z kontraktu, a gdy hub odpowie — jego opis z aplikacjami GK (jedno źródło ról, wydanie 6).
    const rolaKonta = el.querySelector('[data-rola-konta]');
    if (rolaKonta && typeof hala.rolaMoja === 'function') {
      hala.rolaMoja().then(r => { if (rolaKonta.isConnected && r && r.length) rolaKonta.innerHTML = trescRoliKonta(r); }).catch(() => {});
    }
    el.querySelector('.hala-zmien-haslo').addEventListener('click', () => zmienHaslo(hala, { komunikat: o.komunikat }));
    el.querySelector('[data-wyloguj]').addEventListener('click', () => { if (o.wyloguj) o.wyloguj(); });
    for (const b of el.querySelectorAll('[data-dodatek]')) b.addEventListener('click', () => dodatki[Number(b.dataset.dodatek)].akcja());
    const odpiecia = [];
    const odepnij = () => { while (odpiecia.length) { const f = odpiecia.pop(); if (typeof f === 'function') f(); } };
    // Dodatek „Nie wysłane” — widoczny tylko, gdy hub coś odrzucił (liczba w plakietce); liczba zmienia się tylko przy `odrzucone`
    // i `sesja` (D7: bez odczytu IndexedDB przy każdym zdarzeniu kolejki).
    const odrz = el.querySelector('[data-odrzucone-konto]');
    if (odrz && hala.odrzucone && hala.na) {
      const licz = async () => {
        if (!odrz.isConnected) { odepnij(); return; }
        let n = 0;
        try { n = hala.zalogowany && hala.zalogowany() ? (await hala.odrzucone()).length : 0; } catch (e) { n = 0; }
        odrz.hidden = !n;
        odrz.querySelector('.hala-konto-plakietka').textContent = n ? String(n) : '';
      };
      for (const zd of ['odrzucone', 'sesja']) odpiecia.push(hala.na(zd, licz));
      licz();
    }
    const miejsce = el.querySelector('[data-czeka]');
    if (zPaskiem) miejsce.remove();
    else odpiecia.push(podlaczCzeka(miejsce, hala, Object.assign({}, o, { odrzucone: null })).odepnij);   // „Nie wysłane” już jest dodatkiem
    el.halaOdepnij = odepnij;
    return el;
  }

  /* Ekran „Ustawienia” w GK Produkcja, UR i KJ (telefon; komputer — ten sam ekran w treści, wejście z „Więcej”). Grupy jak w Panelu
     (decyzja właściciela 10.12, pkt 5): „Moje konto” (sekcjaKonta) zawsze pierwsza, potem grupy aplikacji — tylko niepuste.
     opcje.grupy: [{ tytul: 'Ludzie', pozycje: [{ tekst, ikona, adres } | { tekst, ikona, akcja: () => … }] }];
     opcje.lista / opcje.klasa — znacznik listy i pozycji jak w „Więcej” tej aplikacji (UR/KJ `.menu` + `.przycisk`, GK Produkcja `.menu-wiecej`).
     opcje.konto: { adres: '#konto' } albo { akcja: () => … } — 22.12 (właściciel: „wiersz »Moje konto« ze strzałką wszędzie”, jak Zakład i Strefa):
     „Moje konto” to wiersz, który otwiera osobny ekran (ekranKonta, z powrotem „Ustawienia” (powrót)). Bez opcji — dawna karta w treści.
     Aplikacja woła to przy każdym przerysowaniu (zmiana w hali, słowniki) — ekran rysuje się od nowa tylko, gdy zmieniła się osoba albo
     lista pozycji (odcisk); inaczej nic nie dotyka: fokus na „Zmień hasło”/„Wyloguj” zostaje, nie przybywa słuchaczy (recenzja 11.12, R6). */
  function ekranUstawien(el, hala, opcje) {
    if (!el) return;
    const o = Object.assign({ grupy: [], lista: 'menu', klasa: 'przycisk', tytul: 'Ustawienia' }, opcje || {});
    const grupy = (o.grupy || []).filter(g => g && (g.pozycje || []).length);
    el.halaGrupy = grupy;   // akcje z ostatniego wywołania (domknięcia aplikacji) — kliknięcie czyta je stąd
    const p = hala.pracownik || {};
    const wierszKonta = !!(o.konto && (o.konto.adres || o.konto.akcja));
    const odcisk = JSON.stringify([p.id || null, p.nazwa || '', p.role || [], o.tytul, o.lista, o.klasa, o.aplikacja || '', !!o.kody,
      wierszKonta ? ['konto', o.konto.adres || ''] : null,
      (o.dodatki || []).map(x => x && [x.tekst, x.ikona || '', !!x.tylkoKomputer]),
      grupy.map(g => [g.tytul, g.pozycje.map(x => [x.tekst, x.ikona || '', x.adres || ''])])]);
    el.halaKonto = o.konto;
    const konto = el.querySelector('[data-moje-konto]');
    if (el.dataset.odcisk === odcisk && (konto || el.querySelector('[data-konto-ustawien]'))) return;
    if (konto && konto.halaOdepnij) konto.halaOdepnij();
    el.dataset.odcisk = odcisk;
    const ik = n => ikonaKonta(n || 'wiecej', 20);
    // 22.12 (właściciel: Ustawienia „jak w Strefie”): wiersz = ikona, napis, na końcu szara strzałka › (.hala-ustawienia-wiersz, hala.css).
    const wiersz = (ikona, tekst) => `${ik(ikona)}<span class="hala-ustawienia-napis">${esc(tekst)}</span>${ikonaKonta('szewron-prawo', 18)}`;
    const klasa = esc(o.klasa) + ' hala-ustawienia-wiersz';
    el.innerHTML = `<h1>${esc(o.tytul)}</h1>
      <section class="hala-ustawienia-grupa" aria-labelledby="hala-ustawienia-konto"><h2 id="hala-ustawienia-konto"${
        // Na telefonie grupa ma sam wiersz „Moje konto” (Kody QR tylko na komputerze) — bez powtórzonego nagłówka, jak lista Zakładu.
        wierszKonta ? ' class="tylko-komputer"' : ''}>Moje konto</h2>${
        // 22.12: „Moje konto” ze strzałką wierszem (osobny ekran), jak w Zakładzie i w Strefie; bez opcji konto — dawna karta w treści.
        wierszKonta ? '' : '<div data-moje-konto></div>'}${
        // 21.12 (właściciel): „Kody QR aplikacji” osobną pozycją pod Moje konto (nie w środku karty) — tylko komputer; 22.12 (właściciel:
        // „Tylko w menu”): na telefonie są na górze „Więcej”, bez dubla w Ustawieniach.
        wierszKonta || o.kody ? `<nav class="${esc(o.lista)}">${wierszKonta ? (o.konto.adres
          ? `<a class="${klasa}" href="${esc(o.konto.adres)}" data-konto-ustawien>${wiersz('osoba', 'Moje konto')}</a>`
          : `<button type="button" class="${klasa}" data-konto-ustawien>${wiersz('osoba', 'Moje konto')}</button>`) : ''}${
          o.kody ? `<button type="button" class="${klasa} tylko-komputer" data-kody-ustawien>${wiersz('telefon', 'Kody QR aplikacji')}</button>` : ''}</nav>` : ''}</section>
      ${grupy.map((g, i) => `<section class="hala-ustawienia-grupa" aria-labelledby="hala-ustawienia-g${i}"><h2 id="hala-ustawienia-g${i}">${esc(g.tytul)}</h2>
        <nav class="${esc(o.lista)}">${g.pozycje.map((x, j) => x.adres
          ? `<a class="${klasa}" href="${esc(x.adres)}">${wiersz(x.ikona, x.tekst)}</a>`
          : `<button type="button" class="${klasa}" data-pozycja="${i}.${j}">${wiersz(x.ikona, x.tekst)}</button>`).join('')}</nav></section>`).join('')}`;
    if (!wierszKonta) sekcjaKonta(el.querySelector('[data-moje-konto]'), hala, o);
    const wejscie = el.querySelector('button[data-konto-ustawien]');
    if (wejscie) wejscie.addEventListener('click', () => { const k = el.halaKonto; if (k && k.akcja) k.akcja(); });
    const kody = el.querySelector('[data-kody-ustawien]');
    if (kody) kody.addEventListener('click', () => aplikacjeNaTelefon(hala, o));
    // Podpięcie do przycisków, nie do el — po zmianie odcisku el dostaje nową treść, a słuchacz na el zostałby podwójnie.
    for (const b of el.querySelectorAll('[data-pozycja]')) {
      const [i, j] = b.dataset.pozycja.split('.').map(Number);
      b.addEventListener('click', () => { const x = el.halaGrupy[i] && el.halaGrupy[i].pozycje[j]; if (x && x.akcja) x.akcja(); });
    }
  }

  /* Ekran „Moje konto” Lidera, UR i KJ (22.12, właściciel: wiersz „Moje konto” ze strzałką wszędzie — jak Zakład i Strefa): tytuł i ta sama karta
     co dawniej w Ustawieniach (sekcjaKonta: kto, rola, Wygląd, Zmień hasło, Wyloguj). Link powrotu („Ustawienia” (powrót)) stawia aplikacja.
     Rysuje się od nowa tylko po zmianie osoby — fokus na „Zmień hasło” zostaje przy przerysowaniach hali (jak ekranUstawien, R6). */
  function ekranKonta(el, hala, opcje) {
    if (!el) return;
    const o = Object.assign({ tytul: 'Moje konto' }, opcje || {});
    const p = hala.pracownik || {};
    const odcisk = JSON.stringify(['konto', p.id || null, p.nazwa || '', p.role || [], o.tytul, o.aplikacja || '']);
    const konto = el.querySelector('[data-moje-konto]');
    if (konto && el.dataset.odcisk === odcisk) return;
    if (konto && konto.halaOdepnij) konto.halaOdepnij();
    el.dataset.odcisk = odcisk;
    el.innerHTML = `<h1>${esc(o.tytul)}</h1><div data-moje-konto></div>`;
    sekcjaKonta(el.querySelector('[data-moje-konto]'), hala, o);
  }

  /* ---------------------------------------------------------------- 📱 Aplikacje na telefon (D57, 2026-10-13)

     Właściciel: „kierownik ma mieć każdy QR do zalogowania do każdej z aplikacji; pracownicy — do swoich i do aplikacji
     na użytek każdego (GK Szkolenia, GK Czytnik)”. Lista z huba (GET /api/v1/aplikacje — według ról osoby), kod QR
     rysowany tu z koderem ZXing (skaner-zxing.js obok, jak etykiety maszyn w Panelu). Telefon skanuje aparatem i otwiera
     adres — logowanie tym samym kontem GK. GK Czytnik jest tylko na komputerze (bez kodu). */
  function wczytajZXing() {
    if (global.ZXing) return Promise.resolve(global.ZXing);
    return new Promise((ok, zle) => {
      const s = document.createElement('script');
      s.src = '../wspolne/skaner-zxing.js';
      s.onload = () => (global.ZXing ? ok(global.ZXing) : zle(new Error('Brak kodera QR.')));
      s.onerror = () => zle(new Error('Nie udało się wczytać kodera QR. Sprawdź połączenie i spróbuj jeszcze raz.'));
      document.head.appendChild(s);
    });
  }
  /* Kod QR jako SVG (poziom korekcji M, margines 4 moduły) — ten sam sposób co PanelEtykiety.svgQR. */
  function svgQR(tekst, ZX) {
    const kod = ZX.QRCodeEncoder.encode(String(tekst), ZX.QRCodeDecoderErrorCorrectionLevel.fromString('M'), null);
    const m = kod.getMatrix(), n = m.getWidth(), MARG = 4, bok = n + 2 * MARG;
    let sciezka = '';
    for (let y = 0; y < m.getHeight(); y++) for (let x = 0; x < n; x++) if (m.get(x, y) === 1) sciezka += `M${x + MARG} ${y + MARG}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${bok} ${bok}" shape-rendering="crispEdges" role="img" aria-label="${esc(tekst)}">`
      + `<rect width="${bok}" height="${bok}" fill="#fff"/><path d="${sciezka}" fill="#000"/></svg>`;
  }
  /* Wiersze okna (czysta funkcja — testy: reduktor-testy.js): z kodem (adres albo adres w firmowym wifi) albo bez. */
  function wierszeAplikacji(lista) {
    return (lista || []).map(a => {
      const adres = a.adres || a.siec || null;
      // D61: stały adres = GitHub Pages (aplikacje hali, GK Trasy, GK Flota). Tunel i adres w sieci firmy (GK Szkolenia,
      // GK Wycena) zmieniają się po ponownym uruchomieniu programu — wydrukowany kod przestaje wtedy działać.
      return { kod: a.kod || '', nazwa: a.nazwa, adres, tylkoSiec: !a.adres && !!a.siec, komputer: !!a.komputer, opis: a.opis || '',
               staly: !!adres && /^https:\/\/[^/]+\.github\.io\//.test(adres) };
    });
  }

  /* D61 (właściciel 2026-10-14: „daj mi opcję wydrukowania kodów QR do aplikacji mobilnych — jednego kodu do jednej
     aplikacji i do całości”): arkusz A4 z kodami aplikacji (czysta funkcja — testy: reduktor-testy.js). wiersze =
     wierszeAplikacji (tylko z adresem), svg = tekst → SVG kodu. Duży kod (55 mm), nazwa, jak wejść, adres; przy adresie
     tymczasowym — ostrzeżenie, żeby wydrukować go jeszcze raz po ponownym uruchomieniu programu. */
  function arkuszKodow(wiersze, svg) {
    const karty = (wiersze || []).filter(a => a && a.adres).map(a => `<section class="karta">
      <div class="qr">${svg(a.adres)}</div>
      <div class="opis"><h2>${esc(a.nazwa)}</h2>
        <p>Zeskanuj aparatem telefonu, otwórz stronę i dodaj ją do ekranu głównego.</p>
        ${a.opis ? `<p>${esc(a.opis)}</p>` : ''}
        ${a.tylkoSiec ? '<p class="uwaga">Działa tylko w firmowym wifi.</p>' : ''}
        ${a.staly ? '' : '<p class="uwaga">Adres tymczasowy — po ponownym uruchomieniu programu wydrukuj ten kod jeszcze raz.</p>'}
        <p class="adres">${esc(a.adres)}</p></div></section>`).join('');
    // Właściciel 2026-10-15: „kody QR do wszystkich aplikacji, nie tylko produkcyjnych” — arkusz wymienia też te bez kodu
    // (tylko komputer albo program w biurze nie działa), żeby nikt nie szukał brakującej karty.
    const bez = bezKodu(wiersze);
    const stopka = [bez.komputer.length ? `Tylko na komputerze (bez kodu): ${bez.komputer.map(esc).join(', ')}.` : '',
      bez.niedziala.length ? `Bez kodu — program w biurze wyłączony albo jeszcze nie na GitHub Pages: ${bez.niedziala.map(esc).join(', ')}.` : '']
      .filter(Boolean).map(x => `<p>${x}</p>`).join('');
    return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>Kody QR aplikacji GK</title><style>
      @page { size: A4; margin: 12mm; }
      body { margin: 0; font-family: "Segoe UI", Arial, sans-serif; color: #111; background: #fff; }
      .arkusz { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; }
      .karta { display: grid; grid-template-rows: auto 1fr; justify-items: center; gap: 3mm; padding: 5mm; border: .3mm dashed #888;
               break-inside: avoid; page-break-inside: avoid; text-align: center; }
      .qr svg { display: block; width: 55mm; height: 55mm; }
      h2 { margin: 0 0 2mm; font-size: 16pt; }
      p { margin: 0 0 1.5mm; font-size: 9pt; line-height: 1.3; }
      .uwaga { font-weight: 700; }
      .adres { font-family: Consolas, monospace; font-size: 7.5pt; overflow-wrap: anywhere; color: #444; }
      .stopka { margin-top: 5mm; color: #444; }
    </style></head><body><div class="arkusz">${karty}</div>${stopka ? `<div class="stopka">${stopka}</div>` : ''}</body></html>`;
  }

  /* Aplikacje bez kodu QR (czysta funkcja — testy: reduktor-testy.js): komputer — GK Czytnik; niedziala — program
     w biurze (GK Szkolenia, GK Wycena) wyłączony albo aplikacji jeszcze nie ma na GitHub Pages. */
  function bezKodu(wiersze) {
    const lista = (wiersze || []).filter(a => a && !a.adres);
    return { komputer: lista.filter(a => a.komputer).map(a => a.nazwa), niedziala: lista.filter(a => !a.komputer).map(a => a.nazwa) };
  }

  /* Druk kodów aplikacji konta (okno „Kody QR aplikacji”, Panel → Administracja → Ustawienia i Panel → Więcej → Kody QR):
     lista z huba według ról — kierownik zakładu i administrator dostają każdą aplikację GK, nie tylko cztery aplikacje
     hali. kod — tylko ta jedna aplikacja (właściciel 2026-10-20: „każdy kod QR osobno, jak i wszystkie zbiorczo”); bez
     kodu — wszystkie, z listą tych bez kodu na dole. Zwraca bezKodu. */
  async function drukujKodyAplikacji(hala, kod) {
    let w = wierszeAplikacji((await hala.aplikacje()).aplikacje);
    if (kod) w = w.filter(a => a.kod === kod && a.adres);
    if (!w.some(a => a.adres)) throw new Error(kod ? 'Ta aplikacja nie ma jeszcze adresu — najpierw „Wyślij aplikacje na GitHub”.'
      : 'Żadna aplikacja nie ma jeszcze adresu — najpierw „Wyślij aplikacje na GitHub”.');
    await drukujKody(w);
    return bezKodu(w);
  }
  /* Arkusz kodów z gotowych wierszy (wierszeAplikacji) — koder wczytany na żądanie, druk w ukrytej ramce. */
  async function drukujKody(wiersze) {
    const ZX = await wczytajZXing();
    drukujArkusz(arkuszKodow(wiersze, t => svgQR(t, ZX)));
  }

  /* Druk arkusza w ukrytej ramce — działa w każdej aplikacji GK bez jej własnego CSS druku (okno Moje konto jest wspólne).
     Tym samym drukuje etykiety QR Panel (PanelEtykiety.drukuj) — jeden sposób druku kodów w całym systemie. */
  function drukujArkusz(html) {
    const ramka = document.createElement('iframe');
    ramka.setAttribute('aria-hidden', 'true');
    ramka.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    const sprzatnij = () => setTimeout(() => ramka.remove(), 1000);
    ramka.onload = () => {
      const w = ramka.contentWindow;
      w.addEventListener('afterprint', sprzatnij);
      w.focus();
      w.print();
      setTimeout(() => { if (ramka.isConnected) ramka.remove(); }, 120000);   // przeglądarka bez afterprint
    };
    ramka.srcdoc = html;
    document.body.appendChild(ramka);
  }
  async function aplikacjeNaTelefon(hala, opcje) {
    let d = document.getElementById('hala-okno-aplikacji');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'hala-okno-aplikacji';
      d.className = 'hala-okno hala-moje-konto hala-aplikacje-telefon';
      d.setAttribute('aria-labelledby', 'hala-okno-aplikacji-tytul');
      document.body.appendChild(d);
    }
    d.innerHTML = `<form method="dialog"><h2 id="hala-okno-aplikacji-tytul">${ikonaKonta('telefon', 22)}Kody QR aplikacji</h2>
      <p class="hala-okno-opis">Zeskanuj kod aparatem telefonu, otwórz stronę i dodaj ją do ekranu głównego. GK Produkcja, GK Strefa Płyt
        i GK Flota — konto GK (imię i nazwisko i hasło); inne logowanie jest opisane przy aplikacji.</p>
      <div class="hala-aplikacje-lista" data-lista><p class="hala-okno-opis">Wczytuję…</p></div>
      <div class="hala-okno-przyciski"><button type="button" data-drukuj-wszystkie hidden>${ikonaKonta('drukuj')}Drukuj wszystkie</button>
        <button type="button" data-zamknij>Zamknij</button></div></form>`;   /* Zamknij zawsze obrysowany (STYL-GK §3) */
    d.querySelector('[data-zamknij]').addEventListener('click', () => d.close());
    d.showModal();
    const el = d.querySelector('[data-lista]');
    try {
      const w = wierszeAplikacji((await hala.aplikacje()).aplikacje);
      el.innerHTML = w.map((a, i) => `<figure class="hala-aplikacja">
          ${a.adres ? `<div class="hala-aplikacja-qr" data-qr="${esc(a.adres)}"></div>` : `<div class="hala-aplikacja-qr brak">${a.komputer ? ikonaKonta('komputer', 28) : '—'}</div>`}
          <figcaption><b>${esc(a.nazwa)}</b>
            ${a.adres ? `<a href="${esc(a.adres)}" target="_blank" rel="noopener">${esc(a.adres)}</a>` : ''}
            ${a.tylkoSiec ? '<span class="hala-konto-drobne">Tylko w firmowym wifi.</span>' : ''}
            ${a.opis ? `<span class="hala-konto-drobne">${esc(a.opis)}</span>` : ''}
            ${a.adres ? `<button type="button" class="hala-aplikacja-drukuj" data-drukuj="${i}">${ikonaKonta('drukuj')}Drukuj kod</button>` : ''}</figcaption></figure>`).join('')
        || '<p class="hala-okno-opis">To konto nie ma aplikacji na telefon.</p>';
      const pola = [...el.querySelectorAll('[data-qr]')];
      if (pola.length) {
        const ZX = await wczytajZXing();
        for (const p of pola) p.innerHTML = svgQR(p.dataset.qr, ZX);
        // D61: druk — jeden kod (przycisk przy aplikacji) albo wszystkie z adresem naraz.
        const drukuj = lista => drukujArkusz(arkuszKodow(lista, t => svgQR(t, ZX)));
        const wszystkie = d.querySelector('[data-drukuj-wszystkie]');
        wszystkie.hidden = false;
        wszystkie.addEventListener('click', () => drukuj(w));
        el.addEventListener('click', ev => {
          const b = ev.target.closest('[data-drukuj]');
          if (b) drukuj([w[+b.dataset.drukuj]]);
        });
      }
    } catch (e) {
      el.innerHTML = `<p class="hala-okno-blad">${esc(bezSieci(e) ? 'Lista aplikacji wymaga połączenia z serwerem.' : (e && e.message) || 'Nie udało się wczytać listy.')}</p>`;
    }
  }

  /* ---------------------------------------------------------------- Powiadomienia w „Moje konto” (STYL-GK §3, runda 2)

     Jedna sekcja w Panelu i w Liderze — ten sam wygląd i te same słowa: legenda „Powiadomienia”, zdanie, o czym, i
     jeden przycisk „Włącz powiadomienia” albo stan „Włączone…”. „Zablokowane…” zwykłym tekstem 14 px w kolorze
     ostrzeżenia (--uwaga), bez natywnego checkboxa i bez drugiego nagłówka.
       HalaKonto.powiadomienia(el, hala, { opis: 'O czym…', lokalne: true, komunikat })
     lokalne — aplikacja sama pokazuje powiadomienia przy otwartej karcie (Lider), więc tam, gdzie push nie działa
     (http, iPhone poza ekranem początkowym), zgoda przeglądarki i tak się przydaje. Panel tego nie robi (kafelek
     „Zlecenia po terminie” świeci) — tam mówimy wprost, że tutaj nie działa. */

  /* Treść stanu (czysta funkcja — testy: reduktor-testy.js). stan: hala.push.stan(); zgoda: Notification.permission
     tylko w bezpiecznym kontekście (pod http://192.168… przeglądarka zgłasza „denied”, choć nikt niczego nie zablokował). */
  function trescPowiadomien({ stan, zgoda, lokalne }) {
    const ok = t => `<p class="hala-push-ok">${t}</p>`;
    // P26 (audyt Panelu 2026-12-10): przyciski powiadomień obrysowane — w Moje konto nie ma przycisku głównego (od 12.12 także „Wyloguj” jest zwykły).
    const przycisk = (co, t) => `<button type="button" data-push="${co}">${t}</button>`;
    const zablokowane = '<p class="hala-push-uwaga">Zablokowane — zezwól na powiadomienia w ustawieniach przeglądarki dla tej strony.</p>';
    const https = 'potrzebny adres https, a na iPhonie aplikacja dodana do ekranu początkowego (iOS 16.4+).';
    if (stan === 'wlaczone') return ok('Włączone — także przy zamkniętej aplikacji') + przycisk('wylacz', 'Wyłącz');
    if (stan === 'zablokowane' || (lokalne && zgoda === 'denied')) return zablokowane;
    if (stan === 'wylaczone') return lokalne && zgoda === 'granted'
      ? ok('Włączone, gdy aplikacja jest otwarta') + przycisk('wlacz', 'Włącz też przy zamkniętej aplikacji')
      : przycisk('wlacz', 'Włącz powiadomienia');
    if (!lokalne) return `<p class="hala-konto-drobne">Niedostępne tutaj: ${https}</p>`;
    return (zgoda === 'granted' ? ok('Włączone, gdy aplikacja jest otwarta') : zgoda === 'default' ? przycisk('zgoda', 'Włącz powiadomienia') : '')
      + `<p class="hala-konto-drobne">Przy zamkniętej aplikacji: ${https}</p>`;
  }

  /* Stan i przycisk powiadomień systemowych w miejscu `miejsce` ([data-push-stan]) — okno dzwonka i dawna sekcja. */
  async function podlaczPush(miejsce, hala, o) {
    if (!miejsce) return;
    const powiedz = (t, r) => { if (o.komunikat) o.komunikat(t, r); };
    const rysuj = async () => {
      let stan = 'niedostepne';
      try { stan = await hala.push.stan(); } catch (e) { /* stara przeglądarka — jak niedostępne */ }
      const zgoda = 'Notification' in global && global.isSecureContext ? global.Notification.permission : 'brak';
      miejsce.innerHTML = trescPowiadomien({ stan, zgoda, lokalne: o.lokalne });
      const b = miejsce.querySelector('[data-push]');
      if (b) b.addEventListener('click', async () => {
        b.disabled = true;
        try {
          if (b.dataset.push === 'zgoda') await global.Notification.requestPermission();
          else {
            await hala.push[b.dataset.push]();
            powiedz(b.dataset.push === 'wlacz' ? 'Powiadomienia włączone' : 'Powiadomienia wyłączone', 'ok');
          }
        } catch (e) { powiedz((e && e.message) || 'Nie udało się. Spróbuj jeszcze raz.', 'blad'); }
        rysuj();
      });
    };
    await rysuj();
  }

  /* Dawna sekcja „Powiadomienia” (do 2026-12-10 w „Moje konto”) — zostaje dla zgodności; aplikacje hali używają oknoPowiadomien. */
  async function powiadomienia(el, hala, opcje) {
    if (!el) return;
    const o = Object.assign({ opis: '', lokalne: false, komunikat: null }, opcje || {});
    const dzwieki = o.dzwieki !== false && !!(global.HalaDzwieki && global.HalaDzwieki.sprawdz);
    el.innerHTML = `<fieldset class="hala-konto-push"><legend>Powiadomienia</legend>
        ${o.opis ? `<p class="hala-konto-drobne">${esc(o.opis)}</p>` : ''}<div data-push-stan></div>
        ${dzwieki ? `<button type="button" data-test-dzwieku>${ikonaKonta('glos')}Sprawdź dźwięki</button>` : ''}</fieldset>`;
    const test = el.querySelector('[data-test-dzwieku]');
    if (test) test.addEventListener('click', () => global.HalaDzwieki.sprawdz());
    await podlaczPush(el.querySelector('[data-push-stan]'), hala, o);
  }

  /* ---------------------------------------------------------------- Okno dzwonka „Powiadomienia” (właściciel 2026-12-10)

     Dzwonek w nagłówku (podpis „Powiadomienia”) otwiera okno: na górze lista powiadomień z ostatnich 3 dni (to, co aplikacja
     pokazała jako komunikat albo powiadomienie systemowe: nowa awaria, pilne i nowe zadanie, zwrot, pilne BHP), na dole ustawienia —
     włączenie powiadomień, powiadomienia przy zamkniętej aplikacji (push) i dźwięki. Dawniej to wszystko było w „Moje konto”.
     Lista leży w pamięci tej przeglądarki, osobno dla każdej osoby (NOWY klucz hala.<app>.powiadomienia.<id osoby>; nic na serwerze).
       HalaKonto.dodajPowiadomienie(hala, { klucz, rodzaj: 'awaria'|'zlecenie'|'bhp', tytul, tresc, adres, pilne })
       HalaKonto.oknoPowiadomien(hala, { opis, lokalne, push, dzwiek: { wlaczony(), ustaw(bool) } | null, komunikat, idz(wpis) })
       HalaKonto.dzwonek(przycisk, hala)   // podpis „Powiadomienia” i liczba nowych na dzwonku */
  const DNI_POWIADOMIEN = 3, MAKS_POWIADOMIEN = 30;
  const IKONY_POWIADOMIEN = { awaria: 'awaria', zlecenie: 'zlecenia', bhp: 'ratunek' };

  // Klucz „hala.<app>.powiadomienia.<osoba>” (D33: na Pages tylko klucze hala.…) — przedrostek stoi jawnie przy getItem/setItem (t_dostep).
  const kluczPowiadomien = hala => ((hala && hala.aplikacja) || 'x') + '.powiadomienia.' + ((hala && hala.pracownik && hala.pracownik.id) || '-');
  function czytajPowiadomienia(hala) { try { return global.localStorage.getItem('hala.' + kluczPowiadomien(hala)); } catch (e) { return null; } }
  function zapiszPowiadomienia(hala, w) { try { global.localStorage.setItem('hala.' + kluczPowiadomien(hala), w); return true; } catch (e) { return false; } }

  /* Czyste funkcje dziennika (testy: reduktor-testy.js). stan = {lista: [{klucz, rodzaj, tytul, tresc, adres, pilne, czas}], przeczytane: ms}.
     Nowy wpis na górę; ten sam klucz drugi raz nic nie dopisuje; starsze niż 3 dni i ponad 30 wypadają. */
  function dopiszPowiadomienie(stan, wpis, teraz) {
    const s = stan && Array.isArray(stan.lista) ? stan : { lista: [], przeczytane: 0 };
    const granica = teraz - DNI_POWIADOMIEN * 86400000;
    const lista = s.lista.filter(w => w && w.czas >= granica);
    if (!wpis || !wpis.tytul || (wpis.klucz && lista.some(w => w.klucz === wpis.klucz))) return { lista, przeczytane: s.przeczytane || 0 };
    const nowy = { klucz: String(wpis.klucz || `${wpis.rodzaj || ''}|${wpis.tytul}|${teraz}`), rodzaj: wpis.rodzaj || 'info',
                   tytul: String(wpis.tytul), tresc: wpis.tresc ? String(wpis.tresc) : '', adres: wpis.adres || '', pilne: !!wpis.pilne, czas: teraz };
    return { lista: [nowy, ...lista].slice(0, MAKS_POWIADOMIEN), przeczytane: s.przeczytane || 0 };
  }
  function nowychPowiadomien(stan, teraz) {
    const granica = teraz - DNI_POWIADOMIEN * 86400000, od = (stan && stan.przeczytane) || 0;
    return ((stan && stan.lista) || []).filter(w => w && w.czas >= granica && w.czas > od).length;
  }
  function trescListyPowiadomien(stan, teraz) {
    const granica = teraz - DNI_POWIADOMIEN * 86400000, od = (stan && stan.przeczytane) || 0;
    const lista = ((stan && stan.lista) || []).filter(w => w && w.czas >= granica);
    if (!lista.length) return '<p class="hala-konto-drobne hala-powiadomienia-pusto">Brak powiadomień z ostatnich 3 dni.</p>';
    return `<ul class="hala-powiadomienia">${lista.map((w, i) => `<li><button type="button" class="hala-powiadomienie${w.czas > od ? ' nowe' : ''}${w.pilne ? ' pilne' : ''}" data-wpis="${i}">
        ${ikonaKonta(IKONY_POWIADOMIEN[w.rodzaj] || 'info', 18)}<span class="hala-powiadomienie-tekst"><b>${esc(w.tytul)}</b>${w.tresc ? `<span>${esc(w.tresc)}</span>` : ''}</span>
        <time>${esc(czasPowiadomienia(w.czas, teraz))}</time></button></li>`).join('')}</ul>`;
  }
  // STYL-GK §1d.6 (przegląd spójności 22.12, jak okno „Powiadomienia” GK Strefa Płyt): także wpis z dzisiaj ma pełną datę i godzinę
  // („22.12.2026 01:01”), nie samą godzinę — Hala.dataGodzina, czas zakładu. Bez hala.js (testy) — dawny krótki zapis.
  function czasPowiadomienia(czas, teraz) {
    const H = global.Hala;
    return H && typeof H.dataGodzina === 'function' ? H.dataGodzina(czas, teraz) : opisSynchronizacji(czas, teraz);
  }

  function stanPowiadomien(hala) {
    try { return JSON.parse(czytajPowiadomienia(hala) || 'null') || { lista: [], przeczytane: 0 }; } catch (e) { return { lista: [], przeczytane: 0 }; }
  }
  const teraz = hala => (hala && hala.teraz ? hala.teraz() : Date.now());
  const odswiezDzwonki = () => { try { global.dispatchEvent(new global.Event('hala-powiadomienia')); } catch (e) { /* stara przeglądarka */ } };

  function dodajPowiadomienie(hala, wpis) {
    if (!hala || !hala.pracownik) return;
    // Monitor w biurze (samo konto ekranu) nie ma okna powiadomień — dzwonek tylko przełącza dźwięk; listy mu nie zbieramy.
    const role = hala.pracownik.role || [];
    if (role.length === 1 && role[0] === 'ekran') return;
    const przed = stanPowiadomien(hala);
    const po = dopiszPowiadomienie(przed, wpis, teraz(hala));
    zapiszPowiadomienia(hala, JSON.stringify(po));
    if (po.lista.length !== przed.lista.length || (po.lista[0] || {}).klucz !== (przed.lista[0] || {}).klucz) odswiezDzwonki();
  }
  function oznaczPrzeczytane(hala) {
    const s = stanPowiadomien(hala);
    s.przeczytane = teraz(hala);
    zapiszPowiadomienia(hala, JSON.stringify(s));
    odswiezDzwonki();
  }

  /* Dzwonek w nagłówku: ikona (rysuje ją aplikacja albo naglowek.js w .nag-ikona), podpis „Powiadomienia” i liczba nowych. */
  function dzwonek(b, hala) {
    if (!b) return;
    if (!b.querySelector('.nag-ikona')) {
      const ik = document.createElement('span');
      ik.className = 'nag-ikona';
      while (b.firstChild) ik.appendChild(b.firstChild);
      b.appendChild(ik);
    }
    if (!b.querySelector('.nag-podpis')) b.insertAdjacentHTML('beforeend', '<span class="nag-podpis">Powiadomienia</span><span class="nag-liczba" hidden></span>');
    b.classList.add('nag-z-podpisem');
    const liczba = b.querySelector('.nag-liczba');
    const rysuj = () => {
      const n = hala && hala.pracownik ? nowychPowiadomien(stanPowiadomien(hala), teraz(hala)) : 0;
      liczba.textContent = n > 9 ? '9+' : String(n);
      liczba.hidden = !n;
    };
    if (!b.dataset.dzwonekPodpiety) {
      b.dataset.dzwonekPodpiety = '1';
      global.addEventListener('hala-powiadomienia', rysuj);
      global.addEventListener('storage', ev => { if (!ev.key || ev.key === 'hala.' + kluczPowiadomien(hala)) rysuj(); });
      if (hala && hala.na) hala.na('sesja', rysuj);
    }
    rysuj();
  }

  /* Okno dzwonka. o.push — sekcja powiadomień systemowych (nie dla konta ekranu); o.lokalne — aplikacja sama pokazuje
     powiadomienia przy otwartej karcie (Lider, UR); o.dzwiek — przełącznik dźwięku (tylko Panel; Lider, UR i KJ słyszą
     zawsze — D55); o.idz(wpis) — przejście do ekranu wpisu (domyślnie location.hash = wpis.adres). */
  async function oknoPowiadomien(hala, opcje) {
    const o = Object.assign({ opis: '', lokalne: false, push: true, dzwiek: null, komunikat: null, idz: null }, opcje || {});
    const p = hala.pracownik || {};
    if ((p.role || []).length === 1 && p.role[0] === 'ekran') o.push = false;
    let d = document.getElementById('hala-okno-powiadomien');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'hala-okno-powiadomien';
      d.className = 'hala-okno hala-moje-konto hala-okno-powiadomien';
      d.setAttribute('aria-labelledby', 'hala-okno-powiadomien-tytul');
      document.body.appendChild(d);
    }
    const stan = stanPowiadomien(hala), t = teraz(hala);
    const dzwieki = !!(global.HalaDzwieki && global.HalaDzwieki.sprawdz);
    d.innerHTML = `<form method="dialog">
        <h2 id="hala-okno-powiadomien-tytul">Powiadomienia</h2>
        <div class="hala-powiadomienia-lista" data-lista>${trescListyPowiadomien(stan, t)}</div>
        <fieldset class="hala-konto-push"><legend>Ustawienia</legend>
          ${o.push ? `<div class="hala-ustawienie"><b>Powiadomienia</b>${o.opis ? `<p class="hala-konto-drobne">${esc(o.opis)}</p>` : ''}<div data-push-stan></div></div>` : ''}
          <div class="hala-ustawienie" data-dzwieki><b>Dźwięki</b><div data-dzwiek-stan></div>
            ${dzwieki ? `<button type="button" data-test-dzwieku>${ikonaKonta('glos')}Sprawdź dźwięki</button>` : ''}</div>
        </fieldset>
        <div class="hala-okno-przyciski"><button type="button" data-zamknij>Zamknij</button></div>
      </form>`;
    const lista = (stan.lista || []).filter(w => w && w.czas >= t - DNI_POWIADOMIEN * 86400000);
    d.querySelector('[data-lista]').addEventListener('click', ev => {
      const b = ev.target.closest('[data-wpis]');
      const w = b && lista[+b.dataset.wpis];
      if (!w) return;
      d.close();
      if (typeof o.idz === 'function') o.idz(w);
      else if (w.adres) global.location.hash = w.adres;
    });
    const rysujDzwiek = () => {
      const el = d.querySelector('[data-dzwiek-stan]');
      if (o.dzwiek) {
        const wl = !!o.dzwiek.wlaczony();
        el.innerHTML = `<p class="${wl ? 'hala-push-ok' : 'hala-push-uwaga'}">${wl ? 'Włączone — awaria, pilne zadanie, alert jakości' : 'Wyłączone — nie usłyszysz awarii ani pilnych zadań'}</p>
          <button type="button" data-dzwiek-przelacz>${wl ? 'Wyłącz dźwięki' : 'Włącz dźwięki'}</button>`;
        el.querySelector('[data-dzwiek-przelacz]').addEventListener('click', () => { o.dzwiek.ustaw(!wl); rysujDzwiek(); });
      } else {
        el.innerHTML = '<p class="hala-konto-drobne">Zawsze włączone w tej aplikacji — awarie i pilne zadania słychać i czuć (wibracja).</p>';
      }
    };
    rysujDzwiek();
    const test = d.querySelector('[data-test-dzwieku]');
    if (test) test.addEventListener('click', () => global.HalaDzwieki.sprawdz());
    d.querySelector('[data-zamknij]').addEventListener('click', () => d.close());
    if (!d.open) d.showModal();
    // Otwarcie okna = przeczytane (liczba na dzwonku znika; wpisy zostają do wglądu przez 3 dni).
    oznaczPrzeczytane(hala);
    if (o.push) await podlaczPush(d.querySelector('[data-push-stan]'), hala, o);
    return d;
  }

  /* ---------------------------------------------------------------- Żółty pasek „Czeka na wysłanie” (właściciel 2026-12-10)

     Zamiast „Dane w tym urządzeniu” w koncie: pod nagłówkiem, TYLKO gdy coś czeka — liczba moich zapisów z „Wyślij”, zapisy innych
     osób na tym urządzeniu (D78, z „Wyślij” dla uprawnionych), niewysłane (odrzucone) i kiedy ostatnio odświeżono. Przy zerze nic.
     Ta sama treść jest w Ustawienia → Moje konto (sekcjaKonta), też tylko gdy coś czeka.
       HalaKonto.pasekCzeka(hala, { komunikat, odrzucone: () => … })   // raz po starcie aplikacji */
  function trescPaskaCzeka(dane) {
    const d = dane || {};
    // Właściciel 2026-12-14: bez „Nie wysłane: N” — odrzuconych zapisów pasek nie liczy (pola zOdrzuconymi/odrzucone są pomijane).
    const moje = Number(d.czeka) || 0, odrz = 0;
    const cudze = trescCudzych(d.cudzeLista, d.komputer);
    if (!moje && !cudze && !odrz) return '';
    return `${ikonaKonta('klepsydra', 18)}<span class="hala-czeka-tekst">${moje ? `<b data-kolejka>Czeka na wysłanie: ${moje}</b>` : ''}
        ${d.synchronizacja ? `<span class="hala-czeka-drobne" data-synchronizacja>ostatnio odświeżone ${esc(d.synchronizacja)}</span>` : ''}</span>
      ${moje ? '<button type="button" class="maly" data-wyslij>Wyślij</button>' : ''}
      ${odrz ? `<button type="button" class="maly" data-odrzucone>Nie wysłane: ${odrz}</button>` : ''}
      ${cudze}`;
  }

  function pasekCzeka(hala, opcje) {
    const naglowek = document.querySelector('.hala-uklad > .naglowek');
    if (!naglowek || document.getElementById('hala-czeka')) return null;
    const el = document.createElement('div');
    el.id = 'hala-czeka';
    el.className = 'hala-czeka';
    el.setAttribute('role', 'status');
    el.hidden = true;
    naglowek.after(el);
    const c = podlaczCzeka(el, hala, opcje);
    return { odswiez: c.odswiez };
  }

  /* Treść „Czeka na wysłanie” w el (żółty pasek i Moje konto w Ustawieniach): rysuje, obsługuje „Wyślij” / „Nie wysłane” / cudze zapisy
     i słucha zdarzeń huba. Zwraca { odswiez, odepnij } — odepnij zdejmuje słuchaczy (Moje konto rysuje się od nowa z ekranem);
     element usunięty ze strony odpina się sam przy następnym zdarzeniu. */
  function podlaczCzeka(el, hala, opcje) {
    const o = Object.assign({ komunikat: null, odrzucone: null }, opcje || {});
    const powiedz = (t, r) => { if (o.komunikat) o.komunikat(t, r); };
    let odrzucone = 0, wToku = false;
    const odpiecia = [];
    const odepnij = () => { while (odpiecia.length) { const f = odpiecia.pop(); if (typeof f === 'function') f(); } };
    const rysuj = () => {
      if (!el.isConnected && odpiecia.length) { odepnij(); return; }
      if (!hala.zalogowany || !hala.zalogowany()) { el.hidden = true; el.innerHTML = ''; return; }
      const k = hala.stanKolejki ? hala.stanKolejki() : { moje: 0 };
      const html = trescPaskaCzeka({ czeka: k.moje || 0, cudzeLista: hala.cudzeZapisy ? hala.cudzeZapisy() : [], odrzucone,
                                     zOdrzuconymi: typeof o.odrzucone === 'function', komputer: naKomputerze(),
                                     synchronizacja: opisSynchronizacji((hala.polaczenie || {}).ostatniaSynchronizacja, teraz(hala)) });
      if (el.dataset.tresc !== html) { el.innerHTML = html; el.dataset.tresc = html; }
      el.hidden = !html;
    };
    const liczOdrzucone = async () => {
      try { odrzucone = hala.odrzucone ? (await hala.odrzucone()).length : 0; } catch (e) { odrzucone = 0; }
      rysuj();
    };
    el.addEventListener('click', async ev => {
      const b = ev.target.closest('button');
      if (!b || wToku) return;
      if (b.hasAttribute('data-odrzucone')) { o.odrzucone(); return; }
      wToku = true; b.disabled = true;
      try {
        if (b.hasAttribute('data-wyslij')) {
          await hala.synchronizuj();
          const zostalo = (hala.stanKolejki().moje || 0);
          powiedz(zostalo ? `Jeszcze czeka: ${zostalo} — wyśle się, gdy wróci połączenie.` : 'Wysłane.', zostalo ? 'uwaga' : 'ok');
        } else if (b.dataset.wyslijCudze) {
          // D78: „Wyślij” zapisy innej osoby (w jej imieniu — hub zapisze, kto przekazał).
          const w = await hala.wyslijCudze(b.dataset.wyslijCudze);
          // 14.12: bez „nie przyjęte: N” — o odrzuconych zapisach innej osoby nikt nie jest informowany (cicha karta w Panelu).
          powiedz(`Wysłane: ${w.wyslane}`, 'ok');
        }
      } catch (e) {
        powiedz(e && e.kod ? e.message : 'Brak połączenia z serwerem — spróbuj, gdy wróci sieć.', 'blad');
      } finally {
        wToku = false;
        el.dataset.tresc = '';
        rysuj();
      }
    });
    for (const zd of ['kolejka', 'polaczenie', 'sesja']) odpiecia.push(hala.na(zd, rysuj));
    odpiecia.push(hala.na('odrzucone', liczOdrzucone));
    odpiecia.push(hala.na('sesja', liczOdrzucone));
    liczOdrzucone();
    return { odswiez: () => { liczOdrzucone(); }, odepnij };
  }

  /* ---------------------------------------------------------------- Instrukcja i wersja (właściciel 2026-12-10)

     Komputer: dół menu bocznego — „Instrukcja”, pod nią „Wyloguj” (decyzja właściciela 10.12: jednakowo we wszystkich aplikacjach), pod
     nim wersja małym szarym tekstem (pełna w podpowiedzi). Wyloguj jest w index.html (#menu-wyloguj, kanoniczna ikona — STYL-GK §3);
     gdy go nie ma, a aplikacja poda opcje.wyloguj, stopka go dorysuje.
     Telefon: ten sam blok na dole „Więcej” (Panel, Lider, UR, KJ).
       HalaKonto.stopkaMenu(hala, { aplikacja, instrukcja: 'instrukcja.html', wyloguj })
       HalaKonto.stopkaWiecej(el, hala, { aplikacja, instrukcja, kody: true, lista })   // kody — „Kody QR aplikacji” (dawniej w koncie) */
  function stopkaMenu(hala, opcje) {
    const o = Object.assign({ aplikacja: hala && hala.aplikacja, instrukcja: null, wyloguj: null }, opcje || {});
    const stopka = document.querySelector('.hala-menu-stopka');
    if (!stopka || stopka.querySelector('.hala-menu-wersja')) return;
    if (!stopka.querySelector('#menu-wyloguj') && typeof o.wyloguj === 'function') {
      const b = document.createElement('button');
      b.type = 'button';
      b.id = 'menu-wyloguj';
      b.innerHTML = `<span class="ikona" aria-hidden="true">${global.GKIkony ? global.GKIkony.html('wyloguj', 20) : ''}</span><span>Wyloguj</span>`;
      b.addEventListener('click', () => o.wyloguj());
      stopka.prepend(b);
    }
    if (o.instrukcja) {
      const a = document.createElement('a');
      a.className = 'hala-menu-instrukcja';
      a.id = 'menu-instrukcja';
      a.href = o.instrukcja; a.target = '_blank'; a.rel = 'noopener';
      a.innerHTML = `<span class="ikona" aria-hidden="true">${global.GKIkony ? global.GKIkony.html('notatka', 20) : ''}</span><span>Instrukcja</span>`;
      stopka.prepend(a);
    }
    const w = document.createElement('p');
    w.className = 'hala-menu-wersja';
    stopka.append(w);
    if (global.HalaAktualizacja) global.HalaAktualizacja.wpiszWersje(w, o.aplikacja, hala);   // 22.12: data wydania serwera
    // 16.12.2026: okno „Co nowego” raz po wydaniu i role dla Instrukcji zależnej od uprawnień (gk-instrukcja.js).
    if (global.GKCoNowego && o.instrukcja) global.GKCoNowego.zHala(hala, { aplikacja: o.aplikacja, instrukcja: o.instrukcja });
  }

  /* Przegląd spójności 10.12 (właściciel): „Kody QR aplikacji” i „Instrukcja” to zwykłe pozycje listy — ten sam znacznik i klasa co sąsiednie
     pozycje „Więcej” (GK Produkcja `.menu-wiecej`, UR/KJ `.menu .przycisk`) albo listy Administracji Panelu (`admin-drzwi-przycisk`), ikona
     20 px z lewej. opcje.lista — element listy, do którego dopisać pozycje (aplikacja woła stopkę PO dodaniu ikon swoim pozycjom);
     opcje.klasa — klasa pozycji (domyślnie „przycisk”), opcje.ikona — rozmiar ikony jak u sąsiadów (20; Panel 16). Pod listą zostaje sama wersja. Bez listy — pozycje w elemencie stopki.
     Przegląd Panelu GK 15.12 (B5): na komputerze (≥ 821 px) „Instrukcja” i wersja stoją już na dole menu bocznego (stopkaMenu) — w „Więcej”
     są tylko na telefonie (.tylko-telefon z hala.css), żeby na ekranie nie było dwóch Instrukcji i dwóch wersji. */
  function stopkaWiecej(el, hala, opcje) {
    if (!el) return;
    const o = Object.assign({ aplikacja: hala && hala.aplikacja, instrukcja: null, kody: false, lista: null, klasa: 'przycisk', ikona: 20 }, opcje || {});
    const lista = o.lista || el;
    el.classList.add('hala-wiecej-stopka');
    for (const x of lista.querySelectorAll('[data-pozycja-stopki]')) x.remove();
    // 21.12 (właściciel): na komputerze Kody QR są tylko w Ustawieniach (pozycja pod Moje konto — ekranUstawien { kody }), tu tylko telefon.
    const kody = o.kody ? `<button type="button" class="${esc(o.klasa)} tylko-telefon" data-aplikacje data-pozycja-stopki>${ikonaKonta('telefon', o.ikona)}Kody QR aplikacji</button>` : '';
    const instr = o.instrukcja ? `<a class="${esc(o.klasa)} tylko-telefon" href="${esc(o.instrukcja)}" target="_blank" rel="noopener" data-instrukcja data-pozycja-stopki>${ikonaKonta('notatka', o.ikona)}Instrukcja</a>` : '';
    el.innerHTML = '<p class="hala-menu-wersja tylko-telefon" data-wersja></p>';
    if (lista === el) el.insertAdjacentHTML('afterbegin', kody + instr);
    else {
      // 21.12 (właściciel): „Kody QR aplikacji” na samej górze listy „Więcej” (na wierzchu), Ustawienia (ostatnia pozycja modułu) na dole,
      // pod nimi tylko Instrukcja.
      lista.insertAdjacentHTML('afterbegin', kody);
      lista.insertAdjacentHTML('beforeend', instr);
    }
    const b = lista.querySelector('[data-aplikacje]');
    if (b) b.addEventListener('click', () => aplikacjeNaTelefon(hala, o));
    if (global.HalaAktualizacja) global.HalaAktualizacja.wpiszWersje(el.querySelector('[data-wersja]'), o.aplikacja, hala);
  }

  global.HalaKonto = { komunikatWejscia, pilnujWejscia, aplikacjeNaTelefon, wierszeAplikacji, arkuszKodow, bezKodu, drukujKodyAplikacji, drukujKody, drukujArkusz, wczytajZXing, svgQR, zmienHaslo, ustawKonto, zaloguj, poleLogowania, przycisk, bledyHasla, trescUstawienia,
                       bezSieci, mojeKonto, personalizacja, trescPersonalizacji, trescWygladu, przyciskPersonalizacji, sekcjaKonta, trescSekcjiKonta, trescRoliKonta, roleKontaZKontraktu, ekranUstawien, ekranKonta,
                       opisSynchronizacji, trescCudzych, IKONA_KONTA, powiadomienia, trescPowiadomien, ETYKIETY,
                       synchronizujWyglad, wyslijWyglad, pilnujWygladu,
                       oknoPowiadomien, dzwonek, dodajPowiadomienie, oznaczPrzeczytane, dopiszPowiadomienie, nowychPowiadomien, trescListyPowiadomien,
                       pasekCzeka, trescPaskaCzeka, stopkaMenu, stopkaWiecej };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.HalaKonto;
})(typeof window !== 'undefined' ? window : globalThis);
