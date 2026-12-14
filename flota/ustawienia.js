/* Ustawienia — ekran administratora.

   Rysujemy WYŁĄCZNIE klucze, które serwer naprawdę przyjmuje (a_ustawienia_zapisz
   ma białą listę). Pole, które program po zapisaniu cicho zignoruje, jest gorsze
   niż brak pola: człowiek wpisuje w nie wartość, widzi „Zapisane" i przez rok
   jest przekonany, że coś ustawił.                                            */

/* Wzór K-P14 w Ustawieniach (czytelność 2, pkt 10; te same zdania co GK Trasy i Panel): na wierzchu jedno zdanie
   „co to robi”, objaśnienia w zwiniętym „Jak to działa”, pola czysto techniczne (token, klucz, adres serwera) w zwiniętym
   „Dla serwisu”. Ostrzeżenia, które chronią dane, zostają na wierzchu jako wstęgi. Pola w zwiniętych częściach dalej są
   w DOM, więc zapiszUstawienia czyta je jak dotąd. */
function jakDziala(tresc) {
  return `<details class="jak-dziala"><summary>Jak to działa</summary><div class="male">${tresc}</div></details>`;
}

function dlaSerwisu(tresc, id) {
  return `<details class="dla-serwisu"${id ? ` id="${escHtml(id)}"` : ''}><summary>Dla serwisu</summary><div>${tresc}</div></details>`;
}

const SZYFROWANIA = [['starttls', 'STARTTLS (najczęściej, port 587)'],
                     ['ssl', 'SSL/TLS (port 465)'],
                     ['brak', 'bez szyfrowania']];

/* Zawartość części Ustawień administratora (decyzja właściciela 10.12.2026 wieczór: „Administrację zmień na Ustawienia […]
   przyporządkuj odpowiednie ustawienia w odpowiednich miejscach”). Dawny jeden długi ekran z kartą „Zaawansowane” jest
   rozłożony na części w grupach (administracja.js → czesciUstawien): Firma — „Firma” (nazwa, telefon do biura) i „Przeglądy
   i terminy” (cykle, progi, checklista); Serwer — „Dostęp z telefonów” (tunel, GitHub Pages), „Kopie i dane” (kopie zapasowe,
   trzymanie danych), „Połączenia GK” (Panel Zarządczy GK, Panel Zarządczy SP), „Poczta” (alarmy e-mailem). Każda część ma
   swój „Zapisz” — zapis bierze tylko pola tej części (serwer przyjmuje zapis częściowy, format /api/ustawienia bez zmian).
   Dawne „Zestawienia do Excela” zniknęły stąd: te same pliki są w „Pobierz” na ekranach Flota i Przeglądy (bez dublowania).
   EKRANY.ustawienia zostaje w rejestrze (stare wejścia #ekran=ustawienia, alarmy) — pokazEkran kieruje je do części. */
const CZESCI_SERWERA = ['firma', 'przeglady', 'dostep', 'kopie', 'polaczenia', 'poczta'];

EKRANY.ustawienia = {
  tytul: 'Ustawienia',
  tylkoAdministrator: true,

  async rysuj(pole, param) {
    param = param || {};
    const czesc = CZESCI_SERWERA.includes(param.czesc) ? param.czesc : 'firma';
    const u = await sprobuj(() => API.get('/api/ustawienia'));
    if (!u) { pole.innerHTML = '<div class="pusto">Nie udało się wczytać ustawień.</div>'; return; }
    odswiezAlarmyUstawien(u.alarmy_systemu);     // R1: wstęgi nad Ustawieniami z tej samej, świeżej odpowiedzi
    const pocztaStan = u.poczta_stan || {};
    const terminyStan = u.terminy_stan || {};
    const wlaczona = String(u.poczta_wlaczona) === '1';

    const TRESC = {
      firma: () => `
      <div class="karta">
        <h3>Firma</h3>
        <label class="pole">Nazwa firmy
          <input id="u-firma" maxlength="120" value="${escHtml(u.firma || '')}"
                 placeholder="wchodzi w temat wiadomości i nagłówek pulpitu"></label>
        <label class="pole">Telefon do biura
          <input id="u-telefon-biura" type="tel" inputmode="tel" maxlength="40"
                 value="${escHtml(u.telefon_biura || '')}" placeholder="np. 600 100 200">
          <span class="slaby male">Kierowca widzi go na ekranach bez auta i w menu
            (przycisk „Zadzwoń do biura”). Puste = nic nie pokazujemy.</span></label>
      </div>`,

      przeglady: () => `
      <div class="karta">
        <h3>Cykle i progi</h3>
        <div class="dwie-kolumny">
          <label class="pole">Ostrzegaj na ile dni przed terminem
            <input id="u-ostrzegaj" type="number" inputmode="numeric" min="1" max="365"
                   value="${escHtml(u.ostrzegaj_dni || '30')}"></label>
          <label class="pole">Dzień zakładania przeglądów
            <input id="u-dzien-protokolu" type="number" inputmode="numeric" min="1" max="28"
                   value="${escHtml(u.przeglad_dzien_miesiaca || '1')}"></label>
          <label class="pole">Dzień ponaglenia kierowców
            <input id="u-dzien-ponaglenia" type="number" inputmode="numeric" min="1" max="28"
                   value="${escHtml(u.dzien_ponaglenia || '10')}"></label>
          <label class="pole">Próg skoku licznika (km/mies.)
            <input id="u-prog-skoku" type="number" inputmode="numeric" min="0"
                   value="${escHtml(u.prog_skoku_km || '10000')}"></label>
        </div>
        <p class="slaby male">Próg skoku niczego nie blokuje — przegląd z większym
        przebiegiem przejdzie, ale auto pokaże się na pulpicie do sprawdzenia.
        Zablokowanie zapisu kończyłoby się telefonem kierowcy do biura zamiast zdjęciami.</p>
        <label class="male"><input type="checkbox" id="u-poranne"${
          String(u.poranne_przypomnienia || '1') !== '0' ? ' checked' : ''}> poranne przypomnienia o terminach</label>
        <p class="slaby male">W dni robocze o 7:00 biuro dostaje jedno powiadomienie z terminami po terminie
        i w oknie ostrzegania, a kierowca — ze swoim autem. Nic, gdy nie ma spraw.</p>
      </div>

      <div class="karta">
        <h3>Checklista przeglądu wewnętrznego</h3>
        <p class="slaby male">Jedna pozycja na linię. Pusta lista = lista fabryczna.
        Jeśli zależy Ci, żeby zmiana nazwy punktu nie odcięła starych przeglądów,
        pisz <code>kod|Nazwa punktu</code>.</p>
        <label class="pole"><textarea id="u-punkty" rows="10" maxlength="6000">${
          escHtml(u.punkty_przegladu
            || (u.punkty || []).map(p => `${p.kod}|${p.etykieta}`).join('\n'))}</textarea></label>
      </div>`,

      dostep: () => kartaDostepu(u, sekcjaTunelu(u), sekcjaGithub(u)),

      kopie: () => `${sekcjaKopii(u)}
      ${kartaOdrzuconychZapisow()}

      <div class="karta" id="u-retencja">
        <h3>Trzymanie danych</h3>
        <div class="wstega uwaga">Starsze zdjęcia przeglądów znikają na zawsze — z serwera i z kopii. 0: nic nie kasujemy
        (tak jest fabrycznie); zdjęcia usterek zostają.</div>
        <div class="dwie-kolumny">
          <label class="pole">Zdjęcia trzymaj (miesięcy)
            <input id="u-retencja-zdjec" type="number" inputmode="numeric" min="0" max="240"
                   value="${escHtml(u.retencja_zdjec_mies || '0')}"></label>
          <label class="pole">Odczyty licznika trzymaj (dni)
            <input id="u-retencja-odczytow" type="number" inputmode="numeric" min="0" max="3650"
                   value="${escHtml(u.retencja_odczytow_dni || '0')}"></label>
        </div>
        ${jakDziala(`<p>Zdjęcia przeglądów są jedynym dowodem stanu auta z danego miesiąca i nie da się ich odtworzyć.
          Przy najbliższej kopii znikają też z archiwów zdjęć (w <code>kopie/</code> i w folderze kopii poza komputerem).</p>`)}
      </div>`,

      polaczenia: () => `${sekcjaKontGk(u)}

      ${sekcjaTrasexu(u)}`,

      poczta: () => `
      <div class="karta" id="u-poczta">
        <div class="karta-gora"><h3>Poczta (alarmy o terminach e-mailem)</h3>
          <span class="plakietka p-${wlaczona ? 'wykonany' : 'oczekuje'}">${
            wlaczona ? 'automat włączony' : 'automat wyłączony'}</span></div>

        ${pocztaStan.blad ? `<div class="wstega blad">Ostatnia wysyłka nie powiodła się:
          ${escHtml(pocztaStan.blad)}</div>` : ''}
        <p class="male">Program sam wysyła e-mail do biura, gdy zbliża się termin — tylko gdy włączysz automat.</p>

        <label class="male"><input type="checkbox" id="u-poczta-wlaczona"${
          wlaczona ? ' checked' : ''}> wysyłaj alarmy e-mailem</label>

        <label class="pole" style="margin-top:12px">Adres biura (tam idą alarmy)
          <input id="u-mail-biura" type="email" maxlength="160"
                 value="${escHtml(u.mail_biura || '')}"></label>

        ${dlaSerwisu(`<p class="slaby male">Dane serwera pocztowego — te same co w programie pocztowym.</p>
        <div class="dwie-kolumny">
          <label class="pole">Nadawca
            <input id="u-poczta-nadawca" type="email" maxlength="160"
                   value="${escHtml(u.poczta_nadawca || '')}"></label>
          <label class="pole">Serwer SMTP
            <input id="u-poczta-serwer" maxlength="120"
                   value="${escHtml(u.poczta_serwer || '')}"
                   placeholder="np. smtp.firma.pl"></label>
          <label class="pole">Port
            <input id="u-poczta-port" type="number" inputmode="numeric"
                   value="${escHtml(u.poczta_port || '587')}"></label>
          <label class="pole">Szyfrowanie
            <select id="u-poczta-szyfrowanie">${SZYFROWANIA.map(([kod, opis]) =>
              `<option value="${kod}"${u.poczta_szyfrowanie === kod ? ' selected' : ''}>${
                escHtml(opis)}</option>`).join('')}</select></label>
          <label class="pole">Login
            <input id="u-poczta-login" maxlength="160" autocapitalize="none"
                   value="${escHtml(u.poczta_login || '')}"
                   placeholder="puste = taki jak nadawca"></label>
        </div>

        <label class="pole">Hasło do poczty
          <input id="u-poczta-haslo" type="password" autocomplete="new-password"
                 placeholder="${u.haslo_ustawione
                   ? 'hasło jest zapisane — zostaw puste, żeby go nie zmieniać'
                   : 'nie ustawiono'}"></label>`, 'u-poczta-serwis')}

        <label class="pole">Stopka wiadomości
          <textarea id="u-poczta-stopka" rows="2" maxlength="2000">${
            escHtml(u.poczta_stopka || '')}</textarea></label>

        <div class="przyciski">
          <button id="u-test">Wyślij wiadomość próbną</button>
        </div>
        ${terminyStan.ostatnio ? `<p class="slaby male">Automat terminów: ${
          escHtml(terminyStan.stan || '')}, ostatnio ${escHtml(terminyStan.ostatnio)}${
          terminyStan.pilne ? `, pilnych terminów: ${terminyStan.pilne}` : ''}.</p>` : ''}
        ${jakDziala(`<p>Program pilnuje terminów zawsze — widać je na pulpicie i w kalendarzu, także przy wyłączonym
          automacie. Przełącznik decyduje tylko o tym, czy program ma sam z siebie wysyłać e-maile; fabrycznie jest wyłączony,
          bo program nie pisze do ludzi bez wiedzy człowieka.</p>`)}
      </div>`,
    };

    pole.innerHTML = `${TRESC[czesc]()}
      <div class="przyciski">
        <button class="glowny duzy" id="u-zapisz">Zapisz</button>
      </div>`;

    if (czesc === 'dostep') podepnijTunel(pole);
    if (czesc === 'kopie') { podepnijKopie(pole); wczytajOdrzuconeZapisy(pole); }
    if (czesc === 'polaczenia') { podepnijKontaGk(pole); podepnijTrasex(pole); }
    if (czesc === 'poczta') pole.querySelector('#u-test').onclick = () => oknoProbnejWiadomosci();
    pole.querySelector('#u-zapisz').onclick = () => zapiszUstawienia(pole);
    // Wejście z alarmu albo z „Otwórz ustawienie”: pokazać tę jedną kartę (raz; odświeżenie po zapisie nie przewija drugi raz).
    if (param.sekcja) pokazSekcjeUstawien(param.sekcja);
  },
};

/* Karty, do których prowadzą alarmy programu (alarmy_systemu we flotex.py, pole `kod`) i „Otwórz ustawienie” w Zaproś
   kierowcę — i część Ustawień, w której leżą. Alarm bez karty (mało miejsca na dysku) nie ma czego otworzyć. */
const SEKCJE_ALARMOW = {
  kopia: 'u-kopie', kopia_folder: 'u-kopie', pages: 'u-pages', tunel: 'u-tunel',
};
const CZESC_SEKCJI = {
  'u-kopie': 'kopie', 'u-retencja': 'kopie', 'u-pages': 'dostep', 'u-tunel': 'dostep', 'u-dostep': 'dostep',
  'u-poczta': 'poczta', 'u-konta-gk': 'polaczenia', 'u-polaczenie-gk': 'polaczenia',
};

/* „Jestem w Ustawieniach administratora” = na widoku jest jedna z części serwera/firmy (ekran „administracja”). */
function naUstawieniach() {
  return stan.ekran === 'administracja' && CZESCI_SERWERA.includes(stan.ustawieniaCzesc);
}

/* Pokazuje kartę `id` (rozwija zwinięte części nad nią i przewija). Z innego ekranu albo innej części — najpierw otwiera
   właściwą część Ustawień z tym samym celem. */
function pokazSekcjeUstawien(id) {
  const czesc = CZESC_SEKCJI[id] || 'firma';
  const karta = document.getElementById(id);
  if (!naUstawieniach() || stan.ustawieniaCzesc !== czesc || !karta) {
    pokazEkran('administracja', { czesc, sekcja: id });
    return;
  }
  // Część może leżeć głębiej (np. „Dla serwisu” w karcie Dostęp z telefonów) — otwieramy każde zwinięte nad nią.
  for (let d = karta.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true;
  karta.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* Przycisk „Pokaż w Ustawieniach” we wstędze alarmu — na pulpicie i nad Ustawieniami. Ustawienia widzi tylko administrator. */
function podepnijWstegiAlarmow(pole) {
  pole.querySelectorAll('[data-do-sekcji]').forEach(b => {
    b.onclick = () => pokazSekcjeUstawien(b.dataset.doSekcji);
  });
}

/* Dostęp z telefonów (czytelność 2, pkt 11): jedna karta z dwiema częściami — „Tunel” i „Stały adres (GitHub Pages)” —
   pod tą samą nazwą co w Panelu Zarządczym GK i GK Trasy (dawniej „Adres HTTPS dla kierowców” i „Stały adres dla
   kierowców”). Części zachowują id u-tunel i u-pages (alarmy, „Otwórz ustawienie”), pola i zapis bez zmian. */
function kartaDostepu(u, tunel, pages) {
  const t = u.tunel || {};
  const p = u.pages || {};
  const stanTunelu = { wylaczony: 'wyłączony', uruchamiam: 'łączy się', dziala: 'działa', blad: 'nie działa' }[t.stan] || 'wyłączony';
  const stanPages = !p.lokalne ? 'kopia testowa' : !p.hub_odpisal ? 'czeka na Panel' : p.adres_blad ? 'błąd'
    : !p.opublikowano ? 'nie wysłano' : p.aktualna ? 'aktualny' : 'wysyła nową wersję';
  // Nagłówek mówi stan obu części jak w Panelu („Tunel: …”, „GitHub Pages: …”).
  const klasa = (dobrze, zle) => zle ? 'p-odrzucony' : dobrze ? 'p-zatwierdzony' : 'p-oczekuje';
  const zleTunel = t.stan === 'blad' || !!(u.tunel_straznik && u.tunel_straznik.odpowiada === false);
  return `
    <div class="karta" id="u-dostep">
      <div class="karta-gora"><h3>Dostęp z telefonów</h3>
        <span class="plakietki-dostepu"><span class="plakietka ${klasa(t.stan === 'dziala', zleTunel)}">Tunel: ${escHtml(stanTunelu)}</span>
        <span class="plakietka ${klasa(stanPages === 'aktualny', !!p.adres_blad)}">GitHub Pages: ${escHtml(stanPages)}</span></span></div>
      <p class="male">Telefony otwierają aplikację ze stałego adresu (GitHub Pages), a dane idą tunelem do serwera w biurze.</p>
      ${tunel}
      ${pages}
    </div>`;
}

/* Część „Tunel” karty Dostęp z telefonów.

   To nie jest wygoda ani ozdobnik: przeglądarki włączają pełny tryb offline
   wyłącznie na localhost albo pod https. Pod firmowym http://192.168… kierowca
   na placu bez zasięgu nie otworzy programu w ogóle — a właśnie tam go
   potrzebuje. Czytelność 2: na wierzchu jedno zdanie, tryb i stan; token i adres
   tunelu stałego w „Dla serwisu”, objaśnienie w „Jak to działa”.              */
function sekcjaTunelu(u) {
  const t = u.tunel || {};
  const tryb = u.tunel_tryb || 'brak';
  const STANY = {
    wylaczony: ['', 'wyłączony'],
    uruchamiam: ['p-oczekuje', 'łączy się…'],
    dziala: ['p-zatwierdzony', 'działa'],
    blad: ['p-odrzucony', 'nie działa'],
  };
  const [klasa, opis] = STANY[t.stan] || STANY.wylaczony;

  return `
    <section class="czesc-dostepu">
      <div class="karta-gora" id="u-tunel"><h3>Tunel</h3>
        <span class="plakietka ${klasa}">${escHtml(opis)}</span></div>

      ${u.tunel_blokada_pinu ? `<div class="wstega blad">
        <b>Tunel nie ruszy, dopóki konta biura i administratora nie mają haseł
        min. 8 znaków (i nikt nie ma fabrycznego hasła „1234").</b><br>
        Za tym adresem stoi cała kartoteka floty, a boty znajdują świeży tunel w kilkanaście minut. Popraw w Ustawieniach → Pracownicy:
        <ul>${(u.tunel_blokada_konta || []).map(k => `<li>${escHtml(k)}</li>`).join('')}</ul>
        </div>` : ''}

      ${t.blad ? `<div class="wstega blad">${escHtml(t.blad)}</div>` : ''}
      ${stanStraznika(u.tunel_straznik, tryb)}

      <p class="male">Tunel łączy telefony spoza sieci firmowej z serwerem w biurze.</p>

      ${t.adres ? `<div class="wstega ok">Adres dla kierowców:
        <b>${escHtml(t.adres)}</b></div>` : ''}

      <label class="pole">Tryb
        <select id="u-tunel-tryb">
          <option value="brak"${tryb === 'brak' ? ' selected' : ''}>wyłączony</option>
          <option value="szybki"${tryb === 'szybki' ? ' selected' : ''}>szybki</option>
          <option value="staly"${tryb === 'staly' ? ' selected' : ''}>stały — do codziennej pracy</option>
        </select></label>

      <div id="u-tunel-opis" class="slaby male"></div>
      <p class="slaby male">Zmiana trybu działa od razu po zapisaniu.</p>

      ${dlaSerwisu(`<label class="pole" id="u-tunel-token-pole">Token tunelu stałego
        <input id="u-tunel-token" type="password" autocomplete="off"
               placeholder="${u.tunel_token_ustawiony
                 ? 'token jest zapisany — zostaw puste, żeby go nie zmieniać'
                 : 'wklej token z panelu Cloudflare'}"></label>

      <!-- W trybie szybkim adres wypisuje sam cloudflared i program go stamtąd
           bierze. W stałym nie wypisuje go wcale — zna go tylko panel
           Cloudflare — więc bez tego pola program działałby publicznie, nie
           znając własnego adresu: ekran „Zaproś kierowcę" podawałby adres
           z firmowej sieci, a hub nie miałby czego wpisać do adres.json
           na Pages przy tunelu, który właśnie stoi. -->
      <label class="pole" id="u-tunel-adres-pole">Adres tunelu stałego
        <input id="u-tunel-adres" maxlength="200" autocapitalize="none"
               value="${escHtml(u.tunel_adres || '')}"
               placeholder="np. https://flota.twojafirma.pl"></label>
      <p class="slaby male" id="u-tunel-adres-opis">Tylko w trybie stałym: ten sam adres, który jest wpisany w panelu Cloudflare
      przy tunelu (<i>Public hostname</i>). Token generuje się raz w panelu Cloudflare (Zero Trust → Networks → Tunnels).</p>`,
        'u-tunel-serwis')}
      ${jakDziala(`<p>„Szybki” tunel ma adres losowy — Panel Zarządczy GK sam wpisuje go na stały adres i telefony znajdują go same; „Stały” wymaga własnej domeny w Cloudflare.</p>
        <p>Strażnik tunelu co 2 minuty sprawdza, czy adres prowadzi do programu, a gdy nie — sam uruchamia nowy tunel.
        Bez tunelu aplikacja działa tylko w firmowym wifi, a przeglądarka nie włącza pełnego trybu offline.</p>`)}
    </section>`;
}

/* Strażnik tunelu: program sprawdza adres z zewnątrz, tak jak telefon.
   Tunel potrafi umrzeć po cichu (Cloudflare kasuje adres, a program dalej
   pokazuje „działa”) — ta linijka mówi, kiedy sprawdzono go naprawdę.          */
function stanStraznika(s, tryb) {
  if (!s || !s.wlaczony || tryb === 'brak') return '';
  if (s.odpowiada === false && s.internet === false) {
    return `<div class="wstega blad">Brak internetu w biurze od ${escHtml(s.od)}
      (${s.proby} ${odmiana(s.proby, 'próba', 'próby', 'prób')}) — tunel ruszy sam, gdy internet wróci.</div>`;
  }
  if (s.odpowiada === false) {
    return `<div class="wstega uwaga">Adres nie odpowiada od ${escHtml(s.od)}
      (${s.proby} ${odmiana(s.proby, 'próba', 'próby', 'prób')}): ${escHtml(s.powod)}.
      Po 3 próbach program uruchamia tunel ponownie${s.ostatni_restart
        ? ` (ostatnio o ${escHtml(s.ostatni_restart)})` : ''}.</div>`;
  }
  if (s.odpowiada === true) {
    return `<p class="slaby male">Ostatnio sprawdzony ${escHtml(s.sprawdzono)} — odpowiada.</p>`;
  }
  return '';
}

/* Opis pod listą trybów zmienia się razem z wyborem. Trzy akapity naraz nikt
   nie czyta; jeden, dotyczący tego, co się właśnie wybrało — owszem.         */
function podepnijTunel(pole) {
  const wybor = pole.querySelector('#u-tunel-tryb');
  const opis = pole.querySelector('#u-tunel-opis');
  const tokenPole = pole.querySelector('#u-tunel-token-pole');
  const adresPole = pole.querySelector('#u-tunel-adres-pole');
  const adresOpis = pole.querySelector('#u-tunel-adres-opis');
  // Te same zdania co przy trybach w GK Trasy (czytelność 2). Token i adres stały są w „Dla serwisu”.
  const OPISY = {
    brak: 'Tylko firmowe wifi.',
    szybki: 'Bez konta i domeny. Adres zmienia się po każdym uruchomieniu programu.',
    staly: 'Własny, niezmienny adres. Wymaga konta Cloudflare i domeny firmy.',
  };
  const odswiez = () => {
    opis.textContent = OPISY[wybor.value] || '';
    tokenPole.classList.toggle('ukryty', wybor.value !== 'staly');
    adresPole.classList.toggle('ukryty', wybor.value !== 'staly');
    adresOpis.classList.toggle('ukryty', wybor.value !== 'staly');
  };
  // Tryb „Stały” potrzebuje tokenu i adresu z „Dla serwisu” — rozwiń je przy wyborze (jak w Panelu).
  wybor.onchange = () => {
    odswiez();
    const s = pole.querySelector('#u-tunel-serwis'); if (s && wybor.value === 'staly') s.open = true;
  };
  odswiez();
}

/* Konta GK — połączenie z Panelem Zarządczym GK (umowa GK-KONTA.md).

   Decyzja właściciela: jedna osoba ma jedno konto we wszystkich aplikacjach GK,
   zakładane w Panelu → Ustawienia → Pracownicy. GK Flota pobiera konta sama (co 5 minut),
   a ten ekran mówi, czy to działa i co z kontami, których nie dało się przenieść.
   Klucz jak inne sekrety: widać tylko, że jest ustawiony.                    */
const STANY_KONT_GK = {
  wylaczone: ['p-oczekuje', 'wyłączone'],
  laczy: ['p-oczekuje', 'łączy się…'],
  ok: ['p-zatwierdzony', 'działa'],
  blad: ['p-odrzucony', 'nie działa'],
};

function sekcjaKontGk(u) {
  const s = u.konta_gk || {};
  const [klasa, opis] = STANY_KONT_GK[s.stan] || STANY_KONT_GK.wylaczone;
  const polaczone = !!(u.hub_adres && u.hub_klucz_ustawiony);
  const lok = s.lokalne || {};
  const adm = s.admin || {};              // D48: kto jest teraz loginem „admin”
  const lista = (tytul, pozycje) => (pozycje || []).length ? `<p class="male"><b>${tytul}</b></p>
    <ul class="male">${pozycje.map(p => `<li>${escHtml(p)}</li>`).join('')}</ul>` : '';
  return `
    <div class="karta">
      <div class="karta-gora" id="u-konta-gk"><h3>Konta GK (Panel Zarządczy GK)</h3>
        <span class="plakietka ${klasa}">${escHtml(opis)}</span></div>

      ${lok.auto ? `<div class="wstega ok">Połączono samo z Panelem na tym komputerze
        (<code>${escHtml(u.hub_adres || '')}</code>).</div>`
        : lok.plik === 'wylaczone' ? `<div class="wstega uwaga">Połączenie jest wyłączone w Panelu →
          Ustawienia → Serwer → Połączenia GK — program nie łączy się sam, dopóki administrator Panelu go nie włączy.</div>`
        : lok.plik === 'reczny' && !polaczone ? `<div class="wstega uwaga">W Panelu utworzono klucz ręcznie — wklej
          go w „Dla serwisu” albo w Panelu kliknij „Połącz na tym komputerze”.</div>`
        : lok.odlaczony ? '<p class="slaby male">Odłączono ręcznie — program nie łączy się sam.</p>' : ''}
      ${s.blad ? `<div class="wstega blad">${escHtml(s.blad)}</div>` : ''}
      ${s.ostrzezenie ? `<div class="wstega uwaga">${escHtml(s.ostrzezenie)}</div>` : ''}
      ${s.stan === 'ok' ? `<p class="slaby male">Ostatnio pobrano ${escHtml(s.ostatnio || '')}:
        ${Number(s.konta) || 0} ${odmiana(Number(s.konta) || 0, 'osoba', 'osoby', 'osób')}
        z rolą GK Flota.${u.konta_z_huba ? ' Konta prowadzi Panel.' : ''}</p>` : ''}
      ${polaczone ? `<p class="male">${adm.z_panelu
        ? `Login <b>admin</b> = konto z Panelu <b>${escHtml(adm.z_panelu)}</b> — lokalny awaryjny „admin” teraz nie wpuszcza.`
        : `Login <b>admin</b> = lokalne konto awaryjne${adm.w_panelu && !adm.swiezy
          ? ` — konta z Panelu nie pobrały się od ponad ${Number(adm.po_godz) || 24} h` : ''}.`}</p>` : ''}
      ${lista('Bez konta — hasło do ustawienia w Panelu albo niech zaloguje się raz w aplikacji GK:',
              s.bez_pinu)}
      ${lista('Do wyjaśnienia:', s.konflikty)}
      <p class="male">Konta wszystkich aplikacji GK zakłada się w <b>Panelu → Ustawienia → Pracownicy</b>; program pobiera je co 5 minut
        i logowanie działa dalej, gdy Panel chwilowo nie odpowiada.</p>

      ${dlaSerwisu(`<div class="dwie-kolumny">
        <label class="pole">Adres Panelu Zarządczego GK
          <input id="u-hub-adres" maxlength="200" autocapitalize="none" spellcheck="false"
                 value="${escHtml(u.hub_adres || '')}"
                 placeholder="np. https://panel.twojafirma.pl"></label>
        <label class="pole">Klucz z Panelu (Panel → Ustawienia → Serwer → Połączenia GK)
          <input id="u-hub-klucz" type="password" autocomplete="off" spellcheck="false"
                 placeholder="${u.hub_klucz_ustawiony
                   ? 'klucz jest zapisany — zostaw puste, żeby go nie zmieniać'
                   : 'wklej klucz utworzony dla GK Flota'}"></label>
      </div>
      <p class="slaby male">Panel na tym komputerze łączy się sam — nic nie trzeba wklejać. Ręcznie (Panel na innym komputerze):
        adres <code>https://…</code> i klucz z Panelu → Ustawienia → Serwer → Połączenia GK.
        Identyfikator tej instalacji: <code>${escHtml(u.hub_instancja || '—')}</code>.</p>`, 'u-konta-gk-serwis')}

      <div class="przyciski">
        <button id="u-hub-sprawdz">Sprawdź</button>
        ${lok.mozna && (!polaczone || lok.odlaczony || s.stan === 'blad')
          ? '<button id="u-hub-lokalnie">Połącz z Panelem na tym komputerze</button>' : ''}
        <button id="u-hub-pobierz"${polaczone ? '' : ' disabled'}>Pobierz teraz</button>
        <button id="u-hub-import"${polaczone ? '' : ' disabled'}>Przenieś konta do Panelu</button>
        <button class="niszczacy${polaczone ? '' : ' ukryty'}" id="u-hub-odlacz">Odłącz</button>
      </div>
      ${(s.do_przeniesienia || 0) ? `<p class="slaby male">Do przeniesienia do Panelu: <b>${Number(s.do_przeniesienia)}</b>.</p>` : ''}
      ${jakDziala(`<p>Osoba loguje się wszędzie imieniem i nazwiskiem i tym samym hasłem; stare loginy działają dalej.
        Bez połączenia GK Flota prowadzi konta sama, jak dotąd. Panel na tym komputerze robi klucz i podaje go programowi
        przez plik w profilu Windows.</p>
        <p><b>Login „admin”</b> to konto Menedżera z Panelu — to samo hasło co w Panelu. Lokalny awaryjny „admin” wpuszcza
        tylko bez Panelu: gdy połączenie nie jest ustawione albo konta nie pobrały się od ponad
        ${Number(adm.po_godz) || 24} godzin. Inni Menedżerowie logują się imieniem i nazwiskiem.</p>
        <p>„Przenieś konta do Panelu” robi się raz: konta biura i kierowcy założeni tutaj trafiają do Panelu z obecnymi
        hasłami (kierowców z Panelu Zarządczego SP przenosi Panel Zarządczy SP). Awaryjny „admin” zostaje tylko tutaj.</p>`)}
    </div>`;
}

function podepnijKontaGk(pole) {
  const we = id => pole.querySelector('#' + id);
  we('u-hub-sprawdz').onclick = async () => {
    const dane = { hub_adres: we('u-hub-adres').value.trim() };
    const klucz = we('u-hub-klucz').value.trim();
    if (klucz) dane.hub_klucz = klucz;
    if (!dane.hub_adres) { komunikat('Wpisz adres Panelu Zarządczego GK', 'blad'); return; }
    const w = await sprobuj(() => API.post('/api/panel/sprawdz', dane));
    if (!w) { odswiezEkran(); return; }
    await potwierdz('Połączenie działa', w.komunikat + ' Konta pobiorą się same w ciągu '
      + 'chwili — albo od razu przyciskiem „Pobierz teraz”.', { tak: 'Dobrze', nie: 'Zamknij' });
    odswiezEkran();
  };
  const lokalnie = we('u-hub-lokalnie');
  if (lokalnie) lokalnie.onclick = async () => {
    const w = await sprobuj(() => API.post('/api/panel/lokalnie', {}));
    if (!w) return;
    komunikat(['polaczono', 'polaczony'].includes(w.wynik) ? 'Połączono z Panelem na tym komputerze — konta przyjdą za chwilę'
      : w.wynik === 'wylaczone_w_panelu' ? 'Połączenie jest wyłączone w Panelu → Ustawienia → Serwer → Połączenia GK'
        : 'Prośba o klucz poszła do Panelu — połączy się sam w ciągu minuty', w.wynik === 'wylaczone_w_panelu' ? 'blad' : 'ok');
    setTimeout(() => { if (naUstawieniach()) odswiezEkran(); }, 1500);
  };
  we('u-hub-pobierz').onclick = async () => {
    const w = await sprobuj(() => API.post('/api/panel/pobierz', {}));
    if (w) {
      const r = w.wynik || {};
      komunikat(`Pobrano: nowe ${r.dodane || 0}, zmienione ${r.zmienione || 0}, `
        + `przeniesione ${r.przejete || 0}, wyłączone ${r.wylaczone || 0}`, 'ok');
    }
    odswiezEkran();
  };
  we('u-hub-import').onclick = async () => {
    if (!await potwierdz('Przenieść konta do Panelu Zarządczego GK?',
      'Konta biura i kierowców założone w GK Flota trafią do Panelu razem z obecnymi hasłami '
      + '(hasło się nie zmienia; krótkie trzeba będzie zmienić przy pierwszym logowaniu). Osoba, która '
      + 'w Panelu już jest, dostanie tylko rolę GK Flota i swój stary login — jej hasło z Panelu wygrywa. '
      + 'Potem konta zmienia się już tylko w Panelu.', { tak: 'Przenieś' })) return;
    const w = await sprobuj(() => API.post('/api/panel/import', {}));
    if (!w) return;
    const konflikty = w.konflikty || [];
    okno({
      tytul: 'Konta przeniesione',
      tresc: `<div class="wstega ok">Wysłano ${Number(w.wyslane) || 0}
          ${odmiana(Number(w.wyslane) || 0, 'konto', 'konta', 'kont')}: nowych w Panelu
          ${Number(w.dodane) || 0}, połączonych z osobami w Panelu ${Number(w.polaczone) || 0}.</div>
        ${konflikty.length ? `<div class="wstega uwaga"><b>Nie przeniesiono:</b><ul>${
          konflikty.map(k => `<li><b>${escHtml(k.login || '')}</b> — ${escHtml(k.powod || '')}</li>`)
            .join('')}</ul>Te konta zostają w GK Flota. Hasło biura musi mieć co najmniej
          8 znaków, a program zna jego długość dopiero po jednym logowaniu tej osoby w tej
          wersji — niech się zaloguje (albo ustaw hasło w Panelu) i przenieś jeszcze raz.
          Nic się nie zdubluje.</div>` : ''}`,
      przyciski: [{ napis: 'Zamknij', klik: z => { z(); odswiezEkran(); } }],
    });
  };
  we('u-hub-odlacz').onclick = async () => {
    if (!await potwierdz('Odłączyć GK Flota od Panelu Zarządczego GK?',
      'Konta z Panelu zostają i logowanie działa dalej, ale od teraz zmienia się je tutaj, '
      + 'a zmiany w Panelu przestaną tu docierać. Program nie połączy się sam od nowa.',
      { tak: 'Odłącz', groznie: true })) return;
    if (!await sprobuj(() => API.post('/api/panel/odlacz', {}), 'Odłączono od Panelu')) return;
    odswiezEkran();
  };
}

/* Połączenie z GK Trasy (GK Transport, umowa w GK-TRANSPORT.md).

   Klucz losuje serwer i pokazuje go RAZ — potem wraca tu tylko „ustawiony".
   Nie ma pola do wpisania klucza z palca: wymyślony przez człowieka byłby
   krótki, a otwiera GK Trasy całą kartotekę floty i konta kierowców.
   Poza formularzem Ustawień (i poza „Zapisz ustawienia"), bo nowy klucz
   działa od razu, a stary w tej samej chwili przestaje.                      */
function sekcjaTrasexu(u) {
  const wlaczone = !!u.gk_klucz_ustawiony;
  return `
    <div class="karta">
      <div class="karta-gora" id="u-polaczenie-gk"><h3>Połączenie z Panelem Zarządczym SP</h3>
        <span class="plakietka p-${wlaczone ? 'zatwierdzony' : 'oczekuje'}">${
          wlaczone ? 'klucz ustawiony' : 'wyłączone'}</span></div>

      <p class="male">Panel Zarządczy SP pokazuje planiście, które auta są sprawne, i przysyła tu przebieg, tankowania
      i usterki z raportów pracy.</p>

      <div id="u-gk-nowy" class="ukryty">
        <div class="wstega ok">Nowy klucz — widać go <b>tylko teraz</b>.
          Wklej go w programie Panel Zarządczy SP: <b>Ustawienia → GK Flota</b>.</div>
        <div class="przyciski">
          <input id="u-gk-klucz" readonly autocomplete="off" spellcheck="false"
                 style="flex:1; min-width:0; font-family:monospace">
          <button id="u-gk-kopiuj">Kopiuj</button>
        </div>
      </div>

      <div class="przyciski">
        <button id="u-gk-generuj">Nowy klucz</button>
        <button class="niszczacy${wlaczone ? '' : ' ukryty'}" id="u-gk-wylacz">Wyłącz połączenie</button>
      </div>
      ${jakDziala(`<p>Panel Zarządczy SP zakłada tu konta kierowców, a kierowca wchodzi z niego do „Moje auto” bez drugiego
        logowania. Klucz pokazuje się tylko raz — wkleja się go w Panelu Zarządczym SP.${wlaczone && u.gk_instancja_przypieta
          ? ' Klucza używa już jedna instalacja Panelu Zarządczego SP; inna (np. testowa kopia) dostanie odmowę — żeby przenieść'
            + ' połączenie na inny komputer, utwórz nowy klucz.' : ''}</p>`)}
    </div>`;
}

function podepnijTrasex(pole) {
  const pokazKlucz = (klucz) => {
    pole.querySelector('#u-gk-nowy').classList.remove('ukryty');
    const poleKlucza = pole.querySelector('#u-gk-klucz');
    poleKlucza.value = klucz;
    poleKlucza.focus();
    poleKlucza.select();
  };
  const wylacz = pole.querySelector('#u-gk-wylacz');
  pole.querySelector('#u-gk-generuj').onclick = async () => {
    const byl = !wylacz.classList.contains('ukryty');
    if (byl && !await potwierdz('Utworzyć nowy klucz?',
      'Stary klucz przestanie działać od razu — Panel Zarządczy SP straci połączenie z GK Flota, '
      + 'dopóki nie wkleisz mu nowego.', { tak: 'Nowy klucz', groznie: true })) return;
    const w = await sprobuj(() => API.post('/api/gk/nowy-klucz', {}));
    if (!w || !w.klucz) return;
    // Plakietkę i przycisk „Wyłącz" odświeżamy bez przerysowania ekranu —
    // przerysowanie zgubiłoby klucz, którego drugi raz już nie zobaczymy.
    const plakietka = pole.querySelector('#u-gk-generuj').closest('.karta')
      .querySelector('.plakietka');
    plakietka.className = 'plakietka p-zatwierdzony';
    plakietka.textContent = 'klucz ustawiony';
    wylacz.classList.remove('ukryty');
    pokazKlucz(w.klucz);
  };
  pole.querySelector('#u-gk-kopiuj').onclick = async () => {
    const poleKlucza = pole.querySelector('#u-gk-klucz');
    try {
      // Schowek przez API działa tylko pod https albo na localhost; pod
      // http://192.168… zostaje stare zaznacz-i-kopiuj.
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(poleKlucza.value);
      } else {
        poleKlucza.select();
        document.execCommand('copy');
      }
      komunikat('Klucz skopiowany', 'ok');
    } catch (e) {
      poleKlucza.select();
      komunikat('Nie udało się skopiować — klucz jest zaznaczony, skopiuj go ręcznie', 'blad');
    }
  };
  wylacz.onclick = async () => {
    if (!await potwierdz('Wyłączyć połączenie z Panelem Zarządczym SP?',
      'Panel Zarządczy SP przestanie widzieć stan aut i wysyłać raporty. Konta kierowców '
      + 'z Panelu Zarządczego SP zostają. Żeby włączyć z powrotem, utworzysz nowy klucz.',
      { tak: 'Wyłącz', groznie: true })) return;
    if (!await sprobuj(() => API.post('/api/gk/nowy-klucz', { wylacz: true }),
                       'Połączenie z Panelem Zarządczym SP wyłączone')) return;
    await wczytajSlowniki().catch(() => {});
    odswiezEkran();
  };
}

/* Część „Stały adres (GitHub Pages)” karty Dostęp z telefonów (D33, D42).

   Rozwiązuje jedną konkretną rzecz: adres tunelu w trybie szybkim zmienia się
   po każdym uruchomieniu programu, a przeglądarka wiąże kolejkę niewysłanych
   zdjęć, zapisane logowanie i pamięć offline z ADRESEM. Bez stałego adresu
   kierowca po każdym restarcie trafiałby na nowy — i zostawiał komplet zdjęć
   z placu pod starym, bez żadnej drogi powrotu.

   Od D42 jest jedna strona wszystkich aplikacji GK, a wysyła ją Panel Zarządczy GK
   (hub na tym samym komputerze) jednym tokenem. Program podaje mu adres tunelu
   i wersję — tu nic się nie ustawia, część mówi tylko, co leży na Pages.      */
function sekcjaGithub(u) {
  const p = u.pages || {};
  const tunelDziala = (u.tunel || {}).adres;
  const [klasa, opis] = !p.lokalne ? ['p-oczekuje', 'kopia testowa']
    : !p.hub_odpisal ? ['p-oczekuje', 'czeka na Panel']
    : p.adres_blad ? ['p-odrzucony', 'błąd']
    : !p.opublikowano ? ['p-oczekuje', 'nie wysłano']
    : p.aktualna ? ['p-zatwierdzony', 'aktualna'] : ['p-oczekuje', 'wysyła nową wersję'];

  return `
    <section class="czesc-dostepu">
      <div class="karta-gora" id="u-pages"><h3>Stały adres (GitHub Pages)</h3>
        <span class="plakietka ${klasa}">${escHtml(opis)}</span></div>

      ${stanPages(p, tunelDziala)}

      ${!tunelDziala ? `<div class="wstega uwaga">Najpierw musi działać tunel — bez adresu <code>https://</code> aplikacja
        na Pages nie ma się gdzie połączyć po dane.</div>` : ''}

      <p class="male">Stały adres aplikacji dla telefonów — ten sam po każdym restarcie komputera. Wysyła go Panel Zarządczy GK.</p>
      ${p.adres ? `<div class="wstega info">Adres dla telefonów:<br>
        <a href="${escHtml(p.adres)}" target="_blank" rel="noopener"><b>${escHtml(p.adres)}</b></a></div>` : ''}

      ${p.opublikowano ? dlaSerwisu(`<p class="male">Wysłano: <b>${escHtml(polskaData(p.opublikowano))} ${escHtml(samaGodzina(p.opublikowano))}</b> ·
        wersja na Pages <code>${escHtml(p.wersja_pages || '?')}</code>, programu <code>${escHtml(p.wersja_programu || '?')}</code></p>`,
        'u-pages-serwis') : ''}
      ${jakDziala(`<p>Na GitHub Pages leży sam wygląd aplikacji, bez danych firmy. Program podaje Panelowi Zarządczemu GK
        adres tunelu i swoją wersję, a Panel wysyła je na GitHub tym samym tokenem co aplikacje hali — zwykle w ciągu minuty
        po uruchomieniu albo aktualizacji. Telefony dostają nowy adres same.</p>`)}
    </section>`;
}

/* Stan paczki na Pages według huba: kiedy wysłano, czy to ta sama wersja co
   program i czy adres danych jest bieżący. */
function stanPages(p, tunel) {
  if (!p || !p.adres) return '';
  if (!p.lokalne) return `<div class="wstega uwaga">Ta kopia programu nie zgłasza adresu Panelowi Zarządczemu GK
    (kopia testowa albo druga kopia na innym porcie).</div>`;
  if (!p.hub_odpisal) return `<div class="wstega uwaga">Panel Zarządczy GK jeszcze się nie odezwał.
    Sprawdź, czy Panel Zarządczy GK działa na tym komputerze (w nowej wersji).</div>`;
  const bezUkosnika = a => String(a || '').replace(/\/+$/, '');
  const staryAdres = !!tunel && !!p.adres_api && bezUkosnika(p.adres_api) !== bezUkosnika(tunel);
  // Czytelność 2: na wierzchu tylko stany, które wymagają uwagi; daty i wersje są w „Dla serwisu” (sekcjaGithub).
  return `
    ${p.opublikowano ? (p.aktualna ? '' : '<div class="wstega uwaga"><b>Panel wysyła nową wersję aplikacji.</b></div>')
      : '<div class="wstega uwaga">Panel Zarządczy GK jeszcze nie wysłał aplikacji na Pages.</div>'}
    ${p.adres_blad ? `<div class="wstega blad">Panel Zarządczy GK nie wysłał adresu na GitHub:
      ${escHtml(p.adres_blad)} Panel ponawia sam — szczegóły w Panelu → Ustawienia →
      Serwer → Dostęp z telefonów.</div>`
      : staryAdres ? `<div class="wstega uwaga">Na Pages jest jeszcze poprzedni adres
      tunelu (<code>${escHtml(p.adres_api)}</code>). Panel zwykle poprawia go sam w ciągu
      minuty.</div>` : ''}`;
}

/* Zapis części Ustawień: tylko pola, które ta część pokazuje (pole === kontener części). Serwer przyjmuje zapis częściowy —
   klucz, którego nie wysłano, zostaje jak był; format /api/ustawienia bez zmian. */
async function zapiszUstawienia(pole) {
  const we = id => (pole || document).querySelector('#' + id);
  const dane = {};
  const tekstPola = (klucz, id) => { const e = we(id); if (e) dane[klucz] = e.value.trim(); };
  const zaznaczenie = (klucz, id) => { const e = we(id); if (e) dane[klucz] = e.checked ? '1' : '0'; };
  tekstPola('firma', 'u-firma');
  tekstPola('telefon_biura', 'u-telefon-biura');
  zaznaczenie('poczta_wlaczona', 'u-poczta-wlaczona');
  zaznaczenie('poranne_przypomnienia', 'u-poranne');
  tekstPola('mail_biura', 'u-mail-biura');
  tekstPola('poczta_nadawca', 'u-poczta-nadawca');
  tekstPola('poczta_serwer', 'u-poczta-serwer');
  tekstPola('poczta_port', 'u-poczta-port');
  if (we('u-poczta-szyfrowanie')) dane.poczta_szyfrowanie = we('u-poczta-szyfrowanie').value;
  tekstPola('poczta_login', 'u-poczta-login');
  if (we('u-poczta-stopka')) dane.poczta_stopka = we('u-poczta-stopka').value;
  tekstPola('ostrzegaj_dni', 'u-ostrzegaj');
  tekstPola('przeglad_dzien_miesiaca', 'u-dzien-protokolu');
  tekstPola('dzien_ponaglenia', 'u-dzien-ponaglenia');
  tekstPola('prog_skoku_km', 'u-prog-skoku');
  if (we('u-punkty')) dane.punkty_przegladu = we('u-punkty').value;
  tekstPola('retencja_zdjec_mies', 'u-retencja-zdjec');
  tekstPola('retencja_odczytow_dni', 'u-retencja-odczytow');
  if (we('u-tunel-tryb')) dane.tunel_tryb = we('u-tunel-tryb').value;
  tekstPola('tunel_adres', 'u-tunel-adres');
  tekstPola('hub_adres', 'u-hub-adres');
  tekstPola('kopia_folder', 'u-kopia-folder');
  // Klucz Panelu jak inne sekrety: puste pole znaczy „nie zmieniaj”.
  const kluczPanelu = we('u-hub-klucz') ? we('u-hub-klucz').value.trim() : '';
  if (kluczPanelu) dane.hub_klucz = kluczPanelu;
  // Puste pole tokenu znaczy „nie zmieniaj", tak samo jak przy haśle poczty.
  const token = we('u-tunel-token') ? we('u-tunel-token').value.trim() : '';
  if (token) dane.tunel_token = token;
  // Puste pole hasła znaczy „nie zmieniaj", nie „skasuj". Serwer trzyma tę samą
  // zasadę, ale gdybyśmy wysłali tu pusty napis, jedno otwarcie i zapisanie
  // ekranu Ustawień skasowałoby firmie hasło do poczty.
  const haslo = we('u-poczta-haslo') ? we('u-poczta-haslo').value : '';
  if (haslo) dane.poczta_haslo = haslo;

  if (dane.poczta_wlaczona === '1' && !dane.mail_biura) {
    komunikat('Włączony automat bez adresu biura nie ma dokąd wysyłać alarmów', 'blad');
    return;
  }
  const trybPrzed = (stan.ustawienia && stan.ustawienia.tunel_tryb) || 'brak';
  // 409 przy retencji zdjęć znaczy „zapytaj i ponów”: serwer podaje, ile zdjęć
  // zniknie. Bez tego pytania okres retencji nie dawał się ustawić wcale —
  // ekran pokazywał tylko błąd.
  try {
    await API.post('/api/ustawienia', dane);
  } catch (e) {
    if (e.kod !== 409) { komunikat(poLudzku(e), 'blad'); return; }
    if (!await potwierdz('Skasować zdjęcia na zawsze?', e.message,
                         { tak: 'Tak, skasuj', nie: 'Nie', groznie: true })) return;
    dane.potwierdzam_kasowanie = true;
    if (!await sprobuj(() => API.post('/api/ustawienia', dane))) return;
  }
  komunikat('Ustawienia zapisane', 'ok');
  await wczytajSlowniki().catch(() => {});
  odswiezEkran();
  // Zapis przestawia tunel od razu, ale cloudflared potrzebuje kilku sekund na
  // adres. Bez ponownego odczytu ekran zostałby na „łączy się…” i biuro
  // szukałoby błędu tam, gdzie go nie ma.
  if ((dane.tunel_tryb !== undefined && dane.tunel_tryb !== trybPrzed) || token) czekajNaTunel();
}

async function czekajNaTunel() {
  for (let i = 0; i < 15; i++) {
    await new Promise(r => setTimeout(r, 2000));
    if (!naUstawieniach()) return;
    let u;
    try { u = await API.get('/api/ustawienia'); } catch (e) { return; }
    if (((u.tunel || {}).stan) !== 'uruchamiam') { odswiezEkran(); return; }
  }
  odswiezEkran();
}

function oknoProbnejWiadomosci() {
  okno({
    tytul: 'Wiadomość próbna',
    tresc: `<p class="slaby">Sprawdź ustawienia poczty, zanim cokolwiek pójdzie
      do ludzi. Zapisz najpierw ustawienia — wiadomość idzie po tych,
      które są w bazie, a nie po tych na ekranie.</p>
      <label class="pole">Adres do sprawdzenia
        <input id="pt-adres" type="email" maxlength="160"
               value="${escHtml((stan.ustawienia && stan.ustawienia.mail_biura) || '')}"></label>`,
    przyciski: [
      { napis: 'Anuluj', klik: z => z() },
      { napis: 'Wyślij', klasa: 'glowny', klik: async (zamknij) => {
        const adres = document.getElementById('pt-adres').value.trim();
        if (!adres.includes('@')) { komunikat('Podaj adres e-mail', 'blad'); return; }
        if (!await sprobuj(() => API.post('/api/poczta/test', { adres }),
                           'Wiadomość wysłana — sprawdź skrzynkę')) return;
        zamknij();
      } },
    ],
  });
}

/* Pobieranie idzie przez token jednorazowy, bo <a download> nie umie wysłać
   nagłówka Authorization. Token żyje kilka minut i pozwala wyłącznie czytać. */
async function pobierzZestawienie(nazwa, parametry) {
  const w = await sprobuj(() => API.post('/api/eksport/token', { zakres: 'eksport' }));
  if (!w || !w.token) return;
  // parametry (2026-12-10, menu „Pobierz” z okresem): dopisane „&od=…&do=…”; bez nich adres jak dotąd.
  const adres = `${API_BAZA}/api/eksport/${nazwa}.csv?t=${encodeURIComponent(w.token)}${parametry || ''}`;
  // location.href, a nie nowa karta: przeglądarki telefonów blokują okna
  // otwierane po await, a plik i tak tylko się pobiera.
  window.location.href = adres;
}

/* Alarmy programu (kopia, adres na Pages, tunel, miejsce na dysku) —
   te same wstęgi na pulpicie administratora i na górze Ustawień. Serwer liczy
   je sam (alarmy_systemu) i wysyła też push do biura, raz na 6 godzin.       */
function wstegiAlarmow(alarmy, czescNaWidoku) {
  return (alarmy || []).map(a => {
    // Przycisk prowadzi do karty, w której się alarm naprawia (część Ustawień → Serwer). D1 (decyzja 8.12): w części, w której
    // ta karta już jest, odnośnik prowadziłby do samego siebie — tam go nie ma.
    const sekcja = jestAdministratorem() ? SEKCJE_ALARMOW[a.kod] : '';
    const pokaz = sekcja && CZESC_SEKCJI[sekcja] !== czescNaWidoku;
    return `<div class="wstega ${a.push ? 'blad' : 'uwaga'}">
    <b>${escHtml(a.tytul || '')}</b> — ${escHtml(a.tekst || '')}${pokaz
      ? ` <button class="tekstowy" data-do-sekcji="${escHtml(sekcja)}">Pokaż w Ustawieniach</button>` : ''}</div>`;
  }).join('');
}

/* Kopie zapasowe (ETAP 2). Kopia na tym samym dysku co program chroni przed
   własną pomyłką, nie przed awarią dysku, kradzieżą czy pożarem. Dlatego
   folder poza komputerem: pendrive, dysk sieciowy albo folder OneDrive —
   tylko na kopie, nigdy na żywą bazę. Czytelność 2: ostrzeżenia na wierzchu,
   jedno zdanie, szczegóły w „Jak to działa” (te same zdania co GK Trasy).       */
function sekcjaKopii(u) {
  const k = u.kopia || {};
  const kiedy = k.ostatnia ? `${polskaData(k.ostatnia)} ${samaGodzina(k.ostatnia)}` : '';
  const [klasa, opis] = k.trwa ? ['p-oczekuje', 'kopia w toku…']
    : !k.folder ? ['p-oczekuje', 'tylko na tym komputerze']
    : k.blad || k.dostepny === false ? ['p-odrzucony', 'nie działa']
    : k.ostatnia ? ['p-zatwierdzony', 'działa'] : ['p-oczekuje', 'czeka na pierwszą kopię'];
  return `
    <div class="karta" id="u-kopie">
      <div class="karta-gora"><h3>Kopie zapasowe</h3>
        <span class="plakietka ${klasa}">${escHtml(opis)}</span></div>

      ${k.blad ? `<div class="wstega blad">${escHtml(k.blad)}</div>` : ''}
      ${k.ten_sam_dysk ? `<div class="wstega uwaga">Ten folder leży na tym samym dysku co program. Jeśli to nie folder
        OneDrive, kopia przepadnie razem z dyskiem — wybierz drugi dysk albo pendrive.</div>` : ''}

      <p class="male">Raz na dobę serwer kopiuje bazę i nowe zdjęcia do folderu poza tym komputerem.</p>

      <p class="slaby male">Ostatnia kopia poza komputerem: <b>${escHtml(kiedy || 'jeszcze żadnej')}</b>
        · kopii bazy w <code>kopie/</code>: ${Number(k.lokalne_bazy) || 0}
        · archiwów zdjęć: ${Number(k.archiwa) || 0}</p>

      <label class="pole">Folder kopii poza komputerem
        <input id="u-kopia-folder" maxlength="400" autocapitalize="none" spellcheck="false"
               value="${escHtml(k.folder || '')}"
               placeholder="np. E:\\GK-kopie albo folder OneDrive"></label>
      <p class="slaby male">Dysk zewnętrzny albo folder OneDrive / Dysk Google — <b>tylko na kopie, nigdy na żywą bazę</b>.</p>

      <div class="przyciski">
        <button id="u-kopia-teraz"${k.folder && !k.trwa ? '' : ' disabled'}>Zrób kopię teraz</button>
      </div>
      ${jakDziala(`<p>Zdjęcia idą w archiwach miesięcznych, a kopia trafia też do folderu <code>kopie/</code> obok programu.
        Kopie idą do podfolderu <code>GK-Flota</code> (baza i pliki — tak samo jak w Panelu). Program trzyma
        7 kopii dziennych, 4 tygodniowe i 12 miesięcznych. W kopii nie ma haseł ani kluczy (tokeny, klucze połączeń, hasło
        poczty) — po przywróceniu wpisuje się je od nowa.</p>
        <p>Brak udanej kopii przez ponad dobę albo niedostępny folder włącza alarm: wstęgę na pulpicie i powiadomienie
        administratora (najwyżej raz na 6 godzin). Jak przywrócić dane z kopii — Instrukcja, punkt 12.</p>`)}
    </div>`;
}

/* Odrzucone zapisy (właściciel 2026-12-14: „Nie chcę widzieć odrzuconych zapisów z telefonów nigdzie i nie informować
   o tym. Do sprawdzenia niech zostanie”). Cicha karta w Kopie i dane — tylko administrator (jak cała część). Sam odczyt
   półki pliki/odrzucone (GET /api/odrzucone-zapisy): data, kto, rodzaj zapisu, powód. Bez liczby, plakietki i powiadomień,
   bez kasowania i ponawiania — pliki na dysku zostają. */
const RODZAJE_ODRZUCONYCH = { przeglad: 'Przegląd', zdjecia: 'Zdjęcia do przeglądu', usterka: 'Zgłoszenie usterki',
                              przebieg: 'Odczyt licznika' };
function kartaOdrzuconychZapisow() {
  return `
    <div class="karta" id="u-odrzucone-zapisy">
      <div class="karta-gora"><h3>Odrzucone zapisy</h3>
        <button type="button" class="maly" id="u-odrzucone-odswiez">Odśwież</button></div>
      <p class="slaby male">Zapisy z telefonów, których program nie przyjął. Nikt nie dostaje o nich powiadomień —
        kierowca widział tylko krótki komunikat, żeby zrobić zapis jeszcze raz. Treść ze zdjęciami leży w folderze
        <code>pliki/odrzucone</code> obok programu.</p>
      <div id="u-odrzucone-lista"><p class="slaby male">Wczytuję…</p></div>
      <div id="u-odrzucone-biuro"></div>
    </div>`;
}
function wierszeOdrzuconychZapisow(odp) {
  return ((odp && odp.zapisy) || []).map(z => ({
    kiedy: z.czas ? `${polskaData(z.czas)} ${samaGodzina(z.czas)}` : '',
    osoba: z.osoba || '—',
    rodzaj: RODZAJE_ODRZUCONYCH[z.typ] || z.typ || '—',
    powod: String(z.powod || ''),
  }));
}
async function wczytajOdrzuconeZapisy(pole) {
  const lista = pole.querySelector('#u-odrzucone-lista');
  const odswiez = pole.querySelector('#u-odrzucone-odswiez');
  if (!lista) return;
  if (odswiez) odswiez.onclick = () => wczytajOdrzuconeZapisy(pole);
  // Zapisy biura z TEGO komputera, których program nie przyjął (konflikt, odmowa) — dawna wstęga, teraz tylko tutaj (F, 14.12).
  rysujZapisyBiuraOdrzucone(pole.querySelector('#u-odrzucone-biuro'));
  let wiersze;
  try { wiersze = wierszeOdrzuconychZapisow(await API.get('/api/odrzucone-zapisy')); }
  catch (e) { lista.innerHTML = `<p class="slaby male">${escHtml(e.message || 'Nie udało się wczytać listy.')}</p>`; return; }
  lista.innerHTML = !wiersze.length ? '<p class="slaby male">Brak odrzuconych zapisów.</p>'
    : wiersze.map(z => `<div class="karta scisla">
        <div class="male"><b>${escHtml(z.osoba)}</b> <span class="slaby">${escHtml(z.kiedy)} · ${escHtml(z.rodzaj)}</span></div>
        ${z.powod ? `<div class="male slaby">${escHtml(z.powod)}</div>` : ''}
      </div>`).join('');
}

function podepnijKopie(pole) {
  const przycisk = pole.querySelector('#u-kopia-teraz');
  if (!przycisk) return;
  przycisk.onclick = async () => {
    const s = await sprobuj(() => API.post('/api/kopia/teraz', {}), 'Kopia w toku…');
    if (!s) return;
    // Kopia idzie w tle (archiwa na pendrive potrafią się kopiować minutami),
    // więc pytamy o stan, aż się skończy — i dopiero wtedy odświeżamy ekran.
    przycisk.disabled = true;
    for (let i = 0; i < 120; i++) {
      await new Promise(r => setTimeout(r, 2000));
      const k = await API.get('/api/kopia').catch(() => null);
      if (k && !k.trwa) {
        komunikat(k.blad ? 'Kopia nie powiodła się — szczegóły w Ustawieniach' : 'Kopia gotowa',
                  k.blad ? 'blad' : 'ok');
        break;
      }
    }
    odswiezEkran();
  };
}
