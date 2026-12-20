/* Panel Zarządczy GK — sekcja „Statystyki” (właściciel 2026-12-10, wieczór: „Raporty też do sekcji Wskaźniki… kompletna sekcja, gdzie
   można sprawdzić dane, statystyki i generować pliki”; „Wskaźniki → Statystyki”). Trzy zakładki (kod widoku 'wyniki' bez zmian):
     * Wyniki — opis niżej;
     * Raporty — raporty zmian z dwóch dni i próby jakościowe (panel.js: rysujRaporty, proby.js), „Pobierz” PDF/Word w nagłówku;
     * Eksport (kod `pliki`, do 14.12 „Pliki”) — okno Eksport (eksport-okno.js: ZIP / PDF / Excel z huba) i pod nim zestawienia „Do Excela” (HalaEksport).
   Raporty mają kierownik zakładu, Menedżer i Prezes (jak dawna zakładka Raporty), Pliki — role z HalaEksport.dlaRol (od 11.12 także Prezes; kierownicy działów nie).
   Kierownik działu ma tylko Wyniki swojego działu — wtedy rzędu zakładek nie ma.

   Wyniki (właściciel 2026-12-10: „Wskaźniki i Wyniki chyba powinny być w jednej rozbudowanej
   i przebudowanej sekcji”; „Jedna reguła »Zadania w terminie«”; „Wskaźniki bez powtórzeń”; „Te same słowa i okresy”).

   Jedna sekcja zamiast dwóch ekranów:
     * JEDEN wybór okresu na górze dla całej sekcji: Ta zmiana · Dziś · Tydzień · Miesiąc · Zakres (dawne Wskaźniki miały Ta zmiana /
       Dziś / Wczoraj / Zakres, Wyniki — Dziś / Tydzień / Miesiąc / Zakres; „Wczoraj” = Zakres z jednym dniem). Domyślnie „Dziś”,
       zakres dat pamiętany do końca dnia zakładu (ten sam klucz co dawne Wskaźniki: hala.panel.zakres — HalaMiary.pamiecZakresu).
     * filtr Dział i Osoba (zadania), skróty do części: Zakład · Działy · Osoby · Jakość · Awarie — po jednym bloku na temat.
     * Zadania (Zakład, Działy, Osoby, „Do Excela”) liczy WYŁĄCZNIE HalaWyniki (../wspolne/wyniki.js): jedna reguła „Zadania w terminie”
       — wg TERMINU w okresie, jak dotąd w Wynikach (to samo „Moje wyniki” w GK Produkcja, UR i KJ). Nic w bazie się nie zmienia.
     * Jakość i Awarie — wskazniki.js (Panel.wynikiZakladu: Hala.wskaznikiOkresu, dłuższe okresy serwer).
   Kto: kierownik zakładu, Menedżer i Prezes — wszystko; kierownik działu — zadania swojego działu, a od 11.12 (R3, właściciel: „tak, tylko
   swój dział”) Lider UR także Awarie, Kierownik KJ — Jakość; serwer liczy im tylko ich dział (GET /api/v1/panel/wskazniki, pole `dzialy`).
   Lider Magazynu — same zadania działu. Raportów i Plików kierownik działu nie ma. Stare adresy (#wskazniki, #wyniki,
   #statystyki, #raporty) prowadzą tutaj — ADRESY niżej. Układ zakładek Statystyk: komentarz nad #wyniki w index.html. */
(() => {
  'use strict';
  const P = window.Panel;
  const { hala, W, $, esc } = P;
  const M = window.HalaMiary;
  const HW = window.HalaWyniki;

  const pamiec = M.pamiecZakresu('panel', () => hala.teraz());
  const zapis = pamiec.czytaj();
  // Właściciel 2026-12-10: domyślnie „Miesiąc” (wyniki zespołu podsumowuje się za miesiąc); zapamiętany zakres ma pierwszeństwo.
  const st = { okres: zapis.wybrany ? 'zakres' : 'miesiac', zakres: { od: zapis.od, do: zapis.do }, blad: '', dzial: '', osoba: '', zakladka: 'wyniki', wszystkieZadania: false };
  const inneOtwarte = { tak: false };       // „Co jest w »Inne«” pod kołem wad — rozwinięcie przeżywa przerysowania
  let ostatnie = '';                        // ostatnio narysowany HTML — bez zmian nie podmieniamy (fokus, przewinięcie)

  const role = () => (hala.pracownik && hala.pracownik.role) || [];
  // Jakość i Awarie (dawne Wskaźniki): kierownik zakładu, Menedżer, Prezes — jak pokazAnalityke w panel.js.
  const pelny = () => role().some(r => r === 'kierownik' || r === 'admin') || Hala.jestPrezesem(role());
  const procent = v => (v === null || v === undefined ? '—' : `${v} %`);

  /* Okno wybranego okresu {od, do, nazwa} w czasie zakładu albo null (Ta zmiana poza zmianą, zły zakres). */
  function oknoOkresu(d) {
    if (st.okres === 'zmiana') {
      const o = W.oknoWskaznikow('zmiana', d.teraz, d.zmiana);
      return o && { od: o.od, do: o.do, nazwa: `${o.nazwa || 'Ta zmiana'} · ${Hala.dataGodzina(o.od)} – ${W.godzina(o.do)}` };
    }
    if (st.okres === 'zakres') {
      const z = M.zakres(st.zakres.od, st.zakres.do);
      return z.blad ? null : { od: z.od, do: z.do, nazwa: `Zakres · ${z.opis} (${z.dni} ${z.dni === 1 ? 'dzień' : 'dni'})` };
    }
    return HW.okno(st.okres === 'dzis' ? 'dzien' : st.okres, d.teraz);
  }

  /* Opcje HalaWyniki.licz dla ekranu (te same dla kafelków, listy zadań osoby i arkusza „Zadania osób”). */
  const opcjeLicz = (d, dost, okno) => ({ od: okno.od, do: okno.do, teraz: d.teraz, miesiac: HW.okno('miesiac', d.teraz), slowniki: d.slowniki,
    dzialy: dost.dzialy, dzial: st.dzial || '' });

  /* Tabela Działów albo Osób — te same kolumny i ta sama kolejność co kafelki zakładu (Zadania w terminie, Zrobione, Po terminie,
     Niezrobione, W toku, Średnio dziennie, Wzięte bez przypisania, Zwrócone); Osoby dodatkowo „Urlop” (dni urlopu w okresie —
     właściciel 2026-12-10; tylko na ekranie, CSV bez zmian). Telefon: wiersz jako karta (CSS .tabela-osob, data-et), zera schowane. */
  // Brak średniej (żaden termin jeszcze nie minął) — „—” jak na kafelku; na telefonie bez tej pozycji (klasa zero).
  const liczbaPl = v => (v === null || v === undefined ? '' : String(v).replace('.', ','));
  const srednio = x => (x.srednio === null || x.srednio === undefined
    ? '<td data-et="Średnio dziennie" class="zero">—</td>' : `<td data-et="Średnio dziennie">${esc(liczbaPl(x.srednio))}</td>`);
  // Audyt 11.12 (P3): „0” jako tekst był prawdą dla klasy zero — na telefonie wisiało „Zwrócone 0”. Zero zostaje liczbą 0.
  const zwrocone = x => (x.zwrocone || x.zwroconePozycje ? `${x.zwrocone}${x.zwroconePozycje ? ` (+${x.zwroconePozycje} poz.)` : ''}` : 0);
  function tabela(wiersze, zDzialem, wybrana, urlop) {
    const td = (et, v, klasa) => `<td data-et="${esc(et)}" class="${v ? (klasa || '') : 'zero'}">${esc(v)}</td>`;
    return `<div class="tabela-przewijana"><table class="tabela-osob tabela-wynikow${zDzialem ? '' : ' bez-dzialu'}">
      <thead><tr><th>${zDzialem ? 'Osoba' : 'Dział'}</th>${zDzialem ? '<th>Dział</th>' : ''}<th>Zadania w terminie</th><th>Zrobione</th><th>Po terminie</th><th>Niezrobione</th><th>W toku</th><th>Średnio dziennie</th><th title="Wzięte bez przypisania">Bez przypisania</th><th>Zwrócone</th>${urlop ? '<th>Urlop</th>' : ''}</tr></thead>
      <tbody>${wiersze.map(x => `<tr${wybrana && x.kod === wybrana ? ' class="wybrana"' : ''}><td class="osoba">${esc(x.nazwa)}</td>${zDzialem ? `<td class="dzial">${esc(x.dzial)}</td>` : ''}
        <td data-et="Zadania w terminie" class="termin ${x.proc === null ? '' : x.proc >= 80 ? 'dobrze' : 'zle'}" title="${esc(x.ocenione ? `${x.wTerminie} z ${x.ocenione}` : 'brak zadań z terminem do oceny')}">${esc(procent(x.proc))}<span class="wyniki-pasek" aria-hidden="true"><i class="${x.proc !== null && x.proc >= 80 ? 'dobrze' : ''}" style="width:${x.proc === null ? 0 : x.proc}%"></i></span></td>
        <td data-et="Zrobione">${esc(`${x.zrobione}/${x.zadane}`)}</td>${td('Po terminie', x.poTerminie)}${td('Niezrobione', x.niewykonane, 'zle')}${td('W toku', x.wToku)}${srednio(x)}
        ${td('Wzięte bez przypisania', x.wziete)}${td('Zwrócone', zwrocone(x))}${urlop ? td('Urlop', (u => (u ? `${u} ${u === 1 ? 'dzień' : 'dni'}` : ''))(urlop(x))) : ''}</tr>`).join('')}</tbody></table></div>`;
  }

  const czesc = (kod, tytul, tresc, dopisek) => `<section class="wyniki-czesc" data-czesc-wynikow="${kod}">
      <h3 class="wyniki-naglowek">${esc(tytul)}${dopisek ? ` <span class="slaby">${esc(dopisek)}</span>` : ''}</h3>${tresc}</section>`;

  /* Filtry Dział / Osoba (zakres kierownika działu — tylko jego działy). Zwraca nazwę zestawu („Cały zakład”, nazwa działu, „Moje działy”). */
  function filtry(d, dost) {
    const f = $('wyniki-filtry');
    const dzialyDost = ((d.stale && d.stale.dzialy) || []).filter(x => !dost.dzialy || dost.dzialy.includes(x.kod));
    if (dost.dzialy && dost.dzialy.length === 1 && !st.dzial) st.dzial = dost.dzialy[0];
    const kodyRol = new Set((st.dzial ? dzialyDost.filter(x => x.kod === st.dzial) : dzialyDost).flatMap(x => x.role || []));
    const osoby = (d.pracownicy || []).filter(p => p && (p.role || []).some(r => kodyRol.has(r)));
    const opcjeD = (dost.dzialy && dost.dzialy.length === 1 ? '' : '<option value="">wszystkie</option>') + dzialyDost.map(x => `<option value="${esc(x.kod)}">${esc(x.nazwa)}</option>`).join('');
    const opcjeO = '<option value="">wszyscy</option>' + osoby.map(p => `<option value="${esc(p.id)}">${esc(p.nazwa)}</option>`).join('');
    if (f.dzial.dataset.html !== opcjeD) { f.dzial.innerHTML = opcjeD; f.dzial.dataset.html = opcjeD; }
    if (f.osoba.dataset.html !== opcjeO) { f.osoba.innerHTML = opcjeO; f.osoba.dataset.html = opcjeO; }
    if (st.osoba && !osoby.some(p => p.id === st.osoba)) st.osoba = '';
    f.dzial.value = st.dzial; f.osoba.value = st.osoba;
    const dz = dzialyDost.find(x => x.kod === st.dzial);
    return dz ? dz.nazwa : dost.dzialy ? 'Moje działy' : 'Cały zakład';
  }

  // Do „Pobierz” — te same liczby co na ekranie; ostatnieDane — lista i opcje licz (arkusz „Zadania osób”).
  let ostatnieWiersze = null, ostatnieOkno = null, ostatnieDane = null;

  /* Zakładki dostępne tej osobie (kolejność jak w index.html). */
  function zakladki() {
    const z = ['wyniki', 'ludzie'];      // właściciel 19.12: „Ludzie” (KPI osób) — każdy, kto ma KPI; kogo widać, liczy serwer
    if (pelny()) z.push('raporty');
    if (window.HalaEksport && window.HalaEksport.dlaRol(role()).length) z.push('pliki');
    return z;
  }
  /* Wybrana zakładka: widoczne części, podświetlenie i „Pobierz” w nagłówku (CSS po data-zakladka). Bez prawa — Wyniki. */
  function ustawZakladke() {
    const dost = zakladki();
    if (!dost.includes(st.zakladka)) st.zakladka = 'wyniki';
    $('wyniki').dataset.zakladka = st.zakladka;
    $('statystyki-zakladki').hidden = dost.length < 2;
    for (const b of document.querySelectorAll('#statystyki-zakladki [data-zakladka]')) {
      b.hidden = !dost.includes(b.dataset.zakladka);
      b.setAttribute('aria-pressed', String(b.dataset.zakladka === st.zakladka));
    }
    for (const c of document.querySelectorAll('#wyniki [data-czesc-statystyk]')) c.hidden = c.dataset.czescStatystyk !== st.zakladka;
  }

  /* Pliki: domyślne daty „od 1. do dziś” liczone przy otwarciu zakładki i po północy (audyt 11.12, P4 — rysowane raz przy logowaniu
     zostawały z dnia logowania). Ręcznie wpisane daty zostają (HalaEksport.wybor). Nie co zdarzenie — przerysowanie zamyka kalendarz daty. */
  let plikiNaDzien = '';
  function odswiezPliki(zawsze) {
    if (!window.HalaEksport || !$('eksport-raporty')) return;
    const dzis = window.HalaEksport.okres(hala.teraz()).do;
    if (!zawsze && dzis === plikiNaDzien) return;
    plikiNaDzien = dzis;
    // Okno „Eksport” (14.12) i pod nim „Zestawienia” (dawne „Do Excela”, ten sam okres co okno) — daty domyślne za „dziś”, ręcznie wpisane zostają.
    if (window.PanelEksport) window.PanelEksport.rysuj($('eksport-okno'), hala, { komunikat: (t, r) => P.komunikat(t, r), zestawienia: $('eksport-raporty') });
  }

  function rysuj(d) {
    ustawZakladke();
    if (st.zakladka === 'pliki') odswiezPliki(false);
    if (st.zakladka === 'raporty') { P.rysujRaporty(d); rysujNieMoge(); return; }
    if (st.zakladka === 'wyniki') rysujWyniki(d);
    if (st.zakladka === 'ludzie') rysujLudzie(d);
  }

  /* „Ludzie” (właściciel 19.12, KPI zastępuje Statystyki): Moje KPI i karty osób, które widzi rola (serwer: hala_kpi.widoczni_w_kpi —
     kierownictwo wszystkich, kierownik działu swoich). Okres ten sam co w zakładce „Zakład” (domyślnie Miesiąc). */
  let ostatnieLudzie = '';
  function rysujLudzie(d) {
    const el = $('ludzie-tresc');
    if (!el) return;
    const okno = oknoOkresu(d) || HW.okno('miesiac', d.teraz);
    $('ludzie-opis').textContent = `Okres jak w zakładce „Zakład”: ${okno.nazwa}`;
    const dane = HW.kpiZespolu ? HW.kpiZespolu(hala, okno, () => { if (!$('wyniki').hidden && st.zakladka === 'ludzie') P.narysuj(); }) : { brakTrasy: true };
    const html = dane && dane.brakTrasy ? '<p class="slaby">KPI osób będzie dostępne po aktualizacji serwera.</p>' : HW.sekcjaZespolu(dane);
    if (html !== ostatnieLudzie) { el.innerHTML = html; ostatnieLudzie = html; }
  }

  const CZESCI_KPI_ZAKLADU = ['przeglady', 'kj', 'dyscyplina', 'magazyn', 'rcp'];
  /* Części z GET /api/v1/panel/kpi-zakladu za dni okresu (cały zakład — bez filtra działu i osoby). Pamięć 5 min w PanelKpiZakladu. */
  function kpiZakladuHtml(okno) {
    const K = window.PanelKpiZakladu, dni = K.dni(okno, Hala.dzienZakladu);
    const w = K.wczytaj(hala, dni.od, dni.do, () => { if (!$('wyniki').hidden && st.zakladka === 'wyniki') P.narysuj(); });
    const dopisek = [(st.dzial || st.osoba) ? 'cały zakład' : '', K.dopisekDni ? K.dopisekDni(okno, dni, Hala.zLokalnego) : ''].filter(Boolean).join(' · ');
    if (w && w.brakTrasy) return '';
    if (!w || w.blad) {
      const t = w ? w.blad : 'Liczę na serwerze…';
      return CZESCI_KPI_ZAKLADU.slice(0, 1).map(k => czesc(k, 'Wskaźniki zakładu', `<p class="pusto">${esc(t)}</p>`)).join('');
    }
    return K.czesci(w.dane).map(c => czesc(c.kod, c.tytul, c.html, dopisek)).join('');
  }

  function rysujWyniki(d) {
    const el = $('wyniki-tresc');
    const stale = d.stale || {};
    const dost = HW.dostep(role(), stale);
    // R3 (11.12): Lider UR widzi też Awarie, Kierownik KJ — Jakość (tylko swój dział); pełny wgląd — obie części.
    const czesciZakladu = P.wynikiZakladu.czesciDlaRol ? P.wynikiZakladu.czesciDlaRol(role()) : (pelny() ? ['jakosc', 'awarie'] : []);
    const zJakoscia = czesciZakladu.length > 0;
    const pob = $('wyniki-pobierz');
    if (pob) pob.hidden = true;      // wraca w rysujPobieranie(), gdy są policzone wiersze (inaczej plik ze starych liczb)
    for (const b of document.querySelectorAll('#wyniki-okresy [data-okres]')) b.setAttribute('aria-pressed', String(b.dataset.okres === st.okres));
    if (HW.pokazWybranyOkres) HW.pokazWybranyOkres($('wyniki-okresy'));      // telefon: wybrany okres cały widoczny w przewijanym rzędzie
    const pole = $('wyniki-zakres');
    pole.hidden = st.okres !== 'zakres';
    // Pola dat rysujemy tylko, gdy ich nie ma — przerysowanie po zdarzeniu z hali nie może skasować wpisywanej daty.
    if (st.okres === 'zakres' && !pole.firstElementChild) pole.innerHTML = M.poleZakresu(st.zakres, st.blad);
    const pokaz = html => { if (html !== ostatnie) { el.innerHTML = html; ostatnie = html; } };
    if (dost.tryb !== 'zarzad' && !zJakoscia) {
      $('wyniki-filtry').hidden = true; $('wyniki-kotwice').hidden = true; $('wyniki-opis').textContent = '';
      pokaz('<p class="pusto">Ten ekran widzą Kierownik zakładu, Menedżer i kierownicy działów.</p>');
      return;
    }
    $('wyniki-filtry').hidden = false; $('wyniki-kotwice').hidden = false;
    const nazwaRazem = filtry(d, dost);
    const okno = oknoOkresu(d);
    if (st.okres === 'zakres' && st.blad) { $('wyniki-opis').textContent = ''; pokaz(''); return; }
    if (!okno) {
      $('wyniki-opis').textContent = '';
      pokaz(st.okres === 'zakres' ? '<p class="pusto">Wybierz daty „od” i „do” i dotknij „Pokaż”.</p>'
        : '<p class="pusto">Teraz nie trwa żadna zmiana — wybierz „Dziś”.</p>');
      return;
    }
    $('wyniki-opis').textContent = okno.nazwa;

    // ---- Zadania: Zakład, Działy, Osoby (HalaWyniki — jedna reguła).
    const dane = HW.zadaniaOkresu(hala, 'zarzad', okno, st.okres === 'dzis' ? 'dzien' : st.okres,
      () => { if (!$('wyniki').hidden) P.narysuj(); });
    let html = '', dzialyWidoczne = false;
    ostatnieWiersze = null;
    if (!dane) html += czesc('zaklad', 'Zakład', '<p class="pusto">Liczę na serwerze…</p>');
    else {
      const wynik = HW.licz(dane.lista, opcjeLicz(d, dost, okno));
      const wiersze = HW.wiersze(wynik, { stale, pracownicy: d.pracownicy, nazwaRazem });
      ostatnieWiersze = wiersze; ostatnieOkno = okno; ostatnieDane = { lista: dane.lista, opcje: opcjeLicz(d, dost, okno) };
      const wybrana = st.osoba ? wiersze.find(x => x.rodzaj === 'Osoba' && x.kod === st.osoba) : null;
      const glowne = wybrana || wiersze[0];
      let zaklad = dane.ostrzezenia.map(t => `<p class="wyniki-uwaga">${esc(t)}</p>`).join('');
      if (st.osoba && !wybrana) zaklad += '<p class="pusto">Ta osoba nie ma zadań w tym okresie.</p>';
      zaklad += glowne.zadane || glowne.wMiesiacu ? HW.kafelki(glowne, HW.MIESIACE[Hala.lokalny(d.teraz).miesiac - 1])
        : '<p class="pusto">Brak zadań w tym okresie.</p>';
      // Kierownik działu nie widzi zakładu — jego pierwsza część nazywa się „Dział” (skrót też), reszta ma „Zakład”.
      // Audyt 11.12 (P2, właściciel): wybrana osoba — nagłówek to jej imię (nie „Zakład — imię”), pod kafelkami lista jej zadań z okresu
      // (te same zadania i ta sama reguła co kafelki — HW.mojeZadania), spóźnione i niewykonane na czerwono.
      if (st.osoba) {
        const nazwa = wybrana ? wybrana.nazwa : ((d.pracownicy || []).find(p => p.id === st.osoba) || {}).nazwa || st.osoba;
        zaklad += HW.listaZadan(HW.mojeZadania(dane.lista, Object.assign(opcjeLicz(d, dost, okno), { osoba: st.osoba })), st.wszystkieZadania, 'Zadania');
        html += czesc('zaklad', nazwa, zaklad, wybrana && wybrana.dzial ? wybrana.dzial : '');
      } else html += czesc('zaklad', dost.dzialy ? 'Dział' : 'Zakład', zaklad, nazwaRazem === 'Cały zakład' ? '' : `— ${nazwaRazem}`);
      const dzialy = wiersze.filter(x => x.rodzaj === 'Dział'), osoby = wiersze.filter(x => x.rodzaj === 'Osoba');
      // Działy — gdy nie wybrano jednego działu i jest ich więcej niż jeden (jeden dział = to samo co kafelki wyżej).
      dzialyWidoczne = !st.dzial && dzialy.length > 1;
      if (dzialyWidoczne) html += czesc('dzialy', 'Działy', tabela(dzialy, false));
      // Właściciel 2026-12-10 (decyzja 4): Wyniki do Excela (.xlsx) i PDF obok dotychczasowego CSV — jedno menu „Pobierz ▾” (GKPliki,
      // ten sam wzór w Panelu SP i GK Flota). CSV zostaje bez zmian (ten sam plik, data-w-csv → HW.pobierzCsv). Bez modułu — stary przycisk.
      // Przegląd spójności 10.12 (właściciel): menu stoi w nagłówku karty „Wyniki” po prawej, jak „Pobierz” w Raportach zmian —
      // rysowane raz (rysujPobieranie), przerysowanie liczb nie zamyka otwartego menu.
      html += czesc('osoby', 'Osoby', osoby.length ? tabela(osoby, true, st.osoba, x => HW.dniUrlopu(d.slowniki, x.kod, okno.od, okno.do)) : '<p class="pusto">Brak zadań z osobą w tym okresie.</p>');
    }

    // ---- Jakość i Awarie (dawne Wskaźniki) — tylko kierownik zakładu, Menedżer, Prezes. Nie zależą od filtra działu i osoby.
    if (zJakoscia) {
      const c = P.wynikiZakladu.czesci(d, okno, { inneOtwarte: inneOtwarte.tak, czesci: pelny() ? null : czesciZakladu });
      const dopisek = [c.zrodlo, pelny() && (st.dzial || st.osoba) ? 'cały zakład' : ''].filter(Boolean).join(' · ');
      for (const [kod, tytul] of [['jakosc', 'Jakość'], ['awarie', 'Awarie']]) {
        if (czesciZakladu.includes(kod)) html += czesc(kod, tytul, c.gotowe ? c[kod] : `<p class="pusto">${esc(c.tekst)}</p>`, c.gotowe ? dopisek : '');
      }
    }
    // ---- Właściciel 19.12: wskaźniki kierownictwa z huba (kpi-zakladu.js) — przeglądy i usterki, KJ, dyscyplina, magazyn, RCP.
    const kz = pelny() && window.PanelKpiZakladu ? kpiZakladuHtml(okno) : null;
    if (kz) html += kz;
    for (const b of document.querySelectorAll('#wyniki-kotwice [data-kotwica]')) {
      const k = b.dataset.kotwica;
      b.hidden = k === 'dzialy' ? !dzialyWidoczne : (k === 'jakosc' || k === 'awarie') ? !czesciZakladu.includes(k)
        : CZESCI_KPI_ZAKLADU.includes(k) ? !kz : false;
      if (k === 'zaklad') b.textContent = st.osoba ? 'Osoba' : dost.dzialy ? 'Dział' : 'Zakład';
    }
    pokaz(html);
    rysujPobieranie();
  }

  /* „Pobierz” w nagłówku karty (jak Raporty zmian): Excel, PDF i dotychczasowy CSV z tych samych wierszy co ekran. Widać je tylko, gdy są
     policzone wiersze (ostatnieWiersze) i rola ma zestawienia; znaczniki rysowane raz, żeby przerysowanie nie zamykało otwartego menu. */
  function rysujPobieranie() {
    const el = $('wyniki-pobierz');
    if (!el) return;
    const moze = HW.mozeEksport(role());
    if (moze && !el.firstElementChild) {
      el.innerHTML = window.GKPliki && window.PanelPliki
        ? window.GKPliki.menu({ grupy: [{ co: 'wyniki', formaty: ['xlsx', 'pdf', 'csv'], atrybuty: { csv: 'data-w-csv' } }], klasa: 'do-prawej' })
        : `<button type="button" data-w-csv>${window.GKIkony ? `<span class="ik">${window.GKIkony.html('pobierz', 16)}</span>` : ''}Do Excela (CSV)</button>`;
    }
    el.hidden = !moze || !ostatnieWiersze;
  }

  /* Arkusz „Zadania osób” (audyt 11.12, właściciel): każda osoba z tabeli Osób i jej zadania z okresu — ta sama reguła co kafelki. */
  function zadaniaOsob() {
    if (!ostatnieDane || !ostatnieWiersze) return [];
    return ostatnieWiersze.filter(x => x.rodzaj === 'Osoba' && (!st.osoba || x.kod === st.osoba)).map(x => ({ osoba: x.nazwa, dzial: x.dzial,
      zadania: HW.mojeZadania(ostatnieDane.lista, Object.assign({}, ostatnieDane.opcje, { osoba: x.kod })) }));
  }

  // ------------------------------------------------------------ Raporty zmian: okres od–do (audyt 11.12, właściciel)
  /* Domyślnie wczoraj i dziś z pamięci Panelu (jak dotąd, bez sieci też). Inny okres — najwyżej MAKS_DNI_RAPORTOW dni, zamknięte zmiany
     z serwera (GET /api/v1/stan/zmiana_linii?od= — jak Próby), raport należy do dnia zmiany z jej numeru („RRRR-MM-DD/kod”).
     Panel.zmianyRaportow() → { zmiany, filtr, opis, domyslny, tekst? } — rysuje panel.js (lista i „Pobierz” PDF/Word). */
  const MAKS_DNI_RAPORTOW = 31;
  const DOBA = 86400000;
  const dwa = n => String(n).padStart(2, '0');
  const dzienZ = ms => { const l = Hala.lokalny(ms); return `${l.rok}-${dwa(l.miesiac)}-${dwa(l.dzien)}`; };
  const msDnia = t => { const [r, m, dz] = t.split('-').map(Number); return Hala.zLokalnego(r, m, dz, 0, 0); };
  const dataPl = t => t.split('-').reverse().join('.');
  const rap = { od: '', do: '', blad: '' };          // puste od/do = domyślny okres liczony przy każdym rysowaniu (po północy sam się przesuwa)
  const rapSerwer = new Map(), rapWToku = new Set();
  async function pobierzZmiany(odIso) {
    if (rapWToku.has(odIso)) return;
    rapWToku.add(odIso);
    try {
      const w = await hala.pobierzStan('zmiana_linii', { od: odIso, limit: 5000 });
      rapSerwer.set(odIso, { zmiany: w.obiekty || [] });
      const uciete = W.komunikatUciecia(w);
      if (uciete) P.komunikat('Raporty: ' + uciete, 'uwaga');
      setTimeout(() => rapSerwer.delete(odIso), 5 * 60000);
    } catch (e) {
      rapSerwer.set(odIso, { zmiany: null, blad: P.komunikatBledu(e) });
      setTimeout(() => rapSerwer.delete(odIso), 60000);
    } finally { rapWToku.delete(odIso); P.narysuj(); }
  }
  function okresRaportow(teraz) {
    const l = Hala.lokalny(teraz);
    const dzis = dzienZ(teraz), wczoraj = dzienZ(Hala.zLokalnego(l.rok, l.miesiac, l.dzien - 1, 12, 0));
    return rap.od && rap.do ? { od: rap.od, do: rap.do, domyslny: false, wczoraj } : { od: wczoraj, do: dzis, domyslny: true, wczoraj };
  }
  function formularzRaportow(o) {
    const f = $('raporty-okres');
    if (!f) return;
    if (!f.contains(document.activeElement)) { if (f.od.value !== o.od) f.od.value = o.od; if (f.do.value !== o.do) f.do.value = o.do; }
    f.querySelector('[data-raporty-domyslnie]').hidden = o.domyslny;
    const b = f.querySelector('[data-raporty-blad]');
    if (b.textContent !== rap.blad) b.textContent = rap.blad;
  }
  /* Sprawdzenie okresu (czysta funkcja — test w testuj.py przez Panel.okresRaportowZPol). */
  function okresRaportowZPol(od, do_) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(od || '') || !/^\d{4}-\d{2}-\d{2}$/.test(do_ || '')) return { blad: 'Podaj daty od i do.' };
    if (od > do_) return { blad: 'Data „od” jest po dacie „do”.' };
    const dni = Math.round((msDnia(do_) - msDnia(od)) / DOBA) + 1;
    if (dni > MAKS_DNI_RAPORTOW) return { blad: `Najwyżej ${MAKS_DNI_RAPORTOW} dni naraz.` };
    return { od, do: do_ };
  }
  P.okresRaportowZPol = okresRaportowZPol;
  P.zmianyRaportow = () => {
    const teraz = hala.teraz();
    const o = okresRaportow(teraz);
    formularzRaportow(o);
    const opis = o.domyslny ? 'wczoraj i dziś' : o.od === o.do ? dataPl(o.od) : `${dataPl(o.od)}–${dataPl(o.do)}`;
    if (o.domyslny) return { zmiany: hala.obiekty('zmiana_linii'), filtr: null, opis, domyslny: true, od: o.od, do: o.do };
    const filtr = r => { const dzien = String(r.zmiana || '').slice(0, 10); return dzien >= o.od && dzien <= o.do; };
    let zmiany = hala.obiekty('zmiana_linii');
    if (o.od < o.wczoraj) {
      // Raport zamyka zmianę po jej końcu — szukamy od dnia wcześniej (zmieniono >= od), resztę wybiera filtr po dniu zmiany.
      const odIso = new Date(msDnia(o.od) - DOBA).toISOString();
      const z = rapSerwer.get(odIso);
      if (!z) { pobierzZmiany(odIso); return { zmiany: [], filtr, opis, domyslny: false, od: o.od, do: o.do, tekst: 'Wczytuję raporty z serwera…' }; }
      if (!z.zmiany) return { zmiany: [], filtr, opis, domyslny: false, od: o.od, do: o.do, tekst: z.blad || 'Brak danych z serwera.' };
      const jest = new Set(zmiany.map(x => x.id));
      zmiany = zmiany.concat(z.zmiany.filter(x => !jest.has(x.id)));
    }
    return { zmiany, filtr, opis, domyslny: false, od: o.od, do: o.do };
  };

  // ------------------------------------------------------------ zdarzenia (kontenery stałe — przerysowanie podmienia tylko treść)
  $('wyniki-okresy').addEventListener('click', ev => {
    const b = ev.target.closest('[data-okres]');
    if (!b) return;
    st.okres = b.dataset.okres; st.blad = '';
    pamiec.zapisz({ od: st.zakres.od, do: st.zakres.do, wybrany: st.okres === 'zakres' });
    $('wyniki-zakres').innerHTML = '';
    P.narysuj();
  });
  // „Pokaż”: sprawdzenie dat (od ≤ do, najwyżej 366 dni) — błąd zostaje przy polach, a liczby znikają, żeby nikt nie wziął liczb
  // poprzedniego zakresu za nowe.
  $('wyniki-zakres').addEventListener('submit', ev => {
    ev.preventDefault();
    const f = ev.target, z = M.zakres(f.od.value, f.do.value);
    st.blad = z.blad || '';
    if (!z.blad) { st.zakres = { od: f.od.value, do: f.do.value }; pamiec.zapisz({ od: f.od.value, do: f.do.value, wybrany: true }); }
    $('wyniki-zakres').innerHTML = M.poleZakresu(z.blad ? { od: f.od.value, do: f.do.value } : st.zakres, st.blad);
    P.narysuj();
  });
  $('wyniki-filtry').addEventListener('change', () => { const f = $('wyniki-filtry'); st.dzial = f.dzial.value; st.osoba = f.osoba.value; st.wszystkieZadania = false; P.narysuj(); });
  $('wyniki-tresc').addEventListener('click', ev => { if (ev.target.closest('[data-w-wszystkie]')) { st.wszystkieZadania = true; P.narysuj(); } });
  $('wyniki-filtry').addEventListener('submit', ev => ev.preventDefault());
  $('wyniki-kotwice').addEventListener('click', ev => {
    const b = ev.target.closest('[data-kotwica]');
    const cel = b && $('wyniki-tresc').querySelector(`[data-czesc-wynikow="${b.dataset.kotwica}"]`);
    if (cel) cel.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
  $('wyniki-tresc').addEventListener('toggle', ev => { if (ev.target.matches && ev.target.matches('details.wyniki-inne')) inneOtwarte.tak = ev.target.open; }, true);
  $('wyniki-pobierz').addEventListener('click', ev => {
    if (!ev.target.closest('[data-w-csv]') || !ostatnieWiersze) return;
    HW.pobierzCsv(ostatnieWiersze, ostatnieOkno, (t, r) => P.komunikat(t, r));
  });
  // Excel i PDF — te same wiersze i te same kolumny co CSV (HW.NAGLOWKI), liczby jako liczby. CSV obsługuje słuchacz wyżej.
  if (window.GKPliki && window.PanelPliki) window.GKPliki.podepnij($('wyniki-pobierz'), async w => {
    if (w.format === 'csv' || !ostatnieWiersze) return;
    const PP = window.PanelPliki;
    const dok = PP.dokumentWynikow(ostatnieWiersze, ostatnieOkno, HW.NAGLOWKI, undefined, zadaniaOsob());
    const plik = `gk-wyniki-${PP.dzienZakladu(ostatnieOkno.od)}-${PP.dzienZakladu(ostatnieOkno.do - 1)}`;
    try { const r = await window.GKPliki.zapisz(w.format, dok, plik); if (!r.druk) P.komunikat(`Pobrano: ${r.nazwa}`, 'ok'); }
    catch (e) { P.komunikat((e && e.message) || 'Nie udało się zapisać pliku.', 'blad'); }
  });
  M.podlacz($('wyniki'));

  if ($('raporty-okres')) {
    $('raporty-okres').addEventListener('submit', ev => {
      ev.preventDefault();
      const f = ev.target, w = okresRaportowZPol(f.od.value, f.do.value);
      rap.blad = w.blad || '';
      if (!w.blad) { rap.od = w.od; rap.do = w.do; }
      P.narysuj();
    });
    $('raporty-okres').addEventListener('click', ev => {
      if (!ev.target.closest('[data-raporty-domyslnie]')) return;
      rap.od = ''; rap.do = ''; rap.blad = '';
      P.narysuj();
    });
  }

  /* 1.51.0 (właściciel 17.12): Raporty → „Nie mogę” za miesiąc. Dane z huba (GET /api/v1/panel/nie-moge — każde naciśnięcie „Nie mogę”),
     wczytane przy pierwszym otwarciu i po zmianie miesiąca (nie przy każdym zdarzeniu z hali). Pobierz: Excel/PDF/Word/CSV jak zestawienia
     (HalaEksport rodzaj „nie_moge” — ten sam wybór wpisów w hubie). Bez sieci — zdanie zamiast tabeli. */
  const nm = { miesiac: '', dane: null, blad: '', wczytuje: false, dla: '', kiedy: 0 };
  const tdNm = (et, v) => `<td data-et="${esc(et)}">${esc(v)}</td>`;
  function htmlNieMoge() {
    if (nm.blad) return `<p class="slaby">${esc(nm.blad)}</p>`;
    if (!nm.dane) return '<p class="slaby">Wczytuję…</p>';
    const w = W.nieMogeWidok(nm.dane);
    if (w.pusto) return '<p class="slaby">W tym miesiącu nikt nie użył „Nie mogę”.</p>';
    return `<p class="slaby okres-opis">${esc(w.podsumowanie)}</p>
      <div class="tabela-przewijana"><table class="tabela-osob tabela-wynikow bez-dzialu nie-moge-osoby">
        <thead><tr><th>Osoba</th><th>Ile razy</th><th>Rodzaje</th></tr></thead>
        <tbody>${w.osoby.map(o => `<tr><td class="osoba">${esc(o.nazwa)}</td>${tdNm('Ile razy', o.ile)}${tdNm('Rodzaje', o.rodzaje)}</tr>`).join('')}</tbody></table></div>
      <div class="tabela-przewijana"><table class="tabela-osob tabela-wynikow nie-moge-lista">
        <thead><tr><th>Zadanie</th><th>Kiedy</th><th>Osoba</th><th>Dział</th><th>Rodzaj</th><th>Opis</th></tr></thead>
        <tbody>${w.lista.map(x => `<tr><td class="osoba">${esc(x.zadanie)}</td>${tdNm('Kiedy', x.kiedy)}${tdNm('Osoba', x.osoba)}${tdNm('Dział', x.dzial)}${tdNm('Rodzaj', x.rodzaj)}${tdNm('Opis', x.opis)}</tr>`).join('')}</tbody></table></div>`;
  }
  async function wczytajNieMoge(m) {
    nm.wczytuje = true; nm.blad = ''; nm.dla = m.kod; nm.kiedy = Date.now();
    try {
      const r = await hala.zapytaj('GET', `/api/v1/panel/nie-moge?od=${m.od}&do=${m.do}`);
      if (nm.dla === m.kod) nm.dane = r || {};
    } catch (e) {
      if (nm.dla === m.kod) nm.blad = (e && e.kod) ? (e.message || 'Nie udało się wczytać.') : 'Raport wymaga połączenia z serwerem. Sprawdź sieć i otwórz Raporty jeszcze raz.';
    }
    if (nm.dla === m.kod) nm.wczytuje = false;
    if ($('nie-moge-tresc')) $('nie-moge-tresc').innerHTML = htmlNieMoge();
  }
  function rysujNieMoge() {
    const f = $('nie-moge-filtr'), el = $('nie-moge-tresc');
    if (!f || !el || !W.miesiaceNieMoge) return;
    const miesiace = W.miesiaceNieMoge(hala.teraz());
    if (!miesiace.some(m => m.kod === nm.miesiac)) nm.miesiac = miesiace[0].kod;
    const opcje = miesiace.map(m => `<option value="${esc(m.kod)}">${esc(m.nazwa)}</option>`).join('');
    if (f.miesiac.dataset.html !== opcje) { f.miesiac.innerHTML = opcje; f.miesiac.dataset.html = opcje; }
    f.miesiac.value = nm.miesiac;
    const pob = f.querySelector('[data-nie-moge-pobierz]');
    if (pob && !pob.dataset.gotowe && window.GKPliki && window.HalaEksport) {
      pob.dataset.gotowe = '1';
      pob.innerHTML = window.GKPliki.menu({ grupy: [{ co: 'zestawienie', formaty: ['xlsx', 'pdf', 'docx', 'csv'] }] });
      window.GKPliki.podepnij(pob, x => {
        const m = W.miesiaceNieMoge(hala.teraz()).find(y => y.kod === nm.miesiac);
        return m && window.HalaEksport.pobierzZestawienie(hala, 'nie_moge', m.od, m.do, x.format, (t, r) => P.komunikat(t, r));
      });
    }
    const m = miesiace.find(x => x.kod === nm.miesiac);
    // Inny miesiąc — wczytaj; po błędzie (bez sieci) ponów najwyżej co 30 s, nie przy każdym zdarzeniu z hali.
    if (nm.dla !== m.kod || (nm.blad && !nm.wczytuje && Date.now() - nm.kiedy > 30000)) { nm.dane = null; wczytajNieMoge(m); }
    const html = htmlNieMoge();
    if (el.innerHTML !== html) el.innerHTML = html;
  }
  if ($('nie-moge-filtr')) {
    $('nie-moge-filtr').addEventListener('change', ev => {
      if (!ev.target || ev.target.name !== 'miesiac') return;
      nm.miesiac = ev.target.value; nm.dla = ''; nm.dane = null;
      rysujNieMoge();
    });
    $('nie-moge-filtr').addEventListener('submit', ev => ev.preventDefault());
  }

  $('statystyki-zakladki').addEventListener('click', ev => {
    const b = ev.target.closest('[data-zakladka]');
    if (!b || b.hidden) return;
    st.zakladka = b.dataset.zakladka;
    ustawZakladke();
    if (st.zakladka === 'pliki') odswiezPliki(true);
    if (P.zapamietajEkran) P.zapamietajEkran();     // P29: po F5 ta sama zakładka
    P.narysuj();
  });

  /* Otwarcie Statystyk na zakładce (kafelek „Zmiany bez raportu” → Raporty, stare adresy, pamięć ekranu po F5). */
  P.pokazStatystyki = zakladka => {
    if (zakladka) st.zakladka = zakladka;
    const t = document.querySelector('.zakladki [data-widok="wyniki"]');
    if (t && !t.hidden) t.click();
  };

  /* Stare i nowe adresy (#statystyki, #wyniki, #wskazniki, #raporty — zakładki przeglądarki, linki) otwierają Statystyki; #raporty na Raportach. */
  const ADRESY = { '#statystyki': 'wyniki', '#wyniki': 'wyniki', '#wskazniki': 'wyniki', '#raporty': 'raporty' };
  function adres() {
    if (!ADRESY[location.hash] || !hala.zalogowany()) return;
    const t = document.querySelector('.zakladki [data-widok="wyniki"]');
    if (!t || t.hidden) return;
    const z = ADRESY[location.hash];
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* stara przeglądarka */ }
    P.pokazStatystyki(z);
  }
  window.addEventListener('hashchange', adres);
  hala.na('slowniki', () => setTimeout(adres, 0));

  P.widoki.wyniki = { rysuj, zakladki, zakladka: () => st.zakladka };
})();
