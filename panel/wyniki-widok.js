/* GK Produkcja — sekcja KPI w Panelu (kod widoku 'wyniki'). Trzy zakładki:
     * Wyniki — JEDEN ekran sterowany filtrami (właściciel 1.01.2027: „Nie rób zbyt dużo zakładek, wolę, żeby więcej zależało od mojego
       filtrowania”): Pokaż · Okres · Dział · Osoba · Sortuj. Naraz widać jeden temat, domyślnie „Praca osób” — liczby i dowody
       z huba (praca-osob.js, GET /api/v1/panel/praca-osob; filtry liczy serwer, więc działają na wszystko na ekranie i w pliku).
       Pozostałe tematy: Czas pracy (te same osoby i filtry), Jakość, Awarie i przeglądy, Magazyn (cały zakład — bez Działu i Osoby).
       Dawne „Ludzie”, skróty do części i bloki jeden pod drugim zniknęły; „Dyscyplina zmian” to te same liczby co Praca osób.
     * Raporty — raporty zmian, próby jakościowe i „Nie mogę” (panel.js: rysujRaporty, proby.js), „Pobierz” PDF/Word w nagłówku;
     * Eksport (kod `pliki`) — okno Eksport (eksport-okno.js) i pod nim zestawienia (HalaEksport).
   Raporty mają kierownik zakładu, Menedżer i Prezes; kierownik działu — same Wyniki swojego działu (zakres pilnuje serwer).
   Okres: 12 miesięcy po nazwie, Dziś, Ten tydzień, Zakres dat (pamiętany do końca dnia zakładu — hala.panel.zakres, HalaMiary).
   Stare adresy (#wskazniki, #wyniki, #statystyki, #raporty) prowadzą tutaj — ADRESY niżej. */
(() => {
  'use strict';
  const P = window.Panel;
  const { hala, W, $, esc } = P;
  const M = window.HalaMiary;
  const HW = window.HalaWyniki;
  const PO = window.PanelPraca;

  const pamiec = M.pamiecZakresu('panel', () => hala.teraz());
  const zapis = pamiec.czytaj();
  // okres: '' = bieżący miesiąc (liczony przy każdym rysowaniu, więc 1. dnia miesiąca sam się przesuwa) | RRRR-MM | dzis | tydzien | zakres.
  const st = { temat: 'praca', okres: zapis.wybrany ? 'zakres' : '', zakres: { od: zapis.od, do: zapis.do }, blad: '', dzial: '', osoba: '', sort: 'niezrobione',
    lista: '', dzien: '', wszystkieLista: false, wszystkieNikt: false, bezOtwarte: false, zakladka: 'wyniki' };
  const inneOtwarte = { tak: false };       // „Co jest w »Inne«” pod kołem wad — rozwinięcie przeżywa przerysowania
  let ostatnie = '';                        // ostatnio narysowany HTML — bez zmian nie podmieniamy (fokus, przewinięcie)

  const role = () => (hala.pracownik && hala.pracownik.role) || [];
  // Raporty i tematy całego zakładu: kierownik zakładu, Menedżer, Prezes — jak pokazAnalityke w panel.js.
  const pelny = () => role().some(r => r === 'kierownik' || r === 'admin') || Hala.jestPrezesem(role());

  const czesc = (kod, tytul, tresc, dopisek) => `<section class="wyniki-czesc" data-czesc-wynikow="${kod}">
      <h3 class="wyniki-naglowek">${esc(tytul)}${dopisek ? ` <span class="slaby">${esc(dopisek)}</span>` : ''}</h3>${tresc}</section>`;

  // ------------------------------------------------------------ filtry
  /* Tematy tej osoby. Kierownik działu: praca swoich ludzi, Lider UR także awarie, Kierownik KJ — jakość (R3, 11.12). */
  function tematy() {
    const t = [['praca', 'Praca osób']], cz = P.wynikiZakladu.czesciDlaRol(role());
    if (pelny()) t.push(['czas', 'Czas pracy']);
    if (cz.includes('jakosc')) t.push(['jakosc', 'Jakość']);
    if (cz.includes('awarie')) t.push(['awarie', pelny() ? 'Awarie i przeglądy' : 'Awarie']);
    if (pelny()) t.push(['magazyn', 'Magazyn']);
    return t;
  }
  const zOsobami = () => st.temat === 'praca' || st.temat === 'czas';
  /* Okno wybranego okresu { od, do (ms, koniec wyłącznie), odData, doData (dni zakładu, włącznie), nazwa } albo null (zły zakres). */
  function oknoOkresu(d) {
    if (st.okres === 'zakres') {
      const z = M.zakres(st.zakres.od, st.zakres.do);
      return z.blad ? null : { od: z.od, do: z.do, odData: z.odData, doData: z.doData, nazwa: z.opis };
    }
    if (st.okres === 'dzis' || st.okres === 'tydzien') {
      const o = HW.okno(st.okres === 'dzis' ? 'dzien' : 'tydzien', d.teraz), odData = M.dzien(o.od), doData = M.dzien(o.do - 1);
      return { od: o.od, do: o.do, odData, doData, nazwa: odData === doData ? M.dataPl(odData) : `${M.dataPl(odData)} – ${M.dataPl(doData)}` };
    }
    const mies = W.miesiaceNieMoge(d.teraz), m = mies.find(x => x.kod === st.okres) || mies[0], z = M.zakres(m.od, m.do);
    return { od: z.od, do: z.do, odData: m.od, doData: m.do, nazwa: m === mies[0] ? `${m.nazwa}, do dziś` : m.nazwa };
  }
  /* Opcje list podmieniamy tylko, gdy się zmieniły — przerysowanie po zdarzeniu z hali nie zamyka otwartej listy. */
  const opcje = (pole, lista) => {
    const html = lista.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('');
    if (pole.dataset.html !== html) { pole.innerHTML = html; pole.dataset.html = html; }
  };
  const znane = new Map();      // dział → osoby z odpowiedzi serwera (np. kierownik, który sam zrobił zadanie) — też do wyboru na liście
  function filtry(d, dost) {
    const f = $('wyniki-filtry'), t = tematy();
    if (!t.some(x => x[0] === st.temat)) st.temat = 'praca';
    opcje(f.temat, t);
    f.temat.closest('label').hidden = t.length < 2;
    const mies = W.miesiaceNieMoge(d.teraz);
    if (/^\d/.test(st.okres) && !mies.some(m => m.kod === st.okres)) st.okres = '';
    opcje(f.okres, mies.map((m, i) => [i ? m.kod : '', m.nazwa]).concat([['dzis', 'Dziś'], ['tydzien', 'Ten tydzień'], ['zakres', 'Zakres dat']]));
    const dzialyDost = ((d.stale && d.stale.dzialy) || []).filter(x => !dost.dzialy || dost.dzialy.includes(x.kod));
    if (dzialyDost.length === 1) st.dzial = dzialyDost[0].kod;
    if (st.dzial && !dzialyDost.some(x => x.kod === st.dzial)) st.dzial = '';
    opcje(f.dzial, (dzialyDost.length === 1 ? [] : [['', 'wszystkie']]).concat(dzialyDost.map(x => [x.kod, x.nazwa])));
    const kodyRol = new Set((st.dzial ? dzialyDost.filter(x => x.kod === st.dzial) : dzialyDost).flatMap(x => x.role || []));
    // Usuniętych kont nie ma na liście (właściciel 1.01.2027).
    const osoby = (d.pracownicy || []).filter(p => p && !p.usuniety && (p.role || []).some(r => kodyRol.has(r)));
    const lista = new Map(osoby.map(p => [p.id, p.nazwa]));
    for (const [id, nazwa] of znane.get(st.dzial) || []) lista.set(id, nazwa);
    if (st.osoba && !lista.has(st.osoba)) st.osoba = '';
    opcje(f.osoba, [['', 'wszyscy']].concat([...lista].sort((a, b) => String(a[1]).localeCompare(String(b[1]), 'pl'))));
    opcje(f.sort, PO.SORTOWANIE);
    f.temat.value = st.temat; f.okres.value = st.okres; f.dzial.value = st.dzial; f.osoba.value = st.osoba; f.sort.value = st.sort;
    // Filtr, który na ten temat nie działa, nie stoi na ekranie (jakość, awarie i magazyn są liczone dla całego zakładu).
    f.dzial.closest('label').hidden = !zOsobami(); f.osoba.closest('label').hidden = !zOsobami();
    f.sort.closest('label').hidden = st.temat !== 'praca' || !!st.osoba;
  }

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
  }
  const ponow = () => { if (!$('wyniki').hidden && st.zakladka === 'wyniki') P.narysuj(); };

  // ------------------------------------------------------------ dane „Praca osób” z serwera
  /* Pamięć wg osoby zalogowanej i wszystkich filtrów: liczby zawsze należą do tego, co jest wybrane. Starsze niż 2 min pokazujemy dalej,
     a w tle liczymy od nowa; po błędzie ponawiamy po 30 s, nie przy każdym zdarzeniu z hali. */
  const PRACA_MS = 120000;
  const praca = new Map(), pracaWToku = new Set();
  const adresPracy = (okno, szczegoly) => `/api/v1/panel/praca-osob?${new URLSearchParams(Object.assign({ od: okno.odData, do: okno.doData },
    st.dzial ? { dzial: st.dzial } : {}, st.osoba ? { osoba: st.osoba } : {}, szczegoly ? { szczegoly: '1' } : {}))}`;
  function danePracy(okno) {
    const adres = adresPracy(okno, !!st.osoba || (st.temat === 'praca' && !!st.lista)), klucz = `${(hala.pracownik && hala.pracownik.id) || ''}|${adres}`, w = praca.get(klucz), dzial = st.dzial;
    if ((!w || Date.now() - w.kiedy > (w.blad ? 30000 : PRACA_MS)) && !pracaWToku.has(klucz)) {
      pracaWToku.add(klucz);
      hala.zapytaj('GET', adres).then(dane => {
        praca.set(klucz, { dane, kiedy: Date.now() });
        if (praca.size > 30) praca.delete(praca.keys().next().value);
        const z = znane.get(dzial) || new Map();
        for (const o of dane.osoby || []) z.set(o.id, o.nazwa);
        znane.set(dzial, z);
      }).catch(e => praca.set(klucz, { dane: w && w.dane, kiedy: Date.now(), blad: e && e.kod === 404 ? 'Ten raport będzie dostępny po aktualizacji serwera.'
        : e && e.kod ? P.komunikatBledu(e) : 'Ten raport liczy serwer, a teraz nie ma połączenia. Spróbuj za chwilę.' }))
        .then(() => { pracaWToku.delete(klucz); ponow(); });
    }
    return w || null;
  }

  // Do „Pobierz” — dane i filtry tego, co widać; null, gdy nie ma czego zapisać.
  let doPliku = null;
  let poRysowaniu = null;       // przewinięcie po narysowaniu — dane osoby przychodzą z serwera chwilę po kliknięciu

  function pracaHtml(okno) {
    const w = danePracy(okno);
    if (!w) {
      // Lista po kliknięciu liczby potrzebuje szczegółów — do ich przyjścia zostają te same liczby, z „Wczytuję listę…”.
      const bez = !st.osoba && st.lista ? praca.get(`${(hala.pracownik && hala.pracownik.id) || ''}|${adresPracy(okno, false)}`) : null;
      if (bez && bez.dane) { doPliku = { okno }; return PO.ekranOsob(bez.dane, st); }
      return '<p class="pusto">Liczę na serwerze…</p>';
    }
    if (!w.dane) return `<p class="pusto">${esc(w.blad)}</p>`;
    doPliku = { okno };
    return (w.blad ? `<p class="wyniki-uwaga">${esc(w.blad)} Liczby z ${esc(W.godzina(Date.parse(w.dane.czas_serwera)))}.</p>` : '')
      + (st.osoba ? PO.ekranOsoby(w.dane, st.osoba, st) : st.temat === 'czas' ? PO.ekranCzasu(w.dane) : PO.ekranOsob(w.dane, st));
  }

  /* Części z GET /api/v1/panel/kpi-zakladu (cały zakład): kody = części PanelKpiZakladu.czesci pokazywane w temacie. */
  function kpiZakladuHtml(okno, kody) {
    const K = window.PanelKpiZakladu;
    if (!K || !pelny()) return '';
    const w = K.wczytaj(hala, okno.odData, okno.doData, ponow);
    if (w && w.brakTrasy) return '';
    if (!w || w.blad) return `<p class="pusto">${esc(w ? w.blad : 'Liczę na serwerze…')}</p>`;
    return K.czesci(w.dane).filter(c => kody.includes(c.kod)).map(c => czesc(c.kod, c.tytul, c.html)).join('');
  }
  function zakladHtml(d, okno) {
    if (st.temat === 'magazyn') return kpiZakladuHtml(okno, ['magazyn']);
    const c = P.wynikiZakladu.czesci(d, okno, { inneOtwarte: inneOtwarte.tak, czesci: pelny() ? null : P.wynikiZakladu.czesciDlaRol(role()) });
    return czesc(st.temat, st.temat === 'jakosc' ? 'Jakość' : 'Awarie', c.gotowe ? c[st.temat] : `<p class="pusto">${esc(c.tekst)}</p>`, c.gotowe ? c.zrodlo : '')
      + kpiZakladuHtml(okno, [st.temat === 'jakosc' ? 'kj' : 'przeglady']);
  }

  function rysujWyniki(d) {
    const el = $('wyniki-tresc'), dost = HW.dostep(role(), d.stale || {});
    const pokaz = html => {
      if (html !== ostatnie) { el.innerHTML = html; ostatnie = html; }
      rysujPobieranie();
      if (poRysowaniu && el.querySelector('[data-czesc-wynikow]')) { const f = poRysowaniu; poRysowaniu = null; f(); }
    };
    doPliku = null;
    if (dost.tryb !== 'zarzad') {
      $('wyniki-filtry').hidden = true; $('wyniki-zakres').hidden = true; $('wyniki-opis').textContent = '';
      pokaz('<p class="pusto">Ten ekran widzą Kierownik zakładu, Menedżer i kierownicy działów.</p>');
      return;
    }
    $('wyniki-filtry').hidden = false;
    filtry(d, dost);
    const pole = $('wyniki-zakres');
    pole.hidden = st.okres !== 'zakres';
    // Pola dat rysujemy tylko, gdy ich nie ma — przerysowanie po zdarzeniu z hali nie może skasować wpisywanej daty.
    if (st.okres === 'zakres' && !pole.firstElementChild) pole.innerHTML = M.poleZakresu(st.zakres, st.blad);
    const okno = oknoOkresu(d);
    if (!okno || (st.okres === 'zakres' && st.blad)) { $('wyniki-opis').textContent = ''; pokaz('<p class="pusto">Wybierz daty „od” i „do” i dotknij „Pokaż”.</p>'); return; }
    // Pełny miesiąc mówi już lista „Okres” — zdanie tylko wtedy, gdy dodaje dni albo zakres (cały zakład).
    const pelnyMiesiac = /^\d/.test(st.okres);
    $('wyniki-opis').textContent = [pelnyMiesiac ? '' : `Okres: ${okno.nazwa}`, zOsobami() ? '' : 'Cały zakład'].filter(Boolean).join(' · ');
    pokaz(zOsobami() ? pracaHtml(okno) : zakladHtml(d, okno));
  }

  /* „Pobierz” w nagłówku karty: Excel, PDF i CSV z tych samych filtrów co ekran. Znaczniki rysowane raz — przerysowanie liczb nie zamyka
     otwartego menu. Role jak dotąd (HW.mozeEksport — kierownik działu plików nie ma). */
  function rysujPobieranie() {
    const el = $('wyniki-pobierz');
    if (!el) return;
    const moze = HW.mozeEksport(role()) && window.GKPliki;
    if (moze && !el.firstElementChild) el.innerHTML = window.GKPliki.menu({ grupy: [{ co: 'praca', formaty: ['xlsx', 'pdf', 'csv'] }], klasa: 'do-prawej' });
    el.hidden = !moze || !doPliku;
  }
  const bezOgonkow = t => t.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[^a-z0-9 ]/g, '').trim().replace(/ +/g, '-');
  async function pobierzPrace(format) {
    if (!doPliku) return;
    const { okno } = doPliku, f = $('wyniki-filtry'), osoba = st.osoba;
    const nazwaDzialu = st.dzial ? f.dzial.selectedOptions[0].textContent : '', nazwaOsoby = osoba ? f.osoba.selectedOptions[0].textContent : '';
    const plik = ['gk-praca-osob', st.dzial, okno.odData, okno.doData].filter(Boolean).join('-');
    try {
      const dane = await hala.zapytaj('GET', adresPracy(okno, true));      // z dowodami wszystkich osób; filtry te same co na ekranie
      const dok = PO.dokument(dane, { okres: okno.nazwa, filtr: nazwaDzialu ? `dział: ${nazwaDzialu}` : osoba ? '' : 'wszystkie działy', sort: st.sort, osoba, format, kiedy: new Date(hala.teraz()) });
      const r = await window.GKPliki.zapisz(format, dok, plik + (nazwaOsoby ? '-' + bezOgonkow(nazwaOsoby) : ''));
      if (!r.druk) P.komunikat(`Pobrano: ${r.nazwa}`, 'ok');
    } catch (e) { P.komunikat(e && e.kod ? P.komunikatBledu(e) : (e && e.message) || 'Nie udało się zapisać pliku.', 'blad'); }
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
  const odNowa = () => { st.lista = ''; st.dzien = ''; st.wszystkieLista = false; st.wszystkieNikt = false; };
  // Lista stoi niżej niż kliknięta liczba — przewijamy do niej, gdy jest poza ekranem (po wczytaniu rysuje się w tym samym miejscu).
  const doListy = () => { const g = document.querySelector('#wyniki-tresc [data-czesc-wynikow="lista"]'); if (g && (g.getBoundingClientRect().top > window.innerHeight - 120 || g.getBoundingClientRect().top < 0)) g.scrollIntoView({ block: 'start' }); };
  const naGore = () => { const g = $('wyniki-filtry'); if (g.getBoundingClientRect().top < 0) g.scrollIntoView({ block: 'start' }); };
  $('wyniki-filtry').addEventListener('change', () => {
    const f = $('wyniki-filtry'), okres = f.okres.value;
    if (okres !== st.okres) {
      st.blad = '';
      pamiec.zapisz({ od: st.zakres.od, do: st.zakres.do, wybrany: okres === 'zakres' });
      $('wyniki-zakres').innerHTML = '';
    }
    Object.assign(st, { temat: f.temat.value || st.temat, okres, dzial: f.dzial.value, osoba: f.osoba.value, sort: f.sort.value || st.sort });
    odNowa();
    P.narysuj();
  });
  $('wyniki-filtry').addEventListener('submit', ev => ev.preventDefault());
  $('wyniki-tresc').addEventListener('click', ev => {
    const b = ev.target.closest('[data-praca-osoba], [data-praca-wroc], [data-praca-lista], [data-praca-dzien], [data-praca-wiecej]');
    if (!b) return;
    const x = b.dataset;
    let przewin = null;
    if (x.pracaOsoba !== undefined) { st.osoba = x.pracaOsoba; odNowa(); st.lista = x.pracaLista || ''; przewin = st.lista ? doListy : naGore; }
    else if (x.pracaWroc !== undefined) { st.osoba = ''; odNowa(); przewin = naGore; }
    else if (x.pracaLista !== undefined) {
      const kafel = b.classList.contains('praca-kafel');
      st.lista = kafel && st.lista === x.pracaLista ? '' : x.pracaLista;      // drugi raz ten sam kafel — zamyka
      st.wszystkieLista = false;
      if (kafel && st.lista) przewin = doListy;
    } else if (x.pracaDzien !== undefined) { st.dzien = st.dzien === x.pracaDzien ? '' : x.pracaDzien; st.wszystkieLista = false; if (st.dzien) { st.lista = ''; przewin = doListy; } }
    else if (x.pracaWiecej === 'nikt') st.wszystkieNikt = true;
    else st.wszystkieLista = true;
    poRysowaniu = przewin;
    P.narysuj();
  });
  $('wyniki-tresc').addEventListener('toggle', ev => { if (ev.target.matches && ev.target.matches('details.wyniki-inne')) { if (ev.target.dataset.pracaOtwarte) st.bezOtwarte = ev.target.open; else inneOtwarte.tak = ev.target.open; } }, true);
  if (window.GKPliki) window.GKPliki.podepnij($('wyniki-pobierz'), w => pobierzPrace(w.format));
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
