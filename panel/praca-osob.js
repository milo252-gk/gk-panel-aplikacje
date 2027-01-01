/* GK Produkcja — KPI → „Praca osób” (właściciel 1.01.2027): „lepsze raporty, żebym mógł ocenić, jak poszczególne osoby pracowały na
   aplikacjach w danym miesiącu”. Liczy serwer (GET /api/v1/panel/praca-osob, panel/serwer/praca_osob.py) — tu tylko co i jak pokazać:
   czyste funkcje (HTML i dokument do Excela/PDF z tych samych danych), testowane w widok-testy.js. Filtry i pobieranie: wyniki-widok.js.
     PanelPraca.lista(dane, sort)           → { osoby, bezPracy } — posortowane; osoby bez śladu pracy osobno (krótka lista pod tabelą)
     PanelPraca.ekranOsob(dane, stan)       → HTML: kafelki, tabela osób, „Nikt nie zrobił”
     PanelPraca.ekranOsoby(dane, id, stan)  → HTML: jedna osoba z dowodami (zadania z datami, „Nie mogę”, raporty, czas pracy…)
     PanelPraca.ekranCzasu(dane, stan)      → HTML: czas pracy z RCP, te same osoby i filtry
     PanelPraca.dokument(dane, opcje)       → dokument GKPliki (arkusze: Osoby, Zadania, Nikt nie zrobił…) */
(function (global) {
  'use strict';
  const H = () => global.Hala;
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const PIERWSZE = 20;
  const STANY = { niezrobione: 'Niezrobione', po_terminie: 'Po terminie', nie_moge: '„Nie mogę”', w_toku: 'W toku', nieoceniane: 'Bez oceny', w_terminie: 'W terminie' };
  const SORTOWANIE = [['niezrobione', 'Najwięcej niezrobionych'], ['po_terminie', 'Najwięcej po terminie'], ['proc', 'Najmniej w terminie (%)'],
    ['zadane', 'Najwięcej zadań'], ['nazwa', 'Alfabetycznie']];

  const proc = v => (v === null || v === undefined ? '—' : `${v} %`);
  const dni = n => `${n} ${n === 1 ? 'dzień' : 'dni'}`;
  const kiedy = t => (t ? H().dataGodzina(t) : '—');
  const dzienPl = t => (t ? String(t).slice(0, 10).split('-').reverse().join('.') : '—');
  const zmianaPl = id => { const [d, nr] = String(id || '').split('/'); return d ? `${dzienPl(d)}${nr ? `, zmiana ${nr}` : ''}` : '—'; };
  function godziny(min) {
    const m = Math.round(Number(min) || 0);
    return m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
  }
  const czasMs = ms => (ms === null || ms === undefined ? '—' : godziny(ms / 60000));

  /* Czy po osobie jest jakikolwiek ślad w okresie. Bez śladu — nie wiersz samych zer w tabeli, tylko nazwisko w liście pod nią. */
  const maSlad = o => !!(o.zadania.zadane || o.nie_moge || o.raporty.zmiany || o.awarie.przyjete || o.awarie.naprawy || o.proby.liczba
    || (o.rcp && (o.rcp.spoznienia || o.rcp.brak_odbic || o.rcp.bez_wyjscia)));
  const PORZADEK = {
    niezrobione: (a, b) => b.zadania.niezrobione - a.zadania.niezrobione || b.zadania.po_terminie - a.zadania.po_terminie,
    po_terminie: (a, b) => b.zadania.po_terminie - a.zadania.po_terminie || b.zadania.niezrobione - a.zadania.niezrobione,
    // Bez ocenionych zadań nie ma procentu — na koniec, nie na początek („0 %” to co innego niż „brak oceny”).
    proc: (a, b) => (a.zadania.proc === null ? 101 : a.zadania.proc) - (b.zadania.proc === null ? 101 : b.zadania.proc),
    zadane: (a, b) => b.zadania.zadane - a.zadania.zadane,
    nazwa: () => 0,
  };
  function lista(dane, sort) {
    const wszyscy = (dane && dane.osoby) || [];      // z serwera już alfabetycznie — sort() jest stabilny, więc remisy zostają A–Z
    return { osoby: wszyscy.filter(maSlad).sort(PORZADEK[sort] || PORZADEK.niezrobione), bezPracy: wszyscy.filter(o => !maSlad(o)) };
  }

  // ------------------------------------------------------------ klocki HTML (te same klasy co reszta KPI)
  const kafel = (etykieta, wartosc, podpis, klasa) => `<div class="gk-kafelek${klasa ? ' ' + klasa : ''}"><span class="etykieta">${esc(etykieta)}</span><b>${esc(wartosc)}</b>${podpis ? `<small>${esc(podpis)}</small>` : ''}</div>`;
  const kafelki = l => `<div class="gk-kafelki hala-kafelki praca-kafle">${l.filter(Boolean).join('')}</div>`;
  const czesc = (kod, tytul, tresc, dopisek) => `<section class="wyniki-czesc" data-czesc-wynikow="${kod}"><h3 class="wyniki-naglowek">${esc(tytul)}${dopisek ? ` <span class="slaby">${esc(dopisek)}</span>` : ''}</h3>${tresc}</section>`;
  const td = (et, v, klasa) => `<td data-et="${esc(et)}" class="${v === 0 || v === '' ? 'zero' : klasa || ''}">${esc(v)}</td>`;
  const link = o => `<button type="button" class="rcp-osoba-link" data-praca-osoba="${esc(o.id)}">${esc(o.nazwa)}</button>${o.aktywny ? '' : ' <span class="slaby">(konto wyłączone)</span>'}`;
  /* Tabela list (dowody): pierwsza kolumna pogrubiona, tekst do lewej; na telefonie wiersz = karta z nazwami kolumn. */
  function tabelaListy(naglowki, wiersze, klasa) {
    return `<div class="tabela-przewijana"><table class="tabela-osob tabela-wynikow praca-lista">
      <thead><tr>${naglowki.map(n => `<th>${esc(n)}</th>`).join('')}</tr></thead>
      <tbody>${wiersze.map(w => `<tr><td class="osoba">${esc(w[0])}</td>${w.slice(1).map((v, i) => `<td data-et="${esc(naglowki[i + 1])}" class="${v === '' || v === '—' ? 'zero' : (klasa && klasa(i + 1, v)) || ''}">${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  const klasaStanu = v => (v === STANY.niezrobione || v === STANY.po_terminie ? 'zle' : '');
  const wiecej = (ile, co) => `<p><button type="button" class="maly" data-praca-wiecej="${co}">Pokaż wszystkie (${ile})</button></p>`;

  const kafleZadan = (m, nikt) => [
      kafel('Zadania', m.zadane, m.w_toku ? `${m.w_toku} w toku` : '', m.zadane ? '' : 'zero'),
      kafel('W terminie', m.w_terminie, m.proc === null ? '' : proc(m.proc), m.w_terminie ? 'dobrze' : 'zero'),
      kafel('Po terminie', m.po_terminie, '', m.po_terminie ? 'pilne' : 'zero'),
      kafel('Niezrobione', m.niezrobione, '', m.niezrobione ? 'pilne' : 'zero'),
      m.nie_moge ? kafel('„Nie mogę”', m.nie_moge) : '',
      m.nieoceniane ? kafel('Bez oceny', m.nieoceniane) : '',
      nikt === null ? '' : kafel('Nikt nie zrobił', nikt, 'zadania działów', nikt ? 'pilne' : 'zero'),
    ];
  const jakLiczymy = zRcp => `<details class="wyniki-inne"><summary>Jak to liczymy</summary><ul class="praca-zasady">
      <li>Zadanie należy do okresu według terminu i jest zawsze tylko w jednej kolumnie, więc kolumny sumują się do liczby zadań.</li>
      <li>Niezrobione: przepadło, minął termin i nadal jest otwarte albo zamknięto je z niewykonanymi pozycjami.</li>
      <li>Bez oceny: zrobione bez terminu, zamknięte przez kierownika bez wykonania albo przepadło, gdy serwer nie działał.</li>
      <li>Procent w terminie liczymy tylko z zadań, które da się ocenić — tak samo jak w „Moje KPI”.</li>
      <li>Zadanie liczy się osobie, która je zrobiła, a niezrobione tej, która je wzięła albo dostała. Terminu w dniu urlopu nie liczymy osobie.</li>
      <li>Zadanie, którego nikt nie wziął, jest tylko na liście „Nikt nie zrobił”. Nie obciąża żadnej osoby.</li>
      <li>Dni w aplikacji: dni, w których osoba sama coś zapisała.${zRcp ? ' Spóźnienia pochodzą z RCP.' : ''}</li></ul></details>`;

  const wierszNikt = x => [`${x.numer ? x.numer + ' · ' : ''}${x.tytul}`, kiedy(x.termin), zmianaPl(x.zmiana), [x.dzial, x.linia].filter(Boolean).join(' · '), x.uwaga];

  // ------------------------------------------------------------ wszyscy
  function ekranOsob(dane, stan) {
    const s = stan || {}, l = lista(dane, s.sort), r = dane.razem, nikt = dane.nikt || [];
    const zRcp = l.osoby.some(o => o.rcp), zNieMoge = r.nie_moge > 0, zBez = r.nieoceniane > 0, zToku = r.w_toku > 0, zRaport = l.osoby.some(o => o.raporty.zmiany);
    const kol = ['Osoba', 'Stanowisko', 'Zadania', 'W terminie', '% w terminie', 'Po terminie', 'Niezrobione', zToku && 'W toku', zNieMoge && '„Nie mogę”', zBez && 'Bez oceny',
      zRaport && 'Zmiany bez raportu', zRcp && 'Spóźnienia', 'Dni w aplikacji'].filter(Boolean);
    const wiersz = o => {
      const z = o.zadania;
      return `<tr><td class="osoba">${link(o)}</td><td class="dzial">${esc(o.stanowisko)}</td>${td('Zadania', z.zadane)}${td('W terminie', z.w_terminie)}
        <td data-et="% w terminie" class="${z.proc === null ? 'zero' : 'praca-proc'}">${esc(proc(z.proc))}</td>${td('Po terminie', z.po_terminie, 'zle')}${td('Niezrobione', z.niezrobione, 'zle')}
        ${zToku ? td('W toku', z.w_toku) : ''}${zNieMoge ? td('„Nie mogę”', z.nie_moge) : ''}${zBez ? td('Bez oceny', z.nieoceniane) : ''}
        ${zRaport ? td('Zmiany bez raportu', o.raporty.zmiany ? (o.raporty.bez_raportu ? `${o.raporty.bez_raportu} z ${o.raporty.zmiany}` : 0) : '', 'zle') : ''}${zRcp ? td('Spóźnienia', o.rcp ? o.rcp.spoznienia : 0) : ''}${td('Dni w aplikacji', o.dni_w_aplikacji)}</tr>`;
    };
    let html = czesc('razem', 'Podsumowanie', kafelki(kafleZadan(r, nikt.length)) + jakLiczymy(zRcp));
    html += czesc('osoby', 'Osoby', (l.osoby.length
      ? `<p class="slaby okres-opis">Dotknij nazwiska, żeby zobaczyć zadania z datami.</p><div class="tabela-przewijana"><table class="tabela-osob tabela-wynikow praca-osoby"><thead><tr>${kol.map(k => `<th>${esc(k)}</th>`).join('')}</tr></thead><tbody>${l.osoby.map(wiersz).join('')}</tbody></table></div>`
      : '<p class="pusto">Nikt nie miał zadań w tym okresie.</p>')
      + (l.bezPracy.length ? `<details class="wyniki-inne" data-praca-otwarte="bez"${s.bezOtwarte ? ' open' : ''}><summary>Bez zadań w tym okresie (${l.bezPracy.length})</summary><ul>${l.bezPracy.map(o =>
        `<li><span>${link(o)}</span> <span class="slaby">${esc([o.stanowisko, o.urlop_dni ? `urlop ${dni(o.urlop_dni)}` : '', o.dni_w_aplikacji ? `w aplikacji ${dni(o.dni_w_aplikacji)}` : 'bez zapisów w aplikacji'].filter(Boolean).join(' · '))}</span></li>`).join('')}</ul></details>` : ''));
    const widac = s.wszystkieNikt ? nikt : nikt.slice(0, PIERWSZE);
    html += czesc('nikt', 'Nikt nie zrobił', nikt.length
      ? tabelaListy(['Zadanie', 'Termin', 'Zmiana', 'Dział', 'Uwagi'], widac.map(wierszNikt)) + (widac.length < nikt.length ? wiecej(nikt.length, 'nikt') : '')
      : '<p class="pusto">Brak takich zadań w tym okresie.</p>', nikt.length ? 'zadania działów, które nie obciążają żadnej osoby' : '');
    const dopiski = [dane.czeka ? `Zadania działów, których nikt jeszcze nie wziął, a termin nie minął: ${dane.czeka}.` : '',
      dane.automat ? `Zadania zamknięte bez osoby, na przykład automatycznie po wyjeździe trasy: ${dane.automat}.` : '',
      dane.usuniete_konta ? `Zadania osób, których konta usunięto: ${dane.usuniete_konta} (poza tabelą).` : ''].filter(Boolean);
    return html + (dopiski.length ? `<p class="slaby okres-opis">${esc(dopiski.join(' '))}</p>` : '');
  }

  // ------------------------------------------------------------ jedna osoba: liczby i dowody
  const uwagaZadania = z => [z.uwaga, z.zwrocone ? `zwrócone do poprawy${z.uwagi_zwrotu ? `: ${z.uwagi_zwrotu}` : ''}` : ''].filter(Boolean).join(' · ');
  const wierszZadania = z => [`${z.numer ? z.numer + ' · ' : ''}${z.tytul}`, STANY[z.stan] || z.stan, kiedy(z.termin), kiedy(z.wykonano), [z.dzial, z.linia].filter(Boolean).join(' · '), uwagaZadania(z)];
  const KOL_ZADAN = ['Zadanie', 'Stan', 'Termin', 'Wykonano', 'Dział', 'Uwagi'];
  function ekranOsoby(dane, id, stan) {
    const s = stan || {}, o = ((dane && dane.osoby) || []).find(x => x.id === id);
    const wroc = '<p><button type="button" class="maly" data-praca-wroc>Wszystkie osoby</button></p>';
    if (!o) return wroc + '<p class="pusto">Brak danych tej osoby w tym okresie.</p>';
    const d = (dane.szczegoly || {})[id] || {}, z = o.zadania, zad = d.zadania || [];
    const tylko = s.stanZadan && z[s.stanZadan] ? s.stanZadan : '';
    const wybrane = zad.filter(x => !tylko || x.stan === tylko), widac = s.wszystkieZadania ? wybrane : wybrane.slice(0, PIERWSZE);
    const chipy = zad.length ? `<div class="chipy" role="group" aria-label="Stan zadań"><button type="button" class="chip" data-praca-stan="" aria-pressed="${!tylko}">Wszystkie ${zad.length}</button>${Object.keys(STANY).filter(k => z[k]).map(k =>
      `<button type="button" class="chip" data-praca-stan="${k}" aria-pressed="${tylko === k}">${esc(STANY[k])} ${z[k]}</button>`).join('')}</div>` : '';
    const opis = [o.stanowisko, o.aktywny ? '' : 'konto wyłączone', o.urlop_dni ? `urlop ${dni(o.urlop_dni)}` : ''].filter(Boolean).join(' · ');
    let html = wroc + czesc('razem', o.nazwa, kafelki(kafleZadan(z, null).concat([
      kafel('Dni w aplikacji', o.dni_w_aplikacji, o.ostatnio ? `ostatnio ${kiedy(o.ostatnio)}` : '', o.dni_w_aplikacji ? '' : 'zero'),
      z.zwrocone ? kafel('Zwrócone do poprawy', z.zwrocone) : '',
      o.raporty.zmiany ? kafel('Zmiany bez raportu', o.raporty.bez_raportu, `z ${o.raporty.zmiany} prowadzonych`, o.raporty.bez_raportu ? 'pilne' : 'zero') : '',
      o.awarie.przyjete || o.awarie.naprawy ? kafel('Naprawy', o.awarie.naprawy, `przyjęcie średnio ${czasMs(o.awarie.reakcjaMs)}, naprawa ${czasMs(o.awarie.naprawaMs)}`) : '',
      o.proby.liczba ? kafel('Próby jakości', o.proby.liczba, `sprawdzone ${o.proby.sprawdzone} szt., braki ${o.proby.braki}`) : '',
      o.rcp && o.rcp.dni ? kafel('Czas pracy', godziny(o.rcp.czas_min), dni(o.rcp.dni)) : '',
      o.rcp && o.rcp.dni ? kafel('Spóźnienia', o.rcp.spoznienia, o.rcp.spoznienia ? `razem ${godziny(o.rcp.spoznienia_min)}` : '', o.rcp.spoznienia ? 'pilne' : 'zero') : '',
    ])) + jakLiczymy(!!o.rcp), opis);
    html += czesc('zadania', 'Zadania', zad.length ? chipy + tabelaListy(KOL_ZADAN, widac.map(wierszZadania), (i, v) => (i === 1 ? klasaStanu(v) : ''))
      + (widac.length < wybrane.length ? wiecej(wybrane.length, 'zadania') : '') : '<p class="pusto">Brak zadań w tym okresie.</p>');
    const dodaj = (kod, tytul, l, kol, wiersz, dopisek) => { if (l && l.length) html += czesc(kod, tytul, tabelaListy(kol, l.map(wiersz)), dopisek || ''); };
    dodaj('czesci', 'Części zadań rozdzielonych', d.czesci, KOL_ZADAN, wierszZadania, 'nie wchodzą do liczb wyżej, liczy się całe zadanie');
    dodaj('urlop', 'Zadania z terminem w czasie urlopu', d.urlop_zadania, KOL_ZADAN, wierszZadania, 'nie wchodzą do liczb wyżej');
    dodaj('nie-moge', '„Nie mogę”', d.nie_moge, ['Zadanie', 'Kiedy', 'Powód', 'Opis'], x => [`${x.numer ? x.numer + ' · ' : ''}${x.tytul || ''}`, kiedy(x.czas), x.rodzaj_nazwa || '', x.opis || ''], 'każde zgłoszenie, także gdy zadanie potem zrobiono');
    dodaj('raporty', 'Raporty zmian', d.raporty, ['Zmiana', 'Linia', 'Raport', 'Wysłano'], x => [zmianaPl(x.zmiana), x.linia || '', x.wyslany ? 'wysłany' : 'brak raportu', kiedy(x.wyslano)]);
    dodaj('awarie', 'Awarie', d.awarie, ['Awaria', 'Maszyna', 'Zgłoszona', 'Przyjęta', 'Zakończona'], x => [`${x.numer ? x.numer + ' · ' : ''}${x.opis}`, x.maszyna, kiedy(x.zgloszona), kiedy(x.przyjeta), kiedy(x.zakonczona)]);
    dodaj('proby', 'Próby jakości', d.proby, ['Wyrób', 'Kiedy', 'Sprawdzone', 'Braki'], x => [x.wyrob || '—', kiedy(x.czas), x.sprawdzone === null || x.sprawdzone === undefined ? '' : x.sprawdzone, x.braki || 0]);
    dodaj('rcp', 'Czas pracy: dni do sprawdzenia', d.rcp, KOL_DNI, wierszDnia, 'spóźnienia, nadgodziny i braki odbić');
    return html;
  }
  const KOL_DNI = ['Dzień', 'Zmiana', 'Czas pracy', 'Spóźnienie', 'Nadgodziny', 'Uwagi'];
  const wierszDnia = x => [dzienPl(x.dzien), x.zmiana || '', x.czas_min ? godziny(x.czas_min) : '', x.spoznienie_min ? godziny(x.spoznienie_min) : '', x.nadgodziny_min ? godziny(x.nadgodziny_min) : '', (x.uwagi || []).join(', ')];

  // ------------------------------------------------------------ czas pracy (RCP): te same osoby i filtry
  function ekranCzasu(dane) {
    const osoby = ((dane && dane.osoby) || []).filter(o => o.rcp && (o.rcp.dni || o.rcp.brak_odbic));
    if (!((dane && dane.osoby) || []).some(o => o.rcp)) return '<p class="pusto">Brak danych czasu pracy z RCP.</p>';
    const r = osoby.reduce((s, o) => { for (const k of Object.keys(s)) s[k] += o.rcp[k] || 0; return s; }, { dni: 0, czas_min: 0, spoznienia: 0, spoznienia_min: 0, nadgodziny_min: 0, bez_wyjscia: 0, brak_odbic: 0, niezatwierdzone: 0 });
    return czesc('razem', 'Podsumowanie', kafelki([
      kafel('Dni pracy', r.dni, godziny(r.czas_min), r.dni ? '' : 'zero'),
      kafel('Spóźnienia', r.spoznienia, r.spoznienia ? `razem ${godziny(r.spoznienia_min)}` : '', r.spoznienia ? 'pilne' : 'zero'),
      kafel('Nadgodziny', godziny(r.nadgodziny_min), '', r.nadgodziny_min ? '' : 'zero'),
      kafel('Bez odbicia wyjścia', r.bez_wyjscia, '', r.bez_wyjscia ? 'pilne' : 'zero'),
      kafel('Brak odbić w grafiku', r.brak_odbic, '', r.brak_odbic ? 'pilne' : 'zero'),
      kafel('Niezatwierdzone dni', r.niezatwierdzone, '', r.niezatwierdzone ? 'pilne' : 'zero'),
    ])) + czesc('osoby', 'Osoby', osoby.length ? `<div class="tabela-przewijana"><table class="tabela-osob tabela-wynikow praca-osoby"><thead><tr>${['Osoba', 'Stanowisko', 'Dni pracy', 'Czas pracy', 'Spóźnienia', 'Czas spóźnień', 'Nadgodziny', 'Bez wyjścia', 'Brak odbić'].map(k => `<th>${k}</th>`).join('')}</tr></thead>
      <tbody>${osoby.map(o => `<tr><td class="osoba">${link(o)}</td><td class="dzial">${esc(o.stanowisko)}</td>${td('Dni pracy', o.rcp.dni)}${td('Czas pracy', o.rcp.czas_min ? godziny(o.rcp.czas_min) : 0)}${td('Spóźnienia', o.rcp.spoznienia, 'zle')}${td('Czas spóźnień', o.rcp.spoznienia_min ? godziny(o.rcp.spoznienia_min) : 0)}${td('Nadgodziny', o.rcp.nadgodziny_min ? godziny(o.rcp.nadgodziny_min) : 0)}${td('Bez wyjścia', o.rcp.bez_wyjscia, 'zle')}${td('Brak odbić', o.rcp.brak_odbic, 'zle')}</tr>`).join('')}</tbody></table></div>`
      : '<p class="pusto">Brak dni pracy w tym okresie.</p>', 'dotknij nazwiska, żeby zobaczyć dni');
  }

  // ------------------------------------------------------------ Excel, PDF, CSV — ta sama treść co ekran po filtrach
  /* opcje: { okres: „listopad 2026”, filtr: „Dział: …”, sort, osoba, format, kiedy }. PDF jest do czytania, więc przy wszystkich osobach ma tylko
     zadania do rozmowy (niezrobione, po terminie, „Nie mogę”); Excel ma wszystkie. CSV to jedna tabela: osoby albo zadania wybranej osoby. */
  // gk-pliki czyta godzinę z tekstu tak, jak jest zapisana (bez strefy), a serwer podaje UTC — do pliku idzie czas zakładu, jak na ekranie.
  const chwila = t => { if (!t) return ''; const l = H().lokalny(Date.parse(t)), d2 = n => String(n).padStart(2, '0'); return `${l.rok}-${d2(l.miesiac)}-${d2(l.dzien)} ${d2(l.godz)}:${d2(l.min)}`; };
  const h2 = min => Math.round((Number(min) || 0) / 60 * 100) / 100;
  function dokument(dane, opcje) {
    const o = opcje || {}, G = global.GKPliki, l = lista(dane, o.sort), osoby = o.osoba ? (dane.osoby || []).filter(x => x.id === o.osoba) : l.osoby.concat(l.bezPracy);
    const sz = dane.szczegoly || {}, zRcp = osoby.some(x => x.rcp), liczba = nazwa => ({ nazwa, typ: 'liczba' }), czas = nazwa => ({ nazwa, typ: 'dataczas' });
    const bloki = [{ typ: 'tabela', nazwa: 'Osoby', pusto: 'Brak osób w tym filtrze.',
      kolumny: [{ nazwa: 'Osoba' }, { nazwa: 'Stanowisko' }, liczba('Zadania'), liczba('W terminie'), { nazwa: '% w terminie', typ: 'procent' }, liczba('Po terminie'), liczba('Niezrobione'), liczba('W toku'),
        liczba('Nie mogę'), liczba('Bez oceny'), liczba('Zwrócone'), liczba('Zmiany prowadzone'), liczba('Bez raportu'), liczba('Naprawy'), liczba('Próby'), liczba('Dni urlopu'), liczba('Dni w aplikacji')]
        .concat(zRcp ? [liczba('Dni pracy'), liczba('Czas pracy (h)'), liczba('Spóźnienia'), liczba('Spóźnienia (min)'), liczba('Nadgodziny (h)'), liczba('Bez wyjścia'), liczba('Brak odbić')] : []),
      wiersze: osoby.map(x => [x.nazwa, x.stanowisko, x.zadania.zadane, x.zadania.w_terminie, x.zadania.proc === null ? '' : x.zadania.proc, x.zadania.po_terminie, x.zadania.niezrobione, x.zadania.w_toku,
        x.zadania.nie_moge, x.zadania.nieoceniane, x.zadania.zwrocone, x.raporty.zmiany, x.raporty.bez_raportu, x.awarie.naprawy, x.proby.liczba, x.urlop_dni, x.dni_w_aplikacji]
        .concat(zRcp ? (x.rcp ? [x.rcp.dni, h2(x.rcp.czas_min), x.rcp.spoznienia, x.rcp.spoznienia_min, h2(x.rcp.nadgodziny_min), x.rcp.bez_wyjscia, x.rcp.brak_odbic] : ['', '', '', '', '', '', '']) : [])) }];
    const zPdf = o.format === 'pdf' && !o.osoba, doRozmowy = z => ['niezrobione', 'po_terminie', 'nie_moge'].includes(z.stan);
    const zbierz = (pole, wiersz, filtr) => osoby.flatMap(x => ((sz[x.id] || {})[pole] || []).filter(filtr || (() => true)).map(z => [x.nazwa].concat(wiersz(z))));
    bloki.push({ typ: 'tabela', nazwa: zPdf ? 'Zadania niezrobione, po terminie i „Nie mogę”' : 'Zadania', pusto: 'Brak zadań w tym filtrze.',
      kolumny: [{ nazwa: 'Osoba' }, { nazwa: 'Numer' }, { nazwa: 'Zadanie' }, { nazwa: 'Dział' }, { nazwa: 'Linia' }, { nazwa: 'Stan' }, czas('Termin'), czas('Wykonano'), { nazwa: 'Uwagi' }],
      wiersze: zbierz('zadania', z => [z.numer, z.tytul, z.dzial, z.linia, STANY[z.stan] || z.stan, chwila(z.termin), chwila(z.wykonano), uwagaZadania(z)], zPdf ? doRozmowy : null) });
    if (!o.osoba) bloki.push({ typ: 'tabela', nazwa: 'Nikt nie zrobił', pusto: 'Brak takich zadań.',
      kolumny: [{ nazwa: 'Numer' }, { nazwa: 'Zadanie' }, { nazwa: 'Dział' }, { nazwa: 'Linia' }, czas('Termin'), { nazwa: 'Zmiana' }, { nazwa: 'Uwagi' }],
      wiersze: (dane.nikt || []).map(z => [z.numer, z.tytul, z.dzial, z.linia, chwila(z.termin), zmianaPl(z.zmiana), z.uwaga]) });
    const dodaj = (nazwa, kolumny, wiersze) => { if (wiersze.length) bloki.push({ typ: 'tabela', nazwa, kolumny, wiersze }); };
    dodaj('Nie mogę', [{ nazwa: 'Osoba' }, czas('Kiedy'), { nazwa: 'Numer' }, { nazwa: 'Zadanie' }, { nazwa: 'Powód' }, { nazwa: 'Opis' }], zbierz('nie_moge', x => [chwila(x.czas), x.numer || '', x.tytul || '', x.rodzaj_nazwa || '', x.opis || '']));
    dodaj('Zmiany bez raportu', [{ nazwa: 'Osoba' }, { nazwa: 'Zmiana' }, { nazwa: 'Linia' }], zbierz('raporty', x => [zmianaPl(x.zmiana), x.linia || ''], x => !x.wyslany));
    dodaj('Czas pracy', [{ nazwa: 'Osoba' }, { nazwa: 'Dzień', typ: 'data' }, { nazwa: 'Zmiana' }, liczba('Czas pracy (h)'), liczba('Spóźnienie (min)'), liczba('Nadgodziny (h)'), { nazwa: 'Uwagi' }],
      zbierz('rcp', x => [x.dzien, x.zmiana || '', h2(x.czas_min), x.spoznienie_min, h2(x.nadgodziny_min), (x.uwagi || []).join(', ')]));
    const nazwa = o.osoba && osoby[0] ? osoby[0].nazwa : '';
    return { tytul: `Praca osób — ${[nazwa, o.okres].filter(Boolean).join(', ')}`, podtytul: G.podpis(['GK Produkcja', o.filtr].filter(Boolean).join(' · '), o.kiedy), poziomo: true,
      bloki: o.format === 'csv' && o.osoba ? [bloki[1]] : bloki };
  }

  const api = { STANY, SORTOWANIE, PIERWSZE, lista, maSlad, ekranOsob, ekranOsoby, ekranCzasu, dokument, godziny, zmianaPl };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.PanelPraca = api;
})(typeof window !== 'undefined' ? window : globalThis);
