/* Telefon kierowcy: moje auto, przegląd miesięczny, zgłoszenie usterki.

   Ten ekran jest obsługiwany w rękawicach, na mrozie i w słońcu, przez kogoś,
   kto chce mieć to z głowy w trzy minuty i wrócić do roboty. Prostota jest tu
   funkcją, nie estetyką: jedno auto wybrane samo, jedno pole na licznik, sześć
   kafelków na zdjęcia i jeden przycisk, który mówi wprost, czego brakuje.

   Wszystko idzie przez kolejkę offline. Obchód robi się na placu, w hali albo
   pod lasem — nie tam, gdzie jest firmowe wifi.                              */

/* ------------------------------------------------------------ MOJE AUTO */

EKRANY.moj = {
  tytul: 'Moje auto',
  poSynchronizacji() { if (stan.ekran === 'moj') odswiezEkran(); },

  async rysuj(pole) {
    const d = await sprobuj(() => API.get('/api/moj-pojazd'));
    if (!d) {
      pole.innerHTML = przyciskPowrotu() + '<div class="pusto">Nie udało się wczytać danych.</div>';
      podepnijPowrot(pole);
      return;
    }
    const auta = d.pojazdy || [];
    // Kierowca z GK Trasy wraca stąd do swojego planu dnia — przycisk stoi na
    // górze, bo po obejrzeniu auta to jest następny ruch, a nie ostatni.
    if (!auta.length) {
      pole.innerHTML = `${przyciskPowrotu()}<div class="pusto"><span class="duza-ikona">${GKIkony.html('pojazd', 38)}</span>
        Nie masz przypisanego auta.<br>
        <span class="male">Zgłoś to biuru — bez przypisanego auta nie da się
        oddać przeglądu ani zgłosić usterki.</span>${kontaktBiura()}</div>`;
      podepnijPowrot(pole);
      return;
    }

    // Przegląd zrobiony bez zasięgu leży w kolejce telefonu, a serwer o nim
    // jeszcze nie wie i dalej każe go zrobić. Bez tej wstęgi kierowca robił
    // cały obchód auta drugi raz.
    const czeka = await przegladyWTelefonie(auta);
    // Pod kartą nie ma przycisków „Zgłoś usterkę” ani „Instrukcja w razie awarii”:
    // to te same ekrany, co „Usterka” i „Awaria” w pasku dolnym i w menu
    // kierowcy (dwie drogi do jednego miejsca tylko mnożyły przyciski).
    // Historia przeglądów jest na ekranie „Przegląd”.
    pole.innerHTML = przyciskPowrotu() + auta.map(p => kartaMojegoAuta(p, d.okres, czeka)).join('');
    podepnijPowrot(pole);

    pole.querySelectorAll('[data-protokol-pojazd]').forEach(b => {
      b.onclick = () => pokazEkran('przeglad', { pojazd: Number(b.dataset.protokolPojazd) });
    });
    reakcjeKierowcy(auta);
  },
};

/* Reakcje kierowcy na przegląd miesięczny (STYL-GK §6b, gk-reakcje.js). Tylko konto kierowcy (biuro bez nakładek),
   tylko NOWE zdarzenia: pierwsze otwarcie tej osoby w tym urządzeniu zapisuje stan zastany bez pokazywania (nikt nie dostaje
   „Brawo” za przegląd sprzed aktualizacji). Raz na zdarzenie — pamięć gk-flota.reakcje (app.js).
     odrzucony                                  → dopracuj („Do poprawy” z powodem odrzucenia — R-1 cz. 2)
     oddany po miesiącu, którego dotyczy        → wkoncu (zaległy przegląd wreszcie wypełniony; raz)
     zatwierdzony, bez otwartych usterek        → brawo   (na czas i bez uwag)
     zatwierdzony z otwartymi usterkami         → dobra
   Inne zdarzenia floty (terminy, usterki, „czeka na biuro”) — bez reakcji. */
function reakcjaPrzegladu(auto) {
  const pr = (auto && auto.protokol) || {};
  if (!pr.id || !pr.status) return null;
  const wyk = String(pr.wykonano_o || '').slice(0, 7);          // „RRRR-MM” miesiąca oddania
  const spozniony = !!wyk && !!pr.okres && wyk > pr.okres && (pr.status === 'wykonany' || pr.status === 'zatwierdzony');
  if (pr.status === 'odrzucony') return { klucz: `${pr.id}|odrzucony|${pr.wykonano_o || ''}`, rodzaj: 'dopracuj', powod: pr.powod || '' };
  if (spozniony) return { klucz: `${pr.id}|spozniony`, rodzaj: 'wkoncu' };
  if (pr.status === 'zatwierdzony') {
    return { klucz: `${pr.id}|zatwierdzony`, rodzaj: (auto.usterki || []).length ? 'dobra' : 'brawo' };
  }
  return null;
}
const WAGA_REAKCJI = { dopracuj: 4, wkoncu: 3, brawo: 2, dobra: 1 };

function reakcjeKierowcy(auta) {
  try {
    const R = window.HalaReakcje;
    if (!R || !stan.uz || jestBiuro()) return;
    const ja = String(stan.uz.id);
    const hala = { aplikacja: 'flota' };
    const pierwszy = !(JSON.parse(przypomnijSobie('reakcje') || '{}') || {})[ja];
    const widziane = new Set(R.stanOsoby(hala, ja, Date.now()).widziane);
    const nowe = (auta || []).map(reakcjaPrzegladu).filter(z => z && !widziane.has(z.klucz));
    if (!nowe.length) return;
    if (pierwszy) { R.oznacz(hala, ja, nowe.map(z => z.klucz)); return; }
    const wybrane = nowe.reduce((a, b) => (WAGA_REAKCJI[b.rodzaj] > WAGA_REAKCJI[a.rodzaj] ? b : a));
    // „Raz” liczy się dopiero, gdy buzia naprawdę się pokazała (karta w tle — zdarzenie zostaje na później).
    if (R.pokaz(wybrane.rodzaj, { powod: wybrane.powod })) R.oznacz(hala, ja, nowe.map(z => z.klucz));
  } catch (e) { /* reakcja to ozdoba — nigdy nie psuje ekranu */ }
}

/* Przeglądy czekające w kolejce telefonu na wysłanie (Kolejka.dlaPojazdu),
   tylko własne — po jednej liście na każde auto kierowcy.                   */
async function przegladyWTelefonie(auta) {
  if (!stan.uz) return [];
  const listy = await Promise.all(auta.map(a =>
    Kolejka.dlaPojazdu(a.id, stan.uz.id).catch(() => [])));
  return [].concat(...listy).filter(o => o.typ === 'przeglad');
}

function przegladCzeka(czeka, pojazdId, okres) {
  return (czeka || []).some(o => Number(o.pojazd) === Number(pojazdId) && o.okres === okres);
}

function kartaMojegoAuta(p, okres, czeka) {
  const pr = p.protokol || {};
  const odrzucony = pr.status === 'odrzucony';
  const wTelefonie = przegladCzeka(czeka, p.id, pr.okres || okres);
  return `
    ${odrzucony && !wTelefonie ? `<div class="wstega blad">
      Biuro zwróciło Twój przegląd do poprawy za ${escHtml(miesiacSlownie(pr.okres || okres))}.<br>
      <b>Powód: ${escHtml(pr.powod || 'nie podano')}</b><br>
      Popraw to i wyślij jeszcze raz — zdjęcia, które biuro już ma, zostają;
      zrób na nowo tylko te, o które prosi biuro.</div>` : ''}

    <div class="karta">
      <div class="karta-gora">
        <div>
          <h2 class="rejestracja" style="margin:0;font-size:26px">${escHtml(p.rejestracja)}</h2>
          <p class="slaby" style="margin:4px 0 0">${escHtml(
            [p.marka, p.model].filter(Boolean).join(' ') || '')}</p>
        </div>
        ${p.terminy ? plakietkaTerminu(p.terminy) : ''}
      </div>

      <p><b>Licznik:</b> ${p.przebieg != null
        ? escHtml(kilometry(p.przebieg)) : '<span class="slaby">jeszcze nie spisany</span>'}
        ${p.przebieg_o ? `<span class="slaby male">(${escHtml(polskaData(p.przebieg_o))})</span>`
                       : ''}</p>

      ${pr.do_zrobienia && wTelefonie ? `<div class="wstega info">
          Przegląd za ${escHtml(miesiacSlownie(pr.okres || okres))} czeka na wysłanie
          na tym urządzeniu — wyślę go sam, gdy wróci zasięg. Nie rób go drugi raz.</div>`
      : pr.do_zrobienia ? `
        <button class="glowny duzy" data-protokol-pojazd="${p.id}" style="width:100%">
          ${odrzucony ? 'Popraw i wyślij ponownie'
            : `Zrób przegląd za ${escHtml(miesiacSlownie(pr.okres || okres))}`}
        </button>`
      : pr.status === 'nie_teraz'
      // Auto z przeglądem co kilka miesięcy — ta sama reguła co pulpit biura
      // i automat (cykl_przegladu we flotex.py). Przycisk zostaje mniejszy:
      // biuro czasem prosi o przegląd poza kolejką.
      ? `<div class="wstega info">Następny przegląd: ${escHtml(pr.nastepny || '')}
           (co ${escHtml(String(pr.co_mies || 1))} ${odmiana(pr.co_mies || 1,
             'miesiąc', 'miesiące', 'miesięcy')}).</div>
         <button data-protokol-pojazd="${p.id}" style="width:100%">Zrób przegląd teraz</button>`
      : `<div class="wstega ok">Przegląd za ${escHtml(miesiacSlownie(pr.okres || okres))} jest oddany${
          pr.wykonano_o ? ' ' + escHtml(polskaData(pr.wykonano_o)) : ''}${
          pr.status === 'zatwierdzony' ? ' i zatwierdzony przez biuro' : ' — czeka na biuro'}.</div>
         <button data-protokol-pojazd="${p.id}" style="width:100%">Otwórz przegląd</button>`}
    </div>

    ${(p.terminy && p.terminy.lista || []).length ? `
      <!-- UI etap 3: terminy (badanie, OC, przegląd…) rozwinięte od razu.
           Zwinięte zostawiały pustą dolną połowę ekranu, a to jedyna rzecz,
           którą kierowca chce tu zobaczyć poza przyciskiem przeglądu. -->
      <details class="karta karta-zwijana" open><summary>Moje terminy</summary>
        <div class="zwijana-tresc">${(p.terminy.lista).map(t => `
          <div class="brak">
            <span class="plakietka p-${escHtml(t.stan)}">${escHtml(opisTerminu(t.dni))}</span>
            <span><b>${escHtml(t.nazwa)}</b>${t.termin
              ? ' — do ' + escHtml(polskaData(t.termin)) : ''}</span>
          </div>`).join('')}</div></details>` : ''}

    ${(p.usterki || []).length ? `
      <details class="karta karta-zwijana"><summary>Zgłoszone usterki (${p.usterki.length})</summary>
        <div class="zwijana-tresc">${p.usterki.map(u => `
          <div class="brak">
            <span class="plakietka p-${escHtml(u.status)}">${
              escHtml(opisKodu(OPIS_USTERKI, u.status))}</span>
            <span>${escHtml(u.opis)}<br><span class="slaby male">${
              escHtml(polskaData(u.utworzono))}</span></span>
          </div>`).join('')}</div></details>` : ''}`;
}

/* -------------------------------------------------------- PROTOKÓŁ MIESIĘCZNY */

/* Kadry, które biuro już ma, w kolejności kafelków (Przód, Tył, Lewy bok, Prawy bok, Licznik…) — serwer oddaje je
   alfabetycznie po kodzie („Lewy bok, Licznik, Prawy bok, Przód, Tył”), a lista ma się czytać jak ekran pod nią (audyt 7.12).
   Kod spoza Zdjecia.UJECIA zostaje na końcu, w kolejności z serwera. */
function kadryWKolejnosci(kody) {
  const kolejnosc = Zdjecia.UJECIA.map(u => u.kod);
  const miejsce = k => { const i = kolejnosc.indexOf(k); return i < 0 ? kolejnosc.length : i; };
  return (kody || []).map((k, i) => [k, i]).sort((a, b) => miejsce(a[0]) - miejsce(b[0]) || a[1] - b[1]).map(([k]) => k);
}

EKRANY.przeglad = {
  tytul: 'Przegląd',

  async rysuj(pole, param) {
    const d = await sprobuj(() => API.get('/api/moj-pojazd'));
    if (!d || !(d.pojazdy || []).length) {
      pole.innerHTML = `<div class="pusto"><span class="duza-ikona">${GKIkony.html('pojazd', 38)}</span>
        Nie masz przypisanego auta.<br><span class="male">Zgłoś to biuru.</span>${kontaktBiura()}</div>`;
      return;
    }
    const auta = d.pojazdy;
    const wybrany = Number((param && param.pojazd) || (stan.parametryEkranu || {}).pojazd)
      || (stan._pojazdProtokolu && auta.some(a => a.id === stan._pojazdProtokolu)
          ? stan._pojazdProtokolu : auta[0].id);
    stan._pojazdProtokolu = wybrany;
    const p = auta.find(a => a.id === wybrany) || auta[0];
    const pr = p.protokol || {};
    const okres = pr.okres || d.okres;
    // Kadry, które serwer już ma w tym przeglądzie — nie każemy ich robić drugi raz.
    const naSerwerze = pr.kadry || [];

    // Brudnopis wczytujemy PRZED narysowaniem kafelków — inaczej kierowca przez
    // moment widzi pusty formularz i zaczyna robić zdjęcia od nowa.
    const szkic = await Zdjecia.wczytajSzkic(p.id).catch(() => null);
    const komplet = (szkic && szkic.komplet) || Zdjecia.pustyKomplet();

    const czeka = przegladCzeka(await przegladyWTelefonie([p]), p.id, okres);

    // E3 (decyzja 8.12): przegląd oddany i czekający na biuro — podsumowanie zamiast całego formularza
    // („jest w biurze” na sześciu kafelkach i „Wyślij przegląd” mówiły kierowcy, że ma coś jeszcze zrobić).
    // „Doślij zdjęcie” otwiera dotychczasowy formularz (param.dosylka); wysyłka i kolejka bez zmian.
    if (pr.status === 'wykonany' && !czeka && !szkic && !(param && param.dosylka)) {
      await podsumowanieOddanego(pole, p, auta, pr, okres);
      return;
    }

    pole.innerHTML = `
      ${czeka ? `<div class="wstega uwaga">Przegląd za ${escHtml(miesiacSlownie(okres))}
        czeka na wysłanie na tym urządzeniu — wyślę go sam, gdy wróci zasięg.
        Nie rób go drugi raz.</div>` : ''}
      ${pr.status === 'odrzucony' ? `<div class="wstega blad">
        Biuro zwróciło poprzednią wysyłkę do poprawy.<br><b>${escHtml(pr.powod || '')}</b></div>` : ''}
      ${naSerwerze.length ? `<div class="wstega info">Biuro ma już zdjęcia:
        ${kadryWKolejnosci(naSerwerze).map(k => escHtml(Zdjecia.opisKadru(k).etykieta)).join(', ')}.
        Dorób tylko brakujące albo te, o które prosi biuro.</div>` : ''}
      ${szkic ? `<div class="wstega info">Wróciłem do niedokończonego przeglądu —
        zdjęcia i licznik czekały na tym urządzeniu.</div>` : ''}
      ${!stan.online ? `<div class="wstega uwaga">Nie ma teraz zasięgu.
        Zrób przegląd normalnie — wyślę go sam, gdy sieć wróci.</div>` : ''}

      <div class="karta">
        ${auta.length > 1 ? `<label class="pole">Auto
          <select id="pg-pojazd">${auta.map(a => `<option value="${a.id}"${
            a.id === p.id ? ' selected' : ''}>${escHtml(a.rejestracja)}</option>`).join('')}
          </select></label>`
        : `<h2 class="rejestracja" style="margin:0 0 8px;font-size:24px">${escHtml(p.rejestracja)}</h2>`}
        <p class="slaby" style="margin:0">Przegląd za <b>${escHtml(miesiacSlownie(okres))}</b></p>

        <label class="pole">Stan licznika (km) *
          <input id="pg-przebieg" type="number" inputmode="numeric" class="duzy"
                 placeholder="np. 184320"
                 value="${szkic && szkic.przebieg != null ? szkic.przebieg : ''}"></label>
        ${p.przebieg != null ? `<p class="slaby male" style="margin-top:-6px">
          Ostatnio zapisano ${escHtml(kilometry(p.przebieg))}. Licznik nie może być mniejszy —
          jeśli był wymieniany, zgłoś to biuru.</p>` : ''}
      </div>

      <h3>Zdjęcia auta</h3>
      <div id="pg-postep">${Zdjecia.pasekPostepu(komplet, naSerwerze)}</div>
      <div id="pg-kafelki">${Zdjecia.kafelki(komplet, 'pg', naSerwerze)}</div>

      <div class="karta">
        <label class="pole">Uwagi (opcjonalnie)
          <textarea id="pg-uwagi" rows="2" maxlength="2000"
            placeholder="np. rysa na prawych drzwiach, pęknięta szyba">${
            escHtml((szkic && szkic.uwagi) || '')}</textarea></label>
      </div>

      <div id="pg-braki"></div>
      <div class="przyciski rozstaw">
        <button id="pg-usterka">Zgłoś przy okazji usterkę</button>
        <button class="glowny duzy" id="pg-wyslij">Wyślij przegląd</button>
      </div>
      <p style="text-align:center;margin:14px 0 0">
        <button class="tekstowy" id="pg-historia">Moje wcześniejsze przeglądy</button></p>`;

    const wePrzebieg = pole.querySelector('#pg-przebieg');
    const zbierz = () => ({
      komplet, przebieg: wePrzebieg.value.trim() || null,
      uwagi: pole.querySelector('#pg-uwagi').value.trim(),
    });

    // Nasłuch brudnopisu MUSI zostać rozłączony przy wyjściu z ekranu —
    // inaczej każde kolejne otwarcie przeglądu dokłada kolejny, zapisujący
    // formularz, którego już nie ma na ekranie.
    if (stan._pilnowanieSzkicu) stan._pilnowanieSzkicu.rozlacz();
    stan._pilnowanieSzkicu = Zdjecia.pilnujSzkicu(p.id, zbierz);

    const odswiezBraki = () => {
      const brak = Zdjecia.brakujace(komplet, naSerwerze);
      pole.querySelector('#pg-postep').innerHTML = Zdjecia.pasekPostepu(komplet, naSerwerze);
      pole.querySelector('#pg-braki').innerHTML = brak.length
        ? `<div class="wstega uwaga">Do wysłania brakuje jeszcze:
           <b>${brak.map(escHtml).join(', ')}</b>.</div>`
        : '<div class="wstega ok">Komplet zdjęć gotowy.</div>';
      // Przycisk zostaje AKTYWNY także przy brakach — po naciśnięciu powie
      // wprost, czego brakuje. Szary przycisk bez wyjaśnienia to najczęstszy
      // powód telefonu do biura: „program nie działa, nie da się wysłać".
      pole.querySelector('#pg-wyslij').classList.toggle('nieaktywny', brak.length > 0);
    };

    Zdjecia.podepnijKafelki(pole, komplet, () => {
      odswiezBraki();
      stan._pilnowanieSzkicu.zapisz();
    });
    odswiezBraki();

    wePrzebieg.onchange = () => stan._pilnowanieSzkicu.zapisz();
    if (auta.length > 1) {
      pole.querySelector('#pg-pojazd').onchange = e =>
        pokazEkran('przeglad', { pojazd: Number(e.target.value) });
    }
    pole.querySelector('#pg-usterka').onclick = () => oknoZgloszeniaUsterki(p);
    pole.querySelector('#pg-historia').onclick = () => pokazEkran('przeglady');
    pole.querySelector('#pg-wyslij').onclick = () => wyslijProtokol(p, okres, komplet, pole);
  },
};

/* E3: „Przegląd za grudzień 2026 oddany 07.12 — czeka na biuro” + miniatury zdjęć, które biuro ma (ten sam
   GET /api/przeglady/<id> i ta sama galeria co „Moje wcześniejsze przeglądy”) + jeden przycisk „Doślij zdjęcie”.
   Bez zasięgu miniatur nie ma — zostaje zdanie i przycisk. */
async function podsumowanieOddanego(pole, p, auta, pr, okres) {
  if (stan._pilnowanieSzkicu) { stan._pilnowanieSzkicu.rozlacz(); stan._pilnowanieSzkicu = null; }
  const g = pr.id ? await API.get('/api/przeglady/' + pr.id).catch(() => null) : null;
  const token = g && (g.zdjecia || []).length ? await TokenZdjec.daj().catch(() => null) : null;
  pole.innerHTML = `
    <div class="wstega ok" id="pg-oddany">Przegląd za ${escHtml(miesiacSlownie(okres))} oddany${
      pr.wykonano_o ? ' ' + escHtml(polskaData(pr.wykonano_o)) : ''} — czeka na biuro.</div>
    <div class="karta">
      ${auta.length > 1 ? `<label class="pole">Auto
        <select id="pg-pojazd">${auta.map(a => `<option value="${a.id}"${
          a.id === p.id ? ' selected' : ''}>${escHtml(a.rejestracja)}</option>`).join('')}
        </select></label>`
      : `<h2 class="rejestracja" style="margin:0 0 8px;font-size:24px">${escHtml(p.rejestracja)}</h2>`}
      ${pr.przebieg != null ? `<p style="margin:0"><b>Licznik:</b> ${escHtml(kilometry(pr.przebieg))}</p>` : ''}
      ${g ? galeriaKadrow(g.zdjecia || [], token)
        : `<p class="slaby">Zdjęć w biurze: ${escHtml(String(pr.zdjec || 0))}.</p>`}
    </div>
    <div class="przyciski rozstaw">
      <button id="pg-usterka">Zgłoś usterkę</button>
      <button class="glowny duzy" id="pg-dosylka">${ikonka('aparat')}Doślij zdjęcie</button>
    </div>
    <p style="text-align:center;margin:14px 0 0">
      <button class="tekstowy" id="pg-historia">Moje wcześniejsze przeglądy</button></p>`;
  pole.querySelectorAll('[data-podglad]').forEach(b => {
    b.onclick = () => Zdjecia.podglad(b.dataset.podglad, b.dataset.opis);
  });
  if (auta.length > 1) {
    pole.querySelector('#pg-pojazd').onchange = e => pokazEkran('przeglad', { pojazd: Number(e.target.value) });
  }
  pole.querySelector('#pg-dosylka').onclick = () => pokazEkran('przeglad', { pojazd: p.id, dosylka: true });
  pole.querySelector('#pg-usterka').onclick = () => oknoZgloszeniaUsterki(p);
  pole.querySelector('#pg-historia').onclick = () => pokazEkran('przeglady');
}

async function wyslijProtokol(p, okres, komplet, pole) {
  // Kadry z serwera liczą się jak zrobione: po odrzuceniu dawniej trzeba było
  // dorobić wszystkie pięć, choć serwer (brakujace_ujecia) i tak by je przyjął.
  const brak = Zdjecia.brakujace(komplet, (p.protokol || {}).kadry);
  if (brak.length) {
    komunikat('Brakuje zdjęć: ' + brak.join(', ') + '. Bez kompletu biuro nie przyjmie przeglądu.',
              'blad');
    return;
  }
  const surowy = pole.querySelector('#pg-przebieg').value.trim();
  if (!surowy) { komunikat('Wpisz stan licznika', 'blad'); return; }
  const km = Number(surowy);
  if (!Number.isFinite(km) || km < 0) { komunikat('Licznik ma być liczbą kilometrów', 'blad'); return; }
  // Sprawdzamy tu, a nie dopiero na serwerze: kierowca stoi jeszcze przy aucie
  // i może spojrzeć na licznik drugi raz. Odpowiedź serwera przyjdzie czasem
  // dopiero za godzinę, gdy telefon złapie zasięg — a wtedy auta już nie ma.
  if (p.przebieg != null && km < p.przebieg) {
    const mimo = await potwierdz('Licznik mniejszy niż ostatnio?',
      `Ostatnio zapisano ${kilometry(p.przebieg)}, a wpisujesz ${kilometry(km)}. `
      + 'Biuro i tak to odrzuci, chyba że licznik był wymieniany.',
      { tak: 'Sprawdzę licznik', nie: 'Wyślij mimo to' });
    if (mimo) { pole.querySelector('#pg-przebieg').focus(); return; }
  }

  // uuid NIE jest tu nadawany: Kolejka.dodaj liczy go z tresci paczki, wiec
  // dwukrotne nacisniecie „Wyslij" daje ten sam numer i nadpisuje wpis
  // zamiast robic drugi protokol.
  const operacja = {
    typ: 'przeglad',
    pojazd: p.id,
    okres,
    przebieg: km,
    czas: czasTeraz(),
    uwagi: pole.querySelector('#pg-uwagi').value.trim(),
    // Klucz `zdjecia`, nie `ujecia` — tak czyta paczke _ujecia_z_paczki()
    // we flotex.py, i tak samo dla protokolu (pary kadr+obraz), jak dla
    // zgloszenia usterki (sama lista obrazow).
    zdjecia: Zdjecia.doPaczki(komplet),
  };
  try {
    await doKolejki(operacja, 'Przegląd przyjęty');
  } catch (e) {
    return;                       // doKolejki samo powiedziało, co się stało
  }
  // Brudnopis kasujemy DOPIERO teraz — dopóki paczka nie leżała w kolejce,
  // był jedynym egzemplarzem tego obchodu.
  await Zdjecia.skasujSzkic(p.id).catch(() => {});
  if (stan._pilnowanieSzkicu) { stan._pilnowanieSzkicu.rozlacz(); stan._pilnowanieSzkicu = null; }
  pokazEkran('moj');
}

/* ---------------------------------------------------------- ZGŁOSZENIE USTERKI */

/* Formularz zgłoszenia żyje w dwóch miejscach: w oknie (z „Moje auto”
   i z przeglądu — tam nie wolno zgubić zaczętego obchodu) i wprost na
   ekranie „Usterka” (zakładka paska dolnego otwiera od razu formularz, a pod
   nim listę własnych zgłoszeń — etap 2 poprawek UI). Treść, podpięcie
   i wysyłka są więc wspólne, a różni się tylko opakowanie.                   */
const WAGI_USTERKI = [['drobna', 'drobna — może poczekać'],
                      ['powazna', 'poważna — do naprawy szybko'],
                      ['unieruchamiajaca', 'nie da się jechać']];

function trescZgloszeniaUsterki(auta) {
  return `
      ${auta.length > 1 ? `<label class="pole">Auto
        <select id="u-pojazd">${auta.map(a => `<option value="${a.id}">${
          escHtml(a.rejestracja)}</option>`).join('')}</select></label>`
      : `<p class="slaby">Auto: <b>${escHtml(auta[0].rejestracja)}</b></p>`}
      <label class="pole">Co jest nie tak *
        <textarea id="u-opis" rows="3" maxlength="500"
          placeholder="np. Świeci kontrolka silnika od wtorku, auto szarpie przy ruszaniu"></textarea>
      </label>
      <label class="pole">Jak pilne</label>
      <div class="chipy" id="u-wagi">${WAGI_USTERKI.map(([kod, opis], i) =>
        `<button type="button" class="chip${i === 0 ? ' wybrany' : ''}" data-waga="${kod}">${
          escHtml(opis)}</button>`).join('')}</div>
      <label class="pole">Zdjęcie (opcjonalnie)</label>
      <div class="miniatury" id="u-miniatury"></div>
      <div class="chipy">
        <label class="chip">${ikonka('aparat')}Zrób zdjęcie
          <input type="file" class="ukryty" accept="image/*" capture="environment" id="u-aparat"></label>
        <label class="chip">${ikonka('galeria')}Z galerii
          <input type="file" class="ukryty" accept="image/*" multiple id="u-galeria"></label>
      </div>`;
}

const MAKS_ZDJEC_USTERKI = 6;

function podepnijZgloszenieUsterki(tresc, zdjecia) {
  const pojemnik = tresc.querySelector('#u-miniatury');
  // Decyzja właściciela 26.11: do 6 zdjęć przy zgłoszeniu (program bierze tyle samo — MAKS_ZDJEC_USTERKI we flotex.py;
  // nadmiar ze starej aplikacji pomija i zapisuje w dzienniku).
  const opcje = { maks: MAKS_ZDJEC_USTERKI, nazwa: 'Usterka' };
  ['#u-aparat', '#u-galeria'].forEach(sel => {
    const we = tresc.querySelector(sel);
    we.onchange = () => Zdjecia.dodaj(we.files, zdjecia, pojemnik, we, opcje);
  });
  tresc.querySelectorAll('[data-waga]').forEach(b => {
    b.onclick = () => {
      tresc.querySelectorAll('[data-waga]').forEach(x => x.classList.remove('wybrany'));
      b.classList.add('wybrany');
    };
  });
}

/* true = zgłoszenie leży w kolejce (albo już na serwerze). */
async function wyslijZgloszenieUsterki(tresc, auta, zdjecia) {
  const opis = tresc.querySelector('#u-opis').value.trim();
  if (opis.length < 3) {
    komunikat('Napisz krótko, co jest nie tak — biuro musi wiedzieć, czego szukać', 'blad');
    return false;
  }
  const wybrana = tresc.querySelector('[data-waga].wybrany');
  const wybor = tresc.querySelector('#u-pojazd');
  try {
    await doKolejki({
      typ: 'usterka',
      pojazd: wybor ? Number(wybor.value) : auta[0].id,
      opis,
      waga: wybrana ? wybrana.dataset.waga : 'drobna',
      czas: czasTeraz(),
      zdjecia: Zdjecia.doPaczkiUsterki(zdjecia),
    }, 'Usterka zgłoszona');
  } catch (e) {
    return false;                 // doKolejki samo powiedziało, co się stało
  }
  return true;
}

/* `pojazd`: jedno auto (zgłoszenie z ekranu przeglądu), lista aut (przy kilku
   jest wybór) albo nic (pobieramy listę). Pełny formularz na ekranie
   „Usterka” wybiera auto z całej listy kierowcy.                          */
async function oknoZgloszeniaUsterki(pojazd) {
  let auta = Array.isArray(pojazd) ? pojazd : (pojazd ? [pojazd] : null);
  if (!auta) {
    const d = await sprobuj(() => API.get('/api/moj-pojazd'));
    auta = (d && d.pojazdy) || [];
  }
  if (!auta || !auta.length) { komunikat('Nie masz przypisanego auta', 'blad'); return; }

  const zdjecia = [];
  okno({
    tytul: 'Zgłoszenie usterki',
    szkic: 'usterka-nowa',
    tresc: trescZgloszeniaUsterki(auta),
    poOtwarciu: (tresc) => {
      podepnijZgloszenieUsterki(tresc, zdjecia);
      tresc.querySelector('#u-opis').focus();
    },
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Zgłoś', klasa: 'glowny', klik: async (zamknij) => {
        const tresc = document.getElementById('okno-tresc');
        if (!await wyslijZgloszenieUsterki(tresc, auta, zdjecia)) return;
        zamknij();
        odswiezEkran();
      } },
    ],
  });
}

/* Czy kierowca zaczął zgłoszenie na ekranie „Usterka”: opis albo zdjęcie.
   Wybrana waga się nie liczy — „drobna” jest zaznaczona z góry.           */
function zgloszenieZaczete() {
  const f = document.getElementById('us-formularz');
  if (!f) return false;
  const opis = f.querySelector('#u-opis');
  return !!f.querySelector('.miniatura') || !!(opis && opis.value.trim());
}

/* Formularz wprost na ekranie „Usterka” (kierowca). Bez ustawiania kursora
   w polu opisu: na telefonie to wysuwa klawiaturę na pół ekranu, zanim
   kierowca zobaczy, gdzie jest. Po wysłaniu ekran rysuje się od nowa —
   z czystym formularzem i nowym zgłoszeniem na liście pod nim.             */
async function formularzUsterkiNaEkranie(kontener) {
  const d = await API.get('/api/moj-pojazd').catch(() => null);
  const auta = (d && d.pojazdy) || [];
  if (!auta.length) {
    kontener.innerHTML = `<div class="pusto"><span class="duza-ikona">${GKIkony.html('pojazd', 38)}</span>
      Nie masz przypisanego auta.<br><span class="male">Zgłoś to biuru — bez
      przypisanego auta nie da się zgłosić usterki.</span>${kontaktBiura()}</div>`;
    return;
  }
  const zdjecia = [];
  kontener.innerHTML = `<div class="karta">
      <h2 style="margin-top:0">Zgłoś usterkę</h2>
      ${trescZgloszeniaUsterki(auta)}
      <div class="przyciski"><button class="glowny duzy" id="u-wyslij">Zgłoś</button></div>
    </div>`;
  podepnijZgloszenieUsterki(kontener, zdjecia);
  // Szkic opisu (D10/D11): ten sam co w oknie zgłoszenia — wraca po odświeżeniu strony. Zdjęcia do szkicu nie idą.
  Szkice.przypnij(kontener, 'usterka-nowa', { filtr: /^u-(opis|pojazd)$/ }).catch(() => {});
  kontener.querySelector('#u-wyslij').onclick = async () => {
    if (!await wyslijZgloszenieUsterki(kontener, auta, zdjecia)) return;
    Szkice.usun('usterka-nowa');
    odswiezEkran();
  };
}

/* D6 (2026-11-17): telefon do biura. Wpisuje go administrator w Ustawieniach
   (klucz telefon_biura); kierowca widzi go na pustych ekranach („Nie masz
   przypisanego auta”) i w „Moje konto”. Przycisk „Zadzwoń do biura” to zwykły
   odnośnik tel: — tylko wygoda; numer stoi też jako tekst, bo komputer bez
   telefonu go nie wybierze. Bez numeru w ustawieniach nic się nie pokazuje.  */
function telefonBiura() {
  return String((stan.ustawienia || {}).telefon_biura || '').trim();
}

function kontaktBiura() {
  const numer = telefonBiura();
  if (!numer) return '';
  const doWybrania = numer.replace(/[^0-9+]/g, '');
  return `<span class="kontakt-biura"><a class="przycisk-tel" href="tel:${escHtml(doWybrania)}">${
    GKIkony.html('telefon', 18)} Zadzwoń do biura</a>
    <span class="male">Numer do biura: <b>${escHtml(numer)}</b></span></span>`;
}
