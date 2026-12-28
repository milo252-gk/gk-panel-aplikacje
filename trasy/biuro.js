/* Ekrany biura: pulpit, planowanie tras, klienci, raporty, ustawienia. */

let trasaWEdycji = null;
let mapaBiura = null;

/* ================================================================ PULPIT */

EKRANY.pulpit = {
  tytul: 'Pulpit',
  tylkoBiuro: true,
  async rysuj(pole, param) {
    const data = param.data || dzisiaj();
    // 18.12: numer rysowania z pokazEkran (jak w EKRANY.trasa) — po „await” starsze rysowanie (szybka zmiana dnia) nie
    // nadpisuje ekranu, który narysowało nowsze.
    const nr = numerRysowaniaEkranu;
    // P-1 (właściciel 17.12): kafelki sprzedaży stoją na górze — ich dane idą razem z Pulpitem, żeby wstawić je od pierwszego
    // rysunku (dorysowane później spychałyby w dół wszystko, co już widać). Wolny serwer sprzedaży nie wstrzymuje Pulpitu
    // dłużej niż 3 s — wtedy kafelki dochodzą, gdy przyjdą.
    const spDane = typeof SprzedazUI !== 'undefined' && SprzedazUI.danePulpitu ? SprzedazUI.danePulpitu().catch(() => null) : Promise.resolve(null);
    const p = await API.get('/api/pulpit?data=' + data);
    const spCzas = {};
    const sprzedazPulpitu = await Promise.race([spDane, new Promise(r => setTimeout(() => r(spCzas), 3000))]);

    const razem = p.trasy.reduce((s, t) => ({
      ile: s.ile + t.ile, ok: s.ok + t.ile_ok, nie: s.nie + t.ile_nie,
    }), { ile: 0, ok: 0, nie: 0 });

    // Nowa wizyta na pulpicie zaczyna od pustych kafelków spraw — stare liczby z poprzedniego wejścia nie mogą
    // mignąć przed odpowiedziami serwera. „oczekiwane” = skąd jeszcze czekamy na odpowiedź (do chwili, gdy wszystkie
    // wrócą, nie piszemy „Wszystko w porządku”, bo to mogłoby być nieprawdą).
    const podglad = jestPodgladem();
    if (!podglad) await listaKierowcow().catch(() => []);       // lista do filtra „Kierowca”
    if (nr !== numerRysowaniaEkranu) return;
    const nieudaneWidoczne = podglad ? p.nieudane
      : filtrujPulpit(p.nieudane, czytajFiltryPulpitu(), AKCESORIA_PULPITU.nieudane(p.trasy));
    pulpitSprawy = {
      pilne: 0, zalegle: null, braki: null,
      punkty: razem.ile, dostarczone: razem.ok, nieudane: razem.nie,
      // Lista „Do zatwierdzenia” obejmuje dostawy ze wszystkich dni, więc kafelek bierze liczbę z niej (niżej, po jej
      // wczytaniu). Konto „podgląd” tej listy nie dostaje — ma liczbę dnia z pulpitu.
      // Przegląd 15.12 (B4): serwer podaje liczbę ze wszystkich dni (`do_zatwierdzenia_razem`) — ta sama definicja co lista biura;
      // suma z tras dnia zostaje zapasem na starszy serwer.
      doPrzyjecia: podglad ? (p.do_zatwierdzenia_razem != null ? Number(p.do_zatwierdzenia_razem)
        : p.trasy.reduce((s, t) => s + (t.ile_do_przyjecia || 0), 0)) : 0,
      uwagi: podglad ? 0 : p.trasy.reduce((s, t) => s + (t.ile_uwag || 0), 0),
      dzisiaj: data === dzisiaj(), podglad, data,
      // Trasa bez kierowcy to codzienna kontrola biura; w dniach minionych nie ma już czego przydzielać.
      bezKierowcy: data >= dzisiaj() ? p.trasy.filter(t => !t.kierowca_imie && t.status === 'planowana').length : 0,
      // konto „podgląd” nie ma dostępu do zaległych i braków (serwer odpowiada 403) — nie pytamy. Odrzucone zapisy z telefonów
      // nie są sprawą Pulpitu od 14.12.2026 (właściciel, F) — leżą do wglądu w Ustawienia → Serwer → Odrzucone zapisy.
      oczekiwane: new Set(['zywo'].concat(podglad ? [] : ['przyjecie', 'zalegle', 'braki'])),
    };

    pole.innerHTML = `
      <div class="pasek-narzedzi pasek-dnia">
        <label class="pole-dnia">Dzień<input type="date" id="p-data" value="${data}"></label>
        ${nawigacjaOkresu({ wstecz: 'p-wczoraj', srodek: 'p-dzis', dalej: 'p-jutro' }, 'dzień', 'Dziś', data === dzisiaj())}
        <button class="glowny" id="p-planuj">+ Nowa trasa</button>
      </div>

      ${podglad ? '' : htmlFiltrowPulpitu(czytajFiltryPulpitu())}

      <div id="p-sprzedaz"></div>

      <p id="p-liczby" class="pulpit-liczby" aria-label="Najważniejsze liczby dnia" hidden></p>

      <div id="p-do-przyjecia" data-sekcja-pulpitu="przyjecie"></div>

      <div id="p-do-zaplanowania"></div>

      <div id="p-zywo" data-sekcja-pulpitu="zywo"></div>

      ${p.nieudane.length ? `
        <h2 style="margin-top:20px" id="p-nieudane">Nieudane dostawy — do decyzji <span class="liczby-sekcji" data-liczby="nieudane"></span></h2>
        ${nieudaneWidoczne.length < p.nieudane.length ? `<p class="male slaby" style="margin:0 0 6px">Filtry ukrywają ${p.nieudane.length - nieudaneWidoczne.length} z ${p.nieudane.length}.</p>` : ''}
        <div class="karta" id="p-nieudane-karta"${nieudaneWidoczne.length ? '' : ' hidden'}>
          ${nieudaneWidoczne.map(n => `<div style="padding:9px 0;border-bottom:1px solid var(--ramka)" data-nieudany="${n.id}">
              <b>${escHtml(n.klient_nazwa)}</b>
              <span class="plakietka p-nieudane" style="margin-left:6px">${escHtml(n.powod)}</span>
              <div class="male slaby">${samaGodzina(n.zamkniete_o)} ${escHtml(n.notatka || '')}</div>
              <div class="nu-dowody"></div>
              <div class="przyciski" style="margin-top:6px"><button class="maly" data-do-trasy="${n.trasa}">Trasa</button>
                ${podglad ? '' : `<button class="maly" data-na-jutro="${n.id}" data-trasa-kierowcy="${n.trasa}">Przenieś na jutro</button>`}</div>
            </div>`).join('')}
        </div>` : ''}

      ${podglad ? '' : `<details class="zaawansowane" id="p-zatwierdzone" data-sekcja-pulpitu="zatwierdzone">
        <summary><span class="znak-zwiniecia">${ikonka('szewron-prawo')}</span> Ostatnio zatwierdzone trasy (24h) <span class="filtry-licznik" id="p-zatwierdzone-licznik" hidden></span>${przyciskUkryjSekcje('zatwierdzone', false)}</summary>
        <div id="p-zatwierdzone-tresc" class="male slaby">Otwórz, żeby zobaczyć dostawy zatwierdzone w ostatniej dobie.</div>
      </details>`}

      <div id="p-auta" data-sekcja-pulpitu="auta">
      <div class="gdzie-auta-gora">
        <h2 style="margin:0">Gdzie są auta
          <span class="male slaby" style="font-weight:400">
            ${p.ostatnie_pozycje.length || !p.ikol ? '' : '— brak dziś pozycji z lokalizatorów'}</span>${przyciskUkryjSekcje('auta')}
        </h2>
        ${chipyAutHtml(p.auta_ikol)}
      </div>
      ${p.ostatnie_pozycje.length ? '' : `<div class="male slaby mapa-podpowiedz">${p.ikol
        ? 'Auta pojawią się na mapie, gdy lokalizator w aucie przekaże pozycję' + (zarzadzaSerwerem() ? ' (Ustawienia → Serwer → Połączenia GK → Lokalizatory w autach: przypisz lokalizator do kierowcy)' : ' — lokalizatory przypisuje Menedżer') + '. Do tego czasu mapa jest zmniejszona.'
        : 'Auta pojawią się na mapie, gdy lokalizatory w autach (IKOL) przekażą pozycje. Do tego czasu mapa jest zmniejszona.'}
        <button type="button" class="maly" id="p-mapa-rozmiar" aria-expanded="false">Powiększ mapę</button></div>`}
      <div class="mapa${p.ostatnie_pozycje.length ? '' : ' zwinieta'}" id="p-mapa"></div>
      </div>`;

    // Nowsze rysowanie Pulpitu (szybkie pokazEkran, odświeżenie po „Cofnij”) podmienia treść, zanim to dojdzie do mapy —
    // wtedy to kończy pracę i nie dotyka cudzych elementów (zrzuty 11.12: „Map container is already initialized”).
    const kontenerMapy = pole.querySelector('#p-mapa');
    const nieaktualne = () => !kontenerMapy.isConnected;
    pole.querySelector('#p-data').onchange = e => pokazEkran('pulpit', { data: e.target.value });
    pole.querySelector('#p-wczoraj').onclick = () => pokazEkran('pulpit', { data: przesunDate(data, -1) });
    pole.querySelector('#p-jutro').onclick = () => pokazEkran('pulpit', { data: przesunDate(data, 1) });
    pole.querySelector('#p-dzis').onclick = () => pokazEkran('pulpit', { data: dzisiaj() });
    pole.querySelector('#p-planuj').onclick = () => nowaTrasa(data);   // 17.12: od razu ekran nowej trasy
    // P-1/P-4/P-6/P-11 (17.12): kafelki dnia, sprzedaż miesiąca i rytm zespołu — kierownictwo (sprzedaz.js).
    const spPole = pole.querySelector('#p-sprzedaz');
    const spRysuj = d => { if (d && spPole.isConnected) SprzedazUI.kafelkiPulpitu(spPole, d, { data, trasy: p.trasy }); };
    if (sprzedazPulpitu === spCzas) spDane.then(spRysuj); else spRysuj(sprzedazPulpitu);
    rysujLiczbyPulpitu();
    const ileDoPrzyjecia = await rysujDoPrzyjecia(pole.querySelector('#p-do-przyjecia'), () => pokazEkran('pulpit', { data }));
    if (nieaktualne()) return;
    if (!podglad) { pulpitSprawy.doPrzyjecia = ileDoPrzyjecia; pulpitSprawy.oczekiwane.delete('przyjecie'); rysujLiczbyPulpitu(); }
    await rysujZywo(pole.querySelector('#p-zywo'), data);
    if (nieaktualne()) return;
    odswiezajZywo(data);
    wzbogacNieudane(pole.querySelector('#p-nieudane-karta'), nieudaneWidoczne);
    podepnijPrzenosinyNaJutro(pole, p.trasy, () => pokazEkran('pulpit', { data }));
    if (!podglad) {
      podepnijFiltryPulpitu(pole, () => pokazEkran('pulpit', { data }));
      podepnijZatwierdzone(pole.querySelector('#p-zatwierdzone'));
    }
    podepnijUkryciaPulpitu(pole);

    // A7 (właściciel 11.12.2026): alarmy serwera (kopie, stały adres, tunel, dysk) nie stoją na Pulpicie — jak w Panelu GK
    // są wstęgą w Ustawienia → Serwer i wpisem pod dzwonkiem Szefa Sprzedaży i Menedżera (trasex.py: dzwonek_alarmow).
    const gotowe = klucz => { pulpitSprawy.oczekiwane.delete(klucz); rysujLiczbyPulpitu(); };

    // Zaległości są pierwszą rzeczą, o którą pyta klient przez telefon
    // („mieliście przywieźć wczoraj"), więc widać je od razu na pulpicie.
    if (!podglad) API.get('/api/zalegle').then(w => {
      pulpitSprawy.zalegle = w.zalegle.length ? w.zalegle : null;
    }).catch(() => {}).then(() => gotowe('zalegle'));

    // krótka zajawka listy braków — pełna jest przy raportach
    if (!podglad) API.get('/api/braki').then(w => {
      pulpitSprawy.braki = w.braki.length ? w : null;
    }).catch(() => {}).then(() => gotowe('braki'));

    const mapa = Mapa.zaloz(kontenerMapy);
    const przyciskRozmiaru = pole.querySelector('#p-mapa-rozmiar');
    if (przyciskRozmiaru) przyciskRozmiaru.onclick = () => {
      const mala = pole.querySelector('#p-mapa').classList.toggle('zwinieta');
      przyciskRozmiaru.textContent = mala ? 'Powiększ mapę' : 'Zmniejsz mapę';
      przyciskRozmiaru.setAttribute('aria-expanded', mala ? 'false' : 'true');
      if (mapa && mapa.invalidateSize) mapa.invalidateSize();
    };
    const punkty = [];
    // Najpierw NASZE miejsca (ciemne kwadraty), potem busy (zwykle pinezki).
    // Rozróżnienie jest po to, żeby na jednej mapie było widać, co jest
    // magazynem, a co jadącym samochodem.
    (kontoBiura() ? API.get('/api/lokalizacje') : Promise.resolve([])).then(lokalizacje => {
      stan.lokalizacje = lokalizacje;
      const dodatkowe = [];
      lokalizacje.filter(l => l.lat != null).forEach(l => {
        Mapa.znacznikFirmowy(mapa, l);
        dodatkowe.push([l.lat, l.lon]);
      });
      if (dodatkowe.length) Mapa.dopasujWidok(mapa, punkty.concat(dodatkowe));
    }).catch(() => {});
    if (p.baza && !punkty.length) punkty.push(p.baza);
    pulpitAuta = { mapa, znaczniki: {}, data, auta: p.auta_ikol || [], wybrane: null, podswietl: null };
    rysujAutaNaMapie(p.ostatnie_pozycje);
    podepnijChipyAut(pole);
    p.ostatnie_pozycje.forEach(poz => punkty.push([poz.lat, poz.lon]));
    Mapa.dopasujWidok(mapa, punkty);
    // Sprzedaż (15.12): wizyty i przedstawiciel na mapie (kierownictwo); Spedytor — „Do zaplanowania” (sprzedaz.js).
    // Kafelki liczb stoją od 17.12 na górze (wyżej, SprzedazUI.kafelkiPulpitu) — tu już tylko mapa i lista.
    if (typeof SprzedazUI !== 'undefined') SprzedazUI.naPulpicie(pole, { mapa, data, trasy: p.trasy }).catch(() => {});
  },
};

/* Auta na mapie pulpitu. Wołane raz przy rysowaniu i potem co 30 s z odświeżania
   „na żywo”: pinezka przesuwa się na nowe miejsce, nie znika i nie wraca. */
let pulpitAuta = null;   // { mapa, znaczniki: { kierowca: pinezka }, data }

function rysujAutaNaMapie(pozycje) {
  if (!pulpitAuta) return;
  const { mapa, znaczniki } = pulpitAuta;
  const widziane = new Set();
  // Przedstawiciel (rodzaj „przedstawiciel”, od 15.12) ma na mapie własny pomarańczowy znak z modułu Sprzedaż — tu go nie rysujemy.
  pozycje.filter(poz => poz.rodzaj !== 'przedstawiciel').forEach(poz => {
    widziane.add(String(poz.kierowca));
    const dymek = `<b>${escHtml(poz.kierowca_imie)}</b><br>ostatnio: ${escHtml(poz.czas)}`
      + `<br><span style="opacity:.7">${poz.zrodlo === 'lokalizator' ? 'lokalizator w aucie' : 'telefon kierowcy'}</span>`;
    const jest = znaczniki[poz.kierowca];
    // przez moduł, nie przez Leaflet wprost — mapa może być od Google
    if (jest) Mapa.przesunZnacznik(jest, [poz.lat, poz.lon], dymek);
    else znaczniki[poz.kierowca] = Mapa.znacznikPozycji(mapa, [poz.lat, poz.lon], dymek);
  });
  Object.keys(znaczniki).forEach(k => {
    if (!widziane.has(k)) { Mapa.usunZnacznik(mapa, znaczniki[k]); delete znaczniki[k]; }
  });
}

async function odswiezAutaNaMapie() {
  if (!pulpitAuta) return;
  const p = await API.get('/api/pulpit?data=' + pulpitAuta.data);
  rysujAutaNaMapie(p.ostatnie_pozycje || []);
  pulpitAuta.auta = p.auta_ikol || [];
  odswiezChipyAut();                       // wybrane auto zostaje wybrane, mapa za nim podąża (bez zmiany powiększenia)
}

/* ---- Przyciski „gdzie jest auto” nad mapą Pulpitu (2026-11-18, decyzja właściciela)
   Źródło: wyłącznie lokalizatory IKOL (pole `auta_ikol` odpowiedzi /api/pulpit). Klik = mapa na aucie (powiększenie 14)
   z dymkiem: auto, kierowca, czas ostatniej pozycji, prędkość; mapa za nim podąża przy odświeżaniu co 30 s, ale zostawia
   powiększenie użytkownika. Ponowny klik = odpięcie i powrót do widoku całej floty. Auto bez pozycji — wyszarzone. */
function opisCzasuAuta(czas) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(czas || ''));
  if (!m) return '';
  const t = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const min = Math.round((Date.now() - t.getTime()) / 60000);
  const godz = `${m[4]}:${m[5]}`;
  if (min < 1) return 'przed chwilą';
  if (min < 60) return `${min} min temu`;
  const dzien = `${m[1]}-${m[2]}-${m[3]}`;
  const wczoraj = przesunDate(dzisiaj(), -1);
  if (dzien === dzisiaj()) return `dziś ${godz}`;
  if (dzien === wczoraj) return `ostatnia pozycja wczoraj ${godz}`;
  return `ostatnia pozycja ${dzienNaEkranie(dzien)} ${godz}`;
}

function chipyAutHtml(wszystkie) {
  // Lokalizator przedstawiciela to nie auto — bez przycisku „gdzie jest auto” (jest na mapie jako przedstawiciel).
  const auta = (wszystkie || []).filter(a => a.rodzaj !== 'przedstawiciel');
  if (!auta.length) return '';
  return `<div class="auta-chipy" id="p-auta-chipy" role="group" aria-label="Gdzie jest auto">${
    auta.map(a => `<button type="button" class="auto-chip" data-auto="${escHtml(a.klucz)}" aria-pressed="false"><span class="auto-kropka" aria-hidden="true"></span>${escHtml(a.nazwa)}</button>`).join('')}</div>`;
}

function dymekAuta(a) {
  const kmh = a.predkosc != null && Number.isFinite(Number(a.predkosc)) ? `<br>prędkość: ${Math.round(Number(a.predkosc))} km/h` : '';
  return `<b>${escHtml(a.nazwa)}</b>${a.kierowca_imie ? '<br>kierowca: ' + escHtml(a.kierowca_imie) : ''}`
    + `<br>${escHtml(opisCzasuAuta(a.czas))}${kmh}<br><span style="opacity:.7">lokalizator w aucie</span>`;
}

function odswiezChipyAut() {
  if (!pulpitAuta) return;
  const wiersz = document.getElementById('p-auta-chipy');
  const auta = pulpitAuta.auta || [];
  if (wiersz) wiersz.querySelectorAll('[data-auto]').forEach(b => {
    const a = auta.find(x => x.klucz === b.dataset.auto);
    const jest = !!(a && a.lat != null && a.lon != null);
    b.disabled = !jest;
    b.classList.toggle('wyszarzony', !jest);
    b.title = jest ? `${a.nazwa}${a.kierowca_imie ? ' · ' + a.kierowca_imie : ''} — ${opisCzasuAuta(a.czas)}. Kliknij, żeby pokazać na mapie.`
      : 'brak pozycji z lokalizatora';
    const wybrany = pulpitAuta.wybrane === b.dataset.auto;
    b.classList.toggle('wybrany', wybrany);
    b.setAttribute('aria-pressed', wybrany ? 'true' : 'false');
  });
  const a = pulpitAuta.wybrane && auta.find(x => x.klucz === pulpitAuta.wybrane);
  if (!pulpitAuta.wybrane) return;
  if (!a || a.lat == null) { odepnijAuto(false); return; }
  const punkt = [a.lat, a.lon];
  if (pulpitAuta.podswietl) Mapa.przesunZnacznik(pulpitAuta.podswietl, punkt, dymekAuta(a));
  else pulpitAuta.podswietl = Mapa.znacznikPozycji(pulpitAuta.mapa, punkt, dymekAuta(a));
  Mapa.przesunDo(pulpitAuta.mapa, punkt);
}

function odepnijAuto(wracaj) {
  const { mapa } = pulpitAuta;
  if (pulpitAuta.podswietl) { Mapa.usunZnacznik(mapa, pulpitAuta.podswietl); pulpitAuta.podswietl = null; }
  pulpitAuta.wybrane = null;
  if (wracaj && mapa._ostatnieDopasowanie) Mapa.dopasujWidok(mapa, mapa._ostatnieDopasowanie);
  odswiezChipyAut();
}

function podepnijChipyAut(pole) {
  const wiersz = pole.querySelector('#p-auta-chipy');
  if (!wiersz) return;
  odswiezChipyAut();
  wiersz.querySelectorAll('[data-auto]').forEach(b => b.onclick = () => {
    if (!pulpitAuta) return;
    if (pulpitAuta.wybrane === b.dataset.auto) { odepnijAuto(true); return; }      // drugi klik: cała flota
    const a = (pulpitAuta.auta || []).find(x => x.klucz === b.dataset.auto);
    if (!a || a.lat == null) return;
    const mapaEl = pole.querySelector('#p-mapa');
    if (mapaEl && mapaEl.classList.contains('zwinieta')) {                          // zwiniętą mapę rozwijamy
      mapaEl.classList.remove('zwinieta');
      const rozmiar = pole.querySelector('#p-mapa-rozmiar');
      if (rozmiar) { rozmiar.textContent = 'Zmniejsz mapę'; rozmiar.setAttribute('aria-expanded', 'true'); }
      if (pulpitAuta.mapa.invalidateSize) pulpitAuta.mapa.invalidateSize();
    }
    if (pulpitAuta.podswietl) { Mapa.usunZnacznik(pulpitAuta.mapa, pulpitAuta.podswietl); pulpitAuta.podswietl = null; }
    pulpitAuta.wybrane = b.dataset.auto;
    const punkt = [a.lat, a.lon];
    pulpitAuta.podswietl = Mapa.znacznikPozycji(pulpitAuta.mapa, punkt, dymekAuta(a));
    Mapa.przyblizDo(pulpitAuta.mapa, punkt, 14);
    Mapa.otworzDymek(pulpitAuta.podswietl);
    odswiezChipyAut();
  });
}

/* Pulpit: rząd kafelków liczb zamiast listy „Do zrobienia” (właściciel 2026-11-17: „upodobnij pulpity Tras i Panelu
   Kierownika”). Jak w Panelu: pokazujemy tylko kafelki z liczbą większą od zera, kolor mówi o wadze (czerwony =
   problem, żółty = czeka na decyzję, zielony = dobrze, zwykły = stan), a gdy nic nie czeka — jedno spokojne zdanie.
   Te same sprawy, te same warunki pokazywania i te same przejścia co dawna lista (alarmy tylko dla administratora);
   dopisane są liczby dnia (punkty, dostarczone, nieudane) i „do zatwierdzenia”. Każda odpowiedź serwera uzupełnia
   swoją część stanu i przerysowuje cały rząd, więc kolejność jest stała bez względu na to, która przyjdzie pierwsza. */
let pulpitSprawy = { alarmy: [], pilne: 0, zalegle: null, braki: null, oczekiwane: new Set() };

/* Jeden filtr braków dla kafelka „Do sprawdzenia” na Pulpicie i dla listy po kliknięciu (ekran „Do sprawdzenia”):
   raport pracy powstaje sam z tras, a punkty z minionych tras („niezamknięty”) liczy kafelek „Zaległe dostawy” —
   tu ich nie powtarzamy, żeby liczba na kafelku zgadzała się z listą (recenzja 2026-11-18). */
function brakiDoSprawdzenia(lista) {
  return (lista || []).filter(b => b.rodzaj !== 'brak_raportu' && b.rodzaj !== 'niezamkniety');
}

/* ------------------------------------------------ filtry Pulpitu (2026-11-18)

   Jeden zwarty pasek nad sekcjami Pulpitu („Do zatwierdzenia”, „Nieudane — do decyzji”, „Ostatnio zatwierdzone”):
   kierowca, auto, klient (tekst), rodzaj zatwierdzenia (tylko dla zatwierdzonych), sortowanie i „Wyczyść filtry”. Filtruje to,
   co już pobrano (żadnych nowych endpointów); kafelki z liczbami nadal liczą wszystko. Pamięć OSOBNO DLA KAŻDEJ OSOBY:
   NOWY klucz „filtry-pulpit-<id osoby>” (Pamiec, przedrostek gk-trasy.) — istniejących kluczy nie ruszamy. */
const FILTRY_PULPITU_POLA = ['kierowca', 'auto', 'klient', 'rodzaj', 'sort'];
const FILTRY_PULPITU_SORT = { nowe: 'Najnowsze → najstarsze', stare: 'Najstarsze → najnowsze', kierowca: 'Kierowca A–Z' };

function czytajFiltryPulpitu() {
  const f = { kierowca: '', auto: '', klient: '', rodzaj: '', sort: '' };
  try {
    const z = JSON.parse(Pamiec.czytaj('filtry-pulpit-' + (stan.uz && stan.uz.id != null ? stan.uz.id : 'x')) || '{}');
    if (z && typeof z === 'object') FILTRY_PULPITU_POLA.forEach(k => { if (typeof z[k] === 'string') f[k] = z[k]; });
  } catch (e) { /* uszkodzony zapis — jak pusty */ }
  if (f.sort && !FILTRY_PULPITU_SORT[f.sort]) f.sort = '';
  if (f.rodzaj !== 'reczne' && f.rodzaj !== 'auto') f.rodzaj = '';
  return f;
}

function zapiszFiltryPulpitu(f) {
  const z = { v: 1 };
  FILTRY_PULPITU_POLA.forEach(k => { if (f[k]) z[k] = f[k]; });
  Pamiec.zapisz('filtry-pulpit-' + (stan.uz && stan.uz.id != null ? stan.uz.id : 'x'), JSON.stringify(z));
}

function ileFiltrowPulpitu(f) { return FILTRY_PULPITU_POLA.filter(k => k !== 'sort' && f[k]).length + (f.sort ? 1 : 0); }

/* Czyste filtrowanie i sortowanie listy sekcji. `a`: kierowca(x), auto(x), klient(x), czas(x) i (tylko zatwierdzone)
   rodzaj(x) = 'reczne' | 'auto'. Pole, którego sekcja nie ma (np. rodzaj w „Nieudanych”), jest pomijane. */
function filtrujPulpit(lista, f, a) {
  const klient = String(f.klient || '').trim().toLowerCase();
  let w = (lista || []).filter(x =>
    (!f.kierowca || a.kierowca(x) === f.kierowca) && (!f.auto || a.auto(x) === f.auto)
    && (!klient || String(a.klient(x) || '').toLowerCase().includes(klient))
    && (!f.rodzaj || !a.rodzaj || a.rodzaj(x) === f.rodzaj));
  // Właściciel 2026-11-19: „Domyślnie” (pusta wartość) = od najnowszych (zamknięcie dostawy, zatwierdzenie).
  // Wybór 7.12 (T-13): sekcja „Trasy dziś” ma własne „Domyślnie” — według godziny wyjazdu, od najwcześniejszej
  // (a.sortDomyslny = 'stare'); trasa, która wyjechała rano, nie ląduje już pod trasami zaplanowanymi na wieczór.
  const sort = f.sort || a.sortDomyslny || 'nowe';
  {
    const czas = x => String(a.czas(x) || '');
    w = w.map((x, i) => [x, i]).sort((p, q) => {
      if (sort === 'kierowca') {
        const r = String(a.kierowca(p[0]) || '~').localeCompare(String(a.kierowca(q[0]) || '~'), 'pl');
        if (r) return r;
      } else {
        // 18.12 (właściciel): „Domyślnie” w „Trasy dziś” — najpierw trasy w drodze, potem planowane według godziny,
        // na końcu zakończone (a.grupa); wybrane ręcznie sortowanie zostaje czystym sortowaniem po czasie.
        const g = !f.sort && a.grupa ? a.grupa(p[0]) - a.grupa(q[0]) : 0;
        if (g) return g;
        const r = czas(p[0]).localeCompare(czas(q[0])) * (sort === 'nowe' ? -1 : 1);
        if (r) return r;
      }
      return p[1] - q[1];
    }).map(p => p[0]);
  }
  return w;
}

function htmlFiltrowPulpitu(f) {
  const ile = ileFiltrowPulpitu(f);
  const opcje = (lista, wybrany, wszystkie) => `<option value="">${wszystkie}</option>`
    + lista.map(n => `<option value="${escHtml(n)}"${n === wybrany ? ' selected' : ''}>${escHtml(n)}</option>`).join('');
  const kierowcy = (stan.kierowcy || []).map(k => k.imie).filter(Boolean).sort((p, q) => p.localeCompare(q, 'pl'));
  const auta = (stan.pojazdy || []).filter(b => b.aktywny).map(b => b.nazwa).filter(Boolean).sort((p, q) => p.localeCompare(q, 'pl'));
  const akt = k => (f[k] ? ' class="filtr-aktywny"' : '');
  return `<div class="filtry-listy${ile ? ' aktywne' : ''}" id="p-filtry" role="group" aria-label="Filtry i sortowanie Pulpitu">
      <div class="filtry-gora">
        <span class="filtry-podsumowanie" style="font-weight:700">Filtry dostaw i tras niżej</span>
        ${ile ? `<span class="filtry-plakietka" title="Włączone filtry">${ile} ${odmiana(ile, 'filtr', 'filtry', 'filtrów')}</span>` : ''}
        <button type="button" class="maly filtry-wyczysc" data-pf-wyczysc${ile ? '' : ' disabled'}>Wyczyść filtry</button>
      </div>
      <div class="filtry-pasek">
        <label${akt('sort')}>Sortowanie<select data-pf="sort" title="Domyślnie: dostawy od najnowszych, „Trasy dziś”: w drodze, potem planowane od najwcześniejszego wyjazdu, na końcu zakończone"><option value="">Domyślnie</option>
          ${Object.keys(FILTRY_PULPITU_SORT).map(k => `<option value="${k}"${f.sort === k ? ' selected' : ''}>${FILTRY_PULPITU_SORT[k]}</option>`).join('')}</select></label>
        <label${akt('kierowca')}>Kierowca<select data-pf="kierowca">${opcje(kierowcy, f.kierowca, 'Wszyscy')}</select></label>
        <label${akt('auto')}>Auto<select data-pf="auto">${opcje(auta, f.auto, 'Wszystkie auta')}</select></label>
        <label${akt('klient')}>Klient<input type="search" data-pf="klient" value="${escHtml(f.klient)}" placeholder="część nazwy" autocomplete="off"></label>
        <label${akt('rodzaj')}>Zatwierdzone<select data-pf="rodzaj"><option value="">Wszystkie</option>
          <option value="reczne"${f.rodzaj === 'reczne' ? ' selected' : ''}>Ręcznie (biuro)</option>
          <option value="auto"${f.rodzaj === 'auto' ? ' selected' : ''}>Automatycznie</option></select></label>
      </div>
    </div>`;
}

function podepnijFiltryPulpitu(pole, przerysuj) {
  const f = czytajFiltryPulpitu();
  pole.querySelectorAll('[data-pf]').forEach(el => el.onchange = () => {
    f[el.dataset.pf] = el.value;
    zapiszFiltryPulpitu(f); przerysuj();
  });
  pole.querySelectorAll('[data-pf-wyczysc]').forEach(b => b.onclick = () => {
    FILTRY_PULPITU_POLA.forEach(k => { f[k] = ''; });
    zapiszFiltryPulpitu(f); przerysuj();
  });
}

/* Kolejność grup „Trasy dziś” przy sortowaniu „Domyślnie”: w drodze, planowane, zakończone (nieznany status — jak planowana). */
const GRUPA_TRASY_PULPITU = { w_toku: 0, planowana: 1, zakonczona: 2 };

/* Dostęp do pól elementów poszczególnych sekcji Pulpitu. */
const AKCESORIA_PULPITU = {
  przyjecie: { kierowca: x => x.kierowca_imie, auto: x => x.pojazd_nazwa, klient: x => x.klient_nazwa, czas: x => x.zamkniete_o },
  zatwierdzone: { kierowca: x => x.kierowca_imie, auto: x => x.pojazd_nazwa, klient: x => x.klient_nazwa, czas: x => x.przyjeto_o,
                  rodzaj: x => (x.przyjete_auto ? 'auto' : 'reczne') },
  // „Trasy dziś” (dawniej „Trasy w toku”): element to wiersz z /api/tablica; klient — nazwy punktów, jeśli już je znamy (patrz klienciTrasZywo).
  // czas = godzina wyjazdu „GG:MM”: prawdziwy start, a przed wyjazdem — planowana godzina (ta sama, którą pokazuje karta).
  zywo: { kierowca: t => t.kierowca, auto: t => t.pojazd, klient: t => klienciTrasZywo(t), czas: t => t.start_o || t.wyjazd || '',
          sortDomyslny: 'stare', grupa: t => (t.status in GRUPA_TRASY_PULPITU ? GRUPA_TRASY_PULPITU[t.status] : 1) },
  nieudane: trasy => {
    const po = new Map((trasy || []).map(t => [t.id, t]));
    return { kierowca: n => (po.get(n.trasa) || {}).kierowca_imie, auto: n => (po.get(n.trasa) || {}).pojazd_nazwa,
             klient: n => n.klient_nazwa, czas: n => n.zamkniete_o };
  },
};

/* Czysta funkcja (testowana w przeglądarce bez okna): ze stanu pulpitu robi listę kafelków, w kolejności
   wagi — najpierw sprawy, potem liczby dnia. Nic nie dotyka strony. */
function kafelkiPulpitu(s) {
  const lista = [];
  // Raport pracy tworzy się sam z tras — brak ręcznego raportu kierowcy nie jest już sprawą do sprawdzenia.
  let braki = s.braki;
  if (braki && Array.isArray(braki.braki)) {
    braki = { ...braki, braki: brakiDoSprawdzenia(braki.braki) };
    if (!braki.braki.length && !(braki.spalanie || []).length) braki = null;
  }
  if (s.zalegle && s.zalegle.length) lista.push({
    kod: 'zalegle', etykieta: 'Zaległe dostawy', liczba: s.zalegle.length, klasa: 'pilne', idzie: 'zalegle',
    opis: s.zalegle.slice(0, 3).map(z => z.klient_nazwa).join(', ') + (s.zalegle.length > 3 ? '…' : '') + ' — wyznacz nadrobienie',
  });
  if (s.pilne) lista.push({
    kod: 'pilne', etykieta: 'Sprawy do decyzji na trasach', liczba: s.pilne, klasa: 'uwaga', idzie: 'zywo',
    opis: 'Szczegóły w sekcji „Trasy dziś” niżej.',
  });
  // Słownik kolorów GK (właściciel 2026-12-07): „Nieudane” = czerwone, tak samo jak we Wskaźnikach.
  if (s.nieudane) lista.push({
    kod: 'nieudane', etykieta: 'Nieudane', liczba: s.nieudane, klasa: 'pilne', idzie: 'nieudane',
    opis: 'Dostawy, których nie udało się zrobić — do decyzji niżej.',
  });
  if (s.uwagi) lista.push({
    kod: 'uwagi-trasy', etykieta: 'Uwagi w trasie', liczba: s.uwagi, klasa: 'uwaga', idzie: null,
    opis: 'Kierowcy zgłosili objazd, awarię albo dłuższy załadunek — szczegóły na karcie trasy.',
  });
  if (s.doPrzyjecia) lista.push({
    kod: 'do-zatwierdzenia', etykieta: 'Do zatwierdzenia', liczba: s.doPrzyjecia, klasa: 'uwaga',
    idzie: s.podglad ? null : 'przyjecie', opis: 'Dostawy zamknięte przez kierowców czekają na Twoją decyzję.',
  });
  if (s.bezKierowcy) lista.push({
    kod: 'bez-kierowcy', etykieta: 'Trasy bez kierowcy', liczba: s.bezKierowcy, klasa: 'uwaga',
    idzie: s.podglad ? null : 'bez-kierowcy', dzien: s.data, opis: 'Przydziel kierowcę — otwiera listę tych tras.',
  });
  if (braki) lista.push({
    kod: 'braki', etykieta: 'Do sprawdzenia', liczba: braki.braki.length,
    klasa: 'uwaga', idzie: 'braki',   // słownik 16.12 (właściciel): „Do sprawdzenia” to sprawa do decyzji — zawsze żółta
    opis: braki.braki.slice(0, 2).map(b => b.opis).join('; ') + (braki.braki.length > 2 ? '…' : '') + ' — zobacz wszystko',
    od: braki.od, do: braki.do,
  });
  // Zwykła liczba (bez klasy koloru) = po prostu ile czegoś jest; zieleń tylko we Wskaźnikach, nigdy na Pulpicie (słownik GK).
  lista.push({ kod: 'punkty', etykieta: s.dzisiaj ? 'Punkty na dziś' : 'Punkty tego dnia', liczba: s.punkty || 0, klasa: '' });
  lista.push({ kod: 'dostarczone', etykieta: 'Dostarczone', liczba: s.dostarczone || 0, klasa: '' });
  // A7 (11.12): alarmów serwera tu nie ma — są w Ustawienia → Serwer i pod dzwonkiem (jak w Panelu Zarządczym GK).
  // Tak jak W.kafelkiDoPokazania w Panelu: zera to szum, w którym ginie jedyna ważna liczba.
  const widoczne = lista.filter(k => k.liczba > 0);
  // „Wszystko w porządku” dopiero, gdy wrócą wszystkie odpowiedzi — przed tym to byłoby zgadywanie.
  return { kafelki: widoczne, spokoj: !widoczne.length && !(s.oczekiwane && s.oczekiwane.size) };
}

/* Pulpit bez kafelków (właściciel 13.12.2026 — jak Panel Zarządczy GK od 12.12): te same liczby co dotąd (kafelkiPulpitu),
   ale w nagłówkach sekcji, których dotyczą; liczby bez własnej sekcji stoją w jednej cichej linii pod filtrami.
   Czysta funkcja (testowana bez okna). Miejsce: 'zywo' = nagłówek „Trasy dziś”, 'nieudane' = nagłówek „Nieudane dostawy”,
   'przyjecie' = nagłówek „Do zatwierdzenia” (ma własną liczbę z listy — tam jej nie powtarzamy), 'linia' = pod filtrami.
   `klik` = liczba prowadzi tam, dokąd prowadził kafelek; liczba w nagłówku własnej sekcji nie ma dokąd prowadzić. */
const MIEJSCE_LICZBY_PULPITU = { pilne: 'zywo', 'uwagi-trasy': 'zywo', 'bez-kierowcy': 'zywo', punkty: 'zywo', dostarczone: 'zywo',
                                 nieudane: 'nieudane', 'do-zatwierdzenia': 'przyjecie' };
function liczbyPulpitu(s) {
  const w = kafelkiPulpitu(s);
  const wynik = { linia: [], zywo: [], nieudane: [], przyjecie: [] };
  w.kafelki.forEach(k => {
    // konto „podgląd” nie ma listy „Do zatwierdzenia” — jego liczba dnia zostaje w linii
    const miejsce = k.kod === 'do-zatwierdzenia' && !k.idzie ? 'linia' : (MIEJSCE_LICZBY_PULPITU[k.kod] || 'linia');
    wynik[miejsce].push({ ...k, napis: `${k.etykieta}: ${k.liczba}`, klik: !!k.idzie && k.idzie !== miejsce });
  });
  // Jak W.liczbyPulpitu w Panelu: spokojne zdanie, gdy nic nie czeka na decyzję (zwykłe liczby dnia mu nie przeszkadzają);
  // dopiero gdy wrócą wszystkie odpowiedzi — przed tym to byłoby zgadywanie.
  // 16.12 (przegląd ról): zamówienia przedstawiciela w „Do zaplanowania” (sprzedaz.js) też czekają na decyzję — wtedy bez zdania.
  wynik.spokoj = !(s.oczekiwane && s.oczekiwane.size) && !w.kafelki.some(k => k.klasa) && !(s.doZaplanowania > 0);
  return wynik;
}

/* Dokąd prowadzi liczba Pulpitu — te same przejścia, które dawały kafelki. */
function idzZLiczbyPulpitu(k) {
  if (!k) return;
  if (k.idzie === 'zalegle') pokazEkran('zalegle');
  else if (k.idzie === 'bez-kierowcy') pokazTrasyBezKierowcy(k.dzien);
  // ten sam zakres, żeby liczba z pulpitu zgadzała się z listą po kliknięciu
  else if (k.idzie === 'braki') pokazEkran('kpi', { czesc: jestAdministratorem() ? 'praca' : 'sprawdzenie', od: k.od, do: k.do });
}

function rysujLiczbyPulpitu() {
  const linia = document.getElementById('p-liczby');
  if (!linia) return;
  const l = liczbyPulpitu(pulpitSprawy);
  // Stan to kolor plakietki wg słownika GK: pilne = czerwona, uwaga = bursztynowa, zwykła liczba dnia = szara.
  const KLASY = { pilne: 'p-nieudane', uwaga: 'p-uwaga' };
  const znak = k => {
    const klasa = 'plakietka ' + (KLASY[k.klasa] || 'p-oczekuje');
    const opis = (typeof MiaryTras !== 'undefined' && MiaryTras.title('p-' + k.kod)) || k.opis || '';   // „jak liczymy” — dawne „i” kafelka
    return k.klik ? `<button type="button" class="${escHtml(klasa)} liczba-sekcji" data-liczba="${escHtml(k.kod)}" title="${escHtml(opis)}">${escHtml(k.napis)}</button>`
      : `<span class="${escHtml(klasa)}" data-liczba-kod="${escHtml(k.kod)}" title="${escHtml(opis)}">${escHtml(k.napis)}</span>`;
  };
  const doLinii = l.linia.slice();
  for (const sekcja of ['zywo', 'nieudane']) {
    const miejsce = document.querySelector(`[data-liczby="${sekcja}"]`);
    if (miejsce) miejsce.innerHTML = l[sekcja].map(znak).join(' ');
    // Sekcji nie ma na stronie (np. nieudane już rozstrzygnięte) — liczba nie znika, staje w linii; na „Trasy dziś” czekamy.
    else if (!(sekcja === 'zywo' && pulpitSprawy.oczekiwane && pulpitSprawy.oczekiwane.has('zywo'))) doLinii.push(...l[sekcja]);
  }
  linia.innerHTML = (l.spokoj ? `<span class="spokoj">${ikonka('haczyk')}Wszystko w porządku — nic nie czeka na decyzję</span>` : '')
    + doLinii.map(znak).join(' ');
  linia.hidden = !linia.innerHTML;
  const wszystkie = [].concat(l.linia, l.zywo, l.nieudane, l.przyjecie);
  document.querySelectorAll('button.liczba-sekcji[data-liczba]').forEach(b => {
    b.onclick = () => idzZLiczbyPulpitu(wszystkie.find(k => k.kod === b.dataset.liczba));
  });
}

/* Kafelek „Trasy bez kierowcy” → lista dnia z filtrem „Bez kierowcy” + „planowana” (te same trasy co w kafelku; zakończone i
   odwołane nie liczą się nigdzie). Filtr jest TYMCZASOWY: nie nadpisuje zapamiętanych filtrów osoby, pierwsza zmiana filtra
   na liście zapisuje już to, co widać. */
function pokazTrasyBezKierowcy(dzien) {
  pokazEkran('trasy', { data: dzien, widok: 'dzien', filtrTymczasowy: { kierowca: '-', status: 'planowana' } });
}

/* Kafelek liczby w podglądzie importu — kafelek GK (blok GK-KAFELKI); klasa = stan liczby ('uwaga' itd., pusta = zwykła). */
function kafelek(napis, wartosc, klasa) {
  return `<div class="${escHtml(['gk-kafelek', klasa].filter(Boolean).join(' '))}"><span class="etykieta">${escHtml(napis)}</span><b>${wartosc}</b></div>`;
}

function przesunDate(iso, oIle) {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + oIle);
  return dataLokalna(d);
}

/* ================================================================= TRASY */

EKRANY.trasy = {
  tytul: 'Trasy',
  tytulDla: () => (jestBiuro() ? 'Trasy' : 'Historia tras'),
  async rysuj(pole, param) {
    const admin = jestBiuro();
    const data = param.data || dzisiaj();
    const od = param.od || (admin ? data : przesunDate(dzisiaj(), -30));
    const doDnia = param.do || data;
    // 18.12: numer rysowania z pokazEkran — szybka zmiana dnia (jutro, zaraz potem dziś) nie może zostawić na ekranie tras
    // z wolniejszej, starszej odpowiedzi; po każdym „await” sprawdzamy, że nikt nie zaczął nowszego rysowania.
    const nr = numerRysowaniaEkranu;
    // Biuro widzi też zlecenia odwołane (na końcu, wyszarzone) — zostały
    // w historii, bo miały dowody albo czekające zapisy telefonu.
    const trasy = admin
      ? await API.get('/api/trasy?odwolane=1&data=' + data)
      : await API.get(`/api/trasy?od=${od}&do=${doDnia}`);
    if (nr !== numerRysowaniaEkranu) return;
    if (admin) trasy.sort((a, b) => (a.status === 'odwolana') - (b.status === 'odwolana'));

    if (!admin) {
      pole.innerHTML = `
        <div class="pasek-narzedzi">
          <label>Od<input type="date" id="t-od" value="${od}"></label>
          <label>Do<input type="date" id="t-do" value="${doDnia}"></label>
        </div>
        ${trasy.length ? trasy.map(t => kartaTrasy(t)).join('')
          : '<div class="karta"><div class="pusto">Brak tras w tym okresie.</div></div>'}`;
      const odswiez = () => pokazEkran('trasy', {
        od: pole.querySelector('#t-od').value, do: pole.querySelector('#t-do').value,
      });
      pole.querySelector('#t-od').onchange = odswiez;
      pole.querySelector('#t-do').onchange = odswiez;
      pole.querySelectorAll('[data-trasa]').forEach(b =>
        b.onclick = () => pokazEkran('trasa', { id: Number(b.dataset.trasa) }));
      return;
    }

    const kierowcy = await listaKierowcow();
    // ZAWSZE świeżo — inaczej po skasowaniu magazynu zostaje on na liście wyboru.
    await odswiezLokalizacje();
    if (nr !== numerRysowaniaEkranu) return;
    // Widok „Tydzień” (właściciel 2026-11-16): pn–nd pod sobą; wybór pamiętany na tym urządzeniu.
    const zapisanyWidok = Pamiec.czytaj('widok_tras');
    const widok = param.widok || (zapisanyWidok === 'tydzien' || zapisanyWidok === 'lista' ? zapisanyWidok : 'dzien');
    if (widok === 'tydzien') { await rysujTydzienTras(pole, data, kierowcy); return; }
    if (widok === 'lista') { await rysujListeTras(pole, data, kierowcy); return; }
    const filtr = await filtrAutaTras(trasy);
    if (nr !== numerRysowaniaEkranu) return;
    const f = czytajFiltry('trasy');
    if (param.filtrTymczasowy) Object.assign(f, { status: '', kierowca: '', auto: '', miejsce: '', od: '', do: '' }, param.filtrTymczasowy);
    const def = defFiltrowTras('dzien', trasy, kierowcy, filtr);
    const widoczne = odwolaneNaKoniec(zastosujFiltry(trasy, f, def.pola, AKCESORIA_TRAS));
    const bezFiltrow = !aktywneFiltry(f, def.pola).length;
    pole.innerHTML = `
      <div class="pasek-narzedzi pasek-dnia">
        ${przelacznikWidokuTras('dzien')}
        <label class="pole-dnia">Dzień<input type="date" id="t-data" value="${data}"></label>
        ${nawigacjaOkresu({ wstecz: 't-wczoraj', srodek: 't-dzis', dalej: 't-jutro' }, 'dzień', 'Dziś', data === dzisiaj())}
        <button type="button" class="glowny" id="t-nowa">+ Nowa trasa</button>
        ${przyciskImportuTras()}
        ${menuPobierzTras(data, data)}
        ${menuWiecejTras([pozycjaPobierzWWiecej(), pozycjaImportuWWiecej(),
          kontoBiura() ? `<button type="button" id="t-powtorz" title="Kopiuje trasy ostatniego dnia, w którym były, na ${dzienNaEkranie(data)}">${ikonka('powtarzaj')}Powtórz wczoraj</button>` : '',
          przyciskCzyszczeniaTras()])}
      </div>
      ${htmlFiltrow(f, def, widoczne.length, trasy.length)}
      ${kierowcy.length ? '' : `<div class="wstega uwaga">
          Nie masz jeszcze żadnego konta kierowcy. Załóż je w Ustawieniach → Ludzie.</div>`}
      ${widoczne.length ? kartyTrasWgAuta(widoczne)
        : `<div class="karta"><div class="pusto"><span class="duza-ikona">${GKIkony.html('mapa', 38)}</span>
             ${!bezFiltrow && trasy.length ? `Na ${dzienNaEkranie(data)} żadna trasa nie pasuje do wybranych filtrów.
               <div style="margin-top:8px"><button type="button" class="maly" data-filtr-wyczysc>Wyczyść filtry</button></div>`
               : `Na ${dzienNaEkranie(data)} nie ma jeszcze trasy.`}
             ${bezFiltrow || !trasy.length ? przyciskiPustegoDnia() : ''}</div></div>`}`;

    podepnijPrzelacznikWidokuTras(pole, data);
    podepnijFiltry(pole, 'trasy', f, def, () => pokazEkran('trasy', { data, widok: 'dzien' }));
    pole.querySelector('#t-data').onchange = e => pokazEkran('trasy', { data: e.target.value });
    pole.querySelector('#t-wczoraj').onclick = () => pokazEkran('trasy', { data: przesunDate(data, -1) });
    pole.querySelector('#t-jutro').onclick = () => pokazEkran('trasy', { data: przesunDate(data, 1) });
    pole.querySelector('#t-dzis').onclick = () => pokazEkran('trasy', { data: dzisiaj() });
    pole.querySelector('#t-nowa').onclick = () => nowaTrasa(data);
    // T-08: przyciski pustego dnia robią to samo co pasek („+ Nowa trasa”, import) i przełącznik („Zapisane trasy”).
    pole.querySelectorAll('[data-pusty]').forEach(b => b.onclick = () => {
      if (b.dataset.pusty === 'nowa') nowaTrasa(data);
      else if (b.dataset.pusty === 'import') pokazEkran('import');
      else pokazEkran('szablony');
    });
    podepnijImportTras(pole);
    podepnijCzyszczenieTras(pole);
    podepnijPobieranieTras(pole);
    const powtorz = pole.querySelector('#t-powtorz');
    if (powtorz) powtorz.onclick = async () => {
      powtorz.disabled = true;
      try { await powtorzPoprzedniDzien(data, trasy.filter(t => t.status !== 'odwolana').length); } finally { powtorz.disabled = false; }
    };
    pole.querySelectorAll('[data-trasa]').forEach(b =>
      b.onclick = () => pokazEkran('trasa', { id: Number(b.dataset.trasa) }));
  },
};

/* „Powtórz wczoraj”: kopiuje na `naDzien` wszystkie trasy ostatniego dnia, w którym były (w poniedziałek to zwykle piątek;
   szukamy do tygodnia wstecz). Każda trasa to osobna, zwykła kopia (`/kopiuj`, jak „Kopiuj na inny dzień”: punkty i kolejność,
   bez potwierdzeń dostaw), więc działa też przez kolejkę podczas aktualizacji serwera. Dzień docelowy nie jest czyszczony. */
let powtarzanieWToku = false;
async function powtorzPoprzedniDzien(naDzien, ileJuzJest) {
  if (powtarzanieWToku) return;           // podwójne kliknięcie nie robi drugiego kompletu kopii
  powtarzanieWToku = true;
  try { await powtorzTrasyZPoprzedniegoDnia(naDzien, ileJuzJest); } finally { powtarzanieWToku = false; }
}

async function powtorzTrasyZPoprzedniegoDnia(naDzien, ileJuzJest) {
  const lista = await sprobuj(() => API.get(`/api/trasy?od=${przesunDate(naDzien, -7)}&do=${przesunDate(naDzien, -1)}`));
  if (!lista) return;
  const zrodlowe = lista.filter(t => t.status !== 'odwolana');
  const dzien = zrodlowe.reduce((max, t) => (t.data > max ? t.data : max), '');
  if (!dzien) { komunikat('W ostatnim tygodniu przed tym dniem nie było tras', 'uwaga'); return; }
  const trasy = zrodlowe.filter(t => t.data === dzien);
  const ile = trasy.length;
  const ktory = dzien === przesunDate(naDzien, -1) ? 'wczorajszego dnia' : 'dnia ' + dzienNaEkranie(dzien);
  if (!await potwierdz('Powtórzyć trasy?',
    `Skopiuję ${ile} ${odmiana(ile, 'trasę', 'trasy', 'tras')} z ${ktory} na ${dzienNaEkranie(naDzien)}: punkty i kolejność, bez potwierdzeń dostaw.`
    + (ileJuzJest ? ` Ten dzień ma już ${ileJuzJest} ${odmiana(ileJuzJest, 'trasę', 'trasy', 'tras')} — kopie dojdą obok.` : ''),
    { tak: 'Skopiuj', nie: 'Anuluj' })) return;
  let zrobione = 0;
  for (const t of trasy) {
    const nowa = await sprobuj(() => zapisBiura('POST', `/api/trasy/${t.id}/kopiuj`, { data: naDzien }, {
      opis: `kopia trasy „${t.nazwa || dzienNaEkranie(t.data)}” na ${dzienNaEkranie(naDzien)}`,
    }));
    if (!nowa) { komunikat(`Skopiowano ${zrobione} z ${ile} tras — reszty nie udało się skopiować`, 'blad'); break; }
    zrobione++;
  }
  if (zrobione === ile) komunikat(`Skopiowano ${zrobione} ${odmiana(zrobione, 'trasę', 'trasy', 'tras')} na ${dzienNaEkranie(naDzien)}`, 'ok');
  pokazEkran('trasy', { data: naDzien });
}

/* ------------------------------------------------------------ widok tygodnia */

const DNI_TYGODNIA = ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'];

/* Poniedziałek tygodnia, w którym leży dzień `iso` (tydzień pn–nd). getDay(): 0 = niedziela. */
function poczatekTygodnia(iso) {
  const d = new Date(iso + 'T12:00:00');
  return przesunDate(iso, -((d.getDay() + 6) % 7));
}

function przelacznikWidokuTras(aktywny) {
  return `<span class="przelacznik-widoku" role="group" aria-label="Widok tras">
      <button type="button" id="t-widok-dzien" ${aktywny === 'dzien' ? 'class="glowny" aria-pressed="true"' : 'aria-pressed="false"'}>Dzień</button>
      <button type="button" id="t-widok-tydzien" ${aktywny === 'tydzien' ? 'class="glowny" aria-pressed="true"' : 'aria-pressed="false"'}>Tydzień</button>
      <button type="button" id="t-widok-lista" ${aktywny === 'lista' ? 'class="glowny" aria-pressed="true"' : 'aria-pressed="false"'}>Lista</button>${
      jestPodgladem() ? '' : `
      <button type="button" id="t-widok-zapisane" ${aktywny === 'zapisane' ? 'class="glowny" aria-pressed="true"' : 'aria-pressed="false"'}>Zapisane trasy</button>
      <button type="button" id="t-widok-kalendarz" ${aktywny === 'kalendarz' ? 'class="glowny" aria-pressed="true"' : 'aria-pressed="false"'}>Kalendarz</button>`}
    </span>`;
}

/* Wybory właściciela 7.12 (T-16, T-17): JEDEN układ paska we wszystkich widokach z datą (Pulpit, Dzień, Tydzień, Kalendarz):
   pole daty → Poprzedni → Dziś (Ten tydzień / Ten miesiąc) → Następny → „+ Nowa trasa” → „Więcej”. Na komputerze „Poprzedni”
   i „Następny” to krótkie strzałki (nazwa w podpowiedzi i dla czytnika ekranu), więc cały pasek mieści się w jednym rzędzie;
   na telefonie zostają trzy równe przyciski ze słowami. Identyfikatory przycisków bez zmian. */
function nawigacjaOkresu(id, okres, srodek, biezacy) {
  return `<span class="nawigacja-dnia nawigacja-krotka">`
    + `<button type="button" class="strzalka" id="${id.wstecz}" aria-label="Poprzedni ${okres}" title="Poprzedni ${okres}">${ikonka('strzalka-lewo')}<span class="napis">Poprzedni</span></button>`
    + `<button type="button" id="${id.srodek}"${biezacy ? ' aria-current="date"' : ''}>${srodek}</button>`
    + `<button type="button" class="strzalka" id="${id.dalej}" aria-label="Następny ${okres}" title="Następny ${okres}"><span class="napis">Następny</span>${ikonka('strzalka-prawo', 16, true)}</button></span>`;
}

/* „Więcej”: rzadziej używane przyciski paska („Powtórz wczoraj”, „Czyszczenie”; na telefonie także „Wczytaj zamówienia”) pod jednym przyciskiem —
   te same przyciski z tymi samymi identyfikatorami i uprawnieniami, jedno kliknięcie dalej. Konto „podgląd” nie ma żadnego
   z nich, więc nie dostaje też pustego „Więcej”. */
function menuWiecejTras(przyciski) {
  // Audyt 22.12 (C1, właściciel: „Wczytaj zamówienia” zostaje w pasku — T-08): przy 821–1439 px widoki „Zapisane trasy”
  // i „Kalendarz” są pozycjami „Więcej” (style.css chowa je wtedy w przełączniku, chyba że są otwarte), żeby pasek się nie
  // zawijał. Pozycja klika ten sam przycisk przełącznika — te same ekrany i uprawnienia. Podgląd nie ma tych widoków.
  const lista = (przyciski || []).filter(Boolean).concat(jestPodgladem() ? [] : [
    `<button type="button" class="wiecej-widok" data-widok-z-wiecej="t-widok-zapisane">${ikonka('zapisane')}Zapisane trasy</button>`,
    `<button type="button" class="wiecej-widok" data-widok-z-wiecej="t-widok-kalendarz">${ikonka('kalendarz')}Kalendarz</button>`]);
  if (!lista.length || jestPodgladem()) return '';
  return `<span class="menu-wiecej"><button type="button" id="t-wiecej" title="Więcej" aria-haspopup="true" aria-expanded="false" aria-controls="t-wiecej-lista"><span class="napis-wiecej">Więcej</span>${ikonka('szewron-dol', 16, true)}</button>
      <span class="menu-wiecej-lista" id="t-wiecej-lista" hidden>${lista.join('')}</span></span>`;
}
function zamknijMenuWiecej(procz) {
  document.querySelectorAll('.menu-wiecej > button[aria-expanded="true"]').forEach(b => {
    if (b === procz) return;
    b.setAttribute('aria-expanded', 'false');
    const lista = b.parentElement.querySelector('.menu-wiecej-lista');
    if (lista) lista.hidden = true;
  });
}
/* Słuchacz „Więcej” — jeden na całą stronę (paski rysują się od nowa): kliknięcie „Więcej” otwiera albo zamyka listę, każde inne
   kliknięcie (także wybór pozycji — jej własna obsługa działa wcześniej) i klawisz Esc ją zamyka. */
document.addEventListener('click', e => {
  const przycisk = e.target.closest && e.target.closest('.menu-wiecej > button[aria-haspopup]');
  zamknijMenuWiecej(przycisk);
  if (!przycisk) return;
  const lista = przycisk.parentElement.querySelector('.menu-wiecej-lista');
  const otworz = lista.hidden;
  lista.hidden = !otworz;
  przycisk.setAttribute('aria-expanded', String(otworz));
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const otwarty = document.querySelector('.menu-wiecej > button[aria-expanded="true"]');
  if (otwarty) { zamknijMenuWiecej(null); otwarty.focus(); }
});
/* T-08 (wybór właściciela 12.12.2026): „Wczytaj zamówienia” stoi w pasku obok „+ Nowa trasa” (dotąd pozycja „Więcej” —
   biuro zaczyna dzień od importu, a było to schowane jedno kliknięcie dalej). Identyfikator #t-import bez zmian. Na telefonie
   pasek zostaje jak był (data, „+ Nowa trasa”, trzy kropki), więc tam import jest dalej pozycją „Więcej” (style.css chowa jedno
   albo drugie). Konto „podgląd” nie importuje — jak dotąd nie dostaje przycisku. */
function przyciskImportuTras() {
  if (jestPodgladem()) return '';
  return `<button type="button" id="t-import" class="import-w-pasku" data-import-tras>${ikonka('raporty')}Wczytaj zamówienia</button>`;
}
function pozycjaImportuWWiecej() {
  return `<button type="button" class="wiecej-import" data-import-tras>${ikonka('raporty')}Wczytaj zamówienia</button>`;
}
/* T-08: pusty dzień ma gotowe przyciski zamiast opisu, gdzie kliknąć. Podgląd niczego nie zakłada — nie dostaje ich. */
function przyciskiPustegoDnia() {
  if (jestPodgladem()) return '';
  return `<div class="przyciski pusto-akcje">
               <button type="button" data-pusty="nowa">+ Nowa trasa</button>
               <button type="button" data-pusty="import">${ikonka('raporty')}Wczytaj zamówienia z Excela</button>
               <button type="button" data-pusty="zapisane">${ikonka('zapisane')}Z zapisanej trasy</button>
             </div>`;
}
function podepnijImportTras(pole) {
  pole.querySelectorAll('[data-import-tras]').forEach(b => b.onclick = () => pokazEkran('import'));
}

function podepnijPrzelacznikWidokuTras(pole, data) {
  pole.querySelector('#t-widok-dzien').onclick = () => { Pamiec.zapisz('widok_tras', 'dzien'); pokazEkran('trasy', { data, widok: 'dzien' }); };
  pole.querySelector('#t-widok-tydzien').onclick = () => { Pamiec.zapisz('widok_tras', 'tydzien'); pokazEkran('trasy', { data, widok: 'tydzien' }); };
  pole.querySelector('#t-widok-lista').onclick = () => { Pamiec.zapisz('widok_tras', 'lista'); pokazEkran('trasy', { data, widok: 'lista' }); };
  // E6: dawne pozycje menu „Zapisane trasy” i „Kalendarz” — te same ekrany, wejście z przełącznika (bez zmiany zapamiętanego widoku).
  const zapisane = pole.querySelector('#t-widok-zapisane'), kalendarz = pole.querySelector('#t-widok-kalendarz');
  if (zapisane) zapisane.onclick = () => pokazEkran('szablony');
  if (kalendarz) kalendarz.onclick = () => pokazEkran('miesiac', { miesiac: String(data).slice(0, 7) });
  pole.querySelectorAll('[data-widok-z-wiecej]').forEach(b => b.onclick = () => {
    const oryginal = pole.querySelector('#' + b.dataset.widokZWiecej);
    if (oryginal) oryginal.click();
  });
}

/* Lista aut do filtra „Auto” w widokach tras (właściciel 2026-11-17). Sam filtr (wybór, „Bez auta”, pamięć osoby) robi wspólny
   blok Filtry niżej (FILTRY_POLA, klucz „filtry-trasy-<id>”); stąd bierze tylko `opcje`: [id, nazwa] wszystkich aktywnych aut
   (gdy API ich nie poda — te, które występują w pobranych trasach). Dawny osobny selektor z kluczem „filtr_auta” zniknął
   (audyt 2026-11-30, martwy kod); klucza nie kasujemy — czytajFiltry dalej bierze z niego podpowiedź dla nowej osoby. */
let _autaDoFiltra = null;   // lista aut z API na czas sesji strony; kasowana po zapisie auta (D5)
async function filtrAutaTras(trasy) {
  let auta = _autaDoFiltra;
  if (!auta) {
    try { auta = await API.get('/api/pojazdy'); _autaDoFiltra = auta; } catch (e) { auta = []; }
  }
  const mapa = new Map();
  (Array.isArray(auta) ? auta : []).forEach(a => { if (a && a.id != null && a.aktywny !== 0 && a.aktywny !== false) mapa.set(String(a.id), a.nazwa || a.rejestracja || ('Auto ' + a.id)); });
  trasy.forEach(t => { if (t.pojazd && !mapa.has(String(t.pojazd))) mapa.set(String(t.pojazd), t.pojazd_nazwa || ('Auto ' + t.pojazd)); });
  const opcje = [...mapa.entries()].sort((a, b) => {
    const m = n => { const i = KOLEJNOSC_AUT.indexOf(String(n).trim().toLowerCase()); return i < 0 ? 100 : i; };
    return m(a[1]) - m(b[1]) || a[1].localeCompare(b[1], 'pl');
  });
  return { opcje };
}

/* ---------------------------------------------------------------- filtry list
   (właściciel 2026-11-17: więcej filtrowania i sortowania na listach tras, Zapisanych tras i Zaległych dostaw)

   Jeden zwijany blok „Filtry” nad listą: sortowanie (jak dotąd / najnowsze → najstarsze / najstarsze → najnowsze),
   zakres dat od–do, status, kierowca, auto, miejsce wyjazdu, „Wyczyść filtry” i licznik „N z M”. Filtruje po stronie
   przeglądarki to, co już pobrano — endpointy się nie zmieniają.

   Wybór pamiętany OSOBNO DLA KAŻDEJ OSOBY na tym urządzeniu: Pamiec z przedrostkiem gk-trasy., NOWE klucze
   „filtry-<lista>-<id osoby>” (lista: trasy, szablony, zalegle), wartość = JSON z samymi tekstami. Stary klucz
   „filtr_auta” zostaje nietknięty (jego wybór tylko podpowiada auto, dopóki osoba nie ma własnego zapisu). */
const FILTRY_POLA = ['sort', 'od', 'do', 'status', 'kierowca', 'auto', 'miejsce'];
const FILTRY_STATUSY = {
  trasy: [['planowana', 'planowana'], ['w_toku', 'w toku'], ['zakonczona', 'zakończona'], ['odwolana', 'odwołana'],
          ['do_zatwierdzenia', 'z dostawami do zatwierdzenia']],
  zalegle: [['oczekuje', 'oczekuje (nie zamknięta)'], ['nieudane', 'nieudana'], ['do_zatwierdzenia', 'do zatwierdzenia']],
};
const FILTRY_ETYKIETY = { sort: 'Sortowanie', od: 'Od', do: 'Do', status: 'Status', kierowca: 'Kierowca', auto: 'Auto',
  miejsce: 'Miejsce' };          // „Miejsce” (decyzja 8.12, E5): krótszy podpis — Lista mieści filtry w jednym rzędzie na 1366 px
const FILTRY_SORTOWANIA = { nowe: 'Najnowsze → najstarsze', stare: 'Najstarsze → najnowsze' };

function kluczFiltrow(lista) {
  return 'filtry-' + lista + '-' + (stan.uz && stan.uz.id != null ? stan.uz.id : 'x');
}

/* Wybór właściciela 7.12 (T-02): zakresu dat widoku Lista NIE pamiętamy między wejściami do programu. Daty „Od dnia / Do dnia”
   ustawione wczoraj zostawały w pamięci przeglądarki, „Wyczyść filtry” w widoku Dzień ich nie zerowało (tam tych pól nie ma)
   i następnego dnia Lista pokazywała tylko stare trasy. Teraz zakres żyje tylko w pamięci tej karty przeglądarki: zostaje
   przy przechodzeniu między ekranami, znika po odświeżeniu strony, wylogowaniu i o północy. Klucz „filtry-trasy-<id>” i jego
   format bez zmian — po prostu nie wpisujemy do niego „od” / „do”, a stary zapis z datami jest przy odczycie pomijany
   (status, kierowca, auto, miejsce i sortowanie są pamiętane jak dotąd). Zaległe dostawy i Zapisane trasy — bez zmian. */
let zakresDatListy = null;   // { osoba, dzien, od, do }
function zakresDatTejWizyty() {
  const z = zakresDatListy;
  const osoba = stan.uz && stan.uz.id != null ? stan.uz.id : 'x';
  if (!z || z.osoba !== osoba || z.dzien !== dzisiaj()) return { od: '', do: '' };
  return { od: z.od, do: z.do };
}
function zapamietajZakresDat(f) {
  zakresDatListy = (f.od || f.do)
    ? { osoba: stan.uz && stan.uz.id != null ? stan.uz.id : 'x', dzien: dzisiaj(), od: f.od || '', do: f.do || '' } : null;
}

/* Zapisany stan filtrów tej osoby; uszkodzony albo obcy zapis = pusty (nic się nie psuje). */
function czytajFiltry(lista) {
  const f = { sort: '', od: '', do: '', status: '', kierowca: '', auto: '', miejsce: '', otwarte: '' };
  const surowy = Pamiec.czytaj(kluczFiltrow(lista));
  try {
    const z = JSON.parse(surowy || '{}');
    if (z && typeof z === 'object') {
      Object.keys(f).forEach(k => { if (typeof z[k] === 'string') f[k] = z[k]; });
    }
  } catch (e) { /* uszkodzony zapis — jak pusty */ }
  if (lista === 'trasy') Object.assign(f, zakresDatTejWizyty());      // T-02: daty z zapisu pomijamy, liczy się tylko ta wizyta
  ['od', 'do'].forEach(k => { if (!/^\d{4}-\d{2}-\d{2}$/.test(f[k])) f[k] = ''; });
  if (f.sort !== 'nowe' && f.sort !== 'stare') f.sort = '';
  if (f.otwarte !== '1' && f.otwarte !== '0') f.otwarte = '';
  // Osoba bez własnego zapisu dostaje auto z dawnego wyboru urządzenia (klucz „filtr_auta”, tylko do odczytu).
  if (lista === 'trasy' && !surowy) f.auto = String(Pamiec.czytaj('filtr_auta') || '');
  return f;
}

function zapiszFiltry(lista, f) {
  const z = { v: 1 };
  const bezDat = lista === 'trasy';                 // T-02: zakres dat tras tylko w pamięci tej wizyty
  if (bezDat) zapamietajZakresDat(f);
  FILTRY_POLA.concat(['otwarte']).forEach(k => { if (f[k] && !(bezDat && (k === 'od' || k === 'do'))) z[k] = f[k]; });
  Pamiec.zapisz(kluczFiltrow(lista), JSON.stringify(z));   // zawsze zapis (nawet pusty), bo brak klucza = „nowa osoba”
}

/* Które z pól filtra są włączone na tej liście (pola, których lista nie ma, są ignorowane, choćby były zapisane). */
function aktywneFiltry(f, pola) {
  return pola.filter(k => f[k]);
}

/* Czyste filtrowanie i sortowanie. `a` mówi, jak z elementu listy wziąć pola:
   data(x) → „RRRR-MM-DD”, status(x) → tablica kluczy, kierowca(x), auto(x), miejsce(x) → id albo null, id(x). */
function zastosujFiltry(lista, f, pola, a) {
  const ma = k => pola.indexOf(k) >= 0 && f[k];
  const rowne = (wybor, wartosc) => wybor === '-'
    ? (wartosc == null || wartosc === '') : String(wartosc == null ? '' : wartosc) === wybor;
  let wynik = lista.filter(x => {
    if (ma('od') || ma('do')) {
      const d = String(a.data(x) || '').slice(0, 10);
      if (ma('od') && (!d || d < f.od)) return false;
      if (ma('do') && (!d || d > f.do)) return false;
    }
    if (ma('status') && (a.status(x) || []).indexOf(f.status) < 0) return false;
    if (ma('kierowca') && !rowne(f.kierowca, a.kierowca(x))) return false;
    if (ma('auto') && !rowne(f.auto, a.auto(x))) return false;
    if (ma('miejsce') && !rowne(f.miejsce, a.miejsce(x))) return false;
    return true;
  });
  // Właściciel 2026-11-19: listy rekordów domyślnie od najnowszych — „Domyślnie” (pusta wartość) bierze kierunek z
  // a.sortDomyslny ('nowe' dla tras i zaległych dostaw); lista bez niego (Zapisane: nazwa A–Z) zostaje w swojej kolejności.
  const kierunekSortu = pola.indexOf('sort') >= 0 ? (f.sort || a.sortDomyslny || '') : '';
  if (kierunekSortu) {
    const kierunek = kierunekSortu === 'nowe' ? -1 : 1;
    const klucz = x => [String(a.data(x) || '').slice(0, 10), Number(a.id(x)) || 0];
    wynik = wynik.map((x, i) => [x, i]).sort((p, q) => {
      const [d1, i1] = klucz(p[0]), [d2, i2] = klucz(q[0]);
      return (d1 < d2 ? -1 : d1 > d2 ? 1 : 0) * kierunek || (i1 - i2) * kierunek || (p[1] - q[1]);
    }).map(p => p[0]);
  }
  return wynik;
}

/* Opcje list wyboru: [[id, nazwa]]; osoby i auta, które są na liście, a nie ma ich w wykazie (np. wyłączone konto), też. */
function opcjeFiltra(wykaz, elementy, idDe, nazwaDe) {
  const mapa = new Map();
  (wykaz || []).forEach(o => { if (o && o.id != null) mapa.set(String(o.id), o.nazwa || o.imie || ('Nr ' + o.id)); });
  (elementy || []).forEach(x => {
    const id = idDe(x);
    if (id != null && id !== '' && !mapa.has(String(id))) mapa.set(String(id), nazwaDe(x) || ('Nr ' + id));
  });
  return [...mapa.entries()].sort((p, q) => String(p[1]).localeCompare(String(q[1]), 'pl'));
}

/* Blok „Filtry” NA WIERZCHU listy (właściciel 2026-11-18: filtrowanie i sortowanie mają być od razu widoczne, nie
   schowane w rozwijanym bloku). Górny wiersz: licznik „N z M”, plakietka liczby włączonych filtrów, krótkie podsumowanie
   i „Wyczyść filtry”; pod nim pola. Na komputerze pola układają się zwarcie w wierszach, na telefonie — w jednym,
   poziomo przewijanym rzędzie tuż nad listą. Logika, domyślne wartości i pamięć filtrów bez zmian.
   def: { lista, pola, statusy, kierowcy, auta, miejsca, sortOpis (co znaczy „Domyślnie” — idzie do podpowiedzi pola) }. */
function htmlFiltrow(f, def, ile, razem) {
  const aktywne = aktywneFiltry(f, def.pola);
  const nazwaOpcji = (opcje, id) => { const o = (opcje || []).find(p => String(p[0]) === String(id)); return o ? o[1] : String(id); };
  const opis = k => {
    if (k === 'sort') return FILTRY_SORTOWANIA[f.sort].toLowerCase();
    if (k === 'od' || k === 'do') return dzienNaEkranie(f[k]);
    if (k === 'status') return nazwaOpcji(def.statusy, f.status);
    if (k === 'kierowca') return f.kierowca === '-' ? 'bez kierowcy' : nazwaOpcji(def.kierowcy, f.kierowca);
    if (k === 'auto') return f.auto === '-' ? 'bez auta' : nazwaOpcji(def.auta, f.auto);
    return f.miejsce === '-' ? 'domyślne miejsce' : nazwaOpcji(def.miejsca, f.miejsce);
  };
  const podsumowanie = aktywne.length
    ? aktywne.map(k => `${FILTRY_ETYKIETY[k]}: ${escHtml(opis(k))}`).join(' · ') : 'bez filtrów';
  const wybor = (k, opcje, wszystkie, specjalna) => def.pola.indexOf(k) < 0 ? '' :
    `<label${f[k] ? ' class="filtr-aktywny"' : ''}>${FILTRY_ETYKIETY[k]}<select data-filtr="${k}">
        <option value="">${escHtml(wszystkie)}</option>
        ${opcje.map(([id, nazwa]) => `<option value="${escHtml(id)}"${String(id) === f[k] ? ' selected' : ''}>${escHtml(nazwa)}</option>`).join('')}
        ${specjalna ? `<option value="-"${f[k] === '-' ? ' selected' : ''}>${escHtml(specjalna)}</option>` : ''}
      </select></label>`;
  return `<div class="filtry-listy${aktywne.length ? ' aktywne' : ''}" data-filtry-lista="${def.lista}" role="group" aria-label="Filtry i sortowanie">
      <div class="filtry-gora">
        <span class="filtry-licznik" title="Tyle pozycji pasuje do filtrów">${ile} z ${razem}</span>
        ${aktywne.length ? `<span class="filtry-plakietka" title="Włączone filtry">${aktywne.length} ${odmiana(aktywne.length, 'filtr', 'filtry', 'filtrów')}</span>` : ''}
        <span class="slaby filtry-podsumowanie">${podsumowanie}</span>
        ${def.uwaga ? `<span class="male slaby filtry-uwaga">${escHtml(def.uwaga)}</span>` : ''}
        <button type="button" class="maly filtry-wyczysc" data-filtr-wyczysc${aktywne.length ? '' : ' disabled'}>Wyczyść filtry</button>
      </div>
      <div class="filtry-pasek">
        <label${f.sort ? ' class="filtr-aktywny"' : ''}>${FILTRY_ETYKIETY.sort}<select data-filtr="sort"${def.sortOpis ? ` title="Domyślnie: ${escHtml(def.sortOpis)}"` : ''}>
          <option value="">Domyślnie</option>
          <option value="nowe"${f.sort === 'nowe' ? ' selected' : ''}>${FILTRY_SORTOWANIA.nowe}</option>
          <option value="stare"${f.sort === 'stare' ? ' selected' : ''}>${FILTRY_SORTOWANIA.stare}</option>
        </select></label>
        ${def.pola.indexOf('od') < 0 ? '' : `<label${f.od ? ' class="filtr-aktywny"' : ''}>${def.etykietaOd || 'Od'}<input type="date" data-filtr="od" value="${escHtml(f.od)}"></label>
        <label${f.do ? ' class="filtr-aktywny"' : ''}>${def.etykietaDo || 'Do'}<input type="date" data-filtr="do" value="${escHtml(f.do)}"></label>`}
        ${wybor('status', def.statusy || [], 'Wszystkie')}
        ${wybor('kierowca', def.kierowcy || [], 'Wszyscy', 'Bez kierowcy')}
        ${wybor('auto', def.auta || [], 'Wszystkie auta', 'Bez auta')}
        ${wybor('miejsce', def.miejsca || [], 'Wszystkie miejsca', 'Domyślne miejsce')}
      </div>
    </div>`;
}

/* Podpięcie bloku: zmiana pola zapisuje wybór tej osoby i woła `przerysuj` (ekran rysuje listę od nowa).
   „Wyczyść filtry” zeruje tylko pola, które ta lista ma. Przewinięcie poziomego rzędu na telefonie zostaje przy
   przerysowaniu (zapamiętane w `przesuniecieFiltrow`), żeby wybór kolejnego pola nie cofał rzędu na początek. */
let przesuniecieFiltrow = 0;
function podepnijFiltry(pole, lista, f, def, przerysuj) {
  const blok = pole.querySelector('.filtry-listy');
  if (blok) {
    const pasek = blok.querySelector('.filtry-pasek');
    if (pasek) {
      pasek.scrollLeft = przesuniecieFiltrow;
      pasek.addEventListener('scroll', () => { przesuniecieFiltrow = pasek.scrollLeft; }, { passive: true });
    }
    blok.querySelectorAll('[data-filtr]').forEach(el => el.onchange = () => {
      f[el.dataset.filtr] = el.value;
      if ((el.dataset.filtr === 'od' || el.dataset.filtr === 'do') && f.od && f.do && f.od > f.do) {
        // Zakres od–do nie może się odwrócić: drugi koniec przesuwa się do właśnie wybranego dnia.
        if (el.dataset.filtr === 'od') f.do = f.od; else f.od = f.do;
      }
      zapiszFiltry(lista, f); przerysuj();
    });
  }
  pole.querySelectorAll('[data-filtr-wyczysc]').forEach(b => b.onclick = () => {
    def.pola.forEach(k => { f[k] = ''; });
    zapiszFiltry(lista, f); przerysuj();
  });
}

/* „Nic nie pasuje” z przyciskiem — wspólne dla trzech list. */
function pustoPoFiltrach(co) {
  return `<div class="karta"><div class="pusto">${co} nie pasuje do wybranych filtrów.
      <div style="margin-top:8px"><button type="button" class="maly" data-filtr-wyczysc>Wyczyść filtry</button></div></div></div>`;
}

/* Filtry listy tras (widoki Dzień, Tydzień i Lista). Pola trasy w tej liście: data, status (+ „z dostawami do
   zatwierdzenia”), kierowca (id), auto (pojazd), miejsce wyjazdu (baza = id miejsca, puste = baza domyślna). */
const AKCESORIA_TRAS = {
  data: t => t.data, id: t => t.id, sortDomyslny: 'nowe',      // „Domyślnie”: dzień malejąco, w dniu najpóźniej utworzone
  status: t => [t.status].concat(t.ile_do_przyjecia > 0 ? ['do_zatwierdzenia'] : []),
  kierowca: t => t.kierowca, auto: t => t.pojazd, miejsce: t => t.baza,
};

/* Odwołane trasy zostają na końcu (wyszarzone, jak dotąd) — także po zmianie sortowania. */
function odwolaneNaKoniec(lista) {
  return lista.filter(t => t.status !== 'odwolana').concat(lista.filter(t => t.status === 'odwolana'));
}

function defFiltrowTras(widok, trasy, kierowcy, filtrAuta) {
  const miejsca = (stan.lokalizacje || []).map(l => [String(l.id), l.nazwa]);
  const pola = ['sort', 'status', 'kierowca', 'auto'];
  if (widok === 'lista') pola.push('od', 'do');
  if (miejsca.length) pola.push('miejsce');
  return {
    lista: 'trasy', pola, statusy: FILTRY_STATUSY.trasy,
    kierowcy: opcjeFiltra((kierowcy || []).map(k => ({ id: k.id, nazwa: k.imie })), trasy, t => t.kierowca, t => t.kierowca_imie),
    auta: filtrAuta.opcje, miejsca,
    etykietaOd: 'Od dnia', etykietaDo: 'Do dnia', sortOpis: 'najnowsze pierwsze',
  };
}

/* Jedno zdanie o zakresie dat widoku Lista (T-23): dawniej to samo mówiły dwa miejsca — uwaga w pasku filtrów i wiersz pod nim. */
function opisZakresuListy(od, doDnia, wybraneDaty, przyciete) {
  return `Trasy od ${dzienNaEkranie(od)} do ${dzienNaEkranie(doDnia)}`
    + (wybraneDaty ? '' : ' — bez wybranych dat: 30 dni wstecz i 14 dni do przodu')
    + (przyciete ? ' (najwyżej 366 dni)' : '');
}

/* Widok „Lista”: trasy z zakresu dat jedna pod drugą, z dniami jako nagłówkami (domyślnie najnowszy dzień na górze). */
async function rysujListeTras(pole, data, kierowcy) {
  const f = czytajFiltry('trasy');
  const dzis = dzisiaj();
  let od = f.od || przesunDate(dzis, -30);
  let doDnia = f.do || przesunDate(dzis, 14);
  if (od > doDnia) { if (f.od) doDnia = od; else od = przesunDate(doDnia, -30); }
  const MAKS_DNI = 366;
  const dni = Math.round((new Date(doDnia + 'T12:00:00') - new Date(od + 'T12:00:00')) / 86400000);
  if (dni > MAKS_DNI) od = przesunDate(doDnia, -MAKS_DNI);
  const nr = numerRysowaniaEkranu;     // 18.12: jak w EKRANY.trasy — starsze rysowanie nie nadpisuje nowszego
  // Odwołane też (jak w widoku dnia); zakres dat po stronie serwera, reszta filtrów w przeglądarce.
  const trasy = await API.get(`/api/trasy?odwolane=1&od=${od}&do=${doDnia}`);
  const filtr = await filtrAutaTras(trasy);
  if (nr !== numerRysowaniaEkranu) return;
  const def = defFiltrowTras('lista', trasy, kierowcy, filtr);
  const widoczne = zastosujFiltry(trasy, f, def.pola, AKCESORIA_TRAS);
  const wg = {};
  widoczne.forEach(t => { (wg[t.data] = wg[t.data] || []).push(t); });
  const dniZTrasami = Object.keys(wg).sort();
  if (f.sort !== 'stare') dniZTrasami.reverse();                 // domyślnie i „najnowsze”: od najnowszego dnia
  const bezFiltrow = !aktywneFiltry(f, def.pola).length;
  pole.innerHTML = `
    <div class="pasek-narzedzi">
      ${przelacznikWidokuTras('lista')}
      <button type="button" class="glowny" id="t-nowa">+ Nowa trasa</button>
      ${przyciskImportuTras()}
      ${menuPobierzTras(od, doDnia)}
      ${menuWiecejTras([pozycjaPobierzWWiecej(), pozycjaImportuWWiecej(), przyciskCzyszczeniaTras()])}
    </div>
    ${htmlFiltrow(f, def, widoczne.length, trasy.length)}
    <div class="male slaby" id="t-zakres-listy" style="margin-bottom:10px">${escHtml(opisZakresuListy(od, doDnia, !!(f.od || f.do), dni > MAKS_DNI))}</div>
    ${dniZTrasami.length ? dniZTrasami.map(dz => {
      const lista = odwolaneNaKoniec(wg[dz]);
      const nr = (new Date(dz + 'T12:00:00').getDay() + 6) % 7;
      return `<section class="dzien-tygodnia${dz === dzis ? ' dzisiaj' : ''}" aria-label="${DNI_TYGODNIA[nr]} ${dzienNaEkranie(dz)}">
          <div class="dzien-tygodnia-gora">
            <span class="dzien-tygodnia-nazwa"><b>${DNI_TYGODNIA[nr]}</b> ${dzienNaEkranie(dz)}${dz === dzis ? ' <span class="plakietka p-w_toku">dziś</span>' : ''}</span>
            <span class="male slaby dzien-tygodnia-podsumowanie">${podsumowanieDnia(lista)}</span>
          </div>
          ${kartyTrasWgAuta(lista)}
        </section>`;
    }).join('')
      : (!bezFiltrow && trasy.length ? pustoPoFiltrach('Żadna trasa')
        : `<div class="karta"><div class="pusto"><span class="duza-ikona">${GKIkony.html('mapa', 38)}</span>
             W tym okresie nie ma tras.</div></div>`)}`;
  podepnijPrzelacznikWidokuTras(pole, data);
  podepnijFiltry(pole, 'trasy', f, def, () => pokazEkran('trasy', { data, widok: 'lista' }));
  pole.querySelector('#t-nowa').onclick = () => nowaTrasa(data);
  podepnijImportTras(pole);
  podepnijCzyszczenieTras(pole);
  podepnijPobieranieTras(pole);
  pole.querySelectorAll('[data-trasa]').forEach(b =>
    b.onclick = () => pokazEkran('trasa', { id: Number(b.dataset.trasa) }));
}

/* Podsumowanie dnia: ile tras, ile punktów dostarczonych z wszystkich i ile czeka na zatwierdzenie. */
function podsumowanieDnia(trasy) {
  const czynne = trasy.filter(t => t.status !== 'odwolana');
  if (!czynne.length) return 'brak tras';
  const ile = czynne.reduce((s, t) => s + t.ile, 0);
  const ok = czynne.reduce((s, t) => s + t.ile_ok, 0);
  const doPrzyjecia = czynne.reduce((s, t) => s + (t.ile_do_przyjecia || 0), 0);
  // „0 z 1 punktu” (dopełniacz jak w karcie trasy i na Pulpicie) — było „0 z 1 punktów” (audyt 7/8.12).
  return `${czynne.length} ${odmiana(czynne.length, 'trasa', 'trasy', 'tras')} · ${ok} z ${ile} ${odmiana(ile, 'punktu', 'punktów', 'punktów')} dostarczone`
    + (doPrzyjecia ? ` · <span class="plakietka p-uwaga">${ikonka('klepsydra')}${doPrzyjecia} do zatwierdzenia</span>` : '');
}

/* Widok „Tydzień” w kolumnach (właściciel 2026-12-02, wzór: kalendarz zadań ze zrzutu): dni obok siebie, nagłówek
   „30 listopada – 4 grudnia 2026” ze strzałkami i „Dziś”, dzisiejsza kolumna obramowana pomarańczowo, „Brak tras” w pustym
   dniu. Decyzje: Pn–Pt, a sobota i niedziela tylko w tygodniu, w którym mają trasę; jedna karta = jedna trasa z klientami
   w kolejności jazdy; pasek z lewej = stan trasy; na telefonie (≤ 820 px) dni dalej jeden pod drugim, karty te same. */
const MIESIACE_DOPELNIACZ = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września',
  'października', 'listopada', 'grudnia'];
const KLIENCI_NA_KARCIE = 3;              // dłuższa lista: pierwszych 3 i „+ jeszcze N” (zwarte kolumny)

/* Dni-kolumny tygodnia od `pon`: zawsze pn–pt, sobota/niedziela tylko gdy w tym dniu jest jakakolwiek trasa (`daty` —
   daty WSZYSTKICH pobranych tras, nie tylko widocznych po filtrach, żeby kolumny nie skakały przy filtrowaniu) albo gdy
   to dzień wybrany w kalendarzu lub dzisiejszy (`zawsze`) — wtedy widać go i można na nim dodać pierwszą trasę. */
function dniKolumnTygodnia(pon, daty, zawsze) {
  const sa = new Set((daty || []).concat(zawsze || []));
  return Array.from({ length: 7 }, (_, i) => przesunDate(pon, i)).filter((d, i) => i < 5 || sa.has(d));
}

/* „30 listopada – 4 grudnia 2026”, „7 – 11 grudnia 2026”, „29 grudnia 2025 – 2 stycznia 2026”. */
function zakresTygodniaSlownie(od, doDnia) {
  const [r1, m1, d1] = od.split('-').map(Number);
  const [r2, m2, d2] = doDnia.split('-').map(Number);
  const koniec = `${d2} ${MIESIACE_DOPELNIACZ[m2 - 1]} ${r2}`;
  if (r1 !== r2) return `${d1} ${MIESIACE_DOPELNIACZ[m1 - 1]} ${r1} – ${koniec}`;
  if (m1 !== m2) return `${d1} ${MIESIACE_DOPELNIACZ[m1 - 1]} – ${koniec}`;
  return `${d1} – ${koniec}`;
}

/* Stan trasy do koloru paska karty: odwolana | problem (są nieudane albo minął dzień, a punkty nie są zamknięte) |
   zakonczona | w_drodze | zaplanowana. */
function stanKartyTrasy(t, dzis) {
  if (t.status === 'odwolana') return 'odwolana';
  const zamkniete = (t.ile_ok || 0) + (t.ile_nie || 0);
  if ((t.ile_nie || 0) > 0 || (t.data < dzis && t.status !== 'zakonczona' && zamkniete < (t.ile || 0))) return 'problem';
  if (t.status === 'zakonczona') return 'zakonczona';
  if (t.status === 'w_toku') return 'w_drodze';
  return 'zaplanowana';
}

/* Karta trasy w kolumnie dnia — ZWARTA (właściciel 2.12: „czytelność, nie zawalić pulpitu natłokiem informacji”; przy ~5 trasach
   dziennie po 6–12 klientów pierwsza wersja dawała kolumny po 1600 px). Wiersz 1: kto jedzie (albo nazwa trasy). Wiersz 2:
   wyjazd · auto. Potem najwyżej 3 klientów (każdy w jednej linii, pełna nazwa w podpowiedzi) i „+ jeszcze N”:
     - trasa jeszcze nie ruszyła — klienci w kolejności jazdy,
     - trasa w trakcie albo zamknięta — tylko klienci NIEDOSTARCZENI (✗ nieudane, • do dowiezienia); dostarczonych nie powtarzamy,
     - zakończona bez problemów — bez listy (wystarczy „9 z 9”).
   Stopka: stan słowem (kolor paska nie jest jedynym znakiem) · „12 punktów” przed wyjazdem, potem „3 z 12”, nieudane; „do zatwierdzenia” i uwagi tylko gdy są. */
function kartaTrasyTydzien(t, dzis) {
  const stanK = stanKartyTrasy(t, dzis);
  // Trasa bez kierowcy — ten sam wzór co w Dniu i na Liście (decyzja 8.12, B5): nazwa trasy albo „Trasa <data>”, pod nią „bez kierowcy”.
  // 14.12.2026: na początku numer trasy (plakietka „Nr 413”), obok nazwa trasy albo kierowca; data stoi w nagłówku kolumny.
  const tytul = t.nazwa || t.kierowca_imie || '';
  const wszyscy = t.klienci || [];
  const ruszyla = wszyscy.some(k => k.status !== 'oczekuje');
  const klienci = stanK === 'zakonczona' ? [] : ruszyla ? wszyscy.filter(k => k.status !== 'dostarczone') : wszyscy;
  // role="img" + aria-label: czytnik ekranu też powie, który klient nieudany (sam kolor ikony by tego nie przekazał).
  const znak = s => s === 'nieudane' ? `<span class="kt-znak kt-nie" role="img" aria-label="nieudane" title="nieudane">${GKIkony.html('zamknij', 16)}</span>`
    : s === 'dostarczone' ? `<span class="kt-znak kt-ok" role="img" aria-label="dostarczone" title="dostarczone">${GKIkony.html('haczyk', 16)}</span>`
      : '<span class="kt-znak kt-czeka" aria-hidden="true"></span>';
  const wiersz = k => `<span class="kt-klient" title="${escHtml(k.nazwa)}">${znak(k.status)}<span class="kt-nazwa">${escHtml(k.nazwa)}</span></span>`;
  // Długa trasa („+ jeszcze N”, właściciel 2.12): 1. klik rozwija WSZYSTKICH klientów w kolejności jazdy ze stanem
  // (✓ ✗ •) i pokazuje pod kartą „Otwórz trasę” / „Zwiń”; kolejny klik w kartę ją zwija. Krótkie otwierają się od razu.
  const dluga = klienci.length > KLIENCI_NA_KARCIE;
  const meta = [t.wyjazd_o ? escHtml(t.wyjazd_o) : '', escHtml(dzienNaEkranie(t.data)),   // §1d.9: pogrubione tylko kierowca i auto
    `<b>${escHtml(t.kierowca_imie || 'bez kierowcy')}</b>`, `<b>${escHtml(t.pojazd_nazwa || 'bez auta')}</b>`].filter(Boolean).join(' · ');
  const slowo = etykietaStatusuTrasy(t.status);
  const karta = `<button type="button" class="karta-tygodnia kt-${stanK}" data-trasa="${t.id}"${dluga ? ' data-rozwin aria-expanded="false"' : ''}>
      <span class="kt-tytul nazwa-trasy">${plakietkaNrTrasy(t)}${tytul ? `<span>${escHtml(tytul)}</span>` : ''}</span>
      <span class="kt-wiersz"><span>${meta}</span></span>
      ${klienci.length ? `<span class="kt-klienci kt-krotka">${klienci.slice(0, KLIENCI_NA_KARCIE).map(wiersz).join('')}${
        dluga ? `<span class="kt-wiecej">+ jeszcze ${klienci.length - KLIENCI_NA_KARCIE}${ikonka('szewron-dol', 14, true)}</span>` : ''}</span>`
        : ''}${   /* pusta trasa: bez osobnego „bez punktów” — stopka i tak mówi „0 punktów” (audyt 7/8.12: ta sama informacja dwa razy) */
        dluga ? `<span class="kt-klienci kt-pelna">${wszyscy.map(wiersz).join('')}</span>` : ''}
      <span class="kt-stopka"><span>${escHtml(slowo.charAt(0).toUpperCase() + slowo.slice(1))} · ${(t.ile_ok || 0) + (t.ile_nie || 0)
        ? `${t.ile_ok || 0} z ${t.ile || 0}` : `${t.ile || 0} ${odmiana(t.ile || 0, 'punkt', 'punkty', 'punktów')}`}${
        t.ile_nie ? `, <b class="kt-nie-tekst">${t.ile_nie} ${odmiana(t.ile_nie, 'nieudana', 'nieudane', 'nieudanych')}</b>` : ''}</span>${
        t.ile_do_przyjecia ? `<span class="plakietka p-uwaga kt-uwaga">${ikonka('klepsydra', 16)}${t.ile_do_przyjecia} do zatwierdzenia</span>` : ''}${
        t.ile_uwag ? `<b class="kt-uwaga">${ikonka('ostrzezenie', 16)}uwagi: ${t.ile_uwag}</b>` : ''}${plakietkaZaladowane(t, 'krotko')}</span>
    </button>`;
  if (!dluga) return karta;
  return `<div class="kt-opak">${karta}
      <div class="kt-akcje"><button type="button" class="maly" data-trasa="${t.id}">Otwórz trasę</button><button type="button" class="maly" data-zwin>Zwiń</button></div>
    </div>`;
}

/* W kolumnie listy „Kierowca” i „Auto” (przydział jednym wyborem) dostaje tylko trasa, której czegoś brakuje — inaczej
   każda karta miałaby pod sobą dwie listy i kolumny robiłyby się dwa razy dłuższe. Zmiana kierowcy lub auta trasy, która
   je już ma: widok Dzień albo karta trasy (bez zmian). */
function kartaWKolumnieDnia(t, dzis) {
  const karta = kartaTrasyTydzien(t, dzis);
  return (!t.kierowca || !t.pojazd) ? kartaTrasyZPrzydzialem(t, karta) : karta;
}

/* Pusta kolumna dnia (T-05): „Brak tras” tylko wtedy, gdy tras naprawdę nie ma; gdy ukryły je filtry — mówimy to wprost. */
function napisPustegoDnia(saTrasyPrzedFiltrami) {
  return saTrasyPrzedFiltrami ? 'Filtry ukrywają trasy tego dnia' : 'Brak tras';
}

async function rysujTydzienTras(pole, data, kierowcy) {
  const pon = poczatekTygodnia(data);
  const niedz = przesunDate(pon, 6);
  const nr = numerRysowaniaEkranu;     // 18.12: jak w EKRANY.trasy — szybka zmiana tygodnia nie zostawia starszego tygodnia
  // Biuro widzi też odwołane (na końcu dnia, wyszarzone) — jak w widoku dnia. klienci=1: nazwy klientów na kartach.
  const trasy = await API.get(`/api/trasy?odwolane=1&od=${pon}&do=${niedz}&klienci=1`);
  trasy.sort((a, b) => (a.status === 'odwolana') - (b.status === 'odwolana') || a.id - b.id);
  const filtr = await filtrAutaTras(trasy);
  if (nr !== numerRysowaniaEkranu) return;
  const f = czytajFiltry('trasy');
  const def = defFiltrowTras('tydzien', trasy, kierowcy, filtr);
  const widoczne = zastosujFiltry(trasy, f, def.pola, AKCESORIA_TRAS);
  const wg = {};
  widoczne.forEach(t => { (wg[t.data] = wg[t.data] || []).push(t); });
  // W dniu: trasy po autach (kolejność aut jak w widoku dnia), odwołane na końcu.
  Object.keys(wg).forEach(d => { wg[d] = odwolaneNaKoniec(grupyTrasWgAuta(wg[d]).flatMap(g => g.trasy)); });
  const dzis = dzisiaj();
  const dni = dniKolumnTygodnia(pon, trasy.map(t => t.data), [data, dzis]);
  const nrDnia = dz => (new Date(dz + 'T12:00:00').getDay() + 6) % 7;
  const nazwaDnia = dz => DNI_TYGODNIA[nrDnia(dz)].charAt(0).toUpperCase() + DNI_TYGODNIA[nrDnia(dz)].slice(1);
  const dniZTrasami = new Set(trasy.map(t => t.data));          // przed filtrami — żeby odróżnić „nie ma tras” od „filtry ukryły”
  pole.innerHTML = `
    <div class="pasek-narzedzi pasek-dnia">
      ${przelacznikWidokuTras('tydzien')}
      <label class="pole-dnia">Dzień w tygodniu<input type="date" id="t-data" value="${data}"></label>
      ${nawigacjaOkresu({ wstecz: 't-wczoraj', srodek: 't-ten-tydzien', dalej: 't-jutro' }, 'tydzień', 'Ten tydzień', dni.includes(dzis))}
      <button type="button" class="glowny" id="t-nowa">+ Nowa trasa</button>
      ${przyciskImportuTras()}
      ${menuPobierzTras(pon, niedz)}
      ${menuWiecejTras([pozycjaPobierzWWiecej(), pozycjaImportuWWiecej(), przyciskCzyszczeniaTras()])}
    </div>
    ${htmlFiltrow(f, def, widoczne.length, trasy.length)}
    <div class="tydzien-nawigacja">
      <h2 class="tydzien-zakres">${zakresTygodniaSlownie(dni[0], dni[dni.length - 1])}</h2>
    </div>
    <div class="tydzien-kolumny" style="--dni:${dni.length}">
    ${dni.map(dz => {
      const lista = wg[dz] || [];
      const ile = lista.filter(t => t.status !== 'odwolana').length;
      return `<section class="kolumna-dnia${dz === dzis ? ' dzisiaj' : ''}" data-dzien="${dz}" aria-label="${DNI_TYGODNIA[nrDnia(dz)]} ${dzienNaEkranie(dz)}">
          <div class="kolumna-dnia-gora" title="${escHtml(podsumowanieDnia(lista).replace(/<[^>]*>/g, ''))}">
            <b>${nazwaDnia(dz)}</b>
            <span class="kolumna-dnia-data">${dzienNaEkranie(dz)}${ile ? ' · ' + ile : ''}</span>
          </div>
          <div class="kolumna-dnia-karty">
            ${lista.length ? lista.map(t => kartaWKolumnieDnia(t, dzis)).join('')
              : `<div class="kolumna-dnia-pusto">${escHtml(napisPustegoDnia(dniZTrasami.has(dz)))}</div>`}
            <button type="button" class="maly kolumna-dnia-nowa" data-nowa-na="${dz}">+ Nowa trasa</button>
          </div>
        </section>`;
    }).join('')}
    </div>`;
  podepnijPrzelacznikWidokuTras(pole, data);
  podepnijFiltry(pole, 'trasy', f, def, () => pokazEkran('trasy', { data, widok: 'tydzien' }));
  pole.querySelector('#t-data').onchange = e => e.target.value && pokazEkran('trasy', { data: e.target.value, widok: 'tydzien' });
  pole.querySelector('#t-wczoraj').onclick = () => pokazEkran('trasy', { data: przesunDate(pon, -7), widok: 'tydzien' });
  pole.querySelector('#t-jutro').onclick = () => pokazEkran('trasy', { data: przesunDate(pon, 7), widok: 'tydzien' });
  pole.querySelector('#t-ten-tydzien').onclick = () => pokazEkran('trasy', { data: dzis, widok: 'tydzien' });
  pole.querySelector('#t-nowa').onclick = () => nowaTrasa(data);
  podepnijPobieranieTras(pole);
  podepnijImportTras(pole);
  podepnijCzyszczenieTras(pole);
  pole.querySelectorAll('[data-nowa-na]').forEach(b => b.onclick = () => nowaTrasa(b.dataset.nowaNa));
  pole.querySelectorAll('[data-trasa]').forEach(b =>
    b.onclick = () => pokazEkran('trasa', { id: Number(b.dataset.trasa) }));
  podepnijRozwijanieKart(pole);
  przewinDoDniaTygodnia(pole, dni, dni.indexOf(data) >= 0 ? data : dzis);
}

/* Telefon: kolumny dni stoją jedna pod drugą, więc dziś (albo wybrany dzień) bywało na samym dole — przy wejściu
   przewijamy do niego (właściciel 5.12). Na komputerze tydzień widać cały, nic się nie przesuwa. */
function przewinDoDniaTygodnia(pole, dni, dzien) {
  if (!dni.length || dni[0] === dzien || typeof window.matchMedia !== 'function'
      || !window.matchMedia('(max-width: 820px)').matches) return false;
  const kolumna = pole.querySelector(`.kolumna-dnia[data-dzien="${dzien}"]`);
  if (!kolumna) return false;
  setTimeout(() => {
    // Przyklejony baner dźwięku też zasłania górę ekranu — nagłówek dnia ma stanąć pod nim, nie pod spodem.
    const baner = document.getElementById('pasek-dzwieku');
    const wys = baner && baner.offsetParent !== null ? baner.offsetHeight : 0;
    if (wys) kolumna.style.scrollMarginTop = `calc(var(--gora-wys) + env(safe-area-inset-top) + ${wys + 12}px)`;
    kolumna.scrollIntoView({ block: 'start' });
  }, 0);
  return true;
}

/* Długa karta tygodnia: klik w kartę rozwija i zwija (pełna lista + „Otwórz trasę” / „Zwiń”); trasę otwiera
   tylko przycisk „Otwórz trasę” (właściciel 2.12: drugie kliknięcie ma zwijać, nie przenosić do edycji). */
function podepnijRozwijanieKart(pole) {
  const ustaw = (opak, rozwin) => {
    opak.classList.toggle('rozwiniety', rozwin);
    opak.querySelector('[data-rozwin]').setAttribute('aria-expanded', rozwin ? 'true' : 'false');
  };
  pole.querySelectorAll('[data-rozwin]').forEach(b => b.onclick = () => {
    const opak = b.closest('.kt-opak');
    ustaw(opak, !opak.classList.contains('rozwiniety'));
  });
  pole.querySelectorAll('[data-zwin]').forEach(b => b.onclick = () => ustaw(b.closest('.kt-opak'), false));
}

/* Przyjmowanie dostaw od kierowców (właściciel 2026-11-03: „niech działa jak w Panelu kierownika”): dostawa zamknięta na
   telefonie czeka na „Zatwierdź” albo „Zwróć” (powód — kierowca poprawia i zamyka jeszcze raz). Biuro może też zamknąć
   punkt za kierowcę (np. gdy padł telefon) — takie zamknięcie jest przyjęte od razu. */
async function przyjmijDostawe(id, poZmianie, trasaId, punkt) {
  const w = await sprobuj(() => zapisBiura('POST', `/api/przystanki/${id}/przyjmij-dostawe`, {}, {
    opis: 'zatwierdzenie dostawy', zrodla: zrodloPunktu(trasaId, punkt), popraw: poprawDostawe(id, trasaId, 'przyjete'),
  }));
  if (!w) return;
  // „Cofnij” tylko po zatwierdzeniu, które serwer zrobił teraz (mozna_cofnac). Zapis czekający w komputerze — zwykły komunikat.
  if (w.mozna_cofnac && !w.wKolejce) zaproponujCofniecie('Zatwierdzono.', () => cofnijZatwierdzenie([id], poZmianie));
  else komunikat(w.wKolejce ? KOMUNIKAT_KOLEJKI_BIURA : 'Zatwierdzono', 'ok');
  if (window.ReakcjeTras) ReakcjeTras.biuroZatwierdzilo();     // bez nakładki przy każdym kliknięciu — tylko „zero” (reakcje-trasy.js)
  if (poZmianie) poZmianie();
}

/* „Cofnij” po „Zatwierdź”: tylko z połączeniem (cofnięcie nie czeka w komputerze — po powrocie sieci byłoby za późno), punkt po
   punkcie. Serwer pilnuje: ta sama osoba, krótka chwila, nic się potem nie zmieniło. Czego nie dało się cofnąć, zostaje zatwierdzone. */
async function cofnijZatwierdzenie(ids, poZmianie) {
  let nieUdalo = 0, blad = null;
  zajety(true);
  try {
    for (const id of ids) {
      try { await API.zadanie('POST', `/api/przystanki/${id}/cofnij-przyjecie`, {}); }
      catch (e) { nieUdalo++; blad = e; }
    }
  } finally { zajety(false); }
  if (!nieUdalo) {
    komunikat(ids.length > 1 ? `Cofnięto: ${ids.length} — wróciły do „Do zatwierdzenia”` : 'Cofnięto — dostawa wróciła do „Do zatwierdzenia”', 'ok');
  } else {
    const powod = bezPolaczeniaZProgramem(blad) ? 'Bez połączenia z programem — nie cofnięto. Gdy trzeba poprawić dostawę, użyj „Zwróć”.'
      : poLudzku(blad);
    komunikat(ids.length > 1 ? `Nie udało się cofnąć ${nieUdalo} z ${ids.length} — zostały zatwierdzone. ${powod}` : powod, 'blad');
  }
  if (poZmianie) poZmianie();
}

/* Źródło zapisu „Zatwierdź” / „Zwróć”, gdy czeka w komputerze (recenzja 5.12, T7): trasa punktu i stan punktu, który biuro
   oglądało. Gdy przed wysłaniem kierowca zamknął punkt jeszcze raz (inna chwila, inne dowody) — konflikt, decyduje człowiek. */
function zrodloPunktu(trasaId, punkt) {
  return trasaId != null && punkt && punkt.id != null ? [{ sciezka: '/api/trasy/' + trasaId, punkt }] : [];
}

/* Poprawka zapamiętanych odpowiedzi po zapisie dostawy (przyjmij / zwróć / zamknij za kierowcę), gdy zapis czeka w
   komputerze, bo programu nie ma: ekran ma od razu pokazać, że dostawa zniknęła z „Do zatwierdzenia”, a punkt ma nowy
   stan. `jak`: 'przyjete' | 'zwrot' | 'dostarczone' | 'nieudane' (zamknięcie przez biuro). Serwer i tak zrobi swoje
   po powrocie — to tylko podgląd na czas bez połączenia. */
function poprawDostawe(idPunktu, trasaId, jak, dodatki) {
  // Czas lokalny „RRRR-MM-DD GG:MM:SS” jak w całej aplikacji (czasTeraz), nie UTC z toISOString(): godzina zamknięcia
  // w podglądzie była o 1–2 h za wcześnie, a ETA brało ten punkt za ostatni w czasie (recenzja 5.12).
  const teraz = czasTeraz();
  return (sciezka, d) => {
    if (sciezka === '/api/do-przyjecia' && Array.isArray(d)) {
      if (!d.some(x => x && x.id === idPunktu)) return;
      return d.filter(x => !x || x.id !== idPunktu);
    }
    if (/^\/api\/trasy\/\d+$/.test(sciezka) && d && Array.isArray(d.przystanki)) {
      wPamieci(d.przystanki, idPunktu, x => {
        x.do_przyjecia = 0;
        if (jak === 'przyjete') { x.przyjeto_o = teraz; return; }
        if (jak === 'zwrot') { x.status = 'oczekuje'; x.przyjeto_o = null; x.zamkniete_o = null; x.powod = ''; return; }
        Object.assign(x, { status: jak, przyjeto_o: teraz, zamkniete_o: teraz }, dodatki || {});
      });
      return;
    }
    // Liczniki trasy na Pulpicie i w listach tras: „do zatwierdzenia” maleje, a zamknięcie biura dolicza dostarczoną/nieudaną.
    const trasy = sciezka.startsWith('/api/pulpit') && d && Array.isArray(d.trasy) ? d.trasy
      : (sciezka.startsWith('/api/trasy?') && Array.isArray(d) ? d : null);
    if (!trasy || trasaId == null) return;
    wPamieci(trasy, trasaId, t => {
      if (jak !== 'dostarczone' && jak !== 'nieudane') t.ile_do_przyjecia = Math.max(0, (t.ile_do_przyjecia || 0) - 1);
      if (jak === 'dostarczone') t.ile_ok = (t.ile_ok || 0) + 1;
      if (jak === 'nieudane') t.ile_nie = (t.ile_nie || 0) + 1;
    });
  };
}

/* „Do zatwierdzenia” pogrupowane po trasach (kolejność listy z serwera zostaje): biuro, które sprawdziło całą
   oddaną trasę, zatwierdza jej dostarczone punkty jednym ruchem. Nieudane (z powodem) i zwroty zostają do
   decyzji punkt po punkcie — to nie jest „zatwierdź wszystko”. */
function grupyDoPrzyjecia(lista) {
  const wg = new Map();
  lista.forEach(x => {
    if (!wg.has(x.trasa)) wg.set(x.trasa, {
      trasa: x.trasa, pozycje: [], dostarczone: [],
      // Data raz: bez własnej nazwy trasy zaczynamy od słowa „Trasa” (dawniej „Trasa 18.11.2026 · … · 18.11.2026”).
      nazwa: [x.trasa_nazwa || 'Trasa', x.kierowca_imie, dzienNaEkranie(x.data)].filter(Boolean).join(' · '),
    });
    const g = wg.get(x.trasa);
    g.pozycje.push(x);
    if (x.status === 'dostarczone') g.dostarczone.push(x);
  });
  return [...wg.values()];
}

async function przyjmijDostawyTrasy(g, poZmianie) {
  const ile = g.dostarczone.length;
  if (!await potwierdz('Zatwierdzić dostarczone punkty?',
    `Zatwierdzisz ${ile} ${odmiana(ile, 'dostarczony punkt', 'dostarczone punkty', 'dostarczonych punktów')} z trasy „${g.nazwa}”. ` +
    (g.pozycje.length > ile ? `Pozostałe ${g.pozycje.length - ile} (nieudane) zostają do Twojej decyzji. ` : '') +
    'Zdjęcia i podpisy sprawdzone?')) return;
  let zrobione = 0, wKolejce = 0;
  const doCofniecia = [];
  for (const x of g.dostarczone) {
    const w = await sprobuj(() => zapisBiura('POST', `/api/przystanki/${x.id}/przyjmij-dostawe`, {}, {
      opis: 'zatwierdzenie dostawy ' + (x.klient_nazwa || ''), zrodla: zrodloPunktu(g.trasa, x),
      popraw: poprawDostawe(x.id, g.trasa, 'przyjete'),
    }));
    if (!w) break;                       // błąd pokazał już komunikat — reszta zostaje do zatwierdzenia
    zrobione++;
    if (w.wKolejce) wKolejce++;
    else if (w.mozna_cofnac) doCofniecia.push(x.id);
  }
  if (zrobione && window.ReakcjeTras) ReakcjeTras.biuroZatwierdzilo();
  // Wszystko zatwierdzone teraz, z połączeniem — jeden pasek „Zatwierdzono: N. Cofnij” na całą paczkę (jak Panel GK).
  if (zrobione === ile && doCofniecia.length === ile) {
    zaproponujCofniecie(`Zatwierdzono: ${ile}.`, () => cofnijZatwierdzenie(doCofniecia, poZmianie));
  } else if (zrobione) komunikat(`Zatwierdzono ${zrobione} z ${ile}` + (wKolejce ? ' — zapisane w tym komputerze, wyślę, gdy program odpowie' : ''),
    zrobione === ile ? 'ok' : 'blad');
  if (poZmianie) poZmianie();
}

function oknoZwrotuDostawy(id, nazwa, poZmianie, trasaId, punkt) {
  okno({
    szkic: 'zwrot-' + id,
    tytul: 'Zwróć kierowcy: ' + nazwa,
    tresc: `<label>Co kierowca ma poprawić? <span style="color:var(--czerwony)">*</span>
        <textarea id="zw-powod" maxlength="200" placeholder="np. nieczytelne zdjęcie WZ, brak zdjęcia dostawy"></textarea></label>
      <p class="male slaby">Punkt wróci do kierowcy jako otwarty — dostanie powiadomienie i zamknie go jeszcze raz.
        Zdjęcia, które już zrobił, zostają.</p>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Zwróć', klasa: 'glowny', klik: async z => {
        const powod = val('zw-powod').trim();
        if (!powod) { komunikat('Napisz, co kierowca ma poprawić', 'blad'); return; }
        const w = await sprobuj(() => zapisBiura('POST', `/api/przystanki/${id}/zwroc-dostawe`, { powod }, {
          opis: 'zwrot dostawy: ' + nazwa, zrodla: zrodloPunktu(trasaId, punkt), popraw: poprawDostawe(id, trasaId, 'zwrot'),
        }), 'Zwrócono kierowcy');
        if (w) { z(); if (poZmianie) poZmianie(); }
      } },
    ],
  });
}

async function oknoZamknieciaPrzezBiuro(p, poZmianie) {
  if (!(stan.ustawienia || {}).powody_nieudanych) {
    try { stan.ustawienia = await API.get('/api/ustawienia'); } catch (e) { /* bez listy powodów — wpis własny */ }
  }
  let powody = [];
  try { powody = powodyNieudanych(); } catch (e) { powody = []; }
  okno({
    szkic: 'zamkniecie-' + p.id,
    tytul: 'Zamknij za kierowcę: ' + p.klient_nazwa,
    tresc: `<div class="wstega info">Zamykasz ten punkt w imieniu kierowcy. W uwagach punktu zostanie ślad, kto to zrobił.</div>
      <label class="plaska"><input type="radio" name="zb-status" value="dostarczone" checked> ${ikonka('haczyk')}Dostarczone</label>
      <label class="plaska"><input type="radio" name="zb-status" value="nieudane"> ${ikonka('zamknij')}Nieudane</label>
      <div id="zb-powod-pole" hidden>
        <label>Powód <span style="color:var(--czerwony)">*</span>
          <select id="zb-powod"><option value="">— wybierz —</option>
            ${powody.map(x => `<option>${escHtml(x)}</option>`).join('')}</select></label>
        <label>Inny powód<input id="zb-inny" maxlength="80" placeholder="wpisz własny"></label>
      </div>
      <label>Notatka <span class="slaby">(nieobowiązkowe)</span><textarea id="zb-notatka" maxlength="2000"></textarea></label>`,
    poOtwarciu: pole => {
      const pokaz = () => { pole.querySelector('#zb-powod-pole').hidden =
        pole.querySelector('input[name="zb-status"]:checked').value !== 'nieudane'; };
      pole.querySelectorAll('input[name="zb-status"]').forEach(r => r.onchange = pokaz);
    },
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Zamknij punkt', klasa: 'glowny', klik: async z => {
        const status = document.querySelector('input[name="zb-status"]:checked').value;
        const powod = status === 'nieudane' ? (val('zb-inny').trim() || val('zb-powod')) : '';
        if (status === 'nieudane' && !powod) { komunikat('Przy nieudanej dostawie wybierz albo wpisz powód', 'blad'); return; }
        // Pola „Odebrał” już tu nie ma (właściciel 2026-12-10); format zapisu bez zmian — odebral puste.
        const dane = { status, powod, odebral: '', notatka: val('zb-notatka') };
        const w = await sprobuj(() => zapisBiura('POST', `/api/przystanki/${p.id}/zamknij-za-kierowce`, dane, {
          opis: 'zamknięcie punktu za kierowcę: ' + p.klient_nazwa,
          popraw: poprawDostawe(p.id, p.trasa, status, { powod, odebral: dane.odebral, notatka: dane.notatka }),
        }), 'Zamknięto punkt');
        if (w) { z(); if (poZmianie) poZmianie(); }
      } },
    ],
  });
}

/* „Do zatwierdzenia”: biuro ma ocenić dostawę bez otwierania punktu, więc przy każdej widzi to, co kierowca
   zebrał — kto odebrał, numer zamówienia, notatkę, podpis i zdjęcia (miniatury jak w Panelu Zarządczym GK,
   dotknięcie powiększa). Czego punkt wymaga, a kierowca nie dał, jest podpisane na czerwono. */
/* „Kto odebrał” nie jest już wymogiem (właściciel 2026-12-09) — stare punkty mogą mieć tę flagę w bazie, ale serwer jej
   nie przysyła i nie jest brakiem. Numer zamówienia (kod `dokument`) wrócił 2026-12-10. Podpis u klienta to „podpis
   klienta”, w naszym miejscu zwykły „podpis” (właściciel 10.12). */
const WYMOGI_ETYKIETY = { podpis: 'podpis', zdjecie: 'zdjęcie', notatka: 'notatka', dokument: 'numer zamówienia' };

/* Punkt zamknięty awaryjnie („Nie mogę zakończyć” w aplikacji kierowcy): notatka zaczyna się od „Bez dowodu: ” + powód.
   Nie jest to pełny dowód, więc biuro widzi czerwony znacznik i powód (nawet gdy sama notatka spełnia wymóg „notatka”). */
const PREFIKS_BEZ_DOWODU_BIURA = 'Bez dowodu: ';
function bezDowoduPowod(x) {
  const n = String((x && x.notatka) || '');
  return x && x.status === 'dostarczone' && n.startsWith(PREFIKS_BEZ_DOWODU_BIURA) ? n.slice(PREFIKS_BEZ_DOWODU_BIURA.length).trim() : '';
}

/* Zasady 16.12 (trasa z WZ, od 15.12.2026 — pole programu `wymogi_wz` w „Do zatwierdzenia” albo dzień trasy `data_trasy` /
   `data`): telefon nie zbiera podpisu ani notatki i nie pokazuje wymogów punktu (kierowca.js: `wz ? [] : …`) — u klienta
   zdjęcie każdego WZ i jedno zdjęcie ładunku pilnuje serwer. Brakiem może być tylko zdjęcie (ładunku); podpis, notatka
   i numer zamówienia nie są brakiem. Stare trasy (sprzed 15.12) bez zmian. Wymogów zapisanych w punkcie nie ruszamy.
   Od 17.12 to tylko zapas dla starszego programu (bez `wymogi_kierowcy`) — niżej stały zestaw. */
/* Stałe wymogi dla kierowcy (właściciel 17.12): dwa zestawy wspólne dla wszystkich punktów — dostawa do klienta (domyślnie
   zdjęcie WZ i zdjęcie dostawy) i nasze miejsce (zdjęcie załadunku); bez podpisu i numeru zamówienia. Program przysyła je
   w /api/ustawienia (`wymogi_kierowcy`); starszy program pola nie ma — wtedy null i liczą się dawne wymogi punktu.
   Zaznaczenia zapisane w punktach (`wymogi`) zostają w danych, ale przy zestawie nic nie robią. */
const ETYKIETY_ZESTAWU = { wz: 'zdjęcie WZ', zdjecie: 'zdjęcie dostawy', notatka: 'notatka' };
function zestawWymogowBiura(nasze) {
  const z = typeof stan !== 'undefined' && stan.ustawienia && stan.ustawienia.wymogi_kierowcy;
  if (!z || typeof z !== 'object') return null;
  const lista = z[nasze ? 'nasze' : 'klient'];
  return Array.isArray(lista) ? lista.filter(w => nasze ? w !== 'wz' : true) : [];
}
function etykietaZestawu(w, nasze) {
  return w === 'zdjecie' && nasze ? 'zdjęcie załadunku' : (ETYKIETY_ZESTAWU[w] || w);
}
/* Co kierowca oddaje według zestawu, po ludzku („zdjęcie WZ i zdjęcie dostawy”); '' = nic. Czysta funkcja. */
function listaWymogow(nasze, zestaw) {
  const lista = (zestaw || []).map(w => w === 'notatka' ? 'notatkę' : etykietaZestawu(w, nasze));
  return lista.length > 1 ? lista.slice(0, -1).join(', ') + ' i ' + lista[lista.length - 1] : (lista[0] || '');
}
/* Jedno zdanie do okna punktu: co kierowca oddaje przy tym punkcie. Czysta funkcja (zestaw z zestawWymogowBiura). */
function zdanieWymogow(nasze, zestaw) {
  const co = listaWymogow(nasze, zestaw);
  if (!co) return 'Kierowca nie musi tu oddawać zdjęć ani notatki.';
  return 'Kierowca oddaje przy tym punkcie: ' + co + ((zestaw || []).includes('notatka') ? '.' : '. Notatka dobrowolna.');
}

/* Okno punktu (biuro): zdanie zamiast dawnych pól „Kierowca ma przy tym punkcie podać” i „Numer zamówienia”. Starszy program
   (bez zestawu) — dawny napis z wymogów punktu, do odczytu. */
function htmlWymogowPunktu(p) {
  // 21.12: punkt bazy bez towaru (powrót na plac) — kierowca nic nie oddaje, punkt zamyka się sam, gdy auto stoi w bazie
  if (p.baza_bez_towaru) {
    if (p.status !== 'oczekuje') return '';
    return `<p class="male slaby" id="sp-wymogi-zdanie">${ikonka('aparat')}Powrót na plac: kierowca nie musi tu oddawać zdjęć ani notatki.
      Gdy obsłuży klientów, a auto stanie w bazie, punkt i trasa zamkną się same.</p>`;
  }
  const zestaw = zestawWymogowBiura(!!p.nasze);
  if (!zestaw) return p.wymogi ? `<p class="male slaby"><b>Kierowca podaje:</b> ${escHtml(napisWymogow(p.wymogi, !p.nasze))}</p>` : '';
  return `<p class="male slaby" id="sp-wymogi-zdanie">${ikonka('aparat')}${escHtml(zdanieWymogow(!!p.nasze, zestaw))}</p>`;
}
/* Okno „Dodaj punkty do trasy”: krótko, co kierowca odda u klienta i w naszym miejscu (stałe zestawy z Ustawień). */
function htmlZestawowDodawania() {
  const klient = zestawWymogowBiura(false);
  const nasze = zestawWymogowBiura(true);
  if (!klient || !nasze) return '';
  const krotko = (zestaw, n) => listaWymogow(n, zestaw) || 'nic';
  return `<p class="male slaby" id="dk-wymogi-zdanie">Kierowca oddaje u klienta: ${escHtml(krotko(klient, false))}; w naszym miejscu:
    ${escHtml(krotko(nasze, true))}. Zmienia to Szef Sprzedaży w Ustawieniach → Wymogi dla kierowcy.</p>`;
}

function brakiDowodow(x) {
  if (x.status !== 'dostarczone' || x.baza_bez_towaru) return [];      // 21.12: powrót na plac — nic nie jest brakiem
  const dataTrasy = x.data_trasy || x.data;
  const zasadyWz = !!x.wymogi_wz || (!!dataTrasy && typeof wzTrasyBiura === 'function' && wzTrasyBiura({ data: dataTrasy }));
  // Funkcja bywa wyjmowana osobno (testy w Node) — bez zestawu liczy się jak dotąd.
  const zestaw = typeof zestawWymogowBiura === 'function' ? zestawWymogowBiura(!!x.nasze) : null;
  if (zestaw) {
    const zal = x.zalaczniki || [];
    const ma = {
      wz: !zasadyWz || zal.some(z => z.typ === 'wz'),         // zdjęcie WZ liczy się tylko na trasie z WZ (od 15.12)
      zdjecie: zal.some(z => z.typ === 'zdjecie'),
      notatka: !!(x.notatka || '').trim(),
    };
    return zestaw.filter(w => w in ma && !ma[w]).map(w => etykietaZestawu(w, !!x.nasze));
  }
  const wymogi = String(x.wymogi || '').split(',').filter(Boolean).filter(w => !zasadyWz || w === 'zdjecie');
  const zal = x.zalaczniki || [];
  const ma = {
    podpis: zal.some(z => z.typ === 'podpis'),
    zdjecie: zal.some(z => z.typ === 'zdjecie'),
    notatka: !!(x.notatka || '').trim(),
    dokument: !!(x.dokument || '').trim(),
  };
  return wymogi.filter(w => w in ma && !ma[w]).map(w => (w === 'podpis' && !x.nasze ? 'podpis klienta' : WYMOGI_ETYKIETY[w]));
}

function miniaturyDowodow(zal, typ, etykieta, token, podpis) {
  const lista = zal.filter(z => z.typ === typ);
  if (!lista.length || !token) return '';
  return `<div class="dp-zal"><span class="slaby">${etykieta}${lista.length > 1 ? ' (' + lista.length + ')' : ''}</span><div class="dp-rzad">${
    lista.map(z => `<button type="button" class="dp-miniatura${typ === 'podpis' ? ' dp-podpis' : ''}" data-powieksz="${
      escHtml(adresPliku(z.plik, token))}" data-podpis="${escHtml(podpis)}" data-rodzaj="${escHtml(etykieta)}" aria-label="Powiększ: ${escHtml(etykieta)}">
      <img src="${escHtml(adresPliku(z.plik, token))}" alt="" loading="lazy" decoding="async"></button>`).join('')}</div></div>`;
}

/* ============ sprawdzanie płyt i „Do zabrania dodatkowo” — co widzi biuro (decyzje właściciela 7.12.2026) ============
   Kierowca potwierdza płyty przy każdej pozycji Załadunku (dostawa) albo przy postoju w naszym magazynie („Sprawdzone:
   płyty…” albo „Nic stąd nie zabieram”); biuro dopisuje do dostawy „Do zabrania dodatkowo”, kierowca zaznacza „Zabrane”.
   Tu są czyste funkcje stanu (z nich rysują się wiersz trasy, „Do zatwierdzenia” i karta punktu). Brak pól w danych
   (starszy program albo puste) = nic nie rysujemy, więc wiersze bez tej funkcji wyglądają jak dotąd. */
const MAKS_ZDJEC_DO_ZABRANIA = 3;

/* „Jan, 05:40” — kto i o której (puste części pomijamy). */
function ktoOKtorej(imie, czas) {
  return [imie || '', czas ? samaGodzina(czas) : ''].filter(Boolean).join(', ');
}

/* Czy przy dostawie jest coś „Do zabrania dodatkowo”: opis biura albo zdjęcie (z trasy albo z listy załączników). */
function jestDoZabrania(p) {
  if (!p || typeof p !== 'object' || p.nasze) return false;
  return !!String(p.zabrac_opis == null ? '' : p.zabrac_opis).trim()
    || (Array.isArray(p.zabrac_zdjecia) && p.zabrac_zdjecia.length > 0)
    // zdjęcie z listy załączników liczy się tylko przy danych, które niosą też „Zabrane” (inaczej fałszywe „nie zaznaczone”)
    || (Array.isArray(p.zalaczniki) && 'zabrane_o' in p && p.zalaczniki.some(z => z && z.typ === 'do_zabrania'));
}

/* Potwierdzenie płyt punktu albo null (nie dotyczy / nic nie wiadomo, a `zNiewiadomym` fałszywe).
   { kolor: 'ok'|'uwaga'|'blad', krotko, pelny, kto }. Dostawa: tylko po potwierdzeniu numeru (zaladowano_o). Nasze miejsce:
   tylko zamknięty postój, przy którym telefon pyta (rodzaj inny niż „Dostawa”). Wartość pusta = potwierdzone starszą wersją
   aplikacji albo przed 7.12 — pokazujemy ją tylko tam, gdzie jest miejsce na szczegóły (`zNiewiadomym`). */
function stanPlytBiura(p, zNiewiadomym) {
  if (!p || typeof p !== 'object' || p.status === 'odwolany') return null;
  if (p.baza_bez_towaru && p.plyty_sprawdzone == null) return null;   // 21.12: powrót na plac — telefon nie pyta o płyty
  const w = p.plyty_sprawdzone == null || p.plyty_sprawdzone === '' ? null : Number(p.plyty_sprawdzone);
  const kto = ktoOKtorej(p.plyty_sprawdzil_imie, p.plyty_sprawdzone_o);
  if (p.nasze) {
    if (p.status !== 'dostarczone' || p.rodzaj === 'dostawa') return null;
  } else if (!p.zaladowano_o && w == null) return null;
  if (w === 2) return { kolor: 'ok', krotko: 'nic stąd nie zabierał', pelny: '„Nic stąd nie zabieram”', kto };
  if (w === 1) return { kolor: 'ok', krotko: 'płyty sprawdzone', pelny: 'Płyty sprawdzone', kto };
  if (w === 0) return { kolor: 'blad', krotko: 'płyty NIE potwierdzone', pelny: 'Płyty NIE potwierdzone', kto };
  return zNiewiadomym ? { kolor: 'uwaga', krotko: 'płyty: bez potwierdzenia',
    pelny: 'Płyty: bez potwierdzenia (starsza wersja aplikacji w telefonie)', kto: '' } : null;
}

/* „Do zabrania dodatkowo” przy dostawie albo null. Bez „Zabrane” na czerwono, gdy trasa już ruszyła albo dostawa jest
   zamknięta (także gdy biuro dopisało rzecz po wyjeździe — decyzja 7.12); przed wyjazdem żółte „czeka na »Zabrane«”
   (kierowca bez tego nie wyjedzie). `statusTrasy` nieznany = patrzymy tylko na stan dostawy. */
function stanZabraniaBiura(p, statusTrasy) {
  if (!jestDoZabrania(p) || p.status === 'odwolany') return null;
  const opis = String(p.zabrac_opis == null ? '' : p.zabrac_opis).trim();
  if (p.zabrane_o) return { kolor: 'ok', krotko: 'zabrane', opis, kto: ktoOKtorej(p.zabral_imie, p.zabrane_o) };
  const czerwone = p.status === 'dostarczone' || p.status === 'nieudane'
    || (!!statusTrasy && statusTrasy !== 'planowana');
  return { kolor: czerwone ? 'blad' : 'uwaga', krotko: czerwone ? '„Zabrane” nie zaznaczone' : 'czeka na „Zabrane”', opis, kto: '' };
}

/* „Załaduję później” i notatka pozycji załadunku (kierowca, decyzja właściciela 10.12) albo null.
   { kolor, krotko, pelny }: „załaduje później” (żółte) — kierowca odłożył pozycję i jeszcze nie wpisał numeru; „załadowane
   później” — numer wpisany po odłożeniu. Nasze miejsce i punkt zdjęty z trasy — null. Brak pól (starszy serwer) — null. */
function stanZaladunkuPozniejBiura(p) {
  if (!p || typeof p !== 'object' || p.nasze || p.status === 'odwolany' || !p.zaladuje_pozniej_o) return null;
  const kiedy = samaGodzina(p.zaladuje_pozniej_o);
  if (!p.zaladowano_o) {
    return p.status === 'oczekuje'
      ? { kolor: 'uwaga', krotko: 'załaduje później', pelny: 'Kierowca załaduje później — ruszył bez tej pozycji' + (kiedy ? ' (odłożył o ' + kiedy + ')' : '') }
      : { kolor: 'uwaga', krotko: 'odłożone, nie załadowane', pelny: 'Pozycja odłożona „na później” i nie załadowana' + (kiedy ? ' (odłożył o ' + kiedy + ')' : '') };
  }
  return { kolor: 'ok', krotko: 'załadowane później', pelny: 'Załadowane później (odłożone o ' + (kiedy || '—') + ', numer o ' + (samaGodzina(p.zaladowano_o) || '—') + ')' };
}

/* Dopiski wiersza punktu i „Trasy dziś”: stan „na później” i notatka kierowcy z załadunku. */
function dopiskiZaladunkuPozniej(p) {
  const wynik = [];
  const s = stanZaladunkuPozniejBiura(p);
  if (s) wynik.push(`<span class="dopis-pozniej" title="${escHtml(s.pelny)}">${s.kolor === 'uwaga'
    ? `<span style="color:var(--zolty)">${ikonka('klepsydra')}${escHtml(s.krotko)}</span>` : ikonka('haczyk') + escHtml(s.krotko)}</span>`);
  if (p && !p.nasze && p.notatka_zaladunku && p.status !== 'odwolany') {
    wynik.push(`${ikonka('notatka')}załadunek: ${escHtml(String(p.notatka_zaladunku).length > 90
      ? String(p.notatka_zaladunku).slice(0, 90) + '…' : p.notatka_zaladunku)}`);
  }
  return wynik;
}

/* Te same informacje w pełnych zdaniach — karta punktu (`zId`: z id „sp-zaladunek-pozniej”) i rozwinięte „Trasy dziś”. */
function htmlZaladunkuPozniej(p, zId) {
  const s = stanZaladunkuPozniejBiura(p);
  const notatka = p && !p.nasze && p.status !== 'odwolany' ? String(p.notatka_zaladunku || '').trim() : '';
  if (!s && !notatka) return '';
  return `<div class="male"${zId ? ' id="sp-zaladunek-pozniej"' : ''} style="margin:0 0 10px">${s ? (s.kolor === 'uwaga'
      ? `<div style="color:var(--zolty)">${ikonka('klepsydra')}${escHtml(s.pelny)}</div>` : `<div>${ikonka('haczyk')}${escHtml(s.pelny)}</div>`) : ''}${
    notatka ? `<div>${ikonka('notatka')}<b>Notatka kierowcy z załadunku:</b> ${escHtml(notatka)}</div>` : ''}</div>`;
}

/* Kolor napisu w dopiskach wiersza (te same kolory co „załadunek OK” / „WYJAZD WSTRZYMANY”). */
function kolorStanu(s, tresc) {
  if (s.kolor === 'blad') return `<span style="color:var(--czerwony)">${ikonka('ostrzezenie')}${tresc}</span>`;
  if (s.kolor === 'uwaga') return `<span style="color:var(--zolty)">${ikonka('klepsydra')}${tresc}</span>`;
  return ikonka('haczyk') + tresc;
}

/* Skrót opisu „Do zabrania” do jednej linii wiersza. */
function skrotZabrania(opis, ile) {
  const t = String(opis || '').trim();
  if (!t) return 'patrz zdjęcie';
  return t.length > ile ? t.slice(0, ile) + '…' : t;
}

/* Wiersze „Płyty” i „Do zabrania” z kto i kiedy — do karty punktu i zatwierdzonych. */
function htmlPlytIZabrania(x, token, zNiewiadomym) {
  const plyty = stanPlytBiura(x, zNiewiadomym);
  const zabr = stanZabraniaBiura(x, x && x.status_trasy);
  const zdjecia = miniaturyDowodow((x && x.zalaczniki) || [], 'do_zabrania', 'Do zabrania (od biura)', token,
    (x && x.klient_nazwa ? x.klient_nazwa + ' · ' : '') + 'do zabrania dodatkowo');
  let html = '';
  if (plyty) {
    html += `<div class="dp-pole${plyty.kolor === 'blad' ? ' dp-brak' : ''}"><span class="slaby">Płyty:</span> ${escHtml(
      plyty.pelny.replace(/^Płyty:? ?/, '') || plyty.pelny)}${plyty.kto ? ' — ' + escHtml(plyty.kto) : ''}</div>`;
  }
  if (zabr) {
    html += `<div class="dp-pole"><span class="slaby">Do zabrania:</span> ${escHtml(zabr.opis || 'zdjęcie od biura')}</div>`
      + `<div class="dp-pole${zabr.kolor === 'blad' ? ' dp-brak' : ''}"><span class="slaby">Zabrane:</span> ${
        zabr.kolor === 'ok' ? escHtml(zabr.kto || 'tak') : escHtml(zabr.kolor === 'blad' ? 'NIE zaznaczone' : 'jeszcze nie')}</div>`;
  }
  return html + (zdjecia ? `<div class="dp-media">${zdjecia}</div>` : '');
}

/* Powiększenie zdjęcia to osobna nakładka, a nie okno(): okno() jest jedno i nadpisałoby otwartą kartę punktu
   (biuro straciłoby wpisaną notatkę). Zamyka się kliknięciem w zdjęcie albo tło, Esc albo przyciskiem „Zamknij”.
   14.12.2026 (zgłoszenie właściciela: „zdjęcie otwiera się POD oknem punktu”): odswiezZnacznikOkna (app.js) daje oknu i pytaniu
   z-index 2147483637/8 (inline, !important), więc dawna nakładka z z-index 1200 leżała pod otwartym oknem. Teraz <dialog> przez
   showModal() — warstwa górna przeglądarki, ponad KAŻDYM z-index (okno, pytanie, mapy, zoom „Większy”); starsza przeglądarka bez
   showModal dostaje div z z-index ponad oknem i pytaniem. Zamknięcie nie rusza okna pod spodem (to samo przewinięcie), a fokus
   wraca na miniaturę. Galeria: strzałki (przyciski, ← → na klawiaturze, przesunięcie palcem) przechodzą po wszystkich zdjęciach
   punktu — także podpisie i załadunku — z licznikiem „2 z 5”.
   galeria = [{ adres, podpis }] (bez niej: jedno zdjęcie), nr = które otworzyć, zrodlo = element, na który wraca fokus. */
function oknoPowiekszenia(adres, podpis, galeria, nr, zrodlo) {
  const stare = document.getElementById('dp-lightbox');
  if (stare && stare._zamknij) stare._zamknij(); else if (stare) stare.remove();
  const lista = galeria && galeria.length ? galeria : [{ adres, podpis }];
  let biezacy = Math.min(Math.max(0, Number.isInteger(nr) ? nr : lista.findIndex(z => z.adres === adres)), lista.length - 1);
  const wiele = lista.length > 1;
  const zDialogiem = typeof document.createElement('dialog').showModal === 'function';
  const tlo = document.createElement(zDialogiem ? 'dialog' : 'div');
  tlo.id = 'dp-lightbox';
  tlo.className = 'dp-lightbox';
  if (!zDialogiem) { tlo.setAttribute('role', 'dialog'); tlo.setAttribute('aria-modal', 'true'); }
  const strzalka = (krok, ikona, opis) => `<button type="button" class="maly dp-lightbox-strzalka" data-krok="${krok}" aria-label="${opis}" title="${opis}">${ikonka(ikona, 20)}</button>`;
  tlo.innerHTML = `<div class="dp-lightbox-pasek"><span class="dp-lightbox-podpis"></span>
      ${wiele ? '<span class="dp-lightbox-licznik" aria-live="polite"></span>' : ''}
      <button type="button" class="maly" id="dp-lightbox-zamknij">${ikonka('zamknij')}Zamknij</button></div>
    <div class="dp-lightbox-ramka">${wiele ? strzalka(-1, 'szewron-lewo', 'Poprzednie zdjęcie') : ''}<img alt="">${
      wiele ? strzalka(1, 'szewron-prawo', 'Następne zdjęcie') : ''}</div>`;
  const obraz = tlo.querySelector('img');
  const pokaz = () => {
    const z = lista[biezacy];
    obraz.src = z.adres;
    obraz.alt = z.podpis || 'Zdjęcie';
    tlo.querySelector('.dp-lightbox-podpis').textContent = z.podpis || '';
    tlo.setAttribute('aria-label', z.podpis || 'Podgląd zdjęcia');
    const licznik = tlo.querySelector('.dp-lightbox-licznik');
    if (licznik) licznik.textContent = `${biezacy + 1} z ${lista.length}`;
  };
  const krok = k => { if (!wiele) return; biezacy = (biezacy + k + lista.length) % lista.length; pokaz(); };
  const powrot = zrodlo || document.activeElement;
  const zamknij = () => {
    document.removeEventListener('keydown', naKlawisz, true);
    if (zDialogiem && tlo.open) tlo.close();
    tlo.remove();
    if (powrot && document.contains(powrot) && powrot.focus) powrot.focus({ preventScroll: true });
  };
  tlo._zamknij = zamknij;
  // Esc zamyka tylko powiększenie, nie okno punktu pod spodem (jak pytanie() w app.js).
  const naKlawisz = e => {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); zamknij(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.stopPropagation(); e.preventDefault(); krok(e.key === 'ArrowLeft' ? -1 : 1); }
  };
  tlo.addEventListener('cancel', e => { e.preventDefault(); zamknij(); });
  let przesuniete = false;
  tlo.addEventListener('click', e => {
    if (przesuniete) { przesuniete = false; return; }
    const s = e.target.closest('.dp-lightbox-strzalka');
    if (s) { krok(Number(s.dataset.krok)); return; }
    if (e.target === tlo || e.target.closest('#dp-lightbox-zamknij') || e.target === obraz || e.target.classList.contains('dp-lightbox-ramka')) zamknij();
  });
  // Telefon: przesunięcie palcem w bok = następne / poprzednie (pionowe przewijanie nie zmienia zdjęcia).
  let dotyk = null;
  tlo.addEventListener('pointerdown', e => { dotyk = e.pointerType === 'mouse' ? null : [e.clientX, e.clientY]; });
  tlo.addEventListener('pointerup', e => {
    if (!dotyk) return;
    const dx = e.clientX - dotyk[0], dy = e.clientY - dotyk[1];
    dotyk = null;
    if (wiele && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { przesuniete = true; krok(dx < 0 ? 1 : -1); }
  });
  document.addEventListener('keydown', naKlawisz, true);
  pokaz();
  document.body.appendChild(tlo);
  if (zDialogiem) tlo.showModal();
  else tlo.style.setProperty('z-index', String(Number(NAJWYZSZY_ZINDEX) - 5), 'important');
  const przycisk = tlo.querySelector('#dp-lightbox-zamknij');
  if (przycisk) przycisk.focus();
  return zamknij;
}

/* Jedno podpięcie wszystkich miniatur [data-powieksz] w kontenerze: galerią są zdjęcia tego samego punktu (najbliższy
   [data-galeria] albo .dp-media — na Pulpicie „Do zatwierdzenia” każda dostawa ma swój), inaczej cały kontener.
   Podpis zdjęcia w powiększeniu: „rodzaj · klient/odbierający” (data-rodzaj, data-podpis) albo podpisDomyslny. */
function podepnijPowiekszenia(kontener, podpisDomyslny) {
  if (!kontener) return;
  const opis = x => [x.dataset.rodzaj, x.dataset.podpis || podpisDomyslny].filter(Boolean).join(' · ');
  kontener.querySelectorAll('[data-powieksz]').forEach(bt => bt.onclick = e => {
    if (e && (e.ctrlKey || e.metaKey || e.shiftKey)) return;   // odnośnik <a> z Ctrl = nowa karta, jak dotąd
    if (e) e.preventDefault();
    const grupa = bt.closest('[data-galeria], .dp-media') || kontener;
    const elementy = Array.from(grupa.querySelectorAll('[data-powieksz]'));
    oknoPowiekszenia(bt.dataset.powieksz, opis(bt), elementy.map(x => ({ adres: x.dataset.powieksz, podpis: opis(x) })),
      elementy.indexOf(bt), bt);
  });
}

/* Wspólny blok „co kierowca zebrał”: pola, braki i miniatury. Ten sam na pulpicie („Do zatwierdzenia”)
   i na karcie punktu — dane na wierzchu, bez klikania w 📎. */
function htmlDowodow(x, token, bezOdebralNotatki, zNiewiadomym) {
  const zal = x.zalaczniki || [];
  const pole = (nazwa, wartosc) => wartosc ? `<div class="dp-pole"><span class="slaby">${nazwa}</span> ${escHtml(wartosc)}</div>` : '';
  const braki = brakiDowodow(x);
  const podpis = [x.klient_nazwa, x.odebral].filter(Boolean).join(' · ');
  // Kolejność (właściciel 14.12): WZ, ładunek, podpis — potem Załadunek z rana.
  const miniatury = miniaturyDowodow(zal, 'wz', 'Dokument WZ', token, x.klient_nazwa + ' · WZ')
    + miniaturyDowodow(zal, 'zdjecie', 'Zdjęcia', token, x.klient_nazwa)
    + miniaturyDowodow(zal, 'podpis', 'Podpis odbierającego', token, podpis)
    + miniaturyDowodow(zal, 'zaladunek', 'Załadunek', token, x.klient_nazwa + ' · załadunek')
    + miniaturyDowodow(zal, 'wz_zaladunek', 'WZ przy załadunku', token, x.klient_nazwa + ' · WZ przy załadunku');
  // Karta punktu ma już „Odebrał” i notatkę w pasku statusu — tam nie powtarzamy.
  return `${bezOdebralNotatki ? '' : pole('Odebrał:', x.odebral)}${pole('Numer zamówienia:', x.dokument)}${pole('Towar:', x.towar)}${bezOdebralNotatki ? '' : pole('Notatka:', x.notatka)}
    ${bezDowoduPowod(x) ? `<div class="dp-pole dp-brak">${ikonka('ostrzezenie')}Zakończone bez pełnego dowodu — powód kierowcy: ${escHtml(bezDowoduPowod(x))}</div>` : ''}
    ${braki.length ? `<div class="dp-pole dp-brak">Brakuje: ${escHtml(braki.join(', '))}</div>` : ''}
    ${miniatury ? `<div class="dp-media">${miniatury}</div>` : ''}${htmlPlytIZabrania(x, token, zNiewiadomym)}`;
}

/* „Przenieś na jutro” przy nieudanej dostawie: ta sama droga co „Zaległe dostawy → Przenieś zaznaczone” (zapisBiura, pyta
   o ryzyko przy zapisach czekających w telefonie), z kierowcą trasy, na której punkt zawiódł. Punkt wraca na „oczekuje”.
   Dzień to najbliższy dzień pracy zakładu po dzisiaj (Dni tygodnia, święta) — serwer go liczy; bez odpowiedzi: jutro. */
function podepnijPrzenosinyNaJutro(pole, trasy, poZapisie) {
  pole.querySelectorAll('[data-na-jutro]').forEach(b => b.onclick = async () => {
    const punkt = Number(b.dataset.naJutro);
    const trasa = (trasy || []).find(t => t.id === Number(b.dataset.trasaKierowcy)) || {};
    let data = jutro();
    try { data = (await API.get('/api/dzien-roboczy?po=' + dzisiaj())).data || data; } catch (e) { /* zostaje jutro */ }
    if (!await potwierdz(data === jutro() ? 'Przenieść na jutro?' : 'Przenieść na najbliższy dzień pracy?',
      `Punkt trafi na trasę ${dzienNaEkranie(data)}${trasa.kierowca_imie ? ' — ' + trasa.kierowca_imie : ''}.`)) return;
    const w = await zRyzykiemKolejki(
      { punkty: [punkt], data, kierowca: trasa.kierowca || null },
      d => zapisBiura('POST', '/api/zalegle/przenies', d, {
        opis: 'przeniesienie nieudanej dostawy na ' + dzienNaEkranie(data), zrodla: ['/api/zalegle'],
      }));
    if (!w) return;
    komunikat(w.wKolejce ? KOMUNIKAT_KOLEJKI_BIURA : 'Przeniesione na ' + dzienNaEkranie(data), 'ok');
    poZapisie();
  });
}

/* „Nieudane dostawy — do decyzji” na Pulpicie: powód i notatka były gołym tekstem. Doładowujemy dowody punktu (miniatury
   zdjęć i podpisu — te same funkcje co „Do zatwierdzenia”), z kliknięciem do powiększenia. Bez tokenu albo błędu
   zostaje to, co było. */
async function wzbogacNieudane(el, lista) {
  if (!el || !(lista || []).length) return;
  el.querySelectorAll('[data-do-trasy]').forEach(bt => bt.onclick = () => pokazEkran('trasa', { id: Number(bt.dataset.doTrasy) }));
  if (jestPodgladem() && !czytaDowody()) return;   // podgląd nie czyta załączników (serwer odmawia); Prezes (14.12) i Podgląd Spedycji (16.12) tak
  let token = '';
  try { token = await tokenDoPlikow(); } catch (e) { return; }
  for (const n of lista) {
    let zal = [];
    try { zal = await API.get(`/api/przystanki/${n.id}/zalaczniki`); } catch (e) { zal = []; }
    const slot = el.querySelector(`[data-nieudany="${n.id}"] .nu-dowody`);
    if (slot) slot.innerHTML = htmlDowodow({ klient_nazwa: n.klient_nazwa, status: 'nieudane', zalaczniki: zal }, token, true);
  }
  podepnijPowiekszenia(el);
}

/* „Ostatnio zatwierdzone trasy (24h)” (napis od 17.12, P-3): zwijana sekcja tylko do odczytu. Punkty z `przyjeto_o` w ostatniej dobie (`/api/zatwierdzone`; starszy serwer: trasy z dzisiaj i wczoraj) (ręcznie albo automatycznie), z dowodami po rozwinięciu. */
function sekcjaZatwierdzonychHtml(punkty, token) {
  if (!punkty.length) return '<div class="male slaby">Przez ostatnią dobę nic nie zostało zatwierdzone.</div>';
  return `<div class="karta">${punkty.map(x => `<div style="padding:9px 0;border-bottom:1px solid var(--ramka)">
      <b>${escHtml(x.klient_nazwa)}</b>
      ${x.status === 'dostarczone' ? ('<span class="plakietka p-dostarczone" style="margin-left:6px">' + ikonka('haczyk') + 'dostarczone</span>')
        : `<span class="plakietka p-nieudane" style="margin-left:6px">${ikonka('zamknij')}${escHtml(x.powod || 'nieudane')}</span>`}
      <span class="plakietka p-oczekuje" style="margin-left:6px">${x.przyjete_auto ? 'zatwierdzone automatycznie' : 'zatwierdzone przez biuro'}</span>
      ${x.zamkniete_auto ? '<span class="plakietka p-oczekuje" style="margin-left:6px">zamknięte automatycznie</span>' : ''}
      <div class="male slaby">${escHtml(x.kierowca_imie || '')} · ${escHtml(dzienNaEkranie(x.data))} · zatwierdzono ${escHtml(dzienNaEkranie(x.przyjeto_o))} ${escHtml(samaGodzina(x.przyjeto_o))}</div>
      ${x.notatka ? `<div class="male">${escHtml(x.notatka)}</div>` : ''}
      ${htmlDowodow(x, token, true)}
      <div class="przyciski" style="margin-top:6px"><button class="maly" data-do-trasy="${x.trasa}">Trasa</button></div>
    </div>`).join('')}</div>`;
}

async function punktyZatwierdzone() {
      // Nowy serwer: jedno lekkie zapytanie (punkty + nazwy plików dowodów). Starszy serwer (404) — stara droga przez trasy.
      try {
        const lekkie = await API.get('/api/zatwierdzone?godzin=24');
        if (Array.isArray(lekkie)) return lekkie;
      } catch (e) { /* stary serwer albo chwilowy błąd — próbujemy starą drogą poniżej */ }
      const teraz = new Date();
      const dwa = n => String(n).padStart(2, '0');
      const f = d => `${d.getFullYear()}-${dwa(d.getMonth() + 1)}-${dwa(d.getDate())} ${dwa(d.getHours())}:${dwa(d.getMinutes())}:${dwa(d.getSeconds())}`;
      const granica = f(new Date(teraz.getTime() - 24 * 3600 * 1000));
      const trasy = [].concat(...await Promise.all([dzisiaj(), przesunDate(dzisiaj(), -1)].map(d => API.get('/api/trasy?data=' + d))));
      const pelne = await Promise.all(trasy.map(t => API.get('/api/trasy/' + t.id).catch(() => null)));
      const punkty = [];
      pelne.filter(Boolean).forEach(t => (t.przystanki || []).forEach(p => {
        if (p.przyjeto_o && p.przyjeto_o >= granica && !p.do_przyjecia && (p.status === 'dostarczone' || p.status === 'nieudane')) {
          punkty.push(Object.assign({}, p, { data: t.data, kierowca_imie: t.kierowca_imie, pojazd_nazwa: t.pojazd_nazwa, trasa: t.id }));
        }
      }));
      punkty.sort((a, b) => String(b.przyjeto_o).localeCompare(String(a.przyjeto_o)));
      return punkty;
}

/* Sekcja jest zwinięta, ale z licznikiem (dane liczymy od razu, w tle); lista i dowody rysują się dopiero po rozwinięciu. */
function podepnijZatwierdzone(blok) {
  if (!blok) return;
  let punkty = null, rysowane = false;
  const licznik = blok.querySelector('#p-zatwierdzone-licznik');
  const wczytaj = punktyZatwierdzone().then(p => {
    punkty = p;
    const ile = filtrujPulpit(p, czytajFiltryPulpitu(), AKCESORIA_PULPITU.zatwierdzone).length;
    if (licznik) { licznik.textContent = ile === p.length ? String(p.length) : ile + ' z ' + p.length; licznik.hidden = false; }
  }).catch(() => { punkty = null; });
  blok.addEventListener('toggle', async () => {
    if (!blok.open || rysowane) return;
    rysowane = true;
    const cel = blok.querySelector('#p-zatwierdzone-tresc');
    cel.textContent = 'Wczytuję…';
    try {
      await wczytaj;
      if (!punkty) throw new Error('brak danych');
      let token = '';
      try { token = await tokenDoPlikow(); } catch (e) { token = ''; }
      const wszystkie = punkty;
      punkty = filtrujPulpit(wszystkie, czytajFiltryPulpitu(), AKCESORIA_PULPITU.zatwierdzone);
      for (const x of punkty) {
        if (Array.isArray(x.zalaczniki)) continue;      // nowy serwer podaje je od razu
        try { x.zalaczniki = await API.get(`/api/przystanki/${x.id}/zalaczniki`); } catch (e) { x.zalaczniki = []; }
      }
      cel.innerHTML = (punkty.length < wszystkie.length
        ? `<div class="male slaby" style="margin-bottom:6px">Filtry ukrywają ${wszystkie.length - punkty.length} z ${wszystkie.length}.</div>` : '')
        + sekcjaZatwierdzonychHtml(punkty, token);
      podepnijPowiekszenia(cel);
      cel.querySelectorAll('[data-do-trasy]').forEach(bt => bt.onclick = () => pokazEkran('trasa', { id: Number(bt.dataset.doTrasy) }));
    } catch (e) {
      rysowane = false;
      cel.textContent = 'Nie udało się wczytać — zamknij i otwórz jeszcze raz.';
    }
  });
}

/* Wiersz dostawy w „Do zatwierdzenia” (T-12 7.12; układ bez „Więcej” — właściciel 17.12: „Nie chcę tu klikać »Więcej«”).
   Jeden układ dla każdej dostawy: w pierwszym rzędzie tekst z lewej i przyciski z prawej, w drugim miniatury dowodów na
   całą szerokość wiersza, wszystkie grupy w jednym rzędzie (przewijanym w poziomie, gdy się nie mieszczą; kliknięcie
   powiększa jak dotąd). Na telefonie: tekst, miniatury, przyciski po dwa. Wszystko, co było pod „Więcej”, jest od razu
   w kolumnie tekstu i zwięźle: „Zamówienie · Towar” w jednej linii, notatka i „Do zabrania” (z tym, kto zabrał)
   tylko wtedy, gdy są; zdjęcia „Do zabrania” od biura dochodzą do rzędu miniatur. Czerwone „Brakuje…”, „bez pełnego dowodu”, płyty i „Zabrane” zostają zaraz pod kierowcą. */
function wierszDoPrzyjecia(x, token, pokazNr) {
  const etykieta = (nazwa, wartosc) => wartosc ? `<span class="slaby">${nazwa}</span> ${escHtml(wartosc)}` : '';
  const pole = (...czesci) => { const tresc = czesci.filter(Boolean).join(' · '); return tresc ? `<div class="dp-pole">${tresc}</div>` : ''; };
  const zal = x.zalaczniki || [];
  const braki = brakiDowodow(x);
  const bezDowodu = bezDowoduPowod(x);
  const miniatury = miniaturyDowodow(zal, 'wz', 'Dokument WZ', token, x.klient_nazwa + ' · WZ')
    + miniaturyDowodow(zal, 'zdjecie', 'Zdjęcia', token, x.klient_nazwa)
    + miniaturyDowodow(zal, 'podpis', 'Podpis', token, [x.klient_nazwa, x.odebral].filter(Boolean).join(' · '))
    + miniaturyDowodow(zal, 'zaladunek', 'Załadunek', token, x.klient_nazwa + ' · załadunek')
    + miniaturyDowodow(zal, 'wz_zaladunek', 'WZ przy załadunku', token, x.klient_nazwa + ' · WZ przy załadunku')
    + miniaturyDowodow(zal, 'do_zabrania', 'Do zabrania (od biura)', token, x.klient_nazwa + ' · do zabrania dodatkowo');
  // Płyty i „Do zabrania” (7.12): zielona plakietka u góry (kto i kiedy w podpowiedzi) albo czerwony brak. Płyty „bez
  // potwierdzenia” (starsza wersja aplikacji) tu pomijamy jak w wierszu trasy — są na karcie punktu.
  const plyty = stanPlytBiura(x, false);
  const zabr = stanZabraniaBiura(x, '');
  return `<div class="dp-wiersz${miniatury ? '' : ' dp-bez-zdjec'}">
        <div class="dp-tekst">
          <b>${escHtml(x.klient_nazwa)}</b>
          ${x.status === 'dostarczone' ? ('<span class="plakietka p-uwaga" style="margin-left:6px">' + ikonka('haczyk') + 'dostarczone</span>')
            : `<span class="plakietka p-nieudane" style="margin-left:6px">${ikonka('zamknij')}${escHtml(x.powod)}</span>`}${
            plyty && plyty.kolor === 'ok' ? `<span class="plakietka p-dostarczone dp-plyty" style="margin-left:6px" title="${escHtml(plyty.pelny + (plyty.kto ? ' — ' + plyty.kto : ''))}">${ikonka('haczyk')}${escHtml(plyty.krotko)}</span>` : ''}${
            zabr && zabr.kolor === 'ok' ? `<span class="plakietka p-dostarczone dp-zabrane" style="margin-left:6px" title="${escHtml('Zabrane — ' + zabr.kto)}">${ikonka('paczka')}zabrane</span>` : ''}
          <div class="male slaby">${pokazNr ? plakietkaNrTrasy({ id: x.trasa }) + ' ' : ''}${escHtml(x.kierowca_imie || '')}${x.pojazd_nazwa ? ' · ' + escHtml(x.pojazd_nazwa) + (x.rejestracja ? ' (' + escHtml(x.rejestracja) + ')' : '') : ''} · ${dzienNaEkranie(x.data)} ${samaGodzina(x.zamkniete_o)}${
            x.odebral ? ' · odebrał: ' + escHtml(x.odebral) : ''}${!token && x.ile_zalacznikow ? (' · ' + ikonka('spinacz')) + x.ile_zalacznikow : ''}</div>
          ${bezDowodu ? `<div class="dp-pole dp-brak">${ikonka('ostrzezenie')}Zakończone bez pełnego dowodu — powód kierowcy: ${escHtml(bezDowodu)}</div>` : ''}
          ${braki.length ? `<div class="dp-pole dp-brak">Brakuje: ${escHtml(braki.join(', '))}</div>` : ''}
          ${plyty && plyty.kolor === 'blad' ? `<div class="dp-pole dp-brak">${ikonka('ostrzezenie')}Płyty NIE potwierdzone${plyty.kto ? ' — ' + escHtml(plyty.kto) : ''}</div>` : ''}
          ${zabr && zabr.kolor !== 'ok' ? `<div class="dp-pole dp-brak">${ikonka('paczka')}„Do zabrania dodatkowo”: „Zabrane” NIE zaznaczone</div>` : ''}
          ${pole(etykieta('Zamówienie:', x.dokument), etykieta('Towar:', x.towar))}${
            bezDowodu ? '' : pole(etykieta('Notatka:', x.notatka))}${
            zabr ? pole(etykieta('Do zabrania:', zabr.opis || 'zdjęcie od biura'), zabr.kolor === 'ok' && zabr.kto ? etykieta('zabrał:', zabr.kto) : '') : ''}
        </div>
        <div class="przyciski dp-akcje">
          <button class="maly" data-przyjmij="${x.id}">${ikonka('haczyk')}Zatwierdź</button>
          <button class="maly" data-zwroc="${x.id}">${ikonka('cofnij')}Zwróć kierowcy</button>
          <button class="maly" data-do-trasy="${x.trasa}">Trasa</button>
        </div>
        ${miniatury ? `<div class="dp-media dp-bok">${miniatury}</div>` : ''}
      </div>`;
}

async function rysujDoPrzyjecia(el, poZmianie) {
  if (!el || jestPodgladem()) return 0;    // zatwierdzanie dostaw jest tylko dla biura
  let lista = [];
  try { lista = await API.get('/api/do-przyjecia'); } catch (e) { el.innerHTML = ''; return 0; }
  if (!lista.length) {
    el.innerHTML = '';
    idyDoPrzyjeciaPulpitu = [];
    // Lista spadła do zera zaraz po ręcznym „Zatwierdź” — jedna reakcja dziennie (nie po automacie serwera; reakcje-trasy.js).
    if (window.ReakcjeTras) { try { ReakcjeTras.biuroListaPusta(dzisiaj()); } catch (e2) { /* bez reakcji */ } }
    return 0;
  }
  // Filtry Pulpitu (kierowca, auto, klient, sortowanie) ograniczają tylko to, co widać; liczba dla kafelka zostaje pełna.
  const wszystkie = lista;
  const widoczna = filtrujPulpit(wszystkie, czytajFiltryPulpitu(), AKCESORIA_PULPITU.przyjecie);
  idyDoPrzyjeciaPulpitu = wszystkie.map(x => x.id);     // B4: nowa dostawa (id spoza zapamiętanych) odsłania ukrytą sekcję
  if (!widoczna.length) {
    el.innerHTML = `<h2 style="margin-top:20px">Do zatwierdzenia
      <span class="plakietka p-uwaga" style="margin-left:6px">0 z ${wszystkie.length}</span>${przyciskUkryjSekcje('przyjecie')}</h2>
      <p class="male slaby">Filtry ukrywają wszystkie dostawy czekające na zatwierdzenie (${wszystkie.length}) — kliknij „Wyczyść filtry”.</p>`;
    zastosujUkryciaPulpitu();
    return wszystkie.length;
  }
  lista = widoczna;
  // Bez tokenu (np. serwer nie odpowiada na plikach) lista działa jak dotąd: liczba załączników zamiast miniatur.
  let token = '';
  try { token = await tokenDoPlikow(); } catch (e) { token = ''; }
  el.innerHTML = `<h2 style="margin-top:20px">Do zatwierdzenia
      <span class="plakietka p-uwaga" style="margin-left:6px">${lista.length === wszystkie.length ? lista.length : lista.length + ' z ' + wszystkie.length}</span>${przyciskUkryjSekcje('przyjecie')}</h2>
    <p class="male slaby" style="margin:0 0 6px">Dostawy zatwierdzają się same 15 minut po zamknięciu całej trasy
      — do tego czasu możesz zwrócić kierowcy to, co trzeba poprawić.</p>
    <div class="karta">${grupyDoPrzyjecia(lista).map(g => `${g.pozycje.length > 1 ? `
      <div class="przyciski" style="justify-content:space-between;align-items:center;padding:8px 0 2px;border-bottom:2px solid var(--ramka)">
        <b>${plakietkaNrTrasy({ id: g.trasa })} ${escHtml(g.nazwa)} <span class="slaby male">· ${g.pozycje.length} ${odmiana(g.pozycje.length, 'dostawa czeka', 'dostawy czekają', 'dostaw czeka')}${
          /* Przycisk zbiorczy zatwierdza tylko dostarczone — nieudane zostają do decyzji przy każdej z osobna. */
          /* Słownik kolorów 16.12 (właściciel): zbiorczy „Zatwierdź dostarczone (N)” zostaje pomarańczowy także przy kilku trasach. */
          g.dostarczone.length > 1 && g.pozycje.length > g.dostarczone.length
            ? ` (${g.pozycje.length - g.dostarczone.length} ${odmiana(g.pozycje.length - g.dostarczone.length, 'nieudana', 'nieudane', 'nieudanych')} — zatwierdź osobno)` : ''}</span></b>
        ${g.dostarczone.length > 1 ? `<button class="maly glowny" data-przyjmij-trase="${g.trasa}">${ikonka('haczyk')}Zatwierdź dostarczone (${g.dostarczone.length})</button>` : ''}
      </div>` : ''}${g.pozycje.map(x => wierszDoPrzyjecia(x, token, g.pozycje.length === 1)).join('')}`).join('')}</div>`;
  el.querySelectorAll('[data-przyjmij]').forEach(bt => bt.onclick = () => {
    const x = lista.find(y => y.id === Number(bt.dataset.przyjmij));
    przyjmijDostawe(Number(bt.dataset.przyjmij), poZmianie, x && x.trasa, x);
  });
  el.querySelectorAll('[data-przyjmij-trase]').forEach(bt => bt.onclick = () => {
    const g = grupyDoPrzyjecia(lista).find(y => y.trasa === Number(bt.dataset.przyjmijTrase));
    if (g) przyjmijDostawyTrasy(g, poZmianie);
  });
  el.querySelectorAll('[data-zwroc]').forEach(bt => bt.onclick = () => {
    const x = lista.find(y => y.id === Number(bt.dataset.zwroc));
    oknoZwrotuDostawy(x.id, x.klient_nazwa, poZmianie, x.trasa, x);
  });
  el.querySelectorAll('[data-do-trasy]').forEach(bt => bt.onclick = () => pokazEkran('trasa', { id: Number(bt.dataset.doTrasy) }));
  podepnijPowiekszenia(el);
  zastosujUkryciaPulpitu();
  return wszystkie.length;                // pulpit pokazuje tę liczbę jako kafelek „Do zatwierdzenia” (pełną, bez filtrów)
}

/* Plan podzielony na auta (właściciel 2026-11-16: „zamiast samochód duży/mały nazwa auta — mały to IVECO, duży to DAF”).
   Każde auto ma własną sekcję z nazwą auta; kolejność = DAF, IVECO, potem reszta alfabetycznie, na końcu trasy bez auta.
   Gdy żadna trasa nie ma auta — zwykła lista jak dotąd, bez nagłówków. */
const KOLEJNOSC_AUT = ['daf', 'iveco'];

function grupyTrasWgAuta(trasy) {
  const wg = new Map();
  trasy.forEach(t => {
    const klucz = t.pojazd ? String(t.pojazd) : '';
    if (!wg.has(klucz)) wg.set(klucz, { nazwa: t.pojazd_nazwa || '', trasy: [] });
    wg.get(klucz).trasy.push(t);
  });
  const miejsce = g => {
    if (!g.nazwa) return 1000;
    const i = KOLEJNOSC_AUT.indexOf(g.nazwa.trim().toLowerCase());
    return i < 0 ? 100 : i;
  };
  return [...wg.values()].sort((a, b) => miejsce(a) - miejsce(b) || a.nazwa.localeCompare(b.nazwa, 'pl'));
}

function kartyTrasWgAuta(trasy) {
  const grupy = grupyTrasWgAuta(trasy);
  // Bez nagłówków tylko gdy żadna trasa nie ma auta; jedno auto też dostaje nagłówek z nazwą.
  if (!grupy.length || (grupy.length === 1 && !grupy[0].nazwa)) return trasy.map(t => kartaTrasyZPrzydzialem(t)).join('');
  return grupy.map(g => `<div class="grupa-rozmiaru">
      <div class="grupa-rozmiaru-tytul">${escHtml(g.nazwa || 'Bez auta')} <span class="slaby">(${g.trasy.length})</span></div>
      ${g.trasy.map(t => kartaTrasyZPrzydzialem(t)).join('')}</div>`).join('');
}

/* Karta trasy na listach biura z listami „Kierowca” i „Auto” pod spodem: przydział jednym wyborem, bez wchodzenia w trasę
   (dawniej 4 kliknięcia). Zapis idzie tą samą drogą co „Zapisz zmiany” w trasie (zapisBiura, więc działa też w kolejce
   podczas aktualizacji serwera), a serwer zmienia tylko to jedno pole. Trasy zakończone i odwołane są bez list;
   konto „podgląd” też. */
function kartaTrasyZPrzydzialem(t, karta = kartaTrasy(t)) {
  if (!kontoBiura() || t.status === 'zakonczona' || t.status === 'odwolana') return karta;
  const auta = (stan.pojazdy || []).filter(b => b.aktywny || b.id === t.pojazd);
  const kierowcy = (stan.kierowcy || []).slice();
  if (t.kierowca && !kierowcy.some(k => k.id === t.kierowca)) kierowcy.push({ id: t.kierowca, imie: t.kierowca_imie || ('Konto nr ' + t.kierowca) });
  // Wybór właściciela 7.12 (T-21): pola „Kierowca” i „Auto” stoją pod kartą tylko, gdy czegoś brakuje. Trasa z kierowcą i autem
  // ma mały przycisk „Zmień przydział”, który odsłania TE SAME pola (ten sam zapis) — lista dnia jest o połowę krótsza.
  // Ostrzeżenie o trasie liczonej bez klucza dla ciężarówki zostaje widoczne także przy zwiniętych polach.
  const zwiniety = !!(t.kierowca && t.pojazd);
  const ostrzezenie = ostrzezenieCiezarowki(t.pojazd);
  return `<div class="trasa-z-przydzialem${zwiniety ? ' zwiniety' : ''}">${zwiniety
      ? `<div class="karta-z-przyciskiem">${karta}<button type="button" class="maly przydzial-pokaz" data-przydzial-pokaz="${t.id}"
          aria-expanded="false" aria-controls="przydzial-${t.id}">Zmień przydział</button></div>` : karta}
      <div class="przydzial" id="przydzial-${t.id}" data-przydzial="${t.id}" data-w-toku="${t.status === 'w_toku' ? '1' : ''}" data-zamkniete="${(t.ile_ok || 0) + (t.ile_nie || 0)}"${zwiniety ? ' hidden' : ''}>
        <label>Kierowca<select data-przydziel="kierowca">
          <option value="">— nie przydzielono —</option>
          ${kierowcy.map(k => `<option value="${k.id}"${t.kierowca === k.id ? ' selected' : ''}>${escHtml(k.imie)}</option>`).join('')}
        </select></label>
        <label>Auto<select data-przydziel="pojazd">
          <option value="">— nie wybrano —</option>
          ${auta.map(b => opcjaBusa(b, t.pojazd === b.id)).join('')}
        </select></label>
        ${zwiniety ? '' : ostrzezenie}
      </div>
      ${zwiniety && ostrzezenie ? `<div class="przydzial przydzial-uwaga">${ostrzezenie}</div>` : ''}
    </div>`;
}

/* Jeden słuchacz na całą stronę: listy tras rysują się od nowa przy każdym filtrze. */
document.addEventListener('change', e => {
  const wybor = e.target.closest && e.target.closest('[data-przydziel]');
  if (wybor) zmienPrzydzial(wybor);
});
/* T-21: „Zmień przydział” odsłania (i chowa) pola pod kartą trasy; samo kliknięcie nic nie zapisuje. */
document.addEventListener('click', e => {
  const przycisk = e.target.closest && e.target.closest('[data-przydzial-pokaz]');
  if (przycisk) przelaczPolaPrzydzialu(przycisk);
});
function przelaczPolaPrzydzialu(przycisk) {
  const pola = przycisk.closest('.trasa-z-przydzialem').querySelector('[data-przydzial]');
  const odslon = pola.hidden;
  pola.hidden = !odslon;
  przycisk.setAttribute('aria-expanded', String(odslon));
  if (odslon) { const pierwsze = pola.querySelector('select'); if (pierwsze) pierwsze.focus(); }
}

async function zmienPrzydzial(wybor) {
  const wiersz = wybor.closest('[data-przydzial]');
  const id = Number(wiersz.dataset.przydzial);
  const pole = wybor.dataset.przydziel;
  const wartosc = wybor.value ? Number(wybor.value) : null;
  const wToku = !!wiersz.dataset.wToku;
  const zamkniete = Number(wiersz.dataset.zamkniete) || 0;
  // Zmiana kierowcy trasy z zamkniętymi punktami zeruje ich załadunek, a trasa w toku jedzie już u kogoś: pytamy jak przy ręcznym zapisie ryzyka.
  const ryzyko = pole === 'kierowca' ? (wToku || zamkniete > 0) : wToku;
  if (ryzyko && !await potwierdz(pole === 'kierowca' ? 'Zmienić kierowcę?' : 'Zmienić auto?',
    wToku ? 'Ta trasa już jedzie — zmiana przełączy ją na inną osobę lub auto w trakcie dnia.'
      : `Na tej trasie ${zamkniete} ${odmiana(zamkniete, 'punkt jest już zamknięty', 'punkty są już zamknięte', 'punktów jest już zamkniętych')} — zmiana kierowcy zeruje załadunek.`,
    { tak: 'Zmień mimo to', nie: 'Wróć', groznie: true })) { odswiezEkran(); return; }
  if (pole === 'pojazd' && wartosc && !await zgodaNaBus(wartosc)) { odswiezEkran(); return; }
  await sprobuj(() => zapisBiura('POST', '/api/trasy', { id, [pole]: wartosc }, {
    opis: (pole === 'kierowca' ? 'zmiana kierowcy' : 'zmiana auta') + ' na trasie nr ' + id,
    zrodla: ['/api/trasy/' + id],
    popraw: (sciezka, d) => {
      if (sciezka !== '/api/trasy/' + id && !sciezka.startsWith('/api/trasy?')) return;
      const k = (stan.kierowcy || []).find(x => x.id === wartosc);
      const b = (stan.pojazdy || []).find(x => x.id === wartosc);
      wPamieci(d, id, x => Object.assign(x, pole === 'kierowca'
        ? { kierowca: wartosc, kierowca_imie: k ? k.imie : null }
        : { pojazd: wartosc, pojazd_nazwa: b ? b.nazwa : null, rejestracja: b ? b.rejestracja : null }));
    },
  }), 'Zapisano');
  odswiezEkran();
}

/* Audyt 22.12 (C2): jeden numer na karcie — plakietka „Nr …”. Dawny kwadrat z liczbą punktów obok plakietki wyglądał jak drugi
   numer trasy; liczba punktów jest w dopisku („z 4 punktów”). */
function kartaTrasy(t) {
  return `<button class="przystanek s-oczekuje" data-trasa="${t.id}" style="border-left-color:${
    t.status === 'zakonczona' ? 'var(--zielony)' : t.status === 'w_toku' ? 'var(--niebieski)' : 'var(--szary)'}">
      <span class="srodek">
        <span class="nazwa nazwa-trasy">${plakietkaNrTrasy(t)}${t.nazwa ? `<span>${escHtml(t.nazwa)}</span>` : ''}</span>
        <span class="adres">${opisTrasyHtml(t)}</span>
        <span class="dopisek">${t.ile_ok} ${odmiana(t.ile_ok, 'dostarczona', 'dostarczone', 'dostarczonych')}${
          t.ile_nie ? ', ' + t.ile_nie + ' ' + odmiana(t.ile_nie, 'nieudana', 'nieudane', 'nieudanych') : ''}
          z ${t.ile} ${escHtml(odmiana(t.ile, 'punktu', 'punktów', 'punktów'))}${t.ile_uwag ? ` · <span class="plakietka p-uwaga">${ikonka('ostrzezenie')}Uwagi w trasie: ${t.ile_uwag}</span>` : ''}${t.ile_do_przyjecia ? ` · <span class="plakietka p-uwaga">${ikonka('klepsydra')}${t.ile_do_przyjecia + ' do zatwierdzenia'}</span>` : ''}${
          t.zaladowane ? ' · ' + plakietkaZaladowane(t) : ''}</span>
      </span>
      <span class="prawo"><span class="plakietka p-${t.status}">${escHtml(etykietaStatusuTrasy(t.status))}</span></span>
    </button>`;
}

/* ---- „Załadowane” (właściciel 18.12): magazyn zrobił w GK Produkcja zadanie „Załaduj auto” ze zdjęciem. Program przynosi z Panelu
   godzinę, osobę i kopię zdjęć — pole `zaladowane: {kiedy, kto[, zdjecia]}` trasy jest tylko, gdy magazyn załadował (starszy
   program albo starszy Panel — pola nie ma i nic się nie rysuje). Na listach plakietka, na ekranie trasy przycisk ze zdjęciem. */
function godzinaZaladunku(z) {
  const m = /[ T](\d{2}:\d{2})/.exec(String((z && z.kiedy) || ''));
  return m ? m[1] : '';
}
function napisZaladowane(z, calaOsoba) {
  if (!z) return '';
  const kto = String(z.kto || '').trim();
  const godz = godzinaZaladunku(z);
  return ['Załadowane' + (godz ? ' ' + godz : ''), calaOsoba ? kto : kto.split(/\s+/)[0]].filter(Boolean).join(' · ');
}
/* `tryb`: '' — lista i Dzień (karta trasy to już przycisk, więc zwykła plakietka), 'krotko' — Tydzień (wąska kolumna: bez osoby,
   pełny opis w podpowiedzi), 'ekran' — ekran trasy: pełna osoba i obok odnośnik „zdjęcie” (jak zdjęcie przy uwadze kierowcy). */
function plakietkaZaladowane(t, tryb) {
  const z = t && t.zaladowane;
  if (!z || typeof z !== 'object') return '';
  const opis = 'Magazyn załadował auto' + (z.kiedy ? ' ' + chwilaNaEkranie(z.kiedy) : '') + (z.kto ? ' · ' + z.kto : '');
  // 'magazyn' (przegląd 18.12 #11, ekran Załadunek kierowcy): „Załadowane przez magazyn HH:MM · imię” zamiast licznika pozycji.
  const napis = tryb === 'krotko' ? napisZaladowane({ kiedy: z.kiedy })
    : tryb === 'magazyn' ? napisZaladowane(z).replace(/^Załadowane/, 'Załadowane przez magazyn') : napisZaladowane(z, tryb === 'ekran');
  return `<span class="plakietka p-dostarczone" data-zaladowane-znak title="${escHtml(opis)}">${ikonka('paczka')}${escHtml(napis)}</span>${
    tryb === 'ekran' && (z.zdjecia || []).length
      ? ` <a href="#" class="zaladowane-zdjecie" data-zaladowane="${escHtml(t.id)}" title="Zobacz zdjęcie załadunku">${ikonka('aparat')}zdjęcie</a>` : ''}`;
}
function oknoZdjeciaZaladowane(t) {
  const z = (t && t.zaladowane) || {};
  okno({
    tytul: 'Załadunek auta · ' + napisNrTrasy(t), ikona: 'paczka',
    tresc: `<div class="karta scisla okno-sekcja" id="zal-blok">
        <div><b>${escHtml(napisZaladowane(z, true))}</b></div>
        ${z.kiedy ? `<div class="male slaby">${escHtml(chwilaNaEkranie(z.kiedy))}</div>` : ''}
        <div class="galeria" data-zaladunek-zdjecia></div>
        <div class="male slaby">Zdjęcie zrobił magazyn w GK Produkcja (zadanie „Załaduj auto”).</div>
      </div>`,
    poOtwarciu: pole => { wstawZdjeciaZaladunku(pole, z); },
    przyciski: [{ napis: 'Zamknij', klik: zamknij => zamknij() }],
  });
}
async function wstawZdjeciaZaladunku(pole, z) {
  const miejsce = pole && pole.querySelector('[data-zaladunek-zdjecia]');
  const pliki = ((z && z.zdjecia) || []).filter(Boolean);
  if (!miejsce || !pliki.length) return;
  let tok;
  try { tok = await tokenDoPlikow(); } catch (e) { miejsce.textContent = 'Zdjęcie nie wczytało się — spróbuj za chwilę.'; return; }
  miejsce.innerHTML = pliki.map((plik, i) => {
    const adres = adresPliku(plik, tok);
    const rodzaj = 'Załadunek auta' + (pliki.length > 1 ? ' ' + (i + 1) : '');
    return `<a class="dowod" href="${escHtml(adres)}" target="_blank" rel="noopener" data-powieksz="${escHtml(adres)}"
        data-rodzaj="${escHtml(rodzaj)}" title="${escHtml(rodzaj)}"><img src="${escHtml(adres)}" alt="${escHtml(rodzaj)}" loading="lazy"></a>`;
  }).join('');
  if (typeof podepnijPowiekszenia === 'function') podepnijPowiekszenia(pole.querySelector('#zal-blok') || pole);
}

/* Biuro dopisuje uwagę za kierowcę (np. po telefonie): ten sam zapis co z telefonu kierowcy, ale od razu na serwerze. */
function oknoDopisaniaUwagi(t) {
  let powod = '';
  okno({
    tytul: 'Dopisz uwagę do trasy',
    ikona: 'ostrzezenie',
    tresc: `
      <div class="chipy">
        ${POWODY_UWAG_TRASY.map(x => `<button type="button" class="chip" data-powod="${x[0]}">${escHtml(x[1])}</button>`).join('')}
      </div>
      <label style="margin-top:10px">Punkt
        <select id="du-punkt"><option value="">— poza punktem —</option>
          ${t.przystanki.filter(p => p.status !== 'odwolany').map(p => `<option value="${p.id}">${escHtml(p.klient_nazwa)}</option>`).join('')}
        </select></label>
      <label>Notatka<textarea id="du-notatka" maxlength="500" placeholder="np. kierowca dzwonił: zamknięty most"></textarea></label>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Dopisz', klasa: 'glowny', klik: async z => {
        if (!powod) { komunikat('Wybierz powód', 'blad'); return; }
        const punkt = document.getElementById('du-punkt').value;
        const w = await sprobuj(() => API.post(`/api/trasy/${t.id}/uwagi`, {
          powod, przystanek: punkt ? Number(punkt) : null, notatka: document.getElementById('du-notatka').value.trim(),
          czas: czasTeraz(),
        }), 'Uwaga dopisana');
        if (w) { z(); pokazEkran('trasa', { id: t.id }); }
      } },
    ],
    poOtwarciu: pole => pole.querySelectorAll('[data-powod]').forEach(b => b.onclick = () => {
      pole.querySelectorAll('[data-powod]').forEach(x => x.classList.remove('wybrany'));
      b.classList.add('wybrany');
      powod = b.dataset.powod;
    }),
  });
}

/* Wyłącznie osoby, które faktycznie jeżdżą. Konto biura na liście „Kierowca"
   kusi, żeby przypisać mu trasę — a taka trasa nie dojedzie do żadnego telefonu. */
async function listaKierowcow() {
  if (!jestBiuro()) return [];
  // Osobny, okrojony wykaz zamiast pełnej listy kont: konta widzi tylko
  // administrator, a trasy układa też biuro i musi wskazać kierowcę.
  if (!stan.kierowcy) stan.kierowcy = await API.get('/api/kierowcy');
  return stan.kierowcy;
}

/* ------------------------------------------- stan aut z GK Flota (GK Transport) */

/* GK Flota prowadzi przeglądy, terminy i usterki. GK Trasy tylko pokazuje jego
   zdanie o aucie: sprawne / uwagi / niesprawne. Bez pary w GK Flota (albo bez
   połączenia) pole flotex jest puste i nic się nie rysuje. Decyzja zostaje
   przy planiście — niesprawne auto da się przypisać, ale po pytaniu.       */
function znacznikFlotexu(f) {
  if (!f) return '';
  if (!f.sprawny) {
    return `<span class="plakietka p-nieudane" title="${escHtml((f.powody || []).join('\n'))}">`
      + (ikonka('ostrzezenie') + 'niesprawne</span>');
  }
  if ((f.uwagi || []).length) {
    return `<span class="plakietka p-uwaga" title="${escHtml(f.uwagi.join('\n'))}">! uwagi</span>`;
  }
  return ('<span class="plakietka p-dostarczone" title="GK Flota: bez zastrzeżeń">' + ikonka('haczyk') + 'sprawne</span>');
}

/* Powody drobnym drukiem pod znacznikiem — title nie działa na telefonie. */
function powodyFlotexu(f) {
  if (!f) return '';
  const lista = !f.sprawny ? (f.powody || []) : (f.uwagi || []);
  return lista.length ? `<div class="male slaby">${lista.map(escHtml).join('<br>')}</div>` : '';
}

/* Ciężarówkę liczymy profilem ciężarowym OpenRouteService; bez klucza mapa pokazuje trasę osobową, więc mówimy o tym
   wprost przy aucie (serwer ustawia `brak_klucza_ors` tylko przy aucie ciężarowym). */
const OSTRZEZENIE_BEZ_KLUCZA_ORS = 'Trasa liczona dla osobowego — brak klucza OpenRouteService; dla ciężarówki może być nieprawdziwa.';

function ostrzezenieCiezarowki(idAuta) {
  const b = idAuta && (stan.pojazdy || []).find(x => x.id === Number(idAuta));
  return b && b.brak_klucza_ors
    ? `<div class="wstega uwaga">${ikonka('ostrzezenie')}${OSTRZEZENIE_BEZ_KLUCZA_ORS}</div>` : '';
}

/* ---- Droga dla ciężarówki i drogi płatne (14.12.2026, decyzje właściciela: domyślnie zawsze droga darmowa, płatną wybiera
   się ręcznie; ciężarówka to auto z typem „ciężarowe”, auto wyglądające na ciężarówkę dostaje ostrzeżenie, co zrobić).
   Serwer liczy oba warianty w „Pokaż przebieg po drogach” (pole „drogi”) i zapamiętuje wybór przy trasie (/drogi). */
function czasDrogi(minuty) { return godzinyMinuty(Number(minuty) || 0); }
// 14.12: serwer liczy km płatne w tle po każdej zmianie trasy; gdy się nie uda — ten napis zamiast starej liczby (kierowca nic).
const NAPIS_DROGI_SPRAWDZ = 'drogę trzeba sprawdzić ponownie (kliknij „Pokaż przebieg po drogach”)';
function htmlDrogiTrasy(t) {
  const d = t.droga_auta;
  if (!d) return '';                                     // starszy serwer — bez zdania
  const platne = Number(t.drogi_platne) === 1;
  return `<div class="drogi-trasy">${wstegiOstrzezen(d.ostrzezenia)}<div class="male"><b>${escHtml(d.napis)}</b> · ${platne
    ? 'drogi płatne dozwolone' : 'drogami darmowymi (domyślnie)'}${t.drogi_do_sprawdzenia
    ? ` · <span class="tekst-uwaga" id="tr-drogi-sprawdz">${NAPIS_DROGI_SPRAWDZ}</span>`
    : t.platne_km > 0 ? ` · <span class="tekst-uwaga">odcinek płatny ${liczbaPl(t.platne_km)} km</span>` : ''}</div></div>`;
}
function htmlWariantowDrog(d, edycja) {
  if (!d) return '';
  if (!d.sprawdzone) return (d.zdania || []).map(z => `<div class="male slaby">${escHtml(z)}</div>`).join('');
  const wiersz = (klucz, x, napis) => x ? `<label class="plaska drogi-wariant"><input type="radio" name="tr-drogi" value="${klucz}"${
    d.wybrana === (klucz === '1' ? 'platna' : 'darmowa') ? ' checked' : ''}${edycja ? '' : ' disabled'}> <span>${napis}: <b>${liczbaPl(x.km)} km</b>, ${
    czasDrogi(x.minuty)}${x.platne_km > 0 ? ` (płatne ${liczbaPl(x.platne_km)} km)` : ''}</span></label>` : '';   // jeden <span>: etykieta „plaska” to flex z odstępem
  if (!d.platna) return '<div class="male slaby drogi-warianty">Ta droga nie ma odcinków płatnych.</div>';
  return `<div class="drogi-warianty" role="radiogroup" aria-label="Drogi płatne">${wstegiOstrzezen(d.zdania)}${
    wiersz('0', d.darmowa, 'Drogą darmową')}${wiersz('1', d.platna, 'Z drogami płatnymi')}</div>`;
}
function podepnijWariantyDrog(pole, t, d, rysuj) {
  pole.querySelectorAll('input[name="tr-drogi"]').forEach(r => r.onchange = async () => {
    const platne = Number(r.value);
    const w = await sprobuj(() => API.post(`/api/trasy/${t.id}/drogi`, { platne }));
    if (!w) return;
    t.drogi_platne = platne;
    t.platne_km = platne ? (d.platna && d.platna.platne_km) : 0;
    const x = platne ? d.platna : d.darmowa;
    if (x && x.linia) rysuj(x.linia);
    const linia = document.querySelector('.drogi-trasy');
    if (linia) linia.outerHTML = htmlDrogiTrasy(t);
    komunikat(platne ? 'Trasa z drogami płatnymi' : 'Trasa drogami darmowymi', 'ok');
  });
}

function wstegiOstrzezen(lista) {
  return (lista || []).map(o => `<div class="wstega uwaga">${ikonka('ostrzezenie')}${escHtml(o)}</div>`).join('');
}

function opcjaBusa(b, wybrany) {
  const zly = b.flotex && !b.flotex.sprawny;
  return `<option value="${b.id}" ${wybrany ? 'selected' : ''}>${zly ? 'Uwaga: ' : ''}${escHtml(b.nazwa)}${
    b.rejestracja ? ' · ' + escHtml(b.rejestracja) : ''}${zly ? ' — niesprawne' : ''}</option>`;
}

/* Pytanie przed przypisaniem auta, które GK Flota uznała za niesprawne.
   true = można zapisywać. Serwer niczego nie blokuje — to jest ostrzeżenie. */
async function zgodaNaBus(idBusa) {
  const b = stan.pojazdy.find(x => x.id === Number(idBusa));
  const f = b && b.flotex;
  if (!f || f.sprawny) return true;
  return potwierdz('Auto niesprawne',
    `GK Flota: auto ${b.rejestracja || b.nazwa} jest niesprawne — `
    + `${(f.powody || []).join('; ') || 'bez podanego powodu'}. Przypisać mimo to?`,
    { tak: 'Przypisz mimo to', nie: 'Wybiorę inne', groznie: true });
}

/* „+ Nowa trasa” (decyzja właściciela 17.12.2026: „wszystko ustawić na jednym ekranie”): każde wejście otwiera od razu
   ekran trasy, bez okna i bez drugiego ekranu. Dzień przychodzi z miejsca, z którego kliknięto (lista dnia, kolumna
   tygodnia, Kalendarz, Pulpit), układ jest domyślny. Ekran nowej trasy to SZKIC w tej przeglądarce (szkic formularza
   „nowa-trasa-ekran”): na serwerze nic nie powstaje, dopóki biuro nie kliknie „Utwórz trasę” albo nie doda pierwszych
   punktów — porzucony ekran nie zostawia pustej trasy w planie. Konto bez praw biura (podgląd) trafia na listę dnia. */
function nowaTrasa(data) {
  const dzien = /^\d{4}-\d{2}-\d{2}$/.test(String(data || '')) ? data : dzisiaj();
  if (!kontoBiura()) return pokazEkran('trasy', { data: dzien });
  return pokazEkran('trasa', { nowa: { data: dzien } });
}

/* ------------------------------------------------- jedna trasa: edytor */

/* Pola trasy: klucz w zapisie POST /api/trasy → id pola na ekranie (te same id co dotąd, szkic i testy je znają). */
const POLA_TRASY = [['data', 'tr-data'], ['wyjazd_o', 'tr-wyjazd'], ['kierowca', 'tr-kierowca'], ['pojazd', 'tr-pojazd'],
  ['baza', 'tr-baza'], ['uklad', 'tr-uklad'], ['uwagi', 'tr-uwagi'], ['nazwa', 'tr-nazwa']];
const FILTR_POL_TRASY = /^tr-(data|kierowca|pojazd|nazwa|uwagi|wyjazd|baza|uklad)$/;

/* Wartość pola w postaci, w jakiej idzie do serwera (jak dawne „Zapisz zmiany”). */
function wartoscPolaTrasy(klucz, el) {
  const v = el.value;
  if (klucz === 'kierowca' || klucz === 'pojazd' || klucz === 'baza') return v ? Number(v) : null;
  if (klucz === 'uwagi' || klucz === 'nazwa') return v.trim();
  return v || '';
}

/* Pasek pól na wierzchu ekranu trasy — ten sam dla nowej i istniejącej trasy. Kolejność z decyzji właściciela: Dzień,
   Godzina wyjazdu, Kierowca, Auto, Miejsce wyjazdu, Układ; pod nimi Uwagi dla kierowcy. Trasa zakończona i odwołana:
   pola tylko do odczytu (jak listy przydziału, które takich tras nie mają). */
function polaTrasyHtml(t, kierowcy, busy, tylkoOdczyt) {
  const wyl = tylkoOdczyt ? ' disabled' : '';
  const ludzie = kierowcy.slice();
  if (t.kierowca && !ludzie.some(k => k.id === t.kierowca)) ludzie.push({ id: t.kierowca, imie: t.kierowca_imie || ('Konto nr ' + t.kierowca) });
  return `<div class="trasa-pola" id="tr-pola">
          <label>Dzień<input type="date" id="tr-data" value="${escHtml(t.data || '')}"${wyl}></label>
          <label>Godzina wyjazdu<input type="time" id="tr-wyjazd" value="${escHtml(t.wyjazd_o || '')}"
                 aria-describedby="tr-pola-opis"${wyl}></label>
          <label>Kierowca
            <select id="tr-kierowca"${wyl}>
              <option value="">— nie przydzielono —</option>
              ${ludzie.map(k => `<option value="${k.id}" ${t.kierowca === k.id ? 'selected' : ''}>${escHtml(k.imie)}</option>`).join('')}
            </select></label>
          <label>Auto
            <select id="tr-pojazd"${wyl}>
              <option value="">— nie wybrano —</option>
              ${busy.map(b => opcjaBusa(b, t.pojazd === b.id)).join('')}
            </select></label>
          <label>Miejsce wyjazdu
            <select id="tr-baza"${wyl}>
              <option value="">— ${escHtml(t.baza_nazwa && !t.baza ? t.baza_nazwa : 'domyślne miejsce')} —</option>
              ${(stan.lokalizacje || []).filter(l => l.aktywna !== 0 || l.id === t.baza).map(l =>
                `<option value="${l.id}" ${t.baza === l.id ? 'selected' : ''}>${escHtml(l.nazwa)}</option>`).join('')}
            </select></label>
          <label>Układ
            <select id="tr-uklad"${wyl}>${opcjeUkladu(t.uklad)}</select></label>
        </div>
        <label class="trasa-uwagi">Uwagi dla kierowcy <span class="slaby">(widzi je na górze ekranu)</span>
          <textarea id="tr-uwagi" rows="2"${wyl}>${escHtml(t.uwagi || '')}</textarea></label>
        <p class="male slaby trasa-pola-opis" id="tr-pola-opis">${tylkoOdczyt
          ? (t.status === 'odwolana' ? 'Trasa odwołana' : 'Trasa zakończona') + ' — dane tylko do odczytu.'
          : `${t.id ? '<span id="tr-zapis-stan" aria-live="polite">Zmiany zapisują się same.</span> ' : ''}Pusta godzina = z Ustawień (${
            escHtml(stan.ustawienia.godzina_wyjazdu || '08:00')}). Między naszymi magazynami wybierz układ „Bez bazy”.`}</p>`;
}

/* Nagłówek karty trasy: numer, stan i postęp — dane do zmiany stoją pod nim w polach (bez „Zmień dane trasy”). */
function naglowekTrasy(t) {
  const punkty = t.przystanki.filter(p => p.status !== 'odwolany');
  const ok = punkty.filter(p => p.status === 'dostarczone').length;
  const nie = punkty.filter(p => p.status === 'nieudane').length;
  const postep = punkty.length ? `${ok} z ${punkty.length} ${odmiana(punkty.length, 'punktu', 'punktów', 'punktów')} ${
    odmiana(ok, 'dostarczony', 'dostarczone', 'dostarczonych')}${nie ? ', ' + nie + ' ' + odmiana(nie, 'nieudany', 'nieudane', 'nieudanych') : ''}`
    : 'bez punktów';
  return `<div class="trasa-skrot">
          <div class="trasa-skrot-opis">
            <div class="trasa-skrot-glowne">${plakietkaNrTrasy(t)}${t.nazwa ? `<b>${escHtml(t.nazwa)}</b>` : ''}
              <span class="plakietka p-${escHtml(t.status)}">${escHtml(etykietaStatusuTrasy(t.status))}</span>
              ${plakietkaZaladowane(t, 'ekran')}
              <span class="male slaby trasa-postep">${postep}</span></div>
          </div>
          <div class="przyciski">
            <button type="button" class="maly" id="tr-mapa-link">${ikonka('mapa')}Wyślij do Google Maps</button>
            <button type="button" class="maly" id="tr-os-akcji">Przebieg trasy — kto i co</button>
          </div>
        </div>`;
}

/* Zapis sam po zmianie pola istniejącej trasy: POST /api/trasy z JEDNYM polem (serwer zmienia tylko to, co przyszło),
   przez zapisBiura — więc działa też w kolejce podczas aktualizacji serwera, jak dawne „Zapisz zmiany” i listy
   przydziału. Listy wyboru zapisują się od razu, dzień i godzina po chwili bez pisania albo przy wyjściu z pola
   (przeglądarka zgłasza zmianę już w trakcie wpisywania cyfr), uwagi i nazwa przy wyjściu z pola. Pytania jak przy
   listach przydziału: zmiana kierowcy trasy w toku albo z zamkniętymi punktami, auta trasy w toku i auto niesprawne
   w GK Flocie (zgodaNaBus); zmiana dnia trasy w toku albo z załadunkiem (zeruje załadunek). Zapisy idą po kolei. */
function podepnijAutozapisTrasy(pole, t) {
  const zapisane = {};                 // ostatnia zapisana wartość pola (tekst z formularza)
  const zegary = {};
  let kolejka = Promise.resolve();
  let przerysuj = false;
  const stanZapisu = napis => { const s = pole.querySelector('#tr-zapis-stan'); if (s) s.textContent = napis; };
  const zamkniete = t.przystanki.filter(p => p.status === 'dostarczone' || p.status === 'nieudane').length;
  const zaladowane = t.przystanki.filter(p => p.status === 'oczekuje' && p.zaladowano_o).length;
  const wToku = t.status === 'w_toku';
  async function zgoda(klucz, wartosc) {
    if (klucz === 'kierowca' && (wToku || zamkniete > 0)) {
      return potwierdz('Zmienić kierowcę?', wToku ? 'Ta trasa już jedzie — zmiana przełączy ją na inną osobę w trakcie dnia.'
        : `Na tej trasie ${zamkniete} ${odmiana(zamkniete, 'punkt jest już zamknięty', 'punkty są już zamknięte', 'punktów jest już zamkniętych')} — zmiana kierowcy zeruje załadunek.`,
      { tak: 'Zmień mimo to', nie: 'Wróć', groznie: true });
    }
    if (klucz === 'pojazd') {
      if (wToku && !await potwierdz('Zmienić auto?', 'Ta trasa już jedzie — zmiana przełączy ją na inne auto w trakcie dnia.',
        { tak: 'Zmień mimo to', nie: 'Wróć', groznie: true })) return false;
      return !wartosc || zgodaNaBus(wartosc);
    }
    if (klucz === 'data' && (wToku || zaladowane > 0)) {
      return potwierdz('Zmienić dzień trasy?', wToku ? 'Ta trasa już jedzie — zmiana dnia przeniesie ją z dzisiejszego planu.'
        : `${zaladowane} ${odmiana(zaladowane, 'punkt ma', 'punkty mają', 'punktów ma')} potwierdzony załadunek — zmiana dnia go zeruje.`,
      { tak: 'Zmień mimo to', nie: 'Wróć', groznie: true });
    }
    return true;
  }
  async function zapisz(klucz, el) {
    if (el.value === zapisane[klucz]) return;
    if (klucz === 'data' && !/^20\d{2}-\d{2}-\d{2}$/.test(el.value)) return;     // dzień w trakcie wpisywania
    if (klucz === 'wyjazd_o' && el.value && !/^\d{2}:\d{2}$/.test(el.value)) return;
    const wartosc = wartoscPolaTrasy(klucz, el);
    if (!await zgoda(klucz, wartosc)) { el.value = zapisane[klucz]; Szkice.usun('trasa-' + t.id); return; }
    stanZapisu('Zapisuję…');
    const w = await sprobuj(() => zapisBiura('POST', '/api/trasy', { id: t.id, [klucz]: wartosc }, {
      opis: 'zmiana trasy nr ' + t.id + ' (' + ({ data: 'dzień', wyjazd_o: 'godzina wyjazdu', kierowca: 'kierowca', pojazd: 'auto',
        baza: 'miejsce wyjazdu', uklad: 'układ', uwagi: 'uwagi', nazwa: 'nazwa' })[klucz] + ')',
      zrodla: ['/api/trasy/' + t.id],
      popraw: (sciezka, d) => {
        if (sciezka !== '/api/trasy/' + t.id && !sciezka.startsWith('/api/trasy?')) return;
        const k = klucz === 'kierowca' ? (stan.kierowcy || []).find(x => x.id === wartosc) : null;
        const b = klucz === 'pojazd' ? (stan.pojazdy || []).find(x => x.id === wartosc) : null;
        wPamieci(d, t.id, x => Object.assign(x, { [klucz]: wartosc },
          klucz === 'kierowca' ? { kierowca_imie: k ? k.imie : (wartosc ? x.kierowca_imie : null) } : {},
          klucz === 'pojazd' ? { pojazd_nazwa: b ? b.nazwa : null, rejestracja: b ? b.rejestracja : null } : {}));
      },
    }), 'Zapisane');
    if (!w) { stanZapisu('Nie zapisano — popraw pole i spróbuj jeszcze raz.'); return; }
    zapisane[klucz] = el.value;
    Object.assign(t, { [klucz]: wartosc });
    Szkice.usun('trasa-' + t.id);
    stanZapisu(w.wKolejce ? KOMUNIKAT_KOLEJKI_BIURA : 'Zapisane ' + samaGodzina(czasTeraz()));
    // Nazwa i uwagi niczego na ekranie nie przeliczają; reszta zmienia godziny, kilometry, stan auta albo tytuł.
    if (klucz !== 'uwagi' && klucz !== 'nazwa') przerysuj = true;
    if (klucz === 'nazwa') document.getElementById('tytul-ekranu').textContent =
      napisNrTrasy(t) + ' · ' + (t.nazwa || 'Trasa') + ' · ' + dzienNaEkranie(t.data);
  }
  function wKolejce(klucz, el) {
    clearTimeout(zegary[klucz]);
    kolejka = kolejka.then(() => zapisz(klucz, el)).catch(() => {}).then(async () => {
      // Przerysowanie dopiero, gdy nic już nie czeka i nikt nie pisze w polu (inaczej zabralibyśmy kursor spod palca).
      if (!przerysuj || Object.values(zegary).some(Boolean) || stan.ekran !== 'trasa' || trasaWEdycji !== t) return;
      const aktywny = document.activeElement;
      if (document.body.classList.contains('okno-otwarte') || (aktywny && /^(INPUT|TEXTAREA)$/.test(aktywny.tagName))) return;
      przerysuj = false;
      const y = window.scrollY, fokus = aktywny && aktywny.id;
      await pokazEkran('trasa', { id: t.id });
      window.scrollTo(0, y);
      const znowu = fokus && document.getElementById(fokus);
      if (znowu && znowu.focus) znowu.focus({ preventScroll: true });
    });
    return kolejka;
  }
  POLA_TRASY.forEach(([klucz, id]) => {
    const el = pole.querySelector('#' + id);
    if (!el || el.disabled) return;
    zapisane[klucz] = el.value;
    const zPauza = el.type === 'date' || el.type === 'time';
    if (zPauza) {
      el.addEventListener('change', () => {
        clearTimeout(zegary[klucz]);
        zegary[klucz] = setTimeout(() => { zegary[klucz] = 0; wKolejce(klucz, el); }, 900);
      });
      el.addEventListener('blur', () => { if (zegary[klucz]) { zegary[klucz] = 0; wKolejce(klucz, el); } });
    } else {
      el.addEventListener('change', () => wKolejce(klucz, el));
    }
    // Wyjście z pola po przerwanym przerysowaniu (kursor stał w polu) — teraz ekran może się odświeżyć.
    el.addEventListener('blur', () => { if (przerysuj) setTimeout(() => { if (przerysuj && !zegary[klucz]) wKolejce(klucz, el); }, 0); });
  });
  // Szkic zostaje tylko dla uwag i nazwy (pisanie przed wyjściem z pola) — listy, dzień i godzina zapisują się od razu,
  // a szkic z nimi przywracałby po czasie stare wartości ponad cudze zmiany. Wrócony szkic sam się zapisuje (change).
  return Szkice.przypnij(pole, 'trasa-' + t.id, { filtr: /^tr-(uwagi|nazwa)$/ });
}

/* Dane nowej trasy z pól ekranu — w kształcie dawnego okna „Nowa trasa” (POST /api/trasy bez id). */
function daneNowejTrasy(pole) {
  const d = {};
  POLA_TRASY.forEach(([klucz, id]) => { const el = pole.querySelector('#' + id); if (el) d[klucz] = wartoscPolaTrasy(klucz, el); });
  return d;
}

/* Założenie nowej trasy na serwerze — tylko przy działającym programie (nowych obiektów bez serwera nie zakładamy).
   Zwraca trasę albo null (komunikat już pokazany). */
async function utworzTraseZEkranu(pole) {
  if (bezProgramu.od || !navigator.onLine) {
    komunikat('Bez połączenia z programem nowej trasy nie założysz. Wpisane dane zostają na tym ekranie — '
      + 'spróbuj, gdy program wróci.', 'blad');
    return null;
  }
  const dane = daneNowejTrasy(pole);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dane.data || '')) { komunikat('Wybierz dzień trasy', 'blad'); return null; }
  return sprobuj(() => API.post('/api/trasy', dane));
}

/* Ekran nowej trasy (szkic): te same pola co trasa, pod nimi punkty. Nic nie idzie do serwera, dopóki biuro nie kliknie
   „Utwórz trasę” albo „Dodaj zaznaczone” w oknie punktów — wtedy jednym ruchem powstaje trasa (z polami z ekranu)
   i dopisują się punkty. Potem ekran zachowuje się jak zwykła trasa (zapis sam po każdej zmianie). */
async function rysujNowaTrase(pole, param) {
  trasaWEdycji = null;
  const data = param.nowa.data || dzisiaj();
  document.getElementById('tytul-ekranu').textContent = 'Nowa trasa · ' + dzienNaEkranie(data);
  const kierowcy = await listaKierowcow();
  stan.pojazdy = await API.get('/api/pojazdy').catch(() => stan.pojazdy);
  await odswiezLokalizacje();
  const t = { data, uklad: 'baza_baza', przystanki: [], status: 'planowana' };
  pole.innerHTML = `
      <div class="pasek-narzedzi pasek-wstecz"><button type="button" id="tr-wroc">${ikonka('strzalka-lewo')}Wszystkie trasy</button></div>
      <div class="karta trasa-dane trasa-nowa">
        <div class="trasa-skrot"><div class="trasa-skrot-opis"><div class="trasa-skrot-glowne"><b>Nowa trasa</b>
          <span class="plakietka p-oczekuje">jeszcze nie zapisana</span></div>
          <div class="male slaby">Trasa powstanie po kliknięciu „Utwórz trasę” albo po dodaniu pierwszych punktów.</div></div></div>
        ${polaTrasyHtml(t, kierowcy, stan.pojazdy.filter(p => p.aktywny), false)}
        <details class="zaawansowane wiecej-trasy" id="tr-wiecej">
          <summary><span class="znak-zwiniecia">${ikonka('szewron-prawo')}</span> Nazwa trasy <span class="slaby">(nieobowiązkowa)</span></summary>
          <label>Nazwa <span class="slaby">(np. „Wschód”, „Poranna”)</span><input id="tr-nazwa" placeholder="nieobowiązkowa"></label>
        </details>
        <div class="przyciski trasa-nowa-przyciski">
          <button type="button" class="glowny" id="tr-utworz">Utwórz trasę</button>
          <button type="button" id="tr-porzuc">Anuluj</button>
        </div>
      </div>
      <div class="karta">
        <div class="karta-gora">
          <h2>Punkty (0)</h2>
          <div class="przyciski"><button class="maly glowny" id="tr-dodaj">+ Dodaj punkty</button></div>
        </div>
        <div id="tr-lista"><div class="pusto">Brak punktów. Dodaj klientów albo nasze miejsca — trasa zapisze się razem z nimi.</div></div>
      </div>`;
  // „Anuluj” i „Wszystkie trasy” porzucają szkic (jak zamknięcie dawnego okna); odświeżenie strony go zachowuje.
  const wroc = () => { Szkice.usun('nowa-trasa-ekran'); pokazEkran('trasy', { data: (pole.querySelector('#tr-data') || {}).value || data }); };
  pole.querySelector('#tr-wroc').onclick = wroc;
  pole.querySelector('#tr-porzuc').onclick = wroc;
  // Dzień z pola idzie do tytułu i do pytania o klientów, którzy mają już dostawę tego dnia (okno punktów).
  pole.querySelector('#tr-data').addEventListener('change', e => {
    if (!/^20\d{2}-\d{2}-\d{2}$/.test(e.target.value)) return;
    t.data = e.target.value;
    document.getElementById('tytul-ekranu').textContent = 'Nowa trasa · ' + dzienNaEkranie(t.data);
  });
  // Ostrzeżenie o aucie niesprawnym w GK Flocie zaraz przy wyborze (jak dawniej w oknie przy „Utwórz”).
  let auto = '';
  pole.querySelector('#tr-pojazd').addEventListener('change', async e => {
    const wybor = e.target.value;
    if (wybor && wybor !== auto && !await zgodaNaBus(wybor)) { e.target.value = auto; e.target.dispatchEvent(new Event('change', { bubbles: true })); return; }
    auto = e.target.value;
  });
  const gotowa = nowa => { Szkice.usun('nowa-trasa-ekran'); return pokazEkran('trasa', { id: nowa.id }); };
  pole.querySelector('#tr-utworz').onclick = async () => {
    const nowa = await utworzTraseZEkranu(pole);
    if (nowa) { komunikat('Trasa utworzona', 'ok'); gotowa(nowa); }
  };
  pole.querySelector('#tr-dodaj').onclick = () => oknoDodawaniaKlientow(t, {
    // Trasa powstaje dopiero przy „Dodaj zaznaczone” — zamknięte okno nie zostawia pustej trasy.
    utworz: async () => utworzTraseZEkranu(pole),
    poDodaniu: gotowa,
  });
  return Szkice.przypnij(pole, 'nowa-trasa-ekran', { filtr: FILTR_POL_TRASY });
}

EKRANY.trasa = {
  tytul: 'Trasa',
  async rysuj(pole, param) {
    if (param.nowa) return kontoBiura() ? rysujNowaTrase(pole, param) : pokazEkran('trasy', { data: param.nowa.data });
    const id = param.id || (trasaWEdycji && trasaWEdycji.id);
    if (!id) return pokazEkran('trasy');
    // 18.12: numer rysowania z pokazEkran — po każdym „await” sprawdzamy, że nikt nie zaczął w tym czasie nowszego rysowania
    // (szybka zmiana dnia albo trasy); starsze rysowanie nie nadpisuje wtedy tytułu ani treści nowszego ekranu.
    const nr = numerRysowaniaEkranu;
    const t = await API.get('/api/trasy/' + id);
    if (nr !== numerRysowaniaEkranu) return;
    trasaWEdycji = t;
    const admin = kontoBiura();      // podgląd tras dostaje ten sam widok co kierowca: bez pól i przycisków zmian
    document.getElementById('tytul-ekranu').textContent =
      napisNrTrasy(t) + ' · ' + (t.nazwa || 'Trasa') + ' · ' + dzienNaEkranie(t.data);

    const kierowcy = await listaKierowcow();
    // Świeży stan aut: GK Flota mogła od rana uznać któreś za niesprawne.
    if (admin) stan.pojazdy = await API.get('/api/pojazdy').catch(() => stan.pojazdy);
    if (nr !== numerRysowaniaEkranu) return;
    const busy = stan.pojazdy.filter(p => p.aktywny || p.id === t.pojazd);
    ETA.policz(t);
    ETA.pilnuj(t);                   // godziny punktów i koniec trasy idą z zegarem (co minutę)
    // …a zegar musi liczyć od świeżego postępu punktów, nie od chwili otwarcia ekranu (odswiezTraseZProgramu).
    if (!zegarTrasyBiura) zegarTrasyBiura = setInterval(odswiezTraseZProgramu, 120000);
    const zywo = czasTrasyNaZywo(t);
    const przebieg = przebiegZakonczonej(t);       // A2: zakończona — to, co było naprawdę, zamiast planu
    // Audyt 22.12 (A2, decyzja właściciela „zablokuj”): zakończona i odwołana trasa naprawdę tylko do odczytu — bez „+ Dodaj
    // punkty”, „Zaproponuj kolejność” i „Dopisz uwagę” (serwer i tak odmawia 409 na zakończonej). Zwrot dostawy otwiera punkt
    // i trasa wraca do „w toku” — wtedy przyciski wracają.
    const zmiany = admin && t.status !== 'zakonczona' && t.status !== 'odwolana';

    pole.innerHTML = `
      <div class="pasek-narzedzi pasek-wstecz"><button type="button" id="tr-wroc">${ikonka('strzalka-lewo')}Wszystkie trasy</button></div>
      ${t.status === 'odwolana' ? `<div class="wstega uwaga">Trasa odwołana — nie ma jej
        w planie ani w telefonie kierowcy. Zostaje w historii razem z dowodami.</div>` : ''}

      ${admin ? `<div class="karta trasa-dane">
        ${t.flotex && !t.flotex.sprawny ? `<div class="wstega blad">${ikonka('ostrzezenie')}GK Flota: auto
          ${escHtml(t.rejestracja || t.pojazd_nazwa || '')} jest niesprawne —
          ${escHtml((t.flotex.powody || []).join('; ') || 'bez podanego powodu')}.</div>` : ''}
        ${ostrzezenieCiezarowki(t.pojazd)}
        ${naglowekTrasy(t)}
        ${polaTrasyHtml(t, kierowcy, busy, t.status === 'zakonczona' || t.status === 'odwolana')}
        <details class="zaawansowane wiecej-trasy" id="tr-wiecej">
          <summary><span class="znak-zwiniecia">${ikonka('szewron-prawo')}</span> Nazwa trasy i inne czynności</summary>
          <label>Nazwa<input id="tr-nazwa" value="${escHtml(t.nazwa || '')}" placeholder="nieobowiązkowa"${
            t.status === 'zakonczona' || t.status === 'odwolana' ? ' disabled' : ''}></label>
          <div class="przyciski">
            <button class="maly" id="tr-szablon">Dodaj do zapisanych tras</button>
            <button class="maly" id="tr-kopiuj">Kopiuj na inny dzień</button>
            ${t.status === 'odwolana' ? '' : '<button class="maly niszczacy" id="tr-odwolaj">Odwołaj trasę</button>'}
            ${jestAdministratorem() ? '<button class="maly niszczacy" id="tr-usun">Usuń trasę</button>' : ''}
          </div>
        </details>
      </div>` : `<div class="karta scisla">
        <div class="nazwa-trasy">${plakietkaNrTrasy(t)}<span>${opisTrasyHtml(t)}</span>${plakietkaZaladowane(t, 'ekran')}</div>
        ${t.uwagi ? `<div class="wstega info" style="margin:10px 0 0">${ikonka('pinezka')}${escHtml(t.uwagi)}</div>` : ''}
      </div>`}

      ${!(t.uwagi_trasy || []).length && zmiany
        /* Decyzja 8.12 (D3): bez uwag jedna szara linia zamiast pustej karty (~200 px przed listą punktów); „Dopisz uwagę” zostaje. */
        ? `<div class="uwagi-brak male slaby" id="tr-uwagi-brak">Uwag z trasy brak
            <button class="maly" id="tr-uwaga-dopisz">${ikonka('plus')}Dopisz uwagę</button></div>`
        : (t.uwagi_trasy || []).length ? `<div class="karta" id="tr-uwagi-trasy">
        <div class="karta-gora"><h2>Uwagi w trasie (${(t.uwagi_trasy || []).length})</h2>
          ${zmiany ? '<button class="maly" id="tr-uwaga-dopisz">' + ikonka('plus') + 'Dopisz uwagę</button>' : ''}
        </div>
        ${(t.uwagi_trasy || []).map(u => `<div class="wstega uwaga" style="margin:6px 0">
          <b>${escHtml(samaGodzina(u.czas_serwera))} · ${escHtml(u.powod_nazwa || u.powod)}</b>${
            u.klient_nazwa ? ' · ' + escHtml(u.klient_nazwa) : ''}${u.notatka ? '<br>' + escHtml(u.notatka) : ''}${
            u.autor_imie && u.autor_imie !== t.kierowca_imie ? `<br><span class="male slaby">dopisał(a): ${escHtml(u.autor_imie)}</span>` : ''}${
            u.zdjecie ? ` <a href="#" data-uwaga-zdjecie="${escHtml(u.zdjecie)}">${ikonka('aparat')}zdjęcie</a>` : ''}</div>`).join('')
          || '<div class="pusto">Kierowca nie zgłosił uwag na tej trasie.</div>'}
        ${(t.uwagi_trasy || []).length ? '<div class="male slaby">Informacja dla biura — plan i godziny trasy same się nie zmieniają.</div>' : ''}
      </div>` : ''}

      <div class="karta">
        <div class="karta-gora">
          <h2>Punkty (${t.przystanki.length})</h2>
          ${zmiany ? `<div class="przyciski">
            <button class="maly glowny" id="tr-dodaj">+ Dodaj punkty</button>
            <button class="maly" id="tr-optymalizuj">Zaproponuj kolejność</button>
          </div>` : ''}
        </div>
        <div id="tr-lista">
          ${t.przystanki.length ? t.przystanki.map((p, i) => wierszPrzystanku(p, i, t.przystanki.length, admin, t.status, t.data)).join('')
            : '<div class="pusto">Brak punktów. Dodaj klientów albo nasze miejsca, żeby ułożyć trasę.</div>'}
        </div>
      </div>

      ${przebieg ? kartaPrzebiegu(t, przebieg) : t.szacunek ? `<div class="karta" id="tr-czas-realizacji">
        <div class="karta-gora"><h2 style="margin:0">Przewidywany czas realizacji</h2>
          <span class="plakietka ${t.szacunek.doba_przekroczona
            || t.szacunek.limit_jazdy_przekroczony || (zywo ? zywo.poKoncuZmiany : t.szacunek.po_koncu_zmiany) ? 'p-nieudane' : 'p-dostarczone'}"
            ${zywo && zywo.zegar ? `data-eta-trasa="${escHtml(t.id)}" data-eta-pole="trwa"` : ''}>
            ${godzinyMinuty(zywo && zywo.trwa != null ? zywo.trwa : t.szacunek.minuty)}</span></div>
        <div class="gk-kafelki bez-karty kafelki-czasu">
          <div class="gk-kafelek"><span class="etykieta">${t.szacunek.start_w_bazie ? 'Wyjazd z bazy' : 'Start'}</span>
            <b ${zywo && zywo.zegar && !t.start_o ? `data-eta-trasa="${escHtml(t.id)}" data-eta-pole="start"` : ''}>${
              escHtml(zywo ? zywo.start : t.szacunek.wyjazd)}</b></div>
          ${(() => { const et = zywo && zywo.zakonczona ? 'Koniec' : t.szacunek.powrot_do_bazy ? 'Powrót ok.' : 'Koniec ok.';
            return `<div class="gk-kafelek"><span class="etykieta" data-etykieta="${escHtml(et)}">${
              escHtml(ETA.podpisZDniem(et, zywo && zywo.koniecDni))}</span>`; })()}<b ${zywo && zywo.zegar ? `data-eta-trasa="${escHtml(t.id)}" data-eta-pole="godzina"` : ''}>${
            escHtml(zywo ? zywo.koniec : (t.szacunek.powrot || '—'))}</b></div>
          <div class="gk-kafelek"><span class="etykieta">Trasa</span><b>${liczbaPl(t.szacunek.km)} km</b></div>
          <div class="gk-kafelek"><span class="etykieta">Punktów</span><b>${t.szacunek.punktow}</b></div>
        </div>
        <p class="male slaby" style="margin-top:10px">
          Jazda ${godzinyMinuty(t.szacunek.minuty_jazdy)} ·
          postoje ${godzinyMinuty(t.szacunek.minuty_postojow)}
          (${t.szacunek.postoj_na_punkt} min na punkt${t.szacunek.z_historii
            ? ' — <b>policzone z waszych dostaw</b>' : ' — z Ustawień'})${
            t.szacunek.minuty_zaladunkow ? ` · w tym załadunki u nas
            ${godzinyMinuty(t.szacunek.minuty_zaladunkow)}` : ''}${
            t.szacunek.minuty_przerw ? ` · przerwy kierowcy
            ${godzinyMinuty(t.szacunek.minuty_przerw)} (${t.szacunek.ile_przerw})` : ''}.
          ${t.pojazd_typ === 'ciezarowe' ? '<br><span class="slaby">Czas i kilometry liczone średnią prędkością '
            + 'i linią prostą, nie profilem ciężarowym.</span>' : ''}
          ${t.szacunek.powrot_do_bazy ? '' : '<br><span class="slaby">Trasa kończy się '
            + 'u ostatniego punktu — powrotu do bazy nie doliczam.</span>'}
          ${t.szacunek.start_w_bazie ? '' : '<br><span class="slaby">Liczę od pierwszego '
            + 'punktu — dojazdu z bazy nie doliczam.</span>'}
          ${t.szacunek.przepisy ? '' : '<br><span class="slaby">Przy tym aucie '
            + 'przerw nie doliczamy (ustawienie przy aucie).</span>'}
          ${t.szacunek.limit_jazdy_przekroczony
            ? `<br><span style="color:var(--czerwony)"><b>Sama jazda przekracza
              ${godzinyMinuty(Number(stan.ustawienia.dobowy_limit_jazdy_min) || 540)}</b>
              — próg ustawiacie w Ustawieniach. Rozważ podział na dwie trasy.</span>` : ''}
          ${t.szacunek.doba_przekroczona
            ? `<br><span style="color:var(--czerwony)"><b>Cały dzień przekracza
              ${godzinyMinuty(Number(stan.ustawienia.doba_pracy_min) || 780)}</b>
              od wyjazdu do powrotu.</span>` : ''}
          ${t.szacunek.po_koncu_zmiany
            ? `<br><span style="color:var(--czerwony)"><b>Trasa kończy się po końcu zmiany</b>
              (${escHtml(t.szacunek.koniec_zmiany)}) — rozważ wcześniejszy wyjazd albo podział na dwie trasy.</span>` : ''}
          ${t.szacunek.bez_mapy ? `<br><span style="color:var(--zolty)">
            ${t.szacunek.bez_mapy} ${odmiana(t.szacunek.bez_mapy, 'punkt nie ma', 'punkty nie mają',
              'punktów nie ma')} odnalezionego adresu — szacunek ich nie obejmuje.</span>` : ''}
        </p>
      </div>` : ''}

      <div class="karta">
        <div class="karta-gora"><h2>Mapa</h2>
          <button class="maly" id="tr-przebieg">Pokaż przebieg po drogach</button>
        </div>
        ${htmlDrogiTrasy(t)}
        <div class="mapa wysoka" id="tr-mapa"></div>
        <div class="male slaby" style="margin-top:8px" id="tr-info-mapa">
          Przerywana linia to odcinki w linii prostej — tylko podgląd kolejności.
        </div>
      </div>`;

    pole.querySelector('#tr-wroc').onclick = () => pokazEkran('trasy', { data: t.data });
    pole.querySelectorAll('[data-zaladowane]').forEach(a => a.onclick = e => { e.preventDefault(); oknoZdjeciaZaladowane(t); });   // 18.12: zdjęcie załadunku
    pole.querySelectorAll('[data-uwaga-zdjecie]').forEach(a => a.onclick = async e => {
      e.preventDefault();
      window.open(adresPliku(a.dataset.uwagaZdjecie, await tokenDoPlikow()), '_blank', 'noopener');
    });
    const btnDopisz = pole.querySelector('#tr-uwaga-dopisz');
    if (btnDopisz) btnDopisz.onclick = () => oknoDopisaniaUwagi(t);

    if (admin) {
      // Decyzja 17.12: pola trasy na wierzchu, zapis sam po każdej zmianie (bez „Zmień dane trasy” i „Zapisz zmiany”).
      podepnijAutozapisTrasy(pole, t);
      // R11 (2026-11-09): „Odwołaj trasę” — biuro i administrator (miękko: trasa znika z planu i z telefonu kierowcy,
      // zostaje w historii razem z dowodami). „Usuń trasę” (kasowanie) — tylko administrator; biuro tego przycisku
      // nie ma, a serwer i tak odmówi.
      const przyciskOdwolaj = pole.querySelector('#tr-odwolaj');
      if (przyciskOdwolaj) przyciskOdwolaj.onclick = async () => {
        if (!await potwierdz('Odwołać całą trasę?',
          'Trasa zniknie z planu i z telefonu kierowcy (dostanie powiadomienie), ale zostanie na liście '
          + 'tego dnia razem ze zdjęciami i historią. Tego nie cofniesz tym przyciskiem.',
          { tak: 'Odwołaj trasę', nie: 'Anuluj', groznie: true })) return;
        const w = await sprobuj(() => API.del('/api/trasy/' + t.id + '?odwolaj=1'));
        if (!w) return;
        komunikat('Trasa odwołana', 'ok');
        pokazEkran('trasy', { data: t.data });
      };
      const przyciskUsun = pole.querySelector('#tr-usun');
      if (przyciskUsun) przyciskUsun.onclick = async () => {
        if (!await potwierdz('Usunąć całą trasę?',
          'Trasa z załadunkiem, zdjęciami albo czekającymi zapisami telefonu '
          + 'zostanie tylko odwołana — dowody zostają w historii.',
          { tak: 'Usuń trasę', nie: 'Anuluj', groznie: true })) return;
        const w = await sprobuj(() => API.del('/api/trasy/' + t.id));
        if (!w) return;
        komunikat(w.odwolana ? `Trasa odwołana, nie skasowana — ${w.dlaczego}`
          : 'Trasa usunięta', 'ok');
        pokazEkran('trasy', { data: t.data });
      };
      pole.querySelector('#tr-kopiuj').onclick = () => oknoKopiowania(t);
      pole.querySelector('#tr-mapa-link').onclick = () => oknoLinkuDoMap(t.id, false);
      pole.querySelector('#tr-os-akcji').onclick = () => oknoPrzebiegu(t);
      pole.querySelector('#tr-szablon').onclick = () => okno({
        szkic: 'zapisana-z-trasy-' + t.id,
        tytul: 'Dodaj do zapisanych tras',
        tresc: `<p class="male slaby">Zapamiętam klientów i ich kolejność. Bez dat,
            bez potwierdzeń — żeby dało się z tego robić kolejne dni.</p>
          <label>Nazwa zapisanej trasy<input id="zs-nazwa"
            value="${escHtml(t.nazwa || 'Trasa ' + polskaData(t.data))}"></label>`,
        przyciski: [
          { napis: 'Anuluj', klik: z => z() },
          { napis: 'Zapisz', klasa: 'glowny', klik: async z => {
            const w = await sprobuj(() => zapisBiura('POST', `/api/trasy/${t.id}/szablon`,
              { nazwa: val('zs-nazwa') }, { opis: 'zapisana trasa „' + val('zs-nazwa') + '”' }), 'Trasa dodana do zapisanych');
            if (w) { z(); pokazEkran('szablony'); }
          } },
        ],
      });
      const przyciskDodaj = pole.querySelector('#tr-dodaj');                 // A2: na zakończonej trasie przycisków nie ma
      if (przyciskDodaj) przyciskDodaj.onclick = () => oknoDodawaniaKlientow(t);
      const przyciskKolejnosc = pole.querySelector('#tr-optymalizuj');
      if (przyciskKolejnosc) przyciskKolejnosc.onclick = () => zaproponujKolejnosc(t);

      pole.querySelectorAll('[data-gora]').forEach(b =>
        b.onclick = () => przestaw(t, Number(b.dataset.gora), -1));
      pole.querySelectorAll('[data-dol]').forEach(b =>
        b.onclick = () => przestaw(t, Number(b.dataset.dol), 1));
      pole.querySelectorAll('[data-usun-przystanek]').forEach(b => b.onclick = async () => {
        const punkt = t.przystanki.find(x => x.id === Number(b.dataset.usunPrzystanek)) || {};
        const ruszyla = t.status !== 'planowana';
        if (!await potwierdz(
          `Zdjąć z trasy: ${punkt.klient_nazwa || 'ten punkt'}?`,
          ruszyla
            ? 'Trasa już ruszyła, więc punkt zostanie na niej oznaczony jako zdjęty — '
              + 'gdyby kierowca zdążył go potwierdzić bez zasięgu, jego podpis nie przepadnie.'
            : 'Punkt zniknie z trasy. Jeśli ma załadunek albo telefon kierowcy ma '
              + 'czekające zapisy, zostanie tylko zdjęty — dowody nie przepadną.')) return;
        const idPunktu = Number(b.dataset.usunPrzystanek);
        const w = await sprobuj(() => zapisBiura('DELETE', '/api/przystanki/' + idPunktu, undefined, {
          opis: 'zdjęcie punktu ' + (punkt.klient_nazwa || ''),
          zrodla: ['/api/trasy/' + t.id],
          popraw: (sciezka, d) => {
            if (sciezka !== '/api/trasy/' + t.id || !d || !Array.isArray(d.przystanki)) return;
            if (d.status === 'planowana') d.przystanki = d.przystanki.filter(x => x.id !== idPunktu);
            else d.przystanki.forEach(x => { if (x.id === idPunktu) x.status = 'odwolany'; });
          },
        }));
        if (!w) return;
        if (w.wKolejce) { komunikat(KOMUNIKAT_KOLEJKI_BIURA, 'ok'); pokazEkran('trasa', { id: t.id }); return; }
        komunikat(w.zdjety_nie_skasowany
          ? 'Punkt zdjęty z trasy — zostaje widoczny razem z dowodami'
          : 'Punkt usunięty z trasy', 'ok');
        pokazEkran('trasa', { id: t.id });
      });
    }
    pole.querySelectorAll('[data-szczegoly]').forEach(b =>
      b.onclick = () => oknoSzczegolowPunktu(t, Number(b.dataset.szczegoly)));
    // Dotknięcie karty punktu = „Szczegóły” (C2); przyciski, odnośniki i pola w karcie działają po swojemu.
    pole.querySelectorAll('[data-punkt-karta]').forEach(k => k.onclick = e => {
      if (e.target.closest('button, a, input, select, textarea, label')) return;
      oknoSzczegolowPunktu(t, Number(k.dataset.punktKarta));
    });
    // 15.12.2026 (web/wz.js): numer WZ przy punktach trasy od 15.12 i szybkie „+ Odbiór …” w naszych miejscach.
    if (typeof podlaczWzBiura === 'function') { podlaczWzBiura(pole, t, admin); wstawPrzyciskiOdbioru(pole, t, admin); }

    mapaBiura = Mapa.zaloz(pole.querySelector('#tr-mapa'));
    // Baza bierze sie z trasy (moze byc inna dla kazdego kierowcy), a nie
    // juz z jednego ustawienia na cala firme.
    const baza = t.baza_lat != null ? [t.baza_lat, t.baza_lon]
      : (stan.ustawienia.baza_lat
         ? [Number(stan.ustawienia.baza_lat), Number(stan.ustawienia.baza_lon)] : null);
    // Mapa rysuje dokładnie to, co program liczy: bazę jako start tylko wtedy,
    // gdy zlecenie stamtąd wyjeżdża, i jako metę tylko wtedy, gdy tam wraca.
    const bazaStart = ukladStart(t.uklad) ? baza : null;
    const bazaKoniec = ukladPowrot(t.uklad) ? baza : null;
    const ile = Mapa.rysujTrase(mapaBiura, t.przystanki,
      { bazaStart, bazaKoniec, bazaNazwa: t.baza_nazwa });
    if (ile < t.przystanki.length) {
      pole.querySelector('#tr-info-mapa').innerHTML =
        `<span style="color:var(--zolty)">Część klientów nie ma jeszcze odnalezionego adresu —
         popraw adres w kartotece albo kliknij „Znajdź na mapie” przy kliencie.</span>`;
    }
    const przyciskPrzebieg = pole.querySelector('#tr-przebieg');
    przyciskPrzebieg.onclick = async () => {
      const info = pole.querySelector('#tr-info-mapa');
      przyciskPrzebieg.disabled = true;
      przyciskPrzebieg.textContent = 'Liczę przebieg…';
      info.innerHTML = '<span class="slaby">Pytam o przejazd po drogach…</span>';
      try {
        let w = await sprobuj(() => API.post(`/api/trasy/${t.id}/przebieg`));
        if (!w) return;
        const ostrzezenia = wstegiOstrzezen(w.ostrzezenia);
        // Ciężarówka, a ORS nie dał trasy: osobowej nie podstawiamy — mapa zostaje przy liniach prostych.
        if (w.zrodlo === 'brak') { info.innerHTML = ostrzezenia; return; }
        // Bez klucza OpenRouteService serwer odsyła same punkty, a kształt po
        // drogach dorysowuje przeglądarka — dzięki temu działa to bez żadnej
        // rejestracji i tak samo na Macu jak na Windowsie.
        if (w.zrodlo === 'przegladarka') w = await Mapa.przebiegPoDrogach(w.punkty);
        if (!w) return;
        Mapa.rysujTrase(mapaBiura, t.przystanki,
          { bazaStart, bazaKoniec, bazaNazwa: t.baza_nazwa, linia: w.linia });
        info.innerHTML = ostrzezenia +
          `Po drogach: <b>${liczbaPl(w.km)} km</b> · około <b>${w.minuty} min</b> jazdy (bez postojów u klientów).`
          + htmlWariantowDrog(w.drogi, admin);
        podepnijWariantyDrog(info, t, w.drogi, linia => Mapa.rysujTrase(mapaBiura, t.przystanki,
          { bazaStart, bazaKoniec, bazaNazwa: t.baza_nazwa, linia }));
        // 14.12: droga sprawdzona od nowa — zdanie nad mapą bez „trzeba sprawdzić ponownie”, z km wybranej drogi
        if (w.drogi && w.drogi.sprawdzone) {
          const x = w.drogi.wybrana === 'platna' ? w.drogi.platna : w.drogi.darmowa;
          t.drogi_do_sprawdzenia = 0;
          t.platne_km = x ? (x.platne_km || 0) : t.platne_km;
          const linia = document.querySelector('.drogi-trasy');
          if (linia) linia.outerHTML = htmlDrogiTrasy(t);
        }
      } catch (e) {
        info.innerHTML = '<span style="color:var(--zolty)">Nie udało się pobrać przebiegu po drogach '
          + `(${escHtml(poLudzku(e))}). Mapa pokazuje odcinki w linii prostej.</span>`;
      } finally {
        przyciskPrzebieg.disabled = false;
        przyciskPrzebieg.textContent = 'Pokaż przebieg po drogach';
      }
    };
  },
  // Nowe powiadomienie (np. kierowca zamknął punkt): świeży postęp trasy, gdy nikt nic nie pisze.
  poSynchronizacji() { odswiezTraseZProgramu(); },
};

/* Ekran trasy w biurze sam się nie przerysowywał, a zegar (ETA.pilnuj) co minutę przesuwa godziny od ostatniej
   zamkniętej dostawy. Punkt zamknięty przez kierowcę dalej „czekał” na ekranie biura, więc koniec trasy uciekał
   o każdą minutę (recenzja 5.12). Co 2 min (i po powiadomieniu) pobieramy tę samą trasę tym samym GET; gdy zmienił
   się postęp punktów, przerysowujemy ekran — ale nie spod palca (otwarte okno, kursor w polu; szkic formularza i tak
   wraca) i z zachowaniem przewinięcia. Bez programu nic nie robimy (pamięć podręczna ma ten sam stan). */
/* Tylko do odświeżania widoku (nie odcisk konfliktów kolejki biura — ten liczy app.js: odciskZrodla/planTrasy). Załadunek,
   „Sprawdzone — brak widocznych uszkodzeń” i „Zabrane” z telefonu też przerysowują ekran trasy (recenzja 7.12). */
function odciskPostepuTrasy(t) {
  // 18.12: „Załadowane” z magazynu też odświeża ekran (godzina zrobienia zadania).
  return [t.status, t.start_o, t.koniec_o, (t.zaladowane && t.zaladowane.kiedy) || ''].concat((t.przystanki || []).map(p =>
    [p.id, p.status, p.zamkniete_o, p.do_przyjecia, p.przyjeto_o, p.zaladowano_o, p.plyty_sprawdzone, p.zabrane_o,
      p.zaladuje_pozniej_o, p.notatka_zaladunku].join('|'))).join(';');
}
let zegarTrasyBiura = null;
async function odswiezTraseZProgramu() {
  const t = trasaWEdycji;
  if (!t || stan.ekran !== 'trasa' || document.hidden || !navigator.onLine || bezProgramu.od) return false;
  let swieza;
  try { swieza = await API.get('/api/trasy/' + t.id); } catch (e) { return false; }
  if (!swieza || stan.ekran !== 'trasa' || trasaWEdycji !== t) return false;
  if (odciskPostepuTrasy(swieza) === odciskPostepuTrasy(t) || !moznaPrzeladowac()) return false;
  const y = window.scrollY;
  await pokazEkran('trasa', { id: t.id });
  window.scrollTo(0, y);
  return true;
}

/* Czas trasy z tego, co już się wydarzyło — zamiast porannego szacunku (kierowca 3.12.2026: „czynności trwały
   dłużej lub krócej, a czas całej trasy się nie zmienia”). Zakończona: prawdziwy start i koniec. W toku albo
   dzisiejsza: koniec z ETA.policz (zamknięte dostawy + zegar). Inaczej null — karta pokazuje plan z serwera. */
function czasTrasyNaZywo(t) {
  const s = t.szacunek || {};
  if (t.status === 'zakonczona' && t.start_o && t.koniec_o) {
    const od = ETA.minutyOdPoczatkuDnia(t.start_o, t.data), doK = ETA.minutyOdPoczatkuDnia(t.koniec_o, t.data);
    return { start: samaGodzina(t.start_o), koniec: samaGodzina(t.koniec_o), zakonczona: true, zegar: false,
      trwa: od != null && doK != null ? Math.max(0, doK - od) : null, poKoncuZmiany: !!s.po_koncu_zmiany };
  }
  const k = t.koniec_teraz;
  if (!k || !k.zywy || t.status === 'odwolana') return null;
  const granica = ETA.naMinuty(s.koniec_zmiany);
  return { start: t.start_o ? samaGodzina(t.start_o) : (k.start || s.wyjazd || ''), koniec: k.godzina, koniecDni: k.dni,   // 16.12: dzień w podpisie kafelka
    trwa: k.trwa_min, zegar: true, zakonczona: false, poKoncuZmiany: granica != null && k.minuty > granica };
}

/* A2 (audyt 11.12.2026): zakończona trasa pokazywała poranny plan („Jazda 0 min”, koniec 16:00) albo — bez start_o — sam plan.
   „Rzeczywisty przebieg” bierze wyłącznie pola trasy z serwera: start_o (pierwszy ruch: „Rozpocznij” albo pierwsza dostawa),
   koniec_o (klik „w bazie” albo ostatnia dostawa; koniec_klik) i zamkniete_o punktów. Bez start_o/koniec_o — z pierwszego
   i ostatniego zamknięcia punktu. Godziny przyjazdu do punktu program nie zapisuje, więc jazdy i postojów osobno nie dzielimy.
   Trasa w toku bez zmian (właściciel 3.12: bez „+40 min” w trakcie). */
function przebiegZakonczonej(t) {
  if (!t || t.status !== 'zakonczona') return null;
  const zamkniete = (t.przystanki || []).filter(p => p.zamkniete_o && (p.status === 'dostarczone' || p.status === 'nieudane'))
    .map(p => ({ czas: String(p.zamkniete_o), nasze: !!p.nasze })).sort((a, b) => (a.czas < b.czas ? -1 : a.czas > b.czas ? 1 : 0));
  const klienta = zamkniete.filter(x => !x.nasze);
  const ostatnia = (klienta.length ? klienta : zamkniete).slice(-1)[0];
  const start = t.start_o || (zamkniete[0] && zamkniete[0].czas) || '';
  const koniec = t.koniec_o || (ostatnia && ostatnia.czas) || '';
  if (!start || !koniec) return null;
  const minuty = c => ETA.minutyOdPoczatkuDnia(c, t.data);
  const godzina = c => samaGodzina(c);                                  // liczba kafelka = sama godzina (16.12)
  const dni = c => Math.floor((minuty(c) || 0) / 1440);                 // „następnego dnia” idzie do podpisu kafelka
  const od = minuty(start), doK = minuty(koniec);
  const trwa = od != null && doK != null ? Math.max(0, doK - od) : null;
  const plan = t.szacunek && Number.isFinite(Number(t.szacunek.minuty)) ? Number(t.szacunek.minuty) : null;
  return { wyjazd: godzina(start), wyjazdDni: dni(start), wyjazdZPunktu: !t.start_o, ostatnia: ostatnia ? godzina(ostatnia.czas) : '',
    ostatniaDni: ostatnia ? dni(ostatnia.czas) : 0, koniec: godzina(koniec), koniecDni: dni(koniec), koniecKlik: !!(t.koniec_o && t.koniec_klik), trwa, plan,
    roznica: trwa != null && plan != null ? trwa - plan : null };
}

/* G (14.12.2026, właściciel): „Chcę dzięki IKOL widzieć, o której godzinie kierowca pojawił się w danym punkcie na trasie,
   lub w jego okolicy.” Wizytę (pierwsza i ostatnia pozycja auta trasy w promieniu punktu) liczy serwer tylko z lokalizatora
   IKOL; bez danych — nic (w oknie punktu najwyżej szare „brak danych IKOL”). Żółte uwagi tylko w oknie punktu, bez powiadomień. */
const IKOL_PO_ODJEZDZIE_MIN = 15;          // ten sam próg co IKOL_PO_ODJEZDZIE_MIN w trasex.py
const IKOL_POSTOJ_POZA_MIN = 5;            // jak IKOL_POSTOJ_POZA_MIN w trasex.py
function minutyMiedzy(od, doK) {
  const a = Date.parse(String(od || '').replace(' ', 'T')), b = Date.parse(String(doK || '').replace(' ', 'T'));
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 60000) : null;
}
function napisWizytyIkol(p) {
  if (!p || p.ikol_stan !== 'wizyta' || !p.ikol_od || !p.ikol_do) return '';
  const min = minutyMiedzy(p.ikol_od, p.ikol_do);
  return `Na miejscu ${samaGodzina(p.ikol_od)}–${samaGodzina(p.ikol_do)}${min != null ? ` (${godzinyMinuty(Math.max(0, min))})` : ''} · IKOL`;
}
function uwagaWizytyIkol(p) {
  if (!p || !p.zamkniete_o) return '';
  if (p.ikol_stan === 'wizyta' && p.ikol_do) {
    const po = minutyMiedzy(p.ikol_do, p.zamkniete_o);
    if (po != null && po > IKOL_PO_ODJEZDZIE_MIN) return `Zamknięte ${godzinyMinuty(po)} po odjeździe`;
  }
  if (p.ikol_stan === 'brak_wizyty' && p.status === 'dostarczone') return 'Auta nie było przy punkcie';
  return '';
}
function htmlWizytyIkol(p) {          // w wstędze „Dostarczone · 14.12.2026 12:49”, linia niżej
  const napis = napisWizytyIkol(p);
  if (napis) return `<br><span class="male" id="sp-ikol">${ikonka('znacznik-miejsca')}${escHtml(napis)}</span>`;
  return p.ikol_stan === 'brak_danych' ? '<br><span class="male slaby" id="sp-ikol">brak danych IKOL</span>' : '';
}
function htmlUwagiIkol(p) {            // żółta uwaga tylko w oknie punktu, bez powiadomień
  const uwaga = uwagaWizytyIkol(p);
  return uwaga ? `<div class="wstega uwaga" id="sp-ikol-uwaga">${ikonka('ostrzezenie')}${escHtml(uwaga)}</div>` : '';
}

function kartaPrzebiegu(t, pr) {
  const r = pr.roznica;
  const porownanie = r == null ? ''
    : Math.abs(r) < 5 ? `tyle, ile zakładał plan (${godzinyMinuty(pr.plan)})`
    : `o ${godzinyMinuty(Math.abs(r))} ${r > 0 ? 'dłużej' : 'krócej'} niż plan (${godzinyMinuty(pr.plan)})`;
  return `<div class="karta" id="tr-przebieg-rzeczywisty">
        <div class="karta-gora"><h2 style="margin:0">Rzeczywisty przebieg</h2>
          <span class="plakietka ${r != null && r >= 5 ? 'p-oczekuje' : 'p-dostarczone'}">${escHtml(pr.trwa == null ? '—' : godzinyMinuty(pr.trwa))}</span></div>
        <div class="gk-kafelki bez-karty kafelki-czasu">
          <div class="gk-kafelek"><span class="etykieta">${escHtml(ETA.podpisZDniem('Wyjazd', pr.wyjazdDni))}</span><b>${escHtml(pr.wyjazd)}</b></div>
          <div class="gk-kafelek"><span class="etykieta">${escHtml(ETA.podpisZDniem('Ostatnia dostawa', pr.ostatniaDni))}</span><b>${escHtml(pr.ostatnia || '—')}</b></div>
          <div class="gk-kafelek"><span class="etykieta">${escHtml(ETA.podpisZDniem('Koniec', pr.koniecDni))}</span><b>${escHtml(pr.koniec)}</b></div>
          <div class="gk-kafelek"><span class="etykieta">Czas trasy</span><b>${escHtml(pr.trwa == null ? '—' : godzinyMinuty(pr.trwa))}</b></div>
        </div>
        <p class="male slaby" style="margin-top:10px">
          ${porownanie ? `Trasa trwała ${escHtml(porownanie)}.` : 'Planu czasu tej trasy nie ma — porównania brak.'}
          ${pr.wyjazdZPunktu ? '<br>Wyjazd = pierwszy zamknięty punkt — kierowca nie kliknął „Rozpocznij pracę”.' : ''}
          ${pr.koniecKlik ? '' : '<br>Koniec = ostatni zamknięty punkt — kierowca nie kliknął „Zakończ pracę”.'}
        </p>
        ${t.ikol_przebieg ? `<div class="gk-kafelki bez-karty kafelki-czasu" id="tr-przebieg-ikol">
          <div class="gk-kafelek"><span class="etykieta">Czas jazdy</span><b>${escHtml(godzinyMinuty(t.ikol_przebieg.jazda_min))}</b></div>
          <div class="gk-kafelek"><span class="etykieta">Czas na punktach</span><b>${escHtml(godzinyMinuty(t.ikol_przebieg.na_punktach_min))}</b></div>
          <div class="gk-kafelek"><span class="etykieta">Postoje poza punktami</span><b>${escHtml(godzinyMinuty(t.ikol_przebieg.postoje_min))}</b></div>
        </div>
        <p class="male slaby" style="margin-top:10px">Według lokalizatora IKOL (${t.ikol_przebieg.punkty} ${odmiana(t.ikol_przebieg.punkty,
          'punkt', 'punkty', 'punktów')} z wizytą). Postój liczy się od ${IKOL_POSTOJ_POZA_MIN} min w jednym miejscu.</p>` : ''}
      </div>`;
}

function wierszPrzystanku(p, indeks, ile, admin, statusTrasy, dataTrasy) {
  // Słownik kolorów 16.12: zielone dopiero po zatwierdzeniu przez biuro; dostarczone, które czeka na biuro — żółte.
  const status = p.status === 'dostarczone' ? ('<span class="plakietka ' + (p.do_przyjecia ? 'p-uwaga' : 'p-dostarczone') + '">' + ikonka('haczyk') + (p.nasze ? 'Odwiedzone' : 'Dostarczone') + '</span>')
    : p.status === 'nieudane' ? `<span class="plakietka p-nieudane">${ikonka('zamknij')}${escHtml(p.powod)}</span>`
    : p.status === 'odwolany' ? '<span class="plakietka p-odwolany">Zdjęte z trasy</span>' : '';
  const dopiski = [];
  if (p.do_przyjecia) dopiski.push(('<span style="color:var(--zolty)">' + ikonka('klepsydra') + 'do zatwierdzenia</span>'));
  // 21.12 (drobne): plakietka „zamknięte automatycznie” stoi w prawej kolumnie obok „Odwiedzone”, jak inne plakietki punktu,
  // a nie w osobnym wierszu pod nazwą.
  if (p.zwrot_powod && p.status === 'oczekuje') dopiski.push(('<span style="color:var(--czerwony)">' + ikonka('cofnij') + 'zwrócone kierowcy</span>'));
  // Przy naszym miejscu nie ma zamowienia ani kontroli zaladunku — czerwone
  // ostrzezenie o niezgodnym numerze byloby tu falszywym alarmem.
  const nasze = !!p.nasze;
  if (p.z_dnia) dopiski.push(('<span style="color:var(--czerwony)">' + ikonka('zegar') + 'zaległe z ')
    + escHtml(dzienNaEkranie(p.z_dnia)) + '</span>');
  if (p.zaladowano_o && !nasze) {
    // Niezgodny numer to najwazniejsza informacja na tym ekranie — znaczy,
    // ze kierowca wzial spod rampy cos innego, niz mowi zamowienie.
    dopiski.push(p.zaladunek_zgodny
      ? (ikonka('haczyk') + 'załadunek OK') + (p.dokument ? '' : ' · numer ' + escHtml(p.numer_kierowcy || ''))
      : p.zaladunek_zwolniony
        ? ('<span style="color:var(--zolty)">' + ikonka('ostrzezenie') + 'numer niezgodny — zwolnione przez biuro</span>')
        : ('<span style="color:var(--czerwony)">' + ikonka('stop') + 'WYJAZD WSTRZYMANY: kierowca wpisał ')
          + escHtml(p.numer_kierowcy || '—') + ', a zamówienie ma inny numer</span>');
  }
  dopiski.push(...dopiskiZaladunkuPozniej(p));             // „Załaduję później” i notatka z załadunku (10.12)
  if (napisWizytyIkol(p)) dopiski.push(`<span class="slaby dopis-ikol">${escHtml(napisWizytyIkol(p))}</span>`);   // G (14.12)
  // Płyty i „Do zabrania” (7.12): w wierszu tylko to, co wiadomo (sprawdzone / nic nie zabierał / NIE potwierdzone);
  // „bez potwierdzenia” (starsza wersja telefonu) jest w karcie punktu. Kto i kiedy — w podpowiedzi i w karcie.
  const plyty = stanPlytBiura(p, false);
  if (plyty) dopiski.push(`<span class="dopis-plyt" title="${escHtml(plyty.pelny + (plyty.kto ? ' — ' + plyty.kto : ''))}">${kolorStanu(plyty, escHtml(plyty.krotko))}</span>`);
  const zabr = stanZabraniaBiura(p, statusTrasy);
  if (zabr) {
    dopiski.push(`<span class="dopis-zabrania">${ikonka('paczka')}do zabrania: ${escHtml(skrotZabrania(zabr.opis, 60))} — ${
      kolorStanu(zabr, escHtml(zabr.krotko + (zabr.kto ? ' ' + zabr.kto : '')))}</span>`);
  }
  if (p.towar) dopiski.push(ikonka('paczka') + escHtml(p.towar));
  if (p.dokument) dopiski.push(ikonka('raporty') + escHtml(p.dokument));
  if (p.okno_od || p.okno_do) dopiski.push(`${ikonka('zegar')}${escHtml(p.okno_od || '…')}–${escHtml(p.okno_do || '…')}`);
  // Co kierowca zostawił przy zamkniętym punkcie — widać w wierszu, bez wchodzenia w „Szczegóły”.
  if (p.status === 'dostarczone' || p.status === 'nieudane') {
    if (p.odebral) dopiski.push((ikonka('osoba') + 'odebrał: ') + escHtml(p.odebral));
    if (p.notatka) dopiski.push(ikonka('notatka') + escHtml(String(p.notatka).length > 90 ? String(p.notatka).slice(0, 90) + '…' : p.notatka));
    if (p.ile_zalacznikow) dopiski.push(ikonka('spinacz') + p.ile_zalacznikow);
    const bezDow = bezDowoduPowod(p);
    // Zasady 16.12 (trasa z WZ): podpisu na telefonie nie ma — nie jest brakiem (brakiDowodow tak samo).
    const zasadyWz = !!dataTrasy && typeof wzTrasyBiura === 'function' && wzTrasyBiura({ data: dataTrasy });
    // 17.12: stały zestaw (zestawWymogowBiura) zamiast wymogów punktu; bez zestawu (starszy program) — jak dotąd.
    // 21.12: powrót na plac (baza_bez_towaru) nie wymaga żadnego dowodu — brak zdjęcia nie jest brakiem.
    const zestawPunktu = p.baza_bez_towaru ? [] : typeof zestawWymogowBiura === 'function' ? zestawWymogowBiura(nasze) : null;
    const wymaganeBezZal = zestawPunktu
      ? zestawPunktu.filter(w => w === 'zdjecie' || (w === 'wz' && zasadyWz)).map(w => etykietaZestawu(w, nasze))
      : String(p.wymogi || '').split(',').filter(w => w === 'zdjecie' || (w === 'podpis' && !zasadyWz)).map(w => WYMOGI_ETYKIETY[w]);
    if (bezDow) dopiski.push(('<span style="color:var(--czerwony)">' + ikonka('ostrzezenie') + 'bez dowodu — powód: ' + escHtml(bezDow) + '</span>'));
    else if (p.status === 'dostarczone' && !p.ile_zalacznikow && wymaganeBezZal.length) {
      // Punkt wymagał zdjęcia (od 17.12 według stałego zestawu), a nie ma żadnego załącznika — czerwony znacznik.
      dopiski.push(('<span style="color:var(--czerwony)">' + ikonka('ostrzezenie') + 'brak dowodu: '
        + wymaganeBezZal.join(', ') + '</span>'));
    } else if (p.status === 'dostarczone' && !p.ile_zalacznikow && !nasze) dopiski.push(('<span style="color:var(--zolty)">' + ikonka('ostrzezenie') + (zasadyWz || zestawPunktu ? 'bez zdjęć' : 'bez podpisu i zdjęcia') + '</span>'));
  }
  if (p.eta) dopiski.push(`<span data-eta-trasa="${escHtml(p.trasa)}" data-eta-punkt="${escHtml(p.id)}">${ETA.opis(p)}</span>`);
  if (p.mapa_lat == null) dopiski.push(('<span style="color:var(--zolty)">' + ikonka('ostrzezenie') + 'brak adresu na mapie</span>'));

  // Decyzja 8.12 (C2): dotknięcie karty punktu otwiera „Szczegóły” (na telefonie przycisk „Szczegóły” jest ukryty wizualnie,
  // zostaje dla klawiatury i czytnika ekranu), a ↑ ↓ × stoją w jednym rzędzie ikon 44 px.
  // 17.12: dostarczony, ale jeszcze niezatwierdzony — żółty pasek i numer jak u kierowcy (§1b: zielony dopiero po zatwierdzeniu).
  const doZatwierdzenia = p.status === 'dostarczone' && p.do_przyjecia ? ' do-zatwierdzenia' : '';
  return `<div class="przystanek punkt-trasy s-${escHtml(p.status)}${escHtml(doZatwierdzenia)}" data-punkt-karta="${p.id}">
      <span class="numer">${indeks + 1}</span>
      <span class="srodek">
        <span class="nazwa">${nasze ? ikonka('fabryka') : ''}${escHtml(p.klient_nazwa)}</span>
        <span class="adres">${adresHtml(p)}</span>
        ${dopiski.length ? `<span class="dopisek dopiski">${dopiski.map(d => `<span class="dopis">${d}</span>`).join('')}</span>` : ''}
      </span>
      <span class="prawo">
        ${nasze && p.rodzaj ? `<span class="plakietka p-nasze">${escHtml(napisRodzaju(p.rodzaj))}</span>` : ''}
        ${p.zamkniete_auto && p.status === 'dostarczone' ? '<span class="plakietka p-oczekuje">zamknięte automatycznie</span>' : ''}
        ${status}
        <span class="przyciski">
          <button class="maly" data-szczegoly="${p.id}">Szczegóły</button>
          ${admin && p.status === 'oczekuje' ? `
            <span class="uchwyty">
              <button data-gora="${p.id}" ${indeks === 0 ? 'disabled' : ''} title="Wyżej" aria-label="Wyżej">${ikonka('szewron-gora')}</button>
              <button data-dol="${p.id}" ${indeks === ile - 1 ? 'disabled' : ''} title="Niżej" aria-label="Niżej">${ikonka('szewron-dol')}</button>
            </span>
            <button class="maly" data-usun-przystanek="${p.id}" title="Zdejmij z trasy" aria-label="Zdejmij z trasy">${ikonka('zamknij')}</button>` : ''}
        </span>
      </span>
    </div>`;
}

/* Kolejność punktów bez programu: lista punktów w zapamiętanej trasie
   układa się tak, jak ją ustawiono. */
function opcjeKolejnosci(t, kolejnosc) {
  return {
    opis: 'kolejność punktów ' + (t.nazwa || dzienNaEkranie(t.data)),
    zrodla: ['/api/trasy/' + t.id],
    popraw: (sciezka, d) => {
      if (sciezka !== '/api/trasy/' + t.id || !d || !Array.isArray(d.przystanki)) return;
      const miejsce = id => { const i = kolejnosc.indexOf(id); return i < 0 ? kolejnosc.length : i; };
      d.przystanki.sort((a, b) => miejsce(a.id) - miejsce(b.id));
    },
  };
}

async function przestaw(t, przystanekId, kierunek) {
  const kolejnosc = t.przystanki.map(p => p.id);
  const i = kolejnosc.indexOf(przystanekId);
  const j = i + kierunek;
  if (j < 0 || j >= kolejnosc.length) return;
  [kolejnosc[i], kolejnosc[j]] = [kolejnosc[j], kolejnosc[i]];
  // Ekran rysuje się od nowa, więc bez tego lista skakałaby na samą górę
  // po każdym przesunięciu punktu — a przesuwa się je zwykle seriami.
  const gdzieBylem = window.scrollY;
  const w = await sprobuj(() => zapisBiura('POST', `/api/trasy/${t.id}/kolejnosc`, { kolejnosc },
                                           opcjeKolejnosci(t, kolejnosc)));
  if (!w) return;
  await pokazEkran('trasa', { id: t.id });
  window.scrollTo(0, gdzieBylem);
}

/* --------------------------------------------- dodawanie klientow do trasy */

/* Wspólna lista wyboru punktów: klienci na górze (to nimi biuro układa dzień), nasze miejsca pod spodem.

   Jedno okno, nie dwa przyciski — biuro ma jedno miejsce, w które klika,
   a rozróżnienie widać w środku. Klucz NIESIE TYP („L3" / „K3"), bo klienci
   i lokalizacje mają niezależne numery: klient 3 i magazyn 3 istnieją naraz.
   Kolejność zaznaczania jest kolejnością dopisania punktów — doładunek ma
   trafić w środek dnia, a nie na koniec.                                    */
/* Punkt już będący na trasie NIE jest zablokowany: ponowny załadunek w naszym miejscu (np. Rostarzewo po punkcie ABS)
   albo druga dostawa do tego samego klienta to normalny dzień. Serwer nigdy nie odrzucał duplikatów — blokowało je tylko to okno. */
function listaPunktowDoWyboru({ juz, wybrane, szukaj }) {
  const pasuje = (x) => !szukaj
    || ((x.nazwa || '') + ' ' + (x.miasto || '') + ' ' + (x.ulica || ''))
       .toLowerCase().includes(szukaj);

  const wiersz = (x, klucz, nasze) => `
    <label class="plaska" style="padding:9px 4px;border-bottom:1px solid var(--ramka)">
      <input type="checkbox" value="${klucz}" ${wybrane.includes(klucz) ? 'checked' : ''}>
      <span style="flex:1">
        <b>${nasze ? ikonka('fabryka') : ''}${escHtml(x.nazwa)}</b>
        <span class="male slaby" style="display:block">${escHtml(adresJednymCiagiem(x)) || 'brak adresu'}
          ${nasze ? ' · nasze miejsce, nie dostawa' : ''}
          ${juz.has(klucz) ? ' · już na trasie · można dodać ponownie' : ''}
          ${x.lat == null ? ' · <span style="color:var(--zolty)">brak punktu na mapie</span>' : ''}</span>
      </span>
    </label>`;

  const nasze = (stan.lokalizacje || []).filter(l => l.aktywna).filter(pasuje);
  const klienci = (stan.klienci || []).filter(k => k.aktywny).filter(pasuje);
  const czesci = [];
  if (klienci.length) {
    czesci.push('<div class="male slaby" style="margin:6px 0 2px"><b>KLIENCI</b></div>'
      + klienci.map(k => wiersz(k, 'K' + k.id, false)).join(''));
  }
  if (nasze.length) {
    czesci.push('<div class="male slaby" id="dk-nasze" style="margin:12px 0 2px"><b>NASZE MIEJSCA</b></div>'
      + nasze.map(l => wiersz(l, 'L' + l.id, true)).join(''));
  }
  return czesci.join('') || '<div class="pusto">Nic nie pasuje.</div>';
}

/* „L3" / „K3" -> {typ, id} dla serwera. */
function punktZKlucza(klucz) {
  return { typ: klucz[0] === 'L' ? 'lokalizacja' : 'klient', id: Number(klucz.slice(1)) };
}

/* Przed dodaniem punktów: klienci, którzy mają już dostawę tego dnia na innej trasie. Pytanie, nie blokada —
   dwa auta do jednego klienta bywają celowe (duży towar). Gdy nie da się zapytać (brak programu), dodajemy jak dotąd. */
async function potwierdzDubleNaTrasie(idTrasy, wybrane, dzien) {
  const klienci = wybrane.filter(k => k[0] === 'K').map(k => k.slice(1));
  if (!klienci.length) return true;
  let duble = [];
  // Nowa trasa (jeszcze bez numeru, 17.12): pytamy o dzień z ekranu — „/api/trasy/0/duble?data=…”.
  const zapytanie = `/api/trasy/${idTrasy || 0}/duble?klienci=${klienci.join(',')}${idTrasy ? '' : '&data=' + encodeURIComponent(dzien || '')}`;
  try { duble = (await API.get(zapytanie)).duble || []; } catch (e) { return true; }
  if (!duble.length) return true;
  // Nocny test 20.12: numer trasy jak wszędzie (standard 14.12: „Nr …”), nazwa tylko gdy jest — zamiast „trasa „bez nazwy””.
  const opis = duble.map(d => `${d.klient_nazwa} — trasa ${d.trasa ? 'Nr ' + d.trasa : ''}${d.trasa_nazwa ? ' „' + d.trasa_nazwa + '”' : ''}`
    + `${d.kierowca_imie ? ' (' + d.kierowca_imie + ')' : ''}`).join('; ');
  return potwierdz('Klient już ma dostawę tego dnia',
    `${opis}. Dodać na tę trasę mimo to?`, { tak: 'Dodaj mimo to', nie: 'Wróć' });
}

function kluczPunktu(p) {
  return p.nasze ? 'L' + p.lokalizacja : 'K' + p.klient;
}

/* `opcje` (17.12, ekran nowej trasy): t bez id to szkic — trasa powstaje przez opcje.utworz() dopiero przy „Dodaj zaznaczone”
   (zamknięte okno nie zostawia pustej trasy), a potem opcje.poDodaniu(trasa) przenosi na jej ekran. */
async function oknoDodawaniaKlientow(t, opcje) {
  const o = opcje || {};
  // Pobieramy tuż przed otwarciem okna: to jedyny moment, w którym ta lista
  // naprawdę musi być aktualna.
  await odswiezLokalizacje();
  const juz = new Set(t.przystanki.map(kluczPunktu));
  const wybrane = [];          // tablica, nie zbiór — trzymamy kolejność

  okno({
    tytul: 'Dodaj punkty do trasy',
    szerokie: true,
    tresc: `<input id="dk-szukaj" placeholder="Szukaj po nazwie, mieście, ulicy…" autocomplete="off">
            <button type="button" class="tekstowy" id="dk-do-naszych" style="display:none">${ikonka('strzalka-dol')}Miejsca wyjazdu</button>
            <div id="dk-lista" style="margin-top:12px">${
              listaPunktowDoWyboru({ juz, wybrane, szukaj: '' })}</div>
            <label style="margin-top:10px">Wstaw
              <select id="dk-gdzie">
                <option value="">na końcu trasy</option>
                ${t.przystanki.filter(x => x.status !== 'odwolany').map((x, i) =>
                  `<option value="${x.id}">zaraz po: ${i + 1}. ${
                    escHtml(x.klient_nazwa)}</option>`).join('')}
              </select></label>
            <div id="dk-rodzaj-blok" style="display:none;margin-top:10px">
              <label>Miejsca wyjazdu — co kierowca tam robi
                <select id="dk-rodzaj">${opcjeRodzajuNaszych('')}</select></label>
            </div>
            ${htmlZestawowDodawania()}
            <p class="male slaby">Punkty dopiszą się w takiej kolejności, w jakiej je
              zaznaczysz. Pilną dostawę możesz wstawić w środek dnia — wybierz,
              po którym punkcie ma stanąć.</p>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Dodaj zaznaczone', klasa: 'glowny', klik: async z => {
        if (!wybrane.length) { komunikat('Nic nie jest zaznaczone', 'blad'); return; }
        // Wartości pól czytamy PRZED zamknięciem okna, bo potem pól już nie ma.
        const rodzajNaszych = (document.getElementById('dk-rodzaj') || {}).value || '';
        if (!await potwierdzDubleNaTrasie(t.id, wybrane, t.data)) return;
        let idTrasy = t.id;
        if (!idTrasy) {                    // szkic nowej trasy: zakładamy ją teraz; bez programu okno zostaje otwarte
          const nowa = await o.utworz();
          if (!nowa) return;
          idTrasy = nowa.id;
        }
        z();
        const po = (document.getElementById('dk-gdzie') || {}).value || '';
        const tresc = po ? { punkty: wybrane.map(punktZKlucza), po: Number(po) }
          : { punkty: wybrane.map(punktZKlucza) };
        // Rodzaj dopisujemy tylko wtedy, gdy coś wybrano i jest wśród punktów nasze miejsce — domyślne dodanie wygląda dla
        // serwera dokładnie jak dotąd. Wymogów nie wysyłamy (17.12): kierowcę obowiązuje stały zestaw z Ustawień.
        if (wybrane.some(k => k[0] === 'L') && rodzajNaszych) tresc.rodzaj = rodzajNaszych;
        const w = await sprobuj(() => API.post(`/api/trasy/${idTrasy}/przystanki`, tresc),
          `Dodano ${wybrane.length} ${odmiana(wybrane.length, 'punkt', 'punkty', 'punktów')}`);   // nocny test 20.12: było „Dodano 2 punktów”
        // Nowa trasa już jest (nawet gdy punkty nie weszły — biuro widzi ją i dodaje jeszcze raz).
        if (!t.id) o.poDodaniu({ id: idTrasy });
        else if (w) pokazEkran('trasa', { id: t.id });
      } },
    ],
    poOtwarciu: pole => {
      const przypnij = () => pole.querySelectorAll('#dk-lista input').forEach(w => {
        w.onchange = () => {
          const klucz = w.value;
          if (w.checked) { if (!wybrane.includes(klucz)) wybrane.push(klucz); }
          else wybrane.splice(wybrane.indexOf(klucz), 1);
          pokazRodzaj();
        };
      });
      // Nasze miejsca stoją pod długą listą klientów — odnośnik skacze do nich
      // i pokazuje się tylko wtedy, gdy ta sekcja jest na liście (po szukaniu może jej nie być).
      const doNaszych = pole.querySelector('#dk-do-naszych');
      const pokazDoNaszych = () => {
        doNaszych.style.display = pole.querySelector('#dk-nasze') ? '' : 'none';
      };
      // Pole rodzaju ma sens dopiero, gdy zaznaczono nasze miejsce.
      const pokazRodzaj = () => {
        pole.querySelector('#dk-rodzaj-blok').style.display = wybrane.some(k => k[0] === 'L') ? '' : 'none';
      };
      doNaszych.onclick = () => {
        const sekcja = pole.querySelector('#dk-nasze');
        if (sekcja) sekcja.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
      przypnij();
      pokazDoNaszych();
      pole.querySelector('#dk-szukaj').oninput = e => {
        pole.querySelector('#dk-lista').innerHTML = listaPunktowDoWyboru(
          { juz, wybrane, szukaj: e.target.value.trim().toLowerCase() });
        przypnij();
        pokazDoNaszych();
      };
    },
  });
}

/* ------------------------------------------------- propozycja kolejnosci */

async function zaproponujKolejnosc(t) {
  const w = await sprobuj(() => API.post(`/api/trasy/${t.id}/optymalizuj`));
  if (!w) return;
  const wgId = Object.fromEntries(t.przystanki.map(p => [p.id, p]));
  const zmiana = w.kolejnosc.some((id, i) => t.przystanki[i] && t.przystanki[i].id !== id);

  okno({
    tytul: 'Propozycja kolejności',
    tresc: `
      <p class="male slaby">Policzone na podstawie: ${escHtml(w.podstawa)}${
        // Brak bazy w rachunku bywa ŚWIADOMYM wyborem układu, a nie brakiem
        // ustawienia — dawny tekst sugerował błąd konfiguracji.
        w.z_bazy && w.z_powrotem ? ', ze startem i powrotem do bazy'
        : w.z_bazy ? ', ze startem w bazie, bez powrotu'
        : w.z_powrotem ? ', bez startu w bazie, z powrotem do bazy'
        : ', bez bazy — same punkty'}.</p>
      ${wstegiOstrzezen(w.ostrzezenia)}
      ${w.km != null ? `<div class="wstega info">Szacunkowo <b>${liczbaPl(w.km)} km</b>${
        w.minuty != null ? `, około <b>${w.minuty} min</b> jazdy` : ''}${
        w.z_powrotem ? ' — razem z powrotem do bazy' : ''}.</div>` : ''}
      ${!zmiana ? '<div class="wstega info">Twoja obecna kolejność jest już taka sama.</div>' : ''}
      <ol style="padding-left:22px;line-height:2">
        ${w.kolejnosc.map(id => `<li><b>${escHtml(wgId[id] ? wgId[id].klient_nazwa : '?')}</b>
          <span class="male slaby">${escHtml(wgId[id] ? adresJednymCiagiem(wgId[id]) : '')}</span></li>`).join('')}
      </ol>
      ${w.bez_mapy.length ? `<div class="wstega uwaga">Na końcu doklejam punkty bez adresu na mapie:
        ${w.bez_mapy.map(b => escHtml(b.nazwa)).join(', ')}.</div>` : ''}
      <p class="male slaby">To tylko propozycja — możesz ją odrzucić albo poprawić strzałkami po zastosowaniu.</p>`,
    przyciski: [
      { napis: 'Zostaw po mojemu', klik: z => z() },
      { napis: 'Zastosuj kolejność', klasa: 'glowny', klik: async z => {
        z();
        const zamkniete = t.przystanki.filter(p => p.status !== 'oczekuje').map(p => p.id);
        const pelna = zamkniete.concat(w.kolejnosc.filter(id => !zamkniete.includes(id)));
        const ok = await sprobuj(() => zapisBiura('POST', `/api/trasy/${t.id}/kolejnosc`,
          { kolejnosc: pelna }, opcjeKolejnosci(t, pelna)), 'Kolejność ustawiona');
        if (ok) pokazEkran('trasa', { id: t.id });
      } },
    ],
  });
}

function oknoKopiowania(t) {
  okno({
    szkic: 'kopiowanie-' + t.id,
    tytul: 'Kopiuj trasę na inny dzień',
    tresc: `<p class="male slaby">Powstanie nowa trasa z tą samą listą klientów i kolejnością.
              Potwierdzenia dostaw nie są kopiowane.</p>
            <label>Nowy dzień<input type="date" id="kp-data" value="${przesunDate(t.data, 1)}"></label>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Kopiuj', klasa: 'glowny', klik: async z => {
        const dzien = document.getElementById('kp-data').value;
        // Bez programu kopia czeka w tym komputerze (numer nowej trasy nada program), więc po zapisie wracamy do planu
        // tego dnia zamiast otwierać trasę, której jeszcze nie ma.
        const nowa = await sprobuj(() => zapisBiura('POST', `/api/trasy/${t.id}/kopiuj`, { data: dzien }, {
          opis: 'kopia trasy na ' + dzienNaEkranie(dzien),
        }), 'Skopiowano');
        if (!nowa) return;
        z();
        pokazEkran(nowa.wKolejce ? 'trasy' : 'trasa', nowa.wKolejce ? { data: dzien } : { id: nowa.id });
      } },
    ],
  });
}

/* -------------------------------------------- szczegoly punktu w biurze */

/* ---------------------------------------- panel zamówienia (postęp pracy) */

/* Jedno zdanie o tym, co się z tym zamówieniem właśnie dzieje. Biuro odbiera
   telefon „gdzie mój towar" i ma odpowiedzieć od razu, a nie składać obraz
   z pięciu miejsc na ekranie. */
function stanPunktu(t, p) {
  const godz = x => String(x || '').slice(11, 16);
  if (p.status === 'dostarczone') {
    if (Number(p.zamkniete_auto) === 2) return ['fabryka', 'Zamknięte automatycznie' + (p.zamkniete_o ? ' o ' + godz(p.zamkniete_o) : '') + ' — auto stoi w bazie'];
    return ['haczyk', 'Dostarczone' + (p.zamkniete_o ? ' o ' + godz(p.zamkniete_o) : '')];
  }
  if (p.status === 'nieudane') return ['zamknij', 'Nieudane — ' + (p.powod || 'bez podanego powodu')];
  if (p.status === 'odwolany') return ['', 'Zdjęte z trasy'];
  if (t.status === 'zakonczona') return ['ostrzezenie', 'Trasa zamknięta, a ten punkt został otwarty'];
  if (t.status === 'w_toku') {
    if (p.zaladuje_pozniej_o && !p.zaladowano_o && !p.nasze) return ['klepsydra', 'Kierowca w trasie — ten towar załaduje później'];
    return ['ciezarowka', p.eta ? 'Kierowca w trasie — ' + (p.baza_bez_towaru ? 'w bazie' : 'u klienta') + ' ok. ' + p.eta : 'Kierowca w trasie'];
  }
  if (p.zaladowano_o) return ['paczka', 'Załadowane, czeka na wyjazd'];
  if (p.zaladuje_pozniej_o && !p.nasze) return ['klepsydra', 'Kierowca załaduje później — ruszy bez tego towaru'];
  return ['zegar', 'Zaplanowane' + (t.data ? ' na ' + dzienNaEkranie(t.data) : '')];
}

/* Rodzaj czynności i wymogi dla kierowcy w NASZYCH punktach. Puste = jak dotąd (zwykły postój/doładunek).
   Klucze te same co RODZAJE_PUNKTU / WYMOGI_PUNKTU w trasex.py. */
const RODZAJE_NASZYCH = [['', 'Bez określenia'], ['dostawa', 'Dostawa'], ['odbior', 'Odbiór'],
  ['oba', 'Dostawa i odbiór']];
// Właściciel 2026-12-09: „Kto odebrał” nie jest już wymogiem (flaga zapisana wcześniej zostaje w bazie; serwer jej tu nie
// przysyła). 2026-12-10: „Numer zamówienia” (kod `dokument`) wraca, jak było przed 9.12 — kierowca wpisuje go w naszym
// miejscu; u klienta numer wpisuje biuro, więc tam go nie ma. Od 2026-11-25 wymogi ma KAŻDY punkt; u klienta podpis
// nazywa się „Podpis klienta”, w naszym miejscu „Podpis” (właściciel 10.12).
const WYMOGI_NASZYCH = [['podpis', 'Podpis'], ['zdjecie', 'Zdjęcie'], ['notatka', 'Notatka'],
  ['dokument', 'Numer zamówienia']];
const WYMOGI_U_KLIENTA = [['podpis', 'Podpis klienta'], ['zdjecie', 'Zdjęcie'], ['notatka', 'Notatka']];

function napisRodzaju(r) {
  const w = RODZAJE_NASZYCH.find(x => x[0] === r);
  return w && r ? w[1] : '';
}
function napisWymogow(lista, uKlienta) {
  const ustawione = String(lista || '').split(',');
  return (uKlienta ? WYMOGI_U_KLIENTA : WYMOGI_NASZYCH).filter(x => ustawione.includes(x[0])).map(x => x[1].toLowerCase()).join(', ');
}
function opcjeRodzajuNaszych(wybrany) {
  return RODZAJE_NASZYCH.map(([k, n]) =>
    `<option value="${k}"${k === (wybrany || '') ? ' selected' : ''}>${n}</option>`).join('');
}
function naglowekPunktu(t, p) {
  const nr = t.przystanki.indexOf(p) + 1;
  const l = t.licznik || {};
  const wszystkie = l.wszystkie || 0;
  // Licznik trasy nie ma pola "zamkniete" — sklada sie z dostarczonych
  // i nieudanych. Jedno i drugie to punkt, ktorego kierowca juz nie ma na glowie.
  const zrobione = (l.dostarczone || 0) + (l.nieudane || 0);
  const proc = wszystkie ? Math.round(zrobione / wszystkie * 100) : 0;
  return `<div class="karta scisla okno-sekcja">
    <div class="male slaby">Punkt ${nr} z ${t.przystanki.length}${
      t.kierowca_imie ? ' · ' + escHtml(t.kierowca_imie) : ''}${
      t.pojazd_nazwa ? ' · ' + escHtml(t.pojazd_nazwa) : ''}${
      t.data ? ' · ' + escHtml(dzienNaEkranie(t.data)) : ''}</div>
    <div style="font-weight:700;margin:5px 0 2px">${(([ik, tx]) => (ik ? ikonka(ik) : '') + escHtml(tx))(stanPunktu(t, p))}${
      p.nasze && p.rodzaj ? ' · ' + escHtml(napisRodzaju(p.rodzaj)) : ''}</div>
    ${wszystkie ? `<div class="postep"><i class="ok" style="width:${proc}%"></i></div>
      <div class="male slaby">Cała trasa: ${zrobione} z ${wszystkie} zamkniętych${
        l.nieudane ? ` (w tym ${l.nieudane} ${odmiana(l.nieudane, 'nieudana', 'nieudane', 'nieudanych')})` : ''}</div>` : ''}
  </div>`;
}

/* Oś czasu zdarzeń. Wiersz powstaje TYLKO wtedy, gdy dane naprawdę są —
   lista pustych myślników niczego nie mówi, a zajmuje pół ekranu. */
function osCzasuPunktu(t, p, d) {
  const kiedy = x => czasNaEkran(x);
  const zdarzenia = [];
  const zrodlo = d || {};

  if (zrodlo.utworzono || p.utworzono) {
    zdarzenia.push({ klasa: '', tekst: 'Wstawione do trasy przez biuro',
      czas: kiedy(zrodlo.utworzono || p.utworzono) });
  }
  if (p.z_dnia) {
    zdarzenia.push({ klasa: 'nie', tekst: 'Nadrobienie zaległości z ' + escHtml(dzienNaEkranie(p.z_dnia)), czas: '' });
  }
  if (p.zaladowano_o) {
    zdarzenia.push({
      klasa: p.zaladunek_zgodny ? 'ok' : 'nie',
      // Nocny test 20.12: punkt z WZ (trasy od 15.12) potwierdza się bez numeru zamówienia — bez „numer zgodny”.
      tekst: p.zaladunek_zgodny
        ? (listaWz(p).length || !p.dokument ? 'Załadunek potwierdzony' : 'Załadunek potwierdzony, numer zgodny')
        : (ikonka('ostrzezenie') + 'Załadunek potwierdzony, ale numer NIE zgadzał się z zamówieniem'),
      czas: kiedy(p.zaladowano_o),
    });
    if (p.zaladunek_prob > 1) {
      zdarzenia.push({ klasa: 'nie',
        tekst: `Kierowca wpisywał numer ${p.zaladunek_prob} razy`, czas: '' });
    }
  }
  if (t.start_o) {
    zdarzenia.push({ klasa: '', tekst: 'Kierowca rozpoczął trasę', czas: kiedy(t.start_o) });
  }
  (zrodlo.zalaczniki || []).forEach(z => {
    if (z.typ === 'zaladunek') return;      // pokazane wyżej razem z załadunkiem
    zdarzenia.push({ klasa: '', czas: kiedy(z.utworzono),
      tekst: z.typ === 'podpis' ? 'Podpis odbierającego' : 'Zdjęcie z dostawy' });
  });
  if (p.zamkniete_o) {
    zdarzenia.push({
      klasa: p.status === 'dostarczone' ? 'ok' : 'nie',
      tekst: p.status === 'dostarczone'
        ? 'Dostarczone' + (p.odebral ? ' — odebrał: ' + escHtml(p.odebral) : '')
        : 'Nieudane — ' + escHtml(p.powod || 'bez podanego powodu'),
      czas: kiedy(p.zamkniete_o),
    });
  }
  if (!zdarzenia.length) return '';
  return `<div class="male slaby" style="margin:0 0 4px">Przebieg</div>
    <ol class="os-czasu">${zdarzenia.map(z => `<li class="${z.klasa}">
      ${z.tekst}${z.czas ? ` <span class="slaby">· ${escHtml(z.czas)}</span>` : ''}</li>`).join('')}
    </ol>`;
}

/* Przebieg z dziennika zdarzeń (2026-11-16): „kto · co · godzina” + skąd jest godzina. Dane z
   GET /api/trasy/<id>/zdarzenia — wpisy dziennika (od wdrożenia) i znaczniki sprzed dziennika. */
function klasaZdarzenia(z) {
  if (z.typ === 'zaladunek') return z.szczegoly && z.szczegoly.zgodny === false ? 'nie' : 'ok';
  if (['dostarczone', 'przyjete', 'koniec_trasy'].includes(z.typ)) return 'ok';
  if (['nieudane', 'zwrocone', 'cofniete', 'trasa_odwolana', 'trasa_skasowana', 'punkt_zdjety', 'punkt_usuniety']
    .includes(z.typ)) return 'nie';
  return '';
}

/* Skąd jest godzina: z telefonu kierowcy (chwila dotknięcia przycisku, także bez zasięgu) albo z programu
   (chwila zapisu na serwerze). Gdy zapis na serwerze był później o ponad 2 min — pokazujemy też, kiedy dotarł. */
function opisZrodlaCzasu(z) {
  const godz = x => String(x || '').slice(11, 16);
  const dzien = x => String(x || '').slice(0, 10);
  let s;
  // 21.12 (drobne): automat „auto w bazie” — godzina wpisu to początek postoju z lokalizatora (jak w nagłówku punktu).
  if (z.szczegoly && z.szczegoly.baza && z.szczegoly.od && z.czas === z.szczegoly.od) {
    return 'początek postoju z lokalizatora' + (z.czas_serwera
      ? ', zapisano o ' + (dzien(z.czas_serwera) === dzien(z.czas) ? godz(z.czas_serwera) : czasNaEkran(z.czas_serwera)) : '');
  }
  if (z.czas_z === 'telefon') {
    s = 'godzina z telefonu';
    if (z.zrodlo === 'dziennik' && z.zapisano_pozniej && z.czas_serwera) {
      s += ', zapisano w biurze o ' + (dzien(z.czas_serwera) === dzien(z.czas) ? godz(z.czas_serwera)
        : czasNaEkran(z.czas_serwera));
    }
  } else {
    s = 'godzina zapisu w programie';
  }
  return s + (z.zegar_rozjechany ? ' · zegar telefonu rozjechany' : '')
    + (z.zrodlo === 'znacznik' ? ' · wpis sprzed dziennika' : '');
}

function osZDziennika(lista, opcje) {
  const o = opcje || {};
  if (!lista || !lista.length) return '';
  return `<ol class="os-czasu">${lista.map(z => {
    const kto = z.kto_imie
      ? escHtml(z.kto_imie) + (z.rola && nazwaRoliKonta(z).toLowerCase() !== String(z.kto_imie).toLowerCase()
        ? ' (' + escHtml(nazwaRoliKonta(z)) + ')' : '')
        + (z.kto_przypuszczalnie ? ' — prawdopodobnie' : '')
      // Audyt końcowy 18.12: WZ od magazynu zapisuje program (wynik z huba) — osoba jest już w opisie, tu skąd przyszło.
      : z.typ === 'wz_magazyn_wynik' ? 'Magazyn — GK Produkcja'
      : z.szczegoly && z.szczegoly.baza ? 'automat (lokalizator IKOL)'      // 21.12: „auto w bazie = koniec”
      : 'wykonawca nieznany';
    return `<li class="${klasaZdarzenia(z)}">
      ${o.klient && z.klient ? '<b>' + escHtml(z.klient) + '</b> — ' : ''}${escHtml(z.opis)}
      <div class="male slaby">${kto} · ${escHtml(czasNaEkran(z.czas))} · ${escHtml(opisZrodlaCzasu(z))}</div></li>`;
  }).join('')}</ol>`;
}

/* Ekran trasy: wszystkie akcje na trasie w kolejności czasu. */
function oknoPrzebiegu(t) {
  okno({
    tytul: 'Przebieg trasy — kto i co',
    szerokie: true,
    tresc: '<div id="pt-tresc" class="male slaby">Wczytuję…</div>',
    przyciski: [{ napis: 'Zamknij', klik: z => z() }],
    poOtwarciu: pole => {
      const cel = pole.querySelector('#pt-tresc');
      API.get(`/api/trasy/${t.id}/zdarzenia`).then(d => {
        cel.innerHTML = `<p class="male slaby">Godzina „z telefonu” to chwila dotknięcia przycisku przez kierowcę; podpis i zdjęcia mają godzinę zapisu w programie.</p>${osZDziennika(d.zdarzenia, { klient: true }) || '<div class="pusto">Brak zapisanych akcji.</div>'}`;
      }).catch(() => { cel.textContent = 'Nie udało się wczytać przebiegu trasy.'; });
    },
  });
}

/* Gdzie jest bus. Doładowywane po otwarciu okna, bo wymaga zapytania do
   serwera — samo okno musi otworzyć się natychmiast i także bez zasięgu. */
function panelPostepu(t, p, d) {
  if (!d) return '';
  const godz = x => String(x || '').slice(11, 16);
  const wiersze = [];
  const poz = d.ostatnia_pozycja;
  if (poz) {
    wiersze.push(`${ikonka('znacznik-miejsca')}Ostatnia pozycja auta: ${escHtml(godz(poz.czas))}${
      poz.km_do_punktu != null ? ` · ok. ${liczbaPl(poz.km_do_punktu)} km od tego punktu` : ''}${
      poz.zrodlo === 'lokalizator' ? ' (lokalizator)' : ''}`);
  }
  if (d.ostatni_zapis) {
    wiersze.push(`${ikonka('zaproszenie')}Ostatni zapis z telefonu: ${escHtml(czasNaEkran(d.ostatni_zapis))}`);
  }
  if (d.gdzie_potwierdzil) {
    wiersze.push((ikonka('znacznik-miejsca') + 'Potwierdzenie zapisane z lokalizacji kierowcy'));
  }
  if (!wiersze.length && !poz) {
    wiersze.push('<span class="slaby">Telefon kierowcy jeszcze się dziś nie odezwał.</span>');
  }
  return `<div class="karta scisla okno-sekcja">
    ${wiersze.map(w => `<div class="male">${w}</div>`).join('')}
  </div>`;
}

/* Część „Do zabrania dodatkowo” w oknie dostawy (decyzje właściciela 7.12). Edycja (biuro, dostawa do klienta, która czeka):
   opis do 500 znaków — zapisuje się razem z punktem przyciskiem „Zapisz”, także bez połączenia (kolejka biura); zdjęcie
   albo zrzut ekranu (najwyżej 3) — od razu, osobnym adresem i tylko z połączeniem (megabajty w kolejce komputera to
   ryzyko bez korzyści). Bez edycji: sam opis, zdjęcia i stan „Zabrane”. Dostawa bez niczego do zabrania i bez edycji — nic. */
function htmlCzesciDoZabrania(p, edycja, statusTrasy) {
  const opis = String(p.zabrac_opis == null ? '' : p.zabrac_opis);
  const zabr = stanZabraniaBiura(p, statusTrasy);
  if (!edycja && !zabr) return '';
  const stan = !zabr ? '' : zabr.kolor === 'ok'
    ? `${ikonka('haczyk')}Kierowca zaznaczył „Zabrane”${zabr.kto ? ' — ' + escHtml(zabr.kto) : ''}`
    : kolorStanu(zabr, zabr.kolor === 'blad' ? 'Kierowca NIE zaznaczył „Zabrane”' : 'Kierowca zaznaczy „Zabrane” przy załadunku');
  return `<div class="sp-zabrac" id="sp-zabrac-blok">
      ${edycja ? `<label>Do zabrania dodatkowo <span class="slaby">(nieobowiązkowe — np. okleina, klej; kierowca zaznaczy „Zabrane”)</span>
          <textarea id="sp-zabrac" maxlength="500" rows="2" placeholder="np. okleina dąb 22×0,8 — 2 rolki, regał przy rampie 3">${escHtml(opis)}</textarea>
        </label>`
        : `<div><b>${ikonka('paczka')}Do zabrania dodatkowo:</b> ${escHtml(opis.trim() || 'patrz zdjęcie')}</div>`}
      <div class="miniatury" id="sp-zabrac-zdjecia"></div>
      ${edycja ? `<div class="sp-zabrac-dodaj">
          <label class="przycisk-aparatu">${ikonka('aparat')}Dodaj zdjęcie lub zrzut
            <input type="file" class="ukryty" id="sp-zabrac-plik" accept="image/*" multiple></label>
          <span class="male slaby">albo wklej zrzut ekranu (Ctrl+V) w tym oknie · najwyżej ${MAKS_ZDJEC_DO_ZABRANIA}</span>
        </div>` : ''}
      ${stan ? `<div class="male sp-zabrac-stan" id="sp-zabrac-stan">${stan}</div>` : ''}
    </div>`;
}

/* Miniatury zdjęć „Do zabrania” w oknie dostawy (+ „Usuń”, dopóki kierowca nie zaznaczył „Zabrane”) oraz dodawanie
   z pliku i ze schowka. `p.zabrac_zdjecia` aktualizujemy na miejscu, więc okno nie musi się zamykać (wpisany opis zostaje). */
function podepnijCzescDoZabrania(pole, t, p, edycja) {
  const cel = pole.querySelector('#sp-zabrac-zdjecia');
  if (!cel) return;
  let token = '';
  const rysuj = async () => {
    const lista = Array.isArray(p.zabrac_zdjecia) ? p.zabrac_zdjecia : [];
    if (lista.length && !token) { try { token = await tokenDoPlikow(); } catch (e) { token = ''; } }
    const moznaUsunac = edycja && !p.zabrane_o;
    cel.innerHTML = lista.map((z, i) => `<div class="miniatura" data-zabrac-id="${escHtml(z.id)}">${token
        ? `<img src="${escHtml(adresPliku(z.plik, token))}" alt="Do zabrania — zdjęcie ${i + 1}" data-powieksz="${escHtml(adresPliku(z.plik, token))}">`
        : `<span class="male slaby">zdjęcie ${i + 1}</span>`}${moznaUsunac
        ? `<button type="button" data-zabrac-usun="${escHtml(z.id)}" title="Usuń zdjęcie" aria-label="Usuń zdjęcie">${ikonka('zamknij')}</button>` : ''}</div>`).join('');
    podepnijPowiekszenia(cel, 'Do zabrania dodatkowo — ' + (p.klient_nazwa || ''));
    cel.querySelectorAll('[data-zabrac-usun]').forEach(b => b.onclick = async () => {
      if (!await potwierdz('Usunąć zdjęcie?', 'Kierowca nie zobaczy go przy załadunku. Opis zostaje.')) return;
      const w = await sprobuj(() => API.del(`/api/przystanki/${p.id}/do-zabrania/${b.dataset.zabracUsun}`), 'Usunięto zdjęcie');
      if (w && Array.isArray(w.zabrac_zdjecia)) { p.zabrac_zdjecia = w.zabrac_zdjecia; rysuj(); }
    });
  };
  rysuj();
  if (!edycja) return;
  const dodaj = async pliki => {
    const obrazy = Array.from(pliki || []).filter(f => f && /^image\//.test(f.type || ''));
    if (!obrazy.length) return;
    const miejsce = MAKS_ZDJEC_DO_ZABRANIA - (p.zabrac_zdjecia || []).length;
    if (miejsce <= 0) { komunikat(`Przy dostawie mogą być najwyżej ${MAKS_ZDJEC_DO_ZABRANIA} zdjęcia — usuń jedno, żeby dodać nowe`, 'blad'); return; }
    // Miniatury rysujemy w finally (recenzja 7.12): gdy drugie zdjęcie się nie wyśle, pierwsze — już zapisane w programie —
    // ma się pokazać od razu, a nie dopiero po ponownym otwarciu okna.
    try {
      for (const plik of obrazy.slice(0, miejsce)) {
        let zdjecie;
        // Zrzut ekranu ma zostać czytelny (napisy) — większy bok i lepsza jakość niż zdjęcia kierowcy; zawsze JPEG.
        try { zdjecie = await zmniejszZdjecie(plik, 1600, 0.8); } catch (e) { komunikat(poLudzku(e), 'blad'); return; }
        let w;
        try {
          zajety(true);
          w = await API.post(`/api/przystanki/${p.id}/do-zabrania/zdjecie`, { zdjecie });
        } catch (e) {
          // Bez programu zdjęcia nie dodaje się (jak innych nowych rzeczy) — opis zapisze się przyciskiem „Zapisz” także teraz.
          komunikat(bezPolaczeniaZProgramem(e) ? 'Program nie odpowiada — zdjęcie dodasz, gdy wróci połączenie. Opis zapisze się przyciskiem „Zapisz”.'
            : e && e.kod === 404 ? 'Program w biurze jest starszy — zdjęcia „Do zabrania” dodasz po aktualizacji serwera.' : poLudzku(e), 'blad');
          return;
        } finally { zajety(false); }
        if (w && Array.isArray(w.zabrac_zdjecia)) p.zabrac_zdjecia = w.zabrac_zdjecia;
      }
      if (obrazy.length > miejsce) komunikat(`Dodano ${miejsce} z ${obrazy.length} — przy dostawie mogą być najwyżej ${MAKS_ZDJEC_DO_ZABRANIA} zdjęcia.`, 'blad');
      else komunikat('Dodano zdjęcie do „Do zabrania dodatkowo”', 'ok');
    } finally { rysuj(); }
  };
  const wejscie = pole.querySelector('#sp-zabrac-plik');
  if (wejscie) wejscie.onchange = async () => { await dodaj(wejscie.files); wejscie.value = ''; };
  // Zrzut ekranu ze schowka (Ctrl+V w oknie) — tylko obraz; zwykły tekst wkleja się do pól jak dotąd. #okno-tresc jest
  // wspólny dla wszystkich okien: słuchacz poprzedniego okna schodzi, a słuchacz okna już zamkniętego nic nie robi.
  if (podepnijCzescDoZabrania.wklej) pole.removeEventListener('paste', podepnijCzescDoZabrania.wklej);
  podepnijCzescDoZabrania.wklej = e => {
    if (!document.body.contains(cel)) return;
    const pliki = Array.from((e.clipboardData && e.clipboardData.items) || [])
      .filter(x => x.kind === 'file' && /^image\//.test(x.type)).map(x => x.getAsFile()).filter(Boolean);
    if (!pliki.length) return;
    e.preventDefault();
    dodaj(pliki);
  };
  pole.addEventListener('paste', podepnijCzescDoZabrania.wklej);
}

function oknoSzczegolowPunktu(t, id) {
  const p = t.przystanki.find(x => x.id === id);
  if (!p) return;
  const admin = kontoBiura();      // podgląd tras: tylko odczyt punktu
  const zamkniety = p.status !== 'oczekuje';

  okno({
    tytul: p.klient_nazwa, ikona: p.nasze ? 'fabryka' : '',
    tresc: `
      ${naglowekPunktu(t, p)}
      <div class="karta scisla okno-sekcja">
        <div>${escHtml(adresJednymCiagiem(p)) || '<i>brak adresu</i>'}</div>
        ${p.telefon ? `<div class="male">${ikonka('telefon-sluchawka')}${escHtml(p.telefon)}</div>` : ''}
        ${p.osoba ? `<div class="male slaby">${ikonka('osoba')}${escHtml(p.osoba)}</div>` : ''}
      </div>
      ${zamkniety ? `<div class="wstega ${p.status === 'dostarczone' ? 'info' : 'uwaga'}">
          ${p.status === 'dostarczone' ? (ikonka('haczyk') + 'Dostarczone') : (ikonka('zamknij') + 'Nieudane — ') + escHtml(p.powod)}
          ${p.zamkniete_o ? ' · ' + escHtml(dataZGodzina(p.zamkniete_o)) : ''}
          ${htmlWizytyIkol(p)}
          ${p.odebral ? '<br>Odebrał: <b>' + escHtml(p.odebral) + '</b>' : ''}
          ${p.notatka ? '<br>' + escHtml(p.notatka) : ''}
          ${p.ile_zalacznikow ? `<br><span class="male" id="sp-licznik">${ikonka('spinacz')}${p.ile_zalacznikow}
            ${odmiana(p.ile_zalacznikow, 'załącznik', 'załączniki', 'załączników')}</span>` : ''}
          <div id="sp-dowody"></div>
        </div>${htmlUwagiIkol(p)}` : ''}
      ${admin && zamkniety && p.do_przyjecia ? ('<div class="wstega uwaga">' + ikonka('klepsydra') + 'Czeka na zatwierdzenie przez biuro.</div>') : ''}
      ${admin && zamkniety && Number(p.zamkniete_auto) === 2 ? ('<div class="wstega info">' + ikonka('fabryka') + 'Zamknięte automatycznie — auto stoi w bazie (lokalizator).</div>')
        : admin && zamkniety && !p.do_przyjecia && p.przyjeto_o && p.przyjete_auto ? ('<div class="wstega info">' + ikonka('haczyk') + 'Zatwierdzone automatycznie (po 15 minutach od ostatniego dowodu) — możesz jeszcze zwrócić dostawę kierowcy.</div>') : ''}
      ${p.zwrot_powod && !zamkniety ? `<div class="wstega uwaga">${ikonka('cofnij')}Zwrócone kierowcy do poprawy: ${escHtml(p.zwrot_powod)}
          ${p.zwrocono_o ? ' · ' + escHtml(p.zwrocono_o) : ''}</div>` : ''}
      ${!zamkniety && stanPlytBiura(p, true) ? `<div class="male" id="sp-plyty" style="margin:0 0 10px">${(pl => kolorStanu(pl,
          escHtml(pl.pelny + (pl.kto ? ' — ' + pl.kto : ''))))(stanPlytBiura(p, true))}</div>` : ''}
      ${htmlZaladunkuPozniej(p, true)}
      ${typeof htmlWzMagazynu === 'function' ? htmlWzMagazynu(p, t) : ''}
      <div id="sp-os">${osCzasuPunktu(t, p, null)}</div>
      <div id="sp-postep"></div>
      <div class="przyciski" style="margin:0 0 14px">
        ${admin && zamkniety && p.do_przyjecia ? `<button class="maly glowny" id="sp-przyjmij">${ikonka('haczyk')}Zatwierdź</button>
          <button class="maly" id="sp-zwroc">${ikonka('cofnij')}Zwróć kierowcy</button>` : ''}
        ${admin && !zamkniety && p.status === 'oczekuje' ? ('<button class="maly" id="sp-zamknij-biuro">' + ikonka('haczyk') + 'Zamknij za kierowcę</button>') : ''}
        ${p.ile_zalacznikow ? `<button class="maly${zamkniety && !p.do_przyjecia ? ' glowny' : ''}" id="sp-dowod">${ikonka('spinacz')}${
          p.nasze ? 'Zdjęcia z tego postoju' : zamkniety ? 'Zobacz dowód dostawy' : 'Zdjęcia z załadunku'}</button>` : ''}
        ${zamkniety && !p.nasze ? `<button class="maly" id="sp-druk">${ikonka('drukuj')}Wydrukuj potwierdzenie</button>` : ''}
        ${p.nasze ? '' : '<button class="maly" id="sp-historia">Historia tego klienta</button>'}
        ${admin && !zamkniety && !p.nasze ? ('<button class="maly" id="sp-powiadom">' + ikonka('poczta') + 'Powiadom klienta</button>') : ''}
        ${admin && !zamkniety ? ('<button class="maly" id="sp-przenies">' + ikonka('strzalka-prawo') + 'Przenieś na inną trasę</button>') : ''}
        ${admin && !p.nasze && p.zaladowano_o && !p.zaladunek_zgodny && !p.zaladunek_zwolniony
          ? ('<button class="maly czerwony" id="sp-zwolnij">' + ikonka('stop') + 'Zwolnij mimo niezgodnego numeru</button>')
          : ''}
      </div>
      ${admin && !zamkniety ? `
        <label>Towar / zawartość
          <input id="sp-towar" value="${escHtml(p.towar || '')}" placeholder="np. 2 palety płyty">
        </label>
        ${p.nasze ? `<p class="male slaby">To nasze miejsce — doładunek albo odbiór, nie dostawa do klienta.</p>
          <label>Rodzaj czynności w tym miejscu
            <select id="sp-rodzaj">${opcjeRodzajuNaszych(p.rodzaj)}</select></label>
          <label class="plaska"><input type="checkbox" id="sp-wz-magazyn"${p.wz_magazyn ? ' checked' : ''}>
            <span>Transport wewnętrzny — WZ od magazynu</span></label>
          <div class="male slaby">Magazyn dostanie w GK Produkcja zadanie i doda WZ (zdjęcie lub plik) — wyjazdu to nie wstrzymuje.</div>` : ''}
        ${htmlWymogowPunktu(p)}
        <div class="dwie">
          <label>Okno czasowe od<input type="time" id="sp-od" value="${escHtml(p.okno_od || '')}"></label>
          <label>Okno czasowe do<input type="time" id="sp-do" value="${escHtml(p.okno_do || '')}"></label>
        </div>
        <label>Uwagi dla kierowcy
          <textarea id="sp-uwagi" placeholder="np. wjazd od podwórza, zadzwonić 15 min wcześniej">${escHtml(p.uwagi || '')}</textarea>
        </label>
        ${p.nasze ? '' : htmlCzesciDoZabrania(p, true, t.status)}` : `
        ${p.towar ? `<p><b>Towar:</b> ${escHtml(p.towar)}</p>` : ''}
        ${p.nasze && p.rodzaj ? `<p><b>Rodzaj:</b> ${escHtml(napisRodzaju(p.rodzaj))}</p>` : ''}
        ${htmlWymogowPunktu(p)}
        ${p.uwagi ? `<p><b>Uwagi:</b> ${escHtml(p.uwagi)}</p>` : ''}
        ${zamkniety || p.nasze ? '' : htmlCzesciDoZabrania(p, false, t.status)}`}`,
    przyciski: (admin && !zamkniety) ? [
      { napis: 'Zamknij', klik: z => z() },
      { napis: 'Zapisz', klasa: 'glowny', klik: async z => {
        const zmiany = {
          towar: document.getElementById('sp-towar').value,
          okno_od: document.getElementById('sp-od').value,
          okno_do: document.getElementById('sp-do').value,
          uwagi: document.getElementById('sp-uwagi').value,
        };
        // Rodzaj tylko dla naszych punktów — u klienta pola nie ma, więc nie wysyłamy nic nowego.
        if (p.nasze) zmiany.rodzaj = document.getElementById('sp-rodzaj').value;
        // „Transport wewnętrzny — WZ od magazynu” (17.12): tylko nasz punkt; stary program klucz pomija.
        const poleMagazynu = document.getElementById('sp-wz-magazyn');
        if (p.nasze && poleMagazynu) zmiany.wz_magazyn = poleMagazynu.checked ? 1 : 0;
        // 17.12 (właściciel): bez numeru zamówienia i bez wymogów przy punkcie — kierowcę obowiązuje stały zestaw z Ustawień.
        // Pól `dokument` i `wymogi` nie wysyłamy: program zostawia je w danych bez zmian (import zamówień wypełnia numer w tle).
        // „Do zabrania dodatkowo” (7.12): pole opcjonalne zapisu — tylko gdy biuro je zmieniło (stary program je pomija).
        const poleZabrac = document.getElementById('sp-zabrac');
        if (poleZabrac && poleZabrac.value.trim() !== String(p.zabrac_opis || '').trim()) zmiany.zabrac_opis = poleZabrac.value.trim().slice(0, 500);
        const w = await sprobuj(() => zapisBiura('POST', '/api/przystanki/' + p.id, zmiany, {
          opis: 'punkt ' + (p.klient_nazwa || ''),
          zrodla: ['/api/trasy/' + t.id],
          popraw: (sciezka, d) => {
            if (sciezka !== '/api/trasy/' + t.id || !d || !Array.isArray(d.przystanki)) return;
            wPamieci(d.przystanki, p.id, x => Object.assign(x, zmiany));
          },
        }), 'Zapisano');
        // Program sprzed tej zmiany przyjmuje zapis, ale opis „Do zabrania” po cichu pomija — mówimy to wprost.
        const poZapisie = w && !w.wKolejce && Array.isArray(w.przystanki) ? w.przystanki.find(x => x.id === p.id) : null;
        if (zmiany.zabrac_opis && poZapisie && !('zabrac_opis' in poZapisie)) {
          komunikat('Program w biurze jest starszy — „Do zabrania dodatkowo” nie zapisało się. Zapisz je po aktualizacji serwera.', 'blad');
        }
        if (w) { z(); pokazEkran('trasa', { id: t.id }); }
      } },
    ] : [{ napis: 'Zamknij', klik: z => z() }],
    poOtwarciu: pole => {
      // „Do zabrania dodatkowo”: miniatury, dodawanie zdjęć i zrzutów (edycja — biuro przy czekającej dostawie).
      if (!p.nasze && !zamkniety && kontoBiura()) podepnijCzescDoZabrania(pole, t, p, admin);
      if (typeof wstawZdjeciaWzMagazynu === 'function') wstawZdjeciaWzMagazynu(pole, p);
      const podepnij = (id, akcja) => {
        const przycisk = pole.querySelector(id);
        if (przycisk) przycisk.onclick = akcja;
      };
      const odswiez = () => { zamknijOkno(); pokazEkran('trasa', { id: t.id }); };
      podepnij('#sp-przyjmij', () => przyjmijDostawe(p.id, odswiez, t.id, p));
      podepnij('#sp-zwroc', () => { zamknijOkno(); oknoZwrotuDostawy(p.id, p.klient_nazwa, () => pokazEkran('trasa', { id: t.id }), t.id, p); });
      podepnij('#sp-zamknij-biuro', () => { zamknijOkno(); oknoZamknieciaPrzezBiuro(p, () => pokazEkran('trasa', { id: t.id })); });
      podepnij('#sp-dowod', () => oknoZalacznikow(p.id, p.klient_nazwa));
      podepnij('#sp-druk', () => wydrukPotwierdzenia(p.id));
      podepnij('#sp-historia', () => oknoHistoriiKlienta(p.klient, p.klient_nazwa));
      podepnij('#sp-powiadom', () => oknoPowiadomienia(p));
      podepnij('#sp-przenies', () => oknoPrzeniesienia(t, p));
      podepnij('#sp-zwolnij', async () => {
        if (!await potwierdz('Zwolnić ten punkt?',
          `Kierowca wpisał numer „${p.numer_kierowcy || '—'}", a zamówienie ma `
          + `„${p.dokument || '—'}". Zwolnienie puszcza auto w trasę i zostaje `
          + 'zapisane w uwagach punktu z Twoim imieniem.')) return;
        const w = await sprobuj(() => API.post('/api/przystanki/' + p.id + '/zwolnij-zaladunek'),
          'Zwolnione — kierowca może jechać');
        if (w) { zamknijOkno(); pokazEkran('trasa', { id: t.id }); }
      });

      // Doładowanie postępu. Okno MUSI otworzyć się bez tego: kierowca wchodzi
      // w nie z „Historii tras" na telefonie, często bez zasięgu.
      // 19.12: dowody doczytuje też Prezes i Podgląd Spedycji (oglądają jak Menedżer); postęp i przebieg — tylko biuro.
      if (!navigator.onLine || !(kontoBiura() || ogladaDowody())) return;
      // Dowody od kierowcy od razu na karcie zamkniętego punktu (podpis, zdjęcia, dokument, braki).
      if (zamkniety) {
        Promise.all([API.get('/api/przystanki/' + p.id + '/zalaczniki'), tokenDoPlikow()]).then(([zal, token]) => {
          const cel = pole.querySelector('#sp-dowody');
          if (!cel) return;
          cel.innerHTML = htmlDowodow({ ...p, zalaczniki: zal, status_trasy: t.status, data_trasy: t.data }, token, true, true);
          podepnijPowiekszenia(cel);
          const licznik = pole.querySelector('#sp-licznik');
          if (licznik) licznik.hidden = true;
        }).catch(() => { /* zostaje licznik załączników i przycisk dowodu */ });
      }
      if (!kontoBiura()) return;
      API.get('/api/przystanki/' + p.id + '/postep').then(dodatki => {
        const cel = pole.querySelector('#sp-postep');
        const os = pole.querySelector('#sp-os');
        if (cel) cel.innerHTML = panelPostepu(t, p, dodatki);
        if (os && !os.dataset.dziennik) os.innerHTML = osCzasuPunktu(t, p, dodatki);
      }).catch(() => { /* brak postepu nie moze zepsuc calego okna */ });
      // Przebieg z dziennika zdarzeń: kto, co i o której (+ skąd godzina). Gdy się nie uda, zostaje stary przebieg.
      API.get('/api/trasy/' + t.id + '/zdarzenia?przystanek=' + p.id).then(d => {
        const os = pole.querySelector('#sp-os');
        if (!os || !d || !(d.zdarzenia || []).length) return;
        os.dataset.dziennik = '1';
        os.innerHTML = `<div class="male slaby" style="margin:0 0 4px">Przebieg — kto, co i o której</div>
          ${osZDziennika(d.zdarzenia)}
          <details id="sp-cala" style="margin:0 0 12px"><summary class="male">Cała trasa — wszystkie akcje</summary>
            <div id="sp-cala-tresc" class="male slaby" style="margin-top:6px">Wczytuję…</div></details>`;
        const szczegoly = os.querySelector('#sp-cala');
        szczegoly.addEventListener('toggle', () => {
          if (!szczegoly.open || szczegoly.dataset.wczytane) return;
          szczegoly.dataset.wczytane = '1';
          const cel = os.querySelector('#sp-cala-tresc');
          API.get('/api/trasy/' + t.id + '/zdarzenia').then(c => {
            cel.innerHTML = osZDziennika(c.zdarzenia, { klient: true }) || 'Brak zapisanych akcji.';
          }).catch(() => { cel.textContent = 'Nie udało się wczytać przebiegu trasy.'; szczegoly.dataset.wczytane = ''; });
        });
      }).catch(() => { /* brak dziennika nie moze zepsuc okna — zostaje przebieg ze znacznikow */ });
    },
  });
}

/* Cztery układy zlecenia. Nazwa mówi, gdzie start i gdzie koniec — te same
   klucze co UKLADY w trasex.py. */
const UKLADY_ZLECENIA = [
  ['baza_baza', 'Z bazy i z powrotem do bazy'],
  ['baza_punkt', 'Z bazy, koniec u ostatniego klienta'],
  ['punkt_baza', 'Start u pierwszego klienta, powrót do bazy'],
  ['punkt_punkt', 'Bez bazy — tylko punkty'],
];

function opcjeUkladu(wybrany) {
  const teraz = wybrany || 'baza_baza';
  return UKLADY_ZLECENIA.map(([klucz, napis]) =>
    `<option value="${klucz}"${klucz === teraz ? ' selected' : ''}>${napis}</option>`).join('');
}

function ukladStart(uklad) { return (uklad || 'baza_baza').startsWith('baza_'); }
function ukladPowrot(uklad) { return (uklad || 'baza_baza').endsWith('_baza'); }

/* ============================================================== NA ŻYWO */

/* Tablica dla biura: co się dzieje w tej chwili z każdą trasą.
   Odpowiada na pytanie, które biuro zadaje dziesięć razy dziennie: „gdzie jest
   Piotr i o której będzie u Nowaka". Wszystko liczy serwer — tutaj tylko
   rysujemy i odświeżamy. */
let zegarTablicy = null;

function kartaNaZywo(t, data, rozwinieta) {
  const l = t.licznik || {};
  const zrobione = (l.dostarczone || 0) + (l.nieudane || 0);
  const proc = l.wszystkie ? Math.round(zrobione / l.wszystkie * 100) : 0;
  const zostalo = (l.wszystkie || 0) - zrobione;
  const b = t.biezacy;
  // Słownik kolorów 16.12: alert trasy jak wstęga stanu (blade tło + napis), żółty „uwaga” zamiast samego koloru tekstu.
  const KLASA_ALERTU = { pilne: 'blad', uwaga: 'uwaga', info: 'info' };

  const dokad = b ? `
    <div style="margin:10px 0 2px"><b>${b.powrot ? (ikonka('fabryka') + 'wraca do bazy:')
      : b.nasze ? (ikonka('fabryka') + (t.status === 'planowana' ? 'pojedzie po towar do:' : 'jedzie po towar do:'))
      : (ikonka('ciezarowka') + (t.status === 'planowana' ? 'pojedzie do:' : 'jedzie do:'))}
      ${escHtml(b.klient)}</b>${b.miasto ? ' <span class="slaby">· ' + escHtml(b.miasto) + '</span>' : ''}</div>
    <div class="male slaby">punkt ${b.kolejnosc} z ${l.wszystkie || '?'}${
      b.dokument ? (' · ' + ikonka('raporty')) + escHtml(b.dokument) : ''}${
      b.towar ? (' · ' + ikonka('paczka')) + escHtml(b.towar) : ''}</div>
    <div style="margin-top:6px">${b.eta
      ? `<b style="font-size:var(--pismo-16);${b.minelo ? 'color:var(--czerwony)' : ''}">${ikonka('zegar')}${
          escHtml(b.eta)}</b><span class="male slaby"> wg planu</span>` + (b.minelo
            ? `<span style="color:var(--czerwony)"> — minęło ${godzinyMinuty(b.minelo)}
               bez potwierdzenia</span>` : '') + (
          b.spoznienie
            ? `<span style="color:var(--czerwony)"> — ${escHtml(b.nasze ? 'po terminie (termin ' : 'po oknie (zamykają ')}${escHtml(b.okno_do)})</span>`
            : b.okno_do
              ? `<span class="slaby"> · okno ${escHtml(b.okno_od || '…')}–${escHtml(b.okno_do)} ${ikonka('haczyk')}</span>`
              : '')
        + (b.przerwa_przed ? `<span class="slaby"> · po drodze przerwa ${b.przerwa_przed} min</span>` : '')
      : '<span class="slaby">godziny nie policzę — punkt nie ma adresu na mapie</span>'}</div>`
    : `<div style="margin:10px 0"><b>${t.status === 'zakonczona'
        ? (ikonka('haczyk') + 'Trasa zakończona') : 'Brak punktów do zrobienia'}</b></div>`;

  const slady = [];
  if (t.ostatni) {
    slady.push(`${t.ostatni.status === 'dostarczone' ? ikonka('haczyk') : ikonka('zamknij')} ostatnio:
      ${escHtml(t.ostatni.klient)}, ${escHtml(t.ostatni.o)}${
      t.ostatni.powod ? ' (' + escHtml(t.ostatni.powod) + ')' : ''}${
      t.ostatni.odebral ? ' · odebrał: ' + escHtml(t.ostatni.odebral) : ''}${
      t.ostatni.status === 'dostarczone' ? (t.ostatni.ile_zalacznikow
        ? (t.ostatni.id ? ` · <button type="button" class="maly dowody-zywo" data-dowody-zywo="${t.ostatni.id}" data-klient="${escHtml(t.ostatni.klient)}" title="Pokaż zdjęcia i podpis">${ikonka('spinacz')}${t.ostatni.ile_zalacznikow}</button>`
          : (' · ' + ikonka('spinacz')) + t.ostatni.ile_zalacznikow)
        : (t.ostatni.nasze ? '' : (' · ' + ikonka('ostrzezenie') + 'bez podpisu i zdjęcia'))) : ''}`);
  }
  if (t.pozycja) {
    slady.push(`${ikonka('znacznik-miejsca')}auto ${escHtml(String(t.pozycja.czas).slice(11, 16))}${
      t.pozycja.km_do_celu != null ? ` · ok. ${liczbaPl(t.pozycja.km_do_celu)} km od celu` : ''}`);
  }
  // Kontakt sprzed dzisiaj z datą — sama godzina „14:05” z wczoraj wyglądała
  // jak telefon, który odezwał się przed chwilą.
  const kontakt = String(t.ostatni_kontakt || '');
  slady.push(t.ostatni_kontakt
    ? `${ikonka('zaproszenie')}telefon ${kontakt.slice(0, 10) === dzisiaj() ? '' : escHtml(dzienNaEkranie(kontakt)) + ' '}${
      escHtml(kontakt.slice(11, 16))}`
    : ('<span class="slaby">' + ikonka('zaproszenie') + 'telefon jeszcze się dziś nie odezwał</span>'));

  // P-2 (właściciel 17.12): jedna linia na trasę — numer, kierowca, auto, postęp, następny punkt, stan; szczegóły, punkty i przyciski
  // po kliknięciu linii; ostrzeżenia trasy zawsze widoczne pod linią. Przycisk linii trzyma tylko treść w linii (span/b).
  const kierowca = t.kierowca || t.nazwa || 'bez kierowcy';
  const czerwony = !!(b && (b.minelo || b.spoznienie));
  // 21.12: w linii godzina przeliczona od teraz (`eta_teraz`, jak godziny punktów z ETA.policz), a gdy kierowca miał już
  // tam być — „spóźnienie …” (to samo „minęło”, co karta szczegółów pokazuje przy godzinie „wg planu”). Starszy serwer: `eta`.
  const godzinaLinii = b && (b.eta_teraz || b.eta)
    ? ', <span' + (czerwony ? ' class="zywo-po-czasie"' : '') + '>ok. ' + escHtml(b.eta_teraz || b.eta)
      + (b.minelo ? ' — spóźnienie ' + godzinyMinuty(b.minelo) : '') + '</span>'
    : '';
  const dalej = t.status === 'zakonczona'
    ? (t.koniec_o ? 'koniec ' + escHtml(samaGodzina(t.koniec_o)) : '')
    : b && t.status === 'w_toku'
      ? `${b.powrot ? 'wraca do bazy' : b.nasze ? 'jedzie po towar do' : 'jedzie do'}: ${escHtml(b.klient)}${godzinaLinii}`
      : t.status === 'planowana' ? 'wyjazd ' + escHtml(t.wyjazd || '') : '';
  return `<div class="zywo-trasa" data-zywo-trasa="${t.id}">
    <button type="button" class="zywo-wiersz" data-zywo-wiersz="${t.id}" aria-expanded="${rozwinieta ? 'true' : 'false'}" aria-controls="zywo-szcz-${t.id}">
      ${plakietkaNrTrasy(t)}
      <span class="zywo-srodek">
        <span class="zywo-linia"><b class="zywo-kierowca">${escHtml(kierowca)}</b>${t.pojazd ? ` · <b>${escHtml(t.pojazd)}</b>` : ''}<span class="zywo-stan-linii slaby"><span class="zywo-sep"> · </span>${zrobione} z ${l.wszystkie || 0}${
          l.nieudane ? ` · <span class="zywo-po-czasie">${l.nieudane} nieudane</span>` : ''}${dalej ? ' · ' + dalej : ''}</span></span>
        <span class="postep"><i class="ok" style="width:${proc}%"></i></span>
      </span>
      <span class="plakietka p-${t.status}">${escHtml(etykietaStatusuTrasy(t.status))}</span>
      <span class="znak-zwiniecia">${ikonka('szewron-prawo')}</span>
    </button>
    ${(t.alerty || []).map(a => `<div class="wstega zywo-alert ${escHtml(KLASA_ALERTU[a.waga] || 'info')}">${
      ikonka(a.waga === 'pilne' ? 'stop' : a.waga === 'uwaga' ? 'ostrzezenie' : 'info')}${escHtml(a.tekst)}</div>`).join('')}
    <div class="zywo-szczegoly" id="zywo-szcz-${t.id}"${rozwinieta ? '' : ' hidden'}>
      <div class="male slaby zywo-opis">${opisTrasyHtml(t, { data: t.data || data || '', kierowca: t.kierowca, auto: t.pojazd })}${
        t.rejestracja ? ' · ' + escHtml(t.rejestracja) : ''}${
        t.start_o ? ' · start ' + escHtml(t.start_o) : ' · wyjazd ' + escHtml(t.wyjazd || '')}${
        t.status === 'zakonczona' && t.koniec_o
          ? ' · koniec pracy ' + escHtml(samaGodzina(t.koniec_o)) + (t.koniec_klik ? '' : ' (wg ostatniego punktu — kierowca nie kliknął w bazie)')
          : ''}</div>
      <div class="male"><b>${zrobione}</b> z <b>${l.wszystkie || 0}</b>
        ${odmiana(l.wszystkie || 0, 'punktu', 'punktów', 'punktów')}${
        l.nieudane ? ` · <span style="color:var(--czerwony)">${l.nieudane} nieudane</span>` : ''}${
        zostalo > 0 && t.status !== 'zakonczona' ? ` · zostało ${zostalo}` : ''}</div>
      ${dokad}
      <div class="male slaby" style="margin-top:8px">${slady.join(' &nbsp;·&nbsp; ')}</div>
      <details class="zaawansowane zywo-punkty" data-zywo-punkty="${t.id}">
        <summary><span class="znak-zwiniecia">${ikonka('szewron-prawo')}</span> Punkty trasy (${l.wszystkie || 0})</summary>
        <div class="zywo-punkty-tresc male slaby">Wczytuję…</div>
      </details>
      <div class="przyciski" style="margin-top:8px">
        <button class="maly" data-trasa-zywo="${t.id}">Otwórz trasę</button>
        ${b ? `<button class="maly" data-punkt-zywo="${b.id}" data-trasa="${t.id}">Szczegóły punktu</button>` : ''}
      </div>
    </div>
  </div>`;
}

/* Które linie „Trasy dziś” są rozwinięte — tylko w pamięci strony: odświeżenie co 30 s ich nie zwija, nowe wejście na Pulpit
   zaczyna od samych linii (P-2). */
const rozwinieteTrasyZywo = new Set();

/* Wstawiane W PULPIT, a nie na osobny ekran: zlecenia mają swoją zakładkę,
   a pulpit ma odpowiadać na pytanie „co się teraz dzieje". Odświeżamy tylko
   ten kawałek — przerysowanie całego pulpitu co pół minuty zabijałoby mapę
   i przewijanie pod palcem. */
async function rysujZywo(cel, data) {
  const dane = await API.get('/api/tablica' + (data ? '?data=' + data : ''));
  const pilne = dane.trasy.reduce((s, t) =>
    s + (t.alerty || []).filter(a => a.waga === 'pilne').length, 0);
  // Filtry Pulpitu (kierowca, auto, klient, sortowanie) ograniczają tylko widok; liczba pilnych (kafelek) zostaje pełna.
  const wszystkieTrasy = dane.trasy;
  const fz = jestPodgladem() ? null : czytajFiltryPulpitu();
  if (fz && fz.klient) await wczytajKlientowTras(wszystkieTrasy);
  // Podgląd nie ma filtrów, ale ma tę samą kolejność („Domyślnie”: w drodze, planowane, zakończone).
  dane.trasy = filtrujPulpit(wszystkieTrasy, fz || {}, AKCESORIA_PULPITU.zywo);
  cel.innerHTML = `
    <h2 style="margin-top:20px">${data && data !== dzisiaj() ? 'Trasy ' + escHtml(dzienNaEkranie(data)) : 'Trasy dziś'}${dane.trasy.length < wszystkieTrasy.length
      ? ` <span class="plakietka p-oczekuje" style="margin-left:6px">${dane.trasy.length} z ${wszystkieTrasy.length}</span>` : ''}
      <span class="liczby-sekcji" data-liczby="zywo"></span>
      <span class="male slaby" style="font-weight:400">— stan na ${escHtml(dane.teraz)},
        odświeża się co 30&nbsp;s</span>${przyciskUkryjSekcje('zywo')}</h2>
    ${dane.trasy.length ? `<div class="karta scisla zywo-lista">${dane.trasy.map(t => kartaNaZywo(t, dane.data, rozwinieteTrasyZywo.has(t.id))).join('')}</div>`
      : wszystkieTrasy.length ? `<p class="male slaby">Filtry ukrywają wszystkie trasy (${wszystkieTrasy.length}) — kliknij „Wyczyść filtry”.</p>`
      : `<div class="karta"><div class="pusto"><span class="duza-ikona">${GKIkony.html('kalendarz', 38)}</span>
           Na ten dzień nie ma jeszcze żadnej trasy.
           <div style="margin-top:12px"><button id="p-planuj-2">+ Nowa trasa</button></div>
         </div></div>`}`;

  // Liczba spraw do decyzji stoi w nagłówku tej sekcji (Pulpit bez kafelków), nie wstęgą w niej.
  pulpitSprawy.pilne = pilne;
  pulpitSprawy.oczekiwane.delete('zywo');
  rysujLiczbyPulpitu();

  cel.querySelectorAll('[data-zywo-wiersz]').forEach(b => b.onclick = () => {
    const id = Number(b.dataset.zywoWiersz);
    const szcz = cel.querySelector('#zywo-szcz-' + id);
    if (!szcz) return;
    const otworz = szcz.hidden;
    szcz.hidden = !otworz;
    b.setAttribute('aria-expanded', otworz ? 'true' : 'false');
    if (otworz) rozwinieteTrasyZywo.add(id); else rozwinieteTrasyZywo.delete(id);
    // zapamiętana lista punktów tej trasy (klucz zywo-rozwiniete-<osoba>) wczytuje się dopiero przy rozwinięciu linii
    const det = szcz.querySelector('[data-zywo-punkty]');
    if (otworz && det && !det.open && czytajRozwinieteZywo().has(id)) det.open = true;
  });
  cel.querySelectorAll('[data-trasa-zywo]').forEach(b =>
    b.onclick = () => pokazEkran('trasa', { id: Number(b.dataset.trasaZywo) }));
  cel.querySelectorAll('[data-dowody-zywo]').forEach(b =>
    b.onclick = () => oknoZalacznikow(Number(b.dataset.dowodyZywo), b.dataset.klient || 'Dowody'));
  cel.querySelectorAll('[data-punkt-zywo]').forEach(b =>
    b.onclick = async () => {
      const t = await API.get('/api/trasy/' + b.dataset.trasa);
      ETA.policz(t);
      oknoSzczegolowPunktu(t, Number(b.dataset.punktZywo));
    });
  podepnijPunktyZywo(cel, data);
  const planuj2 = cel.querySelector('#p-planuj-2');
  if (planuj2) planuj2.onclick = () => nowaTrasa(dane.data);
  zastosujUkryciaPulpitu();              // odświeżenie co 30 s rysuje nagłówek od nowa — ukrycie zostaje
}

/* B4 (audyt 11.12.2026): „Ukryj” / „Pokaż” przy sekcjach Pulpitu SP — jak w Panelu Zarządczym GK (7.12): ukryta zostawia nagłówek,
   treść znika. Pamięć na osobę w tej przeglądarce pod NOWYM kluczem gk-trasy.pulpitUkryte = { <id osoby>: { sekcja: wpis } }
   (istniejące klucze bez zmian). Wpis: true = ukryta do „Pokaż”; { idy } przy „Do zatwierdzenia” = dostawy widoczne w chwili
   ukrycia — nowa dostawa odsłania sekcję sama (jak nowa awaria w Panelu). „Ostatnio zatwierdzone” było zwinięte od zawsze:
   tam przycisk otwiera i zamyka tę samą sekcję; od 17.12 (P-3) bez pamięci — każde wejście na Pulpit zaczyna od zwiniętej. */
const SEKCJE_PULPITU_SP = ['przyjecie', 'zywo', 'zatwierdzone', 'auta'];
const MAX_IDY_UKRYCIA_SP = 300;
let idyDoPrzyjeciaPulpitu = [];
function kluczOsobyPulpitu() { return stan.uz && stan.uz.id != null ? String(stan.uz.id) : ''; }
function wszystkieUkryciaPulpitu() {
  try { const w = JSON.parse(Pamiec.czytaj('pulpitUkryte') || '{}'); return w && typeof w === 'object' && !Array.isArray(w) ? w : {}; }
  catch (e) { return {}; }
}
function ukryteSekcjePulpitu() {
  const s = wszystkieUkryciaPulpitu()[kluczOsobyPulpitu()];
  return s && typeof s === 'object' ? s : {};
}
function zapiszUkryteSekcjePulpitu(s) {
  const ja = kluczOsobyPulpitu();
  if (!ja) return;
  const w = wszystkieUkryciaPulpitu();
  if (Object.keys(s).length) w[ja] = s; else delete w[ja];
  Pamiec.zapisz('pulpitUkryte', JSON.stringify(w));
}
function sekcjaPulpituUkryta(wpis, idyTeraz) {
  if (wpis === true) return true;
  if (wpis && typeof wpis === 'object' && Array.isArray(wpis.idy)) {
    const byly = new Set(wpis.idy.map(String));
    return !(idyTeraz || []).some(id => !byly.has(String(id)));
  }
  return false;
}
function przyciskUkryjSekcje(sekcja, widoczna) {
  const w = widoczna !== false;
  return `<button type="button" class="maly przelacz-sekcje" data-przelacz="${escHtml(sekcja)}" aria-expanded="${escHtml(String(w))}">${escHtml(w ? 'Ukryj' : 'Pokaż')}</button>`;
}
function zastosujUkryciaPulpitu() {
  const s = ukryteSekcjePulpitu();
  let zmiana = false;
  for (const sekcja of SEKCJE_PULPITU_SP) {
    const el = document.querySelector(`[data-sekcja-pulpitu="${sekcja}"]`);
    if (!el) continue;
    const b = el.querySelector(`[data-przelacz="${sekcja}"]`);
    if (sekcja === 'zatwierdzone') {
      if (b) { b.textContent = el.open ? 'Ukryj' : 'Pokaż'; b.setAttribute('aria-expanded', String(el.open)); }
      continue;
    }
    const ukryta = sekcjaPulpituUkryta(s[sekcja], sekcja === 'przyjecie' ? idyDoPrzyjeciaPulpitu : null);
    if (sekcja in s && !ukryta) { delete s[sekcja]; zmiana = true; }      // nowa dostawa odsłoniła sekcję
    el.classList.toggle('sekcja-zwinieta', ukryta);
    if (b) { b.textContent = ukryta ? 'Pokaż' : 'Ukryj'; b.setAttribute('aria-expanded', String(!ukryta)); }
  }
  if (zmiana) zapiszUkryteSekcjePulpitu(s);
}
function podepnijUkryciaPulpitu(pole) {
  // P-3 (właściciel 17.12): „Ostatnio zatwierdzone trasy (24h)” po każdym wejściu jest zwinięte — rozwinięcia nie pamiętamy
  // (dawny wpis „pokaz” w pamięci zostaje nieczytany; klucza nie ruszamy).
  const zatw = pole.querySelector('[data-sekcja-pulpitu="zatwierdzone"]');
  if (zatw) zatw.addEventListener('toggle', () => zastosujUkryciaPulpitu());
  pole.querySelectorAll('[data-sekcja-pulpitu]').forEach(el => el.addEventListener('click', ev => {
    const b = ev.target.closest('[data-przelacz]');
    if (!b || !el.contains(b) || !kluczOsobyPulpitu()) return;
    ev.preventDefault();                 // w <summary> sam przycisk nie przełącza <details> — robimy to niżej
    ev.stopPropagation();
    const sekcja = b.dataset.przelacz;
    if (sekcja === 'zatwierdzone') { el.open = !el.open; return; }
    const s = ukryteSekcjePulpitu();
    if (b.getAttribute('aria-expanded') === 'true') {
      s[sekcja] = sekcja === 'przyjecie' ? { idy: idyDoPrzyjeciaPulpitu.slice(0, MAX_IDY_UKRYCIA_SP).map(String) } : true;
    } else delete s[sekcja];
    zapiszUkryteSekcjePulpitu(s);
    zastosujUkryciaPulpitu();
    // Mapa Leaflet schowana pod display:none po odsłonięciu ma zły rozmiar.
    if (sekcja === 'auta' && pulpitAuta && pulpitAuta.mapa && pulpitAuta.mapa.invalidateSize) setTimeout(() => pulpitAuta.mapa.invalidateSize(), 0);
  }));
  zastosujUkryciaPulpitu();
}

/* ---- Rozwijana lista punktów trasy w toku (2026-11-18, decyzja właściciela)
   Zwinięta domyślnie; które trasy rozwinięto, pamięta NOWY klucz „zywo-rozwiniete-<id osoby>” (Pamiec, przedrostek
   gk-trasy.) — istniejących kluczy nie ruszamy. Dane punktów są w /api/trasy/<id>, dowody (miniatury) doładowują się
   dopiero po rozwinięciu z /api/przystanki/<id>/zalaczniki — te same funkcje co „Do zatwierdzenia” (htmlDowodow).
   Zamknięty punkt czekający na biuro ma tu „Zatwierdź” i „Zwróć kierowcy” (zapisBiura — działa też w kolejce).
   Konto „podgląd” widzi tylko stan punktów: bez dowodów i bez przycisków. */
const klienciTras = new Map();            // id trasy -> nazwy klientów punktów (dla filtra „Klient”)
const dowodyZywo = new Map();             // id punktu -> załączniki (zamknięty punkt zmienia się rzadko)

function klienciTrasZywo(t) {
  return klienciTras.get(t.id) || [t.biezacy && t.biezacy.klient, t.ostatni && t.ostatni.klient].filter(Boolean).join(' ');
}

async function wczytajKlientowTras(trasy) {
  await Promise.all(trasy.map(async t => {
    try {
      const pelna = await API.get('/api/trasy/' + t.id);
      klienciTras.set(t.id, (pelna.przystanki || []).map(x => x.klient_nazwa).filter(Boolean).join(' '));
    } catch (e) { /* zostają nazwy bieżącego i ostatniego punktu */ }
  }));
}

function kluczRozwinietychZywo() { return 'zywo-rozwiniete-' + (stan.uz && stan.uz.id != null ? stan.uz.id : 'x'); }

function czytajRozwinieteZywo() {
  try {
    const z = JSON.parse(Pamiec.czytaj(kluczRozwinietychZywo()) || '[]');
    return new Set(Array.isArray(z) ? z.filter(Number.isInteger) : []);
  } catch (e) { return new Set(); }
}

function zapiszRozwinieteZywo(zbior) { Pamiec.zapisz(kluczRozwinietychZywo(), JSON.stringify([...zbior].slice(-40))); }

function htmlPunktuZywo(x, token, podglad) {
  const zamkniety = x.status === 'dostarczone' || x.status === 'nieudane';
  const czeka = !!x.do_przyjecia && zamkniety;
  const status = x.status === 'dostarczone' ? ('<span class="plakietka ' + (czeka ? 'p-uwaga' : 'p-dostarczone') + '">' + ikonka('haczyk') + 'dostarczone</span>')
    : x.status === 'nieudane' ? `<span class="plakietka p-nieudane">${ikonka('zamknij')}${escHtml(x.powod || 'nieudane')}</span>`
    : x.status === 'odwolany' ? '<span class="plakietka p-oczekuje">odwołany</span>'
    : '<span class="plakietka p-oczekuje">do zrobienia</span>';
  const zatw = czeka ? '<span class="plakietka p-uwaga">czeka na zatwierdzenie</span>'
    : (zamkniety && x.przyjeto_o ? `<span class="plakietka p-oczekuje">${x.przyjete_auto ? 'zatwierdzone automatycznie' : 'zatwierdzone przez biuro'}</span>` : '')
    + (x.zamkniete_auto ? ' <span class="plakietka p-oczekuje">zamknięte automatycznie</span>' : '');
  return `<div class="zywo-punkt" data-zywo-punkt="${x.id}">
      <div><b>${escHtml(x.klient_nazwa || 'punkt')}</b> ${status} ${zatw}</div>
      <div class="male slaby">${zamkniety && x.zamkniete_o ? escHtml(samaGodzina(x.zamkniete_o)) : ''}${
        x.odebral && !podglad ? ' · odebrał: ' + escHtml(x.odebral) : ''}</div>
      ${x.notatka && !podglad ? `<div class="male">${escHtml(x.notatka)}</div>` : ''}
      ${!podglad ? htmlZaladunkuPozniej(x) : ''}
      ${zamkniety && !podglad ? htmlDowodow(x, token, true) : ''}
      ${czeka && !podglad ? `<div class="przyciski" style="margin-top:6px">
        <button class="maly" data-zywo-przyjmij="${x.id}">${ikonka('haczyk')}Zatwierdź</button>
        <button class="maly" data-zywo-zwroc="${x.id}">${ikonka('cofnij')}Zwróć kierowcy</button></div>` : ''}
    </div>`;
}

async function wypelnijPunktyZywo(det, data) {
  const id = Number(det.dataset.zywoPunkty);
  const cel = det.querySelector('.zywo-punkty-tresc');
  const podglad = jestPodgladem();
  try {
    const t = await API.get('/api/trasy/' + id);
    let token = '';
    if (!podglad) { try { token = await tokenDoPlikow(); } catch (e) { token = ''; } }
    const punkty = (t.przystanki || []).slice().sort((a, b) => (a.kolejnosc || 0) - (b.kolejnosc || 0));
    if (!podglad) {
      for (const x of punkty) {
        if (x.status !== 'dostarczone' && x.status !== 'nieudane') continue;
        if (!dowodyZywo.has(x.id)) {
          try { dowodyZywo.set(x.id, await API.get(`/api/przystanki/${x.id}/zalaczniki`)); } catch (e) { dowodyZywo.set(x.id, []); }
        }
        x.zalaczniki = dowodyZywo.get(x.id);
        x.data_trasy = t.data;            // zasady WZ (brakiDowodow) liczą się po dniu trasy
      }
    }
    cel.classList.remove('male', 'slaby');
    cel.innerHTML = punkty.length ? punkty.map(x => htmlPunktuZywo(x, token, podglad)).join('')
      : '<div class="male slaby">Trasa nie ma jeszcze punktów.</div>';
    podepnijPowiekszenia(cel);
    const przerysuj = () => { dowodyZywo.clear(); pokazEkran('pulpit', { data }); };
    cel.querySelectorAll('[data-zywo-przyjmij]').forEach(bt => bt.onclick = () =>
      przyjmijDostawe(Number(bt.dataset.zywoPrzyjmij), przerysuj, id, punkty.find(y => y.id === Number(bt.dataset.zywoPrzyjmij))));
    cel.querySelectorAll('[data-zywo-zwroc]').forEach(bt => bt.onclick = () => {
      const x = punkty.find(y => y.id === Number(bt.dataset.zywoZwroc));
      if (x) oknoZwrotuDostawy(x.id, x.klient_nazwa, przerysuj, id, x);
    });
  } catch (e) {
    cel.textContent = 'Nie udało się wczytać punktów — zamknij i otwórz jeszcze raz.';
  }
}

function podepnijPunktyZywo(cel, data) {
  const otwarte = czytajRozwinieteZywo();
  cel.querySelectorAll('[data-zywo-punkty]').forEach(det => {
    const id = Number(det.dataset.zywoPunkty);
    det.addEventListener('toggle', () => {
      const z = czytajRozwinieteZywo();
      if (det.open) z.add(id); else z.delete(id);
      zapiszRozwinieteZywo(z);
      if (det.open) wypelnijPunktyZywo(det, data);
    });
    // po podpięciu zdarzenia — „toggle” samo wczyta punkty; w zwiniętej linii trasy (P-2) dopiero po jej rozwinięciu
    if (otwarte.has(id) && !det.closest('[hidden]')) det.open = true;
  });
}

function odswiezajZywo(data) {
  clearInterval(zegarTablicy);
  zegarTablicy = setInterval(async () => {
    // Sam się wyłącza, gdy biuro zejdzie z pulpitu. Przy otwartym oknie
    // nie przerysowujemy — inaczej znikałoby komuś sprzed nosa.
    if (stan.ekran !== 'pulpit') { clearInterval(zegarTablicy); zegarTablicy = null; return; }
    const okno = document.getElementById('okno-tlo');
    if (okno && !okno.classList.contains('ukryty')) return;
    if (!navigator.onLine) return;
    const cel = document.getElementById('p-zywo');
    if (!cel) { clearInterval(zegarTablicy); zegarTablicy = null; return; }
    try { await rysujZywo(cel, data); } catch (e) { /* następna próba za 30 s */ }
    try { await odswiezAutaNaMapie(); } catch (e) { /* jw. */ }
  }, 30000);
}

/* =============================================================== KLIENCI */

/* Licznik nad listą klientów (T-06): bez szukania „13 klientów w kartotece”, przy szukaniu „2 z 13 klientów” — jak „N z M”
   w filtrach tras. Liczymy czynnych (schowani i przeniesieni nie należą do kartoteki, choć bywają na liście). */
function licznikKlientow(wszyscy, znalezieni) {
  const razem = (wszyscy || []).filter(k => k.aktywny).length;
  if (!znalezieni) return `${razem} ${odmiana(razem, 'klient', 'klientów', 'klientów')} w kartotece`;
  return `${znalezieni.filter(k => k.aktywny).length} z ${razem} ${odmiana(razem, 'klienta', 'klientów', 'klientów')}`;
}

/* Pusty wynik szukania klientów (T-06): karta z ikoną i przyciskiem, jak puste listy tras po filtrach. */
function pustoKlientow(fraza, filtry) {
  // 17.12 (filtry CRM): pusty wynik samych filtrów sprzedaży („Tylko z prospectingu”, Źródło, Archiwum…) to nie pusta
  // kartoteka — dawniej napis „Kartoteka klientów jest pusta” wyglądał jak zepsuty filtr.
  if (!fraza && filtry) return `<div class="karta"><div class="pusto"><span class="duza-ikona">${GKIkony.html('firma', 38)}</span>
      ${filtry === 'archiwum' ? 'W archiwum nie ma klientów pasujących do wybranych filtrów.' : 'Żaden klient nie pasuje do wybranych filtrów.'}
      <div style="margin-top:8px"><button type="button" class="maly" id="k-wyczysc-filtry">Wyczyść filtry</button></div></div></div>`;
  // Bez frazy (pusta kartoteka) nie ma czego czyścić — był napis „nie pasuje do „”” i przycisk bez obsługi (recenzja 7.12).
  if (!fraza) return `<div class="karta"><div class="pusto"><span class="duza-ikona">${GKIkony.html('firma', 38)}</span>
      Kartoteka klientów jest pusta.</div></div>`;
  return `<div class="karta"><div class="pusto"><span class="duza-ikona">${GKIkony.html('firma', 38)}</span>
      Żaden klient nie pasuje do „${escHtml(fraza)}”.
      <div style="margin-top:8px"><button type="button" class="maly" id="k-wyczysc-szukanie">Wyczyść szukanie</button></div></div></div>`;
}

/* Wybór właściciela 7.12 (T-07): przyciski nad listą „Brak na mapie” i „Bez adresu” z liczbą klientów — braków nie trzeba
   już wypatrywać w całej kartotece. Warunki te same, które widać na karcie klienta: plakietka „brak na mapie” (bez punktu
   na mapie) i napis „brak adresu” (bez ulicy, kodu i miasta). Łączą się z polem Szukaj. */
const BRAKI_KLIENTOW = { mapa: k => k.lat == null, adres: k => !adresJednymCiagiem(k) };
function klienciZBrakiem(lista, brak) {
  const warunek = BRAKI_KLIENTOW[brak];
  return warunek ? (lista || []).filter(warunek) : (lista || []);
}
function przyciskiBrakowKlientow(lista, wybrany) {
  const przycisk = (brak, napis) => {
    const ile = klienciZBrakiem(lista, brak).length, jest = (wybrany || '') === brak;
    return `<button type="button" class="chip${jest ? ' wybrany' : ''}" aria-pressed="${jest}" data-k-brak="${brak}"
      ${brak && !ile ? 'disabled' : ''}>${napis} (${ile})</button>`;
  };
  return przycisk('', 'Wszyscy') + przycisk('mapa', 'Brak na mapie') + przycisk('adres', 'Bez adresu');
}

/* 15.12 (testy Sprzedaży): klient poza listą czynnych ma JEDNĄ plakietkę, taką samą dla każdej roli — „w archiwum · powód”
   (połączony duplikat: „w archiwum · Duplikat”). Handlowiec dostaje od serwera skrót cudzego klienta (bez powodu) — wtedy samo
   „w archiwum”; „ukryty” zostaje tylko bez modułu Sprzedaży (dawne ukrycie klienta w biurze, bez archiwum). */
function etykietaArchiwumKlienta(k, sprzedaz) {
  const powod = k.archiwum_powod || (k.polaczony_z ? 'Duplikat' : '');
  return powod || sprzedaz ? ['w archiwum', powod].filter(Boolean).join(' · ') : 'ukryty';
}

EKRANY.klienci = {
  tytul: 'Klienci',
  async rysuj(pole, param) {
    const admin = kontoBiura();          // Prezes (podgląd) ogląda kartotekę bez „+ Nowy klient” i pliku (15.12)
    // Domyślnie POKAZUJEMY TYLKO CZYNNYCH. Wpisy przeniesione do naszych
    // lokalizacji zostają w bazie (trzyma je historia dostaw), ale w kartotece
    // wyglądały jak duplikaty — dwa razy ta sama nazwa, jedna wyszarzona.
    const zUkrytymi = !!param.ukryci;
    if (navigator.onLine) {
      try {
        stan.klienci = await API.get('/api/klienci' + (zUkrytymi ? '?wszyscy=1' : ''));
        stan.ukryciKlienci = kontoBiura() ? await API.get('/api/klienci/ukryci').catch(() => null) : null;
      } catch (e) { /* zostaje kopia */ }
    }
    // Sprzedaż (15.12): pola sprzedaży (status, opiekun, źródło) z modułu sprzedaży; handlowiec i przedstawiciel dostają listę
    // tylko stamtąd. Bez modułu — lista jak dotąd.
    const sprzedaz = typeof SprzedazUI !== 'undefined' && SprzedazUI.maSprzedaz();
    if (sprzedaz) {
      await SprzedazUI.ustawienia();
      stan.klienci = await SprzedazUI.wzbogacKlientow(stan.klienci || []);
    }
    const szukaj = (param.szukaj || '').toLowerCase();
    // T-07: wybrany przycisk braków; gdy takich klientów już nie ma (np. po poprawieniu adresu) — wraca „Wszyscy”.
    let brak = BRAKI_KLIENTOW[param.brak] && klienciZBrakiem(stan.klienci, param.brak).length ? param.brak : '';

    // Sprzedaż (15.12): szukanie jak w CRM — także NIP, osoba i e-mail.
    const pasujacy = (fraza) => klienciZBrakiem(stan.klienci, brak).filter(k =>
        (!fraza || (sprzedaz ? SprzedazUI.tekstSzukania(k) : k.nazwa + ' ' + k.miasto + ' ' + k.ulica + ' ' + (k.telefon || ''))
          .toLowerCase().includes(fraza)) && (!sprzedaz || SprzedazUI.pasujeKlient(k)));
    // 17.12 (filtry CRM): licznik i pusty wynik liczą też filtry sprzedaży (Prospecting, Źródło, Status…) i Archiwum.
    const archiwumSp = sprzedaz && SprzedazUI.archiwumKlientow();
    const filtrSp = () => !!(sprzedaz && (SprzedazUI.filtrKlientowAktywny() || archiwumSp));
    const licznik = (fraza) => {
      if (archiwumSp) {
        const n = pasujacy(fraza).length;
        return `${n} ${odmiana(n, 'klient', 'klientów', 'klientów')} w archiwum`;
      }
      return licznikKlientow(stan.klienci, fraza || brak || filtrSp() ? pasujacy(fraza) : null);
    };
    const rysujListe = (fraza) => {
      const wynik = pasujacy(fraza);
      if (!wynik.length) return pustoKlientow(fraza, archiwumSp ? 'archiwum' : brak || filtrSp());
      // T-27 (wybór 7.12): w kartotece znak firmy zamiast pierwszej litery i szary pasek — ciemny kwadrat z liczbą
      // zostaje tylko tam, gdzie liczba coś znaczy (dostawy trasy, kolejność punktów).
      // Decyzja 8.12 (D2): plakietka tylko przy braku („brak na mapie”) — zielone „na mapie” w każdym wierszu było szumem.
      return wynik.map(k => `<button class="przystanek s-oczekuje kartoteka" data-klient="${k.id}"
          style="${k.aktywny ? '' : 'opacity:.55'}">
          <span class="numer" aria-hidden="true">${GKIkony.html('firma', 20)}</span>
          <span class="srodek">
            <span class="nazwa">${escHtml(k.nazwa)}${k.aktywny ? ''
              : (k.przeniesiony_do
                 ? ' <span class="male slaby">— przeniesiony do miejsc wyjazdu</span>'
                 : ` <span class="plakietka p-oczekuje">${escHtml(etykietaArchiwumKlienta(k, sprzedaz))}</span>`)}</span>
            <span class="adres">${escHtml(adresJednymCiagiem(k)) || 'brak adresu'}</span>
            ${sprzedaz ? SprzedazUI.kontaktKlienta(k) : k.telefon || k.osoba ? `<span class="dopisek">${escHtml([k.osoba, k.telefon].filter(Boolean).join(' · '))}</span>` : ''}
            ${sprzedaz ? SprzedazUI.dopisekKlienta(k) : ''}
          </span>
          <span class="prawo">${k.lat == null
            ? '<span class="plakietka p-nieudane">brak na mapie</span>' : ''}</span>
        </button>`).join('');
    };

    pole.innerHTML = `
      <div class="pasek-narzedzi">
        <label class="szukaj-klientow">Szukaj<input id="k-szukaj" value="${escHtml(param.szukaj || '')}"
          placeholder="${sprzedaz ? 'nazwa, NIP, telefon, e-mail' : 'nazwa, miasto, ulica, telefon'}" autocomplete="off"></label>
        ${admin ? `<button class="glowny" id="k-nowy">+ Nowy klient</button>
                   <button id="k-plik">${ikonka('raporty')}Wczytaj z pliku</button>
                   ${menuPobierz(['klienci'], { klasa: 'do-prawej' })}`
          // Luki CRM 15.12: handlowiec i przedstawiciel też zakładają klienta (opiekun = on; kontrola duplikatów na serwerze).
          : sprzedaz && SprzedazUI.mozeDodacKlienta && SprzedazUI.mozeDodacKlienta() ? '<button class="glowny" id="k-nowy-sp">+ Nowy klient</button>' : ''}
      </div>
      <div class="chipy" id="k-braki" role="group" aria-label="Pokaż klientów">${przyciskiBrakowKlientow(stan.klienci, brak)}</div>
      ${sprzedaz ? SprzedazUI.filtryKlientowHtml() : ''}
      <div class="male slaby" style="margin-bottom:10px">
        <span id="k-licznik">${escHtml(licznik(szukaj))}</span>
        ${(stan.ukryciKlienci && stan.ukryciKlienci.ukryci) ? `·
          <a href="#" id="k-przelacz-ukrytych">${zUkrytymi ? 'ukryj schowane'
            : `pokaż schowane (${stan.ukryciKlienci.ukryci})`}</a>
          ${stan.ukryciKlienci.przeniesieni
            ? `<span class="slaby">— w tym ${stan.ukryciKlienci.przeniesieni}
               ${odmiana(stan.ukryciKlienci.przeniesieni, 'przeniesiony', 'przeniesione',
                         'przeniesionych')} do miejsc wyjazdu</span>` : ''}` : ''}
      </div>
      <div id="k-lista">${rysujListe(szukaj)}</div>`;

    const przypnij = () => pole.querySelectorAll('[data-klient]').forEach(b =>
      b.onclick = () => oknoKlienta(stan.klienci.find(k => k.id === Number(b.dataset.klient))));
    przypnij();
    const przelacz = pole.querySelector('#k-przelacz-ukrytych');
    if (przelacz) przelacz.onclick = e => {
      e.preventDefault();
      pokazEkran('klienci', { szukaj: param.szukaj, brak, ukryci: !zUkrytymi });
    };
    const poSzukaniu = () => {
      const fraza = pole.querySelector('#k-szukaj').value.trim().toLowerCase();
      pole.querySelector('#k-lista').innerHTML = rysujListe(fraza);
      pole.querySelector('#k-licznik').textContent = licznik(fraza);
      przypnij();
      const wyczysc = pole.querySelector('#k-wyczysc-szukanie');
      if (wyczysc) wyczysc.onclick = () => { const p = pole.querySelector('#k-szukaj'); p.value = ''; poSzukaniu(); p.focus(); };
      przypnijWyczyscFiltry();
    };
    const przypnijWyczyscFiltry = () => {
      const b = pole.querySelector('#k-wyczysc-filtry');
      if (b) b.onclick = () => {
        if (sprzedaz) SprzedazUI.wyczyscFiltryKlientow();
        pokazEkran('klienci', { szukaj: pole.querySelector('#k-szukaj').value, brak: '', ukryci: zUkrytymi });
      };
    };
    przypnijWyczyscFiltry();
    pole.querySelector('#k-szukaj').oninput = poSzukaniu;
    const przypnijBraki = () => pole.querySelectorAll('[data-k-brak]').forEach(b => b.onclick = () => {
      brak = b.dataset.kBrak;
      pole.querySelector('#k-braki').innerHTML = przyciskiBrakowKlientow(stan.klienci, brak);
      przypnijBraki(); poSzukaniu();
    });
    przypnijBraki();
    if (sprzedaz) SprzedazUI.podepnijFiltryKlientow(pole, () => pokazEkran('klienci', {
      szukaj: pole.querySelector('#k-szukaj').value, brak, ukryci: zUkrytymi }));
    if (szukaj) poSzukaniu();
    const nowySp = pole.querySelector('#k-nowy-sp');
    if (nowySp) nowySp.onclick = () => SprzedazUI.nowyKlient();
    if (admin) {
      pole.querySelector('#k-nowy').onclick = () => oknoKlienta(null);
      pole.querySelector('#k-plik').onclick = oknoImportuPliku;
      // Decyzja 4 (2026-12-10): kartoteka do Excela/PDF/CSV — z ukrytymi, gdy są pokazane.
      pole.querySelectorAll('.gk-pobierz [data-eksport]').forEach(b => b.onclick = () => pobierzCsv('klienci', '', '', '', zUkrytymi ? '&wszyscy=1' : ''));
      if (typeof GKPliki !== 'undefined') GKPliki.podepnij(pole, w => pobierzZestawienie('klienci', w.format, '', '', zUkrytymi ? '&wszyscy=1' : ''));
    }
  },
};

/* Wczytanie kartoteki wprost z pliku CSV albo Excela.

   Wklejanie przez schowek zostaje, bo bywa najszybsze przy trzech wierszach,
   ale kartoteki nikt nie wkleja recznie. Program pokazuje najpierw, JAK
   zrozumial plik — ktora kolumna jest czym i ile wierszy juz zna — bo import
   robiony w ciemno konczy sie kartoteka do recznego sprzatania.            */
/* Import z pliku (15.12, §6.17): pola sprzedaży i stan wiersza wobec kartoteki. */
const NAZWY_POL_SPRZEDAZY = { opiekun: 'Opiekun', status: 'Status klienta', zrodlo: 'Źródło', kwota_dostawy: 'Kwota za dostawę',
  zwolniony_transport: 'Zwolniony z transportu', warunki: 'Warunki handlowe', obrot_roczny: 'Roczny obrót (zł)',
  miesiace_zakupowe: 'Miesiące zakupowe w roku' };
function stanWierszaImportu(s) {
  const [n, k] = ({ nowy: ['nowy', 'p-planowana'], polaczony: ['połączony', 'p-dostarczone'], bez_zmian: ['bez zmian', 'p-oczekuje'],
    konflikt: ['konflikt', 'p-uwaga'] })[s] || [s || '', 'p-oczekuje'];
  return n ? `<span class="plakietka ${k}">${escHtml(n)}</span>` : '';
}
function oknoImportuPliku() {
  let plikBase64 = '', nazwaPliku = '', podglad = null;

  const rysujTresc = () => {
    if (!podglad) {
      return `<label>Plik z klientami
          <input type="file" id="ip-plik" accept=".csv,.txt,.xlsx,.xlsm"></label>
        <p class="male slaby">Przyjmuję CSV (średnik, przecinek albo tabulator) i Excel .xlsx, także z polskimi znakami.
          Kolumny rozpoznaję po zawartości — także w pliku <b>bez nagłówka</b>, z <b>adresem w jednej kolumnie</b>
          albo z kartoteką na <b>innej zakładce</b>. Przed zapisem pokażę podgląd do sprawdzenia.</p>`;
    }
    const opcje = (wybrane) => podglad.naglowek.map((h, i) =>
      `<option value="${i}" ${wybrane === i ? 'selected' : ''}>${escHtml(
        (podglad.ma_naglowek ? h : 'kolumna ' + (i + 1)) || 'kolumna ' + (i + 1))}</option>`).join('');
    return `
      <div class="wstega ${podglad.wierszy ? 'info' : 'uwaga'}">
        Widzę <b>${podglad.wierszy}</b> ${odmiana(podglad.wierszy, 'wiersz', 'wiersze', 'wierszy')}
        ${podglad.nowych != null
          // 15.12 (§6.17): łączenie z kartoteką — nowi / połączeni (dopisane puste pola) / bez zmian / konflikty (zostaje Panel SP).
          ? `· nowych <b>${podglad.nowych}</b> · połączonych <b>${podglad.polaczonych || 0}</b> · bez zmian ${podglad.bez_zmian || 0}
             · konfliktów ${podglad.konfliktow || 0}`
          : podglad.duplikatow ? `· <b>${podglad.duplikatow}</b> już
          ${odmiana(podglad.duplikatow, 'jest', 'są', 'jest')} w kartotece` : '· bez powtórek'}
        ${podglad.pustych ? `· ${podglad.pustych} pustych pominę` : ''}
        <div class="male" style="font-weight:400; margin-top:6px">
          ${podglad.ma_naglowek
            ? `Nagłówek jest w wierszu ${podglad.wiersz_naglowka + 1}.`
            : 'Nagłówka nie ma — kolumny rozpoznane po tym, co w nich jest.'}
          ${podglad.rozbijac_adres
            ? ' Adres jest sklejony w jednej kolumnie — rozbijam go na ulicę, kod i miasto.'
            : ''}
        </div>
      </div>
      <p class="male slaby">Sprawdź, czy program dobrze zrozumiał kolumny
        <span class="slaby">(${ikonka('podpowiedz')}= rozpoznane po zawartości, bez nagłówka)</span>:</p>
      <div class="dwie">
        ${podglad.pola.map(pole => `
          <label>${escHtml(NAZWY_POL_KLIENTA[pole] || pole)}${
            (podglad.zrodlo || {})[pole] === 'zawartość' ? (' ' + ikonka('podpowiedz')) : ''}
            <select data-mapuj="${pole}">
              <option value="-1">— nie ma —</option>
              ${opcje(podglad.mapowanie[pole])}
            </select></label>`).join('')}
      </div>
      ${podglad.pola_sprzedazy && podglad.sprzedaz ? `<p class="male slaby" style="margin-top:12px">Kolumny sprzedaży:</p>
      <div class="dwie">
        ${podglad.pola_sprzedazy.map(pole => `
          <label>${escHtml(NAZWY_POL_SPRZEDAZY[pole] || pole)}
            <select data-mapuj-sp="${pole}">
              <option value="-1">— nie ma —</option>
              ${opcje((podglad.mapowanie_sprzedazy || {})[pole])}
            </select></label>`).join('')}
      </div>` : ''}
      ${podglad.kolumny_sprzedazy_pominiete ? '<p class="male slaby">Kolumny sprzedaży (opiekun, status, źródło, warunki, obrót) zapisze tylko Szef Sprzedaży.</p>' : ''}
      ${(podglad.konflikty || []).length ? `<details class="jak-dziala"><summary>Konflikty: ${podglad.konflikty.length} — zostaje wartość z kartoteki, różnica trafi do historii klienta</summary>
        <div class="male">${podglad.konflikty.slice(0, 50).map(k => `${escHtml(k.nazwa)}: ${escHtml(NAZWY_POL_KLIENTA[k.pole] || NAZWY_POL_SPRZEDAZY[k.pole] || k.pole)}
          „${escHtml(String(k.w_trasach))}” (w pliku „${escHtml(String(k.w_pliku))}”)`).join('<br>')}</div></details>` : ''}
      <p class="male slaby" style="margin-top:12px">Pierwsze wiersze z pliku:</p>
      <div class="tabela-przewijana"><table><thead><tr>
        <th>Nazwa</th><th>Adres</th><th>Miasto</th><th>Telefon</th>${podglad.nowych != null ? '<th>Stan</th>' : ''}</tr></thead><tbody>
        ${podglad.podglad.map(w => `<tr style="${w.duplikat && !w.stan ? 'opacity:.5' : ''}">
          <td>${escHtml(w.nazwa)}${w.duplikat && !w.stan ? ' <span class="male slaby">(już jest)</span>' : ''}</td>
          <td>${escHtml(w.ulica)}</td><td>${escHtml(w.miasto)}</td><td>${escHtml(w.telefon)}</td>
          ${podglad.nowych != null ? `<td>${stanWierszaImportu(w.stan)}</td>` : ''}
        </tr>`).join('')}
      </tbody></table></div>
      <label class="plaska" style="margin-top:10px">
        <input type="checkbox" id="ip-pomijaj" checked> ${podglad.nowych != null
          ? 'Łącz z klientami, którzy już są w kartotece (dopisz tylko puste pola)'
          : 'Pomiń klientów, którzy już są w kartotece'}</label>`;
  };

  const otworz = () => okno({
    tytul: 'Wczytaj klientów z pliku',
    szerokie: true,
    tresc: rysujTresc(),
    poOtwarciu: () => {
      const wejscie = document.getElementById('ip-plik');
      if (!wejscie) return;
      wejscie.onchange = async () => {
        const plik = wejscie.files[0];
        if (!plik) return;
        nazwaPliku = plik.name;
        plikBase64 = await new Promise((zwroc, odrzuc) => {
          const czytnik = new FileReader();
          czytnik.onload = () => zwroc(czytnik.result);
          czytnik.onerror = () => odrzuc(new Error('Nie udało się odczytać pliku'));
          czytnik.readAsDataURL(plik);
        });
        const w = await sprobuj(() => API.post('/api/klienci/plik-podglad',
          { plik: plikBase64, nazwa: nazwaPliku }));
        if (!w) return;
        podglad = w;
        zamknijOkno();
        otworz();
      };
    },
    przyciski: podglad ? [
      { napis: 'Inny plik', klik: () => { podglad = null; zamknijOkno(); otworz(); } },
      { napis: `Wczytaj ${podglad.wierszy}`, klasa: 'glowny', klik: async z => {
        const mapowanie = {};
        document.querySelectorAll('[data-mapuj]').forEach(s => {
          mapowanie[s.dataset.mapuj] = Number(s.value);
        });
        if (mapowanie.nazwa < 0) return komunikat('Wskaż kolumnę z nazwą klienta', 'blad');
        const dane = {
          plik: plikBase64, nazwa: nazwaPliku, ma_naglowek: podglad.ma_naglowek,
          rozbijac_adres: podglad.rozbijac_adres, mapowanie,
          pomijaj_duble: document.getElementById('ip-pomijaj').checked,
        };
        // Serwer z łączeniem (15.12): „laczyc” = dopisz puste pola u istniejących; bez niego dawne „pomiń”.
        if (podglad.nowych != null) dane.laczyc = dane.pomijaj_duble;
        const sp = document.querySelectorAll('[data-mapuj-sp]');
        if (sp.length) {
          dane.mapowanie_sprzedazy = {};
          sp.forEach(s => { dane.mapowanie_sprzedazy[s.dataset.mapujSp] = Number(s.value); });
        }
        const w = await sprobuj(() => API.post('/api/klienci/plik-wykonaj', dane));
        if (!w) return;
        z();
        komunikat(`Dodano ${w.dodane}${w.polaczone ? `, połączono ${w.polaczone}` : ''}${w.konflikty ? `, konflikty ${w.konflikty} (zostały dane z kartoteki)` : ''}`
          + `${w.pominiete && w.polaczone == null ? `, pominięto ${w.pominiete}` : ''}`, 'ok');
        if (w.geokodowanych) {
          komunikat(`Adresy ${w.geokodowanych} klientów program znajduje w tle — `
            + 'to potrwa około minuty.', 'ok');
        }
        stan.klienci = [];      // wymus ponowne pobranie kartoteki
        pokazEkran('klienci');
      } },
    ] : [{ napis: 'Anuluj', klik: z => z() }],
  });
  otworz();
}

const NAZWY_POL_KLIENTA = {
  nazwa: 'Nazwa klienta', ulica: 'Ulica i numer', kod: 'Kod pocztowy', miasto: 'Miasto',
  osoba: 'Osoba kontaktowa', telefon: 'Telefon', email: 'E-mail', nip: 'NIP',
  godziny: 'Godziny przyjęć', uwagi: 'Uwagi',
};

function oknoKlienta(k) {
  const admin = kontoBiura();            // Prezes (podgląd): karta do odczytu, jak kierowca (15.12)
  const nowy = !k;
  k = k || { nazwa: '', ulica: '', kod: '', miasto: '', osoba: '', telefon: '', email: '',
    nip: '', godziny: '', uwagi: '', aktywny: 1 };

  // Sprzedaż (15.12): karta klienta dostaje sekcje Sprzedaż, Szanse i zadania, Historia kontaktów (sprzedaz.js) — to samo okno.
  const sprzedaz = !nowy && typeof SprzedazUI !== 'undefined' && SprzedazUI.maSprzedaz();
  if (!admin) {
    // Luki CRM 15.12: handlowiec / przedstawiciel przy SWOIM kliencie zmienia osobę, telefon, e-mail i uwagi (serwer:
    // POST /api/sprzedaz/klienci/<id> tylko u klienta, którego jest opiekunem) — zapis tym samym „Zapisz” co sekcja Sprzedaż.
    // U cudzego klienta karta do odczytu, z e-mailem i NIP-em.
    const edycja = sprzedaz && SprzedazUI.mozeZmieniacKarte && SprzedazUI.mozeZmieniacKarte(k);
    const email = String(k.email || '').trim();
    okno({
      tytul: k.nazwa,
      szerokie: sprzedaz,
      tresc: `<p><b>${escHtml(adresJednymCiagiem(k)) || 'brak adresu'}</b></p>
        ${k.nip ? `<p class="z-ikona">${ikonka('dokument')}NIP ${escHtml(k.nip)}</p>` : ''}
        ${edycja ? `<div class="dwie">
            <label>Osoba kontaktowa<input id="kh-osoba" value="${escHtml(k.osoba || '')}"></label>
            <label>Telefon<input id="kh-telefon" value="${escHtml(k.telefon || '')}" inputmode="tel"></label></div>
          <label>E-mail<input id="kh-email" value="${escHtml(email)}" inputmode="email"></label>
          ${k.godziny ? `<p class="z-ikona">${ikonka('zegar')}${escHtml(k.godziny)}</p>` : ''}
          <label>Uwagi <span class="slaby">(kierowca zobaczy je przy dostawie)</span><textarea id="kh-uwagi">${escHtml(k.uwagi || '')}</textarea></label>` : `
        ${k.osoba ? `<p class="z-ikona">${ikonka('osoba')}${escHtml(k.osoba)}</p>` : ''}
        ${k.telefon ? `<p><a href="tel:${escHtml(k.telefon.replace(/\s/g, ''))}">${ikonka('telefon-sluchawka')}${escHtml(k.telefon)}</a></p>` : ''}
        ${email ? `<p><a href="mailto:${escHtml(email)}">${ikonka('poczta')}${escHtml(email)}</a></p>` : ''}
        ${k.godziny ? `<p class="z-ikona">${ikonka('zegar')}${escHtml(k.godziny)}</p>` : ''}
        ${k.uwagi ? `<div class="wstega uwaga">${escHtml(k.uwagi)}</div>` : ''}`}`,
      // Handlowiec / przedstawiciel przy swoim kliencie: „Zapisz” zapisuje sekcję Sprzedaż (B2, 15.12).
      przyciski: edycja
        ? [{ napis: 'Zamknij', klik: z => z() }, { napis: 'Zapisz', klasa: 'glowny', klik: async z => {
          if (await SprzedazUI.zapiszKarte()) { komunikat('Zapisano', 'ok'); z(); pokazEkran('klienci'); }
        } }]
        : [{ napis: 'Zamknij', klik: z => z() }],
    });
    if (sprzedaz) SprzedazUI.dolaczDoKarty(k);
    return;
  }

  okno({
    szkic: 'klient-' + (nowy ? 'nowy' : k.id),
    szerokie: sprzedaz,
    tytul: nowy ? 'Nowy klient' : k.nazwa,
    tresc: `
      <label>Nazwa <span style="color:var(--czerwony)">*</span>
        <input id="kl-nazwa" value="${escHtml(k.nazwa)}" autocapitalize="words"></label>
      <label>Ulica i numer<input id="kl-ulica" value="${escHtml(k.ulica)}"></label>
      <div class="dwie">
        <label>Kod pocztowy<input id="kl-kod" value="${escHtml(k.kod)}" placeholder="00-000"></label>
        <label>Miasto<input id="kl-miasto" value="${escHtml(k.miasto)}"></label>
      </div>
      <div class="dwie">
        <label>Osoba kontaktowa<input id="kl-osoba" value="${escHtml(k.osoba)}"></label>
        <label>Telefon<input id="kl-telefon" value="${escHtml(k.telefon)}" inputmode="tel"></label>
      </div>
      <div class="dwie">
        <label>E-mail<input id="kl-email" value="${escHtml(k.email)}" inputmode="email"></label>
        <label>NIP<input id="kl-nip" value="${escHtml(k.nip)}"></label>
      </div>
      <label>Godziny przyjęć<input id="kl-godziny" value="${escHtml(k.godziny)}"
        placeholder="np. 7:00–15:00, w piątki do 13:00"></label>
      <label>Uwagi <span class="slaby">(kierowca zobaczy je przy dostawie)</span>
        <textarea id="kl-uwagi" placeholder="np. wjazd od podwórza, brama na kod 1234, wózek widłowy tylko do 14">${escHtml(k.uwagi)}</textarea>
      </label>
      ${nowy ? '' : `<label class="plaska"><input type="checkbox" id="kl-aktywny" ${k.aktywny ? 'checked' : ''}>
        Klient aktywny (odznacz, żeby schować z listy)</label>
        <div class="male slaby">Punkt na mapie: ${k.lat == null ? '<b>nie znaleziony</b>' : `${k.lat.toFixed(5)}, ${k.lon.toFixed(5)}`}</div>
        <button class="maly" id="kl-geo" style="margin-top:6px">${ikonka('szukaj')}Znajdź adres na mapie</button>
        <div class="okno-inne" id="kl-inne">
          <div class="okno-inne-tytul">Inne</div>
          <div class="przyciski">
            <button type="button" class="maly" id="kl-historia">${ikonka('zegar')}Historia dostaw</button>
            <button type="button" class="maly" id="kl-przenies">${ikonka('fabryka')}Przenieś do miejsc wyjazdu</button>
            ${jestAdministratorem() ? '<button type="button" class="maly niszczacy" id="kl-usun">Usuń</button>' : ''}
          </div>
        </div>`}`,
    przyciski: [
      // Wybór właściciela 7.12 (T-36): w stopce tylko „Anuluj” i „Zapisz”. „Historia”, „Przenieś do miejsc wyjazdu”
      // i „Usuń” (rzadkie) są w sekcji „Inne” na końcu okna — te same czynności, pytania i uprawnienia co dotąd.
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Zapisz', klasa: 'glowny', klik: async z => {
        const dane = {
          id: k.id, nazwa: val('kl-nazwa'), ulica: val('kl-ulica'), kod: val('kl-kod'),
          miasto: val('kl-miasto'), osoba: val('kl-osoba'), telefon: val('kl-telefon'),
          email: val('kl-email'), nip: val('kl-nip'), godziny: val('kl-godziny'),
          uwagi: val('kl-uwagi'),
          aktywny: nowy ? 1 : (document.getElementById('kl-aktywny').checked ? 1 : 0),
        };
        if (!dane.nazwa) { komunikat('Podaj nazwę klienta', 'blad'); return; }
        // Sprzedaż (B2, 15.12): ten sam „Zapisz” zapisuje też sekcję Sprzedaż karty (status, źródło, warunki, kwota) — przy błędzie okno zostaje.
        if (sprzedaz && SprzedazUI.zapiszKarte && !(await SprzedazUI.zapiszKarte())) return;
        // Edycja istniejącego klienta może poczekać w komputerze; nowy — nie (numer nadaje program).
        const w = await sprobuj(() => nowy ? API.post('/api/klienci', dane)
          : zapisBiura('POST', '/api/klienci', dane, {
            opis: 'klient „' + dane.nazwa + '”', zrodla: ['/api/klienci'],
            popraw: (sciezka, d) => { if (sciezka === '/api/klienci') wPamieci(d, k.id, x => Object.assign(x, dane)); },
          }), 'Zapisano');
        if (!w) return;
        z();
        if (dane.ulica || dane.miasto) {
          sprobuj(() => nowy ? API.post(`/api/klienci/${w.id}/geokoduj`)
            : zapisBiura('POST', `/api/klienci/${k.id}/geokoduj`, {}, { opis: 'adres klienta „' + dane.nazwa + '” na mapie' }))
            .then(() => pokazEkran('klienci'));
        } else {
          pokazEkran('klienci');
        }
      } },
    ],
    poOtwarciu: pole => {
      const geo = pole.querySelector('#kl-geo');
      if (geo) geo.onclick = async () => {
        const w = await sprobuj(() => API.post(`/api/klienci/${k.id}/geokoduj`), 'Znaleziono na mapie');
        if (w) { zamknijOkno(); pokazEkran('klienci'); }
      };
      if (nowy) return;
      const z = zamknijOkno;
      pole.querySelector('#kl-historia').onclick = () => oknoHistoriiKlienta(k.id, k.nazwa);
      pole.querySelector('#kl-przenies').onclick = async () => {
        if (!await potwierdz('Przenieść do miejsc wyjazdu?',
          'Ten wpis przestanie być odbiorcą, a stanie się naszym miejscem, z którego '
          + 'wyjeżdżamy. Adres, telefon i uwagi idą razem z nim. Jeśli był już na jakiejś '
          + 'trasie, zostanie w historii jako ukryty klient.')) return;
        const w = await sprobuj(() => API.post(`/api/klienci/${k.id}/na-lokalizacje`));
        if (!w) return;
        z();
        komunikat(w.schowany
          ? 'Przeniesione. Stary wpis został schowany, bo trzyma go historia dostaw — '
            + 'nie ma go już na liście klientów.'
          : 'Przeniesione do miejsc wyjazdu', 'ok');
        stan.klienci = []; await odswiezLokalizacje();
        pokazEkran('lokalizacje');
      };
      // R11: kasowanie klientów tylko administrator (biuro chowa klienta odznaczeniem „Klient aktywny”).
      const usun = pole.querySelector('#kl-usun');
      if (usun) usun.onclick = async () => {
        if (!await potwierdz('Usunąć klienta?',
          'Jeśli był na jakiejś trasie, zostanie tylko ukryty — historia dostaw musi się zgadzać.')) return;
        const w = await sprobuj(() => API.del('/api/klienci/' + k.id));
        if (!w) return;
        z();
        // Wcześniej program mówił po prostu „Gotowe", a wpis zostawał na liście —
        // wyglądało to, jakby przycisk nie działał. Teraz tłumaczy dlaczego.
        if (w.schowany) {
          komunikat(`Wpis został schowany, nie skasowany — trzyma go `
            + `${w.dostaw} ${odmiana(w.dostaw, 'dostawa', 'dostawy', 'dostaw')} w historii.`
            + (w.przeniesiony ? ' Samo miejsce jest w „Miejsca wyjazdu”.' : ''), 'ok');
        } else {
          komunikat('Klient usunięty', 'ok');
        }
        stan.klienci = [];
        pokazEkran('klienci');
      };
    },
  });
  if (sprzedaz) SprzedazUI.dolaczDoKarty(k);
}

function val(id) { return (document.getElementById(id).value || '').trim(); }

/* =============================================================== RAPORTY */

/* Raport pracy (2026-11-16): dzień po dniu ze ZLECEŃ (każdy dzień, w którym kierowca miał trasę) + ręczny raport
   kierowcy, jeśli jest. Dawny widok pokazywał tylko ręczne raporty, więc dzień bez wpisu kierowcy po prostu znikał. */
/* Kafelek liczby w raporcie pracy — kafelek GK jak na Pulpicie (blok GK-KAFELKI; wybór właściciela 7.12, T-39):
   podpis kolumny, liczba, pod nią drobne rozbicie (<small>). Czytelność 2 (pkt 9, właściciel 9.12): pod liczbą jedno
   źródło, pełne rozbicie w „i” w rogu kafelka (info = klucz definicji MiaryTras, ustawiany przy rysowaniu raportu). */
function kafelekZPodpisem(napis, wartosc, podpis, info) {
  const i = info && typeof MiaryTras !== 'undefined' ? MiaryTras.przycisk(info) : '';
  return `<div class="gk-kafelek"><span class="etykieta">${escHtml(napis)}</span><b>${wartosc}</b><small>${podpis}</small>${i}</div>`;
}

/* Rozbicie kafelków „Godziny pracy” i „Kilometry” do „i” (czytelność 2, pkt 9): pod liczbą zostaje jedno źródło, a pełny
   podział i objaśnienie różnicy oraz kilometrów z GPS (dawna legenda pod tabelą) stoją w dymku. Liczby te same. */
function opisyKafelkowRaportu(sumy, retencjaGpsDni) {
  const godz = h => godzinyMinuty((h || 0) * 60);
  return {
    // Spójność 10.12 (decyzja właściciela, T7): „i” przy każdym kafelku z liczbą (STYL-GK §1c) — także „Dni pracy” i „Dostawy”.
    'rb-dni': { nazwa: 'Dni pracy',
      tekst: 'Dzień pracy to jeden kierowca w jednym dniu (dwóch kierowców tego samego dnia = 2 dni). Liczą się dni z rozpoczętą trasą '
        + 'albo z raportem kierowcy; dzień z trasą bez startu („nie rozpoczęta”) jest w tabeli, ale nie w tej liczbie. Pod liczbą — dni '
        + 'zakończone bez raportu kierowcy (godziny i kilometry z tras i GPS). Odwołane trasy się nie liczą.' },
    'rb-dostawy': { nazwa: 'Dostawy',
      tekst: 'Punkty tras z tego okresu zamknięte jako dostarczone (także nasze miejsca: odbiór i doładunek). Pod liczbą — punkty '
        + 'zamknięte jako nieudane. Punkty jeszcze otwarte, odwołane i z odwołanych tras się nie liczą.' },
    'rb-godziny': { nazwa: 'Godziny pracy',
      tekst: `Z raportów kierowców ${godz(sumy.godziny_raportow)}, reszta z tras (start trasy do końca trasy albo ostatniego zamknięcia punktu). `
        + 'Różnica w tabeli to rozpiętość dnia z raportu (od startu do końca, bez odejmowania przerwy) minus rozpiętość z tras.' },
    'rb-km': { nazwa: 'Kilometry',
      tekst: `Z raportów kierowców ${liczbaPl(sumy.km_raportow || 0)} km, ze śladu GPS ${liczbaPl(sumy.km_z_gps || 0)} km, `
        + `szacunek z tras ${liczbaPl(sumy.km_z_trasy || 0)} km. Kilometry z GPS są liczone ze śladu w linii prostej, więc wychodzą `
        + `nieco niższe niż z licznika; ślad starszy niż ${retencjaGpsDni || 30} dni program kasuje.` },
  };
}

/* Wiersz raportu pracy (T-39; czytelność 2, pkt 9). Na komputerze dawne trzy kolumny „Godziny wg tras / Raport kierowcy /
   Różnica” to jedna „Godziny”: na górze godziny dnia pogrubione (z raportu kierowcy, a bez raportu — z tras), pod nimi
   małym drukiem drugie źródło i różnica. Na telefonie (≤ 820 px) wiersz to karta (.tabela-karty, data-etykieta) — bez
   przewijania w bok. Objaśnienia (skąd godziny wg tras, podział dnia na trasy i inną pracę) odsłania „więcej”: stają pod
   wierszem na całą szerokość tabeli. Usterki i uwagi stoją w osobnej linii pod wierszem — zawsze widoczne. Liczby te same. */
function wierszRaportuPracy(d, nr) {
  const godz = h => (h == null ? '—' : godzinyMinuty(h * 60));
  const r = d.raport;
  const roznica = d.roznica_godzin;
  const podzial = d.podzial && !d.podzial.brak && d.podzial.razem_min != null ? d.podzial : null;
  const stanDnia = d.bez_startu ? '<span class="slaby rb-nw">trasa bez startu</span>'
    : d.w_toku ? '<span class="plakietka p-w_toku">w toku</span>'
    : '<span class="male slaby rb-nw">bez raportu</span>';
  const skadGodziny = d.start_zlecen ? `${escHtml(d.zrodlo_godzin || '')}${
    d.najdluzsza_przerwa_min != null ? ` · najdłuższa przerwa między zamknięciami ${godzinyMinuty(d.najdluzsza_przerwa_min)}` : ''}` : '';
  const szczegoly = [
    r ? `<span class="slaby">Raport kierowcy:</span> ${escHtml(r.start_o || '—')}–${escHtml(r.koniec_o || '—')} · przerwa ${escHtml(r.przerwa_min || 0)} min` : '',
    skadGodziny ? `<span class="slaby">Godziny wg tras:</span> ${d.start_zlecen && r ? `${escHtml(d.start_zlecen)}–${escHtml(d.koniec_zlecen || '?')} · ` : ''}${skadGodziny}` : '',
    podzial ? `<span class="slaby">Cały dzień ${escHtml(podzial.start)}–${escHtml(podzial.koniec)}:</span> <b>${godzinyMinuty(podzial.razem_min)}</b>
      — trasy ${godzinyMinuty(podzial.trasy_min)} · inna praca ${godzinyMinuty(podzial.inna_min)} · pozostały ${godzinyMinuty(podzial.pozostale_min)}` : '',
    r ? '' : (d.bez_startu || d.w_toku ? '' : 'Bez raportu kierowcy — dane z tras.'),
  ].filter(Boolean);
  const przycisk = szczegoly.length
    ? ` <button type="button" class="rb-pokaz" data-rb-wiecej aria-expanded="false" aria-controls="rb-szczegoly-${nr}">więcej</button>` : '';
  const uwagi = [
    r && r.usterki ? `<b style="color:var(--czerwony)">${ikonka('ostrzezenie')}Usterki: ${escHtml(r.usterki)}</b>` : '',
    r && r.uwagi ? `<span class="slaby">Uwagi kierowcy:</span> ${escHtml(r.uwagi)}` : '',
    ...(d.uwagi_trasy || []).map(u => `<span style="color:var(--zolty)">${ikonka('ostrzezenie')}${escHtml(u.godzina)} ${
      escHtml(u.powod_nazwa)}${u.klient_nazwa ? ' · ' + escHtml(u.klient_nazwa) : ''}${u.notatka ? ': ' + escHtml(u.notatka) : ''}</span>`),
    ...(d.podzial && d.podzial.wpisy || []).map(x => `<span class="slaby">${escHtml(x.nazwa)} ${escHtml(x.od)}–${escHtml(x.do)}${
      x.notatka ? ' · ' + escHtml(x.notatka) : ''}</span>`),
  ].filter(Boolean);
  const znakUwag = r && r.usterki ? `<b class="rb-nw" style="color:var(--czerwony)">${ikonka('ostrzezenie')}usterki</b>`
    : (d.uwagi_trasy || []).length ? `<span class="rb-nw" style="color:var(--zolty)">${ikonka('ostrzezenie')}uwagi</span>`
    : uwagi.length ? '<span class="rb-nw slaby">uwagi</span>' : '';
  // Jedna kolumna „Godziny” (czytelność 2): różnica raportu i tras (czerwona od godziny) stoi małym drukiem przy drugim źródle.
  const roznicaHtml = roznica == null ? '' : ` · <span class="rb-nw" style="${Math.abs(roznica) >= 1 ? 'color:var(--czerwony);font-weight:700' : ''}">różnica ${
    roznica > 0 ? '+' : ''}${liczbaPl(roznica.toFixed(1))} h</span>`;
  // Pierwsza linia: godziny dnia pogrubione i skąd są, z „więcej”; druga małym drukiem: drugie źródło albo godziny i stan.
  // Godziny z raportu kierowcy (start–koniec, przerwa) są pod „więcej” — w komórce zostaje sama suma.
  const godziny = r
    ? `<b class="rb-nw">${godz(r.godziny)}</b> <span class="male slaby rb-nw">z raportu</span>${przycisk}<br><span class="male"><span class="slaby rb-nw">${
      d.start_zlecen ? 'wg tras ' + godz(d.godziny_zlecen) : 'bez tras'}</span>${roznicaHtml}</span>`
    : d.start_zlecen
      ? `<b class="rb-nw">${godz(d.godziny_zlecen)}</b> <span class="male slaby rb-nw">wg tras</span>${przycisk}<br><span class="male slaby rb-nw">${
        escHtml(d.start_zlecen)}–${escHtml(d.koniec_zlecen || '?')}</span> · ${stanDnia}`
      : podzial
        ? `<b class="rb-nw">${godzinyMinuty(podzial.razem_min)}</b> <span class="male slaby rb-nw">cały dzień</span>${przycisk}<br><span class="male slaby rb-nw">${
          escHtml(podzial.start)}–${escHtml(podzial.koniec)}</span> · ${stanDnia}`
        : stanDnia + przycisk;
  const auta = d.auta.length ? d.auta.map(a => `<span class="rb-nw">${escHtml(a)}</span>`).join(', ')
    : (r && r.pojazd_nazwa ? `<span class="rb-nw">${escHtml(r.pojazd_nazwa)}</span>` : '');
  const paliwo = [r && r.paliwo_l != null ? escHtml(r.paliwo_l) + ' l' : '', r && r.paliwo_pln != null ? liczbaPl(r.paliwo_pln.toFixed(2)) + ' zł' : '']
    .filter(Boolean).join('<br>');
  // Decyzja 8.12 (E6): dzień bez startu trasy ma przy dacie „nie rozpoczęta” — kafelek „Dni pracy” liczy tylko dni z rozpoczętą
  // trasą, a tabela pokazuje też dni zaplanowane; dopisek tłumaczy różnicę. Liczby bez zmian.
  // Puste komórki są naprawdę puste (bez spacji) — na telefonie karta je chowa (.tabela-karty td:empty).
  return `<tr class="rb-wiersz">
      <td class="rb-nw rb-dzien">${dzienNaEkranie(d.data)}${d.bez_startu ? '<br><span class="male slaby rb-nw">nie rozpoczęta</span>' : ''}</td>
      <td class="rb-nw rb-kierowca"><b>${escHtml(d.kierowca_imie)}</b></td>
      <td data-etykieta="Auto">${auta}</td>
      <td data-etykieta="Trasy">${d.tras ? `<span class="rb-nw">${d.tras} ${odmiana(d.tras, 'trasa', 'trasy', 'tras')} · ${d.punkty} ${
        odmiana(d.punkty, 'punkt', 'punkty', 'punktów')}</span><br>
        <span class="male rb-nw">${ikonka('haczyk')}${d.dostarczone}${d.nieudane ? ` · ${ikonka('zamknij')}${d.nieudane}` : ''}${
          d.otwarte ? ` · otwarte ${d.otwarte}` : ''}</span>`
        : '<span class="slaby rb-nw">brak tras</span>'}</td>
      <td data-etykieta="Godziny">${godziny}</td>
      <td class="rb-nw" data-etykieta="Kilometry">${d.km_auto != null ? `<b>${liczbaPl(d.km_auto)} km</b><br><span class="male slaby">${escHtml(d.zrodlo_km_auto || '')}</span>`
        : (r && r.km != null ? liczbaPl(r.km) + ' km' : '—')}${
        r && r.km != null && d.zrodlo_km_auto !== 'raport kierowcy' ? `<br><span class="male slaby">raport: ${liczbaPl(r.km)} km</span>` : ''}${
        d.km_gps != null && d.zrodlo_km_auto !== 'ślad GPS' ? `<br><span class="male slaby">GPS ok. ${liczbaPl(d.km_gps)} km</span>` : ''}</td>
      <td class="rb-nw" data-etykieta="Paliwo">${paliwo}</td>
      <td class="male rb-nw rb-znaki">${znakUwag}${znakUwag && d.trasy && d.trasy.length ? '<br>' : ''}${
        d.trasy && d.trasy.length ? `<a href="#" data-trasa-raport="${d.trasy[0]}">trasa</a>` : ''}</td>
    </tr>${uwagi.length ? `<tr class="rb-pod rb-uwagi"><td colspan="8" class="male"><div class="rb-pod-tresc">${uwagi.join('<br>')}</div></td></tr>` : ''}${
    szczegoly.length ? `<tr class="rb-pod rb-szczegoly" id="rb-szczegoly-${nr}" hidden><td colspan="8" class="male"><div class="rb-pod-tresc">${szczegoly.join('<br>')}</div></td></tr>` : ''}`;
}

/* „więcej” w wierszu raportu pracy: odsłania (i chowa) objaśnienia tego wiersza. */
function przelaczWiecejRaportu(przycisk) {
  const szczegoly = document.getElementById(przycisk.getAttribute('aria-controls'));
  if (!szczegoly) return;
  const pokaz = szczegoly.hidden;
  szczegoly.hidden = !pokaz;
  przycisk.setAttribute('aria-expanded', pokaz ? 'true' : 'false');
  przycisk.textContent = pokaz ? 'mniej' : 'więcej';
}

/* Raport pracy biura (decyzje właściciela 2026-11-23) — od nocy 10/11.12 części Statystyk, od 19.12 KPI → Dostawy (wskazniki.js → EKRANY.kpi).
   Szef Sprzedaży i Menedżer: „Godziny i kilometry” (rysujPraceKierowcow) i „Terminowość planowania”; biuro: „Do sprawdzenia”
   (rysujDoSprawdzenia) i dostawy do pobrania — serwer odmawia reszty (403), tu tych widoków po prostu nie ma. */

/* Adres pobrania trafia do historii przeglądarki, więc nie wkładamy w niego tokenu sesji — bierzemy osobny, ważny
   pięć minut i tylko do pobierania. adresDanych(): z GitHub Pages plik CSV wydaje program w biurze, nie Pages. */
async function pobierzCsv(nazwa, od, doDnia, kierowcaId, dodatki) {
  const w = await sprobuj(() => API.post('/api/eksport/token', { zakres: 'eksport' }));
  if (!w) return;
  const link = document.createElement('a');
  link.href = adresDanych(`/api/eksport/${nazwa}.csv?od=${od}&do=${doDnia}`
    + (kierowcaId ? '&kierowca=' + kierowcaId : '') + (dodatki || '')   // T3 (11.12): filtr kierowcy w każdym pliku
    + `&t=${encodeURIComponent(w.token)}`);
  link.download = '';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/* Właściciel 2026-12-10 (decyzja 4): jedno menu „Pobierz ▾” — Excel, PDF i dotychczasowy CSV (ten sam wzór w Panelu i GK Flota,
   wspólny moduł gk-pliki.js). Excel i PDF robi przeglądarka z TEGO SAMEGO pliku CSV z serwera (ten sam token, te same uprawnienia:
   tylko biuro), więc w każdym formacie są te same wiersze. CSV — bez zmian (pobierzCsv). */
const NAZWY_ZESTAWIEN = { dostawy: 'Dostawy', trasy: 'Trasy', klienci: 'Klienci', raporty: 'Raporty kierowców', 'raport-pracy-pelny': 'Raport pracy' };
/* Pliki z KPI (dawne Statystyki; Excel, PDF, CSV) pobiera tylko Szef Sprzedaży i Menedżer (decyzja właściciela 11.12) — biuro ogląda
   KPI bez „Pobierz”; serwer i tak odmawia (403). */
function mozePobieracPliki() { return czytaJakSzef(); }      // + Prezes (14.12, jak w GK Produkcja od 11.12)
function menuPobierz(grupy, opcje) {
  if (typeof GKPliki === 'undefined' || (jestPodgladem() && !jestPrezesem()) || !mozePobieracPliki()) return '';
  return GKPliki.menu(Object.assign({ grupy: grupy.map(g => (typeof g === 'string'
    ? { co: g, nazwa: grupy.length > 1 ? NAZWY_ZESTAWIEN[g] : '', formaty: ['xlsx', 'pdf', 'csv'], atrybuty: { csv: `data-eksport="${g}"` } } : g)) }, opcje || {}));
}
/* od/doDnia puste — zestawienie bez dat (klienci). dodatki — dopisane parametry adresu (np. „&wszyscy=1”). */
async function pobierzZestawienie(nazwa, format, od, doDnia, dodatki) {
  if (format === 'csv' || typeof GKPliki === 'undefined') return;
  const tekst = await sprobuj(async () => {
    const t = await API.post('/api/eksport/token', { zakres: 'eksport' });
    const odp = await pobierz(`/api/eksport/${nazwa}.csv?od=${od || ''}&do=${doDnia || ''}${dodatki || ''}&t=${encodeURIComponent(t.token)}`, { cache: 'no-store' });
    if (!odp.ok) {
      let opis = '';
      try { opis = (await odp.json()).blad || ''; } catch (e) { /* nie JSON */ }
      throw new Error(opis || `Serwer nie oddał zestawienia (${odp.status}). Spróbuj jeszcze raz.`);
    }
    return new TextDecoder('utf-8').decode(await odp.arrayBuffer());
  });
  if (tekst == null) return;
  const tabela = GKPliki.tabelaZCsv(tekst, { nazwa: NAZWY_ZESTAWIEN[nazwa] || nazwa });
  tabela.pusto = 'Brak pozycji w tym okresie.';
  const okres = od ? ` — ${dzienNaEkranie(od)}${doDnia && doDnia !== od ? '–' + dzienNaEkranie(doDnia) : ''}` : '';
  const dok = { tytul: (NAZWY_ZESTAWIEN[nazwa] || nazwa) + okres, podtytul: GKPliki.podpis(document.title || 'GK Strefa Płyt'),
                poziomo: tabela.kolumny.length > 6, bloki: [tabela] };
  try {
    const w = await GKPliki.zapisz(format, dok, `${nazwa}-${od || dzisiaj()}${doDnia && doDnia !== od ? '-' + doDnia : ''}`);
    if (!w.druk) komunikat('Pobrano: ' + w.nazwa, 'ok');
  } catch (e) { komunikat((e && e.message) || 'Nie udało się zapisać pliku.', 'blad'); }
}

async function rysujDoSprawdzenia(pole, param) {
  const od = param.od || przesunDate(dzisiaj(), -13);
  const doDnia = param.do || dzisiaj();
  pole.innerHTML = `
    <div class="pasek-narzedzi">
      <label>Od<input type="date" id="rb-od" value="${od}"></label>
      <label>Do<input type="date" id="rb-do" value="${doDnia}"></label>
      <button id="rb-14">Ostatnie 14 dni</button>
      <button id="rb-miesiac">Ten miesiąc</button>
      ${mozePobieracPliki() ? menuPobierz(['dostawy'], { napis: 'Pobierz dostawy' }) || `<button data-eksport="dostawy">${ikonka('pobierz')}Dostawy do Excela</button>` : ''}
    </div>
    <div class="wstega info" style="margin-bottom:12px">Godziny, kilometry i paliwo wszystkich kierowców oglądają, a pliki
      z KPI pobierają Szef Sprzedaży i Menedżer.</div>
    <div id="rb-braki"></div>`;
  const csv = pole.querySelector('[data-eksport]');
  if (csv) csv.onclick = () => pobierzCsv('dostawy', od, doDnia);
  if (typeof GKPliki !== 'undefined') GKPliki.podepnij(pole, w => pobierzZestawienie(w.co, w.format, od, doDnia));
  rysujBraki(pole.querySelector('#rb-braki'), od, doDnia);
  const odswiez = (o, d) => pokazEkran('kpi', { czesc: 'sprawdzenie', od: o, do: d });
  pole.querySelector('#rb-od').onchange = () => odswiez(pole.querySelector('#rb-od').value, pole.querySelector('#rb-do').value);
  pole.querySelector('#rb-do').onchange = () => odswiez(pole.querySelector('#rb-od').value, pole.querySelector('#rb-do').value);
  pole.querySelector('#rb-14').onclick = () => odswiez(przesunDate(dzisiaj(), -13), dzisiaj());
  pole.querySelector('#rb-miesiac').onclick = () => {
    const d = new Date();
    odswiez(dataLokalna(new Date(d.getFullYear(), d.getMonth(), 1)), dzisiaj());
  };
}

async function rysujPraceKierowcow(pole, param) {
  const od = param.od || przesunDate(dzisiaj(), -13);
  const doDnia = param.do || dzisiaj();
  const kierowcaId = param.kierowca ? String(param.kierowca) : '';
  const kierowcy = await listaKierowcow();
  const wynik = await API.get(`/api/raporty/pelne?od=${od}&do=${doDnia}${kierowcaId ? '&kierowca=' + kierowcaId : ''}`);
  const dni = wynik.dni || [];
  const sumy = wynik.sumy || {};
  const dlugosc = Math.round((new Date(doDnia + 'T12:00:00') - new Date(od + 'T12:00:00')) / 86400000) + 1;
  const godz = h => (h == null ? '—' : godzinyMinuty(h * 60));

  // Objaśnienie różnicy i kilometrów z GPS (dawna legenda pod tabelą) jest w „i” kafelków „Godziny pracy” i „Kilometry”
  // (czytelność 2, pkt 9) — definicje przed rysowaniem, bo MiaryTras.przycisk bez definicji nie rysuje „i”.
  if (typeof MiaryTras !== 'undefined') Object.assign(MiaryTras.DEFINICJE, opisyKafelkowRaportu(sumy, wynik.retencja_gps_dni));
  pole.innerHTML = `
    <div class="pasek-narzedzi">
      <label>Od<input type="date" id="rb-od" value="${od}"></label>
      <label>Do<input type="date" id="rb-do" value="${doDnia}"></label>
      ${kierowcy.length ? `<label>Kierowca<select id="rb-kierowca">
        <option value="">— wszyscy —</option>
        ${kierowcy.map(k => `<option value="${k.id}"${String(k.id) === kierowcaId ? ' selected' : ''}>${
          escHtml(k.imie)}</option>`).join('')}</select></label>` : ''}
      <button id="rb-14">Ostatnie 14 dni</button>
      <button id="rb-miesiac">Ten miesiąc</button>
      ${menuPobierz(['raport-pracy-pelny', 'raporty', 'dostawy']) || `<button class="glowny" data-eksport="raport-pracy-pelny">${ikonka('pobierz')}Raport pracy do Excela</button>
      <button data-eksport="raporty">${ikonka('pobierz')}Same raporty kierowców</button>
      <button data-eksport="dostawy">${ikonka('pobierz')}Dostawy do Excela</button>`}
    </div>

    <!-- T-39 (7.12): JEDNA informacja o tym, skąd jest raport (dotąd to samo mówiły trzy miejsca: wstęga zakresu,
         wstęga „N dni nie ma raportu” i dopisek pod tabelą). Liczba dni bez raportu kierowcy stoi na kafelku. -->
    <div class="wstega info" id="rb-info" style="margin-bottom:12px">Zakres: <b>${dzienNaEkranie(od)} – ${dzienNaEkranie(doDnia)}</b>
      (${dlugosc} ${odmiana(dlugosc, 'dzień', 'dni', 'dni')}). Raport pracy tworzy się sam z tras, zamknięć punktów i śladu GPS;
      własny raport kierowcy ma pierwszeństwo.</div>

    <div class="kafelki-liczb gk-kafelki raport-kafelki" aria-label="Podsumowanie zakresu">
      ${kafelekZPodpisem('Dni pracy', sumy.dni || 0, `${sumy.dni_bez_raportu || 0} bez raportu kierowcy`, 'rb-dni')}
      ${kafelekZPodpisem('Godziny pracy', godz(sumy.godziny != null ? sumy.godziny : (sumy.godziny_raportow || sumy.godziny_zlecen || 0)),
        `z raportów ${godz(sumy.godziny_raportow || 0)}`, 'rb-godziny')}
      ${kafelekZPodpisem('Kilometry', liczbaPl(sumy.km != null ? sumy.km : (sumy.km_raportow || 0)),
        `z raportów ${liczbaPl(sumy.km_raportow || 0)}`, 'rb-km')}
      ${kafelekZPodpisem('Dostawy', sumy.dostarczone || 0, `${sumy.nieudane || 0} nieudanych`, 'rb-dostawy')}
    </div>

    <!-- 14.12.2026 (F): bez wstęgi o raportach w „Odrzuconych” — leżą do wglądu w Ustawienia → Serwer → Odrzucone zapisy. -->

    <div id="rb-braki"></div>

    <div class="karta" style="margin-top:16px">
      <div class="tabela-przewijana">
        <table class="raport-pracy tabela-karty">
          <thead><tr>
            <th>Dzień</th><th>Kierowca</th><th>Auto</th><th>Trasy</th><th>Godziny</th>
            <th>km</th><th>Paliwo</th><th>Usterki / uwagi</th>
          </tr></thead>
          <tbody>${dni.length ? dni.map(wierszRaportuPracy).join('')
    : '<tr><td colspan="8"><div class="pusto">W tym okresie nie ma ani tras, ani raportów.</div></td></tr>'}
          </tbody>
        </table>
      </div>
    </div>`;
  if (typeof MiaryTras !== 'undefined') MiaryTras.podlacz(pole);
  pole.querySelectorAll('[data-rb-wiecej]').forEach(b => b.onclick = () => przelaczWiecejRaportu(b));

  pole.querySelectorAll('[data-eksport]').forEach(przycisk =>
    przycisk.onclick = () => pobierzCsv(przycisk.dataset.eksport, od, doDnia, kierowcaId));
  if (typeof GKPliki !== 'undefined') GKPliki.podepnij(pole, w => pobierzZestawienie(w.co, w.format, od, doDnia,
    kierowcaId ? '&kierowca=' + kierowcaId : ''));

  rysujBraki(pole.querySelector('#rb-braki'), od, doDnia);

  pole.querySelectorAll('[data-trasa-raport]').forEach(a => a.onclick = e => {
    e.preventDefault();
    pokazEkran('trasa', { id: Number(a.dataset.trasaRaport) });
  });

  const odswiez = () => pokazEkran('kpi', { czesc: 'praca',
    od: pole.querySelector('#rb-od').value, do: pole.querySelector('#rb-do').value,
    kierowca: (pole.querySelector('#rb-kierowca') || {}).value || '',
  });
  pole.querySelector('#rb-od').onchange = odswiez;
  pole.querySelector('#rb-do').onchange = odswiez;
  const wybor = pole.querySelector('#rb-kierowca');
  if (wybor) wybor.onchange = odswiez;
  pole.querySelector('#rb-14').onclick = () => pokazEkran('kpi', { czesc: 'praca',
    od: przesunDate(dzisiaj(), -13), do: dzisiaj(), kierowca: kierowcaId,
  });
  pole.querySelector('#rb-miesiac').onclick = () => {
    const d = new Date();
    pokazEkran('kpi', { czesc: 'praca',
      // Pierwszy dzień miesiąca o północy CZASU LOKALNEGO — przez UTC wychodził
      // ostatni dzień poprzedniego miesiąca.
      od: dataLokalna(new Date(d.getFullYear(), d.getMonth(), 1)),
      do: dzisiaj(),
      kierowca: kierowcaId,
    });
  };
}

/* Minuty na czytelne „6 h 40 min" — biuro planuje dzien, a nie liczy w glowie. */
function godzinyMinuty(minuty) {
  const m = Math.max(0, Math.round(minuty || 0));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}

/* ============================================================ USTAWIENIA */

/* Nazwy ról jak w Moim koncie (NAZWA_ROLI w app.js, NAZWY_ROL w trasex.py; decyzja właściciela 2026-11-19). Kody ról
   bez zmian. Rola programu `admin` = Szef Sprzedaży (z roli huba trasy_admin) albo Menedżer (admin całego GK) — uprawnienia
   te same, ale konto Menedżera z Panelu serwer opisuje `etykieta_roli` = „Menedżer” („Rozróżnij w Trasach”,
   2026-11-19). Bez tego pola (starszy serwer) — nazwa roli z tej listy, jak dotąd. */
const OPIS_ROLI = { admin: 'Szef Sprzedaży', biuro: 'Spedytor', kierowca: 'Kierowca', podglad: 'Podgląd', prezes: 'Prezes',
                    handlowiec: 'Handlowiec', przedstawiciel: 'Przedstawiciel', podglad_spedytora: 'Podgląd Spedycji' };
function nazwaRoliKonta(x) {
  return (x && x.etykieta_roli) || OPIS_ROLI[x && x.rola] || (x && x.rola) || '';
}

function kartaFirmyUst(ustawienia, tylkoOdczyt) {
  return `
      <div class="karta">
        <h2>Firma i baza</h2>
        <label>Nazwa firmy<input id="u-firma" value="${escHtml(ustawienia.firma || '')}"></label>
        <label>Adres bazy / magazynu <span class="slaby">(punkt startu i powrotu przy liczeniu tras)</span>
          <input id="u-baza" value="${escHtml(ustawienia.baza_adres || '')}"
                 placeholder="np. ul. Przemysłowa 10, 62-800 Kalisz"></label>
        <div class="male slaby">${ustawienia.baza_lat
          ? `Znaleziona na mapie: ${escHtml(ustawienia.baza_lat)}, ${escHtml(ustawienia.baza_lon)}`
          // Biuro widzi Ustawienia firmy tylko do odczytu — „zapisz adres” byłoby poleceniem, którego nie wykona (przegląd 2026-12-05).
          : tylkoOdczyt ? 'Jeszcze nie odnaleziona na mapie.' : 'Jeszcze nie odnaleziona na mapie — zapisz adres, spróbuję go znaleźć.'}</div>
        <label style="margin-top:14px">Powody nieudanych dostaw
          <span class="slaby">(jeden w każdej linii — kierowca wybiera z tej listy)</span>
          <textarea id="u-powody" style="min-height:140px">${escHtml(ustawienia.powody_nieudanych || '')}</textarea>
        </label>
        <button class="glowny zapisz-ustawienia">Zapisz ustawienia</button>
      </div>`;
}

const DNI_USTAWIEN = [[1, 'Poniedziałek'], [2, 'Wtorek'], [3, 'Środa'], [4, 'Czwartek'], [5, 'Piątek'], [6, 'Sobota'], [7, 'Niedziela']];

/* Dni tygodnia (tylko Szef): czy pracujemy, o której domyślnie ruszają trasy i kiedy kończy się zmiana. Pusta godzina =
   „jak dotąd” (wyjazd z pola wyżej, brak końca zmiany); bez zmian w tabeli ustawienie zostaje puste. */
function kartaDniTygodniaUst(ustawienia) {
  let plan = {};
  try { plan = JSON.parse(ustawienia.dni_tygodnia || '{}') || {}; } catch (e) { plan = {}; }
  return `<fieldset class="dni-tygodnia"><legend>Dni tygodnia</legend>
      <p class="male slaby">Dzień pracy decyduje o propozycjach dat przy imporcie, o kalendarzu i o terminie układania tras;
        święta zostają wolne.</p>
      <table class="tabela-dni"><thead><tr><th>Dzień</th><th>Pracujemy</th><th>Wyjazd</th><th>Koniec zmiany</th></tr></thead><tbody>
      ${DNI_USTAWIEN.map(([nr, nazwa]) => {
        const wpis = plan[nr] || {};
        const praca = typeof wpis.praca === 'boolean' ? wpis.praca : nr < 6;
        return `<tr><th scope="row">${nazwa}</th>
          <td><label class="zaznacz-cel"><input type="checkbox" id="u-dt-praca-${nr}" aria-label="${nazwa}: pracujemy"${praca ? ' checked' : ''}></label></td>
          <td><input type="time" id="u-dt-wyjazd-${nr}" aria-label="${nazwa}: godzina wyjazdu" value="${escHtml(wpis.wyjazd || '')}"></td>
          <td><input type="time" id="u-dt-koniec-${nr}" aria-label="${nazwa}: koniec zmiany" value="${escHtml(wpis.koniec || '')}"></td></tr>`;
      }).join('')}
      </tbody></table></fieldset>`;
}

/* Z tabeli do zapisu: tylko odstępstwa od domyślnych (pracują pn–pt, godziny puste); same domyślne = puste ustawienie. */
function zbierzDniTygodnia() {
  const plan = {};
  DNI_USTAWIEN.forEach(([nr]) => {
    const wpis = {};
    const praca = document.getElementById('u-dt-praca-' + nr).checked;
    if (praca !== (nr < 6)) wpis.praca = praca;
    const wyjazd = document.getElementById('u-dt-wyjazd-' + nr).value;
    const koniec = document.getElementById('u-dt-koniec-' + nr).value;
    if (wyjazd) wpis.wyjazd = wyjazd;
    if (koniec) wpis.koniec = koniec;
    if (Object.keys(wpis).length) plan[nr] = wpis;
  });
  return Object.keys(plan).length ? JSON.stringify(plan) : '';
}

function kartaGodzinUst(ustawienia) {
  return `
      ${zwin('Godziny dojazdu', '', `
        <p class="male">Z tego program liczy, o której auto będzie u każdego klienta, i ostrzega, gdy nie zdąży przed zamknięciem.</p>
        <div class="trzy">
          <label>Godzina wyjazdu z bazy
            <input type="time" id="u-wyjazd" value="${escHtml(ustawienia.godzina_wyjazdu || '08:00')}"></label>
          <label>Średnia prędkość (km/h)
            <input type="number" id="u-predkosc" min="20" max="120"
                   value="${escHtml(ustawienia.srednia_predkosc || '50')}"></label>
          <label>Rozładunek u klienta (min)
            <input type="number" id="u-rozladunek" min="0" max="240"
                   value="${escHtml(ustawienia.czas_rozladunku_min || '15')}"></label>
        </div>
        <div class="dwie">
          <label>Załadunek w naszym magazynie (min)
            <input type="number" id="u-zaladunek" min="0" max="240"
                   value="${escHtml(ustawienia.czas_zaladunku_min || '30')}"></label>
          <label>Cisza telefonu — alarm po (min)
            <input type="number" id="u-cisza" min="15" max="480"
                   value="${escHtml(ustawienia.cisza_alarm_min || '90')}"></label>
        </div>
        <label class="plaska"><input type="checkbox" id="u-push-zatw"
          ${String(ustawienia.push_do_zatwierdzenia || '1') === '0' ? '' : 'checked'}>
          Powiadom biuro, gdy kierowca zamknie dostawę i czeka ona na zatwierdzenie</label>
        ${jestAdministratorem() ? kartaDniTygodniaUst(ustawienia) : ''}
        ${jestAdministratorem() ? `<label>Terminowość planowania — termin (pełna godzina, 0–23)
            <input type="number" id="u-plan-termin" min="0" max="23" step="1"
                   value="${escHtml(ustawienia.plan_termin_godz || '17')}">
            <span class="male slaby">Trasa jest w terminie, gdy zaplanowano ją najpóźniej o tej godzinie poprzedniego dnia
              roboczego.</span></label>` : ''}
        ${jakDziala(`<p>Program liczy w przeglądarce, więc działa też w telefonie bez zasięgu. To szacunek, nie nawigacja:
          odległość w linii prostej razy 1,35, bo drogi nie są proste. W ciągu dnia godziny liczą się od ostatniej zamkniętej
          dostawy, a nie od porannego planu — po pierwszym opóźnieniu reszta i tak byłaby nieprawdziwa.</p>
          <p>Cisza telefonu: po tylu minutach bez kontaktu z telefonem kierowcy
          sekcja „Trasy dziś” na Pulpicie zapali ostrzeżenie. Brak kontaktu zwykle znaczy brak zasięgu, a nie brak pracy — ale biuro ma o tym wiedzieć.</p>
          <p>Powiadomienie o dostawie do zatwierdzenia: jedno na trasę (po minucie, żeby nie dzwoniło przy każdym punkcie);
          nic, jeśli dostawę zdążono już zatwierdzić. Dotyka telefonów z włączonymi powiadomieniami.</p>
          ${jestAdministratorem() ? `<p>Ostrzeżenie „po końcu zmiany” pokazuje się na trasie, gdy szacowany powrót wypada po godzinie
          z kolumny „Koniec zmiany”. „Terminowość planowania” w Raporcie pracy zmienia i ogląda tylko Szef Sprzedaży albo
          Menedżer.</p>` : ''}`)}
        <button class="glowny zapisz-ustawienia">Zapisz ustawienia</button>`)}`;
}

function kartaPrzerwUst(ustawienia) {
  return `
      ${zwin('Przerwy kierowcy', String(ustawienia.przerwy_wlaczone || '1') === '0'
        ? '<span class="plakietka p-oczekuje">wyłączone</span>'
        : ('<span class="plakietka p-dostarczone">' + ikonka('haczyk') + 'doliczane</span>'), `
        <p class="male">Do czasu trasy program dolicza <b>przerwy kierowcy</b>; <b>rozładunek u klienta nie jest przerwą</b>.</p>
        <label class="plaska"><input type="checkbox" id="u-przepisy"
          ${String(ustawienia.przerwy_wlaczone || '1') === '0' ? '' : 'checked'}>
          Doliczaj przerwy do czasu trasy</label>
        <div class="dwie">
          <label>Po ilu minutach jazdy przerwa
            <input type="number" id="u-jazda-przerwa" min="30" max="900"
                   value="${escHtml(ustawienia.jazda_do_przerwy_min || '270')}"></label>
          <label>Ile trwa ta przerwa (min)
            <input type="number" id="u-przerwa" min="0" max="240"
                   value="${escHtml(ustawienia.przerwa_min || '45')}"></label>
        </div>
        <div class="dwie">
          <label>Po ilu minutach pracy przerwa
            <input type="number" id="u-praca-przerwa" min="30" max="900"
                   value="${escHtml(ustawienia.praca_do_przerwy_min || '360')}"></label>
          <label>Ile trwa ta przerwa (min)
            <input type="number" id="u-przerwa-praca" min="0" max="240"
                   value="${escHtml(ustawienia.przerwa_pracownicza_min || '30')}"></label>
        </div>

        <div class="dwie">
          <label>Długi dzień: powyżej ilu minut pracy
            <input type="number" id="u-dluga-praca" min="60" max="900"
                   value="${escHtml(ustawienia.dluga_praca_min || '540')}"></label>
          <label>...tyle przerwy łącznie (min)
            <input type="number" id="u-przerwa-dluga" min="0" max="240"
                   value="${escHtml(ustawienia.przerwa_dlugiej_pracy_min || '45')}"></label>
        </div>
        <div class="dwie">
          <label>Ostrzegaj powyżej (min jazdy dziennie)
            <input type="number" id="u-limit-jazdy" min="60" max="1200"
                   value="${escHtml(ustawienia.dobowy_limit_jazdy_min || '540')}"></label>
          <label>Ostrzegaj powyżej (min całego dnia)
            <input type="number" id="u-doba" min="60" max="1440"
                   value="${escHtml(ustawienia.doba_pracy_min || '780')}"></label>
        </div>
        ${jakDziala(`<p>Rozładunek u klienta to praca, więc licznik jazdy leci dalej; przerwa wypada w drodze, w chwili
          wyczerpania limitu. Praca to jazda razem z postojami — przerwy z jazdy zaliczają się do tego wymiaru, dokładamy
          tylko brakującą różnicę. Doliczanie można wyłączyć osobno dla każdego auta (przełącznik przy aucie).</p>
          <p>Wszystkie liczby ustawiacie sami. Domyślne wartości wzięliśmy z rozporządzenia 561/2006 i ustawy o czasie pracy
          kierowców — jako rozsądny punkt wyjścia, nie dlatego, że coś je narzuca.</p>`)}
        <button class="glowny zapisz-ustawienia">Zapisz ustawienia</button>`)}`;
}

/* Ustawienia dla biura („kierownika GK Trasy"): tylko wymogi operacyjne. Nie
   pytamy o konta, IKOL ani kopie — te endpointy są tylko dla administratora
   i 403 zepsułby cały ekran. Serwer i tak odrzuci każdy inny klucz. */
/* Konta kierowców dla biura (2026-11-03: „admin i biuro mogą tworzyć konta kierowców”). To samo okno co u administratora
   (oknoKontaZespolu) — konto powstaje w Panelu, jedno dla osoby we wszystkich aplikacjach GK — ale tylko kierowcy:
   biura i administratorów prowadzi administrator (serwer i Panel pilnują tego samego). */
function kartaKontKierowcow(ustawienia, konta) {
  const mozna = kontaZespolu(ustawienia);
  const powod = (ustawienia.konta_zespolu || {}).powod;
  return `<div class="karta">
    <div class="karta-gora"><h2>Konta kierowców</h2>
      ${mozna ? '<button class="maly glowny" id="u-nowy-kierowca">+ Dodaj kierowcę</button>' : ''}</div>
    <div class="wstega info">${mozna
      ? 'Kierowcę zakładasz tutaj — konto powstaje w <b>GK Produkcja</b>, jedno dla osoby we wszystkich aplikacjach GK. Hasło startowe: <b>haslo123</b>.'
      : powod === 'awaryjny' ? 'Kierowców zakłada osoba z kontem z GK Produkcja — zaloguj się swoim kontem z GK Produkcja.'
        : 'Teraz kierowców zakłada się w <b>GK Produkcja → Ustawienia → Pracownicy</b> (brak połączenia z GK Produkcja).'}</div>
    ${blokKierowcowZablokowanych(konta)}
    <div class="tabela-przewijana"><table>
      <thead><tr><th>Imię</th><th>Login</th><th>Telefon</th><th></th></tr></thead>
      <tbody>${(konta || []).map(x => `<tr style="${x.aktywny ? '' : 'opacity:.5'}">
        <td><b>${escHtml(x.imie)}</b>${x.aktywny ? '' : ' <span class="male">(wyłączone)</span>'}
          ${x.aktywny && x.haslo_do_zmiany
            ? '<br><span class="male slaby">hasło startowe — ustawi przy pierwszym logowaniu</span>' : ''}</td>
        <td>${escHtml(x.login)}</td><td>${escHtml(x.telefon || '')}</td>
        <td class="kol-akcji">${x.mozna_zmienic && mozna ? `<button class="maly" data-kierowca-konto="${x.id}">${ikonka('edytuj')}Zmień</button>` : ''}</td>
      </tr>`).join('') || '<tr><td colspan="4" class="slaby">Nie ma jeszcze kierowców.</td></tr>'}</tbody>
    </table></div></div>`;
}

/* „Kierowcy zablokowani” (2026-11-09, jak w GK Flota): kto z kierowców czeka albo jest zablokowany przy logowaniu
   z internetu, z przyciskiem „Odblokuj”. Biuro odblokowuje tylko kierowców (serwer pilnuje tego samego); administrator
   ma „Odblokuj” przy każdym koncie w Ustawieniach → Ludzie. Z firmowego wifi kierowca wchodzi normalnie. */
function blokKierowcowZablokowanych(konta) {
  const zablokowani = (konta || []).filter(x => (x.z_internetu || {}).blokada);
  if (!zablokowani.length) return '<p class="male slaby" style="margin:8px 0">Nikt z kierowców nie jest zablokowany przy logowaniu z internetu.</p>';
  return `<div class="wstega blad" id="u-kierowcy-zablokowani"><b>Kierowcy zablokowani</b> przy logowaniu z internetu
    (z firmowego wifi wchodzą normalnie):
    ${zablokowani.map(x => `<div style="display:flex;gap:8px;align-items:center;justify-content:space-between;margin-top:6px">
      <span><b>${escHtml(x.imie)}</b>${opisBlokadyZInternetu(x.z_internetu)}</span>
      <button class="maly" data-odblokuj="${x.id}">Odblokuj</button></div>`).join('')}</div>`;
}

/* Biuro: część Konta kierowców (grupa Ludzie) albo Firma (firma i baza, godziny, przerwy). Zaproś kierowcę i Miejsca
   wyjazdu to osobne części (EKRANY.zaproszenie / EKRANY.lokalizacje). */
async function rysujUstawieniaBiura(pole, czesc) {
  const ludzie = czesc === 'pracownicy';
  let ustawienia, konta;
  try {
    [ustawienia, konta] = await Promise.all([API.get('/api/ustawienia'), ludzie ? API.get('/api/konta-kierowcow') : null]);
    stan.ustawienia = ustawienia;
    await odswiezLokalizacje();
  } catch (e) {
    // Miejsca wyjazdu i Zaproś kierowcę otwierają się bez tego zapytania — przy braku serwera zostają.
    pole.innerHTML = `<div class="karta"><h2>Nie udało się wczytać</h2><p class="slaby">${escHtml(poLudzku(e))}</p>
      <button class="glowny" id="u-ponow">Spróbuj ponownie</button></div>`;
    pole.querySelector('#u-ponow').onclick = () => pokazEkran('ustawienia', { czesc });
    return;
  }
  // Decyzja właściciela 2026-11-26: ustawienia firmy zmienia tylko Szef Sprzedaży i Menedżer — biuro je widzi.
  // Serwer odmawia zapisu (403) i mówi, czy to konto może zmieniać (`moze_zmieniac_ustawienia`); bez pola (starszy
  // serwer) — jak dotąd. Konta kierowców biuro prowadzi dalej.
  const zmienia = ustawienia.moze_zmieniac_ustawienia !== false;
  pole.innerHTML = ludzie ? kartaKontKierowcow(ustawienia, konta) : `
    ${zmienia ? '' : `<div class="wstega info" id="u-tylko-odczyt">${ikonka('info')}Ustawienia firmy zmienia
      Szef Sprzedaży albo Menedżer — tutaj są tylko do odczytu.</div>`}
    <div id="u-ustawienia-firmy">
    ${kartaFirmyUst(ustawienia, !zmienia)}
    ${kartaGodzinUst(ustawienia)}
    ${kartaPrzerwUst(ustawienia)}
    </div>`;
  const firmy = pole.querySelector('#u-ustawienia-firmy');
  if (firmy && !zmienia) {
    firmy.querySelectorAll('input, textarea, select').forEach(x => { x.disabled = true; });
    firmy.querySelectorAll('.zapisz-ustawienia').forEach(x => x.remove());
  }
  const nowyKierowca = pole.querySelector('#u-nowy-kierowca');
  if (nowyKierowca) nowyKierowca.onclick = () => oknoKontaZespolu(null);
  pole.querySelectorAll('[data-kierowca-konto]').forEach(b =>
    b.onclick = () => oknoKontaZespolu(konta.find(x => x.id === Number(b.dataset.kierowcaKonto))));
  pole.querySelectorAll('[data-odblokuj]').forEach(b => b.onclick = async () => {
    const w = await sprobuj(() => API.post(`/api/uzytkownicy/${b.dataset.odblokuj}/odblokuj`), 'Odblokowano');
    if (w) wrocDoUstawien();
  });
  const zapisz = async () => {
    // Tylko pola, które są na tym ekranie — i tylko klucze operacyjne.
    const dane = {
      firma: val('u-firma'), baza_adres: val('u-baza'),
      baza_lat: '', baza_lon: '',
      powody_nieudanych: document.getElementById('u-powody').value,
      godzina_wyjazdu: val('u-wyjazd'),
      srednia_predkosc: val('u-predkosc'),
      czas_rozladunku_min: val('u-rozladunek'),
      czas_zaladunku_min: val('u-zaladunek'),
      cisza_alarm_min: val('u-cisza'),
      push_do_zatwierdzenia: document.getElementById('u-push-zatw')
        && !document.getElementById('u-push-zatw').checked ? '0' : '1',
      przerwy_wlaczone: document.getElementById('u-przepisy')
        && !document.getElementById('u-przepisy').checked ? '0' : '1',
      jazda_do_przerwy_min: val('u-jazda-przerwa'),
      przerwa_min: val('u-przerwa'),
      praca_do_przerwy_min: val('u-praca-przerwa'),
      przerwa_pracownicza_min: val('u-przerwa-praca'),
      dluga_praca_min: val('u-dluga-praca'),
      przerwa_dlugiej_pracy_min: val('u-przerwa-dluga'),
      dobowy_limit_jazdy_min: val('u-limit-jazdy'),
      doba_pracy_min: val('u-doba'),
    };
    zajety(true);
    let w = null;
    // Ustawienia operacyjne (bez kluczy, haseł i tokenów — tych nie kolejkujemy) mogą poczekać w komputerze.
    try {
      w = await sprobuj(() => zapisBiura('POST', '/api/ustawienia', dane, {
        opis: 'ustawienia firmy', zrodla: ['/api/ustawienia'],
        popraw: (sciezka, d) => {
          if (sciezka !== '/api/ustawienia' || !d || typeof d !== 'object') return;
          Object.keys(dane).forEach(k => { if (k !== 'baza_lat' && k !== 'baza_lon') d[k] = dane[k]; });
        },
      }), 'Zapisano');
    }
    finally { zajety(false); }
    if (w) wrocDoUstawien();
  };
  pole.querySelectorAll('.zapisz-ustawienia').forEach(p => p.onclick = zapisz);
  const otwarte = stan.otwarteUstawienia || (stan.otwarteUstawienia = new Set());
  pole.querySelectorAll('details[id]').forEach(d => {
    if (otwarte.has(d.id)) d.open = true;
    d.addEventListener('toggle', () => { if (d.open) otwarte.add(d.id); else otwarte.delete(d.id); });
  });
}

/* ===================================================== USTAWIENIA (wszystkie role)

   Jeden ekran dla każdej roli, części w grupach Moje konto · Ludzie · Zakład · Sprzedaż · Powiadomienia · Serwer (jak Panel
   Zarządczy GK i GK Flota, STYL-GK §8). Pozycja spisu w lewej kolumnie (komputer, od 17.12 — karta P-7; znaczniki pigułek
   .chip zostają) albo pozycja listy (telefon) otwiera jedną część; `drzwi` — okno nad Ustawieniami (Role
   i uprawnienia). `dla`: admin (Szef Sprzedaży, Menedżer), biuro, wszyscy — serwer i tak egzekwuje te same progi. Kody grup
   i części żyją tylko w parametrach ekranu; stare adresy (#administracja, { zakladka }) prowadzi tu STARE_EKRANY w app.js. */
// 17.12.2026 (karta P-7, właściciel): stała kolejność Moje konto · Ludzie · Zakład · Sprzedaż · Powiadomienia · Serwer — ta sama na
// komputerze (spis w lewej kolumnie) i telefonie (lista). Grupa „Zakład” zostaje (nie „Firma”); kody grup bez zmian.
const GRUPY_USTAWIEN = [
  // Wydanie 5 (właściciel 17.12): pierwsza pozycja Ustawień, tylko Menedżer (jak w Panelu GK). 21.12 (właściciel): napis
  // „Aktualizacja serwera” zamiast „Serwer GK” — jaśniej, co tam jest (kod części 'serwer_gk' bez zmian).
  { id: 'serwer_gk', napis: 'Aktualizacja serwera', ikona: 'pobierz' },
  { id: 'konto', napis: 'Moje konto', ikona: 'osoba' },
  { id: 'ludzie', napis: 'Ludzie', ikona: 'konta' },
  { id: 'firma', napis: 'Zakład', ikona: 'firma' },
  // 15.12.2026 (projekt Sprzedaży §4): słowniki i cele sprzedaży — Szef Sprzedaży i Menedżer.
  { id: 'sprzedaz', napis: 'Sprzedaż', ikona: 'trend' },
  // 14.12.2026 (właściciel): bramki do klientów (dziś e-mail, potem SMS); od 17.12 za Sprzedażą, przed Serwerem.
  { id: 'powiadomienia', napis: 'Powiadomienia', ikona: 'poczta' },
  { id: 'serwer', napis: 'Serwer', ikona: 'dane' },
];
// 21.12 (właściciel): `dla: 'serwer'` — tylko Menedżer i tutejszy administrator (zarzadzaSerwerem), Szef Sprzedaży nie.
const CZESCI_USTAWIEN = [
  { id: 'serwer_gk', grupa: 'serwer_gk', napis: 'Aktualizacja serwera', ikona: 'pobierz', dla: 'menedzer' },
  { id: 'konto', grupa: 'konto', napis: 'Moje konto', ikona: 'osoba', dla: 'wszyscy' },
  // 21.12 (właściciel): „Kody QR aplikacji” to osobna pozycja Ustawień zaraz pod „Moje konto” (drzwi — okno kodów), na komputerze
  // i telefonie, u każdej roli z kontem z GK (maKodyQR). W menu bocznym („Więcej”) ich nie ma.
  { id: 'kody', grupa: 'konto', napis: 'Kody QR aplikacji', ikona: 'telefon', dla: 'kody', drzwi: true },
  { id: 'poczta', grupa: 'powiadomienia', napis: 'E-mail do klientów', ikona: 'poczta', dla: 'admin' },
  // 14.12.2026 (właściciel): SMS widoczny już teraz, wyszarzony — czeka na wybór dostawcy; nic nie wysyła.
  { id: 'sms', grupa: 'powiadomienia', napis: 'SMS do klientów', ikona: 'telefon', dla: 'admin', wkrotce: true },
  { id: 'pracownicy', grupa: 'ludzie', napis: 'Pracownicy', ikona: 'konta', dla: 'admin' },
  { id: 'pracownicy', grupa: 'ludzie', napis: 'Konta kierowców', ikona: 'konta', dla: 'biuro' },
  { id: 'zaproszenie', grupa: 'ludzie', napis: 'Zaproś kierowcę', ikona: 'zaproszenie', dla: 'biuro' },
  { id: 'role', grupa: 'ludzie', napis: 'Role i uprawnienia', ikona: 'zamek', dla: 'admin', drzwi: true },
  { id: 'firma', grupa: 'firma', napis: 'Firma', ikona: 'firma', dla: 'biuro' },
  { id: 'miejsca', grupa: 'firma', napis: 'Miejsca wyjazdu', ikona: 'lokalizacje', dla: 'biuro' },
  // 17.12.2026 (właściciel): stałe wymogi dla kierowcy — Szef Sprzedaży, Menedżer i Prezes (serwer: /api/wymogi-kierowcy).
  { id: 'wymogi', grupa: 'firma', napis: 'Wymogi dla kierowcy', ikona: 'aparat', dla: 'admin' },
  // 14.12.2026 (właściciel, F): cicha karta do sprawdzenia, bez liczników — Szef Sprzedaży i Menedżer (serwer: próg „admin”).
  // 21.12 (właściciel): z grupy „Serwer” do „Zakład” — to praca z dostawami, nie ustawienie serwera (Szef ją zachowuje).
  { id: 'odrzucone', grupa: 'firma', napis: 'Odrzucone zapisy', ikona: 'lista', dla: 'admin' },
  { id: 'sprzedaz', grupa: 'sprzedaz', napis: 'Słowniki i cele', ikona: 'trend', dla: 'admin' },
  { id: 'dostep', grupa: 'serwer', napis: 'Dostęp z telefonów', ikona: 'telefon', dla: 'serwer' },
  { id: 'kopie', grupa: 'serwer', napis: 'Kopie i dane', ikona: 'dane', dla: 'serwer' },
  { id: 'polaczenia', grupa: 'serwer', napis: 'Połączenia GK', ikona: 'odswiez', dla: 'serwer' },
  { id: 'mapy', grupa: 'serwer', napis: 'Trasy po drogach', ikona: 'mapa', dla: 'serwer' },
];
// Części, które dziś są w grupie Serwer — wstęgi alarmów (kopie, tunel, stały adres) stoją na ich górze.
const CZESCI_SERWERA = ['dostep', 'kopie', 'polaczenia', 'mapy'];
// Sekcja alarmu / „Otwórz ustawienie” z Zaproś kierowcę ({ sekcja }) → część, w której ta sekcja jest.
const CZESC_SEKCJI = { 'u-kopie': 'kopie', 'u-pages': 'dostep', 'u-tunel': 'dostep', 'u-dostep': 'dostep' };

function czesciUstawien() {
  const admin = jestAdministratorem();
  const biuro = kontoBiura();
  // „biuro” = każde konto biura (także Szef/Menedżer — część o tym samym id w wersji admina ma pierwszeństwo).
  // Prezes (14.12): oprócz Mojego konta karta „Odrzucone zapisy” (do odczytu; serwer: PREZES_ODCZYT) i od 17.12 „Wymogi dla kierowcy”.
  const moje = CZESCI_USTAWIEN.filter(c => c.dla === 'wszyscy' || (c.dla === 'admin' && admin) || (c.dla === 'biuro' && biuro)
    || (c.dla === 'menedzer' && jestMenedzerem()) || (c.dla === 'serwer' && zarzadzaSerwerem())
    || (c.dla === 'kody' && maKodyQR())
    // 18.12.2026 (wydanie 6, właściciel 17.12): Prezes widzi też pełną tabelę „Role i uprawnienia” (serwer: a_role).
    || (['odrzucone', 'wymogi', 'role'].includes(c.id) && jestPrezesem()));
  return moje.filter((c, i) => moje.findIndex(x => x.id === c.id) === i);
}
function grupyUstawien() {
  const czesci = czesciUstawien();
  return GRUPY_USTAWIEN.filter(g => czesci.some(c => c.grupa === g.id));
}

EKRANY.ustawienia = {
  tytul: 'Ustawienia',
  async rysuj(pole, param) {
    const p = param || {};
    const czesci = czesciUstawien();
    const grupy = grupyUstawien();
    const jest = id => czesci.some(c => c.id === id && !c.drzwi);
    // Wejście: { czesc } wprost; { sekcja } (alarm, Zaproś kierowcę) → część z tą sekcją; { grupa } (stare adresy, push) → ostatnia
    // część tej grupy albo pierwsza; bez parametrów — ostatnia część (telefon: lista).
    const pierwszaGrupy = g => (czesci.find(c => c.grupa === g && c.id === stan.ustawieniaCzesc && !c.drzwi)
      || czesci.find(c => c.grupa === g && !c.drzwi) || {}).id;
    // Grupa, której ta rola nie ma (biuro i { grupa: 'serwer' }): Firma albo Moje konto — nie zapamiętana część kogoś innego.
    const zGrupy = g => pierwszaGrupy(g) || (g === 'serwer' && jest('firma') ? 'firma' : 'konto');
    let czesc = p.czesc || (p.sekcja ? CZESC_SEKCJI[p.sekcja] || 'dostep' : '') || (p.grupa ? zGrupy(p.grupa) : '')
      || stan.ustawieniaCzesc || 'konto';
    // Część, której ta rola nie ma (np. alarm u biura, zapamiętana część poprzedniej osoby): Firma, a gdy jej nie ma — Moje konto.
    if (!jest(czesc)) czesc = CZESCI_SERWERA.includes(czesc) && jest('firma') ? 'firma' : 'konto';
    const wybrana = czesci.find(c => c.id === czesc);
    stan.ustawieniaCzesc = czesc;
    stan.ustawieniaGrupa = wybrana.grupa;
    const zLista = czesci.length > 1;
    const naLiscie = zLista && !p.czesc && !p.grupa && !p.sekcja;
    // Grupa z jedną częścią o tej samej nazwie (Moje konto, Sprzedaż) — sama pigułka, bez powtarzania nazwy w podpisie.
    const podpis = g => {
      const w = czesci.filter(c => c.grupa === g.id);
      return !(w.length === 1 && w[0].napis === g.napis);
    };
    const pigulka = c => `<button type="button" class="chip ${c.id === czesc ? 'wybrany' : ''}"${c.wkrotce ? ' data-wkrotce' : ''} role="tab"
      aria-selected="${c.id === czesc}" data-czesc-ust="${escHtml(c.id)}">${ikonka(c.ikona)}${c.napis}</button>`;
    const pozycja = c => `<button type="button" class="lista-ustawien-przycisk${c.wkrotce ? ' wkrotce' : ''}" data-czesc-z-listy="${escHtml(c.id)}">${ikonka(c.ikona)}<span>${
      c.napis}</span>${ikonka('szewron-prawo')}</button>`;
    pole.innerHTML = `<div class="ustawienia-ekran${zLista ? ' z-lista' : ''}${naLiscie ? ' na-liscie' : ''}">
      ${zLista ? `<div class="chipy grupy-ustawien" role="tablist" aria-label="Ustawienia">
        ${grupy.map(g => {
          const w = czesci.filter(c => c.grupa === g.id);
          // Grupa z jedną częścią o tej samej nazwie (Moje konto) — sama pigułka, bez podpisu.
          return `<div class="grupa-ustawien">${podpis(g) ? `<span class="grupa-ustawien-nazwa">${g.napis}</span>` : ''}${
            w.map(pigulka).join('')}</div>`;
        }).join('')}
      </div>
      <div class="lista-ustawien" role="group" aria-label="Części ustawień">
        ${grupy.map(g => `${podpis(g) ? `<h3 class="lista-ustawien-grupa">${g.napis}</h3>` : ''}${
          czesci.filter(c => c.grupa === g.id).map(pozycja).join('')}`).join('')}
      </div>
      <div class="powrot-ustawien"><button type="button" class="maly" id="ust-wstecz">${ikonka('szewron-lewo')}Ustawienia</button>
        <b>${wybrana.napis}</b></div>` : ''}
      <div id="ust-tresc"><div class="pusto">Wczytuję…</div></div></div>`;
    stan._ustawieniaZmiany = false;
    // 22.12 (spójność z GK Produkcja): otwarte „Moje konto” — nagłówek ekranu mówi „Moje konto” (lista części na telefonie: „Ustawienia”).
    const tytulEkr = document.getElementById('tytul-ekranu');
    if (tytulEkr) tytulEkr.textContent = czesc === 'konto' && !(naLiscie && naTelefonieUstawien()) ? 'Moje konto' : 'Ustawienia';
    pilnujSzerokosciUstawien();
    const otworz = async id => {
      const c = czesci.find(x => x.id === id);
      if (c && c.id === 'kody') { oknoKodowAplikacji(); return; }      // 21.12: okno kodów (dawniej w Moim koncie)
      if (c && c.drzwi) { otworzRole(null).catch(e => komunikat(poLudzku(e), 'blad')); return; }
      if (id === stan.ustawieniaCzesc && !pole.querySelector('.ustawienia-ekran.na-liscie')) return;
      if (!await moznaOpuscicGrupe()) return;
      pokazEkran('ustawienia', { czesc: id });
    };
    pole.querySelectorAll('[data-czesc-ust]').forEach(b => b.onclick = () => otworz(b.dataset.czescUst));
    pole.querySelectorAll('[data-czesc-z-listy]').forEach(b => b.onclick = () => otworz(b.dataset.czescZListy));
    const wstecz = pole.querySelector('#ust-wstecz');
    if (wstecz) wstecz.onclick = async () => { if (await moznaOpuscicGrupe()) pokazEkran('ustawienia'); };
    const tresc = pole.querySelector('#ust-tresc');
    // Telefon na liście: treści części nie widać (CSS), więc jej nie rysujemy — bez zbędnych zapytań do programu
    // (recenzja 11.12, D1). Okno poszerzone do komputera rysuje ją od nowa (pilnujSzerokosciUstawien).
    if (naLiscie && naTelefonieUstawien()) { tresc.innerHTML = ''; return; }
    const zmieniono = e => {
      const t = e.target;
      if (!t || !t.matches || !t.matches('input, select, textarea') || ['search', 'file'].includes(t.type)) return;
      stan._ustawieniaZmiany = true;
    };
    tresc.addEventListener('input', zmieniono);
    tresc.addEventListener('change', zmieniono);
    if (czesc === 'konto') rysujMojeKonto(tresc);
    else if (czesc === 'serwer_gk') rysujSerwerGK(tresc);
    // Miejsca wyjazdu i Zaproś kierowcę: te same ekrany (firma.js, zaproszenie.js) rysowane w części — ich adresy
    // (#lokalizacje, #zaproszenie, odświeżenie po zapisie) prowadzą tu przez STARE_EKRANY.
    else if (czesc === 'miejsca') await EKRANY.lokalizacje.rysuj(tresc, p);
    else if (czesc === 'zaproszenie') await EKRANY.zaproszenie.rysuj(tresc, p);
    else if (czesc === 'odrzucone') await EKRANY.odrzucone.rysuj(tresc, p);
    else if (czesc === 'wymogi') await rysujWymogiKierowcy(tresc);
    else if (czesc === 'sprzedaz' && typeof SprzedazUI !== 'undefined') await SprzedazUI.rysujUstawienia(tresc);
    else if (jestAdministratorem()) await rysujUstawieniaAdmina(tresc, p, czesc);
    else await rysujUstawieniaBiura(tresc, czesc);
  },
};

/* Ustawienia → Serwer GK (wydanie 5, właściciel 17.12): ta sama karta co w Panelu GK (gk-serwer.js, kopia 1:1 huba) — wersja
   zainstalowana i najnowsza, „Zaktualizuj teraz”, stan prośby i ostatnia aktualizacja. Tylko Menedżer; stan i prośbę trzyma hub
   (/api/serwer-gk → /api/v1/gk/serwer), więc kliknięcie tu widać w Panelu i odwrotnie. Karta odświeża się sama i staje po wyjściu. */
let _serwerGK = null;
function rysujSerwerGK(pole) {
  if (_serwerGK) _serwerGK.zatrzymaj();
  if (!window.GKSerwer) { pole.innerHTML = '<div class="karta"><p class="male">Odśwież stronę — brakuje pliku karty serwera.</p></div>'; return; }
  const kolory = { ok: 'p-dostarczone', uwaga: 'p-uwaga', alarm: 'p-nieudane' };
  _serwerGK = window.GKSerwer.karta(pole, {
    pobierz: () => API.get('/api/serwer-gk'),
    aktualizuj: () => API.post('/api/serwer-gk/aktualizuj', {}),
    potwierdz: (t, tresc, tak) => potwierdz(t, tresc, { tak, nie: 'Anuluj' }),
    komunikat: (t, r) => komunikat(t, r),
    komunikatBledu: e => poLudzku(e),
    klasy: { karta: 'karta', naglowek: 'h2', plakietka: k => `plakietka ${kolory[k] || 'p-oczekuje'}`, tekst: 'male', alarm: 'male blad-ustawienia', przycisk: 'glowny' },
  });
}

/* Ustawienia → Zakład → Wymogi dla kierowcy (właściciel 17.12): dwa stałe zestawy, wspólne dla wszystkich punktów, bez wyjątków
   przy pojedynczym punkcie. Zmieniają je Szef Sprzedaży, Menedżer i Prezes; Spedytor tej części nie ma (serwer: 403). Podpisu
   klienta i numeru zamówienia nie ma w ogóle (właściciel: zostaje sam WZ, zdjęcia i notatka dobrowolna). Kody jak WYMOGI_ZESTAWU
   w trasex.py. Zapis wprost (nie przez kolejkę biura) — jedna zmiana, rzadko, z decyzją szefa. */
const OPCJE_ZESTAWU = {
  klient: [['wz', 'Zdjęcie WZ', 'każdego WZ wydanego klientowi — z numerem i podpisem klienta'],
    ['zdjecie', 'Zdjęcie dostawy', 'towar u klienta'], ['notatka', 'Notatka', 'bez zaznaczenia — dobrowolna']],
  nasze: [['zdjecie', 'Zdjęcie załadunku', 'co kierowca zabiera albo zostawia'], ['notatka', 'Notatka', 'bez zaznaczenia — dobrowolna']],
};
function poleZestawu(czesc, zestaw, tylkoOdczyt) {
  return OPCJE_ZESTAWU[czesc].map(([k, n, opis]) => `<label class="plaska"><input type="checkbox" data-zestaw="${czesc}" value="${k}"${
    (zestaw || []).includes(k) ? ' checked' : ''}${tylkoOdczyt ? ' disabled' : ''}><span>${n} <span class="slaby">(${opis})</span></span></label>`).join('');
}
async function rysujWymogiKierowcy(pole) {
  let ust;
  try {
    ust = await API.get('/api/ustawienia');
    stan.ustawienia = Object.assign({}, stan.ustawienia || {}, ust);
  } catch (e) {
    pole.innerHTML = `<div class="karta"><h2>Nie udało się wczytać</h2><p class="slaby">${escHtml(poLudzku(e))}</p>
      <button class="glowny" id="u-ponow">Spróbuj ponownie</button></div>`;
    pole.querySelector('#u-ponow').onclick = () => pokazEkran('ustawienia', { czesc: 'wymogi' });
    return;
  }
  const z = ust.wymogi_kierowcy;
  if (!z) {
    pole.innerHTML = '<div class="karta"><h2>Wymogi dla kierowcy</h2><p class="slaby">Program w biurze jest starszy — ta część działa po aktualizacji serwera.</p></div>';
    return;
  }
  const tylkoOdczyt = ust.moze_zmieniac_wymogi === false;
  pole.innerHTML = `<div class="karta" id="u-wymogi-kierowcy">
      <h2 class="tytul-czesci">Wymogi dla kierowcy</h2>
      <p class="male">Co kierowca musi oddać, żeby zakończyć punkt. Zestawy są wspólne dla wszystkich punktów, także na trasach
        już zaplanowanych. Podpisu klienta i numeru zamówienia kierowca nie podaje.</p>
      <fieldset><legend>Dostawa do klienta</legend>${poleZestawu('klient', z.klient, tylkoOdczyt)}</fieldset>
      <fieldset><legend>Nasze miejsce (odbiór, doładunek)</legend>${poleZestawu('nasze', z.nasze, tylkoOdczyt)}
        <p class="male slaby" style="margin:8px 0 0">WZ przy transporcie wewnętrznym dodaje magazyn — kierowca go nie fotografuje.</p></fieldset>
      <details class="jak-dziala"><summary>Jak to działa</summary><div>
        <p>Bez zaznaczonych dowodów kierowca nie zakończy punktu. Gdy się nie da (np. aparat nie działa), wybiera „Nie mogę zakończyć”
          z powodem — biuro widzi czerwony znacznik.</p>
        <p>Numery WZ biuro dodaje przy punkcie przed wyjazdem, jak dotąd. Program nie sprawdza numeru na zdjęciu WZ.</p></div></details>
      ${tylkoOdczyt ? '' : '<button class="glowny" id="u-wymogi-zapisz">Zapisz</button>'}
    </div>`;
  const zapisz = pole.querySelector('#u-wymogi-zapisz');
  if (zapisz) zapisz.onclick = async () => {
    const wybrane = czesc => Array.from(pole.querySelectorAll(`input[data-zestaw="${czesc}"]:checked`)).map(x => x.value);
    zajety(true);
    try {
      const w = await sprobuj(() => API.post('/api/wymogi-kierowcy', { klient: wybrane('klient'), nasze: wybrane('nasze') }),
        'Zapisano wymogi dla kierowcy');
      if (w && w.wymogi_kierowcy) {
        stan.ustawienia = Object.assign({}, stan.ustawienia || {}, { wymogi_kierowcy: w.wymogi_kierowcy });
        stan._ustawieniaZmiany = false;
      }
    } finally { zajety(false); }
  };
}

function naTelefonieUstawien() {
  try { return !!(window.matchMedia && window.matchMedia('(max-width: 820px)').matches); } catch (e) { return false; }
}

/* Niezapisane zmiany (recenzja 11.12, D2 — jak GK Flota): Firma i Serwer mają „Zapisz”, Moje konto — Zmień hasło. Dawniej Firma
   i „Zaawansowane” były jedną stroną z jednym „Zapisz”; teraz ktoś wpisze godziny w Firmie i przejdzie do Serwera, myśląc, że
   zapisze na końcu. Flagę stawia pierwsze wpisanie przez człowieka (input/change — wartości wstawione przez program ich nie
   wywołują); zeruje ją każde narysowanie ekranu (także po udanym zapisie, wrocDoUstawien). Przed inną grupą — „Odrzuć / Zostań”. */
async function moznaOpuscicGrupe() {
  // Moje konto: od 22.12 hasło zmienia się w osobnym oknie (app.js → oknoZmianySekretu) — na karcie nie ma pól do zapisania.
  if (stan.ustawieniaCzesc === 'konto') stan._ustawieniaZmiany = false;
  if (!stan._ustawieniaZmiany) return true;
  const c = czesciUstawien().find(x => x.id === stan.ustawieniaCzesc);
  const odrzuc = await potwierdz('Masz niezapisane zmiany',
    `W części „${c ? c.napis : 'Ustawienia'}” są zmiany bez „Zapisz”. Odrzucić je i przejść dalej?`,
    { tak: 'Odrzuć', nie: 'Zostań' });
  if (odrzuc) stan._ustawieniaZmiany = false;
  return odrzuc;
}

/* Okno poszerzone z telefonu do komputera na liście grup: treść grupy nie była rysowana (D1) — rysujemy ekran od nowa. */
let _progUstawien = null;
function pilnujSzerokosciUstawien() {
  if (_progUstawien || typeof window.matchMedia !== 'function') return;
  _progUstawien = window.matchMedia('(min-width: 821px)');
  const zmiana = () => {
    if (stan.ekran !== 'ustawienia' || !_progUstawien.matches) return;
    if (document.querySelector('.ustawienia-ekran.na-liscie')) pokazEkran('ustawienia', { czesc: stan.ustawieniaCzesc });
  };
  if (_progUstawien.addEventListener) _progUstawien.addEventListener('change', zmiana);
  else if (_progUstawien.addListener) _progUstawien.addListener(zmiana);
}

/* Po zapisie, odblokowaniu, kopii itp. wracamy do tej samej części Ustawień (nie na pierwszą). */
function wrocDoUstawien() {
  pokazEkran('ustawienia', { czesc: stan.ustawieniaCzesc });
}

/* Ustawienia Szefa Sprzedaży i Menedżera: grupy Ludzie, Zakład i Serwer z jednego zestawu danych (te same karty, te same
   endpointy co dawne zakładki Administracji — rozdzielone na grupy, nic nie kopiujemy). */
async function rysujUstawieniaAdmina(pole, param, czesc) {
  const [u, ustawienia] = await Promise.all([
    API.get('/api/uzytkownicy'), API.get('/api/ustawienia'),
  ]);
  await odswiezLokalizacje();
  stan._lokalizatory = ustawienia.ikol_ustawiony
    ? await API.get('/api/ikol/lokalizatory').catch(() => []) : [];
  stan.ustawienia = ustawienia;
  stan._kierowcy = u.filter(x => x.aktywny);
  stan.pojazdy = await API.get('/api/pojazdy');


  // Części (runda ujednolicenia 11.12, jak Panel i GK Flota): każda pigułka rysuje jedną część — te same karty co dawne grupy.
  const czesci = {
    pracownicy: () => `
    ${kartaKontAdmina(ustawienia, u)}`,
    firma: () => `
    ${kartaFirmyUst(ustawienia)}
    ${kartaGodzinUst(ustawienia)}
    ${kartaPrzerwUst(ustawienia)}
    <div class="karta">
      <div class="karta-gora"><h2>Auta</h2>
        <div class="przyciski">
          ${(ustawienia.flotex_stan || {}).polaczony
            ? '<button class="maly" id="u-flotex-import">Pobierz auta z GK Flota</button>' : ''}
          <button class="maly glowny" id="u-nowy-bus">+ Nowe auto</button></div></div>
      <div class="tabela-przewijana"><table>
        <thead><tr><th>Nazwa</th><th>Rejestracja</th>
          ${(ustawienia.flotex_stan || {}).polaczony ? '<th>GK Flota</th>' : ''}<th>Uwagi</th><th></th></tr></thead>
        <tbody>${stan.pojazdy.length ? stan.pojazdy.map(b => `<tr style="${b.aktywny ? '' : 'opacity:.5'}">
          <td><b>${escHtml(b.nazwa)}</b>${b.typ === 'ciezarowe' ? ' <span class="plakietka p-planowana">ciężarowe</span>' : ''}</td><td>${escHtml(b.rejestracja || '')}</td>
          ${(ustawienia.flotex_stan || {}).polaczony ? `<td>${b.flotex
            ? znacznikFlotexu(b.flotex) + powodyFlotexu(b.flotex)
            : '<span class="male slaby">nie ma w GK Flota</span>'}</td>` : ''}
          <td class="male">${escHtml(b.uwagi || '')}</td>
          <td class="kol-akcji"><button class="maly" data-bus="${b.id}">${ikonka('edytuj')}Zmień</button></td>
        </tr>`).join('') : '<tr><td colspan="5"><div class="pusto">Nie ma jeszcze aut.</div></td></tr>'}</tbody>
      </table></div>
    </div>`,
    poczta: () => `
    ${zwin('E-mail do klientów', ustawienia.poczta_ustawiona
      ? ('<span class="plakietka p-dostarczone">' + ikonka('haczyk') + 'gotowe</span>')
      : '<span class="plakietka p-oczekuje">nieustawione</span>', `
      <p class="male">Wysyła klientowi e-mail o planowanej albo zrealizowanej dostawie — tylko przyciskiem przy punkcie,
        <b>nic nie rozsyła się samo</b>.</p>
      <h3>Skrzynka nadawcy</h3>
      <p class="male slaby">Dane serwera pocztowego — te same co w programie pocztowym (np. Outlook, Thunderbird).</p>
      <div class="dwie">
        <label>Adres nadawcy
          <input id="u-poczta-nadawca" type="email" value="${escHtml(ustawienia.poczta_nadawca || '')}"
                 placeholder="np. biuro@twojafirma.pl"></label>
        <label>Nazwa nadawcy <span class="slaby">(widzi klient)</span>
          <input id="u-poczta-nazwa" value="${escHtml(ustawienia.poczta_nazwa || '')}"
                 placeholder="${escHtml(ustawienia.firma || 'np. GK Factory')}"></label>
        <label>Serwer SMTP
          <input id="u-poczta-serwer" value="${escHtml(ustawienia.poczta_serwer || '')}"
                 placeholder="np. smtp.nazwa.pl"></label>
        <label>Szyfrowanie
          <select id="u-poczta-szyfrowanie">
            <option value="starttls" ${ustawienia.poczta_szyfrowanie === 'starttls' ? 'selected' : ''}>STARTTLS (port 587)</option>
            <option value="ssl" ${ustawienia.poczta_szyfrowanie === 'ssl' ? 'selected' : ''}>SSL (port 465)</option>
            <option value="brak" ${ustawienia.poczta_szyfrowanie === 'brak' ? 'selected' : ''}>bez szyfrowania (bez hasła)</option>
          </select></label>
        <label>Port
          <input type="number" id="u-poczta-port" min="1" max="65535" value="${escHtml(ustawienia.poczta_port || '587')}"></label>
        <label>Login <span class="slaby">(zwykle ten sam co adres)</span>
          <input id="u-poczta-login" value="${escHtml(ustawienia.poczta_login || '')}"></label>
        <label>Hasło
          <input id="u-poczta-haslo" type="password" autocomplete="new-password"
                 placeholder="${ustawienia.poczta_haslo_zapisane ? 'hasło zapisane — wpisz nowe, żeby zmienić' : ''}"></label>
        <label>Odpowiedzi na adres <span class="slaby">(puste = adres nadawcy)</span>
          <input id="u-poczta-odpowiedz" type="email" value="${escHtml(ustawienia.poczta_odpowiedz || '')}"
                 placeholder="np. handlowy@twojafirma.pl"></label>
      </div>
      <label class="plaska"><input type="checkbox" id="u-poczta-certyfikat" ${ustawienia.poczta_weryfikuj_certyfikat === '1' ? 'checked' : ''}>
        Sprawdzaj certyfikat serwera poczty <span class="slaby">(zalecane — włącz po udanej wiadomości próbnej)</span></label>
      ${ustawienia.poczta_haslo_zapisane && !ustawienia.poczta_haslo_szyfrowane
        ? '<p class="male slaby">Hasło zapisane jeszcze po staremu. Wpisz je ponownie i zapisz — program zapisze je zaszyfrowane.</p>' : ''}
      ${ustawienia.poczta_haslo_zapisane && ustawienia.poczta_szyfrowanie === 'brak'
        ? `<div class="wstega uwaga" id="u-poczta-bez-szyfrowania">${ikonka('ostrzezenie')}Poczta loguje się bez szyfrowania — hasło idzie przez internet jawnie. Wybierz STARTTLS albo SSL i wyślij wiadomość próbną.</div>` : ''}
      <label>Stopka wiadomości
        <textarea id="u-poczta-stopka" placeholder="np. Pozdrawiamy, GK Factory · tel. 62 000 00 00">${escHtml(ustawienia.poczta_stopka || '')}</textarea></label>
      <div class="przyciski">
        <button class="glowny zapisz-ustawienia">Zapisz ustawienia</button>
        <button id="u-poczta-test">Wyślij wiadomość próbną</button>
      </div>
      ${dziennikPoczty(ustawienia.poczta_dziennik)}
      <details class="jak-dziala"><summary>Treść wiadomości do klienta</summary>
      <fieldset class="szablony-poczty">
        <p class="male slaby">Zmienne w nawiasach klamrowych program zastąpi danymi punktu:</p>
        <ul class="male zmienne-poczty">
          <li><code>{adres}</code> adres klienta</li>
          <li><code>{data}</code> dzień słownie („16 listopada 2026 (poniedziałek)”)</li>
          <li><code>{data_krotka}</code> 16.11.2026</li>
          <li><code>{okno}</code> godziny</li>
          <li><code>{towar}</code> <code>{dokument}</code> <code>{firma}</code> <code>{klient}</code> <code>{osoba}</code> <code>{odebral}</code></li>
        </ul>
        ${[['poczta_temat_plan', 'Temat — plan dostawy', 2], ['poczta_szablon_plan', 'Treść — plan dostawy', 8],
           ['poczta_temat_dostawa', 'Temat — dostawa zrealizowana', 2], ['poczta_szablon_dostawa', 'Treść — dostawa zrealizowana', 6]]
          .map(([klucz, nazwa, wiersze]) => `
        <label>${nazwa}
          <textarea id="u-${klucz}" rows="${wiersze}">${escHtml(ustawienia[klucz] || '')}</textarea></label>
        <button type="button" class="maly" data-przywroc="${klucz}">Przywróć domyślny</button>`).join('')}
      </fieldset></details>
      ${jakDziala(`<p>Wiadomość składa się sama z szablonów. Linia „Towar: {towar}” znika, gdy towaru nie ma; nieznana
        zmienna zostaje w tekście bez zmian. Hasło do poczty program zapisuje zaszyfrowane — odczyta je tylko ten komputer
        (po przeniesieniu programu na inny komputer wpisz je ponownie). W dzienniku jest każda próba wysyłki z ostatnich
        180 dni, bez treści wiadomości.</p>`)}`, 'u-powiadamianie-klienta')}
`,
    sms: () => `
    <div class="karta" id="u-sms">
      <h2>SMS do klientów <span class="plakietka p-oczekuje">czeka na wybór dostawcy</span></h2>
      <p>Tu będzie bramka SMS: te same chwile co e-mail do klientów (np. „dostawa dziś 10:00–12:00”), na telefon z karty
        klienta. Dziś program nie wysyła żadnych SMS — uruchomimy to, gdy firma wybierze dostawcę.</p>
    </div>`,
    kopie: () => `
    ${kartaKopii(ustawienia)}
    ${slad()}`,
    dostep: () => `
    ${kartaDostepu(ustawienia)}
    ${zwin('Jak wejść z telefonu', '', `
      <p class="male">Ustawienia → Ludzie → <b>${ikonka('zaproszenie')}Zaproś kierowcę</b> — kierowca
        skanuje kod QR aparatem telefonu.</p>
      ${jakDziala(`<p>Kod prowadzi na stały adres aplikacji
        (<code>${escHtml(((ustawienia.pages || {}).adres) || 'https://milo252-gk.github.io/gk-panel-aplikacje/trasy/')}</code>),
        a gdy program GK Produkcja jeszcze jej tam nie wysłał — na adres tunelu albo firmowego wifi. Kierowca loguje się
        imieniem i nazwiskiem (albo loginem) i hasłem, a potem w przeglądarce wybiera <b>„Dodaj do ekranu głównego”</b> —
        aplikacja otwiera się z ikony i działa również bez zasięgu.</p>`)}`)}`,
    polaczenia: () => `
    ${kartaKontGK(ustawienia)}
    ${kartaFlotexu(ustawienia)}
    ${kartaIkol(ustawienia)}`,
    mapy: () => `
    ${zwin('Trasy po drogach', ustawienia.ors_klucz_ustawiony ? 'klucz zapisany' : 'działa bez klucza', `
      <p class="male">„Pokaż przebieg po drogach” na mapie trasy działa bez klucza. Klucz (nieobowiązkowy) układa
        <b>kolejność</b> punktów po drogach zamiast w linii prostej.</p>
      ${dlaSerwisu(`<label>Klucz OpenRouteService
        <input id="u-ors" placeholder="${ustawienia.ors_klucz_ustawiony
          ? 'klucz jest zapisany — wpisz nowy, żeby zmienić' : 'wklej klucz'}"></label>
      <div class="male ${ustawienia.ors_klucz_ustawiony ? '' : 'slaby'}">
        ${ustawienia.ors_klucz_ustawiony ? (ikonka('haczyk') + 'Klucz zapisany') : 'Klucz nie jest ustawiony'}</div>`, 'u-ors-serwis')}
      ${jakDziala(`<p>Przebieg po drogach (kilometry i czas) liczy darmowy router OpenStreetMap — wystarczy internet.
        Bez klucza „Ułóż trasę” liczy kolejność w linii prostej; dla dostaw do 100 km to zwykle wystarcza. Darmowy klucz
        z openrouteservice.org układa ją po realnych drogach.</p>`)}
      <button class="glowny zapisz-ustawienia" style="margin-top:12px">Zapisz ustawienia</button>`)}`,
  };
  function slad() {
    return zwin('Ślad GPS i przechowywanie danych', '', `
      <div class="wstega uwaga">Starsze zdjęcia i podpisy znikają na zawsze — z serwera i z kopii (RODO). 0: nic nie kasujemy.${
        Number(ustawienia.retencja_zalacznikow_mies) > 0
          ? ` Teraz: starsze niż ${escHtml(ustawienia.retencja_zalacznikow_mies)} mies.` : ''}</div>
      <p class="male">Program sam kasuje stary ślad GPS i — jeśli ustawisz — stare zdjęcia i podpisy.</p>
      <div class="dwie">
        <label>Trzymaj ślad GPS przez (dni)
          <input type="number" id="u-retencja" min="1" max="730"
                 value="${escHtml(ustawienia.retencja_pozycji_dni || '30')}"></label>
        <label>Trzymaj zdjęcia i podpisy przez (miesiące)
          <input type="number" id="u-retencja-zal" min="0" max="120"
                 value="${escHtml(ustawienia.retencja_zalacznikow_mies || '0')}">
          <span class="male slaby">0 = bez końca.</span></label>
      </div>
      ${jakDziala(`<p>Położenie kierowcy i podpisy to dane osobowe. Ślad służy do pokazania, gdzie jest auto — dłuższe
        trzymanie nikomu nie służy, a rozdmuchuje kopie zapasowe. Podpisy bywają jedynym dowodem w sporze — kasuj
        świadomie. Sprzątanie odbywa się przy każdym uruchomieniu programu.</p>`)}
      <button class="glowny zapisz-ustawienia">Zapisz ustawienia</button>`);
  }
  pole.innerHTML = (CZESCI_SERWERA.includes(czesc) ? wstegiAlarmow(ustawienia.alarmy, true) : '') + (czesci[czesc] || czesci.pracownicy)();
  if (czesc === 'pracownicy' && typeof wstawPotwierdzeniaZasad === 'function') wstawPotwierdzeniaZasad(pole);   // 15.12.2026
  // Część z jedną zwijaną kartą (Powiadamianie klienta, Trasy po drogach) — otwarta od razu, nie ma czego szukać.
  const zwijane = pole.querySelectorAll(':scope > details.karta-zwijana');
  if (zwijane.length === 1 && pole.querySelectorAll(':scope > .karta').length === 1) zwijane[0].open = true;

  // Pola są w różnych grupach Ustawień (Serwer: klucze i połączenia; Firma: reszta), więc do
  // zapisu idą tylko te, które są teraz na ekranie — brakujące pole nie może wyzerować ustawienia, którego nie widać.
  const zapiszWszystko = async () => {
    const daneUstawien = {};
    const jest = id => !!document.getElementById(id);
    if (jest('u-baza')) {
      daneUstawien.baza_adres = val('u-baza');
      daneUstawien.baza_lat = ''; daneUstawien.baza_lon = '';
    }
    if (jest('u-powody')) daneUstawien.powody_nieudanych = document.getElementById('u-powody').value;
    [['firma', 'u-firma'],
      ['retencja_pozycji_dni', 'u-retencja'], ['retencja_zalacznikow_mies', 'u-retencja-zal'],
      ['godzina_wyjazdu', 'u-wyjazd'], ['srednia_predkosc', 'u-predkosc'], ['czas_rozladunku_min', 'u-rozladunek'],
      ['czas_zaladunku_min', 'u-zaladunek'], ['cisza_alarm_min', 'u-cisza'],
      ['jazda_do_przerwy_min', 'u-jazda-przerwa'], ['przerwa_min', 'u-przerwa'],
      ['praca_do_przerwy_min', 'u-praca-przerwa'], ['przerwa_pracownicza_min', 'u-przerwa-praca'],
      ['dluga_praca_min', 'u-dluga-praca'], ['przerwa_dlugiej_pracy_min', 'u-przerwa-dluga'],
      ['dobowy_limit_jazdy_min', 'u-limit-jazdy'], ['doba_pracy_min', 'u-doba'],
      ['plan_termin_godz', 'u-plan-termin'],
      ['poczta_serwer', 'u-poczta-serwer'], ['poczta_port', 'u-poczta-port'],
      ['poczta_nadawca', 'u-poczta-nadawca'], ['poczta_login', 'u-poczta-login'],
      ['poczta_haslo', 'u-poczta-haslo'], ['poczta_stopka', 'u-poczta-stopka'], ['ors_klucz', 'u-ors'],
      ['poczta_nazwa', 'u-poczta-nazwa'], ['poczta_odpowiedz', 'u-poczta-odpowiedz'],
      ['poczta_temat_plan', 'u-poczta_temat_plan'], ['poczta_szablon_plan', 'u-poczta_szablon_plan'],
      ['poczta_temat_dostawa', 'u-poczta_temat_dostawa'], ['poczta_szablon_dostawa', 'u-poczta_szablon_dostawa'],
      ['tunel_token', 'u-tunel-token'], ['tunel_adres', 'u-tunel-adres'],
      ['ikol_login', 'u-ikol-login'], ['ikol_haslo', 'u-ikol-haslo'], ['ikol_appkey', 'u-ikol-appkey'],
      ['ikol_promien_m', 'u-ikol-promien'],
      ['flotex_adres', 'u-flotex-adres'], ['flotex_klucz', 'u-flotex-klucz'],
      ['hub_adres', 'u-hub-adres'], ['hub_klucz', 'u-hub-klucz'], ['kopia_folder', 'u-kopia-folder'],
    ].forEach(([klucz, id]) => { if (jest(id)) daneUstawien[klucz] = val(id); });
    if (jest('u-push-zatw')) daneUstawien.push_do_zatwierdzenia = document.getElementById('u-push-zatw').checked ? '1' : '0';
    if (jest('u-przepisy')) daneUstawien.przerwy_wlaczone = document.getElementById('u-przepisy').checked ? '1' : '0';
    if (jest('u-dt-praca-1')) daneUstawien.dni_tygodnia = zbierzDniTygodnia();
    if (jest('u-poczta-szyfrowanie')) daneUstawien.poczta_szyfrowanie = document.getElementById('u-poczta-szyfrowanie').value;
    if (jest('u-poczta-certyfikat')) daneUstawien.poczta_weryfikuj_certyfikat = document.getElementById('u-poczta-certyfikat').checked ? '1' : '';
    if (jest('u-tunel-token')) {
      daneUstawien.tunel_tryb = (document.querySelector('input[name=tunel]:checked') || {}).value || 'brak';
    }
    if (jest('u-ikol-wlaczony')) daneUstawien.ikol_wlaczony = document.getElementById('u-ikol-wlaczony').checked ? '1' : '';
    // Serwer odpowiada 409, gdy zapis skasowałby podpisy i zdjęcia przez
    // retencję. Wtedy pytamy człowieka i dopiero po zgodzie ponawiamy —
    // to jedyne miejsce w programie, które kasuje dowody dostaw bezpowrotnie.
    let w = null;
    zajety(true);
    try {
      w = await API.post('/api/ustawienia', daneUstawien);
      komunikat('Zapisano', 'ok');
    } catch (e) {
      zajety(false);
      if (e.kod === 409 && await potwierdz('Na pewno skasować?', e.message)) {
        w = await sprobuj(() => API.post('/api/ustawienia',
          Object.assign({}, daneUstawien, { potwierdzam_kasowanie: true })), 'Zapisano');
      } else if (e.kod !== 409) {
        komunikat(poLudzku(e), 'blad');
      }
      zajety(true);
    } finally {
      zajety(false);
    }
    if (w) {
      if (zmienionoTunel(ustawienia)) {
        komunikat('Zamknij i uruchom program ponownie, żeby tunel się przestawił', 'ok');
      }
      wrocDoUstawien();
    }
  };
  // Kazda karta ma wlasny przycisk zapisu — inaczej trzeba by pamietac
  // o zjechaniu na sam gorny przycisk, a tego nikt nie robi.
  pole.querySelectorAll('.zapisz-ustawienia').forEach(p => p.onclick = zapiszWszystko);
  // Tryb „Stały” potrzebuje tokenu i adresu z „Dla serwisu” — rozwiń je przy wyborze (jak w Panelu).
  pole.querySelectorAll('input[name=tunel]').forEach(r => r.addEventListener('change', () => {
    const s = document.getElementById('u-tunel-serwis'); if (s && r.checked && r.value === 'staly') s.open = true;
  }));

  // Otwarte sekcje zostają otwarte po zapisie i po
  // każdym „Zrób kopię teraz”, „Sprawdź połączenie” — ekran rysuje się wtedy
  // od nowa i bez tego administrator lądował przed zwiniętym nagłówkiem.
  const otwarte = stan.otwarteUstawienia || (stan.otwarteUstawienia = new Set());
  pole.querySelectorAll('details[id]').forEach(d => {
    if (otwarte.has(d.id)) d.open = true;
    d.addEventListener('toggle', () => { if (d.open) otwarte.add(d.id); else otwarte.delete(d.id); });
  });
  if (param && param.sekcja) otworzSekcjeUstawien(pole, param.sekcja);
  // Każda część rysuje tylko swoje karty: sekcji alarmu z innej części tu nie ma — otwieramy tamtą część.
  pole.querySelectorAll('[data-do-ustawien]').forEach(e => e.onclick = async () => {
    const sekcja = SEKCJA_ALARMU[e.dataset.doUstawien];
    if (otworzSekcjeUstawien(pole, sekcja)) return;
    if (await moznaOpuscicGrupe()) pokazEkran('ustawienia', { sekcja });
  });

  podepnijKopie(pole);

  // Każda grupa ma inne karty — przycisk podpinamy tylko wtedy, gdy jego karta jest na ekranie.
  const podepnij = (wybor, funkcja) => { const b = pole.querySelector(wybor); if (b) b.onclick = funkcja; };
  // Przycisk najpierw zapisuje to, co wpisano w pola obok, a dopiero potem
  // pyta IKOL. Inaczej sprawdzalby dane z bazy, a nie te z ekranu — i mowilby
  // "nie podano loginu i hasla", mimo ze pola sa wypelnione.
  podepnij('#u-ikol-sprawdz', async () => {
    const login = val('u-ikol-login');
    const haslo = val('u-ikol-haslo');
    if (!login) { komunikat('Wpisz login do IKOL-a', 'blad'); return; }
    if (!haslo && !ustawienia.ikol_ustawiony) {
      komunikat('Wpisz hasło do IKOL-a', 'blad');
      return;
    }
    const zapisane = await sprobuj(() => API.post('/api/ustawienia', {
      ikol_login: login,
      ikol_haslo: haslo,
      ikol_appkey: val('u-ikol-appkey'),
      ikol_wlaczony: document.getElementById('u-ikol-wlaczony').checked ? '1' : '',
    }));
    if (!zapisane) return;

    const w = await sprobuj(() => API.post('/api/ikol/sprawdz'));
    if (!w) { wrocDoUstawien(); return; }
    komunikat(`IKOL odpowiedział — znaleziono ${w.znaleziono} ${
      odmiana(w.znaleziono, 'lokalizator', 'lokalizatory', 'lokalizatorów')}`, 'ok');
    if (!document.getElementById('u-ikol-wlaczony').checked) {
      komunikat('Połączenie działa, ale pobieranie pozycji jest wyłączone — '
        + 'zaznacz „Pobieraj pozycje z IKOL-a”', 'blad');
    }
    wrocDoUstawien();
  });
  const pobierzTeraz = pole.querySelector('#u-ikol-pobierz');
  if (pobierzTeraz) pobierzTeraz.onclick = async () => {
    if (val('u-ikol-haslo')) {
      await sprobuj(() => API.post('/api/ustawienia', { ikol_haslo: val('u-ikol-haslo') }));
    }
    const w = await sprobuj(() => API.post('/api/ikol/pobierz'));
    if (w) komunikat(`Zapisano ${w.pobrano} ${
      odmiana(w.pobrano, 'pozycję', 'pozycje', 'pozycji')}`, 'ok');
  };
  const zapomnij = pole.querySelector('#u-ikol-zapomnij');
  if (zapomnij) zapomnij.onclick = async () => {
    if (!await potwierdz('Usunąć zapisane dane do IKOL-a?',
      'Program zapomni login, hasło i listę lokalizatorów. Pobieranie pozycji '
      + 'z IKOL-a przestanie działać, dopóki nie wpiszesz ich ponownie.')) return;
    const w = await sprobuj(() => API.post('/api/ikol/zapomnij'), 'Dane usunięte');
    if (w) wrocDoUstawien();
  };
  pole.querySelectorAll('[data-lokalizator]').forEach(b =>
    b.onclick = () => oknoLokalizatora(b.dataset.lokalizator));

  // GK Flota: jak przy IKOL-u — najpierw zapis tego, co wpisano obok,
  // dopiero potem pytanie, inaczej sprawdzalibysmy stary klucz z bazy.
  podepnij('#u-flotex-sprawdz', async () => {
    if (!val('u-flotex-klucz') && !ustawienia.flotex_klucz_ustawiony) {
      komunikat('Wklej klucz z GK Flota (Ustawienia → Serwer → Połączenia GK)', 'blad');
      return;
    }
    const zapisane = await sprobuj(() => API.post('/api/ustawienia', {
      flotex_adres: val('u-flotex-adres'), flotex_klucz: val('u-flotex-klucz'),
    }));
    if (!zapisane) return;
    const w = await sprobuj(() => API.post('/api/flotex/sprawdz'));
    if (w) komunikat(w.komunikat, 'ok');
    wrocDoUstawien();
  });
  const flotexPonow = pole.querySelector('#u-flotex-ponow');
  if (flotexPonow) flotexPonow.onclick = async () => {
    const w = await sprobuj(() => API.post('/api/flotex/ponow'),
      'Wysyłam jeszcze raz — odśwież ekran za chwilę');
    if (w) setTimeout(() => { if (stan.ekran === 'ustawienia') wrocDoUstawien(); }, 2500);
  };
  const flotexOdlacz = pole.querySelector('#u-flotex-zapomnij');
  if (flotexOdlacz) flotexOdlacz.onclick = async () => {
    if (!await potwierdz('Odłączyć GK Strefa Płyt od GK Flota?',
      'Program zapomni klucz. Kierowcy stracą „Moje auto”, a raporty przestaną iść do '
      + 'GK Flota, dopóki nie wkleisz klucza ponownie.')) return;
    const w = await sprobuj(() => API.post('/api/flotex/zapomnij'), 'Odłączono');
    if (w) wrocDoUstawien();
  };
  const flotexImport = pole.querySelector('#u-flotex-import');
  if (flotexImport) flotexImport.onclick = async () => {
    const w = await sprobuj(() => API.post('/api/flotex/import-pojazdow'));
    if (!w) return;
    komunikat(w.dodane
      ? `Dodano ${w.dodane} ${odmiana(w.dodane, 'auto', 'auta', 'aut')} z GK Flota`
      : 'Wszystkie auta z GK Flota już są w GK Strefa Płyt', 'ok');
    wrocDoUstawien();
  };

  const kopiuj = pole.querySelector('#u-kopiuj-adres');
  if (kopiuj) kopiuj.onclick = () => {
    navigator.clipboard.writeText((ustawienia.tunel || {}).adres || '')
      .then(() => komunikat('Adres skopiowany — wyślij go kierowcom', 'ok'))
      .catch(() => komunikat('Skopiuj adres ręcznie', 'blad'));
  };
  pole.querySelectorAll('[data-przywroc]').forEach(b => b.onclick = () => {
    const klucz = b.dataset.przywroc;
    document.getElementById('u-' + klucz).value = (ustawienia.poczta_szablony_domyslne || {})[klucz] || '';
  });
  podepnij('#u-poczta-test', async () => {
    const zapisane = await sprobuj(() => API.post('/api/ustawienia', {
      poczta_serwer: val('u-poczta-serwer'), poczta_port: val('u-poczta-port'),
      poczta_szyfrowanie: document.getElementById('u-poczta-szyfrowanie').value,
      poczta_nadawca: val('u-poczta-nadawca'), poczta_login: val('u-poczta-login'),
      poczta_haslo: val('u-poczta-haslo'), poczta_stopka: val('u-poczta-stopka'),
      poczta_nazwa: val('u-poczta-nazwa'), poczta_odpowiedz: val('u-poczta-odpowiedz'),
      poczta_weryfikuj_certyfikat: document.getElementById('u-poczta-certyfikat').checked ? '1' : '',
    }));
    if (!zapisane) return;
    okno({
      tytul: 'Wiadomość próbna',
      tresc: `<label>Wyślij na adres
          <input id="pt-adres" value="${escHtml(val('u-poczta-nadawca'))}"></label>
        <p class="male slaby">Sprawdź ustawienia zanim cokolwiek pójdzie do klienta.</p>`,
      przyciski: [
        { napis: 'Anuluj', klik: z => z() },
        { napis: 'Wyślij', klasa: 'glowny', klik: async z => {
          const w = await sprobuj(() => API.post('/api/poczta/test',
            { adres: val('pt-adres') }), 'Wysłane — sprawdź skrzynkę');
          if (w) { z(); wrocDoUstawien(); }
        } },
      ],
    });
  });
  const noweKonto = pole.querySelector('#u-nowe-konto');
  if (noweKonto) noweKonto.onclick = () => oknoKonta_admin(null);
  podepnijKontaGK(pole, ustawienia);
  pole.querySelectorAll('[data-konto]').forEach(b =>
    b.onclick = () => oknoKonta_admin(u.find(x => x.id === Number(b.dataset.konto))));
  pole.querySelectorAll('[data-odblokuj]').forEach(b => b.onclick = async () => {
    const w = await sprobuj(() => API.post(`/api/uzytkownicy/${b.dataset.odblokuj}/odblokuj`),
      'Odblokowano');
    if (w) wrocDoUstawien();
  });
  podepnij('#u-nowy-bus', () => oknoBusa(null));
  pole.querySelectorAll('[data-bus]').forEach(b =>
    b.onclick = () => oknoBusa(stan.pojazdy.find(x => x.id === Number(b.dataset.bus))));
}

/* Tabela kont administratora (dawniej zakładka Administracja → Konta) — Ustawienia → Ludzie. */
function kartaKontAdmina(ustawienia, u) {
  return `
      <div class="karta">
        <div class="karta-gora"><h2>Pracownicy</h2>
          ${!ustawienia.konta_z_panelu
            ? '<button class="maly glowny" id="u-nowe-konto">+ Dodaj osobę</button>'
            : kontaZespolu(ustawienia) ? '<button class="maly glowny" id="u-nowe-konto">+ Dodaj osobę</button>' : ''}</div>
        ${!ustawienia.konta_z_panelu ? '' : kontaZespolu(ustawienia) ? `<div class="wstega info">Kierowców
          i biuro zakładasz tutaj — konto powstaje w <b>GK Produkcja</b>, jedno dla osoby
          we wszystkich aplikacjach GK. Inne role zmienia się w <b>GK Produkcja → Ustawienia → Pracownicy</b>.</div>`
          : `<div class="wstega info">Konta zakłada się
          w <b>GK Produkcja → Ustawienia → Pracownicy</b> — jedno konto osoby we wszystkich
          aplikacjach GK; tutaj ustawisz tylko bazę wyjazdową.${(ustawienia.konta_zespolu || {}).powod === 'awaryjny'
            ? ' Kierowców i biuro może tu zakładać Szef Sprzedaży z kontem z GK Produkcja — zaloguj się nim.' : ''}</div>`}
        ${wstegaLogowaniaZInternetu(ustawienia.logowanie_z_internetu)}
        <div class="tabela-przewijana"><table class="tabela-karty">
          <thead><tr><th>Imię</th><th>Login</th><th>Rola</th><th>Telefon</th><th></th></tr></thead>
          <tbody>${u.map(x => `<tr style="${x.aktywny ? '' : 'opacity:.5'}">
            <td><b>${escHtml(x.imie)}</b>${x.aktywny ? '' : ' <span class="male">(wyłączone)</span>'}
              ${x.zrodlo === 'gk' ? ' <span class="plakietka p-planowana">z GK Produkcja</span>' : ''}
              ${x.zrodlo === 'gk' && x.pin_w_panelu && x.aktywny
                ? '<br><span class="male slaby">bez hasła — „Resetuj hasło” albo GK Produkcja</span>' : ''}
              ${x.zrodlo === 'gk' && x.aktywny && x.haslo_do_zmiany
                ? '<br><span class="male slaby">hasło startowe — ustawi przy pierwszym logowaniu</span>' : ''}
              ${opisBlokadyZInternetu(x.z_internetu)}</td>
            <td data-etykieta="Login">${escHtml(x.login)}</td>
            <td data-etykieta="Rola">${escHtml(nazwaRoliKonta(x))}${x.baza_nazwa
                  ? `<br><span class="male slaby">${ikonka('fabryka')}${escHtml(x.baza_nazwa)}</span>` : ''}</td>
            <td data-etykieta="Telefon">${escHtml(x.telefon || '')}</td>
            <td class="kol-akcji"><div class="przyciski"><button class="maly" data-konto="${x.id}">${ikonka('edytuj')}Zmień</button>
              ${(x.z_internetu || {}).blokada
                ? `<button class="maly" data-odblokuj="${x.id}">Odblokuj</button>` : ''}</div></td>
          </tr>`).join('')}</tbody>
        </table></div>
      </div>`;
}

/* Logowanie z internetu (tunel): po 10 złych hasłach w 15 min konto czeka minutę
   (od 2026-11-03 nie ma już blokady do „Odblokuj”; dawne wpisy blokad dobowych
   serwer ignoruje, a poniższe opisy stanu zostają dla zgodności). Z firmowego
   wifi ta osoba wchodzi cały czas. */
function opisBlokadyZInternetu(s) {
  s = s || {};
  const godzina = String(s.do || '').slice(11, 16);
  let wynik = '';
  if (s.blokada === 'zablokowane') {
    wynik = `<br><span class="plakietka p-nieudane">zablokowane z internetu</span>
      <span class="male slaby">do odblokowania (najpóźniej ${escHtml(czasNaEkran(s.do))})</span>`;
  } else if (s.blokada === 'czeka') {
    wynik = `<br><span class="plakietka p-oczekuje">z internetu czeka do ${escHtml(godzina)}</span>`;
  }
  if (s.zle_godzina) {
    wynik += `<br><span class="male slaby">złe hasła z internetu w ostatniej godzinie: ${Number(s.zle_godzina)}</span>`;
  }
  return wynik;
}

function wstegaLogowaniaZInternetu(s) {
  if (!s) return '';
  const zablokowane = (s.zablokowane || []).filter(x => x.blokada === 'zablokowane');
  const zle = Number(s.zle_godzina || 0);
  if (!zablokowane.length && !zle) return '';
  return `<div class="wstega ${zablokowane.length ? 'blad' : 'uwaga'}">
    Złe hasła z internetu w ostatniej godzinie: <b>${zle}</b>.
    ${zablokowane.length ? `Zablokowane z internetu: <b>${zablokowane.map(x => escHtml(x.imie)).join(', ')}</b>
      — z firmowego wifi wchodzą normalnie; „Odblokuj” przy koncie zdejmuje blokadę.` : ''}</div>`;
}

/* D49 (GK-KONTA.md §3.5): zalogowany administrator ma konto z Panelu i połączenie
   z Panelem działa — wtedy kierowców i biuro zakłada i zmienia tutaj (przez hub). */
function kontaZespolu(ustawienia) {
  return !!((ustawienia || stan.ustawienia || {}).konta_zespolu || {}).mozna;
}

/* Przyciski konta z Panelu (data-akcja-konta: „Resetuj hasło”, „Ustaw hasło startowe”, „Wyloguj wszędzie”) — okno zespołu
   i (16.12) okno konta spoza zespołu u Menedżera. pokazBlad(tekst) — gdzie pokazać odmowę. */
function podepnijAkcjeKontaGk(pole, k, pokazBlad) {
  // Pytania jak w Panelu → Ustawienia → Pracownicy: kto co dostanie i co przepada.
  const PYTANIA = {
    haslo_startowe: [`Ustawić hasło startowe?`,
      `${k.imie} dostanie hasło „haslo123”, a wszystkie urządzenia zostaną wylogowane. `
      + 'Przy pierwszym logowaniu ustawi nowe hasło.', 'Ustaw hasło startowe'],
    resetuj_konto: [`Zresetować hasło?`,
      `${k.imie} dostanie hasło „haslo123”, wszystkie urządzenia zostaną wylogowane, `
      + 'a blokada logowania w systemie zdjęta. Przy logowaniu ustawi nowe.', 'Resetuj hasło'],
    wyloguj_wszedzie: [`Wylogować wszędzie?`,
      `Wszystkie urządzenia osoby ${k.imie} (GK Strefa Płyt i inne aplikacje GK) zostaną wylogowane — `
      + 'następne logowanie hasłem.',
      'Wyloguj wszędzie'],
  };
  pole.querySelectorAll('[data-akcja-konta]').forEach(b => b.onclick = async () => {
    const akcja = b.dataset.akcjaKonta;
    const [pytanie, opis, tak] = PYTANIA[akcja];
    if (!await potwierdz(pytanie, opis, { tak, nie: 'Anuluj' })) return;
    pokazBlad('');
    try {
      zajety(true);
      const w = await API.post('/api/konta-gk/osoba', { akcja, id: k.id });
      komunikat(akcja === 'resetuj_konto' ? `${k.imie}: hasło „haslo123” — przy logowaniu ustawi nowe.`
        : akcja === 'haslo_startowe' ? `Hasło startowe haslo123 — ${k.imie} ustawi nowe przy logowaniu`
          : `Wylogowano ${k.imie} ze wszystkich urządzeń`, 'ok');
      if (w.uwaga) komunikat(w.uwaga, 'blad');
      zamknijOkno();
      wrocDoUstawien();
    } catch (e) {
      pokazBlad(poLudzku(e));
    } finally {
      zajety(false);
    }
  });
}

/* 16.12: zalogowany Menedżer (konta_zespolu.menedzer z programu) resetuje hasło przy każdym koncie poza kontami hali. */
function menedzerKont() {
  return !!(((stan.ustawienia || {}).konta_zespolu || {}).menedzer);
}

function oknoKonta_admin(k) {
  const nowe = !k;
  const zespol = kontaZespolu();
  // Nowe konto przy działającym Panelu i konto z Panelu, które Panel pozwala zmienić
  // w programie (same role GK Trasy) — formularz konta GK, zapis przez hub.
  if (zespol && (nowe || (k.zrodlo === 'gk' && k.edycja_w_programie))) return oknoKontaZespolu(k);
  k = k || { imie: '', login: '', rola: 'kierowca', telefon: '', aktywny: 1 };
  // Konto z Panelu: imię, rolę, telefon, hasło i aktywność prowadzi Panel →
  // Administracja. Pola są widoczne, ale zablokowane — tutaj tylko baza wyjazdowa.
  const zPanelu = !nowe && k.zrodlo === 'gk' && !!(stan.ustawienia || {}).konta_z_panelu;
  const blok = zPanelu ? 'disabled' : '';
  okno({
    tytul: nowe ? 'Dodaj osobę' : 'Konto: ' + k.imie,
    tresc: `
      ${zPanelu ? `<div class="wstega info">Konto z GK Produkcja. Imię, rolę,
        telefon, hasło i wyłączenie konta zmienia się w <b>GK Produkcja → Ustawienia → Pracownicy</b>.${zespol
          ? ' Ta osoba ma też role spoza GK Strefa Płyt (np. kierownik albo Menedżer) — dlatego nie tutaj.' : ''}</div>` : ''}
      <label>Imię i nazwisko<input id="ko-imie" value="${escHtml(k.imie)}" autocapitalize="words" ${blok}></label>
      <label>Login ${nowe ? '' : '<span class="slaby">(nie da się zmienić)</span>'}
        <input id="ko-login" value="${escHtml(k.login)}" ${nowe ? '' : 'disabled'}
               autocapitalize="none" placeholder="np. marek"></label>
      <label>Rola
        <select id="ko-rola" ${blok}>
          <option value="kierowca" ${k.rola === 'kierowca' ? 'selected' : ''}>Kierowca — tylko swoje trasy i swój raport pracy</option>
          <option value="biuro" ${k.rola === 'biuro' ? 'selected' : ''}>Spedytor — cała codzienna robota, bez Ustawień i kont</option>
          <option value="admin" ${k.rola === 'admin' ? 'selected' : ''}>Szef Sprzedaży — to co biuro, plus konta i Ustawienia</option>
          <option value="podglad" ${k.rola === 'podglad' ? 'selected' : ''}>Podgląd — tylko ogląda plan, niczego nie zmienia</option>
          <option value="handlowiec" ${k.rola === 'handlowiec' ? 'selected' : ''}>Handlowiec — swoi klienci, zadania i szanse, bez Tras</option>
          <option value="przedstawiciel" ${k.rola === 'przedstawiciel' ? 'selected' : ''}>Przedstawiciel — wizyty u klientów w terenie, bez Tras</option>
        </select></label>
      <div class="male slaby" style="margin:-4px 0 10px">
        Biuro widzi trasy, klientów, dowody dostaw, ślady GPS i raporty pracy — może więc
        sprawdzać kierowców. Nie wejdzie do Ustawień, nie założy konta i nie skasuje
        klienta ani trasy.</div>
      <label>Telefon<input id="ko-telefon" value="${escHtml(k.telefon || '')}" inputmode="tel" ${blok}></label>
      <label>Domyślna baza wyjazdowa
        <select id="ko-baza">
          <option value="">— domyślne miejsce wyjazdu —</option>
          ${(stan.lokalizacje || []).map(l =>
            `<option value="${l.id}" ${k.baza === l.id ? 'selected' : ''}>${escHtml(l.nazwa)}</option>`).join('')}
        </select></label>
      <p class="male slaby" style="margin:-4px 0 10px">Stąd program liczy kilometry i czas
        tras tego kierowcy, jeśli na samej trasie nie wskazano innego miejsca.</p>
      ${nowe ? `<p class="wstega ok" id="ko-startowe">Hasło startowe: <b>${escHtml(HASLO_STARTOWE_KONTA)}</b> — przy pierwszym
          logowaniu osoba ustawi własne hasło.</p>` : ''}
      ${nowe ? '' : `<label class="plaska"><input type="checkbox" id="ko-aktywny" ${k.aktywny ? 'checked' : ''} ${blok}>
        Konto aktywne</label>`}
      ${zPanelu && zespol && menedzerKont() && k.aktywny && !k.sekrety_w_hali && k.rola !== 'prezes' && !(stan.uz && stan.uz.id === k.id) ? `
        <fieldset><legend>Hasło</legend>
          <p class="male slaby" style="margin:0 0 10px">Jako Menedżer możesz zresetować hasło tej osoby — tak jak w GK Produkcja
            → Ustawienia → Pracownicy. Osoba ustawi nowe przy logowaniu.</p>
          <div class="przyciski-konta">
            <button type="button" data-akcja-konta="resetuj_konto" title="Hasło haslo123 — osoba ustawi nowe przy logowaniu">Resetuj hasło</button>
            <button type="button" data-akcja-konta="wyloguj_wszedzie">Wyloguj wszędzie</button>
          </div>
        </fieldset>` : ''}
      ${nowe || k.zrodlo === 'gk' ? '' : `
        <p class="wstega uwaga ukryty" id="ko-awans">Konto przechodzi do biura — dostanie hasło startowe
          <b>${escHtml(HASLO_STARTOWE_KONTA)}</b>; przy logowaniu osoba ustawi własne (co najmniej 8 znaków).</p>
        <fieldset><legend>Hasło</legend>
          <p class="male slaby" style="margin:0 0 10px">Hasła nikt tu nie wpisuje — osoba ustawia je sama przy
            logowaniu. Działa od razu, bez „Zapisz”.</p>
          <div class="przyciski-konta">
            <button type="button" id="ko-haslo">Ustaw hasło startowe</button>
          </div>
        </fieldset>`}`,
    poOtwarciu: pole => {
      // G1 (właściciel 9.12, jak GK Flota): zamiast pola „Nowe hasło” — hasło startowe od razu, z pytaniem
      // (jak „Ustaw hasło startowe” w oknie konta z Panelu). Awans kierowcy do biura: hasło startowe przy „Zapisz”.
      // 16.12: „Resetuj hasło” / „Wyloguj wszędzie” Menedżera przy koncie spoza zespołu — ta sama obsługa co w oknie zespołu.
      podepnijAkcjeKontaGk(pole, k, tekst => { if (tekst) komunikat(tekst, 'blad'); });
      const rola = pole.querySelector('#ko-rola'), awans = pole.querySelector('#ko-awans');
      if (rola && awans) rola.addEventListener('change', () => awans.classList.toggle('ukryty', !awansDoBiura(k, rola.value)));
      const haslo = pole.querySelector('#ko-haslo');
      if (haslo) haslo.onclick = async () => {
        const ja = stan.uz && stan.uz.id === k.id;
        if (!await potwierdz('Ustawić hasło startowe?',
          `${k.imie} dostanie hasło „${HASLO_STARTOWE_KONTA}”, a wszystkie urządzenia zostaną wylogowane. Przy następnym `
          + `logowaniu osoba ustawi nowe hasło.${ja ? ' To Twoje konto — wylogujesz także siebie.' : ''}`,
          { tak: 'Ustaw hasło startowe', nie: 'Anuluj' })) return;
        const w = await sprobuj(() => API.post(`/api/uzytkownicy/${k.id}/haslo-startowe`, {}));
        if (!w) return;
        zamknijOkno();
        komunikat(w.komunikat || 'Hasło startowe ustawione', 'ok');
        stan.kierowcy = null;
        wrocDoUstawien();
      };
    },
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: nowe ? 'Załóż konto' : 'Zapisz', klasa: 'glowny', klik: async z => {
        const dane = {
          id: k.id, imie: val('ko-imie'), login: val('ko-login'),
          rola: document.getElementById('ko-rola').value, telefon: val('ko-telefon'),
          aktywny: nowe ? 1 : (document.getElementById('ko-aktywny').checked ? 1 : 0),
        };
        // Bez pola „pin”: nowe konto i awans kierowcy do biura dostają w programie hasło startowe (G1, 9.12).
        // Jawna flaga: program bez „pin” i bez niej odmawia (400), jak dawniej przy pustym haśle.
        if (nowe || (k.zrodlo !== 'gk' && awansDoBiura(k, dane.rola))) dane.haslo_startowe = true;
        dane.baza = (document.getElementById('ko-baza') || {}).value || null;
        const w = await sprobuj(() => API.post('/api/uzytkownicy', dane), nowe ? '' : 'Zapisano');
        if (w) {
          stan.kierowcy = null; z(); wrocDoUstawien();
          if (nowe) oknoPierwszegoLogowania(dane.login, w.haslo_startowe || HASLO_STARTOWE_KONTA);
        }
      } },
    ],
  });
}

/* Hasło startowe kont tutejszych — to samo co kont z Panelu (trasex.py HASLO_STARTOWE_GK); program podaje je też
   w odpowiedzi (pole haslo_startowe), tu tylko napis w oknie przed zapisem. */
const HASLO_STARTOWE_KONTA = 'haslo123';

/* Kierowca albo Podgląd → biuro / Szef Sprzedaży (jak POZIOMY w programie): dawniej okno żądało nowego hasła (krótkie hasło kierowcy nie może
   strzec kartoteki klientów). Teraz konto dostaje hasło startowe i osoba ustawia własne (G1, 9.12). */
function awansDoBiura(k, rola) {
  return !!k && !!k.id && (k.rola === 'kierowca' || k.rola === 'podglad') && (rola === 'biuro' || rola === 'admin');
}

/* G1: po założeniu konta — jasno, czym osoba zaloguje się pierwszy raz (właściciel 9.12). „Zamknij” bez wypełnienia
   (STYL-GK, R2 A3). */
function oknoPierwszegoLogowania(login, haslo) {
  okno({
    tytul: 'Konto założone',
    tresc: `<p class="wstega ok">Pierwsze logowanie: <b>${escHtml(login)}</b> + hasło startowe
        <b>${escHtml(haslo)}</b> — osoba od razu ustawi własne hasło.</p>`,
    przyciski: [{ napis: 'Zamknij', klik: z => z() }],
  });
}

/* Konto kierowcy albo biura zakładane i zmieniane przez Panel (D49, GK-KONTA.md §3.5).
   Tylko imię i nazwisko, role, telefon i aktywność — żadnego pola hasła:
   nowa osoba dostaje w Panelu hasło startowe haslo123, a „Resetuj hasło” i „Ustaw hasło startowe”
   to te same przyciski co w Panelu. „Resetuj PIN” zniknął 2026-11-26 (logowanie bez PIN-ów). Usunięcia nie ma (tylko
   administrator Panelu) — tutaj konto się wyłącza. Baza wyjazdowa jest tylko nasza. */
function oknoKontaZespolu(k) {
  const nowe = !k;
  k = k || { imie: '', telefon: '', aktywny: 1, role_zespolu: ['trasy_kierowca'] };
  const role = (stan.ustawienia.konta_zespolu || {}).role
    || [{ kod: 'trasy_kierowca', nazwa: 'Kierowca' }, { kod: 'trasy_biuro', nazwa: 'Spedytor' },
        { kod: 'trasy_podglad', nazwa: 'Podgląd' }];
  const opisRoli = {
    trasy_kierowca: 'swoje trasy i raport pracy',
    trasy_biuro: 'cała codzienna robota, bez Ustawień i kont',
    trasy_podglad: 'tylko ogląda plan tras (Pulpit i Trasy), niczego nie zmienia',
  };
  const zaznaczone = new Set(k.role_zespolu || []);
  const imie = escHtml(k.imie || '');
  okno({
    tytul: nowe ? 'Dodaj osobę' : 'Konto: ' + k.imie,
    tresc: `
      <div class="wstega info">${nowe
        ? 'Konto powstaje w GK Produkcja — to samo we wszystkich aplikacjach GK.'
        : 'Konto z GK Produkcja — zmiana zapisuje się w GK Produkcja i we wszystkich aplikacjach GK.'}</div>
      <div class="wstega blad" id="kz-blad" hidden></div>
      <label>Imię i nazwisko<input id="kz-imie" value="${imie}" autocapitalize="words"
             autocomplete="off" placeholder="np. Jan Kowalski"></label>
      <fieldset class="role-zespolu"><legend>Rola</legend>
        ${role.map(r => `<label class="plaska" style="align-items:flex-start"><input type="checkbox"
            style="margin-top:2px" data-rola-zespolu="${escHtml(r.kod)}"
            ${zaznaczone.has(r.kod) ? 'checked' : ''}> <span><b>${escHtml(r.nazwa)}</b>${opisRoli[r.kod]
              ? ` <span class="slaby">— ${opisRoli[r.kod]}</span>` : ''}</span></label>`).join('')}
      </fieldset>
      <label>Telefon<input id="kz-telefon" value="${escHtml(k.telefon || '')}" inputmode="tel"
             autocomplete="off" placeholder="np. 600 100 200"></label>
      <label>Domyślna baza wyjazdowa
        <select id="kz-baza">
          <option value="">— domyślne miejsce wyjazdu —</option>
          ${(stan.lokalizacje || []).map(l =>
            `<option value="${l.id}" ${k.baza === l.id ? 'selected' : ''}>${escHtml(l.nazwa)}</option>`).join('')}
        </select></label>
      ${nowe ? `<p class="male slaby">Hasło startowe: <b>haslo123</b> — przy pierwszym logowaniu osoba
          ustawi własne hasło.</p>`
        : `<label class="plaska"><input type="checkbox" id="kz-aktywny" ${k.aktywny ? 'checked' : ''}>
          Konto aktywne</label>
        <p class="male slaby" style="margin:-4px 0 12px">Usuwa Menedżer w GK Produkcja → Ustawienia → Pracownicy —
          tu możesz wyłączyć konto.</p>
        <fieldset><legend>Hasło</legend>
          <p class="male slaby" style="margin:0 0 10px">Nikt nie zna niczyjego hasła — możesz tylko
            przywrócić startowe (np. gdy ktoś zapomniał hasła). Osoba ustawi własne przy następnym logowaniu.</p>
          <div class="przyciski-konta">
            <button type="button" data-akcja-konta="resetuj_konto" title="Hasło haslo123 — osoba ustawi nowe przy logowaniu">Resetuj hasło</button>
            <button type="button" data-akcja-konta="haslo_startowe">Ustaw hasło startowe</button>
            <button type="button" data-akcja-konta="wyloguj_wszedzie">Wyloguj wszędzie</button>
          </div>
        </fieldset>`}`,
    poOtwarciu: pole => {
      const pokazBlad = tekst => {
        const b = pole.querySelector('#kz-blad');
        if (!b) return;
        b.textContent = tekst || '';
        b.hidden = !tekst;
        if (tekst) b.scrollIntoView({ block: 'nearest' });
      };
      podepnijAkcjeKontaGk(pole, k, pokazBlad);
    },
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: nowe ? 'Dodaj osobę' : 'Zapisz', klasa: 'glowny', klik: async z => {
        const pole = document.getElementById('okno-tresc');
        const blad = pole.querySelector('#kz-blad');
        const pokazBlad = tekst => { blad.textContent = tekst; blad.hidden = !tekst; };
        const wybrane = [...pole.querySelectorAll('[data-rola-zespolu]')]
          .filter(x => x.checked).map(x => x.dataset.rolaZespolu);
        const dane = {
          akcja: 'zapisz', id: k.id, nazwa: val('kz-imie'), role: wybrane, telefon: val('kz-telefon'),
          baza: (document.getElementById('kz-baza') || {}).value || null,
        };
        if (!dane.nazwa) { pokazBlad('Podaj imię i nazwisko.'); return; }
        if (!wybrane.length) { pokazBlad('Zaznacz rolę: Kierowca albo Biuro.'); return; }
        if (!nowe) dane.aktywny = document.getElementById('kz-aktywny').checked;
        // Zmieniona sama baza wyjazdowa — Panel nie ma tu nic do zapisania.
        const tylkoBaza = !nowe && dane.nazwa === k.imie && dane.telefon === (k.telefon || '')
          && dane.aktywny === !!k.aktywny
          && wybrane.slice().sort().join() === (k.role_zespolu || []).slice().sort().join();
        pokazBlad('');
        try {
          zajety(true);
          const w = tylkoBaza
            ? await API.post('/api/uzytkownicy', { id: k.id, imie: k.imie, login: k.login, rola: k.rola,
              telefon: k.telefon || '', aktywny: k.aktywny ? 1 : 0, baza: dane.baza })
            : await API.post('/api/konta-gk/osoba', dane);
          komunikat(nowe ? `Dodano konto ${dane.nazwa} — hasło startowe haslo123` : 'Zapisano', 'ok');
          if (w && w.uwaga) komunikat(w.uwaga, 'blad');
          stan.kierowcy = null;
          z();
          wrocDoUstawien();
        } catch (e) {
          pokazBlad(poLudzku(e));
        } finally {
          zajety(false);
        }
      } },
    ],
  });
}

function oknoBusa(b) {
  const nowy = !b;
  b = b || { nazwa: '', rejestracja: '', uwagi: '', aktywny: 1, czas_pracy: 1 };
  okno({
    szkic: 'auto-' + (nowy ? 'nowe' : b.id),
    tytul: nowy ? 'Nowe auto' : b.nazwa,
    tresc: `
      <label>Nazwa <span class="slaby">(np. „Ducato”, „Auto 1”)</span>
        <input id="bu-nazwa" value="${escHtml(b.nazwa)}"></label>
      <label>Rejestracja<input id="bu-rej" value="${escHtml(b.rejestracja || '')}"></label>
      <label>Rodzaj auta
        <select id="bu-typ">
          ${[['osobowe', 'Osobowe'], ['dostawcze', 'Dostawcze'], ['ciezarowe', 'Ciężarowe']].map(([k, n]) =>
            `<option value="${k}" ${(b.typ || 'osobowe') === k ? 'selected' : ''}>${n}</option>`).join('')}
        </select></label>
      <p class="male slaby" style="margin:-4px 0 8px">Typ „ciężarowe” ustaw tylko dla ciężarówki (np. DAF) — wtedy trasa omija
        niskie wiadukty i mosty z limitem masy; dostawczak do 3,5 t (np. Iveco) zostaw jako „dostawcze”.</p>
      <div id="bu-wymiary" ${b.typ === 'ciezarowe' ? '' : 'class="ukryty"'}>
        <p class="male slaby" style="margin:0 0 8px">Trasy tego auta liczymy dla ciężarówki. Wymiary nie są obowiązkowe —
          z nimi mapa omija miejsca, w których auto się nie zmieści (niskie wiadukty, mosty z limitem masy).</p>
        <div class="dwie">
          ${[['bu-wys', 'wys_m', 'Wysokość (m)'], ['bu-masa', 'masa_t', 'Masa całkowita (t)'],
             ['bu-dlug', 'dlug_m', 'Długość (m)'], ['bu-szer', 'szer_m', 'Szerokość (m)'],
             ['bu-os', 'os_t', 'Nacisk na oś (t)']].map(([id, pole, n]) =>
            `<label>${n}<input id="${id}" inputmode="decimal" value="${b[pole] != null ? escHtml(String(b[pole]).replace('.', ',')) : ''}"></label>`).join('')}
        </div>
      </div>
      <label>Uwagi<textarea id="bu-uwagi">${escHtml(b.uwagi || '')}</textarea></label>
      <label class="plaska"><input type="checkbox" id="bu-czas-pracy"
        ${b.czas_pracy == null || Number(b.czas_pracy) ? 'checked' : ''}>
        Doliczaj przerwy kierowcy do tras tego auta</label>
      <p class="male slaby" style="margin:-4px 0 10px">Odznacz tam, gdzie przerwy
        nie mają sensu — np. przy osobówce na krótkich kursach. Inaczej każda jej
        trasa wyjdzie dłuższa, niż wychodzi naprawdę.</p>
      ${nowy ? '' : `<label class="plaska"><input type="checkbox" id="bu-aktywny" ${b.aktywny ? 'checked' : ''}>
        Auto w użyciu</label>`}`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Zapisz', klasa: 'glowny', klik: async z => {
        const dane = {
          id: b.id, nazwa: val('bu-nazwa'), rejestracja: val('bu-rej'), uwagi: val('bu-uwagi'),
          aktywny: nowy ? 1 : (document.getElementById('bu-aktywny').checked ? 1 : 0),
          czas_pracy: document.getElementById('bu-czas-pracy').checked ? 1 : 0,
          typ: val('bu-typ'), wys_m: val('bu-wys'), masa_t: val('bu-masa'), dlug_m: val('bu-dlug'),
          szer_m: val('bu-szer'), os_t: val('bu-os'),
        };
        // Edycja istniejącego auta może poczekać w komputerze; nowe auto — nie (numer nadaje program).
        const w = await sprobuj(() => nowy ? API.post('/api/pojazdy', dane)
          : zapisBiura('POST', '/api/pojazdy', dane, {
            opis: 'auto „' + dane.nazwa + '”', zrodla: ['/api/pojazdy'],
            popraw: (sciezka, d) => { if (sciezka === '/api/pojazdy') wPamieci(d, b.id, x => Object.assign(x, dane)); },
          }), 'Zapisano');
        if (w) { _autaDoFiltra = null; z(); wrocDoUstawien(); }
      } },
    ],
    poOtwarciu: pole => {
      const typ = pole.querySelector('#bu-typ');
      typ.onchange = () => pole.querySelector('#bu-wymiary').classList.toggle('ukryty', typ.value !== 'ciezarowe');
    },
  });
}


/* --------------------------------------------- alarmy dla administratora */

/* Wstęgi alarmów (ETAP 2): kopia, adres na Pages (wpisuje go hub), tunel, dysk.
   Klikalne — w Ustawieniach otwierają sekcję w Ustawieniach → Serwer, która alarm
   naprawia (data-do-ustawien = kod). Na Pulpicie ich nie ma (A7, 11.12) — jest wpis pod dzwonkiem. */
function wstegiAlarmow(alarmy, doUstawien) {
  return (alarmy || []).map(a => `<div class="wstega ${a.poziom === 'blad' ? 'blad' : 'uwaga'}"
      style="margin-bottom:10px${doUstawien ? ';cursor:pointer' : ''}"
      ${doUstawien ? `data-do-ustawien="${escHtml(a.kod || '')}"` : ''}>
      <b>${ikonka('ostrzezenie')}${escHtml(a.tytul)}</b><br><span class="male">${escHtml(a.tresc)}</span></div>`).join('');
}


/* ------------------------------------------------------- kopie zapasowe */

function rozmiarCzytelnie(bajty) {
  const b = Number(bajty) || 0;
  if (b >= 1024 * 1024 * 1024) return (b / 1024 / 1024 / 1024).toFixed(1) + ' GB';
  if (b >= 1024 * 1024) return (b / 1024 / 1024).toFixed(1) + ' MB';
  return Math.max(1, Math.round(b / 1024)) + ' KB';
}

function kartaKopii(u) {
  const k = u.kopie || {};
  const l = k.lokalne || {};
  const kiedy = t => escHtml(czasNaEkran(t));
  const plakietka = !k.folder ? '<span class="plakietka p-oczekuje">tylko na tym dysku</span>'
    : (k.blad ? ('<span class="plakietka p-nieudane">' + ikonka('zamknij') + 'błąd</span>')
      : k.ostatnia_udana ? ('<span class="plakietka p-dostarczone">' + ikonka('haczyk') + 'działa</span>')
        : '<span class="plakietka p-uwaga">czeka na pierwszą kopię</span>');
  const stare = l.stare_archiwum || {};
  return zwin('Kopie zapasowe', plakietka, `
    ${k.blad ? `<div class="wstega blad">Ostatnia kopia poza komputerem (${kiedy(k.blad_kiedy)})
        nie udała się: ${escHtml(k.blad)}</div>` : ''}
    ${k.ten_sam_dysk ? `<div class="wstega uwaga">Ten folder leży na tym samym dysku co program. Jeśli to nie folder
        OneDrive, kopia przepadnie razem z dyskiem — wybierz drugi dysk albo pendrive.</div>` : ''}
    ${(k.pominiete || []).length ? `<div class="wstega uwaga">W folderze kopii są starsze, pełniejsze archiwa zdjęć
        (${escHtml(k.pominiete.join(', '))}) — zostają bez zmian. Brakujące zdjęcia przywrócisz wg Instrukcji, punkt 15.</div>` : ''}
    ${l.blad ? `<div class="wstega blad">${escHtml(l.blad)}</div>` : ''}
    ${(l.uszkodzone || []).map(x => `<div class="wstega uwaga">${escHtml(x)}
        <span class="slaby">(${kiedy(l.uszkodzone_kiedy)})</span></div>`).join('')}
    ${stare.uszkodzone ? `<div class="wstega uwaga">Stare archiwum <code>kopie/pliki.zip</code> jest uszkodzone.
        Nowe kopie to archiwa miesięczne — stary plik możesz skasować.</div>` : ''}
    ${stare.nazwa && !stare.uszkodzone && Number(u.retencja_zalacznikow_mies) > 0
      ? `<div class="wstega uwaga">Stare archiwum <code>kopie/pliki.zip</code> trzyma podpisy starsze niż ustawiony okres.
        Wszystko z niego jest już w archiwach miesięcznych — możesz je skasować.</div>` : ''}

    <p class="male">Raz na dobę serwer kopiuje bazę i nowe zdjęcia do folderu poza tym komputerem.</p>

    <table class="male" style="margin-bottom:12px">
      <tr><td class="slaby">Ostatnia kopia poza komputerem</td>
          <td><b>${k.ostatnia_udana ? kiedy(k.ostatnia_udana) : (k.folder ? 'jeszcze żadna' : '—')}</b>${
            k.plik ? ` · <code>${escHtml(k.plik)}</code> (${rozmiarCzytelnie(k.rozmiar)})` : ''}</td></tr>
      <tr><td class="slaby">Kopia w folderze kopie/</td>
          <td>${l.kiedy ? kiedy(l.kiedy) : '—'}${(l.archiwa || []).length
            ? ` · archiwa zdjęć: ${l.archiwa.length}` : ''}</td></tr>
    </table>

    <label>Folder kopii poza komputerem
      <input id="u-kopia-folder" value="${escHtml(k.folder || '')}" autocapitalize="none"
             placeholder="np. E:\GK-kopie albo C:\Users\biuro\OneDrive\GK-kopie"></label>
    <div class="male slaby">Dysk zewnętrzny albo folder OneDrive / Dysk Google — <b>tylko na kopie, nigdy na żywą bazę</b>.</div>

    <div class="przyciski" style="margin-top:12px">
      <button class="glowny zapisz-ustawienia">Zapisz ustawienia</button>
      <button id="u-kopia-teraz">Zrób kopię teraz</button>
    </div>
    ${jakDziala(`<p>Razem ze zdjęciami idą podpisy, a kopia trafia też do folderu <code>kopie/</code> obok programu.
      Kopie idą do podfolderu <code>GK-Trasy</code> (baza i pliki — tak samo jak w GK Produkcja). Program trzyma
      7 kopii dziennych, 4 tygodniowe i 12 miesięcznych. W kopii nie ma haseł ani kluczy (tokeny, klucze połączeń, hasła
      poczty i IKOL-a) — po przywróceniu wpisuje się je od nowa.</p>
      <p>Brak udanej kopii przez ponad dobę albo niedostępny folder włącza alarm: wstęgę na pulpicie i powiadomienie
      administratora (najwyżej raz na 6 godzin). Jak przywrócić dane z kopii — Instrukcja, punkt 15.</p>
      <p id="u-czyszczenie-gdzie">Czyszczenie tras (usuwanie wybranych tras na stałe, z kopią bazy) jest na ekranie
      <b>Trasy → Czyszczenie</b> — tylko dla Szefa Sprzedaży i Menedżera.</p>`)}`, 'u-kopie');
}

/* Czyszczenie tras (administrator, 2026-11-04): jak „Czyszczenie zleceń” w Panelu Zarządczym GK — wybór konkretnych tras
   z listy i usunięcie ich na stałe (z punktami, zdjęciami i podpisami). Serwer przed usunięciem robi kopię bazy.
   Od 2026-11-27 (właściciel; wzór: Panel GK → Zlecenia → Czyszczenie) jedynym wejściem jest przycisk „Czyszczenie” na górze
   ekranu Trasy (każdy widok: dzień, tydzień, lista), widoczny tylko dla administratora programu (Szef Sprzedaży, Menedżer) —
   dawna zakładka Administracja → „Dane i czyszczenie” zniknęła. Serwer bez zmian: /api/czyszczenie-tras z progiem „admin”. */
function przyciskCzyszczeniaTras() {
  return jestAdministratorem()
    ? `<button type="button" id="t-czyszczenie" title="Usuń wybrane trasy na stałe (tylko Szef Sprzedaży i Menedżer)">${ikonka('czyszczenie')}Czyszczenie</button>`
    : '';
}

/* Spójność 10.12 (decyzja właściciela, T5/T6): „Pobierz ▾” w Trasach — Dzień, Tydzień i Lista — zawsze z napisem i w tym samym miejscu
   paska: za „+ Nowa trasa”, przed „Więcej”. Na telefonie przycisk w pasku znika (dotąd spadał sam do osobnego rzędu), a „Pobierz”
   jest pierwszą pozycją „Więcej” — otwiera to samo menu (arkusz u dołu ekranu, jak „Pobierz” na telefonie w innych ekranach). */
function menuPobierzTras(od, doDnia) {
  return menuPobierz(['trasy', 'dostawy'], { okres: { od, do: doDnia }, klasa: 'pobierz-tras' });
}
function pozycjaPobierzWWiecej() {
  if (typeof GKPliki === 'undefined' || (jestPodgladem() && !jestPrezesem()) || !mozePobieracPliki()) return '';
  return `<button type="button" class="wiecej-pobierz" data-wiecej-pobierz>${ikonka('pobierz')}Pobierz</button>`;
}

/* „Pobierz ▾” w Trasach: okres z pól menu (domyślnie dzień, tydzień albo zakres listy); trasy i dostawy z serwera (pobierzZestawienie). */
function podepnijPobieranieTras(pole) {
  if (typeof GKPliki === 'undefined') return;
  const zWiecej = pole.querySelector('[data-wiecej-pobierz]');
  if (zWiecej) zWiecej.onclick = () => {
    const menu = pole.querySelector('details.pobierz-tras');
    if (menu) menu.open = true;
  };
  pole.querySelectorAll('.gk-pobierz [data-eksport]').forEach(b => b.onclick = () => {
    const m = b.closest('.gk-pobierz');
    const od = m.querySelector('[data-gk-od]').value, doDnia = m.querySelector('[data-gk-do]').value;
    if (od && doDnia && od <= doDnia) pobierzCsv(b.dataset.eksport, od, doDnia);
  });
  GKPliki.podepnij(pole, w => {
    if (!w.od || !w.do || w.od > w.do) { komunikat('Wybierz daty „od” i „do” (od nie później niż do).', 'blad'); return; }
    return pobierzZestawienie(w.co, w.format, w.od, w.do);
  });
}

function podepnijCzyszczenieTras(pole) {
  const b = pole.querySelector('#t-czyszczenie');
  if (!b) return;
  b.onclick = async () => {
    const w = await sprobuj(() => API.post('/api/czyszczenie-tras', { lista: true }));
    if (w) oknoCzyszczeniaTras(w.trasy || [], !!w.ucieto);
  };
}

function oknoCzyszczeniaTras(trasy, ucieto) {
  const wiersz = t => `<label class="plaska" style="display:flex;gap:8px;align-items:flex-start;padding:4px 0">
      <input type="checkbox" data-trasa="${t.id}"> <span>${escHtml(napisNrTrasy(t))} · ${escHtml(dzienNaEkranie(t.data))} · ${escHtml(t.nazwa || 'bez nazwy')}
      <span class="slaby">· ${escHtml(t.kierowca_imie || 'bez kierowcy')} · ${t.ile_punktow} pkt · ${escHtml(etykietaStatusuTrasy(t.status))}</span></span></label>`;
  // Opis skutków (dawniej na karcie w Administracji) — teraz na górze okna, bo okno otwiera się prosto z ekranu Trasy.
  const opis = `<p class="male slaby" style="margin-top:0">Usuwa wybrane trasy <b>na stałe</b> — razem z punktami, zdjęciami i podpisami.</p>
    <ul class="male slaby" id="cz-opis" style="margin:6px 0 12px;padding-left:20px">
      <li>Przed usunięciem program robi pełną kopię bazy w folderze <code>kopie/</code> i trzyma ją 30 dni.</li>
      <li><b>Kopia bazy nie zawiera zdjęć ani podpisów.</b> Usunięte pliki znikają też z archiwów zdjęć (<code>kopie/pliki-*.zip</code>)
        i z kopii poza komputerem — nie da się ich odzyskać.</li>
      <li>Zwykłe „Usuń trasę” przy trasie dalej tylko odwołuje trasy, które już ruszyły.</li>
    </ul>`;
  okno({
    tytul: 'Czyszczenie tras',
    szerokie: true,
    tresc: opis + (trasy.length
      ? `<label class="plaska"><input type="checkbox" id="cz-wszystkie"> <b>Zaznacz wszystkie (${trasy.length})</b></label>
         <div style="max-height:50vh;overflow:auto">${trasy.map(wiersz).join('')}</div>
         ${ucieto ? '<p class="male slaby">Pokazuję 500 najnowszych tras.</p>' : ''}`
      : '<p class="slaby">Nie ma tras do wyboru.</p>'),
    przyciski: [
      { napis: 'Zamknij', klik: z => z() },
      ...(trasy.length ? [{ napis: 'Usuń zaznaczone', klasa: 'czerwony', klik: async z => {
        const ids = [...document.querySelectorAll('#okno-tresc [data-trasa]:checked')].map(x => Number(x.dataset.trasa));
        if (!ids.length) { komunikat('Zaznacz trasy do usunięcia', 'blad'); return; }
        if (!await potwierdz('Usunąć zaznaczone trasy?', `${ids.length} ${odmiana(ids.length, 'trasa zniknie', 'trasy znikną', 'tras zniknie')} na stałe, razem ze zdjęciami i podpisami. Pliki znikną też z archiwów zdjęć w folderze kopie/ i z kopii poza komputerem; kopia bazy ich nie zawiera, więc nie wrócą. Program najpierw robi pełną kopię bazy (trzyma ją 30 dni).`, { tak: 'Usuń', groznie: true })) return;
        const w = await sprobuj(() => API.post('/api/czyszczenie-tras', { ids, potwierdz: true }));
        if (w) {
          z();
          const a = w.archiwa || {};
          // Dysk poza komputerem niedostępny albo kopia w toku: program dokończy oczyszczanie przy najbliższej kopii.
          const dopisek = (a.oczekuje || a.zewnetrzne === 'niedostepna')
            ? ' Kopia poza komputerem oczyści się przy najbliższej kopii (dysk musi być podłączony).' : '';
          komunikat(`Usunięto ${w.liczba} ${odmiana(w.liczba, 'trasę', 'trasy', 'tras')}. Pliki zniknęły też z archiwów zdjęć; kopia bazy ich nie zawiera.` + dopisek, 'ok');
        }
      } }] : []),
    ],
    poOtwarciu: pole => {
      const wszystkie = pole.querySelector('#cz-wszystkie');
      // „Usuń zaznaczone (N)” — licznik przy przycisku rośnie z każdym zaznaczeniem (STYL-GK §8).
      const licznik = () => {
        const n = pole.querySelectorAll('[data-trasa]:checked').length;
        const przycisk = document.querySelector('#okno-stopka button.czerwony');
        if (przycisk) przycisk.textContent = n ? `Usuń zaznaczone (${n})` : 'Usuń zaznaczone';
      };
      pole.querySelectorAll('[data-trasa]').forEach(x => { x.onchange = licznik; });
      if (wszystkie) wszystkie.onchange = () => {
        pole.querySelectorAll('[data-trasa]').forEach(x => { x.checked = wszystkie.checked; });
        licznik();
      };
    },
  });
}

function podepnijKopie(pole) {
  const teraz = pole.querySelector('#u-kopia-teraz');
  if (!teraz) return;
  teraz.onclick = async () => {
    // Najpierw zapis folderu wpisanego obok — inaczej kopia poszłaby do starego.
    const zapisane = await sprobuj(() => API.post('/api/ustawienia',
      { kopia_folder: val('u-kopia-folder') }));
    if (!zapisane) return;
    const w = await sprobuj(() => API.post('/api/kopie/teraz'));
    if (!w) return;
    if (w.trwa) komunikat('Kopia w toku — wynik zobaczysz tu za chwilę (odśwież Ustawienia)', 'ok');
    else if (w.blad) komunikat(w.blad, 'blad');
    else komunikat(w.folder ? `Kopia zrobiona: ${w.plik}` : 'Kopia zrobiona w folderze kopie/', 'ok');
    wrocDoUstawien();
  };
}


/* ------------------------------------------------- dostęp z telefonów */

/* Strażnik tunelu: „✓ działa” znaczy tylko, że program tunelu żyje. Czy adres
   naprawdę prowadzi do programu, sprawdza strażnik co 2 minuty — tak jak telefon. */
function straznikTunelu(s) {
  if (!s || !s.opis) return '';
  return s.odpowiada === false
    ? `<div class="wstega uwaga">${escHtml(s.opis)}</div>`
    : `<p class="male slaby">${escHtml(s.opis)}</p>`;
}

/* Dostęp z telefonów (czytelność 2, pkt 11): jedna sekcja z dwiema częściami — „Tunel” i „Stały adres (GitHub Pages)” —
   pod tą samą nazwą co w Panelu Zarządczym GK i GK Flota (dawniej „Dostęp z internetu” i „Adres dla telefonów”).
   Części zachowują id u-tunel i u-pages (alarmy i odsyłacze), pola i zapis bez zmian. */
function kartaDostepu(u) {
  const tunel = u.tunel || {};
  const p = u.pages || {};
  const stanTunelu = { dziala: 'działa', uruchamiam: 'łączy się', blad: 'błąd', wylaczony: 'wyłączony' }[tunel.stan] || '—';
  const stanPages = !p.lokalne ? 'kopia testowa' : !p.hub_odpisal ? 'czeka na GK Produkcja' : p.blad ? 'błąd'
    : !p.opublikowano ? 'nie wysłano' : p.starsza ? 'wysyła nową wersję' : 'aktualny';
  // Nagłówek mówi stan obu części jak w Panelu („Tunel: …”, „GitHub Pages: …”): zielony = działa, czerwony = błąd.
  const klasa = (dobrze, zle) => zle ? 'p-nieudane' : dobrze ? 'p-dostarczone' : 'p-oczekuje';
  const zleTunel = tunel.stan === 'blad' || !!(tunel.straznik && tunel.straznik.odpowiada === false);
  const plakietka = `<span class="plakietka ${klasa(tunel.stan === 'dziala', zleTunel)}">Tunel: ${escHtml(stanTunelu)}</span>
    <span class="plakietka ${klasa(stanPages === 'aktualny', !!p.blad)}">GitHub Pages: ${escHtml(stanPages)}</span>`;
  return zwin('Dostęp z telefonów', `<span class="plakietki-dostepu">${plakietka}</span>`, `
    <p class="male">Telefony otwierają aplikację ze stałego adresu (GitHub Pages), a dane idą tunelem do serwera w biurze.</p>
    ${kartaTunelu(u)}
    ${kartaPages(u)}`, 'u-dostep');
}

/* Część „Tunel” sekcji Dostęp z telefonów. */
function kartaTunelu(u) {
  const tunel = u.tunel || {};
  const tryb = u.tunel_tryb || 'brak';
  const stanPlakietka = {
    dziala: ('<span class="plakietka p-dostarczone">' + ikonka('haczyk') + 'działa</span>'),
    uruchamiam: '<span class="plakietka p-w_toku">łączy się…</span>',
    blad: ('<span class="plakietka p-nieudane">' + ikonka('zamknij') + 'błąd</span>'),
    wylaczony: '<span class="plakietka p-oczekuje">wyłączony</span>',
  }[tunel.stan] || '';

  return `<section class="czesc-dostepu" id="u-tunel">
    <div class="karta-gora"><h3>Tunel</h3>${stanPlakietka}</div>
    ${tunel.blad ? `<div class="wstega uwaga">${escHtml(tunel.blad)}</div>` : ''}
    ${straznikTunelu(tunel.straznik)}
    <p class="male">Tunel łączy telefony spoza sieci firmowej z serwerem w biurze.</p>
    ${tunel.adres ? `<div class="wstega info">
        Adres dla kierowców:<br><b style="font-size:var(--pismo-16);word-break:break-all">${escHtml(tunel.adres)}</b>
        <button class="maly" id="u-kopiuj-adres" style="margin-top:8px">Kopiuj adres</button>
      </div>` : ''}

    <label class="plaska"><input type="radio" name="tunel" value="brak" ${tryb === 'brak' ? 'checked' : ''}>
      <span><b>Wyłączony</b><br><span class="male slaby">Tylko firmowe wifi.</span></span></label>
    <label class="plaska"><input type="radio" name="tunel" value="szybki" ${tryb === 'szybki' ? 'checked' : ''}>
      <span><b>Szybki</b><br><span class="male slaby">Bez konta i domeny. Adres zmienia się po każdym uruchomieniu programu.</span></span></label>
    <label class="plaska"><input type="radio" name="tunel" value="staly" ${tryb === 'staly' ? 'checked' : ''}>
      <span><b>Stały — do codziennej pracy</b><br><span class="male slaby">Własny, niezmienny adres. Wymaga konta Cloudflare
        i domeny firmy.</span></span></label>
    <p class="male slaby">Zmiana trybu działa po ponownym uruchomieniu programu.</p>

    ${dlaSerwisu(`
      <label>Token tunelu stałego
        <input id="u-tunel-token" placeholder="${u.tunel_token_ustawiony
          ? 'token jest zapisany — wpisz nowy, żeby zmienić' : 'wklej token z panelu Cloudflare'}">
      </label>
      <div class="male ${u.tunel_token_ustawiony ? '' : 'slaby'}">
        ${u.tunel_token_ustawiony ? (ikonka('haczyk') + 'Token zapisany') : 'Token nie jest ustawiony'}</div>
      <label style="margin-top:12px">Adres tunelu stałego <span class="slaby">(tylko w trybie stałym)</span>
        <input id="u-tunel-adres" value="${escHtml(u.tunel_adres || '')}"
               placeholder="np. https://trasy.twojafirma.pl"></label>
      <details style="margin-top:12px">
        <summary class="male" style="cursor:pointer">Jak zdobyć token tunelu stałego</summary>
        <ol class="male slaby" style="padding-left:20px;line-height:1.8">
          <li>Załóż darmowe konto na <b>cloudflare.com</b> i dodaj do niego domenę firmy.</li>
          <li>Wejdź w <b>Zero Trust → Networks → Tunnels → Create a tunnel</b>,
              wybierz <b>Cloudflared</b> i nazwij tunel (np. „trasy”).</li>
          <li>Cloudflare pokaże polecenie instalacyjne z długim tokenem —
              <b>skopiuj sam token</b> (ten długi ciąg znaków) i wklej go tutaj.</li>
          <li>W zakładce <b>Public Hostname</b> ustaw subdomenę (np. <code>trasy</code>),
              typ <b>HTTP</b> i adres <code>localhost:8770</code>.</li>
          <li>Zapisz ustawienia tutaj i uruchom program ponownie.</li>
        </ol>
      </details>`, 'u-tunel-serwis')}
    ${jakDziala(`<p>„Szybki” tunel ma adres losowy — program GK Produkcja sam wpisuje go na stały adres i telefony znajdują go same; „Stały” wymaga własnej domeny w Cloudflare.</p>
      <p>Strażnik tunelu co 2 minuty sprawdza, czy adres prowadzi do programu, a gdy nie — sam uruchamia nowy tunel.
      Bez tunelu aplikacja działa tylko w firmowym wifi, a przeglądarka nie włącza pełnego trybu offline.</p>`)}
    <button class="glowny zapisz-ustawienia">Zapisz ustawienia</button>
  </section>`;
}

function zmienionoTunel(poprzednie) {
  // Na zakładce Konta karty tunelu nie ma — nic nie mogło się zmienić.
  if (!document.getElementById('u-tunel-token')) return false;
  const wybrany = (document.querySelector('input[name=tunel]:checked') || {}).value || 'brak';
  return wybrany !== (poprzednie.tunel_tryb || 'brak') || !!val('u-tunel-token');
}


/* ------------------------------------- stały adres dla telefonów (D33, D42) */

/* Telefony otwierają STAŁY adres na jednej stronie wszystkich aplikacji GK
   (GitHub Pages, katalog trasy/). Tam leży sam wygląd aplikacji, a dane wydaje
   ten program pod adresem tunelu. Od D42 na GitHub wysyła je Panel Zarządczy GK
   (hub na tym samym komputerze, jeden token): program podaje mu tylko adres
   tunelu i wersję. Tu nic się nie ustawia — część mówi, co leży na Pages.
   Część „Stały adres (GitHub Pages)” sekcji Dostęp z telefonów (czytelność 2). */
function kartaPages(u) {
  const p = u.pages || {};
  const plakietka = !p.lokalne ? '<span class="plakietka p-oczekuje">kopia testowa</span>'
    : !p.hub_odpisal ? '<span class="plakietka p-oczekuje">czeka na GK Produkcja</span>'
      : p.blad ? '<span class="plakietka p-nieudane">błąd</span>'
        : !p.opublikowano ? '<span class="plakietka p-oczekuje">nie wysłano</span>'
          : p.starsza ? '<span class="plakietka p-w_toku">wysyła nową wersję</span>'
            : ('<span class="plakietka p-dostarczone">' + ikonka('haczyk') + 'aktualna</span>');
  const kiedy = t => escHtml(czasNaEkran(t));
  return `<section class="czesc-dostepu" id="u-pages">
    <div class="karta-gora"><h3>Stały adres (GitHub Pages)</h3>${plakietka}</div>
    ${!p.lokalne ? `<div class="wstega uwaga">Ta kopia programu nie zgłasza adresu GK Produkcja (kopia
        testowa albo druga kopia na innym porcie).</div>` : ''}
    ${p.lokalne && !p.hub_odpisal ? `<div class="wstega uwaga">Program GK Produkcja jeszcze się nie odezwał.
        Sprawdź, czy program GK Produkcja działa na tym komputerze (w nowej wersji).</div>` : ''}
    ${p.blad ? `<div class="wstega uwaga">Program GK Produkcja nie wysłał adresu na GitHub:
        ${escHtml(p.blad)} GK Produkcja ponawia sama; szczegóły w GK Produkcja → Ustawienia → Serwer → Dostęp z telefonów.</div>` : ''}
    <p class="male">Stały adres aplikacji dla telefonów — ten sam po każdym restarcie komputera. Wysyła go program GK Produkcja.</p>
    ${p.adres ? `<div class="wstega info">Adres dla telefonów:<br>
        <a href="${escHtml(p.adres)}" target="_blank" rel="noopener"
           style="font-size:var(--pismo-16);word-break:break-all"><b>${escHtml(p.adres)}</b></a></div>` : ''}

    ${dlaSerwisu(`<table class="male">
      <tr><td class="slaby">Aplikacja wysłana</td>
          <td><b>${p.opublikowano ? kiedy(p.opublikowano) : 'jeszcze nie'}</b></td></tr>
      <tr><td class="slaby">Wersja na Pages</td>
          <td><code>${escHtml(p.wersja_na_pages || '—')}</code>${p.opublikowano && !p.starsza
            ? ' — ta sama co w programie' : p.starsza ? ` <span class="slaby">(program: ${escHtml(p.wersja_programu)})</span>` : ''}</td></tr>
      <tr><td class="slaby">Adres danych na Pages</td>
          <td>${p.adres_api ? `<code style="word-break:break-all">${escHtml(p.adres_api)}</code>
            ${p.adres_aktualny ? ikonka('haczyk') : '<span class="slaby">(inny niż bieżący tunel)</span>'}`
            : '—'}${p.adres_zmieniono ? ` <span class="slaby">· ${kiedy(p.adres_zmieniono)}</span>` : ''}</td></tr>
    </table>`, 'u-pages-serwis')}
    ${jakDziala(`<p>Na GitHub Pages leży sam wygląd aplikacji, bez danych firmy. Program podaje GK Produkcja
      adres tunelu i swoją wersję, a GK Produkcja wysyła je na GitHub tym samym tokenem co własne strony — zwykle w ciągu minuty
      po uruchomieniu albo aktualizacji. Telefony dostają nowy adres same.</p>`)}
  </section>`;
}


/* --------------------------------------- lokalizatory GPS w busach (IKOL) */

function kartaIkol(u) {
  const s = u.ikol_stan || {};
  const wlaczony = u.ikol_wlaczony === '1';
  const lokalizatory = stan._lokalizatory || [];
  const stanPlakietka = !wlaczony ? '<span class="plakietka p-oczekuje">wyłączona</span>'
    : s.stan === 'dziala' ? ('<span class="plakietka p-dostarczone">' + ikonka('haczyk') + 'pobiera pozycje</span>')
    : s.stan === 'blad' ? ('<span class="plakietka p-nieudane">' + ikonka('zamknij') + 'błąd</span>')
    : '<span class="plakietka p-uwaga">czeka na pierwsze pobranie</span>';

  return zwin('Lokalizatory w autach (IKOL)', stanPlakietka, `
    ${s.blad ? `<div class="wstega uwaga">${escHtml(s.blad)}</div>` : ''}
    <p class="male">Program sam pobiera pozycje z lokalizatorów w <b>system.ikol.pl</b> (co półtorej minuty) i pokazuje
      je na Pulpicie obok potwierdzeń dostaw.</p>
    <div class="wstega uwaga">IKOL wymaga dwóch rzeczy o nazwie „Interfejs API”: bezpłatnego uprawnienia użytkownika
      i płatnej usługi przy każdym lokalizatorze — szczegóły w „Jak to działa”.</div>

    <label class="plaska"><input type="checkbox" id="u-ikol-wlaczony" ${wlaczony ? 'checked' : ''}>
      <b>Pobieraj pozycje z IKOL-a</b></label>
    <div class="dwie">
      <label>Promień punktu (m) <span class="slaby">— od 100 do 1000</span>
        <input id="u-ikol-promien" type="number" min="100" max="1000" step="50" inputmode="numeric"
          value="${escHtml(u.ikol_promien_m || '300')}"></label>
      <p class="male slaby" style="margin:0;align-self:end">Auto bliżej punktu = „Na miejscu 12:31–12:52 · IKOL” w oknie punktu,
        na liście punktów i w eksporcie.</p>
    </div>

    ${dlaSerwisu(`<div class="dwie">
      <label>Login do IKOL-a<input id="u-ikol-login" value="${escHtml(u.ikol_login || '')}"
        autocapitalize="none" placeholder="ten sam co na system.ikol.pl"></label>
      <label>Hasło<input id="u-ikol-haslo" type="password" autocomplete="new-password"
        placeholder="${u.ikol_ustawiony ? 'hasło jest zapisane — wpisz nowe, żeby zmienić' : 'hasło do IKOL-a'}"></label>
    </div>
    <label>Klucz aplikacji (appkey) <span class="slaby">— zwykle niepotrzebny, zostaw puste</span>
      <input id="u-ikol-appkey" placeholder="wygenerowany w panelu IKOL"></label>`, 'u-ikol-serwis')}

    <div class="przyciski" style="margin-top:12px">
      <button id="u-ikol-sprawdz">Sprawdź połączenie i pobierz listę</button>
      ${lokalizatory.length ? '<button id="u-ikol-pobierz">Pobierz pozycje teraz</button>' : ''}
      ${u.ikol_ustawiony ? '<button id="u-ikol-zapomnij">Usuń zapisane hasło</button>' : ''}
    </div>
    ${s.ostatnio && wlaczony ? `<div class="male slaby" style="margin-top:8px">
      Ostatnie sprawdzenie: ${escHtml(s.ostatnio)}</div>` : ''}

    ${lokalizatory.length ? `
      <h3 style="margin-top:16px">Które auta</h3>
      <p class="male slaby">Przypisz każdy lokalizator do auta albo wprost do kierowcy.</p>
      <div class="tabela-przewijana"><table>
        <thead><tr><th>Lokalizator</th><th>Auto</th><th>Kierowca</th><th>Ostatnia pozycja</th><th></th></tr></thead>
        <tbody>${lokalizatory.map(l => `<tr style="${l.aktywny ? '' : 'opacity:.5'}">
          <td><b>${escHtml(l.nazwa || l.klucz)}</b>
              ${l.nazwa ? `<br><span class="male slaby">${escHtml(l.klucz)}</span>` : ''}</td>
          <td>${escHtml(l.pojazd_nazwa || '—')}</td>
          <td>${escHtml(l.kierowca_imie || (l.pojazd_nazwa ? 'wg trasy na dziś' : '—'))}</td>
          <td class="male">${escHtml(l.ostatnio_o || 'jeszcze nic')}</td>
          <td class="kol-akcji"><button class="maly" data-lokalizator="${escHtml(l.klucz)}">Przypisz</button></td>
        </tr>`).join('')}</tbody>
      </table></div>` : ''}

    ${jakDziala(`<ol style="padding-left:20px;line-height:1.8">
        <li><b>Uprawnienie użytkownika — bezpłatne.</b> MENU → Konfiguracja → Konfiguracja lokalizatorów → przy aucie
          „Uprawnienia użytkowników” → kolumna <b>Interfejs API</b> → zaznaczyć → Zapisz.
          <i>U Was włączone przy czterech lokalizatorach 1.09.2026.</i></li>
        <li><b>Usługa dodatkowa — płatna, 10 zł netto miesięcznie za każdy lokalizator.</b> IKOL → Wybór usług → Zarządzaj
          usługami → sekcja <b>Dodatki</b> → pozycja nr 58 „Interfejs API”. Wystarczy dla aut, które wożą dostawy.
          <i>U Was wyłączona przy wszystkich czterech (stan z 1.09.2026).</i></li>
      </ol>
      <p>Bez wykupionej usługi IKOL odpowiada kodem 3 — tym samym, co przy złym haśle, więc łatwo wziąć to za pomyłkę
        w loginie. Klucz aplikacji (appkey) służy w IKOL-u tylko do powiadomień push. Bez przypisania lokalizatora do
        auta albo kierowcy program nie wie, czyją trasę zapisać. Hasło zapisuje się w bazie programu na tym
        komputerze — tak samo jak reszta danych firmy.</p>`)}`, 'u-ikol');
}

function oknoLokalizatora(klucz) {
  const l = (stan._lokalizatory || []).find(x => x.klucz === klucz);
  if (!l) return;
  const busy = stan.pojazdy.filter(p => p.aktywny || p.id === l.pojazd);
  const kierowcy = (stan._kierowcy || []).filter(k => k.rola === 'kierowca');

  okno({
    tytul: l.nazwa || klucz,
    tresc: `
      <label>Auto
        <select id="lk-pojazd">
          <option value="">— nie przypisano —</option>
          ${busy.map(b => `<option value="${b.id}" ${l.pojazd === b.id ? 'selected' : ''}>
            ${escHtml(b.nazwa)}${b.rejestracja ? ' · ' + escHtml(b.rejestracja) : ''}</option>`).join('')}
        </select></label>
      <label>Kierowca na stałe <span class="slaby">(zostaw puste, jeśli tym autem jeżdżą różni —
        wtedy program bierze kierowcę z trasy na dany dzień)</span>
        <select id="lk-kierowca">
          <option value="">— wg trasy na dany dzień —</option>
          ${kierowcy.map(k => `<option value="${k.id}" ${l.kierowca === k.id ? 'selected' : ''}>${escHtml(k.imie)}</option>`).join('')}
        </select></label>
      <label class="plaska"><input type="checkbox" id="lk-aktywny" ${l.aktywny ? 'checked' : ''}>
        Pobieraj pozycje z tego lokalizatora</label>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Zapisz', klasa: 'glowny', klik: async z => {
        const w = await sprobuj(() => API.post('/api/ikol/lokalizatory', {
          klucz,
          pojazd: document.getElementById('lk-pojazd').value || null,
          kierowca: document.getElementById('lk-kierowca').value || null,
          aktywny: document.getElementById('lk-aktywny').checked ? 1 : 0,
        }), 'Zapisano');
        if (w) { z(); wrocDoUstawien(); }
      } },
    ],
  });
}


/* ---------------------------------------------- GK Flota (GK Transport) */

/* Połączenie z programem floty. Umowa między programami: GK-TRANSPORT.md.
   Klucz tworzy administrator GK Flota, tutaj się go tylko wkleja. Stan pokazuje
   to, co admin musi wiedzieć bez zaglądania do dziennika: czy konta kierowców
   doszły i czy któryś raport utknął.                                        */
function kartaFlotexu(u) {
  const s = u.flotex_stan || {};
  const konta = s.kierowcy || {};
  const wynik = konta.wynik || {};
  const kolejka = s.kolejka || {};
  const plakietka = !u.flotex_klucz_ustawiony
    ? '<span class="plakietka p-oczekuje">niepołączony</span>'
    : s.uwaga ? '<span class="plakietka p-nieudane">wymaga uwagi</span>'
    : (konta.blad || (s.pojazdy || {}).blad)
      ? ('<span class="plakietka p-nieudane">' + ikonka('zamknij') + 'błąd</span>')
      : konta.kiedy ? ('<span class="plakietka p-dostarczone">' + ikonka('haczyk') + 'połączony</span>')
      : '<span class="plakietka p-w_toku">łączy się</span>';

  return zwin('GK Flota (GK Transport)', plakietka, `
    <p class="male">GK Flota prowadzi przeglądy, terminy i usterki aut — po połączeniu planista widzi, czy auto jest
      sprawne, a przebieg, tankowania i usterki z raportu pracy same trafiają do GK Flota.</p>
    <div class="male ${u.flotex_klucz_ustawiony ? '' : 'slaby'}">
      ${u.flotex_klucz_ustawiony ? (ikonka('haczyk') + 'Klucz ustawiony') : 'Klucz nie jest ustawiony'}</div>
    ${dlaSerwisu(`<div class="dwie">
      <label>Adres GK Flota
        <input id="u-flotex-adres" value="${escHtml(u.flotex_adres || '')}"
               autocapitalize="none" placeholder="http://127.0.0.1:8780"></label>
      <label>Klucz połączenia
        <input id="u-flotex-klucz" type="password" autocomplete="new-password"
               placeholder="${u.flotex_klucz_ustawiony
                 ? 'klucz jest zapisany — wklej nowy, żeby zmienić'
                 : 'z GK Flota: Ustawienia → Serwer → Połączenia GK'}"></label>
    </div>
    <p class="male slaby">Adres <b>http://127.0.0.1:8780</b>, gdy GK Flota działa na tym komputerze, albo <b>https://…</b>
      (tunel). Zwykłe <b>http://</b> do innego komputera jest zablokowane — klucz i skróty haseł szłyby otwartym tekstem.</p>`,
      'u-flota-serwis')}
    <div class="przyciski" style="margin-top:10px">
      <button class="glowny zapisz-ustawienia">Zapisz ustawienia</button>
      <button id="u-flotex-sprawdz">Sprawdź połączenie</button>
      ${u.flotex_klucz_ustawiony ? '<button id="u-flotex-zapomnij">Odłącz</button>' : ''}
    </div>
    ${u.flotex_klucz_ustawiony ? `
      ${s.uwaga ? `<div class="wstega blad" style="margin-top:12px">Połączenie z GK Flota
        wymaga uwagi: ${escHtml(s.uwaga.komunikat || '')}
        <div class="male">Raporty czekają w kolejce i pójdą same, gdy połączenie znów
        zadziała.</div></div>` : ''}
      <h3 style="margin-top:18px">Konta kierowców</h3>
      ${konta.blad ? `<div class="wstega uwaga">${escHtml(konta.blad)}</div>` : ''}
      <div class="male slaby">${wynik.pusta && !konta.blad
        ? 'Nie ma jeszcze kont kierowców — nie ma czego wysyłać.'
        : konta.kiedy && !konta.blad
        ? `Ostatnio wysłane ${escHtml(czasNaEkran(konta.kiedy))}: ${wynik.wyslano || 0}
           ${odmiana(wynik.wyslano || 0, 'konto', 'konta', 'kont')}`
          + ` (nowe ${wynik.dodane || 0}, zmienione ${wynik.zmienione || 0},
           wyłączone ${wynik.wylaczone || 0}, przejęte ${wynik.przejete || 0}).`
        : konta.kiedy ? `Ostatnia próba ${escHtml(czasNaEkran(konta.kiedy))}.`
        : 'Jeszcze nie wysłane — pójdą za chwilę.'}</div>
      ${(wynik.konflikty || []).length ? `<div class="wstega uwaga" style="margin-top:8px">
        Te loginy są w GK Flota zajęte przez konta biura, więc tych kierowców GK Flota nie
        przyjęła: <b>${wynik.konflikty.map(escHtml).join(', ')}</b>. Zmień login w jednym
        z programów.</div>` : ''}
      ${(s.pojazdy || {}).blad ? `<div class="wstega uwaga" style="margin-top:8px">
        Stan aut: ${escHtml(s.pojazdy.blad)}</div>` : ''}

      <h3 style="margin-top:18px">Raporty do GK Flota</h3>
      <div class="male">Czeka: <b>${kolejka.czeka || 0}</b> ·
        odrzucone: <b>${kolejka.odrzucone || 0}</b> · wysłane: ${kolejka.wyslane || 0}</div>
      ${(kolejka.problemy || []).length ? `<div class="tabela-przewijana" style="margin-top:8px"><table>
        <thead><tr><th>Raport</th><th>Stan</th><th>Powód</th></tr></thead>
        <tbody>${kolejka.problemy.map(p => `<tr>
          <td>${escHtml(p.imie || '')} ${p.data ? escHtml(dzienNaEkranie(p.data)) : escHtml(p.klucz)}</td>
          <td>${p.wyslany ? '<span class="plakietka p-planowana">wysłany z uwagą</span>'
            : p.odrzucone ? '<span class="plakietka p-nieudane">odrzucony</span>'
            : [401, 403, 409].includes(p.kod_http)
              ? '<span class="plakietka p-oczekuje">czeka na połączenie</span>'
            : '<span class="plakietka p-uwaga">ponawiam</span>'}</td>
          <td class="male">${escHtml(p.blad)}</td></tr>`).join('')}</tbody>
      </table></div>
      <p class="male slaby">Odrzucony raport nie wraca sam — popraw przyczynę (np. dopisz
        auto w GK Flota albo jego rejestrację tutaj) i kliknij „Ponów wysyłkę”.</p>
      <button id="u-flotex-ponow">Ponów wysyłkę</button>` : ''}` : ''}
    ${jakDziala(`<p>Kierowca ma w menu „Moje auto” (GK Flota bez drugiego logowania). Konta kierowców zakłada się tylko
      tutaj — GK Flota dostaje je sama, z tym samym loginem i hasłem, po każdej zmianie konta i co 10 minut. Klucz
      połączenia tworzy administrator GK Flota.</p>`)}`, 'u-flota');
}


/* ------------------------------------- Konta GK z Panelu (GK-KONTA.md) */

/* Jedno konto osoby we wszystkich aplikacjach GK, zakładane w Panelu →
   Administracja (decyzja właściciela 2026-10-02). Tutaj admin wkleja adres
   i klucz Panelu; program sam pobiera konta co 5 minut. „Przenieś konta do
   Panelu” to jednorazowe przeniesienie kont założonych dotąd tutaj — z ich
   hasłami (jadą tylko skróty, hasło się nie zmienia).                       */
function kartaKontGK(u) {
  const s = u.hub_stan || {};
  const w = s.wynik || {};
  const imp = s.import;
  const lok = s.lokalne || {};
  const adm = s.admin || {};              // D48: kto jest teraz loginem „admin”
  const plakietka = !u.hub_klucz_ustawiony || !u.hub_adres
    ? '<span class="plakietka p-oczekuje">niepołączony</span>'
    : s.uwaga ? '<span class="plakietka p-nieudane">wymaga uwagi</span>'
    : s.blad ? ('<span class="plakietka p-nieudane">' + ikonka('zamknij') + 'błąd</span>')
    : s.kiedy ? ('<span class="plakietka p-dostarczone">' + ikonka('haczyk') + 'połączony</span>')
    : '<span class="plakietka p-w_toku">łączy się</span>';
  return zwin('Konta GK (GK Produkcja)', plakietka, `
    ${lok.auto ? `<div class="wstega ok">${ikonka('haczyk')}Połączono samo z GK Produkcja na tym komputerze (${escHtml(u.hub_adres || '')}).</div>`
      : lok.plik === 'wylaczone' ? `<div class="wstega uwaga">Połączenie jest wyłączone w GK Produkcja → Ustawienia →
        Serwer → Połączenia GK — program nie łączy się sam, dopóki Menedżer w GK Produkcja go nie włączy.</div>`
      : lok.plik === 'reczny' && !s.kiedy ? `<div class="wstega uwaga">W GK Produkcja utworzono klucz ręcznie — wklej go w „Dla serwisu”
        albo w GK Produkcja kliknij „Połącz na tym komputerze”.</div>`
      : lok.odlaczony ? '<div class="male slaby">Odłączono ręcznie — program nie łączy się sam.</div>' : ''}
    <p class="male">Konta wszystkich aplikacji GK zakłada się w <b>GK Produkcja → Ustawienia → Pracownicy</b>; program pobiera je co 5 minut
      i logowanie działa dalej, gdy GK Produkcja chwilowo nie odpowiada.</p>
    <div class="male ${u.hub_klucz_ustawiony ? '' : 'slaby'}">
      ${u.hub_klucz_ustawiony ? (ikonka('haczyk') + 'Klucz ustawiony') : 'Klucz nie jest ustawiony'}</div>
    ${dlaSerwisu(`<div class="dwie">
      <label>Adres GK Produkcja
        <input id="u-hub-adres" value="${escHtml(u.hub_adres || '')}"
               autocapitalize="none" placeholder="http://127.0.0.1:8790"></label>
      <label>Klucz GK Produkcja
        <input id="u-hub-klucz" type="password" autocomplete="new-password"
               placeholder="${u.hub_klucz_ustawiony
                 ? 'klucz jest zapisany — wklej nowy, żeby zmienić'
                 : 'z GK Produkcja: Ustawienia → Serwer → Połączenia GK'}"></label>
    </div>
    <p class="male slaby">GK Produkcja na tym komputerze łączy się sama — nic nie trzeba wklejać. Ręcznie (GK Produkcja na innym komputerze):
      adres <b>https://…</b> i klucz z GK Produkcja → Ustawienia → Serwer → Połączenia GK.</p>`, 'u-konta-gk-serwis')}
    <div class="przyciski" style="margin-top:10px">
      <button class="glowny zapisz-ustawienia">Zapisz ustawienia</button>
      <button id="u-hub-sprawdz" aria-label="Sprawdź połączenie z GK Produkcja">Sprawdź</button>
      ${lok.mozna && (!u.hub_klucz_ustawiony || lok.odlaczony || s.uwaga)
        ? '<button id="u-hub-lokalnie">Połącz z GK Produkcja na tym komputerze</button>' : ''}
      ${u.hub_klucz_ustawiony ? `<button id="u-hub-pobierz" aria-label="Pobierz teraz konta z GK Produkcja">Pobierz teraz</button>
        <button id="u-hub-zapomnij">Odłącz</button>` : ''}
    </div>
    ${u.hub_klucz_ustawiony ? `
      ${s.uwaga ? `<div class="wstega blad" style="margin-top:12px">${escHtml(s.uwaga)}</div>`
        : s.blad ? `<div class="wstega uwaga" style="margin-top:12px">${escHtml(s.blad)}</div>` : ''}
      <div class="male" style="margin-top:10px">${s.kiedy && !s.blad
        ? `Ostatnio pobrane ${escHtml(czasNaEkran(s.kiedy))}: ${w.konta || 0}
           ${odmiana(w.konta || 0, 'osoba', 'osoby', 'osób')} z rolą GK Strefa Płyt
           (nowe ${w.dodane || 0}, połączone ${w.polaczone || 0}, zmienione ${w.zmienione || 0},
           wyłączone ${w.wylaczone || 0}).`
        : s.kiedy ? `Ostatnia próba ${escHtml(czasNaEkran(s.kiedy))}.` : 'Jeszcze nie pobrane — pójdą za chwilę.'}
        Kont z GK Produkcja tutaj: <b>${s.z_panelu || 0}</b> · tutejszych czynnych: ${s.tutejsze || 0}.</div>
      <div class="male" style="margin-top:6px">${adm.z_panelu
        ? `Login <b>admin</b> = konto z GK Produkcja <b>${escHtml(adm.z_panelu)}</b> — tutejszy awaryjny „admin” teraz nie wpuszcza.`
        : `Login <b>admin</b> = tutejsze konto awaryjne${adm.w_panelu && !adm.swiezy
          ? ` — konta z GK Produkcja nie pobrały się od ponad ${Number(adm.po_godz) || 24} h` : ''}.`}</div>
      ${(s.bez_pinu || []).length ? `<div class="wstega uwaga" style="margin-top:8px">
        Bez hasła („Resetuj hasło” przy koncie albo w GK Produkcja → Ustawienia → Pracownicy):
        <b>${s.bez_pinu.map(escHtml).join(', ')}</b></div>` : ''}
      ${(w.ostrzezenia || []).length ? `<div class="wstega uwaga" style="margin-top:8px">
        ${w.ostrzezenia.map(x => `<div>${escHtml(x)}</div>`).join('')}</div>` : ''}

      <h3 style="margin-top:16px">Przenieś konta do GK Produkcja</h3>
      <p class="male">Jednorazowo przenosi konta założone tutaj do GK Produkcja — z obecnymi hasłami. Najpierw popraw w kontach
        <b>pełne imię i nazwisko</b> — to w GK Produkcja jest login.</p>
      <button id="u-hub-przenies">Przenieś konta do GK Produkcja</button>
      ${imp ? `<div class="male" style="margin-top:8px">Przeniesiono ${escHtml(czasNaEkran(imp.kiedy))}:
        nowe ${imp.dodane || 0}, połączone ${imp.polaczone || 0},
        konflikty ${(imp.konflikty || []).length}.</div>
        ${(imp.konflikty || []).length ? `<div class="wstega uwaga" style="margin-top:8px">
          ${imp.konflikty.map(k => `<div><b>${escHtml(k.login)}</b>${k.powod
            ? ' — ' + escHtml(k.powod) : ''}</div>`).join('')}</div>` : ''}` : ''}` : ''}
    ${jakDziala(`<p>Osoba loguje się wszędzie imieniem i nazwiskiem i tym samym hasłem; program trzyma kopię kont z GK Produkcja.
      GK Produkcja na tym komputerze robi klucz i podaje go programowi przez plik w profilu Windows.</p>
      <p><b>Login „admin”</b> to konto Menedżera z GK Produkcja — to samo hasło co w GK Produkcja. Tutejszy awaryjny „admin” wpuszcza
      tylko bez GK Produkcja: gdy połączenie nie jest ustawione albo konta nie pobrały się od ponad
      ${Number(adm.po_godz) || 24} godzin. Inni Menedżerowie logują się imieniem i nazwiskiem.</p>
      <p>Przy przeniesieniu jadą tylko skróty haseł — nikt nie musi zmieniać hasła. Osoba, która już jest w GK Produkcja pod tym
      samym imieniem i nazwiskiem, dostaje tylko rolę GK Strefa Płyt. Konto awaryjne „admin” zostaje tutaj.
      Powtórne przeniesienie niczego nie dubluje.</p>`)}`, 'u-konta-gk');
}

function podepnijKontaGK(pole, ustawienia) {
  const przycisk = id => pole.querySelector('#' + id);
  const sprawdz = przycisk('u-hub-sprawdz');
  // Jak przy GK Flota: najpierw zapis tego, co wpisano obok, potem pytanie —
  // inaczej sprawdzalibyśmy stary klucz z bazy.
  if (sprawdz) sprawdz.onclick = async () => {
    if (!val('u-hub-adres')) { komunikat('Wpisz adres GK Produkcja', 'blad'); return; }
    if (!val('u-hub-klucz') && !ustawienia.hub_klucz_ustawiony) {
      komunikat('Wklej klucz z GK Produkcja (Ustawienia → Serwer → Połączenia GK)', 'blad');
      return;
    }
    const zapisane = await sprobuj(() => API.post('/api/ustawienia', {
      hub_adres: val('u-hub-adres'), hub_klucz: val('u-hub-klucz'),
    }));
    if (!zapisane) return;
    const w = await sprobuj(() => API.post('/api/konta-gk/sprawdz'));
    if (w) komunikat(w.komunikat, 'ok');
    wrocDoUstawien();
  };
  const lokalnie = przycisk('u-hub-lokalnie');
  if (lokalnie) lokalnie.onclick = async () => {
    const w = await sprobuj(() => API.post('/api/konta-gk/lokalnie'));
    if (!w) return;
    komunikat(['polaczono', 'polaczony'].includes(w.wynik) ? 'Połączono z GK Produkcja na tym komputerze — konta przyjdą za chwilę'
      : w.wynik === 'wylaczone_w_panelu' ? 'Połączenie jest wyłączone w GK Produkcja → Ustawienia → Serwer → Połączenia GK'
        : 'Prośba o klucz poszła do GK Produkcja — połączy się sam w ciągu minuty', w.wynik === 'wylaczone_w_panelu' ? 'blad' : 'ok');
    setTimeout(() => { if (stan.ekran === 'ustawienia') wrocDoUstawien(); }, 1500);
  };
  const pobierz = przycisk('u-hub-pobierz');
  if (pobierz) pobierz.onclick = async () => {
    const w = await sprobuj(() => API.post('/api/konta-gk/pobierz'));
    if (w) {
      const x = w.wynik || {};
      komunikat(`Pobrano ${x.konta || 0} ${odmiana(x.konta || 0, 'konto', 'konta', 'kont')} z GK Produkcja`
        + ` (nowe ${x.dodane || 0}, połączone ${x.polaczone || 0}, wyłączone ${x.wylaczone || 0})`, 'ok');
      wrocDoUstawien();
    }
  };
  const przenies = przycisk('u-hub-przenies');
  if (przenies) przenies.onclick = async () => {
    if (!await potwierdz('Przenieść konta do GK Produkcja?',
      'Konta założone tutaj (oprócz awaryjnego „admin”) trafią do GK Produkcja → Ustawienia → Pracownicy '
      + 'z obecnymi hasłami. Od tej chwili zmienia się je w GK Produkcja.')) return;
    const w = await sprobuj(() => API.post('/api/konta-gk/przenies'));
    if (w) {
      komunikat(`Przeniesiono: nowe ${w.dodane}, połączone ${w.polaczone}, konflikty `
        + `${(w.konflikty || []).length}`, (w.konflikty || []).length ? 'blad' : 'ok');
      setTimeout(() => { if (stan.ekran === 'ustawienia') wrocDoUstawien(); }, 1500);
    }
  };
  const odlacz = przycisk('u-hub-zapomnij');
  if (odlacz) odlacz.onclick = async () => {
    if (!await potwierdz('Odłączyć GK Strefa Płyt od GK Produkcja?',
      'Program zapomni klucz GK Produkcja i nie połączy się sam od nowa. Konta z GK Produkcja zostają i działają, '
      + 'ale od teraz zmienia się je tutaj — GK Produkcja przestanie je aktualizować.')) return;
    const w = await sprobuj(() => API.post('/api/konta-gk/zapomnij'), 'Odłączono');
    if (w) wrocDoUstawien();
  };
}


/* Ustawienia to osiem sekcji, z ktorych na co dzien dotyka sie dwoch. Reszta
   ma byc pod reka, ale nie ma zajmowac ekranu — stad sekcje zwijane.
   Kazda ma id (podane albo z tytulu): po nim alarm otwiera wlasciwa sekcje,
   a ekran po zapisie pamieta, ktore byly otwarte (UI etap 2).               */
function zwin(tytul, plakietka, tresc, id) {
  return `<details class="karta karta-zwijana" id="${escHtml(id || idSekcji(tytul))}">
    <summary><span>${escHtml(tytul)}</span>${plakietka || ''}</summary>
    <div class="zwijana-tresc">${tresc}</div>
  </details>`;
}

/* Wzór K-P14 w Ustawieniach (czytelność 2, pkt 10; te same zdania co GK Flota i Panel): na wierzchu jedno zdanie
   „co to robi”, objaśnienia w zwiniętym „Jak to działa”, pola czysto techniczne (token, klucz, adres serwera) w zwiniętym
   „Dla serwisu”. Ostrzeżenia, które chronią dane, zostają na wierzchu jako wstęgi. Pola w zwiniętych częściach dalej
   są w DOM, więc zapis (zapiszWszystko) czyta je jak dotąd. Id „Dla serwisu” — żeby po zapisie zostało rozwinięte. */
/* Dziennik wysyłek (14.12.2026): ostatnie próby — kiedy, do kogo, kto wysłał, wynik. Bez treści wiadomości. */
function dziennikPoczty(lista) {
  if (!Array.isArray(lista)) return '';
  if (!lista.length) return '<p class="male slaby">Ostatnie wysyłki: jeszcze żadnej.</p>';
  return `<details class="jak-dziala" id="u-poczta-dziennik"><summary>Ostatnie wysyłki (${lista.length})</summary>
    <div class="tabela-przewijana"><table class="male"><thead><tr><th>Kiedy</th><th>Do</th><th>Kto</th><th>Wynik</th></tr></thead><tbody>
    ${lista.map(w => `<tr><td>${escHtml(czasNaEkran(w.czas))}</td><td>${escHtml(w.adres || '')}${
      w.rodzaj === 'proba' ? ' <span class="slaby">(próba)</span>' : ''}</td><td>${escHtml(w.kto || '')}</td><td>${w.ok
      ? '<span class="plakietka p-dostarczone">' + ikonka('haczyk') + 'wysłane</span>'
      : '<span class="plakietka p-nieudane">nie wysłano</span> <span class="slaby">' + escHtml(w.blad || '') + '</span>'}</td></tr>`).join('')}
    </tbody></table></div></details>`;
}

function jakDziala(tresc) {
  return `<details class="jak-dziala"><summary>Jak to działa</summary><div class="male">${tresc}</div></details>`;
}

function dlaSerwisu(tresc, id) {
  return `<details class="dla-serwisu"${id ? ` id="${escHtml(id)}"` : ''}><summary>Dla serwisu</summary><div>${tresc}</div></details>`;
}

function idSekcji(tytul) {
  return 'u-' + String(tytul).toLowerCase().replace(/ł/g, 'l').normalize('NFD')
    .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/* Alarm (kod z /api/alarmy) → sekcja Ustawień, która go naprawia. Wszystkie
   leżą pod „Zaawansowane”, więc samo przejście do Ustawień zostawiało
   administratora przed zwiniętym nagłówkiem — bez śladu, gdzie szukać.     */
const SEKCJA_ALARMU = {
  kopia: 'u-kopie', kopia_folder: 'u-kopie', miejsce: 'u-kopie',
  pages: 'u-pages', tunel: 'u-tunel',
};

/* Otwiera podaną sekcję (grupa Serwer, dawniej „Zaawansowane”) i przewija do niej. Od czytelności 2 tunel i stały adres to części jednej
   sekcji „Dostęp z telefonów” (u-tunel, u-pages w u-dostep) — otwiera się każdy zwinięty przodek, nie tylko dwa poziomy. */
function otworzSekcjeUstawien(pole, id) {
  const sekcja = id && pole.querySelector('#' + id);
  if (!sekcja) return false;
  for (let d = sekcja.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true;
  setTimeout(() => sekcja.scrollIntoView({ block: 'start' }), 0);
  return true;
}


/* ------------------------------------------- powiadomienie klienta e-mailem */

function oknoPowiadomienia(p) {
  const klient = (stan.klienci || []).find(k => k.id === p.klient) || {};
  if (!(klient.email || '').trim()) {
    komunikat('Ten klient nie ma zapisanego adresu e-mail — uzupełnij go w kartotece', 'blad');
    return;
  }
  const okno_txt = (p.okno_od || p.okno_do) ? `${p.okno_od || '…'}–${p.okno_do || '…'}` : '';
  okno({
    tytul: 'Powiadom klienta',
    tresc: `
      <p>Wiadomość pójdzie na <b>${escHtml(klient.email)}</b>.</p>
      <label>Kiedy planujecie być <span class="slaby">(trafi do treści)</span>
        <input id="pw-okno" value="${escHtml(p.eta ? 'ok. ' + p.eta : okno_txt)}"
               placeholder="np. 12:30–13:00"></label>
      <p class="male slaby" id="pw-temat">Temat: …</p>
      <label>Treść wiadomości <span class="slaby">(możesz ją poprawić tylko dla tej jednej wysyłki)</span>
        <textarea id="pw-tresc" rows="9"></textarea></label>
      <p class="male slaby" id="pw-uwaga"></p>
      <p class="male slaby">Treść składa program z szablonu (adres klienta, dzień z dniem tygodnia,
        podana godzina, towar, dokument). Nic nie wysyła się samo — wysyłasz Ty, tym przyciskiem.</p>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Wyślij', ikona: 'poczta', klasa: 'glowny', klik: async z => {
        const dane = { okno: val('pw-okno') };
        // Własny tekst idzie tylko wtedy, gdy biuro go poprawiło — inaczej serwer składa treść sam.
        if (pw.edytowano) dane.tresc = val('pw-tresc');
        // Bez programu wiadomość czeka w tym komputerze i wyjdzie do klienta dopiero po powrocie połączenia.
        const w = await sprobuj(() => zapisBiura('POST', `/api/przystanki/${p.id}/powiadom`, dane,
          { opis: 'e-mail do klienta: ' + (p.klient_nazwa || '') }), 'Wiadomość wysłana');
        if (w) z();
      } },
    ],
  });
  const pw = { edytowano: false, numer: 0 };
  // Błąd z 2026-11-19: `jest` stało tylko w zapisie Ustawień, więc podgląd treści i komunikat o błędzie rzucały ReferenceError.
  const jest = id => !!document.getElementById(id);
  const odswiez = async () => {
    const numer = ++pw.numer;
    try {
      const w = await API.get(`/api/przystanki/${p.id}/powiadom/podglad?okno=${encodeURIComponent(val('pw-okno'))}`);
      if (numer !== pw.numer || !jest('pw-tresc')) return;
      document.getElementById('pw-temat').textContent = 'Temat: ' + w.temat;
      if (!pw.edytowano) document.getElementById('pw-tresc').value = w.tresc;
      document.getElementById('pw-uwaga').textContent = w.brak_adresu
        ? 'Klient nie ma zapisanego adresu — uzupełnij go w kartotece, zanim wyślesz powiadomienie.' : '';
    } catch (e) {
      if (jest('pw-uwaga')) document.getElementById('pw-uwaga').textContent = poLudzku(e);
    }
  };
  document.getElementById('pw-tresc').addEventListener('input', () => { pw.edytowano = true; });
  document.getElementById('pw-okno').addEventListener('change', odswiez);
  odswiez();
}

/* Przeniesienie punktu i „zaległe” pytają, gdy telefon kierowcy może jeszcze
   trzymać zapisy (serwer odpowiada 428 z opisem). Bez tego biuro wysyłało drugi
   samochód do klienta, który odebrał towar godzinę temu — dowód był w kolejce. */
async function zRyzykiemKolejki(dane, wyslij, komunikatSukcesu) {
  zajety(true);
  try {
    const w = await wyslij(dane);
    // Zapis, który czeka w komputerze (brak programu), nie jest jeszcze „Przeniesione” (audyt 2026-11-30, T4).
    if (komunikatSukcesu) komunikat(w && w.wKolejce ? KOMUNIKAT_KOLEJKI_BIURA : komunikatSukcesu, 'ok');
    return w;
  } catch (e) {
    if (e.kod !== 428) { komunikat(poLudzku(e), 'blad'); return null; }
    zajety(false);
    if (!await potwierdz('Przenieść mimo to?', e.message,
      { tak: 'Przenieś mimo to', nie: 'Wstrzymaj' })) return null;
    return sprobuj(() => wyslij(Object.assign({}, dane, { mimo_to: true })), komunikatSukcesu);
  } finally {
    zajety(false);
  }
}

/* ------------------------------------------- przeniesienie punktu na inną trasę */

async function oknoPrzeniesienia(trasa, p) {
  /* Przełożenie na INNY DZIEŃ, nie tylko na inną trasę tego samego dnia.
     Klient prosi o to co tydzień, a biuro musiało kasować punkt i wpisywać
     go od nowa — gubiąc WZ-kę, okno czasowe i uwagi dla kierowcy. */
  const kierowcy = await listaKierowcow();
  const rysujTrasy = async (dzien) => {
    const trasy = await API.get(`/api/trasy?data=${dzien}`).catch(() => []);
    // A2 (audyt 22.12): zakończona trasa jest tylko do odczytu — serwer odmawia dołożenia punktu (409), więc jej tu nie ma.
    const inne = trasy.filter(x => x.id !== trasa.id && x.status !== 'zakonczona' && x.status !== 'odwolana');
    const wybor = document.getElementById('pn-trasa');
    if (!wybor) return;
    wybor.innerHTML = inne.map(x => `<option value="${x.id}">${escHtml(napisNrTrasy(x) + (x.nazwa ? ' · ' + x.nazwa : ''))}
        — ${escHtml(x.kierowca_imie || 'bez kierowcy')}${x.pojazd_nazwa ? ' · ' + escHtml(x.pojazd_nazwa) : ''} (${x.ile}
        ${odmiana(x.ile, 'punkt', 'punkty', 'punktów')})</option>`).join('')
      + '<option value="">— załóż nową trasę tego dnia —</option>';
  };
  okno({
    szkic: 'przeniesienie-' + p.id,
    tytul: 'Przenieś: ' + p.klient_nazwa,
    tresc: `
      <p class="male slaby">Punkt przejdzie razem z towarem, numerem zamówienia,
        oknem czasowym i uwagami dla kierowcy.</p>
      <label>Na dzień
        <input type="date" id="pn-dzien" value="${escHtml(trasa.data)}"></label>
      <label>Na trasę <select id="pn-trasa"></select></label>
      <label>Kierowca <span class="slaby">(gdy zakładamy nową trasę)</span>
        <select id="pn-kierowca">
          <option value="">— nie przydzielono —</option>
          ${kierowcy.map(u => `<option value="${u.id}"${
            u.id === trasa.kierowca ? ' selected' : ''}>${escHtml(u.imie)}</option>`).join('')}
        </select></label>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Przenieś', klasa: 'glowny', klik: async z => {
        const cel = document.getElementById('pn-trasa').value;
        const dzien = document.getElementById('pn-dzien').value;
        const dane = cel ? { trasa: cel }
          : { data: dzien, kierowca: document.getElementById('pn-kierowca').value || null };
        const w = await zRyzykiemKolejki(dane,
          d => zapisBiura('POST', `/api/przystanki/${p.id}/przenies`, d, {
            opis: 'przeniesienie punktu ' + (p.klient_nazwa || ''),
            zrodla: ['/api/trasy/' + trasa.id],
            popraw: (sciezka, dt) => {
              if (sciezka !== '/api/trasy/' + trasa.id || !dt || !Array.isArray(dt.przystanki)) return;
              dt.przystanki = dt.przystanki.filter(x => x.id !== p.id);
            },
          }), 'Przeniesione');
        if (w) { z(); pokazEkran('trasa', { id: trasa.id }); }
      } },
    ],
    poOtwarciu: async pole => {
      await rysujTrasy(trasa.data);
      pole.querySelector('#pn-dzien').onchange = e => rysujTrasy(e.target.value);
    },
  });
}

/* ------------------------------------------------ trasa w Google Maps */

/* 14.12.2026: dla jakiego auta jest droga i czy omija płatne odcinki (pola droga_auta i drogi — starszy serwer ich nie ma). */
function htmlDrogLinku(w) {
  const d = w.drogi, a = w.droga_auta;
  if (!d && !a) return '';
  const platne = d && !d.unikaj;
  const opis = d && d.sprawdzone ? (d.platne_km_wybranej > 0
    ? `Uwaga: droga z odcinkiem płatnym (${liczbaPl(d.platne_km_wybranej)} km).`
    : `Trasa drogami darmowymi${d.punkty_posrednie ? ` — odnośnik ma ${d.punkty_posrednie} ${odmiana(d.punkty_posrednie,
      'punkt pośredni', 'punkty pośrednie', 'punktów pośrednich')} z drogi bez opłat` : ''}.`) : (platne ? 'Drogi płatne dozwolone.' : '');
  return `${a ? `${wstegiOstrzezen(a.ostrzezenia)}<p class="male"><b>${escHtml(a.napis)}</b></p>` : ''}${d ? `${wstegiOstrzezen(d.ostrzezenia)}${
    opis || d.zdanie ? `<div class="wstega info">${ikonka('info')}<span>${escHtml([opis, d.zdanie].filter(Boolean).join(' '))}</span></div>` : ''}` : ''}`;
}

async function oknoLinkuDoMap(trasaId, tylkoOtwarte) {
  const w = await sprobuj(() => API.get(
    `/api/trasy/${trasaId}/mapa-link` + (tylkoOtwarte ? '?otwarte=1' : '')));
  if (!w) return;
  okno({
    tytul: 'Trasa w Google Maps',
    tresc: `
      <p class="male slaby">${w.punktow} ${odmiana(w.punktow, 'punkt', 'punkty', 'punktów')}${
        w.z_bazy ? ', ze startem i powrotem do bazy' : ''}.
        ${w.czesci.length > 1 ? `Google przyjmuje najwyżej dziewięć punktów pośrednich,
          więc trasa jest podzielona na ${w.czesci.length}
          ${odmiana(w.czesci.length, 'część', 'części', 'części')} — każda zaczyna się tam,
          gdzie kończy poprzednia.` : ''}</p>
      ${w.ciezarowe ? `${wstegiOstrzezen(w.ciezarowe.ostrzezenia)}${w.ciezarowe.punkty_posrednie ? `<div class="wstega info">
        Trasa ciężarowa: odnośnik ma ${w.ciezarowe.punkty_posrednie}
        ${odmiana(w.ciezarowe.punkty_posrednie, 'punkt pośredni', 'punkty pośrednie', 'punktów pośrednich')}
        z kształtu trasy dla ciężarówki, żeby Google pokazał tę samą drogę. Google może pokazać je jako punkty pośrednie — to nie są dostawy, kierowca tylko je mija.</div>` : ''}` : ''}
      ${htmlDrogLinku(w)}
      ${w.czesci.map((c, i) => `
        <div class="karta scisla">
          <div class="male"><b>${w.czesci.length > 1 ? `Część ${i + 1}: ` : ''}${
            escHtml(c.od)} → ${escHtml(c.do)}</b></div>
          <div class="przyciski" style="margin-top:8px">
            <a class="maly glowny" href="${escHtml(c.adres)}" target="_blank" rel="noopener"
               style="padding:8px 12px;border-radius:8px;background:var(--granat);color:var(--na-marce);
                      text-decoration:none;font-weight:600;font-size:var(--pismo-13);display:inline-block">
               Otwórz w Google Maps</a>
            <button class="maly" data-kopiuj="${i}">Kopiuj odnośnik</button>
          </div>
        </div>`).join('')}
      <p class="male slaby">Odnośnik możesz wysłać kierowcy SMS-em albo na komunikator —
        otworzy mu całą trasę po kolei.</p>`,
    przyciski: [{ napis: 'Zamknij', klik: z => z() }],
    poOtwarciu: pole => {
      pole.querySelectorAll('[data-kopiuj]').forEach(b => b.onclick = () => {
        navigator.clipboard.writeText(w.czesci[Number(b.dataset.kopiuj)].adres)
          .then(() => komunikat('Odnośnik skopiowany', 'ok'))
          .catch(() => komunikat('Skopiuj odnośnik ręcznie z paska adresu', 'blad'));
      });
    },
  });
}


/* --------------------------------------------------------- lista braków
   Liczona wyłącznie z tego, co już jest w bazie. Brakujący dzień pracy jest
   dziś niewidzialny — nie ma wiersza, więc nie ma czego zauważyć.           */

const ZNAKI_BRAKOW = {
  brak_raportu: ['pilne', 'zegar', 'Brak raportu pracy'],
  licznik: ['pilne', 'kpi', 'Zerwany łańcuch licznika'],
  bez_dowodu: ['uwaga', 'spinacz', 'Dostarczone bez dowodu'],
  niezamkniety: ['uwaga', 'klepsydra', 'Punkt nie został zamknięty'],
  bez_mapy: ['info', 'znacznik-miejsca', 'Klient bez adresu na mapie'],
};

async function rysujBraki(pole, od, doDnia) {
  if (!pole) return;
  const w = await API.get(`/api/braki?od=${od}&do=${doDnia}`).catch(() => null);
  if (!w) return;

  w.braki = brakiDoSprawdzenia(w.braki);   // ten sam filtr co kafelek na Pulpicie
  const grupy = {};
  for (const b of w.braki) (grupy[b.rodzaj] = grupy[b.rodzaj] || []).push(b);

  pole.innerHTML = `
    <div class="karta">
      <div class="karta-gora"><h2>Do sprawdzenia</h2>
        <span class="plakietka ${w.braki.length ? 'p-nieudane' : 'p-dostarczone'}">
          ${w.braki.length ? w.braki.length : (ikonka('haczyk') + 'nic')}</span></div>
      ${w.braki.length ? Object.entries(grupy).map(([rodzaj, lista]) => {
        const [klasa, ikona, tytul] = ZNAKI_BRAKOW[rodzaj] || ['info', '•', rodzaj];
        return `<h3 style="margin:14px 0 4px">${escHtml(tytul)} (${lista.length})</h3>
          ${lista.slice(0, 25).map(b => `<div class="brak">
            <span class="znak ${klasa}">${ikona.length > 3 ? ikonka(ikona) : ikona}</span>
            <span style="flex:1">
              <span class="male">${escHtml(b.opis)}</span>
              ${b.data ? `<span class="male slaby" style="display:block">${
                escHtml(dzienNaEkranie(b.data))}${b.kto ? ' · ' + escHtml(b.kto) : ''}</span>` : ''}
            </span>
            ${b.trasa ? `<button class="maly" data-trasa-brak="${b.trasa}">Trasa</button>` : ''}
            ${b.klient ? `<button class="maly" data-klient-brak="${b.klient}">Klient</button>` : ''}
          </div>`).join('')}
          ${lista.length > 25 ? `<p class="male slaby">…i jeszcze ${lista.length - 25}</p>` : ''}`;
      }).join('') : '<p class="male slaby">Wszystko się zgadza — żadnych braków w tym okresie.</p>'}

      ${(w.usterki || []).length ? `<h3 style="margin:18px 0 4px">Usterki w raportach kierowców (${w.usterki.length})</h3>
        ${w.usterki.slice(0, 25).map(u => `<div class="brak"><span class="znak uwaga">${ikonka('ostrzezenie')}</span>
          <span style="flex:1"><span class="male">${escHtml(u.opis)}</span>
            <span class="male slaby" style="display:block">${escHtml(dzienNaEkranie(u.data))} · ${escHtml(u.kto)}${u.auto ? ' · ' + escHtml(u.auto) : ''}</span></span>
          ${u.trasa ? `<button class="maly" data-trasa-brak="${u.trasa}">Trasa</button>` : ''}</div>`).join('')}` : ''}
      ${w.spalanie.length ? `<h3 style="margin:18px 0 4px">Spalanie</h3>
        <div class="male">${w.spalanie.map(s =>
          `<b>${escHtml(s.bus)}</b>: ${liczbaPl(s.srednia)} l/100 km
           <span class="slaby">(z ${s.ile_tankowan} ${odmiana(s.ile_tankowan,
             'tankowania', 'tankowań', 'tankowań')})</span>`).join(' &nbsp;·&nbsp; ')}</div>` : ''}
    </div>`;

  pole.querySelectorAll('[data-trasa-brak]').forEach(b =>
    b.onclick = () => pokazEkran('trasa', { id: Number(b.dataset.trasaBrak) }));
  pole.querySelectorAll('[data-klient-brak]').forEach(b => b.onclick = () => {
    const k = (stan.klienci || []).find(x => x.id === Number(b.dataset.klientBrak));
    if (k) oknoKlienta(k);
  });
}
