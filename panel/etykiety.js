/* Panel Zarządczy GK — etykiety QR do druku (2026-09-28). Bez naklejek z kodami HALA:L/S/M na liniach, stanowiskach
   i maszynach nie ruszą obchody ze skanem ani zgłoszenia awarii ze skanu, więc drukuje je administrator z Panelu.

   Kod QR robi koder z biblioteki ZXing (wspolne/klient/skaner-zxing.js — ta sama, która je czyta; licencja Apache-2.0),
   rysujemy go sami jako SVG: ostry w druku w każdym rozmiarze, bez obrazków i bez sieci.

   Właściciel 2026-10-20: „Daj mi drukować każdy kod QR osobno, jak i wszystkie z kategorii zbiorczo. Upewnij się, że
   w panelu kierownika do druku są wszystkie kody QR.” Stąd kategorie (`kategorie`) — wszystko, co aplikacje hali skanują
   (KONTRAKT §10): maszyny, linie, stanowiska, punkty skanu w zadaniach i obchodach UR, identyfikatory osób (HALA:P —
   logowanie skanem w Liderze, UR i KJ). Druk zawsze tym samym arkuszem (`dokument`) w ukrytej ramce
   (`HalaKonto.drukujArkusz`) — jak kody aplikacji; dawny druk całej strony Panelu z CSS druku znikł.
   Od 2026-12-07 na naklejce jest tylko kod QR i nazwa, a kody hali drukują się po 1 / 2 / 4 na kartce A4 (okno przed drukiem).
   Czyste funkcje (testy: panel/testy/widok-testy.js — kod zakodowany i odczytany z powrotem przez ZXing). */

(function (global) {
  'use strict';

  const esc = s => String(s === null || s === undefined ? '' : s)
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* Macierz modułów QR: tablica wierszy z 0/1. Poziom korekcji M (15 %) — naklejka na hali bywa porysowana. */
  function macierz(tekst, ZX) {
    const kod = ZX.QRCodeEncoder.encode(String(tekst), ZX.QRCodeDecoderErrorCorrectionLevel.fromString('M'), null);
    const m = kod.getMatrix();
    const wynik = [];
    for (let y = 0; y < m.getHeight(); y++) {
      const wiersz = [];
      for (let x = 0; x < m.getWidth(); x++) wiersz.push(m.get(x, y) === 1 ? 1 : 0);
      wynik.push(wiersz);
    }
    return wynik;
  }

  /* SVG kodu z marginesem 4 modułów (wymóg normy — skaner potrzebuje ciszy dookoła). Jedna ścieżka zamiast
     setek prostokątów, crispEdges — bez rozmytych krawędzi w druku. */
  function svgQR(tekst, ZX) {
    const m = macierz(tekst, ZX), n = m.length, MARGINES = 4, bok = n + 2 * MARGINES;
    let d = '';
    m.forEach((wiersz, y) => wiersz.forEach((v, x) => { if (v) d += `M${x + MARGINES} ${y + MARGINES}h1v1h-1z`; }));
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${bok} ${bok}" shape-rendering="crispEdges" role="img" aria-label="${esc(tekst)}">`
      + `<rect width="${bok}" height="${bok}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }

  const RODZAJE = { linie: ['L', 'Linia'], stanowiska: ['S', 'Stanowisko'], maszyny: ['M', 'Maszyna'] };

  /* Co dać do wyboru w „Co drukować” (D51: w Panelu zakłada się tylko maszyny). Etykieta linii — tylko przy kilku liniach
     (przy jednej obchód zalicza każdy kod z hali, więc naklejka „Linia Hala” jest zbędna), stanowiska — tylko gdy jeszcze
     są w słowniku (starsze dane). Kolejność jak na arkuszu. */
  function rodzajeDoWyboru(slowniki) {
    const sl = slowniki || {};
    return ['linie', 'stanowiska', 'maszyny'].filter(r => r === 'maszyny'
      || (r === 'linie' && Object.keys(sl.linie || {}).length > 1)
      || (r === 'stanowiska' && Object.keys(sl.stanowiska || {}).length > 0));
  }

  /* Czy przed drukiem jest co wybrać (UI etap 2 — „🖨 Drukuj etykiety” w Maszynach): kilka linii (wtedy są też etykiety
     linii) albo stanowiska. Przy jednej linii i samych maszynach przycisk drukuje od razu — okienko z jednym zaznaczonym
     „Maszyny” to zbędny krok. */
  function opcjeDoWyboru(slowniki) {
    return rodzajeDoWyboru(slowniki).length > 1;
  }

  /* Co drukujemy: pozycje wybranych słowników dla wybranych linii (pusta lista = wszystkie), w kolejności linii,
     w linii: linia → stanowiska → maszyny. Kod QR z pola „qr” słownika (kody zastane w zakładzie), inaczej HALA:<litera>:<kod>.
     Maszyna (stanowisko) bez linii albo z linią spoza słownika też dostaje etykietę — na końcu, gdy drukujemy wszystkie
     linie: kod skanuje się tak samo, a „wszystkie” ma znaczyć wszystkie. */
  function pozycje(slowniki, { linie, rodzaje }) {
    const sl = slowniki || {};
    const kolejnosc = Object.entries(sl.linie || {}).sort(([ka, a], [kb, b]) => ((a || {}).kolejnosc || 999) - ((b || {}).kolejnosc || 999) || ka.localeCompare(kb));
    const wszystkie = !(linie && linie.length);
    const wybrane = new Set(wszystkie ? kolejnosc.map(([k]) => k) : linie);
    const wynik = [];
    const dodaj = (rodzaj, kod, w, liniaNazwa) => wynik.push({ rodzaj, rodzajNazwa: RODZAJE[rodzaj][1], kod, nazwa: (w && w.nazwa) || kod, liniaNazwa,
                                                               qr: (w && w.qr) || `HALA:${RODZAJE[rodzaj][0]}:${kod}` });
    for (const [kodLinii, l] of kolejnosc) {
      if (!wybrane.has(kodLinii)) continue;
      const liniaNazwa = (l && l.nazwa) || kodLinii;
      for (const rodzaj of ['linie', 'stanowiska', 'maszyny']) {
        if (!(rodzaje || []).includes(rodzaj)) continue;
        const wpisy = rodzaj === 'linie' ? [[kodLinii, l]] : Object.entries(sl[rodzaj] || {}).filter(([, w]) => (w || {}).linia === kodLinii);
        for (const [kod, w] of wpisy.sort(([a], [b]) => a.localeCompare(b))) dodaj(rodzaj, kod, w, liniaNazwa);
      }
    }
    if (wszystkie) {
      const znane = new Set(kolejnosc.map(([k]) => k));
      for (const rodzaj of ['stanowiska', 'maszyny']) {
        if (!(rodzaje || []).includes(rodzaj)) continue;
        Object.entries(sl[rodzaj] || {}).filter(([, w]) => !znane.has((w || {}).linia)).sort(([a], [b]) => a.localeCompare(b))
          .forEach(([kod, w]) => dodaj(rodzaj, kod, w, ''));
      }
    }
    return wynik;
  }

  /* Etykiety maszyn o podanych kodach (punkty skanu w zadaniach, obchód UR). Kod spoza maszyn — stanowisko albo linia
     (dawny „cel” obchodu lidera, D67 przeniósł go do pola maszyna pozycji), a nieznany — goła naklejka HALA:M:<kod>:
     zadanie i tak wymaga jej skanu. Bez powtórzeń, w kolejności podanej. */
  function etykietyKodow(slowniki, kody) {
    const sl = slowniki || {};
    const wszystkie = pozycje(sl, { linie: [], rodzaje: ['linie', 'stanowiska', 'maszyny'] });
    const wynik = [], byly = new Set();
    for (const kod of kody || []) {
      if (!kod || byly.has(kod)) continue;
      byly.add(kod);
      const p = ['maszyny', 'stanowiska', 'linie'].map(r => wszystkie.find(x => x.rodzaj === r && x.kod === kod)).find(Boolean);
      wynik.push(p || { rodzaj: 'maszyny', rodzajNazwa: RODZAJE.maszyny[1], kod, nazwa: kod, liniaNazwa: '', qr: `HALA:M:${kod}` });
    }
    return wynik;
  }

  /* Punkty skanu — gdzie aplikacje każą zeskanować konkretną maszynę: zapisane zlecenia z „▣ Wymagaj skanu” (D54, też kilka
     maszyn — D56), pozycje checklist ze skanem albo obchodem przy maszynie (D67) i karty przeglądów UR z listą maszyn
     (codzienny obchód UR). Naklejki to zwykłe etykiety maszyn — tu zebrane tam, gdzie kierownik ich szuka. */
  function punktySkanu(slowniki) {
    const sl = slowniki || {};
    const wynik = [];
    const maszynyZlecenia = s => [s.maszyna].concat(Array.isArray(s.maszyny) ? s.maszyny : []).filter(Boolean);
    for (const [kod, s] of Object.entries(sl.zlecenia_stale || {}).sort(([, a], [, b]) => String((a || {}).tytul || '').localeCompare(String((b || {}).tytul || ''), 'pl'))) {
      if (!s) continue;
      const kody = s.wymagaj_skanu === true ? maszynyZlecenia(s) : [];
      for (const p of Array.isArray(s.pozycje) ? s.pozycje : []) {
        if (p && (p.wymagaj_skanu === true || p.czynnosc === 'obchod')) kody.push(...maszynyZlecenia(p));
      }
      const etykiety = etykietyKodow(sl, kody);
      if (etykiety.length) wynik.push({ zrodlo: 'zapisane', klucz: `zapisane/${kod}`, kod, nazwa: s.tytul || kod, aktywny: s.aktywny !== false, etykiety });
    }
    // Karty UR z listą maszyn (obchód — mechanik skanuje po kolei). Karta „dla typu maszyny” to przegląd każdej maszyny
    // tego typu osobno — jej naklejki są w kategorii Maszyny; tu byłyby powtórzeniem całej hali.
    for (const [kod, k] of Object.entries(sl.karty_przegladow || {}).sort(([a], [b]) => a.localeCompare(b))) {
      if (!k || !Array.isArray(k.maszyny)) continue;
      const etykiety = etykietyKodow(sl, k.maszyny);
      if (etykiety.length) wynik.push({ zrodlo: 'ur', klucz: `ur/${kod}`, kod, nazwa: k.nazwa || kod, aktywny: true, etykiety });
    }
    return wynik;
  }

  /* Identyfikatory osób (KONTRAKT §10: HALA:P:<identyfikator>). Lider, UR i KJ mają na ekranie logowania „Zeskanuj
     identyfikator” — skan wpisuje identyfikator, a PIN dalej trzeba podać. W kodzie jest login techniczny (id osoby): hub
     przyjmuje go jako identyfikator, a karta jest w bazie tylko jako skrót, więc jej numeru wydrukować się nie da.
     Tylko aktywne osoby z rolą jednej z tych trzech aplikacji (bez ekranu, transportu i Marketingu — tam nikt nie skanuje).
     Pole `podpis` opisuje kod; od 2026-12-07 nie jest drukowane (na identyfikatorze tylko kod i imię z nazwiskiem). */
  const APLIKACJE_ZE_SKANEM = ['lider', 'ur', 'kj'];
  function identyfikatory(pracownicy, kontrakt) {
    const apl = (kontrakt && kontrakt.aplikacje) || {};
    const role = new Set(APLIKACJE_ZE_SKANEM.flatMap(a => ((apl[a] || {}).role || [])));
    role.delete('ekran');
    return (pracownicy || []).filter(p => p && p.id && p.aktywny !== false && !p.usuniety
        && (p.role || []).some(r => (role.size ? role.has(r) : r !== 'ekran')))
      .slice().sort((a, b) => String(a.nazwa || a.id).localeCompare(String(b.nazwa || b.id), 'pl'))
      .map(p => ({ rodzaj: 'pracownicy', rodzajNazwa: 'Identyfikator', kod: p.id, nazwa: p.nazwa || p.id, liniaNazwa: '',
                   podpis: 'Identyfikator — zeskanuj przy logowaniu, potem hasło', qr: `HALA:P:${p.id}` }));
  }

  /* Wszystkie kategorie kodów do okna „🖨 Kody QR” (Administracja → Kody QR). Każda: {kod, nazwa, gdzie, elementy: [{klucz, nazwa, podpis,
     etykiety}]} — jeden element = jeden przycisk 🖨 (maszyna = jedna naklejka, punkt skanu = naklejki jego maszyn);
     „Drukuj wszystkie” = etykiety wszystkich elementów bez powtórzeń. Pusta kategoria znika — kierownik nie szuka
     stanowisk, których w zakładzie nie ma.
     aplikacje — wiersze HalaKonto.wierszeAplikacji z huba (GET /api/v1/aplikacje; null = jeszcze wczytuje, kategoria jest
     zawsze — wszystkie aplikacje GK, D57): element z adresem ma `aplikacja` (kod do druku karty), bez adresu — sam opis
     (GK Czytnik jest tylko na komputerze). */
  function kategorie({ slowniki, pracownicy, kontrakt, aplikacje, bladAplikacji }) {
    const sl = slowniki || {};
    const wiele = Object.keys(sl.linie || {}).length > 1;
    const proste = (rodzaj, podpis) => pozycje(sl, { linie: [], rodzaje: [rodzaj] })
      .map(p => ({ klucz: `${rodzaj}/${p.kod}`, nazwa: p.nazwa, podpis: podpis(p), etykiety: [p] }));
    const apl = { kod: 'aplikacje', nazwa: 'Aplikacje na telefon', gdzie: 'Karta A4: kod 55 mm i jak wejść. Też: Administracja / Więcej → Kody QR aplikacji',
      blad: bladAplikacji || '', wczytuje: !bladAplikacji && (aplikacje === null || aplikacje === undefined),
      elementy: (aplikacje || []).map(a => ({ klucz: `aplikacje/${a.kod}`, nazwa: a.nazwa, aplikacja: a.adres ? a.kod : null,
        podpis: a.adres ? [a.staly ? '' : 'adres tymczasowy', a.opis].filter(Boolean).join(' · ') || a.adres
          : a.komputer ? 'Tylko na komputerze — bez kodu' : (a.opis || 'Bez adresu'), etykiety: [] })) };
    const lista = [
      apl,
      { kod: 'maszyny', nazwa: 'Maszyny i urządzenia', gdzie: 'Też: Administracja → Maszyny i urządzenia',
        elementy: proste('maszyny', p => [p.kod, wiele ? p.liniaNazwa : ''].filter(Boolean).join(' · ')) },
      { kod: 'punkty', nazwa: 'Punkty skanu w zadaniach i obchodach', gdzie: 'Naklejki maszyn, które trzeba zeskanować. Też: Zadania → Zapisane',
        elementy: punktySkanu(sl).map(p => ({ klucz: p.klucz, nazwa: p.zrodlo === 'ur' ? `Utrzymanie Ruchu: ${p.nazwa}` : p.nazwa,
          podpis: `${p.etykiety.map(e => e.kod).join(', ')}${p.aktywny ? '' : ' · wstrzymane'}`, etykiety: p.etykiety })) },
      { kod: 'linie', nazwa: 'Linie', gdzie: '', elementy: wiele ? proste('linie', p => p.kod) : [] },
      { kod: 'stanowiska', nazwa: 'Stanowiska', gdzie: '', elementy: proste('stanowiska', p => [p.kod, p.liniaNazwa].filter(Boolean).join(' · ')) },
      { kod: 'identyfikatory', nazwa: 'Identyfikatory osób', gdzie: 'Logowanie skanem w GK Produkcja, GK Utrzymanie Ruchu i GK Kontrola Jakości. Też: Administracja → Pracownicy',
        elementy: identyfikatory(pracownicy, kontrakt).map(p => ({ klucz: `pracownicy/${p.kod}`, nazwa: p.nazwa, podpis: p.kod, etykiety: [p] })) },
    ];
    return lista.filter(k => k.elementy.length || k.wczytuje || k.blad);
  }

  /* Etykiety elementów bez powtórzeń (ta sama maszyna w dwóch punktach skanu = jedna naklejka). */
  function etykietyElementow(elementy) {
    const byly = new Set();
    return (elementy || []).flatMap(e => e.etykiety || []).filter(p => !byly.has(p.qr) && byly.add(p.qr));
  }

  /* ------------------------------------------------------------------ wydruk (właściciel 2026-12-07)
     „Drukowanie QR wygląda brzydko. Chcę, żeby drukował się jedynie QR i pełna nazwa maszyny pod nim. Nic więcej. Docelowo
     będę chciał to rozwiesić — jeden, dwa lub 4 kody na kartce A4 przy maszynie.” Dawna naklejka (kod 26 mm, obok kod
     maszyny, nazwa, „Maszyna · Hala” i tekst HALA:M:… w wąskiej kolumnie) łamała napisy po literze.
     Kody hali (maszyny, punkty skanu, linie, stanowiska): sam kod QR i pod nim nazwa, 1 / 2 / 4 na kartce A4 — wybór w oknie
     przed drukiem. Identyfikatory osób (logowanie skanem) zostają małe, 3 w rzędzie: kod i imię z nazwiskiem.
     Wymiary w milimetrach; kartka A4 pionowo z marginesem 10 mm = pole 190 × 277 mm. Strona ma 276 mm, żeby zaokrąglenia
     przeglądarki nie wypchnęły jej na drugą kartkę (pusta strona na końcu wydruku). */
  const NA_KARTCE = [1, 2, 4], DOMYSLNIE_NA_KARTCE = 4;
  const STRONA = { szer: 190, wys: 276 };
  const MM_NA_PT = 25.4 / 72, INTERLINIA = 1.15, NAJWYZEJ_WIERSZY = 3;
  // qr — bok kodu razem z marginesem ciszy (4 moduły bieli dookoła, więc odstęp do nazwy może być mały); odstep — między kodem
  // a nazwą; margines — od linii cięcia; maks/min — pismo nazwy (pt).
  const UKLADY = {
    1: { kolumny: 1, wiersze: 1, qr: 150, odstep: 3, margines: 6, maks: 54, min: 14 },
    2: { kolumny: 1, wiersze: 2, qr: 105, odstep: 0, margines: 5, maks: 34, min: 10 },
    4: { kolumny: 2, wiersze: 2, qr: 80, odstep: 1, margines: 6, maks: 24, min: 9 },
  };
  const OSOBA = { kolumny: 3, wierszy: 5, wiersz: 52, przerwa: 3, qr: 32, odstep: 1, margines: 3, gora: 4, maks: 13, min: 7 };
  const OSOB_NA_KARTCE = OSOBA.kolumny * OSOBA.wierszy;

  const czyOsoba = p => !!p && p.rodzaj === 'pracownicy';
  const naKartceZ = n => (NA_KARTCE.includes(Number(n)) ? Number(n) : DOMYSLNIE_NA_KARTCE);

  /* Wymiary naklejki kodu hali. Jeden kod na kartce stoi na jej środku razem z nazwą. Przy 2 i 4 kod zaczyna się zawsze na tej
     samej wysokości komórki (`gora` — tak, żeby nazwa w dwóch wierszach wypadała na środku), bo kody obok siebie raz wyżej,
     raz niżej — zależnie od długości nazwy — wyglądały krzywo. */
  function uklad(naKartce) {
    const n = naKartceZ(naKartce), u = UKLADY[n];
    const szer = STRONA.szer / u.kolumny, wys = STRONA.wys / u.wiersze;
    const srodek = n === 1;
    const gora = srodek ? u.margines : Math.max(u.margines, (wys - u.qr - u.odstep - 2 * u.maks * MM_NA_PT * INTERLINIA) / 2);
    return Object.assign({ naKartce: n, szer, wys, srodek, gora: Math.round(gora * 10) / 10 }, u);
  }

  /* Pole na nazwę pod kodem (mm) — z niego liczy się pismo. */
  function poleNazwy(naKartce) {
    const u = uklad(naKartce);
    return { szer: u.szer - 2 * u.margines - 1, wys: u.wys - u.gora - u.margines - u.qr - u.odstep, maks: u.maks, min: u.min };
  }
  const POLE_OSOBY = { szer: (STRONA.szer - (OSOBA.kolumny - 1) * OSOBA.przerwa) / OSOBA.kolumny - 2 * OSOBA.margines - 1,
                       wys: OSOBA.wiersz - OSOBA.gora - OSOBA.margines - 1 - OSOBA.qr - OSOBA.odstep, maks: OSOBA.maks, min: OSOBA.min };

  /* Szerokość napisu pogrubionym Segoe UI / Arial w „em” — szacunek z zapasem (ramka wydruku nie ma skryptów, więc pisma
     nie da się zmierzyć na miejscu). Zawyżony szacunek = w druku najwyżej mniej wierszy, nigdy więcej. */
  function szerokoscZnaku(z) {
    if (z === ' ') return 0.3;
    if ('iljI.,:;\'|!'.includes(z)) return 0.34;
    if ('frt-()/"'.includes(z)) return 0.45;
    if ('mwMW@%&—'.includes(z)) return 1;
    if (z >= '0' && z <= '9') return 0.6;
    return z !== z.toLowerCase() ? 0.76 : 0.61;
  }
  const szerokoscNapisu = t => [...String(t)].reduce((s, z) => s + szerokoscZnaku(z), 0);

  /* Ile wierszy zajmie nazwa pismem `pt` w polu o szerokości `szer` mm, łamana tylko między słowami.
     lamane = jakieś słowo samo nie mieści się w wierszu (wtedy przeglądarka złamie je awaryjnie w środku). */
  function wierszeNazwy(nazwa, pt, szer) {
    const em = pt * MM_NA_PT;
    let wiersze = 0, zajete = 0, lamane = false;
    for (const slowo of String(nazwa || '').trim().split(/\s+/).filter(Boolean)) {
      const s = szerokoscNapisu(slowo) * em;
      if (s > szer) lamane = true;
      if (wiersze && zajete + szerokoscZnaku(' ') * em + s <= szer) { zajete += szerokoscZnaku(' ') * em + s; continue; }
      wiersze += Math.max(1, Math.ceil(s / szer));
      zajete = s > szer ? szer : s;
    }
    return { wiersze: Math.max(1, wiersze), lamane };
  }

  /* Największe pismo (pt), przy którym nazwa mieści się w polu w najwyżej trzech wierszach bez łamania słów.
     Dłuższa nazwa dostaje mniejsze pismo — nazwy nie ucinamy. Poniżej `min` nie schodzimy (zostaje awaryjne łamanie). */
  function pismoNazwy(nazwa, pole) {
    for (let pt = pole.maks; pt > pole.min; pt--) {
      const w = wierszeNazwy(nazwa, pt, pole.szer);
      if (!w.lamane && w.wiersze <= NAJWYZEJ_WIERSZY && w.wiersze * pt * MM_NA_PT * INTERLINIA <= pole.wys) return pt;
    }
    return pole.min;
  }

  /* Podział na kartki: kody hali po `naKartce`, identyfikatory osób po 15 (3 × 5) — osobno, bo to inne naklejki.
     Bez pustych kartek: ostatnia może być niepełna, pusta grupa nie daje strony. */
  function strony(lista, naKartce) {
    const n = naKartceZ(naKartce);
    const paczki = (pozycje, ile) => { const w = []; for (let i = 0; i < pozycje.length; i += ile) w.push(pozycje.slice(i, i + ile)); return w; };
    const wszystkie = (lista || []).filter(Boolean);
    return { naKartce: n, hala: paczki(wszystkie.filter(p => !czyOsoba(p)), n), osoby: paczki(wszystkie.filter(czyOsoba), OSOB_NA_KARTCE) };
  }
  function ileKartek(lista, naKartce) {
    const s = strony(lista, naKartce);
    return s.hala.length + s.osoby.length;
  }
  const odmiana = (n, jeden, kilka, wiele) => (n === 1 ? jeden : (n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? kilka : wiele));
  /* „5 kodów · 2 kartki” — pod wyborem w oknie druku. */
  function opisDruku(lista, naKartce) {
    const n = (lista || []).filter(Boolean).length, k = ileKartek(lista, naKartce);
    return `${n} ${odmiana(n, 'kod', 'kody', 'kodów')} · ${k} ${odmiana(k, 'kartka', 'kartki', 'kartek')}`;
  }

  /* Kartki z naklejkami. svg = funkcja tekst → SVG albo obiekt ZXing (zgodność ze starszym wywołaniem).
     Naklejka to tylko kod i nazwa (gdy pusta — kod maszyny); tekst HALA:… zostaje wyłącznie w aria-label obrazka. */
  function arkusz(lista, svg, opcje) {
    const rysuj = typeof svg === 'function' ? svg : t => svgQR(t, svg);
    const s = strony(lista, opcje && opcje.naKartce);
    const pole = poleNazwy(s.naKartce);
    const naklejka = (p, klasa, polePisma) => {
      const nazwa = String(p.nazwa || p.kod || '').trim();
      return `<div class="${klasa}"><div class="${klasa}-qr">${rysuj(p.qr)}</div>`
        + `<div class="${klasa}-nazwa" style="font-size:${pismoNazwy(nazwa, polePisma)}pt">${esc(nazwa)}</div></div>`;
    };
    return s.hala.map(str => `<section class="strona na${s.naKartce}">${str.map(p => naklejka(p, 'naklejka', pole)).join('')}</section>`)
      .concat(s.osoby.map(str => `<section class="strona osoby">${str.map(p => naklejka(p, 'identyfikator', POLE_OSOBY)).join('')}</section>`))
      .join('');
  }

  /* Cały arkusz do ukrytej ramki (HalaKonto.drukujArkusz). opcje.naKartce: 1 / 2 / 4 kody hali na kartce A4 (domyślnie 4).
     Barwy stałe — wydruk czarno-biały na białym także przy ciemnym motywie Panelu; własny CSS, bo ramka nie widzi arkuszy
     aplikacji. Linie cięcia (szare kreski) tylko między naklejkami, nie na zewnętrznej krawędzi kartki. */
  function dokument(lista, svg, tytul, opcje) {
    const u = uklad(opcje && opcje.naKartce), n = u.naKartce;
    return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>${esc(tytul || 'Kody QR')}</title><style>
      @page { size: A4 portrait; margin: 10mm; }
      html, body { margin: 0; padding: 0; background: #fff; color: #000; }
      body { font-family: "Segoe UI", Arial, sans-serif; }
      .strona { box-sizing: border-box; width: ${STRONA.szer}mm; height: ${STRONA.wys}mm; overflow: hidden; display: grid;
                break-inside: avoid; page-break-inside: avoid; }
      .strona + .strona { break-before: page; page-break-before: always; }
      .strona.na${n} { grid-template-columns: repeat(${u.kolumny}, ${u.szer}mm); grid-template-rows: repeat(${u.wiersze}, ${u.wys}mm); }
      .naklejka { box-sizing: border-box; min-width: 0; min-height: 0; overflow: hidden; padding: ${u.gora}mm ${u.margines}mm ${u.margines}mm;
                  display: flex; flex-direction: column; align-items: center; justify-content: ${u.srodek ? 'center' : 'flex-start'}; }
      ${u.kolumny > 1 ? '.naklejka:nth-child(odd) { border-right: .25mm dashed #999; }' : ''}
      ${u.wiersze > 1 ? `.naklejka:nth-child(-n+${u.kolumny}) { border-bottom: .25mm dashed #999; }` : ''}
      .naklejka-qr svg { display: block; width: ${u.qr}mm; height: ${u.qr}mm; }
      .naklejka-nazwa { margin-top: ${u.odstep}mm; }
      .naklejka-nazwa, .identyfikator-nazwa { max-width: 100%; text-align: center; font-weight: 700; line-height: ${INTERLINIA};
                  overflow-wrap: break-word; word-break: normal; hyphens: manual; text-wrap: balance; }
      .strona.osoby { grid-template-columns: repeat(${OSOBA.kolumny}, 1fr); grid-auto-rows: ${OSOBA.wiersz}mm; gap: ${OSOBA.przerwa}mm; align-content: start; }
      .identyfikator { box-sizing: border-box; min-width: 0; min-height: 0; overflow: hidden; padding: ${OSOBA.gora}mm ${OSOBA.margines}mm ${OSOBA.margines}mm;
                  border: .3mm dashed #888; display: flex; flex-direction: column; align-items: center; justify-content: flex-start; }
      .identyfikator-qr svg { display: block; width: ${OSOBA.qr}mm; height: ${OSOBA.qr}mm; }
      .identyfikator-nazwa { margin-top: ${OSOBA.odstep}mm; }
    </style></head><body>${arkusz(lista, svg, { naKartce: n })}</body></html>`;
  }

  /* ------------------------------------------------------------------ okno „Drukuj kody QR” (przed każdym drukiem kodów hali)
     Wybór „Na kartce A4: 1 / 2 / 4” pamiętany na osobę (jak widok kalendarza — Panel.pamiec), na początek 4.
     Budowane tu, z klas okien Panelu (dialog.okno, .przyciski, chipy z pól wyboru) — każde miejsce wołające `drukuj`
     dostaje je bez zmian u siebie. */
  const kluczNaKartce = ja => 'hala.panel.kodyNaKartce.' + ja;
  const ktoDrukuje = () => { const P = global.Panel; return (P && P.hala && P.hala.pracownik && P.hala.pracownik.id) || ''; };
  function zapamietaneNaKartce() {
    const P = global.Panel, ja = ktoDrukuje();
    return naKartceZ(ja && P && P.pamiec ? P.pamiec.czytaj(kluczNaKartce(ja)) : null);
  }
  function zapamietajNaKartce(n) {
    const P = global.Panel, ja = ktoDrukuje();
    if (ja && P && P.pamiec) P.pamiec.zapisz(kluczNaKartce(ja), String(naKartceZ(n)));
  }

  function oknoDruku() {
    const doc = global.document;
    let o = doc.getElementById('okno-druku-kodow');
    if (o) return o;
    o = doc.createElement('dialog');
    o.id = 'okno-druku-kodow';
    o.className = 'okno';
    o.setAttribute('aria-labelledby', 't-okno-druku-kodow');
    o.innerHTML = `<form method="dialog">
      <h2 id="t-okno-druku-kodow">Drukuj kody QR</h2>
      <div class="druk-kodow-wybor"><span id="druk-kodow-etykieta">Na kartce A4:</span>
        <div class="stale-chipy" role="radiogroup" aria-labelledby="druk-kodow-etykieta">${NA_KARTCE.map(n =>
          `<label class="zaznacz"><input type="radio" name="naKartce" value="${n}"> ${n}</label>`).join('')}</div></div>
      <p id="druk-kodow-ile" class="slaby" aria-live="polite"></p>
      <div class="przyciski"><button type="button" data-zamknij>Anuluj</button><button type="submit" id="druk-kodow-tak" class="glowny">Drukuj</button></div>
    </form>`;
    doc.body.appendChild(o);
    o.querySelector('[data-zamknij]').addEventListener('click', () => o.close());
    // Po wylogowaniu okno nie zostaje dla następnej osoby (zamknięcie = „Anuluj”, nic się nie drukuje).
    const P = global.Panel;
    if (P && P.hala && P.hala.na) P.hala.na('sesja', () => { if (o.open) o.close(); });
    return o;
  }

  /* Pyta, ile kodów na kartce. Wynik: 1 / 2 / 4 albo null (Anuluj, Esc). Enter = Drukuj — także z pola wyboru. */
  const zapytajNaKartce = lista => new Promise(gotowe => {
    const o = oknoDruku(), f = o.querySelector('form'), ile = o.querySelector('#druk-kodow-ile');
    let wynik = null;
    const wybrane = () => naKartceZ((f.querySelector('input[name=naKartce]:checked') || {}).value);
    const opisz = () => { ile.textContent = opisDruku(lista, wybrane()); };
    const start = zapamietaneNaKartce();
    for (const pole of f.querySelectorAll('input[name=naKartce]')) pole.checked = Number(pole.value) === start;
    opisz();
    f.onchange = opisz;
    // Safari przed 16 nie ma requestSubmit (recenzja 7.12, nr 9) — wtedy klik w „Drukuj” (submit) robi to samo.
    f.onkeydown = ev => { if (ev.key === 'Enter' && ev.target.matches('input')) { ev.preventDefault(); if (f.requestSubmit) f.requestSubmit(); else f.querySelector('#druk-kodow-tak').click(); } };
    f.onsubmit = ev => { ev.preventDefault(); wynik = wybrane(); o.close(); };
    o.addEventListener('close', () => { if (wynik) zapamietajNaKartce(wynik); gotowe(wynik); }, { once: true });
    o.showModal();
    o.querySelector('#druk-kodow-tak').focus();
  });

  /* Druk: koder wczytany na żądanie (360 kB) i arkusz w ukrytej ramce — ten sam mechanizm co kody aplikacji.
     Kody hali — najpierw okno z wyborem 1 / 2 / 4 na kartce (także przy jednej naklejce); same identyfikatory osób — od razu.
     Zwraca liczbę wydrukowanych naklejek; 0 = nic do druku albo „Anuluj” (wołający nie pokazują wtedy nic). */
  async function drukuj(lista, tytul) {
    lista = (lista || []).filter(Boolean);
    if (!lista.length) return 0;
    const K = global.HalaKonto;
    let naKartce = DOMYSLNIE_NA_KARTCE;
    if (lista.some(p => !czyOsoba(p))) {
      naKartce = await zapytajNaKartce(lista);
      if (!naKartce) return 0;
    }
    const ZX = await K.wczytajZXing();
    K.drukujArkusz(dokument(lista, t => svgQR(t, ZX), tytul, { naKartce }));
    return lista.length;
  }

  const PanelEtykiety = { macierz, svgQR, pozycje, arkusz, dokument, drukuj, rodzajeDoWyboru, opcjeDoWyboru, etykietyKodow,
                          punktySkanu, identyfikatory, kategorie, etykietyElementow,
                          NA_KARTCE, DOMYSLNIE_NA_KARTCE, OSOB_NA_KARTCE, naKartceZ, strony, ileKartek, opisDruku, pismoNazwy, poleNazwy, wierszeNazwy };
  global.PanelEtykiety = PanelEtykiety;
  if (typeof module !== 'undefined' && module.exports) module.exports = PanelEtykiety;
})(typeof window !== 'undefined' ? window : globalThis);
