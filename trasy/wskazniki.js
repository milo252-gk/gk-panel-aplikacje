/* GK Strefa Płyt — ekran „KPI” (19.12.2026, właściciel: „Skoro jest zakładka KPI to statystyki możemy usunąć — nie ma co powielać”).
   Dawne „Statystyki” (noc 10/11.12: Wskaźniki + Raporty biura, ten sam układ co Statystyki w Panelu Zarządczym GK) i dawne „KPI”
   (18.12: cele sprzedaży na tydzień) w jednym ekranie. U góry zakładki z podkreśleniem, w każdej liczby, tabele i „Pobierz”:
   - Cele — realizacja celów KPI na tydzień i Sygnały rytmu (sprzedaz.js → SprzedazUI.rysujKpi): każdy, kto widzi KPI (widziKpi);
   - Sprzedaż — Marża i aktywność, Faktury transportowe, Prospecting, Spotkania i telefony (sprzedaz.js): Szef Sprzedaży, Menedżer,
     Prezes. „Tygodniowa realizacja KPI” jest tylko w Celach (do 19.12 była też tu — ta sama tabela dwa razy);
   - Dostawy — biuro, Szef Sprzedaży, Menedżer, Prezes, Podgląd Spedycji; pigułki części: Dostawy (dawne Wskaźniki; podział na kierowców
     i „Pobierz dostawy” tylko Szef), Godziny i kilometry i Terminowość planowania (Szef, Menedżer, Prezes), Do sprawdzenia (biuro);
   - Klienci — klienci bez dostaw (jak Dostawy);
   - Eksport — zdjęcia (ZIP), raport PDF, Excel tras i dawne zestawienia (Szef Sprzedaży, Menedżer, Prezes).
   Uprawnienia jak dotąd — serwer egzekwuje te same 403. Handlowiec i Przedstawiciel mają tylko Cele (bez paska zakładek), Spedytor —
   Cele, Dostawy i Klienci. Każda część ma swój okres, jak dotąd (Dostawy: Dziś…Zakres zapamiętany do końca dnia; raport pracy: od–do;
   planowanie: miesiące; Cele i Marża: miesiące). Stare adresy #statystyki, #wskazniki, #raporty (biuro), #planowanie → tutaj
   (app.js → STARE_EKRANY). Parametr „czesc” jak w dawnych Statystykach (dostawy, praca, planowanie, sprawdzenie, klienci, pliki,
   sprzedaz) plus „cele” — bez nowych kluczy pamięci (wybrana część pamiętana do odświeżenia strony). */
const CZESCI_DOSTAW = [
  { id: 'dostawy', napis: 'Dostawy' },
  { id: 'praca', napis: 'Godziny i kilometry', admin: true },
  { id: 'planowanie', napis: 'Terminowość planowania', admin: true },
  { id: 'sprawdzenie', napis: 'Do sprawdzenia', biuro: true },
];
const ZAKLADKI_KPI = [
  { id: 'cele', napis: 'Cele' },
  // 15.12.2026 (projekt Sprzedaży §4): analityka sprzedaży (sprzedaz.js) — Szef Sprzedaży, Menedżer, Prezes.
  { id: 'sprzedaz', napis: 'Sprzedaż', sprzedaz: true },
  { id: 'dostawy', napis: 'Dostawy', statystyki: true },
  // Poprawki 11.12 (decyzje właściciela 4 i 5): klienci bez dostaw (biuro i administrator).
  { id: 'klienci', napis: 'Klienci', statystyki: true },
  // 14.12.2026 (właściciel): okno „Eksport” — zdjęcia (ZIP), raport PDF i Excel tras z filtrami; dawne pliki pod spodem.
  // Pliki tylko Szef Sprzedaży, Menedżer i Prezes (decyzja 11.12: biuro nie pobiera, serwer 403). Kod części „pliki” bez zmian.
  { id: 'pliki', napis: 'Eksport', statystyki: true, admin: true },
];
// Dawne Statystyki widzi konto biura (Spedytor), Szef Sprzedaży, Menedżer, Prezes i Podgląd Spedycji — nie Podgląd tras.
function widziStatystykiDostaw() { return jestBiuro() && !!stan.uz && stan.uz.rola !== 'podglad'; }
function czesciDostaw() { return CZESCI_DOSTAW.filter(c => (czytaJakSzef() ? !c.biuro : !c.admin)); }   // Prezes (14.12) jak Szef — do odczytu
function zakladkiKpi() {
  const sprzedazUI = typeof SprzedazUI !== 'undefined';
  return ZAKLADKI_KPI.filter(z => (z.sprzedaz ? czytaJakSzef() && sprzedazUI
    : z.statystyki ? widziStatystykiDostaw() && (!z.admin || czytaJakSzef())
    : sprzedazUI && !!SprzedazUI.rysujKpi));
}
// Część → zakładka: cztery części Dostaw leżą w jednej zakładce; „eksport” to inna nazwa części „pliki”.
function zakladkaCzesciKpi(czesc) { return CZESCI_DOSTAW.some(c => c.id === czesc) ? 'dostawy' : czesc; }

EKRANY.kpi = {
  tytul: 'KPI',
  widac: () => typeof widziKpi === 'function' && widziKpi(),
  async rysuj(pole, param) {
    const p = param || {};
    const zakladki = zakladkiKpi();
    if (!zakladki.length) { pole.innerHTML = '<div class="pusto">Brak liczb do pokazania dla tego konta.</div>'; return; }
    let czesc = p.czesc === 'eksport' ? 'pliki' : (p.czesc || stan.kpiCzesc || 'cele');
    // Dawne „Statystyki → Sprzedaż → Tygodniowa realizacja KPI” (Pulpit, stare odnośniki) — to teraz zakładka Cele.
    if (czesc === 'sprzedaz' && p.sp && p.sp.czesc === 'kpi') czesc = 'cele';
    // Raport pracy to dla Szefa „Godziny i kilometry”, a dla biura „Do sprawdzenia” (stare adresy, zapamiętana część).
    if (czesc === 'praca' && !czytaJakSzef()) czesc = 'sprawdzenie';
    if (czesc === 'sprawdzenie' && czytaJakSzef()) czesc = 'praca';
    if (!zakladki.some(z => z.id === zakladkaCzesciKpi(czesc))) czesc = zakladki[0].id;
    const dostawy = czesciDostaw();
    if (zakladkaCzesciKpi(czesc) === 'dostawy' && !dostawy.some(c => c.id === czesc)) czesc = dostawy[0].id;
    stan.kpiCzesc = czesc;
    const zakladka = zakladkaCzesciKpi(czesc);
    // Zakładki z podkreśleniem jak „Wyniki · Raporty · Pliki” w Statystykach Panelu Zarządczego GK (owalne pigułki zostają dla
    // części Dostaw i filtrów; na telefonie pigułki części w jednym przewijanym wierszu — sp-przewijane, jak KPI → Sprzedaż). Jedna zakładka (Handlowiec, Przedstawiciel) — bez paska, ekran jak dotąd.
    pole.innerHTML = `${zakladki.length > 1 ? `<div class="zakladki-czesci czesci-statystyk" role="tablist" aria-label="KPI">
        ${zakladki.map(z => `<button type="button" class="zakladka-czesci" role="tab"
          aria-selected="${escHtml(String(z.id === zakladka))}" data-czesc="${escHtml(z.id)}">${escHtml(z.napis)}</button>`).join('')}
      </div>` : ''}
      ${zakladka === 'dostawy' && dostawy.length > 1 ? `<div class="sp-przewijane"><div class="chipy czesci-dostaw" role="group" aria-label="Dostawy — części">
        ${dostawy.map(c => `<button type="button" class="${escHtml(c.id === czesc ? 'chip wybrany' : 'chip')}" aria-pressed="${escHtml(String(c.id === czesc))}"
          data-czesc-dostaw="${escHtml(c.id)}">${escHtml(c.napis)}</button>`).join('')}
      </div></div>` : ''}
      <div id="st-tresc"></div>`;
    pole.querySelectorAll('[data-czesc]').forEach(b => b.onclick = () => {
      if (b.dataset.czesc !== zakladkaCzesciKpi(stan.kpiCzesc)) pokazEkran('kpi', { czesc: b.dataset.czesc });
    });
    pole.querySelectorAll('[data-czesc-dostaw]').forEach(b => b.onclick = () => {
      if (b.dataset.czescDostaw !== stan.kpiCzesc) pokazEkran('kpi', { czesc: b.dataset.czescDostaw });
    });
    // 17.12: na telefonie pasek zakładek przewija się poziomo — wybrana (np. „Eksport” na końcu) ma być widoczna.
    const wybrana = pole.querySelector('.zakladka-czesci[aria-selected="true"]');
    if (wybrana && wybrana.scrollIntoView) { try { wybrana.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* stara przeglądarka */ } }
    const tresc = pole.querySelector('#st-tresc');
    if (czesc === 'cele') return SprzedazUI.rysujKpi(tresc, p);
    if (czesc === 'praca') return rysujPraceKierowcow(tresc, p);
    if (czesc === 'planowanie') return rysujTerminowoscPlanowania(tresc);
    if (czesc === 'sprawdzenie') return rysujDoSprawdzenia(tresc, p);
    if (czesc === 'klienci') return rysujKlientowBezDostaw(tresc, p);
    if (czesc === 'pliki') return rysujPlikiStatystyk(tresc, p);
    if (czesc === 'sprzedaz') return SprzedazUI.rysujStatystyki(tresc, p);
    return rysujDostawy(tresc, p);
  },
};

/* Część „Dostawy” (dawny ekran „Wskaźniki”, 2026-11-18): jak dobrze jadą dostawy. Wzór: Panel Zarządczy GK — okresy „Dziś / Wczoraj /
   Ostatnie 7 dni / Ten miesiąc / Zakres”, zakres zapamiętany do końca dnia (klucz gk-trasy.wskazniki_zakres bez zmian), kafelki liczb,
   paski i tabele pod spodem, przy każdym kafelku i nagłówku „i” z definicją (miary.js). Tylko odczyt: liczby z GET /api/wskazniki
   (biuro i administrator; podział na kierowców tylko administrator). Liczy serwer (a_wskazniki w trasex.py); tu tylko rysujemy.
   „Pobierz dostawy” — te same pliki co w raporcie pracy (GET /api/eksport/dostawy.csv, Excel i PDF z tego samego CSV) za wybrany okres. */
async function rysujDostawy(pole, param) {
  MiaryTras.zamknij();     // dymek „i” z poprzedniego ekranu nie zostaje na nowym
  const dzis = dzisiaj();
  const pamiec = MiaryTras.pamiecZakresu(dzis);
  let wybor = param && param.od && param.do ? { okres: 'zakres', od: param.od, do: param.do } : pamiec.czytaj();
  let blad = '';
  const NAZWY = [['dzis', 'Dziś'], ['wczoraj', 'Wczoraj'], ['7dni', 'Ostatnie 7 dni'], ['miesiac', 'Ten miesiąc'], ['zakres', 'Zakres']];
  const proc = p => (p === null || p === undefined ? '—' : `${String(p).replace('.', ',')} %`);
  // Kafelek GK (blok GK-KAFELKI): podpis, liczba, „i” w prawym górnym rogu (nie w podpisie); stan = tylko kolor liczby.
  const kafel = (klucz, wartosc, klasa) => `<div class="${escHtml(['gk-kafelek', klasa].filter(Boolean).join(' '))}" title="${escHtml(MiaryTras.title(klucz))}">
      <span class="etykieta">${escHtml(MiaryTras.DEFINICJE[klucz].nazwa)}</span><b>${escHtml(String(wartosc))}</b>${MiaryTras.przycisk(klucz)}</div>`;
  const naglowek = (klucz, dopisek) => `<h3 title="${escHtml(MiaryTras.title(klucz))}">${escHtml(MiaryTras.DEFINICJE[klucz].nazwa)}${MiaryTras.przycisk(klucz)}${dopisek ? ` <span class="slaby male">${escHtml(dopisek)}</span>` : ''}</h3>`;
  const klasaProcentu = p => (p === null || p === undefined ? 'zero' : p >= 80 ? 'dobrze' : 'uwaga');

  pole.innerHTML = `
    <div class="wskazniki-trasy">
      <div class="chipy" id="w-okresy" role="group" aria-label="Okres">
        ${NAZWY.map(([k, n]) => `<button type="button" class="chip" data-okres="${k}">${n}</button>`).join('')}
      </div>
      <div id="w-zakres" hidden></div>
      <div id="w-tresc"></div>
    </div>`;
  MiaryTras.podlacz(pole);

  async function narysuj() {
    pole.querySelectorAll('#w-okresy .chip').forEach(b => {
      const jest = b.dataset.okres === wybor.okres;
      b.classList.toggle('wybrany', jest);
      b.setAttribute('aria-pressed', String(jest));
    });
    const poleZakresu = pole.querySelector('#w-zakres');
    poleZakresu.hidden = wybor.okres !== 'zakres';
    // Pola dat rysujemy tylko, gdy ich nie ma — przerysowanie nie może skasować wpisywanej daty.
    if (wybor.okres === 'zakres' && !poleZakresu.firstElementChild) poleZakresu.innerHTML = MiaryTras.poleZakresu(wybor, blad);
    const tresc = pole.querySelector('#w-tresc');
    const z = MiaryTras.zakres(wybor.od, wybor.do);
    if (blad || z.blad) { tresc.innerHTML = ''; return; }
    tresc.innerHTML = '<div class="pusto">Liczę…</div>';
    let d;
    try {
      d = await API.get(`/api/wskazniki?od=${z.od}&do=${z.do}`);
    } catch (e) {
      tresc.innerHTML = `<div class="karta"><h2>Nie udało się policzyć statystyk</h2><p class="slaby">${escHtml(poLudzku(e))}</p>
        <button class="glowny" id="w-ponow">Spróbuj ponownie</button></div>`;
      tresc.querySelector('#w-ponow').onclick = narysuj;
      return;
    }
    // Odpowiedź starego zapytania nie może przykryć nowszego wyboru.
    if (d.od !== wybor.od || d.do !== wybor.do) return;
    tresc.innerHTML = `
      <div class="okres-i-pobierz">
        <p class="slaby okres-opis">Zakres: ${escHtml(z.opis)} (${z.dni} ${z.dni === 1 ? 'dzień' : 'dni'})</p>
        ${menuPobierz(['dostawy'], { napis: 'Pobierz dostawy', klasa: 'do-prawej' })}
      </div>
      <div class="kafelki-liczb gk-kafelki wskazniki-kafelki" aria-label="KPI dostaw">
        ${kafel('trasy', d.trasy, d.trasy ? '' : 'zero')}
        ${kafel('punkty', d.punkty, d.punkty ? '' : 'zero')}
        ${kafel('dostarczone', d.dostarczone, d.dostarczone ? 'dobrze' : 'zero')}
        ${kafel('za_pierwszym', proc(d.proc_za_pierwszym), klasaProcentu(d.proc_za_pierwszym))}
        ${kafel('nieudane', d.nieudane, d.nieudane ? 'pilne' : 'zero')}
        ${kafel('po_nadrobieniu', d.po_nadrobieniu, d.po_nadrobieniu ? 'uwaga' : 'zero')}
        ${kafel('otwarte', d.otwarte, d.otwarte ? 'uwaga' : 'zero')}
      </div>
      ${d.punkty ? '' : '<div class="karta"><div class="pusto">W tym zakresie nie ma żadnych punktów dostaw. Wybierz inny okres.</div></div>'}
      <div class="wskazniki-dwa">
        <section class="karta">${naglowek('powody', d.nieudane ? `(${d.nieudane} z ${d.zamkniete} zamkniętych)` : '')}
          ${d.powody.map(p => `<div class="pasek-wsk"><span class="nazwa">${escHtml(p.powod)}</span>
            <span class="slupek"><i class="wada" style="width:${Math.max(2, p.proc || 0)}%"></i></span>
            <span class="liczba">${p.ile}</span><span class="slaby">${proc(p.proc)}</span></div>`).join('')
            || `<p class="pusto${d.punkty ? ' ok' : ''}">${d.punkty ? 'Bez nieudanych dostaw w tym zakresie' : 'Brak danych'}</p>`}
        </section>
        <section class="karta">${naglowek('klienci')}
          ${d.klienci.length ? `<div class="tabela-przewijana"><table class="tabela-wsk">
            <thead><tr><th>Klient</th><th>Nieudane</th><th>Punktów</th></tr></thead>
            <tbody>${d.klienci.map(k => `<tr><td>${escHtml(k.nazwa)}</td><td class="zle">${k.nieudane}</td><td>${k.punkty}</td></tr>`).join('')}</tbody>
          </table></div>` : `<p class="pusto${d.punkty ? ' ok' : ''}">${d.punkty ? 'Żaden klient nie miał nieudanej dostawy' : 'Brak danych'}</p>`}
        </section>
      </div>
      ${d.podzial_na_kierowcow === false ? '' : `<section class="karta">${naglowek('kierowcy')}
        ${d.kierowcy.length ? `<div class="tabela-przewijana"><table class="tabela-wsk">
          <thead><tr><th>Kierowca</th><th>Tras</th><th>Punktów</th><th>Dostarczone</th><th>Nieudane</th><th>Za pierwszym razem</th>
            <th title="${escHtml(MiaryTras.title('w_terminie'))}">W terminie</th></tr></thead>
          <tbody>${d.kierowcy.map(k => `<tr><td>${k.id ? `<a href="#" data-osoba="${k.id}">${escHtml(k.imie)}</a>` : escHtml(k.imie)}</td>
            <td>${k.trasy}</td><td>${k.punkty}</td><td>${k.dostarczone}</td>
            <td class="${k.nieudane ? 'zle' : ''}">${k.nieudane}</td>
            <td class="${k.proc_za_pierwszym === null ? '' : k.proc_za_pierwszym >= 80 ? 'dobrze' : 'zle'}">${proc(k.proc_za_pierwszym)}</td>
            <td class="${k.proc_w_terminie === null ? '' : k.proc_w_terminie >= 80 ? 'dobrze' : 'zle'}">${k.w_terminie} z ${k.zamkniete} · ${proc(k.proc_w_terminie)}</td></tr>`).join('')}</tbody>
        </table></div><p class="male slaby">Kliknij kierowcę, żeby zobaczyć jego dostawy.</p>` : '<p class="pusto">Brak punktów w tym zakresie</p>'}
        <div id="w-osoba"></div>
      </section>`}`;
    tresc.querySelectorAll('[data-osoba]').forEach(a => a.onclick = ev => {
      ev.preventDefault();
      rysujWynikiOsoby(tresc.querySelector('#w-osoba'), Number(a.dataset.osoba), z.od, z.do);
    });
    tresc.querySelectorAll('[data-eksport]').forEach(b => b.onclick = () => pobierzCsv('dostawy', z.od, z.do));
    if (typeof GKPliki !== 'undefined') GKPliki.podepnij(tresc, w => pobierzZestawienie(w.co, w.format, z.od, z.do));
  }

  pole.querySelectorAll('#w-okresy .chip').forEach(b => b.onclick = () => {
    const nazwa = b.dataset.okres;
    blad = '';
    if (nazwa === 'zakres') wybor = { okres: 'zakres', od: wybor.od, do: wybor.do };
    else wybor = Object.assign({ okres: nazwa }, MiaryTras.okres(nazwa, dzis));
    pamiec.zapisz(wybor);
    pole.querySelector('#w-zakres').innerHTML = '';
    narysuj();
  });
  // „Pokaż”: sprawdzenie dat (od ≤ do, najwyżej 366 dni) — błąd zostaje przy polach, a liczby znikają, żeby nikt
  // nie wziął liczb poprzedniego zakresu za nowe.
  pole.querySelector('#w-zakres').addEventListener('submit', ev => {
    ev.preventDefault();
    const f = ev.target;
    const z = MiaryTras.zakres(f.od.value, f.do.value);
    blad = z.blad || '';
    if (!z.blad) {
      wybor = { okres: 'zakres', od: f.od.value, do: f.do.value };
      pamiec.zapisz(wybor);
    }
    pole.querySelector('#w-zakres').innerHTML = MiaryTras.poleZakresu(z.blad ? { od: f.od.value, do: f.do.value } : wybor, blad);
    narysuj();
  });
  await narysuj();
}


/* Wyniki osobiste kierowcy (poprawki 11.12, decyzja 3): dostawy w terminie / zamknięte, nieudane i lista jego dostaw z okresu.
   Serwer: GET /api/wskazniki/osoba — tylko Szef Sprzedaży i Menedżer (jak „Wg kierowcy”). Kierowca w swojej aplikacji tego nie widzi. */
async function rysujWynikiOsoby(pole, kierowca, od, doDnia) {
  if (!pole) return;
  pole.innerHTML = '<div class="pusto">Liczę…</div>';
  let o;
  try {
    o = await API.get(`/api/wskazniki/osoba?od=${od}&do=${doDnia}&kierowca=${kierowca}`);
  } catch (e) {
    pole.innerHTML = `<p class="slaby">${escHtml(poLudzku(e))}</p>`;
    return;
  }
  const proc = p => (p === null || p === undefined ? '—' : `${String(p).replace('.', ',')} %`);
  const WYNIK = { dostarczone: 'Dostarczone', nieudane: 'Nieudane', otwarte: 'Otwarte' };
  pole.innerHTML = `<h3 class="wyniki-osoby">${escHtml(o.imie)}: ${o.w_terminie} z ${o.zamkniete} w terminie (${proc(o.proc_w_terminie)}),
      nieudane ${o.nieudane}, za pierwszym razem ${proc(o.proc_za_pierwszym)}</h3>
    ${o.proby.length ? `<div class="tabela-przewijana"><table class="tabela-wsk">
      <thead><tr><th>Dzień</th><th>Klient</th><th>Wynik</th><th>Okno godzin</th><th>Godzina</th><th>W terminie</th></tr></thead>
      <tbody>${o.proby.map(x => `<tr><td>${escHtml(dzienNaEkranie(x.data))}</td><td>${escHtml(x.klient)}</td>
        <td class="${x.wynik === 'nieudane' ? 'zle' : ''}">${WYNIK[x.wynik] || ''}${x.powod ? ' — ' + escHtml(x.powod) : ''}${x.przeniesiona ? ' <span class="slaby">(przeniesiona)</span>' : ''}</td>
        <td>${escHtml(x.okno || '—')}</td><td>${escHtml(x.godzina || '')}</td>
        <td class="${x.w_terminie === false ? 'zle' : x.w_terminie ? 'dobrze' : ''}">${x.w_terminie === null ? '' : x.w_terminie ? 'tak' : 'nie'}</td></tr>`).join('')}</tbody>
    </table></div>` : '<p class="pusto">Brak dostaw w tym okresie</p>'}`;
}

/* „Klienci” (poprawki 11.12, decyzja 5): aktywni klienci bez dostawy od 30 / 60 / 90 dni — ostatnia dostawa, dostawy i nieudane
   w ostatnich 30 dniach, następna zaplanowana. Serwer: GET /api/wskazniki/klienci (biuro i administrator), plik „klienci-bez-dostaw”. */
async function rysujKlientowBezDostaw(pole, param) {
  const dni = [30, 60, 90].includes(Number(param && param.dni)) ? Number(param.dni) : 30;
  pole.innerHTML = `<div class="okres-i-pobierz">
      <div class="chipy" role="group" aria-label="Bez dostawy od">
        ${[30, 60, 90].map(n => `<button type="button" class="chip${n === dni ? ' wybrany' : ''}" aria-pressed="${n === dni}" data-dni="${n}">Bez dostawy od ${n} dni</button>`).join('')}
      </div>
      ${menuPobierz([{ co: 'klienci-bez-dostaw', nazwa: '', formaty: ['xlsx', 'pdf', 'csv'], atrybuty: { csv: 'data-eksport="klienci-bez-dostaw"' } }],
        { napis: 'Pobierz', klasa: 'do-prawej' })}
    </div><div id="kb-tresc"><div class="pusto">Liczę…</div></div>`;
  pole.querySelectorAll('[data-dni]').forEach(b => b.onclick = () => pokazEkran('kpi', { czesc: 'klienci', dni: b.dataset.dni }));
  pole.querySelectorAll('[data-eksport]').forEach(b => b.onclick = () => pobierzCsv('klienci-bez-dostaw', '', '', '', `&dni=${dni}`));
  if (typeof GKPliki !== 'undefined') GKPliki.podepnij(pole, w => pobierzZestawienie(w.co, w.format, '', '', `&dni=${dni}`));
  let d;
  try {
    d = await API.get(`/api/wskazniki/klienci?dni=${dni}`);
  } catch (e) {
    pole.querySelector('#kb-tresc').innerHTML = `<p class="slaby">${escHtml(poLudzku(e))}</p>`;
    return;
  }
  pole.querySelector('#kb-tresc').innerHTML = `<section class="karta">
      <h3>Klienci bez dostawy od ${dni} dni <span class="slaby male">(${d.klienci.length})</span></h3>
      ${d.klienci.length ? `<div class="tabela-przewijana"><table class="tabela-wsk">
        <thead><tr><th>Klient</th><th>Miasto</th><th>Ostatnia dostawa</th><th>Dostawy w 30 dni</th><th>Nieudane w 30 dni</th><th>Następna zaplanowana</th></tr></thead>
        <tbody>${d.klienci.map(k => `<tr><td>${escHtml(k.nazwa)}</td><td>${escHtml(k.miasto)}</td>
          <td>${k.ostatnia ? `${escHtml(dzienNaEkranie(k.ostatnia))} <span class="slaby male">(${k.dni_od_ostatniej} dni temu)</span>` : '<span class="slaby">nigdy</span>'}</td>
          <td>${k.dostawy_30}</td><td class="${k.nieudane_30 ? 'zle' : ''}">${k.nieudane_30}</td>
          <td>${k.nastepna ? escHtml(dzienNaEkranie(k.nastepna)) : ''}</td></tr>`).join('')}</tbody>
      </table></div>` : `<p class="pusto ok">Każdy aktywny klient miał dostawę w ostatnich ${dni} dniach</p>`}
    </section>`;
}

/* „Pliki” (poprawki 11.12, decyzja 4; wzór: Statystyki → Pliki w Panelu Zarządczym GK): wszystkie zestawienia SP w jednym
   miejscu, każde z jednym zdaniem opisu, wspólny okres i kierowca. Tylko Szef Sprzedaży i Menedżer (11.12: biuro nie pobiera
   plików — serwer, moze_pobierac_zestawienia). Pliki bez okresu (klienci) ignorują daty. */
const PLIKI_STATYSTYK = [
  { co: 'dostawy', nazwa: 'Dostawy', opis: 'Każda próba dostawy u klienta z okresu: stan, powód nieudanej, dowody, okno godzin i czy w terminie.', kierowca: true },
  { co: 'trasy', nazwa: 'Trasy', opis: 'Wiersz na trasę: kierowca, auto, stan, start i koniec oraz liczby dostaw.', kierowca: true },
  { co: 'terminowosc-dostaw', nazwa: 'Terminowość dostaw kierowców', opis: 'Wyniki osobiste: każda dostawa kierowcy z oknem godzin, godziną i oceną „w terminie”.', kierowca: true, admin: true },
  { co: 'raport-pracy-pelny', nazwa: 'Raport pracy', opis: 'Dzień po dniu: godziny, kilometry, paliwo i dostawy każdego kierowcy.', kierowca: true, admin: true },
  { co: 'raporty', nazwa: 'Raporty kierowców', opis: 'Same raporty wpisane przez kierowców: start, koniec, przerwa, licznik, paliwo, usterki.', kierowca: true, admin: true },
  { co: 'planowanie-tras', nazwa: 'Terminowość planowania', opis: 'Wiersz na trasę: kto i kiedy ją zaplanował oraz czy przed terminem.', admin: true },
  { co: 'klienci-bez-dostaw', nazwa: 'Klienci bez dostaw', opis: 'Aktywni klienci bez dostawy od 30 dni (bez okresu): ostatnia dostawa i nieudane w 30 dni.', bezOkresu: true, dodatki: '&dni=30' },
  { co: 'klienci', nazwa: 'Klienci', opis: 'Kartoteka aktywnych klientów z adresem, osobą i godzinami (bez okresu).', bezOkresu: true },
];
if (typeof NAZWY_ZESTAWIEN !== 'undefined') {     // biuro.js (bez niego, np. w teście samego ekranu, plików nie ma)
  Object.assign(NAZWY_ZESTAWIEN, { 'terminowosc-dostaw': 'Terminowość dostaw kierowców', 'planowanie-tras': 'Terminowość planowania',
    'klienci-bez-dostaw': 'Klienci bez dostaw' });
}

/* Okno „Eksport” (14.12.2026, właściciel): u góry filtry (okres — domyślnie bieżący tydzień, kierowca, auto), pod nimi trzy pliki
   tras z jednym zdaniem „co jest w pliku”, niżej dawne zestawienia (bez zmian, te same uprawnienia). Trzy nowe pliki robi program
   w biurze (GET /api/eksport/tras/{zdjecia|raport|excel}) — jak CSV: token pobrania + adresDanych(). Serwer wpuszcza tylko
   Szefa Sprzedaży i Menedżera (403 dla reszty); tu część „Eksport” i tak widzi tylko administrator. */
const EKSPORTY_TRAS = [
  { co: 'zdjecia', ikona: 'galeria', nazwa: 'Zdjęcia (ZIP)',
    opis: z => `Folder na każdą trasę (Nr, data, kierowca, auto) ze zdjęciami dostaw i ładunku, WZ (także od magazynu) z okresu ${z} oraz spisem plików; bez podpisów klientów.` },
  { co: 'raport', ikona: 'raporty', nazwa: 'Raport PDF',
    opis: z => `Strona tytułowa z filtrami, potem każda trasa z okresu ${z}: nagłówek, tabela dostaw i miniatury zdjęć.` },
  { co: 'excel', ikona: 'arkusz', nazwa: 'Excel (.xlsx)',
    opis: z => `Arkusze „Trasy” i „Dostawy” z okresu ${z}: numer trasy, kierowca, auto, stan, liczby dostaw i km z raportu.` },
];
function biezacyTydzien() {
  const d = new Date();
  const pon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return [dataLokalna(pon), dataLokalna(new Date(pon.getFullYear(), pon.getMonth(), pon.getDate() + 6))];
}
async function pobierzEksportTras(co, q) {
  const w = await sprobuj(() => API.post('/api/eksport/token', { zakres: 'eksport' }));
  if (!w) return;
  const link = document.createElement('a');
  link.href = adresDanych(`/api/eksport/tras/${co}?od=${q.od}&do=${q.do}` + (q.kierowca ? '&kierowca=' + q.kierowca : '')
    + (q.auto ? '&auto=' + q.auto : '') + `&t=${encodeURIComponent(w.token)}`);
  link.download = '';
  document.body.appendChild(link);
  link.click();
  link.remove();
  komunikat('Program przygotowuje plik — pobieranie zacznie się za chwilę.', 'ok');
}

async function rysujPlikiStatystyk(pole, param) {
  const p = param || {};
  const [pon, nd] = biezacyTydzien();
  const od = p.od || pon;
  const doDnia = p.do || nd;
  const kierowcaId = p.kierowca ? String(p.kierowca) : '';
  const autoId = p.auto ? String(p.auto) : '';
  const admin = czytaJakSzef();
  const kierowcy = await listaKierowcow();
  const auta = (stan.pojazdy || []).filter(a => a && a.id != null && (a.aktywny !== 0 || String(a.id) === autoId));
  const pliki = PLIKI_STATYSTYK.filter(x => admin || !x.admin);
  const okres = od === doDnia ? dzienNaEkranie(od) : `${dzienNaEkranie(od)}–${dzienNaEkranie(doDnia)}`;
  const podsumowanie = await API.get(`/api/eksport/tras/podsumowanie?od=${od}&do=${doDnia}`
    + (kierowcaId ? '&kierowca=' + kierowcaId : '') + (autoId ? '&auto=' + autoId : '')).catch(e => ({ blad: poLudzku(e) }));
  const zaDlugo = !podsumowanie.blad && podsumowanie.dni > podsumowanie.maks_dni_zdjec;
  pole.innerHTML = `
    <div class="pasek-narzedzi">
      <label>Od<input type="date" id="pl-od" value="${escHtml(od)}"></label>
      <label>Do<input type="date" id="pl-do" value="${escHtml(doDnia)}"></label>
      <button type="button" id="pl-tydzien">Ten tydzień</button>
      ${kierowcy.length ? `<label>Kierowca<select id="pl-kierowca"><option value="">— wszyscy —</option>
        ${kierowcy.map(k => `<option value="${k.id}"${String(k.id) === kierowcaId ? ' selected' : ''}>${escHtml(k.imie)}</option>`).join('')}
      </select></label>` : ''}
      ${auta.length ? `<label>Auto<select id="pl-auto"><option value="">— wszystkie —</option>
        ${auta.map(a => `<option value="${a.id}"${String(a.id) === autoId ? ' selected' : ''}>${escHtml(a.nazwa || a.rejestracja || 'Auto ' + a.id)}</option>`).join('')}
      </select></label>` : ''}
    </div>
    <section class="karta eksport-tras" id="pl-eksport-tras">
      <h2>Trasy z okresu ${escHtml(okres)}</h2>
      <p class="male slaby eksport-podsumowanie">${podsumowanie.blad ? escHtml(podsumowanie.blad)
        : `${podsumowanie.trasy} ${odmiana(podsumowanie.trasy, 'trasa', 'trasy', 'tras')} · ${podsumowanie.dostawy} ${odmiana(podsumowanie.dostawy, 'dostawa', 'dostawy', 'dostaw')} · `
          // 18.12 (przegląd #4): `pliki` — wszystkie pliki ZIP-a (zdjęcia, WZ, ładunek, WZ i zdjęcia od magazynu); starszy serwer — jak dotąd.
          + (typeof podsumowanie.pliki === 'number'
            ? `${podsumowanie.pliki} ${odmiana(podsumowanie.pliki, 'plik', 'pliki', 'plików')} w ZIP`
            : `${podsumowanie.zdjecia + podsumowanie.ladunek} ${odmiana(podsumowanie.zdjecia + podsumowanie.ladunek, 'zdjęcie', 'zdjęcia', 'zdjęć')}`)
          + ` · kierowca: ${escHtml(podsumowanie.kierowca)} · auto: ${escHtml(podsumowanie.auto)}`}</p>
      <div class="eksport-kafle">${EKSPORTY_TRAS.map(x => {
        // 18.12 (właściciel, standard eksportu z 14.12): trzy kafle obok siebie (telefon — jeden pod drugim): ikona, nazwa pliku,
        // jedno zdanie „co jest w pliku” i „Pobierz” na dole kafla, wyrównane między kaflami.
        const zablokuj = podsumowanie.blad || (zaDlugo && x.co !== 'excel');
        return `<div class="eksport-kafel" data-kafel-eksportu="${escHtml(x.co)}">
        <div class="eksport-kafel-gora"><span class="eksport-kafel-ikona">${ikonka(x.ikona)}</span><b>${escHtml(x.nazwa)}</b></div>
        <span class="male slaby">${escHtml(x.opis(okres))}${
          x.co === 'raport' && !podsumowanie.blad && !podsumowanie.pdf ? ' Na tym komputerze nie ma Microsoft Edge — przyjdzie strona do druku („Zapisz jako PDF”).' : ''}${
          zaDlugo && x.co !== 'excel' ? ` Najwyżej ${podsumowanie.maks_dni_zdjec} dni naraz — skróć okres.` : ''}</span>
        <button type="button" data-eksport-tras="${x.co}"${zablokuj ? ' disabled' : ''}>${ikonka('pobierz')}Pobierz</button>
      </div>`; }).join('')}</div>
    </section>
    <h2>Zestawienia</h2>
    <p class="male slaby">Dawne pliki: każde zestawienie jako Excel, PDF albo CSV — okres i kierowca z filtrów u góry.</p>
    <section class="karta pliki-statystyk">
      ${pliki.map(x => `<div class="plik-statystyk">
        <div class="plik-opis"><b>${escHtml(x.nazwa)}</b><span class="male slaby">${escHtml(x.opis)}${
          x.kierowca && kierowcaId ? ' Tylko wybrany kierowca.' : ''}</span></div>
        ${menuPobierz([{ co: x.co, nazwa: '', formaty: ['xlsx', 'pdf', 'csv'], atrybuty: { csv: `data-eksport="${x.co}"` } }], { napis: 'Pobierz' })}
      </div>`).join('')}
    </section>`;
  const parametry = x => ({ od: x.bezOkresu ? '' : od, do: x.bezOkresu ? '' : doDnia,
                            dodatki: (x.kierowca && kierowcaId ? '&kierowca=' + kierowcaId : '') + (x.dodatki || '') });
  pole.querySelectorAll('[data-eksport]').forEach(b => b.onclick = () => {
    const x = PLIKI_STATYSTYK.find(y => y.co === b.dataset.eksport);
    const q = parametry(x);
    pobierzCsv(x.co, q.od, q.do, '', q.dodatki);
  });
  if (typeof GKPliki !== 'undefined') GKPliki.podepnij(pole, w => {
    const q = parametry(PLIKI_STATYSTYK.find(y => y.co === w.co));
    pobierzZestawienie(w.co, w.format, q.od, q.do, q.dodatki);
  });
  pole.querySelectorAll('[data-eksport-tras]').forEach(b => b.onclick = () =>
    pobierzEksportTras(b.dataset.eksportTras, { od, do: doDnia, kierowca: kierowcaId, auto: autoId }));
  const odswiez = (o, d) => pokazEkran('kpi', { czesc: 'pliki', od: o || pole.querySelector('#pl-od').value,
    do: d || pole.querySelector('#pl-do').value, kierowca: (pole.querySelector('#pl-kierowca') || {}).value || '',
    auto: (pole.querySelector('#pl-auto') || {}).value || '' });
  pole.querySelector('#pl-od').onchange = () => odswiez();
  pole.querySelector('#pl-do').onchange = () => odswiez();
  pole.querySelector('#pl-tydzien').onclick = () => odswiez(pon, nd);
  ['#pl-kierowca', '#pl-auto'].forEach(s => { const w = pole.querySelector(s); if (w) w.onchange = () => odswiez(); });
}
