/* Panel Zarządczy GK — co trafia do Excela, PDF i Worda (właściciel 2026-12-10, decyzja 4).

   Czyste funkcje: z tych samych danych co ekran (Wyniki — HalaWyniki.wiersze, RCP — dni z serwera, Raporty zmian — PanelWidok.raporty)
   robią dokument wspólnego modułu plików GK (../wspolne/gk-pliki.js: tytul, podtytul, bloki z tabelami). Nic nie liczą od nowa —
   ten sam plik CSV, ekran i Excel mają te same liczby. Testy: wspolne/testy/pliki-testy.js (Node i Edge). */
(function (global) {
  'use strict';
  const P = () => global.GKPliki;
  const dwa = n => String(n).padStart(2, '0');
  /* Dzień zakładu „RRRR-MM-DD” z chwili w ms (strefa zakładu, nie telefonu) — jak nazwy plików CSV Wyników. */
  const dzienZakladu = ms => { const l = global.Hala.lokalny(ms); return `${l.rok}-${dwa(l.miesiac)}-${dwa(l.dzien)}`; };

  // ------------------------------------------------------------ Wyniki: te same kolumny i wiersze co „Do Excela (CSV)”
  const TYPY_WYNIKOW = ['tekst', 'tekst', 'tekst', 'liczba', 'liczba', 'procent', 'liczba', 'liczba', 'liczba', 'liczba', 'procent', 'liczba', 'liczba',
    'liczba', 'liczba', 'liczba'];
  /* zadaniaOsob (audyt 11.12, właściciel): [{ osoba, dzial, zadania: HalaWyniki.mojeZadania(…, {osoba}) }] — drugi arkusz „Zadania osób”:
     każde zadanie, które liczy się osobie w tym okresie (ta sama reguła co kafelki), z oceną tak/nie. CSV zostaje jedną tabelą Wyników. */
  const STAN_ZADANIA = { 'w-terminie': 'W terminie', 'po-terminie': 'Po terminie', niewykonane: 'Niewykonane', 'w-toku': 'W toku', wykonane: 'Wykonane' };
  function dokumentWynikow(wiersze, okno, naglowki, kiedy, zadaniaOsob) {
    const kol = (naglowki || []).map((n, i) => ({ nazwa: n, typ: TYPY_WYNIKOW[i] || 'tekst' }));
    const w = (wiersze || []).map(x => [x.rodzaj, x.nazwa, x.dzial, x.zadane, x.zrobione, x.procZrobionych, x.wTerminie, x.poTerminie, x.niewykonane,
      x.wToku, x.proc, x.srednio, x.wMiesiacu, x.wziete, x.zwrocone, x.zwroconePozycje]);
    const bloki = [{ typ: 'tabela', nazwa: 'Wyniki', kolumny: kol, wiersze: w, pusto: 'Brak zadań w tym okresie.' }];
    if (zadaniaOsob) {
      const czas = ms => (typeof ms === 'number' ? P().dataCzasPl(new Date(ms).toISOString()) : '');
      bloki.push({ typ: 'tabela', nazwa: 'Zadania osób', pusto: 'Brak zadań z osobą w tym okresie.',
        kolumny: [{ nazwa: 'Osoba' }, { nazwa: 'Dział' }, { nazwa: 'Numer' }, { nazwa: 'Zadanie' }, { nazwa: 'Termin' }, { nazwa: 'Wykonano' },
          { nazwa: 'W terminie' }, { nazwa: 'Stan' }],
        wiersze: zadaniaOsob.flatMap(o => (o.zadania || []).map(z => [o.osoba, o.dzial || '', z.numer || '', z.tytul || '', czas(z.termin), czas(z.wykonano),
          z.ocena === true ? 'tak' : z.ocena === false ? 'nie' : '', STAN_ZADANIA[z.stan] || z.stan])) });
    }
    return { tytul: `Wyniki — ${(okno && okno.nazwa) || ''}`.replace(/ — $/, ''), podtytul: P().podpis('Panel Zarządczy GK', kiedy), bloki };
  }

  // ------------------------------------------------------------ RCP: dni z serwera (godziny jako liczby — płace liczą w arkuszu)
  const godzinyZMin = m => (typeof m === 'number' && isFinite(m) ? Math.round(m / 60 * 100) / 100 : '');
  const STATUS_RCP = { zatwierdzony: 'Zatwierdzony', w_pracy: 'W pracy', uwagi: 'Z uwagami', do_zatwierdzenia: 'Do zatwierdzenia', nieobecnosc: 'Nieobecność' };
  /* dni — surowe dni z GET /api/v1/panel/rcp/dni; widoczne — wiersze W.rcpWiersze (filtr i szukaj jak na ekranie; ta sama kolejność). */
  /* 14.12 (właściciel, jak iMAG): nadgodziny 50 % = wpisane ręcznie przy dniu, 100 % = sobota (w dół do pełnej godziny), niedziela,
     święto, dzień wolny firmy — pola serwera n50_min / n100_min; starszy serwer bez nich — dawne pola silnika. */
  const n50 = d => (typeof d.n50_min === 'number' ? d.n50_min : (d.nad50_min || 0));
  const n100 = d => (typeof d.n100_min === 'number' ? d.n100_min : (d.nad100_min || 0));
  function dokumentRcpDni(dni, widoczne, o) {
    const opcje = o || {};
    const wgKlucza = new Map((dni || []).map(d => [`${d.pracownik}|${d.dzien}`, d]));
    const wiersze = (widoczne || []).map(w => {
      const d = wgKlucza.get(w.klucz) || {};
      // 12.12: nieobecność z „Urlopów” — w uwagach „Urlop: L4”; wiersz samej nieobecności bez czasu pracy.
      const uwagi = (w.uwagi || []).concat(w.nieobecnosc ? [w.nieobecnosc + (w.nieobecnoscOpis && w.nieobecnoscOpis.toLowerCase() !== w.nieobecnosc.toLowerCase() ? ': ' + w.nieobecnoscOpis : '')] : []);
      return [w.dzien, w.nazwa, w.zmiana, w.godziny, godzinyZMin(d.czas_pracy_min), w.spoznienie || '', godzinyZMin(n50(d)) || '',
        godzinyZMin(n100(d)) || '', godzinyZMin(d.godziny_nocne_min || 0) || '',
        (STATUS_RCP[w.status] || w.status) + (w.zatwierdzil ? ` (${w.zatwierdzil})` : ''), uwagi.join(', ')];
    });
    const kol = [{ nazwa: 'Dzień', typ: 'data' }, { nazwa: 'Osoba' }, { nazwa: 'Zmiana' }, { nazwa: 'Odbicia' }, { nazwa: 'Czas pracy (h)', typ: 'liczba' },
      { nazwa: 'Spóźnienie (min)', typ: 'liczba' }, { nazwa: 'Nadgodziny 50% (h)', typ: 'liczba' }, { nazwa: 'Nadgodziny 100% (h)', typ: 'liczba' },
      { nazwa: 'Godziny nocne (h)', typ: 'liczba' }, { nazwa: 'Stan' }, { nazwa: 'Uwagi' }];
    const okres = opcje.od && opcje.do ? `${P().dataPl(opcje.od)}–${P().dataPl(opcje.do)}` : '';
    return { tytul: `RCP — godziny pracy${okres ? ' · ' + okres : ''}`,
             podtytul: P().podpis(['Panel Zarządczy GK', opcje.filtr ? `filtr: ${opcje.filtr}` : '', opcje.szukaj ? `szukaj: ${opcje.szukaj}` : ''].filter(Boolean).join(' · '), opcje.kiedy),
             bloki: [{ typ: 'tabela', nazwa: 'RCP', kolumny: kol, wiersze, pusto: 'Brak dni w tym filtrze.' }] };
  }

  /* RCP komplet (12.12): zestawienie okresu na osobę — z = wynik PanelWidok.rcpPodsumowanie (te same liczby co na ekranie); godziny jako
     liczby, zera puste, ostatni wiersz „Razem”. */
  function dokumentRcpZestawienia(z, o) {
    const opcje = o || {};
    const n = v => v || '';
    const wiersz = (nazwa, x) => [nazwa, n(x.dni), n(x.nieobecnosci), godzinyZMin(x.czasMin || 0), n(x.spoznien), n(x.spoznienieMin), n(godzinyZMin(typeof x.n50Min === 'number' ? x.n50Min : (x.ponadMin || 0))),
      n(godzinyZMin(typeof x.n100Min === 'number' ? x.n100Min : (x.wolneMin || 0))), n(godzinyZMin(x.nocneMin || 0)), n(x.zatwierdzone), n(x.doZatwierdzenia), n(x.zUwagami), n(x.brakOdbic)];
    const osoby = (z && z.osoby) || [];
    const wiersze = osoby.map(x => wiersz(x.nazwa, x));
    if (osoby.length) wiersze.push(wiersz('Razem', (z && z.razem) || {}));
    const kol = [{ nazwa: 'Osoba' }, { nazwa: 'Dni pracy', typ: 'liczba' }, { nazwa: 'Nieobecności (dni)', typ: 'liczba' }, { nazwa: 'Czas pracy (h)', typ: 'liczba' }, { nazwa: 'Spóźnienia', typ: 'liczba' },
      { nazwa: 'Spóźnienia (min)', typ: 'liczba' }, { nazwa: 'Nadgodziny 50% (h)', typ: 'liczba' }, { nazwa: 'Nadgodziny 100% (h)', typ: 'liczba' },
      { nazwa: 'Godziny nocne (h)', typ: 'liczba' }, { nazwa: 'Dni zatwierdzone', typ: 'liczba' }, { nazwa: 'Dni do zatwierdzenia', typ: 'liczba' },
      { nazwa: 'w tym z uwagami', typ: 'liczba' }, { nazwa: 'Brak odbić w grafiku', typ: 'liczba' }];
    const okres = opcje.od && opcje.do ? `${P().dataPl(opcje.od)}–${P().dataPl(opcje.do)}` : '';
    return { tytul: `RCP — zestawienie godzin${okres ? ' · ' + okres : ''}`, poziomo: true,
             podtytul: P().podpis(['Panel Zarządczy GK', opcje.szukaj ? `szukaj: ${opcje.szukaj}` : ''].filter(Boolean).join(' · '), opcje.kiedy),
             bloki: [{ typ: 'tabela', nazwa: 'RCP zestawienie', kolumny: kol, wiersze, pusto: 'Brak odbić w tym okresie.' }] };
  }

  // ------------------------------------------------------------ Raporty zmian: zestawienie + szczegóły każdej zmiany
  const minuty = m => (+m > 0 ? `${Math.round(+m)} min` : '< 1 min');
  /* okres — opis okresu z ekranu („wczoraj i dziś”, „01.12.2026–10.12.2026”; audyt 11.12), bez niego jak dawniej „ostatnie dwa dni”. */
  function dokumentRaportow(lista, slowniki, kiedy, okres) {
    const maszyny = (slowniki && slowniki.maszyny) || {};
    const nazwaMaszyny = k => ((maszyny[k] || {}).nazwa || k);
    const r = lista || [];
    const zestawienie = {
      typ: 'tabela', nazwa: 'Raporty zmian', pokazNazwe: false, pusto: okres ? 'Brak raportów w tym okresie.' : 'Brak raportów z ostatnich dwóch dni.',
      kolumny: [{ nazwa: 'Zmiana' }, { nazwa: 'Linia' }, { nazwa: 'Lider' }, { nazwa: 'Obsada' }, { nazwa: 'Zadanie cykliczne' }, { nazwa: 'Awarie', typ: 'liczba' },
        { nazwa: 'Przestój (min)', typ: 'liczba' }, { nazwa: 'Próby (braki)' }, { nazwa: 'BHP', typ: 'liczba' }, { nazwa: 'Zamknięta' }],
      wiersze: r.map(x => [x.zmianaOpis, x.liniaNazwa || '', x.lider || '', x.obsada ? `${x.obsada.obecna ?? '—'} z ${x.obsada.planowana ?? '—'}` : '',
        x.checklista && x.checklista.wszystkie !== null ? `${x.checklista.zrobione}/${x.checklista.wszystkie}${x.checklista.opoznione ? `, po czasie ${x.checklista.opoznione}` : ''}` : '',
        x.awarie || 0, x.awarie ? Math.round(+x.przestojMin || 0) : '', x.proby && x.proby.liczba ? `${x.proby.braki}/${x.proby.sprawdzone}` : '', x.bhp || '',
        x.czas ? P().dataCzasPl(x.czas) : '']),
    };
    const bloki = [zestawienie];
    for (const x of r) {
      bloki.push({ typ: 'naglowek', tekst: [x.zmianaOpis, x.liniaNazwa, x.lider].filter(Boolean).join(' · ') });
      const linie = [];
      if (x.obsada) linie.push(`Obsada: ${x.obsada.obecna ?? '—'} z ${x.obsada.planowana ?? '—'}`);
      linie.push(`Zadanie cykliczne: ${x.checklista && x.checklista.wszystkie !== null ? `${x.checklista.zrobione}/${x.checklista.wszystkie}, opóźnione: ${x.checklista.opoznione}, pominięte: ${x.checklista.pominiete}` : '—'}`);
      linie.push(`Próby: ${x.proby && x.proby.liczba ? `${x.proby.liczba}, sprawdzone ${x.proby.sprawdzone}, braki ${x.proby.braki}` : 'brak'}`);
      if (x.bhp) linie.push(`BHP: ${x.bhp}`);
      if (x.czas) linie.push(`Zamknięta: ${P().dataCzasPl(x.czas)}`);
      bloki.push({ typ: 'akapit', tekst: linie.join('\n') });
      bloki.push((x.awarieLista || []).length
        ? { typ: 'lista', pozycje: x.awarieLista.map(a => `Awaria: ${nazwaMaszyny(a.maszyna)} · ${minuty(a.przestojMin)}${a.numer ? ` (${a.numer})` : ''}`) }
        : { typ: 'akapit', tekst: 'Awarie: brak' });
      if (x.uwagi) bloki.push({ typ: 'akapit', tekst: `Uwagi lidera: ${x.uwagi}` });
    }
    return { tytul: 'Raporty zmian', podtytul: P().podpis(`Panel Zarządczy GK · ${okres || 'ostatnie dwa dni'}`, kiedy), poziomo: true, bloki };
  }

  const PanelPliki = { dzienZakladu, dokumentWynikow, dokumentRcpDni, dokumentRcpZestawienia, dokumentRaportow };
  global.PanelPliki = PanelPliki;
  if (typeof module !== 'undefined' && module.exports) module.exports = PanelPliki;
})(typeof window !== 'undefined' ? window : globalThis);
