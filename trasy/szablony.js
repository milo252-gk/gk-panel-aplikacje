/* Zapisane trasy (biuro; w kodzie nadal „szablony”) i lista załadunku (kierowca).

   Zapisana trasa to zestaw klientów w stałej kolejności — „poniedziałek,
   Kalisz północ". Poranne układanie przestaje zaczynać się od zera.

   Lista załadunku to płaska lista towaru ze wszystkich punktów dnia do
   odhaczenia przy bramie magazynu. Dziś, żeby sprawdzić co ładować, trzeba
   wejść w każdy punkt po kolei — więc nikt tego nie robi.                   */

EKRANY.szablony = {
  tytul: 'Zapisane trasy',
  tylkoBiuro: true,
  async rysuj(pole) {
    const [szablony, kierowcy] = await Promise.all([
      API.get('/api/szablony'), listaKierowcow(), odswiezLokalizacje(),   // lokalizacje: filtr „Miejsce wyjazdu”
    ]);
    const busy = stan.pojazdy.filter(b => b.aktywny);
    // Filtry (2026-11-17): pola zapisanej trasy — data zapisania, kierowca, auto, miejsce wyjazdu (baza). Statusu nie ma.
    const akcesoria = { data: s => String(s.utworzono || '').slice(0, 10), id: s => s.id, status: () => [],
      kierowca: s => s.kierowca, auto: s => s.pojazd, miejsce: s => s.baza };
    const miejsca = (stan.lokalizacje || []).map(l => [String(l.id), l.nazwa]);
    const def = {
      lista: 'szablony', pola: ['sort', 'od', 'do', 'kierowca', 'auto'].concat(miejsca.length ? ['miejsce'] : []),
      kierowcy: opcjeFiltra(kierowcy.map(k => ({ id: k.id, nazwa: k.imie })), szablony, s => s.kierowca, s => s.kierowca_imie),
      auta: opcjeFiltra(busy, szablony, s => s.pojazd, s => s.pojazd_nazwa), miejsca,
      sortOpis: 'nazwa A–Z', etykietaOd: 'Zapisana od dnia', etykietaDo: 'Zapisana do dnia',
    };
    const f = czytajFiltry('szablony');
    const rysujEkran = () => {
    const widoczne = zastosujFiltry(szablony, f, def.pola, akcesoria);
    const bezFiltrow = !aktywneFiltry(f, def.pola).length;

    pole.innerHTML = `
      <div class="pasek-narzedzi">
        ${przelacznikWidokuTras('zapisane')}
        <button class="glowny" id="sz-nowy">+ Nowa zapisana trasa</button>
      </div>
      <p class="male slaby">Zapisana trasa pamięta klientów i ich kolejność — trasę na dzień robisz z niej jednym kliknięciem.</p>

      ${szablony.length ? htmlFiltrow(f, def, widoczne.length, szablony.length) : ''}
      ${widoczne.length ? widoczne.map(s => `
        <div class="karta">
          <div class="karta-gora">
            <div>
              <h3 style="margin:0">${escHtml(s.nazwa)}</h3>
              <div class="male slaby">${s.ile} ${odmiana(s.ile, 'punkt', 'punkty', 'punktów')}
                ${s.kierowca_imie ? '· ' + escHtml(s.kierowca_imie) : ''}
                ${s.pojazd_nazwa ? '· ' + escHtml(s.pojazd_nazwa) : ''}</div>
            </div>
            <div class="przyciski">
              <button class="maly" data-usun="${s.id}">${ikonka('kosz')}Usuń</button>
              <button class="maly" data-edytuj="${s.id}">${ikonka('edytuj')}Zmień</button>
              <button class="maly" data-uzyj="${s.id}">Zrób z tego trasę</button>
            </div>
          </div>
          <div class="male">${s.punkty.map((p, i) =>
            `${i + 1}. ${p.nasze ? ikonka('fabryka') : ''}${escHtml(p.klient_nazwa)}`).join(' &nbsp;·&nbsp; ') || '<i>pusty</i>'}</div>
        </div>`).join('')
        : szablony.length && !bezFiltrow ? pustoPoFiltrach('Żadna zapisana trasa')
        : `<div class="karta"><div class="pusto"><span class="duza-ikona">${GKIkony.html('zapisane', 38)}</span>
             Nie ma jeszcze żadnej zapisanej trasy.
             <div class="male" style="margin-top:8px">Najprościej: otwórz gotową trasę
               i użyj „Dodaj do zapisanych tras” (w „Dane trasy”).</div></div></div>`}`;

    podepnijPrzelacznikWidokuTras(pole, dzisiaj());
    pole.querySelector('#sz-nowy').onclick = () => oknoSzablonu(null, kierowcy, busy);
    pole.querySelectorAll('[data-edytuj]').forEach(b => b.onclick = () =>
      oknoSzablonu(szablony.find(s => s.id === Number(b.dataset.edytuj)), kierowcy, busy));
    pole.querySelectorAll('[data-uzyj]').forEach(b => b.onclick = () =>
      oknoTrasyZSzablonu(szablony.find(s => s.id === Number(b.dataset.uzyj)), kierowcy, busy));
    pole.querySelectorAll('[data-usun]').forEach(b => b.onclick = async () => {
      if (!await potwierdz('Usunąć zapisaną trasę?', 'Trasy zrobione z niej zostają nietknięte.')) return;
      const w = await sprobuj(() => API.del('/api/szablony/' + b.dataset.usun), 'Usunięto');
      if (w) pokazEkran('szablony');
    });
    podepnijFiltry(pole, 'szablony', f, def, rysujEkran);
    };
    rysujEkran();
  },
};

async function oknoSzablonu(s, kierowcy, busy) {
  // Tak samo jak przy trasie: lista naszych miejsc musi być aktualna w chwili,
  // w której ktoś ma z niej wybierać.
  await odswiezLokalizacje();
  const nowy = !s;
  s = s || { nazwa: '', kierowca: null, pojazd: null, uwagi: '', punkty: [],
             baza: null, uklad: 'baza_baza' };
  // Ta sama lista co przy trasie — jedna funkcja w biuro.js, zeby oba okna
  // nie rozjechaly sie po pierwszej zmianie. Klucze niosa typ („L3"/„K3"),
  // a kolejnosc zaznaczania jest kolejnoscia punktow w szablonie.
  const wybrane = s.punkty.map(kluczPunktu);
  const lista = (szukaj) => listaPunktowDoWyboru({ juz: new Set(), wybrane, szukaj });

  okno({
    tytul: nowy ? 'Nowa zapisana trasa' : 'Zapisana trasa: ' + s.nazwa,
    szerokie: true,
    tresc: `
      <label>Nazwa <span class="slaby">(np. „Poniedziałek — Kalisz północ”)</span>
        <input id="sb-nazwa" value="${escHtml(s.nazwa)}"></label>
      <div class="dwie">
        <label>Domyślny kierowca
          <select id="sb-kierowca"><option value="">— wybiorę przy tworzeniu —</option>
            ${kierowcy.map(k => `<option value="${k.id}" ${s.kierowca === k.id ? 'selected' : ''}>
              ${escHtml(k.imie)}</option>`).join('')}</select></label>
        <label>Domyślne auto
          <select id="sb-pojazd"><option value="">— nie wybieram —</option>
            ${busy.map(b => `<option value="${b.id}" ${s.pojazd === b.id ? 'selected' : ''}>
              ${escHtml(b.nazwa)}</option>`).join('')}</select></label>
      </div>
      <div class="dwie">
        <label>Miejsce wyjazdu na tej trasie
          <select id="sb-baza"><option value="">— domyślne miejsce —</option>
            ${(stan.lokalizacje || []).filter(l => l.aktywna !== 0).map(l =>
              `<option value="${l.id}" ${s.baza === l.id ? 'selected' : ''}>
                ${escHtml(l.nazwa)}</option>`).join('')}</select></label>
        <label>Układ trasy
          <select id="sb-uklad">${opcjeUkladu(s.uklad)}</select></label>
      </div>
      <p class="male slaby" style="margin:-6px 0 10px">Układ jedzie razem z trasą
        zrobioną z tej zapisanej trasy — powtarzalny kurs między naszymi magazynami nie będzie
        co tydzień doliczał powrotu, którego nikt nie robi.</p>
      <label>Uwagi dla kierowcy<textarea id="sb-uwagi">${escHtml(s.uwagi || '')}</textarea></label>
      <h3 style="margin-top:14px">Punkty zapisanej trasy</h3>
      <p class="male slaby">Możesz wstawić także nasze miejsce — np. doładunek w magazynie
        w środku dnia. Kolejność bierze się z kolejności zaznaczania; poprawisz ją
        strzałkami po utworzeniu trasy.</p>
      <input id="sb-szukaj" placeholder="Szukaj po nazwie, mieście, ulicy…" autocomplete="off">
      <div id="sb-lista" style="margin-top:10px;max-height:38vh;overflow-y:auto">${lista('')}</div>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Zapisz trasę', klasa: 'glowny', klik: async z => {
        const nazwa = val('sb-nazwa');
        if (!nazwa) { komunikat('Podaj nazwę zapisanej trasy', 'blad'); return; }
        if (!wybrane.length) { komunikat('Zaznacz przynajmniej jeden punkt', 'blad'); return; }
        const dane = {
          id: s.id, nazwa,
          kierowca: document.getElementById('sb-kierowca').value || null,
          pojazd: document.getElementById('sb-pojazd').value || null,
          uwagi: val('sb-uwagi'),
          baza: document.getElementById('sb-baza').value || null,
          uklad: document.getElementById('sb-uklad').value,
          punkty: wybrane.map(punktZKlucza),
        };
        // Edycja istniejącej zapisanej trasy może poczekać w komputerze; nowa — nie (numer nadaje program).
        const w = await sprobuj(() => nowy ? API.post('/api/szablony', dane)
          : zapisBiura('POST', '/api/szablony', dane, {
            opis: 'zapisana trasa „' + nazwa + '”', zrodla: ['/api/szablony'],
            popraw: (sciezka, d) => {
              if (sciezka !== '/api/szablony') return;
              wPamieci(d, s.id, x => Object.assign(x, { nazwa, kierowca: dane.kierowca, pojazd: dane.pojazd,
                uwagi: dane.uwagi, baza: dane.baza, uklad: dane.uklad }));
            },
          }), 'Zapisano');
        if (w) { z(); pokazEkran('szablony'); }
      } },
    ],
    poOtwarciu: pole => {
      const przypnij = () => pole.querySelectorAll('#sb-lista input').forEach(p => {
        p.onchange = () => {
          const klucz = p.value;
          if (p.checked) { if (!wybrane.includes(klucz)) wybrane.push(klucz); }
          else wybrane.splice(wybrane.indexOf(klucz), 1);
        };
      });
      przypnij();
      pole.querySelector('#sb-szukaj').oninput = e => {
        pole.querySelector('#sb-lista').innerHTML = lista(e.target.value.trim().toLowerCase());
        przypnij();
      };
    },
  });
}

function oknoTrasyZSzablonu(s, kierowcy, busy) {
  okno({
    szkic: 'trasa-z-zapisanej-' + s.id,
    tytul: 'Nowa trasa z zapisanej trasy „' + s.nazwa + '”',
    tresc: `
      <p class="male slaby">Powstanie nowa trasa z ${s.ile}
        ${odmiana(s.ile, 'punktem', 'punktami', 'punktami')} w kolejności zapisanej trasy.</p>
      <label>Dzień<input type="date" id="ts-data" value="${dzisiaj()}"></label>
      <div class="dwie">
        <label>Kierowca
          <select id="ts-kierowca"><option value="">— jak w zapisanej trasie —</option>
            ${kierowcy.map(k => `<option value="${k.id}" ${s.kierowca === k.id ? 'selected' : ''}>
              ${escHtml(k.imie)}</option>`).join('')}</select></label>
        <label>Auto
          <select id="ts-pojazd"><option value="">— jak w zapisanej trasie —</option>
            ${busy.map(b => opcjaBusa(b, s.pojazd === b.id)).join('')}</select></label>
      </div>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Utwórz trasę', klasa: 'glowny', klik: async z => {
        if (!await zgodaNaBus(document.getElementById('ts-pojazd').value || s.pojazd)) return;
        const dzien = document.getElementById('ts-data').value;
        // Bez programu trasa czeka w tym komputerze (numer nada program) — wracamy do planu tego dnia.
        const w = await sprobuj(() => zapisBiura('POST', `/api/szablony/${s.id}/trasa`, {
          data: dzien,
          kierowca: document.getElementById('ts-kierowca').value || null,
          pojazd: document.getElementById('ts-pojazd').value || null,
        }, { opis: 'trasa z zapisanej „' + s.nazwa + '” na ' + dzienNaEkranie(dzien) }), 'Trasa utworzona');
        if (!w) return;
        z();
        pokazEkran(w.wKolejce ? 'trasy' : 'trasa', w.wKolejce ? { data: dzien } : { id: w.id });
      } },
    ],
  });
}

/* ==================================================== lista załadunku */

/* Załadunek nie jest już samym odhaczaniem na telefonie. Każda pozycja wymaga
   numeru zamówienia PRZEPISANEGO Z DOKUMENTU przy palecie — kierowca nie widzi
   numeru wpisanego przez biuro, bo wtedy przepisywałby go z ekranu i cała
   kontrola nic by nie dawała. Telefon porównuje skróty na miejscu, więc
   pomyłka wychodzi pod rampą, a nie po powrocie.

   Zdjęcie przy pozycji jest od UI etapu 2 (2026-10-12, decyzja właściciela)
   NIEOBOWIĄZKOWE — zdjęcie każdej palety z osobna trzymało kierowcę pod rampą.
   Zamiast tego jest jedno, też nieobowiązkowe, „📷 Zdjęcie ładunku” całego
   auta nad listą (oknoZdjeciaLadunku).                                       */

EKRANY.zaladunek = {
  tytul: 'Załadunek',
  async rysuj(pole, param) {
    const data = param.data || dzisiaj();
    const trasa = await wczytajMojaTrase(data);
    if (!trasa || !trasa.przystanki.length) {
      pole.innerHTML = `<div class="karta"><div class="pusto"><span class="duza-ikona">${ikonka('paczka')}</span>
        Na ten dzień nie ma czego ładować.</div></div>`;
      return;
    }
    // Nasze miejsca nie sa pozycjami zaladunku: przy doladunku w magazynie nie
    // ma dokumentu z numerem przy palecie ani palety do sfotografowania.
    const pozycje = trasa.przystanki.filter(p => p.status !== 'odwolany' && !p.nasze);
    trasa.zdjecia_ladunku = Number(await Kolejka.przypomnij('zdjecia-ladunku-' + trasa.id)) || 0;
    // Wybór właściciela 7.12 (T-55): karta pokazywała naraz niebieską wstęgę o czasie pracy, czerwone ostrzeżenie i stały
    // akapit instrukcji — ostrzeżenie o złym numerze ginęło między nimi. Teraz: jedna krótka linia (od kiedy liczy się
    // czas pracy i ile pozycji jest jeszcze bez numeru — tak krótka, żeby na telefonie 360 px stała w jednym wierszu),
    // czerwone ostrzeżenie bez zmian, a instrukcja pod znakiem „i” przy tytule (dotknięcie pokazuje i chowa). Otwarta
    // instrukcja zostaje otwarta po potwierdzeniu pozycji (przerysowanie), a po ponownym wejściu na ekran jest schowana.
    let instrukcjaOtwarta = false;

    const rysuj = () => {
      // Sprawdzanie płyt i „Do zabrania dodatkowo” (2026-12-07): pozycja jest gotowa, gdy ma numer zamówienia i — jeśli
      // biuro dopisało coś do zabrania — zaznaczone „Zabrane” (brakiZaladunku). Pozycja potwierdzona starszą wersją
      // (bez potwierdzenia płyt) zostaje gotowa — chyba że program pilnuje płyt (twarda blokada 7.12, pole trasy
      // `plyty_wymagane`): wtedy czeka na „Sprawdzone — brak widocznych uszkodzeń” (okno pozycji: numer i zaznaczenie jeszcze raz).
      const wymPlyt = !!trasa.plyty_wymagane;
      const gotowe = pozycje.filter(p => !brakiZaladunku(p, wymPlyt).length).length;
      // „Załaduję później” (10.12): odłożona pozycja nie jest gotowa („1 z 3” zostaje), ale nie liczy się do braków wyjazdu.
      const pozniej = pozycje.filter(odlozonaNaPozniej).length;
      const bezNumeru = pozycje.filter(p => !p.zaladowano_o && !odlozonaNaPozniej(p)).length;
      const bezZabrane = pozycje.filter(p => !odlozonaNaPozniej(p) && brakiZaladunku(p).includes('zabrane')).length;
      const bezPlyt = pozycje.filter(p => brakiZaladunku(p, wymPlyt).includes('płyty')).length;
      const niezgodne = pozycje.filter(p => p.zaladowano_o && p.zaladunek_zgodny === 0
                                            && p.dokument_podany).length;
      const zMagazynu = !!trasa.zaladowane && typeof plakietkaZaladowane === 'function' && gotowe < pozycje.length;   // #11
      // Audyt 18.12: pozycja dopisana przez biuro PO „Załadowane” od magazynu trzyma start (kierowca potwierdza ją sam), a licznik
      // i pasek ustępują plakietce magazynu — kierowca widział zieloną plakietkę bez przycisku startu i bez słowa, czego brakuje.
      const dopisane = zMagazynu && typeof dopisanyPoZaladunku === 'function'
        ? pozycje.filter(p => dopisanyPoZaladunku(p, trasa) && !odlozonaNaPozniej(p) && brakiZaladunku(p, wymPlyt).length) : [];
      pole.innerHTML = `
        <div class="karta scisla">
          <div class="karta-gora"><h2 style="margin:0">Do załadowania<button type="button" class="miara-i gk-i" id="z-info"
              aria-label="Jak potwierdzać załadunek" aria-expanded="${instrukcjaOtwarta}" aria-controls="z-instrukcja">i</button></h2>
            ${zMagazynu ? '' : `<span class="plakietka ${gotowe === pozycje.length ? 'p-dostarczone' : 'p-w_toku'}">
              ${gotowe} z ${pozycje.length}</span>`}</div>
          ${/* Decyzja właściciela 18.12: „Załadowane HH:MM · imię” — magazyn załadował auto w GK Produkcja; własne odhaczanie kierowcy bez zmian.
               Przegląd 18.12 #11: gdy magazyn załadował, a kierowca nie odhaczył wszystkiego, licznik „0 z N” i pasek postępu ustępują
               „Załadowane przez magazyn HH:MM · imię” (sprzeczne obok siebie); kierowca może dalej odhaczać pozycje. */
            zMagazynu ? `<div class="zaladunek-magazynu">${plakietkaZaladowane(trasa, 'magazyn')}</div>`
            : trasa.zaladowane && typeof plakietkaZaladowane === 'function' ? `<div class="zaladunek-magazynu">${plakietkaZaladowane(trasa)}</div>` : ''}
          ${zMagazynu ? '' : `<div class="postep"><i class="ok" style="width:${
            pozycje.length ? gotowe / pozycje.length * 100 : 0}%"></i></div>`}
          ${trasa.status === 'planowana' && trasa.start_o && gotowe < pozycje.length && (bezNumeru || bezZabrane || bezPlyt) ? `
            <div class="male zaladunek-stan${bezNumeru && bezZabrane ? ' dwa-braki' : ''}" id="z-stan"><span>${ikonka('zegar')}Pracuję od <b>${escHtml(samaGodzina(trasa.start_o))}</b></span>
              ${htmlBrakowZaladunku(bezNumeru, bezZabrane, bezPlyt, !!trasa.wz_wymagane)}</div>` : ''}
          ${dopisane.length ? `<div class="wstega uwaga" id="z-dopisane" style="margin-top:10px">${ikonka('ostrzezenie')}Dopisane po załadunku magazynu:
              <b>${escHtml(dopisane.map(x => x.klient_nazwa).join(', '))}</b>. Potwierdź ${dopisane.length === 1 ? 'tę pozycję' : 'te pozycje'} sam — potem ruszysz.</div>` : ''}
          ${typeof htmlBrakuWzBiura === 'function' ? htmlBrakuWzBiura(trasa) : ''}
          ${pozniej ? `<div class="male zaladunek-stan" id="z-pozniej-stan"><span>${ikonka('paczka')}Załadujesz później: <b>${escHtml(pozniej)}</b></span>
              <span>numer wpiszesz przy kolejnym ładowaniu</span></div>` : ''}
          ${niezgodne ? `<div class="wstega blad" style="margin-top:10px">
              ${niezgodne === 1 ? 'Jedna pozycja ma'
                : `${niezgodne} ${odmiana(niezgodne, 'pozycja ma', 'pozycje mają', 'pozycji ma')}`}
              numer niezgodny z zamówieniem. Sprawdź, czy w aucie stoi właściwy towar.</div>` : ''}
          <p class="male slaby" id="z-instrukcja" style="margin-top:10px"${instrukcjaOtwarta ? '' : ' hidden'}>${trasa.wz_wymagane
            ? 'Przy każdej pozycji potwierdź załadunek, a potem zrób <b>jedno zdjęcie całego ładunku</b>. WZ fotografujesz dopiero <b>u klienta</b> — po wydaniu towaru, z numerem i podpisem klienta.'
            : `Przy każdej pozycji przepisz numer
            zamówienia <b>z dokumentu przy towarze</b>. Zdjęcie nie jest obowiązkowe — wystarczy
            jedno całego ładunku. Działa bez zasięgu.`}</p>
          <button type="button" class="duzy" id="z-ladunek">${ikonka('aparat')}Zdjęcie ładunku${
            trasa.zdjecia_ladunku ? ` <span class="plakietka p-dostarczone">${ikonka('haczyk')}${trasa.zdjecia_ladunku}</span>` : ''}</button>
        </div>
        ${pozycje.map((p, i) => {
          const zrobione = !!p.zaladowano_o;
          const zle = zrobione && p.zaladunek_zgodny === 0 && p.dokument_podany;
          // „Do zabrania dodatkowo” bez „Zabrane” — pozycja nie jest jeszcze zielona, choć numer już ma.
          const czekaZabrane = brakiZaladunku(p).includes('zabrane');
          const czekaPlyty = brakiZaladunku(p, wymPlyt).includes('płyty');
          const gotowa = zrobione && !czekaZabrane && !czekaPlyty;
          const naPozniej = odlozonaNaPozniej(p);
          return `
          <button class="przystanek ${zle ? 's-nieudane' : gotowa ? 's-dostarczone' : 's-oczekuje'}"
                  data-poz="${p.id}">
            <span class="numer">${zle ? '!' : gotowa ? ikonka('haczyk') : i + 1}</span>
            <span class="srodek">
              <span class="nazwa">${escHtml(p.klient_nazwa)}</span>
              <span class="adres">${escHtml(p.towar || 'towar nieokreślony')}</span>
              ${zrobione ? `<span class="dopisek">${zle
                  ? (ikonka('ostrzezenie') + 'numer nie zgadza się z zamówieniem')
                  : trasa.wz_wymagane ? ikonka('haczyk') + 'załadowane'            // 16.12: bez numeru — WZ fotografuje się u klienta
                  // 21.12: biuro nie podało numeru — nie było z czym porównać, więc nie „zgodny”, tylko „zapisany”.
                  : (ikonka('raporty') + 'numer ') + escHtml(p.numer_kierowcy || '') + (p.dokument_podany ? ' — zgodny' : ' — zapisany')}</span>` : ''}
              ${dopisane.includes(p) ? `<span class="dopisek do-zabrania-czeka">${ikonka('ostrzezenie')}dopisane po załadunku magazynu — potwierdź</span>` : ''}
              ${czekaPlyty ? `<span class="dopisek do-zabrania-czeka">${ikonka('ostrzezenie')}zaznacz „Sprawdzone — brak widocznych uszkodzeń”</span>` : ''}
              ${jestCoZabrac(p) ? `<span class="dopisek${czekaZabrane ? ' do-zabrania-czeka' : ''}">${ikonka('paczka')}do zabrania dodatkowo${
                  czekaZabrane ? ' — zaznacz „Zabrane”' : p.zabrane_o ? ' — zabrane' : ''}</span>` : ''}
              ${p.z_dnia ? `<span class="dopisek">${ikonka('zegar')}zaległe z ${escHtml(dzienNaEkranie(p.z_dnia))}</span>` : ''}
              ${naPozniej ? `<span class="dopisek do-zabrania-czeka">${ikonka('zegar')}załadujesz później</span>` : ''}
              ${p.notatka_zaladunku ? `<span class="dopisek">${ikonka('notatka')}${escHtml(p.notatka_zaladunku)}</span>` : ''}
            </span>
          </button>`;
        }).join('')}
        ${trasa.status === 'planowana' && !ileDoZaladunku(trasa) ? `
          <button class="glowny duzy" id="z-start">${ikonka('odtworz')}${trasa.start_o ? 'Rozpocznij trasę' : 'Rozpocznij pracę'}</button>` : ''}`;
      pole.querySelectorAll('[data-poz]').forEach(b => b.onclick = () => {
        oknoZaladunku(pozycje.find(p => p.id === Number(b.dataset.poz)), trasa, rysuj);
      });
      pole.querySelector('#z-ladunek').onclick = () => oknoZdjeciaLadunku(trasa, rysuj);
      pole.querySelector('#z-info').onclick = () => {
        instrukcjaOtwarta = !instrukcjaOtwarta;
        pole.querySelector('#z-instrukcja').hidden = !instrukcjaOtwarta;
        pole.querySelector('#z-info').setAttribute('aria-expanded', String(instrukcjaOtwarta));
      };
      // Wszystko potwierdzone — kierowca stoi pod rampą na tym ekranie, więc
      // rusza stąd, bez szukania przycisku na Mojej trasie (ta sama akcja).
      const start = pole.querySelector('#z-start');
      if (start) start.onclick = () => rozpocznijZlecenie(trasa, data);
    };
    rysuj();
  },
};

function oknoZaladunku(p, trasa, odswiez, pelne) {
  // Trasa od 15.12 (pole programu `wz_wymagane`): potwierdzenie WZ zamiast przepisywania numeru zamówienia (web/wz.js).
  if (trasa && trasa.wz_wymagane && typeof oknoZaladunkuWz === 'function') return oknoZaladunkuWz(p, trasa, odswiez);
  // Pozycja już potwierdzona, do której biuro dopisało „Do zabrania dodatkowo”: samo „Zabrane”, bez przepisywania numeru.
  // Brak samego „Sprawdzone — brak widocznych uszkodzeń” (twarda blokada) — pełne okno: numer i zaznaczenie płyt jeszcze raz.
  if (!pelne && p.zaladowano_o && p.numer_kierowcy && brakiZaladunku(p).includes('zabrane')
      && !brakiZaladunku(p, !!(trasa && trasa.plyty_wymagane)).includes('płyty')) {
    return oknoSamegoZabrane(p, trasa, odswiez);
  }
  const zdjecia = [];
  // „Załaduję później” (decyzja właściciela 10.12): tylko przy pozycji bez numeru, której dostawa jeszcze czeka.
  const moznaOdlozyc = !p.zaladowano_o && p.status === 'oczekuje' && !odlozonaNaPozniej(p);
  okno({
    tytul: p.klient_nazwa,              // tytuł idzie przez textContent — bez escHtml (inaczej „&amp;” w nazwie)
    tresc: `
      <p class="male slaby">${escHtml(p.towar || 'towar nieokreślony')}</p>
      ${p.zaladowano_o ? `<div class="wstega ${p.zaladunek_zgodny ? 'ok' : 'blad'}">
          Ta pozycja jest już potwierdzona${p.zaladunek_zgodny ? '' : ', ale numer się nie zgadzał'}.
          Możesz potwierdzić jeszcze raz.</div>` : ''}
      ${odlozonaNaPozniej(p) ? `<div class="wstega info" id="z-odlozona">${ikonka('zegar')}Odłożone na później${
          escHtml(samaGodzina(p.zaladuje_pozniej_o) ? ' (' + samaGodzina(p.zaladuje_pozniej_o) + ')' : '')}. Gdy załadujesz,
          wpisz numer i potwierdź — bez tego tej dostawy nie zakończysz.</div>` : ''}
      <label>Numer zamówienia
        <span class="slaby">(przepisz z dokumentu przy towarze)</span>
        <input id="z-numer" autocapitalize="characters" autocomplete="off"
               inputmode="text" placeholder="np. WZ 12/34"></label>
      ${p.dokument_podany === false ? `<div class="male slaby">
          Biuro nie podało numeru dla tej pozycji — zapiszemy to, co wpiszesz.</div>` : ''}
      ${moznaOdlozyc ? `<div class="zaladuj-pozniej">
          <button type="button" id="z-pozniej" style="width:100%">${ikonka('zegar')}Załaduję później</button>
          <div class="male slaby" style="margin-top:4px">Ładujesz to w trakcie trasy? Ruszysz bez tej pozycji, a numer wpiszesz
            przy kolejnym ładowaniu.</div></div>` : ''}
      <label class="plaska pole-plyt"><input type="checkbox" id="z-plyty"><span>${TEKST_PLYT}</span></label>
      ${jestCoZabrac(p) ? htmlDoZabrania(p, true) : ''}
      <label style="margin-top:12px">Notatka <span class="slaby">(nieobowiązkowa — zobaczy ją biuro)</span>
        <textarea id="z-notatka" maxlength="300" rows="2"
                  placeholder="np. brak 2 paczek">${escHtml(p.notatka_zaladunku || '')}</textarea></label>
      <label style="margin-top:12px">Zdjęcie <span class="slaby">(nieobowiązkowe — np. gdy coś
        jest nie tak z paletą)</span></label>
      ${przyciskAparatu('z-zdjecie')}
      <div class="miniatury" id="z-miniatury"></div>`,
    poOtwarciu: pole => {
      const wejscie = document.getElementById('z-zdjecie');
      const miniatury = document.getElementById('z-miniatury');
      wejscie.onchange = () => dodajZdjecia(wejscie.files, zdjecia, miniatury, wejscie);
      wstawZdjeciaDoZabrania(pole, p);
      const pozniej = pole.querySelector('#z-pozniej');
      if (pozniej) pozniej.onclick = async () => {
        const notatka = (document.getElementById('z-notatka') || {}).value;
        zamknijOkno();
        await zapiszZaladujePozniej(p, trasa, notatka);
        odswiez();
      };
    },
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Potwierdź załadunek', ikona: 'haczyk', klasa: 'zielony', klik: async z => {
        const numer = document.getElementById('z-numer').value.trim();
        if (!numer) return komunikat('Wpisz numer zamówienia z dokumentu', 'blad');
        // Decyzja właściciela 7.12: bez „Sprawdzone — brak widocznych uszkodzeń…” pozycji nie da się potwierdzić; to samo „Zabrane”, gdy biuro
        // dopisało coś do zabrania. Pola nie ma w oknie (np. starszy szablon) = nic nie sprawdzamy.
        const polePlyt = document.getElementById('z-plyty');
        if (polePlyt && !polePlyt.checked) return brakZaznaczenia(polePlyt, 'Zaznacz, że płyty są sprawdzone');
        const poleZabrane = document.getElementById('z-zabrane');
        if (poleZabrane && !poleZabrane.checked) return brakZaznaczenia(poleZabrane, 'Zaznacz „Zabrane”');
        // Bez zdjęcia też wolno (UI etap 2) — kontrolą jest numer z dokumentu.

        // Porównanie na telefonie — działa bez zasięgu. Serwer i tak policzy
        // to jeszcze raz, bo temu, co przyszło z telefonu, nie ufa.
        const pasuje = !p.dokument_skrot || Skrot.numeru(numer) === p.dokument_skrot;
        if (!pasuje) {
          const mimo = await potwierdz('Numer się nie zgadza',
            `Wpisany numer <b>${escHtml(numer)}</b> nie zgadza się z numerem tego zamówienia. `
            + 'Sprawdź, czy bierzesz właściwą paletę.',
            { tak: 'Zgłoś niezgodność', nie: 'Popraw numer', groznie: true, html: true });
          if (!mimo) return;
        }
        const poleNotatki = document.getElementById('z-notatka');
        z();
        // Wysyłamy WSZYSTKIE zdjęcia. Wcześniej szło tylko pierwsze, mimo że
        // ekran pokazywał wszystkie miniatury — kierowca robił drugie, lepsze
        // zdjęcie, widział je i zapisywał to rozmazane.
        await zapiszZaladunek(p, trasa, { numer, zdjecia: zdjecia.slice(), zgodny: pasuje,
          plyty: polePlyt ? 1 : undefined, zabrane: !!(poleZabrane && poleZabrane.checked),
          notatka: poleNotatki ? poleNotatki.value : undefined });
        odswiez();
      } },
    ],
  });
}

async function zapiszZaladunek(p, trasa, dane) {
  const zdjecia = dane.zdjecia || (dane.zdjecie ? [dane.zdjecie] : []);
  // Pola płyt i „Zabrane” są w zapisie OPCJONALNE: dokładamy je tylko wtedy, gdy okno je miało. Format zapisu w kolejce
  // (typ, przystanek, numer, zdjecia, czas, uuid) jest ten sam co dotąd — program sprzed tej zmiany pola pominie.
  const dodatki = {};
  if (dane.plyty === 1 || dane.plyty === 0) dodatki.plyty_sprawdzone = dane.plyty;
  if (dane.zabrane) Object.assign(dodatki, { zabrane: true, zabrac_odcisk: odciskDoZabrania(p) });
  // Notatka pozycji (10.12): pole opcjonalne jak płyty — program sprzed zmiany je pominie.
  // Wysyłana tylko, gdy kierowca ją zmienił — zwykły zapis ma dalej dokładnie te same pola co przed zmianą.
  if (typeof dane.notatka === 'string') {
    const notatka = dane.notatka.trim().slice(0, MAKS_NOTATKA_ZALADUNKU);
    if (notatka !== String(p.notatka_zaladunku || '')) dodatki.notatka_zaladunku = notatka;
  }
  await doKolejki(Object.assign({
    typ: 'zaladunek', przystanek: p.id, numer: dane.numer,
    zdjecia: zdjecia, czas: czasTeraz(),
  }, dodatki), dane.zgodny ? 'Załadunek potwierdzony' : 'Zapisano niezgodność numeru');
  Object.assign(p, {
    zaladowano_o: czasTeraz(),
    numer_kierowcy: dane.numer,
    zaladunek_zgodny: dane.zgodny ? 1 : 0,
    zaladunek_zwolniony: 0,
    ile_zalacznikow: (p.ile_zalacznikow || 0) + zdjecia.length,
  });
  if ('plyty_sprawdzone' in dodatki) Object.assign(p, { plyty_sprawdzone: dodatki.plyty_sprawdzone, plyty_sprawdzone_o: czasTeraz() });
  if (dodatki.zabrane && !p.zabrane_o) p.zabrane_o = czasTeraz();
  if ('notatka_zaladunku' in dodatki) p.notatka_zaladunku = dodatki.notatka_zaladunku;
  if (trasa) await Kolejka.zapamietaj('moja-trasa-' + trasa.data, trasa);
}

/* ============================ „Załaduję później” i notatka pozycji (decyzja właściciela 2026-12-10) ============================

   Kierowca (SMS do właściciela): „jak mam kilka miejsc, to nie mogę zakończyć pierwszego miejsca, jak dowiozłem towar (np. Karpicko),
   bo nie mam odhaczone załadowano dwóch kolejnych, a ładuję je później”. Przy pozycji Załadunku jest teraz „Załaduję później”:
   pozycja przestaje trzymać wyjazd (telefon i program — pilnuj_zaladunku), ale NIE jest załadowana: „X z Y” jej nie liczy,
   a jej dostawy nie zamkniesz jako „Dostarczone”, dopóki nie wpiszesz numeru przy kolejnym ładowaniu (program odpowiada 409).
   Zapis to nowa operacja kolejki `zaladunek_pozniej` (przystanek, czas, opcjonalnie notatka_zaladunku) — działa bez zasięgu
   jak każdy inny. Notatka przy pozycji (np. „brak 2 paczek”) jedzie opcjonalnym polem `notatka_zaladunku` w `zaladunek`. */
const MAKS_NOTATKA_ZALADUNKU = 300;

/* Pozycja odłożona „na później”, jeszcze bez numeru, której dostawa czeka. Czysta funkcja. */
function odlozonaNaPozniej(p) {
  return !!p && typeof p === 'object' && !p.nasze && p.status === 'oczekuje' && !!p.zaladuje_pozniej_o && !p.zaladowano_o;
}

async function zapiszZaladujePozniej(p, trasa, notatka) {
  const op = { typ: 'zaladunek_pozniej', przystanek: p.id, czas: czasTeraz() };
  if (typeof notatka === 'string' && notatka.trim().slice(0, MAKS_NOTATKA_ZALADUNKU) !== String(p.notatka_zaladunku || '')) {
    op.notatka_zaladunku = notatka.trim().slice(0, MAKS_NOTATKA_ZALADUNKU);
  }
  await doKolejki(op, 'Odłożone — załadujesz później');
  if (!p.zaladuje_pozniej_o) p.zaladuje_pozniej_o = op.czas;
  if ('notatka_zaladunku' in op) p.notatka_zaladunku = op.notatka_zaladunku;
  if (trasa) await Kolejka.zapamietaj('moja-trasa-' + trasa.data, trasa);
}

/* „📷 Zdjęcie ładunku” — jedno (albo kilka) zdjęć całego załadowanego auta,
   nieobowiązkowe. Idzie osobnym zapisem `zdjecie_ladunku` z numerem trasy;
   serwer przypina je do każdej pozycji załadunku (biuro widzi je w dowodach
   każdego punktu). Działa bez zasięgu, jak każdy zapis z kolejki.           */
function oknoZdjeciaLadunku(trasa, odswiez) {
  const zdjecia = [];
  okno({
    tytul: 'Zdjęcie ładunku',
    tresc: `
      ${wzNaTrasieZal(trasa) ? `<p class="male slaby">Jedno zdjęcie całego ładunku (całe auto, cała przyczepa) — obowiązkowe.
        Nowe zdjęcie zastępuje poprzednie.</p>` : `<p class="male slaby">Jedno zdjęcie całego ładunku w aucie — nie trzeba fotografować
        każdej pozycji osobno. Nieobowiązkowe.</p>`}
      ${wzNaTrasieZal(trasa) ? przyciskJednegoZdjecia('zl-zdjecie', 'Zdjęcie ładunku') : przyciskAparatu('zl-zdjecie')}
      <div class="miniatury" id="zl-miniatury"></div>`,
    poOtwarciu: () => {
      const wejscie = document.getElementById('zl-zdjecie');
      const miniatury = document.getElementById('zl-miniatury');
      // 21.12: jedno zdjęcie ładunku — „Zrób ponownie” najpierw pyta (wz.js pytajPrzedZastapieniem).
      if (wzNaTrasieZal(trasa)) pytajPrzedZastapieniem(wejscie, () => zdjecia.length > 0, () => 'Zastąpić zdjęcie ładunku?');
      wejscie.onchange = async () => {
        if (!wzNaTrasieZal(trasa)) return dodajZdjecia(wejscie.files, zdjecia, miniatury, wejscie);
        const plik = wejscie.files && wejscie.files[0];       // trasa z WZ (15.12): jedno zdjęcie — nowe zastępuje poprzednie
        wejscie.value = '';
        if (!plik) return;
        try { zdjecia.length = 0; zdjecia.push(await zmniejszZdjecie(plik)); } catch (e) { komunikat(poLudzku(e), 'blad'); return; }
        miniaturaJedna(miniatury, zdjecia[0]);
      };
    },
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Zapisz zdjęcie', ikona: 'haczyk', klasa: 'zielony', klik: async z => {
        if (!zdjecia.length) return komunikat('Zrób zdjęcie ładunku', 'blad');
        z();
        await zapiszZdjecieLadunku(trasa, zdjecia.slice(0, wzNaTrasieZal(trasa) ? 1 : 4));
        odswiez();
      } },
    ],
  });
}

async function zapiszZdjecieLadunku(trasa, zdjecia) {
  await doKolejki({ typ: 'zdjecie_ladunku', trasa: trasa.id, zdjecia, czas: czasTeraz() },
    zdjecia.length === 1 ? 'Zdjęcie ładunku zapisane' : 'Zdjęcia ładunku zapisane');
  // Licznik tylko dla ekranu („✓ 2” przy przycisku). Leży osobno od kopii
  // trasy, bo tę każde wczytanie z serwera nadpisuje — a kierowca, który nie
  // widzi już ptaszka, robiłby zdjęcie drugi raz.
  trasa.zdjecia_ladunku = wzNaTrasieZal(trasa) ? 1 : (trasa.zdjecia_ladunku || 0) + zdjecia.length;   // trasa z WZ: jedno
  await Kolejka.zapamietaj('zdjecia-ladunku-' + trasa.id, trasa.zdjecia_ladunku);
}

/* Ile pozycji nie ma jeszcze potwierdzonego załadunku. Bez tego trasa nie
   ruszy — tak zdecydował właściciel: lepiej, żeby auto stało pod rampą, niż
   żeby pojechał nie ten towar. Serwer pilnuje tego samego, niezależnie. */
async function nieodhaczone(trasa) {
  // Trasa z WZ (15.12): wyjazd czeka też na jedno zdjęcie całego ładunku (web/wz.js).
  return ileDoZaladunku(trasa) + (typeof brakZdjeciaLadunku === 'function' && brakZdjeciaLadunku(trasa) ? 1 : 0);
}

/* Trasa z WZ (pole programu `wz_wymagane`, web/wz.js) — bez wz.js (stara kopia) stare zasady. */
function wzNaTrasieZal(trasa) {
  return typeof wzNaTrasie === 'function' && wzNaTrasie(trasa);
}
/* To samo bez czekania — do rysowania ekranu Załadunku. */
function ileDoZaladunku(trasa) {
  if (!trasa || !Array.isArray(trasa.przystanki)) return 0;
  return trasa.przystanki.filter(p => brakiPozycjiTrasy(p, trasa).length > 0).length;
}
/* Decyzja właściciela 18.12 (przegląd #11): „Załadowane” przez magazyn w GK Produkcja (`trasa.zaladowane`) = wszystko załadowane —
   kierowca nie musi odhaczać pozycji (numer zamówienia, „Sprawdzone — brak widocznych uszkodzeń”), może. Zostają: WZ od biura,
   „Zabrane” przy rzeczy do zabrania dodatkowo i niezgodny numer (to nie jest brak odhaczenia). Bliźniak: zaladowane_przez_magazyn() w trasex.py. */
function brakiPozycjiTrasy(p, trasa) {
  const b = brakiPozycji(p, !!(trasa && trasa.plyty_wymagane), !!(trasa && trasa.wz_wymagane && trasa.status === 'planowana'));
  return trasa && trasa.zaladowane && !dopisanyPoZaladunku(p, trasa) ? b.filter(x => x !== 'numer zamówienia' && x !== 'płyty') : b;
}
/* Recenzja 18.12: punkt dopisany przez biuro po „Załadowane” (utworzono > zaladowane.zapisano, oba czasem lokalnym programu) kierowca
   potwierdza sam. Starszy program bez `zapisano` — jak dotąd (cały ładunek z magazynu). Nocne testy 19.12: także punkt PRZENIESIONY
   na trasę po załadunku (p.otwarto_o — chwila przeniesienia; bliźniak SQL_PUNKT_OD w trasex.py). */
function dopisanyPoZaladunku(p, trasa) {
  const z = trasa && trasa.zaladowane && trasa.zaladowane.zapisano;
  return !!(z && p && ((p.utworzono && String(p.utworzono) > String(z)) || (p.otwarto_o && String(p.otwarto_o) > String(z))));
}

/* ====================== sprawdzanie płyt i „Do zabrania dodatkowo” (2026-12-07) ======================

   Szef Sprzedaży: „zdarzyło się wziąć złą płytę”. Decyzje właściciela (7.12): przy każdej pozycji Załadunku i przy postoju
   w naszym magazynie kierowca zaznacza „Sprawdzone — brak widocznych uszkodzeń towaru.”; biuro może
   dopisać do dostawy „Do zabrania dodatkowo” (opis, zdjęcie albo zrzut ekranu), a kierowca zaznacza „Zabrane”.

   Blokada jest w TELEFONIE (okno pozycji, licznik, przycisk startu), a od wydania 7.12 także w programie (twarda
   blokada, domyślnie włączona; TRASY_WYMAGAJ_SPRAWDZENIA_PLYT=0 wyłącza ją na awarię). Program mówi o niej polem trasy
   `plyty_wymagane`: wtedy pozycja z numerem potwierdzonym starszą wersją (bez potwierdzenia płyt) czeka na „Sprawdzone —
   brak widocznych uszkodzeń”, żeby telefon nie ruszył w odmowę z serwera. Bez tego pola — jak dotąd: taka pozycja jest gotowa. Brak pól
   „Do zabrania” w danych znaczy „nic do zabrania”. */
// Właściciel 2026-12-09: ogólniejszy tekst — kierowca nie zawsze może sprawdzić grubość i dekor wszystkich płyt (dawniej: „Sprawdziłem
// płyty: dekor, grubość i ilość zgodne z dokumentem”). Pole i zapis (plyty_sprawdzone) bez zmian.
// Właściciel 2026-12-10: napisy bez rodzaju (nie w 1. osobie) — „Sprawdzone: …”. Pole i zapis bez zmian.
const TEKST_PLYT = 'Sprawdzone — brak widocznych uszkodzeń towaru.';

/* Czy biuro dopisało do dostawy coś „Do zabrania dodatkowo” (opis albo zdjęcie). Czysta funkcja. */
function jestCoZabrac(p) {
  if (!p || typeof p !== 'object') return false;
  return !!String(p.zabrac_opis == null ? '' : p.zabrac_opis).trim()
    || (Array.isArray(p.zabrac_zdjecia) && p.zabrac_zdjecia.length > 0);
}

/* Odcisk treści „Do zabrania” (G2, 9.12): opis biura i numery jego zdjęć — FNV-1a po jednostkach UTF-16, „<hex>:<długość>”.
   Ten sam rachunek co odcisk_do_zabrania() w programie (trasex.py). Jedzie przy „Zabrane” NOWYM, opcjonalnym polem
   `zabrac_odcisk`: gdy biuro zmieniło treść, zanim zapis z kolejki doszedł, program nie potwierdza tego, czego kierowca
   nie widział. Czysta funkcja. */
function odciskTekstu(t) {
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) {
    h ^= t.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16) + ':' + t.length;
}
function odciskDoZabrania(p) {
  const numery = (p && Array.isArray(p.zabrac_zdjecia) ? p.zabrac_zdjecia : [])
    .map(z => Number(z && z.id)).filter(n => Number.isFinite(n)).sort((a, b) => a - b);
  return odciskTekstu(String(p && p.zabrac_opis != null ? p.zabrac_opis : '') + '\n' + numery.join(','));
}

/* Czego brakuje pozycji ZAŁADUNKU: 'numer zamówienia' (brak zaladowano_o), 'zabrane' (jest co zabrać, nie zaznaczono,
   a dostawa jeszcze nie jest zamknięta) i — gdy program pilnuje płyt (`plytyWymagane`, pole trasy `plyty_wymagane`) —
   'płyty': numer jest, ale potwierdzenia płyt brak (pozycja potwierdzona starszą wersją). Bez numeru 'płyty' nie
   dochodzi: okno pozycji i tak nie zapisze numeru bez zaznaczenia. Nie patrzy, czy to w ogóle pozycja załadunku — to
   robi brakiPozycji. Czysta. */
function brakiZaladunku(p, plytyWymagane) {
  const braki = [];
  if (!p || typeof p !== 'object') return braki;
  if (!p.zaladowano_o) braki.push('numer zamówienia');
  if (jestCoZabrac(p) && !p.zabrane_o && p.status !== 'dostarczone' && p.status !== 'nieudane') braki.push('zabrane');
  if (plytyWymagane && p.zaladowano_o && Number(p.plyty_sprawdzone) !== 1
      && p.status !== 'dostarczone' && p.status !== 'nieudane') braki.push('płyty');
  return braki;
}

/* Czego brakuje punktowi trasy, żeby auto mogło wyjechać. Pusta lista = nic nie trzyma. Nasze miejsce, dostawa zdjęta
   z trasy albo już zamknięta i każdy niejasny przypadek (pusty obiekt, brak stanu) — pusta lista. Czysta funkcja:
   z niej liczy się „X z Y”, przycisk „Rozpocznij trasę” i podpowiedź „do wyjazdu brakuje…”. */
function brakiPozycji(p, plytyWymagane, wzWymagane) {
  // Trasa od 15.12 (`wz_wymagane`): KAŻDY czekający punkt (także nasze miejsce i odłożony) musi mieć numer WZ od biura,
  // a dostawa do klienta — potwierdzony WZ (web/wz.js). Bez trzeciego argumentu — jak dotąd.
  if (wzWymagane && typeof brakWzPunktu === 'function' && brakWzPunktu(p, true) === 'WZ od biura') return ['WZ od biura'];
  if (!p || typeof p !== 'object' || p.nasze || p.status !== 'oczekuje') return [];
  if (odlozonaNaPozniej(p)) return [];       // „Załaduję później” (10.12) — nie trzyma wyjazdu
  const braki = brakiZaladunku(p, plytyWymagane);
  if (wzWymagane && brakWzPunktu(p, true) === 'WZ' && !braki.includes('numer zamówienia')) braki.unshift('numer zamówienia');
  return braki;
}

/* Ile pozycji trasy czeka na numer, ile na „Zabrane”, a ile (przy twardej blokadzie) na samo „Sprawdzone — brak widocznych uszkodzeń”. */
function brakiDoWyjazdu(trasa) {
  const w = { numer: 0, zabrane: 0, plyty: 0 };
  const wymagane = !!(trasa && trasa.plyty_wymagane);
  // WZ trzymają tylko PRZED wyjazdem (właściciel 14.12) — w trasie żadnych blokad z powodu WZ
  const wz = !!(trasa && trasa.wz_wymagane && trasa.status === 'planowana');
  ((trasa && Array.isArray(trasa.przystanki)) ? trasa.przystanki : []).forEach(p => {
    const b = trasa.zaladowane ? brakiPozycjiTrasy(p, trasa) : brakiPozycji(p, wymagane, wz);
    if (b.includes('WZ od biura')) w.wz_biura = (w.wz_biura || 0) + 1;
    if (wz) w.wz = true;
    if (b.includes('numer zamówienia')) w.numer++;
    if (b.includes('zabrane')) w.zabrane++;
    if (b.includes('płyty')) w.plyty++;
  });
  if (wz && typeof brakZdjeciaLadunku === 'function' && brakZdjeciaLadunku(trasa)) w.ladunek = 1;   // 15.12: jedno zdjęcie ładunku
  return w;
}

/* „Do wyjazdu brakuje: numeru zamówienia przy 2 pozycjach, „Zabrane” przy 1.” — jedno zdanie do podpowiedzi. */
function tekstBrakowDoWyjazdu(b) {
  const przy = n => n + ' ' + odmiana(n, 'pozycji', 'pozycjach', 'pozycjach');
  const czesci = [];
  if (b.wz_biura) czesci.push('numeru WZ od biura przy ' + b.wz_biura + ' ' + odmiana(b.wz_biura, 'punkcie', 'punktach', 'punktach') + ' (zadzwoń do biura)');
  if (b.numer) czesci.push((b.wz ? 'potwierdzenia załadunku przy ' : 'numeru zamówienia przy ') + przy(b.numer));
  if (b.zabrane) czesci.push('„Zabrane” przy ' + (b.numer ? b.zabrane : przy(b.zabrane)));
  if (b.plyty) czesci.push('„Sprawdzone — brak widocznych uszkodzeń” przy ' + (b.numer || b.zabrane ? b.plyty : przy(b.plyty)));
  if (b.ladunek) czesci.push('jednego zdjęcia całego ładunku');
  return czesci.length ? 'Do wyjazdu brakuje: ' + czesci.join(', ') + '.' : '';
}

/* Druga część linii stanu na Załadunku (obok „Pracuję od GG:MM”) — tak krótka, żeby na telefonie 360 px linia stała
   w jednym wierszu. Gdy brakuje i numerów, i „Zabrane”, linia ma klasę „dwa-braki” (bez znaku zegara — pomiar 7.12:
   z zegarem zdanie o dwóch brakach nie mieściło się na 360 px). Same liczby, bez danych z bazy. */
/* `wz` (21.12): trasa z WZ (od 15.12) nie ma numerów zamówień — brak to „do załadunku”, nie „bez numeru”. */
function htmlBrakowZaladunku(bezNumeru, bezZabrane, bezPlyt, wz = false) {
  // Same pozycje potwierdzone starszą wersją (numer jest, „Sprawdzone — brak widocznych uszkodzeń” brak) — twarda blokada płyt, 7.12.
  if (!bezNumeru && !bezZabrane && bezPlyt) return `<span id="z-braki">płyty niesprawdzone: <b>${Number(bezPlyt)}</b></span>`;
  if (bezNumeru && bezZabrane) {
    if (wz) return `<span id="z-braki">brak: załadunku <b>${Number(bezNumeru)}</b>, „Zabrane” <b>${Number(bezZabrane)}</b></span>`;
    return `<span id="z-braki">brak: numeru <b>${Number(bezNumeru)}</b>, „Zabrane” <b>${Number(bezZabrane)}</b></span>`;
  }
  if (bezZabrane) return `<span id="z-braki">bez „Zabrane”: <b>${Number(bezZabrane)}</b></span>`;
  const slowo = odmiana(bezNumeru, 'pozycja', 'pozycje', 'pozycji');
  if (wz) return '<span id="z-braki">do załadunku: <b>' + Number(bezNumeru) + '</b> ' + slowo + '</span>';
  return '<span id="z-braki">bez numeru: <b>' + Number(bezNumeru) + '</b> ' + slowo + '</span>';
}

/* Niezaznaczone pole: czerwona ramka, przewinięcie do pola i komunikat. Okno zostaje otwarte. */
function brakZaznaczenia(pole, tekst) {
  const ramka = pole.closest ? pole.closest('.pole-plyt') : null;
  if (ramka) {
    ramka.classList.add('brak');
    if (ramka.scrollIntoView) ramka.scrollIntoView({ block: 'center' });
    pole.addEventListener('change', () => ramka.classList.remove('brak'), { once: true });
  }
  komunikat(tekst, 'blad');
}

/* Część „Do zabrania dodatkowo”: opis biura, miniatury (wstawZdjeciaDoZabrania) i — gdy `zPolem` — pole „Zabrane”.
   Zaznaczone wcześniej „Zabrane” zostaje z godziną (nie zaznacza się drugi raz). */
function htmlDoZabrania(p, zPolem) {
  const zdjecia = Array.isArray(p.zabrac_zdjecia) ? p.zabrac_zdjecia.filter(z => z && z.plik) : [];
  const opis = String(p.zabrac_opis == null ? '' : p.zabrac_opis).trim();
  const godzina = samaGodzina(p.zabrane_o);
  return `<div class="do-zabrania" id="z-do-zabrania">
      <div class="do-zabrania-tytul">${ikonka('paczka')}Do zabrania dodatkowo</div>
      ${opis ? `<div class="do-zabrania-opis">${escHtml(opis)}</div>` : ''}
      ${zdjecia.length ? `<div class="miniatury">${zdjecia.map((z, i) =>
        `<div class="miniatura" data-zabrac-plik="${escHtml(z.plik)}"><img alt="Do zabrania — zdjęcie ${i + 1}" hidden></div>`).join('')}</div>
        <div class="male slaby" data-zabrac-bez-zdjec hidden>Zdjęcie pokaże się, gdy wróci zasięg.</div>` : ''}
      ${p.zabrane_o ? `<div class="do-zabrania-stan">${ikonka('haczyk')}Zabrane${godzina ? ' o ' + escHtml(godzina) : ''}</div>`
        : zPolem ? '<label class="plaska pole-plyt"><input type="checkbox" id="z-zabrane"><span>Zabrane</span></label>' : ''}
    </div>`;
}

/* Miniatury „Do zabrania”: najpierw kopia z pamięci telefonu (działa bez zasięgu), potem adres w programie.
   Gdy nie ma ani kopii, ani sieci — napis zamiast pustej ramki. Dotknięcie powiększa (to samo okno co dowody). */
async function wstawZdjeciaDoZabrania(pole, p) {
  const ramki = pole && pole.querySelectorAll ? Array.from(pole.querySelectorAll('[data-zabrac-plik]')) : [];
  if (!ramki.length) return;
  let brak = false;
  const bezZdjecia = ramka => {
    ramka.hidden = true;
    const napis = ramka.parentElement && ramka.parentElement.parentElement
      && ramka.parentElement.parentElement.querySelector('[data-zabrac-bez-zdjec]');
    if (napis) napis.hidden = false;
  };
  for (const ramka of ramki) {
    const plik = ramka.dataset.zabracPlik;
    const img = ramka.querySelector('img');
    let adres = null;
    try {
      const kopia = await Kolejka.przypomnij(KLUCZ_ZDJECIA_DO_ZABRANIA + plik);
      adres = kopia && kopia.obraz ? kopia.obraz : null;
    } catch (e) { adres = null; }
    if (!adres && navigator.onLine && !stan.trybOffline && typeof tokenDoPlikow === 'function') {
      try { adres = adresPliku(plik, await tokenDoPlikow()); } catch (e) { adres = null; }
    }
    if (!adres || !img) { brak = true; bezZdjecia(ramka); continue; }
    img.onerror = () => bezZdjecia(ramka);
    img.src = adres;
    img.hidden = false;
    ramka.onclick = () => { if (typeof oknoPowiekszenia === 'function') oknoPowiekszenia(img.src, 'Do zabrania dodatkowo'); };
  }
  return !brak;
}

/* Kopie zdjęć „Do zabrania” w pamięci telefonu (magazyn `pamiec`, nowe klucze — istniejących nie ruszamy), żeby pod
   rampą bez zasięgu było widać, co zabrać. Wołane po wczytaniu trasy z siecią (dziś i jutro); błąd niczego nie psuje.
   Kopie starsze niż wczoraj sprząta raz na uruchomienie aplikacji. */
const KLUCZ_ZDJECIA_DO_ZABRANIA = 'do-zabrania-zdjecie:';
let zdjeciaDoZabraniaPosprzatane = false;
async function pobierzZdjeciaDoZabrania(trasa) {
  try {
    if (!trasa || !Array.isArray(trasa.przystanki) || !navigator.onLine || stan.trybOffline) return 0;
    const pliki = [];
    trasa.przystanki.forEach(p => (Array.isArray(p.zabrac_zdjecia) ? p.zabrac_zdjecia : []).forEach(z => {
      if (z && z.plik && !pliki.includes(z.plik)) pliki.push(z.plik);
    }));
    if (!zdjeciaDoZabraniaPosprzatane && typeof Kolejka.klucze === 'function') {
      zdjeciaDoZabraniaPosprzatane = true;
      const granica = przesunDate(dzisiaj(), -1);
      for (const k of await Kolejka.klucze()) {
        if (!String(k).startsWith(KLUCZ_ZDJECIA_DO_ZABRANIA)) continue;
        const w = await Kolejka.przypomnij(k);
        if (!w || !w.dzien || String(w.dzien) < granica) await Kolejka.zapomnij(k);
      }
    }
    if (!pliki.length || typeof tokenDoPlikow !== 'function') return 0;
    let pobrane = 0;
    let token = null;
    for (const plik of pliki.slice(0, 30)) {
      const klucz = KLUCZ_ZDJECIA_DO_ZABRANIA + plik;
      if (await Kolejka.przypomnij(klucz)) continue;
      token = token || await tokenDoPlikow();
      const odp = await fetch(adresPliku(plik, token));
      if (!odp.ok) continue;
      const blob = await odp.blob();
      if (blob.size > 4 * 1024 * 1024) continue;
      const obraz = await new Promise((gotowe, blad) => {
        const czytnik = new FileReader();
        czytnik.onload = () => gotowe(czytnik.result);
        czytnik.onerror = () => blad(czytnik.error);
        czytnik.readAsDataURL(blob);
      });
      await Kolejka.zapamietaj(klucz, { obraz, dzien: trasa.data });
      pobrane++;
    }
    return pobrane;
  } catch (e) {
    return 0;       // zdjęcie pokaże się, gdy wróci zasięg — brak kopii nie może zatrzymać wczytania trasy
  }
}

/* Samo „Zabrane” przy pozycji, która ma już numer (biuro dopisało rzecz po potwierdzeniu albo po wyjeździe).
   Idzie tym samym zapisem `zaladunek` z polem `tylko_zabrane` i numerem wpisanym wcześniej przez kierowcę — program
   sprzed tej zmiany przyjmie go jak zwykłe ponowne potwierdzenie tym samym numerem, nowy nie liczy tego jako próby. */
async function zapiszZabrane(p, trasa) {
  if (!p || !p.numer_kierowcy) return false;
  await doKolejki({
    typ: 'zaladunek', przystanek: p.id, numer: p.numer_kierowcy, tylko_zabrane: true, zabrane: true,
    zdjecia: [], czas: czasTeraz(), zabrac_odcisk: odciskDoZabrania(p),
  }, 'Zapisano „Zabrane”');
  p.zabrane_o = czasTeraz();
  if (trasa) await Kolejka.zapamietaj('moja-trasa-' + trasa.data, trasa);
  return true;
}

function oknoSamegoZabrane(p, trasa, odswiez) {
  okno({
    tytul: p.klient_nazwa,
    tresc: `
      <p class="male slaby">${escHtml(p.towar || 'towar nieokreślony')}</p>
      <div class="wstega ${p.zaladunek_zgodny ? 'ok' : 'blad'}">Ta pozycja jest już potwierdzona${
        p.zaladunek_zgodny ? '' : ', ale numer się nie zgadzał'}. Biuro dopisało rzecz do zabrania — zaznacz, gdy będzie w aucie.</div>
      ${htmlDoZabrania(p, false)}
      <button type="button" class="tekstowy" id="z-jeszcze-raz">Potwierdź numer zamówienia jeszcze raz</button>`,
    poOtwarciu: pole => {
      wstawZdjeciaDoZabrania(pole, p);
      const jeszczeRaz = pole.querySelector('#z-jeszcze-raz');
      if (jeszczeRaz) jeszczeRaz.onclick = () => { zamknijOkno(); oknoZaladunku(p, trasa, odswiez, true); };
    },
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Zabrane', ikona: 'haczyk', klasa: 'zielony', klik: async z => {
        z();
        await zapiszZabrane(p, trasa);
        odswiez();
      } },
    ],
  });
}
