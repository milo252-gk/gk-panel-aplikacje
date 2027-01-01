/* Panel Zarządczy GK — wyniki pracy: terminowość, wykonane do zadanych, średnia dzienna, zlecenia bez przypisania wzięte na siebie
   i odrzucone przez kierownika (właściciel 2026-11-23: „Raport pracy, brakuje mi…”, D98).

   JEDNA reguła liczenia zadań dla Panelu (Wyniki — od 2026-12-10 jedna sekcja z dawnymi Wskaźnikami: zakład, działy, osoby,
   jakość, awarie; panel/web/wyniki-widok.js rysuje ją z licz, wiersze, kafelki i zadaniaOkresu) i dla GK Produkcja, UR i KJ
   („Moje wyniki” w Więcej — osoba widzi tylko siebie, ekran rysuje rysuj). Te same liczby i nazwy na telefonie i komputerze:
       HalaWyniki.licz(zlecenia, opcje)        // czysta funkcja: miary zakładu, działów i osób (testy na obiektach)
       HalaWyniki.okno('miesiac', teraz)       // {od, do, nazwa} w czasie zakładu; dzien | tydzien | miesiac
       HalaWyniki.dostep(role, stale)          // {tryb: 'zarzad', dzialy: null | [kody]} albo {tryb: 'moje'}
       HalaWyniki.wiersze(wynik, slowniki...)  // wiersze z nazwami — ekran i CSV z tych samych liczb
       HalaWyniki.csv(wiersze)                 // „Do Excela”: UTF-8 z BOM, średnik, CRLF, = + - @ z apostrofem
       HalaWyniki.rysuj(el, hala, { tryb, klucz, tytul, komunikat })
       HalaWyniki.mojeZadania(zlecenia, opcje)  // lista „Moje zadania” z okresu — te same zadania i ta sama reguła co licz (klasyfikuj)
       HalaWyniki.kafelekMoich(hala, { adres, powtorz })   // kafelek „Moje zadania w terminie” (Miesiąc) na pierwszym ekranie
   „Moje wyniki” (decyzja właściciela 10.12): okresy Ta zmiana / Dziś / Tydzień / Miesiąc (domyślnie) / Zakres jak w Panelu, kafelki jak
   w Panelu, porównanie ze średnią działu (sam procent, liczy serwer: GET /ja/wyniki-dzialu → hala_kpi.wyniki_dzialu, bliźniak pola `proc`
   z licz — wspólne wektory wyniki_dzialu) i lista moich zadań z oznaczeniem W terminie / Po terminie / Niewykonane / W toku.
   Definicje („i” przy kafelkach): miary.js → wyniki_*. Zasady liczenia — komentarz przy licz. Dane: zlecenia z pamięci aplikacji
   i z serwera (hala.pobierzStan, jak „Zlecenia na osobę” w Wskaźnikach, z zapasem ZAPAS_DNI na zlecenia zlecone wcześniej niż termin) — bez własnego adresu, więc nic nie zmienia w serwerze.
   Wygląd: hala.css → .wyniki. */

(function (global) {
  'use strict';

  const H = () => global.Hala;
  const M = () => global.HalaMiary;
  /* „Do Excela” i „Pobierz” w Wynikach: decyzja właściciela 11.12 — pobierają Kierownik zakładu, Menedżer i Prezes (zmiana D106 z 26.11
     „Prezes bez Do Excela”); kierownicy działów i reszta nie. Ta sama lista co HalaEksport.POBIERAJA i hub (ROLE_KPI_CSV). Czysta funkcja (testy). */
  const mozeEksport = role => (role || []).some(r => r === 'admin' || r === 'kierownik' || r === 'prezes');
  const dwa = n => String(n).padStart(2, '0');
  const esc = s => String(s === null || s === undefined ? '' : s)
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MIESIACE = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
  const BEZ_LICZENIA = ['anulowane', 'zaplanowane'];
  const MS_DOBY = 86400000;
  const TTL_MS = 5 * 60000;
  // Hub filtruje po `zmieniono`, a okres liczymy po terminie: zlecenie zlecone wcześniej i nietknięte od tego czasu miałoby starszą
  // zmianę niż początek okresu. Zapas: 14 dni dla zmiany, dnia i tygodnia, 60 dla miesiąca i zakresu.
  const ZAPAS_DNI = { zmiana: 14, dzien: 14, tydzien: 14, miesiac: 60, zakres: 60 };

  // ------------------------------------------------------------ okna czasu (doba zakładu, nie telefonu)

  const dzienZakladu = ms => { const l = H().lokalny(ms); return `${l.rok}-${dwa(l.miesiac)}-${dwa(l.dzien)}`; };

  /* Okno [od, do) bieżącego dnia, tygodnia (od poniedziałku) albo miesiąca w czasie zakładu. */
  function okno(rodzaj, teraz) {
    const l = H().lokalny(teraz), z = (r, m, d) => H().zLokalnego(r, m, d, 0, 0);
    if (rodzaj === 'dzien') return { od: z(l.rok, l.miesiac, l.dzien), do: z(l.rok, l.miesiac, l.dzien + 1), nazwa: `Dziś · ${dwa(l.dzien)}.${dwa(l.miesiac)}.${l.rok}` };
    if (rodzaj === 'tydzien') {
      const dt = (new Date(Date.UTC(l.rok, l.miesiac - 1, l.dzien)).getUTCDay() + 6) % 7;
      const a = new Date(Date.UTC(l.rok, l.miesiac - 1, l.dzien - dt)), k = new Date(Date.UTC(l.rok, l.miesiac - 1, l.dzien - dt + 6));
      return { od: z(l.rok, l.miesiac, l.dzien - dt), do: z(l.rok, l.miesiac, l.dzien - dt + 7),
               nazwa: `Tydzień · ${dwa(a.getUTCDate())}.${dwa(a.getUTCMonth() + 1)} – ${dwa(k.getUTCDate())}.${dwa(k.getUTCMonth() + 1)}.${k.getUTCFullYear()}` };
    }
    return { od: z(l.rok, l.miesiac, 1), do: z(l.rok, l.miesiac + 1, 1), nazwa: `Miesiąc · ${MIESIACE[l.miesiac - 1]} ${l.rok}` };
  }

  /* Dni robocze zakładu w [od, min(do, teraz)] wg planu zmian (D95): dzień z co najmniej jedną planową zmianą. null = brak planu. */
  function dniRobocze(od, do_, teraz, slowniki) {
    const plan = (slowniki && slowniki.plan_zmian) || null;
    if (!plan || !Object.keys(plan).length) return null;
    // Po dniach kalendarzowych zakładu, nie co 24 h: doba ze zmianą czasu ma 23 albo 25 h i pętla po ms liczyłaby dzień za dużo albo za mało.
    const a = H().lokalny(od), b = H().lokalny(Math.min(do_ - 1, teraz));
    let n = 0;
    for (let t = Date.UTC(a.rok, a.miesiac - 1, a.dzien); t <= Date.UTC(b.rok, b.miesiac - 1, b.dzien); t += MS_DOBY) {
      const x = new Date(t);
      if (H().zmianyPlanowe(`${x.getUTCFullYear()}-${dwa(x.getUTCMonth() + 1)}-${dwa(x.getUTCDate())}`, plan, slowniki.zmiany).length) n++;
    }
    return n;
  }

  /* Dni urlopu osoby w okresie [od, do) — dni kalendarzowe zakładu, w których Hala.naUrlopie (słownik urlopy, „do” włącznie).
     Właściciel 2026-12-10: kolumna „Urlop” w tabeli Osób w Panelu → Wyniki (tylko informacja; do CSV nie wchodzi — format pliku zostaje). */
  function dniUrlopu(slowniki, osoba, od, do_) {
    if (!osoba || !Object.keys((slowniki && slowniki.urlopy) || {}).length) return 0;
    const a = H().lokalny(od), b = H().lokalny(do_ - 1);
    let n = 0;
    for (let t = Date.UTC(a.rok, a.miesiac - 1, a.dzien); t <= Date.UTC(b.rok, b.miesiac - 1, b.dzien); t += MS_DOBY) {
      const x = new Date(t);
      if (H().naUrlopie(slowniki, osoba, `${x.getUTCFullYear()}-${dwa(x.getUTCMonth() + 1)}-${dwa(x.getUTCDate())}`)) n++;
    }
    return n;
  }

  // ------------------------------------------------------------ liczenie

  const zero = () => ({ zadane: 0, zrobione: 0, wTerminie: 0, poTerminie: 0, niewykonane: 0, wToku: 0, ocenione: 0,
                        wMiesiacu: 0, zapadle: 0, wziete: 0, zwrocone: 0, zwroconePozycje: 0, dniZeZleceniami: new Set() });

  /* Miary zakładu (`razem`), działów (`dzialy`) i osób (`osoby`) za okres [od, do) i za bieżący miesiąc kalendarzowy.
     opcje: { od, do, teraz, miesiac: {od, do}, slowniki, dzialy (tylko te działy: kierownik działu), dzial (jeden dział),
              osoba (tylko zlecenia tej osoby — „Moje wyniki”) }.
     Zasady (właściciel 2026-12-10: „Jedna reguła »Zadania w terminie«” — Panel → Wyniki liczy zadania WYŁĄCZNIE tą funkcją, także
     kafelek zakładu, działy, osoby i CSV; dawne Wskaźniki liczyły po chwili zlecenia i już ich nie ma):
       * zadane — zlecenia Z TERMINEM w okresie (bez terminu: zlecone w okresie, `czas_zlecenia`); bez anulowanych, zaplanowanych i części rozdzielonych (D76: liczy
         się całość). Osoba — Hala.ktoPracowal; zlecenie z terminem w dniu jej urlopu nie liczy się osobie (dziale i zakładowi tak);
       * zrobione — wykonane albo zamknięte z czasem wykonania i bez niewykonanych pozycji; w terminie / po terminie wg
         Hala.terminowoscZlecenia (ocena jednego zadania — ta sama w zestawieniu CSV huba „Zlecenia”, kolumna „W terminie”);
       * niewykonane — przepadłe, „Nie mogę”, zamknięte z niewykonanymi pozycjami i otwarte po terminie; w toku — reszta;
       * „Zadania w terminie” (pole proc) — w terminie ÷ ocenione (zadania z terminem w okresie, którym Hala.terminowoscZlecenia daje ocenę);
       * średnio dziennie — zlecenia z terminem już minionym ÷ dni robocze wg planu zmian (do dziś), bez planu — dni, w których zakres miał zlecenia (wg terminu);
       * wMiesiacu — zadane w bieżącym miesiącu, zawsze (obok wybranego okresu);
       * wziete — zlecenie bez wskazanej osoby (brak `wykonawca`), które osoba wzięła na siebie;
       * zwrocone — zlecenia, które kierownik albo Menedżer zwrócił („Zwróć”: `czas_zwrotu`); zwroconePozycje — pozycje checklist
         zwrócone osobno (D87: `pozycje_zwrocone`). */
  /* Jedno zadanie wg reguły licz — null: nie liczy się w tym okresie ani w bieżącym miesiącu (status, część, dział, osoba). Z tej samej
     funkcji korzystają licz (kafelki, działy, osoby, CSV) i mojeZadania (lista „Moje zadania” w Moich wynikach) — jedna reguła. */
  function klasyfikuj(z, o, teraz, dzialyDozwolone) {
    const h = H();
    if (!z || BEZ_LICZENIA.includes(z.status)) return null;
    const d = z.dane || {};
    if (d.nadrzedne || (dzialyDozwolone && !dzialyDozwolone.has(d.dzial)) || (o.dzial && d.dzial !== o.dzial)) return null;
    // Okres liczymy po TERMINIE zlecenia (decyzja właściciela 2026-11-23); bez terminu — po czasie zlecenia.
    const termin = Date.parse(d.termin);
    const t = !isNaN(termin) ? termin : Date.parse(d.czas_zlecenia || z.utworzono);
    const wOkresie = t >= o.od && t < o.do, wMiesiacu = t >= o.miesiac.od && t < o.miesiac.do;
    if (!wOkresie && !wMiesiacu) return null;
    let kto = h.ktoPracowal(d);
    if (kto && !isNaN(termin) && h.naUrlopie(o.slowniki, kto, dzienZakladu(termin))) kto = null;
    if (o.osoba && kto !== o.osoba) return null;
    const wykonano = Date.parse(d.czas_wykonania);
    const gotowe = (z.status === 'wykonane' || z.status === 'zamkniete') && !isNaN(wykonano);
    const zrobione = gotowe && !(Array.isArray(d.niewykonane) && d.niewykonane.length);
    const ocena = h.terminowoscZlecenia(z, teraz);
    const otwarte = !gotowe && ['nowe', 'przyjete', 'rozdzielone'].includes(z.status);
    const niewykonane = !zrobione && !(otwarte && ocena !== false);
    return { d, t, termin: isNaN(termin) ? null : termin, wykonano: isNaN(wykonano) ? null : wykonano, wOkresie, wMiesiacu, kto, zrobione, ocena, niewykonane };
  }

  /* Słowo stanu jednego zadania w „Moje zadania” — te same przegródki co kafelki: Zrobione (w terminie / po terminie / bez terminu),
     Niezrobione, W toku. Przegląd Panelu GK 15.12 (B3): słownik GK — na ekranie „Zrobione” / „Niezrobione”, nie „Wykonane” (status
     „Wykonane” to w słowniku „Do odbioru”, a tu liczą się razem Do odbioru i Odebrane); kody stanów i nagłówki CSV bez zmian. */
  const stanZadania = x => (x.zrobione ? (x.ocena === true ? 'w-terminie' : x.ocena === false ? 'po-terminie' : 'wykonane')
    : x.niewykonane ? 'niewykonane' : 'w-toku');

  function licz(lista, opcje) {
    const o = opcje || {};
    const teraz = typeof o.teraz === 'number' ? o.teraz : Date.parse(o.teraz);
    const od = o.od, do_ = o.do;
    const dzialyDozwolone = o.dzialy ? new Set(o.dzialy) : null;
    const razem = zero(), dzialy = new Map(), osoby = new Map();
    const agg = (mapa, klucz) => mapa.get(klucz) || mapa.set(klucz, Object.assign(zero(), { dzialyKody: new Set() })).get(klucz);
    for (const z of lista || []) {
      const x = klasyfikuj(z, o, teraz, dzialyDozwolone);
      if (!x) continue;
      const { d, t, wOkresie, wMiesiacu, kto, zrobione, ocena, niewykonane } = x;
      const pozycje = d.pozycje_zwrocone && typeof d.pozycje_zwrocone === 'object' ? Object.keys(d.pozycje_zwrocone).length : 0;
      const dzien = dzienZakladu(t);

      const cele = [razem];
      if (d.dzial) cele.push(agg(dzialy, d.dzial));
      if (kto) cele.push(agg(osoby, kto));
      for (const m of cele) {
        if (m.dzialyKody && d.dzial) m.dzialyKody.add(d.dzial);
        if (wMiesiacu) m.wMiesiacu++;
        if (!wOkresie) continue;
        m.zadane++;
        if (t <= teraz) m.zapadle++;
        m.dniZeZleceniami.add(dzien);
        if (zrobione) { m.zrobione++; if (ocena === true) m.wTerminie++; else if (ocena === false) m.poTerminie++; }
        else if (niewykonane) m.niewykonane++;
        else m.wToku++;
        if (ocena !== null) m.ocenione++;
        if (!d.wykonawca && kto) m.wziete++;
        if (d.czas_zwrotu) m.zwrocone++;
        m.zwroconePozycje += pozycje;
      }
    }
    const roboczeOkresu = dniRobocze(od, do_, teraz, o.slowniki);
    const koncowe = (m, kod) => {
      const dni = roboczeOkresu !== null ? roboczeOkresu : m.dniZeZleceniami.size;
      const wynik = Object.assign({}, m, { kod, dni, dniZPlanu: roboczeOkresu !== null,
        proc: m.ocenione ? Math.round(m.wTerminie * 100 / m.ocenione) : null,
        procZrobionych: m.zadane ? Math.round(m.zrobione * 100 / m.zadane) : null,
        srednio: dni && m.zapadle ? Math.round(m.zapadle * 10 / dni) / 10 : null,
        dzialy: m.dzialyKody ? [...m.dzialyKody].sort() : [] });
      delete wynik.dniZeZleceniami; delete wynik.dzialyKody;
      return wynik;
    };
    const lista2 = mapa => [...mapa].filter(([, m]) => m.zadane).map(([kod, m]) => koncowe(m, kod)).sort((a, b) => b.zadane - a.zadane || (a.kod < b.kod ? -1 : a.kod > b.kod ? 1 : 0));
    return { razem: koncowe(razem, null), dzialy: lista2(dzialy), osoby: lista2(osoby) };
  }

  /* „Moje zadania” (decyzja właściciela 10.12): zadania osoby z okresu [od, do) wg TERMINU — dokładnie te, które liczy licz(…, {osoba}),
     z oznaczeniem stanu (stanZadania). Najpierw niewykonane i po terminie, potem w toku, potem reszta; w grupie — najpóźniejszy termin
     pierwszy. Tytuł: z pamięci aplikacji albo z serwera (/ja/zlecenia?tytuly=1); bez tytułu (starszy serwer) — „Zadanie nr …”. */
  const KOLEJNOSC_STANU = { niewykonane: 0, 'po-terminie': 1, 'w-toku': 2, 'w-terminie': 3, wykonane: 4 };
  function mojeZadania(lista, opcje) {
    const o = opcje || {};
    const teraz = typeof o.teraz === 'number' ? o.teraz : Date.parse(o.teraz);
    const wynik = [];
    for (const z of lista || []) {
      const x = klasyfikuj(z, o, teraz, o.dzialy ? new Set(o.dzialy) : null);
      if (!x || !x.wOkresie) continue;
      wynik.push({ id: z.id, numer: z.numer || null, tytul: x.d.tytul || '', t: x.t, termin: x.termin, wykonano: x.wykonano,
                   stan: stanZadania(x), zwrocone: !!x.d.czas_zwrotu, ocena: x.ocena });
    }
    return wynik.sort((a, b) => KOLEJNOSC_STANU[a.stan] - KOLEJNOSC_STANU[b.stan] || b.t - a.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  /* Kto co widzi: kierownik zakładu i Menedżer — wszystko; kierownik działu (UR, KJ…) — swój dział; reszta — tylko siebie. */
  function dostep(role, stale) {
    // 1.44.0: Prezes ma wgląd jak Kierownik zakładu — wyniki całego zakładu (tylko odczyt; dane i tak z /stan).
    if (H().jestPrezesem && H().jestPrezesem(role)) return { tryb: 'zarzad', dzialy: null };
    const dz = H().dzialyKierownika(role, (stale && stale.dzialy) || []);
    if (dz === null) return { tryb: 'zarzad', dzialy: null };
    return dz.length ? { tryb: 'zarzad', dzialy: dz } : { tryb: 'moje' };
  }

  // ------------------------------------------------------------ wiersze i CSV

  /* Nagłówki pliku „Do Excela” (właściciel 2026-12-10: „Te same słowa” — Zadania / Wykonane / Po terminie / Niewykonane / Zwrócone /
     „Zadania w terminie”). Zmienione są TYLKO napisy nagłówków: liczba, kolejność i treść kolumn, średnik, BOM i CRLF bez zmian
     (ktoś mógł zrobić arkusz, który bierze kolumny po pozycji). Dawne nagłówki: Zlecone, Terminowość %, Zlecone w miesiącu,
     Odrzucone przez kierownika. */
  const NAGLOWKI = ['Rodzaj', 'Nazwa', 'Dział', 'Zadania', 'Wykonane', 'Wykonane %', 'W terminie', 'Po terminie', 'Niewykonane', 'W toku',
    'Zadania w terminie %', 'Średnio dziennie', 'Zadania w miesiącu', 'Wzięte bez przypisania', 'Zwrócone', 'Zwrócone pozycje'];

  /* Wiersze z nazwami: zakład / dział (albo „Wybrany dział”) i osoby — ekran i CSV liczą z tego samego. */
  function wiersze(wynik, o) {
    const nazwyDzialow = new Map((((o || {}).stale || {}).dzialy || []).map(d => [d.kod, d.nazwa]));
    const nazwaDzialu = k => nazwyDzialow.get(k) || k;
    const nazwaOsoby = id => { const p = (((o || {}).pracownicy) || []).find(x => x && x.id === id); return p ? p.nazwa : id; };
    const w = (rodzaj, nazwa, dzial, m) => Object.assign({}, m, { rodzaj, nazwa, dzial });
    const lista = [w('Razem', (o || {}).nazwaRazem || 'Razem', '', wynik.razem)];
    for (const m of wynik.dzialy) lista.push(w('Dział', nazwaDzialu(m.kod), '', m));
    for (const m of wynik.osoby) lista.push(w('Osoba', nazwaOsoby(m.kod), m.dzialy.map(nazwaDzialu).join(', '), m));
    return lista;
  }

  const liczbaPl = v => (v === null || v === undefined ? '' : String(v).replace('.', ','));
  const bezFormuly = s => (typeof s === 'string' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s);
  const pole = v => { const s = String(bezFormuly(v === null || v === undefined ? '' : v)); return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  function csv(lista) {
    const wiersz = x => [x.rodzaj, x.nazwa, x.dzial, x.zadane, x.zrobione, liczbaPl(x.procZrobionych), x.wTerminie, x.poTerminie, x.niewykonane, x.wToku,
      liczbaPl(x.proc), liczbaPl(x.srednio), x.wMiesiacu, x.wziete, x.zwrocone, x.zwroconePozycje];
    return '﻿' + [NAGLOWKI, ...lista.map(wiersz)].map(r => r.map(pole).join(';')).join('\r\n') + '\r\n';
  }

  // ------------------------------------------------------------ ekran

  const procent = v => (v === null || v === undefined ? '—' : `${v} %`);
  const liczba = v => (v === null || v === undefined ? '—' : String(v).replace('.', ','));

  /* Kafelki jednego zestawu miar (kolejność i nazwy te same w Panelu i w „Moje wyniki”). */
  /* Przegląd graficzny 2026-12-06 (W20): „1 dzień z zadaniami”, nie „1 dni…”. */
  const dniSlownie = (n, zPlanu) => `${n} ${n === 1 ? 'dzień' : 'dni'} ${zPlanu ? 'rob.' : 'z zadaniami'}`;
  /* Kafelek GK (blok GK-KAFELKI w hala.css): podpis, liczba, opcjonalny <small>, „i” w prawym górnym rogu. Kolor liczby (K-P10, właściciel
     2026-12-07): w Wynikach tylko czerwony (źle) i zielony (dobrze), reszta zwykła liczba, zero szare — dawne „uwaga” (bursztyn) to tu
     zwykła liczba w Panelu, Liderze, UR i KJ jednakowo. Same liczby bez zmian. */
  /* „Zrobione”: czerwień = Pilne, więc tylko przy zaległych (Niezrobione > 0) — właściciel 19.12; zadania w toku przed terminem — zwykła liczba. */
  function kafelki(m, miesiacNazwa) {
    const kafel = (klucz, wartosc, podpis, klasa) => `<div class="gk-kafelek${klasa ? ' ' + klasa : ''}" title="${esc(M().title(klucz))}"><span class="etykieta">${esc(M().DEFINICJE[klucz].nazwa)}</span><b>${esc(wartosc)}</b>${podpis ? `<small>${esc(podpis)}</small>` : ''}${M().przycisk(klucz)}</div>`;
    return `<div class="gk-kafelki hala-kafelki">
      ${kafel('wyniki_terminowosc', procent(m.proc), m.ocenione ? `${m.wTerminie} z ${m.ocenione}` : 'brak ocenionych', m.proc === null ? 'zero' : m.proc >= 80 ? 'dobrze' : 'pilne')}
      ${kafel('wyniki_wykonane', `${m.zrobione}/${m.zadane}`, m.procZrobionych === null ? '' : `${m.procZrobionych} %`, m.procZrobionych === null ? 'zero' : m.procZrobionych >= 80 ? 'dobrze' : m.niewykonane ? 'pilne' : '')}
      ${kafel('wyniki_po_terminie', m.poTerminie, '', m.poTerminie ? '' : 'zero')}
      ${kafel('wyniki_niewykonane', m.niewykonane, '', m.niewykonane ? 'pilne' : 'zero')}
      ${kafel('wyniki_w_toku', m.wToku, '', m.wToku ? '' : 'zero')}
      ${kafel('wyniki_srednio', liczba(m.srednio), m.dni ? dniSlownie(m.dni, m.dniZPlanu) : '', m.srednio === null ? 'zero' : '')}
      ${kafel('wyniki_miesiac', m.wMiesiacu, miesiacNazwa, m.wMiesiacu ? '' : 'zero')}
      ${kafel('wyniki_wziete', m.wziete, '', m.wziete ? 'dobrze' : 'zero')}
      ${kafel('wyniki_odrzucone', m.zwrocone, m.zwroconePozycje ? `+ ${m.zwroconePozycje} zwróconych pozycji` : '', m.zwrocone ? '' : 'zero')}
    </div>`;
  }

  /* Karta osoby albo działu na liście (te same miary co kafelki, zwarcie). */
  function karta(x) {
    const wiersz = (nazwa, wartosc) => `<div><dt>${esc(nazwa)}</dt><dd>${esc(wartosc)}</dd></div>`;
    return `<article class="wyniki-karta">
      <header><b>${esc(x.nazwa)}</b>${x.dzial ? `<span class="slaby">${esc(x.dzial)}</span>` : ''}
        <span class="wyniki-proc ${x.proc === null ? '' : x.proc >= 80 ? 'dobrze' : 'zle'}" title="${esc(M().title('wyniki_terminowosc'))}">${esc(procent(x.proc))}</span></header>
      <span class="wyniki-pasek" aria-hidden="true"><i class="${x.proc !== null && x.proc >= 80 ? 'dobrze' : ''}" style="width:${x.proc === null ? 0 : x.proc}%"></i></span>
      <dl>${wiersz('Zrobione', `${x.zrobione}/${x.zadane}${x.procZrobionych === null ? '' : ` (${x.procZrobionych} %)`}`)}
        ${wiersz('Po terminie', x.poTerminie)}${wiersz('Niezrobione', x.niewykonane)}${wiersz('W toku', x.wToku)}
        ${wiersz('Średnio dziennie', liczba(x.srednio))}${wiersz('W tym miesiącu', x.wMiesiacu)}
        ${wiersz('Wzięte bez przypisania', x.wziete)}${wiersz('Zwrócone', x.zwrocone + (x.zwroconePozycje ? ` (+${x.zwroconePozycje} poz.)` : ''))}</dl>
    </article>`;
  }

  const stan = new Map();            // klucz ekranu → { okres, zakres: {od, do}, dzial, osoba, blad }
  const zSerwera = new Map();        // 'od ISO' → { lista, ucieto, razem, pokazano, kiedy, blad }
  const wToku = new Set();

  async function pobierz(hala, tryb, odIso, powtorz) {
    const klucz = `${tryb}|${odIso}`;
    if (wToku.has(klucz)) return;
    wToku.add(klucz);
    try {
      // „Moje wyniki”: serwer oddaje tylko zadania tej osoby (GET /ja/zlecenia); Panel — całość (kierownik ma do niej prawo).
      // tytuly: lista „Moje zadania” pokazuje tytuły własnych zadań (starszy serwer parametr pomija — wtedy „Zadanie nr …”).
      const w = tryb === 'moje' ? await hala.mojeZlecenia(odIso, { tytuly: true }) : await hala.pobierzStan('zlecenie', { od: odIso, limit: 5000 });
      zSerwera.set(klucz, { lista: w.zlecenia || w.obiekty || [], ucieto: !!w.ucieto, razem: w.razem, pokazano: w.pokazano, kiedy: Date.now() });
    } catch (e) {
      zSerwera.set(klucz, { lista: null, brakTrasy: !!(e && e.kod === 404), kiedy: Date.now() - TTL_MS + 60000 });      // bez sieci: następna próba za minutę
    } finally {
      wToku.delete(klucz);
      powtorz();
    }
  }

  /* Zadania do liczenia za okres `czas` ({od, do}): pamięć aplikacji + serwer (hala.pobierzStan — Panel; GET /ja/zlecenia — „Moje
     wyniki”), z zapasem ZAPAS_DNI[okres] przed początkiem okresu i bieżącego miesiąca. null — pierwsze pobranie jeszcze trwa (po nim
     powtorz()); inaczej { lista, ostrzezenia } (ostrzeżenia po polsku: brak sieci, ucięta lista). Jedno źródło dla „Moich wyników”
     i Panelu → Wyniki (tam sekcja liczy tą samą funkcją licz kafelki zakładu, działy, osoby i CSV). */
  function zadaniaOkresu(hala, tryb, czas, okres, powtorz) {
    const miesiac = okno('miesiac', hala.teraz());
    const odIso = new Date(Math.min(czas.od, miesiac.od) - (ZAPAS_DNI[okres] || ZAPAS_DNI.zakres) * MS_DOBY).toISOString();
    const klucz = `${tryb}|${odIso}`, c = zSerwera.get(klucz);
    if (!c || Date.now() - c.kiedy > TTL_MS) pobierz(hala, tryb, odIso, powtorz);
    if (!c) return null;
    const pamieciowe = hala.obiekty('zlecenie') || [];
    const jest = new Set(pamieciowe.map(x => x.id));
    const lista = c.lista ? pamieciowe.concat(c.lista.filter(x => !jest.has(x.id))) : pamieciowe;
    const ostrzezenia = [!c.lista ? (c.brakTrasy ? 'Serwer nie ma jeszcze „Moich wyników” — poczekaj na jego aktualizację. Liczby tylko z ostatnich dni zapamiętanych w aplikacji.' : 'Brak połączenia z serwerem — liczby tylko z ostatnich dni zapamiętanych w aplikacji.') : '',
      c.ucieto ? `Pokazano ${c.pokazano} z ${c.razem} zadań — zawęź okres, bo liczby mogą być niepełne.` : ''].filter(Boolean);
    return { lista, ostrzezenia };
  }

  /* Średnia działu do porównania w „Moich wynikach” (decyzja właściciela 10.12): sam procent „Zadania w terminie” działów osoby, liczony na
     serwerze (GET /ja/wyniki-dzialu — pracownik nie dostaje cudzych zadań, więc sam by tego nie policzył). null — pierwsze pobranie trwa;
     { dzialy: [{kod, nazwa, proc}] } albo { dzialy: null, brakTrasy } (starszy serwer: 404 — porównanie się nie pokazuje). */
  const zDzialu = new Map(), wTokuDzialu = new Set();
  function sredniaDzialu(hala, czas, powtorz) {
    if (typeof hala.wynikiDzialu !== 'function') return { dzialy: null, brakTrasy: true };
    const od = new Date(czas.od).toISOString(), do_ = new Date(czas.do).toISOString(), klucz = `${od}|${do_}`;
    const c = zDzialu.get(klucz);
    if ((!c || Date.now() - c.kiedy > TTL_MS) && !wTokuDzialu.has(klucz)) {
      wTokuDzialu.add(klucz);
      hala.wynikiDzialu(od, do_)
        .then(w => zDzialu.set(klucz, { dzialy: Array.isArray(w && w.dzialy) ? w.dzialy : [], kiedy: Date.now() }))
        .catch(e => zDzialu.set(klucz, { dzialy: null, brakTrasy: !!(e && e.kod === 404), kiedy: Date.now() - TTL_MS + 60000 }))
        .then(() => { wTokuDzialu.delete(klucz); powtorz(); });
    }
    return c || null;
  }

  /* KPI — moje i zespołu (właściciel 19.12, jak KPI w GK Strefa Płyt): GET /ja/kpi-zespolu (hala.kpiZespolu). Kogo widać, liczy serwer
     z ról (hala_kpi.widoczni_w_kpi): Lider — liderów, Mistrz — mistrzów, Lider UR / KJ / Magazynu — swoich pracowników, pracownik — innych
     pracowników działu (bez lidera), Prezes, Menedżer i Kierownik zakładu — wszystkich. Pamięć na 5 min jak średnia działu.
     Zwraca { osoby, wszyscy } albo { osoby: null, brakTrasy } (starszy serwer: 404 — sekcja się nie pokazuje), null — liczy się. */
  const zZespolu = new Map(), wTokuZespolu = new Set();
  function kpiZespolu(hala, czas, powtorz) {
    if (typeof hala.kpiZespolu !== 'function') return { osoby: null, brakTrasy: true };
    const od = new Date(czas.od).toISOString(), do_ = new Date(czas.do).toISOString(), klucz = `${od}|${do_}`;
    const c = zZespolu.get(klucz);
    if ((!c || Date.now() - c.kiedy > TTL_MS) && !wTokuZespolu.has(klucz)) {
      wTokuZespolu.add(klucz);
      hala.kpiZespolu(od, do_)
        .then(w => zZespolu.set(klucz, { osoby: Array.isArray(w && w.osoby) ? w.osoby : [], wszyscy: !!(w && w.wszyscy), kiedy: Date.now() }))
        .catch(e => zZespolu.set(klucz, { osoby: null, brakTrasy: !!(e && e.kod === 404), kiedy: Date.now() - TTL_MS + 60000 }))
        .then(() => { wTokuZespolu.delete(klucz); powtorz(); });
    }
    return c || null;
  }

  /* Wiersze karty KPI jednej osoby — tylko miary, które ją dotyczą (zadania cykliczne, awarie UR, próby): reszta byłaby samymi zerami. */
  function wierszeKpi(o) {
    const w = [], zt = m => `${m.wTerminie} z ${m.ocenione}`;
    if (o.zadania && o.zadania.zadane) w.push(['Zadania w terminie', `${procent(o.zadania.proc)} · ${zt(o.zadania)}`]);
    if (o.cykliczne && o.cykliczne.zadane) w.push(['Zadania cykliczne w terminie', `${procent(o.cykliczne.proc)} · ${zt(o.cykliczne)}`]);
    const a = o.awarie || {};
    if (a.przyjete || a.naprawy) {
      w.push(['Awarie naprawione', String(a.naprawy || 0)]);
      if (a.reakcjaMs !== null && a.reakcjaMs !== undefined) w.push(['Średni czas reakcji', M().czas(a.reakcjaMs)]);
      if (a.naprawaMs !== null && a.naprawaMs !== undefined) w.push(['Średni czas do naprawy', M().czas(a.naprawaMs)]);
    }
    const p = o.proby || {};
    if (p.liczba) w.push(['Próby', String(p.liczba)], ['Sprawdzone / braki', `${p.sprawdzone} / ${p.braki}`], ['Wady w próbach', String(p.wady)]);
    return w;
  }
  /* Główny procent karty: zadania razem z cyklicznymi (to, za co osoba odpowiada terminem); bez zadań z terminem — „—”. */
  function procKpi(o) {
    const oc = ((o.zadania && o.zadania.ocenione) || 0) + ((o.cykliczne && o.cykliczne.ocenione) || 0);
    const wt = ((o.zadania && o.zadania.wTerminie) || 0) + ((o.cykliczne && o.cykliczne.wTerminie) || 0);
    return oc ? Math.round(wt * 100 / oc) : null;
  }
  function kartaKpi(o) {
    const v = procKpi(o), w = wierszeKpi(o);
    return `<article class="wyniki-karta${o.ja ? ' ja' : ''}" data-kpi-osoba="${esc(o.id)}">
      <header><b>${esc(o.ja ? `${o.nazwa} (Ty)` : o.nazwa)}</b>${o.funkcje && o.funkcje.length ? `<span class="slaby">${esc(o.funkcje.join(', '))}</span>` : ''}
        <span class="wyniki-proc ${klasaProc(v)}" title="${esc(M().title('wyniki_terminowosc'))}">${esc(procent(v))}</span></header>
      ${pasekProc(v)}
      ${w.length ? `<dl>${w.map(([n, x]) => `<div><dt>${esc(n)}</dt><dd>${esc(x)}</dd></div>`).join('')}</dl>` : '<p class="slaby">Brak zadań, awarii i prób w tym okresie.</p>'}
    </article>`;
  }
  /* Sekcja „Moje KPI” (karta osoby z miarami spoza zadań) i „Zespół” (pozostałe osoby — od najlepszego procentu, potem nazwisko). Czysta funkcja. */
  function sekcjaZespolu(dane) {
    if (dane && dane.brakTrasy) return '';
    const glowa = t => `<h3 class="wyniki-tytul">${esc(t)}</h3>`;
    if (!dane) return `<section class="wyniki-zespol" data-w-zespol>${glowa('Zespół')}<p class="pusto">Liczę KPI zespołu…</p></section>`;
    if (!dane.osoby) return `<section class="wyniki-zespol" data-w-zespol>${glowa('Zespół')}<p class="slaby">KPI zespołu — potrzebne połączenie z serwerem.</p></section>`;
    const ja = dane.osoby.find(o => o.ja), inni = dane.osoby.filter(o => !o.ja)
      .sort((a, b) => (procKpi(b) === null ? -1 : procKpi(b)) - (procKpi(a) === null ? -1 : procKpi(a)) || String(a.nazwa).localeCompare(String(b.nazwa), 'pl'));
    let html = ja && wierszeKpi(ja).length ? `${glowa('Moje KPI')}<div class="wyniki-karty">${kartaKpi(ja)}</div>` : '';
    html += glowa(dane.wszyscy ? 'Wszyscy' : 'Zespół');
    html += inni.length ? `<div class="wyniki-karty">${inni.map(kartaKpi).join('')}</div>` : '<p class="pusto">Nikogo więcej w zespole.</p>';
    return `<section class="wyniki-zespol" data-w-zespol>${html}</section>`;
  }

  const godzinaDnia = ms => H().dataGodzina(ms);   // §1d (16.12): jeden zapis daty w hali
  const pasekProc = v => `<span class="wyniki-pasek" aria-hidden="true"><i class="${v !== null && v >= 80 ? 'dobrze' : ''}" style="width:${v === null ? 0 : v}%"></i></span>`;
  const klasaProc = v => (v === null || v === undefined ? '' : v >= 80 ? 'dobrze' : 'zle');

  /* Porównanie ze średnią działu: „Ty” i dział(y) osoby — sam procent, bez nazwisk i bez liczb innych osób. */
  function porownanie(m, sr) {
    if (sr && sr.brakTrasy) return '';
    const glowa = '<h3 class="wyniki-tytul">Porównanie z działem</h3>';
    if (!sr) return `<section class="wyniki-porownanie" data-w-porownanie>${glowa}<p class="pusto">Liczę średnią działu…</p></section>`;
    if (!sr.dzialy) return `<section class="wyniki-porownanie" data-w-porownanie>${glowa}<p class="slaby">Średnia działu — potrzebne połączenie z serwerem.</p></section>`;
    if (!sr.dzialy.length) return '';
    const wiersz = (nazwa, v, ja) => `<div class="wyniki-porownanie-wiersz${ja ? ' ja' : ''}"><span class="nazwa">${esc(nazwa)}</span>
        <b class="wyniki-proc ${klasaProc(v)}">${esc(procent(v))}</b>${pasekProc(v)}</div>`;
    const jeden = sr.dzialy.length === 1 ? sr.dzialy[0] : null;
    const roznica = jeden && typeof m.proc === 'number' && typeof jeden.proc === 'number' ? m.proc - jeden.proc : null;
    const opis = roznica === null ? '' : roznica > 0 ? `Powyżej średniej działu o ${roznica} pkt` : roznica < 0 ? `Poniżej średniej działu o ${-roznica} pkt` : 'Tyle samo co średnia działu';
    return `<section class="wyniki-porownanie" data-w-porownanie>${glowa}
      <div class="wyniki-porownanie-karta" title="${esc(M().title('wyniki_dzial'))}">
        ${wiersz('Ty', m.proc, true)}${sr.dzialy.map(d => wiersz(`Średnia działu: ${d.nazwa}`, typeof d.proc === 'number' ? d.proc : null)).join('')}
        ${opis ? `<p class="wyniki-porownanie-opis">${esc(opis)}</p>` : ''}
      </div>
      <p class="slaby">Zadania w terminie — Twój wynik i średnia działu (sam procent, bez nazwisk).</p></section>`;
  }

  /* Lista „Moje zadania” z okresu (mojeZadania): tytuł, termin, kiedy wykonane, oznaczenie stanu tymi słowami co kafelki. Kolory jak w
     Wynikach (K-P10): tylko czerwony (obniża wynik: po terminie, niewykonane) i zielony (w terminie), reszta zwykła. */
  const STANY = { 'w-terminie': ['W terminie', 'ok'], 'po-terminie': ['Po terminie', 'alarm'], niewykonane: ['Niezrobione', 'alarm'],
                  'w-toku': ['W toku', 'neutral'], wykonane: ['Zrobione', 'info'] };
  const NA_START = 20;
  /* tytul — „Moje zadania” (pracownik) albo nazwa osoby (Panel → Statystyki, wybrana osoba; audyt 11.12). */
  function listaZadan(zadania, wszystkie, tytul) {
    if (!zadania.length) return '';
    const widoczne = wszystkie ? zadania : zadania.slice(0, NA_START);
    const wiersz = x => {
      const [slowo, klasa] = STANY[x.stan];
      const szczegoly = [x.termin !== null ? `Termin ${godzinaDnia(x.termin)}` : 'Bez terminu',
        x.wykonano !== null && (x.stan === 'w-terminie' || x.stan === 'po-terminie' || x.stan === 'wykonane') ? `wykonane ${godzinaDnia(x.wykonano)}` : '',
        x.zwrocone ? 'zwrócone przez kierownika' : ''].filter(Boolean).join(' · ');
      return `<li class="hala-moje-wiersz" data-stan="${esc(x.stan)}"><div class="gora"><b>${esc(x.tytul || (x.numer ? `Zadanie nr ${x.numer}` : 'Zadanie'))}</b>
          <span class="znacznik ${klasa}">${esc(slowo)}</span></div><span class="slaby">${esc(szczegoly)}</span></li>`;
    };
    return `<section class="wyniki-moje-zadania" data-w-zadania><h3 class="wyniki-tytul">${esc(tytul || 'Moje zadania')} <span class="slaby">${zadania.length}</span></h3>
      <ul class="hala-moje">${widoczne.map(wiersz).join('')}</ul>
      ${zadania.length > widoczne.length ? `<button type="button" class="szeroki" data-w-wszystkie>Pokaż wszystkie (${zadania.length})</button>` : ''}</section>`;
  }

  /* Kafelek „Moje zadania w terminie” na pierwszym ekranie GK Produkcja (także GK Magazyn), UR i KJ (decyzja właściciela 10.12): ta sama liczba
     co kafelek „Zadania w terminie” w Moich wynikach za Miesiąc (domyślny okres — wyniki podsumowuje się za miesiąc), dotknięcie otwiera Moje
     wyniki. Dane — te same co ekranu (zadaniaOkresu, jedno pobranie na 5 min); `powtorz` przerysowuje ekran po pobraniu. Kafelek GK
     (blok GK-KAFELKI): link = <a class="gk-kafelek-cel">, „i” obok. Zwraca sam <div class="gk-kafelek"> — siatkę daje ekran. */
  function kafelekMoich(hala, opcje) {
    const o = Object.assign({ adres: '#wyniki', powtorz: () => {} }, opcje || {});
    if (!hala || !hala.pracownik) return '';
    const teraz = hala.teraz(), czas = okno('miesiac', teraz), nazwaMies = MIESIACE[H().lokalny(teraz).miesiac - 1];
    const dane = zadaniaOkresu(hala, 'moje', czas, 'miesiac', o.powtorz);
    const m = dane ? licz(dane.lista, { od: czas.od, do: czas.do, teraz, miesiac: czas, slowniki: hala.slowniki, osoba: hala.pracownik.id }).razem : null;
    return kafelMoich(m, nazwaMies, o.adres);
  }
  /* Sam kafelek z policzonych miar (m = licz(…).razem; null — liczby jeszcze z serwera nie przyszły). Czysta funkcja (testy). */
  function kafelMoich(m, nazwaMies, adres) {
    const wartosc = m ? procent(m.proc) : '…';
    const podpis = !m ? 'liczę…' : m.ocenione ? `${m.wTerminie} z ${m.ocenione} · ${nazwaMies}` : `brak ocenionych · ${nazwaMies}`;   // test nocny 20.12: „brak zadań z terminem” kłamało, gdy zadania z terminem są w toku (ocena dopiero po zrobieniu albo po terminie) — jak kafelek KPI
    const klasa = !m || m.proc === null ? 'zero' : m.proc >= 80 ? 'dobrze' : 'pilne';
    return `<div class="gk-kafelek ${klasa}" data-kafel="moje-wyniki" title="${esc(M().title('wyniki_moje'))}"><a class="gk-kafelek-cel" href="${esc(adres)}" data-moje-wyniki><span class="etykieta">${esc(M().DEFINICJE.wyniki_moje.nazwa)}</span><b>${esc(wartosc)}</b><small>${esc(podpis)}</small></a>${M().przycisk('wyniki_moje')}</div>`;
  }

  /* Plik „Do Excela (CSV)” z wierszy wyniku — Panel → Wyniki i dawny ekran Wyników (ta sama nazwa pliku gk-wyniki-<od>-<do>.csv). */
  function pobierzCsv(wierszeWyniku, czas, komunikat) {
    const plik = `gk-wyniki-${dzienZakladu(czas.od)}-${dzienZakladu(czas.do - 1)}.csv`;
    const blob = new Blob([csv(wierszeWyniku)], { type: 'text/csv;charset=utf-8' });
    const a = global.document.createElement('a');
    a.href = global.URL.createObjectURL(blob); a.download = plik;
    global.document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => global.URL.revokeObjectURL(a.href), 1000);
    if (komunikat) komunikat(`Pobrano: ${plik}`, 'ok');
  }

  function rysuj(el, hala, opcje) {
    if (!el || !hala.pracownik) return;
    const o = Object.assign({ tryb: 'moje', klucz: 'wyniki', komunikat: null }, opcje || {});
    const stale = (hala.kontrakt && hala.kontrakt.stale) || {};
    const dost = o.tryb === 'zarzad' ? dostep(hala.pracownik.role, stale) : { tryb: 'moje' };
    if (o.tryb === 'zarzad' && dost.tryb !== 'zarzad') { el.innerHTML = '<p class="pusto">Ten ekran widzą Kierownik zakładu, Menedżer i kierownicy działów. Twoje wyniki są w „Moje wyniki”.</p>'; return; }
    const st = stan.get(o.klucz) || stan.set(o.klucz, { okres: 'miesiac', zakres: null, dzial: '', osoba: '', blad: '', wszystkie: false }).get(o.klucz);
    const teraz = hala.teraz();
    const pamiec = M().pamiecZakresu(o.klucz, () => hala.teraz());
    if (!st.zakres) st.zakres = pamiec.czytaj();

    if (!el.querySelector('[data-wyniki]')) {
      el.innerHTML = `<section class="wyniki" data-wyniki>
        ${o.tytul ? `<h1>${esc(o.tytul)}</h1>` : ''}${o.zakladki || ''}
        <div class="wyniki-chipy" role="group" aria-label="Okres">
          <button type="button" data-okres="zmiana">Ta zmiana</button><button type="button" data-okres="dzien">Dziś</button><button type="button" data-okres="tydzien">Tydzień</button>
          <button type="button" data-okres="miesiac">Miesiąc</button><button type="button" data-okres="zakres">Zakres</button>
        </div>
        <div data-w-zakres hidden></div>
        ${o.tryb === 'zarzad' ? '<form class="wyniki-filtry" autocomplete="off"><label>Dział<select name="dzial"></select></label><label>Osoba<select name="osoba"></select></label></form>' : ''}
        <p class="slaby wyniki-opis" data-w-opis></p>
        <div data-w-tresc></div>
      </section>`;
      const ponow = () => rysuj(el, hala, opcje);
      el.querySelector('.wyniki-chipy').addEventListener('click', ev => {
        const b = ev.target.closest('[data-okres]');
        if (!b) return;
        st.okres = b.dataset.okres; st.blad = ''; st.wszystkie = false;
        el.querySelector('[data-w-zakres]').innerHTML = '';
        ponow();
      });
      el.querySelector('[data-w-zakres]').addEventListener('submit', ev => {
        ev.preventDefault();
        const f = ev.target, z = M().zakres(f.od.value, f.do.value);
        st.blad = z.blad || '';
        if (!z.blad) { st.zakres = { od: f.od.value, do: f.do.value }; pamiec.zapisz({ od: f.od.value, do: f.do.value, wybrany: true }); }
        el.querySelector('[data-w-zakres]').innerHTML = M().poleZakresu(z.blad ? { od: f.od.value, do: f.do.value } : st.zakres, st.blad);
        ponow();
      });
      const filtry = el.querySelector('.wyniki-filtry');
      if (filtry) filtry.addEventListener('change', () => { st.dzial = filtry.dzial.value; st.osoba = filtry.osoba.value; ponow(); });
      if (filtry) filtry.addEventListener('submit', ev => ev.preventDefault());
      M().podlacz(el);
    }
    for (const b of el.querySelectorAll('[data-okres]')) b.setAttribute('aria-pressed', String(b.dataset.okres === st.okres));
    pokazWybranyOkres(el.querySelector('.wyniki-chipy'));
    const poleZakresu = el.querySelector('[data-w-zakres]');
    poleZakresu.hidden = st.okres !== 'zakres';
    if (st.okres === 'zakres' && !poleZakresu.firstElementChild) poleZakresu.innerHTML = M().poleZakresu(st.zakres, st.blad);     // pola dat nie znikają przy odświeżeniu

    const opis = el.querySelector('[data-w-opis]'), tresc = el.querySelector('[data-w-tresc]');
    const miesiac = okno('miesiac', teraz);
    let czas;
    if (st.okres === 'zakres') {
      const z = M().zakres(st.zakres.od, st.zakres.do);
      if (z.blad) { opis.textContent = ''; tresc.innerHTML = ''; return; }
      czas = { od: z.od, do: z.do, nazwa: `Zakres · ${z.opis}` };
    } else if (st.okres === 'zmiana') {
      // „Ta zmiana” jak w Panelu → Wyniki: bieżąca zmiana tej osoby (Magazyn — swoja, D104), poza zmianą — podpowiedź „Dziś”.
      const zm = typeof hala.zmianaTeraz === 'function' ? hala.zmianaTeraz() : null;
      const ms = v => (typeof v === 'number' ? v : Date.parse(v));
      if (!zm || isNaN(ms(zm.od)) || isNaN(ms(zm.do))) { opis.textContent = ''; tresc.innerHTML = '<p class="pusto">Teraz nie trwa żadna zmiana — wybierz „Dziś”.</p>'; return; }
      const g = v => { const l = H().lokalny(ms(v)); return `${dwa(l.godz)}:${dwa(l.min)}`; };
      czas = { od: ms(zm.od), do: ms(zm.do), nazwa: `${zm.nazwa || 'Ta zmiana'} · ${g(zm.od)} – ${g(zm.do)}` };
    } else czas = okno(st.okres, teraz);

    // Filtry (tylko Panel): działy w zakresie kierownika, osoby wybranego działu.
    const dzialyDost = ((stale.dzialy) || []).filter(d => !dost.dzialy || dost.dzialy.includes(d.kod));
    let nazwaRazem = o.tryb === 'zarzad' ? 'Razem' : hala.pracownik.nazwa;
    if (o.tryb === 'zarzad') {
      const f = el.querySelector('.wyniki-filtry');
      if (dost.dzialy && dost.dzialy.length === 1 && !st.dzial) st.dzial = dost.dzialy[0];
      const kodyRol = new Set((st.dzial ? dzialyDost.filter(d => d.kod === st.dzial) : dzialyDost).flatMap(d => d.role || []));
      // Usuniętych kont nie ma na liście (właściciel 1.01.2027); ich zadania dalej liczą się w zakładzie i dziale.
      const osoby = (hala.pracownicy || []).filter(p => p && !p.usuniety && (p.role || []).some(r => kodyRol.has(r)));
      const opcjeD = (dost.dzialy && dost.dzialy.length === 1 ? '' : '<option value="">wszystkie</option>') + dzialyDost.map(d => `<option value="${esc(d.kod)}">${esc(d.nazwa)}</option>`).join('');
      const opcjeO = '<option value="">wszyscy</option>' + osoby.map(p => `<option value="${esc(p.id)}">${esc(p.nazwa)}</option>`).join('');
      if (f.dzial.dataset.html !== opcjeD) { f.dzial.innerHTML = opcjeD; f.dzial.dataset.html = opcjeD; }
      if (f.osoba.dataset.html !== opcjeO) { f.osoba.innerHTML = opcjeO; f.osoba.dataset.html = opcjeO; }
      if (st.osoba && !osoby.some(p => p.id === st.osoba)) st.osoba = '';
      f.dzial.value = st.dzial; f.osoba.value = st.osoba;
      const dz = dzialyDost.find(d => d.kod === st.dzial);
      nazwaRazem = dz ? dz.nazwa : dost.dzialy ? 'Moje działy' : 'Cały zakład';
    }

    // Dane: pamięć aplikacji + serwer (pamięć trzyma tylko ostatnie doby; miesiąc i zakres — z serwera) — zadaniaOkresu.
    const dane = zadaniaOkresu(hala, o.tryb, czas, st.okres, () => { if (el.isConnected && el.querySelector('[data-wyniki]')) rysuj(el, hala, opcje); });
    if (!dane) { opis.textContent = czas.nazwa; tresc.innerHTML = '<p class="pusto">Liczę na serwerze…</p>'; return; }
    const { lista, ostrzezenia } = dane;

    const wynik = licz(lista, { od: czas.od, do: czas.do, teraz, miesiac, slowniki: hala.slowniki, dzialy: dost.dzialy,
      dzial: st.dzial || '', osoba: o.tryb === 'moje' ? hala.pracownik.id : '' });
    const wierszeWyniku = wiersze(wynik, { stale, pracownicy: hala.pracownicy, nazwaRazem });
    opis.textContent = czas.nazwa;

    const wybrana = o.tryb === 'zarzad' && st.osoba ? wierszeWyniku.find(x => x.rodzaj === 'Osoba' && x.kod === st.osoba) : null;
    const glowne = wybrana || wierszeWyniku[0];
    let html = ostrzezenia.map(t => `<p class="wyniki-uwaga">${esc(t)}</p>`).join('');
    if (o.tryb === 'zarzad' && st.osoba && !wybrana) html += '<p class="pusto">Ta osoba nie ma zadań w tym okresie.</p>';
    html += `<h3 class="wyniki-tytul">${esc(wybrana ? wybrana.nazwa : nazwaRazem)}${wybrana && wybrana.dzial ? ` <span class="slaby">${esc(wybrana.dzial)}</span>` : ''}</h3>`;
    html += glowne.zadane || glowne.wMiesiacu ? kafelki(glowne, MIESIACE[H().lokalny(teraz).miesiac - 1])
      : `<p class="pusto">${o.tryb === 'moje' ? 'Brak Twoich zadań w tym okresie.' : 'Brak zadań w tym okresie.'}</p>`;
    if (o.tryb === 'moje') {
      // Decyzja właściciela 10.12: porównanie ze średnią działu (serwer) i lista moich zadań z okresu z oznaczeniem stanu.
      const ponow = () => { if (el.isConnected && el.querySelector('[data-wyniki]')) rysuj(el, hala, opcje); };
      html += porownanie(glowne, sredniaDzialu(hala, czas, ponow));
      html += sekcjaZespolu(kpiZespolu(hala, czas, ponow));
      html += listaZadan(mojeZadania(lista, { od: czas.od, do: czas.do, teraz, miesiac, slowniki: hala.slowniki, osoba: hala.pracownik.id }), st.wszystkie);
    }
    if (o.tryb === 'zarzad') {
      const dzialy = wierszeWyniku.filter(x => x.rodzaj === 'Dział'), osoby = wierszeWyniku.filter(x => x.rodzaj === 'Osoba');
      const lista2 = wybrana ? [] : osoby;
      if (!st.dzial && dzialy.length > 1) html += `<h3 class="wyniki-tytul">Działy</h3><div class="wyniki-karty">${dzialy.map(karta).join('')}</div>`;
      if (lista2.length) html += `<h3 class="wyniki-tytul">Osoby</h3><div class="wyniki-karty">${lista2.map(karta).join('')}</div>`;
      if (wybrana) html += `<h3 class="wyniki-tytul">${esc(nazwaRazem)}</h3><div class="wyniki-karty">${karta(wierszeWyniku[0])}</div>`;
      if (mozeEksport(hala.pracownik.role)) html += `<div class="wyniki-eksport"><button type="button" data-w-csv>${global.GKIkony ? `<span class="ik">${global.GKIkony.html('pobierz', 16)}</span>` : ''}Do Excela (CSV)</button></div>`;
    }
    tresc.innerHTML = html;
    const przycisk = tresc.querySelector('[data-w-csv]');
    if (przycisk) przycisk.addEventListener('click', () => pobierzCsv(wierszeWyniku, czas, o.komunikat));
    const wszystkie = tresc.querySelector('[data-w-wszystkie]');
    if (wszystkie) wszystkie.addEventListener('click', () => { st.wszystkie = true; rysuj(el, hala, opcje); });
  }

  /* Przegląd spójności 10.12: na telefonie rząd okresów (Ta zmiana · Dziś · Tydzień · Miesiąc · Zakres) jest szerszy niż ekran i przewija się
     w bok (STYL-GK: filtry jednym poziomo przewijanym rzędem) — domyślny „Miesiąc” był ucięty prawą krawędzią. Przewijamy rząd tak, żeby
     wybrany okres był cały widoczny; raz na wybór (dataset.widoczny), żeby odświeżenie danych nie cofało rzędu przewiniętego palcem.
     Schowany ekran (zerowe wymiary) — nic, poprawi to następne rysowanie. Ten sam pomocnik w Panelu → Wyniki (wyniki-widok.js). */
  function pokazWybranyOkres(rzad) {
    const b = rzad && rzad.querySelector('[aria-pressed="true"]');
    if (!b || rzad.dataset.widoczny === b.dataset.okres) return;
    const r = rzad.getBoundingClientRect(), p = b.getBoundingClientRect();
    if (!r.width || !p.width) return;
    rzad.dataset.widoczny = b.dataset.okres;
    if (rzad.scrollWidth <= rzad.clientWidth + 1) return;
    if (p.right > r.right) rzad.scrollLeft += Math.ceil(p.right - r.right) + 8;
    else if (p.left < r.left) rzad.scrollLeft -= Math.ceil(r.left - p.left) + 8;
  }

  global.HalaWyniki = { licz, okno, dostep, wiersze, csv, rysuj, kafelki, karta, dniSlownie, NAGLOWKI, dniRobocze, dniUrlopu, mozeEksport, zadaniaOkresu, pobierzCsv, MIESIACE,
    mojeZadania, stanZadania, kafelekMoich, kafelMoich, porownanie, listaZadan, pokazWybranyOkres, sekcjaZespolu, kpiZespolu, kartaKpi, wierszeKpi, procKpi };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.HalaWyniki;
})(typeof window !== 'undefined' ? window : globalThis);
