/* GK Trasy — ekran „RCP” (2026-11-19, D93): czas pracy kierowców i biura. TE SAME funkcje i ten sam układ co w Panelu Zarządczym GK → RCP.

   Wzór: panel/web/rcp.js (+ czyste funkcje W.rcp* z panel/web/widok.js — tu skopiowane niżej, bo Trasy nie ładują widok.js Panelu).
   Odbicia robi terminal na hali; tu administrator GK Trasy widzi dni swoich ludzi, zatwierdza je albo poprawia, układa grafik zmian,
   przypisuje breloki i pobiera plik dla płac. Dane przychodzą na żywo z huba przez serwer Tras (/api/rcp/…), który zawęża je do osób
   transportu (rola trasy_*) i niczego nie kopiuje (dane płacowe); przy niedostępnym Panelu ekran mówi to zdaniem. Godziny liczy hub
   (gk_rcp.py) — tu tylko pokazujemy. Surowe odbicia się nie zmieniają: korekta to nowy wpis z powodem, anulowanie zostawia ślad.
   Wszystko rysujemy przez DOM (textContent), bez wstawiania tekstu z serwera do HTML-a. */

EKRANY.rcp = {
  tytul: 'RCP',
  tylkoAdministrator: true,
  async rysuj(pole) {
    // ------------------------------------------------------------ czyste funkcje (kopia W.rcp* z Panelu)
    const UWAGI = { brak_wyjscia: 'Brak wyjścia', wyjscie_bez_wejscia: 'Wyjście bez wejścia', podwojne_wejscie: 'Podwójne wejście',
                    za_dluga_doba: 'Doba dłuższa niż 13 h',
                    poza_grafikiem: 'Poza grafikiem', brak_odbic_w_grafiku: 'Brak odbić w grafiku' };
    const FILTRY = [['do_zatwierdzenia', 'Do zatwierdzenia'], ['z_uwagami', 'Z uwagami'], ['spoznienia', 'Spóźnienia'],
                    ['zatwierdzone', 'Zatwierdzone'], ['nieobecnosci', 'Nieobecności'], ['wszystkie', 'Wszystkie']];
    // 10.12 (właściciel): pierwszy ekran „Dziś” — kto w pracy, kto wyszedł, kogo brakuje i dzisiejsze odbicia (jak Panel GK → RCP).
    // 12.12 (właściciel): „Zestawienie” — jeden wiersz na osobę za okres, jak w Panelu GK → RCP.
    const CZESCI = [['dzis', 'Dziś'], ['dni', 'Dni'], ['zestawienie', 'Zestawienie'], ['grafik', 'Grafik'], ['karty', 'Breloki'], ['plik', 'Plik dla płac']];
    const WLASNY_CZAS = 'Twój czas zatwierdza Menedżer w Panelu Zarządczym GK.';
    const CZAS_KADRY = 'Czas kadry zatwierdza Menedżer.';
    const krotko = t => String(t || '').replace(/^0(\d)/, '$1');
    // Osoby bez zmian (kierowcy, biuro, kadra): odniesienie do godzin biura — szara informacja, nie spóźnienie.
    const uwagiBiura = b => (!b ? [] : [b.wejscie_po_min > 0 && 'wejście po ' + krotko(b.od) + ' (+' + b.wejscie_po_min + ' min)',
                                       b.wyjscie_przed_min > 0 && 'wyjście przed ' + krotko(b.do) + ' (-' + b.wyjscie_przed_min + ' min)'].filter(Boolean));
    const dniTyg = ['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'];
    const dwie = x => String(x).padStart(2, '0');
    const dodajDni = (iso, n) => {
      const [r, m, d] = iso.split('-').map(Number);
      const t = new Date(Date.UTC(r, m - 1, d + n));
      return t.getUTCFullYear() + '-' + dwie(t.getUTCMonth() + 1) + '-' + dwie(t.getUTCDate());
    };
    const poniedzialek = iso => { const d = new Date(iso + 'T00:00:00Z'); return dodajDni(iso, -((d.getUTCDay() + 6) % 7)); };
    const poPolsku = iso => iso.split('-').reverse().join('.');
    const godz = iso => new Date(iso).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Warsaw' });
    const hm = min => (typeof min === 'number' && min >= 0 ? Math.floor(min / 60) + ':' + dwie(Math.round(min) % 60) : '—');
    const status = d => (d.sama_nieobecnosc ? 'nieobecnosc' : d.zatwierdzono ? 'zatwierdzony' : (d.w_trakcie ? 'w_pracy' : (d.anomalie && d.anomalie.length ? 'uwagi' : 'do_zatwierdzenia')));
    const sortCzasu = lista => (lista || []).slice().sort((a, b) => String(a.czas).localeCompare(String(b.czas)));
    const przedzialy = odbicia => {
      const wyniki = [];
      let otwarte = null;
      for (const o of sortCzasu(odbicia)) {
        if (o.rodzaj === 'wejscie') { if (otwarte !== null) wyniki.push(otwarte + '–?'); otwarte = godz(o.czas); }
        else if (otwarte !== null) { wyniki.push(otwarte + '–' + godz(o.czas)); otwarte = null; }
        else wyniki.push('?–' + godz(o.czas));
      }
      if (otwarte !== null) wyniki.push(otwarte + '–?');
      return wyniki.join(', ');
    };
    const liczby = dni => {
      const l = { do_zatwierdzenia: 0, z_uwagami: 0, spoznienia: 0, zatwierdzone: 0, nieobecnosci: 0, wszystkie: (dni || []).length };
      for (const d of dni || []) {
        const s = status(d);
        if (d.nieobecnosc) l.nieobecnosci++;
        if (s === 'nieobecnosc') continue;                 // sama nieobecność: nie czeka na zatwierdzenie i nie jest uwagą
        if (d.spoznienie_min > 0) l.spoznienia++;
        if (s === 'zatwierdzony') l.zatwierdzone++; else if (s === 'uwagi') l.z_uwagami++; else if (s === 'do_zatwierdzenia') l.do_zatwierdzenia++;
      }
      return l;
    };
    const wiersze = (dni, filtr, szukaj) => {
      const q = String(szukaj || '').trim().toLowerCase();
      return (dni || []).filter(d => {
        const s = status(d);
        if (q && !String(d.nazwa || '').toLowerCase().includes(q)) return false;
        return !filtr || filtr === 'wszystkie' || (filtr === 'do_zatwierdzenia' && s === 'do_zatwierdzenia') || (filtr === 'z_uwagami' && s === 'uwagi')
          || (filtr === 'spoznienia' && d.spoznienie_min > 0) || (filtr === 'zatwierdzone' && s === 'zatwierdzony') || (filtr === 'nieobecnosci' && !!d.nieobecnosc);
      }).sort((a, b) => String(b.dzien).localeCompare(a.dzien) || String(a.nazwa).localeCompare(String(b.nazwa), 'pl'));
    };
    // ---- 12.12 (właściciel): te same nowości co Panel GK → RCP (kopie W.rcpRodzajNieobecnosci, rcpZNieobecnosciami, rcpOkresy,
    // rcpPodsumowanie, rcpWynikHurtu z panel/web/widok.js). Liczb czasu nie liczymy sami — sumujemy to, co policzył hub.
    // Rodzaj nieobecności: „Urlopy” w Panelu nie mają pola rodzaju, jest tylko tekst uwag (wniosek z terminala RCP albo np. „L4”).
    const rodzajNieobecnosci = opis => {
      const t = String(opis || '').trim();
      const w = /^Wniosek z terminala RCP \((Wypoczynkowy|Na żądanie)\)/.exec(t);
      if (w) return 'Urlop ' + w[1].toLowerCase();
      if (/^(l-?4\b|zwolnienie|chorob)/i.test(t)) return 'L4';
      return 'Urlop';
    };
    // Nowe, opcjonalne pole `nieobecnosci` z huba ({pracownik, nazwa, dzien, opis}): dzień z odbiciami dostaje plakietkę, dzień bez odbić
    // staje się wierszem samej nieobecności, a „Brak odbić w grafiku” w takim dniu przestaje być uwagą. Starszy hub — lista bez zmian.
    const zNieobecnosciami = (dni, nieobecnosci) => {
      const nb = new Map((nieobecnosci || []).map(n => [n.pracownik + '|' + n.dzien, n]));
      if (!nb.size) return dni || [];
      const wynik = (dni || []).map(d => {
        const k = d.pracownik + '|' + d.dzien, n = nb.get(k);
        if (!n) return d;
        nb.delete(k);
        const anomalie = (d.anomalie || []).filter(a => a !== 'brak_odbic_w_grafiku');
        return Object.assign({}, d, { anomalie, nieobecnosc: { opis: n.opis || '' }, sama_nieobecnosc: !(d.odbicia || []).length && !anomalie.length && !d.zatwierdzono });
      });
      for (const n of nb.values()) wynik.push({ pracownik: n.pracownik, nazwa: n.nazwa || n.pracownik, dzien: n.dzien, odbicia: [], anomalie: [], czas_pracy_min: 0,
                                                nieobecnosc: { opis: n.opis || '' }, sama_nieobecnosc: true });
      return wynik;
    };
    // Gotowe okresy nad Dniami i Zestawieniem; start zostaje „Ostatnie 7 dni”.
    const okresy = dzis => {
      const [rok, mies] = dzis.split('-').map(Number);
      const pRok = mies === 1 ? rok - 1 : rok, pMies = mies === 1 ? 12 : mies - 1;
      const ostatni = new Date(Date.UTC(rok, mies - 1, 0)).getUTCDate();        // dzień 0 bieżącego miesiąca = ostatni dzień poprzedniego
      return [{ kod: 'tydzien', nazwa: 'Ostatnie 7 dni', od: dodajDni(dzis, -6), do: dzis },
              { kod: 'miesiac', nazwa: 'Ten miesiąc', od: rok + '-' + dwie(mies) + '-01', do: dzis },
              { kod: 'poprzedni', nazwa: 'Poprzedni miesiąc', od: pRok + '-' + dwie(pMies) + '-01', do: pRok + '-' + dwie(pMies) + '-' + dwie(ostatni) }];
    };
    // Zestawienie: jeden wiersz na osobę. „Do zatwierdzenia” obejmuje też dni z uwagami (wszystko, co jeszcze nie trafi do pliku dla płac).
    const POLA_SUM = ['dni', 'nieobecnosci', 'czasMin', 'spoznien', 'spoznienieMin', 'ponadMin', 'wolneMin', 'nocneMin', 'zatwierdzone', 'doZatwierdzenia', 'zUwagami', 'brakOdbic'];
    const podsumowanie = (dni, szukaj) => {
      const q = String(szukaj || '').trim().toLowerCase();
      const pusty = () => Object.fromEntries(POLA_SUM.map(x => [x, 0]));
      const wg = new Map();
      for (const d of dni || []) {
        if (q && !String(d.nazwa || '').toLowerCase().includes(q)) continue;
        if (!wg.has(d.pracownik)) wg.set(d.pracownik, Object.assign({ pracownik: d.pracownik, nazwa: d.nazwa || d.pracownik }, pusty()));
        const o = wg.get(d.pracownik), s = status(d);
        if (d.nieobecnosc) o.nieobecnosci++;
        if (s === 'nieobecnosc') continue;
        if ((d.odbicia || []).length) o.dni++;
        o.czasMin += d.czas_pracy_min || 0;
        if (d.spoznienie_min > 0) { o.spoznien++; o.spoznienieMin += d.spoznienie_min; }
        o.ponadMin += (d.nad50_min || 0) + (d.nad_nocne_min || 0);
        o.wolneMin += d.nad100_min || 0;
        o.nocneMin += d.godziny_nocne_min || 0;
        if ((d.anomalie || []).includes('brak_odbic_w_grafiku')) o.brakOdbic++;
        if (s === 'zatwierdzony') o.zatwierdzone++;
        else if (s !== 'w_pracy') { o.doZatwierdzenia++; if (s === 'uwagi') o.zUwagami++; }
      }
      const osoby = [...wg.values()].sort((a, b) => String(a.nazwa).localeCompare(String(b.nazwa), 'pl'));
      const razem = Object.assign({ osob: osoby.length }, pusty());
      for (const o of osoby) for (const x of POLA_SUM) razem[x] += o[x];
      return { osoby, razem };
    };
    // Komunikat po „Zatwierdź dni bez uwag”: zapis idzie po kolei i staje na pierwszym błędzie; wcześniejsze dni zostają zatwierdzone.
    const wynikHurtu = (razem, ok, wiersz, powod) => {
      if (!wiersz) return { rodzaj: 'ok', tekst: 'Zatwierdzono dni: ' + ok };
      return { rodzaj: 'blad', tekst: 'Zatwierdzono ' + ok + ' z ' + razem + '. Zatrzymano na: ' + wiersz.nazwa + ' ' + poPolsku(wiersz.dzien) + ' — '
        + String(powod || 'serwer odmówił').replace(/\.?\s*$/, '.') + ' Pozostałe dni (' + (razem - ok) + ') nie są zatwierdzone — popraw ten dzień i kliknij jeszcze raz.' };
    };
    const godzinyZMin = m => Math.round((m || 0) / 60 * 100) / 100;
    // Plik Zestawienia (Excel/PDF przez wspólny gk-pliki.js) — te same liczby co na ekranie; godziny jako liczby, zera puste.
    const dokumentZestawienia = (z, od, doDnia, szukaj) => {
      const n = v => v || '';
      const wiersz = (nazwa, x) => [nazwa, n(x.dni), n(x.nieobecnosci), godzinyZMin(x.czasMin), n(x.spoznien), n(x.spoznienieMin), n(godzinyZMin(x.ponadMin)),
        n(godzinyZMin(x.wolneMin)), n(godzinyZMin(x.nocneMin)), n(x.zatwierdzone), n(x.doZatwierdzenia), n(x.zUwagami), n(x.brakOdbic)];
      const wierszeP = z.osoby.map(x => wiersz(x.nazwa, x));
      if (z.osoby.length) wierszeP.push(wiersz('Razem', z.razem));
      const kolumny = [{ nazwa: 'Osoba' }].concat(['Dni pracy', 'Nieobecności (dni)', 'Czas pracy (h)', 'Spóźnienia', 'Spóźnienia (min)', 'Ponad 8 h (h)', 'Niedziela/święto (h)',
        'Godziny nocne (h)', 'Dni zatwierdzone', 'Dni do zatwierdzenia', 'w tym z uwagami', 'Brak odbić w grafiku'].map(nazwa => ({ nazwa, typ: 'liczba' })));
      return { tytul: 'RCP — zestawienie godzin · ' + poPolsku(od) + '–' + poPolsku(doDnia), poziomo: true,
               podtytul: GKPliki.podpis(['Panel Zarządczy SP', szukaj ? 'szukaj: ' + szukaj : ''].filter(Boolean).join(' · ')),
               bloki: [{ typ: 'tabela', nazwa: 'RCP zestawienie', kolumny, wiersze: wierszeP, pusto: 'Brak odbić w tym okresie.' }] };
    };
    // datetime-local („2026-11-18T14:00”) → ISO z przesunięciem strefy komputera (bez toISOString — daty liczy przeglądarka lokalnie)
    const zOffsetem = v => {
      const przes = -new Date(v).getTimezoneOffset();
      return v + ':00' + (przes < 0 ? '-' : '+') + dwie(Math.floor(Math.abs(przes) / 60)) + ':' + dwie(Math.abs(przes) % 60);
    };

    // ------------------------------------------------------------ stan
    const S = { czesc: 'dzis', dzis: null, od: dodajDni(dzisiaj(), -6), do: dzisiaj(), filtr: 'do_zatwierdzenia', szukaj: '', dni: null, karty: null,
                osoby: [], grafik: null, tydzien: poniedzialek(dzisiaj()), otwarte: new Set(), eksport: { format: 'csv', wszystkie: false }, blad: '' };

    const el = (tag, klasa, tekst, atrybuty) => {
      const e = document.createElement(tag);
      if (klasa) e.className = klasa;
      if (tekst !== undefined && tekst !== null && tekst !== '') e.textContent = String(tekst);
      for (const k of Object.keys(atrybuty || {})) e.setAttribute(k, atrybuty[k]);
      return e;
    };
    const przycisk = (tekst, klasa, akcja, dane) => {
      const b = el('button', klasa, tekst, { type: 'button', 'data-akcja': akcja });
      for (const k of Object.keys(dane || {})) b.setAttribute('data-' + k, dane[k]);
      return b;
    };
    const plakietka = (tekst, klasa) => el('span', 'plakietka ' + (klasa || 'p-oczekuje'), tekst);
    const komunikatBledu = e => poLudzku(e);

    pole.textContent = '';
    const korzen = el('div', 'rcp-trasy');
    const chipy = el('div', 'chipy', '', { role: 'group', 'aria-label': 'Część RCP' });
    const tresc = el('div', 'rcp-tresc');
    korzen.append(chipy, tresc);
    pole.appendChild(korzen);

    // ------------------------------------------------------------ dane
    const api = {
      dni: () => API.get('/api/rcp/dni?od=' + S.od + '&do=' + S.do),
      dzis: () => API.get('/api/rcp/dzis'),
      karty: () => API.get('/api/rcp/karty'),
      grafik: () => API.get('/api/rcp/grafik?od=' + S.tydzien + '&do=' + dodajDni(S.tydzien, 6)),
      post: (akcja, dane) => API.post('/api/rcp/' + akcja, dane),
    };
    async function wczytaj() {
      tresc.textContent = '';
      if (!stan.uz || stan.uz.zrodlo !== 'gk') {
        S.blad = 'Czas pracy czytamy z Panelu Zarządczego GK, a to konto jest tylko w tym programie. Zaloguj się kontem z Panelu.';
        S.brakDostepu = true;
        rysujTresc();
        return;
      }
      tresc.appendChild(el('div', 'pusto', 'Wczytuję…'));
      try {
        if (S.czesc === 'dzis') S.dzis = await api.dzis();
        if (S.czesc === 'dni' || S.czesc === 'zestawienie') {
          const d = await api.dni();
          S.dni = zNieobecnosciami(d.dni, d.nieobecnosci); S.ja = d.ja_pracownik || ''; S.jaMenedzer = !!d.ja_menedzer;
        }
        if (S.czesc === 'karty' || S.czesc === 'grafik') { const k = await api.karty(); S.karty = k.karty; S.osoby = k.osoby || []; }
        if (S.czesc === 'grafik') S.grafik = await api.grafik();
        S.blad = '';
      } catch (e) {
        S.blad = komunikatBledu(e);
        S.brakDostepu = e.kod === 403;
      }
      rysujTresc();
    }
    async function wykonaj(wywolanie, sukces) {
      try { await wywolanie(); if (sukces) komunikat(sukces, 'ok'); await wczytaj(); }
      catch (e) { komunikat(komunikatBledu(e), 'blad'); }
    }
    // Powód (korekta, anulowanie, wycofanie) w oknie aplikacji; Anuluj = null.
    function zapytajPowod(tytul, etykieta, napisPrzycisku) {
      return new Promise(ok => {
        const tresc_ = '<label>' + escHtml(etykieta) + '<textarea id="rcp-powod" maxlength="300" rows="3"></textarea></label>';
        okno({
          tytul, tresc: tresc_,
          przyciski: [
            { napis: 'Anuluj', klik: zamknij => { zamknij(); ok(null); } },
            { napis: napisPrzycisku, klasa: 'glowny', klik: zamknij => {
              const v = (document.getElementById('rcp-powod').value || '').trim();
              if (!v) { komunikat('Napisz powód — zostanie zapisany.', 'blad'); return; }
              zamknij(); ok(v);
            } },
          ],
        });
      });
    }

    // ------------------------------------------------------------ widok „Dni”
    function wierszDnia(w) {
      const otwarty = S.otwarte.has(w.pracownik + '|' + w.dzien);
      const st = status(w), zat = st === 'zatwierdzony', wPracy = st === 'w_pracy';
      const karta = el('article', 'karta rcp-dzien', '', { 'data-pracownik': w.pracownik, 'data-dzien': w.dzien });
      const gora = el('div', 'karta-gora');
      const opis = el('div');
      const tytul = el('h3', '', w.nazwa + ' ');
      tytul.appendChild(el('span', 'slaby', poPolsku(w.dzien)));
      const info = el('div', 'rcp-szczegoly');
      if (st !== 'nieobecnosc') info.append(el('span', '', przedzialy(w.odbicia) || '—'), el('b', '', hm(w.czas_pracy_min)));
      if (w.nieobecnosc) {           // 12.12: nieobecność z „Urlopów” — plakietka z rodzajem; tekst uwag obok, gdy mówi coś więcej
        const rodzaj = rodzajNieobecnosci(w.nieobecnosc.opis);
        info.appendChild(plakietka(rodzaj, 'p-planowana rcp-nieobecnosc'));
        if (w.nieobecnosc.opis && w.nieobecnosc.opis.toLowerCase() !== rodzaj.toLowerCase() && rodzaj.indexOf('Urlop ') !== 0) info.appendChild(el('span', 'slaby', w.nieobecnosc.opis));
      }
      const ponad = (w.nad50_min || 0) + (w.nad_nocne_min || 0);
      if (ponad > 0) info.appendChild(el('span', 'slaby', 'ponad 8 h: ' + hm(ponad)));
      if (w.nad100_min > 0) info.appendChild(el('span', 'slaby', (w.dzien_wolny || 'dzień wolny') + ': ' + hm(w.nad100_min)));
      if (w.godziny_nocne_min > 0) info.appendChild(el('span', 'slaby', 'nocne: ' + hm(w.godziny_nocne_min)));
      const zm = w.zmiana_wynik || w.zmiana;
      if (zm) info.appendChild(plakietka('Zmiana ' + zm));
      if (w.spoznienie_min > 0) info.appendChild(plakietka('Spóźnienie ' + w.spoznienie_min + ' min', 'p-w_toku'));
      if (wPracy) info.appendChild(plakietka('W pracy', 'p-w_toku'));
      if (zat) info.appendChild(plakietka('Zatwierdzone (' + (w.zatwierdzono.kto || '') + ')', 'p-dostarczone'));
      for (const a of w.anomalie || []) info.appendChild(plakietka(UWAGI[a] || a, 'p-w_toku'));
      for (const u of uwagiBiura(w.biuro)) info.appendChild(el('span', 'slaby', u));
      opis.append(tytul, info);
      const akcje = el('div', 'rcp-akcje');
      // Przegląd 5.12 (właściciel, R5 huba): własnego czasu pracy nie zatwierdzasz ani nie poprawiasz — hub i tak odmówi (403).
      // Przy WŁASNYM wierszu bez Zatwierdź / Wycofaj / Anuluj odbicie / korekty, tylko zdanie, kto to robi; odbicia widać dalej.
      // 10.12 (właściciel): czas kadry (Szef Sprzedaży — `w.kadra`) zatwierdza tylko Menedżer; Szef Sprzedaży widzi takie dni bez przycisków.
      const wlasny = !!S.ja && String(w.pracownik) === String(S.ja);
      const kadra = !wlasny && !!w.kadra && !S.jaMenedzer;
      // 13.12 (właściciel): kolejność jak w Panelu GK — „Odbicia” po lewej, Zatwierdź / Wycofaj po prawej (decyzja zawsze na końcu rzędu).
      if (wlasny || kadra) akcje.appendChild(el('span', 'slaby rcp-wlasny', wlasny ? WLASNY_CZAS : CZAS_KADRY));
      akcje.appendChild(przycisk(otwarty ? 'Zwiń' : 'Odbicia', 'maly', 'popraw'));
      if (wlasny || kadra) { /* bez decyzji przy własnym dniu i czasie kadry */ }
      else if (zat) akcje.appendChild(przycisk('Wycofaj', 'maly', 'wycofaj'));
      else if (!wPracy && (w.odbicia || []).length) akcje.appendChild(przycisk((w.anomalie || []).length ? 'Zatwierdź mimo uwag' : 'Zatwierdź', 'maly', 'zatwierdz'));
      gora.append(opis, akcje);
      karta.appendChild(gora);
      if (otwarty) {
        const lista = el('ul', 'rcp-odbicia');
        for (const o of sortCzasu(w.odbicia)) {
          const li = el('li', '', godz(o.czas) + ' — ' + (o.rodzaj === 'wyjscie' ? 'wyjście' : 'wejście') + ' ');
          li.appendChild(el('span', 'slaby', o.zrodlo === 'korekta' ? '· ręcznie: ' + (o.powod || '') : '· terminal'));
          if (!zat && !wlasny && !kadra && o.id) li.appendChild(przycisk('Anuluj odbicie', 'maly', 'anuluj', { odbicie: o.id }));
          lista.appendChild(li);
        }
        const blok = el('div', 'rcp-popraw');
        blok.appendChild(lista);
        if (wlasny || kadra) { /* zdanie „…zatwierdza Menedżer” stoi już przy nazwisku — bez formularza korekty */ }
        else if (zat) blok.appendChild(el('p', 'slaby', 'Dzień jest zatwierdzony — najpierw wycofaj zatwierdzenie, żeby go poprawić.'));
        else {
          const f = el('form', 'rcp-korekta', '', { autocomplete: 'off' });
          const rodzaj = el('select', '', '', { name: 'rodzaj' });
          rodzaj.append(el('option', '', 'Wyjście', { value: 'wyjscie' }), el('option', '', 'Wejście', { value: 'wejscie' }));
          const czas = el('input', '', '', { name: 'czas', type: 'datetime-local', required: 'required' });
          const powod = el('input', '', '', { name: 'powod', maxlength: '300', required: 'required', placeholder: 'np. zapomniał odbić' });
          for (const [t, c] of [['Brakujące odbicie', rodzaj], ['Kiedy', czas], ['Powód', powod]]) { const l = el('label', '', t); l.appendChild(c); f.appendChild(l); }
          f.appendChild(el('button', 'glowny maly', 'Dodaj odbicie', { type: 'submit' }));
          blok.appendChild(f);
        }
        karta.appendChild(blok);
      }
      return karta;
    }

    // Pasek zakresu (Od, Do, Szukaj, Odśwież) i gotowe okresy — wspólne dla Dni i Zestawienia. poSzukaj — co odświeżyć przy pisaniu.
    function pasekOkresu(poSzukaj) {
      const pasek = el('form', 'rcp-pasek', '', { autocomplete: 'off' });
      const od = el('input', '', '', { type: 'date', name: 'od', required: 'required', value: S.od });
      const dd = el('input', '', '', { type: 'date', name: 'do', required: 'required', value: S.do });
      const szukaj = el('input', '', '', { type: 'search', name: 'szukaj', placeholder: 'nazwisko', value: S.szukaj });
      for (const [t, c] of [['Od', od], ['Do', dd], ['Szukaj', szukaj]]) { const lab = el('label', '', t); lab.appendChild(c); pasek.appendChild(lab); }
      // „Odśwież” zwykły (12.12, „mniej pomarańczu”; nazwa jak w Panelu GK od 13.12): główna na ekranie Dni jest jedna czynność — „Zatwierdź dni bez uwag”.
      pasek.appendChild(el('button', '', 'Odśwież', { type: 'submit' }));
      pasek.addEventListener('submit', ev => {
        ev.preventDefault();
        if (!od.value || !dd.value || dd.value < od.value) { komunikat('Sprawdź daty: „do” nie może być przed „od”.', 'blad'); return; }
        S.od = od.value; S.do = dd.value; wczytaj();
      });
      szukaj.addEventListener('input', () => { S.szukaj = szukaj.value; poSzukaj(); });
      const gotowe = el('div', 'chipy rcp-okresy', '', { role: 'group', 'aria-label': 'Gotowe okresy' });
      for (const o of okresy(dzisiaj())) {
        const jest = o.od === S.od && o.do === S.do;
        gotowe.appendChild(el('button', 'chip' + (jest ? ' wybrany' : ''), o.nazwa, { type: 'button', 'data-rcp-okres': o.kod, 'aria-pressed': String(jest) }));
      }
      return [pasek, gotowe];
    }
    // „Zatwierdź dni bez uwag”: dni z widocznej listy, przy których i tak stoi zwykłe „Zatwierdź” — bez uwag, z odbiciami, nie „w pracy”,
    // nie własny dzień i nie kadra u Szefa Sprzedaży. Dni z uwagami i (właściciel 2026-12-13) ze spóźnieniem zostają do świadomego kliknięcia.
    const hurtem = () => wiersze(S.dni, S.filtr, S.szukaj).filter(w => status(w) === 'do_zatwierdzenia' && (w.odbicia || []).length
      && !(w.spoznienie_min > 0) && !(S.ja && String(w.pracownik) === String(S.ja)) && !(w.kadra && !S.jaMenedzer));
    async function zatwierdzHurtem() {
      const lista = hurtem();
      if (lista.length < 2) return;
      if (!(await potwierdz('Zatwierdzić dni bez uwag?', 'Zatwierdzisz ' + lista.length + ' dni z tej listy — bez uwag i bez spóźnienia. Każde zatwierdzenie możesz potem wycofać.',
                            { tak: 'Zatwierdź', nie: 'Nie' }))) return;
      let ok = 0, zly = null, powod = '';
      for (const w of lista) {
        try { await api.post('zatwierdz', { pracownik: w.pracownik, dzien: w.dzien, swiadomie: false }); ok++; }
        catch (e) { zly = w; powod = komunikatBledu(e); break; }           // po pierwszym błędzie nie wysyłamy następnych dni
      }
      const wynik = wynikHurtu(lista.length, ok, zly, powod);
      komunikat(wynik.tekst, wynik.rodzaj);
      await wczytaj();
    }

    function rysujDni() {
      const l = liczby(S.dni || []);
      const lista = el('div', 'rcp-lista');
      const pasekHurtu = el('div', 'rcp-hurtem');
      const odswiezListe = () => {
        lista.textContent = ''; pasekHurtu.textContent = '';
        const w = wiersze(S.dni, S.filtr, S.szukaj);
        const ile = hurtem().length;
        if (ile > 1) pasekHurtu.append(przycisk('Zatwierdź dni bez uwag · ' + ile, 'glowny maly', 'zatwierdz-hurtem'),
                                       el('span', 'slaby', 'Tylko dni z tej listy bez uwag i bez spóźnienia. Pozostałe zatwierdzasz osobno.'));
        if (!w.length) lista.appendChild(el('div', 'karta', l.wszystkie ? 'Nic w tym filtrze.' : 'Brak odbić w tym okresie.'));
        for (const x of w) lista.appendChild(wierszDnia(x));
      };
      const [pasek, gotowe] = pasekOkresu(odswiezListe);
      const filtry = el('div', 'chipy', '', { role: 'group', 'aria-label': 'Filtr dni' });
      for (const [k, n] of FILTRY) {
        const b = el('button', 'chip' + (S.filtr === k ? ' wybrany' : ''), n + ' · ' + l[k], { type: 'button', 'data-filtr': k, 'aria-pressed': String(S.filtr === k) });
        filtry.appendChild(b);
      }
      odswiezListe();
      tresc.append(pasek, gotowe, filtry, pasekHurtu, lista);
    }

    // ------------------------------------------------------------ widok „Zestawienie” (12.12) — suma godzin każdej osoby w okresie
    function rysujZestawienie() {
      const pole_ = el('div');
      const komorka = (etykieta, wartosc, klasa) => el('td', (wartosc ? '' : 'zero ') + (klasa || ''), wartosc || '—', { 'data-et': etykieta });
      const wierszOsoby = (o, razem) => {
        const tr = el('tr', razem ? 'rcp-razem' : '');
        const th = el('th', '', '', { scope: 'row' });
        if (razem) th.textContent = 'Razem · osób: ' + o.osob;
        else th.appendChild(el('button', 'rcp-osoba-link', o.nazwa, { type: 'button', 'data-osoba-dni': o.nazwa, title: 'Pokaż dni tej osoby' }));
        tr.append(th, komorka('dni pracy', o.dni), komorka('nieobecności', o.nieobecnosci), komorka('czas pracy', hm(o.czasMin), 'rcp-czas'),
                  komorka('spóźnienia', o.spoznien ? o.spoznien + ' × · ' + o.spoznienieMin + ' min' : '', 'rcp-zle'),
                  komorka('ponad 8 h', o.ponadMin ? hm(o.ponadMin) : ''), komorka('niedziela / święto', o.wolneMin ? hm(o.wolneMin) : ''),
                  komorka('nocne', o.nocneMin ? hm(o.nocneMin) : ''), komorka('zatwierdzone', o.zatwierdzone),
                  komorka('do zatwierdzenia', o.doZatwierdzenia ? o.doZatwierdzenia + (o.zUwagami ? ' (z uwagami ' + o.zUwagami + ')' : '') : '', o.zUwagami ? 'rcp-zle' : ''),
                  komorka('brak odbić', o.brakOdbic, 'rcp-zle'));
        return tr;
      };
      const odswiez = () => {
        pole_.textContent = '';
        const z = podsumowanie(S.dni, S.szukaj);
        if (!z.osoby.length) { pole_.appendChild(el('div', 'karta', (S.dni || []).length ? 'Nikt nie pasuje do wyszukiwania.' : 'Brak odbić w tym okresie.')); return; }
        const pud = tabela(['Osoba', 'Dni pracy', 'Nieobecności', 'Czas pracy', 'Spóźnienia', 'Ponad 8 h', 'Niedziela / święto', 'Nocne', 'Zatwierdzone', 'Do zatwierdzenia', 'Brak odbić'], []);
        pud.classList.add('rcp-zestawienie');
        const cialo = pud.querySelector('tbody');
        for (const o of z.osoby) cialo.appendChild(wierszOsoby(o, false));
        cialo.appendChild(wierszOsoby(z.razem, true));
        pole_.appendChild(pud);
      };
      const [pasek, gotowe] = pasekOkresu(odswiez);
      // „Pobierz” (Excel, PDF) — wspólne menu gk-pliki.js; treść menu jest stała (bez tekstu z serwera).
      if (typeof GKPliki !== 'undefined') {
        const pobierz_ = el('div', 'rcp-pobierz');
        pobierz_.innerHTML = GKPliki.menu({ grupy: [{ co: 'rcp-zestawienie', formaty: ['xlsx', 'pdf'] }] });
        GKPliki.podepnij(pobierz_, async w => {
          try {
            const r = await GKPliki.zapisz(w.format, dokumentZestawienia(podsumowanie(S.dni, S.szukaj), S.od, S.do, S.szukaj), 'rcp-zestawienie-' + S.od + '-' + S.do);
            if (!r.druk) komunikat('Pobrano: ' + r.nazwa, 'ok');
          } catch (e) { komunikat((e && e.message) || 'Nie udało się zapisać pliku.', 'blad'); }
        });
        pasek.appendChild(pobierz_);
      }
      odswiez();
      tresc.append(pasek, gotowe,
        el('p', 'slaby', 'Suma godzin każdej osoby w wybranym okresie. Do pliku dla płac trafiają tylko dni zatwierdzone — kolumna „Do zatwierdzenia” mówi, co jeszcze czeka.'),
        pole_);
    }

    // ------------------------------------------------------------ „Tryb czytnika” (właściciel 2026-12-10)
    // Czytnik USB przy komputerze w biurze udaje klawiaturę. Gdy ekran RCP → Dziś jest otwarty i tryb włączony, szybkie cyfry + Enter (albo
    // 200 ms ciszy) to karta — ta sama logika co W.rcpCzytnikKrok w Panelu (terminal.html). Hub zapisuje odbicie regułą terminala
    // („Panel SP — biuro”, kto kliknął — w dzienniku), tylko dla osób transportu. Pamięć w urządzeniu; domyślnie włączony na komputerze.
    const CISZA_MS = 200, MIN_CYFR = 4, ODSTEP_MS = 80;
    const trybCzytnika = () => {
      const v = typeof Pamiec === 'undefined' ? '' : Pamiec.czytaj('rcp.trybCzytnika');      // Pamiec z app.js (atrapy testów jej nie mają)
      if (v === '1' || v === '0') return v === '1';
      return !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches);
    };
    let potwierdzenie = null;
    const zagraj = r => { try { if (window.GKDzwieki) window.GKDzwieki.zagraj(r); } catch (e) { /* bez dźwięku też działa */ } };
    async function odbijZCzytnika(karta) {
      try {
        const w = await api.post('odbicie', { karta });
        potwierdzenie = { ok: true, w, kiedy: Date.now() };
        zagraj(w.spoznienie_min > 0 ? 'blad' : 'sukces');
        await wczytaj();
      } catch (e) {
        potwierdzenie = { ok: false, tekst: komunikatBledu(e), kiedy: Date.now() };
        zagraj('blad');
        rysujTresc();
      }
    }
    let czytnik = { bufor: '', ostatni: 0 }, cisza = null;
    const wPolu = a => !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || !!a.closest('dialog[open], .okno'));
    const aktywny = () => S.czesc === 'dzis' && trybCzytnika() && document.visibilityState !== 'hidden' && document.body.contains(tresc)
      && tresc.offsetParent !== null && !wPolu(document.activeElement);
    const sluchacz = ev => {
      // ev.repeat: przytrzymana cyfra to nie brelok (recenzja 10.12 — jak w Panelu GK).
      if (ev.repeat || ev.ctrlKey || ev.altKey || ev.metaKey || !aktywny()) { czytnik = { bufor: '', ostatni: 0 }; return; }
      clearTimeout(cisza);
      const ms = Date.now();
      if (ev.key === 'Enter') {
        const odczyt = czytnik.bufor.length >= MIN_CYFR ? czytnik.bufor : '';
        czytnik = { bufor: '', ostatni: 0 };
        if (odczyt) { ev.preventDefault(); odbijZCzytnika(odczyt); }
        return;
      }
      if (!/^[0-9]$/.test(ev.key)) { czytnik = { bufor: '', ostatni: 0 }; return; }
      ev.preventDefault();
      czytnik = { bufor: (czytnik.bufor && ms - czytnik.ostatni < ODSTEP_MS ? czytnik.bufor : '') + ev.key, ostatni: ms };
      cisza = setTimeout(() => { const o = czytnik.bufor.length >= MIN_CYFR ? czytnik.bufor : ''; czytnik = { bufor: '', ostatni: 0 }; if (o) odbijZCzytnika(o); }, CISZA_MS);
    };
    // Ekran rysuje się od nowa przy każdym wejściu — jeden słuchacz naraz (poprzedni zdejmujemy).
    if (EKRANY.rcp._czytnik) document.removeEventListener('keydown', EKRANY.rcp._czytnik);
    EKRANY.rcp._czytnik = sluchacz;
    document.addEventListener('keydown', sluchacz);

    // ------------------------------------------------------------ widok „Dziś” (10.12) — tylko odczyt, dane z huba (GET /api/rcp/dzis)
    function rysujDzis() {
      const d = S.dzis || { osoby: [], odbicia: [] };
      const pasek = el('div', 'rcp-pasek');
      const tryb = przycisk('Tryb czytnika: ' + (trybCzytnika() ? 'włączony' : 'wyłączony'), 'maly' + (trybCzytnika() ? ' glowny' : ''), 'tryb-czytnika');
      tryb.setAttribute('aria-pressed', String(trybCzytnika()));
      pasek.append(el('b', '', poPolsku(d.dzien || dzisiaj())), przycisk('Odśwież', 'maly', 'odswiez'), tryb);
      tresc.appendChild(pasek);
      if (potwierdzenie && Date.now() - potwierdzenie.kiedy < 15000) {
        const p_ = el('div', 'karta rcp-czytnik-wynik ' + (potwierdzenie.ok ? (potwierdzenie.w.powtorzone ? '' : 'ok') : 'blad'));
        p_.setAttribute('role', 'status');
        if (!potwierdzenie.ok) p_.appendChild(el('b', '', potwierdzenie.tekst));
        else {
          const w = potwierdzenie.w;
          p_.append(el('b', '', w.nazwa || w.pracownik), el('span', '', ' — ' + (w.rodzaj === 'wyjscie' ? 'Wyjście' : 'Wejście') + ' '),
                    el('b', '', w.czas_lokalny || godz(w.czas)));
          const dod = w.powtorzone ? 'Już zapisane przed chwilą — drugi raz nie liczymy.' : (w.spoznienie_min > 0 ? 'Spóźnienie ' + w.spoznienie_min + ' min' : '');
          if (dod) p_.appendChild(el('span', 'slaby', ' ' + dod));
        }
        tresc.appendChild(p_);
      }
      if (trybCzytnika()) tresc.appendChild(el('p', 'slaby', 'Tryb czytnika: przyłóż brelok do czytnika przy tym komputerze — odbicie zapisze się jak na terminalu (wejście albo wyjście). Działa, gdy kursor nie stoi w polu tekstowym.'));
      const grupy = [['w_pracy', 'W pracy'], ['brak', 'Brakuje'], ['wyszedl', 'Wyszli'], ['pozniej', 'Zaczynają później']];
      const siatka = el('div', 'rcp-dzis');
      for (const [stan, tytul] of grupy) {
        const lista = (d.osoby || []).filter(o => o.stan === stan);
        if (stan === 'pozniej' && !lista.length) continue;
        const k = el('div', 'karta rcp-dzis-grupa' + (stan === 'brak' && lista.length ? ' alarm' : ''));
        k.appendChild(el('h3', '', tytul + ' · ' + lista.length));
        if (!lista.length) k.appendChild(el('p', 'slaby', 'Nikogo.'));
        for (const o of lista) {
          const r = el('div', 'rcp-szczegoly');
          const godziny = o.bez_zmian && o.godziny ? krotko(o.godziny.od) + '–' + krotko(o.godziny.do) : (o.zmiana ? 'zmiana ' + o.zmiana : '');
          r.append(el('b', '', o.nazwa), el('span', 'slaby', godziny));
          if (o.wejscie) r.appendChild(el('span', '', godz(o.wejscie) + (o.wyjscie ? '–' + godz(o.wyjscie) : '')));
          if (o.czas_min > 0) r.appendChild(el('span', '', 'dziś ' + hm(o.czas_min)));
          r.appendChild(el('span', 'slaby', 'miesiąc ' + hm(o.miesiac_min || 0)));
          for (const u of uwagiBiura(o.biuro)) r.appendChild(el('span', 'slaby', u));
          k.appendChild(r);
        }
        siatka.appendChild(k);
      }
      tresc.appendChild(siatka);
      tresc.appendChild(el('h3', '', 'Odbicia dziś · ' + (d.odbicia || []).length));
      if (!(d.odbicia || []).length) tresc.appendChild(el('div', 'karta', 'Dziś nikt się jeszcze nie odbił.'));
      const lista = el('ul', 'rcp-odbicia');
      for (const o of d.odbicia || []) {
        const li = el('li', '', godz(o.czas) + ' ' + o.nazwa + ' — ' + (o.rodzaj === 'wyjscie' ? 'wyjście' : 'wejście') + ' ');
        li.appendChild(el('span', 'slaby', o.zrodlo === 'korekta' ? '· ręcznie' + (o.powod ? ': ' + o.powod : '') : '· czytnik' + (o.urzadzenie ? ' · ' + o.urzadzenie : '') + (o.kto ? ' · zalogowany: ' + o.kto : '')));
        lista.appendChild(li);
      }
      if ((d.odbicia || []).length) tresc.appendChild(lista);
    }

    // ------------------------------------------------------------ widok „Grafik”
    function tabela(naglowki, wierszeT) {
      const pud = el('div', 'tabela-przewijana');
      const t = el('table', 'tabela-wsk');
      const tr0 = el('tr');
      for (const n of naglowki) tr0.appendChild(el('th', '', n));
      t.appendChild(el('thead')).appendChild(tr0);
      const cialo = el('tbody');
      for (const w of wierszeT) { const tr = el('tr'); for (const c of w) tr.appendChild(c instanceof Node ? c : el('td', '', c)); cialo.appendChild(tr); }
      t.appendChild(cialo);
      pud.appendChild(t);
      return pud;
    }

    function rysujGrafik() {
      const g = S.grafik || { wpisy: [], zmiany: {} };
      const dni = [0, 1, 2, 3, 4, 5, 6].map(i => dodajDni(S.tydzien, i));
      const plan = new Map((g.wpisy || []).map(w => [w.pracownik + '|' + w.dzien, w.zmiana]));
      const maja = new Set((S.karty || []).map(k => k.pracownik));
      const osoby = S.osoby.filter(p => maja.has(p.id) || dni.some(d => plan.has(p.id + '|' + d)));
      const pasek = el('div', 'rcp-pasek');
      const wstecz = przycisk('Poprzedni', 'maly', 'tydzien-wstecz'); wstecz.insertAdjacentHTML('afterbegin', ikonka('strzalka-lewo', 16));
      const dalej = przycisk('Następny', 'maly', 'tydzien-dalej'); dalej.insertAdjacentHTML('beforeend', ikonka('strzalka-prawo', 16));
      pasek.append(wstecz, el('b', '', poPolsku(S.tydzien) + ' – ' + poPolsku(dni[6])), dalej, przycisk('Kopiuj ten tydzień na następny', 'maly', 'kopiuj-tydzien'));
      // Własne godziny pracy osoby (np. 7:00–15:00) — przy nazwisku widać, od czego liczy się spóźnienie; ustawia je formularz niżej (rysujGodziny).
      const godziny = g.godziny || {};
      const opisGodzin = id => (godziny[id] ? ' · godziny ' + [godziny[id].od, godziny[id].do].map(t => String(t).replace(/^0(\d)/, '$1')).join('–') : '');
      // 10.12 (właściciel): kierowcy, biuro i kadra pracują bez zmian — w ich wierszu tylko odniesienie (godziny biura albo własne).
      const biuro = g.godziny_biura || { od: '08:00', do: '16:00' };
      const bezZmian = p => { const td = el('td', 'slaby', 'Bez zmian · ' + [(godziny[p.id] || biuro).od, (godziny[p.id] || biuro).do].map(krotko).join('–'));
                              td.colSpan = 7; return [td]; };
      const wiersze_ = osoby.map(p => [el('th', '', p.nazwa + opisGodzin(p.id), { scope: 'row' })].concat(p.bez_zmian ? bezZmian(p) : dni.map(d => {
        const td = el('td');
        const s = el('select', '', '', { 'data-grafik': '', 'data-pracownik': p.id, 'data-dzien': d, 'aria-label': p.nazwa + ' ' + d });
        s.appendChild(el('option', '', '—', { value: '' }));
        for (const k of Object.keys(g.zmiany || {})) {
          const o = el('option', '', k, { value: k, title: (g.zmiany[k].od || '') + '–' + (g.zmiany[k].do || '') });
          if (plan.get(p.id + '|' + d) === k) o.selected = true;
          s.appendChild(o);
        }
        td.appendChild(s);
        return td;
      })));
      tresc.append(pasek,
        el('p', 'slaby', 'Zmiany zaczynają się: ' + Object.keys(g.zmiany || {}).map(k => k + ' o ' + String(g.zmiany[k].od || '').replace(/^0/, '')).join(', ') + ' — odbicie po starcie zmiany to spóźnienie. Bez planu zmianę podpowiada godzina wejścia. Breloki przypisujesz w części „Breloki”; tu pojawiają się osoby z brelokiem.'),
        osoby.length ? tabela(['Osoba'].concat(dni.map((d, i) => dniTyg[i] + ' ' + d.slice(8) + '.' + d.slice(5, 7))), wiersze_)
                     : el('div', 'karta', 'Brak osób z brelokiem — przypisz je w części „Breloki”.'));
      rysujGodziny(godziny);
    }

    // Własne godziny pracy (właściciel 2026-11-30: „także w Trasach — tylko administratorzy”) — to samo co Panel → RCP → Grafik.
    function rysujGodziny(godziny) {
      const opis = g => [g.od, g.do].map(t => String(t).replace(/^0(\d)/, '$1')).join('–');
      const nazwa = id => (S.osoby.find(p => p.id === id) || { nazwa: id }).nazwa;
      const maja = Object.keys(godziny).sort((a, b) => String(nazwa(a)).localeCompare(String(nazwa(b)), 'pl'));
      tresc.append(el('h3', '', 'Własne godziny pracy · ' + maja.length),
        el('p', 'slaby', 'Dla osoby, która pracuje w innych godzinach niż zmiana, np. 7:00–15:00. Spóźnienie i braki odbić liczą się od jej godzin w dni, gdy jest na tej zmianie albo nie ma planu. Gdy wyjątkowo pracuje na innej zmianie, wpisz ją w grafiku. Zmiana przelicza też niezatwierdzone dni wstecz.'));
      const f = el('form', 'rcp-godziny-formularz', '', { autocomplete: 'off' });
      const wybor = el('select', '', '', { name: 'pracownik', required: 'required' });
      wybor.appendChild(el('option', '', '— wybierz —', { value: '' }));
      for (const p of S.osoby) wybor.appendChild(el('option', '', p.nazwa, { value: p.id }));
      const od = el('input', '', '', { type: 'time', name: 'od', required: 'required' });
      const dd = el('input', '', '', { type: 'time', name: 'do', required: 'required' });
      for (const [t, c] of [['Osoba', wybor], ['Od', od], ['Do', dd]]) { const l = el('label', '', t); l.appendChild(c); f.appendChild(l); }
      f.appendChild(el('button', 'glowny', 'Zapisz godziny', { type: 'submit' }));
      f.addEventListener('submit', async ev => {
        ev.preventDefault();
        try { const w = await api.post('godziny', { pracownik: wybor.value, od: od.value, do: dd.value }); komunikat('Godziny zapisane: ' + opis(w.godziny), 'ok'); await wczytaj(); }
        catch (e) { komunikat(komunikatBledu(e), 'blad'); }
      });
      tresc.appendChild(f);
      if (!maja.length) tresc.appendChild(el('div', 'karta', 'Wszyscy pracują w godzinach zmian.'));
      for (const id of maja) {
        const a = el('article', 'karta', '', { 'data-pracownik': id });
        const gora = el('div', 'karta-gora');
        const o = el('div'); o.append(el('h3', '', nazwa(id)), el('div', 'slaby', opis(godziny[id])));
        gora.append(o, przycisk('Wróć do godzin zmian', 'maly', 'godziny-usun'));
        a.appendChild(gora); tresc.appendChild(a);
      }
    }

    // ------------------------------------------------------------ widok „Breloki”
    function rysujKarty() {
      const karty = S.karty || [];
      const maja = new Set(karty.map(k => k.pracownik));
      const bez = S.osoby.filter(p => !maja.has(p.id));
      tresc.appendChild(el('p', 'slaby', 'Brelok przypisujesz osobie raz: kliknij pole „Numer karty” i przyłóż brelok do czytnika (czytnik sam wpisze numer i zatwierdzi). Jedna osoba ma jeden aktywny brelok; nowy zastępuje stary.'));
      const f = el('form', 'rcp-karta-formularz', '', { autocomplete: 'off' });
      const wybor = el('select', '', '', { name: 'pracownik', required: 'required' });
      wybor.appendChild(el('option', '', '— wybierz —', { value: '' }));
      for (const p of (bez.length ? bez : S.osoby)) wybor.appendChild(el('option', '', p.nazwa, { value: p.id }));
      const numer = el('input', '', '', { name: 'karta', inputmode: 'numeric', required: 'required', placeholder: 'przyłóż brelok do czytnika' });
      for (const [t, c] of [['Osoba', wybor], ['Numer karty', numer]]) { const l = el('label', '', t); l.appendChild(c); f.appendChild(l); }
      f.appendChild(el('button', 'glowny', 'Przypisz brelok', { type: 'submit' }));
      f.addEventListener('submit', async ev => {
        ev.preventDefault();
        try { const w = await api.post('karty', { pracownik: wybor.value, karta: numer.value.trim() }); komunikat('Brelok przypisany: ' + w.nazwa, 'ok'); await wczytaj(); }
        catch (e) { komunikat(komunikatBledu(e), 'blad'); }
      });
      tresc.appendChild(f);
      tresc.appendChild(el('h3', '', 'Przypisane breloki · ' + karty.length));
      if (!karty.length) tresc.appendChild(el('div', 'karta', 'Żaden brelok nie jest jeszcze przypisany.'));
      for (const k of karty) {
        const a = el('article', 'karta', '', { 'data-pracownik': k.pracownik });
        const gora = el('div', 'karta-gora');
        const opis = el('div'); opis.append(el('h3', '', k.nazwa || k.pracownik), el('div', 'slaby', 'numer: ' + k.numer));
        gora.append(opis, przycisk('Odepnij', 'maly', 'odepnij'));
        a.appendChild(gora); tresc.appendChild(a);
      }
      if (bez.length) tresc.append(el('h3', '', 'Bez breloka · ' + bez.length), el('p', 'slaby', bez.map(p => p.nazwa).join(', ')));
    }

    // ------------------------------------------------------------ widok „Plik dla płac”
    function rysujPlik() {
      tresc.appendChild(el('p', 'slaby', 'Plik zawiera tylko dni ZATWIERDZONE (płace nie dostają niesprawdzonych godzin) — kierowców i biura. Układ kolumn jest tymczasowy — dostosujemy go do wzoru z IMAG/Wapro, gdy go dostarczysz.'));
      const f = el('form', 'rcp-eksport', '', { autocomplete: 'off' });
      const od = el('input', '', '', { type: 'date', name: 'od', required: 'required', value: S.od });
      const dd = el('input', '', '', { type: 'date', name: 'do', required: 'required', value: S.do });
      const fmt = el('select', '', '', { name: 'format' });
      fmt.append(el('option', '', 'CSV (Excel, średnik)', { value: 'csv' }), el('option', '', 'TXT (tabulator)', { value: 'txt' }));
      fmt.value = S.eksport.format;
      const wszystkie = el('input', '', '', { type: 'checkbox', name: 'wszystkie' });
      wszystkie.checked = S.eksport.wszystkie;
      for (const [t, c] of [['Od', od], ['Do', dd], ['Format', fmt]]) { const l = el('label', '', t); l.appendChild(c); f.appendChild(l); }
      const lw = el('label', 'rcp-wybor'); lw.append(wszystkie, document.createTextNode(' Także niezatwierdzone (tylko podgląd roboczy)')); f.appendChild(lw);
      f.appendChild(el('button', 'glowny', 'Pobierz plik', { type: 'submit' }));
      const info = el('p', 'blad', '', { role: 'alert' }); info.hidden = true; f.appendChild(info);
      f.addEventListener('submit', async ev => {
        ev.preventDefault();
        S.od = od.value; S.do = dd.value; S.eksport = { format: fmt.value, wszystkie: wszystkie.checked };
        info.hidden = true;
        try {
          const w = await API.get('/api/rcp/eksport?od=' + S.od + '&do=' + S.do + '&format=' + S.eksport.format + (S.eksport.wszystkie ? '&wszystkie=1' : ''));
          if (!w.wiersze) { info.textContent = 'Brak zatwierdzonych dni w tym okresie — nie ma czego pobrać.'; info.hidden = false; return; }
          const blob = new Blob(['﻿' + w.tresc], { type: S.eksport.format === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob); a.download = w.nazwa_pliku;
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 2000);
          komunikat('Pobrano ' + w.nazwa_pliku + ' (' + w.wiersze + ' wierszy)', 'ok');
        } catch (e) { info.textContent = komunikatBledu(e); info.hidden = false; }
      });
      tresc.appendChild(f);
    }

    function rysujTresc() {
      tresc.textContent = '';
      chipy.querySelectorAll('.chip').forEach(b => { const jest = b.dataset.rcpCzesc === S.czesc; b.classList.toggle('wybrany', jest); b.setAttribute('aria-pressed', String(jest)); });
      if (S.blad) {
        const k = el('div', 'karta');
        if (S.brakDostepu) k.append(el('h2', '', 'RCP jest niedostępne dla tego konta'), el('p', 'slaby', S.blad));
        else k.append(el('h2', '', 'Nie udało się wczytać RCP'), el('p', 'slaby', S.blad), przycisk('Spróbuj ponownie', 'glowny', 'ponow'));
        tresc.appendChild(k);
        return;
      }
      if (S.czesc === 'dzis') rysujDzis(); else if (S.czesc === 'dni') rysujDni(); else if (S.czesc === 'zestawienie') rysujZestawienie(); else if (S.czesc === 'grafik') rysujGrafik(); else if (S.czesc === 'karty') rysujKarty(); else rysujPlik();
    }

    // ------------------------------------------------------------ zdarzenia
    for (const [k, n] of CZESCI) chipy.appendChild(el('button', 'chip', n, { type: 'button', 'data-rcp-czesc': k }));
    chipy.addEventListener('click', ev => {
      const b = ev.target.closest('[data-rcp-czesc]');
      if (!b) return;
      S.czesc = b.dataset.rcpCzesc; S.blad = '';
      if (S.czesc === 'plik') rysujTresc(); else wczytaj();
    });
    tresc.addEventListener('click', async ev => {
      const f = ev.target.closest('[data-filtr]');
      if (f) { S.filtr = f.dataset.filtr; rysujTresc(); return; }
      const okres = ev.target.closest('[data-rcp-okres]');
      if (okres) { const o = okresy(dzisiaj()).find(x => x.kod === okres.dataset.rcpOkres); if (o) { S.od = o.od; S.do = o.do; await wczytaj(); } return; }
      const osoba = ev.target.closest('[data-osoba-dni]');
      if (osoba) { S.czesc = 'dni'; S.szukaj = osoba.dataset.osobaDni; S.filtr = 'wszystkie'; rysujTresc(); return; }
      const b = ev.target.closest('[data-akcja]');
      if (!b) return;
      const wiersz = b.closest('[data-pracownik]');
      const pracownik = wiersz && wiersz.dataset.pracownik, dzien = wiersz && wiersz.dataset.dzien;
      switch (b.dataset.akcja) {
        case 'ponow': case 'odswiez': await wczytaj(); break;
        case 'zatwierdz-hurtem': await zatwierdzHurtem(); break;
        case 'tryb-czytnika': if (typeof Pamiec !== 'undefined') Pamiec.zapisz('rcp.trybCzytnika', trybCzytnika() ? '0' : '1'); b.blur(); rysujTresc(); break;
        case 'popraw': { const k = pracownik + '|' + dzien; if (S.otwarte.has(k)) S.otwarte.delete(k); else S.otwarte.add(k); rysujTresc(); break; }
        case 'zatwierdz': {
          const wd = (S.dni || []).find(d => d.pracownik === pracownik && d.dzien === dzien);
          const uwagi = wd && wd.anomalie.length;
          if (uwagi && !(await potwierdz('Zatwierdzić dzień z uwagami?', wd.anomalie.map(a => UWAGI[a] || a).join(', ') + '. Zatwierdź tylko, jeśli to się zgadza.', { tak: 'Zatwierdź', nie: 'Nie' }))) break;
          await wykonaj(() => api.post('zatwierdz', { pracownik, dzien, swiadomie: !!uwagi }), 'Dzień zatwierdzony');
          break;
        }
        case 'wycofaj': {
          const powod = await zapytajPowod('Wycofać zatwierdzenie?', 'Dlaczego? (zostanie zapisane)', 'Wycofaj');
          if (powod) await wykonaj(() => api.post('wycofaj', { pracownik, dzien, powod }), 'Zatwierdzenie wycofane');
          break;
        }
        case 'anuluj': {
          const powod = await zapytajPowod('Anulować odbicie?', 'Dlaczego? (odbicie zostaje w dzienniku, ale nie liczy się do godzin)', 'Anuluj odbicie');
          if (powod) await wykonaj(() => api.post('anuluj', { odbicie: b.dataset.odbicie, powod }), 'Odbicie anulowane');
          break;
        }
        case 'odepnij':
          if (await potwierdz('Odpiąć brelok?', 'Osoba nie będzie mogła odbijać się tym brelokiem, aż przypiszesz nowy.', { tak: 'Odepnij', nie: 'Nie' }))
            await wykonaj(() => api.post('karty', { pracownik, odepnij: true }), 'Brelok odpięty');
          break;
        case 'godziny-usun':
          if (await potwierdz('Wrócić do godzin zmian?', 'Spóźnienia tej osoby będą liczone od startu zmiany.', { tak: 'Wróć', nie: 'Nie' }))
            await wykonaj(() => api.post('godziny', { pracownik, od: '', do: '' }), 'Osoba wróciła do godzin zmian');
          break;
        case 'tydzien-wstecz': S.tydzien = dodajDni(S.tydzien, -7); await wczytaj(); break;
        case 'tydzien-dalej': S.tydzien = dodajDni(S.tydzien, 7); await wczytaj(); break;
        case 'kopiuj-tydzien':
          if (await potwierdz('Skopiować plan?', 'Plan tego tygodnia zastąpi plan następnego (dla osób, które mają wpisy w tym tygodniu).', { tak: 'Kopiuj', nie: 'Nie' }))
            await wykonaj(() => api.post('grafik', { kopiuj_tydzien_od: S.tydzien }), 'Plan skopiowany na następny tydzień');
          break;
        default: break;
      }
    });
    tresc.addEventListener('change', ev => {
      const s = ev.target;
      if (s.dataset && s.dataset.grafik !== undefined)
        wykonaj(() => api.post('grafik', { pracownik: s.dataset.pracownik, dni: [s.dataset.dzien], zmiana: s.value || null }), '');
    });
    tresc.addEventListener('submit', async ev => {
      const f = ev.target;
      if (!f.classList.contains('rcp-korekta')) return;
      ev.preventDefault();
      const wiersz = f.closest('[data-pracownik]');
      await wykonaj(() => api.post('korekta', { pracownik: wiersz.dataset.pracownik, rodzaj: f.rodzaj.value, czas: zOffsetem(f.czas.value), powod: f.powod.value.trim() }), 'Odbicie dodane');
    });

    chipy.querySelector('[data-rcp-czesc="dzis"]').classList.add('wybrany');
    await wczytaj();
  },
};
