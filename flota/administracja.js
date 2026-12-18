/* Ustawienia (dawna „Administracja”; decyzja właściciela 10.12.2026 wieczór: „Administrację zmień na Ustawienia i przenieś tam
   Konto […] przyporządkuj odpowiednie ustawienia w odpowiednich miejscach”). Kod ekranu w rejestrze zostaje „administracja”
   (stare wejścia, push, testy) — zmieniają się napisy i układ.

   Jedna pozycja menu dla KAŻDEJ roli, w środku części w grupach (jak Panel Zarządczy GK i Panel SP):
     Moje konto — Moje konto (każdy; kierowca ma w Ustawieniach tylko to)
     Ludzie     — Pracownicy (administrator; dawne „Konta”) albo Konta kierowców (biuro, R13), Zaproś kierowcę (biuro
                  i administrator; dawniej osobna pozycja menu), Role i uprawnienia (administrator) — okno
     Zakład     — Firma, Przeglądy i terminy (administrator)
     Serwer     — Dostęp z telefonów, Kopie i dane, Połączenia GK, Poczta (administrator)
   Kto co widzi — DOKŁADNIE jak dotąd (serwer i tak egzekwuje te same progi): Pracownicy, Zakład i Serwer — administrator;
   Konta kierowców — biuro bez administratora; Zaproś kierowcę — biuro i administrator; kierowca — tylko swoje konto.
   „Moje uprawnienia” biura (bez administratora) — pozycja karty Moje konto, jak w GK Trasy (recenzja końcowa 11.12, D3); stare
   wejścia do części „role” (czesc / zakladka) prowadzą biuro do Moje konto.
   Komputer (od 17.12, jak GK Strefa Płyt): spis grup w lewej kolumnie, treść części obok. Telefon (≤ 820 px, wzór K-P11 Panelu GK): lista dużych przycisków
   pod nagłówkami grup, po wyborze część z „‹ Ustawienia” (powrót do listy). Osoba z jedną częścią (kierowca) — od razu ona.
   Treść części rysują dotychczasowe ekrany: konta.js (EKRANY.konta, EKRANY.kierowcy), zaproszenie.js, ustawienia.js
   (EKRANY.ustawienia z param.czesc); „Moje konto” — app.js → sekcjaMojegoKonta. Czyszczenie (POST /api/czyszczenie) mieszka
   w tym pliku, ale otwiera je przycisk na ekranie Usterki (przyciskCzyszczenia/podepnijCzyszczenie niżej). */

const GRUPY_USTAWIEN = ['Moje konto', 'Ludzie', 'Zakład', 'Serwer'];
const GRUPA_Z_KODU = { konto: 'Moje konto', ludzie: 'Ludzie', firma: 'Zakład', serwer: 'Serwer' };

/* Części dostępne zalogowanej osobie, w kolejności grup. */
function czesciUstawien() {
  const biuro = jestBiuro(), admin = jestAdministratorem();
  return [
    { id: 'konto', grupa: 'Moje konto', napis: 'Moje konto', ikona: 'osoba', jest: !!stan.uz },
    { id: 'konta', grupa: 'Ludzie', napis: 'Pracownicy', ikona: 'konta', jest: admin },
    { id: 'kierowcy', grupa: 'Ludzie', napis: 'Konta kierowców', ikona: 'konta', jest: biuro && !admin },
    { id: 'zaproszenie', grupa: 'Ludzie', napis: 'Zaproś kierowcę', ikona: 'zaproszenie', jest: biuro },
    { id: 'role', grupa: 'Ludzie', napis: 'Role i uprawnienia', ikona: 'zamek', jest: admin, drzwi: true },
    { id: 'firma', grupa: 'Zakład', napis: 'Firma', ikona: 'firma', jest: admin },
    { id: 'przeglady', grupa: 'Zakład', napis: 'Przeglądy i terminy', ikona: 'kalendarz', jest: admin },
    { id: 'dostep', grupa: 'Serwer', napis: 'Dostęp z telefonów', ikona: 'telefon', jest: admin },
    { id: 'kopie', grupa: 'Serwer', napis: 'Kopie i dane', ikona: 'dane', jest: admin },
    { id: 'polaczenia', grupa: 'Serwer', napis: 'Połączenia GK', ikona: 'odswiez', jest: admin },
    { id: 'poczta', grupa: 'Serwer', napis: 'Poczta', ikona: 'poczta', jest: admin },
  ].filter(c => c.jest);
}

/* Stare wejścia do osobnych ekranów → część Ustawień (pokazEkran w app.js). null = nie przekierowujemy (ekran sam odmówi). */
function czescZEkranu(nazwa, param) {
  if (nazwa === 'konta') return jestAdministratorem() ? 'konta' : null;
  if (nazwa === 'ustawienia') return jestAdministratorem() ? (CZESC_SEKCJI[(param || {}).sekcja] || (param || {}).czesc || 'firma') : null;
  if (nazwa === 'kierowcy') return jestBiuro() ? (jestAdministratorem() ? 'konta' : 'kierowcy') : null;
  if (nazwa === 'zaproszenie') return jestBiuro() ? 'zaproszenie' : null;
  return null;
}

/* Wstęgi alarmów nad Ustawieniami (recenzja 10.12, R1): zawsze ze ŚWIEŻEJ odpowiedzi /api/ustawienia — nie z kopii z chwili
   logowania (po „Zrób kopię teraz” „brak kopii” ma zniknąć, a alarm, który przyszedł w ciągu dnia, ma się pokazać bez przelogowania).
   Woła ją EKRANY.ustawienia (części Serwera i Firmy) i — dla pozostałych części administratora — osobne zapytanie w tle. */
function odswiezAlarmyUstawien(alarmy) {
  if (stan.ustawienia) stan.ustawienia.alarmy_systemu = alarmy || [];
  const el = document.querySelector('.ustawienia-ekran .ustawienia-alarmy');
  if (!el) return;
  el.innerHTML = wstegiAlarmow(alarmy, stan.ustawieniaCzesc);
  podepnijWstegiAlarmow(el);
}

/* Niezapisane zmiany (recenzja 10.12, R2): części z „Zapisz” (Firma, Przeglądy, Serwer) i Moje konto (Zmień hasło). Dawniej był
   jeden ekran z jednym „Zapisz”, więc ktoś wpisze telefon w „Firma” i kliknie „Poczta”, myśląc, że zapisze na końcu. Flagę stawia
   pierwsze wpisanie przez człowieka (zdarzenia input/change — wartości wstawione przez program ich nie wywołują); zeruje ją każde
   narysowanie części (także po udanym zapisie). Przed przejściem do innej części — okno „Odrzuć / Zostań”. */
const CZESCI_Z_ZAPISEM = ['konto', 'firma', 'przeglady', 'dostep', 'kopie', 'polaczenia', 'poczta'];
async function moznaOpuscicCzesc() {
  // Moje konto: formularz hasła zwinięty (Anuluj albo udana zmiana czyści pola) = nic niezapisanego.
  if (stan.ustawieniaCzesc === 'konto' && document.querySelector('#zmiana-hasla.ukryty')) stan._ustawieniaZmiany = false;
  if (!stan._ustawieniaZmiany) return true;
  const c = czesciUstawien().find(x => x.id === stan.ustawieniaCzesc);
  const odrzuc = await potwierdz('Masz niezapisane zmiany',
    `W części „${c ? c.napis : 'Ustawienia'}” są zmiany bez „Zapisz”. Odrzucić je i przejść dalej?`,
    { tak: 'Odrzuć', nie: 'Zostań' });
  if (odrzuc) stan._ustawieniaZmiany = false;
  return odrzuc;
}

/* Okno poszerzone z telefonu do komputera (albo odwrotnie) na ekranie Ustawień: układ (lista / pigułki + treść) liczy się przy
   rysowaniu, więc przy przejściu przez 820 px rysujemy jeszcze raz — inaczej na szerokim ekranie zostawała pusta treść. */
let _progUstawien = null;
function pilnujSzerokosciUstawien() {
  if (_progUstawien || typeof window.matchMedia !== 'function') return;
  _progUstawien = window.matchMedia('(min-width:821px)');
  const zmiana = () => {
    if (stan.ekran !== 'administracja') return;
    const lista = !!document.querySelector('.ustawienia-ekran.na-liscie');
    if (lista && naKomputerze()) pokazEkran('administracja', { czesc: stan.ustawieniaCzesc });
  };
  if (_progUstawien.addEventListener) _progUstawien.addEventListener('change', zmiana);
  else if (_progUstawien.addListener) _progUstawien.addListener(zmiana);
}

/* Dawne zakładki Administracji ({ zakladka } z linków i testów) → części. */
const DAWNE_ZAKLADKI = { konta: 'konta', kody: 'konto', ustawienia: 'firma', dane: 'konta', role: 'konta' };

EKRANY.administracja = {
  tytul: 'Ustawienia',

  async rysuj(pole, param) {
    param = param || {};
    const czesci = czesciUstawien();
    const zwykle = czesci.filter(c => !c.drzwi);
    const znana = id => zwykle.some(c => c.id === id);
    // Część: wprost (czesc), pierwsza z grupy (grupa, np. z testu albo linku), dawna zakładka, ostatnio oglądana, pierwsza.
    // „Moje uprawnienia” biura mieszkają w Moje konto (D3) — stare wejścia do „role” prowadzą tam.
    const doKonta = k => (k === 'role' && !jestAdministratorem() ? 'konto' : null);
    let wybrana = doKonta(param.czesc) || param.czesc;
    if (!znana(wybrana) && param.grupa) wybrana = (zwykle.find(c => c.grupa === GRUPA_Z_KODU[param.grupa]) || {}).id;
    if (!znana(wybrana) && param.zakladka) wybrana = doKonta(param.zakladka) || DAWNE_ZAKLADKI[param.zakladka];
    const wprost = znana(wybrana);
    if (!wprost) wybrana = znana(stan.ustawieniaCzesc) ? stan.ustawieniaCzesc : zwykle[0].id;
    stan.ustawieniaCzesc = wybrana;
    // Telefon: wejście z menu (bez wskazanej części) zaczyna się listą; jedna część (kierowca) — od razu ona.
    const zLista = zwykle.length > 1;
    const naLiscie = zLista && !wprost && !naKomputerze();
    const biezaca = zwykle.find(c => c.id === wybrana);

    const chip = c => `<button type="button" class="chip ${c.id === wybrana ? 'wybrany' : ''}" data-czesc="${c.id}"
        ${c.drzwi ? 'aria-haspopup="dialog"' : `aria-pressed="${c.id === wybrana}"`}>${ikonka(c.ikona)}${escHtml(c.napis)}</button>`;
    // Pozycja listy (telefon) jak w GK Strefa Płyt: ikona, napis do lewej, „›” na prawym brzegu (17.12).
    const przycisk = c => `<button type="button" class="ustawienia-pozycja" data-czesc="${c.id}">${ikonka(c.ikona)}<span>${
      escHtml(c.napis)}</span>${ikonka('szewron-prawo')}</button>`;
    const wGrupach = (rysuj, naglowek) => GRUPY_USTAWIEN.map(g => {
      const w = czesci.filter(c => c.grupa === g);
      // Grupa z jedną częścią o tej samej nazwie (Moje konto) — bez nagłówka, żeby nie pisać dwa razy tego samego.
      return w.length ? naglowek(w.length === 1 && w[0].napis === g ? '' : g, w.map(rysuj).join('')) : '';
    }).join('');
    const admin = jestAdministratorem();
    // Pierwszy obraz z kopii (bez mrugania), zaraz potem świeże alarmy z serwera (odswiezAlarmyUstawien).
    const alarmy = admin ? wstegiAlarmow((stan.ustawienia || {}).alarmy_systemu, wybrana) : '';
    stan._ustawieniaZmiany = false;
    pilnujSzerokosciUstawien();

    pole.innerHTML = `<div class="ustawienia-ekran${zLista ? ' z-lista' : ''}${naLiscie ? ' na-liscie' : ''}">
        ${admin ? `<div class="ustawienia-alarmy">${alarmy}</div>` : ''}
        ${zLista ? `<nav class="ustawienia-chipy" aria-label="Ustawienia">${wGrupach(chip, (g, html) =>
          `<div class="ustawienia-grupa">${g ? `<span class="ustawienia-grupa-nazwa">${escHtml(g)}</span>` : ''}${html}</div>`)}</nav>
        <div class="ustawienia-lista">${wGrupach(przycisk, (g, html) => `${g ? `<h3 class="ustawienia-grupa-nazwa">${escHtml(g)}</h3>` : ''}${html}`)}</div>
        <div class="ustawienia-powrot"><button type="button" id="ustawienia-wstecz">${ikonka('szewron-lewo')}Ustawienia</button>
          <b>${escHtml(biezaca.napis)}</b></div>` : ''}
        <div id="ustawienia-tresc">${naLiscie ? '' : '<div class="pusto">Wczytuję…</div>'}</div>
      </div>`;
    podepnijWstegiAlarmow(pole);
    pole.querySelectorAll('[data-czesc]').forEach(b => {
      b.onclick = async () => {
        const c = czesci.find(x => x.id === b.dataset.czesc);
        if (c && c.drzwi) {     // drzwi: okno nad Ustawieniami, bez zmiany części — „Zamknij” zostawia ten sam widok
          otworzRole(null).catch(e => komunikat(poLudzku(e), 'blad'));
          return;
        }
        if (b.dataset.czesc === wybrana && !naLiscie) return;
        if (!await moznaOpuscicCzesc()) return;
        pokazEkran('administracja', { czesc: b.dataset.czesc });
      };
    });
    const wstecz = pole.querySelector('#ustawienia-wstecz');
    if (wstecz) wstecz.onclick = async () => { if (await moznaOpuscicCzesc()) pokazEkran('administracja'); };
    if (naLiscie) return;

    const tresc = pole.querySelector('#ustawienia-tresc');
    if (CZESCI_Z_ZAPISEM.includes(wybrana)) {
      const zmieniono = e => {
        const t = e.target;
        if (!t || !t.matches || !t.matches('input, select, textarea') || ['search', 'file'].includes(t.type)) return;
        stan._ustawieniaZmiany = true;
      };
      tresc.addEventListener('input', zmieniono);
      tresc.addEventListener('change', zmieniono);
    }
    // Części bez EKRANY.ustawienia (Moje konto, Pracownicy, Zaproś…) nie pytają /api/ustawienia same — alarmy w tle.
    if (admin && !CZESCI_SERWERA.includes(wybrana)) {
      API.get('/api/ustawienia').then(u => odswiezAlarmyUstawien(u && u.alarmy_systemu)).catch(() => {});
    }
    if (wybrana === 'konto') sekcjaMojegoKonta(tresc);
    else if (wybrana === 'konta') await EKRANY.konta.rysuj(tresc, param);
    else if (wybrana === 'kierowcy') await EKRANY.kierowcy.rysuj(tresc, param);
    else if (wybrana === 'zaproszenie') await EKRANY.zaproszenie.rysuj(tresc, param);
    else {
      // Cel z alarmu („Pokaż w Ustawieniach”) przewija raz: odświeżenie po zapisie (te same parametry ekranu) już nie przewija.
      const sekcja = param.sekcja;
      delete param.sekcja;
      await EKRANY.ustawienia.rysuj(tresc, Object.assign({}, param, { czesc: wybrana, sekcja }));
    }
  },
};

/* ------------------------------------------------------ Czyszczenie (przycisk na ekranie Usterki)

   Decyzja właściciela 2026-11-27 (P12, jak Panel Zarządczy GK 26.11 i Panel Zarządczy SP 27.11): bez zakładki „Dane i czyszczenie”
   w Administracji — ta sama funkcja (POST /api/czyszczenie, okno wyboru, pełna kopia bazy) otwiera się przyciskiem „Czyszczenie”
   na górze ekranu Usterki. Widzi go tylko administrator (ten sam, który widział zakładkę; serwer: próg „admin”, bez zmian).
   Zakładka miała tylko tę jedną kartę — opis skutków jest teraz na górze okna. */
function przyciskCzyszczenia() {
  return jestAdministratorem()
    ? `<button type="button" id="u-czyszczenie" title="Usuń wybrane usterki i wpisy historii przeglądów na stałe (tylko administrator)">${ikonka('czyszczenie')}Czyszczenie</button>`
    : '';
}

function podepnijCzyszczenie(pole) {
  const b = pole.querySelector('#u-czyszczenie');
  if (!b) return;
  b.onclick = async () => {
    const w = await sprobuj(() => API.post('/api/czyszczenie', { lista: true }));
    if (w) oknoCzyszczenia(w);
  };
}

const OPIS_CZYSZCZENIA = `<p class="male slaby" style="margin-top:0">Usuwa wybrane <b>usterki</b> i <b>wpisy historii przeglądów</b>
    <b>na stałe</b> — razem z ich zdjęciami. Aut i terminów to czyszczenie nie rusza.</p>
  <ul class="male slaby" style="margin:6px 0 12px;padding-left:20px">
    <li>Przed usunięciem program robi pełną kopię bazy w folderze <code>kopie/</code> i trzyma ją 30 dni.</li>
    <li>Kopia bazy obejmuje dane, <b>nie pliki zdjęć</b> — zdjęcia znikają też z archiwów zip w <code>kopie/</code>
      i z kopii poza komputerem (jeśli jest ustawiona) i <b>nie da się ich odzyskać</b>.</li>
  </ul>`;

function oknoCzyszczenia(dane) {
  const usterki = dane.usterki || [], przeglady = dane.przeglady || [], ucieto = dane.ucieto || {};
  const zdjecia = n => (n ? ` · ${n} ${odmiana(n, 'zdjęcie', 'zdjęcia', 'zdjęć')}` : '');
  const skrot = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };
  const wierszUsterki = u => `<label class="plaska" style="display:flex;gap:8px;align-items:flex-start;padding:4px 0">
      <input type="checkbox" data-usterka="${u.id}" data-otwarta="${u.status === 'zamknieta' ? '0' : '1'}"
             data-zdjec="${Number(u.ile_zdjec) || 0}">
      <span>${escHtml(dzienNaEkranie(u.utworzono))} · <b>${escHtml(u.rejestracja)}</b> · ${escHtml(skrot(u.opis, 80))}
      <span class="slaby">· ${escHtml(opisKodu(OPIS_WAGI, u.waga))} · ${u.status === 'zamknieta'
        ? 'zamknięta' : `<b>${escHtml(opisKodu(OPIS_USTERKI, u.status))}</b>`}${zdjecia(u.ile_zdjec)}</span></span></label>`;
  const wierszPrzegladu = p => `<label class="plaska" style="display:flex;gap:8px;align-items:flex-start;padding:4px 0">
      <input type="checkbox" data-przeglad="${p.id}" data-zdjec="${Number(p.ile_zdjec) || 0}">
      <span>${escHtml(miesiacSlownie(p.okres))} · <b>${escHtml(p.rejestracja)}</b>
      <span class="slaby">· ${escHtml(p.kierowca_imie || 'bez kierowcy')} · ${p.status === 'zalegly'
        ? 'zaległy (nikt nie oddał)' : 'zatwierdzony'}${zdjecia(p.ile_zdjec)}</span></span></label>`;
  const sekcja = (id, tytul, lista, wiersz, uciete, opis) => `<h3 style="margin:14px 0 4px">${tytul} (${lista.length})</h3>
      <p class="male slaby" style="margin:0 0 4px">${opis}</p>
      ${lista.length ? `<label class="plaska"><input type="checkbox" data-wszystkie="${id}">
          <b>Zaznacz wszystkie (${lista.length})</b></label>
        <div style="max-height:30vh;overflow:auto">${lista.map(wiersz).join('')}</div>
        ${uciete ? '<p class="male slaby">Pokazuję 500 najnowszych.</p>' : ''}`
        : '<p class="slaby">Nic do wyboru.</p>'}`;

  okno({
    tytul: 'Czyszczenie danych',
    szerokie: true,
    tresc: OPIS_CZYSZCZENIA + ((usterki.length || przeglady.length)
      ? sekcja('usterki', 'Usterki', usterki, wierszUsterki, ucieto.usterki,
               'Zamknięte i otwarte. Usterki, które nie są zamknięte, program pyta o osobno.')
        + sekcja('przeglady', 'Historia przeglądów', przeglady, wierszPrzegladu, ucieto.przeglady,
                 'Zatwierdzone i zaległe. Najnowszy wpis każdego auta zostaje — od niego program liczy cykl przeglądów.')
      : '<p class="slaby">Nie ma pozycji do wyboru.</p>'),
    przyciski: [
      { napis: 'Zamknij', klik: z => z() },
      ...((usterki.length || przeglady.length) ? [{ napis: 'Usuń zaznaczone', klasa: 'glowny niszczacy', klik: async z => {
        const pole = document.getElementById('okno-tresc');
        const zaznaczone = selektor => [...pole.querySelectorAll(selektor)];
        const ustIds = zaznaczone('[data-usterka]:checked').map(x => Number(x.dataset.usterka));
        const przIds = zaznaczone('[data-przeglad]:checked').map(x => Number(x.dataset.przeglad));
        if (!ustIds.length && !przIds.length) { komunikat('Zaznacz pozycje do usunięcia', 'blad'); return; }
        const zdj = zaznaczone('[data-usterka]:checked, [data-przeglad]:checked').reduce((s, x) => s + Number(x.dataset.zdjec || 0), 0);
        const otwarte = zaznaczone('[data-usterka]:checked').filter(x => x.dataset.otwarta === '1').length;
        const co = [ustIds.length ? `${ustIds.length} ${odmiana(ustIds.length, 'usterka', 'usterki', 'usterek')}` : '',
                    przIds.length ? `${przIds.length} ${odmiana(przIds.length, 'wpis historii przeglądów', 'wpisy historii przeglądów', 'wpisów historii przeglądów')}` : '']
          .filter(Boolean).join(' i ');
        if (!await potwierdz('Usunąć zaznaczone pozycje?',
          `${co} zniknie na stałe${zdj ? `, razem z ${zdj} ${odmiana(zdj, 'zdjęciem', 'zdjęciami', 'zdjęciami')}` : ''}. `
          + (zdj ? 'Zdjęcia znikną też z archiwów w folderze kopie/ i z kopii poza komputerem, a kopia bazy ich nie zawiera — '
                   + 'nie da się ich odzyskać. ' : '')
          + 'Program najpierw robi pełną kopię bazy (leży w folderze kopie/ przez 30 dni).', { tak: 'Usuń', groznie: true })) return;
        if (otwarte && !await potwierdz('Wśród nich są niezamknięte usterki',
          `${otwarte} ${odmiana(otwarte, 'zaznaczona usterka nie jest zamknięta', 'zaznaczone usterki nie są zamknięte', 'zaznaczonych usterek nie jest zamkniętych')} — `
          + 'nikt jej jeszcze nie naprawił albo auto stoi w warsztacie. Usunąć je mimo to?',
          { tak: 'Tak, usuń też otwarte', nie: 'Wróć', groznie: true })) return;
        const w = await sprobuj(() => API.post('/api/czyszczenie',
          { usterki: ustIds, przeglady: przIds, potwierdz: true, takze_otwarte: otwarte > 0 }));
        if (w) {
          z();
          komunikat(`Usunięto: ${w.usterki} ${odmiana(w.usterki, 'usterka', 'usterki', 'usterek')}, `
            + `${w.przeglady} ${odmiana(w.przeglady, 'wpis historii', 'wpisy historii', 'wpisów historii')}. Kopia bazy: ${w.kopia}`
            + (w.archiwa === 'czeka' ? ' Kopia poza komputerem zostanie oczyszczona, gdy folder będzie dostępny.' : ''), 'ok');
          odswiezEkran();
        }
      } }] : []),
    ],
    poOtwarciu: pole => {
      // „Usuń zaznaczone (N)” — licznik przy przycisku rośnie z każdym zaznaczeniem (STYL-GK §8).
      const licznik = () => {
        const n = pole.querySelectorAll('[data-usterka]:checked, [data-przeglad]:checked').length;
        const przycisk = document.querySelector('#okno-stopka button.niszczacy');
        if (przycisk) {
          przycisk.textContent = n ? `Usuń zaznaczone (${n})` : 'Usuń zaznaczone';
          // Nocna kontrola 28.11: bez zaznaczenia czerwony przycisk wyglądał na gotowy do kliknięcia (ciemny motyw) — wyszarzony.
          przycisk.disabled = !n;
        }
      };
      pole.querySelectorAll('[data-usterka],[data-przeglad]').forEach(x => { x.onchange = licznik; });
      pole.querySelectorAll('[data-wszystkie]').forEach(wszystkie => {
        const atrybut = wszystkie.dataset.wszystkie === 'usterki' ? '[data-usterka]' : '[data-przeglad]';
        wszystkie.onchange = () => {
          pole.querySelectorAll(atrybut).forEach(x => { x.checked = wszystkie.checked; });
          licznik();
        };
      });
      licznik();
    },
  });
}


/* ------------------------------------------------------ Role i uprawnienia (P14, 2026-11-27; wydanie 6 — 18.12.2026)

   Wzór: web/role.js w GK Strefa Płyt. Tylko odczyt; niczego nie zmienia. Tabela przychodzi z GET /api/role (flotex.py → a_role):
   od wydania 6 (właściciel 17.12: „Role — kto ma do czego dostęp”) z JEDNEGO źródła w hubie (role-macierz.json), a gdy hub milczy —
   z tabela_rol() tego programu. Obie są LICZONE z progów ról przy adresach programu (TRASY_API), nie wpisane drugi raz.
   Komórka to plakietka (kształt .plakietka): „Tak”, „Nie” albo ograniczenie słowami („Tylko własne”, „Tylko konta kierowców”).
   Nazwa roli w nagłówku to przycisk: klik pokazuje nad tabelą opis roli — kto to, co robi i w których aplikacjach GK pracuje.
   Otwiera się z Ustawienia → Ludzie → „Role i uprawnienia” (administrator, pełna tabela) i z Ustawienia → Moje konto → „Moje
   uprawnienia” (biuro i od 18.12 kierowca — tylko swoja kolumna, odcina serwer). Telefon: tabela przewija się w poziomie, kolumna
   „Funkcja” stoi. Menedżer widzi przy Administratorze Floty „Menedżer to Ty” (te same uprawnienia, inna nazwa konta). */
// [ikona, słowo, opis dla czytnika]; „Nie” bez ikony.
const ZNAKI_ROLI = { tak: ['haczyk', 'Tak', 'Wolno'], czesc: ['pol-kola', 'Częściowo', 'Wolno w ograniczonym zakresie'], nie: ['', 'Nie', 'Nie wolno'] };

function plakietkaRoli(stanKomorki, uwaga) {
  const [ik, slowo] = ZNAKI_ROLI[stanKomorki] || ZNAKI_ROLI.nie;
  const napis = stanKomorki === 'czesc' && uwaga ? uwaga.charAt(0).toUpperCase() + uwaga.slice(1) : slowo;
  return `<span class="plakietka rola-plak rola-plak-${escHtml(stanKomorki in ZNAKI_ROLI ? stanKomorki : 'nie')}">${ik ? ikonka(ik, 18) : ''}${escHtml(napis)}</span>`;
}

// Opis roli (nad tabelą po kliknięciu nazwy i w „Moje uprawnienia”): kto to i co robi, niżej aplikacje GK (z huba; bez huba — nic).
function opisRoliHtml(r, toTyHtml) {
  const apl = (r.aplikacje || []).filter(Boolean);
  return `<p class="role-moja">${escHtml(r.nazwa)}${toTyHtml || ''}<span class="slaby">${escHtml(r.opis)}</span></p>
    ${apl.length ? `<p class="role-aplikacje male">${ikonka('telefon')}Aplikacje: ${escHtml(apl.join(', '))}</p>` : ''}`;
}

async function otworzRole(wroc) {
  const d = await API.get('/api/role');
  const moja = d.moja_rola || (stan.uz && stan.uz.rola) || '';
  const mojaEtykieta = d.moja_etykieta || (stan.uz && stan.uz.etykieta_roli) || '';
  const toTy = r => (mojaEtykieta && mojaEtykieta !== r.nazwa ? `${escHtml(mojaEtykieta)} to Ty` : 'to Ty');
  const znacznikTy = r => (r.kod === moja ? ` <span class="plakietka p-zatwierdzony">${toTy(r)}</span>` : '');
  const wTytule = r => `${escHtml(r.nazwa)}${znacznikTy(r)}`;
  const komorka = (w, r) => {
    const stanK = w.komorki[r.kod] || 'nie';
    const uwaga = (w.uwagi || {})[r.kod];
    const opis = uwaga ? `${(ZNAKI_ROLI[stanK] || ZNAKI_ROLI.nie)[2]}: ${uwaga}` : (ZNAKI_ROLI[stanK] || ZNAKI_ROLI.nie)[2];
    return `<td class="rola-${escHtml(stanK)}${r.kod === moja ? ' moja-rola' : ''}" title="${escHtml(opis)}"
      aria-label="${escHtml(r.nazwa)}: ${escHtml(opis)}">${plakietkaRoli(stanK, uwaga)}</td>`;
  };
  // Właściciel 2026-12-09: pracownik widzi tylko SWOJE uprawnienia — serwer odcina cudze role (tylko_moja), a okno nazywa się
  // „Moje uprawnienia”. Administrator i Menedżer widzą całą tabelę. Czytelność: tabela na wierzchu, „Kto jest kim” i „Zasady” zwinięte.
  const sama = !!d.tylko_moja && d.role.length === 1;
  const naglowek = r => (sama ? 'Ty'
    : `<button type="button" class="rola-przycisk" data-opis-roli="${escHtml(r.kod)}" aria-controls="role-opis-wybranej" aria-expanded="false"
        title="Kto to i co robi">${escHtml(r.nazwa)}<span class="ik ik-po">${GKIkony.html('info', 16)}</span></button>`);
  const tabela = d.grupy.map(g => `<tbody><tr class="role-grupa"><th colspan="${d.role.length + 1}" scope="colgroup">${escHtml(g.nazwa)}</th></tr>
      ${g.wiersze.map(w => `<tr><th scope="row">${escHtml(w.nazwa)}</th>${d.role.map(r => komorka(w, r)).join('')}</tr>`).join('')}</tbody>`).join('');
  okno({
    tytul: sama ? 'Moje uprawnienia' : 'Role i uprawnienia',
    szerokie: !sama,
    tresc: `
      ${sama ? opisRoliHtml(d.role[0], znacznikTy(d.role[0])) : '<div class="role-opis-wybranej" id="role-opis-wybranej" aria-live="polite" hidden></div>'}
      <p class="slaby male role-legenda"><span class="plakietka rola-plak rola-plak-tak">${ikonka('haczyk', 18)}Tak</span> wolno · <span class="plakietka rola-plak rola-plak-czesc">${ikonka('pol-kola', 18)}Częściowo</span> ograniczenie napisane w komórce · ${plakietkaRoli('nie')} nie wolno${sama ? '' : ' · nazwa roli — kto to i co robi'}</p>
      <div class="tabela-przewijana role-tabela-opak"><table class="role-tabela${sama ? ' sama' : ''}">
        <thead><tr><th scope="col">Funkcja</th>${d.role.map(r => `<th scope="col" class="${r.kod === moja ? 'moja-rola' : ''}">${naglowek(r)}</th>`).join('')}</tr></thead>
        ${tabela}
      </table></div>
      ${sama ? '' : `<details class="role-zwin role-opisy"><summary>Kto jest kim (${d.role.length})</summary><dl>${d.role.map(r => `<dt class="${r.kod === moja ? 'moja-rola' : ''}">${wTytule(r)}</dt><dd>${escHtml(r.opis)}${(r.aplikacje || []).length ? `<span class="role-aplikacje-krotko"> Aplikacje: ${escHtml(r.aplikacje.join(', '))}.</span>` : ''}</dd>`).join('')}</dl></details>`}
      <details class="role-zwin role-zasady"><summary>Zasady (${d.zasady.length})</summary><ol>${d.zasady.map(z => `<li>${escHtml(z)}</li>`).join('')}</ol></details>
      <p class="slaby male">To podgląd reguł, które i tak egzekwuje serwer — tu niczego nie zmienisz.</p>`,
    // Klik w nazwę roli: opis nad tabelą; drugi klik w tę samą — chowa.
    poOtwarciu: pole => {
      const opis = pole.querySelector('#role-opis-wybranej');
      if (!opis) return;
      pole.addEventListener('click', ev => {
        const b = ev.target.closest('[data-opis-roli]');
        if (!b) return;
        const r = d.role.find(x => x.kod === b.dataset.opisRoli);
        const juz = b.getAttribute('aria-expanded') === 'true';
        for (const x of pole.querySelectorAll('[data-opis-roli]')) x.setAttribute('aria-expanded', 'false');
        opis.hidden = juz || !r;
        if (juz || !r) return;
        b.setAttribute('aria-expanded', 'true');
        opis.innerHTML = opisRoliHtml(r, znacznikTy(r));
      });
    },
    przyciski: wroc
      ? [{ napis: 'Wróć', klik: z => { z(); wroc(); } }, { napis: 'Zamknij', klik: z => z() }]
      : [{ napis: 'Zamknij', klik: z => z() }],
  });
}
