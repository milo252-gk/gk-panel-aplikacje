/* Aplikacja UR — co pokazać i co wolno zapisać (bez rysowania).

   Czyste funkcje: dostają obiekty ze stanu (hala.obiekty…), słowniki, kontrakt
   i „teraz”, a oddają gotowe wiersze albo listę błędów formularza. Nie dotykają
   DOM ani sieci, więc ur/testy/widok-testy.js liczy je w Node / JavaScriptCore
   dokładnie tak, jak liczy je telefon mechanika.

   Czasy awarii bierzemy WYŁĄCZNIE z Hala.przestojMs / czasNaprawyMs / czasReakcjiMs
   (D7, D8) — Panel pokazuje ten sam licznik i te same liczby muszą się zgadzać.
   KPI liczy wspólne Hala.kpiAwarii (etap 3, D37), a hub to samo przez kpi_awarii (ur/serwer/rozszerzenie.py → kpi);
   wektory ur/testy/wektory-kpi.json pilnują, że obie strony dokładają nazwy tak samo.                     */

(function (global) {
  'use strict';

  const H = () => global.Hala;

  // ------------------------------------------------------------ drobiazgi (jak w KJ)

  // Same spacje to puste pole, nie zero: Number('  ') === 0, a odczyt licznika „0 mth” po cichu zerował licznik maszyny
  // (przegląd 2026-10-06).
  const liczba = v => (typeof v === 'number' && isFinite(v) ? v
    : (v === null || v === undefined || !String(v).trim() ? NaN : Number(String(v).trim().replace(',', '.'))));

  const posortowane = slownik =>
    Object.entries(slownik || {})
      .sort(([ka, a], [kb, b]) => (((a && a.kolejnosc) || 999) - ((b && b.kolejnosc) || 999)) || ka.localeCompare(kb, 'pl'))
      .map(([kod, w]) => Object.assign({ kod }, w || {}));

  const linie = slowniki => posortowane((slowniki || {}).linie).map(l => ({ kod: l.kod, nazwa: l.nazwa || l.kod }));
  /* Zakład z jedną (ukrytą) linią „Hala” (D51): wybór linii, tabela linii i „· Hala” przy każdej pozycji to szum —
     znikają jak w Panelu (W.wieleLinii). Dwie albo więcej linii (starsze dane, --demo) — wracają. */
  const wieleLinii = slowniki => linie(slowniki).length > 1;
  /* Awarie wózków z GK Produkcja (Magazyn, 2026-11-26) mają linię = dział „magazyn” (jak LINIA_AWARII_MAGAZYNU w lider/widok.js).
     Test 1–9.12: mechanik widział przy wózku „Stoi linia”, „Zatrzymanie linii” i surowe „magazyn” — jak w GK Produkcja: „Wózek stoi”, „Magazyn”. */
  const LINIA_MAGAZYNU = 'magazyn';
  const nazwaLinii = (slowniki, kod) => (((slowniki || {}).linie || {})[kod] || {}).nazwa || (kod === LINIA_MAGAZYNU ? 'Magazyn' : kod) || '—';
  const nazwaMaszyny = (slowniki, kod) => (((slowniki || {}).maszyny || {})[kod] || {}).nazwa || kod || '—';
  // Karty na listach: kod, którego nie ma w słowniku maszyn (maszyna usunięta, stara kolejka offline), dostaje podpis zamiast „NIE-MA NIE-MA”.
  // Zgłoszenia przez to niczego nie odrzucamy — tylko mówimy, co widać. Bez załadowanego słownika maszyn (start) — sam kod, jak dotąd.
  const nazwaMaszynyKarty = (slowniki, kod) => {
    const zn = (slowniki || {}).maszyny || {};
    return kod && Object.keys(zn).length && !zn[kod] ? `${kod} (nieznana maszyna)` : nazwaMaszyny(slowniki, kod);
  };
  const nazwaStanowiska = (slowniki, kod) => (((slowniki || {}).stanowiska || {})[kod] || {}).nazwa || kod || null;
  const nazwaKarty = (slowniki, kod) => (((slowniki || {}).karty_przegladow || {})[kod] || {}).nazwa || kod || '—';

  /* Maszyny w kolejności linii, a na linii po kodzie — tak je widzi mechanik na hali. */
  function maszyny(slowniki) {
    const kolej = {};
    linie(slowniki).forEach((l, i) => { kolej[l.kod] = i; });
    return Object.entries((slowniki || {}).maszyny || {})
      .map(([kod, m]) => Object.assign({ kod }, m || {}, { nazwa: (m && m.nazwa) || kod }))
      .sort((a, b) => ((kolej[a.linia] ?? 99) - (kolej[b.linia] ?? 99)) || a.kod.localeCompare(b.kod, 'pl'));
  }

  function nazwaPracownika(pracownicy, id) {
    if (!id) return null;
    if (id === 'system') return 'Plan';            // przeglądy z harmonogramu zakłada hub
    const p = (pracownicy || []).find(x => x.id === id);
    return p ? p.nazwa : id;
  }

  const ms = chwila => (typeof chwila === 'number' ? chwila : Date.parse(chwila));
  const dwie = n => String(n).padStart(2, '0');

  /* Godzina zakładu (Europe/Warsaw), niezależnie od strefy ustawionej w telefonie. */
  function godzina(chwila) {
    if (chwila === null || chwila === undefined || chwila === '') return '—';
    const t = ms(chwila);
    if (isNaN(t)) return '—';
    const l = H().lokalny(t);
    return `${dwie(l.godz)}:${dwie(l.min)}`;
  }

  function data(chwila) {
    const t = ms(chwila);
    if (isNaN(t)) return '—';
    return H().dataDnia(t);   // §1d pkt 6 (właściciel 16.12): zawsze z rokiem — „16.12.2026”
  }

  /* Data z rokiem „01.09.2026” (STYL-GK §6) — dla chwili albo dnia 'RRRR-MM-DD' (pole daty, harmonogram „od”).
     Plan pokazywał „od 2026-09-01”, czyli zapis z bazy, a nie datę, jaką ludzie piszą. */
  function dataPelna(chwilaAlboDzien) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(chwilaAlboDzien || ''));
    if (m) return `${m[3]}.${m[2]}.${m[1]}`;
    const t = ms(chwilaAlboDzien);
    if (chwilaAlboDzien === null || chwilaAlboDzien === undefined || chwilaAlboDzien === '' || isNaN(t)) return '—';
    const l = H().lokalny(t);
    return `${dwie(l.dzien)}.${dwie(l.miesiac)}.${l.rok}`;
  }

  /* „14:05” dziś, „24.09 14:05” wcześniej. */
  function kiedy(chwila, teraz) {
    if (chwila === null || chwila === undefined || chwila === '') return '—';
    return H().dataGodzina(ms(chwila), teraz);   // §1d pkt 6: „24.09.2026 14:05”
  }

  /* Dzień zakładu 'RRRR-MM-DD' dla chwili — klucz przeglądu i grupowanie „dziś / tydzień”. */
  function dzienZakladu(chwila) {
    const l = H().lokalny(ms(chwila));
    return `${l.rok}-${dwie(l.miesiac)}-${dwie(l.dzien)}`;
  }

  /* 'RRRR-MM-DD' → koniec tego dnia w zakładzie (23:59:59.999) w UTC. Termin przeglądu:
     zrobiony do końca dnia terminu = „w terminie” (decyzja właściciela 2026-09-25).
     Bliźniak: rozszerzenie.py → koniec_dnia_iso. */
  function koniecDnia(tekst) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tekst || '');
    if (!m) return null;
    const nastepny = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 1));
    return new Date(H().zLokalnego(nastepny.getUTCFullYear(), nastepny.getUTCMonth() + 1, nastepny.getUTCDate(), 0, 0) - 1).toISOString();
  }

  function dodajDni(tekst, n) {
    const [r, m, d] = tekst.split('-').map(Number);
    const x = new Date(Date.UTC(r, m - 1, d + n));
    return `${x.getUTCFullYear()}-${dwie(x.getUTCMonth() + 1)}-${dwie(x.getUTCDate())}`;
  }

  const numer = obiekt => (obiekt && obiekt.numer) || '—';      // AW-… / PR-… po synchronizacji (KONTRAKT §5.3)

  /* Czy osoba może wysłać zdarzenie danego typu — z kontraktu, żeby ekran nie
     obiecywał przycisku, który hub i tak odrzuci. Słowniki: prawa w slowniki.<n>.zapis. */
  function mozna(kontrakt, pracownik, typ, slownik) {
    if (!kontrakt || !pracownik) return false;
    const role = pracownik.role || [];
    if (role.includes('ekran')) return false;
    if (role.includes('admin')) return true;
    const spec = kontrakt.zdarzenia && kontrakt.zdarzenia[typ];
    if (!spec) return false;
    let dozwolone = spec.role || [];
    if (dozwolone.includes('*')) dozwolone = (((kontrakt.slowniki || {})[slownik] || {}).zapis) || [];
    return role.some(r => dozwolone.includes(r));
  }

  /* Czy zdarzenie pasuje do bieżącego statusu (reguła „z” w kontrakcie). */
  function dozwolonyZ(kontrakt, typ, status) {
    const spec = kontrakt && kontrakt.zdarzenia && kontrakt.zdarzenia[typ];
    return !!spec && (!spec.z || spec.z.includes(status));
  }

  /* Jedno wykonanie naraz: drugie dotknięcie w rękawicy w trakcie zapisu jest ignorowane. */
  function raz(fn) {
    let trwa = false;
    return async function (...argumenty) {
      if (trwa) return undefined;
      trwa = true;
      try { return await fn.apply(this, argumenty); } finally { trwa = false; }
    };
  }

  function odmiana(n, jedna, kilka, wiele) {
    const d = Math.abs(n) % 10, s = Math.abs(n) % 100;
    if (n === 1) return jedna;
    return d >= 2 && d <= 4 && !(s >= 12 && s <= 14) ? kilka : wiele;
  }

  /* Kod z nazwy: „Przegląd miesięczny” → „przeglad-miesieczny”; kolizja → „-2”, „-3”… */
  function kodZNazwy(nazwa, istniejace) {
    const mapa = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };
    let kod = String(nazwa || '').toLowerCase().replace(/[ąćęłńóśźż]/g, z => mapa[z])
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'pozycja';
    const zajete = new Set(istniejace || []);
    if (!zajete.has(kod)) return kod;
    let i = 2;
    while (zajete.has(`${kod}-${i}`)) i++;
    return `${kod}-${i}`;
  }

  // ------------------------------------------------------------ awarie

  const priorytetInfo = (stale, kod) => ((stale && stale.priorytety) || []).find(p => p.kod === kod) || { kod, nazwa: kod || '—', kolejnosc: 9, zatrzymuje: false };
  const nazwaZeStalej = (stale, lista, kod) => (((stale && stale[lista]) || []).find(p => p.kod === kod) || {}).nazwa || kod || null;
  const zatrzymuje = (awaria, stale) => !!priorytetInfo(stale, ((awaria && awaria.dane) || {}).priorytet).zatrzymuje;
  /* Nazwa priorytetu na ekranie. Przy jednej linii (D51) staje maszyna, nie „linia” — „Zatrzymanie linii” i czerwone
     „Stoi linia” myliły mechanika (reszta hali pracuje), więc priorytet zatrzymujący to „Maszyna stoi”. Kod bez zmian. */
  const nazwaPriorytetu = (pr, slowniki) => (pr && pr.zatrzymuje && !wieleLinii(slowniki) ? 'Maszyna stoi' : ((pr && pr.nazwa) || '—'));
  const napisStoi = slowniki => (wieleLinii(slowniki) ? 'Stoi linia' : 'Maszyna stoi');
  const awariaWozka = a => (a && (a.linia || (a.dane || {}).linia)) === LINIA_MAGAZYNU;
  /* Nazwa priorytetu awarii tak jak na liście i karcie: zatrzymanie wózka = „Wózek stoi” (test UR 20.12 w nocy: powiadomienie
     i „zgłoszony: …” mówiły „Maszyna stoi” przy awarii wózka). */
  const nazwaPriorytetuAwarii = (pr, slowniki, a) => (pr && pr.zatrzymuje && awariaWozka(a) ? 'Wózek stoi' : nazwaPriorytetu(pr, slowniki));

  /* Wiersz listy / nagłówek karty awarii. Etykieta statusu z kontraktu (a.etykieta),
     żeby mechanik, lider i Panel widzieli te same słowa (D9). */
  function wierszAwarii(a, { slowniki, pracownicy, stale, teraz, ja }) {
    const d = a.dane || {};
    const pr = priorytetInfo(stale, d.priorytet);
    const w = {
      id: a.id, numer: numer(a), status: a.status, etykieta: a.etykieta || a.status, aktywny: a.aktywny !== false,
      maszyna: d.maszyna || '—', maszynaNazwa: nazwaMaszynyKarty(slowniki, d.maszyna),
      linia: a.linia || d.linia || null,
      liniaNazwa: nazwaLinii(slowniki, a.linia || d.linia),
      stanowiskoNazwa: nazwaStanowiska(slowniki, d.stanowisko),
      opis: d.opis || '', zdjec: (d.zdjecia || []).length, priorytet: pr.kod, priorytetNazwa: pr.zatrzymuje && awariaWozka(a) ? 'Wózek stoi' : nazwaPriorytetu(pr, slowniki), zatrzymuje: !!pr.zatrzymuje, kolejnosc: pr.kolejnosc || 9,
      // „Stoi linia” tylko, dopóki awaria trwa — zamknięta z priorytetem „zatrzymanie” już linii nie zatrzymuje.
      stoi: a.aktywny !== false && !!pr.zatrzymuje, stoiNapis: awariaWozka(a) ? 'Wózek stoi' : napisStoi(slowniki),
      priorytetZgloszony: d.priorytet_zgloszony && d.priorytet_zgloszony !== d.priorytet ? nazwaPriorytetuAwarii(priorytetInfo(stale, d.priorytet_zgloszony), slowniki, a) : null,
      typUsterki: nazwaZeStalej(stale, 'typy_usterek', d.typ_usterki),
      powodWstrzymania: a.status === 'wstrzymana' ? nazwaZeStalej(stale, 'powody_wstrzymania', d.powod_wstrzymania) : null,
      mechanik: d.mechanik || null, mechanikNazwa: nazwaPracownika(pracownicy, d.mechanik),
      moja: !!ja && d.mechanik === ja,
      zglosil: nazwaPracownika(pracownicy, d.zglosil),
      czasZgloszenia: d.czas_zgloszenia || null,
      przestojMs: H().przestojMs(a, teraz),
      naprawaMs: H().czasNaprawyMs(a), reakcjaMs: H().czasReakcjiMs(a),
      czekaMs: a.status === 'oczekuje_potwierdzenia' && d.czas_zakonczenia_ur ? Math.max(0, teraz - ms(d.czas_zakonczenia_ur)) : null,
      oczekuje: !!a._oczekuje,
    };
    return w;
  }

  /* Lista aktywnych awarii: najpierw zatrzymania linii, potem wg priorytetu, a w nich od najnowszego zgłoszenia
     (właściciel 2026-11-19; dawniej od najdłuższego przestoju). filtr: 'wszystkie' | 'moje' | 'wolne' (nikt nie przyjął). */
  function listaAwarii({ awarie, slowniki, pracownicy, stale, teraz, ja, filtr }) {
    const wiersze = (awarie || []).filter(a => a.aktywny !== false)
      .map(a => wierszAwarii(a, { slowniki, pracownicy, stale, teraz, ja }))
      .filter(w => filtr === 'moje' ? w.moja : filtr === 'wolne' ? w.status === 'zgloszona' : true);
    return wiersze.sort((a, b) => (Number(b.zatrzymuje) - Number(a.zatrzymuje)) || (a.kolejnosc - b.kolejnosc) ||
      (String(b.czasZgloszenia || '').localeCompare(String(a.czasZgloszenia || ''))));
  }

  /* Zamknięte / anulowane z ostatnich dni — „co się działo”, najnowsze na górze. */
  function ostatnioZamkniete({ awarie, slowniki, pracownicy, stale, teraz, dni }) {
    const granica = teraz - (dni || 2) * 86400000;
    return (awarie || []).filter(a => a.aktywny === false && ms(a.zmieniono) >= granica)
      .map(a => wierszAwarii(a, { slowniki, pracownicy, stale, teraz }))
      .sort((a, b) => String(b.czasZgloszenia).localeCompare(String(a.czasZgloszenia)));
  }

  /* Przyciski następnego kroku — tylko te, które hub przyjmie (status + rola z kontraktu).
     Kolejność = kolejność na ekranie; pierwszy „główny” jest duży. */
  const KROKI = [
    { typ: 'awaria.przyjeta', tekst: 'Jadę', glowny: true },
    { typ: 'awaria.naprawa_rozpoczeta', tekst: 'Na miejscu — skanuj maszynę', glowny: true, skan: true },
    { typ: 'awaria.wznowiona', tekst: 'Wznów naprawę', glowny: true },
    // Grafitowy jak każdy główny przycisk (STYL-GK §1) — zieleń zostaje dla stanu „zgodne / gotowe”, nie dla przycisku.
    { typ: 'awaria.zakonczona_ur', tekst: 'Zakończ naprawę', glowny: true },
    { typ: 'awaria.wstrzymana', tekst: 'Wstrzymaj' },
    // Sam priorytet (UI etap 2): typ usterki mechanik wybiera raz — w „Zakończ naprawę”, kiedy już wie, co się zepsuło.
    { typ: 'awaria.sklasyfikowana', tekst: 'Priorytet' },
    { typ: 'awaria.przypisana', tekst: 'Przekaż koledze' },
    { typ: 'awaria.komentarz', tekst: 'Notatka' },
    { typ: 'awaria.anulowana', tekst: 'Fałszywy alarm', alarm: true },
  ];
  // Kroki, po których awaria jest MOJA (kontrakt wpisuje autora jako mechanika) — przy cudzej awarii najpierw pytanie.
  const KROKI_PRZEJMUJACE = ['awaria.przyjeta', 'awaria.naprawa_rozpoczeta', 'awaria.wznowiona', 'awaria.zakonczona_ur'];

  /* Okno przed krokiem przejmującym — z imieniem w treści, bo mechanik musi wiedzieć, komu zabiera robotę (i do kogo
     zadzwonić, zanim pojedzie). Imienia nie odmieniamy, więc nie stoi po „od” („od Tomasz Wójcik” — audyt 2026-10-12). */
  function pytaniePrzejecia(pracownicy, prowadzi) {
    const kto = nazwaPracownika(pracownicy, prowadzi) || 'kolega';
    return { tytul: 'Przejąć awarię?', tresc: `Awarię prowadzi ${kto}. Po tym kroku będzie Twoja.`, przycisk: 'Przejmij' };
  }
  /* Decyzja właściciela 2026-12-20 (ur.json 0.7.0): przegląd przydzielony koledze można zacząć — z przejęciem (hub wpisuje
     mechanikiem tego, kto zaczyna, i powiadamia kolegę). Przed skanem krótkie pytanie, bo mechanik musi wiedzieć, komu zabiera robotę.
     null = przegląd bez przydziału albo mój — bez pytania. Imienia nie odmieniamy (jak w pytaniePrzejecia). */
  function pytaniePrzejeciaPrzegladu(pracownicy, przeglad, ja) {
    const przydzielony = ((przeglad && przeglad.dane) || {}).mechanik;
    if (!przydzielony || przydzielony === ja) return null;
    const kto = nazwaPracownika(pracownicy, przydzielony) || 'kolega';
    return { tytul: 'Przejąć przegląd?', tresc: `Przegląd przydzielony: ${kto}. Po starcie będzie Twój, a ${kto} dostanie powiadomienie.`, przycisk: 'Przejmij' };
  }
  /* Kroki naprawy przy awarii kolegi, których Pracownik UR (bez nadzoru) nie może zrobić — bliźniak hala.py → TYPY_PROWADZENIA_AWARII
     (także „Wstrzymaj”: hub odrzucał je z „Tę awarię prowadzi …”, a telefon pokazywał przycisk — audyt 2026-11-30). */
  const KROKI_PROWADZENIA = ['awaria.przyjeta', 'awaria.przypisana', 'awaria.naprawa_rozpoczeta', 'awaria.wstrzymana', 'awaria.wznowiona', 'awaria.zakonczona_ur'];
  /* Czy prowadzący naprawę blokuje innych Pracowników UR (hala.py → blad_cudzej_awarii): nie, gdy nie ma go w systemie, ma wyłączone
     konto albo jest dziś na urlopie — wtedy awarię przejmuje każdy z działu (z pytaniem „Przejąć awarię?”). Bez listy pracowników
     (stary wywołujący) — blokuje, jak dotąd. */
  function prowadzacyBlokuje(prowadzi, { pracownicy, slowniki, teraz }) {
    if (!Array.isArray(pracownicy)) return true;
    const p = pracownicy.find(x => x.id === prowadzi);
    if (!p || p.aktywny === false) return false;
    if (typeof teraz === 'number' && H() && H().naUrlopie && H().naUrlopie(slowniki, prowadzi, dzienZakladu(teraz))) return false;
    return true;
  }
  function akcjeAwarii(awaria, { kontrakt, pracownik, pracownicy, slowniki, teraz }) {
    // Zamknięta / anulowana: koniec pracy UR. Notatkę kontrakt by przyjął, ale na hali nikt jej już nie przeczyta.
    if (!awaria || !kontrakt || !pracownik || awaria.aktywny === false) return [];
    const st = awaria.status;
    let lista = KROKI.filter(k => dozwolonyZ(kontrakt, k.typ, st) && mozna(kontrakt, pracownik, k.typ));
    // „Zakończ” z „Pracownik UR w drodze” pozwala kontrakt, ale Pracownik UR najpierw jest na miejscu —
    // pokazujemy go dopiero od „Naprawa w toku”, żeby nikt nie zamknął awarii jadąc do niej.
    if (st === 'przyjeta' || st === 'zgloszona') lista = lista.filter(k => k.typ !== 'awaria.zakonczona_ur');
    // Awarię prowadzi kolega: „Na miejscu” przejęłoby ją bez słowa (kontrakt nadpisuje mechanika) —
    // krok zostaje, ale nie jako główny i z pytaniem „przejąć?” (pole przejmuje = kto prowadzi).
    // „Jadę” też: lider UR przypisał zgłoszoną awarię koledze, a awaria.przyjeta wpisuje mechanikiem autora
    // (recenzja 2026-10-05).
    const prowadzi = ((awaria.dane || {}).mechanik) || null;
    const cudza = !!prowadzi && prowadzi !== pracownik.id;
    // W3 (właściciel 2026-11-26; bliźniak hala.py → blad_cudzej_awarii): awarię kolegi kontynuuje i kończy on albo nadzór (Lider UR,
    // kierownik zakładu, Menedżer). Pracownik UR nie dostaje przy niej kroków naprawy (Jadę, Na miejscu, Wstrzymaj, Wznów, Zakończ)
    // ani „Przekaż koledze” — hub by je odrzucił; zostają notatka, priorytet i „Fałszywy alarm”. Nadzór dalej przejmuje z pytaniem
    // „Przejąć awarię?”. Prowadzący nieaktywny albo na urlopie nie blokuje (jak hub) — kroki wracają z tym samym pytaniem.
    const nadzor = (pracownik.role || []).some(r => ['kierownik_ur', 'kierownik', 'admin'].includes(r));
    if (cudza && !nadzor && (pracownik.role || []).includes('mechanik') && prowadzacyBlokuje(prowadzi, { pracownicy, slowniki, teraz })) {
      lista = lista.filter(k => !KROKI_PROWADZENIA.includes(k.typ));
    }
    // Na liście jest tylko jeden główny krok — ten pierwszy.
    let byl = false;
    return lista.map(k => {
      const przejmuje = cudza && KROKI_PRZEJMUJACE.includes(k.typ) ? prowadzi : null;
      const g = k.glowny && !byl && !przejmuje;
      if (g) byl = true;
      return Object.assign({}, k, { glowny: g, przejmuje });
    });
  }

  /* Karta awarii (UI etap 2, „mniej na karcie”): na wierzchu jeden duży przycisk następnego kroku (Jadę / Na miejscu —
     skanuj / Zakończ naprawę… — główny z akcjeAwarii) i kroki zmieniające stan (Wstrzymaj, przejęcie cudzej awarii);
     rzadkie rzeczy — przekazanie, notatka, priorytet, fałszywy alarm — pod „Więcej”. Gdy na wierzchu nie byłoby nic
     (np. czeka na lidera: zostaje priorytet i notatka), nie chowamy ich za „Więcej” — jedno dotknięcie mniej. */
  const KROKI_WIECEJ = ['awaria.przypisana', 'awaria.komentarz', 'awaria.sklasyfikowana', 'awaria.anulowana'];
  /* 21.12 (dzień testów, STYL-GK): przyciski stoją po dwa w rzędzie; główny krok i skan zajmują cały rząd. Gdy zwykłych zostaje
     nieparzyście, ostatni („Wstrzymaj” obok „Zakończ naprawę”) też bierze cały rząd — zamiast samotnej połówki. */
  const NA_CALY_RZAD = a => !!a.glowny || a.typ === 'awaria.naprawa_rozpoczeta';
  function calyRzad(lista) {
    const pol = lista.filter(a => !NA_CALY_RZAD(a));
    const ostatni = pol.length % 2 ? pol[pol.length - 1] : null;
    return lista.map(a => (a === ostatni ? Object.assign({}, a, { cala: true }) : a));
  }
  function ukladAkcji(akcje) {
    const lista = akcje || [];
    const wierzch = lista.filter(a => !KROKI_WIECEJ.includes(a.typ));
    const wiecej = KROKI_WIECEJ.map(t => lista.find(a => a.typ === t)).filter(Boolean);
    return wierzch.length ? { wierzch: calyRzad(wierzch), wiecej: calyRzad(wiecej) } : { wierzch: calyRzad(wiecej), wiecej: [] };
  }

  /* Lider Utrzymania Ruchu (albo admin) — Plan i KPI. Mechanik KPI nie ogląda (UI etap 2): liczby są dla tego, kto rozlicza dział. */
  const kierownikUR = p => !!p && (p.role || []).some(r => r === 'kierownik_ur' || r === 'admin');

  /* R3 (właściciel 2026-11-09): KPI i zestawienia CSV ma TYLKO kierownik zakładu i administrator — także w UR. Lider Utrzymania Ruchu
     i mechanik KPI nie widzą (wcześniej: lider UR; kierownik zakładu nie widział go w UR, choć hub mu pozwalał). Plan
     przeglądów zostaje przy liderze UR (kierownikUR). Serwer: tryb „tylko loguj” (HALA_KPI_CSV_TYLKO_KIEROWNIK=1 = odmowa). */
  // R3 po decyzji właściciela 2026-12-11 („tak, tylko swój dział”): Lider UR też — awarie to praca jego działu (serwer: ur/serwer, 200).
  // 1.54.0 (właściciel 2026-12-18): Prezes ogląda statystyki jak Kierownik zakładu (serwer: ur/serwer, rola „prezes” w GET /api/v1/ur/kpi).
  const mozeKpi = p => !!p && (p.role || []).some(r => r === 'kierownik' || r === 'admin' || r === 'kierownik_ur' || r === 'prezes');

  /* Audyt po aktualizacji 2 (18.12): ekrany, które ta osoba może otworzyć z adresu (kotwica, powiadomienie, powłoka #ur/…). Plan
     i karty przeglądów — Lider UR (kierownikUR), Statystyki — mozeKpi; inne osoby z #plan/#kpi wracają do listy (ekranZAdresu: nieznany
     ekran → Awarie), jak kotwice spoza roli w Produkcji (Lider.ekranDostepny), a nie widzą pustego ekranu bez tytułu (np. Prezes #ur/plan). */
  const TYLKO_DLA = { plan: kierownikUR, karta: kierownikUR, kpi: mozeKpi };
  const ekranyRoli = (ekrany, p) => (ekrany || []).filter(e => !TYLKO_DLA[e] || TYLKO_DLA[e](p));

  /* Gotowe opisy naprawy — mechanik w rękawicach dotyka, a nie pisze (instrukcja §7). */
  const GOTOWE_OPISY = ['Wymiana części', 'Regulacja', 'Czyszczenie', 'Dokręcenie połączeń', 'Smarowanie',
    'Reset i kalibracja', 'Wymiana bezpiecznika', 'Uszczelnienie', 'Naprawa przewodu', 'Wymiana czujnika'];
  const POWODY_ANULOWANIA = ['Fałszywy alarm', 'Zgłoszenie podwójne', 'Usterka ustąpiła sama', 'Obsługa operatora, nie UR'];
  const MAKS_ZDJEC = 20;             // hub przyjmuje najwyżej 20 plików w jednym polu
  const MAKS_POWODU = 1000;          // kontrakt: awaria.anulowana → powod.maks (test: widok-testy.js)

  /* Powód „Fałszywy alarm?”: gotowy (dotknięcie) + własny opis, razem „Gotowy — opis”. Pole opisu ma maxlength 1000,
     ale gotowy dokłada do 26 znaków — 1000 wpisanych + gotowy hub odrzucał („za długie”), a awaria zostawała aktywna
     (przegląd 2026-10-07). Limit pilnujemy dla całości, przed zapisem. */
  function powodAnulowania(gotowy, wpisany) {
    const powod = [gotowy, String(wpisany || '').trim()].filter(Boolean).join(' — ');
    if (!powod) return { powod, blad: 'Wybierz albo wpisz powód.' };
    if (powod.length > MAKS_POWODU) {
      return { powod, blad: `Powód za długi: ${powod.length} znaków${gotowy ? ' razem z „' + gotowy + '”' : ''}, najwyżej ${MAKS_POWODU}. Skróć opis.` };
    }
    return { powod, blad: null };
  }

  /* Formularz „Zakończ naprawę”: { gotowe: [..], dopisek, typ_usterki, czesci, zdjecia } */
  function opisNaprawy(f) {
    const czesci = [].concat(f.gotowe || []).filter(Boolean);
    const dopisek = String(f.dopisek || '').trim();
    return (czesci.join(', ') + (czesci.length && dopisek ? '. ' : '') + dopisek).trim();
  }
  // zdjecieMaszyny — naprawę zaczęto bez skanu QR (wymagaZdjeciaMaszyny): bez zdjęcia „Zakończ naprawę” nie przejdzie (hub też odrzuci).
  function bledyZakonczenia(f, zdjecieMaszyny) {
    const b = [];
    const opis = opisNaprawy(f);
    if (!opis) b.push('Wybierz, co zrobiono, albo dopisz opis naprawy.');
    if (opis.length > 2000) b.push('Opis naprawy jest za długi (najwyżej 2000 znaków).');
    if (String(f.czesci || '').length > 1000) b.push('Lista części jest za długa (najwyżej 1000 znaków).');
    if ((f.zdjecia || []).length > MAKS_ZDJEC) b.push(`Najwyżej ${MAKS_ZDJEC} zdjęć — usuń nadmiarowe.`);
    if (zdjecieMaszyny && !(f.zdjecia || []).length) b.push(BRAK_ZDJECIA_MASZYNY.awaria);
    return b;
  }

  /* „QR albo zdjęcie” (decyzja właściciela 2026-12-20; kontrakt 1.56.0, ur.json 0.8.0): przegląd i naprawę awarii zaczyna się skanem
     naklejki ALBO bez skanu. Start bez skanu wysyła bez_qr: true i wtedy zakończenie wymaga zdjęcia maszyny (wymagane_jesli w kontrakcie —
     hub odrzuca zakończenie bez zdjęcia, hala.zapisz nie wkłada go do kolejki). Skan (albo wpisany kod — W.sprawdzMaszyne, równoważny
     skanowi) wysyła bez_qr: false — zdjęcie niepotrzebne, jak dotąd. Stary telefon pola nie wysyła i nowego wymogu nie ma. */
  const BRAK_ZDJECIA_MASZYNY = {
    awaria: 'Zrób zdjęcie maszyny — naprawę zaczęto bez skanu QR.',
    przeglad: 'Zrób zdjęcie maszyny — przegląd zaczęto bez skanu QR.',
  };
  const ZACZNIJ_BEZ_SKANU = 'Zacznij bez skanu';
  const daneStartu = qr => (qr ? { qr, bez_qr: false } : { bez_qr: true });
  const wymagaZdjeciaMaszyny = obiekt => !!(obiekt && obiekt.dane && obiekt.dane.bez_qr === true);
  // Pytanie po zamknięciu skanera bez kodu (rodzaj: 'awaria' | 'przeglad').
  const pytanieBezSkanu = rodzaj => ({ tytul: 'Zacząć bez skanu?', przycisk: ZACZNIJ_BEZ_SKANU,
    tresc: `Możesz zacząć bez skanowania naklejki. Przy „${rodzaj === 'przeglad' ? 'Zakończ przegląd' : 'Zakończ naprawę'}” zrób wtedy zdjęcie maszyny.` });

  /* Okno informacyjne o zmianie (raz na osobę; wzór: okno „Auto czeka na załadunek” magazynierów, wspolne/klient/zlecenia.js —
     ten sam dialog .hala-okno.hala-zaladunek-okno i „Rozumiem” pamiętane w localStorage dla osoby). Tylko Pracownik UR (mechanik)
     i Lider UR (kierownik_ur) — inne role (podgląd Prezesa, kierownik zakładu, admin) go nie dostają. Czysta funkcja: null = bez okna. */
  const KLUCZ_OKNA_BEZ_QR = 'hala.ur.okno-bez-qr.';
  function oknoBezQr(pracownik, przeczytane) {
    if (!pracownik || !pracownik.id || przeczytane) return null;
    if (!(pracownik.role || []).some(r => r === 'mechanik' || r === 'kierownik_ur')) return null;
    return { klucz: KLUCZ_OKNA_BEZ_QR + pracownik.id, tytul: 'Przeglądy i awarie bez QR',
             zdania: ['Przegląd i naprawę awarii możesz teraz zacząć bez skanowania naklejki — przycisk „Zacznij bez skanu”.',
                      'Jeśli nie zeskanujesz naklejki, przy zakończeniu zrób zdjęcie maszyny. Bez zdjęcia „Zakończ” nie przejdzie.',
                      'Skan QR dalej działa — po skanie zdjęcie nie jest potrzebne.'] };
  }
  function daneZakonczenia(f) {
    const d = { opis_naprawy: opisNaprawy(f) };
    if (f.typ_usterki) d.typ_usterki = f.typ_usterki;
    if (String(f.czesci || '').trim()) d.czesci = String(f.czesci).trim();
    if ((f.zdjecia || []).length) d.zdjecia = f.zdjecia.slice();
    return d;
  }

  /* Kod wpisany ręcznie w oknie skanera → tekst, jaki dałby skan naklejki. Mechanik przy brudnej naklejce wpisuje sam
     kod („WT-01”, „ wt-01”), a Hala.odczytajKod rozumie tylko „HALA:M:WT-01” — wpisany kod był „nieznany” i start
     przeglądu (qr obowiązkowe) był niemożliwy. Wielkość liter i spacje bez znaczenia; najpierw maszyny, potem stanowiska
     i linie (błąd „to kod stanowiska”). Kod pełny, qr ze słownika i nieznany tekst wracają bez zmian. Bliźniak: Lider. */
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

  /* Czy zeskanowany (albo wpisany) kod to ta maszyna. Kody HALA:M:…, kody zastane z pola qr słownika i sam kod
     maszyny wpisany ręcznie. qr = tekst do zdarzenia (dla wpisanego „wt-01” — „HALA:M:WT-01”, jak ze skanu). */
  function sprawdzMaszyne(tekst, slowniki, oczekiwana) {
    const qr = kodZeSkanu(tekst, slowniki);
    const k = H().odczytajKod(qr, slowniki);
    const ok = k.rodzaj === 'maszyny' && k.kod === oczekiwana;
    let blad = null;
    if (!ok) {
      if (k.rodzaj === 'maszyny') blad = `To ${nazwaMaszyny(slowniki, k.kod)} (${k.kod}), nie ta maszyna. Zeskanuj kod maszyny: ${nazwaMaszyny(slowniki, oczekiwana)} (${oczekiwana}).`;   // 21.12: „a potrzebna Robot…” — rodzaj nazwy nie pasował
      // „Zeskanuj kod maszyny: Pilarka 1” — nazwy nie odmienimy, więc nie po „na” (audyt 2026-10-12).
      else if (k.rodzaj) blad = `To kod ${k.rodzaj === 'stanowiska' ? 'stanowiska' : k.rodzaj === 'linie' ? 'linii' : 'identyfikatora'}, nie maszyny. Zeskanuj kod maszyny: ${nazwaMaszyny(slowniki, oczekiwana)} (${oczekiwana}).`;
      else blad = `Nieznany kod „${k.kod}”. Zeskanuj kod maszyny: ${nazwaMaszyny(slowniki, oczekiwana)} (${oczekiwana}).`;
    }
    return { ok, kod: k.kod, blad, qr };
  }

  /* Komu można przekazać awarię: mechanicy i lider UR, bez mnie. */
  function mechanicy(pracownicy, ja) {
    return (pracownicy || []).filter(p => p.aktywny !== false && p.id !== ja &&
      (p.role || []).some(r => r === 'mechanik' || r === 'kierownik_ur'))
      .sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'));
  }

  /* „Przekaż koledze” (test UR 20.12 w nocy): bez osoby, która już prowadzi awarię (przekazanie „do siebie samej” nic nie zmienia),
     a osoba na urlopie dziś — z dopiskiem „(urlop)”, żeby awaria nie trafiła po cichu do kogoś, kogo nie ma (jak prowadzacyBlokuje). */
  function doPrzekazania(pracownicy, ja, { prowadzi, slowniki, teraz } = {}) {
    return mechanicy(pracownicy, ja).filter(p => p.id !== prowadzi).map(p => {
      const urlop = typeof teraz === 'number' && H() && H().naUrlopie && H().naUrlopie(slowniki, p.id, dzienZakladu(teraz));
      return { kod: p.id, nazwa: urlop ? `${p.nazwa} (urlop)` : p.nazwa };
    });
  }

  /* Konflikt z huba po ludzku (instrukcja §6 pkt 3): drugi mechanik przyjął tę samą awarię. */
  function komunikatKonfliktu(zdarzenie, awaria, { pracownicy, ja }) {
    const typ = zdarzenie && zdarzenie.typ;
    if (!typ || !typ.startsWith('awaria.')) return null;
    const d = (awaria && awaria.dane) || {};
    const nr = awaria && awaria.numer ? `${awaria.numer} ` : '';
    const kto = d.mechanik && d.mechanik !== ja ? nazwaPracownika(pracownicy, d.mechanik) : null;
    if ((typ === 'awaria.przyjeta' || typ === 'awaria.naprawa_rozpoczeta') && kto) return `Awarię ${nr}przyjął już ${kto}.`;
    if (awaria && awaria.status === 'anulowana') return `Awaria ${nr}została odwołana — nic nie zmieniono.`;
    if (awaria && awaria.status === 'zamknieta') return `Awaria ${nr}jest już zamknięta — nic nie zmieniono.`;
    return `Awaria ${nr}ma już status „${(awaria && awaria.etykieta) || '?'}” — nic nie zmieniono. Sprawdź kartę.`;
  }

  /* Czy nowe zdarzenie z huba ma zadzwonić w telefonie mechanika. Konflikt (hub zapisał fakt z `uwaga`, ale stan się
     nie zmienił — np. drugie zgłoszenie tej samej awarii z telefonu, który był offline) nie dzwoni: mechanik biegłby
     do czegoś, czego na liście nie ma (etap 1). Sam poprawiony czas telefonu (Hala.UWAGA_CZASU) konfliktem nie jest —
     awaria ze złym zegarem lidera dalej dzwoni. Bez Hala.jestKonflikt (stary hala.js) każda uwaga = konflikt. */
  function powiadomienie(z, { ja, slowniki, stale, awaria }) {
    if (!z || z.autor === ja) return null;
    if (z.uwaga && (!H() || !H().jestKonflikt || H().jestKonflikt(z.uwaga))) return null;
    const d = z.dane || {};
    if (z.typ === 'awaria.zgloszona') {
      const pr = priorytetInfo(stale, d.priorytet);
      return { tytul: pr.zatrzymuje ? `STOI: ${nazwaMaszyny(slowniki, d.maszyna)}` : `Awaria: ${nazwaMaszyny(slowniki, d.maszyna)}`,
               tresc: `${wieleLinii(slowniki) ? nazwaLinii(slowniki, d.linia) + ' · ' : ''}${nazwaPriorytetuAwarii(pr, slowniki, { dane: d })}${d.opis ? ' — ' + d.opis : ''}`,
               pilna: !!pr.zatrzymuje, obiekt: z.obiekt, nowa: true };
    }
    if (z.typ === 'awaria.przypisana' && d.mechanik === ja) {
      // Z nazwą maszyny (test UR 20.12 w nocy): pusta treść nie mówiła, do której maszyny iść, a dwa przekazania były dwoma identycznymi wpisami.
      const ad = (awaria && awaria.dane) || {};
      return { tytul: `Przekazano Ci awarię${ad.maszyna ? ': ' + nazwaMaszyny(slowniki, ad.maszyna) : ''}`, tresc: awaria && awaria.numer ? numer(awaria) : '',
               pilna: false, dzwiek: 'pilne', obiekt: z.obiekt };
    }
    if (z.typ === 'awaria.potwierdzenie_odrzucone') {
      // Alarm (trzy serie tonów) tylko u mechanika, który prowadzi awarię — dzwonił u wszystkich i nie mówił, która
      // maszyna (audyt 2026-10-12). awaria = obiekt z telefonu (ur.js); bez niego albo bez mechanika — u każdego.
      const ad = (awaria && awaria.dane) || {};
      if (ad.mechanik && ad.mechanik !== ja) return null;
      // Pilne (czerwony komunikat), ale dźwięk zwykłej awarii — bez trzech serii zatrzymania, linia nie musi stać.
      return { tytul: `Lider: naprawa nie pomogła${ad.maszyna ? ' — ' + nazwaMaszyny(slowniki, ad.maszyna) : ''}`, tresc: d.powod || '',
               pilna: true, dzwiek: 'awaria', obiekt: z.obiekt };
    }
    return null;
  }

  /* Czy zdarzenie z huba jest „nowe” (dzwonić) czy zaległe (po otwarciu aplikacji — tylko lista).
     Liczy się chwila dotarcia do huba (czas_serwera), nie chwila na telefonie lidera: awaria zgłoszona
     bez zasięgu o 10:00 i wysłana o 10:12 ma zadzwonić o 10:12 (błąd z przeglądu kodu). */
  const SWIEZE_MS = 10 * 60000;
  /* Tytuł kilku powiadomień naraz: „Nowe awarie: N” tylko, gdy wszystkie to zgłoszenia — przekazanie i „naprawa nie pomogła” nowymi
     awariami nie są (test UR 20.12 w nocy). */
  const tytulPaczki = lista => ((lista || []).every(x => x && x.nowa) ? `Nowe awarie: ${lista.length}` : `Powiadomienia: ${(lista || []).length}`);
  function swieze(z, teraz) {
    const t = ms((z && (z.czas_serwera || z.czas)) || '');
    return !isNaN(t) && teraz - t <= SWIEZE_MS;
  }
  /* Dokąd prowadzi dotknięcie powiadomienia: jedna awaria → jej karta, kilka naraz → lista. */
  const adresPowiadomienia = p => (p && p.obiekt ? `#awaria/${encodeURIComponent(p.obiekt)}` : '#awarie');

  /* Ekran z adresu: '#awarie', '#awaria/<id>', '#przeglady'… → { nazwa, parametr }. „#awaria/<id>” daje też push z huba
     (recenzja 2026-10-05). Gdy tej awarii nie ma w telefonie (jeszcze nie doszła po starcie z powiadomienia albo wypadła
     z okna dni) — lista awarii z `zastepczy` i `czeka` = id: ur.js przełączy na kartę, gdy awaria dojdzie. Pusta karta
     „Nie ma takiej awarii” była ślepą uliczką. Zepsute „%” w adresie nie może wywrócić nawigacji — wtedy bez parametru. */
  function ekranZAdresu(hash, ekrany, jestAwaria) {
    const [nazwa, ...reszta] = (String(hash || '').replace(/^#/, '') || ((ekrany || []).includes('pulpit') ? 'pulpit' : 'awarie')).split('/');
    let parametr = null;
    try { parametr = reszta.map(decodeURIComponent).join('/') || null; } catch (e) { parametr = null; }
    if (!(ekrany || []).includes(nazwa)) return { nazwa: 'awarie', parametr };
    if (nazwa === 'awaria' && !(parametr && jestAwaria(parametr))) return { nazwa: 'awarie', parametr: null, zastepczy: true, czeka: parametr };
    return { nazwa, parametr };
  }

  /* Historia z huba (zdarzenia obiektu) → wiersze „kto, kiedy, co”. */
  function historiaAwarii(zdarzenia, { kontrakt, pracownicy, stale, teraz, slowniki }) {
    const opis = z => {
      const d = z.dane || {};
      switch (z.typ) {
        case 'awaria.zgloszona': return `Zgłoszona${d.opis ? ': ' + d.opis : ''}${(d.zdjecia || []).length ? ' (zdjęcia: ' + d.zdjecia.length + ')' : ''}`;   // notatka i zdjęcie nieobowiązkowe (D47)
        // Historia mówi, co się stało (jak plakietka „Pracownik UR w drodze”), a nie napis z przycisku „Jadę” (test UR 20.12 w nocy).
        case 'awaria.przyjeta': return 'Przyjęta — Pracownik UR w drodze';
        case 'awaria.naprawa_rozpoczeta': return d.qr ? 'Na miejscu (skan maszyny)' : 'Na miejscu (bez skanu)';
        case 'awaria.wstrzymana': return `Wstrzymana: ${nazwaZeStalej(stale, 'powody_wstrzymania', d.powod) || ''}${d.opis ? ' — ' + d.opis : ''}`;
        case 'awaria.wznowiona': return 'Wznowiona';
        // Od UI etap 2 „Priorytet” wysyła sam priorytet — bez „Typ: —” na początku.
        case 'awaria.sklasyfikowana': return d.typ_usterki
          ? `Typ: ${nazwaZeStalej(stale, 'typy_usterek', d.typ_usterki) || d.typ_usterki}${d.priorytet ? ', priorytet: ' + nazwaPriorytetu(priorytetInfo(stale, d.priorytet), slowniki) : ''}`
          : `Priorytet: ${d.priorytet ? nazwaPriorytetu(priorytetInfo(stale, d.priorytet), slowniki) : '—'}`;   // jak lista: „Maszyna stoi” przy jednej linii
        case 'awaria.przypisana': return `Przekazana: ${nazwaPracownika(pracownicy, d.mechanik)}`;
        case 'awaria.zakonczona_ur': return `Zakończona przez Utrzymanie Ruchu: ${d.opis_naprawy || ''}`;
        case 'awaria.potwierdzona': return 'Potwierdzone — działa';      // test 19.12: potwierdza też Magazyn i kierownik; kto — kolumna „kto”
        case 'awaria.potwierdzenie_odrzucone': return `Nie działa — ${d.powod || ''}`;
        case 'awaria.anulowana': return `Odwołana: ${d.powod || ''}`;
        case 'awaria.komentarz': return `Notatka: ${d.tekst || ''}`;
        default: return ((kontrakt && kontrakt.zdarzenia[z.typ]) || {}).opis || z.typ;
      }
    };
    return (zdarzenia || []).slice().sort((a, b) => (a.seq || 0) - (b.seq || 0)).map(z => ({
      kiedy: kiedy(z.czas, teraz), kto: nazwaPracownika(pracownicy, z.autor), co: opis(z), uwaga: z.uwaga || null,
    }));
  }

  // ------------------------------------------------------------ KPI (Hala.kpiAwarii — jedne liczby, etap 3)

  /* KPI awarii w [od, do) liczy JEDNA wspólna funkcja Hala.kpiAwarii (bliźniak kpi_awarii w hubie, wektory
     wspolne/testy/wektory-reduktora.json → kpi_awarii) — te same liczby co Panel i raport zmiany lidera (D37).
     Definicje (KONTRAKT §6.1): anulowane się nie liczą; MTTR — od zgłoszenia do „Zakończona przez UR” (D8);
     reakcja — do przyjęcia; MTBF — średni czas pracy maszyny między awariami zatrzymującymi, od potwierdzenia naprawy
     do następnego zgłoszenia (D44; ponowne zgłoszenie w trakcie awarii to ta sama przerwa); przestój — przycięty do okresu, nakładające się awarie maszyny/linii liczą się raz.
     Tu dokładamy tylko nazwy ze słowników (rozszerzenie.py → kpi robi to samo w hubie). */
  function kpi({ awarie, od, do: do_, teraz, maszyna, linia, slowniki, stale }) {
    const zatrzymujace = ((stale && stale.priorytety) || []).filter(p => p.zatrzymuje).map(p => p.kod);
    const w = H().kpiAwarii(awarie, { od: od || null, do: do_ || null, teraz, maszyna: maszyna || null, linia: linia || null, zatrzymujace });
    const nazwa = (slownik, kod) => ((((slowniki || {})[slownik]) || {})[kod] || {}).nazwa || kod;
    w.maszyny = w.maszyny.map(m => Object.assign({ kod: m.kod, nazwa: nazwa('maszyny', m.kod) }, m));
    w.linie = w.linie.map(l => Object.assign({ kod: l.kod, nazwa: nazwaLinii(slowniki, l.kod) }, l));
    return w;
  }

  /* Okres KPI: od początku dnia zakładu sprzed N dni do teraz. Do 30 dni liczy telefon,
     dłużej — hub (telefon trzyma tylko 30 dni awarii, Hala.utworz dni: 30). */
  const OKRESY_DNI = [{ kod: '7', nazwa: '7 dni', dni: 7 }, { kod: '30', nazwa: '30 dni', dni: 30 },
                      { kod: '90', nazwa: '90 dni', dni: 90 }, { kod: '365', nazwa: 'Rok', dni: 365 }];
  /* Audyt Statystyk 11.12 (właściciel, U1): przyciski okresów jak Panel → Statystyki (Ta zmiana · Dziś · Tydzień · Miesiąc, te same okna
     kalendarzowe co Panel — te same liczby), „Rok” zostaje dodatkowo (przegląd maszyn za rok). Stare kody 7/30/90 dalej działają
     (pamięć telefonu hala.ur.kpi, testy) — kpi.js zamienia je przy odczycie na Tydzień/Miesiąc (KOD_Z_PAMIECI). */
  const OKRESY = [{ kod: 'zmiana', nazwa: 'Ta zmiana' }, { kod: 'dzis', nazwa: 'Dziś' }, { kod: 'tydzien', nazwa: 'Tydzień' },
                  { kod: 'miesiac', nazwa: 'Miesiąc' }, { kod: '365', nazwa: 'Rok', dni: 365 }];
  const KOD_Z_PAMIECI = { 7: 'tydzien', 30: 'miesiac', 90: 'miesiac' };
  /* Okno kalendarzowe jak HalaWyniki.okno / Panel (czas zakładu): dzień, tydzień od poniedziałku, miesiąc — od..do (do = początek następnego). */
  function oknoKalendarza(kod, teraz) {
    const l = H().lokalny(teraz), z = (r, m, d) => H().zLokalnego(r, m, d, 0, 0);
    if (kod === 'dzis') return { od: z(l.rok, l.miesiac, l.dzien), do: z(l.rok, l.miesiac, l.dzien + 1) };
    if (kod === 'tydzien') {
      const dt = (new Date(Date.UTC(l.rok, l.miesiac - 1, l.dzien)).getUTCDay() + 6) % 7;
      return { od: z(l.rok, l.miesiac, l.dzien - dt), do: z(l.rok, l.miesiac, l.dzien - dt + 7) };
    }
    return { od: z(l.rok, l.miesiac, 1), do: z(l.rok, l.miesiac + 1, 1) };
  }
  /* zakres (D47, „Zakres” z datami): {od, do (ms — HalaMiary.zakres: od północy „od” do północy po „do”), opis}. Telefon
     liczy sam, gdy zakres zaczyna się nie wcześniej niż okres „30 dni” (tyle trzyma), inaczej hub. Plan przeglądów —
     do końca dnia „do”. */
  function okresKpi(kod, teraz, zakres, zmiana) {
    // Ta zmiana — okno bieżącej zmiany (hala.zmianaTeraz()); poza zmianą — Dziś (nie puste liczby).
    if (kod === 'zmiana' && zmiana && zmiana.od && zmiana.do) {
      const od = Date.parse(zmiana.od), do_ = Date.parse(zmiana.do);
      // Test 19.12: termin przeglądu = koniec dnia zakładu, więc plan zmiany sięga co najmniej do końca dnia, w którym zmiana się zaczęła
      // (inaczej zmiana dzienna 6–14 nigdy nie miała przeglądów w planie — kafel 0/0; nocna 22–6 łapała termin 23:59 i miała liczby).
      const doPlanu = Math.max(do_, ms(koniecDnia(dzienZakladu(od))) + 1);
      return { kod, nazwa: 'Ta zmiana', od: new Date(od).toISOString(), do: new Date(do_).toISOString(), doPlanu: new Date(doPlanu).toISOString(),
               zHuba: od < Date.parse(okresKpi('30', teraz).od) };
    }
    if (kod === 'zmiana' || kod === 'dzis' || kod === 'tydzien' || kod === 'miesiac') {
      const k = kod === 'zmiana' ? 'dzis' : kod, o = oknoKalendarza(k, teraz);
      return { kod, nazwa: kod === 'zmiana' ? 'Dziś (teraz nie trwa żadna zmiana)' : (OKRESY.find(x => x.kod === k) || {}).nazwa, od: new Date(o.od).toISOString(), do: new Date(o.do).toISOString(),
               doPlanu: new Date(o.do).toISOString(), zHuba: o.od < Date.parse(okresKpi('30', teraz).od) };
    }
    if (kod === 'zakres' && zakres && typeof zakres.od === 'number' && typeof zakres.do === 'number' && zakres.od < zakres.do) {
      const od30 = Date.parse(okresKpi('30', teraz).od);
      return { kod: 'zakres', nazwa: zakres.opis || 'Zakres', od: new Date(zakres.od).toISOString(), do: new Date(zakres.do).toISOString(),
               doPlanu: new Date(zakres.do).toISOString(), zHuba: zakres.od < od30 };
    }
    const o = OKRESY_DNI.find(x => x.kod === kod) || OKRESY_DNI[1];
    const odDnia = dodajDni(dzienZakladu(teraz), -(o.dni - 1));
    const [r, m, d] = odDnia.split('-').map(Number);
    // doPlanu: przeglądy z terminem dziś (termin = koniec dnia) też należą do okresu — zrobiony rano liczy się od razu.
    return { kod: o.kod, nazwa: o.nazwa, od: new Date(H().zLokalnego(r, m, d, 0, 0)).toISOString(),
             do: new Date(teraz + 1000).toISOString(), doPlanu: new Date(ms(koniecDnia(dzienZakladu(teraz))) + 1).toISOString(), zHuba: o.dni > 30 };
  }

  // ------------------------------------------------------------ przeglądy

  /* Statusy pochodne (specyfikacja: Zaplanowany, W trakcie, Zrealizowany w terminie,
     Opóźniony / Przeterminowany). Liczone w aplikacji, nie w kontrakcie. */
  function statusPrzegladu(p, teraz) {
    const d = (p && p.dane) || {};
    const termin = d.termin ? ms(d.termin) : NaN;
    if (p.status === 'anulowany') return { kod: 'anulowany', nazwa: 'Anulowany', klasa: 'neutral' };
    if (p.status === 'zrealizowany') {
      const wTerminie = !isNaN(termin) && d.czas_zakonczenia && ms(d.czas_zakonczenia) <= termin;
      return wTerminie ? { kod: 'w_terminie', nazwa: 'Zrealizowany w terminie', klasa: 'ok' }
                       : { kod: 'po_terminie', nazwa: 'Zrealizowany po terminie', klasa: 'uwaga' };
    }
    if (!isNaN(termin) && termin < teraz) return { kod: 'opozniony', nazwa: 'Opóźniony', klasa: 'alarm' };
    if (p.status === 'w_trakcie') return { kod: 'w_trakcie', nazwa: 'W trakcie', klasa: 'info' };
    return { kod: 'zaplanowany', nazwa: 'Zaplanowany', klasa: 'neutral' };
  }

  const kartaDla = (slowniki, kod) => (((slowniki || {}).karty_przegladow || {})[kod]) || null;

  /* Karty pasujące do maszyny: wprost po kodzie albo po typie maszyny. */
  function kartyDlaMaszyny(slowniki, maszyna) {
    const typ = (((slowniki || {}).maszyny || {})[maszyna] || {}).typ;
    return Object.entries((slowniki || {}).karty_przegladow || {})
      .filter(([, k]) => k && ((k.maszyny || []).includes(maszyna) || (typ && k.typ_maszyny === typ)))
      .map(([kod, k]) => Object.assign({ kod }, k))
      .sort((a, b) => String(a.nazwa).localeCompare(String(b.nazwa), 'pl'));
  }

  /* D5 (właściciel 2026-11-17): lista Przeglądów mówi, co jest pilne. Termin przeglądu to koniec dnia (bez godziny), więc „po terminie”
     liczymy w pełnych dniach zakładu: 0 = termin był wczoraj albo dziś już minął (przegląd opóźniony), N = od N dni. Etykieta
     na karcie listy: „Po terminie: 3 dni” (czerwona), „Na dziś” (zamiast siedmiu identycznych „Zaplanowany”), inaczej status jak dotąd. */
  function dniPoTerminie(p, teraz) {
    if (statusPrzegladu(p, teraz).kod !== 'opozniony') return 0;
    const d = (p.dane || {}).termin;
    if (!d) return 0;
    const a = Date.parse(dzienZakladu(d) + 'T00:00:00Z'), b = Date.parse(dzienZakladu(teraz) + 'T00:00:00Z');
    return Math.max(1, Math.round((b - a) / 86400000));
  }
  const odmianaDni = n => (n === 1 ? 'dzień' : 'dni');
  function etykietaListy(p, teraz) {
    const s = statusPrzegladu(p, teraz);
    if (s.kod === 'opozniony') { const n = dniPoTerminie(p, teraz); return `Po terminie: ${n} ${odmianaDni(n)}`; }
    if (s.kod === 'zaplanowany' && (p.dane || {}).termin && dzienZakladu(p.dane.termin) === dzienZakladu(teraz)) return 'Na dziś';
    return s.nazwa;
  }

  function wierszPrzegladu(p, { slowniki, pracownicy, teraz, ja }) {
    const d = p.dane || {};
    const karta = kartaDla(slowniki, d.karta);
    const post = postepPrzegladu(p, karta);
    return {
      id: p.id, numer: numer(p), status: p.status, stan: statusPrzegladu(p, teraz),
      maszyna: d.maszyna, maszynaNazwa: nazwaMaszynyKarty(slowniki, d.maszyna), liniaNazwa: nazwaLinii(slowniki, p.linia || d.linia),
      karta: d.karta, kartaNazwa: nazwaKarty(slowniki, d.karta), termin: d.termin || null, dzien: d.termin ? dzienZakladu(d.termin) : null,
      mechanik: d.mechanik || null, mechanikNazwa: nazwaPracownika(pracownicy, d.mechanik || d.wykonawca),
      moj: !!ja && (d.mechanik === ja || d.wykonawca === ja), postep: post, oczekuje: !!p._oczekuje,
      dniPoTerminie: dniPoTerminie(p, teraz), etykieta: etykietaListy(p, teraz),
    };
  }

  /* Zakładka „Przeglądy”: opóźnione (na górze, świecą), w trakcie, dziś, najbliższy tydzień, później,
     zrealizowane ostatnio. W grupach po terminie; moje przed cudzymi. */
  function listaPrzegladow({ przeglady, slowniki, pracownicy, teraz, ja, filtr }) {
    const dzis = dzienZakladu(teraz), zaTydzien = dodajDni(dzis, 7), tydzienTemu = teraz - 7 * 86400000;
    const g = { opoznione: [], wTrakcie: [], dzis: [], tydzien: [], pozniej: [], zrobione: [] };
    for (const p of przeglady || []) {
      const w = wierszPrzegladu(p, { slowniki, pracownicy, teraz, ja });
      if (filtr === 'moje' && !w.moj) continue;
      if (p.status === 'anulowany') continue;
      if (p.status === 'zrealizowany') { if (ms(p.zmieniono) >= tydzienTemu) g.zrobione.push(w); continue; }
      if (w.stan.kod === 'opozniony') g.opoznione.push(w);
      else if (p.status === 'w_trakcie') g.wTrakcie.push(w);
      else if (w.dzien === dzis) g.dzis.push(w);
      else if (w.dzien && w.dzien <= zaTydzien) g.tydzien.push(w);
      else g.pozniej.push(w);
    }
    const wgTerminu = (a, b) => (Number(b.moj) - Number(a.moj)) || String(a.termin).localeCompare(String(b.termin)) || String(a.maszyna).localeCompare(String(b.maszyna));
    for (const k of ['wTrakcie', 'dzis', 'tydzien', 'pozniej']) g[k].sort(wgTerminu);
    // Opóźnione: najpierw najdłużej spóźnione (pilność), dopiero potem moje i alfabet.
    g.opoznione.sort((a, b) => String(a.termin).localeCompare(String(b.termin)) || (Number(b.moj) - Number(a.moj)) || String(a.maszyna).localeCompare(String(b.maszyna)));
    g.zrobione.sort((a, b) => String(b.termin).localeCompare(String(a.termin)));
    return g;
  }

  /* Czytelność 2 (właściciel 2026-12-09, pkt 6): „Najbliższy tydzień” to przy codziennym obchodzie 4 maszyn ~28 jednakowych kart
     z „termin 10.12” w każdej. Teraz sekcja jest zwinięta i podzielona na dni („Czw 10.12 · 4”), a w dniu ten sam rodzaj przeglądu
     (ta sama karta) to jedna pozycja „Codzienny obchód UR · 4 maszyny” rozwijana do listy maszyn. Grupujemy tylko tydzień: tam
     nic się nie wykonuje z listy (karta przeglądu otwiera się dotknięciem maszyny — jak dotąd), a „Dziś” zostaje kartą na maszynę,
     żeby do „Skanuj maszynę i zacznij” nie dochodził dodatkowy krok. */
  const SKROTY_DNI = ['Ndz', 'Pon', 'Wt', 'Śr', 'Czw', 'Pt', 'Sob'];
  const DNI_PELNE = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
  const dzienTygodnia = dzien => new Date(Date.parse(String(dzien) + 'T12:00:00Z')).getUTCDay();
  /* 'RRRR-MM-DD' → „Czw 10.12” (dzień zakładu, bez strefy telefonu). */
  function naglowekDnia(dzien) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dzien || ''));
    return m ? `${SKROTY_DNI[dzienTygodnia(dzien)]} ${m[3]}.${m[2]}` : '—';
  }
  const nazwaDniaTygodnia = dzien => (/^\d{4}-\d{2}-\d{2}$/.test(String(dzien || '')) ? DNI_PELNE[dzienTygodnia(dzien)] : '');

  /* Wiersze sekcji „Najbliższy tydzień” (już posortowane jak w listaPrzegladow: moje przed cudzymi, potem termin i maszyna) →
     dni po kolei, w dniu grupy wg karty przeglądu (grupa z moim przeglądem wyżej, dalej po nazwie; maszyny w grupie jak na liście).
     { dzien, naglowek: 'Czw 10.12', nazwaDnia: 'czwartek', ile, grupy: [{ karta, kartaNazwa, ile, moje, wiersze }] } */
  function dniTygodniaPrzegladow(wiersze) {
    const dni = new Map();
    for (const w of wiersze || []) {
      const dzien = w.dzien || '';
      if (!dni.has(dzien)) dni.set(dzien, { dzien, naglowek: naglowekDnia(dzien), nazwaDnia: nazwaDniaTygodnia(dzien), ile: 0, grupy: [], _wg: new Map() });
      const d = dni.get(dzien);
      d.ile++;
      const kodKarty = w.karta || '';
      if (!d._wg.has(kodKarty)) { const g = { karta: kodKarty, kartaNazwa: w.kartaNazwa, ile: 0, moje: 0, wiersze: [] }; d._wg.set(kodKarty, g); d.grupy.push(g); }
      const g = d._wg.get(kodKarty);
      g.ile++; g.wiersze.push(w); if (w.moj) g.moje++;
    }
    // Grupy w dniu: z moim przeglądem najpierw, potem po nazwie przeglądu (kolejność maszyn rozrzucała je między pojedyncze karty).
    const wgGrup = (a, b) => (Number(b.moje > 0) - Number(a.moje > 0)) || String(a.kartaNazwa).localeCompare(String(b.kartaNazwa), 'pl');
    return Array.from(dni.values()).sort((a, b) => String(a.dzien).localeCompare(String(b.dzien)))
      .map(d => { delete d._wg; d.grupy.sort(wgGrup); return d; });
  }

  /* K-H4 (2026-12-07): liczba na filtrze = karty widoczne od razu. Od czytelności 2 „Najbliższy tydzień” jest zwinięty jak
     „Później” (liczba w nagłówku), więc na filtrze liczą się Po terminie, W trakcie i Dziś. */
  const widocznePrzeglady = g => g.opoznione.length + g.wTrakcie.length + g.dzis.length;

  /* D5: pulpit startowy UR — kafelki liczb jak w Panelu Zarządczym GK (tylko niezerowe; same zera → „Wszystko w porządku”). Klik w kafelek
     prowadzi do listy (adres z #). przeglady — obiekty „przeglad”, awarie — obiekty „awaria”, zlecenia — liczba zleceń działu UR do
     zrobienia (HalaZlecenia.doZrobienia, liczy to samo co plakietka). Awarie liczymy jak plakietki (aktywna; „zgłoszona” = czeka na przyjęcie). */
  /* Słownik kolorów GK (właściciel 2026-12-07): czerwona liczba (pilne) = trzeba działać teraz / stoi / po terminie, bursztyn (uwaga) = robota
     w toku albo termin dziś, zwykła ('') = ile czegoś jest. „Awarie otwarte” czerwone, gdy któraś zatrzymuje linię albo maszynę (stale —
     priorytety z kontraktu; bez stale — bursztyn), „Zlecenia do wykonania” zwykła liczba. info = klucz definicji „i” (wspolne/klient/miary.js). */
  function pulpit({ przeglady, awarie, zlecenia, slowniki, pracownicy, stale, teraz, ja }) {
    const g = listaPrzegladow({ przeglady, slowniki, pracownicy, teraz, ja, filtr: 'wszystkie' });
    const aktywne = (awarie || []).filter(a => a && a.aktywny);
    const nowe = aktywne.filter(a => a.status === 'zgloszona').length;
    const stoi = aktywne.some(a => zatrzymuje(a, stale));
    const kafelki = [
      { kod: 'awarie-nowe', etykieta: 'Awarie do przyjęcia', liczba: nowe, klasa: 'pilne', adres: '#awarie', info: 'ur_awarie_nowe' },
      { kod: 'awarie', etykieta: 'Awarie otwarte', liczba: aktywne.length, klasa: stoi ? 'pilne' : 'uwaga', adres: '#awarie', info: 'ur_awarie' },
      { kod: 'po-terminie', etykieta: 'Przeglądy po terminie', liczba: g.opoznione.length, klasa: 'pilne', adres: '#przeglady', info: 'ur_przeglady_po_terminie' },
      { kod: 'dzis', etykieta: 'Przeglądy na dziś', liczba: g.dzis.length + g.wTrakcie.length, klasa: 'uwaga', adres: '#przeglady', info: 'ur_przeglady_dzis' },
      { kod: 'zlecenia', etykieta: 'Zadania do wykonania', liczba: Number(zlecenia) || 0, klasa: '', adres: '#zlecenia', info: 'zlecenia_do_wykonania' },
    ].filter(k => k.liczba > 0);
    return { kafelki, spokoj: !kafelki.length };
  }

  /* K-H15 (wybór właściciela 2026-12-07): lista „Czeka na Ciebie” pod kafelkami Pulpitu — to, co czeka na ZALOGOWANĄ osobę, z danych, które
     aplikacja już ma w telefonie (bez nowych zapytań): moje awarie w toku (przyjęte przeze mnie; czekająca na potwierdzenie lidera nie
     czeka już na mnie), przeglądy po terminie / w trakcie / na dziś — moje albo bez przypisanej osoby, i zlecenia do zrobienia (wiersze
     HalaZlecenia z flagą doZrobienia — te same, które liczy kafelek). Najwyżej CZEKA_MAKS wierszy jednego rodzaju, reszta jako „jeszcze N”
     z linkiem do listy. Czysta funkcja: { wiersze, ile, pilne, reszta }. */
  // Jak znaczniki na liście awarii (awarie.js KLASA_STATUSU) i w Panelu GK: „Pracownik UR w drodze” = w toku (niebieski), nie żółty (regres 17.12).
  const KLASA_AWARII_CZEKA = { przyjeta: 'info', w_trakcie: 'info', wstrzymana: 'neutral' };
  const CZEKA_MAKS = 4;
  const bezKreski = n => (n && n !== '—' ? n : '');      // zapis jeszcze bez numeru z serwera — bez „—” w opisie
  function czekaNaCiebie({ przeglady, awarie, zlecenia, slowniki, pracownicy, stale, teraz, ja }) {
    const a = listaAwarii({ awarie, slowniki, pracownicy, stale, teraz, ja, filtr: 'moje' }).filter(w => KLASA_AWARII_CZEKA[w.status]).map(w => ({
      rodzaj: 'awaria', id: w.id, tytul: w.maszynaNazwa, znacznik: w.etykieta + (w.powodWstrzymania ? ': ' + w.powodWstrzymania : ''), klasa: KLASA_AWARII_CZEKA[w.status],
      opis: [bezKreski(w.numer), w.stoi ? w.stoiNapis : w.priorytetNazwa].filter(Boolean).join(' · '), adres: '#awaria/' + encodeURIComponent(w.id), pilne: !!w.stoi }));
    const g = listaPrzegladow({ przeglady, slowniki, pracownicy, teraz, ja, filtr: 'wszystkie' });
    const moj = w => w.moj || (!w.mechanik && w.status !== 'w_trakcie');       // przegląd zaczęty przez kogoś innego nie czeka na mnie
    const p = [[g.opoznione, 'alarm'], [g.wTrakcie, 'info'], [g.dzis, 'uwaga']].flatMap(([lista, klasa]) => lista.filter(moj).map(w => ({
      rodzaj: 'przeglad', id: w.id, tytul: w.maszynaNazwa, znacznik: w.etykieta, klasa, opis: [w.kartaNazwa, bezKreski(w.numer)].filter(Boolean).join(' · '),
      adres: '#przeglad/' + encodeURIComponent(w.id), pilne: klasa === 'alarm' })));
    const z = (zlecenia || []).map(w => ({ rodzaj: 'zlecenie', id: w.id, tytul: w.tytul || 'Zadanie', znacznik: w.pilne ? 'Pilne' : w.zalegle ? 'Po terminie' : '',
      klasa: 'alarm', opis: w.terminOpis || '', adres: '#zlecenia', pilne: !!(w.pilne || w.zalegle) }));
    z.sort((x, y) => Number(y.pilne) - Number(x.pilne));       // sortowanie stabilne: w grupie zostaje kolejność ekranu Zleceń
    const wiersze = [], reszta = [];
    for (const [lista, nazwa, adres] of [[a, 'awarie', '#awarie'], [p, 'przeglądy', '#przeglady'], [z, 'zadania', '#zlecenia']]) {
      wiersze.push(...lista.slice(0, CZEKA_MAKS));
      if (lista.length > CZEKA_MAKS) reszta.push({ nazwa, ile: lista.length - CZEKA_MAKS, adres });
    }
    const wszystkie = a.concat(p, z);
    return { wiersze, ile: wszystkie.length, pilne: wszystkie.some(w => w.pilne), reszta };
  }

  /* Punkt pomiarowy: poza [min, max] → niezgodne (i świeci). Bez granic — zgodne. */
  function wynikPomiaru(punkt, wartosc) {
    const v = liczba(wartosc);
    if (isNaN(v)) return null;
    const min = punkt && typeof punkt.min === 'number' ? punkt.min : null;
    const max = punkt && typeof punkt.max === 'number' ? punkt.max : null;
    return (min !== null && v < min) || (max !== null && v > max) ? 'niezgodne' : 'zgodne';
  }

  function zakres(punkt) {
    const j = punkt.jednostka ? ` ${punkt.jednostka}` : '';
    const min = typeof punkt.min === 'number', max = typeof punkt.max === 'number';
    if (min && max) return `${punkt.min}–${punkt.max}${j}`;
    if (min) return `min. ${punkt.min}${j}`;
    if (max) return `maks. ${punkt.max}${j}`;
    return punkt.jednostka || '';
  }

  /* Punkt karty → dane zdarzenia przeglad.punkt albo lista błędów. f: {wynik?, wartosc?, uwagi?, zdjecia?} */
  function danePunktu(punkt, f) {
    const bledy = [];
    const d = { punkt: punkt.id };
    if (punkt.rodzaj === 'pomiar') {
      const v = liczba(f.wartosc);
      if (f.wartosc === '' || f.wartosc === null || f.wartosc === undefined || isNaN(v)) bledy.push(`${punkt.nazwa}: wpisz wartość${punkt.jednostka ? ' w ' + punkt.jednostka : ''}.`);
      else { d.wartosc = v; d.wynik = wynikPomiaru(punkt, v); }
    } else {
      if (f.wynik !== 'zgodne' && f.wynik !== 'niezgodne') bledy.push(`${punkt.nazwa}: wybierz Zgodne albo Niezgodne.`);
      else d.wynik = f.wynik;
    }
    const uwagi = String(f.uwagi || '').trim();
    if (uwagi.length > 1000) bledy.push(`${punkt.nazwa}: uwagi są za długie (najwyżej 1000 znaków).`);
    if (uwagi) d.uwagi = uwagi;
    if ((f.zdjecia || []).length > MAKS_ZDJEC) bledy.push(`Najwyżej ${MAKS_ZDJEC} zdjęć przy punkcie.`);
    if ((f.zdjecia || []).length) d.zdjecia = f.zdjecia.slice();
    return { bledy, dane: d };
  }

  /* Ile punktów karty ma wynik, które niezgodne, których brakuje. */
  function postepPrzegladu(p, karta) {
    const punkty = (karta && karta.punkty) || [];
    const wyniki = ((p && p.dane) || {}).punkty || {};
    const wynik = { wszystkie: punkty.length, zrobione: 0, niezgodne: [], brakujace: [] };
    for (const pk of punkty) {
      const w = wyniki[pk.id];
      if (w && (w.wynik || typeof w.wartosc === 'number')) {
        wynik.zrobione++;
        if (w.wynik === 'niezgodne') wynik.niezgodne.push(pk);
      } else wynik.brakujace.push(pk);
    }
    return wynik;
  }

  /* Wykonanie planu w okresie (terminy w [od, do)): ile w terminie, po terminie, opóźnionych.
     Etap 3: przegląd usunięty z planu PO terminie (np. „W trakcie”, którego nikt nie skończył) to przegląd
     niewykonany — liczy się do % jak opóźniony (usuniete_po_terminie). Usunięty przed terminem (maszyna w remoncie,
     zmiana harmonogramu) z planu po prostu znika. Czas usunięcia: czas_anulowania (ur.json 0.4.0), a w starszych
     zapisach — chwila ostatniej zmiany obiektu. */
  function wykonaniePlanu({ przeglady, od, do: do_, teraz }) {
    const odMs = ms(od), doMs = ms(do_);
    const w = { wszystkie: 0, wTerminie: 0, poTerminie: 0, opoznione: 0, usunietePoTerminie: 0, otwarte: 0, proc: null };
    for (const p of przeglady || []) {
      const t = p.dane && p.dane.termin ? ms(p.dane.termin) : NaN;
      if (isNaN(t) || t < odMs || t >= doMs) continue;
      if (p.status === 'anulowany') {
        const kiedy = ms((p.dane && p.dane.czas_anulowania) || p.zmieniono);
        if (!isNaN(kiedy) && kiedy > t) { w.wszystkie++; w.usunietePoTerminie++; }
        continue;
      }
      w.wszystkie++;
      const s = statusPrzegladu(p, teraz).kod;
      if (s === 'w_terminie') w.wTerminie++;
      else if (s === 'po_terminie') w.poTerminie++;
      else if (s === 'opozniony') w.opoznione++;
      else w.otwarte++;
    }
    // % liczymy z przeglądów, których termin już minął — przyszłe nie psują wyniku.
    const rozliczone = w.wTerminie + w.poTerminie + w.opoznione + w.usunietePoTerminie;
    w.proc = rozliczone ? Math.round(w.wTerminie * 100 / rozliczone) : null;
    return w;
  }

  /* Ręczne zaplanowanie przeglądu: {maszyna, karta, dzien 'RRRR-MM-DD', mechanik?} */
  function bledyPlanowania(f, slowniki, dzis) {
    const b = [];
    if (!f.maszyna || !(((slowniki || {}).maszyny || {})[f.maszyna])) b.push('Wybierz maszynę.');
    if (!f.karta || !kartaDla(slowniki, f.karta)) b.push('Wybierz kartę przeglądu.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.dzien || '')) b.push('Wybierz dzień przeglądu.');
    else if (dzis && f.dzien < dzis) b.push('Dzień przeglądu nie może być w przeszłości.');
    return b;
  }
  const kluczPrzegladu = (maszyna, karta, dzien) => `${maszyna}/${karta}/${dzien}`;

  // ------------------------------------------------------------ plan (lider UR): karty i harmonogram

  const INTERWALY = [
    { kod: 'dzien', nazwa: 'Dni', jedn: ['dzień', 'dni', 'dni'] }, { kod: 'tydzien', nazwa: 'Tygodnie', jedn: ['tydzień', 'tygodnie', 'tygodni'] },
    { kod: 'miesiac', nazwa: 'Miesiące', jedn: ['miesiąc', 'miesiące', 'miesięcy'] }, { kod: 'rok', nazwa: 'Lata', jedn: ['rok', 'lata', 'lat'] },
    { kod: 'motogodziny', nazwa: 'Motogodziny', jedn: ['mth', 'mth', 'mth'] }, { kod: 'cykle', nazwa: 'Cykle', jedn: ['cykl', 'cykle', 'cykli'] },
  ];
  function opisInterwalu(w) {
    const i = INTERWALY.find(x => x.kod === (w && w.interwal));
    if (!i) return '—';
    const n = Number(w.co) || 0;
    if (n === 1 && i.kod !== 'motogodziny' && i.kod !== 'cykle') return { dzien: 'Codziennie', tydzien: 'Co tydzień', miesiac: 'Co miesiąc', rok: 'Co roku' }[i.kod];
    return `Co ${n} ${odmiana(n, ...i.jedn)}`;
  }

  /* Formularz karty → {bledy, wartosc}. Punkty: [{id?, nazwa, rodzaj, jednostka, min, max}].
     Id punktu nadajemy raz, z nazwy, i nie zmieniamy (wyniki w przeglądach wiszą pod id). */
  function kartaZFormularza(f) {
    const b = [];
    const nazwa = String(f.nazwa || '').trim();
    if (!nazwa) b.push('Podaj nazwę karty.');
    const maszyny = [].concat(f.maszyny || []).filter(Boolean);
    const typ = String(f.typ_maszyny || '').trim();
    if (!maszyny.length && !typ) b.push('Wybierz maszyny albo typ maszyny, dla których jest karta.');
    const punkty = [];
    const zajete = (f.punkty || []).map(p => p.id).filter(Boolean);
    for (const p of f.punkty || []) {
      const n = String(p.nazwa || '').trim();
      if (!n) continue;
      const pk = { id: p.id || kodZNazwy(n, zajete.concat(punkty.map(x => x.id))), nazwa: n, rodzaj: p.rodzaj === 'pomiar' ? 'pomiar' : 'ok_nok' };
      if (pk.rodzaj === 'pomiar') {
        if (String(p.jednostka || '').trim()) pk.jednostka = String(p.jednostka).trim();
        for (const g of ['min', 'max']) {
          if (p[g] === '' || p[g] === null || p[g] === undefined) continue;
          const v = liczba(p[g]);
          if (isNaN(v)) b.push(`${n}: ${g} musi być liczbą.`); else pk[g] = v;
        }
        if (typeof pk.min === 'number' && typeof pk.max === 'number' && pk.min > pk.max) b.push(`${n}: min jest większe od max.`);
      }
      punkty.push(pk);
    }
    if (!punkty.length) b.push('Dodaj co najmniej jeden punkt kontrolny.');
    const wartosc = { nazwa, punkty };
    if (maszyny.length) wartosc.maszyny = maszyny;
    if (typ) wartosc.typ_maszyny = typ;
    return { bledy: b, wartosc };
  }

  /* Formularz harmonogramu → {bledy, klucz, wartosc}. Klucz '<maszyna>/<karta>' — jedna reguła na parę. */
  function harmonogramZFormularza(f, slowniki) {
    const b = [];
    if (!f.maszyna || !(((slowniki || {}).maszyny || {})[f.maszyna])) b.push('Wybierz maszynę.');
    if (!f.karta || !kartaDla(slowniki, f.karta)) b.push('Wybierz kartę przeglądu.');
    if (!INTERWALY.some(i => i.kod === f.interwal)) b.push('Wybierz, co ile.');
    const co = liczba(f.co);
    if (isNaN(co) || co <= 0 || (!['motogodziny', 'cykle'].includes(f.interwal) && !Number.isInteger(co))) b.push('„Co ile” to liczba większa od zera (dla dni, tygodni, miesięcy i lat — całkowita).');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.od || '')) b.push('Podaj datę pierwszego przeglądu.');
    const wartosc = { maszyna: f.maszyna, karta: f.karta, interwal: f.interwal, co, od: f.od };
    if (f.mechanik) wartosc.mechanik = f.mechanik;
    // Odczyt na start jest obowiązkowy przy motogodzinach i cyklach: bez niego generator liczył od zera i maszyna
    // z licznikiem 12 000 mth dostawała przegląd od razu po zapisaniu harmonogramu (audyt 2026-10-12).
    if (['motogodziny', 'cykle'].includes(f.interwal)) {
      const s = liczba(f.start);
      if (isNaN(s)) b.push('Podaj odczyt licznika w dniu startu (z licznika na maszynie).');
      else if (s < 0) b.push('Odczyt licznika na start to liczba ≥ 0.');
      else wartosc.start = s;
    }
    return { bledy: b, klucz: `${f.maszyna}/${f.karta}`, wartosc };
  }

  function listaHarmonogramu(slowniki, pracownicy) {
    return Object.entries((slowniki || {}).harmonogram_przegladow || {})
      .map(([klucz, w]) => Object.assign({ klucz }, w, {
        maszynaNazwa: nazwaMaszyny(slowniki, w.maszyna), kartaNazwa: nazwaKarty(slowniki, w.karta), co_ile: opisInterwalu(w),
        mechanikNazwa: nazwaPracownika(pracownicy, w.mechanik), zepsuty: !kartaDla(slowniki, w.karta) || !(((slowniki || {}).maszyny || {})[w.maszyna]) }))
      .sort((a, b) => a.maszyna.localeCompare(b.maszyna, 'pl') || String(a.kartaNazwa).localeCompare(String(b.kartaNazwa), 'pl'));
  }

  /* Przykładowe karty: wzór dla typów maszyn zakładu (pilarka, wiertarka, CNC, okleiniarka — D51) i danych testowych,
     karta „<Typ> — przegląd miesięczny” dla każdego innego typu i ogólna karta dla maszyn bez typu.
     Lider Utrzymania Ruchu wstawia je jednym dotknięciem i poprawia pod swoje maszyny. */
  const OK = (nazwa) => ({ nazwa, rodzaj: 'ok_nok' });
  const POMIAR = (nazwa, jednostka, min, max) => Object.assign({ nazwa, rodzaj: 'pomiar', jednostka }, min !== null ? { min } : {}, max !== null ? { max } : {});
  const WZORY_KART = {
    // Zakład GK (stolarka, D51): przed tymi wzorami 10 maszyn trafiało do jednej karty „Przegląd ogólny” (audyt 2026-10-12).
    pilarka: ['Pilarka — przegląd tygodniowy', [OK('Piła — zęby, pęknięcia, bicie'), OK('Osłona piły i klin rozszczepiający'),
      OK('Paski napędowe — naciąg i stan'), OK('Prowadnice i stół — luzy, czystość'), OK('Smarowanie prowadnic'),
      POMIAR('Czas hamowania piły', 's', null, 10), OK('Odciąg wiórów — drożność, szczelność'), OK('Test wyłącznika awaryjnego')]],
    wiertarka: ['Wiertarka — przegląd miesięczny', [OK('Wrzeciona — luzy i hałas'), OK('Uchwyty i stan wierteł'), OK('Docisk pneumatyczny'),
      POMIAR('Ciśnienie powietrza', 'bar', 6, 8), OK('Smarowanie prowadnic'), OK('Odciąg wiórów — drożność'), OK('Test wyłącznika awaryjnego')]],
    cnc: ['CNC — przegląd miesięczny', [OK('Smarowanie prowadnic i śrub kulowych'), OK('Wrzeciono — hałas, temperatura'),
      OK('Oprawki i stożki narzędzi — czystość'), OK('Pompa próżni i uszczelki stołu'), POMIAR('Ciśnienie powietrza', 'bar', 6, 8),
      OK('Odciąg wiórów — drożność'), OK('Osłony i kurtyny bezpieczeństwa'), OK('Test wyłącznika awaryjnego')]],
    okleiniarka: ['Okleiniarka — przegląd tygodniowy', [OK('Zbiornik kleju — czystość'), POMIAR('Temperatura kleju', '°C', 180, 210),
      OK('Rolki dociskowe'), OK('Noże frezów i cykliny'), OK('Taśma podająca — naciąg'), OK('Odciąg wiórów — drożność'),
      OK('Test wyłącznika awaryjnego')]],
    wtryskarka: ['Wtryskarka — przegląd miesięczny', [OK('Poziom oleju hydraulicznego'), POMIAR('Temperatura oleju', '°C', 30, 55),
      OK('Stan filtrów oleju'), OK('Smarowanie kolumn i zamka'), POMIAR('Ciśnienie układu', 'bar', 120, 160), OK('Test wyłączników awaryjnych'), OK('Osłony i drzwi bezpieczeństwa')]],
    robot: ['Robot — przegląd miesięczny', [OK('Przewody i złącza chwytaka'), POMIAR('Ciśnienie powietrza', 'bar', 5.5, 7), OK('Smarowanie przekładni'), OK('Test wyłącznika awaryjnego'), OK('Wygrodzenie i kurtyny')]],
    prasa: ['Prasa — przegląd tygodniowy', [OK('Poziom oleju'), POMIAR('Ciśnienie robocze', 'bar', 150, 200), OK('Wycieki'), OK('Test oburęcznego sterowania'), OK('Test wyłączników awaryjnych')]],
    zgrzewarka: ['Zgrzewarka — przegląd miesięczny', [OK('Sonotroda — stan powierzchni'), OK('Chłodzenie'), POMIAR('Ciśnienie docisku', 'bar', 3, 6), OK('Test wyłącznika awaryjnego')]],
    tester: ['Tester — przegląd tygodniowy', [OK('Szczelność przyłączy'), POMIAR('Ciśnienie próby', 'bar', 1.8, 2.2), OK('Kalibracja wzorcem'), OK('Test wyłącznika awaryjnego')]],
    etykieciarka: ['Etykieciarka — przegląd tygodniowy', [OK('Czyszczenie głowicy'), OK('Naciąg taśmy'), OK('Czujnik etykiet'), OK('Test wyłącznika awaryjnego')]],
    owijarka: ['Owijarka — przegląd miesięczny', [OK('Naciąg pasów'), OK('Smarowanie łożysk stołu'), OK('Hamulec folii'), OK('Test wyłącznika awaryjnego'), OK('Wygrodzenie')]],
  };
  const PUNKTY_OGOLNE = [OK('Stan ogólny i czystość'), OK('Wycieki'), OK('Test wyłącznika awaryjnego'), OK('Osłony')];

  /* n-ty dzień roboczy (pn–pt; hala nie pracuje w weekend — P11) licząc od `dzien` 'RRRR-MM-DD': 0 = ten dzień albo
     najbliższy poniedziałek. */
  function dzienRoboczy(dzien, n) {
    let d = dzien, zostalo = n;
    for (;;) {
      const [r, m, dd] = d.split('-').map(Number);
      const tydz = new Date(Date.UTC(r, m - 1, dd)).getUTCDay();
      if (tydz !== 0 && tydz !== 6) { if (!zostalo) return d; zostalo--; }
      d = dodajDni(d, 1);
    }
  }

  function przykladowyPlan(slowniki, dzis) {
    const karty = {}, harmonogram = {};
    const zajete = Object.keys((slowniki || {}).karty_przegladow || {});
    const kartaTypu = {};
    let ogolna = null, i = 0;
    for (const m of maszyny(slowniki)) {
      const kod = m.kod, typ = String(m.typ || '').trim();
      let kodKarty;
      if (typ && WZORY_KART[typ]) {
        kodKarty = typ;
        if (!karty[kodKarty] && !zajete.includes(kodKarty)) {
          const [nazwa, punkty] = WZORY_KART[typ];
          karty[kodKarty] = kartaZFormularza({ nazwa, typ_maszyny: typ, punkty }).wartosc;
        }
      } else if (typ) {
        // Typ bez wzoru: karta PO TYPIE (nie lista maszyn) — maszyna tego typu dodana później w Panelu od razu ją ma.
        if (!kartaTypu[typ]) {
          const nazwa = `${typ.charAt(0).toUpperCase()}${typ.slice(1)} — przegląd miesięczny`;
          kartaTypu[typ] = kodZNazwy(typ, zajete.concat(Object.keys(karty)));
          karty[kartaTypu[typ]] = kartaZFormularza({ nazwa, typ_maszyny: typ, punkty: PUNKTY_OGOLNE }).wartosc;
        }
        kodKarty = kartaTypu[typ];
      } else {
        if (!ogolna) {
          ogolna = kodZNazwy('Przegląd ogólny', zajete.concat(Object.keys(karty)));
          karty[ogolna] = kartaZFormularza({ nazwa: 'Przegląd ogólny', maszyny: [kod], punkty: PUNKTY_OGOLNE }).wartosc;
          karty[ogolna].maszyny = [];     // maszyny dopisujemy niżej, każdą raz
        }
        kodKarty = ogolna;
        karty[ogolna].maszyny.push(kod);
      }
      const tygodniowa = /tygodniowy/.test(((WZORY_KART[typ] || [])[0]) || '');
      // Rozłożone na kolejne dni robocze: wszystkie „od dziś” dawały 10 przeglądów jednego dnia (i co miesiąc znowu
      // tego samego), a niezrobione od razu psuły % planu (audyt 2026-10-12).
      const od = dzienRoboczy(dzis, i++ % (tygodniowa ? 5 : 20));
      harmonogram[`${kod}/${kodKarty}`] = { maszyna: kod, karta: kodKarty, interwal: tygodniowa ? 'tydzien' : 'miesiac', co: 1, od };
    }
    return { karty, harmonogram };
  }

  /* Maszyny bez żadnej pozycji harmonogramu — przeglądów nie dostaną nigdy (karta po typie sama niczego nie planuje),
     a nigdzie tego nie było widać (audyt 2026-10-12). */
  function maszynyBezHarmonogramu(slowniki) {
    const w = new Set(Object.values((slowniki || {}).harmonogram_przegladow || {}).map(h => h && h.maszyna));
    return maszyny(slowniki).filter(m => !w.has(m.kod));
  }

  /* Karty do wyboru przy maszynie: najpierw jej (po kodzie albo typie), potem pozostałe z dopiskiem. Maszyna, której typ
     nie ma karty, dostawała w „Zaplanuj” pustą listę i nie dało się jej zaplanować (audyt 2026-10-12). */
  function opcjeKart(slowniki, maszyna) {
    const pasujace = new Set(kartyDlaMaszyny(slowniki, maszyna).map(k => k.kod));
    return Object.entries((slowniki || {}).karty_przegladow || {})
      .map(([kod, k]) => ({ kod, nazwa: (k && k.nazwa) || kod, pasuje: pasujace.has(kod) }))
      .sort((a, b) => (Number(b.pasuje) - Number(a.pasuje)) || String(a.nazwa).localeCompare(String(b.nazwa), 'pl'));
  }

  /* Ręczne planowanie trafiło na istniejący klucz (maszyna/karta/dzień). Usuniętego z planu nie da się założyć drugi
     raz (klucz naturalny) — „Taki przegląd już jest w planie” przy usuniętym było nieprawdą (audyt 2026-10-12). */
  function kolizjaPlanowania(istniejacy) {
    if (!istniejacy) return null;
    return istniejacy.status === 'anulowany'
      ? { tekst: 'Ten przegląd na ten dzień usunięto z planu — wybierz inny dzień.', otworz: false }
      : { tekst: 'Taki przegląd już jest w planie.', otworz: true };
  }

  // ------------------------------------------------------------ KPI: filtry, okno planu, błędy huba

  /* Filtr linii/maszyny z pamięci telefonu, sprawdzony ze słownikami. Linia albo maszyna, której już nie ma (D51:
     maszyny zdefiniowane od nowa, jedna linia), dawała zera, a lista pokazywała „Wszystkie” (audyt 2026-10-12).
     Przy jednej linii filtr linii nie istnieje. */
  function filtryKpi(u, slowniki) {
    const sl = slowniki || {};
    let linia = (u && u.linia) || '', maszyna = (u && u.maszyna) || '';
    if (linia && (!wieleLinii(sl) || !(sl.linie || {})[linia])) linia = '';
    const m = (sl.maszyny || {})[maszyna];
    if (maszyna && (!m || (linia && m.linia !== linia))) maszyna = '';
    return { linia, maszyna };
  }

  /* Okno kafla „Plan przeglądów”: telefon trzyma przeglądy z ~30 dni, więc dla okresów z huba liczymy ostatnie 30 dni
     okresu. Zakres w całości starszy — kafla nie ma (pokazywał „— (30 dni)”, 0/0 — audyt 2026-10-12). */
  function oknoPlanuKpi(okres, teraz) {
    if (!okres.zHuba) return { od: okres.od, do: okres.doPlanu, tylko30: false };
    const od30 = okresKpi('30', teraz).od;
    if (ms(okres.doPlanu) <= ms(od30)) return null;
    return { od: od30, do: okres.doPlanu, tylko30: true };
  }

  /* Błąd zapytania do trasy UR (KPI, „Zaplanuj teraz”) — bez słów z logowania („Sprawdź identyfikator i PIN”) i bez
     podwójnego „spróbuj” (audyt 2026-10-12). */
  function bladZapytania(e) {
    if (!e || e instanceof TypeError || !e.kod) return 'Brak połączenia z serwerem.';
    if (e.kod === 403) return 'To konto nie ma do tego dostępu.';
    return e.message || `Błąd serwera (${e.kod}).`;
  }

  /* „2 czekają na wysłanie” — z odmianą (było „2 czeka”). */
  const czekaNaWyslanie = n => `${n} ${odmiana(n, 'czeka', 'czekają', 'czeka')} na wysłanie`;

  // ------------------------------------------------------------ liczniki maszyn

  function listaLicznikow({ slowniki, liczniki, teraz }) {
    const wg = {};
    for (const l of liczniki || []) wg[l.id] = l;
    return maszyny(slowniki).map(m => {
      const d = (wg[m.kod] && wg[m.kod].dane) || {};
      return { kod: m.kod, nazwa: m.nazwa, liniaNazwa: nazwaLinii(slowniki, m.linia),
               motogodziny: typeof d.motogodziny === 'number' ? d.motogodziny : null,
               cykle: typeof d.cykle === 'number' ? d.cykle : null,
               kiedy: d.czas_odczytu ? kiedy(d.czas_odczytu, teraz) : null };
    });
  }

  /* Harmonogram, od którego zależy odczyt licznika przy zakończeniu (i dopisanie odczytu przy usunięciu).
     Etap 3: także przegląd ręczny albo kalendarzowy pary (maszyna + karta), dla której jest harmonogram „co N
     motogodzin/cykli” — jego zamknięcie bez odczytu blokowało generator na zawsze (baza = ostatni zamknięty
     Z ODCZYTEM, ur/serwer/rozszerzenie.py → potrzebny_licznikowy). */
  function harmonogramPrzegladu(slowniki, dane) {
    const h = ((slowniki || {}).harmonogram_przegladow) || {};
    const d = dane || {};
    const licznikowy = w => !!w && (w.interwal === 'motogodziny' || w.interwal === 'cykle');
    const wlasny = d.harmonogram ? h[d.harmonogram] || null : null;
    if (licznikowy(wlasny)) return wlasny;
    const pary = Object.keys(h).sort().map(k => h[k]).find(w => w && w.maszyna === d.maszyna && w.karta === d.karta && licznikowy(w));
    return pary || wlasny;
  }

  /* Zakończenie przeglądu „co N motogodzin/cykli” wymaga odczytu TEGO licznika — od niego generator liczy
     następny termin (bez niego przegląd zakładał się codziennie; błąd z przeglądu kodu). */
  function bladOdczytuPrzegladu(harmonogram, f) {
    const pole = harmonogram && (harmonogram.interwal === 'motogodziny' || harmonogram.interwal === 'cykle') ? harmonogram.interwal : null;
    if (!pole) return null;
    const v = f[pole];
    return v === '' || v === null || v === undefined || isNaN(liczba(v))
      ? `Ten przegląd jest liczony z ${pole === 'cykle' ? 'cykli' : 'motogodzin'} — wpisz odczyt: ${pole === 'cykle' ? 'Cykle' : 'Motogodziny'}.` : null;
  }

  /* Odczyt licznika po polsku (test UR 20.12 w nocy): „1250,5 mth”, nie „1250.5 mth” — mechanik wpisuje przecinek (liczba() go przyjmuje),
     a lista liczników, podpowiedź w polu i ostrzeżenie „mniejsze niż ostatni odczyt” pokazywały kropkę. Bez grupowania tysięcy (jak w polu). */
  const liczbaPL = v => (typeof v === 'number' && isFinite(v) ? String(v).replace('.', ',') : '');

  /* Plakietka nad listą awarii (test UR 20.12 w nocy): „Stoi: 6” liczyło awarie z zatrzymaniem, a dwie awarie tej samej maszyny to
     jedna stojąca maszyna — Zakład w tej samej chwili pisał „Stoi linii: 3 · maszyn: 4”. Teraz ten sam napis co Panel (P11, panel.js). */
  function napisStoiListy(wiersze, slowniki) {
    const stoja = (wiersze || []).filter(w => w.zatrzymuje);
    if (!stoja.length) return '';
    const maszyn = new Set(stoja.map(w => w.maszyna)).size, linii = new Set(stoja.map(w => w.linia)).size;
    return wieleLinii(slowniki) ? `Stoi linii: ${linii} · maszyn: ${maszyn}` : `Stoi maszyn: ${maszyn}`;
  }

  function bledyLicznika(f, poprzedni) {
    const b = [], d = {};
    for (const pole of ['motogodziny', 'cykle']) {
      if (f[pole] === undefined || f[pole] === null || !String(f[pole]).trim()) continue;
      const v = liczba(f[pole]);
      if (isNaN(v) || v < 0) { b.push(`${pole === 'cykle' ? 'Cykle' : 'Motogodziny'}: liczba ≥ 0.`); continue; }
      d[pole] = v;
    }
    if (!Object.keys(d).length && !b.length) b.push('Wpisz motogodziny albo cykle.');
    const ostrzezenia = [];
    for (const pole of Object.keys(d)) {
      const stary = poprzedni && typeof poprzedni[pole] === 'number' ? poprzedni[pole] : null;
      if (stary !== null && d[pole] < stary) ostrzezenia.push(`${pole === 'cykle' ? 'Cykle' : 'Motogodziny'} mniejsze niż ostatni odczyt (${liczbaPL(stary)}). Licznik wymieniony?`);
    }
    return { bledy: b, dane: d, ostrzezenia };
  }

  // ------------------------------------------------------------ Szukaj (decyzja właściciela 2026-12-20)

  /* Fraza w „Szukaj” to dokładnie kod maszyny z tego zakładu („PR-01”, „ pr-01”, skan „HALA:M:PR-01”)? → kod albo null.
     Ta sama zasada co przy wpisanym kodzie w skanerze (kodZeSkanu). */
  function kodMaszynyZFrazy(fraza, slowniki) {
    if (!String(fraza || '').trim() || !H()) return null;
    const m = /^HALA:M:(.+)$/.exec(kodZeSkanu(fraza, slowniki));
    return m && (((slowniki || {}).maszyny || {})[m[1]]) ? m[1] : null;
  }
  /* Pozycje „Szukaj” z awarii i przeglądów (wiersze wierszAwarii / wierszPrzegladu). Kod maszyny jest w polu szukaj — po kodzie
     z naklejki dało się dotąd znaleźć tylko zadania. Wynik prowadzi do KARTY (adres), nie do listy: jeden wynik = od razu karta. */
  function pozycjeSzukania(awarie, przeglady) {
    return [
      ...(awarie || []).map(a => ({ grupa: 'Awarie', tytul: `${a.numer} · ${a.maszynaNazwa}`,
        opis: [a.liniaNazwa, a.priorytetNazwa, a.mechanikNazwa].filter(Boolean).join(' · '), znacznik: a.etykieta,
        szukaj: [a.maszyna, a.opis].filter(Boolean).join(' '), adres: `awaria/${encodeURIComponent(a.id)}` })),
      ...(przeglady || []).map(p => ({ grupa: 'Przeglądy', tytul: `${p.numer} · ${p.maszynaNazwa}`,
        opis: [p.kartaNazwa, p.mechanikNazwa].filter(Boolean).join(' · '), znacznik: p.etykieta,
        szukaj: p.maszyna || '', adres: `przeglad/${encodeURIComponent(p.id)}` })),
    ];
  }

  /* „Przeglądy: plan” w „Więcej” (20.12): tylko Lider UR / admin i tylko wtedy, gdy plan nie stoi już w żadnym menu. W ramce powłoki
     GK Produkcja (html.gk-powloka-menu) plan jest zawsze w menu powłoki — po lewej na komputerze, w arkuszu „Więcej” na telefonie — więc
     ekran „Więcej” modułu go nie powtarza (jak Lider: spedycjaNaPasku, i Panel: „Więcej” = tylko pozycje .w-wiecej spoza menu). Ramka
     obok menu powłoki ma < 821 px przy oknie 821–1060 px, więc sama klasa .tylko-telefon tego nie łapała. Moduł otwarty sam — jak dotąd
     (.tylko-telefon: na telefonie tylko tu, na komputerze w menu bocznym). */
  const planWWiecej = (pracownik, wMenuPowloki) => kierownikUR(pracownik) && !wMenuPowloki;

  // ------------------------------------------------------------ UI etap 3 (2026-10-12, ocena właściciela)

  /* 21.12 (dzień testów): „przestój” tylko przy priorytecie, który zatrzymuje linię (Zatrzymanie linii); „Praca z ograniczeniem”
     i usterka drobna — „czas awarii” (linia pracuje, więc to nie przestój). Licznik i KPI bez zmian. */
  const podpisLicznika = zatrzymuje => (zatrzymuje ? 'przestój' : 'czas awarii');

  global.URWidok = {
    podpisLicznika,
    kodMaszynyZFrazy, pozycjeSzukania, planWWiecej, liczbaPL, napisStoiListy, nazwaPriorytetuAwarii, tytulPaczki, doPrzekazania,
    BRAK_ZDJECIA_MASZYNY, ZACZNIJ_BEZ_SKANU, daneStartu, wymagaZdjeciaMaszyny, pytanieBezSkanu, oknoBezQr, KLUCZ_OKNA_BEZ_QR,
    czekaNaCiebie, wieleLinii, dzienRoboczy, maszynyBezHarmonogramu, opcjeKart, kolizjaPlanowania, filtryKpi, oknoPlanuKpi, bladZapytania, czekaNaWyslanie,
    raz, odmiana, liczba, linie, maszyny, nazwaLinii, nazwaMaszyny, nazwaKarty, nazwaPracownika, godzina, data, dataPelna, kiedy, numer,
    dzienZakladu, koniecDnia, dodajDni, mozna, dozwolonyZ, kodZNazwy, priorytetInfo, nazwaPriorytetu, napisStoi, awariaWozka, nazwaZeStalej, zatrzymuje,
    wierszAwarii, listaAwarii, ostatnioZamkniete, akcjeAwarii, GOTOWE_OPISY, POWODY_ANULOWANIA, MAKS_POWODU, powodAnulowania, MAKS_ZDJEC,
    ukladAkcji, KROKI_WIECEJ, kierownikUR, mozeKpi, ekranyRoli,
    opisNaprawy, bledyZakonczenia, daneZakonczenia, kodZeSkanu, sprawdzMaszyne, mechanicy, komunikatKonfliktu, powiadomienie, historiaAwarii,
    kpi, OKRESY, KOD_Z_PAMIECI, okresKpi,
    statusPrzegladu, dniPoTerminie, etykietaListy, pulpit, kartaDla, kartyDlaMaszyny, wierszPrzegladu, listaPrzegladow, naglowekDnia, dniTygodniaPrzegladow, widocznePrzeglady, wynikPomiaru, zakres, danePunktu, postepPrzegladu,
    wykonaniePlanu, bledyPlanowania, kluczPrzegladu,
    INTERWALY, opisInterwalu, kartaZFormularza, harmonogramZFormularza, listaHarmonogramu, przykladowyPlan, WZORY_KART,
    listaLicznikow, bledyLicznika, bladOdczytuPrzegladu, harmonogramPrzegladu, swieze, adresPowiadomienia, ekranZAdresu, pytaniePrzejecia, pytaniePrzejeciaPrzegladu, SWIEZE_MS,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.URWidok;
})(typeof window !== 'undefined' ? window : globalThis);
