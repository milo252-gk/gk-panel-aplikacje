/* Panel Zarządczy GK — sekcja „Statystyki” (właściciel 2026-12-10, wieczór: „Raporty też do sekcji Wskaźniki… kompletna sekcja, gdzie
   można sprawdzić dane, statystyki i generować pliki”; „Wskaźniki → Statystyki”). Trzy zakładki (kod widoku 'wyniki' bez zmian):
     * Wyniki — opis niżej;
     * Raporty — raporty zmian z dwóch dni i próby jakościowe (panel.js: rysujRaporty, proby.js), „Pobierz” PDF/Word w nagłówku;
     * Pliki — zestawienia „Do Excela” (HalaEksport; rysuje panel.js raz na sesję).
   Raporty mają kierownik zakładu, Menedżer i Prezes (jak dawna zakładka Raporty), Pliki — role z HalaEksport.dlaRol (Prezes nie).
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
   Kto: kierownik zakładu, Menedżer i Prezes — wszystko; kierownik działu (lider UR, kierownik KJ) — zadania swojego działu, bez Jakości
   i Awarii (jak dawniej: Wskaźników nie widział, serwer i tak odmawia GET /api/v1/panel/wskazniki). Stare adresy (#wskazniki, #wyniki,
   #statystyki, #raporty) prowadzą tutaj — ADRESY niżej. Układ zakładek Statystyk: komentarz nad #wyniki w index.html. */
(() => {
  'use strict';
  const P = window.Panel;
  const { hala, W, $, esc } = P;
  const M = window.HalaMiary;
  const HW = window.HalaWyniki;

  const pamiec = M.pamiecZakresu('panel', () => hala.teraz());
  const zapis = pamiec.czytaj();
  // Właściciel 2026-12-10: domyślnie „Miesiąc” (premie liczy się za miesiąc); zapamiętany zakres ma pierwszeństwo.
  const st = { okres: zapis.wybrany ? 'zakres' : 'miesiac', zakres: { od: zapis.od, do: zapis.do }, blad: '', dzial: '', osoba: '', zakladka: 'wyniki' };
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
      return o && { od: o.od, do: o.do, nazwa: `${o.nazwa || 'Ta zmiana'} · ${W.dataKrotka(o.od)} ${W.godzina(o.od)} – ${W.godzina(o.do)}` };
    }
    if (st.okres === 'zakres') {
      const z = M.zakres(st.zakres.od, st.zakres.do);
      return z.blad ? null : { od: z.od, do: z.do, nazwa: `Zakres · ${z.opis} (${z.dni} ${z.dni === 1 ? 'dzień' : 'dni'})` };
    }
    return HW.okno(st.okres === 'dzis' ? 'dzien' : st.okres, d.teraz);
  }

  /* Tabela Działów albo Osób — te same kolumny i ta sama kolejność co kafelki zakładu (Zadania w terminie, Wykonane, Po terminie,
     Niewykonane, W toku, Średnio dziennie, Wzięte bez przypisania, Zwrócone); Osoby dodatkowo „Urlop” (dni urlopu w okresie —
     właściciel 2026-12-10; tylko na ekranie, CSV bez zmian). Telefon: wiersz jako karta (CSS .tabela-osob, data-et), zera schowane. */
  // Brak średniej (żaden termin jeszcze nie minął) — „—” jak na kafelku; na telefonie bez tej pozycji (klasa zero).
  const liczbaPl = v => (v === null || v === undefined ? '' : String(v).replace('.', ','));
  const srednio = x => (x.srednio === null || x.srednio === undefined
    ? '<td data-et="Średnio dziennie" class="zero">—</td>' : `<td data-et="Średnio dziennie">${esc(liczbaPl(x.srednio))}</td>`);
  function tabela(wiersze, zDzialem, wybrana, urlop) {
    const td = (et, v, klasa) => `<td data-et="${esc(et)}" class="${v ? (klasa || '') : 'zero'}">${esc(v)}</td>`;
    return `<div class="tabela-przewijana"><table class="tabela-osob tabela-wynikow${zDzialem ? '' : ' bez-dzialu'}">
      <thead><tr><th>${zDzialem ? 'Osoba' : 'Dział'}</th>${zDzialem ? '<th>Dział</th>' : ''}<th>Zadania w terminie</th><th>Wykonane</th><th>Po terminie</th><th>Niewykonane</th><th>W toku</th><th>Średnio dziennie</th><th>Wzięte bez przypisania</th><th>Zwrócone</th>${urlop ? '<th>Urlop</th>' : ''}</tr></thead>
      <tbody>${wiersze.map(x => `<tr${wybrana && x.kod === wybrana ? ' class="wybrana"' : ''}><td class="osoba">${esc(x.nazwa)}</td>${zDzialem ? `<td class="dzial">${esc(x.dzial)}</td>` : ''}
        <td data-et="Zadania w terminie" class="termin ${x.proc === null ? '' : x.proc >= 80 ? 'dobrze' : 'zle'}" title="${esc(x.ocenione ? `${x.wTerminie} z ${x.ocenione}` : 'brak zadań z terminem do oceny')}">${esc(procent(x.proc))}<span class="wyniki-pasek" aria-hidden="true"><i class="${x.proc !== null && x.proc >= 80 ? 'dobrze' : ''}" style="width:${x.proc === null ? 0 : x.proc}%"></i></span></td>
        <td data-et="Wykonane">${esc(`${x.zrobione}/${x.zadane}`)}</td>${td('Po terminie', x.poTerminie)}${td('Niewykonane', x.niewykonane, 'zle')}${td('W toku', x.wToku)}${srednio(x)}
        ${td('Wzięte bez przypisania', x.wziete)}${td('Zwrócone', x.zwrocone + (x.zwroconePozycje ? ` (+${x.zwroconePozycje} poz.)` : ''))}${urlop ? td('Urlop', (u => (u ? `${u} ${u === 1 ? 'dzień' : 'dni'}` : ''))(urlop(x))) : ''}</tr>`).join('')}</tbody></table></div>`;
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

  let ostatnieWiersze = null, ostatnieOkno = null;      // do „Do Excela (CSV)” — te same liczby co na ekranie

  /* Zakładki dostępne tej osobie (kolejność jak w index.html). */
  function zakladki() {
    const z = ['wyniki'];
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

  function rysuj(d) {
    ustawZakladke();
    if (st.zakladka === 'raporty') { P.rysujRaporty(d); return; }
    if (st.zakladka === 'wyniki') rysujWyniki(d);
  }

  function rysujWyniki(d) {
    const el = $('wyniki-tresc');
    const stale = d.stale || {};
    const dost = HW.dostep(role(), stale);
    const zJakoscia = pelny();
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
      const wynik = HW.licz(dane.lista, { od: okno.od, do: okno.do, teraz: d.teraz, miesiac: HW.okno('miesiac', d.teraz), slowniki: d.slowniki,
        dzialy: dost.dzialy, dzial: st.dzial || '' });
      const wiersze = HW.wiersze(wynik, { stale, pracownicy: d.pracownicy, nazwaRazem });
      ostatnieWiersze = wiersze; ostatnieOkno = okno;
      const wybrana = st.osoba ? wiersze.find(x => x.rodzaj === 'Osoba' && x.kod === st.osoba) : null;
      const glowne = wybrana || wiersze[0];
      let zaklad = dane.ostrzezenia.map(t => `<p class="wyniki-uwaga">${esc(t)}</p>`).join('');
      if (st.osoba && !wybrana) zaklad += '<p class="pusto">Ta osoba nie ma zadań w tym okresie.</p>';
      zaklad += glowne.zadane || glowne.wMiesiacu ? HW.kafelki(glowne, HW.MIESIACE[Hala.lokalny(d.teraz).miesiac - 1])
        : '<p class="pusto">Brak zadań w tym okresie.</p>';
      // Kierownik działu nie widzi zakładu — jego pierwsza część nazywa się „Dział” (skrót też), reszta ma „Zakład”.
      html += czesc('zaklad', dost.dzialy ? 'Dział' : 'Zakład', zaklad, wybrana ? `— ${wybrana.nazwa}${wybrana.dzial ? ` (${wybrana.dzial})` : ''}` : nazwaRazem === 'Cały zakład' ? '' : `— ${nazwaRazem}`);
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
      const c = P.wynikiZakladu.czesci(d, okno, { inneOtwarte: inneOtwarte.tak });
      const dopisek = [c.zrodlo, st.dzial || st.osoba ? 'cały zakład' : ''].filter(Boolean).join(' · ');
      html += c.gotowe ? czesc('jakosc', 'Jakość', c.jakosc, dopisek) + czesc('awarie', 'Awarie', c.awarie, dopisek)
        : czesc('jakosc', 'Jakość', `<p class="pusto">${esc(c.tekst)}</p>`) + czesc('awarie', 'Awarie', `<p class="pusto">${esc(c.tekst)}</p>`);
    }
    for (const b of document.querySelectorAll('#wyniki-kotwice [data-kotwica]')) {
      const k = b.dataset.kotwica;
      b.hidden = k === 'dzialy' ? !dzialyWidoczne : (k === 'jakosc' || k === 'awarie') ? !zJakoscia : false;
      if (k === 'zaklad') b.textContent = dost.dzialy ? 'Dział' : 'Zakład';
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
  $('wyniki-filtry').addEventListener('change', () => { const f = $('wyniki-filtry'); st.dzial = f.dzial.value; st.osoba = f.osoba.value; P.narysuj(); });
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
    const dok = PP.dokumentWynikow(ostatnieWiersze, ostatnieOkno, HW.NAGLOWKI);
    const plik = `gk-wyniki-${PP.dzienZakladu(ostatnieOkno.od)}-${PP.dzienZakladu(ostatnieOkno.do - 1)}`;
    try { const r = await window.GKPliki.zapisz(w.format, dok, plik); if (!r.druk) P.komunikat(`Pobrano: ${r.nazwa}`, 'ok'); }
    catch (e) { P.komunikat((e && e.message) || 'Nie udało się zapisać pliku.', 'blad'); }
  });
  M.podlacz($('wyniki'));

  $('statystyki-zakladki').addEventListener('click', ev => {
    const b = ev.target.closest('[data-zakladka]');
    if (!b || b.hidden) return;
    st.zakladka = b.dataset.zakladka;
    ustawZakladke();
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
