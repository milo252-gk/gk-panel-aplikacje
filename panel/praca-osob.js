/* GK Produkcja — KPI → „Praca osób” (właściciel 1.01.2027): „lepsze raporty, żebym mógł ocenić, jak poszczególne osoby pracowały na
   aplikacjach w danym miesiącu”. Liczy serwer (GET /api/v1/panel/praca-osob, panel/serwer/praca_osob.py) — tu tylko co i jak pokazać:
   czyste funkcje (HTML i dokument do Excela/PDF z tych samych danych), testowane w widok-testy.js. Filtry i pobieranie: wyniki-widok.js.
     PanelPraca.lista(dane, sort)           → { osoby, bezPracy } — posortowane; osoby bez śladu pracy osobno (krótka lista pod tabelą)
     PanelPraca.ekranOsob(dane, stan)       → HTML: kafelki, lista po kliknięciu liczby, tabela osób, „Nikt nie zrobił”
     PanelPraca.ekranOsoby(dane, id, stan)  → HTML: jedna osoba: dzień po dniu, każda pozycja i każde zadanie, „Nie mogę”, raporty…
   Pozycje zadań cyklicznych i zadania mają OSOBNE liczby (właściciel 1.01.2027). Każda liczba jest przyciskiem: data-praca-lista="pozycje|zadania:stan"
   otwiera dokładnie te pozycje albo zadania. Stan ekranu: { sort, lista, dzien, wszystkieLista, wszystkieNikt, bezOtwarte }.
     PanelPraca.ekranCzasu(dane, stan)      → HTML: czas pracy z RCP, te same osoby i filtry
     PanelPraca.dokument(dane, opcje)       → dokument GKPliki (arkusze: Osoby, Zadania, Nikt nie zrobił…) */
(function (global) {
  'use strict';
  const H = () => global.Hala;
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const PIERWSZE = 20;
  const STANY = { niezrobione: 'Niezrobione', po_terminie: 'Po terminie', nie_moge: '„Nie mogę”', w_toku: 'W toku', nieoceniane: 'Bez oceny', w_terminie: 'W terminie' };
  const STANY_POZYCJI = { niezrobione: 'Niezrobione', po_terminie: 'Po terminie', pominiete: 'Pominięte', nie_moge: '„Nie mogę”', w_toku: 'W toku', nieoceniane: 'Bez oceny', w_terminie: 'W terminie' };
  const NAZWY = { pozycje: STANY_POZYCJI, zadania: STANY };
  const PUSTE_POZYCJE = { wszystkie: 0, zrobione: 0, zwrocone: 0, proc: null };
  const pozycjeOsoby = o => o.pozycje || PUSTE_POZYCJE;
  const SORTOWANIE = [['niezrobione', 'Najwięcej niezrobionych'], ['po_terminie', 'Najwięcej po terminie'], ['proc', 'Najmniej w terminie (%)'],
    ['zadane', 'Najwięcej pracy'], ['nazwa', 'Alfabetycznie']];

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
  const maSlad = o => !!(o.zadania.zadane || pozycjeOsoby(o).wszystkie || o.nie_moge || o.raporty.zmiany || o.awarie.przyjete || o.awarie.naprawy || o.proby.liczba
    || (o.rcp && (o.rcp.spoznienia || o.rcp.brak_odbic || o.rcp.bez_wyjscia)));
  const suma = (o, k) => (o.zadania[k] || 0) + (pozycjeOsoby(o)[k] || 0);
  // Procent do sortowania: z pozycji, a gdy osoba ich nie ma — z zadań. Bez oceny na koniec („0 %” to co innego niż „brak oceny”).
  const procSort = o => { const p = pozycjeOsoby(o).proc, z = o.zadania.proc, l = [p, z].filter(v => v !== null && v !== undefined); return l.length ? Math.min(...l) : 101; };
  const PORZADEK = {
    niezrobione: (a, b) => suma(b, 'niezrobione') - suma(a, 'niezrobione') || suma(b, 'po_terminie') - suma(a, 'po_terminie'),
    po_terminie: (a, b) => suma(b, 'po_terminie') - suma(a, 'po_terminie') || suma(b, 'niezrobione') - suma(a, 'niezrobione'),
    proc: (a, b) => procSort(a) - procSort(b),
    zadane: (a, b) => pozycjeOsoby(b).wszystkie + b.zadania.zadane - pozycjeOsoby(a).wszystkie - a.zadania.zadane,
    nazwa: () => 0,
  };
  function lista(dane, sort) {
    const wszyscy = (dane && dane.osoby) || [];      // z serwera już alfabetycznie — sort() jest stabilny, więc remisy zostają A–Z
    return { osoby: wszyscy.filter(maSlad).sort(PORZADEK[sort] || PORZADEK.niezrobione), bezPracy: wszyscy.filter(o => !maSlad(o)) };
  }

  // ------------------------------------------------------------ klocki HTML (te same klasy co reszta KPI)
  const kafel = (etykieta, wartosc, podpis, klasa) => `<div class="gk-kafelek${klasa ? ' ' + klasa : ''}"><span class="etykieta">${esc(etykieta)}</span><b>${esc(wartosc)}</b>${podpis ? `<small>${esc(podpis)}</small>` : ''}</div>`;
  const kafelki = (l, klasa) => `<div class="gk-kafelki hala-kafelki praca-kafle${klasa ? ' ' + klasa : ''}">${l.filter(Boolean).join('')}</div>`;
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

  /* Liczba, która otwiera swoją listę. Zero nie otwiera niczego, więc nie jest przyciskiem. */
  const kafelListy = (etykieta, wartosc, podpis, klasa, kod, s) => `<button type="button" class="gk-kafelek praca-kafel${klasa ? ' ' + klasa : ''}" data-praca-lista="${kod}" aria-pressed="${s.lista === kod}"><span class="etykieta">${esc(etykieta)}</span><b>${esc(wartosc)}</b><small>${esc(podpis || '')}</small></button>`;
  const zlozKafle = (co, m, s, pierwszy) => {
    const k = (stan, klasa, podpis) => (m[stan] ? kafelListy(NAZWY[co][stan], m[stan], podpis || '', klasa, `${co}:${stan}`, s) : kafel(NAZWY[co][stan], 0, '', 'zero'));
    return [pierwszy, k('w_terminie', 'dobrze', m.proc === null || m.proc === undefined ? '' : proc(m.proc)), k('po_terminie', 'pilne'), co === 'pozycje' ? k('pominiete', '', 'z podanym powodem') : '', k('niezrobione', 'pilne'),
      m.nie_moge ? k('nie_moge', '') : '', m.w_toku ? k('w_toku', '', 'termin nie minął') : '', m.nieoceniane ? k('nieoceniane', '') : ''];
  };
  const zrobioneZadania = m => m.w_terminie + m.po_terminie;
  const zZ = (a, b) => `${a} z ${b}`;
  const kaflePozycji = (m, s) => zlozKafle('pozycje', m, s, m.wszystkie ? kafelListy('Zrobione pozycje', zZ(m.zrobione, m.wszystkie), 'zobacz wszystkie', '', 'pozycje:', s) : kafel('Zrobione pozycje', 0, '', 'zero'));
  const kafleZadan = (m, s, nikt) => zlozKafle('zadania', m, s, m.zadane ? kafelListy('Zrobione zadania', zZ(zrobioneZadania(m), m.zadane), 'zobacz wszystkie', '', 'zadania:', s) : kafel('Zrobione zadania', 0, '', 'zero'))
    .concat(nikt === null ? '' : kafel('Nikt nie zrobił', nikt, 'lista niżej', nikt ? 'pilne' : 'zero'));
  const podpisGrupy = t => `<h4 class="wyniki-tytul">${esc(t)}</h4>`;
  const grupyKafli = (poz, zad, s, nikt) => (poz.wszystkie ? podpisGrupy('Pozycje zadań cyklicznych') + kafelki(kaflePozycji(poz, s)) : '') + podpisGrupy('Zadania') + kafelki(kafleZadan(zad, s, nikt));
  const jakLiczymy = zRcp => `<details class="wyniki-inne"><summary>Jak to liczymy</summary><ul class="praca-zasady">
      <li>Zadanie cykliczne składa się z pozycji. Pozycje liczymy osobno, a całe zadanie cykliczne jest jednym zadaniem.</li>
      <li>Zrobiona albo pominięta pozycja liczy się osobie, która ją odhaczyła. Niezrobiona obciąża osobę, która przyjęła zadanie.</li>
      <li>Pozycja ma własny termin, a gdy go nie ma, liczy się termin zadania. Pominięta z podanym powodem nie obniża procentu.</li>
      <li>Zadanie liczy się osobie, która je zrobiła, a niezrobione tej, która je wzięła albo dostała. Przy cyklicznym to osoba, która odhaczyła najwięcej pozycji.</li>
      <li>Zadanie cykliczne z choć jedną niezrobioną pozycją jest niezrobione. Dlatego zobacz też liczbę pozycji.</li>
      <li>Każda pozycja i każde zadanie ma jeden stan, więc liczby sumują się do całości. Okres wybieramy według terminu.</li>
      <li>Bez oceny: bez terminu, zamknięte przez kierownika bez wykonania albo przepadło, gdy serwer nie działał. Terminu w dniu urlopu nie liczymy.</li>
      <li>To, czego nikt nie przyjął, jest tylko na liście „Nikt nie zrobił”. Nie obciąża żadnej osoby.</li>
      <li>Dni w aplikacji: dni, w których osoba sama coś zapisała.${zRcp ? ' Czas pracy i spóźnienia pochodzą z RCP.' : ''}</li></ul></details>`;

  const spoznienie = x => (x.spoznienie_min ? `o ${godziny(x.spoznienie_min)}` : '');
  const nazwaZadania = z => `${z.numer ? z.numer + ' · ' : ''}${z.tytul}`;
  const zwrot = z => (z.zwrocone || z.zwrocona ? `zwrócone do poprawy${z.uwagi_zwrotu ? `: ${z.uwagi_zwrotu}` : ''}` : '');
  const ilePozycji = z => (z.pozycje ? `pozycje ${zZ(z.pozycje_zrobione, z.pozycje)}${z.pozycje_pominiete ? `, pominięte ${z.pozycje_pominiete}` : ''}` : '');
  const uwagaZadania = z => [ilePozycji(z), z.uwaga, zwrot(z)].filter(Boolean).join(' · ');
  const uwagaPozycji = x => [x.notatka, x.uwaga, zwrot(x)].filter(Boolean).join(' · ');
  const miejsce = z => [z.dzial, z.linia].filter(Boolean).join(' · ');
  const brakiHtml = z => ((z.braki || []).length ? `<details class="wyniki-inne praca-braki"><summary>Niezrobione pozycje (${z.braki.length})</summary><ul>${z.braki.map(b => `<li><span>${esc(b)}</span></li>`).join('')}</ul></details>` : '');

  /* Tabela z komórkami { t: tekst, k: klasa, html } i wierszami-nagłówkami { grupa } — na telefonie wiersz to karta z nazwami kolumn. */
  function tabelaDowodow(kol, wiersze) {
    const komorka = (v, i) => { const x = v && typeof v === 'object' ? v : { t: v }, pusta = (x.t === '' || x.t === '—' || x.t === null || x.t === undefined) && !x.html;
      return `<td${i ? ` data-et="${esc(kol[i])}"` : ''} class="${i ? (pusta ? 'zero' : x.k || '') : 'osoba'}">${esc(x.t)}${x.html || ''}</td>`; };
    return `<div class="tabela-przewijana"><table class="tabela-osob tabela-wynikow praca-lista"><thead><tr>${kol.map(n => `<th>${esc(n)}</th>`).join('')}</tr></thead>
      <tbody>${wiersze.map(w => (w.grupa ? `<tr class="praca-grupa"><th colspan="${kol.length}" scope="rowgroup">${esc(w.grupa)}</th></tr>` : `<tr>${w.map(komorka).join('')}</tr>`)).join('')}</tbody></table></div>`;
  }
  /* Lista pozycji: pod nagłówkiem „dzień, zmiana · zadanie” w kolejności z karty zadania. osoby — kto (gdy lista jest dla wielu osób). */
  function listaPozycji(l, zOsoba) {
    const kol = ['Pozycja', zOsoba && 'Osoba', 'Stan', 'Termin', 'Zrobiono', 'Spóźnienie', 'Zdjęcia', 'Notatka albo powód'].filter(Boolean), w = [];
    let grupa = '';
    for (const x of l) {
      const g = `${x.zmiana ? zmianaPl(x.zmiana) : dzienPl(x.dzien)} · ${nazwaZadania(x)}${miejsce(x) ? ` · ${miejsce(x)}` : ''}`;
      if (g !== grupa) { w.push({ grupa: g }); grupa = g; }
      w.push([`${x.nr}. ${x.nazwa}`].concat(zOsoba ? [x.osoba] : [], [{ t: STANY_POZYCJI[x.stan] || x.stan, k: klasaStanu(STANY_POZYCJI[x.stan]) }, kiedy(x.termin), kiedy(x.zrobiono || x.pominieto), { t: spoznienie(x), k: 'zle' }, x.zdjecia || '', uwagaPozycji(x)]));
    }
    return tabelaDowodow(kol, w);
  }
  function listaZadan(l, zOsoba) {
    return tabelaDowodow(['Zadanie', zOsoba && 'Osoba', 'Stan', 'Termin', 'Wykonano', 'Dział', 'Uwagi'].filter(Boolean), l.map(z => [nazwaZadania(z)].concat(zOsoba ? [z.osoba] : [],
      [{ t: STANY[z.stan] || z.stan, k: klasaStanu(STANY[z.stan]) }, kiedy(z.termin), kiedy(z.wykonano), miejsce(z), { t: uwagaZadania(z), html: brakiHtml(z) }])));
  }
  const rozbij = kod => { const [co, stan] = String(kod || '').split(':'); return NAZWY[co] ? { co, stan: stan || '' } : null; };
  const wgTerminu = (a, b) => String(a.termin || a.wykonano || '').localeCompare(String(b.termin || b.wykonano || ''));
  /* Wszystkie pozycje albo zadania wybranych osób z ich nazwiskiem (do listy po kliknięciu liczby). null = szczegóły jeszcze nie przyszły. */
  function zbierz(dane, co, osoby) {
    if (!dane.szczegoly) return null;
    return osoby.flatMap(o => ((dane.szczegoly[o.id] || {})[co] || []).map(x => Object.assign({ osoba: o.nazwa }, x)));
  }
  function listaHtml(l, co, s, zOsoba, ktora) {
    const widac = s.wszystkieLista ? l : l.slice(0, PIERWSZE);
    return (co === 'pozycje' ? listaPozycji(widac, zOsoba) : listaZadan(widac, zOsoba)) + (widac.length < l.length ? wiecej(l.length, ktora) : '');
  }

  // ------------------------------------------------------------ wszyscy
  function ekranOsob(dane, stan) {
    const s = stan || {}, l = lista(dane, s.sort), r = dane.razem, rp = dane.razem_pozycje || PUSTE_POZYCJE, nikt = dane.nikt || [], zPoz = rp.wszystkie > 0;
    const zRcp = l.osoby.some(o => o.rcp), zNieMoge = l.osoby.some(o => o.nie_moge), zRaport = l.osoby.some(o => o.raporty.zmiany);
    /* Liczba w wierszu osoby: przycisk, który otwiera tę osobę z gotową listą. */
    const licz = (o, et, v, kod, klasa, tekst) => (v ? `<td data-et="${esc(et)}" class="${klasa || ''}"><button type="button" class="praca-liczba" data-praca-osoba="${esc(o.id)}" data-praca-lista="${kod}" aria-label="${esc(`${o.nazwa}: ${et} ${tekst || v}`)}">${esc(tekst || v)}</button></td>` : `<td data-et="${esc(et)}" class="zero ${klasa === 'praca-grupa-od' ? klasa : ''}">0</td>`);
    const procTd = (et, v) => `<td data-et="${et}" class="${v === null || v === undefined ? 'zero' : 'praca-proc'}">${esc(proc(v))}</td>`;
    const inne = [zNieMoge && '„Nie mogę”', zRaport && 'Bez raportu', zRcp && 'Spóźnienia', 'Dni w aplikacji'].filter(Boolean);
    const wiersz = o => {
      const z = o.zadania, p = pozycjeOsoby(o);
      return `<tr><td class="osoba">${link(o)}<small class="slaby">${esc(o.stanowisko)}</small></td>${zPoz ? licz(o, 'Pozycje', p.wszystkie, 'pozycje:', 'praca-grupa-od', zZ(p.zrobione, p.wszystkie)) + procTd('Pozycje w terminie', p.wszystkie ? p.proc : null)
        + licz(o, 'Pozycje po terminie', p.po_terminie, 'pozycje:po_terminie', 'zle') + licz(o, 'Pozycje pominięte', p.pominiete, 'pozycje:pominiete') + licz(o, 'Pozycje niezrobione', p.niezrobione, 'pozycje:niezrobione', 'zle') : ''}
        ${licz(o, 'Zadania', z.zadane, 'zadania:', 'praca-grupa-od', zZ(zrobioneZadania(z), z.zadane))}${procTd('Zadania w terminie', z.proc)}${licz(o, 'Zadania po terminie', z.po_terminie, 'zadania:po_terminie', 'zle')}${licz(o, 'Zadania niezrobione', z.niezrobione, 'zadania:niezrobione', 'zle')}
        ${zNieMoge ? td('„Nie mogę”', o.nie_moge, 'praca-grupa-od') : ''}${zRaport ? td('Bez raportu', o.raporty.zmiany ? (o.raporty.bez_raportu ? zZ(o.raporty.bez_raportu, o.raporty.zmiany) : 0) : '', 'zle') : ''}${zRcp ? td('Spóźnienia', o.rcp ? o.rcp.spoznienia : 0, 'zle') : ''}${td('Dni w aplikacji', o.dni_w_aplikacji)}</tr>`;
    };
    const glowa = `<thead><tr class="praca-grupy"><th rowspan="2">Osoba</th>${zPoz ? '<th colspan="5" class="praca-grupa-od">Pozycje zadań cyklicznych</th>' : ''}<th colspan="4" class="praca-grupa-od">Zadania</th><th colspan="${inne.length}" class="praca-grupa-od">Inne</th></tr>
      <tr>${zPoz ? '<th class="praca-grupa-od">Zrobione</th><th>W terminie</th><th>Po terminie</th><th>Pominięte</th><th>Niezrobione</th>' : ''}<th class="praca-grupa-od">Zrobione</th><th>W terminie</th><th>Po terminie</th><th>Niezrobione</th>${inne.map((k, i) => `<th${i ? '' : ' class="praca-grupa-od"'}>${esc(k)}</th>`).join('')}</tr></thead>`;
    let html = czesc('razem', 'Podsumowanie', '<p class="slaby okres-opis">Dotknij liczby, żeby zobaczyć, co się na nią składa.</p>' + grupyKafli(rp, r, s, nikt.length) + jakLiczymy(zRcp));
    const wyb = rozbij(s.lista);
    if (wyb) {
      const dow = zbierz(dane, wyb.co, l.osoby), pas = dow && dow.filter(x => !wyb.stan || x.stan === wyb.stan).sort(wyb.co === 'pozycje' ? (a, b) => String(a.dzien).localeCompare(String(b.dzien)) || String(a.zmiana).localeCompare(String(b.zmiana)) || String(a.id).localeCompare(String(b.id)) || a.nr - b.nr : wgTerminu);
      html += czesc('lista', `${wyb.co === 'pozycje' ? 'Pozycje' : 'Zadania'}: ${wyb.stan ? NAZWY[wyb.co][wyb.stan].toLowerCase() : 'wszystkie'}`, '<p><button type="button" class="maly" data-praca-lista="">Zamknij listę</button></p>'
        + (!pas ? '<p class="pusto">Wczytuję listę…</p>' : pas.length ? listaHtml(pas, wyb.co, s, true, 'lista') : '<p class="pusto">Nic tu nie ma w tym okresie.</p>'), pas ? String(pas.length) : '');
    }
    html += czesc('osoby', 'Osoby', (l.osoby.length
      ? `<p class="slaby okres-opis">Nazwisko otwiera miesiąc dzień po dniu, liczba otwiera samą listę.</p><div class="tabela-przewijana"><table class="tabela-osob tabela-wynikow praca-osoby">${glowa}<tbody>${l.osoby.map(wiersz).join('')}</tbody></table></div>`
      : '<p class="pusto">Nikt nie miał zadań w tym okresie.</p>')
      + (l.bezPracy.length ? `<details class="wyniki-inne" data-praca-otwarte="bez"${s.bezOtwarte ? ' open' : ''}><summary>Bez zadań w tym okresie (${l.bezPracy.length})</summary><ul>${l.bezPracy.map(o =>
        `<li><span>${link(o)}</span> <span class="slaby">${esc([o.stanowisko, o.urlop_dni ? `urlop ${dni(o.urlop_dni)}` : '', o.dni_w_aplikacji ? `w aplikacji ${dni(o.dni_w_aplikacji)}` : 'bez zapisów w aplikacji'].filter(Boolean).join(' · '))}</span></li>`).join('')}</ul></details>` : ''));
    const widac = s.wszystkieNikt ? nikt : nikt.slice(0, PIERWSZE);
    html += czesc('nikt', 'Nikt nie zrobił', nikt.length
      ? tabelaDowodow(['Zadanie', 'Termin', 'Zmiana', 'Dział', 'Uwagi'], widac.map(x => [nazwaZadania(x), kiedy(x.termin), zmianaPl(x.zmiana), miejsce(x), { t: [ilePozycji(x), x.uwaga].filter(Boolean).join(' · '), html: brakiHtml(x) }])) + (widac.length < nikt.length ? wiecej(nikt.length, 'nikt') : '')
      : '<p class="pusto">Brak takich zadań w tym okresie.</p>', nikt.length ? 'nie obciążają żadnej osoby' : '');
    const dopiski = [dane.czeka ? `Zadania działów, których nikt jeszcze nie wziął, a termin nie minął: ${dane.czeka}.` : '',
      dane.automat ? `Zadania zamknięte bez osoby, na przykład automatycznie po wyjeździe trasy: ${dane.automat}.` : '',
      dane.usuniete_konta ? `Zadania osób, których konta usunięto: ${dane.usuniete_konta} (poza tabelą).` : ''].filter(Boolean);
    return html + (dopiski.length ? `<p class="slaby okres-opis">${esc(dopiski.join(' '))}</p>` : '');
  }

  // ------------------------------------------------------------ jedna osoba: dzień po dniu, pozycje, zadania i reszta dowodów
  /* Co nie jest ani zrobione, ani niezrobione — żeby „1 z 2” i same zera obok nie wyglądały na zgubione zadanie. */
  const pozostale = x => [['pozycje', x.pozycje], ['zadania', x.zadania]].flatMap(([co, m]) => ['nie_moge', 'w_toku', 'nieoceniane'].filter(k => m[k]).map(k => `${NAZWY[co][k]}: ${m[k]} ${co === 'pozycje' ? 'poz.' : 'zad.'}`)).join(', ');
  const DNI_TYG = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];
  const dzienTyg = d => `${dzienPl(d)}, ${DNI_TYG[new Date(`${d}T12:00:00Z`).getUTCDay()]}`;
  const godzPl = t => (t ? kiedy(t).slice(-5) : '');
  function tabelaDni(l, s, o) {
    const zPoz = l.some(x => x.pozycje.wszystkie), zRap = l.some(x => x.zmiany_prowadzone), zRcp = !!o.rcp && l.some(x => x.czas_min || x.wejscie || x.uwagi_rcp.length), zPozost = l.some(pozostale);
    const kol = ['Dzień', 'Zmiana', zPoz && 'Pozycje zrobione', zPoz && 'Pozycje po terminie', zPoz && 'Pozycje pominięte', zPoz && 'Pozycje niezrobione', 'Zadania zrobione', 'Zadania po terminie', 'Zadania niezrobione',
      zPozost && 'Pozostałe', zRap && 'Raport zmiany', zRcp && 'Obecność', zRcp && 'Spóźnienie', 'Zapisy w aplikacji'].filter(Boolean);
    const n = (et, v, klasa) => td(et, v, klasa), pusta = et => td(et, '');
    return `<div class="tabela-przewijana"><table class="tabela-osob tabela-wynikow praca-dni"><thead><tr>${kol.map(k => `<th>${esc(k)}</th>`).join('')}</tr></thead><tbody>${l.map(x => {
      const p = x.pozycje, z = x.zadania;
      return `<tr${s.dzien === x.dzien ? ' class="wybrana"' : ''}><td class="osoba"><button type="button" class="rcp-osoba-link" data-praca-dzien="${esc(x.dzien)}" aria-pressed="${s.dzien === x.dzien}">${esc(dzienTyg(x.dzien))}</button></td>
        ${n('Zmiana', x.urlop ? 'urlop' : x.zmiany.join(', '))}${zPoz ? (p.wszystkie ? n('Pozycje zrobione', zZ(p.zrobione, p.wszystkie)) + n('Pozycje po terminie', p.po_terminie, 'zle') + n('Pozycje pominięte', p.pominiete) + n('Pozycje niezrobione', p.niezrobione, 'zle') : ['zrobione', 'po terminie', 'pominięte', 'niezrobione'].map(k => pusta(`Pozycje ${k}`)).join('')) : ''}
        ${z.zadane ? n('Zadania zrobione', zZ(zrobioneZadania(z), z.zadane)) + n('Zadania po terminie', z.po_terminie, 'zle') + n('Zadania niezrobione', z.niezrobione, 'zle') : ['zrobione', 'po terminie', 'niezrobione'].map(k => pusta(`Zadania ${k}`)).join('')}
        ${zPozost ? n('Pozostałe', pozostale(x)) : ''}${zRap ? n('Raport zmiany', x.zmiany_prowadzone ? (x.bez_raportu ? 'brak' : 'wysłany') : '', x.bez_raportu ? 'zle' : '') : ''}${zRcp ? n('Obecność', x.wejscie || x.wyjscie ? `${godzPl(x.wejscie) || '?'}–${godzPl(x.wyjscie) || '?'}` : x.uwagi_rcp.join(', '), x.uwagi_rcp.length ? 'zle' : '') + n('Spóźnienie', x.spoznienie_min ? godziny(x.spoznienie_min) : '', 'zle') : ''}${n('Zapisy w aplikacji', x.zapisy)}</tr>`;
    }).join('')}</tbody></table></div>`;
  }
  function ekranOsoby(dane, id, stan) {
    const s = stan || {}, o = ((dane && dane.osoby) || []).find(x => x.id === id);
    const wroc = '<p><button type="button" class="maly" data-praca-wroc>Wszystkie osoby</button></p>';
    if (!o) return wroc + '<p class="pusto">Brak danych tej osoby w tym okresie.</p>';
    const d = (dane.szczegoly || {})[id] || {}, z = o.zadania, p = pozycjeOsoby(o), dniL = d.dni || [];
    const opis = [o.stanowisko, o.aktywny ? '' : 'konto wyłączone', o.urlop_dni ? `urlop ${dni(o.urlop_dni)}` : ''].filter(Boolean).join(' · ');
    const inne = [
      kafel('Dni w aplikacji', o.dni_w_aplikacji, o.ostatnio ? `ostatnio ${kiedy(o.ostatnio)}` : '', o.dni_w_aplikacji ? '' : 'zero'),
      o.raporty.zmiany ? kafel('Zmiany bez raportu', o.raporty.bez_raportu, `z ${o.raporty.zmiany} prowadzonych`, o.raporty.bez_raportu ? 'pilne' : 'zero') : '',
      z.zwrocone || p.zwrocone ? kafel('Zwrócone do poprawy', z.zwrocone + p.zwrocone, [z.zwrocone ? `zadania ${z.zwrocone}` : '', p.zwrocone ? `pozycje ${p.zwrocone}` : ''].filter(Boolean).join(', ')) : '',
      o.awarie.przyjete || o.awarie.naprawy ? kafel('Naprawy', o.awarie.naprawy, `przyjęcie średnio ${czasMs(o.awarie.reakcjaMs)}, naprawa ${czasMs(o.awarie.naprawaMs)}`) : '',
      o.proby.liczba ? kafel('Próby jakości', o.proby.liczba, `sprawdzone ${o.proby.sprawdzone} szt., braki ${o.proby.braki}`) : '',
      o.rcp && o.rcp.dni ? kafel('Czas pracy', godziny(o.rcp.czas_min), dni(o.rcp.dni)) : '',
      o.rcp && o.rcp.dni ? kafel('Spóźnienia', o.rcp.spoznienia, o.rcp.spoznienia ? `razem ${godziny(o.rcp.spoznienia_min)}` : '', o.rcp.spoznienia ? 'pilne' : 'zero') : '',
    ];
    let html = wroc + czesc('razem', o.nazwa, grupyKafli(p, z, s, null) + podpisGrupy('Inne') + kafelki(inne, 'praca-kafle-inne') + jakLiczymy(!!o.rcp), opis);
    html += czesc('dni', 'Dzień po dniu', dniL.length ? tabelaDni(dniL, s, o) : '<p class="pusto">Brak danych w tym okresie.</p>', dniL.length ? 'dotknij dnia, żeby zobaczyć tylko ten dzień' : '');
    // Jedna lista na raz: pozycje albo zadania, zawężone stanem (kafel, przełącznik) i dniem.
    const wyb = rozbij(s.lista) || { co: p.wszystkie ? 'pozycje' : 'zadania', stan: '' }, wDniu = x => !s.dzien || x.dzien === s.dzien;
    const wszystko = { pozycje: (d.pozycje || []).filter(wDniu), zadania: (d.zadania || []).filter(wDniu) }, zrodlo = wszystko[wyb.co], ile = {};
    for (const x of zrodlo) ile[x.stan] = (ile[x.stan] || 0) + 1;
    const chip = (kod, tekst, wcisniety) => `<button type="button" class="chip" data-praca-lista="${kod}" aria-pressed="${!!wcisniety}">${esc(tekst)}</button>`;
    const chipy = (p.wszystkie ? `<div class="chipy" role="group" aria-label="Co pokazać">${chip('pozycje:', `Pozycje ${wszystko.pozycje.length}`, wyb.co === 'pozycje')}${chip('zadania:', `Zadania ${wszystko.zadania.length}`, wyb.co === 'zadania')}</div>` : '')
      + `<div class="chipy" role="group" aria-label="Stan">${chip(`${wyb.co}:`, `Wszystkie ${zrodlo.length}`, !wyb.stan)}${Object.keys(NAZWY[wyb.co]).filter(k => ile[k] || k === wyb.stan).map(k => chip(`${wyb.co}:${k}`, `${NAZWY[wyb.co][k]} ${ile[k] || 0}`, wyb.stan === k)).join('')}${s.dzien ? `<button type="button" class="chip" data-praca-dzien="" aria-pressed="true">Tylko ${esc(dzienPl(s.dzien))} (pokaż wszystkie dni)</button>` : ''}</div>`;
    const l = zrodlo.filter(x => !wyb.stan || x.stan === wyb.stan);
    html += czesc('lista', wyb.co === 'pozycje' ? 'Pozycje zadań cyklicznych' : 'Zadania', chipy + (l.length ? listaHtml(l, wyb.co, s, false, 'lista') : '<p class="pusto">Nic tu nie ma w tym okresie.</p>'));
    const dodaj = (kod, tytul, w, kol, wiersz, dopisek) => { if (w && w.length) html += czesc(kod, tytul, tabelaListy(kol, w.map(wiersz)), dopisek || ''); };
    if ((d.czesci || []).length) html += czesc('czesci', 'Części zadań rozdzielonych', listaZadan(d.czesci), 'nie wchodzą do liczb wyżej, liczy się całe zadanie');
    if ((d.urlop_zadania || []).length) html += czesc('urlop', 'Zadania z terminem w czasie urlopu', listaZadan(d.urlop_zadania), 'nie wchodzą do liczb wyżej');
    dodaj('nie-moge', '„Nie mogę”', d.nie_moge, ['Zadanie', 'Kiedy', 'Powód', 'Opis'], x => [nazwaZadania({ numer: x.numer, tytul: x.tytul || '' }), kiedy(x.czas), x.rodzaj_nazwa || '', x.opis || ''], 'każde zgłoszenie, także gdy zadanie potem zrobiono');
    dodaj('raporty', 'Raporty zmian', d.raporty, ['Zmiana', 'Linia', 'Raport', 'Wysłano'], x => [zmianaPl(x.zmiana), x.linia || '', x.wyslany ? 'wysłany' : 'brak raportu', kiedy(x.wyslano)]);
    dodaj('awarie', 'Awarie', d.awarie, ['Awaria', 'Maszyna', 'Zgłoszona', 'Przyjęta', 'Zakończona'], x => [nazwaZadania({ numer: x.numer, tytul: x.opis }), x.maszyna, kiedy(x.zgloszona), kiedy(x.przyjeta), kiedy(x.zakonczona)]);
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
  /* opcje: { okres: „listopad 2026”, filtr: „Dział: …”, sort, osoba, format, kiedy }. Wybór właściciela 1.01.2027: Excel pełny (każda pozycja
     i zadanie), PDF do rozmowy (przy jednej osobie: podsumowanie, dzień po dniu i wszystko, co nie poszło; bez tego, co zrobiono na czas).
     CSV to jedna tabela: osoby albo pozycje wybranej osoby (bez pozycji — jej zadania). */
  // gk-pliki czyta godzinę z tekstu tak, jak jest zapisana (bez strefy), a serwer podaje UTC — do pliku idzie czas zakładu, jak na ekranie.
  const chwila = t => { if (!t) return ''; const l = H().lokalny(Date.parse(t)), d2 = n => String(n).padStart(2, '0'); return `${l.rok}-${d2(l.miesiac)}-${d2(l.dzien)} ${d2(l.godz)}:${d2(l.min)}`; };
  const h2 = min => Math.round((Number(min) || 0) / 60 * 100) / 100;
  function dokument(dane, opcje) {
    const o = opcje || {}, G = global.GKPliki, l = lista(dane, o.sort), osoby = o.osoba ? (dane.osoby || []).filter(x => x.id === o.osoba) : l.osoby.concat(l.bezPracy), pdf = o.format === 'pdf';
    const sz = dane.szczegoly || {}, zRcp = osoby.some(x => x.rcp), liczba = nazwa => ({ nazwa, typ: 'liczba' }), czas = nazwa => ({ nazwa, typ: 'dataczas' }), tekst = nazwa => ({ nazwa }), procent = nazwa => ({ nazwa, typ: 'procent' });
    const p0 = v => (v === null || v === undefined ? '' : v), jedna = !!o.osoba;
    const wyb = lk => lk.filter(k => k && (!pdf || !k.tylkoExcel));      // PDF ma tylko kolumny, które mieszczą się na kartce
    const tab = (nazwa, kolumny, dane_, pusto) => { const k = wyb(kolumny).filter(q => !pdf || !q.gdyJest || dane_.some(x => q.v(x) !== '')); return { typ: 'tabela', nazwa, pusto: pusto || 'Brak danych.', kolumny: k.map(x => x.kol), wiersze: dane_.map(x => k.map(q => q.v(x))) }; };
    const K = (kol, v, tylkoExcel) => ({ kol, v, tylkoExcel: tylkoExcel === true, gdyJest: tylkoExcel === 'gdy-jest' });   // 'gdy-jest': w PDF tylko, gdy coś w niej jest
    const wszystkich = pole => osoby.flatMap(x => ((sz[x.id] || {})[pole] || []).map(z => Object.assign({ osoba: x.nazwa }, z)));
    const kOsoba = !jedna && K(tekst('Osoba'), x => x.osoba), P = pozycjeOsoby;
    const bloki = [tab(jedna && pdf ? 'Podsumowanie' : 'Osoby', [K(tekst('Osoba'), x => x.nazwa), K(tekst('Stanowisko'), x => x.stanowisko),
      K(liczba('Pozycje'), x => P(x).wszystkie || 0), K(liczba('Pozycje zrobione'), x => P(x).zrobione || 0), K(procent('Pozycje w terminie (%)'), x => p0(P(x).proc)), K(liczba('Pozycje w terminie'), x => P(x).w_terminie || 0, true),
      K(liczba('Pozycje po terminie'), x => P(x).po_terminie || 0), K(liczba('Pozycje pominięte'), x => P(x).pominiete || 0), K(liczba('Pozycje niezrobione'), x => P(x).niezrobione || 0),
      K(liczba('Pozycje „Nie mogę”'), x => P(x).nie_moge || 0, true), K(liczba('Pozycje w toku'), x => P(x).w_toku || 0, true), K(liczba('Pozycje bez oceny'), x => P(x).nieoceniane || 0, true),
      K(liczba('Zadania'), x => x.zadania.zadane), K(liczba('Zadania zrobione'), x => zrobioneZadania(x.zadania)), K(procent('Zadania w terminie (%)'), x => p0(x.zadania.proc)), K(liczba('Zadania w terminie'), x => x.zadania.w_terminie, true),
      K(liczba('Zadania po terminie'), x => x.zadania.po_terminie), K(liczba('Zadania niezrobione'), x => x.zadania.niezrobione), K(liczba('Zadania w toku'), x => x.zadania.w_toku, true), K(liczba('Zadania „Nie mogę”'), x => x.zadania.nie_moge),
      K(liczba('Zadania bez oceny'), x => x.zadania.nieoceniane, true), K(liczba('Zwrócone'), x => x.zadania.zwrocone + (P(x).zwrocone || 0), true), K(liczba('Zmiany prowadzone'), x => x.raporty.zmiany, true), K(liczba('Bez raportu'), x => x.raporty.bez_raportu),
      K(liczba('Naprawy'), x => x.awarie.naprawy, true), K(liczba('Próby'), x => x.proby.liczba, true), K(liczba('Dni urlopu'), x => x.urlop_dni, true), K(liczba('Dni w aplikacji'), x => x.dni_w_aplikacji, true),
      zRcp && K(liczba('Dni pracy'), x => (x.rcp ? x.rcp.dni : ''), true), zRcp && K(liczba('Czas pracy (h)'), x => (x.rcp ? h2(x.rcp.czas_min) : ''), true), zRcp && K(liczba('Spóźnienia'), x => (x.rcp ? x.rcp.spoznienia : '')),
      zRcp && K(liczba('Spóźnienia (min)'), x => (x.rcp ? x.rcp.spoznienia_min : ''), true), zRcp && K(liczba('Nadgodziny (h)'), x => (x.rcp ? h2(x.rcp.nadgodziny_min) : ''), true), zRcp && K(liczba('Bez wyjścia'), x => (x.rcp ? x.rcp.bez_wyjscia : ''), true),
      zRcp && K(liczba('Brak odbić'), x => (x.rcp ? x.rcp.brak_odbic : ''), true)], osoby, 'Brak osób w tym filtrze.')];
    const dniW = wszystkich('dni'), zero = (w, m) => (m ? w : '');
    const blokDni = tab('Dzień po dniu', [kOsoba, K({ nazwa: 'Dzień', typ: 'data' }, x => x.dzien), K(tekst('Zmiana'), x => (x.urlop ? 'urlop' : x.zmiany.join(', '))),
      K(liczba('Pozycje'), x => zero(x.pozycje.wszystkie, x.pozycje.wszystkie)), K(liczba('Pozycje zrobione'), x => zero(x.pozycje.zrobione, x.pozycje.wszystkie)), K(liczba('Pozycje po terminie'), x => zero(x.pozycje.po_terminie, x.pozycje.wszystkie)),
      K(liczba('Pozycje pominięte'), x => zero(x.pozycje.pominiete, x.pozycje.wszystkie)), K(liczba('Pozycje niezrobione'), x => zero(x.pozycje.niezrobione, x.pozycje.wszystkie)),
      K(liczba('Zadania'), x => zero(x.zadania.zadane, x.zadania.zadane)), K(liczba('Zadania zrobione'), x => zero(zrobioneZadania(x.zadania), x.zadania.zadane)), K(liczba('Zadania po terminie'), x => zero(x.zadania.po_terminie, x.zadania.zadane)),
      K(liczba('Zadania niezrobione'), x => zero(x.zadania.niezrobione, x.zadania.zadane)), K(tekst('Pozostałe'), pozostale, 'gdy-jest'), K(tekst('Raport zmiany'), x => (x.zmiany_prowadzone ? (x.bez_raportu ? 'brak' : 'wysłany') : ''), 'gdy-jest'),
      zRcp && K(tekst('Wejście'), x => godzPl(x.wejscie), 'gdy-jest'), zRcp && K(tekst('Wyjście'), x => godzPl(x.wyjscie), 'gdy-jest'), zRcp && K(liczba('Czas pracy (h)'), x => (x.czas_min ? h2(x.czas_min) : ''), true), zRcp && K(liczba('Spóźnienie (min)'), x => x.spoznienie_min || '', 'gdy-jest'),
      zRcp && K(liczba('Nadgodziny (h)'), x => (x.nadgodziny_min ? h2(x.nadgodziny_min) : ''), true), zRcp && K(tekst('Uwagi RCP'), x => x.uwagi_rcp.join(', '), true), K(liczba('Zapisy w aplikacji'), x => x.zapisy, true)], dniW);
    const doRozmowy = z => ['niezrobione', 'po_terminie', 'nie_moge', 'pominiete'].includes(z.stan);
    const blokPozycji = tab(pdf ? 'Pozycje do omówienia: niezrobione, po terminie, pominięte' : 'Pozycje', [kOsoba, K({ nazwa: 'Dzień', typ: 'data' }, x => x.dzien), K(tekst('Zmiana'), x => String(x.zmiana || '').split('/')[1] || ''), K(tekst('Numer'), x => x.numer, true), K(tekst('Zadanie cykliczne'), x => x.tytul),
      K(tekst('Dział'), x => x.dzial, true), K(tekst('Linia'), x => x.linia, true), K(liczba('Nr'), x => x.nr), K(tekst('Pozycja'), x => x.nazwa), K(tekst('Stan'), x => STANY_POZYCJI[x.stan] || x.stan), K(czas('Termin'), x => chwila(x.termin)),
      K(czas('Zrobiono'), x => chwila(x.zrobiono || x.pominieto)), K(liczba('Spóźnienie (min)'), x => x.spoznienie_min || ''), K(tekst('Notatka albo powód'), uwagaPozycji), K(liczba('Zdjęcia'), x => x.zdjecia || '', true)],
      wszystkich('pozycje').filter(x => !pdf || doRozmowy(x)), pdf ? 'Wszystkie pozycje zrobione w terminie.' : 'Brak pozycji zadań cyklicznych w tym filtrze.');
    const blokZadan = tab(pdf ? 'Zadania do omówienia: niezrobione, po terminie i „Nie mogę”' : 'Zadania', [kOsoba, K(tekst('Numer'), x => x.numer), K(tekst('Zadanie'), x => x.tytul), K(tekst('Dział'), x => x.dzial, true), K(tekst('Linia'), x => x.linia, true), K(tekst('Stan'), x => STANY[x.stan] || x.stan),
      K(czas('Termin'), x => chwila(x.termin)), K(czas('Wykonano'), x => chwila(x.wykonano)), K(liczba('Pozycje'), x => x.pozycje || '', true), K(liczba('Pozycje zrobione'), x => (x.pozycje ? x.pozycje_zrobione : ''), true), K(tekst('Uwagi'), uwagaZadania), K(tekst('Niezrobione pozycje'), x => (x.braki || []).join('; '), true)],
      wszystkich('zadania').filter(x => !pdf || doRozmowy(x)), pdf ? 'Wszystkie zadania zrobione w terminie.' : 'Brak zadań w tym filtrze.');
    if (!pdf || jedna) bloki.push(blokDni);
    bloki.push(blokPozycji, blokZadan);
    if (!jedna) bloki.push(tab('Nikt nie zrobił', [K(tekst('Numer'), z => z.numer), K(tekst('Zadanie'), z => z.tytul), K(tekst('Dział'), z => z.dzial), K(tekst('Linia'), z => z.linia), K(czas('Termin'), z => chwila(z.termin)), K(tekst('Zmiana'), z => zmianaPl(z.zmiana)),
      K(tekst('Uwagi'), z => [ilePozycji(z), z.uwaga].filter(Boolean).join(' · ')), K(tekst('Niezrobione pozycje'), z => (z.braki || []).join('; '))], dane.nikt || [], 'Brak takich zadań.'));
    const dodaj = (nazwa, kolumny, w) => { if (w.length) bloki.push(tab(nazwa, kolumny, w)); };
    dodaj('Nie mogę', [kOsoba, K(czas('Kiedy'), x => chwila(x.czas)), K(tekst('Numer'), x => x.numer || ''), K(tekst('Zadanie'), x => x.tytul || ''), K(tekst('Powód'), x => x.rodzaj_nazwa || ''), K(tekst('Opis'), x => x.opis || '')], wszystkich('nie_moge'));
    dodaj('Zmiany bez raportu', [kOsoba, K(tekst('Zmiana'), x => zmianaPl(x.zmiana)), K(tekst('Linia'), x => x.linia || '')], wszystkich('raporty').filter(x => !x.wyslany));
    const nazwa = jedna && osoby[0] ? osoby[0].nazwa : '';
    const jednaTabela = (((sz[o.osoba] || {}).pozycje || []).length ? blokPozycji : blokZadan);
    return { tytul: `Praca osób — ${[nazwa, o.okres].filter(Boolean).join(', ')}`, podtytul: G.podpis(['GK Produkcja', o.filtr].filter(Boolean).join(' · '), o.kiedy), poziomo: true,
      bloki: o.format === 'csv' ? [jedna ? jednaTabela : bloki[0]] : bloki };
  }

  const api = { STANY, STANY_POZYCJI, SORTOWANIE, PIERWSZE, lista, maSlad, ekranOsob, ekranOsoby, ekranCzasu, dokument, godziny, zmianaPl };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.PanelPraca = api;
})(typeof window !== 'undefined' ? window : globalThis);
