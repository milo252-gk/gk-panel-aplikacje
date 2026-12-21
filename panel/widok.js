/* Panel Zarządczy GK — co pokazać (bez rysowania).

   Czyste funkcje: dostają obiekty ze stanu huba (hala.obiekty…), słowniki i
   „teraz”, a oddają gotowe wiersze do narysowania. Nie dotykają DOM ani sieci,
   więc testy (panel/testy/widok-testy.js) liczą je w Node dokładnie tak, jak
   liczy je ekran w biurze.

   Wszystkie reguły, które dzielimy z innymi aplikacjami (kolor checklisty,
   przestój, zmiany, czas zakładu), bierzemy z Hala.* — Panel nie może liczyć
   „po swojemu”, bo kierownik porównuje go z telefonem lidera i mechanika.    */

(function (global) {
  'use strict';

  const H = () => global.Hala;
  const MIN = 60000;

  const ktoPracowal = d => H().ktoPracowal(d);      // jedna osoba dla „Zlecenia na osobę” i „Wyniki” (reguła: Hala.ktoPracowal)
  const nazwaPracownika = (pracownicy, id) => {
    if (!id) return null;
    const p = (pracownicy || []).find(x => x.id === id);
    return p ? p.nazwa : id;
  };

  const liniePosortowane = slowniki =>
    Object.entries((slowniki && slowniki.linie) || {})
      .sort(([ka, a], [kb, b]) => ((a && a.kolejnosc) || 999) - ((b && b.kolejnosc) || 999) || ka.localeCompare(kb))
      .map(([kod, w]) => ({ kod, nazwa: (w && w.nazwa) || kod }));

  /* Test 1–9.12 (wózki, kontrakt 1.43.0): awaria wózka z GK Magazyn ma linię „magazyn” — to dział, nie linia ze słownika, więc
     Pulpit i Wskaźniki pokazywały surowy kod „magazyn”. Linia spoza słownika z nazwą działu dostaje tę nazwę („Magazyn”). */
  const NAZWY_LINII_DZIALOW = { magazyn: 'Magazyn' };
  const nazwaLinii = (slowniki, kod) => (((slowniki || {}).linie || {})[kod] || {}).nazwa || NAZWY_LINII_DZIALOW[kod] || kod || '—';
  /* D51: zakład z jedną (schowaną) linią „Hala” — jej nazwa przy awarii, raporcie czy osobie to szum („WT-02 · Hala”).
     Pusto, gdy linia jest jedna; nazwa, gdy w słowniku są dwie albo więcej (starsze dane, zakład testowy). */
  const liniaWidoczna = (slowniki, kod) => (wieleLinii(slowniki) ? nazwaLinii(slowniki, kod) : '');

  /* Godzina zakładu (Europe/Warsaw), niezależnie od strefy ustawionej w monitorze. */
  function godzina(chwila) {
    if (chwila === null || chwila === undefined || chwila === '') return '—';
    const ms = typeof chwila === 'number' ? chwila : Date.parse(chwila);
    if (isNaN(ms)) return '—';
    const l = H().lokalny(ms);
    return `${String(l.godz).padStart(2, '0')}:${String(l.min).padStart(2, '0')}`;
  }

  function dataKrotka(chwila) {
    const ms = typeof chwila === 'number' ? chwila : Date.parse(chwila);
    if (isNaN(ms)) return '—';
    return H().dataDnia(ms);   // §1d pkt 6 (właściciel 16.12): zawsze z rokiem — „16.12.2026”
  }

  /* „2026-09-25/III” → „25.09 · Zmiana III” (nazwa ze słownika zmian, gdy jest). */
  function opisZmiany(idZmiany, slowniki) {
    const m = /^(\d{4})-(\d{2})-(\d{2})\/(.+)$/.exec(idZmiany || '');
    if (!m) return idZmiany || '—';
    const z = ((slowniki || {}).zmiany || {})[m[4]];
    return `${m[3]}.${m[2]}.${m[1]} · ${(z && z.nazwa) || 'Zmiana ' + m[4]}`;
  }

  // ------------------------------------------------------------ obchody liderów

  /* Karta listy (Obchody na Pulpicie): kto ją wykonuje — Hala.wykonawcyListy (wspólne z GK Produkcja). Czerwony napis „Nie otwarta”
     tylko wtedy, gdy nikt nie otworzył zmiany, nie ma raportu i nie ma listy z napisem (właściciel 2026-11-24: imię nie jest alarmem). */
  function stanKafelkaCzerwony(k) {
    return !!(k && k.wirtualna && !k.zamknieta && !(k.wykonanie && k.wykonanie.tekst));
  }

  /* „Pilne od zespołu” (właściciel 2026-11-25): wpisy z „Pilne — powiadom kierownika” przy „Zrobione” zlecenia (pilne_wykonania);
     od 2026-12-09 bez checklist (dawniej też pozycje: wykonane[pozycja].pilne). Trwałe w zleceniu (nie znikają po potwierdzeniu — potwierdzenia nie ma), na Pulpicie
     z ostatnich 48 godzin, od najnowszego, najwyżej 20. Hub wysłał push; tu tylko wpis z notatką i zdjęciami. */
  const OKNO_PILNYCH_MS = 48 * 3600 * 1000;
  function pilneOdZespolu(w) {
    const teraz = w.teraz, nazwa = id => ((w.pracownicy || []).find(p => p && p.id === id) || {}).nazwa || id || '';
    const wyniki = [];
    // 1.42.0 (D4): kierownik działu (Lider Magazynu, Lider UR, Kierownik KJ) widzi tylko pilne z zleceń SWOJEGO działu — w.dzialy
    // to kody działów (null/brak = wszystkie: kierownik zakładu, Menedżer). Tak samo jak adresaci pusha po stronie huba.
    for (const z of (w.zlecenia || []).filter(x => !w.dzialy || w.dzialy.includes(((x && x.dane) || {}).dzial))) {
      const d = z.dane || {};
      // Właściciel 2026-12-09: checklisty nie trafiają do „Pilne od zespołu” — pracownicy zaznaczali „Pilne” przy zwykłym odhaczaniu pozycji
      // („Ok”, „Bez uwag”). Checklista = zlecenie z pozycjami (albo z odhaczonymi pozycjami w `wykonane`). Wpisy zostają w zleceniu (dowód),
      // tylko Pulpit ich nie pokazuje; telefon pola „Pilne” w checkliście już nie ma, hub nie dzwoni (wiadomosci_push).
      if ((d.pozycje || []).length || Object.keys(d.wykonane || {}).length) continue;
      const wpisy = [];
      if (d.pilne_wykonania) wpisy.push({ pozycja: '', nazwaPozycji: '', czas: d.czas_wykonania, autor: d.wykonal, uwagi: d.uwagi_wykonania || '', zdjecia: [].concat(d.zdjecia_wykonania || []) });
      for (const e of wpisy) {
        const ms = Date.parse(e.czas);
        if (!ms || teraz - ms > OKNO_PILNYCH_MS) continue;
        wyniki.push({ id: z.id, tytul: d.tytul || '', pozycja: e.pozycja, nazwaPozycji: e.nazwaPozycji, kto: nazwa(e.autor), czas: e.czas, ms,
                      uwagi: e.uwagi, zdjecia: e.zdjecia });
      }
    }
    return wyniki.sort((a, b) => b.ms - a.ms).slice(0, 20);
  }

  /* Właściciel 2026-12-07: „Ukryj” przy „Pilne od zespołu” chowało całą sekcję bez drogi powrotu. Teraz KAŻDA sekcja Pulpitu (Czeka na Ciebie,
     Pilne od zespołu, Aktualna zmiana, Zlecenia na tę zmianę, Awarie) ma „Ukryj” / „Pokaż”; ukryta zostawia nagłówek z liczbą.
     Wpis w pamięci: true = ukryta do „Pokaż”; liczba = czas (ms) najnowszego wpisu w chwili ukrycia (Pilne, Awarie) — nowszy wpis
     odsłania sekcję sam, żeby nowej awarii ani nowego pilnego nie przeoczyć. Brak wpisu = widoczna. */
  const SEKCJE_PULPITU = ['czeka', 'pilne', 'zmiana', 'zlecenia', 'awarie'];
  const SEKCJE_ODSLANIANE_NOWYM = ['pilne', 'awarie'];
  /* Recenzja kodu 7/8.12 (2): sam czas nie wystarczał — pilny albo awaria z czasem z telefonu STARSZYM niż zapamiętany (wpis z kolejki
     offline, zegar telefonu do tyłu) nie odsłaniał sekcji. Nowy zapis to { ms, idy } — idy wpisów widocznych w chwili ukrycia; sekcję
     odsłania nowszy czas ALBO id, którego wtedy nie było. Stary zapis (true, liczba) czytamy jak dotąd — klucz bez zmian. */
  const MAX_IDY_UKRYCIA = 300;
  function sekcjaUkryta(wpis, najnowszyMs, idyTeraz) {
    if (wpis === true) return true;
    if (wpis && typeof wpis === 'object' && Array.isArray(wpis.idy) && Number.isFinite(wpis.ms)) {
      if (Number(najnowszyMs) > wpis.ms) return false;
      const byly = new Set(wpis.idy.map(String));
      return !(idyTeraz || []).some(id => !byly.has(String(id)));
    }
    if (typeof wpis !== 'number' || !Number.isFinite(wpis)) return false;
    return !(Number(najnowszyMs) > wpis);
  }
  function wpisUkrycia(sekcja, najnowszyMs, idy) {
    if (!SEKCJE_ODSLANIANE_NOWYM.includes(sekcja)) return true;
    const ms = Number(najnowszyMs) || 0;
    return Array.isArray(idy) ? { ms, idy: idy.slice(0, MAX_IDY_UKRYCIA).map(String) } : ms;
  }
  const wykonanieListy = (lista, pracownicy) => H().wykonawcyListy(lista, pracownicy);

  /* Działy zaznaczone domyślnie w oknie „Nowa checklista” (kody z kontraktu: „Lider” i „Mistrzowie”). */
  const DZIALY_NOWEJ_CHECKLISTY = ['produkcja', 'mistrz'];

  /* Checklista mistrza zapisana z linią „każda linia osobno” daje N zleceń — zostawiamy jedną kopię (najniższy kod linii) na
     (zapisane, tytuł, wystąpienie). Zlecenia bez linii i innych działów bez zmian. Bliźniak: LiderWidok.bezKopiiLinii. */
  function bezKopiiLiniiMistrza(zlecenia) {
    const wybrane = new Map();
    const klucz = z => { const d = z.dane || {}; return d.dzial === 'mistrz' && d.linia && Array.isArray(d.pozycje) && d.pozycje.length
      ? `${d.stale || ''}|${d.tytul || ''}|${d.wystapienie || ''}` : null; };
    for (const z of zlecenia || []) {
      const k = klucz(z);
      if (k === null) continue;
      const poprzednie = wybrane.get(k);
      if (!poprzednie || String(z.dane.linia).localeCompare(String(poprzednie.dane.linia), 'pl') < 0) wybrane.set(k, z);
    }
    return (zlecenia || []).filter(z => { const k = klucz(z); return k === null || wybrane.get(k) === z; });
  }

  /* Obchody MISTRZA (właściciel 2026-11-16): jeden kafelek „Checklista mistrza” dla bieżącej zmiany, nad kafelkami liderów.
     Mistrz działa na cały zakład, więc lista to wszystkie zlecenia działu „mistrz” tej zmiany (checklistaZmiany bez linii).
     Kafelek ma ten sam kształt, kolory (kolorChecklisty) i pola co kafelek lidera (rysujKafelki). Brak zlecenia mistrza na
     tę zmianę → brak kafelka (zakład bez checklist mistrza nic nie widzi). Awarii i „Stoi” nie liczymy — to sprawa linii. */
  /* Działy z własną kartą obchodu na Pulpicie (właściciel 2026-11-18): dane-napędzane — karta pojawia się tylko, gdy dział ma na bieżącą
     zmianę zlecenia-checklisty (z pozycjami). Kolejność: mistrz, UR, KJ, brygadzista SP, potem karty lidera (linie). Dział „brygadzista-sp”
     (Strefa Płyt, aplikacja Lider) jest obsłużony po kodzie; musi go jeszcze mieć kontrakt/hub (stale.dzialy) — bez tego nie powstaną zlecenia. */
  const DZIALY_OBCHODOW = [['mistrz', 'Zadanie cykliczne Mistrza Produkcji GK', 'Mistrz Produkcji GK'], ['ur', 'Zadanie cykliczne UR', 'UR'], ['kj', 'Zadanie cykliczne KJ', 'KJ'],
                           ['brygadzista-sp', 'Zadanie cykliczne Lidera Produkcji SP', 'Lider Produkcji SP'], ['magazyn', 'Zadanie cykliczne Magazynu', 'Magazyn']];
  function obchodyMistrza(arg) { return obchodyDzialow(Object.assign({}, arg, { tylko: ['mistrz'] })); }
  /* Karty obchodów działów innych niż lider. `ja` + `stale`: lider UR i kierownik KJ widzą tylko kartę swojego działu (Hala.dzialyKierownika),
     kierownik zakładu i admin wszystkie. `tylko` — zawężenie kodów (test, mistrz). */
  function obchodyDzialow({ pracownicy, zmiana, teraz, prog, zlecenia, ja, stale, tylko }) {
    if (!zmiana) return [];
    const role = (ja && ja.role) || [];
    const zakres = ja && H().dzialyKierownika ? H().dzialyKierownika(role, (stale && stale.dzialy) || []) : null;
    const wynik = [];
    for (const [dzial, naglowek, nazwa] of DZIALY_OBCHODOW) {
      if (tylko && !tylko.includes(dzial)) continue;
      if (zakres && zakres.length && !zakres.includes(dzial)) continue;
      const k = obchodDzialu({ dzial, naglowek, nazwa, pracownicy, zmiana, teraz, prog, zlecenia });
      if (k) wynik.push(k);
    }
    return wynik;
  }
  function obchodDzialu({ dzial, naglowek, nazwa, pracownicy, zmiana, teraz, prog, zlecenia }) {
    const lista = H().checklistaZmiany(dzial === 'mistrz' ? bezKopiiLiniiMistrza(zlecenia) : zlecenia, null, zmiana, dzial);
    if (!lista.dane.pozycje.length) return null;
    const k = H().kolorChecklisty(lista, teraz, prog);
    return {
      dzial, linia: null, nazwa, klucz: `${dzial}/${zmiana.id}`, naglowek,
      kolor: k.kolor, zrobione: k.zrobione, wszystkie: k.wszystkie,
      wykonanie: wykonanieListy(lista, pracownicy),
      lider: nazwaPracownika(pracownicy, lista.zlecenia.map(z => (z.dane || {}).przyjal).find(Boolean)),
      najblizsza: k.najblizsza ? { nazwa: k.najblizsza.nazwa, godz: godzina(k.najblizsza.termin),
                                   zaMin: Math.max(0, Math.round((Date.parse(k.najblizsza.termin) - teraz) / MIN)) } : null,
      opoznione: k.opoznione.map(p => ({ nazwa: p.nazwa, godz: godzina(p.termin) })),
      awarie: 0, zatrzymania: 0,
    };
  }

  /* Kafelek na linię. Lider, który nie otworzył zmiany, nie wysłał jeszcze migawki
     pozycji — wtedy bierzemy pozycje z szablonu (KONTRAKT §6.2), żeby kafelek sam
     zrobił się czerwony po terminie pierwszej pozycji. To samo, gdy lider odhacza
     bez otwarcia zmiany (checklista.* zakłada obiekt „auto”, ale bez pozycji):
     wtedy zostawiamy jego odhaczenia i dokładamy pozycje z szablonu.            */
  function obchody({ slowniki, pracownicy, zmianaLinii, zmiana, teraz, prog, awarie, stale, zlecenia }) {
    if (!zmiana) return [];
    const zatrzymuje = kodyZatrzymujace(stale);
    const wiele = wieleLinii(slowniki);
    return liniePosortowane(slowniki).map(({ kod, nazwa }) => {
      const klucz = `${kod}/${zmiana.id}`;
      const zl = zmianaLinii(klucz);
      // D67: checklista lidera to zlecenie z pozycjami (hub robi je na start zmiany) — kolor liczony z niego. Zmiana
      // sprzed D67 (migawka pozycji w zmianie na linii) — jak dawniej.
      const lista = H().checklistaZmiany(zlecenia || [], kod, zmiana, 'produkcja');
      const zeZlecen = lista.dane.pozycje.length > 0;
      const doKoloru = zeZlecen ? lista : zl;
      const wirtualna = !(zl && ((zl.dane || {}).czas_rozpoczecia || ((zl.dane || {}).pozycje || []).length));
      const k = H().kolorChecklisty(doKoloru, teraz, prog);
      const naLinii = (awarie || []).filter(a => a.aktywny && a.linia === kod);
      return {
        linia: kod, nazwa, klucz,
        // Jedna linia (D51): kafelek to po prostu checklista lidera — nazwa „Hala” nic tu nie mówi.
        naglowek: wiele ? nazwa : 'Zadanie cykliczne lidera',
        kolor: k.kolor, zrobione: k.zrobione, wszystkie: k.wszystkie,
        otwarta: !!(zl && zl.status === 'otwarta' && !wirtualna),
        zamknieta: !!(zl && zl.status === 'zamknieta'),
        wirtualna, wykonanie: wykonanieListy(lista, pracownicy),
        lider: nazwaPracownika(pracownicy, (zl && zl.dane && zl.dane.lider) || lista.zlecenia.map(z => (z.dane || {}).przyjal).find(Boolean)),
        najblizsza: k.najblizsza ? { nazwa: k.najblizsza.nazwa, godz: godzina(k.najblizsza.termin),
                                     zaMin: Math.max(0, Math.round((Date.parse(k.najblizsza.termin) - teraz) / MIN)) } : null,
        opoznione: k.opoznione.map(p => ({ nazwa: p.nazwa, godz: godzina(p.termin) })),
        awarie: naLinii.length,
        zatrzymania: naLinii.filter(a => zatrzymuje.has((a.dane || {}).priorytet)).length,
      };
    });
  }

  // ------------------------------------------------------------ aktywne awarie

  function kodyZatrzymujace(stale) {
    const lista = (stale && stale.priorytety) || [{ kod: 'zatrzymanie', zatrzymuje: true }];
    return new Set(lista.filter(p => p.zatrzymuje).map(p => p.kod));
  }

  /* Nazwa priorytetu na ekranie. Kontrakt mówi „Zatrzymanie linii”, ale w zakładzie z jedną (schowaną) linią stoi
     maszyna, nie linia — kierownik widzi „Maszyna stoi”. Kod priorytetu się nie zmienia (UR, raporty, wskaźniki). */
  const MASZYNA_STOI = 'Maszyna stoi';
  function nazwaPriorytetu(p, slowniki) {
    if (!p) return '—';
    return p.zatrzymuje && !wieleLinii(slowniki) ? MASZYNA_STOI : (p.nazwa || p.kod || '—');
  }
  /* Opcje „Priorytet” w oknie „Zgłoś awarię”: [[kod, nazwa]] w kolejności kontraktu. */
  function priorytetyDoWyboru(stale, slowniki) {
    return ((stale && stale.priorytety) || []).map(p => [p.kod, nazwaPriorytetu(p, slowniki)]);
  }

  /* Najpierw zatrzymania linii, potem od najdłuższego przestoju (KONTRAKT §6.1).
     Awaria, którą UR skończył, a lider nie potwierdził dłużej niż
     alarm_potwierdzenia_min, dostaje alarm — linia pewnie już stoi „na papierze”. */
  function awarie({ awarie: lista, slowniki, pracownicy, stale, teraz, alarmMin, ja }) {
    const zatrzymuje = kodyZatrzymujace(stale);
    const priorytety = new Map(((stale && stale.priorytety) || []).map(p => [p.kod, p]));
    const powody = new Map(((stale && stale.powody_wstrzymania) || []).map(p => [p.kod, p.nazwa]));
    const maszyny = (slowniki && slowniki.maszyny) || {};
    const wiersze = (lista || []).filter(a => a && a.aktywny).map(a => {
      const d = a.dane || {};
      const p = priorytety.get(d.priorytet) || { kod: d.priorytet, nazwa: d.priorytet || '—', zatrzymuje: zatrzymuje.has(d.priorytet) };
      let etykieta = a.etykieta || a.status;
      if (a.status === 'wstrzymana' && d.powod_wstrzymania)
        etykieta = `Wstrzymana — ${powody.get(d.powod_wstrzymania) || d.powod_wstrzymania}`;
      let czeka = null;
      if (a.status === 'oczekuje_potwierdzenia' && d.czas_zakonczenia_ur) {
        const min = Math.floor((teraz - Date.parse(d.czas_zakonczenia_ur)) / MIN);
        czeka = { min: Math.max(0, min), alarm: min >= (alarmMin === undefined ? 30 : alarmMin) };
      }
      return {
        id: a.id, numer: a.numer || '—', oczekuje: !!a._oczekuje,
        maszyna: d.maszyna || '—', maszynaNazwa: (maszyny[d.maszyna] || {}).nazwa || d.maszyna || '—',
        linia: a.linia, liniaNazwa: liniaWidoczna(slowniki, a.linia),       // jedna linia — pusto (wiersz: samo „WT-02”)
        priorytet: p.kod, priorytetNazwa: nazwaPriorytetu(p, slowniki), zatrzymuje: zatrzymuje.has(d.priorytet),
        status: a.status, etykieta,
        mechanik: nazwaPracownika(pracownicy, d.mechanik),
        opis: d.opis || '',
        zdjecia: [].concat(d.zdjecia || []),            // D47: zdjęcie ze zgłoszenia (nieobowiązkowe)
        czasZgloszenia: d.czas_zgloszenia || null,
        godzZgloszenia: godzina(d.czas_zgloszenia),
        przestojMs: H().przestojMs(a, teraz),
        czeka,
        // R7 (2026-11-09, D80): kierownik zakładu anuluje awarię (fałszywy alarm, zgłoszenie podwójne), także cudzą — jak UR,
        // admin i zgłaszający (Hala.moznaAnulowacAwarie ↔ blad_anulowania_awarii). Status jak w Liderze: zgłoszona / przyjęta.
        mozeAnulowac: !!ja && (a.status === 'zgloszona' || a.status === 'przyjeta') && H().moznaAnulowacAwarie(a, ja),
      };
    });
    // Właściciel 2026-11-19: zatrzymania zostają na górze, a w grupach od najnowszego zgłoszenia (dawniej od najdłuższego przestoju).
    return wiersze.sort((x, y) => (y.zatrzymuje - x.zatrzymuje)
      || String(y.czasZgloszenia || '').localeCompare(String(x.czasZgloszenia || '')));
  }

  // ------------------------------------------------------------ incydenty jakościowe

  const wOknie = (czas, zmiana) => {
    const t = Date.parse(czas);
    return !isNaN(t) && t >= Date.parse(zmiana.od) && t < Date.parse(zmiana.do);
  };

  /* Partie brakowe i nowe alerty jakości (Quality Alert) z BIEŻĄCEJ zmiany (specyfikacja 2.1).
     Aktywne z wcześniejszych zmian tylko liczymy — kierownik ma wiedzieć, że są,
     ale lista „co się dziś stało” nie może nimi zarosnąć.                       */
  function incydenty({ partie, alerty, slowniki, zmiana, teraz }) {
    const wynik = { lista: [], wczesniej: { partie: 0, alerty: 0 } };
    if (!zmiana) return wynik;
    const wszystkieLinie = liniePosortowane(slowniki).map(l => l.kod);
    const wyroby = (slowniki && slowniki.wyroby) || {};
    for (const p of partie || []) {
      if (!p || p.status !== 'brakowa') continue;
      const d = p.dane || {};
      if (!wOknie(d.czas_oznaczenia, zmiana)) { wynik.wczesniej.partie++; continue; }
      wynik.lista.push({
        rodzaj: 'partia', id: p.id, numer: p.numer || '—', czas: d.czas_oznaczenia, godz: godzina(d.czas_oznaczenia),
        linia: p.linia || d.linia, liniaNazwa: liniaWidoczna(slowniki, p.linia || d.linia),
        wyrob: d.wyrob ? ((wyroby[d.wyrob] || {}).nazwa || d.wyrob) : null,
        zlecenie: d.zlecenie || d.partia || null, ilosc: d.ilosc === undefined ? null : d.ilosc, powod: d.powod || '',
      });
    }
    // Etap 3: alert po dacie „ważny do” jest jak wycofany (Hala.alertAktywny) — nie świeci i nie liczy się do „wcześniej”.
    const t = teraz === undefined ? Date.now() : teraz;
    for (const a of alerty || []) {
      if (!a || !H().alertAktywny(a, t)) continue;
      const d = a.dane || {};
      if (!wOknie(d.czas_publikacji, zmiana)) { wynik.wczesniej.alerty++; continue; }
      const linie = (d.linie && d.linie.length) ? d.linie : wszystkieLinie;     // pusta lista = wszystkie linie
      const potw = d.potwierdzenia || {};
      wynik.lista.push({
        rodzaj: 'alert', id: a.id, numer: a.numer || '—', czas: d.czas_publikacji, godz: godzina(d.czas_publikacji),
        tytul: d.tytul || '', wszystkieLinie: !(d.linie && d.linie.length),
        linie, potwierdzone: linie.filter(l => potw[l]), brakuje: linie.filter(l => !potw[l]),
        // Jedna linia: „brak: Hala” nic nie mówi — samo „0/1” wystarczy.
        brakujeNazwy: wieleLinii(slowniki) ? linie.filter(l => !potw[l]).map(l => nazwaLinii(slowniki, l)) : [],
      });
    }
    wynik.lista.sort((x, y) => String(y.czas).localeCompare(String(x.czas)));
    return wynik;
  }

  // ------------------------------------------------------------ zmiany bez raportu (etap 3)

  /* Zakończone zmiany z ostatnich `godzin` (domyślnie 48 — tyle danych trzyma Panel) bez raportu końcowego
     (zmiana.raport) dla linii, które miały otwartą zmianę (obiekt zmiana_linii) albo szablon checklisty. Wcześniej
     kierownik widział tylko raporty, które przyszły — brak raportu nie zostawiał śladu. Najnowsze na górze;
     najpierw te, które lider otworzył (zaczął i nie skończył), potem nieotwarte. `otwarta` = lider wysłał
     zmiana.rozpoczeta (migawka pozycji) — samo odhaczenie bez otwarcia (obiekt „auto” bez pozycji) to nieotwarta. */
  function zmianyBezRaportu({ zmianaLinii, slowniki, pracownicy, teraz, godzin, zlecenia }) {
    const zmiany = (slowniki && slowniki.zmiany && Object.keys(slowniki.zmiany).length) ? slowniki.zmiany : null;
    const okresy = [];
    let t = teraz - (godzin || 48) * 3600000;
    for (let i = 0; t < teraz && i < 200; i++) {
      const z = H().zmianaDla(t, zmiany, planSl(slowniki));
      if (!z) { t += 15 * MIN; continue; }
      if (Date.parse(z.do) <= teraz) okresy.push(z);
      t = Math.max(Date.parse(z.do), t + MIN);
    }
    const wynik = [];
    for (const z of okresy) {
      for (const l of liniePosortowane(slowniki)) {
        const zl = zmianaLinii(`${l.kod}/${z.id}`);
        if (zl && zl.dane && zl.dane.raport) continue;
        // D67: linia miała tę zmianę checklistę (zlecenie z pozycjami) albo lider ją otworzył.
        const lista = H().checklistaZmiany(zlecenia || [], l.kod, z, 'produkcja');
        if (!zl && !lista.dane.pozycje.length) continue;
        const otwarta = !!(zl && ((zl.dane || {}).czas_rozpoczecia || ((zl.dane || {}).pozycje || []).length));
        wynik.push({ klucz: `${l.kod}/${z.id}`, linia: l.kod, liniaNazwa: liniaWidoczna(slowniki, l.kod), zmiana: z.id, zmianaOpis: opisZmiany(z.id, slowniki),
                     koniec: z.do, otwarta, lider: zl ? nazwaPracownika(pracownicy, (zl.dane || {}).lider) : null });
      }
    }
    return wynik.sort((a, b) => (b.otwarta - a.otwarta) || Date.parse(b.koniec) - Date.parse(a.koniec) || a.liniaNazwa.localeCompare(b.liniaNazwa, 'pl'));
  }

  // ------------------------------------------------------------ raporty zmian (D16)

  const liczbaLubNull = v => (typeof v === 'number' && isFinite(v) ? v : null);

  function raporty({ zmianyLinii, slowniki, pracownicy, limit }) {
    return (zmianyLinii || [])
      .filter(z => z && z.status === 'zamknieta' && z.dane && z.dane.raport)
      .map(z => {
        const d = z.dane, r = d.raport || {};
        const [linia, ...reszta] = String(z.id).split('/');
        const idZmiany = r.zmiana || d.zmiana || reszta.join('/');
        const ch = r.checklista || {};
        const aw = Array.isArray(r.awarie) ? r.awarie : [];
        const pr = r.proby || {};
        return {
          klucz: z.id, czas: d.czas_zamkniecia || z.zmieniono,
          linia: r.linia || z.linia || linia, liniaNazwa: liniaWidoczna(slowniki, r.linia || z.linia || linia),
          zmiana: idZmiany, zmianaOpis: opisZmiany(idZmiany, slowniki),
          lider: nazwaPracownika(pracownicy, r.lider || d.lider),
          // Podsumowanie pisze telefon lidera, a hub sprawdza tylko, że to obiekt — liczby muszą być liczbami,
          // inaczej tekst z raportu trafiłby do innerHTML Panelu kierownika (XSS).
          checklista: { zrobione: liczbaLubNull(ch.zrobione), wszystkie: liczbaLubNull(ch.wszystkie),
                        opoznione: Array.isArray(ch.opoznione) ? ch.opoznione.length : 0, pominiete: Array.isArray(ch.pominiete) ? ch.pominiete.length : 0 },
          obsada: r.obsada || null,
          // Raport wersja 2 (etap 3) niesie przestój LINII (nakładające się awarie raz, przycięty do zmiany);
          // stary raport (wersja 1) go nie ma — wtedy jak dotąd suma przestojów awarii.
          awarie: aw.length, przestojMin: (r.wersja >= 2 && typeof r.przestoj_min === 'number') ? r.przestoj_min : aw.reduce((s, a) => s + (+a.przestoj_min || 0), 0),
          awarieLista: aw.map(a => ({ numer: a.numer || '—', maszyna: a.maszyna || '—', przestojMin: +a.przestoj_min || 0 })),
          proby: { liczba: liczbaLubNull(pr.liczba) || 0, sprawdzone: liczbaLubNull(pr.sprawdzone) || 0, braki: liczbaLubNull(pr.braki) || 0,
                   proc: liczbaLubNull(pr.sprawdzone) ? Math.round((liczbaLubNull(pr.braki) || 0) * 1000 / pr.sprawdzone) / 10 : null },
          bhp: (r.bhp && liczbaLubNull(r.bhp.zgloszenia)) || 0,
          uwagi: r.uwagi || '',
        };
      })
      .sort((x, y) => String(y.czas).localeCompare(String(x.czas)))
      .slice(0, limit || 30);
  }

  // ------------------------------------------------------------ zlecenia od kierownika (2026-09-28)

  // D76: „rozdzielone” — kierownik działu dał części kilku osobom; dla kierownika zakładu to dalej robota w toku.
  const OTWARTE = new Set(['nowe', 'przyjete', 'rozdzielone']);
  const DO_ZAMKNIECIA = new Set(['wykonane', 'odrzucone']);
  /* Status zlecenia po słowniku GK (właściciel 2026-11-18): czekające na odbiór kierownika = „Do odbioru” (nie „Wykonane”),
     odebrane = „Odebrane” (nie „Zamknięte”; zatwierdzone automatycznie zostaje przy etykiecie serwera), „Nie mogę” odebrane przez
     kierownika = „Pominięte — odebrane”. Tylko napis w widoku Panelu — status, kontrakt i etykiety serwera bez zmian (etykieta serwera
     dalej jest w z.etykieta). Bliźniak: HalaZlecenia.etykietaStatusu (wspolne/klient/zlecenia.js, Lider/UR/KJ). */
  function etykietaZlecenia(z, d) {
    if (z.status === 'wykonane') return 'Do odbioru';
    if (z.status === 'zamkniete' && !(d && d.zatwierdzone_automatycznie)) return d && d.odrzucil && !d.wykonal ? 'Pominięte — odebrane' : 'Odebrane';
    if (z.status === 'nowe' && d && d.czas_zwrotu) return 'Zwrócone';   // bliźniak HalaZlecenia.etykietaStatusu (test nocny 20.12)
    return z.etykieta || z.status;
  }

  /* D76: część rozdzielonego zlecenia stoi pod całością (osoby i znaki stanu na karcie całości), a nie jako osobny wiersz —
     inaczej jedno zadanie kierownika zakładu liczyłoby się na chipach i kafelkach kilka razy. Wyjątek: część, przy której
     ktoś powiedział „Nie mogę” — czeka na decyzję kierownika działu (Zamknij / Zwróć). Całości nie ma na liście (starsza
     niż dwie doby w pamięci) — część jest zwykłym wierszem. */
  function bezCzesci(lista) {
    const l = (lista || []).filter(Boolean);
    const ids = new Set(l.map(z => z.id));
    return l.filter(z => !((z.dane || {}).nadrzedne && ids.has(z.dane.nadrzedne) && z.status !== 'odrzucone'));
  }
  const ZNAK_CZESCI = { wykonane: '✓', zamkniete: '✓', odrzucone: '✗', przepadlo: '✗', przyjete: '▶' };
  const STAN_CZESCI = { wykonane: 'zrobione', zamkniete: 'zrobione', odrzucone: 'nie może', przepadlo: 'przepadło', przyjete: 'w robocie' };
  /* Postęp rozdziału na karcie Panelu: „2/3 zrobione” i osoby ze znakiem (Hala.postepRozdzialu — bliźniak huba).
     D76 (właściciel 2026-10-19: „pokazuj wszystkim upoważnionym wgląd do postępów”): upoważnionemu (Hala.widziRozdzial —
     kierownik zakładu, admin, kto zlecił, kto rozdzielił, kierownik działu; opcje = { ja, dzialy }) także `czesci`:
     każda część ze stanem, chwilą zrobienia, notatkami, zdjęciami i powodem „Nie mogę” — bez szukania części po liście. */
  function rozdzialZlecenia(z, lista, pracownicy, opcje) {
    const p = H().postepRozdzialu ? H().postepRozdzialu(z, lista) : null;
    if (!p) return null;
    const o = opcje || {};
    const widzi = !!(H().widziRozdzial && H().widziRozdzial(z, o.ja, o.dzialy || []));
    return { wszystkie: p.wszystkie, zrobione: p.zrobione, gotowe: p.gotowe, tekst: `${p.zrobione}/${p.wszystkie} zrobione`,
             osoby: p.czesci.map(c => ({ kto: nazwaPracownika(pracownicy, c.wykonawca) || '—', znak: ZNAK_CZESCI[c.status] || '○', status: c.status })),
             czesci: widzi ? H().szczegolyRozdzialu(z, lista).map(c => ({
               id: c.id, kto: nazwaPracownika(pracownicy, c.wykonawca) || '—', znak: ZNAK_CZESCI[c.status] || '○',
               stan: STAN_CZESCI[c.status] || 'czeka', kiedy: c.czasWykonania ? `${H().dataGodzina(c.czasWykonania)}` : null,
               notatka: c.notatki.join(' · ') || null, zdjecia: c.zdjecia, powod: c.powod })) : null };
  }

  const poTerminie = (z, teraz) => {
    const t = Date.parse((z.dane || {}).termin);
    return !isNaN(t) && OTWARTE.has(z.status) && t < teraz;
  };
  /* Zrobione po terminie i jeszcze nieodebrane — na liście „W toku” ma znacznik „wykonane … po terminie” i łapie je „tylko spóźnione”.
     Jedna funkcja dla wiersza (W.zlecenia) i dla liczby przy zegarze na chipie (W.chipyZlecen) — K-P7, 2026-12-07. */
  const wykonanePoTerminie = z => {
    const d = z.dane || {};
    const termin = d.termin ? Date.parse(d.termin) : NaN, wykonano = Date.parse(d.czas_wykonania);
    return DO_ZAMKNIECIA.has(z.status) && !isNaN(termin) && !isNaN(wykonano) && wykonano > termin;
  };

  /* Wiersze zleceń. UI etap 2 (właściciel 2026-10-12) — trzy filtry zamiast sześciu:
     'otwarte' = „W toku” (dział jeszcze robi; także po terminie i zaplanowane na później — D47, dział ich jeszcze nie widzi)
     | 'do-zamkniecia' = „Do odbioru” (dział skończył albo nie może — kierownik odbiera albo zwraca)
     | 'zamkniete' = „Odebrane” (bez przepadłych) | 'przepadlo' = „Przepadło” (zlecenia i checklisty zmianowe, D35; właściciel 2026-11-24)
     | 'w-toku' = lista „W toku” w Panelu: otwarte + zaplanowane + „do odbioru” (te z akcjami Odbierz/Zwróć, plakietka statusu „Do odbioru”);
     inny filtr = wszystkie. 'otwarte' i 'do-zamkniecia' zostają osobno dla kart Pulpitu.
     Po terminie, przepadłe i zaplanowane to znaczniki na wierszu, nie osobne listy: kierownik widzi je tam, gdzie i tak
     patrzy. Kolejność: po terminie (najdłużej spóźnione) na górze — tam prowadzi kafelek „Zlecenia po terminie” i push —
     potem przepadłe, pilne, najstarsze; zaplanowane na samym dole, od najbliższego startu.
     ja = zalogowana osoba: moznaAnulowac — zlecenia kierownika zakładu nie anuluje lider UR i kierownik KJ (D45, Hala.moznaAnulowacZlecenie). */
  function zlecenia({ zlecenia: lista, slowniki, pracownicy, stale, teraz, filtr, ja }) {
    const dzialy = new Map(((stale && stale.dzialy) || []).map(d => [d.kod, d.nazwa]));
    const maszyny = (slowniki && slowniki.maszyny) || {};
    const szablony = (slowniki && slowniki.zlecenia_stale) || {};
    const pasuje = z => filtr === 'otwarte' ? OTWARTE.has(z.status) || z.status === 'zaplanowane'
      : filtr === 'do-zamkniecia' ? DO_ZAMKNIECIA.has(z.status)
      : filtr === 'w-toku' ? OTWARTE.has(z.status) || z.status === 'zaplanowane' || DO_ZAMKNIECIA.has(z.status)
      : filtr === 'przepadlo' ? z.status === 'przepadlo'
      : filtr === 'zamkniete' ? !z.aktywny && z.status !== 'przepadlo' : true;
    const zZakladu = ((ja && ja.role) || []).some(r => r === 'kierownik' || r === 'admin');
    // 1.44.0: Prezes — wgląd jak kierownik zakładu (dowody, pozycje, historia), odbiór i odwołanie tylko swoich zleceń.
    const jaPrezes = !!(H().jestPrezesem && H().jestPrezesem(ja && ja.role));
    const wszystkie = (lista || []).filter(Boolean);
    const zakresKier = H().dzialyKierownika ? H().dzialyKierownika(ja && ja.role, (stale && stale.dzialy) || []) : null;
    const kierDzialu = !!zakresKier && zakresKier.length > 0;
    return bezCzesci(wszystkie).filter(z => pasuje(z)).map(z => {
      const d = z.dane || {};
      const termin = d.termin ? Date.parse(d.termin) : NaN;
      const kto = ktoPracowal(d);
      const po = poTerminie(z, teraz);
      // Wykonane po terminie też widać — kierownik egzekwuje, więc spóźnienie nie znika z chwilą wysłania.
      const wykonano = Date.parse(d.czas_wykonania);
      const spoznioneWykonanie = wykonanePoTerminie(z);
      const przepadlo = z.status === 'przepadlo';
      const zaplanowane = z.status === 'zaplanowane';
      const start = Date.parse(d.zaplanowane_na);
      const postep = postepZlecenia(d);
      const odbior = H().odbiorPozycji(d);
      const koncowka = H().koniecOdbioru(d, H().karencjaOdbioru(stale));
      const prawoOdbioru = H().mozeOdebracZlecenie ? H().mozeOdebracZlecenie(z, ja, (stale && stale.dzialy) || [], pracownicy || []) : true;
      // Wgląd w dowody i historię: ci, którzy odbierają (bez reguły „zlecenie Prezesa” — kierownik zakładu dalej widzi dowody), i Prezes.
      const prawoWgladu = jaPrezes || (H().mozeOdebracZlecenie ? H().mozeOdebracZlecenie(z, ja, (stale && stale.dzialy) || []) : true);
      // Zlecenie Prezesa zmienia (jak odbiera i odwołuje) on albo Menedżer — kierownik zakładu nie.
      const cudzePrezesa = !!(H().zlecilPrezes && H().zlecilPrezes(z, pracownicy) && !(ja && (ja.id === d.zlecil || (ja.role || []).includes('admin'))));
      const koniecZwrotuMs = H().koniecZwrotu ? H().koniecZwrotu(d) : null;
      const koniecOdbioru = DO_ZAMKNIECIA.has(z.status) && koncowka !== null && (teraz === undefined ? Date.now() : teraz) >= koncowka;
      return {
        id: z.id, numer: z.numer || '—', status: z.status, etykieta: etykietaZlecenia(z, d),
        tytul: d.tytul || '', opis: d.opis || '',
        dzial: d.dzial, dzialNazwa: dzialy.get(d.dzial) || d.dzial || '—',
        liniaNazwa: d.linia ? liniaWidoczna(slowniki, d.linia) || null : null,
        // Kody do filtrów „Linia” i „Maszyna” (liniaNazwa jest pusta przy jednej linii, a maszyna to napis).
        liniaKod: d.linia || null,
        maszynyKody: Array.isArray(d.maszyny) && d.maszyny.length ? d.maszyny.map(String) : d.maszyna ? [String(d.maszyna)] : [],
        maszyna: (Array.isArray(d.maszyny) && d.maszyny.length ? d.maszyny : d.maszyna ? [d.maszyna] : [])
          .map(m => (maszyny[m] || {}).nazwa || m).join(', ') || null,
        postep, czynnosc: d.czynnosc || null,
        // 1.33.0 („Zamknij z tym, co jest”): ile pozycji osoba zostawiła niewykonanych przy końcu zmiany (0 = zwykłe oddanie).
        niewykonane: Array.isArray(d.niewykonane) ? d.niewykonane.length : 0,
        pilne: d.priorytet === 'pilne',
        // 1.47.0: „Przypominaj codziennie” / „Codzienna notatka z postępu” — plakietki jak w aplikacjach działów (Hala.plakietkiCodzienne).
        codziennie: H().codzienneZadanie ? H().codzienneZadanie(z, teraz === undefined ? Date.now() : teraz) : null,
        kto: nazwaPracownika(pracownicy, kto),
        wykonawca: nazwaPracownika(pracownicy, d.wykonawca), wykonawcaId: d.wykonawca || null,
        zlecil: nazwaPracownika(pracownicy, d.zlecil),
        zlecono: godzina(d.czas_zlecenia), zleconoDzien: dataKrotka(d.czas_zlecenia),
        termin: isNaN(termin) ? null : `${H().dataGodzina(termin)}`,
        poTerminie: po,
        // ⏰ — znacznik „po terminie” na wierszu (UI etap 2: osobnego filtra już nie ma).
        spoznienie: po ? `spóźnione o ${H().formatCzasu(teraz - termin)}`
          : spoznioneWykonanie ? `wykonane ${H().formatCzasu(wykonano - termin)} po terminie`
          : przepadlo ? (d.przyjal || ['wykonane', 'pominiete', 'postep'].some(k => d[k] && Object.keys(d[k]).length) ? `niezrobione do końca zmiany (${godzina(d.wazne_do || d.czas_przepadniecia)})`
            : `nieprzyjęte — wygasło przed końcem zmiany (${godzina(d.czas_przepadniecia || d.wazne_do)})`)
            // D78: hub albo tunel nie działał w czasie zadania — telefon mógł go nie dostać; terminowość tego nie liczy.
            + (d.bez_lacznosci === true ? ' — brak łączności z serwerem, nie liczy się do terminowości' : '') : null,
        przepadlo,
        // 1.51.0: rodzaj „Nie mogę” z listy przed opisem (starsze zapisy bez rodzaju — jak dotąd).
        odpowiedz: d.powod_odrzucenia ? `Nie może: ${d.rodzaj_odrzucenia && H().nazwaPowoduNieMoge ? `${H().nazwaPowoduNieMoge(d.rodzaj_odrzucenia)} — ` : ''}${d.powod_odrzucenia}` : null,
        // Test właściciela 2026-10-13: notatka dopisana krokiem (D56, „📝 Notatka” przed „Zrobione”) była tylko w historii —
        // na karcie kierownik widział „Od działu:” bez słowa. Teraz kroki + notatka z „Zrobione”, zdjęcia też z kroków.
        notatka: [...(postep ? postep.notatki : []), d.uwagi_wykonania].filter(Boolean).join(' · ') || null,
        uwagiZwrotu: d.uwagi_zwrotu || null,
        // Dowody zwykłego zlecenia (bez pozycji) do odczytu w Zamknięte / Do odbioru / Szukaj (właściciel 2026-11-18): kto i kiedy zrobił i
        // odebrał, kiedy wróciło do poprawy. Notatka i zdjęcia są wyżej (notatka, zdjecia); tu tylko to, czego brakowało.
        wykonanoPrzez: d.wykonal ? nazwaPracownika(pracownicy, d.wykonal) : null,
        wykonanoKiedy: d.czas_wykonania ? `${H().dataGodzina(d.czas_wykonania)}` : null,
        odebranoKiedy: d.czas_zamkniecia ? `${H().dataGodzina(d.czas_zamkniecia)}` : null,
        // Historia powodów „Nie mogę” (hub 1.28: dane.odrzucenia = [{powod, autor, czas}], od najstarszego, max 10; starsze zlecenia bez pola).
        odrzucenia: (Array.isArray(d.odrzucenia) ? d.odrzucenia : []).filter(o => o && o.powod).map(o => ({
          powod: (o.rodzaj_powodu && H().nazwaPowoduNieMoge ? `${H().nazwaPowoduNieMoge(o.rodzaj_powodu)} — ` : '') + String(o.powod), kto: nazwaPracownika(pracownicy, o.autor), kiedy: o.czas ? `${H().dataGodzina(o.czas)}` : '' })),
        zwrotKiedy: d.czas_zwrotu ? `${H().dataGodzina(d.czas_zwrotu)}` : null,
        wymagajZdjecia: d.wymagaj_zdjecia === true, wymagajNotatki: d.wymagaj_notatki === true,
        wymagajSkanu: d.wymagaj_skanu === true, zeskanowano: !!d.skan_maszyny,
        // D55: filtry (dział, osoba) i „tylko spóźnione”; zmiana, na którą zlecono.
        osoby: [d.wykonawca, d.przyjal, d.wykonal, d.odrzucil].filter(Boolean), spoznione: po || spoznioneWykonanie || przepadlo,
        naZmiane: d.zmiana ? (zmianySl(slowniki)[d.zmiana] || {}).nazwa || `Zmiana ${d.zmiana}` : null,
        podsumowanie: String(d.wystapienie || '').startsWith('podsumowanie|'),
        // D60: rodzaj zadania — znacznik na wierszu i filtr „Rodzaj” (jedna lista zamiast osobnych zakładek).
        rodzaj: rodzajZlecenia(d, szablony), checklista: Array.isArray(d.pozycje) && d.pozycje.length ? H().postepPozycji(d) : null,
        maszynyPostep: maszynyPostepZlecenia(d), okno: d.od ? `od ${godzina(d.od)}` : null,
        // Prezes zmienia tylko swoje zlecenia (właściciel 2026-11-30), jego zlecenia — on albo Menedżer.
        moznaEdytowac: (z.status === 'nowe' || z.status === 'przyjete') && !d.nadrzedne && !cudzePrezesa && !(jaPrezes && !(ja && ja.id === d.zlecil)),
        pozycje: Array.isArray(d.pozycje) ? d.pozycje.map(p => ({ nazwa: p.nazwa || '', opis: p.opis || '', godz: p.termin ? godzina(p.termin) : '',
          terminMs: p.termin && !isNaN(Date.parse(p.termin)) ? Date.parse(p.termin) : null,
          od: p.od ? godzina(p.od) : '', maszynyPostep: maszynyPostepPozycji(d, p),
          stan: (d.wykonane || {})[p.id] ? 'wykonana' : (d.pominiete || {})[p.id] ? 'pominieta' : 'czeka',
          // Niewykonana = „czeka” dla całej reszty logiki (nie ma co odbierać), ale z osobnym napisem na karcie — nie wygląda jak zrobiona.
          niewykonana: !(d.wykonane || {})[p.id] && !(d.pominiete || {})[p.id] && Array.isArray(d.niewykonane) && d.niewykonane.includes(p.id),
          powod: ((d.pominiete || {})[p.id] || {}).powod || '', uwagi: ((d.wykonane || {})[p.id] || {}).uwagi || '',
          // Okno szczegółów pozycji przy odbiorze: wszystko, co dział zostawił przy tej pozycji (zdjęcia, notatka, kto i kiedy).
          id: p.id, szczegoly: szczegolyPozycji(d, p, pracownicy),
          // D87: odbiór pozycja po pozycji — odebrana (kto, kiedy) albo zwrócona do poprawy (powód); poprawiona = zrobiona po zwrocie.
          odebrana: !!odbior.pozycje[p.id] && odbior.pozycje[p.id].odebrana, poprawiona: !!odbior.pozycje[p.id] && odbior.pozycje[p.id].poprawiona,
          odebranaPrzez: odbior.pozycje[p.id] && odbior.pozycje[p.id].odbior ? nazwaPracownika(pracownicy, odbior.pozycje[p.id].odbior.autor) : null,
          odebranaGodz: odbior.pozycje[p.id] && odbior.pozycje[p.id].odbior ? godzina(odbior.pozycje[p.id].odbior.czas) : null,
          zwrot: odbior.pozycje[p.id] && odbior.pozycje[p.id].zwrocona
            ? { uwagi: (odbior.pozycje[p.id].zwrot || {}).uwagi || '', kto: nazwaPracownika(pracownicy, (odbior.pozycje[p.id].zwrot || {}).autor),
                godz: (odbior.pozycje[p.id].zwrot || {}).czas ? godzina(odbior.pozycje[p.id].zwrot.czas) : null } : null })) : [],
        // D87: ile pozycji odebrano i ile czeka (zlecenie „wykonane” z checklistą odbiera się też pozycja po pozycji).
        odbior: Array.isArray(d.pozycje) && d.pozycje.length ? { wszystkie: odbior.wszystkie, odebrane: odbior.odebrane, doOdbioru: odbior.doOdbioru.length,
          zwrocone: odbior.zwrocone.length, pelne: odbior.pelne } : null,
        // Hub 1.29: pozycje odbiera się także w OTWARTEJ checkliście (nowe/przyjęte), nie tylko po oddaniu — reguła z klienta (Hala.STATUSY_ODBIORU_POZYCJI).
        bezUwag: bezUwagDoOdbioru(z),
        mozeOdbieracPozycje: H().mozeOdbieracPozycje ? H().mozeOdbieracPozycje(z) : (z.status === 'wykonane' && Array.isArray(d.pozycje) && d.pozycje.length > 0),
        stale: d.stale || null, staleNazwa: d.stale ? ((szablony[d.stale] || {}).tytul || d.stale) : null,
        zdjeciaKierownika: [].concat(d.zdjecia || []),
        zdjecia: [...new Set([].concat(d.zdjecia_wykonania || [], postep ? postep.zdjecia : []))],
        otwarte: OTWARTE.has(z.status), doZamkniecia: DO_ZAMKNIECIA.has(z.status),
        // R2 (2026-11-09, D82): lider UR i kierownik KJ przyjmują, zamykają i zwracają tylko zlecenia swojego działu (hub: blad_odbioru_zlecenia).
        prawoOdbioru, prawoWgladu, moznaOdebrac: prawoOdbioru && !koniecOdbioru,
        // D88 (właściciel 2026-11-18): zwrot zlecenia zmianowego (całego i pozycji) tylko do końca zmiany — w karencji tylko Odbierz.
        // Hub też odrzuci (koniec_zwrotu_zmianowego); panel.js chowa „Zwróć”, gdy z.zwrotDozwolony === false.
        zwrotDozwolony: prawoOdbioru && !koniecOdbioru && (koniecZwrotuMs === null || (teraz === undefined ? Date.now() : teraz) < koniecZwrotuMs),
        // D88: zlecenie zmianowe po końcu zmiany + karencji — tylko do wglądu (serwer zatwierdza je sam i odrzuca odbiór/zwrot).
        odbiorZakonczony: koniecOdbioru, odbiorDo: koncowka === null ? null : godzina(koncowka),
        zatwierdzoneAuto: d.zatwierdzone_automatycznie || null,
        // Audyt ról 2026-11-09 (D80): zlecenie anuluje tylko kierownik zakładu i admin (kontrakt: zlecenie.anulowane) — kierownik
        // UR/KJ widział „Anuluj” przy swoich zleceniach, a hub odmawiał (403). moznaAnulowacZlecenie zostaje regułą D45 „czyje”.
        moznaAnulowac: (OTWARTE.has(z.status) || zaplanowane) && (zZakladu || jaPrezes) && H().moznaAnulowacZlecenie(z, ja, pracownicy),
        // D47: zaplanowane — kiedy hub je zleci i jaki dostanie termin; zmienia i „Zleć teraz” tylko kierownik zakładu (admin).
        zaplanowane, zaplanowaneMs: zaplanowane && !isNaN(start) ? start : null,
        zaplanowaneNa: zaplanowane && !isNaN(start) ? `${dataDluga(start)} ${godzina(start)}` : null,
        terminPlanu: zaplanowane ? opisTerminuPlanu(d) : null,
        moznaZmienic: zaplanowane && zZakladu,
        czas: d.czas_zlecenia || d.czas_zaplanowania || z.zmieniono, terminMs: isNaN(termin) ? null : termin,
        // D76: do kierownika działu, rozdział (komu i ile zrobione), „Przekaż” / „Rozdziel” dla kierownika działu,
        // kto zlecił (filtr „Mój dział i moje” lidera UR i kierownika KJ).
        // „Do rozdzielenia” znika, gdy kierownik wziął zlecenie na siebie („Przyjmuję” → przyjęte): już nie czeka na przekazanie.
        doKierownika: d.do_kierownika === true && !d.wykonawca && z.status === 'nowe',
        rozdzielone: z.status === 'rozdzielone',
        rozdzial: rozdzialZlecenia(z, wszystkie, pracownicy, { ja, dzialy: (stale && stale.dzialy) || [] }), czesc: !!d.nadrzedne, zlecilId: d.zlecil || null,
        // Przyciski w Panelu tylko u kierownika działu (UR, KJ) — kierownik zakładu wybiera osobę już przy zleceniu,
        // a dwa przyciski więcej przy każdym zleceniu UR/KJ tylko by mu przeszkadzały (hub i tak by mu pozwolił).
        dzialania: kierDzialu ? H().mozeRozdzielic(z, ja, (stale && stale.dzialy) || []) : { przekaz: false, rozdziel: false },
      };
    }).sort((a, b) => (a.zaplanowane - b.zaplanowane)
      || (a.zaplanowane && b.zaplanowane ? (a.zaplanowaneMs || 0) - (b.zaplanowaneMs || 0) : 0)
      || (b.poTerminie - a.poTerminie) || (a.poTerminie && b.poTerminie ? a.terminMs - b.terminMs : 0)
      || (b.doZamkniecia - a.doZamkniecia)      // „do odbioru” w „W toku” (z Odbierz/Zwróć) tuż pod spóźnionymi — kierownik ma je pod ręką
      || (b.przepadlo - a.przepadlo)
      // Właściciel 2026-11-19: w obrębie grup (spóźnione, przepadłe, pilne na górze; zaplanowane na dole) od najnowszych.
      || (b.pilne - a.pilne) || String(b.czas).localeCompare(String(a.czas)));
  }

  /* C4 (decyzja właściciela 11.12): „Odbierz wszystkie bez uwag (N)” obejmuje tylko zadania oddane bez śladu kłopotu — resztę kierownik
     ogląda pojedynczo. Bez uwag = status „wykonane” (nie „nie może”) i nikt nigdy nie odpisał „nie może”; bez „Pilne” (priorytet
     ani „Pilne — powiadom kierownika” przy zadaniu czy pozycji); bez notatki, której zadanie nie wymagało (wymagana notatka to dowód,
     nie uwaga); bez pominiętych, niewykonanych i zwróconych pozycji, bez wcześniejszego zwrotu; z kompletem wymaganych dowodów
     (zdjęcie, notatka, skan maszyny). Uprawnienia i karencję D87/D88 sprawdza osobno wiersz (moznaOdebrac) i hub przy każdym odbiorze. */
  function bezUwagDoOdbioru(z) {
    if (!z || z.status !== 'wykonane') return false;
    const d = z.dane || {};
    const pelne = o => !!(o && Object.keys(o).length);
    const jest = v => (Array.isArray(v) ? v.length > 0 : !!(v && String(v).trim()));
    if (d.priorytet === 'pilne' || d.pilne_wykonania || d.uwagi_zwrotu || d.powod_odrzucenia) return false;
    if (Array.isArray(d.odrzucenia) && d.odrzucenia.length) return false;
    if (pelne(d.pominiete) || (Array.isArray(d.niewykonane) && d.niewykonane.length) || pelne(d.pozycje_zwrocone)) return false;
    const postep = postepZlecenia(d);
    const notatki = [...(postep ? postep.notatki : []), d.uwagi_wykonania].filter(jest);
    const zdjecia = [].concat(d.zdjecia_wykonania || [], postep ? postep.zdjecia : []);
    if (notatki.length && d.wymagaj_notatki !== true) return false;
    if (d.wymagaj_notatki === true && !notatki.length && !(Array.isArray(d.pozycje) && d.pozycje.length)) return false;
    if (d.wymagaj_zdjecia === true && !zdjecia.length && !(Array.isArray(d.pozycje) && d.pozycje.length)) return false;
    if (d.wymagaj_skanu === true && !d.skan_maszyny && !(Array.isArray(d.pozycje) && d.pozycje.length)) return false;
    for (const p of Array.isArray(d.pozycje) ? d.pozycje : []) {
      const w = p && (d.wykonane || {})[p.id];
      if (!w) return false;                                        // pozycja niezrobiona — nie ma czego odbierać „bez uwag”
      if (w.pilne) return false;
      if (jest(w.uwagi) && p.wymagaj_notatki !== true) return false;
      if (p.wymagaj_notatki === true && !jest(w.uwagi)) return false;
      if (p.wymagaj_zdjecia === true && !jest(w.zdjecia)) return false;
    }
    return true;
  }

  /* Napisy trzech chipów filtra zleceń (UI etap 2). Liczby jak dotąd przy „W toku” i „Do odbioru”; to, co miało
     własne czerwone chipy, zostaje sygnałem na chipie swojej listy — „W toku · 5 · ⏰ 2” (po terminie) i „Zamknięte ·
     przepadło 1” (D35, dwie ostatnie doby) na czerwono (alarm), żeby egzekwowanie nie zniknęło razem z filtrami. */
  function chipyZlecen(lista, teraz, inne) {
    const l = bezCzesci(lista);
    const wToku = l.filter(z => OTWARTE.has(z.status) || z.status === 'zaplanowane').length;
    // K-P7 (wybór właściciela 2026-12-07): liczba przy zegarze = tyle wierszy, ile pokaże „tylko spóźnione” w „W toku” — po terminie
    // ORAZ zrobione po terminie, które czekają na odbiór (wcześniej chip mówił 3, a filtr pokazywał 4). Kafelek „Zlecenia po terminie”
    // (W.kafelki) i wskaźnik „Zlecenia w terminie” liczą po swojemu — bez zmian.
    const po = l.filter(z => poTerminie(z, teraz) || wykonanePoTerminie(z)).length;
    // D60: „Do odbioru” = wszystko, co czeka na kierownika — także zgłoszenia, narzędzia i BHP (inne.czeka);
    // otwarte pilne BHP (incydent) — chip na czerwono.
    const doOdbioru = l.filter(z => DO_ZAMKNIECIA.has(z.status)).length + ((inne && inne.czeka) || 0);
    const przepadlo = l.filter(z => z.status === 'przepadlo').length;
    // Właściciel 2026-11-24: pozycje do odbioru są też w „W toku” (z akcjami Odbierz/Zwróć), przepadłe mają własny chip. B2 (decyzja
    // właściciela 11.12): wraca chip „Do odbioru” — sama lista do odbioru (z „Odbierz wszystkie bez uwag”), obok „W toku”.
    const razem = wToku + doOdbioru;
    return [
      { filtr: 'otwarte', napis: `W toku${razem ? ` · ${razem}` : ''}`, po, doOdbioru, alarm: po > 0 || !!(inne && inne.alarm) },   // po — liczba po terminie; Panel rysuje ją z ikoną zegara
      { filtr: 'do-zamkniecia', napis: `Do odbioru${doOdbioru ? ` · ${doOdbioru}` : ''}`, alarm: false },
      { filtr: 'zamkniete', napis: 'Odebrane', alarm: false },
      { filtr: 'przepadlo', napis: `Przepadło${przepadlo ? ` · ${przepadlo}` : ''}`, alarm: przepadlo > 0 },
    ];
  }

  /* Pusta lista zleceń: nie samo „nic nie ma”, tylko dokąd spojrzeć. Dwa częste powody pustki, których kierownik inaczej nie widzi:
     (1) filtr (dział, osoba, rodzaj, „tylko spóźnione”, u lidera UR i kierownika KJ domyślnie jego dział) chowa zadania, (2) „W toku” jest
     puste, ale coś czeka na odbiór w drugim filtrze. chipy = wynik chipyZlecen (liczby z napisów „Do odbioru · 4”). */
  function pustaListaZlecen(filtr, chipy, filtryAktywne, opis, wszystkich) {
    const PUSTE = { otwarte: 'Żadne zadanie nie jest w toku', 'do-zamkniecia': 'Nic nie czeka na odbiór',
                    zamkniete: 'Brak odebranych zadań w wybranym okresie', przepadlo: 'Nic nie przepadło w wybranym okresie' };
    const baza = PUSTE[filtr] || 'Brak zadań';
    // Grafika 2026-12-06 (P-08): dopisek tylko wtedy, gdy filtry naprawdę coś chowają (wszystkich > 0; liczba nieznana = jak dawniej),
    // i z nazwami WŁĄCZONYCH filtrów (opis = W.opisFiltrow, te same napisy co „Aktywne: …”) — stała lista pól wymieniała „Okres” także w „W toku”.
    if (filtryAktywne && wszystkich !== 0) {
      const wlaczone = (opis || []).length ? ` (${opis.join(' · ')})` : '';
      return `${baza}. Włączone filtry${wlaczone} mogą chować część zadań — wyczyść je.`;
    }
    return baza;
  }

  /* Czy w oknie „Nowe zlecenie” rozwinąć „Więcej opcji” (UI etap 2). Na co dzień zwinięte — kierownik wpisuje co, dział,
     kto i termin. Rozwinięte, gdy w środku jest już coś wypełnione, żeby nie wysłać zlecenia z polem, którego nie widział:
     zmiana zaplanowanego (edycja), „Zleć teraz” ze zlecenia stałego, linia, maszyna, pilne albo wymagania inne niż
     domyślne (zdjęcie i notatka wymagane). Opis od czytelności 2 (2026-12-09) stoi na wierzchu okna — nie rozwija „Więcej opcji”. */
  function wiecejOpcjiZlecenia(w, edycja) {
    if (edycja) return true;
    const d = w || {};
    const inneNizDomyslne = k => d[k] !== undefined && d[k] !== true;
    return !!(d.stale || d.od || d.linia || d.maszyna || (Array.isArray(d.maszyny) && d.maszyny.length) || d.pilne
              || inneNizDomyslne('wymagaj_zdjecia') || inneNizDomyslne('wymagaj_notatki') || d.wymagaj_skanu === true);
  }

  // ------------------------------------------------------------ czytelność 2 — zlecenie/kalendarz (właściciel 2026-12-09, pkt 1 i 16)

  /* Maszyny do zaznaczenia w oknach „Nowe zlecenie” i zapisanego (jedna lista dla obu): z wybraną linią — tylko jej maszyny,
     bez linii („— każda —” albo „każda linia osobno”) — wszystkie, pogrupowane po liniach w kolejności słownika linii; maszyny
     bez linii albo z linią spoza słownika w grupie „Bez linii” na końcu. Maszyna zaznaczona wcześniej, a spoza wybranej linii,
     zostaje w ostatniej grupie „Spoza tej linii” — okno jej po cichu nie odbiera. Wynik: [{ linia, nazwa, maszyny: [[kod, napis]] }]. */
  function maszynyWgLinii(slowniki, linia, zaznaczone) {
    const sl = slowniki || {};
    const linie = sl.linie || {}, maszyny = sl.maszyny || {};
    const wybrana = linia && linia !== LINIA_KAZDA ? linia : '';
    const napis = (k, m) => `${(m && m.nazwa) || k} (${k})`;
    const grupy = new Map();
    for (const [k, m] of Object.entries(maszyny)) {
      const l = (m || {}).linia || '';
      if (wybrana && l !== wybrana) continue;
      const klucz = linie[l] ? l : '';
      if (!grupy.has(klucz)) grupy.set(klucz, []);
      grupy.get(klucz).push([k, napis(k, m)]);
    }
    const kolej = l => (l ? ((linie[l] || {}).kolejnosc || 999) : 1e9);
    const wynik = [...grupy.entries()]
      .sort(([a], [b]) => kolej(a) - kolej(b) || a.localeCompare(b, 'pl', { numeric: true }))
      .map(([l, ms]) => ({ linia: l, nazwa: l ? nazwaLinii(sl, l) : 'Bez linii',
                           maszyny: ms.sort((x, y) => x[1].localeCompare(y[1], 'pl', { numeric: true })) }));
    const znane = new Set(wynik.flatMap(g => g.maszyny.map(([k]) => k)));
    const obce = [...new Set((zaznaczone || []).map(String))].filter(k => k && !znane.has(k));
    if (obce.length) wynik.push({ linia: null, nazwa: 'Spoza tej linii', maszyny: obce.map(k => [k, napis(k, maszyny[k])]) });
    return wynik;
  }

  /* Kalendarz zleceń — miesiąc bez tytułów (pkt 16): w komórce liczba zleceń i znaki wyjątków; tytuły są w „Tydzień” i w oknie
     dnia. Wyjątki dnia: pominięte (zapisane, które tego dnia nie pójdzie — „Pomiń ten dzień”, święto przy „Pomijaj święta”, przed
     startem / po końcu), poza planem (zlecenie zaplanowane raz, spoza zapisanych), nie zleci (zapisane, którego serwer nie zleci —
     autor bez roli) i święto. Kolejność = kolejność znaków w komórce i chipów legendy. */
  const WYJATKI_KALENDARZA = [
    { kod: 'pominiete', napis: 'pominięte' },
    { kod: 'poza', napis: 'poza planem' },
    { kod: 'nieZleca', napis: 'nie zleci' },
    { kod: 'swieto', napis: 'święto' },
  ];
  function wyjatkiDnia(c) {
    const p = (c && c.pozycje) || [];
    return { pominiete: p.filter(x => x.pominiety).length, poza: p.filter(x => x.zaplanowane && !x.pominiety).length,
             nieZleca: p.filter(x => x.nieZleca && !x.pominiety).length, swieto: c && c.swieto ? 1 : 0 };
  }
  /* Widok kalendarza na start: zapamiętany wybór osoby (hala.panel.kalendarz.<id>), a bez niego — „Tydzień” na telefonie
     (miesiąc bez tytułów to na 375 px same liczby; tydzień pokazuje, co jest do zrobienia) i „Miesiąc” na komputerze. */
  const WIDOKI_KALENDARZA = ['miesiac', 'tydzien', 'agenda'];
  const widokKalendarza = (zapis, telefon) => (WIDOKI_KALENDARZA.includes(zapis) ? zapis : telefon ? 'tydzien' : 'miesiac');
  const czytelnosc2ZlecenieKalendarz = { maszynyWgLinii, WYJATKI_KALENDARZA, wyjatkiDnia, WIDOKI_KALENDARZA, widokKalendarza };

  // ------------------------------------------------------------ zlecenia zaplanowane (D47)

  const DOBA = 24 * 3600000;
  /* DD.MM.RRRR (data zakładu) — zaplanowane zlecenia bywają za miesiące, więc z rokiem. */
  function dataDluga(t) {
    const ms = typeof t === 'number' ? t : Date.parse(t);
    if (isNaN(ms)) return '—';
    const l = H().lokalny(ms);
    return `${String(l.dzien).padStart(2, '0')}.${String(l.miesiac).padStart(2, '0')}.${l.rok}`;
  }
  /* „termin 2 h po starcie”, „termin 3 d po starcie”, „termin 12.12 14:00” albo „bez terminu”. */
  function opisTerminuPlanu(d) {
    const po = d.termin_po_min;
    if (typeof po === 'number' && isFinite(po) && po >= 1) {
      const tekst = po % 1440 === 0 ? `${po / 1440} d` : po % 60 === 0 ? `${po / 60} h` : H().formatCzasu(po * 60000);
      return `termin ${tekst} po starcie`;
    }
    const t = Date.parse(d.termin);
    return isNaN(t) ? 'bez terminu' : `termin ${dataDluga(t)} ${godzina(t)}`;
  }

  /* Start pierwszej zmiany dnia (RRRR-MM-DD) — ta sama reguła co zlecenia stałe „raz dziennie” (Hala.wystapieniaStale). */
  function startPierwszejZmiany(dzien, zmiany) {
    const w = H().wystapieniaStale('plan', { harmonogram: { rodzaj: 'codziennie' }, termin: { rodzaj: 'koniec_zmiany' } }, dzien, zmiany)[0];
    return w ? Date.parse(w.start) : NaN;
  }

  /* „Zaplanuj na” z formularza (D47): dzień + godzina (pusto = start pierwszej zmiany tego dnia) → {na: ISO, opis} albo
     {blad}. Pusty dzień = bez planu ({na: null} — zlecenie od razu). Najwyżej rok naprzód; chwila z przeszłości to błąd. */
  function planZFormularza({ dzien, godzina: g, zmiany, teraz }) {
    if (!dzien) return { na: null };
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dzien);
    if (!m) return { blad: 'Wybierz dzień z kalendarza.' };
    let ms;
    if (g) {
      const gm = /^(\d{1,2}):(\d{2})$/.exec(g);
      if (!gm || +gm[1] > 23 || +gm[2] > 59) return { blad: 'Godzina w postaci GG:MM, np. 06:00.' };
      ms = H().zLokalnego(+m[1], +m[2], +m[3], +gm[1], +gm[2]);
    } else {
      ms = startPierwszejZmiany(dzien, zmiany);
      if (isNaN(ms)) ms = H().zLokalnego(+m[1], +m[2], +m[3], 6, 0);
    }
    if (!(ms > teraz)) return { blad: 'Ta chwila już minęła — wybierz późniejszą albo wyczyść „Zaplanuj na”, żeby zlecić od razu.' };
    if (ms > teraz + 366 * DOBA) return { blad: 'Najwyżej rok naprzód.' };
    return { na: new Date(ms).toISOString(), opis: `${dataDluga(ms)} ${godzina(ms)}` };
  }

  /* Termin względny „po starcie” (liczba + jednostka: godz albo dni) → {min} (null = bez) albo {blad}. */
  function terminPoZFormularza(ile, jednostka) {
    if (ile === '' || ile === null || ile === undefined) return { min: null };
    const n = Number(String(ile).replace(',', '.'));
    if (!isFinite(n) || n <= 0) return { blad: 'Termin po starcie — liczba większa od zera.' };
    const min = Math.round(n * (jednostka === 'dni' ? 1440 : 60));
    if (min < 1 || min > 366 * 1440) return { blad: 'Termin po starcie — od 1 minuty do roku.' };
    return { min };
  }

  /* Termin przy „Zleć teraz” (D47) — bliźniak termin_aktywacji w hubie: termin_po_min od planowanego startu, a gdy
     kierownik zleca wcześniej — od teraz (wcześniejsza z dwóch chwil); bez niego termin z planu albo żaden. */
  function terminAktywacji(d, teraz) {
    const po = d && d.termin_po_min;
    if (typeof po === 'number' && isFinite(po) && po >= 1) {
      const start = Date.parse(d.zaplanowane_na);
      return new Date((isNaN(start) ? teraz : Math.min(start, teraz)) + po * 60000).toISOString();
    }
    return (d && d.termin) || null;
  }

  /* Kafelki na górze „Na żywo” (jak pulpit GK Flota): liczba i kolor — co wymaga uwagi kierownika. */
  /* D78: „Urządzenia z niewysłanymi zapisami” (GET /api/v1/panel/urzadzenia — telefony meldują swoją kolejkę): jedna linia
     na urządzenie, po ludzku. lista: [{urzadzenie, aplikacja, oczekuje, zglosil, najstarszy, czas, osoby: [{nazwa, ile}]}]. */
  const NAZWY_APLIKACJI = { lider: 'GK Produkcja', ur: 'GK Produkcja (Utrzymanie Ruchu)', kj: 'GK Produkcja (Kontrola Jakości)', panel: 'GK Produkcja (Zakład)' };
  function opisUrzadzen(lista, teraz) {
    const t = teraz === undefined ? Date.now() : teraz;
    // §1d pkt 6: jeden zapis daty „16.12.2026 21:53”.
    const kiedy = c => (c ? H().dataGodzina(c, t) : '—');
    return (lista || []).filter(u => u && u.oczekuje > 0).map(u => ({
      tytul: `${NAZWY_APLIKACJI[u.aplikacja] || u.aplikacja} · urządzenie ${u.urzadzenie} · ${H().czekaNaWyslanie(u.oczekuje)}`,
      osoby: (u.osoby || []).map(o => `${o.nazwa || o.id}: ${o.ile}`).join(', '),
      opis: `najstarszy zapis ${kiedy(u.najstarszy)} · zgłosił(a) ${u.zglosil || '—'} o ${kiedy(u.czas)}`,
    }));
  }

  // incydenty — przyjmowane dla zgodności wywołań; kafelka jakości na Pulpicie nie ma od 2026-11-18 (alerty liczy tylko dźwięk i miganie).
  function kafelki({ kafelkiLinii, wierszeAwarii, zlecenia: wszystkieZlecenia, teraz, bezRaportu, slowniki, urzadzenia, czeka }) {
    const lista = bezCzesci(wszystkieZlecenia);           // D76: rozdzielone zlecenie to jedno zadanie, nie N
    // „Stoi linii” liczy LINIE (etap 3): dwie zatrzymane maszyny na jednej linii to jedna stojąca linia.
    // D51: zakład z jedną linią (slowniki podane, linia jedna) — liczą się MASZYNY, a kafelek mówi „Maszyna stoi”.
    const naMaszyny = slowniki !== undefined && !wieleLinii(slowniki);
    const stoi = new Set((wierszeAwarii || []).filter(w => w.zatrzymuje).map(w => (naMaszyny ? w.maszyna : w.linia))).size;
    const opoznione = (kafelkiLinii || []).filter(k => k.kolor === 'czerwony').length;
    const otwarte = (lista || []).filter(z => OTWARTE.has(z.status)).length;
    const doZamkniecia = (lista || []).filter(z => DO_ZAMKNIECIA.has(z.status)).length;
    const spoznione = (lista || []).filter(z => poTerminie(z, teraz === undefined ? Date.now() : teraz)).length;
    // Słownik kolorów GK (właściciel 2026-12-07, blok GK-KAFELKI): czerwona liczba (pilne) = trzeba działać teraz / coś stoi / po terminie,
    // bursztyn (uwaga) = robota w toku, zwykła liczba (klasa '') = ile czegoś jest, szara (zero) = zero (na Pulpicie zer nie pokazujemy).
    // Zieleni na Pulpicie nie ma. Pole info = klucz definicji „i” w HalaMiary.DEFINICJE (wspolne/klient/miary.js).
    const klasa = (n, zla) => (!n ? 'zero' : zla);
    // „Aktywne awarie” (słownik 2026-12-07): czerwone, gdy któraś zatrzymuje linię albo maszynę; inaczej bursztyn.
    const stoiCos = (wierszeAwarii || []).some(w => w.zatrzymuje);
    // Właściciel 2026-11-26: „Do decyzji · N” — to, co czeka na decyzję tej osoby (W.czekaNaCiebie); czerwony, gdy jest coś pilnego. Pierwszy w rzędzie.
    // „Do decyzji” bez pilnych = bursztyn (jak „Do zatwierdzenia” w słowniku kolorów: robota czeka na Ciebie).
    // P11 (audyt 10.12): podpis kafelka = nazwa sekcji, do której prowadzi („Czeka na Ciebie”), nie „Do decyzji”.
    const doDecyzji = czeka === undefined ? [] : [{ kod: 'czeka', etykieta: 'Czeka na Ciebie', liczba: (czeka || []).length, info: 'pulpit_czeka',
      dopisek: (czeka || []).some(w => w.pilne) ? `${(czeka || []).filter(w => w.pilne).length} pilne` : null,
      klasa: klasa((czeka || []).length, (czeka || []).some(w => w.pilne) ? 'pilne' : 'uwaga') }];
    return doDecyzji.concat([
      { kod: 'stoi', etykieta: naMaszyny ? MASZYNA_STOI : 'Stoi linii', liczba: stoi, klasa: klasa(stoi, 'pilne'), info: naMaszyny ? 'pulpit_stoi_maszyny' : 'pulpit_stoi' },
      { kod: 'awarie', etykieta: 'Aktywne awarie', liczba: (wierszeAwarii || []).length, klasa: klasa((wierszeAwarii || []).length, stoiCos ? 'pilne' : 'uwaga'), info: 'pulpit_awarie' },
      { kod: 'obchody', etykieta: 'Opóźnione zadania cykliczne', liczba: opoznione, klasa: klasa(opoznione, 'pilne'), info: 'pulpit_obchody' },
      // Właściciel 2026-11-18: BHP i jakości nie ma na Pulpicie (są w checklistach); zgłoszenia BHP są w Zlecenia → rodzaj „BHP”.
      // „do odbioru” — tak samo jak chip w Zleceniach (kierownik odbiera albo zwraca); dwie nazwy jednej listy myliły.
      // UI etap 3: krótka etykieta „Zlecenia” + dopisek pod liczbą — „ZLECENIA · 1 DO ODBIORU” łamało się w wąskim kafelku.
      { kod: 'zlecenia', etykieta: 'Zadania', dopisek: doZamkniecia ? `${doZamkniecia} do odbioru` : null, info: 'pulpit_zlecenia', doOdbioru: doZamkniecia,
        liczba: otwarte + doZamkniecia, klasa: klasa(otwarte + doZamkniecia, '') },
      { kod: 'po-terminie', etykieta: 'Zadania po terminie', liczba: spoznione, klasa: klasa(spoznione, 'pilne'), info: 'pulpit_po_terminie' },
    ].concat(bezRaportu === undefined ? [] : [
      // Etap 3: OTWARTE zmiany bez raportu końcowego (2 doby) — to sygnał dla kierownika; nieotwarte z szablonem
      // (np. po weekendzie) to szum, więc są tylko w „Raporty”, zwinięte. Klik prowadzi do „Raporty”.
      { kod: 'bez-raportu', etykieta: 'Zmiany bez raportu', liczba: (bezRaportu || []).filter(b => b.otwarta).length, info: 'pulpit_bez_raportu',
        klasa: klasa((bezRaportu || []).filter(b => b.otwarta).length, 'uwaga') }]).concat(   // B3 (8.12): brak raportu to „uwaga”, nie alarm (K-P1)
      urzadzenia === undefined ? [] : (() => {
      // D78: telefony, w których czekają zapisy (np. osoby, która się nie loguje) — klik pokazuje które i czyje.
      const u = (urzadzenia || []).filter(x => x && x.oczekuje > 0);
      const ile = u.reduce((s, x) => s + x.oczekuje, 0);
      return [{ kod: 'urzadzenia', etykieta: 'Urządzenia z niewysłanymi zapisami', liczba: u.length, info: 'pulpit_urzadzenia',
                dopisek: ile ? H().czekaNaWyslanie(ile) : null, klasa: klasa(u.length, 'uwaga') }];   // B3 (8.12): bursztyn, liczby bez zmian
    })()));
  }

  /* „Czeka na Ciebie” (właściciel 2026-11-26): z wierszy innych rodzajów listy Zleceń (zgloszenia.js → wiersze, filtr „do-zamkniecia”) tylko te,
     przy których zalogowana osoba ma przyciski decyzji (pole `decyzja` — liczy je ten sam kod, który rysuje przyciski). Pilne na górze,
     w grupach od najnowszych (jak w Zleceniach). */
  function czekaNaCiebie(wiersze) {
    return (wiersze || []).filter(w => w && w.decyzja)
      .sort((a, b) => (!!b.pilne - !!a.pilne) || String(b.czas || '').localeCompare(String(a.czas || '')));
  }

  /* Zlecenia OD PREZESA czekające na wykonanie przez zalogowaną osobę (właściciel 2026-11-30: „zlecenia wydane przez Prezesa dla
     kierownika mają być w »Czeka na Ciebie«”). Tylko od Prezesa — zwykłe zadania działu „kierownik” zostają w Zleceniach. Warunek ten sam
     co przycisk „Wykonaj” w panel.js (wierszZlecenia → zrob): dział „kierownik”, w toku, osoba bez wykonawcy albo to ja, rola kierownik/admin.
     Zwraca wiersze W.zlecenia z decyzja = true (W.czekaNaCiebie je przepuszcza). Najpierw zawężamy surową listę — W.zlecenia liczy tylko
     kandydatów, nie całą pamięć przy każdym zdarzeniu. */
  function zleceniaOdPrezesaDlaMnie({ zlecenia: lista, slowniki, pracownicy, stale, teraz, ja }) {
    if (!ja || !((ja.role || []).some(r => r === 'kierownik' || r === 'admin'))) return [];
    const kandydaci = (lista || []).filter(z => {
      const d = (z && z.dane) || {};
      return d.dzial === 'kierownik' && OTWARTE.has(z.status) && (!d.wykonawca || d.wykonawca === ja.id)
        && !!(H().zlecilPrezes && H().zlecilPrezes(z, pracownicy));
    });
    if (!kandydaci.length) return [];
    return zlecenia({ zlecenia: kandydaci, slowniki, pracownicy, stale, teraz, filtr: 'otwarte', ja })
      .filter(z => z.rodzaj === 'kierownik' && z.otwarte).map(z => Object.assign(z, { decyzja: true }));
  }

  /* Liczba na plakietce „Zlecenia” w menu (audyt kodu 2026-11-30, P12): to, co TA osoba może teraz odebrać — te same wiersze co w Zleceniach
     (W.zlecenia: części rozdzielonego zlecenia nie liczą się osobno, lider UR i kierownik KJ — swój dział, Prezes — swoje) i ten sam warunek co
     przycisk „Odbierz” (moznaOdebrac). mozeOdbierac = rola ma w kontrakcie zlecenie.zamkniete (konto ekranu nie — wtedy 0). */
  function plakietkaZlecen({ zlecenia: lista, slowniki, pracownicy, stale, teraz, ja, mozeOdbierac }) {
    if (!mozeOdbierac) return 0;
    return zlecenia({ zlecenia: lista, slowniki, pracownicy, stale, teraz, filtr: 'do-zamkniecia', ja }).filter(z => z.moznaOdebrac).length;
  }

  /* Które kafelki pokazać (szlif UI 2026-10-12): rząd zer na monitorze to szum, w którym ginie jedyna ważna liczba —
     zostają tylko kafelki z liczbą większą od zera. Gdy nie zostaje żaden, ekran mówi spokojnie „Wszystko w porządku”
     (spokoj = true), zamiast pustego miejsca, które wyglądałoby na błąd. */
  function kafelkiDoPokazania(lista) {
    const widoczne = (lista || []).filter(k => k && k.liczba > 0);
    return { kafelki: widoczne, spokoj: !widoczne.length };
  }

  /* Pulpit bez kafelków (decyzja właściciela 2026-12-12: „po co mi te kafelki na górze”, gdy awarie stoją na samej górze).
     Liczby, które nie mają własnej sekcji, idą do nagłówka „Aktualna zmiana” (zmiana) i do jednej cichej linii pod filtrami (uwagi).
     „Stoi linii” i „Aktywne awarie” są w nagłówku „Awarie”, „Czeka na Ciebie” ma własny licznik — tu ich nie powtarzamy.
     Wejście: lista z W.kafelki (te same wyliczenia i filtry co dotąd). Zera pomijamy. `cel` = dokąd prowadzi dotknięcie
     (panel.js; brak = sama liczba). Tak samo na monitorze (konto „ekran”) — kafelków liczb Panel już nie rysuje. */
  function liczbyPulpitu(lista) {
    const k = kod => (lista || []).find(x => x && x.kod === kod) || {};
    const zmiana = [], uwagi = [];
    const dodaj = (gdzie, kod, napis, liczba, klasa, cel, info, dopisek) => {
      if (liczba > 0) gdzie.push({ kod, napis: `${napis}: ${liczba}`, liczba, klasa, cel: cel || null, info: info || null, dopisek: dopisek || null });
    };
    dodaj(zmiana, 'obchody', 'Opóźnione zadania cykliczne', k('obchody').liczba, 'alarm', null, k('obchody').info);
    dodaj(zmiana, 'po-terminie', 'Po terminie', k('po-terminie').liczba, 'alarm', 'po-terminie', k('po-terminie').info);
    dodaj(zmiana, 'do-odbioru', 'Do odbioru', k('zlecenia').doOdbioru, 'uwaga', 'do-odbioru', k('zlecenia').info);
    dodaj(uwagi, 'bez-raportu', 'Zmiany bez raportu', k('bez-raportu').liczba, 'uwaga', 'bez-raportu', k('bez-raportu').info);
    dodaj(uwagi, 'urzadzenia', 'Urządzenia z niewysłanymi zapisami', k('urzadzenia').liczba, 'uwaga', 'urzadzenia', k('urzadzenia').info, k('urzadzenia').dopisek);
    // Spokojne zdanie „Wszystko w porządku”: nic nie stoi, nie ma aktywnych awarii ani spóźnień (zadania do odbioru mu nie przeszkadzają).
    const spokoj = !['stoi', 'awarie', 'obchody', 'po-terminie'].some(kod => k(kod).liczba > 0);
    return { zmiana, uwagi, spokoj };
  }

  // ------------------------------------------------------------ zlecenia stałe (D31)

  const DNI = ['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'];
  const DNI_NAZWY = ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'];
  const zmianySl = slowniki => {
    const z = (slowniki && slowniki.zmiany) || {};
    return Object.keys(z).length ? z : { I: { nazwa: 'Zmiana I', od: '06:00', do: '14:00' }, II: { nazwa: 'Zmiana II', od: '14:00', do: '22:00' },
                                          III: { nazwa: 'Zmiana III', od: '22:00', do: '06:00' } };
  };

  /* Plan zmian zakładu (D95) ze słowników albo null — każde liczenie zmiany i wystąpień dostaje go razem ze słownikiem zmian. */
  const planSl = slowniki => (slowniki && slowniki.plan_zmian) || null;

  /* [1,2,3,4,5] → „pn–pt”, [1,3,5] → „pn, śr, pt”, wszystkie → „codziennie”. */
  function dniPoLudzku(dni) {
    const d = [...new Set(dni || [])].filter(x => x >= 1 && x <= 7).sort((a, b) => a - b);
    if (d.length === 7) return 'codziennie';
    const czesci = [];
    for (let i = 0; i < d.length;) {
      let j = i;
      while (j + 1 < d.length && d[j + 1] === d[j] + 1) j++;
      if (j - i >= 2) czesci.push(`${DNI[d[i] - 1]}–${DNI[d[j] - 1]}`);
      else for (let k = i; k <= j; k++) czesci.push(DNI[d[k] - 1]);
      i = j + 1;
    }
    return czesci.join(', ') || '—';
  }

  /* Zmiany inne w wybrane dni (harmonogram.zmiany_wg_dni, np. {"6":["I"]}) → „sb: tylko I”; bez nich pusty tekst. */
  function wgDniPoLudzku(h, wszystkie) {
    const wg = h.zmiany_wg_dni || {};
    const czesci = Object.keys(wg).map(Number).filter(d => d >= 1 && d <= 7).sort((a, b) => a - b).map(d => {
      const z = wszystkie.filter(k => (wg[d] || []).includes(k));
      return `${DNI[d - 1]}: ${z.length === 1 ? 'tylko ' : ''}${z.join(', ')}`;
    });
    return czesci.join('; ');
  }

  /* Harmonogram jednym zdaniem (lista zleceń stałych): „pn–pt, zmiana I, do 10:00”,
     „codziennie, każda zmiana, do końca zmiany”, „1. dnia miesiąca, do końca zmiany”. */
  function harmonogramPoLudzku(s, slowniki) {
    const h = (s && s.harmonogram) || {}, t = (s && s.termin) || {};
    if (h.rodzaj === 'reczny') return 'zlecasz sam („Zleć teraz”)';
    const kiedy = kiedyPoLudzku(h);
    const wszystkie = Object.keys(zmianySl(slowniki));
    const zm = (h.zmiany || []).filter(z => wszystkie.includes(z));
    const wgDni = wgDniPoLudzku(h, wszystkie);
    const baza = !zm.length ? null : wszystkie.every(z => zm.includes(z)) ? 'każda zmiana'
      : `${zm.length === 1 ? 'zmiana' : 'zmiany'} ${wszystkie.filter(z => zm.includes(z)).join(', ')}`;
    const zmiany = baza ? (wgDni ? `${baza} (${wgDni})` : baza) : wgDni || null;
    const termin = t.rodzaj === 'godzina' ? `do ${t.godzina}` : t.rodzaj === 'minuty' ? `w ciągu ${H().formatCzasu((+t.minuty || 0) * MIN)}` : 'do końca zmiany';
    const powtorz = h.co_min > 0 ? `co ${H().formatCzasu(h.co_min * MIN)} w ciągu zmiany` : null;
    return [kiedy, zakresPoLudzku(h), zmiany, powtorz, termin].filter(Boolean).join(', ');
  }

  // ------------------------------------------------------------ D71: kalendarz zleceń stałych i „dla kogo”
  // Właściciel 2026-10-15: „Pozwalaj zlecać kier. zak. zlecenia cykliczne, które można wrzucić wszystkim i powtarzają się
  // same. Dodaj do aplikacji kalendarz, żeby móc też wybierać dni zleceń.” Badanie podobnych narzędzi:
  // wspolne/BADANIE-ZLECENIA-CYKLICZNE.md — stąd podgląd dni przed zapisem, gotowe opcje i licznik adresatów.

  const MIESIACE = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień',
                    'październik', 'listopad', 'grudzień'];
  const KTORY_M = ['pierwszy', 'drugi', 'trzeci', 'czwarty', 'ostatni'];
  const KTORY_Z = ['pierwsza', 'druga', 'trzecia', 'czwarta', 'ostatnia'];   // środa, sobota, niedziela
  const DNI_TYGODNIA_MIANOWNIK = ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'];
  const odmiana = (n, jeden, kilka, wiele) => n === 1 ? jeden : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) ? kilka : wiele;
  /* „2026-10-07” → „7.10” (rok, gdy inny niż rokTeraz). */
  function dzienPL(data, rokTeraz) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data || '');
    if (!m) return data || '';
    return `${+m[3]}.${m[2]}${rokTeraz && +m[1] !== rokTeraz ? `.${m[1]}` : ''}`;
  }
  /* „pierwszy poniedziałek miesiąca”, „ostatnia środa miesiąca”. */
  function ktoryDzienPoLudzku(tydzien, dzienTygodnia) {
    const z = [3, 6, 7].includes(dzienTygodnia);
    return `${(z ? KTORY_Z : KTORY_M)[(tydzien || 1) - 1]} ${DNI_TYGODNIA_MIANOWNIK[(dzienTygodnia || 1) - 1]} miesiąca`;
  }
  function kiedyPoLudzku(h) {
    if (h.rodzaj === 'codziennie') return 'codziennie';
    if (h.rodzaj === 'dni_tygodnia') {
      const co = parseInt(h.co_tygodni, 10) || 1;
      return co > 1 ? `co ${co} ${odmiana(co, 'tydzień', 'tygodnie', 'tygodni')}: ${dniPoLudzku(h.dni)}` : dniPoLudzku(h.dni);
    }
    if (h.rodzaj === 'miesiecznie') return h.tydzien ? ktoryDzienPoLudzku(h.tydzien, h.dzien_tygodnia) : `${h.dzien_miesiaca}. dnia miesiąca`;
    if (h.rodzaj === 'co_dni') return `co ${h.co} dni`;
    if (h.rodzaj === 'daty') {
      const d = [...(h.daty || [])].sort();
      return `w ${d.length} ${odmiana(d.length, 'wybrany dzień', 'wybrane dni', 'wybranych dni')}: ${d.slice(0, 4).map(x => dzienPL(x)).join(', ')}${d.length > 4 ? ` (+${d.length - 4})` : ''}`;
    }
    return '—';
  }
  /* „od 5.10”, „5.10–20.11”, „bez świąt”, „pominięte: 2 dni”. */
  function zakresPoLudzku(h) {
    const cz = [];
    if (h.od && h.do) cz.push(`${dzienPL(h.od)}–${dzienPL(h.do)}`);
    else if (h.od && h.rodzaj !== 'daty') cz.push(`od ${dzienPL(h.od)}`);
    else if (h.do) cz.push(`do dnia ${dzienPL(h.do)}`);
    if (h.bez_swiat === true) cz.push('bez świąt');
    const p = (h.pomin || []).length;
    if (p) cz.push(`pominięte: ${p} ${odmiana(p, 'dzień', 'dni', 'dni')}`);
    return cz.join(', ') || null;
  }

  /* D76 / P18 (właściciel 2026-10-19: „Tak, stałe też przez kierownika”): działy zapisanego, w których hub da wystąpienie
     kierownikowi działu (do_kierownika) — autor (s.autor: kierownik zakładu albo admin), tryb „dział” bez osoby, dział
     z kierownikiem (UR, KJ). Ta sama reguła co hub (do_kierownika w _zlec_wystapienie ↔ Hala.doKierownika).
     [{ kod, nazwa, kierownik }] — kierownik = nazwa roli („Lider Utrzymania Ruchu”). */
  function kierownicyStalego(s, stale, pracownicy) {
    const x = s || {};
    if (x.kazdy === true || x.wykonawca || (Array.isArray(x.wykonawcy) && x.wykonawcy.length)) return [];
    const autor = (pracownicy || []).find(p => p && p.id === x.autor);
    const dz = (stale && stale.dzialy) || [];
    const lista = Array.isArray(x.dzialy) && x.dzialy.length ? x.dzialy : [x.dzial];
    return lista.filter(kod => H().doKierownika({ dzial: kod }, autor ? autor.role : [], dz)).map(kod => {
      const d = dz.find(y => y.kod === kod) || {};
      return { kod, nazwa: d.nazwa || kod, kierownik: (((stale && stale.role) || {})[d.rola_kierownika]) || 'kierownik działu' };
    });
  }

  /* „Dla kogo” jednym zdaniem: „Wszystkie działy · każdy osobno”, „UR, KJ · po jednym zleceniu na dział”,
     „3 osoby: Jan K., Ewa M., Piotr N.”, „UR · Jan Kowalski”, D76: „Utrzymanie Ruchu → Lider Utrzymania Ruchu”. */
  function dlaKogoPoLudzku(s, stale, pracownicy) {
    const zwykle = dlaKogoBezKierownika(s, stale, pracownicy);
    const k = kierownicyStalego(s, stale, pracownicy);
    return k.length ? `${zwykle} → ${k.map(x => x.kierownik).join(', ')}` : zwykle;
  }
  function dlaKogoBezKierownika(s, stale, pracownicy) {
    const wszystkie = ((stale && stale.dzialy) || []);
    const nazwy = new Map(wszystkie.map(d => [d.kod, d.nazwa]));
    const lista = Array.isArray(s.dzialy) && s.dzialy.length ? s.dzialy : [s.dzial];
    const dzialy = wszystkie.length > 1 && lista.length === wszystkie.length ? 'Wszystkie działy' : lista.map(d => nazwy.get(d) || d).join(', ');
    if (s.kazdy === true) return `${dzialy} · każdy osobno`;
    if (Array.isArray(s.wykonawcy) && s.wykonawcy.length) {
      const n = s.wykonawcy.length;
      const imiona = s.wykonawcy.slice(0, 3).map(id => nazwaPracownika(pracownicy, id) || id).join(', ');
      return `${n} ${odmiana(n, 'osoba', 'osoby', 'osób')}: ${imiona}${n > 3 ? ` (+${n - 3})` : ''} · każda osobno`;
    }
    if (s.wykonawca) return `${dzialy} · ${nazwaPracownika(pracownicy, s.wykonawca) || s.wykonawca}`;
    if (s.linia === LINIA_KAZDA) return `${dzialy} · każda linia osobno`;
    return lista.length > 1 ? `${dzialy} · po jednym zadaniu na dział` : dzialy;
  }

  /* Licznik przed zapisem („trafi do 14 osób”) — ta sama reguła co hub (Hala.celeStalego ↔ cele_stalego). */
  function adresaciPoLudzku(s, stale, pracownicy, slowniki, data) {
    let cele = [];
    try { cele = H().celeStalego(s, (stale && stale.dzialy) || [], pracownicy || [], slowniki || {}, data); } catch (e) { cele = []; }
    const linie = s.linia === LINIA_KAZDA ? Object.keys((slowniki && slowniki.linie) || {}).length || 1 : 1;
    const n = cele.length * linie;
    if (!n) return { liczba: 0, tekst: 'Nikt nie dostanie tego zadania — zaznacz osoby albo sprawdź urlopy.', alarm: true };
    if (s.kazdy === true || (Array.isArray(s.wykonawcy) && s.wykonawcy.length))
      return { liczba: n, tekst: `Trafi do ${n} ${odmiana(n, 'osoby', 'osób', 'osób')} — każda dostaje własne zadanie${linie > 1 ? ' na każdej linii' : ''}.` };
    // D76 / P18: od kierownika zakładu (admina) dla UR/KJ bez osoby — do kierownika działu, on przekaże albo rozdzieli.
    const k = kierownicyStalego(s, stale, pracownicy);
    const doKier = k.length === 1 ? `Dział ${k[0].nazwa} — ${n === 1 ? 'trafi' : 'trafiają'} do: ${k[0].kierownik} (przekaże albo rozdzieli w dziale).`
      : k.length ? `${k.map(x => x.nazwa).join(', ')} — trafiają do: ${k.map(x => x.kierownik).join(', ')} (każdy przekaże albo rozdzieli w swoim dziale).` : '';
    if (n > 1) return { liczba: n, tekst: `${n} ${odmiana(n, 'zadanie', 'zadania', 'zadań')} za każdym razem — ${linie > 1 ? 'po jednym na linię' : 'po jednym na dział'}; ${k.length ? doKier : 'zrobi je jedna osoba z działu.'}` };
    if (k.length) return { liczba: 1, tekst: doKier, kierownik: true };
    return { liczba: 1, tekst: s.wykonawca ? 'Jedno zadanie dla wybranej osoby.' : 'Jedno zadanie dla działu — zrobi je pierwsza osoba, która je weźmie.' };
  }

  function dataIso(rok, miesiac, dzien) { return new Date(Date.UTC(rok, miesiac - 1, dzien)).toISOString().slice(0, 10); }
  /* Siatka miesiąca od poniedziałku: [{data, dzien, wMiesiacu, weekend}] — 4 do 6 pełnych tygodni. */
  function siatkaMiesiaca(rok, miesiac) {
    const pierwszy = Date.UTC(rok, miesiac - 1, 1);
    const przes = (new Date(pierwszy).getUTCDay() + 6) % 7;
    const dni = new Date(Date.UTC(rok, miesiac, 0)).getUTCDate();
    return Array.from({ length: Math.ceil((przes + dni) / 7) * 7 }, (_, i) => {
      const d = new Date(pierwszy + (i - przes) * 86400000);
      return { data: d.toISOString().slice(0, 10), dzien: d.getUTCDate(), wMiesiacu: d.getUTCMonth() === miesiac - 1, weekend: i % 7 >= 5 };
    });
  }
  /* Czy dzień wypadłby, gdyby nie „pomiń” albo „bez świąt” (podgląd pokazuje go przekreślony z powodem). */
  function powodPominiecia(h, data) {
    if (!h || h.rodzaj === 'reczny' || H().dzienHarmonogramu(h, data)) return null;
    if ((h.pomin || []).includes(data) && H().dzienHarmonogramu(Object.assign({}, h, { pomin: [] }), data)) return 'pominięty';
    const swieto = H().swietaPL(+data.slice(0, 4))[data];
    if (swieto && h.bez_swiat === true && H().dzienHarmonogramu(Object.assign({}, h, { bez_swiat: false, pomin: [] }), data)) return swieto;
    return null;
  }
  /* Podgląd w oknie zlecenia stałego: miesiąc z dniami wystąpień, pominiętymi i świętami (dotknięcie dnia przełącza). */
  function podgladKalendarza(h, rok, miesiac, dzis) {
    return { tytul: `${MIESIACE[miesiac - 1]} ${rok}`, dni: siatkaMiesiaca(rok, miesiac).map(c => {
      const swieto = H().swietaPL(+c.data.slice(0, 4))[c.data] || null;
      return Object.assign(c, { swieto, jest: !!h && H().dzienHarmonogramu(h, c.data), pominiety: powodPominiecia(h, c.data),
                                dzis: c.data === dzis, przeszly: c.data < dzis });
    }) };
  }
  /* Dotknięcie dnia w kalendarzu: przy „wybranych dniach” — dodaj albo zabierz dzień; przy regule — pomiń ten dzień
     albo przywróć (seria i jej wyjątki zostają nietknięte, jak „tylko to wystąpienie” w Google Calendar). */
  function przelaczDzien(h, data) {
    const zmien = (lista, x) => (lista || []).includes(x) ? lista.filter(y => y !== x) : [...(lista || []), x].sort();
    if (h.rodzaj === 'daty') return Object.assign({}, h, { daty: zmien(h.daty, data) });
    if (!H().dzienHarmonogramu(Object.assign({}, h, { pomin: [] }), data)) return h;    // tego dnia i tak nic — nic do pominięcia
    return Object.assign({}, h, { pomin: zmien(h.pomin, data) });
  }
  /* Najbliższe wystąpienia (do ile) i dni pominięte w tym samym oknie — „Najbliższe: …; pominięte: 11.11 (święto)”. */
  function najblizszeWystapienia(kod, s, teraz, slowniki, ile) {
    const wynik = { terminy: [], pominiete: [] };
    if (!s || ((s.harmonogram || {}).rodzaj || 'reczny') === 'reczny') return wynik;
    const l = H().lokalny(teraz);
    for (let i = 0; i <= 92 && wynik.terminy.length < (ile || 5); i++) {
      const data = dataIso(l.rok, l.miesiac, l.dzien + i);
      const powod = powodPominiecia(s.harmonogram, data);
      if (powod) wynik.pominiete.push({ data, powod, opis: `${dzienPL(data)} (${powod})` });
      let lista = [];
      try { lista = H().wystapieniaStale(kod || 'podglad', s, data, zmianySl(slowniki), planSl(slowniki)); } catch (e) { lista = []; }
      for (const w of lista) {
        const start = Date.parse(w.start), termin = Date.parse(w.termin);
        if (termin <= teraz || wynik.terminy.length >= (ile || 5)) continue;
        wynik.terminy.push({ start, opis: `${dzienPoLudzku(start, teraz)} ${godzina(start)}${w.zmiana && (s.harmonogram.zmiany || []).length ? ` (${w.zmiana.split('/')[1]})` : ''}` });
      }
    }
    return wynik;
  }
  /* Okno wzorca: macierz { dzień: [zmiany] } (kto na której zmianie pracuje w który dzień) → pola harmonogramu.
     `zmiany` = najczęstszy zestaw (dni bez wyjątku), `zmiany_wg_dni` tylko dla dni, które się od niego różnią
     (np. sobota tylko zmiana I → {"6":["I"]}); brak wyjątków = pusty obiekt, czyli harmonogram jak dotąd. */
  function zmianyDniZMacierzy(macierz, dni) {
    const dniLista = [...new Set(dni || [])].map(Number).filter(d => d >= 1 && d <= 7).sort((a, b) => a - b);
    const zestaw = d => [...new Set((macierz && macierz[d]) || [])].sort();
    const licznik = new Map();
    for (const d of dniLista) licznik.set(zestaw(d).join('|'), (licznik.get(zestaw(d).join('|')) || 0) + 1);
    const najczestszy = [...licznik.entries()].sort((a, b) => b[1] - a[1])[0];
    const baza = najczestszy ? (najczestszy[0] ? najczestszy[0].split('|') : []) : [];
    const wyjatki = {};
    for (const d of dniLista) if (zestaw(d).join('|') !== baza.join('|')) wyjatki[d] = zestaw(d);
    return { zmiany: baza, zmiany_wg_dni: wyjatki };
  }

  /* Wersja kontraktu od 1.34.0 zna harmonogram.zmiany_wg_dni — wcześniej hub zleciłby we wszystkie dni wszystkie zmiany
     wzorca, więc okno nie oferuje wtedy różnych zmian w różne dni. */
  function kontraktOd(kontrakt, b) {
    const a = String((kontrakt && kontrakt.wersja) || '').split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((a[i] || 0) !== b[i]) return (a[i] || 0) > b[i];
    return true;
  }
  const obslugujeZmianyWgDni = kontrakt => kontraktOd(kontrakt, [1, 34, 0]);
  /* Wymóg pozycji „RCP” (odklikanie ludzi zmiany zamiast zdjęcia) zna serwer od kontraktu 1.35.0 — wcześniej okno go nie oferuje. */
  const obslugujeWymogRcp = kontrakt => kontraktOd(kontrakt, [1, 35, 0]);

  /* „Wklej listę”: jedna pozycja w wierszu, opcjonalnie „g:mm nazwa”; punktory i numery z początku wiersza znikają. */
  function pozycjeZTekstu(tekst) {
    return String(tekst || '').split(/\r?\n/).map(w => w.trim().replace(/^(?:[-*•–]|\d{1,2}[.)])\s+/, '')).filter(Boolean).map(w => {
      const m = /^(\d{1,3}:[0-5]\d)\s+(\S.*)$/.exec(w);
      return m ? { godzina: m[1], nazwa: m[2].trim() } : { godzina: '', nazwa: w };
    });
  }

  /* Co zrobi „Pomiń dzisiaj” przy wzorcu: 'pomin', 'przywroc' (dziś już pominięty) albo null (dziś i tak nic się nie zleca). */
  function pominDzisiajAkcja(s, dzis) {
    const h = (s && s.harmonogram) || {};
    if (!s || s.aktywny === false || !h.rodzaj || h.rodzaj === 'reczny') return null;
    if (powodPominiecia(h, dzis) === 'pominięty') return 'przywroc';
    return H().dzienHarmonogramu(h, dzis) ? 'pomin' : null;
  }

  /* „Dodaj sobotę (zmiana I) do wybranych checklist”: checklisty zlecane co tydzień w wybrane dni, bez soboty. Każda dostaje
     sobotę i zmiany_wg_dni {"6":[pierwsza zmiana]}, reszta bez zmian — pokazujemy „przed” i „po” przed zapisem. */
  function doDodaniaSoboty(slowniki) {
    const pierwsza = Object.keys(zmianySl(slowniki))[0];
    return Object.entries((slowniki && slowniki.zlecenia_stale) || {}).filter(([, s]) => {
      const h = (s && s.harmonogram) || {};
      return s && s.aktywny !== false && Array.isArray(s.pozycje) && s.pozycje.length > 0 && h.rodzaj === 'dni_tygodnia'
        && (parseInt(h.co_tygodni, 10) || 1) === 1 && !(h.dni || []).includes(6);
    }).map(([kod, s]) => {
      const h = s.harmonogram;
      // Wzorzec, który i tak chodzi tylko na pierwszej zmianie, nie potrzebuje wyjątku — sobota pójdzie tak samo jak reszta dni.
      const tylkoPierwsza = !(h.zmiany || []).length || (h.zmiany.length === 1 && h.zmiany[0] === pierwsza);
      const dni = [...(h.dni || []), 6].sort((a, b) => a - b);
      const wartosc = Object.assign({}, s, { harmonogram: Object.assign({}, h, tylkoPierwsza ? { dni } : { dni, zmiany_wg_dni: Object.assign({}, h.zmiany_wg_dni, { 6: [pierwsza] }) }) });
      return { kod, tytul: s.tytul || kod, przed: harmonogramPoLudzku(s, slowniki), po: harmonogramPoLudzku(wartosc, slowniki), wartosc };
    }).sort((a, b) => a.tytul.localeCompare(b.tytul, 'pl'));
  }

  /* „Duplikuj”: pola okna z kopii wzorca na wybrane zmiany i działy; pozycje bez id (kopia nie dzieli odhaczeń). */
  function duplikatStalego(s, { zmiany, dzialy }) {
    const k = stalyDoFormularza(s);
    k.pozycje.forEach(p => { delete p.id; });
    Object.assign(k, { tytul: `${s.tytul} (kopia)`, zmiany: zmiany.slice(), zmiany_wg_dni: {} });
    if (dzialy.length) Object.assign(k, { dzial: dzialy[0], dzialy: dzialy.slice() });
    return k;
  }

  /* Zakładka „📅 Kalendarz” (Zlecenia): miesiąc — co dnia zlecą zapisane stałe (i zaplanowane na później, D47).
     Dzień: [{kod?, id?, tytul, godziny, dla, pominiety?, zaplanowane?, checklista?}]. Przeszłe dni też (to, co miało być). */
  function kalendarzZlecen({ slowniki, pracownicy, stale, zlecenia, rok, miesiac, teraz, roleZlecajacych }) {
    const dzis = dzienZakladu(teraz);
    const zm = zmianySl(slowniki);
    const wpisy = Object.entries((slowniki && slowniki.zlecenia_stale) || {})
      .filter(([, s]) => s && s.aktywny !== false && ((s.harmonogram || {}).rodzaj || 'reczny') !== 'reczny');
    const plan = (zlecenia || []).filter(z => z.status === 'zaplanowane' && z.dane && z.dane.zaplanowane_na);
    const dni = siatkaMiesiaca(rok, miesiac).map(c => {
      const pozycje = [];
      for (const [kod, s] of wpisy) {
        let lista = [];
        try { lista = H().wystapieniaStale(kod, s, c.data, zm, planSl(slowniki)); } catch (e) { lista = []; }
        const dla = dlaKogoPoLudzku(s, stale, pracownicy);
        const checklista = Array.isArray(s.pozycje) && s.pozycje.length > 0;
        if (lista.length) {
          // Przegląd 2026-12-05: zapisane, którego serwer NIE zleci (autor nieaktywny albo bez roli — ta sama reguła co lista Zapisanych),
          // kalendarz pokazywał jak każde inne. Teraz z ostrzeżeniem i bez liczenia do „N zleceń tego dnia”.
          const nieZleca = roleZlecajacych ? autorNieZleca(s, pracownicy, roleZlecajacych) : null;
          pozycje.push({ kod, tytul: s.tytul || kod, dla, checklista, godziny: [...new Set(lista.map(w => godzina(Date.parse(w.start))))], nieZleca,
                         start: Date.parse(lista[0].start), szczegoly: szczegolyStalego(s, lista, zm, slowniki, stale, pracownicy) });
        } else {
          const powod = powodPominiecia(s.harmonogram, c.data);
          if (powod) pozycje.push({ kod, tytul: s.tytul || kod, dla, checklista, godziny: [], pominiety: powod, start: Infinity });
        }
      }
      for (const z of plan) {
        const start = Date.parse(z.dane.zaplanowane_na);
        if (dzienZakladu(start) === c.data)
          pozycje.push({ id: z.id, tytul: z.dane.tytul || 'Zadanie', dla: dlaKogoPoLudzku(z.dane, stale, pracownicy), godziny: [godzina(start)], zaplanowane: true, start,
                         szczegoly: szczegolyZaplanowanego(z.dane, start, slowniki) });
      }
      // Co faktycznie zlecono tego dnia (dzień, który już był albo trwa): numer, status — kierownik widzi, co się stało z zaplanowanym.
      const zlecone = (zlecenia || []).filter(z => z.status !== 'zaplanowane' && z.dane && z.dane.czas_zlecenia && dzienZakladu(Date.parse(z.dane.czas_zlecenia)) === c.data)
        .map(z => ({ id: z.id, numer: z.numer || '—', tytul: z.dane.tytul || '', status: etykietaZlecenia(z, z.dane), godz: godzina(Date.parse(z.dane.czas_zlecenia)),
                     checklista: Array.isArray(z.dane.pozycje) && z.dane.pozycje.length > 0, stale: !!z.dane.stale,
                     postep: Array.isArray(z.dane.pozycje) && z.dane.pozycje.length ? H().postepPozycji(z.dane) : null }))
        .sort((a, b) => (a.godz < b.godz ? -1 : 1));
      pozycje.sort((a, b) => a.start - b.start || a.tytul.localeCompare(b.tytul, 'pl'));
      return Object.assign(c, { pozycje, zlecone, dzis: c.data === dzis, przeszly: c.data < dzis,
                                swieto: H().swietaPL(+c.data.slice(0, 4))[c.data] || null,
                                liczba: pozycje.filter(p => !p.pominiety && !p.nieZleca).length });
    });
    return { tytul: `${MIESIACE[miesiac - 1]} ${rok}`, dni };
  }

  /* Szczegóły zapisanego zlecenia na jeden dzień (okno dnia w kalendarzu): na której zmianie, od której do której godziny, kto dostaje,
     co trzeba zrobić i — przy checkliście — każda pozycja z godziną, opisem i maszynami. Te same wystąpienia, które zleci serwer. */
  function szczegolyStalego(s, lista, zm, slowniki, stale, pracownicy) {
    const maszynyNazwy = ms => ms.map(m => (((slowniki && slowniki.maszyny) || {})[m] || {}).nazwa || m);
    return {
      opis: s.opis || '', pilne: s.priorytet === 'pilne', dla: dlaKogoPoLudzku(s, stale, pracownicy),
      linia: s.linia === LINIA_KAZDA ? 'każda linia osobno' : s.linia ? nazwaLinii(slowniki, s.linia) : '',
      maszyny: maszynyNazwy(H().maszynyPozycji(s)),
      wymagania: [s.wymagaj_zdjecia === true ? 'zdjęcie' : '', s.wymagaj_notatki === true ? 'notatka' : '', s.wymagaj_skanu === true ? 'skan QR' : ''].filter(Boolean),
      harmonogram: harmonogramPoLudzku(s, slowniki),
      wystapienia: lista.map(w => ({
        zmiana: (zm[String(w.zmiana).split('/')[1]] || {}).nazwa || (String(w.zmiana).split('/')[1] ? `Zmiana ${String(w.zmiana).split('/')[1]}` : ''),
        start: godzina(Date.parse(w.start)), termin: godzina(Date.parse(w.termin)), od: w.od ? godzina(Date.parse(w.od)) : '',
        pozycje: (Array.isArray(s.pozycje) ? H().pozycjeWystapienia(s.pozycje, w.start, w.termin) : []).map(p => ({
          nazwa: p.nazwa || '', opis: p.opis || '', godz: p.termin ? godzina(Date.parse(p.termin)) : '', od: p.od ? godzina(Date.parse(p.od)) : '',
          maszyny: maszynyNazwy(H().maszynyPozycji(p)), skan: p.wymagaj_skanu === true, zdjecie: p.wymagaj_zdjecia === true, notatka: p.wymagaj_notatki === true, rcp: p.wymagaj_rcp === true })),
      })),
    };
  }
  function szczegolyZaplanowanego(d, start, slowniki) {
    const maszyny = (Array.isArray(d.maszyny) && d.maszyny.length ? d.maszyny : d.maszyna ? [d.maszyna] : [])
      .map(m => (((slowniki && slowniki.maszyny) || {})[m] || {}).nazwa || m);
    return { opis: d.opis || '', pilne: d.priorytet === 'pilne', maszyny,
             wymagania: [d.wymagaj_zdjecia === true ? 'zdjęcie' : '', d.wymagaj_notatki === true ? 'notatka' : '', d.wymagaj_skanu === true ? 'skan QR' : ''].filter(Boolean),
             wystapienia: [{ zmiana: '', start: godzina(start), termin: d.termin ? godzina(Date.parse(d.termin)) : '', od: '', pozycje: [] }] };
  }

  /* Lista najbliższych dni (właściciel 2026-10-27: „widok przyszłych zleceń zleconych na kolejne dni”): co dnia zlecą zapisane
     stałe i co jest zaplanowane na później — od dziś na `dni` dni naprzód, tylko dni, w których coś jest. Te same reguły
     co kalendarz (jedno źródło). */
  function agendaZlecen({ slowniki, pracownicy, stale, zlecenia, teraz, dni, roleZlecajacych }) {
    const dzis = dzienZakladu(teraz);
    const [r, m, d] = dzis.split('-').map(Number);
    const koniec = new Date(Date.UTC(r, m - 1, d + (dni || 14))).toISOString().slice(0, 10);
    const dniMap = new Map();
    for (let i = 0, rok = r, mies = m; i < 8; i++) {
      const k = kalendarzZlecen({ slowniki, pracownicy, stale, zlecenia, rok, miesiac: mies, teraz, roleZlecajacych });
      for (const c of k.dni) if (c.data >= dzis && c.data <= koniec && !dniMap.has(c.data)) dniMap.set(c.data, c);
      if (`${rok}-${String(mies).padStart(2, '0')}-28` > koniec) break;
      mies++; if (mies > 12) { mies = 1; rok++; }
    }
    return [...dniMap.values()].sort((a, b) => (a.data < b.data ? -1 : 1))
      .map(c => ({ data: c.data, dzis: c.data === dzis, swieto: c.swieto, pozycje: c.pozycje.filter(p => !p.pominiety),
                   pominiete: c.pozycje.filter(p => p.pominiety) }))
      .filter(c => c.pozycje.length);
  }

  /* Kalendarz Zleceń czytelniej (przegląd 2026-12-05; właściciel: „nieczytelne oznaczenia, trudno przechodzić między dniami”):
     licznik z odmienionym słowem („3 zlecenia”, nie „3 zleceń”), opis dnia dla czytnika ekranu i podpowiedzi oraz sąsiedni dzień
     dla strzałek w oknie dnia (także przez granicę miesiąca i roku). */
  const slowoZlecen = n => odmiana(n, 'zadanie', 'zadania', 'zadań');
  // Napis obok „X/Y” na karcie obchodu: następna pozycja, „Wszystko zrobione” TYLKO przy X = Y (przegląd 15.12, B2: po zwrocie
  // jednej pozycji karta mówiła „6/7 · Wszystko zrobione”, bo brak następnej pozycji brano za koniec), „Brak planu” przy Y = 0.
  const stanPostepuKarty = k => k.najblizsza ? 'nastepne' : !k.wszystkie ? 'brak' : k.zrobione >= k.wszystkie ? 'wszystko' : '';
  function opisDniaKalendarza(c) {
    const dt = (new Date(`${c.data}T12:00:00Z`).getUTCDay() + 6) % 7;
    // Czytelność 2 (pkt 16): miesiąc pokazuje wyjątki samymi znakami — podpowiedź i czytnik ekranu mówią je słowami.
    const w = wyjatkiDnia(c);
    const wyjatki = WYJATKI_KALENDARZA.filter(x => x.kod !== 'swieto' && w[x.kod]).map(x => `; ${x.napis}: ${w[x.kod]}`).join('');
    return `${DNI_NAZWY[dt]}, ${dataDluga(`${c.data}T12:00:00Z`)}${c.dzis ? ' (dziś)' : ''}${c.swieto ? `, ${c.swieto}` : ''}: `
      + (c.liczba ? `${c.liczba} ${slowoZlecen(c.liczba)}` : 'nic zaplanowanego') + wyjatki;
  }
  function sasiedniDzien(data, krok) {
    const [r, m, d] = String(data).split('-').map(Number);
    return new Date(Date.UTC(r, m - 1, d + krok)).toISOString().slice(0, 10);
  }

  /* Widok „Tydzień” kalendarza (właściciel 2026-12-05, wariant A): 7 dni od poniedziałku, każdy dzień z pełnymi tytułami — te same
     komórki co miesiąc (kalendarzZlecen — jedno źródło reguł), tylko wycięte z siatki miesiąca, w którym leży poniedziałek
     (siatka miesiąca zawsze obejmuje cały tydzień każdego swojego dnia). Tytuł „7–13 grudnia 2026” (zakresDniPoLudzku). */
  const MIESIACE_DOPELNIACZ = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września',
                               'października', 'listopada', 'grudnia'];
  function poczatekTygodnia(data) {
    const [r, m, d] = String(data).split('-').map(Number);
    const przes = (new Date(Date.UTC(r, m - 1, d)).getUTCDay() + 6) % 7;
    return new Date(Date.UTC(r, m - 1, d - przes)).toISOString().slice(0, 10);
  }
  /* „21–23 grudnia 2026”, „30 listopada – 6 grudnia 2026”, „29 grudnia 2026 – 4 stycznia 2027”, jeden dzień: „21 grudnia 2026”. */
  function zakresDniPoLudzku(od, doDnia) {
    const a = String(od).split('-').map(Number), b = String(doDnia || od).split('-').map(Number);
    const dm = x => `${x[2]} ${MIESIACE_DOPELNIACZ[x[1] - 1]}`;
    if (a.join() === b.join()) return `${dm(a)} ${a[0]}`;
    if (a[0] === b[0] && a[1] === b[1]) return `${a[2]}–${b[2]} ${MIESIACE_DOPELNIACZ[a[1] - 1]} ${a[0]}`;
    if (a[0] === b[0]) return `${dm(a)} – ${dm(b)} ${a[0]}`;
    return `${dm(a)} ${a[0]} – ${dm(b)} ${b[0]}`;
  }
  function tydzienZlecen(arg) {
    const pon = poczatekTygodnia(arg.data);
    const nd = sasiedniDzien(pon, 6);
    const [r, m] = pon.split('-').map(Number);
    const k = kalendarzZlecen(Object.assign({}, arg, { rok: r, miesiac: m }));
    const dni = k.dni.filter(c => c.data >= pon && c.data <= nd).map(c => Object.assign(c, { wMiesiacu: true }));
    return { tytul: zakresDniPoLudzku(pon, nd), od: pon, do: nd, dni };
  }

  /* „pn 05.10.2026” — dzień tygodnia i pełna data (§1d pkt 6; „teraz” zostaje w podpisie dla wywołań). */
  function dzienPoLudzku(ms, teraz) {
    const a = H().lokalny(ms);
    // §1d pkt 6 (właściciel 16.12): bez „dziś/jutro” — dzień tygodnia i pełna data.
    return `${DNI[(new Date(Date.UTC(a.rok, a.miesiac - 1, a.dzien)).getUTCDay() + 6) % 7]} ${dataKrotka(ms)}`;
  }

  /* Następne wystąpienie (do dwóch miesięcy w przód) albo to, które trwa — tę samą regułę liczy hub
     (Hala.wystapieniaStale ↔ hala.py: wystapienia_stale). null: wstrzymane, ręczne albo nic w zasięgu. */
  function nastepneWystapienie(kod, s, teraz, slowniki) {
    if (!s || s.aktywny === false) return null;
    const l = H().lokalny(teraz);
    for (let i = -1; i <= 62; i++) {
      const data = new Date(Date.UTC(l.rok, l.miesiac - 1, l.dzien + i)).toISOString().slice(0, 10);
      let lista;
      try { lista = H().wystapieniaStale(kod, s, data, zmianySl(slowniki), planSl(slowniki)); } catch (e) { return null; }
      for (const w of lista) {
        const start = Date.parse(w.start), termin = Date.parse(w.termin);
        if (termin <= teraz) continue;
        const trwa = start <= teraz;
        return { start, termin, trwa, klucz: w.klucz,
                 opis: trwa ? `trwa — ${H().opisTerminu(termin, teraz).tekst}` : `${dzienPoLudzku(start, teraz)} ${godzina(start)}` };
      }
    }
    return null;
  }

  // Linia „*” = osobne zlecenie na każdą linię (hub: LINIA_KAZDA, D34).
  const LINIA_KAZDA = '*';

  /* Zadania cykliczne mistrza i lidera podane przez właściciela 2026-10-02 (D34). Częstotliwości i terminy to
     ustawienia domyślne — kierownik zmienia je w Panelu („Zmień”). Dokumenty (premia, RCP, plan, wydajności, urlopy)
     zamyka notatka; to, co widać na hali, także zdjęcie. Lider: każda linia osobno, każda zmiana pn–pt.
     D35: „Ustaw ludzi na maszyny” (dawne lider-obsada) to TYLKO pozycja obsady w checkliście lidera — nie zlecenie. */
  const PN_PT = [1, 2, 3, 4, 5];
  const ZESTAW_STARTOWY = [
    { kod: 'mistrz-premia', tytul: 'Wylicz premię zespołu', dzial: 'mistrz', zdjecie: false,
      opis: 'Za poprzedni miesiąc. W notatce: wynik albo gdzie leży zestawienie.',
      harmonogram: { rodzaj: 'miesiecznie', dzien_miesiaca: 1, zmiany: [] }, termin: { rodzaj: 'minuty', minuty: 3 * 24 * 60 } },
    { kod: 'mistrz-jakosc', tytul: 'Sprawdź jakość na liniach', dzial: 'mistrz', zdjecie: true,
      opis: 'Wyroby na każdej linii. W notatce: co znaleziono i co zlecono.',
      harmonogram: { rodzaj: 'dni_tygodnia', dni: PN_PT, zmiany: [] }, termin: { rodzaj: 'koniec_zmiany' } },
    { kod: 'mistrz-plan', tytul: 'Zaplanuj produkcję', dzial: 'mistrz', zdjecie: false,
      opis: 'Plan na następny dzień: linie, wyroby, obsada.',
      harmonogram: { rodzaj: 'dni_tygodnia', dni: PN_PT, zmiany: [] }, termin: { rodzaj: 'koniec_zmiany' } },
    { kod: 'mistrz-bhp', tytul: 'Obchód BHP', dzial: 'mistrz', zdjecie: true,
      opis: 'Przejścia, osłony, gaśnice, środki ochrony. Zdjęcie każdej nieprawidłowości.',
      harmonogram: { rodzaj: 'dni_tygodnia', dni: PN_PT, zmiany: [] }, termin: { rodzaj: 'godzina', godzina: '10:00' } },
    { kod: 'mistrz-rcp', tytul: 'Sprawdź RCP', dzial: 'mistrz', zdjecie: false,
      opis: 'Odbicia z poprzedniej doby. W notatce: braki i spóźnienia.',
      harmonogram: { rodzaj: 'dni_tygodnia', dni: PN_PT, zmiany: [] }, termin: { rodzaj: 'godzina', godzina: '09:00' } },
    { kod: 'mistrz-wydajnosc', tytul: 'Sprawdź wydajności', dzial: 'mistrz', zdjecie: false,
      opis: 'Wykonanie linii względem norm kierownika. W notatce: odchylenia i przyczyny.',
      harmonogram: { rodzaj: 'dni_tygodnia', dni: PN_PT, zmiany: [] }, termin: { rodzaj: 'koniec_zmiany' } },
    { kod: 'mistrz-urlopy', tytul: 'Zbierz wnioski urlopowe', dzial: 'mistrz', zdjecie: false,
      opis: 'W notatce: kto i na kiedy.',
      harmonogram: { rodzaj: 'dni_tygodnia', dni: [5], zmiany: [] }, termin: { rodzaj: 'koniec_zmiany' } },
    { kod: 'lider-ustawienia', tytul: 'Sprawdź ustawienia maszyn', dzial: 'produkcja', linia: '*', zdjecie: true,
      opis: 'Parametry zgodne z kartą. W notatce: co poprawiono.',
      harmonogram: { rodzaj: 'dni_tygodnia', dni: PN_PT, zmiany: ['I', 'II', 'III'] }, termin: { rodzaj: 'minuty', minuty: 60 } },
    { kod: 'lider-jakosc', tytul: 'Sprawdź jakość produktów', dzial: 'produkcja', linia: '*', zdjecie: true,
      opis: 'Wyroby z każdej maszyny na linii. W notatce: wynik.',
      harmonogram: { rodzaj: 'dni_tygodnia', dni: PN_PT, zmiany: ['I', 'II', 'III'] }, termin: { rodzaj: 'minuty', minuty: 240 } },
    { kod: 'lider-proby', tytul: 'Wykonaj próby technologiczne', dzial: 'produkcja', linia: '*', zdjecie: true,
      opis: 'Według planu prób. W notatce: wynik i parametry.',
      harmonogram: { rodzaj: 'dni_tygodnia', dni: PN_PT, zmiany: ['I', 'II', 'III'] }, termin: { rodzaj: 'koniec_zmiany' } },
  ];

  /* Tabela ról i uprawnień (właściciel 2026-10-27: „zdefiniuj, jakie dostępy i do jakich opcji mają role, opisz to w aplikacji”):
     katalog funkcji z kontraktu (stale.uprawnienia) × role; komórka to „tak”, „dzial” (tylko swój dział) albo „nie”. Role biorą się
     z ról zapisanych w zdarzeniach kontraktu, w słownikach (zapis) i w aplikacjach — jedno źródło z serwerem, więc tabela nie rozjedzie
     się z tym, co serwer naprawdę pozwala. Konto administratora może wszystko, więc ma „tak” w każdym wierszu. */
  function uprawnienia(kontrakt) {
    const k = kontrakt || {};
    const kat = ((k.stale || {}).uprawnienia) || {};
    const role = kat.role_w_tabeli || [];
    const nazwyRol = (k.stale || {}).role || {};
    const zdarzenia = k.zdarzenia || {}, slowniki = k.slowniki || {}, aplikacje = k.aplikacje || {}, zespoly = (k.stale || {}).zespoly || {};
    // Kierownicy działów z kontraktu (stale.dzialy[].rola_kierownika: UR, KJ, od D92 także MAG) — „◐ swój dział”.
    // 1.44.0: Prezes też „◐” — zleca tylko Kierownikowi zakładu i Menedżerowi, odbiera tylko swoje (opis w wierszu).
    const DZIALOWE = new Set(['kierownik_ur', 'kierownik_kj', 'prezes'].concat(((k.stale || {}).dzialy || []).map(d => d && d.rola_kierownika).filter(Boolean)));
    const komorka = (wiersz, rola) => {
      if (rola === 'admin' && !wiersz.aplikacja) return 'tak';
      let rolePozwolone = [];
      if (wiersz.tylko_admin) rolePozwolone = ['admin'];
      else if (wiersz.aplikacja) rolePozwolone = (aplikacje[wiersz.aplikacja] || {}).role || [];
      else if (wiersz.zdarzenia) rolePozwolone = [].concat(...wiersz.zdarzenia.map(z => (zdarzenia[z] || {}).role || []));
      else if (wiersz.slownik) rolePozwolone = ((slowniki[wiersz.slownik] || {}).zapis) || [];
      else if (wiersz.role) rolePozwolone = ['admin', ...wiersz.role];
      else if (wiersz.konta) rolePozwolone = ['admin', ...Object.keys(zespoly).filter(r => (zespoly[r] || []).length)];
      if (!rolePozwolone.includes(rola)) return 'nie';
      return wiersz.zakres_dzialu && DZIALOWE.has(rola) ? 'dzial' : 'tak';
    };
    return {
      zasady: kat.zasady || [],
      role: role.map(kod => { const nazwa = String(nazwyRol[kod] || kod).split(' (')[0]; return { kod, nazwa, opis: opisBezNazwy((kat.opisy_rol || {})[kod], nazwa) }; }),
      grupy: (kat.grupy || []).map(g => ({ nazwa: g.nazwa, wiersze: g.wiersze.map(wi => ({
        nazwa: wi.nazwa, opis: wi.opis || '', tylkoAdmin: wi.tylko_admin === true, komorki: Object.fromEntries(role.map(r => [r, komorka(wi, r)])) })) })),
    };
  }

  /* Role w działach (właściciel 2026-12-09: „Role i uprawnienia są nieczytelne”; wybrał „tabela, ale czytelniejsza” i grupy działów
     w oknie osoby). Kolumny tabeli i pola ról w oknie osoby idą działami: najpierw kierownik, potem pracownik — zamiast jednego rzędu
     14 nazw obróconych pionowo. W tabeli nad kolumnami stoi nazwa działu, a w kolumnie krótka nazwa (pełna w podpowiedzi). Rola spoza
     listy (nowa w kontrakcie) trafia do „Inne” — żadna nie znika. Tylko sposób pokazania: role, komórki i zapis kont bez zmian. */
  const DZIALY_ROL = [
    { kod: 'zarzad', nazwa: 'Zarząd', role: [['prezes', 'Prezes'], ['admin', 'Menedżer'], ['kierownik', 'Kierownik zakładu']] },
    { kod: 'produkcja', nazwa: 'Produkcja', role: [['mistrz', 'Mistrz'], ['lider', 'Lider'], ['brygadzista_sp', 'Lider Produkcji SP'], ['pracownik_prod', 'Pracownik']] },   // skróty „Mistrz GK / Lider SP” zakazane od 2026-11-25 (t_slownik_gk)
    { kod: 'ur', nazwa: 'Utrzymanie Ruchu', role: [['kierownik_ur', 'Lider'], ['mechanik', 'Pracownik']] },
    { kod: 'kj', nazwa: 'Kontrola Jakości', role: [['kierownik_kj', 'Kierownik'], ['kontroler', 'Pracownik']] },
    { kod: 'mag', nazwa: 'Magazyn', role: [['kierownik_mag', 'Lider'], ['pracownik_mag', 'Pracownik']] },   // „Lider Magazynu” od 2026-12-09 (D109)
    { kod: 'inne', nazwa: 'Inne', role: [['ekran', 'Ekran']] },
  ];

  /* role: [{kod, …}] (dowolne pola zostają) → [{kod, nazwa, role: [{…rola, krotka}]}] w kolejności DZIALY_ROL, bez pustych działów. */
  function roleWDzialach(role) {
    const lista = [].concat(role || []);
    const uzyte = new Set();
    const dzialy = DZIALY_ROL.map(d => ({ kod: d.kod, nazwa: d.nazwa, role: d.role
      .map(([kod, krotka]) => { const r = lista.find(x => x && x.kod === kod); if (r) uzyte.add(kod); return r ? Object.assign({}, r, { krotka }) : null; })
      .filter(Boolean) }));
    const reszta = lista.filter(r => r && !uzyte.has(r.kod)).map(r => Object.assign({}, r, { krotka: r.krotka || r.nazwa || r.kod }));
    dzialy[dzialy.length - 1].role.push(...reszta);
    return dzialy.filter(d => d.role.length);
  }

  /* ---------------------------------------------------------------- czytelność 2 — administracja (właściciel 2026-12-09, pkt 4)
     Administracja → Pracownicy: chipy działów z liczbami nad listą (Wszyscy · Zarząd · Produkcja · Utrzymanie Ruchu · Kontrola Jakości ·
     Magazyn · Biuro i kierowcy · Inne). Działy z DZIALY_ROL (te same, co w oknie osoby i w „Role i uprawnienia”); role Panelu Zarządczego SP
     i GK Flota (trasy_*, flota_*) to „Biuro i kierowcy”, reszta (ekran, wycofane, nowe z kontraktu) i osoby bez ról — „Inne”. Każda osoba
     liczy się w JEDNYM dziale (właściciel 2026-12-09: „nie ma i nie będzie osób z 2 rolami”) — przy kilku rolach pierwszy dział w tej
     kolejności, więc suma działów = „Wszyscy”. Tylko sposób pokazania — konta bez zmian. */
  const DZIALY_PRACOWNIKOW = DZIALY_ROL.filter(d => d.kod !== 'inne').map(d => ({ kod: d.kod, nazwa: d.nazwa }))
    .concat([{ kod: 'biuro', nazwa: 'Biuro i kierowcy' }, { kod: 'inne', nazwa: 'Inne' }]);
  function dzialOsoby(role) {
    const kody = [].concat(role || []).filter(Boolean);
    const d = new Set();
    for (const dz of roleWDzialach(kody.map(kod => ({ kod })))) {
      for (const r of dz.role) d.add(dz.kod !== 'inne' ? dz.kod : /^(trasy|flota)_/.test(r.kod) ? 'biuro' : 'inne');
    }
    return (DZIALY_PRACOWNIKOW.find(x => d.has(x.kod)) || { kod: 'inne' }).kod;
  }
  /* wiersze — osoby po szukaniu i „Pokaż wyłączone” (bez filtra działu) → chipy [{kod, nazwa, ile, wybrany}]: „Wszyscy” zawsze, działy tylko
     niepuste. Wybrany dział, którego już nie ma na liście (np. po szukaniu), wraca do „Wszyscy” — pusta lista bez powodu myliłaby. */
  function chipyDzialowPracownikow(wiersze, wybrany) {
    const ile = {};
    for (const p of wiersze || []) { const d = dzialOsoby(p.role); ile[d] = (ile[d] || 0) + 1; }
    const chipy = [{ kod: '', nazwa: 'Wszyscy', ile: (wiersze || []).length }].concat(DZIALY_PRACOWNIKOW.filter(d => ile[d.kod]).map(d => ({ kod: d.kod, nazwa: d.nazwa, ile: ile[d.kod] })));
    const jest = chipy.some(c => c.kod === (wybrany || ''));
    return chipy.map(c => Object.assign(c, { wybrany: c.kod === (jest ? (wybrany || '') : '') }));
  }
  const filtrDzialu = (wiersze, dzial) => (dzial ? (wiersze || []).filter(p => dzialOsoby(p.role) === dzial) : (wiersze || []));
  const ADMINISTRACJA_CZYT2 = { DZIALY_PRACOWNIKOW, dzialOsoby, chipyDzialowPracownikow, filtrDzialu };

  /* Te z zestawu, których jeszcze nie ma (po kodzie) — przycisk dodaje tylko brakujące, więc drugi klik niczego nie
     dubluje, a usunięte zadanie wraca dopiero na wyraźne życzenie. Zmiany, których nie ma w słowniku, odpadają. */
  function brakujaceZestawu(slowniki, autor) {
    const jest = (slowniki && slowniki.zlecenia_stale) || {};
    const zmiany = zmianySl(slowniki);
    return ZESTAW_STARTOWY.filter(z => !jest[z.kod]).map(z => {
      const harmonogram = Object.assign({}, z.harmonogram, { zmiany: z.harmonogram.zmiany.filter(n => zmiany[n]) });
      const wartosc = { tytul: z.tytul, opis: z.opis, dzial: z.dzial, priorytet: 'normalny', wymagaj_zdjecia: z.zdjecie,
                        wymagaj_notatki: true, harmonogram, termin: Object.assign({}, z.termin), aktywny: true, autor };
      if (z.linia) wartosc.linia = z.linia;
      return { kod: z.kod, wartosc };
    });
  }

  /* Czy autor wpisu może zlecać (jak hub w automat_zlecen): aktywny i z rolą z zlecenie.utworzone albo admin. Inaczej
     hub pomija wystąpienia z wpisem tylko w swoim dzienniku — kierownik nie wiedział, że zlecenie stałe przestało
     działać (etap 3). roleZlecajacych = kontrakt.zdarzenia['zlecenie.utworzone'].role; null = nie sprawdzamy ról. */
  /* Noc 20.12: role, wg których lista Zapisanych i Kalendarz ostrzegają „Nie zleci się samo”. Kontu ekranu hub nie podaje ról osób
     (slowniki.pracownicy z pustym `role`), więc u ekranu KAŻDE zapisane wyglądało na „zapisała je osoba bez uprawnień kierownika”.
     Ekran i tak nic nie zmienia — bez ostrzeżeń (null = nie sprawdzamy ról). Reszta: role z kontraktu (zlecenie.utworzone). */
  /* Noc 20.12: pozycje menu na liście „Więcej” Zakładu — w ramce powłoki GK Produkcja (html.gk-powloka-menu) żadnej, bo te same KPI,
     RCP, Kamery i Ustawienia są w menu powłoki (jak UR planWWiecej i KJ pozycjeMenuWWiecej). Zakład otwarty sam — wszystkie. */
  const pozycjeWiecej = (pozycje, wMenuPowloki) => (wMenuPowloki ? [] : (pozycje || []).slice());

  function roleZlecajacychDla(kontrakt, ja) {
    if (ja && (ja.role || []).includes('ekran')) return null;
    return ((((kontrakt || {}).zdarzenia || {})['zlecenie.utworzone'] || {}).role) || [];
  }

  function autorNieZleca(s, pracownicy, roleZlecajacych) {
    const a = (pracownicy || []).find(x => x.id === (s && s.autor));
    if (!a || a.aktywny === false) return 'autor nieaktywny';
    if (roleZlecajacych && !(a.role || []).some(r => r === 'admin' || roleZlecajacych.includes(r))) return 'autor bez roli kierownika';
    return null;
  }

  /* P29 (audyt 10.12, decyzja właściciela): po F5 / aktualizacji Panel wraca na ten sam ekran i zakładkę. Zapis w sessionStorage
     (nowy klucz hala.panel.ekran — tylko ta karta przeglądarki, znika po jej zamknięciu), osobno dla osoby: inna osoba zaczyna od Pulpitu.
     Odczyt odrzuca wszystko, czego Panel nie zna (stary/obcy zapis nie może otworzyć dziwnego stanu). Od 2026-12-10 także zakładka
     Statystyk (Wyniki / Raporty / Pliki); dawne ekrany 'wskazniki' i 'raporty' otwierają Statystyki na swojej zakładce. */
  const EKRAN_WIDOKI = ['na-zywo', 'zlecenia', 'wskazniki', 'wyniki', 'raporty', 'rcp', 'kamery', 'administracja', 'wiecej'];
  const ZAKLADKI_STATYSTYK = ['wyniki', 'raporty', 'pliki'];
  const ekranDoPamieci = (ja, o) => JSON.stringify({ ja, widok: o.widok, tryb: o.tryb, filtr: o.filtr, czesc: o.czesc || '', naLiscie: !!o.naLiscie,
                                                     zakladka: o.zakladka || '' });
  function ekranZPamieci(tekst, ja) {
    let o;
    try { o = JSON.parse(tekst || 'null'); } catch (e) { return null; }
    if (!o || typeof o !== 'object' || !ja || o.ja !== ja || !EKRAN_WIDOKI.includes(o.widok)) return null;
    // 'wskazniki' i 'raporty' (do 2026-12-10 osobne ekrany) otwierają Statystyki (kod 'wyniki') na swojej zakładce.
    const zakladka = o.widok === 'raporty' ? 'raporty' : ZAKLADKI_STATYSTYK.includes(o.zakladka) ? o.zakladka : 'wyniki';
    return { widok: ['wskazniki', 'raporty'].includes(o.widok) ? 'wyniki' : o.widok, tryb: ['biezace', 'stale', 'kalendarz'].includes(o.tryb) ? o.tryb : 'biezace',
             filtr: ['otwarte', 'do-zamkniecia', 'zamkniete', 'przepadlo'].includes(o.filtr) ? o.filtr : 'otwarte',
             czesc: typeof o.czesc === 'string' && /^[a-z]{2,20}$/.test(o.czesc) ? o.czesc : '', naLiscie: o.naLiscie === true, zakladka };
  }

  /* P22 (audyt 10.12): godziny zmian zakładu do zdań („06:00–14:00, 14:00–22:00, 22:00–06:00”) — z słownika, nie na sztywno. */
  const godzinyZmianOpis = zmiany => Object.values(zmiany || {}).filter(z => z && z.od && z.do).map(z => `${z.od}–${z.do}`).join(', ') || 'godziny zakładu';

  /* P07 (audyt 10.12): powód z autorNieZleca po ludzku (kod powodu zostaje do testów i logiki). `jak` — gdzie jest „Zmień”
     (np. „„Więcej” → „Zmień””); bez `jak` zdanie mówi, żeby zmienić je w Zapisanych (dzień przeszły w kalendarzu nie ma przycisku). */
  function opisNieZleca(powod, jak) {
    if (!powod) return '';
    const kto = powod === 'autor nieaktywny' ? 'osoba, która je zapisała, ma wyłączone konto'
      : powod === 'autor bez roli kierownika' ? 'zapisała je osoba bez uprawnień kierownika' : powod;
    return `Nie zleci się samo — ${kto}. ${jak ? `Otwórz ${jak} i zapisz, żeby przejąć.` : 'Zmień je w Zapisanych i zapisz, żeby przejąć.'}`;
  }

  /* Aktywne zlecenia stałe, które zleca ta osoba — ostrzeżenie przy wyłączaniu konta albo odbieraniu roli. */
  function staleAutora(slowniki, id) {
    return Object.entries((slowniki && slowniki.zlecenia_stale) || {})
      .filter(([, s]) => s && s.autor === id && s.aktywny !== false)
      .map(([kod, s]) => ({ kod, tytul: s.tytul || kod }));
  }

  /* Administracja: zapis osoby, po którym jej zlecenia stałe przestałyby się zlecać (wyłączenie, odebrana rola). */
  function ostrzezenieAutora(slowniki, osoba, dane, roleZlecajacych) {
    if (!osoba) return null;
    const lista = staleAutora(slowniki, osoba.id);
    if (!lista.length) return null;
    const zleca = dane.aktywny !== false && (dane.role || []).some(r => r === 'admin' || (roleZlecajacych || []).includes(r));
    if (zleca) return null;
    const tytuly = lista.slice(0, 3).map(s => `„${s.tytul}”`).join(', ') + (lista.length > 3 ? ` i ${lista.length - 3} więcej` : '');
    return `${osoba.nazwa} zleca zapisane zadania (${lista.length}): ${tytuly}. Po zapisie przestaną się zlecać — kierownik musi `
      + 'otworzyć każde w Zadania → Zapisane i kliknąć „Zmień” (zostanie autorem).';
  }

  /* Lista „Zlecenia stałe”: aktywne na górze, potem po tytule. */
  function zleceniaStale({ slowniki, pracownicy, stale, teraz, roleZlecajacych }) {
    const dzialy = new Map(((stale && stale.dzialy) || []).map(d => [d.kod, d.nazwa]));
    const maszyny = (slowniki && slowniki.maszyny) || {};
    return Object.entries((slowniki && slowniki.zlecenia_stale) || {}).map(([kod, s]) => {
      const nast = nastepneWystapienie(kod, s, teraz, slowniki);
      return {
        kod, tytul: s.tytul || kod, opis: s.opis || '',
        dzialNazwa: dzialy.get(s.dzial) || s.dzial || '—',
        dzialyKody: Array.isArray(s.dzialy) && s.dzialy.length ? s.dzialy.slice() : [s.dzial].filter(Boolean),   // P28: filtr „Dział” w Zapisanych
        // D51: przy jednej linii jej pola są schowane — „każda linia osobno” ani nazwa jedynej linii nic tu nie mówią.
        liniaNazwa: !wieleLinii(slowniki) ? null : s.linia === LINIA_KAZDA ? 'każda linia osobno' : s.linia ? nazwaLinii(slowniki, s.linia) : null,
        maszyna: s.maszyna ? ((maszyny[s.maszyna] || {}).nazwa || s.maszyna) : null,
        osoba: nazwaPracownika(pracownicy, s.wykonawca),
        dla: dlaKogoPoLudzku(s, stale, pracownicy),           // D71: „Wszystkie działy · każdy osobno”
        harmonogram: harmonogramPoLudzku(s, slowniki),
        wymagajZdjecia: s.wymagaj_zdjecia === true, wymagajNotatki: s.wymagaj_notatki === true, wymagajSkanu: s.wymagaj_skanu === true,
        pilne: s.priorytet === 'pilne', aktywny: s.aktywny !== false, reczny: ((s.harmonogram || {}).rodzaj || 'reczny') === 'reczny',
        nastepne: nast ? nast.opis : null,
        autor: nazwaPracownika(pracownicy, s.autor),
        nieZleca: s.aktywny !== false ? autorNieZleca(s, pracownicy, roleZlecajacych || null) : null,
        // D67: checklista = zapisane z pozycjami (jedno zlecenie z pozycjami do odhaczenia).
        checklista: Array.isArray(s.pozycje) && s.pozycje.length > 0, pozycji: Array.isArray(s.pozycje) ? s.pozycje.length : 0,
        // Właściciel 2026-10-27: „checklisty to stałe zadania i powinny same się zlecać… nie chcę codziennie klikać ZLEĆ” —
        // checklista w trybie ręcznym dostaje na liście ostrzeżenie i przycisk „Włącz automat”.
        nieAutomat: s.aktywny !== false && Array.isArray(s.pozycje) && s.pozycje.length > 0 && ((s.harmonogram || {}).rodzaj || 'reczny') === 'reczny',
      };
    }).sort((a, b) => (b.aktywny - a.aktywny) || (b.checklista - a.checklista) || a.tytul.localeCompare(b.tytul, 'pl'));
  }

  /* Harmonogram „codziennie, każda zmiana” dla zapisanego, które dotąd zlecało się ręcznie (przycisk „Włącz automat”). */
  function automatDlaStalego(s, slowniki, autor) {
    const zmiany = Object.keys(zmianySl(slowniki));
    return Object.assign({}, s, { harmonogram: { rodzaj: 'codziennie', zmiany }, autor });
  }

  /* „Zleć teraz” robi zawsze NOWE zlecenie (inne id niż automat), więc przy zapisanym, które już było na tej zmianie, ręczne
     kliknięcie je podwoi. Zwraca zlecenie z tego wzorca zlecone na bieżącej zmianie albo null — najpierw trwające (nowe,
     przyjęte), a od audytu 10.12 (P01) także zrobione i odebrane (drugi komplet checklisty psuł Pulpit całej zmiany).
     Odwołane i przepadłe nie liczą się. */
  function juzZleconeNaZmianie(kod, zlecenia, zmiana, teraz) {
    const od = zmiana ? Date.parse(zmiana.od) : teraz - 8 * 3600 * 1000;
    const z = (zlecenia || []).filter(x => x && x.dane && x.dane.stale === kod && Date.parse(x.dane.czas_zlecenia) >= od);
    return z.find(x => x.status === 'nowe' || x.status === 'przyjete') || z.find(x => x.status === 'wykonane' || x.status === 'zamkniete') || null;
  }
  /* P01: pytanie przed „Zleć teraz”, gdy na tej zmianie już było — inne zdanie dla trwającego i dla zrobionego/odebranego. */
  function pytanieZlecTeraz(juz, tytul) {
    if (!juz) return null;
    const zrobione = juz.status === 'wykonane' || juz.status === 'zamkniete';
    const nr = juz.numer ? ` (${juz.numer})` : '';
    return zrobione
      ? { tytul: 'Już było na tej zmianie', tekst: `„${tytul}” było już na tej zmianie${nr} — ${juz.status === 'zamkniete' ? 'odebrane' : 'zrobione, czeka na odbiór'}. Zlecić jeszcze raz?`, przycisk: 'Zleć jeszcze raz' }
      : { tytul: 'Już zlecone na tej zmianie', tekst: `„${tytul}” jest już zlecone${nr || ' (w toku)'}. Zlecić jeszcze raz?`, przycisk: 'Zleć jeszcze raz' };
  }
  /* P01: nowe zadanie cykliczne z „Zleć teraz” w połowie zmiany — bez pozycji, których termin już minął (byłyby od razu
     czerwone). Pozycje bez terminu zostają. Gdy minęły wszystkie, zostają wszystkie (wszystkieMinione — komunikat to mówi). */
  function bezMinionychPozycji(dane, teraz) {
    const poz = Array.isArray(dane && dane.pozycje) ? dane.pozycje : [];
    const zostaja = poz.filter(p => !p.termin || Date.parse(p.termin) >= teraz);
    if (!poz.length || zostaja.length === poz.length) return { dane, pominiete: 0, wszystkieMinione: false };
    if (!zostaja.length) return { dane, pominiete: 0, wszystkieMinione: true };
    return { dane: Object.assign({}, dane, { pozycje: zostaja }), pominiete: poz.length - zostaja.length, wszystkieMinione: false };
  }

  /* Formularz okna „Zlecenie stałe” → { bledy, kod, wartosc } dla slownik.zapisany zlecenia_stale/<kod>.
     Te same zasady sprawdza hub (blad_zlecenia_stalego) — tu, żeby człowiek dostał błąd przy polu. */
  function stalyZFormularza(f, slowniki, istniejacyKod, autor) {
    const bledy = [];
    const tytul = String(f.tytul || '').trim().replace(/\s+/g, ' ');
    if (!tytul) bledy.push('Napisz, co zrobić.');
    if (tytul.length > 200) bledy.push('Tytuł może mieć najwyżej 200 znaków.');
    // D71: „Dla kogo” — działy (kilka = każdy dział własne zlecenie), kto: dział / każdy osobno / wybrane osoby.
    // Bez pola „kto” (checklista, stare wywołania) — jak dotąd: jeden dział i opcjonalnie jedna osoba (f.wykonawca).
    const dzialy = [...new Set([].concat(f.dzialy && [].concat(f.dzialy).length ? f.dzialy : (f.dzial ? [f.dzial] : [])))];
    if (!dzialy.length) bledy.push(f.kto ? 'Zaznacz co najmniej jeden dział.' : 'Wybierz dział.');
    const kto = ['kazdy', 'osoby'].includes(f.kto) ? f.kto : 'dzial';
    const osoby = [...new Set([].concat(f.wykonawcy || []).filter(Boolean))];
    if (kto === 'osoby' && !osoby.length) bledy.push('Zaznacz osoby albo wybierz „Dział — zrobi jedna osoba”.');
    if (kto !== 'dzial' && f.linia === LINIA_KAZDA) bledy.push('„Każda linia osobno” nie łączy się z „każdy osobno” — wybierz jedną linię albo „Dział”.');
    if (f.linia === LINIA_KAZDA && String(f.maszyna || '').trim()) bledy.push('„Każda linia osobno” bez jednej maszyny — usuń maszynę albo wybierz linię.');
    const rodzaj = ['reczny', 'codziennie', 'dni_tygodnia', 'miesiecznie', 'co_dni', 'daty'].includes(f.rodzaj) ? f.rodzaj : 'codziennie';
    const harmonogram = { rodzaj };
    const dataOk = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
    if (rodzaj !== 'reczny') {
      // D71: kalendarz — od/do, święta, pominięte dni (dotknięcie dnia w kalendarzu okna).
      // „Od dnia” = dziś (domyślne w oknie) zapisujemy tylko tam, gdzie liczy się od niego (co N dni, co N tygodni).
      const kotwica = rodzaj === 'co_dni' || (rodzaj === 'dni_tygodnia' && (parseInt(f.co_tygodni, 10) || 1) > 1);
      if (dataOk(f.od) && (kotwica || !f.dzis || f.od > f.dzis)) harmonogram.od = f.od;
      if (dataOk(f.do)) harmonogram.do = f.do;
      if (harmonogram.od && harmonogram.do && harmonogram.do < harmonogram.od) bledy.push('„Powtarzaj do dnia” jest przed „Powtarzaj od dnia” — popraw daty.');
      if (f.bez_swiat) harmonogram.bez_swiat = true;
      const pomin = [...new Set([].concat(f.pomin || []).filter(dataOk))].filter(d => !f.dzis || d >= f.dzis).sort();
      if (pomin.length) harmonogram.pomin = pomin.slice(0, 366);
      if (rodzaj === 'co_dni') {
        const co = parseInt(f.co, 10);
        if (!(co >= 2 && co <= 365)) bledy.push('„Co ile dni” — liczba od 2 do 365.');
        harmonogram.co = co;
        if (!harmonogram.od) bledy.push('Przy „co N dni” podaj dzień startu (od dnia).');
      }
      if (rodzaj === 'daty') {
        harmonogram.daty = [...new Set([].concat(f.daty || []).filter(dataOk))].sort().slice(0, 366);
        if (!harmonogram.daty.length) bledy.push('Dotknij w kalendarzu dni, w które ma być zadanie.');
        delete harmonogram.od; delete harmonogram.do;
      }
      harmonogram.zmiany = [].concat(f.zmiany || []).filter(z => zmianySl(slowniki)[z]);
      // Kilka razy w ciągu zmiany (2026-10-13): co ile minut od startu zmiany, do jej końca. Puste = raz.
      const co = parseInt(f.co_min, 10);
      if (co) {
        if (!(co >= 15 && co <= 720)) bledy.push('Powtarzanie w ciągu zmiany: co 15 minut do 12 godzin.');
        harmonogram.co_min = co;
      }
      if (rodzaj === 'dni_tygodnia') {
        harmonogram.dni = [...new Set([].concat(f.dni || []).map(Number))].filter(x => x >= 1 && x <= 7).sort((a, b) => a - b);
        if (!harmonogram.dni.length) bledy.push('Zaznacz co najmniej jeden dzień tygodnia.');
        for (const [d, lista] of Object.entries(f.zmiany_wg_dni || {})) {
          const ok = [].concat(lista || []).filter(z => zmianySl(slowniki)[z]);
          if (!harmonogram.dni.includes(+d)) continue;
          if (!ok.length) bledy.push(`${DNI_NAZWY[d - 1]}: zaznacz zmianę albo odznacz ten dzień.`);
          else (harmonogram.zmiany_wg_dni = harmonogram.zmiany_wg_dni || {})[d] = ok;
        }
        const co = parseInt(f.co_tygodni, 10) || 1;
        if (co > 1) {
          if (co > 12) bledy.push('„Co ile tygodni” — od 1 do 12.');
          harmonogram.co_tygodni = co;
          if (!harmonogram.od) bledy.push('Przy „co N tygodni” podaj dzień startu (od dnia).');
        }
      }
      if (rodzaj === 'miesiecznie' && f.mies_tryb === 'tydzien') {
        const t = parseInt(f.tydzien, 10), dt = parseInt(f.dzien_tygodnia, 10);
        if (!(t >= 1 && t <= 5) || !(dt >= 1 && dt <= 7)) bledy.push('Wybierz, który dzień tygodnia w miesiącu (np. pierwszy poniedziałek).');
        harmonogram.tydzien = t;
        harmonogram.dzien_tygodnia = dt;
      } else if (rodzaj === 'miesiecznie') {
        const d = parseInt(f.dzien_miesiaca, 10);
        if (!(d >= 1 && d <= 31)) bledy.push('Dzień miesiąca to liczba od 1 do 31.');
        harmonogram.dzien_miesiaca = d;
      }
    }
    const tr = ['koniec_zmiany', 'godzina', 'minuty'].includes(f.termin_rodzaj) ? f.termin_rodzaj : 'koniec_zmiany';
    const termin = { rodzaj: tr };
    if (tr === 'godzina') {
      const g = String(f.godzina || '').trim();
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(g)) bledy.push('Godzina terminu jako GG:MM, np. 10:00.');
      termin.godzina = g;
    }
    if (tr === 'minuty') {
      const m = parseInt(f.minuty, 10);
      if (!(m >= 1 && m <= 10080)) bledy.push('Minuty od startu zmiany: liczba od 1 do 10080.');
      termin.minuty = m;
    }
    // Okno od–do (2026-10-26): „od” godziny zakładu albo N minut po starcie zmiany; puste = od startu. Hub odrzuca „od”
    // nie wcześniejsze niż termin w minutach; przy godzinach pilnuje wystąpienia (zlecenie bez okna, nie błąd).
    let okno = null;
    if (f.okno_rodzaj === 'godzina') {
      const g = String(f.okno_godzina || '').trim();
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(g)) bledy.push('Godzina „od” jako GG:MM, np. 08:00.');
      okno = { rodzaj: 'godzina', godzina: g };
    } else if (f.okno_rodzaj === 'minuty') {
      const m = parseInt(f.okno_minuty, 10);
      if (!(m >= 1 && m <= 10080)) bledy.push('„Od” — minuty po starcie zmiany: liczba od 1 do 10080.');
      else if (tr === 'minuty' && m >= termin.minuty) bledy.push('„Od” musi być wcześniej niż termin (minuty po starcie).');
      okno = { rodzaj: 'minuty', minuty: m };
    }
    const wartosc = { tytul, dzial: dzialy[0] || f.dzial, priorytet: f.pilne ? 'pilne' : 'normalny',
                      wymagaj_zdjecia: !!f.wymagaj_zdjecia, wymagaj_notatki: !!f.wymagaj_notatki,
                      harmonogram, termin, aktywny: f.aktywny !== false, autor };
    if (okno) wartosc.okno_od = okno;
    // Skan QR ma sens tylko z maszyną (naklejka HALA:M:… na niej) — bez maszyny pole po cichu odpada.
    if (f.wymagaj_skanu && String(f.maszyna || '').trim()) wartosc.wymagaj_skanu = true;
    for (const pole of ['opis', 'linia', 'maszyna']) { const v = String(f[pole] || '').trim(); if (v) wartosc[pole] = v; }
    // 2026-10-26: kilka maszyn — `maszyny` (lista), `maszyna` = pierwsza (hub: maszyny_pozycji, skan wszystkich).
    const listaM = [...new Set([].concat(Array.isArray(f.maszyny) ? f.maszyny : []).map(String).filter(Boolean))];
    if (listaM.length > 1) { wartosc.maszyny = listaM.slice(0, 50); wartosc.maszyna = listaM[0]; }
    else if (listaM.length === 1 && !wartosc.maszyna) wartosc.maszyna = listaM[0];
    if (dzialy.length > 1) wartosc.dzialy = dzialy;
    if (!f.kto && String(f.wykonawca || '').trim()) wartosc.wykonawca = String(f.wykonawca).trim();
    if (kto === 'kazdy') wartosc.kazdy = true;
    if (kto === 'osoby' && osoby.length === 1) wartosc.wykonawca = osoby[0];
    if (kto === 'osoby' && osoby.length > 1) wartosc.wykonawcy = osoby;
    // Checklista (2026-10-27: jedno okno dla zapisanego i checklisty): pozycje zamiast wymagań całego zlecenia i maszyny
    // zlecenia — wymagania i maszyny ma każda pozycja osobno.
    if (f.checklista) {
      const pozycje = pozycjeZFormularza(f.pozycje, bledy, {});
      if (!pozycje.length) bledy.push('Dodaj co najmniej jedną pozycję — co trzeba zrobić.');
      if (pozycje.length > 60) bledy.push('Najwyżej 60 pozycji w jednym zadaniu cyklicznym.');
      Object.assign(wartosc, { pozycje, wymagaj_zdjecia: false, wymagaj_notatki: false });
      for (const pole of ['wymagaj_skanu', 'maszyna', 'maszyny']) delete wartosc[pole];
      const i = bledy.indexOf('Napisz, co zrobić.');
      if (i >= 0) bledy[i] = 'Nazwij zadanie cykliczne.';
    }
    const zajete = Object.keys((slowniki && slowniki.zlecenia_stale) || {}).filter(k => k !== istniejacyKod);
    const kod = istniejacyKod || kodZNazwy(f.checklista ? `checklista ${tytul || ''}` : (tytul || 'zlecenie'), zajete);
    return { bledy, kod, wartosc };
  }

  /* Pozycje checklisty z okna → pozycje zapisanego (godzina i „od” jako g:mm po starcie zmiany). instancja: trwające
     zlecenie — godzin pozycji okno nie zmienia (zostają `termin` i `od` z wiersza, jako ISO w polach `termin_iso`, `od_iso`). */
  function pozycjeZFormularza(lista, bledy, o) {
    const czynnosci = new Set(CZYNNOSCI_POZYCJI.map(([k]) => k).filter(Boolean));
    const ids = new Set();
    const pozycje = [];
    // Najpierw rezerwujemy poprawne, niepowtórzone id istniejących pozycji — nowy wiersz przesunięty ↑ nie może zabrać „p1”
    // pozycji, która już ma odhaczenia i godziny w trwających zleceniach.
    const wolneId = new Set();
    for (const p of lista || []) {
      const id = String((p && p.id) || '');
      if (p && String(p.nazwa || '').trim() && /^[A-Za-z0-9_.-]{1,60}$/.test(id) && !wolneId.has(id)) wolneId.add(id);
    }
    const przydzielone = new Set();
    (lista || []).forEach(p => {
      const n = String((p && p.nazwa) || '').trim().replace(/\s+/g, ' ');
      if (!n) return;                                         // pusty wiersz — pomijamy po cichu
      const nr = pozycje.length + 1;
      let id = wolneId.has(String(p.id || '')) && !przydzielone.has(p.id) ? p.id : null;
      for (let i = nr; !id; i++) if (!wolneId.has(`p${i}`) && !ids.has(`p${i}`)) id = `p${i}`;
      przydzielone.add(id);
      ids.add(id);
      const q = { id, nazwa: n.slice(0, 200) };
      if (o && o.instancja) {
        if (p.termin_iso) q.termin = p.termin_iso;
        if (p.od_iso) q.od = p.od_iso;
      } else {
        const g = String(p.godzina || '').trim();
        if (g) {
          const m = minutyZTekstu(g);
          if (m === null || m > 10080) bledy.push(`Pozycja ${nr}: godzina od startu zmiany jako g:mm, np. 0:30.`);
          else q.minuty = m;
        }
        // Okno od–do (2026-10-26): „od” godziny po starcie zmiany (g:mm) — wcześniej pozycji nie da się odhaczyć.
        const og = String(p.od || '').trim();
        if (og) {
          const mo = minutyZTekstu(og);
          if (mo === null || mo > 10080) bledy.push(`Pozycja ${nr}: „od” jako g:mm po starcie zmiany, np. 0:15.`);
          else if (Number.isInteger(q.minuty) && mo >= q.minuty) bledy.push(`Pozycja ${nr}: „od” musi być wcześniej niż godzina pozycji.`);
          else q.od_minuty = mo;
        }
      }
      const opis = String(p.opis || '').trim();
      if (opis) q.opis = opis.slice(0, 2000);
      // Powiązanie z zapisanym pojedynczym zleceniem (2026-10-27: edycja w jednym miejscu idzie do drugiego) — tylko we wzorcu.
      if (!(o && o.instancja) && /^[A-Za-z0-9_.-]{1,100}$/.test(String(p.z_kodu || ''))) q.z_kodu = p.z_kodu;
      if (p.czynnosc && czynnosci.has(p.czynnosc)) q.czynnosc = p.czynnosc;
      // Właściciel 2026-10-26: „chcę móc wyznaczać kilka maszyn do sprawdzenia” — lista `maszyny` (jedna zostaje w polu
      // `maszyna`, jak dotąd; bliźniak huba: maszyny_pozycji). Okno może podać `maszyny` albo starą `maszyna`.
      const wybrane = [...new Set([].concat(Array.isArray(p.maszyny) ? p.maszyny : [], p.maszyna ? [p.maszyna] : []).map(String).filter(Boolean))];
      if (wybrane.length > 50) bledy.push(`Pozycja ${nr}: najwyżej 50 maszyn.`);
      if (wybrane.length > 1) q.maszyny = wybrane.slice(0, 50);
      else if (wybrane.length === 1) q.maszyna = wybrane[0];
      // D96: odklikanie ludzi w RCP zastępuje zdjęcie (serwer odrzuca oba naraz).
      if (p.rcp) q.wymagaj_rcp = true;
      else if (p.zdjecie) q.wymagaj_zdjecia = true;
      if (p.notatka) q.wymagaj_notatki = true;
      if (p.skan) {
        if (wybrane.length) q.wymagaj_skanu = true;
        else if (q.czynnosc !== 'obchod') bledy.push(`Pozycja ${nr}: skan QR wymaga maszyny — wybierz maszynę (albo kilka) pod „⋯”.`);
      }
      pozycje.push(q);
    });
    return pozycje;
  }

  /* Zlecenie stałe ze słownika → pola okna. */
  function stalyDoFormularza(s) {
    const h = (s && s.harmonogram) || {}, t = (s && s.termin) || {};
    const osoby = Array.isArray(s.wykonawcy) && s.wykonawcy.length ? s.wykonawcy : (s.wykonawca ? [s.wykonawca] : []);
    return { tytul: s.tytul || '', opis: s.opis || '', dzial: s.dzial || 'produkcja', linia: s.linia || '', maszyna: s.maszyna || '',
             maszyny: Array.isArray(s.maszyny) && s.maszyny.length ? s.maszyny.slice() : (s.maszyna ? [s.maszyna] : []),
             dzialy: Array.isArray(s.dzialy) && s.dzialy.length ? s.dzialy : [s.dzial || 'produkcja'],
             kto: s.kazdy === true ? 'kazdy' : osoby.length ? 'osoby' : 'dzial', wykonawcy: osoby,
             wykonawca: s.wykonawca || '', pilne: s.priorytet === 'pilne',
             co: h.co || 7, co_tygodni: h.co_tygodni || 1, mies_tryb: h.tydzien ? 'tydzien' : 'dzien', tydzien: h.tydzien || 1,
             dzien_tygodnia: h.dzien_tygodnia || 1, od: h.od || '', do: h.do || '', bez_swiat: h.bez_swiat === true,
             pomin: h.pomin || [], daty: h.daty || [],
             wymagaj_zdjecia: s.wymagaj_zdjecia !== false, wymagaj_notatki: s.wymagaj_notatki !== false, wymagaj_skanu: s.wymagaj_skanu === true,
             rodzaj: h.rodzaj || 'codziennie', dni: h.dni || [1, 2, 3, 4, 5], dzien_miesiaca: h.dzien_miesiaca || 1, zmiany: h.zmiany || [],
             co_min: h.co_min || '', zmiany_wg_dni: h.zmiany_wg_dni || {},
             termin_rodzaj: t.rodzaj || 'koniec_zmiany', godzina: t.godzina || '', minuty: t.minuty || 60, aktywny: s.aktywny !== false,
             okno_rodzaj: (s.okno_od || {}).rodzaj || '', okno_godzina: (s.okno_od || {}).godzina || '', okno_minuty: (s.okno_od || {}).minuty || 60,
             checklista: Array.isArray(s.pozycje) && s.pozycje.length > 0,
             pozycje: (Array.isArray(s.pozycje) ? s.pozycje : []).map(p => ({ id: p.id, nazwa: p.nazwa || '', opis: p.opis || '',
               godzina: Number.isInteger(p.minuty) ? tekstZMinut(p.minuty) : '', od: Number.isInteger(p.od_minuty) ? tekstZMinut(p.od_minuty) : '',
               czynnosc: p.czynnosc || '', maszyna: p.maszyna || '', z_kodu: p.z_kodu || '',
               maszyny: Array.isArray(p.maszyny) && p.maszyny.length ? p.maszyny.slice() : (p.maszyna ? [p.maszyna] : []),
               zdjecie: !!p.wymagaj_zdjecia, notatka: !!p.wymagaj_notatki, skan: !!p.wymagaj_skanu, rcp: !!p.wymagaj_rcp })) };
  }

  /* „💾 Zapisz” przy zwykłym zleceniu (jak „Zapisz jako szablon” w GK Trasy): te same pola, domyślnie POJEDYNCZE
     (właściciel 2026-10-13: zapis nie tylko stałych) — zleca się je potem „Zleć teraz” ile razy trzeba, także kilka
     razy na jednej zmianie; harmonogram kierownik może wybrać w tym samym oknie. Termin — godzina z terminu zlecenia
     (gdy był), inaczej koniec zmiany. */
  function stalyZZlecenia(z) {
    const d = (z && z.dane) || {};
    const t = Date.parse(d.termin);
    return stalyDoFormularza({ tytul: d.tytul, opis: d.opis, dzial: d.dzial, linia: d.linia, maszyna: d.maszyna, wykonawca: d.wykonawca,
                               priorytet: d.priorytet, wymagaj_zdjecia: d.wymagaj_zdjecia !== false, wymagaj_notatki: d.wymagaj_notatki !== false,
                               wymagaj_skanu: d.wymagaj_skanu === true,
                               harmonogram: { rodzaj: 'reczny' },
                               termin: isNaN(t) ? { rodzaj: 'koniec_zmiany' } : { rodzaj: 'godzina', godzina: godzina(t) } });
  }

  /* Termin dla „Zleć teraz”: koniec bieżącej zmiany, najbliższa taka godzina zakładu albo N minut od teraz. */
  function terminTeraz(s, zmiana, teraz) {
    const t = (s && s.termin) || {};
    if (t.rodzaj === 'minuty') return teraz + (+t.minuty || 0) * MIN;
    if (t.rodzaj === 'godzina') {
      const m = /^(\d{1,2}):(\d{2})$/.exec(t.godzina || '');
      if (m) {
        const l = H().lokalny(teraz);
        let ms = H().zLokalnego(l.rok, l.miesiac, l.dzien, +m[1], +m[2]);
        // Jutro = następny dzień KALENDARZA zakładu, nie „teraz + 24 h”: doba zmiany czasu ma 23 albo 25 h, a wtedy
        // +24 h trafiało w złą datę (25.10 o 00:30 z terminem 00:15 — termin już miniony; przegląd 2026-10-06).
        if (ms <= teraz) ms = H().zLokalnego(l.rok, l.miesiac, l.dzien + 1, +m[1], +m[2]);
        return ms;
      }
    }
    return zmiana ? Date.parse(zmiana.do) : teraz + 8 * 3600 * 1000;
  }

  /* Pola okna „Nowe zlecenie” wypełnione zleceniem stałym („Zleć teraz”). */
  /* D67: „Zleć teraz” przy checkliście — gotowe dane zlecenie.utworzone (bez okna „Nowe zlecenie”: pozycji tam nie ma).
     Godziny pozycji od startu bieżącej zmiany (poza zmianą — od teraz), nie dalej niż termin. */
  function checklistaTeraz(kod, s, zmiana, teraz, terminMs) {
    const start = zmiana ? zmiana.od : new Date(teraz).toISOString();
    const granica = !isNaN(terminMs) && terminMs ? new Date(terminMs).toISOString() : (zmiana ? zmiana.do : null);
    const dane = { tytul: s.tytul || '', dzial: s.dzial, priorytet: s.priorytet === 'pilne' ? 'pilne' : 'normalny', stale: kod,
                   pozycje: H().pozycjeWystapienia(s.pozycje || [], start, granica) };
    if (granica) dane.termin = granica;
    if (s.linia && s.linia !== LINIA_KAZDA) dane.linia = s.linia;
    if (s.wykonawca) dane.wykonawca = s.wykonawca;
    if (s.opis) dane.opis = s.opis;
    return dane;
  }

  function zlecenieZeStalego(kod, s, terminMs) {
    // „Każda linia osobno” robi hub; ręczne „Zleć teraz” to jedno zlecenie — dla wszystkich liderów (P8).
    // D72 (audyt 2026-10-16): stara czynność i kilka maszyn jadą dalej — okno „Nowe zlecenie” je pokazuje.
    return { tytul: s.tytul || '', opis: s.opis || '', dzial: s.dzial, linia: s.linia === LINIA_KAZDA ? '' : s.linia || '', maszyna: s.maszyna || '',
             wykonawca: s.wykonawca || '', pilne: s.priorytet === 'pilne', wymagaj_zdjecia: s.wymagaj_zdjecia === true,
             wymagaj_notatki: s.wymagaj_notatki === true, wymagaj_skanu: s.wymagaj_skanu === true && !!s.maszyna, stale: kod, termin: terminMs,
             ...(s.czynnosc ? { czynnosc: s.czynnosc } : {}), ...(Array.isArray(s.maszyny) && s.maszyny.length > 1 ? { maszyny: s.maszyny.slice() } : {}) };
  }

  /* D71 „Zleć teraz” przy zapisanym z wieloma adresatami (wszystkie działy, każdy osobno, wybrane osoby): gotowe dane
     zlecenie.utworzone — po jednym na adresata, jak robi hub w harmonogramie (audyt 2026-10-16: dawniej jedno zlecenie dla
     pierwszego działu). cele = Hala.celeStalego(…); null → wystarczy zwykłe okno „Nowe zlecenie” (jeden adresat). */
  function wieluAdresatow(s) {
    s = s || {};
    return s.kazdy === true || (Array.isArray(s.wykonawcy) && s.wykonawcy.length > 0) || (Array.isArray(s.dzialy) && s.dzialy.length > 1);
  }
  function zleceniaTeraz(kod, s, cele, zmiana, teraz, terminMs) {
    const lista = Array.isArray(s.pozycje) && s.pozycje.length > 0;
    return (cele || []).map(c => {
      const dane = lista ? checklistaTeraz(kod, s, zmiana, teraz, terminMs) : {
        tytul: s.tytul || '', dzial: s.dzial, priorytet: s.priorytet === 'pilne' ? 'pilne' : 'normalny', stale: kod,
        wymagaj_zdjecia: s.wymagaj_zdjecia === true, wymagaj_notatki: s.wymagaj_notatki === true,
        wymagaj_skanu: s.wymagaj_skanu === true && !!s.maszyna };
      if (!lista) {
        if (!isNaN(terminMs) && terminMs) dane.termin = new Date(terminMs).toISOString();
        if (s.opis) dane.opis = s.opis;
        if (s.linia && s.linia !== LINIA_KAZDA) dane.linia = s.linia;
        if (s.maszyna) dane.maszyna = s.maszyna;
        if (Array.isArray(s.maszyny) && s.maszyny.length > 1) dane.maszyny = s.maszyny.slice();
        if (s.czynnosc) dane.czynnosc = s.czynnosc;
      }
      dane.dzial = c.dzial;
      if (c.osoba) dane.wykonawca = c.osoba; else delete dane.wykonawca;
      return dane;
    });
  }

  /* Czas zakładu dla pola datetime-local („2026-10-01T14:00”). */
  function poleCzasu(ms) {
    if (ms === null || ms === undefined || isNaN(ms)) return '';
    const l = H().lokalny(ms), d = n => String(n).padStart(2, '0');
    return `${l.rok}-${d(l.miesiac)}-${d(l.dzien)}T${d(l.godz)}:${d(l.min)}`;
  }

  // ------------------------------------------------------------ administracja (2026-09-28)

  /* „Krzysztof  Hamrol” → „krzysztof hamrol” — tak jak hub porównuje login (hala.py → login_z_nazwy). */
  /* P28 (audyt 10.12): filtry Zapisanych — „Dział” (zapisane dla kilku działów pasuje do każdego z nich) i „Szukaj” (tytuł, opis, dla kogo,
     maszyna, linia, harmonogram; bez wielkości liter i polskich znaków). Pusty filtr = wszystko. */
  function filtrujZapisane(lista, { dzial, szukaj } = {}) {
    const slowa = loginZNazwy(szukaj).split(' ').filter(Boolean);
    return (lista || []).filter(s => (!dzial || (s.dzialyKody || []).includes(dzial))
      && (!slowa.length || (t => slowa.every(x => t.includes(x)))(loginZNazwy([s.tytul, s.opis, s.dla, s.dzialNazwa, s.maszyna, s.liniaNazwa, s.harmonogram, s.kod].filter(Boolean).join(' ')))));
  }
  function loginZNazwy(t) {
    const PL = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };
    return String(t || '').toLowerCase().replace(/[ąćęłńóśźż]/g, z => PL[z]).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[._-]+/g, ' ').split(/\s+/).filter(Boolean).join(' ');
  }

  /* H29 (właściciel 2026-11-27): w Administracji krótka nazwa roli — bez nawiasu z kontraktu („Ekran”, nie „Ekran (konto urządzenia,
     tylko odczyt)”; „Podgląd”, „Kierowca GK Flota”), pełna nazwa w podpowiedzi (`title`). Ta sama reguła co nagłówek menu
     (Hala.nazwaRoliMenu) i tabela Ról — kody ról i kontrakt bez zmian. */
  const nazwaRoliKrotka = nazwa => String(nazwa === null || nazwa === undefined ? '' : nazwa).split(' (')[0];

  /* linieNazwy: linie osoby nazwami — przy jednej linii pusto (D51: „Hala” przy każdym liderze to szum). roleNazwy — krótkie (H29),
     rolePelne — pełne nazwy z kontraktu (podpowiedź chipa). */
  function pracownicyAdmin({ lista, szukaj, nieaktywni, stale, slowniki }) {
    const role = (stale && stale.role) || {};
    const s = loginZNazwy(szukaj);
    return (lista || []).filter(p => (nieaktywni || p.aktywny !== false) && (!s || loginZNazwy(p.nazwa).includes(s) || loginZNazwy(p.id).includes(s)))
      .map(p => Object.assign({}, p, { roleNazwy: (p.role || []).map(r => nazwaRoliKrotka(role[r] || r)),
                                       rolePelne: (p.role || []).map(r => role[r] || r),
                                       linieNazwy: (p.linie || []).map(l => liniaWidoczna(slowniki, l)).filter(Boolean) }))
      .sort((a, b) => (b.zablokowany - a.zablokowany) || (b.aktywny !== false) - (a.aktywny !== false) || a.nazwa.localeCompare(b.nazwa, 'pl'));
  }

  /* Administracja → Maszyny (ocena UX 2026-11-17, poz. 10): lista maszyn z polem „Szukaj” — po nazwie, kodzie i typie (pisownia bez
     znaczenia, wszystkie słowa muszą pasować). Wynik [kod, maszyna] w kolejności nazw; puste pole = wszystkie. */
  /* Właściciel 2026-12-09: „brakuje wózków widłowych i innych urządzeń — serwisować, kody QR, zlecać do UR”. Wózki i urządzenia
     są w tym samym słowniku co maszyny (ten sam kod HALA:M:, przeglądy, zlecenia, awarie), z polem `rodzaj`; brak pola = maszyna
     (stare dane), a dawny `typ: 'wozek'` (lista wózków Magazynu, 1.43.0) to też wózek. Na liniach produkcji (lider: obchody,
     awarie linii) są tylko maszyny. */
  const RODZAJE_URZADZEN = [['maszyna', 'Maszyna', 'Maszyny'], ['wozek', 'Wózek widłowy', 'Wózki widłowe'], ['urzadzenie', 'Inne urządzenie', 'Inne urządzenia']];
  function rodzajUrzadzenia(m) {
    const r = (m || {}).rodzaj;
    if (r === 'wozek' || r === 'urzadzenie') return r;
    return (m || {}).typ === 'wozek' ? 'wozek' : 'maszyna';
  }
  const nazwaRodzajuUrzadzenia = r => (RODZAJE_URZADZEN.find(x => x[0] === r) || RODZAJE_URZADZEN[0])[1];

  /* Linia (i dział) awarii zgłaszanej z Panelu. Test 1–9.12: wózek z listy „Maszyny i urządzenia” szedł na linię produkcji (L1 / „Hala”) —
     powiadomienie dostawali liderzy linii, a Lider Magazynu ani jej nie widział, ani nie mógł potwierdzić naprawy (hub: tylko dział
     „magazyn”). Teraz jak zgłoszenie z GK Magazyn (kontrakt 1.43.0, lider/web/widok.js → wozkiMagazynu + LINIA_AWARII_MAGAZYNU):
     wózek (rodzaj albo dawny typ „wozek”) i maszyna działu Magazyn → linia = dział = „magazyn”. Reszta bez zmian: przy jednej linii
     linia maszyny, przy kilku — wybrana w oknie. */
  function miejsceAwarii(slowniki, kod, liniaZPola) {
    const m = (((slowniki || {}).maszyny) || {})[kod] || {};
    if (rodzajUrzadzenia(m) === 'wozek' || m.dzial === 'magazyn') return { linia: 'magazyn', dzial: 'magazyn' };
    // P09: „Bez linii” w polu Linia — maszyna bez linii idzie jak w GK Produkcja/UR (dzialania.js): swoja linia albo pierwsza.
    if (liniaZPola === BEZ_LINII_AWARII) return { linia: m.linia || Object.keys((slowniki && slowniki.linie) || {})[0] || '' };
    return { linia: wieleLinii(slowniki) ? liniaZPola : (m.linia || liniaZPola) };
  }
  /* P09 (audyt 10.12): w „Zgłoś awarię” przy kilku liniach maszyny bez linii (wózki Magazynu, inne urządzenia) były nie do
     wybrania. Pole Linia dostaje na końcu „Bez linii (Magazyn, wózki, inne)”, gdy takie maszyny są; wybór pokazuje tylko je. */
  const BEZ_LINII_AWARII = '-bez-linii';
  function liniePolaAwarii(linie, slowniki) {
    const bez = Object.values((slowniki && slowniki.maszyny) || {}).some(m => !(m || {}).linia);
    return (linie || []).concat(bez ? [[BEZ_LINII_AWARII, 'Bez linii (Magazyn, wózki, inne)']] : []);
  }
  const maszynaPasujeDoLinii = (m, linia) => !linia || (linia === BEZ_LINII_AWARII ? !(m || {}).linia : (m || {}).linia === linia);

  function maszynyAdmin(slowniki, szukaj, rodzaj) {
    const s = loginZNazwy(szukaj), slowa = s ? s.split(' ') : [];
    return Object.entries((slowniki && slowniki.maszyny) || {})
      .filter(([, m]) => !rodzaj || rodzajUrzadzenia(m) === rodzaj)
      .filter(([kod, m]) => { const t = loginZNazwy([kod, (m || {}).nazwa, (m || {}).typ, nazwaRodzajuUrzadzenia(rodzajUrzadzenia(m))].filter(Boolean).join(' ')); return slowa.every(x => t.includes(x)); })
      .sort(([ka, a], [kb, b]) => String((a || {}).nazwa || ka).localeCompare(String((b || {}).nazwa || kb), 'pl', { numeric: true }));
  }

  /* 16.12 (właściciel, odłożone z 10.12: „eksport .xlsx/PDF i wczytywanie Excel/CSV tam, gdzie ma sens”): listy z Ustawień do pliku
     (model dokumentu GKPliki) i maszyny z pliku. Pobierają te same role co zestawienia (HalaEksport.dlaRol — od 11.12 Kierownik zakładu,
     Menedżer, Prezes; kierownicy działów nic nie pobierają). Wczytanie tylko DODAJE nowe kody: istniejących maszyn nie zmienia ani nie
     usuwa (etykiety QR już wiszą, żywe dane) — takie wiersze są „pominięte, już są”. */
  function maszynyDoPliku(slowniki) {
    const wiele = wieleLinii(slowniki), linie = (slowniki && slowniki.linie) || {};
    const kolumny = [{ nazwa: 'Nazwa', szer: 32 }, { nazwa: 'Kod', szer: 14 }, { nazwa: 'Rodzaj', szer: 18 }, { nazwa: 'Typ', szer: 18 }]
      .concat(wiele ? [{ nazwa: 'Linia', szer: 18 }] : []);
    const wiersze = maszynyAdmin(slowniki, '', '').map(([kod, m]) => [(m || {}).nazwa || '', kod, nazwaRodzajuUrzadzenia(rodzajUrzadzenia(m)), (m || {}).typ || '']
      .concat(wiele ? [(linie[(m || {}).linia] || {}).nazwa || (m || {}).linia || ''] : []));
    return { tytul: 'Maszyny i urządzenia', podtytul: `${wiersze.length} ${odmiana(wiersze.length, 'pozycja', 'pozycje', 'pozycji')}`,
             bloki: [{ typ: 'tabela', nazwa: 'Maszyny', kolumny, wiersze }] };
  }

  // Kolumny pliku maszyn — te same nazwy co w pliku „Pobierz” (wczytanie pobranego pliku działa bez poprawiania kolumn).
  const POLA_MASZYN_PLIKU = [
    { klucz: 'nazwa', napis: 'Nazwa', nazwy: ['nazwa', 'nazwa maszyny', 'maszyna', 'urzadzenie'], wymagane: true },
    { klucz: 'kod', napis: 'Kod', nazwy: ['kod', 'kod qr', 'symbol', 'oznaczenie'], wymagane: true },
    { klucz: 'rodzaj', napis: 'Rodzaj', nazwy: ['rodzaj'] },
    { klucz: 'typ', napis: 'Typ', nazwy: ['typ', 'typ maszyny'] },
  ];
  const MAKS_MASZYN_Z_PLIKU = 500;
  // „Wózek widłowy” / „wozek” / „Inne urządzenie” / „urządzenie” / puste („Maszyna”) → kod rodzaju; nieznane słowo → null.
  function rodzajZTekstu(t) {
    const s = loginZNazwy(t);
    if (!s || s.startsWith('masz')) return 'maszyna';
    if (s.startsWith('woz')) return 'wozek';
    if (s.startsWith('inne') || s.startsWith('urzadz')) return 'urzadzenie';
    return null;
  }
  /* Wiersze arkusza (pod wierszem nagłówka `naglowek`, kolumny wg `mapa` z GKPliki.dopasujKolumny) → { nowe, juz, bledy, nowaLinia }.
     nowe: [{ nr, klucz, wartosc, nazwa, rodzaj }] gotowe do slownik.zapisany (ta sama reguła co okno „Nowa maszyna” — pozycjaZFormularza);
     nowaLinia — hala do zapisania raz, przed pierwszą maszyną (słownik linii pusty). nr = numer wiersza w Excelu (od 1). */
  function maszynyZPliku(wiersze, naglowek, mapa, slowniki) {
    const wynik = { nowe: [], juz: [], bledy: [], nowaLinia: null };
    const sl = (slowniki && slowniki.maszyny) || {};
    const wPliku = new Set();
    const pole = (w, k) => (mapa && mapa[k] >= 0 && w[mapa[k]] !== null && w[mapa[k]] !== undefined ? String(w[mapa[k]]).trim() : '');
    (wiersze || []).forEach((w, i) => {
      if (i <= naglowek || !Array.isArray(w)) return;
      const nr = i + 1;
      const nazwa = pole(w, 'nazwa'), kod = pole(w, 'kod').toUpperCase(), rodzajT = pole(w, 'rodzaj'), typ = pole(w, 'typ');
      if (!nazwa && !kod && !rodzajT && !typ) return;                 // pusty wiersz arkusza
      const rodzaj = rodzajZTekstu(rodzajT);
      if (!rodzaj) { wynik.bledy.push({ nr, kod, powod: `nieznany rodzaj „${rodzajT}” — wpisz Maszyna, Wózek widłowy albo Inne urządzenie` }); return; }
      if (kod && sl[kod]) { wynik.juz.push({ nr, kod, nazwa: nazwa || (sl[kod] || {}).nazwa || '' }); return; }
      if (kod && wPliku.has(kod)) { wynik.bledy.push({ nr, kod, powod: `kod ${kod} jest w pliku drugi raz` }); return; }
      if (wynik.nowe.length >= MAKS_MASZYN_Z_PLIKU) { wynik.bledy.push({ nr, kod, powod: `najwyżej ${MAKS_MASZYN_Z_PLIKU} nowych pozycji naraz — resztę wczytaj drugim plikiem` }); return; }
      const p = pozycjaZFormularza('maszyny', { kod, nazwa, typ, rodzaj, linia: '' }, slowniki, null);
      if (p.bledy.length) { wynik.bledy.push({ nr, kod, powod: p.bledy.join(' ') }); return; }
      wPliku.add(kod);
      if (p.nowaLinia && !wynik.nowaLinia) wynik.nowaLinia = p.nowaLinia;
      wynik.nowe.push({ nr, klucz: p.klucz, wartosc: p.wartosc, nazwa, rodzaj: nazwaRodzajuUrzadzenia(rodzaj) });
    });
    return wynik;
  }

  /* Pracownicy do pliku: lista, którą widać w Ustawieniach (szukaj, „Pokaż wyłączone”, dział) — imię i nazwisko, login, funkcje, linie,
     telefon, stan konta. Bez haseł, PIN-ów i kart (tych dane listy i tak nie mają). `osoby` = wynik pracownicyAdmin. */
  function pracownicyDoPliku(osoby) {
    const stan = p => (p.aktywny === false ? 'Wyłączone' : p.zablokowany ? 'Zablokowane' : 'Aktywne');
    const wiersze = (osoby || []).map(p => [p.nazwa || '', p.id || '', (p.rolePelne || []).join(', '), (p.linieNazwy || []).join(', '), p.telefon || '', stan(p)]);
    return { tytul: 'Pracownicy', podtytul: `${wiersze.length} ${odmiana(wiersze.length, 'osoba', 'osoby', 'osób')}`, poziomo: true,
             bloki: [{ typ: 'tabela', nazwa: 'Pracownicy', kolumny: [{ nazwa: 'Imię i nazwisko', szer: 28 }, { nazwa: 'Login', szer: 18 },
               { nazwa: 'Funkcje', szer: 40 }, { nazwa: 'Linie', szer: 16 }, { nazwa: 'Telefon', szer: 16 }, { nazwa: 'Konto', szer: 12 }], wiersze }] };
  }

  // Biuro i administrator GK Trasy / GK Flota (D32, GK-KONTA.md §1): hasło min. 8 znaków zamiast PIN-u.
  const ROLE_BIUROWE = ['trasy_biuro', 'trasy_admin', 'flota_biuro', 'flota_admin'];
  const biuroTransportu = role => [].concat(role || []).some(r => ROLE_BIUROWE.includes(r));

  /* Role w grupach do okna osoby: „Produkcja i jakość”, „GK Trasy”, „GK Flota”, „Marketing” (stale.grupy_rol w kontrakcie).
     Rola spoza grup (np. nowa w kontrakcie) trafia do pierwszej grupy — żadna nie może zniknąć z okna.
     dozwolone (D49): role, które nadaje zarządzający zespołem (zakres z huba) — tylko one; null = administrator, wszystkie.
     Opisy grup (hierarchia, hasło biura) są dla administratora — zarządzający widzi same swoje role. */
  /* D92 (właściciel 2026-11-19): funkcje wycofane (stale.role_wycofane, dziś „marketing”) nie są do wyboru — chyba że osoba już
     ją ma (`maOsoba` = role edytowanego konta): wtedy zostaje zaznaczona i widoczna, żeby zapis jej nie zgubił. Hub i tak odrzuca
     NADANIE wycofanej funkcji (zapisz_pracownika). */
  function grupyRol(stale, dozwolone, maOsoba) {
    const role = (stale && stale.role) || {};
    const wycofane = ((stale && stale.role_wycofane && stale.role_wycofane.role) || []).filter(r => !(maOsoba || []).includes(r));
    const grupy = ((stale && stale.grupy_rol) || [{ nazwa: 'Role', role: Object.keys(role) }])
      .map(g => ({ nazwa: g.nazwa, opis: g.opis || '', role: (g.role || []).filter(r => role[r] && !wycofane.includes(r))
        .map(r => ({ kod: r, nazwa: nazwaRoliKrotka(role[r]), pelna: role[r] })) }));   // H29: krótka nazwa przy polu, pełna w podpowiedzi
    const w = new Set(grupy.flatMap(g => g.role.map(r => r.kod)).concat(wycofane));
    for (const [kod, nazwa] of Object.entries(role)) if (!w.has(kod) && grupy.length) grupy[0].role.push({ kod, nazwa: nazwaRoliKrotka(nazwa), pelna: nazwa });
    if (Array.isArray(dozwolone))
      for (const g of grupy) { g.role = g.role.filter(r => dozwolone.includes(r.kod)); g.opis = ''; }
    return grupy.filter(g => g.role.length);
  }

  /* Formularz osoby → dane dla POST /api/v1/admin/pracownik albo lista błędów po polsku.
     istniejacy = null przy nowej osobie; wszyscy = pełna lista (unikalny login i imię i nazwisko). */
  function pracownikZFormularza(f, istniejacy, wszyscy) {
    const bledy = [];
    const nazwa = String(f.nazwa || '').trim().replace(/\s+/g, ' ');
    // 15.12: reguła „dwa wyrazy” tylko dla nowej osoby albo zmienionej nazwy — istniejące konto o jednowyrazowej nazwie (wbudowane
    // konto admina) musi dać się zapisać bez zmiany nazwy, np. żeby je wyłączyć. (Pliki web idą na Pages — t_dostep pilnuje słów z danych testowych.)
    const bezZmianyNazwy = !!istniejacy && nazwa === String(istniejacy.nazwa || '').trim().replace(/\s+/g, ' ');
    if (nazwa.split(' ').length < 2 && !bezZmianyNazwy) bledy.push('Podaj imię i nazwisko — to jest login pracownika.');
    const inni = (wszyscy || []).filter(p => !istniejacy || p.id !== istniejacy.id);
    const loginy = p => [p.nazwa].concat(p.loginy || []).map(loginZNazwy);
    if (nazwa && inni.some(p => p.aktywny !== false && loginy(p).includes(loginZNazwy(nazwa))))
      bledy.push(`Osoba „${nazwa}” już jest. Imię i nazwisko to login — dopisz coś, np. „${nazwa} 2”.`);
    let id = istniejacy ? istniejacy.id : loginZNazwy(nazwa).replace(/ /g, '.').replace(/[^a-z0-9.]/g, '');
    if (!istniejacy && id) { const baza = id; let i = 2; while (inni.some(p => p.id === id)) id = `${baza}${i++}`; }
    const role = [].concat(f.role || []).filter(Boolean);
    if (!role.length) bledy.push('Zaznacz co najmniej jedną rolę.');
    // D43: człowiek — hasło (startowe haslo123 albo wpisane przez administratora). Od 2026-11-26 bez PIN-u: konto samego
    // ekranu ma jedno HASŁO (min. 8 znaków, pole formularza dalej „pin”) — idzie do huba jako „haslo”; człowiekowi pola PIN
    // nie wysyłamy wcale (hub by je odrzucił).
    const ekran = role.length === 1 && role[0] === 'ekran';
    const sekretEkranu = ekran ? String(f.pin || '').trim() : '';
    const haslo = String(f.haslo || '').trim();
    if (ekran) {
      if (!sekretEkranu && (!istniejacy || !istniejacy.ekran)) bledy.push('Konto ekranu potrzebuje hasła (min. 8 znaków).');
      if (sekretEkranu && sekretEkranu.length < 8) bledy.push('Hasło ekranu: min. 8 znaków (litery, cyfry, znaki).');
      else if (sekretEkranu && sekretEkranu.length > 128) bledy.push('Hasło ekranu: najwyżej 128 znaków.');
      else if (sekretEkranu && sekretEkranu.toLowerCase() === 'haslo123') bledy.push('„haslo123” to hasło startowe — wpisz inne.');
    }
    const startowe = !ekran && (!istniejacy || f.haslo_startowe === true);
    if (startowe && haslo) {
      const b = bladHasla(haslo, nazwa, true);
      if (b) bledy.push('Hasło startowe: ' + b);
    }
    // Hub nie zna długości hasła sprzed D43 (import z programu) — rola biura dochodzi tylko z hasłem startowym.
    if (biuroTransportu(role) && istniejacy && !startowe && !istniejacy.dlugie_haslo)
      bledy.push('Rola Spedytora (GK Strefa Płyt) albo Biura (GK Flota) wymaga hasła min. 8 znaków — kliknij „Resetuj hasło”.');
    const telefon = String(f.telefon || '').trim();
    if (!/^[0-9+()\- ]{0,30}$/.test(telefon)) bledy.push('Telefon: cyfry, spacje, + i myślnik, np. 600 100 200.');
    const dane = { id, nazwa, role, linie: [].concat(f.linie || []).filter(Boolean), aktywny: f.aktywny !== false, telefon };
    if (sekretEkranu) dane.haslo = sekretEkranu;
    if (startowe && haslo) dane.haslo = haslo;
    if (istniejacy && startowe) dane.haslo_startowe = true;
    const karta = String(f.karta || '').trim();
    if (karta) dane.karta = karta; else if (f.usun_karte) dane.usun_karte = true;
    // 1.50.0: „Jedna zmiana dziennie” — tylko gdy formularz ma to pole (okno osoby w Panelu); inne wywołania wysyłają jak dotąd.
    if (typeof f.jedna_zmiana === 'boolean') dane.jedna_zmiana = f.jedna_zmiana;
    return { bledy, dane };
  }

  /* Hasło według reguł huba (hala.py → blad_hasla, D43 §1, D46) — tekst błędu albo null: min. 8 znaków (najwyżej 128), nie
     haslo123 (startowe: wolno samo haslo123). Oczywiste, powtórzony znak i imię/nazwisko wolno (D46, właściciel 2026-10-08). */
  function bladHasla(haslo, nazwa, startowe) {
    const h = String(haslo || '').trim();
    if (h.length < 8) return 'min. 8 znaków (litery, cyfry, znaki) — albo zostaw puste (haslo123).';
    if (h.length > 128) return 'najwyżej 128 znaków.';
    if (!startowe && h.toLowerCase() === 'haslo123') return '„haslo123” to hasło startowe — wpisz inne.';
    return null;
  }

  /* Stan hasła osoby w Administracji (D43): znacznik na liście (pusty = nic do zrobienia) i zdanie w oknie osoby.
     p: wiersz GET /admin/pracownicy ({ekran, haslo_do_zmiany, ma_haslo, ma_pin}). Od 2026-11-26 bez PIN-u (pola ma_pin
     i pin_do_zmiany hub dalej podaje, ale nic nie znaczą); konto ekranu ma jedno hasło (ma_haslo, u starszego huba ma_pin). */
  function stanHasla(p) {
    if (!p) return { znacznik: '', klasa: '', opis: '' };
    if (p.ekran) return (p.ma_haslo || p.ma_pin) ? { znacznik: '', klasa: '', opis: 'Konto ekranu — jedno hasło (zmienia je Menedżer w tym oknie).' }
      : { znacznik: 'bez hasła', klasa: 'tekst-alarm', opis: 'Konto ekranu bez hasła — wpisz je i zapisz.' };
    if (p.haslo_do_zmiany) return { znacznik: 'hasło startowe', klasa: 'slaby',
      opis: 'Hasło startowe (haslo123) — przy pierwszym logowaniu osoba ustawi własne hasło.' };
    return { znacznik: '', klasa: '', opis: 'Hasło ustawione.' };
  }

  /* Status połączenia programu (Administracja → Połączenia GK) po ludzku. lokalny (D42): klucz zrobił hub dla programu
     na tym komputerze i położył go w pliku połączenia — nikt go nie wkleja. */
  function polaczenieGK(p, teraz) {
    if (!p || !p.klucz) return { stan: 'Brak klucza', kolor: 'neutral', opis: 'Program na tym komputerze połączy się sam, gdy ruszy. '
      + 'Na innym komputerze: utwórz klucz i wpisz go w ustawieniach programu.' };
    if (!p.wlaczone) return { stan: 'Wyłączone', kolor: 'neutral', opis: 'Program nie pobiera kont i nie połączy się sam. '
      + 'Włącza je „Połącz na tym komputerze” albo nowy klucz.' };
    const skad = p.lokalny ? 'Program na tym komputerze — połączony sam (bez klucza do wklejania)' : 'Klucz wpisany ręcznie';
    if (!p.ostatnio) return { stan: 'Czeka na program', kolor: 'uwaga', opis: `${skad}. Program jeszcze się nie odezwał.` };
    const min = Math.round((teraz - Date.parse(p.ostatnio)) / 60000);
    return { stan: min <= 15 ? 'Działa' : 'Cisza', kolor: min <= 15 ? 'ok' : 'uwaga',
             opis: `${skad} · ostatnio ${min < 1 ? 'przed chwilą' : min < 120 ? `${min} min temu` : `${Math.round(min / 60)} h temu`}` +
                   ` · instalacja ${p.instancja ? 'przypięta' : 'nieprzypięta'} · kont: ${p.konta}` };
  }

  /* GK Trasy i GK Flota na stronie telefonów (D42): hub wysyła ich aplikacje i adres.json na Pages z plików, które programy
     zapisują na tym komputerze. d.programy = GET /api/v1/admin/dostep → programy. */
  function programyNaPages(d, teraz) {
    const kiedy = iso => kiedyKrotko(iso, teraz);
    return ((d && d.programy) || []).map(p => {
      const n = p.na_pages || {}, plik = p.plik || {};
      let stan, kolor, opis;
      if (p.stan === 'wylaczone') { stan = 'Nie dotyczy'; kolor = 'neutral'; opis = 'Ten serwer nie widzi programów z tego komputera (dane testowe).'; }
      else if (p.stan === 'brak' || !p.plik) { stan = 'Brak programu'; kolor = 'neutral'; opis = `${p.nazwa} nie działa na tym komputerze albo jeszcze się nie zgłosił (zgłasza się sam przy starcie).`; }
      else if (p.stan === 'bez_tunelu') { stan = 'Bez tunelu'; kolor = 'uwaga'; opis = `${p.nazwa} nie ma tunelu — telefony spoza firmy go nie znajdą. Włącz tunel w ustawieniach programu.`; }
      else if (p.blad) { stan = p.stan === 'bez_tokenu' ? 'Bez tokenu' : 'Błąd'; kolor = 'alarm'; opis = p.blad; }
      else if (p.stan === 'aktualne') { stan = 'Aktualne'; kolor = 'ok'; opis = `Na Pages wersja ${n.wersja_aplikacji || '?'} (wysłana ${kiedy(n.opublikowano)}), adres danych wpisany ${kiedy(n.adres_zmieniono)}.`; }
      else { stan = 'Wysyłam'; kolor = 'uwaga'; opis = 'Nowy adres albo nowa wersja programu — serwer wysyła je na Pages sam, chwilę to trwa.'; }
      return { program: p.program, nazwa: p.nazwa, stan, kolor, opis, adres: p.adres || '', adres_danych: plik.adres || '',
               na_pages: !!n.opublikowano };
    });
  }

  /* Dostęp z telefonów (D33): stan tunelu, wersji na GitHub Pages i adresu w konfiguracja.json po ludzku —
     z tym, co zrobić. d = odpowiedź GET /api/v1/admin/dostep. */
  /* „02.10.2026 11:58” w czasie zakładu (Hala.dataGodzina, §1d pkt 6). */
  function kiedyKrotko(iso, teraz) {
    if (!iso) return '';
    return H().dataGodzina(Date.parse(iso), teraz);
  }

  function dostepZTelefonow(d, teraz) {
    const t = (d && d.tunel) || {}, p = (d && d.pages) || {}, u = (d && d.ustawienia) || {};
    const kiedy = iso => kiedyKrotko(iso, teraz);
    let tunel;
    if (t.wstrzymany) tunel = { stan: 'Wstrzymany', kolor: 'neutral', opis: t.wstrzymany };
    else if ((t.ustawiony || t.tryb) === 'brak') tunel = { stan: 'Wyłączony', kolor: 'neutral',
      opis: 'Telefony spoza sieci firmowej nie połączą się z serwerem. Włącz tunel: Ustawienia → Serwer → Tunel i GitHub.' };
    else if (t.stan === 'dziala' && t.zapasowy) tunel = { stan: 'Adres zapasowy', kolor: 'uwaga',
      opis: 'Stały adres (Cloudflare) nie połączył się, więc telefony łączą się adresem losowym — działają normalnie. '
        + (t.blad_stalego ? `Powód: ${t.blad_stalego} ` : '') + 'Serwer spróbuje stałego adresu przy następnym uruchomieniu albo po ponownym zapisie.' };
    else if (t.stan === 'dziala') tunel = { stan: 'Działa', kolor: 'ok', opis: t.tryb === 'staly' ? 'Tunel stały — adres się nie zmienia.'
      : 'Adres zmienia się po każdym uruchomieniu serwera — serwer wpisuje go na GitHub, a telefony znajdują go same.' };
    else if (t.stan === 'blad') tunel = { stan: 'Błąd', kolor: 'alarm', opis: t.blad || 'Tunel nie działa.' };
    else tunel = { stan: 'Łączy się', kolor: 'uwaga', opis: 'Za chwilę pojawi się adres (pierwsze włączenie pobiera program tunelu).' };
    tunel.adres = t.stan === 'dziala' ? t.adres || '' : '';
    // Strażnik tunelu (D39): hub co 2 min pyta siebie przez tunel jak telefon — „działa” cloudflared to jeszcze nie
    // działający tunel (Cloudflare potrafi skasować nazwę po cichu).
    const s = (d && d.straznik) || {};
    const proby = n => `${n} ${n === 1 ? 'próba' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'próby' : 'prób'}`;
    const godz = iso => kiedy(iso);     // „sprawdzony 02.10.2026 11:58”
    tunel.straznik = null;
    if (tunel.stan === 'Wyłączony' || tunel.stan === 'Wstrzymany') { /* strażnik śpi razem z tunelem */ }
    else if (s.wynik === 'odpowiada') tunel.straznik = { kolor: 'ok', tekst: `Sprawdzony ${godz(s.sprawdzony)} — odpowiada.` };
    else if (s.wynik === 'brak_internetu') tunel.straznik = { kolor: 'uwaga',
      tekst: `Brak internetu w biurze (sprawdzony ${godz(s.sprawdzony)}) — nowy tunel serwer uruchomi, gdy internet wróci.` };
    else if (s.wynik === 'nie_odpowiada' || s.nie_odpowiada_od) {
      tunel.straznik = { kolor: 'alarm', tekst: `Nie odpowiada od ${godz(s.nie_odpowiada_od)} (${proby(s.proby || 0)})` +
        (s.restarty ? ` — serwer uruchomił nowy tunel ${s.restarty}×.` : ' — po 3 próbach serwer uruchomi nowy tunel.') +
        (s.powod ? ` Ostatnio: ${s.powod}.` : '') };
      if (t.stan === 'dziala') { tunel.stan = 'Nie odpowiada'; tunel.kolor = 'alarm'; }
    }

    const wersje = Object.entries(p.wersje || {});
    const stare = wersje.filter(([, w]) => w.na_pages !== w.biezaca).map(([app]) => (app === 'wspolne' ? 'pliki wspólne' : app));
    let wersja;
    if (!wersje.some(([, w]) => w.na_pages)) wersja = { stan: 'Nie wysłano', kolor: 'uwaga',
      opis: 'Wyślij aplikacje na GitHub — inaczej telefony nie mają czego otworzyć pod adresami niżej.' };
    else if (p.aktualne) wersja = { stan: 'Aktualna', kolor: 'ok', opis: 'Na GitHub Pages jest ta sama wersja aplikacji co na serwerze.' };
    else wersja = { stan: 'Starsza wersja', kolor: 'alarm', opis: `Wyślij aplikacje na GitHub — na Pages jest starsza wersja (${stare.join(', ')}).` };
    const o = p.opublikowano;
    wersja.ostatnio = o ? `Wysłano ${kiedy(o.czas)}${o.kto ? ` (${o.kto})` : ''}` : '';

    const c = p.cichy || {};
    let adres;
    if (!u.github_token_ustawiony) adres = { kolor: 'uwaga', opis: 'Bez tokenu GitHub serwer nie wpisze nowego adresu tunelu na Pages — wklej go w Ustawieniach → Serwer → Tunel i GitHub.' };
    else if (c.blad) adres = { kolor: 'alarm', opis: `Adresu nie udało się wpisać na GitHub (${kiedy(c.czas)}): ${c.blad}` };
    else if (tunel.adres && p.adres_huba === tunel.adres) adres = { kolor: 'ok', opis: `Telefony dostają bieżący adres serwera (wpisany ${kiedy(c.czas)}).` };
    else if (tunel.adres) adres = { kolor: 'uwaga', opis: 'Bieżącego adresu tunelu jeszcze nie ma na GitHub — serwer wpisuje go sam, chwilę to trwa.' };
    else adres = { kolor: 'neutral', opis: p.adres_huba ? `Na GitHub jest adres ${p.adres_huba} — zadziała, gdy ruszy tunel.` : '' };

    let powod = '';
    if (p.trwa) powod = 'Wysyłka trwa…';
    else if (!u.github_token_ustawiony) powod = 'Najpierw wklej token GitHub: Ustawienia → Serwer → Tunel i GitHub.';
    else if (!tunel.adres) powod = 'Najpierw musi działać tunel — bez niego aplikacje na Pages nie mają gdzie wysyłać danych.';
    return { tunel, wersja, adres, wyslij: { mozna: !powod, powod }, aplikacje: p.aplikacje || [], strona: p.adres || '',
      serwer: aktualizacjaSerwera(d && d.serwer, teraz) };
  }

  /* „Zaktualizuj serwer teraz” (2026-10-26) po ludzku: stan automatu aktualizacji serwera (hub czyta go z pliku, który
     zapisuje aktualizacja.py) i to, czy prośba już czeka na strażnika. null — hub nie stoi na serwerze GK (brak karty). */
  function aktualizacjaSerwera(sr, teraz) {
    if (!sr) return null;
    const kiedy = iso => kiedyKrotko(iso, teraz);
    const wersja = sr.wersja ? `Zainstalowana wersja: ${sr.wersja}. ` : '';
    const ost = sr.ostatnia_aktualizacja || {};
    let stan, kolor, opis;
    if (sr.prosba) { stan = 'Czeka na start'; kolor = 'uwaga';
      opis = `Prośba wysłana ${kiedy(sr.prosba.czas)}${sr.prosba.kto ? ` (${sr.prosba.kto})` : ''} — serwer zacznie w ciągu 5 minut, `
        + 'a skończy po kilku minutach. GK Produkcja na chwilę przestanie odpowiadać — to normalne.'; }
    else if (sr.wynik === 'blad') { stan = 'Błąd'; kolor = 'alarm'; opis = `${sr.opis || 'Serwer nie może sprawdzić nowych wersji.'}`; }
    else if (sr.wynik === 'cofnieta' || (ost.wynik === 'cofnieta' && sr.wynik !== 'zainstalowana')) { stan = 'Wróciła stara wersja'; kolor = 'alarm';
      opis = `${sr.opis || ost.opis || 'Nowa wersja nie wstała, serwer wrócił do poprzedniej.'}`; }
    else if (sr.wynik === 'zainstalowana') { stan = 'Zaktualizowany'; kolor = 'ok'; opis = sr.opis || 'Nowa wersja działa.'; }
    else if (sr.wynik === 'aktualna') { stan = 'Aktualny'; kolor = 'ok'; opis = 'Na GitHubie nie ma nowszej wersji.'; }
    else { stan = 'Nie wiadomo'; kolor = 'neutral'; opis = sr.opis || 'Serwer jeszcze nic nie sprawdził.'; }
    const kontrola = sr.sprawdzono || sr.ostatnia_kontrola;
    return { stan, kolor, opis: `${wersja}${opis}${kontrola ? ` Ostatnie sprawdzenie: ${kiedy(kontrola)}.` : ''}`.trim(),
      mozna: !sr.prosba };
  }

  /* Logowanie z internetu (D35) po ludzku: alarm sieci zakładu (z tym, co zrobić), licznik złych haseł z internetu
     i konta zablokowane z internetu. l = GET /api/v1/admin/dostep → logowanie. alarm.wpis = co dopisać do sieci zakładu
     przyciskiem „Wpisz mój adres” (IPv6 jako sieć /64); pusty, gdy hub nie widzi stąd adresu internetu. */
  function logowanieZInternetu(l, teraz) {
    l = l || {};
    const wpis = l.twoj_wpis || l.twoj_adres || '';
    let alarm = null;
    if (l.alarm === 'lokalny') alarm = { wpis: '', opis: `Sieć zakładu nie jest ustawiona, a telefony łączą się przez internet. `
      + `Ten komputer łączy się z sieci lokalnej (${l.twoj_adres || '?'}), więc serwer nie widzi stąd adresu internetu biura. `
      + 'Otwórz GK Produkcja z adresu na GitHub Pages (kod QR niżej) na komputerze w biurze i tam naciśnij „Wpisz mój adres”.' };
    else if (l.alarm === 'pusta') alarm = { wpis, opis: 'Sieć zakładu nie jest ustawiona, a telefony łączą się przez internet — '
      + `złe hasła obcych mogą zablokować logowanie telefonom w firmie. Jesteś teraz w firmowej sieci? Wpisz jej adres: ${wpis}.` };
    else if (l.alarm === 'inny_adres') alarm = { wpis, opis: `Łączysz się z adresu ${wpis}, którego nie ma w sieci zakładu `
      + `(${(l.siec_zakladu || []).join(', ')}). Jesteś teraz w firmowej sieci (np. biuro dostało nowy adres)? Dopisz go.` };
    const n = l.zle_proby_godzina || 0;
    const licznik = { tekst: `Złe hasła z internetu w ostatniej godzinie: ${n}`, kolor: n >= 30 ? 'alarm' : n ? 'uwaga' : 'ok' };
    const zablokowane = (l.zablokowane || []).map(z => ({ id: z.id, nazwa: z.nazwa || z.id, konto: z.rodzaj === 'konto',
      opis: z.rodzaj === 'konto' ? `zablokowane z internetu do ${kiedyKrotko(z.do, teraz)} albo do odblokowania — w firmowym wifi loguje się`
        : `z internetu czeka do ${kiedyKrotko(z.do, teraz)} (10 złych haseł)` }));
    return { alarm, licznik, zablokowane };
  }

  /* Kopie poza komputerem (etap 2) — formularz → { bledy, dane } dla POST /api/v1/admin/kopie. Hub i tak sprawdza folder
     na dysku (czy jest, czy da się pisać, czy to nie katalog żywej bazy); tu tylko to, co widać od razu. */
  function kopieZFormularza(f) {
    const bledy = [];
    const folder = String(f.kopia_folder || '').trim().replace(/^"(.*)"$/, '$1');
    // Pełna ścieżka: C:\…, \\serwer\…, /Volumes/… — względna wylądowałaby obok programu, czyli na tym samym dysku.
    if (folder && !/^([A-Za-z]:[\\/]|\\\\|\/)/.test(folder)) bledy.push('Folder kopii: pełna ścieżka, np. E:\\GK-kopie albo folder OneDrive.');
    const mies = String(f.retencja_zdjec_mies === undefined || f.retencja_zdjec_mies === null ? '' : f.retencja_zdjec_mies).trim();
    if (mies && !(/^\d+$/.test(mies) && +mies >= 1 && +mies <= 120)) bledy.push('Przechowywanie zdjęć: liczba miesięcy 1–120 albo puste pole (bez kasowania).');
    return { bledy, dane: { kopia_folder: folder, retencja_zdjec_mies: mies ? String(+mies) : '' } };
  }

  /* Stan kopii po ludzku (GET /api/v1/admin/kopie) — kolor jak alarm huba: brak folderu, folder niedostępny,
     ostatnia udana starsza niż 26 h albo żadna z błędem = alarm. */
  function stanKopii(k, teraz) {
    k = k || {};
    const u = k.ustawienia || {}, s = k.stan || {};
    const kiedy = iso => kiedyKrotko(iso, teraz);
    let stan, kolor, opis;
    const wiekH = s.ostatnia_udana ? (teraz - Date.parse(s.ostatnia_udana)) / 3600000 : null;
    if (!u.kopia_folder) { stan = 'Nie ustawione'; kolor = 'alarm'; opis = 'Kopie leżą tylko na tym komputerze — padnięty dysk zabierze bazę razem z nimi. Wpisz folder niżej.'; }
    else if (s.trwa) { stan = 'Kopiuję…'; kolor = 'uwaga'; opis = 'Pierwsza kopia zdjęć może potrwać kilka minut.'; }
    else if (!s.folder_dostepny) { stan = 'Folder niedostępny'; kolor = 'alarm'; opis = `Nie ma folderu ${u.kopia_folder} — podłącz dysk zewnętrzny (albo sprawdź OneDrive/Dysk Google).`; }
    else if (wiekH === null) { stan = s.blad ? 'Błąd' : 'Czeka'; kolor = s.blad ? 'alarm' : 'uwaga'; opis = s.blad || 'Pierwsza kopia zrobi się sama w ciągu kilku minut (albo „Zrób kopię teraz”).'; }
    else if (wiekH > 26) { stan = 'Stara'; kolor = 'alarm'; opis = `Ostatnia udana ${kiedy(s.ostatnia_udana)}.${s.blad ? ' ' + s.blad : ''}`; }
    else { stan = 'Aktualna'; kolor = 'ok'; opis = `Ostatnia udana ${kiedy(s.ostatnia_udana)}${s.plik ? ` (${s.plik})` : ''}.${s.blad ? ' Ostatnia próba: ' + s.blad : ''}`; }
    const mb = b => `${Math.max(1, Math.round((b || 0) / 1048576))} MB`;
    return { stan, kolor, opis, kopie: (s.kopie || []).map(p => `${p.plik.replace(/^hala-|\.db$/g, '')} · ${mb(p.rozmiar)}`),
             lokalna: s.lokalna ? `Kopia na tym komputerze (co godzinę): ${kiedy(s.lokalna)}` : '' };
  }

  /* Gdzie w Ustawieniach naprawia się alarm (UI etap 2): część (chip) i miejsce w niej. Dostęp z telefonów, kopie i tunel są w części
     „Serwer” (kod części: serwis; od 2026-12-10 — wcześniej „Administracja → Ustawienia”). Ścieżkę ze starszego huba („Administracja →
     Dostęp z telefonów”, „Administracja → Ustawienia → …”) poprawiamy tutaj, bo te same zdania idą też w pushu, a hub i Panel mają mówić
     o tym samym miejscu. Miejsce na dysku i tunel bez odpowiedzi naprawia się poza Panelem — tunel prowadzi do stanu tunelu, miejsce nigdzie. */
  const GDZIE_ALARMU = {
    pages: { czesc: 'serwis', sekcja: 'dostep' }, tunel: { czesc: 'serwis', sekcja: 'dostep' },
    token: { czesc: 'serwis', sekcja: 'formularz-dostepu' }, kopia: { czesc: 'serwis', sekcja: 'formularz-kopii' },
    aktualizacja: { czesc: 'serwer_gk' },   // wydanie 5: wersja serwera i „Zaktualizuj teraz” — karta „Serwer GK”
  };
  const gdzieAlarmu = kod => GDZIE_ALARMU[kod] || (/^pages_/.test(String(kod || '')) ? GDZIE_ALARMU.pages : null);

  /* Alarmy huba dla administratora (GET /api/v1/admin/alarmy) → wstęga nad Ustawieniami. Kolejność: najpierw to,
     co odcina telefony (adres huba, token), potem kopie i miejsce. gdzie — przycisk „Pokaż” przy alarmie. */
  function alarmyAdmina(lista) {
    const waga = { pages: 0, pages_trasy: 0, pages_flota: 0, token: 1, kopia: 2, miejsce: 3 };
    return (lista || []).slice().sort((a, b) => (waga[a.kod] ?? 9) - (waga[b.kod] ?? 9))
      .map(a => ({ kod: a.kod, tytul: a.tytul || 'Alarm',
                   opis: String(a.opis || '').replace(/Administracja → (Ustawienia → )?(📱 )?Dostęp z telefonów/g, 'Ustawienia → Serwer → Dostęp z telefonów')
                     .replace(/Administracja → Ustawienia → /g, 'Ustawienia → Serwer → '),
                   gdzie: gdzieAlarmu(a.kod) }));
  }

  /* Komunikat o liście uciętej limitem (etap 1): GET /api/v1/stan/<typ> niesie ucieto/razem/pokazano, gdy pasuje więcej
     obiektów, niż zmieścił limit (5000 w Panelu). Pusty tekst, gdy lista jest kompletna. */
  function komunikatUciecia(odp) {
    if (!odp || !odp.ucieto) return '';
    return `Pokazano ${odp.pokazano} z ${odp.razem} — zawęź okres albo filtry, bo liczby mogą być niepełne.`;
  }

  /* Logowanie R1 (2026-11-10): ekran „Logowania” (Administracja → Logowania; tylko administrator, tylko odczyt). Odpowiedź
     GET /api/v1/admin/logowania → to, co pokazać: dziennik logowań (kto, kiedy, skąd — bez haseł), lista kont, które nadal mają
     hasło startowe, i niespójności wykryte w dzienniku. Adres IP trafia tu tylko dlatego, że cały ekran jest za rolą administratora. */
  const WYNIKI_LOGOWAN = {
    ok: ['Zalogowano', 'ok'], zle_haslo: ['Złe hasło', 'alarm'], zly_pin: ['Zły PIN', 'alarm'], wymagane_haslo: ['Wymagane hasło', 'uwaga'],
    pauza: ['Pauza po złych próbach', 'alarm'], seria: ['Seria złych prób', 'alarm'], limit_adresu: ['Limit prób z adresu', 'alarm'],
    konto_wylaczone: ['Konto wyłączone', 'alarm'], startowe_wygaslo: ['Hasło startowe wygasło', 'uwaga'], nieznany: ['Nieznany identyfikator', 'uwaga'],
    ustawienie: ['Ustawiono hasło', 'ok'], wylogowanie: ['Wylogowano', 'ok'], inny: ['Inna odmowa', 'uwaga'],
  };
  const ZRODLA_LOGOWAN = { zaklad: 'sieć zakładu', internet: 'internet', lokalny: 'ten komputer' };
  // Przegląd UI 2026-11-27: pełne, stałe nazwy programów (STYL-GK §5), nie „Lider”/„Trasy”.
  const PROGRAMY_LOGOWAN = { panel: 'GK Produkcja (Zakład)', lider: 'GK Produkcja', ur: 'GK Produkcja (Utrzymanie Ruchu)', kj: 'GK Produkcja (Kontrola Jakości)', trasy: 'GK Strefa Płyt', flota: 'GK Flota',
                             szkolenia: 'GK Szkolenia', wycena: 'GK Wycena', foto: 'GK Foto', czytnik: 'GK Czytnik' };
  // Nazwy funkcji (D92, 2026-11-19 — tylko napisy; kody ról bez zmian). Kody bez słownika kontraktu (biuro, kierowca, kierownik-ur…)
  // przychodzą z dziennika logowań programów.
  const NAZWY_ROL_LOGOWAN = { admin: 'Menedżer', kierownik: 'Kierownik zakładu', biuro: 'Biuro', lider: 'Lider Produkcji GK', mistrz: 'Mistrz Produkcji GK', brygadzista_sp: 'Lider Produkcji SP', mechanik: 'Pracownik Utrzymania Ruchu',
                              kontroler: 'Pracownik Kontroli Jakości', kierowca: 'Kierowca', 'kierownik-ur': 'Lider Utrzymania Ruchu', 'kierownik-kj': 'Kierownik Kontroli Jakości',
                              kierownik_ur: 'Lider Utrzymania Ruchu', kierownik_kj: 'Kierownik Kontroli Jakości', kierownik_mag: 'Lider Magazynu', pracownik_mag: 'Pracownik Magazynu', prezes: 'Prezes', ekran: 'Ekran',   // H29: „Ekran”, nie kod roli
                              // 15.12.2026: role Panelu SP z huba (lista „hasło startowe” pokazywała kody); „biuro” wyżej to kod z dziennika
                              // programów (Trasy i Flota naraz), więc zostaje „Biuro”.
                              trasy_kierowca: 'Kierowca', trasy_biuro: 'Spedytor', trasy_admin: 'Szef Sprzedaży', trasy_podglad: 'Podgląd',
                              trasy_handlowiec: 'Handlowiec', trasy_przedstawiciel: 'Przedstawiciel', handlowiec: 'Handlowiec', przedstawiciel: 'Przedstawiciel',
                              trasy_podglad_spedytora: 'Podgląd Spedycji', podglad_spedytora: 'Podgląd Spedycji' };
  /* P19 (audyt 10.12): czy w dzienniku jest wpis z danym wynikiem (np. „zly_pin” — opcję filtra pokazujemy tylko wtedy). */
  const maWynikLogowania = (odp, wynik) => !!(odp && Array.isArray(odp.wpisy) && odp.wpisy.some(x => x && x.wynik === wynik));
  function logowania(odp) {
    const o = odp || {};
    if (o.niedostepne) return { niedostepne: true, wiersze: [], pusto: false, podsumowanie: 'Ten ekran jest chwilowo wyłączony — zobacz czerwony alarm u góry Ustawień.', startowe: [], startowePodsumowanie: '', niespojnosci: [] };
    const wiersze = (Array.isArray(o.wpisy) ? o.wpisy : []).map(x => {
      const [nazwa, klasa] = WYNIKI_LOGOWAN[x.wynik] || [x.wynik || '—', 'uwaga'];
      return { id: x.id, kiedy: `${H().dataGodzina(x.czas)}`, kto: x.konto_nazwa || x.konto || '—',
               program: PROGRAMY_LOGOWAN[x.program] || x.program || '—', wynik: nazwa, klasa,
               zrodlo: ZRODLA_LOGOWAN[x.zrodlo] || '', adres: x.adres || '',
               metoda: { haslo: 'hasło', pin: 'PIN', pin_offline: 'PIN bez sieci', startowe: 'hasło startowe', ekran: 'ekran' }[x.metoda] || '',
               uwaga: x.uwaga || '' };
    });
    const d = o.doba || {};
    const udane = Number(d.ok) || 0;
    const nieudane = ['zle_haslo', 'zly_pin', 'nieznany', 'konto_wylaczone', 'pauza', 'limit_adresu'].reduce((n, k) => n + (Number(d[k]) || 0), 0);
    let podsumowanie = `Ostatnia doba — udane: ${udane}, nieudane: ${nieudane}.`;
    if (o.ucieto) podsumowanie += ` Pokazano ${wiersze.length} z ${o.razem} najnowszych.`;
    if (o.audyt === false) podsumowanie = 'Zapis dziennika jest wyłączony na serwerze (GK_LOGOWANIE_AUDYT=0).';
    const startowe = (Array.isArray(o.startowe) ? o.startowe : []).map(x => ({
      id: x.id, nazwa: x.nazwa || x.id, role: (x.role || []).map(r => NAZWY_ROL_LOGOWAN[r] || r).join(', '),
      opis: x.dni === null || x.dni === undefined ? 'od niedawna' : (x.dni === 0 ? 'od dziś' : `od ${x.dni} ${odmiana(x.dni, 'dnia', 'dni', 'dni')}`),
      poTerminie: !!x.po_terminie,
    }));
    const cel = Number(o.startowe_dni_cel) || 7;
    const startowePodsumowanie = startowe.length
      ? `${startowe.length} ${odmiana(startowe.length, 'konto czeka', 'konta czekają', 'kont czeka')} na własne hasło. Dziś hasło startowe działa bez terminu; w przyszłości z internetu będzie ważne ${cel} dni.`
      : 'Wszystkie konta mają już własne hasło.';
    const niespojnosci = (Array.isArray(o.niespojnosci) ? o.niespojnosci : []).map(n => ({ kod: n.kod, opis: n.opis || '' }));
    return { niedostepne: false, wiersze, pusto: !wiersze.length, podsumowanie, startowe, startowePodsumowanie, niespojnosci };
  }

  /* Formularz „Tunel i GitHub” → { bledy, dane } dla POST /api/v1/admin/dostep. Puste pole tokenu = bez zmian
     (token nigdy nie wraca do przeglądarki). Te same reguły sprawdza hub. */
  function dostepZFormularza(f, ustawienia) {
    const bledy = [], u = ustawienia || {};
    const tryb = String(f.tunel_tryb || 'brak');
    if (!['brak', 'szybki', 'staly'].includes(tryb)) bledy.push('Wybierz tryb tunelu.');
    const dane = { tunel_tryb: tryb };
    const adres = String(f.tunel_adres || '').trim().replace(/\/+$/, '').toLowerCase();
    if (adres && !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(:\d{2,5})?$/.test(adres)) bledy.push('Adres tunelu stałego: https://nazwa.domena.pl (bez ścieżki).');
    dane.tunel_adres = adres;
    const tokenCf = String(f.tunel_token || '').trim();
    if (tryb === 'staly' && !adres) bledy.push('Tryb stały: wpisz adres tunelu nadany w panelu Cloudflare.');
    if (tryb === 'staly' && !tokenCf && (!u.tunel_token_ustawiony || f.usun_tunel_token)) bledy.push('Tryb stały: wklej token tunelu z panelu Cloudflare.');
    let repo = String(f.github_repo || '').trim().replace(/^https:\/\/github\.com\//i, '').replace(/^\/+|\/+$/g, '');
    if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/.test(repo)) bledy.push('Repozytorium: właściciel/nazwa, np. milo252-gk/gk-panel-aplikacje.');
    dane.github_repo = repo;
    const tokenGh = String(f.github_token || '').trim();
    if (tokenGh && !/^[\x21-\x7e]{20,4000}$/.test(tokenGh)) bledy.push('Token GitHub wygląda na źle wklejony — skopiuj go jeszcze raz w całości.');
    if (tokenGh) dane.github_token = tokenGh;
    if (tokenCf) dane.tunel_token = tokenCf;
    const wyczysc = [];
    if (f.usun_github_token && !tokenGh) wyczysc.push('github_token');
    if (f.usun_tunel_token && !tokenCf) wyczysc.push('tunel_token');
    if (wyczysc.length) dane.wyczysc = wyczysc;
    return { bledy, dane };
  }

  /* Wydanie 5 — karta „Stały adres (Cloudflare)”: adres i token tunelu nazwanego → { bledy, dane } dla POST /api/v1/admin/dostep.
     Zapis włącza tryb stały (hub sam wraca do adresu losowego, gdy stały nie wstanie). wylacz: z powrotem tunel szybki, adres
     i token usunięte. Puste pole tokenu przy zapisanym tokenie = bez zmian (token nigdy nie wraca do przeglądarki). */
  function stalyAdresZFormularza(f, ustawienia, wylacz) {
    if (wylacz) return { bledy: [], dane: { tunel_tryb: 'szybki', tunel_adres: '', wyczysc: ['tunel_token'] } };
    const bledy = [], u = ustawienia || {};
    const adres = String(f.tunel_adres || '').trim().replace(/\/+$/, '').toLowerCase();
    if (!adres) bledy.push('Wpisz stały adres, np. https://gk.twojadomena.pl.');
    else if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(:\d{2,5})?$/.test(adres)) bledy.push('Stały adres: https://nazwa.domena.pl (bez ścieżki).');
    let token = String(f.tunel_token || '').trim();
    if (/\s/.test(token)) token = token.split(/\s+/).pop();        // wklejone całe polecenie „cloudflared service install eyJ…”
    if (!token && !u.tunel_token_ustawiony) bledy.push('Wklej token tunelu z panelu Cloudflare.');
    else if (token && !/^[\x21-\x7e]{20,4000}$/.test(token)) bledy.push('Token tunelu wygląda na źle wklejony — skopiuj go jeszcze raz w całości.');
    const dane = { tunel_tryb: 'staly', tunel_adres: adres };
    if (token) dane.tunel_token = token;
    return { bledy, dane };
  }

  const RE_KOD = /^[A-Z0-9][A-Z0-9-]{0,19}$/;

  /* 2026-10-12 (właściciel): w Panelu wyznacza się tylko maszyny, nie linie. Lider, UR, awarie i obchody dalej
     liczą na linii, więc maszyny stoją na jednej linii-hali, której w Panelu nie widać. Wybór linii wraca dopiero,
     gdy słownik ma dwie albo więcej (starsze dane, zakład testowy). */
  const LINIA_HALI = { kod: 'HALA', nazwa: 'Hala' };
  const wieleLinii = slowniki => Object.keys((slowniki && slowniki.linie) || {}).length > 1;
  // Linia nowej maszyny bez wybranej linii: pierwsza ze słownika (kolejność), a bez żadnej — hala.
  function liniaDomyslna(slowniki) {
    const l = Object.entries((slowniki && slowniki.linie) || {})
      .sort(([, a], [, b]) => ((a || {}).kolejnosc || 999) - ((b || {}).kolejnosc || 999));
    return l.length ? l[0][0] : LINIA_HALI.kod;
  }

  /* Linia albo maszyna → { klucz, wartosc, nowaLinia? } dla slownik.zapisany. Kod to napis na etykiecie QR —
     przy istniejącej pozycji się go nie zmienia (etykiety już wiszą). nowaLinia — hala do zapisania przed pierwszą
     maszyną (słownik linii pusty). */
  function pozycjaZFormularza(rodzaj, f, slowniki, istniejacyKod) {
    const bledy = [];
    const kod = istniejacyKod || String(f.kod || '').trim().toUpperCase();
    // D51: w Panelu zakłada się tylko maszyny — przykłady kodów linii i stanowisk (L4, L1-S3) tylko myliły.
    if (!RE_KOD.test(kod)) bledy.push(rodzaj === 'maszyny' ? 'Kod: wielkie litery, cyfry i myślnik, np. FH6-1 albo WT-03.'
      : 'Kod: wielkie litery, cyfry i myślnik, np. L4, L1-S3 albo WT-03.');
    const sl = (slowniki && slowniki[rodzaj]) || {};
    const byl = istniejacyKod ? sl[kod] || {} : {};
    if (!istniejacyKod && sl[kod]) bledy.push(`Kod ${kod} już jest.`);
    const nazwa = String(f.nazwa || '').trim();
    if (!nazwa) bledy.push('Podaj nazwę.');
    // Kod QR zostaje, jaki był — mógł przyjść z naklejek zastanych w zakładzie (pole qr słownika, KONTRAKT §10).
    const qr = byl.qr || `HALA:${{ linie: 'L', stanowiska: 'S', maszyny: 'M' }[rodzaj]}:${kod}`;
    let wartosc, nowaLinia = null;
    if (rodzaj === 'linie') {
      const k = parseInt(f.kolejnosc, 10);
      wartosc = { nazwa, kolejnosc: isNaN(k) ? (byl.kolejnosc || Object.keys(sl).length + 1) : k, qr };
    } else {
      const linie = (slowniki && slowniki.linie) || {};
      // Maszyna bez wybranej linii (Panel jej nie pokazuje) zostaje na swojej, a nowa idzie na linię domyślną.
      const linia = f.linia || (rodzaj === 'maszyny' ? (linie[byl.linia] ? byl.linia : liniaDomyslna(slowniki)) : '');
      if (rodzaj === 'maszyny' && !f.linia && !linie[linia])
        nowaLinia = { klucz: linia, wartosc: { nazwa: LINIA_HALI.nazwa, kolejnosc: 1, qr: `HALA:L:${linia}` } };
      if (!linia || (!linie[linia] && !nowaLinia)) bledy.push(rodzaj === 'maszyny' ? 'Wybierz linię maszyny.' : 'Wybierz linię stanowiska.');
      wartosc = { nazwa, linia, qr };
      if (rodzaj === 'maszyny') {
        // Pola słownika, których okno nie pokazuje (np. `dzial`, `kolejnosc` wpisane poza Panelem), zostają przy zapisie.
        for (const [k, v] of Object.entries(byl)) if (!['nazwa', 'linia', 'qr', 'typ', 'stanowisko', 'rodzaj'].includes(k)) wartosc[k] = v;
        const typ = String(f.typ || '').trim().toLowerCase();
        if (typ) wartosc.typ = typ;
        // Wózek / inne urządzenie (2026-12-09); maszyna bez pola — jak każda zapisana przed tą zmianą.
        if (f.rodzaj === 'wozek' || f.rodzaj === 'urzadzenie') wartosc.rodzaj = f.rodzaj;
        const st = ((slowniki && slowniki.stanowiska) || {})[f.stanowisko];
        // stanowiskoZachowane: stanowisko przepisane ze słownika, którego od D51 nie ma w oknie maszyny. Gdy go już nie ma
        // albo maszyna przechodzi na inną linię — odpada po cichu; błąd o polu, którego nie widać, blokował zapis na zawsze.
        if (f.stanowisko && (!st || st.linia !== linia)) { if (!f.stanowiskoZachowane) bledy.push('Stanowisko musi być na tej samej linii co maszyna.'); }
        else if (f.stanowisko) wartosc.stanowisko = f.stanowisko;
      }
    }
    return { bledy, klucz: kod, wartosc, nowaLinia };
  }

  /* Godziny zmian → zapisy słownika zmiany/<nr>. Hub i tak odrzuci zły zapis godziny, ale człowiek ma
     dostać błąd przy polu, a nie „odrzucone” z huba. */
  function zmianyZFormularza(wiersze) {
    const bledy = [], wynik = [], nr = new Set();
    const hhmm = t => /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/.test(String(t || '').trim());
    for (const w of wiersze || []) {
      const k = String(w.nr || '').trim();
      if (!/^[A-Za-z0-9]{1,4}$/.test(k)) { bledy.push(`Numer zmiany „${k}”: 1–4 litery lub cyfry, np. I, II, III.`); continue; }
      if (nr.has(k)) { bledy.push(`Zmiana ${k} jest dwa razy.`); continue; }
      nr.add(k);
      if (!hhmm(w.od) || !hhmm(w.do)) { bledy.push(`Zmiana ${k}: godziny jako HH:MM, np. 06:00 i 14:00.`); continue; }
      wynik.push({ nr: k, wartosc: { nazwa: String(w.nazwa || '').trim() || `Zmiana ${k}`, od: w.od.trim(), do: w.do.trim() } });
    }
    if (!wynik.length && !bledy.length) bledy.push('Zakład musi mieć co najmniej jedną zmianę.');
    if (!bledy.length) bledy.push(...pokrycieDoby(wynik));
    return { bledy, zmiany: wynik };
  }

  /* Zmiany mają razem pokryć dobę bez luk i bez nakładania (etap 3). Luka = zdarzenia bez zmiany (raporty, „ta zmiana”
     w Panelu, zadania zmianowe tracą swoją zmianę); nakładanie = Hala.zmianaDla bierze pierwszą pasującą i druga zmiana
     „znika” na część godzin. Minuty od północy; zmiana przez północ (22:00–06:00) to dwa kawałki. */
  function pokrycieDoby(zmiany) {
    const min = t => { const [g, m] = t.split(':').map(Number); return g * 60 + m; };
    const hhmm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    const kawalki = [], bledy = [];
    for (const z of zmiany) {
      const od = min(z.wartosc.od) % 1440, d = min(z.wartosc.do);
      // „24:00” przy starcie o północy to cała doba; poza tym koniec ≤ początek = przez północ.
      const dlugosc = od === 0 && d === 1440 ? 1440 : ((d - od) % 1440 + 1440) % 1440;
      if (!dlugosc) { bledy.push(`Zmiana ${z.nr}: początek i koniec to ta sama godzina.`); continue; }
      if (od + dlugosc <= 1440) kawalki.push([od, od + dlugosc, z.nr]);
      else { kawalki.push([od, 1440, z.nr]); kawalki.push([0, od + dlugosc - 1440, z.nr]); }
    }
    if (bledy.length) return bledy;
    kawalki.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const luki = [];
    let koniec = 0, ostatnia = null;
    for (const [od, d, nr] of kawalki) {
      if (od > koniec) luki.push([koniec, od]);
      else if (od < koniec && nr !== ostatnia) bledy.push(`Zmiany ${ostatnia} i ${nr} nachodzą na siebie (${hhmm(od)}–${hhmm(Math.min(koniec, d))}). Popraw godziny.`);
      if (d > koniec) { koniec = d; ostatnia = nr; }
    }
    if (koniec < 1440) luki.push([koniec, 1440]);
    // Luka przez północ (22:00–24:00 i 00:00–06:00) to jedna luka 22:00–06:00.
    if (luki.length > 1 && luki[0][0] === 0 && luki[luki.length - 1][1] === 1440) luki[0] = [luki.pop()[0], luki[0][1]];
    for (const [a, b] of luki) bledy.push(`Luka ${hhmm(a)}–${hhmm(b)} — żadna zmiana jej nie obejmuje. Przesuń godziny albo dodaj zmianę.`);
    return bledy;
  }

  /* ---------------------------------------------------------------- plan zmian zakładu (D95, Administracja → Plan zmian)
     Stan formularza: {dni: [7 × {zmiany: [nr], godziny: {nr: {od, do}}}] (poniedziałek = 0), wyjatki: [{data, zmiany, godziny, uwaga}]}.
     Dzień zaznaczony na wszystkie zmiany i bez własnych godzin to „jak dotąd” — nie ma wpisu w planie. Wpisy planu: reguły hubu
     w gk_kalendarz.py (blad_planu_zmian), bliźniak liczenia: Hala.zmianyPlanowe. */
  const DNI_W = ['w poniedziałek', 'we wtorek', 'w środę', 'w czwartek', 'w piątek', 'w sobotę', 'w niedzielę'];
  const DNI_PELNE = ['Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota', 'Niedziela'];
  const kolejnoscZmian = zmiany => Object.keys(zmiany || {});

  function planDoFormularza(plan, zmiany) {
    const wszystkie = kolejnoscZmian(zmiany);
    const z = w => ({ zmiany: w && Array.isArray(w.zmiany) ? wszystkie.filter(nr => w.zmiany.includes(nr)) : wszystkie.slice(),
                      godziny: JSON.parse(JSON.stringify((w && w.godziny) || {})) });
    return { dni: [1, 2, 3, 4, 5, 6, 7].map(dt => z((plan || {})[String(dt)])),
             wyjatki: Object.keys(plan || {}).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort()
               .map(k => Object.assign({ data: k, uwaga: String(plan[k].uwaga || '') }, z(plan[k]))) };
  }

  /* Wpis planu z wiersza formularza; godziny tylko dla zaznaczonych zmian i tylko wypełnione. */
  function wpisPlanu(w, uwaga) {
    const godziny = {};
    for (const nr of w.zmiany) if (w.godziny && w.godziny[nr] && w.godziny[nr].od && w.godziny[nr].do) godziny[nr] = { od: w.godziny[nr].od.trim(), do: w.godziny[nr].do.trim() };
    const wpis = { zmiany: w.zmiany.slice() };
    if (Object.keys(godziny).length) wpis.godziny = godziny;
    if (uwaga) wpis.uwaga = uwaga;
    return wpis;
  }

  /* Formularz → plan (obiekt jak w słowniku `plan_zmian`) i błędy po polsku. */
  function planZeStanu(stan, zmiany) {
    const bledy = [], plan = {};
    const wszystkie = kolejnoscZmian(zmiany);
    const hhmm = t => /^([01]?\d|2[0-3]):[0-5]\d$|^24:00$/.test(String(t || '').trim());
    const sprawdzGodziny = (w, nazwa) => {
      for (const nr of w.zmiany) {
        const g = (w.godziny || {})[nr] || {};
        if (!g.od && !g.do) continue;
        if (!hhmm(g.od) || !hhmm(g.do)) bledy.push(`${nazwa}, zmiana ${nr}: godziny jako GG:MM, np. 07:00 i 15:00 (albo zostaw oba pola puste).`);
      }
    };
    const dni = (stan.dni || []).map((w, i) => {
      sprawdzGodziny(w, DNI_PELNE[i]);
      return { w, jakDotad: w.zmiany.length === wszystkie.length && !Object.keys(wpisPlanu(w).godziny || {}).length };
    });
    // Brak wpisu dla dnia znaczy „wszystkie zmiany” (jak dotąd) — plan z samym pn–pt zostawiłby weekend pracujący. Dlatego plan
    // zawsze dostaje wpis dla WSZYSTKICH siedmiu dni (niedziela bez zaznaczenia = wolna); wszystkie dni „jak dotąd” = brak planu.
    if (dni.some(d => !d.jakDotad)) dni.forEach((d, i) => { plan[String(i + 1)] = wpisPlanu(d.w); });
    const daty = new Set();
    for (const w of stan.wyjatki || []) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(w.data || '') || isNaN(Date.parse(w.data))) { bledy.push('Wyjątek: wybierz datę z kalendarza.'); continue; }
      if (daty.has(w.data)) { bledy.push(`Data ${w.data} jest dwa razy.`); continue; }
      daty.add(w.data);
      if (String(w.uwaga || '').length > 200) { bledy.push(`Wyjątek ${w.data}: uwaga najwyżej 200 znaków.`); continue; }
      sprawdzGodziny(w, w.data);
      plan[w.data] = wpisPlanu(w, String(w.uwaga || '').trim());
    }
    return { bledy, plan };
  }

  /* Co zapisać w hubie, żeby słownik `plan_zmian` zrównał się z formularzem: zapisy zmienionych wpisów i usunięcia wpisów, których
     już nie ma (dzień wrócił do „jak dotąd”, wyjątek usunięty). [[typ, obiekt, dane]]. */
  function planZmianZapisy(plan, obecny) {
    obecny = obecny || {};
    return Object.keys(plan).filter(k => JSON.stringify(plan[k]) !== JSON.stringify(obecny[k]))
      .map(k => ['slownik.zapisany', `plan_zmian/${k}`, { slownik: 'plan_zmian', klucz: k, wartosc: plan[k] }])
      .concat(Object.keys(obecny).filter(k => !(k in plan))
        .map(k => ['slownik.usuniety', `plan_zmian/${k}`, { slownik: 'plan_zmian', klucz: k }]));
  }

  const bezZera = t => String(t || '').replace(/^0/, '');

  /* Jedno zdanie o dniu: „Sobota: Zmiana I 6:00–14:00”, „Niedziela: zakład nie pracuje”, „Piątek: wszystkie zmiany”. */
  function opisDniaPlanu(w, zmiany, nazwa) {
    const wszystkie = kolejnoscZmian(zmiany);
    if (!w.zmiany.length) return `${nazwa}: zakład nie pracuje`;
    const g = nr => ((w.godziny || {})[nr] && w.godziny[nr].od && w.godziny[nr].do) ? w.godziny[nr] : zmiany[nr];
    const godz = nr => `${bezZera(g(nr).od)}–${bezZera(g(nr).do)}`;
    if (w.zmiany.length === wszystkie.length && !w.zmiany.some(nr => (w.godziny || {})[nr] && w.godziny[nr].od)) return `${nazwa}: wszystkie zmiany`;
    return `${nazwa}: ${w.zmiany.map(nr => `${zmiany[nr].nazwa || nr} ${godz(nr)}`).join(', ')}`;
  }

  /* Podgląd „co się zmieni” (liczy to samo co hub: Hala.wystapieniaStale ze starym i nowym planem na najbliższe `dni` dni):
     {opis: [zdania o dniach tygodnia i wyjątkach], ubytki: [„…nie powstaną…”], przybytki: [„…zaczną powstawać…”], swieta: bool,
     bezWpisu: [dni, dla których zapisany plan nie ma wpisu — hub traktuje je jak „wszystkie zmiany”]}.
     Nic nie zmieniło się w zleceniach już utworzonych — tylko przyszłe wystąpienia. */
  function skutkiPlanu(stan, plan, obecny, slowniki, teraz, dni = 14) {
    const zmiany = (slowniki && slowniki.zmiany) || {};
    const opis = (stan.dni || []).map((w, i) => opisDniaPlanu(w, zmiany, DNI_PELNE[i]));
    for (const w of stan.wyjatki || []) if (w.data) opis.push(`${dataKrotka(Date.parse(w.data))}${w.uwaga ? ` (${w.uwaga})` : ''}: ${opisDniaPlanu(w, zmiany, 'wyjątek').replace('wyjątek: ', '')}`);
    const stale = Object.entries((slowniki && slowniki.zlecenia_stale) || {}).filter(([, s]) => s && s.aktywny !== false && s.harmonogram);
    const start = dzienZakladu(typeof teraz === 'number' ? teraz : Date.parse(teraz));
    const [r, m, d] = start.split('-').map(Number);
    const strata = new Map(), zysk = new Map();
    for (let i = 0; i < dni; i++) {
      const dt = new Date(Date.UTC(r, m - 1, d + i));
      const data = dt.toISOString().slice(0, 10), dzienTyg = (dt.getUTCDay() + 6) % 7;
      for (const [kod, s] of stale) {
        let stare, nowe;
        try {
          stare = H().wystapieniaStale(kod, s, data, zmiany, obecny).map(x => x.zmiana.split('/')[1]);
          nowe = H().wystapieniaStale(kod, s, data, zmiany, plan).map(x => x.zmiana.split('/')[1]);
        } catch (e) { continue; }
        for (const [lista, mapa] of [[stare.filter(nr => !nowe.includes(nr)), strata], [nowe.filter(nr => !stare.includes(nr)), zysk]]) {
          if (!lista.length) continue;
          const k = `${dzienTyg}|${kod}`;
          mapa.set(k, { dzien: dzienTyg, tytul: s.tytul || kod, zmiany: new Set([...((mapa.get(k) || {}).zmiany || []), ...lista]) });
        }
      }
    }
    const zdania = (mapa, czasownik) => {
      const w = [...mapa.values()].sort((a, b) => a.dzien - b.dzien || a.tytul.localeCompare(b.tytul, 'pl'))
        .map(x => `„${x.tytul}” ${DNI_W[x.dzien]}: ${czasownik} na zmianę ${[...x.zmiany].join(', ')}`);
      return w.length > 6 ? w.slice(0, 6).concat(`…i ${w.length - 6} innych`) : w;
    };
    const maDni = Object.keys(obecny || {}).some(k => /^[1-7]$/.test(k));
    const bezWpisu = maDni ? DNI_PELNE.filter((n, i) => !(String(i + 1) in obecny)) : [];
    return { opis, ubytki: zdania(strata, 'nie powstanie'), przybytki: zdania(zysk, 'zacznie powstawać'), swieta: Object.keys(plan).some(k => /^[1-7]$/.test(k)), bezWpisu };
  }

  /* Numer zmiany, który znika ze słownika (zmiana nazwy „III” na „N”, usunięcie), a jest w zapisanych checklistach albo
     w zleceniach stałych — tam przestanie pasować (checklista i zlecenia tej zmiany po cichu przestaną działać). */
  function uzyciaZmian(slowniki, noweNumery) {
    const obecne = Object.keys((slowniki && slowniki.zmiany) || {});
    const znikaja = obecne.filter(nr => !(noweNumery || []).includes(nr));
    const wynik = [];
    for (const nr of znikaja) {
      const szablony = Object.entries((slowniki && slowniki.szablony_checklist) || {})
        .filter(([, s]) => ((s && s.zmiany) || []).includes(nr)).map(([k, s]) => s.nazwa || k);
      const stale = Object.entries((slowniki && slowniki.zlecenia_stale) || {})
        .filter(([, s]) => (((s && s.harmonogram) || {}).zmiany || []).includes(nr)).map(([k, s]) => s.tytul || k);
      if (szablony.length || stale.length)
        wynik.push(`Zmiana ${nr} znika, a używają jej: ${[...szablony.map(n => `zadanie cykliczne „${n}”`), ...stale.map(n => `zapisane zadanie „${n}”`)].join(', ')}.`);
    }
    return wynik;
  }

  /* Ustawienia — te same zakresy co ZAKRESY_USTAWIEN w hubie (hala.py; panel/testy/testuj.py pilnuje, że są równe).
     Puste pole albo liczba spoza zakresu = błąd przy polu, a nie „odrzucone” z huba po fakcie (etap 3). */
  const ZAKRESY_USTAWIEN = { prog_zolty_min: [0, 480], prog_brakow_proc: [0, 100], alarm_potwierdzenia_min: [1, 1440],
                             sesja_godz: [1, 72], sesja_ekran_dni: [1, 365] };
  function ustawieniaZFormularza(f, obecne) {
    const bledy = {}, zmiany = [];
    for (const [k, v] of Object.entries(f || {})) {
      let wartosc = String(v === undefined || v === null ? '' : v).trim();
      if (ZAKRESY_USTAWIEN[k]) {
        const [lo, hi] = ZAKRESY_USTAWIEN[k];
        const n = Number(wartosc.replace(',', '.'));
        if (wartosc === '') { bledy[k] = `Wpisz liczbę od ${lo} do ${hi}.`; continue; }
        if (!isFinite(n) || n < lo || n > hi) { bledy[k] = `Liczba od ${lo} do ${hi}.`; continue; }
        wartosc = n;
      }
      if ((((obecne || {})[k]) || {}).wartosc !== wartosc) zmiany.push([k, wartosc]);
    }
    return { bledy, zmiany };
  }

  /* Wynik zapisu, na który czekamy na przyjęcie przez hub (Panel.zapiszWHubie): „Zapisane.” dopiero, gdy hub przyjął. */
  function wynikZapisu(w) {
    if (!w || w.zmian === 0) return { klasa: 'ok', tekst: 'Nic się nie zmieniło.' };
    // 14.12 (właściciel): odrzucony zapis — jeden krótki komunikat autora, bez powodu z serwera (powód jest w cichej karcie „Odrzucone zapisy”).
    if ((w.odrzucone || []).length) return { klasa: 'blad', tekst: H().ZAPIS_NIE_WSZEDL + '.' };
    if (w.czeka) return { klasa: 'uwaga', tekst: 'Czeka na wysłanie — zapisze się, gdy serwer odpowie (pasek u góry pokazuje kolejkę).' };
    return { klasa: 'ok', tekst: 'Zapisane.' };
  }

  // ------------------------------------------------------------ godziny pozycji checklisty (od 2026-09-28; D67 — okno „Checklista”)

  /* „0:30” / „7:45” / „90” → minuty od startu zmiany (null = zły zapis). */
  function minutyZTekstu(t) {
    const s = String(t === undefined || t === null ? '' : t).trim();
    let m = /^(\d{1,2}):(\d{2})$/.exec(s);
    if (m && +m[2] < 60) return +m[1] * 60 + +m[2];
    m = /^\d{1,4}$/.exec(s);
    return m ? +s : null;
  }
  const tekstZMinut =min => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

  /* Godzina pozycji dla zmiany „HH:MM” (podgląd w edytorze): start zmiany + minuty. */
  function godzinaPozycji(odZmiany, min) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(odZmiany || '');
    if (!m || min === null) return '—';
    const t = (+m[1] * 60 + +m[2] + min) % 1440;
    return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  }

  const kodZNazwy = (n, zajete) => {
    let k = loginZNazwy(n).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'pozycja';
    const baza = k; let i = 2;
    while (zajete.includes(k)) k = `${baza}-${i++}`;
    return k;
  };

  // ------------------------------------------------------------ wskaźniki (2026-09-28, decyzja właściciela)

  /* Okres wskaźników: bieżąca zmiana, dziś albo wczoraj (doba ZAKŁADU, nie strefa monitora). */
  function oknoWskaznikow(rodzaj, teraz, zmiana) {
    if (rodzaj === 'zmiana') return zmiana ? { od: Date.parse(zmiana.od), do: Date.parse(zmiana.do), nazwa: zmiana.nazwa } : null;
    const l = H().lokalny(teraz);
    const polnoc = H().zLokalnego(l.rok, l.miesiac, l.dzien, 0, 0);
    const doba = 24 * 3600000;
    // Dodajemy 25 h i bierzemy północ tamtego dnia — przejście na czas letni/zimowy ma dobę 23 albo 25 h.
    const nastepna = (ms) => { const n = H().lokalny(ms + doba + 3600000); return H().zLokalnego(n.rok, n.miesiac, n.dzien, 0, 0); };
    if (rodzaj === 'wczoraj') {
      const w = H().lokalny(polnoc - 3600000);
      return { od: H().zLokalnego(w.rok, w.miesiac, w.dzien, 0, 0), do: polnoc, nazwa: 'Wczoraj' };
    }
    return { od: polnoc, do: nastepna(polnoc), nazwa: 'Dziś' };
  }

  /* Liczby dla kierownika — JEDNA funkcja liczenia: Hala.wskaznikiOkresu (awarie przez Hala.kpiAwarii, próby, zlecenia;
     bliźniak wskazniki_okresu w hubie — D37, D47: jedne liczby). Krótkie okresy liczy Panel z pamięci (2 doby), a „Zakres”
     — hub (GET /api/v1/panel/wskazniki) i podaje gotowe podsumowanie (`gotowe`) tej samej postaci. Tu tylko nazwy,
     procenty i kolejność do ekranu — tak samo dla obu źródeł. Definicje: wspolne/klient/miary.js (podpowiedzi „i”). */
  function wskazniki({ awarie: la, proby: lp, zlecenia: lz, slowniki, pracownicy, stale, teraz, okno, gotowe }) {
    const s = gotowe || H().wskaznikiOkresu({ awarie: la, proby: lp, zlecenia: lz },
                                           { od: okno.od, do: okno.do, teraz, zatrzymujace: [...kodyZatrzymujace(stale)] });
    const k = s.awarie;
    const zKpi = new Map(k.linie.map(l => [l.kod, l]));
    // Wszystkie linie ze słownika (także bez awarii — pusty pasek to też informacja), potem spoza słownika.
    const linie = liniePosortowane(slowniki).map(l => l.kod).concat(k.linie.map(l => l.kod).filter(kod => !((slowniki && slowniki.linie) || {})[kod]))
      .map(kod => { const x = zKpi.get(kod) || {};
        return { kod, nazwa: nazwaLinii(slowniki, kod), awarie: x.liczba || 0, zatrzymania: x.zatrzymania || 0,
                 przestojMs: x.przestojMs || 0, mttrMs: x.mttrMs === undefined ? null : x.mttrMs }; });
    // D51: przy jednej linii „Przestój na linię” to jeden pasek zawsze na 100 % — zamiast niego przestój na maszynę
    // (te same liczby z kpiAwarii → maszyny; tylko maszyny z awarią albo przestojem w okresie, najdłuższy przestój wyżej).
    const naMaszyne = !wieleLinii(slowniki);
    const slMaszyn = (slowniki && slowniki.maszyny) || {};
    const maszyny = (k.maszyny || []).map(x => ({ kod: x.kod, nazwa: (slMaszyn[x.kod] || {}).nazwa || x.kod, awarie: x.liczba || 0,
      zatrzymania: x.zatrzymania || 0, przestojMs: x.przestojMs || 0, mttrMs: x.mttrMs === undefined ? null : x.mttrMs }));
    // Pasek liczony z tego, co widać: „0 min” (20 s przestoju) to pusty pasek, a nie pełny obok samych zer.
    const minuty = ms => Math.max(0, Math.floor((ms || 0) / 60000));
    const zPaskiem = lista => { const maks = Math.max(0, ...lista.map(x => minuty(x.przestojMs)));
      return lista.map(x => Object.assign(x, { proc: maks ? Math.round(minuty(x.przestojMs) * 100 / maks) : 0 })); };
    zPaskiem(linie); zPaskiem(maszyny);

    const { liczba: proby, sprawdzone, braki } = s.proby;
    const katalog = Object.assign({ inne: { nazwa: 'Brak / inna wada' } }, (slowniki && slowniki.katalog_wad) || {});   // D56
    const sumaWad = s.proby.wady.reduce((suma, x) => suma + x.ile, 0);
    // P02 (audyt 10.12): pełna lista wad (koło w Wynikach: 4 największe + „Inne” = naprawdę reszta, środek = sumaWad); pareto = jej pierwsza piątka.
    const wady = s.proby.wady
      .map(({ kod, ile }) => ({ kod, nazwa: (katalog[kod] || {}).nazwa || kod, ile, proc: sumaWad ? Math.round(ile * 100 / sumaWad) : 0 }));
    const pareto = wady.slice(0, 5);

    // Terminowość zleceń (D31) — reguły w Hala.wskaznikiOkresu; tu procent i kolejność (najgorsze najpierw).
    const dzialy = new Map(((stale && stale.dzialy) || []).map(d => [d.kod, d.nazwa]));
    const t = s.zlecenia.terminowosc;
    const zProcentem = (lista, nazwa) => lista.map(g => ({ kod: g.kod, nazwa: nazwa(g.kod), wTerminie: g.wTerminie, poTerminie: g.poTerminie,
                                                         proc: Math.round(g.wTerminie * 100 / (g.wTerminie + g.poTerminie)) }))
      .sort((a, b) => a.proc - b.proc || a.nazwa.localeCompare(b.nazwa, 'pl'));
    const razem = t.wTerminie + t.poTerminie;
    return {
      awarie: k.liczba, zatrzymania: k.zatrzymania, przestojMs: k.przestojMs, mttrMs: k.mttrMs, reakcjaMs: k.reakcjaMs, mtbfMs: k.mtbfMs,
      linie, maksPrzestojMs: Math.max(0, ...linie.map(x => x.przestojMs)), naMaszyne, maszyny,
      proby, sprawdzone, braki, brakiProc: sprawdzone ? Math.round(braki * 1000 / sprawdzone) / 10 : null, pareto, wady, sumaWad,
      zlecenia: s.zlecenia.liczba, zleceniaWykonane: s.zlecenia.wykonane,
      terminowosc: { wTerminie: t.wTerminie, poTerminie: t.poTerminie, proc: razem ? Math.round(t.wTerminie * 100 / razem) : null,
                     dzialy: zProcentem(t.dzialy, kod => dzialy.get(kod) || kod),
                     osoby: zProcentem(t.osoby, kod => nazwaPracownika(pracownicy, kod)) },
    };
  }

  /* Okno „Zakres” (D47) — skąd liczby: z pamięci Panelu, gdy zakres zaczyna się najwcześniej wczoraj (tyle Panel trzyma:
     dni 2), inaczej z huba. Ten sam wynik, bo obie strony liczą tą samą regułą (Hala.wskaznikiOkresu ↔ wskazniki_okresu). */
  function zakresZPamieci(okno, teraz) {
    const wczoraj = oknoWskaznikow('wczoraj', teraz, null);
    return !!okno && okno.od >= wczoraj.od;
  }

  // ------------------------------------------------------------ licznik i alarm na monitorze

  /* Licznik przestoju „na żywo”: do godziny z sekundami (4:07), bo „0 min” przez pierwszą minutę
     wygląda na monitorze jak zawieszony. Od godziny — jak wszędzie w systemie (Hala.formatCzasu). */
  const licznik = ms => H().formatLicznika(ms);

  /* Co jest NOWE od poprzedniego rysowania: zatrzymanie (linii albo maszyny) albo alert jakości. Przy pierwszym
     rysowaniu (znane === null) niczego nie ogłaszamy — to, co już było, kierownik zobaczy na ekranie,
     a sygnał po każdym odświeżeniu strony przestałby cokolwiek znaczyć. */
  function noweAlarmy(znane, wierszeAwarii, incydentyLista, pilneZgloszenia) {
    const teraz = new Map();
    // Właściciel 2026-11-26: pilne zgłoszenie do decyzji tej osoby = dźwięk „pilne” (jak alert jakości), nie przy pierwszym rysowaniu.
    for (const z of pilneZgloszenia || []) teraz.set('zgloszenie|' + z.id, { rodzaj: 'zgloszenie', id: z.id, opis: z.tytul || '' });
    for (const w of wierszeAwarii || []) if (w.zatrzymuje) teraz.set('awaria|' + w.id, { rodzaj: 'zatrzymanie', id: w.id, opis: [w.maszynaNazwa, w.liniaNazwa].filter(Boolean).join(' · ') });
    for (const i of incydentyLista || []) if (i.rodzaj === 'alert') teraz.set('alert|' + i.id, { rodzaj: 'alert', id: i.id, opis: i.tytul });
    const nowe = znane ? Array.from(teraz).filter(([k]) => !znane.has(k)).map(([, v]) => v) : [];
    return { nowe, znane: new Set(teraz.keys()) };
  }

  // ------------------------------------------------------------ pasek połączenia (KONTRAKT §9)

  /* Treść paska: nic przy działającym strumieniu i nic, gdy sieć zatrzymuje strumień, a zmiany przychodzą odpytywaniem co kilka sekund
     (R-5, decyzja właściciela 2026-12-07: dawny pasek „Odświeżanie co kilka sekund — sieć nie przepuszcza zmian na żywo” zniknął;
     odpytywanie działa dalej po cichu);
     przy braku połączenia od kiedy i — etap 3 — „N czeka na wysłanie” (zapisy kierownika w kolejce, KONTRAKT §9);
     „Nie wysłane: N — dotknij” zawsze (D64). ostatnio = ms ostatniego połączenia, laska = zaraz po starcie (łączy się). */
  /* D4 (decyzja właściciela 8.12): komputer === false (telefon) — krótko jak w Liderze, UR i KJ (Hala.pasekPolaczenia):
     „Bez sieci · 1 zapis czeka”, „Brak serwera od 9:12 · 2 zapisy czekają”; pełne zdania na komputerze i monitorze. */
  function pasekPolaczenia({ zalogowany, polaczenie, kolejka, laska, ostatnio, teraz, komputer, bezKolejki }) {
    // bezKolejki (test nocny 20.12): liczbę zapisów mówi żółty pasek „Czeka na wysłanie” — jak Hala.pasekPolaczenia.
    const p = polaczenie || {}, k = bezKolejki ? Object.assign({}, kolejka, { moje: 0 }) : (kolejka || {});
    const krotko = komputer === false;
    const czeka = n => krotko ? H().czekaNaWyslanie(n).replace(/ na wysłanie$/, '') : H().czekaNaWyslanie(n);
    let klasa = 'ok', tekst = '';
    if (zalogowany && p.trybOffline) {
      // D78: kierownik zalogowany bez sieci (hasłem) — nic nie idzie do serwera, zlecenia czekają w urządzeniu.
      klasa = 'offline';
      tekst = krotko ? 'Bez sieci' + (k.moje ? ` · ${czeka(k.moje)}` : '')
        : 'Tryb bez połączenia — dane mogą być nieaktualne' + (k.moje ? ` · ${H().czekaNaWyslanie(k.moje)}` : '') + ' · wyślą się po powrocie sieci';
    } else if (zalogowany && !p.strumien) {
      if (p.dociaganie && !p.blad) { /* R-5: dociąganie co kilka sekund to nie brak połączenia — bez paska */ }
      else {
        klasa = p.online ? 'brak-huba' : 'offline';
        const od = ostatnio ? H().dataGodzina(ostatnio, teraz) : '';   // §1d pkt 6: „od 16.12.2026 11:41”
        tekst = laska || !ostatnio ? 'Łączenie z serwerem…'
          : krotko ? `${p.online ? 'Brak serwera' : 'Bez sieci'} od ${od}` : `Brak połączenia od ${od} — dane mogą być nieaktualne`;
        if (k.moje) tekst += ` · ${czeka(k.moje)}`;
      }
    }
    // Etap 3: zdjęcia w kolejce widoczne także na pasku Panelu („2 zdjęcia czekają”, „Zdjęcia nie wysłane: N — dotknij”).
    if (zalogowany && k.pliki) { tekst = (tekst ? tekst + ' · ' : '') + H().zdjeciaCzekaja(k.pliki); if (klasa === 'ok') klasa = 'kolejka'; }
    // Właściciel 2026-12-14: odrzuconych zapisów i zdjęć pasek nie pokazuje (bez „Nie wysłane: N — dotknij”) — autor dostaje jednorazowy
    // dymek w chwili odrzucenia, do sprawdzenia jest cicha karta Ustawienia → Odrzucone zapisy (Prezes, Menedżer, Kierownik zakładu).
    return { klasa, tekst };
  }

  // ------------------------------------------------------------ Administracja: ponowne wczytanie po błędzie

  /* Czy część Administracji (pracownicy, Połączenia GK, dostęp z telefonów) wczytać teraz: nic jeszcze nie przyszło
     i nie było błędu — tak; był błąd (hub chwilowo nie odpowiadał) — ponów co PONOW_PO_BLEDZIE_MS. Wcześniej błąd
     wstrzymywał wczytywanie na zawsze: „Brak połączenia z hubem” wisiało do przeładowania strony, choć hub już
     dawno działał, a przycisku „Odśwież” nie było (rysuje się dopiero po udanym wczytaniu; przegląd 2026-10-06). */
  const PONOW_PO_BLEDZIE_MS = 15000;
  function wczytacPonownie(blad, czasBledu, teraz) {
    return !blad || teraz - (czasBledu || 0) >= PONOW_PO_BLEDZIE_MS;
  }

  // ------------------------------------------------------------ jedno wysłanie naraz

  /* Formularz wysyłany raz (przegląd 2026-10-06): drugie dotknięcie „Wyślij”, zanim pierwszy zapis skończy się w telefonie
     (zdjęcie się zmniejsza, IndexedDB zapisuje), dawało DRUGIE zdarzenie — dwie awarie tej samej maszyny (dwa liczniki
     przestoju, mechanik jedzie dwa razy), dwie próby, dwa zlecenia. UR i KJ mają to od dawna (W.raz). preventDefault
     zawsze od razu — także dla dotknięcia, które zignorujemy (inaczej przeglądarka wysłałaby formularz sama). */
  function raz(fn) {
    let trwa = false;
    return async function (...argumenty) {
      if (trwa) return undefined;
      trwa = true;
      try { return await fn.apply(this, argumenty); } finally { trwa = false; }
    };
  }
  function przyWysylce(fn) {
    const r = raz(fn);
    return function (ev) {
      if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      return r.call(this, ev);
    };
  }

  // ------------------------------------------------------------ puste ekrany i błędy (przegląd 2026-10-12)

  /* Bez maszyn nie da się zgłosić awarii (okno „Zgłoś awarię” nie ma czego wybrać) — mówimy, gdzie je dodać. null = są.
     Od D51 w Panelu zakłada się tylko maszyny; pierwsza zakłada też linię „Hala”. */
  function brakMaszyn(slowniki) {
    return Object.keys((slowniki && slowniki.maszyny) || {}).length ? null : 'Brak maszyn — dodaj je: Ustawienia → Maszyny i urządzenia.';
  }

  /* Napis zamiast kafelków obchodów. Obchody są puste także poza godzinami zmian (zmiana = null) — wtedy „brak linii”
     wprowadzał w błąd, a „Dodaj je w administracji” od D51 nie ma gdzie zrobić (linii w Panelu się nie zakłada). */
  function pustyObchod(slowniki, zmiana) {
    if (!zmiana) return 'Teraz nie trwa żadna zmiana.';
    // Przegląd UI 2026-11-27: linie są, ale kart nie ma (np. lider UR z filtrem „mój dział i moje”, dział bez checklisty) — „Brak linii
    // w słowniku” było nieprawdą i żargonem.
    return brakMaszyn(slowniki) || (Object.keys((slowniki && slowniki.linie) || {}).length ? 'Brak zadań cyklicznych na tej zmianie.' : 'Brak linii — Menedżer zakłada je w Ustawieniach (Maszyny i urządzenia).');
  }

  /* Błąd → zdanie dla kierownika. fetch bez sieci rzuca TypeError (angielski tekst przeglądarki), przerwane zapytanie
     AbortError — to brak połączenia. Zwykły Error bez kodu HTTP to błąd z telefonu z polskim tekstem (np. hala.zapisz:
     brak wymaganego zdjęcia) — wcześniej też wychodził jako „Brak połączenia z hubem”, choć sieć była w porządku. */
  function tekstBledu(e) {
    const polaczenie = 'Brak połączenia z serwerem. Sprawdź sieć i spróbuj jeszcze raz.';
    if (!e || e instanceof TypeError) return polaczenie;
    if (!e.kod) return e.name === 'Error' && e.message ? e.message : polaczenie;
    if (e.ustawione) return e.message;               // D43: hasło ustawione, ale rola nie otwiera Panelu
    if (e.kod === 403 && e.powod) return e.message;  // np. stara_wersja — tekst huba mówi, co zrobić
    if (e.kod === 403) return 'To konto nie ma dostępu do modułu Zakład (GK Produkcja). Zaloguj się kontem kierownika albo ekranu.';
    if (e.kod === 429) return e.message || 'Za dużo prób. Odczekaj 5 minut i spróbuj ponownie.';
    return e.message;
  }

  // ------------------------------------------------------------ pasek zmiany

  function opisBiezacejZmiany(zmiana, teraz) {
    if (!zmiana) return null;
    // D95: `planowana: false` = plan zmian zakładu nie przewiduje tej zmiany tego dnia (praca dodatkowa) — tylko oznaczenie, zapisy działają.
    return { id: zmiana.id, nazwa: zmiana.nazwa, od: godzina(zmiana.od), do: godzina(zmiana.do),
             zostaloMs: Math.max(0, Date.parse(zmiana.do) - teraz), pozaPlanem: zmiana.planowana === false };
  }

  // ------------------------------------------------------------ UI etap 3 (2026-10-12, ocena właściciela)

  /* Liczba z ułamkiem po polsku: 3.6 → „3,6” (Wskaźniki, raporty zmian). Kropka w „3.6 %” to zapis angielski. */
  const procent = n => (n === null || n === undefined ? '—' : String(n).replace('.', ','));

  /* Części Ustawień (dawnej Administracji, właściciel 2026-12-10) dla tej osoby, w kolejności chipów i grup: Moje konto · Ludzie (Pracownicy,
     Urlopy, Role i uprawnienia, Logowania) · Zakład (Maszyny i urządzenia, Kody QR, Plan zmian, Progi alarmów) · Serwer (kod 'serwis').
     Uprawnienia bez zmian (zmieniły się tylko nazwy i miejsca): konto — każdy oprócz konta ekranu; admin — wszystko; zespol (D49: kierownik
     zakładu) — Pracownicy; urlopy (kontrakt: zapis słownika urlopy — także lider UR i kierownik KJ dla swoich ludzi); maszyny (R10: zapis
     słownika maszyn — kierownik zakładu); kody (kierownik zakładu); analityka (kierownik zakładu) — Role i uprawnienia; plan (D95: Menedżer
     i Kierownik zakładu). Statystyki i RCP nie są już częściami (do 10.12 chipy na telefonie) — są w menu i w „Więcej”. Szablony checklist
     są w Zadania → Zapisane (D60). Prezes i kierownik działu bez innych praw: tylko Moje konto
     (+ Urlopy, jeśli kontrakt pozwala mu je zapisywać). */
  function czesciAdministracji({ konto, admin, zespol, urlopy, maszyny, kody, analityka, plan, odrzucone, rcp, tabelaRol } = {}) {
    const c = [];
    if (konto || admin) c.push('konto');
    // Wydanie 5 (właściciel 17.12): „Serwer GK” (wersja serwera, „Zaktualizuj teraz”) — tylko Menedżer. Na ekranie pierwsza pozycja
    // (kolejność rysują chipy w index.html); w tej liście za „Moje konto”, bo pierwsza z listy to część, w którą wchodzi się domyślnie.
    if (admin) c.push('serwer_gk');
    if (admin || zespol) c.push('pracownicy');
    if (admin || urlopy) c.push('urlopy');
    if (admin || analityka || tabelaRol) c.push('role');   // tabelaRol: także Prezes (wydanie 6, 18.12)
    if (admin) c.push('logowania');
    // Właściciel 2026-12-14: cicha karta „Odrzucone zapisy” — Prezes, Menedżer, Kierownik zakładu (bez liczników i powiadomień).
    if (admin || odrzucone) c.push('odrzucone');
    if (admin || maszyny) c.push('maszyny');
    if (admin || kody) c.push('kody');
    if (admin || plan) c.push('plan');
    // 14.12 (właściciel, jak iMAG): słownik zmian RCP, spółki, numer WAPRO osób, dni wolne firmy — Kierownik zakładu i Menedżer.
    if (admin || rcp) c.push('rcp_slowniki');
    if (admin) c.push('ustawienia', 'serwis');
    return c;
  }
  /* Porządek Ustawień (właściciel 2026-12-17: „oczekuję posprzątania w samych zakładkach”): każda część zaczyna się tym samym nagłówkiem —
     tytuł (nazwa z menu po lewej) i jedno zdanie, co tu jest. Zdanie z tej tablicy (kod części → zdanie); kodów części nie zmieniamy.
     Urlopy: kierownik działu dostaje dopisek, że wpisuje tylko swoich (dawniej zdanie wspólnego ekranu urlopów). */
  const OPISY_CZESCI_USTAWIEN = {
    serwer_gk: 'Wersja serwera w biurze i aktualizacja od razu, bez czekania do nocy.',
    konto: 'Twoje dane, wygląd aplikacji i hasło.',
    pracownicy: 'Konta osób we wszystkich aplikacjach GK: funkcje, hasła startowe i identyfikatory.',
    urlopy: 'W czasie urlopu serwer nie zleca osobie zapisanych zadań, a jej KPI pomija te dni.',
    role: 'Co wolno każdej funkcji — to samo sprawdza serwer.',
    logowania: 'Kto, kiedy i skąd się logował, bez haseł. Tylko do odczytu.',
    odrzucone: 'Zapisy z telefonów, których serwer nie przyjął. Tylko do sprawdzenia.',
    maszyny: 'Maszyny i urządzenia z kodami QR do obchodów, awarii i przeglądów.',
    kody: 'Kody QR aplikacji, maszyn, punktów skanu i identyfikatorów do druku.',
    plan: 'Które zmiany pracują w które dni i w jakich godzinach.',
    rcp_slowniki: 'Słowniki RCP: własne zmiany, spółki, numery w WAPRO i dni wolne firmy.',
    ustawienia: 'Kiedy kafelki żółkną, kiedy włącza się alarm i która sieć jest siecią zakładu.',
    serwis: 'Stan serwera w biurze — każda karta mówi, czy wszystko działa; szczegóły po rozwinięciu.',
  };
  function opisCzesciUstawien(kod, { kierownikDzialu } = {}) {
    const o = OPISY_CZESCI_USTAWIEN[kod] || '';
    return kod === 'urlopy' && kierownikDzialu ? `${o} Wpisujesz urlopy osób ze swojego działu.` : o;
  }
  /* Cicha karta „Odrzucone zapisy” (właściciel 2026-12-14: „Nie chcę widzieć odrzuconych zapisów z telefonów nigdzie i nie informować o tym.
     Do sprawdzenia niech zostanie”). Odpowiedź GET /api/v1/panel/zapisy-odrzucone → wiersze: kiedy, osoba, aplikacja (nazwa programu),
     rodzaj zapisu (nazwaTypu z Panelu), powód. Bez liczby w nagłówku i bez plakietek — tylko lista, najnowsze na górze (kolejność huba). */
  const NAZWY_APLIKACJI_ZAPISOW = { panel: 'GK Produkcja (Zakład)', lider: 'GK Produkcja', ur: 'GK Produkcja (Utrzymanie Ruchu)', kj: 'GK Produkcja (Kontrola Jakości)',
                                    trasy: 'GK Strefa Płyt', flota: 'GK Flota' };
  function odrzuconeZapisy(odp, nazwaTypu) {
    const o = odp || {};
    const nazwa = typeof nazwaTypu === 'function' ? nazwaTypu : (t => t);
    const wiersze = (o.zapisy || []).map(z => ({
      kiedy: z.czas ? `${H().dataGodzina(z.czas)}` : '',
      osoba: z.osoba || '—',
      aplikacja: NAZWY_APLIKACJI_ZAPISOW[z.aplikacja] || z.aplikacja || '—',
      rodzaj: z.typ ? nazwa(z.typ) : '—',
      // Hub kończy powód radą dla autora („Usuń ten zapis z listy.”) — w cichej karcie nie ma czego usuwać, więc bez tej rady.
      powod: String(z.powod || '').replace(/\s*Usuń ten zapis z listy\.?\s*$/, ''),
    }));
    return { wiersze, niedostepne: !!o.niedostepne, pusto: !o.niedostepne && !wiersze.length,
             opis: `Zapisy z telefonów i komputerów, których serwer nie przyjął (ostatnie ${Number(o.dni) || 90} dni). Nikt nie dostaje o nich powiadomień — autor widział tylko krótki komunikat, żeby zrobić zapis jeszcze raz.` };
  }

  /* Część do pokazania: wybrana, jeśli wolno, inaczej pierwsza dostępna (Moje konto). */
  const czescAdministracji = (chciana, dostepne) => ((dostepne || []).includes(chciana) ? chciana : ((dostepne || [])[0] || 'konto'));

  /* H1 (przegląd 2026-12-05): „Różnice zegarów” w Administracji → Ustawienia — odczyt trybu próbnego huba (GET /api/v1/admin/cienie,
     tylko Menedżer). Przy odbiorze i zwrocie zlecenia ZMIANOWEGO (okno D88) hub porównuje godzinę telefonu z godziną serwera i przy
     zegarze cofniętym o ponad 3 h zostawia wpis „CZAS” — niczego nie blokuje. Zestawienie było tylko pod adresem API, więc nikt go
     nie czytał. Ta funkcja mówi po ludzku, czy liczenie godziną serwera zmieniłoby komuś wynik i komu.
     Zapisy z kolejki telefonu po przerwie łączności hub i tak liczy godziną telefonu — liczymy je osobno.
     D108 (właściciel 2026-12-09): hub liczy godziną serwera DOMYŚLNIE (przelaczniki.HALA_CZAS_SERWERA = true; false tylko przy awaryjnym
     HALA_BEZ_CZASU_SERWERA=1) — wstęp i stopka karty mówią stan faktyczny (wstep, stopka). */
  function roznicaZegarow(z, pracownicy) {
    z = z || {};
    const nazwy = {};
    for (const p of pracownicy || []) if (p && p.id) nazwy[p.id] = p.nazwa;
    const kto = id => nazwy[id] || id || '—';
    const dni = Number(z.dni) || 7;
    const wlaczone = !!(z.przelaczniki || {}).HALA_CZAS_SERWERA;
    const razem = Number((z.wg_rodzaju || {}).CZAS) || 0;
    const zKolejki = Math.min(razem, Number(((z.offline || {}).CZAS || {}).offline) || 0);
    const zSieci = razem - zKolejki;
    const osoby = Object.entries(z.wg_osoby || {})
      .map(([id, r]) => ({ id, nazwa: kto(id), ile: Number((r || {}).CZAS) || 0 }))
      .filter(o => o.ile > 0)
      .sort((a, b) => b.ile - a.ile || String(a.nazwa).localeCompare(String(b.nazwa), 'pl'));
    const godziny = h => `${String(Math.round(Number(h) * 10) / 10).replace('.', ',')} h`;
    const ostatnie = (z.ostatnie || []).filter(w => w && w.rodzaj === 'CZAS').slice(0, 10).map(w => {
      const s = w.szczegoly || {};
      return { kiedy: `${H().dataGodzina(w.czas)}`, osoba: kto(w.osoba),
        roznica: Number.isFinite(Number(s.roznica_h)) && s.roznica_h !== null ? godziny(s.roznica_h) : '—', zKolejki: !!s.offline };
    });
    let stan, kolor, opis;
    if (wlaczone) {
      stan = 'Godzina serwera'; kolor = 'ok';
      opis = 'Odbiór i zwrot zadań zmianowych liczą się godziną serwera. Wyjątek: zapis z telefonu, który był bez sieci — liczy się jego godzina.'
        + (zSieci ? ` W ostatnich ${dni} dniach ${zSieci} ${odmiana(zSieci, 'raz', 'razy', 'razy')} telefon z siecią miał zegar cofnięty o ponad 3 godziny — liczyła się godzina serwera.` : '');
    } else if (!razem) {
      stan = 'Bez różnic'; kolor = 'ok';
      opis = `Przez ostatnie ${dni} dni żaden telefon nie miał przy odbiorze zadań zmianowych zegara cofniętego o ponad 3 godziny. `
        + 'Liczenie godziną serwera nikomu nie zmieniłoby wyniku.';
    } else if (!zSieci) {
      stan = `${razem} ${odmiana(razem, 'wpis', 'wpisy', 'wpisów')} z kolejki`; kolor = 'ok';
      opis = 'Wszystkie różnice to zapisy z telefonów, które były bez sieci. Po włączeniu godziny serwera liczyłyby się tak jak dziś.';
    } else {
      stan = `${razem} ${odmiana(razem, 'różnica', 'różnice', 'różnic')}`; kolor = 'uwaga';
      opis = `${zSieci} ${odmiana(zSieci, 'raz', 'razy', 'razy')} telefon z siecią miał zegar cofnięty o ponad 3 godziny. Po włączeniu godziny serwera `
        + 'te odbiory liczyłyby się godziną serwera, więc mogłyby wypaść po terminie.'
        + (zKolejki ? ` Zapisy z telefonów bez sieci (${zKolejki}) liczyłyby się jak dziś.` : '');
    }
    const wstep = wlaczone
      ? `Przy odbiorze i zwrocie zadań zmianowych liczy się godzina serwera. Serwer zapisuje, gdy telefon miał zegar cofnięty o ponad 3 godziny. Ostatnie ${dni} dni:`
      : `Przy odbiorze i zwrocie zadań zmianowych liczy się dziś godzina z telefonu (serwer awaryjnie wyłączony). Serwer sprawdza, czy któryś telefon miał zegar cofnięty o ponad 3 godziny, i tylko to zapisuje — nikomu nic nie blokuje. Ostatnie ${dni} dni:`;
    const stopka = wlaczone
      ? 'Awaryjny powrót do godziny z telefonu przychodzi z aktualizacją serwera — decyzja Menedżera.'
      : 'Powrót do godziny serwera przychodzi z aktualizacją serwera — decyzja Menedżera.';
    return { wlaczone, razem, zSieci, zKolejki, dni, stan, kolor, opis, osoby, ostatnie, wstep, stopka };
  }

  /* Dopisek pod listą, która się nie mieści (UI etap 4): samo „▼ jeszcze 1” nie mówiło, czego jeszcze i co zrobić.
     rodzaj: 'awarie' | 'jakosc'; n = ile kart jest niżej. 0 → '' (dopisek znika). */
  function napisJeszcze(n, rodzaj, monitor) {
    if (!n) return '';
    const formy = rodzaj === 'awarie' ? ['awaria', 'awarie', 'awarii'] : ['incydent', 'incydenty', 'incydentów'];
    const d = n % 10, s = n % 100;
    const forma = n === 1 ? formy[0] : (d >= 2 && d <= 4 && (s < 12 || s > 14)) ? formy[1] : formy[2];
    // K-P2 (2026-12-07): monitor nie ma myszy — „Przewiń” nikt tam nie zrobi, lista przewija się sama; zostaje sama liczba.
    return monitor ? `i jeszcze ${n} ${forma}` : `Przewiń — jeszcze ${n} ${forma}`;
  }


  // ================================================================ D55 (właściciel 2026-10-13)

  /* Filtry list zleceń („Dodaj filtry do wykonanych zleceń”): dział, osoba (zlecona, przyjęła, zrobiła albo odmówiła)
     i „tylko spóźnione” (po terminie, wykonane po terminie, przepadłe). Puste pole = bez filtra. */
  function filtrujZlecenia(wiersze, { dzial, osoba, spoznione, rodzaj, mojeDzialy, ja, status, linia, maszyna, od, doDnia } = {}) {
    // Filtry z 2026-11-17: status, linia, maszyna i zakres dat. Wiersze innych rodzajów (zgłoszenie, narzędzia, BHP) nie mają
    // statusu zlecenia, linii ani maszyny — przy takim filtrze ich nie pokazujemy (to nie zlecenia tej linii/maszyny).
    const zakres = zakresDat(od, doDnia);
    // D76: dzial === MOJE_DZIALY — lider UR i kierownik KJ: zlecenia jego działu(ów) i to, co sam zlecił albo robi (domyślny filtr,
    // nie blokada — „wszystkie” pokazuje resztę zakładu jak dotąd).
    const moje = z => (mojeDzialy || []).includes(z.dzial) || (!!ja && (z.zlecilId === ja || (z.osoby || []).includes(ja)));
    return (wiersze || []).filter(z => (!dzial || (dzial === MOJE_DZIALY ? moje(z) : z.dzial === dzial)) && (!osoba || (z.osoby || []).includes(osoba))
      && (!spoznione || z.spoznione) && (!rodzaj || z.rodzaj === rodzaj)
      && (!status || z.status === status) && (!linia || z.liniaKod === linia) && (!maszyna || (z.maszynyKody || []).includes(maszyna))
      && (!zakres || wDniach(z, zakres)));
  }
  const MOJE_DZIALY = 'moje';

  /* P4 (właściciel 2026-11-27): kafelki Pulpitu liczą według tych samych filtrów co lista pod nimi. Z wierszy W.zlecenia (filtr „w-toku”)
     zostają te, które przepuszcza filtrujZlecenia(…, filtr), a W.kafelki dostaje odpowiadające im obiekty zleceń (te same pola co dotąd). */
  function zleceniaWedlugFiltrow(zlecenia, wiersze, filtr) {
    const id = new Set(filtrujZlecenia(wiersze, filtr).map(w => w.id));
    return (zlecenia || []).filter(z => z && id.has(z.id));
  }

  // ================================================================ D4 (właściciel 2026-11-17): jedno globalne „Szukaj”

  /* Globalne wyszukiwanie w nagłówku Panelu: numer zlecenia (ZL-…), tytuł i opis, osoba, maszyna, linia, dział. Czysta funkcja —
     dostaje wiersze zleceń (W.zlecenia z filtrem 'wszystkie' — także zamknięte z okna danych, które klient już ma) i słowniki;
     nic nie czyta z huba ani z pamięci. Wynik: lista pozycji { rodzaj: zlecenie|osoba|maszyna|linia|dzial, id, tytul, opis,
     znacznik, liczba, nawigacja } — nawigacja mówi Panelowi, dokąd przejść: { filtr: otwarte|do-zamkniecia|zamkniete, dzial,
     osoba, maszyna, linia, zlecenie }. Pisownia bez znaczenia: wielkość liter, polskie znaki, kropki i myślniki (loginZNazwy);
     wszystkie słowa frazy muszą pasować (w dowolnym polu tej samej pozycji).
     Role (R2): lider UR i kierownik KJ (Hala.dzialyKierownika ≠ null) widzi zlecenia swojego działu i te, które sam zlecił albo robi,
     oraz osoby swojego działu — jak filtr „Mój dział i moje”; przejście ustawia ten sam filtr (nawigacja.dzial = MOJE_DZIALY).
     Konto ekranu nie szuka (monitor bez klawiatury) — zwraca []. */
  const MIN_ZNAKOW_SZUKANIA = 2;
  function szukaj({ fraza, zlecenia: wiersze, slowniki, pracownicy, stale, ja, limit }) {
    const f = loginZNazwy(fraza);
    if (f.length < MIN_ZNAKOW_SZUKANIA) return [];
    const role = (ja && ja.role) || [];
    if (role.includes('ekran')) return [];
    const slowa = f.split(' ');
    const pasuje = (...pola) => { const s = loginZNazwy(pola.filter(x => x !== null && x !== undefined).join(' ')); return slowa.every(x => s.includes(x)); };
    const dz = (stale && stale.dzialy) || [];
    const zakres = H().dzialyKierownika ? H().dzialyKierownika(role, dz) : null;
    const wZakresie = zakres && zakres.length ? zakres : null;
    const dzialNav = wZakresie ? MOJE_DZIALY : '';
    const mojeId = ja && ja.id;
    const widoczne = z => !wZakresie || wZakresie.includes(z.dzial) || (!!mojeId && (z.zlecilId === mojeId || (z.osoby || []).includes(mojeId)));
    const chip = lista => (!lista.length || lista.some(z => z.otwarte || z.zaplanowane) ? 'otwarte' : lista.some(z => z.doZamkniecia) ? 'otwarte' : lista.some(z => z.przepadlo) ? 'przepadlo' : 'zamkniete');
    const widocznaLista = (wiersze || []).filter(Boolean).filter(widoczne);
    const max = limit || 40;
    const wynik = [];

    // Zlecenia: numer dokładny > numer zawiera > tytuł > reszta; w grupie najnowsze pierwsze.
    const frazaNumeru = f;
    const ocena = z => (loginZNazwy(z.numer) === frazaNumeru ? 4 : loginZNazwy(z.numer).includes(frazaNumeru) ? 3 : loginZNazwy(z.tytul).includes(frazaNumeru) ? 2 : 1);
    const trafione = widocznaLista.filter(z => pasuje(z.numer, z.tytul, z.opis, z.dzialNazwa, z.liniaNazwa, z.maszyna, z.kto, z.wykonawca, z.zlecil, z.staleNazwa, z.naZmiane))
      .sort((a, b) => (ocena(b) - ocena(a)) || String(b.czas).localeCompare(String(a.czas)));
    for (const z of trafione.slice(0, 25)) {
      // Noc 20.12: osoba w opisie to wykonawca (kto pracował / przydzielony). Bez niego (zadanie działu, zwrócone — „zeruj” czyści
      // wykonal) nie pokazujemy zlecającego bez podpisu, bo czytało się go jak wykonawcę.
      wynik.push({ rodzaj: 'zlecenie', id: z.id, tytul: `${z.numer} · ${z.tytul || '(bez tytułu)'}`,
        opis: [z.dzialNazwa, z.liniaNazwa, z.maszyna, z.kto || z.wykonawca].filter(Boolean).join(' · '), znacznik: z.etykieta,
        liczba: 1, nawigacja: { filtr: chip([z]), dzial: dzialNav, zlecenie: z.id } });
    }

    // Zapisane (przegląd 2026-12-05, runda 2): osobna grupa — tytuł, opis, dział, „dla kogo”. Te same zasady co lista Zapisanych
    // (W.zapisaneDlaOsoby: Prezes tylko swoje); lider UR i kierownik KJ — zapisane swojego działu i swoje (jak zlecenia wyżej).
    // Przejście: Zlecenia → Zapisane z zaznaczonym wpisem.
    const zapisane = ((zapisaneDlaOsoby(slowniki, ja) || {}).zlecenia_stale) || {};
    const nazwyDz = new Map(dz.map(x => [x.kod, x.nazwa]));
    const zapisaneTrafione = [];
    for (const [kod, s] of Object.entries(zapisane)) {
      if (!s) continue;
      const dzialy = Array.isArray(s.dzialy) && s.dzialy.length ? s.dzialy : [s.dzial];
      if (wZakresie && !dzialy.some(x => wZakresie.includes(x)) && !(mojeId && s.autor === mojeId)) continue;
      const dla = dlaKogoPoLudzku(s, stale, pracownicy);
      if (!pasuje(s.tytul, s.opis, kod, dla, ...dzialy.map(x => nazwyDz.get(x) || x))) continue;
      zapisaneTrafione.push({ rodzaj: 'zapisane', id: kod, tytul: s.tytul || kod, opis: [dla, harmonogramPoLudzku(s, slowniki)].filter(Boolean).join(' · '),
        znacznik: s.aktywny === false ? 'Wstrzymane' : ((s.harmonogram || {}).rodzaj || 'reczny') === 'reczny' ? 'Ręczne' : 'Powtarza się',
        liczba: 1, nawigacja: { tryb: 'stale', zapisane: kod } });
    }
    zapisaneTrafione.sort((a, b) => a.tytul.localeCompare(b.tytul, 'pl'));
    wynik.push(...zapisaneTrafione.slice(0, 15));

    // Osoby: tylko te, po których da się filtrować Zlecenia (mają rolę jakiegoś działu) — w swoim zakresie dla lidera UR i kierownika KJ.
    const rolyZakresu = wZakresie ? dz.filter(x => wZakresie.includes(x.kod)).flatMap(x => x.role || []) : null;
    const rolyDzialow = new Set(dz.flatMap(x => x.role || []));
    for (const p of (pracownicy || [])) {
      if (!p || p.aktywny === false || !(p.role || []).some(r => rolyDzialow.has(r))) continue;
      if (rolyZakresu && !(p.role || []).some(r => rolyZakresu.includes(r))) continue;
      if (!pasuje(p.nazwa, p.id)) continue;
      const jego = widocznaLista.filter(z => (z.osoby || []).includes(p.id));
      wynik.push({ rodzaj: 'osoba', id: p.id, tytul: p.nazwa, opis: (p.role || []).map(r => ((stale && stale.role) || {})[r] || r).join(', '),
        znacznik: '', liczba: jego.length, nawigacja: { filtr: chip(jego), dzial: dzialNav, osoba: p.id } });
    }

    // Maszyny, linie (przy kilku), działy.
    const sl = slowniki || {};
    for (const [kod, m] of Object.entries(sl.maszyny || {})) {
      const mm = m || {};
      if (mm.aktywny === false || !pasuje(mm.nazwa, kod)) continue;
      const jej = widocznaLista.filter(z => (z.maszynyKody || []).includes(kod));
      wynik.push({ rodzaj: 'maszyna', id: kod, tytul: mm.nazwa || kod, opis: [kod, liniaWidoczna(sl, mm.linia)].filter(Boolean).join(' · '),
        znacznik: '', liczba: jej.length, nawigacja: { filtr: chip(jej), dzial: dzialNav, maszyna: kod } });
    }
    if (wieleLinii(sl)) for (const [kod, l] of Object.entries(sl.linie || {})) {
      if (!pasuje((l || {}).nazwa, kod)) continue;
      const jej = widocznaLista.filter(z => z.liniaKod === kod);
      wynik.push({ rodzaj: 'linia', id: kod, tytul: (l || {}).nazwa || kod, opis: 'linia', znacznik: '', liczba: jej.length,
        nawigacja: { filtr: chip(jej), dzial: dzialNav, linia: kod } });
    }
    for (const x of dz) {
      if (wZakresie && !wZakresie.includes(x.kod)) continue;
      if (!pasuje(x.nazwa, x.kod)) continue;
      const jego = widocznaLista.filter(z => z.dzial === x.kod);
      wynik.push({ rodzaj: 'dzial', id: x.kod, tytul: x.nazwa || x.kod, opis: 'dział', znacznik: '', liczba: jego.length,
        nawigacja: { filtr: chip(jego), dzial: x.kod } });
    }
    return wynik.slice(0, max);
  }
  const NAZWY_WYNIKOW = { zlecenie: 'Zadania', zapisane: 'Zapisane', osoba: 'Osoby', maszyna: 'Maszyny', linia: 'Linie', dzial: 'Działy' };

  /* Zakres dat „od … do …” (pola type=date, 'RRRR-MM-DD', dni czasu zakładu, oba końce włącznie). Data wiersza to z.czas =
     kiedy zlecono (czas_zlecenia; zaplanowane — kiedy zaplanowano; inaczej ostatnia zmiana) — to ta data, którą kierownik
     widzi na karcie („zlecono …”), więc zakres zgadza się z tym, co czyta. Dla innych rodzajów (zgłoszenie, BHP, narzędzia)
     z.czas to ich czas zgłoszenia. Puste pole = bez ograniczenia z tej strony. */
  function zakresDat(od, doDnia) {
    const dzien = t => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t || ''); return m ? [+m[1], +m[2], +m[3]] : null; };
    const a = dzien(od), b = dzien(doDnia);
    if (!a && !b) return null;
    return { odMs: a ? H().zLokalnego(a[0], a[1], a[2], 0, 0) : null, doMs: b ? H().zLokalnego(b[0], b[1], b[2] + 1, 0, 0) : null };
  }
  function wDniach(z, zakres) {
    const t = Date.parse(z.czas);
    if (isNaN(t)) return false;                       // bez daty nie wiemy, czy mieści się w zakresie — przy filtrze dat nie pokazujemy
    return (zakres.odMs === null || t >= zakres.odMs) && (zakres.doMs === null || t < zakres.doMs);
  }

  /* Kolejność wybrana przez użytkownika po dacie wiersza (z.czas, jak zakres dat): 'najstarsze' (od najstarszych), każda inna
     wartość — 'najnowsze' (od najnowszych). Właściciel 2026-12-17: dawnej kolejności „Domyślnie” (czeka na decyzję i spóźnione
     na górze) na liście Zadań już nie ma — pusty albo nieznany zapis to „Od najnowszych”. Sortowanie stabilne: równe daty zostają
     jak były, wiersze bez daty na końcu. */
  function sortujWgDaty(wiersze, kierunek) {
    const lista = (wiersze || []).slice();
    const ms = z => { const t = Date.parse(z.czas); return isNaN(t) ? null : t; };
    const znak = kierunek === 'najstarsze' ? 1 : -1;
    return lista.map((z, i) => [z, i, ms(z)]).sort((a, b) =>
      ((a[2] === null) - (b[2] === null)) || (a[2] !== null ? znak * (a[2] - b[2]) : 0) || a[1] - b[1]).map(x => x[0]);
  }

  /* Filtry listy Zleceń pamiętane osobno dla każdej osoby w tej przeglądarce (klucz hala.panel.filtry.<id osoby>) — wspólny
     telefon czy komputer nie miesza ustawień ludzi. Wszystko, co nie pasuje (stary zapis, ręczna edycja), wraca do wartości
     pustej, żeby jeden zły zapis nie ukrył listy. */
  const KLUCZ_FILTROW = 'hala.panel.filtry.';
  // Właściciel 2026-12-17: dokładnie dwie opcje — „Od najnowszych” (domyślnie, pierwsza) i „Od najstarszych”; dawne „Domyślnie”
  // (czeka na decyzję i po terminie na górze) znika. Zapisany pusty wybór (stare „Domyślnie”) czytamy jako „Od najnowszych” —
  // klucz hala.panel.filtry.<id> bez zmian. Opcje wielką literą (przegląd 2026-12-05), w opisie filtrów — małą, w środku zdania.
  const SORT_DOMYSLNY = 'najnowsze';
  const SORTOWANIA = [['najnowsze', 'Od najnowszych'], ['najstarsze', 'Od najstarszych']];
  const OPIS_KOLEJNOSCI_DOMYSLNEJ = 'Kolejność według daty zlecenia — tej, którą widać na karcie („zlecono …”).';
  const sortZPamieci = v => (v === 'najstarsze' ? 'najstarsze' : SORT_DOMYSLNY);
  /* P-06: lista „Status” mówi tak jak plakietka w wierszu (etykietaZlecenia) i słownik GK — „Do odbioru” i „Odebrane”, nie nazwami
     z kontraktu („Wykonane”, „Zamknięte”). Kody statusów bez zmian. */
  const nazwyStatusowFiltra = nazwy => ({ ...(nazwy || {}), wykonane: 'Do odbioru', zamkniete: 'Odebrane' });
  /* P-09: licznik nad listą. W Odebranych i Przepadło lista obejmuje tylko ostatnie dni (pole Okres siedzi w „Więcej”) — mówi o tym
     sam licznik: „2 z 2 · ostatnie 2 dni”. Przy zakresie dat (Od dnia / Do dnia) okres nie obowiązuje, więc zostaje samo „N z M”. */
  const licznikListy = (n, m, o) => `${n} z ${m}` + (o && o.zOkresem && !o.daty && o.okres ? ` · ostatnie ${o.okres} dni` : '');
  const OKRESY_DNI = [2, 7, 30, 90];
  const kluczFiltrow = idOsoby => KLUCZ_FILTROW + String(idOsoby || '');
  function filtryZPamieci(tekst) {
    let x;
    try { x = JSON.parse(tekst); } catch (e) { return null; }
    if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
    const t = k => (typeof x[k] === 'string' ? x[k].slice(0, 80) : '');
    const data = k => (/^\d{4}-\d{2}-\d{2}$/.test(t(k)) ? t(k) : '');
    const kolejnosc = k => (['najnowsze', 'najstarsze'].includes(x[k]) ? x[k] : '');
    return { dzial: t('dzial'), osoba: t('osoba'), rodzaj: t('rodzaj'), status: t('status'), linia: t('linia'), maszyna: t('maszyna'),
             od: data('od'), doDnia: data('doDnia'), spoznione: x.spoznione === true, sort: sortZPamieci(x.sort),
             okres: OKRESY_DNI.includes(+x.okres) ? +x.okres : 2, pulpitSort: kolejnosc('pulpitSort') };
  }
  const filtryDoPamieci = f => JSON.stringify(filtryZPamieci(JSON.stringify(f || {})));
  /* Aktywne pola filtra po ludzku do podsumowania pod „Filtry”. nazwy = { dzial, osoba, rodzaj, status, linia, maszyna } —
     słowniki kod → napis; brak napisu = kod. */
  function opisFiltrow(f, nazwy) {
    const x = f || {}, n = nazwy || {};
    const nazwa = (pole, k) => (n[pole] && n[pole][k]) || k;
    const wynik = [];
    if (x.dzial) wynik.push(`dział: ${x.dzial === MOJE_DZIALY ? 'mój dział i moje' : nazwa('dzial', x.dzial)}`);
    if (x.osoba) wynik.push(`osoba: ${nazwa('osoba', x.osoba)}`);
    if (x.rodzaj) wynik.push(`rodzaj: ${nazwa('rodzaj', x.rodzaj)}`);
    if (x.status) wynik.push(`status: ${nazwa('status', x.status)}`);
    if (x.linia) wynik.push(`linia: ${nazwa('linia', x.linia)}`);
    if (x.maszyna) wynik.push(`maszyna: ${nazwa('maszyna', x.maszyna)}`);
    if (x.od || x.doDnia) wynik.push(`daty: ${[x.od ? `od ${x.od}` : '', x.doDnia ? `do ${x.doDnia}` : ''].filter(Boolean).join(' ')}`);
    if (x.spoznione) wynik.push('tylko spóźnione');
    if (x.sort && sortZPamieci(x.sort) !== SORT_DOMYSLNY) {   // domyślna kolejność to nie filtr — opisujemy tylko „Od najstarszych”
      wynik.push(`kolejność: ${String(SORTOWANIA.find(([k]) => k === sortZPamieci(x.sort))[1]).replace(/^./, z => z.toLowerCase())}`);
    }
    return wynik;
  }
  /* Czy filtry różnią się od stanu wyjściowego (u lidera UR i kierownika KJ wyjściowy dział to „mój dział i moje”). Okres to nie
     filtr — mówi tylko, ile Zamkniętych dociągnąć z serwera. */
  const filtryAktywne = (f, domyslnyDzial) => { const x = f || {};
    return (x.dzial || '') !== (domyslnyDzial || '') || !!(x.osoba || x.rodzaj || x.status || x.linia || x.maszyna || x.od || x.doDnia || x.spoznione || (x.sort && sortZPamieci(x.sort) !== SORT_DOMYSLNY)); };

  /* D76: działy, którym ta osoba zleca (okno „Nowe zlecenie”, zapisane): kierownik zakładu i admin — wszystkie, kierownik
     UR/KJ — tylko swój (hub i tak odrzuca resztę, 403). [{kod, nazwa, …}] w kolejności kontraktu. */
  function dzialyDoZlecania(stale, role) {
    const dz = (stale && stale.dzialy) || [];
    // 1.44.0: Prezes zleca tylko działowi Kierownika zakładu (osoby: Kierownik zakładu albo Menedżer — osobyDoZlecenia). Hub: _blad_prezesa.
    if (H().jestPrezesem && H().jestPrezesem(role)) return dz.filter(d => d.kod === DZIAL_PREZESA);
    const zakres = H().dzialyKierownika(role, dz);
    return zakres === null ? dz.slice() : dz.filter(d => zakres.includes(d.kod));
  }

  /* Filtr działu w Zadaniach i na Pulpicie. Kierownik działu bez pełnego wglądu dostaje od huba tylko swój dział i zadania z nim
     jako osobą, więc „wszystkie” i cudze działy nic by nie dodały (właściciel 11.12) — zostaje „mój dział i moje” i jego działy.
     opcjeDzialu → [[wartość, nazwa]]; dzialFiltra zamienia wartość spoza listy (np. zapamiętane „wszystkie”) na „mój dział i moje”. */
  const tylkoMojeDzialy = (moje, pelnyWglad) => !!(moje && moje.length) && !pelnyWglad;
  function opcjeDzialu(dzialy, moje, pelnyWglad) {
    const tylkoMoje = tylkoMojeDzialy(moje, pelnyWglad);
    return [].concat(moje && moje.length ? [[MOJE_DZIALY, 'mój dział i moje']] : [], tylkoMoje ? [] : [['', 'wszystkie']],
      (dzialy || []).filter(x => !tylkoMoje || moje.includes(x.kod)).map(x => [x.kod, x.nazwa]));
  }
  function dzialFiltra(wartosc, moje, pelnyWglad) {
    return tylkoMojeDzialy(moje, pelnyWglad) && wartosc !== MOJE_DZIALY && !moje.includes(wartosc) ? MOJE_DZIALY : wartosc;
  }

  /* Osoby działu do wyboru w „Nowe zlecenie” i w zapisanych: [[id, nazwa]] aktywnych osób z rolą działu. Prezes (1.44.0) w dziale
     Kierownika zakładu widzi też Menedżerów (rola admin) — zleca obu; inni bez zmian (Menedżer nie jest w dziale „kierownik”). */
  const DZIAL_PREZESA = 'kierownik';
  function osobyDoZlecenia(kod, pracownicy, stale, role) {
    const dzial = ((stale && stale.dzialy) || []).find(d => d.kod === kod);
    if (!dzial) return [];
    const role_ = (H().jestPrezesem && H().jestPrezesem(role) && kod === DZIAL_PREZESA) ? ['kierownik', 'admin'] : (dzial.role || []);
    return (pracownicy || []).filter(p => p && p.aktywny !== false && (p.role || []).some(r => role_.includes(r))).map(p => [p.id, p.nazwa]);
  }

  /* Czy ta osoba może zmieniać ten zapisany wpis (Kalendarz: Pomiń / Przywróć / Zakończ / Zmień): Prezes (1.44.0) tylko swoje
     (hub odrzuca cudze — Hub._blad_prezesa); inni — jak dotąd (prawo zapisu sprawdza Panel.mozeZapisacStale). */
  function moznaZmieniacZapisane(wpis, ja) {
    if (!(H().jestPrezesem && H().jestPrezesem(ja && ja.role))) return true;
    return !!wpis && !!ja && wpis.autor === ja.id;
  }

  /* Zapisane zlecenia widoczne na liście Zapisanych: Prezes (1.44.0) widzi i zmienia tylko swoje (hub odrzuca cudze); inni — wszystkie.
     Zwraca słowniki z przefiltrowanym `zlecenia_stale` (ten sam obiekt, gdy nic nie trzeba zmieniać). */
  function zapisaneDlaOsoby(slowniki, ja) {
    if (!(H().jestPrezesem && H().jestPrezesem(ja && ja.role))) return slowniki;
    const st = (slowniki && slowniki.zlecenia_stale) || {};
    const wlasne = {};
    for (const [k, w] of Object.entries(st)) if (w && w.autor === (ja && ja.id)) wlasne[k] = w;
    return Object.assign({}, slowniki, { zlecenia_stale: wlasne });
  }

  /* D76: „Nowe zlecenie” → dane zleceń do zapisu (po jednym na adresata). Pierwszy dział: każda zaznaczona osoba osobno
     (D55); bez osób — jedno zlecenie, a od kierownika zakładu dla działu z kierownikiem (UR, KJ) — „do kierownika działu”
     (do_kierownika: on je przekaże albo rozdzieli). „Też dla” — każdy kolejny dział dostaje swoje, bez osób (osoby wybiera
     się w jednym dziale). Działy spoza zakresu lidera UR i kierownika KJ pomijamy (hub i tak odrzuca, 403). */
  function zleceniaDzialow(dane, { dzialy, osoby, role, stale }) {
    const dozwolone = new Set(dzialyDoZlecania(stale, role).map(d => d.kod));
    const lista = [...new Set([].concat(dzialy || []).filter(d => dozwolone.has(d)))];
    const wynik = [];
    lista.forEach((dzial, i) => {
      for (const osoba of (i === 0 && (osoby || []).length ? osoby : [null])) {
        const d = Object.assign({}, dane, { dzial });
        delete d.wykonawca;
        delete d.do_kierownika;
        if (osoba) d.wykonawca = osoba;
        else if (H().doKierownika(d, role, (stale && stale.dzialy) || [])) d.do_kierownika = true;
        wynik.push(d);
      }
    });
    return wynik;
  }

  /* D76: co znaczy „nikt nie zaznaczony” w „Dla kogo” — przy zleceniu kierownika zakładu dla UR/KJ: kierownik działu
     rozdzieli; inaczej cały dział jak dotąd. */
  function opisDlaKogo(dzial, stale, role) {
    const d = ((stale && stale.dzialy) || []).find(x => x.kod === dzial) || {};
    const kierownik = H().doKierownika({ dzial }, role, (stale && stale.dzialy) || [])
      ? (((stale && stale.role) || {})[d.rola_kierownika] || 'kierownik działu') : null;
    return kierownik ? `Dla kogo (nic = ${kierownik} rozdzieli; każda osoba dostaje osobne zadanie)`
      : 'Dla kogo (nic = cały dział; każda osoba dostaje osobne zadanie)';
  }
  /* 2026-11-26 (właściciel: „uprość ekran Nowe zlecenie”): „Dla kogo” jest jedną linią. Gdy nikt nie zaznaczony, linia mówi wprost,
     co się stanie (cały dział albo kierownik działu rozdzieli — ta sama reguła co opisDlaKogo); po zaznaczeniu — ile osób. */
  function podsumowanieDlaKogo(dzial, stale, role, wybrano) {
    if (wybrano) return `Wybrano: ${wybrano}`;
    const m = /^Dla kogo \(nic = (.+?) rozdzieli;/.exec(opisDlaKogo(dzial, stale, role));
    return m ? `${m[1].charAt(0).toUpperCase()}${m[1].slice(1)} rozdzieli` : 'Cały dział';
  }
  function objasnienieDlaKogo(dzial, stale, role) {
    return opisDlaKogo(dzial, stale, role).replace(/^Dla kogo \((.*)\)$/, '$1').replace(/^nic = /, 'Nikt nie zaznaczony = ');
  }

  /* D60 (właściciel 2026-10-14: „oznaczaj rodzaje zleceń, a nie dziel je na kategorie — wszystko z tego jest zadaniem”):
     jedna lista Zleceń. Rodzaje (kod, napis na znaczniku) — także filtr „Rodzaj”. */
  const RODZAJE_ZADAN = [['zlecenie', 'Zadanie'], ['zapisane', 'Zapisane'], ['checklista', 'Zadanie cykliczne'],
    ['kierownik', 'Dla kierownika'], ['podsumowanie', 'Podsumowanie zmiany'], ['zgloszenie', 'Zgłoszenie'],
    ['narzedzia', 'Narzędzia'], ['bhp', 'BHP']];
  const nazwaRodzaju = kod => (RODZAJE_ZADAN.find(([k]) => k === kod) || [kod, kod])[1];
  /* Rodzaj zlecenia: zadanie samego kierownika zakładu (dział „kierownik” — „▶ Wykonaj”), podsumowanie zmiany (automat
     D55), pozycja checklisty zadań, z zapisanego/stałego albo zwykłe. */
  function rodzajZlecenia(d, szablony) {
    const x = d || {};
    if (x.dzial === 'kierownik') return 'kierownik';
    if (String(x.wystapienie || '').startsWith('podsumowanie|')) return 'podsumowanie';
    if (Array.isArray(x.pozycje) && x.pozycje.length) return 'checklista';           // D67: zlecenie z pozycjami
    if (x.stale && ((szablony || {})[x.stale] || {}).checklista) return 'checklista';
    if (x.stale) return 'zapisane';
    return 'zlecenie';
  }
  /* Kolejność jednej listy: najpierw pilne rzeczy innych rodzajów (incydent BHP), potem to, co czeka na kierownika
     (zgłoszenie, narzędzia do odbioru, BHP), potem zlecenia w swojej kolejności (spóźnione na górze — W.zlecenia),
     na końcu zamknięte inne rodzaje; w grupach od najnowszych. */
  function polaczZadania(zlecenia, inne) {
    const nowsze = (a, b) => String(b.czas || '').localeCompare(String(a.czas || ''));
    const i = (inne || []).filter(Boolean);
    return [...i.filter(r => r.alarm).sort(nowsze), ...i.filter(r => !r.alarm && r.czeka).sort(nowsze),
            ...(zlecenia || []), ...i.filter(r => !r.alarm && !r.czeka).sort(nowsze)];
  }

  /* Zlecenie NA ZMIANĘ (nr ze słownika zmian): start tej zmiany — dziś, a gdy już się skończyła, jutro; trwająca zmiana =
     teraz (biezaca). { start, koniec, biezaca, opis } w ms; null — nie ma takiej zmiany. */
  function naZmiane(nr, slowniki, teraz, dzial) {
    // D104: dział z własnymi zmianami (Magazyn) — „na zmianę” wg jego godzin (te same numery I–III).
    const z = ((dzial && H().zmianyDzialu && H().zmianyDzialu(slowniki, dzial)) || zmianySl(slowniki))[nr];
    if (!z) return null;
    const hm = t => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? [+m[1], +m[2]] : null; };
    const od = hm(z.od), do_ = hm(z.do);
    if (!od || !do_) return null;
    const l = H().lokalny(teraz);
    for (const dzien of [-1, 0, 1]) {
      const start = H().zLokalnego(l.rok, l.miesiac, l.dzien + dzien, od[0], od[1]);
      let koniec = H().zLokalnego(l.rok, l.miesiac, l.dzien + dzien, do_[0], do_[1]);
      if (koniec <= start) koniec = H().zLokalnego(l.rok, l.miesiac, l.dzien + dzien + 1, do_[0], do_[1]);
      if (koniec <= teraz) continue;
      const biezaca = start <= teraz;
      return { start, koniec, biezaca, nazwa: z.nazwa || `Zmiana ${nr}`,
               opis: biezaca ? `${z.nazwa || nr} — trwa, do ${godzina(koniec)}` : `${z.nazwa || nr} — ${dzienPoLudzku(start, teraz)} ${godzina(start)}–${godzina(koniec)}` };
    }
    return null;
  }

  /* „Zlecenia na tę zmianę” na Pulpicie (właściciel 2026-11-25: „na pulpicie, w aktualnej zmianie chcę widzieć poza checklistami też
     pojedyncze zlecenia, które zleciłem na nią lub do wykonania na konkretny dzień”). Czysta funkcja: dostaje listę zleceń, którą klient
     już ma (nic nowego z serwera), i zwraca wiersze W.zlecenia (te same akcje co na ekranie Zlecenia) tylko dla zleceń bez pozycji
     (checklisty mają własne karty), które:
       1. są zlecone NA TĘ ZMIANĘ (`zmiana` = numer bieżącej zmiany, a zlecenie wypada w jej godzinach: start planu albo chwila zlecenia),
          także cykliczne (D71/D72) — ich koniec zmiany (`wazne_do`) to koniec bieżącej zmiany; albo
       2. są zaplanowane NA DZIŚ (start `zaplanowane_na` w dobie zakładu bieżącej zmiany — także na późniejszą zmianę tego dnia), albo
       3. nie są przypięte do zmiany, a ich TERMIN wypada dziś (do wykonania na ten dzień).
     Doba zakładu = doba, w której zaczęła się bieżąca zmiana (zmiana należy do dnia startu, D95); poza zmianą — doba z `teraz`.
     4. ZALEGŁE (decyzja właściciela): nieodebrane (w toku, zaplanowane, do odbioru) z terminem — a bez terminu z planem — sprzed bieżącej doby; wiersz ma `zalegle`
        i napis „po terminie”, stoją na górze. Odebrane i przepadłe z poprzednich dób nie wracają. Zlecenia przypięte do innej zmiany bez planu na dziś tu nie trafiają.
     Magazyn liczy zmianę wg własnych godzin (D104, zmianaKarty). Kolejność jak W.zlecenia. */
  const STATUSY_NA_ZMIANE = new Set(['nowe', 'przyjete', 'rozdzielone', 'zaplanowane', 'wykonane', 'odrzucone', 'zamkniete', 'przepadlo']);
  function zleceniaNaZmiane({ zlecenia: lista, slowniki, pracownicy, stale, teraz, zmiana, ja }) {
    const ms = x => { const t = Date.parse(x); return isNaN(t) ? null : t; };
    const pierwsze = (...a) => { for (const x of a) if (x !== null && x !== undefined) return x; return null; };
    const szablony = (slowniki && slowniki.zlecenia_stale) || {};
    const l = H().lokalny(zmiana && ms(zmiana.od) !== null ? ms(zmiana.od) : teraz);
    const dzienOd = H().zLokalnego(l.rok, l.miesiac, l.dzien, 0, 0), dzienDo = H().zLokalnego(l.rok, l.miesiac, l.dzien + 1, 0, 0);
    const jutroDo = H().zLokalnego(l.rok, l.miesiac, l.dzien + 2, 0, 0);
    const wDobie = t => t !== null && t >= dzienOd && t < dzienDo;
    const wybrane = new Set(), zalegle = new Set();
    for (const z of (lista || []).filter(Boolean)) {
      const d = z.dane || {};
      if (!STATUSY_NA_ZMIANE.has(z.status)) continue;
      if ((Array.isArray(d.pozycje) && d.pozycje.length) || ['checklista', 'podsumowanie'].includes(rodzajZlecenia(d, szablony))) continue;
      const zm = zmiana ? zmianaKarty(zmiana, d.dzial, slowniki, teraz) : null;
      const od = zm ? ms(zm.od) : null, doMs = zm ? ms(zm.do) : null;
      const plan = ms(d.zaplanowane_na), termin = ms(d.termin), wazne = ms(d.wazne_do);
      let ok = false;
      if (od !== null && doMs !== null) {
        if (d.zmiana && String(d.zmiana) === String(zm.nr)) {
          const kiedy = pierwsze(plan, ms(d.czas_zlecenia), ms(d.czas_zaplanowania), ms(z.zmieniono));
          ok = kiedy !== null && kiedy >= od - 60000 && kiedy < doMs;
        } else if (wazne !== null) ok = wazne > od && wazne <= doMs + 60000;
      }
      if (!ok && z.status === 'zaplanowane') ok = wDobie(plan);
      if (!ok && !d.zmiana && wazne === null) ok = wDobie(plan) || wDobie(termin);
      // Właściciel 21.12: otwarte zadanie z terminem JUTRO (do końca następnego dnia) jest tu od chwili założenia — np. „Załaduj auto” na jutro
      // rano, które Magazyn ładuje już dziś. Zaplanowane (plan na jutro) i przypięte do zmiany — bez zmian.
      if (!ok && !d.zmiana && wazne === null && OTWARTE.has(z.status)) ok = termin !== null && termin >= dzienDo && termin < jutroDo;
      // Zaległe (decyzja właściciela 2026-11-25): jeszcze nieodebrane (w toku, zaplanowane, do odbioru), z terminem albo — bez terminu — z planem
      // sprzed bieżącej doby. Odebrane i przepadłe z poprzednich dób tu nie wracają.
      if (!ok && (OTWARTE.has(z.status) || z.status === 'zaplanowane' || DO_ZAMKNIECIA.has(z.status))) {
        if (termin !== null ? termin < dzienOd : (plan !== null && plan < dzienOd)) { ok = true; zalegle.add(z.id); }
      }
      if (ok) wybrane.add(z.id);
    }
    if (!wybrane.size) return [];
    // Zaległe na górze aktywnych (kolejność W.zlecenia zachowana w grupach), z napisem „po terminie”, gdy wiersz nie ma własnego opisu spóźnienia.
    // Przeliczamy tylko wybrane zlecenia z ich częściami i całościami (rozdział i ukrywanie części patrzą na rodzeństwo), nie całą
    // listę z historią przy każdym przerysowaniu Pulpitu.
    const nad = z => (z && z.dane && z.dane.nadrzedne) || null;
    const baza = new Set(wybrane);
    for (const z of lista || []) if (z && wybrane.has(z.id) && nad(z)) baza.add(nad(z));
    const okno = (lista || []).filter(z => z && (baza.has(z.id) || (nad(z) && baza.has(nad(z)))));
    const wiersze = zlecenia({ zlecenia: okno, slowniki, pracownicy, stale, teraz, filtr: 'wszystkie', ja }).filter(z => wybrane.has(z.id))
      .map(z => zalegle.has(z.id) ? Object.assign(z, { zalegle: true, spoznione: true, spoznienie: z.spoznienie || 'po terminie' }) : z);
    return [...wiersze.filter(z => z.zalegle), ...wiersze.filter(z => !z.zalegle)];
  }

  /* Dni urlopu osoby w okresie [od, do) (ms) — do statystyk („żeby nie psuć mu statystyk”). */
  function dzienZakladu(ms) {
    const l = H().lokalny(ms), d = n => String(n).padStart(2, '0');
    return `${l.rok}-${d(l.miesiac)}-${d(l.dzien)}`;
  }

  /* Statystyki na osobę w okresie: zlecenia, w których osoba była wykonawcą albo je przyjęła/zrobiła. Zlecenia z terminem
     w dniu urlopu tej osoby się nie liczą. dzial/osoba — filtr. Wiersze: {id, nazwa, dzialy, razem, zrobione, wTerminie,
     spoznione, przepadle, nieMoze, otwarte, proc (w terminie / zrobione z terminem), urlopDni}. */
  function statystykiOsob({ zlecenia: lista, pracownicy, slowniki, stale, od, do: doMs, dzial, osoba }) {
    const nazwyDzialow = new Map(((stale && stale.dzialy) || []).map(d => [d.kod, d.nazwa]));
    const mapa = new Map();
    const wpis = id => {
      if (!mapa.has(id)) {
        const p = (pracownicy || []).find(x => x.id === id);
        mapa.set(id, { id, nazwa: p ? p.nazwa : id, dzialy: new Set(), razem: 0, zrobione: 0, wTerminie: 0, spoznione: 0, przepadle: 0,
                       nieMoze: 0, otwarte: 0, zTerminem: 0, niepelne: 0, urlopDni: 0 });
      }
      return mapa.get(id);
    };
    for (const z of lista || []) {
      const d = z.dane || {};
      if (!z || z.status === 'zaplanowane' || z.status === 'anulowane') continue;
      if (dzial && d.dzial !== dzial) continue;
      const kiedy = Date.parse(d.czas_zlecenia || z.utworzono);
      if (isNaN(kiedy) || kiedy < od || kiedy >= doMs) continue;
      const kto = ktoPracowal(d);
      if (!kto || (osoba && kto !== osoba)) continue;
      const termin = Date.parse(d.termin);
      if (!isNaN(termin) && H().naUrlopie && H().naUrlopie(slowniki, kto, dzienZakladu(termin))) continue;
      const w = wpis(kto);
      w.razem++;
      if (d.dzial) w.dzialy.add(nazwyDzialow.get(d.dzial) || d.dzial);
      const wykonano = Date.parse(d.czas_wykonania);
      if (z.status === 'wykonane' || z.status === 'zamkniete' && !isNaN(wykonano)) {
        // 1.33.0: zamknięte z niewykonanymi pozycjami NIE jest zrobione: osobny licznik `niepelne`, a w terminowości — po terminie
        // (tak samo liczy hub: wskazniki_okresu).
        const zBrakami = Array.isArray(d.niewykonane) && d.niewykonane.length > 0;
        if (zBrakami) w.niepelne++; else w.zrobione++;
        if (!isNaN(termin)) { w.zTerminem++; if (wykonano <= termin && !zBrakami) w.wTerminie++; else w.spoznione++; }
      } else if (z.status === 'przepadlo') w.przepadle++;
      else if (z.status === 'odrzucone' || (z.status === 'zamkniete' && d.powod_odrzucenia)) w.nieMoze++;
      else w.otwarte++;
    }
    // Dni urlopu w okresie (tylko informacja przy osobie).
    for (const u of Object.values((slowniki && slowniki.urlopy) || {})) {
      if (!u || !u.osoba || (osoba && u.osoba !== osoba)) continue;
      const a = Math.max(od, Date.parse(`${u.od}T12:00:00Z`)), b = Math.min(doMs, Date.parse(`${u.do}T12:00:00Z`) + 86400000);
      if (!(b > a)) continue;
      if (mapa.has(u.osoba)) mapa.get(u.osoba).urlopDni += Math.max(1, Math.round((b - a) / 86400000));
    }
    return [...mapa.values()].map(w => Object.assign(w, { dzialy: [...w.dzialy].join(', '),
      proc: w.zTerminem ? Math.round(1000 * w.wTerminie / w.zTerminem) / 10 : null }))
      .sort((a, b) => b.razem - a.razem || a.nazwa.localeCompare(b.nazwa, 'pl'));
  }

  /* Urlopy: lista, osoby i formularz — od 2026-11-26 wspólne z ekranem „Urlopy zespołu” w UR i KJ (wspolne/klient/hala.js:
     Hala.urlopyLista, Hala.osobyDoUrlopow, Hala.urlopZFormularza). Tu tylko te same nazwy dla dotychczasowych wywołań i testów. */
  const urlopyLista = (...a) => H().urlopyLista(...a);
  const osobyDoUrlopow = (...a) => H().osobyDoUrlopow(...a);
  const urlopZFormularza = (...a) => H().urlopZFormularza(...a);

  /* Zgłoszenia nieprawidłowości dla kierownika zakładu: czekające na górze, potem rozpatrzone; w obu grupach od
     najnowszych (właściciel 2026-11-19 — dawniej czekające od najstarszych). */
  function zgloszeniaLista({ zgloszenia, slowniki, pracownicy, stale }) {
    const dzialy = new Map(((stale && stale.dzialy) || []).map(d => [d.kod, d.nazwa]));
    const maszyny = (slowniki && slowniki.maszyny) || {}, linie = (slowniki && slowniki.linie) || {};
    return (zgloszenia || []).filter(Boolean).map(g => {
      const d = g.dane || {};
      // P12 (audyt 10.12): linia też w wierszu (zgłoszenie z linią bez maszyny pokazywało samą „· osobę”); „miejsce” = linia · maszyna · kto
      // z separatorem tylko między elementami.
      const liniaNazwa = d.linia ? ((linie[d.linia] || {}).nazwa || d.linia) : '';
      const maszynaNazwa = d.maszyna ? ((maszyny[d.maszyna] || {}).nazwa || d.maszyna) : '';
      const kto = nazwaPracownika(pracownicy, d.zglosil);
      return { id: g.id, numer: g.numer || '—', status: g.status, etykieta: g.etykieta || g.status, nowe: g.status === 'nowe',
               linia: d.linia || '', liniaNazwa, miejsce: [liniaNazwa, maszynaNazwa, kto].filter(Boolean).join(' · '),
               tytul: d.tytul || '', opis: d.opis || '', dzial: d.dzial || '', dzialNazwa: dzialy.get(d.dzial) || '',
               maszyna: d.maszyna || '', maszynaNazwa: d.maszyna ? ((maszyny[d.maszyna] || {}).nazwa || d.maszyna) : '',
               kto: nazwaPracownika(pracownicy, d.zglosil), kiedy: d.czas_zgloszenia, kiedyOpis: `${H().dataGodzina(d.czas_zgloszenia)}`,
               zdjecia: [].concat(d.zdjecia || []), odpowiedz: d.powod_odrzucenia ? `Odrzucone: ${d.powod_odrzucenia}` : d.uwagi_przyjecia || '',
               pilne: d.pilne === true,       // 1.44.0: „Pilne — powiadom od razu” przy zgłoszeniu
               zlecenie: d.zlecenie || null, stale: d.stale || null };
    }).sort((a, b) => (b.nowe - a.nowe) || String(b.kiedy).localeCompare(String(a.kiedy)));
  }
  /* D59 (test właściciela 2026-10-13): zgłoszenia BHP z GK Produkcja (bhp.zgloszenie) — kierownik widział tylko liczbę
     „BHP 1” w raporcie zmiany, bez treści. Wiersze listy: otwarte na górze (pilne rodzaje — incydent, sytuacja
     potencjalnie wypadkowa, pole „pilne” w stałej rodzaje_bhp — przed odstępstwami), zamknięte niżej; w grupach od
     najnowszych (właściciel 2026-11-19 — dawniej otwarte od najstarszych). */
  function bhpLista({ zgloszenia, slowniki, pracownicy, stale }) {
    const rodzaje = new Map(((stale && stale.rodzaje_bhp) || []).map(r => [r.kod, r]));
    const sl = slowniki || {};
    const nazwa = (s, kod) => (kod ? (((sl[s] || {})[kod] || {}).nazwa || kod) : '');
    return (zgloszenia || []).filter(Boolean).map(g => {
      const d = g.dane || {};
      const r = rodzaje.get(d.rodzaj) || {};
      const linia = d.linia || g.linia || '';
      return { id: g.id, numer: g.numer || '—', status: g.status, etykieta: g.etykieta || g.status, otwarte: g.status === 'otwarte',
               rodzaj: d.rodzaj || '', rodzajNazwa: r.nazwa || d.rodzaj || 'Zgłoszenie BHP', pilne: !!r.pilne,
               linia, liniaNazwa: nazwa('linie', linia), stanowisko: d.stanowisko || '', stanowiskoNazwa: nazwa('stanowiska', d.stanowisko),
               opis: d.opis || '', zdjecia: [].concat(d.zdjecia || []), kto: nazwaPracownika(pracownicy, d.zglosil),
               kiedy: d.czas_zgloszenia || '', kiedyOpis: `${H().dataGodzina(d.czas_zgloszenia)}`,
               dzialania: d.dzialania || '', zamknieteOpis: d.czas_zamkniecia ? `${H().dataGodzina(d.czas_zamkniecia)}` : '' };
    }).sort((a, b) => (b.otwarte - a.otwarte) || (a.otwarte ? b.pilne - a.pilne : 0)
      || String(b.kiedy).localeCompare(String(a.kiedy)));
  }
  /* Zgłoszenie BHP → pola okna „Nowe zlecenie”: naprawa dla liderów tej linii, ze zdjęciem i notatką (dowód poprawy). */
  function zlecenieZBhp(w) {
    const gdzie = [w.liniaNazwa, w.stanowiskoNazwa].filter(Boolean).join(' · ');
    return { tytul: `BHP: ${w.rodzajNazwa}${w.stanowiskoNazwa ? ` — ${w.stanowiskoNazwa}` : ''}`.slice(0, 120),
             opis: [w.opis, gdzie, `(ze zgłoszenia ${w.numer})`].filter(Boolean).join('\n'), dzial: 'produkcja', linia: w.linia || '',
             wymagaj_zdjecia: true, wymagaj_notatki: true };
  }

  /* Zgłoszenie → pola okna „Nowe zlecenie” (kierownik robi z niego zlecenie). Dział domyślnie ten, który zgłosił. */
  function zlecenieZeZgloszenia(g) {
    const d = (g && g.dane) || {};
    return { tytul: d.tytul || '', opis: [d.opis, `(ze zgłoszenia ${g.numer || ''})`].filter(Boolean).join('\n'), dzial: d.dzial && d.dzial !== 'kierownik' ? d.dzial : 'ur',
             linia: d.linia || '', maszyna: d.maszyna || '', wymagaj_zdjecia: true, wymagaj_notatki: true };
  }

  /* ---------------------------------------------------------------- D67: okno „Checklista”

     Właściciel 2026-10-14: „Uprość budowanie samych checklist, wydają się przekomplikowane”. Jedno okno: nazwa, kto
     (dział, linia, osoba), kiedy (codziennie, w wybrane dni albo ręcznie; zmiany) i pozycje — każda to godzina od startu
     zmiany i co zrobić; czynność, maszyna i wymagania (📷 📝 ▣) tylko, gdy potrzebne. → { bledy, kod, wartosc } do
     slownik.zapisany zlecenia_stale (jeden wpis z pozycjami). Te same zasady sprawdza hub (blad_pozycji). */
  const CZYNNOSCI_POZYCJI = [['', 'zwykła pozycja'], ['obsada', 'Raport obsady'], ['obchod', 'Obchód (skan QR)'],
    ['proba', 'Próba jakościowa'], ['bhp', 'Audyt BHP'], ['przekazanie', 'Przekazanie zmiany'], ['przeglad', 'Przegląd UR']];
  /* D72 (właściciel 2026-10-15: „Takie rzeczy jak raport obsady, obchód bhp itp to wszystko czynności, które zlecam.
     Wszystkie mają mieć jedną kategorię, a ja je opisuję (jeśli chcę inaczej niż jak są zapisane) i wybieram co
     wymagam”): przy tworzeniu nie ma typów czynności — są GOTOWE CZYNNOŚCI jako podpowiedzi nazwy z domyślnymi
     wymaganiami, które kierownik zmienia. Stare pozycje z `czynnosc` dalej się wyświetlają i zaliczają (D67). */
  const GOTOWE_CZYNNOSCI = [
    { nazwa: 'Raport obsady — ustaw ludzi na maszyny', notatka: true },
    { nazwa: 'Obchód BHP', zdjecie: true, notatka: true },
    { nazwa: 'Obchód linii', zdjecie: true },
    { nazwa: 'Próba jakościowa', notatka: true },
    { nazwa: 'Sprawdź ustawienia maszyn', zdjecie: true, notatka: true },
    { nazwa: 'Sprawdź jakość produktów', zdjecie: true, notatka: true },
    { nazwa: 'Przegląd UR', zdjecie: true, notatka: true },
    { nazwa: 'Sprzątanie stanowiska', zdjecie: true },
    { nazwa: 'Przekazanie zmiany', notatka: true },
  ];
  /* Podpowiedzi „Co zrobić”: gotowe czynności + tytuły zapisanych zleceń (bez powtórzeń, po polsku alfabetycznie). */
  function podpowiedziCzynnosci(slowniki) {
    const zapisane = Object.values((slowniki && slowniki.zlecenia_stale) || {})
      .filter(s => s && s.tytul && !(Array.isArray(s.pozycje) && s.pozycje.length))
      .map(s => ({ nazwa: s.tytul, opis: s.opis || '', zdjecie: s.wymagaj_zdjecia === true, notatka: s.wymagaj_notatki === true }));
    const wynik = new Map();
    for (const c of [...GOTOWE_CZYNNOSCI, ...zapisane]) if (!wynik.has(c.nazwa.toLowerCase())) wynik.set(c.nazwa.toLowerCase(), c);
    return [...wynik.values()].sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'));
  }
  function gotowaCzynnosc(nazwa, slowniki) {
    const n = String(nazwa || '').trim().toLowerCase();
    return n ? podpowiedziCzynnosci(slowniki).find(c => c.nazwa.toLowerCase() === n) || null : null;
  }
  function checklistaZFormularza(f, slowniki, istniejacyKod, autor) {
    // Stare wywołania (okno „Checklista” sprzed 2026-10-27) podają `nazwa` i nie mają terminu ani wymagań zlecenia.
    const nazwa = String(f.nazwa !== undefined ? f.nazwa : f.tytul || '').trim().replace(/\s+/g, ' ');
    return stalyZFormularza(Object.assign({ termin_rodzaj: 'koniec_zmiany', maszyna: '', pilne: false, co_min: '' }, f, { tytul: nazwa, checklista: true }),
                            slowniki, istniejacyKod, autor);
  }
  /* Checklista ze słownika → pola okna (to samo co zapisane zlecenie; `nazwa` dla starych wywołań). */
  function checklistaDoFormularza(s) {
    s = s || {};
    return Object.assign(stalyDoFormularza(s), { nazwa: s.tytul || '', checklista: true,
                                                 rodzaj: (s.harmonogram || {}).rodzaj || 'codziennie', aktywny: s.aktywny !== false });
  }
  /* Czas z pola datetime-local („2026-10-27T14:00” — czas zakładu) → ISO UTC; puste albo zły format → null. */
  function czasZPola(tekst) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(tekst || '');
    return m ? new Date(H().zLokalnego(+m[1], +m[2], +m[3], +m[4], +m[5])).toISOString() : null;
  }

  /* Edycja trwającego zlecenia albo checklisty (2026-10-27: „wszędzie powinno dać edytować zlecenie w pełni”): pola okna →
     dane `zlecenie.edytowane` (hub: scal; null czyści). Pozycje: id zostają (odhaczenia też), terminy i „od” istniejących
     pozycji zostają z wiersza (okno ich nie zmienia), nowa pozycja dostaje termin zlecenia. */
  function zlecenieEdytowane(f, d) {
    const bledy = [];
    const tytul = String(f.tytul || '').trim().replace(/\s+/g, ' ');
    if (!tytul) bledy.push('Napisz, co zrobić.');
    if (tytul.length > 200) bledy.push('Tytuł może mieć najwyżej 200 znaków.');
    const dane = { tytul, opis: String(f.opis || '').trim(), priorytet: f.pilne ? 'pilne' : 'normalny' };
    // Pole czasu nie zna sekund ani offsetu — niezmienione (undefined) zostawiamy hubowi, zmienione (także puste = czyści) idzie.
    const termin = f.termin === undefined ? undefined : f.termin ? czasZPola(f.termin) : null;
    const od = f.od === undefined ? undefined : f.od ? czasZPola(f.od) : null;
    if (f.termin && !termin) bledy.push('Termin: zła data.');
    if (f.od && !od) bledy.push('„Od kiedy”: zła data.');
    const tEf = termin === undefined ? (d && d.termin) : termin, oEf = od === undefined ? (d && d.od) : od;
    if (tEf && oEf && Date.parse(oEf) >= Date.parse(tEf)) bledy.push('„Od kiedy” musi być wcześniej niż termin.');
    if (termin !== undefined) dane.termin = termin;
    if (od !== undefined) dane.od = od;
    if (Array.isArray(f.pozycje) && f.checklista) {
      const pozycje = pozycjeZFormularza(f.pozycje, bledy, { instancja: true });
      if (!pozycje.length) bledy.push('Dodaj co najmniej jedną pozycję — co trzeba zrobić.');
      dane.pozycje = pozycje;
    } else {
      dane.wymagaj_zdjecia = !!f.wymagaj_zdjecia; dane.wymagaj_notatki = !!f.wymagaj_notatki;
      const m = [...new Set([].concat(f.maszyny || []).map(String).filter(Boolean))];
      dane.maszyny = m.length > 1 ? m.slice(0, 50) : null;
      dane.maszyna = m[0] || null;
      dane.wymagaj_skanu = !!f.wymagaj_skanu && m.length > 0;
    }
    return { bledy, dane };
  }

  /* D91 (właściciel 2026-11-19: „daj możliwość dołączania zdjęć do zlecanych zadań”): okno „Zmień” → pole `zdjecia`
     zlecenie.edytowane. stare — lista w zleceniu, zostaja — po ✕ w oknie, nowe — id właśnie dodanych plików.
     Wynik: { zdjecia } — PEŁNA lista (hub zastępuje) albo undefined, gdy nic się nie zmieniło (pola wtedy nie wysyłamy, więc
     edycja treści nie nadpisze zdjęć dołożonych w międzyczasie przy przekazaniu); bledy — ponad maks (domyślnie 8). */
  function zdjeciaEdycji(stare, zostaja, nowe, maks) {
    const limit = maks || 9;
    const s = [].concat(stare || []).filter(x => typeof x === 'string');
    const z = [].concat(zostaja || []).filter(x => s.includes(x));
    const lista = [...new Set(z.concat([].concat(nowe || []).filter(x => typeof x === 'string' && x)))];
    const bledy = lista.length > limit && lista.length > s.length ? [`Zadanie może mieć najwyżej ${limit} zdjęć — usuń któreś.`] : [];
    const bez = lista.length === s.length && lista.every((x, i) => x === s[i]);
    return { zdjecia: bez ? undefined : lista, bledy };
  }

  /* Zmieniony wzorzec (zapisane / checklista) → pozycje trwającego zlecenia z niego: istniejące id zostają z terminem i „od”
     tej instancji (odhaczenia też), nowe dostają terminy z minut od początku zlecenia (nie dalej niż jego termin). */
  function pozycjeDlaInstancji(wzorzecPozycje, d) {
    const stare = new Map(((d && d.pozycje) || []).filter(p => p && p.id).map(p => [p.id, p]));
    const start = d && d.czas_zlecenia ? d.czas_zlecenia : new Date().toISOString();
    return (wzorzecPozycje || []).filter(p => p && p.id).map(p => {
      const istniejaca = stare.get(p.id);
      const q = H().pozycjeWystapienia([p], start, d && d.termin)[0];
      if (istniejaca) {
        for (const k of ['termin', 'od']) { if (istniejaca[k]) q[k] = istniejaca[k]; else delete q[k]; }
      }
      return q;
    });
  }

  /* Poprawione trwające zlecenie → wzorzec, z którego powstało („zapisuje się to wszędzie”): treść, opis, priorytet i pozycje
     (id istniejących zostają z ich godzinami od startu zmiany; nowe pozycje bez godziny; usunięte znikają). */
  function wzorzecZInstancji(wzorzec, dane, autor) {
    const w = Object.assign({}, wzorzec, { tytul: dane.tytul, priorytet: dane.priorytet, autor });
    if (dane.opis) w.opis = dane.opis; else delete w.opis;
    if (Array.isArray(dane.pozycje)) {
      const stare = new Map(((wzorzec && wzorzec.pozycje) || []).map(p => [p.id, p]));
      w.pozycje = dane.pozycje.map(p => {
        const q = Object.assign({}, p);
        delete q.termin; delete q.od;
        const dawna = stare.get(p.id) || {};
        for (const k of ['minuty', 'od_minuty', 'z_kodu']) if (dawna[k] !== undefined) q[k] = dawna[k];
        return q;
      });
    } else {
      for (const k of ['wymagaj_zdjecia', 'wymagaj_notatki', 'wymagaj_skanu', 'maszyna', 'maszyny']) {
        if (dane[k] === null || dane[k] === false || dane[k] === undefined) delete w[k]; else w[k] = dane[k];
      }
    }
    return w;
  }

  /* Trwające zlecenia z danego wzorca (nowe, przyjęte) — do przepisania zmian z wzorca. */
  function instancjeWzorca(zlecenia, kod) {
    return (zlecenia || []).filter(z => z && (z.status === 'nowe' || z.status === 'przyjete') && z.dane && z.dane.stale === kod);
  }

  /* Zapisane zlecenie → pozycja checklisty (lista „➕ Z zapisanych…” — bez pisania drugi raz). */
  function pozycjaZZapisanego(z) {
    const m = parseInt(z && z.minuty, 10);
    const maszyny = z && Array.isArray(z.maszyny) && z.maszyny.length ? z.maszyny.slice() : (z && z.maszyna ? [z.maszyna] : []);
    return { z_kodu: (z && z.kod) || '', nazwa: (z && z.tytul) || '', opis: (z && z.opis) || '', godzina: m >= 0 && !isNaN(m) ? tekstZMinut(m) : '', maszyna: (z && z.maszyna) || '', maszyny,
             czynnosc: (z && z.czynnosc) || '', zdjecie: !!(z && z.zdjecie), notatka: !!(z && z.notatka), skan: !!(z && z.skan) };
  }


  /* Wspólne pola zadania w zapisanym zleceniu (tytul, opis, wymagania, maszyny) i w pozycji checklisty (nazwa, opis, ...) —
     właściciel 2026-10-27: „opisy zadań różnią się między checklistą a pojedynczymi zleceniami… edytuję w jednym miejscu, ma być
     wszędzie”. Pozycja dodana „Z zapisanych” pamięta kod zapisanego (z_kodu). Godzina i „od” zostają osobne (to część checklisty). */
  const nazwaPorownawcza = t => String(t || '').trim().replace(/\s+/g, ' ').toLowerCase();
  function wspolnePola(x) {
    const m = [...new Set([].concat(Array.isArray(x.maszyny) ? x.maszyny : [], x.maszyna ? [x.maszyna] : []).map(String).filter(Boolean))];
    return { nazwa: String(x.nazwa !== undefined ? x.nazwa : (x.tytul || '')).trim(), opis: String(x.opis || '').trim(),
             wymagaj_zdjecia: x.wymagaj_zdjecia === true, wymagaj_notatki: x.wymagaj_notatki === true, wymagaj_skanu: x.wymagaj_skanu === true, maszyny: m };
  }
  /* Co się zmieniło między starą a nową wersją (zapisanego albo pozycji): tylko te pola idą do drugiej strony. */
  function zmianyPowiazane(stare, nowe) {
    const a = wspolnePola(stare || {}), b = wspolnePola(nowe || {});
    const r = {};
    for (const k of Object.keys(b)) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) r[k] = b[k];
    return r;
  }
  /* Zmiany → kopia celu: jakoPozycja (nazwa, brak pola zamiast false) albo zapisane pojedyncze (tytul, jawne tak/nie). */
  function zastosujPowiazane(cel, zmiany, jakoPozycja) {
    const q = Object.assign({}, cel);
    const m = zmiany.maszyny !== undefined ? zmiany.maszyny : wspolnePola(cel).maszyny;
    if ('nazwa' in zmiany) q[jakoPozycja ? 'nazwa' : 'tytul'] = zmiany.nazwa;
    if ('opis' in zmiany) { if (zmiany.opis) q.opis = zmiany.opis; else delete q.opis; }
    if ('maszyny' in zmiany) {
      delete q.maszyna; delete q.maszyny;
      if (m.length > 1) { q.maszyny = m.slice(0, 50); if (!jakoPozycja) q.maszyna = m[0]; } else if (m.length === 1) q.maszyna = m[0];
    }
    for (const k of ['wymagaj_zdjecia', 'wymagaj_notatki', 'wymagaj_skanu']) {
      if (!(k in zmiany)) continue;
      const tak = k === 'wymagaj_skanu' ? zmiany[k] && m.length > 0 : zmiany[k];
      if (jakoPozycja && !tak) delete q[k]; else q[k] = !!tak;
    }
    if ('maszyny' in zmiany && !m.length) { if (jakoPozycja) delete q.wymagaj_skanu; else q.wymagaj_skanu = false; }
    return q;
  }

  /* Pozycje checklisty z zapisanych zleceń (właściciel 2026-10-13: „żebym nie musiał pisać tego samego wiele razy”):
     zapisane pojedyncze i stałe z „Zapisane i stałe” — bez pozycji innych checklist (to już są części checklist).
     pomin = kody, których nie pokazywać (np. pozycje edytowanej checklisty). Wiersze do listy wyboru, po tytule. */
  function zadaniaDoChecklisty(slowniki, pomin) {
    const bez = new Set(pomin || []);
    const maszyny = (slowniki && slowniki.maszyny) || {};
    return Object.entries((slowniki && slowniki.zlecenia_stale) || {})
      .filter(([kod, s]) => s && s.tytul && !s.checklista && !(Array.isArray(s.pozycje) && s.pozycje.length) && !bez.has(kod))
      .map(([kod, s]) => {
        const t = s.termin || {};
        const reczny = ((s.harmonogram || {}).rodzaj || 'reczny') === 'reczny';
        return { kod, tytul: s.tytul, opis: s.opis || '', maszyna: s.maszyna || '', maszyny: Array.isArray(s.maszyny) ? s.maszyny.slice() : [],
                 czynnosc: s.czynnosc || '', zdjecie: s.wymagaj_zdjecia === true,
                 notatka: s.wymagaj_notatki === true, skan: s.wymagaj_skanu === true && !!s.maszyna,
                 minuty: t.rodzaj === 'minuty' && t.minuty ? t.minuty : '',
                 opisWyboru: `${s.tytul}${s.maszyna ? ` · ${(maszyny[s.maszyna] || {}).nazwa || s.maszyna}` : ''} (${reczny ? 'ręczne' : 'powtarza się'})` };
      })
      .sort((a, b) => a.tytul.localeCompare(b.tytul, 'pl'));
  }

  // ================================================================ D56 (właściciel 2026-10-13)

  /* Próby jakościowe dla kierownika zakładu i administratora (Raporty → 🔬 Próby jakościowe): od najnowszej, z miejscem
     (maszyna ze skanu albo stanowisko), kto i skąd (Lider / KJ), sprawdzone, braki, % i wady. zrodlo: '' | 'lider' | 'kj'. */
  function listaProb({ proby, slowniki, pracownicy, od, zrodlo }) {
    const sl = slowniki || {};
    const wady = Object.assign({ inne: { nazwa: 'Brak / inna wada' } }, sl.katalog_wad || {});
    return (proby || []).filter(p => p && p.dane).map(p => {
      const d = p.dane;
      const czas = d.czas_rozpoczecia || p.utworzono || p.zmieniono;
      const qr = String(d.qr || '');
      const m = /^HALA:M:(.+)$/i.exec(qr);
      const maszyna = m ? m[1] : null;
      const miejsce = maszyna ? (((sl.maszyny || {})[maszyna] || {}).nazwa || maszyna)
        : d.stanowisko ? (((sl.stanowiska || {})[d.stanowisko] || {}).nazwa || d.stanowisko) : nazwaLinii(sl, d.linia || p.linia);
      const spr = Number(d.sprawdzone) || 0, br = Number(d.braki) || 0;
      return { id: p.id, czas, czasMs: Date.parse(czas), kiedy: `${H().dataGodzina(czas)}`, miejsce, maszyna,
               kto: nazwaPracownika(pracownicy, d.kontrolowal) || '—', zrodlo: d.zrodlo || '', zrodloNazwa: d.zrodlo === 'kj' ? 'KJ' : d.zrodlo === 'lider' ? 'Lider' : (d.zrodlo || ''),
               sprawdzone: spr, braki: br, proc: spr ? Math.round(br * 1000 / spr) / 10 : null,
               wady: (d.wady || []).filter(w => w && w.kod).map(w => `${(wady[w.kod] || {}).nazwa || w.kod} ${w.ilosc}`).join(', '),
               zdjecia: [].concat(d.zdjecia || []), wnioski: d.wnioski || '', dzialania: d.dzialania || '' };
    }).filter(w => !isNaN(w.czasMs) && (od === undefined || w.czasMs >= od) && (!zrodlo || w.zrodlo === zrodlo))
      .sort((a, b) => b.czasMs - a.czasMs);
  }

  /* Postęp zlecenia na liście Panelu (D56): ile kroków, zeskanowane maszyny „1/2”, zdjęcia — kierownik widzi na żywo. */
  /* Postęp zeskanowanych maszyn (właściciel 2026-10-27: „chcę widzieć postęp, np. 2/7 maszyn”): pozycja checklisty ze skanem
     kilku maszyn albo zlecenie z listą maszyn i skanem. Odhaczona pozycja liczy wszystkie swoje maszyny. null — nie dotyczy
     (bez skanu, obchód zalicza się innym skanem). Czysta funkcja — testy w widok-testy.js. */
  function maszynyPostepPozycji(d, p) {
    const m = H().maszynyPozycji(p);
    if (!(p && p.wymagaj_skanu === true && m.length) || p.czynnosc === 'obchod') return null;
    if (((d && d.wykonane) || {})[p.id] || ((d && d.pominiete) || {})[p.id]) return { gotowe: m.length, wszystkie: m.length };
    const sk = new Set(H().skanyPozycji(d, p.id));
    return { gotowe: m.filter(x => sk.has(x)).length, wszystkie: m.length };
  }
  /* Szczegóły jednej pozycji checklisty do okna przy odbiorze zlecenia: zdjęcia i notatki z odhaczenia oraz z kroków postępu
     przypiętych do pozycji (pole `pozycja`), kto i kiedy ją zamknął (autor i czas zdarzenia). Same dane, które hub już trzyma —
     nic nowego w zdarzeniach. autor spoza listy osób (hub, czynność zrobiona w aplikacji) → kto = null. Czysta funkcja. */
  function szczegolyPozycji(d, p, pracownicy) {
    const wpis = ((d && d.wykonane) || {})[p.id], pom = ((d && d.pominiete) || {})[p.id];
    const kroki = [].concat((d && d.postep) || []).filter(e => e && e.pozycja === p.id);
    const zapis = wpis || pom || null;
    const znany = zapis && (pracownicy || []).some(x => x.id === zapis.autor) ? nazwaPracownika(pracownicy, zapis.autor) : null;
    return {
      zdjecia: [...new Set([].concat((wpis && wpis.zdjecia) || [], ...kroki.map(e => e.zdjecia || [])).filter(Boolean))],
      notatka: [wpis && wpis.uwagi, ...kroki.map(e => e.uwagi)].filter(x => x && String(x).trim()).join('\n') || null,
      powod: (pom && pom.powod) || null,
      kto: znany, godz: zapis && zapis.czas ? godzina(zapis.czas) : null, data: zapis && zapis.czas ? dataKrotka(zapis.czas) : null,
      automat: !!(wpis && wpis.dowod && !znany),
    };
  }
  /* D87 (właściciel 2026-11-17, doprecyzowanie tego samego dnia): odbiór checklisty jest W KARCIE obchodu na Pulpicie („Checklista
     mistrza”, „Checklista lidera”/linia), nie w osobnej sekcji. Wiersze „do odbioru” tej karty: zlecenia-checklisty (z pozycjami)
     danego działu i linii, przypisane do bieżącej zmiany (tak samo jak H().checklistaZmiany — w tym „Nie mogę”, których karta nie
     liczy do postępu), które ta osoba może odebrać (lider UR i kierownik KJ — własny dział, R2/D82) albo które są już tylko do wglądu
     (D88: po końcu zmiany + karencji — bez przycisków, z napisem). dzial 'mistrz' = jedna kopia listy „każda linia osobno”
     (bezKopiiLiniiMistrza), linia pomijana; dzial 'produkcja' (lider) — linia karty. Te same wiersze co w Zlecenia → Do odbioru
     (zlecenia() z filtrem 'do-zamkniecia'), więc te same dowody i przyciski. Zmiana zlecenia jak H().zlecenieZmiany (wazne_do
     = koniec zmiany; bez niego — czas zlecenia w oknie zmiany). */
  function odbiorObchodu({ zlecenia: lista, zmiana, linia, dzial, slowniki, pracownicy, stale, teraz, ja, zlecenieId }) {
    if (!zmiana) return [];
    const dz = dzial || 'produkcja';
    const start = Date.parse(zmiana.od), koniec = Date.parse(zmiana.do);
    const naZmianie = d => {
      const wd = Date.parse(d.wazne_do), czas = Date.parse(d.czas_zlecenia);
      return !isNaN(wd) ? Math.abs(wd - koniec) < 60000 : (!isNaN(czas) && czas >= start && czas < koniec);
    };
    const baza = dz === 'mistrz' ? bezKopiiLiniiMistrza(lista) : (lista || []);
    const pasujace = baza.filter(z => {
      const d = (z && z.dane) || {};
      return d.dzial === dz && Array.isArray(d.pozycje) && d.pozycje.length > 0 && DO_ZAMKNIECIA.has(z.status)
        && !(d.linia && linia && d.linia !== linia) && naZmianie(d) && (!zlecenieId || z.id === zlecenieId);
    });
    return zlecenia({ zlecenia: pasujace, slowniki, pracownicy, stale, teraz, filtr: 'do-zamkniecia', ja })
      .filter(z => !z.czesc && z.prawoOdbioru && (z.moznaOdebrac || z.odbiorZakonczony));
  }

  /* Karty obchodów na Pulpicie — JEDNA KARTA NA KAŻDĄ CHECKLISTĘ (właściciel 2026-11-18): tytuł = nazwa checklisty (tytuł zlecenia z huba),
     pod nim podpis działu („Mistrz”, „Lider · Linia 1”, „Brygadzista SP”, „UR”, „KJ”). Kolejność: mistrz, lider (linie jak dotąd), brygadzista SP,
     UR, KJ; w obrębie działu wg najwcześniejszego terminu pozycji i nazwy. Linia lidera bez żadnej checklisty zostaje jedną kartą jak dawniej
     (migawka zmiany / szablon). Awarie i „Stoi” linii liczą się raz — na pierwszej karcie linii. Lider Utrzymania Ruchu i Kierownik Kontroli Jakości widzą z kart działów tylko swój. */
  /* 2026-11-24: + magazyn (D92) — bez niego aktywna checklista Magazyniera nie miała karty na Pulpicie. */
  // D104: zmiana, wg której liczy się karta działu — Magazyn ma własne zmiany (słownik `zmiany_magazyn`), reszta zmianę zakładu.
  const zmianaKarty = (zmiana, dzial, slowniki, teraz) => (H().zmianaDzialu && dzial && H().zmianyDzialu(slowniki, dzial)
    && H().zmianaDzialu(teraz === undefined ? Date.now() : teraz, slowniki, dzial)) || zmiana;
  const KOLEJNOSC_KART = ['mistrz', 'produkcja', 'brygadzista-sp', 'ur', 'kj', 'magazyn'];
  function obchodyKarty({ slowniki, pracownicy, zmianaLinii, zmiana, teraz, prog, awarie, stale, zlecenia, ja }) {
    if (!zmiana) return [];
    const liniowe = obchody({ slowniki, pracownicy, zmianaLinii, zmiana, teraz, prog, awarie, stale, zlecenia });
    const wiele = wieleLinii(slowniki);
    const role = (ja && ja.role) || [];
    const zakres = ja && H().dzialyKierownika ? H().dzialyKierownika(role, (stale && stale.dzialy) || []) : null;
    const podpisDzialu = new Map(DZIALY_OBCHODOW.map(([kod, , nazwa]) => [kod, nazwa]));
    const najwczesniej = z => Math.min(...((z.dane || {}).pozycje || []).map(p => Date.parse(p.termin)).filter(x => !isNaN(x)), Infinity);
    const sortuj = lista => lista.slice().sort((a, b) => (najwczesniej(a) - najwczesniej(b)) || String((a.dane || {}).tytul || '').localeCompare(String((b.dane || {}).tytul || ''), 'pl'));
    const maPozycje = z => { const d = (z && z.dane) || {}; return Array.isArray(d.pozycje) && d.pozycje.length > 0; };
    const karta = (z, dzial, kodLinii, podpis, baza) => {
      const zmDzialu = zmianaKarty(zmiana, dzial, slowniki, teraz);
      const lista = H().checklistaZmiany([z], kodLinii, zmDzialu, dzial);
      if (!lista.dane.pozycje.length) return null;
      // D104: karta działu z własnymi zmianami (Magazyn) mówi, wg której zmiany jest liczona: „Magazyn · Zmiana I 07:00–15:00”.
      if (zmDzialu && zmDzialu.dzial === dzial) podpis = `${podpis} · ${zmDzialu.nazwa} ${godzina(zmDzialu.od)}–${godzina(zmDzialu.do)}`;
      const k = H().kolorChecklisty(lista, teraz, prog);
      return Object.assign({}, baza || {}, {
        dzial, linia: kodLinii, zlecenieId: z.id, nazwa: podpis, podpis, klucz: `${dzial}/${kodLinii || '-'}/${z.id}`,
        naglowek: String((z.dane || {}).tytul || '').trim() || 'Zadanie cykliczne',
        kolor: k.kolor, zrobione: k.zrobione, wszystkie: k.wszystkie,
        wykonanie: wykonanieListy(lista, pracownicy),
        lider: nazwaPracownika(pracownicy, lista.zlecenia.map(x => (x.dane || {}).przyjal).find(Boolean)),
        najblizsza: k.najblizsza ? { nazwa: k.najblizsza.nazwa, godz: godzina(k.najblizsza.termin),
                                     zaMin: Math.max(0, Math.round((Date.parse(k.najblizsza.termin) - teraz) / MIN)) } : null,
        opoznione: k.opoznione.map(p => ({ nazwa: p.nazwa, godz: godzina(p.termin) })),
      });
    };
    const wynik = [];
    for (const dzial of KOLEJNOSC_KART) {
      if (dzial === 'produkcja') {
        for (const lin of liniowe) {
          const podpis = wiele ? `Lider Produkcji GK · ${lin.nazwa}` : 'Lider Produkcji GK';       // D92: nazwa funkcji „Lider Produkcji GK”
          const checklisty = sortuj((zlecenia || []).filter(z => ((z.dane || {}).dzial === 'produkcja') && maPozycje(z)
            && H().checklistaZmiany([z], lin.linia, zmiana, 'produkcja').zlecenia.length > 0));
          const karty = checklisty.map((z, i) => karta(z, 'produkcja', lin.linia, podpis,
            Object.assign({}, lin, i === 0 ? {} : { awarie: 0, zatrzymania: 0 }))).filter(Boolean);
          if (karty.length) wynik.push(...karty);
          else wynik.push(Object.assign({}, lin, { dzial: 'produkcja', zlecenieId: null, podpis, naglowek: wiele ? lin.nazwa : 'Obchód' }));
        }
        continue;
      }
      if (zakres && zakres.length && !zakres.includes(dzial)) continue;
      const baza = dzial === 'mistrz' ? bezKopiiLiniiMistrza(zlecenia) : (zlecenia || []);
      for (const z of sortuj(baza.filter(x => ((x.dane || {}).dzial === dzial) && maPozycje(x)))) {
        const k = karta(z, dzial, null, podpisDzialu.get(dzial) || dzial, { awarie: 0, zatrzymania: 0 });
        if (k) wynik.push(k);
      }
    }
    return wynik;
  }

  /* Podgląd WSZYSTKICH pozycji checklisty w karcie obchodu PRZED oddaniem (właściciel 2026-11-18, zrzut z produkcji: karta pokazywała
     tylko postęp i „+N więcej”, a notatek i zdjęć zrobionych pozycji nie dało się obejrzeć, dopóki lider nie oddał listy). Te same
     wiersze co odbiorObchodu (zlecenie → pozycje z `szczegoly`: kto, kiedy, notatka, zdjęcia, powód pominięcia), ale checklisty
     jeszcze OTWARTE (nowe/przyjęte/rozdzielone) bieżącej zmiany; oddane są w „Do odbioru”. Pozycja czekająca po swoim terminie ma
     `spozniona`. Uprawnienia jak wgląd w dowody (prawoOdbioru: kierownik zakładu, admin, lider UR i kierownik KJ swój dział). Tylko odczyt. */
  /* Filtr pozycji w rozwiniętej karcie obchodu (właściciel 2026-11-18): Wszystkie / Do zrobienia (czeka, jeszcze w terminie) / Spóźnione
     (czeka po terminie) / Zrobione / Pominięte. Czysta funkcja — p to pozycja z W.pozycjeObchodu. */
  const FILTRY_POZYCJI = [['wszystkie', 'Wszystkie'], ['do-zrobienia', 'Do zrobienia'], ['spoznione', 'Spóźnione'], ['zrobione', 'Zrobione'], ['pominiete', 'Pominięte']];
  function pozycjaPasujeDoFiltru(p, kod) {
    switch (kod) {
      case 'do-zrobienia': return p.stan === 'czeka' && !p.spozniona;
      case 'spoznione': return p.stan === 'czeka' && !!p.spozniona;
      case 'zrobione': return p.stan === 'wykonana';
      case 'pominiete': return p.stan === 'pominieta';
      default: return true;
    }
  }
  function pozycjeObchodu({ zlecenia: lista, zmiana, linia, dzial, slowniki, pracownicy, stale, teraz, ja, zlecenieId }) {
    if (!zmiana) return [];
    const dz = dzial || 'produkcja';
    const start = Date.parse(zmiana.od), koniec = Date.parse(zmiana.do), nowMs = teraz === undefined ? Date.now() : teraz;
    const naZmianie = d => {
      const wd = Date.parse(d.wazne_do), czas = Date.parse(d.czas_zlecenia);
      return !isNaN(wd) ? Math.abs(wd - koniec) < 60000 : (!isNaN(czas) && czas >= start && czas < koniec);
    };
    const baza = dz === 'mistrz' ? bezKopiiLiniiMistrza(lista) : (lista || []);
    const pasujace = baza.filter(z => {
      const d = (z && z.dane) || {};
      return d.dzial === dz && Array.isArray(d.pozycje) && d.pozycje.length > 0 && OTWARTE.has(z.status)
        && !(d.linia && linia && d.linia !== linia) && naZmianie(d) && (!zlecenieId || z.id === zlecenieId);
    });
    return zlecenia({ zlecenia: pasujace, slowniki, pracownicy, stale, teraz, filtr: 'wszystkie', ja })
      .filter(z => !z.czesc && z.prawoWgladu && z.pozycje.length)
      .map(z => Object.assign({}, z, { pozycje: z.pozycje.map(p => Object.assign({}, p, { spozniona: p.stan === 'czeka' && p.terminMs !== null && p.terminMs < nowMs })) }));
  }

  /* Karencja na Pulpicie (właściciel 2026-11-17): przez karencję D88 (15 min po końcu zmiany) obok kart bieżącej zmiany stoją karty
     POPRZEDNIEJ zmiany z odbiorem — po karencji znikają (serwer odrzuca odbiór i zatwierdza sam). Zwraca { zmiana (poprzednia),
     koniecMs (koniec zmiany + karencja), minut (ile jeszcze, zaokrąglone w górę), napis } albo null, gdy karencja minęła / nie ma
     poprzedniej zmiany. Poprzednia = zmiana, która kończy się o początku bieżącej (H().zmianaDla minutę wcześniej). */
  function zmianaWKarencji({ zmiana, slowniki, stale, teraz, dzial }) {
    if (!zmiana) return null;
    const start = Date.parse(zmiana.od), now = teraz === undefined ? Date.now() : teraz;
    if (isNaN(start)) return null;
    const koniecMs = start + H().karencjaOdbioru(stale) * 60000;
    if (now >= koniecMs) return null;
    // D104: dział z własnymi zmianami (Magazyn) — poprzednia zmiana z jego godzin (id z dopiskiem „@dział”, jak zmiana bieżąca).
    const poprz = dzial && H().zmianaDzialu && H().zmianyDzialu(slowniki, dzial) ? H().zmianaDzialu(start - 60000, slowniki, dzial)
      : H().zmianaDla(start - 60000, zmianySl(slowniki), planSl(slowniki));
    if (!poprz || poprz.id === zmiana.id) return null;
    const minut = Math.max(1, Math.ceil((koniecMs - now) / MIN));
    return { zmiana: poprz, koniecMs, minut, napis: `${poprz.nazwa || 'Zmiana ' + poprz.nr} — jeszcze ${minut} min na odbiór` };
  }

  /* D87: czy po odebraniu pozycji zlecenie ma się zamknąć samo — wszystkie pozycje odebrane, zlecenie nadal „wykonane”.
     Klient wysyła zlecenie.zamkniete zaraz po ostatniej pozycji (hub ma siatkę bezpieczeństwa — porzadkuj_odebrane). */
  function czyZamknacPoOdbiorze(zlecenie) {
    const d = (zlecenie && zlecenie.dane) || {};
    return !!zlecenie && zlecenie.status === 'wykonane' && H().odbiorPozycji(d).pelne;
  }

  function maszynyPostepZlecenia(d) {
    d = d || {};
    if (Array.isArray(d.pozycje) && d.pozycje.length) {
      let gotowe = 0, wszystkie = 0;
      for (const p of d.pozycje) { const x = maszynyPostepPozycji(d, p); if (x) { gotowe += x.gotowe; wszystkie += x.wszystkie; } }
      return wszystkie > 1 ? { gotowe, wszystkie, proc: Math.round(gotowe * 100 / wszystkie) } : null;
    }
    const m = Array.isArray(d.maszyny) && d.maszyny.length ? d.maszyny.map(String) : (d.maszyna ? [String(d.maszyna)] : []);
    if (d.wymagaj_skanu !== true || m.length < 2) return null;
    const sk = new Set([...[].concat(d.postep || []).map(e => e && e.skan), d.skan_maszyny].filter(Boolean).map(x => String(x).trim()));
    const gotowe = m.filter(x => sk.has(x)).length;
    return { gotowe, wszystkie: m.length, proc: Math.round(gotowe * 100 / m.length) };
  }

  function postepZlecenia(d) {
    const p = [].concat((d && d.postep) || []).filter(e => e && typeof e === 'object');
    if (!p.length) return null;
    const maszyny = Array.isArray(d.maszyny) && d.maszyny.length ? d.maszyny : (d.maszyna ? [d.maszyna] : []);
    const skany = new Set(p.map(e => e.skan).filter(Boolean));
    const zdjecia = p.reduce((n, e) => n + [].concat(e.zdjecia || []).length, 0);
    const czesci = [`${p.length} ${p.length === 1 ? 'krok' : p.length < 5 ? 'kroki' : 'kroków'}`];
    if (maszyny.length && skany.size) czesci.push(`skan ${maszyny.filter(m => skany.has(m)).length}/${maszyny.length}`);
    if (zdjecia) czesci.push(`zdjęcia: ${zdjecia}`);
    if (p.some(e => e.uwagi)) czesci.push('notatka');
    const ost = p[p.length - 1];
    return { opis: czesci.join(' · '), ostatni: godzina(ost.czas), zdjecia: p.flatMap(e => [].concat(e.zdjecia || [])),
             notatki: p.filter(e => e.uwagi).map(e => e.uwagi) };
  }

  // ---- RCP (rejestracja czasu pracy): co pokazać w zakładce RCP. Godziny liczy serwer (gk_rcp.py), tu tylko opis dla człowieka.
  const RCP_UWAGI = { brak_wyjscia: 'Brak wyjścia', wyjscie_bez_wejscia: 'Wyjście bez wejścia', podwojne_wejscie: 'Podwójne wejście',
                      za_dluga_doba: 'Doba dłuższa niż 13 h',
                      poza_grafikiem: 'Poza grafikiem', brak_odbic_w_grafiku: 'Brak odbić w grafiku' };
  const RCP_FILTRY = [['do_zatwierdzenia', 'Do zatwierdzenia'], ['z_uwagami', 'Z uwagami'], ['spoznienia', 'Spóźnienia'], ['zatwierdzone', 'Zatwierdzone'], ['nieobecnosci', 'Nieobecności'], ['wszystkie', 'Wszystkie']];
  const rcpUwaga = kod => RCP_UWAGI[kod] || String(kod);
  /* Minuty → „8:05” (godziny:minuty, jak na kartach czasu); brak liczby → kreska. */
  function rcpCzas(min) {
    if (typeof min !== 'number' || !isFinite(min) || min < 0) return '—';
    return `${Math.floor(min / 60)}:${String(Math.round(min) % 60).padStart(2, '0')}`;
  }
  /* „06:53–14:04” z listy odbić dnia (kolejno wejście, wyjście); wejście bez wyjścia kończy się znakiem zapytania. */
  function rcpPrzedzialy(odbicia) {
    const wynik = [];
    let otwarte = null;
    for (const o of (odbicia || []).slice().sort((a, b) => String(a.czas).localeCompare(String(b.czas)))) {
      if (o.rodzaj === 'wejscie') { if (otwarte !== null) wynik.push(`${otwarte}–?`); otwarte = godzina(o.czas); }
      else if (otwarte !== null) { wynik.push(`${otwarte}–${godzina(o.czas)}`); otwarte = null; }
      else wynik.push(`?–${godzina(o.czas)}`);
    }
    if (otwarte !== null) wynik.push(`${otwarte}–?`);
    return wynik.join(', ');
  }
  /* Nieobecności z „Urlopów” (właściciel 2026-12-12): `nieobecnosci` — nowe pole z GET dni ({pracownik, nazwa, dzien, opis}, dni robocze).
     Zwraca listę dni jak z serwera, tylko uzupełnioną: dzień z odbiciami dostaje `nieobecnosc` (plakietka), dzień bez odbić staje się
     wierszem samej nieobecności (`sama_nieobecnosc` — nie jest „do zatwierdzenia” ani „z uwagami”), a uwaga „Brak odbić w grafiku”
     w dniu z nieobecnością znika. Dane z serwera zostają nietknięte (kopie); bez pola z serwera — ta sama lista. Sam odczyt. */
  /* Rodzaj nieobecności na plakietce. „Urlopy” nie mają pola rodzaju — jest tylko tekst uwag: wniosek z terminala RCP wpisuje tam
     „Wniosek z terminala RCP (Wypoczynkowy)”, a zwolnienie lekarskie ludzie wpisują jako „L4”. Czego nie da się rozpoznać, to „Urlop”. */
  /* 14.12 (właściciel, jak iMAG): rodzaje urlopów i nieobecności — pole `rodzaj` wpisu w Urlopach (8 rodzajów z iMAG + L4). Wpis bez
     rodzaju (sprzed 14.12) — jak dotąd z uwag. Kody = gk_rcp_baza.RODZAJE_URLOPU. */
  const RODZAJE_URLOPU = [['wypoczynkowy', 'Urlop wypoczynkowy'], ['chorobowy', 'Urlop chorobowy'], ['okolicznosciowy', 'Urlop okolicznościowy'],
    ['na_zadanie', 'Urlop na żądanie'], ['bezplatny', 'Urlop bezpłatny'], ['macierzynski', 'Urlop macierzyński'], ['ojcowski', 'Urlop ojcowski'],
    ['wychowawczy', 'Urlop wychowawczy'], ['l4', 'L4 (zwolnienie lekarskie)']];
  const nazwaRodzajuUrlopu = kod => ((RODZAJE_URLOPU.find(([k]) => k === kod) || [])[1] || '');
  function rcpRodzajNieobecnosci(opis, rodzaj) {
    if (rodzaj && nazwaRodzajuUrlopu(rodzaj)) return rodzaj === 'l4' ? 'L4' : nazwaRodzajuUrlopu(rodzaj);
    const t = String(opis || '').trim();
    const w = /^Wniosek z terminala RCP \((Wypoczynkowy|Na żądanie)\)/.exec(t);
    if (w) return 'Urlop ' + w[1].toLowerCase();
    if (/^(l-?4\b|zwolnienie|chorob)/i.test(t)) return 'L4';
    return 'Urlop';
  }
  function rcpZNieobecnosciami(dni, nieobecnosci) {
    const nb = new Map((nieobecnosci || []).map(n => [`${n.pracownik}|${n.dzien}`, n]));
    if (!nb.size) return dni || [];
    const wynik = (dni || []).map(d => {
      const n = nb.get(`${d.pracownik}|${d.dzien}`);
      if (!n) return d;
      nb.delete(`${d.pracownik}|${d.dzien}`);
      const anomalie = (d.anomalie || []).filter(a => a !== 'brak_odbic_w_grafiku');
      return Object.assign({}, d, { anomalie, nieobecnosc: { opis: n.opis || '', rodzaj: n.rodzaj || '' }, sama_nieobecnosc: !(d.odbicia || []).length && !anomalie.length && !d.zatwierdzono });
    });
    for (const n of nb.values()) wynik.push({ pracownik: n.pracownik, nazwa: n.nazwa || n.pracownik, dzien: n.dzien, odbicia: [], anomalie: [], czas_pracy_min: 0,
                                              nieobecnosc: { opis: n.opis || '', rodzaj: n.rodzaj || '' }, sama_nieobecnosc: true });
    return wynik;
  }
  function rcpStatus(d) { return d.sama_nieobecnosc ? 'nieobecnosc' : d.zatwierdzono ? 'zatwierdzony' : (d.w_trakcie ? 'w_pracy' : (d.anomalie && d.anomalie.length ? 'uwagi' : 'do_zatwierdzenia')); }
  function rcpLiczby(dni) {
    const l = { doZatwierdzenia: 0, zUwagami: 0, zatwierdzone: 0, wPracy: 0, spoznienia: 0, nieobecnosci: 0, razem: (dni || []).length };
    for (const d of dni || []) { const s = rcpStatus(d); if (d.nieobecnosc) l.nieobecnosci++; if (s === 'nieobecnosc') continue; if (d.spoznienie_min > 0) l.spoznienia++; if (s === 'zatwierdzony') l.zatwierdzone++; else if (s === 'uwagi') l.zUwagami++; else if (s === 'w_pracy') l.wPracy++; else l.doZatwierdzenia++; }
    return l;
  }
  /* Wiersze tabeli „Dni”: filtr (RCP_FILTRY) + szukaj po nazwisku; najnowsze dni na górze, w dniu alfabetycznie. */
  function rcpWiersze(dni, opcje) {
    const { filtr, szukaj } = opcje || {};
    const q = String(szukaj || '').trim().toLowerCase();
    return (dni || []).filter(d => {
      const s = rcpStatus(d);
      if (q && !String(d.nazwa || '').toLowerCase().includes(q)) return false;
      return !filtr || filtr === 'wszystkie' || (filtr === 'do_zatwierdzenia' && s === 'do_zatwierdzenia')
        || (filtr === 'z_uwagami' && s === 'uwagi') || (filtr === 'spoznienia' && d.spoznienie_min > 0) || (filtr === 'zatwierdzone' && s === 'zatwierdzony') || (filtr === 'nieobecnosci' && !!d.nieobecnosc);
    }).map(d => ({
      klucz: `${d.pracownik}|${d.dzien}`, pracownik: d.pracownik, nazwa: d.nazwa, dzien: d.dzien,
      dzienOpis: String(d.dzien).split('-').reverse().join('.'),
      godziny: rcpPrzedzialy(d.odbicia), czas: d.sama_nieobecnosc ? '' : rcpCzas(d.czas_pracy_min),
      // 12.12: nieobecność z „Urlopów” — plakietka „Urlop” i uwagi wpisu (np. „L4”); Urlopy nie mają osobnego pola rodzaju.
      nieobecnosc: d.nieobecnosc ? rcpRodzajNieobecnosci(d.nieobecnosc.opis, d.nieobecnosc.rodzaj) : '', nieobecnoscOpis: (d.nieobecnosc && d.nieobecnosc.opis) || '',
      ponadNorme: (d.nad50_min || 0) + (d.nad_nocne_min || 0) > 0 ? rcpCzas((d.nad50_min || 0) + (d.nad_nocne_min || 0)) : '',
      dzienWolny: d.dzien_wolny || '', wDzienWolny: d.nad100_min ? rcpCzas(d.nad100_min) : '', nad50: d.nad50_min ? rcpCzas(d.nad50_min) : '', nad100: d.nad100_min ? rcpCzas(d.nad100_min) : '',
      nadNocne: d.nad_nocne_min ? rcpCzas(d.nad_nocne_min) : '', nocne: d.godziny_nocne_min ? rcpCzas(d.godziny_nocne_min) : '',
      // 14.12 (właściciel, jak iMAG): nadgodziny dla płac — 50 % wpisane ręcznie przy dniu, 100 % sobota (w dół do pełnej godziny), niedziela,
      // święto, dzień wolny firmy. Liczy serwer (n50_min, n100_min); starszy serwer bez pól — puste.
      n50: d.n50_min ? rcpCzas(d.n50_min) : '', n100: d.n100_min ? rcpCzas(d.n100_min) : '', n50Min: d.n50_min || 0,
      nadgodzinyReczne: d.nadgodziny_reczne || null, spolka: d.spolka || '', zmianaNazwa: d.zmiana_nazwa || '',
      uwagi: (d.anomalie || []).map(rcpUwaga), status: rcpStatus(d), spoznienie: d.spoznienie_min > 0 ? d.spoznienie_min : 0,
      zmiana: d.zmiana_wynik || d.zmiana || '', zatwierdzil: d.zatwierdzono ? d.zatwierdzono.kto : '',
      // R9 (właściciel 5.12): przy „Brak odbić w grafiku” serwer opisuje wejście po północy następnego dnia (zmiana III) — sam opis, daty bez zmian.
      poPolnocy: (d.po_polnocy && d.po_polnocy.opis) || '',
      // 10.12 (właściciel): kadra (zatwierdza tylko Menedżer) i odniesienie do godzin biura u osób bez zmian — szara informacja, nie spóźnienie.
      kadra: !!d.kadra, biuro: rcpBiuroOpis(d.biuro),
      odbicia: (d.odbicia || []).slice().sort((a, b) => String(a.czas).localeCompare(String(b.czas))),
    })).sort((a, b) => b.dzien.localeCompare(a.dzien) || a.nazwa.localeCompare(b.nazwa, 'pl'));
  }
  /* Co pokazać przy wierszu dnia (przegląd 5.12, R5 — decyzja właściciela): nikt nie zatwierdza ani nie poprawia WŁASNEGO czasu pracy
     (serwer i tak odmawia 403), więc przy własnym wierszu zalogowanej osoby nie ma Zatwierdź / Wycofaj / korekty / Anuluj odbicie,
     tylko napis, kto to robi. Cudze wiersze jak dotąd; Prezes (podgląd) bez przycisków i bez napisu. `w` — wiersz z rcpWiersze. */
  /* 10.12 (właściciel): czas kadry kierowniczej (Kierownik zakładu, Menedżer, Szef Sprzedaży — `w.kadra` z serwera) zatwierdza i poprawia
     TYLKO Menedżer (`menedzer` — zalogowany ma rolę admin); Kierownik zakładu widzi te dni bez przycisków. Własnego dnia nikt nie zatwierdza
     ani nie poprawia — oprócz Menedżera (decyzje 10.12: zatwierdza, wycofuje i poprawia własny dzień; ślad w ewidencji i dzienniku huba).
     Serwer odmawia tak samo (403). */
  const RCP_WLASNY_CZAS = 'Twój czas zatwierdza Menedżer.';
  const RCP_CZAS_KADRY = 'Czas kadry zatwierdza Menedżer.';
  function rcpAkcjeDnia(w, opcje) {
    const { ja, podglad, menedzer } = opcje || {};
    const nic = { wlasny: false, napis: '', zatwierdz: '', glowny: false, wycofaj: false, korekta: false, anuluj: false, zablokowany: false };
    if (podglad) return nic;
    const wlasny = !!ja && w.pracownik === ja;
    if (wlasny && !menedzer) return Object.assign(nic, { wlasny: true, napis: RCP_WLASNY_CZAS });
    if (w.kadra && !menedzer) return Object.assign(nic, { napis: RCP_CZAS_KADRY });
    const zat = w.status === 'zatwierdzony', wPracy = w.status === 'w_pracy';
    const uwagi = (w.uwagi || []).length > 0;
    return Object.assign(nic, {
      wlasny, wycofaj: zat, korekta: !zat, anuluj: !zat, zablokowany: zat,
      zatwierdz: zat || wPracy || !(w.odbicia || []).length ? '' : (uwagi ? 'Zatwierdź mimo uwag' : 'Zatwierdź'), glowny: !uwagi,
    });
  }
  /* 10.12 (właściciel): osoby bez zmian (biuro, kierowcy, kadra) — odniesienie do godzin biura jako informacja: {od, do, wejscie_po_min,
     wyjscie_przed_min} z serwera → ['wejście po 8:00 (+15 min)', 'wyjście przed 16:00 (−60 min)']; w normie albo brak → []. */
  function rcpBiuroOpis(b) {
    if (!b) return [];
    const g = t => String(t || '').replace(/^0(\d)/, '$1');
    const wynik = [];
    if (b.wejscie_po_min > 0) wynik.push(`wejście po ${g(b.od)} (+${b.wejscie_po_min} min)`);
    if (b.wyjscie_przed_min > 0) wynik.push(`wyjście przed ${g(b.do)} (−${b.wyjscie_przed_min} min)`);
    return wynik;
  }
  /* RCP → „Dziś” (właściciel 2026-12-10): odpowiedź GET /api/v1/panel/rcp/dzis → grupy do pokazania. Osoba: nazwa, godziny (wejście–wyjście),
     dziś i miesiąc (h:mm), odniesienie („8:00–16:00” albo „zmiana I”), szare uwagi biura, spóźnienie tylko u zmianowych.
     Odbicia: godzina, nazwa, wejście/wyjście, skąd (terminal i jego nazwa albo „ręcznie: powód”). */
  function rcpDzis(d) {
    const osoby = (d && d.osoby) || [];
    const g = t => String(t || '').replace(/^0(\d)/, '$1');
    const wiersz = o => ({
      id: o.id, nazwa: o.nazwa, stan: o.stan, bezZmian: !!o.bez_zmian,
      odniesienie: o.bez_zmian ? `${g((o.godziny || {}).od)}–${g((o.godziny || {}).do)}` : (o.zmiana ? `zmiana ${o.zmiana}` : ''),
      wejscie: o.wejscie ? godzina(o.wejscie) : '', wyjscie: o.wyjscie ? godzina(o.wyjscie) : '', start: o.start ? godzina(o.start) : '',
      dzis: o.czas_min > 0 ? rcpCzas(o.czas_min) : '', miesiac: rcpCzas(o.miesiac_min || 0),
      spoznienie: !o.bez_zmian && o.spoznienie_min > 0 ? o.spoznienie_min : 0, uwagi: rcpBiuroOpis(o.biuro),
    });
    const grupa = stan => osoby.filter(o => o.stan === stan).map(wiersz);
    return {
      wPracy: grupa('w_pracy'), wyszli: grupa('wyszedl'), brakuje: grupa('brak'), pozniej: grupa('pozniej'),
      odbicia: ((d && d.odbicia) || []).map(o => ({
        id: o.id, godzina: godzina(o.czas), nazwa: o.nazwa, rodzaj: o.rodzaj === 'wyjscie' ? 'Wyjście' : 'Wejście',
        skad: o.zrodlo === 'korekta' ? `ręcznie${o.powod ? ': ' + o.powod : ''}` : `czytnik${o.urzadzenie ? ' · ' + o.urzadzenie : ''}${o.kto ? ' · zalogowany: ' + o.kto : ''}`,
      })),
      godzinyBiura: d && d.godziny_biura ? `${g(d.godziny_biura.od)}–${g(d.godziny_biura.do)}` : '',
    };
  }
  /* RCP → Dziś, „Tryb czytnika” (właściciel 2026-12-10): czytnik USB udaje klawiaturę — wpisuje cyfry karty szybko (jak w terminal.html:
     odczyt kończy Enter albo RCP_CZYTNIK_CISZA_MS ciszy, najmniej RCP_CZYTNIK_MIN_CYFR cyfr). W Panelu człowiek też pisze cyfry, więc liczą się
     tylko cyfry wpisane szybciej niż RCP_CZYTNIK_ODSTEP_MS jedna po drugiej (wolniejsza cyfra zaczyna odczyt od nowa). Czysta funkcja:
     (stan, klawisz, ms) → { stan, odczyt }; odczyt = numer karty albo ''. Koniec przez ciszę — rcpCzytnikKoniec(stan). */
  const RCP_CZYTNIK_CISZA_MS = 200, RCP_CZYTNIK_MIN_CYFR = 4, RCP_CZYTNIK_ODSTEP_MS = 80;
  function rcpCzytnikKrok(stan, klawisz, ms) {
    const s = stan || { bufor: '', ostatni: 0 };
    if (klawisz === 'Enter') {
      const odczyt = s.bufor.length >= RCP_CZYTNIK_MIN_CYFR ? s.bufor : '';
      return { stan: { bufor: '', ostatni: 0 }, odczyt };
    }
    if (/^[0-9]$/.test(klawisz)) {
      const dalej = s.bufor && ms - s.ostatni < RCP_CZYTNIK_ODSTEP_MS;
      return { stan: { bufor: (dalej ? s.bufor : '') + klawisz, ostatni: ms }, odczyt: '' };
    }
    return { stan: { bufor: '', ostatni: 0 }, odczyt: '' };
  }
  function rcpCzytnikKoniec(stan) {
    const b = (stan && stan.bufor) || '';
    return b.length >= RCP_CZYTNIK_MIN_CYFR ? b : '';
  }
  /* Odpowiedź POST odbicie-biuro → potwierdzenie na ekranie: „Adam Malinowski — Wejście 08:05”, spóźnienie (zmianowi), powtórka. */
  function rcpOdbicieOpis(w) {
    if (!w) return null;
    const rodzaj = w.rodzaj === 'wyjscie' ? 'Wyjście' : 'Wejście';
    return {
      nazwa: w.nazwa || w.pracownik || '', rodzaj, godzina: w.czas_lokalny || godzina(w.czas),
      dodatkowo: w.powtorzone ? 'Już zapisane przed chwilą — drugi raz nie liczymy.'
        : (w.spoznienie_min > 0 ? `Spóźnienie ${w.spoznienie_min} min` : (w.uwaga === 'poprzednie_bez_wyjscia' ? 'Poprzednie wejście bez wyjścia — uzupełnij je w Dniach.' : '')),
      powtorzone: !!w.powtorzone,
    };
  }
  /* Własne godziny pracy osoby (właściciel 2026-11-30): {od: '07:00', do: '15:00'} → „7:00–15:00”; brak → ''. */
  function rcpGodzinyOpis(g) {
    if (!g || !g.od || !g.do) return '';
    const krotko = t => String(t).replace(/^0(\d)/, '$1');
    return `${krotko(g.od)}–${krotko(g.do)}`;
  }
  /* Lista osób z własnymi godzinami ({pracownik: {od, do}} z serwera) po nazwie; osoby bez konta w Panelu — po identyfikatorze. */
  function rcpGodzinyLista(godziny, osoby) {
    const nazwy = new Map((osoby || []).map(p => [p.id, p.nazwa]));
    return Object.entries(godziny || {}).map(([id, g]) => ({ id, nazwa: nazwy.get(id) || id, opis: rcpGodzinyOpis(g) }))
      .sort((a, b) => String(a.nazwa).localeCompare(String(b.nazwa), 'pl'));
  }
  /* „Kto jest kim” (Role i uprawnienia, okno osoby): nazwa roli stoi już w lewej kolumnie, a opis z kontraktu zaczyna się od niej
     („Prezes: tylko Panel…”, „Pracownik produkcji (D97): …”) — audyt 7/8.12: bez powtórzenia i bez kodu decyzji, pierwsza litera wielka.
     Opis bez takiego przedrostka zostaje bez zmian. */
  function opisBezNazwy(opis, nazwa) {
    const s = String(opis || '');
    const i = s.indexOf(': ');
    if (i <= 0 || s.slice(0, i).split(' (')[0] !== nazwa) return s;
    const reszta = s.slice(i + 2);
    return reszta.charAt(0).toUpperCase() + reszta.slice(1);
  }
  /* Kolor liczby kafelka „Zlecenia wykonane” (Wskaźniki; STYL-GK §1c): zielony tylko przy dobrym wyniku — te same progi co
     „Wykonane” w Wynikach (wyniki.js): ≥ 80 % zielony, 50–79 % zwykła liczba, < 50 % czerwony, brak zleceń szary. Audyt 7/8.12:
     było zielone przy każdym zleceniu, także 0/10. */
  function klasaWykonanych(wykonane, zlecone) {
    if (!zlecone) return 'zero';
    const proc = Math.round(wykonane * 100 / zlecone);
    return proc >= 80 ? 'dobrze' : proc >= 50 ? '' : 'pilne';
  }
  /* Domyślny okres zakładki: ostatnie 7 dni włącznie z dziś (dni zakładu). */
  function rcpOkres(teraz) {
    const ms = typeof teraz === 'number' ? teraz : Date.parse(teraz);
    return { od: dzienZakladu(ms - 6 * 86400000), do: dzienZakladu(ms) };
  }
  /* RCP komplet (12.12, porównanie z programami RCP): gotowe okresy nad listą dni i zestawieniem — zamknięcie miesiąca bez wpisywania dat.
     Dni zakładu „RRRR-MM-DD”; poprzedni miesiąc cały, bieżący od 1. do dziś. */
  function rcpOkresy(teraz) {
    const ms = typeof teraz === 'number' ? teraz : Date.parse(teraz);
    const dzis = dzienZakladu(ms);
    const [rok, mies] = dzis.split('-').map(Number);
    const dwa = n => String(n).padStart(2, '0');
    const pRok = mies === 1 ? rok - 1 : rok, pMies = mies === 1 ? 12 : mies - 1;
    const ostatni = new Date(Date.UTC(rok, mies - 1, 0)).getUTCDate();          // dzień 0 bieżącego miesiąca = ostatni dzień poprzedniego
    return [{ kod: 'tydzien', nazwa: 'Ostatnie 7 dni', od: dzienZakladu(ms - 6 * 86400000), do: dzis },
            { kod: 'miesiac', nazwa: 'Ten miesiąc', od: `${rok}-${dwa(mies)}-01`, do: dzis },
            { kod: 'poprzedni', nazwa: 'Poprzedni miesiąc', od: `${pRok}-${dwa(pMies)}-01`, do: `${pRok}-${dwa(pMies)}-${dwa(ostatni)}` }];
  }
  /* RCP → „Zestawienie”: jeden wiersz na osobę za wybrany okres (odpowiednik „raportu czasu pracy” z programów RCP). Sumujemy wyłącznie
     liczby, które serwer policzył dla dni (czas pracy, spóźnienie, ponad 8 h, niedziela/święto, nocne) — żadnej własnej reguły czasu.
     dni — surowe dni z GET /api/v1/panel/rcp/dni; szukaj — po nazwisku jak w Dniach. „Do zatwierdzenia” obejmuje też dni z uwagami
     (to wszystko, co jeszcze nie trafi do pliku dla płac); osoba „w pracy” nie liczy się do żadnego z nich. */
  function rcpPodsumowanie(dni, opcje) {
    const q = String((opcje && opcje.szukaj) || '').trim().toLowerCase();
    const POLA = ['dni', 'nieobecnosci', 'czasMin', 'spoznien', 'spoznienieMin', 'ponadMin', 'wolneMin', 'n50Min', 'n100Min', 'nocneMin', 'zatwierdzone', 'doZatwierdzenia', 'zUwagami', 'brakOdbic', 'wPracy'];
    const pusty = () => Object.fromEntries(POLA.map(p => [p, 0]));
    const wg = new Map();
    for (const d of dni || []) {
      if (q && !String(d.nazwa || '').toLowerCase().includes(q)) continue;
      if (!wg.has(d.pracownik)) wg.set(d.pracownik, Object.assign({ pracownik: d.pracownik, nazwa: d.nazwa || d.pracownik }, pusty()));
      const o = wg.get(d.pracownik), s = rcpStatus(d);
      if (d.nieobecnosc) o.nieobecnosci++;
      if (s === 'nieobecnosc') continue;                       // sama nieobecność: bez czasu, bez „do zatwierdzenia”
      if ((d.odbicia || []).length) o.dni++;
      o.czasMin += d.czas_pracy_min || 0;
      if (d.spoznienie_min > 0) { o.spoznien++; o.spoznienieMin += d.spoznienie_min; }
      o.ponadMin += (d.nad50_min || 0) + (d.nad_nocne_min || 0);
      o.wolneMin += d.nad100_min || 0;
      o.n50Min += d.n50_min || 0;                              // 14.12: nadgodziny 50 % / 100 % jak w iMAG (serwer)
      o.n100Min += d.n100_min || 0;
      o.nocneMin += d.godziny_nocne_min || 0;
      if ((d.anomalie || []).includes('brak_odbic_w_grafiku')) o.brakOdbic++;
      if (s === 'zatwierdzony') o.zatwierdzone++;
      else if (s === 'w_pracy') o.wPracy++;
      else { o.doZatwierdzenia++; if (s === 'uwagi') o.zUwagami++; }
    }
    const opis = o => Object.assign(o, { czas: rcpCzas(o.czasMin), ponad: o.ponadMin ? rcpCzas(o.ponadMin) : '', wolne: o.wolneMin ? rcpCzas(o.wolneMin) : '',
                                         n50: o.n50Min ? rcpCzas(o.n50Min) : '', n100: o.n100Min ? rcpCzas(o.n100Min) : '',
                                         nocne: o.nocneMin ? rcpCzas(o.nocneMin) : '' });
    const osoby = [...wg.values()].map(opis).sort((a, b) => String(a.nazwa).localeCompare(String(b.nazwa), 'pl'));
    const razem = Object.assign({ osob: osoby.length }, pusty());
    for (const o of osoby) for (const p of POLA) razem[p] += o[p];
    return { osoby, razem: opis(razem) };
  }
  /* RCP → Dni, „Zatwierdź dni bez uwag”: wiersze (z rcpWiersze), przy których i tak stoi zwykłe „Zatwierdź” — bez uwag, z odbiciami,
     nie „w pracy”, nie własny dzień i nie kadra u Kierownika zakładu (rcpAkcjeDnia). Dni z uwagami zostają do świadomego kliknięcia. */
  /* Komunikat po zatwierdzaniu hurtem: `razem` dni na liście, `ok` zatwierdzonych, `wiersz` + `powod` — dzień, na którym serwer odmówił
     (zapis idzie po kolei i staje na pierwszym błędzie; dni zatwierdzone wcześniej zostają zatwierdzone, reszta czeka). */
  function rcpWynikHurtu(razem, ok, wiersz, powod) {
    if (!wiersz) return { rodzaj: 'ok', tekst: `Zatwierdzono dni: ${ok}` };
    const powodZKropka = String(powod || 'serwer odmówił').replace(/\.?\s*$/, '.');
    return { rodzaj: 'blad', tekst: `Zatwierdzono ${ok} z ${razem}. Zatrzymano na: ${wiersz.nazwa} ${wiersz.dzienOpis} — ${powodZKropka} `
      + `Pozostałe dni (${razem - ok}) nie są zatwierdzone — popraw ten dzień i kliknij jeszcze raz.` };
  }
  /* Właściciel 2026-12-13: dzień ze spóźnieniem też nie idzie hurtem — kierownik zatwierdza go osobno, świadomie. */
  function rcpDoZatwierdzeniaHurtem(wiersze, opcje) {
    return (wiersze || []).filter(w => { const a = rcpAkcjeDnia(w, opcje); return a.zatwierdz === 'Zatwierdź' && a.glowny && !(w.spoznienie > 0); });
  }

  const PanelWidok = { RODZAJE_URLOPU, nazwaRodzajuUrlopu, klasaWykonanych, opisBezNazwy, nazwyStatusowFiltra, OPIS_KOLEJNOSCI_DOMYSLNEJ, licznikListy, ktoPracowal, rcpCzas, rcpUwaga, RCP_FILTRY, rcpWiersze, rcpAkcjeDnia, RCP_WLASNY_CZAS, RCP_CZAS_KADRY, rcpCzytnikKrok, rcpCzytnikKoniec, RCP_CZYTNIK_CISZA_MS, rcpOdbicieOpis, rcpBiuroOpis, rcpDzis, rcpLiczby, rcpZNieobecnosciami, rcpRodzajNieobecnosci, rcpOkres, rcpOkresy, rcpPodsumowanie, rcpDoZatwierdzeniaHurtem, rcpWynikHurtu, rcpPrzedzialy, rcpGodzinyOpis, rcpGodzinyLista, CZYNNOSCI_POZYCJI, GOTOWE_CZYNNOSCI, podpowiedziCzynnosci, gotowaCzynnosc, checklistaDoFormularza, pozycjaZZapisanego, zmianyPowiazane, zastosujPowiazane, nazwaPorownawcza, checklistaTeraz, wieluAdresatow, zleceniaTeraz, RODZAJE_ZADAN, nazwaRodzaju, rodzajZlecenia, polaczZadania, listaProb, postepZlecenia, maszynyPostepZlecenia, maszynyPostepPozycji, szczegolyPozycji, zadaniaDoChecklisty, nazwaPracownika, filtrujZlecenia, zleceniaWedlugFiltrow, zakresDat, sortujWgDaty, kluczFiltrow, filtryZPamieci, filtryDoPamieci, opisFiltrow, filtryAktywne, SORTOWANIA, SORT_DOMYSLNY, OKRESY_DNI, naZmiane, zleceniaNaZmiane, statystykiOsob, urlopyLista, urlopZFormularza, osobyDoUrlopow, zgloszeniaLista, zlecenieZeZgloszenia, bhpLista, zlecenieZBhp,
                       SEKCJE_PULPITU, sekcjaUkryta, wpisUkrycia, checklistaZFormularza, dzienZakladu, napisJeszcze, procent, czesciAdministracji, czescAdministracji, OPISY_CZESCI_USTAWIEN, opisCzesciUstawien, odrzuconeZapisy, roznicaZegarow, osobyDoZlecenia, zapisaneDlaOsoby, moznaZmieniacZapisane, obchody, obchodyMistrza, obchodyDzialow, obchodyKarty, DZIALY_OBCHODOW, bezKopiiLiniiMistrza, wykonanieListy, pilneOdZespolu, stanKafelkaCzerwony, DZIALY_NOWEJ_CHECKLISTY, awarie, incydenty, raporty, zmianyBezRaportu, pasekPolaczenia, etykietaZlecenia, opisUrzadzen, autorNieZleca, roleZlecajacychDla, pozycjeWiecej, staleAutora, ostrzezenieAutora,
                       pokrycieDoby, uzyciaZmian, ZAKRESY_USTAWIEN, ustawieniaZFormularza, wynikZapisu, opisBiezacejZmiany, godzina, dataKrotka, opisZmiany, licznik, noweAlarmy,
                       dlaKogoPoLudzku, adresaciPoLudzku, kierownicyStalego, czasZPola, uprawnienia, DZIALY_ROL, roleWDzialach, agendaZlecen, automatDlaStalego, ekranDoPamieci, ekranZPamieci, filtrujZapisane, godzinyZmianOpis, maWynikLogowania, BEZ_LINII_AWARII, liniePolaAwarii, maszynaPasujeDoLinii, opisNieZleca, juzZleconeNaZmianie, pytanieZlecTeraz, bezMinionychPozycji, zlecenieEdytowane, zdjeciaEdycji, pozycjeDlaInstancji, wzorzecZInstancji, instancjeWzorca, pozycjeZFormularza, siatkaMiesiaca, podgladKalendarza, przelaczDzien, najblizszeWystapienia,
                       zmianyDniZMacierzy, obslugujeZmianyWgDni, obslugujeWymogRcp, pozycjeZTekstu, pominDzisiajAkcja, doDodaniaSoboty, duplikatStalego, kalendarzZlecen, slowoZlecen, stanPostepuKarty, opisDniaKalendarza, sasiedniDzien, tydzienZlecen, poczatekTygodnia, zakresDniPoLudzku, powodPominiecia, ktoryDzienPoLudzku, MIESIACE, komunikatUciecia, logowania,
                       zlecenia, odbiorObchodu, pozycjeObchodu, pozycjaPasujeDoFiltru, FILTRY_POZYCJI, zmianaWKarencji, zmianaKarty, czyZamknacPoOdbiorze, kafelki, DNI_NAZWY, dniPoLudzku, harmonogramPoLudzku, nastepneWystapienie, zleceniaStale, stalyZFormularza, ZESTAW_STARTOWY, brakujaceZestawu, LINIA_KAZDA,
                       stalyDoFormularza, stalyZZlecenia, terminTeraz, wczytacPonownie, raz, przyWysylce, PONOW_PO_BLEDZIE_MS, zlecenieZeStalego, poleCzasu, loginZNazwy, pracownicyAdmin, nazwaRoliKrotka, pracownikZFormularza, stanHasla, bladHasla, pozycjaZFormularza, RODZAJE_URZADZEN, rodzajUrzadzenia, nazwaRodzajuUrzadzenia, miejsceAwarii, LINIA_HALI, wieleLinii, liniaDomyslna, grupyRol, biuroTransportu, polaczenieGK, programyNaPages, dostepZTelefonow, aktualizacjaSerwera, logowanieZInternetu, dostepZFormularza, stalyAdresZFormularza, kopieZFormularza, stanKopii, alarmyAdmina, chipyZlecen, wiecejOpcjiZlecenia,
                       planDoFormularza, planZeStanu, planZmianZapisy, skutkiPlanu, zmianyZFormularza, oknoWskaznikow, wskazniki, zakresZPamieci, planZFormularza, terminPoZFormularza, terminAktywacji, opisTerminuPlanu, dataDluga, startPierwszejZmiany, minutyZTekstu, godzinaPozycji,
                       brakMaszyn, pustyObchod, tekstBledu, kafelkiDoPokazania, liczbyPulpitu, czekaNaCiebie, zleceniaOdPrezesaDlaMnie, plakietkaZlecen, nazwaPriorytetu, priorytetyDoWyboru, MASZYNA_STOI,
                       bezCzesci, rozdzialZlecenia, MOJE_DZIALY, opcjeDzialu, dzialFiltra, bezUwagDoOdbioru, szukaj, NAZWY_WYNIKOW, maszynyAdmin, maszynyDoPliku, POLA_MASZYN_PLIKU, MAKS_MASZYN_Z_PLIKU, rodzajZTekstu, maszynyZPliku, pracownicyDoPliku, dzialyDoZlecania, opisDlaKogo, podsumowanieDlaKogo, objasnienieDlaKogo, zleceniaDzialow, pustaListaZlecen };

  // ---- czytelność 2 — RCP (właściciel 2026-12-09, pkt 2): Grafik na telefonie (≤ 820 px) jako „jeden dzień” — nagłówek dnia ze
  // strzałkami ← →, osoby w wierszach, zmiana jako przyciski-segmenty „— I II III”. Komputer zostaje przy siatce osoba × 7 dni.
  // Zapis bez zmian (POST /api/v1/panel/rcp/grafik {pracownik, dni: [dzień], zmiana}) — tu tylko „co pokazać”.
  /* Dzień na telefonie: wybrany, jeśli leży w wyświetlanym tygodniu (od poniedziałku `tydzien`); inaczej dziś, gdy jest w tym
     tygodniu; inaczej poniedziałek. Dzięki temu „Poprzedni/Następny” tydzień pokazuje poniedziałek, a bieżący tydzień — dziś. */
  function rcpDzienGrafiku(tydzien, wybrany, dzis) {
    const wTygodniu = d => !!d && d >= tydzien && d <= sasiedniDzien(tydzien, 6);
    return wTygodniu(wybrany) ? wybrany : wTygodniu(dzis) ? dzis : tydzien;
  }
  /* Strzałka ← (krok -1) / → (+1): sąsiedni dzień; z niedzieli dalej i z poniedziałku wstecz — sąsiedni tydzień (trzeba wczytać grafik). */
  function rcpSasiedniDzienGrafiku(dzien, krok) {
    const nowy = sasiedniDzien(dzien, krok), tydzien = poczatekTygodnia(nowy);
    return { dzien: nowy, tydzien, zmianaTygodnia: tydzien !== poczatekTygodnia(dzien) };
  }
  /* Nagłówek dnia: „Środa 09.12” (data jak w nagłówkach siatki), znacznik „dziś”. */
  function rcpNaglowekDnia(dzien, dzis) {
    const [r, m, d] = String(dzien).split('-').map(Number);
    const i = (new Date(Date.UTC(r, m - 1, d)).getUTCDay() + 6) % 7;
    return { tytul: `${DNI_NAZWY[i].replace(/^./, c => c.toUpperCase())} ${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}`,
             dzis: dzien === dzis, indeks: i };
  }
  /* Segmenty wyboru zmiany osoby na dzień: „—” (bez planu) + zmiany ze słownika w tej samej kolejności co lista w siatce. Wybrany =
     zmiana z planu (nieznana zmiana z planu — żaden segment, jak `<select>` bez pasującej opcji). Zmiana, której plan zakładu tego
     dnia nie przewiduje (D95, `planowe` z Hala.zmianyPlanowe), jest wyszarzona, ale wolno ją wybrać — plan niczego nie blokuje. */
  function rcpSegmenty(zmiany, wybrana, planowe) {
    const wpisy = Object.entries(zmiany || {});
    return [{ wartosc: '', napis: '—', tytul: 'Bez planu', wybrany: !wybrana, poza: false }].concat(wpisy.map(([k, z]) => {
      const poza = Array.isArray(planowe) && !planowe.includes(k);
      const godz = z && z.od && z.do ? `, ${z.od}–${z.do}` : '';
      // 14.12: zmiana ze słownika RCP (`wlasna`, kod „W1”) pokazuje swoją nazwę („Magazyn”), I/II/III — jak dotąd.
      const napis = z && z.wlasna && z.nazwa ? z.nazwa : k;
      return { wartosc: k, napis, tytul: `${z && z.wlasna ? napis : 'Zmiana ' + k}${godz}${poza ? ' — poza planem zakładu' : ''}`, wybrany: !!wybrana && wybrana === k, poza };
    }));
  }
  Object.assign(PanelWidok, { rcpDzienGrafiku, rcpSasiedniDzienGrafiku, rcpNaglowekDnia, rcpSegmenty });

  /* Słownik „Zadania” (2026-12-10): jeden przycisk „+ Nowe” w Zadaniach i na Pulpicie. Wybory w stałej kolejności, tylko te,
     na które osoba ma dziś prawo: zleca = mozeWyslac('zlecenie.utworzone'), zapisuje = zapis słownika zlecenia_stale (admin
     albo rola z kontraktu). Kody: zadanie (okno-zlecenia), cykliczne (lista pozycji), powtarzajace (harmonogram), zapisane (ręczne). */
  const WYBORY_NOWEGO = [['zadanie', 'Zadanie'], ['cykliczne', 'Zadanie cykliczne'], ['powtarzajace', 'Zadanie powtarzające się'],
                         ['zapisane', 'Zadanie zapisane']];
  function wyboryNowego(prawa) {
    const p = prawa || {};
    return WYBORY_NOWEGO.map(([k]) => k).filter(k => (k === 'zadanie' ? !!p.zleca : !!p.zapisuje));
  }
  /* Tytuł okna zapisanego zadania: rodzaj wynika z „listy pozycji” (cykliczne) i harmonogramu (reczny = zapisane, inny =
     powtarzające się). Przy zmianie istniejącego — „<Rodzaj>: <tytuł>”. */
  function tytulOknaStalego(o) {
    const x = o || {};
    const rodzaj = x.checklista ? 'cykliczne' : (x.rodzaj || 'reczny') === 'reczny' ? 'zapisane' : 'powtarzajace';
    const nazwa = WYBORY_NOWEGO.find(([k]) => k === rodzaj)[1];
    const tytul = String(x.tytul || '').trim();
    return x.edycja ? `${nazwa}${tytul ? `: ${tytul}` : ''}` : `Nowe ${nazwa.replace(/^Z/, 'z')}`;
  }
  /* Okno zapisanego ze zgłoszenia („Utwórz zapisane”, koordynator 2026-12-10): z harmonogramem — „Zadanie powtarzające się
     ze zgłoszenia”, ręczne — „Zadanie zapisane ze zgłoszenia”; tytuł idzie za „Powtarzaj” w oknie. */
  const tytulZeZgloszenia = rodzaj => `${(rodzaj || 'reczny') === 'reczny' ? 'Zadanie zapisane' : 'Zadanie powtarzające się'} ze zgłoszenia`;
  Object.assign(PanelWidok, { WYBORY_NOWEGO, wyboryNowego, tytulOknaStalego, tytulZeZgloszenia });

  /* 1.51.0 (właściciel 17.12 ~20:45): Statystyki → Raporty → „Nie mogę” za miesiąc. Wybór miesiąca: bieżący i 11 wcześniejszych (dni zakładu
     RRRR-MM-DD, „do” włącznie — jak zestawienia CSV); bieżący miesiąc kończy się dziś. Dane z huba: GET /api/v1/panel/nie-moge (hala.py →
     raport_nie_moge — każde naciśnięcie „Nie mogę” to wpis). Tu tylko „co pokazać”; HTML rysuje wyniki-widok.js. */
  function miesiaceNieMoge(teraz) {
    const l = H().lokalny(teraz), dwa = n => String(n).padStart(2, '0');
    const wynik = [];
    for (let i = 0; i < 12; i++) {
      const m0 = l.miesiac - 1 - i, rok = l.rok + Math.floor(m0 / 12), mies = ((m0 % 12) + 12) % 12 + 1;
      const ostatni = new Date(Date.UTC(rok, mies, 0)).getUTCDate();
      wynik.push({ kod: `${rok}-${dwa(mies)}`, od: `${rok}-${dwa(mies)}-01`, do: `${rok}-${dwa(mies)}-${dwa(i === 0 ? l.dzien : ostatni)}`,
                   nazwa: `${MIESIACE[mies - 1]} ${rok}` });
    }
    return wynik;
  }
  /* Odpowiedź huba → { pusto, podsumowanie, osoby: [{nazwa, ile, rodzaje: „Brak materiału 2, Inny powód 1”}], lista: [{kiedy, osoba,
     zadanie: „ZL-…: tytuł”, dzial, rodzaj, opis}] }. Kolejność rodzajów jak lista w kontrakcie (wynik.rodzaje). */
  function nieMogeWidok(w) {
    const r = w || {}, rodzaje = Array.isArray(r.rodzaje) ? r.rodzaje : [], lista = Array.isArray(r.lista) ? r.lista : [];
    const nazwy = new Map(rodzaje.map(x => [x.kod, x.nazwa]));
    const ile = lista.length;
    return {
      pusto: !ile,
      podsumowanie: ile ? `${ile} ${ile === 1 ? 'raz' : 'razy'} „Nie mogę” · ${rodzaje.map(x => `${x.nazwa}: ${x.ile}`).join(' · ')}` : '',
      osoby: (Array.isArray(r.osoby) ? r.osoby : []).map(o => ({ nazwa: o.nazwa || o.osoba || '—', ile: o.ile || 0,
        rodzaje: rodzaje.filter(x => (o.rodzaje || {})[x.kod]).map(x => `${nazwy.get(x.kod)} ${o.rodzaje[x.kod]}`).join(', ') })),
      lista: lista.slice().reverse().map(x => ({ kiedy: x.czas ? H().dataGodzina(x.czas) : '', osoba: x.nazwa || x.osoba || '—',
        zadanie: [x.numer, x.tytul].filter(Boolean).join(': ') || '—', dzial: x.dzial || '', rodzaj: x.rodzaj_nazwa || '', opis: x.opis || '' })),
    };
  }
  /* Audyt końcowy 18.12: komunikat po zleceniu działowi „do rozdzielenia” — kto je rozdzieli: nazwa funkcji z kontraktu dla roli kierownika
     działu (stale.dzialy[].rola_kierownika → stale.role; nazwaRoli — Hala.nazwaRoliMenu), a dla kilku działów naraz albo bez nazwy „lider działu”. */
  function ktoRozdzieli(zlecenia, kontrakt, nazwaRoli) {
    const dzialy = (((kontrakt || {}).stale || {}).dzialy) || [];
    const role = [...new Set((zlecenia || []).filter(d => d && d.do_kierownika)
      .map(d => (dzialy.find(x => x && x.kod === d.dzial) || {}).rola_kierownika).filter(Boolean))];
    const nazwa = role.length === 1 && typeof nazwaRoli === 'function' ? nazwaRoli({ role }, kontrakt) : '';
    return nazwa && nazwa !== role[0] ? nazwa : 'lider działu';
  }
  Object.assign(PanelWidok, { miesiaceNieMoge, nieMogeWidok, ktoRozdzieli });
  Object.assign(PanelWidok, ADMINISTRACJA_CZYT2);   // czytelność 2 — administracja (funkcje przy roleWDzialach)
  global.PanelWidok = PanelWidok;
  if (typeof module !== 'undefined' && module.exports) module.exports = PanelWidok;
  Object.assign(PanelWidok, czytelnosc2ZlecenieKalendarz);          // czytelność 2 — zlecenie/kalendarz (ten sam obiekt, także w module.exports)
})(typeof window !== 'undefined' ? window : globalThis);
