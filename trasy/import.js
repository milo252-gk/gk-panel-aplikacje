/* Kreator wczytywania planu dostaw z Excela.

   Zalozenie: arkusz pisza ludzie i nikt go nie bedzie porzadkowal pod program.
   Dlatego nic nie zgadujemy na sile — pokazujemy pierwsze wiersze tak, jak
   wygladaja, i prosimy o wskazanie, ktora kolumna jest ktora. Potem podglad
   pokazuje dokladnie to, co powstanie, zanim cokolwiek zapiszemy.            */

const stanImportu = {
  token: '', arkusz: '', arkusze: [], podglad: null,
  wierszNaglowka: 0, mapowanie: {}, plan: null, skadMapowanie: '',
  przesuniecia: {}, sugestie: null,      // zaakceptowane nowe daty: { numer wiersza: 'YYYY-MM-DD' }
};

const OPISY_POL = {
  data:     ['Data *', 'dzień dostawy — rozumie 24,08,26 · 26.08.2026 · datę z Excela'],
  miejsce:  ['Klient / miejsce *', 'nazwa albo adres — po tym program dopasuje klienta w kartotece'],
  towar:    ['Towar', 'co jedzie — kierowca widzi to przy punkcie'],
  dokument: ['Numer zamówienia', 'zamówienie albo WZ; może być w tej samej kolumnie co godzina'],
  godzina:  ['Godzina', 'rozumie 8;00 · 9:30 · 10.00, także razem z numerem'],
  kierowca: ['Kierowca / przewoźnik', 'wiersze z tego samego dnia i kierowcy trafią na jedną trasę'],
  adres:    ['Adres dostawy', 'miejscowość i ulica — po niej program grupuje zamówienia z jednej okolicy'],
  auto:     ['Samochód', 'nazwa albo rejestracja auta z programu — trasa dostanie to auto'],
  status:   ['Status zamówienia', 'zakończone i wstrzymane program pomija'],
  odbiera:  ['Kto odbiera', 'gdy odbiera klient, zamówienia nie bierzemy do trasy'],
};

/* ------------------------------------------- pamięć ostatniego mapowania

   Plan dostaw co tydzień ma ten sam układ kolumn, a biuro za każdym razem
   wskazywało od nowa „Data = A, Klient = C…” i liczbę wierszy do pominięcia.
   Ostatnie ustawienie pamiętamy w tej przeglądarce, osobno dla każdej osoby
   z biura (Pamiec — klucz z przedrostkiem „gk-trasy.”, STYL-GK / D33), i
   wstawiamy je przy następnym pliku. Bez pamięci próbujemy rozpoznać wiersz
   nagłówka po nazwach kolumn — człowiek i tak wszystko widzi i poprawia. */

function kluczPamieciImportu() {
  return 'import-' + (stan.uz ? stan.uz.id : 0);
}

function zapamietajMapowanie() {
  Pamiec.zapisz(kluczPamieciImportu(), JSON.stringify({
    mapowanie: stanImportu.mapowanie, wierszNaglowka: stanImportu.wierszNaglowka,
  }));
}

/* Zapis z pamięci → { mapowanie, wierszNaglowka } dla arkusza o `kolumn`
   kolumnach albo null. Czysta funkcja (test: t_ui_etap1). Kolumny spoza
   arkusza i nieznane pola odpadają — inny plik nie może wywrócić kreatora. */
function mapowanieZPamieci(zapis, kolumn) {
  let z = zapis;
  if (typeof z === 'string') { try { z = JSON.parse(z); } catch (e) { z = null; } }
  if (!z || typeof z !== 'object' || !z.mapowanie || typeof z.mapowanie !== 'object') return null;
  const mapowanie = {};
  let ile = 0;
  Object.keys(OPISY_POL).forEach(pole => {
    const i = z.mapowanie[pole];
    if (Number.isInteger(i) && i >= 0 && i < kolumn) { mapowanie[pole] = i; ile++; }
  });
  if (!ile) return null;
  const w = Number(z.wierszNaglowka);
  return { mapowanie, wierszNaglowka: Number.isInteger(w) && w >= 0 && w <= 200 ? w : 0,
           skad: 'pamiec' };
}

/* Nazwy kolumn, po których poznajemy nagłówek. Kolejność wzorców to
   pierwszeństwo: „Klient” wygrywa z „Adres”, gdy arkusz ma obie kolumny.
   (?![a-z]) zamiast \b: w JavaScripcie „ń” nie jest literą dla \b, więc
   „Dzień” na końcu komórki nie dawał granicy słowa. */
const NAZWY_KOLUMN = {
  data:     [/^potwierdzona data/, /^(dzie[nń]|data)(?![a-z])/],
  miejsce:  [/^(klient|odbiorca|miejsce)/, /^adres/],
  towar:    [/^towar/],
  dokument: [/^(dokument|nr(?![a-z])|numer|wz(?![a-z])|zam[oó]wienie)/],
  godzina:  [/^godz/],
  kierowca: [/^(kierowca|przewo[zź]nik)/],
  adres:    [/^adres/],
  auto:     [/^(samoch|auto(?![a-z])|pojazd)/],
  status:   [/^status$/],
  odbiera:  [/^kto odbiera/],
};

/* Wiersz nagłówka w pierwszych 10 wierszach → { mapowanie, wierszNaglowka }
   albo null. Nagłówek = co najmniej dwie rozpoznane kolumny, w tym dzień
   albo klient (jedno trafienie to zbieg okoliczności — tak samo liczy
   analizuj_tabele w trasex.py). Pomijamy wiersze do nagłówka WŁĄCZNIE. */
function wykryjNaglowek(wiersze, kolumn) {
  let najlepszy = null;
  (wiersze || []).slice(0, 10).forEach((wiersz, nr) => {
    const nazwy = Array.from({ length: kolumn }, (_, i) =>
      String((wiersz || [])[i] || '').trim().toLowerCase().replace(/\s+/g, ' '));
    const mapowanie = {}, zajete = new Set();
    Object.entries(NAZWY_KOLUMN).forEach(([pole, wzorce]) => {
      for (const wzor of wzorce) {
        const i = nazwy.findIndex((n, k) => !zajete.has(k) && n.length <= 40 && wzor.test(n));
        if (i >= 0) { mapowanie[pole] = i; zajete.add(i); return; }
      }
    });
    const ile = Object.keys(mapowanie).length;
    if (ile >= 2 && (mapowanie.data != null || mapowanie.miejsce != null)
        && (!najlepszy || ile > najlepszy.ile)) {
      najlepszy = { ile, mapowanie, wierszNaglowka: nr + 1, skad: 'naglowek' };
    }
  });
  if (!najlepszy) return null;
  delete najlepszy.ile;
  return najlepszy;
}

/* Mapowanie na start nowego pliku albo arkusza: pamięć, potem nagłówek. */
function ustawPoczatkoweMapowanie() {
  const p = stanImportu.podglad;
  const start = mapowanieZPamieci(Pamiec.czytaj(kluczPamieciImportu()), p.kolumn)
    || wykryjNaglowek(p.wiersze, p.kolumn);
  stanImportu.mapowanie = start ? start.mapowanie : {};
  stanImportu.wierszNaglowka = start ? start.wierszNaglowka : 0;
  stanImportu.skadMapowanie = start ? start.skad : '';
}

EKRANY.import = {
  tytul: 'Wczytaj z Excela',
  tylkoBiuro: true,
  async rysuj(pole) {
    pole.innerHTML = `
      <div class="pasek-narzedzi pasek-wstecz"><button type="button" id="im-wroc">${ikonka('strzalka-lewo')}Trasy</button></div>
      <div class="karta">
        <h2>1. Wskaż plik</h2>
        <p class="male slaby">Plik <b>.xlsx</b> — ten sam, w którym układacie plan.
          Program go nie zmienia, tylko czyta. Stary format <code>.xls</code> trzeba
          najpierw zapisać w Excelu jako <code>.xlsx</code>.</p>
        <input type="file" id="im-plik" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
      </div>
      <div id="im-reszta"></div>`;
    pole.querySelector('#im-wroc').onclick = () => pokazEkran('trasy');
    pole.querySelector('#im-plik').onchange = e => wgrajArkusz(e.target.files[0]);
    przywrocSzkicImportu();
  },
};

/* Szkic kreatora (2026-11-18): sam plik zostaje w programie (token), więc do pamięci tej przeglądarki idzie tylko stan
   kreatora — arkusz, mapowanie kolumn, miejsce odbioru, kierowca, auto, data. Po odświeżeniu strony albo powrocie programu
   ekran pyta „Przywrócić niezapisane?”; szkic kasuje udane wczytanie. Plik w programie żyje godzinę — potem trzeba
   go wskazać jeszcze raz. */
function zapiszSzkicImportu() {
  if (!stanImportu.token || !kolejkowanieBiuraWlaczone()) return;
  const v = id => (document.getElementById(id) || {}).value || '';
  Szkice.zapisz('import', {
    token: stanImportu.token, arkusz: stanImportu.arkusz, arkusze: stanImportu.arkusze,
    wierszNaglowka: stanImportu.wierszNaglowka, mapowanie: stanImportu.mapowanie,
    plik: stanImportu.nazwaPliku || '', baza: stanImportu.baza || null,
    od: v('im-od'), kierowca: v('im-kierowca'), pojazd: v('im-pojazd'),
  });
}

async function przywrocSzkicImportu() {
  if (!kolejkowanieBiuraWlaczone()) return;
  const s = Szkice.czytaj('import');
  if (!s || !s.pola.token || stanImportu.token) return;
  const d = new Date(s.czas);
  const kiedy = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  if (!await potwierdz('Przywrócić niezapisane?',
    `Z ${kiedy} jest tu rozpoczęte wczytywanie planu z Excela${s.pola.plik ? ' („' + s.pola.plik + '”)' : ''}. Wrócić do niego?`,
    { tak: 'Przywróć', nie: 'Odrzuć' })) { Szkice.usun('import'); return; }
  let podglad;
  try { podglad = await API.post('/api/import/arkusz', { token: s.pola.token, arkusz: s.pola.arkusz }); }
  catch (e) {
    Szkice.usun('import');
    komunikat('Plik z poprzedniej próby nie jest już w programie — wskaż go jeszcze raz', 'uwaga');
    return;
  }
  await listaKierowcow();
  await odswiezLokalizacje();
  Object.assign(stanImportu, {
    token: s.pola.token, arkusz: s.pola.arkusz, arkusze: s.pola.arkusze || [s.pola.arkusz], podglad, plan: null,
    wierszNaglowka: s.pola.wierszNaglowka || 0, mapowanie: s.pola.mapowanie || {}, skadMapowanie: '',
    nazwaPliku: s.pola.plik || '', baza: s.pola.baza || null, przesuniecia: {}, sugestie: null,
  });
  rysujKrokMapowania();
  const ustaw = (id, wart) => { const el = document.getElementById(id); if (el && wart) el.value = wart; };
  ustaw('im-od', s.pola.od); ustaw('im-kierowca', s.pola.kierowca); ustaw('im-pojazd', s.pola.pojazd);
}

async function wgrajArkusz(plik) {
  await listaKierowcow();      // zeby krok mapowania mial kogo zaproponowac
  await odswiezLokalizacje();  // i skad odbieramy towar (np. GK Rostarzewo)
  if (!plik) return;
  stanImportu.przesuniecia = {};
  stanImportu.sugestie = null;
  if (plik.size > 12 * 1024 * 1024) {
    komunikat('Plik jest większy niż 12 MB — to raczej nie jest plan dostaw', 'blad');
    return;
  }
  const base64 = await new Promise((zwroc, odrzuc) => {
    const czytnik = new FileReader();
    czytnik.onload = () => zwroc(czytnik.result);
    czytnik.onerror = () => odrzuc(new Error('Nie udało się odczytać pliku'));
    czytnik.readAsDataURL(plik);
  });

  const w = await sprobuj(() => API.post('/api/import/wgraj', { plik: base64 }));
  if (!w) return;
  stanImportu.token = w.token;
  stanImportu.nazwaPliku = plik.name || '';
  stanImportu.arkusze = w.arkusze;
  stanImportu.arkusz = w.arkusze[0];
  stanImportu.podglad = w.podglad;
  stanImportu.plan = null;
  ustawPoczatkoweMapowanie();
  rysujKrokMapowania();
}

async function przelaczArkusz(nazwa) {
  const w = await sprobuj(() => API.post('/api/import/arkusz',
    { token: stanImportu.token, arkusz: nazwa }));
  if (!w) return;
  stanImportu.arkusz = nazwa;
  stanImportu.podglad = w;
  stanImportu.plan = null;
  ustawPoczatkoweMapowanie();
  rysujKrokMapowania();
}

function rysujKrokMapowania() {
  const p = stanImportu.podglad;
  const kolumny = Array.from({ length: p.kolumn }, (_, i) => i);
  const litera = i => {
    let s = '';
    for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s;
    return s;
  };
  // podpowiedz: pierwsza niepusta wartosc w kolumnie, zeby wiadomo bylo co jest co
  const przyklad = i => {
    for (const w of p.wiersze.slice(stanImportu.wierszNaglowka)) {
      if (w[i] && String(w[i]).trim()) return String(w[i]).trim().slice(0, 30);
    }
    return '';
  };

  const kierowcy = stan.kierowcy || [];
  const busy = stan.pojazdy.filter(b => b.aktywny);
  const miejscaOdbioru = (stan.lokalizacje || []).filter(l => l.aktywna !== 0);
  // Plik nie mówi, skąd odbieramy towar, więc o to pytamy — bez podstawiania
  // „domyślnej” lokalizacji firmy (to nie musi być miejsce odbioru). Ostatni
  // wybór tej osoby zostaje na następny raz.
  if (stanImportu.baza == null) {
    const zapamietane = Number(Pamiec.czytaj('import-baza-' + (stan.uz ? stan.uz.id : 0)));
    if (miejscaOdbioru.some(l => l.id === zapamietane)) stanImportu.baza = zapamietane;
  }
  const domyslneMiejsce = stanImportu.baza;

  document.getElementById('im-reszta').innerHTML = `
    <div class="karta">
      <div class="karta-gora"><h2>2. Który arkusz</h2>
        <span class="male slaby">${p.wierszy} ${odmiana(p.wierszy, 'wiersz', 'wiersze', 'wierszy')}
          · ${p.kolumn} ${odmiana(p.kolumn, 'kolumna', 'kolumny', 'kolumn')}${
          p.obciete ? ' · <b style="color:var(--zolty)">arkusz jest większy, czytam pierwsze 20 000</b>' : ''}</span></div>
      <div class="chipy">
        ${stanImportu.arkusze.map(a => `<button type="button" class="chip ${a === stanImportu.arkusz ? 'wybrany' : ''}"
          data-arkusz="${escHtml(a)}">${escHtml(a)}</button>`).join('')}
      </div>
      <label style="margin-top:12px">Ile wierszy na górze pominąć
        <span class="slaby">(nagłówki, notatki — wiersz 1 to pierwszy wiersz arkusza)</span>
        <input type="number" id="im-naglowek" min="0" max="200" value="${stanImportu.wierszNaglowka}"
               style="max-width:140px">
      </label>
      <div class="tabela-przewijana" style="max-height:280px;overflow-y:auto">
        <table><thead><tr><th></th>
          ${kolumny.map(i => `<th>${litera(i)}</th>`).join('')}
        </tr></thead><tbody>
          ${p.wiersze.map((w, nr) => `<tr style="${nr < stanImportu.wierszNaglowka ? 'opacity:.35' : ''}">
            <td class="male slaby">${nr + 1}</td>
            ${kolumny.map(i => `<td class="male">${escHtml(String(w[i] || '').slice(0, 34))}</td>`).join('')}
          </tr>`).join('')}
        </tbody></table>
      </div>
    </div>

    <div class="karta">
      <h2>3. Która kolumna jest która</h2>
      <p class="male slaby">Gwiazdką oznaczone są kolumny obowiązkowe. Resztę możesz zostawić pustą.</p>
      ${stanImportu.skadMapowanie === 'pamiec' ? `<div class="wstega info">Kolumny i liczba
          pominiętych wierszy ustawione jak przy Twoim ostatnim wczytaniu — sprawdź, czy pasują.</div>`
        : stanImportu.skadMapowanie === 'naglowek' ? `<div class="wstega info">Kolumny rozpoznane
          po nagłówku w wierszu ${stanImportu.wierszNaglowka} — sprawdź, czy pasują.</div>` : ''}
      <div class="siatka">
        ${Object.entries(OPISY_POL).map(([pole, [nazwa, opis]]) => `
          <label>${escHtml(nazwa)}
            <select data-pole="${pole}">
              <option value="-1">— nie ma takiej kolumny —</option>
              ${kolumny.map(i => `<option value="${i}" ${stanImportu.mapowanie[pole] === i ? 'selected' : ''}>
                ${litera(i)}${przyklad(i) ? ' · ' + escHtml(przyklad(i)) : ''}</option>`).join('')}
            </select>
            <span class="male slaby">${escHtml(opis)}</span>
          </label>`).join('')}
      </div>
    </div>

    <div class="karta">
      <h2>4. Co wczytać</h2>
      <div class="dwie">
        <label>Tylko od dnia
          <input type="date" id="im-od" value="${dzisiaj()}">
          <span class="male slaby">stare wiersze zostają w Excelu — nie zaśmiecają programu</span>
        </label>
        <label>Przypisz trasy kierowcy
          <select id="im-kierowca">
            <option value="">— przydzielę później —</option>
            ${kierowcy.map(k => `<option value="${k.id}">${escHtml(k.imie)}</option>`).join('')}
          </select>
        </label>
        <label>Auto
          <select id="im-pojazd">
            <option value="">— nie wybieram —</option>
            ${busy.map(b => `<option value="${b.id}">${escHtml(b.nazwa)}</option>`).join('')}
          </select>
          <span class="male slaby">gdy plik ma kolumnę z autem, ważniejsze jest auto z pliku</span>
        </label>
        <label>Skąd odbieramy towar
          <select id="im-baza">
            <option value="">${miejscaOdbioru.length ? '— wybierz, skąd odbieramy —' : '— najpierw dodaj miejsce w „Miejsca wyjazdu” —'}</option>
            ${miejscaOdbioru.map(l => `<option value="${l.id}" ${l.id === domyslneMiejsce ? 'selected' : ''}>${escHtml(l.nazwa)}</option>`).join('')}
          </select>
          <span class="male slaby">plik tego nie mówi — potwierdź miejsce; stąd wyjeżdżają wszystkie trasy z pliku</span>
        </label>
      </div>
      <button class="glowny duzy" id="im-podglad">Pokaż, co z tego powstanie</button>
    </div>
    <div id="im-wynik"></div>`;

  const pojemnik = document.getElementById('im-reszta');
  pojemnik.querySelectorAll('[data-arkusz]').forEach(b =>
    b.onclick = () => przelaczArkusz(b.dataset.arkusz));
  pojemnik.querySelectorAll('[data-pole]').forEach(s =>
    s.onchange = () => {
      const wartosc = Number(s.value);
      stanImportu.mapowanie[s.dataset.pole] = wartosc < 0 ? null : wartosc;
    });
  pojemnik.querySelector('#im-naglowek').onchange = e => {
    stanImportu.wierszNaglowka = Math.max(0, Number(e.target.value) || 0);
    rysujKrokMapowania();
  };
  pojemnik.querySelector('#im-baza').onchange = e => {
    stanImportu.baza = Number(e.target.value) || null;
    if (stanImportu.baza) Pamiec.zapisz('import-baza-' + (stan.uz ? stan.uz.id : 0), String(stanImportu.baza));
  };
  pojemnik.querySelector('#im-podglad').onclick = () => pokazPodgladImportu();
  pojemnik.oninput = pojemnik.onchange = zapiszSzkicImportu;     // szkic kreatora po każdej zmianie
  zapiszSzkicImportu();
}

/* Kierowca wybrany w kroku 4 („Przypisz trasy kierowcy”) — do podglądu, gdy plik nie podaje kierowcy. */
function nazwaKierowcyZFormularza() {
  const s = document.getElementById('im-kierowca');
  return s && s.value ? (s.options[s.selectedIndex] || {}).text || '' : '';
}

function parametryImportu() {
  return {
    token: stanImportu.token,
    arkusz: stanImportu.arkusz,
    wiersz_naglowka: stanImportu.wierszNaglowka,
    od_daty: document.getElementById('im-od').value || dzisiaj(),
    mapowanie: stanImportu.mapowanie,
    kierowca: document.getElementById('im-kierowca').value || null,
    pojazd: document.getElementById('im-pojazd').value || null,
    baza: document.getElementById('im-baza').value || null,
    przesuniecia: stanImportu.przesuniecia,
    wczytaj_duplikaty: !!(document.getElementById('im-duplikaty') || {}).checked,
  };
}

/* Propozycje wspólnych dni dla zamówień z jednej okolicy. Nic nie zmienia się
   samo: biuro odznacza to, z czym się nie zgadza, i dopiero „Zastosuj”
   wstawia nowe daty do podglądu. */
/* Liczba dni z pola „o ile dni wcześniej / później wolno”: PUSTE pole to wartość domyślna (3 i 14), nie 0 — skasowanie
   liczby nie ma po cichu zawężać okna do zera („Nic do łączenia”). Wpisane „0” znaczy 0. */
function dniZPola(id, domyslnie) {
  const surowe = String((document.getElementById(id) || {}).value == null ? '' : (document.getElementById(id) || {}).value).trim();
  if (surowe === '') return domyslnie;
  const n = Number(surowe);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : domyslnie;
}

async function pokazSugestie() {
  const pole = document.getElementById('im-sugestie');
  const cofnij = dniZPola('im-cofnij', 3);
  const naprzod = dniZPola('im-naprzod', 14);
  const dane = Object.assign(parametryImportu(), { przesuniecia: {}, cofnij_dni: cofnij, naprzod_dni: naprzod });
  const w = await sprobuj(() => API.post('/api/import/sugestie', dane));
  if (!w) return;
  stanImportu.sugestie = w;
  const dzien = iso => {
    const d = new Date(iso + 'T12:00:00');
    return dzienNaEkranie(iso) + ' (' + ['niedz.', 'pon.', 'wt.', 'śr.', 'czw.', 'pt.', 'sob.'][d.getDay()] + ')';
  };
  const znak = n => (n > 0 ? '+' : '') + n;
  pole.innerHTML = w.propozycje.length || w.bez_decyzji.length ? `
    ${w.propozycje.map((p, i) => `
      <div class="karta" style="margin:10px 0;background:var(--tlo-2,transparent)">
        <label class="plaska">
          <input type="checkbox" data-propozycja="${i}" checked>
          <span><b>${escHtml(p.nazwa)} — ${dzien(p.data)}</b>
            <span class="slaby">· ${p.zmian} ${odmiana(p.zmian, 'zamówienie przesunięte', 'zamówienia przesunięte', 'zamówień przesuniętych')}</span></span>
        </label>
        <p class="male slaby" style="margin:4px 0 6px">${escHtml(p.powod)}</p>
        <div class="tabela-przewijana"><table><tbody>
          ${p.zmiany.map(z => `<tr><td>${escHtml(z.dokument || '')}</td><td>${escHtml(z.klient)}</td>
            <td class="male">${dzienNaEkranie(z.od)} → <b>${dzienNaEkranie(z.do)}</b></td>
            <td class="male slaby">${z.dni ? znak(z.dni) + ' ' + odmiana(Math.abs(z.dni), 'dzień', 'dni', 'dni') : 'bez zmiany'}</td></tr>`).join('')}
        </tbody></table></div>
      </div>`).join('')}
    ${w.bez_decyzji.map(b => `<div class="wstega uwaga">${escHtml(b.nazwa)} (${b.ile}): ${escHtml(b.powod)}.
      Zamówienia zostają w swoich dniach.</div>`).join('')}
    ${w.propozycje.length ? `<button class="glowny" id="im-zastosuj">Zastosuj zaznaczone i pokaż podgląd</button>` : ''}`
  : `<div class="wstega info">Nic do łączenia: zamówienia z jednej okolicy jadą już tego samego dnia
      (sprawdzono ${w.grup} ${odmiana(w.grup, 'grupę', 'grupy', 'grup')}).</div>`;
  const zastosuj = document.getElementById('im-zastosuj');
  if (zastosuj) zastosuj.onclick = () => {
    stanImportu.przesuniecia = {};
    pole.querySelectorAll('[data-propozycja]:checked').forEach(c => {
      const p = w.propozycje[Number(c.dataset.propozycja)];
      p.zmiany.forEach(z => { if (z.dni) stanImportu.przesuniecia[z.wiersz] = z.do; });
    });
    pokazPodgladImportu(true);
  };
}

async function pokazPodgladImportu(zachowajPrzesuniecia) {
  const selektorBazy = document.getElementById('im-baza');
  if (selektorBazy && selektorBazy.options.length > 1 && !selektorBazy.value) {
    komunikat('Wskaż, skąd odbieramy towar — stąd wyjeżdżają trasy z pliku', 'blad');
    selektorBazy.focus();
    return;
  }
  if (zachowajPrzesuniecia !== true) { stanImportu.przesuniecia = {}; stanImportu.sugestie = null; }
  const plan = await sprobuj(() => API.post('/api/import/podglad', parametryImportu()));
  if (!plan) return;
  stanImportu.plan = plan;
  // Mapowanie, które serwer przyjął, zostaje na następny raz (pamięć tej osoby).
  zapamietajMapowanie();

  const nowi = plan.nowi_klienci.length;
  document.getElementById('im-wynik').innerHTML = `
    <div class="karta">
      <h2>5. Podgląd — nic jeszcze nie jest zapisane</h2>
      <div class="gk-kafelki bez-karty">
        ${kafelek('Trasy', plan.trasy.length, '')}
        ${kafelek('Punkty do wczytania', plan.razem_przystankow, '')}
        ${kafelek('Nowi klienci', nowi, nowi ? 'uwaga' : '')}
      </div>

      ${Object.keys(stanImportu.przesuniecia).length ? `<div class="wstega info" style="margin-top:14px">
        Zastosowane nowe daty: <b>${Object.keys(stanImportu.przesuniecia).length}</b>
        ${odmiana(Object.keys(stanImportu.przesuniecia).length, 'zamówienie', 'zamówienia', 'zamówień')}
        (w tabeli niżej jest „było …”). Plik Excela się nie zmienia.</div>` : ''}

      ${plan.nierozpoznane_auta && plan.nierozpoznane_auta.length ? `<div class="wstega uwaga" style="margin-top:14px">
        Auta z pliku, których nie ma w programie: <b>${plan.nierozpoznane_auta.map(escHtml).join(', ')}</b>.
        Te trasy dostaną auto wybrane wyżej (albo żadne) — dopisz auto w Ustawieniach, jeśli ma być rozpoznawane.</div>` : ''}

      ${plan.trasy.length ? `<div class="karta" style="margin-top:14px">
        <div class="karta-gora"><h3>Wspólne dni dla zamówień z jednej okolicy</h3></div>
        <p class="male slaby">Program sprawdzi, które zamówienia jadą w tę samą okolicę (np. Leszno) w różne dni,
          i zaproponuje jeden dzień dla wszystkich. Nic nie zmieni bez Twojej zgody.</p>
        <div class="dwie">
          <label>O ile dni wcześniej wolno
            <input type="number" id="im-cofnij" min="0" max="30" value="3"></label>
          <label>O ile dni później wolno
            <input type="number" id="im-naprzod" min="0" max="60" value="14"></label>
        </div>
        <button id="im-sugeruj">Zaproponuj dni wg lokalizacji</button>
        <div id="im-sugestie" style="margin-top:10px"></div>
      </div>` : ''}

      ${plan.duplikatow ? `<div class="wstega uwaga" style="margin-top:14px">
        <b>Pomijam ${plan.duplikatow} ${odmiana(plan.duplikatow, 'powtórkę', 'powtórki', 'powtórek')}.</b>
        Te punkty już są w programie — rozpoznaję je po numerze zamówienia, a gdy go nie ma,
        po parze dzień&nbsp;+&nbsp;klient. Dzięki temu możesz wczytać ten sam plik drugi raz
        i dojdą tylko nowe pozycje.
        <label class="plaska" style="margin:10px 0 0">
          <input type="checkbox" id="im-duplikaty">
          <span>Wczytaj je mimo to <span class="slaby">(zrobi trasy podwójnie —
            zaznacz tylko jeśli wiesz, że to naprawdę osobne dostawy)</span></span>
        </label>
      </div>` : ''}

      ${plan.trasy.length ? `
        <h3 style="margin-top:18px">Co powstanie</h3>
        <div class="tabela-przewijana" style="max-height:340px;overflow-y:auto">
          <table><thead><tr><th>Dzień</th><th>Kierowca</th><th>Punkty</th></tr></thead>
          <tbody>${plan.trasy.slice(0, 60).map(t => `<tr>
            <td>${dzienNaEkranie(t.data)}</td>
            <td>${escHtml(t.kierowca_tekst || nazwaKierowcyZFormularza() || 'do przydzielenia')}</td>
            <td class="male">${t.przystanki.map(x => x.duplikat
              ? `<span class="slaby" style="text-decoration:line-through">${escHtml(x.klient.nazwa)}</span>
                 <span class="slaby">— ${escHtml(x.duplikat)}</span>`
              : `${escHtml(x.klient.nazwa)}${x.godzina ? ' <span class="slaby">' + x.godzina + '</span>' : ''}${
                  x.data_pierwotna && x.data_pierwotna !== t.data
                    ? ' <span class="slaby">(było ' + dzienNaEkranie(x.data_pierwotna) + ')</span>' : ''}`
            ).join('<br>')}</td>
          </tr>`).join('')}</tbody></table>
        </div>
        ${plan.trasy.length > 60 ? `<p class="male slaby">…i jeszcze ${plan.trasy.length - 60}
          ${odmiana(plan.trasy.length - 60, 'trasa', 'trasy', 'tras')}.</p>` : ''}
      ` : '<div class="wstega uwaga">Nic nie wychodzi. Sprawdź mapowanie kolumn i datę, od której wczytujemy.</div>'}

      ${nowi ? `<h3 style="margin-top:18px">Nowi klienci, których program założy</h3>
        <p class="male slaby">Adresy rozebrane z tekstu — przejrzyj je potem w kartotece,
          bo od nich zależy układanie kolejności na mapie.</p>
        <div class="tabela-przewijana" style="max-height:240px;overflow-y:auto">
          <table><thead><tr><th>Nazwa</th><th>Ulica</th><th>Kod</th><th>Miasto</th></tr></thead>
          <tbody>${plan.nowi_klienci.map(k => `<tr>
            <td><b>${escHtml(k.nazwa)}</b></td><td>${escHtml(k.ulica)}</td>
            <td>${escHtml(k.kod)}</td><td>${escHtml(k.miasto)}</td>
            ${!k.kod ? '<td class="male" style="color:var(--zolty)">bez kodu — nie trafi na mapę</td>' : '<td></td>'}
          </tr>`).join('')}</tbody></table>
        </div>` : ''}

      ${plan.ile_pominietych ? `
        <details style="margin-top:16px">
          <summary class="male" style="cursor:pointer">Pominięte wiersze: ${plan.ile_pominietych}</summary>
          <div class="tabela-przewijana" style="max-height:220px;overflow-y:auto;margin-top:8px">
            <table><thead><tr><th>Wiersz</th><th>Dlaczego</th><th>Treść</th></tr></thead>
            <tbody>${plan.pominiete.map(x => `<tr>
              <td>${x.wiersz}</td><td class="male">${escHtml(x.powod)}</td>
              <td class="male slaby">${escHtml(x.tresc)}</td></tr>`).join('')}</tbody></table>
          </div>
        </details>` : ''}

      ${plan.trasy.length ? `<button class="glowny duzy" id="im-wykonaj" style="margin-top:18px">
        Wczytaj ${plan.trasy.length} ${odmiana(plan.trasy.length, 'trasę', 'trasy', 'tras')}
        do programu</button>` : ''}
    </div>`;

  const sugeruj = document.getElementById('im-sugeruj');
  if (sugeruj) sugeruj.onclick = pokazSugestie;
  const wykonaj = document.getElementById('im-wykonaj');
  if (wykonaj) wykonaj.onclick = async () => {
    const zPowtorkami = !!(document.getElementById('im-duplikaty') || {}).checked;
    const ilePunktow = zPowtorkami ? plan.razem_przystankow + plan.duplikatow : plan.razem_przystankow;
    if (!ilePunktow) { komunikat('Nie ma czego wczytać', 'blad'); return; }
    if (!await potwierdz('Wczytać do programu?',
      // Audyt 22.12 (C5): czasownik według liczby — „Powstanie 1 punkt”, „Powstaną 3 punkty”, „Powstanie 5 punktów”.
      `${odmiana(ilePunktow, 'Powstanie', 'Powstaną', 'Powstanie')} ${ilePunktow} ${odmiana(ilePunktow, 'punkt', 'punkty', 'punktów')}${
        nowi ? ` i ${nowi} ${odmiana(nowi, 'nowy klient', 'nowych klientów', 'nowych klientów')}` : ''}. `
      + (plan.duplikatow && !zPowtorkami
          ? `${plan.duplikatow} ${odmiana(plan.duplikatow, 'powtórka zostanie pominięta',
              'powtórki zostaną pominięte', 'powtórek zostanie pominiętych')}. ` : '')
      + 'Istniejące trasy zostają nietknięte — te dojdą obok.')) return;
    const w = await sprobuj(() => API.post('/api/import/wykonaj', parametryImportu()));
    if (!w) return;
    Szkice.usun('import');
    komunikat(`Wczytano ${w.trasy.length} ${odmiana(w.trasy.length, 'trasę', 'trasy', 'tras')}`
      + (w.pominietych_powtorek ? `, pominięto ${w.pominietych_powtorek} `
        + odmiana(w.pominietych_powtorek, 'powtórkę', 'powtórki', 'powtórek') : ''), 'ok');
    pokazEkran('trasy', { data: w.trasy[0].data });
  };
}
