/* Konta pracowników — ekran administratora.

   Zasady, których broni serwer (ostatni administrator, minimalna długość
   hasła, hasło wymagane przy awansie), pokazujemy człowiekowi ZANIM kliknie.
   Komunikat błędu po naciśnięciu „Zapisz" jest gorszą wersją tej samej
   informacji: wtedy trzeba się cofać i zgadywać, co było nie tak.            */

const OPIS_ROLI = {
  kierowca: 'kierowca — widzi tylko swoje auto, oddaje przeglądy i zgłasza usterki',
  biuro: 'biuro — cała flota: auta, terminy, przeglądy, usterki',
  admin: 'administrator — to co biuro, plus konta i Ustawienia',
};
// Od 2026-11-26 (logowanie bez PIN-ów) nowe hasło każdego konta — także kierowcy — ma min. 8 znaków
// (dawniej kierowca: PIN 4 cyfry). Już nadane krótkie hasła kierowców działają dalej.
const MIN_HASLA = 8;

/* Konto kierowcy z GK Trasy (GK Transport) — tylko do obejrzenia. Imię, login,
   hasło i aktywność przychodzą z GK Trasy co kilka minut, więc pole do edycji
   byłoby kłamstwem: zmiana wróciłaby do starej przy najbliższej wymianie,
   a serwer i tak odpowiada na nią odmową. Auto przypisuje się dalej tutaj,
   na karcie auta — to jest sprawa floty, nie planu dnia.                 */
/* Konto z Panelu Zarządczego GK (GK-KONTA.md) — jedna osoba, jedno konto we
   wszystkich aplikacjach GK. Zakłada się je i zmienia w Panelu → Ustawienia → Pracownicy;
   tutaj tylko oglądamy. Hasło osoba zmienia sama w „Moje konto” (idzie do Panelu),
   auto przypisuje się dalej tutaj, na karcie auta.                          */
function oknoKontaZPanelu(u) {
  okno({
    tytul: 'Konto ' + u.imie,
    tresc: `
      <div class="wstega info">Konto prowadzi <b>Panel Zarządczy GK</b> — imię i nazwisko,
        rolę, telefon i wyłączenie zmieniasz w Panelu → <b>Ustawienia → Pracownicy</b>${jestAdministratorem()
          ? '' : ' (albo prosisz o to administratora)'}. Hasło osoba
        zmienia sama w Ustawieniach → Moje konto. Auto przypisujesz tutaj: Flota → karta auta →
        <b>Kierowca</b>.${stan.zespolGk ? `<br>Ta osoba ma też role spoza GK Floty
        (albo jest administratorem), więc jej konta nie zmienisz tutaj.` : ''}</div>
      <div class="dwie-kolumny">
        <label class="pole">Imię i nazwisko
          <input value="${escHtml(u.imie)}" disabled></label>
        <label class="pole">Login
          <input value="${escHtml(u.login)}" disabled></label>
        <label class="pole">Telefon
          <input value="${escHtml(u.telefon || '')}" disabled></label>
        <label class="pole">Rola
          <input value="${escHtml(etykietaRoli(u))}" disabled></label>
      </div>
      <p class="slaby male">Konto ${u.aktywny ? 'czynne' : 'wyłączone'}${u.pojazdy
        ? ` · auta: <b>${escHtml(u.pojazdy)}</b>` : ' · bez przypisanego auta'}.</p>`,
    przyciski: [{ napis: 'Zamknij', klik: z => z() }],
  });
}

function oknoKontaZTrasexu(u) {
  okno({
    tytul: 'Konto ' + u.imie,
    tresc: `
      <div class="wstega info">Konto prowadzi <b>Panel Zarządczy SP</b> — imię, login, hasło
        i wyłączenie konta zmieniasz tam. Auto przypisujesz tutaj:
        Flota → karta auta → <b>Kierowca</b>.</div>
      <div class="dwie-kolumny">
        <label class="pole">Imię i nazwisko
          <input value="${escHtml(u.imie)}" disabled></label>
        <label class="pole">Login
          <input value="${escHtml(u.login)}" disabled></label>
        <label class="pole">Telefon
          <input value="${escHtml(u.telefon || '')}" disabled></label>
        <label class="pole">Rola
          <input value="${escHtml(etykietaRoli(u))}" disabled></label>
      </div>
      <p class="slaby male">Konto ${u.aktywny ? 'czynne' : 'wyłączone'}${u.pojazdy
        ? ` · auta: <b>${escHtml(u.pojazdy)}</b>` : ' · bez przypisanego auta'}.</p>`,
    przyciski: [{ napis: 'Zamknij', klik: z => z() }],
  });
}

EKRANY.konta = {
  tytul: 'Konta',
  tylkoAdministrator: true,

  async rysuj(pole) {
    // Ustawienia świeżo, nie ze słowników z chwili logowania: połączenie
    // z Panelem włącza się w tej samej sesji, a od niego zależy, czy konta
    // da się tu zmieniać.
    const [lista, ustawienia, blokady] = await Promise.all([
      sprobuj(() => API.get('/api/uzytkownicy')),
      API.get('/api/ustawienia').catch(() => stan.ustawienia || {}),
      // Blokady z internetu to dodatek: gdy nie przyjdą, lista kont ma się
      // i tak narysować.
      API.get('/api/blokady').catch(() => null),
    ]);
    stan.kontaZPanelu = !!(ustawienia && ustawienia.konta_z_huba);
    // D49 (GK-KONTA.md §3.5): administrator GK Floty z kontem z Panelu zakłada tu
    // konta biura i kierowców — zapis idzie do Panelu. Serwer mówi, czy TEN
    // zalogowany może (konto z Panelu, rola admin, działające połączenie) i czemu nie.
    const zespol = (stan.kontaZPanelu && ustawienia.konta_gk && ustawienia.konta_gk.zespol) || {};
    stan.zespolGk = !!zespol.mozna;
    const konta = lista || [];
    const czynnych = konta.filter(u => u.aktywny);
    const adminow = czynnych.filter(u => u.rola === 'admin').length;
    // Przy kontach z Panelu tutaj zakłada się już tylko awaryjnego administratora —
    // i tylko wtedy, gdy lokalnego nie ma (serwer pilnuje tego samego).
    const lokalnyAdmin = czynnych.some(u => u.rola === 'admin' && !u.zrodlo);
    const nowyUkryty = stan.kontaZPanelu && lokalnyAdmin;

    pole.innerHTML = `
      ${stan.kontaZPanelu ? `<div class="wstega info">Konta zakłada się w <b>Panelu
        Zarządczym GK → Ustawienia → Pracownicy</b> — jedna osoba, jedno konto we wszystkich aplikacjach
        GK. GK Flota pobiera je sama co kilka minut (Ustawienia → Połączenia GK). ${stan.zespolGk
          ? `Konta <b>biura i kierowców</b> zakładasz też tutaj — „+ Dodaj konto” zapisuje
            je w Panelu.` : `Tutaj zostaje tylko awaryjny administrator.${zespol.powod
            ? `<br>${escHtml(zespol.powod)}` : ''}`}</div>` : ''}
      <div class="pasek-narzedzi">
        ${stan.zespolGk ? '<button class="glowny" id="k-zespol">+ Dodaj konto</button>' : ''}
        <button class="${stan.zespolGk ? '' : 'glowny'}${nowyUkryty ? ' ukryty' : ''}" id="k-nowy">${
          stan.kontaZPanelu ? 'Awaryjny administrator' : '+ Nowe konto'}</button>
        <span class="slaby male">${czynnych.length} ${odmiana(czynnych.length,
          'czynne konto', 'czynne konta', 'czynnych kont')} · ${adminow} ${odmiana(adminow,
          'administrator', 'administratorów', 'administratorów')}</span>
      </div>

      ${rysujBlokady(blokady)}

      ${adminow === 1 ? `<div class="wstega info">Jest tylko jeden administrator.
        Program nie pozwoli go wyłączyć ani zdegradować — inaczej firma zostałaby
        bez dostępu do Ustawień i kont.</div>` : ''}

      <div class="karta scisla"><div class="tabela-przewijana"><table class="tabela-osob">
        <thead><tr><th>Kto</th><th>Login</th><th>Rola</th><th>Auta</th>
          <th>Ostatnio</th><th></th></tr></thead>
        <tbody>${konta.map(u => `
          <tr${u.aktywny ? '' : ' class="slaby"'}>
            <td class="kol-kto"><b>${escHtml(u.imie)}</b>${u.aktywny ? ''
              : ' <span class="plakietka">wyłączone</span>'}${u.zrodlo === 'trasex'
              ? ' <span class="plakietka p-wykonany">z Panelu Zarządczego SP</span>' : ''}${u.zrodlo === 'gk'
              ? ' <span class="plakietka p-zatwierdzony">z Panelu</span>' : ''}
              ${u.telefon ? `<br><span class="slaby male">${escHtml(u.telefon)}</span>` : ''}</td>
            <td class="kol-login">${escHtml(u.login)}</td>
            <td class="kol-rola"><span class="plakietka">${escHtml(etykietaRoli(u))}</span></td>
            <td class="kol-auta">${u.pojazdy ? escHtml(u.pojazdy) : '<span class="slaby">—</span>'}</td>
            <td class="kol-ostatnio">${u.ostatnio ? escHtml(polskaData(u.ostatnio))
              : '<span class="slaby">nigdy</span>'}</td>
            <td class="kol-akcja"><button data-konto="${u.id}">${tylkoDoOdczytu(u) && !zmianaPrzezPanel(u)
              ? 'Pokaż' : (ikonka('edytuj') + 'Zmień')}</button></td>
          </tr>`).join('')}
        </tbody></table></div></div>`;

    pole.querySelector('#k-nowy').onclick = () => oknoEdycjiKonta(null, adminow);
    const przyciskZespolu = pole.querySelector('#k-zespol');
    if (przyciskZespolu) przyciskZespolu.onclick = () => oknoKontaZespolu(null);
    podepnijOdblokowanie(pole);
    pole.querySelectorAll('[data-konto]').forEach(b => {
      b.onclick = () => oknoEdycjiKonta(konta.find(u => u.id === Number(b.dataset.konto)),
                                        adminow);
    });
  },
};

/* „Konta kierowców” — ekran BIURA (R13, właściciel 2026-11-09): biuro GK Floty odblokowuje kierowców i zakłada
   ich konta, tak jak biuro GK Trasy. Konto powstaje w Panelu Zarządczym GK (POST /api/panel/osoba); konta biura
   i administratorów oraz ustawienia programu zostają przy administratorze (Administracja). Administrator ma
   te same konta w Ustawienia → Pracownicy, więc w jego menu tego ekranu nie ma.                                  */
EKRANY.kierowcy = {
  tytul: 'Konta kierowców',
  tylkoBiuro: true,

  async rysuj(pole) {
    const [dane, blokady] = await Promise.all([
      sprobuj(() => API.get('/api/konta-kierowcow')),
      API.get('/api/blokady').catch(() => null),
    ]);
    const konta = (dane && dane.konta) || [];
    const zespol = (dane && dane.zespol) || {};
    stan.zespolGk = !!zespol.mozna;
    stan.kontaZPanelu = true;
    const czynnych = konta.filter(u => u.aktywny).length;
    pole.innerHTML = `
      <div class="wstega info">Tu zakładasz konta <b>kierowców</b> i odblokowujesz im logowanie z internetu.
        Konto powstaje w <b>Panelu Zarządczym GK</b> (jedna osoba, jedno konto we wszystkich aplikacjach GK; hasło
        startowe <code>haslo123</code>). Konta biura i administratorów prowadzi administrator.
        ${zespol.mozna ? '' : `<br>${escHtml(zespol.powod || 'Konta kierowców można tu zakładać, gdy GK Flota jest połączona z Panelem.')}`}</div>
      <div class="pasek-narzedzi">
        ${zespol.mozna ? '<button class="glowny" id="kk-nowy">+ Dodaj kierowcę</button>' : ''}
        <span class="slaby male">${czynnych} ${odmiana(czynnych, 'czynny kierowca', 'czynni kierowcy',
          'czynnych kierowców')}</span>
      </div>
      ${rysujBlokady(blokady)}
      <div class="karta scisla"><div class="tabela-przewijana"><table class="tabela-osob">
        <thead><tr><th>Kto</th><th>Login</th><th>Auta</th><th>Ostatnio</th><th></th></tr></thead>
        <tbody>${konta.length ? konta.map(u => `
          <tr${u.aktywny ? '' : ' class="slaby"'}>
            <td class="kol-kto"><b>${escHtml(u.imie)}</b>${u.aktywny ? '' : ' <span class="plakietka">wyłączone</span>'}${u.zrodlo
              === 'trasex' ? ' <span class="plakietka p-wykonany">z Panelu Zarządczego SP</span>' : ''}${u.zrodlo === 'gk'
              ? ' <span class="plakietka p-zatwierdzony">z Panelu</span>' : ''}
              ${u.telefon ? `<br><span class="slaby male">${escHtml(u.telefon)}</span>` : ''}</td>
            <td class="kol-login">${escHtml(u.login)}</td>
            <td class="kol-auta">${u.pojazdy ? escHtml(u.pojazdy) : '<span class="slaby">—</span>'}</td>
            <td class="kol-ostatnio">${u.ostatnio ? escHtml(polskaData(u.ostatnio)) : '<span class="slaby">nigdy</span>'}</td>
            <td class="kol-akcja"><button data-kierowca="${u.id}">${u.mozna_zmienic ? (ikonka('edytuj') + 'Zmień') : 'Pokaż'}</button></td>
          </tr>`).join('') : '<tr><td colspan="5" class="slaby">Nie ma jeszcze kont kierowców.</td></tr>'}
        </tbody></table></div></div>`;
    const nowy = pole.querySelector('#kk-nowy');
    if (nowy) nowy.onclick = () => oknoKontaZespolu(null);
    podepnijOdblokowanie(pole);
    pole.querySelectorAll('[data-kierowca]').forEach(b => {
      b.onclick = () => {
        const u = konta.find(x => x.id === Number(b.dataset.kierowca));
        if (u.mozna_zmienic) return oknoKontaZespolu(u);
        if (u.zrodlo === 'trasex') return oknoKontaZTrasexu(u);
        if (u.zrodlo === 'gk') return oknoKontaZPanelu(u);
        return oknoKontaLokalnegoKierowcy(u);
      };
    });
  },
};

/* Blokada logowania z internetu (przez tunel): 10 złych haseł na jedno konto
   w 15 minut zamyka je z internetu na minutę (od 2026-11-03 nie ma już blokady
   do odblokowania; dawne wpisy serwer ignoruje). Z firmowego wifi konto loguje
   się cały czas. Liczba złych prób w ostatniej godzinie mówi, czy ktoś
   właśnie zgaduje, zanim zablokuje się którekolwiek konto.               */
function rysujBlokady(b) {
  if (!b) return '';
  const konta = b.konta || [];
  const zle = b.zle_proby_godzina || 0;
  if (!konta.length && !zle) return '';
  return `<div class="wstega ${konta.length ? 'uwaga' : 'info'}">
    <b>Logowanie z internetu</b> — złe hasła z internetu w ostatniej godzinie:
    <b>${zle}</b>.
    ${konta.length ? `<br>Zablokowane z internetu (z firmowego wifi wchodzą normalnie):
      <ul>${konta.map(k => `<li><b>${escHtml(k.imie)}</b> — do ${escHtml(String(k.do || '').slice(11, 16))}
        <button data-odblokuj="${k.id}">Odblokuj</button></li>`).join('')}</ul>` : ''}
  </div>`;
}

/* „Odblokuj” przy koncie zablokowanym z internetu — administrator (wszystkie konta) i biuro (R13: tylko kierowcy;
   serwer odmawia reszty). Jedno miejsce dla ekranu Kont i ekranu „Konta kierowców”. */
function podepnijOdblokowanie(pole) {
  pole.querySelectorAll('[data-odblokuj]').forEach(b => {
    b.onclick = async () => {
      if (await sprobuj(() => API.post(`/api/uzytkownicy/${b.dataset.odblokuj}/odblokuj`, {}),
                        'Odblokowane — można się logować także z internetu')) odswiezEkran();
    };
  });
}

/* Konto z GK Trasy zawsze, konto z Panelu — dopóki GK Flota jest z nim połączona
   (po odłączeniu konta z Panelu wracają pod GK Flota i znów da się je zmieniać). */
function tylkoDoOdczytu(u) {
  return u.zrodlo === 'trasex' || (u.zrodlo === 'gk' && !!stan.kontaZPanelu);
}

/* D49: konto z Panelu, które administrator GK Floty zmienia tutaj (przez hub) — wszystkie
   role osoby są w jego zakresie (Biuro, Kierowca). Osoba z rolą spoza zakresu (kierownik,
   biuro GK Trasy, administrator) zostaje przy „Zmień w Panelu → Ustawienia → Pracownicy”. */
function zmianaPrzezPanel(u) {
  return !!u && u.zrodlo === 'gk' && !!stan.kontaZPanelu && !!stan.zespolGk && !!u.edycja_w_programie;
}

/* Nazwa celowo inna niż funkcje konta osoby w app.js (dziś sekcjaMojegoKonta i oknoPersonalizacji; dawniej oknoKonta()):
   funkcje z kilku zwykłych <script> dzielą jedną przestrzeń nazw, a późniejsza deklaracja nadpisuje wcześniejszą. Przy wspólnej
   nazwie dawny przycisk konta w nagłówku otwierał u administratora edytor cudzego konta. */
function oknoEdycjiKonta(u, adminow) {
  const nowy = !u;
  if (!nowy && u.zrodlo === 'trasex') return oknoKontaZTrasexu(u);
  if (!nowy && zmianaPrzezPanel(u)) return oknoKontaZespolu(u);
  if (!nowy && tylkoDoOdczytu(u)) return oknoKontaZPanelu(u);
  const ostatniAdmin = !nowy && u.rola === 'admin' && u.aktywny && adminow === 1;

  okno({
    tytul: nowy ? 'Nowe konto' : 'Konto ' + u.imie,
    tresc: `
      ${ostatniAdmin ? `<div class="wstega uwaga">To jedyny czynny administrator.
        Nie da się go wyłączyć ani zmienić mu roli, dopóki nie powstanie drugi.</div>` : ''}
      <div class="dwie-kolumny">
        <label class="pole">Imię i nazwisko *
          <input id="k-imie" maxlength="80" value="${escHtml(u ? u.imie : '')}"></label>
        <label class="pole">Login ${nowy ? '*' : ''}
          <input id="k-login" maxlength="60" autocapitalize="none"
                 value="${escHtml(u ? u.login : '')}"${nowy ? '' : ' disabled'}></label>
        <label class="pole">Telefon
          <input id="k-telefon" maxlength="40" inputmode="tel"
                 value="${escHtml(u ? u.telefon || '' : '')}"></label>
        <label class="pole">Rola
          <select id="k-rola"${ostatniAdmin ? ' disabled' : ''}>
            ${['kierowca', 'biuro', 'admin'].map(r =>
              `<option value="${r}"${(u ? u.rola : 'kierowca') === r ? ' selected' : ''}>${
                escHtml(NAZWA_ROLI[r] || r)}</option>`).join('')}
          </select></label>
      </div>
      <p class="slaby male" id="k-opis-roli"></p>

      ${nowy ? `<p class="wstega ok" id="k-startowe">Hasło startowe: <b>${HASLO_STARTOWE}</b> — przy pierwszym
          logowaniu osoba ustawi własne hasło.</p>` : `
        <p class="wstega uwaga ukryty" id="k-awans">Konto przechodzi do biura — dostanie hasło startowe
          <b>${HASLO_STARTOWE}</b>; przy logowaniu osoba ustawi własne (co najmniej ${MIN_HASLA} znaków).</p>
        <label class="male"><input type="checkbox" id="k-aktywny"${
        u.aktywny ? ' checked' : ''}${ostatniAdmin ? ' disabled' : ''}> konto czynne</label>
        <p class="slaby male">Wyłączone konto nie zaloguje się i traci wszystkie sesje.
        ${u.pojazdy ? `Auta <b>${escHtml(u.pojazdy)}</b> zostaną wtedy bez opiekuna —
        przypisz je komuś innemu.` : ''}</p>
        <fieldset><legend>Hasło i dostęp</legend>${u.zrodlo === 'gk' ? `
          <p class="slaby male">Hasło tego konta prowadzi Panel Zarządczy GK — hasło startowe ustawia się
            w Panelu → Ustawienia → Pracownicy.</p>` : `
          <p class="slaby male">Hasła nikt tu nie wpisuje — osoba ustawia je sama przy logowaniu.
            Działa od razu, bez „Zapisz”.</p>
          <div class="konto-akcje">
            <button type="button" id="k-haslo">Ustaw hasło startowe</button>
          </div>`}
        </fieldset>`}`,

    poOtwarciu: (tresc) => {
      const rola = tresc.querySelector('#k-rola');
      const opisRoli = tresc.querySelector('#k-opis-roli');
      const awans = tresc.querySelector('#k-awans');
      const odswiez = () => {
        opisRoli.textContent = OPIS_ROLI[rola.value] || '';
        if (awans) awans.classList.toggle('ukryty', !awansDoBiura(u, rola.value));
      };
      rola.onchange = odswiez;
      odswiez();
      // G1 (właściciel 9.12): zamiast pola „Nowe hasło” — hasło startowe od razu, z pytaniem (jak #kz-haslo kont z Panelu).
      const haslo = tresc.querySelector('#k-haslo');
      if (haslo) haslo.onclick = async () => {
        const ja = stan.uz && stan.uz.id === u.id;
        if (!await potwierdz('Ustawić hasło startowe?',
          `${u.imie} dostanie hasło „${HASLO_STARTOWE}”, a wszystkie urządzenia zostaną wylogowane. Przy następnym `
          + `logowaniu osoba ustawi nowe hasło.${ja ? ' To Twoje konto — wylogujesz także siebie.' : ''}`,
          { tak: 'Ustaw' })) return;
        const w = await sprobuj(() => API.post(`/api/uzytkownicy/${u.id}/haslo-startowe`, {}));
        if (!w) return;
        zamknijOkno();
        komunikat(w.komunikat || 'Hasło startowe ustawione', 'ok');
        odswiezEkran();
      };
      tresc.querySelector('#k-imie').focus();
    },

    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: nowy ? 'Załóż konto' : 'Zapisz', klasa: 'glowny', klik: async (zamknij) => {
        const we = id => document.getElementById(id);
        const rola = we('k-rola').value;
        const dane = {
          id: u ? u.id : null,
          imie: we('k-imie').value.trim(),
          login: we('k-login').value.trim(),
          telefon: we('k-telefon').value.trim(),
          rola,
          aktywny: nowy ? 1 : (we('k-aktywny').checked ? 1 : 0),
        };
        // Bez pola „pin”: nowe konto i awans kierowcy do biura dostają na serwerze hasło startowe (G1).
        // Flaga jawna: serwer bez „pin” i bez flagi odpowiada 400 jak dawniej (stara karta nie założy konta po cichu).
        if (nowy || awansDoBiura(u, rola)) dane.haslo_startowe = true;
        if (!dane.imie) { komunikat('Podaj imię i nazwisko', 'blad'); return; }
        if (nowy && !dane.login) { komunikat('Podaj login', 'blad'); return; }
        const w = await sprobuj(() => API.post('/api/uzytkownicy', dane), nowy ? '' : 'Zapisane');
        if (!w) return;
        zamknij();
        odswiezEkran();
        if (nowy) oknoPierwszegoLogowania(dane.login, w.haslo_startowe || HASLO_STARTOWE);
      } },
    ],
  });
}

/* Hasło startowe kont tutejszych — to samo co kont z Panelu (flotex.py HASLO_STARTOWE_GK); serwer podaje je też
   w odpowiedzi (pole haslo_startowe), tu tylko napis w oknie przed zapisem. */
const HASLO_STARTOWE = 'haslo123';

/* Kierowca (albo nowe konto bez roli biura) → biuro/administrator: dawniej okno żądało nowego hasła (krótkie hasło
   kierowcy nie może strzec kartoteki floty). Teraz konto dostaje hasło startowe i osoba ustawia własne (G1). */
function awansDoBiura(u, rola) {
  return !!u && u.rola === 'kierowca' && rola !== 'kierowca';
}

/* G1: po założeniu konta — jasno, czym osoba zaloguje się pierwszy raz (właściciel 9.12). */
function oknoPierwszegoLogowania(login, haslo) {
  okno({
    tytul: 'Konto założone',
    tresc: `<p class="wstega ok">Pierwsze logowanie: <b>${escHtml(login)}</b> + hasło startowe
        <b>${escHtml(haslo)}</b> — osoba od razu ustawi własne hasło.</p>`,
    przyciski: [{ napis: 'Zamknij', klik: z => z() }],
  });
}

/* Konto kierowcy założone w samym GK Flota (przed połączeniem z Panelem) — biuro tylko je ogląda. */
function oknoKontaLokalnegoKierowcy(u) {
  okno({
    tytul: 'Konto ' + u.imie,
    tresc: `
      <div class="wstega info">To konto prowadzi sam <b>GK Flota</b> (nie pochodzi z Panelu Zarządczego GK) — zmienia je
        administrator: Ustawienia → Pracownicy. Auto przypisujesz tutaj: Flota → karta auta → <b>Kierowca</b>.</div>
      <p class="slaby male">${escHtml(u.login)} · konto ${u.aktywny ? 'czynne' : 'wyłączone'}${u.pojazdy
        ? ` · auta: <b>${escHtml(u.pojazdy)}</b>` : ' · bez przypisanego auta'}.</p>`,
    przyciski: [{ napis: 'Zamknij', klik: z => z() }],
  });
}

/* Konto biura albo kierowcy zakładane i zmieniane PRZEZ PANEL (D49, GK-KONTA.md §3.5).
   Zapis idzie do huba (POST /api/panel/osoba), a konto wraca do GK Flota zwykłym
   pobraniem kont — od razu, serwer pobiera je po każdym zapisie. Hasła nikt tu nie
   wpisuje (nikt nie zna niczyjego hasła): nowa osoba dostaje hasło startowe haslo123,
   a „Resetuj hasło” / „Ustaw hasło startowe” działają jak w Panelu. „Resetuj PIN”
   zniknął 2026-11-26 (logowanie bez PIN-ów). Usuwa tylko administrator w Panelu —
   tutaj konto się wyłącza.                                                      */
const ROLE_ZESPOLU = [
  ['flota_biuro', 'Biuro', 'cała flota: auta, terminy, przeglądy, usterki'],
  ['trasy_kierowca', 'Kierowca', 'swoje auto, przeglądy i usterki'],
];

function oknoKontaZespolu(u) {
  const nowy = !u;
  // R13: biuro zaklada i zmienia tylko kierowcow — rola jest jedna, stala, bez pol wyboru (administrator ma oba).
  const tylkoKierowcy = !jestAdministratorem();
  const role = new Set(nowy ? [] : (u.role_zespolu || []));
  okno({
    tytul: nowy ? 'Nowe konto' : 'Konto ' + u.imie,
    tresc: `
      <div class="wstega info">${nowy ? 'Konto powstaje' : 'Konto jest'} w <b>Panelu
        Zarządczym GK</b> — jedno konto we wszystkich aplikacjach GK.</div>
      <div class="dwie-kolumny">
        <label>Imię i nazwisko *
          <input id="kz-imie" maxlength="120" autocomplete="off" placeholder="np. Jan Kowalski"
                 value="${escHtml(u ? u.imie : '')}"></label>
        <label>Telefon
          <input id="kz-telefon" maxlength="30" inputmode="tel" autocomplete="off"
                 value="${escHtml(u ? u.telefon || '' : '')}"></label>
      </div>
      ${tylkoKierowcy ? `<p class="kz-rola-stala"><b>Rola:</b> Kierowca <span class="slaby">— swoje auto,
          przeglądy i usterki; jest też kierowcą w Panelu Zarządczym SP. Konta biura i administratorów prowadzi
          administrator.</span></p>` : `<fieldset class="kz-role"><legend>Rola *</legend>
        ${ROLE_ZESPOLU.map(([kod, nazwa, opis]) => `
          <label class="plaska"><input type="checkbox" data-rola="${kod}"${role.has(kod)
            ? ' checked' : ''}> <span><b>${nazwa}</b> <span class="slaby">— ${opis}</span></span></label>
          ${kod === 'trasy_kierowca' ? '<p class="slaby male kz-podpowiedz">Kierowca jest też '
            + 'kierowcą w Panelu Zarządczym SP.</p>' : ''}`).join('')}
      </fieldset>`}
      ${nowy ? `<p class="wstega ok">Hasło startowe: <b>haslo123</b> — przy pierwszym logowaniu
          osoba ustawi własne hasło.</p>` : `
        <label class="plaska"><input type="checkbox" id="kz-aktywny"${u.aktywny ? ' checked' : ''}>
          Konto aktywne</label>
        <p class="slaby male">Wyłączone konto nie zaloguje się w żadnej aplikacji GK.
          Usuwa administrator w Panelu → Ustawienia → Pracownicy — tu możesz wyłączyć konto.${u.pojazdy
          ? ` Auta <b>${escHtml(u.pojazdy)}</b> zostaną wtedy bez opiekuna.` : ''}</p>
        <fieldset><legend>Hasło i dostęp</legend>
          <p class="slaby male">Hasła nikt tu nie wpisuje — osoba ustawia je sama
            przy logowaniu. Działa od razu, bez „Zapisz”.</p>
          <div class="konto-akcje">
            <button type="button" id="kz-reset" title="Hasło haslo123 — osoba ustawi nowe przy logowaniu">Resetuj hasło</button>
            <button type="button" id="kz-haslo">Ustaw hasło startowe</button>
            <button type="button" id="kz-wyloguj">Wyloguj wszędzie</button>
          </div>
        </fieldset>`}
      <p class="blad-ustawienia" id="kz-blad" role="alert"></p>`,

    poOtwarciu: (tresc) => {
      const blad = tresc.querySelector('#kz-blad');
      // Działania na koncie od razu w Panelu (jak przyciski w Panelu → Ustawienia → Pracownicy).
      const dzialanie = (id, akcja, pytanie, opis, tak) => {
        const b = tresc.querySelector(id);
        if (!b) return;
        b.onclick = async () => {
          if (!await potwierdz(pytanie, opis, { tak })) return;
          const w = await wyslijDoPanelu({ akcja, id: u.id }, blad);
          if (!w) return;
          zamknijOkno();
          komunikat(w.komunikat, 'ok');
          odswiezEkran();
        };
      };
      dzialanie('#kz-reset', 'resetuj_konto', 'Zresetować hasło?',
                `${u ? u.imie : ''} dostanie hasło „haslo123”, wszystkie urządzenia zostaną `
                + 'wylogowane, a blokada logowania w systemie zdjęta. Przy logowaniu ustawi nowe.', 'Resetuj hasło');
      dzialanie('#kz-haslo', 'haslo_startowe', 'Ustawić hasło startowe?',
                `${u ? u.imie : ''} dostanie hasło „haslo123”, a wszystkie `
                + 'urządzenia zostaną wylogowane. Przy następnym logowaniu osoba ustawi nowe hasło.', 'Ustaw');
      dzialanie('#kz-wyloguj', 'wyloguj_wszedzie', 'Wylogować wszędzie?',
                `${u ? u.imie : ''} — osoba zostanie wylogowana we wszystkich aplikacjach GK i na `
                + 'wszystkich urządzeniach. Następne logowanie — hasłem.', 'Wyloguj wszędzie');
      if (nowy) tresc.querySelector('#kz-imie').focus();
    },

    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: nowy ? 'Załóż konto' : 'Zapisz', klasa: 'glowny', klik: async (zamknij) => {
        const blad = document.getElementById('kz-blad');
        const dane = {
          akcja: 'zapisz',
          nazwa: document.getElementById('kz-imie').value.trim(),
          telefon: document.getElementById('kz-telefon').value.trim(),
          role: tylkoKierowcy ? ['trasy_kierowca']
            : [...document.querySelectorAll('.kz-role [data-rola]')].filter(p => p.checked).map(p => p.dataset.rola),
        };
        if (!nowy) {
          dane.id = u.id;
          dane.aktywny = document.getElementById('kz-aktywny').checked;
        }
        // Te same reguły sprawdza hub — tu tylko po to, żeby nie tracić wpisanych pól.
        if (!dane.nazwa) { blad.textContent = 'Podaj imię i nazwisko.'; return; }
        if (!dane.role.length) { blad.textContent = 'Zaznacz rolę: Biuro albo Kierowca (albo obie).'; return; }
        const w = await wyslijDoPanelu(dane, blad);
        if (!w) return;
        zamknij();
        komunikat(w.komunikat, 'ok');
        odswiezEkran();
      } },
    ],
  });
}

/* Odmowa Panelu (np. „Możesz nadać tylko role…”, „to imię i nazwisko ma już inna
   osoba”) zostaje w oknie, pod polami — formularz się nie zamyka i nic nie ginie. */
async function wyslijDoPanelu(dane, blad) {
  blad.textContent = '';
  zajety(true);
  try {
    return await API.post('/api/panel/osoba', dane);
  } catch (e) {
    blad.textContent = poLudzku(e);
    return null;
  } finally {
    zajety(false);
  }
}
