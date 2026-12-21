/* Nasze własne miejsca i zaległe dostawy — dwa ekrany, które widzi biuro.

   Lokalizacja firmowa to NIE klient. Klient to ktoś, do kogo wozimy towar
   i komu liczymy okna czasowe, dowody dostawy i historię. Magazyn, plac czy
   produkcja to miejsca, z których wyjeżdżamy. Trzymanie jednego i drugiego
   na tej samej liście kończy się tym, że własny magazyn wpada na trasę jako
   dostawa — dlatego to osobna kartoteka i osobny znacznik na mapie.        */

/* Bez podziału na rodzaje. Kartoteka naszych miejsc wygląda dokładnie tak samo
   jak kartoteka klientów — te same pola, ten sam układ. Różnica jest jedna
   i tylko ta ma znaczenie: to są NASZE miejsca, z których wyjeżdżamy, a nie
   odbiorcy, do których wozimy. */

/* ================================================== nasze lokalizacje */

EKRANY.lokalizacje = {
  tytul: 'Miejsca wyjazdu',
  tylkoBiuro: true,
  async rysuj(pole) {
    const lista = await sprobuj(() => API.get('/api/lokalizacje?wszystkie=1')) || [];
    await odswiezLokalizacje();      // zeby wybor punktow na trasie tez byl swiezy
    const administrator = jestAdministratorem();

    pole.innerHTML = `
      <div class="pasek-narzedzi">
        <div class="male slaby" style="flex:1">
          Miejsca, z których wyjeżdżamy. Jedno z nich jest domyślną bazą całej firmy,
          a każdemu kierowcy można przypisać własne (Ustawienia → Ludzie).</div>
        <button class="glowny" id="l-nowa">+ Nowe miejsce wyjazdu</button>
      </div>
      ${lista.length ? lista.map(l => `
        <button class="przystanek ${l.domyslna ? 's-dostarczone' : 's-oczekuje'} kartoteka"
                data-lok="${l.id}" style="${l.aktywna ? '' : 'opacity:.55'}">
          <span class="numer" aria-hidden="true">${GKIkony.html('fabryka', 20)}</span>
          <span class="srodek">
            <span class="nazwa">${escHtml(l.nazwa)}${l.aktywna ? '' : ' <span class="male slaby">(ukryte)</span>'}</span>
            <span class="adres">${escHtml(adresJednymCiagiem(l)) || 'brak adresu'}</span>
            ${l.godziny ? `<span class="dopisek">${ikonka('zegar')}${escHtml(l.godziny)}</span>` : ''}
          </span>
          <span class="prawo">
            ${l.domyslna ? '<span class="plakietka p-dostarczone">domyślne</span>' : ''}
            ${l.lat == null ? '<span class="plakietka p-nieudane">brak na mapie</span>'
              : '<span class="plakietka p-dostarczone">na mapie</span>'}
          </span>
        </button>`).join('')
        : `<div class="karta"><div class="pusto"><span class="duza-ikona">${ikonka('fabryka')}</span>
             Nie ma jeszcze miejsca wyjazdu — magazynu, z którego wyjeżdżają auta.</div></div>`}

      ${lista.some(l => l.lat != null) ? `<div class="karta">
        <div class="karta-gora"><h2>Na mapie</h2></div>
        <div class="mapa" id="l-mapa"></div></div>` : ''}`;

    pole.querySelectorAll('[data-lok]').forEach(b => b.onclick =
      () => oknoLokalizacji(lista.find(l => l.id === Number(b.dataset.lok)), administrator));
    pole.querySelector('#l-nowa').onclick = () => oknoLokalizacji(null, administrator);

    const pojemnik = pole.querySelector('#l-mapa');
    if (pojemnik) {
      const mapa = Mapa.zaloz(pojemnik);
      const punkty = [];
      lista.filter(l => l.lat != null).forEach(l => {
        Mapa.znacznikFirmowy(mapa, l);
        punkty.push([l.lat, l.lon]);
      });
      Mapa.dopasujWidok(mapa, punkty);
    }
  },
};

function oknoLokalizacji(l, administrator) {
  const nowa = !l;
  l = l || { nazwa: '', ulica: '', kod: '', miasto: '', osoba: '', telefon: '',
             email: '', nip: '', godziny: '', uwagi: '', domyslna: 0, aktywna: 1 };
  okno({
    szkic: 'lokalizacja-' + (nowa ? 'nowa' : l.id),
    tytul: nowa ? 'Nowe miejsce wyjazdu' : l.nazwa,       // tytuł idzie przez textContent — bez escHtml (inaczej „&amp;”)
    tresc: `
      <label>Nazwa<input id="lo-nazwa" value="${escHtml(l.nazwa)}"
             placeholder="np. Strefa Płyt Wolsztyn"></label>
      <label>Ulica i numer<input id="lo-ulica" value="${escHtml(l.ulica)}"></label>
      <div class="dwie-kolumny">
        <label>Kod<input id="lo-kod" value="${escHtml(l.kod)}" placeholder="62-800"></label>
        <label>Miasto<input id="lo-miasto" value="${escHtml(l.miasto)}"></label>
      </div>
      <label>Osoba kontaktowa<input id="lo-osoba" value="${escHtml(l.osoba || '')}"></label>
      <div class="dwie-kolumny">
        <label>Telefon<input id="lo-telefon" value="${escHtml(l.telefon || '')}" inputmode="tel"></label>
        <label>E-mail<input id="lo-email" value="${escHtml(l.email || '')}" inputmode="email"></label>
      </div>
      <div class="dwie-kolumny">
        <label>NIP<input id="lo-nip" value="${escHtml(l.nip || '')}"></label>
        <label>Godziny<input id="lo-godziny" value="${escHtml(l.godziny || '')}"
               placeholder="np. 6:00-14:00"></label>
      </div>
      <label>Uwagi<textarea id="lo-uwagi">${escHtml(l.uwagi || '')}</textarea></label>
      <label class="plaska"><input type="checkbox" id="lo-domyslna" ${l.domyslna ? 'checked' : ''}>
        Domyślna baza wyjazdowa firmy</label>
      ${nowa ? '' : `<label class="plaska"><input type="checkbox" id="lo-aktywna"
        ${l.aktywna ? 'checked' : ''}> Miejsce wyjazdu używane</label>`}
      <p class="male slaby">Współrzędne program znajdzie sam po adresie. Domyślna baza jest
        punktem, od którego liczy się kilometry i czas trasy.</p>`,
    przyciski: [
      ...(nowa ? [] : [{ napis: '→ Przenieś do klientów', klik: async z => {
        if (!await potwierdz('Przenieść do kartoteki klientów?',
          'To miejsce przestanie być naszym miejscem wyjazdu, a stanie się zwykłym odbiorcą. '
          + 'Adres, telefon i uwagi idą razem z nim.')) return;
        const w = await sprobuj(() => API.post(`/api/lokalizacje/${l.id}/na-klienta`));
        if (!w) return;
        z();
        komunikat(w.odzyskany
          ? 'Wróciło do klientów — do tego samego wpisu, razem z historią dostaw.'
          : 'Przeniesione do klientów', 'ok');
        await odswiezLokalizacje(); stan.klienci = [];
        pokazEkran('lokalizacje');
      } }]),
      ...(!nowa && administrator ? [{ napis: 'Usuń', klasa: 'niszczacy', klik: async z => {
        if (!await potwierdz('Usunąć miejsce wyjazdu?',
          'Jeśli jest gdzieś użyta, zostanie tylko ukryta.')) return;
        const w = await sprobuj(() => API.del(`/api/lokalizacje/${l.id}`));
        if (!w) return;
        z();
        komunikat(w.schowana
          ? (w.na_trasach ? `Ukryte — stoi na ${w.na_trasach} `
              + `${odmiana(w.na_trasach, 'trasie', 'trasach', 'trasach')}, więc nie kasuję`
              : 'Miejsce wyjazdu ukryte')
          : 'Miejsce wyjazdu usunięte', 'ok');
        await odswiezLokalizacje();
        pokazEkran('lokalizacje');
      } }] : []),
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Zapisz', klasa: 'glowny', klik: async z => {
        const wart = id => (document.getElementById(id) || {}).value || '';
        const dane = {
          id: l.id, nazwa: wart('lo-nazwa').trim(),
          ulica: wart('lo-ulica').trim(), kod: wart('lo-kod').trim(),
          miasto: wart('lo-miasto').trim(), osoba: wart('lo-osoba').trim(),
          telefon: wart('lo-telefon').trim(), email: wart('lo-email').trim(),
          nip: wart('lo-nip').trim(), godziny: wart('lo-godziny').trim(),
          uwagi: wart('lo-uwagi').trim(),
          domyslna: document.getElementById('lo-domyslna').checked,
          aktywna: nowa ? 1 : (document.getElementById('lo-aktywna').checked ? 1 : 0),
        };
        if (!dane.nazwa) return komunikat('Podaj nazwę miejsca wyjazdu', 'blad');
        // Edycja istniejącej lokalizacji może poczekać w komputerze; nowa — nie (numer nadaje program, ekran go potrzebuje).
        const w = await sprobuj(() => nowa ? API.post('/api/lokalizacje', dane)
          : zapisBiura('POST', '/api/lokalizacje', dane, {
            opis: 'miejsce wyjazdu „' + dane.nazwa + '”', zrodla: ['/api/lokalizacje'],
            popraw: (sciezka, d) => {
              if (sciezka.split('?')[0] !== '/api/lokalizacje') return;
              wPamieci(d, l.id, x => Object.assign(x, dane, { domyslna: dane.domyslna ? 1 : 0 }));
            },
          }));
        if (!w) return;
        z(); komunikat(w.wKolejce ? KOMUNIKAT_KOLEJKI_BIURA : 'Zapisane', 'ok');
        await odswiezLokalizacje();
        pokazEkran('lokalizacje');
      } },
    ],
  });
}

/* ==================================================== zaległe dostawy */

EKRANY.zalegle = {
  tytul: 'Zaległe dostawy',
  tylkoBiuro: true,
  async rysuj(pole) {
    // Wprost przez API (audyt 2026-11-30, T13): błąd łapie pokazEkran i pokazuje „Nie udało się wczytać” z „Spróbuj
    // ponownie”. Przez sprobuj() ekran zostawał na zawsze na „Wczytuję…” z samym dymkiem.
    const wynik = await API.get('/api/zalegle');
    // Bez tego rozwijana lista kierowców jest pusta i nadrobienie ląduje
    // na trasie bez przypisanego kierowcy — czyli u nikogo.
    await listaKierowcow();
    const zalegle = wynik.zalegle;
    if (!zalegle.length) {
      pole.innerHTML = `<div class="karta"><div class="pusto"><span class="duza-ikona">${ikonka('haczyk')}</span>
        Nic nie zalega. Wszystko z ostatnich ${wynik.dni} dni zostało dowiezione
        albo czeka na dziś.</div></div>`;
      return;
    }
    const zaznaczone = new Set(zalegle.map(z => z.id));
    // Filtry (2026-11-17): dzień trasy, status dostawy, kierowca, auto. Miejsca wyjazdu zaległa dostawa nie niesie.
    const akcesoria = { data: z => z.data, id: z => z.id, sortDomyslny: 'nowe',
      status: z => [z.status].concat(z.do_przyjecia ? ['do_zatwierdzenia'] : []),
      kierowca: z => z.kierowca, auto: z => z.pojazd, miejsce: () => null };
    const def = {
      lista: 'zalegle', pola: ['sort', 'od', 'do', 'status', 'kierowca', 'auto'], statusy: FILTRY_STATUSY.zalegle,
      kierowcy: opcjeFiltra((stan.kierowcy || []).map(k => ({ id: k.id, nazwa: k.imie })), zalegle, z => z.kierowca, z => z.kierowca_imie),
      auta: opcjeFiltra((stan.pojazdy || []).filter(b => b.aktywny), zalegle, z => z.pojazd, z => z.pojazd_nazwa),
      sortOpis: 'najnowsze pierwsze', etykietaOd: 'Od dnia', etykietaDo: 'Do dnia',
    };
    const f = czytajFiltry('zalegle');

    const rysuj = () => {
      const widoczne = zastosujFiltry(zalegle, f, def.pola, akcesoria);
      const ukryteZaznaczone = zaznaczone.size - widoczne.filter(z => zaznaczone.has(z.id)).length;
      pole.innerHTML = `
        <div class="karta scisla">
          <div class="karta-gora"><h2 style="margin:0">Zaległe dostawy</h2>
            <span class="plakietka p-nieudane">${widoczne.length}</span></div>
          <p class="male slaby" style="margin-top:8px" id="z-opis">Punkty z ostatnich ${wynik.dni} dni,
            których nie udało się dowieźć. Zaznacz je i wskaż dzień — program przeniesie
            je na trasę i zapamięta, z którego dnia zalegają.</p>
        </div>
        ${htmlFiltrow(f, def, widoczne.length, zalegle.length)}
        ${widoczne.length ? '' : pustoPoFiltrach('Żadna zaległa dostawa')}
        ${widoczne.map(z => `
          <label class="przystanek s-nieudane" style="cursor:pointer">
            <input type="checkbox" class="zaznacz-gk" data-zal="${z.id}" ${zaznaczone.has(z.id) ? 'checked' : ''}>
            <span class="srodek">
              <span class="nazwa">${escHtml(z.klient_nazwa)}</span>
              <span class="adres">${escHtml(adresJednymCiagiem(z)) || 'brak adresu'}</span>
              <span class="dopisek">${dzienNaEkranie(z.data)} · ${escHtml(z.kierowca_imie || 'bez kierowcy')}
                · ${z.ile_dni ? `${z.ile_dni} ${odmiana(z.ile_dni, 'dzień', 'dni', 'dni')} temu` : 'dziś'}</span>
              ${z.status === 'nieudane' && z.powod
                ? `<span class="dopisek">${ikonka('zamknij')}${escHtml(z.powod)}</span>`
                : '<span class="dopisek">nie zamknięte do końca dnia</span>'}
              ${z.towar ? `<span class="dopisek">${ikonka('paczka')}${escHtml(z.towar)}</span>` : ''}
            </span>
          </label>`).join('')}

        <div class="karta">
          <div class="karta-gora"><h2>Wyznacz nadrobienie</h2></div>
          <div class="dwie-kolumny">
            <label>Na dzień<input type="date" id="z-data" value="${jutro()}"></label>
            <label>Kierowca<select id="z-kierowca">
              <option value="">— dowolny —</option>
              ${(stan.kierowcy || []).map(k =>
                `<option value="${k.id}">${escHtml(k.imie)}</option>`).join('')}
            </select></label>
          </div>
          <button class="glowny duzy" id="z-przenies">Przenieś zaznaczone</button>
          ${ukryteZaznaczone ? `<p class="male slaby" style="margin-top:8px">Zaznaczone, ale ukryte filtrami
            (${ukryteZaznaczone}), nie zostaną przeniesione.</p>` : ''}
          <p class="male slaby" style="margin-top:8px">Jeśli tego dnia jest już trasa tego
            kierowcy, punkty dopiszą się do niej. Jeśli nie — program założy nową.</p>
        </div>`;

      pole.querySelectorAll('[data-zal]').forEach(c => c.onchange = () => {
        const id = Number(c.dataset.zal);
        c.checked ? zaznaczone.add(id) : zaznaczone.delete(id);
      });
      podepnijFiltry(pole, 'zalegle', f, def, rysuj);
      // 21.12 (właściciel): Prezes i Podgląd Spedycji tylko oglądają listę — bez zaznaczania i „Wyznacz nadrobienie”
      // (zapis i tak odrzuca serwer: /api/zalegle/przenies → 403 dla każdego podglądu).
      if (jestPodgladem()) {
        pole.querySelectorAll('[data-zal]').forEach(c => c.remove());
        pole.querySelectorAll('label.przystanek').forEach(l => { l.style.cursor = 'default'; });
        const karta = pole.querySelector('#z-przenies');
        if (karta && karta.closest('.karta')) karta.closest('.karta').remove();
        const opis = pole.querySelector('#z-opis');
        if (opis) opis.textContent = 'Punkty z ostatnich ' + Number(wynik.dni) + ' dni, których nie udało się dowieźć. '
          + 'Tylko do wglądu — nadrobienie wyznacza biuro.';
        return;
      }
      pole.querySelector('#z-przenies').onclick = async () => {
        const punkty = widoczne.filter(z => zaznaczone.has(z.id)).map(z => z.id);     // tylko widoczne i zaznaczone — ukryte filtrem zostają
        if (!punkty.length) return komunikat('Zaznacz choć jeden punkt', 'blad');
        const data = pole.querySelector('#z-data').value;
        const kierowca = pole.querySelector('#z-kierowca').value;
        if (!data) return komunikat('Wskaż dzień', 'blad');
        if (!await potwierdz('Przenieść na nowy dzień?',
          `${punkty.length} ${odmiana(punkty.length, 'punkt', 'punkty', 'punktów')} trafi na `
          + `trasę ${dzienNaEkranie(data)}.`)) return;
        const w = await zRyzykiemKolejki(
          { punkty, data, kierowca: kierowca ? Number(kierowca) : null },
          d => zapisBiura('POST', '/api/zalegle/przenies', d, {
            opis: `przeniesienie zaległych dostaw (${punkty.length}) na ${dzienNaEkranie(data)}`,
            zrodla: ['/api/zalegle'],
            popraw: (sciezka, dt) => {
              if (sciezka !== '/api/zalegle' || !dt || !Array.isArray(dt.zalegle)) return;
              dt.zalegle = dt.zalegle.filter(x => !punkty.includes(x.id));
            },
          }));
        if (!w) return;
        // Bez programu numer trasy nada dopiero on — zostajemy na liście, z której punkty już zniknęły.
        if (w.wKolejce) { komunikat(KOMUNIKAT_KOLEJKI_BIURA, 'ok'); pokazEkran('zalegle'); return; }
        komunikat(`Przeniesione: ${w.przeniesione.length}`, 'ok');
        pokazEkran('trasa', { id: w.trasa });
      };
    };
    rysuj();
  },
};

/* ============================================ odrzucone zapisy z telefonów */

/* Zapisy, których serwer nie przyjął (punkt przeniesiony do kogoś innego,
   odwołany, brak załadunku…). Kopia leży na serwerze od pierwszej odmowy —
   telefon może zginąć. Biuro je pobiera albo przyjmuje jednym przyciskiem. */
/* 14.12.2026 (właściciel, F): „Nie chcę widzieć odrzuconych zapisów z telefonów nigdzie i nie informować o tym. Do sprawdzenia
   niech zostanie”. Cicha część Ustawienia → Serwer → „Odrzucone zapisy” (Szef Sprzedaży, Menedżer; serwer: próg „admin”), bez
   liczników: data, osoba, rodzaj zapisu i powód. Niżej to, co leży w TYM urządzeniu: półka zapisów telefonu (ponowienie)
   i nieprzyjęte zapisy biura (decyzje dawnej wstęgi). Niczego nie kasujemy sami. */
EKRANY.odrzucone = {
  tytul: 'Odrzucone zapisy',
  tylkoBiuro: true,
  async rysuj(pole) {
    const wynik = await API.get('/api/odrzucone');       // błąd → karta „Nie udało się wczytać” (pokazEkran), T13
    const lista = wynik.odrzucone || [];
    const naUrzadzeniu = `<div class="karta" id="odrzucone-urzadzenie" hidden><h2>Na tym urządzeniu</h2>
        <div id="odrzucone-zapisy"></div><div id="odrzucone-biuro"></div></div>`;
    const rysujUrzadzenie = async () => {
      const karta = pole.querySelector('#odrzucone-urzadzenie');
      if (!karta) return;
      await rysujOdrzucone(karta.querySelector('#odrzucone-zapisy')).catch(() => {});
      await rysujZapisyBiuraOdrzucone(karta.querySelector('#odrzucone-biuro'), rysujUrzadzenie).catch(() => {});
      karta.hidden = !karta.querySelector('#odrzucone-zapisy').innerHTML.trim() && !karta.querySelector('#odrzucone-biuro').innerHTML.trim();
    };
    if (!lista.length) {
      pole.innerHTML = `<div class="karta"><div class="pusto"><span class="duza-ikona">${ikonka('haczyk')}</span>Brak odrzuconych zapisów.</div></div>${naUrzadzeniu}`;
      rysujUrzadzenie();
      return;
    }
    pole.innerHTML = `
      <div class="karta scisla"><p class="male slaby" style="margin:0">
        Zapisy z telefonów, których program nie przyjął sam — do sprawdzenia. „Przyjmij” dopisuje podpis
        i zdjęcia do punktu tam, gdzie jest teraz. „Pobierz” zapisuje cały zapis
        w pliku.</p></div>
      ${naUrzadzeniu}
      ${lista.map(o => `<div class="karta scisla">
          <div class="karta-gora"><b>${escHtml(o.klient || (o.przystanek ? 'punkt ' + o.przystanek
            : (o.typ === 'raport' ? 'raport pracy' : 'zapis')))}</b>
            <span class="plakietka p-nieudane">${escHtml(o.typ === 'dostawa'
              ? (o.status === 'nieudane' ? 'nieudana dostawa' : 'dostawa') : (o.typ || '?'))}</span></div>
          <div class="male">${escHtml(o.kierowca || '?')}${o.czas ? ' · zapisane w telefonie ' + escHtml(czasNaEkran(o.czas)) : ''}
            · odrzucone ${escHtml(czasNaEkran(o.odrzucono || ''))}</div>
          <div class="male"><b>Powód:</b> ${escHtml(o.powod || (o.uszkodzony ? 'plik uszkodzony' : 'brak podanego powodu'))}</div>
          ${o.data_trasy ? `<div class="male slaby">punkt jest teraz na trasie
            ${escHtml(dzienNaEkranie(o.data_trasy))} (${escHtml(o.status_punktu)})</div>` : ''}
          <div class="male slaby">${o.podpis ? 'podpis' : 'bez podpisu'}${o.zdjec
            ? ' · ' + o.zdjec + ' ' + odmiana(o.zdjec, 'zdjęcie', 'zdjęcia', 'zdjęć') : ''}${
            o.odebral ? ' · odebrał: ' + escHtml(o.odebral) : ''}</div>
          ${o.notatka ? `<div class="male"><span class="slaby">Notatka:</span> ${escHtml(o.notatka)}</div>` : ''}
          ${o.podpis || o.zdjec ? `<div class="dp-media" data-podglad="${escHtml(o.nazwa)}">
            <button class="maly" data-pokaz-podglad="${escHtml(o.nazwa)}">Pokaż podpis i zdjęcia</button></div>` : ''}
          <div class="przyciski" style="margin-top:8px">
            <button class="maly" data-pobierz="${escHtml(o.nazwa)}">Pobierz</button>
            ${o.mozna_przyjac && !jestPrezesem() ? `<button class="maly" data-przyjmij="${escHtml(o.nazwa)}">
              Przyjmij</button>` : ''}
          </div>
        </div>`).join('')}`;

    /* Podgląd tego, co kierowca zebrał, żeby „Przyjmij” nie było decyzją w ciemno. Zapis z podpisem i zdjęciami
       jest ciężki, więc pierwsze 6 wczytujemy od razu (po jednym), a reszta na przycisk. */
    const wczytajPodglad = async (nazwa) => {
      const cel = pole.querySelector(`[data-podglad="${CSS.escape(nazwa)}"]`);
      if (!cel) return;
      const zapis = await API.get('/api/odrzucone/' + encodeURIComponent(nazwa)).catch(() => null);
      const op = (zapis && zapis.operacja) || {};
      const miniatura = (adres, opis, klasa) => `<button type="button" class="dp-miniatura${klasa || ''}"
        data-powieksz="${escHtml(adres)}" data-podpis="${escHtml(opis)}" aria-label="Powiększ: ${escHtml(opis)}">
        <img src="${escHtml(adres)}" alt="" loading="lazy"></button>`;
      const zdjecia = Array.isArray(op.zdjecia) ? op.zdjecia.filter(x => typeof x === 'string' && x.startsWith('data:image/')) : [];
      const podpis = typeof op.podpis === 'string' && op.podpis.startsWith('data:image/') ? op.podpis : '';
      cel.innerHTML = (podpis ? `<div class="dp-zal"><span class="slaby">Podpis odbierającego</span>
          <div class="dp-rzad">${miniatura(podpis, 'Podpis odbierającego', ' dp-podpis')}</div></div>` : '')
        + (zdjecia.length ? `<div class="dp-zal"><span class="slaby">Zdjęcia (${zdjecia.length})</span>
          <div class="dp-rzad">${zdjecia.map(x => miniatura(x, 'Zdjęcie z zapisu')).join('')}</div></div>` : '')
        || '<span class="male slaby">Nie udało się wczytać podglądu — użyj „Pobierz”.</span>';
      podepnijPowiekszenia(cel);   // 14.12: powiększenie nad oknem, strzałki po zdjęciach zapisu
    };
    pole.querySelectorAll('[data-pokaz-podglad]').forEach(b => b.onclick = () => wczytajPodglad(b.dataset.pokazPodglad));
    rysujUrzadzenie();
    (async () => {
      for (const b of [...pole.querySelectorAll('[data-pokaz-podglad]')].slice(0, 6)) {
        if (!document.body.contains(b)) return;         // biuro przeszło na inny ekran — reszta podglądów na przycisk
        await wczytajPodglad(b.dataset.pokazPodglad);
      }
    })();

    pole.querySelectorAll('[data-pobierz]').forEach(b => b.onclick = async () => {
      const zapis = await sprobuj(() => API.get('/api/odrzucone/' + encodeURIComponent(b.dataset.pobierz)));
      if (!zapis) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([JSON.stringify(zapis, null, 1)],
        { type: 'application/json' }));
      link.download = b.dataset.pobierz;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    });
    pole.querySelectorAll('[data-przyjmij]').forEach(b => b.onclick = async () => {
      if (!await potwierdz('Przyjąć ten dowód?',
        'Podpis i zdjęcia trafią do punktu, a punkt zamknie się tym zapisem kierowcy.')) return;
      const w = await sprobuj(() => API.post(
        '/api/odrzucone/' + encodeURIComponent(b.dataset.przyjmij) + '/przyjmij'), 'Przyjęte');
      if (w) pokazEkran('ustawienia', { czesc: 'odrzucone' });
    });
  },
};

function jutro() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return dataLokalna(d);              // nie UTC — po północy „jutro” było dzisiaj
}
