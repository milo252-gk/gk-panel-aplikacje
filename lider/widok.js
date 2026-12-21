/* Aplikacja Lidera — co pokazać (bez rysowania).

   Czyste funkcje: dostają obiekty stanu (hala.obiekty…), słowniki i „teraz”,
   a oddają gotowe wiersze, błędy formularzy albo raport. Nie dotykają DOM ani
   sieci, więc lider/testy/widok-testy.js liczy je w Node / JavaScriptCore
   dokładnie tak, jak liczy je telefon.

   Reguły wspólne z innymi aplikacjami (kolor checklisty, przestój, zmiany, czas
   zakładu, odczyt kodu) bierzemy WYŁĄCZNIE z Hala.* — kierownik porównuje pasek
   w telefonie lidera z kafelkiem na Panelu i muszą mówić to samo.              */

(function (global) {
  'use strict';

  const H = () => global.Hala;
  const MIN = 60000;
  const ms = chwila => (typeof chwila === 'number' ? chwila : Date.parse(chwila));

  // ------------------------------------------------------------ drobiazgi

  function godzina(chwila) {
    if (chwila === null || chwila === undefined || chwila === '') return '—';
    const t = ms(chwila);
    if (isNaN(t)) return '—';
    const l = H().lokalny(t);
    return `${String(l.godz).padStart(2, '0')}:${String(l.min).padStart(2, '0')}`;
  }

  /* Godziny zmiany w nagłówku (wybór właściciela 2026-12-07, K-H9): linia i zmiana stoją w JEDNYM wierszu („L1 · Zmiana III 22–06”),
     więc pełne godziny bez minut skracamy do samych godzin. Zmiana zaczynana albo kończona nie o pełnej godzinie zostaje pełna
     („06:30–14:30”) — skrót „06–14” mówiłby wtedy nieprawdę. */
  function godzinyKrotko(od, doKiedy) {
    const a = godzina(od), b = godzina(doKiedy);
    const pelne = t => /:00$/.test(t);
    return pelne(a) && pelne(b) ? `${a.slice(0, 2)}–${b.slice(0, 2)}` : `${a}–${b}`;
  }

  function dataKrotka(chwila) {
    const t = ms(chwila);
    if (isNaN(t)) return '—';
    return H().dataDnia(t);   // §1d pkt 6 (właściciel 16.12): zawsze z rokiem — „16.12.2026”
  }

  /* „2026-09-25/III” → „25.09 · Zmiana III”. */
  function opisZmiany(idZmiany, slowniki) {
    const m = /^(\d{4})-(\d{2})-(\d{2})\/(.+)$/.exec(idZmiany || '');
    if (!m) return idZmiany || '—';
    const z = ((slowniki || {}).zmiany || {})[m[4]];
    return `${m[3]}.${m[2]} · ${(z && z.nazwa) || 'Zmiana ' + m[4]}`;
  }

  /* Polska odmiana po liczebniku: 1 osoba, 2 osoby, 5 osób, 22 osoby, 12 osób. */
  function liczebnik(n, jeden, kilka, wiele) {
    const d = Math.abs(n) % 100, j = Math.abs(n) % 10;
    const slowo = n === 1 ? jeden : (j >= 2 && j <= 4 && !(d >= 12 && d <= 14)) ? kilka : wiele;
    return `${n} ${slowo}`;
  }

  const nazwaPracownika = (pracownicy, id) => {
    if (!id) return null;
    const p = (pracownicy || []).find(x => x.id === id);
    return p ? p.nazwa : id;
  };

  const nazwaLinii = (slowniki, kod) => (((slowniki || {}).linie || {})[kod] || {}).nazwa || kod || '—';

  function liniePosortowane(slowniki, najpierw) {
    const moje = najpierw || [];
    return Object.entries((slowniki && slowniki.linie) || {})
      .sort(([ka, a], [kb, b]) => (moje.includes(kb) - moje.includes(ka)) ||
        ((a && a.kolejnosc) || 999) - ((b && b.kolejnosc) || 999) || ka.localeCompare(kb))
      .map(([kod, w]) => ({ kod, nazwa: (w && w.nazwa) || kod, moja: moje.includes(kod) }));
  }

  /* Linie mistrza (decyzja właściciela 2026-10-07, D34): mistrz z liniami zaznaczonymi w Panelu → Administracja widzi
     w GK Produkcja TYLKO te linie — wybór linii, a za wybraną linią obchody (checklista), awarie i jakość — i tylko zlecenia
     tych linii (albo bez linii). Bez zaznaczenia — wszystkie (null), jak dotąd. Lider i każdy inny → null: lider wybiera
     dowolną linię (przesunięcie) jak dotąd. Push hub kieruje tą samą regułą (na_linii w hala.py). Linie spoza słownika
     (usunięte) się nie liczą. */
  /* Brygadzista SP (Strefa Płyt, 2026-11-18): uprawnienia i ekran DOKŁADNIE jak mistrz, ale własny dział „brygadzista-sp” i bez
     linii przypisanych na sztywno (wszystkie linie). Osoba z rolą mistrz jest mistrzem (dział „mistrz”), nawet jeśli ma i tę rolę.
     Bliźniak po stronie huba: kontrakt (role zdarzeń) i na_linii w hala.py. */
  const ROLA_BRYGADZISTY = 'brygadzista_sp', DZIAL_BRYGADZISTY = 'brygadzista-sp';
  const jestMistrzem = role => (role || []).includes('mistrz') || (role || []).includes(ROLA_BRYGADZISTY);
  const dzialMistrza = role => (role || []).includes('mistrz') ? 'mistrz' : (role || []).includes(ROLA_BRYGADZISTY) ? DZIAL_BRYGADZISTY : null;

  /* Magazyn (D92, właściciel 2026-11-19): Lider Magazynu i Pracownik Magazynu pracują w tej samej aplikacji, która dla nich nazywa się
     „GK Magazyn” — tylko zlecenia, checklisty i zgłoszenia działu „magazyn” (bez linii, ekranu Zmiana, raportu zmiany, jakości
     i awarii maszyn). Profil magazynu ma osoba z rolą MAG BEZ żadnej roli produkcji (lider, mistrz, Lider Produkcji SP) ani kierownika
     zakładu / admina — ci zostają w zwykłym „GK Produkcja” (kody ról bez zmian). Uprawnienia egzekwuje hub (kontrakt 1.31.0). */
  const ROLE_MAGAZYNU = ['kierownik_mag', 'pracownik_mag'], DZIAL_MAGAZYNU = 'magazyn';
  const ROLE_GK_LIDER = ['lider', 'mistrz', ROLA_BRYGADZISTY, 'kierownik', 'admin'];
  function profilMagazynu(pracownik) {
    const role = (pracownik && pracownik.role) || [];
    return role.some(r => ROLE_MAGAZYNU.includes(r)) && !role.some(r => ROLE_GK_LIDER.includes(r));
  }
  /* Ekrany, których osoba nie widzi (menu, adres #…, powiadomienia): Magazyn — bez Jakości i Raportu zmiany (RCP „Ludzie ze zmiany” ma, od 2026-11-26)
     (właściciel 2026-11-26: Magazyn ma ekrany Zmiana, Zlecenia i Awarie jak inne konta Lidera; awarie dotyczą wózków widłowych). */
  const EKRANY_BEZ_MAGAZYNU = ['jakosc', 'koniec'];
  const ukryteEkrany = pracownik => profilMagazynu(pracownik) ? EKRANY_BEZ_MAGAZYNU.slice() : [];
  const ekranStartowy = () => 'zmiana';
  /* Awaria Magazynu: linia „magazyn” (dział, nie linia produkcji) + pole dzial; maszyną jest wózek widłowy. Lista wózków to maszyny
     słownika z typem „wozek” albo działem „magazyn” (właściciel dośle ją w Administracji); dopóki jej nie ma, wózek wpisuje się ręcznie. */
  const LINIA_AWARII_MAGAZYNU = 'magazyn';
  function wozkiMagazynu(slowniki) {
    return Object.entries((slowniki && slowniki.maszyny) || {})
      .filter(([, m]) => m && (m.rodzaj === 'wozek' || m.typ === 'wozek' || m.dzial === DZIAL_MAGAZYNU))
      .map(([kod, m]) => Object.assign({ kod }, m))
      .sort((a, b) => ((a.kolejnosc || 999) - (b.kolejnosc || 999)) || String(a.nazwa || a.kod).localeCompare(String(b.nazwa || b.kod), 'pl'));
  }

  function linieMistrza(pracownik, slowniki) {
    const role = (pracownik && pracownik.role) || [];
    if (!role.includes('mistrz')) return null;       // brygadzista SP: zawsze wszystkie linie
    const sl = slowniki && slowniki.linie;
    const linie = ((pracownik && pracownik.linie) || []).filter(l => !sl || sl[l]);
    return linie.length ? linie : null;
  }

  const liniaWidoczna = (slowniki, pracownik, linia) => {
    const lm = linieMistrza(pracownik, slowniki);
    return !lm || lm.includes(linia);
  };

  /* Lista „Na której linii pracujesz?”: moje pierwsze; mistrz z liniami — tylko one; mistrz bez linii — wszystkie jako
     jego (bez dopisku „przesunięcie”: cały zakład to jego teren). */
  function linieDoWyboru(slowniki, pracownik) {
    const lm = linieMistrza(pracownik, slowniki);
    const role = (pracownik && pracownik.role) || [];
    const lista = liniePosortowane(slowniki, (pracownik && pracownik.linie) || []).filter(l => !lm || lm.includes(l.kod));
    // Jedna linia w zakładzie (D51) — jest linią każdego: Panel przy jednej linii chowa pole „Linie” osoby, więc nowy
    // lider nie ma przypisanej linii, a nie jest „przesunięty” (wcześniej: „Hala (przesunięcie)”).
    return (jestMistrzem(role) && !lm) || !wieleLinii(slowniki) ? lista.map(l => Object.assign(l, { moja: true })) : lista;
  }

  /* Czyje zlecenia pokazuje aplikacja (D34): mistrz — dział „mistrz”, bez zawężenia do wybranej linii (pracuje na całej
     hali), ale tylko swoich linii, gdy ma je zaznaczone (`linie`, 2026-10-07); lider i każdy inny — „produkcja”
     na wybranej linii. D76 (właściciel 2026-10-19): mistrz NIE jest przełożonym lidera — obaj są na zmianie po jednym,
     każdy ze swoimi zadaniami od kierownika zakładu; zadania lidera mistrzowi się nie mieszają i odwrotnie. Osoba z obiema
     rolami jest mistrzem: jego zadań nikt inny nie zrobi, a zlecenia linii mają swojego lidera. */
  function dzialZlecen(pracownik, linia, slowniki) {
    const role = (pracownik && pracownik.role) || [];
    if (profilMagazynu(pracownik)) return { dzial: DZIAL_MAGAZYNU };      // D92: cały dział, bez linii
    if (!jestMistrzem(role)) return { dzial: 'produkcja', linia };
    const lm = linieMistrza(pracownik, slowniki), dzial = dzialMistrza(role);
    return lm ? { dzial, linie: lm } : { dzial };
  }

  /* Które listy ma osoba na ekranie Zmiana (właściciel 2026-11-17): lider → „lider”; mistrz → „mistrz”; lider+mistrz → obie;
     kierownik, admin i reszta → „lider” (jak dzialZlecen), a kierownik z rolą mistrz → „mistrz”. */
  /* Dział zadania cyklicznego do wpisania w Zadaniach → „+ Nowe” → „Zadanie cykliczne” (pusty ekran Zmiana). Lider Produkcji SP
     (brygadzista_sp) jest w kategorii „mistrz” (lista bez linii), ale jego dział to „brygadzista-sp” = Lider Produkcji SP (test 19.12). */
  const nazwaDzialuMistrza = role => (dzialMistrza(role) === DZIAL_BRYGADZISTY ? 'Lider Produkcji SP' : 'Mistrz Produkcji GK');
  function opisDzialuListy(pracownik) {
    if (profilMagazynu(pracownik)) return 'dział Magazyn';
    const kat = kategorieOsoby(pracownik), nm = nazwaDzialuMistrza((pracownik && pracownik.role) || []);
    return kat.length > 1 ? `dział Lider Produkcji GK albo ${nm}` : kat[0] === 'mistrz' ? `dział ${nm}` : 'dział Lider Produkcji GK';
  }

  /* Tekst błędu Lider.zapisz (test 19.12): hala.zapisz rzuca zwykły Error z gotowym zdaniem dla człowieka (brak zdjęcia/notatki, podgląd
     Prezesa, nikt niezalogowany) — pokazujemy go bez dopisku, jak UR. Inny błąd (np. DOMException bazy w telefonie) — o urządzeniu. */
  function tekstBleduZapisu(e) {
    const tekst = String((e && e.message) || e || '').trim().replace(/\.+$/, '');
    if (e && e.name === 'Error' && tekst) return e.message;
    return `Nie udało się zapisać na tym urządzeniu${tekst ? ': ' + tekst : ''}. Zamknij inne karty i spróbuj ponownie.`;
  }

  /* Tytuł powiadomienia systemowego o zadaniu (test 19.12) — te same słowa co dzwonek „Powiadomienia” i komunikat (zlecenia.js). */
  const tytulPowiadomieniaZadania = o => (o && o.przekazane ? 'Przekazano Ci zadanie' : o && o.zwrot ? 'Zadanie wróciło od kierownika' : 'Nowe zadanie od kierownika');

  /* „Moje próby” (ekran Jakość, test 19.12): próby z GK Produkcja, które kontrolowała ta osoba — filtr po zrodlo dawał całą aplikację
     (innych liderów i mistrza). Bez osoby — nic. */
  const mojeProby = (lista, linia, ja, slowniki) => (ja ? proby((lista || []).filter(p => ((p && p.dane) || {}).kontrolowal === ja), linia, 'lider', slowniki) : []);

  function kategorieOsoby(pracownik) {
    const role = (pracownik && pracownik.role) || [];
    const k = [];
    if (role.includes('lider') || !jestMistrzem(role)) k.push('lider');
    if (jestMistrzem(role)) k.push('mistrz');
    return k;
  }

  /* Checklista zmiany dla osoby (Lider.kontekst): mistrz — zlecenia działu „mistrz” całego zakładu (albo jego linii; zlecenie
     bez linii dotyczy wszystkich), lider i reszta — dział „produkcja” na wybranej linii, jak dotąd. Osoba z rolami lider+mistrz
     dostaje OBIE listy złączone w jedną (pozycje po terminie; `sekcje` mówi, która pozycja z której — ekran Zmiana rysuje
     dwie sekcje „Mistrz” i „Lider”; przyjęcie, odhaczanie i raport działają na całości). */
  function listaChecklisty(zlecenia, pracownik, linia, slowniki, zmiana) {
    // Magazyn (2026-11-26): ekran Zmiana ma checklisty działu „magazyn” na bieżącą zmianę zakładu, bez linii; przydzielone komuś innemu
    // nie wchodzą do „Mojej zmiany” (jak u lidera). „Przyjmuję zlecenia” jest, ale nie blokuje odhaczania (przyjecieChecklisty).
    if (profilMagazynu(pracownik)) return H().checklistaZmiany(zlecenia, null, zmiana, DZIAL_MAGAZYNU, pracownik && pracownik.id ? pracownik.id : null);
    const kat = kategorieOsoby(pracownik);
    // Lider i mistrz pracują tylko na swoich zleceniach (przydzielone komuś innemu nie wchodzą do „Mojej zmiany”); kierownik i admin
    // tylko oglądają całość.
    const role = (pracownik && pracownik.role) || [];
    const ja = pracownik && pracownik.id && (role.includes('lider') || jestMistrzem(role)) ? pracownik.id : null;
    const lider = () => H().checklistaZmiany(zlecenia, linia, zmiana, 'produkcja', ja);
    const mistrz = () => {
      const d = dzialZlecen(pracownik, linia, slowniki);
      return H().checklistaZmiany(bezKopiiLinii((zlecenia || []).filter(z => !d.linie || !((z.dane || {}).linia) || d.linie.includes(z.dane.linia))),
                                  null, zmiana, d.dzial, ja);
    };
    if (kat.length === 1) return kat[0] === 'mistrz' ? mistrz() : lider();
    return polaczListy([{ dzial: 'mistrz', nazwa: nazwaDzialuMistrza(role), lista: mistrz() }, { dzial: 'lider', nazwa: 'Lider Produkcji GK', lista: lider() }]);
  }

  function polaczListy(czesci) {
    const w = { dane: { pozycje: [], wykonane: {}, pominiete: {} }, zlecenia: [], mapa: {}, sekcje: [] };
    for (const c of czesci) {
      const l = c.lista;
      w.dane.pozycje.push(...l.dane.pozycje);
      Object.assign(w.dane.wykonane, l.dane.wykonane);
      Object.assign(w.dane.pominiete, l.dane.pominiete);
      w.zlecenia.push(...l.zlecenia);
      Object.assign(w.mapa, l.mapa);
      w.sekcje.push({ dzial: c.dzial, nazwa: c.nazwa, ids: l.dane.pozycje.map(p => p.id) });
    }
    w.dane.pozycje.sort((a, b) => (Date.parse(a.termin) || 0) - (Date.parse(b.termin) || 0));
    if (w.sekcje.filter(x => x.ids.length).length < 2) w.sekcje = [];       // jedna z list pusta — bez podziału na sekcje
    return w;
  }

  /* Checklista działu „mistrz” zapisana z linią „każda linia osobno” daje hubowi N zleceń (po jednym na linię) — mistrz dostałby
     N kopii tej samej listy. Zostawiamy jedną kopię na (zapisane, tytuł, wystąpienie): tę z najniższym kodem linii. Zlecenia
     bez linii (właściwy układ: jedno na zmianę) i innych działów nie są ruszane. Bliźniak: PanelWidok.bezKopiiLiniiMistrza. */
  function bezKopiiLinii(zlecenia) {
    const wybrane = new Map();
    const klucz = z => { const d = z.dane || {}; return (d.dzial === 'mistrz' || d.dzial === DZIAL_BRYGADZISTY) && d.linia && Array.isArray(d.pozycje) && d.pozycje.length
      ? `${d.stale || ''}|${d.tytul || ''}|${d.wystapienie || ''}` : null; };
    for (const z of zlecenia || []) {
      const k = klucz(z);
      if (k === null) continue;
      const poprzednie = wybrane.get(k);
      if (!poprzednie || String(z.dane.linia).localeCompare(String(poprzednie.dane.linia), 'pl') < 0) wybrane.set(k, z);
    }
    return (zlecenia || []).filter(z => { const k = klucz(z); return k === null || wybrane.get(k) === z; });
  }

  /* Przyjęcie checklisty zmiany (właściciel 2026-11-16: „Przyjmuję zadania” = początek pracy na zmianie). Lista = wynik
     checklistaZmiany (zlecenia checklisty działu na tę zmianę; kilka, gdy zlecone osobno na linie). Czas i osoba z pól
     zlecenia, które klient zna z zdarzenia zlecenie.przyjete: przyjal, czas_przyjecia.
       stan: 'brak' (nikt nie przyjął), 'czesc' (część zleceń przyjęta), 'przyjete', null (brak checklisty albo zrobiona bez przyjęcia)
       doPrzyjecia: id zleceń w statusie „nowe” BEZ cudzego wykonawcy (zlecenie.dane.wykonawca innej osoby niż zalogowana) — tyle
         ma przyjąć jedno kliknięcie (zlecenie przypisane komuś innemu hub i tak odrzuci). Inne statusy niż „nowe” (np. wymagające
         kierownika) tu nie wchodzą.
       moze: lider i mistrz przyjmują (kierownik i admin tylko oglądają); zablokowane: pozycji nie odhaczamy przed przyjęciem
         (tylko UI), chyba że osoba zdjęła blokadę na tę zmianę (opcje.bezPrzyjecia).
     opcje: { odrzucone: { <id zlecenia>: powód z huba } — zlecenie.przyjete odrzucone przez serwer; dotkniecia: ile razy dotknięto
       zablokowanej pozycji; bezPrzyjecia: osoba wybrała „Pracuję bez przyjęcia” }.
       awaryjne: pokaż „Pracuję bez przyjęcia” — gdy hub odrzucił przyjęcie albo osoba dotknęła zablokowanej pozycji drugi raz;
       odrzucone: powód z huba (pierwszy) albo null; podpis: tekst nad listą w stanie zablokowanym.
       tekst: kto wykonuje listę (Hala.wykonawcyListy, ten sam napis co karta w Panelu). Właściciel 11.12: nikt nie widzi już
         „Przyjął: …” — przycisk „Przyjmuję zadania” działa jak dotąd, ale napis mówi tylko, kto wykonuje (kto/godz — dane przyjęcia). */
  function przyjecieChecklisty(lista, pracownik, pracownicy, opcje) {
    const o = opcje || {};
    const ja = pracownik && pracownik.id;
    const zl = (lista && lista.zlecenia) || [];
    const cudze = z => { const w = (z.dane || {}).wykonawca; return !!w && !!ja && w !== ja; };
    const doPrzyjecia = zl.filter(z => z.status === 'nowe' && !cudze(z)).map(z => z.id);
    const przyjete = zl.filter(z => (z.dane || {}).przyjal)
      .sort((a, b) => (ms((a.dane || {}).czas_przyjecia) || 0) - (ms((b.dane || {}).czas_przyjecia) || 0));
    const role = (pracownik && pracownik.role) || [];
    const mag = profilMagazynu(pracownik);
    const moze = role.includes('lider') || jestMistrzem(role) || mag;
    const stan = doPrzyjecia.length && !przyjete.length ? 'brak' : doPrzyjecia.length ? 'czesc' : przyjete.length ? 'przyjete' : null;
    const d = przyjete.length ? przyjete[0].dane : null;
    const kto = d ? nazwaPracownika(pracownicy, d.przyjal) : null, godz = d && d.czas_przyjecia ? godzina(d.czas_przyjecia) : null;
    const tekst = H().wykonawcyListy(lista, pracownicy).tekst;      // także lista zrobiona bez przyjęcia (stan null)
    const odrz = o.odrzucone || {};
    const powod = zl.map(z => odrz[z.id]).find(Boolean) || null;
    // Magazyn przyjmuje, ale odhaczanie nie czeka na przyjęcie (decyzja D92 zostaje: Magazyn pracuje jak dotąd).
    const zablokowane = moze && !mag && doPrzyjecia.length > 0 && !o.bezPrzyjecia;
    return { stan, doPrzyjecia, kto, godz, tekst, moze, zablokowane, odrzucone: powod,
             awaryjne: zablokowane && (!!powod || (o.dotkniecia || 0) >= 2), bezPrzyjecia: !!o.bezPrzyjecia && moze && !mag && doPrzyjecia.length > 0,
             podpis: zablokowane ? PODPIS_BLOKADY : '' };
  }
  const PODPIS_BLOKADY = 'Najpierw przyjmij zadania, potem odhaczaj';

  /* Czy MÓJ raport zmiany jest już wysłany (właściciel 2026-11-17: lider i mistrz wysyłają po raporcie; rozróżnienie po roli autora
     TYLKO w kliencie). Obiekt zmiana_linii ma jedno pole raport (późniejszy raport zastępuje treść — hub ich nie rozdziela),
     więc „mój raport wysłany” = zmiana zamknięta raportem OSOBY z tej samej kategorii (lider/mistrz; autor z oboma rolami liczy
     się obu). Autor nieznany (stary raport bez pola lider) — jak dawniej: wysłany dla wszystkich. */
  function mojRaportWyslany(zl, pracownik, pracownicy) {
    if (!zl || zl.status !== 'zamknieta') return false;
    const id = ((zl.dane || {}).raport || {}).lider || (zl.dane || {}).lider;
    const autor = id ? (pracownicy || []).find(p => p && p.id === id) : null;
    if (!autor) return true;
    const ich = kategorieOsoby(autor);
    return kategorieOsoby(pracownik).some(k => ich.includes(k));
  }

  /* Koniec zmiany (właściciel 2026-11-16): „Raport zmiany” jest ostatnim krokiem checklisty. Ile pozycji zostało (niezrobionych
     i niepominiętych) — gdy coś zostało, koniec zmiany wymaga potwierdzenia „Zamknąć zmianę bez wykonania wszystkich pozycji?”. */
  function stanKonca(lista) {
    const d = (lista && lista.dane) || {};
    const poz = d.pozycje || [], wyk = d.wykonane || {}, pom = d.pominiete || {};
    const brakuje = poz.filter(p => !wyk[p.id] && !pom[p.id]).length;
    return { wszystkie: poz.length, brakuje, komplet: poz.length > 0 && brakuje === 0, pytanie: 'Zamknąć zmianę bez wykonania wszystkich pozycji?',
             opis: brakuje ? `Niezrobione: ${brakuje} z ${poz.length}.` : '' };
  }

  /* Jedno zdanie, gdy ktoś chce odhaczyć pozycję przed „Przyjmuję zlecenia” (ekran Zmiana i karta zlecenia). */
  const NAJPIERW_PRZYJMIJ = 'Najpierw dotknij „Przyjmuję zadania” na Pulpicie';

  /* Linia na starcie: zapamiętana (przesunięcie), inaczej pierwsza z przypisanych, inaczej pierwsza w zakładzie.
     Mistrz z liniami: zapamiętana spoza nich się nie liczy (np. zostało z czasu, gdy jeszcze nie miał linii). */
  function liniaStartowa(slowniki, pracownik, zapamietana) {
    const linie = (slowniki && slowniki.linie) || {};
    if (zapamietana && linie[zapamietana] && liniaWidoczna(slowniki, pracownik, zapamietana)) return zapamietana;
    const moje = ((pracownik && pracownik.linie) || []).filter(l => linie[l]);
    if (moje.length) return moje[0];
    const wszystkie = liniePosortowane(slowniki);
    return wszystkie.length ? wszystkie[0].kod : null;
  }

  const wpisySlownika = (slowniki, nazwa, linia) =>
    Object.entries(((slowniki || {})[nazwa]) || {})
      .filter(([, w]) => w && (!linia || w.linia === linia))
      .map(([kod, w]) => Object.assign({ kod }, w))
      .sort((a, b) => ((a.kolejnosc || 999) - (b.kolejnosc || 999)) || String(a.kod).localeCompare(String(b.kod), 'pl'));   // L1-S1, L1-S2… jak na hali

  /* Właściciel 2026-12-09: wózki widłowe i inne urządzenia (Panel → „Maszyny i urządzenia”, pole `rodzaj`; dawny `typ: 'wozek'`)
     serwisuje UR, a wózki ma Magazyn — na linii produkcji (awarie linii, obchody BHP) są tylko maszyny. */
  const naLinii = m => m.rodzaj !== 'wozek' && m.rodzaj !== 'urzadzenie' && m.typ !== 'wozek';
  const maszynyLinii = (slowniki, linia) => wpisySlownika(slowniki, 'maszyny', linia).filter(naLinii);
  const stanowiskaLinii = (slowniki, linia) => wpisySlownika(slowniki, 'stanowiska', linia);
  const wyrobyLinii = (slowniki, linia) => wpisySlownika(slowniki, 'wyroby', linia);
  const katalogWad = slowniki => wpisySlownika(slowniki, 'katalog_wad');
  /* D56 (właściciel 2026-10-13: „nie da się zaznaczyć braków jako Lider/Mistrz”): braki liczą się z kafelków wad, a pusty
     katalog wad (KJ go jeszcze nie wypełniło) nie dawał żadnego kafelka. Zawsze jest kafelek „Brak / inna wada”. */
  const WADA_INNA = { kod: 'inne', nazwa: 'Brak / inna wada' };
  const wadyDoProby = slowniki => { const k = katalogWad(slowniki); return k.some(w => w.kod === WADA_INNA.kod) ? k : k.concat([WADA_INNA]); };

  /* Punkty audytu BHP (L-D3, zmienione 2026-10-12 po D51): maszyny linii — od D51 w Panelu wyznacza się tylko maszyny,
     stanowisk nikt już nie zakłada, więc audyt „po stanowiskach” w zakładzie GK nie miał żadnego punktu i nie mógł
     znaleźć niezgodności. Linia bez maszyn (starsze dane) — stanowiska jak dotąd. pole = nazwa pola w pozycji
     zdarzenia bhp.audyt; stanowisko = stanowisko punktu (do zgłoszenia BHP z niezgodności — tylko kod ze słownika). */
  function punktyAudytuBhp(slowniki, linia) {
    const maszyny = maszynyLinii(slowniki, linia);
    if (maszyny.length) return maszyny.map(m => ({ kod: m.kod, nazwa: m.nazwa || m.kod, pole: 'maszyna', stanowisko: m.stanowisko || '' }));
    return stanowiskaLinii(slowniki, linia).map(s => ({ kod: s.kod, nazwa: s.nazwa || s.kod, pole: 'stanowisko', stanowisko: s.kod }));
  }

  // ------------------------------------------------------------ zmiany

  const kluczZmiany = (linia, zmiana) => `${linia}/${typeof zmiana === 'string' ? zmiana : zmiana.id}`;

  /* Zmiana tuż przed podaną — minuta przed jej początkiem. Tak samo liczy hub i hala.js,
     więc zmiana III przez północ i noc zmiany czasu wychodzą same, bez arytmetyki dat. */
  function poprzedniaZmiana(zmiana, zmiany, plan) {
    if (!zmiana || !zmiana.od) return null;
    return H().zmianaDla(ms(zmiana.od) - MIN, zmiany, plan);
  }

  /* Pełny opis zmiany o danym id (od–do). Szukamy chwili w dniu jej początku, dla której
     Hala.zmianaDla zwraca to id — bez własnego czytania godzin (słownik bywa pusty, wtedy
     hala.js bierze godziny domyślne) i bez własnej arytmetyki dat.                          */
  function zmianaPoId(id, zmiany, plan) {
    const m = /^(\d{4})-(\d{2})-(\d{2})\/(.+)$/.exec(id || '');
    if (!m) return null;
    const polnoc = H().zLokalnego(+m[1], +m[2], +m[3], 0, 0);
    // 27 h, nie 24: doba zmiany czasu ma 25 h (25.10.2026 — 24 h od północy to dopiero 23:00, a zmiana od 22:45 przepadała
    // i formularz szedł do bieżącej zmiany), a zmiana zaczęta po 23:30 widać dopiero po północy (przegląd 2026-10-06).
    // Nadmiar nic nie psuje — liczy się tylko zmiana o tym id.
    for (let i = 0; i < 54; i++) {
      const z = H().zmianaDla(polnoc + i * 30 * MIN, zmiany, plan);
      if (z && z.id === id) return z;
    }
    return null;
  }

  /* Zmiany na tej linii bez raportu, które jeszcze można zamknąć (ekran „Koniec”): otwarte (z migawką pozycji), skończone
     najwyżej RAPORT_ZALEGLY_MS temu; najnowsze na górze. Wysłać może KAŻDY z rolą z reguły zmiana.raport (lider tej linii,
     mistrz, kierownik; admin) — nie tylko ten, kto zmianę otworzył, i nie tylko na następnej zmianie: lider poszedł do domu,
     telefon padł, przyszedł dzień wolny, a kierownik ma dostać raport (recenzja 2026-10-05). Wcześniej warunek
     `lider === ja` i tylko poprzednia zmiana — raport przepadał. Po 24 h zmianę widać już tylko na Panelu („bez raportu”). */
  const RAPORT_ZALEGLY_MS = 24 * 60 * MIN;
  function zalegleRaporty(zmianyLinii, { linia, teraz, zmiany, plan, pracownik, kontrakt }) {
    const role = (pracownik && pracownik.role) || [];
    const spec = kontrakt && kontrakt.zdarzenia && kontrakt.zdarzenia['zmiana.raport'];
    if (!spec || !role.some(r => r === 'admin' || (spec.role || []).includes(r))) return [];
    return (zmianyLinii || [])
      // D67: zmiana otwarta przez lidera (zmiana.rozpoczeta — przy pierwszym odhaczeniu checklisty) albo ze starą migawką.
      .filter(z => z && z.status === 'otwarta' && z.linia === linia && ((z.dane || {}).czas_rozpoczecia || (((z.dane || {}).pozycje) || []).length))
      .map(zl => ({ zl, zmiana: zmianaPoId((zl.dane || {}).zmiana, zmiany, plan) }))
      .filter(x => x.zmiana && ms(x.zmiana.do) <= teraz && teraz - ms(x.zmiana.do) <= RAPORT_ZALEGLY_MS)
      .sort((a, b) => ms(b.zmiana.od) - ms(a.zmiana.od));
  }

  /* Granica zmiany (etap 1, recenzja 2026-10-02): do której zmiany i linii idzie formularz, ustalamy RAZ — przy
     otwarciu — i trzymamy w parametrach okna (brudnopis, przeżywa przeładowanie karty). Wysyłka bierze tylko to.
     Inaczej raport zaczęty 13:55 i wysłany 14:01 trafiłby do zmiany II, a obsada spisana na koniec zmiany — do
     następnego lidera. parametry.zmianaId / .linia już ustalone (okno wstało po przeładowaniu, raport poprzedniej
     zmiany z ekranu „Koniec”) wygrywają; puste = bieżąca zmiana i linia w chwili otwarcia.                    */
  function kontekstFormularza(parametry, zmianaTeraz, liniaTeraz) {
    const p = parametry || {};
    return { zmianaId: p.zmianaId || (zmianaTeraz && zmianaTeraz.id) || '', linia: p.linia || liniaTeraz || '' };
  }

  /* Klucz brudnopisu próby jakościowej — z ZMIANĄ (przegląd 2026-10-06). Id pozycji checklisty powtarzają się co zmianę,
     a „start” i QR to tylko wartości domyślne: brudnopis porzucony wczoraj (okno zamknięte przyciskiem zamknij) wstawał dziś przy tej samej
     pozycji z wczorajszym czasem rozpoczęcia i wczorajszym skanem — KJ liczyła taką próbę do złej zmiany. */
  function kluczBrudnopisuProby(linia, zmianaId, pozycja) {
    return `proba:${linia}:${zmianaId || '-'}:${pozycja || 'dodatkowa'}`;
  }

  // ------------------------------------------------------------ checklista

  /* Wiersze checklisty + podsumowanie. Kolor i liczby WYŁĄCZNIE z Hala.kolorChecklisty. */
  function checklista(zmianaLinii, teraz, prog) {
    const k = H().kolorChecklisty(zmianaLinii, teraz, prog);
    const d = (zmianaLinii && zmianaLinii.dane) || {};
    const wyk = d.wykonane || {}, pom = d.pominiete || {}, zwr = d.zwrocone || {};
    const opoz = new Set(k.opoznione.map(p => p.id)), blis = new Set(k.bliskie.map(p => p.id));
    const wiersze = (d.pozycje || []).map(p => {
      // Okno od–do (2026-10-26): przed godziną „od” pozycja jest widoczna, ale nie do odhaczenia (hub też odrzuci).
      const przed = !wyk[p.id] && !pom[p.id] && !!p.od && ms(p.od) > teraz;
      const stan = wyk[p.id] ? 'wykonana' : pom[p.id] ? 'pominieta' : przed ? 'przed' : opoz.has(p.id) ? 'opozniona' : blis.has(p.id) ? 'bliska' : 'czeka';
      const wpis = wyk[p.id] || pom[p.id] || null;
      return { id: p.id, nazwa: p.nazwa, typ: p.typ || 'zadanie', wymaga_qr: !!p.wymaga_qr, cel: p.cel || null,
               maszyny: p.maszyny || [], skany: p.skany || [], wymagaj_zdjecia: !!p.wymagaj_zdjecia, wymagaj_notatki: !!p.wymagaj_notatki,
               termin: p.termin, godz: godzina(p.termin), opis: p.opis || '', od: p.od || null, odGodz: p.od ? godzina(p.od) : '', stan, wpis,
               zwrot: !wpis && zwr[p.id] ? (zwr[p.id].uwagi || '') : null,        // D87: kierownik zwrócił tę pozycję — powód
               poTerminie: stan === 'wykonana' && wpis && wpis.czas && ms(wpis.czas) > ms(p.termin),
               zaMin: stan === 'czeka' || stan === 'bliska' ? Math.round((ms(p.termin) - teraz) / MIN) : null };
    }).sort((a, b) => ms(a.termin) - ms(b.termin));
    return {
      kolor: k.kolor, zrobione: k.zrobione, wszystkie: k.wszystkie,
      proc: k.wszystkie ? Math.round(k.zrobione * 100 / k.wszystkie) : 0,
      najblizsza: k.najblizsza ? { id: k.najblizsza.id, nazwa: k.najblizsza.nazwa, godz: godzina(k.najblizsza.termin),
                                   zaMin: Math.round((ms(k.najblizsza.termin) - teraz) / MIN) } : null,
      opoznione: k.opoznione.length, bliskie: k.bliskie.map(p => p.id),
      wiersze,
    };
  }

  /* Kod wpisany ręcznie w oknie skanera → tekst, jaki dałby skan naklejki. Lider przy nieczytelnej naklejce wpisuje
     sam kod maszyny („WT-01”, „ wt-01”), a Hala.odczytajKod rozumie tylko „HALA:M:WT-01” — wpisany kod był „nieznany”.
     Wielkość liter i spacje bez znaczenia; najpierw maszyny (od D51 na hali wiszą tylko ich naklejki), potem stanowiska
     i linie. Kod pełny („HALA:M:…”, qr ze słownika) i nieznany tekst wracają bez zmian (błąd pokaże sprawdzenie). */
  const bezOdstepow = s => String(s || '').replace(/\s+/g, '').toUpperCase();
  const PRZEDROSTKI = { maszyny: 'M', stanowiska: 'S', linie: 'L' };
  function kodZeSkanu(tekst, slowniki) {
    const t = String(tekst || '').trim();
    const k = H().odczytajKod(t, slowniki);
    if (k.rodzaj === 'pracownik' || k.wpis) return t;
    const m = /^HALA:([MSL]):(.+)$/.exec(bezOdstepow(t));
    const szukany = m ? m[2] : bezOdstepow(t);
    const rodzaje = Object.keys(PRZEDROSTKI).filter(r => !m || PRZEDROSTKI[r] === m[1]);
    for (const r of rodzaje) {
      const kod = Object.keys((slowniki || {})[r] || {}).find(x => bezOdstepow(x) === szukany);
      if (kod) return `HALA:${PRZEDROSTKI[r]}:${kod}`;
    }
    return t;
  }

  /* Czy zeskanowany kod potwierdza obecność na tej linii / przy tym celu pozycji.
     odczyt = Hala.odczytajKod(tekst, slowniki).                                  */
  function kodDlaLinii(odczyt, linia, cel) {
    if (!odczyt || !odczyt.rodzaj || odczyt.rodzaj === 'pracownik') {
      return { ok: false, powod: 'Nieznany kod. Zeskanuj naklejkę HALA na maszynie albo wpisz kod z naklejki.' };
    }
    if (cel) {
      if (odczyt.kod === cel) return { ok: true };
      return { ok: false, powod: `To nie ten punkt obchodu. Zeskanuj kod: ${cel}.` };
    }
    const liniaKodu = odczyt.rodzaj === 'linie' ? odczyt.kod : (odczyt.wpis && odczyt.wpis.linia) || null;
    if (!liniaKodu) return { ok: false, powod: 'Tego kodu nie ma w słowniku. Zeskanuj inną naklejkę albo zgłoś to Menedżerowi.' };
    if (linia && liniaKodu !== linia) return { ok: false, powod: `Ten kod jest z linii ${liniaKodu}. Zeskanuj kod na linii ${linia}.` };
    return { ok: true };
  }

  /* Pozycje, o których trzeba przypomnieć (żółte), a jeszcze nie przypomniano. */
  function doPrzypomnienia(wynikChecklisty, przypomniane) {
    const juz = przypomniane || new Set();
    return wynikChecklisty.wiersze.filter(w => w.stan === 'bliska' && !juz.has(w.id));
  }

  // ------------------------------------------------------------ awarie

  const KOLEJNOSC_STATUSOW = { oczekuje_potwierdzenia: 0, zgloszona: 1, przyjeta: 2, w_trakcie: 3, wstrzymana: 4 };

  /* Awarie linii (albo zgłoszone przeze mnie na innej linii) — gotowe do narysowania. */
  function awarie(lista, o) {
    const stale = o.stale || {};
    const prio = {};
    for (const p of stale.priorytety || []) prio[p.kod] = p;
    const powody = {};
    for (const p of stale.powody_wstrzymania || []) powody[p.kod] = p.nazwa;
    return (lista || [])
      .filter(a => a.linia === o.linia || (o.ja && a.dane && a.dane.zglosil === o.ja))
      .map(a => {
        const d = a.dane || {};
        const p = prio[d.priorytet] || {};
        const m = ((o.slowniki || {}).maszyny || {})[d.maszyna];
        return {
          id: a.id, numer: a.numer || '—', status: a.status, etykieta: a.etykieta || a.status, aktywny: a.aktywny,
          maszyna: d.maszyna, maszynaNazwa: (m && m.nazwa) || d.maszyna || '—', linia: a.linia,
          opis: d.opis || '', zdjecia: [].concat(d.zdjecia || []), priorytet: d.priorytet, priorytetNazwa: p.kod ? nazwaPriorytetu(p, o.slowniki, a.linia === LINIA_AWARII_MAGAZYNU) : (d.priorytet || '—'), zatrzymuje: !!p.zatrzymuje,
          mechanik: nazwaPracownika(o.pracownicy, d.mechanik),
          powodWstrzymania: d.powod_wstrzymania ? (powody[d.powod_wstrzymania] || d.powod_wstrzymania) : null,
          opisNaprawy: d.opis_naprawy || null,
          // 21.12 (właściciel): zdjęcia z naprawy (awaria.zakonczona_ur → zdjecia_naprawy) przy pytaniu „Czy linia ruszyła?”.
          zdjeciaNaprawy: [].concat(d.zdjecia_naprawy || []).filter(z => typeof z === 'string' && z),
          czasZgloszenia: d.czas_zgloszenia, godzZgloszenia: godzina(d.czas_zgloszenia),
          przestojMs: H().przestojMs(a, o.teraz),
          doPotwierdzenia: a.status === 'oczekuje_potwierdzenia',
          // Magazyn: naprawę wózka potwierdza zgłaszający (albo Lider Magazynu — dział „magazyn”); produkcja bez zmian (hub: blad_potwierdzenia_awarii).
          mozePotwierdzic: !o.magazyn || (!!o.ja && d.zglosil === o.ja) || (!!o.kierownikMag && d.dzial === DZIAL_MAGAZYNU),
          // D55: anuluje tylko zgłaszający (pomyłka) albo administrator — reszta przez UR (hub odrzuca innych).
          // R7 (2026-11-09): także kierownik zakładu (o.kierownik) — jak Hala.moznaAnulowacAwarie i blad_anulowania_awarii w hubie.
          mozeAnulowac: (a.status === 'zgloszona' || a.status === 'przyjeta') && ((!!o.ja && d.zglosil === o.ja) || !!o.admin || !!o.kierownik),
          czeka: !!a._oczekuje,
          odrzucenia: (d.odrzucenia || []).length,
        };
      })
      .sort((x, y) => (x.aktywny === y.aktywny ? 0 : x.aktywny ? -1 : 1) ||
        ((KOLEJNOSC_STATUSOW[x.status] ?? 9) - (KOLEJNOSC_STATUSOW[y.status] ?? 9)) ||
        // Właściciel 2026-11-19: grupy (aktywne, stan, zatrzymania) zostają, w nich od najnowszego zgłoszenia.
        (y.zatrzymuje - x.zatrzymuje) || String(y.czasZgloszenia || '').localeCompare(String(x.czasZgloszenia || '')));
  }

  /* Otwarta awaria tej maszyny (najstarsza) — przy zgłoszeniu podpowiadamy „Dodać do niej?” (etap 3, tekst i przyciski: etap 6b).
     Dwa zgłoszenia tej samej przerwy dublowały przestój i liczbę awarii, a mechanik jechał dwa razy. Reguła i tekst są wspólne
     z UR, KJ i Panelem (Hala.otwartaAwariaMaszyny, Hala.podpowiedzODuplikacie). */
  function aktywnaAwariaMaszyny(lista, maszyna) { return H().otwartaAwariaMaszyny(lista, maszyna); }

  function pytanieODuplikat(a, o) { return H().podpowiedzODuplikacie(a, o); }

  /* Błędy formularza awarii — pokazywane przed zapisem, żeby hub nie odrzucił zgłoszenia. */
  function sprawdzAwarie(f, stale, magazyn) {
    const bledy = [];
    if (!String(f.maszyna || '').trim()) bledy.push(magazyn ? 'Wybierz albo wpisz, który wózek.' : 'Wybierz maszynę.');
    if (!(stale && (stale.priorytety || []).some(p => p.kod === f.priorytet))) bledy.push('Wybierz priorytet.');
    // Notatka (opis) i zdjęcie są nieobowiązkowe (D47, kontrakt 1.12.0) — brak nie blokuje zgłoszenia.
    return bledy;
  }

  // ------------------------------------------------------------ jakość

  const dotyczyLinii = (alert, linia) => {
    const l = (alert.dane && alert.dane.linie) || [];
    return !l.length || l.includes(linia);
  };

  /* Alerty, które blokują ekran lidera: aktywne, dla mojej linii, jeszcze niepotwierdzone przez moją linię.
     Najstarszy pierwszy — potwierdza się je po kolei. Etap 3: alert po dacie „ważny do” jest jak wycofany
     (Hala.alertAktywny) — nie blokuje ekranu nocnej zmiany, która przyszła już po jego ważności.          */
  function alertyDoPotwierdzenia(alerty, linia, teraz) {
    const t = teraz === undefined ? Date.now() : teraz;
    return (alerty || [])
      .filter(a => H().alertAktywny(a, t) && dotyczyLinii(a, linia) && !((a.dane && a.dane.potwierdzenia) || {})[linia])
      .sort((a, b) => String((a.dane || {}).czas_publikacji || a.utworzono).localeCompare(String((b.dane || {}).czas_publikacji || b.utworzono)));
  }

  function alertyLinii(alerty, linia, teraz) {
    const t = teraz === undefined ? Date.now() : teraz;
    return (alerty || []).filter(a => dotyczyLinii(a, linia))
      .map(a => ({ id: a.id, numer: a.numer || '—', tytul: (a.dane || {}).tytul || '—', aktywny: H().alertAktywny(a, t),
                   wygasl: a.status === 'aktywny' && !H().alertAktywny(a, t),
                   potwierdzony: !!(((a.dane || {}).potwierdzenia || {})[linia]),
                   potwierdzenie: (((a.dane || {}).potwierdzenia || {})[linia]) || null,
                   czas: (a.dane || {}).czas_publikacji || a.utworzono }))
      .sort((a, b) => (a.potwierdzony - b.potwierdzony) || (b.aktywny - a.aktywny) || String(b.czas).localeCompare(String(a.czas)));
  }

  function proby(lista, linia, zrodlo, slowniki) {
    const wady = Object.assign({ [WADA_INNA.kod]: WADA_INNA }, (slowniki && slowniki.katalog_wad) || {});
    return (lista || []).filter(p => p.linia === linia && (!zrodlo || (p.dane || {}).zrodlo === zrodlo))
      .map(p => {
        const d = p.dane || {};
        const stanowisko = (((slowniki || {}).stanowiska || {})[d.stanowisko] || {}).nazwa || d.stanowisko || '';
        // D51: próba bez stanowiska ma maszynę ze skanu (qr „HALA:M:…”) — wcześniej na liście stało „—” pod „Stanowisko”.
        const kodMaszyny = d.maszyna || (/^HALA:M:(.+)$/i.exec(String(d.qr || '')) || [])[1] || '';
        const maszyna = kodMaszyny ? ((((slowniki || {}).maszyny || {})[kodMaszyny]) || {}).nazwa || kodMaszyny : '';
        return { id: p.id, czas: p.utworzono, godz: godzina(p.utworzono), dzien: dataKrotka(p.utworzono),
                 stanowisko, miejsce: stanowisko || maszyna, miejsceEtykieta: stanowisko ? 'Stanowisko' : maszyna ? 'Maszyna' : 'Miejsce',
                 sprawdzone: d.sprawdzone, zgodne: d.zgodne, braki: d.braki, zrodlo: d.zrodlo,
                 proc: d.sprawdzone ? Math.round(d.braki * 1000 / d.sprawdzone) / 10 : null,
                 wady: (d.wady || []).map(w => `${(wady[w.kod] || {}).nazwa || w.kod} ${w.ilosc}`),
                 zlecenie: (d.zlecenie && d.zlecenie.numer) || '', wnioski: d.wnioski || '', dzialania: d.dzialania || '',
                 czeka: !!p._oczekuje };
      })
      .sort((a, b) => String(b.czas).localeCompare(String(a.czas)));
  }

  function reklamacje(lista, linia, ja) {
    return (lista || []).filter(r => r.linia === linia)
      .map(r => {
        const d = r.dane || {};
        return { id: r.id, numer: r.numer || '—', otwarta: r.status === 'otwarta', opis: d.opis || '', klient: d.klient || '',
                 wyrob: d.kod_wyrobu || '', partia: d.partia || '', czas: d.czas_rejestracji || r.utworzono,
                 przeczytana: !!((d.odczyty || {})[ja]), zdjecia: d.zdjecia || [] };
      })
      .sort((a, b) => (a.przeczytana - b.przeczytana) || (b.otwarta - a.otwarta) || String(b.czas).localeCompare(String(a.czas)));
  }

  /* KONTRAKT §6.3: zgodne + braki = sprawdzone, suma wad ≤ braki, wady tylko z katalogu. */
  function sprawdzProbe(f, slowniki) {
    const bledy = [];
    const liczba = v => (v === '' || v === null || v === undefined ? NaN : Number(v));
    const s = liczba(f.sprawdzone), z = liczba(f.zgodne), b = liczba(f.braki);
    const calk = v => Number.isInteger(v) && v >= 0;
    if (!calk(s) || s < 1) bledy.push('Wpisz, ile sztuk sprawdzono.');
    // Braki liczone z kafelków wad (UI etap 2, W.liczbyProby): za dużo wad to błąd w wadach, nie „wpisz zgodne”.
    if (calk(s) && calk(b) && b > s) bledy.push(`Braków (${b}) jest więcej niż sprawdzonych sztuk (${s}). Popraw wady albo liczbę sprawdzonych.`);
    else {
      if (!calk(z)) bledy.push('Wpisz liczbę sztuk zgodnych.');
      if (!calk(b)) bledy.push('Wpisz liczbę braków (0, gdy brak).');
      if (calk(s) && calk(z) && calk(b) && z + b !== s) bledy.push(`Zgodne + braki = ${z + b}, a sprawdzono ${s}. Popraw liczby.`);
    }
    const katalog = Object.assign({ [WADA_INNA.kod]: WADA_INNA }, (slowniki && slowniki.katalog_wad) || {});   // D56
    let suma = 0;
    for (const w of f.wady || []) {
      if (!katalog[w.kod]) bledy.push(`Wady „${w.kod}” nie ma w katalogu.`);
      if (!Number.isInteger(w.ilosc) || w.ilosc < 1) bledy.push('Ilość wady musi być liczbą większą od zera.');
      suma += w.ilosc || 0;
    }
    if (calk(b) && suma > b) bledy.push(`Wad (${suma}) jest więcej niż braków (${b}).`);
    return bledy;
  }

  // ------------------------------------------------------------ raport końcowy (KONTRAKT §6.4)

  const wZmianie = (czas, zmiana) => !!czas && ms(czas) >= ms(zmiana.od) && ms(czas) < ms(zmiana.do);

  /* Raport składany z tego, co telefon ma w hala.obiekty(…). Pola zgodnie z §6.4;
     Panel czyta je wszystkie jako opcjonalne, brak pokazuje jako „—”.             */
  function raport(o) {
    const { linia, zmiana, teraz } = o;
    const zl = o.zmianaLinii || { dane: {} };
    const d = zl.dane || {};
    // D67: checklista z checklist-zleceń tej zmiany (o.checklista); bez niej — jak dawniej z migawki w zmianie na linii.
    const lista = o.checklista && ((o.checklista.dane || {}).pozycje || []).length ? o.checklista : zl;
    const dl = lista.dane || {};
    const k = H().kolorChecklisty(lista, teraz, 0);
    const wyk = dl.wykonane || {}, pom = dl.pominiete || {};
    const opoznione = (dl.pozycje || []).filter(p =>
      (wyk[p.id] && wyk[p.id].czas && ms(wyk[p.id].czas) > ms(p.termin)) ||
      (!wyk[p.id] && !pom[p.id] && ms(p.termin) < teraz)).map(p => p.id);

    // Awarie, których przestój zachodzi na tę zmianę (także zgłoszone wcześniej i wciąż aktywne). Etap 3 (D37, raport
    // wersja 2): anulowane (fałszywy alarm) pomijamy, a przestój liczy Hala — przycięty do godzin TEJ zmiany (noc, która
    // przeszła na rano, nie dubluje się w obu raportach), „teraz” najwyżej do końca zmiany (raport za zmianę I wysłany
    // o 14:30 nie dolicza pół godziny zmiany II). Nowe pole przestoj_min = przestój LINII (nakładające się awarie raz).
    const awarieZmiany = (o.awarie || []).filter(a => {
      const ad = a.dane || {};
      if (a.linia !== linia || a.status === 'anulowana' || !ad.czas_zgloszenia || ms(ad.czas_zgloszenia) >= ms(zmiana.do)) return false;
      return !ad.czas_potwierdzenia || ms(ad.czas_potwierdzenia) >= ms(zmiana.od);
    }).sort((a, b) => String(a.dane.czas_zgloszenia).localeCompare(String(b.dane.czas_zgloszenia)));
    const doKonca = Math.min(teraz, ms(zmiana.do));
    const linii = H().kpiAwarii(o.awarie || [], { od: zmiana.od, do: zmiana.do, teraz: doKonca, linia });

    const probyZmiany = (o.proby || []).filter(p => p.linia === linia && wZmianie(p.utworzono, zmiana));
    const obsada = d.obsada || null;
    return {
      wersja: 2,
      linia, zmiana: zmiana.id, lider: o.lider,
      obsada: { planowana: obsada ? obsada.planowana : null, obecna: obsada ? obsada.obecna : null,
                zdarzenia: (d.zdarzenia_obsady || []).length },
      checklista: { zrobione: k.zrobione, wszystkie: k.wszystkie, opoznione, pominiete: Object.keys(pom) },
      awarie: awarieZmiany.map(a => ({
        id: a.id, numer: a.numer || null, maszyna: a.dane.maszyna, status: a.status,
        przestoj_min: Math.floor(H().przestojWOknieMs(a, zmiana.od, zmiana.do, doKonca) / MIN) })),
      przestoj_min: Math.floor(linii.przestojMs / MIN),
      proby: { liczba: probyZmiany.length,
               sprawdzone: probyZmiany.reduce((s, p) => s + (p.dane.sprawdzone || 0), 0),
               braki: probyZmiany.reduce((s, p) => s + (p.dane.braki || 0), 0) },
      alerty_potwierdzone: (o.alerty || []).filter(a => {
        const p = ((a.dane || {}).potwierdzenia || {})[linia];
        return p && wZmianie(p.czas, zmiana);
      }).map(a => a.id),
      bhp: { zgloszenia: (o.bhp || []).filter(b => b.linia === linia && wZmianie((b.dane || {}).czas_zgloszenia, zmiana)).length },
      uwagi: String(o.uwagi || '').trim(),
    };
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

  /* Odpowiedź tekstowa z okna L.zapytaj (powód, notatka, działania BHP). Hub odrzuca pole dłuższe niż `maks` z kontraktu
     (hala.py: pole bez `maks` — 10000) i zapis wraca jako „odrzucony”, a wpisany tekst przepada. Dlatego okno bierze limit
     z kontraktu (maxlength + licznik) i sprawdza go przed zapisem (przegląd 2026-10-07). Pola, którego kontrakt nie zna
     (np. kontrakt jeszcze niewczytany), pilnujemy najmniejszym limitem z kontraktu — 1000. */
  function maksPola(kontrakt, typ, pole) {
    const p = ((((kontrakt || {}).zdarzenia || {})[typ] || {}).pola || {})[pole];
    if (!p) return 1000;
    return typeof p.maks === 'number' && p.maks > 0 ? p.maks : 10000;
  }
  const licznikZnakow = (tekst, maks) => `${String(tekst || '').length} / ${maks}`;
  function sprawdzOdpowiedz(tekst, { wymagane, maks } = {}) {
    const t = String(tekst || '').trim();
    if (wymagane && !t) return { tekst: t, blad: 'Wpisz odpowiedź.' };
    if (maks && t.length > maks) return { tekst: t, blad: `Za długie: ${liczebnik(t.length, 'znak', 'znaki', 'znaków')}, najwyżej ${maks}. Skróć tekst.` };
    return { tekst: t, blad: null };
  }

  /* Nazwa typu zdarzenia dla człowieka („Nie wysłane”, komunikat „serwer nie przyjął”). Własne słowa Lidera tam, gdzie są krótsze
     niż w kontrakcie; inne typy (awaria.komentarz, zgloszenie.utworzone, narzedzia.*, zlecenie.przekazane — wysyłają je wspólne moduły)
     biorą opis z kontraktu jak UR i KJ (opisTypu), a nie surowy kod „awaria.komentarz” (audyt 2026-11-30). */
  const NAZWY_TYPOW = {
    'zlecenie.postep': 'Skan maszyny', 'zlecenie.wykonane': 'Zrobione (zadanie)', 'zlecenie.przyjete': 'Przyjmuję', 'zlecenie.odrzucone': 'Nie mogę',
    'zlecenie.cofniete': 'Cofnięcie czynności',
    'awaria.zgloszona': 'Zgłoszenie awarii', 'awaria.potwierdzona': 'Potwierdzenie naprawy',
    'awaria.potwierdzenie_odrzucone': 'Odrzucenie naprawy', 'awaria.anulowana': 'Odwołanie awarii', 'awaria.komentarz': 'Notatka do awarii',
    'zmiana.rozpoczeta': 'Otwarcie zmiany', 'checklista.pozycja_wykonana': 'Odhaczenie pozycji',
    'zlecenie.pozycja_wykonana': 'Odhaczenie pozycji', 'zlecenie.pozycja_pominieta': 'Pominięcie pozycji', 'zlecenie.pozycja_cofnieta': 'Cofnięcie pozycji',
    'checklista.pozycja_cofnieta': 'Cofnięcie pozycji', 'checklista.pozycja_pominieta': 'Pominięcie pozycji',
    'zmiana.przekazanie': 'Przekazanie zmiany', 'zmiana.raport': 'Raport zmiany', 'zmiana.przekazanie_odczytane': 'Odczyt przekazania',
    'proba.zarejestrowana': 'Próba', 'alert.potwierdzony': 'Potwierdzenie alertu', 'reklamacja.odczytana': 'Odczyt reklamacji',
    'obsada.zgloszona': 'Obsada', 'obsada.zdarzenie': 'Zdarzenie obsady', 'bhp.audyt': 'Audyt BHP',
    'bhp.zgloszenie': 'Zgłoszenie BHP', 'bhp.zamkniete': 'Zamknięcie BHP',
  };
  function nazwaTypu(typ, kontrakt) {
    if (NAZWY_TYPOW[typ]) return NAZWY_TYPOW[typ];
    const opis = ((((kontrakt || {}).zdarzenia || {})[typ]) || {}).opis;
    return (opis && String(opis).split(/[.—(]/)[0].trim()) || typ;
  }

  /* Ekran z adresu dotkniętego powiadomienia (data.adres z huba, np. '#zlecenia', '#jakosc') — jak w UR, KJ i Panelu.
     Lider nie trzyma ekranu w adresie strony, więc '#…' zamieniamy na nazwę ekranu; pusty albo nieznany → null (ekran
     zostaje). Przegląd 2026-10-07: dotknięcie pusha „Zlecenie od kierownika” tylko otwierało aplikację. */
  function ekranZAdresu(adres, ekrany) {
    const nazwa = String(adres || '').replace(/^#/, '').split('/')[0];
    return nazwa && (ekrany || []).includes(nazwa) ? nazwa : null;
  }

  // ------------------------------------------------------------ RCP: sprawdzanie ludzi zmiany (D96)

  /* Ekran „Ludzie ze zmiany” mają Lider, Mistrz, Lider Produkcji SP, Lider Magazynu (zespół działu), kierownik i administrator (serwer: te same
     role, inne dostają 403). Pracownik Magazynu nie (przegląd 5.12, decyzja właściciela: kolegów sprawdza Lider Magazynu). To tylko
     potwierdzanie obecności — pełne RCP (godziny, zatwierdzanie, korekty) jest w Panelu: kierownik i administrator. */
  // 1.54.0 (właściciel 2026-12-18): Prezes ogląda ekran jak Kierownik zakładu (serwer: tylko GET), bez „Sprawdzone” i „Potwierdzam zmianę”.
  const ROLE_RCP = ['lider', 'mistrz', 'brygadzista_sp', 'kierownik_mag', 'kierownik', 'admin', 'prezes'];
  const mozeRcp = pracownik => ((pracownik && pracownik.role) || []).some(r => ROLE_RCP.includes(r));

  /* Osoba ze zmiany → wiersz ekranu: znaczniki odbić (wszedł, spóźnienie, wyszedł, w pracy, braki) i czy trzeba dopisać uwagę. */
  function rcpOsoba(o) {
    const znaczniki = [];
    if (o.brak_wejscia) znaczniki.push({ tekst: 'Brak wejścia', rodzaj: 'uwaga' });
    if (o.wejscie) znaczniki.push({ tekst: `Wszedł ${godzina(o.wejscie)}` });
    if (o.spoznienie_min > 0) znaczniki.push({ tekst: `Spóźnienie ${o.spoznienie_min} min`, rodzaj: 'uwaga' });
    if (o.wyjscie) znaczniki.push({ tekst: `Wyszedł ${godzina(o.wyjscie)}` });
    else if (o.brak_wyjscia) znaczniki.push({ tekst: 'Brak wyjścia', rodzaj: 'uwaga' });
    else if (o.w_pracy) znaczniki.push({ tekst: 'W pracy' });
    return { id: o.id, nazwa: o.nazwa, znaczniki, sprawdzone: o.sprawdzone || null,
             uwaga: !!(o.brak_wejscia || o.brak_wyjscia || o.spoznienie_min > 0) };
  }

  /* Stan ekranu: ile osób, ile sprawdzonych i czy można potwierdzić zmianę (wszyscy sprawdzeni + notatka; zmiana bez ludzi — samą notatką). */
  function rcpPodsumowanie(stan, notatka, mojePotwierdzenie) {
    const osoby = (stan && stan.osoby) || [];
    const sprawdzone = osoby.filter(o => o.sprawdzone).length;
    const zostalo = osoby.length - sprawdzone;
    const pusta = !String(notatka || '').trim();
    return { razem: osoby.length, sprawdzone, zostalo, potwierdzone: !!mojePotwierdzenie,
             mozna: !mojePotwierdzenie && zostalo === 0 && !pusta,
             podpowiedz: mojePotwierdzenie ? 'Zmiana potwierdzona.' : zostalo ? `Zostało do sprawdzenia: ${zostalo}.` : pusta ? 'Napisz notatkę do zmiany.' : '' };
  }

  // ------------------------------------------------------------ audyt 2026-10-12 (jedna linia, D51)

  /* Zakład z jedną linią (D51: w zakładzie GK jedna linia „Hala”, schowana w Panelu). Wtedy wybór linii, dopiski
     „na linii FH6” i „przesunięcie między liniami” nic nie mówią — Lider ich nie pokazuje. Dwie albo więcej linii
     (starsze dane, --demo) — wszystko jak dotąd. */
  function wieleLinii(slowniki) {
    return Object.keys((slowniki && slowniki.linie) || {}).length > 1;
  }

  /* Pusty stan listy awarii. Magazyn (D92) nie ma linii i zgłasza wózki — „awarii wózków”, nie „na linii” (przegląd graficzny 2026-12-06). */
  function pustyStanAwarii(wieleLinii, magazyn) {
    return `Brak aktywnych awarii${magazyn ? ' wózków' : wieleLinii ? ' na linii' : ''}. Gdy coś stanie, zgłoś awarię na górze ekranu.`;   // „na górze” = czerwony przycisk „Zgłoś awarię”
  }

  /* Nazwa priorytetu awarii na ekranie. Przy jednej linii (D51) stoi maszyna, nie „linia” — „Zatrzymanie linii”
     myliło (lider zgłasza jedną maszynę, reszta hali pracuje), więc priorytet zatrzymujący to „Maszyna stoi”.
     Kod w zdarzeniu bez zmian (zatrzymanie), Panel i UR mówią tak samo. */
  function nazwaPriorytetu(p, slowniki, magazyn) {
    if (!p) return '—';
    // Magazyn (2026-11-26) zgłasza wózek widłowy, nie maszynę na linii — zatrzymujący priorytet to „Wózek stoi”.
    if (p.zatrzymuje && magazyn) return 'Wózek stoi';
    return p.zatrzymuje && !wieleLinii(slowniki) ? 'Maszyna stoi' : (p.nazwa || p.kod || '—');
  }
  /* Co rusza po naprawie: „Czy maszyna ruszyła?” przy jednej linii, „Czy linia ruszyła?” przy wielu. */
  const coStoi = slowniki => (wieleLinii(slowniki) ? 'linia' : 'maszyna');
  /* Co ruszyło po naprawie, z odmianą (test 1–9.12): Magazyn zgłasza wózki — „wózek ruszył”, nie „linia ruszyła”. */
  const ruszyl = (slowniki, magazyn) => (magazyn ? 'wózek ruszył' : `${coStoi(slowniki)} ruszyła`);

  /* Rodzaje zdarzeń obsady do wyboru: przy jednej linii bez „Przesunięcie między liniami” — nie ma dokąd przesunąć,
     a lista „Na linię” była pusta. */
  function rodzajeZdarzenObsady(stale, slowniki) {
    const rodzaje = (stale && stale.rodzaje_zdarzen_obsady) || [];
    return wieleLinii(slowniki) ? rodzaje : rodzaje.filter(r => r.kod !== 'przesuniecie');
  }

  /* Skan w próbie: kod stanowiska albo MASZYNY tej linii. Od D51 maszyny nie mają stanowiska — wcześniej skan maszyny
     dawał „Ten kod nie wskazuje stanowiska” i dowód obecności przepadał. Maszyna bez stanowiska = sam dowód obecności
     (qr), stanowisko puste. Kod linii nic nie wskazuje. */
  function skanProby(odczyt, linia) {
    const ok = kodDlaLinii(odczyt, linia);
    if (!ok.ok) return { ok: false, powod: ok.powod };
    if (odczyt.rodzaj === 'stanowiska') return { ok: true, stanowisko: odczyt.kod };
    if (odczyt.rodzaj === 'maszyny') return { ok: true, stanowisko: (odczyt.wpis && odczyt.wpis.stanowisko) || '' };
    return { ok: false, powod: 'To kod linii. Zeskanuj naklejkę na maszynie.' };
  }

  /* Klucz brudnopisu formularza — ze ZMIANĄ (jak kluczBrudnopisuProby). Formularz zamknięty przyciskiem zamknij zostawia brudnopis, a bez
     zmiany w kluczu wstawał po dniach: AWARIA otwierała się z wczorajszą maszyną, priorytetem i notatką, i jedno dotknięcie
     „Wyślij” szło do UR ze starymi danymi. dopisek — osobny brudnopis, np. zgłoszenie BHP z konkretnego audytu: inaczej
     stary brudnopis „+ Zgłoszenie BHP” przykrywał niezgodności wpisane przez audyt. */
  function kluczBrudnopisu(rodzaj, linia, zmianaId, dopisek) {
    return `${rodzaj}:${linia || '-'}:${zmianaId || '-'}${dopisek ? ':' + dopisek : ''}`;
  }

  /* Zmiana formularza przy wysyłce (granica zmiany, etap 1): zapamiętane id → TA zmiana albo null, gdy jej już nie da się
     odtworzyć (ktoś zmienił godziny zmian) — nigdy po cichu bieżąca, bo wtedy raport zmiany I szedł do zmiany II.
     Bez zapamiętanego id (formularz poza zmianą) — bieżąca. */
  function zmianaFormularza(zmianaId, zmiany, zmianaTeraz, plan) {
    return zmianaId ? zmianaPoId(zmianaId, zmiany, plan) : (zmianaTeraz || null);
  }

  /* „3 zapisy czekają na wysłanie”, „5 zapisów czeka na wysłanie” (wcześniej „3 czeka na wysłanie”). */
  const czekaNaWyslanie = n => `${liczebnik(n, 'zapis czeka', 'zapisy czekają', 'zapisów czeka')} na wysłanie`;

  /* Ekran logowania na wspólnym telefonie: czyje zapisy czekają. Bez „czeka na Jan Kowalski” (mianownik po „na”)
     i bez „po jej zalogowaniu”, które przy dwóch osobach nie mówiło, czyim. */
  function opisCzekajacych(moje, inne, kto) {
    const czesci = [];
    if (moje && kto) czesci.push(`${kto} — ${moje}`);
    if (inne > 0) czesci.push(`inna osoba — ${inne}`);
    return czesci.length ? `Zapisy czekające na wysłanie: ${czesci.join(', ')}. Wyślą się, gdy zaloguje się ich autor.` : '';
  }

  /* Awaria zakończona na zmianie od `od`: liczy się chwila zamknięcia (potwierdzenie albo anulowanie), a nie `zmieniono` —
     notatka UR dopisana do wczoraj zamkniętej awarii przesuwała `zmieniono` i awaria wracała do „Zakończone na tej zmianie”. */
  function zakonczonaNaZmianie(a, od) {
    if (!a || a.aktywny) return false;
    const d = a.dane || {};
    return ms(d.czas_potwierdzenia || d.czas_anulowania || a.zmieniono) >= od;
  }

  // ------------------------------------------------------------ UI etap 2 (2026-10-12, wybór właściciela)

  /* Przyciski pod checklistą — każda czynność w jednym miejscu. Próba i zgłoszenie BHP są na ekranie Jakość („+ Próba”,
     „+ Zgłoszenie BHP”), obsadę i audyt BHP otwierają pozycje checklisty. Zostaje „Zdarzenie obsady” (checklista go nie ma)
     i wejście do obsady albo audytu tylko wtedy, gdy checklista (otwarta albo szablon do otwarcia) nie ma pozycji tego typu:
     prawdziwy hub startuje bez szablonu „standard” i bez tego wejścia obsady ani audytu nie dałoby się w ogóle wysłać. */
  function przyciskiZmiany(pozycje) {
    const typy = new Set((pozycje || []).map(p => p && p.typ));
    const w = [];
    if (!typy.has('obsada')) w.push({ a: 'obsada', nazwa: 'Obsada' });
    w.push({ a: 'zdarzenie-obsady', nazwa: 'Zdarzenie obsady' });
    if (!typy.has('bhp')) w.push({ a: 'audyt-bhp', nazwa: 'Audyt BHP' });
    return w;
  }

  /* Czy w zgłoszeniu awarii coś już jest (maszyna, priorytet, notatka, zdjęcie). */
  const zgloszenieZaczete = d => !!d && !!(d.maszyna || d.priorytet || String(d.opis || '').trim() || (d.zdjecia || []).length);

  /* Formularz „Zgłoś awarię” stoi na górze ekranu Awaria, w treści ekranu — a ekran przerysowuje się co 20 s i po każdym
     zdarzeniu. Budujemy go od nowa tylko, gdy trzeba: pierwszy raz, po zmianie linii albo na nowej zmianie, ale wtedy
     tylko PUSTY. Zaczęte o 13:59 zgłoszenie nie może zniknąć liderowi spod palców o 14:00 — awaria nie należy do zmiany,
     więc wysyła się normalnie. obecny = { linia, zmianaId, dane } albo null. */
  function przebudowacZgloszenie(obecny, linia, zmianaId) {
    if (!obecny || obecny.linia !== linia) return true;
    return obecny.zmianaId !== zmianaId && !zgloszenieZaczete(obecny.dane);
  }

  /* Ekran Awaria od 2026-12-12 (audyt H-23, decyzja właściciela): aktywne awarie stoją na górze, a formularz zgłoszenia jest zwinięty pod
     jednym czerwonym przyciskiem „Zgłoś awarię”. wybor = co lider sam wybrał (true rozwinął, false zwinął, null nic) — bez wyboru formularz
     jest rozwinięty tylko wtedy, gdy zgłoszenie jest zaczęte (brudnopis z maszyną, priorytetem, notatką albo zdjęciem nie może się schować). */
  const zgloszenieRozwiniete = (wybor, dane) => (wybor === null || wybor === undefined ? zgloszenieZaczete(dane) : !!wybor);
  const napisZgloszenia = dane => (zgloszenieZaczete(dane) ? 'Dokończ zgłoszenie awarii' : 'Zgłoś awarię');
  /* Aktywne awarie na ekranie: najpierw te, które czekają na TĘ osobę („Czy maszyna ruszyła?” — naprawa skończona, przestój dalej się liczy),
     potem reszta w dotychczasowej kolejności (W.awarie). stoi = ile z nich zatrzymuje maszynę albo linię. */
  function awarieNaEkranie(aktywne) {
    const lista = aktywne || [];
    const doPotwierdzenia = lista.filter(w => w.doPotwierdzenia && w.mozePotwierdzic);
    const reszta = lista.filter(w => !(w.doPotwierdzenia && w.mozePotwierdzic));
    return { doPotwierdzenia, reszta, razem: lista.length, stoi: lista.filter(w => w.zatrzymuje).length };
  }
  /* Plakietka przy „Aktywne awarie” (test nocny 20.12, jak Zakład P11 i UR napisStoiListy): liczy MASZYNY i LINIE, nie awarie —
     dwie awarie jednej maszyny dawały „Stoi: 2”. Przy jednej linii (D51) — same maszyny; Magazyn — wózki. '' gdy nic nie stoi. */
  function napisStoiListy(wiersze, slowniki, magazyn) {
    const stoja = (wiersze || []).filter(w => w && w.zatrzymuje);
    if (!stoja.length) return '';
    const maszyn = new Set(stoja.map(w => w.maszyna)).size, linii = new Set(stoja.map(w => w.linia)).size;
    if (magazyn) return `Stoi wózków: ${maszyn}`;
    return wieleLinii(slowniki) ? `Stoi linii: ${linii} · maszyn: ${maszyn}` : `Stoi maszyn: ${maszyn}`;
  }

  /* Próba (UI etap 2): braki = suma kafelków wad — bez osobnego pola „Braki” (lider liczył je dwa razy: w kafelkach
     i w polu), zgodne = sprawdzone − braki. Pole `braki` w zdarzeniu zostaje (kontrakt, raport §6.4, Panel) — z sumą.
     Za dużo braków → zgodne NaN, a sprawdzProbe mówi, co poprawić. */
  function liczbyProby(sprawdzone, wady) {
    const braki = Object.values(wady || {}).reduce((s, n) => s + (Number.isInteger(n) && n > 0 ? n : 0), 0);
    const s = sprawdzone === '' || sprawdzone === null || sprawdzone === undefined ? NaN : Number(sprawdzone);
    return { sprawdzone: s, braki, zgodne: Number.isInteger(s) && s >= braki ? s - braki : NaN };
  }

  /* Kafelek maszyny w zgłoszeniu awarii (UI etap 3): nazwa duża, kod mały. Lider szuka „Wtryskarka 2”, nie „WT-02” —
     kod jest na etykiecie QR, a nie w głowie. Maszyna bez nazwy — sam kod, raz. */
  const kafelekMaszyny = m => {
    const kod = String((m && m.kod) || ''), nazwa = String((m && m.nazwa) || '').trim();
    return nazwa && nazwa !== kod ? { duzy: nazwa, maly: kod } : { duzy: kod, maly: '' };
  };

  /* „Nie wysłane” (recenzja 7.12, nr 3): liczba czekających przerysowuje pusty ekran (W22), ale nie listę odrzuconych —
     tam każdy krok wysyłki dawał „Wczytuję…” i zwijał rozwinięte wpisy. Ta sama reguła co rdzen.js → pasek.ustawKolejke. */
  const bezOdrzuconych = k => !((k && k.odrzucone) || 0) && !((k && k.plikiOdrzucone) || 0);

  // ------------------------------------------------------------ Spedycja (właściciel 17.12.2026)

  /* Ekran „Spedycja” (Więcej): Lider i Pracownicy Magazynu widzą trasy Panelu SP od dziś do +7 dni — co i dla kogo załadować. Tylko odczyt: zmienia
     Spedytor w Panelu SP. (Właściciel 17.12: nikt inny z hali — bez Kierownika zakładu; Menedżer technicznie.) Te same role sprawdza serwer (lider/serwer/rozszerzenie.py → ROLE_SPEDYCJI + admin); inne dostają 403. */
  const ROLE_SPEDYCJI = ['kierownik_mag', 'pracownik_mag', 'admin'];
  const mozeSpedycje = pracownik => ((pracownik && pracownik.role) || []).some(r => ROLE_SPEDYCJI.includes(r));
  /* Właściciel 17.12: „podgląd tras u magazyniera na wierzchu, nie w Więcej” — profil Magazynu ma w pasku Zmianę, Awarie i Zadania, więc
     Spedycja wchodzi jako czwarty ekran (STYL-GK §8: najwyżej 4 + Więcej). Admin i inni z dostępem mają pełny pasek — u nich Spedycja zostaje w Więcej. */
  const spedycjaNaPasku = pracownik => profilMagazynu(pracownik) && mozeSpedycje(pracownik);
  // Słownik kolorów (STYL-GK §1b): zaplanowane — szary, w toku — niebieski, koniec pracy — zielony, nie udało się — czerwony.
  const STAN_TRASY = { planowana: { tekst: 'Planowana', klasa: 'neutral' }, w_toku: { tekst: 'W trasie', klasa: 'info' },
                       zakonczona: { tekst: 'Zakończona', klasa: 'ok' } };
  const STAN_PUNKTU = { oczekuje: null, dostarczone: { tekst: 'Dostarczone', klasa: 'ok' }, nieudane: { tekst: 'Nieudane', klasa: 'alarm' } };
  const DNI_TYGODNIA = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
  // Panel SP wysyła migawkę po każdej zmianie tras, a bez zmian co 30 min — dopiero dłuższa cisza znaczy, że dane mogą być stare.
  const SPEDYCJA_NIEAKTUALNA_MS = 40 * MIN;
  const DNI_TYGODNIA_SPEDYCJI = 7;                         // „Tydzień”: od dziś do dziś + 7 dni (właściciel 18.12)
  const ZAKLADKI_SPEDYCJI = [{ kod: 'dzis', tekst: 'Dziś' }, { kod: 'jutro', tekst: 'Jutro' }, { kod: 'tydzien', tekst: 'Tydzień' }];

  const NAPIS_WZ_BEZ_NUMERU = 'Odczytaj numer na WZ';     // trasy_wz.py NAPIS_BEZ_NUMERU (Panel SP)

  /* „2026-12-17” → „czwartek, 17.12.2026” (§1d pkt 6: pełna data z rokiem). Dzień tygodnia z samej daty kalendarzowej (UTC), bez strefy. */
  function naglowekDnia(dzien) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dzien || '');
    if (!m) return String(dzien || '');
    return `${DNI_TYGODNIA[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()]}, ${m[3]}.${m[2]}.${m[1]}`;
  }
  const dzienPo = (dzien, n) => {
    const [r, mi, d] = dzien.split('-').map(Number);
    return new Date(Date.UTC(r, mi - 1, d + n)).toISOString().slice(0, 10);
  };

  /* Trasa z migawki → karta: plakietka „Nr …”, kierowca i auto (pogrubione — §1d pkt 9), wyjazd, stan; punkty w kolejności rozwozu.
     Właściciel 17.12 (po pierwszej wersji): magazynier ma widzieć kolejność rozładunku — numer 1, 2, 3…, przy ostatnim „ostatni” — i pod listą
     zdanie o załadunku (ładuje się od końca: towar ostatniego punktu w głąb auta, punktu 1 — przy drzwiach). Kolejność = kolejność punktów
     w Panelu SP (migawka idzie według `kolejnosc`). 1.49.0: zdjęcia WZ Spedytora przy punkcie (`wz_zdjecia`; starszy Panel SP — bez pola, bez miniatur).
     1.52.0: także pliki WZ (PDF, skan) — `plik: true` i `nazwa` (z `typ`/`nazwa` migawki; starszy Panel SP pól nie ma — jak zdjęcie). */
  function trasaSpedycji(t) {
    const wejscie = t.punkty || [];
    const punkty = wejscie.map((p, i) => ({
      lp: i + 1, ostatni: wejscie.length > 1 && i === wejscie.length - 1,
      klient: p.klient || '—', miasto: p.miasto || '', towar: p.towar || '', zamowienie: p.zamowienie || '',
      wz: (p.wz || []).join(', '), stan: STAN_PUNKTU[p.status] || null,
      zdjecia: (Array.isArray(p.wz_zdjecia) ? p.wz_zdjecia : []).filter(z => z && typeof z.id === 'string' && z.id)
        .map(z => ({ id: z.id, jest: z.jest !== false, podpis: z.numer ? (/^WZ\b/i.test(z.numer) ? z.numer : `WZ ${z.numer}`) : NAPIS_WZ_BEZ_NUMERU,
          // 1.52.0: plik WZ inny niż zdjęcie (PDF, skan…) — `typ` spoza image/* z migawki; zamiast miniatury ikona i nazwa pliku.
          plik: typeof z.typ === 'string' && !!z.typ && !/^image\//i.test(z.typ), nazwa: typeof z.nazwa === 'string' ? z.nazwa : '',
          pdf: z.typ === 'application/pdf' })),
    }));
    // Właściciel 17.12: WZ bez numeru (Spedytor wgrał samo zdjęcie, program nie odczytał numeru) — zamiast numeru „Odczytaj numer na WZ”.
    punkty.forEach(p => { p.bezNumeru = p.zdjecia.some(z => z.podpis === NAPIS_WZ_BEZ_NUMERU); });
    const zaladunek = punkty.length > 1
      ? `Ładuj od końca: najpierw towar na punkt ${punkty.length} (ostatni), na koniec na punkt 1 — ma stać najbliżej drzwi.` : '';
    const auto = [t.auto, t.rejestracja].filter(Boolean).join(' ');
    // Godzina „7:05” z Panelu SP → „07:05”, żeby kolejność tras dnia liczyła się po tekście.
    // 17.12 (w4): bez godziny wpisanej na trasie — domyślna z planu GK Strefa Płyt (`wyjazd_plan`; starszy program pola nie wysyła).
    const wyj = t.wyjazd || t.wyjazd_plan;
    const godz = wyj ? String(wyj).padStart(5, '0') : '';
    return { nr: t.nr || '', nazwa: t.nazwa || '', dzien: t.data, godz, kierowca: t.kierowca || 'Bez kierowcy', auto: auto || 'Bez auta',
             wyjazd: godz ? `Wyjazd ${godz}` : 'Bez godziny wyjazdu', stan: STAN_TRASY[t.status] || STAN_TRASY.planowana,
             punkty, zaladunek, ilePunktow: liczebnik(punkty.length, 'punkt', 'punkty', 'punktów'), ...stanZaladunku(t.zaladunek_stan),
             klucz: `${t.data}/${t.nr || ''}` };
  }

  /* 21.12 (dzień testów): `zaladunek_stan` z huba (stan_zaladunku_trasy) → plakietka „Załadowane HH:MM · osoba” albo podpowiedź, dlaczego
     zadanie „Załaduj auto” jeszcze nie powstało. Starszy hub pola nie wysyła — bez plakietki i podpowiedzi. */
  const POWODY_ZALADUNKU = { poza_baza: 'auto jest poza bazą', bez_punktow: 'trasa nie ma jeszcze punktów' };
  function stanZaladunku(z) {
    if (!z || typeof z !== 'object') return { zaladowane: '', czekaZaladunek: '' };
    if (z.stan === 'zaladowane') {
      const godz = z.kiedy && !isNaN(ms(z.kiedy)) ? godzina(z.kiedy) : '';
      return { zaladowane: ['Załadowane' + (godz ? ` ${godz}` : ''), z.kto].filter(Boolean).join(' · '), czekaZaladunek: '' };
    }
    if (z.stan !== 'czeka') return { zaladowane: '', czekaZaladunek: '' };
    const powod = z.powod === 'auto_w_trasie' ? `auto kończy trasę${z.trasa ? ` Nr ${z.trasa}` : ''}` : POWODY_ZALADUNKU[z.powod];
    return { zaladowane: '', czekaZaladunek: `Zadanie „Załaduj auto” jeszcze nie powstało — ${powod || 'czeka na gotowość auta'}.` };
  }

  /* Odpowiedź serwera ({spedycja, przyjeto}) → ekran. zakladka: dzis | jutro | tydzien.
     Właściciel 18.12 (po audycie): „Tydzień” = wszystkie trasy od dziś do 7 dni naprzód (dziś i jutro też), licznik tak samo — wcześniej
     same dni po jutrze, więc przy trasach tylko na jutro zakładka pokazywała 0.
     Trasy dnia po godzinie wyjazdu (bez godziny na końcu), potem po numerze. */
  function spedycja(odp, teraz, zakladka) {
    const m = odp && odp.spedycja;
    const dzis = H().dzienZakladu(teraz), jutro = dzienPo(dzis, 1);
    const wybrana = ZAKLADKI_SPEDYCJI.some(z => z.kod === zakladka) ? zakladka : 'dzis';
    const zaTydzien = dzienPo(dzis, DNI_TYGODNIA_SPEDYCJI);
    const doKtorej = kod => d => (kod === 'dzis' ? d === dzis : kod === 'jutro' ? d === jutro : d >= dzis && d <= zaTydzien);
    const trasy = ((m && m.trasy) || []).filter(t => t && t.data >= dzis).map(trasaSpedycji);
    const klucz = t => `${t.dzien} ${t.godz || '~'}`;        // „~” za cyframi — trasa bez godziny na końcu dnia
    const kolejnosc = (a, b) => (klucz(a) < klucz(b) ? -1 : klucz(a) > klucz(b) ? 1 : 0)
      || String(a.nr).localeCompare(String(b.nr), 'pl', { numeric: true });
    trasy.sort(kolejnosc);
    const dni = [];
    for (const t of trasy.filter(x => doKtorej(wybrana)(x.dzien))) {
      const ostatni = dni[dni.length - 1];
      if (ostatni && ostatni.dzien === t.dzien) ostatni.trasy.push(t);
      else dni.push({ dzien: t.dzien, naglowek: naglowekDnia(t.dzien), trasy: [t] });
    }
    const przyjeto = odp && odp.przyjeto ? ms(odp.przyjeto) : NaN;
    const pusto = { dzis: `Na ${naglowekDnia(dzis)} nie ma zaplanowanych tras.`, jutro: `Na ${naglowekDnia(jutro)} nie ma zaplanowanych tras.`,
                    tydzien: 'Na najbliższy tydzień nie ma jeszcze zaplanowanych tras.' }[wybrana];
    return {
      brak: !m,
      zakladka: wybrana,
      zakladki: ZAKLADKI_SPEDYCJI.map(z => ({ ...z, ile: trasy.filter(t => doKtorej(z.kod)(t.dzien)).length })),
      dni, pusto,
      // Dziś i jutro — lista „Co załadować” rozwinięta (to praca na teraz); dalsze dni zwinięte, klik w trasę rozwija.
      rozwiniete: wybrana !== 'tydzien',
      stanZ: isNaN(przyjeto) ? '' : `Stan z ${H().dataGodzina(przyjeto)} (GK Strefa Płyt)`,
      nieaktualne: !isNaN(przyjeto) && teraz - przyjeto > SPEDYCJA_NIEAKTUALNA_MS,
    };
  }

  /* 17.12 (Załaduj auto → „Otwórz Spedycję”): zakładka, na której leży trasa z danego dnia — dziś (i dawniej) Dziś, jutro Jutro, dalej Tydzień. */
  function zakladkaSpedycji(dzien, teraz) {
    const dzis = H().dzienZakladu(teraz), jutro = dzienPo(dzis, 1);
    return !dzien || dzien <= dzis ? 'dzis' : dzien === jutro ? 'jutro' : 'tydzien';
  }
  /* Adres powiadomienia „#spedycja/<data>/<nr>” (hub: adres_spedycji) → { data, nr }; null — sam ekran Spedycji. */
  function celSpedycji(adres) {
    const m = /^#?spedycja\/(\d{4}-\d{2}-\d{2})\/([^/]+)$/.exec(String(adres || ''));
    if (!m) return null;
    try { return { data: m[1], nr: decodeURIComponent(m[2]) }; } catch (e) { return null; }
  }

  /* 21.12 (dzień testów): „Przestój” tylko przy priorytecie, który zatrzymuje linię; „Praca z ograniczeniem” i usterka drobna —
     „Czas awarii” (linia pracuje). Licznik i KPI bez zmian. Jak URWidok.podpisLicznika. */
  const podpisLicznika = zatrzymuje => (zatrzymuje ? 'Przestój' : 'Czas awarii');
  /* 21.12 (koordynator, dzień testów): „potwierdź, że linia ruszyła” tylko przy awarii, która linię zatrzymała (spójnie z podpisLicznika).
     Praca z ograniczeniem i usterka drobna — linia pracowała cały czas, więc lider potwierdza naprawę, nie ruszenie linii. Magazyn: wózek. */
  function potwierdzenieNaprawy(zatrzymuje, slowniki, magazyn) {
    if (!zatrzymuje) {
      return { wezwanie: 'potwierdź naprawę', pytanie: 'Czy naprawa jest w porządku?', przycisk: 'Naprawa w porządku',
               zatwierdz: 'Potwierdzam — naprawa w porządku' };
    }
    const r = ruszyl(slowniki, magazyn), co = magazyn ? 'wózek' : coStoi(slowniki);
    return { wezwanie: `potwierdź, że ${r}`, pytanie: `Czy ${r}?`, przycisk: r.charAt(0).toUpperCase() + r.slice(1),
             zatwierdz: `Potwierdzam — ${co} pracuje` };
  }

  global.LiderWidok = {
    podpisLicznika,
    kafelekMaszyny, bezOdrzuconych, zakladkaSpedycji, celSpedycji,
    mozeSpedycje, spedycjaNaPasku, spedycja, naglowekDnia, trasaSpedycji, stanZaladunku, SPEDYCJA_NIEAKTUALNA_MS, NAPIS_WZ_BEZ_NUMERU,
    wieleLinii, nazwaPriorytetu, coStoi, napisStoiListy, ruszyl, potwierdzenieNaprawy, rodzajeZdarzenObsady, skanProby, punktyAudytuBhp, kluczBrudnopisu, zmianaFormularza, czekaNaWyslanie,
    opisCzekajacych, zakonczonaNaZmianie, przyciskiZmiany, zgloszenieZaczete, przebudowacZgloszenie, zgloszenieRozwiniete, napisZgloszenia, awarieNaEkranie, liczbyProby,
    maksPola, licznikZnakow, sprawdzOdpowiedz, ekranZAdresu, nazwaTypu,
    godzina, godzinyKrotko, dataKrotka, opisZmiany, liczebnik, nazwaPracownika, nazwaLinii, liniePosortowane, liniaStartowa, dzialZlecen, listaChecklisty, przyjecieChecklisty, stanKonca, profilMagazynu, ukryteEkrany, ekranStartowy, wozkiMagazynu, LINIA_AWARII_MAGAZYNU, mozeRcp, rcpOsoba, rcpPodsumowanie, NAJPIERW_PRZYJMIJ, PODPIS_BLOKADY, bezKopiiLinii, kategorieOsoby, opisDzialuListy, tekstBleduZapisu, tytulPowiadomieniaZadania, mojeProby, mojRaportWyslany,
    linieMistrza, liniaWidoczna, linieDoWyboru, maszynyLinii, stanowiskaLinii, wyrobyLinii, katalogWad, wadyDoProby, WADA_INNA,
    kluczZmiany, poprzedniaZmiana, zmianaPoId, zalegleRaporty, RAPORT_ZALEGLY_MS, kontekstFormularza, kluczBrudnopisuProby,
    checklista, kodZeSkanu, kodDlaLinii, doPrzypomnienia,
    awarie, sprawdzAwarie, aktywnaAwariaMaszyny, pytanieODuplikat, pustyStanAwarii,
    alertyDoPotwierdzenia, alertyLinii, proby, reklamacje, sprawdzProbe,
    raport, raz, przyWysylce,
  };
})(typeof window !== 'undefined' ? window : globalThis);
